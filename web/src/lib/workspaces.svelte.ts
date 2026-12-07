// The mode is a filter on one shared list of curves. In-ear and Headphones each show their own
// kind, and Raw shows everything with no DF. A mode's first visit puts its preference bounds on.

import { deviceMode, type DeviceMode } from './deviceMode.svelte';
import type { Library } from './library.svelte';
import type { Sources } from './sources.svelte';

export class Workspaces {
	/** Modes whose preference bounds went on when they were first shown. */
	#started = new Set<DeviceMode>();

	constructor(
		private library: Library,
		private sources: Sources,
	) {}

	switchTo(mode: DeviceMode): void {
		if (mode === deviceMode.current) return;
		this.sources.uploadKind = null;
		deviceMode.set(mode);
		// Raw hands the EQ its curves with no DF, so the solver needs them again.
		this.library.sync();
		this.start();
	}

	/** Reads the last upload again as `mode`'s kind of headphone, and switches to that mode. */
	moveUpload(mode: DeviceMode): void {
		const upload = this.sources.uploadKind;
		if (!upload) return;
		this.library.remove(upload.itemId);
		this.switchTo(mode);
		this.sources.addUpload(upload.source);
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
