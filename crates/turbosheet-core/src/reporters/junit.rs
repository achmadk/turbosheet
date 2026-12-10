//! JUnit XML reporter.

use crate::outcome::Outcome;
use crate::reporter::Reporter;
use crate::reporters::{display_name, format_log, Collected};
use crate::result::{RunSummary, TestResult};
use std::collections::BTreeMap;
use std::fmt::Write;

#[derive(Debug, Default)]
pub struct JunitReporter {
    collected: Collected,
}

impl Reporter for JunitReporter {
    fn on_test_result(&mut self, result: &TestResult) {
        self.collected.push(result);
    }

    fn on_complete(&mut self, summary: &RunSummary) {
        self.collected.complete(summary);
    }

    fn render(&self) -> String {
        let mut suites: BTreeMap<&str, Vec<&TestResult>> = BTreeMap::new();
        for result in &self.collected.results {
            suites.entry(result.file.as_str()).or_default().push(result);
        }

        let summary = self.collected.summary();
        let failures = summary.failed + summary.timed_out + summary.interrupted;
        let skipped = summary.skipped + summary.fixme + summary.expected_failure;
        let mut output = String::new();

        output.push_str("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
        output.push_str(&format!(
            "<testsuites name=\"turbosheet\" tests=\"{}\" failures=\"{}\" errors=\"0\" skipped=\"{}\" time=\"{}\">\n",
            summary.total,
            failures,
            skipped,
            seconds(summary.duration_ms)
        ));

        for (file, results) in suites {
            let suite_failures = results
                .iter()
                .filter(|result| result.outcome.is_hard_failure())
                .count();
            let suite_skipped = results
                .iter()
                .filter(|result| {
                    matches!(
                        result.outcome,
                        Outcome::Skipped | Outcome::Fixme | Outcome::ExpectedFailure
                    )
                })
                .count();
            let suite_time: u64 = results.iter().map(|result| result.duration_ms).sum();

            output.push_str(&format!(
                "  <testsuite name=\"{}\" tests=\"{}\" failures=\"{}\" skipped=\"{}\" time=\"{}\">\n",
                xml_escape(file),
                results.len(),
                suite_failures,
                suite_skipped,
                seconds(suite_time)
            ));

            for result in results {
                render_testcase(&mut output, result);
            }

            output.push_str("  </testsuite>\n");
        }

        output.push_str("</testsuites>\n");
        output
    }
}

fn render_testcase(output: &mut String, result: &TestResult) {
    let name = display_name(result);
    output.push_str(&format!(
        "    <testcase classname=\"{}\" name=\"{}\" time=\"{}\"",
        xml_escape(&result.file),
        xml_escape(&name),
        seconds(result.duration_ms)
    ));

    let mut body = String::new();
    match result.outcome {
        Outcome::Failed | Outcome::TimedOut | Outcome::Interrupted => {
            let message = result
                .error
                .as_ref()
                .map(|error| error.message.as_str())
                .unwrap_or("test failed");
            let details = result
                .error
                .as_ref()
                .and_then(|error| error.stack.as_deref())
                .unwrap_or(message);
            let _ = write!(
                body,
                "      <failure message=\"{}\">{}</failure>\n",
                xml_escape(message),
                xml_escape(details)
            );
        }
        Outcome::Skipped => body.push_str("      <skipped/>\n"),
        Outcome::Fixme => body.push_str("      <skipped message=\"fixme\"/>\n"),
        Outcome::ExpectedFailure => {
            body.push_str("      <skipped message=\"expected failure\"/>\n");
        }
        Outcome::Passed => {}
        Outcome::Flaky => {}
    }

    if !result.logs.is_empty() || result.outcome == Outcome::Flaky {
        let mut text = String::new();
        if result.outcome == Outcome::Flaky {
            text.push_str(&format!(
                "flaky after {} attempt(s)\n",
                result.attempts.len().max(1)
            ));
        }
        for entry in &result.logs {
            text.push_str(&format_log(entry));
            text.push('\n');
        }
        let _ = write!(
            body,
            "      <system-out>{}</system-out>\n",
            xml_escape(&text)
        );
    }

    if body.is_empty() {
        output.push_str("/>\n");
    } else {
        output.push_str(">\n");
        output.push_str(&body);
        output.push_str("    </testcase>\n");
    }
}

fn seconds(duration_ms: u64) -> String {
    format!("{:.3}", duration_ms as f64 / 1000.0)
}

pub fn xml_escape(text: &str) -> String {
    let mut escaped = String::with_capacity(text.len());
    for character in text.chars() {
        match character {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            '\'' => escaped.push_str("&apos;"),
            _ => escaped.push(character),
        }
    }
    escaped
}
