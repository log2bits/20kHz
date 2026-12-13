// My files: every curve you've brought in yourself, saved in this browser so it's there next
// visit. That's files you added or dropped, measurements from Measure and curves from Digitize.
// Adding one to the graph makes a curve on the graph whose catalog id points back at it, the way
// a database curve's points at its entry, so its row knows it's on the graph.

import { loadFiles, saveFiles } from './gearStorage';
import type { LoadedCurve } from './loading';

/** Where a file came from. */
export type FileOrigin = 'file' | 'measured' | 'digitized';

export interface MyFile {
	id: string;
	name: string;
	origin: FileOrigin;
	/** When it was saved, in ms since 1970. */
	added: number;
	/** A target, so it's drawn dashed and offered as one in EQ. */
	target: boolean;
	source: LoadedCurve;
}

const ENTRY_PREFIX = 'file-';

/** The catalog id a curve on the graph gets when it's one of your files. */
export const fileEntryId = (id: string) => `${ENTRY_PREFIX}${id}`;

/** Which file a curve on the graph is, or null if it isn't one of yours. */
export function fileIdOf(catalogId: string | null): string | null {
	return catalogId?.startsWith(ENTRY_PREFIX) ? catalogId.slice(ENTRY_PREFIX.length) : null;
}

export class MyFiles {
	files = $state<MyFile[]>([]);
	/** Set once last visit's files are read back, so saving doesn't overwrite them with none. */
	private restored = false;

	async restore(): Promise<void> {
		const saved = await loadFiles();
		// Anything added while they were loading stays, after them.
		if (saved) this.files = [...saved, ...this.files];
		this.restored = true;
		this.save();
	}

	find(id: string | null): MyFile | undefined {
		return id === null ? undefined : this.files.find((file) => file.id === id);
	}

	/** Saves a curve to your files. Newest first. */
	add(source: LoadedCurve, origin: FileOrigin, keep: { name?: string; target?: boolean } = {}): MyFile {
		const file: MyFile = { id: crypto.randomUUID(), name: keep.name || source.curve.meta.name || 'Untitled', origin, added: Date.now(), target: keep.target ?? false, source: $state.snapshot(source) as LoadedCurve };
		this.files = [file, ...this.files];
		this.save();
		return file;
	}

	rename(id: string, name: string): void {
		this.files = this.files.map((file) => (file.id === id ? { ...file, name } : file));
		this.save();
	}

	remove(id: string): void {
		this.files = this.files.filter((file) => file.id !== id);
		this.save();
	}

	private save(): void {
		if (this.restored) void saveFiles($state.snapshot(this.files) as MyFile[]);
	}
}
