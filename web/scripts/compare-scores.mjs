// Checks the sound percentile against Harman's listener-tested model. Scores every product three
// ways: ours (what the app uses), ours as a plain RMS of the misses with a least squares volume,
// and Harman's predicted preference for that kind, with the middle of the preference bounds as
// its target. Then prints how well the rankings agree and
// the products where ours and Harman's disagree most. Run it with the dev server up:
//   node scripts/compare-scores.mjs [http://127.0.0.1:5173]
// Like score-cutoffs.mjs, it drives a headless Chromium through BROWSER_TOOLS.

import { homedir } from 'node:os';

const DEV_SERVER = process.argv[2] ?? 'http://127.0.0.1:5173';
const BROWSER_TOOLS = process.env.BROWSER_TOOLS ?? `${homedir()}/.local/browser-tools/browser.mjs`;
const LOAD_TIMEOUT_MS = 60000;
const DISAGREEMENTS_SHOWN = 8;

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
	const { DISPLAY_GRID } = await import('/src/lib/curveMath.ts');
	const { averagedOverShifts } = await import('/src/lib/earShifts.ts');
	const { EAR_SHIFT_SD_STEPS, EDGE_FIT_STEPS } = await import('/src/lib/earShiftTable.ts');
	const { distanceFromMiddle, toneAgainstMiddle } = await import('/src/lib/soundPercentile.ts');
	await loadCore();
	const studio = new Studio();
	const setup = new Setup(studio);
	const sources = new Sources(new Library(studio, setup), setup);
	setup.profiles = builtinProfiles();
	setup.compensations = builtinCompensations();
	setup.chooseProfile(CUSTOM_PROFILE);
	await sources.loadDatabase();
	const database = sources.database;

	const LOWEST_HZ = 20;
	const HIGHEST_HZ = 20000;
	const JUST_NOTICEABLE_DB = 1;
	/** The score as a plain RMS of the misses, weighted by octave, at the least squares volume. */
	function rmsDistance(values, upper, lower) {
		const points = DISPLAY_GRID.flatMap((frequency, index) => {
			if (frequency < LOWEST_HZ || frequency > HIGHEST_HZ || ![values[index], upper[index], lower[index]].every(Number.isFinite)) return [];
			return [{ octave: Math.log2(frequency), gap: (upper[index] + lower[index]) / 2 - values[index], halfWidth: Math.max(JUST_NOTICEABLE_DB, Math.abs(upper[index] - lower[index]) / 2) }];
		});
		const weighted = points.map((point, index) => ({ ...point, weight: (points[Math.min(points.length - 1, index + 1)].octave - points[Math.max(0, index - 1)].octave) / 2 }));
		let gapSum = 0;
		let precisionSum = 0;
		for (const { gap, halfWidth, weight } of weighted) {
			gapSum += (weight * gap) / halfWidth ** 2;
			precisionSum += weight / halfWidth ** 2;
		}
		const shift = gapSum / precisionSum;
		let squares = 0;
		let weightSum = 0;
		for (const { gap, halfWidth, weight } of weighted) {
			squares += weight * ((gap - shift) / halfWidth) ** 2;
			weightSum += weight;
		}
		return Math.sqrt(squares / weightSum);
	}

	/** Harman's predicted preference, with the middle of the bounds as its target. Higher is
	 *  better. Headphones use Olive, Welti and McMullin (2013): over 50 Hz to 10 kHz, 114.49 minus
	 *  12.62 x the error's SD minus 15.52 x its absolute slope per octave. In-ears use Olive,
	 *  Welti and Khonsaripour (2017), as Harman's patent US 11,197,095 gives it: SD and slope over
	 *  20 Hz to 10 kHz, and the mean absolute error over 40 Hz to 10 kHz with both curves level at
	 *  500 Hz, so 68.685 - 3.238 x SD - 4.473 x slope - 2.658 x mean error. */
	const MODELS = {
		over_ear: { from: 50, meanFrom: null, base: 114.49, sd: 12.62, slope: 15.52, mean: 0 },
		iem: { from: 20, meanFrom: 40, base: 68.685, sd: 3.238, slope: 4.473, mean: 2.658 },
	};
	const MODEL_HIGHEST_HZ = 10000;
	const LEVEL_AT_HZ = 500;
	function harmanPreference(values, upper, lower, kind) {
		const model = MODELS[kind];
		const levelIndex = DISPLAY_GRID.findIndex((frequency) => frequency >= LEVEL_AT_HZ);
		const errorAt = (index) => values[index] - (upper[index] + lower[index]) / 2;
		const levelError = errorAt(levelIndex);
		const points = DISPLAY_GRID.flatMap((frequency, index) => {
			if (frequency < model.from || frequency > MODEL_HIGHEST_HZ || !Number.isFinite(values[index])) return [];
			return [{ frequency, octave: Math.log2(frequency), error: errorAt(index) - levelError }];
		});
		const count = points.length;
		const meanError = points.reduce((sum, { error }) => sum + error, 0) / count;
		const sd = Math.sqrt(points.reduce((sum, { error }) => sum + (error - meanError) ** 2, 0) / count);
		const meanOctave = points.reduce((sum, { octave }) => sum + octave, 0) / count;
		let covariance = 0;
		let variance = 0;
		for (const { octave, error } of points) {
			covariance += (octave - meanOctave) * (error - meanError);
			variance += (octave - meanOctave) ** 2;
		}
		const meanPoints = model.meanFrom === null ? [] : points.filter(({ frequency }) => frequency >= model.meanFrom);
		const meanAbsolute = meanPoints.length ? meanPoints.reduce((sum, { error }) => sum + Math.abs(error), 0) / meanPoints.length : 0;
		return model.base - model.sd * sd - model.slope * Math.abs(covariance / variance) - model.mean * meanAbsolute;
	}
	/** The share of our score's squared misses that fall outside Harman's 50 Hz to 10 kHz. */
	function shareOutsideHarman(values, upper, lower) {
		const { levels, halfWidths, frequencies } = toneAgainstMiddle(values, upper, lower, DISPLAY_GRID);
		const octaves = frequencies.map(Math.log2);
		let outside = 0;
		let total = 0;
		for (let index = 0; index < frequencies.length; index++) {
			const weight = (octaves[Math.min(octaves.length - 1, index + 1)] - octaves[Math.max(0, index - 1)]) / 2;
			const miss = weight * (levels[index] / halfWidths[index]) ** 2;
			total += miss;
			if (frequencies[index] < MODELS.over_ear.from || frequencies[index] > MODEL_HIGHEST_HZ) outside += miss;
		}
		return outside / total;
	}

	const byKind = {};
	for (const kind of ['over_ear', 'iem']) {
		const { upper, lower } = sources.averages.boundsFor(kind);
		const rows = [];
		for (const { brand } of database.brands(kind)) {
			for (const summary of database.brandProducts(brand, kind)) {
				const product = database.product(summary.product);
				const average = product && (await sources.averages.compensatedAverage(product.measurement_list).catch(() => null));
				if (!average) continue;
				const heard = averagedOverShifts(average, EAR_SHIFT_SD_STEPS[kind], EDGE_FIT_STEPS);
				const ours = distanceFromMiddle(heard, upper, lower, DISPLAY_GRID);
				if (ours === null) continue;
				rows.push({ name: productName(product), ours, rms: rmsDistance(heard, upper, lower), harman: harmanPreference(average, upper, lower, kind), outside: shareOutsideHarman(heard, upper, lower) });
			}
		}
		byKind[kind] = rows;
	}
	return byKind;
});
await browser.close();

