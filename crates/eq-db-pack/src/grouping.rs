//! Puts measurements into products, drops peqDB's and AutoEQ's copies of curves other
//! sources already have, orders everything so a product's curves sit together, and builds the catalog.

use std::collections::{BTreeMap, HashMap};
use std::fmt::Write;
use std::path::Path;

use eq_db::catalog::{self, Catalog, Category, Compensation, Measurements, Product, Rig, Site};
use eq_db::similar;
use serde::Deserialize;

use crate::brand_names;
use crate::compensation::{self, Measured};
use crate::df_training::{self, KindInfo, Training};
use crate::diffuse_fields;
use crate::kind_curves;
use crate::kind_evidence;
use crate::kind_settling;
use crate::kind_seed;
use crate::kind_sources;
use crate::kinds;
use crate::input::{Record, SiteInfo, TargetRecord};
use crate::site_targets;
use crate::label_trust::{self, Trust};
use crate::measured_at;
use crate::naming::{self, Brands, ParsedName};
use crate::population::{self, Population};
use crate::rig_conversion::{self, Conversion};
use crate::segments;
use crate::spread::{self, Spread};
use eq_db::df_guess::GuessOutput;

const PEQDB: &str = "peqdb";
const PEQDB_URL: &str = "https://peqdb.com/studio/";
const AUTOEQ: &str = "autoeq";
/// Sources that re-host other measurers' curves. A copy gives way to a direct source, or to
/// a re-host earlier in this list.
const REHOSTS: &[&str] = &[PEQDB, AUTOEQ];
/// A re-hosted curve this close to another source's curve of the same product is that curve.
const DUPLICATE_RMS_DB: f32 = 0.5;
/// The rig id the scraper gives a curve when its site doesn't say.
const UNKNOWN_RIG: &str = "unknown";
/// Models of one brand this close in shape with similar names are flagged for review.
const REVIEW_RMS_DB: f32 = 0.6;

/// Model keys that name the same thing, as `brand/model` to `brand/model`. Hand-kept, since
/// names alone can't tell "HD 650/HD 6XX" is the HD 650.
#[derive(Debug, Default, Deserialize)]
pub struct Aliases {
	#[serde(default)]
	models: HashMap<String, String>,
}

impl Aliases {
	pub fn load(path: &Path) -> Result<Aliases, String> {
		let text = std::fs::read_to_string(path).map_err(|error| format!("{}: {error}", path.display()))?;
		serde_json::from_str(&text).map_err(|error| format!("{}: {error}", path.display()))
	}

	fn resolve(&self, key: String) -> String {
		self.models.get(&key).cloned().unwrap_or(key)
	}
}

pub struct Grouped {
	pub catalog: Catalog,
	/// How brand and model spellings were lined up.
	pub name_changes: brand_names::Changes,
	/// Each family's kind and how it was settled, by family.
	pub kind_votes: kinds::Votes,
	pub kind_check: KindCheck,
	/// Per measurement, the kind its site files it as, when it says.
	pub filed_kinds: Vec<Option<Category>>,
	/// The curve guesser's mean held-out in-ear share per seed product.
	pub guesser_kinds: GuesserKinds,
	/// How everything known about each model was weighed into its kind. None without a guesser.
	pub kind_weighing: Option<kind_evidence::Weighing>,
	/// Models whose kind the weighing changed from the sites' vote.
	pub kind_flips: Vec<kinds::Flip>,
	/// The DF guesser, learned from sites that state their rig. None when too few DFs had
	/// measurements to learn from.
	pub training: Option<Training>,
	/// Sites that don't state a rig whose curves mostly look compensated or not like
	/// measurements, with which.
	pub flagged_sites: Vec<(usize, GuessOutput)>,
	/// How sites' stated DFs held up before the guesser learned from them, and what networks
	/// trained on every stated DF got right on sites they never saw.
	pub trust: Option<Trust>,
	pub stated_accuracy: Option<f64>,
	/// Measurements whose own guess wasn't sure but their run's was, so they took the run's.
	pub run_fallbacks: usize,
	/// Runs of sites without a stated rig whose dated curves split into more than one.
	pub split_runs: Vec<RunSummary>,
	/// Every curve in blob order, left before right.
	pub curves: Vec<Vec<f32>>,
	/// One per product.
	pub shapes: Vec<Option<Vec<f32>>>,
	pub family_count: usize,
	pub dropped_copies: usize,
	/// Of those, re-hosted copies that gave way to the measurer's own site on the same rig.
	pub superseded_copies: BTreeMap<String, usize>,
	pub family_keys: Vec<String>,
	pub family_names: Vec<String>,
	family_measurements: Vec<usize>,
	family_shapes: Vec<Option<Vec<f32>>>,
	/// Per catalog site: its folder on the source, what it measures, and its Diffuse Field.
	pub site_folders: Vec<String>,
	pub site_categories: Vec<Category>,
	/// Per site, its DF when it states its one rig, so its targets may be drawn on it.
	pub site_verified_df: Vec<Option<u32>>,
	/// Each of the catalog's Diffuse Fields as a curve, in its order.
	pub diffuse_field_curves: Vec<Vec<f32>>,
	/// How much measurements of one product disagree, per category.
	pub spreads: Vec<Spread>,
	/// What a product of each category typically measures like, and how products differ.
	pub populations: Vec<Population>,
	/// Conversions to the 5128, by index into the DFs before unused ones are dropped.
	pub conversions: Vec<Conversion>,
}

