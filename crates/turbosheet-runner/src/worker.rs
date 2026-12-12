//! Worker supervision: spawn a real worker, verify readiness, execute plans,
//! and turn timeouts or crashes into typed results.
//!
//! The worker connects back to a loopback listener with a one-run token. Frames
//! never share stdout or stderr with user output. A reader thread decodes frames
//! while the supervisor watches the child process, so a crash is attributed to
//! the in-flight test even when no result arrives.

use crate::config::TimeoutConfig;
use std::collections::hash_map::RandomState;
use std::ffi::OsString;
use std::hash::{BuildHasher, Hasher};
use std::io::Read;
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use thiserror::Error;
use turbosheet_protocol::outcome::Outcome;
use turbosheet_protocol::plan::{ExecutionPlan, HookDefinition, SuiteDefinition, TestDefinition};
use turbosheet_protocol::protocol::{read_frame, write_frame, CodecError, Frame, PROTOCOL_VERSION};
use turbosheet_protocol::result::{
    Attempt, AttemptStatus, LogEntry, LogSource, TestError, TestResult,
};

const CONTROL_HOST_ENV: &str = "TURBOSHEET_CONTROL_HOST";
const CONTROL_PORT_ENV: &str = "TURBOSHEET_CONTROL_PORT";
const TOKEN_ENV: &str = "TURBOSHEET_TOKEN";
const RUN_ID_ENV: &str = "TURBOSHEET_RUN_ID";
const PROTOCOL_VERSION_ENV: &str = "TURBOSHEET_PROTOCOL_VERSION";

/// How to launch a worker process.
#[derive(Debug, Clone)]
pub struct WorkerCommand {
    program: PathBuf,
    args: Vec<OsString>,
    current_dir: Option<PathBuf>,
    env: Vec<(OsString, OsString)>,
}

impl WorkerCommand {
    pub fn new(program: impl Into<PathBuf>) -> Self {
        Self {
            program: program.into(),
            args: Vec::new(),
            current_dir: None,
            env: Vec::new(),
        }
    }

    /// Launch a Node worker entry point with the current `node` executable.
    pub fn node(entry: impl Into<PathBuf>) -> Self {
        Self::new("node").arg(entry.into())
    }

    pub fn arg(mut self, arg: impl Into<OsString>) -> Self {
        self.args.push(arg.into());
        self
    }

    pub fn args<I, S>(mut self, args: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: Into<OsString>,
    {
        self.args.extend(args.into_iter().map(Into::into));
        self
    }

    pub fn current_dir(mut self, directory: impl Into<PathBuf>) -> Self {
        self.current_dir = Some(directory.into());
        self
    }

    pub fn env(mut self, key: impl Into<OsString>, value: impl Into<OsString>) -> Self {
        self.env.push((key.into(), value.into()));
        self
    }

    fn to_command(&self, control: &ControlEndpoint) -> Command {
        let mut command = Command::new(&self.program);
        command.args(&self.args);
        if let Some(directory) = &self.current_dir {
            command.current_dir(directory);
        }
        for (key, value) in &self.env {
            command.env(key, value);
        }
        command
            .env(CONTROL_HOST_ENV, control.host)
            .env(CONTROL_PORT_ENV, control.port.to_string())
            .env(TOKEN_ENV, &control.token)
            .env(RUN_ID_ENV, &control.run_id)
            .env(PROTOCOL_VERSION_ENV, PROTOCOL_VERSION.to_string())
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped());
        command
    }
}

/// Definitions returned by a successful `load`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LoadedDefinitions {
    pub file: String,
    pub tests: Vec<TestDefinition>,
    pub hooks: Vec<HookDefinition>,
    pub suites: Vec<SuiteDefinition>,
}

