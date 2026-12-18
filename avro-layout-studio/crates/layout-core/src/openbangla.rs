use crate::schema::{KeyMapping, LayoutDocument, LayoutMeta};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct OpenBanglaDeveloper {
    pub name: String,
    pub comment: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct OpenBanglaLayoutInfo {
    pub name: String,
    pub version: String,
    pub developer: OpenBanglaDeveloper,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct OpenBanglaInfo {
    #[serde(rename = "type")]
    pub layout_type: String,
    pub version: String,
    pub layout: OpenBanglaLayoutInfo,
}

impl Default for OpenBanglaInfo {
    fn default() -> Self {
        Self {
            layout_type: "fixed".to_string(),
            version: "2".to_string(),
            layout: OpenBanglaLayoutInfo::default(),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct OpenBanglaLayoutFile {
    pub info: OpenBanglaInfo,
    pub layout: BTreeMap<String, String>,
}

const KEY_PAIRS: &[(&str, &str)] = &[
    ("Backquote", "grave"),
    ("Digit1", "1"),
    ("Digit2", "2"),
    ("Digit3", "3"),
    ("Digit4", "4"),
    ("Digit5", "5"),
    ("Digit6", "6"),
    ("Digit7", "7"),
    ("Digit8", "8"),
    ("Digit9", "9"),
    ("Digit0", "0"),
    ("Minus", "minus"),
    ("Equal", "equals"),
    ("KeyQ", "q"),
    ("KeyW", "w"),
    ("KeyE", "e"),
    ("KeyR", "r"),
    ("KeyT", "t"),
    ("KeyY", "y"),
    ("KeyU", "u"),
    ("KeyI", "i"),
    ("KeyO", "o"),
    ("KeyP", "p"),
    ("BracketLeft", "bracketleft"),
    ("BracketRight", "bracketright"),
    ("Backslash", "backslash"),
    ("KeyA", "a"),
    ("KeyS", "s"),
    ("KeyD", "d"),
    ("KeyF", "f"),
    ("KeyG", "g"),
    ("KeyH", "h"),
    ("KeyJ", "j"),
    ("KeyK", "k"),
    ("KeyL", "l"),
    ("Semicolon", "semicolon"),
    ("Quote", "apostrophe"),
    ("KeyZ", "z"),
    ("KeyX", "x"),
    ("KeyC", "c"),
    ("KeyV", "v"),
    ("KeyB", "b"),
    ("KeyN", "n"),
    ("KeyM", "m"),
    ("Comma", "comma"),
    ("Period", "period"),
    ("Slash", "slash"),
];

pub fn to_openbangla_json(doc: &LayoutDocument) -> Result<String, serde_json::Error> {
    let mut layout = BTreeMap::new();
    for (code, obk_name) in KEY_PAIRS {
        if let Some(m) = doc.keymap.get(*code) {
            if !m.normal.is_empty() {
                layout.insert(format!("Key_{obk_name}_Normal"), m.normal.clone());
            }
            if !m.shift.is_empty() {
                layout.insert(format!("Key_{obk_name}_Shift"), m.shift.clone());
            }
            if !m.altgr.is_empty() {
                layout.insert(format!("Key_{obk_name}_AltGr"), m.altgr.clone());
            }
            if !m.shift_altgr.is_empty() {
                layout.insert(format!("Key_{obk_name}_ShiftAltGr"), m.shift_altgr.clone());
            }
        }
    }

    let file = OpenBanglaLayoutFile {
        info: OpenBanglaInfo {
            layout_type: "fixed".to_string(),
            version: "2".to_string(),
            layout: OpenBanglaLayoutInfo {
                name: doc.meta.name.clone(),
                version: doc.meta.version.clone(),
                developer: OpenBanglaDeveloper {
                    name: doc.meta.developer.clone(),
                    comment: doc.meta.comment.clone(),
                },
            },
        },
        layout,
    };

    serde_json::to_string_pretty(&file)
}

pub fn from_openbangla_json(json: &str) -> Result<LayoutDocument, serde_json::Error> {
    let obk: OpenBanglaLayoutFile = serde_json::from_str(json)?;
    let mut doc = LayoutDocument::blank();
    doc.meta = LayoutMeta {
        id: obk
            .info
            .layout
            .name
            .to_lowercase()
            .replace(' ', "-"),
        name: obk.info.layout.name,
        version: if obk.info.layout.version.is_empty() {
            "1.0.0".to_string()
        } else {
            obk.info.layout.version
        },
        developer: obk.info.layout.developer.name,
        comment: obk.info.layout.developer.comment,
    };

    for (code, obk_name) in KEY_PAIRS {
        let normal = obk.layout.get(&format!("Key_{obk_name}_Normal")).cloned().unwrap_or_default();
        let shift = obk.layout.get(&format!("Key_{obk_name}_Shift")).cloned().unwrap_or_default();
        let altgr = obk.layout.get(&format!("Key_{obk_name}_AltGr")).cloned().unwrap_or_default();
        let shift_altgr = obk.layout.get(&format!("Key_{obk_name}_ShiftAltGr")).cloned().unwrap_or_default();

        if !normal.is_empty() || !shift.is_empty() || !altgr.is_empty() || !shift_altgr.is_empty() {
            doc.keymap.insert(
                (*code).to_string(),
                KeyMapping {
                    normal,
                    shift,
                    altgr,
                    shift_altgr,
                    link_normal: String::new(),
                    link_shift: String::new(),
                },
            );
        }
    }

    doc.normalize_unified_layers();
    Ok(doc)
}

/// Auto-detects Studio Schema v1 JSON, OpenBangla Layout Editor v2 JSON, or Borno JSON.
pub fn parse_any_layout_json(json: &str) -> Result<LayoutDocument, serde_json::Error> {
    let val: serde_json::Value = serde_json::from_str(json)?;
    if val.get("info").is_some() && val.get("layout").is_some() {
        from_openbangla_json(json)
    } else if val.get("schema_version").is_none()
        && (val.get("user_mappings").is_some()
            || val.get("user_sequences").is_some()
            || val.get("rules").is_some())
    {
        crate::borno::from_borno_json(json)
    } else {
        LayoutDocument::from_json_str(json)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::presets::load_preset;

    #[test]
    fn test_openbangla_roundtrip() {
        let jatiya = load_preset("jatiya").unwrap();
        let obk_json = to_openbangla_json(&jatiya).unwrap();
        assert!(obk_json.contains("\"Key_j_Normal\": \"ক\""));
        assert!(obk_json.contains("\"Key_j_Shift\": \"খ\""));
        let parsed = parse_any_layout_json(&obk_json).unwrap();
        assert_eq!(parsed.meta.name, jatiya.meta.name);
        assert_eq!(parsed.keymap.get("KeyJ").unwrap().normal, "ক");
        assert_eq!(parsed.keymap.get("KeyJ").unwrap().shift, "খ");
    }
}
