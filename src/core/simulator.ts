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

export class SimulatorEngine {
  private doc: LayoutDocument;
  private buffer = '';
  private suffix = '';
  private pendingPreVowel: string | null = null;
  private linkArmed = false;
  private history: HistoryEntry[] = [];
  private lastCursorPos = 0;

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
      this.buffer = fullText.slice(0, start);
      this.suffix = fullText.slice(end);
      this.pendingPreVowel = null;
      this.linkArmed = false;
      this.history = [];
      this.lastCursorPos = start;

      if (keyCode === 'Backspace' || keyCode === 'Delete') {
        return { ...this.buildResult('', 'normal'), cursorPos: this.getCursorPos() };
      }
    } else {
      if (fullText !== this.getText() || start !== this.lastCursorPos) {
        this.buffer = fullText.slice(0, start);
        this.suffix = fullText.slice(start);
        this.pendingPreVowel = null;
        this.linkArmed = false;
        this.history = [];
        this.lastCursorPos = start;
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
      return this.buildResult(' ', 'normal');
    }

    if (keyCode === 'Enter') {
      this.flushPendingPreVowel();
      this.linkArmed = false;
      this.buffer += '\n';
      this.history.push({ strokeToken: 'Enter', emittedLenChars: 1 });
      return this.buildResult('\n', 'normal');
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

    return this.buildResult(resolved, activeLayer);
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
      try {
        const anchored = seq.pattern.endsWith('$') ? seq.pattern : `${seq.pattern}$`;
        const re = new RegExp(anchored);
        if (re.test(this.buffer)) {
          this.buffer = this.buffer.replace(re, seq.output);
        }
      } catch {
        // Ignore invalid user regex during live typing
      }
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
