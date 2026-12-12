#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::process::{Child, Command, Output};
use std::thread;
use std::time::{Duration, Instant};

fn command() -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_tsheet"));
    command
        .current_dir(env!("CARGO_MANIFEST_DIR"))
        .env_remove("TURBOSHEET_WORKER_ENTRY");
    command
}

fn run(args: &[&str]) -> Output {
    command().args(args).output().expect("run tsheet")
}

fn text(output: &Output) -> (String, String) {
    (
        String::from_utf8_lossy(&output.stdout).to_string(),
        String::from_utf8_lossy(&output.stderr).to_string(),
    )
}

#[test]
fn explicit_path_runs_and_succeeds() {
    let output = run(&[
        "test",
        "tests/fixtures/pass.tsheet.ts",
        "--reporter",
        "json",
    ]);
    let (stdout, stderr) = text(&output);
    assert!(output.status.success(), "{stderr}");
    assert!(stdout.contains("\"testName\": \"passes\""), "{stdout}");
    assert!(stdout.contains("\"passed\": 1"), "{stdout}");
}

#[test]
fn nested_directory_discovery_finds_the_fixture() {
    let output = run(&["test", "tests/fixtures/nested", "--reporter", "json"]);
    let (stdout, stderr) = text(&output);
    assert!(output.status.success(), "{stderr}");
    assert!(stdout.contains("nested pass"), "{stdout}");
}

#[test]
fn every_reporter_shows_a_deliberate_failure() {
    for reporter in ["list", "line", "dot", "json", "junit", "html", "github"] {
        let output = run(&[
            "test",
            "tests/fixtures/fail.tsheet.ts",
            "--reporter",
            reporter,
        ]);
        let (stdout, stderr) = text(&output);
        assert_eq!(output.status.code(), Some(1), "{reporter}: {stderr}");
        assert!(
            stdout.contains("deliberate failure"),
            "{reporter}: {stdout}"
        );
        assert!(
            stdout.contains("fails deliberately"),
            "{reporter}: {stdout}"
        );
    }
}

#[test]
fn no_matching_files_exits_nonzero() {
    let output = run(&["test", "tests/fixtures/missing.tsheet.ts"]);
    let (_, stderr) = text(&output);
    assert_eq!(output.status.code(), Some(1));
    assert!(stderr.contains("no test files matched"), "{stderr}");
}

#[test]
fn zero_collected_tests_exits_nonzero() {
    let output = run(&[
        "test",
        "tests/fixtures/empty.tsheet.ts",
        "--reporter",
        "json",
    ]);
    let (stdout, stderr) = text(&output);
    assert_eq!(output.status.code(), Some(1), "{stderr}");
    assert!(stdout.contains("no tests collected"), "{stdout}");
}

#[test]
fn captured_logs_appear_in_every_logging_reporter() {
    for reporter in ["list", "line", "dot", "json", "junit", "html"] {
        let output = run(&[
            "test",
            "tests/fixtures/logs.tsheet.ts",
            "--reporter",
            reporter,
        ]);
        let (stdout, stderr) = text(&output);
        assert!(output.status.success(), "{reporter}: {stderr}");
        assert!(
            stdout.contains("hello from fixture"),
            "{reporter}: {stdout}"
        );
        assert!(
            stdout.contains("stderr from fixture"),
            "{reporter}: {stdout}"
        );
    }
}

#[test]
fn a_worker_crash_is_attributed_and_the_next_test_runs() {
    let output = run(&[
        "test",
        "tests/fixtures/crash.tsheet.ts",
        "--reporter",
        "json",
    ]);
    let (stdout, stderr) = text(&output);
    assert_eq!(output.status.code(), Some(1), "{stderr}");
    assert!(stdout.contains("worker crashed while running"), "{stdout}");
    assert!(stdout.contains("runs after the crash"), "{stdout}");
    assert!(stdout.contains("\"passed\": 1"), "{stdout}");
}

#[test]
fn options_are_read_from_the_command_line() {
    let output = run(&[
        "test",
        "tests/fixtures/pass.tsheet.ts",
        "--workers",
        "2",
        "--retries",
        "1",
        "--timeout",
        "5000",
        "--reporter",
        "json",
    ]);
    let (stdout, stderr) = text(&output);
    assert!(output.status.success(), "{stderr}");
    assert!(stdout.contains("passes"), "{stdout}");
}

#[test]
fn version_and_test_help_are_available() {
    let version = run(&["--version"]);
    let (stdout, _) = text(&version);
    assert!(version.status.success());
    assert!(stdout.contains("tsheet 0.1.0"), "{stdout}");

    let help = run(&["test", "--help"]);
    let (stdout, _) = text(&help);
    assert!(help.status.success());
    assert!(stdout.contains("--reporter"), "{stdout}");
}

#[cfg(unix)]
#[test]
fn sigint_interrupts_the_run_and_exits_nonzero() {
    let child: Child = command()
        .args([
            "test",
            "tests/fixtures/slow.tsheet.ts",
            "--reporter",
            "json",
        ])
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .expect("spawn tsheet");

    thread::sleep(Duration::from_secs(2));
    Command::new("kill")
        .args(["-INT", &child.id().to_string()])
        .status()
        .expect("send SIGINT");

    let output = wait_for(child, Duration::from_secs(10));
    let (stdout, stderr) = text(&output);
    assert!(!output.status.success(), "{stderr}");
    assert!(stdout.contains("interrupted"), "{stdout}");
    assert!(
        stdout.contains("waits long enough to be interrupted"),
        "{stdout}"
    );
    assert!(stdout.contains("\"interrupted\": 2"), "{stdout}");
    assert!(
        stdout.contains("must not start after the interrupt"),
        "{stdout}"
    );
    assert!(stdout.contains("\"outcome\": \"interrupted\""), "{stdout}");
}

fn wait_for(mut child: Child, timeout: Duration) -> Output {
    let deadline = Instant::now() + timeout;
    loop {
        if child.try_wait().expect("poll child").is_some() {
            break;
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            break;
        }
        thread::sleep(Duration::from_millis(20));
    }
    child.wait_with_output().expect("wait for tsheet")
}
