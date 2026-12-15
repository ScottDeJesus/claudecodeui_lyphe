//! Writes a GGUF v3 file: the header (metadata and tensor infos), then the
//! tensor data each at its aligned offset, which the caller streams in.

use std::io::{self, Write};

use crate::gguf_read::{TensorInfo, Value};

const GGUF_MAGIC: [u8; 4] = *b"GGUF";
const GGUF_VERSION: u32 = 3;
const PADDING_CHUNK: [u8; 4096] = [0u8; 4096];

/// A writer that knows how many bytes it has written, so padding to an
/// alignment and checking a tensor's offset need no seeking.
pub struct GgufWriter<W: Write> {
    out: W,
    position: u64,
}

impl<W: Write> GgufWriter<W> {
    pub fn new(out: W) -> GgufWriter<W> {
        GgufWriter { out, position: 0 }
    }

    pub fn position(&self) -> u64 {
        self.position
    }

    pub fn pad_to_alignment(&mut self, alignment: u64) -> io::Result<()> {
        let mut missing = (alignment - self.position % alignment) % alignment;
        while missing > 0 {
            let step = missing.min(PADDING_CHUNK.len() as u64) as usize;
            self.write_all(&PADDING_CHUNK[..step])?;
            missing -= step as u64;
        }
        Ok(())
    }
}

impl<W: Write> Write for GgufWriter<W> {
    fn write(&mut self, buffer: &[u8]) -> io::Result<usize> {
        let written = self.out.write(buffer)?;
        self.position += written as u64;
        Ok(written)
    }

    fn flush(&mut self) -> io::Result<()> {
        self.out.flush()
    }
}

/// Header, then padding up to the first tensor's aligned start.
pub fn write_header<W: Write>(
    out: &mut GgufWriter<W>,
    metadata: &[(String, Value)],
    tensors: &[&TensorInfo],
    alignment: u64,
) -> io::Result<()> {
    out.write_all(&GGUF_MAGIC)?;
    out.write_all(&GGUF_VERSION.to_le_bytes())?;
    out.write_all(&(tensors.len() as u64).to_le_bytes())?;
    out.write_all(&(metadata.len() as u64).to_le_bytes())?;
    for (key, value) in metadata {
        write_text(out, key.as_bytes())?;
        out.write_all(&value.value_type().code().to_le_bytes())?;
        write_payload(out, value)?;
    }
    for tensor in tensors {
        write_tensor_info(out, tensor)?;
    }
    out.pad_to_alignment(alignment)
}

fn write_tensor_info<W: Write>(out: &mut GgufWriter<W>, tensor: &TensorInfo) -> io::Result<()> {
    write_text(out, tensor.name.as_bytes())?;
    out.write_all(&(tensor.dims.len() as u32).to_le_bytes())?;
    for dim in &tensor.dims {
        out.write_all(&dim.to_le_bytes())?;
    }
    out.write_all(&tensor.ggml_type.to_le_bytes())?;
    out.write_all(&tensor.offset.to_le_bytes())
}

fn write_payload<W: Write>(out: &mut GgufWriter<W>, value: &Value) -> io::Result<()> {
    match value {
        Value::Scalar { bytes, .. } => out.write_all(bytes),
        Value::Text(bytes) => write_text(out, bytes),
        Value::Array { elem, items } => {
            out.write_all(&elem.code().to_le_bytes())?;
            out.write_all(&(items.len() as u64).to_le_bytes())?;
            for item in items {
                write_payload(out, item)?;
            }
            Ok(())
        }
    }
}

fn write_text<W: Write>(out: &mut GgufWriter<W>, bytes: &[u8]) -> io::Result<()> {
    out.write_all(&(bytes.len() as u64).to_le_bytes())?;
    out.write_all(bytes)
}