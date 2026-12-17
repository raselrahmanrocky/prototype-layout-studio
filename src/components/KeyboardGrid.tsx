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
}

const LAYER_MODE_META: Record<
  KeyLayer,
  { label: string; badgeClass: string }
> = {
  normal: {
    label: 'Normal Mode',
    badgeClass:
      'border-[#93c5fd] bg-[#eef6ff] text-[#1d4ed8] dark:border-sky-700/70 dark:bg-sky-950/60 dark:text-sky-300',
  },
  shift: {
    label: 'Shift Mode',
    badgeClass:
      'border-[#818cf8] bg-[#eef2ff] text-[#3730a3] dark:border-indigo-700/70 dark:bg-indigo-950/60 dark:text-indigo-300',
  },
  altgr: {
    label: 'AltGr Mode',
    badgeClass:
      'border-[#22d3ee] bg-[#ecfeff] text-[#0e7490] dark:border-cyan-700/70 dark:bg-cyan-950/60 dark:text-cyan-300',
  },
  shift_altgr: {
    label: 'Shift + AltGr Mode',
    badgeClass:
      'border-[#a78bfa] bg-[#f5f3ff] text-[#5b21b6] dark:border-violet-700/70 dark:bg-violet-950/60 dark:text-violet-300',
  },
  link_normal: {
    label: 'Link + Normal Mode',
    badgeClass:
      'border-[#fbbf24] bg-[#fffbeb] text-[#b45309] dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-300',
  },
  link_shift: {
    label: 'Link + Shift Mode',
    badgeClass:
      'border-[#fb923c] bg-[#fff7ed] text-[#c2410c] dark:border-orange-700/70 dark:bg-orange-950/60 dark:text-orange-300',
  },
};

export const KeyboardGrid: React.FC<KeyboardGridProps> = ({
  doc,
  activeLayer,
  selectedKey,
  pressedKeys,
  preventFocusSteal = false,
  onKeyClick,
}) => {
  const isAltGrActive = activeLayer === 'altgr' || activeLayer === 'shift_altgr';
  const isShiftActive =
    activeLayer === 'shift' || activeLayer === 'shift_altgr' || activeLayer === 'link_shift';
  const modeMeta = LAYER_MODE_META[activeLayer];

  return (
    <div className="w-full rounded-xl border border-slate-200 bg-white p-2.5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
      <div className="mb-2 flex items-center justify-end">
        <span
          className={`inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-semibold tracking-tight select-none transition-colors ${modeMeta.badgeClass}`}
        >
          {modeMeta.label}
        </span>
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
