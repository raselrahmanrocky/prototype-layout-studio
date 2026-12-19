use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum KeyLayer {
    Normal,
    Shift,
    AltGr,
    ShiftAltGr,
    LinkNormal,
    LinkShift,
}

impl KeyLayer {
    pub const ALL: [KeyLayer; 4] = [
        KeyLayer::Normal,
        KeyLayer::Shift,
        KeyLayer::AltGr,
        KeyLayer::ShiftAltGr,
    ];

    pub fn label(self) -> &'static str {
        match self {
            KeyLayer::Normal => "Normal",
            KeyLayer::Shift => "Shift",
            KeyLayer::AltGr | KeyLayer::LinkNormal => "AltGr / Link",
            KeyLayer::ShiftAltGr | KeyLayer::LinkShift => "Shift+AltGr / Link",
        }
    }

    pub fn next(self) -> Self {
        match self {
            KeyLayer::Normal => KeyLayer::Shift,
            KeyLayer::Shift => KeyLayer::AltGr,
            KeyLayer::AltGr | KeyLayer::LinkNormal => KeyLayer::ShiftAltGr,
            KeyLayer::ShiftAltGr | KeyLayer::LinkShift => KeyLayer::Normal,
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct KeyMapping {
    pub normal: String,
    pub shift: String,
    pub altgr: String,
    pub shift_altgr: String,
    pub link_normal: String,
    pub link_shift: String,
}

impl KeyMapping {
    pub fn get(&self, layer: KeyLayer) -> &str {
        match layer {
            KeyLayer::Normal => &self.normal,
            KeyLayer::Shift => &self.shift,
            KeyLayer::AltGr => &self.altgr,
            KeyLayer::ShiftAltGr => &self.shift_altgr,
            KeyLayer::LinkNormal => &self.link_normal,
            KeyLayer::LinkShift => &self.link_shift,
        }
    }

    pub fn set(&mut self, layer: KeyLayer, value: String) {
        match layer {
            KeyLayer::Normal => self.normal = value,
            KeyLayer::Shift => self.shift = value,
            KeyLayer::AltGr => self.altgr = value,
            KeyLayer::ShiftAltGr => self.shift_altgr = value,
            KeyLayer::LinkNormal => self.link_normal = value,
            KeyLayer::LinkShift => self.link_shift = value,
        }
    }

    pub fn is_empty(&self) -> bool {
        self.normal.is_empty()
            && self.shift.is_empty()
            && self.altgr.is_empty()
            && self.shift_altgr.is_empty()
            && self.link_normal.is_empty()
            && self.link_shift.is_empty()
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct LayoutMeta {
    pub id: String,
    pub name: String,
    pub version: String,
    pub developer: String,
    pub comment: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct LayoutBehaviors {
    pub link_key: String,
    pub pre_base_vowel_reordering: bool,
    pub compound_vowels: bool,
    pub vowel_composition: bool,
    pub reph_rule: bool,
    pub chandrabindu_fix: bool,
}

impl Default for LayoutBehaviors {
    fn default() -> Self {
        Self {
            link_key: "KeyG".to_string(),
            pre_base_vowel_reordering: true,
            compound_vowels: true,
            vowel_composition: true,
            reph_rule: true,
            chandrabindu_fix: true,
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct TriggerKeys {
    pub e_kaar: String,
    pub i_kaar: String,
    pub oi_kaar: String,
    pub aa_kaar: String,
    pub au_kaar: String,
    pub reph: String,
    pub hasanta: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct KeySequence {
    pub keys: Vec<String>,
    pub pattern: String,
    pub is_regex: bool,
    pub output: String,
    pub comment: String,
    pub enabled: bool,
}

impl Default for KeySequence {
    fn default() -> Self {
        Self {
            keys: Vec::new(),
            pattern: String::new(),
            is_regex: false,
            output: String::new(),
            comment: String::new(),
            enabled: true,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum LayoutEngineKind {
    #[default]
    Fixed,
    Phonetic,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct PhoneticRule {
    pub pattern: String,
    pub replacement: String,
    pub comment: String,
    pub enabled: bool,
}

impl Default for PhoneticRule {
    fn default() -> Self {
        Self {
            pattern: String::new(),
            replacement: String::new(),
            comment: String::new(),
            enabled: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct PhoneticConfig {
    pub single_pass: bool,
    pub macro_translate: bool,
    pub ignore_chars: Vec<String>,
    pub non_joiner_chars: Vec<String>,
    pub blocked_keys: Vec<String>,
    pub dictionary_id: String,
    pub reverse_map_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub compat: Option<String>,
    pub rules: Vec<PhoneticRule>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct LayoutDocument {
    pub schema_version: u32,
    #[serde(default)]
    pub engine: LayoutEngineKind,
    pub meta: LayoutMeta,
    pub behaviors: LayoutBehaviors,
    pub trigger_keys: TriggerKeys,
    pub keymap: BTreeMap<String, KeyMapping>,
    pub sequences: Vec<KeySequence>,
    #[serde(default)]
    pub phonetic: PhoneticConfig,
}

impl Default for LayoutDocument {
    fn default() -> Self {
        Self {
            schema_version: 2,
            engine: LayoutEngineKind::Fixed,
            meta: LayoutMeta {
                id: "untitled-layout".to_string(),
                name: "Untitled Layout".to_string(),
                version: "1.0.0".to_string(),
                developer: String::new(),
                comment: String::new(),
            },
            behaviors: LayoutBehaviors::default(),
            trigger_keys: TriggerKeys::default(),
            keymap: BTreeMap::new(),
            sequences: Vec::new(),
            phonetic: PhoneticConfig::default(),
        }
    }
}

impl LayoutDocument {
    pub fn blank() -> Self {
        Self {
            schema_version: 2,
            engine: LayoutEngineKind::Fixed,
            meta: LayoutMeta {
                id: "new-custom-layout".to_string(),
                name: String::new(),
                version: "1.0.0".to_string(),
                developer: String::new(),
                comment: String::new(),
            },
            behaviors: LayoutBehaviors::default(),
            trigger_keys: TriggerKeys::default(),
            keymap: BTreeMap::new(),
            sequences: Vec::new(),
            phonetic: PhoneticConfig::default(),
        }
    }

    pub fn normalize_unified_layers(&mut self) {
        for mapping in self.keymap.values_mut() {
            if mapping.altgr.is_empty() && !mapping.link_normal.is_empty() {
                mapping.altgr = mapping.link_normal.clone();
            }
            if mapping.shift_altgr.is_empty() && !mapping.link_shift.is_empty() {
                mapping.shift_altgr = mapping.link_shift.clone();
            }
            mapping.link_normal = mapping.altgr.clone();
            mapping.link_shift = mapping.shift_altgr.clone();
        }
    }

    pub fn from_json_str(json: &str) -> Result<Self, serde_json::Error> {
        let mut doc: Self = serde_json::from_str(json)?;
        if doc.schema_version < 2 {
            doc.engine = LayoutEngineKind::Fixed;
            doc.phonetic = PhoneticConfig::default();
        }
        if doc.engine == LayoutEngineKind::Fixed {
            doc.normalize_unified_layers();
        }
        Ok(doc)
    }

    pub fn to_json_pretty(&self) -> Result<String, serde_json::Error> {
        serde_json::to_string_pretty(self)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_v1_json_loads_as_fixed() {
        let legacy = r#"{
            "schema_version": 1,
            "meta": { "id": "old", "name": "Old Fixed", "version": "1.0.0", "developer": "", "comment": "" },
            "behaviors": {},
            "trigger_keys": {},
            "keymap": {},
            "sequences": []
        }"#;
        let doc = LayoutDocument::from_json_str(legacy).expect("parse v1");
        assert_eq!(doc.engine, LayoutEngineKind::Fixed);
        assert!(doc.phonetic.rules.is_empty());
    }

    #[test]
    fn phonetic_json_preserves_order_and_duplicates() {
        let mut doc = LayoutDocument {
            engine: LayoutEngineKind::Phonetic,
            ..Default::default()
        };
        doc.phonetic.rules = vec![
            PhoneticRule {
                pattern: "a".to_string(),
                replacement: "া".to_string(),
                comment: "first".to_string(),
                enabled: true,
            },
            PhoneticRule {
                pattern: "r".to_string(),
                replacement: "র".to_string(),
                comment: "".to_string(),
                enabled: true,
            },
            PhoneticRule {
                pattern: "a".to_string(),
                replacement: "অ".to_string(),
                comment: "dup".to_string(),
                enabled: false,
            },
        ];
        let json = doc.to_json_pretty().expect("serialize");
        let parsed = LayoutDocument::from_json_str(&json).expect("deserialize");
        assert_eq!(parsed.schema_version, 2);
        assert_eq!(parsed.engine, LayoutEngineKind::Phonetic);
        assert_eq!(parsed.phonetic.rules.len(), 3);
        assert_eq!(parsed.phonetic.rules[0].replacement, "া");
        assert_eq!(parsed.phonetic.rules[2].pattern, "a");
        assert!(!parsed.phonetic.rules[2].enabled);
    }

    #[test]
    fn phonetic_settings_round_trip() {
        let mut doc = LayoutDocument {
            engine: LayoutEngineKind::Phonetic,
            ..Default::default()
        };
        doc.phonetic.single_pass = true;
        doc.phonetic.macro_translate = true;
        doc.phonetic.ignore_chars = vec!["⠀".to_string()];
        doc.phonetic.non_joiner_chars = vec![".".to_string()];
        doc.phonetic.blocked_keys = vec!["Digit1".to_string(), "Tab".to_string()];
        doc.phonetic.dictionary_id = "bangla_dict".to_string();
        doc.phonetic.reverse_map_id = "reverse".to_string();
        doc.phonetic.compat = Some("avro_rust".to_string());
        let json = doc.to_json_pretty().expect("serialize");
        let parsed = LayoutDocument::from_json_str(&json).expect("deserialize");
        assert_eq!(parsed.phonetic, doc.phonetic);
    }
}

