import React from 'react';
import type { PhysicalKey } from '../core/keys';
import type { KeyLayer, KeyMapping } from '../core/schema';

interface KeycapProps {
  keyDef: PhysicalKey;
  mapping?: KeyMapping;
  activeLayer: KeyLayer;
  isSelected: boolean;
  isPressed: boolean;
  isLinkKey: boolean;
  isAltGrActive: boolean;
  isShiftActive: boolean;
  preventFocusSteal?: boolean;
  onSelect: (code: string) => void;
}

const COMBINING_BENGALI_RE = /^[\u0981-\u0983\u09BC\u09BE-\u09CC\u09CD\u09D7]$/;

function formatKeycapGlyph(val: string): { text: string; isSpecial: boolean } {
  if (val === '\u200D') return { text: 'J', isSpecial: true };
  if (val === '\u200C') return { text: 'NJ', isSpecial: true };
  if (COMBINING_BENGALI_RE.test(val)) {
    return { text: `\u25CC${val}`, isSpecial: false };
  }
  return { text: val, isSpecial: false };
}

const LEFT_ALIGNED_MODS = new Set(['Tab', 'CapsLock', 'ShiftLeft', 'ControlLeft']);
const RIGHT_ALIGNED_MODS = new Set(['Backspace', 'Enter', 'ShiftRight', 'ControlRight']);

const LAYER_CHAR_HIGHLIGHTS: Record<
  KeyLayer,
  {
    primaryGlyph: string;
    modActiveText: string;
    modDot: string;
  }
> = {
  normal: {
    primaryGlyph: 'text-[#1d4ed8] font-semibold dark:text-sky-400',
    modActiveText: 'text-[#1d4ed8] font-semibold dark:text-sky-400',
    modDot: 'bg-[#2563eb] dark:bg-sky-400',
  },
  shift: {
    primaryGlyph: 'text-[#4338ca] font-semibold dark:text-indigo-400',
    modActiveText: 'text-[#4338ca] font-semibold dark:text-indigo-400',
    modDot: 'bg-[#4f46e5] dark:bg-indigo-400',
  },
  altgr: {
    primaryGlyph: 'text-[#0e7490] font-semibold dark:text-cyan-400',
    modActiveText: 'text-[#0e7490] font-semibold dark:text-cyan-400',
    modDot: 'bg-[#0891b2] dark:bg-cyan-400',
  },
  shift_altgr: {
    primaryGlyph: 'text-[#6d28d9] font-semibold dark:text-violet-400',
    modActiveText: 'text-[#6d28d9] font-semibold dark:text-violet-400',
    modDot: 'bg-[#7c3aed] dark:bg-violet-400',
  },
};

