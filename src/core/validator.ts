import { hasBackslashGroupRef, patternCompileError } from './phonetic';
import type { LayoutDocument } from './schema';

export interface ValidationIssue {
  severity: 'error' | 'warning';
  field: string;
  message: string;
}

export function validateDocument(doc: LayoutDocument): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (doc.schema_version !== 1 && doc.schema_version !== 2) {
    issues.push({
      severity: 'error',
      field: 'schema_version',
      message: `Unsupported schema_version: ${doc.schema_version} (expected 1 or 2)`,
    });
  }

  if (!doc.meta.name.trim()) {
    issues.push({
      severity: 'error',
      field: 'meta.name',
      message: 'Layout Name is required before saving.',
    });
  }

  if (doc.engine === 'phonetic') {
    if (doc.phonetic.rules.length === 0) {
      issues.push({
        severity: 'warning',
        field: 'phonetic.rules',
        message: 'Phonetic layout has no rules defined yet.',
      });
    }

    const seenPatterns = new Map<string, number>();
    doc.phonetic.rules.forEach((rule, idx) => {
      if (!rule.enabled) return;
      if (!rule.pattern) {
        issues.push({
          severity: 'warning',
          field: `phonetic.rules[${idx}].pattern`,
          message: `Rule #${idx + 1} has an empty pattern (matches everywhere).`,
        });
      } else {
        const compileErr = patternCompileError(rule.pattern);
        if (compileErr) {
          const note = doc.phonetic.single_pass
            ? 'escaped as a literal in single-pass mode'
            : 'using literal fallback';
          issues.push({
            severity: 'warning',
            field: `phonetic.rules[${idx}].pattern`,
            message: `Rule #${idx + 1} invalid regex (${compileErr}); ${note}.`,
          });
        }
        const prev = seenPatterns.get(rule.pattern);
        if (prev !== undefined) {
          issues.push({
            severity: 'warning',
            field: `phonetic.rules[${idx}].pattern`,
            message: `Rule #${idx + 1} duplicates pattern "${rule.pattern}" from rule #${prev + 1} (first rule wins).`,
          });
        } else {
          seenPatterns.set(rule.pattern, idx);
        }
      }

      if (hasBackslashGroupRef(rule.replacement)) {
        issues.push({
          severity: 'warning',
          field: `phonetic.rules[${idx}].replacement`,
          message: `Rule #${idx + 1} replacement uses \\1 syntax; use $1 (or \${1}) instead.`,
        });
      }
    });

    doc.phonetic.ignore_chars.forEach((entry, idx) => {
      if (Array.from(entry).length !== 1) {
        issues.push({
          severity: 'error',
          field: `phonetic.ignore_chars[${idx}]`,
          message: `Ignore character entry #${idx + 1} ("${entry}") must be exactly one character.`,
        });
      }
    });

    doc.phonetic.non_joiner_chars.forEach((entry, idx) => {
      if (Array.from(entry).length !== 1) {
        issues.push({
          severity: 'error',
          field: `phonetic.non_joiner_chars[${idx}]`,
          message: `Non-joiner character entry #${idx + 1} ("${entry}") must be exactly one character.`,
        });
      }
    });

    return issues;
  }

  const seenSequences = new Map<string, number>();

  doc.sequences.forEach((seq, idx) => {
    if (seq.is_regex) {
      if (!seq.pattern.trim()) {
        issues.push({
          severity: 'error',
          field: `sequences[${idx}].pattern`,
          message: `Sequence #${idx + 1} uses regex but has an empty pattern.`,
        });
      } else {
        try {
          new RegExp(seq.pattern);
        } catch (err) {
          issues.push({
            severity: 'error',
            field: `sequences[${idx}].pattern`,
            message: `Invalid regex in sequence #${idx + 1}: ${(err as Error).message}`,
          });
        }
      }
    } else if (seq.keys.length === 0) {
      if (seq.output.trim() || seq.comment.trim()) {
        issues.push({
          severity: 'warning',
          field: `sequences[${idx}].keys`,
          message: `Sequence #${idx + 1} has no trigger keys defined.`,
        });
      }
    } else {
      const keySig = seq.keys.join('+');
      const prev = seenSequences.get(keySig);
      if (prev !== undefined) {
        issues.push({
          severity: 'warning',
          field: `sequences[${idx}].keys`,
          message: `Duplicate sequence [${seq.keys.join(' + ')}] conflicts with #${prev + 1}.`,
        });
      } else {
        seenSequences.set(keySig, idx);
      }
    }
  });

  return issues;
}

export function hasBlockingErrors(doc: LayoutDocument): boolean {
  return validateDocument(doc).some((i) => i.severity === 'error');
}

