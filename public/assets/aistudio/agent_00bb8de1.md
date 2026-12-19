# Agent Guide — Phonetic Layout Mode for Prototype Layout Studio

This file is the operating guide for any coding agent implementing the phonetic-layout port.
Read it together with `plan.md` (design) and `implementation.md` (task-by-task steps).

## Mission

Add a **Kontho-style phonetic layout mode** to the existing Rust + Slint desktop studio:

- An ordered table of regex rules: `pattern -> replacement`.
- The user types raw Latin keystrokes; the engine re-translates the current word on every key.
- The result is displayed in a live preview and saved/loaded as a native JSON layout document.

The fixed-layout mode that already exists must keep working unchanged.

## Read order

1. `agent.md` (this file)
2. `plan.md` — architecture, semantics, acceptance criteria
3. `implementation.md` — ordered coding tasks with file paths and signatures

## Hard constraints

1. **100% Rust.** No Python, no `translator.dll`, no C/C++ native dependencies, no shelling out.
   - Allowed: pure-Rust crates (`fancy-regex`, `serde-pickle`, `indexmap`, existing `serde`, `regex`, `slint`).
   - Not allowed: FFI to Kontho DLLs, calling Python, bundling native PCRE2.
2. **Rust + Slint only** for the desktop UI. Keep the existing Slint 1.9 / `renderer-skia` stack and Fluent-style visual language.
3. **Replacement syntax is `$1` … `$9` (also `${1}`). Never use `\1` for replacement groups.**
   - This is a deliberate divergence from Kontho (`\1`). The Kontho importer must convert `\1` → `$1`.
   - A literal dollar sign in a replacement must be written `$$` (standard `fancy-regex`/`regex` expansion rule).
   - Regex **patterns** keep normal regex syntax; pattern backreferences such as `(.)\1` remain `\1` because that is regex syntax, not replacement syntax.
4. **Ordered rules, duplicates allowed.** Rule containers must be `Vec`, never a map that silently overwrites or reorders.
5. **Do not break fixed mode.** Existing presets, `SimulatorEngine`, Borno/OpenBangla import/export and their tests are protected by the verification gates below.
6. **No data loss.** Old JSON documents without the new fields must load as fixed layouts (serde defaults). Unknown/future fields should not panic.

## Repository scope

The `prototype-layout-studio` GitHub repository contains a web prototype at the repository root and a
nested Rust workspace. Work only inside the Rust workspace (the folder with the workspace `Cargo.toml`
and `crates/layout-core`, `crates/layout-ui`). If your checkout root already is the Rust workspace
(as in the local `avro-layout-studio` checkout), stay at that root.

Current verified layout:

```
crates/
  layout-core/        # pure logic: schema, presets, simulator, validator, import/export
  layout-ui/          # Slint window + main.rs glue
    ui/*.slint
assets/presets/*.json # fixed-layout presets (do not delete)
```

## Non-negotiable invariants

- `LayoutDocument` keeps `engine: LayoutEngineKind` and `phonetic: PhoneticConfig`.
- Phonetic rules live in `phonetic.rules: Vec<PhoneticRule>`; they are separate from `sequences`.
  Do not overload `KeySequence` for phonetic rules.
- The engine is pure and UI-agnostic:
  - `translate(&PhoneticEngine, &str) -> String`
  - `PhoneticSession` owns word-buffer state and is the only stateful typing layer.
- Every rule is applied **globally over the whole current word**, in list order, feeding its output
  into the next rule (normal mode). See `plan.md` for single-pass mode.
- Invalid regex never crashes the engine:
  - Normal mode: literal-string fallback replace.
  - Single-pass mode: the invalid pattern is treated as an escaped literal alternative.
- Existing fixed-mode behavior is unchanged; only additive changes to schema/UI are allowed.

## Workflow

1. Work tasks in the order given in `implementation.md`.
2. After each task, run the gates below.
3. Keep commits small and scoped; never commit generated `target/` output.
4. Update tests in the same task that changes behavior.
5. If an API detail differs from the docs (crate version, Slint behavior), prefer the compiler and
   crate documentation and record the deviation in the PR description.

## Verification gates (run after each task and before claiming done)

```bash
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
cargo run -p layout-ui
```

Manual UI checklist (must be exercised in the running app, not assumed):

- [ ] Load each existing fixed preset (Jatiya, Probhat, UniBijoy, Avro Easy, Borno, Munir) — unchanged rendering and preview behavior.
- [ ] Switch toolbar mode to Phonetic; keyboard shows physical labels, fixed mapping sidebar is hidden.
- [ ] Add/edit/reorder/delete a phonetic rule; live preview updates immediately.
- [ ] Type `amar`, apply a small demo rule set, verify output; backspace edits the raw word buffer correctly.
- [ ] Toggle Single-Pass and observe the documented difference on the test rules.
- [ ] Save to JSON, reopen, verify exact round-trip (rule order preserved).
- [ ] Open a legacy fixed JSON file — still loads and behaves as fixed.
- [ ] Optional import: open a Kontho `.nmsLayout`; rules import in order and `\1` becomes `$1`.

## Escalation / stop conditions

Ask the user before:

- Adding any native (C/C++/FFI) dependency.
- Changing or deleting existing fixed-mode presets or public JSON field names.
- Rewriting the Slint layout structure beyond what `plan.md` describes.
- Implementing Kontho password decryption or `.nmsLayout` export.

Do not ask for permission to: add pure-Rust crates listed in `implementation.md`, add tests, or
refactor code inside `layout-core` that the plan explicitly names.

## Definition of done

All gates pass, the manual checklist passes, `plan.md` acceptance criteria are met, and no
fixed-mode regression is observed.