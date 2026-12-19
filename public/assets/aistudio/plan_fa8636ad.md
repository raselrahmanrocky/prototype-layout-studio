# Plan — 100% Rust Phonetic Layout Engine & Builder

Status: design specification for implementation in the nested Rust workspace of
`prototype-layout-studio`.
Companion files: `agent.md` (constraints), `implementation.md` (task list).

## 1. Context

The current studio is a **fixed-layout** editor:

- `LayoutDocument` holds four layers per physical key (`keymap`), behaviour flags, trigger keys and
  a `Vec<KeySequence>` of physical-key/regex rules.
- `SimulatorEngine` resolves physical keys to layer glyphs and applies orthographic fixes.
- Slint UI: keyboard grid, mapping sidebar, advanced panel (Sequences / Rules / Meta), live preview.

Kontho's phonetic concept is different and must be added as a **separate engine**:

- A layout is an **ordered list of regex rewrite rules**.
- The user types raw Latin keystrokes; every keystroke re-translates the whole current word.
- The output is replaced incrementally in the target window (preview in this studio).

This plan adds the concept without changing fixed-mode semantics.

## 2. Goals and non-goals

### Goals

1. Native JSON schema for phonetic layouts (ordered rules + settings).
2. Pure-Rust translation engine with Rust-native `$1` replacement syntax.
3. Word-level typing session for preview.
4. Slint editor: mode switch, rule table, settings, tools, live preview.
5. Save/open native JSON; optional best-effort import of Kontho `.nmsLayout` (pure Rust).
6. Unit tests locking the documented semantics and no fixed-mode regressions.

### Non-goals (for this port)

- OS-level keyboard hooking or typing into other applications.
- Reproducing Kontho password protection (`ptsd`) or exporting `.nmsLayout`.
- Full Kontho `macroTranslate` ("Parcial Translation") fidelity in v1; keep the field serialized but
  implement word-level translation first. Phase 4 may add macro semantics.
- Dictionary suggestion engine (`dic`) and reverse-map `.nmsEnco` typing; keep fields as metadata
  only in v1.
- Reimplementing the web prototype.

## 3. Architecture

```
            ┌──────────────────────────── layout-core ────────────────────────────┐
            │ schema.rs: LayoutDocument { engine, phonetic, ... }                  │
            │ phonetic.rs: PhoneticEngine, PhoneticSession, rule tools             │
            │ validator.rs: phonetic rule validation                               │
            │ kontho.rs (optional): .nmsLayout -> LayoutDocument (serde-pickle)    │
            └──────────────────────────────────────────────────────────────────────┘
                                      ▲
                                      │ pure data / results
            ┌──────────────────────────── layout-ui ───────────────────────────────┐
            │ main.rs: ActiveEngine { Fixed(SimulatorEngine) | Phonetic(Session) } │
            │ ui/main_window.slint: mode switch, panel mounting                    │
            │ ui/phonetic_panel.slint: settings + ordered rules + tools            │
            │ ui/live_preview.slint: fixed TextEdit | phonetic key-capture         │
            └──────────────────────────────────────────────────────────────────────┘
```

### Key decisions

| Decision | Choice | Reason |
|---|---|---|
| Regex engine | `fancy-regex` (pure Rust) | lookaround + backrefs in patterns; `regex` crate cannot do lookbehind |
| Replacement syntax | `$1`, `${1}`, `$$` | Rust-native; user requirement; documented divergence from Kontho |
| Rule storage | `Vec<PhoneticRule>` | order and duplicates must survive |
| Engine state | compiled cache in `PhoneticEngine` | avoid recompiling all rules on every keystroke |
| Typing state | `PhoneticSession` | pure, testable word buffer |
| Schema | additive, serde defaults | legacy documents stay fixed layouts |
| Kontho import | `serde-pickle` + `indexmap` | 100% Rust, read-only, best effort |

## 4. Schema

### 4.1 New types (`crates/layout-core/src/schema.rs`)

