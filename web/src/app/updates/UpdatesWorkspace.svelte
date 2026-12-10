<script lang="ts">
	// Updates: when the database was last updated and what each daily update brought in, so
	// anyone can see it's kept up to date. The column has the totals, and the right side lists
	// the updates, with the picked one's new curves under them.
	import PlayerDock from '../shell/PlayerDock.svelte';
	import Section from '../ui/Section.svelte';
	import Field from '../ui/Field.svelte';
	import { updateLog, dayText, timeText, type Update } from '../../lib/updateLog.svelte';
	import type { Player } from '../../lib/audio/player.svelte';

	let { player }: { player: Player } = $props();

	updateLog.load();
	let pickedTime = $state<number | null>(null);
	const picked = $derived(updateLog.updates.find((update) => update.time === pickedTime) ?? updateLog.latest);
	const latest = $derived(updateLog.latest);
	const pickedDay = $derived(picked ? dayText(picked.time) : '');
	const count = (value: number) => value.toLocaleString();

	function sitesText(update: Update): string {
		return update.added_by_site.map(({ site, count }) => `${site} ${count}`).join(', ');
	}
</script>

<div class="updates-workspace">
	<aside class="column" aria-label="Database">
		<div class="scroll">
			<Section title="Database">
				<p class="note">Every measurement site is checked once a day, and new curves go in the same morning.</p>
				{#if latest}
					<Field label="Measurements"><span class="numbers">{count(latest.measurements)}</span></Field>
					<Field label="Products"><span class="numbers">{count(latest.products)}</span></Field>
					<Field label="Sites"><span class="numbers">{count(latest.sites)}</span></Field>
					<Field label="Last update"><span class="numbers">{dayText(latest.time)}, {timeText(latest.time)}</span></Field>
				{:else if updateLog.status === 'loading'}
					<p class="note">Loading the update log...</p>
				{:else}
					<p class="note">This copy of the database has no update log yet.</p>
				{/if}
			</Section>
		</div>
		<PlayerDock {player} />
	</aside>
	<main class="center">
		<section class="list" aria-label="Updates">
			<h2 class="section-title">Updates</h2>
			<table>
				<thead>
					<tr><th class="date">Date</th><th class="time">Time</th><th class="change">Curves</th><th>From</th></tr>
				</thead>
				<tbody>
					{#each updateLog.updates as update (update.time)}
						<tr class:on={update === picked} onclick={() => (pickedTime = update.time)}>
							<td class="date">{dayText(update.time)}</td>
							<td class="time numbers">{timeText(update.time)}</td>
							<td class="change numbers">
								{#if update.added === null}<span class="quiet">First</span>
								{:else}<span class:quiet={update.added === 0}>+{count(update.added)}</span>{#if update.removed}<span class="quiet removed">-{count(update.removed)}</span>{/if}{/if}
							</td>
							<td class:quiet={update.added_by_site.length === 0}>{update.added === null ? 'The log starts here' : sitesText(update) || 'Nothing new'}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</section>
		{#if picked && picked.curves.length > 0}
			<section class="list picked" aria-label="New curves">
				<h2 class="section-title">New {pickedDay === 'today' || pickedDay === 'yesterday' ? pickedDay : `on ${pickedDay}`}</h2>
				<p class="note">{picked.curves.length < (picked.added ?? 0) ? `The first ${count(picked.curves.length)} of ${count(picked.added ?? 0)} new curves.` : `${count(picked.curves.length)} new curves.`}</p>
				<table>
					<thead>
						<tr><th>Product</th><th>Site</th><th>Rig</th></tr>
					</thead>
					<tbody>
						{#each picked.curves as curve, index (index)}
							<tr><td>{curve.product}</td><td class="quiet">{curve.site}</td><td class="quiet">{curve.rig}</td></tr>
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
	.time {
		width: 90px;
	}
	.change {
		width: 100px;
	}
	.quiet {
		color: var(--text-quiet);
	}
	.removed {
		margin-left: 6px;
	}
</style>
