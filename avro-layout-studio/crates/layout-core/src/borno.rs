use crate::schema::{KeyMapping, KeySequence, LayoutBehaviors, LayoutDocument, LayoutMeta, TriggerKeys};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct BornoBehaviors {
    pub compound_vowels: Option<bool>,
    pub vowel_compose: Option<bool>,
    pub reph: Option<bool>,
    pub chandrabindu_fix: Option<bool>,
    pub pre_kar_reorder: Option<bool>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct BornoKeyMappingEntry {
    #[serde(default)]
    pub normal: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub shift: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub altgr: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub shift_altgr: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct BornoSequenceItem {
    pub input: String,
    pub output: String,
    #[serde(rename = "isRegex", default)]
    pub is_regex: bool,
    #[serde(rename = "isAuto", default, skip_serializing_if = "Option::is_none")]
    pub is_auto: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct BornoRuleItem {
    pub input: String,
    pub output: String,
    #[serde(rename = "isRegex", default)]
    pub is_regex: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct BornoLayoutFile {
    pub name: Option<String>,
    #[serde(rename = "type")]
    pub layout_type: Option<String>,
    pub version: Option<String>,
    pub link_key: Option<String>,
    pub behaviors: Option<BornoBehaviors>,
    pub rules: Option<Vec<BornoRuleItem>>,
    pub user_mappings: Option<BTreeMap<String, BornoKeyMappingEntry>>,
    pub user_sequences: Option<Vec<BornoSequenceItem>>,
}

pub const BORNO_KEY_DEFS: &[(&str, char, char)] = &[
    ("Backquote", '`', '~'),
    ("Digit1", '1', '!'),
    ("Digit2", '2', '@'),
    ("Digit3", '3', '#'),
    ("Digit4", '4', '$'),
    ("Digit5", '5', '%'),
    ("Digit6", '6', '^'),
    ("Digit7", '7', '&'),
    ("Digit8", '8', '*'),
    ("Digit9", '9', '('),
    ("Digit0", '0', ')'),
    ("Minus", '-', '_'),
    ("Equal", '=', '+'),
    ("KeyQ", 'q', 'Q'),
    ("KeyW", 'w', 'W'),
    ("KeyE", 'e', 'E'),
    ("KeyR", 'r', 'R'),
    ("KeyT", 't', 'T'),
    ("KeyY", 'y', 'Y'),
    ("KeyU", 'u', 'U'),
    ("KeyI", 'i', 'I'),
    ("KeyO", 'o', 'O'),
    ("KeyP", 'p', 'P'),
    ("BracketLeft", '[', '{'),
    ("BracketRight", ']', '}'),
    ("Backslash", '\\', '|'),
    ("KeyA", 'a', 'A'),
    ("KeyS", 's', 'S'),
    ("KeyD", 'd', 'D'),
    ("KeyF", 'f', 'F'),
    ("KeyG", 'g', 'G'),
    ("KeyH", 'h', 'H'),
    ("KeyJ", 'j', 'J'),
    ("KeyK", 'k', 'K'),
    ("KeyL", 'l', 'L'),
    ("Semicolon", ';', ':'),
    ("Quote", '\'', '"'),
    ("KeyZ", 'z', 'Z'),
    ("KeyX", 'x', 'X'),
    ("KeyC", 'c', 'C'),
    ("KeyV", 'v', 'V'),
    ("KeyB", 'b', 'B'),
    ("KeyN", 'n', 'N'),
    ("KeyM", 'm', 'M'),
    ("Comma", ',', '<'),
    ("Period", '.', '>'),
    ("Slash", '/', '?'),
];

pub fn compact_char_to_stroke_token(ch: char) -> String {
    for &(code, norm, shift) in BORNO_KEY_DEFS {
        if norm == ch {
            return code.to_string();
        }
        if shift == ch {
            return format!("Shift+{code}");
        }
    }
    ch.to_string()
}

pub fn stroke_token_to_compact_char(token: &str) -> Option<char> {
    if token.starts_with("Shift+AltGr+") || token.starts_with("AltGr+") {
        return None;
    }
    if let Some(code) = token.strip_prefix("Shift+") {
        return BORNO_KEY_DEFS
            .iter()
            .find(|&&(c, _, _)| c == code)
            .map(|&(_, _, s)| s);
    }
    BORNO_KEY_DEFS
        .iter()
        .find(|&&(c, _, _)| c == token)
        .map(|&(_, n, _)| n)
}

fn borno_char_to_key_code(ch: &str) -> String {
    let trimmed = ch.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if let Some(first) = trimmed.chars().next() {
        if trimmed.chars().count() == 1 {
            for &(code, norm, shift) in BORNO_KEY_DEFS {
                if norm == first || shift == first {
                    return code.to_string();
                }
            }
        }
    }
    trimmed.to_string()
}

fn key_code_to_borno_char(code: &str) -> String {
    if code.is_empty() {
        return String::new();
    }
    BORNO_KEY_DEFS
        .iter()
        .find(|&&(c, _, _)| c == code)
        .map(|&(_, n, _)| n.to_string())
        .unwrap_or_else(|| code.to_string())
}

fn escape_regex_literal(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        if matches!(
            ch,
            '.' | '*' | '+' | '?' | '^' | '$' | '{' | '}' | '(' | ')' | '|' | '[' | ']' | '\\'
        ) {
            out.push('\\');
        }
        out.push(ch);
    }
    out
}

pub fn from_borno_json(json: &str) -> Result<LayoutDocument, serde_json::Error> {
    let raw: BornoLayoutFile = serde_json::from_str(json)?;
    let mut doc = LayoutDocument::blank();

    let name = raw
        .name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Borno Imported Layout")
        .to_string();
    let id = name
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .trim_matches('-')
        .to_string();

    doc.meta = LayoutMeta {
        id: if id.is_empty() {
            "borno-layout".to_string()
        } else {
            id
        },
        name,
        version: raw.version.unwrap_or_else(|| "1.0.0".to_string()),
        developer: "Borno Layout".to_string(),
        comment: "Imported from Borno layout format".to_string(),
    };

    let link_raw = raw.link_key.as_deref().unwrap_or("g");
    let beh = raw.behaviors.unwrap_or_default();
    doc.behaviors = LayoutBehaviors {
        link_key: borno_char_to_key_code(link_raw),
        pre_base_vowel_reordering: beh.pre_kar_reorder.unwrap_or(true),
        compound_vowels: beh.compound_vowels.unwrap_or(true),
        vowel_composition: beh.vowel_compose.unwrap_or(true),
        reph_rule: beh.reph.unwrap_or(true),
        chandrabindu_fix: beh.chandrabindu_fix.unwrap_or(true),
    };

    if let Some(user_mappings) = raw.user_mappings {
        for (borno_key, entry) in user_mappings {
            let code = if borno_key.chars().count() == 1 {
                let ch = borno_key.chars().next().unwrap();
                BORNO_KEY_DEFS
                    .iter()
                    .find(|&&(_, n, _)| n == ch)
                    .map(|&(c, _, _)| c.to_string())
                    .unwrap_or(borno_key)
            } else {
                borno_key
            };

            if !entry.normal.is_empty()
                || !entry.shift.is_empty()
                || !entry.altgr.is_empty()
                || !entry.shift_altgr.is_empty()
            {
                doc.keymap.insert(
                    code,
                    KeyMapping {
                        normal: entry.normal,
                        shift: entry.shift,
                        altgr: entry.altgr.clone(),
                        shift_altgr: entry.shift_altgr.clone(),
                        link_normal: entry.altgr,
                        link_shift: entry.shift_altgr,
                    },
                );
            }
        }
    }

    if let Some(user_sequences) = raw.user_sequences {
        doc.sequences = user_sequences
            .into_iter()
            .filter(|s| !s.input.is_empty() || !s.output.is_empty())
            .map(|s| {
                let comment = s
                    .is_auto
                    .map(|a| format!("Auto ({a})"))
                    .unwrap_or_default();
                if s.is_regex {
                    KeySequence {
                        keys: Vec::new(),
                        pattern: s.input,
                        is_regex: true,
                        output: s.output,
                        comment,
                        enabled: true,
                    }
                } else {
                    KeySequence {
                        keys: s.input.chars().map(compact_char_to_stroke_token).collect(),
                        pattern: String::new(),
                        is_regex: false,
                        output: s.output,
                        comment,
                        enabled: true,
                    }
                }
            })
            .collect();
    }

    doc.trigger_keys = infer_trigger_keys(&doc);
    doc.normalize_unified_layers();
    Ok(doc)
}

fn infer_trigger_keys(doc: &LayoutDocument) -> TriggerKeys {
    let find_stroke = |target: &str, prefer_link: bool| -> String {
        if prefer_link && !doc.behaviors.link_key.is_empty() {
            if let Some(lm) = doc.keymap.get(&doc.behaviors.link_key) {
                if lm.normal == target {
                    return doc.behaviors.link_key.clone();
                }
            }
        }
        for &(code, _, _) in BORNO_KEY_DEFS {
            if let Some(m) = doc.keymap.get(code) {
                if m.normal == target {
                    return code.to_string();
                }
                if m.shift == target {
                    return format!("Shift+{code}");
                }
            }
        }
        String::new()
    };

    TriggerKeys {
        e_kaar: find_stroke("\u{09C7}", false),
        i_kaar: find_stroke("\u{09BF}", false),
        oi_kaar: find_stroke("\u{09C8}", false),
        aa_kaar: find_stroke("\u{09BE}", false),
        au_kaar: {
            let a = find_stroke("\u{09D7}", false);
            if a.is_empty() {
                find_stroke("\u{09CC}", false)
            } else {
                a
            }
        },
        reph: find_stroke("\u{09B0}\u{09CD}", false),
        hasanta: find_stroke("\u{09CD}", true),
    }
}

pub fn to_borno_json(doc: &LayoutDocument) -> Result<String, serde_json::Error> {
    let link_char = key_code_to_borno_char(&doc.behaviors.link_key);
    let mut user_mappings = BTreeMap::new();
    let mut user_sequences = Vec::new();
    let mut rules = Vec::new();

    for &(code, norm_char, _) in BORNO_KEY_DEFS {
        let m = doc.keymap.get(code);
        user_mappings.insert(
            norm_char.to_string(),
            BornoKeyMappingEntry {
                normal: m.map(|x| x.normal.clone()).unwrap_or_default(),
                shift: m.map(|x| x.shift.clone()).unwrap_or_default(),
                altgr: m.map(|x| x.altgr.clone()).unwrap_or_default(),
                shift_altgr: m.map(|x| x.shift_altgr.clone()).unwrap_or_default(),
            },
        );
    }

    for seq in &doc.sequences {
        if !seq.enabled {
            continue;
        }
        if seq.is_regex {
            if seq.pattern.is_empty() || seq.output.is_empty() {
                continue;
            }
            user_sequences.push(BornoSequenceItem {
                input: seq.pattern.clone(),
                output: seq.output.clone(),
                is_regex: true,
                is_auto: None,
            });
        } else if !seq.keys.is_empty() && !seq.output.is_empty() {
            let compact: String = seq
                .keys
                .iter()
                .filter_map(|k| stroke_token_to_compact_char(k))
                .collect();
            if !compact.is_empty() {
                user_sequences.push(BornoSequenceItem {
                    input: compact.clone(),
                    output: seq.output.clone(),
                    is_regex: false,
                    is_auto: None,
                });
                rules.push(BornoRuleItem {
                    input: escape_regex_literal(&compact),
                    output: seq.output.clone(),
                    is_regex: true,
                });
            }
        }
    }

    if !link_char.is_empty() {
        for &(code, norm_char, shift_char) in BORNO_KEY_DEFS {
            if let Some(m) = doc.keymap.get(code) {
                if !m.altgr.is_empty() {
                    rules.push(BornoRuleItem {
                        input: escape_regex_literal(&format!("{link_char}{norm_char}")),
                        output: m.altgr.clone(),
                        is_regex: true,
                    });
                }
                if !m.shift_altgr.is_empty() {
                    rules.push(BornoRuleItem {
                        input: escape_regex_literal(&format!("{link_char}{shift_char}")),
                        output: m.shift_altgr.clone(),
                        is_regex: true,
                    });
                }
            }
        }
    }

    let mut deferred = BTreeSet::new();
    for seq in &doc.sequences {
        if seq.enabled
            && seq.is_regex
            && seq.pattern.chars().any(|c| ('\u{0980}'..='\u{09FF}').contains(&c))
        {
            for ch in seq.pattern.chars() {
                if BORNO_KEY_DEFS.iter().any(|&(_, n, s)| n == ch || s == ch) {
                    deferred.insert(ch);
                }
            }
        }
    }

    for &(code, norm_char, shift_char) in BORNO_KEY_DEFS {
        if let Some(m) = doc.keymap.get(code) {
            if !m.shift.is_empty() && !deferred.contains(&shift_char) {
                rules.push(BornoRuleItem {
                    input: escape_regex_literal(&shift_char.to_string()),
                    output: m.shift.clone(),
                    is_regex: true,
                });
            }
            if !m.normal.is_empty() && !deferred.contains(&norm_char) {
                rules.push(BornoRuleItem {
                    input: escape_regex_literal(&norm_char.to_string()),
                    output: m.normal.clone(),
                    is_regex: true,
                });
            }
        }
    }

    for seq in &doc.sequences {
        if seq.enabled && seq.is_regex && !seq.pattern.is_empty() && !seq.output.is_empty() {
            rules.push(BornoRuleItem {
                input: seq.pattern.clone(),
                output: seq.output.clone(),
                is_regex: true,
            });
        }
    }

    let file = BornoLayoutFile {
        name: Some(if doc.meta.name.is_empty() {
            "Custom Layout".to_string()
        } else {
            doc.meta.name.clone()
        }),
        layout_type: Some("fixed".to_string()),
        version: Some(if doc.meta.version.is_empty() {
            "1.0.0".to_string()
        } else {
            doc.meta.version.clone()
        }),
        link_key: Some(link_char),
        behaviors: Some(BornoBehaviors {
            compound_vowels: Some(doc.behaviors.compound_vowels),
            vowel_compose: Some(doc.behaviors.vowel_composition),
            reph: Some(doc.behaviors.reph_rule),
            chandrabindu_fix: Some(doc.behaviors.chandrabindu_fix),
            pre_kar_reorder: Some(doc.behaviors.pre_base_vowel_reordering),
        }),
        rules: Some(rules),
        user_mappings: Some(user_mappings),
        user_sequences: Some(user_sequences),
    };

    serde_json::to_string_pretty(&file)
}
