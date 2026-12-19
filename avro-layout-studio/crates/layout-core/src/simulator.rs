use crate::borno::{compact_char_to_stroke_token, stroke_token_to_compact_char};
use crate::schema::{KeyLayer, KeySequence, LayoutDocument};
use regex::Regex;
use std::collections::{BTreeMap, BTreeSet};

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
struct WordStroke {
    stroke_token: String,
    compact_key: Option<char>,
    direct_value: Option<String>,
}

#[derive(Debug, Clone)]
pub struct SimulatorEngine {
    doc: LayoutDocument,
    buffer: String,
    pending_pre_vowel: Option<char>,
    link_armed: bool,
    history: Vec<KeyHistoryEntry>,
    word_base_buffer: String,
    word_carry_prefix: String,
    word_strokes: Vec<WordStroke>,
}

impl SimulatorEngine {
    pub fn new(doc: LayoutDocument) -> Self {
        Self {
            doc,
            buffer: String::new(),
            pending_pre_vowel: None,
            link_armed: false,
            history: Vec::new(),
            word_base_buffer: String::new(),
            word_carry_prefix: String::new(),
            word_strokes: Vec::new(),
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
        self.word_base_buffer.clear();
        self.word_carry_prefix.clear();
        self.word_strokes.clear();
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
        let (base, carry) = split_word_context(&self.buffer);
        self.word_base_buffer = base;
        self.word_carry_prefix = carry;
        self.word_strokes.clear();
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
            self.word_base_buffer = self.buffer.clone();
            self.word_carry_prefix.clear();
            self.word_strokes.clear();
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
            self.word_base_buffer = self.buffer.clone();
            self.word_carry_prefix.clear();
            self.word_strokes.clear();
            return self.build_result("\n", KeyLayer::Normal);
        }

        if self.has_hybrid_borno_regexes() {
            return self.process_key_borno_hybrid(key_code, shift, altgr);
        }

        let is_link_key = !self.doc.behaviors.link_key.is_empty()
            && key_code == self.doc.behaviors.link_key;

        if is_link_key && !self.link_armed && !altgr && !shift {
            self.link_armed = true;
            return self.build_result("", KeyLayer::AltGr);
        }

        let (resolved, active_layer) = self.resolve_mapping(key_code, shift, altgr);
        let stroke_token = format_stroke_token(key_code, shift, altgr);

        if self.link_armed {
            self.link_armed = false;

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
                self.sync_word_tail_from_buffer();
                return self.build_result(&link_char, KeyLayer::Normal);
            }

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
                self.sync_word_tail_from_buffer();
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
        self.sync_word_tail_from_buffer();

        self.build_result(&resolved, active_layer)
    }

    fn has_hybrid_borno_regexes(&self) -> bool {
        self.doc.sequences.iter().any(|seq| {
            seq.enabled
                && seq.is_regex
                && !seq.pattern.is_empty()
                && !extract_regex_key_chars(&seq.pattern).is_empty()
        })
    }

