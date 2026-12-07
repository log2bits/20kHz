// How much one listener's ears move an over-ear headphone's response from the rig's, as an SD in
// dB, from 1042 blocked-canal ears in 8 HRTF databases. Each database's median is taken off
// first, since the databases differ by up to 4 dB from how each lab measured. tools/hrtf-spread
// makes the file. It starts at 500 Hz, where the ears were leveled, so below that the 500 Hz
// SD holds, and it's already a small fraction of a dB there.

import spreadCsv from '../../../crates/eq-core/assets/tolerance/hrtf_spread.csv?raw';
import { DISPLAY_GRID, resample } from './curveMath';

const SD_COLUMN = 'sd';
const FREQUENCY_COLUMN = 'frequency';
const COMMENT = '#';

function readColumns(csv: string): { frequencies: number[]; sd: number[] } {
	const [header, ...rows] = csv
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line !== '' && !line.startsWith(COMMENT));
	const names = header.split(',');
	const frequencyIndex = names.indexOf(FREQUENCY_COLUMN);
	const sdIndex = names.indexOf(SD_COLUMN);
	if (frequencyIndex < 0 || sdIndex < 0) throw new Error(`hrtf_spread.csv needs ${FREQUENCY_COLUMN} and ${SD_COLUMN} columns`);
	const cells = rows.map((row) => row.split(',').map(Number));
	return { frequencies: cells.map((cell) => cell[frequencyIndex]), sd: cells.map((cell) => cell[sdIndex]) };
}

const { frequencies, sd } = readColumns(spreadCsv);

/** The listener SD on the display grid. */
export const LISTENER_SD: readonly number[] = resample(frequencies, sd);
