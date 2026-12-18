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
    activeTextClass: 'text-[#1d4ed8] dark:text-sky-400',
    secondaryHint: 'Top-right: Shift',
    badgeClass:
      'border-[#93c5fd] bg-[#eef6ff] text-[#1d4ed8] dark:border-sky-700/70 dark:bg-sky-950/60 dark:text-sky-300',
  },
  shift: {
    label: 'Shift Mode',
    activePositionLabel: 'Bottom-right: Shift',
    activeTextClass: 'text-[#4338ca] dark:text-indigo-400',
    secondaryHint: 'Top-right: Normal',
    badgeClass:
      'border-[#818cf8] bg-[#eef2ff] text-[#3730a3] dark:border-indigo-700/70 dark:bg-indigo-950/60 dark:text-indigo-300',
  },
  altgr: {
    label: 'AltGr / Link Mode',
    activePositionLabel: 'Bottom-right: AltGr / Link',
    activeTextClass: 'text-[#0e7490] dark:text-cyan-400',
    secondaryHint: 'Top-right: Shift+AltGr',
    badgeClass:
      'border-[#22d3ee] bg-[#ecfeff] text-[#0e7490] dark:border-cyan-700/70 dark:bg-cyan-950/60 dark:text-cyan-300',
  },
  shift_altgr: {
    label: 'Shift + AltGr / Link Mode',
    activePositionLabel: 'Bottom-right: Shift+AltGr / Link',
    activeTextClass: 'text-[#6d28d9] dark:text-violet-400',
    secondaryHint: 'Top-right: AltGr',
    badgeClass:
      'border-[#a78bfa] bg-[#f5f3ff] text-[#5b21b6] dark:border-violet-700/70 dark:bg-violet-950/60 dark:text-violet-300',
  },
};

export const KeyboardGrid: React.FC<KeyboardGridProps> = ({
  doc,
  activeLayer,
  selectedKey,
  pressedKeys,
  preventFocusSteal = false,
  onKeyClick,
  onCycleLayer,
}) => {
  const isAltGrActive = activeLayer === 'altgr' || activeLayer === 'shift_altgr';
  const isShiftActive = activeLayer === 'shift' || activeLayer === 'shift_altgr';
  const modeMeta = LAYER_MODE_META[activeLayer];

  let mappedCount = 0;
  for (const row of ALL_ROWS) {
    for (const keyDef of row) {
      if (!keyDef.isModifier && (doc.keymap[keyDef.code]?.[activeLayer] ?? '').length > 0) {
        mappedCount++;
      }
    }
  }

  return (
    <div className="w-full rounded-xl border border-slate-200 bg-white p-2.5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-0.5">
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
      </div>

      <div className="w-full overflow-x-auto rounded-[6px] border border-[#dcdcdc] bg-[#eeeeee] p-1.5 dark:border-neutral-800 dark:bg-neutral-950">
        <div className="flex min-w-[580px] flex-col gap-[3px]">
          {ALL_ROWS.map((row, rowIdx) => (
            <div key={rowIdx} className="flex w-full gap-[3px]">
              {row.map((keyDef) => (
                <Keycap
                  key={keyDef.code}
                  keyDef={keyDef}
                  mapping={doc.keymap[keyDef.code]}
                  activeLayer={activeLayer}
                  isSelected={selectedKey === keyDef.code}
                  isPressed={pressedKeys.has(keyDef.code)}
                  isLinkKey={doc.behaviors.link_key === keyDef.code}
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
