// The mode is a filter on one shared list of curves. In-ear, Headphones and Speakers each show
// their own kind, and Raw shows everything with no DF. A mode's first visit puts its preference bounds on.
// Each mode keeps its own EQ picks, so switching never EQs a curve of the wrong kind.

import { deviceMode, type DeviceMode } from './deviceMode.svelte';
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
		this.#eqByMode.set(deviceMode.current, { ...this.library.eq });
		deviceMode.set(mode);
		// This also syncs, which Raw needs since it hands the EQ its curves with no DF.
		this.library.setEq(this.eqFor(mode));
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
		this.library.remove(upload.itemId);
		this.switchTo(mode);
		this.sources.addUpload(upload.source, true);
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
