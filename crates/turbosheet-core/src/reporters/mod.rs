//! Reporter implementations and selection.
//!
//! Every reporter receives the same typed [`TestResult`]. None of them may
//! render a non-passed outcome as passed; the golden tests and the deliberate
//! failure test pin that rule for every format.

pub mod github;
pub mod html;
pub mod json;
pub mod junit;
pub mod terminal;

use crate::reporter::Reporter;
use crate::result::{LogEntry, LogSource, RunSummary, TestResult};
use std::fmt;
use std::str::FromStr;
use thiserror::Error;

pub use github::GithubReporter;
pub use html::HtmlReporter;
pub use json::JsonReporter;
pub use junit::JunitReporter;
pub use terminal::{DotReporter, LineReporter, ListReporter};

/// The seven reporter formats the CLI accepts.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ReporterKind {
    List,
    Line,
    Dot,
    Json,
    Junit,
    Html,
    Github,
}

impl ReporterKind {
    pub const ALL: [Self; 7] = [
        Self::List,
        Self::Line,
        Self::Dot,
        Self::Json,
        Self::Junit,
        Self::Html,
        Self::Github,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::List => "list",
            Self::Line => "line",
            Self::Dot => "dot",
            Self::Json => "json",
            Self::Junit => "junit",
            Self::Html => "html",
            Self::Github => "github",
        }
    }

    /// Construct a fresh reporter. The CLI never falls back to another format.
    pub fn create(self) -> Box<dyn Reporter> {
        match self {
            Self::List => Box::new(ListReporter::default()),
            Self::Line => Box::new(LineReporter::default()),
            Self::Dot => Box::new(DotReporter::default()),
            Self::Json => Box::new(JsonReporter::default()),
            Self::Junit => Box::new(JunitReporter::default()),
            Self::Html => Box::new(HtmlReporter::default()),
            Self::Github => Box::new(GithubReporter::default()),
        }
    }
}

impl fmt::Display for ReporterKind {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(self.as_str())
    }
}

/// An unrecognized reporter name.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
#[error("unknown reporter '{name}'; expected one of: list, line, dot, json, junit, html, github")]
pub struct ReporterKindError {
    pub name: String,
}

impl FromStr for ReporterKind {
    type Err = ReporterKindError;

    fn from_str(name: &str) -> Result<Self, Self::Err> {
        match name.to_ascii_lowercase().as_str() {
            "list" => Ok(Self::List),
            "line" => Ok(Self::Line),
            "dot" => Ok(Self::Dot),
            "json" => Ok(Self::Json),
            "junit" => Ok(Self::Junit),
            "html" => Ok(Self::Html),
            "github" => Ok(Self::Github),
            _ => Err(ReporterKindError {
                name: name.to_string(),
            }),
        }
    }
}

/// Shared accumulation for stateful reporters.
#[derive(Debug, Default)]
pub struct Collected {
    pub results: Vec<TestResult>,
    pub summary: Option<RunSummary>,
}

impl Collected {
    pub fn push(&mut self, result: &TestResult) {
        self.results.push(result.clone());
    }

    pub fn complete(&mut self, summary: &RunSummary) {
        self.summary = Some(summary.clone());
    }

    pub fn summary(&self) -> RunSummary {
        self.summary
            .clone()
            .unwrap_or_else(|| RunSummary::from_results(&self.results))
    }
}

/// Suite path plus test name, for human-readable output.
pub fn display_name(result: &TestResult) -> String {
    let mut parts = result.suite_path.clone();
    parts.push(result.test_name.clone());
    parts.join(" > ")
}

/// The one summary line every terminal reporter ends with.
pub fn summary_line(summary: &RunSummary) -> String {
    format!(
        "Tests: {} total, {} passed, {} failed, {} timedOut, {} skipped, {} fixme, {} expectedFailure, {} flaky, {} interrupted ({}ms)",
        summary.total,
        summary.passed,
        summary.failed,
        summary.timed_out,
        summary.skipped,
        summary.fixme,
        summary.expected_failure,
        summary.flaky,
        summary.interrupted,
        summary.duration_ms
    )
}

/// A stable short duration used by every text reporter.
pub fn format_duration(duration_ms: u64) -> String {
    format!("{duration_ms}ms")
}

pub fn log_label(source: LogSource) -> &'static str {
    match source {
        LogSource::Console => "console",
        LogSource::Stdout => "stdout",
        LogSource::Stderr => "stderr",
    }
}

pub fn format_log(entry: &LogEntry) -> String {
    format!("[{}] {}", log_label(entry.source), entry.message)
}

/// Append every line of `text` with `prefix` in front.
pub fn push_indented(output: &mut String, prefix: &str, text: &str) {
    for line in text.lines() {
        output.push_str(prefix);
        output.push_str(line);
        output.push('\n');
    }
    if text.is_empty() {
        output.push_str(prefix);
        output.push('\n');
    }
}

/// Append a test's captured logs, one `prefix` line each.
pub fn push_logs(output: &mut String, prefix: &str, result: &TestResult) {
    for entry in &result.logs {
        output.push_str(prefix);
        output.push_str(&format_log(entry));
        output.push('\n');
    }
}

pub fn hard_failure(result: &TestResult) -> bool {
    result.outcome.is_hard_failure()
}
