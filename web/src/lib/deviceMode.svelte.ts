// What's being compared: in-ears, headphones, or raw curves like speakers. It filters which
// curves are drawn, and picks what the search finds, how an upload is read and which preference
// bounds go on the graph. Raw draws every curve with no DF taken off. The choice is remembered
// in this browser.

import type { ProductCategory } from './database.svelte';
import { isHeadphoneKind, type DeviceKind, type HeadphoneKind } from './types';

export type DeviceMode = 'iem' | 'headphones' | 'speakers' | 'raw';

export const DEVICE_MODE_CHOICES: { value: DeviceMode; label: string; title: string }[] = [
	{ value: 'iem', label: 'In-ear', title: 'In-ear monitors (IEMs) and earbuds, with the measurement database' },
	{ value: 'headphones', label: 'Headphones', title: 'Over-ear and on-ear headphones, with the measurement database' },
	{ value: 'speakers', label: 'Speakers', title: 'Speakers in a room, from your own mic measurements, with room targets' },
	{ value: 'raw', label: 'Raw', title: 'Curves as measured, with no DF compensation' },
];

export const DEVICE_KINDS: Record<DeviceMode, DeviceKind | null> = { iem: 'iem', headphones: 'over_ear', speakers: 'speaker', raw: null };
const DEFAULT_MODE: DeviceMode = 'headphones';

class DeviceModeChoice {
	current = $state<DeviceMode>(DEFAULT_MODE);

	/** The kind of curve this mode shows. Null for raw, which shows every kind. */
	get deviceKind(): DeviceKind | null {
		return DEVICE_KINDS[this.current];
	}

	/** The kind of headphone the database is searched for. Null for speakers and raw. */
	get headphoneKind(): HeadphoneKind | null {
		return isHeadphoneKind(this.deviceKind) ? this.deviceKind : null;
	}

	/** Speakers and raw draw every curve as it came, with no DF taken off and no ears. */
	get drawsRaw(): boolean {
		return this.headphoneKind === null;
	}

	get category(): ProductCategory | null {
		return this.current === 'iem' || this.current === 'headphones' ? this.current : null;
	}

	set(mode: DeviceMode): void {
		this.current = mode;
	}
}

export const deviceMode = new DeviceModeChoice();
