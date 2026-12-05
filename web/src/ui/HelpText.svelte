<script lang="ts">
	// Help paragraphs, with `code` drawn as code and [words](url) as links.
	import { HELP, type HelpId } from './help';

	let { topic }: { topic: HelpId } = $props();

	type Piece = { kind: 'text' | 'code'; text: string } | { kind: 'link'; text: string; url: string };
	const MARKUP = /`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)/g;

	function pieces(paragraph: string): Piece[] {
		const found: Piece[] = [];
		let last = 0;
		for (const match of paragraph.matchAll(MARKUP)) {
			if (match.index > last) found.push({ kind: 'text', text: paragraph.slice(last, match.index) });
			found.push(match[1] !== undefined ? { kind: 'code', text: match[1] } : { kind: 'link', text: match[2], url: match[3] });
			last = match.index + match[0].length;
		}
		if (last < paragraph.length) found.push({ kind: 'text', text: paragraph.slice(last) });
		return found;
	}
</script>

<div class="help-text">
	{#each HELP[topic].paragraphs as paragraph, index (index)}
		<p>
			{#each pieces(paragraph) as piece, pieceIndex (pieceIndex)}{#if piece.kind === 'code'}<code>{piece.text}</code>{:else if piece.kind === 'link'}<a href={piece.url} target="_blank" rel="noopener">{piece.text}</a>{:else}{piece.text}{/if}{/each}
		</p>
	{/each}
</div>

<style>
	.help-text {
		display: flex;
		flex-direction: column;
		gap: var(--space-stack);
		padding: 0 var(--pad);
		color: var(--text-secondary);
		line-height: var(--text-line);
	}
	code {
		font-family: var(--font-mono);
		color: var(--text);
	}
</style>
