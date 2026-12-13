//! Worker control protocol: typed frames and a length-prefixed binary codec.
//!
//! Control messages travel over a dedicated channel, never stdout or stderr.
//! Each frame is a 4-byte big-endian length followed by a CBOR payload. The
//! codec is transport-agnostic: the same bytes work over a Unix socket, a named
//! pipe, or an inherited descriptor.

use crate::plan::{ExecutionPlan, HookDefinition, SuiteDefinition, TestDefinition};
use crate::result::{LogSource, TestResult};
use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use thiserror::Error;

/// The protocol version spoken by this crate.
pub const PROTOCOL_VERSION: u32 = 1;

/// The largest frame the codec will encode or decode (64 MiB).
pub const MAX_FRAME_BYTES: usize = 64 * 1024 * 1024;

/// One read buffer used by streaming transports. Payloads larger than this
/// must still round-trip; the codec never assumes a frame fits in one read.
pub const READ_BUFFER_BYTES: usize = 8 * 1024;

/// A control-channel frame.
///
/// The serde tag is the frame name (`hello`, `load`, `loaded`, `run`,
/// `result`, `log`, `error`, `shutdown`), so an unknown tag is a protocol
/// error rather than a silently ignored message.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Frame {
    Hello {
        protocol_version: u32,
        run_id: String,
        token: String,
    },
    Load {
        file: String,
    },
    Loaded {
        file: String,
        tests: Vec<TestDefinition>,
        hooks: Vec<HookDefinition>,
        suites: Vec<SuiteDefinition>,
    },
    Run {
        plans: Vec<ExecutionPlan>,
    },
    Result {
        result: TestResult,
    },
    Log {
        test_id: Option<String>,
        source: LogSource,
        message: String,
    },
    Error {
        message: String,
        file: Option<String>,
    },
    Shutdown {
        grace_ms: u64,
    },
}

impl Frame {
    /// The wire tag for this frame.
    pub fn kind(&self) -> &'static str {
        match self {
            Self::Hello { .. } => "hello",
            Self::Load { .. } => "load",
            Self::Loaded { .. } => "loaded",
            Self::Run { .. } => "run",
            Self::Result { .. } => "result",
            Self::Log { .. } => "log",
            Self::Error { .. } => "error",
            Self::Shutdown { .. } => "shutdown",
        }
    }
}

/// A frame that could not be encoded or decoded.
#[derive(Debug, Error)]
pub enum CodecError {
    #[error("frame length prefix is truncated: expected 4 bytes, received {actual}")]
    TruncatedHeader { actual: usize },
    #[error("frame payload is truncated: expected {expected} bytes, received {actual}")]
    TruncatedPayload { expected: usize, actual: usize },
    #[error("frame is too large: {size} bytes exceeds the {limit}-byte limit")]
    FrameTooLarge { size: usize, limit: usize },
    #[error("frame payload has {count} unexpected trailing bytes")]
    TrailingBytes { count: usize },
    #[error("invalid CBOR frame: {0}")]
    InvalidEncoding(String),
    #[error("i/o error while reading or writing a frame: {0}")]
    Io(#[from] std::io::Error),
}

/// Encode a frame as a length prefix plus CBOR payload.
pub fn encode_frame(frame: &Frame) -> Result<Vec<u8>, CodecError> {
    let payload = encode_payload(frame)?;
    if payload.len() > MAX_FRAME_BYTES {
        return Err(CodecError::FrameTooLarge {
            size: payload.len(),
            limit: MAX_FRAME_BYTES,
        });
    }

    let mut bytes = Vec::with_capacity(4 + payload.len());
    bytes.extend_from_slice(&(payload.len() as u32).to_be_bytes());
    bytes.extend_from_slice(&payload);
    Ok(bytes)
}

/// Decode one complete frame (length prefix plus payload) from a byte slice.
pub fn decode_frame(bytes: &[u8]) -> Result<Frame, CodecError> {
    if bytes.len() < 4 {
        return Err(CodecError::TruncatedHeader {
            actual: bytes.len(),
        });
    }

    let declared = u32::from_be_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) as usize;
    if declared > MAX_FRAME_BYTES {
        return Err(CodecError::FrameTooLarge {
            size: declared,
            limit: MAX_FRAME_BYTES,
        });
    }

