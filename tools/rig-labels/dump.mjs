// Writes the packed database's catalog and every measurement's curve to data/, for the Python
// scripts here. Run `npm run wasm` in web/ and pack the database first.
//
//   node tools/rig-labels/dump.mjs

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { zstdDecompressSync } from "node:zlib";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const web = path.join(here, "..", "..", "web");
const out = path.join(here, "data");
const read = (name) => readFileSync(path.join(web, "public", "db", name));

const wasm = await import(path.join(web, "src", "wasm", "eq_wasm.js"));
await wasm.default({ module_or_path: readFileSync(path.join(web, "src", "wasm", "eq_wasm_bg.wasm")) });
const database = new wasm.MeasurementDatabase(read("catalog.json.zst"), read("shapes.bin.zst"), read("targets.bin"));
database.attach_curves(read("curves.bin"));

const count = JSON.parse(database.totals()).measurements;
let frequencies = null;
let values = null;
for (let measurement = 0; measurement < count; measurement++) {
  const curves = JSON.parse(database.curves(measurement));
  const channels = [curves.left, curves.right, curves.average].filter(Boolean);
  frequencies ??= channels[0].frequencies;
  values ??= new Float32Array(count * frequencies.length);
  for (let point = 0; point < frequencies.length; point++) {
    values[measurement * frequencies.length + point] = channels.reduce((sum, channel) => sum + channel.values[point], 0) / channels.length;
  }
}
const fields = JSON.parse(database.diffuse_fields()).map((field) => ({ name: field.name, values: field.points.values }));

mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, "catalog.json"), zstdDecompressSync(read("catalog.json.zst")));
writeFileSync(path.join(out, "curves.f32"), Buffer.from(values.buffer));
writeFileSync(path.join(out, "frequencies.json"), JSON.stringify(frequencies));
writeFileSync(path.join(out, "fields.json"), JSON.stringify(fields));
writeFileSync(path.join(out, "conversions.json"), database.rig_conversions());
console.log(`${count} measurements, ${frequencies.length} points, ${fields.length} DFs in ${out}`);
