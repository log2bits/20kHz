// What the search finds besides database products: built-in DF curves, the database's targets
// and bounds, and the static index under /catalog/. Every entry says where it came from, so
// the graph can credit it.

import { targetDfStatus, type DatabaseTarget, type DfStatus } from "./database.svelte";
import type { DeviceKind, NamedCurve, Rig } from "./types";

/** An ear is one person's ear response, listed in the workspace for its kind of headphone. */
export type EntryKind = "measurement" | "target" | "bounds" | "compensation" | "ear";

export const KIND_LABELS: Record<EntryKind, string> = {
  measurement: "Measurement",
  target: "Target",
  bounds: "Bounds",
  compensation: "DF curve",
  ear: "Ear response",
};

/** Ties in the results list go in this order, so an empty search lists headphones first. */
const KIND_ORDER = Object.keys(KIND_LABELS) as EntryKind[];
/** Sorts after every ranked target. */
const UNRANKED = Number.MAX_SAFE_INTEGER;
/** Sorts before every ranked target, since the ranks start at 0. */
const BEFORE_RANKED = -1;

export const RIG_NAMES: Record<Rig, string> = {
  bk5128: "B&K 5128",
  iec711: "IEC 711",
  gras43ag: "GRAS 43AG",
  gras45ca: "GRAS 45CA",
  gras45cc: "GRAS 45CC",
  other: "other rig",
};

export interface CatalogEntry {
  id: string;
  kind: EntryKind;
  name: string;
  /** More words that should find it, like a brand or a nickname. */
  keywords?: string[];
  rig?: Rig;
  deviceKind?: DeviceKind;
  /** The id of the DF a raw curve loses. Left out when it's already compensated. */
  df?: string;
  source?: string;
  measurer?: string;
  /** For a measurement or target. Two or more files are averaged, like left and right. */
  files?: string[];
  /** For an ear response, the file in catalog/ears that holds its group's every ear, in place
   *  of `files`. */
  earPack?: string;
  upper?: string;
  lower?: string;
  /** The DF's id in the DF list, for compensation entries. */
  compensationId?: string;
  /** Where it was published. */
  url?: string;
  /** A target or bounds in the measurement database. */
  databaseTarget?: number;
  /** Drawn on a rig whose DF no one knows, so it's raw without a DF. */
  unknownDf?: boolean;
  /** How far to trust its DF, for a database target. */
  dfStatus?: DfStatus;
  /** Breaks ties in the results, like how many sites publish a target. */
  popularity?: number;
  /** Puts well-known targets first, in a hand-made order, lowest first. */
  rank?: number;
  /** A target halfway between the bounds `databaseTarget`'s upper and lower curves. */
  boundsMiddle?: boolean;
}

interface CatalogIndex {
  entries: CatalogEntry[];
}

const CATALOG_URL = `${import.meta.env.BASE_URL}catalog/`;

/** Every DF in the list that measurements use, built in or from the database, as search
 *  entries, the most used first. One only site targets are drawn on stays out. */
export function compensationEntries(compensations: NamedCurve[]): CatalogEntry[] {
  return compensations
    .filter((compensation) => compensation.measurements !== 0)
    .map((compensation) => ({
      id: `df-${compensation.id}`,
      kind: "compensation",
      name: compensation.name,
      keywords: ["diffuse field", "df", "compensation"],
      deviceKind: compensation.curve.meta.kind,
      source: [measurementCount(compensation.measurements), compensation.note].filter(Boolean).join(". "),
      compensationId: compensation.id,
      popularity: compensation.measurements,
    }));
}

function measurementCount(count: number | undefined): string {
  if (count === undefined) return "";
  return `${count.toLocaleString()} measurement${count === 1 ? "" : "s"}`;
}

/** The static index, with its file paths made absolute. A missing index is an empty one. */
async function fetchIndex(): Promise<CatalogEntry[]> {
  try {
    const response = await fetch(`${CATALOG_URL}index.json`);
    if (!response.ok) return [];
    const index = (await response.json()) as CatalogIndex;
    const absolute = (path: string | undefined) =>
      path && new URL(path, new URL(CATALOG_URL, location.href)).href;
    return index.entries.map((entry) => ({
      ...entry,
      files: entry.files?.map((file) => absolute(file)!),
      upper: absolute(entry.upper),
      lower: absolute(entry.lower),
    }));
  } catch {
    return [];
  }
}

