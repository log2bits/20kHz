// headphonedatabase.com. One list call gives every headphone with its variants, each with a
// label like "Stock Pads - ANC Off" and the rig it was measured on. Curves come from a JSON
// API, one call per variant and channel. robots.txt asks for a 10 second crawl delay; the gap
// is configurable (--hdb-gap) for when the owner has OK'd going faster, and the per-host
// backoff still kicks in if the server pushes back.

import { getJson } from "../lib/http.js";
import { writeCurve } from "../lib/store.js";
import { curveToText } from "../lib/parse.js";

// Its owner, GadgetryTech, measured on a clone KB006x pinna and IEC 711 coupler for years and
// on a B&K 5128 lately. A variant with a rig the list doesn't name stays unknown, for the
// packer to guess.
// Each rig's curves go in a folder of their own, the way squig.link sites keep a folder per
// rig, so the same pads measured on both rigs are two measurements of one variant.
const UNKNOWN_RIG = { rig: "unknown", rigLabel: "Unknown" };
const UNKNOWN_FOLDER = "/";
const RIGS = {
  "5128": { rig: "bk-5128", rigLabel: "B&K 5128", rigConfidence: "stated" },
  "KB006x+IEC711": { rig: "kemar-kb006x", rigLabel: "KB006x clone on an IEC 711", rigConfidence: "stated" },
};
const RIG_FOLDERS = { "5128": "/5128", "KB006x+IEC711": "/kb006x" };

/** The folder a variant's curves go in, by its rig. */
export function folderOfRig(rig) {
  return RIG_FOLDERS[rig] ?? UNKNOWN_FOLDER;
}

const API = "https://headphonedatabase.com/api/measurements.php";
const LIST_URL = `${API}?action=list`;
const DEFAULT_GAP_MS = 150;
const CHANNELS = ["L", "R"];

/** Every headphone with its variants, from the one list call. */
async function fetchList(gapMs) {
  const data = await getJson(LIST_URL, { minGapMs: gapMs });
  if (!data || !Array.isArray(data.headphones)) throw new Error("could not load headphonedatabase's list");
  return data.headphones;
}

/** Each variant id's rig. */
export async function headphoneDatabaseRigs(gapMs = DEFAULT_GAP_MS) {
  const rigs = new Map();
  for (const headphone of await fetchList(gapMs)) {
    for (const variant of headphone.variants ?? []) rigs.set(String(variant.vid), RIGS[variant.rig] ?? UNKNOWN_RIG);
  }
  return rigs;
}

/** The variant id in an entry's link. */
export function variantIdOf(url) {
  return new URL(url).searchParams.get("vids");
}

/** A variant's rig, unknown when the list didn't have it. */
export function rigOfVariant(rigs, vid) {
  return rigs.get(String(vid)) ?? UNKNOWN_RIG;
}

/** A variant's name. A headphone whose variants all have one label is just its name, and one
 *  with several gives each its label in brackets, which the packer reads as the variant. The
 *  same label on both rigs is one variant, told apart by its folder. */
export function variantName(headphone, variant) {
  const name = `${headphone.brand} ${headphone.model}`;
  const labelOf = (each) => each.label?.trim() || `v${each.vid}`;
  if (new Set(headphone.variants.map(labelOf)).size === 1) return name;
  return `${name} (${labelOf(variant)})`;
}

/** Each variant id's folder, for moving curves saved before rigs had folders. */
export async function headphoneDatabaseFolders(gapMs = DEFAULT_GAP_MS) {
  const folders = new Map();
  for (const headphone of await fetchList(gapMs)) {
    for (const variant of headphone.variants ?? []) folders.set(String(variant.vid), folderOfRig(variant.rig));
  }
  return folders;
}

/** Each variant id's name, for renaming curves saved under an older rule. */
export async function headphoneDatabaseNames(gapMs = DEFAULT_GAP_MS) {
  const names = new Map();
  for (const headphone of await fetchList(gapMs)) {
    for (const variant of headphone.variants ?? []) names.set(String(variant.vid), variantName(headphone, variant));
  }
  return names;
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
  let headphones = await fetchList(gapMs);
  if (limitPhones) headphones = headphones.slice(0, limitPhones);
  console.log(`headphonedatabase: ${headphones.length} models`);

  const before = progress.newCount;
  for (const headphone of headphones) {
    for (const variant of headphone.variants ?? []) {
      const vid = String(variant.vid);
      const model = variantName(headphone, variant);
      const folder = folderOfRig(variant.rig);
      if (manifest.has({ source: "headphonedatabase", folder, model })) {
        progress.skip();
        continue;
      }
      try {
        const got = {};
        for (const channel of CHANNELS) {
          if (variant[`has_${channel.toLowerCase()}`] === false) continue;
          const points = await fetchChannel(vid, channel, gapMs);
          if (points) {
            writeCurve("headphonedatabase", model, channel, curveToText(points), folder);
            got[channel] = points.length;
          }
        }
        if (Object.keys(got).length) {
          progress.hit("headphonedatabase");
          manifest.add({
            source: "headphonedatabase",
            measurer: "Headphone Database",
            folder,
            ...(RIGS[variant.rig] ?? UNKNOWN_RIG),
            model,
            brand: headphone.brand,
            channels: got,
            url: `https://headphonedatabase.com/measurements?ids=${headphone.id}&vids=${vid}`,
          });
        }
      } catch (error) {
        console.warn(`  headphonedatabase ${model}: ${error.message}`);
      }
    }
  }
  return progress.newCount - before;
}
