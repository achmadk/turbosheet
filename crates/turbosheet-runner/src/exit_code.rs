//! The exit-code contract as a pure function.

use turbosheet_protocol::outcome::Outcome;
use turbosheet_protocol::result::TestResult;

/// Process exit code for a successful run.
pub const EXIT_SUCCESS: i32 = 0;

/// Process exit code for a run with a failure, timeout, interruption, or no
/// collected tests.
pub const EXIT_FAILURE: i32 = 1;

/// Return zero only when every result has a success outcome and at least one
/// result exists.
///
/// An empty result set is not success: it means no tests were collected, which
/// the outcome contract treats as a failure. Anything other than `passed`,
/// `skipped`, `fixme`, `expectedFailure`, or `flaky` exits non-zero.
pub fn exit_code(results: &[TestResult]) -> i32 {
    if results.is_empty() {
        return EXIT_FAILURE;
    }

    if results.iter().all(|result| result.outcome.is_success()) {
        EXIT_SUCCESS
    } else {
        EXIT_FAILURE
    }
}

/// Whether every outcome in a slice is a success outcome.
pub fn is_success_run(results: &[TestResult]) -> bool {
    exit_code(results) == EXIT_SUCCESS
}

/// The set of outcomes that map to a zero exit code, exposed for tests and
/// reporters that want to agree with the contract without duplicating it.
pub const SUCCESS_OUTCOMES: [Outcome; 5] = [
    Outcome::Passed,
    Outcome::Skipped,
    Outcome::Fixme,
    Outcome::ExpectedFailure,
    Outcome::Flaky,
];

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;

    fn result(outcome: Outcome) -> TestResult {
        TestResult::new("f", "t", Vec::new(), outcome)
    }

    #[test]
    fn success_outcomes_exit_zero() {
        for outcome in SUCCESS_OUTCOMES {
            assert_eq!(exit_code(&[result(outcome)]), EXIT_SUCCESS);
            assert!(is_success_run(&[result(outcome)]));
        }
    }

    #[test]
    fn hard_failures_exit_nonzero() {
        for outcome in [Outcome::Failed, Outcome::TimedOut, Outcome::Interrupted] {
            assert_eq!(exit_code(&[result(outcome)]), EXIT_FAILURE);
            assert!(!is_success_run(&[result(outcome)]));
        }
    }

    #[test]
    fn empty_and_mixed_runs_exit_nonzero() {
        assert_eq!(exit_code(&[]), EXIT_FAILURE);
        assert_eq!(
            exit_code(&[result(Outcome::Passed), result(Outcome::Failed)]),
            EXIT_FAILURE
        );
    }
}
