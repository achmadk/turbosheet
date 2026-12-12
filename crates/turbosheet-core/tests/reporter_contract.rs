#![allow(clippy::unwrap_used, clippy::expect_used)]

//! Reporter contract: golden output, deliberate failures, and log attachment.

use std::fs;
use std::path::Path;
use turbosheet_core::reporters::ReporterKind;
use turbosheet_core::{
    Attempt, AttemptStatus, LogEntry, LogSource, Outcome, RunSummary, TestAnnotation, TestError,
    TestResult, TestStep,
};

fn canonical_results() -> Vec<TestResult> {
    let mut passed = TestResult::new(
        "/tmp/example.tsheet.ts",
        "renders a passing test",
        vec!["suite".to_string()],
        Outcome::Passed,
    );
    passed.duration_ms = 12;
    passed.attempts = vec![Attempt {
        status: AttemptStatus::Passed,
        duration_ms: 12,
        error: None,
    }];
    passed.logs = vec![LogEntry {
        source: LogSource::Console,
        message: "hello from pass".to_string(),
    }];

    let mut failed = TestResult::new(
        "/tmp/example.tsheet.ts",
        "renders a failing test",
        vec!["suite".to_string()],
        Outcome::Failed,
    );
    failed.duration_ms = 34;
    failed.error = Some(TestError {
        message: "boom".to_string(),
        stack: Some("Error: boom\n    at test.ts:1:1".to_string()),
    });
    failed.attempts = vec![Attempt {
        status: AttemptStatus::Failed,
        duration_ms: 34,
        error: failed.error.clone(),
    }];
    failed.logs = vec![LogEntry {
        source: LogSource::Console,
        message: "about to fail".to_string(),
    }];

    vec![passed, failed]
}

fn render(kind: ReporterKind) -> String {
    let results = canonical_results();
    let summary = RunSummary::from_results(&results);
    let mut reporter = kind.create();
    for result in &results {
        reporter.on_test_result(result);
    }
    reporter.on_complete(&summary);
    reporter.render()
}

fn golden_path(kind: ReporterKind) -> std::path::PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/golden")
        .join(format!("{}.txt", kind.as_str()))
}

#[test]
fn golden_reports_match() {
    let mut mismatches = Vec::new();
    for kind in ReporterKind::ALL {
        let actual = render(kind);
        let path = golden_path(kind);
        match fs::read_to_string(&path) {
            Ok(expected) if expected.replace("\r\n", "\n") == actual => {}
            Ok(expected) => {
                let expected = expected.replace("\r\n", "\n");
                mismatches.push(format!(
                    "### {} (golden: {})\n--- expected ---\n{expected}\n--- actual ---\n{actual}",
                    kind,
                    path.display()
                ));
            }
            Err(_) => mismatches.push(format!(
                "### {} (missing golden: {})\n--- actual ---\n{actual}",
                kind,
                path.display()
            )),
        }
    }

    assert!(
        mismatches.is_empty(),
        "reporter golden mismatches:\n{}",
        mismatches.join("\n")
    );
}

#[test]
fn every_reporter_identifies_the_deliberate_failure() {
    for kind in ReporterKind::ALL {
        let output = render(kind);
        assert!(output.contains("boom"), "{} hides the error", kind);
        assert!(
            !output.contains("[passed] suite > renders a failing test"),
            "{} rendered a failing test as passed",
            kind
        );
    }

    assert!(render(ReporterKind::List).contains("[failed] suite > renders a failing test"));
    assert!(render(ReporterKind::Line).contains("[failed] /tmp/example.tsheet.ts"));
    assert!(render(ReporterKind::Dot).contains('F'));
    assert!(render(ReporterKind::Junit).contains("<failure message=\"boom\">"));
    assert!(render(ReporterKind::Html).contains("class=\"failed\""));
    assert!(render(ReporterKind::Github).contains("::error file="));

    let json: serde_json::Value =
        serde_json::from_str(&render(ReporterKind::Json)).expect("valid JSON report");
    assert_eq!(json["results"][1]["outcome"], "failed");
}

