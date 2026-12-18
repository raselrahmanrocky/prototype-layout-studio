use crate::schema::{KeyLayer, KeySequence, LayoutDocument};
use regex::Regex;

const HASANTA: char = '\u{09CD}';
const CHANDRABINDU: char = '\u{0981}';
const RA: char = '\u{09B0}';
const AA_KAAR: char = '\u{09BE}';
const E_KAAR: char = '\u{09C7}';
const OI_KAAR: char = '\u{09C8}';
const O_KAAR: char = '\u{09CB}';
const AU_KAAR: char = '\u{09CC}';
const AU_LENGTH_MARK: char = '\u{09D7}';
const I_KAAR: char = '\u{09BF}';

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EngineStepResult {
    pub text: String,
    pub last_output: String,
    pub codepoints: String,
    pub active_layer: KeyLayer,
    pub link_armed: bool,
    pub pending_pre_vowel: Option<char>,
}

#[derive(Debug, Clone)]
struct KeyHistoryEntry {
    stroke_token: String,
    emitted_len_chars: usize,
}

#[derive(Debug, Clone)]
pub struct SimulatorEngine {
    doc: LayoutDocument,
    buffer: String,
    pending_pre_vowel: Option<char>,
    link_armed: bool,
    history: Vec<KeyHistoryEntry>,
}

impl SimulatorEngine {
    pub fn new(doc: LayoutDocument) -> Self {
        Self {
            doc,
            buffer: String::new(),
            pending_pre_vowel: None,
            link_armed: false,
            history: Vec::new(),
        }
    }

    pub fn update_document(&mut self, doc: LayoutDocument) {
        self.doc = doc;
        self.link_armed = false;
    }

    pub fn clear(&mut self) {
        self.buffer.clear();
        self.pending_pre_vowel = None;
        self.link_armed = false;
        self.history.clear();
    }

    pub fn text(&self) -> String {
        match self.pending_pre_vowel {
            Some(pv) => format!("{}{}", self.buffer, pv),
            None => self.buffer.clone(),
        }
    }

    pub fn is_link_armed(&self) -> bool {
        self.link_armed
    }

    pub fn sync_text(&mut self, new_text: &str) {
        self.buffer = new_text.to_string();
        self.pending_pre_vowel = None;
        self.link_armed = false;
        self.history.clear();
    }

    pub fn pending_pre_vowel(&self) -> Option<char> {
        self.pending_pre_vowel
    }

