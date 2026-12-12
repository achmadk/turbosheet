#![allow(clippy::unwrap_used, clippy::expect_used)]

//! Contract tests for the pure-Rust runner core.
//!
//! These tests pin the behaviour that the worker runtime, CLI, and reporters
//! build on. They must not need Node, a browser, or a native module.

use std::path::PathBuf;

use turbosheet_core::{
    classify::{classify, finalize_result},
    collection::{
        fail_closed_results, CollectionFailure, CollectionFailureKind, CollectionOutcome,
    },
    config::TimeoutConfig,
    exit_code::exit_code,
    outcome::Outcome,
    plan::{
        CollectedFile, HookDefinition, HookKind, PlanBuilder, PlannedHook, SuiteDefinition,
        SuiteType, TestDefinition, TestModifier,
    },
    protocol::{decode_frame, encode_frame, read_frame, write_frame, Frame, MAX_FRAME_BYTES},
    reporter::{RecordingReporter, Reporter},
    result::{
        Artifact, Attempt, AttemptStatus, LogEntry, LogSource, RunSummary, TestError, TestResult,
    },
};

fn attempt(status: AttemptStatus) -> Attempt {
    Attempt {
        status,
        duration_ms: 10,
        error: None,
    }
}

fn failed_attempt(message: &str) -> Attempt {
    Attempt {
        status: AttemptStatus::Failed,
        duration_ms: 10,
        error: Some(TestError {
            message: message.to_string(),
            stack: None,
        }),
    }
}

fn result_with_outcome(outcome: Outcome) -> TestResult {
    TestResult {
        file: "/tmp/example.tsheet.ts".to_string(),
        test_name: "example".to_string(),
        suite_path: vec!["suite".to_string()],
        project: Some("project".to_string()),
        outcome,
        error: None,
        duration_ms: 12,
        attempts: vec![attempt(AttemptStatus::Passed)],
        retries: 0,
        logs: Vec::new(),
        artifacts: Vec::new(),
        steps: Vec::new(),
        annotations: Vec::new(),
    }
}

fn test_definition(id: &str, suite_path: &[&str], modifier: TestModifier) -> TestDefinition {
    TestDefinition {
        id: id.to_string(),
        name: format!("test {id}"),
        suite_path: suite_path.iter().map(|part| part.to_string()).collect(),
        modifier,
        timeout_ms: None,
    }
}

fn hook_definition(id: &str, kind: HookKind, suite_path: &[&str]) -> HookDefinition {
    HookDefinition {
        id: id.to_string(),
        kind,
        suite_path: suite_path.iter().map(|part| part.to_string()).collect(),
        timeout_ms: None,
    }
}

fn hook_ids(hooks: &[PlannedHook]) -> Vec<&str> {
    hooks.iter().map(|hook| hook.id.as_str()).collect()
}

#[test]
fn outcomes_round_trip_and_serialize_to_documented_names() {
    let expected = [
        (Outcome::Passed, "passed"),
        (Outcome::Failed, "failed"),
        (Outcome::TimedOut, "timedOut"),
        (Outcome::Skipped, "skipped"),
        (Outcome::Fixme, "fixme"),
        (Outcome::ExpectedFailure, "expectedFailure"),
        (Outcome::Flaky, "flaky"),
        (Outcome::Interrupted, "interrupted"),
    ];
    assert_eq!(Outcome::ALL.len(), expected.len());

    for (outcome, name) in expected {
        assert_eq!(outcome.as_str(), name);
        let json = serde_json::to_string(&outcome).expect("serialize outcome");
        assert_eq!(json, format!("\"{name}\""));
        let decoded: Outcome = serde_json::from_str(&json).expect("deserialize outcome");
        assert_eq!(decoded, outcome);
    }
}

