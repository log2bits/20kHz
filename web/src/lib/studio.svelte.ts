// App state and what the user can do with it: load inputs, solve, drag filters, replay.

import { Session } from './core';
import { buildRequest, type Inputs } from './request';
import { SolverClient } from './solverClient';
import type { SolveMode } from './solverMessages';
import type { EqCurves, Filter, Lock, LockKind, Progress, Report, Solution, SolveRequest, Stage } from './types';

/** Wait this long after the last wheel notch before re-solving. */
const WHEEL_SETTLE_MS = 350;
/** A replay takes about this long, whatever the number of steps. */
const REPLAY_MS = 3000;
/** But no step shows for less than this, so short solves don't flash by. */
const MIN_REPLAY_FRAME_MS = 25;

/** Matches eq-core: less gain than this does nothing audible. */
const IDLE_GAIN_DB = 0.05;

export function isIdle(filter: Filter): boolean {
	return Math.abs(filter.gain) < IDLE_GAIN_DB;
}

/** `scrubbing` is a replay paused on one step by the scrubber. */
export type Status = 'waiting' | 'solving' | 'dragging' | 'replaying' | 'scrubbing' | 'solved' | 'error';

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
	/** Every report of the last solve, for replay. */
	frames = $state<Progress[]>([]);
	replayIndex = $state(0);
	timing = $state<Timing | null>(null);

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
	private replayTimer: ReturnType<typeof setTimeout> | undefined;

	/** Applies a change to the inputs, then rebuilds the problem and solves if it's complete. */
	update(change: Partial<Inputs>): void {
		Object.assign(this.inputs, change);
		const built = buildRequest($state.snapshot(this.inputs) as Inputs);
		// A field set to the value it already had (a blur after typing, say) changes nothing.
		const key = JSON.stringify(built);
		if (key === this.requestKey) return;
		this.requestKey = key;
		this.stopReplay();
		this.solver.cancel();
		this.session?.free();
		this.session = null;
		this.locks = [];
		this.selectedSlot = null;
		if ('missing' in built) {
			this.request = null;
			this.status = 'waiting';
			this.message = `Still needs ${built.missing.join(', ')}.`;
			this.clearResults();
			return;
		}
		this.request = built.request;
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
		this.frames = [];
		this.timing = null;
	}

	/** Solves with the current locks, streaming every step onto the graphs. */
	solve(mode: SolveMode): void {
		if (!this.request) return;
		this.stopReplay();
		this.status = 'solving';
		this.message = '';
		this.frames = [];
		this.solveStartedAt = performance.now();
		this.firstReportMs = null;
		this.solver.solve(this.request, $state.snapshot(this.locks), $state.snapshot(mode) as SolveMode, {
			onProgress: (reports) => {
				this.firstReportMs ??= performance.now() - this.solveStartedAt;
				this.frames.push(...reports);
				this.show(reports[reports.length - 1]);
			},
			onDone: (solution, final, _workerMs, steps) => {
				this.renumber(solution.slot_order);
				this.frames.push(final);
				this.solution = solution;
				this.report = solution.report;
				this.status = 'solved';
				this.timing = {
					totalMs: performance.now() - this.solveStartedAt,
					firstReportMs: this.firstReportMs,
					steps,
					reports: this.frames.length,
				};
				this.show(final);
			},
			onError: (message) => this.fail(message),
		});
	}

	/** The answer lists filters in a new order. Moves locks, the selection and earlier steps
	 *  to match, so filter numbers stay the same through a replay. */
	private renumber(slotOrder: number[]): void {
		const newIndex = (slot: number) => slotOrder.indexOf(slot);
		this.locks = this.locks.map((lock) => ({ ...lock, slot: newIndex(lock.slot) }));
		if (this.selectedSlot !== null) this.selectedSlot = newIndex(this.selectedSlot);
		this.frames = this.frames.map((frame) => ({ ...frame, filters: slotOrder.map((slot) => frame.filters[slot]) }));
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
			this.stopReplay();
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
		this.stopReplay();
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
		this.stopReplay();
		this.pendingDrag = { slot, ...values, kind };
		this.applyRefit();
		this.settle();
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

	replay(): void {
		if (this.frames.length === 0) return;
		this.stopReplay();
		this.status = 'replaying';
		const frameMs = Math.max(MIN_REPLAY_FRAME_MS, REPLAY_MS / this.frames.length);
		const advance = (index: number) => {
			this.replayIndex = index;
			this.show(this.frames[index]);
			if (index + 1 < this.frames.length) this.replayTimer = setTimeout(() => advance(index + 1), frameMs);
			else this.status = 'solved';
		};
		advance(0);
	}

	/** Jumps the replay to one step, from the scrubber. */
	scrub(index: number): void {
		if (this.frames.length === 0) return;
		this.stopReplay();
		this.replayIndex = index;
		this.status = index === this.frames.length - 1 ? 'solved' : 'scrubbing';
		this.show(this.frames[index]);
	}

	private stopReplay(): void {
		clearTimeout(this.replayTimer);
		this.replayTimer = undefined;
		if (this.status === 'replaying' || this.status === 'scrubbing') this.status = 'solved';
	}
}
