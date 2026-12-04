// Runs one solve at a time in short slices, posting every progress report back. Between
// slices it yields, so a cancel or a newer solve gets in within a few milliseconds.

import init, { Solve } from '../wasm/eq_wasm.js';
import type { FromWorker, ToWorker } from '../lib/solverMessages';
import type { Progress } from '../lib/types';

/** Work this long before yielding to the message queue. */
const SLICE_MS = 8;

interface Running {
	id: number;
	solve: Solve;
	startedAt: number;
	steps: number;
}

let running: Running | null = null;
const ready = init();
// A MessageChannel yields without the 4 ms clamp nested setTimeout calls get.
const yielder = new MessageChannel();
yielder.port1.onmessage = runSlice;

function post(message: FromWorker): void {
	self.postMessage(message);
}

function stopRunning(): void {
	running?.solve.free();
	running = null;
}

function runSlice(): void {
	const job = running;
	if (!job) return;
	const sliceEnd = performance.now() + SLICE_MS;
	const reports: Progress[] = [];
	try {
		while (!job.solve.is_done() && performance.now() < sliceEnd) {
			reports.push(...(JSON.parse(job.solve.steps(1)) as Progress[]));
			job.steps += 1;
		}
		const elapsedMs = performance.now() - job.startedAt;
		if (!job.solve.is_done()) {
			if (reports.length > 0) post({ type: 'progress', id: job.id, reports, elapsedMs });
			yielder.port2.postMessage(null);
			return;
		}
		// The last report is the snapped answer, sent with the solution instead.
		const final = reports.pop() as Progress;
		if (reports.length > 0) post({ type: 'progress', id: job.id, reports, elapsedMs });
		post({ type: 'done', id: job.id, solution: JSON.parse(job.solve.solution()), final, elapsedMs, steps: job.steps });
	} catch (error) {
		post({ type: 'error', id: job.id, message: String(error instanceof Error ? error.message : error) });
	}
	stopRunning();
}

self.onmessage = async (event: MessageEvent<ToWorker>) => {
	const message = event.data;
	await ready;
	if (message.type === 'cancel') {
		if (running?.id === message.id) stopRunning();
		return;
	}
	stopRunning();
	try {
		const startedAt = performance.now();
		const request = JSON.stringify(message.request);
		const locks = JSON.stringify(message.locks);
		const mode = message.mode;
		const solve =
			mode.kind === 'settle'
				? Solve.settle(request, locks, JSON.stringify(mode.start))
				: new Solve(request, locks, mode.warmStart ? JSON.stringify(mode.warmStart) : '');
		running = { id: message.id, solve, startedAt, steps: 0 };
		runSlice();
	} catch (error) {
		post({ type: 'error', id: message.id, message: String(error instanceof Error ? error.message : error) });
	}
};
