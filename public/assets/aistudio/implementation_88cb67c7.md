# Implementation Tasks — Phonetic Mode (100% Rust)

Execute in order. Each task ends with the verification gates from `agent.md`.
Paths are relative to the Rust workspace root (the folder containing the workspace `Cargo.toml`).

---

## Task 0 — Baseline

1. Run and record the current state:

```bash
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
```

2. Confirm the fixed presets load in the app (`cargo run -p layout-ui`).
3. Create a branch, e.g. `feat/phonetic-mode`.

Done when: baseline is green and committed/noted before changes.

---

## Task 1 — Dependencies

Edit `crates/layout-core/Cargo.toml`:

```toml
[dependencies]
serde = { workspace = true }
serde_json = { workspace = true }
regex = { workspace = true }
fancy-regex = "0.21"          # pure Rust; lookaround + pattern backrefs
# Kontho import (Task 7)
serde-pickle = "1"
indexmap = { version = "2", features = ["serde"] }
```

Notes:

- Use the newest pure-Rust `fancy-regex` compatible with the toolchain. The APIs used below
  (`Regex::new`, `try_replacen`, `captures_iter`, `$1`/`${1}`/`$$` expansion) are stable.
- Do **not** add `pcre2`, `onig`, or any native crate.
- `regex` stays for `regex::escape` and existing fixed-mode code.

Done when: `cargo check -p layout-core` compiles.

---

## Task 2 — Schema (`schema.rs`)

Add the types from `plan.md` §4.1. Implementation checklist:

1. `LayoutEngineKind` with `#[serde(rename_all = "snake_case")]`, `Default = Fixed`.
2. `PhoneticRule` and `PhoneticConfig` with `#[serde(default)]`.
3. `impl Default for PhoneticRule { pattern: "", replacement: "", comment: "", enabled: true }`.
4. `impl Default for PhoneticConfig` (all empty/false).
5. Add to `LayoutDocument`:

```rust
#[serde(default)]
pub engine: LayoutEngineKind,
#[serde(default)]
pub phonetic: PhoneticConfig,
```

6. Update both `Default` and `blank()` constructors: `schema_version: 2`, `engine: Fixed`,
   `phonetic: PhoneticConfig::default()`.
7. Extend `from_json_str`:

```rust
let mut doc: Self = serde_json::from_str(json)?;
if doc.schema_version < 2 {
    doc.engine = LayoutEngineKind::Fixed;
    doc.phonetic = PhoneticConfig::default();
}
doc.normalize_unified_layers();
Ok(doc)
```

8. Export the new types from `lib.rs`:

```rust
pub use schema::{LayoutEngineKind, PhoneticConfig, PhoneticRule};
```

9. Add round-trip tests in `schema.rs` or `phonetic.rs`:
   - Legacy v1 JSON (no `engine`) parses with `engine = Fixed`.
   - Phonetic JSON with 3 rules preserves order and duplicate patterns.

Done when: `cargo test -p layout-core` green.

---

## Task 3 — Engine (`crates/layout-core/src/phonetic.rs`, new)

Add `pub mod phonetic;` to `lib.rs` and export:

```rust
pub use phonetic::{PhoneticEngine, PhoneticSession, PhoneticRuleDraft};
```

### 3.1 Compiled cache

```rust
use fancy_regex::Regex as FancyRegex;
use crate::schema::{PhoneticConfig, PhoneticRule};

enum CompiledKind {
    Regex(FancyRegex),
    Literal(String), // invalid pattern: key used for literal replace
}

struct CompiledRule {
    kind: CompiledKind,
    replacement: String,
    source_index: usize,
}

pub struct PhoneticEngine {
    config: PhoneticConfig,
    normal: Vec<CompiledRule>,
    single_ref: Vec<CompiledRule>,
    single_main: Option<FancyRegex>,
    single_values: Vec<String>,
    warnings: Vec<String>,
}
```

### 3.2 `rebuild()`

For every `enabled` rule:

