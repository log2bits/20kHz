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
	Progress,
	Report,
	SolveRequest,
	SlotType,
} from './types';

let ready: Promise<unknown> | null = null;

/** Loads the wasm module once. Every other function here needs it done first. */
export function loadCore(): Promise<unknown> {
	ready ??= init();
	return ready;
}

export function builtinProfiles(): DeviceProfile[] {
	return JSON.parse(wasm.builtin_profiles());
}

export function builtinCompensations(): NamedCurve[] {
	return JSON.parse(wasm.builtin_compensations());
}

export function parseCurve(text: string, name: string): Parsed {
	return JSON.parse(wasm.parse_curve(text, name, '{}'));
}

export function averageCurves(curves: Curve[]): Curve {
	return JSON.parse(wasm.average_curves(JSON.stringify(curves)));
}

export type ParsedPreset = { parametric: Preset } | { graphic: Curve };

export function parsePreset(text: string): ParsedPreset {
	return JSON.parse(wasm.parse_preset(text));
}

export function profileWithFilterCount(profile: DeviceProfile, count: number): DeviceProfile {
	return JSON.parse(wasm.profile_with_filter_count(JSON.stringify(profile), count));
}

export function profileWithSlotType(profile: DeviceProfile, slot: number, type: SlotType): DeviceProfile {
	return JSON.parse(wasm.profile_with_slot_type(JSON.stringify(profile), slot, type));
}

export function checkProfile(text: string): DeviceProfile {
	return JSON.parse(wasm.check_profile(text));
}

/** Scores a preset against the request's goal, level-aligned like a solve. */
export function evaluate(request: SolveRequest, preset: ParsedPreset): Report {
	return JSON.parse(wasm.evaluate(JSON.stringify(request), JSON.stringify(preset)));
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
