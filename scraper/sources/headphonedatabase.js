// headphonedatabase.com. The homepage is one big table; each row carries its
// brand, model and variant ids. Curves come from a JSON API, one call per
// variant and channel. robots.txt asks for a 10 second crawl delay; the gap is
// configurable (--hdb-gap) for when the owner has OK'd going faster, and the
// per-host backoff still kicks in if the server pushes back.

import { getText, getJson } from "../lib/http.js";
import { writeCurve } from "../lib/store.js";
import { curveToText } from "../lib/parse.js";

// The site never says which rig a curve was made on. Its owner, GadgetryTech, measured on a
// clone KB006x rig for years and on a 5128 lately, and the curves show both, so none is stated.
export const HEADPHONE_DATABASE_RIG = { rig: "unknown", rigLabel: "Unknown" };

const HOME_URL = "https://headphonedatabase.com/";
const API = "https://headphonedatabase.com/api/measurements.php";
const DEFAULT_GAP_MS = 150;
const CHANNELS = ["L", "R"];

function parseCatalog(html) {
  const rows = [];
  const rowRe = /<tr\s+data-id="(\d+)"\s+data-brand="([^"]*)"\s+data-model="([^"]*)">([\s\S]*?)<\/tr>/g;
  let match;
  while ((match = rowRe.exec(html))) {
    const [, id, brand, model, body] = match;
    const vids = new Set();
    for (const v of body.matchAll(/vids=([\d,]+)/g)) {
      for (const vid of v[1].split(",")) vids.add(vid);
    }
    if (vids.size) {
      rows.push({ id, brand: decode(brand), model: decode(model), vids: [...vids] });
    }
  }
  return rows;
}

function decode(s) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

async function fetchChannel(vid, channel, gapMs) {
  const data = await getJson(`${API}?action=data&id=${vid}&channel=${channel}`, {
    minGapMs: gapMs,
  });
  if (!data || !Array.isArray(data.points) || !data.points.length) return null;
  // The API over-prints float precision; round to what a measurement warrants.
  return data.points.map(([f, v]) => [round(f, 4), round(v, 3)]);
}

function round(x, digits) {
  const p = 10 ** digits;
  return Math.round(x * p) / p;
}

export async function scrapeHeadphoneDatabase(manifest, { limitPhones, progress, hdbGapMs = DEFAULT_GAP_MS } = {}) {
  const gapMs = hdbGapMs;
  const html = await getText(HOME_URL, { minGapMs: gapMs });
  if (!html) throw new Error("could not load headphonedatabase homepage");
  let rows = parseCatalog(html);
  if (limitPhones) rows = rows.slice(0, limitPhones);
  console.log(`headphonedatabase: ${rows.length} models`);

  const before = progress.newCount;
  for (const row of rows) {
    for (const vid of row.vids) {
      const model = row.vids.length > 1 ? `${row.brand} ${row.model} (v${vid})` : `${row.brand} ${row.model}`;
      if (manifest.has({ source: "headphonedatabase", folder: "/", model })) {
        progress.skip();
        continue;
      }
      try {
        const got = {};
        for (const channel of CHANNELS) {
          const points = await fetchChannel(vid, channel, gapMs);
          if (points) {
            writeCurve("headphonedatabase", model, channel, curveToText(points));
            got[channel] = points.length;
          }
        }
        if (Object.keys(got).length) {
          progress.hit("headphonedatabase");
          manifest.add({
            source: "headphonedatabase",
            measurer: "Headphone Database",
            folder: "/",
            rig: HEADPHONE_DATABASE_RIG.rig,
            rigLabel: HEADPHONE_DATABASE_RIG.rigLabel,
            model,
            brand: row.brand,
            channels: got,
            url: `https://headphonedatabase.com/measurements?ids=${row.id}&vids=${vid}`,
          });
        }
      } catch (error) {
        console.warn(`  headphonedatabase ${model}: ${error.message}`);
      }
    }
  }
  return progress.newCount - before;
}
