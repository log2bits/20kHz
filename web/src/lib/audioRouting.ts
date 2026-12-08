// The audio graph as data: what kinds of node there are, the templates that build a whole
// setup at once, and the path the browser's player takes through it. Kept free of Svelte so
// it can be tested on its own.

export type AudioNodeKind = 'player' | 'virtualDevice' | 'app' | 'mic' | 'speakersInFront' | 'eq' | 'gain' | 'mix' | 'output';

export interface AudioNodeData {
	id: string;
	kind: AudioNodeKind;
	name: string;
	/** For an EQ node: the preset it plays, or null to follow the one picked on the EQ screen. */
	presetId?: string | null;
	/** For a gain node. */
	gainDb?: number;
}

/** Sound goes from `from` into `to`. */
export interface AudioWire {
	from: string;
	to: string;
}

export interface AudioSetup {
	nodes: AudioNodeData[];
	wires: AudioWire[];
}

/** Kinds the browser can't run: system audio, other apps and HRTF all need the desktop app. */
export const DESKTOP_ONLY_KINDS: ReadonlySet<AudioNodeKind> = new Set(['virtualDevice', 'app', 'mic', 'speakersInFront']);
/** Kinds that only make sound, so nothing wires into them. */
export const INPUT_KINDS: ReadonlySet<AudioNodeKind> = new Set(['player', 'virtualDevice', 'app', 'mic']);

export type TemplateId = 'browser' | 'everything' | 'mediaAndGames' | 'speakers';

export const TEMPLATES: { id: TemplateId; name: string; title: string }[] = [
	{ id: 'browser', name: 'Player through EQ', title: 'The player here, through the EQ picked on the EQ screen, to this computer' },
	{ id: 'everything', name: 'Everything through EQ', title: 'All of this computer\'s sound through one EQ' },
	{ id: 'mediaAndGames', name: 'Media and games', title: 'Media through speakers in front of you, games as they are, mixed, then EQ\'d' },
	{ id: 'speakers', name: 'Speakers', title: 'All of this computer\'s sound through a room EQ to your speakers' },
];

/** A whole setup, laid out left to right. Ids are made by `newId`. Each keeps the player as an
 *  input too, so the browser has something to play through it. */
export function templateSetup(template: TemplateId, newId: () => string): AudioSetup {
	const node = (kind: AudioNodeKind, name: string, extra: Partial<AudioNodeData> = {}): AudioNodeData => ({ id: newId(), kind, name, ...extra });
	const chain = (...nodes: AudioNodeData[]): AudioWire[] => nodes.slice(1).map((to, index) => ({ from: nodes[index].id, to: to.id }));
	switch (template) {
		case 'browser': {
			const nodes = [node('player', 'Player'), node('eq', 'EQ', { presetId: null }), node('output', 'Output')];
			return { nodes, wires: chain(...nodes) };
		}
		case 'everything':
		case 'speakers': {
			const system = node('virtualDevice', 'System sound');
			const player = node('player', 'Player');
			const eq = node('eq', template === 'speakers' ? 'Room EQ' : 'EQ', { presetId: null });
			const output = node('output', template === 'speakers' ? 'Speakers' : 'Output');
			return { nodes: [system, player, eq, output], wires: [...chain(system, eq, output), { from: player.id, to: eq.id }] };
		}
		case 'mediaAndGames': {
			const media = node('virtualDevice', 'Media');
			const front = node('speakersInFront', 'Speakers in front');
			const games = node('virtualDevice', 'Games');
			const player = node('player', 'Player');
			const mix = node('mix', 'Mix');
			const eq = node('eq', 'EQ', { presetId: null });
			const output = node('output', 'Output');
			return {
				nodes: [media, front, games, player, mix, eq, output],
				wires: [...chain(media, front, mix), { from: games.id, to: mix.id }, { from: player.id, to: mix.id }, ...chain(mix, eq, output)],
			};
		}
	}
}

/** What the player goes through on its way out, in order. */
export interface PlayerPath {
	/** Every EQ node on the way, by preset, null for the one picked on the EQ screen. */
	eqs: (string | null)[];
	gainDb: number;
	/** False when the player isn't wired to an output, so it should stay silent. */
	reachesOutput: boolean;
}

const SILENT: PlayerPath = { eqs: [], gainDb: 0, reachesOutput: false };

/** Follows the wires from the player to the first output it reaches. A branch splits the sound
 *  in the desktop app; the browser has one output, so it takes the first branch that gets
 *  there. With no player node, the player goes straight out, as if the graph were empty. */
export function playerPath({ nodes, wires }: AudioSetup): PlayerPath {
	const player = nodes.find((node) => node.kind === 'player');
	if (!player) return { eqs: [null], gainDb: 0, reachesOutput: true };
	const byId = new Map(nodes.map((node) => [node.id, node]));
	const walk = (id: string, seen: Set<string>): PlayerPath | null => {
		const node = byId.get(id);
		if (!node || seen.has(id)) return null;
		if (node.kind === 'output') return { eqs: [], gainDb: 0, reachesOutput: true };
		const next = new Set(seen).add(id);
		for (const wire of wires.filter((each) => each.from === id)) {
			const rest = walk(wire.to, next);
			if (!rest) continue;
			if (node.kind === 'eq') return { ...rest, eqs: [node.presetId ?? null, ...rest.eqs] };
			if (node.kind === 'gain') return { ...rest, gainDb: rest.gainDb + (node.gainDb ?? 0) };
			return rest;
		}
		return null;
	};
	return walk(player.id, new Set()) ?? SILENT;
}

/** Each node's column, counted from the inputs, so wires run left to right. */
export function columnsOf({ nodes, wires }: AudioSetup): Map<string, number> {
	const columns = new Map<string, number>();
	const depth = (id: string, seen: Set<string>): number => {
		const known = columns.get(id);
		if (known !== undefined) return known;
		if (seen.has(id)) return 0;
		const next = new Set(seen).add(id);
		const column = Math.max(0, ...wires.filter((wire) => wire.to === id).map((wire) => depth(wire.from, next) + 1));
		columns.set(id, column);
		return column;
	};
	nodes.forEach((node) => depth(node.id, new Set()));
	return columns;
}
