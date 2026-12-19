pub mod borno;
pub mod keys;
pub mod openbangla;
pub mod phonetic;
pub mod presets;
pub mod schema;
pub mod simulator;
pub mod validator;

pub use borno::{from_borno_json, to_borno_json};
pub use keys::{all_rows, find_key, PhysicalKey};
pub use openbangla::{from_openbangla_json, parse_any_layout_json, to_openbangla_json};
pub use phonetic::{
    apply_tester, find_chained, find_duplicate_patterns, find_redundant, has_backslash_group_ref,
    has_group_ref, is_regex_like, pattern_compile_error, sort_by_length, sort_chains,
    swap_keys_values, LengthColumn, PhoneticEngine, PhoneticSession, TesterStep,
};
pub use presets::{
    ensure_global_presets_dir, global_presets_dir, list_presets, load_preset, PresetInfo,
};
pub use schema::{
    KeyLayer, KeyMapping, KeySequence, LayoutBehaviors, LayoutDocument, LayoutEngineKind,
    LayoutMeta, PhoneticConfig, PhoneticRule, TriggerKeys,
};
pub use simulator::{EngineStepResult, SimulatorEngine};
pub use validator::{validate_document, ValidationIssue, ValidationSeverity};