- Try `FancyRegex::new(&rule.pattern)`.
- On success push `CompiledKind::Regex`.
- On failure push `CompiledKind::Literal(rule.pattern.clone())` and record a warning.
- Detect replacement group refs with a helper:

```rust
fn has_group_ref(rep: &str) -> bool {
    let b = rep.as_bytes();
    let mut i = 0;
    while i + 1 < b.len() {
        if b[i] == b'$' && b[i + 1].is_ascii_digit() && b[i + 1] != b'0' {
            return true;
        }
        if b[i] == b'$' && b[i + 1] == b'{' {
            let rest = &rep[i + 2..];
            if rest.starts_with(|c: char| c.is_ascii_digit() && c != '0') {
                return true;
            }
        }
        i += 1;
    }
    false
}
```

`single_pass` cache:

- `single_ref`: enabled rules with `has_group_ref`, in list order.
- Remaining rules sorted **exactly** like Kontho:

```rust
rest.sort_by(|a, b| {
    b.pattern.chars().count().cmp(&a.pattern.chars().count())
        .then_with(|| b.pattern.cmp(&a.pattern))
});
```

- Build alternation with unique names `P0..Pn`; invalid patterns use `regex::escape(&pattern)`.
- Compile once with `FancyRegex::new`. Store `single_values` index-aligned.
- If compilation fails, set `single_main = None`, record warning; `translate` falls back to normal mode.

### 3.3 Translation

```rust
fn apply_one(re: &FancyRegex, text: &str, replacement: &str) -> String {
    match re.try_replacen(text, 0, replacement) {
        Ok(out) => out.into_owned(),
        Err(_) => text.replace(re.as_str(), replacement), // runtime error fallback
    }
}

impl PhoneticEngine {
    pub fn translate(&self, input: &str) -> String {
        let mut text = input.to_string();
        if !self.config.single_pass || self.single_main.is_none() {
            for rule in &self.normal {
                text = match &rule.kind {
                    CompiledKind::Regex(re) => apply_one(re, &text, &rule.replacement),
                    CompiledKind::Literal(key) => text.replace(key.as_str(), &rule.replacement),
                };
            }
            return text;
        }

        for rule in &self.single_ref {
            text = match &rule.kind {
                CompiledKind::Regex(re) => apply_one(re, &text, &rule.replacement),
                CompiledKind::Literal(key) => text.replace(key.as_str(), &rule.replacement),
            };
        }

        let re = self.single_main.as_ref().expect("checked above");
        let values = &self.single_values;
        match re.try_replacen(&text, 0, |caps: &fancy_regex::Captures<'_>| {
            for (idx, value) in values.iter().enumerate() {
                if caps.name(&format!("P{idx}")).is_some() {
                    return value.clone();
                }
            }
            caps.get(0).map(|m| m.as_str().to_string()).unwrap_or_default()
        }) {
            Ok(out) => out.into_owned(),
            Err(_) => text, // never crash on backtrack limits
        }
    }
}
```

Important semantics to preserve:

- Normal mode is sequential: each rule sees the previous rule's output.
- Normal mode applies each rule globally.
- Replacement expansion is native `fancy-regex`: `$1`, `${1}`, `$$` for literal `$`.
- Invalid pattern → literal replace (normal) or escaped literal alternative (single-pass).
- Single-pass has no chaining among the remaining rules.

### 3.4 Rule tools (same module)

Implement the pure helpers from `plan.md` §6:

```rust
pub fn is_regex_like(pattern: &str) -> bool;
pub fn find_chained(rules: &[PhoneticRule]) -> Vec<usize>;
pub fn find_redundant(rules: &[PhoneticRule]) -> Vec<usize>;
pub fn sort_chains(rules: &mut Vec<PhoneticRule>);
pub fn sort_by_length(rules: &mut Vec<PhoneticRule>, column: LengthColumn, descending: bool);
pub fn swap_keys_values(rules: &mut Vec<PhoneticRule>);
pub struct TesterStep { pub index: usize, pub before: String, pub after: String }
pub fn apply_tester(rules: &[PhoneticRule], text: &str) -> Vec<TesterStep>;
```