    pub fn process_key(
        &mut self,
        key_code: &str,
        shift: bool,
        altgr: bool,
    ) -> EngineStepResult {
        if key_code == "Backspace" {
            self.handle_backspace();
            return self.build_result("", KeyLayer::Normal);
        }

        if key_code == "Space" {
            self.flush_pending_pre_vowel();
            self.link_armed = false;
            self.buffer.push(' ');
            self.history.push(KeyHistoryEntry {
                stroke_token: "Space".to_string(),
                emitted_len_chars: 1,
            });
            return self.build_result(" ", KeyLayer::Normal);
        }

        if key_code == "Enter" {
            self.flush_pending_pre_vowel();
            self.link_armed = false;
            self.buffer.push('\n');
            self.history.push(KeyHistoryEntry {
                stroke_token: "Enter".to_string(),
                emitted_len_chars: 1,
            });
            return self.build_result("\n", KeyLayer::Normal);
        }

        let is_link_key = !self.doc.behaviors.link_key.is_empty()
            && key_code == self.doc.behaviors.link_key;

        // If user presses Link Key while not already armed (and not holding AltGr),
        // arm the dead-key link state unless Shift+LinkKey has a direct mapping (e.g. '।' on Shift+G).
        if is_link_key && !self.link_armed && !altgr && !shift {
            self.link_armed = true;
            return self.build_result("", KeyLayer::AltGr);
        }

        let (resolved, active_layer) = self.resolve_mapping(key_code, shift, altgr);
        let stroke_token = format_stroke_token(key_code, shift, altgr);

        // If link was armed and the next key is pressed:
        if self.link_armed {
            self.link_armed = false;

            // Pressing link key twice emits the link key's normal character (e.g. Hasanta)
            if is_link_key && !shift {
                let link_char = self
                    .doc
                    .keymap
                    .get(key_code)
                    .map(|m| m.normal.clone())
                    .unwrap_or_default();
                let before_len = self.buffer.chars().count();
                self.emit_mapped_str(&link_char);
                let after_len = self.buffer.chars().count();
                self.history.push(KeyHistoryEntry {
                    stroke_token: key_code.to_string(),
                    emitted_len_chars: after_len.saturating_sub(before_len),
                });
                self.apply_sequences(&stroke_token);
                self.apply_orthographic_rules();
                return self.build_result(&link_char, KeyLayer::Normal);
            }

            // Use unified AltGr/Link+Normal or Shift+AltGr/Link+Shift mapping if present;
            // otherwise fall back to emitting the link key's normal char (e.g. '্') + normal/shift mapping.
            let has_explicit_link = self
                .doc
                .keymap
                .get(key_code)
                .map(|m| {
                    if shift {
                        !m.shift_altgr.is_empty() || !m.link_shift.is_empty()
                    } else {
                        !m.altgr.is_empty() || !m.link_normal.is_empty()
                    }
                })
                .unwrap_or(false);

            if !has_explicit_link {
                let link_normal = self
                    .doc
                    .keymap
                    .get(&self.doc.behaviors.link_key)
                    .map(|m| m.normal.clone())
                    .unwrap_or_default();
                let fallback_layer = if shift { KeyLayer::Shift } else { KeyLayer::Normal };
                let target_ch = self
                    .doc
                    .keymap
                    .get(key_code)
                    .map(|m| m.get(fallback_layer).to_string())
                    .unwrap_or_default();

                let before_len = self.buffer.chars().count();
                self.emit_mapped_str(&link_normal);
                self.history.push(KeyHistoryEntry {
                    stroke_token: self.doc.behaviors.link_key.clone(),
                    emitted_len_chars: self.buffer.chars().count().saturating_sub(before_len),
                });

                let before_target = self.buffer.chars().count();
                self.emit_mapped_str(&target_ch);
                self.history.push(KeyHistoryEntry {
                    stroke_token: stroke_token.clone(),
                    emitted_len_chars: self.buffer.chars().count().saturating_sub(before_target),
                });

                self.apply_sequences(&stroke_token);
                self.apply_orthographic_rules();
                let combined = format!("{link_normal}{target_ch}");
                return self.build_result(&combined, fallback_layer);
            }
        }

        let before_len = self.buffer.chars().count();
        self.emit_mapped_str(&resolved);
        let after_len = self.buffer.chars().count();
        self.history.push(KeyHistoryEntry {
            stroke_token: stroke_token.clone(),
            emitted_len_chars: after_len.saturating_sub(before_len),
        });

        self.apply_sequences(&stroke_token);
        self.apply_orthographic_rules();

        self.build_result(&resolved, active_layer)
    }

    fn resolve_mapping(&self, key_code: &str, shift: bool, altgr: bool) -> (String, KeyLayer) {
        let mapping = self.doc.keymap.get(key_code);

        if self.link_armed {
            if let Some(mapping) = mapping {
                if shift {
                    let val = if !mapping.shift_altgr.is_empty() {
                        &mapping.shift_altgr
                    } else {
                        &mapping.link_shift
                    };
                    if !val.is_empty() {
                        return (val.to_string(), KeyLayer::ShiftAltGr);
                    }
                    return (mapping.shift.clone(), KeyLayer::Shift);
                }
                let val = if !mapping.altgr.is_empty() {
                    &mapping.altgr
                } else {
                    &mapping.link_normal
                };
                if !val.is_empty() {
                    return (val.to_string(), KeyLayer::AltGr);
                }
                return (mapping.normal.clone(), KeyLayer::Normal);
            }
        }

        let layer = if altgr && shift {
            KeyLayer::ShiftAltGr
        } else if altgr {
            KeyLayer::AltGr
        } else if shift {
            KeyLayer::Shift
        } else {
            KeyLayer::Normal
        };

        if let Some(mapping) = mapping {
            let mapped = mapping.get(layer);
            if !mapped.is_empty() {
                return (mapped.to_string(), layer);
            }
        }

        if !altgr {
            let stroke = format_stroke_token(key_code, shift, false);
            let t = &self.doc.trigger_keys;
            let trig_val = if t.e_kaar == stroke {
                "\u{09C7}"
            } else if t.i_kaar == stroke {
                "\u{09BF}"
            } else if t.oi_kaar == stroke {
                "\u{09C8}"
            } else if t.aa_kaar == stroke {
                "\u{09BE}"
            } else if t.au_kaar == stroke {
                "\u{09CC}"
            } else if t.reph == stroke {
                "\u{09B0}\u{09CD}"
            } else if t.hasanta == stroke {
                "\u{09CD}"
            } else {
                ""
            };
            if !trig_val.is_empty() {
                return (trig_val.to_string(), layer);
            }
        }

        (String::new(), layer)
    }

