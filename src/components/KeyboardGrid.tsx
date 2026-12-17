import React from 'react';
import { ALL_ROWS } from '../core/keys';
import type { KeyLayer, LayoutDocument } from '../core/schema';
import { Keycap } from './Keycap';

interface KeyboardGridProps {
  doc: LayoutDocument;
  activeLayer: KeyLayer;
  selectedKey: string | null;
  pressedKeys: Set<string>;
  onKeyClick: (code: string) => void;
}

export const KeyboardGrid: React.FC<KeyboardGridProps> = ({
  doc,
  activeLayer,
  selectedKey,
  pressedKeys,
  onKeyClick,
}) => {
  const isAltGrActive = activeLayer === 'altgr' || activeLayer === 'shift_altgr';
  const isShiftActive =
    activeLayer === 'shift' || activeLayer === 'shift_altgr' || activeLayer === 'link_shift';

  return (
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
                onSelect={onKeyClick}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};
