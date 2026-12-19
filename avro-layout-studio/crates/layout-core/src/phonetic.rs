use crate::schema::{PhoneticConfig, PhoneticRule};
use fancy_regex::Regex as FancyRegex;
use std::collections::BTreeSet;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LengthColumn {
    Pattern,
    Replacement,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TesterStep {
    pub index: usize,
    pub before: String,
    pub after: String,
}

enum CompiledKind {
    Regex(FancyRegex),
    Literal(String),
}

struct CompiledRule {
    kind: CompiledKind,
    replacement: String,
    source_index: usize,
}

pub struct PhoneticEngine {
    config: PhoneticConfig,
    normal: Vec<CompiledRule>,
    single_ref: Vec<CompiledRule>,
    single_main: Option<FancyRegex>,
    single_values: Vec<String>,
    warnings: Vec<String>,
}

pub fn has_group_ref(rep: &str) -> bool {
    let bytes = rep.as_bytes();
    let mut i = 0;
    while i + 1 < bytes.len() {
        if bytes[i] == b'$' {
            if bytes[i + 1] == b'$' {
                i += 2;
                continue;
            }
            if bytes[i + 1].is_ascii_digit() && bytes[i + 1] != b'0' {
                return true;
            }
            if bytes[i + 1] == b'{' {
                let rest = &rep[i + 2..];
                if rest.starts_with(|c: char| c.is_ascii_digit() && c != '0') {
                    return true;
                }
            }
        }
        i += 1;
    }
    false
}

pub fn pattern_compile_error(pattern: &str) -> Option<String> {
    FancyRegex::new(pattern).err().map(|e| e.to_string())
}

pub fn find_duplicate_patterns(rules: &[PhoneticRule]) -> Vec<usize> {
    let mut seen = BTreeSet::new();
    let mut dups = Vec::new();
    for (idx, rule) in rules.iter().enumerate() {
        if !rule.enabled || rule.pattern.is_empty() {
            continue;
        }
        if !seen.insert(rule.pattern.as_str()) {
            dups.push(idx);
        }
    }
    dups
}

pub fn has_backslash_group_ref(rep: &str) -> bool {
    let chars: Vec<char> = rep.chars().collect();
    let mut i = 0;
    while i + 1 < chars.len() {
        if chars[i] == '\\' {
            let next = chars[i + 1];
            if next == '\\' {
                i += 2;
                continue;
            }
            if ('1'..='9').contains(&next) {
                return true;
            }
        }
        i += 1;
    }
    false
}

fn unescape_dollars(rep: &str) -> String {
    rep.replace("$$", "$")
}

fn expand_replacement(template: &str, caps: &fancy_regex::Captures<'_, str>) -> String {
    let mut out = String::new();
    let mut chars = template.chars().peekable();
    while let Some(c) = chars.next() {
        if c != '$' {
            out.push(c);
            continue;
        }
        match chars.peek().copied() {
            Some('$') => {
                chars.next();
                out.push('$');
            }
            Some('{') => {
                let mut probe = chars.clone();
                probe.next();
                let mut digits = String::new();
                while let Some(&d) = probe.peek() {
                    if d.is_ascii_digit() {
                        digits.push(d);
                        probe.next();
                    } else {
                        break;
                    }
                }
                if !digits.is_empty() && probe.peek() == Some(&'}') {
                    probe.next();
                    chars = probe;
                    if let Ok(idx) = digits.parse::<usize>() {
                        if let Some(m) = caps.get(idx) {
                            out.push_str(m.as_str());
                        }
                    }
                } else {
                    out.push('$');
                }
            }
            Some(d) if d.is_ascii_digit() => {
                let mut digits = String::new();
                while let Some(&next) = chars.peek() {
                    if next.is_ascii_digit() {
                        digits.push(next);
                        chars.next();
                    } else {
                        break;
                    }
                }
                if let Ok(idx) = digits.parse::<usize>() {
                    if let Some(m) = caps.get(idx) {
                        out.push_str(m.as_str());
                    }
                }
            }
            _ => out.push('$'),
        }
    }
    out
}

fn apply_one(re: &FancyRegex, text: &str, replacement: &str) -> String {
    match re.try_replacen(text, 0, |caps: &fancy_regex::Captures<'_, str>| {
        expand_replacement(replacement, caps)
    }) {
        Ok(out) => out.into_owned(),
        Err(_) => text.replace(re.as_str(), replacement),
    }
}

fn overlaps(start: usize, end: usize, other_start: usize, other_end: usize) -> bool {
    if start == end {
        other_start <= start && other_end > start
    } else {
        other_start < end && other_end > start
    }
}

fn later_rule_dominates(
    text: &str,
    start: usize,
    end: usize,
    match_len: usize,
    later: &[CompiledRule],
) -> bool {
    for rule in later {
        match &rule.kind {
            CompiledKind::Literal(key) => {
                if key.is_empty() || key.chars().count() <= match_len {
                    continue;
                }
                for (pos, _) in text.char_indices() {
                    if text[pos..].starts_with(key.as_str()) {
                        let other_end = pos + key.len();
                        if overlaps(start, end, pos, other_end) {
                            return true;
                        }
                    }
                }
            }
            CompiledKind::Regex(re) => {
                for item in re.captures_iter(text) {
                    let Ok(caps) = item else { break };
                    let Some(other) = caps.get(0) else { continue };
                    if other.as_str().chars().count() > match_len
                        && overlaps(start, end, other.start(), other.end())
                    {
                        return true;
                    }
                }
            }
        }
    }
    false
}

