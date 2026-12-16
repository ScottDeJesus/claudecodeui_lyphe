//! Reading a systemd unit's ExecStart: the flags a launch is built from, and the edit made to one of them.

/// The flags (program dropped) of the last non-empty ExecStart= in a unit or drop-in.
pub fn exec_start_flags(unit: &str) -> Option<Vec<String>> {
    let mut found = None;
    let mut lines = unit.lines();
    while let Some(line) = lines.next() {
        let Some(rest) = line.trim().strip_prefix("ExecStart=") else { continue };
        let mut command = rest.to_string();
        while command.ends_with('\\') {
            command.pop();
            match lines.next() {
                Some(next) => command.push_str(&format!(" {}", next.trim())),
                None => break,
            }
        }
        found = if command.trim().is_empty() { None } else { Some(command) };
    }
    let words = systemd_words(&found?);
    Some(words.into_iter().skip(1).collect())
}

/// systemd's word splitting: whitespace separates, quotes group, a backslash escapes inside double quotes.
fn systemd_words(command: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut word = String::new();
    let mut in_word = false;
    let mut quote: Option<char> = None;
    let mut chars = command.chars();
    while let Some(c) = chars.next() {
        match (quote, c) {
            (None, ' ' | '\t') => {
                if in_word {
                    words.push(std::mem::take(&mut word));
                    in_word = false;
                }
            }
            (None, '"' | '\'') => {
                quote = Some(c);
                in_word = true;
            }
            (Some(open), _) if c == open => quote = None,
            (Some('"'), '\\') => word.extend(chars.next()),
            _ => {
                word.push(c);
                in_word = true;
            }
        }
    }
    if in_word {
        words.push(word);
    }
    words
}

pub fn flag_value<'a>(flags: &'a [String], names: &[&str]) -> Option<&'a str> {
    let at = flags.iter().position(|f| names.contains(&f.as_str()))?;
    flags.get(at + 1).map(String::as_str)
}

pub fn set_flag(flags: &mut Vec<String>, names: &[&str], value: &str) {
    match flags.iter().position(|f| names.contains(&f.as_str())) {
        Some(at) if at + 1 < flags.len() => flags[at + 1] = value.to_string(),
        _ => flags.extend([names[0].to_string(), value.to_string()]),
    }
}
