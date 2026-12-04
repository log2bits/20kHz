// What the search finds: built-in DF curves, the static database under /catalog/, and in dev
// the fixtures' curves. Every entry says where it came from, so the graph can credit it.

import { builtinCompensations } from "./core";
import { DEV_FIXTURES_URL } from "./loading";
import type { DeviceKind, Rig } from "./types";

export type EntryKind = "measurement" | "target" | "bounds" | "compensation";

export const KIND_LABELS: Record<EntryKind, string> = {
  measurement: "Measurement",
  target: "Target",
  bounds: "Bounds",
  compensation: "DF curve",
};

/** Ties in the results list go in this order, so an empty search lists headphones first. */
const KIND_ORDER = Object.keys(KIND_LABELS) as EntryKind[];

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
  /** The built-in DF a raw curve loses. Left out when it's already compensated. */
  df?: string;
  source?: string;
  measurer?: string;
  /** For a measurement or target. Two or more files are averaged, like left and right. */
  files?: string[];
  upper?: string;
  lower?: string;
  /** A built-in DF curve's id, for compensation entries. */
  builtinId?: string;
}

interface CatalogIndex {
  entries: CatalogEntry[];
}

const CATALOG_URL = `${import.meta.env.BASE_URL}catalog/`;
const fixture = (name: string) => DEV_FIXTURES_URL + encodeURIComponent(name);
const FIXTURE_SOURCE = "Test fixture, dev server only";

// The fixtures' data, served by the dev server only. The bounds are traced from a
// Headphones.com article and can't ship until they say yes. A function, so a build drops it.
function devEntries(): CatalogEntry[] {
  return [
    {
      id: "dev-logitech",
      kind: "measurement",
      name: "Logitech headset",
      keywords: ["g hub"],
      rig: "bk5128",
      deviceKind: "over_ear",
      df: "5128",
      source: FIXTURE_SOURCE,
      files: [fixture("Logitech.txt")],
    },
    {
      id: "dev-ft1",
      kind: "measurement",
      name: "FT1",
      rig: "bk5128",
      deviceKind: "over_ear",
      df: "5128",
      source: FIXTURE_SOURCE,
      files: [fixture("FT1.txt")],
    },
    {
      id: "dev-prototype-over-ear",
      kind: "measurement",
      name: "Prototype over-ear measurement, L and R average",
      rig: "bk5128",
      deviceKind: "over_ear",
      df: "5128",
      source: FIXTURE_SOURCE,
      files: [fixture("measurement_5128_LR_average.txt")],
    },
    {
      id: "dev-nothing-ear-3",
      kind: "measurement",
      name: "Nothing Ear (3)",
      keywords: ["ear3", "iem"],
      deviceKind: "iem",
      df: "iem",
      source: FIXTURE_SOURCE,
      files: [
        fixture("Nothing Ear (3) L.txt"),
        fixture("Nothing Ear (3) R.txt"),
      ],
    },
    {
      id: "dev-over-ear-bounds",
      kind: "bounds",
      name: "Over-ear preference bounds",
      keywords: ["headphones.com", "headphone"],
      deviceKind: "over_ear",
      source: "Traced from a Headphones.com article, dev server only",
      upper: fixture("bound_upper.txt"),
      lower: fixture("bound_lower.txt"),
    },
    {
      id: "dev-iem-bounds",
      kind: "bounds",
      name: "IEM preference bounds",
      keywords: ["headphones.com"],
      deviceKind: "iem",
      source: "Traced from a Headphones.com article, dev server only",
      upper: fixture("iem_bound_upper.txt"),
      lower: fixture("iem_bound_lower.txt"),
    },
  ];
}

function compensationEntries(): CatalogEntry[] {
  return builtinCompensations().map((compensation) => ({
    id: `df-${compensation.id}`,
    kind: "compensation",
    name: compensation.name,
    keywords: ["diffuse field", "df", "compensation", compensation.note ?? ""],
    source: compensation.note,
    builtinId: compensation.id,
  }));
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

/** Every entry the search can find. Call once the wasm core is loaded. */
export async function loadCatalog(): Promise<CatalogEntry[]> {
  const stored = await fetchIndex();
  return [
    ...stored,
    ...(import.meta.env.DEV ? devEntries() : []),
    ...compensationEntries(),
  ];
}

/** One line under the name: the rig, raw or compensated, and the source. */
export function entryDetail(entry: CatalogEntry): string {
  const parts = [
    entry.deviceKind === "iem"
      ? "IEM"
      : entry.deviceKind === "over_ear"
        ? "Over-ear"
        : "",
    entry.rig ? RIG_NAMES[entry.rig] : "",
  ];
  if (entry.kind === "measurement" || entry.kind === "target")
    parts.push(entry.df ? "raw" : "compensated");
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
        a.entry.name.localeCompare(b.entry.name),
    )
    .map(({ entry }) => entry);
}
