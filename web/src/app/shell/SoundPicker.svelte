<script lang="ts">
	// The floating list of everything the player can play, opened from the player dock. Search
	// and the group filter narrow it. Picking a sound plays it and closes the list.
	import Icon from '../ui/Icon.svelte';
	import Popover from '../ui/Popover.svelte';
	import Segmented from '../ui/Segmented.svelte';
	import Switch from '../ui/Switch.svelte';
	import { GROUP_NAMES, keyOf, soundsOf, type Sound, type SoundGroup } from '../../lib/audio/soundList';
	import type { Player } from '../../lib/audio/player.svelte';
	import { clock } from './clock';

	let { player, open = $bindable(false), anchor, onaddfile }: { player: Player; open?: boolean; anchor: Element | null; onaddfile: () => void } = $props();

	type Filter = 'all' | SoundGroup;
	const FILTERS: { value: Filter; label: string }[] = [
		{ value: 'all', label: 'All' },
		{ value: 'music', label: 'Music' },
		{ value: 'inputs', label: 'Inputs' },
		{ value: 'files', label: 'Files' },
	];
	const GROUP_ORDER: SoundGroup[] = ['inputs', 'music', 'files'];
	const PANEL_WIDTH = 320;

	let query = $state('');
	let filter = $state<Filter>('all');
	let searchInput = $state<HTMLInputElement | null>(null);

	const playingKey = $derived(keyOf(player.source));
	const shown = $derived.by(() => {
		const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
		return soundsOf(player).filter((sound) => (filter === 'all' || sound.group === filter) && words.every((word) => `${sound.title} ${sound.subtitle}`.toLowerCase().includes(word)));
	});
	/** The files group always shows when it's in view, for its add row. */
	const groups = $derived(GROUP_ORDER.filter((group) => (filter === 'all' || filter === group) && (group === 'files' || shown.some((sound) => sound.group === group))));

	$effect(() => {
		if (open) searchInput?.focus();
	});

	function pick(sound: Sound) {
		if (!sound.source) return;
		player.choose(sound.source);
		if (!player.playing) void player.play();
		open = false;
	}
</script>

<Popover bind:open {anchor} side="right-up" width={PANEL_WIDTH} label="Player" title="Player">
	<div class="stack">
	<input bind:this={searchInput} class="search field-box" type="search" placeholder="Search sounds" aria-label="Search sounds" bind:value={query} />
	<div class="filters"><Segmented value={filter} choices={FILTERS} label="Show" onchange={(value) => (filter = value)} /></div>
	<div class="list stack" role="listbox" aria-label="Sounds">
		{#each groups as group (group)}
			<div class="caption-row group">
				<span>{GROUP_NAMES[group]}</span>
				{#if group === 'music' && player.tracks.length > 0}
					<Switch checked={player.lossless} label="Lossless" onchange={(on) => player.setLossless(on)}>
						<span class="quiet" title="Streams FLAC instead of AAC at 256 kbps. About five times the download.">Lossless</span>
					</Switch>
				{/if}
			</div>
			{#each shown.filter((sound) => sound.group === group) as sound (sound.key)}
				<button class="sound list-row" class:picked={sound.key === playingKey} role="option" aria-selected={sound.key === playingKey} disabled={!sound.source} title={sound.unavailable ? sound.subtitle : undefined} onclick={() => pick(sound)}>
					{#if sound.cover}
						<img class="art" src={sound.cover} alt="" />
					{:else}
						<span class="art icon"><Icon name={sound.icon} size={13} /></span>
					{/if}
					<span class="words">
						<span class="name">{sound.title}</span>
						<!-- A row that can't play here has its tag instead, with this in its tooltip. -->
						{#if !sound.unavailable}<span class="quiet">{sound.subtitle}</span>{/if}
					</span>
					{#if sound.unavailable}
						<span class="tag">{sound.unavailable}</span>
					{:else if sound.seconds}
						<span class="numbers quiet">{clock(sound.seconds)}</span>
					{/if}
				</button>
			{/each}
			{#if group === 'files'}
				<button class="sound list-row" onclick={onaddfile}>
					<span class="art icon"><Icon name="plus" size={13} /></span>
					<span class="words"><span class="name">Add a sound file</span><span class="quiet">Or drop one anywhere</span></span>
				</button>
			{/if}
		{/each}
		{#if groups.length === 0}
			<p class="note">Nothing matches "{query.trim()}".</p>
		{/if}
	</div>
	</div>
</Popover>

<style>
	.search {
		width: 100%;
		flex: none;
	}
	.filters {
		font-size: var(--size-small);
	}
	.list {
		max-height: min(420px, calc(100vh - 180px));
		overflow-y: auto;
	}
	/* A caption with the Lossless switch is as tall as the switch, so the switch doesn't reach
	   over the rows around it. */
	.group {
		justify-content: space-between;
		align-items: center;
		padding-right: 0;
	}
	.group:has(:global(.switch)) {
		min-height: var(--control);
		margin-bottom: var(--gap);
	}
	/* Its switch sits at the caption's foot, so its row isn't padded twice. */
	.group :global(.list-row) {
		min-height: var(--line);
		padding-block: 0;
	}
	.sound:disabled {
		cursor: default;
		opacity: 0.6;
	}
	/* A cover as tall as a line of text, so the row reads as its words, not its picture. */
	.art {
		width: var(--line);
		height: var(--line);
		flex: none;
		border-radius: calc(var(--radius-pill) / 2);
		object-fit: cover;
	}
	.art.icon {
		display: grid;
		place-items: center;
		background: var(--surface-2);
		color: var(--text-quiet);
	}
	/* The title, then the artist after it on the same line, quieter. The artist gives way first
	   when the row is narrow. */
	.words {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: baseline;
		gap: var(--icon-gap);
	}
	.words span {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* The title keeps its width, up to the whole row, and the artist takes what's left. */
	.words span:first-child {
		flex-shrink: 0;
		max-width: 100%;
	}
	.quiet {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.tag {
		flex: none;
		padding: 0 var(--gap);
		border-radius: var(--radius-pill);
		box-shadow: var(--edge-control);
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
</style>
