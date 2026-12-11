// App state and what the user can do with it: load inputs, solve, drag filters.

import { checkProfile, placePreset, preview, Session } from './core';
import { defaultFilters, idleFilterFor, rangeMax, rangeMin, slotsOf } from './profileEdit';
import { loudnessChangeDb } from './loudness';
import { buildRequest, DEFAULT_FIT_LIMITS, DEFAULT_VOLUME, withDomain, type Inputs } from './request';
import { SolverClient } from './solverClient';
import type { SolveMode } from './solverMessages';
import type { DeviceProfile, EqCurves, Filter, Preview, ValueRange, Lock, Progress, Report, Solution, SlotType, SolveRequest, Stage } from './types';

/** Wait this long after the last wheel notch before re-solving. */
const WHEEL_SETTLE_MS = 350;

const DEFAULT_SAMPLE_RATE = 48000;

/** Matches eq-core: less gain than this does nothing audible. */
const IDLE_GAIN_DB = 0.05;

export function isIdle(filter: Filter): boolean {
	return Math.abs(filter.gain) < IDLE_GAIN_DB;
}

/** An EQ to carry into a new request: the filters already in the new slot order, the pins
 *  for them, and whether to only settle them rather than search again. */
interface Carry {
	start: Progress;
	locks: Lock[];
	/** Settle where the filters are, search again keeping them as a candidate, or search
	 *  again without them so the search can land somewhere new. Keep only shows them. */
	then: 'settle' | 'search' | 'fresh search' | 'keep';
	selected?: number | null;
}

/** Re-solve picks a seed below this, which JSON and the core's u64 both hold exactly. */
const SEED_RANGE = 2 ** 32;

/** A pin for a filter. It holds the type too, which matters when the solver picks types. */
function lockFor(slot: number, filter: Pick<Filter, 'frequency' | 'gain' | 'q' | 'type'>): Lock {
	const lock: Lock = { slot, frequency: filter.frequency, gain: filter.gain, q: filter.q };
	if (filter.type === 'peak' || filter.type === 'low_shelf' || filter.type === 'high_shelf') lock.type = filter.type;
	return lock;
}

/** Manual: there's a goal, but Auto EQ is off, so the filters are only moved by hand. */
export type Status = 'waiting' | 'solving' | 'dragging' | 'solved' | 'manual' | 'error';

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
	done: 'Snapped to the software',
};

function initialInputs(): Inputs {
	return {
		measurement: null,
		measurementDf: null,
		target: null,
		goalDf: null,
		profile: null,
		fitMinHz: 20,
		fitMaxHz: 20000,
		volume: DEFAULT_VOLUME,
		seed: 0,
		fitLimits: { ...DEFAULT_FIT_LIMITS },
		typeLimits: { peak: null, low_shelf: null, high_shelf: null },
		autoEq: false,
	};
}

function waitingMessage(inputs: Inputs, missing: string[]): string {
	if (!inputs.measurement) return 'Choose a headphone to EQ.';
	if (missing.includes('some filters')) return 'Choose EQ software, or add a filter by hand.';
	const goal = missing.filter((item) => item !== 'a device profile');
	if (goal.length === 0) return `Still needs ${missing.join(', ')}.`;
	return 'Choose a target. You can still move filters by hand.';
}

export class Studio {
	inputs = $state<Inputs>(initialInputs());
	status = $state<Status>('waiting');
	/** A solve that only shows its answer, so the EQ on screen isn't its current stage. */
	solvingQuietly = $state(false);
	message = $state('');
	/** The EQ on screen. */
	shown = $state<Progress | null>(null);
	curves = $state<EqCurves | null>(null);
	/** Statistics for `shown`, refreshed when it settles (not every drag frame). */
	report = $state<Report | null>(null);
	solution = $state<Solution | null>(null);
	locks = $state<Lock[]>([]);
	selectedSlot = $state<number | null>(null);
	timing = $state<Timing | null>(null);
	/** The EQ on screen as it plays: its filters and the preamp it'll export with. */
	readonly heard = $derived(this.shown ? { filters: this.shown.filters, preamp: this.preamp() } : null);
	/** The measurement and filters drawn while there's no goal, so nothing to solve. */
	preview = $state.raw<Preview | null>(null);

