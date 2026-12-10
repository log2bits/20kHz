<script lang="ts">
	// Updates: when the database was last updated and each day new curves came in, back to the
	// first scrape, so anyone can see it's kept up to date. The column has the totals, and the
	// right side lists the days, with the picked one's new curves under them.
	import PlayerDock from '../shell/PlayerDock.svelte';
	import Section from '../ui/Section.svelte';
	import Field from '../ui/Field.svelte';
	import { dayText, timeText, updateDayText, type Update } from '../../lib/updates';
	import { productName, type MeasurementDb } from '../../lib/database.svelte';
	import type { Player } from '../../lib/audio/player.svelte';

	let { player, database }: { player: Player; database: MeasurementDb } = $props();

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
	<aside class="column" aria-label="Database">
		<div class="scroll">
			<Section title="Database">
				<p class="note">Every measurement site is checked once a day, and new curves go in the same morning.</p>
				{#if database.totals}
					<Field label="Measurements"><span class="numbers">{count(database.totals.measurements)}</span></Field>
					<Field label="Products"><span class="numbers">{count(database.totals.products)}</span></Field>
					<Field label="Sites"><span class="numbers">{count(database.totals.sites)}</span></Field>
				{/if}
				{#if history?.updated}
					<Field label="Last update"><span class="numbers">{dayText(history.updated)}, {timeText(history.updated)}</span></Field>
				{:else if database.status === 'loading'}
					<p class="note">Loading the database...</p>
				{/if}
			</Section>
		</div>
		<PlayerDock {player} />
	</aside>
	<main class="center">
		<section class="list" aria-label="Updates">
			<h2 class="section-title">Updates</h2>
			{#if updates.length === 0 && database.status !== 'loading'}
				<p class="note">This copy of the database doesn't say when its curves came in.</p>
			{:else}
				<table>
					<thead>
						<tr><th class="date">Date</th><th class="change">Curves</th><th>From</th></tr>
					</thead>
					<tbody>
						{#each updates as update (update.day)}
							<tr class:on={update === picked} onclick={() => (pickedDay = update.day)}>
								<td class="date">{updateDayText(update.day)}</td>
								<td class="change numbers">+{count(update.added)}</td>
								<td>{fromText(update)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</section>
		{#if picked && added && added.count > 0}
			<section class="list picked" aria-label="New curves">
				<h2 class="section-title">New {pickedText === 'today' || pickedText === 'yesterday' ? pickedText : `on ${pickedText}`}</h2>
				<p class="note">{added.curves.length < added.count ? `The first ${count(added.curves.length)} of ${count(added.count)} new curves.` : `${count(added.count)} new curves.`}</p>
				<table>
					<thead>
						<tr><th>Product</th><th>Site</th><th>Rig</th></tr>
					</thead>
					<tbody>
						{#each added.curves as curve, index (index)}
							<tr><td>{productName(curve.product)}</td><td class="quiet">{curve.site}</td><td class="quiet">{curve.rig}</td></tr>
						{/each}
					</tbody>
				</table>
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
	.column {
		--field-label-width: 110px;
		width: var(--dock-width);
		flex: none;
		display: flex;
		flex-direction: column;
		background: var(--surface-1);
	}
	.scroll {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
	}
	.center {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow-y: auto;
	}
	.list {
		padding: 16px 16px 12px;
	}
	.picked {
		border-top: 1px solid var(--line-strong);
	}
	.section-title {
		margin: 0 0 8px;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}
	th {
		height: var(--row-height);
		padding: 0 8px;
		border-bottom: 1px solid var(--line-soft);
		color: var(--text-quiet);
		font-weight: 400;
		text-align: left;
	}
	td {
		height: var(--row-height);
		padding: 0 8px;
		border-bottom: 1px solid var(--line-soft);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	tbody tr:hover td {
		background: var(--surface-hover);
	}
	.list:not(.picked) tbody tr {
		cursor: pointer;
	}
	tr.on td {
		background: var(--surface-picked);
	}
	.date {
		width: 130px;
	}
	.change {
		width: 100px;
	}
	.quiet {
		color: var(--text-quiet);
	}
</style>
