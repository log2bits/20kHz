// Scores every product in the database against its kind's preference bounds, the way the app
// does. Writes the distance at each percentile to src/lib/scoreCutoffs.ts, and each brand's
// median product percentile to src/lib/brandPercentiles.ts. Run it with the
// dev server up whenever the database changes:
//   node scripts/score-cutoffs.mjs [http://127.0.0.1:5173]
// It drives a headless Chromium through the module that BROWSER_TOOLS points at, which must
// export openPage(url, viewport) returning { browser, page } as Puppeteer does.

import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { percentileAmong } from '../src/lib/soundPercentile.ts';

const DEV_SERVER = process.argv[2] ?? 'http://127.0.0.1:5173';
const BROWSER_TOOLS = process.env.BROWSER_TOOLS ?? `${homedir()}/.local/browser-tools/browser.mjs`;
const CUTOFFS_OUTPUT = new URL('../src/lib/scoreCutoffs.ts', import.meta.url);
const BRANDS_OUTPUT = new URL('../src/lib/brandPercentiles.ts', import.meta.url);
const PERCENTILES = 100;
const DECIMALS = 4;
const LOAD_TIMEOUT_MS = 60000;

const { openPage } = await import(BROWSER_TOOLS);
const { browser, page } = await openPage(`${DEV_SERVER}/next.html`, { width: 800, height: 600 });
await page.waitForSelector('.rail', { timeout: LOAD_TIMEOUT_MS });

const scored = await page.evaluate(async () => {
	const { loadCore, builtinCompensations, builtinProfiles } = await import('/src/lib/core.ts');
	const { Studio } = await import('/src/lib/studio.svelte.ts');
	const { Setup, CUSTOM_PROFILE } = await import('/src/lib/setup.svelte.ts');
	const { Library } = await import('/src/lib/library.svelte.ts');
	const { Sources } = await import('/src/lib/sources.svelte.ts');
	const { productName } = await import('/src/lib/database.svelte.ts');
	await loadCore();
	const studio = new Studio();
	const setup = new Setup(studio);
	const sources = new Sources(new Library(studio, setup), setup);
	setup.profiles = builtinProfiles();
	setup.compensations = builtinCompensations();
	setup.chooseProfile(CUSTOM_PROFILE);
	await sources.loadDatabase();
	const database = sources.database;
	const byKind = {};
	for (const kind of ['over_ear', 'iem']) {
		byKind[kind] = [];
		for (const { brand } of database.brands(kind)) {
			for (const summary of database.brandProducts(brand, kind)) {
				const product = database.product(summary.product);
				const average = product && (await sources.averages.compensatedAverage(product.measurement_list, productName(product)).catch(() => null));
				const distance = average ? sources.scores.distanceOf(average, kind) : null;
				if (distance !== null) byKind[kind].push({ brand, distance });
			}
		}
	}
	return byKind;
});
await browser.close();

/** The distance at each percentile, from the closest product (0) to the farthest (100). */
function cutoffs(values) {
	const sorted = [...values].sort((a, b) => a - b);
	return Array.from({ length: PERCENTILES + 1 }, (_, percentile) => {
		const position = (percentile / PERCENTILES) * (sorted.length - 1);
		const below = Math.floor(position);
		const above = Math.min(sorted.length - 1, below + 1);
		const value = sorted[below] + (sorted[above] - sorted[below]) * (position - below);
		return Number(value.toFixed(DECIMALS));
	});
}

function median(values) {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = (sorted.length - 1) / 2;
	return Math.floor((sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2);
}

/** Each brand's median product percentile, by brand name. */
function brandMedians(products, kindCutoffs) {
	const percentiles = new Map();
	for (const { brand, distance } of products) {
		if (!percentiles.has(brand)) percentiles.set(brand, []);
		percentiles.get(brand).push(percentileAmong(distance, kindCutoffs));
	}
	return Object.fromEntries([...percentiles].map(([brand, values]) => [brand, median(values)]));
}

const cutoffsByKind = Object.fromEntries(Object.entries(scored).map(([kind, products]) => [kind, cutoffs(products.map(({ distance }) => distance))]));
const lines = Object.entries(scored).map(([kind, products]) => `\t// ${products.length} products\n\t${kind}: [${cutoffsByKind[kind].join(', ')}],`);
writeFileSync(
	CUTOFFS_OUTPUT,
	`// Made by scripts/score-cutoffs.mjs from the measurement database. Each kind's products'
// distances from the middle of their preference bounds, at every percentile from the closest
// product to the farthest. Rebuild it whenever the database changes.

import type { DeviceKind } from './types';

export const SCORE_CUTOFFS: Record<DeviceKind, readonly number[]> = {
${lines.join('\n')}
};
`,
);
const brandLines = Object.entries(scored).map(([kind, products]) => `\t${kind}: ${JSON.stringify(brandMedians(products, cutoffsByKind[kind]))},`);
writeFileSync(
	BRANDS_OUTPUT,
	`// Made by scripts/score-cutoffs.mjs from the measurement database. Each brand's median sound
// percentile over its products, by kind and brand name. Rebuild it whenever the database changes.

import type { DeviceKind } from './types';

export const BRAND_PERCENTILES: Record<DeviceKind, Readonly<Record<string, number>>> = {
${brandLines.join('\n')}
};
`,
);
for (const [kind, products] of Object.entries(scored)) console.log(kind, products.length, 'products');
