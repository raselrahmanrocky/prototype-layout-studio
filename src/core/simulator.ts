import { strokeTokenToCompactChar, compactCharToStrokeToken } from './bornoJson';
import type { KeyLayer, KeySequence, LayoutDocument } from './schema';

const HASANTA = '\u09CD';
const CHANDRABINDU = '\u0981';
const RA = '\u09B0';
const AA_KAAR = '\u09BE';
const E_KAAR = '\u09C7';
const OI_KAAR = '\u09C8';
const O_KAAR = '\u09CB';
const AU_KAAR = '\u09CC';
const AU_LENGTH_MARK = '\u09D7';
const I_KAAR = '\u09BF';

const BENGALI_CHAR_RE = /[\u0980-\u09FF]/;
const REGEX_SYNTAX_CHARS = new Set([
  '(',
  ')',
  '[',
  ']',
  '.',
  '*',
  '+',
  '?',
  '^',
  '$',
  '|',
  '{',
  '}',
  '-',
  ':',
  '=',
  '<',
  '>',
  '!',
]);

export interface EngineStepResult {
  text: string;
  lastOutput: string;
  codepoints: string;
  activeLayer: KeyLayer;
  linkArmed: boolean;
  pendingPreVowel: string | null;
}

interface HistoryEntry {
  strokeToken: string;
  emittedLenChars: number;
}

interface WordStroke {
  strokeToken: string;
  compactKey: string | null;
  directValue: string | null;
}

function isPreBaseVowel(ch: string): boolean {
  return ch === I_KAAR || ch === E_KAAR || ch === OI_KAAR;
}

function isBengaliConsonant(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (
    (code >= 0x0995 && code <= 0x09b9) ||
    code === 0x09dc ||
    code === 0x09dd ||
    code === 0x09df ||
    code === 0x09ce
  );
}

function isVowelSignOrMark(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (
    (code >= 0x09be && code <= 0x09cc) ||
    code === 0x09d7 ||
    code === 0x0982 ||
    code === 0x0983
  );
}

function formatStrokeToken(keyCode: string, shift: boolean, altgr: boolean): string {
  if (shift && altgr) return `Shift+AltGr+${keyCode}`;
  if (altgr) return `AltGr+${keyCode}`;
  if (shift) return `Shift+${keyCode}`;
  return keyCode;
}

function extractRegexKeyChars(pattern: string): Set<string> {
  const chars = new Set<string>();
  let inQuantifier = false;
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '\\' && i + 1 < pattern.length) {
      const next = pattern[i + 1];
      i += 1;
      if (next === 'u' && i + 4 < pattern.length) {
        i += 4;
        continue;
      }
      if (next === 'x' && i + 2 < pattern.length) {
        i += 2;
        continue;
      }
      if (!/[dDwWsSbBnrtfvu0pP]/.test(next)) {
        const token = compactCharToStrokeToken(next);
        if (token !== next || /^[a-zA-Z0-9]$/.test(next)) {
          chars.add(next);
        }
      }
      continue;
    }
    if (ch === '$' && i + 1 < pattern.length && /[0-9]/.test(pattern[i + 1])) {
      i += 1;
      continue;
    }
    if (ch === '{') {
      inQuantifier = true;
      continue;
    }
    if (ch === '}') {
      inQuantifier = false;
      continue;
    }
    if (inQuantifier) continue;
    if (REGEX_SYNTAX_CHARS.has(ch)) continue;
    if (ch.charCodeAt(0) < 0x80) {
      chars.add(ch);
    }
  }
  return chars;
}

function safeRegexOutput(pattern: string, output: string): string {
  return pattern.includes('(') ? output : output.replace(/\$\d/g, '');
}