	/** True once the solver has placed the filters on screen. Until then every filter is the
	 *  user's to place by hand, idle or not. */
	solved = $state(false);
	/** Null until the inputs are complete. Without one, filters are only moved by hand. */
	request = $state.raw<SolveRequest | null>(null);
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

	/** Applies a change to the inputs and solves again if the request changed. Without a goal it
	 *  only redraws, and the filters stay where they are. An EQ already solved for the same
	 *  device carries over with its pins, and the new solve starts from it and only swaps in its
	 *  answer at the end, so a setting change doesn't rebuild the EQ on screen from nothing.
	 *  `carry` is that EQ when the caller remapped it to a new device. */
	update(change: Partial<Inputs>, carry?: Carry): void {
		const profileBefore = JSON.stringify(this.inputs.profile);
		Object.assign(this.inputs, change);
		const inputs = $state.snapshot(this.inputs) as Inputs;
		const built = buildRequest(inputs);
		// A field set to the value it already had (a blur after typing, say) changes nothing.
		const key = JSON.stringify('missing' in built ? inputs : built);
		const sameRequest = key === this.requestKey;
		if (sameRequest && !carry) return;
		const profileChanged = JSON.stringify(inputs.profile) !== profileBefore;
		const onScreen = this.session !== null && !profileChanged && this.shown ? ($state.snapshot(this.shown) as Progress) : null;
		const resume = carry ?? (onScreen && { start: onScreen, locks: $state.snapshot(this.locks) as Lock[], then: 'search' as const });
		this.solver.cancel();
		this.selectedSlot = resume?.selected ?? null;
		if (!sameRequest) {
			this.requestKey = key;
			this.session?.free();
			this.session = null;
		}
		if (resume) {
			this.shown = resume.start;
			this.locks = resume.locks;
		} else if (profileChanged) {
			this.shown = inputs.profile ? { stage: 'done', cost: 0, filters: defaultFilters(slotsOf(inputs.profile)), offset_db: 0 } : null;
			this.locks = [];
			this.solved = false;
		}
		if ('missing' in built) {
			this.request = null;
			this.clearResults();
			this.status = 'waiting';
			this.message = waitingMessage(inputs, built.missing);
			this.drawShown();
			return;
		}
		if (!sameRequest) {
			this.request = built.request;
			try {
				this.session = new Session(built.request);
			} catch (error) {
				this.fail(error);
				return;
			}
		}
		if (resume) {
			const keep = resume.then === 'keep' || !inputs.autoEq;
			// The carried EQ's numbers under the new request, until the new answer replaces them.
			// Kept as it is, nothing else sets its level, so it's lined up with the target here.
			try {
				if (keep) this.shown = this.aligned(resume.start);
				this.report = this.session!.report($state.snapshot(this.shown) as Progress, resume.locks);
			} catch (error) {
				this.fail(error);
				return;
			}
			this.drawShown();
			if (keep) {
				this.status = inputs.autoEq ? 'solved' : 'manual';
				return;
			}
			if (resume.then === 'settle') this.solve({ kind: 'settle', start: resume.start });
			else this.solve({ kind: 'full', warmStart: resume.then === 'search' ? resume.start : null });
			return;
		}
		this.clearResults();
		if (!inputs.autoEq) {
			this.status = 'manual';
			if (this.shown) this.shown = this.aligned($state.snapshot(this.shown) as Progress);
			this.refreshReport();
			this.drawShown();
			return;
		}
		// Before and band curves to draw while the first solve runs.
		this.report = this.session!.report({ stage: 'fit', cost: 0, filters: [], offset_db: 0 }, []);
		this.solve({ kind: 'full', warmStart: null });
	}

	/** The report's preamp when there's a goal. Without one, worked out the same way from the
	 *  filters: room for the biggest boost, or making up the loudness they add, measured as the
	 *  solver and level matching measure it. */
	private preamp(): number {
		if (this.report) return this.report.preamp;
		const eq = this.curves?.eq;
		if (!eq || eq.length === 0 || !this.inputs.profile?.preamp) return 0;
		if (this.inputs.volume === 'avoid_clipping') return -Math.max(0, ...eq);
		if (this.inputs.volume === 'keep_volume') return -loudnessChangeDb(this.shown?.filters ?? [], 0);
		return 0;
	}

