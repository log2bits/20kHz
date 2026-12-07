// The "Add node" list. A step goes on the picked curve's chain. Sources come from Compare's
// search or a file, and the math nodes are expressions on the curves.
import { deviceMode } from '../../lib/deviceMode.svelte';
import { isLine, type Library, type LibraryItem } from '../../lib/library.svelte';
import type { Sources } from '../../lib/sources.svelte';
import type { NamedCurve } from '../../lib/types';
import { addAverage, addDifference, addExpression, addStep, averageable, likeliestDf } from './nodeActions';
import { AUTO_EQ_NODE_ID, EXPORT_NODE_ID, nodeId, type NodeKind, type StepKind } from './projectGraph';
import type { NodeGroup } from './nodeKinds';

export interface PaletteEntry {
	label: string;
	title: string;
	disabled: boolean;
	run: () => void;
}

export interface PaletteGroup {
	group: NodeGroup;
	label: string;
	entries: PaletteEntry[];
}

export interface PaletteContext {
	library: Library;
	sources: Sources;
	compensations: NamedCurve[];
	/** The curve whose chain the picked node is in. */
	item: LibraryItem | undefined;
	pick: (nodeId: string) => void;
	openCompare: () => void;
	pickFile: () => void;
	addAdjust: (itemId: string) => void;
	showEq: () => void;
}

const PICK_A_CURVE = 'Pick a node in a curve first';
const DESKTOP_ONLY = 'Needs the desktop app, which comes later';

export function paletteGroups(context: PaletteContext): PaletteGroup[] {
	const { library, item } = context;
	const raw = deviceMode.current === 'raw';

	const step = (label: string, kind: StepKind, help: string, allowed = true): PaletteEntry => ({
		label,
		title: !item ? PICK_A_CURVE : allowed ? help : `Not for ${item.name}`,
		disabled: !item || !allowed,
		run: () => {
			if (!item) return;
			if (kind === 'adjust') context.addAdjust(item.id);
			if (addStep(library, item, kind, kind === 'df' ? likeliestDf(item, context.sources, context.compensations) : null)) context.pick(nodeId(item.id, kind));
		},
	});
	const addThen = (added: LibraryItem | null) => {
		if (added) context.pick(nodeId(added.id, 'expression' satisfies NodeKind));
	};
	// An average already had each measurement's own DF taken off.
	const curveCanDf = item !== undefined && item.kind !== 'expression' && !item.average && !raw;
	const canRead5128 = curveCanDf && library.conversionOf(item) !== null;

	return [
		{
			group: 'source',
			label: 'Sources',
			entries: [
				{ label: 'Database measurement', title: "Opens Compare's search, where anything you add shows up here too", disabled: false, run: context.openCompare },
				{ label: 'File', title: 'A measurement or target from a file', disabled: false, run: context.pickFile },
				{ label: 'Target', title: "Opens Compare's search, where targets are listed with the rest", disabled: false, run: context.openCompare },
			],
		},
		{
			group: 'shape',
			label: 'Shape',
			entries: [
				step('DF off', 'df', "Takes off the DF the guesser likes best for this curve. Change it in the node's settings.", curveCanDf),
				{
					label: 'Read as 5128',
					title: !item ? PICK_A_CURVE : canRead5128 ? 'Reads the curve as a B&K 5128 would, after its DF' : 'Needs a DF off step with a 5128 conversion',
					disabled: !canRead5128,
					run: () => {
						if (!item) return;
						library.change(item.id, { convert: true });
						context.pick(nodeId(item.id, 'df'));
					},
				},
				step('Smooth', 'smooth', 'Smooths the curve, 1/24 octave to start'),
				step('Level', 'level', 'Lines the curve up at 0 dB from 200 Hz to 2 kHz'),
				step('Adjust', 'adjust', 'Bass, tilt, treble and ear gain on top'),
				{
					label: 'Average',
					title: averageable(library).length < 2 ? 'Needs two curves or more' : 'Averages every measured curve',
					disabled: averageable(library).length < 2,
					run: () => addThen(addAverage(library)),
				},
			],
		},
		{
			group: 'math',
			label: 'Math',
			entries: [
				{ label: 'Subtract', title: !item ? PICK_A_CURVE : "The picked curve minus the EQ's target, or another curve", disabled: !isLine(item) || library.items.length < 2, run: () => isLine(item) && addThen(addDifference(library, item)) },
				{ label: 'Expression', title: 'Math on the curves, like avg(c1..c3)', disabled: false, run: () => addThen(addExpression(library, item)) },
			],
		},
		{
			group: 'out',
			label: 'EQ and out',
			entries: [
				{
					label: 'Auto EQ',
					title: item ? `EQs ${item.name}` : 'Fits filters so one curve lands on another',
					disabled: false,
					run: () => {
						context.showEq();
						if (item && item.kind !== 'bounds' && !library.eq.measurementId) library.setEq({ measurementId: item.id });
						context.pick(AUTO_EQ_NODE_ID);
					},
				},
				{
					label: 'Export',
					title: 'The EQ as a preset file',
					disabled: false,
					run: () => {
						context.showEq();
						context.pick(EXPORT_NODE_ID);
					},
				},
				{ label: 'System output (desktop)', title: DESKTOP_ONLY, disabled: true, run: () => {} },
				{ label: 'HRTF (desktop)', title: DESKTOP_ONLY, disabled: true, run: () => {} },
			],
		},
	];
}
