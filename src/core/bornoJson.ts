import {
  createBlankLayout,
  emptyKeyMapping,
  type KeySequence,
  type LayoutDocument,
  type TriggerKeys,
} from './schema';

export interface BornoSequenceItem {
  input: string;
  output: string;
  isRegex: boolean;
  isAuto?: string;
}

export interface BornoKeyMappingEntry {
  normal?: string;
  shift?: string;
  altgr?: string;
  shift_altgr?: string;
}

export interface BornoLayoutJson {
  name?: string;
  type?: string;
  version?: string;
  link_key?: string;
  behaviors?: {
    compound_vowels?: boolean;
    vowel_compose?: boolean;
    reph?: boolean;
    chandrabindu_fix?: boolean;
    pre_kar_reorder?: boolean;
  };
  rules?: { input: string; output: string; isRegex?: boolean }[];
  user_mappings?: Record<string, BornoKeyMappingEntry>;
  user_sequences?: BornoSequenceItem[];
}

export const BORNO_KEY_DEFS: ReadonlyArray<
  readonly [code: string, normalChar: string, shiftChar: string]
> = [
  ['Backquote', '`', '~'],
  ['Digit1', '1', '!'],
  ['Digit2', '2', '@'],
  ['Digit3', '3', '#'],
  ['Digit4', '4', '$'],
  ['Digit5', '5', '%'],
  ['Digit6', '6', '^'],
  ['Digit7', '7', '&'],
  ['Digit8', '8', '*'],
  ['Digit9', '9', '('],
  ['Digit0', '0', ')'],
  ['Minus', '-', '_'],
  ['Equal', '=', '+'],
  ['KeyQ', 'q', 'Q'],
  ['KeyW', 'w', 'W'],
  ['KeyE', 'e', 'E'],
  ['KeyR', 'r', 'R'],
  ['KeyT', 't', 'T'],
  ['KeyY', 'y', 'Y'],
  ['KeyU', 'u', 'U'],
  ['KeyI', 'i', 'I'],
  ['KeyO', 'o', 'O'],
  ['KeyP', 'p', 'P'],
  ['BracketLeft', '[', '{'],
  ['BracketRight', ']', '}'],
  ['Backslash', '\\', '|'],
  ['KeyA', 'a', 'A'],
  ['KeyS', 's', 'S'],
  ['KeyD', 'd', 'D'],
  ['KeyF', 'f', 'F'],
  ['KeyG', 'g', 'G'],
  ['KeyH', 'h', 'H'],
  ['KeyJ', 'j', 'J'],
  ['KeyK', 'k', 'K'],
  ['KeyL', 'l', 'L'],
  ['Semicolon', ';', ':'],
  ['Quote', "'", '"'],
  ['KeyZ', 'z', 'Z'],
  ['KeyX', 'x', 'X'],
  ['KeyC', 'c', 'C'],
  ['KeyV', 'v', 'V'],
  ['KeyB', 'b', 'B'],
  ['KeyN', 'n', 'N'],
  ['KeyM', 'm', 'M'],
  ['Comma', ',', '<'],
  ['Period', '.', '>'],
  ['Slash', '/', '?'],
];

const NORMAL_CHAR_TO_CODE = new Map<string, string>();
const SHIFT_CHAR_TO_CODE = new Map<string, string>();
const CODE_TO_NORMAL_CHAR = new Map<string, string>();
const CODE_TO_SHIFT_CHAR = new Map<string, string>();

for (const [code, norm, sh] of BORNO_KEY_DEFS) {
  NORMAL_CHAR_TO_CODE.set(norm, code);
  SHIFT_CHAR_TO_CODE.set(sh, code);
  CODE_TO_NORMAL_CHAR.set(code, norm);
  CODE_TO_SHIFT_CHAR.set(code, sh);
}

export function compactCharToStrokeToken(ch: string): string {
  const normCode = NORMAL_CHAR_TO_CODE.get(ch);
  if (normCode) return normCode;
  const shiftCode = SHIFT_CHAR_TO_CODE.get(ch);
  if (shiftCode) return `Shift+${shiftCode}`;
  return ch;
}