fn apply_one_with_later(
    re: &FancyRegex,
    text: &str,
    replacement: &str,
    later: &[CompiledRule],
) -> String {
    if later.is_empty() {
        return apply_one(re, text, replacement);
    }
    match re.try_replacen(text, 0, |caps: &fancy_regex::Captures<'_, str>| {
        let Some(matched) = caps.get(0) else {
            return String::new();
        };
        if later_rule_dominates(
            text,
            matched.start(),
            matched.end(),
            matched.as_str().chars().count(),
            later,
        ) {
            return matched.as_str().to_string();
        }
        expand_replacement(replacement, caps)
    }) {
        Ok(out) => out.into_owned(),
        Err(_) => text.replace(re.as_str(), replacement),
    }
}

fn apply_literal_with_later(
    key: &str,
    text: &str,
    replacement: &str,
    later: &[CompiledRule],
) -> String {
    if key.is_empty() {
        return text.to_string();
    }
    if later.is_empty() {
        return text.replace(key, replacement);
    }
    let key_len = key.chars().count();
    let mut out = String::with_capacity(text.len());
    let mut last_end = 0usize;
    for (start, matched) in text.match_indices(key) {
        let end = start + matched.len();
        if start < last_end {
            continue;
        }
        out.push_str(&text[last_end..start]);
        if later_rule_dominates(text, start, end, key_len, later) {
            out.push_str(matched);
        } else {
            out.push_str(replacement);
        }
        last_end = end;
    }
    out.push_str(&text[last_end..]);
    out
}

fn push_segment(segments: &mut Vec<(String, bool)>, text: &str, protected: bool) {
    if text.is_empty() {
        return;
    }
    if let Some((last_text, last_protected)) = segments.last_mut() {
        if *last_protected == protected {
            last_text.push_str(text);
            return;
        }
    }
    segments.push((text.to_string(), protected));
}

fn apply_protected(re: &FancyRegex, text: &str, replacement: &str) -> Vec<(String, bool)> {
    let mut segments = Vec::new();
    let mut last_end = 0usize;
    for item in re.captures_iter(text) {
        let caps = match item {
            Ok(caps) => caps,
            Err(_) => break,
        };
        let Some(matched) = caps.get(0) else {
            continue;
        };
        let (start, end) = (matched.start(), matched.end());
        if start < last_end {
            continue;
        }
        if start > last_end {
            push_segment(&mut segments, &text[last_end..start], false);
        }
        let expanded = expand_replacement(replacement, &caps);
        push_segment(&mut segments, &expanded, true);
        last_end = end;
    }
    if last_end < text.len() {
        push_segment(&mut segments, &text[last_end..], false);
    }
    if segments.is_empty() {
        push_segment(&mut segments, text, false);
    }
    segments
}

fn compile_rule(rule: &PhoneticRule, source_index: usize, warnings: &mut Vec<String>) -> CompiledRule {
    match FancyRegex::new(&rule.pattern) {
        Ok(re) => CompiledRule {
            kind: CompiledKind::Regex(re),
            replacement: rule.replacement.clone(),
            source_index,
        },
        Err(err) => {
            warnings.push(format!(
                "Rule #{source_index} pattern {:?} failed to compile ({err}); using literal fallback.",
                rule.pattern
            ));
            CompiledRule {
                kind: CompiledKind::Literal(rule.pattern.clone()),
                replacement: rule.replacement.clone(),
                source_index,
            }
        }
    }
}

impl PhoneticEngine {
    pub fn new(config: &PhoneticConfig) -> Self {
        let mut engine = Self {
            config: config.clone(),
            normal: Vec::new(),
            single_ref: Vec::new(),
            single_main: None,
            single_values: Vec::new(),
            warnings: Vec::new(),
        };
        engine.rebuild();
        engine
    }

    pub fn update_config(&mut self, config: &PhoneticConfig) {
        self.config = config.clone();
        self.rebuild();
    }

    pub fn warnings(&self) -> &[String] {
        &self.warnings
    }

