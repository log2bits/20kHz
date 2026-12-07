// The project as a graph of nodes: each curve's chain from its source through the steps the
// library runs on it, into the graph, and the auto EQ with what it exports. Nothing here keeps
// state of its own. Compare, EQ and Nodes all show the same library.
import { parse, references } from '../../lib/expression';
import { CUSTOM_COMPENSATION, NO_COMPENSATION, type Library, type LibraryItem } from '../../lib/library.svelte';
import { hasAdjustments } from '../../lib/targetAdjust';
import type { NamedCurve } from '../../lib/types';
import { smoothingLabel } from '../smoothingLabel';

export type StepKind = 'df' | 'adjust' | 'smooth' | 'level';
export type NodeKind = 'measurement' | 'target' | 'bounds' | 'expression' | StepKind | 'graph' | 'autoEq' | 'export' | 'systemOutput';

export interface InputPort {
	label: string;
	color?: string;
}

export interface ProjectNode {
	id: string;
	kind: NodeKind;
	/** The library item whose chain it's in. */
	itemId: string | null;
	name: string;
	detail: string;
	/** Its slot in the tidy layout. */
	column: number;
	row: number;
	/** Named ports for a node with several inputs. A step has one unnamed input. */
	inputs: InputPort[];
	hasOutput: boolean;
	/** Needs the desktop app, so it's drawn but greyed out. */
	desktopOnly: boolean;
	color?: string;
	problem?: string;
}

export interface Wire {
	from: string;
	to: string;
	port: number;
	desktopOnly: boolean;
}

export interface ProjectGraph {
	nodes: ProjectNode[];
	wires: Wire[];
	/** Rows the curve chains take. The EQ's nodes start at this row. */
	rows: number;
}

/** What the graph needs to know beyond the library. */
export interface GraphContext {
	library: Library;
	compensations: NamedCurve[];
	isTarget: (item: LibraryItem) => boolean;
	/** Adjust steps added from the palette, kept while they're still all zero. */
	addedAdjusts: ReadonlySet<string>;
	/** Show the auto EQ even before it has anything to EQ. */
	showEq: boolean;
	eq: { filters: number | null; errorAfter: number | null; software: string | null };
}

export const STEP_ORDER: StepKind[] = ['df', 'adjust', 'smooth', 'level'];
export const GRAPH_NODE_ID = 'graph';
export const AUTO_EQ_NODE_ID = 'auto-eq';
export const EXPORT_NODE_ID = 'export';
export const SYSTEM_OUTPUT_NODE_ID = 'system-output';
const LEVEL_BAND = '200 Hz to 2 kHz';

export function nodeId(itemId: string, kind: NodeKind): string {
	return `${itemId}:${kind}`;
}

function sourceKind(item: LibraryItem, context: GraphContext): NodeKind {
	if (item.kind === 'bounds') return 'bounds';
	if (item.kind === 'expression') return 'expression';
	return context.isTarget(item) ? 'target' : 'measurement';
}

function sourceDetail(item: LibraryItem): string {
	if (item.kind === 'expression') return item.expression;
	if (item.average) return `${item.average.measurements} measurements, each DF off`;
	const meta = (item.kind === 'curve' ? item.source : item.upper).curve.meta;
	return [meta.measurer || meta.source, meta.rig === 'other' ? '' : meta.rig].filter(Boolean).join(', ');
}

function dfName(item: LibraryItem, compensations: NamedCurve[]): string {
	if (item.df === CUSTOM_COMPENSATION) return item.customDf?.curve.meta.name ?? 'Your own DF';
	return compensations.find((compensation) => compensation.id === item.df)?.name ?? item.df;
}

/** The steps the library runs on an item, in its order, with what each one shows. */
function stepsOf(item: LibraryItem, context: GraphContext): { kind: StepKind; name: string; detail: string }[] {
	const { library } = context;
	const steps: { kind: StepKind; name: string; detail: string }[] = [];
	if (item.kind !== 'expression' && item.df !== NO_COMPENSATION) {
		steps.push({ kind: 'df', name: dfName(item, context.compensations), detail: library.isConverted(item) ? 'then read as 5128' : 'as measured' });
	}
	if (hasAdjustments(item.adjust) || context.addedAdjusts.has(item.id)) {
		const { bass, tilt, treble, ear } = item.adjust;
		const parts = [bass && `bass ${bass}`, tilt && `tilt ${tilt}`, treble && `treble ${treble}`, ear && `ear ${ear}`].filter(Boolean);
		steps.push({ kind: 'adjust', name: parts.length ? parts.join(', ') : 'Nothing yet', detail: 'dB, on top' });
	}
	if (item.smoothing !== 0) steps.push({ kind: 'smooth', name: smoothingLabel(item.smoothing), detail: 'smoothing' });
	if (item.leveled) steps.push({ kind: 'level', name: '0 dB', detail: LEVEL_BAND });
	return steps;
}

/** The tags an expression reads, or none while it doesn't parse. */
function readsTags(item: LibraryItem, tags: number[]): number[] {
	if (item.kind !== 'expression') return [];
	try {
		return references(parse(item.expression), tags);
	} catch {
		return [];
	}
}

