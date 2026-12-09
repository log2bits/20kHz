<script lang="ts">
	// A floating panel of performance numbers for finding slow spots, opened with Ctrl+Shift+D.
	// It only measures while it's open. Numbers a browser doesn't report show as a dash.
	import Icon from '../ui/Icon.svelte';
	import type { Player } from '../../lib/audio/player.svelte';
	import type { Studio } from '../../lib/studio.svelte';
	import { coreMemoryBytes } from '../../lib/core';
	import { debugReport } from '../../lib/debugReport';
	import type { Library } from '../../lib/library.svelte';
	import {
		FRAME_HISTORY,
		FrameMeter,
		LongFrameWatch,
		formatBytes,
		gpuName,
		heapStats,
		networkStats,
		storageStats,
		watchCpuPressure,
		type CpuPressure,
		type StorageStats,
	} from '../../lib/performanceStats';

	let { player, studio, library, workspace, onclose }: { player: Player; studio: Studio; library: Library; workspace: string; onclose: () => void } = $props();

	/** How long the button says it copied. */
	const COPIED_MS = 1500;
	let copied = $state(false);
	async function copyReport() {
		await navigator.clipboard.writeText(debugReport(library, studio, workspace, gpu));
		copied = true;
		setTimeout(() => (copied = false), COPIED_MS);
	}

	const REFRESH_MS = 250;
	const STORAGE_REFRESH_MS = 2000;
	const GRAPH_WIDTH = 256;
	const GRAPH_HEIGHT = 40;
	/** The graph's top is at least this, so a smooth 60 Hz sits low with room for spikes. */
	const GRAPH_MIN_TOP_MS = 33;
	const NONE = '-';

	const frames = new FrameMeter();
	const longFrames = new LongFrameWatch();
	const gpu = gpuName();
	let tick = $state(0);
	let storage = $state<StorageStats | null>(null);
	let pressure = $state<CpuPressure | null>(null);

	$effect(() => {
		frames.start();
		longFrames.start();
		const stopPressure = watchCpuPressure((state) => (pressure = state));
		const readStorage = () => void storageStats().then((stats) => (storage = stats));
		readStorage();
		const refresh = setInterval(() => tick++, REFRESH_MS);
		const storageRefresh = setInterval(readStorage, STORAGE_REFRESH_MS);
		return () => {
			frames.stop();
			longFrames.stop();
			stopPressure?.();
			clearInterval(refresh);
			clearInterval(storageRefresh);
		};
	});

	const snapshot = $derived.by(() => {
		void tick;
		return {
			frame: frames.stats(),
			long: longFrames.stats(),
			heap: heapStats(),
			core: coreMemoryBytes(),
			network: networkStats(),
			audio: player.audioStats,
			nodes: document.getElementsByTagName('*').length,
		};
	});

	const graph = $derived.by(() => {
		const frame = snapshot.frame;
		if (!frame) return null;
		const top = Math.max(GRAPH_MIN_TOP_MS, ...frame.history);
		const y = (ms: number) => GRAPH_HEIGHT - (ms / top) * GRAPH_HEIGHT;
		const step = GRAPH_WIDTH / (FRAME_HISTORY - 1);
		const start = FRAME_HISTORY - frame.history.length;
		return {
			points: frame.history.map((ms, index) => `${((start + index) * step).toFixed(1)},${y(ms).toFixed(1)}`).join(' '),
			refreshY: y(frame.refreshMs),
		};
	});

	const ms = (value: number) => `${value.toFixed(1)} ms`;
	const timing = $derived(studio.timing);

	const sections = $derived([
		{
			title: 'Frames',
			rows: [
				['Frame rate', snapshot.frame ? `${snapshot.frame.fps.toFixed(0)} fps` : NONE],
				['Average', snapshot.frame ? ms(snapshot.frame.averageMs) : NONE],
				['Worst, 1 s', snapshot.frame ? ms(snapshot.frame.worstMs) : NONE],
				[`Dropped, last ${FRAME_HISTORY}`, snapshot.frame ? String(snapshot.frame.dropped) : NONE],
				['Long frames, 10 s', snapshot.long ? String(snapshot.long.count) : NONE],
				['Longest', snapshot.long && snapshot.long.count > 0 ? ms(snapshot.long.longestMs) : NONE],
				['Blamed on', snapshot.long?.worstScript ?? NONE],
			],
		},
		{
			title: 'Memory',
			rows: [
				['JS heap', snapshot.heap ? `${formatBytes(snapshot.heap.usedBytes)} of ${formatBytes(snapshot.heap.limitBytes)}` : NONE],
				['Core memory', snapshot.core === null ? NONE : formatBytes(snapshot.core)],
				['Page elements', String(snapshot.nodes)],
			],
		},
		{
			title: 'Storage and network',
			rows: [
				['Stored', storage ? `${formatBytes(storage.usedBytes)} of ${formatBytes(storage.quotaBytes)}` : NONE],
				['Requests', String(snapshot.network.requests)],
				['Downloaded', formatBytes(snapshot.network.transferredBytes)],
			],
		},
		{
			title: 'Audio',
			rows: [
				['State', snapshot.audio?.state ?? 'not started'],
				['Sample rate', snapshot.audio ? `${snapshot.audio.sampleRate} Hz` : NONE],
				['Latency', snapshot.audio ? ms(snapshot.audio.latencySeconds * 1000) : NONE],
				['Filters playing', snapshot.audio ? String(snapshot.audio.filters) : NONE],
			],
		},
		{
			title: 'Last solve',
			rows: [
				['Total', timing ? ms(timing.totalMs) : NONE],
				['First result', timing?.firstReportMs != null ? ms(timing.firstReportMs) : NONE],
				['Steps', timing ? String(timing.steps) : NONE],
			],
		},
		{
			title: 'Device',
			rows: [
				['CPU cores', String(navigator.hardwareConcurrency || NONE)],
				['CPU pressure', pressure ?? NONE],
				['Pixel ratio', String(window.devicePixelRatio)],
				['GPU', gpu ?? NONE],
			],
		},
	]);