#[test]
fn every_outcome_round_trips_through_every_reporter() {
    let results: Vec<TestResult> = Outcome::ALL
        .iter()
        .map(|outcome| {
            let mut result = TestResult::new(
                "/tmp/all.tsheet.ts",
                outcome.as_str(),
                vec!["all".to_string()],
                *outcome,
            );
            result.duration_ms = 1;
            if outcome.is_hard_failure() {
                result.error = Some(TestError {
                    message: format!("{} error", outcome.as_str()),
                    stack: None,
                });
            }
            result
        })
        .collect();
    let summary = RunSummary::from_results(&results);

    for kind in ReporterKind::ALL {
        let mut reporter = kind.create();
        for result in &results {
            reporter.on_test_result(result);
        }
        reporter.on_complete(&summary);
        let output = reporter.render();

        if kind == ReporterKind::Json {
            let json: serde_json::Value = serde_json::from_str(&output).expect("valid JSON");
            let outcomes: Vec<&str> = json["results"]
                .as_array()
                .expect("results array")
                .iter()
                .map(|result| result["outcome"].as_str().expect("outcome"))
                .collect();
            for outcome in Outcome::ALL {
                assert!(
                    outcomes.contains(&outcome.as_str()),
                    "json missing {outcome:?}"
                );
            }
        } else if kind == ReporterKind::Junit {
            assert!(output.contains("<failure message=\"failed error\">"));
            assert!(output.contains("<failure message=\"timedOut error\">"));
            assert!(output.contains("<failure message=\"interrupted error\">"));
            assert!(output.contains("<skipped/>"));
            assert!(output.contains("<skipped message=\"fixme\"/>"));
        } else if kind == ReporterKind::Dot {
            assert_eq!(output.lines().next().expect("dot line").chars().count(), 8);
        } else {
            for outcome in Outcome::ALL {
                assert!(
                    output.contains(outcome.as_str()),
                    "{} missing {outcome:?}",
                    kind
                );
            }
        }
    }
}

#[test]
fn captured_logs_appear_in_the_documented_reporters() {
    for kind in [
        ReporterKind::List,
        ReporterKind::Line,
        ReporterKind::Dot,
        ReporterKind::Json,
        ReporterKind::Junit,
        ReporterKind::Html,
    ] {
        let output = render(kind);
        assert!(
            output.contains("hello from pass"),
            "{} dropped the passing test's logs",
            kind
        );
        assert!(
            output.contains("about to fail"),
            "{} dropped the failing test's logs",
            kind
        );
    }

    assert!(
        !render(ReporterKind::Github).contains("hello from pass"),
        "github annotations should stay compact and omit logs"
    );
}

#[test]
fn steps_and_annotations_reach_json_and_html() {
    let mut result = TestResult::new(
        "/tmp/steps.tsheet.ts",
        "records steps",
        vec!["steps".to_string()],
        Outcome::Failed,
    );
    result.annotations = vec![TestAnnotation {
        annotation_type: "issue".to_string(),
        description: Some("BUG-1".to_string()),
    }];
    result.steps = vec![TestStep {
        title: "outer step".to_string(),
        category: "test.step".to_string(),
        duration_ms: 5,
        error: None,
        steps: vec![TestStep {
            title: "inner step".to_string(),
            category: "test.step".to_string(),
            duration_ms: 2,
            error: Some(TestError {
                message: "step boom".to_string(),
                stack: None,
            }),
            steps: Vec::new(),
        }],
    }];
    let summary = RunSummary::from_results(std::slice::from_ref(&result));

    let mut json_reporter = ReporterKind::Json.create();
    json_reporter.on_test_result(&result);
    json_reporter.on_complete(&summary);
    let json: serde_json::Value =
        serde_json::from_str(&json_reporter.render()).expect("valid JSON report");
    assert_eq!(json["results"][0]["annotations"][0]["type"], "issue");
    assert_eq!(json["results"][0]["annotations"][0]["description"], "BUG-1");
    assert_eq!(json["results"][0]["steps"][0]["title"], "outer step");
    assert_eq!(
        json["results"][0]["steps"][0]["steps"][0]["title"],
        "inner step"
    );
    assert_eq!(
        json["results"][0]["steps"][0]["steps"][0]["error"]["message"],
        "step boom"
    );

    let mut html_reporter = ReporterKind::Html.create();
    html_reporter.on_test_result(&result);
    html_reporter.on_complete(&summary);
    let html = html_reporter.render();
    assert!(html.contains("issue: BUG-1"), "html dropped the annotation");
    assert!(html.contains("outer step"), "html dropped the outer step");
    assert!(html.contains("inner step"), "html dropped the nested step");
    assert!(html.contains("step boom"), "html dropped the step error");
}

#[test]
fn reporter_selection_never_falls_back() {
    for kind in ReporterKind::ALL {
        assert_eq!(
            kind.as_str().parse::<ReporterKind>(),
            Ok(kind),
            "{} did not parse",
            kind
        );
    }
    assert!("nope".parse::<ReporterKind>().is_err());
    assert!("LIST".parse::<ReporterKind>().is_ok());
}
