//! Process shutdown signals for the CLI orchestrator.
//!
//! The first signal asks the scheduler to stop starting tests; the second
//! forces workers down. The handler only increments an atomic counter, which is
//! safe to call from an OS signal handler. The scheduler and worker supervisor
//! poll [`shutdown_level`] at safe points.

use std::sync::atomic::{AtomicU8, Ordering};
use thiserror::Error;

static SHUTDOWN_SIGNALS: AtomicU8 = AtomicU8::new(0);

/// A signal handler could not be installed.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum SignalError {
    #[cfg(unix)]
    #[error("failed to install the {signal} handler: {message}")]
    Unix {
        signal: &'static str,
        message: String,
    },
    #[cfg(windows)]
    #[error("failed to install the Windows console control handler")]
    Windows,
    #[error("signal handling is not supported on this platform")]
    Unsupported,
}

/// Number of shutdown signals observed, capped at two.
pub fn shutdown_level() -> u8 {
    SHUTDOWN_SIGNALS.load(Ordering::SeqCst).min(2)
}

/// Record a shutdown request. Safe to call from an OS signal handler.
pub fn request_shutdown() {
    let _ = SHUTDOWN_SIGNALS.fetch_add(1, Ordering::SeqCst);
}

/// Clear the signal counter. Reserved for tests and in-process harnesses.
pub fn reset_shutdown_signals() {
    SHUTDOWN_SIGNALS.store(0, Ordering::SeqCst);
}

#[cfg(unix)]
extern "C" fn handle_signal(_signal: libc::c_int) {
    // The first signal starts a graceful stop. A second one must not wait for
    // reporters or workers: exit immediately, still non-zero.
    if SHUTDOWN_SIGNALS.fetch_add(1, Ordering::SeqCst) >= 1 {
        unsafe { libc::_exit(1) };
    }
}

/// Install handlers for SIGINT and SIGTERM, or the Windows console equivalent.
pub fn install_shutdown_handlers() -> Result<(), SignalError> {
    #[cfg(unix)]
    {
        for (signal, name) in [(libc::SIGINT, "SIGINT"), (libc::SIGTERM, "SIGTERM")] {
            let previous =
                unsafe { libc::signal(signal, handle_signal as *const () as libc::sighandler_t) };
            if previous == libc::SIG_ERR {
                return Err(SignalError::Unix {
                    signal: name,
                    message: std::io::Error::last_os_error().to_string(),
                });
            }
        }
        Ok(())
    }

    #[cfg(windows)]
    {
        use windows_sys::Win32::System::Console::SetConsoleCtrlHandler;

        unsafe extern "system" fn handler(_ctrl_type: u32) -> i32 {
            if shutdown_level() >= 1 {
                std::process::exit(1);
            }
            request_shutdown();
            1
        }

        // `TRUE` from the Windows headers is the BOOL value 1.
        let installed = unsafe { SetConsoleCtrlHandler(Some(handler), 1) };
        if installed == 0 {
            Err(SignalError::Windows)
        } else {
            Ok(())
        }
    }

    #[cfg(not(any(unix, windows)))]
    {
        Err(SignalError::Unsupported)
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;

    #[test]
    fn shutdown_level_caps_at_two() {
        reset_shutdown_signals();
        assert_eq!(shutdown_level(), 0);

        request_shutdown();
        assert_eq!(shutdown_level(), 1);

        request_shutdown();
        assert_eq!(shutdown_level(), 2);

        request_shutdown();
        assert_eq!(shutdown_level(), 2);
        reset_shutdown_signals();
    }
}
