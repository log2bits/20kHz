// Collect headphone frequency-response data into scraper/out/.
//
//   node scrape.js squiglink
//   node scrape.js headphonedatabase
//   node scrape.js autoeq            AutoEQ's measurements, through git
//   node scrape.js local             folders under scraper/local/, see sources/local.js
//   node scrape.js rtings            RTINGS, with their permission, see sources/rtings.js
//   node scrape.js all               every source above plus peqdb
//   node scrape.js --status          show progress of a run without touching it
//
// Flags:
//   --limit-sites N    only the first N squig.link sites (for a quick test)
//   --limit-phones N   only the first N models per site/source
//   --site <username>  one squig.link site, e.g. --site crinacle
//   --concurrency N    squig.link databases fetched in parallel (default 6)
//   --local-dir DIR    where the local source looks (default scraper/local)
//
// SCRAPER_OUT=<dir> writes somewhere other than scraper/out.
//
// Rerunning with out/ intact only fetches models not already in the manifest,
// so an update grabs new entries instead of rescraping everything. Each source/
// site is a separate host with its own rate limiter, so parallel is polite.
//
// Output under scraper/out/ (gitignored): one text file per channel in
// curves/<source>/<model>/, manifest.json + manifest.jsonl (crediting every
// curve), sites.json (per-database rig and targets), progress.json (heartbeat).

import fs from "node:fs";
import path from "node:path";
import { Manifest, OUT_DIR } from "./lib/store.js";
import { Progress } from "./lib/progress.js";
import { scrapeSquiglink, scrapeTargets, indexSites } from "./sources/squiglink.js";
import { scrapeHeadphoneDatabase, headphoneDatabaseRigs, rigOfVariant, variantIdOf } from "./sources/headphonedatabase.js";
import { scrapePeqdb } from "./sources/peqdb.js";
import { scrapeAutoeq, autoeqRigs, autoeqRoot } from "./sources/autoeq.js";
import { rigForName } from "./lib/rig.js";
import { scrapeLocal } from "./sources/local.js";
import { scrapeRtings } from "./sources/rtings.js";

function parseArgs(argv) {
  const sources = [];
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--limit-sites") options.limitSites = Number(argv[++i]);
    else if (arg === "--limit-phones") options.limitPhones = Number(argv[++i]);
    else if (arg === "--site") options.site = argv[++i];
    else if (arg === "--concurrency") options.concurrency = Number(argv[++i]);
    else if (arg === "--gap") options.gapMs = Number(argv[++i]);
    else if (arg === "--hdb-gap") options.hdbGapMs = Number(argv[++i]);
    else if (arg === "--status") options.status = true;
    else if (arg === "--local-dir") options.localDir = path.resolve(argv[++i]);
    else if (arg === "--relabel") options.relabel = true;
    else sources.push(arg);
  }
  return { sources, options };
}

const RUNNERS = {
  squiglink: scrapeSquiglink,
  headphonedatabase: scrapeHeadphoneDatabase,
  peqdb: scrapePeqdb,
  autoeq: scrapeAutoeq,
  local: scrapeLocal,
  rtings: scrapeRtings,
  // Target/compensation curves (DF, Harman, ...). Ignores the manifest; keeps
  // its own out/targets.jsonl. Run with `node scrape.js targets`.
  targets: (_manifest, options) => scrapeTargets(options),
};

const ALL_SOURCES = ["squiglink", "headphonedatabase", "peqdb", "autoeq", "local", "rtings"];

// A source that reads another's output waits for it when both run. RTINGS names its curves
// the way AutoEQ's index does, so AutoEQ's repo should be synced first.
const WAITS_FOR = { rtings: "autoeq" };

