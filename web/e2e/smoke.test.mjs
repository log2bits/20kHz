// Smoke tests: each screen opens and does its main job with no errors on the page. Run with
// `npm run e2e`. e2e/app.mjs starts the server and opens the page.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goTo, keyRows, LOAD_MS, pickEqHeadphone, SOLVE_MS, withApp } from './app.mjs';

async function addFirstMeasurement(page) {
	await page.locator('.row[data-brand] button.toggle').first().click();
	await page.locator('.product button.add').first().click();
	await page.waitForFunction(() => document.querySelectorAll('[data-key-row]').length >= 2, null, { timeout: LOAD_MS });
}

test('the library lists brands and adds a measurement with its percentile', async () => {
	await withApp(async (page) => {
		await addFirstMeasurement(page);
		const rows = await keyRows(page);
		assert.ok(rows.length >= 2, 'the bounds and the measurement are in the key');
	});
});

test('Auto EQ fits the headphone to a target and the result exports', async () => {
	await withApp(async (page) => {
		await goTo(page, 'EQ');
		await pickEqHeadphone(page, 'HD 600');
		await page.click('button[aria-label="New preset"]');
		await page.click('button[aria-label^="Sound like"]');
		await page.locator('[role="listbox"] [role="option"]', { hasText: 'Preference middle' }).first().click();
		await page.keyboard.press('Escape');
		await page.click('button.auto-eq');
		await page.waitForSelector('button.auto-eq:not([disabled])', { timeout: SOLVE_MS });
		await page.click('button[aria-label$="\'s settings"]');
		await page.click('button.export');
		assert.match(await page.locator('textarea[aria-label="The EQ as text"]').inputValue(), /Filter 1: ON /);
	});
});

test('Measure takes two sweeps of the simulated room and averages them', async () => {
	await withApp(async (page) => {
		await goTo(page, 'Measure');
		await page.locator('button[aria-label="Sweep length"]').click();
		await page.locator('[role="option"]:has-text("3 seconds")').click();
		const measure = page.locator('button.control.end', { hasText: /^Measure$/ });
		for (let seat = 0; seat < 2; seat++) {
			await measure.click();
			await page.waitForSelector('button.control.end:text-is("Measure"):not([disabled])', { timeout: SOLVE_MS });
		}
		await page.click('button:has-text("on show")');
		const names = await page.locator('.list-row button.label').allInnerTexts();
		assert.deepEqual(names, ['Seat 1', 'Seat 2', 'Average of 2']);
	});
});

test('Updates lists what came in with each database update', async () => {
	await withApp(async (page) => {
		await goTo(page, 'Updates');
		const latest = page.locator('section[aria-label="Updates"] button.list-row').first();
		await latest.waitFor({ timeout: LOAD_MS });
		assert.match(await latest.innerText(), /\d/);
	});
});

test('the theme switches', async () => {
	await withApp(async (page) => {
		const before = await page.evaluate(() => document.documentElement.dataset.theme);
		await page.click('button[aria-label^="Switch to"]');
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
		await goTo(page, 'Digitize');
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
		await page.click('button:has-text("Save to My files")');
		await goTo(page, 'Library');
		await page.click('button:has-text("My files")');
		assert.ok((await page.locator('.list-row.file').allInnerTexts()).some((name) => name.includes('review-graph')));
	});
});