/** Each value's rank, 1 for the best, with ties sharing their average rank. */
function ranks(values, bestFirst) {
	const order = values.map((value, index) => ({ value, index })).sort((a, b) => (bestFirst ? a.value - b.value : b.value - a.value));
	const ranked = new Array(values.length);
	for (let start = 0; start < order.length; ) {
		let end = start;
		while (end + 1 < order.length && order[end + 1].value === order[start].value) end++;
		for (let position = start; position <= end; position++) ranked[order[position].index] = (start + end) / 2 + 1;
		start = end + 1;
	}
	return ranked;
}

function pearson(a, b) {
	const meanA = a.reduce((sum, value) => sum + value, 0) / a.length;
	const meanB = b.reduce((sum, value) => sum + value, 0) / b.length;
	let covariance = 0;
	let varianceA = 0;
	let varianceB = 0;
	for (let index = 0; index < a.length; index++) {
		covariance += (a[index] - meanA) * (b[index] - meanB);
		varianceA += (a[index] - meanA) ** 2;
		varianceB += (b[index] - meanB) ** 2;
	}
	return covariance / Math.sqrt(varianceA * varianceB);
}

const percentile = (rank, count) => Math.round(100 * (1 - rank / count));

for (const [kind, rows] of Object.entries(scored)) {
	// Distances are better when smaller, Harman's preference when bigger.
	const oursRanks = ranks(rows.map(({ ours }) => ours), true);
	const rmsRanks = ranks(rows.map(({ rms }) => rms), true);
	const harmanRanks = ranks(rows.map(({ harman }) => harman), false);
	console.log(`\n${kind}: ${rows.length} products. Rank agreement (Spearman):`);
	console.log(`  ours vs RMS      ${pearson(oursRanks, rmsRanks).toFixed(3)}`);
	console.log(`  ours vs Harman   ${pearson(oursRanks, harmanRanks).toFixed(3)}`);
	console.log(`  RMS vs Harman    ${pearson(rmsRanks, harmanRanks).toFixed(3)}`);
	const count = rows.length;
	const gaps = rows.map((row, index) => ({ ...row, ours: percentile(oursRanks[index], count), theirs: percentile(harmanRanks[index], count) })).sort((a, b) => Math.abs(b.ours - b.theirs) - Math.abs(a.ours - a.theirs));
	const typicalOutside = rows.map(({ outside }) => outside).sort((a, b) => a - b)[Math.floor(count / 2)];
	console.log(`  Most disagreement, percentile ours vs Harman, and the share of our misses outside 50 Hz to 10 kHz (typical ${Math.round(100 * typicalOutside)}%):`);
	const moca = gaps.find(({ name }) => name.includes('MOCA TWS'));
	if (moca) console.log(`  Moondrop MOCA TWS: ours ${moca.ours}, Harman ${moca.theirs}`);
	for (const { name, ours, theirs, outside } of gaps.slice(0, DISAGREEMENTS_SHOWN)) console.log(`    ${String(ours).padStart(3)} vs ${String(theirs).padStart(3)}  ${String(Math.round(100 * outside)).padStart(3)}%  ${name}`);
}
