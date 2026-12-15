// What every e2e test shares: a dev server, a headless page on it with the database loaded, and
// ways to get around the app the way a person does. BROWSER_TOOLS points at a module exporting
// openPage(url, viewport) that returns { browser, page, problems } with Playwright's page.

import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { homedir } from 'node:os';
import { createServer } from 'vite';

const BROWSER_TOOLS = process.env.BROWSER_TOOLS ?? `${homedir()}/.local/browser-tools/browser.mjs`;
const VIEWPORT = { width: 1440, height: 900, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] };
/** Loading the database and the first WebGL frame are slow in a software GPU. */
export const LOAD_MS = 60000;
export const SOLVE_MS = 30000;
export const SETTLE_MS = 500;
/** Messages a page logs that aren't the app's fault, like the music list a local server can't fetch. */
const NOT_OURS = [/tracks\.json/, /ERR_FAILED/, /ResizeObserver loop/];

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
export async function withApp(steps) {
	const { browser, page, problems } = await openPage(url, VIEWPORT);
	try {
		await page.waitForSelector('.row[data-brand]', { timeout: LOAD_MS });
		await steps(page);
		const errors = problems.filter((problem) => !problem.startsWith('warning') && !NOT_OURS.some((pattern) => pattern.test(problem)));
		assert.deepEqual(errors, [], 'the page logged errors');
	} finally {
		await browser.close();
	}
}

export async function goTo(page, workspace) {
	await page.click(`nav[aria-label="Workspaces"] button:has-text("${workspace}")`);
	await page.waitForTimeout(SETTLE_MS);
}

/** The names in the graph's key, as their rows read them out. */
export async function keyRows(page) {
	return page.locator('[data-key-row]').evaluateAll((rows) => rows.map((row) => row.getAttribute('aria-label') ?? ''));
}

/** Picks the headphone the EQ works on by searching the database for it. */
export async function pickEqHeadphone(page, search) {
	await page.locator('aside[aria-label="Presets"] button.picker').first().click();
	await page.fill('input[aria-label^="Search for"]', search);
	await page.waitForTimeout(SETTLE_MS);
	await page.locator('[role="listbox"] [role="option"]').first().click();
	await page.waitForFunction(() => document.querySelectorAll('[data-key-row]').length > 2, null, { timeout: LOAD_MS });
}

export async function eqHeadphoneLabel(page) {
	return page.locator('aside[aria-label="Presets"] button.picker').first().getAttribute('aria-label');
}

/** Adds a curve file in the Library's My files, answering its card with `kind` if given. */
export async function uploadFile(page, path, kind = null) {
	await goTo(page, 'Library');
	await page.click('button:has-text("My files")');
	await page.setInputFiles('input[type="file"]', path);
	await page.waitForSelector('dialog');
	if (kind) await page.click(`dialog button:has-text("${kind}")`);
	await page.waitForTimeout(SETTLE_MS);
	await page.click('dialog button:has-text("Done")');
}
