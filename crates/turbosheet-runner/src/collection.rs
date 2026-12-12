//! Fail-closed collection results.
//!
//! A file that cannot be read, parsed, transformed, or imported, or that
//! imports without registering any tests, becomes a `failed` result. None of
//! these cases may disappear or be reported as passed.

use std::path::{Path, PathBuf};
use turbosheet_protocol::outcome::Outcome;
use turbosheet_protocol::plan::CollectedFile;
use turbosheet_protocol::result::{Attempt, AttemptStatus, TestError, TestResult};

/// Why collection did not produce runnable tests.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum CollectionFailureKind {
    Read,
    Parse,
    Transform,
    Import,
    TopLevelThrow,
    NoTests,
}

impl CollectionFailureKind {
    /// Human-readable label used in error messages and reporters.
    pub fn label(self) -> &'static str {
        match self {
            Self::Read => "read error",
            Self::Parse => "parse error",
            Self::Transform => "transform error",
            Self::Import => "import error",
            Self::TopLevelThrow => "top-level throw",
            Self::NoTests => "no tests collected",
        }
    }
}

/// A collection failure with its original message.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CollectionFailure {
    pub kind: CollectionFailureKind,
    pub message: String,
}

/// The result of collecting one discovered file.
#[derive(Debug, Clone)]
pub enum CollectionOutcome {
    /// The file imported successfully. Zero tests is still a failure.
    Ready(CollectedFile),
    /// The file could not be collected.
    Failed {
        file: PathBuf,
        failure: CollectionFailure,
    },
}

impl CollectionOutcome {
    pub fn failed(
        file: impl Into<PathBuf>,
        kind: CollectionFailureKind,
        message: impl Into<String>,
    ) -> Self {
        Self::Failed {
            file: file.into(),
            failure: CollectionFailure {
                kind,
                message: message.into(),
            },
        }
    }
}

/// Convert collection outcomes into the failure results reporters must see.
///
/// Successfully collected files with at least one test produce no result here;
/// their tests are planned normally.
pub fn fail_closed_results(outcomes: &[CollectionOutcome]) -> Vec<TestResult> {
    let mut results = Vec::new();

    for outcome in outcomes {
        match outcome {
            CollectionOutcome::Failed { file, failure } => {
                results.push(failure_result(file, failure));
            }
            CollectionOutcome::Ready(collected) if collected.tests.is_empty() => {
                let failure = CollectionFailure {
                    kind: CollectionFailureKind::NoTests,
                    message: format!(
                        "no tests collected from '{}' after a successful import",
                        collected.file.display()
                    ),
                };
                results.push(failure_result(&collected.file, &failure));
            }
            CollectionOutcome::Ready(_) => {}
        }
    }

    results
}

fn failure_result(file: &Path, failure: &CollectionFailure) -> TestResult {
    let error = TestError {
        message: format!("{}: {}", failure.kind.label(), failure.message),
        stack: None,
    };

    TestResult {
        file: file.display().to_string(),
        test_name: "<collection>".to_string(),
        suite_path: Vec::new(),
        project: None,
        outcome: Outcome::Failed,
        error: Some(error.clone()),
        duration_ms: 0,
        attempts: vec![Attempt {
            status: AttemptStatus::Failed,
            duration_ms: 0,
            error: Some(error),
        }],
        retries: 0,
        logs: Vec::new(),
        artifacts: Vec::new(),
        steps: Vec::new(),
        annotations: Vec::new(),
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;
    use crate::exit_code::exit_code;

    #[test]
    fn every_collection_failure_kind_is_a_nonzero_failure() {
        for kind in [
            CollectionFailureKind::Read,
            CollectionFailureKind::Parse,
            CollectionFailureKind::Transform,
            CollectionFailureKind::Import,
            CollectionFailureKind::TopLevelThrow,
        ] {
            let outcome = CollectionOutcome::failed("/tmp/a.tsheet.ts", kind, "details");
            let results = fail_closed_results(&[outcome]);
            assert_eq!(results.len(), 1);
            assert_eq!(results[0].outcome, Outcome::Failed);
            assert_ne!(exit_code(&results), 0);
            assert!(results[0]
                .error
                .as_ref()
                .expect("error")
                .message
                .contains(kind.label()));
        }
    }

    #[test]
    fn a_ready_file_with_tests_produces_no_failure_result() {
        let collected = CollectedFile {
            file: PathBuf::from("/tmp/a.tsheet.ts"),
            project: None,
            tests: vec![turbosheet_protocol::plan::TestDefinition {
                id: "t1".to_string(),
                name: "t1".to_string(),
                suite_path: Vec::new(),
                modifier: turbosheet_protocol::plan::TestModifier::Normal,
                timeout_ms: None,
            }],
            hooks: Vec::new(),
            suites: Vec::new(),
        };
        let results = fail_closed_results(&[CollectionOutcome::Ready(collected)]);
        assert!(results.is_empty());
    }
}
