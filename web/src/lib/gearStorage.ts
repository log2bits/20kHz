// Keeps your gear and its presets in this browser's IndexedDB, so they're there next visit.
// IndexedDB rather than localStorage, since a saved curve can be bigger than localStorage likes.

import type { GearItem } from './gear.svelte';
import type { Preset } from './presets.svelte';

const DATABASE_NAME = '20khz';
const DATABASE_VERSION = 1;
const STORE_NAME = 'saved';
const GEAR_KEY = 'gear';
/** Bumped when what's saved changes shape, so older saves can be read and moved over. */
const SAVE_VERSION = 1;

export interface SavedGear {
	version: number;
	gear: GearItem[];
	presets: Preset[];
}

function request<T>(work: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		work.onsuccess = () => resolve(work.result);
		work.onerror = () => reject(work.error);
	});
}

function openDatabase(): Promise<IDBDatabase> {
	const opening = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
	opening.onupgradeneeded = () => opening.result.createObjectStore(STORE_NAME);
	return request(opening);
}

/** What was saved last visit, or nothing when there's nothing saved or storage is refused. */
export async function loadGear(): Promise<SavedGear | null> {
	try {
		const database = await openDatabase();
		const saved = await request(database.transaction(STORE_NAME).objectStore(STORE_NAME).get(GEAR_KEY));
		database.close();
		return saved && saved.version === SAVE_VERSION ? (saved as SavedGear) : null;
	} catch {
		return null;
	}
}

export async function saveGear(gear: GearItem[], presets: Preset[]): Promise<void> {
	try {
		const database = await openDatabase();
		const saved: SavedGear = { version: SAVE_VERSION, gear, presets };
		await request(database.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).put(saved, GEAR_KEY));
		database.close();
	} catch {
		// Private windows can refuse storage. Gear just won't last past this visit.
	}
}
