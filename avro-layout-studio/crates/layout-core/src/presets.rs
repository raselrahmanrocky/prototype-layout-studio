use crate::openbangla::parse_any_layout_json;
use crate::schema::{LayoutDocument, LayoutEngineKind};
use std::collections::HashSet;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PresetInfo {
    pub id: String,
    pub name: String,
    pub engine: LayoutEngineKind,
    pub raw_json: String,
}

struct BundledPreset {
    id: &'static str,
    name: &'static str,
    engine: LayoutEngineKind,
    raw_json: &'static str,
}

const PRESET_JATIYA: &str = include_str!("../../../assets/presets/jatiya.json");
const PRESET_PROBHAT: &str = include_str!("../../../assets/presets/probhat.json");
const PRESET_UNIBIJOY: &str = include_str!("../../../assets/presets/unibijoy.json");
const PRESET_AVRO_EASY: &str = include_str!("../../../assets/presets/avro_easy.json");
const PRESET_BORNO: &str = include_str!("../../../assets/presets/borno.json");
const PRESET_MUNIR_OPTIMA: &str = include_str!("../../../assets/presets/munir_optima.json");
const PRESET_AVRO_PHONETIC_KONTHO: &str =
    include_str!("../../../assets/presets/avro_phonetic_kontho.json");
const PRESET_AVRO_PHONETIC_DEMO: &str =
    include_str!("../../../assets/presets/avro_phonetic_demo.json");
const PRESET_AVRO_PHONETIC_OFFICIAL: &str =
    include_str!("../../../assets/presets/avro_phonetic_official.json");

const BUNDLED_PRESETS: &[BundledPreset] = &[
    BundledPreset {
        id: "avro-easy",
        name: "Avro Easy",
        engine: LayoutEngineKind::Fixed,
        raw_json: PRESET_AVRO_EASY,
    },
    BundledPreset {
        id: "avro-phonetic-kontho",
        name: "Avro Phonetic (Kontho)",
        engine: LayoutEngineKind::Phonetic,
        raw_json: PRESET_AVRO_PHONETIC_KONTHO,
    },
    BundledPreset {
        id: "avro-phonetic-demo",
        name: "Avro Phonetic Demo",
        engine: LayoutEngineKind::Phonetic,
        raw_json: PRESET_AVRO_PHONETIC_DEMO,
    },
    BundledPreset {
        id: "avro-phonetic-official",
        name: "Avro Phonetic (Official)",
        engine: LayoutEngineKind::Phonetic,
        raw_json: PRESET_AVRO_PHONETIC_OFFICIAL,
    },
    BundledPreset {
        id: "borno",
        name: "Borno",
        engine: LayoutEngineKind::Fixed,
        raw_json: PRESET_BORNO,
    },
    BundledPreset {
        id: "munir-optima",
        name: "Munir Optima",
        engine: LayoutEngineKind::Fixed,
        raw_json: PRESET_MUNIR_OPTIMA,
    },
    BundledPreset {
        id: "jatiya",
        name: "National (Jatiya)",
        engine: LayoutEngineKind::Fixed,
        raw_json: PRESET_JATIYA,
    },
    BundledPreset {
        id: "probhat",
        name: "Probhat",
        engine: LayoutEngineKind::Fixed,
        raw_json: PRESET_PROBHAT,
    },
    BundledPreset {
        id: "unibijoy",
        name: "UniBijoy",
        engine: LayoutEngineKind::Fixed,
        raw_json: PRESET_UNIBIJOY,
    },
];

