// How the Nodes canvas looks right now, kept while another workspace is open: where nodes were
// moved, the pan and zoom, and what's picked. None of it changes the project.
import type { Point } from './nodeLayout';
import type { GroupLevel } from './projectGraph';

const START_ZOOM = 1;
/** Fitting never zooms out past this, where the text still reads. Wider projects pan. */
const SMALLEST_FIT_ZOOM = 0.7;

export class NodeView {
	pickedId = $state<string | null>(null);
	moved = $state.raw(new Map<string, Point>());
	zoom = $state(START_ZOOM);
	pan = $state<Point>({ x: 0, y: 0 });
	/** Adjust steps added from the palette, shown while they're still all zero. */
	addedAdjusts = $state.raw(new Set<string>());
	/** Which group is open: the audio graph at the top, or one opened from it. */
	level = $state<'audio' | GroupLevel>('audio');
	/** The canvas zooms to fit everything the next time it's drawn, like when it first opens. */
	fitWanted = $state(true);

	open(level: 'audio' | GroupLevel): void {
		this.level = level;
		this.pickedId = null;
		this.fitWanted = true;
	}

	tidy(): void {
		this.moved = new Map();
		this.fitWanted = true;
	}

	/** Zooms out until a plane this big fits a viewport this big, within what still reads. */
	fit(plane: { width: number; height: number }, viewport: { width: number; height: number }): void {
		this.zoom = Math.max(SMALLEST_FIT_ZOOM, Math.min(START_ZOOM, viewport.width / plane.width, viewport.height / plane.height));
		this.pan = { x: 0, y: 0 };
		this.fitWanted = false;
	}

	addAdjust(itemId: string): void {
		this.addedAdjusts = new Set(this.addedAdjusts).add(itemId);
	}

	forgetAdjust(itemId: string): void {
		const next = new Set(this.addedAdjusts);
		next.delete(itemId);
		this.addedAdjusts = next;
	}
}