    pub fn translate(&self, input: &str) -> String {
        if self.config.compat.as_deref() == Some("avro_rust") {
            return self.translate_avro_rust(input);
        }
        if !self.config.single_pass || self.single_main.is_none() {
            return self.apply_normal_rules(input);
        }
        let mut segments = vec![(input.to_string(), false)];
        for rule in &self.single_ref {
            let mut next_segments = Vec::new();
            for (segment_text, protected) in segments {
                if protected {
                    next_segments.push((segment_text, true));
                    continue;
                }
                match &rule.kind {
                    CompiledKind::Regex(re) => {
                        next_segments.extend(apply_protected(re, &segment_text, &rule.replacement));
                    }
                    CompiledKind::Literal(key) => {
                        if segment_text.contains(key.as_str()) {
                            let replaced = segment_text.replace(key.as_str(), &rule.replacement);
                            next_segments.push((replaced, true));
                        } else {
                            next_segments.push((segment_text, false));
                        }
                    }
                }
            }
            segments = next_segments;
        }

        let Some(re) = self.single_main.as_ref() else {
            return segments.into_iter().map(|(segment, _)| segment).collect();
        };
        let values = &self.single_values;
        let mut output = String::new();
        for (segment_text, protected) in segments {
            if protected {
                output.push_str(&segment_text);
                continue;
            }
            let replaced = match re.try_replacen(
                &segment_text,
                0,
                |caps: &fancy_regex::Captures<'_, str>| {
                    for (idx, value) in values.iter().enumerate() {
                        if caps.name(&format!("P{idx}")).is_some() {
                            return value.clone();
                        }
                    }
                    caps.get(0)
                        .map(|m| m.as_str().to_string())
                        .unwrap_or_default()
                },
            ) {
                Ok(out) => out.into_owned(),
                Err(_) => segment_text,
            };
            output.push_str(&replaced);
        }
        output
    }

    fn apply_normal_rules(&self, input: &str) -> String {
        let mut text = input.to_string();
        for (idx, rule) in self.normal.iter().enumerate() {
            let later = &self.normal[idx + 1..];
            text = match &rule.kind {
                CompiledKind::Regex(re) => {
                    apply_one_with_later(re, &text, &rule.replacement, later)
                }
                CompiledKind::Literal(key) => {
                    apply_literal_with_later(key, &text, &rule.replacement, later)
                }
            };
        }
        text
    }

    fn translate_avro_rust(&self, input: &str) -> String {
        if !input
            .chars()
            .all(|ch| ch.is_ascii() || matches!(ch, '\u{200C}' | '\u{200D}'))
        {
            return input.to_owned();
        }
        self.translate_avro_escaped(input)
    }

    fn translate_avro_escaped(&self, input: &str) -> String {
        let Some(position) = input.find('\\') else {
            return self.translate_avro_plain(input);
        };
        let run = input[position..]
            .bytes()
            .take_while(|byte| *byte == b'\\')
            .count();
        let left = &input[..position];
        let right = &input[position + run..];
        let (mut output, slashes) = match run {
            1 => (self.translate_avro_plain(left), 1),
            2 => (left.to_owned(), 0),
            n if n % 2 == 1 => (left.to_owned(), (n - 1) / 2),
            n => (self.translate_avro_plain(left), n / 2),
        };
        output.push_str(&"\\".repeat(slashes));
        output.push_str(&self.translate_avro_escaped(right));
        output
    }

    fn translate_avro_plain(&self, input: &str) -> String {
        let mut output = self.translate_avro_special_sequences(input);
        apply_canonical_ya_rules(input, &mut output);
        output
    }

    fn translate_avro_special_sequences(&self, input: &str) -> String {
        const HASANTA: &str = "\u{09CD}";
        const ZWNJ: &str = "\u{200C}";
        const ZWJ: &str = "\u{200D}";
        const VISARGA: &str = "\u{0983}";
        const KHANDA_TA: &str = "\u{09CE}";
        const CHANDRABINDU: &str = "\u{0981}";
        const NUKTA: &str = "\u{09BC}";
        const BENGALI_KA: &str = "\u{0995}";

        let bytes = input.as_bytes();
        let mut output = String::with_capacity(input.len() * 3);
        let mut ordinary = String::new();
        let mut after_hasanta = false;
        let mut after_km = false;
        let mut index = 0;

        while index < bytes.len() {
            if bytes[index] == b',' {
                let special = if bytes[index..].starts_with(b",..") {
                    Some((3, HASANTA, ZWJ))
                } else if bytes[index..].starts_with(b",.") {
                    Some((2, HASANTA, ZWNJ))
                } else if bytes[index..].starts_with(b",,") {
                    Some((2, HASANTA, ""))
                } else {
                    None
                };
                if let Some((length, hasanta, joiner)) = special {
                    self.flush_avro_ordinary(
                        &mut output,
                        &mut ordinary,
                        after_hasanta,
                        after_km,
                    );
                    output.push_str(hasanta);
                    after_km = false;
                    output.push_str(joiner);
                    after_hasanta = true;
                    index += length;
                    continue;
                }
            }

            if bytes[index] == b':' {
                let run_end = bytes[index..]
                    .iter()
                    .position(|byte| *byte != b':')
                    .map_or(bytes.len(), |offset| index + offset);
                let count = run_end - index;

                let mut backtick = run_end;
                let joiner_length = if input[backtick..].starts_with('\u{200C}')
                    || input[backtick..].starts_with('\u{200D}')
                {
                    3
                } else {
                    0
                };
                if joiner_length != 0 {
                    backtick += joiner_length;
                }

                self.flush_avro_ordinary(&mut output, &mut ordinary, after_hasanta, after_km);
                after_hasanta = false;
                after_km = false;
                if bytes.get(backtick) == Some(&b'`') {
                    for _ in 1..count {
                        output.push_str(VISARGA);
                    }
                    output.push(':');
                    index = backtick + 1;
                } else {
                    for _ in 0..count {
                        output.push_str(VISARGA);
                    }
                    index = run_end;
                }
                continue;
            }

            if bytes[index..].starts_with(b"t``") {
                self.emit_avro_token(
                    &mut output,
                    &mut ordinary,
                    &mut after_hasanta,
                    &mut after_km,
                    KHANDA_TA,
                );
                index += 3;
                continue;
            }

            if bytes[index..].starts_with(b"TH") {
                self.emit_avro_token(
                    &mut output,
                    &mut ordinary,
                    &mut after_hasanta,
                    &mut after_km,
                    KHANDA_TA,
                );
                index += 2;
                continue;
            }

            if bytes[index] == b'X' {
                self.emit_avro_token(
                    &mut output,
                    &mut ordinary,
                    &mut after_hasanta,
                    &mut after_km,
                    KHANDA_TA,
                );
                index += 1;
                continue;
            }

            if bytes[index..].starts_with(b"xx") {
                self.emit_avro_token(
                    &mut output,
                    &mut ordinary,
                    &mut after_hasanta,
                    &mut after_km,
                    CHANDRABINDU,
                );
                index += 2;
                continue;
            }

            if bytes[index..].starts_with(b"./") {
                self.emit_avro_token(
                    &mut output,
                    &mut ordinary,
                    &mut after_hasanta,
                    &mut after_km,
                    NUKTA,
                );
                index += 2;
                continue;
            }

            let km_consumed = ordinary
                .as_bytes()
                .last()
                .is_some_and(|byte| matches!(*byte, b'k' | b'l' | b'n' | b's'));
            if !km_consumed && bytes[index..].starts_with(b"km") {
                self.flush_avro_ordinary(&mut output, &mut ordinary, after_hasanta, after_km);
                output.push_str(BENGALI_KA);
                output.push_str(HASANTA);
                after_hasanta = true;
                after_km = true;
                index += 1;
                continue;
            }

            if bytes[index..].starts_with(b"``") {
                self.emit_avro_token(
                    &mut output,
                    &mut ordinary,
                    &mut after_hasanta,
                    &mut after_km,
                    "`",
                );
                index += 2;
                continue;
            }

            let width = avro_utf8_width(bytes[index]);
            ordinary.push_str(&input[index..index + width]);
            index += width;
        }

        self.flush_avro_ordinary(&mut output, &mut ordinary, after_hasanta, after_km);
        output
    }

    fn flush_avro_ordinary(
        &self,
        output: &mut String,
        ordinary: &mut String,
        after_hasanta: bool,
        after_km: bool,
    ) {
        if ordinary.is_empty() {
            return;
        }
        if ordinary.is_ascii() {
            if after_km {
                self.flush_avro_after_km(output, ordinary);
                return;
            }
            if after_hasanta {
                if let Some((vowel, rest)) = leading_dependent_vowel(ordinary) {
                    if vowel != 0 {
                        let sign = char::from_u32(vowel)
                            .expect("a Borno vowel sign is a Unicode scalar value");
                        output.push(sign);
                    }
                    if !rest.is_empty() {
                        output.push_str(&self.apply_normal_rules(rest));
                    }
                    ordinary.clear();
                    return;
                }
            }
            output.push_str(&self.apply_normal_rules(ordinary));
        } else {
            output.push_str(ordinary);
        }
        ordinary.clear();
    }

    fn flush_avro_after_km(&self, output: &mut String, ordinary: &mut String) {
        debug_assert!(ordinary.starts_with('m'));
        let converted = self.apply_normal_rules(ordinary);
        let next = ordinary.as_bytes().get(1).copied();
        let keep_hasanta = matches!(next, Some(b'w' | b'r' | b'y' | b'z' | b'Y' | b'Z'));

        if keep_hasanta {
            output.push_str(&converted);
        } else if let Some(after_m) = converted.strip_prefix('ম') {
            if let Some(after_hasanta) = after_m.strip_prefix('\u{09CD}') {
                output.push('ম');
                output.push_str(after_hasanta);
            } else {
                output.push_str(&converted);
            }
        } else {
            output.push_str(&converted);
        }
        ordinary.clear();
    }

    fn emit_avro_token(
        &self,
        output: &mut String,
        ordinary: &mut String,
        after_hasanta: &mut bool,
        after_km: &mut bool,
        text: &str,
    ) {
        self.flush_avro_ordinary(output, ordinary, *after_hasanta, *after_km);
        output.push_str(text);
        *after_hasanta = false;
        *after_km = false;
    }

    fn rebuild(&mut self) {
        self.normal.clear();
        self.single_ref.clear();
        self.single_main = None;
        self.single_values.clear();
        self.warnings.clear();

        let mut seen_patterns = BTreeSet::new();
        let mut rest: Vec<(usize, &PhoneticRule, bool)> = Vec::new();

        for (idx, rule) in self.config.rules.iter().enumerate() {
            if !rule.enabled || rule.pattern.is_empty() {
                continue;
            }
            if !seen_patterns.insert(rule.pattern.as_str()) {
                self.warnings.push(format!(
                    "Rule #{idx} duplicates an earlier pattern {:?}; earlier rule takes precedence.",
                    rule.pattern
                ));
            }

            let compiled = compile_rule(rule, idx, &mut self.warnings);
            let is_valid = matches!(compiled.kind, CompiledKind::Regex(_));

            if has_group_ref(&rule.replacement) {
                self.single_ref.push(compile_rule(rule, idx, &mut Vec::new()));
            } else {
                rest.push((idx, rule, is_valid));
            }

            self.normal.push(compiled);
        }

        if self.config.single_pass && !rest.is_empty() {
            rest.sort_by(|a, b| {
                b.1.pattern
                    .chars()
                    .count()
                    .cmp(&a.1.pattern.chars().count())
                    .then_with(|| a.1.pattern.cmp(&b.1.pattern))
                    .then_with(|| a.0.cmp(&b.0))
            });

            let mut alts = Vec::with_capacity(rest.len());
            let mut values = Vec::with_capacity(rest.len());
            for (group_idx, (_orig_idx, rule, is_valid)) in rest.into_iter().enumerate() {
                let pat = if is_valid {
                    rule.pattern.clone()
                } else {
                    regex::escape(&rule.pattern)
                };
                alts.push(format!("(?P<P{group_idx}>{pat})"));
                values.push(unescape_dollars(&rule.replacement));
            }

            let combined = alts.join("|");
            match FancyRegex::new(&combined) {
                Ok(re) => {
                    self.single_main = Some(re);
                    self.single_values = values;
                }
                Err(err) => {
                    self.warnings.push(format!(
                        "Combined single-pass regex failed to compile ({err}); falling back to normal mode."
                    ));
                }
            }
        }
    }
}

