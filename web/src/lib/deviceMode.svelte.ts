// What's being compared: in-ears, headphones or speakers. It filters which curves are drawn,
// and picks what the search finds, how an upload is read and which preference bounds go on the
// graph. Speakers draw every curve as it came, with no DF taken off.

import type { ProductCategory } from './database.svelte';
import { isHeadphoneKind, type DeviceKind, type HeadphoneKind } from './types';

export type DeviceMode = 'iem' | 'headphones' | 'speakers';

export const DEVICE_MODE_CHOICES: { value: DeviceMode; label: string; title: string }[] = [
	{ value: 'iem', label: 'In-ear', title: 'In-ear monitors (IEMs) and earbuds, with the measurement database' },
	{ value: 'headphones', label: 'Headphones', title: 'Over-ear and on-ear headphones, with the measurement database' },
	{ value: 'speakers', label: 'Speakers', title: 'Speakers in a room, from your own mic measurements, with room targets' },
];

export const DEVICE_KINDS: Record<DeviceMode, DeviceKind> = { iem: 'iem', headphones: 'over_ear', speakers: 'speaker' };
const DEFAULT_MODE: DeviceMode = 'headphones';

class DeviceModeChoice {
	current = $state<DeviceMode>(DEFAULT_MODE);

	/** The kind of curve this mode shows. */
	get deviceKind(): DeviceKind {
		return DEVICE_KINDS[this.current];
	}

	/** The kind of headphone the database is searched for. Null for speakers. */
	get headphoneKind(): HeadphoneKind | null {
		return isHeadphoneKind(this.deviceKind) ? this.deviceKind : null;
	}

	/** Speakers draw every curve as it came, with no DF taken off and no ears. */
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
