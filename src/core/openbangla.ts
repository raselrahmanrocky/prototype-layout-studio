import { emptyKeyMapping, createBlankLayout, type KeyMapping, type LayoutDocument } from './schema';

const OBK_KEY_PAIRS: [string, string][] = [
  ['Backquote', 'grave'],
  ['Digit1', '1'],
  ['Digit2', '2'],
  ['Digit3', '3'],
  ['Digit4', '4'],
  ['Digit5', '5'],
  ['Digit6', '6'],
  ['Digit7', '7'],
  ['Digit8', '8'],
  ['Digit9', '9'],
  ['Digit0', '0'],
  ['Minus', 'minus'],
  ['Equal', 'equals'],
  ['KeyQ', 'q'],
  ['KeyW', 'w'],
  ['KeyE', 'e'],
  ['KeyR', 'r'],
  ['KeyT', 't'],
  ['KeyY', 'y'],
  ['KeyU', 'u'],
  ['KeyI', 'i'],
  ['KeyO', 'o'],
  ['KeyP', 'p'],
  ['BracketLeft', 'bracketleft'],
  ['BracketRight', 'bracketright'],
  ['Backslash', 'backslash'],
  ['KeyA', 'a'],
  ['KeyS', 's'],
  ['KeyD', 'd'],
  ['KeyF', 'f'],
  ['KeyG', 'g'],
  ['KeyH', 'h'],
  ['KeyJ', 'j'],
  ['KeyK', 'k'],
  ['KeyL', 'l'],
  ['Semicolon', 'semicolon'],
  ['Quote', 'apostrophe'],
  ['KeyZ', 'z'],
  ['KeyX', 'x'],
  ['KeyC', 'c'],
  ['KeyV', 'v'],
  ['KeyB', 'b'],
  ['KeyN', 'n'],
  ['KeyM', 'm'],
  ['Comma', 'comma'],
  ['Period', 'period'],
  ['Slash', 'slash'],
];

export interface OpenBanglaJson {
  info: {
    type: string;
    version: string;
    layout: {
      name: string;
      version: string;
      developer: {
        name: string;
        comment: string;
      };
    };
  };
  layout: Record<string, string>;
}

export function toOpenBanglaJson(doc: LayoutDocument): OpenBanglaJson {
  const layout: Record<string, string> = {};
  for (const [code, obkName] of OBK_KEY_PAIRS) {
    const m = doc.keymap[code];
    if (!m) continue;
    if (m.normal) layout[`Key_${obkName}_Normal`] = m.normal;
    if (m.shift) layout[`Key_${obkName}_Shift`] = m.shift;
    if (m.altgr) layout[`Key_${obkName}_AltGr`] = m.altgr;
    if (m.shift_altgr) layout[`Key_${obkName}_ShiftAltGr`] = m.shift_altgr;
  }

  return {
    info: {
      type: 'fixed',
      version: '2',
      layout: {
        name: doc.meta.name,
        version: doc.meta.version || '1.0.0',
        developer: {
          name: doc.meta.developer,
          comment: doc.meta.comment,
        },
      },
    },
    layout,
  };
}

export function fromOpenBanglaJson(raw: OpenBanglaJson): LayoutDocument {
  const doc = createBlankLayout();
  const layoutInfo = raw.info?.layout;
  doc.meta = {
    id: (layoutInfo?.name || 'openbangla-layout').toLowerCase().replace(/\s+/g, '-'),
    name: layoutInfo?.name ?? '',
    version: layoutInfo?.version || '1.0.0',
    developer: layoutInfo?.developer?.name ?? '',
    comment: layoutInfo?.developer?.comment ?? '',
  };

  const map = raw.layout ?? {};
  for (const [code, obkName] of OBK_KEY_PAIRS) {
    const normal = map[`Key_${obkName}_Normal`] ?? '';
    const shift = map[`Key_${obkName}_Shift`] ?? '';
    const altgr = map[`Key_${obkName}_AltGr`] ?? '';
    const shift_altgr = map[`Key_${obkName}_ShiftAltGr`] ?? '';
    if (normal || shift || altgr || shift_altgr) {
      const entry: KeyMapping = {
        ...emptyKeyMapping(),
        normal,
        shift,
        altgr,
        shift_altgr,
      };
      doc.keymap[code] = entry;
    }
  }

  return doc;
}