// Print what a run has done so far, read from the files it writes. Safe to call
// while a scrape is running.
function showStatus() {
  const read = (name) => {
    const file = path.join(OUT_DIR, name);
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  };
  const progressRaw = read("progress.json");
  const jsonl = read("manifest.jsonl");
  if (!progressRaw && !jsonl) {
    console.log("no run found in out/");
    return;
  }
  const perSource = {};
  if (jsonl) {
    for (const line of jsonl.split("\n")) {
      if (!line.trim()) continue;
      try {
        const e = JSON.parse(line);
        perSource[e.source] = (perSource[e.source] || 0) + 1;
      } catch {}
    }
  }
  const total = Object.values(perSource).reduce((a, b) => a + b, 0);
  if (progressRaw) {
    const p = JSON.parse(progressRaw);
    console.log(`${p.done ? "finished" : "running"}: ${p.newCount} new, ${p.skipCount} skipped, ${p.ratePerMin}/min, ${p.elapsedSec}s elapsed (as of ${p.updated})`);
  }
  console.log(`manifest holds ${total} models across ${Object.keys(perSource).length} sources`);
  for (const [source, count] of Object.entries(perSource).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${count.toString().padStart(5)}  ${source}`);
  }
}

// Refresh rig labels on data already scraped, using current configs, without re-downloading
// any curves. squig.link entries take their site's rig, or the rig their name marks when the
// site marks them. AutoEQ entries are worked out as a fresh AutoEQ scrape would, and
// headphonedatabase entries take their variant's rig from the site's list. Naming sources, like
// `--relabel headphonedatabase`, relabels only those, which skips fetching every squig.link config.
async function relabel(sources) {
  const everything = sources.length === 0 || sources.includes("all");
  const wanted = (source) => everything || sources.includes(source) || (sources.includes("squiglink") && !ALL_SOURCES.includes(source));
  const jsonlPath = path.join(OUT_DIR, "manifest.jsonl");
  if (!fs.existsSync(jsonlPath)) {
    console.log("nothing to relabel: no manifest.jsonl");
    return;
  }
  console.log("reclassifying rigs from current configs...");
  const index = wanted("autoeq") || sources.includes("squiglink") ? await indexSites() : new Map();
  const headphoneDatabase = wanted("headphonedatabase") ? await headphoneDatabaseRigs() : new Map();
  const autoeqRig = autoeqRigs(autoeqRoot(), [...index.values()].filter((record) => record.rigMarker));
  const freshRig = (entry) => {
    if (!wanted(entry.source)) return null;
    if (entry.source === "headphonedatabase") return rigOfVariant(headphoneDatabase, variantIdOf(entry.url));
    if (entry.source === "autoeq") {
      const [measurer, , , rigFolder] = entry.folder.split("/").filter(Boolean);
      return autoeqRig(measurer, entry.model, rigFolder);
    }
    const record = index.get(`${entry.source}|${entry.folder || "/"}`);
    if (!record) return null;
    const { rig, rigLabel, rigConfidence, rigGuess, rigGuessLabel, convertsTo, rigMarker } = record;
    const shareName = new URL(entry.url).searchParams.get("share") ?? "";
    return { rig, rigLabel, rigConfidence, rigGuess, rigGuessLabel, convertsTo, ...(rigMarker ? rigForName(rigMarker, shareName) : {}) };
  };
  const lines = fs.readFileSync(jsonlPath, "utf8").split("\n").filter((l) => l.trim());
  const changes = new Map();
  const out = lines.map((line) => {
    const entry = JSON.parse(line);
    const fresh = freshRig(entry);
    if (fresh && Object.keys(fresh).some((key) => (entry[key] ?? null) !== (fresh[key] ?? null))) {
      const change = `${entry.measurer}${entry.folder}: ${entry.rig} -> ${fresh.rig}`;
      changes.set(change, (changes.get(change) ?? 0) + 1);
      Object.assign(entry, fresh);
    }
    return JSON.stringify(entry);
  });
  fs.writeFileSync(jsonlPath, out.join("\n") + "\n");
  // Rebuild manifest.json from the updated JSONL.
  const manifest = new Manifest();
  const file = manifest.finalize();
  manifest.close();
  for (const [change, count] of [...changes].sort((a, b) => b[1] - a[1])) console.log(`  ${count.toString().padStart(5)}  ${change}`);
  console.log(`relabeled ${[...changes.values()].reduce((a, b) => a + b, 0)} of ${lines.length} entries; manifest at ${file}`);
}

async function main() {
  const { sources, options } = parseArgs(process.argv.slice(2));
  if (options.status) {
    showStatus();
    return;
  }
  if (options.relabel) {
    await relabel(sources);
    return;
  }

  const requested = sources.includes("all") || sources.length === 0
    ? ALL_SOURCES
    : sources;

  // The targets run fetches every target again, so its count isn't new measurements.
  const unit = requested.every((name) => name === "targets") ? "target curves fetched" : "new models";
  const manifest = new Manifest();
  const progress = new Progress();
  if (manifest.done.size) console.log(`resuming: ${manifest.done.size} models already recorded`);
  progress.startHeartbeat();

  const finish = () => {
    progress.stopHeartbeat();
    const file = manifest.finalize();
    manifest.close();
    const snap = progress.snapshot();
    console.log(`\n${snap.newCount} ${unit} this run (${snap.skipCount} skipped). manifest at ${file}`);
  };
  process.on("SIGINT", () => {
    console.log("\ninterrupted, saving progress...");
    finish();
    process.exit(130);
  });

  // Sources are different hosts, so run them at once; each keeps its own rate
  // limiter, and one failing doesn't stop the others.
  const runs = {};
  const runSource = async (name) => {
    const run = RUNNERS[name];
    if (!run) {
      console.error(`unknown source: ${name}`);
      return;
    }
    if (WAITS_FOR[name] && runs[WAITS_FOR[name]]) await runs[WAITS_FOR[name]];
    console.log(`=== ${name} ===`);
    try {
      const count = await run(manifest, { ...options, progress });
      console.log(`${name}: ${count} ${name === "targets" ? "target curves fetched" : "new models"}`);
    } catch (error) {
      console.error(`${name} failed: ${error.message}`);
    }
  };
  for (const name of requested) runs[name] = runSource(name);
  await Promise.all(Object.values(runs));

  finish();
}

main();
