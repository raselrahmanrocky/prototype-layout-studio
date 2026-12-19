# Avro Layout Studio (Pure Rust + Slint)

Standalone, cross-platform Dual-Mode Bangla Keyboard Layout Studio & Viewer built with **100% Pure Rust** and **Slint** (`renderer-skia`).

## Phonetic Mode (v2 Schema)

Switch between **Fixed** and **Phonetic** layouts in the toolbar, or load either bundled phonetic preset:
- **Avro Phonetic (Kontho)** (`assets/presets/avro_phonetic_kontho.json`) — 249 rules converted from decrypted Nms Kontho JSON (`\1`–`\9` → `$1`–`$9`), preserving original rule order, metadata, `ignore_chars`, `non_joiner_chars`, `blocked_keys`, dictionary, and reverse map IDs.
- **Avro Phonetic Demo** (`assets/presets/avro_phonetic_demo.json`) — compact starter ruleset demonstrating digraphs, conjuncts with `$1`, lookbehind punctuation, ignore placeholder, and a chained pair.
- **Avro Phonetic (Official)** (`assets/presets/avro_phonetic_official.json`) — 671 rules compiled from Avro Phonetic's `rupantor` grammar and paired with the `avro_rust` compatibility profile, matching `C:\Users\rasel\Desktop\avro-rust` translate output byte-for-byte (ordinary grammar, Borno punctuation/symbol overlay, backslash splitting, non-ASCII pass-through, canonical initial `y` rules).

- **Ordered rules**: Stored as an ordered `Vec<PhoneticRule>` (duplicates allowed), separate from fixed-mode `sequences`.
- **Replacement syntax**: Use `$1`–`$9`, `${1}`, and `$$` (literal `$`) in replacements. Pattern backreferences like `(.)\1` keep `\1` syntax.
- **Normal vs. Single-Pass**:
  - *Normal mode*: Applies enabled rules sequentially over the active raw word buffer.
  - *Single-Pass mode*: Pre-applies rules whose replacement contains group references (`$1`–`$9` / `${1}`), then combines remaining rules into a single alternation sorted by descending character length so outputs are never re-processed by later rules.
- **Live buffer & ignore characters**: Tracks the active word buffer separately from committed text, strips configured `ignore_chars` after translation, and shows live Unicode codepoint readouts.
- **Builder tools**: Sort by pattern/replacement length, sort rule chains, swap keys/values, inspect per-row diagnostics (disabled, empty, invalid regex, `\1` warning, duplicate, chained, redundant), and trace rules step by step in the embedded tester.
- **Validation**: Schema v1 JSON documents automatically load as `fixed`; schema v2 supports both `fixed` and `phonetic`. Optional `phonetic.compat` selects a compatibility profile (the bundled Official preset uses `"avro_rust"` for byte-identical avro-rust behavior); older documents without it keep standard mode semantics. Invalid regex patterns warn and fall back to literal matching at runtime; `ignore_chars` and `non_joiner_chars` must contain single characters.
- **Macro translate**: `macro_translate` is preserved in the schema and marked experimental (inactive in v1 word-level engine).
- **Kontho files**: Decrypted Kontho JSON files can be opened directly in the web app (with `\1`–`\9` converted to `$1`–`$9`); encrypted binary `.nmsLayout` import/export and password decryption remain deferred in v1.

## Preset Folders

Drop any layout `.json` file into a preset folder and it is discovered automatically — no code registration needed. The preset's `meta.id` / `meta.name` become its id and dropdown label, falling back to the filename when missing.

- **Bundled/shared folder**: `avro-layout-studio/assets/presets/*.json` — scanned at runtime by the desktop app and auto-imported by the web app on reload/build. Files added here appear in both apps; an id matching a bundled preset overrides it.
- **Global user folder**: automatically created on desktop startup at `%APPDATA%\Avro Layout Studio\presets` on Windows, `~/Library/Application Support/Avro Layout Studio/presets` on macOS, and `$XDG_CONFIG_HOME/avro-layout-studio/presets` (or `~/.config/avro-layout-studio/presets`) on Linux. Restart the app after adding a `.json` file. Set `AVRO_LAYOUT_PRESET_DIR` to override this folder.
- Invalid `.json` files are skipped with a console warning instead of crashing startup; bundled presets remain embedded as a fallback when no folder is present.

## Build & Test

```bash
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
cargo run -p layout-ui
```

