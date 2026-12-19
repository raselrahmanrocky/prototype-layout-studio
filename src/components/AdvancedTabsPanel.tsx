import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Keyboard, Plus, Search, Wand2, X } from 'lucide-react';
import { ALL_ROWS } from '../core/keys';
import type { KeySequence, LayoutDocument } from '../core/schema';
import type { ValidationIssue } from '../core/validator';

type AdvancedTab = 'sequences' | 'rules' | 'meta';

interface AdvancedTabsPanelProps {
  doc: LayoutDocument;
  issues: ValidationIssue[];
  openSequencesSignal?: number;
  onAddSequence: (seq: KeySequence) => void;
  onUpdateSequence: (index: number, patch: Partial<KeySequence>) => void;
  onDeleteSequence: (index: number) => void;
  onUpdateBehaviors: (patch: Partial<LayoutDocument['behaviors']>) => void;
  onUpdateTriggers: (patch: Partial<LayoutDocument['trigger_keys']>) => void;
  onUpdateMeta: (patch: Partial<LayoutDocument['meta']>) => void;
}

const MAPPABLE_KEYS = ALL_ROWS.flat().filter((k) => !k.isModifier);

function findHasantaKeyCode(doc: LayoutDocument): string | null {
  const HASANTA = '\u09CD';
  const orderedCodes = MAPPABLE_KEYS.map((k) => k.code);
  const allCodes = Array.from(new Set([...orderedCodes, ...Object.keys(doc.keymap)]));

  for (const code of allCodes) {
    if (doc.keymap[code]?.normal === HASANTA) return code;
  }
  for (const code of allCodes) {
    const m = doc.keymap[code];
    if (!m) continue;
    if (m.shift === HASANTA || m.altgr === HASANTA || m.shift_altgr === HASANTA) {
      return code;
    }
  }
  for (const code of allCodes) {
    const m = doc.keymap[code];
    if (!m) continue;
    if (
      m.normal.includes(HASANTA) ||
      m.shift.includes(HASANTA) ||
      m.altgr.includes(HASANTA) ||
      m.shift_altgr.includes(HASANTA)
    ) {
      return code;
    }
  }
  if (doc.trigger_keys.hasanta) {
    return doc.trigger_keys.hasanta.replace(/^Shift\+|^AltGr\+/, '');
  }
  return null;
}

const CHAR_TO_KEY_CODE: Record<string, { code: string; shift?: boolean }> = {
  '`': { code: 'Backquote' },
  '~': { code: 'Backquote', shift: true },
  '!': { code: 'Digit1', shift: true },
  '@': { code: 'Digit2', shift: true },
  '#': { code: 'Digit3', shift: true },
  $: { code: 'Digit4', shift: true },
  '%': { code: 'Digit5', shift: true },
  '^': { code: 'Digit6', shift: true },
  '&': { code: 'Digit7', shift: true },
  '*': { code: 'Digit8', shift: true },
  '(': { code: 'Digit9', shift: true },
  ')': { code: 'Digit0', shift: true },
  '-': { code: 'Minus' },
  _: { code: 'Minus', shift: true },
  '=': { code: 'Equal' },
  '+': { code: 'Equal', shift: true },
  '[': { code: 'BracketLeft' },
  '{': { code: 'BracketLeft', shift: true },
  ']': { code: 'BracketRight' },
  '}': { code: 'BracketRight', shift: true },
  '\\': { code: 'Backslash' },
  '|': { code: 'Backslash', shift: true },
  ';': { code: 'Semicolon' },
  ':': { code: 'Semicolon', shift: true },
  "'": { code: 'Quote' },
  '"': { code: 'Quote', shift: true },
  ',': { code: 'Comma' },
  '<': { code: 'Comma', shift: true },
  '.': { code: 'Period' },
  '>': { code: 'Period', shift: true },
  '/': { code: 'Slash' },
  '?': { code: 'Slash', shift: true },
};

