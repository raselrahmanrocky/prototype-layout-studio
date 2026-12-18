import { fromBornoJson, isBornoJson } from './bornoJson';
import { fromOpenBanglaJson, type OpenBanglaJson } from './openbangla';
import type { LayoutDocument } from './schema';
import avroEasyJson from '../../avro-layout-studio/assets/presets/avro_easy.json';
import bornoJson from '../../avro-layout-studio/assets/presets/borno.json';
import jatiyaJson from '../../avro-layout-studio/assets/presets/jatiya.json';
import munirOptimaJson from '../../avro-layout-studio/assets/presets/munir_optima.json';
import probhatJson from '../../avro-layout-studio/assets/presets/probhat.json';
import unibijoyJson from '../../avro-layout-studio/assets/presets/unibijoy.json';

export interface PresetDescriptor {
  id: string;
  name: string;
  doc: LayoutDocument;
}

function normalizeDoc(raw: unknown): LayoutDocument {
  const d = raw as Partial<LayoutDocument>;
  return {
    schema_version: d.schema_version ?? 1,
    meta: {
      id: d.meta?.id ?? 'custom-layout',
      name: d.meta?.name ?? '',
      version: d.meta?.version ?? '1.0.0',
      developer: d.meta?.developer ?? '',
      comment: d.meta?.comment ?? '',
    },
    behaviors: {
      link_key: d.behaviors?.link_key ?? 'KeyG',
      pre_base_vowel_reordering: d.behaviors?.pre_base_vowel_reordering ?? true,
      compound_vowels: d.behaviors?.compound_vowels ?? true,
      vowel_composition: d.behaviors?.vowel_composition ?? true,
      reph_rule: d.behaviors?.reph_rule ?? true,
      chandrabindu_fix: d.behaviors?.chandrabindu_fix ?? true,
    },
    trigger_keys: {
      e_kaar: d.trigger_keys?.e_kaar ?? '',
      i_kaar: d.trigger_keys?.i_kaar ?? '',
      oi_kaar: d.trigger_keys?.oi_kaar ?? '',
      aa_kaar: d.trigger_keys?.aa_kaar ?? '',
      au_kaar: d.trigger_keys?.au_kaar ?? '',
      reph: d.trigger_keys?.reph ?? '',
      hasanta: d.trigger_keys?.hasanta ?? '',
    },
    keymap: Object.fromEntries(
      Object.entries(d.keymap ?? {}).map(([code, m]) => [
        code,
        {
          normal: m?.normal ?? '',
          shift: m?.shift ?? '',
          altgr: m?.altgr || m?.link_normal || '',
          shift_altgr: m?.shift_altgr || m?.link_shift || '',
          link_normal: m?.altgr || m?.link_normal || '',
          link_shift: m?.shift_altgr || m?.link_shift || '',
        },
      ])
    ),
    sequences: d.sequences ?? [],
  };
}

export const BUNDLED_PRESETS: PresetDescriptor[] = [
  { id: 'avro-easy', name: 'Avro Easy', doc: normalizeDoc(avroEasyJson) },
  { id: 'borno', name: 'Borno', doc: normalizeDoc(bornoJson) },
  { id: 'munir-optima', name: 'Munir Optima', doc: normalizeDoc(munirOptimaJson) },
  { id: 'jatiya', name: 'National (Jatiya)', doc: normalizeDoc(jatiyaJson) },
  { id: 'probhat', name: 'Probhat', doc: normalizeDoc(probhatJson) },
  { id: 'unibijoy', name: 'UniBijoy', doc: normalizeDoc(unibijoyJson) },
];

export function clonePreset(id: string): LayoutDocument {
  const found = BUNDLED_PRESETS.find((p) => p.id === id) ?? BUNDLED_PRESETS[3];
  return JSON.parse(JSON.stringify(found.doc)) as LayoutDocument;
}

export function parseLayoutJson(jsonText: string): LayoutDocument {
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;
  if (parsed && typeof parsed === 'object' && 'info' in parsed && 'layout' in parsed) {
    return fromOpenBanglaJson(parsed as unknown as OpenBanglaJson);
  }
  if (isBornoJson(parsed)) {
    return fromBornoJson(parsed);
  }
  return normalizeDoc(parsed);
}
