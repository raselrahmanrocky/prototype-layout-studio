import React, { useEffect, useRef, useState } from 'react';
import { Trash2, Plus, Check, X } from 'lucide-react';
import { findPhysicalKey } from '../core/keys';
import { KEY_LAYERS, type KeyLayer, type KeySequence, type LayoutDocument } from '../core/schema';
import type { ValidationIssue } from '../core/validator';

interface EditorSidebarProps {
  doc: LayoutDocument;
  selectedKey: string | null;
  activeLayer: KeyLayer;
  focusedLayer: KeyLayer;
  autoFocusRequest: number;
  issues: ValidationIssue[];
  onSetFocusedLayer: (layer: KeyLayer) => void;
  onUpdateKeyLayer: (keyCode: string, layer: KeyLayer, value: string) => void;
  onClearKey: (keyCode: string) => void;
  onDeselectKey: () => void;
  onAddSequence: (seq: KeySequence) => void;
  onToggleSequence: (index: number) => void;
  onToggleSequenceRegex: (index: number) => void;
  onDeleteSequence: (index: number) => void;
  onUpdateBehaviors: (patch: Partial<LayoutDocument['behaviors']>) => void;
  onUpdateTriggers: (patch: Partial<LayoutDocument['trigger_keys']>) => void;
  onUpdateMeta: (patch: Partial<LayoutDocument['meta']>) => void;
}

const BENGALI_HELPERS: { label: string; value: string; title: string }[] = [
  { label: '্', value: '্', title: 'Hasanta (U+09CD)' },
  { label: '্য', value: '্য', title: 'Ya-phala' },
  { label: '্র', value: '্র', title: 'Ra-phala' },
  { label: 'র্', value: 'র্', title: 'Reph' },
  { label: 'ৎ', value: 'ৎ', title: 'Khanda Ta' },
  { label: 'ং', value: 'ং', title: 'Anusvara' },
  { label: 'ঃ', value: 'ঃ', title: 'Visarga' },
  { label: 'ঁ', value: 'ঁ', title: 'Chandrabindu' },
  { label: 'া', value: 'া', title: 'Aa-kaar' },
  { label: 'ি', value: 'ি', title: 'I-kaar' },
  { label: 'ী', value: 'ী', title: 'Ii-kaar' },
  { label: 'ু', value: 'ু', title: 'U-kaar' },
  { label: 'ূ', value: 'ূ', title: 'Uu-kaar' },
  { label: 'ৃ', value: 'ৃ', title: 'Ri-kaar' },
  { label: 'ে', value: 'ে', title: 'E-kaar' },
  { label: 'ৈ', value: 'ৈ', title: 'Oi-kaar' },
  { label: 'ো', value: 'ো', title: 'O-kaar' },
  { label: 'ৌ', value: 'ৌ', title: 'Au-kaar' },
  { label: 'ZWNJ', value: '\u200C', title: 'Zero Width Non-Joiner (U+200C)' },
  { label: 'ZWJ', value: '\u200D', title: 'Zero Width Joiner (U+200D)' },
];

type SidebarTab = 'key' | 'sequences' | 'rules' | 'meta';

