//! Makes a tensor's bytes: seeded random values, norm weights 1. Each tensor draws
//! from its own stream (seed mixed with its name), so the file does not depend on
//! the order tensors are written in.

use std::io::{self, Write};

use crate::cut::{OutTensor, OutType};

const WEIGHT_SCALE: f32 = 0.05;
const Q4_0_SCALE: f32 = 0.005;
const Q4_0_BLOCK_ELEMENTS: u64 = 32;
// Nibble 9 dequantizes to (9 - 8) * scale: with scale 1.0 a whole block reads 1.0.
const Q4_0_ONES_NIBBLES: u8 = 0x99;
const Q4_0_NIBBLE_BYTES: usize = 16;
const CHUNK_ELEMENTS: u64 = 1 << 20;
const CHUNK_Q4_0_BLOCKS: u64 = 1 << 15;
const DECAY_MIN: f32 = 0.1;
const DT_BIAS_SCALE: f32 = 0.1;
const FNV_OFFSET: u64 = 0xcbf2_9ce4_8422_2325;
const FNV_PRIME: u64 = 0x0000_0100_0000_01b3;

pub fn write_tensor<W: Write>(out: &mut W, tensor: &OutTensor, seed: u64) -> io::Result<()> {
    let mut rng = SplitMix64(seed ^ hash_name(&tensor.info.name));
    let kind = FillKind::for_name(&tensor.info.name);
    let elements = tensor.elements();
    match tensor.out_type {
        OutType::Q4_0 => write_q4_0(out, &mut rng, kind, elements / Q4_0_BLOCK_ELEMENTS),
        OutType::F16 => write_floats(out, &mut rng, kind, elements, |v| f32_to_f16(v).to_le_bytes().to_vec()),
        OutType::F32 => write_floats(out, &mut rng, kind, elements, |v| v.to_le_bytes().to_vec()),
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum FillKind {
    Ones,
    /// ssm_a is stored as -exp(A_log): negative.
    Decay,
    /// ssm_dt.bias feeds a softplus: small and positive.
    DtBias,
    Weights,
}

impl FillKind {
    fn for_name(name: &str) -> FillKind {
        if name.ends_with("norm.weight") {
            FillKind::Ones
        } else if name.ends_with("ssm_a") {
            FillKind::Decay
        } else if name.ends_with("ssm_dt.bias") {
            FillKind::DtBias
        } else {
            FillKind::Weights
        }
    }

    fn sample(self, rng: &mut SplitMix64) -> f32 {
        match self {
            FillKind::Ones => 1.0,
            FillKind::Decay => -(DECAY_MIN + rng.fraction() * (1.0 - DECAY_MIN)),
            FillKind::DtBias => rng.fraction() * DT_BIAS_SCALE,
            FillKind::Weights => rng.signed_fraction() * WEIGHT_SCALE,
        }
    }
}

fn write_floats<W: Write>(
    out: &mut W,
    rng: &mut SplitMix64,
    kind: FillKind,
    elements: u64,
    encode: impl Fn(f32) -> Vec<u8>,
) -> io::Result<()> {
    let mut remaining = elements;
    let mut buffer = Vec::new();
    while remaining > 0 {
        let count = remaining.min(CHUNK_ELEMENTS);
        buffer.clear();
        for _ in 0..count {
            buffer.extend_from_slice(&encode(kind.sample(rng)));
        }
        out.write_all(&buffer)?;
        remaining -= count;
    }
    Ok(())
}

fn write_q4_0<W: Write>(out: &mut W, rng: &mut SplitMix64, kind: FillKind, blocks: u64) -> io::Result<()> {
    let ones = kind == FillKind::Ones;
    let scale = f32_to_f16(if ones { 1.0 } else { Q4_0_SCALE }).to_le_bytes();
    let mut remaining = blocks;
    let mut buffer = Vec::new();
    while remaining > 0 {
        let count = remaining.min(CHUNK_Q4_0_BLOCKS);
        buffer.clear();
        for _ in 0..count {
            buffer.extend_from_slice(&scale);
            if ones {
                buffer.extend_from_slice(&[Q4_0_ONES_NIBBLES; Q4_0_NIBBLE_BYTES]);
            } else {
                buffer.extend_from_slice(&rng.next_u64().to_le_bytes());
                buffer.extend_from_slice(&rng.next_u64().to_le_bytes());
            }
        }
        out.write_all(&buffer)?;
        remaining -= count;
    }
    Ok(())
}

struct SplitMix64(u64);

impl SplitMix64 {
    fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    /// Uniform in [0, 1), 24 bits so every value is exact in f32.
    fn fraction(&mut self) -> f32 {
        (self.next_u64() >> 40) as f32 / 16_777_216.0
    }

    fn signed_fraction(&mut self) -> f32 {
        self.fraction() * 2.0 - 1.0
    }
}

fn hash_name(name: &str) -> u64 {
    name.bytes().fold(FNV_OFFSET, |hash, byte| (hash ^ u64::from(byte)).wrapping_mul(FNV_PRIME))
}

/// Round-to-nearest f32 to f16 bits. Values below f16's smallest normal flush to
/// zero: the stand-in's values never need them.
fn f32_to_f16(value: f32) -> u16 {
    let bits = value.to_bits();
    let sign = ((bits >> 16) & 0x8000) as u16;
    let exponent = ((bits >> 23) & 0xFF) as i32;
    let mantissa = bits & 0x7F_FFFF;
    if exponent == 0xFF {
        return sign | 0x7C00 | if mantissa != 0 { 0x200 } else { 0 };
    }
    let half_exponent = exponent - 127 + 15;
    if half_exponent >= 0x1F {
        return sign | 0x7C00;
    }
    if half_exponent <= 0 {
        return sign;
    }
    let rounded = ((half_exponent as u32) << 10 | (mantissa >> 13)) + ((mantissa >> 12) & 1);
    sign | rounded as u16
}