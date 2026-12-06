<script lang="ts" module>
	import type { DfStatus } from '../lib/database.svelte';
	import type { IconName } from './icons';

	/** Two checks for a DF its rig settles, one for a guess or a stand-in, and a warning when
	 *  there's no DF to trust. */
	const MARKS: Record<DfStatus['kind'], { icon: IconName; tone: string; label: string }> = {
		verified: { icon: 'checkTwice', tone: 'verified', label: 'Verified DF' },
		stand_in: { icon: 'check', tone: 'likely', label: 'Stand-in DF' },
		guessed: { icon: 'check', tone: 'likely', label: 'Guessed DF' },
		unknown: { icon: 'exclamation', tone: 'unsure', label: 'No DF' },
	};
</script>

<script lang="ts">
	// How far to trust the DF a curve comes off by, as a bare icon. The full story is its title.
	import Icon from './Icon.svelte';

	let { status, size = 12 }: { status: DfStatus; size?: number } = $props();
	const mark = $derived(MARKS[status.kind]);
</script>

<span class="df-mark {mark.tone}" title={status.text} role="img" aria-label={mark.label}><Icon name={mark.icon} {size} /></span>

<style>
	.df-mark {
		flex: none;
		display: inline-flex;
		align-items: center;
	}
	.verified {
		color: var(--accent);
	}
	.likely {
		color: var(--muted);
	}
	.unsure {
		color: var(--warning);
	}
</style>
