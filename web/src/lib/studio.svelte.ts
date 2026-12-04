// App state and what the user can do with it: load inputs, solve, drag filters.

import { evaluate, parsePreset, profileWithSlotType, Session, type ParsedPreset } from './core';
import { buildRequest, type Inputs } from './request';
import { SolverClient } from './solverClient';
import type { SolveMode } from './solverMessages';
import type { EqCurves, Filter, Lock, LockKind, Progress, Report, Solution, SlotType, SolveRequest, Stage } from './types';

/** Wait this long after the last wheel notch before re-solving. */
const WHEEL_SETTLE_MS = 350;

/** Matches eq-core: less gain than this does nothing audible. */
const IDLE_GAIN_DB = 0.05;

export function isIdle(filter: Filter): boolean {
	return Math.abs(filter.gain) < IDLE_GAIN_DB;
}

/** A preset from elsewhere, scored against the same goal as the solve. */
export interface Comparison {
	id: number;
	name: string;
	preset: ParsedPreset;
	/** Null until there's a complete request to score against, or when scoring failed. */
	report: Report | null;
	error: string;
}

export type Status = 'waiting' | 'solving' | 'dragging' | 'solved' | 'error';

export interface Timing {
	totalMs: number;
	firstReportMs: number | null;
	steps: number;
	reports: number;
}

export const STAGE_LABELS: Record<Stage, string> = {
	pursuit: 'Picking filters',
	fit: 'Fitting',
	refine: 'Basin hopping',
	polish: 'Polishing',
	done: 'Snapped to the device',
};

export function initialInputs(): Inputs {
	return {
		measurement: null,
		measurementCompensated: false,
		compensation: null,
		goalMode: 'bounds_center',
		upper: null,
		lower: null,
		target: null,
		targetIsRaw: true,
		profile: null,
		fitMaxHz: 20000,
		zeroMean: false,
		seed: 0,
	};
}

export class Studio {
	inputs = $state<Inputs>(initialInputs());
	status = $state<Status>('waiting');
	message = $state('');
	/** The EQ on screen. */
	shown = $state<Progress | null>(null);
	curves = $state<EqCurves | null>(null);
	/** Statistics for `shown`, refreshed when it settles (not every drag frame). */
	report = $state<Report | null>(null);
	/** The target or bounds center before any tweaks. */
	baseCenter = $state<number[] | null>(null);
	solution = $state<Solution | null>(null);
	locks = $state<Lock[]>([]);
	selectedSlot = $state<number | null>(null);
	timing = $state<Timing | null>(null);
	comparisons = $state<Comparison[]>([]);

	request: SolveRequest | null = null;
	private requestKey = '';
	private session: Session | null = null;
	private solver = new SolverClient();
	private solveStartedAt = 0;
	private firstReportMs: number | null = null;
	private drawQueued = false;
	private pendingDrag: Lock | null = null;
	/** The slot held by the pointer, if any. */
	private heldSlot: number | null = null;
	private wheelTimer: ReturnType<typeof setTimeout> | undefined;
	private reportCount = 0;
	private nextComparisonId = 1;

	/** Applies a change to the inputs, then rebuilds the problem and solves if it's complete. */
	update(change: Partial<Inputs>): void {
		Object.assign(this.inputs, change);
		const built = buildRequest($state.snapshot(this.inputs) as Inputs);
		// A field set to the value it already had (a blur after typing, say) changes nothing.
		const key = JSON.stringify(built);
		if (key === this.requestKey) return;
		this.requestKey = key;
		this.solver.cancel();
		this.session?.free();
		this.session = null;
		this.locks = [];
		this.selectedSlot = null;
		if ('missing' in built) {
			this.request = null;
			this.rescoreComparisons();
			this.status = 'waiting';
			this.message = `Still needs ${built.missing.join(', ')}.`;
			this.clearResults();
			return;
		}
		this.request = built.request;
		this.rescoreComparisons();
		try {
			this.session = new Session(built.request);
		} catch (error) {
			this.fail(error);
			return;
		}
		this.clearResults();
		// Before and band curves to draw while the first solve runs.
		this.report = this.session.report({ stage: 'fit', cost: 0, filters: [], offset_db: 0 }, []);
		this.baseCenter = this.report.center;
		this.solve({ kind: 'full', warmStart: null });
	}