</script>

<div class="panel" role="dialog" aria-label="Performance">
	<div class="head">
		<span class="title">Performance</span>
		<button class="text-button" title="Copy the app's state as JSON, for a bug report. It names curves but leaves their points out." onclick={() => void copyReport()}>{copied ? 'Copied' : 'Copy debug info'}</button>
		<button class="bare-icon" aria-label="Close" title="Close, or press Ctrl+Shift+D" onclick={onclose}><Icon name="close" size={13} /></button>
	</div>
	<svg class="frame-graph" viewBox="0 0 {GRAPH_WIDTH} {GRAPH_HEIGHT}" preserveAspectRatio="none" aria-label="Frame times, last {FRAME_HISTORY} frames">
		{#if graph}
			<line class="refresh" x1="0" x2={GRAPH_WIDTH} y1={graph.refreshY} y2={graph.refreshY} />
			<polyline points={graph.points} />
		{/if}
	</svg>
	{#each sections as section (section.title)}
		<div class="section">{section.title}</div>
		<table>
			<tbody>
				{#each section.rows as [label, value] (label)}
					<tr><th>{label}</th><td title={value}>{value}</td></tr>
				{/each}
			</tbody>
		</table>
	{/each}
</div>

<style>
	.panel {
		position: fixed;
		top: 12px;
		right: 12px;
		z-index: 50;
		width: 300px;
		max-height: calc(100vh - 24px);
		overflow-y: auto;
		padding: 10px 12px 12px;
		background: var(--surface-1);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-floating);
		box-shadow: var(--shadow-floating);
		font-size: var(--size-small);
	}
	.head {
		display: flex;
		align-items: center;
		margin-bottom: 8px;
	}
	.title {
		flex: 1;
		font-size: var(--size-heading);
		font-weight: 600;
	}
	.frame-graph {
		display: block;
		width: 100%;
		height: 40px;
		background: var(--surface-0);
		border-radius: var(--radius-control);
	}
	.frame-graph polyline {
		fill: none;
		stroke: var(--accent);
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
	}
	.frame-graph .refresh {
		stroke: var(--line-strong);
		stroke-dasharray: 3 3;
		vector-effect: non-scaling-stroke;
	}
	.section {
		margin: 10px 0 2px;
		color: var(--text-quiet);
		font-size: var(--size-caption);
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}
	th {
		width: 42%;
		padding: 2px 0;
		text-align: left;
		font-weight: 400;
		color: var(--text-quiet);
	}
	td {
		padding: 2px 0;
		text-align: right;
		font-family: var(--font-numbers);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>
