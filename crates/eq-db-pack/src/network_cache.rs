//! Fitted networks kept on disk, keyed by everything that goes into a fit, so a pack run whose
//! training data didn't change skips the training.

use std::hash::{Hash, Hasher};
use std::path::PathBuf;
use std::sync::OnceLock;

use eq_db::df_guess::Network;

use crate::network_fit::Sample;

/// The fitting code is part of the key, so changing how networks are fit misses the cache.
const FITTING_CODE: &str = include_str!("network_fit.rs");

static FOLDER: OnceLock<PathBuf> = OnceLock::new();

/// Turns the cache on for this run. Without it every network is fit fresh.
pub fn use_folder(folder: PathBuf) {
	FOLDER.get_or_init(|| folder);
}

fn key(samples: &[Sample], classes: usize, seed: u64) -> u64 {
	// SipHash with fixed keys, so the same fit has the same key in every run.
	let mut hasher = std::collections::hash_map::DefaultHasher::new();
	FITTING_CODE.hash(&mut hasher);
	(classes, seed, samples.len()).hash(&mut hasher);
	for sample in samples {
		sample.inputs.iter().for_each(|value| value.to_bits().hash(&mut hasher));
		(sample.allowed, sample.weight.to_bits()).hash(&mut hasher);
	}
	hasher.finish()
}

/// The cached network for this fit, or `fit`'s, which is then cached.
pub fn fit_or_load(samples: &[Sample], classes: usize, seed: u64, fit: impl FnOnce() -> Network) -> Network {
	let Some(folder) = FOLDER.get() else { return fit() };
	let path = folder.join(format!("{:016x}.json", key(samples, classes, seed)));
	if let Some(network) = std::fs::read(&path).ok().and_then(|bytes| serde_json::from_slice(&bytes).ok()) {
		return network;
	}
	let network = fit();
	let saved =
		std::fs::create_dir_all(folder).and_then(|()| std::fs::write(&path, serde_json::to_vec(&network).expect("networks serialize")));
	if let Err(error) = saved {
		eprintln!("couldn't cache a network in {}: {error}", folder.display());
	}
	network
}
