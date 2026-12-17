use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct PhysicalKey {
    pub code: &'static str,
    pub label_normal: &'static str,
    pub label_shift: &'static str,
    pub width_units: f32,
    pub is_modifier: bool,
    pub row: u8,
}

pub const ROW_0: &[PhysicalKey] = &[
    PhysicalKey { code: "Backquote", label_normal: "`", label_shift: "~", width_units: 1.0, is_modifier: false, row: 0 },
    PhysicalKey { code: "Digit1", label_normal: "1", label_shift: "!", width_units: 1.0, is_modifier: false, row: 0 },
    PhysicalKey { code: "Digit2", label_normal: "2", label_shift: "@", width_units: 1.0, is_modifier: false, row: 0 },
    PhysicalKey { code: "Digit3", label_normal: "3", label_shift: "#", width_units: 1.0, is_modifier: false, row: 0 },
    PhysicalKey { code: "Digit4", label_normal: "4", label_shift: "$", width_units: 1.0, is_modifier: false, row: 0 },
    PhysicalKey { code: "Digit5", label_normal: "5", label_shift: "%", width_units: 1.0, is_modifier: false, row: 0 },
    PhysicalKey { code: "Digit6", label_normal: "6", label_shift: "^", width_units: 1.0, is_modifier: false, row: 0 },
    PhysicalKey { code: "Digit7", label_normal: "7", label_shift: "&", width_units: 1.0, is_modifier: false, row: 0 },
    PhysicalKey { code: "Digit8", label_normal: "8", label_shift: "*", width_units: 1.0, is_modifier: false, row: 0 },
    PhysicalKey { code: "Digit9", label_normal: "9", label_shift: "(", width_units: 1.0, is_modifier: false, row: 0 },
    PhysicalKey { code: "Digit0", label_normal: "0", label_shift: ")", width_units: 1.0, is_modifier: false, row: 0 },
    PhysicalKey { code: "Minus", label_normal: "-", label_shift: "_", width_units: 1.0, is_modifier: false, row: 0 },
    PhysicalKey { code: "Equal", label_normal: "=", label_shift: "+", width_units: 1.0, is_modifier: false, row: 0 },
    PhysicalKey { code: "Backspace", label_normal: "Backspace", label_shift: "Backspace", width_units: 2.0, is_modifier: true, row: 0 },
];

pub const ROW_1: &[PhysicalKey] = &[
    PhysicalKey { code: "Tab", label_normal: "Tab", label_shift: "Tab", width_units: 1.5, is_modifier: true, row: 1 },
    PhysicalKey { code: "KeyQ", label_normal: "Q", label_shift: "Q", width_units: 1.0, is_modifier: false, row: 1 },
    PhysicalKey { code: "KeyW", label_normal: "W", label_shift: "W", width_units: 1.0, is_modifier: false, row: 1 },
    PhysicalKey { code: "KeyE", label_normal: "E", label_shift: "E", width_units: 1.0, is_modifier: false, row: 1 },
    PhysicalKey { code: "KeyR", label_normal: "R", label_shift: "R", width_units: 1.0, is_modifier: false, row: 1 },
    PhysicalKey { code: "KeyT", label_normal: "T", label_shift: "T", width_units: 1.0, is_modifier: false, row: 1 },
    PhysicalKey { code: "KeyY", label_normal: "Y", label_shift: "Y", width_units: 1.0, is_modifier: false, row: 1 },
    PhysicalKey { code: "KeyU", label_normal: "U", label_shift: "U", width_units: 1.0, is_modifier: false, row: 1 },
    PhysicalKey { code: "KeyI", label_normal: "I", label_shift: "I", width_units: 1.0, is_modifier: false, row: 1 },
    PhysicalKey { code: "KeyO", label_normal: "O", label_shift: "O", width_units: 1.0, is_modifier: false, row: 1 },
    PhysicalKey { code: "KeyP", label_normal: "P", label_shift: "P", width_units: 1.0, is_modifier: false, row: 1 },
    PhysicalKey { code: "BracketLeft", label_normal: "[", label_shift: "{", width_units: 1.0, is_modifier: false, row: 1 },
    PhysicalKey { code: "BracketRight", label_normal: "]", label_shift: "}", width_units: 1.0, is_modifier: false, row: 1 },
    PhysicalKey { code: "Backslash", label_normal: "\\", label_shift: "|", width_units: 1.5, is_modifier: false, row: 1 },
];