	get autoEq(): boolean {
		return this.inputs.autoEq;
	}

	/** Turns Auto EQ on, which fits every filter that isn't pinned, or off, which leaves the
	 *  filters where they are for moving by hand. */
	setAutoEq(on: boolean): void {
		if (!on && this.shown && this.inputs.profile) this.shown = { ...this.shown, filters: this.spreadIdle(this.shown.filters, this.inputs.profile) };
		this.update({ autoEq: on });
	}

	/** Auto EQ parks the filters it doesn't use at one end. By hand they're spare filters to
	 *  drag, so each unpinned one at 0 dB goes back where a new EQ starts it. */
	private spreadIdle(filters: Filter[], profile: DeviceProfile): Filter[] {
		const spread = defaultFilters(slotsOf(profile));
		return filters.map((filter, slot) => (isIdle(filter) && !this.isLocked(slot) && spread[slot] ? spread[slot] : filter));
	}

	/** True while filters only move by hand, with or without a goal. */
	private get byHand(): boolean {
		return !this.session || !this.inputs.autoEq;
	}

	/** `progress` at the level that lines it up with the target, when there's a target. */
	private aligned(progress: Progress): Progress {
		return this.session ? this.session.align(progress, $state.snapshot(this.locks)) : progress;
	}

	/** The statistics for the EQ on screen, when there's a goal to measure it against. */
	private refreshReport(): void {
		if (!this.session || !this.shown) return;
		try {
			this.report = this.session.report($state.snapshot(this.shown) as Progress, $state.snapshot(this.locks));
		} catch (error) {
			this.fail(error);
		}
	}

	/** Moves a filter by hand and pins it, so Auto EQ keeps it. With Auto EQ off, a filter back
	 *  at 0 dB does nothing, so it's let go instead and Auto EQ can use it. */
	private moveByHand(slot: number, values: Partial<Pick<Filter, 'frequency' | 'gain' | 'q'>>): void {
		this.setByHand(slot, values);
		const filter = this.shown?.filters[slot];
		if (!filter) return;
		if (!this.inputs.autoEq && isIdle(filter)) this.locks = this.locks.filter((lock) => lock.slot !== slot);
		else this.upsertLock({ slot, ...filter });
	}

	/** After a change by hand: the numbers catch up, and the preset can save. */
	private finishByHand(): void {
		this.status = this.session ? 'manual' : 'waiting';
		this.refreshReport();
		this.drawShown();
	}

