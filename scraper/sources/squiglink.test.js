import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultDfFile } from "./squiglink.js";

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