/// What the curve guesser's kind outputs make of curves it never saw.
#[derive(Default)]
pub struct GuesserKinds {
	/// Per seed product: its family, the mean held-out in-ear share, and its kind.
	pub by_site: Vec<(usize, f32, Category)>,
	pub by_product: Vec<(usize, f32, Category)>,
}

/// Where the seed, the hand corrections and the sites disagree.
pub struct KindCheck {
	/// Families whose hand correction disagrees with the seed.
	pub seed_conflicts: Vec<usize>,
	/// Seeded families the sites' vote puts down as the other kind, with that vote.
	pub sites_against_seed: Vec<(usize, kinds::ModelKind)>,
	/// Each site's calls on seed models, by site.
	pub site_tallies: Vec<kind_sources::Tally>,
	pub unused_seed_rules: Vec<String>,
}

/// One kept measurement, before it gets its place in the catalog.
struct Entry {
	record: usize,
	name: ParsedName,
	family_key: String,
	product_key: String,
	site_key: (String, String),
	/// None when neither the site nor the record says.
	kind: Option<Category>,
	average: Vec<f32>,
}

/// The files kept by hand that grouping reads.
pub struct HandKept {
	pub aliases: Aliases,
	pub kind_corrections: kinds::Corrections,
	pub kind_seed: kind_seed::Seed,
}

