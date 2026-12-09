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
	use:open
	aria-label="Blind compare"
	onkeydown={keyDown}
	oncancel={(event) => {
		event.preventDefault();
		close(null);
	}}
>
	<div class="heading">
		<span class="title">Blind compare</span>
		{#if ranking}<span class="progress numbers">{result ? 'Done' : `Pick ${answered + 1} of ${totalPicks > 1 ? "about " : ""}${totalPicks}`}</span>{/if}
	</div>
	{#if !ranking}
		<p class="note">Switch on two or more to compare. They play as X and Y in a random order, at the same loudness.</p>
		<div class="choices">
			{#each choices as choice (choice.id)}
				<Switch checked={chosen.includes(choice.id)} label={choice.name} onchange={(on) => toggle(choice.id, on)}>{choice.name}</Switch>
			{/each}
		</div>
		<div class="actions">
			<span class="spacer"></span>
			<button class="text-button" onclick={() => close(null)}>Cancel</button>
			<button class="main-button" disabled={chosen.length < 2} onclick={start}>Start</button>
		</div>
	{:else if question}
		<p class="note">Switch between X and Y as often as you like, then pick the one that sounds better.</p>
		<div class="sides" role="radiogroup" aria-label="Which one plays">
			{#each ['x', 'y'] as const as side (side)}
				<button class="side" class:on={hearing === side} role="radio" aria-checked={hearing === side} onclick={() => (hearing = side)}>
					<span class="letter">{side.toUpperCase()}</span>
					<span class="hint">{hearing === side ? 'Playing' : `Press ${side.toUpperCase()}`}</span>
				</button>
			{/each}
		</div>
		<div class="transport">
			<button class="bare-icon" aria-label="Back {SKIP_SECONDS} seconds" title="Back {SKIP_SECONDS} s" disabled={!position.length} onclick={() => player.skip(-SKIP_SECONDS)}><Icon name="back" size={14} /></button>
			<button class="bare-icon" aria-label={player.playing ? 'Pause' : 'Play'} onclick={() => player.toggle()}><Icon name={player.playing ? 'pause' : 'play'} size={14} /></button>
			<button class="bare-icon" aria-label="Forward {SKIP_SECONDS} seconds" title="Forward {SKIP_SECONDS} s" disabled={!position.length} onclick={() => player.skip(SKIP_SECONDS)}><Icon name="forward" size={14} /></button>
			{#if position.length}
				<span class="numbers time">{clock(position.now)}</span>
				<Slider value={Math.min(position.now, position.length)} min={0} max={position.length} step={SCRUB_STEP_SECONDS} label="Position" onchange={(seconds) => player.seek(seconds)} />
				<span class="numbers time">{clock(position.length)}</span>
			{/if}
		</div>
		<div class="actions">
			<button class="text-button" onclick={() => close(null)}>Stop</button>
			<span class="spacer"></span>
			<button class="main-button" onclick={() => pick('x')}>X sounds better</button>
			<button class="main-button" onclick={() => pick('y')}>Y sounds better</button>
		</div>
	{:else if result}
		<p class="note">Best first, from your picks.</p>
		<ol class="ranking">
			{#each result as contender, index (contender.id)}
				<li><span class="place numbers">{index + 1}</span>{contender.name}</li>
			{/each}
		</ol>
		<div class="actions">
			<span class="spacer"></span>
			<button class="text-button" onclick={() => close(null)}>Close</button>
			<button class="main-button" onclick={() => close(result[0])}>{result[0].id === NO_EQ.id ? 'Turn the EQ off' : `Use ${result[0].name}`}</button>
		</div>
	{/if}
</dialog>

<style>
	dialog {
		width: min(460px, calc(100vw - 32px));
		padding: var(--space-6) var(--space-6) var(--space-5);
		background: var(--surface-1);
		color: var(--text-main);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-floating);
		box-shadow: var(--shadow-floating);
		font-size: var(--size-body);
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.5);
	}
	.heading {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		margin-bottom: var(--space-4);
	}
	.title {
		font-size: var(--size-heading);
		font-weight: 600;
	}
	.progress {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.sides {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-5);
		margin: var(--space-6) 0;
	}
	.side {
		height: 120px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--space-3);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-floating);
		background: var(--surface-0);
		color: var(--text-quiet);
	}
	.side:hover {
		color: var(--text-main);
	}
	.side.on {
		border-color: var(--accent);
		color: var(--text-main);
	}
	.letter {
		font-size: 40px;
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
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		max-height: 320px;
		overflow-y: auto;
		margin: var(--space-5) 0;
	}
	.transport {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		margin-bottom: var(--space-5);
	}
	.transport .bare-icon {
		width: 24px;
		height: 24px;
	}
	.time {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.actions {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		margin-top: var(--space-5);
	}
	.spacer {
		flex: 1;
	}
	.ranking {
		margin: var(--space-5) 0 0;
		padding: 0;
		list-style: none;
	}
	.ranking li {
		display: flex;
		gap: var(--space-5);
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--line-soft);
	}
	.place {
		width: 16px;
		color: var(--text-quiet);
	}
	.ranking li:first-child .place {
		color: var(--accent);
	}
</style>
