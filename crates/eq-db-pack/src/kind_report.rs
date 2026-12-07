//! What the pack prints about kinds: where the seed and the sites disagree, how often each
//! site files seed models right, and what the curve guesser makes of products it never saw.

use std::collections::BTreeMap;

use eq_db::catalog::Category;

use crate::grouping::Grouped;
use crate::{kind_curves, kind_sources, kinds};

const PERCENT: f64 = 100.0;
/// Sites with fewer seed models than this aren't listed one by one.
const SOURCE_CHECK_MIN_MODELS: usize = 20;

fn model_name(grouped: &Grouped, model: usize) -> String {
	format!("{} ({})", grouped.family_names[model], grouped.family_keys[model])
}

/// Where the seed, the hand corrections and the sites disagree, and how each site does.
pub fn print_kind_check(grouped: &Grouped) {
	let check = &grouped.kind_check;
	for &model in &check.seed_conflicts {
		eprintln!("Hand correction disagrees with the seed: {}", model_name(grouped, model));
	}
	eprintln!("Seed models the sites file as the other kind, {}:", check.sites_against_seed.len());
	for (model, vote) in &check.sites_against_seed {
		eprintln!("  {}: sites say {:?}, {:?}", model_name(grouped, *model), vote.kind, vote.settled);
	}
	print_source_checks(grouped);
	if !check.unused_seed_rules.is_empty() {
		eprintln!("  Seed rules matching no model: {}", check.unused_seed_rules.join(", "));
	}
}

/// How often the sites call seed models right.
fn print_source_checks(grouped: &Grouped) {
	let check = &grouped.kind_check;
	let mut all_sites = kind_sources::Tally::default();
	check.site_tallies.iter().for_each(|tally| all_sites.merge(tally));
	let line = |tally: &kind_sources::Tally| {
		format!(
			"{} of {} right ({:.1}%): in-ears {} of {}, headphones {} of {}",
			tally.right(),
			tally.total(),
			tally.right() as f64 * PERCENT / tally.total().max(1) as f64,
			tally.in_ears_called_in_ear,
			tally.in_ears,
			tally.headphones_called_headphones,
			tally.headphones
		)
	};
	eprintln!("  Site votes on seed models, every site: {}", line(&all_sites));
	let mut listed: Vec<(usize, &kind_sources::Tally)> =
		check.site_tallies.iter().enumerate().filter(|(_, tally)| tally.total() >= SOURCE_CHECK_MIN_MODELS).collect();
	listed.sort_by(|a, b| (a.1.right() as f64 / a.1.total() as f64).total_cmp(&(b.1.right() as f64 / b.1.total() as f64)));
	for (site, tally) in listed {
		eprintln!("    {} {}: {}", grouped.catalog.sites[site].name, grouped.site_folders[site], line(tally));
	}
}

fn print_calibration(bins: &[kind_sources::CalibrationBin]) {
	for (bin, counts) in bins.iter().enumerate().filter(|(_, counts)| counts.models > 0) {
		eprintln!(
			"    {:>3}-{:>3}%: {} models, said {:.0}% on average, {:.1}% really in-ears",
			bin * 100 / kind_sources::CALIBRATION_BINS,
			(bin + 1) * 100 / kind_sources::CALIBRATION_BINS,
			counts.models,
			counts.share_sum * PERCENT / counts.models as f64,
			counts.in_ears as f64 * PERCENT / counts.models as f64
		);
	}
}

/// What the curve guesser's kind outputs make of seed products it never saw, held out by
/// site and by product, then the seed products it gets wrong and the other models it doubts.
pub fn print_guesser_kinds(grouped: &Grouped) {
	for (how, products) in [("site", &grouped.guesser_kinds.by_site), ("product", &grouped.guesser_kinds.by_product)] {
		let score = kind_curves::score(products);
		eprintln!(
			"Curve guesser's kind, held out by {how}: {:?} seed products of [Headphones, Iem], {:?}% right. Of {} it was at least {:.0}% sure of, {:.1}% right.",
			score.products,
			score.products_right.map(|share| (share * PERCENT).round()),
			score.sure_products,
			kind_curves::SURE_SHARE * 100.0,
			score.sure_right * PERCENT
		);
		print_calibration(&score.calibration);
		print_log_loss(&format!("curve guesser held out by {how}"), products);
	}
	print_wrong_seed_products(grouped);
	print_weighing(grouped);
}

/// Log loss after a logistic correction fitted on the same products, which flatters every
/// model the same way.
fn print_log_loss(what: &str, products: &[(usize, f32, Category)]) {
	let calibration = kind_curves::fit_calibration(products);
	eprintln!(
		"  Log loss of the {what}, {} seed products: {:.4} raw, {:.4} calibrated with scale {:.2} and offset {:.2}",
		products.len(),
		kind_curves::log_loss(products, &Default::default()),
		kind_curves::log_loss(products, &calibration),
		calibration.scale,
		calibration.offset
	);
}

fn chance_of(kind: Category, in_ear_chance: f32) -> f32 {
	if kind == Category::Iem { in_ear_chance } else { 1.0 - in_ear_chance }
}

