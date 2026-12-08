<script lang="ts">
	// Hears presets without knowing which is which. Two at a time play as X and Y, level matched,
	// and each pick says which sounded better, until every preset has its place. Only then are
	// the names shown, best first.
	import { untrack } from 'svelte';
	import { BlindRanking, type Question } from '../../lib/blindRanking';
	import type { Player, PlayingEq } from '../../lib/audio/player.svelte';
	import type { Preset } from '../../lib/presets.svelte';

	let { presets, player, onplay, onclose }: { presets: Preset[]; player: Player; onplay: (eq: PlayingEq) => void; onclose: (pickedId: string | null) => void } = $props();

	// The presets are fixed for the whole round, even if the list changes behind the dialog.
	const ranking = untrack(() => new BlindRanking($state.snapshot(presets) as Preset[]));
	const totalPicks = untrack(() => BlindRanking.picksFor(presets.length));
	const levelMatchedBefore = untrack(() => player.levelMatched);

	let question = $state<Question<Preset> | null>(ranking.question);
	let hearing = $state<'x' | 'y'>('x');
	let answered = $state(0);
	const result = $derived(question === null ? ranking.ranking : null);

	untrack(() => {
		player.setLevelMatched(true);
		if (!player.playing) void player.play();
	});

	$effect(() => {
		const preset = question?.[hearing];
		if (preset) onplay({ key: `blind-${preset.id}`, filters: preset.filters, preamp: preset.preamp });
	});

	function pick(better: 'x' | 'y') {
		ranking.answer(better);
		answered = ranking.answered;
		question = ranking.question;
		hearing = 'x';
	}

	function close(pickedId: string | null) {
		player.setLevelMatched(levelMatchedBefore);
		onclose(pickedId);
	}

	function keyDown(event: KeyboardEvent) {
		if (!question) return;
		const key = event.key.toLowerCase();
		if (key === 'x' || key === 'arrowleft') hearing = 'x';
		else if (key === 'y' || key === 'arrowright') hearing = 'y';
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
		<span class="progress numbers">{result ? 'Done' : `Pick ${answered + 1} of about ${totalPicks}`}</span>
	</div>
	{#if question}
		<p class="note">Two presets play as X and Y, matched in loudness. Switch between them as often as you like, then pick the one that sounds better.</p>
		<div class="sides" role="radiogroup" aria-label="Which one plays">
			{#each ['x', 'y'] as const as side (side)}
				<button class="side" class:on={hearing === side} role="radio" aria-checked={hearing === side} onclick={() => (hearing = side)}>
					<span class="letter">{side.toUpperCase()}</span>
					<span class="hint">{hearing === side ? 'Playing' : `Press ${side.toUpperCase()}`}</span>
				</button>
			{/each}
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
			{#each result as preset, index (preset.id)}
				<li><span class="place numbers">{index + 1}</span>{preset.name}</li>
			{/each}
		</ol>
		<div class="actions">
			<span class="spacer"></span>
			<button class="text-button" onclick={() => close(null)}>Close</button>
			<button class="main-button" onclick={() => close(result[0].id)}>Use {result[0].name}</button>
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