#[test]
fn test_results_round_trip_every_field() {
    let result = TestResult {
        file: "/tmp/spec.tsheet.ts".to_string(),
        test_name: "keeps state".to_string(),
        suite_path: vec!["outer".to_string(), "inner".to_string()],
        project: Some("chromium".to_string()),
        outcome: Outcome::Flaky,
        error: Some(TestError {
            message: "first attempt failed".to_string(),
            stack: Some("at line 1".to_string()),
        }),
        duration_ms: 42,
        attempts: vec![
            Attempt {
                status: AttemptStatus::Failed,
                duration_ms: 10,
                error: Some(TestError {
                    message: "first attempt failed".to_string(),
                    stack: None,
                }),
            },
            Attempt {
                status: AttemptStatus::Passed,
                duration_ms: 32,
                error: None,
            },
        ],
        retries: 1,
        logs: vec![LogEntry {
            source: LogSource::Console,
            message: "hello".to_string(),
        }],
        artifacts: vec![Artifact {
            kind: "screenshot".to_string(),
            path: "test-results/a.png".to_string(),
        }],
        steps: Vec::new(),
        annotations: Vec::new(),
    };

    let json = serde_json::to_string(&result).expect("serialize result");
    let decoded: TestResult = serde_json::from_str(&json).expect("deserialize result");
    assert_eq!(decoded, result);

    let value: serde_json::Value = serde_json::from_str(&json).expect("parse json");
    assert!(value.get("testName").is_some());
    assert!(value.get("suitePath").is_some());
    assert!(value.get("durationMs").is_some());
    assert!(value.get("attempts").is_some());
    assert!(value.get("artifacts").is_some());
}

#[test]
fn collection_failures_are_fail_closed() {
    let path = PathBuf::from("/tmp/broken.tsheet.ts");
    let cases = [
        (CollectionFailureKind::Read, "permission denied"),
        (CollectionFailureKind::Parse, "unexpected token"),
        (CollectionFailureKind::Transform, "unsupported syntax"),
        (CollectionFailureKind::Import, "module not found"),
        (CollectionFailureKind::TopLevelThrow, "boom"),
    ];

    for (kind, message) in cases {
        let outcomes = vec![CollectionOutcome::Failed {
            file: path.clone(),
            failure: CollectionFailure {
                kind,
                message: message.to_string(),
            },
        }];
        let results = fail_closed_results(&outcomes);
        assert_eq!(results.len(), 1, "{kind:?}");
        let result = &results[0];
        assert_eq!(result.outcome, Outcome::Failed, "{kind:?}");
        assert_eq!(result.file, path.to_string_lossy(), "{kind:?}");
        let error = result
            .error
            .as_ref()
            .expect("collection error")
            .message
            .clone();
        assert!(error.contains(message), "{kind:?}: {error}");
        assert!(error.contains(kind.label()), "{kind:?}: {error}");
        assert_ne!(exit_code(&results), 0, "{kind:?}");
    }
}

#[test]
fn zero_collected_tests_is_a_failure() {
    let file = PathBuf::from("/tmp/empty.tsheet.ts");
    let collected = CollectedFile {
        file: file.clone(),
        project: None,
        tests: Vec::new(),
        hooks: Vec::new(),
        suites: Vec::new(),
    };

    let results = fail_closed_results(&[CollectionOutcome::Ready(collected)]);
    assert_eq!(results.len(), 1);
    assert_eq!(results[0].outcome, Outcome::Failed);
    assert_eq!(results[0].file, file.to_string_lossy());
    let error = results[0]
        .error
        .as_ref()
        .expect("zero-collected error")
        .message
        .clone();
    assert!(error.contains("no tests collected"), "{error}");
    assert_ne!(exit_code(&results), 0);
}

#[test]
fn successfully_collected_files_produce_no_failure_results() {
    let collected = CollectedFile {
        file: PathBuf::from("/tmp/good.tsheet.ts"),
        project: None,
        tests: vec![test_definition("t1", &[], TestModifier::Normal)],
        hooks: Vec::new(),
        suites: Vec::new(),
    };

    let results = fail_closed_results(&[CollectionOutcome::Ready(collected)]);
    assert!(results.is_empty());
}

