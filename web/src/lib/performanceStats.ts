// What the performance panel reads. Some of it only Chrome reports, and those come back null
// elsewhere. Nothing here runs until the panel opens.

/** Frame times kept for the graph, about four seconds at 60 Hz. */
export const FRAME_HISTORY = 240;
/** A frame this many times the usual one missed at least one refresh. */
const DROPPED_FRAME_RATIO = 1.5;
/** Long frames are counted over this window. */
const LONG_FRAME_WINDOW_MS = 10_000;
/** Browsers keep 250 request timings by default, which the library's measurements pass quickly. */
const RESOURCE_TIMINGS_KEPT = 5000;

// Set as the app loads, so the request count covers everything since.
if (typeof performance !== 'undefined') performance.setResourceTimingBufferSize(RESOURCE_TIMINGS_KEPT);

export interface FrameStats {
	fps: number;
	averageMs: number;
	worstMs: number;
	/** The screen's refresh interval, read as the median frame. */
	refreshMs: number;
	dropped: number;
	/** Oldest first, for the graph. */
	history: number[];
}

/** Times every animation frame while it runs. */
export class FrameMeter {
	private times = new Float64Array(FRAME_HISTORY);
	private count = 0;
	private last = 0;
	private frame = 0;

	start(): void {
		const tick = (now: number) => {
			if (this.last > 0) this.times[this.count++ % FRAME_HISTORY] = now - this.last;
			this.last = now;
			this.frame = requestAnimationFrame(tick);
		};
		this.frame = requestAnimationFrame(tick);
	}

	stop(): void {
		cancelAnimationFrame(this.frame);
	}

	stats(): FrameStats | null {
		const kept = Math.min(this.count, FRAME_HISTORY);
		if (kept === 0) return null;
		const history = Array.from({ length: kept }, (_, index) => this.times[(this.count - kept + index) % FRAME_HISTORY]);
		const lastSecond: number[] = [];
		let spent = 0;
		for (let index = history.length - 1; index >= 0 && spent < 1000; index--) {
			spent += history[index];
			lastSecond.push(history[index]);
		}
		const refreshMs = [...history].sort((a, b) => a - b)[history.length >> 1];
		return {
			fps: (lastSecond.length * 1000) / spent,
			averageMs: spent / lastSecond.length,
			worstMs: Math.max(...lastSecond),
			refreshMs,
			dropped: history.filter((time) => time > refreshMs * DROPPED_FRAME_RATIO).length,
			history,
		};
	}
}

export interface LongFrameStats {
	count: number;
	longestMs: number;
	/** The script that ran longest in the longest frame, when the browser names it. */
	worstScript: string | null;
}

interface LongAnimationFrame extends PerformanceEntry {
	scripts: { duration: number; sourceURL: string; sourceFunctionName: string }[];
}

/** Frames that blocked the page for over 50 ms, which only Chrome reports. */
export class LongFrameWatch {
	readonly supported = typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes.includes('long-animation-frame');
	private entries: LongAnimationFrame[] = [];
	private observer: PerformanceObserver | null = null;

	start(): void {
		if (!this.supported) return;
		this.observer = new PerformanceObserver((list) => this.entries.push(...(list.getEntries() as LongAnimationFrame[])));
		this.observer.observe({ type: 'long-animation-frame' });
	}

	stop(): void {
		this.observer?.disconnect();
	}

	stats(): LongFrameStats | null {
		if (!this.supported) return null;
		const since = performance.now() - LONG_FRAME_WINDOW_MS;
		this.entries = this.entries.filter((entry) => entry.startTime >= since);
		const longest = this.entries.reduce<LongAnimationFrame | null>((worst, entry) => (!worst || entry.duration > worst.duration ? entry : worst), null);
		const script = longest?.scripts.reduce<LongAnimationFrame['scripts'][number] | null>((worst, each) => (!worst || each.duration > worst.duration ? each : worst), null);
		return {
			count: this.entries.length,
			longestMs: longest?.duration ?? 0,
			worstScript: script ? `${script.sourceFunctionName || 'anonymous'} in ${script.sourceURL.split('/').pop()?.split('?')[0] || 'page'}` : null,
		};
	}
}

export interface HeapStats {
	usedBytes: number;
	limitBytes: number;
}

/** The JS heap, which only Chrome reports, rounded for privacy. */
export function heapStats(): HeapStats | null {
	const memory = (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
	return memory ? { usedBytes: memory.usedJSHeapSize, limitBytes: memory.jsHeapSizeLimit } : null;
}

export interface StorageStats {
	usedBytes: number;
	quotaBytes: number;
}

/** Everything this site keeps in the browser: storage, IndexedDB and caches. */
export async function storageStats(): Promise<StorageStats | null> {
	if (!navigator.storage?.estimate) return null;
	const { usage, quota } = await navigator.storage.estimate();
	return { usedBytes: usage ?? 0, quotaBytes: quota ?? 0 };
}

export interface NetworkStats {
	requests: number;
	/** Bytes over the wire. Files from the cache count as 0. */
	transferredBytes: number;
}

export function networkStats(): NetworkStats {
	const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
	return { requests: resources.length, transferredBytes: resources.reduce((sum, resource) => sum + resource.transferSize, 0) };
}

/** The graphics card's name as WebGL reports it. */
export function gpuName(): string | null {
	const gl = document.createElement('canvas').getContext('webgl2');
	if (!gl) return null;
	const info = gl.getExtension('WEBGL_debug_renderer_info');
	const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : null;
	gl.getExtension('WEBGL_lose_context')?.loseContext();
	return name;
}

export type CpuPressure = 'nominal' | 'fair' | 'serious' | 'critical';

interface PressureRecord {
	state: CpuPressure;
}
type PressureObserverClass = new (callback: (records: PressureRecord[]) => void) => { observe(source: 'cpu'): Promise<void>; disconnect(): void };

/** Watches how hard the CPU is working, as a rough state, which only Chrome reports. Returns a stop function. */
export function watchCpuPressure(onchange: (state: CpuPressure) => void): (() => void) | null {
	const Observer = (globalThis as { PressureObserver?: PressureObserverClass }).PressureObserver;
	if (!Observer) return null;
	const observer = new Observer((records) => onchange(records[records.length - 1].state));
	observer.observe('cpu').catch(() => {});
	return () => observer.disconnect();
}

export function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
	if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
	return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}