export function strokeTokenToCompactChar(strokeToken: string): string {
  if (strokeToken.startsWith('Shift+AltGr+') || strokeToken.startsWith('AltGr+')) {
    return '';
  }
  if (strokeToken.startsWith('Shift+')) {
    const code = strokeToken.slice(6);
    return CODE_TO_SHIFT_CHAR.get(code) ?? '';
  }
  return CODE_TO_NORMAL_CHAR.get(strokeToken) ?? '';
}

export function bornoCharToKeyCode(ch: string): string {
  const trimmed = ch.trim();
  if (!trimmed) return '';
  return NORMAL_CHAR_TO_CODE.get(trimmed) ?? SHIFT_CHAR_TO_CODE.get(trimmed) ?? trimmed;
}

export function keyCodeToBornoChar(code: string): string {
  if (!code) return '';
  return CODE_TO_NORMAL_CHAR.get(code) ?? code;
}

export function isBornoJson(raw: unknown): raw is BornoLayoutJson {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if ('schema_version' in obj || ('info' in obj && 'layout' in obj)) return false;
  if (obj.phonetic === true || 'non_zoiner_list' in obj || 'compiledKeys' in obj) return false;
  return (
    'user_mappings' in obj ||
    'user_sequences' in obj ||
    (Array.isArray(obj.rules) && ('link_key' in obj || 'type' in obj || 'name' in obj))
  );
}

