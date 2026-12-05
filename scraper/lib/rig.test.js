import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyRig, rigForName, rigMarkerFromConfig } from "./rig.js";

const MARKED_CONFIG = `
  watermark_text = "** Measured with KB501X pinna",
  simpleAbout = \`
    <p>Measured with clone IEC711 coupler and either KB006X (KEMAR) pinna or KB501X pinna (marked with ** ).</p>
  \`,
  whichAccessoriesToUse = simpleAbout;
`;

test("a marked watermark and an about text that explains it split a site's curves by rig", () => {
  const rigMarker = rigMarkerFromConfig(MARKED_CONFIG);
  assert.equal(rigMarker.marker, "**");
  assert.equal(rigForName(rigMarker, "K361 **").rig, "kemar-kb501x");
  assert.equal(rigForName(rigMarker, "AKG K712 Pro").rig, "kemar-kb006x");
});

test("a watermark marker without an about text that mentions it says nothing about unmarked curves", () => {
  const config = MARKED_CONFIG.replace("whichAccessoriesToUse = simpleAbout", "whichAccessoriesToUse = widgets");
  assert.equal(rigMarkerFromConfig(config), null);
  assert.equal(rigMarkerFromConfig(`watermark_text = "Measured with KB501X pinna"`), null);
});

test("a site with one stated rig has no marker", () => {
  const site = classifyRig({ configJs: `rig_description = "clone IEC 711 + KB006x ear"` });
  assert.equal(site.rig, "kemar-kb006x");
  assert.equal(site.rigMarker, null);
});
