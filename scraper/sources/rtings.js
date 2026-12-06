// RTINGS, with their permission. A graph tool page lists every headphone on a test bench as
// JSON in its HTML. For each one the tool asks an API for the path of a graph's JSON, then
// loads that from their image host. This saves those graph files as they come, under
// out/rtings/, since the current bench (left, right, five reseats, their targets and 5128 DF)
// and older benches (raw SPL, another layout) need different handling before they're curves.
// Nothing here goes in the manifest yet. A rerun only fetches what isn't on disk.

import fs from "node:fs";
import path from "node:path";
import { getText, getJson, request } from "../lib/http.js";
import { OUT_DIR } from "../lib/store.js";

const SITE = "https://www.rtings.com";
const IMAGE_HOST = "https://i.rtings.com";
const GRAPH_URL_API = `${SITE}/api/v2/safe/app/graph_tool__product_graph_data_url`;
// Any graph page on a bench lists every product it compares, so one page per category does.
const CATEGORY_PAGES = {
  headphones: "/headphones/graph/43243/sound-profile/anker-soundcore-space-2/135322",
};
// The frequency response test. The API maps it to the matching test on older benches.
const SOUND_PROFILE_TEST = "3992";
// Two hosts are throttled separately, so this keeps the run at one request a second overall.
const DEFAULT_GAP_MS = 2000;

function decodeHtml(text) {
  return text.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function benchFrom(html) {
  for (const match of html.matchAll(/data-props="([^"]*)"/g)) {
    const props = JSON.parse(decodeHtml(match[1]));
    if (props.test_bench) return props.test_bench;
  }
  throw new Error("no test bench on the graph page");
}

async function graphPath(productId, pagePath, gapMs) {
  const response = await request(GRAPH_URL_API, {
    minGapMs: gapMs,
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      variables: { product_id: productId, test_original_id: SOUND_PROFILE_TEST, named_version: "public" },
      share_token: null,
      url_path: pagePath,
    }),
  });
  if (!response.ok) return null;
  const body = await response.json();
  return body?.data?.product?.review?.test_results?.[0]?.graph_data_url ?? null;
}

export async function scrapeRtings(_manifest, { limitPhones, progress, gapMs = DEFAULT_GAP_MS } = {}) {
  let saved = 0;
  for (const [category, pagePath] of Object.entries(CATEGORY_PAGES)) {
    const html = await getText(SITE + pagePath, { minGapMs: gapMs });
    if (!html) throw new Error(`could not load ${pagePath}`);
    const bench = benchFrom(html);
    const directory = path.join(OUT_DIR, "rtings", category);
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, "products.json"), JSON.stringify({ bench: bench.name, products: bench.comparable_products }, null, 1));
    const products = limitPhones ? bench.comparable_products.slice(0, limitPhones) : bench.comparable_products;
    console.log(`rtings ${category}: ${products.length} products on test bench ${bench.name}`);

    const missingFile = path.join(directory, "no-graph.json");
    const missing = new Set(fs.existsSync(missingFile) ? JSON.parse(fs.readFileSync(missingFile, "utf8")) : []);
    for (const product of products) {
      const file = path.join(directory, `${product.id}.json`);
      if (fs.existsSync(file) || missing.has(product.id)) {
        progress.skip();
        continue;
      }
      try {
        const dataPath = await graphPath(product.id, pagePath, gapMs);
        const graph = dataPath && (await getJson(IMAGE_HOST + dataPath, { minGapMs: gapMs }));
        if (!graph) {
          missing.add(product.id);
          fs.writeFileSync(missingFile, JSON.stringify([...missing]));
          continue;
        }
        fs.writeFileSync(file, JSON.stringify({ id: product.id, name: product.fullname, review: SITE + (product.page?.url ?? ""), graph_path: dataPath, graph }));
        progress.hit("rtings");
        saved++;
      } catch (error) {
        console.warn(`  rtings ${product.fullname}: ${error.message}`);
      }
    }
  }
  return saved;
}