/// `target_curves` is parallel to `target_records`, the targets the sites publish.
pub fn group(
	records: &[Record],
	curves: &[[Option<Vec<f32>>; 3]],
	sites: &[SiteInfo],
	hand_kept: &HandKept,
	target_records: &[TargetRecord],
	target_curves: &[Option<Vec<f32>>],
) -> Grouped {
	let HandKept { aliases, kind_corrections, kind_seed } = hand_kept;
	let site_info: HashMap<(&str, &str), &SiteInfo> =
		sites.iter().map(|site| ((site.source.as_str(), site.folder.as_str()), site)).collect();
	let brands =
		Brands::new(records.iter().filter(|record| is_direct(record) && !record.brand.is_empty()).map(|record| record.brand.as_str()));
	let mut names: Vec<ParsedName> = records
		.iter()
		.map(|record| {
			let (name, extra) = source_name(record);
			naming::parse(&name, &extra, &brands)
		})
		.collect();
	naming::resolve_collaborations(&mut names);
	let name_changes = brand_names::resolve(&mut names);
	let site_keys: Vec<String> = records.iter().map(|record| format!("{}|{}", record.source, record.folder)).collect();
	naming::resolve_sample_suffixes(&mut names, &site_keys.iter().map(String::as_str).collect::<Vec<_>>());

	let mut entries: Vec<Entry> = names
		.into_iter()
		.enumerate()
		.filter_map(|(index, name)| {
			if name.is_too_short() {
				return None;
			}
			let average = average_of(&curves[index])?;
			let record = &records[index];
			let family_key = aliases.resolve(format!("{}/{}", name.brand_key(), name.model_key()));
			let product_key = format!("{family_key}|{}", name.variant_key());
			let info = site_info.get(&(record.source.as_str(), record.folder.as_str())).copied();
			Some(Entry {
				record: index,
				family_key,
				product_key,
				site_key: (record.source.clone(), record.folder.clone()),
				kind: name.kind_tag.or_else(|| kind_of(record, info)),
				name,
				average,
			})
		})
		.collect();

	let before = entries.len();
	let superseded_copies = drop_rehost_copies(&mut entries, records);
	let dropped_copies = before - entries.len();

	let brand_names =
		best_spellings(entries.iter().map(|entry| (entry.name.brand_key(), entry.name.brand.clone(), &records[entry.record])));
	let model_names =
		best_spellings(entries.iter().map(|entry| (entry.family_key.clone(), entry.name.model.clone(), &records[entry.record])));
	let variant_names =
		best_spellings(entries.iter().map(|entry| (entry.product_key.clone(), entry.name.variant.clone(), &records[entry.record])));
	let brand_of = |entry: &Entry| brand_names[&entry.name.brand_key()].clone();
	entries.sort_by_cached_key(|entry| {
		(
			brand_of(entry).to_lowercase(),
			model_names[&entry.family_key].to_lowercase(),
			entry.family_key.clone(),
			variant_names[&entry.product_key].to_lowercase(),
			entry.product_key.clone(),
			records[entry.record].measurer.to_lowercase(),
			entry.name.sample.clone(),
		)
	});

	let mut ids = Ids::default();
	let mut products: Vec<Product> = Vec::new();
	let mut family_keys: Vec<String> = Vec::new();
	let mut measurements = Measurements::default();
	let mut catalog_sites: Vec<Site> = Vec::new();
	let mut site_folders: Vec<String> = Vec::new();
	let mut rig_named_site_wide: Vec<bool> = Vec::new();
	let mut rigs: Vec<Rig> = Vec::new();
	let mut measurers: Vec<String> = Vec::new();
	let mut brand_list: Vec<String> = Vec::new();
	let mut blob_curves: Vec<Vec<f32>> = Vec::new();
	let mut kind_labels: Vec<kinds::Label> = Vec::new();

	for entry in &entries {
		let record = &records[entry.record];
		let brand = ids.brand.id(entry.name.brand_key(), || brand_list.push(brand_of(entry)));
		let family = ids.family.id(entry.family_key.clone(), || family_keys.push(entry.family_key.clone()));
		let product = ids.product.id(entry.product_key.clone(), || {
			products.push(Product {
				brand: brand as u32,
				model: model_names[&entry.family_key].clone(),
				variant: variant_names[&entry.product_key].clone(),
				family: family as u32,
				category: Category::Iem,
			});
		});
		let site = ids.site.id(format!("{}|{}", entry.site_key.0, entry.site_key.1), || {
			catalog_sites.push(site_entry(record, sites));
			site_folders.push(record.folder.clone());
			rig_named_site_wide.push(site_info.get(&(record.source.as_str(), record.folder.as_str())).is_some_and(|info| info.rig_named_site_wide()));
		});
		kind_labels.push(kinds::Label { model: family, site, kind: entry.kind });
		let rig = ids.rig.id(record.rig.clone(), || rigs.push(Rig { id: record.rig.clone(), label: record.rig_label.clone() }));
		let measurer = ids.measurer.id(record.measurer.clone(), || measurers.push(record.measurer.clone()));

		let mut channels = 0;
		for (curve, bit) in curves[entry.record].iter().zip([catalog::LEFT, catalog::RIGHT, catalog::AVERAGE]) {
			if let Some(curve) = curve {
				channels |= bit;
				blob_curves.push(curve.clone());
			}
		}
		measurements.product.push(product as u32);
		measurements.site.push(site as u16);
		measurements.measurer.push(measurer as u16);
		measurements.rig.push(rig as u8);
		measurements.channels.push(channels);
		measurements.sample.push(entry.name.sample.clone());
		measurements.label.push(record.model.clone());
		measurements.url.push(record.url.clone());
	}
	let mut kind_votes = kinds::vote(&kind_labels, &family_keys, kind_corrections);
	let filed_kinds: Vec<Option<Category>> = kind_labels.iter().map(|label| label.kind).collect();
	let seed_kinds = kind_seed.kinds(&family_keys);
	let seed_conflicts: Vec<usize> = (0..family_keys.len())
		.filter(|&index| kind_votes.models[index].settled == kinds::Settled::Corrected)
		.filter(|&index| seed_kinds[index].is_some_and(|kind| kind != kind_votes.models[index].kind))
		.collect();
	let sites_against_seed: Vec<(usize, kinds::ModelKind)> = (0..family_keys.len())
		.filter(|&index| !matches!(kind_votes.models[index].settled, kinds::Settled::Corrected | kinds::Settled::Unlabeled))
		.filter(|&index| seed_kinds[index].is_some_and(|kind| kind != kind_votes.models[index].kind))
		.map(|index| (index, kind_votes.models[index]))
		.collect();
	kinds::apply_seed(&mut kind_votes, &seed_kinds);
	let kind_check = KindCheck {
		seed_conflicts,
		sites_against_seed,
		site_tallies: kind_sources::site_tallies(&kind_labels, &seed_kinds, catalog_sites.len()),
		unused_seed_rules: kind_seed.unused_rules(&family_keys),
	};
	for product in &mut products {
		product.category = kind_votes.models[product.family as usize].kind;
	}

	// A site that doesn't say what kind it holds goes with most of its products.
	let site_categories: Vec<Category> = catalog_sites
		.iter()
		.zip(&site_folders)
		.enumerate()
		.map(|(index, (site, folder))| {
			let info = site_info.get(&(site.source.as_str(), folder.as_str())).copied();
			site_kind(&site.source, folder, info).unwrap_or_else(|| {
				let members = measurements.site.iter().zip(&measurements.product).filter(|(&site, _)| site as usize == index);
				diffuse_fields::most_common(members.map(|(_, &product)| products[product as usize].category))
			})
		})
		.collect();
	let mut measured: Vec<Measured> = entries
		.iter()
		.enumerate()
		.map(|(index, entry)| Measured {
			site: measurements.site[index] as usize,
			category: products[measurements.product[index] as usize].category,
			curve: &entry.average,
		})
		.collect();
	let fields = diffuse_fields::builtin();
	let (stated_df, mut measurement_compensation): (Vec<Option<u32>>, Vec<Compensation>) =
		measured.iter().zip(&measurements.rig).map(|(entry, &rig)| diffuse_fields::stated(&rigs[rig as usize].id, entry.category)).unzip();
	let mut measurement_df = stated_df.clone();
	let site_verified_df = site_dfs(catalog_sites.len(), &measurements.site, &measurement_df);
	let record_order = measured_at::order_keys(records);
	let order: Vec<Option<f64>> = entries.iter().map(|entry| record_order[entry.record]).collect();
	let mut stated_with = vec![false; fields.curves.len()];
	stated_df.iter().flatten().for_each(|&df| stated_with[df as usize] = true);
	let site_of = site_targets::site_index(&catalog_sites, &site_folders);
	let training_targets = site_targets::sure_for_training(
		target_records,
		target_curves,
		&site_of,
		&site_categories,
		&fields.curves,
		&stated_with,
		&site_verified_df,
	);
	let kind_info: Vec<KindInfo> = measurements
		.product
		.iter()
		.map(|&product| {
			let family = products[product as usize].family as usize;
			KindInfo { family, seed: seed_kinds[family] }
		})
		.collect();
	let held_out = df_training::held_out_guesses(&measured, &stated_df, &kind_info, &fields.curves, &training_targets);
	let trust = held_out
		.as_ref()
		.map(|held_out| label_trust::check(&measured, &measurements.product, &order, &stated_df, &fields.curves, held_out, &rig_named_site_wide));
	let mut training_df = trust.as_ref().map_or(stated_df.clone(), |trust| trust.training_df.clone());
	for ((df, &rig), entry) in training_df.iter_mut().zip(&measurements.rig).zip(&measured) {
		if !diffuse_fields::teaches_guesser(&rigs[rig as usize].id, entry.category) {
			*df = None;
		}
	}
	let training = df_training::train(&measured, &training_df, &kind_info, &fields.curves, &training_targets);
	let mut guesser_kinds = GuesserKinds::default();
	if let Some(training) = &training {
		let family_of: Vec<usize> = kind_info.iter().map(|info| info.family).collect();
		let seed_of: Vec<Option<Category>> = kind_info.iter().map(|info| info.seed).collect();
		guesser_kinds.by_site = kind_curves::per_product(&training.kind_by_site, &family_of, &seed_of);
		guesser_kinds.by_product = kind_curves::per_product(&training.kind_by_product, &family_of, &seed_of);
	}
	// Everything known about each model's kind decides the ones outside the seed and the hand
	// corrections, and a model that changes kind takes its rigs' DFs for the new one.
	let mut kind_weighing = None;
	let mut kind_flips = Vec::new();
	let mut reweighed = vec![false; measured.len()];
	if let Some(training) = &training {
		let family_of: Vec<usize> = kind_info.iter().map(|info| info.family).collect();
		let weighing = kind_settling::weigh(training, &measured, &family_of, &kind_labels, &seed_kinds, catalog_sites.len());
		kind_flips = kinds::settle_by_weight(&mut kind_votes, &weighing.in_ear_chance);
		let flipped: HashMap<usize, Category> = kind_flips.iter().map(|flip| (flip.model, flip.to)).collect();
		for product in &mut products {
			if let Some(&kind) = flipped.get(&(product.family as usize)) {
				product.category = kind;
			}
		}
		for (index, entry) in measured.iter_mut().enumerate() {
			let Some(&kind) = flipped.get(&family_of[index]) else { continue };
			entry.category = kind;
			(measurement_df[index], measurement_compensation[index]) = diffuse_fields::stated(&rigs[measurements.rig[index] as usize].id, kind);
			reweighed[index] = true;
		}
		kind_weighing = Some(weighing);
	}
	let mut flagged_sites = Vec::new();
	let mut guess_sureness = vec![0u8; measured.len()];
	let mut run_fallbacks = 0;
	let mut split_runs = Vec::new();
	if let Some(training) = &training {
		flagged_sites = df_training::flag_sites(&training.guesser, &measured, &measurement_df, catalog_sites.len());
		let outputs = &training.guesser.outputs;
		let probabilities = df_training::probabilities(&training.guesser, &measured, &measurement_df);
		let members: Vec<segments::Member> = measured
			.iter()
			.enumerate()
			.map(|(index, entry)| segments::Member {
				site: entry.site,
				category: entry.category,
				stated_df: None,
				order: order[index],
				probabilities: probabilities[index].as_deref(),
			})
			.collect();
		let runs = segments::find(&members);
		let mut runs_per_site: HashMap<(usize, Category), usize> = HashMap::new();
		runs.iter().filter(|run| run.span.is_some()).for_each(|run| *runs_per_site.entry((run.site, run.category)).or_default() += 1);
		split_runs = runs
			.iter()
			.filter(|run| runs_per_site.get(&(run.site, run.category)).is_some_and(|&count| count > 1) && run.span.is_some())
			.map(|run| {
				let likeliest = segments::likeliest(&run.vote);
				RunSummary { site: run.site, span: run.span, curves: run.members.len(), looks_like: outputs[likeliest], share: run.vote[likeliest] }
			})
			.collect();
		// A curve's own guess when it's sure, or else its run's when that's sure.
		for run in runs {
			let run_guess = df_training::sure_df(outputs, &run.vote);
			for &member in &run.members {
				let own_guess = probabilities[member].as_deref().and_then(|own| df_training::sure_df(outputs, own));
				run_fallbacks += usize::from(own_guess.is_none() && run_guess.is_some());
				if let Some((df, sureness)) = own_guess.or(run_guess) {
					measurement_df[member] = Some(df);
					measurement_compensation[member] = Compensation::Guessed;
					guess_sureness[member] = df_training::shown_sureness(sureness);
				}
			}
		}
	}
	if let Some(trust) = &trust {
		// A model that changed kind was checked as the other one.
		for &(member, df, sureness) in trust.rig_changes.iter().filter(|(member, _, _)| !reweighed[*member]) {
			measurement_df[member] = Some(df);
			measurement_compensation[member] = Compensation::Guessed;
			guess_sureness[member] = df_training::shown_sureness(sureness);
		}
	}
	let family_of: Vec<u32> = measurements.product.iter().map(|&product| products[product as usize].family).collect();
	let columns = rig_conversion::Measurements {
		measured: &measured,
		family: &family_of,
		df: &measurement_df,
		compensation: &measurement_compensation,
	};
	let conversions = rig_conversion::conversions(&columns, &fields.list, &fields.curves);
	// Shapes compare curves as the app draws them, converted to the 5128.
	let converted_dfs: Vec<(Category, u32, Vec<f32>)> = conversions
		.iter()
		.map(|conversion| {
			let df = &fields.curves[conversion.from as usize];
			(conversion.category, conversion.from, df.iter().zip(&conversion.gain).map(|(df, gain)| df - gain).collect())
		})
		.collect();
	let measurement_dfs: Vec<Option<&[f32]>> = measured
		.iter()
		.zip(&measurement_df)
		.map(|(entry, field)| {
			let field = (*field)?;
			let converted = converted_dfs.iter().find(|(category, from, _)| *category == entry.category && *from == field);
			Some(converted.map_or(fields.curves[field as usize].as_slice(), |(_, _, curve)| curve.as_slice()))
		})
		.collect();
	let compensated = compensation::compensate(&measured, &measurement_dfs);
	let in_reference = |category: Category, df: u32| {
		Some(df) == rig_conversion::reference_df(category, &fields.list)
			|| converted_dfs.iter().any(|(each, from, _)| *each == category && *from == df)
	};
	let reference_curves: Vec<Option<Vec<f64>>> = measured
		.iter()
		.zip(&measurement_df)
		.zip(&measurement_dfs)
		.map(|((entry, df), field)| {
			let (df, field) = ((*df)?, (*field)?);
			in_reference(entry.category, df).then(|| entry.curve.iter().zip(field).map(|(value, df)| f64::from(value - df)).collect())
		})
		.collect();
	let by_product = spread::product_sites(&measured, &measurements.product, &reference_curves);
	let spreads = spread::spreads(&by_product);
	let populations = population::populations(&by_product, &spreads);
	measurements.df = measurement_df;
	measurements.compensation = measurement_compensation;
	measurements.guess_sureness = guess_sureness;
	let shapes = mean_shapes(products.len(), &measurements.product, &compensated);
	let family_shapes = mean_shapes(family_keys.len(), &products_to_families(&products, &measurements.product), &compensated);
	let mut family_measurements = vec![0; family_keys.len()];
	measurements.product.iter().for_each(|&product| family_measurements[products[product as usize].family as usize] += 1);
	let family_names: Vec<String> = family_keys.iter().map(|key| model_names[key].clone()).collect();

	let catalog = Catalog {
		format: catalog::CATALOG_FORMAT,
		rigs,
		sites: catalog_sites,
		measurers,
		brands: brand_list,
		products,
		measurements,
		targets: Vec::new(),
		diffuse_fields: fields.list,
		rig_conversions: Vec::new(),
		df_guesser: None,
	};
	Grouped {
		name_changes,
		kind_votes,
		kind_check,
		filed_kinds,
		kind_weighing,
		kind_flips,
		guesser_kinds,
		catalog,
		curves: blob_curves,
		shapes,
		family_count: family_keys.len(),
		dropped_copies,
		superseded_copies,
		family_keys,
		family_names,
		family_measurements,
		family_shapes,
		site_folders,
		site_categories,
		diffuse_field_curves: fields.curves,
		spreads,
		populations,
		conversions,
		training,
		flagged_sites,
		stated_accuracy: held_out.as_ref().map(|held_out| held_out.accuracy),
		trust,
		run_fallbacks,
		split_runs,
		site_verified_df,
	}
}

