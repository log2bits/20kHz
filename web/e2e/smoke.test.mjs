// Smoke tests: each screen opens and does its main job with no errors on the page. They start
// their own Vite dev server, or use E2E_URL when one is up, and drive a headless Chromium
// through the module BROWSER_TOOLS points at, which must export openPage(url, viewport)
// returning { browser, page, problems } with Playwright's page. Run with `npm run e2e`.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { homedir } from 'node:os';
import { createServer } from 'vite';

const BROWSER_TOOLS = process.env.BROWSER_TOOLS ?? `${homedir()}/.local/browser-tools/browser.mjs`;
const VIEWPORT = { width: 1440, height: 900, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] };
/** Loading the database and the first WebGL frame are slow in a software GPU. */
const LOAD_MS = 60000;
const SOLVE_MS = 30000;
const SETTLE_MS = 500;

const { openPage } = await import(BROWSER_TOOLS);
let server = null;
let url = process.env.E2E_URL;

before(async () => {
	if (url) return;
	server = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
	await server.listen();
	url = server.resolvedUrls.local[0];
});
after(async () => server?.close());

/** Opens the app with the library loaded, runs `steps`, and fails on any error the page logged. */
async function withApp(steps) {
	const { browser, page, problems } = await openPage(url, VIEWPORT);
	try {
		await page.waitForSelector('.brand-row', { timeout: LOAD_MS });
		await steps(page);
		const errors = problems.filter((problem) => !problem.startsWith('warning'));
		assert.deepEqual(errors, [], 'the page logged errors');
	} finally {
		await browser.close();
	}
}

async function addFirstMeasurement(page) {
	await page.locator('.brand-row button.toggle').first().click();
	await page.locator('.product button.name').first().click();
	await page.locator('[role="listitem"].row button.name').first().click();
	await page.waitForSelector('tr[data-item]', { timeout: LOAD_MS });
}

test('the library lists brands and adds a measurement with its percentile', async () => {
	await withApp(async (page) => {
		await addFirstMeasurement(page);
		const rows = await page.locator('tr[data-item]').count();
		assert.ok(rows >= 2, 'the bounds and the measurement are in the table');
	});
});

test('Auto EQ fits the measurement and shows the percentile before and with the EQ', async () => {
	await withApp(async (page) => {
		await addFirstMeasurement(page);
		await page.click('.rail button:has-text("EQ")');
		await page.click('[role="switch"][aria-label="Auto EQ"]');
		await page.waitForFunction(() => [...document.querySelectorAll('.fit')].some((line) => /dB/.test(line.textContent ?? '')), null, { timeout: SOLVE_MS });
		const lines = await page.locator('.fit').allInnerTexts();
		assert.ok(lines.some((line) => line.startsWith('Percentile')), lines.join(' | '));
	});
});

test('Measure takes two sweeps of the simulated room and averages them', async () => {
	await withApp(async (page) => {
		await page.click('.rail button:has-text("Measure")');
		await page.locator('button[aria-label="Sweep length"]').click();
		await page.locator('[role="option"]:has-text("3 seconds")').click();
		for (let seat = 0; seat < 2; seat++) {
			await page.click('button.main-button:has-text("Measure")');
			await page.waitForSelector('button.main-button:has-text("Measure"):not([disabled])', { timeout: SOLVE_MS });
		}
		await page.click('button:has-text("on show")');
		const names = await page.locator('.measurement-table tbody tr .label').allInnerTexts();
		assert.deepEqual(names, ['Seat 1', 'Seat 2', 'Average of 2']);
	});
});

test('Speakers mode shows only speaker curves, so the in-ear bounds are hidden there', async () => {
	await withApp(async (page) => {
		await page.waitForSelector('tr[data-item]:has-text("preference bounds")', { timeout: LOAD_MS });
		await page.click('.mode-tabs button:has-text("Speakers")');
		await page.waitForSelector('tr[data-item].elsewhere:has-text("preference bounds")');
		await page.click('.rail button:has-text("Measure")');
		await page.locator('button[aria-label="Sweep length"]').click();
		await page.locator('[role="option"]:has-text("3 seconds")').click();
		await page.click('button.main-button:has-text("Measure")');
		await page.waitForSelector('button.main-button:has-text("Measure"):not([disabled])', { timeout: SOLVE_MS });
		await page.click('button:has-text("Add to library")');
		await page.click('.rail button:has-text("Library")');
		await page.waitForSelector('tr[data-item]:not(.elsewhere):has-text("Seat 1")');
	});
});

test('the Library says when the database was updated, and Updates lists what came in', async () => {
	await withApp(async (page) => {
		await page.click('.updated button:has-text("What\'s new")');
		await page.waitForSelector('.updates-workspace tbody tr');
		const latest = await page.locator('.updates-workspace .list tbody tr').first().innerText();
		assert.match(latest, /\d/);
	});
});

test('Nodes opens, and the theme switches', async () => {
	await withApp(async (page) => {
		await page.click('.rail button:has-text("Nodes")');
		await page.waitForTimeout(SETTLE_MS);
		const before = await page.evaluate(() => document.documentElement.dataset.theme);
		await page.click('.rail .theme');
		const after = await page.evaluate(() => document.documentElement.dataset.theme);
		assert.notEqual(before, after);
	});
});

test('Digitize traces a review graph to within a fraction of a dB', async () => {
	// The fixture is docs/mockups/digitizer's made-up graph: 20 Hz at x 70 and 20 kHz at x 960
	// on a log scale, 20 dB at y 40 and -20 dB at y 540, with its line 0.70 dB at 1 kHz.
	const xOf = (hertz) => 70 + (890 * Math.log10(hertz / 20)) / 3;
	const yOf = (db) => 540 - (500 * (db + 20)) / 40;
	await withApp(async (page) => {
		await page.click('.rail button:has-text("Digitize")');
		await page.setInputFiles('input[type="file"][accept="image/*"]', new URL('fixtures/review-graph.png', import.meta.url).pathname);
		await page.waitForSelector('.digitize-canvas svg image');
		const box = await page.locator('.digitize-canvas svg').boundingBox();
		const scale = box.width / 1000;
		const onScreen = (x, y) => [box.x + x * scale, box.y + y * scale];
		const drag = async (from, to) => {
			await page.mouse.move(...onScreen(...from));
			await page.mouse.down();
			await page.mouse.move(...onScreen(...to), { steps: 5 });
			await page.mouse.up();
		};
		// The marks start a quarter of the way in, at 100 Hz, 10 kHz, 10 dB and -10 dB.
		await drag([250, 300], [xOf(100), 300]);
		await drag([750, 300], [xOf(10000), 300]);
		await drag([500, 150], [500, yOf(10)]);
		await drag([500, 450], [500, yOf(-10)]);
		await page.mouse.click(...onScreen(xOf(1000), yOf(0.7)));
		const path = await page.locator('path.traced').getAttribute('d');
		const columns = new Map([...path.matchAll(/[ML](\d+),([\d.]+)/g)].map((match) => [Number(match[1]), Number(match[2])]));
		const traced = -20 + ((540 - columns.get(Math.round(xOf(1000)))) * 40) / 500;
		assert.ok(Math.abs(traced - 0.7) < 0.2, `traced ${traced} dB at 1 kHz`);
		await page.click('button:has-text("Add to library")');
		await page.waitForSelector('tr[data-item]:has-text("review-graph")');
	});
});
