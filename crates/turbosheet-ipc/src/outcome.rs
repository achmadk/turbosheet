//! The complete, fail-closed outcome vocabulary for a test run.
//!
//! Every discovered test ends with exactly one of these outcomes. Reporters
//! consume the enum, not a free-form status string, so a new or misspelled
//! status cannot silently become green.

use serde::{Deserialize, Serialize};

/// The outcome of one discovered test.
///
/// Serialized names are part of the reporter and protocol contract:
/// `passed`, `failed`, `timedOut`, `skipped`, `fixme`, `expectedFailure`,
/// `flaky`, and `interrupted`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Outcome {
    Passed,
    Failed,
    TimedOut,
    Skipped,
    Fixme,
    ExpectedFailure,
    Flaky,
    Interrupted,
}

impl Outcome {
    /// Every outcome the runner is allowed to report.
    pub const ALL: [Self; 8] = [
        Self::Passed,
        Self::Failed,
        Self::TimedOut,
        Self::Skipped,
        Self::Fixme,
        Self::ExpectedFailure,
        Self::Flaky,
        Self::Interrupted,
    ];

    /// The stable wire/report name for this outcome.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Passed => "passed",
            Self::Failed => "failed",
            Self::TimedOut => "timedOut",
            Self::Skipped => "skipped",
            Self::Fixme => "fixme",
            Self::ExpectedFailure => "expectedFailure",
            Self::Flaky => "flaky",
            Self::Interrupted => "interrupted",
        }
    }

    /// Whether this outcome may contribute to a zero exit code.
    ///
    /// Skipped, fixme, expected failure, and flaky are intentional or
    /// recovered outcomes. Everything else is a hard failure.
    pub fn is_success(self) -> bool {
        matches!(
            self,
            Self::Passed | Self::Skipped | Self::Fixme | Self::ExpectedFailure | Self::Flaky
        )
    }

    /// Whether this outcome must make the run exit non-zero.
    pub fn is_hard_failure(self) -> bool {
        !self.is_success()
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn every_outcome_round_trips_through_serde() {
        for outcome in Outcome::ALL {
            let json = serde_json::to_string(&outcome).expect("serialize outcome");
            let decoded: Outcome = serde_json::from_str(&json).expect("deserialize outcome");
            assert_eq!(decoded, outcome);
        }
    }

    #[test]
    fn success_and_failure_sets_are_exhaustive() {
        for outcome in Outcome::ALL {
            assert_eq!(
                outcome.is_hard_failure(),
                !outcome.is_success(),
                "{outcome:?}"
            );
        }
    }
}