/// One run of a site's curves without a stated rig, for the log.
pub struct RunSummary {
	pub site: usize,
	pub span: Option<(f64, f64)>,
	pub curves: usize,
	pub looks_like: GuessOutput,
	pub share: f32,
}

/// What a site measures, for its targets. Sites name it, except headphonedatabase.com.
/// Words in a folder's path that name a kind of headphone.
const HEADPHONE_FOLDER_WORDS: [&str; 3] = ["headphone", "over-ear", "on-ear"];
const IEM_FOLDER_WORDS: [&str; 4] = ["iem", "in-ear", "earphone", "earbud"];

/// The kind of headphone a site's folder holds. Some sites give a rig there instead, like
/// squig.link's "5128" databases, and then the folder's path decides when it names a kind.
/// None when nothing says.
fn site_kind(source: &str, folder: &str, info: Option<&SiteInfo>) -> Option<Category> {
	match info.and_then(|site| site.category.as_deref()) {
		Some("Headphones") => Some(Category::Headphones),
		Some("IEMs" | "Earbuds") => Some(Category::Iem),
		_ if source == "headphonedatabase" => Some(Category::Headphones),
		_ => kind_in_path(folder),
	}
}

fn kind_in_path(folder: &str) -> Option<Category> {
	let folder = folder.to_lowercase();
	if HEADPHONE_FOLDER_WORDS.iter().any(|word| folder.contains(word)) {
		Some(Category::Headphones)
	} else if IEM_FOLDER_WORDS.iter().any(|word| folder.contains(word)) {
		Some(Category::Iem)
	} else {
		None
	}
}