`find_redundant` rules:

1. `pattern == replacement`.
2. Non-regex-like multi-char pattern where `len(pattern) == len(replacement)` and every
   `(pattern[i], replacement[i])` pair exists as an exact single-char rule in another row.
3. Non-regex-like pattern fully matched by the alternation of all earlier patterns
   (non-regex ones escaped, regex ones raw) using `fancy_regex` full-match.

Return indices; do not mutate.

---

## Task 4 — Session (`PhoneticSession`)

In `phonetic.rs`:

```rust
pub struct PhoneticSession {
    engine: PhoneticEngine,
    config: PhoneticConfig,
    committed: String,
    raw_word: String,
}
```

Methods:

- `new(config)`, `update_config(config)` — rebuild engine, preserve buffers.
- `key_text(&mut self, text: &str) -> String`:
  - `"Backspace"` → `backspace()`
  - `"Enter"` → `newline()`
  - otherwise append all chars to `raw_word` (including `" "`? No: treat `" "` as a word boundary).
  - `" "` → `commit_word(' ')`.
- `backspace()`: pop `raw_word`; if empty, pop `committed`; return `text()`.
- `newline()`: `commit_word('\n')`.
- `commit_word(boundary: char)`: translate + strip ignore + append boundary + clear raw.
- `clear()`.
- `sync_text(text)`: `committed = text`, `raw_word.clear()`.
- `text()`: `committed + strip_ignore(engine.translate(&raw_word))`.
- `raw_buffer()` for UI debug.
- `translate_now(word)` for the tester.

`strip_ignore`:

```rust
fn strip_ignore(mut s: String, ignore: &[String]) -> String {
    for ch in ignore {
        if !ch.is_empty() {
            s = s.replace(ch, "");
        }
    }
    s
}
```

Notes:

- `non_joiner_chars`: no special branch in v1; they are normal raw characters.
- `macro_translate`: no special behavior in v1.
- Do not strip ignore chars inside `PhoneticEngine::translate`; only the session/tester display
  decides whether to strip.

---

## Task 5 — Tests (write with Tasks 3–4)

Create `#[cfg(test)]` tests in `phonetic.rs` (or `tests/phonetic.rs`).

### 5.1 Normal mode

| # | Rules | Input | Expected |
|---|---|---|---|
| 1 | `a->b`, `b->c` | `a` | `c` |
| 2 | `b->c`, `a->b` | `a` | `b` |
| 3 | `aa->X`, `a->Y` | `aaa` | `XY` |
| 4 | `a->Y`, `aa->X` | `aaa` | `YYY` |
| 5 | `a->b` | `aaa` | `bbb` |
| 6 | `a->b`, `b->c` | `ab` | `c` (first rule makes `bb`, second applies to both) |
| 7 | `(.)\1 -> [$1]` | `aabbc` | `[a][b]c` |
| 8 | `(a)(b) -> $2$1` | `ab` | `ba` |
| 9 | `a -> $$1` | `a` | `$1` (literal dollar test) |
| 10 | `(?<!\d)\.(?!\d) -> ।` | `a.b` | `a।b` |
| 11 | same lookbehind | `1.2` | `1.2` |
| 12 | `(` (invalid) -> `X` | `a(b` | `aXb` |
| 13 | `\d+ -> #` | `a123b45` | `a#b#` |
| 14 | `^a -> X` | `aaa` | `Xaa` (whole-string anchor) |
| 15 | `a$ -> X` | `aaa` | `aaX` |
| 16 | `ক -> খ`, `খ -> গ` | `ক` | `গ` (chaining) |
| 17 | `(ক)(খ) -> $2$1` | `কখ` | `খক` |

Disabled rules must be skipped. `$0` is not a valid group in our docs; if used, `fancy-regex`
expands it to the whole match; do not rely on it in tests.

### 5.2 Single-pass mode

