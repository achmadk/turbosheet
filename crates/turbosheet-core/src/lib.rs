//! Pure-Rust core for TurboSheet.
//!
//! This crate contains the runner protocol, planning, configuration, and
//! result types. It must not depend on N-API or a Node runtime; the N-API
//! binding lives in `turbosheet-napi` and consumes this crate.

pub mod classify;
pub mod collection;
pub mod config;
pub mod discovery;
pub mod exit_code;
pub mod outcome;
pub mod plan;
pub mod protocol;
pub mod reporter;
pub mod reporters;
pub mod result;
pub mod scheduler;
pub mod shutdown;
pub mod worker;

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
mod tests {
    #[test]
    fn reports_the_package_version() {
        assert_eq!(super::VERSION, env!("CARGO_PKG_VERSION"));
        assert!(!super::VERSION.is_empty());
    }
}
