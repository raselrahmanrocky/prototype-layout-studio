export type KeyLayer = 'normal' | 'shift' | 'altgr' | 'shift_altgr';

export const KEY_LAYERS: {
  id: KeyLayer;
  label: string;
  shortLabel: string;
  hint?: string;
}[] = [
  { id: 'normal', label: 'Normal', shortLabel: 'Norm' },
  { id: 'shift', label: 'Shift', shortLabel: 'Shift' },
  {
    id: 'altgr',
    label: 'AltGr / Link',
    shortLabel: 'AltGr/L',
    hint: 'AltGr or Link+Normal',
  },
  {
    id: 'shift_altgr',
    label: 'Shift+AltGr / Link',
    shortLabel: 'S+AltGr/L',
    hint: 'Shift+AltGr or Link+Shift',
  },
];

export interface KeyMapping {
  normal: string;
  shift: string;
  altgr: string;
  shift_altgr: string;
  link_normal?: string;
  link_shift?: string;
}

export function emptyKeyMapping(): KeyMapping {
  return {
    normal: '',
    shift: '',
    altgr: '',
    shift_altgr: '',
    link_normal: '',
    link_shift: '',
  };
}

export interface LayoutMeta {
  id: string;
  name: string;
  version: string;
  developer: string;
  comment: string;
}

export interface LayoutBehaviors {
  link_key: string;
  pre_base_vowel_reordering: boolean;
  compound_vowels: boolean;
  vowel_composition: boolean;
  reph_rule: boolean;
  chandrabindu_fix: boolean;
}

export interface TriggerKeys {
  e_kaar: string;
  i_kaar: string;
  oi_kaar: string;
  aa_kaar: string;
  au_kaar: string;
  reph: string;
  hasanta: string;
}

export interface KeySequence {
  keys: string[];
  pattern: string;
  is_regex: boolean;
  output: string;
  comment: string;
  enabled: boolean;
}

export type LayoutEngineKind = 'fixed' | 'phonetic';

export interface PhoneticRule {
  pattern: string;
  replacement: string;
  comment: string;
  enabled: boolean;
}

export interface PhoneticConfig {
  single_pass: boolean;
  macro_translate: boolean;
  ignore_chars: string[];
  non_joiner_chars: string[];
  blocked_keys: string[];
  dictionary_id: string;
  reverse_map_id: string;
  compat?: string;
  rules: PhoneticRule[];
}

export function emptyPhoneticConfig(): PhoneticConfig {
  return {
    single_pass: false,
    macro_translate: false,
    ignore_chars: [],
    non_joiner_chars: [],
    blocked_keys: [],
    dictionary_id: '',
    reverse_map_id: '',
    rules: [],
  };
}

export interface LayoutDocument {
  schema_version: number;
  engine: LayoutEngineKind;
  meta: LayoutMeta;
  behaviors: LayoutBehaviors;
  trigger_keys: TriggerKeys;
  keymap: Record<string, KeyMapping>;
  sequences: KeySequence[];
  phonetic: PhoneticConfig;
}

export function createBlankLayout(engine: LayoutEngineKind = 'fixed'): LayoutDocument {
  return {
    schema_version: 2,
    engine,
    meta: {
      id: 'new-custom-layout',
      name: '',
      version: '1.0.0',
      developer: '',
      comment: '',
    },
    behaviors: {
      link_key: 'KeyG',
      pre_base_vowel_reordering: true,
      compound_vowels: true,
      vowel_composition: true,
      reph_rule: true,
      chandrabindu_fix: true,
    },
    trigger_keys: {
      e_kaar: '',
      i_kaar: '',
      oi_kaar: '',
      aa_kaar: '',
      au_kaar: '',
      reph: '',
      hasanta: '',
    },
    keymap: {},
    sequences: [],
    phonetic: emptyPhoneticConfig(),
  };
}