function applyRegexRule(input: string, pattern: string, output: string, globalMode: boolean): string {
  try {
    const targetPattern = globalMode
      ? pattern
      : pattern.endsWith('$')
        ? pattern
        : `${pattern}$`;
    const re = new RegExp(targetPattern, globalMode ? 'g' : '');
    if (re.test(input)) {
      re.lastIndex = 0;
      return input.replace(re, safeRegexOutput(pattern, output));
    }
  } catch {
    // Ignore invalid user regex during live typing
  }
  return input;
}

function splitWordContext(prefix: string): { base: string; carry: string } {
  const chars = Array.from(prefix);
  let cut = chars.length;
  while (cut > 0 && !/\s/.test(chars[cut - 1])) {
    cut -= 1;
  }
  return {
    base: chars.slice(0, cut).join(''),
    carry: chars.slice(cut).join(''),
  };
}

export class SimulatorEngine {
  private doc: LayoutDocument;
  private buffer = '';
  private suffix = '';
  private pendingPreVowel: string | null = null;
  private linkArmed = false;
  private history: HistoryEntry[] = [];
  private lastCursorPos = 0;

  // Hybrid Borno regex word tracking
  private wordBaseBuffer = '';
  private wordCarryPrefix = '';
  private wordStrokes: WordStroke[] = [];

  constructor(doc: LayoutDocument) {
    this.doc = doc;
  }

  updateDocument(doc: LayoutDocument) {
    this.doc = doc;
    this.linkArmed = false;
  }

  clear() {
    this.buffer = '';
    this.suffix = '';
    this.pendingPreVowel = null;
    this.linkArmed = false;
    this.history = [];
    this.lastCursorPos = 0;
    this.wordBaseBuffer = '';
    this.wordCarryPrefix = '';
    this.wordStrokes = [];
  }

  getPrefixText(): string {
    return this.pendingPreVowel ? `${this.buffer}${this.pendingPreVowel}` : this.buffer;
  }

  getText(): string {
    return `${this.getPrefixText()}${this.suffix}`;
  }

  getCursorPos(): number {
    return this.getPrefixText().length;
  }

  isLinkArmed(): boolean {
    return this.linkArmed;
  }

  syncText(newText: string, cursorPos = newText.length) {
    const clamped = Math.max(0, Math.min(cursorPos, newText.length));
    this.buffer = newText.slice(0, clamped);
    this.suffix = newText.slice(clamped);
    this.pendingPreVowel = null;
    this.linkArmed = false;
    this.history = [];
    this.lastCursorPos = clamped;
    const { base, carry } = splitWordContext(this.buffer);
    this.wordBaseBuffer = base;
    this.wordCarryPrefix = carry;
    this.wordStrokes = [];
  }

  processKeyAtRange(
    fullText: string,
    selStart: number,
    selEnd: number,
    keyCode: string,
    shift: boolean,
    altgr: boolean
  ): EngineStepResult & { cursorPos: number } {
    const start = Math.max(0, Math.min(selStart, fullText.length));
    const end = Math.max(start, Math.min(selEnd, fullText.length));

    if (start !== end) {
      this.syncText(fullText.slice(0, start) + fullText.slice(end), start);
      if (keyCode === 'Backspace' || keyCode === 'Delete') {
        return { ...this.buildResult('', 'normal'), cursorPos: this.getCursorPos() };
      }
    } else {
      if (fullText !== this.getText() || start !== this.lastCursorPos) {
        this.syncText(fullText, start);
      }

      if (keyCode === 'Delete') {
        this.linkArmed = false;
        const suffixChars = Array.from(this.suffix);
        if (suffixChars.length > 0) {
          suffixChars.shift();
          this.suffix = suffixChars.join('');
        }
        this.lastCursorPos = this.getCursorPos();
        return { ...this.buildResult('', 'normal'), cursorPos: this.lastCursorPos };
      }
    }

    const res = this.processKey(keyCode, shift, altgr);
    this.lastCursorPos = this.getCursorPos();
    return { ...res, cursorPos: this.lastCursorPos };
  }

