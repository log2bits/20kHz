<script lang="ts">
	// Updates: when the database was last updated and each day new curves came in, back to the
	// first scrape, so anyone can see it's kept up to date. The column has the totals, and the
	// right side lists the days, with the picked one's new curves under them.
	import Section from '../ui/Section.svelte';
	import Field from '../ui/Field.svelte';
	import { dayText, timeText, updateDayText, type Update } from '../../lib/updates';
	import { productName, type MeasurementDb } from '../../lib/database.svelte';

	let { database }: { database: MeasurementDb } = $props();

	/** A day lists this many of its new curves by name. The count covers all of them. */
	const MOST_LISTED_CURVES = 200;

	const history = $derived(database.history);
	const updates = $derived(history?.updates ?? []);
	const firstDay = $derived(updates.at(-1)?.day);
	let pickedDay = $state<number | null>(null);
	const picked = $derived(updates.find((update) => update.day === pickedDay) ?? updates[0]);
	const added = $derived(picked ? database.addedOn(picked.day, MOST_LISTED_CURVES) : null);
	const pickedText = $derived(picked ? updateDayText(picked.day) : '');
	const count = (value: number) => value.toLocaleString();

	function fromText(update: Update): string {
		if (update.day === firstDay) return `The first scrape, from ${count(update.sites.length)} sites`;
		return update.sites.map(({ site, count }) => `${site} ${count}`).join(', ');
	}
</script>

<div class="updates-workspace">
	<aside class="side-panel panel" aria-label="Database">
		<div class="sections">
			<Section title="Database">
				<p class="note">Every measurement site is checked once a day, and new curves go in the same morning.</p>
				{#if database.totals}
					<Field label="Measurements"><span class="numbers value">{count(database.totals.measurements)}</span></Field>
					<Field label="Products"><span class="numbers value">{count(database.totals.products)}</span></Field>
					<Field label="Sites"><span class="numbers value">{count(database.totals.sites)}</span></Field>
				{/if}
				{#if history?.updated}
					<Field label="Last update"><span class="numbers value">{dayText(history.updated)}, {timeText(history.updated)}</span></Field>
				{:else if database.status === 'loading'}
					<p class="note">Loading the database...</p>
				{/if}
			</Section>
		</div>
	</aside>
	<main class="center">
		<section class="list stack" aria-label="Updates">
			<h2 class="title-row">Updates</h2>
			{#if updates.length === 0 && database.status !== 'loading'}
				<p class="note">This copy of the database doesn't say when its curves came in.</p>
			{:else}
				<div class="stack">
					<div class="list-row heading" aria-hidden="true">
						<span class="cell date">Date</span>
						<span class="cell change">Curves</span>
						<span class="cell from">From</span>
					</div>
					{#each updates as update (update.day)}
						<button class="list-row" class:picked={update === picked} aria-current={update === picked} onclick={() => (pickedDay = update.day)}>
							<span class="cell date">{updateDayText(update.day)}</span>
							<span class="cell change numbers">+{count(update.added)}</span>
							<span class="cell from">{fromText(update)}</span>
						</button>
					{/each}
				</div>
			{/if}
		</section>
		{#if picked && added && added.count > 0}
			<section class="list stack" aria-label="New curves">
				<h2 class="title-row">New {pickedText === 'today' || pickedText === 'yesterday' ? pickedText : `on ${pickedText}`}</h2>
				<p class="note">{added.curves.length < added.count ? `The first ${count(added.curves.length)} of ${count(added.count)} new curves.` : `${count(added.count)} new curves.`}</p>
				<div class="stack" role="table" aria-label="New curves">
					<div class="list-row heading" role="row">
						<span class="cell from" role="columnheader">Product</span>
						<span class="cell from" role="columnheader">Site</span>
						<span class="cell from" role="columnheader">Rig</span>
					</div>
					{#each added.curves as curve, index (index)}
						<div class="list-row" role="row"><span class="cell from" role="cell">{productName(curve.product)}</span><span class="cell from quiet" role="cell">{curve.site}</span><span class="cell from quiet" role="cell">{curve.rig}</span></div>
					{/each}
				</div>
			</section>
		{/if}
	</main>
</div>

<style>
	.updates-workspace {
		flex: 1;
		min-width: 0;
		display: flex;
	}
	.side-panel {
		--field-label-width: 112px;
	}
	/* The sections scroll inside the panel, a group apart. */
	.sections {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: var(--group);
		overflow-y: auto;
	}
	/* Plain text in a field's place starts where a control's text would. */
	.value {
		padding-left: var(--inset);
	}
	.center {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: var(--group);
		padding: var(--margin);
		overflow-y: auto;
	}
	h2 {
		margin: 0;
	}
	/* The rows are a table: each cell keeps its column's width, and the rest share what's left. */
	.cell {
		flex: none;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.heading {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.cell.from {
		flex: 1;
	}
	.date {
		width: 128px;
	}
	.change {
		width: 100px;
	}
	.quiet {
		color: var(--text-quiet);
	}
</style>