	private clearResults(): void {
		this.report = null;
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
		// Starting from a solved EQ on screen, the search's in-between steps would tear it down
		// and rebuild it, so only the answer is shown. A first solve and a settle show every step.
		const quiet = mode.kind === 'full' && mode.warmStart !== null && this.solution !== null;
		this.solvingQuietly = quiet;
		this.solver.solve(this.request, $state.snapshot(this.locks), $state.snapshot(mode) as SolveMode, {
			onProgress: (reports) => {
				this.firstReportMs ??= performance.now() - this.solveStartedAt;
				this.reportCount += reports.length;
				if (!quiet) this.show(reports[reports.length - 1]);
			},
			onDone: (solution, final, _workerMs, steps) => {
				this.renumber(solution.slot_order);
				this.reportCount += 1;
				this.solution = solution;
				this.report = solution.report;
				this.status = 'solved';
				this.solved = true;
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
		if (!this.shown) {
			this.curves = null;
			this.preview = null;
			return;
		}
		if (this.session) {
			this.preview = null;
			this.curves = this.session.curves($state.snapshot(this.shown) as Progress, $state.snapshot(this.locks));
			return;
		}
		const inputs = this.inputs;
		const measurement = inputs.measurement && withDomain($state.snapshot(inputs.measurement), inputs.measurementDf ? 'raw' : 'compensated');
		const drawn = preview({
			measurement,
			compensation: $state.snapshot(inputs.measurementDf),
			sample_rate: inputs.profile?.sample_rate ?? DEFAULT_SAMPLE_RATE,
			filters: $state.snapshot(this.shown.filters),
		});
		this.preview = drawn;
		this.curves = { eq: drawn.eq, center: [], after: drawn.after ?? [], filters: drawn.filters };
	}

	/** Moves a filter by hand when there's no goal to refit against, kept inside its slot's limits. */
	private setByHand(slot: number, values: Partial<Pick<Filter, 'frequency' | 'gain' | 'q'>>): void {
		const limits = this.inputs.profile ? slotsOf(this.inputs.profile)[slot] : undefined;
		const filter = this.shown?.filters[slot];
		if (!this.shown || !filter || !limits) return;
		const clamp = (range: ValueRange, value: number) => Math.min(Math.max(value, rangeMin(range)), rangeMax(range));
		const next = { ...filter, ...values };
		const filters = [...this.shown.filters];
		filters[slot] = { ...next, frequency: clamp(limits.fc, next.frequency), gain: clamp(limits.gain, next.gain), q: clamp(limits.q, next.q) };
		this.show(this.aligned({ ...($state.snapshot(this.shown) as Progress), filters }));
	}

	private fail(error: unknown): void {
		this.status = 'error';
		this.message = error instanceof Error ? error.message : String(error);
	}

	/** Locks also hold the filter's type, which matters when the solver picks types. Pins stay
	 *  with Auto EQ off, so turning it back on keeps what was set by hand. */
	private upsertLock(values: Omit<Lock, 'type'> & { type?: Filter['type'] }): void {
		const filter = this.shown?.filters[values.slot];
		const lock = lockFor(values.slot, { ...values, type: values.type ?? filter?.type ?? 'peak' });
		const index = this.locks.findIndex((existing) => existing.slot === lock.slot);
		if (index >= 0) this.locks[index] = lock;
		else this.locks.push(lock);
	}

	/** Matches the core: with no preamp to make room, avoiding clipping means filters only cut. */
	get cutsOnly(): boolean {
		const profile = this.inputs.profile;
		return !!profile && this.inputs.volume === 'avoid_clipping' && !profile.preamp;
	}

	/** A filter the solver left unused, which the list leaves out. Only with Auto EQ on, since
	 *  by hand every filter is the user's. A fixed band, like a graphic EQ's, always shows. */
	isSpare(slot: number, filter: Filter): boolean {
		const limits = this.inputs.profile ? slotsOf(this.inputs.profile)[slot] : undefined;
		const fixedBand = limits !== undefined && rangeMin(limits.fc) === rangeMax(limits.fc);
		return !this.byHand && isIdle(filter) && !this.isLocked(slot) && !fixedBand;
	}

	isLocked(slot: number): boolean {
		return this.locks.some((lock) => lock.slot === slot);
	}

	/** A filter handle or table knob was grabbed, moved or let go. With a goal, the dragged
	 *  filter is pinned and the others refit around it as it moves. Letting go settles them. */
	drag(slot: number, phase: 'start' | 'move' | 'end', frequency: number, gain: number, q?: number): void {
		if (!this.shown) return;
		if (this.byHand) {
			this.selectedSlot = slot;
			if (phase === 'start') this.status = 'dragging';
			else this.moveByHand(slot, { frequency, gain, q: q ?? this.shown.filters[slot].q });
			if (phase === 'end') this.finishByHand();
			return;
		}
		if (phase === 'start') {
			// A settle finishing mid-drag would renumber the filters under the pointer.
			clearTimeout(this.wheelTimer);
			this.solver.cancel();
			this.status = 'dragging';
			this.selectedSlot = slot;
			this.heldSlot = slot;
			return;
		}
		this.pendingDrag = { slot, frequency, gain, q: q ?? this.latest(slot).q };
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
		if (this.byHand) {
			this.moveByHand(slot, { q: filter.q * factor });
			if (this.status !== 'dragging') this.finishByHand();
			return;
		}
		this.solver.cancel();
		this.status = 'dragging';
		this.pendingDrag = { slot, frequency: filter.frequency, gain: filter.gain, q: filter.q * factor };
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

	/** Typed values from the filter table. With a goal they pin the filter there. */
	setFilter(slot: number, values: { frequency: number; gain: number; q: number }): void {
		if (!this.shown) return;
		if (this.byHand) {
			this.moveByHand(slot, values);
			this.finishByHand();
			return;
		}
		this.solver.cancel();
		this.pendingDrag = { slot, ...values };
		this.applyRefit();
		this.settle();
	}

	/** Pins a filter where it is. Without a goal the pin carries into the first solve. */
	pin(slot: number): void {
		if (!this.shown) return;
		if (this.byHand) {
			this.upsertLock({ slot, ...this.shown.filters[slot] });
			this.finishByHand();
			return;
		}
		this.setFilter(slot, this.shown.filters[slot]);
	}

	/** Pins a filter where it is, or lets Auto EQ move it again. */
	togglePin(slot: number): void {
		if (this.isLocked(slot)) this.unlock(slot);
		else this.pin(slot);
	}

	/** Switches a filter's type and pins it, since the type is now the user's choice. The
	 *  others settle around it. */
	setSlotType(slot: number, type: SlotType): void {
		if (!this.shown) return;
		const filter = { ...this.shown.filters[slot], type };
		this.pinAt(slot, filter);
		// A shelf has a smaller Q range, so pull the filter inside it.
		if (!this.session) this.setByHand(slot, {});
		if (this.byHand) this.finishByHand();
	}

	/** Puts `filter` in a slot and pins it there. */
	pinAt(slot: number, filter: Filter): void {
		if (!this.shown) return;
		const filters = [...this.shown.filters];
		filters[slot] = filter;
		this.solver.cancel();
		this.show({ ...this.shown, filters });
		this.upsertLock({ slot, ...filter });
		if (!this.byHand) this.solve({ kind: 'settle', start: { ...this.shown, filters } });
	}

	/** Applies a hand-edited profile. `sources[i]` is the old slot new slot i came from, or null
	 *  for an added one. Pins and the EQ on screen follow their slots. A reorder only needs a
	 *  settle. Other edits search again from where the filters are. `added`, when given, goes
	 *  in the new slot pinned, as a filter someone added by hand. */
	editProfile(profile: DeviceProfile, sources: (number | null)[], mode: 'settle' | 'full', added?: Filter): void {
		// The core turns down a device with no filters, but here that's just a device not set up yet.
		if (slotsOf(profile).length > 0) {
			try {
				checkProfile(JSON.stringify(profile));
			} catch (error) {
				this.fail(error);
				return;
			}
		}
		const newIndex = (slot: number) => sources.indexOf(slot);
		const locks = this.locks.filter((lock) => newIndex(lock.slot) >= 0).map((lock) => ({ ...lock, slot: newIndex(lock.slot) }));
		const selected = this.selectedSlot === null || newIndex(this.selectedSlot) < 0 ? null : newIndex(this.selectedSlot);
		const shown = this.shown;
		const slots = slotsOf(profile);
		const addedSlot = added ? sources.indexOf(null) : -1;
		const start: Progress | null = shown && {
			...shown,
			filters: sources.map((old, index) => (index === addedSlot && added ? added : old === null ? idleFilterFor(slots[index]) : shown.filters[old])),
		};
		if (added && addedSlot >= 0) locks.push(lockFor(addedSlot, added));
		if (start) {
			this.update({ profile }, { start, locks, then: mode === 'settle' ? 'settle' : 'search', selected });
			return;
		}
		this.update({ profile });
		this.locks = locks;
		this.selectedSlot = selected;
	}

	/** Where a new EQ starts a slot's filter, flat at 0 dB. */
	startingFilter(slot: number): Filter | undefined {
		return this.inputs.profile ? defaultFilters(slotsOf(this.inputs.profile))[slot] : undefined;
	}

	/** Puts one filter back where a new EQ starts it, unpinned. With Auto EQ on, the others
	 *  settle and may take it up again. */
	resetFilter(slot: number): void {
		const start = this.startingFilter(slot);
		if (!this.shown || !start) return;
		this.solver.cancel();
		this.locks = this.locks.filter((lock) => lock.slot !== slot);
		const filters = [...this.shown.filters];
		filters[slot] = start;
		this.show(this.aligned({ ...($state.snapshot(this.shown) as Progress), filters }));
		if (this.byHand) this.finishByHand();
		else this.settleFromShown();
	}

	/** Puts settings, filters and pins back exactly as they were, for undo. Nothing is solved. */
	restore(settings: Partial<Inputs>, filters: Filter[], locks: Lock[]): void {
		this.solver.cancel();
		this.selectedSlot = null;
		this.locks = locks;
		this.update(settings, { start: this.startFrom(filters), locks, then: 'keep' });
	}

	/** Puts every filter back at 0 dB where a new EQ starts it, with no pins and Auto EQ off. */
	resetFilters(): void {
		this.loadPreset([], []);
	}

	/** Loads a saved preset's filters, already in this software's slot order, with Auto EQ off
	 *  or, for a preset aimed at a target, on. No filters loads a flat EQ. Returns false when
	 *  they don't fit this software's slots, so the caller can place them as an imported preset
	 *  instead. Nothing is solved: the filters stay as saved until one is moved. */
	loadPreset(filters: Filter[], pinned: number[], autoEq = false): boolean {
		const profile = this.inputs.profile;
		if (!profile) return false;
		const slots = slotsOf(profile);
		// When the software lets slots switch type, Auto EQ may have switched some.
		const typeFits = (filter: Filter, slot: number) => filter.type === slots[slot].type || (profile.type_choices ?? []).includes(filter.type as SlotType);
		const fits = filters.length === slots.length && filters.every(typeFits);
		if (filters.length > 0 && !fits) return false;
		const locks = pinned.filter((slot) => slot < slots.length && filters[slot] && !isIdle(filters[slot])).map((slot) => lockFor(slot, filters[slot]));
		this.locks = locks;
		const start = filters.length > 0 ? this.spreadIdle(filters, profile) : defaultFilters(slots);
		this.update({ autoEq }, { start: this.startFrom(start), locks, then: 'keep' });
		return true;
	}

	/** Loads a preset file's text as the EQ, with every filter but those at 0 dB pinned and Auto EQ off. Slots it
	 *  leaves free spread out, the way a new EQ's do. Returns warnings about values the device
	 *  can't do. Throws if it can't be placed. */
	importPreset(text: string): string[] {
		const profile = this.inputs.profile;
		if (!profile) throw new Error('Pick EQ software first.');
		const placement = placePreset(text, $state.snapshot(profile) as typeof profile);
		const spread = defaultFilters(slotsOf(placement.profile));
		const locks = placement.locks.filter((lock) => !isIdle(placement.filters[lock.slot]));
		const pinnedSlots = new Set(locks.map((lock) => lock.slot));
		const filters = placement.filters.map((filter, slot) => (pinnedSlots.has(slot) ? filter : spread[slot]));
		this.update({ profile: placement.profile, autoEq: false }, { start: this.startFrom(filters), locks, then: 'keep' });
		return placement.warnings;
	}

	private startFrom(filters: Filter[]): Progress {
		return { stage: 'done', cost: 0, filters, offset_db: this.shown?.offset_db ?? 0 };
	}

	unlock(slot: number): void {
		this.locks = this.locks.filter((lock) => lock.slot !== slot);
		if (this.byHand) this.finishByHand();
		else this.settleFromShown();
	}

	unlockAll(): void {
		this.locks = [];
		if (this.byHand) this.finishByHand();
		else this.solveFromScratch();
	}

	/** A full search with the locks held and a new seed, so each press can land on a different
	 *  EQ. The EQ on screen isn't kept as a candidate, or it would win whenever it's the best
	 *  found so far. The seed shows in the constraints, so an EQ can be found again. */
	solveFromScratch(): void {
		const seed = Math.floor(Math.random() * SEED_RANGE);
		const shown = this.shown && ($state.snapshot(this.shown) as Progress);
		this.update({ seed }, shown ? { start: shown, locks: $state.snapshot(this.locks) as Lock[], then: 'fresh search' } : undefined);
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
