// Flows across screens, one per bug the owner found using the app, so each stays fixed. Run
// with `npm run e2e`.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eqHeadphoneLabel, goTo, keyRows, pickEqHeadphone, SETTLE_MS, uploadFile, withApp } from './app.mjs';

const MADE_UP_HEADPHONE = new URL('fixtures/made-up-headphone.txt', import.meta.url).pathname;

/** A preset for the EQ's headphone, with one filter clicked onto the graph above 0 dB. */
async function presetWithAFilter(page) {
	await page.click('button[aria-label="New preset"]');
	await page.keyboard.press('Escape');
	const plot = await page.locator('.plot').first().boundingBox();
	await page.mouse.click(plot.x + plot.width * 0.6, plot.y + plot.height * 0.3);
	await page.waitForTimeout(SETTLE_MS);
}

test('turning Each filter off in the EQ key hides the filter handles too', async () => {
	await withApp(async (page) => {
		await goTo(page, 'EQ');
		await pickEqHeadphone(page, 'HD 600');
		await presetWithAFilter(page);
		assert.ok((await page.locator('.handle').count()) > 0, 'the filter has a handle');
		await page.locator('[data-key-row][aria-label^="Each filter"]').click();
		await page.waitForTimeout(SETTLE_MS);
		assert.equal(await page.locator('.handle').count(), 0);
	});
});

test('a preset with filters set by hand can be exported without running Auto EQ', async () => {
	await withApp(async (page) => {
		await goTo(page, 'EQ');
		await pickEqHeadphone(page, 'HD 600');
		await presetWithAFilter(page);
		await page.click('button[aria-label$="\'s settings"]');
		await page.click('button.export');
		const text = await page.locator('textarea[aria-label="The EQ as text"]').inputValue();
		assert.match(text, /Filter 1: ON PK/);
	});
});

test('uploading a file of the other kind in the Library leaves the EQ on its headphone', async () => {
	await withApp(async (page) => {
		await goTo(page, 'EQ');
		await pickEqHeadphone(page, 'Blessing 3');
		const before = await eqHeadphoneLabel(page);
		await uploadFile(page, MADE_UP_HEADPHONE, 'Headphone');
		await goTo(page, 'EQ');
		assert.match(await eqHeadphoneLabel(page), /Blessing 3/, before);
	});
});

test('a file in My files that is off the graph can be a preset\'s target', async () => {
	await withApp(async (page) => {
		await uploadFile(page, MADE_UP_HEADPHONE, 'Headphone');
		const row = page.locator('[data-key-row][aria-label^="made-up-headphone"]');
		await row.hover();
		await row.locator('[data-part="remove"]').click();
		await goTo(page, 'EQ');
		await pickEqHeadphone(page, 'HD 600');
		await page.click('button[aria-label="New preset"]');
		await page.click('button[aria-label^="Sound like"]');
		await page.locator('[role="listbox"] [role="option"]', { hasText: 'made-up-headphone' }).click();
		await page.waitForTimeout(SETTLE_MS);
		assert.ok((await keyRows(page)).some((row) => row.startsWith('The target')), 'the EQ aims at it');
		assert.match(await page.locator('button[aria-label^="Sound like"]').getAttribute('aria-label'), /made-up-headphone/);
	});
});

test('Preference offers both sets of bounds\' middles as targets', async () => {
	await withApp(async (page) => {
		await goTo(page, 'EQ');
		await pickEqHeadphone(page, 'HD 600');
		await page.click('button[aria-label="New preset"]');
		await page.click('button[aria-label^="Sound like"]');
		const options = await page.locator('[role="listbox"] [role="option"]').allInnerTexts();
		assert.ok(options.includes('Preference middle (20kHz)'), options.join(' | '));
		assert.ok(options.includes('Preference middle (Headphones.com)'), options.join(' | '));
	});
});

test('only the preset you are on opens its card on hover, and double-clicking a name renames it', async () => {
	await withApp(async (page) => {
		await goTo(page, 'EQ');
		await pickEqHeadphone(page, 'HD 600');
		await page.click('button[aria-label="New preset"]');
		await page.keyboard.press('Escape');
		await page.click('button[aria-label="New preset"]');
		await page.keyboard.press('Escape');
		const rows = page.locator('.preset-item');
		await page.mouse.move(0, 0);
		await rows.nth(0).hover();
		await page.waitForTimeout(SETTLE_MS);
		assert.equal(await page.locator('button.export').count(), 0, 'no card for a preset you are not on');
		await rows.nth(1).hover();
		await page.waitForTimeout(SETTLE_MS);
		assert.ok((await page.locator('button.export').count()) > 0, 'the card for the preset you are on');
		await rows.nth(0).locator('button.preset').dblclick();
		await page.fill('input[aria-label="Preset name"]', 'Bassy');
		await page.keyboard.press('Enter');
		assert.equal(await rows.nth(0).locator('.label').innerText(), 'Bassy');
	});
});
