use crate::schema::LayoutDocument;
use regex::Regex;
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ValidationSeverity {
    Error,
    Warning,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidationIssue {
    pub severity: ValidationSeverity,
    pub field: String,
    pub message: String,
}

pub fn validate_document(doc: &LayoutDocument) -> Vec<ValidationIssue> {
    let mut issues = Vec::new();

    if doc.schema_version != 1 {
        issues.push(ValidationIssue {
            severity: ValidationSeverity::Error,
            field: "schema_version".to_string(),
            message: format!("Unsupported schema_version: {} (expected 1)", doc.schema_version),
        });
    }

    if doc.meta.name.trim().is_empty() {
        issues.push(ValidationIssue {
            severity: ValidationSeverity::Error,
            field: "meta.name".to_string(),
            message: "Layout Name is required before saving.".to_string(),
        });
    }

    let mut seen_sequences: HashMap<Vec<String>, usize> = HashMap::new();

    for (idx, seq) in doc.sequences.iter().enumerate() {
        if seq.is_regex {
            if seq.pattern.trim().is_empty() {
                issues.push(ValidationIssue {
                    severity: ValidationSeverity::Error,
                    field: format!("sequences[{idx}].pattern"),
                    message: format!("Sequence #{idx} is marked as regex but has an empty pattern."),
                });
            } else if let Err(err) = Regex::new(&seq.pattern) {
                issues.push(ValidationIssue {
                    severity: ValidationSeverity::Error,
                    field: format!("sequences[{idx}].pattern"),
                    message: format!("Invalid regex in sequence #{idx}: {err}"),
                });
            }
        } else if seq.keys.is_empty() {
            if !seq.output.trim().is_empty() || !seq.comment.trim().is_empty() {
                issues.push(ValidationIssue {
                    severity: ValidationSeverity::Warning,
                    field: format!("sequences[{idx}].keys"),
                    message: format!("Sequence #{idx} has no trigger keys defined."),
                });
            }
        } else if let Some(prev_idx) = seen_sequences.insert(seq.keys.clone(), idx) {
            issues.push(ValidationIssue {
                severity: ValidationSeverity::Warning,
                field: format!("sequences[{idx}].keys"),
                message: format!(
                    "Duplicate key sequence [{}] conflicts with sequence #{prev_idx}.",
                    seq.keys.join(" + ")
                ),
            });
        }
    }

    issues
}

pub fn has_blocking_errors(doc: &LayoutDocument) -> bool {
    validate_document(doc)
        .iter()
        .any(|i| i.severity == ValidationSeverity::Error)
}
