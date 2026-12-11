// How the Library graph draws its curves. "vs preference" takes each curve's DF off and draws
// it against the middle of its kind's preference bounds, so the bounds lie flat around 0 dB.
// "vs neutral" takes the DF off and draws against flat, the 5128 DF. "As measured" leaves the
// DF on, so each curve reads the way its rig measured it. It only changes the drawing: the EQ
// and the scores always work from the compensated curves. Speakers have no DF to take off, so
// they always draw as measured.

import { deviceMode } from './deviceMode.svelte';

export type GraphScale = 'preference' | 'neutral' | 'measured';

export const GRAPH_SCALE_CHOICES: { value: GraphScale; label: string; hint: string }[] = [
	{ value: 'preference', label: 'vs preference', hint: 'Each curve with its DF off, against the middle of what most listeners like' },
	{ value: 'neutral', label: 'vs neutral', hint: 'Each curve with its DF off, against flat, which is the 5128 DF' },
	{ value: 'measured', label: 'As measured', hint: 'Each curve as its rig measured it, with no DF taken off' },
];

class GraphScaleChoice {
	current = $state<GraphScale>('preference');

	/** Whether the mode shown has a preference to draw against, so the choice means anything. */
	get offered(): boolean {
		return deviceMode.headphoneKind !== null;
	}

	/** Whether curves are drawn with their DF left on. */
	get measured(): boolean {
		return this.offered && this.current === 'measured';
	}

	/** Whether curves are drawn against the preference middle. */
	get versusPreference(): boolean {
		return this.offered && this.current === 'preference';
	}

	set(scale: GraphScale): void {
		this.current = scale;
	}
}

export const graphScale = new GraphScaleChoice();
