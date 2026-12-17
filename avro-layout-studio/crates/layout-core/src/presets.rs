use crate::schema::LayoutDocument;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PresetInfo {
    pub id: &'static str,
    pub name: &'static str,
    pub raw_json: &'static str,
}

const PRESET_JATIYA: &str = include_str!("../../../assets/presets/jatiya.json");
const PRESET_PROBHAT: &str = include_str!("../../../assets/presets/probhat.json");
const PRESET_UNIBIJOY: &str = include_str!("../../../assets/presets/unibijoy.json");
const PRESET_AVRO_EASY: &str = include_str!("../../../assets/presets/avro_easy.json");
const PRESET_BORNO: &str = include_str!("../../../assets/presets/borno.json");
const PRESET_MUNIR_OPTIMA: &str = include_str!("../../../assets/presets/munir_optima.json");

pub fn list_presets() -> Vec<PresetInfo> {
    vec![
        PresetInfo {
            id: "avro-easy",
            name: "Avro Easy",
            raw_json: PRESET_AVRO_EASY,
        },
        PresetInfo {
            id: "borno",
            name: "Borno",
            raw_json: PRESET_BORNO,
        },
        PresetInfo {
            id: "munir-optima",
            name: "Munir Optima",
            raw_json: PRESET_MUNIR_OPTIMA,
        },
        PresetInfo {
            id: "jatiya",
            name: "National (Jatiya)",
            raw_json: PRESET_JATIYA,
        },
        PresetInfo {
            id: "probhat",
            name: "Probhat",
            raw_json: PRESET_PROBHAT,
        },
        PresetInfo {
            id: "unibijoy",
            name: "UniBijoy",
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