  processKey(keyCode: string, shift: boolean, altgr: boolean): EngineStepResult {
    if (keyCode === 'Backspace') {
      this.handleBackspace();
      return this.buildResult('', 'normal');
    }

    if (keyCode === 'Space') {
      this.flushPendingPreVowel();
      this.linkArmed = false;
      this.buffer += ' ';
      this.history.push({ strokeToken: 'Space', emittedLenChars: 1 });
      this.wordBaseBuffer = this.buffer;
      this.wordCarryPrefix = '';
      this.wordStrokes = [];
      return this.buildResult(' ', 'normal');
    }

    if (keyCode === 'Enter') {
      this.flushPendingPreVowel();
      this.linkArmed = false;
      this.buffer += '\n';
      this.history.push({ strokeToken: 'Enter', emittedLenChars: 1 });
      this.wordBaseBuffer = this.buffer;
      this.wordCarryPrefix = '';
      this.wordStrokes = [];
      return this.buildResult('\n', 'normal');
    }

    if (this.hasHybridBornoRegexes()) {
      return this.processKeyBornoHybrid(keyCode, shift, altgr);
    }

    const isLinkKey = Boolean(this.doc.behaviors.link_key) && keyCode === this.doc.behaviors.link_key;

    if (isLinkKey && !this.linkArmed && !altgr && !shift) {
      this.linkArmed = true;
      return this.buildResult('', 'altgr');
    }

    const { value: resolved, layer: activeLayer } = this.resolveMapping(keyCode, shift, altgr);
    const strokeToken = formatStrokeToken(keyCode, shift, altgr);

    if (this.linkArmed) {
      this.linkArmed = false;

      if (isLinkKey && !shift) {
        const linkChar = this.doc.keymap[keyCode]?.normal ?? '';
        const beforeLen = Array.from(this.buffer).length;
        this.emitMappedStr(linkChar);
        const afterLen = Array.from(this.buffer).length;
        this.history.push({
          strokeToken: keyCode,
          emittedLenChars: Math.max(0, afterLen - beforeLen),
        });
        this.applySequences();
        this.applyOrthographicRules();
        this.syncWordTailFromBuffer();
        return this.buildResult(linkChar, 'normal');
      }

      const targetMapping = this.doc.keymap[keyCode];
      const unifiedLinkVal = targetMapping
        ? shift
          ? targetMapping.shift_altgr || targetMapping.link_shift || ''
          : targetMapping.altgr || targetMapping.link_normal || ''
        : '';

      if (!unifiedLinkVal) {
        const linkNormal = this.doc.keymap[this.doc.behaviors.link_key]?.normal ?? '';
        const fallbackLayer: KeyLayer = shift ? 'shift' : 'normal';
        const targetCh = targetMapping ? targetMapping[fallbackLayer] : '';

        const beforeLen = Array.from(this.buffer).length;
        this.emitMappedStr(linkNormal);
        this.history.push({
          strokeToken: this.doc.behaviors.link_key,
          emittedLenChars: Math.max(0, Array.from(this.buffer).length - beforeLen),
        });

        const beforeTarget = Array.from(this.buffer).length;
        this.emitMappedStr(targetCh);
        this.history.push({
          strokeToken,
          emittedLenChars: Math.max(0, Array.from(this.buffer).length - beforeTarget),
        });

        this.applySequences();
        this.applyOrthographicRules();
        this.syncWordTailFromBuffer();
        return this.buildResult(`${linkNormal}${targetCh}`, fallbackLayer);
      }
    }

    const beforeLen = Array.from(this.buffer).length;
    this.emitMappedStr(resolved);
    const afterLen = Array.from(this.buffer).length;
    this.history.push({
      strokeToken,
      emittedLenChars: Math.max(0, afterLen - beforeLen),
    });

    this.applySequences();
    this.applyOrthographicRules();
    this.syncWordTailFromBuffer();

    return this.buildResult(resolved, activeLayer);
  }

