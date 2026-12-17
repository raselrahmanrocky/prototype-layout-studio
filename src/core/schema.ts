export type KeyLayer =
  | 'normal'
  | 'shift'
  | 'altgr'
  | 'shift_altgr'
  | 'link_normal'
  | 'link_shift';

export const KEY_LAYERS: { id: KeyLayer; label: string; shortLabel: string }[] = [
  { id: 'normal', label: 'Normal', shortLabel: 'Norm' },
  { id: 'shift', label: 'Shift', shortLabel: 'Shift' },
  { id: 'altgr', label: 'AltGr', shortLabel: 'AltGr' },
  { id: 'shift_altgr', label: 'Shift+AltGr', shortLabel: 'S+AltGr' },
  { id: 'link_normal', label: 'Link+Normal', shortLabel: 'L+Norm' },
  { id: 'link_shift', label: 'Link+Shift', shortLabel: 'L+Shift' },
];

export interface KeyMapping {
  normal: string;
  shift: string;
  altgr: string;
  shift_altgr: string;
  link_normal: string;
  link_shift: string;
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

export interface LayoutDocument {
  schema_version: number;
  meta: LayoutMeta;
  behaviors: LayoutBehaviors;
  trigger_keys: TriggerKeys;
  keymap: Record<string, KeyMapping>;
  sequences: KeySequence[];
}

export function createBlankLayout(): LayoutDocument {
  return {
    schema_version: 1,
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
  };
}