pub const ROW_2: &[PhysicalKey] = &[
    PhysicalKey { code: "CapsLock", label_normal: "Caps Lock", label_shift: "Caps Lock", width_units: 1.75, is_modifier: true, row: 2 },
    PhysicalKey { code: "KeyA", label_normal: "A", label_shift: "A", width_units: 1.0, is_modifier: false, row: 2 },
    PhysicalKey { code: "KeyS", label_normal: "S", label_shift: "S", width_units: 1.0, is_modifier: false, row: 2 },
    PhysicalKey { code: "KeyD", label_normal: "D", label_shift: "D", width_units: 1.0, is_modifier: false, row: 2 },
    PhysicalKey { code: "KeyF", label_normal: "F", label_shift: "F", width_units: 1.0, is_modifier: false, row: 2 },
    PhysicalKey { code: "KeyG", label_normal: "G", label_shift: "G", width_units: 1.0, is_modifier: false, row: 2 },
    PhysicalKey { code: "KeyH", label_normal: "H", label_shift: "H", width_units: 1.0, is_modifier: false, row: 2 },
    PhysicalKey { code: "KeyJ", label_normal: "J", label_shift: "J", width_units: 1.0, is_modifier: false, row: 2 },
    PhysicalKey { code: "KeyK", label_normal: "K", label_shift: "K", width_units: 1.0, is_modifier: false, row: 2 },
    PhysicalKey { code: "KeyL", label_normal: "L", label_shift: "L", width_units: 1.0, is_modifier: false, row: 2 },
    PhysicalKey { code: "Semicolon", label_normal: ";", label_shift: ":", width_units: 1.0, is_modifier: false, row: 2 },
    PhysicalKey { code: "Quote", label_normal: "'", label_shift: "\"", width_units: 1.0, is_modifier: false, row: 2 },
    PhysicalKey { code: "Enter", label_normal: "Enter", label_shift: "Enter", width_units: 2.25, is_modifier: true, row: 2 },
];

pub const ROW_3: &[PhysicalKey] = &[
    PhysicalKey { code: "ShiftLeft", label_normal: "Shift", label_shift: "Shift", width_units: 2.25, is_modifier: true, row: 3 },
    PhysicalKey { code: "KeyZ", label_normal: "Z", label_shift: "Z", width_units: 1.0, is_modifier: false, row: 3 },
    PhysicalKey { code: "KeyX", label_normal: "X", label_shift: "X", width_units: 1.0, is_modifier: false, row: 3 },
    PhysicalKey { code: "KeyC", label_normal: "C", label_shift: "C", width_units: 1.0, is_modifier: false, row: 3 },
    PhysicalKey { code: "KeyV", label_normal: "V", label_shift: "V", width_units: 1.0, is_modifier: false, row: 3 },
    PhysicalKey { code: "KeyB", label_normal: "B", label_shift: "B", width_units: 1.0, is_modifier: false, row: 3 },
    PhysicalKey { code: "KeyN", label_normal: "N", label_shift: "N", width_units: 1.0, is_modifier: false, row: 3 },
    PhysicalKey { code: "KeyM", label_normal: "M", label_shift: "M", width_units: 1.0, is_modifier: false, row: 3 },
    PhysicalKey { code: "Comma", label_normal: ",", label_shift: "<", width_units: 1.0, is_modifier: false, row: 3 },
    PhysicalKey { code: "Period", label_normal: ".", label_shift: ">", width_units: 1.0, is_modifier: false, row: 3 },
    PhysicalKey { code: "Slash", label_normal: "/", label_shift: "?", width_units: 1.0, is_modifier: false, row: 3 },
    PhysicalKey { code: "ShiftRight", label_normal: "Shift", label_shift: "Shift", width_units: 2.75, is_modifier: true, row: 3 },
];