    fn emit_mapped_str(&mut self, s: &str) {
        if s.is_empty() {
            return;
        }

        for ch in s.chars() {
            if self.doc.behaviors.pre_base_vowel_reordering && is_pre_base_vowel(ch) {
                // If there was already an uncommitted pre-base vowel, flush it first
                if let Some(prev) = self.pending_pre_vowel.take() {
                    self.buffer.push(prev);
                }
                self.pending_pre_vowel = Some(ch);
                continue;
            }

            self.buffer.push(ch);

            // If we have a pending pre-base vowel and the user typed a consonant,
            // wait if Hasanta might follow? No — place it immediately after the consonant,
            // and if Hasanta + consonant follows, shift the pre-base vowel across the conjunct!
            if let Some(pv) = self.pending_pre_vowel {
                if is_bengali_consonant(ch) {
                    self.buffer.push(pv);
                    self.pending_pre_vowel = None;
                } else if ch != HASANTA {
                    // Non-consonant, non-hasanta: flush before this char? Keep order natural
                    self.buffer.pop();
                    self.buffer.push(pv);
                    self.buffer.push(ch);
                    self.pending_pre_vowel = None;
                }
            } else if self.doc.behaviors.pre_base_vowel_reordering && is_bengali_consonant(ch) {
                // Check if the buffer ends with `<pre_base_vowel><Consonant><Hasanta><ch>`
                // i.e., a conjunct was just extended, so move `<pre_base_vowel>` to after `<ch>`!
                self.shift_pre_base_vowel_across_conjunct();
            }
        }
    }

    fn shift_pre_base_vowel_across_conjunct(&mut self) {
        let mut chars: Vec<char> = self.buffer.chars().collect();
        let len = chars.len();
        if len >= 4 {
            let c_last = chars[len - 1];
            let hasanta = chars[len - 2];
            let pv = chars[len - 3];
            let c_prev = chars[len - 4];
            if is_bengali_consonant(c_last)
                && hasanta == HASANTA
                && is_pre_base_vowel(pv)
                && is_bengali_consonant(c_prev)
            {
                // Swap [c_prev, pv, hasanta, c_last] -> [c_prev, hasanta, c_last, pv]
                chars[len - 3] = HASANTA;
                chars[len - 2] = c_last;
                chars[len - 1] = pv;
                self.buffer = chars.into_iter().collect();
            }
        }
    }

    fn flush_pending_pre_vowel(&mut self) {
        if let Some(pv) = self.pending_pre_vowel.take() {
            self.buffer.push(pv);
        }
    }

    fn apply_sequences(&mut self, _last_token: &str) {
        // 1. Key-based sequence matching (longest match wins)
        let mut best_match: Option<&KeySequence> = None;
        for seq in &self.doc.sequences {
            if !seq.enabled || seq.is_regex || seq.keys.is_empty() {
                continue;
            }
            if self.history.len() >= seq.keys.len() {
                let slice = &self.history[self.history.len() - seq.keys.len()..];
                let matches = slice
                    .iter()
                    .zip(seq.keys.iter())
                    .all(|(h, k)| h.stroke_token == *k);
                if matches
                    && best_match
                        .map(|b| seq.keys.len() > b.keys.len())
                        .unwrap_or(true)
                {
                    best_match = Some(seq);
                }
            }
        }

        if let Some(seq) = best_match {
            let seq_len = seq.keys.len();
            let chars_to_remove: usize = self.history[self.history.len() - seq_len..]
                .iter()
                .map(|h| h.emitted_len_chars)
                .sum();
            let current_char_len = self.buffer.chars().count();
            let keep_len = current_char_len.saturating_sub(chars_to_remove);
            self.buffer = self.buffer.chars().take(keep_len).collect();
            self.buffer.push_str(&seq.output);

            let out_len = seq.output.chars().count();
            let start = self.history.len() - seq_len;
            self.history.drain(start..);
            self.history.push(KeyHistoryEntry {
                stroke_token: format!("SEQ:{}", seq.keys.join("+")),
                emitted_len_chars: out_len,
            });
        }

        // 2. Regex-based replacement rules
        for seq in &self.doc.sequences {
            if !seq.enabled || !seq.is_regex || seq.pattern.is_empty() {
                continue;
            }
            if let Ok(re) = Regex::new(&seq.pattern) {
                if let Some(mat) = re.find(&self.buffer) {
                    if mat.end() == self.buffer.len() {
                        let prefix = &self.buffer[..mat.start()];
                        self.buffer = format!("{prefix}{}", seq.output);
                    }
                }
            }
        }
    }

