//! Decides what the stand-in keeps of Qwen4's header: which metadata keys, which
//! tensors, at what shape and in what storage type.

use crate::gguf_read::{Header, TensorInfo, Value};
use crate::Result;

const EXPECTED_ARCHITECTURE: &str = "qwen4exp";
const SPLIT_KEY_PREFIX: &str = "split.";
// Qwen4 runs attention on every 4th layer (3, 7, ... ); the stand-in exists to put
// the tier's attention layers where Qwen4's are.
const QWEN4_ATTENTION_PERIOD: u64 = 4;
const OUTPUT_TENSOR: &str = "output.weight";
const BLOCK_TENSOR_PREFIX: &str = "blk.";
// Per-layer-embedding tensors (blk.1.ple_key.weight, ...) belong to the PLE key
// group the stand-in drops; the loader counts every tensor in the file and
// refuses a file with tensors it never asks for.
const PLE_TENSOR_PREFIXES: [&str; 2] = ["per_layer", "ple"];
const PLE_LAYER_TENSOR_MARK: &str = ".ple_";

const GGML_TYPE_F32: u32 = 0;
const GGML_TYPE_F16: u32 = 1;
const GGML_TYPE_Q4_0: u32 = 2;
const Q4_0_BLOCK_ELEMENTS: u64 = 32;
const Q4_0_BLOCK_BYTES: u64 = 18;
const F16_BYTES: u64 = 2;
const F32_BYTES: u64 = 4;

/// The storage types the stand-in uses: Q4_0 where a row is a whole number of
/// Q4_0 blocks, F16 where it is not, and F32 where the header already says F32
/// (norms, router, state-space scalars: the graph needs them in F32).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum OutType {
    F32,
    F16,
    Q4_0,
}

impl OutType {
    pub fn ggml_code(self) -> u32 {
        match self {
            OutType::F32 => GGML_TYPE_F32,
            OutType::F16 => GGML_TYPE_F16,
            OutType::Q4_0 => GGML_TYPE_Q4_0,
        }
    }

    pub fn byte_size(self, elements: u64) -> u64 {
        match self {
            OutType::F32 => elements * F32_BYTES,
            OutType::F16 => elements * F16_BYTES,
            OutType::Q4_0 => elements / Q4_0_BLOCK_ELEMENTS * Q4_0_BLOCK_BYTES,
        }
    }
}

pub struct Options {
    pub layers: u32,
    pub experts: u32,
}

pub struct OutTensor {
    pub info: TensorInfo,
    pub out_type: OutType,
}

impl OutTensor {
    pub fn elements(&self) -> u64 {
        self.info.dims.iter().product()
    }

    pub fn byte_size(&self) -> u64 {
        self.out_type.byte_size(self.elements())
    }
}

pub struct Standin {
    pub metadata: Vec<(String, Value)>,
    pub tensors: Vec<OutTensor>,
    pub alignment: u64,
    pub attention_layers: Vec<u32>,
}

impl Standin {
    /// Bytes of the tensor data section, padding between tensors included.
    pub fn data_bytes(&self) -> u64 {
        self.tensors.last().map_or(0, |t| t.info.offset + t.byte_size())
    }
}

pub fn cut(header: &Header, options: &Options) -> Result<Standin> {
    let architecture = header
        .get("general.architecture")
        .and_then(Value::as_text)
        .ok_or("the header has no general.architecture")?;
    if architecture != EXPECTED_ARCHITECTURE.as_bytes() {
        return Err(format!("architecture is not {EXPECTED_ARCHITECTURE}").into());
    }
    let cutter = Cutter::new(header, options)?;
    let attention_layers = cutter.attention_layers(header)?;
    let metadata = header
        .metadata
        .iter()
        .filter(|(key, _)| cutter.keeps_key(key))
        .map(|(key, value)| (key.clone(), cutter.rewrite(key, value)))
        .collect();
    let alignment = header.alignment()?;
    let tensors = cutter.plan_tensors(header, alignment)?;
    Ok(Standin { metadata, tensors, alignment, attention_layers })
}

struct Cutter {
    prefix: String,
    layers: u32,
    experts: u32,
    block_count: u64,
    nextn_layers: u64,
    expert_count: u64,
}

impl Cutter {
    fn new(header: &Header, options: &Options) -> Result<Cutter> {
        let prefix = format!("{EXPECTED_ARCHITECTURE}.");
        let block_count = header.require_unsigned(&format!("{prefix}block_count"))?;
        let expert_count = header.require_unsigned(&format!("{prefix}expert_count"))?;
        let nextn_layers = header
            .get(&format!("{prefix}nextn_predict_layers"))
            .and_then(Value::as_unsigned)
            .unwrap_or(0);
        let real_layers = block_count.saturating_sub(nextn_layers);
        if options.layers == 0 || u64::from(options.layers) > real_layers {
            return Err(format!("--layers must be 1..={real_layers} (the model's own layers)").into());
        }
        if options.experts == 0 || u64::from(options.experts) > expert_count {
            return Err(format!("--experts must be 1..={expert_count}").into());
        }
        Ok(Cutter {
            prefix,
            layers: options.layers,
            experts: options.experts,
            block_count,
            nextn_layers,
            expert_count,
        })
    }

    fn key(&self, suffix: &str) -> String {
        format!("{}{suffix}", self.prefix)
    }

