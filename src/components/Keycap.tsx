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
    activeGlyph: string;
    modActiveText: string;
    modDot: string;
  }
> = {
  normal: {
    activeGlyph: 'text-[#047857] font-semibold dark:text-[#34D399]',
    modActiveText: 'text-[#047857] font-semibold dark:text-[#34D399]',
    modDot: 'bg-[#047857] dark:bg-[#34D399]',
  },
  shift: {
    activeGlyph: 'text-[#1D4ED8] font-semibold dark:text-[#60A5FA]',
    modActiveText: 'text-[#1D4ED8] font-semibold dark:text-[#60A5FA]',
    modDot: 'bg-[#1D4ED8] dark:bg-[#60A5FA]',
  },
  altgr: {
    activeGlyph: 'text-[#C2410C] font-semibold dark:text-[#FBBF24]',
    modActiveText: 'text-[#C2410C] font-semibold dark:text-[#FBBF24]',
    modDot: 'bg-[#C2410C] dark:bg-[#FBBF24]',
  },
  shift_altgr: {
    activeGlyph: 'text-[#7E22CE] font-semibold dark:text-[#C084FC]',
    modActiveText: 'text-[#7E22CE] font-semibold dark:text-[#C084FC]',
    modDot: 'bg-[#7E22CE] dark:bg-[#C084FC]',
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
  const isAltGrMode = activeLayer === 'altgr' || activeLayer === 'shift_altgr';
  const isShiftMode = activeLayer === 'shift' || activeLayer === 'shift_altgr';

  // Fixed positional rules:
  // Bottom-right always holds Normal (or AltGr / Link+Normal in AltGr bank)
  // Top-right always holds Shift (or Shift+AltGr / Link+Shift in AltGr bank)
  const bottomRightRaw = isAltGrMode ? mapping?.altgr ?? '' : mapping?.normal ?? '';
  const topRightRaw = isAltGrMode ? mapping?.shift_altgr ?? '' : mapping?.shift ?? '';

  const bottomRight = formatKeycapGlyph(bottomRightRaw);
  const topRight = formatKeycapGlyph(topRightRaw);
  const hasDualUsLabels = keyDef.labelShift !== keyDef.labelNormal;
  const charHighlight = LAYER_CHAR_HIGHLIGHTS[activeLayer];

  const flexStyle = { flex: `${keyDef.widthUnits} 1 0%` };

  const usLabelFont = 'text-[11px] sm:text-[12px] leading-none font-normal';
  const banglaMutedFont = 'text-[13px] sm:text-[15px] leading-none font-normal text-slate-400 dark:text-neutral-500';
  const banglaActiveFont = `text-[16px] sm:text-[18px] leading-none ${charHighlight.activeGlyph}`;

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
          className={`relative flex h-12 sm:h-[54px] md:h-[58px] min-w-0 items-center rounded-[5px] border shadow-[0_1px_1px_rgba(0,0,0,0.05)] transition-colors duration-150 select-none cursor-default ${alignClass} text-[12px] sm:text-[13px] leading-none font-normal ${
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
        className={`relative flex h-12 sm:h-[54px] md:h-[58px] min-w-0 cursor-pointer items-center rounded-[5px] border shadow-[0_1px_1px_rgba(0,0,0,0.05)] transition-colors duration-150 select-none focus-visible:outline-2 focus-visible:outline-indigo-600 ${alignClass} text-[12px] sm:text-[13px] leading-none font-normal ${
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
      className={`relative flex h-12 sm:h-[54px] md:h-[58px] min-w-0 flex-col justify-between rounded-[5px] border px-1.5 py-1 text-left shadow-[0_1px_1px_rgba(0,0,0,0.05)] transition-colors duration-150 select-none focus-visible:outline-2 focus-visible:outline-indigo-600 ${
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
          className={`font-bengali ${usLabelFont} ${
            hasDualUsLabels && !isShiftMode
              ? 'text-slate-400 dark:text-neutral-500'
              : 'text-[#1a1a1a] dark:text-neutral-100'
          }`}
        >
          {hasDualUsLabels ? keyDef.labelShift : keyDef.labelNormal}
        </span>
        {topRight.text && (
          <span
            className={`font-bengali ${
              isShiftMode ? banglaActiveFont : banglaMutedFont
            } ${topRight.isSpecial ? 'underline decoration-dotted underline-offset-2' : ''}`}
          >
            {topRight.text}
          </span>
        )}
      </div>

      <div className="flex w-full items-end justify-between">
        <span
          className={`font-bengali ${usLabelFont} ${
            isShiftMode
              ? 'text-slate-400 dark:text-neutral-500'
              : 'text-[#1a1a1a] dark:text-neutral-200'
          }`}
        >
          {hasDualUsLabels ? keyDef.labelNormal : ''}
        </span>
        {bottomRight.text && (
          <span
            className={`font-bengali ${
              !isShiftMode ? banglaActiveFont : banglaMutedFont
            } ${bottomRight.isSpecial ? 'underline decoration-dotted underline-offset-2' : ''}`}
          >
            {bottomRight.text}
          </span>
        )}
      </div>
    </button>
  );
};
