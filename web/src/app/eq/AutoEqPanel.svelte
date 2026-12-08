<script lang="ts">
	// Auto EQ in a floating panel: what to aim at, which software it's for, and how well the
	// fit came out. Solving makes a new preset, so every run can be compared with the last.
	import Popover from '../ui/Popover.svelte';
	import Section from '../ui/Section.svelte';
	import Select from '../ui/Select.svelte';
	import ApproximateSwitch from './ApproximateSwitch.svelte';
	import SoftwareSection from './SoftwareSection.svelte';
	import ResultSection from './ResultSection.svelte';
	import type { GoalChoices } from './goalChoices.svelte';
	import type { Library } from '../../lib/library.svelte';
	import type { PresetEditor } from '../../lib/presetEditor.svelte';
	import type { Setup } from '../../lib/setup.svelte';
	import type { Studio } from '../../lib/studio.svelte';

	let {
		library,
		goals,
		editor,
		studio,
		setup,
		anchor,
		open = $bindable(false),
	}: { library: Library; goals: GoalChoices; editor: PresetEditor; studio: Studio; setup: Setup; anchor: HTMLElement | null; open?: boolean } = $props();
</script>

<Popover bind:open {anchor} side="below" width={340} label="Auto EQ">
	<div class="auto-eq">
		<Section title="What should it sound like?">
			<Select ariaLabel="The target" value={goals.targetValue} choices={goals.targetChoices} onchange={(value) => void goals.pickTarget(value)} />
			<ApproximateSwitch {library} curve={library.target} defaultOn={false} />
		</Section>
		<SoftwareSection {studio} {setup} />
		<ResultSection {studio}>
			{#snippet actions()}
				<button class="main-button" disabled={!studio.request} title="Solve from scratch into a new preset, so you can compare it with this one" onclick={() => editor.autoEq()}>Make a new preset</button>
				<button class="text-button" disabled={!studio.request} title="Search again with a new seed, into this preset, with any pins held" onclick={() => studio.solveFromScratch()}>Re-solve this one</button>
			{/snippet}
		</ResultSection>
	</div>
</Popover>

<style>
	/* The popover has its own padding, so the sections only keep the space between them. */
	.auto-eq {
		margin: -12px -14px;
	}
</style>
