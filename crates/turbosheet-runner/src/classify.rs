//! Classification from attempts and modifiers to the final outcome.
//!
//! This is the single place where retries become `flaky`, `test.fail` becomes
//! `expectedFailure`, and an unexpected pass becomes a hard `failed` result.

use turbosheet_protocol::outcome::Outcome;
use turbosheet_protocol::plan::TestModifier;
use turbosheet_protocol::result::{Attempt, AttemptStatus, TestError, TestResult};

/// Classify the outcome of a test from its modifier and recorded attempts.
pub fn classify(modifier: TestModifier, attempts: &[Attempt]) -> Outcome {
    if !modifier.executes() {
        return match modifier {
            TestModifier::Skip => Outcome::Skipped,
            TestModifier::Fixme => Outcome::Fixme,
            _ => unreachable!("only skip and fixme skip execution"),
        };
    }

    // An interruption is never a success, even for an expected failure.
    if attempts
        .iter()
        .any(|attempt| attempt.status == AttemptStatus::Interrupted)
    {
        return Outcome::Interrupted;
    }

    let Some(last) = attempts.last() else {
        // A test that was planned but never executed is a failure, not green.
        return Outcome::Failed;
    };

    match modifier {
        TestModifier::Fail => {
            if attempts
                .iter()
                .any(|attempt| attempt.status == AttemptStatus::Passed)
            {
                Outcome::Failed
            } else {
                Outcome::ExpectedFailure
            }
        }
        _ => match last.status {
            AttemptStatus::Passed if attempts.len() > 1 => Outcome::Flaky,
            AttemptStatus::Passed => Outcome::Passed,
            AttemptStatus::TimedOut => Outcome::TimedOut,
            AttemptStatus::Failed => Outcome::Failed,
            AttemptStatus::Interrupted => Outcome::Interrupted,
        },
    }
}

/// The error that classification itself contributes.
///
/// A failed attempt already carries its own error; the only classification
/// error is a `test.fail` body that unexpectedly passed.
pub fn classification_error(modifier: TestModifier, attempts: &[Attempt]) -> Option<TestError> {
    if modifier == TestModifier::Fail
        && attempts
            .iter()
            .any(|attempt| attempt.status == AttemptStatus::Passed)
    {
        Some(TestError {
            message: "test was expected to fail but passed".to_string(),
            stack: None,
        })
    } else {
        None
    }
}

/// Apply the outcome contract to a result, filling retries and the
/// unexpected-pass error.
pub fn finalize_result(mut result: TestResult, modifier: TestModifier) -> TestResult {
    result.outcome = classify(modifier, &result.attempts);
    result.retries = result.attempts.len().saturating_sub(1) as u32;

    if let Some(error) = classification_error(modifier, &result.attempts) {
        result.error = Some(error);
    } else if result.outcome == Outcome::Failed && result.error.is_none() {
        result.error = result
            .attempts
            .last()
            .and_then(|attempt| attempt.error.clone());
    }

    result
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;

    fn attempt(status: AttemptStatus) -> Attempt {
        Attempt {
            status,
            duration_ms: 1,
            error: None,
        }
    }

    #[test]
    fn skip_and_fixme_are_never_executed() {
        assert_eq!(classify(TestModifier::Skip, &[]), Outcome::Skipped);
        assert_eq!(classify(TestModifier::Fixme, &[]), Outcome::Fixme);
        assert!(!TestModifier::Skip.executes());
        assert!(!TestModifier::Fixme.executes());
    }

    #[test]
    fn interrupted_attempts_are_never_green() {
        assert_eq!(
            classify(
                TestModifier::Normal,
                &[
                    attempt(AttemptStatus::Interrupted),
                    attempt(AttemptStatus::Passed)
                ]
            ),
            Outcome::Interrupted
        );
        assert_eq!(
            classify(TestModifier::Fail, &[attempt(AttemptStatus::Interrupted)]),
            Outcome::Interrupted
        );
    }

    #[test]
    fn a_planned_test_without_attempts_is_failed() {
        assert_eq!(classify(TestModifier::Normal, &[]), Outcome::Failed);
        assert_eq!(classify(TestModifier::Slow, &[]), Outcome::Failed);
    }
}
