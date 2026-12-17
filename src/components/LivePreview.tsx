import React, { useRef, useState } from 'react';
import { Copy, RotateCcw, Check } from 'lucide-react';
import type { LayoutDocument } from '../core/schema';

interface LivePreviewProps {
  doc: LayoutDocument;
  text: string;
  lastCodepoint: string;
  linkArmed: boolean;
  isFocused: boolean;
  onFocusChange: (focused: boolean) => void;
  onSimulatorKey: (keyCode: string, shift: boolean, altgr: boolean) => void;
  onClear: () => void;
}

export const LivePreview: React.FC<LivePreviewProps> = ({
  doc,
  text,
  lastCodepoint,
  linkArmed,
  isFocused,
  onFocusChange,
  onSimulatorKey,
  onClear,
}) => {
  const [copied, setCopied] = useState(false);
  const areaRef = useRef<HTMLDivElement>(null);

  const activeRules = [
    doc.behaviors.pre_base_vowel_reordering && 'Pre-base',
    doc.behaviors.compound_vowels && 'Compound',
    doc.behaviors.vowel_composition && 'Vowel Comp',
    doc.behaviors.reph_rule && 'Reph',
    doc.behaviors.chandrabindu_fix && 'Chandrabindu',
  ]
    .filter(Boolean)
    .join(' · ');

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) return;
    if (e.key === 'Tab' || e.key === 'Escape') return;
    if (['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'].includes(e.key)) {
      return;
    }

    e.preventDefault();
    e.stopPropagation();

    const altgr = e.getModifierState('AltGraph') || (e.altKey && e.ctrlKey);
    if (e.key === 'Backspace') {
      onSimulatorKey('Backspace', e.shiftKey, altgr);
      return;
    }
    if (e.key === 'Enter') {
      onSimulatorKey('Enter', e.shiftKey, altgr);
      return;
    }
    if (e.code) {
      onSimulatorKey(e.code, e.shiftKey, altgr);
    }
  };

  const handleCopy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard blocked in restricted frame
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-neutral-100">
            Live Preview Simulator
          </h2>
          {linkArmed && (
            <span className="font-semibold text-amber-700 dark:text-amber-400">
              · Link Armed
            </span>
          )}
          {activeRules && (
            <span className="text-slate-500 dark:text-neutral-400">· {activeRules}</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {lastCodepoint && (
            <span className="font-mono-tabular text-xs font-medium text-sky-700 dark:text-sky-400">
              {lastCodepoint}
            </span>
          )}
          <button
            type="button"
            onClick={handleCopy}
            disabled={!text}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>
      </div>

      <div
        ref={areaRef}
        tabIndex={0}
        role="textbox"
        aria-label="Live Preview Typing Area"
        onFocus={() => onFocusChange(true)}
        onBlur={() => onFocusChange(false)}
        onKeyDown={handleKeyDown}
        onClick={() => areaRef.current?.focus()}
        className={`font-bengali min-h-[84px] w-full cursor-text rounded-lg border px-3 py-2.5 text-base whitespace-pre-wrap outline-none transition-colors ${
          isFocused
            ? 'border-sky-600 bg-white ring-2 ring-sky-600/20 dark:border-sky-400 dark:bg-neutral-950 dark:ring-sky-400/20'
            : 'border-slate-300 bg-slate-50 dark:border-neutral-700 dark:bg-neutral-950'
        }`}
      >
        {text ? (
          <span className="text-slate-900 dark:text-neutral-100">{text}</span>
        ) : (
          <span className="text-xs text-slate-500 dark:text-neutral-400">
            Click here and type with your physical keyboard (or click virtual keys) to test Bengali rules and sequences in real time...
          </span>
        )}
      </div>
    </section>
  );
};
