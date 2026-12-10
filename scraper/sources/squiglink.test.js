import { test } from "node:test";
import assert from "node:assert/strict";
import { dataPaths, defaultDfFile, extractTargets } from "./squiglink.js";

test("the default DF's display name maps back to its file", () => {
  const config = `
    const customTargetDispNames = {
      "Diffuse Field": "Diffuse Field (IEC 60318-7)",
      "KEMAR-DF (KB50XX)": "Diffuse Field (KEMAR-KB50XX)",
    }
    const default_DF_name = "Diffuse Field (KEMAR-KB50XX)",
  `;
  assert.equal(defaultDfFile(config), "KEMAR-DF (KB50XX)");
  assert.equal(defaultDfFile(`default_DF_name = "5128 DF",`), "5128 DF");
  assert.equal(defaultDfFile(`watermark_text = "x",`), null);
});

test("targets come from the files lists of old and new configs, not their group names", () => {
  const old = `
    const targets = [
        { type:"Neutral", files:["Diffuse Field","IEF Neutral 2023"] },
        // { type:"Old", files:["Gone"] },
        { type:"Preference", files:["Harman"] }
    ];
  `;
  assert.deepEqual(extractTargets(old), ["Diffuse Field", "IEF Neutral 2023", "Harman"]);
  const newer = `
    TARGET_MANIFEST: {
      default: [
        { type: "Δ", files: ["Δ JM-1 DF", "IEF Comp"] },
        { type: "Harman", files: ["Harman IE 2019v2"] }
      ],
      i18n: { ko: [{ type: "하만" }] },
    },
  `;
  assert.deepEqual(extractTargets(newer), ["Δ JM-1 DF", "IEF Comp", "Harman IE 2019v2"]);
  assert.deepEqual(extractTargets(`const init_phones = ["x"];`), []);
});

test("data paths come from a newer config's PATH block or an edited graph tool", () => {
  const newer = `PATH: { PHONE_MEASUREMENT: "./data/phones", TARGET_MEASUREMENT: "./data/targets", PHONE_BOOK: "./data/phone_book.json?cachebust" }`;
  assert.deepEqual(dataPaths(newer), { curves: "data/phones/", targets: "data/targets/", phoneBook: "data/phone_book.json?cachebust" });
  const editedTool = `let l = f => d3.text(DIR+"measurements/"+f+".txt").catch(()=>null);\n let lt = f => d3.text(DIR+"targets/"+f+".txt")`;
  assert.deepEqual(dataPaths(`DIR = "data/",`, editedTool), { curves: "data/measurements/", targets: "data/targets/", phoneBook: "data/phone_book.json" });
  const stockTool = `let l = f => d3.text(DIR+f+".txt").catch(()=>null);`;
  assert.deepEqual(dataPaths(`DIR = "data/",`, stockTool), { curves: "data/", targets: "data/", phoneBook: "data/phone_book.json" });
});
