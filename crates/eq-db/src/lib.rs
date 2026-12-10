//! The packed headphone measurement database. The packer writes it, the app reads it.

pub mod blob;
pub mod catalog;
pub mod codec;
pub mod df_guess;
pub mod grid;
pub mod search;
pub mod similar;
pub mod updates;

use std::fmt;

#[derive(Debug, Clone, PartialEq)]
pub struct DbError(pub String);

impl DbError {
	pub fn new(message: impl Into<String>) -> DbError {
		DbError(message.into())
	}
}

impl fmt::Display for DbError {
	fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
		formatter.write_str(&self.0)
	}
}

impl std::error::Error for DbError {}

/// Undoes zstd, in pure Rust so it runs in wasm.
pub fn unzstd(bytes: &[u8]) -> Result<Vec<u8>, DbError> {
	use std::io::Read;
	let mut decoder = ruzstd::decoding::StreamingDecoder::new(bytes).map_err(|error| DbError::new(format!("bad zstd frame: {error}")))?;
	let mut out = Vec::new();
	decoder.read_to_end(&mut out).map_err(|error| DbError::new(format!("bad zstd data: {error}")))?;
	Ok(out)
}