const KEY_CODE_TO_CHAR: Record<string, string> = {};
for (const [ch, def] of Object.entries(CHAR_TO_KEY_CODE)) {
  const token = def.shift ? `Shift+${def.code}` : def.code;
  KEY_CODE_TO_CHAR[token] = ch;
}

function normalizeSingleToken(raw: string): string {
  const token = raw.trim();
  if (!token) return '';
  if (
    /^(Shift\+|AltGr\+)?(Key[A-Z]|Digit\d|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|Space)$/.test(
      token
    )
  ) {
    return token;
  }
  if (/^[a-z]$/.test(token)) return `Key${token.toUpperCase()}`;
  if (/^[A-Z]$/.test(token)) return `Shift+Key${token}`;
  if (/^[0-9]$/.test(token)) return `Digit${token}`;
  const special = CHAR_TO_KEY_CODE[token];
  if (special) return special.shift ? `Shift+${special.code}` : special.code;
  return token;
}

function parseSequenceInput(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (
    trimmed.includes('+') &&
    trimmed !== '+' &&
    !/^\++$|^[^\w+]+$/.test(trimmed)
  ) {
    return trimmed
      .split('+')
      .map(normalizeSingleToken)
      .filter(Boolean);
  }
  if (
    /^(Shift\+|AltGr\+)?(Key[A-Z]|Digit\d|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|Space)$/.test(
      trimmed
    )
  ) {
    return [trimmed];
  }
  return Array.from(trimmed)
    .map(normalizeSingleToken)
    .filter(Boolean);
}

function formatTokenCompact(token: string): string {
  if (KEY_CODE_TO_CHAR[token]) return KEY_CODE_TO_CHAR[token];
  const keyMatch = /^Key([A-Z])$/.exec(token);
  if (keyMatch) return keyMatch[1].toLowerCase();
  const shiftKeyMatch = /^Shift\+Key([A-Z])$/.exec(token);
  if (shiftKeyMatch) return shiftKeyMatch[1];
  const digitMatch = /^Digit(\d)$/.exec(token);
  if (digitMatch) return digitMatch[1];
  return token;
}

function formatSequenceCompact(keys: string[]): string {
  if (keys.length === 0) return '';
  const parts = keys.map(formatTokenCompact);
  const allSingleChars = parts.every((p) => p.length === 1);
  return allSingleChars ? parts.join('') : parts.join(' + ');
}

function normalizeCustomLinkKey(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'none' || trimmed.toLowerCase() === 'off') {
    return '';
  }
  if (/^[a-z]$/i.test(trimmed)) return `Key${trimmed.toUpperCase()}`;
  if (/^[0-9]$/.test(trimmed)) return `Digit${trimmed}`;
  const special = CHAR_TO_KEY_CODE[trimmed];
  if (special && !special.shift) return special.code;
  return trimmed;
}

