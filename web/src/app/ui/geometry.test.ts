// Holds every component to the UI system in docs/ui-system.md: spacing, corners, type and line
// heights come from the geometry tokens in theme.css, and any other size sits on the 4 px grid.
// A component that needs a new size means the system needs a new token, not a one-off.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { PENDING } from './geometryPending.ts';
import * as numbers from './geometry.ts';

const APP = new URL('..', import.meta.url).pathname;

/** The tokens that set geometry. Colors, shadows and the like aren't sizes, so any var is
 *  fine for those. */
const GEOMETRY = new Set([
	'control',
	'gutter',
	'gap',
	'group',
	'inset',
	'indent',
	'icon-gap',
	'margin',
	'line',
	'paragraph',
	'caption',
	'pill-inset',
	'radius-control',
	'radius-panel',
	'radius-pill',
	'rail-width',
	'sidebar-open-width',
	'frame-header-height',
	'dock-width',
	'status-height',
]);
/** Custom properties a component sets for its own layout, like a nested row's depth. */
const LOCAL = /^(depth|highlight-[a-z]+|[a-z-]+-width|[a-z-]+-height|[a-z-]+-left|[a-z-]+-top)$/;

const SPACING = /^(padding|margin|gap|row-gap|column-gap|inset)(-.+)?$/;
const RADIUS = /^border(-[a-z]+)*-radius$/;
const SIZE = /^(width|height|min-width|min-height|max-width|max-height|top|right|bottom|left|flex-basis)$/;

function svelteFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return svelteFiles(path);
		return name.endsWith('.svelte') ? [path] : [];
	});
}

/** Each declaration in a file's style block, with its line. */
function declarations(source: string): { property: string; value: string; line: number }[] {
	const start = source.indexOf('<style');
	if (start < 0) return [];
	const end = source.indexOf('</style>', start);
	const firstLine = source.slice(0, start).split('\n').length;
	const style = source.slice(start, end).replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
	const found: { property: string; value: string; line: number }[] = [];
	for (const match of style.matchAll(/(?<=[{;\s])([a-z-]+)\s*:\s*([^;{}]+);/g)) {
		const line = firstLine + style.slice(0, match.index).split('\n').length - 1;
		found.push({ property: match[1], value: match[2].trim(), line });
	}
	return found;
}

/** The custom properties a value reads, and whether each is one it may use. */
function varsOk(value: string): boolean {
	for (const match of value.matchAll(/var\(--([a-z0-9-]+)/g)) if (!GEOMETRY.has(match[1]) && !LOCAL.test(match[1])) return false;
	return true;
}

/** A calc made of tokens and plain numbers, with no pixel sizes of its own. */
function tokenCalc(part: string): boolean {
	return /^calc\(/.test(part) && !/\d(\.\d+)?px/.test(part) && varsOk(part);
}

function spacingOk(value: string): boolean {
	if (/^(inherit|unset|initial)$/.test(value)) return true;
	// calc() holds spaces, so split on spaces outside parentheses.
	const parts: string[] = [];
	let depth = 0;
	let current = '';
	for (const char of value) {
		if (char === '(') depth++;
		if (char === ')') depth--;
		if (char === ' ' && depth === 0) {
			if (current) parts.push(current);
			current = '';
		} else current += char;
	}
	if (current) parts.push(current);
	return parts.every((part) => part === '0' || part === 'auto' || (/^var\(--[a-z0-9-]+\)$/.test(part) && varsOk(part)) || tokenCalc(part));
}

function radiusOk(value: string): boolean {
	return /^(0|50%|999px|inherit)$/.test(value) || (/^var\(--radius-(control|panel|pill)\)$/.test(value)) || tokenCalc(value);
}

function sizeOk(value: string): boolean {
	if (!varsOk(value)) return false;
	for (const match of value.matchAll(/(-?\d+(\.\d+)?)px/g)) {
		const pixels = Math.abs(Number(match[1]));
		if (pixels !== 1 && pixels !== 2 && pixels % 4 !== 0) return false;
	}
	return true;
}

function problems(path: string): string[] {
	const found: string[] = [];
	for (const { property, value, line } of declarations(readFileSync(path, 'utf8'))) {
		let ok = true;
		if (SPACING.test(property)) ok = spacingOk(value);
		else if (RADIUS.test(property)) ok = radiusOk(value);
		else if (property === 'font-size') ok = /^(var\(--size-(caption|small|body|heading|display)\)|inherit)$/.test(value);
		else if (property === 'line-height') ok = /^(var\(--(line|control)\)|1|normal|inherit)$/.test(value);
		else if (SIZE.test(property)) ok = sizeOk(value);
		if (!ok) found.push(`${relative(APP, path)}:${line} ${property}: ${value}`);
	}
	return found;
}

test('every component takes its geometry from the UI system', () => {
	const failing: string[] = [];
	for (const path of svelteFiles(APP)) {
		// GEOMETRY_ALL=1 lists the pending ones' problems too, to work through them.
		if (PENDING.has(relative(APP, path)) && !process.env.GEOMETRY_ALL) continue;
		failing.push(...problems(path));
	}
	assert.deepEqual(failing, [], `Sizes outside the UI system (docs/ui-system.md):\n${failing.join('\n')}`);
});

test('a component waiting to move to the UI system still has something to move', () => {
	const done = [...PENDING].filter((name) => problems(join(APP, name)).length === 0);
	assert.deepEqual(done, [], 'These follow the UI system now, so take them out of geometryPending.ts');
});

test('the numbers code places things by match the tokens in theme.css', () => {
	const theme = readFileSync(join(APP, 'theme.css'), 'utf8');
	const token = (name: string) => Number(theme.match(new RegExp(`--${name}: (\\d+)px;`))?.[1]);
	assert.deepEqual(
		[numbers.CONTROL, numbers.GUTTER, numbers.GAP, numbers.GROUP, numbers.INSET, numbers.INDENT, numbers.ICON_GAP, numbers.MARGIN, numbers.LINE, numbers.PILL_INSET, numbers.RADIUS_CONTROL],
		['control', 'gutter', 'gap', 'group', 'inset', 'indent', 'icon-gap', 'margin', 'line', 'pill-inset', 'radius-control'].map(token),
	);
});
