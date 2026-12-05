// Reading curves from files or text, and the dev-only example data.

import { averageCurves, parseCurve } from './core';
import type { Curve } from './types';

/** What the file pickers offer for a measurement, target or DF curve. */
export const CURVE_FILE_TYPES = '.txt,.csv,.json,.tsv,.dat,text/*';

export interface LoadedCurve {
	curve: Curve;
	/** What the parser found, in a line, for the user to check. */
	note: string;
	warnings: string[];
}

function describeRange(curve: Curve): string {
	const first = curve.frequencies[0];
	const last = curve.frequencies[curve.frequencies.length - 1];
	const hz = (value: number) => (value >= 1000 ? `${(value / 1000).toFixed(1)} kHz` : `${value.toFixed(0)} Hz`);
	return `${curve.frequencies.length} points, ${hz(first)} to ${hz(last)}`;
}

/** Parses one or more files (say, left and right) into one curve, averaging in dB. */
export function curveFromTexts(texts: { name: string; text: string }[]): LoadedCurve {
	const curves: Curve[] = [];
	const warnings: string[] = [];
	const notes: string[] = [];
	for (const { name, text } of texts) {
		const parsed = parseCurve(text, name.replace(/\.[^.]+$/, ''));
		curves.push(...parsed.curves);
		warnings.push(...parsed.report.warnings);
		const units = parsed.report.value_unit === 'db' ? '' : `, ${parsed.report.value_unit} converted to dB`;
		const comma = parsed.report.decimal_comma ? ', decimal commas' : '';
		notes.push(`${parsed.report.format === 'Json' ? 'JSON' : 'table'}${comma}${units}`);
	}
	const curve = curves.length === 1 ? curves[0] : averageCurves(curves);
	if (curves.length > 1) curve.meta.name = texts.map((t) => t.name.replace(/\.[^.]+$/, '')).join(' + ');
	const averaged = curves.length > 1 ? `${curves.length} channels averaged, ` : '';
	return { curve, note: `${averaged}${describeRange(curve)} (${[...new Set(notes)].join('; ')})`, warnings };
}

export async function curveFromFiles(files: FileList | File[]): Promise<LoadedCurve> {
	const texts = await Promise.all([...files].map(async (file) => ({ name: file.name, text: await file.text() })));
	return curveFromTexts(texts);
}

export interface Example {
	label: string;
	measurement: string[];
	compensation: string | null;
	goal: { mode: 'bounds_center'; upper: string; lower: string } | { mode: 'match'; target: string };
	profile: string;
}

// The fixtures' data, served by the dev server only. The bounds are traced from a
// Headphones.com article and can't ship until they say yes.
export const EXAMPLES: Example[] = [
	{
		label: 'Logitech to over-ear bounds',
		measurement: ['measurement_5128_LR_average.txt'],
		compensation: '5128',
		goal: { mode: 'bounds_center', upper: 'bound_upper.txt', lower: 'bound_lower.txt' },
		profile: 'Logitech G Hub',
	},
	{
		label: 'Nothing Ear (3) to IEM bounds',
		measurement: ['Nothing Ear (3) L.txt', 'Nothing Ear (3) R.txt'],
		compensation: 'iem',
		goal: { mode: 'bounds_center', upper: 'iem_bound_upper.txt', lower: 'iem_bound_lower.txt' },
		profile: 'Nothing X (Ear 3)',
	},
	{
		label: 'Logitech matched to the FT1',
		measurement: ['Logitech.txt'],
		compensation: '5128',
		goal: { mode: 'match', target: 'FT1.txt' },
		profile: 'Logitech G Hub',
	},
];

/** Fetches one or more curve files and reads them like uploads. Two get averaged. */
export async function fetchCurve(urls: string[]): Promise<LoadedCurve> {
	const texts = await Promise.all(
		urls.map(async (url) => {
			const response = await fetch(url);
			const name = decodeURIComponent(url.split('/').pop() ?? url);
			if (!response.ok) throw new Error(`couldn't load ${name}`);
			return { name, text: await response.text() };
		}),
	);
	return curveFromTexts(texts);
}

export const DEV_FIXTURES_URL = '/dev-fixtures/';

export function fetchExampleCurve(files: string[]): Promise<LoadedCurve> {
	return fetchCurve(files.map((name) => DEV_FIXTURES_URL + encodeURIComponent(name)));
}
