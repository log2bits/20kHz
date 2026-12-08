// How each kind of node is named, which palette group it's in, and what it does, for the
// cards, the palette and the inspector.
import type { NodeKind } from './projectGraph';

export type NodeGroup = 'source' | 'shape' | 'math' | 'out';

export const NODE_GROUP_COLORS: Record<NodeGroup, string> = {
	source: 'var(--node-source)',
	shape: 'var(--node-shape)',
	math: 'var(--node-math)',
	out: 'var(--node-out)',
};

export const NODE_KINDS: Record<NodeKind, { label: string; group: NodeGroup; help: string }> = {
	measurement: { label: 'Source', group: 'source', help: 'A measurement, from the database or a file, as it was published.' },
	target: { label: 'Target', group: 'source', help: 'A target curve to compare against or EQ toward.' },
	bounds: { label: 'Bounds', group: 'source', help: 'An upper and lower bound, drawn as one band.' },
	expression: { label: 'Expression', group: 'math', help: 'Math on other curves as they come out of their chains, like avg(c1..c3) or c2 - c1.' },
	df: { label: 'DF off', group: 'shape', help: "Takes the rig's diffuse field off, so curves from different rigs line up. It can also read the result as a B&K 5128 would." },
	adjust: { label: 'Adjust', group: 'shape', help: "Bass, tilt, treble and ear gain on top, the same filters as squig.link's target adjustments." },
	smooth: { label: 'Smooth', group: 'shape', help: 'Smooths the curve over a fraction of an octave, so narrow peaks from the rig matter less.' },
	level: { label: 'Level', group: 'shape', help: 'Shifts the curve so pink noise through it sounds as loud as through the others.' },
	graph: { label: 'Graph', group: 'out', help: "Every curve's chain ends here, on the graph in the Library." },
	autoEq: { label: 'Auto EQ', group: 'out', help: 'Fits filters so one curve lands on another, within what the EQ software allows.' },
	export: { label: 'Export', group: 'out', help: 'The EQ as a preset for the software it was made for.' },
	player: { label: 'Player', group: 'source', help: 'The player along the bottom: built-in sounds or your own files. It works right here in the browser.' },
	virtualDevice: { label: 'Virtual device', group: 'source', help: 'A sound device other apps can play into, like one for media and one for games. Needs the desktop app.' },
	app: { label: 'App', group: 'source', help: "One app's sound on its own. Needs the desktop app." },
	mic: { label: 'Microphone', group: 'source', help: 'A microphone or line input. Needs the desktop app.' },
	speakersInFront: { label: 'Speakers in front', group: 'shape', help: 'Makes headphones sound like speakers in front of you, with an HRTF. Needs the desktop app.' },
	eq: { label: 'EQ', group: 'shape', help: 'Plays a preset. Open it to see the curve work behind it: the measurement, its target and Auto EQ.' },
	gain: { label: 'Gain', group: 'shape', help: 'Turns the sound up or down.' },
	mix: { label: 'Mix', group: 'math', help: 'Adds several sounds into one. Needs the desktop app to have more than the player to mix.' },
	output: { label: 'Output', group: 'out', help: 'Where the sound plays. In the browser that is the output picked with the speaker button in the player dock.' },
	libraryGroup: { label: 'Library', group: 'source', help: "The Library's curves and the steps each goes through on its way to the graph. Open it to change them." },
};
