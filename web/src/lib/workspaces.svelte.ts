// The mode is a filter on one shared list of curves. In-ear, Headphones and Speakers each show
// their own kind. A mode's first visit puts its preference bounds on.
// Each mode keeps its own EQ picks, so switching never EQs a curve of the wrong kind. In
// Preference, headphones and in-ears share the graph, so the target carries from one kind to the
// other, and so does the headphone when it's of the kind switched to. That's how a headphone
// can aim at an in-ear and back.

import { deviceMode, type DeviceMode } from './deviceMode.svelte';
import { graphScale } from './graphScale.svelte';
import { isLine, type EqChoice, type Library } from './library.svelte';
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
		const measurement = this.library.find(now.measurementId);
		const measurementFits = isLine(measurement) && this.library.inMode(measurement);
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

	/** Reads the last upload again as `mode`'s kind of headphone, and switches to that mode. */
	moveUpload(mode: DeviceMode): void {
		const upload = this.sources.upload;
		if (!upload) return;
		const catalogId = this.library.find(upload.itemId)?.catalogId ?? null;
		this.library.remove(upload.itemId);
		this.switchTo(mode);
		this.sources.addUpload(upload.source, true, catalogId);
	}

	/** Reads a curve again as `mode`'s kind of headphone, for when it was filed as the wrong
	 *  kind, and switches to that mode. It keeps its name and where it was published. */
	moveCurve(itemId: string, mode: DeviceMode): void {
		const item = this.library.items.find((each) => each.id === itemId);
		if (item?.kind !== 'curve') return;
		if (this.sources.upload?.itemId === itemId) return this.moveUpload(mode);
		this.library.remove(itemId);
		this.switchTo(mode);
		const moved = this.sources.addRawCurve(item.source, { name: item.name, link: item.link, catalogId: item.catalogId });
		// Its settings were open, so they open again beside it where it went.
		this.library.settingsRequest = moved.id;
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
