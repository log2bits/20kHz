<script lang="ts">
	// Hears presets without knowing which is which. First you switch on the ones to compare, No
	// EQ among them. Then two at a time play as X and Y, level matched, and each pick says which
	// sounded better, until every one has its place. Only then are the names shown, best first.
	// It floats beside its button and can be dragged anywhere, and it plays through the Player,
	// so play, the scrubber and the sound are where they always are.
	import { untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { BlindRanking, type Question } from '../../lib/blindRanking';
	import type { Player, PlayingEq } from '../../lib/audio/player.svelte';
	import type { Preset } from '../../lib/presets.svelte';
	import Popover from '../ui/Popover.svelte';
	import Icon from '../ui/Icon.svelte';
	import Switch from '../ui/Switch.svelte';

	let { anchor, presets, player, onplay, onstart, onclose }: { anchor: Element; presets: Preset[]; player: Player; onplay: (eq: PlayingEq) => void; onstart: () => void; onclose: (pickedId: string | null) => void } = $props();

	/** What a round compares: a preset, or the sound with no EQ. */
	type Contender = Pick<Preset, 'id' | 'name' | 'filters' | 'preamp'>;
	const NO_EQ: Contender = { id: 'no-eq', name: 'No EQ', filters: [], preamp: 0 };
	/** Room for the two big X and Y tiles. */
	const WIDTH = 340;
	/** How far and how fast the next pair slides in after a pick. */
	const NEXT_SLIDE_PX = 24;
	const NEXT_MS = 220;
	const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	// The choices are fixed while the dialog is open, even if the list changes behind it.
	const choices: Contender[] = untrack(() => [...($state.snapshot(presets) as Preset[]), NO_EQ]);
	const levelMatchedBefore = untrack(() => player.levelMatched);
	const eqOnBefore = untrack(() => player.eqOn);

	let chosen = $state<string[]>([]);
	let ranking = $state.raw<BlindRanking<Contender> | null>(null);
	let totalPicks = $state(0);
	let question = $state<Question<Contender> | null>(null);
	let hearing = $state<'x' | 'y'>('x');
	let answered = $state(0);
	const result = $derived(ranking && question === null ? ranking.ranking : null);

	let open = $state(true);
	// While it plays, the presets, the graph and what floats over it are blurred, so it's plain
	// that this is blind.
	$effect(() => {
		document.body.classList.toggle('blind-ranking', ranking !== null);
		return () => document.body.classList.remove('blind-ranking');
	});

	// Its x or Escape stops it, like Stop.
	$effect(() => {
		if (!open) untrack(() => close(null));
	});

	$effect(() => {
		const contender = question?.[hearing];
		if (contender) onplay({ key: `blind-${contender.id}`, filters: contender.filters, preamp: contender.preamp });
	});

	function toggle(id: string, on: boolean) {
		chosen = on ? [...chosen, id] : chosen.filter((each) => each !== id);
	}

	function start() {
		const round = choices.filter((choice) => chosen.includes(choice.id));
		ranking = new BlindRanking(round);
		totalPicks = BlindRanking.picksFor(round.length);
		question = ranking.question;
		// Nothing on screen may say which is playing: no preset is picked, the graph is empty but
		// for the spectrum, which shows the sound before the EQ, until it ends.
		onstart();
		player.spectrumBeforeEq = true;
		player.setLevelMatched(true);
		// No EQ plays as an empty EQ, so the EQ has to be on for any of them to be heard as itself.
		player.eqOn = true;
		if (!player.playing) void player.play();
	}

	function pick(better: 'x' | 'y') {
		if (!ranking) return;
		ranking.answer(better);
		answered = ranking.answered;
		question = ranking.question;
		hearing = 'x';
	}

	/** Picking No EQ as best turns the EQ off. */
	function close(picked: Contender | null) {
		player.setLevelMatched(levelMatchedBefore);
		player.spectrumBeforeEq = false;
		player.eqOn = picked ? picked.id !== NO_EQ.id : eqOnBefore;
		onclose(picked && picked.id !== NO_EQ.id ? picked.id : null);
	}

	/** X, Y and Enter work wherever the pointer is, even after using the Player, but not while typing. */
	function keyDown(event: KeyboardEvent) {
		if (!question || event.defaultPrevented || (event.target as Element).closest?.('input, textarea, select, [contenteditable]')) return;
		const key = event.key.toLowerCase();
		if (key === 'x') hearing = 'x';
		else if (key === 'y') hearing = 'y';
		else if (key === 'enter') pick(hearing);
		else return;
		event.preventDefault();
	}

</script>

<svelte:window onkeydown={keyDown} />

<Popover bind:open {anchor} label="Blind ranking" width={WIDTH} stays>
	{#snippet heading()}
		<Icon name="blind" size={14} /><span class="label">Blind ranking</span>
	{/snippet}
	{#snippet actions()}
		{#if ranking}<span class="count numbers">{result ? 'Done' : `Pick ${answered + 1} of ${totalPicks > 1 ? 'about ' : ''}${totalPicks}`}</span>{/if}
	{/snippet}
	<div class="stack">
		{#if !ranking}
			<p class="note">They play as X and Y in a random order, at the same loudness.</p>
			<div class="choices stack">
				{#each choices as choice (choice.id)}
					<Switch checked={chosen.includes(choice.id)} label={choice.name} onchange={(on) => toggle(choice.id, on)}>{choice.name}</Switch>
				{/each}
			</div>
		{:else if question}
			<p class="note">Switch between X and Y as often as you like, then pick the one that sounds better.</p>
			<!-- Each new pair slides in, so a pick visibly moves on to the next one. -->
			{#key answered}
			<div class="sides" role="radiogroup" aria-label="Which one plays" in:fly={{ x: NEXT_SLIDE_PX, duration: reducedMotion ? 0 : NEXT_MS, easing: cubicOut }}>
				{#each ['x', 'y'] as const as side (side)}
					<button class="control side" class:quiet={hearing !== side} class:picked={hearing === side} role="radio" aria-checked={hearing === side} title="Press {side.toUpperCase()}" onclick={() => (hearing = side)}>
						<span class="letter">{side.toUpperCase()}</span>
					</button>
				{/each}
			</div>
			{/key}
		{:else if result}
			<p class="note">Best first, from your picks.</p>
			<ol class="ranking stack">
				{#each result as contender, index (contender.id)}
					<li class="list-row"><span class="place numbers">{index + 1}</span><span class="label">{contender.name}</span></li>
				{/each}
			</ol>
		{/if}
		<div class="inline buttons">
			{#if !ranking}
				<button class="control" disabled={chosen.length < 2} title={chosen.length < 2 ? 'Switch on two or more to start' : undefined} onclick={start}>Start</button>
			{:else if question}
				<button class="control quiet" onclick={() => (open = false)}>Stop</button>
				<button class="control" title="Or press Enter" onclick={() => pick(hearing)}>{hearing.toUpperCase()} sounds better</button>
			{:else if result}
				<button class="control" onclick={() => close(result[0])}>{result[0].id === NO_EQ.id ? 'Turn the EQ off' : `Use ${result[0].name}`}</button>
			{/if}
		</div>
	</div>
</Popover>

<style>
	.count {
		color: var(--text-quiet);
		padding: 0 var(--gap);
	}
	.sides {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--gap);
	}
	/* A big tile per side, its letter large enough to read from across the room. */
	.side {
		height: 120px;
		justify-content: center;
	}
	.letter {
		font-size: var(--size-display);
		font-weight: 600;
		line-height: 1;
	}
	.buttons {
		justify-content: flex-end;
	}
	.choices {
		max-height: 320px;
		overflow-y: auto;
	}
	.ranking {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.place {
		width: 16px;
		flex: none;
		color: var(--text-quiet);
	}
</style>
