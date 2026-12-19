import React, { useMemo } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import {
  buildPhoneticTokenDisplay,
  findChained,
  findDuplicatePatterns,
  findRedundant,
  hasBackslashGroupRef,
  patternCompileError,
} from '../core/phonetic';
import type { LayoutDocument, PhoneticConfig, PhoneticRule } from '../core/schema';

interface PhoneticRulesPanelProps {
  doc: LayoutDocument;
  readOnly?: boolean;
  onUpdatePhonetic: (patch: Partial<PhoneticConfig>) => void;
}

export const PhoneticRulesPanel: React.FC<PhoneticRulesPanelProps> = ({
  doc,
  readOnly = false,
  onUpdatePhonetic,
}) => {
  const { rules, single_pass } = doc.phonetic;

  const diagnostics = useMemo(() => {
    const chained = new Set(findChained(rules));
    const redundant = new Set(findRedundant(rules));
    const duplicates = new Set(findDuplicatePatterns(rules));

    return rules.map((r, idx) => {
      const tags: string[] = [];
      let isError = false;
      if (!r.enabled) {
        tags.push('disabled');
      } else {
        if (!r.pattern) {
          tags.push('empty pattern');
        } else {
          const err = patternCompileError(r.pattern);
          if (err) {
            isError = true;
            tags.push(
              single_pass ? `invalid regex (escaped literal)` : `invalid regex (literal fallback)`
            );
          }
        }
        if (hasBackslashGroupRef(r.replacement)) {
          tags.push('use $1');
        }
        if (duplicates.has(idx)) {
          tags.push('duplicate');
        }
        if (chained.has(idx)) {
          tags.push('chained');
        }
        if (redundant.has(idx)) {
          tags.push('redundant');
        }
      }
      return { warning: tags.join(' · '), isError };
    });
  }, [rules, single_pass]);

  const warningCount = diagnostics.filter((d) => d.warning && d.warning !== 'disabled').length;
  const tokenDisplay = useMemo(() => buildPhoneticTokenDisplay(rules), [rules]);

  const handleAddRule = () => {
    if (readOnly) return;
    onUpdatePhonetic({
      rules: [...rules, { pattern: '', replacement: '', comment: '', enabled: true }],
    });
  };

  const handleUpdateRule = (idx: number, patch: Partial<PhoneticRule>) => {
    if (readOnly) return;
    onUpdatePhonetic({
      rules: rules.map((r, i) => (i === idx ? { ...r, ...patch } : r)),
    });
  };

  const handleDeleteRule = (idx: number) => {
    if (readOnly) return;
    onUpdatePhonetic({
      rules: rules.filter((_, i) => i !== idx),
    });
  };

  const handleMoveRule = (idx: number, delta: number) => {
    if (readOnly) return;
    const target = idx + delta;
    if (target < 0 || target >= rules.length) return;
    const next = [...rules];
    [next[idx], next[target]] = [next[target], next[idx]];
    onUpdatePhonetic({ rules: next });
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5 dark:border-neutral-800">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-neutral-100">
              Ordered Rules
            </h2>
            <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-neutral-400">
              {rules.length} rules
            </span>
            {warningCount > 0 && (
              <>
                <span className="text-[11px] text-slate-400 dark:text-neutral-500" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono-tabular text-[11px] text-amber-600 dark:text-amber-400">
                  {warningCount} flagged
                </span>
              </>
            )}
          </div>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-neutral-400">
            Rules run top to bottom with Longest Match First priority. Use{' '}
            <code className="font-mono-tabular">$1</code> (or{' '}
            <code className="font-mono-tabular">{'${1}'}</code>) for group references and{' '}
            <code className="font-mono-tabular">$$</code> for a literal{' '}
            <code className="font-mono-tabular">$</code>.
          </p>
        </div>
        <button
          type="button"
          disabled={readOnly}
          onClick={handleAddRule}
          className="inline-flex shrink-0 items-center gap-1 rounded-md bg-sky-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-40 whitespace-nowrap dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Rule
        </button>
      </div>

      <div className="p-3.5">
        {rules.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-neutral-400">
            No phonetic rules defined yet. Add a rule to start translating input words.
          </div>
        ) : (
          <div className="max-h-[420px] overflow-auto rounded-lg border border-slate-200 dark:border-neutral-800">
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-medium text-slate-500 shadow-[inset_0_-1px_0_rgb(226,232,240)] dark:bg-neutral-800 dark:text-neutral-400 dark:shadow-[inset_0_-1px_0_rgb(38,38,38)]">
                <tr>
                  <th className="w-10 py-2 pr-1 pl-2 text-right">#</th>
                  <th className="py-2 pr-2">Pattern</th>
                  <th className="py-2 pr-2">Replacement</th>
                  <th className="hidden py-2 pr-2 sm:table-cell">Comment</th>
                  <th className="w-12 py-2 text-center">On</th>
                  <th className="w-[104px] py-2 pr-2 text-right">Order</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-neutral-800/80">
                {rules.map((rule, idx) => {
                  const diag = diagnostics[idx];
                  return (
                    <React.Fragment key={idx}>
                      <tr
                        className={`group transition-colors hover:bg-slate-50 dark:hover:bg-neutral-800/40 ${
                          rule.enabled ? '' : 'opacity-60'
                        }`}
                      >
                        <td className="font-mono-tabular py-1.5 pr-1 pl-2 text-right text-[11px] text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-1.5 pr-2">
                          <input
                            type="text"
                            readOnly={readOnly}
                            value={tokenDisplay.encode(rule.pattern)}
                            placeholder="regex"
                            aria-label={`Rule ${idx + 1} pattern`}
                            onChange={(e) =>
                              handleUpdateRule(idx, {
                                pattern: tokenDisplay.decode(e.target.value),
                              })
                            }
                            className={`font-mono-tabular w-full min-w-[90px] rounded border px-2 py-1 text-xs outline-none focus:border-sky-600 read-only:bg-slate-50 dark:bg-neutral-950 dark:read-only:bg-neutral-900 ${
                              diag.isError
                                ? 'border-red-400 text-red-700 dark:border-red-700 dark:text-red-300'
                                : 'border-slate-200 text-slate-900 dark:border-neutral-700 dark:text-neutral-100'
                            }`}
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <input
                            type="text"
                            readOnly={readOnly}
                            value={tokenDisplay.encode(rule.replacement)}
                            placeholder="output"
                            aria-label={`Rule ${idx + 1} replacement`}
                            onChange={(e) =>
                              handleUpdateRule(idx, {
                                replacement: tokenDisplay.decode(e.target.value),
                              })
                            }
                            className="font-bengali w-full min-w-[80px] rounded border border-slate-200 px-2 py-1 text-xs text-slate-900 outline-none focus:border-sky-600 read-only:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:read-only:bg-neutral-900"
                          />
                        </td>
                        <td className="hidden py-1.5 pr-2 sm:table-cell">
                          <input
                            type="text"
                            readOnly={readOnly}
                            value={rule.comment}
                            placeholder="note"
                            aria-label={`Rule ${idx + 1} comment`}
                            onChange={(e) => handleUpdateRule(idx, { comment: e.target.value })}
                            className="w-full min-w-[90px] rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 outline-none focus:border-sky-600 read-only:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300 dark:read-only:bg-neutral-900"
                          />
                        </td>
                        <td className="py-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={rule.enabled}
                            disabled={readOnly}
                            aria-label={`Rule ${idx + 1} enabled`}
                            onChange={(e) => handleUpdateRule(idx, { enabled: e.target.checked })}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600"
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <div className="flex items-center justify-end gap-0.5">
                            <button
                              type="button"
                              disabled={readOnly || idx === 0}
                              onClick={() => handleMoveRule(idx, -1)}
                              title="Move up"
                              aria-label={`Move rule ${idx + 1} up`}
                              className="rounded p-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-30 dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-white"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={readOnly || idx === rules.length - 1}
                              onClick={() => handleMoveRule(idx, 1)}
                              title="Move down"
                              aria-label={`Move rule ${idx + 1} down`}
                              className="rounded p-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-30 dark:text-neutral-400 dark:hover:bg-neutral-700 dark:hover:text-white"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={readOnly}
                              onClick={() => handleDeleteRule(idx)}
                              title="Delete rule"
                              aria-label={`Delete rule ${idx + 1}`}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {diag.warning && (
                        <tr>
                          <td colSpan={6} className="pr-2 pb-1.5 pl-12">
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] ${
                                diag.isError
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              {diag.warning}
                            </span>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
