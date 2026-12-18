mod win32_titlebar;

use layout_core::{
    all_rows, find_key, keys::key_code_from_char, list_presets, load_preset,
    parse_any_layout_json, to_openbangla_json, validate_document, KeyLayer, KeyMapping,
    KeySequence, LayoutDocument, SimulatorEngine, ValidationSeverity,
};
use slint::{ModelRc, SharedString, VecModel};
use std::cell::RefCell;
use std::collections::HashSet;
use std::rc::Rc;

slint::include_modules!();

struct AppState {
    doc: LayoutDocument,
    simulator: SimulatorEngine,
    active_layer: KeyLayer,
    selected_key: Option<String>,
    pressed_keys: HashSet<String>,
}

impl AppState {
    fn new() -> Self {
        let doc = load_preset("jatiya").unwrap_or_else(|_| LayoutDocument::default());
        let simulator = SimulatorEngine::new(doc.clone());
        Self {
            doc,
            simulator,
            active_layer: KeyLayer::Normal,
            selected_key: None,
            pressed_keys: HashSet::new(),
        }
    }
}

fn layer_from_index(idx: i32) -> KeyLayer {
    match idx {
        1 => KeyLayer::Shift,
        2 => KeyLayer::AltGr,
        3 => KeyLayer::ShiftAltGr,
        _ => KeyLayer::Normal,
    }
}

fn index_from_layer(layer: KeyLayer) -> i32 {
    match layer {
        KeyLayer::Normal => 0,
        KeyLayer::Shift => 1,
        KeyLayer::AltGr | KeyLayer::LinkNormal => 2,
        KeyLayer::ShiftAltGr | KeyLayer::LinkShift => 3,
    }
}

fn format_keycap_glyph(s: &str) -> String {
    let mut chars = s.chars();
    if let (Some(ch), None) = (chars.next(), chars.next()) {
        if matches!(
            ch,
            '\u{0981}'..='\u{0983}'
                | '\u{09BC}'
                | '\u{09BE}'..='\u{09CC}'
                | '\u{09CD}'
                | '\u{09D7}'
        ) {
            return format!("\u{25CC}{ch}");
        }
    }
    s.to_string()
}

fn build_row_model(state: &AppState, row_idx: usize) -> ModelRc<KeycapData> {
    let rows = all_rows();
    let row = rows[row_idx];
    let is_altgr = matches!(state.active_layer, KeyLayer::AltGr | KeyLayer::ShiftAltGr);
    let is_shift = matches!(state.active_layer, KeyLayer::Shift | KeyLayer::ShiftAltGr);

    let items: Vec<KeycapData> = row
        .iter()
        .map(|k| {
            let mapping = state.doc.keymap.get(k.code);
            let primary_glyph = mapping
                .map(|m| format_keycap_glyph(m.get(state.active_layer)))
                .unwrap_or_default();
            let hint_normal = mapping
                .map(|m| format_keycap_glyph(&m.normal))
                .unwrap_or_default();
            let hint_shift = mapping
                .map(|m| {
                    let raw = match state.active_layer {
                        KeyLayer::Normal => &m.shift,
                        KeyLayer::Shift => &m.normal,
                        KeyLayer::AltGr | KeyLayer::LinkNormal => &m.shift_altgr,
                        KeyLayer::ShiftAltGr | KeyLayer::LinkShift => &m.altgr,
                    };
                    format_keycap_glyph(raw)
                })
                .unwrap_or_default();
            let hint_alt = mapping
                .map(|m| format_keycap_glyph(&m.altgr))
                .unwrap_or_default();

            KeycapData {
                code: SharedString::from(k.code),
                label_normal: SharedString::from(k.label_normal),
                label_shift: SharedString::from(k.label_shift),
                width_units: k.width_units,
                is_modifier: k.is_modifier,
                primary_glyph: SharedString::from(primary_glyph),
                hint_normal: SharedString::from(hint_normal),
                hint_shift: SharedString::from(hint_shift),
                hint_alt: SharedString::from(hint_alt),
                is_selected: state.selected_key.as_deref() == Some(k.code),
                is_pressed: state.pressed_keys.contains(k.code),
                is_link_key: state.doc.behaviors.link_key == k.code,
                is_altgr_active: k.code == "AltRight" && is_altgr,
                is_shift_active: (k.code == "ShiftLeft" || k.code == "ShiftRight") && is_shift,
            }
        })
        .collect();

    ModelRc::new(VecModel::from(items))
}

