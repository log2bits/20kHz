// The app's mode, picked in the header on every screen. It's what the graphs draw their curves
// against, which also picks which curves they show and what the EQ can aim at.
// Preference takes each curve's DF off and draws it against the middle of its own kind's
// preference bounds, so headphones and in-ears sit side by side, each around 0 dB, and the EQ can
// aim one kind at the other. Headphone and IEM take the DF off and draw against flat, and show
// only that kind, since a DF only means something for its own kind. Raw leaves every DF on, so
// each curve reads the way its rig measured it, and shows every kind, speakers too, but no
// preference bounds. Speakers only have Raw. The scores always work from the compensated curves.

import { deviceMode } from './deviceMode.svelte';
import type { DeviceKind, HeadphoneKind } from './types';

export type GraphScale = 'preference' | HeadphoneKind | 'raw';

export const GRAPH_SCALE_CHOICES: { value: GraphScale; label: string; hint: string }[] = [
	{ value: 'preference', label: 'Preference', hint: 'Headphones and in-ears together, each against the middle of what most listeners like for its kind. The EQ can make one sound like the other' },
	{ value: 'over_ear', label: 'Headphone', hint: 'Only headphones, with their DF off, against flat' },
	{ value: 'iem', label: 'In-ear', hint: 'Only in-ears, with their DF off, against flat' },
	{ value: 'raw', label: 'Raw', hint: 'Everything as its rig measured it, with no DF taken off. Speakers too' },
];

class GraphScaleChoice {
	current = $state<GraphScale>('preference');

	/** Whether curves are drawn with their DF left on. Speakers always are. */
	get measured(): boolean {
		return this.current === 'raw';
	}

	/** Whether curves are drawn against their kind's preference middle. */
	get versusPreference(): boolean {
		return this.current === 'preference' && deviceMode.headphoneKind !== null;
	}

	/** The one kind shown, against its DF, or null when every kind is. */
	get dfKind(): HeadphoneKind | null {
		return this.current === 'over_ear' || this.current === 'iem' ? this.current : null;
	}

	/** Whether the Library graph shows curves of this kind. An expression mixes others, so it
	 *  goes anywhere. Speakers have no DF or preference, so only raw shows them. */
	shows(kind: DeviceKind | null): boolean {
		if (kind === null) return true;
		if (this.current === 'raw') return true;
		if (this.current === 'preference') return kind !== 'speaker';
		return kind === this.current;
	}

	set(scale: GraphScale): void {
		this.current = scale;
	}
}

export const graphScale = new GraphScaleChoice();
