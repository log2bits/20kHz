// App state and what the user can do with it: load inputs, run Auto EQ, move filters by hand.

import { checkProfile, placePreset, preview, Session } from './core';
import { defaultFilters, idleFilterFor, rangeMax, rangeMin, slotsOf } from './profileEdit';
import { loudnessChangeDb } from './loudness';
import { buildRequest, DEFAULT_FIT_LIMITS, DEFAULT_VOLUME, withDomain, type Inputs } from './request';
import { SolverClient } from './solverClient';
import type { SolveMode } from './solverMessages';
import type { DeviceProfile, EqCurves, Filter, Preview, ValueRange, Progress, Report, Solution, SlotType, SolveRequest, Stage } from './types';

const DEFAULT_SAMPLE_RATE = 48000;

/** Matches eq-core: less gain than this does nothing audible. */
const IDLE_GAIN_DB = 0.05;

export function isIdle(filter: Filter): boolean {
	return Math.abs(filter.gain) < IDLE_GAIN_DB;
}

/** An EQ to carry into a new request: the filters already in the new slot order. */
interface Carry {
	start: Progress;
	selected?: number | null;
}

/** The solver takes filters to hold where they are. Nothing's held: Auto EQ fits every filter. */
const NO_LOCKS: [] = [];

/** Manual: there's a goal, and the filters are only moved by hand until Auto EQ runs. Solved:
 *  Auto EQ just placed them. */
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
	};
}

