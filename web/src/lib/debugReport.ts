// What a bug report needs, copied as JSON from the performance panel: the build and browser, the
// mode and screen, every curve in the library with its DF, the EQ, and the last errors the page
// caught. Curve points are left out, since a curve's catalog id or name finds it again, and a
// file someone added is theirs.

import { deviceMode } from './deviceMode.svelte';
import type { Library } from './library.svelte';
import type { Studio } from './studio.svelte';

/** Errors kept for the report, newest last. */
const ERRORS_KEPT = 20;
const errors: { at: string; message: string }[] = [];

/** Starts keeping the page's uncaught errors. Called once when the app starts. */
export function keepErrors(): void {
	const keep = (message: string) => {
		errors.push({ at: new Date().toISOString(), message });
		if (errors.length > ERRORS_KEPT) errors.shift();
	};
	window.addEventListener('error', (event) => keep(event.error?.stack ?? event.message));
	window.addEventListener('unhandledrejection', (event) => keep(event.reason?.stack ?? String(event.reason)));
}

export function debugReport(library: Library, studio: Studio, workspace: string, gpu: string | null): string {
	const report = {
		commit: __APP_COMMIT__,
		takenAt: new Date().toISOString(),
		browser: navigator.userAgent,
		gpu,
		screen: { width: innerWidth, height: innerHeight, pixelRatio: devicePixelRatio },
		mode: deviceMode.current,
		workspace,
		library: library.items.map((item) => ({
			id: item.id,
			name: item.name,
			kind: item.kind,
			catalogId: item.catalogId,
			df: item.df,
			convert: item.convert,
			display: item.display,
			smoothing: item.smoothing,
			...(item.kind === 'expression' ? { expression: item.expression } : {}),
		})),
		eq: {
			measurementId: library.eq.measurementId,
			targetId: library.eq.targetId,
			autoEq: studio.autoEq,
			status: studio.status,
			message: studio.message,
			filters: studio.solution?.filters ?? null,
			preamp: studio.report?.preamp ?? null,
			pins: studio.locks.length,
		},
		errors,
	};
	return JSON.stringify(report, null, '\t');
}
