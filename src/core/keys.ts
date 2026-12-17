export interface PhysicalKey {
  code: string;
  labelNormal: string;
  labelShift: string;
  widthUnits: number;
  isModifier: boolean;
  row: number;
}

export const ROW_0: PhysicalKey[] = [
  { code: 'Backquote', labelNormal: '`', labelShift: '~', widthUnits: 1.0, isModifier: false, row: 0 },
  { code: 'Digit1', labelNormal: '1', labelShift: '!', widthUnits: 1.0, isModifier: false, row: 0 },
  { code: 'Digit2', labelNormal: '2', labelShift: '@', widthUnits: 1.0, isModifier: false, row: 0 },
  { code: 'Digit3', labelNormal: '3', labelShift: '#', widthUnits: 1.0, isModifier: false, row: 0 },
  { code: 'Digit4', labelNormal: '4', labelShift: '$', widthUnits: 1.0, isModifier: false, row: 0 },
  { code: 'Digit5', labelNormal: '5', labelShift: '%', widthUnits: 1.0, isModifier: false, row: 0 },
  { code: 'Digit6', labelNormal: '6', labelShift: '^', widthUnits: 1.0, isModifier: false, row: 0 },
  { code: 'Digit7', labelNormal: '7', labelShift: '&', widthUnits: 1.0, isModifier: false, row: 0 },
  { code: 'Digit8', labelNormal: '8', labelShift: '*', widthUnits: 1.0, isModifier: false, row: 0 },
  { code: 'Digit9', labelNormal: '9', labelShift: '(', widthUnits: 1.0, isModifier: false, row: 0 },
  { code: 'Digit0', labelNormal: '0', labelShift: ')', widthUnits: 1.0, isModifier: false, row: 0 },
  { code: 'Minus', labelNormal: '-', labelShift: '_', widthUnits: 1.0, isModifier: false, row: 0 },
  { code: 'Equal', labelNormal: '=', labelShift: '+', widthUnits: 1.0, isModifier: false, row: 0 },
  { code: 'Backspace', labelNormal: 'Backspace', labelShift: 'Backspace', widthUnits: 2.0, isModifier: true, row: 0 },
];

export const ROW_1: PhysicalKey[] = [
  { code: 'Tab', labelNormal: 'Tab', labelShift: 'Tab', widthUnits: 1.5, isModifier: true, row: 1 },
  { code: 'KeyQ', labelNormal: 'Q', labelShift: 'Q', widthUnits: 1.0, isModifier: false, row: 1 },
  { code: 'KeyW', labelNormal: 'W', labelShift: 'W', widthUnits: 1.0, isModifier: false, row: 1 },
  { code: 'KeyE', labelNormal: 'E', labelShift: 'E', widthUnits: 1.0, isModifier: false, row: 1 },
  { code: 'KeyR', labelNormal: 'R', labelShift: 'R', widthUnits: 1.0, isModifier: false, row: 1 },
  { code: 'KeyT', labelNormal: 'T', labelShift: 'T', widthUnits: 1.0, isModifier: false, row: 1 },
  { code: 'KeyY', labelNormal: 'Y', labelShift: 'Y', widthUnits: 1.0, isModifier: false, row: 1 },
  { code: 'KeyU', labelNormal: 'U', labelShift: 'U', widthUnits: 1.0, isModifier: false, row: 1 },
  { code: 'KeyI', labelNormal: 'I', labelShift: 'I', widthUnits: 1.0, isModifier: false, row: 1 },
  { code: 'KeyO', labelNormal: 'O', labelShift: 'O', widthUnits: 1.0, isModifier: false, row: 1 },
  { code: 'KeyP', labelNormal: 'P', labelShift: 'P', widthUnits: 1.0, isModifier: false, row: 1 },
  { code: 'BracketLeft', labelNormal: '[', labelShift: '{', widthUnits: 1.0, isModifier: false, row: 1 },
  { code: 'BracketRight', labelNormal: ']', labelShift: '}', widthUnits: 1.0, isModifier: false, row: 1 },
  { code: 'Backslash', labelNormal: '\\', labelShift: '|', widthUnits: 1.5, isModifier: false, row: 1 },
];