fn leading_dependent_vowel(ordinary: &str) -> Option<(u32, &str)> {
    const SIGNS: [(&str, u32); 12] = [
        ("OI", 0x09C8),
        ("OU", 0x09CC),
        ("a", 0x09BE),
        ("A", 0x09BE),
        ("i", 0x09BF),
        ("I", 0x09C0),
        ("u", 0x09C1),
        ("U", 0x09C2),
        ("e", 0x09C7),
        ("E", 0x09C7),
        ("o", 0),
        ("O", 0x09CB),
    ];
    SIGNS
        .iter()
        .find_map(|(key, sign)| ordinary.strip_prefix(key).map(|rest| (*sign, rest)))
}

fn avro_utf8_width(first: u8) -> usize {
    if first.is_ascii() { 1 } else { 3 }
}

fn apply_canonical_ya_rules(input: &str, output: &mut String) {
    const BENGALI_INDEPENDENT_I: &str = "\u{0987}";
    const BENGALI_YA_PHALA: &str = "\u{09DF}";
    if input.starts_with("yZ") {
        if let Some(rest) = output
            .strip_prefix(BENGALI_INDEPENDENT_I)
            .and_then(|rest| rest.strip_prefix(BENGALI_YA_PHALA))
        {
            *output = rest.to_owned();
        }
    } else if input.starts_with('y') {
        if let Some(rest) = output.strip_prefix(BENGALI_INDEPENDENT_I) {
            *output = rest.to_owned();
        }
    }
}

