//! Every curve in one file, in blocks that decode on their own.
//!
//! Layout, little endian:
//! - magic `EQCV`, u16 format version, u16 points per curve
//! - f32 dB step, u32 curves per block, u32 curve count, u32 block count
//! - u32 byte offset of each block from the end of the header, plus one past the last
//! - the blocks, each a zstd frame of `codec::encode`d curves

use crate::codec;
use crate::DbError;

const MAGIC: &[u8; 4] = b"EQCV";
const FORMAT_VERSION: u16 = 1;
const FIXED_HEADER_BYTES: usize = 4 + 2 + 2 + 4 + 4 + 4 + 4;

pub struct BlobLayout {
	pub points: usize,
	pub step: f32,
	pub curves_per_block: usize,
}

/// Packs quantized curves. `compress` turns every block's bytes into a zstd frame each, in
/// order, so the caller can spread the work over threads.
pub fn write(curves: &[Vec<i16>], layout: &BlobLayout, compress: impl FnOnce(Vec<Vec<u8>>) -> Vec<Vec<u8>>) -> Result<Vec<u8>, DbError> {
	if curves.iter().any(|curve| curve.len() != layout.points) {
		return Err(DbError::new("every curve needs the same number of points"));
	}
	let raw_blocks: Vec<Vec<u8>> = curves
		.chunks(layout.curves_per_block)
		.map(|chunk| {
			let mut raw = Vec::new();
			chunk.iter().for_each(|curve| codec::encode(curve, &mut raw));
			raw
		})
		.collect();
	let blocks = compress(raw_blocks);
	let mut out = Vec::new();
	out.extend_from_slice(MAGIC);
	out.extend_from_slice(&FORMAT_VERSION.to_le_bytes());
	out.extend_from_slice(&(layout.points as u16).to_le_bytes());
	out.extend_from_slice(&layout.step.to_le_bytes());
	out.extend_from_slice(&(layout.curves_per_block as u32).to_le_bytes());
	out.extend_from_slice(&(curves.len() as u32).to_le_bytes());
	out.extend_from_slice(&(blocks.len() as u32).to_le_bytes());
	let mut offset = 0u32;
	for block in &blocks {
		out.extend_from_slice(&offset.to_le_bytes());
		offset += block.len() as u32;
	}
	out.extend_from_slice(&offset.to_le_bytes());
	blocks.iter().for_each(|block| out.extend_from_slice(block));
	Ok(out)
}

/// A packed curve file, decoding one block at a time and keeping the last one.
pub struct CurveBlob {
	bytes: Vec<u8>,
	points: usize,
	step: f32,
	curves_per_block: usize,
	curve_count: usize,
	offsets: Vec<usize>,
	data_start: usize,
	cached: Option<(usize, Vec<i16>)>,
}

impl CurveBlob {
	pub fn parse(bytes: Vec<u8>) -> Result<CurveBlob, DbError> {
		if bytes.len() < FIXED_HEADER_BYTES || &bytes[0..4] != MAGIC {
			return Err(DbError::new("not a curve file"));
		}
		let version = u16::from_le_bytes([bytes[4], bytes[5]]);
		if version != FORMAT_VERSION {
			return Err(DbError::new(format!("curve file version {version}, expected {FORMAT_VERSION}")));
		}
		let points = u16::from_le_bytes([bytes[6], bytes[7]]) as usize;
		let step = f32::from_le_bytes(bytes[8..12].try_into().unwrap());
		let curves_per_block = read_u32(&bytes, 12) as usize;
		let curve_count = read_u32(&bytes, 16) as usize;
		let block_count = read_u32(&bytes, 20) as usize;
		let data_start = FIXED_HEADER_BYTES + (block_count + 1) * 4;
		if bytes.len() < data_start || curves_per_block == 0 {
			return Err(DbError::new("the curve file header is cut off"));
		}
		let offsets: Vec<usize> = (0..=block_count).map(|block| read_u32(&bytes, FIXED_HEADER_BYTES + block * 4) as usize).collect();
		if data_start + offsets[block_count] != bytes.len() {
			return Err(DbError::new("the curve file is the wrong length"));
		}
		Ok(CurveBlob { bytes, points, step, curves_per_block, curve_count, offsets, data_start, cached: None })
	}