pub const ROW_4: &[PhysicalKey] = &[
    PhysicalKey { code: "ControlLeft", label_normal: "Ctrl", label_shift: "Ctrl", width_units: 1.45, is_modifier: true, row: 4 },
    PhysicalKey { code: "MetaLeft", label_normal: "", label_shift: "", width_units: 0.95, is_modifier: true, row: 4 },
    PhysicalKey { code: "AltLeft", label_normal: "Alt", label_shift: "Alt", width_units: 1.45, is_modifier: true, row: 4 },
    PhysicalKey { code: "Space", label_normal: "", label_shift: "", width_units: 5.9, is_modifier: true, row: 4 },
    PhysicalKey { code: "AltRight", label_normal: "Alt Gr", label_shift: "Alt Gr", width_units: 1.55, is_modifier: true, row: 4 },
    PhysicalKey { code: "MetaRight", label_normal: "", label_shift: "", width_units: 0.95, is_modifier: true, row: 4 },
    PhysicalKey { code: "ContextMenu", label_normal: "", label_shift: "", width_units: 1.15, is_modifier: true, row: 4 },
    PhysicalKey { code: "ControlRight", label_normal: "Ctrl", label_shift: "Ctrl", width_units: 1.6, is_modifier: true, row: 4 },
];

pub fn all_rows() -> [&'static [PhysicalKey]; 5] {
    [ROW_0, ROW_1, ROW_2, ROW_3, ROW_4]
}

pub fn mappable_keys() -> Vec<PhysicalKey> {
    all_rows()
        .into_iter()
        .flatten()
        .copied()
        .filter(|k| !k.is_modifier)
        .collect()
}

pub fn find_key(code: &str) -> Option<PhysicalKey> {
    all_rows()
        .into_iter()
        .flatten()
        .copied()
        .find(|k| k.code == code)
}

/// Maps a Slint character / key string to a canonical ANSI PhysicalKey code.
pub fn key_code_from_char(text: &str) -> Option<&'static str> {
    let ch = text.chars().next()?;
    let code = match ch {
        '`' | '~' => "Backquote",
        '1' | '!' => "Digit1",
        '2' | '@' => "Digit2",
        '3' | '#' => "Digit3",
        '4' | '$' => "Digit4",
        '5' | '%' => "Digit5",
        '6' | '^' => "Digit6",
        '7' | '&' => "Digit7",
        '8' | '*' => "Digit8",
        '9' | '(' => "Digit9",
        '0' | ')' => "Digit0",
        '-' | '_' => "Minus",
        '=' | '+' => "Equal",
        'q' | 'Q' => "KeyQ",
        'w' | 'W' => "KeyW",
        'e' | 'E' => "KeyE",
        'r' | 'R' => "KeyR",
        't' | 'T' => "KeyT",
        'y' | 'Y' => "KeyY",
        'u' | 'U' => "KeyU",
        'i' | 'I' => "KeyI",
        'o' | 'O' => "KeyO",
        'p' | 'P' => "KeyP",
        '[' | '{' => "BracketLeft",
        ']' | '}' => "BracketRight",
        '\\' | '|' => "Backslash",
        'a' | 'A' => "KeyA",
        's' | 'S' => "KeyS",
        'd' | 'D' => "KeyD",
        'f' | 'F' => "KeyF",
        'g' | 'G' => "KeyG",
        'h' | 'H' => "KeyH",
        'j' | 'J' => "KeyJ",
        'k' | 'K' => "KeyK",
        'l' | 'L' => "KeyL",
        ';' | ':' => "Semicolon",
        '\'' | '"' => "Quote",
        'z' | 'Z' => "KeyZ",
        'x' | 'X' => "KeyX",
        'c' | 'C' => "KeyC",
        'v' | 'V' => "KeyV",
        'b' | 'B' => "KeyB",
        'n' | 'N' => "KeyN",
        'm' | 'M' => "KeyM",
        ',' | '<' => "Comma",
        '.' | '>' => "Period",
        '/' | '?' => "Slash",
        ' ' => "Space",
        _ => return None,
    };
    Some(code)
}
