<script lang="ts">
	// Hears presets without knowing which is which. First you switch on the ones to compare, No
	// EQ among them. Then two at a time play as X and Y, level matched, and each pick says which
	// sounded better, until every one has its place. Only then are the names shown, best first.
	import { untrack } from 'svelte';
	import { BlindRanking, type Question } from '../../lib/blindRanking';
	import type { Player, PlayingEq } from '../../lib/audio/player.svelte';
	import type { Preset } from '../../lib/presets.svelte';
	import Icon from '../ui/Icon.svelte';
	import Slider from '../ui/Slider.svelte';
	import Switch from '../ui/Switch.svelte';
	import { clock } from '../shell/clock';
	import { playbackPosition, SKIP_SECONDS } from '../shell/playbackPosition.svelte';

	let { presets, player, onplay, onclose }: { presets: Preset[]; player: Player; onplay: (eq: PlayingEq) => void; onclose: (pickedId: string | null) => void } = $props();

	/** What a round compares: a preset, or the sound with no EQ. */
	type Contender = Pick<Preset, 'id' | 'name' | 'filters' | 'preamp'>;
	const NO_EQ: Contender = { id: 'no-eq', name: 'No EQ', filters: [], preamp: 0 };
	const SCRUB_STEP_SECONDS = 0.1;

	// The choices are fixed while the dialog is open, even if the list changes behind it.
	const choices: Contender[] = untrack(() => [...($state.snapshot(presets) as Preset[]), NO_EQ]);
	const levelMatchedBefore = untrack(() => player.levelMatched);
	const eqOnBefore = untrack(() => player.eqOn);
	const position = untrack(() => playbackPosition(player));

	let chosen = $state<string[]>([]);
	let ranking = $state.raw<BlindRanking<Contender> | null>(null);
	let totalPicks = $state(0);
	let question = $state<Question<Contender> | null>(null);
	let hearing = $state<'x' | 'y'>('x');
	let answered = $state(0);
	const result = $derived(ranking && question === null ? ranking.ranking : null);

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
		player.eqOn = picked ? picked.id !== NO_EQ.id : eqOnBefore;
		onclose(picked && picked.id !== NO_EQ.id ? picked.id : null);
	}

	function keyDown(event: KeyboardEvent) {
		if (!question) return;
		const key = event.key.toLowerCase();
		if (key === 'x') hearing = 'x';
		else if (key === 'y') hearing = 'y';
		else if (key === 'enter') pick(hearing);
		else return;
		event.preventDefault();
		event.stopPropagation();
	}

	function open(dialog: HTMLDialogElement) {
		dialog.showModal();
	}
</script>

<dialog
	class="panel floating"
	use:open
	aria-label="Blind compare"
	onkeydown={keyDown}
	oncancel={(event) => {
		event.preventDefault();
		close(null);
	}}
>
	<div class="title-row">
		<span>Blind compare</span>
		{#if ranking}<span class="aside end numbers">{result ? 'Done' : `Pick ${answered + 1} of ${totalPicks > 1 ? "about " : ""}${totalPicks}`}</span>{/if}
	</div>
	{#if !ranking}
		<p class="note">Switch on two or more to compare. They play as X and Y in a random order, at the same loudness.</p>
		<div class="choices stack">
			{#each choices as choice (choice.id)}
				<Switch checked={chosen.includes(choice.id)} label={choice.name} onchange={(on) => toggle(choice.id, on)}>{choice.name}</Switch>
			{/each}
		</div>
		<div class="inline">
			<button class="control quiet end" onclick={() => close(null)}>Cancel</button>
			<button class="control primary" disabled={chosen.length < 2} onclick={start}>Start</button>
		</div>
	{:else if question}
		<p class="note">Switch between X and Y as often as you like, then pick the one that sounds better.</p>
		<div class="sides" role="radiogroup" aria-label="Which one plays">
			{#each ['x', 'y'] as const as side (side)}
				<button class="control side" class:on={hearing === side} role="radio" aria-checked={hearing === side} onclick={() => (hearing = side)}>
					<span class="letter">{side.toUpperCase()}</span>
					<span class="hint">{hearing === side ? 'Playing' : `Press ${side.toUpperCase()}`}</span>
				</button>
			{/each}
		</div>
		<div class="inline">
			<button class="control quiet square" aria-label="Back {SKIP_SECONDS} seconds" title="Back {SKIP_SECONDS} s" disabled={!position.length} onclick={() => player.skip(-SKIP_SECONDS)}><Icon name="back" size={14} /></button>
			<button class="control quiet square" aria-label={player.playing ? 'Pause' : 'Play'} onclick={() => player.toggle()}><Icon name={player.playing ? 'pause' : 'play'} size={14} /></button>
			<button class="control quiet square" aria-label="Forward {SKIP_SECONDS} seconds" title="Forward {SKIP_SECONDS} s" disabled={!position.length} onclick={() => player.skip(SKIP_SECONDS)}><Icon name="forward" size={14} /></button>
			{#if position.length}
				<span class="numbers time">{clock(position.now)}</span>
				<Slider value={Math.min(position.now, position.length)} min={0} max={position.length} step={SCRUB_STEP_SECONDS} label="Position" onchange={(seconds) => player.seek(seconds)} />
				<span class="numbers time">{clock(position.length)}</span>
			{/if}
		</div>
		<div class="inline">
			<button class="control quiet" onclick={() => close(null)}>Stop</button>
			<button class="control primary end" onclick={() => pick('x')}>X sounds better</button>
			<button class="control primary" onclick={() => pick('y')}>Y sounds better</button>
		</div>
	{:else if result}
		<p class="note">Best first, from your picks.</p>
		<ol class="ranking stack">
			{#each result as contender, index (contender.id)}
				<li class="list-row"><span class="place numbers">{index + 1}</span><span class="label">{contender.name}</span></li>
			{/each}
		</ol>
		<div class="inline">
			<button class="control quiet end" onclick={() => close(null)}>Close</button>
			<button class="control primary" onclick={() => close(result[0])}>{result[0].id === NO_EQ.id ? 'Turn the EQ off' : `Use ${result[0].name}`}</button>
		</div>
	{/if}
</dialog>

<style>
	dialog {
		width: min(460px, calc(100vw - 32px));
		border: 0;
		font-size: var(--size-body);
	}
	dialog:not([open]) {
		display: none;
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.5);
	}
	.sides {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--gap);
	}
	/* A big tile per side, its letter large enough to read from across the room. */
	.side {
		height: 120px;
		display: flex;
		flex-direction: column;
		justify-content: center;
		color: var(--text-quiet);
	}
	.side:hover {
		color: var(--text-main);
	}
	.side.on {
		box-shadow: var(--edge-focus);
		color: var(--text-main);
	}
	.letter {
		font-size: var(--size-display);
		font-weight: 600;
		line-height: 1;
	}
	.hint {
		font-size: var(--size-small);
	}
	.on .hint {
		color: var(--accent);
	}
	.choices {
		max-height: 320px;
		overflow-y: auto;
	}
	.time {
		color: var(--text-quiet);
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
	.ranking li:first-child .place {
		color: var(--accent);
	}
</style>
