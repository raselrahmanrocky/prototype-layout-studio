/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FilePlus2, FolderOpen, Save, Sun, Moon, Monitor } from 'lucide-react';
import { AdvancedTabsPanel } from './components/AdvancedTabsPanel';
import { EditorSidebar } from './components/EditorSidebar';
import { KeyboardGrid } from './components/KeyboardGrid';
import { LivePreview } from './components/LivePreview';
import { PhoneticPanel } from './components/PhoneticPanel';
import { PhoneticRulesPanel } from './components/PhoneticRulesPanel';
import { RustSourceExplorer } from './components/RustSourceExplorer';
import { findPhysicalKey } from './core/keys';
import { PhoneticSession } from './core/phonetic';
import { BUNDLED_PRESETS, clonePreset, parseLayoutJson } from './core/presets';
import {
  KEY_LAYERS,
  createBlankLayout,
  emptyKeyMapping,
  type KeyLayer,
  type LayoutDocument,
  type LayoutEngineKind,
} from './core/schema';
import { SimulatorEngine } from './core/simulator';
import { hasBlockingErrors, validateDocument } from './core/validator';

type ThemeMode = 'auto' | 'light' | 'dark';
type WorkspaceSection = 'studio' | 'rust-code';

export default function App() {
  const [section, setSection] = useState<WorkspaceSection>('studio');
  const [editorMode, setEditorMode] = useState(true);
  const [themeMode, setThemeMode] = useState<ThemeMode>('light');
  const [activePresetId, setActivePresetId] = useState('jatiya');
  const [doc, setDoc] = useState<LayoutDocument>(() => clonePreset('jatiya'));
  const [activeLayer, setActiveLayer] = useState<KeyLayer>('normal');
  const [selectedKey, setSelectedKey] = useState<string | null>('KeyJ');
  const [focusedLayer, setFocusedLayer] = useState<KeyLayer>('normal');
  const [autoFocusRequest, setAutoFocusRequest] = useState(0);
  const [openSequencesSignal, setOpenSequencesSignal] = useState(0);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window === 'undefined' ? true : window.matchMedia('(min-width: 1024px)').matches
  );
  const [pressedKeys, setPressedKeys] = useState<Set<string>>(new Set());

  const [previewFocused, setPreviewFocused] = useState(false);
  const [previewText, setPreviewText] = useState('');
  const [cursorTarget, setCursorTarget] = useState<{ pos: number; version: number } | null>(null);
  const [lastCodepoint, setLastCodepoint] = useState('');
  const [linkArmed, setLinkArmed] = useState(false);
  const [phoneticRawBuffer, setPhoneticRawBuffer] = useState('');
  const [viewerInspector, setViewerInspector] = useState(
    'Press any physical key to inspect its active mapping and Unicode codepoint'
  );
  const [notice, setNotice] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewTextareaRef = useRef<HTMLTextAreaElement>(null);
  const previewTextRef = useRef(previewText);
  previewTextRef.current = previewText;
  const engineRef = useRef<SimulatorEngine>(new SimulatorEngine(doc));
  const phoneticSessionRef = useRef<PhoneticSession>(new PhoneticSession(doc.phonetic));

  const isPhonetic = doc.engine === 'phonetic';

  useEffect(() => {
    engineRef.current.updateDocument(doc);
    phoneticSessionRef.current.updateConfig(doc.phonetic);
    if (doc.engine === 'phonetic') {
      setPreviewText(phoneticSessionRef.current.text());
    }
  }, [doc]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const apply = (dark: boolean) => root.classList.toggle('dark', dark);
    if (themeMode === 'dark') {
      apply(true);
      return;
    }
    if (themeMode === 'light') {
      apply(false);
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    apply(mq.matches);
    const handler = (e: MediaQueryListEvent) => apply(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [themeMode]);

  const issues = useMemo(() => validateDocument(doc), [doc]);

  const handleSaveJson = useCallback(() => {
    if (hasBlockingErrors(doc)) {
      const firstErr = validateDocument(doc).find((i) => i.severity === 'error');
      setNotice({
        kind: 'error',
        text: firstErr ? firstErr.message : 'Fix validation errors before saving.',
      });
      return;
    }
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.meta.id || 'layout'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice({ kind: 'info', text: `Exported ${doc.meta.name}.json` });
  }, [doc]);

  const handleExportAvroLayout = useCallback(() => {
    if (hasBlockingErrors(doc)) {
      const firstErr = validateDocument(doc).find((i) => i.severity === 'error');
      setNotice({
        kind: 'error',
        text: firstErr ? firstErr.message : 'Fix validation errors before exporting.',
      });
      return;
    }
    const slug =
      (doc.meta.name || doc.meta.id || 'layout')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_')
        .replace(/[^a-z0-9_-]/g, '') || 'layout';
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.avrolayout`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice({ kind: 'info', text: `Exported ${slug}.avrolayout` });
  }, [doc]);

  const handleOpenClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseLayoutJson(String(reader.result));
        setDoc(parsed);
        setSelectedKey(null);
        engineRef.current.clear();
        phoneticSessionRef.current.clear();
        phoneticSessionRef.current.updateConfig(parsed.phonetic);
        setPreviewText('');
        setPhoneticRawBuffer('');
        setLastCodepoint('');
        setNotice({ kind: 'info', text: `Loaded ${parsed.meta.name || file.name}` });
      } catch {
        setNotice({ kind: 'error', text: 'Invalid JSON layout file.' });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleToggleAltGr = useCallback(() => {
    setActiveLayer((prev) => {
      const next: KeyLayer =
        prev === 'altgr'
          ? 'normal'
          : prev === 'shift_altgr'
            ? 'shift'
            : prev === 'shift'
              ? 'shift_altgr'
              : 'altgr';
      setFocusedLayer(next);
      return next;
    });
    if (editorMode && !previewFocused) {
      setAutoFocusRequest((n) => n + 1);
    }
  }, [editorMode, previewFocused]);

  const handleCycleLayer = useCallback(() => {
    setActiveLayer((prev) => {
      const idx = KEY_LAYERS.findIndex((l) => l.id === prev);
      const next = KEY_LAYERS[(idx + 1) % KEY_LAYERS.length].id;
      setFocusedLayer(next);
      return next;
    });
    if (editorMode && !previewFocused) {
      setAutoFocusRequest((n) => n + 1);
    }
  }, [editorMode, previewFocused]);

  const handleSimulatorKey = useCallback(
    (keyCode: string, shift: boolean, altgr: boolean, selStart?: number, selEnd?: number) => {
      const current = previewTextRef.current;
      const start = selStart ?? current.length;
      const end = selEnd ?? start;
      const res = engineRef.current.processKeyAtRange(current, start, end, keyCode, shift, altgr);
      setPreviewText(res.text);
      setCursorTarget((prev) => ({ pos: res.cursorPos, version: (prev?.version ?? 0) + 1 }));
      setLastCodepoint(res.codepoints);
      setLinkArmed(res.linkArmed);
    },
    []
  );

  const handleDirectTextChange = useCallback((newText: string, selStart: number) => {
    engineRef.current.syncText(newText, selStart);
    setPreviewText(newText);
    setLastCodepoint('');
    setLinkArmed(false);
  }, []);

  const handlePhoneticKey = useCallback((keyText: string) => {
    const out = phoneticSessionRef.current.keyText(keyText);
    setPreviewText(out);
    setPhoneticRawBuffer(phoneticSessionRef.current.rawBuffer());
    const lastChar = Array.from(out).pop();
    setLastCodepoint(
      lastChar ? `U+${lastChar.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}` : ''
    );
    setLinkArmed(false);
  }, []);

  const handleSwitchEngine = useCallback((nextEngine: LayoutEngineKind) => {
    setDoc((prev) => {
      if (prev.engine === nextEngine) return prev;
      return { ...prev, schema_version: 2, engine: nextEngine };
    });
    engineRef.current.clear();
    phoneticSessionRef.current.clear();
    setPreviewText('');
    setPhoneticRawBuffer('');
    setLastCodepoint('');
    setLinkArmed(false);
    setNotice(null);
  }, []);

  // Global keyboard shortcuts & Viewer Mode real-time physical keyboard sync
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveJson();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        handleOpenClick();
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        handleToggleAltGr();
        return;
      }
      if (e.key === 'Escape') {
        setSelectedKey(null);
        return;
      }

      if (e.code) {
        setPressedKeys((prev) => {
          const next = new Set(prev);
          next.add(e.code);
          return next;
        });
      }

      const targetTag = (e.target as HTMLElement | null)?.tagName;
      const isTextInput = targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT';

      if (e.key === 'Tab' && !isTextInput) {
        e.preventDefault();
        handleCycleLayer();
        return;
      }

      if (!editorMode && !isTextInput && !previewFocused) {
        const altgr = e.getModifierState('AltGraph') || (e.altKey && e.ctrlKey);
        const isLinkDown = Boolean(doc.behaviors.link_key) && e.code === doc.behaviors.link_key;
        let nextLayer: KeyLayer = activeLayer;
        if (isLinkDown) {
          nextLayer = e.shiftKey ? 'shift_altgr' : 'altgr';
        } else if (altgr && e.shiftKey) {
          nextLayer = 'shift_altgr';
        } else if (altgr) {
          nextLayer = 'altgr';
        } else if (e.shiftKey) {
          nextLayer = 'shift';
        } else if (e.key === 'Shift' || e.key === 'AltGraph') {
          nextLayer = 'normal';
        }

        if (nextLayer !== activeLayer) {
          setActiveLayer(nextLayer);
        }

        if (e.code) {
          const mapped = doc.keymap[e.code]?.[nextLayer] ?? '';
          const cp = Array.from(mapped)
            .map((c) => `U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)
            .join(' ');
          const layerLabel = KEY_LAYERS.find((l) => l.id === nextLayer)?.label ?? nextLayer;
          setViewerInspector(
            `${e.code} [${layerLabel}] → ${mapped || 'Unmapped'} (${cp || '—'})`
          );
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code) {
        setPressedKeys((prev) => {
          if (!prev.has(e.code)) return prev;
          const next = new Set(prev);
          next.delete(e.code);
          return next;
        });
      }
      if (!editorMode && !previewFocused) {
        const altgr = e.getModifierState('AltGraph');
        if (!e.shiftKey && !altgr) {
          setActiveLayer('normal');
        }
      }
    };

    const onWindowBlur = () => {
      setPressedKeys(new Set());
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [activeLayer, doc, editorMode, handleCycleLayer, handleOpenClick, handleSaveJson, handleToggleAltGr, previewFocused]);

  const handlePresetChange = (id: string) => {
    setActivePresetId(id);
    const loaded = clonePreset(id);
    setDoc(loaded);
    setSelectedKey('KeyJ');
    engineRef.current.clear();
    phoneticSessionRef.current.clear();
    phoneticSessionRef.current.updateConfig(loaded.phonetic);
    setPreviewText('');
    setPhoneticRawBuffer('');
    setLastCodepoint('');
    setLinkArmed(false);
    setNotice(null);
  };

  const handleNewBlank = () => {
    const blank = createBlankLayout(doc.engine);
    if (blank.engine === 'fixed') {
      blank.sequences = [
        {
          keys: [],
          pattern: '',
          is_regex: false,
          output: '',
          comment: '',
          enabled: true,
        },
      ];
      setOpenSequencesSignal((n) => n + 1);
    }
    setActivePresetId('');
    setDoc(blank);
    setSelectedKey('KeyJ');
    engineRef.current.clear();
    phoneticSessionRef.current.clear();
    phoneticSessionRef.current.updateConfig(blank.phonetic);
    setPreviewText('');
    setPhoneticRawBuffer('');
    setLastCodepoint('');
    setLinkArmed(false);
    setNotice({
      kind: 'info',
      text: blank.engine === 'phonetic' ? 'Started a blank phonetic layout.' : 'Started a blank layout.',
    });
  };

  const handleKeyClick = (code: string) => {
    if (code === 'AltRight') {
      setActiveLayer((prev) => {
        const next: KeyLayer =
          prev === 'altgr'
            ? 'normal'
            : prev === 'shift_altgr'
              ? 'shift'
              : prev === 'shift'
                ? 'shift_altgr'
                : 'altgr';
        setFocusedLayer(next);
        return next;
      });
      if (editorMode && !previewFocused) {
        setAutoFocusRequest((n) => n + 1);
      }
      return;
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      setActiveLayer((prev) => {
        const next: KeyLayer =
          prev === 'normal'
            ? 'shift'
            : prev === 'shift'
              ? 'normal'
              : prev === 'altgr'
                ? 'shift_altgr'
                : 'altgr';
        setFocusedLayer(next);
        return next;
      });
      if (editorMode && !previewFocused) {
        setAutoFocusRequest((n) => n + 1);
      }
      return;
    }
    const def = findPhysicalKey(code);
    if (!def || def.isModifier) {
      return;
    }
    if (previewFocused) {
      if (doc.engine === 'phonetic') {
        if (code === 'Space') {
          handlePhoneticKey(' ');
        } else if (code === 'Backspace' || code === 'Enter') {
          handlePhoneticKey(code);
        } else if (def.labelNormal.length === 1) {
          handlePhoneticKey(def.labelNormal.toLowerCase());
        }
        return;
      }
      const shift = activeLayer === 'shift' || activeLayer === 'shift_altgr';
      const altgr = activeLayer === 'altgr' || activeLayer === 'shift_altgr';
      const el = previewTextareaRef.current;
      const selStart = el?.selectionStart ?? previewText.length;
      const selEnd = el?.selectionEnd ?? previewText.length;
      handleSimulatorKey(code, shift, altgr, selStart, selEnd);
      return;
    }
    setSelectedKey(code);
    if (editorMode) {
      setAutoFocusRequest((n) => n + 1);
    } else {
      const mapped = doc.keymap[code]?.[activeLayer] ?? '';
      const cp = Array.from(mapped)
        .map((c) => `U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)
        .join(' ');
      const layerLabel = KEY_LAYERS.find((l) => l.id === activeLayer)?.label ?? activeLayer;
      setViewerInspector(`${code} [${layerLabel}] → ${mapped || 'Unmapped'} (${cp || '—'})`);
    }
  };

  const updateKeyLayer = (keyCode: string, layer: KeyLayer, value: string) => {
    if (!editorMode) return;
    setDoc((prev) => {
      const existing = prev.keymap[keyCode] ?? emptyKeyMapping();
      const updated = { ...existing, [layer]: value };
      if (layer === 'altgr') {
        updated.link_normal = value;
      } else if (layer === 'shift_altgr') {
        updated.link_shift = value;
      }
      return {
        ...prev,
        keymap: {
          ...prev.keymap,
          [keyCode]: updated,
        },
      };
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-neutral-950 dark:text-neutral-100">
      <input
        ref={fileInputRef}
        type="file"
        accept=".avrolayout,.json,.bornolayout,application/json"
        onChange={handleFileImport}
        className="hidden"
      />

      {/* 3-Zone Top Bar */}
      <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 sm:gap-8">
          <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-white">
            Avro Layout Studio
          </span>

          <nav className="flex items-center gap-5 text-sm font-medium text-slate-600 dark:text-neutral-300">
            <button
              type="button"
              onClick={() => setSection('studio')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-0.5 transition-colors ${
                section === 'studio'
                  ? 'border-sky-600 text-slate-900 dark:border-sky-400 dark:text-white'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Layout Studio
            </button>
            <button
              type="button"
              onClick={() => setSection('rust-code')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-0.5 transition-colors ${
                section === 'rust-code'
                  ? 'border-sky-600 text-slate-900 dark:border-sky-400 dark:text-white'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Rust &amp; Slint Workspace
            </button>
          </nav>

          <button
            type="button"
            onClick={handleSaveJson}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <Save className="h-3.5 w-3.5" />
            Save JSON
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-2.5 p-3 sm:p-4">
        {section === 'rust-code' ? (
          <RustSourceExplorer />
        ) : (
          <>
            {/* Workspace Toolbar */}
            <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-neutral-800 dark:bg-neutral-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleNewBlank}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:bg-neutral-800"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    New
                  </button>

                  <select
                    aria-label="Load preset layout"
                    value={activePresetId}
                    onChange={(e) => handlePresetChange(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200"
                  >
                    {!activePresetId && <option value="">Custom Layout</option>}
                    {BUNDLED_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        Preset: {p.name}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={handleOpenClick}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:bg-neutral-800"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Open
                  </button>

                  <button
                    type="button"
                    onClick={handleExportAvroLayout}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:bg-neutral-800"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Export
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label="Layout engine mode"
                    className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-neutral-800"
                  >
                    {(['fixed', 'phonetic'] as const).map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => handleSwitchEngine(kind)}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          doc.engine === kind
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-900 dark:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white'
                        }`}
                      >
                        {kind === 'fixed' ? 'Fixed' : 'Phonetic'}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setEditorMode((prev) => !prev)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                      editorMode
                        ? 'border-sky-600 bg-sky-600 text-white hover:bg-sky-700 dark:border-sky-500 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:bg-neutral-800'
                    }`}
                  >
                    {editorMode ? 'Editor Mode' : 'Viewer Mode'}
                  </button>

                  <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-neutral-800">
                    {(
                      [
                        ['auto', Monitor, 'Auto'],
                        ['light', Sun, 'Light'],
                        ['dark', Moon, 'Dark'],
                      ] as const
                    ).map(([mode, Icon, label]) => (
                      <button
                        key={mode}
                        type="button"
                        title={`Theme: ${label}`}
                        onClick={() => setThemeMode(mode)}
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                          themeMode === mode
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-900 dark:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {notice && (
                <div
                  className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                    notice.kind === 'error'
                      ? 'bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
                      : 'bg-sky-50 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200'
                  }`}
                >
                  {notice.text}
                </div>
              )}
            </div>

            {/* Responsive Studio Body */}
            {(() => {
              const keyboardBlock = (
                <KeyboardGrid
                  doc={doc}
                  activeLayer={activeLayer}
                  selectedKey={selectedKey}
                  pressedKeys={pressedKeys}
                  phoneticMode={isPhonetic}
                  preventFocusSteal={previewFocused || editorMode}
                  onKeyClick={handleKeyClick}
                  onCycleLayer={handleCycleLayer}
                />
              );

              const viewerInspectorBlock = !editorMode && !isPhonetic ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                  <span className="font-bengali text-sm font-medium text-slate-800 dark:text-neutral-100">
                    {viewerInspector}
                  </span>
                  <span className="text-slate-500 dark:text-neutral-400">
                    {doc.meta.name || 'Untitled'} · v{doc.meta.version || '1.0.0'}
                  </span>
                </div>
              ) : null;

              const advancedTabsBlock = editorMode && !isPhonetic ? (
                <AdvancedTabsPanel
                  doc={doc}
                  issues={issues}
                  openSequencesSignal={openSequencesSignal}
                  onAddSequence={(seq) =>
                    setDoc((prev) => ({ ...prev, sequences: [...prev.sequences, seq] }))
                  }
                  onUpdateSequence={(idx, patch) =>
                    setDoc((prev) => ({
                      ...prev,
                      sequences: prev.sequences.map((s, i) =>
                        i === idx ? { ...s, ...patch } : s
                      ),
                    }))
                  }
                  onDeleteSequence={(idx) =>
                    setDoc((prev) => ({
                      ...prev,
                      sequences: prev.sequences.filter((_, i) => i !== idx),
                    }))
                  }
                  onUpdateBehaviors={(patch) =>
                    setDoc((prev) => ({
                      ...prev,
                      behaviors: { ...prev.behaviors, ...patch },
                    }))
                  }
                  onUpdateTriggers={(patch) =>
                    setDoc((prev) => ({
                      ...prev,
                      trigger_keys: { ...prev.trigger_keys, ...patch },
                    }))
                  }
                  onUpdateMeta={(patch) =>
                    setDoc((prev) => ({
                      ...prev,
                      meta: { ...prev.meta, ...patch },
                    }))
                  }
                />
              ) : null;

              const updatePhonetic = (patch: Partial<LayoutDocument['phonetic']>) =>
                setDoc((prev) => ({
                  ...prev,
                  phonetic: { ...prev.phonetic, ...patch },
                }));

              const phoneticPanelBlock = (
                <PhoneticPanel
                  doc={doc}
                  issues={issues}
                  readOnly={!editorMode}
                  onUpdatePhonetic={updatePhonetic}
                  onUpdateMeta={(patch) =>
                    setDoc((prev) => ({
                      ...prev,
                      meta: { ...prev.meta, ...patch },
                    }))
                  }
                />
              );

              const phoneticRulesBlock = (
                <PhoneticRulesPanel
                  doc={doc}
                  readOnly={!editorMode}
                  onUpdatePhonetic={updatePhonetic}
                />
              );

              const sidebarBlock = !isPhonetic ? (
                <EditorSidebar
                  doc={doc}
                  selectedKey={selectedKey}
                  activeLayer={activeLayer}
                  focusedLayer={focusedLayer}
                  autoFocusRequest={autoFocusRequest}
                  readOnly={!editorMode}
                  onSetFocusedLayer={setFocusedLayer}
                  onUpdateKeyLayer={updateKeyLayer}
                />
              ) : null;

              const livePreviewBlock = (
                <LivePreview
                  doc={doc}
                  text={previewText}
                  cursorTarget={cursorTarget}
                  textareaRef={previewTextareaRef}
                  lastCodepoint={lastCodepoint}
                  linkArmed={linkArmed}
                  phoneticMode={isPhonetic}
                  rawBuffer={phoneticRawBuffer}
                  isFocused={previewFocused}
                  onFocusChange={setPreviewFocused}
                  onSimulatorKey={handleSimulatorKey}
                  onPhoneticKey={handlePhoneticKey}
                  onDirectTextChange={handleDirectTextChange}
                  onClear={() => {
                    engineRef.current.clear();
                    phoneticSessionRef.current.clear();
                    setPreviewText('');
                    setPhoneticRawBuffer('');
                    setCursorTarget((prev) => ({ pos: 0, version: (prev?.version ?? 0) + 1 }));
                    setLastCodepoint('');
                    setLinkArmed(false);
                  }}
                />
              );

              if (isPhonetic) {
                if (isDesktop) {
                  return (
                    <div className="flex flex-row items-start gap-3">
                      <div className="min-w-0 flex-1 space-y-2.5">
                        {keyboardBlock}
                        {phoneticRulesBlock}
                        {livePreviewBlock}
                      </div>
                      <div className="w-[360px] shrink-0">{phoneticPanelBlock}</div>
                    </div>
                  );
                }
                return (
                  <div className="flex flex-col gap-2.5">
                    {keyboardBlock}
                    {phoneticRulesBlock}
                    {phoneticPanelBlock}
                    {livePreviewBlock}
                  </div>
                );
              }

              if (isDesktop) {
                return (
                  <div className="flex flex-row items-start gap-3">
                    <div className="min-w-0 flex-1 space-y-2.5">
                      {keyboardBlock}
                      {viewerInspectorBlock}
                      {advancedTabsBlock}
                    </div>
                    <div className="flex w-[360px] shrink-0 flex-col gap-2.5">
                      {sidebarBlock}
                      {livePreviewBlock}
                    </div>
                  </div>
                );
              }

              return (
                <div className="flex flex-col gap-2.5">
                  {keyboardBlock}
                  {sidebarBlock}
                  {viewerInspectorBlock}
                  {advancedTabsBlock}
                  {livePreviewBlock}
                </div>
              );
            })()}
          </>
        )}
      </main>
    </div>
  );
}
