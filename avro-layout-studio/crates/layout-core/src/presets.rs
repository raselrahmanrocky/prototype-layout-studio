use crate::schema::{LayoutDocument, LayoutEngineKind};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PresetInfo {
    pub id: &'static str,
    pub name: &'static str,
    pub engine: LayoutEngineKind,
    pub raw_json: &'static str,
}

const PRESET_JATIYA: &str = include_str!("../../../assets/presets/jatiya.json");
const PRESET_PROBHAT: &str = include_str!("../../../assets/presets/probhat.json");
const PRESET_UNIBIJOY: &str = include_str!("../../../assets/presets/unibijoy.json");
const PRESET_AVRO_EASY: &str = include_str!("../../../assets/presets/avro_easy.json");
const PRESET_BORNO: &str = include_str!("../../../assets/presets/borno.json");
const PRESET_MUNIR_OPTIMA: &str = include_str!("../../../assets/presets/munir_optima.json");
const PRESET_AVRO_PHONETIC_CUSTOM: &str =
    include_str!("../../../assets/presets/avro_phonetic_custom.json");
const PRESET_AVRO_PHONETIC_DEMO: &str =
    include_str!("../../../assets/presets/avro_phonetic_demo.json");
const PRESET_AVRO_PHONETIC_OFFICIAL: &str =
    include_str!("../../../assets/presets/avro_phonetic_official.json");

pub fn list_presets() -> Vec<PresetInfo> {
    vec![
        PresetInfo {
            id: "avro-easy",
            name: "Avro Easy",
            engine: LayoutEngineKind::Fixed,
            raw_json: PRESET_AVRO_EASY,
        },
        PresetInfo {
            id: "avro-phonetic-custom",
            name: "Avro Phonetic (Custom)",
            engine: LayoutEngineKind::Phonetic,
            raw_json: PRESET_AVRO_PHONETIC_CUSTOM,
        },
        PresetInfo {
            id: "avro-phonetic-demo",
            name: "Avro Phonetic Demo",
            engine: LayoutEngineKind::Phonetic,
            raw_json: PRESET_AVRO_PHONETIC_DEMO,
        },
        PresetInfo {
            id: "avro-phonetic-official",
            name: "Avro Phonetic (Official)",
            engine: LayoutEngineKind::Phonetic,
            raw_json: PRESET_AVRO_PHONETIC_OFFICIAL,
        },
        PresetInfo {
            id: "borno",
            name: "Borno",
            engine: LayoutEngineKind::Fixed,
            raw_json: PRESET_BORNO,
        },
        PresetInfo {
            id: "munir-optima",
            name: "Munir Optima",
            engine: LayoutEngineKind::Fixed,
            raw_json: PRESET_MUNIR_OPTIMA,
        },
        PresetInfo {
            id: "jatiya",
            name: "National (Jatiya)",
            engine: LayoutEngineKind::Fixed,
            raw_json: PRESET_JATIYA,
        },
        PresetInfo {
            id: "probhat",
            name: "Probhat",
            engine: LayoutEngineKind::Fixed,
            raw_json: PRESET_PROBHAT,
        },
        PresetInfo {
            id: "unibijoy",
            name: "UniBijoy",
            engine: LayoutEngineKind::Fixed,
            raw_json: PRESET_UNIBIJOY,
        },
    ]
}

