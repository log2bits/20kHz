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
