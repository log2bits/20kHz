#!/usr/bin/env bash
# Builds eq-wasm and writes the JS glue to web/src/wasm. Needs wasm-bindgen-cli at the same
# version as the wasm-bindgen crate (cargo install wasm-bindgen-cli --version 0.2.130).
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cargo build --manifest-path "$root/Cargo.toml" -p eq-wasm --release --target wasm32-unknown-unknown
wasm-bindgen "$root/target/wasm32-unknown-unknown/release/eq_wasm.wasm" --target web --out-dir "$root/web/src/wasm"
if command -v wasm-opt > /dev/null; then
	wasm-opt -O3 "$root/web/src/wasm/eq_wasm_bg.wasm" -o "$root/web/src/wasm/eq_wasm_bg.wasm"
fi
