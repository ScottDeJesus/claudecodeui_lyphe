//! Reads the header of a GGUF file (metadata and tensor infos) and stops there:
//! the tensor data, which for Qwen4 is gigabytes, is never touched.

use std::fs::File;
use std::io::{BufReader, Read};
use std::path::Path;

use crate::Result;

pub const DEFAULT_ALIGNMENT: u64 = 32;

const GGUF_MAGIC: [u8; 4] = *b"GGUF";
const GGUF_VERSION: u32 = 3;
const ALIGNMENT_KEY: &str = "general.alignment";
const READ_BUFFER_BYTES: usize = 1 << 20;
// Bounds on what a header may claim, so a damaged or hostile file fails here
// instead of asking for gigabytes.
const MAX_STRING_BYTES: u64 = 64 << 20;
const MAX_ENTRIES: u64 = 1 << 20;
const MAX_ARRAY_ITEMS: u64 = 1 << 26;
const MAX_TENSOR_DIMS: u32 = 8;
const MAX_ARRAY_DEPTH: u32 = 4;
const PREALLOCATED_ITEMS: u64 = 1 << 16;

/// The closed set of GGUF metadata value types, by the code the file uses.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum ValueType {
    U8 = 0,
    I8 = 1,
    U16 = 2,
    I16 = 3,
    U32 = 4,
    I32 = 5,
    F32 = 6,
    Bool = 7,
    Text = 8,
    Array = 9,
    U64 = 10,
    I64 = 11,
    F64 = 12,
}

impl ValueType {
    pub fn from_code(code: u32) -> Result<ValueType> {
        Ok(match code {
            0 => ValueType::U8,
            1 => ValueType::I8,
            2 => ValueType::U16,
            3 => ValueType::I16,
            4 => ValueType::U32,
            5 => ValueType::I32,
            6 => ValueType::F32,
            7 => ValueType::Bool,
            8 => ValueType::Text,
            9 => ValueType::Array,
            10 => ValueType::U64,
            11 => ValueType::I64,
            12 => ValueType::F64,
            _ => return Err(format!("unknown GGUF value type code {code}").into()),
        })
    }

    pub fn code(self) -> u32 {
        self as u32
    }

    /// Bytes of a fixed-size value; None for text and arrays.
    fn scalar_bytes(self) -> Option<usize> {
        match self {
            ValueType::U8 | ValueType::I8 | ValueType::Bool => Some(1),
            ValueType::U16 | ValueType::I16 => Some(2),
            ValueType::U32 | ValueType::I32 | ValueType::F32 => Some(4),
            ValueType::U64 | ValueType::I64 | ValueType::F64 => Some(8),
            ValueType::Text | ValueType::Array => None,
        }
    }
}

/// One metadata value. Scalars keep their little-endian bytes as read, so a copy
/// is bit-exact; text keeps its bytes because GGUF does not promise UTF-8.
#[derive(Clone, Debug)]
pub enum Value {
    Scalar { ty: ValueType, bytes: Vec<u8> },
    Text(Vec<u8>),
    Array { elem: ValueType, items: Vec<Value> },
}

impl Value {
    pub fn from_u32(value: u32) -> Value {
        Value::Scalar { ty: ValueType::U32, bytes: value.to_le_bytes().to_vec() }
    }

    pub fn value_type(&self) -> ValueType {
        match self {
            Value::Scalar { ty, .. } => *ty,
            Value::Text(_) => ValueType::Text,
            Value::Array { .. } => ValueType::Array,
        }
    }

    /// A whole-number scalar of any integer type, when it is not negative.
    pub fn as_unsigned(&self) -> Option<u64> {
        let Value::Scalar { ty, bytes } = self else { return None };
        match ty {
            ValueType::U8 | ValueType::U16 | ValueType::U32 | ValueType::U64 => {
                Some(bytes.iter().rev().fold(0u64, |acc, b| (acc << 8) | u64::from(*b)))
            }
            ValueType::I8 | ValueType::I16 | ValueType::I32 | ValueType::I64 => {
                let negative = bytes.last().is_some_and(|b| b & 0x80 != 0);
                let mut full = [if negative { 0xFF } else { 0 }; 8];
                full[..bytes.len()].copy_from_slice(bytes);
                u64::try_from(i64::from_le_bytes(full)).ok()
            }
            _ => None,
        }
    }

    pub fn as_bool(&self) -> Option<bool> {
        match self {
            Value::Scalar { ty: ValueType::Bool, bytes } => Some(bytes[0] != 0),
            _ => None,
        }
    }

    pub fn as_text(&self) -> Option<&[u8]> {
        match self {
            Value::Text(bytes) => Some(bytes),
            _ => None,
        }
    }

    pub fn items(&self) -> Option<&[Value]> {
        match self {
            Value::Array { items, .. } => Some(items),
            _ => None,
        }
    }
}

#[derive(Clone, Debug)]
pub struct TensorInfo {
    pub name: String,
    pub dims: Vec<u64>,
    pub ggml_type: u32,
    pub offset: u64,
}

#[derive(Debug)]
pub struct Header {
    pub metadata: Vec<(String, Value)>,
    pub tensors: Vec<TensorInfo>,
}

