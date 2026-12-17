PROJECT_BLUEPRINT.md
# Project Blueprint: Bangla Keyboard Layout Studio & Viewer (Pure Rust + Slint)

## 1. Executive Summary & Vision
This project is a **standalone, cross-platform desktop application** (Windows, Linux, macOS) written in **100% Pure Rust** using the **Slint UI framework**. 

It serves as a **Dual-Mode (Viewer + Editor) Fixed-Layout Bangla Keyboard Studio**, uniting the clean simplicity of **OpenBangla Layout Editor (OBK)** with the advanced rule-based typing engine of **Borno Keyboard Layout Studio**.

### Long-Term Integration Goal (`avro-rust`)
- **Phase 1 (Current Repo):** Build, test, and refine this application as an independent, standalone repository.
- **Phase 2 (Future Merge):** Once all features are complete and battle-tested, its modular crates (`layout-core` and `layout-ui`) will be integrated directly into the main [`avro-rust`](https://github.com) IME project (specifically fulfilling Phase 3 `avro-ui` and layout management).

---

## 2. Key Architectural Decisions (Context & Constraints)
To align with the modernization of `avro-rust`, the following strict architectural rules apply:

1. **Zero Legacy Formats:** Completely discard legacy Delphi-era Avro formats (`.avrolayout` XML, `.avroskin`, `.bmp` bitmaps, and legacy codepages). Everything must use a **modern, strongly-typed JSON schema** (`serde` + `serde_json`).
2. **Pure Rust Stack (No WebView/Node.js):** Do not use Tauri, Electron, or web wrappers. Use **Slint** so the application compiles into a lightweight, fast, dependency-free native binary.
3. **Utilitarian & Lightweight UI:** Keep the interface clean, functional, and responsive like OBK and Borno Studio. **Avoid** heavy animations, drag-and-drop mechanics, or bloated visual effects.
4. **Complex Bengali Text Shaping:** Enable Slint's **`renderer-skia`** backend and bundle/configure a clean Bengali font (e.g., *Noto Sans Bengali*) so conjuncts (যুক্তবর্ণ) and vowel signs (কার-ফলা) render without visual glitches across all OS platforms.
5. **Scope (Fixed Layouts Only):** Focus exclusively on **Fixed Keyboard Layouts** (e.g., Probhat, Jatiyo, UniBijoy, Munir). Phonetic grammar rules are out of scope for this tool.

---

## 3. Unified Feature Specification (OBK + Borno Studio)

### Mode 1: Layout Viewer Mode (Read-Only & Live Keystroke Inspection)
- **Clean View:** Hides all editing panels, metadata forms, and rule toggles.
- **Interactive Visual Keyboard:** Displays the active layout clearly.
- **Real-Time Hardware Sync:** Pressing keys on the user's physical keyboard highlights the corresponding virtual keycap in real time. Holding `Shift`, `AltGr`, or the `Link Key` dynamically switches the displayed character layer so users can visually learn the layout.
- **Preset Switcher (`From Examples`):** Quick dropdown to preview bundled JSON presets (Probhat, Jatiyo, UniBijoy).

### Mode 2: Layout Editor Mode (Full Studio)
Combines every essential feature from both reference editors:

| Feature Area | From OpenBangla (OBK) | From Borno Layout Studio | Combined Implementation |
| :--- | :--- | :--- | :--- |
| **Key Layers** | `Normal`, `Shift`, `AltGr`, `Shift+AltGr` | `Link + Normal`, `Link + Shift` (with custom Link Key) | 6 layers per physical key + layer switcher tabs & shortcuts |
| **Key Editing** | Click key to edit, `Esc` to deselect, Special Characters list | Click key to map Bangla characters | Key inspector panel + clickable Bengali helper palette (`্`, `্য`, `্র`, `ৎ`, `ং`, `ঃ`, `ঁ`, ZWNJ, ZWJ, vowel signs) |
| **Sequences** | Single-key mapping only | `+ Add sequence`, `Hide single keys` filter | Multi-key sequence table (e.g., `KeyK + KeyG + KeyS` -> `ক্ষ`) with add/edit/delete & conflict warnings |
| **Engine Rules** | None | Toggles: *Compound Vowels, Vowel Composition, Reph Rule, Chandrabindu Fix, Pre-base Vowel Reordering* | Boolean rule toggles + configurable `Link Key` selector (default: `KeyG`) |
| **Live Testing** | None (external testing required) | Built-in **Live Preview** typing area | Integrated `SimulatorEngine` at the bottom of the window to type & test rules in real time |
| **Metadata & File I/O** | Name*, Version, Developer, Comment, `New`, `Open`, `Save` | `New Layout`, `Import`, `Download` | Native OS file dialogs (`rfd` crate) reading/writing modern `.json` layout files |

### Keyboard Shortcuts
- `Ctrl + S`: Save layout to `.json`
- `Ctrl + O`: Open `.json` layout file
- `Alt + G`: Toggle `AltGr` layer
- `Tab`: Cycle active key layer (`Normal` -> `Shift` -> `AltGr` -> `Shift+AltGr` -> `Link+Normal` -> `Link+Shift`)
- `Esc`: Deselect currently selected key

---

## 4. Modular Repository Structure
Structure the workspace cleanly so `layout-core` and `layout-ui` can later be moved into `avro-rust/crates/`:

```text
avro-layout-studio/
├── Cargo.toml                  # Workspace root
├── PROJECT_BLUEPRINT.md        # This specification file
├── assets/
│   ├── fonts/
│   │   └── NotoSansBengali-Regular.ttf
│   └── presets/
│       ├── probhat.json
│       ├── jatiyo.json
│       └── unibijoy.json
└── crates/
    ├── layout-core/            # Pure Rust logic (Zero UI dependencies)
    │   ├── Cargo.toml
    │   └── src/
    │       ├── lib.rs
    │       ├── schema.rs       # Serde JSON structs (LayoutDocument, KeyMapping, etc.)
    │       ├── simulator.rs    # Fixed-layout typing engine for Live Preview
    │       ├── presets.rs      # Embedded default JSON presets
    │       └── validator.rs    # Duplicate sequence & missing metadata checks
    └── layout-ui/              # Slint Desktop Application
        ├── Cargo.toml          # Depends on layout-core, slint (renderer-skia), rfd
        ├── build.rs            # Slint compiler setup
        ├── ui/
        │   ├── main_window.slint
        │   ├── theme.slint         # Light/Dark color tokens
        │   ├── keycap.slint        # Reusable keycap component
        │   ├── keyboard_grid.slint # ANSI QWERTY layout rows
        │   ├── editor_sidebar.slint# Key editor, helpers, sequences, rules, metadata
        │   └── live_preview.slint  # Bottom typing test sandbox
        └── src/
            └── main.rs             # App state, Slint callbacks, physical key listener
```

---

## 5. Modern JSON Layout Schema (`schema.rs` Target)
Every layout file must conform to this unified JSON structure:

```json
{
  "schema_version": 1,
  "meta": {
    "id": "probhat-modern",
    "name": "Probhat",
    "version": "1.0.0",
    "developer": "Rasel Rahman",
    "comment": "Modern JSON fixed layout"
  },
  "behaviors": {
    "link_key": "KeyG",
    "pre_base_vowel_reordering": true,
    "compound_vowels": true,
    "vowel_composition": true,
    "reph_rule": true,
    "chandrabindu_fix": true
  },
  "keymap": {
    "KeyK": {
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
      "keys": ["KeyK", "KeyG", "KeyS"],
      "output": "ক্ষ",
      "comment": "ক + ্ + ষ"
    }
  ]
}
```

---

## 6. Step-by-Step A-to-Z Execution Roadmap

### Step 1: Workspace Initialization
- Create the Cargo workspace (`avro-layout-studio`) with `crates/layout-core` and `crates/layout-ui`.
- Configure `slint = { version = "1.9", features = ["renderer-skia"] }` and `slint-build` in `layout-ui`.
- Embed `NotoSansBengali-Regular.ttf` so Bengali text renders identically on Windows, Linux, and macOS.

### Step 2: Build `layout-core` (Data Models & Presets)
- Implement `LayoutDocument`, `LayoutMeta`, `LayoutBehaviors`, `KeyMapping`, and `KeySequence` in `schema.rs` using `serde`.
- Implement validation logic (ensure `meta.name` is non-empty before saving; detect conflicting key sequences).
- Create valid JSON preset files for **Probhat**, **Jatiyo**, and **UniBijoy** and embed them via `include_str!`.

### Step 3: Build `SimulatorEngine` in `layout-core`
- Implement a stateful fixed-layout processor for the **Live Preview** box:
  - Track modifier states (`Shift`, `AltGr`, and active `Link Key` state).
  - Resolve multi-key `sequences` buffer before falling back to single-key mappings.
  - Apply Bengali orthographic rules when enabled in `behaviors`:
    - **Pre-base Vowel Reordering:** Move `ি` (`U+09BF`), `ে` (`U+09C7`), `ৈ` (`U+09C8`) typed before a consonant to appear after the consonant in Unicode memory.
    - **Compound Vowels:** Combine `ে` + `া` -> `ো` (`U+09CB`) and `ে` + `ৗ` -> `ৌ` (`U+09CC`).
    - **Reph Rule:** Automatically reposition `র্` (`U+09B0` + `U+09CD`) before the base consonant cluster.
    - **Chandrabindu Fix:** Place `ঁ` (`U+0981`) after any attached vowel sign.

### Step 4: Build Slint UI Components (`crates/layout-ui/ui/`)
- **`theme.slint`:** Clean Light and Dark mode color palettes with high contrast for Bengali glyphs.
- **`keycap.slint`:** Render primary active-layer character in the center, physical key label top-left, and secondary layer hints in subtle corners. Support selected, hovered, and physical-pressed highlight states.
- **`keyboard_grid.slint`:** Standard 5-row QWERTY keyboard (`~` to `/`, Backspace, Tab, Enter, Shift, Space, AltGr).
- **`editor_sidebar.slint`:** Tabbed or collapsible panels for:
  1. *Key Mapping & Bengali Helper Buttons*
  2. *Key Sequences (`+ Add Sequence`, `Hide single keys`)*
  3. *Layout Behaviors & Link Key*
  4. *Layout Metadata (`Name *`, `Version`, `Developer`, `Comment`)*
- **`live_preview.slint`:** Bottom text box with a `Clear` button and active rule indicator.
- **`main_window.slint`:** Top toolbar (`New`, `Presets`, `Open`, `Save`, `Viewer / Editor` mode toggle, `Layer` tabs, `Theme` toggle), center keyboard, conditional right sidebar, and bottom Live Preview.

### Step 5: Wire Rust Backend & UI (`main.rs`)
- Connect Slint callbacks to `LayoutDocument` state updates.
Use code with caution.
• Integrate rfd::FileDialog for native Open (.json) and Save (.json) dialogs.
• Hook global window key events (KeyPressed / KeyReleased) to highlight virtual keys in Viewer Mode and handle shortcuts (Ctrl+S, Ctrl+O, Alt+G, Tab, Esc).
• Route keystrokes inside the Live Preview widget through SimulatorEngine.

Step 6: Testing & Future avro-rust Integration

• Verify all presets load, edit, simulate Bengali rules accurately, and save cleanly to .json.
• Future Merge Step: Move crates/layout-core and crates/layout-ui into avro-rust/crates/, replace SimulatorEngine in Live Preview with avro-core::Session directly if desired, and point avro-tsf / avro-ibus / avro-macos to read the new .json layouts.

---
