#![allow(clippy::unwrap_used, clippy::expect_used)]

//! Runs the checked-in meta corpus through the real CLI and compares the
//! machine-readable result with `meta/expected.json`.
//!
//! The corpus is intentionally data-driven: deleting a fixture or a required
//! cover tag makes `inventory_covers_every_required_case` fail.

use serde::Deserialize;
use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
#[cfg(unix)]
use std::process::Stdio;
use std::process::{Command, ExitStatus, Output};
#[cfg(unix)]
use std::thread;
#[cfg(unix)]
use std::time::{Duration, Instant};

#[derive(Deserialize)]
struct Manifest {
    fixtures: Vec<Fixture>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Fixture {
    file: String,
    #[serde(default)]
    covers: Vec<String>,
    #[serde(default)]
    args: Vec<String>,
    #[serde(default)]
    expected: Vec<Expected>,
    #[serde(default)]
    logs_contain: Vec<String>,
    #[serde(default)]
    interrupt: bool,
    exit_code: i32,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct Expected {
    name: String,
    outcome: String,
    #[serde(default)]
    error_contains: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Report {
    results: Vec<ActualResult>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ActualResult {
    test_name: String,
    outcome: String,
    #[serde(default)]
    error: Option<ErrorBody>,
    #[serde(default)]
    logs: Vec<LogBody>,
}

#[derive(Deserialize)]
struct ErrorBody {
    message: String,
}

#[derive(Deserialize)]
struct LogBody {
    message: String,
}

fn required_covers() -> Vec<String> {
    let path = repo_root().join("meta/required-covers.json");
    let text = fs::read_to_string(&path).expect("read meta/required-covers.json");
    serde_json::from_str(&text).expect("parse meta/required-covers.json")
}

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .and_then(Path::parent)
        .expect("repository root")
        .to_path_buf()
}

fn manifest() -> Manifest {
    let path = repo_root().join("meta/expected.json");
    let text = fs::read_to_string(&path).expect("read meta/expected.json");
    serde_json::from_str(&text).expect("parse meta/expected.json")
}

fn cli_command(root: &Path, reporter: &str, files: &[String], extra: &[String]) -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_tsheet"));
    command
        .current_dir(root)
        .env_remove("TURBOSHEET_WORKER_ENTRY")
        .arg("test")
        .args(files)
        .args(["--reporter", reporter])
        .args(extra);
    command
}

fn run(reporter: &str, files: &[String], extra: &[String]) -> Output {
    let root = repo_root();
    cli_command(&root, reporter, files, extra)
        .output()
        .expect("run tsheet")
}

fn status_code(status: ExitStatus) -> i32 {
    status.code().unwrap_or(-1)
}

#[cfg(unix)]
fn run_interrupt(fixture: &Fixture) -> Output {
    use std::io::Read;

    let root = repo_root();
    let mut child = cli_command(
        &root,
        "json",
        std::slice::from_ref(&fixture.file),
        &fixture.args,
    )
    .stdout(Stdio::piped())
    .stderr(Stdio::piped())
    .spawn()
    .expect("spawn tsheet for interrupt");

    thread::sleep(Duration::from_millis(1500));
    let killed = Command::new("kill")
        .args(["-INT", &child.id().to_string()])
        .status()
        .expect("send SIGINT");
    assert!(killed.success(), "kill -INT failed");

    let deadline = Instant::now() + Duration::from_secs(10);
    let status = loop {
        if let Some(status) = child.try_wait().expect("poll tsheet") {
            break status;
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            panic!("tsheet did not exit within 10s after SIGINT");
        }
        thread::sleep(Duration::from_millis(20));
    };

    let mut stdout = String::new();
    child
        .stdout
        .take()
        .expect("piped stdout")
        .read_to_string(&mut stdout)
        .expect("read stdout");
    let mut stderr = String::new();
    child
        .stderr
        .take()
        .expect("piped stderr")
        .read_to_string(&mut stderr)
        .expect("read stderr");

    Output {
        status,
        stdout: stdout.into_bytes(),
        stderr: stderr.into_bytes(),
    }
}

fn decode(output: &Output) -> Result<Report, String> {
    let stdout = String::from_utf8_lossy(&output.stdout);
    serde_json::from_str(&stdout).map_err(|error| {
        format!(
            "could not parse JSON reporter output: {error}\nstdout:\n{stdout}\nstderr:\n{}",
            String::from_utf8_lossy(&output.stderr)
        )
    })
}

fn compare(fixture: &Fixture, status: i32, report: &Report) -> Result<(), String> {
    let expected: Vec<String> = fixture
        .expected
        .iter()
        .map(|entry| format!("{}:{}", entry.name, entry.outcome))
        .collect();
    let actual: Vec<String> = report
        .results
        .iter()
        .map(|entry| format!("{}:{}", entry.test_name, entry.outcome))
        .collect();

    let mut differences = Vec::new();
    if status != fixture.exit_code {
        differences.push(format!(
            "exit code: expected {}, actual {status}",
            fixture.exit_code
        ));
    }
    if expected.len() != actual.len() {
        differences.push(format!(
            "result count: expected {}, actual {}",
            expected.len(),
            actual.len()
        ));
    }

    for (index, expected_result) in fixture.expected.iter().enumerate() {
        let Some(actual_result) = report.results.get(index) else {
            differences.push(format!(
                "result {index}: expected {:?}, actual <missing>",
                expected_result.name
            ));
            continue;
        };
        if expected_result.name != actual_result.test_name
            || expected_result.outcome != actual_result.outcome
        {
            differences.push(format!(
                "result {index}: expected {expected_result:?}, actual {}:{}",
                actual_result.test_name, actual_result.outcome
            ));
        }
        if let Some(fragment) = &expected_result.error_contains {
            let message = actual_result
                .error
                .as_ref()
                .map(|error| error.message.as_str())
                .unwrap_or("");
            if !message.contains(fragment) {
                differences.push(format!(
                    "result {index} error: expected to contain {fragment:?}, actual {message:?}"
                ));
            }
        }
    }

    let log_text = report
        .results
        .iter()
        .flat_map(|result| result.logs.iter())
        .map(|log| log.message.as_str())
        .collect::<Vec<_>>()
        .join("\n");
    for fragment in &fixture.logs_contain {
        if !log_text.contains(fragment) {
            differences.push(format!(
                "logs: expected to contain {fragment:?}, actual {log_text:?}"
            ));
        }
    }

    if differences.is_empty() {
        Ok(())
    } else {
        Err(format!(
            "fixture {}\nexpected: {expected:?}\nactual: {actual:?}\n{}",
            fixture.file,
            differences.join("\n")
        ))
    }
}

#[test]
fn every_fixture_matches_the_expected_manifest() {
    let manifest = manifest();
    let mut failures = Vec::new();

    for fixture in &manifest.fixtures {
        if fixture.interrupt {
            #[cfg(not(unix))]
            continue;
            #[cfg(unix)]
            {
                let output = run_interrupt(fixture);
                let report = match decode(&output) {
                    Ok(report) => report,
                    Err(error) => {
                        failures.push(format!("fixture {}: {error}", fixture.file));
                        continue;
                    }
                };
                if let Err(difference) = compare(fixture, status_code(output.status), &report) {
                    failures.push(difference);
                }
                continue;
            }
        }

        let output = run("json", std::slice::from_ref(&fixture.file), &fixture.args);
        let report = match decode(&output) {
            Ok(report) => report,
            Err(error) => {
                failures.push(format!("fixture {}: {error}", fixture.file));
                continue;
            }
        };
        if let Err(difference) = compare(fixture, status_code(output.status), &report) {
            failures.push(difference);
        }
    }

    assert!(
        failures.is_empty(),
        "{} fixture(s) did not match:\n\n{}",
        failures.len(),
        failures.join("\n\n")
    );
}

#[test]
fn inventory_covers_every_required_case() {
    let root = repo_root();
    let manifest = manifest();
    let manifest_files: BTreeSet<&str> = manifest
        .fixtures
        .iter()
        .map(|fixture| fixture.file.as_str())
        .collect();
    assert_eq!(
        manifest_files.len(),
        manifest.fixtures.len(),
        "manifest contains duplicate fixture paths"
    );

    let mut files = Vec::new();
    collect_fixtures(&root.join("meta/fixtures"), &mut files);
    assert!(
        files.len() >= 60,
        "expected at least 60 fixture files, found {}",
        files.len()
    );

    let required = required_covers();
    for fixture in &manifest.fixtures {
        assert!(
            root.join(&fixture.file).is_file(),
            "manifest fixture is missing: {}",
            fixture.file
        );
        for cover in &fixture.covers {
            assert!(
                required.iter().any(|required| required == cover) || cover.starts_with("extra:"),
                "manifest uses an unknown cover tag: {cover}"
            );
        }
    }

    let covers: BTreeSet<&str> = manifest
        .fixtures
        .iter()
        .flat_map(|fixture| fixture.covers.iter().map(String::as_str))
        .collect();
    let missing: Vec<&str> = required
        .iter()
        .map(String::as_str)
        .filter(|cover| !covers.contains(cover))
        .collect();
    assert!(
        missing.is_empty(),
        "missing required corpus cases: {missing:?}"
    );
    assert!(
        root.join("meta/fixtures/false-green.tsheet.ts").is_file(),
        "the deliberate false-green fixture is missing"
    );
}

#[test]
fn the_corpus_stays_local_and_bounded() {
    let root = repo_root();
    let manifest = manifest();
    let mut fixtures = Vec::new();
    collect_fixtures(&root.join("meta/fixtures"), &mut fixtures);

    for fixture in fixtures {
        let text = fs::read_to_string(&fixture).expect("read fixture");
        for marker in ["http://", "https://"] {
            for line in text.lines().filter(|line| line.contains(marker)) {
                assert!(
                    line.contains("127.0.0.1"),
                    "fixture {} reaches the public network: {line}",
                    fixture.display()
                );
            }
        }
    }

    for fixture in &manifest.fixtures {
        for window in fixture.args.windows(2) {
            if window[0] == "--timeout" {
                let timeout = window[1].parse::<u64>().expect("numeric timeout");
                assert!(
                    timeout <= 5000,
                    "fixture {} has an unbounded timeout",
                    fixture.file
                );
            }
        }
    }
}

#[test]
fn a_false_green_fixture_is_caught() {
    let fixture = Fixture {
        file: "meta/fixtures/false-green.tsheet.ts".to_string(),
        covers: Vec::new(),
        args: Vec::new(),
        expected: vec![Expected {
            name: "must fail but passes".to_string(),
            outcome: "failed".to_string(),
            error_contains: None,
        }],
        logs_contain: Vec::new(),
        interrupt: false,
        exit_code: 1,
    };
    let output = run("json", std::slice::from_ref(&fixture.file), &[]);
    let report = decode(&output).expect("decode false-green run");
    let error = compare(&fixture, status_code(output.status), &report)
        .expect_err("a false green must be rejected");
    assert!(error.contains("expected"), "{error}");
    assert!(error.contains("actual"), "{error}");
}

#[test]
fn the_comparator_reports_expected_and_actual() {
    let fixture = Fixture {
        file: "meta/fixtures/outcomes/passed.tsheet.ts".to_string(),
        covers: Vec::new(),
        args: Vec::new(),
        expected: vec![Expected {
            name: "passes".to_string(),
            outcome: "failed".to_string(),
            error_contains: Some("should not happen".to_string()),
        }],
        logs_contain: Vec::new(),
        interrupt: false,
        exit_code: 0,
    };
    let report = Report {
        results: vec![ActualResult {
            test_name: "passes".to_string(),
            outcome: "passed".to_string(),
            error: None,
            logs: Vec::new(),
        }],
    };
    let error = compare(&fixture, 0, &report).expect_err("mismatch must fail");
    assert!(error.contains("passes:failed"), "{error}");
    assert!(error.contains("passes:passed"), "{error}");
    assert!(error.contains("error:"), "{error}");
}

#[test]
fn every_reporter_renders_the_corpus() {
    let files = vec![
        "meta/fixtures/outcomes/passed.tsheet.ts".to_string(),
        "meta/fixtures/outcomes/failed-throw.tsheet.ts".to_string(),
        "meta/fixtures/features/logs.tsheet.ts".to_string(),
    ];

    let list = run("list", &files, &[]);
    let list_text = String::from_utf8_lossy(&list.stdout);
    assert!(list_text.contains("throws"), "{list_text}");
    assert!(list_text.contains("hello from meta"), "{list_text}");

    let line = run("line", &files, &[]);
    assert!(String::from_utf8_lossy(&line.stdout).contains("throws"));

    let dot = run("dot", &files, &[]);
    assert!(String::from_utf8_lossy(&dot.stdout).contains('F'));

    let json = run("json", &files, &[]);
    let report = decode(&json).expect("decode reporter matrix JSON");
    let outcomes: Vec<&str> = report
        .results
        .iter()
        .map(|result| result.outcome.as_str())
        .collect();
    assert!(outcomes.contains(&"passed"), "{outcomes:?}");
    assert!(outcomes.contains(&"failed"), "{outcomes:?}");

    let junit = run("junit", &files, &[]);
    let junit_text = String::from_utf8_lossy(&junit.stdout);
    assert!(junit_text.contains("<testsuite"), "{junit_text}");
    assert!(junit_text.contains("<failure"), "{junit_text}");
    assert!(junit_text.contains("throws"), "{junit_text}");

    let html = run("html", &files, &[]);
    let html_text = String::from_utf8_lossy(&html.stdout);
    assert!(html_text.contains("throws"), "{html_text}");
    assert!(html_text.contains("hello from meta"), "{html_text}");

    let github = run("github", &files, &[]);
    let github_text = String::from_utf8_lossy(&github.stdout);
    assert!(github_text.contains("::error"), "{github_text}");
    assert!(github_text.contains("throws"), "{github_text}");
    assert!(!github_text.contains("hello from meta"), "{github_text}");
}

#[test]
#[ignore = "requires a built native turbosheet package and a Chromium binary"]
fn browser_page_fixture_launches_and_closes() {
    let files = vec!["meta/fixtures/features/browser-page.tsheet.ts".to_string()];
    let output = run("json", &files, &[]);
    let report = decode(&output).expect("decode browser fixture");
    let outcomes: Vec<(&str, &str)> = report
        .results
        .iter()
        .map(|result| (result.test_name.as_str(), result.outcome.as_str()))
        .collect();
    assert_eq!(
        outcomes,
        vec![
            ("navigates a real page", "passed"),
            ("gets a fresh page", "passed"),
            ("waits for actionability on the event", "passed"),
        ],
        "{}\n{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
}

#[test]
#[ignore = "requires a built native turbosheet package and a Chromium binary"]
fn browser_expect_fixture_passes_and_fails_webs_first() {
    let files = vec!["meta/fixtures/features/browser-expect.tsheet.ts".to_string()];
    let output = run("json", &files, &[]);
    let report = decode(&output).expect("decode browser expect fixture");
    let outcomes: Vec<(&str, &str)> = report
        .results
        .iter()
        .map(|result| (result.test_name.as_str(), result.outcome.as_str()))
        .collect();
    assert_eq!(
        outcomes,
        vec![
            ("passes a web-first assertion on a real locator", "passed"),
            ("fails a web-first assertion after the timeout", "failed"),
        ],
        "{}\n{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
}

#[test]
fn status_document_is_generated_and_drift_is_rejected() {
    let root = repo_root();
    let status_path = root.join("STATUS.md");
    let original = fs::read_to_string(&status_path).expect("read STATUS.md");

    let current = Command::new("node")
        .args(["scripts/generate-status.mjs", "--check"])
        .current_dir(&root)
        .output()
        .expect("run status check");
    assert!(
        current.status.success(),
        "STATUS.md is stale: {}",
        String::from_utf8_lossy(&current.stderr)
    );

    fs::write(&status_path, format!("{original}\nstale line\n")).expect("write drifted STATUS.md");
    let drifted = Command::new("node")
        .args(["scripts/generate-status.mjs", "--check"])
        .current_dir(&root)
        .output()
        .expect("run status check on drift");
    fs::write(&status_path, &original).expect("restore STATUS.md");

    assert!(
        !drifted.status.success(),
        "status drift was not detected: {}",
        String::from_utf8_lossy(&drifted.stdout)
    );
    assert!(
        String::from_utf8_lossy(&drifted.stderr).contains("stale"),
        "{}",
        String::from_utf8_lossy(&drifted.stderr)
    );
}

fn collect_fixtures(directory: &Path, files: &mut Vec<PathBuf>) {
    for entry in fs::read_dir(directory).expect("read fixture directory") {
        let path = entry.expect("read fixture entry").path();
        if path.is_dir() {
            collect_fixtures(&path, files);
        } else if path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name.ends_with(".tsheet.ts"))
        {
            files.push(path);
        }
    }
}
