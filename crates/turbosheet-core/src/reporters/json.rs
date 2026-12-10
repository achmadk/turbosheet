//! JSON reporter: the full typed result and summary, nothing rewritten.

use crate::reporter::Reporter;
use crate::reporters::Collected;
use crate::result::{RunSummary, TestResult};
use serde::Serialize;

#[derive(Debug, Default)]
pub struct JsonReporter {
    collected: Collected,
}

#[derive(Serialize)]
struct JsonDocument<'a> {
    summary: &'a RunSummary,
    results: &'a [TestResult],
}

impl Reporter for JsonReporter {
    fn on_test_result(&mut self, result: &TestResult) {
        self.collected.push(result);
    }

    fn on_complete(&mut self, summary: &RunSummary) {
        self.collected.complete(summary);
    }

    fn render(&self) -> String {
        let summary = self.collected.summary();
        let document = JsonDocument {
            summary: &summary,
            results: &self.collected.results,
        };
        let mut output = serde_json::to_string_pretty(&document)
            .unwrap_or_else(|error| format!("{{\"error\":\"{error}\"}}"));
        output.push('\n');
        output
    }
}