/// Returns the global per-user folder scanned for extra `.json` presets.
/// Override it with the `AVRO_LAYOUT_PRESET_DIR` environment variable.
pub fn global_presets_dir() -> PathBuf {
    if let Some(dir) = env::var_os("AVRO_LAYOUT_PRESET_DIR") {
        if !dir.is_empty() {
            return PathBuf::from(dir);
        }
    }

    #[cfg(target_os = "windows")]
    {
        if let Some(appdata) = env::var_os("APPDATA") {
            if !appdata.is_empty() {
                return PathBuf::from(appdata)
                    .join("Avro Layout Studio")
                    .join("presets");
            }
        }
        if let Some(profile) = env::var_os("USERPROFILE") {
            if !profile.is_empty() {
                return PathBuf::from(profile)
                    .join("AppData")
                    .join("Roaming")
                    .join("Avro Layout Studio")
                    .join("presets");
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        if let Some(home) = env::var_os("HOME") {
            if !home.is_empty() {
                return PathBuf::from(home)
                    .join("Library")
                    .join("Application Support")
                    .join("Avro Layout Studio")
                    .join("presets");
            }
        }
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if let Some(config) = env::var_os("XDG_CONFIG_HOME") {
            if !config.is_empty() {
                return PathBuf::from(config)
                    .join("avro-layout-studio")
                    .join("presets");
            }
        }
        if let Some(home) = env::var_os("HOME") {
            if !home.is_empty() {
                return PathBuf::from(home)
                    .join(".config")
                    .join("avro-layout-studio")
                    .join("presets");
            }
        }
    }

    env::temp_dir().join("avro-layout-studio").join("presets")
}

pub fn ensure_global_presets_dir() -> Result<PathBuf, String> {
    let dir = global_presets_dir();
    fs::create_dir_all(&dir)
        .map_err(|e| format!("Failed to create preset folder {}: {e}", dir.display()))?;
    Ok(dir)
}

pub fn list_presets() -> Vec<PresetInfo> {
    list_presets_with_dirs(&runtime_preset_dirs())
}

pub fn load_preset(id: &str) -> Result<LayoutDocument, String> {
    load_preset_with_dirs(id, &runtime_preset_dirs())
}

fn list_presets_with_dirs(dirs: &[PathBuf]) -> Vec<PresetInfo> {
    let mut presets: Vec<PresetInfo> = BUNDLED_PRESETS
        .iter()
        .map(|preset| PresetInfo {
            id: preset.id.to_string(),
            name: preset.name.to_string(),
            engine: preset.engine,
            raw_json: preset.raw_json.to_string(),
        })
        .collect();

    for dir in dirs {
        scan_preset_dir(dir, &mut presets);
    }
    presets
}

fn load_preset_with_dirs(id: &str, dirs: &[PathBuf]) -> Result<LayoutDocument, String> {
    let preset = list_presets_with_dirs(dirs)
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(|| format!("Unknown preset id: {id}"))?;
    parse_any_layout_json(&preset.raw_json)
        .map_err(|e| format!("Failed to parse preset {id}: {e}"))
}

fn runtime_preset_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    let mut seen = HashSet::new();

    for candidate in asset_preset_dirs() {
        push_dir_once(&candidate, &mut dirs, &mut seen);
    }
    push_dir_once(&global_presets_dir(), &mut dirs, &mut seen);
    dirs
}

fn asset_preset_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(cwd) = env::current_dir() {
        dirs.push(cwd.join("assets").join("presets"));
        dirs.push(cwd.join("avro-layout-studio").join("assets").join("presets"));
    }
    if let Ok(exe) = env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            dirs.push(exe_dir.join("assets").join("presets"));
            dirs.push(exe_dir.join("presets"));
            dirs.push(
                exe_dir
                    .join("..")
                    .join("..")
                    .join("assets")
                    .join("presets"),
            );
        }
    }
    dirs.push(
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("..")
            .join("assets")
            .join("presets"),
    );
    dirs
}

fn push_dir_once(dir: &Path, dirs: &mut Vec<PathBuf>, seen: &mut HashSet<PathBuf>) {
    if !dir.is_dir() {
        return;
    }
    let key = fs::canonicalize(dir).unwrap_or_else(|_| dir.to_path_buf());
    if seen.insert(key) {
        dirs.push(dir.to_path_buf());
    }
}

