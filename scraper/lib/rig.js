// Work out which measurement rig a site used, since diffuse-field compensation
// later depends on it. Sites don't report it in one place, so we read the
// config's text fields in priority order and match against known rig names.
// Anything we can't pin down is "unknown" rather than a guess.

// Canonical rigs. `id` is what the app keys DF curves on; `label` is for display.
const RIGS = [
  { id: "bk-5128", label: "B&K 5128", re: /\b5128\b|b&k\s*5128|type\s*5128/i },
  { id: "gras-43ag", label: "GRAS 43AG", re: /gras\s*43ag|43ag-?7?/i },
  { id: "gras-45ca", label: "GRAS 45CA", re: /gras\s*45ca|45ca/i },
  { id: "gras-45cc", label: "GRAS 45CC", re: /gras\s*45cc|45cc/i },
  { id: "kemar-kb501x", label: "KEMAR KB50xx pinna", re: /kb50[01x]x/i },
  { id: "kemar-kb006x", label: "KEMAR KB006X pinna", re: /kb006x/i },
  { id: "kemar", label: "KEMAR", re: /kemar/i },
  { id: "gras-45bc", label: "GRAS 45BC KEMAR", re: /45bc/i },
  { id: "gras-43ac", label: "GRAS 43AC", re: /43ac/i },
  { id: "hms-ii3", label: "HEAD acoustics HMS II.3", re: /hms\s*ii\.?3/i },
  // GRAS RA0045 is an IEC 60318-4 ear simulator.
  { id: "iec-60318-4", label: "IEC 60318-4 (711)", re: /ra0045/i },
  // 711 last: its clone wording overlaps nothing above, and it's the common case.
  { id: "iec-60318-4", label: "IEC 60318-4 (711)", re: /iec\s*-?\s*60318-?4|iec\s*-?\s*711|clone\s*iec\s*-?\s*711|\b711\b|711\s*coupler/i },
];

export function matchRig(text) {
  if (!text) return null;
  for (const rig of RIGS) {
    if (rig.re.test(text)) return rig;
  }
  return null;
}

// A config string field's value. Reads to the matching close quote, so an apostrophe inside a
// double-quoted string (world's) doesn't cut the value short. Template literals span lines.
export function configField(configJs, name) {
  const m = configJs.match(new RegExp(String.raw`\b${name}\s*=\s*(["'` + "`" + String.raw`])((?:\\[\s\S]|(?!\1)[\s\S])*)\1`, "i"));
  return m ? m[2] : "";
}

// Pull the config fields that plausibly name a rig, in the order we trust them.
// `rig_description` is the author's own on-graph label, so it wins.
export function rigSignalsFromConfig(configJs) {
  return [
    { source: "rig_description", text: configField(configJs, "rig_description") },
    { source: "watermark_text", text: configField(configJs, "watermark_text") },
    { source: "page_description", text: configField(configJs, "page_description") },
    { source: "page_title", text: configField(configJs, "page_title") },
  ].filter((s) => s.text);
}

// Some sites measure on two rigs and mark the curves from one, like Kuulokenurkka's watermark
// "** Measured with KB501X pinna". Their about text names the rig the unmarked curves are from
// and mentions the same marker. Null unless the config says both.
export function rigMarkerFromConfig(configJs) {
  const watermark = configField(configJs, "watermark_text").match(/^\s*([^\w\s]+)\s+(.+)$/);
  const marked = watermark && matchRig(watermark[2]);
  if (!marked) return null;
  const marker = watermark[1];
  const aboutField = configJs.match(/\bwhichAccessoriesToUse\s*=\s*(\w+)/)?.[1];
  const about = aboutField ? configField(configJs, aboutField) : "";
  if (!about.includes(marker)) return null;
  const unmarked = RIGS.find((rig) => rig.id !== marked.id && rig.re.test(about));
  if (!unmarked) return null;
  return { marker, rig: marked.id, rigLabel: marked.label, unmarkedRig: unmarked.id, unmarkedRigLabel: unmarked.label };
}

// The rig of one curve on a site with a rig marker, from the curve's file name.
export function rigForName(rigMarker, name) {
  return name.includes(rigMarker.marker)
    ? { rig: rigMarker.rig, rigLabel: rigMarker.rigLabel }
    : { rig: rigMarker.unmarkedRig, rigLabel: rigMarker.unmarkedRigLabel };
}

// Decide a rig from config signals, the registry's database type, and the
// delta-ready flag. We only look at named config fields, never the whole
// config, so target names like "∆ 5128DF" can't be mistaken for the rig.
//
// `convertsTo` records a conversion the site offers but didn't measure on: a
// delta-ready site publishes its native curves plus a delta to another rig,
// applied in the browser. The raw files we scrape are the native rig.
export function classifyRig({ configJs = "", dbType = "", deltaReady = false } = {}) {
  return { ...siteRig({ configJs, dbType, deltaReady }), rigMarker: rigMarkerFromConfig(configJs) };
}

function siteRig({ configJs, dbType, deltaReady }) {
  // `rigConfidence` says how much to trust the rig: "stated" when the site
  // names it, "registry" from the registry's own type, "inferred" when we
  // deduced it (overridable in the app), "none" when unknown.
  for (const signal of rigSignalsFromConfig(configJs)) {
    const rig = matchRig(signal.text);
    if (rig) return { rig: rig.id, rigLabel: rig.label, rigSource: signal.source, rigConfidence: "stated", rigGuess: null, rigGuessLabel: null, rigRaw: signal.text, convertsTo: null };
  }
  // The registry marks natively-5128 databases as "5128" (and they are not
  // delta-ready). earphonesarchive is one.
  if (/5128/.test(dbType)) {
    return { rig: "bk-5128", rigLabel: "B&K 5128", rigSource: "registry-type", rigConfidence: "registry", rigGuess: null, rigGuessLabel: null, rigRaw: dbType, convertsTo: null };
  }
  // Delta-ready without an explicit rig: the site offers a 5128 conversion, so
  // its native data is NOT a 5128. The native coupler is probably a clone
  // IEC-711 (the usual IEM rig), but neither the site nor the curves confirm
  // it, so the rig stays "unknown" and the 711 hunch rides along as `rigGuess`
  // for the rig-guesser model to fact-check later.
  if (deltaReady) {
    return {
      rig: "unknown",
      rigLabel: "Unknown",
      rigSource: "delta-ready",
      rigConfidence: "guess",
      rigGuess: "iec-60318-4",
      rigGuessLabel: "IEC 60318-4 (711)",
      rigRaw: "deltaReady: 5128 conversion offered, native rig not stated",
      convertsTo: "bk-5128",
    };
  }
  return { rig: "unknown", rigLabel: "Unknown", rigSource: null, rigConfidence: "none", rigGuess: null, rigGuessLabel: null, rigRaw: null, convertsTo: null };
}
