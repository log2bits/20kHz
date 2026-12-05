// Compression experiments for scraped headphone FR curves.
//
// All curves are resampled (by the Python loader) onto one 384-point log grid,
// stored as a raw f32 matrix in curves.bin, with rows.tsv giving each row's
// source, measurement directory (its "group", shared by the L and R channels)
// and channel. This benchmarks several schemes for size vs reconstruction error
// in dB, so we can pick an operating point for the app's packed asset.
//
// Run: cargo run --release -- <scratch_dir> [stage...]

use rayon::prelude::*;
use std::path::Path;

const N_BINS: usize = 384;

struct Dataset {
    n: usize,
    data: Vec<f32>, // row-major n x N_BINS
    source: Vec<String>,
    group: Vec<String>,
    channel: Vec<String>,
}

impl Dataset {
    fn row(&self, i: usize) -> &[f32] {
        &self.data[i * N_BINS..(i + 1) * N_BINS]
    }
}

fn load(scratch: &str) -> Dataset {
    let bytes = std::fs::read(Path::new(scratch).join("curves.bin")).unwrap();
    let n = bytes.len() / (N_BINS * 4);
    let mut data = vec![0f32; n * N_BINS];
    for (i, chunk) in bytes.chunks_exact(4).enumerate() {
        data[i] = f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]);
    }
    let tsv = std::fs::read_to_string(Path::new(scratch).join("rows.tsv")).unwrap();
    let (mut source, mut group, mut channel) = (Vec::new(), Vec::new(), Vec::new());
    for line in tsv.lines() {
        let mut it = line.split('\t');
        source.push(it.next().unwrap_or("").to_string());
        group.push(it.next().unwrap_or("").to_string());
        channel.push(it.next().unwrap_or("").to_string());
    }
    assert_eq!(source.len(), n);
    Dataset { n, data, source, group, channel }
}

// Absolute error in dB between the original matrix and a reconstruction.
fn errors(orig: &[f32], recon: &[f32]) -> (f64, f64, f64) {
    let mut d: Vec<f32> = orig.iter().zip(recon).map(|(a, b)| (a - b).abs()).collect();
    let mean = d.iter().map(|&x| x as f64).sum::<f64>() / d.len() as f64;
    d.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let p99 = d[((d.len() as f64) * 0.99) as usize] as f64;
    let max = *d.last().unwrap() as f64;
    (mean, p99, max)
}

fn zstd_len(data: &[u8], level: i32) -> usize {
    zstd::stream::encode_all(data, level).unwrap().len()
}

