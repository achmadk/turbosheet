//! Terminal reporters: list, line, and dot.

use crate::reporter::Reporter;
use crate::reporters::{
    display_name, format_duration, push_indented, push_logs, summary_line, Collected,
};
use crate::result::{RunSummary, TestResult};

/// One block per test with error, stack, and captured logs.
#[derive(Debug, Default)]
pub struct ListReporter {
    collected: Collected,
}

impl Reporter for ListReporter {
    fn on_test_result(&mut self, result: &TestResult) {
        self.collected.push(result);
    }

    fn on_complete(&mut self, summary: &RunSummary) {
        self.collected.complete(summary);
    }

    fn render(&self) -> String {
        let mut output = String::new();
        for result in &self.collected.results {
            output.push_str(&format!(
                "[{}] {} ({})\n",
                result.outcome.as_str(),
                display_name(result),
                format_duration(result.duration_ms)
            ));
            output.push_str(&format!("  file: {}\n", result.file));
            if let Some(error) = &result.error {
                push_indented(&mut output, "  error: ", &error.message);
                if let Some(stack) = &error.stack {
                    push_indented(&mut output, "  stack: ", stack);
                }
            }
            push_logs(&mut output, "  log ", result);
        }
        output.push_str(&summary_line(&self.collected.summary()));
        output.push('\n');
        output
    }
}

/// Exactly one line per test, with logs collapsed onto that line.
#[derive(Debug, Default)]
pub struct LineReporter {
    collected: Collected,
}

impl Reporter for LineReporter {
    fn on_test_result(&mut self, result: &TestResult) {
        self.collected.push(result);
    }

    fn on_complete(&mut self, summary: &RunSummary) {
        self.collected.complete(summary);
    }

    fn render(&self) -> String {
        let mut output = String::new();
        for result in &self.collected.results {
            output.push_str(&format!(
                "[{}] {} :: {} ({})",
                result.outcome.as_str(),
                result.file,
                display_name(result),
                format_duration(result.duration_ms)
            ));
            if let Some(error) = &result.error {
                let first_line = error.message.lines().next().unwrap_or_default();
                output.push_str(" :: ");
                output.push_str(first_line);
            }
            if !result.logs.is_empty() {
                output.push_str(" | logs:");
                for entry in &result.logs {
                    output.push(' ');
                    output.push_str(&crate::reporters::format_log(entry));
                    output.push(';');
                }
            }
            output.push('\n');
        }
        output.push_str(&summary_line(&self.collected.summary()));
        output.push('\n');
        output
    }
}

/// One character per test, with failure details and captured logs below.
#[derive(Debug, Default)]
pub struct DotReporter {
    collected: Collected,
}

impl Reporter for DotReporter {
    fn on_test_result(&mut self, result: &TestResult) {
        self.collected.push(result);
    }

    fn on_complete(&mut self, summary: &RunSummary) {
        self.collected.complete(summary);
    }

    fn render(&self) -> String {
        let mut output = String::new();
        for result in &self.collected.results {
            output.push(mark(result));
        }
        output.push('\n');
        output.push('\n');

        for result in &self.collected.results {
            if !result.outcome.is_hard_failure() {
                continue;
            }
            output.push_str(&format!(
                "[{}] {} ({})\n",
                result.outcome.as_str(),
                display_name(result),
                format_duration(result.duration_ms)
            ));
            output.push_str(&format!("  file: {}\n", result.file));
            if let Some(error) = &result.error {
                push_indented(&mut output, "  error: ", &error.message);
            }
        }

        let with_logs: Vec<&TestResult> = self
            .collected
            .results
            .iter()
            .filter(|result| !result.logs.is_empty())
            .collect();
        if !with_logs.is_empty() {
            output.push_str("Logs:\n");
            for result in with_logs {
                output.push_str(&format!("  {}\n", display_name(result)));
                push_logs(&mut output, "    ", result);
            }
        }

        output.push_str(&summary_line(&self.collected.summary()));
        output.push('\n');
        output
    }
}

fn mark(result: &TestResult) -> char {
    match result.outcome {
        crate::outcome::Outcome::Passed => '.',
        crate::outcome::Outcome::Failed => 'F',
        crate::outcome::Outcome::TimedOut => 'T',
        crate::outcome::Outcome::Skipped => '-',
        crate::outcome::Outcome::Fixme => 'x',
        crate::outcome::Outcome::ExpectedFailure => 'e',
        crate::outcome::Outcome::Flaky => 'f',
        crate::outcome::Outcome::Interrupted => 'I',
    }
}
