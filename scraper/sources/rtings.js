// RTINGS, with their permission. A graph tool page lists every headphone on a test bench as
// JSON in its HTML. For each one the tool asks an API for the path of a graph's JSON, then
// loads that from their image host.
//
// Each product's sound profile graph is saved as it comes under out/rtings/<category>/. On
// the current bench (B&K 5128) that file holds the raw left and right channels, five or three
// reseats, their targets and their DF, so it's turned into curves. On the old bench (HEAD
// HMS II.3) the sound profile is drawn against their target instead, and their raw tests are
// exactly what AutoEQ copies, so the AutoEQ source covers those products.
//
// Rate limits: one request a second overall. A run stops early when RTINGS keeps refusing,
// leaving everything it has, and the next run picks up where it left off. Saved graphs are
// checked again after REFRESH_DAYS, so a retest replaces the old curve.

import fs from "node:fs";
import path from "node:path";
import { getText, request } from "../lib/http.js";
import { OUT_DIR, Sites, writeCurve } from "../lib/store.js";
import { curveToText } from "../lib/parse.js";

const SOURCE = "rtings";
const MEASURER = "RTINGS";
const SITE = "https://www.rtings.com";
const IMAGE_HOST = "https://i.rtings.com";
const GRAPH_URL_API = `${SITE}/api/v2/safe/app/graph_tool__product_graph_data_url`;
// Any graph page on a bench lists every product it compares, so one page per category does.
const CATEGORY_PAGES = {
  headphones: "/headphones/graph/43243/sound-profile/anker-soundcore-space-2/135322",
};
// The API maps each to the matching test on older benches.
const SOUND_PROFILE_TEST = "3992";
// Two hosts are throttled separately, so this keeps the run at one request a second overall.
const DEFAULT_GAP_MS = 2000;
// A saved graph or a product without one is asked about again after this long.
const REFRESH_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
// This many failures in a row means RTINGS is refusing us, so the run stops for today.
const MAX_FAILURES_IN_A_ROW = 10;
const CURRENT_BENCH_DF = "HRTF: Type 5128 Diffuse Field Response";
const IN_EAR_DF = "HRTF: JM-1(IEMS)";
const CURRENT_RIG = { rig: "bk-5128", rigLabel: "B&K 5128" };
// The forms AutoEQ files RTINGS curves under, and the category each is.
const FORMS = { "over-ear": "Headphones", "in-ear": "IEMs", earbud: "Earbuds" };
const DECIMALS = { frequency: 3, level: 3 };
// AutoEQ's form for curves it leaves out on purpose, like fakes RTINGS tested.
const IGNORED_FORM = "ignore";

class Refused extends Error {}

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

// The graph's path, or null when RTINGS has none for this product. Throws when it refuses.
async function graphPath(productId, test, pagePath, gapMs) {
  const response = await request(GRAPH_URL_API, {
    minGapMs: gapMs,
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ variables: { product_id: productId, test_original_id: test, named_version: "public" }, share_token: null, url_path: pagePath }),
  });
  if (!response.ok) throw new Refused(`${response.status} from the graph API`);
  const body = await response.json();
  return body?.data?.product?.review?.test_results?.[0]?.graph_data_url ?? null;
}

async function graphAt(dataPath, gapMs) {
  const response = await request(IMAGE_HOST + dataPath, { minGapMs: gapMs });
  if (!response.ok) throw new Refused(`${response.status} for ${dataPath}`);
  return response.json();
}