	pub fn len(&self) -> usize {
		self.curve_count
	}

	pub fn is_empty(&self) -> bool {
		self.curve_count == 0
	}

	pub fn points(&self) -> usize {
		self.points
	}

	/// One curve in dB.
	pub fn curve(&mut self, index: usize) -> Result<Vec<f32>, DbError> {
		if index >= self.curve_count {
			return Err(DbError::new(format!("no curve {index}, there are {}", self.curve_count)));
		}
		let (points, step) = (self.points, self.step);
		let start = (index % self.curves_per_block) * points;
		let steps = self.block_steps(index / self.curves_per_block)?;
		Ok(codec::dequantize(&steps[start..start + points], step))
	}

	fn block_steps(&mut self, block: usize) -> Result<&[i16], DbError> {
		if self.cached.as_ref().map(|(cached, _)| *cached) != Some(block) {
			let compressed = &self.bytes[self.data_start + self.offsets[block]..self.data_start + self.offsets[block + 1]];
			let raw = crate::unzstd(compressed)?;
			let curves_here = self.curves_per_block.min(self.curve_count - block * self.curves_per_block);
			let mut steps = vec![0i16; curves_here * self.points];
			let mut position = 0;
			for curve in steps.chunks_mut(self.points) {
				codec::decode(&raw, &mut position, curve)?;
			}
			self.cached = Some((block, steps));
		}
		Ok(&self.cached.as_ref().unwrap().1)
	}
}

fn read_u32(bytes: &[u8], at: usize) -> u32 {
	u32::from_le_bytes(bytes[at..at + 4].try_into().unwrap())
}

#[cfg(test)]
mod tests {
	use super::*;

	/// A stored block, uncompressed: a zstd "raw" frame wraps the bytes as is.
	fn raw_frame(data: &[u8]) -> Vec<u8> {
		let mut frame = vec![0x28, 0xb5, 0x2f, 0xfd];
		// Frame header: single segment, 4-byte content size.
		frame.push(0b1010_0000);
		frame.extend_from_slice(&(data.len() as u32).to_le_bytes());
		// One last raw block: header is (size << 3) | (type 0 << 1) | last.
		let header = ((data.len() as u32) << 3) | 1;
		frame.extend_from_slice(&header.to_le_bytes()[..3]);
		frame.extend_from_slice(data);
		frame
	}

	fn raw_frames(blocks: Vec<Vec<u8>>) -> Vec<Vec<u8>> {
		blocks.iter().map(|block| raw_frame(block)).collect()
	}

	#[test]
	fn curves_come_back_from_any_block() {
		let layout = BlobLayout { points: 8, step: 0.5, curves_per_block: 3 };
		let curves: Vec<Vec<i16>> = (0..7).map(|curve| (0..8).map(|point| (curve * 10 + point) as i16).collect()).collect();
		let bytes = write(&curves, &layout, raw_frames).unwrap();
		let mut blob = CurveBlob::parse(bytes).unwrap();
		assert_eq!(blob.len(), 7);
		for index in [6, 0, 4, 4, 2] {
			let expected: Vec<f32> = curves[index].iter().map(|&count| count as f32 * 0.5).collect();
			assert_eq!(blob.curve(index).unwrap(), expected);
		}
		assert!(blob.curve(7).is_err());
	}

	#[test]
	fn a_truncated_file_is_refused() {
		let layout = BlobLayout { points: 4, step: 1.0, curves_per_block: 2 };
		let bytes = write(&[vec![1, 2, 3, 4]], &layout, raw_frames).unwrap();
		assert!(CurveBlob::parse(bytes[..bytes.len() - 1].to_vec()).is_err());
		assert!(CurveBlob::parse(b"nope".to_vec()).is_err());
	}
}
