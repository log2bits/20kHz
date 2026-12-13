<script lang="ts">
	import DfChart from './DfChart.svelte';
	import { builtinDiffuseFields, loadCore, rigNames, type BuiltinDiffuseField } from '../lib/core';
	import { sweepColor } from '../lib/curveColors';

	/** The writeup on how the app picks a DF for every curve. The chart and the list come from the app's own DF list. */
	let fields = $state<BuiltinDiffuseField[]>([]);
	let error = $state('');
	let rigs = $state(new Map<string, string>());
	const isTakenOff = (field: BuiltinDiffuseField) => field.iem_rigs.length + field.headphone_rigs.length + field.headphone_stand_ins.length > 0;
	/** The DFs measurements take off, and the rest the database carries for picking by hand. */
	const takenOff = $derived(fields.filter(isTakenOff));
	const alsoListed = $derived(fields.filter((field) => !isTakenOff(field)));

	/** The app's own curve colors, spread across one group of DFs. */
	function colorsFor(group: BuiltinDiffuseField[]): string[] {
		return group.map((_, index) => sweepColor(group.length > 1 ? index / (group.length - 1) : 0));
	}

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
		anything. When two sources fit the data about the same, I take the newer one with its method written down, which mostly means Headphones.com's. Here is the list, straight
		from the app.
	</p>

	{#snippet fieldList(group: BuiltinDiffuseField[])}
		{@const colors = colorsFor(group)}
		<DfChart fields={group} {colors} />
		<ol class="fields">
			{#each group as field, index (field.id)}
				<li>
					<h3><span class="swatch" style:background={colors[index]}></span>{field.name}</h3>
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
	{/snippet}

	{#if error}
		<p class="error">The DF list didn't load. {error}</p>
	{:else if fields.length}
		{@render fieldList(takenOff)}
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
		<li>
			<strong>B&amp;K 5128 for IEMs.</strong> Headphones.com put the 5128's own ear canal, which they measured, behind the average human blocked-canal DF from a large set of real
			heads. Crinacle's
			<a href="https://crinacle.com/2025/02/05/the-new-2025-ief-target/">2025 IEF write-up</a> uses JM-1 instead, Joel Merrifield's estimate of the same thing. They're within 0.8 dB
			RMS, most of it from 8 to 10 kHz, where Headphones.com's is 2 to 4 dB lower. I went with the one built from measured parts.
		</li>
		<li>
			<strong>B&amp;K 5128 for headphones.</strong> Headphones.com's comes from B&amp;K's free-field data, averaged by oratory1990 with Blaine LaCross. The community "5128 DF"
			Crinacle and AutoEQ use is within 0.3 dB RMS of it, but nobody documents who calculated it.
		</li>
		<li>
			<strong>KEMAR KB500x on RA0045.</strong> Headphones.com's, from HRTFs oratory1990 measured in a lab on a KEMAR with KB5000 pinnae and the RA0045, the ear simulator most
			KEMARs have. It's within 0.55 dB RMS of their earlier KB50xx file. Their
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
		that names a KB006x pinna, the KB006x DF lost. Most of those rigs are a 711 clone behind a KEMAR-style pinna with no head around it. With the RA0045 DF as the stand-in,
		every one of those sites lines up with the others well enough to pass the label check below. With ISO 11904-1, listener, Super Review and Kuulokenurkka didn't.
	</p>
	<p>
		RTINGS measured for years on a HEAD acoustics HMS II.3, and no DF for that head is published as numbers. The analysis used to split its curves across four DFs and leave 174
		headphones raw. ISO 11904-1 brought them closer to other sites than that in every group, so it stands in there. A DF learned from the data did a little better, but it would
		come from RTINGS alone and take on how they seat headphones. A file called "HMSii.3 DF (RTINGS)" on one site has no known source and did worse than ISO 11904-1.
	</p>
	<p>The app marks these as stand-ins rather than verified, since the DF isn't the rig's own.</p>

	<h2>Other DFs in the database</h2>
	<p>
		No rig takes these by default, but the database carries them so you can pick one for a curve or compare them yourself. They're other people's versions of the same rigs, and a
		few rigs nothing in the data is measured on. Bry Audio Reviews' "DF" is the one I left out, since it's the Etymotic target.
	</p>
	{#if alsoListed.length}
		{@render fieldList(alsoListed)}
	{/if}

	<h2>Which DF fits best</h2>
	<p>
		Products measured on two rigs should agree once each rig's DF is off, so the gap that's left says how well a pair of DFs fits. Swapping one DF moves every product's gap by the
		difference between the two DFs, so every pair can be scored from the same measurements. The database packer does this for every rig pair with enough products measured both
		ways.
	</p>
	<p>
		On 669 IEMs measured on both a 711 and a 5128, ISO 11904-1 and JM-1 leave 2.2 dB RMS below 6 kHz and 1.9 dB from 6 to 12 kHz. ISO 11904-1 and Headphones.com's 5128 IEM DF
		leave 2.4 and 2.6 dB. Their 711 delta with their 5128 IEM DF leaves 0.3 and 1.6 dB. None of these settle it. Their delta was made from this same kind of data, IEMs on both
		couplers, so it closes the gap by design. JM-1 was made by pulling the 5128 toward the ISO average, so it agrees with ISO partly by design too. And below 6 kHz the app's
		conversion to the 5128 takes out whatever gap a pair leaves anyway. So I picked by how each DF was made.
	</p>
	<p>
		On 253 headphones measured on both a KEMAR and a 5128, Headphones.com's RA0045 and 5128 DFs leave 0.55 dB below 6 kHz and 1.6 dB from 6 to 12 kHz, against 0.85 and 1.25 for the
		DFs I used before. Their file for the RA0402 coupler leaves 3.7 dB in the treble, so the KEMAR sites in the data are likely not on that one.
	</p>

	<h2>Curves whose rig nobody states</h2>
	<p>
		About 13,900 measurements come from sites that say their rig, so their DF is certain, and 2,200 more take a stand-in. The certain ones get a check mark in the app. Most of the rest come from sites that don't say.
		For those, the database packer trains a small neural network on the stated ones to guess the DF from the raw curve's shape.
	</p>
	<p>
		I score it the honest way, by holding out whole sites, since a curve from a new site is what it really faces. On IEMs it gets 87% of 711 curves right and 79% of 5128
		curves. On headphones it gets 87% of KEMAR curves, stand-ins included, and 82% of 5128 curves. The two IEM DFs are close, so on an IEM
		it's really telling the rig apart, from the bass and the ear canal. That matters, since a 711 IEM gets converted to read like a 5128 and a 5128 one doesn't.
	</p>
	<p>
		It only learns from labels that hold up. A site's stated rig can be wrong, like a site that names its new rig over years of curves from its old one. So each site's curves are
		put in the order they were measured, using the date in their files, and cut where they start to look like another rig. Each run has to look like its stated DF to networks
		that never saw that site, and no other DF may line it up better with other sites. Out of 15,264 stated curves, 262 didn't pass. Headphone Database splits right where it moved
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
		<li>A real DF for the HMS II.3 and for KB006x pinnae.</li>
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
		border-radius: var(--radius-panel);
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
		background: var(--surface-2);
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