fn strip_ignore(mut s: String, ignore: &[String]) -> String {
    for ch in ignore {
        if !ch.is_empty() {
            s = s.replace(ch, "");
        }
    }
    s
}

pub struct PhoneticSession {
    engine: PhoneticEngine,
    config: PhoneticConfig,
    committed: String,
    raw_word: String,
}

impl PhoneticSession {
    pub fn new(config: &PhoneticConfig) -> Self {
        Self {
            engine: PhoneticEngine::new(config),
            config: config.clone(),
            committed: String::new(),
            raw_word: String::new(),
        }
    }

    pub fn update_config(&mut self, config: &PhoneticConfig) {
        self.config = config.clone();
        self.engine.update_config(config);
    }

    pub fn key_text(&mut self, text: &str) -> String {
        match text {
            "Backspace" => self.backspace(),
            "Enter" => self.newline(),
            " " => self.commit_word(' '),
            other => {
                for ch in other.chars() {
                    if ch == ' ' {
                        self.commit_word(' ');
                    } else if ch == '\n' || ch == '\r' {
                        self.commit_word('\n');
                    } else if self.is_non_joiner_char(ch) {
                        self.flush_non_joiner(ch);
                    } else {
                        self.raw_word.push(ch);
                    }
                }
                self.text()
            }
        }
    }

    fn is_non_joiner_char(&self, ch: char) -> bool {
        self.config
            .non_joiner_chars
            .iter()
            .any(|entry| entry.chars().eq(std::iter::once(ch)))
    }

    fn flush_non_joiner(&mut self, ch: char) {
        if !self.raw_word.is_empty() {
            let translated =
                strip_ignore(self.engine.translate(&self.raw_word), &self.config.ignore_chars);
            self.committed.push_str(&translated);
            self.raw_word.clear();
        }
        let translated_delimiter = strip_ignore(
            self.engine.translate(&ch.to_string()),
            &self.config.ignore_chars,
        );
        self.committed.push_str(&translated_delimiter);
    }

    pub fn backspace(&mut self) -> String {
        if self.raw_word.pop().is_none() {
            self.committed.pop();
        }
        self.text()
    }

    pub fn newline(&mut self) -> String {
        self.commit_word('\n')
    }

    pub fn clear(&mut self) {
        self.committed.clear();
        self.raw_word.clear();
    }

    pub fn sync_text(&mut self, text: &str) {
        self.committed = text.to_string();
        self.raw_word.clear();
    }

    pub fn raw_buffer(&self) -> &str {
        &self.raw_word
    }