    /// The layers that run attention, read from the header's own per-layer arrays,
    /// which must agree with full_attention_interval and with each other.
    fn attention_layers(&self, header: &Header) -> Result<Vec<u32>> {
        let interval = header.require_unsigned(&self.key("full_attention_interval"))?;
        if interval != QWEN4_ATTENTION_PERIOD {
            return Err(format!("full_attention_interval is {interval}, not Qwen4's {QWEN4_ATTENTION_PERIOD}: attention would not sit on layers 3 and 7").into());
        }
        let recurrent = self.per_layer_array(header, "attention.recurrent_layers")?;
        let ratios = self.per_layer_array(header, "attention.compress_ratios")?;
        let mut attention = Vec::new();
        for layer in 0..u64::from(self.layers) {
            let by_interval = (layer + 1) % interval == 0;
            let by_recurrent = recurrent[layer as usize].as_bool().map(|r| !r);
            let by_ratio = ratios[layer as usize].as_unsigned().map(|r| r != 0);
            if by_recurrent != Some(by_interval) || by_ratio != Some(by_interval) {
                return Err(format!(
                    "layer {layer}: the header's per-layer arrays and full_attention_interval {interval} \
                     disagree about whether it is an attention layer"
                )
                .into());
            }
            if by_interval {
                attention.push(layer as u32);
            }
        }
        if attention.is_empty() {
            return Err(format!("no attention layer among the first {} layers", self.layers).into());
        }
        Ok(attention)
    }

    fn per_layer_array<'a>(&self, header: &'a Header, suffix: &str) -> Result<&'a [Value]> {
        let key = self.key(suffix);
        let items = header
            .get(&key)
            .and_then(Value::items)
            .ok_or_else(|| format!("the header has no array {key}"))?;
        if items.len() < self.layers as usize {
            return Err(format!("{key} has {} entries, fewer than --layers", items.len()).into());
        }
        Ok(items)
    }

    /// MTP (nextn), the PLE group and the split keys do not exist in the stand-in.
    fn keeps_key(&self, key: &str) -> bool {
        let dropped = key.starts_with(SPLIT_KEY_PREFIX)
            || key.starts_with(&self.key("nextn"))
            || key.starts_with(&self.key("ple."))
            || key == self.key("embedding_length_per_layer_input");
        !dropped
    }

    fn rewrite(&self, key: &str, value: &Value) -> Value {
        if key == self.key("block_count") {
            return Value::from_u32(self.layers);
        }
        if key == self.key("expert_count") {
            return Value::from_u32(self.experts);
        }
        if key == self.key("expert_used_count") {
            let used = value.as_unsigned().unwrap_or(u64::from(self.experts));
            return Value::from_u32(used.min(u64::from(self.experts)) as u32);
        }
        match value {
            Value::Array { elem, items } if key.starts_with(&self.prefix) && self.is_per_layer(items.len()) => {
                Value::Array { elem: *elem, items: items[..self.layers as usize].to_vec() }
            }
            other => other.clone(),
        }
    }

    fn is_per_layer(&self, length: usize) -> bool {
        let length = length as u64;
        length == self.block_count || length == self.block_count - self.nextn_layers
    }

    fn plan_tensors(&self, header: &Header, alignment: u64) -> Result<Vec<OutTensor>> {
        let mut planned = Vec::new();
        let mut next_offset = 0u64;
        for info in header.tensors.iter().filter(|t| self.keeps_tensor(&t.name)) {
            let dims = self.cut_dims(info)?;
            let out_type = choose_type(info, &dims);
            let offset = next_offset.div_ceil(alignment) * alignment;
            let tensor = OutTensor {
                info: TensorInfo { name: info.name.clone(), dims, ggml_type: out_type.ggml_code(), offset },
                out_type,
            };
            next_offset = offset + tensor.byte_size();
            planned.push(tensor);
        }
        if planned.is_empty() {
            return Err("no tensor survived the cut".into());
        }
        Ok(planned)
    }

    fn keeps_tensor(&self, name: &str) -> bool {
        if name == OUTPUT_TENSOR {
            return false;
        }
        if name.contains(PLE_LAYER_TENSOR_MARK) {
            return false;
        }
        if let Some(rest) = name.strip_prefix(BLOCK_TENSOR_PREFIX) {
            let layer = rest.split('.').next().and_then(|n| n.parse::<u32>().ok());
            return layer.is_some_and(|layer| layer < self.layers);
        }
        !PLE_TENSOR_PREFIXES.iter().any(|prefix| name.starts_with(prefix))
    }

    /// The tensor's shape with its expert dimension (if it has one) cut.
    fn cut_dims(&self, info: &TensorInfo) -> Result<Vec<u64>> {
        let mut dims = info.dims.clone();
        let Some(axis) = expert_axis(&info.name, dims.len()) else { return Ok(dims) };
        if dims.get(axis) != Some(&self.expert_count) {
            return Err(format!(
                "tensor {} was expected to have {} experts on dimension {axis}, shape is {:?}",
                info.name, self.expert_count, info.dims
            )
            .into());
        }
        dims[axis] = u64::from(self.experts);
        Ok(dims)
    }
}

/// Which dimension of a tensor counts experts, by the names llama.cpp gives them.
fn expert_axis(name: &str, n_dims: usize) -> Option<usize> {
    if name.ends_with("_exps.weight") {
        Some(n_dims - 1)
    } else if name.ends_with("ffn_gate_inp.weight") {
        Some(1)
    } else if name.ends_with("exp_probs_b.bias") {
        Some(0)
    } else {
        None
    }
}

fn choose_type(original: &TensorInfo, dims: &[u64]) -> OutType {
    let row_length = dims.first().copied().unwrap_or(1);
    if original.ggml_type == GGML_TYPE_F32 {
        OutType::F32
    } else if row_length % Q4_0_BLOCK_ELEMENTS == 0 {
        OutType::Q4_0
    } else {
        OutType::F16
    }
}