	private clearResults(): void {
		this.shown = null;
		this.curves = null;
		this.report = null;
		this.baseCenter = null;
		this.solution = null;
		this.timing = null;
	}

	/** Solves with the current locks, streaming every step onto the graphs. */
	solve(mode: SolveMode): void {
		if (!this.request) return;
		this.status = 'solving';
		this.message = '';
		this.reportCount = 0;
		this.solveStartedAt = performance.now();
		this.firstReportMs = null;
		this.solver.solve(this.request, $state.snapshot(this.locks), $state.snapshot(mode) as SolveMode, {
			onProgress: (reports) => {
				this.firstReportMs ??= performance.now() - this.solveStartedAt;
				this.reportCount += reports.length;
				this.show(reports[reports.length - 1]);
			},
			onDone: (solution, final, _workerMs, steps) => {
				this.renumber(solution.slot_order);
				this.reportCount += 1;
				this.solution = solution;
				this.report = solution.report;
				this.status = 'solved';
				this.timing = {
					totalMs: performance.now() - this.solveStartedAt,
					firstReportMs: this.firstReportMs,
					steps,
					reports: this.reportCount,
				};
				this.show(final);
			},
			onError: (message) => this.fail(message),
		});
	}

	/** The answer lists filters in a new order. Moves locks and the selection to match. */
	private renumber(slotOrder: number[]): void {
		const newIndex = (slot: number) => slotOrder.indexOf(slot);
		this.locks = this.locks.map((lock) => ({ ...lock, slot: newIndex(lock.slot) }));
		if (this.selectedSlot !== null) this.selectedSlot = newIndex(this.selectedSlot);
	}

	/** Draws an EQ. Curves are recomputed at most once per animation frame. */
	private show(progress: Progress): void {
		this.shown = progress;
		if (this.drawQueued) return;
		this.drawQueued = true;
		requestAnimationFrame(() => {
			this.drawQueued = false;
			this.drawShown();
		});
	}

	/** Recomputes the curves for the EQ on screen. */
	private drawShown(): void {
		if (this.session && this.shown) this.curves = this.session.curves($state.snapshot(this.shown) as Progress, $state.snapshot(this.locks));
	}

	private fail(error: unknown): void {
		this.status = 'error';
		this.message = error instanceof Error ? error.message : String(error);
	}

	private upsertLock(lock: Lock): void {
		const index = this.locks.findIndex((existing) => existing.slot === lock.slot);
		if (index >= 0) this.locks[index] = lock;
		else this.locks.push(lock);
	}

	isLocked(slot: number): boolean {
		return this.locks.some((lock) => lock.slot === slot);
	}

	lockKind(slot: number): LockKind | null {
		return this.locks.find((lock) => lock.slot === slot)?.kind ?? null;
	}

	/** A filter handle was grabbed, moved or let go. The dragged filter becomes a tweak: the goal
	 *  moves with it and the rest keep fitting the original goal. Letting go settles them. */
	drag(slot: number, phase: 'start' | 'move' | 'end', frequency: number, gain: number): void {
		if (!this.shown || !this.session) return;
		if (phase === 'start') {
			// A settle finishing mid-drag would renumber the filters under the pointer.
			clearTimeout(this.wheelTimer);
			this.solver.cancel();
			this.status = 'dragging';
			this.selectedSlot = slot;
			this.heldSlot = slot;
			return;
		}
		this.pendingDrag = { slot, frequency, gain, q: this.latest(slot).q, kind: 'tweak' };
		if (phase === 'move') {
			this.queueRefit();
			return;
		}
		this.heldSlot = null;
		this.applyRefit();
		this.settle();
	}

