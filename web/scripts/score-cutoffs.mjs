// Scores every product in the database against its kind's preference bounds, the way the app
// does. Writes the distance at each percentile to src/lib/scoreCutoffs.ts, and each brand's
// percentile among brands, from the average of its products' curves, with its best product, its
// median product, the middle half of its products and their spread, to src/lib/brandPercentiles.ts. Run it with
// the dev server up whenever the database changes:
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
/** A brand's spread is how many of its products sit near each of these points, from percentile 0
 *  to 99, smoothed by a bell this wide and scaled so the most crowded point is the top level. */
const SPREAD_POINTS = 24;
const SPREAD_BANDWIDTH = 6;
/** Each point is one base 36 digit, so a spread is a short string. */
const SPREAD_TOP_LEVEL = 35;
const SPREAD_BASE = 36;
/** With fewer products, a spread is just a bump or two and says nothing the median doesn't. */
const MIN_SPREAD_PRODUCTS = 3;

const { openPage } = await import(BROWSER_TOOLS);
const { browser, page } = await openPage(`${DEV_SERVER}/`, { width: 800, height: 600 });
await page.waitForSelector('.rail', { timeout: LOAD_TIMEOUT_MS });

const scored = await page.evaluate(async () => {
	const { loadCore, builtinCompensations, builtinProfiles } = await import('/src/lib/core.ts');
	const { Studio } = await import('/src/lib/studio.svelte.ts');
	const { Setup, CUSTOM_PROFILE } = await import('/src/lib/setup.svelte.ts');
	const { Library } = await import('/src/lib/library.svelte.ts');
	const { Sources } = await import('/src/lib/sources.svelte.ts');
	const { productName } = await import('/src/lib/database.svelte.ts');
	const { averageOf } = await import('/src/lib/curveMath.ts');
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
		const products = [];
		const brands = {};
		for (const { brand } of database.brands(kind)) {
			const averages = [];
			for (const summary of database.brandProducts(brand, kind)) {
				const product = database.product(summary.product);
				const average = product && (await sources.averages.compensatedAverage(product.measurement_list).catch(() => null));
				const distance = average ? sources.scores.distanceOf(average, kind) : null;
				if (distance === null) continue;
				// The card already names the brand.
				const name = productName(product);
				products.push({ brand, name: name.startsWith(`${brand} `) ? name.slice(brand.length + 1) : name, distance });
				averages.push(average);
			}
			// The brand's curve is its products' average, as adding the brand draws it.
			const distance = averages.length > 0 ? sources.scores.distanceOf(averageOf(averages), kind) : null;
			if (distance !== null) brands[brand] = distance;
		}
		byKind[kind] = { products, brands };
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

/** The middle half of a brand's products, from the one a quarter up to the one three quarters up. */
function middleHalf(values) {
	const sorted = [...values].sort((a, b) => a - b);
	const at = (share) => sorted[Math.round(share * (sorted.length - 1))];
	return [at(0.25), at(0.75)];
}

function median(values) {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = (sorted.length - 1) / 2;
	return Math.floor((sorted[Math.floor(middle)] + sorted[Math.ceil(middle)]) / 2);
}

/** Each brand's products' percentiles, by brand name. */
function brandPercentiles(products, kindCutoffs) {
	const percentiles = new Map();
	for (const { brand, distance } of products) {
		if (!percentiles.has(brand)) percentiles.set(brand, []);
		percentiles.get(brand).push(percentileAmong(distance, kindCutoffs));
	}
	return percentiles;
}

/** Each brand's best product and its percentile, by brand name. */
function bestProducts(products, kindCutoffs) {
	const best = new Map();
	for (const { brand, name, distance } of products) {
		if (!best.has(brand) || distance < best.get(brand).distance) best.set(brand, { name, distance });
	}
	return new Map([...best].map(([brand, { name, distance }]) => [brand, [name, percentileAmong(distance, kindCutoffs)]]));
}

function spread(values) {
	const densities = Array.from({ length: SPREAD_POINTS }, (_, index) => {
		const at = (index / (SPREAD_POINTS - 1)) * 99;
		return values.reduce((sum, value) => sum + Math.exp(-((value - at) ** 2) / (2 * SPREAD_BANDWIDTH ** 2)), 0);
	});
	const most = Math.max(...densities);
	return densities.map((density) => Math.round((density / most) * SPREAD_TOP_LEVEL).toString(SPREAD_BASE)).join('');
}

const cutoffsByKind = Object.fromEntries(Object.entries(scored).map(([kind, { products }]) => [kind, cutoffs(products.map(({ distance }) => distance))]));
const lines = Object.entries(scored).map(([kind, { products }]) => `\t// ${products.length} products\n\t${kind}: [${cutoffsByKind[kind].join(', ')}],`);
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
const byBrand = Object.fromEntries(Object.entries(scored).map(([kind, { products }]) => [kind, brandPercentiles(products, cutoffsByKind[kind])]));
/** Brands rank against each other, each by its average curve. */
const brandCutoffsByKind = Object.fromEntries(Object.entries(scored).map(([kind, { brands }]) => [kind, cutoffs(Object.values(brands))]));
const brandLines = Object.entries(scored).map(
	([kind, { brands }]) => `\t${kind}: ${JSON.stringify(Object.fromEntries(Object.entries(brands).map(([brand, distance]) => [brand, percentileAmong(distance, brandCutoffsByKind[kind])])))},`,
);
const bestLines = Object.entries(scored).map(([kind, { products }]) => `\t${kind}: ${JSON.stringify(Object.fromEntries(bestProducts(products, cutoffsByKind[kind])))},`);
/** Each kind's line of a per brand table, for brands with enough products to spread. */
function spreadTable(describe) {
	return Object.entries(byBrand).map(
		([kind, brands]) => `\t${kind}: ${JSON.stringify(Object.fromEntries([...brands].filter(([, values]) => values.length >= MIN_SPREAD_PRODUCTS).map(([brand, values]) => [brand, describe(values)])))},`,
	);
}
const spreadLines = spreadTable(spread);
const medianLines = spreadTable(median);
const middleLines = spreadTable(middleHalf);
writeFileSync(
	BRANDS_OUTPUT,
	`// Made by scripts/score-cutoffs.mjs from the measurement database. Each brand's sound
// percentile and how its products spread, by kind and brand name. Rebuild it whenever the
// database changes.

import type { DeviceKind } from './types';

/** Each brand's sound percentile among the other brands, each scored by the average of its products' curves. */
export const BRAND_PERCENTILES: Record<DeviceKind, Readonly<Record<string, number>>> = {
${brandLines.join('\n')}
};

/** Each brand's best product, with its sound percentile among products of its kind. */
export const BRAND_BEST: Record<DeviceKind, Readonly<Record<string, readonly [string, number]>>> = {
${bestLines.join('\n')}
};

/** Each brand's median product's sound percentile. Brands with fewer than ${MIN_SPREAD_PRODUCTS} products have none. */
export const BRAND_MEDIANS: Record<DeviceKind, Readonly<Record<string, number>>> = {
${medianLines.join('\n')}
};

/** How many products sit near each of ${SPREAD_POINTS} evenly spaced percentiles from 0 to 99, as one
 *  base ${SPREAD_BASE} digit each, the most crowded at ${SPREAD_TOP_LEVEL}. Brands with fewer than ${MIN_SPREAD_PRODUCTS} products have none. */
export const SPREAD_TOP_LEVEL = ${SPREAD_TOP_LEVEL};
export const BRAND_SPREADS: Record<DeviceKind, Readonly<Record<string, string>>> = {
${spreadLines.join('\n')}
};

/** The percentiles of the products a quarter and three quarters of the way up, for the same brands. */
export const BRAND_MIDDLE_HALVES: Record<DeviceKind, Readonly<Record<string, readonly [number, number]>>> = {
${middleLines.join('\n')}
};
`,
);
for (const [kind, { products, brands }] of Object.entries(scored)) console.log(kind, products.length, 'products', Object.keys(brands).length, 'brands');