export const Keycap: React.FC<KeycapProps> = ({
  keyDef,
  mapping,
  activeLayer,
  isSelected,
  isPressed,
  isAltGrActive,
  isShiftActive,
  preventFocusSteal = false,
  onSelect,
}) => {
  const primaryRaw = mapping ? mapping[activeLayer] ?? '' : '';
  const topRightRaw =
    activeLayer === 'altgr'
      ? mapping?.shift_altgr ?? ''
      : activeLayer === 'shift_altgr'
        ? mapping?.altgr ?? ''
        : activeLayer === 'shift'
          ? mapping?.normal ?? ''
          : mapping?.shift ?? '';

  const primary = formatKeycapGlyph(primaryRaw);
  const topRight = formatKeycapGlyph(topRightRaw);
  const hasDualUsLabels = keyDef.labelShift !== keyDef.labelNormal;
  const isShiftMode = activeLayer === 'shift' || activeLayer === 'shift_altgr';
  const charHighlight = LAYER_CHAR_HIGHLIGHTS[activeLayer];

  const flexStyle = { flex: `${keyDef.widthUnits} 1 0%` };

  // Identical uniform font size across every keycap & glyph
  const uniformFont = 'text-[12px] sm:text-[14px] leading-none font-normal';

  if (keyDef.isModifier) {
    const isAltGrKey = keyDef.code === 'AltRight';
    const isShiftKey = keyDef.code === 'ShiftLeft' || keyDef.code === 'ShiftRight';
    const isInteractiveMod = isAltGrKey || isShiftKey;
    const isModToggled = (isAltGrKey && isAltGrActive) || (isShiftKey && isShiftActive);

    const alignClass = LEFT_ALIGNED_MODS.has(keyDef.code)
      ? 'justify-start pl-2.5'
      : RIGHT_ALIGNED_MODS.has(keyDef.code)
        ? 'justify-end pr-2.5'
        : 'justify-center';

    if (!isInteractiveMod) {
      return (
        <div
          style={flexStyle}
          className={`relative flex h-11 sm:h-12 md:h-[54px] min-w-0 items-center rounded-[5px] border shadow-[0_1px_1px_rgba(0,0,0,0.05)] transition-colors duration-150 select-none cursor-default ${alignClass} ${uniformFont} ${
            isPressed
              ? 'border-sky-600 bg-sky-100 text-sky-900 dark:border-sky-400 dark:bg-sky-900/50 dark:text-sky-100'
              : 'border-[#cfcfcf] bg-[#e7e7e7] text-[#1a1a1a] dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200'
          }`}
        >
          <span className="font-bengali truncate">{keyDef.labelNormal}</span>
        </div>
      );
    }

    return (
      <button
        type="button"
        style={flexStyle}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onSelect(keyDef.code)}
        className={`relative flex h-11 sm:h-12 md:h-[54px] min-w-0 cursor-pointer items-center rounded-[5px] border shadow-[0_1px_1px_rgba(0,0,0,0.05)] transition-colors duration-150 select-none focus-visible:outline-2 focus-visible:outline-indigo-600 ${alignClass} ${uniformFont} ${
          isPressed
            ? 'border-sky-600 bg-sky-100 text-sky-900 dark:border-sky-400 dark:bg-sky-900/50 dark:text-sky-100'
            : 'border-[#cfcfcf] bg-white text-slate-600 hover:bg-[#d8fad8] dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:bg-emerald-950/70'
        }`}
        title={isShiftKey ? 'Toggle Shift Layer' : 'Toggle AltGr Layer (Alt+G)'}
      >
        <span className={`font-bengali truncate ${isModToggled ? charHighlight.modActiveText : ''}`}>
          {keyDef.labelNormal}
        </span>
        <span
          aria-hidden="true"
          className={`absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full transition-colors duration-150 ${
            isModToggled ? charHighlight.modDot : 'bg-slate-300 dark:bg-neutral-600'
          }`}
        />
      </button>
    );
  }

  return (
    <button
      type="button"
      style={flexStyle}
      onMouseDown={(e) => {
        if (preventFocusSteal) e.preventDefault();
      }}
      onClick={() => onSelect(keyDef.code)}
      className={`relative flex h-11 sm:h-12 md:h-[54px] min-w-0 flex-col justify-between rounded-[5px] border px-1.5 py-1.5 text-left shadow-[0_1px_1px_rgba(0,0,0,0.05)] transition-colors duration-150 select-none focus-visible:outline-2 focus-visible:outline-indigo-600 ${
        isPressed
          ? 'border-sky-600 bg-sky-100 dark:border-sky-400 dark:bg-sky-900/60'
          : isSelected
            ? 'border-[#cfcfcf] bg-[#ffffc8] hover:bg-[#ffffc8] dark:border-amber-500/70 dark:bg-amber-950/60'
            : 'border-[#cfcfcf] bg-white hover:bg-[#d8fad8] dark:border-neutral-700 dark:bg-neutral-900 dark:hover:bg-emerald-950/70'
      }`}
      title={`${keyDef.labelNormal} (${keyDef.code})`}
    >
      <div className="flex w-full items-start justify-between">
        <span
          className={`font-bengali ${uniformFont} ${
            hasDualUsLabels && !isShiftMode
              ? 'text-slate-400 dark:text-neutral-500'
              : 'text-[#1a1a1a] dark:text-neutral-100'
          }`}
        >
          {hasDualUsLabels ? keyDef.labelShift : keyDef.labelNormal}
        </span>
        {topRight.text && (
          <span
            className={`font-bengali ${uniformFont} text-slate-400 dark:text-neutral-500 ${
              topRight.isSpecial ? 'underline decoration-dotted underline-offset-2' : ''
            }`}
          >
            {topRight.text}
          </span>
        )}
      </div>

      <div className="flex w-full items-end justify-between">
        <span
          className={`font-bengali ${uniformFont} ${
            isShiftMode
              ? 'text-slate-400 dark:text-neutral-500'
              : 'text-[#1a1a1a] dark:text-neutral-200'
          }`}
        >
          {hasDualUsLabels ? keyDef.labelNormal : ''}
        </span>
        <span
          className={`font-bengali ${uniformFont} ${
            primary.isSpecial
              ? `${charHighlight.primaryGlyph} underline decoration-dotted underline-offset-2`
              : charHighlight.primaryGlyph
          }`}
        >
          {primary.text}
        </span>
      </div>
    </button>
  );
};
