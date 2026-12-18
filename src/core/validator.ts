import type { LayoutDocument } from './schema';

export interface ValidationIssue {
  severity: 'error' | 'warning';
  field: string;
  message: string;
}

export function validateDocument(doc: LayoutDocument): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (doc.schema_version !== 1) {
    issues.push({
      severity: 'error',
      field: 'schema_version',
      message: `Unsupported schema_version: ${doc.schema_version} (expected 1)`,
    });
  }

  if (!doc.meta.name.trim()) {
    issues.push({
      severity: 'error',
      field: 'meta.name',
      message: 'Layout Name is required before saving.',
    });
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
