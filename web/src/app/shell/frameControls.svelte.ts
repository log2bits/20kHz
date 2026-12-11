// The controls a workspace puts on the right of the frame's header. The frame stays put while
// workspaces switch inside it, so each workspace hands its controls up while it's shown.

import { getContext, setContext, type Snippet } from 'svelte';

const KEY = Symbol('frame controls');

export class FrameControls {
	current = $state.raw<Snippet | null>(null);
}

/** Called by the frame, for the workspaces inside it. */
export function provideFrameControls(): FrameControls {
	return setContext(KEY, new FrameControls());
}

/** Shows `controls` in the frame's header while the calling component is on screen. Outside a
 *  frame it does nothing. */
export function showInFrame(controls: Snippet): void {
	const frame = getContext<FrameControls | undefined>(KEY);
	if (!frame) return;
	$effect(() => {
		frame.current = controls;
		return () => {
			if (frame.current === controls) frame.current = null;
		};
	});
}
