//! The reporter input interface and a recording fake used by tests.

use crate::result::{RunSummary, TestResult};

/// The input every reporter receives.
///
/// Reporters get the same typed `TestResult` for each test and must render a
/// non-passed outcome as non-passed. The trait takes `&mut self` so stateful
/// reporters (JUnit buffering, HTML documents) can accumulate before the run
/// completes.
pub trait Reporter {
    /// Called once per completed test, in completion order.
    fn on_test_result(&mut self, result: &TestResult);

    /// Called once after the run with aggregate counts.
    fn on_complete(&mut self, summary: &RunSummary);

    /// Render the final report. Text reporters return the complete document;
    /// recorder-style implementations may return an empty string.
    fn render(&self) -> String {
        String::new()
    }
}

/// A reporter that records every result and the final summary unchanged.
///
/// This is the reference implementation used by the core contract tests; it is
/// also useful for asserting that an orchestrator does not rewrite outcomes.
#[derive(Debug, Default, Clone, PartialEq)]
pub struct RecordingReporter {
    pub results: Vec<TestResult>,
    pub summary: Option<RunSummary>,
}

impl Reporter for RecordingReporter {
    fn on_test_result(&mut self, result: &TestResult) {
        self.results.push(result.clone());
    }

    fn on_complete(&mut self, summary: &RunSummary) {
        self.summary = Some(summary.clone());
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;
    use crate::outcome::Outcome;

    #[test]
    fn recording_reporter_preserves_results_and_summary() {
        let results: Vec<TestResult> = Outcome::ALL
            .iter()
            .map(|outcome| TestResult::new("file", "test", Vec::new(), *outcome))
            .collect();
        let summary = RunSummary::from_results(&results);

        let mut reporter = RecordingReporter::default();
        for result in &results {
            reporter.on_test_result(result);
        }
        reporter.on_complete(&summary);

        assert_eq!(reporter.results, results);
        assert_eq!(reporter.summary, Some(summary));
    }
}