    fn process_key_borno_hybrid(
        &mut self,
        key_code: &str,
        shift: bool,
        altgr: bool,
    ) -> EngineStepResult {
        let is_link_key = !self.doc.behaviors.link_key.is_empty()
            && key_code == self.doc.behaviors.link_key;

        if is_link_key && !self.link_armed && !altgr && !shift {
            self.link_armed = true;
            return self.build_result("", KeyLayer::AltGr);
        }

        let stroke_token = format_stroke_token(key_code, shift, altgr);
        let active_layer: KeyLayer;
        let last_out: String;

        if self.link_armed {
            self.link_armed = false;
            if is_link_key && !shift {
                let compact = stroke_token_to_compact_char(key_code);
                self.word_strokes.push(WordStroke {
                    stroke_token: key_code.to_string(),
                    compact_key: compact,
                    direct_value: None,
                });
                self.word_strokes.push(WordStroke {
                    stroke_token: key_code.to_string(),
                    compact_key: compact,
                    direct_value: None,
                });
                active_layer = KeyLayer::Normal;
                last_out = self
                    .doc
                    .keymap
                    .get(key_code)
                    .map(|m| m.normal.clone())
                    .unwrap_or_default();
            } else {
                let link_val = self
                    .doc
                    .keymap
                    .get(key_code)
                    .map(|m| {
                        if shift {
                            if !m.shift_altgr.is_empty() {
                                m.shift_altgr.clone()
                            } else {
                                m.link_shift.clone()
                            }
                        } else if !m.altgr.is_empty() {
                            m.altgr.clone()
                        } else {
                            m.link_normal.clone()
                        }
                    })
                    .unwrap_or_default();

                if !link_val.is_empty() {
                    self.word_strokes.push(WordStroke {
                        stroke_token: format_stroke_token(key_code, shift, true),
                        compact_key: None,
                        direct_value: Some(link_val.clone()),
                    });
                    active_layer = if shift {
                        KeyLayer::ShiftAltGr
                    } else {
                        KeyLayer::AltGr
                    };
                    last_out = link_val;
                } else {
                    let link_code = self.doc.behaviors.link_key.clone();
                    self.word_strokes.push(WordStroke {
                        stroke_token: link_code.clone(),
                        compact_key: stroke_token_to_compact_char(&link_code),
                        direct_value: None,
                    });
                    let base_tok = format_stroke_token(key_code, shift, false);
                    let base_compact = stroke_token_to_compact_char(&base_tok);
                    self.word_strokes.push(WordStroke {
                        stroke_token: base_tok,
                        compact_key: base_compact,
                        direct_value: None,
                    });
                    active_layer = if shift { KeyLayer::Shift } else { KeyLayer::Normal };
                    let link_norm = self
                        .doc
                        .keymap
                        .get(&link_code)
                        .map(|m| m.normal.clone())
                        .unwrap_or_default();
                    let (target_val, _) = self.resolve_mapping(key_code, shift, false);
                    last_out = format!("{link_norm}{target_val}");
                }
            }
        } else if altgr {
            let (val, layer) = self.resolve_mapping(key_code, shift, true);
            self.word_strokes.push(WordStroke {
                stroke_token,
                compact_key: None,
                direct_value: Some(val.clone()),
            });
            active_layer = layer;
            last_out = val;
        } else {
            active_layer = if shift { KeyLayer::Shift } else { KeyLayer::Normal };
            let compact = stroke_token_to_compact_char(&stroke_token);
            self.word_strokes.push(WordStroke {
                stroke_token,
                compact_key: compact,
                direct_value: None,
            });
            let (val, _) = self.resolve_mapping(key_code, shift, false);
            last_out = val;
        }

        let evaluated = self.evaluate_borno_word();
        self.pending_pre_vowel = None;
        self.buffer = format!("{}{}", self.word_base_buffer, evaluated);
        let fallback_last = evaluated
            .chars()
            .last()
            .map(|c| c.to_string())
            .unwrap_or_default();
        let report_out = if last_out.is_empty() {
            fallback_last
        } else {
            last_out
        };
        self.build_result(&report_out, active_layer)
    }