/// Small ids handed out in order of first use.
#[derive(Default)]
struct Ids {
	brand: IdMap,
	family: IdMap,
	product: IdMap,
	site: IdMap,
	rig: IdMap,
	measurer: IdMap,
}

#[derive(Default)]
struct IdMap(HashMap<String, usize>);

impl IdMap {
	/// The id for `key`, calling `on_new` the first time it shows up.
	fn id(&mut self, key: String, on_new: impl FnOnce()) -> usize {
		let next = self.0.len();
		*self.0.entry(key).or_insert_with(|| {
			on_new();
			next
		})
	}
}

/// peqDB keeps model and variant apart in its share link, `phones=measurer|model|variant`.
fn source_name(record: &Record) -> (String, String) {
	if record.source == PEQDB {
		if let Some(phones) = query_value(&record.url, "phones") {
			let parts: Vec<&str> = phones.split('|').collect();
			if parts.len() == 3 {
				return (parts[1].to_string(), parts[2].to_string());
			}
		}
	}
	(record.model.clone(), String::new())
}

fn query_value(url: &str, key: &str) -> Option<String> {
	let query = url.split_once('?')?.1;
	let raw = query.split('&').find_map(|pair| pair.strip_prefix(&format!("{key}=")))?;
	percent_decode(&raw.replace('+', " "))
}

