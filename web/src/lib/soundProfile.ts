// Puts a tone curve into words: a short label in the terms reviewers use, like "Warm neutral" or
// "V-shaped", and a plain line anyone can read, like "More bass than most people like. Smooth
// treble." Everything comes from the curve against the middle of the preference bounds, so it
// only says what a frequency response can show.

import type { ToneCurve } from './soundPercentile';

export interface Band {
	name: string;
	from: number;
	to: number;
	/** One word each for too much and too little, for the graph's hover. */
	above: string;
	below: string;
	/** What the plain line says, a little off and a lot off. */
	aboveLines: [string, string];
	belowLines: [string, string];
}

/** Band edges vary from source to source. These follow the common splits, ending at 16 kHz,
 *  past which measurements are too unreliable to judge by. */
export const BANDS: Band[] = [
	{ name: 'Sub bass', from: 20, to: 60, above: 'rumbly', below: 'rolled off', aboveLines: ['A bit more deep rumble than most.', 'Lots of deep rumble.'], belowLines: ['A little less deep rumble than most.', 'Not much deep rumble.'] },
	{ name: 'Bass', from: 60, to: 250, above: 'bassy', below: 'thin', aboveLines: ['A bit more bass than most people like.', 'Bassy, with a lot of punch.'], belowLines: ['Bass is a little light.', 'Thin bass without much punch.'] },
	{ name: 'Low mids', from: 250, to: 500, above: 'muddy', below: 'lean', aboveLines: ['A little thick in the low mids.', 'Muddy, so vocals and instruments can blur together.'], belowLines: ['A little lean in the low mids.', 'Thin, and can sound tinny.'] },
	{ name: 'Mids', from: 500, to: 2000, above: 'forward', below: 'recessed', aboveLines: ['Vocals sit a little forward.', 'Vocals are right up front.'], belowLines: ['Vocals sit a little back.', 'Vocals sound pushed back.'] },
	{ name: 'Upper mids', from: 2000, to: 5000, above: 'shouty', below: 'veiled', aboveLines: ['A little forward in the upper mids.', 'Can sound shouty or harsh.'], belowLines: ['Vocals sound a touch distant.', 'Vocals sound distant and veiled.'] },
	{ name: 'Treble', from: 5000, to: 10000, above: 'sharp', below: 'smooth', aboveLines: ['Treble is a little sharp.', "Sharp treble, so S sounds can hiss."], belowLines: ['Smooth treble.', 'Dark, soft treble.'] },
	{ name: 'Air', from: 10000, to: 16000, above: 'airy', below: 'rolled off', aboveLines: ['A little extra sparkle up top.', 'Lots of air and sparkle up top.'], belowLines: ['The top end rolls off a little.', 'Not much air up top.'] },
];

/** Off by this much, in dB, a band is worth mentioning. */
const NOTICEABLE_DB = 1.5;
/** Off by this much, it's a lot. */
const STRONG_DB = 3.5;
/** The plain line names at most this many bands, the most off first, so it stays short. */
const MOST_LINES = 3;
const CLOSE_LINE = 'Close to what most people like.';

/** The overall shape, from the bass (20 to 250 Hz) and treble (2 to 16 kHz) against the mids. */
const SHAPE_BASS: [number, number] = [20, 250];
const SHAPE_MIDS: [number, number] = [250, 2000];
const SHAPE_TREBLE: [number, number] = [2000, 16000];
/** Bass and treble both up this much is V-shaped, less is U-shaped. */
const V_SHAPE_DB = 3;
/** A tilt from bass to treble this steep is warm or bright, not just leaning that way. */
const STRONG_TILT_DB = 5;

export interface BandLevel {
	band: Band;
	/** dB above the middle of the bounds, negative below. Null with nothing to judge. */
	level: number | null;
}

export interface SoundProfile {
	label: string;
	line: string;
	bands: BandLevel[];
}

/** The average level over a range, weighted by octaves. */
function levelOver(tone: ToneCurve, from: number, to: number): number | null {
	let sum = 0;
	let weightSum = 0;
	const { frequencies, levels } = tone;
	for (let index = 0; index < frequencies.length; index++) {
		if (frequencies[index] < from || frequencies[index] > to) continue;
		const weight = Math.log2(frequencies[Math.min(frequencies.length - 1, index + 1)] / frequencies[Math.max(0, index - 1)]) / 2;
		sum += weight * levels[index];
		weightSum += weight;
	}
	return weightSum > 0 ? sum / weightSum : null;
}

/** The label reviewers would give the overall shape, with the mids as the reference. */
export function shapeLabel(bass: number, treble: number): string {
	const bassUp = bass >= NOTICEABLE_DB;
	const bassDown = bass <= -NOTICEABLE_DB;
	const trebleUp = treble >= NOTICEABLE_DB;
	const trebleDown = treble <= -NOTICEABLE_DB;
	const tilt = bass - treble;
	if (bassUp && trebleUp) return Math.min(bass, treble) >= V_SHAPE_DB ? 'V-shaped' : 'U-shaped';
	if (bassDown && trebleDown) return 'Mid-forward';
	if (bassUp && trebleDown) return tilt >= STRONG_TILT_DB ? 'Warm' : 'Warm neutral';
	if (bassDown && trebleUp) return tilt <= -STRONG_TILT_DB ? 'Bright' : 'Bright neutral';
	if (bassUp) return bass >= STRONG_DB ? 'Bass-heavy' : 'Neutral with bass boost';
	if (trebleDown) return treble <= -STRONG_DB ? 'Dark' : 'Warm neutral';
	if (trebleUp) return treble >= STRONG_DB ? 'Bright' : 'Bright neutral';
	if (bassDown) return bass <= -STRONG_DB ? 'Bass-light' : 'Bright neutral';
	return 'Neutral';
}

/** The plain line: the bands most off, at most a few, said low to high. */
function plainLine(bands: BandLevel[]): string {
	const noticed = bands.filter(({ level }) => level !== null && Math.abs(level) >= NOTICEABLE_DB);
	if (noticed.length === 0) return CLOSE_LINE;
	const mostOff = [...noticed].sort((a, b) => Math.abs(b.level!) - Math.abs(a.level!)).slice(0, MOST_LINES);
	return bands
		.filter((band) => mostOff.includes(band))
		.map(({ band, level }) => (level! > 0 ? band.aboveLines : band.belowLines)[Math.abs(level!) >= STRONG_DB ? 1 : 0])
		.join(' ');
}

/** One word for how a band sits, for the graph's hover. */
export function bandWord({ band, level }: BandLevel): string {
	if (level === null) return 'not measured';
	if (Math.abs(level) < NOTICEABLE_DB) return 'about right';
	return level > 0 ? band.above : band.below;
}

export function soundProfile(tone: ToneCurve): SoundProfile | null {
	const [bass, mids, treble] = [SHAPE_BASS, SHAPE_MIDS, SHAPE_TREBLE].map(([from, to]) => levelOver(tone, from, to));
	if (bass === null || mids === null || treble === null) return null;
	const bands = BANDS.map((band) => ({ band, level: levelOver(tone, band.from, band.to) }));
	return { label: shapeLabel(bass - mids, treble - mids), line: plainLine(bands), bands };
}
