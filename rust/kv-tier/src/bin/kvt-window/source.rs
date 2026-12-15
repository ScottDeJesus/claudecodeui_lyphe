//! The text the window reads at depth: llama.cpp's own source tree, concatenated in path order.

use std::fs;
use std::path::{Path, PathBuf};

use crate::Result;

const EXTENSIONS: [&str; 8] = ["cpp", "h", "c", "hpp", "cu", "cuh", "comp", "glsl"];
const SKIPPED_DIRS: [&str; 7] = [".git", "build", "models", "tests", "examples", "docs", "vendor"];
/// About 1.3 million tokens of code: more than the deepest step's 520,000 and the perplexity's chunks.
const TEXT_CAP_BYTES: usize = 4 << 20;
const PARTIAL_SUFFIX: &str = ".partial";

/// Writes the concatenation to `out_file` (through a .partial and a rename) and returns its size in bytes.
pub fn concatenate(root: &Path, out_file: &Path) -> Result<usize> {
    let mut files = Vec::new();
    collect(root, &mut files)?;
    files.sort();
    let mut text = String::new();
    for file in &files {
        if text.len() >= TEXT_CAP_BYTES {
            break;
        }
        let bytes = fs::read(file).map_err(|e| format!("reading {}: {e}", file.display()))?;
        let relative = file.strip_prefix(root).unwrap_or(file);
        text.push_str(&format!("// ==== {} ====\n", relative.display()));
        text.push_str(&String::from_utf8_lossy(&bytes));
        text.push('\n');
    }
    if text.is_empty() {
        return Err(format!("no source files under {}", root.display()).into());
    }
    text.truncate(floor_char_boundary(&text, TEXT_CAP_BYTES));
    let partial = out_file.with_extension(format!("txt{PARTIAL_SUFFIX}"));
    fs::write(&partial, &text).map_err(|e| format!("writing {}: {e}", partial.display()))?;
    fs::rename(&partial, out_file).map_err(|e| format!("renaming to {}: {e}", out_file.display()))?;
    Ok(text.len())
}

fn collect(dir: &Path, files: &mut Vec<PathBuf>) -> Result<()> {
    let entries = fs::read_dir(dir).map_err(|e| format!("reading {}: {e}", dir.display()))?;
    for entry in entries {
        let path = entry?.path();
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or_default();
        if path.is_dir() {
            if !SKIPPED_DIRS.contains(&name) {
                collect(&path, files)?;
            }
        } else if path.extension().and_then(|e| e.to_str()).is_some_and(|e| EXTENSIONS.contains(&e)) {
            files.push(path);
        }
    }
    Ok(())
}

fn floor_char_boundary(text: &str, limit: usize) -> usize {
    let mut at = limit.min(text.len());
    while !text.is_char_boundary(at) {
        at -= 1;
    }
    at
}
