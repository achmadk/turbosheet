//! Reporting core for TurboSheet.
//!
//! The wire protocol and runner live in `turbosheet-protocol` and
//! `turbosheet-runner`. This crate keeps the reporters and re-exports both so
//! existing call sites keep compiling while they migrate.

pub mod reporter;
pub mod reporters;

/// Protocol types, re-exported for callers that have not migrated yet.
pub mod outcome {
    pub use turbosheet_protocol::outcome::*;
}
pub mod plan {
    pub use turbosheet_protocol::plan::*;
}
pub mod protocol {
    pub use turbosheet_protocol::protocol::*;
}
pub mod result {
    pub use turbosheet_protocol::result::*;
}

/// Runner types, re-exported for callers that have not migrated yet.
pub mod classify {
    pub use turbosheet_runner::classify::*;
}
pub mod collection {
    pub use turbosheet_runner::collection::*;
}
pub mod config {
    pub use turbosheet_runner::config::*;
}
pub mod discovery {
    pub use turbosheet_runner::discovery::*;
}
pub mod exit_code {
    pub use turbosheet_runner::exit_code::*;
}
pub mod scheduler {
    pub use turbosheet_runner::scheduler::*;
}
pub mod shutdown {
    pub use turbosheet_runner::shutdown::*;
}
pub mod worker {
    pub use turbosheet_runner::worker::*;
}

pub use classify::{classify, finalize_result};
pub use collection::{
    fail_closed_results, CollectionFailure, CollectionFailureKind, CollectionOutcome,
};
pub use config::{TimeoutConfig, TimeoutConfigError};
pub use discovery::{discover, is_test_file, DiscoveryError, DEFAULT_PATTERNS};
pub use exit_code::{exit_code, is_success_run, EXIT_FAILURE, EXIT_SUCCESS, SUCCESS_OUTCOMES};
pub use outcome::Outcome;
pub use plan::{
    CollectedFile, DiscoveredFile, ExecutionPlan, HookDefinition, HookKind, PlanBuilder, PlanError,
    PlannedHook, SuiteDefinition, SuiteType, TestDefinition, TestModifier,
};
pub use reporter::{RecordingReporter, Reporter};
pub use reporters::{ReporterKind, ReporterKindError};
pub use result::{
    Artifact, Attempt, AttemptStatus, LogEntry, LogSource, RunSummary, TestAnnotation, TestError,
    TestResult, TestStep,
};
pub use scheduler::{RunReport, Scheduler, SchedulerConfig, Worker, WorkerFactory};
pub use shutdown::{
    install_shutdown_handlers, request_shutdown, reset_shutdown_signals, shutdown_level,
    SignalError,
};
pub use worker::{
    LoadedDefinitions, WorkerCommand, WorkerError, WorkerStartupError, WorkerSupervisor,
};

/// The workspace version reported by the CLI and native binding.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    #[test]
    fn reports_the_package_version() {
        assert_eq!(super::VERSION, env!("CARGO_PKG_VERSION"));
        assert!(!super::VERSION.is_empty());
    }
}
