<script lang="ts">
	// Every built-in DF, what it's based on and which rigs take it off, so someone who knows
	// their rig by name can find its DF. Typing a rig's name keeps only the DFs that mention it.
	import { builtinDiffuseFields, rigNames, type BuiltinDiffuseField, type RigName } from '../../lib/core';

	let { current }: { current: string } = $props();

	const fields = builtinDiffuseFields();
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
			.filter(({ field, groups }) => !words || field.name.toLowerCase().includes(words) || field.based_on.toLowerCase().includes(words) || groups.some((group) => group.rigs.some((rig) => matches(rig, words))));
	});
</script>

<p class="intro">
		Every measurement rig has an ear and head that shape the sound before its microphone hears it. A DF is that shaping on its own. Taking off the rig's DF leaves the headphone. Pick
		the one for the rig the curve was measured on.
	</p>
<input class="find field-box" type="search" placeholder="Find your rig, like 711 or 5128" bind:value={query} aria-label="Find a rig" />
<div class="list">
	{#each shown as { field, groups } (field.id)}
		<section class:current={field.id === current}>
			<div class="name">{field.name}</div>
			<div class="based-on">Based on the {field.based_on}</div>
			{#each groups as group (group.label)}
				<div class="group-label">{group.label}</div>
				<ul>
					{#each group.rigs as rig (rig.id)}
						<li>{rig.name}{#if rig.also_called.length}{' '}<span class="also">({rig.also_called.join(', ')})</span>{/if}</li>
					{/each}
				</ul>
			{/each}
			{#if field.note}<p class="source">{field.note}</p>{/if}
		</section>
	{:else}
		<p class="note">No DF lists a rig by that name. If your rig isn't here, the app has no DF made for it yet.</p>
	{/each}
</div>

<style>
	/* Only the list scrolls, out to the panel's right edge. The intro wraps around the close
	   button. A scrolling box can't, so one beside it would lose that width all the way down. */
	.list {
		max-height: min(60vh, 480px);
		overflow-y: auto;
		margin-right: -14px;
		padding-right: 14px;
	}
	.intro,
	.note {
		margin: 0 0 8px;
	}
	.find {
		clear: both;
		width: 100%;
		box-sizing: border-box;
		margin-bottom: 10px;
		font: inherit;
	}
	section {
		padding: 8px 0;
		border-top: 1px solid var(--line-soft);
	}
	.name {
		font-weight: 600;
	}
	.current .name {
		color: var(--accent);
	}
	.source {
		margin: 6px 0 0;
		color: var(--text-quiet);
		font-size: var(--size-small);
		line-height: 1.4;
	}
	.based-on {
		margin-bottom: 4px;
		color: var(--text-quiet);
		font-size: var(--size-small);
	}
	.group-label {
		margin-top: 4px;
		font-size: var(--size-small);
		color: var(--text-quiet);
	}
	ul {
		margin: 2px 0 0;
		padding-left: 16px;
	}
	.also {
		color: var(--text-quiet);
	}
</style>
