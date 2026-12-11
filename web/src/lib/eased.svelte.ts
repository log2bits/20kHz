// Lists of numbers that ease toward where they're headed, a frame at a time. Each key eases on
// its own, so changing one curve's style doesn't restart another's. Easing closes a fixed
// share of the gap each moment, which starts quick and settles gently, and a new target
// mid-ease just carries on from where things are.

/** After this long a value is about two thirds of the way to its target. */
const TIME_CONSTANT_MS = 50;
/** The most time one frame counts for. A frame that comes late, after a long stretch of work,
 *  moves things this far and no further, so the rest of the ease still shows. */
const LONGEST_FRAME_MS = 20;
/** Closer than this and a value just lands. */
const CLOSE_ENOUGH = 0.001;

const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export class EasedNumbers {
	current = $state.raw<ReadonlyMap<string, number[]>>(new Map());
	#targets: ReadonlyMap<string, number[]> = new Map();
	#frame: number | null = null;
	#lastTime = 0;

	/** Heads every key toward its target. A key seen for the first time starts from `from`,
	 *  or right at its target. Keys left out are dropped. */
	aim(targets: ReadonlyMap<string, number[]>, from?: (key: string, target: number[]) => number[]): void {
		const starts = new Map<string, number[]>();
		for (const [key, target] of targets) {
			const start = this.current.get(key) ?? from?.(key, target) ?? target;
			starts.set(key, start.length === target.length ? start : target);
		}
		this.#targets = targets;
		this.current = reducedMotion ? targets : starts;
		if (!reducedMotion && this.#frame === null) {
			this.#lastTime = performance.now();
			this.#frame = requestAnimationFrame(this.#step);
		}
	}

	#step = (time: number): void => {
		const share = 1 - Math.exp(-Math.min(LONGEST_FRAME_MS, Math.max(0, time - this.#lastTime)) / TIME_CONSTANT_MS);
		this.#lastTime = time;
		let moving = false;
		const next = new Map<string, number[]>();
		for (const [key, target] of this.#targets) {
			const now = this.current.get(key) ?? target;
			next.set(
				key,
				target.map((goal, index) => {
					const value = now[index];
					if (!Number.isFinite(goal) || !Number.isFinite(value) || Math.abs(goal - value) < CLOSE_ENOUGH) return goal;
					moving = true;
					return value + (goal - value) * share;
				}),
			);
		}
		this.current = next;
		this.#frame = moving ? requestAnimationFrame(this.#step) : null;
	};
}