fn percent_decode(text: &str) -> Option<String> {
	let bytes = text.as_bytes();
	let mut out = Vec::with_capacity(bytes.len());
	let mut index = 0;
	while index < bytes.len() {
		if bytes[index] == b'%' && index + 2 < bytes.len() {
			out.push(u8::from_str_radix(std::str::from_utf8(&bytes[index + 1..index + 3]).ok()?, 16).ok()?);
			index += 3;
		} else {
			out.push(bytes[index]);
			index += 1;
		}
	}
	String::from_utf8(out).ok()
}

fn average_of(channels: &[Option<Vec<f32>>; 3]) -> Option<Vec<f32>> {
	match channels {
		[_, _, Some(average)] => Some(average.clone()),
		[Some(left), Some(right), None] => Some(left.iter().zip(right).map(|(a, b)| (a + b) / 2.0).collect()),
		[Some(only), None, None] | [None, Some(only), None] => Some(only.clone()),
		[None, None, None] => None,
	}
}

/// What the site says a record is, or else what the record says, or else a kind its measurer's
/// name ends with, like "Earphones Archive (IEMs)". None when nothing says, so the product's
/// other measurements decide.
fn kind_of(record: &Record, site: Option<&SiteInfo>) -> Option<Category> {
	site_kind(&record.source, &record.folder, site)
		.or(match record.category.as_deref() {
			Some("OE") => Some(Category::Headphones),
			Some("IE") => Some(Category::Iem),
			_ => None,
		})
		.or_else(|| kind_in_name(&record.measurer))
}

/// Only the words in a name's closing brackets, so a site called something like Headphones.com
/// doesn't file all its IEMs as headphones.
fn kind_in_name(name: &str) -> Option<Category> {
	let inside = name.trim().strip_suffix(')')?.rsplit_once('(')?.1;
	kind_in_path(inside)
}

fn site_entry(record: &Record, sites: &[SiteInfo]) -> Site {
	let info = sites.iter().find(|site| site.source == record.source && site.folder == record.folder);
	let url = if record.source == PEQDB {
		PEQDB_URL.to_string()
	} else {
		match info.and_then(|site| site.base.clone()) {
			Some(base) => format!("{}{}", base.trim_end_matches('/'), record.folder),
			None => origin_of(&record.url),
		}
	};
	Site { source: record.source.clone(), name: record.measurer.clone(), url }
}

fn origin_of(url: &str) -> String {
	let after_scheme = url.find("://").map_or(0, |at| at + 3);
	let end = url[after_scheme..].find('/').map_or(url.len(), |at| after_scheme + at);
	format!("{}/", &url[..end])
}

/// 0 for a source that measures itself, then each re-host in `REHOSTS` order.
fn rehost_rank(record: &Record) -> usize {
	REHOSTS.iter().position(|source| *source == record.source).map_or(0, |position| position + 1)
}

fn is_direct(record: &Record) -> bool {
	rehost_rank(record) == 0
}

/// Drops a re-hosted measurement when a source ranked before it has the same product with a
/// curve this close, or when the same measurer has the product on their own site on the same
/// rig. peqDB and AutoEQ re-host many measurers who also run their own site, and a copy taken
/// before the measurer revised a result no longer matches it. Returns how many of the second
/// kind went, by measurer.
fn drop_rehost_copies(entries: &mut Vec<Entry>, records: &[Record]) -> BTreeMap<String, usize> {
	let shapes: Vec<Vec<f32>> = entries.iter().map(|entry| similar::shape_of(&entry.average)).collect();
	let ranks: Vec<usize> = entries.iter().map(|entry| rehost_rank(&records[entry.record])).collect();
	let measurers: Vec<String> = entries.iter().map(|entry| measurer_key(&records[entry.record].measurer)).collect();
	let mut by_product: HashMap<&str, Vec<usize>> = HashMap::new();
	for (index, entry) in entries.iter().enumerate() {
		by_product.entry(entry.product_key.as_str()).or_default().push(index);
	}
	let same_take = |index: usize, other: usize| {
		let (record, other_record) = (&records[entries[index].record], &records[entries[other].record]);
		ranks[other] == 0 && measurers[other] == measurers[index] && record.rig != UNKNOWN_RIG && record.rig == other_record.rig
	};
	let mut superseded: BTreeMap<String, usize> = BTreeMap::new();
	let keep: Vec<bool> = entries
		.iter()
		.enumerate()
		.map(|(index, entry)| {
			if ranks[index] == 0 {
				return true;
			}
			let same_product = &by_product[entry.product_key.as_str()];
			if same_product.iter().any(|&other| ranks[other] < ranks[index] && rms_difference(&shapes[index], &shapes[other]) < DUPLICATE_RMS_DB) {
				return false;
			}
			if same_product.iter().any(|&other| same_take(index, other)) {
				*superseded.entry(records[entry.record].measurer.clone()).or_default() += 1;
				return false;
			}
			true
		})
		.collect();
	let mut flags = keep.into_iter();
	entries.retain(|_| flags.next().unwrap());
	superseded
}

