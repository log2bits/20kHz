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
		{ value: 'test', label: 'Test' },
		{ value: 'files', label: 'Files' },
	];
	const GROUP_ORDER: SoundGroup[] = ['inputs', 'music', 'test', 'files'];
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

<Popover bind:open {anchor} side="right-up" width={PANEL_WIDTH} label="What plays">
	<div class="title">What plays</div>
	<input bind:this={searchInput} class="search" type="search" placeholder="Search sounds" aria-label="Search sounds" bind:value={query} />
	<div class="filters"><Segmented value={filter} choices={FILTERS} label="Show" onchange={(value) => (filter = value)} /></div>
	<div class="list" role="listbox" aria-label="Sounds">
		{#each groups as group (group)}
			<div class="group">
				<span>{GROUP_NAMES[group]}</span>
				{#if group === 'music' && player.tracks.length > 0}
					<Switch checked={player.lossless} label="Lossless" onchange={(on) => player.setLossless(on)}>
						<span class="quiet" title="Streams FLAC instead of AAC at 256 kbps. About five times the download.">Lossless</span>
					</Switch>
				{/if}
			</div>
			{#each shown.filter((sound) => sound.group === group) as sound (sound.key)}
				<button class="sound" class:on={sound.key === playingKey} role="option" aria-selected={sound.key === playingKey} disabled={!sound.source} title={sound.unavailable ? `Comes with the desktop app` : sound.subtitle} onclick={() => pick(sound)}>
					{#if sound.cover}
						<img class="art" src={sound.cover} alt="" loading="lazy" />
					{:else}
						<span class="art icon"><Icon name={sound.icon} size={14} /></span>
					{/if}
					<span class="words">
						<span class="name">{sound.title}</span>
						<span class="quiet">{sound.subtitle}</span>
					</span>
					{#if sound.unavailable}
						<span class="tag">{sound.unavailable}</span>
					{:else if sound.seconds}
						<span class="numbers quiet">{clock(sound.seconds)}</span>
					{/if}
				</button>
			{/each}
			{#if group === 'files'}
				<button class="sound" onclick={onaddfile}>
					<span class="art icon"><Icon name="plus" size={14} /></span>
					<span class="words"><span class="name">Add a sound file</span><span class="quiet">Or drop one anywhere</span></span>
				</button>
			{/if}
		{/each}
		{#if groups.length === 0}
			<p class="note">Nothing matches "{query.trim()}".</p>
		{/if}
	</div>
</Popover>

<style>
	.search {
		width: 100%;
		height: 28px;
		padding: 0 8px;
		border: 1px solid transparent;
		border-radius: var(--radius-control);
		background: var(--field);
		color: var(--text-main);
		font: inherit;
	}
	.search:focus {
		outline: none;
		border-color: var(--line-strong);
	}
	.filters {
		margin: 8px 0 4px;
		font-size: var(--size-small);
	}
	.list {
		max-height: min(420px, calc(100vh - 180px));
		overflow-y: auto;
		margin: 0 -8px;
	}
	.group {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 28px;
		padding: 8px 8px 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.sound {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 5px 8px;
		border: 0;
		border-radius: var(--radius-control);
		background: none;
		color: var(--text-main);
		font: inherit;
		text-align: left;
	}
	.sound:hover:not(:disabled) {
		background: var(--surface-hover);
	}
	.sound.on {
		background: var(--surface-picked);
	}
	.sound:disabled {
		cursor: default;
		opacity: 0.6;
	}
	.art {
		width: 32px;
		height: 32px;
		flex: none;
		border-radius: 3px;
		object-fit: cover;
	}
	.art.icon {
		display: grid;
		place-items: center;
		background: var(--field);
		color: var(--text-quiet);
	}
	.words {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.words span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.quiet {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.tag {
		flex: none;
		padding: 0 5px;
		border: 1px solid var(--line-strong);
		border-radius: 4px;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
</style>