fn sync_all_ui(window: &MainWindow, state: &AppState) {
    let mapped_count = all_rows()
        .iter()
        .flat_map(|row| row.iter())
        .filter(|k| {
            !k.is_modifier
                && state
                    .doc
                    .keymap
                    .get(k.code)
                    .map(|m| !m.get(state.active_layer).is_empty())
                    .unwrap_or(false)
        })
        .count() as i32;
    window.set_active_layer(index_from_layer(state.active_layer));
    window.set_mapped_key_count(mapped_count);
    window.set_row0(build_row_model(state, 0));
    window.set_row1(build_row_model(state, 1));
    window.set_row2(build_row_model(state, 2));
    window.set_row3(build_row_model(state, 3));
    window.set_row4(build_row_model(state, 4));

    if let Some(code) = &state.selected_key {
        let label = find_key(code).map(|k| k.label_normal).unwrap_or(code);
        window.set_selected_key_code(SharedString::from(code.as_str()));
        window.set_selected_key_label(SharedString::from(label));
        let mapping = state.doc.keymap.get(code).cloned().unwrap_or_default();
        window.set_layer_normal(SharedString::from(mapping.normal));
        window.set_layer_shift(SharedString::from(mapping.shift));
        window.set_layer_altgr(SharedString::from(mapping.altgr));
        window.set_layer_shift_altgr(SharedString::from(mapping.shift_altgr));
    } else {
        window.set_selected_key_code(SharedString::default());
        window.set_selected_key_label(SharedString::default());
    }

    // Behaviors & triggers
    window.set_link_key_code(SharedString::from(state.doc.behaviors.link_key.as_str()));
    window.set_rule_pre_base_vowel(state.doc.behaviors.pre_base_vowel_reordering);
    window.set_rule_compound_vowels(state.doc.behaviors.compound_vowels);
    window.set_rule_vowel_composition(state.doc.behaviors.vowel_composition);
    window.set_rule_reph(state.doc.behaviors.reph_rule);
    window.set_rule_chandrabindu(state.doc.behaviors.chandrabindu_fix);

    window.set_trig_e_kaar(SharedString::from(state.doc.trigger_keys.e_kaar.as_str()));
    window.set_trig_i_kaar(SharedString::from(state.doc.trigger_keys.i_kaar.as_str()));
    window.set_trig_oi_kaar(SharedString::from(state.doc.trigger_keys.oi_kaar.as_str()));
    window.set_trig_aa_kaar(SharedString::from(state.doc.trigger_keys.aa_kaar.as_str()));
    window.set_trig_au_kaar(SharedString::from(state.doc.trigger_keys.au_kaar.as_str()));
    window.set_trig_reph(SharedString::from(state.doc.trigger_keys.reph.as_str()));
    window.set_trig_hasanta(SharedString::from(state.doc.trigger_keys.hasanta.as_str()));

    // Metadata & validation
    window.set_meta_name(SharedString::from(state.doc.meta.name.as_str()));
    window.set_meta_version(SharedString::from(state.doc.meta.version.as_str()));
    window.set_meta_developer(SharedString::from(state.doc.meta.developer.as_str()));
    window.set_meta_comment(SharedString::from(state.doc.meta.comment.as_str()));

    let issues = validate_document(&state.doc);
    let summary = issues
        .iter()
        .map(|i| {
            let prefix = match i.severity {
                ValidationSeverity::Error => "[Error]",
                ValidationSeverity::Warning => "[Warn]",
            };
            format!("{prefix} {}", i.message)
        })
        .collect::<Vec<_>>()
        .join("\n");
    window.set_validation_summary(SharedString::from(summary));

    // Active rules badge
    let mut rules = Vec::new();
    if state.doc.behaviors.pre_base_vowel_reordering { rules.push("Pre-base"); }
    if state.doc.behaviors.compound_vowels { rules.push("Compound"); }
    if state.doc.behaviors.reph_rule { rules.push("Reph"); }
    if state.doc.behaviors.chandrabindu_fix { rules.push("Chandrabindu"); }
    window.set_active_rules_label(SharedString::from(rules.join(" · ")));

    // Sequences model
    let hide_single = window.get_hide_single_keys();
    let filter = window.get_sequence_filter().to_lowercase();
    let seq_items: Vec<SequenceItem> = state
        .doc
        .sequences
        .iter()
        .enumerate()
        .filter(|(_, s)| !(hide_single && !s.is_regex && s.keys.len() <= 1))
        .filter(|(_, s)| {
            filter.is_empty()
                || s.output.to_lowercase().contains(&filter)
                || s.comment.to_lowercase().contains(&filter)
                || s.pattern.to_lowercase().contains(&filter)
                || s.keys.join("+").to_lowercase().contains(&filter)
        })
        .map(|(idx, s)| SequenceItem {
            index: idx as i32,
            keys_display: SharedString::from(s.keys.join(" + ")),
            pattern: SharedString::from(s.pattern.as_str()),
            is_regex: s.is_regex,
            output: SharedString::from(s.output.as_str()),
            comment: SharedString::from(s.comment.as_str()),
            enabled: s.enabled,
            is_single_key: !s.is_regex && s.keys.len() <= 1,
        })
        .collect();
    window.set_sequences(ModelRc::new(VecModel::from(seq_items)));
}