  private hasHybridBornoRegexes(): boolean {
    for (const seq of this.doc.sequences) {
      if (!seq.enabled || !seq.is_regex || !seq.pattern) continue;
      if (extractRegexKeyChars(seq.pattern).size > 0) {
        return true;
      }
    }
    return false;
  }

  private processKeyBornoHybrid(keyCode: string, shift: boolean, altgr: boolean): EngineStepResult {
    const isLinkKey = Boolean(this.doc.behaviors.link_key) && keyCode === this.doc.behaviors.link_key;

    if (isLinkKey && !this.linkArmed && !altgr && !shift) {
      this.linkArmed = true;
      return this.buildResult('', 'altgr');
    }

    const strokeToken = formatStrokeToken(keyCode, shift, altgr);
    let activeLayer: KeyLayer = 'normal';
    let lastOut = '';

    if (this.linkArmed) {
      this.linkArmed = false;

      if (isLinkKey && !shift) {
        const linkCompact = strokeTokenToCompactChar(keyCode);
        this.wordStrokes.push({
          strokeToken: keyCode,
          compactKey: linkCompact || null,
          directValue: null,
        });
        this.wordStrokes.push({
          strokeToken: keyCode,
          compactKey: linkCompact || null,
          directValue: null,
        });
        activeLayer = 'normal';
        lastOut = this.doc.keymap[keyCode]?.normal ?? '';
      } else {
        const targetMapping = this.doc.keymap[keyCode];
        const linkVal = targetMapping
          ? shift
            ? targetMapping.shift_altgr || targetMapping.link_shift || ''
            : targetMapping.altgr || targetMapping.link_normal || ''
          : '';

        if (linkVal) {
          this.wordStrokes.push({
            strokeToken: formatStrokeToken(keyCode, shift, true),
            compactKey: null,
            directValue: linkVal,
          });
          activeLayer = shift ? 'shift_altgr' : 'altgr';
          lastOut = linkVal;
        } else {
          const linkKeyCode = this.doc.behaviors.link_key;
          const linkCompact = strokeTokenToCompactChar(linkKeyCode);
          this.wordStrokes.push({
            strokeToken: linkKeyCode,
            compactKey: linkCompact || null,
            directValue: null,
          });
          const compact = strokeTokenToCompactChar(formatStrokeToken(keyCode, shift, false));
          this.wordStrokes.push({
            strokeToken: formatStrokeToken(keyCode, shift, false),
            compactKey: compact || null,
            directValue: null,
          });
          activeLayer = shift ? 'shift' : 'normal';
          lastOut = `${this.doc.keymap[linkKeyCode]?.normal ?? ''}${
            this.resolveSingleStroke(keyCode, shift, false)
          }`;
        }
      }
    } else if (altgr) {
      const { value, layer } = this.resolveMapping(keyCode, shift, true);
      this.wordStrokes.push({
        strokeToken,
        compactKey: null,
        directValue: value,
      });
      activeLayer = layer;
      lastOut = value;
    } else {
      activeLayer = shift ? 'shift' : 'normal';
      const compact = strokeTokenToCompactChar(strokeToken);
      this.wordStrokes.push({
        strokeToken,
        compactKey: compact || null,
        directValue: null,
      });
      lastOut = this.resolveSingleStroke(keyCode, shift, false);
    }

    const evaluatedWord = this.evaluateBornoWord();
    this.pendingPreVowel = null;
    this.buffer = `${this.wordBaseBuffer}${evaluatedWord}`;
    return this.buildResult(lastOut || evaluatedWord.slice(-1), activeLayer);
  }

  private resolveSingleStroke(keyCode: string, shift: boolean, altgr: boolean): string {
    return this.resolveMapping(keyCode, shift, altgr).value;
  }

  private strokeTokenToCodeAndShift(strokeToken: string): { keyCode: string; shift: boolean } {
    if (strokeToken.startsWith('Shift+')) {
      return { keyCode: strokeToken.slice(6), shift: true };
    }
    return { keyCode: strokeToken, shift: false };
  }

