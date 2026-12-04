<script lang="ts">
	import { comparisonColor, COLORS } from '../lib/plot';
	import type { Comparison, Studio } from '../lib/studio.svelte';
	import type { ShapeStats } from '../lib/types';

	let { studio }: { studio: Studio } = $props();

	let name = $state('');
	let text = $state('');
	let error = $state('');

	interface Row {
		key: string;
		label: string;
		detail: string;
		color: string;
		stats: ShapeStats | null;
		comparison?: Comparison;
	}

	const rows = $derived.by((): Row[] => {
		const report = studio.report;
		const rows: Row[] = [];
		if (report) {
			rows.push({ key: 'before', label: 'No EQ', detail: '', color: COLORS.before, stats: report.before_stats });
			if (studio.solution) rows.push({ key: 'solve', label: 'This solve', detail: `${studio.solution.filters.length} filters`, color: COLORS.after, stats: report.after_stats });
		}
		studio.comparisons.forEach((comparison, index) => {
			rows.push({
				key: `preset-${comparison.id}`,
				label: comparison.name,
				detail: describe(comparison),
				color: comparisonColor(index),
				stats: comparison.report?.after_stats ?? null,
				comparison,
			});
		});
		return rows;
	});

	function describe(comparison: Comparison): string {
		if ('graphic' in comparison.preset) return `${comparison.preset.graphic.frequencies.length}-band graphic EQ`;
		const preset = comparison.preset.parametric;
		return `${preset.filters.length} filters, preamp ${preset.preamp.toFixed(1)} dB`;
	}

	function add(presetName: string, presetText: string): boolean {
		const failed = studio.compare(presetName.trim() || `Preset ${studio.comparisons.length + 1}`, presetText);
		error = failed ?? '';
		return failed === null;
	}

	function addPasted() {
		if (add(name, text)) {
			name = '';
			text = '';
		}
	}

	async function upload(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		for (const file of input.files ?? []) {
			if (!add(file.name.replace(/\.[^.]+$/, ''), await file.text())) break;
		}
		input.value = '';
	}
</script>

<div class="compare">
	<p class="muted">
		Paste or upload an Equalizer APO, AutoEQ, Peace or squig.link preset, or a Wavelet GraphicEQ line. It's scored against the same goal as the
		solve and drawn on the graphs.
	</p>
	<div class="entry">
		<input placeholder="Name (optional)" bind:value={name} aria-label="Preset name" />
		<textarea class="mono" rows="4" placeholder={'Preamp: -6.2 dB\nFilter 1: ON PK Fc 105 Hz Gain -3.1 dB Q 0.70'} bind:value={text} aria-label="Preset text"></textarea>
		<div class="actions">
			<button onclick={addPasted} disabled={!text.trim()}>Compare</button>
			<label class="upload">
				<span>Upload files</span>
				<input type="file" accept=".txt,text/plain" multiple onchange={upload} />
			</label>
		</div>
		{#if error}<p class="error">{error}</p>{/if}
	</div>

	{#if rows.length > 0}
		<div class="table-wrap">
			<table>
				<thead>
					<tr>
						<th>EQ</th>
						<th title="Share of the fit range outside the band or tolerance">Outside</th>
						<th title="Standard deviation of the error, 50 Hz to 10 kHz">Error SD</th>
						<th title="Root mean square of z over the fit range">rms z</th>
						<th><span class="sr-only">Remove</span></th>
					</tr>
				</thead>
				<tbody>
					{#each rows as row (row.key)}
						<tr>
							<td>
								<span class="dot" style:background={row.color}></span>
								<span class="name">{row.label}</span>
								{#if row.detail}<span class="detail">{row.detail}</span>{/if}
								{#if row.comparison?.error}<span class="error">{row.comparison.error}</span>{/if}
							</td>
							<td class="mono">{row.stats ? `${row.stats.outside_percent.toFixed(1)}%` : '-'}</td>
							<td class="mono">{row.stats ? `${row.stats.error_sd_db.toFixed(2)} dB` : '-'}</td>
							<td class="mono">{row.stats ? row.stats.rms_z.toFixed(3) : '-'}</td>
							<td>
								{#if row.comparison}
									{@const id = row.comparison.id}
									<button class="remove" onclick={() => studio.removeComparison(id)} aria-label="Remove {row.label}">Remove</button>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>

<style>
	.compare {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.muted {
		margin: 0;
		font-size: 13px;
	}
	.entry {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	textarea {
		width: 100%;
		font-size: 12px;
		resize: vertical;
	}
	.actions {
		display: flex;
		gap: 8px;
		align-items: center;
	}
	.upload {
		position: relative;
		font-size: 13px;
		color: var(--text-secondary);
		cursor: pointer;
		text-decoration: underline;
	}
	.upload input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.error {
		color: var(--danger);
		font-size: 12px;
		margin: 0;
	}
	.table-wrap {
		overflow-x: auto;
	}
	table {
		border-collapse: collapse;
		width: 100%;
		font-size: 12.5px;
	}
	th {
		text-align: left;
		color: var(--muted);
		font-weight: 600;
		padding: 4px;
		border-bottom: 1px solid var(--grid);
	}
	td {
		padding: 4px;
		border-bottom: 1px solid var(--grid);
		vertical-align: top;
	}
	.dot {
		display: inline-block;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		margin-right: 6px;
	}
	.detail {
		display: block;
		color: var(--muted);
		font-size: 11.5px;
		margin-left: 14px;
	}
	td .error {
		display: block;
		margin-left: 14px;
	}
	.remove {
		font-size: 11px;
		padding: 1px 6px;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
</style>
