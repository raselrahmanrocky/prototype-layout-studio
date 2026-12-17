ai instruction prompt for keyboard layout editor & viewer

markdown
# Role & Objective
Act as an expert Rust systems programmer and Slint GUI architect. I want you to design and build a **standalone, cross-platform desktop application** in **100% Pure Rust using the Slint UI framework**. 

This application will serve as a **Dual-Mode Bangla Keyboard Layout Studio & Viewer**, combining the clean simplicity of the **OpenBangla Layout Editor (OBK)** with the advanced fixed-layout rule engine of **Borno Keyboard Layout Studio**. 

Keep the UI clean, functional, lightweight, and utilitarian (similar to OBK and Borno Studio)—**do not** add heavy animations, drag-and-drop mechanics, or bloated visual effects.

---

# Architectural Constraints & Future Integration
1. **Standalone Repository Ready:** Structure this as a clean Cargo workspace or modular crate (`layout-core` for data models/rules/serialization + `layout-ui` for the Slint desktop app) so that once completed, I can seamlessly drop `layout-core` and `layout-ui` directly into my main Rust IME engine (`avro-rust`) without rewriting logic.
2. **Modern Data Format (Zero Legacy):** Do NOT use legacy `.avrolayout` XML, `.avroskin`, `.bmp`, or Delphi codepages. Use a clean, modern, strongly-typed **JSON schema** (`serde` + `serde_json`) for saving, loading, and bundling built-in preset layouts (e.g., Probhat, Jatiyo, UniBijoy).
3. **Bangla Complex Text Rendering:** Configure Slint to use the **Skia renderer** (`renderer-skia` feature) so Bengali conjuncts (যুক্তবর্ণ) and vowel signs (কার-ফলা) render accurately across Windows, Linux, and macOS. Bundle or configure a clean fallback for a standard Bengali font (like *Noto Sans Bengali*).

---

# Core Functional Requirements

## 1. Dual Mode: Viewer Mode vs. Editor Mode
Include a clean top-bar toggle (`Viewer Mode` | `Editor Mode`):
- **Viewer Mode:**
  - Hides all editing sidebars, rule panels, and sequence builders.
  - Displays a clean, read-only virtual keyboard map showing the active layout.
  - Supports physical keyboard listening: pressing keys on the physical keyboard highlights the corresponding virtual keycap in real time, and holding `Shift`, `AltGr`, or the configured `Link Key` dynamically switches the displayed layer on the virtual keyboard.
  - Includes a quick preset dropdown (`From Examples`) to switch between bundled layouts.
- **Editor Mode:**
  - Unlocks the full layout editing suite combining OpenBangla and Borno features.

## 2. Combined Feature Set (OBK + Borno Studio)

### A. Multi-Layer Key Mapping (OBK + Borno)
Support 6 distinct mapping layers per physical key:
1. `Normal`
2. `Shift`
3. `AltGr` (Toggleable via UI button or `Alt+G` shortcut, like OBK)
4. `Shift + AltGr`
5. `Link + Normal` (Triggered by a configurable `Link Key`, e.g., `KeyG` / হসন্ত, like Borno Studio)
6. `Link + Shift`

### B. Virtual Keyboard & Key Editing (OBK Style)
- Standard QWERTY ANSI physical key layout grid (`~` to `/`, plus number row and punctuation keys).
- Each visual keycap should clearly display the primary active layer character in the center, and subtle corner hints for `Normal`, `Shift`, and `AltGr/Link` characters.
- Clicking a key selects it (with `Esc` shortcut to deselect) and opens its character fields in the right-hand **Edit Layout Key** panel.
- Include a clickable **Special Characters & Bengali Helpers** palette in the editor panel (e.g., Hasanta `্`, Ya-phala `্য`, Ra-phala `্র`, Khanda Ta `ৎ`, Anusvara `ং`, Visarga `ঃ`, Chandrabindu `ঁ`, ZWNJ, ZWJ, and common vowel signs `া, ি, ী, ু, ূ, ৃ, ে, ৈ, ো, ৌ`). Clicking any helper inserts it into the currently focused key mapping input box.

### C. Key Sequences (Borno Studio Style)
- Provide a **Key Sequences** panel (`+ Add Sequence`) where users can map multi-key combinations (e.g., `["KeyK", "KeyG", "KeyS"]` -> `"ক্ষ"`) to specific Bengali conjuncts or strings.
- Include a checkbox to `Hide single keys` / filter sequences, and allow editing or deleting existing sequences.

### D. Layout Behaviors & Rules Engine (Borno Studio Style)
Include a **Layout Settings & Behaviors** panel with boolean toggles and configuration:
- **Link Key Selector:** Dropdown/input to choose which physical key acts as the `Link Key` (default: `KeyG`).
- **Behavior Toggles (Checkboxes):**
  - `[x] Pre-base Vowel Reordering` (automatically reorders `ি, ে, ৈ` typed before a consonant to follow it in Unicode)
  - `[x] Compound Vowels` (handles `ো` and `ৌ` composition)
  - `[x] Vowel Composition` (normalizes split vowel strokes)
  - `[x] Reph Rule` (automatically moves `র্` before the consonant cluster)
  - `[x] Chandrabindu Fix` (ensures `ঁ` is placed properly after vowel signs)

### E. Live Preview Sandbox (Borno Studio Style)
- Include a **Live Preview** text input box at the bottom of the window.
- Implement a self-contained fixed-layout typing simulator in `layout-core` that applies the active keymap, `Link Key` layers, `Key Sequences`, and `Layout Behaviors` in real time as the user types in the Live Preview box—so users can immediately test their layout without exporting or restarting.

### F. File Management, Metadata & Shortcuts (OBK Style)
- **Layout Metadata Panel:** Fields for `Layout Name *` (required before saving), `Version`, `Developer`, and `Comment`.
- **Top Toolbar Actions:** `New (Blank)`, `New from Preset`, `Open (.json)`, `Save (.json)` using native OS file dialogs (`rfd` crate).
- **Keyboard Shortcuts:**
  - `Ctrl+S`: Save layout
  - `Ctrl+O`: Open layout
  - `Alt+G`: Toggle AltGr layer view
  - `Tab`: Cycle through key layers (`Normal` -> `Shift` -> `AltGr` -> `Link+Normal` -> `Link+Shift`)
  - `Esc`: Deselect currently selected key

---

# Deliverables Requested
Please provide the complete, compilable starter implementation organized cleanly:
1. **Project Directory Structure** (`Cargo.toml` workspace with `crates/layout-core` and `crates/layout-ui`).
2. **Unified JSON Layout Schema & Sample Preset** (`probhat.json` demonstrating layers, sequences, and behavior flags).
3. **`crates/layout-core` Implementation:**
   - Strongly-typed Rust structs (`LayoutDocument`, `KeyMapping`, `KeySequence`, `LayoutBehaviors`).
   - Built-in fixed-layout typing engine (`SimulatorEngine`) that handles layer resolution, link keys, sequences, and Bengali reordering rules (Reph, Pre-base vowels, Chandrabindu) for the Live Preview box.
4. **`crates/layout-ui` Implementation:**
   - Complete `.slint` UI files (`main_window.slint`, `keyboard_grid.slint`, `keycap.slint`, `editor_sidebar.slint`, `live_preview.slint`) with a clean Light/Dark theme.
   - Complete `src/main.rs` wiring the Slint UI callbacks, `rfd` file dialogs, physical keystroke listeners, and `SimulatorEngine` state.
Use code with caution.
