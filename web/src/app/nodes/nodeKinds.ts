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
	level: { label: 'Level', group: 'shape', help: 'Shifts the curve so it averages 0 dB from 200 Hz to 2 kHz, to line up with the others.' },
	graph: { label: 'Graph', group: 'out', help: "Every curve's chain ends here, on the graph in Compare." },
	autoEq: { label: 'Auto EQ', group: 'out', help: 'Fits filters so one curve lands on another, within what the EQ software allows.' },
	export: { label: 'Export', group: 'out', help: 'The EQ as a preset for the software it was made for.' },
	systemOutput: { label: 'System output', group: 'out', help: 'Plays everything on this computer with the EQ on. That needs the desktop app, which comes later.' },
};
