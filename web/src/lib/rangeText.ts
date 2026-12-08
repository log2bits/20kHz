// A filter's range written as one line of text, so every kind of range can be typed in the
// same box. "20 to 100" is any value between, "-6 to 6 by 0.5" adds a step, and
// "31.25, 62.5, 125" is a fixed list of values.

import { numberList, numberOrNull } from './numberText.ts';
import type { Slot, ValueRange } from './types.ts';

const TO = ' to ';
const BY = ' by ';

export function rangeText(range: ValueRange): string {
	if (!Array.isArray(range)) return range.values.join(', ');
	const [low, high, step] = range;
	return `${low}${TO}${high}${step ? BY + step : ''}`;
}

/** The range typed, or null when it doesn't read as one. */
export function parseRange(text: string): ValueRange | null {
	const words = text.trim().toLowerCase();
	if (words.includes(TO.trim())) {
		const [ends, stepText] = words.split(BY.trim()).map((part) => part.trim());
		const [low, high] = ends.split(TO.trim()).map((part) => numberOrNull(part.trim()));
		const step = stepText === undefined ? null : numberOrNull(stepText);
		if (low === null || high === null || low > high) return null;
		if (stepText !== undefined && (step === null || step <= 0)) return null;
		return step ? [low, high, step] : [low, high];
	}
	const values = numberList(words);
	return values.length > 0 ? { values } : null;
}

/** The frequencies between each filter's band and the next, like 20, 100, 200, when every
 *  filter has its own band and the bands touch. Null otherwise. */
export function bandEdgesOf(slots: Slot[]): number[] | null {
	const bands = slots.map((slot) => slot.fc);
	if (bands.length === 0 || !bands.every(Array.isArray)) return null;
	const ranges = bands as number[][];
	const touching = ranges.every((range, index) => index === 0 || range[0] === ranges[index - 1][1]);
	return touching ? [ranges[0][0], ...ranges.map((range) => range[1])] : null;
}

/** Each filter's one frequency, like a graphic EQ's 31, 62, 125. Null when any can move. */
export function fixedFrequenciesOf(slots: Slot[]): number[] | null {
	if (slots.length === 0) return null;
	const fixed = slots.map((slot) => (Array.isArray(slot.fc) ? null : slot.fc.values.length === 1 ? slot.fc.values[0] : null));
	return fixed.every((frequency) => frequency !== null) ? (fixed as number[]) : null;
}

/** A band per pair of neighboring edges. Needs at least two edges, going up. */
export function bandsFromEdges(edges: number[]): ValueRange[] | null {
	if (edges.length < 2 || edges.some((edge, index) => edge <= 0 || (index > 0 && edge <= edges[index - 1]))) return null;
	return edges.slice(1).map((high, index) => [edges[index], high]);
}
