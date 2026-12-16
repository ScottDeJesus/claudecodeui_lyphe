//! Writing short forms over the spans they replace; every byte outside a span is the byte received.

use std::ops::Range;

use crate::fail::Fail;

pub struct Splice {
    pub range: Range<usize>,
    pub with: String,
}

pub fn apply(source: &[u8], mut splices: Vec<Splice>) -> Result<Vec<u8>, Fail> {
    splices.sort_by_key(|splice| splice.range.start);
    let mut output = Vec::with_capacity(source.len());
    let mut cursor = 0;
    for splice in &splices {
        let (start, end) = (splice.range.start, splice.range.end);
        if start < cursor || end < start || end > source.len() {
            return Err(Fail::Splice);
        }
        output.extend_from_slice(&source[cursor..start]);
        output.extend_from_slice(splice.with.as_bytes());
        cursor = end;
    }
    output.extend_from_slice(&source[cursor..]);
    Ok(output)
}

pub fn apply_str(source: &str, splices: Vec<Splice>) -> Result<String, Fail> {
    String::from_utf8(apply(source.as_bytes(), splices)?).map_err(|_| Fail::Splice)
}