  private evaluateBornoWord(): string {
    // Identify ASCII trigger chars referenced by mixed Bangla+ASCII regex rules
    const mixedDeferredChars = new Set<string>();
    const pureAsciiRegexes: KeySequence[] = [];
    const mixedOrBanglaRegexes: KeySequence[] = [];
    const pureBanglaRegexes: KeySequence[] = [];

    for (const seq of this.doc.sequences) {
      if (!seq.enabled || !seq.is_regex || !seq.pattern) continue;
      const hasBengali = BENGALI_CHAR_RE.test(seq.pattern);
      const asciiChars = extractRegexKeyChars(seq.pattern);
      if (!hasBengali && asciiChars.size > 0) {
        pureAsciiRegexes.push(seq);
      } else {
        mixedOrBanglaRegexes.push(seq);
        if (hasBengali && asciiChars.size > 0) {
          for (const ch of asciiChars) mixedDeferredChars.add(ch);
        } else if (hasBengali && asciiChars.size === 0) {
          pureBanglaRegexes.push(seq);
        }
      }
    }

    // Track tokens as raw segments or resolved segments
    interface EvalSegment {
      rawChar: string | null;
      text: string;
      deferred?: { keyCode: string; shift: boolean };
    }

    const segments: EvalSegment[] = [];
    const strokes = this.wordStrokes;
    let i = 0;

    while (i < strokes.length) {
      // 1. Check non-regex KeySequence rules (longest match first)
      let bestSeq: KeySequence | null = null;
      for (const seq of this.doc.sequences) {
        if (!seq.enabled || seq.is_regex || seq.keys.length === 0) continue;
        if (i + seq.keys.length <= strokes.length) {
          const matches = seq.keys.every((k, offset) => strokes[i + offset].strokeToken === k);
          if (matches && (!bestSeq || seq.keys.length > bestSeq.keys.length)) {
            bestSeq = seq;
          }
        }
      }

      if (bestSeq) {
        segments.push({ rawChar: null, text: bestSeq.output });
        i += bestSeq.keys.length;
        continue;
      }

      const st = strokes[i];

      // 2. If direct AltGr / Link-resolved stroke
      if (st.directValue !== null) {
        segments.push({ rawChar: null, text: st.directValue });
        i += 1;
        continue;
      }

      const { keyCode, shift } = this.strokeTokenToCodeAndShift(st.strokeToken);
      const compact = st.compactKey;

      segments.push({
        rawChar: compact,
        text: '',
        deferred: { keyCode, shift },
      });
      i += 1;
    }

    // Run pure-ASCII regex rules on contiguous raw-char segments (e.g., `gg` with is_regex=true)
    if (pureAsciiRegexes.length > 0) {
      let rawStream = '';
      const rawMap: { segIdx: number; offset: number }[] = [];
      for (let idx = 0; idx < segments.length; idx++) {
        const seg = segments[idx];
        if (seg.rawChar && seg.rawChar.length === 1) {
          rawMap.push({ segIdx: idx, offset: rawStream.length });
          rawStream += seg.rawChar;
        }
      }
      if (rawStream) {
        let updatedRaw = rawStream;
        for (const seq of pureAsciiRegexes) {
          updatedRaw = applyRegexRule(updatedRaw, seq.pattern, seq.output, true);
        }
        if (updatedRaw !== rawStream) {
          // Re-run only if pure-ASCII regex actually transformed raw stream:
          // splice transformed result into segments cleanly when whole raw segment run matched
          const newSegments: EvalSegment[] = [];
          let pos = 0;
          while (pos < segments.length) {
            if (!segments[pos].rawChar) {
              newSegments.push(segments[pos]);
              pos += 1;
              continue;
            }
            let runEnd = pos;
            let runStr = '';
            while (runEnd < segments.length && segments[runEnd].rawChar) {
              runStr += segments[runEnd].rawChar;
              runEnd += 1;
            }
            let replaced = runStr;
            for (const seq of pureAsciiRegexes) {
              replaced = applyRegexRule(replaced, seq.pattern, seq.output, true);
            }
            if (replaced === runStr) {
              for (let k = pos; k < runEnd; k++) newSegments.push(segments[k]);
            } else {
              for (const ch of Array.from(replaced)) {
                const isDeferred = mixedDeferredChars.has(ch);
                if (isDeferred) {
                  const tok = compactCharToStrokeToken(ch);
                  const parsed = this.strokeTokenToCodeAndShift(tok);
                  newSegments.push({ rawChar: ch, text: '', deferred: parsed });
                } else {
                  const tok = compactCharToStrokeToken(ch);
                  const parsed = this.strokeTokenToCodeAndShift(tok);
                  const mapped =
                    tok !== ch || /^[a-zA-Z0-9]$/.test(ch)
                      ? this.resolveSingleStroke(parsed.keyCode, parsed.shift, false)
                      : ch;
                  newSegments.push({ rawChar: null, text: mapped || ch });
                }
              }
            }
            pos = runEnd;
          }
          segments.splice(0, segments.length, ...newSegments);
        }
      }
    }

    // 3. Convert non-deferred single strokes immediately; leave mixed-regex trigger chars raw
    const deferredTokenMap = new Map<string, string>();
    let assembled = this.wordCarryPrefix;

    for (const seg of segments) {
      if (!seg.deferred) {
        assembled += seg.text;
        continue;
      }
      const ch = seg.rawChar;
      if (ch && mixedDeferredChars.has(ch)) {
        if (!deferredTokenMap.has(ch)) {
          deferredTokenMap.set(
            ch,
            this.resolveSingleStroke(seg.deferred.keyCode, seg.deferred.shift, false)
          );
        }
        assembled += ch;
      } else {
        assembled += this.resolveSingleStroke(seg.deferred.keyCode, seg.deferred.shift, false);
      }
    }

    // 4. Run mixed Bangla+ASCII regexes & pure-Bangla regexes in order
    for (const seq of mixedOrBanglaRegexes) {
      assembled = applyRegexRule(assembled, seq.pattern, seq.output, true);
    }

    // 5. Resolve any remaining unconsumed deferred ASCII tokens to their Bangla mappings
    if (deferredTokenMap.size > 0) {
      for (const [rawCh, mapped] of deferredTokenMap.entries()) {
        if (assembled.includes(rawCh)) {
          assembled = assembled.split(rawCh).join(mapped);
        }
      }
    }

    // 6. Re-run purely-Bangla regexes (in case step 5 exposed a vowel sign like `া` for `ঁ([া])`)
    for (const seq of pureBanglaRegexes) {
      assembled = applyRegexRule(assembled, seq.pattern, seq.output, true);
    }

    // 7. Apply enabled orthographic behaviors
    const savedBuffer = this.buffer;
    this.buffer = assembled;
    if (this.doc.behaviors.pre_base_vowel_reordering) {
      // Reorder trailing <pre-base vowel><consonant cluster> when not already placed by a regex
      this.buffer = this.buffer.replace(
        /([\u09BF\u09C7\u09C8])([\u0995-\u09B9\u09DC\u09DD\u09DF\u09CE](?:\u09CD[\u0995-\u09B9\u09DC\u09DD\u09DF\u09CE])*)/g,
        '$2$1'
      );
    }
    this.applyOrthographicRules();
    const finalWord = this.buffer;
    this.buffer = savedBuffer;

    return finalWord;
  }

