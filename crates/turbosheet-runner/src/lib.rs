//! TurboSheet runner: discovery, planning, scheduling, and worker supervision.
//!
//! Pure Rust with no N-API dependency, so schedules, retries, and supervision
//! can be tested without Node installed.

pub mod classify;
pub mod collection;
pub mod config;
pub mod discovery;
pub mod exit_code;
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
pub use scheduler::{RunReport, Scheduler, SchedulerConfig, Worker, WorkerFactory};
pub use shutdown::{
    install_shutdown_handlers, request_shutdown, reset_shutdown_signals, shutdown_level,
    SignalError,
};
pub use worker::{
    LoadedDefinitions, WorkerCommand, WorkerError, WorkerStartupError, WorkerSupervisor,
};
