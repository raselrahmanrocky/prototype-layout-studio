import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, ChevronDown, ChevronUp } from 'lucide-react';
import {
  applyTester,
  buildPhoneticTokenDisplay,
  PhoneticEngine,
  sortByLength,
  sortChains,
  swapKeysValues,
  type LengthColumn,
} from '../core/phonetic';
import type { LayoutDocument, LayoutMeta, PhoneticConfig } from '../core/schema';
import type { ValidationIssue } from '../core/validator';

const parseBlockedKeys = (text: string) =>
  text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

interface PhoneticPanelProps {
  doc: LayoutDocument;
  issues: ValidationIssue[];
  readOnly?: boolean;
  onUpdatePhonetic: (patch: Partial<PhoneticConfig>) => void;
  onUpdateMeta: (patch: Partial<LayoutMeta>) => void;
}

export const PhoneticPanel: React.FC<PhoneticPanelProps> = ({
  doc,
  issues,
  readOnly = false,
  onUpdatePhonetic,
  onUpdateMeta,
}) => {
  const [testerInput, setTesterInput] = useState('amar');
  const [showSettings, setShowSettings] = useState(true);
  const [showMeta, setShowMeta] = useState(false);
  const [blockedKeysDraft, setBlockedKeysDraft] = useState(
    doc.phonetic.blocked_keys.join(', ')
  );

  useEffect(() => {
    setBlockedKeysDraft((draft) => {
      const draftKeys = parseBlockedKeys(draft).join('\u0000');
      const docKeys = doc.phonetic.blocked_keys.join('\u0000');
      return draftKeys === docKeys ? draft : doc.phonetic.blocked_keys.join(', ');
    });
  }, [doc.phonetic.blocked_keys]);

  const { rules, single_pass } = doc.phonetic;

  const tokenDisplay = useMemo(() => buildPhoneticTokenDisplay(rules), [rules]);

  const testerResult = useMemo(() => {
    if (!testerInput) return { output: '', steps: [] };
    const engine = new PhoneticEngine(doc.phonetic);
    return {
      output: engine.translate(testerInput),
      steps: applyTester(rules, testerInput),
    };
  }, [doc.phonetic, rules, testerInput]);

  const handleSortLength = (column: LengthColumn, descending: boolean) => {
    if (readOnly) return;
    onUpdatePhonetic({ rules: sortByLength(rules, column, descending) });
  };

  const handleSortChains = () => {
    if (readOnly) return;
    onUpdatePhonetic({ rules: sortChains(rules) });
  };

  const handleSwap = () => {
    if (readOnly) return;
    onUpdatePhonetic({ rules: swapKeysValues(rules) });
  };

  return (
    <section className="flex flex-col rounded-xl border border-slate-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
      {/* Header */}
      <div className="border-b border-slate-200 px-3.5 py-2.5 dark:border-neutral-800">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-neutral-100">
            Phonetic Builder
          </h2>
          <div className="font-mono-tabular flex items-center gap-2 text-[11px] text-slate-500 dark:text-neutral-400">
            <span>{rules.length} rules</span>
          </div>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-neutral-400">
          Engine settings, builder tools, rule tester, and metadata. Ordered rules are in the
          panel below the keyboard.
        </p>
      </div>

      <div className="divide-y divide-slate-200 dark:divide-neutral-800">
        {/* Engine Settings */}
        <div className="px-3.5 py-3">
          <button
            type="button"
            onClick={() => setShowSettings((prev) => !prev)}
            className="flex w-full items-center justify-between text-left"
          >
            <span className="text-xs font-semibold text-slate-800 dark:text-neutral-200">
              Engine Settings
            </span>
            {showSettings ? (
              <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>

          {showSettings && (
            <div className="mt-2.5 space-y-2.5">
              <div className="flex flex-col gap-1.5">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-800 dark:text-neutral-200">
                  <input
                    type="checkbox"
                    checked={doc.phonetic.single_pass}
                    disabled={readOnly}
                    onChange={(e) => onUpdatePhonetic({ single_pass: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                  />
                  <span>Single-Pass Conversion</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-500 dark:text-neutral-400">
                  <input
                    type="checkbox"
                    checked={doc.phonetic.macro_translate}
                    disabled={readOnly}
                    onChange={(e) => onUpdatePhonetic({ macro_translate: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                  />
                  <span>Macro Translate (experimental · not active in v1)</span>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[11px] text-slate-600 dark:text-neutral-400">
                  <span>Ignore Chars</span>
                  <input
                    type="text"
                    readOnly={readOnly}
                    value={doc.phonetic.ignore_chars.join('')}
                    placeholder="e.g. ⠀"
                    onChange={(e) =>
                      onUpdatePhonetic({ ignore_chars: Array.from(e.target.value) })
                    }
                    className="font-mono-tabular w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-sky-600 read-only:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:read-only:bg-neutral-900"
                  />
                </label>

                <label className="space-y-1 text-[11px] text-slate-600 dark:text-neutral-400">
                  <span>Non-Joiner Chars (flush buffer)</span>
                  <input
                    type="text"
                    readOnly={readOnly}
                    value={doc.phonetic.non_joiner_chars.join('')}
                    placeholder="e.g. ."
                    onChange={(e) =>
                      onUpdatePhonetic({ non_joiner_chars: Array.from(e.target.value) })
                    }
                    className="font-mono-tabular w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-sky-600 read-only:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:read-only:bg-neutral-900"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-[11px] text-slate-600 dark:text-neutral-400">
                <span>Blocked Keys (comma-separated, informational)</span>
                <input
                  type="text"
                  readOnly={readOnly}
                  value={blockedKeysDraft}
                  placeholder="Digit1, Tab"
                  onChange={(e) => {
                    setBlockedKeysDraft(e.target.value);
                    onUpdatePhonetic({ blocked_keys: parseBlockedKeys(e.target.value) });
                  }}
                  className="font-mono-tabular w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-sky-600 read-only:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:read-only:bg-neutral-900"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[11px] text-slate-600 dark:text-neutral-400">
                  <span>Dictionary ID (metadata)</span>
                  <input
                    type="text"
                    readOnly={readOnly}
                    value={doc.phonetic.dictionary_id}
                    placeholder="optional"
                    onChange={(e) => onUpdatePhonetic({ dictionary_id: e.target.value })}
                    className="font-mono-tabular w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-sky-600 read-only:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:read-only:bg-neutral-900"
                  />
                </label>
                <label className="space-y-1 text-[11px] text-slate-600 dark:text-neutral-400">
                  <span>Reverse Map ID (metadata)</span>
                  <input
                    type="text"
                    readOnly={readOnly}
                    value={doc.phonetic.reverse_map_id}
                    placeholder="optional"
                    onChange={(e) => onUpdatePhonetic({ reverse_map_id: e.target.value })}
                    className="font-mono-tabular w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-sky-600 read-only:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:read-only:bg-neutral-900"
                  />
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Builder Tools & Rule Tester */}
        <div className="space-y-2.5 px-3.5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-neutral-200">
              Builder Tools
            </span>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                disabled={readOnly}
                onClick={() => handleSortLength('pattern', false)}
                className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                Pat ↑
              </button>
              <button
                type="button"
                disabled={readOnly}
                onClick={() => handleSortLength('pattern', true)}
                className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                Pat ↓
              </button>
              <button
                type="button"
                disabled={readOnly}
                onClick={() => handleSortLength('replacement', false)}
                className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                Rep ↑
              </button>
              <button
                type="button"
                disabled={readOnly}
                onClick={() => handleSortLength('replacement', true)}
                className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                Rep ↓
              </button>
              <button
                type="button"
                disabled={readOnly}
                onClick={handleSortChains}
                className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                Sort Chains
              </button>
              <button
                type="button"
                disabled={readOnly}
                onClick={handleSwap}
                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
              >
                <ArrowLeftRight className="h-3 w-3" />
                Swap
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-slate-600 dark:text-neutral-400">
              Rule Tester (raw output, ignore chars preserved)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={testerInput}
                onChange={(e) => setTesterInput(e.target.value)}
                placeholder="Type sample word (e.g. amar, pri, a.b)"
                className="font-mono-tabular min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-sky-600 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
              />
              <span className="font-bengali shrink-0 rounded-md bg-slate-100 px-2.5 py-1.5 text-sm font-medium text-slate-900 dark:bg-neutral-800 dark:text-white">
                {testerResult.output || '—'}
              </span>
            </div>
            {testerInput && testerResult.steps.length > 0 && (
              <div className="font-mono-tabular space-y-0.5 border-t border-slate-100 pt-1.5 text-[11px] text-slate-500 dark:border-neutral-800 dark:text-neutral-400">
                {single_pass && (
                  <div className="font-sans text-[10px] text-amber-600 dark:text-amber-400">
                    Trace lists normal-mode chain steps; output above uses single-pass ordering.
                  </div>
                )}
                {testerResult.steps.map((s) => (
                  <div key={`${s.index}-${s.after}`} className="flex items-baseline gap-2">
                    <span className="w-7 shrink-0 text-right text-slate-400">#{s.index + 1}</span>
                    <span className="font-bengali truncate">
                      {tokenDisplay.encode(s.before)} →{' '}
                      <span className="text-slate-900 dark:text-neutral-100">
                        {tokenDisplay.encode(s.after)}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Metadata & Validation */}
        <div className="px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => setShowMeta((prev) => !prev)}
            className="flex w-full items-center justify-between text-left"
          >
            <span className="text-xs font-semibold text-slate-800 dark:text-neutral-200">
              Metadata &amp; Validation
              {issues.length > 0 && (
                <span className="ml-2 font-normal text-amber-600 dark:text-amber-400">
                  {issues.length} {issues.length === 1 ? 'issue' : 'issues'}
                </span>
              )}
            </span>
            {showMeta ? (
              <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>

          {showMeta && (
            <div className="mt-2.5 space-y-2">
              <div className="grid grid-cols-[1fr_92px] gap-2">
                <input
                  type="text"
                  readOnly={readOnly}
                  value={doc.meta.name}
                  placeholder="Layout Name"
                  onChange={(e) => onUpdateMeta({ name: e.target.value })}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-sky-600 read-only:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
                <input
                  type="text"
                  readOnly={readOnly}
                  value={doc.meta.version}
                  placeholder="1.0.0"
                  onChange={(e) => onUpdateMeta({ version: e.target.value })}
                  className="font-mono-tabular rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-sky-600 read-only:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>
              <input
                type="text"
                readOnly={readOnly}
                value={doc.meta.developer}
                placeholder="Developer"
                onChange={(e) => onUpdateMeta({ developer: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-sky-600 read-only:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
              />
              <input
                type="text"
                readOnly={readOnly}
                value={doc.meta.comment}
                placeholder="Comment"
                onChange={(e) => onUpdateMeta({ comment: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-sky-600 read-only:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
              />

              {issues.length > 0 && (
                <ul className="space-y-1 border-t border-slate-100 pt-2 text-[11px] dark:border-neutral-800">
                  {issues.map((issue, i) => (
                    <li
                      key={`${issue.field}-${i}`}
                      className={
                        issue.severity === 'error'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }
                    >
                      [{issue.severity === 'error' ? 'Error' : 'Warn'}] {issue.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