  private syncWordTailFromBuffer() {
    const { base, carry } = splitWordContext(this.buffer);
    this.wordBaseBuffer = base;
    this.wordCarryPrefix = carry;
  }

  private resolveMapping(keyCode: string, shift: boolean, altgr: boolean): { value: string; layer: KeyLayer } {
    const mapping = this.doc.keymap[keyCode];

    if (this.linkArmed && mapping) {
      if (shift) {
        const val = mapping.shift_altgr || mapping.link_shift || '';
        if (val) return { value: val, layer: 'shift_altgr' };
        return { value: mapping.shift ?? '', layer: 'shift' };
      }
      const val = mapping.altgr || mapping.link_normal || '';
      if (val) return { value: val, layer: 'altgr' };
      return { value: mapping.normal ?? '', layer: 'normal' };
    }

    let layer: KeyLayer = 'normal';
    if (altgr && shift) {
      layer = 'shift_altgr';
    } else if (altgr) {
      layer = 'altgr';
    } else if (shift) {
      layer = 'shift';
    }

    const mappedVal = mapping?.[layer] ?? '';
    if (mappedVal) {
      return { value: mappedVal, layer };
    }

    if (!altgr) {
      const stroke = formatStrokeToken(keyCode, shift, false);
      const t = this.doc.trigger_keys;
      if (t.e_kaar === stroke) return { value: '\u09C7', layer };
      if (t.i_kaar === stroke) return { value: '\u09BF', layer };
      if (t.oi_kaar === stroke) return { value: '\u09C8', layer };
      if (t.aa_kaar === stroke) return { value: '\u09BE', layer };
      if (t.au_kaar === stroke) return { value: '\u09CC', layer };
      if (t.reph === stroke) return { value: '\u09B0\u09CD', layer };
      if (t.hasanta === stroke) return { value: '\u09CD', layer };
    }

    return { value: '', layer };
  }