function isFresh(file) {
  return fs.existsSync(file) && Date.now() - fs.statSync(file).mtimeMs < REFRESH_DAYS * DAY_MS;
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

// Fetches one test's graph into `file`, unless it's on disk and fresh. A graph that hasn't
// changed is only touched. Returns the saved record, or null when RTINGS has no graph.
async function fetchGraph(product, test, file, pagePath, gapMs) {
  const saved = readJson(file, null);
  if (saved && isFresh(file)) return saved;
  const dataPath = await graphPath(product.id, test, pagePath, gapMs);
  if (!dataPath) return null;
  if (saved?.graph_path === dataPath) {
    const now = new Date();
    fs.utimesSync(file, now, now);
    return saved;
  }
  const graph = await graphAt(dataPath, gapMs);
  const record = { id: product.id, name: product.fullname, review: SITE + (product.page?.url ?? ""), graph_path: dataPath, graph, fetched: new Date().toISOString() };
  fs.writeFileSync(file, JSON.stringify(record));
  return record;
}

function columns(graph) {
  const labels = graph.header ? graph.header.slice(1) : graph.options.series.map((series) => series.label);
  return (label) => {
    const index = labels.indexOf(label);
    if (index < 0) return null;
    const points = graph.data.filter((row) => row[index + 1] != null).map((row) => [round(row[0], DECIMALS.frequency), round(row[index + 1], DECIMALS.level)]);
    return points.length > 1 ? points : null;
  };
}

function round(value, decimals) {
  const scale = 10 ** decimals;
  return Math.round(value * scale) / scale;
}

function isCurrentBench(graph) {
  return !graph.header && graph.options?.series?.some((series) => series.label === CURRENT_BENCH_DF);
}

// AutoEQ's RTINGS name index: RTINGS' own name to AutoEQ's tidied one, its form and rig.
function autoeqIndex() {
  const byName = new Map();
  const root = path.join(OUT_DIR, "repos", "autoeq", "measurements");
  for (const measurer of fs.existsSync(root) ? fs.readdirSync(root) : []) {
    if (measurer.toLowerCase() !== SOURCE) continue;
    const file = path.join(root, measurer, "name_index.tsv");
    if (!fs.existsSync(file)) continue;
    const [header, ...lines] = fs.readFileSync(file, "utf8").split(/\r?\n/);
    const names = header.split("\t");
    for (const line of lines) {
      const fields = line.split("\t");
      const at = (name) => (fields[names.indexOf(name)] ?? "").trim();
      if (at("source_name")) byName.set(at("source_name"), { name: at("name") || at("source_name"), form: at("form"), rig: at("rig") });
    }
  }
  return byName;
}

// RTINGS adds "Truly Wireless" or "Wireless" to tell apart wireless models in its own list.
// Other sites don't, so it's dropped when AutoEQ hasn't settled the name already.
function tidyName(fullname, indexed) {
  if (indexed) return indexed.name;
  return fullname.replace(/\s+Truly Wireless$/i, "").replace(/\s+Wireless$/i, "");
}

function record(product, indexed, form, rig) {
  return {
    source: SOURCE,
    measurer: MEASURER,
    folder: `/${form}/${rig.rig}/`,
    ...rig,
    model: tidyName(product.fullname.trim(), indexed),
    brand: "",
    url: SITE + (product.page?.url ?? ""),
  };
}

function saveCurves(manifest, progress, sites, entry, channels) {
  const counts = {};
  for (const [channel, points] of Object.entries(channels)) {
    if (!points) continue;
    writeCurve(SOURCE, entry.model, channel, curveToText(points), entry.folder);
    counts[channel] = points.length;
  }
  if (!Object.keys(counts).length) return;
  sites.set({ source: SOURCE, measurer: MEASURER, base: `${SITE}/headphones`, folder: entry.folder, category: FORMS[entry.folder.split("/")[1]], targets: [] });
  if (!manifest.has(entry)) {
    manifest.add({ ...entry, channels: counts });
    progress.hit(SOURCE);
  }
}

// One product's sound profile, turned into curves when it's from the current bench. Returns
// whether RTINGS has a graph for it.
async function scrapeProduct(product, context) {
  const { directory, pagePath, gapMs, manifest, progress, sites, index } = context;
  const profile = await fetchGraph(product, SOUND_PROFILE_TEST, path.join(directory, `${product.id}.json`), pagePath, gapMs);
  if (!profile) return false;
  const indexed = index.get(product.fullname.trim());
  if (indexed?.form === IGNORED_FORM) {
    progress.skip();
    return true;
  }
  if (isCurrentBench(profile.graph)) {
    const column = columns(profile.graph);
    const inEar = profile.graph.options.series.some((series) => series.label === IN_EAR_DF);
    const form = inEar ? (indexed?.form === "earbud" ? "earbud" : "in-ear") : "over-ear";
    saveCurves(manifest, progress, sites, record(product, indexed, form, CURRENT_RIG), { L: column("Left"), R: column("Right") });
    return true;
  }
  // Old bench: AutoEQ's copy is the same raw data.
  if (!indexed) context.oldBenchOnly.push(product.fullname);
  progress.skip();
  return true;
}

export async function scrapeRtings(manifest, { limitPhones, progress, gapMs = DEFAULT_GAP_MS } = {}) {
  const sites = new Sites();
  const index = autoeqIndex();
  const before = progress.newCount;
  for (const [category, pagePath] of Object.entries(CATEGORY_PAGES)) {
    const html = await getText(SITE + pagePath, { minGapMs: gapMs });
    if (!html) throw new Error(`could not load ${pagePath}`);
    const bench = benchFrom(html);
    const directory = path.join(OUT_DIR, SOURCE, category);
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, "products.json"), JSON.stringify({ bench: bench.name, products: bench.comparable_products }, null, 1));
    const products = limitPhones ? bench.comparable_products.slice(0, limitPhones) : bench.comparable_products;
    console.log(`rtings ${category}: ${products.length} products on test bench ${bench.name}`);

    // Products with no graph, and when that was last checked.
    const missingFile = path.join(directory, "no-graph.json");
    const saved = readJson(missingFile, {});
    const missing = new Map(Array.isArray(saved) ? saved.map((id) => [id, Date.now()]) : Object.entries(saved));
    const context = { directory, pagePath, gapMs, manifest, progress, sites, index, oldBenchOnly: [] };
    let failed = [];
    let failuresInARow = 0;
    const attempt = async (product) => {
      if (Date.now() - (missing.get(product.id) ?? 0) < REFRESH_DAYS * DAY_MS) return progress.skip();
      try {
        const found = await scrapeProduct(product, context);
        if (found) missing.delete(product.id);
        else missing.set(product.id, Date.now());
        fs.writeFileSync(missingFile, JSON.stringify(Object.fromEntries(missing)));
        failuresInARow = 0;
      } catch (error) {
        failed.push(product);
        failuresInARow++;
        console.warn(`  rtings ${product.fullname}: ${error.message}`);
      }
    };
    for (const product of products) {
      if (failuresInARow >= MAX_FAILURES_IN_A_ROW) break;
      await attempt(product);
    }
    // One more go at what failed, if RTINGS hasn't been refusing outright.
    if (failuresInARow < MAX_FAILURES_IN_A_ROW && failed.length) {
      const retry = failed;
      failed = [];
      console.log(`rtings ${category}: retrying ${retry.length} that failed`);
      for (const product of retry) {
        if (failuresInARow >= MAX_FAILURES_IN_A_ROW) break;
        await attempt(product);
      }
    }
    if (context.oldBenchOnly.length) {
      console.log(`rtings ${category}: ${context.oldBenchOnly.length} only tested on the old bench and not in AutoEQ, left out: ${context.oldBenchOnly.join(", ")}`);
    }
    if (failuresInARow >= MAX_FAILURES_IN_A_ROW) console.warn(`rtings ${category}: stopped after ${MAX_FAILURES_IN_A_ROW} failures in a row, the next run picks up from here`);
    else if (failed.length) console.warn(`rtings ${category}: ${failed.length} still failing, the next run tries them again`);
  }
  return progress.newCount - before;
}
