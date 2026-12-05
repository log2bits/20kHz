// Measurements from folders on disk, for adding data that isn't on a website
// the scraper knows. Each folder under scraper/local/ (or --local-dir) is one
// database:
//
//   local/<name>/source.json      who measured it and on what
//   local/<name>/<Model>.txt      one curve, left and right already averaged
//   local/<name>/<Model>/L.txt    or a folder with L.txt and R.txt
//   local/<name>/targets/<Name>.txt   targets, including its Diffuse Field
//
// source.json:
//   { "measurer": "Jane Doe", "url": "https://example.com", "rig": "B&K 5128",
//     "category": "headphones" }
//
// Curve files are frequency and dB per line, tab, space or comma separated, the
// formats the app reads. A target with "DF" or "Diffuse Field" in its name is
// taken as the folder's DF, so its curves come out compensated. Changing a file
// that's already imported needs its entry removed from out/manifest.jsonl.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Sites, writeTarget, writeTargetList } from "../lib/store.js";
import { curveToText } from "../lib/parse.js";
import { categoryFrom, importMeasurement, isCurveFile, readPoints, rigFrom, withoutExtension } from "./folder.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_LOCAL_DIR = path.join(here, "..", "local");
const SOURCE_PREFIX = "local-";
const TARGETS_FOLDER = "targets";
const CHANNELS = ["L", "R"];
const FOLDER = "/";

function readSource(dir) {
  const file = path.join(dir, "source.json");
  if (!fs.existsSync(file)) return null;
  const source = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!source.measurer) throw new Error(`${file} needs a "measurer"`);
  return source;
}

// One entry per model: a curve file, or a folder holding L and R files.
function measurementsIn(dir) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && isCurveFile(entry.name)) {
      found.push({ model: withoutExtension(entry.name), channelFiles: { avg: full } });
    } else if (entry.isDirectory() && entry.name !== TARGETS_FOLDER) {
      const channelFiles = {};
      for (const file of fs.readdirSync(full).filter(isCurveFile)) {
        const channel = withoutExtension(file).toUpperCase();
        if (CHANNELS.includes(channel)) channelFiles[channel] = path.join(full, file);
      }
      if (Object.keys(channelFiles).length) found.push({ model: entry.name, channelFiles });
    }
  }
  return found;
}

function importTargets(dir, source, url) {
  const targetsDir = path.join(dir, TARGETS_FOLDER);
  if (!fs.existsSync(targetsDir)) return [];
  const records = [];
  for (const file of fs.readdirSync(targetsDir).filter(isCurveFile)) {
    const points = readPoints(path.join(targetsDir, file));
    if (!points) continue;
    const name = withoutExtension(file);
    writeTarget(source, name, curveToText(points), FOLDER);
    records.push({ source, folder: FOLDER, name, points: points.length, url });
  }
  return records;
}

export async function scrapeLocal(manifest, { progress, localDir = DEFAULT_LOCAL_DIR } = {}) {
  if (!fs.existsSync(localDir)) {
    console.log(`local: no folder at ${localDir}`);
    return 0;
  }
  const sites = new Sites();
  const before = progress.newCount;
  for (const name of fs.readdirSync(localDir).sort()) {
    const dir = path.join(localDir, name);
    if (!fs.statSync(dir).isDirectory()) continue;
    const info = readSource(dir);
    if (!info) {
      console.warn(`local: skipping ${name}, it has no source.json`);
      continue;
    }
    const source = `${SOURCE_PREFIX}${name}`;
    const url = info.url ?? "";
    const targets = importTargets(dir, source, url);
    writeTargetList(source, targets);
    sites.set({ source, measurer: info.measurer, base: url, folder: FOLDER, category: categoryFrom(info.category), targets: targets.map((target) => target.name) });
    for (const { model, channelFiles } of measurementsIn(dir)) {
      const record = { source, measurer: info.measurer, folder: FOLDER, ...rigFrom(info.rig), model, brand: info.brand ?? "", url };
      importMeasurement(manifest, progress, record, channelFiles);
    }
  }
  return progress.newCount - before;
}