fn scan_preset_dir(dir: &Path, presets: &mut Vec<PresetInfo>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut paths: Vec<PathBuf> = entries
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| path.is_file() && is_json_file(path))
        .collect();
    paths.sort();

    for path in paths {
        let raw_json = match fs::read_to_string(&path) {
            Ok(raw_json) => raw_json,
            Err(err) => {
                eprintln!("Skipping preset {}: {err}", path.display());
                continue;
            }
        };
        match preset_info_from_json(&path, raw_json) {
            Ok(info) => upsert_preset(presets, info),
            Err(err) => eprintln!("Skipping preset {}: {err}", path.display()),
        }
    }
}

fn is_json_file(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
}

fn preset_info_from_json(path: &Path, raw_json: String) -> Result<PresetInfo, String> {
    let doc = parse_any_layout_json(&raw_json).map_err(|err| err.to_string())?;
    let stem = path
        .file_stem()
        .and_then(|stem| stem.to_str())
        .map(str::trim)
        .filter(|stem| !stem.is_empty())
        .unwrap_or("preset");

    let id = if doc.meta.id.trim().is_empty() {
        preset_id_from_filename(stem)
    } else {
        doc.meta.id.trim().to_string()
    };
    let name = if doc.meta.name.trim().is_empty() {
        stem.to_string()
    } else {
        doc.meta.name.trim().to_string()
    };

    Ok(PresetInfo {
        id,
        name,
        engine: doc.engine,
        raw_json,
    })
}

fn preset_id_from_filename(stem: &str) -> String {
    let slug: String = stem
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() {
                ch.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect();
    let slug = slug.trim_matches('-');
    if slug.is_empty() {
        stem.to_string()
    } else {
        slug.to_string()
    }
}

fn upsert_preset(presets: &mut Vec<PresetInfo>, info: PresetInfo) {
    if let Some(existing) = presets.iter_mut().find(|preset| preset.id == info.id) {
        *existing = info;
    } else {
        presets.push(info);
    }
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
    fn phonetic_kontho_preset_loads_validates_and_translates() {
        let doc = load_preset("avro-phonetic-kontho").expect("load kontho phonetic preset");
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

    #[test]
    fn preset_folder_discovers_json_and_skips_invalid_files() {
        let dir = env::temp_dir().join(format!(
            "avro-layout-studio-preset-scan-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("create temp preset dir");

        let custom_json = PRESET_AVRO_PHONETIC_DEMO
            .replace(
                "\"id\": \"avro-phonetic-demo\"",
                "\"id\": \"avro-phonetic-folder-test\"",
            )
            .replace(
                "\"name\": \"Avro Phonetic Demo\"",
                "\"name\": \"Folder Test Phonetic\"",
            );
        fs::write(dir.join("folder_test.json"), custom_json).expect("write valid preset");
        fs::write(dir.join("ignored.txt"), "{}").expect("write ignored file");
        fs::write(dir.join("broken.json"), "{not valid json").expect("write invalid preset");

        let presets = list_presets_with_dirs(std::slice::from_ref(&dir));
        let info = presets
            .iter()
            .find(|preset| preset.id == "avro-phonetic-folder-test")
            .expect("folder preset should be discovered");
        assert_eq!(info.name, "Folder Test Phonetic");
        assert_eq!(info.engine, LayoutEngineKind::Phonetic);
        assert_eq!(
            presets
                .iter()
                .filter(|preset| preset.id == "avro-phonetic-demo")
                .count(),
            1
        );

        let doc = load_preset_with_dirs("avro-phonetic-folder-test", std::slice::from_ref(&dir))
            .expect("load folder preset");
        assert_eq!(doc.meta.id, "avro-phonetic-folder-test");
        assert_eq!(doc.meta.name, "Folder Test Phonetic");

        let _ = fs::remove_dir_all(&dir);
    }
}
