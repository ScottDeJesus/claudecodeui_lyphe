//! kvt-tinymodel: a small random-weight qwen4exp stand-in made from Qwen4's own
//! GGUF header. Only the header (metadata and tensor infos) of Qwen4's first shard
//! is read; its weights are never loaded, so this runs beside llama-chat.
//!
//! kvt-tinymodel <Qwen4 shard-1 gguf> <out gguf> [--layers 8] [--experts 8] [--seed N]

mod cut;
mod fill;
mod gguf_read;
mod gguf_write;

use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use cut::{Options, Standin};
use gguf_write::GgufWriter;

pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

const USAGE: &str = "usage: kvt-tinymodel <Qwen4 shard-1 gguf> <out gguf> [--layers 8] [--experts 8] [--seed N]";
const DEFAULT_LAYERS: u32 = 8;
const DEFAULT_EXPERTS: u32 = 8;
const DEFAULT_SEED: u64 = 1;
const MAX_OUTPUT_BYTES: u64 = 600 << 20;
const WRITE_BUFFER_BYTES: usize = 1 << 20;
const PARTIAL_SUFFIX: &str = ".partial";

struct Args {
    source: PathBuf,
    out: PathBuf,
    options: Options,
    seed: u64,
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("kvt-tinymodel: {error}");
            ExitCode::FAILURE
        }
    }
}

fn run() -> Result<()> {
    let args = parse_args(std::env::args().skip(1))?;
    refuse_to_overwrite_source(&args.source, &args.out)?;
    let header = gguf_read::read_header(&args.source)?;
    let standin = cut::cut(&header, &args.options)?;
    let planned_bytes = standin.data_bytes();
    if planned_bytes > MAX_OUTPUT_BYTES {
        return Err(format!(
            "the stand-in's tensors would take {planned_bytes} bytes, past the {MAX_OUTPUT_BYTES} limit; \
             use fewer --layers or --experts"
        )
        .into());
    }
    write_standin(&standin, &args.out, args.seed)?;
    println!(
        "kvt-tinymodel: wrote {} ({} layers, attention layers {:?}, {} experts, {} tensors, {} data bytes)",
        args.out.display(),
        args.options.layers,
        standin.attention_layers,
        args.options.experts,
        standin.tensors.len(),
        planned_bytes
    );
    Ok(())
}

fn parse_args(mut args: impl Iterator<Item = String>) -> Result<Args> {
    let mut positional = Vec::new();
    let mut layers = DEFAULT_LAYERS;
    let mut experts = DEFAULT_EXPERTS;
    let mut seed = DEFAULT_SEED;
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--layers" => layers = flag_value(&mut args, &arg)?,
            "--experts" => experts = flag_value(&mut args, &arg)?,
            "--seed" => seed = flag_value(&mut args, &arg)?,
            flag if flag.starts_with("--") => return Err(format!("unknown flag {flag}\n{USAGE}").into()),
            _ => positional.push(PathBuf::from(arg)),
        }
    }
    let [source, out] = <[PathBuf; 2]>::try_from(positional).map_err(|_| USAGE.to_string())?;
    Ok(Args { source, out, options: Options { layers, experts }, seed })
}

fn flag_value<T: std::str::FromStr>(args: &mut impl Iterator<Item = String>, flag: &str) -> Result<T> {
    let text = args.next().ok_or_else(|| format!("{flag} needs a value\n{USAGE}"))?;
    text.parse::<T>().map_err(|_| format!("{flag} wants a whole number, got {text}").into())
}

/// Writes beside the target and renames, so a run that dies never leaves a
/// half-written file under the real name.
fn write_standin(standin: &Standin, out_path: &Path, seed: u64) -> Result<()> {
    if let Some(folder) = out_path.parent().filter(|p| !p.as_os_str().is_empty()) {
        fs::create_dir_all(folder).map_err(|e| format!("cannot create {}: {e}", folder.display()))?;
    }
    let partial = partial_path(out_path);
    let finished = write_partial(standin, &partial, seed)
        .and_then(|()| fs::rename(&partial, out_path).map_err(|e| format!("cannot move {} into place: {e}", partial.display()).into()));
    if finished.is_err() {
        // A failed run must not leave up to 600 MB of half file behind.
        if let Err(e) = fs::remove_file(&partial) {
            if e.kind() != std::io::ErrorKind::NotFound {
                eprintln!("kvt-tinymodel: could not remove {}: {e}", partial.display());
            }
        }
    }
    finished
}

fn write_partial(standin: &Standin, partial: &Path, seed: u64) -> Result<()> {
    let file = File::create(partial).map_err(|e| format!("cannot create {}: {e}", partial.display()))?;
    let mut writer = GgufWriter::new(BufWriter::with_capacity(WRITE_BUFFER_BYTES, file));
    let infos: Vec<_> = standin.tensors.iter().map(|t| &t.info).collect();
    gguf_write::write_header(&mut writer, &standin.metadata, &infos, standin.alignment)?;
    let data_start = writer.position();
    for tensor in &standin.tensors {
        writer.pad_to_alignment(standin.alignment)?;
        let expected = data_start + tensor.info.offset;
        if writer.position() != expected {
            return Err(format!("tensor {} would start at {}, planned {expected}", tensor.info.name, writer.position()).into());
        }
        fill::write_tensor(&mut writer, tensor, seed)
            .map_err(|e| format!("writing tensor {}: {e}", tensor.info.name))?;
    }
    writer.flush()?;
    Ok(())
}

/// An output that is the source file would replace Qwen4's shard with the stand-in.
fn refuse_to_overwrite_source(source: &Path, out_path: &Path) -> Result<()> {
    let identity = |path: &Path| fs::metadata(path).map(|m| (m.dev(), m.ino()));
    let source_identity = identity(source).map_err(|e| format!("cannot stat {}: {e}", source.display()))?;
    for target in [out_path.to_path_buf(), partial_path(out_path)] {
        if identity(&target).ok() == Some(source_identity) {
            return Err(format!("{} is the source file; the output must be a different file", target.display()).into());
        }
    }
    Ok(())
}

fn partial_path(out_path: &Path) -> PathBuf {
    let mut name = out_path.as_os_str().to_owned();
    name.push(PARTIAL_SUFFIX);
    PathBuf::from(name)
}