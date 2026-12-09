// Typed wrappers over eq-wasm. Everything crosses as JSON strings.

import init, * as wasm from '../wasm/eq_wasm.js';
import type {
	Curve,
	DeviceProfile,
	EqCurves,
	Lock,
	NamedCurve,
	Parsed,
	Preset,
	Preview,
	PreviewRequest,
	Progress,
	Report,
	SolveRequest,
	Placement,
} from './types';

let ready: Promise<unknown> | null = null;
let memory: WebAssembly.Memory | null = null;

/** Loads the wasm module once. Every other function here needs it done first. */
export function loadCore(): Promise<unknown> {
	ready ??= init().then((output) => (memory = output.memory));
	return ready;
}

/** The bytes the core's memory holds on this thread. The solver's worker has its own copy. */
export function coreMemoryBytes(): number | null {
	return memory?.buffer.byteLength ?? null;
}

export function builtinProfiles(): DeviceProfile[] {
	return JSON.parse(wasm.builtin_profiles());
}

export function builtinCompensations(): NamedCurve[] {
	return JSON.parse(wasm.builtin_compensations());
}

/** A built-in DF with the rigs it's taken off for, as scraper rig ids. */
export type BuiltinDiffuseField = NamedCurve & {
	iem_rigs: string[];
	headphone_rigs: string[];
	headphone_stand_ins: { rig: string; teaches_guesser: boolean }[];
	/** The DF the fingerprint names for curves that take this one off, when the two look the same. */
};

export function builtinDiffuseFields(): BuiltinDiffuseField[] {
	return JSON.parse(wasm.builtin_compensations());
}

/** What people call a rig a built-in DF is for, by scraper rig id. */
export interface RigName {
	id: string;
	name: string;
	/** The few words people use for it, like "IEC 711". */
	short: string;
	also_called: string[];
}

export function rigNames(): RigName[] {
	return JSON.parse(wasm.rig_names());
}

export function parseCurve(text: string, name: string): Parsed {
	return JSON.parse(wasm.parse_curve(text, name, '{}'));
}

export function averageCurves(curves: Curve[]): Curve {
	return JSON.parse(wasm.average_curves(JSON.stringify(curves)));
}


export function preview(request: PreviewRequest): Preview {
	return JSON.parse(wasm.preview(JSON.stringify(request)));
}

export function checkProfile(text: string): DeviceProfile {
	return JSON.parse(wasm.check_profile(text));
}

/** A preset's filters placed in the profile's slots, each pinned. */
export function placePreset(text: string, profile: DeviceProfile): Placement {
	return JSON.parse(wasm.place_preset(text, JSON.stringify(profile)));
}

export type ExportFormat = 'apo' | 'graphic_eq' | 'table';

export function exportPreset(preset: Preset, format: ExportFormat, sampleRate: number): string {
	return wasm.export_preset(JSON.stringify(preset), format, sampleRate);
}

/** Curves and quick refits for one request. Free it when the request changes. */
export class Session {
	private inner: wasm.Session;

	constructor(request: SolveRequest) {
		this.inner = new wasm.Session(JSON.stringify(request));
	}

	refit(current: Progress, locks: Lock[]): Progress {
		return JSON.parse(this.inner.refit(JSON.stringify(current), JSON.stringify(locks)));
	}

	align(current: Progress, locks: Lock[]): Progress {
		return JSON.parse(this.inner.align(JSON.stringify(current), JSON.stringify(locks)));
	}

	report(current: Progress, locks: Lock[]): Report {
		return JSON.parse(this.inner.report(JSON.stringify(current), JSON.stringify(locks)));
	}

	curves(current: Progress, locks: Lock[]): EqCurves {
		return JSON.parse(this.inner.curves(JSON.stringify(current), JSON.stringify(locks)));
	}

	free(): void {
		this.inner.free();
	}
}

/** A mic calibration file read: dB to take off at each frequency, and the dBFS the mic reads at
 *  94 dB SPL when the file says. */
export interface MicCalibration {
	frequencies: number[];
	values: number[];
	sensitivity_dbfs: number | null;
	serial: string | null;
}

/** A recorded sweep, read. Values are null where they weren't measured. */
export interface SweepResult {
	frequencies: number[];
	response: (number | null)[];
	harmonics: (number | null)[][];
	distortion_percent: (number | null)[];
	noise_dbfs: number;
	level_dbfs: number;
	delay_seconds: number;
	spl_calibrated: boolean;
}

export function parseMicCalibration(text: string): MicCalibration {
	return JSON.parse(wasm.parse_mic_calibration(text));
}

/** The sweep to play for a measurement, at full scale. */
export function measurementSweep(seconds: number, sampleRate: number): Float32Array<ArrayBuffer> {
	return new Float32Array(wasm.measure_sweep(seconds, sampleRate));
}

export function analyzeSweep(recording: Float32Array, seconds: number, sampleRate: number, windowSeconds: number, sweepLevelDb: number, calibration: MicCalibration | null): SweepResult {
	return JSON.parse(wasm.measure_analyze(recording, seconds, sampleRate, windowSeconds, sweepLevelDb, JSON.stringify(calibration)));
}
