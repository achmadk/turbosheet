//! TurboSheet wire protocol: frames, planning types, and results.
//!
//! This crate has no dependency on a JavaScript runtime or on N-API, so its
//! tests, property tests, and fuzz targets run anywhere Rust does.

pub mod outcome;
pub mod plan;
pub mod protocol;
pub mod result;

pub use outcome::Outcome;
pub use plan::{
    CollectedFile, DiscoveredFile, ExecutionPlan, HookDefinition, HookKind, PlanBuilder, PlanError,
    PlannedHook, SuiteDefinition, SuiteType, TestDefinition, TestModifier,
};
pub use protocol::{
    decode_frame, encode_frame, read_frame, write_frame, CodecError, Frame, MAX_FRAME_BYTES,
    PROTOCOL_VERSION, READ_BUFFER_BYTES,
};
pub use result::{
    Artifact, Attempt, AttemptStatus, LogEntry, LogSource, RunSummary, TestAnnotation, TestError,
    TestResult, TestStep,
};