    fn apply_orthographic_rules(&mut self) {
        if self.doc.behaviors.compound_vowels {
            if self.buffer.ends_with(&format!("{E_KAAR}{AA_KAAR}")) {
                self.pop_chars(2);
                self.buffer.push(O_KAAR);
            } else if self.buffer.ends_with(&format!("{E_KAAR}{AU_LENGTH_MARK}")) {
                self.pop_chars(2);
                self.buffer.push(AU_KAAR);
            }
        }

        if self.doc.behaviors.vowel_composition
            && self.buffer.ends_with(&format!("\u{0985}{AA_KAAR}"))
        {
            self.pop_chars(2);
            self.buffer.push('\u{0986}'); // আ
        }

        if self.doc.behaviors.reph_rule {
            // Reposition trailing `র্` (`RA + HASANTA`) before preceding consonant cluster
            let mut chars: Vec<char> = self.buffer.chars().collect();
            let len = chars.len();
            if len >= 3 && chars[len - 2] == RA && chars[len - 1] == HASANTA {
                // Find start of preceding consonant cluster
                let mut cluster_start = len - 2;
                if cluster_start > 0 && is_bengali_consonant(chars[cluster_start - 1]) {
                    cluster_start -= 1;
                    while cluster_start >= 2
                        && chars[cluster_start - 1] == HASANTA
                        && is_bengali_consonant(chars[cluster_start - 2])
                    {
                        cluster_start -= 2;
                    }
                    // Insert [RA, HASANTA] at cluster_start and remove from end
                    chars.pop();
                    chars.pop();
                    chars.insert(cluster_start, HASANTA);
                    chars.insert(cluster_start, RA);
                    self.buffer = chars.into_iter().collect();
                }
            }
        }

        if self.doc.behaviors.chandrabindu_fix {
            // Ensure `ঁ` follows vowel signs (`া..ৌ`, `ৗ`, `ং`) rather than sitting before them
            let mut chars: Vec<char> = self.buffer.chars().collect();
            let len = chars.len();
            if len >= 2 && chars[len - 2] == CHANDRABINDU && is_vowel_sign_or_mark(chars[len - 1]) {
                chars.swap(len - 2, len - 1);
                self.buffer = chars.into_iter().collect();
            }
        }
    }

    fn handle_backspace(&mut self) {
        self.link_armed = false;
        if self.pending_pre_vowel.take().is_some() {
            return;
        }
        self.buffer.pop();
        if let Some(last) = self.history.last_mut() {
            if last.emitted_len_chars > 1 {
                last.emitted_len_chars -= 1;
            } else {
                self.history.pop();
            }
        }
    }

    fn pop_chars(&mut self, count: usize) {
        for _ in 0..count {
            self.buffer.pop();
        }
    }

    fn build_result(&self, last_output: &str, active_layer: KeyLayer) -> EngineStepResult {
        let codepoints = last_output
            .chars()
            .map(|c| format!("U+{:04X}", c as u32))
            .collect::<Vec<_>>()
            .join(" ");

        EngineStepResult {
            text: self.text(),
            last_output: last_output.to_string(),
            codepoints,
            active_layer,
            link_armed: self.link_armed,
            pending_pre_vowel: self.pending_pre_vowel,
        }
    }
}

fn format_stroke_token(key_code: &str, shift: bool, altgr: bool) -> String {
    match (shift, altgr) {
        (true, true) => format!("Shift+AltGr+{key_code}"),
        (false, true) => format!("AltGr+{key_code}"),
        (true, false) => format!("Shift+{key_code}"),
        (false, false) => key_code.to_string(),
    }
}

fn is_pre_base_vowel(ch: char) -> bool {
    matches!(ch, I_KAAR | E_KAAR | OI_KAAR)
}

fn is_bengali_consonant(ch: char) -> bool {
    matches!(ch, '\u{0995}'..='\u{09B9}' | '\u{09DC}' | '\u{09DD}' | '\u{09DF}' | '\u{09CE}')
}

