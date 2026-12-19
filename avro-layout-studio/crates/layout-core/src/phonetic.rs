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

fn apply_one(re: &FancyRegex, text: &str, replacement: &str) -> String {
    match re.try_replacen(text, 0, replacement) {
        Ok(out) => out.into_owned(),
        Err(_) => text.replace(re.as_str(), replacement),
    }
}

fn compile_rule(rule: &PhoneticRule, source_index: usize, warnings: &mut Vec<String>) -> CompiledRule {
    match FancyRegex::new(&rule.pattern) {
        Ok(re) => CompiledRule {
            kind: CompiledKind::Regex(re),
            replacement: rule.replacement.clone(),
        },
        Err(err) => {
            warnings.push(format!(
                "Rule #{source_index} pattern {:?} failed to compile ({err}); using literal fallback.",
                rule.pattern
            ));
            CompiledRule {
                kind: CompiledKind::Literal(rule.pattern.clone()),
                replacement: rule.replacement.clone(),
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
        let mut text = input.to_string();
        if !self.config.single_pass || self.single_main.is_none() {
            for rule in &self.normal {
                text = match &rule.kind {
                    CompiledKind::Regex(re) => apply_one(re, &text, &rule.replacement),
                    CompiledKind::Literal(key) => text.replace(key.as_str(), &rule.replacement),
                };
            }
            return text;
        }

        for rule in &self.single_ref {
            text = match &rule.kind {
                CompiledKind::Regex(re) => apply_one(re, &text, &rule.replacement),
                CompiledKind::Literal(key) => text.replace(key.as_str(), &rule.replacement),
            };
        }

        let Some(re) = self.single_main.as_ref() else {
            return text;
        };
        let values = &self.single_values;
        match re.try_replacen(&text, 0, |caps: &fancy_regex::Captures<'_>| {
            for (idx, value) in values.iter().enumerate() {
                if caps.name(&format!("P{idx}")).is_some() {
                    return value.clone();
                }
            }
            caps.get(0)
                .map(|m| m.as_str().to_string())
                .unwrap_or_default()
        }) {
            Ok(out) => out.into_owned(),
            Err(_) => text,
        }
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
                    .then_with(|| b.1.pattern.cmp(&a.1.pattern))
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
                    } else {
                        self.raw_word.push(ch);
                    }
                }
                self.text()
            }
        }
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
        for (j, lower) in rules.iter().enumerate().skip(i + 1) {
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

        // 3. Non-regex pattern fully matched by alternation of earlier enabled rules
        if !is_regex_like(&rule.pattern) && idx > 0 {
            let earlier_alts: Vec<String> = rules[..idx]
                .iter()
                .filter(|r| r.enabled && !r.pattern.is_empty())
                .map(|r| {
                    if is_regex_like(&r.pattern) {
                        format!("(?:{})", r.pattern)
                    } else {
                        regex::escape(&r.pattern)
                    }
                })
                .collect();
            if !earlier_alts.is_empty() {
                let full_pattern = format!(r"\A(?:{})\z", earlier_alts.join("|"));
                if let Ok(re) = FancyRegex::new(&full_pattern) {
                    if re.is_match(&rule.pattern).unwrap_or(false) {
                        redundant.insert(idx);
                    }
                }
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
    for (idx, rule) in rules.iter().enumerate() {
        if !rule.enabled || rule.pattern.is_empty() {
            continue;
        }
        let next = match FancyRegex::new(&rule.pattern) {
            Ok(re) => apply_one(&re, &current, &rule.replacement),
            Err(_) => current.replace(&rule.pattern, &rule.replacement),
        };
        if next != current {
            steps.push(TesterStep {
                index: idx,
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
            (vec![rule("a", "Y"), rule("aa", "X")], "aaa", "YYY"),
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
    }
}
