//! Typed test results, attempts, logs, artifacts, and run summaries.

use crate::outcome::Outcome;
use serde::{Deserialize, Serialize};

/// The status of a single execution attempt inside a retried test.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AttemptStatus {
    Passed,
    Failed,
    TimedOut,
    Interrupted,
}

/// A captured error with an optional stack.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TestError {
    pub message: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stack: Option<String>,
}

/// One recorded execution attempt of a test.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Attempt {
    pub status: AttemptStatus,
    pub duration_ms: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<TestError>,
}

/// Where a captured line of output came from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LogSource {
    Console,
    Stdout,
    Stderr,
}

/// A line of user output attributed to a test.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub source: LogSource,
    pub message: String,
}

/// A file produced by a test (screenshot, video, trace, attachment).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Artifact {
    pub kind: String,
    pub path: String,
}

/// The complete, typed result of one discovered test.
///
/// The field set is deliberately larger than the old four-value status: a
/// retried test needs every attempt, a flaky result needs the retry count, and
/// reporters need the project, suite path, logs, and artifacts.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TestResult {
    pub file: String,
    pub test_name: String,
    pub suite_path: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
    pub outcome: Outcome,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<TestError>,
    pub duration_ms: u64,
    #[serde(default)]
    pub attempts: Vec<Attempt>,
    pub retries: u32,
    #[serde(default)]
    pub logs: Vec<LogEntry>,
    #[serde(default)]
    pub artifacts: Vec<Artifact>,
}

impl TestResult {
    /// A passing result skeleton; callers add attempts, logs, and artifacts.
    pub fn new(
        file: impl Into<String>,
        test_name: impl Into<String>,
        suite_path: Vec<String>,
        outcome: Outcome,
    ) -> Self {
        Self {
            file: file.into(),
            test_name: test_name.into(),
            suite_path,
            project: None,
            outcome,
            error: None,
            duration_ms: 0,
            attempts: Vec::new(),
            retries: 0,
            logs: Vec::new(),
            artifacts: Vec::new(),
        }
    }
}

/// Aggregate counts for the end of a run.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunSummary {
    pub total: u32,
    pub passed: u32,
    pub failed: u32,
    pub timed_out: u32,
    pub skipped: u32,
    pub fixme: u32,
    pub expected_failure: u32,
    pub flaky: u32,
    pub interrupted: u32,
    pub duration_ms: u64,
}

impl RunSummary {
    /// Build a summary from every result the reporters saw.
    pub fn from_results(results: &[TestResult]) -> Self {
        let mut summary = Self {
            total: results.len() as u32,
            ..Self::default()
        };

        for result in results {
            summary.duration_ms += result.duration_ms;
            match result.outcome {
                Outcome::Passed => summary.passed += 1,
                Outcome::Failed => summary.failed += 1,
                Outcome::TimedOut => summary.timed_out += 1,
                Outcome::Skipped => summary.skipped += 1,
                Outcome::Fixme => summary.fixme += 1,
                Outcome::ExpectedFailure => summary.expected_failure += 1,
                Outcome::Flaky => summary.flaky += 1,
                Outcome::Interrupted => summary.interrupted += 1,
            }
        }

        summary
    }

    /// Count for one outcome. Every outcome is representable.
    pub fn count(&self, outcome: Outcome) -> u32 {
        match outcome {
            Outcome::Passed => self.passed,
            Outcome::Failed => self.failed,
            Outcome::TimedOut => self.timed_out,
            Outcome::Skipped => self.skipped,
            Outcome::Fixme => self.fixme,
            Outcome::ExpectedFailure => self.expected_failure,
            Outcome::Flaky => self.flaky,
            Outcome::Interrupted => self.interrupted,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn attempt_status_round_trips() {
        for status in [
            AttemptStatus::Passed,
            AttemptStatus::Failed,
            AttemptStatus::TimedOut,
            AttemptStatus::Interrupted,
        ] {
            let json = serde_json::to_string(&status).expect("serialize attempt status");
            let decoded: AttemptStatus =
                serde_json::from_str(&json).expect("deserialize attempt status");
            assert_eq!(decoded, status);
        }
    }

    #[test]
    fn run_summary_counts_every_outcome() {
        let results: Vec<TestResult> = Outcome::ALL
            .iter()
            .map(|outcome| TestResult::new("f", "t", Vec::new(), *outcome))
            .collect();
        let summary = RunSummary::from_results(&results);
        assert_eq!(summary.total, Outcome::ALL.len() as u32);
        for outcome in Outcome::ALL {
            assert_eq!(summary.count(outcome), 1, "{outcome:?}");
        }
    }
}
