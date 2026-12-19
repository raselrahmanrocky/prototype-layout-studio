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
    let text = input;
    if (!this.config.single_pass || !this.singleMain) {
      for (const rule of this.normal) {
        text = applyCompiled(rule, text);
      }
      return text;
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
        if (b.rule.pattern > a.rule.pattern) return 1;
        if (b.rule.pattern < a.rule.pattern) return -1;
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
      } else {
        this.rawWord += ch;
      }
    }
    return this.text();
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

export function applyTester(rules: PhoneticRule[], text: string): TesterStep[] {
  let current = text;
  const steps: TesterStep[] = [];
  rules.forEach((rule, idx) => {
    if (!rule.enabled || !rule.pattern) return;
    let next: string;
    try {
      const re = new RegExp(rule.pattern, 'gu');
      next = applyCompiled({ kind: 'regex', regex: re, replacement: rule.replacement }, current);
    } catch {
      next = applyLiteralAll(current, rule.pattern, rule.replacement);
    }
    if (next !== current) {
      steps.push({ index: idx, before: current, after: next });
      current = next;
    }
  });
  return steps;
}
