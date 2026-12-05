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
// repeat samples and multi-file entries. Samples can sit on different frequency
// grids and at different levels (one REW export at 70 dB, another at 95 dB), so
// each is read on the first sample's grid, on a log frequency axis, and shifted
// to the first sample's level before averaging. Matching points by exact
// frequency instead wove the samples together into a zigzag.
export function averageCurves(curves) {
  const present = curves.filter((c) => c && c.length).map((c) => [...c].sort((a, b) => a[0] - b[0]));
  if (present.length === 0) return null;
  if (present.length === 1) return present[0];
  const [first, ...others] = present;
  const sums = first.map(([, value]) => value);
  const counts = first.map(() => 1);
  for (const other of others) {
    const read = first.map(([frequency]) => valueAt(other, frequency));
    const overlap = read.map((value, index) => value - first[index][1]).filter(Number.isFinite);
    if (overlap.length === 0) continue;
    const shift = overlap.reduce((sum, value) => sum + value, 0) / overlap.length;
    read.forEach((value, index) => {
      if (!Number.isFinite(value)) return;
      sums[index] += value - shift;
      counts[index] += 1;
    });
  }
  return first.map(([frequency], index) => [frequency, sums[index] / counts[index]]);
}

// The curve's value at `frequency`, interpolated on a log frequency axis. NaN
// outside the curve's range, so a shorter sample doesn't get stretched.
function valueAt(curve, frequency) {
  if (frequency < curve[0][0] || frequency > curve[curve.length - 1][0]) return NaN;
  let low = 0;
  let high = curve.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (curve[middle][0] <= frequency) low = middle;
    else high = middle;
  }
  const [lowFrequency, lowValue] = curve[low];
  const [highFrequency, highValue] = curve[high];
  if (highFrequency === lowFrequency) return lowValue;
  const share = Math.log(frequency / lowFrequency) / Math.log(highFrequency / lowFrequency);
  return lowValue + share * (highValue - lowValue);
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
