### A-to-Z English Prompt:

```markdown
# Role & Objective
Act as a Principal Rust Systems Engineer and Slint UI Architect. Build a complete, production-grade, standalone, cross-platform desktop application (`avro-layout-studio`) written in **100% Pure Rust** using the **Slint UI framework**.

This application is a **Dual-Mode Fixed-Layout Bangla Keyboard Studio & Viewer**, uniting the clean, utilitarian simplicity of **OpenBangla Layout Editor (OBK)** (`https://openbangla.org/layout-editor/`), (`https://github.com/OpenBangla/layout-editor`) with the advanced rule-based typing engine and sequence system of **Borno Keyboard Layout Studio** (`https://borno.kbls.codepotro.com/`).

Keep the UI crisp, responsive, lightweight, and strictly utilitarian—**no** bloated animations, drag-and-drop gimmicks, or WebView/Node.js wrappers.

---

# Architectural Constraints & Future `avro-rust` Integration
1. **Modular Cargo Workspace (`avro-layout-studio`):**
   - `crates/layout-core`: **100% pure Rust logic** (zero UI dependencies; uses `serde`, `serde_json`, `regex`).
   - `crates/layout-ui`: Slint desktop application depending on `layout-core`, `slint` (`renderer-skia`), `slint-build`, and `rfd` (native OS file dialogs).
   - This separation is mandatory so `layout-core` and `layout-ui` can later be merged directly into `avro-rust/crates/`.
2. **Zero Legacy Formats:** Do NOT use `.avrolayout` XML, `.avroskin`, `.bmp` bitmaps, or legacy Windows codepages. All layout files and presets must use a unified, versioned **JSON schema (`schema_version: 1`)**.
3. **Bangla Complex Script Shaping:** Configure `slint` with `renderer-skia` and embed `assets/fonts/NotoSansBengali-Regular.ttf` (`default-font-family` / explicit font fallback) so Bengali conjuncts (যুক্তবর্ণ), `্র`, `্য`, `র্`, and vowel signs render identically without clipping or broken shaping on Windows, Linux, and macOS.
4. **Licensing Cleanliness:** Use permissive crates (`MIT`/`Apache-2.0`) in `layout-core` (do not pull GPL-only dependencies into `layout-core`).

---

# Step-by-Step A-to-Z Implementation Specification

## Step 1: Workspace & Build Configuration
Create the repository layout:
```text
avro-layout-studio/
├── Cargo.toml
├── assets/
│   ├── fonts/
│   │   └── NotoSansBengali-Regular.ttf
│   └── presets/
│       ├── probhat.json
│       ├── jatiya.json
│       ├── avro_easy.json
│       ├── borno.json
│       ├── munir_optima.json
│       └── unibijoy.json
└── crates/
    ├── layout-core/
    │   ├── Cargo.toml
    │   └── src/
    │       ├── lib.rs
    │       ├── keys.rs         # ANSI physical key definitions & geometry
    │       ├── schema.rs       # Serde JSON v1 schema
    │       ├── simulator.rs    # Fixed-layout Bengali typing engine
    │       ├── presets.rs      # Embedded JSON presets via include_str!
    │       └── validator.rs    # Validation & sequence conflict detection
    └── layout-ui/
        ├── Cargo.toml
        ├── build.rs
        ├── ui/
        │   ├── theme.slint
        │   ├── widgets.slint
        │   ├── keycap.slint
        │   ├── keyboard_grid.slint
        │   ├── editor_sidebar.slint
        │   ├── live_preview.slint
        │   └── main_window.slint
        └── src/
            ├── main.rs
            └── win32_titlebar.rs
```

In `crates/layout-ui/build.rs`:
- Compile `ui/main_window.slint` using `slint_build::CompilerConfiguration::new().with_style("fluent".into())` (NOT hardcoded `fluent-light`, so `Palette.color-scheme` can dynamically switch between Dark and Light at runtime).

---

