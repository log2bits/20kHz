// Where each node sits in the tidy layout, how big it is, and where its ports are, in canvas
// pixels before zoom. A node dragged somewhere else keeps that spot until Tidy.
import type { ProjectGraph, ProjectNode } from './projectGraph';

export const NODE_WIDTH = 168;
/** Three lines of text, a gap of padding over and under them. */
const NODE_HEIGHT = 68;
const COLUMN_GAP = 44;
const ROW_GAP = 26;
const CANVAS_PADDING = 36;
/** Room for the kind and name at the top of a node with named ports. */
const PORTS_TOP = 48;
const PORT_PITCH = 24;
const PORTS_BOTTOM = 8;
/** A short wire still bows out this far, so it leaves and enters its ports sideways. */
const MIN_BOW = 40;

export interface Point {
	x: number;
	y: number;
}

export interface Placed {
	node: ProjectNode;
	x: number;
	y: number;
	height: number;
}

function nodeHeight(node: ProjectNode): number {
	if (node.inputs.length <= 1) return NODE_HEIGHT;
	return PORTS_TOP + node.inputs.length * PORT_PITCH + PORTS_BOTTOM;
}

/** An input's height on its node. A lone input sits halfway down, like the output. */
export function inputY(node: ProjectNode, port: number): number {
	if (node.inputs.length <= 1) return NODE_HEIGHT / 2;
	return PORTS_TOP + (port + 0.5) * PORT_PITCH;
}

export function outputY(node: ProjectNode): number {
	return node.inputs.length <= 1 ? NODE_HEIGHT / 2 : PORTS_TOP / 2;
}

const ROW_PITCH = NODE_HEIGHT + ROW_GAP;
const COLUMN_PITCH = NODE_WIDTH + COLUMN_GAP;

/** Places every node: the tidy spot, unless it was moved. */
export function placeNodes(graph: ProjectGraph, moved: ReadonlyMap<string, Point>): Placed[] {
	// The EQ's row starts under the chains and under the graph node, which grows with each curve.
	const chainsBottom = graph.nodes.filter((node) => node.row < graph.rows).reduce((bottom, node) => Math.max(bottom, node.row * ROW_PITCH + nodeHeight(node)), 0);
	const eqTop = chainsBottom + ROW_GAP * 2;
	return graph.nodes.map((node) => {
		const tidyY = node.row < graph.rows ? node.row * ROW_PITCH : eqTop + (node.row - graph.rows) * ROW_PITCH;
		const tidy = { x: CANVAS_PADDING + node.column * COLUMN_PITCH, y: CANVAS_PADDING + tidyY };
		const spot = moved.get(node.id) ?? tidy;
		return { node, x: spot.x, y: spot.y, height: nodeHeight(node) };
	});
}

/** The canvas size that holds every node with padding round it. */
export function extentOf(placed: Placed[]): { width: number; height: number } {
	const width = placed.reduce((right, each) => Math.max(right, each.x + NODE_WIDTH), 0) + CANVAS_PADDING;
	const height = placed.reduce((bottom, each) => Math.max(bottom, each.y + each.height), 0) + CANVAS_PADDING;
	return { width, height };
}

/** A wire from an output to an input, bowing out sideways like a cable. */
export function wirePath(from: Point, to: Point): string {
	const bow = Math.max(MIN_BOW, Math.abs(to.x - from.x) / 2);
	return `M ${from.x} ${from.y} C ${from.x + bow} ${from.y}, ${to.x - bow} ${to.y}, ${to.x} ${to.y}`;
}
