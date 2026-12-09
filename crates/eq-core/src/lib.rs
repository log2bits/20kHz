//! 20kHz core: curves, parsers, smoothing, curve math, RBJ filters, device profiles and
//! the PEQ solver. Pure Rust with no platform dependencies, so the same code runs natively
//! (CLI, tests) and in the browser through eq-wasm.

pub mod compensation;
pub mod curve;
pub mod curve_math;
pub mod filter;
pub mod grid;
pub mod loudness;
pub mod measure;
pub mod parse;
pub mod profile;
pub mod rig_names;
pub mod smoothing;
pub mod solver;

pub use curve::{Curve, CurveMeta};
pub use filter::{Filter, FilterType};
pub use parse::preset::Preset;
pub use profile::DeviceProfile;
pub use solver::{solve, Goal, Solution, SolveOptions, SolveRequest};
