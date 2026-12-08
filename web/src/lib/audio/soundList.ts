// Everything the player can play, as the picker lists it: inputs, music, test sounds and the
// user's own files. Inputs need the desktop app, so the browser lists them as coming.

import { SAMPLES } from './samples.ts';
import { trackUrl } from './tracks.ts';
import type { Player, Source } from './player.svelte.ts';

export type SoundGroup = 'inputs' | 'music' | 'test' | 'files';

export const GROUP_NAMES: Record<SoundGroup, string> = { inputs: 'Inputs', music: 'Music', test: 'Test sounds', files: 'Your files' };

export interface Sound {
	key: string;
	group: SoundGroup;
	/** Null for an input the browser can't play. */
	source: Source | null;
	title: string;
	subtitle: string;
	/** The cover's small version's address, for a track. */
	cover: string | null;
	icon: 'monitor' | 'microphone' | 'music' | 'wave' | 'file';
	seconds: number | null;
	/** Why it can't play here, or null when it can. */
	unavailable: string | null;
}

const DESKTOP_ONLY = 'Desktop app';
const SAMPLE_ICONS = { demo: 'music', pink: 'wave', sweep: 'wave', tone: 'wave' } as const;

export function keyOf(source: Source): string {
	return source.kind === 'file' ? `file:${source.name}` : `${source.kind}:${source.id}`;
}

export function soundsOf(player: Player): Sound[] {
	const inputs: Sound[] = [
		{ key: 'input:system', group: 'inputs', source: null, title: 'System sound', subtitle: 'Every app, live', cover: null, icon: 'monitor', seconds: null, unavailable: DESKTOP_ONLY },
		{ key: 'input:microphone', group: 'inputs', source: null, title: 'Microphone', subtitle: 'For measuring, live', cover: null, icon: 'microphone', seconds: null, unavailable: DESKTOP_ONLY },
	];
	const music = player.tracks.map((track): Sound => ({
		key: `track:${track.id}`,
		group: 'music',
		source: { kind: 'track', id: track.id },
		title: track.title,
		subtitle: track.artist,
		cover: track.thumb ? trackUrl(track.thumb) : track.cover ? trackUrl(track.cover) : null,
		icon: 'music',
		seconds: track.seconds,
		unavailable: null,
	}));
	const tests = SAMPLES.map((sample): Sound => ({
		key: `sample:${sample.id}`,
		group: 'test',
		source: { kind: 'sample', id: sample.id },
		title: sample.name,
		subtitle: sample.title,
		cover: null,
		icon: SAMPLE_ICONS[sample.id],
		seconds: null,
		unavailable: null,
	}));
	const files = player.files.map((file): Sound => ({
		key: `file:${file.name}`,
		group: 'files',
		source: { kind: 'file', name: file.name },
		title: file.name,
		subtitle: 'From this computer',
		cover: null,
		icon: 'file',
		seconds: file.buffer.duration,
		unavailable: null,
	}));
	return [...inputs, ...music, ...tests, ...files];
}

/** The playable sound `steps` away from the one playing, in its own group, wrapping around. */
export function stepped(sounds: Sound[], playing: Source, steps: number): Source | null {
	const key = keyOf(playing);
	const current = sounds.find((sound) => sound.key === key);
	if (!current) return null;
	const neighbors = sounds.filter((sound) => sound.group === current.group && sound.source);
	const index = neighbors.indexOf(current);
	return neighbors[(index + steps + neighbors.length) % neighbors.length]?.source ?? null;
}
