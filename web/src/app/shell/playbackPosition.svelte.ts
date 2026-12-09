// Where the playing sound is, for a scrubber: read every frame while it plays, and again when
// it's paused and something seeks. Call it while a component sets up.

import type { Player } from '../../lib/audio/player.svelte';

/** How far the 5 second skip buttons and keys jump. */
export const SKIP_SECONDS = 5;

export function playbackPosition(player: Player): { readonly now: number; readonly length: number | null } {
	let now = $state(0);
	let length = $state<number | null>(null);
	$effect(() => {
		void player.source;
		const tick = () => {
			now = player.elapsed();
			length = player.length();
		};
		tick();
		if (!player.playing) return;
		let frame = requestAnimationFrame(function draw() {
			tick();
			frame = requestAnimationFrame(draw);
		});
		return () => cancelAnimationFrame(frame);
	});
	return {
		get now() {
			return now;
		},
		get length() {
			return length;
		},
	};
}
