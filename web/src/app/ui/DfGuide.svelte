<script lang="ts">
	// Every built-in DF that can be picked, what it's based on and which rigs take it off, so someone who knows
	// their rig by name can find its DF. Typing a rig's name keeps only the DFs that mention it.
	import { builtinDiffuseFields, rigNames, type BuiltinDiffuseField, type RigName } from '../../lib/core';

	let { current, pickable = null }: { current: string; /** The DFs that can be picked, by id. Null for all. */ pickable?: string[] | null } = $props();

	const fields = $derived(builtinDiffuseFields().filter((field) => !pickable || pickable.includes(field.id) || field.id === current));
	const rigs = new Map(rigNames().map((rig) => [rig.id, rig]));
	let query = $state('');

	interface RigGroup {
		label: string;
		rigs: RigName[];
	}

	function groupsOf(field: BuiltinDiffuseField): RigGroup[] {
		const named = (ids: string[]) => ids.flatMap((id) => rigs.get(id) ?? []);
		return [
			{ label: 'For IEMs and earbuds on', rigs: named(field.iem_rigs) },
			{ label: 'For headphones on', rigs: named(field.headphone_rigs) },
			{ label: 'Also for headphones on these, which have no DF of their own that fits', rigs: named(field.headphone_stand_ins.map((stand_in) => stand_in.rig)) },
		].filter((group) => group.rigs.length > 0);
	}

	function matches(rig: RigName, words: string): boolean {
		return [rig.name, ...rig.also_called].some((name) => name.toLowerCase().includes(words));
	}

	const shown = $derived.by(() => {
		const words = query.trim().toLowerCase();
		return fields
			.map((field) => ({ field, groups: groupsOf(field) }))
			.filter(({ field, groups }) => !words || field.name.toLowerCase().includes(words) || groups.some((group) => group.rigs.some((rig) => matches(rig, words))));
	});
</script>

<div class="stack">
	<p class="note">A rig's ear and head shape the sound before its mic hears it. That shaping is its DF. Taking it off leaves the headphone, so pick your rig's DF.</p>
	<input class="find field-box" type="search" placeholder="Find your rig, like 711 or 5128" bind:value={query} aria-label="Find a rig" />
	<div class="list">
		{#each shown as { field, groups } (field.id)}
			<section class="stack" class:current={field.id === current}>
				<div class="title-row">{field.name}</div>
				{#each groups as group (group.label)}
					<div class="caption-row">{group.label}</div>
					<ul class="note">
						{#each group.rigs as rig (rig.id)}
							<li>{rig.name}{#if rig.also_called.length}{' '}<span class="also">({rig.also_called.join(', ')})</span>{/if}</li>
						{/each}
					</ul>
				{/each}
				{#if field.note}<p class="note source">{field.note}</p>{/if}
			</section>
		{:else}
			<p class="note">No DF lists a rig by that name. If your rig isn't here, the app has no DF made for it yet.</p>
		{/each}
	</div>
</div>

<style>
	/* Only the list scrolls, its DFs a group apart. */
	.list {
		display: flex;
		flex-direction: column;
		gap: var(--group);
		max-height: min(60vh, 480px);
		overflow-y: auto;
	}
	.find {
		width: 100%;
		box-sizing: border-box;
		font: inherit;
	}
	.current .title-row {
		color: var(--accent);
	}
	.source {
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	ul {
		margin: 0;
		list-style-position: inside;
	}
	.also {
		color: var(--text-quiet);
	}
</style>
