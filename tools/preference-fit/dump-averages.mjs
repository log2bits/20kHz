// Writes every product's average curve, as the app draws it (each measurement's DF off and
// converted to the 5128), and today's score for it, to data/averages.json for compare.py.
// It drives the app's own code in a headless Chromium, like web/scripts/compare-scores.mjs.
// Run it with the dev server up:
//
//   node tools/preference-fit/dump-averages.mjs [http://127.0.0.1:5173]

import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const DEV_SERVER = process.argv[2] ?? "http://127.0.0.1:5173";
const BROWSER_TOOLS = process.env.BROWSER_TOOLS ?? `${homedir()}/.local/browser-tools/browser.mjs`;
const LOAD_TIMEOUT_MS = 60000;
const here = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(here, "data");

const { openPage } = await import(BROWSER_TOOLS);
const { browser, page } = await openPage(`${DEV_SERVER}/`, { width: 800, height: 600 });
await page.waitForSelector(".app", { timeout: LOAD_TIMEOUT_MS });

const dumped = await page.evaluate(async () => {
	const { loadCore, builtinCompensations, builtinProfiles } = await import("/src/lib/core.ts");
	const { Studio } = await import("/src/lib/studio.svelte.ts");
	const { Setup, CUSTOM_PROFILE } = await import("/src/lib/setup.svelte.ts");
	const { Library } = await import("/src/lib/library.svelte.ts");
	const { Sources } = await import("/src/lib/sources.svelte.ts");
	const { productName } = await import("/src/lib/database.svelte.ts");
	const { DISPLAY_GRID } = await import("/src/lib/curveMath.ts");
	const { averagedOverShifts } = await import("/src/lib/earShifts.ts");
	const { EAR_SHIFT_SD_STEPS, EDGE_FIT_STEPS } = await import("/src/lib/earShiftTable.ts");
	const { distanceFromMiddle } = await import("/src/lib/soundPercentile.ts");
	await loadCore();
	const studio = new Studio();
	const setup = new Setup(studio);
	const sources = new Sources(new Library(studio, setup), setup);
	setup.profiles = builtinProfiles();
	setup.compensations = builtinCompensations();
	setup.chooseProfile(CUSTOM_PROFILE);
	await sources.loadDatabase();
	const database = sources.database;
	const rounded = (values) => values.map((value) => (Number.isFinite(value) ? Math.round(value * 100) / 100 : null));

	const products = [];
	for (const kind of ["over_ear", "iem"]) {
		const { upper, lower } = sources.averages.boundsFor(kind);
		for (const { brand } of database.brands(kind)) {
			for (const summary of database.brandProducts(brand, kind)) {
				const product = database.product(summary.product);
				const average = product && (await sources.averages.compensatedAverage(product.measurement_list).catch(() => null));
				if (!average) continue;
				const heard = averagedOverShifts(average, EAR_SHIFT_SD_STEPS[kind], EDGE_FIT_STEPS);
				const today = distanceFromMiddle(heard, upper, lower, DISPLAY_GRID);
				if (today === null) continue;
				products.push({ kind, name: productName(product), measurements: product.measurement_list.length, today, average: rounded(average), heard: rounded(heard) });
			}
		}
	}
	return { frequencies: Array.from(DISPLAY_GRID), products };
});
await browser.close();

mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, "averages.json"), JSON.stringify(dumped));
console.log(`${dumped.products.length} products, ${dumped.frequencies.length} points, in ${out}`);
