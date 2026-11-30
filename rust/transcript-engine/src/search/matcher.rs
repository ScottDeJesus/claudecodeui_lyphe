//! The match test of 'matchesQuery' ('createWordMatcher' in
//! server/modules/providers/services/session-conversations-search.service.ts): the words, regex-escaped and
//! joined by one or more of JavaScript's '\s' characters, case-insensitive. An edge of the query that is a
//! letter must have no letter beside it in the text ('error' is not found in 'terror'); an edge that is not a
//! letter is left unbounded ('.env' finds 'config.env'). The server judges every returned text again with that
//! matcher.

use regex::{Regex, RegexBuilder};

/// JavaScript's '\s': WhiteSpace and LineTerminator. Rust's '\s' is Unicode White_Space, which adds
/// U+0085 and leaves out U+FEFF, so the class is spelled out.
const JS_WHITESPACE_CLASS: &str = r"[\t\n\x0B\x0C\r \x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}]";

pub fn is_js_whitespace(c: char) -> bool {
    matches!(
        c,
        '\t' | '\n' | '\u{B}' | '\u{C}' | '\r' | ' ' | '\u{A0}' | '\u{1680}' | '\u{2000}'..='\u{200A}' | '\u{2028}' | '\u{2029}' | '\u{202F}' | '\u{205F}' | '\u{3000}' | '\u{FEFF}'
    )
}

/// JavaScript's String.prototype.trim.
pub fn js_trim(text: &str) -> &str {
    text.trim_matches(is_js_whitespace)
}

/// JavaScript's String.prototype.trimStart.
pub fn js_trim_start(text: &str) -> &str {
    text.trim_start_matches(is_js_whitespace)
}

/// A letter that bounds a word. Han, Hiragana, Katakana and Thai are written without spaces between words, so their
/// letters are no boundary. Scripts are read by Script_Extensions, so 'ー' and the iteration marks count as Kana.
/// Twin of BOUNDARY_LETTER in session-conversations-search.service.ts.
const BOUNDARY_LETTER: &str = r"^[\p{L}&&[^\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Thai}]]$";

pub struct Matcher {
    phrase: Regex,
    boundary_letter: Regex,
    /// Whether the query's first character is a boundary letter: only such an edge is bounded.
    bounds_start: bool,
    /// Whether the query's last character is a boundary letter.
    bounds_end: bool,
}

impl Matcher {
    pub fn new(words: &[String]) -> Result<Self, String> {
        let separator = format!("{JS_WHITESPACE_CLASS}+");
        let pattern = words.iter().map(|word| regex::escape(word)).collect::<Vec<_>>().join(&separator);
        let phrase = RegexBuilder::new(&pattern)
            .case_insensitive(true)
            .build()
            .map_err(|error| format!("the words make no pattern: {error}"))?;
        let boundary_letter =
            Regex::new(BOUNDARY_LETTER).map_err(|error| format!("the letter class makes no pattern: {error}"))?;
        let is_boundary = |c: char| is_boundary_letter(&boundary_letter, c);
        let bounds_start = words.first().and_then(|word| word.chars().next()).is_some_and(is_boundary);
        let bounds_end = words.last().and_then(|word| word.chars().next_back()).is_some_and(is_boundary);
        Ok(Self { phrase, boundary_letter, bounds_start, bounds_end })
    }

    pub fn matches(&self, text: &str) -> bool {
        if text.is_empty() {
            return false;
        }
        if !self.bounds_start && !self.bounds_end {
            return self.phrase.is_match(text);
        }
        self.has_phrase_bounded_at_its_letter_edges(text)
    }

    /// The regex crate has no lookaround, so every start JavaScript's lookbehind and lookahead would try is tried
    /// in turn: a match refused for a letter beside a bounded edge is retried one character later.
    fn has_phrase_bounded_at_its_letter_edges(&self, text: &str) -> bool {
        let mut from = 0;
        while from <= text.len() {
            let Some(found) = self.phrase.find_at(text, from) else { return false };
            let touches_start =
                self.bounds_start && text[..found.start()].chars().next_back().is_some_and(|c| self.is_boundary(c));
            let touches_end = self.bounds_end && text[found.end()..].chars().next().is_some_and(|c| self.is_boundary(c));
            if !touches_start && !touches_end {
                return true;
            }
            from = found.start() + text[found.start()..].chars().next().map_or(1, char::len_utf8);
        }
        false
    }

    fn is_boundary(&self, c: char) -> bool {
        is_boundary_letter(&self.boundary_letter, c)
    }
}

fn is_boundary_letter(class: &Regex, c: char) -> bool {
    let mut buffer = [0u8; 4];
    class.is_match(c.encode_utf8(&mut buffer))
}