export const EditorSidebar: React.FC<EditorSidebarProps> = ({
  doc,
  selectedKey,
  activeLayer,
  focusedLayer,
  autoFocusRequest,
  issues,
  onSetFocusedLayer,
  onUpdateKeyLayer,
  onAddSequence,
  onToggleSequence,
  onToggleSequenceRegex,
  onDeleteSequence,
  onUpdateBehaviors,
  onUpdateTriggers,
  onUpdateMeta,
}) => {
  const [tab, setTab] = useState<SidebarTab>('key');
  const [activeInputLayer, setActiveInputLayer] = useState<KeyLayer | null>(null);
  const [hideSingleKeys, setHideSingleKeys] = useState(false);
  const [seqFilter, setSeqFilter] = useState('');
  const [newSeqKeys, setNewSeqKeys] = useState('');
  const [newSeqOutput, setNewSeqOutput] = useState('');
  const [newSeqComment, setNewSeqComment] = useState('');
  const [newSeqIsRegex, setNewSeqIsRegex] = useState(false);

  const inputsContainerRef = useRef<HTMLDivElement>(null);
  const helpersContainerRef = useRef<HTMLDivElement>(null);
  const inputRefs = useRef<Partial<Record<KeyLayer, HTMLInputElement | null>>>({});
  const lastHandledFocusReq = useRef(0);

  useEffect(() => {
    setActiveInputLayer(null);
  }, [selectedKey, tab]);

  useEffect(() => {
    if (autoFocusRequest === 0 || autoFocusRequest === lastHandledFocusReq.current) return;
    lastHandledFocusReq.current = autoFocusRequest;
    if (tab !== 'key' || !selectedKey) return;
    const target = activeLayer;
    const raf = requestAnimationFrame(() => {
      const el = inputRefs.current[target];
      if (el) {
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
        setActiveInputLayer(target);
        onSetFocusedLayer(target);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [autoFocusRequest, activeLayer, onSetFocusedLayer, selectedKey, tab]);

  useEffect(() => {
    if (!activeInputLayer) return;
    const handleOutsideMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      const inInputs =
        inputsContainerRef.current?.contains(target) &&
        target instanceof HTMLElement &&
        target.tagName === 'INPUT';
      const inHelpers = helpersContainerRef.current?.contains(target);
      if (!inInputs && !inHelpers) {
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        setActiveInputLayer(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideMouseDown);
    return () => document.removeEventListener('mousedown', handleOutsideMouseDown);
  }, [activeInputLayer]);

  const selectedKeyDef = selectedKey ? findPhysicalKey(selectedKey) : undefined;
  const currentMapping = selectedKey ? doc.keymap[selectedKey] : undefined;

  const insertHelper = (charValue: string) => {
    if (!selectedKey) return;
    const targetLayer = activeInputLayer ?? focusedLayer;
    const prev = currentMapping ? currentMapping[targetLayer] ?? '' : '';
    onUpdateKeyLayer(selectedKey, targetLayer, `${prev}${charValue}`);
  };

  const handleCreateSequence = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSeqKeys.trim() || !newSeqOutput) return;
    const seq: KeySequence = newSeqIsRegex
      ? {
          keys: [],
          pattern: newSeqKeys.trim(),
          is_regex: true,
          output: newSeqOutput,
          comment: newSeqComment.trim(),
          enabled: true,
        }
      : {
          keys: newSeqKeys
            .split('+')
            .map((k) => k.trim())
            .filter(Boolean),
          pattern: '',
          is_regex: false,
          output: newSeqOutput,
          comment: newSeqComment.trim(),
          enabled: true,
        };
    onAddSequence(seq);
    setNewSeqKeys('');
    setNewSeqOutput('');
    setNewSeqComment('');
  };

  const filteredSequences = doc.sequences
    .map((seq, index) => ({ seq, index }))
    .filter(({ seq }) => {
      if (hideSingleKeys && !seq.is_regex && seq.keys.length <= 1) return false;
      const q = seqFilter.trim().toLowerCase();
      if (!q) return true;
      return (
        seq.output.toLowerCase().includes(q) ||
        seq.comment.toLowerCase().includes(q) ||
        seq.pattern.toLowerCase().includes(q) ||
        seq.keys.join('+').toLowerCase().includes(q)
      );
    });

  return (
    <aside className="flex w-full flex-col rounded-xl border border-slate-200 bg-white dark:border-neutral-800 dark:bg-[#141416] lg:w-[376px] lg:shrink-0">
      <div className="grid grid-cols-4 gap-1.5 border-b border-slate-200 p-2.5 dark:border-neutral-800">
        {(
          [
            ['key', 'Key Edit'],
            ['sequences', 'Sequences'],
            ['rules', 'Rules'],
            ['meta', 'Meta'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-md px-1.5 py-1.5 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === id
                ? 'bg-sky-600 text-white dark:bg-[#00a6f4] dark:text-neutral-950'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-[#27272a] dark:text-neutral-200 dark:hover:bg-neutral-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 lg:max-h-[640px]">
        {tab === 'key' && (
          <>
            {!selectedKey || !selectedKeyDef ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600 dark:border-neutral-800 dark:bg-[#0c0c0e] dark:text-neutral-400">
                Click any mappable keycap on the keyboard grid to inspect and edit its 4 layers. Press{' '}
                <span className="font-mono-tabular font-semibold text-slate-900 dark:text-neutral-100">
                  Esc
                </span>{' '}
                at any time to deselect.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3 dark:border-neutral-800">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-neutral-100">
                    Mapping for key
                  </h3>
                  <span
                    title={selectedKeyDef.code}
                    className="inline-flex min-w-[26px] items-center justify-center rounded-full bg-sky-600 px-2.5 py-0.5 text-xs font-bold text-white dark:bg-[#00a6f4] dark:text-neutral-950"
                  >
                    {selectedKeyDef.labelNormal || selectedKeyDef.code}
                  </span>
                </div>

                <div ref={inputsContainerRef} className="space-y-2.5">
                  {KEY_LAYERS.map((layer) => {
                    const val = currentMapping ? currentMapping[layer.id] ?? '' : '';
                    const isFocused = activeInputLayer === layer.id;
                    return (
                      <div key={layer.id} className="flex items-center gap-2.5">
                        <div className="w-32 shrink-0">
                          <label className="block text-xs font-medium text-slate-800 dark:text-neutral-200">
                            {layer.label}
                          </label>
                          {layer.hint && (
                            <span className="block text-[10px] leading-tight text-slate-500 dark:text-neutral-500">
                              {layer.hint}
                            </span>
                          )}
                        </div>
                        <input
                          ref={(el) => {
                            inputRefs.current[layer.id] = el;
                          }}
                          type="text"
                          value={val}
                          onFocus={() => {
                            setActiveInputLayer(layer.id);
                            onSetFocusedLayer(layer.id);
                          }}
                          onBlur={() =>
                            setActiveInputLayer((prev) => (prev === layer.id ? null : prev))
                          }
                          onChange={(e) => onUpdateKeyLayer(selectedKey, layer.id, e.target.value)}
                          placeholder="Empty"
                          className={`font-bengali h-9 min-w-0 flex-1 rounded-lg border px-3 text-sm outline-none transition-colors ${
                            isFocused
                              ? 'border-sky-600 bg-white ring-1 ring-sky-600 dark:border-[#00a6f4] dark:bg-[#0c0c0e] dark:ring-[#00a6f4]'
                              : 'border-slate-300 bg-white dark:border-neutral-800 dark:bg-[#0c0c0e]'
                          } text-slate-900 placeholder:text-slate-400 dark:text-neutral-100 dark:placeholder:text-neutral-500`}
                        />
                        <button
                          type="button"
                          title={`Clear ${layer.label}`}
                          aria-label={`Clear ${layer.label}`}
                          onClick={() => onUpdateKeyLayer(selectedKey, layer.id, '')}
                          className="flex h-9 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-slate-50 text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-neutral-800 dark:bg-[#161618] dark:text-neutral-200 dark:hover:border-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-white"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div
                  ref={helpersContainerRef}
                  className="space-y-2 border-t border-slate-200 pt-3 dark:border-neutral-800"
                >
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-neutral-400">
                    <span className="font-semibold text-slate-800 dark:text-neutral-200">
                      Bengali Helpers & Special Chars
                    </span>
                    <span>
                      Target: {KEY_LAYERS.find((l) => l.id === (activeInputLayer ?? focusedLayer))?.label}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {BENGALI_HELPERS.map((h) => (
                      <button
                        key={h.title}
                        type="button"
                        title={h.title}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => insertHelper(h.value)}
                        className="font-bengali flex h-9 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-800 hover:border-sky-500 hover:bg-sky-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:border-sky-400 dark:hover:bg-neutral-700"
                      >
                        {h.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'sequences' && (
          <div className="space-y-4">
            <form
              onSubmit={handleCreateSequence}
              className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-neutral-800 dark:bg-neutral-950"
            >
              <h3 className="text-xs font-semibold text-slate-800 dark:text-neutral-200">
                Add Sequence or Regex Rule
              </h3>
              <input
                type="text"
                value={newSeqKeys}
                onChange={(e) => setNewSeqKeys(e.target.value)}
                placeholder={
                  newSeqIsRegex ? 'Regex pattern (e.g. অা$)' : 'Keys (e.g. KeyJ + KeyG + Shift+KeyN)'
                }
                className="font-mono-tabular w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newSeqOutput}
                  onChange={(e) => setNewSeqOutput(e.target.value)}
                  placeholder="Output (e.g. ক্ষ)"
                  className="font-bengali rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
                />
                <input
                  type="text"
                  value={newSeqComment}
                  onChange={(e) => setNewSeqComment(e.target.value)}
                  placeholder="Comment"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-neutral-300">
                  <input
                    type="checkbox"
                    checked={newSeqIsRegex}
                    onChange={(e) => setNewSeqIsRegex(e.target.checked)}
                    className="h-3.5 w-3.5 accent-sky-600"
                  />
                  Regex Pattern
                </label>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Sequence
                </button>
              </div>
            </form>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-neutral-300">
                  <input
                    type="checkbox"
                    checked={hideSingleKeys}
                    onChange={(e) => setHideSingleKeys(e.target.checked)}
                    className="h-3.5 w-3.5 accent-sky-600"
                  />
                  Hide single keys
                </label>
                <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-neutral-400">
                  {filteredSequences.length} rules
                </span>
              </div>
              <input
                type="text"
                value={seqFilter}
                onChange={(e) => setSeqFilter(e.target.value)}
                placeholder="Filter sequences..."
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
              />

              {filteredSequences.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500 dark:text-neutral-400">
                  No sequences match the current filter.
                </p>
              ) : (
                <div className="space-y-2">
                  {filteredSequences.map(({ seq, index }) => (
                    <div
                      key={index}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-neutral-800 dark:bg-neutral-950"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono-tabular truncate font-semibold text-slate-800 dark:text-neutral-200">
                            {seq.is_regex ? `/${seq.pattern}/` : seq.keys.join(' + ')}
                          </span>
                          <span aria-hidden="true" className="text-slate-400">
                            →
                          </span>
                          <span className="font-bengali font-bold text-sky-700 dark:text-sky-400">
                            {seq.output}
                          </span>
                        </div>
                        {seq.comment && (
                          <p className="truncate text-[11px] text-slate-500 dark:text-neutral-400">
                            {seq.comment}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onToggleSequence(index)}
                          title={seq.enabled ? 'Disable rule' : 'Enable rule'}
                          className={`rounded px-1.5 py-1 text-[10px] font-semibold ${
                            seq.enabled
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-slate-200 text-slate-600 dark:bg-neutral-800 dark:text-neutral-400'
                          }`}
                        >
                          <Check className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleSequenceRegex(index)}
                          className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:border-neutral-700 dark:text-neutral-300"
                        >
                          {seq.is_regex ? 'Regex' : 'Keys'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSequence(index)}
                          aria-label="Delete sequence"
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'rules' && (
          <div className="space-y-4">
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-neutral-200">
                Link Key & Layout Behaviors
              </h3>
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs text-slate-600 dark:text-neutral-400">Link Key</label>
                <select
                  value={doc.behaviors.link_key}
                  onChange={(e) => onUpdateBehaviors({ link_key: e.target.value })}
                  className="font-mono-tabular rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                >
                  <option value="KeyG">KeyG (G)</option>
                  <option value="Slash">Slash (/)</option>
                  <option value="KeyH">KeyH (H)</option>
                  <option value="Semicolon">Semicolon (;)</option>
                </select>
              </div>

              {(
                [
                  ['pre_base_vowel_reordering', 'Pre-base Vowel Reordering (ি, ে, ৈ)'],
                  ['compound_vowels', 'Compound Vowels (ে+া → ো, ে+ৗ → ৌ)'],
                  ['vowel_composition', 'Vowel Composition (অ+া → আ)'],
                  ['reph_rule', 'Reph Rule (ক+র্ → র্ক)'],
                  ['chandrabindu_fix', 'Chandrabindu Fix (ক+ঁ+া → কাঁ)'],
                ] as const
              ).map(([field, label]) => (
                <label
                  key={field}
                  className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-700 dark:text-neutral-300"
                >
                  <input
                    type="checkbox"
                    checked={doc.behaviors[field]}
                    onChange={(e) => onUpdateBehaviors({ [field]: e.target.checked })}
                    className="mt-0.5 h-3.5 w-3.5 accent-sky-600"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-neutral-800">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-neutral-200">
                Traditional Trigger Keys
              </h3>
              {(
                [
                  ['e_kaar', 'e-kaar (ে)', 'ক + c → কে'],
                  ['i_kaar', 'i-kaar (ি)', 'ক + d → কি'],
                  ['oi_kaar', 'oi-kaar (ৈ)', 'ক + C → কৈ'],
                  ['aa_kaar', 'aa-kaar (া)', 'ক + f → কা'],
                  ['au_kaar', 'au-kaar (ৌ)', 'ক + X → কৌ'],
                  ['reph', 'Reph (র্)', 'ক + A → র্ক'],
                  ['hasanta', 'Hasanta (্)', 'ক + g + ষ → ক্ষ'],
                ] as const
              ).map(([field, label, example]) => (
                <div key={field} className="flex items-center gap-2">
                  <span className="w-24 shrink-0 text-[11px] text-slate-600 dark:text-neutral-400">
                    {label}
                  </span>
                  <input
                    type="text"
                    value={doc.trigger_keys[field]}
                    onChange={(e) => onUpdateTriggers({ [field]: e.target.value })}
                    className="font-mono-tabular min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                  <span className="font-bengali w-20 shrink-0 text-right text-[11px] text-slate-500 dark:text-neutral-400">
                    {example}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'meta' && (
          <div className="space-y-4">
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-neutral-200">
                Layout Metadata
              </h3>
              {(
                [
                  ['name', 'Layout Name *', 'Required before saving'],
                  ['version', 'Version', '1.0.0'],
                  ['developer', 'Developer', 'Author name'],
                  ['comment', 'Comment', 'Layout notes'],
                ] as const
              ).map(([field, label, placeholder]) => (
                <div key={field} className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-neutral-400">
                    {label}
                  </label>
                  <input
                    type="text"
                    value={doc.meta[field]}
                    placeholder={placeholder}
                    onChange={(e) => onUpdateMeta({ [field]: e.target.value })}
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </div>
              ))}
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

            <div className="space-y-1.5 border-t border-slate-200 pt-3 text-xs text-slate-600 dark:border-neutral-800 dark:text-neutral-400">
              <h3 className="font-semibold text-slate-800 dark:text-neutral-200">
                Keyboard Shortcuts
              </h3>
              <p className="font-mono-tabular">Ctrl + S — Save layout (.json)</p>
              <p className="font-mono-tabular">Ctrl + O — Open layout (.json)</p>
              <p className="font-mono-tabular">Alt + G — Toggle AltGr layer</p>
              <p className="font-mono-tabular">Tab — Cycle 4 key layers</p>
              <p className="font-mono-tabular">Esc — Deselect selected key</p>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