fn main() -> Result<(), slint::PlatformError> {
    let window = MainWindow::new()?;
    let state = Rc::new(RefCell::new(AppState::new()));

    let preset_names: Vec<SharedString> = list_presets()
        .into_iter()
        .map(|p| SharedString::from(p.name))
        .collect();
    window.set_preset_names(ModelRc::new(VecModel::from(preset_names)));
    sync_all_ui(&window, &state.borrow());

    // Windows titlebar dark/light sync
    window.global::<AppTheme>().on_titlebar_theme_changed(|is_dark| {
        win32_titlebar::apply_titlebar_theme(is_dark);
    });

    // Preset selection
    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_preset_selected(move |name| {
            if let Some(preset) = list_presets().into_iter().find(|p| p.name == name.as_str()) {
                if let Ok(doc) = load_preset(preset.id) {
                    let mut s = st.borrow_mut();
                    s.doc = doc.clone();
                    s.simulator.update_document(doc);
                    s.simulator.clear();
                    s.selected_key = None;
                    if let Some(win) = w.upgrade() {
                        win.set_preview_text(SharedString::default());
                        sync_all_ui(&win, &s);
                    }
                }
            }
        });
    }

    // New Blank Layout
    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_new_blank_layout(move || {
            let mut s = st.borrow_mut();
            let doc = LayoutDocument::blank();
            s.doc = doc.clone();
            s.simulator.update_document(doc);
            s.simulator.clear();
            s.selected_key = None;
            if let Some(win) = w.upgrade() {
                win.set_preview_text(SharedString::default());
                sync_all_ui(&win, &s);
            }
        });
    }

    // Open JSON File
    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_open_layout(move || {
            if let Some(path) = rfd::FileDialog::new()
                .add_filter("Avro JSON Layout", &["json"])
                .pick_file()
            {
                if let Ok(content) = std::fs::read_to_string(path) {
                    if let Ok(doc) = parse_any_layout_json(&content) {
                        let mut s = st.borrow_mut();
                        s.doc = doc.clone();
                        s.simulator.update_document(doc);
                        s.simulator.clear();
                        s.selected_key = None;
                        if let Some(win) = w.upgrade() {
                            win.set_preview_text(SharedString::default());
                            sync_all_ui(&win, &s);
                        }
                    }
                }
            }
        });
    }

    // Save JSON File
    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_save_layout(move || {
            let s = st.borrow();
            if layout_core::validator::has_blocking_errors(&s.doc) {
                if let Some(win) = w.upgrade() {
                    sync_all_ui(&win, &s);
                }
                return;
            }
            if let Some(path) = rfd::FileDialog::new()
                .add_filter("Avro JSON Layout", &["json"])
                .set_file_name(format!("{}.json", s.doc.meta.id))
                .save_file()
            {
                if let Ok(json) = s.doc.to_json_pretty() {
                    let _ = std::fs::write(path, json);
                }
            }
        });
    }

    // Export OpenBangla v2 JSON File
    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_export_obk_layout(move || {
            let s = st.borrow();
            if layout_core::validator::has_blocking_errors(&s.doc) {
                if let Some(win) = w.upgrade() {
                    sync_all_ui(&win, &s);
                }
                return;
            }
            if let Some(path) = rfd::FileDialog::new()
                .add_filter("OpenBangla JSON Layout", &["json"])
                .set_file_name(format!("{}-openbangla.json", s.doc.meta.id))
                .save_file()
            {
                if let Ok(json) = to_openbangla_json(&s.doc) {
                    let _ = std::fs::write(path, json);
                }
            }
        });
    }

    // Layer switcher & AltGr toggle
    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_set_layer(move |idx| {
            let mut s = st.borrow_mut();
            s.active_layer = layer_from_index(idx);
            let target_idx = index_from_layer(s.active_layer);
            if let Some(win) = w.upgrade() {
                sync_all_ui(&win, &s);
                win.invoke_focus_active_layer_input(target_idx);
            }
        });
    }

    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_cycle_layer(move || {
            let mut s = st.borrow_mut();
            s.active_layer = match s.active_layer {
                KeyLayer::Normal => KeyLayer::Shift,
                KeyLayer::Shift => KeyLayer::AltGr,
                KeyLayer::AltGr | KeyLayer::LinkNormal => KeyLayer::ShiftAltGr,
                KeyLayer::ShiftAltGr | KeyLayer::LinkShift => KeyLayer::Normal,
            };
            let target_idx = index_from_layer(s.active_layer);
            if let Some(win) = w.upgrade() {
                sync_all_ui(&win, &s);
                win.invoke_focus_active_layer_input(target_idx);
            }
        });
    }

    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_toggle_altgr(move || {
            let mut s = st.borrow_mut();
            s.active_layer = match s.active_layer {
                KeyLayer::AltGr => KeyLayer::Normal,
                KeyLayer::ShiftAltGr => KeyLayer::Shift,
                KeyLayer::Shift => KeyLayer::ShiftAltGr,
                _ => KeyLayer::AltGr,
            };
            let target_idx = index_from_layer(s.active_layer);
            if let Some(win) = w.upgrade() {
                sync_all_ui(&win, &s);
                win.invoke_focus_active_layer_input(target_idx);
            }
        });
    }

    // Keycap clicked
    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_key_clicked(move |code| {
            let mut s = st.borrow_mut();
            if code.as_str() == "AltRight" {
                s.active_layer = match s.active_layer {
                    KeyLayer::AltGr => KeyLayer::Normal,
                    KeyLayer::ShiftAltGr => KeyLayer::Shift,
                    KeyLayer::Shift => KeyLayer::ShiftAltGr,
                    _ => KeyLayer::AltGr,
                };
            } else if code.as_str() == "ShiftLeft" || code.as_str() == "ShiftRight" {
                s.active_layer = match s.active_layer {
                    KeyLayer::Normal => KeyLayer::Shift,
                    KeyLayer::Shift => KeyLayer::Normal,
                    KeyLayer::AltGr | KeyLayer::LinkNormal => KeyLayer::ShiftAltGr,
                    KeyLayer::ShiftAltGr | KeyLayer::LinkShift => KeyLayer::AltGr,
                };
            } else if find_key(code.as_str()).map(|k| !k.is_modifier).unwrap_or(false) {
                s.selected_key = Some(code.to_string());
            } else {
                return;
            }
            let target_idx = index_from_layer(s.active_layer);
            if let Some(win) = w.upgrade() {
                sync_all_ui(&win, &s);
                win.invoke_focus_active_layer_input(target_idx);
            }
        });
    }

    // Global physical key listener (Viewer Mode sync)
    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_global_key_pressed(move |text, shift, alt, _ctrl| {
            let mut s = st.borrow_mut();
            if shift && !alt {
                s.active_layer = KeyLayer::Shift;
            } else if alt && shift {
                s.active_layer = KeyLayer::ShiftAltGr;
            } else if alt {
                s.active_layer = KeyLayer::AltGr;
            }
            if let Some(code) = key_code_from_char(text.as_str()) {
                s.pressed_keys.insert(code.to_string());
                let mapped = s
                    .doc
                    .keymap
                    .get(code)
                    .map(|m| m.get(s.active_layer).to_string())
                    .unwrap_or_default();
                let cp = mapped
                    .chars()
                    .map(|c| format!("U+{:04X}", c as u32))
                    .collect::<Vec<_>>()
                    .join(" ");
                if let Some(win) = w.upgrade() {
                    win.set_viewer_inspector_text(SharedString::from(format!(
                        "{code} [{}] → {} ({})",
                        s.active_layer.label(),
                        if mapped.is_empty() { "Unmapped" } else { &mapped },
                        if cp.is_empty() { "-" } else { &cp }
                    )));
                    sync_all_ui(&win, &s);
                }
            }
        });
    }

    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_global_key_released(move |text, shift, alt| {
            let mut s = st.borrow_mut();
            if let Some(code) = key_code_from_char(text.as_str()) {
                s.pressed_keys.remove(code);
            }
            if !shift && !alt {
                s.active_layer = KeyLayer::Normal;
            }
            if let Some(win) = w.upgrade() {
                sync_all_ui(&win, &s);
            }
        });
    }

    // Key layer editing & Bengali helpers
    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_update_key_layer(move |layer_idx, val| {
            let mut s = st.borrow_mut();
            if let Some(code) = s.selected_key.clone() {
                let entry = s.doc.keymap.entry(code).or_insert_with(KeyMapping::default);
                let layer = layer_from_index(layer_idx);
                entry.set(layer, val.to_string());
                if layer == KeyLayer::AltGr {
                    entry.link_normal = val.to_string();
                } else if layer == KeyLayer::ShiftAltGr {
                    entry.link_shift = val.to_string();
                }
                s.simulator.update_document(s.doc.clone());
            }
            if let Some(win) = w.upgrade() {
                sync_all_ui(&win, &s);
            }
        });
    }

    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_clear_selected_key(move || {
            let mut s = st.borrow_mut();
            if let Some(code) = s.selected_key.clone() {
                s.doc.keymap.remove(&code);
                s.simulator.update_document(s.doc.clone());
            }
            if let Some(win) = w.upgrade() {
                sync_all_ui(&win, &s);
            }
        });
    }

    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_deselect_key(move || {
            let mut s = st.borrow_mut();
            s.selected_key = None;
            if let Some(win) = w.upgrade() {
                sync_all_ui(&win, &s);
            }
        });
    }

    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_insert_helper_char(move |ch| {
            let Some(win) = w.upgrade() else { return };
            let layer_idx = win.get_focused_layer_index();
            let mut s = st.borrow_mut();
            if let Some(code) = s.selected_key.clone() {
                let layer = layer_from_index(layer_idx);
                let entry = s.doc.keymap.entry(code).or_insert_with(KeyMapping::default);
                let mut current = entry.get(layer).to_string();
                current.push_str(ch.as_str());
                entry.set(layer, current);
                s.simulator.update_document(s.doc.clone());
            }
            sync_all_ui(&win, &s);
        });
    }

    // Sequences
    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_add_sequence(move || {
            let Some(win) = w.upgrade() else { return };
            let raw_keys = win.get_new_seq_keys().to_string();
            let output = win.get_new_seq_output().to_string();
            let comment = win.get_new_seq_comment().to_string();
            let is_regex = win.get_new_seq_regex();

            if output.is_empty() || raw_keys.trim().is_empty() {
                return;
            }

            let seq = if is_regex {
                KeySequence {
                    keys: Vec::new(),
                    pattern: raw_keys,
                    is_regex: true,
                    output,
                    comment,
                    enabled: true,
                }
            } else {
                let keys = raw_keys
                    .split('+')
                    .map(|k| k.trim().to_string())
                    .filter(|k| !k.is_empty())
                    .collect();
                KeySequence {
                    keys,
                    pattern: String::new(),
                    is_regex: false,
                    output,
                    comment,
                    enabled: true,
                }
            };

            let mut s = st.borrow_mut();
            s.doc.sequences.push(seq);
            s.simulator.update_document(s.doc.clone());
            win.set_new_seq_keys(SharedString::default());
            win.set_new_seq_output(SharedString::default());
            win.set_new_seq_comment(SharedString::default());
            sync_all_ui(&win, &s);
        });
    }

    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_delete_sequence(move |idx| {
            let mut s = st.borrow_mut();
            let i = idx as usize;
            if i < s.doc.sequences.len() {
                s.doc.sequences.remove(i);
                s.simulator.update_document(s.doc.clone());
            }
            if let Some(win) = w.upgrade() {
                sync_all_ui(&win, &s);
            }
        });
    }

    // Behaviors & metadata updates
    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_update_behaviors(move || {
            let Some(win) = w.upgrade() else { return };
            let mut s = st.borrow_mut();
            s.doc.behaviors.link_key = win.get_link_key_code().to_string();
            s.doc.behaviors.pre_base_vowel_reordering = win.get_rule_pre_base_vowel();
            s.doc.behaviors.compound_vowels = win.get_rule_compound_vowels();
            s.doc.behaviors.vowel_composition = win.get_rule_vowel_composition();
            s.doc.behaviors.reph_rule = win.get_rule_reph();
            s.doc.behaviors.chandrabindu_fix = win.get_rule_chandrabindu();
            s.doc.trigger_keys.e_kaar = win.get_trig_e_kaar().to_string();
            s.doc.trigger_keys.i_kaar = win.get_trig_i_kaar().to_string();
            s.doc.trigger_keys.oi_kaar = win.get_trig_oi_kaar().to_string();
            s.doc.trigger_keys.aa_kaar = win.get_trig_aa_kaar().to_string();
            s.doc.trigger_keys.au_kaar = win.get_trig_au_kaar().to_string();
            s.doc.trigger_keys.reph = win.get_trig_reph().to_string();
            s.doc.trigger_keys.hasanta = win.get_trig_hasanta().to_string();
            s.simulator.update_document(s.doc.clone());
            sync_all_ui(&win, &s);
        });
    }

    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_update_metadata(move || {
            let Some(win) = w.upgrade() else { return };
            let mut s = st.borrow_mut();
            s.doc.meta.name = win.get_meta_name().to_string();
            s.doc.meta.version = win.get_meta_version().to_string();
            s.doc.meta.developer = win.get_meta_developer().to_string();
            s.doc.meta.comment = win.get_meta_comment().to_string();
            sync_all_ui(&win, &s);
        });
    }

    // Live Preview simulator callbacks
    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_preview_key_pressed(move |key_or_text, shift, altgr| {
            let code = if key_or_text == "Backspace" || key_or_text == "Enter" {
                key_or_text.as_str()
            } else if let Some(c) = key_code_from_char(key_or_text.as_str()) {
                c
            } else {
                return;
            };
            let mut s = st.borrow_mut();
            let step = s.simulator.process_key(code, shift, altgr);
            if let Some(win) = w.upgrade() {
                win.set_preview_text(SharedString::from(step.text));
                win.set_last_codepoint(SharedString::from(step.codepoints));
                win.set_link_armed(step.link_armed);
            }
        });
    }

    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_preview_edited(move |txt| {
            let mut s = st.borrow_mut();
            s.simulator.sync_text(txt.as_str());
            if let Some(win) = w.upgrade() {
                win.set_last_codepoint(SharedString::default());
                win.set_link_armed(false);
            }
        });
    }

    {
        let w = window.as_weak();
        let st = state.clone();
        window.on_clear_preview(move || {
            let mut s = st.borrow_mut();
            s.simulator.clear();
            if let Some(win) = w.upgrade() {
                win.set_preview_text(SharedString::default());
                win.set_last_codepoint(SharedString::default());
                win.set_link_armed(false);
            }
        });
    }

    window.run()
}