function formatKeyCodeShort(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

interface SequenceRowProps {
  seq: KeySequence;
  docId: string;
  index: number;
  onUpdate: (index: number, patch: Partial<KeySequence>) => void;
  onDelete: (index: number) => void;
}

const SequenceRow: React.FC<SequenceRowProps> = ({
  seq,
  docId,
  index,
  onUpdate,
  onDelete,
}) => {
  const [inputDraft, setInputDraft] = useState(() =>
    seq.is_regex ? seq.pattern : formatSequenceCompact(seq.keys)
  );

  // Sync draft when loading a different layout document or switching regex externally
  useEffect(() => {
    setInputDraft(seq.is_regex ? seq.pattern : formatSequenceCompact(seq.keys));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId, seq.is_regex]);

  const handleInputChange = (val: string) => {
    setInputDraft(val);
    if (seq.is_regex) {
      onUpdate(index, { pattern: val, keys: [] });
    } else {
      onUpdate(index, { keys: parseSequenceInput(val), pattern: '' });
    }
  };

  const handleRegexToggle = (checked: boolean) => {
    if (checked) {
      onUpdate(index, { is_regex: true, pattern: inputDraft, keys: [] });
    } else {
      onUpdate(index, {
        is_regex: false,
        keys: parseSequenceInput(inputDraft),
        pattern: '',
      });
    }
  };

  return (
    <div className="flex items-center gap-2">
      <input
        type="text"
        value={inputDraft}
        onChange={(e) => handleInputChange(e.target.value)}
        placeholder="Input string or Regex"
        aria-label={`Sequence ${index + 1} input`}
        className="font-bengali h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-base leading-normal text-slate-900 outline-none focus:border-sky-600 placeholder:font-sans placeholder:text-xs placeholder:text-slate-400 dark:border-neutral-700 dark:bg-[#0c0c0e] dark:text-neutral-100 dark:focus:border-[#00a6f4] dark:placeholder:text-neutral-500"
      />
      <input
        type="text"
        value={seq.output}
        onChange={(e) => onUpdate(index, { output: e.target.value })}
        placeholder="Output"
        aria-label={`Sequence ${index + 1} output`}
        className="font-bengali h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-lg leading-normal text-slate-900 outline-none focus:border-sky-600 placeholder:font-sans placeholder:text-xs placeholder:text-slate-400 dark:border-neutral-700 dark:bg-[#0c0c0e] dark:text-neutral-100 dark:focus:border-[#00a6f4] dark:placeholder:text-neutral-500"
      />
      <label className="flex h-10 shrink-0 cursor-pointer items-center gap-1.5 px-1 text-xs font-medium text-slate-700 select-none dark:text-neutral-300">
        <input
          type="checkbox"
          checked={seq.is_regex}
          onChange={(e) => handleRegexToggle(e.target.checked)}
          className="h-4 w-4 rounded accent-sky-600"
        />
        Regex
      </label>
      <button
        type="button"
        onClick={() => onDelete(index)}
        title="Remove sequence"
        aria-label={`Remove sequence ${index + 1}`}
        className="flex h-10 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-neutral-500 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};

export const AdvancedTabsPanel: React.FC<AdvancedTabsPanelProps> = ({
  doc,
  issues,
  openSequencesSignal = 0,
  onAddSequence,
  onUpdateSequence,
  onDeleteSequence,
  onUpdateBehaviors,
  onUpdateTriggers,
  onUpdateMeta,
}) => {
  const [activeTab, setActiveTab] = useState<AdvancedTab | null>(null);
  const [sequenceQuery, setSequenceQuery] = useState('');
  const [listVersion, setListVersion] = useState(0);
  const [showTraditionalRules, setShowTraditionalRules] = useState(false);
  const [capturingLinkKey, setCapturingLinkKey] = useState(false);
  const [linkKeyInput, setLinkKeyInput] = useState(doc.behaviors.link_key);
  const [linkInputFocused, setLinkInputFocused] = useState(false);
  const [autoDetectMsg, setAutoDetectMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!linkInputFocused) {
      setLinkKeyInput(doc.behaviors.link_key);
    }
  }, [doc.behaviors.link_key, linkInputFocused]);

  useEffect(() => {
    setAutoDetectMsg(null);
  }, [doc.meta.id, doc.behaviors.link_key]);

  useEffect(() => {
    setSequenceQuery('');
    setListVersion((v) => v + 1);
  }, [doc.meta.id]);

  useEffect(() => {
    if (openSequencesSignal > 0) {
      setActiveTab('sequences');
      setSequenceQuery('');
      setListVersion((v) => v + 1);
    }
  }, [openSequencesSignal]);

  useEffect(() => {
    if (!capturingLinkKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setCapturingLinkKey(false);
        return;
      }
      if (e.code) {
        onUpdateBehaviors({ link_key: e.code });
        setLinkKeyInput(e.code);
        setCapturingLinkKey(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [capturingLinkKey, onUpdateBehaviors]);

  const handleTabClick = (tab: AdvancedTab) => {
    setActiveTab((prev) => (prev === tab ? null : tab));
  };

  const handleAppendBlankSequence = () => {
    setSequenceQuery('');
    onAddSequence({
      keys: [],
      pattern: '',
      is_regex: false,
      output: '',
      comment: '',
      enabled: true,
    });
  };

  const handleDeleteSequenceRow = (index: number) => {
    onDeleteSequence(index);
    setListVersion((v) => v + 1);
  };

  const normalizedQuery = sequenceQuery.trim().toLowerCase();
  const indexedSequences = doc.sequences.map((seq, originalIndex) => ({
    seq,
    originalIndex,
    inputText: seq.is_regex ? seq.pattern : formatSequenceCompact(seq.keys),
  }));
  const filteredSequences = normalizedQuery
    ? indexedSequences.filter(({ seq, inputText }) => {
        if (inputText.toLowerCase().includes(normalizedQuery)) return true;
        if (seq.pattern.toLowerCase().includes(normalizedQuery)) return true;
        if (seq.keys.join('+').toLowerCase().includes(normalizedQuery)) return true;
        if (seq.output.toLowerCase().includes(normalizedQuery)) return true;
        if (normalizedQuery === 'regex' && seq.is_regex) return true;
        return false;
      })
    : indexedSequences;

  const currentLinkKey = doc.behaviors.link_key;
  const linkKeyDef = MAPPABLE_KEYS.find((k) => k.code === currentLinkKey);
  const linkKeyLabel = currentLinkKey
    ? linkKeyDef
      ? `${linkKeyDef.labelNormal} (${linkKeyDef.code})`
      : currentLinkKey
    : 'Disabled';

  return (
    <section className="rounded-xl border border-slate-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 ${
          activeTab ? 'border-b border-slate-200 dark:border-neutral-800' : ''
        }`}
      >
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-[#1f1f23]">
          {(
            [
              ['sequences', `Sequences (${doc.sequences.length})`],
              ['rules', 'Rules'],
              ['meta', 'Meta'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => handleTabClick(id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeTab === id
                  ? 'bg-sky-600 text-white shadow-xs dark:bg-[#00a6f4] dark:text-neutral-950'
                  : 'text-slate-700 hover:text-slate-950 dark:text-neutral-300 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 text-xs text-slate-500 dark:text-neutral-400">
          <span className="hidden sm:inline">
            Link:{' '}
            <span className="font-mono-tabular font-medium text-slate-700 dark:text-neutral-200">
              {currentLinkKey ? formatKeyCodeShort(currentLinkKey) : 'Off'}
            </span>
          </span>

          {issues.length > 0 && (
            <span className="font-medium text-amber-700 dark:text-amber-400">
              {issues.length} {issues.length === 1 ? 'issue' : 'issues'}
            </span>
          )}

          <button
            type="button"
            onClick={() => setActiveTab((prev) => (prev ? null : 'sequences'))}
            aria-label={activeTab ? 'Collapse panel' : 'Expand panel'}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white"
          >
            {activeTab ? (
              <>
                <span>Hide</span>
                <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                <span>Edit</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {activeTab === 'sequences' && (
        <div className="space-y-2.5 p-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="shrink-0 text-sm font-semibold text-slate-900 dark:text-neutral-100">
              Key Sequences
            </h3>

            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-neutral-500" />
              <input
                type="text"
                value={sequenceQuery}
                onChange={(e) => setSequenceQuery(e.target.value)}
                placeholder="Search sequence, output, or regex..."
                aria-label="Search key sequences"
                className="font-bengali h-8 w-full rounded-lg border border-slate-300 bg-white pr-16 pl-8 text-xs text-slate-900 outline-none transition-colors focus:border-sky-600 placeholder:font-sans placeholder:text-slate-400 dark:border-neutral-700 dark:bg-[#0c0c0e] dark:text-neutral-100 dark:focus:border-[#00a6f4] dark:placeholder:text-neutral-500"
              />
              {sequenceQuery && (
                <div className="absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center gap-1">
                  <span className="font-mono-tabular text-[11px] text-slate-400 dark:text-neutral-500">
                    {filteredSequences.length}/{doc.sequences.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSequenceQuery('')}
                    title="Clear search"
                    aria-label="Clear sequence search"
                    className="flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-neutral-500 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="max-h-[264px] space-y-2 overflow-y-auto pr-1">
            {filteredSequences.length > 0 ? (
              filteredSequences.map(({ seq, originalIndex }) => (
                <SequenceRow
                  key={`${doc.meta.id}-${listVersion}-${originalIndex}`}
                  seq={seq}
                  docId={doc.meta.id}
                  index={originalIndex}
                  onUpdate={onUpdateSequence}
                  onDelete={handleDeleteSequenceRow}
                />
              ))
            ) : (
              <p className="py-4 text-center text-xs text-slate-500 dark:text-neutral-400">
                {doc.sequences.length === 0
                  ? 'No key sequences yet.'
                  : 'No matching sequences found.'}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleAppendBlankSequence}
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 text-xs font-medium text-slate-600 transition-colors hover:border-sky-500 hover:bg-sky-50/40 hover:text-sky-700 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-[#00a6f4] dark:hover:bg-sky-950/20 dark:hover:text-[#38bdf8]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add sequence
          </button>
        </div>
      )}

      {activeTab === 'rules' && (
        <div className="space-y-3 p-3.5">
          {/* Unified Link Key Bar: Manual Entry + Auto (Hasanta) + Dropdown + Assign by Keypress */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 pb-3 dark:border-neutral-800">
            <div>
              <label
                htmlFor="custom-link-key-input"
                className="block text-xs font-semibold text-slate-800 dark:text-neutral-200"
              >
                Link Key
              </label>
              <span
                className={`text-[11px] ${
                  autoDetectMsg
                    ? 'font-medium text-amber-700 dark:text-amber-400'
                    : 'text-slate-500 dark:text-neutral-400'
                }`}
              >
                {autoDetectMsg ?? `Active: ${linkKeyLabel}`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                title="Auto-detect Hasanta (U+09CD) key from layout"
                onClick={() => {
                  setCapturingLinkKey(false);
                  const detected = findHasantaKeyCode(doc);
                  if (detected) {
                    setLinkKeyInput(detected);
                    onUpdateBehaviors({ link_key: detected });
                    setAutoDetectMsg(null);
                  } else {
                    setAutoDetectMsg('Hasanta (U+09CD) not mapped in layout');
                  }
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-semibold text-sky-700 whitespace-nowrap transition-colors hover:border-sky-300 hover:bg-sky-100 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-[#38bdf8] dark:hover:bg-sky-950"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Auto
              </button>

              <input
                id="custom-link-key-input"
                type="text"
                value={linkKeyInput}
                onFocus={() => setLinkInputFocused(true)}
                onBlur={() => {
                  setLinkInputFocused(false);
                  const normalized = normalizeCustomLinkKey(linkKeyInput);
                  setLinkKeyInput(normalized);
                  onUpdateBehaviors({ link_key: normalized });
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  setLinkKeyInput(val);
                  setAutoDetectMsg(null);
                  setCapturingLinkKey(false);
                  onUpdateBehaviors({ link_key: normalizeCustomLinkKey(val) });
                }}
                placeholder="Key (e.g. g, KeyG)"
                aria-label="Custom Link Key"
                className="font-mono-tabular h-10 w-40 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 outline-none focus:border-sky-600 placeholder:text-slate-400 dark:border-neutral-700 dark:bg-[#0c0c0e] dark:text-neutral-100 dark:focus:border-[#00a6f4]"
              />

              <button
                type="button"
                onClick={() => {
                  setAutoDetectMsg(null);
                  setCapturingLinkKey((prev) => !prev);
                }}
                className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                  capturingLinkKey
                    ? 'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-400 dark:bg-amber-950/60 dark:text-amber-200'
                    : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700'
                }`}
              >
                <Keyboard className="h-3.5 w-3.5" />
                {capturingLinkKey ? 'Press key (Esc)...' : 'Assign by Keypress'}
              </button>

              <button
                type="button"
                title="Clear Link Key"
                aria-label="Clear Link Key"
                onClick={() => {
                  setAutoDetectMsg(null);
                  setCapturingLinkKey(false);
                  setLinkKeyInput('');
                  onUpdateBehaviors({ link_key: '' });
                }}
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-slate-50 text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:border-rose-900 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Clean 2-Column Behavior Toggles with Crisp Large Bangla Glyphs */}
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ['pre_base_vowel_reordering', 'Pre-base Vowel Reordering', 'ি, ে, ৈ'],
                ['compound_vowels', 'Compound Vowels', 'ে + া → ো, ে + ৗ → ৌ'],
                ['vowel_composition', 'Vowel Composition', 'অ + া → আ'],
                ['reph_rule', 'Reph Rule', 'ক + র্ → র্ক'],
                ['chandrabindu_fix', 'Chandrabindu Fix', 'ক + ঁ + া → কাঁ'],
              ] as const
            ).map(([field, label, glyphSample]) => (
              <label
                key={field}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 hover:bg-slate-100/70 dark:border-neutral-800 dark:bg-[#0c0c0e] dark:hover:bg-neutral-900"
              >
                <span className="flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-neutral-200">
                  <input
                    type="checkbox"
                    checked={doc.behaviors[field]}
                    onChange={(e) => onUpdateBehaviors({ [field]: e.target.checked })}
                    className="h-4 w-4 accent-sky-600"
                  />
                  <span>{label}</span>
                </span>
                <span className="font-bengali text-lg leading-normal font-medium text-slate-700 dark:text-neutral-200">
                  {glyphSample}
                </span>
              </label>
            ))}
          </div>

          {/* Traditional & Default Rules */}
          <div className="space-y-3 border-t border-slate-100 pt-3.5 dark:border-neutral-800">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-neutral-100">
                  Traditional &amp; Default Rules
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-neutral-400">
                  Configure trigger keys for layout behaviors. These keys correspond to the mappings on the keyboard.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTraditionalRules((prev) => !prev)}
                aria-expanded={showTraditionalRules}
                aria-label={
                  showTraditionalRules
                    ? 'Hide Traditional & Default Rules'
                    : 'Show Traditional & Default Rules'
                }
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white"
              >
                {showTraditionalRules ? (
                  <>
                    <span>Hide</span>
                    <ChevronUp className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    <span>Show</span>
                    <ChevronDown className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>

            {showTraditionalRules && (
              <div className="space-y-2">
                {(
                  [
                    ['e_kaar', 'e-kaar (ে)', (k: string) => `ক + ${k} → কে`],
                    ['i_kaar', 'i-kaar (ি)', (k: string) => `ক + ${k} → কি`],
                    ['oi_kaar', 'oi-kaar (ৈ)', (k: string) => `ক + ${k} → কৈ`],
                    ['aa_kaar', 'aa-kaar (া)', (k: string) => `ক + ${k} → কা`],
                    ['au_kaar', 'au-kaar (ৌ)', (k: string) => `ক + ${k} → কৌ`],
                    ['reph', 'Reph (র্)', (k: string) => `ক + ${k} → র্ক`],
                    ['hasanta', 'Hasanta (্)', (k: string) => `ক + ${k} + খ → ক্খ`],
                  ] as const
                ).map(([field, label, buildPreview]) => {
                  const rawCode = doc.trigger_keys[field] ?? '';
                  const displayKey = rawCode ? formatTokenCompact(rawCode) : '';
                  return (
                    <div key={field} className="flex items-center gap-3">
                      <label
                        htmlFor={`trigger-key-${field}`}
                        className="font-bengali w-32 shrink-0 text-sm font-medium text-slate-700 dark:text-neutral-300"
                      >
                        {label}
                      </label>
                      <input
                        id={`trigger-key-${field}`}
                        type="text"
                        value={displayKey}
                        placeholder="Key"
                        onChange={(e) => {
                          const val = e.target.value;
                          onUpdateTriggers({
                            [field]: val ? normalizeSingleToken(val) : '',
                          });
                        }}
                        className="font-mono-tabular h-10 w-24 shrink-0 rounded-lg border border-slate-300 bg-white px-2 text-center text-sm font-medium text-slate-900 outline-none focus:border-sky-600 placeholder:font-sans placeholder:text-xs placeholder:text-slate-400 dark:border-neutral-700 dark:bg-[#0c0c0e] dark:text-neutral-100 dark:focus:border-[#00a6f4]"
                      />
                      <span className="font-bengali text-base leading-normal text-slate-600 dark:text-neutral-400">
                        {buildPreview(displayKey || '?')}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'meta' && (
        <div className="space-y-3.5 p-3.5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-neutral-100">
            Layout Information
          </h3>

          <div className="space-y-2.5">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
              <label
                htmlFor="meta-layout-name"
                className="w-28 shrink-0 text-xs font-medium text-slate-700 dark:text-neutral-300"
              >
                Layout name <span className="text-rose-500">*</span>
              </label>
              <input
                id="meta-layout-name"
                type="text"
                value={doc.meta.name}
                placeholder="Required before saving"
                onChange={(e) => onUpdateMeta({ name: e.target.value })}
                className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-sky-600 placeholder:text-xs dark:border-neutral-700 dark:bg-[#0c0c0e] dark:text-neutral-100 dark:focus:border-[#00a6f4]"
              />
            </div>

            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
              <label
                htmlFor="meta-layout-version"
                className="w-28 shrink-0 text-xs font-medium text-slate-700 dark:text-neutral-300"
              >
                Version
              </label>
              <input
                id="meta-layout-version"
                type="text"
                value={doc.meta.version}
                placeholder="1.0.0"
                onChange={(e) => onUpdateMeta({ version: e.target.value })}
                className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-sky-600 placeholder:text-xs dark:border-neutral-700 dark:bg-[#0c0c0e] dark:text-neutral-100 dark:focus:border-[#00a6f4]"
              />
            </div>

            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
              <label
                htmlFor="meta-layout-developer"
                className="w-28 shrink-0 text-xs font-medium text-slate-700 dark:text-neutral-300"
              >
                Developer
              </label>
              <input
                id="meta-layout-developer"
                type="text"
                value={doc.meta.developer}
                placeholder="Author name"
                onChange={(e) => onUpdateMeta({ developer: e.target.value })}
                className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-sky-600 placeholder:text-xs dark:border-neutral-700 dark:bg-[#0c0c0e] dark:text-neutral-100 dark:focus:border-[#00a6f4]"
              />
            </div>

            <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-3">
              <label
                htmlFor="meta-layout-comment"
                className="w-28 shrink-0 text-xs font-medium text-slate-700 sm:pt-2.5 dark:text-neutral-300"
              >
                Comment
              </label>
              <textarea
                id="meta-layout-comment"
                value={doc.meta.comment}
                placeholder="Layout description or notes"
                onChange={(e) => onUpdateMeta({ comment: e.target.value })}
                className="h-28 min-w-0 flex-1 resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm leading-relaxed text-slate-900 outline-none focus:border-sky-600 placeholder:text-xs dark:border-neutral-700 dark:bg-[#0c0c0e] dark:text-neutral-100 dark:focus:border-[#00a6f4]"
              />
            </div>
          </div>

          {issues.length > 0 && (
            <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
              {issues.map((issue, idx) => (
                <p key={idx}>
                  <span className="font-semibold">
                    {issue.severity === 'error' ? 'Error:' : 'Warning:'}
                  </span>{' '}
                  {issue.message}
                </p>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-neutral-800 dark:text-neutral-400">
            <span className="font-mono-tabular">Ctrl+S Save</span>
            <span className="font-mono-tabular">Ctrl+O Open</span>
            <span className="font-mono-tabular">Alt+G AltGr</span>
            <span className="font-mono-tabular">Tab Cycle Layers</span>
            <span className="font-mono-tabular">Esc Deselect</span>
          </div>
        </div>
      )}
    </section>
  );
};