```rust
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum LayoutEngineKind {
    #[default]
    Fixed,
    Phonetic,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct PhoneticRule {
    pub pattern: String,      // regex (fancy-regex syntax)
    pub replacement: String,  // $1..$9, ${1}, $$ for literal $
    pub comment: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct PhoneticConfig {
    pub single_pass: bool,          // Kontho compiledKeys
    pub macro_translate: bool,      // serialized; word-level only in v1
    pub ignore_chars: Vec<String>,  // each entry exactly one char, e.g. "\u{2800}"
    pub non_joiner_chars: Vec<String>,
    pub blocked_keys: Vec<String>,  // physical key codes, informational in v1
    pub dictionary_id: String,
    pub reverse_map_id: String,
    pub rules: Vec<PhoneticRule>,
}
```

Defaults: `enabled = true` for rules; all lists empty; both booleans false.

`LayoutDocument` additions:

```rust
#[serde(default)]
pub engine: LayoutEngineKind,
#[serde(default)]
pub phonetic: PhoneticConfig,
```

- Version: new documents write `schema_version = 2`; parser accepts 1 and 2.
- v1 documents (missing `engine`) become fixed layouts automatically.
- Keep `normalize_unified_layers()` behavior for fixed documents only.

### 4.2 JSON example

```json
{
  "schema_version": 2,
  "engine": "phonetic",
  "meta": { "id": "avro-phonetic-demo", "name": "Avro Phonetic Demo", "version": "1.0.0",
            "developer": "", "comment": "" },
  "behaviors": {},
  "trigger_keys": {},
  "keymap": {},
  "sequences": [],
  "phonetic": {
    "single_pass": false,
    "macro_translate": false,
    "ignore_chars": ["⠀"],
    "non_joiner_chars": ["."],
    "blocked_keys": ["Digit1", "Tab"],
    "dictionary_id": "bangla_dict",
    "reverse_map_id": "",
    "rules": [
      { "pattern": "a",  "replacement": "া",  "comment": "", "enabled": true },
      { "pattern": "r",  "replacement": "র",  "comment": "", "enabled": true },
      { "pattern": "([ক-হ])r", "replacement": "$1্র", "comment": "conjunct", "enabled": true }
    ]
  }
}
```

## 5. Engine semantics

### 5.1 Replacement syntax (hard requirement)

| Meaning | Syntax in this project | Notes |
|---|---|---|
| Group 1 | `$1` | prefer `${1}` before letters/digits that could continue a name |
| Group 1 (braced) | `${1}` | unambiguous |
| Literal `$` | `$$` | `fancy-regex` expansion rule |
| Kontho `\1` | import as `$1` | do not accept `\1` in native layout JSON |
| Kontho `\g<1>` | import as `$1` | |
| Kontho literal `$` | import as `$$` | escape first, then convert `\N` |

Pattern backreferences (e.g. `(.)\1`) remain `\1`; that is regex syntax, not replacement syntax.

### 5.2 Normal mode (`single_pass = false`)

For every enabled rule in order:

1. Compile the pattern once in `PhoneticEngine::rebuild()`.
2. Apply it globally to the whole current word with `fancy_regex`:
   - Prefer `try_replacen(text, 0, replacement)` to avoid panicking on runtime backtrack limits.
   - On runtime error, fall back to literal replace for that rule.
3. If compile failed: literal replace `text.replace(pattern, replacement)`.
4. Feed the output into the next rule.

Consequences that tests must lock:

- Sequential chaining: `[a->b, b->c]` on `"a"` yields `"c"`.
- Order matters: reversed order yields `"b"`.
- Longest-key priority is not automatic; earlier rules win at their match positions. Builder tools
  (`sort chains`, `sort by length`) exist to manage this.
- Replaced text is not re-scanned by the same rule.

### 5.3 Single-pass mode (`single_pass = true`, Kontho `compiledKeys`)

1. **Backreference pass**: rules whose replacement contains `$1`..`$9` or `${n}` are extracted and
   applied sequentially first, in list order (literal fallback if invalid).
2. **One pass** over the remaining rules:
   - Build alternatives `(?P<P0>pattern0)|(?P<P1>pattern1)|...`.
   - Sort keys by Kontho order: descending pattern length, then descending lexicographic
     (`sort_by` with `b.len.cmp(&a.len).then_with(|| b.pattern.cmp(&a.pattern))`).
   - Compile the combined regex once in `rebuild()`.
   - Replace in one pass; for each match, return the replacement of the first named group that
     participated. Named groups must be unique (`P0`, `P1`, ...).
   - An invalid pattern is included as `regex::escape(pattern)` literal alternative.