| # | Rules | Input | Expected |
|---|---|---|---|
| 1 | `a->Y`, `aa->X` (single pass) | `aaa` | `XY` |
| 2 | `aa->X`, `a->Y` (single pass) | `aaa` | `XY` |
| 3 | `a->b`, `b->c` (single pass) | `a` | `b` (no chaining) |
| 4 | `(.)\1 -> [$1]`, `a->Z` | `aa` | `[a]` (backref rule runs first; main pass leaves it) |
| 5 | invalid `(` -> `X` (single pass) | `a(b` | `aXb` |
| 6 | duplicate pattern `a->1`, `a->2` | `a` | `1` (first group wins) |

### 5.3 Session

- Type `a`, `m`, `a`, `r`, space with a demo rule set → committed output matches `translate("amar") + " "`.
- Backspace pops `raw_word` before `committed`.
- Ignore char placeholder: rule `x -> ⠀` + ignore `["⠀"]` → `text()` contains no placeholder.
- `sync_text("abc")` then typing starts a new raw word.

### 5.4 Tools

- `find_chained` returns upper rows whose replacement is a lower pattern.
- `sort_chains` makes chained rules adjacent and is idempotent.
- `sort_by_length` stable, respects column and direction.
- `swap_keys_values` swaps exactly once.
- `apply_tester` reports only rules that changed the text.

Done when all tests pass and cover the tables above.

---

## Task 6 — Validation (`validator.rs`)

Extend `validate_document`:

1. Accept `schema_version` 1 or 2; anything else stays an Error.
2. If `doc.engine == LayoutEngineKind::Phonetic`:
   - Empty rule list → Warning.
   - For each enabled rule:
     - empty pattern → Warning;
     - `FancyRegex::new` failure → Warning with index and error;
     - replacement matching `\1`..`\9` (literal backslash + digit) → Warning: use `$1`;
     - duplicate pattern (first occurrence index) → Warning.
   - Each `ignore_chars` / `non_joiner_chars` entry must be exactly one Unicode scalar → Error.
   - If `single_pass` and any invalid pattern → Warning that it is escaped as a literal.
3. Fixed-mode validation unchanged.

Add tests for each new issue.

---

## Task 7 — Kontho `.nmsLayout` import (optional but planned)

New file `crates/layout-core/src/kontho.rs`; export from `lib.rs`.

### 7.1 Structs

```rust
#[derive(Deserialize)]
struct KonthoLayout {
    #[serde(default)] name: String,
    #[serde(default)] version: Option<serde_json::Value>,
    #[serde(default, rename = "developerName")] developer_name: String,
    #[serde(default, rename = "developerConctInfo")] developer_comment: String,
    #[serde(default)] phonetic: bool,
    #[serde(default, rename = "compiledKeys")] compiled_keys: bool,
    #[serde(default, rename = "macroTranslate")] macro_translate: bool,
    #[serde(default, rename = "non_zoiner_list")] non_joiner_list: Vec<String>,
    #[serde(default)] ignore_list: Vec<String>,
    #[serde(default, rename = "keysToBlock")] keys_to_block: Vec<i64>,
    #[serde(default)] dic: String,
    #[serde(default, rename = "reverseMap")] reverse_map: String,
    #[serde(default, rename = "keyMap")]
    key_map: indexmap::IndexMap<String, String>,
}
```

Deserialize with:

```rust
let layout: KonthoLayout =
    serde_pickle::from_slice(&bytes, serde_pickle::DeOptions::new())?;
```

If the API differs by version, use `serde_pickle::value_from_slice` and convert via
`serde_pickle::from_value`; keep the same field mapping.

### 7.2 Conversion

