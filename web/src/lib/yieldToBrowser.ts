// Long jobs done a slice at a time, so frames keep drawing and the pointer keeps moving while
// they run. A slice works for a few ms, then waits for the next frame to be drawn.

/** How long a slice works before letting a frame draw: well under a 120 Hz frame. */
const SLICE_MS = 6;
/** How long to wait for a frame in a hidden tab, where frames don't come. */
const HIDDEN_WAIT_MS = 50;

/** Past this since a slice started, work is taken as a new task. */
const NEW_TASK_MS = 100;

let sliceStart = performance.now();

/** Resolves just after the next frame is drawn. */
export function afterNextFrame(): Promise<void> {
	return new Promise((resolve) => {
		let done = false;
		const finish = () => {
			if (done) return;
			done = true;
			clearTimeout(fallback);
			sliceStart = performance.now();
			resolve();
		};
		const fallback = setTimeout(finish, HIDDEN_WAIT_MS);
		requestAnimationFrame(() => {
			// The frame draws once this callback returns, so the work goes on after it.
			const channel = new MessageChannel();
			channel.port1.onmessage = finish;
			channel.port2.postMessage(null);
		});
	});
}

/** Lets a frame draw if the work since the last one has run past a slice. */
export function yieldToBrowser(): Promise<void> | void {
	if (performance.now() - sliceStart > SLICE_MS) return afterNextFrame();
}

/** Runs `each` over `items` a batch at a time, letting frames draw between batches as needed. */
export async function inBatches<Item, Out>(items: readonly Item[], size: number, each: (batch: readonly Item[]) => Out[]): Promise<Out[]> {
	const out: Out[] = [];
	// Long after the last slice, this is a new task: its slice starts now.
	if (performance.now() - sliceStart > NEW_TASK_MS) sliceStart = performance.now();
	for (let start = 0; start < items.length; start += size) {
		if (start > 0) await yieldToBrowser();
		out.push(...each(items.slice(start, start + size)));
	}
	return out;
}