    pub fn text(&self) -> String {
        let translated = strip_ignore(self.engine.translate(&self.raw_word), &self.config.ignore_chars);
        let mut out = String::with_capacity(self.committed.len() + translated.len());
        out.push_str(&self.committed);
        out.push_str(&translated);
        out
    }

    pub fn translate_now(&self, word: &str) -> String {
        self.engine.translate(word)
    }

    fn commit_word(&mut self, boundary: char) -> String {
        if !self.raw_word.is_empty() {
            let translated =
                strip_ignore(self.engine.translate(&self.raw_word), &self.config.ignore_chars);
            self.committed.push_str(&translated);
            self.raw_word.clear();
        }
        self.committed.push(boundary);
        self.text()
    }
}

pub fn is_regex_like(pattern: &str) -> bool {
    pattern.chars().any(|c| {
        matches!(
            c,
            '(' | ')' | '[' | ']' | '{' | '}' | '.' | '*' | '+' | '?' | '|' | '^' | '$' | '\\'
        )
    })
}

pub fn find_chained(rules: &[PhoneticRule]) -> Vec<usize> {
    let mut chained = BTreeSet::new();
    for i in 0..rules.len() {
        let rep = &rules[i].replacement;
        if rep.is_empty() || !rules[i].enabled {
            continue;
        }
        for lower in rules.iter().skip(i + 1) {
            if lower.enabled && !lower.pattern.is_empty() && lower.pattern == *rep {
                chained.insert(i);
                break;
            }
        }
    }
    chained.into_iter().collect()
}

pub fn find_redundant(rules: &[PhoneticRule]) -> Vec<usize> {
    let mut redundant = BTreeSet::new();
    let single_pairs: BTreeSet<(char, char)> = rules
        .iter()
        .filter(|r| {
            r.enabled
                && !is_regex_like(&r.pattern)
                && r.pattern.chars().count() == 1
                && r.replacement.chars().count() == 1
        })
        .map(|r| {
            (
                r.pattern.chars().next().unwrap(),
                r.replacement.chars().next().unwrap(),
            )
        })
        .collect();

    enum EarlierMatcher<'a> {
        Literal(&'a str),
        Regex(FancyRegex),
        Invalid,
    }
    let earlier_matchers: Vec<EarlierMatcher<'_>> = rules
        .iter()
        .map(|r| {
            if !r.enabled || r.pattern.is_empty() {
                return EarlierMatcher::Invalid;
            }
            if is_regex_like(&r.pattern) {
                match FancyRegex::new(&format!(r"\A(?:{})\z", r.pattern)) {
                    Ok(re) => EarlierMatcher::Regex(re),
                    Err(_) => EarlierMatcher::Invalid,
                }
            } else {
                EarlierMatcher::Literal(&r.pattern)
            }
        })
        .collect();

    for (idx, rule) in rules.iter().enumerate() {
        if !rule.enabled || rule.pattern.is_empty() {
            continue;
        }

        // 1. Identity rule: pattern == replacement
        if rule.pattern == rule.replacement {
            redundant.insert(idx);
            continue;
        }

        let pat_chars: Vec<char> = rule.pattern.chars().collect();
        let rep_chars: Vec<char> = rule.replacement.chars().collect();

        // 2. Multi-char non-regex equivalent to existing single-char rules
        if !is_regex_like(&rule.pattern)
            && pat_chars.len() > 1
            && pat_chars.len() == rep_chars.len()
            && pat_chars
                .iter()
                .zip(rep_chars.iter())
                .all(|(&p, &r)| single_pairs.contains(&(p, r)))
        {
            redundant.insert(idx);
            continue;
        }

        // 3. Non-regex pattern fully matched by an earlier enabled rule
        if !is_regex_like(&rule.pattern) && idx > 0 {
            let is_shadowed = earlier_matchers[..idx].iter().any(|matcher| match matcher {
                EarlierMatcher::Literal(pattern) => *pattern == rule.pattern,
                EarlierMatcher::Regex(re) => re.is_match(&rule.pattern).unwrap_or(false),
                EarlierMatcher::Invalid => false,
            });
            if is_shadowed {
                redundant.insert(idx);
            }
        }
    }

    redundant.into_iter().collect()
}

pub fn sort_chains(rules: &mut [PhoneticRule]) {
    const MAX_PASSES: usize = 2000;
    if rules.len() < 2 {
        return;
    }
    for _ in 0..MAX_PASSES {
        let mut moved = false;
        let len = rules.len();
        for i in 0..len {
            if rules[i].replacement.is_empty() {
                continue;
            }
            if let Some(target) = (i + 1..len).find(|&j| {
                !rules[j].pattern.is_empty() && rules[j].pattern == rules[i].replacement
            }) {
                if target > i + 1 {
                    let rule = rules[target].clone();
                    for k in (i + 2..=target).rev() {
                        rules[k] = rules[k - 1].clone();
                    }
                    rules[i + 1] = rule;
                    moved = true;
                    break;
                }
            }
        }
        if !moved {
            break;
        }
    }
}

pub fn sort_by_length(rules: &mut [PhoneticRule], column: LengthColumn, descending: bool) {
    rules.sort_by(|a, b| {
        let la = match column {
            LengthColumn::Pattern => a.pattern.chars().count(),
            LengthColumn::Replacement => a.replacement.chars().count(),
        };
        let lb = match column {
            LengthColumn::Pattern => b.pattern.chars().count(),
            LengthColumn::Replacement => b.replacement.chars().count(),
        };
        if descending {
            lb.cmp(&la)
        } else {
            la.cmp(&lb)
        }
    });
}

