import type { Lock, Progress, Solution, SolveRequest } from './types';

export type ToWorker =
	| { type: 'solve'; id: number; request: SolveRequest; locks: Lock[]; warmStart: Progress | null }
	| { type: 'cancel'; id: number };

export type FromWorker =
	| { type: 'progress'; id: number; reports: Progress[]; elapsedMs: number }
	| { type: 'done'; id: number; solution: Solution; final: Progress; elapsedMs: number; steps: number }
	| { type: 'error'; id: number; message: string };
