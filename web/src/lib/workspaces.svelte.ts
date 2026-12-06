// Each mode keeps its own curves, so an over-ear measurement can't land among in-ears, and
// switching back finds the graph as it was left. A mode's first visit starts it with its
// preference bounds.

import { deviceMode, type DeviceMode } from './deviceMode.svelte';
import { emptyLibrary, type Library, type LibraryState } from './library.svelte';
import type { Sources } from './sources.svelte';

export class Workspaces {
	#saved = new Map<DeviceMode, LibraryState>();
	/** Modes whose preference bounds went on when they were first shown. */
	#started = new Set<DeviceMode>();

	constructor(
		private library: Library,
		private sources: Sources,
	) {}

	switchTo(mode: DeviceMode): void {
		if (mode === deviceMode.current) return;
		this.#saved.set(deviceMode.current, this.library.save());
		deviceMode.set(mode);
		this.library.restore(this.#saved.get(mode) ?? emptyLibrary());
		this.start();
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