/** The database's targets and bounds as search entries. `dfId` turns a DF index into its id. */
export function databaseTargetEntries(targets: DatabaseTarget[], dfId: (index: number | undefined) => string | null): CatalogEntry[] {
  const entries = targets.map((target): CatalogEntry => ({
    id: `db-target-${target.target}`,
    kind: target.kind === "bounds" ? "bounds" : "target",
    name: target.name,
    keywords: [target.credit, target.dev_only ? "dev only" : ""],
    deviceKind: target.category === "headphones" ? "over_ear" : "iem",
    source: target.dev_only ? `${target.credit}, dev server only` : target.credit,
    df: dfId(target.df) ?? undefined,
    databaseTarget: target.target,
    url: target.url,
    unknownDf: target.df_source === "unknown",
    dfStatus: targetDfStatus(target),
    popularity: target.sites ?? 1,
    rank: target.rank,
  }));
  const middles = entries
    .filter((entry) => entry.kind === "bounds")
    .map((bounds): CatalogEntry => ({
      ...bounds,
      id: `${bounds.id}-middle`,
      kind: "target",
      name: `${bounds.name.replace(/ bounds$/i, "")} middle`,
      keywords: [...(bounds.keywords ?? []), "middle", "center", "bounds"],
      boundsMiddle: true,
      rank: BEFORE_RANKED,
    }));
  return [...middles, ...entries];
}

/** The static index's entries. */
export async function loadCatalog(): Promise<CatalogEntry[]> {
  return fetchIndex();
}

/** One line under the name: the rig, raw or compensated, and the source. The device mode
 *  already says whether it's for IEMs or headphones. */
export function entryDetail(entry: CatalogEntry): string {
  const parts = [entry.rig ? RIG_NAMES[entry.rig] : ""];
  if (entry.kind === "measurement" || entry.kind === "target")
    parts.push(entry.df || entry.unknownDf ? "raw" : "compensated");
  if (entry.measurer) parts.push(`by ${entry.measurer}`);
  if (entry.source) parts.push(entry.source);
  return parts.filter(Boolean).join(", ");
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

const WHOLE_WORD_MATCH = 3;
export const WORD_START_MATCH = 2;
const INSIDE_WORD_MATCH = 1;

/** How well a name alone matches `query`, the same for products, brands and entries so
 *  their results can be compared: per word of the query, 3 for a whole word of the name, 2
 *  for the start of one and 1 for anywhere in the run-together name, averaged. 0 when some
 *  word isn't in it at all. The query run together counts as one word too, so "hd 600"
 *  matches "HD600" as well as "HD 600". */
export function nameMatch(name: string, query: string): number {
  const tokens = words(query);
  if (tokens.length === 0) return 0;
  const nameWords = words(name);
  const runTogether = nameWords.join("");
  const wordMatch = (token: string): number => {
    if (nameWords.includes(token)) return WHOLE_WORD_MATCH;
    if (nameWords.some((word) => word.startsWith(token))) return WORD_START_MATCH;
    return runTogether.includes(token) ? INSIDE_WORD_MATCH : 0;
  };
  const perWord = tokens.map(wordMatch);
  const split = perWord.includes(0) ? 0 : perWord.reduce((sum, match) => sum + match, 0) / tokens.length;
  return Math.max(split, wordMatch(tokens.join("")));
}

/** How well `entry` matches `query`, or 0 when some word of the query isn't in it. Words
 *  that start a word in the entry count most. "ear3" finds "Ear (3)" through the run-together text. */
export function matchScore(entry: CatalogEntry, query: string): number {
  const tokens = words(query);
  if (tokens.length === 0) return 1;
  const text = [
    entry.name,
    ...(entry.keywords ?? []),
    entry.source ?? "",
    entry.measurer ?? "",
    KIND_LABELS[entry.kind],
    entry.rig ? RIG_NAMES[entry.rig] : "",
  ].join(" ");
  const entryWords = words(text);
  const runTogether = entryWords.join("");
  let score = 0;
  for (const token of tokens) {
    if (entryWords.some((word) => word.startsWith(token))) score += 3;
    else if (runTogether.includes(token)) score += 1;
    else return 0;
  }
  if (entry.name.toLowerCase().startsWith(query.trim().toLowerCase()))
    score += 2;
  return score;
}

export function search(
  entries: CatalogEntry[],
  query: string,
  kind: EntryKind | null,
): CatalogEntry[] {
  return entries
    .filter((entry) => kind === null || entry.kind === kind)
    .map((entry) => ({ entry, score: matchScore(entry, query) }))
    .filter(({ score }) => score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        KIND_ORDER.indexOf(a.entry.kind) - KIND_ORDER.indexOf(b.entry.kind) ||
        (a.entry.rank ?? UNRANKED) - (b.entry.rank ?? UNRANKED) ||
        (b.entry.popularity ?? 0) - (a.entry.popularity ?? 0) ||
        a.entry.name.localeCompare(b.entry.name),
    )
    .map(({ entry }) => entry);
}