```rust
fn convert_replacement(rep: &str) -> String {
    let chars: Vec<char> = rep.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        if c == '$' {
            out.push_str("$$");           // literal dollar
            i += 1;
        } else if c == '\\' && i + 1 < chars.len() {
            let n = chars[i + 1];
            if ('1'..='9').contains(&n) {
                out.push('$');
                out.push(n);
                i += 2;
            } else if n == 'g'
                && i + 4 < chars.len()
                && chars[i + 2] == '<'
                && ('1'..='9').contains(&chars[i + 3])
                && chars[i + 4] == '>'
            {
                out.push('$');
                out.push(chars[i + 3]);
                i += 5;
            } else {
                out.push(c);
                i += 1;
            }
        } else {
            out.push(c);
            i += 1;
        }
    }
    out
}
```

Build a `LayoutDocument`:

- `engine = Phonetic`
- `meta.name`, `version`, `developer`, `comment`
- `phonetic.single_pass = compiled_keys`
- `phonetic.macro_translate = macro_translate`
- ignore/non-joiner: filter to single-char strings
- `blocked_keys`: `keys_to_block.iter().map(|n| n.to_string()).collect()`
- dictionary/reverse-map ids
- `rules`: iterate `key_map` in order; `pattern` as-is; `replacement = convert_replacement(v)`;
  `enabled = true`.
- After building, validate each pattern with `FancyRegex::new`; on failure set `enabled = false` and
  `comment = "unsupported Kontho pattern: <error>"`.

Warn (return alongside document or log) if `ptsd`/`password` is present; do not decrypt.
Return `Result<LayoutDocument, String>` with actionable errors.

### 7.3 Open dialog

In `main.rs`:

- Add `.add_filter("Kontho Layout", &["nmsLayout"])`.
- If extension is `nmsLayout`, call `kontho::import_nms_layout(&bytes)`; else JSON path.
- On error, set a visible status message; never panic.

Tests: a small handcrafted pickle fixture generated in a test (if possible) or a checked-in small
fixture under `crates/layout-core/tests/fixtures/`; assert rule order and `\1 -> $1`.

---

## Task 8 — `phonetic_panel.slint` (new)

Create `crates/layout-ui/ui/phonetic_panel.slint` and register it in `build.rs` if needed (Slint
`slint!`/build includes all modules imported from `main_window.slint`; no extra step usually).

### 8.1 Structure

```slint
import { Button, LineEdit, ScrollView, TextEdit } from "std-widgets.slint";
import { AppTheme } from "theme.slint";
import { FluentCheck } from "widgets.slint";

export struct PhoneticRuleItem {
    index: int,
    pattern: string,
    replacement: string,
    comment: string,
    enabled: bool,
    warning: string,
}

export component PhoneticPanel inherits Rectangle { ... }
```

### 8.2 Properties/callbacks

Use exactly the names in `plan.md` §7.3 (`single-pass`, `ignore-chars`, `rules`, `add-rule`,
`update-rule`, `delete-rule`, `move-rule`, `settings-changed`, `sort-by-pattern-length`,
`sort-by-replacement-length`, `sort-chains`, `run-tester`, `update-metadata`, etc.).

### 8.3 UI details

- Wrap content in `ScrollView` with `vertical-stretch: 1`.
- Header: title + mode note.
- Settings grid:
  - `FluentCheck "Single-Pass Conversion"` bound to `single-pass`, `toggled => settings-changed()`.
  - `FluentCheck "Macro Translate (experimental)"` disabled or with tooltip; toggled still calls
    `settings-changed()` so the field round-trips.
  - LineEdits for ignore chars, non-joiner chars, dictionary id, reverse map id, blocked keys.
  - A hint: `Rules run top to bottom. $1 is a group reference; write $$ for a literal $.`
- Rules table:
  - Header row: `#`, `Pattern`, `Replacement`, `Comment`, `On`, actions.
  - `for rule in root.rules` row with `LineEdit`s:
    - pattern `edited(v) => update-rule(rule.index, v, rule.replacement, rule.comment, rule.enabled)`
    - replacement similarly
    - comment similarly
    - `FluentCheck` enabled → update-rule with all current values
    - warning badge text if `rule.warning != ""`
  - Action buttons: `↑` → `move-rule(rule.index, -1)`, `↓` → `move-rule(rule.index, 1)`,
    `✕` → `delete-rule(rule.index)`.
  - Add rule button.