/// A measurer's name as different sources spell it: "RTINGS", "Rtings" and "rtings" match.
fn measurer_key(name: &str) -> String {
	name.chars().filter(char::is_ascii_alphanumeric).collect::<String>().to_lowercase()
}

fn rms_difference(a: &[f32], b: &[f32]) -> f32 {
	(a.iter().zip(b).map(|(a, b)| (a - b).powi(2)).sum::<f32>() / a.len() as f32).sqrt()
}

/// The spelling to show for each key: the most common one outside peqDB, which writes
/// names in capitals.
fn best_spellings<'a>(spellings: impl Iterator<Item = (String, String, &'a Record)>) -> HashMap<String, String> {
	let mut counts: HashMap<String, BTreeMap<String, (usize, usize)>> = HashMap::new();
	for (key, spelling, record) in spellings {
		let (direct, total) = counts.entry(key).or_default().entry(spelling).or_default();
		*direct += usize::from(is_direct(record));
		*total += 1;
	}
	counts
		.into_iter()
		.map(|(key, options)| {
			let best = options
				.iter()
				.max_by_key(|(spelling, counts)| (**counts, std::cmp::Reverse(spelling.len())))
				.map(|(spelling, _)| spelling.clone())
				.unwrap_or_default();
			(key, best)
		})
		.collect()
}

/// Per site, the DF its measurements take off when every one of them has the same DF from
/// its stated rig, so its targets are likely drawn on that rig.
fn site_dfs(site_count: usize, measurement_sites: &[u16], measurement_df: &[Option<u32>]) -> Vec<Option<u32>> {
	let mut site_df: Vec<Option<Option<u32>>> = vec![None; site_count];
	for (&site, &df) in measurement_sites.iter().zip(measurement_df) {
		let seen = &mut site_df[site as usize];
		*seen = match *seen {
			None => Some(df),
			Some(only) if only == df => Some(df),
			_ => Some(None),
		};
	}
	site_df.into_iter().map(Option::flatten).collect()
}

/// Each group's shape: the average of its members' shapes, when any have one.
fn mean_shapes(group_count: usize, group_of: &[u32], shapes: &[Option<Vec<f32>>]) -> Vec<Option<Vec<f32>>> {
	let mut sums: Vec<Option<(Vec<f32>, usize)>> = vec![None; group_count];
	for (&group, shape) in group_of.iter().zip(shapes) {
		let Some(shape) = shape else { continue };
		let (sum, count) = sums[group as usize].get_or_insert_with(|| (vec![0.0; shape.len()], 0));
		sum.iter_mut().zip(shape).for_each(|(total, value)| *total += value);
		*count += 1;
	}
	sums.into_iter().map(|entry| entry.map(|(sum, count)| sum.into_iter().map(|total| total / count as f32).collect())).collect()
}

fn products_to_families(products: &[Product], measurement_products: &[u32]) -> Vec<u32> {
	measurement_products.iter().map(|&product| products[product as usize].family).collect()
}

/// Models of one brand whose names nearly match and whose shapes nearly match. Candidates
/// for `aliases.json`, for a person to check.
pub fn review(grouped: &Grouped) -> String {
	let mut by_brand: HashMap<&str, Vec<usize>> = HashMap::new();
	for (family, key) in grouped.family_keys.iter().enumerate() {
		by_brand.entry(key.split('/').next().unwrap_or("")).or_default().push(family);
	}
	let mut pairs: Vec<(f32, usize, usize)> = Vec::new();
	for families in by_brand.values() {
		for (position, &first) in families.iter().enumerate() {
			for &second in &families[position + 1..] {
				let (Some(a), Some(b)) = (&grouped.family_shapes[first], &grouped.family_shapes[second]) else { continue };
				let model_a = grouped.family_keys[first].split('/').nth(1).unwrap_or("");
				let model_b = grouped.family_keys[second].split('/').nth(1).unwrap_or("");
				if !names_nearly_match(model_a, model_b) {
					continue;
				}
				let distance = rms_difference(a, b);
				if distance < REVIEW_RMS_DB {
					pairs.push((distance, first, second));
				}
			}
		}
	}
	pairs.sort_by(|a, b| a.0.total_cmp(&b.0));
	let mut out = String::from(
		"# Models that may be the same. Add a line to aliases.json to merge them.\n# rms dB | key (measurements) | key (measurements)\n",
	);
	for (distance, first, second) in pairs {
		let _ = writeln!(
			out,
			"{distance:.2} | {} \"{}\" ({}) | {} \"{}\" ({})",
			grouped.family_keys[first],
			grouped.family_names[first],
			grouped.family_measurements[first],
			grouped.family_keys[second],
			grouped.family_names[second],
			grouped.family_measurements[second]
		);
	}
	out
}

/// One key inside the other, or one letter apart. A difference of only digits, as in
/// "hype2" and "hype4" or "aria" and "aria2", is a different model.
fn names_nearly_match(a: &str, b: &str) -> bool {
	if a.len() < 3 || b.len() < 3 {
		return false;
	}
	let (short, long) = if a.len() <= b.len() { (a, b) } else { (b, a) };
	let difference = if long.contains(short) { long.replacen(short, "", 1) } else { one_edit_difference(short, long).unwrap_or_default() };
	!difference.is_empty() && !difference.chars().all(|character| character.is_ascii_digit())
}

