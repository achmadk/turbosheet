#![allow(clippy::unwrap_used, clippy::expect_used)]

//! Cross-language contract: the Rust supervisor launches the real TypeScript
//! worker, loads an ES module, runs a plan, and receives framed results.
//!
//! This test needs Node and the workspace dependencies, so it is ignored by
//! default. CI runs it explicitly; `cargo test -p turbosheet-core` stays pure
//! Rust.

use std::path::{Path, PathBuf};
use turbosheet_core::{Outcome, PlanBuilder, TimeoutConfig, WorkerCommand, WorkerSupervisor};

#[test]
#[ignore = "requires Node and the workspace TypeScript worker"]
fn real_node_worker_executes_a_fixture_over_the_rust_protocol() {
    let root = workspace_root();
    let entry = root.join("packages/test/src/main.ts");
    let fixture = root.join("packages/test/fixtures/worker/logs.tsheet.ts");
    assert!(entry.is_file(), "missing worker entry: {}", entry.display());
    assert!(fixture.is_file(), "missing fixture: {}", fixture.display());

    let timeouts = TimeoutConfig::new(10_000, 10_000, 20_000).expect("valid timeouts");
    let mut supervisor =
        WorkerSupervisor::spawn(WorkerCommand::node(entry).current_dir(root), timeouts)
            .expect("spawn the real Node worker");

    let loaded = supervisor
        .load(&fixture.to_string_lossy())
        .expect("load the real fixture");
    assert_eq!(
        loaded.tests.len(),
        1,
        "fixture should register exactly one test"
    );

    let plans = PlanBuilder::new(fixture.clone())
        .default_timeout_ms(5_000)
        .with_tests(loaded.tests)
        .with_hooks(loaded.hooks)
        .build()
        .expect("build plans from live definitions");
    let results = supervisor.run(&plans);
    assert_eq!(results.len(), 1);
    assert_eq!(results[0].outcome, Outcome::Passed);

    let messages: Vec<&str> = results[0]
        .logs
        .iter()
        .map(|entry| entry.message.as_str())
        .collect();
    assert!(
        messages.contains(&"module loaded"),
        "module log missing: {messages:?}"
    );
    assert!(
        messages.contains(&"hello from fixture"),
        "console log missing: {messages:?}"
    );
    assert!(
        messages.contains(&"stderr from fixture"),
        "stderr log missing: {messages:?}"
    );

    supervisor.shutdown(2_000).expect("shut the worker down");
}

fn workspace_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()
        .expect("workspace root")
}