impl Header {
    pub fn get(&self, key: &str) -> Option<&Value> {
        self.metadata.iter().find(|(name, _)| name == key).map(|(_, value)| value)
    }

    pub fn require_unsigned(&self, key: &str) -> Result<u64> {
        let value = self.get(key).ok_or_else(|| format!("the header has no key {key}"))?;
        let number = value
            .as_unsigned()
            .ok_or_else(|| format!("header key {key} is not a whole number"))?;
        Ok(number)
    }

    /// The data alignment: general.alignment when present, else GGUF's default.
    pub fn alignment(&self) -> Result<u64> {
        let Some(value) = self.get(ALIGNMENT_KEY) else { return Ok(DEFAULT_ALIGNMENT) };
        match value.as_unsigned() {
            Some(alignment) if alignment.is_power_of_two() => Ok(alignment),
            _ => Err(format!("{ALIGNMENT_KEY} is not a power of two").into()),
        }
    }
}

pub fn read_header(path: &Path) -> Result<Header> {
    let file = File::open(path).map_err(|e| format!("cannot open {}: {e}", path.display()))?;
    let mut reader = Reader { inner: BufReader::with_capacity(READ_BUFFER_BYTES, file) };
    reader
        .header()
        .map_err(|e| format!("{} is not a readable GGUF header: {e}", path.display()).into())
}

struct Reader<R: Read> {
    inner: R,
}

impl<R: Read> Reader<R> {
    fn header(&mut self) -> Result<Header> {
        let mut magic = [0u8; 4];
        self.inner.read_exact(&mut magic)?;
        if magic != GGUF_MAGIC {
            return Err("missing GGUF magic".into());
        }
        let version = self.u32()?;
        if version != GGUF_VERSION {
            return Err(format!("GGUF version {version} (only {GGUF_VERSION} is read)").into());
        }
        let tensor_count = self.bounded_count(MAX_ENTRIES, "tensor count")?;
        let metadata_count = self.bounded_count(MAX_ENTRIES, "metadata count")?;
        let mut metadata = Vec::new();
        for _ in 0..metadata_count {
            let key = self.name()?;
            let ty = ValueType::from_code(self.u32()?)?;
            let value = self.value(ty, 0).map_err(|e| format!("metadata key {key}: {e}"))?;
            metadata.push((key, value));
        }
        let mut tensors = Vec::new();
        for _ in 0..tensor_count {
            tensors.push(self.tensor_info()?);
        }
        Ok(Header { metadata, tensors })
    }

    fn tensor_info(&mut self) -> Result<TensorInfo> {
        let name = self.name()?;
        let n_dims = self.u32()?;
        if n_dims > MAX_TENSOR_DIMS {
            return Err(format!("tensor {name} claims {n_dims} dimensions").into());
        }
        let mut dims = Vec::new();
        for _ in 0..n_dims {
            dims.push(self.u64()?);
        }
        let ggml_type = self.u32()?;
        let offset = self.u64()?;
        Ok(TensorInfo { name, dims, ggml_type, offset })
    }

    fn value(&mut self, ty: ValueType, depth: u32) -> Result<Value> {
        match ty {
            ValueType::Text => Ok(Value::Text(self.string()?)),
            ValueType::Array => self.array(depth),
            scalar => {
                let size = scalar.scalar_bytes().ok_or("scalar type without a size")?;
                Ok(Value::Scalar { ty: scalar, bytes: self.exact(size)? })
            }
        }
    }

    fn array(&mut self, depth: u32) -> Result<Value> {
        if depth >= MAX_ARRAY_DEPTH {
            return Err("arrays nested too deep".into());
        }
        let elem = ValueType::from_code(self.u32()?)?;
        let count = self.bounded_count(MAX_ARRAY_ITEMS, "array length")?;
        let mut items = Vec::with_capacity(count.min(PREALLOCATED_ITEMS) as usize);
        for _ in 0..count {
            items.push(self.value(elem, depth + 1)?);
        }
        Ok(Value::Array { elem, items })
    }

    fn bounded_count(&mut self, limit: u64, what: &str) -> Result<u64> {
        let count = self.u64()?;
        if count > limit {
            return Err(format!("{what} {count} is past the limit {limit}").into());
        }
        Ok(count)
    }

    fn string(&mut self) -> Result<Vec<u8>> {
        let length = self.u64()?;
        if length > MAX_STRING_BYTES {
            return Err(format!("a string claims {length} bytes").into());
        }
        self.exact(length as usize)
    }

    fn name(&mut self) -> Result<String> {
        let bytes = self.string()?;
        Ok(String::from_utf8(bytes).map_err(|e| format!("a key or tensor name is not UTF-8: {e}"))?)
    }

    fn exact(&mut self, length: usize) -> Result<Vec<u8>> {
        let mut buffer = vec![0u8; length];
        self.inner.read_exact(&mut buffer)?;
        Ok(buffer)
    }

    fn u32(&mut self) -> Result<u32> {
        let mut buffer = [0u8; 4];
        self.inner.read_exact(&mut buffer)?;
        Ok(u32::from_le_bytes(buffer))
    }

    fn u64(&mut self) -> Result<u64> {
        let mut buffer = [0u8; 8];
        self.inner.read_exact(&mut buffer)?;
        Ok(u64::from_le_bytes(buffer))
    }
}