## Step 2: Physical Keyboard Model (`layout-core/src/keys.rs`)
Define an immutable ANSI QWERTY keyboard layout model (`PhysicalKey` enum or strongly-typed key descriptor list) covering all 5 rows (`~` to `Ctrl`):
- Every key entry must define:
  - `code`: Canonical identifier (e.g., `"Backquote"`, `"Digit1"`, `"KeyQ"`, `"BracketLeft"`, `"Backslash"`, `"KeyA"`, `"Semicolon"`, `"Quote"`, `"KeyZ"`, `"Comma"`, `"Period"`, `"Slash"`, `"Space"`, etc.).
  - `label_normal`: US base label (e.g., ``"`"``, `"1"`, `"Q"`, `";"`).
  - `label_shift`: US shifted label (e.g., `"~"`, `"!"`, `"Q"`, `":"`).
  - `width_units`: Standard key width multiplier (`1.0`, `1.5`, `1.75`, `2.0`, `2.25`, `6.25` for Space) and `is_modifier: bool` (`Backspace`, `Tab`, `CapsLock`, `Enter`, `ShiftLeft`, `ShiftRight`, `ControlLeft`, `AltLeft`, `AltRight` [AltGr], `ControlRight`).
- Provide helper lookup functions to map Slint `KeyEvent` strings / keycodes to `PhysicalKey`.

---

## Step 3: Unified JSON Schema v1 (`layout-core/src/schema.rs`)
Design `LayoutDocument` with `serde::{Serialize, Deserialize}` combining OBK metadata + Borno rules + 6-layer keymaps + sequence/regex rules:

```json
{
  "schema_version": 1,
  "meta": {
    "id": "jatiya-modern",
    "name": "National (Jatiya)",
    "version": "1.0.0",
    "developer": "Standard",
    "comment": "Bangladesh National Fixed Keyboard Layout"
  },
  "behaviors": {
    "link_key": "KeyG",
    "pre_base_vowel_reordering": true,
    "compound_vowels": true,
    "vowel_composition": true,
    "reph_rule": true,
    "chandrabindu_fix": true
  },
  "trigger_keys": {
    "e_kaar": "KeyC",
    "i_kaar": "KeyD",
    "oi_kaar": "Shift+KeyC",
    "aa_kaar": "KeyF",
    "au_kaar": "Shift+KeyX",
    "reph": "Shift+KeyA",
    "hasanta": "KeyG"
  },
  "keymap": {
    "KeyJ": {
      "normal": "ক",
      "shift": "খ",
      "altgr": "",
      "shift_altgr": "",
      "link_normal": "",
      "link_shift": ""
    }
  },
  "sequences": [
    {
      "keys": ["KeyJ", "KeyG", "Shift+KeyN"],
      "pattern": "",
      "is_regex": false,
      "output": "ক্ষ",
      "comment": "ক + ্ + ষ",
      "enabled": true
    }
  ]
}
```

Requirements for `schema.rs`:
- **6 Mapping Layers per Key:** `normal`, `shift`, `altgr`, `shift_altgr`, `link_normal`, `link_shift`.
- **`KeySequence`:** Support BOTH multi-key sequence lists (`keys: Vec<String>`) AND Borno-style regex replacement rules (`is_regex: bool`, `pattern: String`, `output: String`).
- **`TriggerKeys`:** Allow configuring which keystrokes/characters trigger traditional Jatiya/Borno rules (`e_kaar`, `i_kaar`, `oi_kaar`, `aa_kaar`, `au_kaar`, `reph`, `hasanta`) for visual rule reference and engine normalization.

---

## Step 4: Fixed-Layout Bengali Typing Engine (`layout-core/src/simulator.rs`)
Implement a stateful, deterministic `SimulatorEngine` used by the **Live Preview** sandbox (no naive 1-to-1 lookup!):

