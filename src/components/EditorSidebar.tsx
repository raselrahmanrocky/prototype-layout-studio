import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { findPhysicalKey } from '../core/keys';
import { KEY_LAYERS, type KeyLayer, type LayoutDocument } from '../core/schema';

interface EditorSidebarProps {
  doc: LayoutDocument;
  selectedKey: string | null;
  activeLayer: KeyLayer;
  focusedLayer: KeyLayer;
  autoFocusRequest: number;
  readOnly?: boolean;
  onSetFocusedLayer: (layer: KeyLayer) => void;
  onUpdateKeyLayer: (keyCode: string, layer: KeyLayer, value: string) => void;
}

const BENGALI_HELPERS: { label: string; value: string; title: string; isTag?: boolean }[] = [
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
  { label: 'ZWNJ', value: '\u200C', title: 'Zero Width Non-Joiner (U+200C)', isTag: true },
  { label: 'ZWJ', value: '\u200D', title: 'Zero Width Joiner (U+200D)', isTag: true },
];

export const EditorSidebar: React.FC<EditorSidebarProps> = ({
  doc,
  selectedKey,
  activeLayer,
  focusedLayer,
  autoFocusRequest,
  readOnly = false,
  onSetFocusedLayer,
  onUpdateKeyLayer,
}) => {
  const [activeInputLayer, setActiveInputLayer] = useState<KeyLayer | null>(null);
  const [showHelpers, setShowHelpers] = useState(true);

  const inputsContainerRef = useRef<HTMLDivElement>(null);
  const helpersContainerRef = useRef<HTMLDivElement>(null);
  const inputRefs = useRef<Partial<Record<KeyLayer, HTMLInputElement | null>>>({});
  const lastHandledFocusReq = useRef(0);

  useEffect(() => {
    setActiveInputLayer(null);
  }, [selectedKey, readOnly]);

  useEffect(() => {
    if (readOnly) return;
    if (autoFocusRequest === 0 || autoFocusRequest === lastHandledFocusReq.current) return;
    lastHandledFocusReq.current = autoFocusRequest;
    if (!selectedKey) return;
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
  }, [autoFocusRequest, activeLayer, onSetFocusedLayer, readOnly, selectedKey]);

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

  return (
    <aside className="flex w-full flex-col rounded-xl border border-slate-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-[#141416]">
      {!selectedKey || !selectedKeyDef ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600 dark:border-neutral-800 dark:bg-[#0c0c0e] dark:text-neutral-400">
          {readOnly ? (
            'Click any mappable keycap on the keyboard grid to inspect its 4 mapped layers.'
          ) : (
            <>
              Click any mappable keycap on the keyboard grid to inspect and edit its 4 layers. Press{' '}
              <span className="font-mono-tabular font-semibold text-slate-900 dark:text-neutral-100">
                Esc
              </span>{' '}
              at any time to deselect.
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3.5">
          <div className="flex items-center gap-2.5 border-b border-slate-200 pb-2.5 dark:border-neutral-800">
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

          <div ref={inputsContainerRef} className="space-y-2">
            {KEY_LAYERS.map((layer, idx) => {
              const val = currentMapping ? currentMapping[layer.id] ?? '' : '';
              const isFocused = activeInputLayer === layer.id;
              return (
                <div key={layer.id} className="flex items-center gap-2">
                  <div className="w-[122px] shrink-0">
                    <label className="block text-xs font-medium text-slate-800 dark:text-neutral-200">
                      {layer.label}
                    </label>
                    {layer.hint && (
                      <span className="block text-[10px] leading-tight text-slate-500 dark:text-neutral-500">
                        {layer.hint}
                      </span>
                    )}
                  </div>
                  {readOnly ? (
                    <div
                      className={`font-bengali flex h-10 min-w-0 flex-1 items-center rounded-lg border px-3 text-lg leading-normal ${
                        val
                          ? 'border-slate-200 bg-slate-50 text-slate-900 dark:border-neutral-800 dark:bg-[#0c0c0e] dark:text-neutral-100'
                          : 'border-slate-200 bg-slate-50/70 font-sans text-xs text-slate-400 dark:border-neutral-800 dark:bg-[#0c0c0e] dark:text-neutral-500'
                      }`}
                    >
                      {val || 'Unmapped'}
                    </div>
                  ) : (
                    <>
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
                        onKeyDown={(e) => {
                          if (e.key === 'Tab') {
                            e.preventDefault();
                            const step = e.shiftKey ? -1 : 1;
                            const nextIdx = (idx + step + KEY_LAYERS.length) % KEY_LAYERS.length;
                            const nextLayer = KEY_LAYERS[nextIdx].id;
                            inputRefs.current[nextLayer]?.focus();
                          }
                        }}
                        onChange={(e) => onUpdateKeyLayer(selectedKey, layer.id, e.target.value)}
                        placeholder="Empty"
                        className={`font-bengali h-10 min-w-0 flex-1 rounded-lg border px-3 text-lg leading-normal outline-none transition-colors ${
                          isFocused
                            ? 'border-sky-600 bg-white ring-1 ring-sky-600 dark:border-[#00a6f4] dark:bg-[#0c0c0e] dark:ring-[#00a6f4]'
                            : 'border-slate-300 bg-white dark:border-neutral-800 dark:bg-[#0c0c0e]'
                        } text-slate-900 placeholder:font-sans placeholder:text-xs placeholder:text-slate-400 dark:text-neutral-100 dark:placeholder:text-neutral-500`}
                      />
                      <button
                        type="button"
                        tabIndex={-1}
                        title={`Clear ${layer.label}`}
                        aria-label={`Clear ${layer.label}`}
                        onClick={() => onUpdateKeyLayer(selectedKey, layer.id, '')}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-slate-50 text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-neutral-800 dark:bg-[#161618] dark:text-neutral-200 dark:hover:border-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {!readOnly && (
            <div
              ref={helpersContainerRef}
              className="space-y-2 border-t border-slate-200 pt-3 dark:border-neutral-800"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-neutral-400">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-800 dark:text-neutral-200">
                    Bengali Helpers
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowHelpers((prev) => !prev)}
                    aria-expanded={showHelpers}
                    aria-label={showHelpers ? 'Hide Bengali Helpers' : 'Show Bengali Helpers'}
                    title={showHelpers ? 'Hide Bengali Helpers' : 'Show Bengali Helpers'}
                    className="inline-flex h-6 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                  >
                    {showHelpers ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
                {showHelpers && (
                  <span className="truncate">
                    Target: {KEY_LAYERS.find((l) => l.id === (activeInputLayer ?? focusedLayer))?.label}
                  </span>
                )}
              </div>
              {showHelpers && (
                <div className="grid grid-cols-5 gap-1.5">
                  {BENGALI_HELPERS.map((h) => (
                    <button
                      key={h.title}
                      type="button"
                      title={h.title}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => insertHelper(h.value)}
                      className={`flex h-10 items-center justify-center rounded-md border border-slate-200 bg-slate-50 font-semibold text-slate-800 hover:border-sky-500 hover:bg-sky-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:border-sky-400 dark:hover:bg-neutral-700 ${
                        h.isTag ? 'font-sans text-[11px] tracking-tight' : 'font-bengali text-xl leading-none'
                      }`}
                    >
                      {h.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
