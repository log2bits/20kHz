<script lang="ts">
	// The keys for comparing presets by ear: 1 to 9 play that preset, 0 turns the EQ off and on,
	// and Tab goes back to the one played before. They're ignored while typing.
	import type { Player } from '../../lib/audio/player.svelte';
	import type { PresetEditor } from '../../lib/presetEditor.svelte';

	let { editor, player }: { editor: PresetEditor; player: Player } = $props();

	const TYPING_TAGS = ['INPUT', 'TEXTAREA', 'SELECT'];

	function keyDown(event: KeyboardEvent) {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		const target = event.target;
		if (target instanceof HTMLElement && (target.isContentEditable || TYPING_TAGS.includes(target.tagName))) return;
		if (target instanceof Element && target.closest('[role="dialog"], [popover]')) return;
		if (/^[1-9]$/.test(event.key)) {
			player.eqOn = true;
			editor.selectNumber(Number(event.key));
		} else if (event.key === '0') player.eqOn = !player.eqOn;
		else if (event.key === 'Tab' && !event.shiftKey && editor.previousId) {
			event.preventDefault();
			player.eqOn = true;
			editor.selectPrevious();
		} else return;
	}
</script>

<svelte:window onkeydown={keyDown} />
