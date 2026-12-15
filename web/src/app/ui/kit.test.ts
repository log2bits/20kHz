// Holds every screen to the kit's rules that a reading of the source can check, beyond the sizes
// geometry.test.ts checks. Each rule here came from a UI correction, so a broken one is a bug the
// owner already had to point out once. See .claude/skills/ui/SKILL.md for the rules in full.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { TONE, inGamut } from '../../lib/tone.ts';

const APP = new URL('..', import.meta.url).pathname;
const LIB = new URL('../../lib', import.meta.url).pathname;

function files(dir: string, ending: RegExp): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return files(path, ending);
		return ending.test(name) && !name.endsWith('.test.ts') ? [path] : [];
	});
}

const svelte = files(APP, /\.svelte$/).map((path) => ({ name: relative(APP, path), source: readFileSync(path, 'utf8') }));
const inKit = (name: string) => name.startsWith('ui/');

/** The markup, without the script and style blocks. */
function markup(source: string): string {
	return source.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
}

/** The style block, comments blanked. */
function style(source: string): string {
	const found = source.match(/<style[\s\S]*?<\/style>/);
	return found ? found[0].replace(/\/\*[\s\S]*?\*\//g, '') : '';
}

function lineOf(source: string, index: number): number {
	return source.slice(0, index).split('\n').length;
}

test('no button is filled with the accent', () => {
	// The blue .primary button was dropped for outlined ones. Emphasis is one boxed .control.
	const found = svelte.flatMap(({ name, source }) => [...markup(source).matchAll(/class="[^"]*\bprimary\b[^"]*"|class:primary/g)].map((match) => `${name}: ${match[0]}`));
	assert.deepEqual(found, [], 'Use .control for the main action. The kit has no filled button.');
});

test('native dialogs, menus and form controls live only in the kit', () => {
	// The kit's Dialog, Select, Switch and Slider look and act the same everywhere.
	const native = /<dialog\b|<select\b|type="(checkbox|radio|range)"/g;
	const found = svelte.filter(({ name }) => !inKit(name)).flatMap(({ name, source }) => [...markup(source).matchAll(native)].map((match) => `${name}: ${match[0]}`));
	assert.deepEqual(found, [], 'Use Dialog, Select, Switch or Slider from app/ui instead.');
});

test('floating panels come from the kit', () => {
	// Popover, Dialog and HoverCard put a floating panel's title, x and spacing in one place.
	// These are their own kind of thing: the filter handle's card, the debug panel and Nodes.
	const ALLOWED = new Set(['eq/FilterPopover.svelte', 'shell/PerformancePanel.svelte', 'nodes/GraphPreview.svelte']);
	const found = svelte.filter(({ name, source }) => !inKit(name) && !ALLOWED.has(name) && /class="[^"]*\bpanel\b[^"]*\bfloating\b/.test(markup(source))).map(({ name }) => name);
	assert.deepEqual(found, [], 'Use Popover, Dialog or HoverCard for anything that floats.');
});

test("a note holds text, not the kit's boxes", () => {
	// .note is a text style with its own inset. Wrapping fields or controls in one indents them
	// twice and stacks them with no gap (the upload dialog had this).
	// Content passed in from outside could be anything, so a note can't wrap it either. An (i)'s
	// note is the exception: what it's given is paragraphs, by its own rule.
	const boxes = /<(Field|Segmented|Select|Switch|SearchPicker|NumberInput|Section)\b|class="[^"]*\b(control|field-box|list-row|stack|pills|title-row)\b|\{@render children\(\)\}/;
	const TEXT_ONLY = new Set(['ui/InfoButton.svelte']);
	const found: string[] = [];
	for (const { name, source } of svelte.filter(({ name }) => !TEXT_ONLY.has(name))) {
		const body = markup(source);
		for (const open of body.matchAll(/<(div|p|section)\b[^>]*class="[^"]*\bnote\b[^"]*"[^>]*>/g)) {
			const tag = open[1];
			let depth = 1;
			let at = open.index! + open[0].length;
			const tags = new RegExp(`<${tag}\\b|</${tag}>`, 'g');
			tags.lastIndex = at;
			let close = body.length;
			for (let match = tags.exec(body); match; match = tags.exec(body)) {
				depth += match[0].startsWith('</') ? -1 : 1;
				if (depth === 0) {
					close = match.index;
					break;
				}
			}
			const inside = body.slice(at, close);
			if (boxes.test(inside)) found.push(`${name}:${lineOf(body, open.index!)} ${open[0]}`);
			at = close;
		}
	}
	assert.deepEqual(found, [], 'Put boxes in a .stack and give the text its own .note.');
});

test('component styles take colors from the theme', () => {
	// A color picked in a component can't follow the theme or the surfaces' levels.
	const ALLOWED = new Set(['digitize/DigitizeCanvas.svelte']);
	const color = /#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|oklch|oklab)\(/g;
	const found = svelte.filter(({ name }) => !ALLOWED.has(name)).flatMap(({ name, source }) => [...style(source).matchAll(color)].map((match) => `${name}: ${match[0]}`));
	assert.deepEqual(found, [], 'Use a color token from theme.css, or add one there.');
});

test('nothing needs a right click', () => {
	// Custom right-click menus hide what they hold, since nobody expects one on a web page.
	const found = svelte.filter(({ source }) => /oncontextmenu=\{(?!\(event\) => event\.preventDefault\(\))/.test(markup(source))).map(({ name }) => name);
	assert.deepEqual(found, [], 'Put the action somewhere a left click reaches.');
});

test('the app calls each thing by one name', () => {
	// One word per idea. The left side is what the app says; the right is what it once said or
	// what's easy to slip into, and mustn't be shown.
	const RETIRED: [RegExp, string][] = [
		[/['">]IEMs?\b/, 'In-ear'],
		[/\bRe-solve\b/, 'Auto EQ'],
		[/\b[Pp]inn?(ed|ing)?\b(?! ?code)/, 'nothing: filters have no pins'],
		[/Blind compare/, 'Blind ranking'],
	];
	const shown = [...svelte.map(({ name, source }) => ({ name, text: markup(source) })), ...files(LIB, /\.ts$/).map((path) => ({ name: relative(APP, path), text: readFileSync(path, 'utf8') }))];
	const found: string[] = [];
	for (const { name, text } of shown) {
		// Only words the user reads: quoted strings and markup text, not comments or names.
		const strings = text.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').match(/'[^'\n]*'|"[^"\n]*"|`[^`]*`|>[^<{]+</g) ?? [];
		for (const string of strings) for (const [word, use] of RETIRED) if (word.test(string) && !/^['"`][a-z_]+['"`]$/.test(string)) found.push(`${name}: ${string.trim()} (say ${use})`);
	}
	assert.deepEqual(found, []);
});

test('every hue fits sRGB at the tone, so none is clipped duller', () => {
	// The owner picked one lightness and chroma per theme where every hue is equally vivid.
	for (const [theme, { lightness, chroma }] of Object.entries(TONE)) {
		const clipped = Array.from({ length: 720 }, (_, step) => step / 2).filter((hue) => !inGamut(lightness, chroma, hue));
		assert.deepEqual(clipped, [], `${theme}: ${lightness} lightness and ${chroma} chroma doesn't fit every hue. Lower the chroma.`);
	}
});

test('every color with a hue in theme.css is at the tone', () => {
	// Curves, the blue, the EQ's orange, percentiles and warnings all use lib/tone.ts. A hex with
	// a hue, or an oklch() off the tone, is a color outside the system. Colored text may go darker
	// in light mode to reach 4.5:1.
	const theme = readFileSync(join(APP, 'theme.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
	const blocks = { dark: theme.match(/:root \{([\s\S]*?)\n\}/)![1], light: theme.match(/\[data-theme='light'\] \{([\s\S]*?)\n\}/)![1] };
	const found: string[] = [];
	for (const [themeName, block] of Object.entries(blocks) as [keyof typeof TONE, string][]) {
		const tone = TONE[themeName];
		for (const [, name, value] of block.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
			const oklch = value.match(/oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)/);
			if (oklch) {
				const [lightness, chroma] = [Number(oklch[1]), Number(oklch[2])];
				const lightnessFits = name.endsWith('-text') ? lightness <= tone.lightness : lightness === tone.lightness;
				if (chroma !== tone.chroma || !lightnessFits) found.push(`${themeName} ${name}: ${value}`);
			}
			for (const [hex] of value.matchAll(/#[0-9a-f]{6}\b/gi)) if (hexChroma(hex) > GRAY_CHROMA) found.push(`${themeName} ${name}: ${hex} has a hue`);
		}
	}
	assert.deepEqual(found, [], `Write colors with a hue as oklch(${TONE.dark.lightness} ${TONE.dark.chroma} hue) in dark mode and oklch(${TONE.light.lightness} ${TONE.light.chroma} hue) in light.`);
});

/** Grays in the theme lean a hair blue; anything past this has a hue. */
const GRAY_CHROMA = 0.02;

function hexChroma(hex: string): number {
	const [red, green, blue] = [1, 3, 5].map((start) => {
		const value = parseInt(hex.slice(start, start + 2), 16) / 255;
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	});
	const long = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
	const medium = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
	const short = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
	const a = 1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short;
	const b = 0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short;
	return Math.hypot(a, b);
}
