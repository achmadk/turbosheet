//! GitHub Actions annotations reporter.
//!
//! Logs are intentionally omitted here; they are attached by the JSON, JUnit,
//! HTML, list, line, and dot reporters. See `docs/reporters.md`.

use crate::outcome::Outcome;
use crate::reporter::Reporter;
use crate::reporters::{display_name, summary_line, Collected};
use crate::result::{RunSummary, TestResult};

#[derive(Debug, Default)]
pub struct GithubReporter {
    collected: Collected,
}

impl Reporter for GithubReporter {
    fn on_test_result(&mut self, result: &TestResult) {
        self.collected.push(result);
    }

    fn on_complete(&mut self, summary: &RunSummary) {
        self.collected.complete(summary);
    }

    fn render(&self) -> String {
        let mut output = String::new();
        for result in &self.collected.results {
            let name = display_name(result);
            match result.outcome {
                Outcome::Passed => {
                    output.push_str(&format!("✓ {name}\n"));
                }
                Outcome::Flaky => {
                    output.push_str(&format!(
                        "⚠ {name} (flaky after {} attempt(s))\n",
                        result.attempts.len().max(1)
                    ));
                }
                Outcome::Skipped | Outcome::Fixme | Outcome::ExpectedFailure => {
                    output.push_str(&format!("- {name} ({})\n", result.outcome.as_str()));
                }
                Outcome::Failed | Outcome::TimedOut | Outcome::Interrupted => {
                    let message = result
                        .error
                        .as_ref()
                        .map(|error| error.message.as_str())
                        .unwrap_or("test failed");
                    output.push_str(&format!(
                        "::error file={},title={}: {}::{}\n",
                        escape_property(&result.file),
                        result.outcome.as_str(),
                        escape_property(&name),
                        escape_data(message)
                    ));
                }
            }
        }
        output.push_str(&summary_line(&self.collected.summary()));
        output.push('\n');
        output
    }
}

fn escape_data(text: &str) -> String {
    text.replace('%', "%25")
        .replace('\r', "%0D")
        .replace('\n', "%0A")
}

fn escape_property(text: &str) -> String {
    escape_data(text)
        .replace(':', "%3A")
        .replace(',', "%2C")
}