pub fn load_preset(id: &str) -> Result<LayoutDocument, String> {
    let preset = list_presets()
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(|| format!("Unknown preset id: {id}"))?;
    LayoutDocument::from_json_str(preset.raw_json)
        .map_err(|e| format!("Failed to parse preset {id}: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::phonetic::{pattern_compile_error, PhoneticSession};
    use crate::validator::has_blocking_errors;

    #[test]
    fn phonetic_demo_preset_loads_validates_and_translates() {
        let doc = load_preset("avro-phonetic-demo").expect("load demo preset");
        assert_eq!(doc.engine, LayoutEngineKind::Phonetic);
        assert!(!has_blocking_errors(&doc));

        let round_trip =
            LayoutDocument::from_json_str(&doc.to_json_pretty().expect("json")).expect("reparse");
        assert_eq!(round_trip.phonetic.rules, doc.phonetic.rules);

        let mut session = PhoneticSession::new(&doc.phonetic);
        for k in ["a", "m", "a", "r"] {
            session.key_text(k);
        }
        assert_eq!(session.text(), "আমার");

        session.clear();
        for k in ["p", "r", "i"] {
            session.key_text(k);
        }
        assert_eq!(session.text(), "প্রি");
    }

    #[test]
    fn phonetic_official_preset_loads_validates_and_translates() {
        let doc = load_preset("avro-phonetic-official").expect("load official preset");
        assert_eq!(doc.engine, LayoutEngineKind::Phonetic);
        assert_eq!(doc.phonetic.compat.as_deref(), Some("avro_rust"));
        assert_eq!(doc.phonetic.rules.len(), 671);
        assert!(!has_blocking_errors(&doc));
        for (idx, rule) in doc.phonetic.rules.iter().enumerate() {
            assert_eq!(
                pattern_compile_error(&rule.pattern),
                None,
                "rule #{idx} failed to compile: {}",
                rule.pattern
            );
        }

        let round_trip =
            LayoutDocument::from_json_str(&doc.to_json_pretty().expect("json")).expect("reparse");
        assert_eq!(round_trip.phonetic, doc.phonetic);

        let session = PhoneticSession::new(&doc.phonetic);
        let cases = [
            ("amar", "আমার"),
            ("tumi", "তুমি"),
            ("bangla", "বাংলা"),
            ("shikkha", "শিক্ষা"),
            ("kkhN", "ক্ষ্ণ"),
            ("rri", "ঋ"),
            ("kri", "ক্রি"),
            ("ka", "কা"),
            ("kAlo", "কাল"),
            ("OI`", "ৈ"),
            ("a`", "া"),
            ("123", "১২৩"),
            ("3.14", "৩.১৪"),
            ("...", "..."),
            ("..", "।।"),
            (":", "ঃ"),
            ("^", "ঁ"),
            (",,", "\u{09CD}"),
            (",.", "\u{09CD}\u{200C}"),
            (",..", "\u{09CD}\u{200D}"),
            ("k,,a", "ক\u{09CD}\u{09BE}"),
            ("::`", "\u{0983}:"),
            (":::\u{200D}`", "\u{0983}\u{0983}:"),
            ("$", "৳"),
            ("t``", "ৎ"),
            ("THa", "ৎআ"),
            ("Xa", "ৎআ"),
            ("xxa", "ঁআ"),
            ("k./a", "ক\u{09BC}আ"),
            ("``", "`"),
            ("t```", "ৎ"),
            ("t````", "ৎ`"),
            ("km", "ক্ম"),
            ("kma", "ক্মা"),
            ("kmr", "ক্ম্র"),
            ("y", "\u{09DF}"),
            ("Y", "\u{09DF}"),
            ("yy", "\u{09DF}\u{09CD}\u{09AF}"),
            ("YY", "\u{09DF}\u{09DF}"),
            ("yZ", "\u{09CD}\u{09AF}"),
            ("facebook\\\\-er", "facebook-এর"),
            ("a\\b", "আ\\ব"),
            ("a\\\\b", "aব"),
            ("a\\\\\\b", "a\\ব"),
            ("a\\\\\\\\b", "আ\\\\ব"),
            ("ami বাংলা", "ami বাংলা"),
            ("বাংলা", "বাংলা"),
            ("bhalObasi", "ভালোবাসি"),
            ("Bangladesh", "বাংলাদেশ"),
        ];
        for (input, expected) in cases {
            assert_eq!(session.translate_now(input), expected, "input {input}");
        }
    }

    #[test]
    fn phonetic_custom_preset_loads_validates_and_translates() {
        let doc = load_preset("avro-phonetic-custom").expect("load custom phonetic preset");
        assert_eq!(doc.engine, LayoutEngineKind::Phonetic);
        assert_eq!(doc.phonetic.rules.len(), 249);
        assert_eq!(doc.phonetic.ignore_chars, vec!["⠀"]);
        assert_eq!(doc.phonetic.non_joiner_chars.len(), 26);
        assert_eq!(doc.phonetic.blocked_keys.len(), 42);
        assert!(!has_blocking_errors(&doc));

        let round_trip =
            LayoutDocument::from_json_str(&doc.to_json_pretty().expect("json")).expect("reparse");
        assert_eq!(round_trip.phonetic.rules, doc.phonetic.rules);

        let mut session = PhoneticSession::new(&doc.phonetic);
        for k in ["a", "m", "a", "r"] {
            session.key_text(k);
        }
        assert_eq!(session.text(), "আমার");

        session.clear();
        for k in ["b", "h", "a", "l", "O", "b", "a", "s", "i"] {
            session.key_text(k);
        }
        assert_eq!(session.text(), "ভালোবাসি");

        session.clear();
        for k in ["s", "h", "i", "k", "k", "h", "a"] {
            session.key_text(k);
        }
        assert_eq!(session.text(), "শিক্ষা");
    }
}

