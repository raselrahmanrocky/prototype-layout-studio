import React from 'react';
import { ALL_ROWS } from '../core/keys';
import type { KeyLayer, LayoutDocument } from '../core/schema';
import { Keycap } from './Keycap';

interface KeyboardGridProps {
  doc: LayoutDocument;
  activeLayer: KeyLayer;
  selectedKey: string | null;
  pressedKeys: Set<string>;
  preventFocusSteal?: boolean;
  phoneticMode?: boolean;
  onKeyClick: (code: string) => void;
  onCycleLayer?: () => void;
}

const LAYER_MODE_META: Record<
  KeyLayer,
  {
    label: string;
    activePositionLabel: string;
    activeTextClass: string;
    secondaryHint: string;
    badgeClass: string;
  }
> = {
  normal: {
    label: 'Normal Mode',
    activePositionLabel: 'Bottom-right: Normal',
    activeTextClass: 'text-[#047857] dark:text-[#34D399]',
    secondaryHint: 'Top-right: Shift',
    badgeClass:
      'border-[#6ee7b7] bg-[#ecfdf5] text-[#047857] dark:border-emerald-700/70 dark:bg-emerald-950/60 dark:text-[#34D399]',
  },
  shift: {
    label: 'Shift Mode',
    activePositionLabel: 'Top-right: Shift',
    activeTextClass: 'text-[#1D4ED8] dark:text-[#60A5FA]',
    secondaryHint: 'Bottom-right: Normal',
    badgeClass:
      'border-[#93c5fd] bg-[#eff6ff] text-[#1D4ED8] dark:border-blue-700/70 dark:bg-blue-950/60 dark:text-[#60A5FA]',
  },
  altgr: {
    label: 'AltGr / Link Mode',
    activePositionLabel: 'Bottom-right: AltGr / Link',
    activeTextClass: 'text-[#C2410C] dark:text-[#FBBF24]',
    secondaryHint: 'Top-right: Shift+AltGr',
    badgeClass:
      'border-[#fdba74] bg-[#fff7ed] text-[#C2410C] dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-[#FBBF24]',
  },
  shift_altgr: {
    label: 'Shift + AltGr / Link Mode',
    activePositionLabel: 'Top-right: Shift+AltGr / Link',
    activeTextClass: 'text-[#7E22CE] dark:text-[#C084FC]',
    secondaryHint: 'Bottom-right: AltGr',
    badgeClass:
      'border-[#d8b4fe] bg-[#faf5ff] text-[#7E22CE] dark:border-purple-700/70 dark:bg-purple-950/60 dark:text-[#C084FC]',
  },
};

export const KeyboardGrid: React.FC<KeyboardGridProps> = ({
  doc,
  activeLayer,
  selectedKey,
  pressedKeys,
  preventFocusSteal = false,
  phoneticMode = false,
  onKeyClick,
  onCycleLayer,
}) => {
  const isAltGrActive = !phoneticMode && (activeLayer === 'altgr' || activeLayer === 'shift_altgr');
  const isShiftActive = !phoneticMode && (activeLayer === 'shift' || activeLayer === 'shift_altgr');
  const modeMeta = LAYER_MODE_META[activeLayer];

  let mappedCount = 0;
  if (!phoneticMode) {
    for (const row of ALL_ROWS) {
      for (const keyDef of row) {
        if (!keyDef.isModifier && (doc.keymap[keyDef.code]?.[activeLayer] ?? '').length > 0) {
          mappedCount++;
        }
      }
    }
  }

  return (
    <div className="w-full rounded-xl border border-slate-200 bg-white p-2.5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-0.5">
        {phoneticMode ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-neutral-400">
            <span className="font-medium text-slate-700 dark:text-neutral-300">Raw keyboard</span>
            <span aria-hidden="true">·</span>
            <span>Phonetic mode translates typed Latin words using ordered rules</span>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-neutral-400">
              <span className="tabular-nums font-medium text-slate-700 dark:text-neutral-300">
                {mappedCount} mapped keys
              </span>
              <span aria-hidden="true">·</span>
              <span className={`font-semibold ${modeMeta.activeTextClass}`}>
                {modeMeta.activePositionLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span>{modeMeta.secondaryHint}</span>
            </div>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onCycleLayer}
              title="Click to cycle keyboard mode (Normal / Shift / AltGr / Shift+AltGr)"
              className={`inline-flex cursor-pointer items-center rounded-full border px-3 py-0.5 text-xs font-semibold tracking-tight whitespace-nowrap shrink-0 select-none transition-colors duration-150 hover:brightness-95 dark:hover:brightness-110 ${modeMeta.badgeClass}`}
            >
              {modeMeta.label}
            </button>
          </>
        )}
      </div>

      <div className="w-full overflow-x-auto rounded-[6px] border border-[#dcdcdc] bg-[#eeeeee] p-1.5 dark:border-neutral-800 dark:bg-neutral-950">
        <div className="flex min-w-[580px] flex-col gap-[3px]">
          {ALL_ROWS.map((row, rowIdx) => (
            <div key={rowIdx} className="flex w-full gap-[3px]">
              {row.map((keyDef) => (
                <Keycap
                  key={keyDef.code}
                  keyDef={keyDef}
                  mapping={phoneticMode ? undefined : doc.keymap[keyDef.code]}
                  activeLayer={phoneticMode ? 'normal' : activeLayer}
                  isSelected={!phoneticMode && selectedKey === keyDef.code}
                  isPressed={pressedKeys.has(keyDef.code)}
                  isLinkKey={!phoneticMode && doc.behaviors.link_key === keyDef.code}
                  isAltGrActive={isAltGrActive}
                  isShiftActive={isShiftActive}
                  preventFocusSteal={preventFocusSteal}
                  onSelect={onKeyClick}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