#[test]
fn modifiers_and_retries_are_classified() {
    assert_eq!(classify(TestModifier::Skip, &[]), Outcome::Skipped);
    assert_eq!(classify(TestModifier::Fixme, &[]), Outcome::Fixme);
    assert!(!TestModifier::Skip.executes());
    assert!(!TestModifier::Fixme.executes());

    assert_eq!(
        classify(TestModifier::Normal, &[attempt(AttemptStatus::Passed)]),
        Outcome::Passed
    );
    assert_eq!(
        classify(TestModifier::Fail, &[attempt(AttemptStatus::Failed)]),
        Outcome::ExpectedFailure
    );

    let mut unexpected_pass = result_with_outcome(Outcome::Passed);
    unexpected_pass.attempts = vec![attempt(AttemptStatus::Passed)];
    let unexpected_pass = finalize_result(unexpected_pass, TestModifier::Fail);
    assert_eq!(unexpected_pass.outcome, Outcome::Failed);
    let error = unexpected_pass
        .error
        .as_ref()
        .expect("unexpected pass error")
        .message
        .clone();
    assert!(error.contains("expected to fail but passed"), "{error}");

    let flaky_attempts = vec![failed_attempt("first"), attempt(AttemptStatus::Passed)];
    assert_eq!(
        classify(TestModifier::Normal, &flaky_attempts),
        Outcome::Flaky
    );
    let mut flaky = result_with_outcome(Outcome::Passed);
    flaky.attempts = flaky_attempts;
    let flaky = finalize_result(flaky, TestModifier::Normal);
    assert_eq!(flaky.outcome, Outcome::Flaky);
    assert_eq!(flaky.retries, 1);
    assert_eq!(flaky.attempts.len(), 2);

    let exhausted = vec![
        failed_attempt("one"),
        failed_attempt("two"),
        failed_attempt("three"),
    ];
    assert_eq!(classify(TestModifier::Normal, &exhausted), Outcome::Failed);
    let mut exhausted_result = result_with_outcome(Outcome::Passed);
    exhausted_result.attempts = exhausted;
    let exhausted_result = finalize_result(exhausted_result, TestModifier::Normal);
    assert_eq!(exhausted_result.outcome, Outcome::Failed);
    assert_eq!(exhausted_result.retries, 2);
    assert_eq!(exhausted_result.attempts.len(), 3);
}

#[test]
fn exit_codes_are_zero_only_for_success_outcomes() {
    for outcome in [
        Outcome::Passed,
        Outcome::Skipped,
        Outcome::Fixme,
        Outcome::ExpectedFailure,
        Outcome::Flaky,
    ] {
        assert_eq!(exit_code(&[result_with_outcome(outcome)]), 0, "{outcome:?}");
    }

    for outcome in [Outcome::Failed, Outcome::TimedOut, Outcome::Interrupted] {
        assert_ne!(exit_code(&[result_with_outcome(outcome)]), 0, "{outcome:?}");
    }

    assert_ne!(exit_code(&[]), 0, "an empty run is not a success");
    assert_ne!(
        exit_code(&[
            result_with_outcome(Outcome::Passed),
            result_with_outcome(Outcome::Interrupted),
        ]),
        0
    );
}

#[test]
fn protocol_frames_round_trip() {
    let plans = PlanBuilder::new("/tmp/example.tsheet.ts")
        .with_tests(vec![test_definition(
            "t1",
            &["suite"],
            TestModifier::Normal,
        )])
        .build()
        .expect("build plan");

    let frames = vec![
        Frame::Hello {
            protocol_version: 1,
            run_id: "run-1".to_string(),
            token: "secret".to_string(),
        },
        Frame::Load {
            file: "/tmp/example.tsheet.ts".to_string(),
        },
        Frame::Loaded {
            file: "/tmp/example.tsheet.ts".to_string(),
            tests: vec![test_definition("t1", &["suite"], TestModifier::Normal)],
            hooks: vec![hook_definition("h1", HookKind::BeforeEach, &["suite"])],
            suites: vec![SuiteDefinition {
                path: vec!["suite".to_string()],
                suite_type: SuiteType::Default,
            }],
        },
        Frame::Run { plans },
        Frame::Result {
            result: result_with_outcome(Outcome::Failed),
        },
        Frame::Log {
            test_id: Some("t1".to_string()),
            source: LogSource::Stdout,
            message: "hello".to_string(),
        },
        Frame::Error {
            message: "boom".to_string(),
            file: Some("/tmp/example.tsheet.ts".to_string()),
        },
        Frame::Shutdown { grace_ms: 500 },
    ];

    for frame in frames {
        let bytes = encode_frame(&frame).expect("encode frame");
        let decoded = decode_frame(&bytes).expect("decode frame");
        assert_eq!(decoded, frame);
    }
}

