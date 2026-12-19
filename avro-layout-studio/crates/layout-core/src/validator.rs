use crate::phonetic::has_backslash_group_ref;
use crate::schema::{LayoutDocument, LayoutEngineKind};
use fancy_regex::Regex as FancyRegex;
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

    if doc.schema_version != 1 && doc.schema_version != 2 {
        issues.push(ValidationIssue {
            severity: ValidationSeverity::Error,
            field: "schema_version".to_string(),
            message: format!(
                "Unsupported schema_version: {} (expected 1 or 2)",
                doc.schema_version
            ),
        });
    }

    if doc.meta.name.trim().is_empty() {
        issues.push(ValidationIssue {
            severity: ValidationSeverity::Error,
            field: "meta.name".to_string(),
            message: "Layout Name is required before saving.".to_string(),
        });
    }

    if doc.engine == LayoutEngineKind::Phonetic {
        if doc.phonetic.rules.is_empty() {
            issues.push(ValidationIssue {
                severity: ValidationSeverity::Warning,
                field: "phonetic.rules".to_string(),
                message: "Phonetic layout has no rules defined yet.".to_string(),
            });
        }

        let mut seen_patterns: HashMap<&str, usize> = HashMap::new();
        for (idx, rule) in doc.phonetic.rules.iter().enumerate() {
            if !rule.enabled {
                continue;
            }
            if rule.pattern.is_empty() {
                issues.push(ValidationIssue {
                    severity: ValidationSeverity::Warning,
                    field: format!("phonetic.rules[{idx}].pattern"),
                    message: format!("Rule #{idx} has an empty pattern (matches everywhere)."),
                });
            } else {
                if let Err(err) = FancyRegex::new(&rule.pattern) {
                    let note = if doc.phonetic.single_pass {
                        "escaped as a literal in single-pass mode"
                    } else {
                        "using literal fallback"
                    };
                    issues.push(ValidationIssue {
                        severity: ValidationSeverity::Warning,
                        field: format!("phonetic.rules[{idx}].pattern"),
                        message: format!("Rule #{idx} invalid regex ({err}); {note}."),
                    });
                }
                if let Some(prev_idx) = seen_patterns.insert(rule.pattern.as_str(), idx) {
                    issues.push(ValidationIssue {
                        severity: ValidationSeverity::Warning,
                        field: format!("phonetic.rules[{idx}].pattern"),
                        message: format!(
                            "Rule #{idx} duplicates pattern {:?} from rule #{prev_idx} (first rule wins).",
                            rule.pattern
                        ),
                    });
                }
            }
            if has_backslash_group_ref(&rule.replacement) {
                issues.push(ValidationIssue {
                    severity: ValidationSeverity::Warning,
                    field: format!("phonetic.rules[{idx}].replacement"),
                    message: format!(
                        "Rule #{idx} replacement uses \\1 syntax; use $1 (or ${{1}}) instead."
                    ),
                });
            }
        }

        for (idx, entry) in doc.phonetic.ignore_chars.iter().enumerate() {
            if entry.chars().count() != 1 {
                issues.push(ValidationIssue {
                    severity: ValidationSeverity::Error,
                    field: format!("phonetic.ignore_chars[{idx}]"),
                    message: format!(
                        "Ignore character entry #{idx} ({entry:?}) must be exactly one character."
                    ),
                });
            }
        }

        for (idx, entry) in doc.phonetic.non_joiner_chars.iter().enumerate() {
            if entry.chars().count() != 1 {
                issues.push(ValidationIssue {
                    severity: ValidationSeverity::Error,
                    field: format!("phonetic.non_joiner_chars[{idx}]"),
                    message: format!(
                        "Non-joiner character entry #{idx} ({entry:?}) must be exactly one character."
                    ),
                });
            }
        }

        return issues;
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::schema::PhoneticRule;

    #[test]
    fn phonetic_validation_reports_warnings_and_errors() {
        let mut doc = LayoutDocument {
            engine: LayoutEngineKind::Phonetic,
            ..Default::default()
        };
        doc.meta.name = "Test Phonetic".to_string();
        doc.phonetic.ignore_chars = vec!["ab".to_string()];
        doc.phonetic.non_joiner_chars = vec!["".to_string()];
        doc.phonetic.rules = vec![
            PhoneticRule {
                pattern: "(".to_string(),
                replacement: r"\1".to_string(),
                comment: String::new(),
                enabled: true,
            },
            PhoneticRule {
                pattern: "(".to_string(),
                replacement: "$1".to_string(),
                comment: String::new(),
                enabled: true,
            },
            PhoneticRule {
                pattern: String::new(),
                replacement: "x".to_string(),
                comment: String::new(),
                enabled: true,
            },
        ];

        let issues = validate_document(&doc);
        assert!(issues.iter().any(|i| i.field == "phonetic.ignore_chars[0]" && i.severity == ValidationSeverity::Error));
        assert!(issues.iter().any(|i| i.field == "phonetic.non_joiner_chars[0]" && i.severity == ValidationSeverity::Error));
        assert!(issues.iter().any(|i| i.message.contains("invalid regex")));
        assert!(issues.iter().any(|i| i.message.contains("use $1")));
        assert!(issues.iter().any(|i| i.message.contains("duplicates pattern")));
        assert!(issues.iter().any(|i| i.message.contains("empty pattern")));
    }

    #[test]
    fn schema_version_check_accepts_v1_and_v2() {
        let mut doc = LayoutDocument {
            schema_version: 1,
            ..Default::default()
        };
        assert!(!has_blocking_errors(&doc));
        doc.schema_version = 2;
        assert!(!has_blocking_errors(&doc));
        doc.schema_version = 3;
        assert!(has_blocking_errors(&doc));
    }
}