export function projectGraph(context: GraphContext): ProjectGraph {
	const { library } = context;
	const items = library.items;
	const tags = items.map((item) => item.tag);
	const byTag = new Map(items.map((item) => [item.tag, item]));
	const nodes: ProjectNode[] = [];
	const wires: Wire[] = [];
	/** The last node of each item's chain, which feeds whatever reads the item. */
	const chainEnd = new Map<string, { id: string; column: number }>();
	const inProgress = new Set<string>();

	const build = (item: LibraryItem): { id: string; column: number } => {
		const done = chainEnd.get(item.id);
		if (done) return done;
		// An expression that reads itself, which the library reports, starts at the left.
		if (inProgress.has(item.id)) return { id: '', column: -1 };
		inProgress.add(item.id);
		const read = readsTags(item, tags).flatMap((tag) => {
			const operand = byTag.get(tag);
			return operand ? [{ tag, operand }] : [];
		});
		const operandEnds = read.map(({ operand }) => build(operand));
		const startColumn = Math.max(0, ...operandEnds.map((end) => end.column + 1));
		const color = library.colorOf(item);
		const kind = sourceKind(item, context);
		const sourceId = nodeId(item.id, kind);
		nodes.push({
			id: sourceId,
			kind,
			itemId: item.id,
			name: item.name,
			detail: sourceDetail(item),
			column: startColumn,
			row: 0,
			inputs: read.map(({ tag, operand }) => ({ label: `c${tag}`, color: library.colorOf(operand) })),
			hasOutput: true,
			desktopOnly: false,
			color,
			problem: library.drawn.get(item.id)?.error,
		});
		operandEnds.forEach((end, port) => {
			if (end.id) wires.push({ from: end.id, to: sourceId, port, desktopOnly: false });
		});
		let end = { id: sourceId, column: startColumn };
		for (const step of stepsOf(item, context)) {
			const id = nodeId(item.id, step.kind);
			const column = end.column + 1;
			nodes.push({ id, kind: step.kind, itemId: item.id, name: step.name, detail: step.detail, column, row: 0, inputs: [], hasOutput: true, desktopOnly: false });
			wires.push({ from: end.id, to: id, port: 0, desktopOnly: false });
			end = { id, column };
		}
		inProgress.delete(item.id);
		chainEnd.set(item.id, end);
		return end;
	};

	items.forEach(build);
	// Each chain gets a row, in the order the chains were made, so an expression sits under
	// what it reads.
	const rowOf = new Map<string, number>();
	for (const node of nodes) if (node.itemId && !rowOf.has(node.itemId)) rowOf.set(node.itemId, rowOf.size);
	for (const node of nodes) if (node.itemId) node.row = rowOf.get(node.itemId)!;
	const chainRows = rowOf.size;

	const graphColumn = Math.max(0, ...[...chainEnd.values()].map((end) => end.column + 1));
	const graphInputs = items.map((item) => ({ label: library.shownAs(item) === 'hidden' ? `${item.name} (hidden)` : item.name, color: library.colorOf(item) }));
	nodes.push({ id: GRAPH_NODE_ID, kind: 'graph', itemId: null, name: `${items.filter((item) => library.shownAs(item) !== 'hidden').length} curves shown`, detail: '', column: graphColumn, row: 0, inputs: graphInputs, hasOutput: false, desktopOnly: false });
	items.forEach((item, port) => wires.push({ from: chainEnd.get(item.id)!.id, to: GRAPH_NODE_ID, port, desktopOnly: false }));

	const rows = Math.max(chainRows, 1);
	const { measurementId, targetId } = library.eq;
	if (!context.showEq && !measurementId && !targetId) return { nodes, wires, rows };

	const { filters, errorAfter, software } = context.eq;
	nodes.push({
		id: AUTO_EQ_NODE_ID,
		kind: 'autoEq',
		itemId: null,
		name: filters === null ? 'Not solved yet' : `${filters} filters`,
		detail: errorAfter === null ? 'needs a curve and a target' : `${errorAfter.toFixed(2)} dB off target`,
		column: graphColumn,
		row: rows,
		inputs: [{ label: 'EQ this' }, { label: 'Toward' }],
		hasOutput: true,
		desktopOnly: false,
	});
	[measurementId, targetId].forEach((id, port) => {
		const end = id ? chainEnd.get(id) : undefined;
		if (end) wires.push({ from: end.id, to: AUTO_EQ_NODE_ID, port, desktopOnly: false });
	});
	nodes.push({ id: EXPORT_NODE_ID, kind: 'export', itemId: null, name: software ?? 'Pick EQ software', detail: 'preset file', column: graphColumn + 1, row: rows, inputs: [], hasOutput: false, desktopOnly: false });
	nodes.push({ id: SYSTEM_OUTPUT_NODE_ID, kind: 'systemOutput', itemId: null, name: 'Desktop app, later', detail: 'plays with the EQ on', column: graphColumn + 1, row: rows + 1, inputs: [], hasOutput: false, desktopOnly: true });
	wires.push({ from: AUTO_EQ_NODE_ID, to: EXPORT_NODE_ID, port: 0, desktopOnly: false });
	wires.push({ from: AUTO_EQ_NODE_ID, to: SYSTEM_OUTPUT_NODE_ID, port: 0, desktopOnly: true });
	return { nodes, wires, rows };
}
