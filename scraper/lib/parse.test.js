import { test } from "node:test";
import assert from "node:assert/strict";
import { averageCurves } from "./parse.js";

test("samples on different grids and levels average without a zigzag", () => {
  const shape = (frequency) => 3 * Math.log10(frequency);
  const first = [20, 40, 80, 160, 320].map((f) => [f, 70 + shape(f)]);
  const second = [25, 50, 100, 200, 400].map((f) => [f, 95 + shape(f)]);
  const averaged = averageCurves([first, second]);
  assert.deepEqual(averaged.map(([f]) => f), [20, 40, 80, 160, 320]);
  for (const [frequency, value] of averaged) {
    assert.ok(Math.abs(value - (70 + shape(frequency))) < 1e-9, `${frequency}: ${value}`);
  }
});

test("samples on one grid average point by point", () => {
  const averaged = averageCurves([
    [[100, 1], [200, 3]],
    [[100, 3], [200, 5]],
  ]);
  assert.deepEqual(averaged, [[100, 1], [200, 3]]);
});