fn is_vowel_sign_or_mark(ch: char) -> bool {
    matches!(
        ch,
        '\u{09BE}'..='\u{09CC}' | '\u{09D7}' | '\u{0982}' | '\u{0983}'
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::presets::{list_presets, load_preset};
    use crate::validator::{has_blocking_errors, validate_document, ValidationSeverity};

    #[test]
    fn test_all_presets_roundtrip_and_validate() {
        let presets = list_presets();
        assert_eq!(presets.len(), 6);
        for info in presets {
            let doc = load_preset(info.id).expect("preset should load");
            assert_eq!(doc.schema_version, 1);
            assert!(!has_blocking_errors(&doc), "preset {} had blocking errors", info.id);
            let json = doc.to_json_pretty().expect("serialize");
            let parsed = LayoutDocument::from_json_str(&json).expect("deserialize");
            assert_eq!(doc, parsed);
        }
    }

    #[test]
    fn test_pre_base_vowel_reordering_single_and_conjunct() {
        let jatiya = load_preset("jatiya").unwrap();
        let mut engine = SimulatorEngine::new(jatiya);

        // Type `ি` (KeyD) then `ক` (KeyJ) -> `কি`
        engine.process_key("KeyD", false, false);
        assert_eq!(engine.pending_pre_vowel(), Some('ি'));
        let res = engine.process_key("KeyJ", false, false);
        assert_eq!(res.text, "কি");

        // Now type Hasanta `্` (KeyG twice or link) + `খ` (Shift+KeyJ) -> `ক্খি`
        engine.clear();
        engine.process_key("KeyD", false, false); // ি
        engine.process_key("KeyJ", false, false); // ক -> কি
        engine.process_key("KeyG", false, false); // arm link
        let res = engine.process_key("KeyJ", true, false); // খ -> ক্খি
        assert_eq!(res.text, "ক্খি");
    }

    #[test]
    fn test_compound_vowels() {
        let mut doc = load_preset("jatiya").unwrap();
        doc.behaviors.pre_base_vowel_reordering = false;
        let mut engine = SimulatorEngine::new(doc);

        engine.process_key("KeyJ", false, false); // ক
        engine.process_key("KeyC", false, false); // ে
        let res = engine.process_key("KeyF", false, false); // া -> কো
        assert_eq!(res.text, "কো");
    }

    #[test]
    fn test_reph_rule_repositioning() {
        let jatiya = load_preset("jatiya").unwrap();
        let mut engine = SimulatorEngine::new(jatiya);

        engine.process_key("KeyJ", false, false); // ক
        let res = engine.process_key("KeyA", true, false); // Shift+A = র্
        assert_eq!(res.text, "র্ক");
    }

    #[test]
    fn test_chandrabindu_fix() {
        let jatiya = load_preset("jatiya").unwrap();
        let mut engine = SimulatorEngine::new(jatiya);

        engine.process_key("KeyJ", false, false); // ক
        engine.process_key("KeyZ", false, false); // ঁ
        let res = engine.process_key("KeyF", false, false); // া -> কাঁ
        assert_eq!(res.text, "কাঁ");
    }

    #[test]
    fn test_link_key_and_sequences_and_regex() {
        let borno = load_preset("borno").unwrap();
        let mut engine = SimulatorEngine::new(borno);

        // Link+F -> আ
        engine.process_key("KeyG", false, false);
        assert!(engine.is_link_armed());
        let res = engine.process_key("KeyF", false, false);
        assert_eq!(res.text, "আ");

        // Multi-key sequence: KeyJ + KeyG + Shift+KeyN -> ক্ষ
        engine.clear();
        engine.process_key("KeyJ", false, false);
        engine.process_key("KeyG", false, false);
        let res = engine.process_key("KeyN", true, false);
        assert_eq!(res.text, "ক্ষ");

        // Regex rule: অ + া -> আ
        engine.clear();
        engine.process_key("KeyF", true, false); // অ
        let res = engine.process_key("KeyF", false, false); // া
        assert_eq!(res.text, "আ");
    }

    #[test]
    fn test_validation_checks() {
        let mut doc = LayoutDocument::blank();
        doc.sequences.push(KeySequence {
            keys: vec!["KeyJ".into(), "KeyG".into()],
            output: "x".into(),
            ..Default::default()
        });
        doc.sequences.push(KeySequence {
            keys: vec!["KeyJ".into(), "KeyG".into()],
            output: "y".into(),
            ..Default::default()
        });
        doc.sequences.push(KeySequence {
            is_regex: true,
            pattern: "[unclosed".into(),
            output: "z".into(),
            ..Default::default()
        });

        let issues = validate_document(&doc);
        assert!(issues.iter().any(|i| i.field == "meta.name" && i.severity == ValidationSeverity::Error));
        assert!(issues.iter().any(|i| i.field.contains("pattern") && i.severity == ValidationSeverity::Error));
        assert!(issues.iter().any(|i| i.severity == ValidationSeverity::Warning));
    }
}
