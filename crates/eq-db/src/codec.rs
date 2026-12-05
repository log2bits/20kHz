//! One curve as bytes: dB in fixed steps, then the change from point to point as zigzag
//! varints. On a fine grid most changes are 0, which zstd squeezes well.

use crate::DbError;

/// Quantizes to whole steps, clamped to what an i16 holds.
pub fn quantize(values: &[f32], step: f32) -> Vec<i16> {
	values.iter().map(|value| (value / step).round().clamp(i16::MIN as f32, i16::MAX as f32) as i16).collect()
}

pub fn dequantize(steps: &[i16], step: f32) -> Vec<f32> {
	steps.iter().map(|&count| count as f32 * step).collect()
}

/// The first value as is, then each change from the one before.
pub fn encode(steps: &[i16], out: &mut Vec<u8>) {
	let mut previous = 0i32;
	for &count in steps {
		write_varint(zigzag(count as i32 - previous), out);
		previous = count as i32;
	}
}

/// Reads `out.len()` values written by `encode`, starting at `*position`.
pub fn decode(bytes: &[u8], position: &mut usize, out: &mut [i16]) -> Result<(), DbError> {
	let mut running = 0i32;
	for slot in out.iter_mut() {
		running += unzigzag(read_varint(bytes, position)?);
		*slot = i16::try_from(running).map_err(|_| DbError::new("a curve value is out of range"))?;
	}
	Ok(())
}

fn zigzag(value: i32) -> u32 {
	((value << 1) ^ (value >> 31)) as u32
}

fn unzigzag(value: u32) -> i32 {
	((value >> 1) as i32) ^ -((value & 1) as i32)
}

fn write_varint(mut value: u32, out: &mut Vec<u8>) {
	while value >= 0x80 {
		out.push((value as u8) | 0x80);
		value >>= 7;
	}
	out.push(value as u8);
}

fn read_varint(bytes: &[u8], position: &mut usize) -> Result<u32, DbError> {
	let mut value = 0u32;
	for shift in (0..35).step_by(7) {
		let byte = *bytes.get(*position).ok_or_else(|| DbError::new("a curve ends early"))?;
		*position += 1;
		value |= ((byte & 0x7f) as u32) << shift;
		if byte & 0x80 == 0 {
			return Ok(value);
		}
	}
	Err(DbError::new("a varint runs too long"))
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn a_curve_round_trips_within_half_a_step() {
		let step = 0.2;
		let values: Vec<f32> = (0..384).map(|i| 80.0 + 12.0 * (i as f32 / 20.0).sin() - (i as f32) * 0.05).collect();
		let mut bytes = Vec::new();
		encode(&quantize(&values, step), &mut bytes);
		let mut steps = vec![0i16; values.len()];
		let mut position = 0;
		decode(&bytes, &mut position, &mut steps).unwrap();
		assert_eq!(position, bytes.len());
		for (original, decoded) in values.iter().zip(dequantize(&steps, step)) {
			assert!((original - decoded).abs() <= step / 2.0 + 1e-4);
		}
	}

	#[test]
	fn zigzag_maps_small_changes_to_small_numbers() {
		for value in [-70000, -2, -1, 0, 1, 2, 70000] {
			assert_eq!(unzigzag(zigzag(value)), value);
		}
		assert_eq!(zigzag(-1), 1);
		assert_eq!(zigzag(1), 2);
	}

	#[test]
	fn a_cut_off_curve_is_an_error() {
		let mut bytes = Vec::new();
		encode(&[0, 300, -300], &mut bytes);
		let mut steps = [0i16; 3];
		assert!(decode(&bytes[..bytes.len() - 1], &mut 0, &mut steps).is_err());
	}
}
