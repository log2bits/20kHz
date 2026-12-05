// AutoEQ's measurements folder: oratory1990, Innerfidelity, Rtings, the old
// Headphone.com data and several squig.link measurers. Rather than fetching
// thousands of files over HTTP, it keeps a shallow sparse git clone under
// out/repos/autoeq and pulls it each run, so an update only downloads what
// changed. Each file is one curve, left and right already averaged.
//
// Layout: measurements/<measurer>/data/<form>/[<rig>/]<model>.csv. A rig folder
// names the rig. Otherwise the measurer's name_index.tsv says, per model, unless
// the curve came from a squig.link site that marks which rig each curve is from.
// AutoEQ ships no DF per measurer, so these sites have none.

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { OUT_DIR, Sites } from "../lib/store.js";
import { categoryFrom, importMeasurement, isCurveFile, rigFrom, withoutExtension } from "./folder.js";
import { rigForName } from "../lib/rig.js";

const SOURCE = "autoeq";
const REPO_URL = "https://github.com/jaakkopasanen/AutoEq.git";
const BRANCH = "master";
const TREE_URL = `https://github.com/jaakkopasanen/AutoEq/tree/${BRANCH}/measurements`;
const BLOB_URL = `https://github.com/jaakkopasanen/AutoEq/blob/${BRANCH}/measurements`;
const MEASUREMENTS = "measurements";

function git(args, cwd) {
  execFileSync("git", args, { cwd, stdio: ["ignore", "ignore", "inherit"] });
}

// Clones only the measurements folder, without history, or brings it up to date.
function syncRepo(repo) {
  if (!fs.existsSync(path.join(repo, ".git"))) {
    fs.mkdirSync(path.dirname(repo), { recursive: true });
    git(["clone", "--quiet", "--depth", "1", "--filter=blob:none", "--sparse", "--branch", BRANCH, REPO_URL, repo]);
  } else {
    git(["fetch", "--quiet", "--depth", "1", "origin", BRANCH], repo);
    git(["reset", "--quiet", "--hard", "FETCH_HEAD"], repo);
  }
  git(["sparse-checkout", "set", MEASUREMENTS], repo);
}

// name_index.tsv: url, source_name, name, form, rig. `name` is the file name,
// or empty when it's the same as source_name. `url` is where AutoEQ got the curve.
function indexByModel(measurerDir) {
  const file = path.join(measurerDir, "name_index.tsv");
  const byModel = new Map();
  if (!fs.existsSync(file)) return byModel;
  const [header, ...lines] = fs.readFileSync(file, "utf8").split(/\r?\n/);
  const columns = header.split("\t");
  const at = (fields, name) => fields[columns.indexOf(name)] ?? "";
  for (const line of lines) {
    const fields = line.split("\t");
    const model = at(fields, "name") || at(fields, "source_name");
    if (model) byModel.set(model, { rig: at(fields, "rig").trim(), url: at(fields, "url") });
  }
  return byModel;
}

// The squig.link site with a rig marker that a curve came from, and the curve's file name there.
function markedSource(url, markedSites) {
  const site = markedSites.find((record) => url.startsWith(`${record.base}${record.folder}data/`));
  return site && { rigMarker: site.rigMarker, name: decodeURIComponent(url.slice(url.lastIndexOf("/") + 1)) };
}

// Picks each AutoEQ curve's rig. A rig folder names it. A curve copied from a squig.link site
// that marks its rigs takes the rig its file name marks, since AutoEQ gives the whole site one
// rig. Otherwise name_index.tsv says. `markedSites` are site records with a `rigMarker`.
export function autoeqRigs(root, markedSites) {
  const indexes = new Map();
  return (measurer, model, rigFolder) => {
    if (rigFolder) return rigFrom(rigFolder);
    if (!indexes.has(measurer)) indexes.set(measurer, indexByModel(path.join(root, measurer)));
    const indexed = indexes.get(measurer).get(model);
    const marked = indexed?.url && markedSource(indexed.url, markedSites);
    return marked ? rigForName(marked.rigMarker, marked.name) : rigFrom(indexed?.rig);
  };
}

export function autoeqRoot() {
  return path.join(OUT_DIR, "repos", SOURCE, MEASUREMENTS);
}

function subfolders(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

function curveFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isFile() && isCurveFile(entry.name)).map((entry) => entry.name);
}

export async function scrapeAutoeq(manifest, { progress, limitPhones } = {}) {
  console.log("autoeq: syncing the AutoEQ repo");
  syncRepo(path.join(OUT_DIR, "repos", SOURCE));
  const sites = new Sites();
  const before = progress.newCount;
  const root = autoeqRoot();
  const rigOf = autoeqRigs(root, [...sites.byKey.values()].filter((record) => record.rigMarker));
  for (const measurer of subfolders(root).sort()) {
    const dataDir = path.join(root, measurer, "data");
    if (!fs.existsSync(dataDir)) continue;
    for (const form of subfolders(dataDir)) {
      const category = categoryFrom(form);
      if (!category) continue;
      // Files straight under the form folder, then one site per rig folder.
      const groups = [{ dir: path.join(dataDir, form), rigFolder: null }].concat(
        subfolders(path.join(dataDir, form)).map((rigFolder) => ({ dir: path.join(dataDir, form, rigFolder), rigFolder })),
      );
      for (const { dir, rigFolder } of groups) {
        let files = curveFiles(dir);
        if (files.length === 0) continue;
        if (limitPhones) files = files.slice(0, limitPhones);
        const relative = path.relative(root, dir).split(path.sep);
        const folder = `/${relative.join("/")}/`;
        sites.set({ source: SOURCE, measurer, base: TREE_URL, folder, category, targets: [] });
        for (const file of files) {
          const model = withoutExtension(file);
          const record = {
            source: SOURCE,
            measurer,
            folder,
            ...rigOf(measurer, model, rigFolder),
            model,
            brand: "",
            url: `${BLOB_URL}/${[...relative, file].map(encodeURIComponent).join("/")}`,
          };
          importMeasurement(manifest, progress, record, { avg: path.join(dir, file) });
        }
      }
    }
  }
  return progress.newCount - before;
}