    fn evaluate_borno_word(&self) -> String {
        let mut mixed_deferred = BTreeSet::new();
        let mut pure_ascii_regexes: Vec<&KeySequence> = Vec::new();
        let mut mixed_or_bangla_regexes: Vec<&KeySequence> = Vec::new();
        let mut pure_bangla_regexes: Vec<&KeySequence> = Vec::new();

        for seq in &self.doc.sequences {
            if !seq.enabled || !seq.is_regex || seq.pattern.is_empty() {
                continue;
            }
            let has_bengali = seq.pattern.chars().any(is_bengali_unicode);
            let ascii_chars = extract_regex_key_chars(&seq.pattern);
            if !has_bengali && !ascii_chars.is_empty() {
                pure_ascii_regexes.push(seq);
            } else {
                mixed_or_bangla_regexes.push(seq);
                if has_bengali && !ascii_chars.is_empty() {
                    mixed_deferred.extend(ascii_chars);
                } else if has_bengali && ascii_chars.is_empty() {
                    pure_bangla_regexes.push(seq);
                }
            }
        }

        #[derive(Clone)]
        struct EvalSeg {
            raw_char: Option<char>,
            text: String,
            stroke: Option<(String, bool)>,
        }

        let mut segments: Vec<EvalSeg> = Vec::new();
        let strokes = &self.word_strokes;
        let mut i = 0;

        while i < strokes.len() {
            let mut best_seq: Option<&KeySequence> = None;
            for seq in &self.doc.sequences {
                if !seq.enabled || seq.is_regex || seq.keys.is_empty() {
                    continue;
                }
                if i + seq.keys.len() <= strokes.len() {
                    let matches = seq
                        .keys
                        .iter()
                        .enumerate()
                        .all(|(off, k)| strokes[i + off].stroke_token == *k);
                    if matches
                        && best_seq
                            .map(|b| seq.keys.len() > b.keys.len())
                            .unwrap_or(true)
                    {
                        best_seq = Some(seq);
                    }
                }
            }

            if let Some(seq) = best_seq {
                segments.push(EvalSeg {
                    raw_char: None,
                    text: seq.output.clone(),
                    stroke: None,
                });
                i += seq.keys.len();
                continue;
            }

            let st = &strokes[i];
            if let Some(direct) = &st.direct_value {
                segments.push(EvalSeg {
                    raw_char: None,
                    text: direct.clone(),
                    stroke: None,
                });
                i += 1;
                continue;
            }

            let (code, shift) = split_stroke_token(&st.stroke_token);
            segments.push(EvalSeg {
                raw_char: st.compact_key,
                text: String::new(),
                stroke: Some((code, shift)),
            });
            i += 1;
        }

        if !pure_ascii_regexes.is_empty() {
            let mut new_segs: Vec<EvalSeg> = Vec::new();
            let mut pos = 0;
            while pos < segments.len() {
                if segments[pos].raw_char.is_none() {
                    new_segs.push(segments[pos].clone());
                    pos += 1;
                    continue;
                }
                let mut run_end = pos;
                let mut run_str = String::new();
                while run_end < segments.len() {
                    if let Some(ch) = segments[run_end].raw_char {
                        run_str.push(ch);
                        run_end += 1;
                    } else {
                        break;
                    }
                }
                let mut replaced = run_str.clone();
                for seq in &pure_ascii_regexes {
                    replaced = apply_regex_rule(&replaced, &seq.pattern, &seq.output, true);
                }
                if replaced == run_str {
                    for seg in &segments[pos..run_end] {
                        new_segs.push(seg.clone());
                    }
                } else {
                    for ch in replaced.chars() {
                        if mixed_deferred.contains(&ch) {
                            let tok = compact_char_to_stroke_token(ch);
                            let (c, sh) = split_stroke_token(&tok);
                            new_segs.push(EvalSeg {
                                raw_char: Some(ch),
                                text: String::new(),
                                stroke: Some((c, sh)),
                            });
                        } else {
                            let tok = compact_char_to_stroke_token(ch);
                            let (c, sh) = split_stroke_token(&tok);
                            let (mapped, _) = self.resolve_mapping(&c, sh, false);
                            let out = if !mapped.is_empty() {
                                mapped
                            } else {
                                ch.to_string()
                            };
                            new_segs.push(EvalSeg {
                                raw_char: None,
                                text: out,
                                stroke: None,
                            });
                        }
                    }
                }
                pos = run_end;
            }
            segments = new_segs;
        }

        let mut deferred_map: BTreeMap<char, String> = BTreeMap::new();
        let mut assembled = self.word_carry_prefix.clone();

        for seg in &segments {
            if let Some((code, shift)) = &seg.stroke {
                if let Some(ch) = seg.raw_char {
                    if mixed_deferred.contains(&ch) {
                        deferred_map.entry(ch).or_insert_with(|| {
                            self.resolve_mapping(code, *shift, false).0
                        });
                        assembled.push(ch);
                        continue;
                    }
                }
                let (mapped, _) = self.resolve_mapping(code, *shift, false);
                assembled.push_str(&mapped);
            } else {
                assembled.push_str(&seg.text);
            }
        }

        for seq in &mixed_or_bangla_regexes {
            assembled = apply_regex_rule(&assembled, &seq.pattern, &seq.output, true);
        }

        for (raw_ch, mapped) in &deferred_map {
            if assembled.contains(*raw_ch) {
                assembled = assembled.replace(*raw_ch, mapped);
            }
        }

        for seq in &pure_bangla_regexes {
            assembled = apply_regex_rule(&assembled, &seq.pattern, &seq.output, true);
        }

        if self.doc.behaviors.pre_base_vowel_reordering {
            if let Ok(re) = Regex::new(
                r"([\u{09BF}\u{09C7}\u{09C8}])([\u{0995}-\u{09B9}\u{09DC}\u{09DD}\u{09DF}\u{09CE}](?:\u{09CD}[\u{0995}-\u{09B9}\u{09DC}\u{09DD}\u{09DF}\u{09CE}])*)",
            ) {
                assembled = re.replace_all(&assembled, "${2}${1}").into_owned();
            }
        }

        let mut temp = Self {
            doc: self.doc.clone(),
            buffer: assembled,
            pending_pre_vowel: None,
            link_armed: false,
            history: Vec::new(),
            word_base_buffer: String::new(),
            word_carry_prefix: String::new(),
            word_strokes: Vec::new(),
        };
        temp.apply_orthographic_rules();
        temp.buffer
    }