/// Seed products whose calibrated chance, held out by product, leans the wrong way, most
/// wrong first, each with every curve's own held-out in-ear share.
fn print_wrong_seed_products(grouped: &Grouped) {
	let Some(training) = &grouped.training else { return };
	let catalog = &grouped.catalog;
	let measurements = &catalog.measurements;
	let family_of = |measurement: usize| catalog.products[measurements.product[measurement] as usize].family as usize;
	let mut curves_of: BTreeMap<usize, Vec<(usize, f32)>> = BTreeMap::new();
	for guess in &training.kind_by_product {
		curves_of.entry(family_of(guess.measurement)).or_default().push((guess.measurement, guess.in_ear_share));
	}
	let calibration = &training.guesser.kind_calibration;
	let mut wrong: Vec<(usize, f32, Category)> = grouped
		.guesser_kinds
		.by_product
		.iter()
		.map(|&(family, share, kind)| (family, chance_of(kind, calibration.in_ear_chance(share)), kind))
		.filter(|&(_, own_chance, _)| own_chance < 0.5)
		.collect();
	wrong.sort_by(|a, b| a.1.total_cmp(&b.1));
	eprintln!("Seed products the curve guesser gets wrong held out by product, {}:", wrong.len());
	for (family, own_chance, kind) in wrong {
		eprintln!("  {} is {kind:?}: {:.0}% that", model_name(grouped, family), own_chance * PERCENT as f32);
		for &(measurement, in_ear_share) in curves_of.get(&family).into_iter().flatten() {
			let site = measurements.site[measurement] as usize;
			let filed = grouped.filed_kinds[measurement].map_or("unfiled".to_string(), |kind| format!("filed {kind:?}"));
			let rig = &catalog.rigs[measurements.rig[measurement] as usize].id;
			let df = measurements.df[measurement].map_or("no DF".to_string(), |df| catalog.diffuse_fields[df as usize].name.clone());
			eprintln!(
				"    {} {} on {rig}, {filed}, {df}: {:.0}% in-ear",
				catalog.sites[site].name,
				grouped.site_folders[site],
				in_ear_share * PERCENT as f32
			);
		}
	}
}

/// Flips listed one by one, most sure first.
const FLIPS_LISTED: usize = 150;

/// How the weighing did on seed models it never saw, what it learned, and the models it
/// moved off the sites' vote, each with its evidence.
fn print_weighing(grouped: &Grouped) {
	let Some(weighing) = &grouped.kind_weighing else { return };
	let catalog = &grouped.catalog;
	eprintln!(
		"Kind weighing: each site's record pulled toward the all-site average by {} seed models. Log odds = {:.2} x sites + {:.2} x curves + {:.2}. On seed models it never saw:",
		weighing.pseudo_models, weighing.weights[0], weighing.weights[1], weighing.weights[2]
	);
	for check in &weighing.checks {
		eprintln!("  {}: log loss {:.4}, {:.2}% right", check.name, check.log_loss, check.right * PERCENT);
	}
	let leaning: Vec<(usize, f32)> = (0..weighing.in_ear_chance.len())
		.filter_map(|model| {
			let kind = grouped.kind_votes.models[model];
			let own_chance = chance_of(kind.kind, weighing.in_ear_chance[model]);
			let checked = matches!(kind.settled, kinds::Settled::Corrected | kinds::Settled::Seeded | kinds::Settled::Weighed);
			(!checked && own_chance < 0.5).then_some((model, own_chance))
		})
		.collect();
	eprintln!(
		"  Leaning against the sites' vote without being {:.0}% sure, kept as voted: {}",
		kinds::FLIP_SURE_CHANCE * 100.0,
		leaning.iter().map(|&(model, own_chance)| format!("{} {:.0}%", model_name(grouped, model), (1.0 - own_chance) * PERCENT as f32)).collect::<Vec<_>>().join(", ")
	);
	let to_headphones = grouped.kind_flips.iter().filter(|flip| flip.to == Category::Headphones).count();
	eprintln!(
		"  Moved off the sites' vote: {} models, {to_headphones} to headphones and {} to in-ears",
		grouped.kind_flips.len(),
		grouped.kind_flips.len() - to_headphones
	);
	let mut flips: Vec<&kinds::Flip> = grouped.kind_flips.iter().collect();
	flips.sort_by(|a, b| chance_of(b.to, b.in_ear_chance).total_cmp(&chance_of(a.to, a.in_ear_chance)));
	for flip in flips.iter().take(FLIPS_LISTED) {
		let evidence = &weighing.evidence[flip.model];
		let calls: Vec<String> = evidence
			.calls
			.iter()
			.map(|&(site, kind)| {
				let weight = weighing.site_weights[site][usize::from(kind == Category::Headphones)];
				format!("{} {} {kind:?} {weight:+.1}", catalog.sites[site].name, grouped.site_folders[site])
			})
			.collect();
		let curves = evidence.curve_share.map_or("no curves".to_string(), |share| format!("curves {:.0}% in-ear", share * PERCENT as f32));
		eprintln!(
			"    {} was {:?} ({:?}), now {:?} at {:.0}%: {curves}; {}",
			model_name(grouped, flip.model),
			flip.from.kind,
			flip.from.settled,
			flip.to,
			chance_of(flip.to, flip.in_ear_chance) * PERCENT as f32,
			calls.join(", ")
		);
	}
}