function waitingMessage(inputs: Inputs, missing: string[]): string {
	if (!inputs.measurement) return 'Choose a headphone to EQ.';
	if (missing.includes('some filters')) return 'Choose EQ software, or add a filter by hand.';
	const goal = missing.filter((item) => item !== 'a device profile');
	if (goal.length === 0) return `Still needs ${missing.join(', ')}.`;
	return 'Choose a target to run Auto EQ. You can still move filters by hand.';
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
	solution = $state<Solution | null>(null);
	selectedSlot = $state<number | null>(null);
	timing = $state<Timing | null>(null);
	/** The EQ on screen as it plays: its filters and the preamp it'll export with. */
	readonly heard = $derived(this.shown ? { filters: this.shown.filters, preamp: this.preamp() } : null);
	/** The measurement and filters drawn while there's no goal, so nothing to solve. */
	preview = $state.raw<Preview | null>(null);

	/** True once Auto EQ has placed the filters on screen, since they were last loaded. */
	solved = $state(false);
	/** Null until the inputs are complete. Without one, filters are only moved by hand. */
	request = $state.raw<SolveRequest | null>(null);
	private requestKey = '';
	private session: Session | null = null;
	private solver = new SolverClient();
	private solveStartedAt = 0;
	private firstReportMs: number | null = null;
	private drawQueued = false;
	private reportCount = 0;

	/** Applies a change to the inputs. Nothing is solved: the filters stay where they are, lined
	 *  up with the new goal if there is one, until Auto EQ is pressed. `carry` is the EQ when the
	 *  caller remapped it to a new device or put it back. */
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
		this.solver.cancel();
		this.selectedSlot = carry?.selected ?? null;
		if (!sameRequest) {
			this.requestKey = key;
			this.session?.free();
			this.session = null;
		}
		if (carry) this.shown = carry.start;
		else if (profileChanged) {
			this.shown = inputs.profile ? { stage: 'done', cost: 0, filters: defaultFilters(slotsOf(inputs.profile)), offset_db: 0 } : null;
			this.solved = false;
		}
		this.clearResults();
		if ('missing' in built) {
			this.request = null;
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
		this.status = 'manual';
		this.message = '';
		if (this.shown) this.shown = this.aligned($state.snapshot(this.shown) as Progress);
		this.refreshReport();
		this.drawShown();
	}

	/** Fits every filter to the target once, from scratch, then leaves them to move by hand.
	 *  The filters it doesn't use spread out as spare ones to drag. */
	runAutoEq(): void {
		if (!this.request || this.status === 'solving') return;
		this.selectedSlot = null;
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

	/** Auto EQ parks the filters it doesn't use at one end. By hand they're spare filters to
	 *  drag, so each one at 0 dB goes back where a new EQ starts it. */
	private spreadIdle(filters: Filter[], profile: DeviceProfile): Filter[] {
		const spread = defaultFilters(slotsOf(profile));
		return filters.map((filter, slot) => (isIdle(filter) && spread[slot] ? spread[slot] : filter));
	}

	/** `progress` at the level that lines it up with the target, when there's a target. */
	private aligned(progress: Progress): Progress {
		return this.session ? this.session.align(progress, NO_LOCKS) : progress;
	}

	/** The statistics for the EQ on screen, when there's a goal to measure it against. */
	private refreshReport(): void {
		if (!this.session || !this.shown) return;
		try {
			this.report = this.session.report($state.snapshot(this.shown) as Progress, NO_LOCKS);
		} catch (error) {
			this.fail(error);
		}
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

	/** Solves, streaming every step onto the graphs. */
	private solve(mode: SolveMode): void {
		if (!this.request) return;
		this.status = 'solving';
		this.message = '';
		this.reportCount = 0;
		this.solveStartedAt = performance.now();
		this.firstReportMs = null;
		this.solver.solve(this.request, NO_LOCKS, $state.snapshot(mode) as SolveMode, {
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
				this.solved = true;
				this.timing = {
					totalMs: performance.now() - this.solveStartedAt,
					firstReportMs: this.firstReportMs,
					steps,
					reports: this.reportCount,
				};
				const profile = this.inputs.profile;
				this.show(profile ? { ...final, filters: this.spreadIdle(final.filters, profile) } : final);
			},
			onError: (message) => this.fail(message),
		});
	}

	/** The answer lists filters in a new order. Moves the selection to match. */
	private renumber(slotOrder: number[]): void {
		const newIndex = (slot: number) => slotOrder.indexOf(slot);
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
			this.curves = this.session.curves($state.snapshot(this.shown) as Progress, NO_LOCKS);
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

	/** Moves a filter by hand, kept inside its slot's limits. */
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

	/** Matches the core: with no preamp to make room, avoiding clipping means filters only cut. */
	get cutsOnly(): boolean {
		const profile = this.inputs.profile;
		return !!profile && this.inputs.volume === 'avoid_clipping' && !profile.preamp;
	}

	/** A filter handle or table knob was grabbed, moved or let go. A running Auto EQ stops, so
	 *  it doesn't move the filters under the pointer. */
	drag(slot: number, phase: 'start' | 'move' | 'end', frequency: number, gain: number, q?: number): void {
		if (!this.shown) return;
		this.selectedSlot = slot;
		if (phase === 'start') {
			this.stopSolving();
			this.status = 'dragging';
		} else this.setByHand(slot, { frequency, gain, q: q ?? this.shown.filters[slot].q });
		if (phase === 'end') this.finishByHand();
	}

	/** Mouse wheel on a handle: widen or narrow that filter. */
	wheelQ(slot: number, factor: number): void {
		const filter = this.shown?.filters[slot];
		if (!filter) return;
		this.stopSolving();
		this.setByHand(slot, { q: filter.q * factor });
		if (this.status !== 'dragging') this.finishByHand();
	}

	/** Typed values from the filter table. */
	setFilter(slot: number, values: { frequency: number; gain: number; q: number }): void {
		if (!this.shown) return;
		this.stopSolving();
		this.setByHand(slot, values);
		this.finishByHand();
	}

	/** Switches a filter's type. A shelf has a smaller Q range, so it's pulled inside it. */
	setSlotType(slot: number, type: SlotType): void {
		const filter = this.shown?.filters[slot];
		if (!filter) return;
		this.placeAt(slot, { ...filter, type });
		this.setByHand(slot, {});
		this.finishByHand();
	}

	/** Puts `filter` in a slot, as one added by hand. */
	placeAt(slot: number, filter: Filter): void {
		if (!this.shown) return;
		this.stopSolving();
		const filters = [...this.shown.filters];
		filters[slot] = filter;
		this.show(this.aligned({ ...($state.snapshot(this.shown) as Progress), filters }));
		this.finishByHand();
	}

	/** Stops a running Auto EQ where it got to. */
	private stopSolving(): void {
		if (this.status !== 'solving') return;
		this.solver.cancel();
		this.status = this.session ? 'manual' : 'waiting';
	}

	/** Applies a hand-edited profile. `sources[i]` is the old slot new slot i came from, or null
	 *  for an added one. The EQ on screen follows its slots. `added`, when given, goes in the new
	 *  slot, as a filter someone added by hand. */
	editProfile(profile: DeviceProfile, sources: (number | null)[], added?: Filter): void {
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
		const selected = this.selectedSlot === null || newIndex(this.selectedSlot) < 0 ? null : newIndex(this.selectedSlot);
		const shown = this.shown;
		const slots = slotsOf(profile);
		const addedSlot = added ? sources.indexOf(null) : -1;
		const start: Progress | null = shown && {
			...shown,
			filters: sources.map((old, index) => (index === addedSlot && added ? added : old === null ? idleFilterFor(slots[index]) : shown.filters[old])),
		};
		if (start) {
			this.update({ profile }, { start, selected });
			return;
		}
		this.update({ profile });
		this.selectedSlot = selected;
	}

	/** Sets one filter's gain to 0 dB, keeping its type, frequency and Q. */
	resetFilter(slot: number): void {
		const filter = this.shown?.filters[slot];
		if (!filter) return;
		this.placeAt(slot, { ...($state.snapshot(filter) as Filter), gain: 0 });
	}

	/** Puts settings and filters back exactly as they were, for undo. Nothing is solved. */
	restore(settings: Partial<Inputs>, filters: Filter[]): void {
		this.solver.cancel();
		this.update(settings, { start: this.startFrom(filters) });
	}

	/** Puts every filter back at 0 dB where a new EQ starts it. */
	resetFilters(): void {
		this.loadPreset([]);
	}

	/** Loads a saved preset's filters, already in this software's slot order. No filters loads a
	 *  flat EQ. Returns false when they don't fit this software's slots, so the caller can place
	 *  them as an imported preset instead. Nothing is solved: the filters stay as saved. */
	loadPreset(filters: Filter[]): boolean {
		const profile = this.inputs.profile;
		if (!profile) return false;
		const slots = slotsOf(profile);
		// When the software lets slots switch type, Auto EQ may have switched some.
		const typeFits = (filter: Filter, slot: number) => filter.type === slots[slot].type || (profile.type_choices ?? []).includes(filter.type as SlotType);
		const fits = filters.length === slots.length && filters.every(typeFits);
		if (filters.length > 0 && !fits) return false;
		const start = filters.length > 0 ? this.spreadIdle(filters, profile) : defaultFilters(slots);
		this.solved = false;
		this.update({}, { start: this.startFrom(start) });
		return true;
	}

	/** Loads a preset file's text as the EQ. Slots it leaves free spread out, the way a new EQ's
	 *  do. Returns warnings about values the device can't do. Throws if it can't be placed. */
	importPreset(text: string): string[] {
		const profile = this.inputs.profile;
		if (!profile) throw new Error('Pick EQ software first.');
		const placement = placePreset(text, $state.snapshot(profile) as typeof profile);
		const spread = defaultFilters(slotsOf(placement.profile));
		// The core marks the slots the file's filters went in.
		const placed = new Set(placement.locks.filter((lock) => !isIdle(placement.filters[lock.slot])).map((lock) => lock.slot));
		const filters = placement.filters.map((filter, slot) => (placed.has(slot) ? filter : spread[slot]));
		this.solved = false;
		this.update({ profile: placement.profile }, { start: this.startFrom(filters) });
		return placement.warnings;
	}

	private startFrom(filters: Filter[]): Progress {
		return { stage: 'done', cost: 0, filters, offset_db: this.shown?.offset_db ?? 0 };
	}
}
