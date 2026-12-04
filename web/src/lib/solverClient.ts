// Talks to the solver worker. Only the newest solve's messages get through, so a solve
// started by a drag never shows reports from the one it replaced.

import type { FromWorker, ToWorker } from './solverMessages';
import type { Lock, Progress, Solution, SolveRequest } from './types';

export interface SolveHandlers {
	onProgress: (reports: Progress[], elapsedMs: number) => void;
	onDone: (solution: Solution, final: Progress, elapsedMs: number, steps: number) => void;
	onError: (message: string) => void;
}

export class SolverClient {
	private worker = new Worker(new URL('../workers/solver.worker.ts', import.meta.url), { type: 'module' });
	private currentId = 0;
	private handlers: SolveHandlers | null = null;

	constructor() {
		this.worker.onmessage = (event: MessageEvent<FromWorker>) => this.receive(event.data);
	}

	solve(request: SolveRequest, locks: Lock[], warmStart: Progress | null, handlers: SolveHandlers): void {
		this.currentId += 1;
		this.handlers = handlers;
		// Svelte state is wrapped in proxies, which can't be cloned into a worker message.
		const plain = JSON.parse(JSON.stringify({ request, locks, warmStart }));
		this.send({ type: 'solve', id: this.currentId, ...plain });
	}

	cancel(): void {
		this.send({ type: 'cancel', id: this.currentId });
		this.currentId += 1;
		this.handlers = null;
	}

	private send(message: ToWorker): void {
		this.worker.postMessage(message);
	}

	private receive(message: FromWorker): void {
		if (message.id !== this.currentId || !this.handlers) return;
		const handlers = this.handlers;
		if (message.type === 'progress') handlers.onProgress(message.reports, message.elapsedMs);
		if (message.type === 'done') {
			this.handlers = null;
			handlers.onDone(message.solution, message.final, message.elapsedMs, message.steps);
		}
		if (message.type === 'error') {
			this.handlers = null;
			handlers.onError(message.message);
		}
	}
}