/// A rejected worker startup.
#[derive(Debug, Error)]
pub enum WorkerStartupError {
    #[error("worker did not connect within {0} ms")]
    ConnectTimeout(u64),
    #[error("worker did not announce readiness within {0} ms")]
    ReadinessTimeout(u64),
    #[error("worker exited during startup: {0}")]
    Exited(String),
    #[error("worker handshake was rejected: {0}")]
    Handshake(String),
    #[error("worker sent a {kind} frame before hello")]
    UnexpectedFrame { kind: &'static str },
    #[error("worker control channel failed: {0}")]
    Io(#[from] std::io::Error),
    #[error("worker protocol failed: {0}")]
    Protocol(#[from] CodecError),
}

/// A failure to talk to an already-started worker.
#[derive(Debug, Error)]
pub enum WorkerError {
    #[error("worker is no longer running")]
    NotRunning,
    #[error("worker did not respond within {0} ms")]
    ResponseTimeout(u64),
    #[error("worker exited unexpectedly: {0}")]
    Crashed(String),
    #[error("worker reported an error: {0}")]
    WorkerReported(String),
    #[error("worker protocol failed: {0}")]
    Protocol(#[from] CodecError),
    #[error("worker sent an unexpected {kind} frame")]
    UnexpectedFrame { kind: &'static str },
    #[error("worker i/o failed: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone)]
struct ControlEndpoint {
    host: &'static str,
    port: u16,
    token: String,
    run_id: String,
}

#[derive(Debug, Clone)]
struct PendingLog {
    test_id: Option<String>,
    source: LogSource,
    message: String,
}

/// A live worker process and its control channel.
pub struct WorkerSupervisor {
    child: Child,
    stream: TcpStream,
    frames: Receiver<Result<Frame, CodecError>>,
    reader: Option<JoinHandle<()>>,
    stderr: Option<JoinHandle<String>>,
    timeouts: TimeoutConfig,
    pending_logs: Vec<PendingLog>,
    alive: bool,
}

impl WorkerSupervisor {
    /// Spawn a worker and wait for its authenticated `hello` frame.
    pub fn spawn(
        command: WorkerCommand,
        timeouts: TimeoutConfig,
    ) -> Result<Self, WorkerStartupError> {
        let listener = TcpListener::bind(("127.0.0.1", 0))?;
        listener.set_nonblocking(true)?;
        let address = listener.local_addr()?;
        let endpoint = ControlEndpoint {
            host: "127.0.0.1",
            port: address.port(),
            token: generate_token(),
            run_id: generate_run_id(),
        };

        let mut process = command.to_command(&endpoint);
        let mut child = process.spawn()?;
        let mut stderr = child.stderr.take().map(spawn_stderr_reader);

        let startup_timeout = Duration::from_millis(timeouts.startup_timeout_ms);
        let deadline = Instant::now() + startup_timeout;
        let stream = accept_worker(&listener, &mut child, deadline, timeouts.startup_timeout_ms);
        let stream = match stream {
            Ok(stream) => stream,
            Err(error) => {
                stop_child(&mut child);
                if let Some(handle) = stderr.take() {
                    let _ = handle.join();
                }
                return Err(error);
            }
        };

        let _ = stream.set_nonblocking(false);
        let _ = stream.set_nodelay(true);
        let _ = stream.set_write_timeout(Some(Duration::from_millis(
            timeouts.response_timeout_ms.max(1),
        )));
        let reader_stream = stream.try_clone()?;
        let (sender, frames) = mpsc::channel();
        let reader = thread::spawn(move || {
            let mut reader_stream = reader_stream;
            loop {
                match read_frame(&mut reader_stream) {
                    Ok(frame) => {
                        if sender.send(Ok(frame)).is_err() {
                            return;
                        }
                    }
                    Err(error) => {
                        let _ = sender.send(Err(error));
                        return;
                    }
                }
            }
        });

        match await_hello(
            &mut child,
            &frames,
            deadline,
            timeouts.startup_timeout_ms,
            &endpoint,
        ) {
            Ok(()) => Ok(Self {
                child,
                stream,
                frames,
                reader: Some(reader),
                stderr,
                timeouts,
                pending_logs: Vec::new(),
                alive: true,
            }),
            Err(error) => {
                stop_child(&mut child);
                let _ = reader.join();
                if let Some(handle) = stderr.take() {
                    let _ = handle.join();
                }
                Err(error)
            }
        }
    }

    /// Import a file in the worker and return its live registrations.
    pub fn load(&mut self, file: &str) -> Result<LoadedDefinitions, WorkerError> {
        self.write_frame(&Frame::Load {
            file: file.to_string(),
        })?;

        let deadline = self.response_deadline();
        loop {
            let frame = match self.next_frame(deadline)? {
                Some(frame) => frame,
                None => {
                    self.terminate();
                    return Err(WorkerError::ResponseTimeout(
                        self.timeouts.response_timeout_ms,
                    ));
                }
            };

            match frame {
                Frame::Loaded {
                    file,
                    tests,
                    hooks,
                    suites,
                } => {
                    return Ok(LoadedDefinitions {
                        file,
                        tests,
                        hooks,
                        suites,
                    });
                }
                Frame::Log {
                    test_id,
                    source,
                    message,
                } => self.pending_logs.push(PendingLog {
                    test_id,
                    source,
                    message,
                }),
                Frame::Error { message, .. } => {
                    return Err(WorkerError::WorkerReported(message));
                }
                other => {
                    return Err(WorkerError::UnexpectedFrame { kind: other.kind() });
                }
            }
        }
    }

    /// Execute plans in order. Timeouts and crashes are returned as results,
    /// not as an error, so the run can finish and report every test.
    pub fn run(&mut self, plans: &[ExecutionPlan]) -> Vec<TestResult> {
        let mut results: Vec<Option<TestResult>> = vec![None; plans.len()];
        if plans.is_empty() {
            return Vec::new();
        }

        if !self.alive {
            fill_remaining(
                &mut results,
                plans,
                0,
                Outcome::Failed,
                "worker is no longer running",
                0,
            );
            return finish_results(results);
        }

        if let Err(error) = self.write_frame(&Frame::Run {
            plans: plans.to_vec(),
        }) {
            let cause = self.terminate_and_describe();
            let message = format!("worker failed while receiving the run: {cause} ({error})");
            fill_remaining(&mut results, plans, 0, Outcome::Failed, &message, 0);
            return finish_results(results);
        }

        let mut cursor = 0usize;
        let mut deadline = self.response_deadline();
        while cursor < plans.len() {
            let frame = match self.next_frame(deadline) {
                Ok(Some(frame)) => frame,
                Ok(None) => {
                    let timeout_ms = self.timeouts.response_timeout_ms;
                    let plan = &plans[cursor];
                    let message = format!(
                        "worker response timed out after {timeout_ms} ms while running '{}'",
                        plan.test_name
                    );
                    results[cursor] =
                        Some(self.synthesize(plan, Outcome::TimedOut, &message, timeout_ms));
                    self.terminate();
                    fill_remaining(
                        &mut results,
                        plans,
                        cursor + 1,
                        Outcome::Interrupted,
                        "test was not executed because the worker stopped",
                        0,
                    );
                    break;
                }
                Err(WorkerError::Crashed(_cause)) if crate::shutdown::shutdown_level() > 0 => {
                    let plan = &plans[cursor];
                    results[cursor] = Some(self.synthesize(
                        plan,
                        Outcome::Interrupted,
                        &format!("shutdown was requested while running '{}'", plan.test_name),
                        0,
                    ));
                    self.terminate();
                    fill_remaining(
                        &mut results,
                        plans,
                        cursor + 1,
                        Outcome::Interrupted,
                        "shutdown was requested before the test started",
                        0,
                    );
                    break;
                }
                Err(WorkerError::Crashed(cause)) => {
                    let plan = &plans[cursor];
                    let message =
                        format!("worker crashed while running '{}': {cause}", plan.test_name);
                    results[cursor] = Some(self.synthesize(plan, Outcome::Failed, &message, 0));
                    self.terminate();
                    fill_remaining(
                        &mut results,
                        plans,
                        cursor + 1,
                        Outcome::Interrupted,
                        "test was not executed because the worker stopped",
                        0,
                    );
                    break;
                }
                Err(error) => {
                    let plan = &plans[cursor];
                    let message =
                        format!("worker failed while running '{}': {error}", plan.test_name);
                    results[cursor] = Some(self.synthesize(plan, Outcome::Failed, &message, 0));
                    self.terminate();
                    fill_remaining(
                        &mut results,
                        plans,
                        cursor + 1,
                        Outcome::Interrupted,
                        "test was not executed because the worker stopped",
                        0,
                    );
                    break;
                }
            };

            match frame {
                Frame::Result { mut result } => {
                    let plan = &plans[cursor];
                    let matched = self.take_logs(&plan.test_id);
                    if result.logs.is_empty() {
                        result.logs = matched;
                    }
                    results[cursor] = Some(result);
                    cursor += 1;
                    deadline = self.response_deadline();
                }
                Frame::Log {
                    test_id,
                    source,
                    message,
                } => self.pending_logs.push(PendingLog {
                    test_id,
                    source,
                    message,
                }),
                Frame::Error { message, file } => {
                    let plan = &plans[cursor];
                    let location = file
                        .as_deref()
                        .map(|file| format!(" in {file}"))
                        .unwrap_or_default();
                    let text = format!("worker reported an error{location}: {message}");
                    results[cursor] = Some(self.synthesize(plan, Outcome::Failed, &text, 0));
                    self.terminate();
                    fill_remaining(
                        &mut results,
                        plans,
                        cursor + 1,
                        Outcome::Interrupted,
                        "test was not executed because the worker stopped",
                        0,
                    );
                    break;
                }
                other => {
                    let plan = &plans[cursor];
                    let message = format!("worker sent an unexpected {} frame", other.kind());
                    results[cursor] = Some(self.synthesize(plan, Outcome::Failed, &message, 0));
                    self.terminate();
                    fill_remaining(
                        &mut results,
                        plans,
                        cursor + 1,
                        Outcome::Interrupted,
                        "test was not executed because the worker stopped",
                        0,
                    );
                    break;
                }
            }
        }

        fill_remaining(
            &mut results,
            plans,
            cursor,
            Outcome::Interrupted,
            "test was not executed because the worker stopped",
            0,
        );
        finish_results(results)
    }

    /// Whether the worker process is still running and usable.
    pub fn is_alive(&self) -> bool {
        self.alive
    }

    /// Ask the worker to tear down fixtures and exit.
    pub fn shutdown(&mut self, grace_ms: u64) -> Result<(), WorkerError> {
        if !self.alive {
            return Ok(());
        }

        if let Err(error) = self.write_frame(&Frame::Shutdown { grace_ms }) {
            self.terminate();
            return Err(error);
        }

        let deadline = Instant::now() + Duration::from_millis(grace_ms.max(1));
        loop {
            while self.frames.try_recv().is_ok() {}
            match self.child.try_wait() {
                Ok(Some(status)) => {
                    self.alive = false;
                    self.stop_reader();
                    let _ = self.take_stderr();
                    if status.success() {
                        return Ok(());
                    }
                    return Err(WorkerError::Crashed(describe_status(status)));
                }
                Ok(None) => {}
                Err(error) => {
                    self.terminate();
                    return Err(WorkerError::Io(error));
                }
            }

            if Instant::now() >= deadline {
                self.terminate();
                return Err(WorkerError::ResponseTimeout(grace_ms));
            }
            thread::sleep(Duration::from_millis(2));
        }
    }

    fn write_frame(&mut self, frame: &Frame) -> Result<(), WorkerError> {
        write_frame(&mut self.stream, frame).map_err(WorkerError::from)
    }

    fn response_deadline(&self) -> Instant {
        Instant::now() + Duration::from_millis(self.timeouts.response_timeout_ms)
    }

    fn next_frame(&mut self, deadline: Instant) -> Result<Option<Frame>, WorkerError> {
        loop {
            match self.child.try_wait() {
                Ok(Some(status)) => {
                    self.alive = false;
                    let stderr = self.take_stderr();
                    self.stop_reader();
                    return Err(WorkerError::Crashed(describe_with_stderr(status, stderr)));
                }
                Ok(None) => {}
                Err(error) => return Err(WorkerError::Io(error)),
            }

            // Stop waiting on the first signal so the CLI can exit promptly;
            // the orchestrator turns this into an interrupted result.
            if crate::shutdown::shutdown_level() > 0 {
                return Err(WorkerError::Crashed(
                    "interrupted by a shutdown signal".to_string(),
                ));
            }

            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Ok(None);
            }

            // Poll in short slices so a forced shutdown is observed mid-wait.
            let slice = remaining.min(Duration::from_millis(50));
            match self.frames.recv_timeout(slice) {
                Ok(Ok(frame)) => return Ok(Some(frame)),
                Ok(Err(error)) => {
                    if let Some(status) = self.wait_for_child(Duration::from_millis(250)) {
                        self.alive = false;
                        let stderr = self.take_stderr();
                        self.stop_reader();
                        return Err(WorkerError::Crashed(describe_with_stderr(status, stderr)));
                    }
                    self.alive = false;
                    self.stop_reader();
                    return Err(WorkerError::Protocol(error));
                }
                Err(RecvTimeoutError::Timeout) => continue,
                Err(RecvTimeoutError::Disconnected) => {
                    if let Some(status) = self.wait_for_child(Duration::from_millis(250)) {
                        self.alive = false;
                        let stderr = self.take_stderr();
                        return Err(WorkerError::Crashed(describe_with_stderr(status, stderr)));
                    }
                    self.alive = false;
                    return Err(WorkerError::NotRunning);
                }
            }
        }
    }

    fn wait_for_child(&mut self, timeout: Duration) -> Option<ExitStatus> {
        let deadline = Instant::now() + timeout;
        loop {
            match self.child.try_wait() {
                Ok(Some(status)) => return Some(status),
                Ok(None) if Instant::now() < deadline => {
                    thread::sleep(Duration::from_millis(2));
                }
                _ => return None,
            }
        }
    }

    fn take_logs(&mut self, test_id: &str) -> Vec<LogEntry> {
        let mut matched = Vec::new();
        self.pending_logs.retain(|log| {
            let belongs = match &log.test_id {
                None => true,
                Some(id) => id == test_id,
            };
            if belongs {
                matched.push(LogEntry {
                    source: log.source,
                    message: log.message.clone(),
                });
            }
            !belongs
        });
        matched
    }

    fn synthesize(
        &mut self,
        plan: &ExecutionPlan,
        outcome: Outcome,
        message: &str,
        duration_ms: u64,
    ) -> TestResult {
        let logs = self.take_logs(&plan.test_id);
        synthesized_result(plan, outcome, message, duration_ms, logs)
    }

    fn terminate_and_describe(&mut self) -> String {
        let status = self.child.try_wait().ok().flatten();
        self.terminate();
        match status {
            Some(status) => describe_status(status),
            None => "worker was terminated".to_string(),
        }
    }

    fn terminate(&mut self) {
        // Accepted sockets inherit the listener's nonblocking flag on macOS, so
        // this also recovers from a failed handshake that left the child alive.
        let _ = self.child.kill();
        let _ = self.child.wait();
        self.alive = false;
        self.stop_reader();
        let _ = self.take_stderr();
    }

    fn stop_reader(&mut self) {
        if let Some(handle) = self.reader.take() {
            let _ = handle.join();
        }
    }

    fn take_stderr(&mut self) -> String {
        match self.stderr.take() {
            Some(handle) => handle.join().unwrap_or_default(),
            None => String::new(),
        }
    }
}

impl Drop for WorkerSupervisor {
    fn drop(&mut self) {
        self.terminate();
    }
}

fn accept_worker(
    listener: &TcpListener,
    child: &mut Child,
    deadline: Instant,
    timeout_ms: u64,
) -> Result<TcpStream, WorkerStartupError> {
    loop {
        match listener.accept() {
            Ok((stream, _)) => return Ok(stream),
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                if let Some(status) = child.try_wait()? {
                    return Err(WorkerStartupError::Exited(describe_status(status)));
                }
                if Instant::now() >= deadline {
                    return Err(WorkerStartupError::ConnectTimeout(timeout_ms));
                }
                thread::sleep(Duration::from_millis(2));
            }
            Err(error) => return Err(WorkerStartupError::Io(error)),
        }
    }
}

fn await_hello(
    child: &mut Child,
    frames: &Receiver<Result<Frame, CodecError>>,
    deadline: Instant,
    timeout_ms: u64,
    endpoint: &ControlEndpoint,
) -> Result<(), WorkerStartupError> {
    if let Some(status) = child.try_wait()? {
        return Err(WorkerStartupError::Exited(describe_status(status)));
    }

    let remaining = deadline.saturating_duration_since(Instant::now());
    if remaining.is_zero() {
        return Err(WorkerStartupError::ReadinessTimeout(timeout_ms));
    }

    match frames.recv_timeout(remaining) {
        Ok(Ok(Frame::Hello {
            protocol_version,
            run_id,
            token,
        })) => {
            if protocol_version != PROTOCOL_VERSION {
                return Err(WorkerStartupError::Handshake(format!(
                    "worker speaks protocol version {protocol_version}, expected {PROTOCOL_VERSION}"
                )));
            }
            if run_id != endpoint.run_id {
                return Err(WorkerStartupError::Handshake(
                    "worker hello carried the wrong run id".to_string(),
                ));
            }
            if token != endpoint.token {
                return Err(WorkerStartupError::Handshake(
                    "worker hello carried the wrong token".to_string(),
                ));
            }
            Ok(())
        }
        Ok(Ok(other)) => Err(WorkerStartupError::UnexpectedFrame { kind: other.kind() }),
        Ok(Err(error)) => {
            if let Some(status) = child.try_wait()? {
                return Err(WorkerStartupError::Exited(describe_status(status)));
            }
            Err(WorkerStartupError::Protocol(error))
        }
        Err(RecvTimeoutError::Timeout) => Err(WorkerStartupError::ReadinessTimeout(timeout_ms)),
        Err(RecvTimeoutError::Disconnected) => {
            if let Some(status) = child.try_wait()? {
                return Err(WorkerStartupError::Exited(describe_status(status)));
            }
            Err(WorkerStartupError::Exited(
                "worker closed the control channel".to_string(),
            ))
        }
    }
}

fn spawn_stderr_reader(mut stderr: impl Read + Send + 'static) -> JoinHandle<String> {
    thread::spawn(move || {
        let mut text = String::new();
        let _ = stderr.read_to_string(&mut text);
        text
    })
}

fn stop_child(child: &mut Child) {
    let _ = child.kill();
    let _ = child.wait();
}

fn describe_status(status: ExitStatus) -> String {
    match status.code() {
        Some(code) => format!("exit status: {code}"),
        None => status.to_string(),
    }
}

fn describe_with_stderr(status: ExitStatus, stderr: String) -> String {
    let trimmed = stderr.trim();
    if trimmed.is_empty() {
        describe_status(status)
    } else {
        format!("{}: {}", describe_status(status), trimmed)
    }
}

pub(crate) fn synthesized_result(
    plan: &ExecutionPlan,
    outcome: Outcome,
    message: &str,
    duration_ms: u64,
    logs: Vec<LogEntry>,
) -> TestResult {
    let error = TestError {
        message: message.to_string(),
        stack: None,
    };
    let status = match outcome {
        Outcome::TimedOut => AttemptStatus::TimedOut,
        Outcome::Interrupted => AttemptStatus::Interrupted,
        _ => AttemptStatus::Failed,
    };

    let mut result = TestResult::new(
        plan.file_path.to_string_lossy().to_string(),
        plan.test_name.clone(),
        plan.suite_path.clone(),
        outcome,
    );
    result.project = plan.project.clone();
    result.duration_ms = duration_ms;
    result.error = Some(error.clone());
    result.attempts = vec![Attempt {
        status,
        duration_ms,
        error: Some(error),
    }];
    result.logs = logs;
    result
}

fn fill_remaining(
    results: &mut [Option<TestResult>],
    plans: &[ExecutionPlan],
    start: usize,
    outcome: Outcome,
    message: &str,
    duration_ms: u64,
) {
    for (plan, slot) in plans.iter().zip(results.iter_mut()).skip(start) {
        if slot.is_none() {
            *slot = Some(synthesized_result(
                plan,
                outcome,
                message,
                duration_ms,
                Vec::new(),
            ));
        }
    }
}

fn finish_results(results: Vec<Option<TestResult>>) -> Vec<TestResult> {
    results.into_iter().flatten().collect()
}

fn generate_token() -> String {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or_default();
    let mut token = String::with_capacity(32);
    for round in 0..2 {
        let mut hasher = RandomState::new().build_hasher();
        hasher.write_u128(now);
        hasher.write_u8(round);
        token.push_str(&format!("{:016x}", hasher.finish()));
    }
    token
}

fn generate_run_id() -> String {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or_default();
    format!("run-{}-{now}", std::process::id())
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;
    use std::env;
    use turbosheet_protocol::plan::{PlannedHook, TestModifier};

    const MOCK_ENV: &str = "TURBOSHEET_MOCK_MODE";

    #[test]
    #[ignore = "invoked as a child process by the supervisor tests"]
    fn mock_worker_main() {
        let mode = match env::var(MOCK_ENV) {
            Ok(mode) => mode,
            Err(_) => return,
        };

        if mode == "no_connect" {
            std::process::exit(7);
        }
        if mode == "never_connect" {
            thread::sleep(Duration::from_secs(10));
            return;
        }

        let host = env::var(CONTROL_HOST_ENV).expect("control host");
        let port: u16 = env::var(CONTROL_PORT_ENV)
            .expect("control port")
            .parse()
            .expect("numeric control port");
        let mut stream = TcpStream::connect((host.as_str(), port)).expect("connect to supervisor");
        let token = env::var(TOKEN_ENV).expect("token");
        let run_id = env::var(RUN_ID_ENV).expect("run id");

        if mode == "no_hello" {
            thread::sleep(Duration::from_secs(10));
            return;
        }

        let hello_token = if mode == "wrong_token" {
            "wrong-token".to_string()
        } else {
            token
        };
        write_frame(
            &mut stream,
            &Frame::Hello {
                protocol_version: PROTOCOL_VERSION,
                run_id,
                token: hello_token,
            },
        )
        .expect("write hello");

        if mode == "wrong_token" {
            thread::sleep(Duration::from_secs(10));
            return;
        }

        loop {
            let frame = match read_frame(&mut stream) {
                Ok(frame) => frame,
                Err(_) => return,
            };

            match frame {
                Frame::Load { file } => {
                    if mode == "server_error_on_load" {
                        write_frame(
                            &mut stream,
                            &Frame::Error {
                                message: "cannot import mock file".to_string(),
                                file: Some(file),
                            },
                        )
                        .expect("write error");
                        continue;
                    }

                    write_frame(
                        &mut stream,
                        &Frame::Log {
                            test_id: None,
                            source: LogSource::Console,
                            message: "module log".to_string(),
                        },
                    )
                    .expect("write module log");
                    write_frame(
                        &mut stream,
                        &Frame::Loaded {
                            file,
                            tests: vec![mock_test_definition()],
                            hooks: Vec::new(),
                            suites: Vec::new(),
                        },
                    )
                    .expect("write loaded");
                }
                Frame::Run { plans } => {
                    if mode == "die_on_run" {
                        eprintln!("mock worker dying on purpose");
                        std::process::exit(9);
                    }
                    if mode == "silent_on_run" {
                        loop {
                            thread::sleep(Duration::from_secs(1));
                        }
                    }

                    for plan in plans {
                        write_frame(
                            &mut stream,
                            &Frame::Log {
                                test_id: Some(plan.test_id.clone()),
                                source: LogSource::Console,
                                message: "test log".to_string(),
                            },
                        )
                        .expect("write test log");

                        let mut result = TestResult::new(
                            plan.file_path.to_string_lossy().to_string(),
                            plan.test_name.clone(),
                            plan.suite_path.clone(),
                            Outcome::Passed,
                        );
                        if mode == "logs_in_result" {
                            result.logs = vec![LogEntry {
                                source: LogSource::Console,
                                message: "from result".to_string(),
                            }];
                        }
                        write_frame(&mut stream, &Frame::Result { result }).expect("write result");
                    }
                }
                Frame::Shutdown { .. } => return,
                _ => {}
            }
        }
    }

    fn mock_test_definition() -> TestDefinition {
        TestDefinition {
            id: "t1".to_string(),
            name: "mock test".to_string(),
            suite_path: Vec::new(),
            modifier: TestModifier::Normal,
            timeout_ms: None,
        }
    }

    fn command(mode: &str) -> WorkerCommand {
        WorkerCommand::new(env::current_exe().expect("current test binary"))
            .args([
                "--ignored",
                "--exact",
                "worker::tests::mock_worker_main",
                "--nocapture",
            ])
            .env(MOCK_ENV, mode)
    }

    fn timeouts() -> TimeoutConfig {
        TimeoutConfig::new(5_000, 5_000, 10_000).expect("valid test timeouts")
    }

    fn plan() -> ExecutionPlan {
        ExecutionPlan {
            test_id: "t1".to_string(),
            test_name: "mock test".to_string(),
            suite_path: Vec::new(),
            file_path: PathBuf::from("/tmp/mock.tsheet.ts"),
            project: None,
            modifier: TestModifier::Normal,
            timeout_ms: 1_000,
            retry: 0,
            worker_index: 0,
            before_all: Vec::<PlannedHook>::new(),
            before_each: Vec::new(),
            after_each: Vec::new(),
            after_all: Vec::new(),
        }
    }

    #[test]
    fn starts_a_worker_and_attaches_log_frames_to_its_result() {
        let mut supervisor =
            WorkerSupervisor::spawn(command("pass"), timeouts()).expect("spawn mock worker");
        let loaded = supervisor
            .load("/tmp/mock.tsheet.ts")
            .expect("load mock file");
        assert_eq!(loaded.file, "/tmp/mock.tsheet.ts");
        assert_eq!(loaded.tests, vec![mock_test_definition()]);

        let results = supervisor.run(&[plan()]);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].outcome, Outcome::Passed);
        assert_eq!(
            results[0].logs,
            vec![
                LogEntry {
                    source: LogSource::Console,
                    message: "module log".to_string(),
                },
                LogEntry {
                    source: LogSource::Console,
                    message: "test log".to_string(),
                },
            ]
        );

        supervisor.shutdown(1_000).expect("shutdown");
    }

    #[test]
    fn does_not_duplicate_logs_already_present_on_the_result() {
        let mut supervisor = WorkerSupervisor::spawn(command("logs_in_result"), timeouts())
            .expect("spawn mock worker");
        supervisor
            .load("/tmp/mock.tsheet.ts")
            .expect("load mock file");

        let results = supervisor.run(&[plan()]);
        assert_eq!(
            results[0].logs,
            vec![LogEntry {
                source: LogSource::Console,
                message: "from result".to_string(),
            }]
        );
        supervisor.shutdown(1_000).expect("shutdown");
    }

    #[test]
    fn rejects_a_worker_that_never_announces_itself() {
        let timeouts = TimeoutConfig::new(5_000, 250, 10_000).expect("valid timeouts");
        let error = match WorkerSupervisor::spawn(command("no_hello"), timeouts) {
            Ok(mut supervisor) => {
                let _ = supervisor.shutdown(0);
                panic!("worker without hello must not be accepted");
            }
            Err(error) => error,
        };
        assert!(
            matches!(error, WorkerStartupError::ReadinessTimeout(250)),
            "unexpected error: {error}"
        );
    }

    #[test]
    fn rejects_a_worker_that_exits_before_connecting() {
        let timeouts = TimeoutConfig::new(5_000, 5_000, 10_000).expect("valid timeouts");
        let error = match WorkerSupervisor::spawn(command("no_connect"), timeouts) {
            Ok(_) => panic!("worker that exits must not be accepted"),
            Err(error) => error,
        };
        assert!(
            matches!(error, WorkerStartupError::Exited(_)),
            "unexpected error: {error}"
        );
        assert!(error.to_string().contains('7'), "unexpected error: {error}");
    }

    #[test]
    fn enforces_the_startup_timeout_when_a_worker_never_connects() {
        let timeouts = TimeoutConfig::new(5_000, 250, 10_000).expect("valid timeouts");
        let error = match WorkerSupervisor::spawn(command("never_connect"), timeouts) {
            Ok(_) => panic!("worker that never connects must not be accepted"),
            Err(error) => error,
        };
        assert!(
            matches!(error, WorkerStartupError::ConnectTimeout(250)),
            "unexpected error: {error}"
        );
    }

    #[test]
    fn rejects_a_worker_with_the_wrong_token() {
        let timeouts = TimeoutConfig::new(5_000, 5_000, 10_000).expect("valid timeouts");
        let error = match WorkerSupervisor::spawn(command("wrong_token"), timeouts) {
            Ok(_) => panic!("worker with a bad token must not be accepted"),
            Err(error) => error,
        };
        assert!(
            matches!(error, WorkerStartupError::Handshake(_)),
            "unexpected error: {error}"
        );
        assert!(
            error.to_string().contains("token"),
            "unexpected error: {error}"
        );
    }

    #[test]
    fn reports_a_hung_worker_as_timed_out_and_completes_the_run() {
        let timeouts = TimeoutConfig::new(100, 5_000, 250).expect("valid timeouts");
        let mut supervisor =
            WorkerSupervisor::spawn(command("silent_on_run"), timeouts).expect("spawn mock worker");
        supervisor
            .load("/tmp/mock.tsheet.ts")
            .expect("load mock file");

        let results = supervisor.run(&[plan(), plan()]);
        assert_eq!(results.len(), 2);
        assert_eq!(results[0].outcome, Outcome::TimedOut);
        assert_eq!(results[0].duration_ms, 250);
        assert!(results[0]
            .error
            .as_ref()
            .expect("timeout error")
            .message
            .contains("timed out"));
        assert_eq!(results[1].outcome, Outcome::Interrupted);
    }

    #[test]
    fn attributes_a_worker_death_and_runs_the_next_test_in_a_fresh_worker() {
        let mut supervisor =
            WorkerSupervisor::spawn(command("die_on_run"), timeouts()).expect("spawn mock worker");
        supervisor
            .load("/tmp/mock.tsheet.ts")
            .expect("load mock file");

        let results = supervisor.run(&[plan()]);
        assert_eq!(results[0].outcome, Outcome::Failed);
        let message = &results[0].error.as_ref().expect("crash error").message;
        assert!(message.contains("crashed"), "unexpected message: {message}");
        assert!(
            message.contains("exit status"),
            "unexpected message: {message}"
        );

        let mut fresh =
            WorkerSupervisor::spawn(command("pass"), timeouts()).expect("spawn fresh worker");
        fresh
            .load("/tmp/mock.tsheet.ts")
            .expect("load in fresh worker");
        let results = fresh.run(&[plan()]);
        assert_eq!(results[0].outcome, Outcome::Passed);
        fresh.shutdown(1_000).expect("shutdown fresh worker");
    }
}
