pub mod recorder;
pub mod serializer;
pub mod viewer;

pub use recorder::{
    AccessibilityNode, ActionEvent, AiSnapshotMetadata, ConsoleEvent, DomSnapshot, ElementData,
    NetworkEvent, ScreencastFrameEvent, TraceEvent, TraceRecorder, GLOBAL_RECORDER,
};
pub use serializer::{
    deserialize_trace, serialize_trace, snapshot_to_accessibility_tree, trace_to_json_string,
    TraceMetadata,
};
