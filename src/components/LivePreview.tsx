import React, { useLayoutEffect, useRef, useState } from 'react';
import { Copy, RotateCcw, Check, ChevronDown, ChevronUp } from 'lucide-react';
import type { LayoutDocument } from '../core/schema';

interface LivePreviewProps {
  doc?: LayoutDocument;
  text: string;
  cursorTarget: { pos: number; version: number } | null;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  lastCodepoint?: string;
  linkArmed?: boolean;
  phoneticMode?: boolean;
  rawBuffer?: string;
  isFocused: boolean;
  onFocusChange: (focused: boolean) => void;
  onSimulatorKey: (
    keyCode: string,
    shift: boolean,
    altgr: boolean,
    selStart: number,
    selEnd: number
  ) => void;
  onPhoneticKey?: (text: string) => void;
  onDirectTextChange: (newText: string, selStart: number) => void;
  onClear: () => void;
}

const NATIVE_PASSTHROUGH_KEYS = new Set([
  'Tab',
  'Escape',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Shift',
  'Control',
  'Alt',
  'AltGraph',
  'Meta',
  'CapsLock',
]);

export const LivePreview: React.FC<LivePreviewProps> = ({
  text,
  cursorTarget,
  textareaRef: externalRef,
  lastCodepoint = '',
  phoneticMode = false,
  rawBuffer = '',
  isFocused,
  onFocusChange,
  onSimulatorKey,
  onPhoneticKey,
  onDirectTextChange,
  onClear,
}) => {
  const [copied, setCopied] = useState(false);
  const [isOpen, setIsOpen] = useState(true);
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const phoneticSurfaceRef = useRef<HTMLDivElement>(null);
  const textareaRef = externalRef ?? internalRef;

  useLayoutEffect(() => {
    if (phoneticMode) return;
    const el = textareaRef.current;
    if (!el || !cursorTarget) return;
    if (document.activeElement === el) {
      const clamped = Math.max(0, Math.min(cursorTarget.pos, el.value.length));
      el.setSelectionRange(clamped, clamped);
    }
  }, [cursorTarget, phoneticMode, text, textareaRef]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const altgr = e.getModifierState('AltGraph') || (e.altKey && e.ctrlKey);
    // Allow Ctrl+A, Ctrl+C, Ctrl+V, Ctrl+X, Ctrl+Z, Ctrl+Arrows etc. natively
    if ((e.ctrlKey || e.metaKey) && !altgr) return;
    if (NATIVE_PASSTHROUGH_KEYS.has(e.key)) return;

    const el = e.currentTarget;
    const selStart = el.selectionStart ?? text.length;
    const selEnd = el.selectionEnd ?? text.length;

    if (e.key === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      onSimulatorKey('Backspace', e.shiftKey, altgr, selStart, selEnd);
      return;
    }
    if (e.key === 'Delete') {
      e.preventDefault();
      e.stopPropagation();
      onSimulatorKey('Delete', e.shiftKey, altgr, selStart, selEnd);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      onSimulatorKey('Enter', e.shiftKey, altgr, selStart, selEnd);
      return;
    }

    if (e.key.length > 1 && e.key !== 'Dead') {
      return;
    }

    if (e.code) {
      e.preventDefault();
      e.stopPropagation();
      onSimulatorKey(e.code, e.shiftKey, altgr, selStart, selEnd);
    }
  };

  const handlePhoneticKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey) return;
    if (NATIVE_PASSTHROUGH_KEYS.has(e.key)) return;
    if (!onPhoneticKey) return;

    if (e.key === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      onPhoneticKey('Backspace');
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      onPhoneticKey('Enter');
      return;
    }
    if (e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      onPhoneticKey(' ');
      return;
    }
    if (e.key.length === 1) {
      e.preventDefault();
      e.stopPropagation();
      onPhoneticKey(e.key);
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
    <section className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-[#141416]">
      <div className={`flex items-center justify-between gap-2 ${isOpen ? 'mb-2.5' : ''}`}>
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-neutral-100">
            Live Preview
          </h2>
          <button
            type="button"
            onClick={() => setIsOpen((prev) => !prev)}
            aria-expanded={isOpen}
            aria-label={isOpen ? 'Hide Live Preview' : 'Show Live Preview'}
            title={isOpen ? 'Hide Live Preview' : 'Show Live Preview'}
            className="inline-flex h-6 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            {isOpen ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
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
            onClick={() => {
              onClear();
              if (isOpen) {
                if (phoneticMode) {
                  phoneticSurfaceRef.current?.focus();
                } else {
                  textareaRef.current?.focus();
                }
              }
            }}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>
      </div>

      {isOpen && !phoneticMode && (
        <textarea
          ref={textareaRef}
          rows={4}
          value={text}
          spellCheck={false}
          aria-label="Live Preview Typing Area"
          placeholder="Click here and type with your physical keyboard (or click virtual keys) to test Bengali rules and sequences in real time..."
          onFocus={() => onFocusChange(true)}
          onBlur={() => onFocusChange(false)}
          onKeyDown={handleKeyDown}
          onChange={(e) =>
            onDirectTextChange(e.target.value, e.target.selectionStart ?? e.target.value.length)
          }
          className={`font-bengali block min-h-[108px] w-full resize-y rounded-lg border px-3 py-2 text-lg leading-relaxed text-slate-900 placeholder:font-sans placeholder:text-xs placeholder:text-slate-500 outline-none transition-colors dark:text-neutral-100 dark:placeholder:text-neutral-400 ${
            isFocused
              ? 'border-sky-600 bg-white ring-2 ring-sky-600/20 dark:border-sky-400 dark:bg-neutral-950 dark:ring-sky-400/20'
              : 'border-slate-300 bg-slate-50 dark:border-neutral-700 dark:bg-neutral-950'
          }`}
        />
      )}

      {isOpen && phoneticMode && (
        <div className="space-y-1.5">
          <div
            ref={phoneticSurfaceRef}
            role="textbox"
            tabIndex={0}
            aria-label="Phonetic Live Preview Typing Surface"
            onFocus={() => onFocusChange(true)}
            onBlur={() => onFocusChange(false)}
            onKeyDown={handlePhoneticKeyDown}
            onClick={() => phoneticSurfaceRef.current?.focus()}
            className={`font-bengali min-h-[108px] w-full cursor-text whitespace-pre-wrap break-words rounded-lg border px-3 py-2 text-lg leading-relaxed outline-none transition-colors ${
              isFocused
                ? 'border-sky-600 bg-white ring-2 ring-sky-600/20 dark:border-sky-400 dark:bg-neutral-950 dark:ring-sky-400/20'
                : 'border-slate-300 bg-slate-50 dark:border-neutral-700 dark:bg-neutral-950'
            } ${
              text
                ? 'text-slate-900 dark:text-neutral-100'
                : 'font-sans text-xs text-slate-500 dark:text-neutral-400'
            }`}
          >
            {text ||
              'Click here and type Latin keys (e.g. amar, pri, a.b, ~test) to test phonetic rules in real time...'}
          </div>
          <div className="font-mono-tabular flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-neutral-400">
            <span>Buffer: {rawBuffer || '—'}</span>
            {lastCodepoint && <span>{lastCodepoint}</span>}
          </div>
        </div>
      )}
    </section>
  );
};