3. Backreference-pass results can be matched again by the single pass (Kontho behavior); document it.

Single-pass has no chaining among the remaining rules. That is intentional and must be tested.

### 5.4 Compiled cache

`PhoneticEngine` stores:

```rust
enum CompiledKind { Regex(FancyRegex), Literal(String) }
struct CompiledRule { kind: CompiledKind, replacement: String, source: PhoneticRule }
struct PhoneticEngine {
    config: PhoneticConfig,
    normal: Vec<CompiledRule>,
    single_ref: Vec<CompiledRule>,
    single_main: Option<FancyRegex>,
    single_values: Vec<String>, // index-aligned with P0..Pn
    warnings: Vec<String>,      // compile errors, duplicate patterns
}
```

Rebuild on every document/settings change; translation never compiles. Public API:

```rust
impl PhoneticEngine {
    pub fn new(config: &PhoneticConfig) -> Self;
    pub fn update_config(&mut self, config: &PhoneticConfig);
    pub fn translate(&self, input: &str) -> String;
    pub fn warnings(&self) -> &[String];
}
```

### 5.5 Word-level typing session

```rust
pub struct PhoneticSession {
    engine: PhoneticEngine,
    config: PhoneticConfig,
    committed: String, // text up to the last word boundary
    raw_word: String,  // raw keystrokes for the current word
}

impl PhoneticSession {
    pub fn new(config: &PhoneticConfig) -> Self;
    pub fn update_config(&mut self, config: &PhoneticConfig); // preserves buffers
    pub fn key_text(&mut self, text: &str) -> String;         // one printable key or " "
    pub fn backspace(&mut self) -> String;
    pub fn newline(&mut self) -> String;
    pub fn clear(&mut self);
    pub fn sync_text(&mut self, text: &str);                  // manual preview edit / open
    pub fn raw_buffer(&self) -> &str;                         // for debug display
    pub fn text(&self) -> String;                             // committed + translated word
    pub fn translate_now(&self, word: &str) -> String;        // tester helper
}
```

Rules:

- On a printable key: append the keychar(s) to `raw_word`, re-render.
- On space/newline: translate `raw_word`, strip ignore chars, append to `committed`, append the
  boundary char, clear `raw_word`.
