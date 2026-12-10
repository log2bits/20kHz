// The database's update log, which the packer writes as updates.json next to the catalog: each
// update's time, totals, and what came in and went. The Updates screen and the Library's
// "updated today" line read it.

import { DATABASE_URL } from './database.svelte';

export const UPDATES_FILE = 'updates.json';

export interface SiteCount {
	site: string;
	count: number;
}

export interface NewCurve {
	product: string;
	site: string;
	rig: string;
}

export interface Update {
	/** Seconds since 1970. */
	time: number;
	measurements: number;
	products: number;
	sites: number;
	/** Null for the first update, which had nothing to compare with. */
	added: number | null;
	removed: number | null;
	added_by_site: SiteCount[];
	curves: NewCurve[];
}

type Status = 'loading' | 'ready' | 'missing';

class UpdateLog {
	status = $state<Status>('loading');
	/** Newest first. */
	updates = $state<Update[]>([]);
	#started = false;

	/** Fetches the log once. A database packed before the log existed has none. */
	load(): void {
		if (this.#started) return;
		this.#started = true;
		fetch(DATABASE_URL + UPDATES_FILE)
			.then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
			.then((log: { updates: Update[] }) => {
				this.updates = log.updates;
				this.status = 'ready';
			})
			.catch(() => (this.status = 'missing'));
	}

	get latest(): Update | null {
		return this.updates[0] ?? null;
	}
}

export const updateLog = new UpdateLog();

const SECONDS_PER_DAY = 86_400;

/** "today", "yesterday", or a date like "Dec 5", for when an update was packed. */
export function dayText(time: number, now = Date.now() / 1000): string {
	const startOfToday = new Date(now * 1000).setHours(0, 0, 0, 0) / 1000;
	if (time >= startOfToday) return 'today';
	if (time >= startOfToday - SECONDS_PER_DAY) return 'yesterday';
	return new Date(time * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function timeText(time: number): string {
	return new Date(time * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
