//! Timeout configuration and validation.
//!
//! A response timeout that is not strictly greater than the test timeout is a
//! configuration error: the response watchdog would kill a test that the test
//! timeout is still allowing to finish, turning a slow test into a protocol
//! failure.

use thiserror::Error;

/// Per-test, worker-startup, and worker-response timeouts in milliseconds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TimeoutConfig {
    pub test_timeout_ms: u64,
    pub startup_timeout_ms: u64,
    pub response_timeout_ms: u64,
}

/// A rejected timeout combination.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum TimeoutConfigError {
    #[error("test timeout must be greater than zero")]
    ZeroTestTimeout,
    #[error("startup timeout must be greater than zero")]
    ZeroStartupTimeout,
    #[error(
        "response timeout ({response_timeout_ms} ms) must be greater than test timeout ({test_timeout_ms} ms)"
    )]
    ResponseNotGreaterThanTest {
        test_timeout_ms: u64,
        response_timeout_ms: u64,
    },
}

impl TimeoutConfig {
    /// Validate and construct a timeout configuration.
    pub fn new(
        test_timeout_ms: u64,
        startup_timeout_ms: u64,
        response_timeout_ms: u64,
    ) -> Result<Self, TimeoutConfigError> {
        if test_timeout_ms == 0 {
            return Err(TimeoutConfigError::ZeroTestTimeout);
        }
        if startup_timeout_ms == 0 {
            return Err(TimeoutConfigError::ZeroStartupTimeout);
        }
        if response_timeout_ms <= test_timeout_ms {
            return Err(TimeoutConfigError::ResponseNotGreaterThanTest {
                test_timeout_ms,
                response_timeout_ms,
            });
        }

        Ok(Self {
            test_timeout_ms,
            startup_timeout_ms,
            response_timeout_ms,
        })
    }
}

impl Default for TimeoutConfig {
    fn default() -> Self {
        Self {
            test_timeout_ms: 30_000,
            startup_timeout_ms: 10_000,
            response_timeout_ms: 35_000,
        }
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn rejects_equal_or_smaller_response_timeouts() {
        assert!(TimeoutConfig::new(30_000, 10_000, 30_000).is_err());
        assert!(TimeoutConfig::new(30_000, 10_000, 29_999).is_err());
        assert!(TimeoutConfig::new(1_000, 500, 0).is_err());
    }

    #[test]
    fn rejects_zero_test_or_startup_timeouts() {
        assert_eq!(
            TimeoutConfig::new(0, 10_000, 35_000),
            Err(TimeoutConfigError::ZeroTestTimeout)
        );
        assert_eq!(
            TimeoutConfig::new(30_000, 0, 35_000),
            Err(TimeoutConfigError::ZeroStartupTimeout)
        );
    }

    #[test]
    fn accepts_a_strictly_larger_response_timeout() {
        let config = TimeoutConfig::new(30_000, 10_000, 30_001).expect("valid config");
        assert_eq!(config.test_timeout_ms, 30_000);
        assert_eq!(config.startup_timeout_ms, 10_000);
        assert_eq!(config.response_timeout_ms, 30_001);
    }
}