pub fn swap_keys_values(rules: &mut [PhoneticRule]) {
    for rule in rules.iter_mut() {
        std::mem::swap(&mut rule.pattern, &mut rule.replacement);
    }
}

pub fn apply_tester(rules: &[PhoneticRule], text: &str) -> Vec<TesterStep> {
    let mut current = text.to_string();
    let mut steps = Vec::new();
    let mut warnings = Vec::new();
    let compiled: Vec<CompiledRule> = rules
        .iter()
        .enumerate()
        .filter(|(_, rule)| rule.enabled && !rule.pattern.is_empty())
        .map(|(idx, rule)| compile_rule(rule, idx, &mut warnings))
        .collect();
    for (pos, rule) in compiled.iter().enumerate() {
        let later = &compiled[pos + 1..];
        let next = match &rule.kind {
            CompiledKind::Regex(re) => {
                apply_one_with_later(re, &current, &rule.replacement, later)
            }
            CompiledKind::Literal(key) => {
                apply_literal_with_later(key, &current, &rule.replacement, later)
            }
        };
        if next != current {
            steps.push(TesterStep {
                index: rule.source_index,
                before: current.clone(),
                after: next.clone(),
            });
            current = next;
        }
    }
    steps
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rule(pattern: &str, replacement: &str) -> PhoneticRule {
        PhoneticRule {
            pattern: pattern.to_string(),
            replacement: replacement.to_string(),
            comment: String::new(),
            enabled: true,
        }
    }

    fn cfg(single_pass: bool, rules: Vec<PhoneticRule>) -> PhoneticConfig {
        PhoneticConfig {
            single_pass,
            rules,
            ..PhoneticConfig::default()
        }
    }

    #[test]
    fn normal_mode_semantics() {
        let cases: Vec<(Vec<PhoneticRule>, &str, &str)> = vec![
            (vec![rule("a", "b"), rule("b", "c")], "a", "c"),
            (vec![rule("b", "c"), rule("a", "b")], "a", "b"),
            (vec![rule("aa", "X"), rule("a", "Y")], "aaa", "XY"),
            (vec![rule("a", "Y"), rule("aa", "X")], "aaa", "XY"),
            (vec![rule("kkh", "ক্ষ"), rule("kkhN", "ক্ষ্ণ"), rule("k", "ক")], "kkhNkkhkkhN", "ক্ষ্ণক্ষক্ষ্ণ"),
            (vec![rule("k", "ক"), rule("kh", "খ"), rule("kkh", "ক্ষ"), rule("kkhN", "ক্ষ্ণ")], "kkhNkkh", "ক্ষ্ণক্ষ"),
            (vec![rule("a", "া"), rule("ha", "আ"), rule("h", "হ")], "ha", "আ"),
            (vec![rule("a", "া"), rule("ha", "আ"), rule("h", "হ")], "haha", "আআ"),
            (vec![rule("b", "X"), rule("ab", "Y")], "ab", "Y"),
            (vec![rule("ab", "X"), rule("b", "Y")], "ab", "X"),
            (vec![rule("a", "b")], "aaa", "bbb"),
            (vec![rule("a", "b"), rule("b", "c")], "ab", "cc"),
            (vec![rule(r"(.)\1", "[$1]")], "aabbc", "[a][b]c"),
            (vec![rule("(a)(b)", "$2$1")], "ab", "ba"),
            (vec![rule("a", "$$1")], "a", "$1"),
            (vec![rule(r"(?<!\d)\.(?!\d)", "।")], "a.b", "a।b"),
            (vec![rule(r"(?<!\d)\.(?!\d)", "।")], "1.2", "1.2"),
            (vec![rule("(", "X")], "a(b", "aXb"),
            (vec![rule(r"\d+", "#")], "a123b45", "a#b#"),
            (vec![rule("^a", "X")], "aaa", "Xaa"),
            (vec![rule("a$", "X")], "aaa", "aaX"),
            (vec![rule("ক", "খ"), rule("খ", "গ")], "ক", "গ"),
            (vec![rule("(ক)(খ)", "$2$1")], "কখ", "খক"),
        ];

        for (i, (rules, input, expected)) in cases.into_iter().enumerate() {
            let eng = PhoneticEngine::new(&cfg(false, rules));
            assert_eq!(eng.translate(input), expected, "normal case #{i} failed");
        }
    }

    #[test]
    fn disabled_rules_are_skipped() {
        let mut r = rule("a", "X");
        r.enabled = false;
        let eng = PhoneticEngine::new(&cfg(false, vec![r, rule("a", "Y")]));
        assert_eq!(eng.translate("a"), "Y");
    }

    #[test]
    fn single_pass_mode_semantics() {
        let e1 = PhoneticEngine::new(&cfg(true, vec![rule("a", "Y"), rule("aa", "X")]));
        assert_eq!(e1.translate("aaa"), "XY");

        let e2 = PhoneticEngine::new(&cfg(true, vec![rule("aa", "X"), rule("a", "Y")]));
        assert_eq!(e2.translate("aaa"), "XY");

        let e3 = PhoneticEngine::new(&cfg(true, vec![rule("a", "b"), rule("b", "c")]));
        assert_eq!(e3.translate("a"), "b");

        let e4 = PhoneticEngine::new(&cfg(true, vec![rule(r"(.)\1", "[$1]"), rule("a", "Z")]));
        assert_eq!(e4.translate("aa"), "[a]");

        let e5 = PhoneticEngine::new(&cfg(true, vec![rule("(", "X")]));
        assert_eq!(e5.translate("a(b"), "aXb");

        let e6 = PhoneticEngine::new(&cfg(true, vec![rule("a", "1"), rule("a", "2")]));
        assert_eq!(e6.translate("a"), "1");

        let e7 = PhoneticEngine::new(&cfg(
            true,
            vec![rule("ab", "1"), rule("ac", "2"), rule("aa", "3")],
        ));
        assert_eq!(e7.translate("aa ac ab"), "3 2 1");

        let e8 = PhoneticEngine::new(&cfg(
            true,
            vec![rule("([ক-হ])M", "র্$1"), rule("kkhN", "ক্ষ্ণ"), rule("kkh", "ক্ষ")],
        ));
        assert_eq!(e8.translate("কMkkhNkkh"), "র্কক্ষ্ণক্ষ");
    }

    #[test]
    fn session_typing_backspace_ignore_and_sync() {
        let mut config = cfg(
            false,
            vec![
                rule("aa", "আ"),
                rule("a", "া"),
                rule("m", "ম"),
                rule("r", "র"),
                rule("x", "⠀"),
            ],
        );
        config.ignore_chars = vec!["⠀".to_string()];

        let mut session = PhoneticSession::new(&config);
        for k in ["a", "m", "a", "r"] {
            session.key_text(k);
        }
        assert_eq!(session.raw_buffer(), "amar");
        let committed = session.key_text(" ");
        assert_eq!(committed, format!("{} ", session.translate_now("amar")));

        session.key_text("x");
        assert!(!session.text().contains('⠀'));

        session.backspace();
        assert_eq!(session.raw_buffer(), "");

        session.backspace();
        assert_eq!(session.text(), session.translate_now("amar"));

        session.sync_text("abc");
        session.key_text("m");
        assert_eq!(session.text(), "abcম");
    }

    #[test]
    fn builder_tools_behavior() {
        let rules = vec![rule("a", "b"), rule("x", "y"), rule("b", "c")];
        assert_eq!(find_chained(&rules), vec![0]);
        assert_eq!(find_redundant(&rules), Vec::<usize>::new());
        assert_eq!(
            find_redundant(&[rule("a|b", "x"), rule("a", "y"), rule("c", "z")]),
            vec![1]
        );

        let mut sortable = rules.clone();
        sort_chains(&mut sortable);
        let once = sortable.clone();
        assert_eq!(sortable[0].pattern, "a");
        assert_eq!(sortable[1].pattern, "b");
        sort_chains(&mut sortable);
        assert_eq!(sortable, once);

        let mut len_rules = vec![rule("a", "123"), rule("aaa", "1"), rule("aa", "12")];
        sort_by_length(&mut len_rules, LengthColumn::Pattern, true);
        assert_eq!(len_rules[0].pattern, "aaa");
        sort_by_length(&mut len_rules, LengthColumn::Replacement, false);
        assert_eq!(len_rules[0].replacement, "1");

        let mut swapped = vec![rule("ph", "ফ")];
        swap_keys_values(&mut swapped);
        assert_eq!(swapped[0].pattern, "ফ");
        assert_eq!(swapped[0].replacement, "ph");

        let steps = apply_tester(&[rule("a", "b"), rule("z", "q"), rule("b", "c")], "a");
        assert_eq!(steps.len(), 2);
        assert_eq!(steps[0].index, 0);
        assert_eq!(steps[1].index, 2);
        assert_eq!(steps[1].after, "c");

        let dominant_steps =
            apply_tester(&[rule("k", "ক"), rule("kkh", "ক্ষ"), rule("kkhN", "ক্ষ্ণ")], "kkhN");
        assert_eq!(dominant_steps.len(), 1);
        assert_eq!(dominant_steps[0].index, 2);
        assert_eq!(dominant_steps[0].after, "ক্ষ্ণ");
    }

    #[test]
    fn non_joiner_flushes_segments() {
        let mut config = cfg(
            false,
            vec![
                rule("k", "ক"),
                rule("a", "া"),
                rule("m", "ম"),
                rule(r"\.", "।"),
                rule("x", "⠀"),
            ],
        );
        config.non_joiner_chars = vec![".".to_string()];
        config.ignore_chars = vec!["⠀".to_string()];

        let mut session = PhoneticSession::new(&config);
        for key in ["k", "a", ".", "m", "a"] {
            session.key_text(key);
        }
        assert_eq!(session.raw_buffer(), "ma");
        assert_eq!(session.text(), "কা।মা");

        session.key_text("x");
        assert!(!session.text().contains('⠀'));
        session.backspace();
        assert_eq!(session.raw_buffer(), "ma");
        assert_eq!(session.text(), "কা।মা");
        session.backspace();
        assert_eq!(session.raw_buffer(), "m");
        assert_eq!(session.text(), "কা।ম");
    }
}