#[test]
fn protocol_handles_a_payload_larger_than_one_read_buffer() {
    let message = "x".repeat(64 * 1024 + 17);
    let frame = Frame::Log {
        test_id: Some("t1".to_string()),
        source: LogSource::Console,
        message: message.clone(),
    };

    let bytes = encode_frame(&frame).expect("encode large frame");
    assert!(bytes.len() > 64 * 1024);
    let decoded = decode_frame(&bytes).expect("decode large frame");
    match decoded {
        Frame::Log {
            message: decoded_message,
            ..
        } => assert_eq!(decoded_message, message),
        other => panic!("unexpected frame: {other:?}"),
    }
}

#[test]
fn protocol_codec_works_over_a_stream() {
    let frames = vec![
        Frame::Load {
            file: "/tmp/example.tsheet.ts".to_string(),
        },
        Frame::Shutdown { grace_ms: 250 },
    ];

    let mut stream = Vec::new();
    for frame in &frames {
        write_frame(&mut stream, frame).expect("write frame");
    }

    let mut cursor = std::io::Cursor::new(stream);
    for expected in frames {
        let actual = read_frame(&mut cursor).expect("read frame");
        assert_eq!(actual, expected);
    }
}

#[test]
fn malformed_frames_are_rejected() {
    assert!(decode_frame(&[]).is_err(), "missing length prefix");
    assert!(decode_frame(&[0, 0, 1]).is_err(), "truncated length prefix");
    assert!(
        decode_frame(&[0, 0, 0, 5, 1, 2]).is_err(),
        "truncated payload"
    );

    let mut oversized = ((MAX_FRAME_BYTES + 1) as u32).to_be_bytes().to_vec();
    oversized.extend_from_slice(&[0, 0, 0, 0]);
    assert!(decode_frame(&oversized).is_err(), "oversized frame");

    assert!(
        decode_frame(&[0, 0, 0, 1, 0xff]).is_err(),
        "invalid CBOR payload"
    );
}

#[test]
fn plan_builder_retains_skipped_tests_and_real_paths() {
    let file = PathBuf::from("/tmp/project/tests/example.tsheet.ts");
    let plans = PlanBuilder::new(file.clone())
        .project("chromium")
        .with_tests(vec![
            test_definition("normal", &["suite"], TestModifier::Normal),
            test_definition("skipped", &["suite"], TestModifier::Skip),
            test_definition("fixme", &["suite"], TestModifier::Fixme),
        ])
        .build()
        .expect("build plans");

    assert_eq!(plans.len(), 3);
    assert_eq!(plans[0].test_id, "normal");
    assert_eq!(plans[1].test_id, "skipped");
    assert_eq!(plans[2].test_id, "fixme");

    for plan in &plans {
        assert_eq!(plan.file_path, file);
        assert_eq!(plan.project.as_deref(), Some("chromium"));
    }

    assert!(plans[0].should_execute());
    assert!(!plans[1].should_execute());
    assert!(!plans[2].should_execute());
    assert_eq!(plans[1].modifier, TestModifier::Skip);
    assert_eq!(plans[2].modifier, TestModifier::Fixme);
}

