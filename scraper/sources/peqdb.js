// peqDB (peqdb.com/studio). Unlike the squig.link sites, peqDB ships its whole
// catalog as two files the studio page loads at startup:
//   - the HTML embeds `window.__INDEX__`, a tree of
//     category -> measurer -> model -> variant -> [recordStart, recordCount]
//   - /data/graph-data.bin is a flat array of fixed 776-byte curve records.
// Each record is two float32 (scale, offset) followed by 384 int16 samples on a
// log frequency axis from 20 Hz to 20 kHz. The studio decodes a sample s as
// `scale * s - offset` dB (see the `un`/`ln` pair in its bundle).
//
// peqDB is an aggregator: its measurers (Sai, Hangout.Audio, Paul Wasabii, ...)
// are the same reviewers behind the squig.link sites, re-sampled onto one grid.
// It doesn't state which coupler each measurer used, so we record the measurer
// and leave the rig unknown, to cross-reference later.

import fs from "node:fs";
import path from "node:path";
import { request, getText } from "../lib/http.js";
import { curveToText, averageCurves } from "../lib/parse.js";
import { writeCurve, OUT_DIR } from "../lib/store.js";

const STUDIO_URL = "https://peqdb.com/studio";
const ORIGIN = "https://peqdb.com";
const SAMPLES = 384;
const RECORD_BYTES = 8 + SAMPLES * 2; // two float32 + 384 int16 = 776
const F_MIN = 20;
const F_MAX = 20000;

// The log-spaced frequency axis the studio uses, built once. Rounded to 2
// decimals to match what its download button writes.
const FREQUENCIES = (() => {
  const logMin = Math.log(F_MIN);
  const span = Math.log(F_MAX) - logMin;
  return Array.from({ length: SAMPLES }, (_, k) =>
    round(Math.exp(logMin + (k * span) / (SAMPLES - 1)), 2)
  );
})();

function round(x, digits) {
  const p = 10 ** digits;
  return Math.round(x * p) / p;
}

// Decode one 776-byte record at `index` into [frequency, dB] points.
function decodeRecord(arrayBuffer, index) {
  const offset = RECORD_BYTES * index;
  const [scale, off] = new Float32Array(arrayBuffer, offset, 2);
  const samples = new Int16Array(arrayBuffer, offset + 8, SAMPLES);
  const points = new Array(SAMPLES);
  for (let k = 0; k < SAMPLES; k++) {
    points[k] = [FREQUENCIES[k], round(scale * samples[k] - off, 3)];
  }
  return points;
}

// A variant's records are laid out as all left samples then all right samples
// (dm = {2:[L,R], 4:[L1,L2,R1,R2], 6:[L1,L2,L3,R1,R2,R3]} in the bundle).
// Average each side into one L and one R curve. A lone record is a single
// channel; an odd count (a handful of entries) averages into one curve.
function channelsFromRecords(records) {
  if (records.length === 1) return { L: records[0] };
  if (records.length % 2 === 0) {
    const half = records.length / 2;
    return {
      L: averageCurves(records.slice(0, half)),
      R: averageCurves(records.slice(half)),
    };
  }
  return { L: averageCurves(records) };
}

async function loadIndex() {
  const html = await getText(STUDIO_URL, { minGapMs: 500 });
  if (!html) throw new Error("could not load peqdb studio page");
  const match = html.match(/window\.__INDEX__\s*=\s*(\{[\s\S]*?\});/);
  if (!match) throw new Error("could not find __INDEX__ on the studio page");
  const index = JSON.parse(match[1]);
  const preload = html.match(/id="graph-data-preload"[^>]*href="([^"]+)"/);
  const dataPath = preload ? preload[1] : "/data/graph-data.bin";
  return { index, dataUrl: new URL(dataPath, ORIGIN).href };
}

// Download the curve blob once and keep it under out/ so a resumed run reuses
// it instead of pulling 20 MB again. The ?v= query is a content hash, so a new
// version lands at a new file.
async function loadGraphData(dataUrl) {
  const version = new URL(dataUrl).searchParams.get("v") || "latest";
  const cache = path.join(OUT_DIR, `peqdb-graph-data.${version}.bin`);
  if (fs.existsSync(cache)) {
    const buf = fs.readFileSync(cache);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  }
  const response = await request(dataUrl, { minGapMs: 500 });
  if (!response.ok) throw new Error(`graph-data.bin: ${response.status}`);
  const arrayBuffer = await response.arrayBuffer();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(cache, Buffer.from(arrayBuffer));
  return arrayBuffer;
}

// The studio's share link selects a curve by measurer|model|variant.
function sourceUrl(measurer, model, variant) {
  const params = new URLSearchParams({ phones: `${measurer}|${model}|${variant}` });
  return `${STUDIO_URL}/?${params.toString()}`;
}

// A readable model name: the catalog's model key already carries the brand, so
// only append a variant that adds something (not blank, not the model repeated).
function displayModel(model, variant) {
  if (!variant) return model;
  if (variant.toLowerCase() === model.toLowerCase()) return model;
  return `${model} ${variant}`.trim();
}

export async function scrapePeqdb(manifest, { limitPhones, progress } = {}) {
  const { index, dataUrl } = await loadIndex();
  const arrayBuffer = await loadGraphData(dataUrl);
  const totalRecords = arrayBuffer.byteLength / RECORD_BYTES;

  const before = progress.newCount;
  let seen = 0;
  for (const category of Object.keys(index)) {
    for (const measurer of Object.keys(index[category])) {
      const folder = `/${measurer}`;
      for (const model of Object.keys(index[category][measurer])) {
        for (const variant of Object.keys(index[category][measurer][model])) {
          if (limitPhones && seen >= limitPhones) continue;
          seen++;
          const [start, count] = index[category][measurer][model][variant];
          const name = displayModel(model, variant);
          if (manifest.has({ source: "peqdb", folder, model: name })) {
            progress.skip();
            continue;
          }
          if (start + count > totalRecords) {
            console.warn(`  peqdb ${name}: record ${start}+${count} past end`);
            continue;
          }
          try {
            const records = [];
            for (let n = 0; n < count; n++) records.push(decodeRecord(arrayBuffer, start + n));
            const channels = channelsFromRecords(records);
            const got = {};
            for (const [channel, points] of Object.entries(channels)) {
              if (!points) continue;
              writeCurve("peqdb", name, channel, curveToText(points), folder);
              got[channel] = points.length;
            }
            if (!Object.keys(got).length) continue;
            progress.hit("peqdb");
            manifest.add({
              source: "peqdb",
              measurer,
              folder,
              category, // IE or OE
              rig: "unknown",
              rigLabel: "Unknown",
              rigConfidence: "none",
              rigRaw: `peqdb measurer "${measurer}", normalized to 384-pt grid`,
              model: name,
              brand: model.split(" ")[0],
              channels: got,
              records: { start, count },
              url: sourceUrl(measurer, model, variant),
            });
          } catch (error) {
            console.warn(`  peqdb ${name}: ${error.message}`);
          }
        }
      }
    }
  }
  return progress.newCount - before;
}