- Tools row:
  - Sort pattern ↑/↓, Sort replacement ↑/↓, Sort chains, Swap K↔V (callback or `swap-keys-values`).
  - Tester: LineEdit bound to `tester-input` + button `run-tester(value)`; show `tester-output`.
- Meta fields: name/version/developer/comment + validation summary.
- Do not reference ids declared inside conditional branches from outside (Slint scope rule);
  keep per-row logic local.

### 8.4 Registration

- `main_window.slint`: import and export `PhoneticRuleItem`; add component properties/callbacks.
- Mount in both wide and narrow layouts as described in `plan.md` §7.2, gated by
  `layout-kind == 1`.

---

## Task 9 — `main.rs` wiring

### 9.1 State

```rust
enum ActiveEngine {
    Fixed(SimulatorEngine),
    Phonetic(PhoneticSession),
}

struct AppState {
    doc: LayoutDocument,
    engine: ActiveEngine,
    active_layer: KeyLayer,
    selected_key: Option<String>,
    pressed_keys: HashSet<String>,
}
```

Helpers:

```rust
fn rebuild_engine_for_doc(doc: &LayoutDocument) -> ActiveEngine {
    match doc.engine {
        LayoutEngineKind::Fixed => ActiveEngine::Fixed(SimulatorEngine::new(doc.clone())),
        LayoutEngineKind::Phonetic => ActiveEngine::Phonetic(PhoneticSession::new(&doc.phonetic)),
    }
}
```

Update every place that currently creates/updates `SimulatorEngine`:

- `AppState::new`
- preset selection
- new blank
- open/import
- any `update_document` call (key layer, behaviors, sequences, metadata)
- save validation

### 9.2 New Slint properties/callbacks

Mirror the panel in `MainWindow` (names consistent with existing kebab-case style):

```slint
in-out property <int> layout-kind: 0; // 0 fixed, 1 phonetic
in property <[PhoneticRuleItem]> phonetic-rules: [];
in-out property <bool> phonetic-single-pass;
in-out property <bool> phonetic-macro-translate;
in-out property <string> phonetic-ignore-chars;
in-out property <string> phonetic-non-joiner-chars;
in-out property <string> phonetic-blocked-keys;
in-out property <string> phonetic-dictionary-id;
in-out property <string> phonetic-reverse-map-id;
in property <string> phonetic-tester-input;
in property <string> phonetic-tester-output;

callback layout-kind-changed(int);
callback add-phonetic-rule();
callback update-phonetic-rule(int, string, string, string, bool);
callback delete-phonetic-rule(int);
callback move-phonetic-rule(int, int);
callback update-phonetic-settings();
callback sort-phonetic-by-pattern-length(bool);
callback sort-phonetic-by-replacement-length(bool);
callback sort-phonetic-chains();
callback swap-phonetic-keys-values();
callback run-phonetic-tester(string);
```

### 9.3 `sync_all_ui`

- Set `layout-kind` from `doc.engine`.
- Set phonetic properties from `doc.phonetic` (join ignore/non-joiner by concatenation; join blocked
  keys with `", "`).
- Build `phonetic-rules` model with per-rule warnings:
  - disabled → `"disabled"`
  - invalid regex → `"invalid regex (literal fallback)"`
  - contains `\1` → `"use $1"`
  - in `find_chained` → `"chained"`
  - in `find_redundant` → `"redundant"`
- Run `validate_document` as today.

### 9.4 Callbacks

- `layout-kind-changed`: switch `doc.engine`, rebuild engine, clear preview, sync UI.
- Rule add: push blank enabled rule at end; rebuild engine; sync.
- Rule update: write fields at index; rebuild; sync. Editing pattern/replacement triggers engine
  rebuild (acceptable for studio scale; still cheaper than per-keystroke compilation).
- Delete/move: guard indices; rebuild.
- Settings: parse joined fields:
  - ignore/non-joiner: `chars()` → `Vec<String>` (one entry per char).
  - blocked keys: split on `,`, trim, drop empties.
  - update booleans/ids; rebuild; sync.
