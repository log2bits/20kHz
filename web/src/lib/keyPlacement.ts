// Where a graph's key goes: the corner of the plot with the least drawn under it, the way
// matplotlib's "best" legend spot works. It only moves when another corner is clearly better,
// so it doesn't hop back and forth as the curves change a little.

export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

/** On a tie, the first of these wins. Top left is where people look for a key first. */
export const CORNERS: Corner[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

export interface Box {
	left: number;
	top: number;
	width: number;
	height: number;
}

/** Room left clear between the key and each edge of the plot, for the axis numbers. */
export interface Insets {
	left: number;
	right: number;
	top: number;
	bottom: number;
}

/** Something drawn on the plot, in pixels. A point is one spot on a line or a handle. A span
 *  is a band's stretch from top to bottom at one x. */
export interface Point {
	x: number;
	y: number;
	weight: number;
}
export interface Span {
	x: number;
	top: number;
	bottom: number;
	weight: number;
}

/** The key stays where it is unless the best corner has under this share of its score. */
const MOVE_BELOW_SHARE = 0.6;
/** And has at least this much less under it, so near-empty corners don't trade places. */
const MOVE_MARGIN = 3;

export function cornerBox(corner: Corner, size: { width: number; height: number }, plot: { width: number; height: number }, insets: Insets): Box {
	const left = corner.endsWith('left') ? insets.left : plot.width - insets.right - size.width;
	const top = corner.startsWith('top') ? insets.top : plot.height - insets.bottom - size.height;
	return { left, top, width: size.width, height: size.height };
}

/** How much is drawn under a box: the weight of each point inside it, and of each span that
 *  crosses it. */
export function coveredScore(box: Box, points: Point[], spans: Span[]): number {
	const right = box.left + box.width;
	const bottom = box.top + box.height;
	let score = 0;
	for (const point of points) {
		if (point.x >= box.left && point.x <= right && point.y >= box.top && point.y <= bottom) score += point.weight;
	}
	for (const span of spans) {
		if (span.x >= box.left && span.x <= right && span.top <= bottom && span.bottom >= box.top) score += span.weight;
	}
	return score;
}

/** The corner with the least under the key, out of `corners`. It stays at `current` unless
 *  another is clearly better. */
export function bestCorner(boxes: Record<Corner, Box>, points: Point[], spans: Span[], current: Corner | null, corners: Corner[] = CORNERS): Corner {
	const scores = corners.map((corner) => ({ corner, score: coveredScore(boxes[corner], points, spans) }));
	const best = scores.reduce((lowest, each) => (each.score < lowest.score ? each : lowest));
	const kept = scores.find((each) => each.corner === current);
	if (!kept) return best.corner;
	const currentScore = kept.score;
	const clearlyBetter = best.score < currentScore * MOVE_BELOW_SHARE && currentScore - best.score >= MOVE_MARGIN;
	return clearlyBetter ? best.corner : kept.corner;
}
