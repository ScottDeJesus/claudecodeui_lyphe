//! The gate: a file is read only when every word occurs in its raw bytes, case-insensitively —
//! what 'rg --ignore-case --fixed-strings' answers per word, with the same regex engine under it.
//! The bytes are JSONL, where a quote inside a string is written `\"` and a backslash `\\`, so a word
//! is sought as typed OR as JSON writes it (serde_json's escaping, minus the outer quotes); the
//! ripgrep pass of chat search passes the same two forms as two `-e` patterns.

use regex::bytes::{Regex, RegexBuilder};

pub struct Gate {
    words: Vec<Regex>,
}

impl Gate {
    pub fn new(words: &[String]) -> Result<Self, String> {
        let words = words
            .iter()
            .map(|word| {
                RegexBuilder::new(&word_pattern(word)?)
                    .case_insensitive(true)
                    .build()
                    .map_err(|error| format!("the word {word:?} makes no pattern: {error}"))
            })
            .collect::<Result<Vec<_>, _>>()?;
        Ok(Self { words })
    }

    pub fn admits(&self, bytes: &[u8]) -> bool {
        self.words.iter().all(|word| word.is_match(bytes))
    }
}

/// The literal word, or either of its raw and JSON-escaped forms when escaping changes it.
fn word_pattern(word: &str) -> Result<String, String> {
    let escaped = json_escaped(word)?;
    if escaped == word {
        return Ok(regex::escape(word));
    }
    Ok(format!("(?:{}|{})", regex::escape(word), regex::escape(&escaped)))
}

fn json_escaped(word: &str) -> Result<String, String> {
    let quoted = serde_json::to_string(word)
        .map_err(|error| format!("the word {word:?} will not JSON-escape: {error}"))?;
    Ok(quoted[1..quoted.len() - 1].to_string())
}
