// The buttons floating over the top right of a workspace's graph: the kind of product, your gear
// and the workspace's own controls. The frame stays put while workspaces switch inside it, so
// each workspace hands its controls up while it's shown, and the graph keeps its key and note
// below the buttons.

import { getContext, setContext, type Snippet } from 'svelte';

const KEY = Symbol('frame controls');

export class FrameControls {
	current = $state.raw<Snippet | null>(null);
	/** How far down the page the floating buttons reach, so the graph's top right corner starts under them. */
	reach = $state(0);
	/** How far in from the window's right edge they reach. */
	span = $state(0);
}

/** Called by the frame, for the workspaces inside it. */
export function provideFrameControls(): FrameControls {
	return setContext(KEY, new FrameControls());
}

/** The frame's floating buttons, or none outside a frame. */
export function useFrameControls(): FrameControls | undefined {
	return getContext<FrameControls | undefined>(KEY);
}

/** Shows `controls` with the frame's floating buttons while the calling component is on screen.
 *  Outside a frame it does nothing. */
export function showInFrame(controls: Snippet): void {
	const frame = useFrameControls();
	if (!frame) return;
	$effect(() => {
		frame.current = controls;
		return () => {
			if (frame.current === controls) frame.current = null;
		};
	});
}
