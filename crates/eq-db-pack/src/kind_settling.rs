//! Gathers what's known of each model's kind for the weighing: its sites' calls, and its
//! curves' mean in-ear share from networks that never saw that product, or from the trained
//! guesser for curves it didn't learn from.

use eq_db::catalog::Category;

use crate::compensation::Measured;
use crate::df_training::{KindHeldOut, Training};
use crate::kind_curves;
use crate::kind_evidence::{self, ModelEvidence, Weighing};
use crate::kinds::Label;

/// `family_of` is per measurement, and `seed` per family.
pub fn weigh(
	training: &Training,
	measured: &[Measured],
	family_of: &[usize],
	labels: &[Label],
	seed: &[Option<Category>],
	site_count: usize,
) -> Weighing {
	let mut shares: Vec<Option<f32>> = vec![None; measured.len()];
	for guess in &training.kind_by_product {
		shares[guess.measurement] = Some(guess.in_ear_share);
	}
	let unseen: Vec<KindHeldOut> = measured
		.iter()
		.enumerate()
		.filter(|(index, _)| shares[*index].is_none())
		.filter_map(|(measurement, entry)| Some(KindHeldOut { measurement, in_ear_share: training.guesser.in_ear_share(entry.curve)? }))
		.collect();
	let every_curve: Vec<KindHeldOut> = training.kind_by_product.iter().copied().chain(unseen).collect();
	let curve_shares = kind_curves::mean_by_family(&every_curve, family_of, seed.len());
	let evidence: Vec<ModelEvidence> = kind_evidence::site_calls(labels, seed.len())
		.into_iter()
		.zip(curve_shares)
		.map(|(calls, curve_share)| ModelEvidence { calls, curve_share })
		.collect();
	kind_evidence::weigh(evidence, labels, seed, site_count)
}
