<script lang="ts">
	import DfChart from './DfChart.svelte';
	import { builtinDiffuseFields, loadCore, rigNames, type BuiltinDiffuseField } from '../lib/core';
	import { sweepColor } from '../lib/curveColors';

	/** The writeup on how the app picks a DF for every curve. The chart and the list come from the app's own DF list. */
	let fields = $state<BuiltinDiffuseField[]>([]);
	let error = $state('');
	let rigs = $state(new Map<string, string>());
	/** The app's own curve colors, spread across the DFs. */
	const colors = $derived(fields.map((_, index) => sweepColor(fields.length > 1 ? index / (fields.length - 1) : 0)));

	loadCore()
		.then(() => {
			fields = builtinDiffuseFields();
			rigs = new Map(rigNames().map((rig) => [rig.id, rig.name]));
		})
		.catch((reason) => (error = String(reason)));
</script>

<main>
	<p class="back"><a href="./">Back to 20kHz</a></p>
	<h1>Diffuse fields</h1>
	<p class="lede">How 20kHz decides which DF to take off each of the 40,000 or so curves in its database, what I checked, and what's still open.</p>

	<h2>Why a curve needs one</h2>
	<p>
		Put the same headphone on two measurement rigs and you get two different graphs, mostly between 2 and 10 kHz. That's the rig's ear and head shaping the sound before the
		microphone hears it. A diffuse field (DF) curve is that shaping on its own, measured or calculated for sound arriving evenly from every direction. Take the rig's DF off a
		measurement and what's left is the headphone, which is what the app's targets and EQ work with.
	</p>
	<p>So every measurement needs the DF of the rig it was measured on. Get it wrong and a headphone looks like it has a 2 or 3 dB treble problem it doesn't have.</p>

	<h2>One DF per rig</h2>
	<p>
		My first try used whatever DF file each site published. That didn't hold up. 65 sites ship squig.link's stock "Diffuse Field" whatever they measure on, so a site with a 5128
		and a site with a clone 711 coupler looked the same. Some sites publish a target as their "DF". Bry Audio Reviews' "DF" turned out to be the Etymotic target.
	</p>
	<p>
		So the app keeps one DF per rig, each from the best source I could find, and a measurement gets its DF from the rig its site states. A site's own DF file doesn't decide
		anything. Here is the list, straight from the app.
	</p>

	{#if error}
		<p class="error">The DF list didn't load. {error}</p>
	{:else if fields.length}
		<DfChart {fields} {colors} />
		<ol class="fields">
			{#each fields as field, index (field.id)}
				<li>
					<h3><span class="swatch" style:background={colors[index]}></span>{field.name} <span class="muted">({field.based_on})</span></h3>
					{#each [{ label: 'IEMs and earbuds on', rigs: field.iem_rigs }, { label: 'Headphones on', rigs: field.headphone_rigs }, { label: 'Stands in for headphones on', rigs: field.headphone_stand_ins.map((stand_in) => stand_in.rig) }] as use (use.label)}
						{#if use.rigs.length}
							<p class="rigs">
								<span class="muted">{use.label}</span>
								{#each use.rigs as rig (rig)}<code>{rigs.get(rig) ?? rig}</code>{/each}
							</p>
						{/if}
					{/each}
					<p class="source">{field.note}</p>
				</li>
			{/each}
		</ol>
	{:else}
		<p class="muted">Loading the DF list.</p>
	{/if}

	<p>
		An IEM goes past the outer ear, so IEMs on any 711-type coupler take the ISO 11904-1 eardrum DF, whatever head the coupler sits in. Headphones sit on the outer ear, so each
		pinna gets its own DF. Earbuds count as IEMs. Few sites file them apart, and the same earbud often lands on both lists.
	</p>

	<h2>How I checked each one</h2>
	<ul>
		<li><strong>ISO 11904-1.</strong> squig.link's stock "Diffuse Field" and AutoEQ's "Diffuse field ISO 11904-1" match within 0.16 dB, so the community curve really is the standard.</li>
		<li><strong>B&amp;K 5128.</strong> The community "5128 DF" matches AutoEQ's "Diffuse field 5128" within 0.28 dB. Crinacle uses it for headphones on his 5128.</li>
		<li>
			<strong>JM-1 for 5128 IEMs.</strong> Crinacle's
			<a href="https://crinacle.com/2025/02/05/the-new-2025-ief-target/">2025 IEF write-up</a> says IEMs on a 5128 should use JM-1. Joel Merrifield made it by weighting the 5128's
			own ear canal against the ISO 11904-1 average. Crinacle's file and Fox Told Me So's match within 0.16 dB, and both land within 0.4 dB of the ISO curve, which makes sense
			for a population average.
		</li>
		<li>
			<strong>KEMAR KB50xx.</strong> Griffin Silver at Headphones.com calculated it from oratory1990's free-field measurements of a KEMAR with KB5000 pinnae. Their
			<a href="https://headphones.com/blogs/features/diffuse-field">diffuse field article</a> walks through the method.
		</li>
		<li>
			<strong>KEMAR KB006x.</strong> Gadgetry Tech, listener, JaRaBa and Filk all publish the same curve, within 0.05 dB of each other. None of them says who calculated it, and I
			couldn't find out. It's still on the list so you can pick it, but the database doesn't use it. See the next section.
		</li>
	</ul>

	<h2>Two rigs without a DF that fits</h2>
	<p>
		For each site that states its rig, I tried every DF on the list and checked which one brings its curves closest to other sites' measurements of the same headphones. On every site
		that names a KB006x pinna, the KB006x DF lost. ISO 11904-1 won on Gadgetry Tech, Filk and Super Review, and KB50xx won on listener and Kuulokenurkka. Most of those rigs are a
		711 clone behind a KB006x-style pinna with no head around it, so headphones on them take ISO 11904-1 as a stand-in.
	</p>
	<p>
		RTINGS measured for years on a HEAD acoustics HMS II.3, and no DF for that head is published as numbers. The analysis used to split its curves across four DFs and leave 174
		headphones raw. ISO 11904-1 brought them closer to other sites than that in every group, so it stands in there too. A DF learned from the data did a little better, but it would
		come from RTINGS alone and take on how they seat headphones. A file called "HMSii.3 DF (RTINGS)" on one site has no known source and did worse than ISO 11904-1.
	</p>
	<p>The app marks these as stand-ins rather than verified, since the DF isn't the rig's own.</p>

	<h2>What I left out</h2>
	<ul>
		<li>B&amp;K's own 5128 curve from the 5128 manual. It runs about 5 dB above the community curve at 15 kHz, and the 5128 measurers I checked use the community one.</li>
		<li>AutoEQ's "GRAS KEMAR DF". It sits within 0.5 dB of the ISO eardrum curve, so it can't be a head with a pinna.</li>
		<li>A B&amp;K 4128 DF. Headphones.com cites it to B&amp;K's datasheet, but no site in the data measures on a 4128. Aquaphobic looked like one and turned out to be a clone 711.</li>
		<li>Bry Audio Reviews' "DF", which is the Etymotic target.</li>
	</ul>

	<h2>A test that didn't pick a winner</h2>
	<p>
		Crinacle measured 202 IEMs on both a 711 and a 5128. I hoped taking the right DF off each would make the pairs line up, and the better 5128 DF would line up better. It
		didn't work out that way. The pairs differ by about 1.9 dB RMS whichever DF comes off the 5128 side. That gap is the two couplers' ear canals, which no DF covers. So JM-1 is
		in because it's what the people measuring IEMs on a 5128 use, not because the pairs proved it.
	</p>

	<h2>Curves whose rig nobody states</h2>
	<p>
		About 13,500 measurements come from sites that say their rig, so their DF is certain, and 1,200 more take a stand-in. The certain ones get a check mark in the app. Most of the rest come from sites that don't say.
		For those, the database packer trains a small neural network on the stated ones to guess the DF from the raw curve's shape.
	</p>
	<p>
		I score it the honest way, by holding out whole sites, since a curve from a new site is what it really faces. On headphones it gets 95% of KB50xx curves right, 91% of the
		ISO 11904-1 stand-in rigs and 83% of 5128 curves. It can't tell JM-1 from ISO 11904-1 on an IEM. It called half of JM-1 curves ISO, and taking one off instead of the other
		changes how well 5128 IEM curves agree with other sites by under 0.1 dB. So it treats them as one and names ISO 11904-1.
	</p>
	<p>
		It only learns from labels that hold up. A site's stated rig can be wrong, like a site that names its new rig over years of curves from its old one. So each site's curves are
		put in the order they were measured, using the date in their files, and cut where they start to look like another rig. Each run has to look like its stated DF to networks
		that never saw that site, and no other DF may line it up better with other sites. Out of 14,647 stated curves, 80 didn't pass. Headphone Database splits right where it moved
		from a 711 clone to a 5128.
	</p>
	<p>
		A guess only counts when the network is at least 70% sure. That gives a DF to 95% of raw curves, and 99% of those are right. A curve that isn't sure can take its run's guess
		when that one is. In the app those show no mark, and their settings say how sure the guess is. The rest, about 450 curves, show a warning and no DF, so you can pick one
		yourself instead of trusting a coin flip.
	</p>
	<p>
		Before landing on the network I tried simpler ideas. Taking each DF off and picking the one that left the most typical headphone, or the closest match to another
		measurement of the same product, got 14% to 58% right. Rigs differ by much more than their DFs, so that just doesn't work. Nearest neighbors got 78% and a linear model 79%.
	</p>

	<h2>Targets</h2>
	<p>
		Sites also publish targets, like Harman or a reviewer's own, and a target is drawn on some rig too. The same file often turns up on dozens of sites, sometimes drawn on a
		different rig than the site's own. So a target's DF comes from these, in order:
	</p>
	<ol>
		<li>If the curve is exactly a DF plus a smooth tilt and shelf, within 0.25 dB, it's that DF.</li>
		<li>If at least two thirds of the sites carrying it, among those whose own DF is certain, agree, it's theirs.</li>
		<li>If the analysis is at least 70% sure, it's the guess.</li>
		<li>Otherwise it's marked unknown, and the app says so.</li>
	</ol>
	<p>
		Out of 435 distinct targets, 7 are exact, 199 come from the sites, 165 are guessed and 64 are unknown. One surprise was the delta targets, the ones with a triangle in the
		name. I assumed they were already drawn against a DF. They're raw, drawn on the site's rig like everything else.
	</p>

	<h2>Still open</h2>
	<ul>
		<li>A real DF for the HMS II.3, and for KB006x pinnae on a real KEMAR, where KB50xx fits better than the stand-in.</li>
		<li>The 711 against 5128 gap above. It's real and it's not a DF, so it needs its own fix if the app is ever going to compare IEMs across those rigs closely.</li>
		<li>Training isn't fully repeatable. Two packs from the same data gave guessed counts about 500 apart.</li>
	</ul>
	<p class="muted">Numbers are from the database pack of December 2026.</p>
</main>

<style>
	main {
		max-width: 780px;
		margin: 0 auto;
		padding: 24px 16px 64px;
		font-family: var(--font-ui);
		color: var(--text-main);
		line-height: 1.6;
		font-size: 15.5px;
	}
	h1 {
		font-size: 30px;
		margin-top: 8px;
	}
	h2 {
		font-size: 19px;
		margin-top: 36px;
	}
	.lede {
		color: var(--text-main);
		font-size: 17px;
	}
	a {
		color: var(--after);
	}
	.back {
		font-size: var(--size-body);
		margin: 0;
	}
	li {
		margin: 6px 0;
	}
	.fields {
		list-style: none;
		padding: 0;
		margin: 16px 0;
		display: grid;
		gap: 10px;
	}
	.fields li {
		margin: 0;
		padding: 12px 14px;
		background: var(--surface-1);
		border: 1px solid var(--grid);
		border-radius: var(--radius-floating);
	}
	h3 {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 15px;
	}
	.swatch {
		flex: none;
		width: 16px;
		height: 3px;
		border-radius: 2px;
	}
	.rigs {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		margin: 8px 0 0;
		font-size: var(--size-body);
	}
	code {
		font-family: var(--font-numbers);
		font-size: var(--size-small);
		padding: 1px 6px;
		background: var(--field);
		border-radius: 4px;
	}
	.source {
		margin: 8px 0 0;
		font-size: var(--size-heading);
		line-height: 1.5;
		color: var(--text-main);
	}
	.error {
		color: var(--warning-text);
	}
</style>