  private emitMappedStr(str: string) {
    if (!str) return;
    for (const ch of Array.from(str)) {
      if (this.doc.behaviors.pre_base_vowel_reordering && isPreBaseVowel(ch)) {
        if (this.pendingPreVowel) {
          this.buffer += this.pendingPreVowel;
        }
        this.pendingPreVowel = ch;
        continue;
      }

      this.buffer += ch;

      if (this.pendingPreVowel) {
        const pv = this.pendingPreVowel;
        if (isBengaliConsonant(ch)) {
          this.buffer += pv;
          this.pendingPreVowel = null;
        } else if (ch !== HASANTA) {
          const chars = Array.from(this.buffer);
          chars.pop();
          chars.push(pv, ch);
          this.buffer = chars.join('');
          this.pendingPreVowel = null;
        }
      } else if (this.doc.behaviors.pre_base_vowel_reordering && isBengaliConsonant(ch)) {
        this.shiftPreBaseVowelAcrossConjunct();
      }
    }
  }

  private shiftPreBaseVowelAcrossConjunct() {
    const chars = Array.from(this.buffer);
    const len = chars.length;
    if (len >= 4) {
      const cLast = chars[len - 1];
      const hasanta = chars[len - 2];
      const pv = chars[len - 3];
      const cPrev = chars[len - 4];
      if (
        isBengaliConsonant(cLast) &&
        hasanta === HASANTA &&
        isPreBaseVowel(pv) &&
        isBengaliConsonant(cPrev)
      ) {
        chars[len - 3] = HASANTA;
        chars[len - 2] = cLast;
        chars[len - 1] = pv;
        this.buffer = chars.join('');
      }
    }
  }

  private flushPendingPreVowel() {
    if (this.pendingPreVowel) {
      this.buffer += this.pendingPreVowel;
      this.pendingPreVowel = null;
    }
  }