#[test]
fn plans_order_hooks_parent_first_and_child_first_with_one_after_all() {
    let hooks = vec![
        hook_definition("root-before-all", HookKind::BeforeAll, &[]),
        hook_definition("parent-before-all", HookKind::BeforeAll, &["parent"]),
        hook_definition(
            "child-before-all",
            HookKind::BeforeAll,
            &["parent", "child"],
        ),
        hook_definition("root-before-each", HookKind::BeforeEach, &[]),
        hook_definition("parent-before-each", HookKind::BeforeEach, &["parent"]),
        hook_definition(
            "child-before-each",
            HookKind::BeforeEach,
            &["parent", "child"],
        ),
        hook_definition(
            "child-after-each",
            HookKind::AfterEach,
            &["parent", "child"],
        ),
        hook_definition("parent-after-each", HookKind::AfterEach, &["parent"]),
        hook_definition("root-after-each", HookKind::AfterEach, &[]),
        hook_definition("child-after-all", HookKind::AfterAll, &["parent", "child"]),
        hook_definition("parent-after-all", HookKind::AfterAll, &["parent"]),
        hook_definition("root-after-all", HookKind::AfterAll, &[]),
    ];

    let plans = PlanBuilder::new("/tmp/example.tsheet.ts")
        .with_tests(vec![
            test_definition("parent-test", &["parent"], TestModifier::Normal),
            test_definition("child-test", &["parent", "child"], TestModifier::Normal),
        ])
        .with_hooks(hooks)
        .build()
        .expect("build plans");

    assert_eq!(
        hook_ids(&plans[0].before_all),
        vec!["root-before-all", "parent-before-all"]
    );
    assert_eq!(
        hook_ids(&plans[0].before_each),
        vec!["root-before-each", "parent-before-each"]
    );
    assert_eq!(
        hook_ids(&plans[0].after_each),
        vec!["parent-after-each", "root-after-each"]
    );
    assert!(plans[0].after_all.is_empty());

    assert_eq!(hook_ids(&plans[1].before_all), vec!["child-before-all"]);
    assert_eq!(
        hook_ids(&plans[1].before_each),
        vec![
            "root-before-each",
            "parent-before-each",
            "child-before-each"
        ]
    );
    assert_eq!(
        hook_ids(&plans[1].after_each),
        vec!["child-after-each", "parent-after-each", "root-after-each"]
    );
    assert_eq!(
        hook_ids(&plans[1].after_all),
        vec!["child-after-all", "parent-after-all", "root-after-all"]
    );

    let mut all_after_all: Vec<&str> = plans
        .iter()
        .flat_map(|plan| hook_ids(&plan.after_all))
        .collect();
    all_after_all.sort_unstable();
    assert_eq!(
        all_after_all,
        vec!["child-after-all", "parent-after-all", "root-after-all"]
    );
}

#[test]
fn timeout_config_requires_response_timeout_greater_than_test_timeout() {
    let valid = TimeoutConfig::new(30_000, 10_000, 35_000).expect("valid timeouts");
    assert_eq!(valid.test_timeout_ms, 30_000);
    assert_eq!(valid.startup_timeout_ms, 10_000);
    assert_eq!(valid.response_timeout_ms, 35_000);

    assert!(TimeoutConfig::new(30_000, 10_000, 30_000).is_err());
    assert!(TimeoutConfig::new(30_000, 10_000, 25_000).is_err());
    assert!(TimeoutConfig::new(0, 10_000, 35_000).is_err());
    assert!(TimeoutConfig::new(30_000, 0, 35_000).is_err());
    assert_eq!(
        TimeoutConfig::default(),
        TimeoutConfig {
            test_timeout_ms: 30_000,
            startup_timeout_ms: 10_000,
            response_timeout_ms: 35_000,
        }
    );
}

#[test]
fn reporters_receive_every_outcome_unchanged() {
    let results: Vec<TestResult> = Outcome::ALL
        .iter()
        .copied()
        .map(result_with_outcome)
        .collect();
    let summary = RunSummary::from_results(&results);

    let mut reporter = RecordingReporter::default();
    for result in &results {
        reporter.on_test_result(result);
    }
    reporter.on_complete(&summary);

    assert_eq!(reporter.results, results);
    assert_eq!(reporter.summary.as_ref(), Some(&summary));
    assert_eq!(summary.total, 8);
    for outcome in Outcome::ALL {
        assert_eq!(summary.count(outcome), 1, "{outcome:?}");
    }
}