- On backspace: if `raw_word` is non-empty, pop one char from it; otherwise pop from `committed`.
- `text()`: `committed + strip_ignore(translate(raw_word))`.
- `strip_ignore`: apply each entry of `ignore_chars` with `.replace(entry, "")` **after**
  translation (placeholder technique used by Kontho's `⠀`).
- `non_joiner_chars`: v1 appends them into `raw_word` like normal characters. Do not invent extra
  word-break behavior; document as a follow-up.
- `macro_translate`: v1 still uses whole-word translation. The flag is serialized but does not alter
  behavior yet; UI must label it "experimental / not active in this version".

## 6. Builder tools (core functions)

All pure functions in `phonetic.rs`, independently testable:

| Function | Behavior |
|---|---|
| `is_regex_like(pattern)` | true if pattern contains one of `( ) [ ] { } . * + ? | ^ $ \` |
| `find_chained(rules)` | indices of upper rules whose replacement equals a lower rule's pattern |
| `find_redundant(rules)` | key == value; multi-char non-regex equivalent to existing per-char rules; fully matched by earlier alternatives |
| `sort_chains(rules)` | bubble-move chained rules adjacent, repeat until stable or 2000 passes |
| `sort_by_length(rules, column, descending)` | stable sort by pattern/replacement char count |
| `swap_keys_values(rules)` | swap pattern and replacement |
| `apply_tester(rules, text)` | return `Vec<(index, before, after)>` showing which rules changed the text |

UI wires buttons to these functions and renders `find_*` output as per-row warnings.

## 7. UI plan

### 7.1 Toolbar mode switch

Add a `ComboBox` (or segmented buttons) in `main_window.slint`: `Fixed | Phonetic`.
The Rust state maps it to `LayoutEngineKind`.

### 7.2 Layout composition

Wide layout (`is-wide`):

- Fixed mode: unchanged (AdvancedPanel below keyboard, EditorSidebar right, LivePreview right).
- Phonetic mode:
  - Keyboard grid stays; keycaps show physical labels, not `keymap` glyphs.
  - Hide `EditorSidebar` and `AdvancedPanel`.
  - Right column shows `PhoneticPanel` (settings + rules + tools, scrollable) and `LivePreview`.

Narrow layout: stack keyboard → `PhoneticPanel` → `LivePreview`.

### 7.3 `phonetic_panel.slint` (new)

Properties:

```slint
export struct PhoneticRuleItem {
    index: int,
    pattern: string,
    replacement: string,
    comment: string,
    enabled: bool,
    warning: string, // "chained", "redundant", "invalid regex", ...
}

in-out property <bool> single-pass;
in-out property <bool> macro-translate;
in-out property <string> ignore-chars;       // joined, e.g. "⠀"
in-out property <string> non-joiner-chars;   // joined
in-out property <string> blocked-keys;       // comma-separated display
in-out property <string> dictionary-id;
in-out property <string> reverse-map-id;
in-out property <[PhoneticRuleItem]> rules;
in-out property <string> meta-name/version/developer/comment;
in property <string> validation-summary;
in property <string> tester-input;
in property <string> tester-output;
```

Callbacks:

```slint
callback add-rule();
callback update-rule(int, string, string, string, bool); // index, pattern, replacement, comment, enabled
callback delete-rule(int);
callback move-rule(int, int);                            // index, delta (-1/1)
callback settings-changed();
callback sort-by-pattern-length(bool);
callback sort-by-replacement-length(bool);
callback sort-chains();
callback run-tester(string);
callback update-metadata();
```

Rules table requirements:

- Ordered rows with `#`, Pattern, Replacement, Comment, Enabled, ↑, ↓, ✕.
- A visible note: "Rules run top to bottom; `$1` is a group reference; use `$$` for a literal `$`."
- Tester: input field + output display, uses `apply_tester`/`translate_now`.
- Highlight invalid patterns in red; show per-row warning badge.

### 7.4 Keyboard grid in phonetic mode

- `build_row_model` takes the engine kind. In phonetic mode use `label_normal`/`label_shift` as the
  primary glyph instead of the Bangla mapping.
- Mapped-key count and layer selector remain fixed-mode concepts; hide or label "raw keyboard" in
  phonetic mode.

### 7.5 Live preview input

Current `live_preview.slint` uses a `TextEdit` and only reports whole-text edits; it does not emit
per-key events. For phonetic typing:

- Add `phonetic-mode: bool` to `LivePreview`.
- Fixed mode: existing `TextEdit` branch unchanged.
- Phonetic mode: a focusable `FocusScope`/`TouchArea` text surface that:
  - captures printable keys via `key-pressed(event)`,
  - calls `preview-key-pressed(event.text, shift, alt)` and returns `accept`,
  - handles `Key.Backspace` → `"Backspace"`, `Key.Return` → `"Enter"`, space → `" "`,
  - shows the engine text (read-only), plus raw buffer and last codepoint.
- Do not reference ids declared inside `if` branches from outside; expose state through properties
  (Slint scope rule). Each branch sets its own `typing-focused` property.

Rust preview callback:

```rust
window.on_preview_key_pressed(move |text, shift, altgr| {
    let mut s = st.borrow_mut();
    match &mut s.engine {
        ActiveEngine::Fixed(sim) => { /* existing path */ }
        ActiveEngine::Phonetic(session) => {
            let out = match text.as_str() {
                "Backspace" => session.backspace(),
                "Enter" => session.newline(),
                _ => session.key_text(text.as_str()),
            };
            win.set_preview_text(out.into());
            win.set_last_codepoint(/* codepoints of last emitted char(s) */);
        }
    }
});
```

## 8. Import / export

### Native (authoritative)

- `to_json_pretty` serializes the extended document; `parse_any_layout_json` detects
  `"engine": "phonetic"`.
- Save/open filters add `*.json`, `*.avrolayout`; `.avrolayout` remains JSON.
- Rule order is preserved by `Vec`.

### Kontho `.nmsLayout` (optional, pure Rust)

- Add `serde-pickle` and `indexmap`.
- New module `crates/layout-core/src/kontho.rs`:
  - Read file bytes → `serde_pickle::value_from_slice` → typed struct.
  - Required keys: `name`, `type`, `lang`, `dic`, `version`, `phonetic`, `developerName`,
    `developerConctInfo`, `keysToBlock`, `keyMap`, `non_zoiner_list`, `ignore_list`, `github_link`.
  - Map:
    - `compiledKeys` → `single_pass`
    - `macroTranslate` → `macro_translate`
    - `non_zoiner_list` / `ignore_list` → single-char `Vec<String>`
    - `keysToBlock` → `Vec<String>` (keep numeric codes as strings)
    - `dic` / `reverseMap` → `dictionary_id` / `reverse_map_id`
    - `keyMap` (`IndexMap<String, String>`) → ordered `Vec<PhoneticRule>`
  - Replacement conversion, in this exact order:
    1. escape every literal `$` as `$$`,
    2. convert `\g<1>`..`\g<9>` and `\1`..`\9` to `$1`..`$9`.
  - Best-effort pattern compatibility: `fancy-regex` covers most PCRE2 patterns; any rule that fails
    to compile is imported disabled with `comment = "unsupported pattern: ..."`.
  - If `password`/`ptsd` is non-empty: import the data anyway but warn that Kontho password
    protection is not reproduced. Never attempt to decrypt.
  - Detect `.nmsLayout` by extension in the Open dialog; other files remain JSON.
- No `.nmsLayout` export in this phase.

## 9. Validation

Extend `validate_document`:

| Condition | Severity |
|---|---|
| `engine = phonetic` and rules empty | Warning |
| Rule `pattern` empty | Warning (matches everywhere) |
| Pattern fails `fancy_regex::Regex::new` | Warning in normal mode; note literal fallback |
| Pattern fails in single-pass mode | Warning; it is inserted as escaped literal |
| Duplicate pattern | Warning (first rule wins) |
| Replacement contains `\1`..`\9` | Warning: "use `$1`" |
| Ignore/non-joiner entry not exactly one char | Error |
| `schema_version` not 1 or 2 | Error |
| `meta.name` empty | Error (existing) |

`has_blocking_errors` keeps meaning "Error severity present".

## 10. Phases and acceptance

### Phase 1 — Schema + normal engine

- Types compile; legacy JSON loads as fixed.
- `translate` locks the normal-mode cases in `plan` §5.2.
- Acceptance: `cargo test` passes; fixed presets still round-trip.

### Phase 2 — Session + single-pass

- `PhoneticSession` word buffer, ignore stripping, backspace.
- Single-pass algorithm with named groups and backreference pre-pass.
- Acceptance: all engine/session tests pass; documented ordering behavior verified.

### Phase 3 — UI

- Mode switch, keyboard physical labels, phonetic panel, live typing preview.
- Save/open native JSON in both modes.
- Acceptance: manual checklist in `agent.md` passes; fixed mode unchanged.

### Phase 4 — Import + tools/polish

- Kontho import; sort/highlight/swap/tester tools wired.
- Optional: macroTranslate semantics, blocked-key checkbox editor.
- Acceptance: import of a sample `.nmsLayout` preserves rule order and `$1` conversion; tools have tests.

## 11. Risks and mitigations

| Risk | Mitigation |
|---|---|
| `fancy-regex` differs from PCRE2 on exotic patterns | Best-effort import; mark unsupported rules disabled; core engine only uses `fancy-regex` |
| Rule recompilation cost per keystroke | Compiled cache in `PhoneticEngine`; rebuild only on edits |
| Replacement `$` handling confusion | Strict docs + UI hint; validator warns on `\1`; tests cover `$$` |
| Slint key interception inside TextEdit | Separate phonetic capture surface; no TextEdit in phonetic mode |
| Legacy document compatibility | serde defaults; validator accepts v1; test a legacy fixture |
| UI regression in fixed mode | Existing tests + manual preset checklist + keep fixed branches untouched |

## 12. Definition of done

- `cargo test --workspace` green (including new engine/session/import tests).
- `cargo clippy --workspace --all-targets -- -D warnings` green.
- Fixed presets and their behavior unchanged.
- Phonetic mode supports: ordered rules, `$1`, normal + single-pass, ignore chars, word-level typing,
  save/open JSON, tools (sort chains, sort by length, swap, tester, warnings).
- Manual checklist in `agent.md` fully exercised.