    fn sync_word_tail_from_buffer(&mut self) {
        let (base, carry) = split_word_context(&self.buffer);
        self.word_base_buffer = base;
        self.word_carry_prefix = carry;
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
                if let Some(prev) = self.pending_pre_vowel.take() {
                    self.buffer.push(prev);
                }
                self.pending_pre_vowel = Some(ch);
                continue;
            }

            self.buffer.push(ch);

            if let Some(pv) = self.pending_pre_vowel {
                if is_bengali_consonant(ch) {
                    self.buffer.push(pv);
                    self.pending_pre_vowel = None;
                } else if ch != HASANTA {
                    self.buffer.pop();
                    self.buffer.push(pv);
                    self.buffer.push(ch);
                    self.pending_pre_vowel = None;
                }
            } else if self.doc.behaviors.pre_base_vowel_reordering && is_bengali_consonant(ch) {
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

        for seq in &self.doc.sequences {
            if !seq.enabled || !seq.is_regex || seq.pattern.is_empty() {
                continue;
            }
            self.buffer = apply_regex_rule(&self.buffer, &seq.pattern, &seq.output, false);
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
            self.buffer.push('\u{0986}');
        }

        if self.doc.behaviors.reph_rule {
            let mut chars: Vec<char> = self.buffer.chars().collect();
            let len = chars.len();
            if len >= 3 && chars[len - 2] == RA && chars[len - 1] == HASANTA {
                let mut cluster_start = len - 2;
                if cluster_start > 0 && is_bengali_consonant(chars[cluster_start - 1]) {
                    cluster_start -= 1;
                    while cluster_start >= 2
                        && chars[cluster_start - 1] == HASANTA
                        && is_bengali_consonant(chars[cluster_start - 2])
                    {
                        cluster_start -= 2;
                    }
                    chars.pop();
                    chars.pop();
                    chars.insert(cluster_start, HASANTA);
                    chars.insert(cluster_start, RA);
                    self.buffer = chars.into_iter().collect();
                }
            }
        }

        if self.doc.behaviors.chandrabindu_fix {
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
        let (base, carry) = split_word_context(&self.buffer);
        self.word_base_buffer = base;
        self.word_carry_prefix = carry;
        self.word_strokes.clear();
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

fn split_stroke_token(token: &str) -> (String, bool) {
    if let Some(rest) = token.strip_prefix("Shift+") {
        (rest.to_string(), true)
    } else {
        (token.to_string(), false)
    }
}

fn split_word_context(prefix: &str) -> (String, String) {
    let chars: Vec<char> = prefix.chars().collect();
    let mut cut = chars.len();
    while cut > 0 && !chars[cut - 1].is_whitespace() {
        cut -= 1;
    }
    (
        chars[..cut].iter().collect(),
        chars[cut..].iter().collect(),
    )
}

fn is_bengali_unicode(ch: char) -> bool {
    ('\u{0980}'..='\u{09FF}').contains(&ch)
}

fn extract_regex_key_chars(pattern: &str) -> BTreeSet<char> {
    let mut out = BTreeSet::new();
    let chars: Vec<char> = pattern.chars().collect();
    let mut i = 0;
    let mut in_quantifier = false;
    while i < chars.len() {
        let ch = chars[i];
        if ch == '\\' && i + 1 < chars.len() {
            let next = chars[i + 1];
            i += 2;
            if next == 'u' {
                i = (i + 4).min(chars.len());
                continue;
            }
            if next == 'x' {
                i = (i + 2).min(chars.len());
                continue;
            }
            if !matches!(
                next,
                'd' | 'D' | 'w' | 'W' | 's' | 'S' | 'b' | 'B' | 'n' | 'r' | 't' | 'f' | 'v' | '0' | 'p' | 'P'
            ) && (compact_char_to_stroke_token(next) != next.to_string()
                || next.is_ascii_alphanumeric())
            {
                out.insert(next);
            }
            continue;
        }
        if ch == '$' && i + 1 < chars.len() && chars[i + 1].is_ascii_digit() {
            i += 2;
            continue;
        }
        if ch == '{' {
            in_quantifier = true;
            i += 1;
            continue;
        }
        if ch == '}' {
            in_quantifier = false;
            i += 1;
            continue;
        }
        if !in_quantifier
            && !matches!(
                ch,
                '(' | ')' | '[' | ']' | '.' | '*' | '+' | '?' | '^' | '$' | '|' | '{' | '}' | '-' | ':' | '=' | '<' | '>' | '!'
            )
            && ch.is_ascii()
        {
            out.insert(ch);
        }
        i += 1;
    }
    out
}

fn to_rust_regex_replacement(pattern: &str, output: &str) -> String {
    let has_group = pattern.contains('(');
    let chars: Vec<char> = output.chars().collect();
    let mut out = String::with_capacity(output.len());
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '$' && i + 1 < chars.len() && chars[i + 1].is_ascii_digit() {
            if has_group {
                out.push_str("${");
                out.push(chars[i + 1]);
                out.push('}');
            }
            i += 2;
            continue;
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

fn apply_regex_rule(input: &str, pattern: &str, output: &str, global_mode: bool) -> String {
    let compiled_pat = if global_mode || pattern.ends_with('$') {
        pattern.to_string()
    } else {
        format!("{pattern}$")
    };
    let Ok(re) = Regex::new(&compiled_pat) else {
        return input.to_string();
    };
    let rep = to_rust_regex_replacement(pattern, output);
    if global_mode {
        re.replace_all(input, rep.as_str()).into_owned()
    } else {
        re.replace(input, rep.as_str()).into_owned()
    }
}

fn is_pre_base_vowel(ch: char) -> bool {
    matches!(ch, I_KAAR | E_KAAR | OI_KAAR)
}

fn is_bengali_consonant(ch: char) -> bool {
    matches!(
        ch,
        '\u{0995}'..='\u{09B9}' | '\u{09DC}' | '\u{09DD}' | '\u{09DF}' | '\u{09CE}'
    )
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
        use crate::schema::LayoutEngineKind;

        let presets = list_presets();
        assert!(presets.len() >= 9);
        for builtin in [
            "jatiya",
            "probhat",
            "unibijoy",
            "avro-easy",
            "borno",
            "munir-optima",
            "avro-phonetic-kontho",
            "avro-phonetic-demo",
            "avro-phonetic-official",
        ] {
            assert!(
                presets.iter().any(|preset| preset.id == builtin),
                "missing bundled preset {builtin}"
            );
        }
        for info in presets {
            let doc = load_preset(&info.id).expect("preset should load");
            let expected_schema = match info.engine {
                LayoutEngineKind::Fixed => 1,
                LayoutEngineKind::Phonetic => 2,
            };
            assert_eq!(doc.schema_version, expected_schema);
            assert!(
                !has_blocking_errors(&doc),
                "preset {} had blocking errors",
                info.id
            );
            let json = doc.to_json_pretty().expect("serialize");
            let parsed = LayoutDocument::from_json_str(&json).expect("deserialize");
            assert_eq!(doc, parsed);
        }
    }

    #[test]
    fn test_pre_base_vowel_reordering_single_and_conjunct() {
        let jatiya = load_preset("jatiya").unwrap();
        let mut engine = SimulatorEngine::new(jatiya);

        engine.process_key("KeyD", false, false);
        assert_eq!(engine.pending_pre_vowel(), Some('ি'));
        let res = engine.process_key("KeyJ", false, false);
        assert_eq!(res.text, "কি");

        engine.clear();
        engine.process_key("KeyD", false, false);
        engine.process_key("KeyJ", false, false);
        engine.process_key("KeyG", false, false);
        let res = engine.process_key("KeyJ", true, false);
        assert_eq!(res.text, "ক্খি");
    }

    #[test]
    fn test_compound_vowels() {
        let mut doc = load_preset("jatiya").unwrap();
        doc.behaviors.pre_base_vowel_reordering = false;
        let mut engine = SimulatorEngine::new(doc);

        engine.process_key("KeyJ", false, false);
        engine.process_key("KeyC", false, false);
        let res = engine.process_key("KeyF", false, false);
        assert_eq!(res.text, "কো");
    }

    #[test]
    fn test_reph_rule_repositioning() {
        let jatiya = load_preset("jatiya").unwrap();
        let mut engine = SimulatorEngine::new(jatiya);

        engine.process_key("KeyJ", false, false);
        let res = engine.process_key("KeyA", true, false);
        assert_eq!(res.text, "র্ক");
    }

    #[test]
    fn test_chandrabindu_fix() {
        let jatiya = load_preset("jatiya").unwrap();
        let mut engine = SimulatorEngine::new(jatiya);

        engine.process_key("KeyJ", false, false);
        engine.process_key("KeyZ", false, false);
        let res = engine.process_key("KeyF", false, false);
        assert_eq!(res.text, "কাঁ");
    }

    #[test]
    fn test_link_key_and_sequences_and_regex() {
        let borno = load_preset("borno").unwrap();
        let mut engine = SimulatorEngine::new(borno);

        engine.process_key("KeyG", false, false);
        assert!(engine.is_link_armed());
        let res = engine.process_key("KeyF", false, false);
        assert_eq!(res.text, "আ");

        engine.clear();
        engine.process_key("KeyJ", false, false);
        engine.process_key("KeyG", false, false);
        let res = engine.process_key("KeyN", true, false);
        assert_eq!(res.text, "ক্ষ");

        engine.clear();
        engine.process_key("KeyF", true, false);
        let res = engine.process_key("KeyF", false, false);
        assert_eq!(res.text, "আ");
    }

    #[test]
    fn test_borno_hybrid_regex_rules() {
        let mut doc = load_preset("borno").unwrap();
        doc.sequences.push(KeySequence {
            keys: Vec::new(),
            pattern: "([dcC][ক-হড়ঢ়য়]্[ক-হড়ঢ়য়])A".to_string(),
            is_regex: true,
            output: "র্$1".to_string(),
            comment: String::new(),
            enabled: true,
        });
        doc.sequences.push(KeySequence {
            keys: Vec::new(),
            pattern: "c([ক-হড়ঢ়য়])f".to_string(),
            is_regex: true,
            output: "$1ো".to_string(),
            comment: String::new(),
            enabled: true,
        });
        doc.sequences.push(KeySequence {
            keys: Vec::new(),
            pattern: "c([ক-হড়ঢ়য়]্[ক-হড়ঢ়য়])".to_string(),
            is_regex: true,
            output: "$1ে".to_string(),
            comment: String::new(),
            enabled: true,
        });

        let mut engine = SimulatorEngine::new(doc);

        // c + ক + f -> কো
        engine.process_key("KeyC", false, false);
        engine.process_key("KeyJ", false, false);
        let res = engine.process_key("KeyF", false, false);
        assert_eq!(res.text, "কো");

        // c + ক + ্ + খ + A -> র্ক্খে
        engine.clear();
        engine.process_key("KeyC", false, false);
        engine.process_key("KeyJ", false, false);
        engine.process_key("KeyG", false, false);
        engine.process_key("KeyJ", true, false);
        let res = engine.process_key("KeyA", true, false);
        assert_eq!(res.text, "র্ক্খে");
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
        assert!(issues
            .iter()
            .any(|i| i.field == "meta.name" && i.severity == ValidationSeverity::Error));
        assert!(issues
            .iter()
            .any(|i| i.field.contains("pattern") && i.severity == ValidationSeverity::Error));
        assert!(issues
            .iter()
            .any(|i| i.severity == ValidationSeverity::Warning));
    }
}