1. **Modifier & Link Key State Tracking:**
   - Track `shift`, `altgr`, and `link_key`.
   - Support **Link Key** both as a dead-key prefix (pressing `link_key` arms `link_armed = true` for the next keystroke if that next key has a `link_normal` or `link_shift` mapping; if the next key has no link mapping, emit the link key's `normal` char such as `্` + the next char!) AND while held down.
   - Layer resolution priority:
     - If `link` active & `shift`: `link_shift` -> fallback `link_normal`
     - Else if `link` active: `link_normal`
     - Else if `altgr` & `shift`: `shift_altgr`
     - Else if `altgr`: `altgr`
     - Else if `shift`: `shift`
     - Else: `normal`
2. **Sequence & Regex Engine:**
   - Maintain a rolling buffer of recent keystrokes and the current output `String`.
   - Before/after emitting a key's mapped output:
     - Check enabled non-regex `KeySequence` entries (longest key-sequence match wins). When matched, replace the previously emitted prefix characters from that sequence with `seq.output`.
     - Evaluate enabled `is_regex` rules against the trailing window of the output buffer using `regex::Regex`.
3. **Bengali Orthographic & Reordering Rules (gated by `behaviors`):**
   - **Pre-base Vowel Reordering (`ি U+09BF`, `ে U+09C7`, `ৈ U+09C8`):**
     - When `pre_base_vowel_reordering` is `true`, if the user types `ি`, `ে`, or `ৈ` *before* a consonant (`ক..হ`, `ড়, ঢ়, য়`, `ৎ`), hold it in a pending state (`pending_pre_vowel: Option<char>`) and display a subtle preview or commit it **after** the following consonant (and if that consonant is joined by `্` Hasanta to another consonant, keep moving the pre-base vowel sign to the end of the consonant cluster!).
   - **Compound Vowels (`compound_vowels`):**
     - `ে` (`U+09C7`) + `া` (`U+09BE`) -> `ো` (`U+09CB`)
     - `ে` (`U+09C7`) + `ৗ` (`U+09D7`) -> `ৌ` (`U+09CC`)
   - **Vowel Composition (`vowel_composition`):**
     - Normalize split vowel combinations (e.g., `অ + া -> আ` or trigger-key driven vowel synthesis when enabled).
   - **Reph Rule (`reph_rule`):**
     - When `র্` (`U+09B0 + U+09CD`) is typed immediately *after* a base consonant or consonant cluster in traditional fixed layouts, automatically reposition `র্` **before** that consonant cluster in Unicode memory (e.g., `ক + র্ -> র্ক`).
   - **Chandrabindu Fix (`chandrabindu_fix`):**
     - Ensure `ঁ` (`U+0981`) always follows any attached vowel sign (`া..ৌ`, `ৗ`, `ং`, etc.) rather than sitting between the consonant and the vowel sign (e.g., `ক + ঁ + া -> কাঁ`).
4. **Control Keys:**
   - Handle `Backspace` cleanly (clear pending pre-base vowel first if present, otherwise pop the last Unicode scalar/grapheme cleanly), `Space`, and `Enter`.
   - Expose `process_key(&mut self, key_code: &str, shift: bool, altgr: bool) -> EngineStepResult` returning the updated text, last resolved character + Unicode codepoint (`U+XXXX`), and whether the Link Key is currently armed.

---

## Step 5: Bundled Presets & Validator (`presets.rs` & `validator.rs`)
1. Create 6 complete, accurate JSON presets in `assets/presets/` and embed them via `include_str!`:
   - `probhat.json` (Probhat)
   - `jatiya.json` (National / Jatiya with `Link Key`, `Reph`, and `Pre-base Vowel Reordering` enabled)
   - `avro_easy.json` (Avro Easy)
   - `borno.json` (Borno Fixed)
   - `munir_optima.json` (Munir Optima)
   - `unibijoy.json` (UniBijoy)
2. Implement `validator.rs`:
   - Enforce non-empty `meta.name` before saving.
   - Detect duplicate/conflicting `KeySequence` key combinations.
   - Validate `is_regex` patterns with `regex::Regex::new` and return clear per-item error messages without panicking.

---

## Step 6: Slint UI Design & Engineering Rules (`crates/layout-ui/ui/`)
Build a clean, utilitarian Fluent UI adhering strictly to these Slint layout & rendering best practices:
- **Theme Engine (`theme.slint`):**
  - Global `AppTheme` supporting `0 = Auto (System)`, `1 = Light`, `2 = Dark` synced with `Palette.color-scheme` (`ColorScheme.unknown` / `light` / `dark`).
  - High-contrast tokens:
    - Light: window `#f3f3f3`, card `#ffffff`, border `#e5e5e5`, text `#1a1a1a`, secondary `#5c5c5c`, accent `#0067c0` (fg `#ffffff`).
    - Dark: window `#1c1c1c`, card `#252525`, border `#383838`, text `#ffffff`, secondary `#d1d1d6`, control border `#555555`, accent `#4cc2ff` (fg `#000000`).
  - Expose `callback titlebar-theme-changed(bool)` + `changed is-dark` to update the native OS title bar on Windows.
- **Slint Layout & Visual Guardrails (`widgets.slint`):**
  - Always specify explicit `x` and `y` on manually positioned child `Rectangle`s (never omit `x` or `y`, or Slint will auto-center them!).
  - Custom `FluentGroupBox` must bind `height: layout.preferred-height;` and leave `padding-top >= 26px` below a `16px` floating title at `y: 0px`.
  - Use crisp **Vector `Path`** checkmarks inside custom `FluentCheck` (never blurry `"✓"` text glyphs) and clean `14x14` `FluentRadio` supporting multi-line `word-wrap`.
  - `ScrollView` inner `VerticalLayout` must have `padding-right: 18px;` so the scrollbar never overlaps cards or clips buttons.
- **Keycap Component (`keycap.slint`):**
  - Displays physical US key label (top-left, small muted), active layer Bengali glyph (center, bold, `Noto Sans Bengali`, 16–18px), and subtle corner hints for `Shift` / `AltGr` / `Link` mappings.
  - Distinct visual states: Normal, Hovered, Selected (Editor Mode accent outline), Physically Pressed (Viewer Mode live highlight), and Link-Key indicator badge.
- **Main Window (`main_window.slint`):**
  - **Top Toolbar:**
    - `New (Blank)` button | `From Examples` preset dropdown (`Avro Easy`, `Borno`, `Munir Optima`, `National (Jatiya)`, `Probhat`, `UniBijoy`) | `Open` (`Ctrl+O`) | `Save` (`Ctrl+S`, disabled/warned if `meta.name` empty)
    - Segmented mode toggle: `[ Viewer Mode | Editor Mode ]`
    - Active Layer tabs: `Normal`, `Shift`, `AltGr`, `Shift+AltGr`, `Link+Normal`, `Link+Shift` + quick `AltGr` toggle (`Alt+G`)
    - Theme selector (`Auto` / `Light` / `Dark`)
  - **Center Interactive Keyboard (`keyboard_grid.slint`):**
    - Scaled 5-row ANSI keyboard. Clicking a key in Editor Mode selects it (`Esc` deselects); clicking `Alt Gr` key toggles `AltGr` layer (OBK behavior).
  - **Right Sidebar (`editor_sidebar.slint` — visible ONLY in Editor Mode):**
    - Tabbed into 4 crisp panels so nothing feels cramped:
      1. **Key Edit:** Selected key header, 6 layer inputs (`Normal`, `Shift`, `AltGr`, `Shift+AltGr`, `Link+Normal`, `Link+Shift`) with live `Character Preview` cards (`"Empty"` badge when blank), `Done` / `Clear` buttons, plus clickable **Bengali Helpers & Special Characters** palette (`্`, `্য`, `্র`, `ৎ`, `ং`, `ঃ`, `ঁ`, `া`, `ি`, `ী`, `ু`, `ূ`, `ৃ`, `ে`, `ৈ`, `ো`, `ৌ`, `ZWNJ U+200C`, `ZWJ U+200D`) that inserts into whichever layer input is currently focused/active.
      2. **Sequences:** `+ Add Sequence` button, `[ ] Hide single keys` checkbox, filter input, scrollable list showing `Keys / Regex` badge, `Output`, `Comment`, `Toggle Regex`, `Edit`, `Delete (✕)`.
      3. **Rules & Triggers:** `Link Key` selector dropdown, 5 `Layout Behaviors` checkboxes, and **Traditional & Default Trigger Keys** mapper (`e-kaar`, `i-kaar`, `oi-kaar`, `aa-kaar`, `au-kaar`, `Reph`, `Hasanta`) with live example previews (`ক + c → কে`).
      4. **Metadata & Shortcuts:** `Layout Name *`, `Version`, `Developer`, `Comment`, validation status, and shortcut reference (`Alt+G`, `Tab`, `Ctrl+S`, `Ctrl+O`, `Esc`).
  - **Viewer Mode Inspector Strip (visible ONLY in Viewer Mode):**
    - Shows the last pressed physical key, active layer, `Link Key` armed state, mapped character, and Unicode codepoint (e.g., `KeyJ [Normal] → ক (U+0995)`).
  - **Bottom Live Preview Sandbox (`live_preview.slint`):**
    - Typing test area powered directly by `SimulatorEngine` with `Clear`, `Copy`, active rule badges, and real-time Unicode codepoint inspector.

---

## Step 7: Rust Backend & OS Integration (`crates/layout-ui/src/`)
- **`main.rs`:**
  - Wire all Slint callbacks to `AppState` (`LayoutDocument`, `SimulatorEngine`, dirty flag, currently focused layer field index).
  - Use `rfd::FileDialog` (filter `*.json`) for Open/Save with validation feedback before writing.
  - Handle global window `KeyPressed` / `KeyReleased` events via Slint `FocusScope`:
    - In **Viewer Mode**: highlight pressed virtual keycaps in real time, dynamically switch displayed layer while `Shift` / `AltGr` / `Link Key` is held, and update the Viewer Inspector strip.
    - Handle shortcuts: `Ctrl+S` (Save), `Ctrl+O` (Open), `Alt+G` (Toggle AltGr), `Tab` (Cycle layers when not typing in a text field), `Esc` (Deselect key).
    - When the Live Preview input box is focused, intercept keystrokes and pass them through `SimulatorEngine` so every Bengali rule & sequence executes live.
- **`win32_titlebar.rs`:**
  - On Windows (`#[cfg(target_os = "windows")]`), hook `AppTheme::on_titlebar_theme_changed` and initial `show()` using `EnumWindows` + `GetCurrentProcessId` + `DwmSetWindowAttribute` (`DWMWA_USE_IMMERSIVE_DARK_MODE = 20`, fallback `19`) + `SetWindowPos(SWP_FRAMECHANGED)` so the native OS title bar dynamically switches between Light and Dark alongside the app theme.

---

# Verification & Testing Requirements (Do Not Skip)
After generating the code, write and run comprehensive unit tests in `crates/layout-core` covering:
1. JSON round-trip serialization & schema v1 deserialization for all 6 bundled presets.
2. Pre-base vowel reordering (`ি` before `ক` -> `কি`, and `ি` before conjunct `ক্খ` -> `ক্খি`).
3. Compound vowels (`ে + া -> ো`, `ে + ৗ -> ৌ`).
4. Reph repositioning (`ক + র্ -> র্ক`).
5. Chandrabindu ordering (`ক + ঁ + া -> কাঁ`).
6. Link key layer resolution & fallback, multi-key `KeySequence` replacement, and `is_regex` rule evaluation.
7. Validation checks (empty layout name rejected on save, invalid regex caught, duplicate sequences flagged).

Verify the entire workspace passes `cargo check --workspace`, `cargo test --workspace`, and `cargo clippy --workspace --all-targets -- -D warnings`. Provide the complete, compilable codebase with zero `todo!()` placeholders.
```

