// Shared by the sources that read curve files from disk (AutoEQ's repo and
// local folders) rather than from a website.

import fs from "node:fs";
import path from "node:path";
import { writeCurve } from "../lib/store.js";
import { curveToText, parseCurve } from "../lib/parse.js";
import { matchRig } from "../lib/rig.js";

export const CURVE_EXTENSIONS = [".txt", ".csv", ".tsv"];

// Accepts the category words people write, in the spelling sites.json uses.
const CATEGORIES = {
  iem: "IEMs",
  iems: "IEMs",
  "in-ear": "IEMs",
  headphone: "Headphones",
  headphones: "Headphones",
  "over-ear": "Headphones",
  earbud: "Earbuds",
  earbuds: "Earbuds",
};

export function categoryFrom(word) {
  return CATEGORIES[String(word || "").toLowerCase()] ?? null;
}

// The rig as the source wrote it, matched to a known rig when one fits. An
// unmatched name keeps its own label rather than a guess.
export function rigFrom(text) {
  const known = matchRig(text);
  if (known) return { rig: known.id, rigLabel: known.label };
  if (!text || !text.trim()) return { rig: "unknown", rigLabel: "Unknown" };
  const label = text.trim();
  return { rig: label.toLowerCase().replace(/[^a-z0-9]+/g, "-"), rigLabel: label };
}

export function isCurveFile(name) {
  return CURVE_EXTENSIONS.includes(path.extname(name).toLowerCase());
}

export function withoutExtension(name) {
  return name.slice(0, name.length - path.extname(name).length);
}

export function readPoints(file) {
  return parseCurve(fs.readFileSync(file, "utf8"));
}

// Copies one measurement's channel files into out/curves and records it, unless
// it's already in the manifest. `channelFiles` maps L, R or avg to a file.
// Returns whether it was new.
export function importMeasurement(manifest, progress, record, channelFiles) {
  if (manifest.has(record)) {
    progress.skip();
    return false;
  }
  const channels = {};
  for (const [channel, file] of Object.entries(channelFiles)) {
    const points = readPoints(file);
    if (!points || points.length < 2) continue;
    writeCurve(record.source, record.model, channel, curveToText(points), record.folder);
    channels[channel] = points.length;
  }
  if (Object.keys(channels).length === 0) {
    console.warn(`  ${record.source} ${record.model}: no readable curve`);
    return false;
  }
  manifest.add({ ...record, channels });
  progress.hit(record.source);
  return true;
}
