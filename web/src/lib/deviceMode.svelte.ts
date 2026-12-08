// What's being compared: in-ears, headphones, or raw curves like speakers. It filters which
// curves are drawn, and picks what the search finds, how an upload is read and which preference
// bounds go on the graph. Raw draws every curve with no DF taken off. The choice is remembered
// in this browser.

import type { ProductCategory } from './database.svelte';
import type { DeviceKind } from './types';

export type DeviceMode = 'iem' | 'headphones' | 'speakers' | 'raw';

export const DEVICE_MODE_CHOICES: { value: DeviceMode; label: string; title: string }[] = [
	{ value: 'iem', label: 'In-ear', title: 'In-ear monitors (IEMs) and earbuds, with the measurement database' },
	{ value: 'headphones', label: 'Headphones', title: 'Over-ear and on-ear headphones, with the measurement database' },
	{ value: 'speakers', label: 'Speakers', title: 'Speakers in a room, from your own mic measurements, with room targets' },
	{ value: 'raw', label: 'Raw', title: 'Every curve, drawn as it came with no DF taken off' },
];

export const DEVICE_KINDS: Record<DeviceMode, DeviceKind | null> = { iem: 'iem', headphones: 'over_ear', speakers: null, raw: null };
const STORAGE_KEY = '20khz-device-mode';
const DEFAULT_MODE: DeviceMode = 'iem';

function stored(): DeviceMode {
	try {
		const saved = localStorage.getItem(STORAGE_KEY);
		return DEVICE_MODE_CHOICES.some((choice) => choice.value === saved) ? (saved as DeviceMode) : DEFAULT_MODE;
	} catch {
		return DEFAULT_MODE;
	}
}

class DeviceModeChoice {
	current = $state<DeviceMode>(stored());

	/** The kind of headphone the database is searched for. Null for speakers and raw. */
	get deviceKind(): DeviceKind | null {
		return DEVICE_KINDS[this.current];
	}

	/** Speakers and raw draw every curve as it came, with no DF taken off and no ears. */
	get drawsRaw(): boolean {
		return this.deviceKind === null;
	}

	get category(): ProductCategory | null {
		return this.current === 'iem' || this.current === 'headphones' ? this.current : null;
	}

	set(mode: DeviceMode): void {
		this.current = mode;
		try {
			localStorage.setItem(STORAGE_KEY, mode);
		} catch {
			// Private windows can refuse storage. The choice just won't stick.
		}
	}
}

export const deviceMode = new DeviceModeChoice();