- Sort tools: mutate `rules`, rebuild, sync, and recompute tester output.
- Tester: build a temporary `PhoneticEngine` from current config and run `translate(input)`; display
  raw translation (do not strip ignore chars) plus optionally `apply_tester` changes in the output.
- Metadata: existing handler stays; also rebuild phonetic session config if needed.

### 9.5 Preview callback

Replace the current `on_preview_key_pressed` body with the `ActiveEngine` match from
`plan.md` §7.5. Keep the fixed path byte-for-byte equivalent.

`preview_edited`: only applies to the fixed `TextEdit`; in phonetic mode clear/ignore it.
`clear-preview`: clear both engines and the preview text.

### 9.6 Persistence

- Open: detect `.nmsLayout` extension → Kontho importer; else JSON.
- Save/Export: unchanged (JSON), engine fields included automatically.
- Preset selection:
  - Fixed presets continue to work.
  - If a phonetic demo preset is added, selecting it must switch `doc.engine` and rebuild.

---

## Task 10 — Live preview typing (Slint)

Edit `live_preview.slint`:

1. Add `in-out property <bool> phonetic-mode: false;`.
2. Keep the current `TextEdit` branch for fixed mode.
3. Add a phonetic branch (conditional) with a focusable surface:

```slint
if root.phonetic-mode : FocusScope {
    focus-on-click: true;
    key-pressed(event) => {
        if (event.text == Key.Backspace) {
            root.preview-key-pressed("Backspace", false, false);
            return accept;
        }
        if (event.text == Key.Return) {
            root.preview-key-pressed("Enter", false, false);
            return accept;
        }
        if (event.text == " ") {
            root.preview-key-pressed(" ", false, false);
            return accept;
        }
        if (event.text != "") {
            root.preview-key-pressed(event.text, event.modifiers.shift, event.modifiers.alt);
            return accept;
        }
        reject
    }
    // Text display bound to root.preview-text, placeholder, raw buffer binding if added.
}
```

Notes:

- Verify the exact key names in the Slint version in use (`Key.Return` vs `"\n"`).
- Do not use `TextEdit` here: it consumes printable keys and would insert raw Latin text.
- Show a small "Buffer: ..." label using a new `raw-buffer` property if convenient; it makes rule
  debugging much easier.
- Add `phonetic-mode` binding in `main_window.slint` (`root.layout-kind == 1`).

---

## Task 11 — Preset / demo data

1. Add `assets/presets/avro_phonetic_demo.json` with a small, self-authored rule set (10–25 rules)
   that demonstrates:
   - vowel signs, consonant + `r` conjuncts with `$1`,
   - lookbehind punctuation rule,
   - ignore placeholder,
   - one intentionally chained pair.
2. Register it in `presets.rs`:
   - Extend `PresetInfo` with `engine: LayoutEngineKind` (or infer from parsed document).
   - `preset_selected` in `main.rs` rebuilds the engine from `doc.engine`.
3. Do not bundle a full third-party layout without checking its license; the Kontho importer covers
   real layouts locally.

Tests:

- Demo preset parses, validates without Errors, and round-trips.
- Typing a sample word in `PhoneticSession` produces the expected Bangla output for the demo.

---

## Task 12 — Final verification

1. Gates:

```bash
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
cargo run -p layout-ui
```

2. Manual checklist from `agent.md`.
3. Regression: open each fixed preset, inspect keys, type in fixed preview.
4. Save a phonetic layout, reopen it, verify:
   - rule order identical,
   - duplicates preserved,
   - `single_pass`, ignore/non-joiner, blocked keys, ids preserved.
5. Update `README.md`:
   - phonetic mode overview,
   - `$1` syntax and `$$` literal dollar,
   - single-pass behavior,
   - Kontho import limitations (password not decrypted, `.nmsLayout` export not supported).

Done when all gates and the manual checklist pass, and the plan's definition of done is satisfied.