	/** Mouse wheel on a handle: widen or narrow that filter. Mid-drag, letting go settles. */
	wheelQ(slot: number, factor: number): void {
		if (!this.shown) return;
		const filter = this.latest(slot);
		this.solver.cancel();
		this.status = 'dragging';
		this.pendingDrag = { slot, frequency: filter.frequency, gain: filter.gain, q: filter.q * factor, kind: 'tweak' };
		if (this.heldSlot !== null) {
			this.queueRefit();
			return;
		}
		this.applyRefit();
		clearTimeout(this.wheelTimer);
		this.wheelTimer = setTimeout(() => this.settle(), WHEEL_SETTLE_MS);
	}

	/** A slot's newest values, including a move or wheel notch not yet refitted. */
	private latest(slot: number): { frequency: number; gain: number; q: number } {
		if (this.pendingDrag?.slot === slot) return this.pendingDrag;
		return this.shown!.filters[slot];
	}

	/** Typed values from the filter table, or a pin where the filter already is. */
	setFilter(slot: number, values: { frequency: number; gain: number; q: number }, kind: LockKind): void {
		if (!this.shown) return;
		this.solver.cancel();
		this.pendingDrag = { slot, ...values, kind };
		this.applyRefit();
		this.settle();
	}

	/** Switches a filter's type, then solves again with the other filters' locks kept. */
	setSlotType(slot: number, type: SlotType): void {
		const profile = this.inputs.profile;
		if (!profile) return;
		let switched;
		try {
			switched = profileWithSlotType($state.snapshot(profile) as typeof profile, slot, type);
		} catch (error) {
			this.fail(error);
			return;
		}
		const kept = this.locks.filter((lock) => lock.slot !== slot);
		const start = this.shown;
		this.update({ profile: switched });
		if (!this.request) return;
		this.locks = kept;
		this.solve({ kind: 'full', warmStart: start });
	}

	/** Parses a preset and adds it to the comparisons. Returns the parser's error, if any. */
	compare(name: string, text: string): string | null {
		let preset: ParsedPreset;
		try {
			preset = parsePreset(text);
		} catch (error) {
			return error instanceof Error ? error.message : String(error);
		}
		this.comparisons.push({ id: this.nextComparisonId++, name, preset, ...this.score(preset) });
		return null;
	}

	removeComparison(id: number): void {
		this.comparisons = this.comparisons.filter((comparison) => comparison.id !== id);
	}

	private score(preset: ParsedPreset): { report: Report | null; error: string } {
		if (!this.request) return { report: null, error: '' };
		try {
			return { report: evaluate(this.request, preset), error: '' };
		} catch (error) {
			return { report: null, error: error instanceof Error ? error.message : String(error) };
		}
	}

	private rescoreComparisons(): void {
		for (const comparison of this.comparisons) Object.assign(comparison, this.score($state.snapshot(comparison.preset) as ParsedPreset));
	}

	unlock(slot: number): void {
		this.locks = this.locks.filter((lock) => lock.slot !== slot);
		this.settleFromShown();
	}

	unlockAll(): void {
		this.locks = [];
		this.solveFromScratch();
	}

	/** A full search with the locks held, for when settling left a worse answer than a fresh
	 *  start would find. Filters may move a lot. */
	solveFromScratch(): void {
		this.solve({ kind: 'full', warmStart: this.shown });
	}

	private settleFromShown(): void {
		if (this.shown) this.solve({ kind: 'settle', start: this.shown });
	}

	private queueRefit(): void {
		if (this.drawQueued) return;
		this.drawQueued = true;
		requestAnimationFrame(() => {
			this.drawQueued = false;
			this.applyRefit();
			this.drawShown();
		});
	}

	private applyRefit(): void {
		if (!this.pendingDrag || !this.session || !this.shown) return;
		this.upsertLock(this.pendingDrag);
		this.pendingDrag = null;
		try {
			this.shown = this.session.refit($state.snapshot(this.shown) as Progress, $state.snapshot(this.locks));
			this.drawShown();
		} catch (error) {
			this.fail(error);
		}
	}

	/** After a drag: show the refit's statistics, then polish and snap where the filters are. */
	private settle(): void {
		if (!this.session || !this.shown) return;
		this.report = this.session.report($state.snapshot(this.shown) as Progress, $state.snapshot(this.locks));
		this.settleFromShown();
	}
}