  private applySequences() {
    let bestMatch: KeySequence | null = null;
    for (const seq of this.doc.sequences) {
      if (!seq.enabled || seq.is_regex || seq.keys.length === 0) continue;
      if (this.history.length >= seq.keys.length) {
        const slice = this.history.slice(this.history.length - seq.keys.length);
        const matches = slice.every((h, idx) => h.strokeToken === seq.keys[idx]);
        if (matches && (!bestMatch || seq.keys.length > bestMatch.keys.length)) {
          bestMatch = seq;
        }
      }
    }

    if (bestMatch) {
      const seqLen = bestMatch.keys.length;
      const charsToRemove = this.history
        .slice(this.history.length - seqLen)
        .reduce((acc, item) => acc + item.emittedLenChars, 0);
      const bufChars = Array.from(this.buffer);
      const keepLen = Math.max(0, bufChars.length - charsToRemove);
      this.buffer = bufChars.slice(0, keepLen).join('') + bestMatch.output;

      this.history.splice(this.history.length - seqLen, seqLen, {
        strokeToken: `SEQ:${bestMatch.keys.join('+')}`,
        emittedLenChars: Array.from(bestMatch.output).length,
      });
    }

    for (const seq of this.doc.sequences) {
      if (!seq.enabled || !seq.is_regex || !seq.pattern) continue;
      this.buffer = applyRegexRule(this.buffer, seq.pattern, seq.output, false);
    }
  }

  private applyOrthographicRules() {
    if (this.doc.behaviors.compound_vowels) {
      if (this.buffer.endsWith(`${E_KAAR}${AA_KAAR}`)) {
        this.popChars(2);
        this.buffer += O_KAAR;
      } else if (this.buffer.endsWith(`${E_KAAR}${AU_LENGTH_MARK}`)) {
        this.popChars(2);
        this.buffer += AU_KAAR;
      }
    }

    if (this.doc.behaviors.vowel_composition && this.buffer.endsWith(`\u0985${AA_KAAR}`)) {
      this.popChars(2);
      this.buffer += '\u0986';
    }

    if (this.doc.behaviors.reph_rule) {
      const chars = Array.from(this.buffer);
      const len = chars.length;
      if (len >= 3 && chars[len - 2] === RA && chars[len - 1] === HASANTA) {
        let clusterStart = len - 2;
        if (clusterStart > 0 && isBengaliConsonant(chars[clusterStart - 1])) {
          clusterStart -= 1;
          while (
            clusterStart >= 2 &&
            chars[clusterStart - 1] === HASANTA &&
            isBengaliConsonant(chars[clusterStart - 2])
          ) {
            clusterStart -= 2;
          }
          chars.pop();
          chars.pop();
          chars.splice(clusterStart, 0, RA, HASANTA);
          this.buffer = chars.join('');
        }
      }
    }

    if (this.doc.behaviors.chandrabindu_fix) {
      const chars = Array.from(this.buffer);
      const len = chars.length;
      if (len >= 2 && chars[len - 2] === CHANDRABINDU && isVowelSignOrMark(chars[len - 1])) {
        const tmp = chars[len - 2];
        chars[len - 2] = chars[len - 1];
        chars[len - 1] = tmp;
        this.buffer = chars.join('');
      }
    }
  }

  private handleBackspace() {
    this.linkArmed = false;
    if (this.pendingPreVowel) {
      this.pendingPreVowel = null;
      return;
    }
    const chars = Array.from(this.buffer);
    if (chars.length > 0) {
      chars.pop();
      this.buffer = chars.join('');
    }
    const last = this.history[this.history.length - 1];
    if (last) {
      if (last.emittedLenChars > 1) {
        last.emittedLenChars -= 1;
      } else {
        this.history.pop();
      }
    }
    const { base, carry } = splitWordContext(this.buffer);
    this.wordBaseBuffer = base;
    this.wordCarryPrefix = carry;
    this.wordStrokes = [];
  }

  private popChars(count: number) {
    const chars = Array.from(this.buffer);
    chars.splice(Math.max(0, chars.length - count), count);
    this.buffer = chars.join('');
  }

  private buildResult(lastOutput: string, activeLayer: KeyLayer): EngineStepResult {
    const codepoints = Array.from(lastOutput)
      .map((c) => `U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)
      .join(' ');
    return {
      text: this.getText(),
      lastOutput,
      codepoints,
      activeLayer,
      linkArmed: this.linkArmed,
      pendingPreVowel: this.pendingPreVowel,
    };
  }
}
