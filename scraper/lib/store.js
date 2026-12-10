// Where scraped curves and the manifest land. Everything goes under
// scraper/out/, which is gitignored. Each curve is a plain text file; the
// manifest records where it came from and who measured it, so the app can
// credit every curve.
//
// The manifest is written as JSONL (one record per line, appended as we go) so
// a run can be killed and resumed without losing progress or rewriting a big
// file each time. `manifest.json` is built from it at the end.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
// SCRAPER_OUT puts the output somewhere else, like a server's data disk.
export const OUT_DIR = process.env.SCRAPER_OUT ? path.resolve(process.env.SCRAPER_OUT) : path.join(here, "..", "out");

export function safeName(name) {
  return name.replace(/[^\w.\- ]+/g, "_").replace(/\s+/g, " ").trim();
}

// A source can host several databases (hangout serves 711, 5128 and headphones
// under one host), so the folder is part of the path or they overwrite each
// other. "/" collapses to the source root.
function folderSegment(folder) {
  const trimmed = (folder || "/").replace(/^\/|\/$/g, "");
  return trimmed ? safeName(trimmed.replace(/\//g, "-")) : "";
}

export function curvePath(source, model, channel, folder = "/") {
  const dir = path.join(OUT_DIR, "curves", safeName(source), folderSegment(folder), safeName(model));
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${channel}.txt`);
}

export function writeCurve(source, model, channel, text, folder = "/") {
  fs.writeFileSync(curvePath(source, model, channel, folder), text);
}

// One record per target curve, the way scrapeTargets writes out/targets.jsonl.
// Other sources write their own targets-<source>.jsonl so a squig.link target
// run can't wipe them. The packer reads every targets*.jsonl.
export function writeTargetList(source, records) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const file = path.join(OUT_DIR, `targets-${safeName(source)}.jsonl`);
  fs.writeFileSync(file, records.map((record) => JSON.stringify(record)).join("\n") + (records.length ? "\n" : ""));
}

// Target/compensation curves (Diffuse Field, Harman, etc.) a site ships, stored
// under out/targets/ so the app can DF-compensate each measurement by its own
// site's target. Same text format as curves.
export function writeTarget(source, name, text, folder = "/") {
  const dir = path.join(OUT_DIR, "targets", safeName(source), folderSegment(folder));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${safeName(name)}.txt`), text);
}

const secondsNow = () => Math.floor(Date.now() / 1000);

// When an entry's curve file was written, in seconds since 1970. Now if it has none.
function curveFileTime(entry) {
  const channel = Object.keys(entry.channels || {})[0] || "L";
  try {
    return Math.floor(fs.statSync(curvePath(entry.source, entry.model, channel, entry.folder)).mtimeMs / 1000);
  } catch {
    return secondsNow();
  }
}

// Identifies one model within one database, so resume can skip it.
export function entryKey({ source, folder = "/", model }) {
  return `${source}|${folder}|${model}`;
}

export class Manifest {
  constructor() {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    this.jsonlPath = path.join(OUT_DIR, "manifest.jsonl");
    this.done = new Set();
    this.loadDone();
    this.stream = fs.createWriteStream(this.jsonlPath, { flags: "a" });
  }

  // Read what a previous run already recorded so we don't fetch it again.
  loadDone() {
    if (!fs.existsSync(this.jsonlPath)) return;
    const entries = [];
    for (const line of fs.readFileSync(this.jsonlPath, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        entries.push(JSON.parse(line));
      } catch {
        // A torn last line from a hard kill; ignore it.
      }
    }
    entries.forEach((entry) => this.done.add(entryKey(entry)));
    const undated = entries.filter((entry) => entry.fetched === undefined);
    if (undated.length === 0) return;
    // Entries from before fetch times were kept take their curve file's time, once.
    undated.forEach((entry) => (entry.fetched = curveFileTime(entry)));
    fs.writeFileSync(this.jsonlPath, entries.map((entry) => JSON.stringify(entry) + "\n").join(""));
  }

  has(entry) {
    return this.done.has(entryKey(entry));
  }

  add(entry) {
    const key = entryKey(entry);
    if (this.done.has(key)) return;
    this.stream.write(JSON.stringify({ ...entry, fetched: secondsNow() }) + "\n");
    this.done.add(key);
  }

  // Build the grouped manifest.json from the JSONL. Safe to call repeatedly.
  finalize() {
    const bySource = {};
    if (fs.existsSync(this.jsonlPath)) {
      for (const line of fs.readFileSync(this.jsonlPath, "utf8").split("\n")) {
        if (!line.trim()) continue;
        try {
          const entry = JSON.parse(line);
          (bySource[entry.source] ||= { source: entry.source, curves: [] }).curves.push(entry);
        } catch {
          // ignore a torn line
        }
      }
    }
    const file = path.join(OUT_DIR, "manifest.json");
    fs.writeFileSync(file, JSON.stringify(bySource, null, 2));
    return file;
  }

  close() {
    this.stream.end();
  }
}

// Models a site lists but serves no curve for, like sl0the's 58 phone book entries with no
// files, and when each was last tried. A daily run skips them for a week instead of asking
// every time. Kept in out/misses.json, keyed like the manifest.
const RETRY_MISSES_AFTER_SECONDS = 7 * 24 * 60 * 60;

export class Misses {
  constructor() {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    this.file = path.join(OUT_DIR, "misses.json");
    this.lastTried = new Map(fs.existsSync(this.file) ? Object.entries(JSON.parse(fs.readFileSync(this.file, "utf8"))) : []);
  }

  triedLately(entry) {
    const tried = this.lastTried.get(entryKey(entry));
    return tried !== undefined && secondsNow() - tried < RETRY_MISSES_AFTER_SECONDS;
  }

  missed(entry) {
    this.lastTried.set(entryKey(entry), secondsNow());
    this.save();
  }

  found(entry) {
    if (this.lastTried.delete(entryKey(entry))) this.save();
  }

  save() {
    fs.writeFileSync(this.file, JSON.stringify(Object.fromEntries(this.lastTried), null, 1));
  }
}

// Site-level info (rig, targets, credit) written to sites.json as we go, so a
// resumed run keeps what earlier sites found. Backed by an in-memory map keyed
// by source+folder, so concurrent site workers can't lose each other's entries
// (each `set` rewrites the whole map synchronously).
export class Sites {
  constructor() {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    this.file = path.join(OUT_DIR, "sites.json");
    this.byKey = new Map();
    if (fs.existsSync(this.file)) {
      for (const record of JSON.parse(fs.readFileSync(this.file, "utf8"))) {
        this.byKey.set(`${record.source}|${record.folder}`, record);
      }
    }
  }

  set(record) {
    this.byKey.set(`${record.source}|${record.folder}`, record);
    fs.writeFileSync(this.file, JSON.stringify([...this.byKey.values()], null, 2));
  }
}
