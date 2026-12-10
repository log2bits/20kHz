// The squig.link network: one registry lists every site, each site serves a
// phone_book.json and plain-text L/R curve files. A few sites (graph.hangout.
// audio) block direct file access and hand curves through a /d-c.php endpoint
// that encrypts with a key we supply, so we fall back to that per site.

import fs from "node:fs";
import path from "node:path";
import { getText, getJson, request } from "../lib/http.js";
import { parseCurve, curveToText, parseHeader, averageCurves } from "../lib/parse.js";
import { decryptAesJson, randomKey } from "../lib/aesjson.js";
import { writeCurve, writeTarget, Misses, Sites, OUT_DIR } from "../lib/store.js";
import { classifyRig, configField, rigForName } from "../lib/rig.js";
import { pMap } from "../lib/concurrency.js";

const REGISTRY_URL = "https://squig.link/squigsites.json";
const DEFAULT_DATA_PATHS = { curves: "data/", targets: "data/", phoneBook: "data/phone_book.json" };

// Where a database keeps its files. Most use data/. Newer graph tool configs say in a PATH
// block, like silicagel's PHONE_MEASUREMENT: "./data/phones". Some sites edit the graph tool
// itself instead, like hana's `let l = f => d3.text(DIR+"measurements/"+f+".txt")`.
export function dataPaths(configJs, graphToolJs = "") {
  const setting = (name) => configJs.match(new RegExp(String.raw`\b${name}\s*:\s*["']([^"']+)["']`))?.[1];
  const loaderFolder = (loader) =>
    graphToolJs.match(new RegExp(String.raw`\b${loader}\s*=\s*f\s*=>\s*d3\.text\(\s*DIR\s*\+\s*["']([^"']+)["']\s*\+\s*f\b`))?.[1];
  const withoutDot = (value) => value.replace(/^\.?\//, "");
  const asFolder = (value) => withoutDot(value).replace(/\/?$/, "/");
  const underData = (subfolder) => DEFAULT_DATA_PATHS.curves + asFolder(subfolder);
  const pick = (configName, loader, fallback) => {
    const configured = setting(configName);
    if (configured) return asFolder(configured);
    const subfolder = loaderFolder(loader);
    return subfolder ? underData(subfolder) : fallback;
  };
  const phoneBook = setting("PHONE_BOOK");
  return {
    curves: pick("PHONE_MEASUREMENT", "l", DEFAULT_DATA_PATHS.curves),
    targets: pick("TARGET_MEASUREMENT", "lt", DEFAULT_DATA_PATHS.targets),
    phoneBook: phoneBook ? withoutDot(phoneBook) : DEFAULT_DATA_PATHS.phoneBook,
  };
}
const CHANNELS = ["L", "R"]; // default_channels; a handful of sites differ

// How a site's base URL is built, from squigsites.js getCurrentSite logic.
function siteBase(site) {
  switch (site.urlType) {
    case "root":
      return "https://squig.link";
    case "altDomain":
      return site.altDomain;
    case "subdomain":
      return `https://${site.username}.squig.link`;
    case "labFolder":
      return `https://squig.link/lab/${site.username}`;
    default:
      return null;
  }
}

// The path segment after the host, e.g. "iem/711/" for hangout. Used both for
// direct fetches and as the prefix the encrypted endpoint expects.
function toolPath(site, folder) {
  if (site.urlType === "labFolder") return `lab/${site.username}${folder}`.replace(/^\//, "");
  return folder.replace(/^\//, "");
}

// Each database folder has its own config, named differently across sites
// (config.js, config_premium.js, config_hp_premium.js, ...). Read the page's
// own <script src> to find it rather than guessing.
async function loadConfig(base, folder) {
  const index = await getText(`${base}${folder}`, { minGapMs: 300 });
  const named = index && index.match(/src="([^"]*config[^"]*\.js)"/i);
  const candidates = named ? [named[1]] : [];
  candidates.push("config.js", "config_premium.js");
  for (const name of candidates) {
    const url = new URL(name, `${base}${folder}`).href;
    const text = await getText(url, { minGapMs: 300 });
    if (text) return text;
  }
  return "";
}

// The graph tool script a database page runs, for the few sites that edit where it loads from.
async function loadGraphTool(base, folder) {
  const index = await getText(`${base}${folder}`, { minGapMs: 300 });
  const named = index && index.match(/src="([^"]*graphtool[^"]*\.js)"/i);
  if (!named) return "";
  return (await getText(new URL(named[1], `${base}${folder}`).href, { minGapMs: 300 })) || "";
}

// The DF file the graph tool takes off by default, when the config names one. `default_DF_name`
// is a display name, which `customTargetDispNames` maps from the file name, like Hangout.Audio's
// "Diffuse Field (KEMAR-KB50XX)" for "KEMAR-DF (KB50XX)". Null when the config doesn't say.
export function defaultDfFile(configJs) {
  const shown = configField(configJs, "default_DF_name");
  if (!shown) return null;
  const start = configJs.search(/customTargetDispNames\s*=\s*\{/);
  const block = start < 0 ? "" : configJs.slice(start, configJs.indexOf("}", start));
  for (const [, , file, , display] of block.matchAll(/(["'])(.*?)\1\s*:\s*(["'])(.*?)\3/g)) {
    if (display === shown) return file;
  }
  return shown;
}

// The site's target and reference curves (DF, Harman, etc.), which matter for DF compensation.
// Older configs list them in `const targets = [...]`, newer ones in `TARGET_MANIFEST: {...}`.
// Both group them as { type: "Neutral", files: [...] }, and only the files are curves.
export function extractTargets(configJs) {
  const start = configJs.search(/const\s+targets\s*=\s*\[|TARGET_MANIFEST\s*:\s*\{/);
  if (start < 0) return [];
  const block = withoutLineComments(bracketedBlock(configJs, start));
  const names = new Set();
  for (const [, files] of block.matchAll(/files\s*:\s*\[([^\]]*)\]/g)) {
    for (const [, , name] of files.matchAll(/(["'])(.+?)\1/g)) names.add(name);
  }
  return [...names];
}

// From the first bracket or brace at `start` to the one that closes it.
function bracketedBlock(text, start) {
  const open = text.slice(start).search(/[[{]/) + start;
  let depth = 0;
  for (let index = open; index < text.length; index++) {
    if (text[index] === "[" || text[index] === "{") depth++;
    else if ((text[index] === "]" || text[index] === "}") && --depth === 0) return text.slice(open, index + 1);
  }
  return text.slice(open);
}

function withoutLineComments(code) {
  return code
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, ""))
    .join("\n");
}

async function fetchDirect(base, folder, dataFolder, fileName, gapMs) {
  const url = `${base}${folder}${dataFolder}${encodeURIComponent(fileName)}.txt`;
  const response = await request(url, { minGapMs: gapMs });
  if (response.status === 403) return { forbidden: true };
  if (!response.ok) return { text: null };
  return { text: await response.text() };
}

async function fetchEncrypted(base, site, folder, dataFolder, fileName, gapMs) {
  const origin = new URL(base).origin;
  const key = randomKey();
  const filePath = `${toolPath(site, folder)}${dataFolder}${fileName}.txt`;
  const response = await request(`${origin}/d-c.php`, {
    minGapMs: gapMs,
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      // The endpoint only answers with a Referer from its own tool page.
      referer: `${base}${folder}`,
    },
    body: new URLSearchParams({ f_p: encodeURIComponent(filePath), k: key }),
  });
  if (!response.ok) return null;
  const payload = await response.text();
  try {
    return decryptAesJson(payload, key);
  } catch {
    return null;
  }
}

// Fetches one database's text files. The first file decides how: a 403 on direct access means
// the site only serves files through /d-c.php, and every later file goes that way too.
function fileFetcher(site, folder, gapMs) {
  let encrypted = false;
  return async (dataFolder, fileName) => {
    if (!encrypted) {
      const direct = await fetchDirect(site.base, folder, dataFolder, fileName, gapMs);
      if (!direct.forbidden) return direct.text;
      encrypted = true;
    }
    return fetchEncrypted(site.base, site, folder, dataFolder, fileName, gapMs);
  };
}

// Most samples a phone's channel can have, as <file> L1, L2, ...
const MOST_NUMBERED_SAMPLES = 8;

// One phone's L and R curves, each the average of its samples: the plain <file> L and any
// numbered ones, for every file the phone book lists. Channels with no readable sample are left out.
async function fetchPhoneCurves(phone, fetchFile, curvesFolder) {
  const curves = {};
  let header = null;
  // `file` may be an array of measurements the site averages into one curve.
  const fileNames = Array.isArray(phone.file) ? phone.file : [phone.file || phone.name];
  for (const channel of CHANNELS) {
    const samples = [];
    for (const fileName of fileNames) {
      const raws = [await fetchFile(curvesFolder, `${fileName} ${channel}`)];
      for (let number = 1; number <= MOST_NUMBERED_SAMPLES; number++) {
        const raw = await fetchFile(curvesFolder, `${fileName} ${channel}${number}`);
        if (!raw) break;
        raws.push(raw);
      }
      for (const raw of raws.filter(Boolean)) {
        const points = parseCurve(raw);
        if (!points) continue;
        samples.push(points);
        header ||= parseHeader(raw);
      }
    }
    const averaged = averageCurves(samples);
    if (averaged) curves[channel] = averaged;
  }
  return { curves, header };
}

// One database on one site. Its own host, so the HTTP layer rate-limits it
// independently of every other task running in parallel.
async function scrapeDatabase(site, db, { manifest, sites, misses, limitPhones, progress, gapMs }) {
  const folder = db.folder || "/";
  const label = `${site.username}${folder}`;
  const configJs = await loadConfig(site.base, folder);
  let paths = dataPaths(configJs);
  let book;
  try {
    book = await getJson(`${site.base}${folder}${paths.phoneBook}`, { minGapMs: gapMs });
  } catch (error) {
    console.warn(`skip ${label}: ${error.message}`);
    return;
  }
  if (!book) {
    console.warn(`skip ${label}: no phone_book`);
    return;
  }

  const deltaReady = Boolean(db.deltaReady);
  const { rig, rigLabel, rigSource, rigConfidence, rigGuess, rigGuessLabel, rigRaw, convertsTo, rigMarker } = classifyRig({ configJs, dbType: db.type, deltaReady });
  sites.set({
    source: site.username,
    measurer: site.name,
    base: site.base,
    folder,
    category: db.type,
    deltaReady,
    rig,
    rigLabel,
    rigSource,
    rigConfidence,
    rigGuess,
    rigGuessLabel,
    rigRaw,
    convertsTo,
    rigMarker,
    dfName: defaultDfFile(configJs),
    targets: extractTargets(configJs),
  });

  let phones = book.flatMap((brand) =>
    (brand.phones || []).map((phone) => ({ brand: brand.name, ...phone }))
  );
  if (limitPhones) phones = phones.slice(0, limitPhones);
  const entryOf = (phone) => ({ source: site.username, folder, model: `${phone.brand} ${phone.name}`.trim() });
  const isSettled = (phone) => manifest.has(entryOf(phone)) || misses.triedLately(entryOf(phone));
  // Only a database with something to fetch needs the graph tool's own paths.
  if (!phones.every(isSettled)) paths = dataPaths(configJs, await loadGraphTool(site.base, folder));

  const fetchFile = fileFetcher(site, folder, gapMs);
  for (const phone of phones) {
    if (isSettled(phone)) {
      progress.skip();
      continue;
    }
    const model = `${phone.brand} ${phone.name}`.trim();
    try {
      const { curves, header } = await fetchPhoneCurves(phone, fetchFile, paths.curves);
      if (Object.keys(curves).length === 0) {
        misses.missed(entryOf(phone));
        continue;
      }
      misses.found(entryOf(phone));
      const channels = {};
      for (const [channel, points] of Object.entries(curves)) {
        writeCurve(site.username, model, channel, curveToText(points), folder);
        channels[channel] = points.length;
      }
      const shareName = Array.isArray(phone.file) ? phone.file[0] : (phone.file || phone.name);
      manifest.add({
        source: site.username,
        measurer: site.name,
        folder,
        ...(rigMarker ? rigForName(rigMarker, shareName) : { rig, rigLabel }),
        rigConfidence,
        rigGuess,
        rigGuessLabel,
        convertsTo,
        model,
        brand: phone.brand,
        channels,
        header,
        reviewScore: phone.reviewScore || null,
        shopLink: phone.shopLink || null,
        url: `${site.base}${folder}?share=${encodeURIComponent(shareName)}`,
      });
      progress.hit(site.username);
    } catch (error) {
      console.warn(`  ${label} ${model}: ${error.message}`);
    }
  }
  console.log(`done ${label}: ${phones.length} models, rig=${rig} (${rigSource || "none"})`);
}

export async function scrapeSquiglink(manifest, { limitSites, limitPhones, site, concurrency = 6, gapMs = 150, progress } = {}) {
  const registry = await getJson(REGISTRY_URL, { minGapMs: 300 });
  if (!registry) throw new Error("could not load squigsites.json");

  let sitesList = registry.map((s) => ({ ...s, base: siteBase(s) })).filter((s) => s.base);
  if (site) sitesList = sitesList.filter((s) => s.username === site);
  if (limitSites) sitesList = sitesList.slice(0, limitSites);

  const sites = new Sites();
  const misses = new Misses();
  // One task per (site, database); independent hosts run in parallel.
  const tasks = sitesList.flatMap((s) => s.dbs.map((db) => ({ site: s, db })));
  console.log(`squiglink: ${tasks.length} databases, concurrency ${concurrency}`);
  const before = progress.newCount;
  await pMap(tasks, ({ site, db }) =>
    scrapeDatabase(site, db, { manifest, sites, misses, limitPhones, progress, gapMs }), concurrency);
  return progress.newCount - before;
}

// Fetch each site's target/compensation curves (Diffuse Field, Harman, the
// reviewer's own target, etc.), stored as `data/<name> Target.txt`. These are
// what the app DF-compensates measurements against. Written under out/targets/
// with a small out/targets.jsonl manifest. Same direct/encrypted paths as
// curves, so hangout-hosted sites (crinacle) come through /d-c.php too.
export async function scrapeTargets({ concurrency = 8, gapMs = 150, progress } = {}) {
  const registry = await getJson(REGISTRY_URL, { minGapMs: 300 });
  if (!registry) throw new Error("could not load squigsites.json");
  const sitesList = registry.map((s) => ({ ...s, base: siteBase(s) })).filter((s) => s.base);
  const tasks = sitesList.flatMap((s) => s.dbs.map((db) => ({ site: s, db })));
  console.log(`targets: ${tasks.length} databases, concurrency ${concurrency}`);
  const records = [];
  await pMap(tasks, async ({ site, db }) => {
    const folder = db.folder || "/";
    let configJs;
    try {
      configJs = await loadConfig(site.base, folder);
    } catch {
      return;
    }
    const names = extractTargets(configJs);
    const { targets: targetFolder } = dataPaths(configJs);
    const fetchFile = fileFetcher(site, folder, gapMs);
    for (const name of names) {
      const raw = await fetchFile(targetFolder, `${name} Target`);
      const points = parseCurve(raw);
      if (!points) continue;
      writeTarget(site.username, name, curveToText(points), folder);
      records.push({ source: site.username, folder, name, points: points.length, url: `${site.base}${folder}` });
      if (progress) progress.hit(`${site.username}:targets`);
    }
  }, concurrency);
  fs.writeFileSync(path.join(OUT_DIR, "targets.jsonl"), records.map((r) => JSON.stringify(r)).join("\n") + "\n");
  console.log(`targets: wrote ${records.length} target curves across sites`);
  return records.length;
}

// Classify every (site, database)'s rig from configs only, no curve fetching.
// Returns a map keyed by `source|folder`, used to refresh labels on data
// already scraped. Rebuilds sites.json as a side effect.
export async function indexSites({ concurrency = 12 } = {}) {
  const registry = await getJson(REGISTRY_URL, { minGapMs: 150 });
  if (!registry) throw new Error("could not load squigsites.json");
  const sitesList = registry.map((s) => ({ ...s, base: siteBase(s) })).filter((s) => s.base);
  const sites = new Sites();
  const index = new Map();
  const tasks = sitesList.flatMap((s) => s.dbs.map((db) => ({ site: s, db })));
  await pMap(tasks, async ({ site, db }) => {
    const folder = db.folder || "/";
    const configJs = await loadConfig(site.base, folder);
    const deltaReady = Boolean(db.deltaReady);
    const { rig, rigLabel, rigSource, rigConfidence, rigGuess, rigGuessLabel, rigRaw, convertsTo, rigMarker } = classifyRig({ configJs, dbType: db.type, deltaReady });
    const record = {
      source: site.username, measurer: site.name, base: site.base, folder,
      category: db.type, deltaReady, rig, rigLabel, rigSource, rigConfidence, rigGuess, rigGuessLabel, rigRaw, convertsTo, rigMarker,
      dfName: defaultDfFile(configJs),
      targets: extractTargets(configJs),
    };
    sites.set(record);
    index.set(`${site.username}|${folder}`, record);
  }, concurrency);
  return index;
}