function escapeRegexLiteral(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function inferTriggerKeys(doc: LayoutDocument): TriggerKeys {
  const findStroke = (target: string, preferLink = false): string => {
    if (preferLink && doc.behaviors.link_key) {
      const lm = doc.keymap[doc.behaviors.link_key];
      if (lm?.normal === target) return doc.behaviors.link_key;
    }
    for (const [code] of BORNO_KEY_DEFS) {
      const m = doc.keymap[code];
      if (!m) continue;
      if (m.normal === target) return code;
      if (m.shift === target) return `Shift+${code}`;
    }
    return '';
  };

  return {
    e_kaar: findStroke('\u09C7'),
    i_kaar: findStroke('\u09BF'),
    oi_kaar: findStroke('\u09C8'),
    aa_kaar: findStroke('\u09BE'),
    au_kaar: findStroke('\u09D7') || findStroke('\u09CC'),
    reph: findStroke('\u09B0\u09CD'),
    hasanta: findStroke('\u09CD', true),
  };
}

export function fromBornoJson(raw: BornoLayoutJson): LayoutDocument {
  const doc = createBlankLayout();
  const name = raw.name?.trim() || 'Borno Imported Layout';

  doc.meta = {
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'borno-layout',
    name,
    version: raw.version || '1.0.0',
    developer: 'Borno Layout',
    comment: 'Imported from Borno layout format',
  };

  const linkKeyRaw = raw.link_key === undefined ? 'g' : raw.link_key;
  doc.behaviors = {
    link_key: linkKeyRaw ? bornoCharToKeyCode(linkKeyRaw) : '',
    pre_base_vowel_reordering: raw.behaviors?.pre_kar_reorder ?? true,
    compound_vowels: raw.behaviors?.compound_vowels ?? true,
    vowel_composition: raw.behaviors?.vowel_compose ?? true,
    reph_rule: raw.behaviors?.reph ?? true,
    chandrabindu_fix: raw.behaviors?.chandrabindu_fix ?? true,
  };

  if (raw.user_mappings && typeof raw.user_mappings === 'object') {
    for (const [bornoKey, entry] of Object.entries(raw.user_mappings)) {
      if (!entry) continue;
      const code = NORMAL_CHAR_TO_CODE.get(bornoKey) ?? bornoKey;
      const normal = entry.normal ?? '';
      const shift = entry.shift ?? '';
      const altgr = entry.altgr ?? '';
      const shift_altgr = entry.shift_altgr ?? '';
      if (normal || shift || altgr || shift_altgr) {
        doc.keymap[code] = {
          ...emptyKeyMapping(),
          normal,
          shift,
          altgr,
          shift_altgr,
          link_normal: altgr,
          link_shift: shift_altgr,
        };
      }
    }
  } else if (Array.isArray(raw.rules)) {
    const linkChar = linkKeyRaw;
    for (const rule of raw.rules) {
      if (!rule?.input || !rule?.output) continue;
      if (rule.isRegex && (rule.input.includes('[') || rule.input.includes('('))) {
        doc.sequences.push({
          keys: [],
          pattern: rule.input,
          is_regex: true,
          output: rule.output,
          comment: '',
          enabled: true,
        });
        continue;
      }

      const plain = rule.input.replace(/\\(.)/g, '$1');
      if (plain.length === 1 && rule.output === '$1') continue;

      if (linkChar && plain.startsWith(linkChar) && plain.length === 2) {
        const second = plain.charAt(1);
        const shiftCode = SHIFT_CHAR_TO_CODE.get(second);
        const normCode = NORMAL_CHAR_TO_CODE.get(second);
        if (shiftCode) {
          const existing = doc.keymap[shiftCode] ?? emptyKeyMapping();
          existing.shift_altgr = rule.output;
          existing.link_shift = rule.output;
          doc.keymap[shiftCode] = existing;
          continue;
        }
        if (normCode) {
          const existing = doc.keymap[normCode] ?? emptyKeyMapping();
          existing.altgr = rule.output;
          existing.link_normal = rule.output;
          doc.keymap[normCode] = existing;
          continue;
        }
      }

      if (plain.length === 1) {
        const shiftCode = SHIFT_CHAR_TO_CODE.get(plain);
        const normCode = NORMAL_CHAR_TO_CODE.get(plain);
        if (shiftCode) {
          const existing = doc.keymap[shiftCode] ?? emptyKeyMapping();
          existing.shift = rule.output;
          doc.keymap[shiftCode] = existing;
          continue;
        }
        if (normCode) {
          const existing = doc.keymap[normCode] ?? emptyKeyMapping();
          existing.normal = rule.output;
          doc.keymap[normCode] = existing;
          continue;
        }
      }

      const keys = Array.from(plain).map(compactCharToStrokeToken);
      doc.sequences.push({
        keys,
        pattern: '',
        is_regex: false,
        output: rule.output,
        comment: '',
        enabled: true,
      });
    }
  }

  if (Array.isArray(raw.user_sequences)) {
    doc.sequences = raw.user_sequences
      .filter((s) => s && (s.input || s.output))
      .map((s): KeySequence => {
        if (s.isRegex) {
          return {
            keys: [],
            pattern: s.input,
            is_regex: true,
            output: s.output,
            comment: s.isAuto ? `Auto (${s.isAuto})` : '',
            enabled: true,
          };
        }
        return {
          keys: Array.from(s.input).map(compactCharToStrokeToken),
          pattern: '',
          is_regex: false,
          output: s.output,
          comment: s.isAuto ? `Auto (${s.isAuto})` : '',
          enabled: true,
        };
      });
  }

  doc.trigger_keys = inferTriggerKeys(doc);
  return doc;
}

export function toBornoJson(doc: LayoutDocument): BornoLayoutJson {
  const linkChar = doc.behaviors.link_key ? keyCodeToBornoChar(doc.behaviors.link_key) : '';
  const user_mappings: Record<string, BornoKeyMappingEntry> = {};
  const user_sequences: BornoSequenceItem[] = [];
  const rules: { input: string; output: string; isRegex: boolean }[] = [];

  for (const [code, normChar] of BORNO_KEY_DEFS) {
    const m = doc.keymap[code];
    const entry: BornoKeyMappingEntry = {
      normal: m?.normal ?? '',
    };
    if (m?.shift) entry.shift = m.shift;
    if (m?.altgr) entry.altgr = m.altgr;
    if (m?.shift_altgr) entry.shift_altgr = m.shift_altgr;
    user_mappings[normChar] = entry;
  }

  for (const seq of doc.sequences) {
    if (!seq.enabled) continue;
    if (seq.is_regex) {
      if (!seq.pattern || !seq.output) continue;
      user_sequences.push({ input: seq.pattern, output: seq.output, isRegex: true });
    } else {
      if (seq.keys.length === 0 || !seq.output) continue;
      const compact = seq.keys.map(strokeTokenToCompactChar).join('');
      if (!compact) continue;
      user_sequences.push({ input: compact, output: seq.output, isRegex: false });
      rules.push({ input: escapeRegexLiteral(compact), output: seq.output, isRegex: true });
    }
  }

  if (linkChar) {
    for (const [code, normChar, shiftChar] of BORNO_KEY_DEFS) {
      const m = doc.keymap[code];
      if (!m) continue;
      if (m.altgr) {
        rules.push({
          input: escapeRegexLiteral(linkChar + normChar),
          output: m.altgr,
          isRegex: true,
        });
      }
      if (m.shift_altgr) {
        rules.push({
          input: escapeRegexLiteral(linkChar + shiftChar),
          output: m.shift_altgr,
          isRegex: true,
        });
      }
    }
  }

  const deferredTriggerChars = new Set<string>();
  const BANG_RE = /[\u0980-\u09FF]/;
  for (const seq of doc.sequences) {
    if (!seq.enabled || !seq.is_regex || !seq.pattern || !BANG_RE.test(seq.pattern)) continue;
    const stripped = seq.pattern
      .replace(/\\[dDwWsSbBnrtfvu0]/g, '')
      .replace(/\\u[0-9a-fA-F]{4}/g, '')
      .replace(/\$\d/g, '');
    for (const ch of stripped) {
      if (NORMAL_CHAR_TO_CODE.has(ch) || SHIFT_CHAR_TO_CODE.has(ch)) {
        deferredTriggerChars.add(ch);
      }
    }
  }

  for (const [code, normChar, shiftChar] of BORNO_KEY_DEFS) {
    const m = doc.keymap[code];
    if (!m) continue;
    if (m.shift && !deferredTriggerChars.has(shiftChar)) {
      rules.push({ input: escapeRegexLiteral(shiftChar), output: m.shift, isRegex: true });
    }
    if (m.normal && !deferredTriggerChars.has(normChar)) {
      rules.push({ input: escapeRegexLiteral(normChar), output: m.normal, isRegex: true });
    }
  }

  for (const seq of doc.sequences) {
    if (seq.enabled && seq.is_regex && seq.pattern && seq.output) {
      rules.push({ input: seq.pattern, output: seq.output, isRegex: true });
    }
  }

  const rephFallbackChars = new Set(['c', 'C', 'd', 'A']);
  for (const ch of deferredTriggerChars) {
    if (rephFallbackChars.has(ch)) continue;
    const shiftCode = SHIFT_CHAR_TO_CODE.get(ch);
    const normCode = NORMAL_CHAR_TO_CODE.get(ch);
    const out = shiftCode
      ? doc.keymap[shiftCode]?.shift
      : normCode
        ? doc.keymap[normCode]?.normal
        : '';
    if (out) {
      rules.push({ input: escapeRegexLiteral(ch), output: out, isRegex: true });
    }
  }

  const now = new Date();
  return {
    name: doc.meta.name || 'Custom Layout',
    type: 'fixed',
    version: doc.meta.version || `${now.getFullYear()}.${now.getMonth() + 1}.${now.getDate()}`,
    link_key: linkChar,
    behaviors: {
      compound_vowels: doc.behaviors.compound_vowels,
      vowel_compose: doc.behaviors.vowel_composition,
      reph: doc.behaviors.reph_rule,
      chandrabindu_fix: doc.behaviors.chandrabindu_fix,
      pre_kar_reorder: doc.behaviors.pre_base_vowel_reordering,
    },
    rules,
    user_mappings,
    user_sequences,
  };
}
