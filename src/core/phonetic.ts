import type { PhoneticConfig, PhoneticRule } from './schema';

export type LengthColumn = 'pattern' | 'replacement';

export interface TesterStep {
  index: number;
  before: string;
  after: string;
}

interface CompiledRule {
  kind: 'regex' | 'literal';
  regex?: RegExp;
  literal?: string;
  replacement: string;
}

export function hasGroupRef(rep: string): boolean {
  let i = 0;
  while (i + 1 < rep.length) {
    if (rep[i] === '$') {
      const next = rep[i + 1];
      if (next === '$') {
        i += 2;
        continue;
      }
      if (next >= '1' && next <= '9') {
        return true;
      }
      if (next === '{') {
        const rest = rep.slice(i + 2);
        if (/^[1-9]\d*\}/.test(rest)) {
          return true;
        }
      }
    }
    i += 1;
  }
  return false;
}

export function hasBackslashGroupRef(rep: string): boolean {
  let i = 0;
  while (i + 1 < rep.length) {
    if (rep[i] === '\\') {
      const next = rep[i + 1];
      if (next === '\\') {
        i += 2;
        continue;
      }
      if (next >= '1' && next <= '9') {
        return true;
      }
    }
    i += 1;
  }
  return false;
}

export function patternCompileError(pattern: string): string | null {
  try {
    new RegExp(pattern, 'gu');
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

export function findDuplicatePatterns(rules: PhoneticRule[]): number[] {
  const seen = new Set<string>();
  const dups: number[] = [];
  rules.forEach((rule, idx) => {
    if (!rule.enabled || !rule.pattern) return;
    if (seen.has(rule.pattern)) {
      dups.push(idx);
    } else {
      seen.add(rule.pattern);
    }
  });
  return dups;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function unescapeDollars(rep: string): string {
  return rep.replace(/\$\$/g, '$');
}

function expandReplacement(rep: string, match: string, groups: Array<string | undefined>): string {
  let out = '';
  let i = 0;
  while (i < rep.length) {
    if (rep[i] === '$' && i + 1 < rep.length) {
      const next = rep[i + 1];
      if (next === '$') {
        out += '$';
        i += 2;
        continue;
      }
      if (next >= '0' && next <= '9') {
        const idx = Number(next);
        out += idx === 0 ? match : groups[idx - 1] ?? '';
        i += 2;
        continue;
      }
      if (next === '{') {
        const close = rep.indexOf('}', i + 2);
        if (close > i + 2) {
          const inner = rep.slice(i + 2, close);
          if (/^\d+$/.test(inner)) {
            const idx = Number(inner);
            out += idx === 0 ? match : groups[idx - 1] ?? '';
            i = close + 1;
            continue;
          }
        }
      }
    }
    out += rep[i];
    i += 1;
  }
  return out;
}

function applyLiteralAll(text: string, key: string, replacement: string): string {
  if (!key) return text;
  return text.split(key).join(replacement);
}

function applyCompiled(rule: CompiledRule, text: string): string {
  if (rule.kind === 'literal') {
    return applyLiteralAll(text, rule.literal ?? '', rule.replacement);
  }
  const re = rule.regex;
  if (!re) return text;
  try {
    re.lastIndex = 0;
    return text.replace(re, (match, ...args) => {
      // args: [...captureGroups, offset, wholeString, maybeNamedGroups]
      const tail = args[args.length - 1];
      const groupEnd = typeof tail === 'object' && tail !== null ? args.length - 3 : args.length - 2;
      const groups = args.slice(0, Math.max(0, groupEnd)) as Array<string | undefined>;
      return expandReplacement(rule.replacement, match, groups);
    });
  } catch {
    return applyLiteralAll(text, re.source, rule.replacement);
  }
}

function codePointLength(text: string): number {
  return Array.from(text).length;
}

function rangesOverlap(
  start: number,
  end: number,
  otherStart: number,
  otherEnd: number
): boolean {
  if (start === end) {
    return otherStart <= start && otherEnd > start;
  }
  return otherStart < end && otherEnd > start;
}

function laterRuleDominates(
  text: string,
  start: number,
  end: number,
  matchLength: number,
  later: CompiledRule[],
  laterStart = 0
): boolean {
  for (let ruleIndex = laterStart; ruleIndex < later.length; ruleIndex += 1) {
    const rule = later[ruleIndex];
    if (rule.kind === 'literal') {
      const key = rule.literal ?? '';
      if (!key || codePointLength(key) <= matchLength) continue;
      let search = 0;
      for (;;) {
        const pos = text.indexOf(key, search);
        if (pos === -1) break;
        if (rangesOverlap(start, end, pos, pos + key.length)) {
          return true;
        }
        search = pos + 1;
      }
      continue;
    }
    const re = rule.regex;
    if (!re) continue;
    re.lastIndex = 0;
    try {
      for (;;) {
        const m = re.exec(text);
        if (!m) break;
        if (
          codePointLength(m[0]) > matchLength &&
          rangesOverlap(start, end, m.index, m.index + m[0].length)
        ) {
          re.lastIndex = 0;
          return true;
        }
        if (m[0].length === 0) {
          const cp = text.codePointAt(re.lastIndex);
          re.lastIndex += cp !== undefined && cp > 0xffff ? 2 : 1;
        }
      }
    } catch {
      // Ignore runtime regex errors in lower-priority rules.
    }
    re.lastIndex = 0;
  }
  return false;
}

function applyLiteralWithLater(
  key: string,
  text: string,
  replacement: string,
  later: CompiledRule[],
  laterStart = 0
): string {
  if (!key) return text;
  if (laterStart >= later.length) {
    return applyLiteralAll(text, key, replacement);
  }
  const keyLength = codePointLength(key);
  let out = '';
  let lastEnd = 0;
  let search = 0;
  for (;;) {
    const start = text.indexOf(key, search);
    if (start === -1) break;
    const end = start + key.length;
    out += text.slice(lastEnd, start);
    if (laterRuleDominates(text, start, end, keyLength, later, laterStart)) {
      out += text.slice(start, end);
    } else {
      out += replacement;
    }
    lastEnd = end;
    search = end;
  }
  out += text.slice(lastEnd);
  return out;
}

function applyCompiledWithLater(
  rule: CompiledRule,
  text: string,
  later: CompiledRule[],
  laterStart = 0
): string {
  if (rule.kind === 'literal') {
    return applyLiteralWithLater(rule.literal ?? '', text, rule.replacement, later, laterStart);
  }
  const re = rule.regex;
  if (!re) return text;
  if (laterStart >= later.length) {
    return applyCompiled(rule, text);
  }
  try {
    re.lastIndex = 0;
    return text.replace(re, (match, ...args) => {
      const tail = args[args.length - 1];
      const groupEnd = typeof tail === 'object' && tail !== null ? args.length - 3 : args.length - 2;
      const offset = Number(args[groupEnd]);
      const groups = args.slice(0, Math.max(0, groupEnd)) as Array<string | undefined>;
      if (
        laterRuleDominates(
          text,
          offset,
          offset + match.length,
          codePointLength(match),
          later,
          laterStart
        )
      ) {
        return match;
      }
      return expandReplacement(rule.replacement, match, groups);
    });
  } catch {
    return applyLiteralAll(text, re.source, rule.replacement);
  }
}

function compareCodePoints(a: string, b: string): number {
  const ac = Array.from(a);
  const bc = Array.from(b);
  const length = Math.min(ac.length, bc.length);
  for (let i = 0; i < length; i += 1) {
    const diff = ac[i].codePointAt(0)! - bc[i].codePointAt(0)!;
    if (diff !== 0) return diff;
  }
  return ac.length - bc.length;
}

function compileRule(rule: PhoneticRule, idx: number, warnings: string[]): CompiledRule {
  try {
    const regex = new RegExp(rule.pattern, 'gu');
    return { kind: 'regex', regex, replacement: rule.replacement };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    warnings.push(
      `Rule #${idx + 1} pattern "${rule.pattern}" failed to compile (${msg}); using literal fallback.`
    );
    return { kind: 'literal', literal: rule.pattern, replacement: rule.replacement };
  }
}

function stripIgnore(input: string, ignoreChars: string[]): string {
  let out = input;
  for (const ch of ignoreChars) {
    if (ch) {
      out = out.split(ch).join('');
    }
  }
  return out;
}

function leadingDependentVowel(ordinary: string): { sign: number; rest: string } | null {
  const SIGNS: Array<[string, number]> = [
    ['OI', 0x09c8],
    ['OU', 0x09cc],
    ['a', 0x09be],
    ['A', 0x09be],
    ['i', 0x09bf],
    ['I', 0x09c0],
    ['u', 0x09c1],
    ['U', 0x09c2],
    ['e', 0x09c7],
    ['E', 0x09c7],
    ['o', 0],
    ['O', 0x09cb],
  ];
  for (const [key, sign] of SIGNS) {
    if (ordinary.startsWith(key)) {
      return { sign, rest: ordinary.slice(key.length) };
    }
  }
  return null;
}

function applyCanonicalYaRules(input: string, output: string): string {
  const BENGALI_INDEPENDENT_I = '\u0987';
  const BENGALI_YA_PHALA = '\u09DF';
  if (input.startsWith('yZ')) {
    if (output.startsWith(BENGALI_INDEPENDENT_I + BENGALI_YA_PHALA)) {
      return output.slice(2);
    }
  } else if (input.startsWith('y')) {
    if (output.startsWith(BENGALI_INDEPENDENT_I)) {
      return output.slice(1);
    }
  }
  return output;
}

export class PhoneticEngine {
  private config: PhoneticConfig;
  private normal: CompiledRule[] = [];
  private singleRef: CompiledRule[] = [];
  private singleMain: RegExp | null = null;
  private singleValues: string[] = [];
  private warningList: string[] = [];

  constructor(config: PhoneticConfig) {
    this.config = config;
    this.rebuild();
  }

  updateConfig(config: PhoneticConfig): void {
    this.config = config;
    this.rebuild();
  }

  warnings(): string[] {
    return this.warningList;
  }

  translate(input: string): string {
    if (this.config.compat === 'avro_rust') {
      return this.translateAvroRust(input);
    }
    let text = input;
    if (!this.config.single_pass || !this.singleMain) {
      return this.applyNormalRules(input);
    }

    for (const rule of this.singleRef) {
      text = applyCompiled(rule, text);
    }

    try {
      this.singleMain.lastIndex = 0;
      const values = this.singleValues;
      return text.replace(this.singleMain, (match, ...args) => {
        const named = args[args.length - 1] as Record<string, string | undefined> | undefined;
        if (named && typeof named === 'object') {
          for (let i = 0; i < values.length; i += 1) {
            if (named[`P${i}`] !== undefined) {
              return values[i];
            }
          }
        }
        return match;
      });
    } catch {
      return text;
    }
  }

  private applyNormalRules(input: string): string {
    let text = input;
    for (let i = 0; i < this.normal.length; i += 1) {
      text = applyCompiledWithLater(this.normal[i], text, this.normal, i + 1);
    }
    return text;
  }

  private translateAvroRust(input: string): string {
    for (const ch of input) {
      const cp = ch.codePointAt(0)!;
      if (cp > 0x7f && ch !== '\u200C' && ch !== '\u200D') {
        return input;
      }
    }
    return this.translateAvroEscaped(input);
  }

  private translateAvroEscaped(input: string): string {
    const position = input.indexOf('\\');
    if (position === -1) return this.translateAvroPlain(input);
    let run = 0;
    while (input[position + run] === '\\') run += 1;
    const left = input.slice(0, position);
    const right = input.slice(position + run);
    let output: string;
    let slashes: number;
    if (run === 1) {
      output = this.translateAvroPlain(left);
      slashes = 1;
    } else if (run === 2) {
      output = left;
      slashes = 0;
    } else if (run % 2 === 1) {
      output = left;
      slashes = (run - 1) / 2;
    } else {
      output = this.translateAvroPlain(left);
      slashes = run / 2;
    }
    return output + '\\'.repeat(slashes) + this.translateAvroEscaped(right);
  }

  private translateAvroPlain(input: string): string {
    const output = this.translateAvroSpecialSequences(input);
    return applyCanonicalYaRules(input, output);
  }

  private translateAvroSpecialSequences(input: string): string {
    const HASANTA = '\u09CD';
    const ZWNJ = '\u200C';
    const ZWJ = '\u200D';
    const VISARGA = '\u0983';
    const KHANDA_TA = '\u09CE';
    const CHANDRABINDU = '\u0981';
    const NUKTA = '\u09BC';
    const BENGALI_KA = '\u0995';

    let output = '';
    let ordinary = '';
    let afterHasanta = false;
    let afterKm = false;
    let index = 0;

    const flushOrdinary = (): void => {
      if (!ordinary) return;
      if (/^[\x00-\x7f]*$/.test(ordinary)) {
        if (afterKm) {
          flushAvroAfterKm();
          return;
        }
        if (afterHasanta) {
          const vowel = leadingDependentVowel(ordinary);
          if (vowel) {
            if (vowel.sign !== 0) output += String.fromCharCode(vowel.sign);
            if (vowel.rest) output += this.applyNormalRules(vowel.rest);
            ordinary = '';
            return;
          }
        }
        output += this.applyNormalRules(ordinary);
      } else {
        output += ordinary;
      }
      ordinary = '';
    };

    const flushAvroAfterKm = (): void => {
      const converted = this.applyNormalRules(ordinary);
      const next = ordinary.length > 1 ? ordinary[1] : '';
      const keepHasanta = 'wryzYZ'.includes(next);
      if (keepHasanta) {
        output += converted;
      } else if (converted.startsWith('\u09AE')) {
        const afterM = converted.slice(1);
        if (afterM.startsWith('\u09CD')) {
          output += '\u09AE' + afterM.slice(1);
        } else {
          output += converted;
        }
      } else {
        output += converted;
      }
      ordinary = '';
    };

    const emitToken = (text: string): void => {
      flushOrdinary();
      output += text;
      afterHasanta = false;
      afterKm = false;
    };

    while (index < input.length) {
      if (input[index] === ',') {
        if (input.startsWith(',..', index)) {
          flushOrdinary();
          output += HASANTA + ZWJ;
          afterKm = false;
          afterHasanta = true;
          index += 3;
          continue;
        }
        if (input.startsWith(',.', index)) {
          flushOrdinary();
          output += HASANTA + ZWNJ;
          afterKm = false;
          afterHasanta = true;
          index += 2;
          continue;
        }
        if (input.startsWith(',,', index)) {
          flushOrdinary();
          output += HASANTA;
          afterKm = false;
          afterHasanta = true;
          index += 2;
          continue;
        }
      }

      if (input[index] === ':') {
        let runEnd = index;
        while (runEnd < input.length && input[runEnd] === ':') runEnd += 1;
        const count = runEnd - index;
        let backtick = runEnd;
        if (input[backtick] === '\u200C' || input[backtick] === '\u200D') {
          backtick += 1;
        }
        flushOrdinary();
        afterHasanta = false;
        afterKm = false;
        if (input[backtick] === '`') {
          output += VISARGA.repeat(Math.max(0, count - 1)) + ':';
          index = backtick + 1;
        } else {
          output += VISARGA.repeat(count);
          index = runEnd;
        }
        continue;
      }

      if (input.startsWith('t``', index)) {
        emitToken(KHANDA_TA);
        index += 3;
        continue;
      }

      if (input.startsWith('TH', index)) {
        emitToken(KHANDA_TA);
        index += 2;
        continue;
      }

      if (input[index] === 'X') {
        emitToken(KHANDA_TA);
        index += 1;
        continue;
      }

      if (input.startsWith('xx', index)) {
        emitToken(CHANDRABINDU);
        index += 2;
        continue;
      }

      if (input.startsWith('./', index)) {
        emitToken(NUKTA);
        index += 2;
        continue;
      }

      const lastOrdinary = ordinary.length > 0 ? ordinary[ordinary.length - 1] : '';
      const kmConsumed = lastOrdinary === 'k' || lastOrdinary === 'l' || lastOrdinary === 'n' || lastOrdinary === 's';
      if (!kmConsumed && input.startsWith('km', index)) {
        flushOrdinary();
        output += BENGALI_KA + HASANTA;
        afterHasanta = true;
        afterKm = true;
        index += 1;
        continue;
      }

      if (input.startsWith('``', index)) {
        emitToken('`');
        index += 2;
        continue;
      }

      ordinary += input[index];
      index += 1;
    }

    flushOrdinary();
    return output;
  }

  private rebuild(): void {
    this.normal = [];
    this.singleRef = [];
    this.singleMain = null;
    this.singleValues = [];
    this.warningList = [];

    const seen = new Set<string>();
    const rest: Array<{ origIdx: number; rule: PhoneticRule; isValid: boolean }> = [];

    this.config.rules.forEach((rule, idx) => {
      if (!rule.enabled || !rule.pattern) return;
      if (seen.has(rule.pattern)) {
        this.warningList.push(
          `Rule #${idx + 1} duplicates pattern "${rule.pattern}"; earlier rule takes precedence.`
        );
      } else {
        seen.add(rule.pattern);
      }

      const compiled = compileRule(rule, idx, this.warningList);
      this.normal.push(compiled);

      if (hasGroupRef(rule.replacement)) {
        this.singleRef.push(compiled);
      } else {
        rest.push({ origIdx: idx, rule, isValid: compiled.kind === 'regex' });
      }
    });

    if (this.config.single_pass && rest.length > 0) {
      rest.sort((a, b) => {
        const lenDiff = Array.from(b.rule.pattern).length - Array.from(a.rule.pattern).length;
        if (lenDiff !== 0) return lenDiff;
        const patternDiff = compareCodePoints(a.rule.pattern, b.rule.pattern);
        if (patternDiff !== 0) return patternDiff;
        return a.origIdx - b.origIdx;
      });

      const alts: string[] = [];
      const values: string[] = [];
      rest.forEach((entry, groupIdx) => {
        const pat = entry.isValid ? entry.rule.pattern : escapeRegExp(entry.rule.pattern);
        alts.push(`(?<P${groupIdx}>${pat})`);
        values.push(unescapeDollars(entry.rule.replacement));
      });

      try {
        this.singleMain = new RegExp(alts.join('|'), 'gu');
        this.singleValues = values;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.warningList.push(
          `Combined single-pass regex failed to compile (${msg}); falling back to normal mode.`
        );
      }
    }
  }
}

export class PhoneticSession {
  private engine: PhoneticEngine;
  private config: PhoneticConfig;
  private committed = '';
  private rawWord = '';

  constructor(config: PhoneticConfig) {
    this.config = config;
    this.engine = new PhoneticEngine(config);
  }

  updateConfig(config: PhoneticConfig): void {
    this.config = config;
    this.engine.updateConfig(config);
  }

  keyText(input: string): string {
    if (input === 'Backspace') return this.backspace();
    if (input === 'Enter') return this.newline();
    if (input === ' ') return this.commitWord(' ');
    for (const ch of Array.from(input)) {
      if (ch === ' ') {
        this.commitWord(' ');
      } else if (ch === '\n' || ch === '\r') {
        this.commitWord('\n');
      } else if (this.isNonJoinerChar(ch)) {
        this.flushNonJoiner(ch);
      } else {
        this.rawWord += ch;
      }
    }
    return this.text();
  }

  private isNonJoinerChar(ch: string): boolean {
    return this.config.non_joiner_chars.some((entry) => entry === ch);
  }

  private flushNonJoiner(ch: string): void {
    if (this.rawWord.length > 0) {
      this.committed += stripIgnore(this.engine.translate(this.rawWord), this.config.ignore_chars);
      this.rawWord = '';
    }
    this.committed += stripIgnore(this.engine.translate(ch), this.config.ignore_chars);
  }

  backspace(): string {
    if (this.rawWord.length > 0) {
      const chars = Array.from(this.rawWord);
      chars.pop();
      this.rawWord = chars.join('');
    } else if (this.committed.length > 0) {
      const chars = Array.from(this.committed);
      chars.pop();
      this.committed = chars.join('');
    }
    return this.text();
  }

  newline(): string {
    return this.commitWord('\n');
  }

  clear(): void {
    this.committed = '';
    this.rawWord = '';
  }

  syncText(text: string): void {
    this.committed = text;
    this.rawWord = '';
  }

  rawBuffer(): string {
    return this.rawWord;
  }

  text(): string {
    return this.committed + stripIgnore(this.engine.translate(this.rawWord), this.config.ignore_chars);
  }

  translateNow(word: string): string {
    return this.engine.translate(word);
  }

  private commitWord(boundary: string): string {
    if (this.rawWord.length > 0) {
      this.committed += stripIgnore(this.engine.translate(this.rawWord), this.config.ignore_chars);
      this.rawWord = '';
    }
    this.committed += boundary;
    return this.text();
  }
}

export function isRegexLike(pattern: string): boolean {
  return /[()[\]{}.*+?|\\^$]/.test(pattern);
}

export function findChained(rules: PhoneticRule[]): number[] {
  const chained = new Set<number>();
  for (let i = 0; i < rules.length; i += 1) {
    const rule = rules[i];
    if (!rule.enabled || !rule.replacement) continue;
    for (let j = i + 1; j < rules.length; j += 1) {
      const lower = rules[j];
      if (lower.enabled && lower.pattern && lower.pattern === rule.replacement) {
        chained.add(i);
        break;
      }
    }
  }
  return Array.from(chained).sort((a, b) => a - b);
}

export function findRedundant(rules: PhoneticRule[]): number[] {
  const redundant = new Set<number>();
  const singlePairs = new Set<string>();
  for (const r of rules) {
    if (
      r.enabled &&
      !isRegexLike(r.pattern) &&
      Array.from(r.pattern).length === 1 &&
      Array.from(r.replacement).length === 1
    ) {
      singlePairs.add(`${r.pattern}\u0000${r.replacement}`);
    }
  }

  rules.forEach((rule, idx) => {
    if (!rule.enabled || !rule.pattern) return;

    if (rule.pattern === rule.replacement) {
      redundant.add(idx);
      return;
    }

    const patChars = Array.from(rule.pattern);
    const repChars = Array.from(rule.replacement);
    if (
      !isRegexLike(rule.pattern) &&
      patChars.length > 1 &&
      patChars.length === repChars.length &&
      patChars.every((ch, i) => singlePairs.has(`${ch}\u0000${repChars[i]}`))
    ) {
      redundant.add(idx);
      return;
    }

    if (!isRegexLike(rule.pattern) && idx > 0) {
      const earlierAlts = rules
        .slice(0, idx)
        .filter((r) => r.enabled && r.pattern.length > 0)
        .map((r) => (isRegexLike(r.pattern) ? `(?:${r.pattern})` : escapeRegExp(r.pattern)));
      if (earlierAlts.length > 0) {
        try {
          const fullRe = new RegExp(`^(?:${earlierAlts.join('|')})$`, 'u');
          if (fullRe.test(rule.pattern)) {
            redundant.add(idx);
          }
        } catch {
          // Ignore malformed earlier regexes during analysis
        }
      }
    }
  });

  return Array.from(redundant).sort((a, b) => a - b);
}

export function sortChains(rules: PhoneticRule[]): PhoneticRule[] {
  const next = rules.map((r) => ({ ...r }));
  if (next.length < 2) return next;
  const MAX_PASSES = 2000;
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    let moved = false;
    for (let i = 0; i < next.length; i += 1) {
      if (!next[i].replacement) continue;
      let target = -1;
      for (let j = i + 1; j < next.length; j += 1) {
        if (next[j].pattern && next[j].pattern === next[i].replacement) {
          target = j;
          break;
        }
      }
      if (target > i + 1) {
        const [item] = next.splice(target, 1);
        next.splice(i + 1, 0, item);
        moved = true;
        break;
      }
    }
    if (!moved) break;
  }
  return next;
}

export function sortByLength(
  rules: PhoneticRule[],
  column: LengthColumn,
  descending: boolean
): PhoneticRule[] {
  return rules
    .map((rule, idx) => ({ rule: { ...rule }, idx }))
    .sort((a, b) => {
      const la = Array.from(column === 'pattern' ? a.rule.pattern : a.rule.replacement).length;
      const lb = Array.from(column === 'pattern' ? b.rule.pattern : b.rule.replacement).length;
      if (la !== lb) return descending ? lb - la : la - lb;
      return a.idx - b.idx;
    })
    .map((entry) => entry.rule);
}

export function swapKeysValues(rules: PhoneticRule[]): PhoneticRule[] {
  return rules.map((r) => ({
    ...r,
    pattern: r.replacement,
    replacement: r.pattern,
  }));
}

export interface PhoneticTokenDisplay {
  encode: (text: string) => string;
  decode: (text: string) => string;
}

const isPrivateUseChar = (ch: string): boolean => {
  const cp = ch.codePointAt(0) ?? 0;
  return cp >= 0xe000 && cp <= 0xf8ff;
};

const singlePrivateUseChar = (text: string): string | null => {
  const chars = Array.from(text);
  return chars.length === 1 && isPrivateUseChar(chars[0]) ? chars[0] : null;
};

const tokenHexLabel = (ch: string): string =>
  `U+${(ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`;

export function buildPhoneticTokenDisplay(rules: PhoneticRule[]): PhoneticTokenDisplay {
  let delimiterOpen: string | null = null;
  let delimiterClose: string | null = null;

  for (const rule of rules) {
    const chars = Array.from(rule.replacement);
    if (
      chars.length === 4 &&
      isPrivateUseChar(chars[0]) &&
      chars[1] === '$' &&
      chars[2] === '1' &&
      isPrivateUseChar(chars[3])
    ) {
      delimiterOpen = chars[0];
      delimiterClose = chars[3];
      break;
    }
  }

  const rawLabels = new Map<string, string>();
  const wrapperBodies = new Set<string>(['$1']);

  for (const rule of rules) {
    const literalMatch = rule.comment.match(/^map literal '(.+)' to token$/);
    if (literalMatch) {
      const token = singlePrivateUseChar(rule.replacement);
      if (token) rawLabels.set(token, literalMatch[1]);
    }

    const contextMatch = rule.comment.match(/^context '(.+)'$/);
    if (contextMatch) {
      const token = singlePrivateUseChar(rule.replacement);
      if (token) rawLabels.set(token, `ctx:${contextMatch[1]}`);
    }

    const cleanupMatch = rule.comment.match(/^cleanup (.+) marker$/);
    if (cleanupMatch) {
      const token = singlePrivateUseChar(rule.pattern);
      if (token) rawLabels.set(token, cleanupMatch[1].replace(/\s+/g, '-'));
    }

    const restoreMatch = rule.comment.match(/^restore literal (.+)$/);
    if (restoreMatch) {
      const token = singlePrivateUseChar(rule.pattern);
      if (token) rawLabels.set(token, `literal-${restoreMatch[1]}`);
    }

    if (delimiterOpen && delimiterClose) {
      const chars = Array.from(rule.pattern);
      if (
        chars.length >= 3 &&
        chars[0] === delimiterOpen &&
        chars[chars.length - 1] === delimiterClose
      ) {
        wrapperBodies.add(chars.slice(1, -1).join(''));
      }
    }
  }

  const labelCounts = new Map<string, number>();
  for (const label of rawLabels.values()) {
    labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
  }

  const tokenLabels = new Map<string, string>();
  const reverseLabels = new Map<string, string>();
  const addLabel = (ch: string, label: string) => {
    const safeLabel = /[<>]/.test(label) ? tokenHexLabel(ch) : label;
    tokenLabels.set(ch, safeLabel);
    reverseLabels.set(safeLabel, ch);
  };

  for (const [ch, label] of rawLabels) {
    const unique = labelCounts.get(label) === 1 ? label : `${label}#${tokenHexLabel(ch).slice(2)}`;
    addLabel(ch, unique);
  }

  for (const rule of rules) {
    for (const field of [rule.pattern, rule.replacement]) {
      for (const ch of field) {
        if (!isPrivateUseChar(ch) || tokenLabels.has(ch)) continue;
        if (ch === delimiterOpen || ch === delimiterClose) continue;
        addLabel(ch, tokenHexLabel(ch));
      }
    }
  }

  const encode = (text: string): string => {
    let out = '';
    for (const ch of text) {
      if (ch === delimiterOpen) {
        out += '{';
      } else if (ch === delimiterClose) {
        out += '}';
      } else if (tokenLabels.has(ch)) {
        out += `<${tokenLabels.get(ch)}>`;
      } else if (isPrivateUseChar(ch)) {
        out += `<${tokenHexLabel(ch)}>`;
      } else {
        out += ch;
      }
    }
    return out;
  };

  const decode = (text: string): string => {
    let out = '';
    let i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (ch === '<' || ch === '{') {
        const close = ch === '<' ? '>' : '}';
        const end = text.indexOf(close, i + 1);
        if (end > i + 1) {
          const inner = text.slice(i + 1, end);
          if (ch === '<') {
            const token = reverseLabels.get(inner);
            const hexMatch = inner.match(/^U\+([0-9A-Fa-f]{4})$/);
            if (token) {
              out += token;
              i = end + 1;
              continue;
            }
            if (hexMatch) {
              const cp = Number.parseInt(hexMatch[1], 16);
              if (cp >= 0xe000 && cp <= 0xf8ff) {
                out += String.fromCodePoint(cp);
                i = end + 1;
                continue;
              }
            }
          } else if (wrapperBodies.has(inner) && delimiterOpen && delimiterClose) {
            out += delimiterOpen + inner + delimiterClose;
            i = end + 1;
            continue;
          }
        }
      }
      out += ch;
      i += 1;
    }
    return out;
  };

  return { encode, decode };
}

export function applyTester(rules: PhoneticRule[], text: string): TesterStep[] {
  let current = text;
  const steps: TesterStep[] = [];
  const warnings: string[] = [];
  const compiled: Array<{ index: number; rule: CompiledRule }> = [];
  rules.forEach((rule, idx) => {
    if (!rule.enabled || !rule.pattern) return;
    compiled.push({ index: idx, rule: compileRule(rule, idx, warnings) });
  });
  compiled.forEach((entry, pos) => {
    const later = compiled.slice(pos + 1).map((item) => item.rule);
    const next = applyCompiledWithLater(entry.rule, current, later);
    if (next !== current) {
      steps.push({ index: entry.index, before: current, after: next });
      current = next;
    }
  });
  return steps;
}