export const ROW_2: PhysicalKey[] = [
  { code: 'CapsLock', labelNormal: 'Caps Lock', labelShift: 'Caps Lock', widthUnits: 1.75, isModifier: true, row: 2 },
  { code: 'KeyA', labelNormal: 'A', labelShift: 'A', widthUnits: 1.0, isModifier: false, row: 2 },
  { code: 'KeyS', labelNormal: 'S', labelShift: 'S', widthUnits: 1.0, isModifier: false, row: 2 },
  { code: 'KeyD', labelNormal: 'D', labelShift: 'D', widthUnits: 1.0, isModifier: false, row: 2 },
  { code: 'KeyF', labelNormal: 'F', labelShift: 'F', widthUnits: 1.0, isModifier: false, row: 2 },
  { code: 'KeyG', labelNormal: 'G', labelShift: 'G', widthUnits: 1.0, isModifier: false, row: 2 },
  { code: 'KeyH', labelNormal: 'H', labelShift: 'H', widthUnits: 1.0, isModifier: false, row: 2 },
  { code: 'KeyJ', labelNormal: 'J', labelShift: 'J', widthUnits: 1.0, isModifier: false, row: 2 },
  { code: 'KeyK', labelNormal: 'K', labelShift: 'K', widthUnits: 1.0, isModifier: false, row: 2 },
  { code: 'KeyL', labelNormal: 'L', labelShift: 'L', widthUnits: 1.0, isModifier: false, row: 2 },
  { code: 'Semicolon', labelNormal: ';', labelShift: ':', widthUnits: 1.0, isModifier: false, row: 2 },
  { code: 'Quote', labelNormal: "'", labelShift: '"', widthUnits: 1.0, isModifier: false, row: 2 },
  { code: 'Enter', labelNormal: 'Enter', labelShift: 'Enter', widthUnits: 2.25, isModifier: true, row: 2 },
];

export const ROW_3: PhysicalKey[] = [
  { code: 'ShiftLeft', labelNormal: 'Shift', labelShift: 'Shift', widthUnits: 2.25, isModifier: true, row: 3 },
  { code: 'KeyZ', labelNormal: 'Z', labelShift: 'Z', widthUnits: 1.0, isModifier: false, row: 3 },
  { code: 'KeyX', labelNormal: 'X', labelShift: 'X', widthUnits: 1.0, isModifier: false, row: 3 },
  { code: 'KeyC', labelNormal: 'C', labelShift: 'C', widthUnits: 1.0, isModifier: false, row: 3 },
  { code: 'KeyV', labelNormal: 'V', labelShift: 'V', widthUnits: 1.0, isModifier: false, row: 3 },
  { code: 'KeyB', labelNormal: 'B', labelShift: 'B', widthUnits: 1.0, isModifier: false, row: 3 },
  { code: 'KeyN', labelNormal: 'N', labelShift: 'N', widthUnits: 1.0, isModifier: false, row: 3 },
  { code: 'KeyM', labelNormal: 'M', labelShift: 'M', widthUnits: 1.0, isModifier: false, row: 3 },
  { code: 'Comma', labelNormal: ',', labelShift: '<', widthUnits: 1.0, isModifier: false, row: 3 },
  { code: 'Period', labelNormal: '.', labelShift: '>', widthUnits: 1.0, isModifier: false, row: 3 },
  { code: 'Slash', labelNormal: '/', labelShift: '?', widthUnits: 1.0, isModifier: false, row: 3 },
  { code: 'ShiftRight', labelNormal: 'Shift', labelShift: 'Shift', widthUnits: 2.75, isModifier: true, row: 3 },
];

export const ROW_4: PhysicalKey[] = [
  { code: 'ControlLeft', labelNormal: 'Ctrl', labelShift: 'Ctrl', widthUnits: 1.45, isModifier: true, row: 4 },
  { code: 'MetaLeft', labelNormal: '', labelShift: '', widthUnits: 0.95, isModifier: true, row: 4 },
  { code: 'AltLeft', labelNormal: 'Alt', labelShift: 'Alt', widthUnits: 1.45, isModifier: true, row: 4 },
  { code: 'Space', labelNormal: '', labelShift: '', widthUnits: 5.9, isModifier: true, row: 4 },
  { code: 'AltRight', labelNormal: 'Alt Gr', labelShift: 'Alt Gr', widthUnits: 1.55, isModifier: true, row: 4 },
  { code: 'MetaRight', labelNormal: '', labelShift: '', widthUnits: 0.95, isModifier: true, row: 4 },
  { code: 'ContextMenu', labelNormal: '', labelShift: '', widthUnits: 1.15, isModifier: true, row: 4 },
  { code: 'ControlRight', labelNormal: 'Ctrl', labelShift: 'Ctrl', widthUnits: 1.6, isModifier: true, row: 4 },
];

export const ALL_ROWS: PhysicalKey[][] = [ROW_0, ROW_1, ROW_2, ROW_3, ROW_4];

export function findPhysicalKey(code: string): PhysicalKey | undefined {
  for (const row of ALL_ROWS) {
    const found = row.find((k) => k.code === code);
    if (found) return found;
  }
  return undefined;
}