    let payload = &bytes[4..];
    if payload.len() < declared {
        return Err(CodecError::TruncatedPayload {
            expected: declared,
            actual: payload.len(),
        });
    }
    if payload.len() > declared {
        return Err(CodecError::TrailingBytes {
            count: payload.len() - declared,
        });
    }

    decode_payload(&payload[..declared])
}

/// Write one frame to a stream.
pub fn write_frame(writer: &mut impl Write, frame: &Frame) -> Result<(), CodecError> {
    let bytes = encode_frame(frame)?;
    writer.write_all(&bytes)?;
    Ok(())
}

/// Read exactly one frame from a stream.
pub fn read_frame(reader: &mut impl Read) -> Result<Frame, CodecError> {
    let mut header = [0u8; 4];
    reader.read_exact(&mut header)?;
    let declared = u32::from_be_bytes(header) as usize;
    if declared > MAX_FRAME_BYTES {
        return Err(CodecError::FrameTooLarge {
            size: declared,
            limit: MAX_FRAME_BYTES,
        });
    }

    let mut payload = vec![0u8; declared];
    reader.read_exact(&mut payload)?;
    decode_payload(&payload)
}

fn encode_payload(frame: &Frame) -> Result<Vec<u8>, CodecError> {
    let mut payload = Vec::new();
    ciborium::ser::into_writer(frame, &mut payload)
        .map_err(|error| CodecError::InvalidEncoding(error.to_string()))?;
    Ok(payload)
}

fn decode_payload(payload: &[u8]) -> Result<Frame, CodecError> {
    let mut cursor = std::io::Cursor::new(payload);
    let frame: Frame = ciborium::de::from_reader(&mut cursor)
        .map_err(|error| CodecError::InvalidEncoding(error.to_string()))?;

    let consumed = cursor.position() as usize;
    if consumed < payload.len() {
        return Err(CodecError::TrailingBytes {
            count: payload.len() - consumed,
        });
    }

    Ok(frame)
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn frame_kinds_match_their_wire_tags() {
        let frames = [
            (
                Frame::Hello {
                    protocol_version: 1,
                    run_id: "run".to_string(),
                    token: "token".to_string(),
                },
                "hello",
            ),
            (
                Frame::Load {
                    file: "file".to_string(),
                },
                "load",
            ),
            (
                Frame::Loaded {
                    file: "file".to_string(),
                    tests: Vec::new(),
                    hooks: Vec::new(),
                    suites: Vec::new(),
                },
                "loaded",
            ),
            (Frame::Run { plans: Vec::new() }, "run"),
            (
                Frame::Result {
                    result: TestResult::new("f", "t", Vec::new(), crate::outcome::Outcome::Passed),
                },
                "result",
            ),
            (
                Frame::Log {
                    test_id: None,
                    source: LogSource::Console,
                    message: "hello".to_string(),
                },
                "log",
            ),
            (
                Frame::Error {
                    message: "boom".to_string(),
                    file: None,
                },
                "error",
            ),
            (Frame::Shutdown { grace_ms: 0 }, "shutdown"),
        ];

        for (frame, kind) in frames {
            assert_eq!(frame.kind(), kind);
        }
    }

    #[test]
    fn unknown_frame_tags_are_rejected() {
        let bytes = [0, 0, 0, 6, 0xa1, 0x64, b't', b'y', b'p', b'e'];
        assert!(decode_frame(&bytes).is_err());
    }

    #[test]
    fn malformed_frames_are_rejected_without_panicking() {
        // Header shorter than four bytes.
        assert!(decode_frame(&[]).is_err());
        assert!(decode_frame(&[0, 0, 0]).is_err());

        // Declared length above the 64 MiB ceiling.
        let oversize = ((MAX_FRAME_BYTES as u32) + 1).to_be_bytes();
        assert!(decode_frame(&oversize).is_err());

        // Declared length longer than the payload that follows.
        assert!(decode_frame(&[0, 0, 0, 8, 0xa0]).is_err());

        // Declared length shorter than the payload, i.e. trailing bytes.
        assert!(decode_frame(&[0, 0, 0, 1, 0xa0, 0x00]).is_err());
    }
}