/// The letters that differ when `short` and `long` are one letter swapped or added apart.
fn one_edit_difference(short: &str, long: &str) -> Option<String> {
	let (short, long): (Vec<char>, Vec<char>) = (short.chars().collect(), long.chars().collect());
	if long.len() - short.len() > 1 {
		return None;
	}
	let prefix = short.iter().zip(long.iter()).take_while(|(x, y)| x == y).count();
	let short_skip = usize::from(short.len() == long.len());
	let rest_matches = short.get(prefix + short_skip..).unwrap_or(&[]) == long.get(prefix + 1..).unwrap_or(&[]);
	rest_matches.then(|| {
		short.get(prefix..prefix + short_skip).into_iter().flatten().chain(long.get(prefix..prefix + 1).into_iter().flatten()).collect()
	})
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn peqdb_share_links_split_model_and_variant() {
		let url = "https://peqdb.com/studio/?phones=PEQdB%7CAKG+EO-IG955%7C%28Spinfit+W1+-+v2%29";
		assert_eq!(query_value(url, "phones").unwrap(), "PEQdB|AKG EO-IG955|(Spinfit W1 - v2)");
	}

	#[test]
	fn near_names() {
		assert!(names_nearly_match("blessing2", "blessing2dusk"));
		assert!(names_nearly_match("hd650", "hd650hd6xx"));
		assert!(names_nearly_match("zerored", "zeroreb"));
		assert!(!names_nearly_match("hd650", "hd660"));
		assert!(!names_nearly_match("aria", "aria2"));
		assert!(!names_nearly_match("hd650", "hd800"));
		assert!(!names_nearly_match("s8", "s8pro"));
	}

	#[test]
	fn a_site_naming_a_rig_takes_its_kind_from_the_folder() {
		let info = |folder: &str, category: &str| SiteInfo { source: "site".into(), folder: folder.into(), base: None, category: Some(category.into()), rig_source: None, rig_marker: None };
		let kind = |folder: &str, category: &str| site_kind("site", folder, Some(&info(folder, category)));
		assert_eq!(kind("/headphones/", "5128"), Some(Category::Headphones));
		assert_eq!(kind("/iem/5128/", "5128"), Some(Category::Iem));
		assert_eq!(kind("/5128/", "5128"), None);
		assert_eq!(kind("/", "Earbuds"), Some(Category::Iem));
		assert_eq!(kind("/earbuds/", "5128"), Some(Category::Iem));
		assert_eq!(kind("/iems/", "Headphones"), Some(Category::Headphones), "what the site says comes first");
	}

	#[test]
	fn a_measurer_name_files_a_kind_only_in_its_closing_brackets() {
		assert_eq!(kind_in_name("Earphones Archive (IEMs)"), Some(Category::Iem));
		assert_eq!(kind_in_name("Earphones Archive (headphones)"), Some(Category::Headphones));
		assert_eq!(kind_in_name("Sai (In-Ears)"), Some(Category::Iem));
		assert_eq!(kind_in_name("Headphones.com"), None);
	}

	fn entry_of(record: usize, records: &[Record], average: Vec<f32>) -> Entry {
		let brands = Brands::new(std::iter::empty());
		let name = naming::parse(&records[record].model, "", &brands);
		Entry {
			record,
			family_key: format!("{}/{}", name.brand_key(), name.model_key()),
			product_key: "anker/lifeq20|".to_string(),
			site_key: (records[record].source.clone(), records[record].folder.clone()),
			kind: Some(Category::Headphones),
			name,
			average,
		}
	}

	fn record_from(source: &str, measurer: &str, rig: &str) -> Record {
		Record {
			source: source.to_string(),
			measurer: measurer.to_string(),
			folder: "/".to_string(),
			rig: rig.to_string(),
			rig_label: String::new(),
			model: "Anker Soundcore Life Q20".to_string(),
			brand: String::new(),
			channels: BTreeMap::new(),
			url: String::new(),
			category: None,
			header: None,
		}
	}

	#[test]
	fn a_measurers_own_site_wins_over_their_older_copy_on_the_same_rig() {
		let records = [
			record_from("rtings", "RTINGS", "bk-5128"),
			record_from(AUTOEQ, "Rtings", "bk-5128"),
			record_from(AUTOEQ, "rtings", "hms-ii3"),
			record_from(AUTOEQ, "oratory1990", "bk-5128"),
		];
		let current: Vec<f32> = (0..eq_db::grid::GRID_POINTS).map(|point| (point as f32 / 40.0).sin() * 6.0).collect();
		let revised: Vec<f32> = current.iter().map(|value| -value).collect();
		let mut entries: Vec<Entry> = (0..records.len()).map(|record| entry_of(record, &records, if record == 0 { current.clone() } else { revised.clone() })).collect();
		let superseded = drop_rehost_copies(&mut entries, &records);
		let kept: Vec<usize> = entries.iter().map(|entry| entry.record).collect();
		assert_eq!(kept, [0, 2, 3], "another rig or another measurer stays");
		assert_eq!(superseded.get("Rtings"), Some(&1));
	}

	#[test]
	fn origins() {
		assert_eq!(origin_of("https://headphonedatabase.com/measurements?ids=1"), "https://headphonedatabase.com/");
	}
}
