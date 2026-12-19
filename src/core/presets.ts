import { fromBornoJson, isBornoJson } from './bornoJson';
import { fromOpenBanglaJson, type OpenBanglaJson } from './openbangla';
import { emptyPhoneticConfig, type LayoutDocument, type LayoutEngineKind } from './schema';

const presetModules = import.meta.glob<unknown>(
  '../../avro-layout-studio/assets/presets/*.json',
  { eager: true, import: 'default' }
);

export interface PresetDescriptor {
  id: string;
  name: string;
  engine: LayoutEngineKind;
  doc: LayoutDocument;
}

function normalizeDoc(
  raw: unknown,
  fallbackId = 'custom-layout',
  fallbackName = ''
): LayoutDocument {
  const d = raw as Partial<LayoutDocument>;
  const schemaVersion = d.schema_version ?? 1;
  const engine: LayoutEngineKind =
    schemaVersion < 2 ? 'fixed' : d.engine === 'phonetic' ? 'phonetic' : 'fixed';
  const rawPhonetic = d.phonetic;
  const phonetic =
    schemaVersion < 2 || !rawPhonetic
      ? emptyPhoneticConfig()
      : {
          single_pass: Boolean(rawPhonetic.single_pass),
          macro_translate: Boolean(rawPhonetic.macro_translate),
          ignore_chars: Array.isArray(rawPhonetic.ignore_chars) ? [...rawPhonetic.ignore_chars] : [],
          non_joiner_chars: Array.isArray(rawPhonetic.non_joiner_chars)
            ? [...rawPhonetic.non_joiner_chars]
            : [],
          blocked_keys: Array.isArray(rawPhonetic.blocked_keys) ? [...rawPhonetic.blocked_keys] : [],
          dictionary_id: rawPhonetic.dictionary_id ?? '',
          reverse_map_id: rawPhonetic.reverse_map_id ?? '',
          ...(typeof rawPhonetic.compat === 'string' ? { compat: rawPhonetic.compat } : {}),
          rules: Array.isArray(rawPhonetic.rules)
            ? rawPhonetic.rules.map((r) => ({
                pattern: r?.pattern ?? '',
                replacement: r?.replacement ?? '',
                comment: r?.comment ?? '',
                enabled: r?.enabled ?? true,
              }))
            : [],
        };

  const metaId = (d.meta?.id ?? '').trim();
  const metaName = (d.meta?.name ?? '').trim();

  return {
    schema_version: schemaVersion,
    engine,
    meta: {
      id: metaId || fallbackId,
      name: metaName || fallbackName,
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
    phonetic,
  };
}

interface DecryptedKonthoJson {
  name?: string;
  version?: string | number;
  developerName?: string;
  developerConctInfo?: string;
  phonetic?: boolean;
  compiledKeys?: boolean;
  macroTranslate?: boolean;
  dic?: string;
  reverseMap?: string;
  ignore_list?: string[];
  non_zoiner_list?: string[];
  keysToBlock?: Array<number | string>;
  rules?: Array<{ pattern?: string; replacement?: string; comment?: string; enabled?: boolean }>;
}

function isKonthoJson(raw: Record<string, unknown>): raw is DecryptedKonthoJson & Record<string, unknown> {
  return (
    Array.isArray(raw.rules) &&
    (raw.phonetic === true ||
      'non_zoiner_list' in raw ||
      'ignore_list' in raw ||
      'compiledKeys' in raw)
  );
}

function fromKonthoJson(raw: DecryptedKonthoJson): LayoutDocument {
  const baseName = String(raw.name ?? 'Kontho Phonetic').trim() || 'Kontho Phonetic';
  const id = baseName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'kontho-phonetic';

  return {
    schema_version: 2,
    engine: 'phonetic',
    meta: {
      id,
      name: baseName,
      version: String(raw.version ?? '1.0.0'),
      developer: String(raw.developerName ?? ''),
      comment: String(raw.developerConctInfo ?? '').trim(),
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
    phonetic: {
      single_pass: Boolean(raw.compiledKeys),
      macro_translate: Boolean(raw.macroTranslate),
      ignore_chars: Array.isArray(raw.ignore_list) ? raw.ignore_list.map(String) : [],
      non_joiner_chars: Array.isArray(raw.non_zoiner_list) ? raw.non_zoiner_list.map(String) : [],
      blocked_keys: Array.isArray(raw.keysToBlock) ? raw.keysToBlock.map(String) : [],
      dictionary_id: String(raw.dic ?? ''),
      reverse_map_id: String(raw.reverseMap ?? ''),
      rules: (raw.rules ?? []).map((r) => ({
        pattern: String(r?.pattern ?? ''),
        replacement: String(r?.replacement ?? '').replace(/\\([1-9])/g, '$$$1'),
        comment: String(r?.comment ?? ''),
        enabled: r?.enabled ?? true,
      })),
    },
  };
}

function layoutDocumentFromValue(
  raw: unknown,
  fallbackId = 'custom-layout',
  fallbackName = ''
): LayoutDocument {
  if (raw && typeof raw === 'object') {
    const parsed = raw as Record<string, unknown>;
    if ('info' in parsed && 'layout' in parsed) {
      return fromOpenBanglaJson(parsed as unknown as OpenBanglaJson);
    }
    if (isKonthoJson(parsed)) {
      return fromKonthoJson(parsed);
    }
    if (isBornoJson(parsed)) {
      return fromBornoJson(parsed);
    }
  }
  return normalizeDoc(raw, fallbackId, fallbackName);
}

function buildPresetDescriptors(): PresetDescriptor[] {
  return Object.entries(presetModules)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, raw]) => {
      const fileStem =
        path
          .split('/')
          .pop()
          ?.replace(/\.json$/i, '') ?? 'preset';
      const fallbackId =
        fileStem
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'preset';
      const doc = layoutDocumentFromValue(raw, fallbackId, fileStem);
      const id = doc.meta.id.trim() || fallbackId;
      const name = doc.meta.name.trim() || fileStem;
      doc.meta.id = id;
      doc.meta.name = name;
      return { id, name, engine: doc.engine, doc };
    });
}

export const BUNDLED_PRESETS: PresetDescriptor[] = buildPresetDescriptors();

export function clonePreset(id: string): LayoutDocument {
  const found =
    BUNDLED_PRESETS.find((p) => p.id === id) ??
    BUNDLED_PRESETS.find((p) => p.id === 'jatiya') ??
    BUNDLED_PRESETS[0];
  return JSON.parse(JSON.stringify(found.doc)) as LayoutDocument;
}

export function parseLayoutJson(jsonText: string): LayoutDocument {
  const parsed = JSON.parse(jsonText) as unknown;
  return layoutDocumentFromValue(parsed);
}

