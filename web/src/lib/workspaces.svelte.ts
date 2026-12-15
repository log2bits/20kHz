// The mode is a filter on one shared list of curves. In-ear, Headphones and Speakers each show
// their own kind. A mode's first visit puts its preference bounds on.
// Each mode keeps its own EQ picks, so switching never EQs a curve of the wrong kind. In
// Preference, headphones and in-ears share the graph, so the target carries from one kind to the
// other, and so does the headphone when it's of the kind switched to. That's how a headphone
// can aim at an in-ear and back.

import { deviceMode, type DeviceMode } from './deviceMode.svelte';
import { graphScale } from './graphScale.svelte';
import { isLine, type CurveItem, type EqChoice, type Library, type LibraryItem } from './library.svelte';
import type { Sources } from './sources.svelte';

export class Workspaces {
	/** Modes whose preference bounds went on when they were first shown. */
	#started = new Set<DeviceMode>();
	/** What each mode had picked to EQ when it was left. */
	#eqByMode = new Map<DeviceMode, EqChoice>();

	constructor(
		private library: Library,
		private sources: Sources,
	) {
		sources.switchMode = (mode) => this.switchTo(mode);
	}

	switchTo(mode: DeviceMode): void {
		if (mode === deviceMode.current) return;
		this.sources.upload = null;
		const carry = graphScale.versusPreference && mode !== 'speakers';
		const now = { ...this.library.eq };
		this.#eqByMode.set(deviceMode.current, now);
		deviceMode.set(mode);
		const saved = this.eqFor(mode);
		// In Preference the EQ works on either kind, so the headphone stays picked. An upload of
		// the other kind, which switches the mode to show it, leaves the EQ alone.
		const measurement = this.library.find(now.measurementId);
		const measurementFits = isLine(measurement) && (this.library.inMode(measurement) || (carry && this.library.aimable(measurement)));
		// This also syncs, which Speakers need since they hand the EQ curves with no DF.
		this.library.setEq(carry ? { measurementId: measurementFits ? now.measurementId : saved.measurementId, targetId: now.targetId } : saved);
		this.start();
	}

	/** The mode's last picks, if those curves are still there. Otherwise nothing, so the target
	 *  menu falls back to its default. */
	private eqFor(mode: DeviceMode): EqChoice {
		const saved = this.#eqByMode.get(mode);
		const keep = (id: string | null | undefined) => {
			const item = this.library.find(id ?? null);
			return isLine(item) && this.library.inMode(item) ? item.id : null;
		};
		return { measurementId: keep(saved?.measurementId), targetId: keep(saved?.targetId) };
	}

	/** Whether a curve can be read again as another kind of headphone, for when it was filed
	 *  as the wrong kind. A brand's average can't, since it mixes kinds. */
	canMove(item: LibraryItem | undefined): item is CurveItem {
		return item?.kind === 'curve' && (item.average === null || item.origin?.from === 'product');
	}

	/** Reads a curve again as `mode`'s kind of headphone and switches to that mode. Its settings
	 *  were open, so they open again beside it where it went, unless it's the upload being
	 *  checked, whose fingerprint stays up instead. */
	async moveCurve(itemId: string, mode: DeviceMode): Promise<void> {
		const item = this.library.find(itemId);
		if (!this.canMove(item)) return;
		const upload = this.sources.upload?.itemId === itemId ? this.sources.upload : null;
		this.library.remove(itemId);
		this.switchTo(mode);
		const moved = await this.sources.readAgain(item, upload);
		if (moved && !upload) this.library.settingsRequest = moved.id;
	}

	/** Gives the mode shown its preference bounds the first time, once the database is in. */
	start(): void {
		const mode = deviceMode.current;
		const category = deviceMode.category;
		if (this.#started.has(mode) || this.sources.database.status !== 'ready') return;
		this.#started.add(mode);
		if (category) this.sources.addPreferenceBounds(category);
	}
}
