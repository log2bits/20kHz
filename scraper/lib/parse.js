// Pull frequency/value pairs out of the text these sites serve.
// Squiglink and hangout files are tab or space separated, sometimes with a
// header line and a third column (weighting). Decimal commas show up too.

export function parseCurve(text) {
  if (!text) return null;
  const points = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("*") || line.startsWith("#")) continue;

    const parts = line.split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 2) continue;

    // A decimal comma ("-10,6") splits into two parts, so rejoin pairs.
    const numbers = normalizeDecimalCommas(parts);
    const frequency = Number(numbers[0]);
    const value = Number(numbers[1]);
    if (!Number.isFinite(frequency) || !Number.isFinite(value)) continue;
    if (frequency <= 0) continue;
    points.push([frequency, value]);
  }
  return points.length ? points : null;
}

// Turn ["-10", "6", "..."] back into ["-10.6", ...] when a decimal comma got
// split. Only applies when every token is a bare integer, which is the giveaway.
function normalizeDecimalCommas(parts) {
  const allBareIntegers = parts.every((p) => /^-?\d+$/.test(p));
  if (!allBareIntegers || parts.length % 2 !== 0) return parts;
  const merged = [];
  for (let i = 0; i < parts.length; i += 2) {
    merged.push(`${parts[i]}.${parts[i + 1]}`);
  }
  return merged;
}

export function curveToText(points) {
  // Round the dB value to 0.001: finer than any rig resolves, and it keeps
  // averaged curves from writing 16-digit floats. Frequency is left as-is.
  return points.map(([f, v]) => `${f}\t${roundValue(v)}`).join("\n") + "\n";
}

function roundValue(v) {
  return Math.round(v * 1000) / 1000;
}

// Average several measurements of one channel in dB, the way the sites combine
// repeat samples and multi-file entries. They share a frequency grid, so this
// averages by matching frequency; a point missing from some curves averages
// over the ones that have it.
export function averageCurves(curves) {
  const present = curves.filter((c) => c && c.length);
  if (present.length === 0) return null;
  if (present.length === 1) return present[0];
  const sum = new Map();
  for (const curve of present) {
    for (const [frequency, value] of curve) {
      const entry = sum.get(frequency) || [0, 0];
      entry[0] += value;
      entry[1] += 1;
      sum.set(frequency, entry);
    }
  }
  return [...sum.entries()]
    .map(([frequency, [total, count]]) => [frequency, total / count])
    .sort((a, b) => a[0] - b[0]);
}

// REW and AudioTools exports put provenance in leading "*" comment lines:
// measurement date, the source gear, smoothing and step. Keep what's there so
// the app can show how a curve was made.
export function parseHeader(text) {
  if (!text) return null;
  const patterns = {
    date: /^\*\s*Dated:\s*(.+)$/im,
    source: /^\*\s*Source:\s*(.+)$/im,
    smoothing: /^\*\s*Smoothing:\s*(.+)$/im,
    frequencyStep: /^\*\s*Frequency Step:\s*(.+)$/im,
    measuredBy: /measured by\s*(.+)$/im,
  };
  const header = {};
  for (const [key, re] of Object.entries(patterns)) {
    const m = text.match(re);
    if (m) header[key] = m[1].trim();
  }
  return Object.keys(header).length ? header : null;
}