fn xz_len(data: &[u8]) -> usize {
    use std::io::Write;
    use std::process::{Command, Stdio};
    let mut c = Command::new("xz")
        .args(["-9e", "-T0", "-q", "-c"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    c.stdin.take().unwrap().write_all(data).unwrap();
    c.wait_with_output().unwrap().stdout.len()
}

// Zigzag + LEB128 varint: small signed deltas become one byte, rare big ones
// spill to more. No per-curve side info needed.
fn push_varint(out: &mut Vec<u8>, value: i64) {
    let mut z = ((value << 1) ^ (value >> 63)) as u64;
    loop {
        let byte = (z & 0x7f) as u8;
        z >>= 7;
        if z == 0 {
            out.push(byte);
            break;
        }
        out.push(byte | 0x80);
    }
}

fn report(name: &str, bytes: usize, n: usize, float_bytes: usize, err: Option<(f64, f64, f64)>) {
    let ratio = float_bytes as f64 / bytes as f64;
    print!(
        "{:<36} {:8.2} MB  {:7.1} B/curve  {:6.1}x",
        name,
        bytes as f64 / 1e6,
        bytes as f64 / n as f64,
        ratio
    );
    if let Some((mean, p99, max)) = err {
        print!("   mean {:.4}  p99 {:.3}  max {:.3} dB", mean, p99, max);
    }
    println!();
}

// Per-curve linear quantization to `bits`-bit unsigned codes; returns codes plus
// the per-curve lo/span needed to reconstruct.
fn quantize_rows(data: &[f32], n: usize, bits: u32) -> (Vec<i32>, Vec<f32>, Vec<f32>) {
    let levels = ((1u32 << bits) - 1) as f32;
    let mut codes = vec![0i32; n * N_BINS];
    let mut lo = vec![0f32; n];
    let mut span = vec![0f32; n];
    for i in 0..n {
        let row = &data[i * N_BINS..(i + 1) * N_BINS];
        let (mut mn, mut mx) = (f32::INFINITY, f32::NEG_INFINITY);
        for &v in row {
            mn = mn.min(v);
            mx = mx.max(v);
        }
        let s = (mx - mn).max(1e-6);
        lo[i] = mn;
        span[i] = s;
        for j in 0..N_BINS {
            codes[i * N_BINS + j] = ((row[j] - mn) / s * levels).round() as i32;
        }
    }
    (codes, lo, span)
}

fn dequantize_rows(codes: &[i32], lo: &[f32], span: &[f32], n: usize, bits: u32) -> Vec<f32> {
    let levels = ((1u32 << bits) - 1) as f32;
    let mut out = vec![0f32; n * N_BINS];
    for i in 0..n {
        for j in 0..N_BINS {
            out[i * N_BINS + j] = codes[i * N_BINS + j] as f32 / levels * span[i] + lo[i];
        }
    }
    out
}

// Delta along frequency within each curve, as bytes ready for the entropy stage.
fn freq_delta_bytes(codes: &[i32], n: usize, bits: u32) -> Vec<u8> {
    let mut out = Vec::with_capacity(n * N_BINS * (bits as usize / 8));
    for i in 0..n {
        let mut prev = 0i32;
        for j in 0..N_BINS {
            let c = codes[i * N_BINS + j];
            let d = c - prev;
            prev = c;
            if bits == 8 {
                out.push(d as i8 as u8);
            } else {
                out.extend_from_slice(&(d as i16).to_le_bytes());
            }
        }
    }
    out
}

fn f32_bytes(v: &[f32]) -> Vec<u8> {
    let mut b = Vec::with_capacity(v.len() * 4);
    for &x in v {
        b.extend_from_slice(&x.to_le_bytes());
    }
    b
}

fn stage_baselines(ds: &Dataset, float_bytes: usize) {
    println!("=== baselines ===");
    for bits in [16u32, 8] {
        let (codes, lo, span) = quantize_rows(&ds.data, ds.n, bits);
        let recon = dequantize_rows(&codes, &lo, &span, ds.n, bits);
        let err = errors(&ds.data, &recon);
        let delta = freq_delta_bytes(&codes, ds.n, bits);
        let side = f32_bytes(&lo).len() + f32_bytes(&span).len();
        let sz = zstd_len(&delta, 19) + side;
        report(&format!("int{bits}/row delta-f + zstd"), sz, ds.n, float_bytes, Some(err));
    }
}

// ---- PCA over all curves: a shared basis plus per-curve coefficients ----

fn mean_vec(data: &[f32], n: usize) -> Vec<f64> {
    let mut m = vec![0f64; N_BINS];
    for i in 0..n {
        for j in 0..N_BINS {
            m[j] += data[i * N_BINS + j] as f64;
        }
    }
    for x in m.iter_mut() {
        *x /= n as f64;
    }
    m
}

// 384x384 covariance of the mean-centered data, accumulated in f64.
fn covariance(data: &[f32], n: usize, mean: &[f64]) -> Vec<f64> {
    (0..n)
        .into_par_iter()
        .fold(
            || vec![0f64; N_BINS * N_BINS],
            |mut acc, i| {
                let row = &data[i * N_BINS..(i + 1) * N_BINS];
                let c: Vec<f64> = (0..N_BINS).map(|j| row[j] as f64 - mean[j]).collect();
                for a in 0..N_BINS {
                    let ca = c[a];
                    let base = a * N_BINS;
                    for b in a..N_BINS {
                        acc[base + b] += ca * c[b];
                    }
                }
                acc
            },
        )
        .reduce(
            || vec![0f64; N_BINS * N_BINS],
            |mut x, y| {
                for i in 0..x.len() {
                    x[i] += y[i];
                }
                x
            },
        )
}

fn matvec(c: &[f64], v: &[f64]) -> Vec<f64> {
    // c holds only the upper triangle (symmetric); read both halves.
    let mut out = vec![0f64; N_BINS];
    for a in 0..N_BINS {
        let base = a * N_BINS;
        let mut s = 0f64;
        for b in 0..N_BINS {
            let cv = if b >= a { c[base + b] } else { c[b * N_BINS + a] };
            s += cv * v[b];
        }
        out[a] = s;
    }
    out
}

// Top-K eigenvectors by power iteration with deflation.
fn top_eigenvectors(mut c: Vec<f64>, k: usize, n: usize) -> Vec<Vec<f32>> {
    for x in c.iter_mut() {
        *x /= n as f64;
    }
    let mut basis = Vec::new();
    for comp in 0..k {
        let mut v = vec![0f64; N_BINS];
        v[comp % N_BINS] = 1.0;
        v[0] += 0.123; // break symmetry
        let mut norm = v.iter().map(|x| x * x).sum::<f64>().sqrt();
        for x in v.iter_mut() {
            *x /= norm;
        }
        let mut lambda = 0.0;
        for _ in 0..200 {
            let w = matvec(&c, &v);
            lambda = v.iter().zip(&w).map(|(a, b)| a * b).sum::<f64>();
            norm = w.iter().map(|x| x * x).sum::<f64>().sqrt();
            if norm < 1e-12 {
                break;
            }
            let nv: Vec<f64> = w.iter().map(|x| x / norm).collect();
            let diff: f64 = nv.iter().zip(&v).map(|(a, b)| (a - b).abs()).sum();
            v = nv;
            if diff < 1e-10 {
                break;
            }
        }
        // Deflate: C -= lambda * v v^T (upper triangle only).
        for a in 0..N_BINS {
            let base = a * N_BINS;
            for b in a..N_BINS {
                c[base + b] -= lambda * v[a] * v[b];
            }
        }
        basis.push(v.iter().map(|&x| x as f32).collect());
    }
    basis
}

// Shared mean + top-K basis for the whole dataset.
fn compute_pca(ds: &Dataset, k: usize) -> (Vec<f32>, Vec<Vec<f32>>) {
    let mean = mean_vec(&ds.data, ds.n);
    let cov = covariance(&ds.data, ds.n, &mean);
    let basis = top_eigenvectors(cov, k, ds.n);
    (mean.iter().map(|&x| x as f32).collect(), basis)
}

// Quantize each curve's projection onto the basis to int8 per component, and
// return the reconstructed PCA approximation (what the decoder would rebuild).
fn pca_reconstruct(ds: &Dataset, mean32: &[f32], basis: &[Vec<f32>], k: usize) -> (Vec<f32>, Vec<i8>, Vec<f32>) {
    let coeffs: Vec<Vec<f32>> = (0..ds.n)
        .into_par_iter()
        .map(|i| {
            let row = ds.row(i);
            let centered: Vec<f32> = (0..N_BINS).map(|j| row[j] - mean32[j]).collect();
            (0..k)
                .map(|c| {
                    let bc = &basis[c];
                    (0..N_BINS).map(|j| centered[j] * bc[j]).sum::<f32>()
                })
                .collect()
        })
        .collect();
    let mut comp_scale = vec![0f32; k];
    for c in 0..k {
        let mut mx = 0f32;
        for i in 0..ds.n {
            mx = mx.max(coeffs[i][c].abs());
        }
        comp_scale[c] = mx.max(1e-9) / 127.0;
    }
    let mut q = vec![0i8; ds.n * k];
    for i in 0..ds.n {
        for c in 0..k {
            q[i * k + c] = (coeffs[i][c] / comp_scale[c]).round().clamp(-127.0, 127.0) as i8;
        }
    }
    let recon: Vec<f32> = (0..ds.n)
        .into_par_iter()
        .flat_map(|i| {
            let mut out = mean32.to_vec();
            for c in 0..k {
                let coeff = q[i * k + c] as f32 * comp_scale[c];
                let bc = &basis[c];
                for j in 0..N_BINS {
                    out[j] += coeff * bc[j];
                }
            }
            out
        })
        .collect();
    (recon, q, comp_scale)
}

// PCA for the smooth shape, then a global-step residual to bound the error.
// Error is the residual step/2; the PCA part just makes the residual smaller and
// more compressible than the raw curve.
fn stage_pcaresid(ds: &Dataset, float_bytes: usize, ks: &[usize], step: f32) {
    println!("=== PCA shape + global-step residual + zstd (residual step {step}) ===");
    let maxk = *ks.iter().max().unwrap();
    let (mean32, basis) = compute_pca(ds, maxk);
    for &k in ks {
        let (pca_recon, q, comp_scale) = pca_reconstruct(ds, &mean32, &basis, k);
        let mut recon = vec![0f32; ds.data.len()];
        let mut resid = Vec::with_capacity(ds.data.len());
        for i in 0..ds.n {
            let mut prev = 0i64;
            for j in 0..N_BINS {
                let idx = i * N_BINS + j;
                let code = ((ds.data[idx] - pca_recon[idx]) / step).round() as i64;
                push_varint(&mut resid, code - prev);
                prev = code;
                recon[idx] = pca_recon[idx] + code as f32 * step;
            }
        }
        let err = errors(&ds.data, &recon);
        let coeff_bytes: Vec<u8> = q.iter().map(|&x| x as u8).collect();
        let overhead = basis[..k].iter().map(|v| v.len() * 4).sum::<usize>()
            + mean32.len() * 4
            + comp_scale.len() * 4;
        let sz = zstd_len(&coeff_bytes, 19) + zstd_len(&resid, 19) + overhead;
        report(&format!("PCA+resid k={k}"), sz, ds.n, float_bytes, Some(err));
    }
}

fn stage_pca(ds: &Dataset, float_bytes: usize, ks: &[usize]) {
    println!("=== global PCA basis (shared) + per-curve int8 coeffs + zstd ===");
    let mean = mean_vec(&ds.data, ds.n);
    let cov = covariance(&ds.data, ds.n, &mean);
    let maxk = *ks.iter().max().unwrap();
    let basis = top_eigenvectors(cov, maxk, ds.n);
    let mean32: Vec<f32> = mean.iter().map(|&x| x as f32).collect();

    for &k in ks {
        // Project every curve onto the first k basis vectors.
        let coeffs: Vec<Vec<f32>> = (0..ds.n)
            .into_par_iter()
            .map(|i| {
                let row = ds.row(i);
                let centered: Vec<f32> =
                    (0..N_BINS).map(|j| row[j] - mean32[j]).collect();
                (0..k)
                    .map(|c| {
                        let bc = &basis[c];
                        let mut s = 0f32;
                        for j in 0..N_BINS {
                            s += centered[j] * bc[j];
                        }
                        s
                    })
                    .collect()
            })
            .collect();

        // Per-component int8 quantization (each component has its own scale).
        let mut comp_scale = vec![0f32; k];
        for c in 0..k {
            let mut mx = 0f32;
            for i in 0..ds.n {
                mx = mx.max(coeffs[i][c].abs());
            }
            comp_scale[c] = mx.max(1e-9) / 127.0;
        }
        let mut q = vec![0i8; ds.n * k];
        for i in 0..ds.n {
            for c in 0..k {
                let code = (coeffs[i][c] / comp_scale[c]).round().clamp(-127.0, 127.0);
                q[i * k + c] = code as i8;
            }
        }
        // Reconstruct from quantized coeffs.
        let recon: Vec<f32> = (0..ds.n)
            .into_par_iter()
            .flat_map(|i| {
                let mut out = mean32.clone();
                for c in 0..k {
                    let coeff = q[i * k + c] as f32 * comp_scale[c];
                    let bc = &basis[c];
                    for j in 0..N_BINS {
                        out[j] += coeff * bc[j];
                    }
                }
                out
            })
            .collect();
        let err = errors(&ds.data, &recon);

        let coeff_bytes: Vec<u8> = q.iter().map(|&x| x as u8).collect();
        let basis_bytes = basis[..k].iter().flat_map(|v| f32_bytes(v)).count()
            + f32_bytes(&mean32).len()
            + f32_bytes(&comp_scale).len();
        let sz = zstd_len(&coeff_bytes, 19) + basis_bytes;
        report(
            &format!("PCA k={k} int8"),
            sz,
            ds.n,
            float_bytes,
            Some(err),
        );
    }
}

// Reorder curves so similar shapes are adjacent, then predict each curve from
// the previous one (vertical delta) before the freq delta. Tests whether the
// cross-curve redundancy (many near-duplicate measurements) can be squeezed
// beyond what zstd's match window already finds. Row order isn't semantic, so
// reordering is free (the manifest just lists curves in stored order).
fn stage_vertical(ds: &Dataset, float_bytes: usize, step: f32) {
    println!("=== reorder-by-shape + vertical delta + freq delta + zstd (step {step}) ===");
    // Coarse 16-point signature per curve for clustering.
    let sig: Vec<Vec<f32>> = (0..ds.n).map(|i| resample_row(ds.row(i), N_BINS, 16)).collect();
    let mut order: Vec<usize> = (0..ds.n).collect();
    order.sort_by(|&a, &b| {
        for k in 0..16 {
            match sig[a][k].partial_cmp(&sig[b][k]).unwrap() {
                std::cmp::Ordering::Equal => continue,
                o => return o,
            }
        }
        std::cmp::Ordering::Equal
    });

    // Quantize every curve to integer codes first.
    let mut codes = vec![0i32; ds.data.len()];
    for i in 0..ds.n {
        for j in 0..N_BINS {
            codes[i * N_BINS + j] = (ds.data[i * N_BINS + j] / step).round() as i32;
        }
    }
    let mut vh = Vec::with_capacity(ds.data.len()); // vertical then horizontal delta
    let mut vonly = Vec::with_capacity(ds.data.len());
    let mut prev_row = vec![0i32; N_BINS];
    for &i in &order {
        let row = &codes[i * N_BINS..(i + 1) * N_BINS];
        // vertical delta against previous stored curve
        let vd: Vec<i32> = (0..N_BINS).map(|j| row[j] - prev_row[j]).collect();
        for &v in &vd {
            push_varint(&mut vonly, v as i64);
        }
        let mut p = 0i64;
        for &v in &vd {
            push_varint(&mut vh, v as i64 - p);
            p = v as i64;
        }
        prev_row.copy_from_slice(row);
    }
    let err = (step as f64 / 2.0, step as f64 / 2.0, step as f64 / 2.0);
    report("vertical only + zstd", zstd_len(&vonly, 19), ds.n, float_bytes, Some(err));
    report("vertical+horizontal + zstd", zstd_len(&vh, 19), ds.n, float_bytes, Some(err));
}

// Global fixed-step quantization: every curve uses the same dB step, so there
// is no per-curve scale to store. Encode freq-deltas of the integer codes as
// zigzag varints, then entropy-code. Error is a uniform step/2 everywhere.
fn stage_globalstep(ds: &Dataset, float_bytes: usize) {
    println!("=== global fixed-step + freq-delta varint + entropy ===");
    for step in [0.1f32, 0.2, 0.3, 0.5] {
        let mut recon = vec![0f32; ds.data.len()];
        let mut stream = Vec::with_capacity(ds.data.len());
        for i in 0..ds.n {
            let row = ds.row(i);
            let mut prev = 0i64;
            for j in 0..N_BINS {
                let code = (row[j] / step).round() as i64;
                push_varint(&mut stream, code - prev);
                prev = code;
                recon[i * N_BINS + j] = code as f32 * step;
            }
        }
        let err = errors(&ds.data, &recon);
        report(&format!("step {step} zstd-19"), zstd_len(&stream, 19), ds.n, float_bytes, Some(err));
        report(&format!("step {step} xz-9e"), xz_len(&stream), ds.n, float_bytes, Some(err));
    }
}

// Pair channels by their measurement directory and encode R as a residual from
// L (they differ by ~0.6 dB typically). L, mono, and unpaired R use the global
// step; the R residual uses a finer step since it is small.
fn stage_lrdelta(ds: &Dataset, float_bytes: usize) {
    println!("=== L/R delta (R encoded as residual from L) ===");
    use std::collections::HashMap;
    let mut groups: HashMap<&str, (Option<usize>, Option<usize>)> = HashMap::new();
    for i in 0..ds.n {
        let e = groups.entry(ds.group[i].as_str()).or_insert((None, None));
        if ds.channel[i] == "R" {
            e.1 = Some(i);
        } else {
            e.0 = Some(i);
        }
    }
    let step = 0.1f32;
    let res_step = 0.05f32;
    let mut base = Vec::new(); // L, mono, unpaired R
    let mut resid = Vec::new(); // R given L
    let mut recon = vec![0f32; ds.data.len()];
    let mut encode_base = |i: usize, recon: &mut Vec<f32>, base: &mut Vec<u8>| {
        let row = &ds.data[i * N_BINS..(i + 1) * N_BINS];
        let mut prev = 0i64;
        for j in 0..N_BINS {
            let code = (row[j] / step).round() as i64;
            push_varint(base, code - prev);
            prev = code;
            recon[i * N_BINS + j] = code as f32 * step;
        }
    };
    for (_, &(l, r)) in groups.iter() {
        match (l, r) {
            (Some(li), Some(ri)) => {
                encode_base(li, &mut recon, &mut base);
                // Residual from the reconstructed L, so the decoder can match.
                let mut prev = 0i64;
                for j in 0..N_BINS {
                    let target = ds.data[ri * N_BINS + j];
                    let code = ((target - recon[li * N_BINS + j]) / res_step).round() as i64;
                    push_varint(&mut resid, code - prev);
                    prev = code;
                    recon[ri * N_BINS + j] = recon[li * N_BINS + j] + code as f32 * res_step;
                }
            }
            (Some(i), None) | (None, Some(i)) => encode_base(i, &mut recon, &mut base),
            (None, None) => {}
        }
    }
    let err = errors(&ds.data, &recon);
    let z = zstd_len(&base, 19) + zstd_len(&resid, 19);
    let x = xz_len(&base) + xz_len(&resid);
    report("L/R delta zstd-19", z, ds.n, float_bytes, Some(err));
    report("L/R delta xz-9e", x, ds.n, float_bytes, Some(err));
}

// Linearly resample a row from `src` points to `dst` points (both log-uniform
// over the same range, so it's a simple index remap).
fn resample_row(row: &[f32], src: usize, dst: usize) -> Vec<f32> {
    let mut out = vec![0f32; dst];
    for p in 0..dst {
        let pos = p as f32 * (src - 1) as f32 / (dst - 1) as f32;
        let i0 = pos.floor() as usize;
        let i1 = (i0 + 1).min(src - 1);
        let frac = pos - i0 as f32;
        out[p] = row[i0] * (1.0 - frac) + row[i1] * frac;
    }
    out
}

// Store curves on a coarser log grid (fewer points), then reconstruct back to
// 384 by interpolation. Measures size vs the extra error that fewer points add.
fn stage_resolution(ds: &Dataset, float_bytes: usize, grids: &[usize], step: f32) {
    println!("=== reduced grid + global-step {step} + zstd (error vs 384 grid) ===");
    for &nr in grids {
        let mut recon = vec![0f32; ds.data.len()];
        let mut stream = Vec::new();
        for i in 0..ds.n {
            let reduced = resample_row(ds.row(i), N_BINS, nr);
            let mut prev = 0i64;
            let mut dec = vec![0f32; nr];
            for p in 0..nr {
                let code = (reduced[p] / step).round() as i64;
                push_varint(&mut stream, code - prev);
                prev = code;
                dec[p] = code as f32 * step;
            }
            let back = resample_row(&dec, nr, N_BINS);
            recon[i * N_BINS..(i + 1) * N_BINS].copy_from_slice(&back);
        }
        let err = errors(&ds.data, &recon);
        report(&format!("grid {nr} step {step}"), zstd_len(&stream, 19), ds.n, float_bytes, Some(err));
    }
}

// ---- Static rANS entropy coder over clamped freq-delta symbols ----
//
// Deltas in [-RC_LO..RC_HI] are coded directly from one static frequency table;
// rarer deltas use an escape symbol plus a raw zigzag-varint side stream. This
// reaches the order-0 entropy floor that a byte-aligned varint + zstd misses,
// and the decoder is a short loop (good for WASM).

const RC_LO: i64 = -48;
const RC_HI: i64 = 48;
const RC_SYMS: usize = (RC_HI - RC_LO + 1) as usize + 1; // + escape
const RC_ESC: usize = RC_SYMS - 1;
const SCALE_BITS: u32 = 16;
const M_TOTAL: u32 = 1 << SCALE_BITS;
const RANS_L: u32 = 1 << 23;

fn sym_of(d: i64) -> usize {
    if d < RC_LO || d > RC_HI { RC_ESC } else { (d - RC_LO) as usize }
}

// Normalize a histogram to sum == M_TOTAL, keeping every used symbol >= 1.
fn normalize(freq_raw: &[u64]) -> ([u32; RC_SYMS], [u32; RC_SYMS]) {
    let sum: u64 = freq_raw.iter().sum();
    let mut f = [0u32; RC_SYMS];
    let mut acc: i64 = 0;
    for s in 0..RC_SYMS {
        if freq_raw[s] == 0 { continue; }
        let mut v = (freq_raw[s] as u128 * M_TOTAL as u128 / sum as u128) as u32;
        if v == 0 { v = 1; }
        f[s] = v;
        acc += v as i64;
    }
    let maxs = (0..RC_SYMS).max_by_key(|&s| f[s]).unwrap();
    f[maxs] = (f[maxs] as i64 + (M_TOTAL as i64 - acc)) as u32;
    let mut cum = [0u32; RC_SYMS];
    let mut c = 0u32;
    for s in 0..RC_SYMS { cum[s] = c; c += f[s]; }
    (f, cum)
}

// Canonical rans_byte: symbols fed in reverse, bytes written from the buffer's
// end so the decoder reads forward. The 4-byte final state lands at the front.
fn rans_encode(syms: &[u8], f: &[u32; RC_SYMS], cum: &[u32; RC_SYMS]) -> Vec<u8> {
    let mut buf = vec![0u8; syms.len() * 2 + 1024];
    let mut ptr = buf.len();
    let mut x = RANS_L;
    for &s in syms.iter().rev() {
        let s = s as usize;
        let fs = f[s];
        let x_max = ((RANS_L >> SCALE_BITS) << 8) * fs;
        while x >= x_max {
            ptr -= 1;
            buf[ptr] = (x & 0xff) as u8;
            x >>= 8;
        }
        x = ((x / fs) << SCALE_BITS) + (x % fs) + cum[s];
    }
    ptr -= 4;
    buf[ptr..ptr + 4].copy_from_slice(&x.to_le_bytes());
    buf[ptr..].to_vec()
}

fn rans_decode(data: &[u8], n: usize, f: &[u32; RC_SYMS], cum: &[u32; RC_SYMS], slot2sym: &[u16]) -> Vec<u8> {
    let mut pos = 0usize;
    let mut x = u32::from_le_bytes([data[0], data[1], data[2], data[3]]);
    pos += 4;
    let mut out = Vec::with_capacity(n);
    for _ in 0..n {
        let slot = x & (M_TOTAL - 1);
        let s = slot2sym[slot as usize] as usize;
        out.push(s as u8);
        x = f[s] * (x >> SCALE_BITS) + slot - cum[s];
        while x < RANS_L {
            x = (x << 8) | data[pos] as u32;
            pos += 1;
        }
    }
    out
}

fn stage_rans(ds: &Dataset, float_bytes: usize) {
    println!("=== static rANS over freq-delta symbols (+ escape side stream) ===");
    for step in [0.1f32, 0.2, 0.3, 0.5] {
        // Forward pass: symbol stream, histogram, escape payloads, and error.
        let mut syms = Vec::with_capacity(ds.data.len());
        let mut freq_raw = [0u64; RC_SYMS];
        let mut escapes = Vec::new();
        let mut recon = vec![0f32; ds.data.len()];
        for i in 0..ds.n {
            let row = ds.row(i);
            let mut prev = 0i64;
            for j in 0..N_BINS {
                let code = (row[j] / step).round() as i64;
                let d = code - prev;
                prev = code;
                let s = sym_of(d);
                syms.push(s as u8);
                freq_raw[s] += 1;
                if s == RC_ESC {
                    push_varint(&mut escapes, d);
                }
                recon[i * N_BINS + j] = code as f32 * step;
            }
        }
        let (f, cum) = normalize(&freq_raw);
        let encoded = rans_encode(&syms, &f, &cum);

        // Roundtrip check so the reported size is honest.
        let mut slot2sym = vec![0u16; M_TOTAL as usize];
        for s in 0..RC_SYMS {
            for slot in cum[s]..cum[s] + f[s] {
                slot2sym[slot as usize] = s as u16;
            }
        }
        let decoded = rans_decode(&encoded, syms.len(), &f, &cum, &slot2sym);
        assert!(decoded == syms, "rANS roundtrip mismatch at step {step}");

        let table_bytes = RC_SYMS * 2; // 16-bit freq per symbol
        let esc_bytes = zstd_len(&escapes, 19);
        let total = encoded.len() + table_bytes + esc_bytes;
        let err = errors(&ds.data, &recon);
        report(
            &format!("rANS step {step} ({} esc)", freq_raw[RC_ESC]),
            total, ds.n, float_bytes, Some(err),
        );
    }
}

// Measure the entropy floor of the freq-delta symbol stream: what a perfect
// order-0 and order-1 entropy coder would reach, versus what zstd/xz get. Tells
// us whether a custom coder is worth building.
fn stage_entropy(ds: &Dataset, float_bytes: usize) {
    use std::collections::HashMap;
    println!("=== entropy floor of freq-delta codes (B/curve a perfect coder would hit) ===");
    for step in [0.1f32, 0.2, 0.3, 0.5] {
        let mut h0: HashMap<i64, u64> = HashMap::new();
        let mut h1: HashMap<i64, HashMap<i64, u64>> = HashMap::new();
        let mut h2: HashMap<(i64, i64), HashMap<i64, u64>> = HashMap::new();
        let mut total = 0u64;
        for i in 0..ds.n {
            let row = ds.row(i);
            let mut prev_code = 0i64;
            let mut d1 = 100i64; // prev delta (context), sentinel at curve start
            let mut d2 = 100i64; // delta before that
            for j in 0..N_BINS {
                let code = (row[j] / step).round() as i64;
                let d = code - prev_code;
                prev_code = code;
                *h0.entry(d).or_default() += 1;
                *h1.entry(d1.clamp(-8, 8)).or_default().entry(d).or_default() += 1;
                *h2.entry((d1.clamp(-8, 8), d2.clamp(-4, 4))).or_default().entry(d).or_default() += 1;
                d2 = d1;
                d1 = d;
                total += 1;
            }
        }
        let ent = |counts: &HashMap<i64, u64>| -> f64 {
            let n: u64 = counts.values().sum();
            counts
                .values()
                .map(|&c| {
                    let p = c as f64 / n as f64;
                    -p.log2() * c as f64 // bits to code c occurrences
                })
                .sum::<f64>()
        };
        let bits0 = ent(&h0);
        let bits1: f64 = h1.values().map(|m| ent(m)).sum();
        let bits2: f64 = h2.values().map(|m| ent(m)).sum();
        let pc = |bits: f64| bits / total as f64 * N_BINS as f64 / 8.0;
        report(&format!("step {step} order-0 entropy"), (bits0 / 8.0) as usize, ds.n, float_bytes, None);
        report(&format!("step {step} order-1 entropy"), (bits1 / 8.0) as usize, ds.n, float_bytes, None);
        report(&format!("step {step} order-2 entropy"), (bits2 / 8.0) as usize, ds.n, float_bytes, None);
        println!("    (order-0 {:.1}  order-1 {:.1}  order-2 {:.1} B/curve)", pc(bits0), pc(bits1), pc(bits2));
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let scratch = args.get(1).expect("scratch dir");
    let stages: Vec<&str> = if args.len() > 2 {
        args[2..].iter().map(|s| s.as_str()).collect()
    } else {
        vec!["baselines", "pca"]
    };
    let ds = load(scratch);
    let float_bytes = ds.n * N_BINS * 4;
    println!(
        "matrix {}x{}  float32 {:.1} MB  (on-disk text ~1.2 GB)\n",
        ds.n,
        N_BINS,
        float_bytes as f64 / 1e6
    );
    for stage in stages {
        match stage {
            "baselines" => stage_baselines(&ds, float_bytes),
            "globalstep" => stage_globalstep(&ds, float_bytes),
            "lrdelta" => stage_lrdelta(&ds, float_bytes),
            "pcaresid1" => stage_pcaresid(&ds, float_bytes, &[8,16,24,32], 0.1),
            "pcaresid2" => stage_pcaresid(&ds, float_bytes, &[8,16,24,32], 0.2),
            "res1" => stage_resolution(&ds, float_bytes, &[384,256,192,128,96], 0.1),
            "res2" => stage_resolution(&ds, float_bytes, &[384,256,192,128,96], 0.2),
            "vertical" => stage_vertical(&ds, float_bytes, 0.2),
            "rans" => stage_rans(&ds, float_bytes),
            "entropy" => stage_entropy(&ds, float_bytes),
            "pca" => stage_pca(&ds, float_bytes, &[8, 16, 24, 32, 48, 64]),
            other => eprintln!("unknown stage {other}"),
        }
    }
}
