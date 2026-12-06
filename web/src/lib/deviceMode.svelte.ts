// What's being compared: in-ears, headphones, or speakers and anything else. It picks what the
// search finds, how an upload is read and which preference bounds go on the graph. Speakers
// leave the headphone database out entirely. The choice is remembered in this browser.

import type { ProductCategory } from './database.svelte';
import type { DeviceKind } from './types';

export type DeviceMode = 'iem' | 'headphones' | 'speakers';

export const DEVICE_MODE_CHOICES: { value: DeviceMode; label: string; title: string }[] = [
	{ value: 'iem', label: 'In-ear', title: 'In-ear monitors (IEMs) and earbuds, with the measurement database' },
	{ value: 'headphones', label: 'Headphones', title: 'Over-ear and on-ear headphones, with the measurement database' },
	{ value: 'speakers', label: 'Speakers', title: "Speakers or anything else, from your own files. The headphone database and its analysis stay out of it." },
];

const DEVICE_KINDS: Record<DeviceMode, DeviceKind | null> = { iem: 'iem', headphones: 'over_ear', speakers: null };
const STORAGE_KEY = 'eq-studio-device-mode';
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

	/** The kind of headphone the database is searched for. Null for speakers. */
	get deviceKind(): DeviceKind | null {
		return DEVICE_KINDS[this.current];
	}

	get category(): ProductCategory | null {
		return this.current === 'speakers' ? null : this.current;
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
