<script lang="ts">
	// One of your files in the Library. + puts it on the graph, and the trash deletes it from My
	// files. A curve on the graph stays there when its file goes.
	// Hovering it opens its card: how it sounds and where it came from.
	import Icon from '../ui/Icon.svelte';
	import Swatch from '../ui/Swatch.svelte';
	import CurveCard from './CurveCard.svelte';
	import { curveScore } from './curveScore';
	import { StatsHover } from './statsHover.svelte';
	import type { IconName } from '../ui/icons';
	import type { FileOrigin, MyFile } from '../../lib/myFiles.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { Sources } from '../../lib/sources.svelte';

	let { file, library, sources }: { file: MyFile; library: Library; sources: Sources } = $props();

	const ORIGINS: Record<FileOrigin, { icon: IconName; word: string }> = {
		file: { icon: 'file', word: 'Added' },
		measured: { icon: 'microphone', word: 'Measured' },
		digitized: { icon: 'trace', word: 'Digitized' },
	};
	const DATE = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

	const onGraph = $derived(sources.fileOnGraph(file));
	const origin = $derived(ORIGINS[file.origin]);
	let row = $state<HTMLElement | null>(null);
	const stats = new StatsHover();
	/** Only worked out while the card shows, since ranking a file off the graph guesses its DF. */
	const rank = $derived(stats.open && !file.target ? curveScore(library, sources, file.source, onGraph) : null);
	const note = $derived(`${origin.word} ${DATE.format(file.added)}${onGraph ? ', on the graph' : ''}.`);
</script>

<div
	bind:this={row}
	class="list-row action file"
	role="listitem"
	onpointerenter={stats.enter}
	onpointerleave={stats.leave}
	onfocusin={stats.enter}
	onfocusout={stats.leave}
>
	<span class="lead">
		{#if onGraph}<Swatch color={library.colorOf(onGraph)} dashed={file.target} />{:else}<Icon name={origin.icon} size={14} />{/if}
	</span>
	<span class="label">{file.name}</span>
	<button class="bare-icon on-hover" aria-label="Delete {file.name} from My files" title="Delete from My files" onclick={() => sources.myFiles.remove(file.id)}><Icon name="trash" size={14} /></button>
	{#if onGraph}
		<span class="add-space"></span>
	{:else}
		<button class="bare-icon add" aria-label="Add {file.name} to the graph" onclick={() => sources.addFile(file)}><Icon name="plus" size={14} /></button>
	{/if}
</div>
<CurveCard name={file.name} {note} score={rank?.score ?? null} unranked={file.target ? "It's a target, so it isn't ranked." : (rank?.unranked ?? '')} anchor={row} hover={stats} />

<style>
	.lead {
		width: 16px;
		display: flex;
		justify-content: center;
		flex: none;
		color: var(--text-quiet);
	}
	.label {
		flex: 1;
	}
</style>
