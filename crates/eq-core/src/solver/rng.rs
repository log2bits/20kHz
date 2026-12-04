//! SplitMix64. Each hop try gets its own stream from (seed, stream id), so a
//! result never depends on how the work was split across threads or workers.

pub(crate) struct Rng(u64);

const GOLDEN_GAMMA: u64 = 0x9E37_79B9_7F4A_7C15;

impl Rng {
	pub(crate) fn new(seed: u64, stream: u64) -> Rng {
		let mut rng = Rng(seed ^ stream.wrapping_mul(0xD1B5_4A32_D192_ED03));
		rng.next_u64();
		rng
	}

	fn next_u64(&mut self) -> u64 {
		self.0 = self.0.wrapping_add(GOLDEN_GAMMA);
		let mut z = self.0;
		z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
		z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
		z ^ (z >> 31)
	}

	/// Uniform in [0, 1).
	pub(crate) fn next(&mut self) -> f64 {
		(self.next_u64() >> 11) as f64 / (1u64 << 53) as f64
	}

	pub(crate) fn uniform(&mut self, low: f64, high: f64) -> f64 {
		low + (high - low) * self.next()
	}

	pub(crate) fn index(&mut self, length: usize) -> usize {
		((self.next() * length as f64) as usize).min(length - 1)
	}
}
