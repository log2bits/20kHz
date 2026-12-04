import type { Lock, Progress, Solution, SolveRequest } from './types';

/** `full` searches from scratch. `settle` only polishes `start`, for letting go of a drag. */
export type SolveMode = { kind: 'full'; warmStart: Progress | null } | { kind: 'settle'; start: Progress };

export type ToWorker =
	| { type: 'solve'; id: number; request: SolveRequest; locks: Lock[]; mode: SolveMode }
	| { type: 'cancel'; id: number };

export type FromWorker =
	| { type: 'progress'; id: number; reports: Progress[]; elapsedMs: number }
	| { type: 'done'; id: number; solution: Solution; final: Progress; elapsedMs: number; steps: number }
	| { type: 'error'; id: number; message: string };
