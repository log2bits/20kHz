// The database's update history, which the wasm side works out from the day each measurement
// first came in, so it goes back to the first scrape. The Updates screen and the Library's
// "Database updated today" line show it.

import type { ProductSummary } from './database.svelte';

export interface SiteCount {
	site: string;
	count: number;
}

export interface Update {
	/** Days since 1970, in UTC. */
	day: number;
	added: number;
	/** Most first. */
	sites: SiteCount[];
}

export interface UpdateHistory {
	/** When the database was packed, in seconds since 1970. 0 when unknown. */
	updated: number;
	/** Newest first. */
	updates: Update[];
}

export interface AddedCurve {
	product: ProductSummary;
	site: string;
	rig: string;
}

export interface AddedCurves {
	/** How many came in that day. `curves` lists the first of them. */
	count: number;
	curves: AddedCurve[];
}

const SECONDS_PER_DAY = 86_400;

/** "today", "yesterday", or a date like "Dec 5, 2026", for a time in seconds since 1970. */
export function dayText(time: number, now = Date.now() / 1000): string {
	const startOfToday = new Date(now * 1000).setHours(0, 0, 0, 0) / 1000;
	if (time >= startOfToday) return 'today';
	if (time >= startOfToday - SECONDS_PER_DAY) return 'yesterday';
	return new Date(time * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/** The same for an update's day. Days are UTC, so they're named by the UTC date too. */
export function updateDayText(day: number, now = Date.now() / 1000): string {
	const today = Math.floor(now / SECONDS_PER_DAY);
	if (day === today) return 'today';
	if (day === today - 1) return 'yesterday';
	return new Date(day * SECONDS_PER_DAY * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export function timeText(time: number): string {
	return new Date(time * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
