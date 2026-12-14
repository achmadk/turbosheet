//! File scheduling with configurable workers, retries, and crash recovery.
//!
//! The scheduler owns the run plan: files are distributed across worker
//! processes, each file is loaded once, and every registered test produces
//! exactly one result. A dead worker is replaced before the next test, while a
//! retry appends attempts to the same result instead of emitting duplicates.

use crate::classify::finalize_result;
use crate::collection::{fail_closed_results, CollectionFailureKind, CollectionOutcome};
use crate::config::TimeoutConfig;
use crate::shutdown::shutdown_level;
use crate::worker::LoadedDefinitions;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;
use turbosheet_ipc::outcome::Outcome;
use turbosheet_ipc::plan::{DiscoveredFile, ExecutionPlan, PlanBuilder};
use turbosheet_ipc::result::{Attempt, AttemptStatus, TestError, TestResult};

/// The worker operations the scheduler needs.
///
/// The real implementation is [`crate::WorkerSupervisor`]; tests substitute a
/// scripted worker so worker reuse, retries, and recovery are provable without
/// Node.
pub trait Worker: Send {
    fn load(&mut self, file: &str) -> Result<LoadedDefinitions, String>;
    fn run(&mut self, plans: &[ExecutionPlan]) -> Vec<TestResult>;

    /// Run plans while observing the process shutdown counter.
    ///
    /// The default implementation ignores signals; the supervisor overrides it
    /// to stop within the grace period.
    fn run_interruptible(&mut self, plans: &[ExecutionPlan], _grace_ms: u64) -> Vec<TestResult> {
        self.run(plans)
    }

    fn shutdown(&mut self, grace_ms: u64) -> Result<(), String>;
    fn is_alive(&self) -> bool;
}

/// Creates one worker process per scheduler slot.
pub type WorkerFactory = dyn Fn() -> Result<Box<dyn Worker>, String> + Send + Sync;

/// How many workers to use and how often to retry hard failures.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SchedulerConfig {
    pub workers: usize,
    pub retries: u32,
    pub timeouts: TimeoutConfig,
    pub shutdown_grace_ms: u64,
    pub project: Option<String>,
}

impl SchedulerConfig {
    pub fn new(
        workers: usize,
        retries: u32,
        timeouts: TimeoutConfig,
        shutdown_grace_ms: u64,
    ) -> Self {
        Self {
            workers: workers.max(1),
            retries,
            timeouts,
            shutdown_grace_ms,
            project: None,
        }
    }

    /// Record this run's project name on every planned test.
    pub fn with_project(mut self, project: Option<String>) -> Self {
        self.project = project;
        self
    }
}

impl Default for SchedulerConfig {
    fn default() -> Self {
        Self {
            workers: 1,
            retries: 0,
            timeouts: TimeoutConfig::default(),
            shutdown_grace_ms: 5_000,
            project: None,
        }
    }
}

/// Everything one scheduler run produced.
#[derive(Debug, Clone, Default)]
pub struct RunReport {
    pub results: Vec<TestResult>,
    /// A signal stopped scheduling or interrupted an in-flight test.
    pub interrupted: bool,
}

/// Distributes files across workers and turns every test into one result.
pub struct Scheduler<'a> {
    config: SchedulerConfig,
    factory: &'a WorkerFactory,
}

struct WorkerSlot {
    worker: Box<dyn Worker>,
    loaded_file: Option<String>,
    definitions: Option<LoadedDefinitions>,
}

impl WorkerSlot {
    fn is_alive(&self) -> bool {
        self.worker.is_alive()
    }
}

impl<'a> Scheduler<'a> {
    pub fn new(config: SchedulerConfig, factory: &'a WorkerFactory) -> Self {
        Self { config, factory }
    }

    /// Run every discovered file, preserving file and plan order in results.
    pub fn run(&self, files: &[DiscoveredFile]) -> RunReport {
        if files.is_empty() {
            return RunReport::default();
        }

        let worker_count = self.config.workers.max(1).min(files.len());
        let slots: Vec<Mutex<Option<Vec<TestResult>>>> =
            (0..files.len()).map(|_| Mutex::new(None)).collect();
        let interrupted = AtomicBool::new(false);

        thread::scope(|scope| {
            for worker_index in 0..worker_count {
                let slots = &slots;
                let interrupted = &interrupted;
                let indices: Vec<usize> =
                    (worker_index..files.len()).step_by(worker_count).collect();

                scope.spawn(move || {
                    let mut slot: Option<WorkerSlot> = None;
                    for index in indices {
                        if shutdown_level() > 0 {
                            interrupted.store(true, Ordering::SeqCst);
                            break;
                        }

                        let (results, stopped) =
                            self.run_file(&files[index], &mut slot, worker_index);
                        if let Ok(mut cell) = slots[index].lock() {
                            *cell = Some(results);
                        }
                        if stopped {
                            interrupted.store(true, Ordering::SeqCst);
                            break;
                        }
                    }

                    if let Some(mut slot) = slot {
                        if slot.is_alive() {
                            let _ = slot.worker.shutdown(self.config.shutdown_grace_ms);
                        }
                    }
                });
            }
        });

        let mut results = Vec::new();
        for slot in slots {
            let value = slot
                .into_inner()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            if let Some(file_results) = value {
                results.extend(file_results);
            }
        }

        let interrupted = interrupted.load(Ordering::SeqCst)
            || shutdown_level() > 0
            || results
                .iter()
                .any(|result| result.outcome == Outcome::Interrupted);

        RunReport {
            results,
            interrupted,
        }
    }

    fn run_file(
        &self,
        file: &DiscoveredFile,
        slot: &mut Option<WorkerSlot>,
        worker_index: usize,
    ) -> (Vec<TestResult>, bool) {
        if shutdown_level() > 0 {
            return (Vec::new(), true);
        }

        let path_text = file.path.to_string_lossy().to_string();
        let loaded = match self.ensure_file(slot, &path_text) {
            Ok(loaded) => loaded,
            Err(error) => {
                self.drop_dead_worker(slot);
                let result = failure_result(&file.path, failure_kind(&error), error);
                return (vec![result], shutdown_level() > 0);
            }
        };

        let mut builder = PlanBuilder::new(file.path.clone())
            .default_timeout_ms(self.config.timeouts.test_timeout_ms)
            .with_tests(loaded.tests)
            .with_hooks(loaded.hooks);
        if let Some(project) = &self.config.project {
            builder = builder.project(project.clone());
        }
        let plans = match builder.build() {
            Ok(plans) => plans,
            Err(error) => {
                let result =
                    failure_result(&file.path, CollectionFailureKind::Import, error.to_string());
                return (vec![result], shutdown_level() > 0);
            }
        };

        if plans.is_empty() {
            let result = failure_result(
                &file.path,
                CollectionFailureKind::NoTests,
                format!("no tests collected from '{}'", file.path.display()),
            );
            return (vec![result], shutdown_level() > 0);
        }

        let mut results = Vec::with_capacity(plans.len());
        for (index, plan) in plans.iter().enumerate() {
            if shutdown_level() > 0 {
                for remaining in &plans[index..] {
                    results.push(synthesized_result(
                        remaining,
                        Outcome::Interrupted,
                        "shutdown was requested before the test started",
                    ));
                }
                return (results, true);
            }

            let result = self.execute_with_retries(slot, &path_text, plan, worker_index);
            let was_interrupted = result.outcome == Outcome::Interrupted;
            results.push(result);

            if was_interrupted {
                for remaining in &plans[index + 1..] {
                    results.push(synthesized_result(
                        remaining,
                        Outcome::Interrupted,
                        "shutdown was requested before the test started",
                    ));
                }
                return (results, true);
            }
        }

        (results, false)
    }

    fn execute_with_retries(
        &self,
        slot: &mut Option<WorkerSlot>,
        file: &str,
        plan: &ExecutionPlan,
        worker_index: usize,
    ) -> TestResult {
        let mut attempt_plan = plan.clone();
        attempt_plan.worker_index = worker_index as u32;
        let mut result = match self.execute_once(slot, file, &attempt_plan) {
            Ok(result) => result,
            Err(error) => {
                return synthesized_result(plan, Outcome::Failed, &error);
            }
        };

        let mut attempts = if result.attempts.is_empty() {
            vec![attempt_from_result(&result)]
        } else {
            result.attempts.clone()
        };
        let mut logs = result.logs.clone();
        let mut duration_ms = result.duration_ms;
        let mut retries_used = 0u32;

        while result.outcome.is_hard_failure()
            && result.outcome != Outcome::Interrupted
            && retries_used < self.config.retries
            && shutdown_level() == 0
        {
            retries_used += 1;
            attempt_plan.retry = retries_used;
            match self.execute_once(slot, file, &attempt_plan) {
                Ok(retry) => {
                    if retry.attempts.is_empty() {
                        attempts.push(attempt_from_result(&retry));
                    } else {
                        attempts.extend(retry.attempts.iter().cloned());
                    }
                    logs.extend(retry.logs.iter().cloned());
                    duration_ms = duration_ms.saturating_add(retry.duration_ms);
                    result = retry;
                }
                Err(error) => {
                    let error = TestError {
                        message: error,
                        stack: None,
                    };
                    attempts.push(Attempt {
                        status: AttemptStatus::Failed,
                        duration_ms: 0,
                        error: Some(error.clone()),
                    });
                    result.outcome = Outcome::Failed;
                    result.error = Some(error);
                }
            }
        }

        result.attempts = attempts;
        result.logs = logs;
        result.duration_ms = duration_ms;
        result.retries = retries_used;

        let mut finalized = finalize_result(result, plan.modifier);
        if finalized.outcome == Outcome::Flaky {
            finalized.error = None;
        }
        finalized.retries = finalized.attempts.len().saturating_sub(1) as u32;
        finalized
    }

    fn execute_once(
        &self,
        slot: &mut Option<WorkerSlot>,
        file: &str,
        plan: &ExecutionPlan,
    ) -> Result<TestResult, String> {
        self.ensure_file(slot, file)?;
        let Some(entry) = slot.as_mut() else {
            return Err("worker slot was not initialized".to_string());
        };
        let mut results = entry
            .worker
            .run_interruptible(std::slice::from_ref(plan), self.config.shutdown_grace_ms);

        if !entry.worker.is_alive() {
            entry.loaded_file = None;
            entry.definitions = None;
        }

        if results.is_empty() {
            return Err("worker returned no result for the test".to_string());
        }
        Ok(results.remove(0))
    }

    fn ensure_file(
        &self,
        slot: &mut Option<WorkerSlot>,
        file: &str,
    ) -> Result<LoadedDefinitions, String> {
        self.ensure_slot(slot)?;
        let Some(entry) = slot.as_mut() else {
            return Err("worker slot was not initialized".to_string());
        };

        if entry.loaded_file.as_deref() == Some(file) {
            if let Some(definitions) = &entry.definitions {
                return Ok(definitions.clone());
            }
        }

        let loaded = entry.worker.load(file)?;
        entry.loaded_file = Some(file.to_string());
        entry.definitions = Some(loaded.clone());
        Ok(loaded)
    }

    fn ensure_slot(&self, slot: &mut Option<WorkerSlot>) -> Result<(), String> {
        if slot.as_ref().map(WorkerSlot::is_alive).unwrap_or(false) {
            return Ok(());
        }

        *slot = None;
        let worker = (self.factory)()?;
        *slot = Some(WorkerSlot {
            worker,
            loaded_file: None,
            definitions: None,
        });
        Ok(())
    }

    fn drop_dead_worker(&self, slot: &mut Option<WorkerSlot>) {
        if slot
            .as_ref()
            .map(|entry| !entry.is_alive())
            .unwrap_or(false)
        {
            *slot = None;
        }
    }
}

fn synthesized_result(plan: &ExecutionPlan, outcome: Outcome, message: &str) -> TestResult {
    crate::worker::synthesized_result(plan, outcome, message, 0, Vec::new())
}

fn attempt_from_result(result: &TestResult) -> Attempt {
    let status = match result.outcome {
        Outcome::Passed => AttemptStatus::Passed,
        Outcome::TimedOut => AttemptStatus::TimedOut,
        Outcome::Interrupted => AttemptStatus::Interrupted,
        _ => AttemptStatus::Failed,
    };
    Attempt {
        status,
        duration_ms: result.duration_ms,
        error: result.error.clone(),
    }
}

fn failure_result(
    file: &Path,
    kind: CollectionFailureKind,
    message: impl Into<String>,
) -> TestResult {
    let outcomes = [CollectionOutcome::failed(file, kind, message)];
    match fail_closed_results(&outcomes).pop() {
        Some(result) => result,
        None => TestResult::new(
            file.to_string_lossy().to_string(),
            String::new(),
            Vec::new(),
            turbosheet_ipc::outcome::Outcome::Failed,
        ),
    }
}

fn failure_kind(message: &str) -> CollectionFailureKind {
    let lowered = message.to_ascii_lowercase();
    if lowered.contains("no tests were collected") || lowered.contains("no tests collected") {
        CollectionFailureKind::NoTests
    } else if lowered.contains("unsupported syntax") {
        CollectionFailureKind::Transform
    } else if lowered.contains("cannot parse") || lowered.contains("parse error") {
        CollectionFailureKind::Parse
    } else if lowered.contains("top-level") {
        CollectionFailureKind::TopLevelThrow
    } else if lowered.contains("cannot read") || lowered.contains("read error") {
        CollectionFailureKind::Read
    } else {
        CollectionFailureKind::Import
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;
    use crate::exit_code::exit_code;
    use std::collections::VecDeque;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;
    use turbosheet_ipc::plan::TestModifier;

    #[derive(Default)]
    struct FakeState {
        spawns: AtomicUsize,
        loads: Mutex<Vec<String>>,
        runs: Mutex<Vec<String>>,
        script: Mutex<VecDeque<(Outcome, bool)>>,
        fail_load: Mutex<Option<String>>,
    }

    struct FakeWorker {
        state: Arc<FakeState>,
        alive: bool,
    }

    impl Worker for FakeWorker {
        fn load(&mut self, file: &str) -> Result<LoadedDefinitions, String> {
            self.state
                .loads
                .lock()
                .expect("loads")
                .push(file.to_string());
            if let Some(message) = self.state.fail_load.lock().expect("fail load").clone() {
                return Err(message);
            }

            let names: Vec<String> = if file.contains("two") {
                vec!["one".to_string(), "two".to_string()]
            } else {
                vec![Path::new(file)
                    .file_name()
                    .map(|name| name.to_string_lossy().to_string())
                    .unwrap_or_else(|| "test".to_string())
                    .trim_end_matches(".tsheet.ts")
                    .to_string()]
            };
            let tests = names
                .into_iter()
                .map(|name| turbosheet_ipc::plan::TestDefinition {
                    id: name.clone(),
                    name,
                    suite_path: Vec::new(),
                    modifier: TestModifier::Normal,
                    timeout_ms: None,
                })
                .collect();

            Ok(LoadedDefinitions {
                file: file.to_string(),
                tests,
                hooks: Vec::new(),
                suites: Vec::new(),
            })
        }

        fn run(&mut self, plans: &[ExecutionPlan]) -> Vec<TestResult> {
            plans
                .iter()
                .map(|plan| {
                    self.state
                        .runs
                        .lock()
                        .expect("runs")
                        .push(plan.test_id.clone());
                    let (outcome, dies) = self
                        .state
                        .script
                        .lock()
                        .expect("script")
                        .pop_front()
                        .unwrap_or((Outcome::Passed, false));
                    if dies {
                        self.alive = false;
                    }
                    fake_result(plan, outcome)
                })
                .collect()
        }

        fn shutdown(&mut self, _grace_ms: u64) -> Result<(), String> {
            self.alive = false;
            Ok(())
        }

        fn is_alive(&self) -> bool {
            self.alive
        }
    }

    fn fake_result(plan: &ExecutionPlan, outcome: Outcome) -> TestResult {
        let mut result = TestResult::new(
            plan.file_path.to_string_lossy().to_string(),
            plan.test_name.clone(),
            plan.suite_path.clone(),
            outcome,
        );
        result.duration_ms = 1;
        result.error = outcome.is_hard_failure().then(|| TestError {
            message: format!("scripted {outcome:?}"),
            stack: None,
        });
        result.attempts = vec![Attempt {
            status: match outcome {
                Outcome::Passed => AttemptStatus::Passed,
                Outcome::TimedOut => AttemptStatus::TimedOut,
                Outcome::Interrupted => AttemptStatus::Interrupted,
                _ => AttemptStatus::Failed,
            },
            duration_ms: 1,
            error: result.error.clone(),
        }];
        result
    }

    fn files(names: &[&str]) -> Vec<DiscoveredFile> {
        names
            .iter()
            .map(|name| DiscoveredFile::new(PathBuf::from(format!("/tmp/{name}.tsheet.ts"))))
            .collect()
    }

    fn run_with(
        state: Arc<FakeState>,
        config: SchedulerConfig,
        discovered: &[DiscoveredFile],
    ) -> RunReport {
        let factory_state = Arc::clone(&state);
        let factory = move || -> Result<Box<dyn Worker>, String> {
            factory_state.spawns.fetch_add(1, Ordering::SeqCst);
            Ok(Box::new(FakeWorker {
                state: Arc::clone(&factory_state),
                alive: true,
            }))
        };
        Scheduler::new(config, &factory).run(discovered)
    }

    fn config(workers: usize, retries: u32) -> SchedulerConfig {
        SchedulerConfig {
            workers,
            retries,
            timeouts: TimeoutConfig::default(),
            shutdown_grace_ms: 1,
            project: None,
        }
    }

    #[test]
    fn one_worker_is_reused_across_files_and_results_are_unique() {
        let state = Arc::new(FakeState::default());
        let report = run_with(
            Arc::clone(&state),
            config(1, 0),
            &files(&["alpha", "beta", "gamma"]),
        );

        assert_eq!(state.spawns.load(Ordering::SeqCst), 1);
        assert_eq!(state.loads.lock().expect("loads").len(), 3);
        assert_eq!(report.results.len(), 3);
        let names: Vec<&str> = report
            .results
            .iter()
            .map(|result| result.test_name.as_str())
            .collect();
        assert_eq!(names, vec!["alpha", "beta", "gamma"]);
        assert_eq!(exit_code(&report.results), 0);
    }

    #[test]
    fn the_configured_worker_count_is_used() {
        let state = Arc::new(FakeState::default());
        let report = run_with(
            Arc::clone(&state),
            config(2, 0),
            &files(&["a", "b", "c", "d"]),
        );

        assert_eq!(state.spawns.load(Ordering::SeqCst), 2);
        assert_eq!(report.results.len(), 4);
    }

    #[test]
    fn a_retry_that_passes_is_flaky_and_records_both_attempts() {
        let state = Arc::new(FakeState::default());
        state
            .script
            .lock()
            .expect("script")
            .extend([(Outcome::Failed, false), (Outcome::Passed, false)]);

        let report = run_with(Arc::clone(&state), config(1, 1), &files(&["flaky"]));
        assert_eq!(report.results.len(), 1);
        let result = &report.results[0];
        assert_eq!(result.outcome, Outcome::Flaky);
        assert_eq!(result.attempts.len(), 2);
        assert_eq!(result.retries, 1);
        assert!(result.error.is_none());
        assert_eq!(state.runs.lock().expect("runs").len(), 2);
        assert_eq!(exit_code(&report.results), 0);
    }

    #[test]
    fn exhausted_retries_stay_failed_with_every_attempt() {
        let state = Arc::new(FakeState::default());
        state
            .script
            .lock()
            .expect("script")
            .extend([(Outcome::Failed, false), (Outcome::Failed, false)]);

        let report = run_with(Arc::clone(&state), config(1, 1), &files(&["broken"]));
        let result = &report.results[0];
        assert_eq!(result.outcome, Outcome::Failed);
        assert_eq!(result.attempts.len(), 2);
        assert_eq!(result.retries, 1);
        assert!(result.error.is_some());
        assert_eq!(exit_code(&report.results), 1);
    }

    #[test]
    fn a_worker_death_is_attributed_and_the_next_test_uses_a_fresh_worker() {
        let state = Arc::new(FakeState::default());
        state
            .script
            .lock()
            .expect("script")
            .extend([(Outcome::Failed, true), (Outcome::Passed, false)]);

        let report = run_with(Arc::clone(&state), config(1, 0), &files(&["two"]));
        assert_eq!(report.results.len(), 2);
        assert_eq!(report.results[0].outcome, Outcome::Failed);
        assert_eq!(report.results[1].outcome, Outcome::Passed);
        assert_eq!(state.spawns.load(Ordering::SeqCst), 2);
        assert_eq!(state.loads.lock().expect("loads").len(), 2);
    }

    #[test]
    fn a_collection_error_is_a_failed_result_not_a_missing_test() {
        let state = Arc::new(FakeState::default());
        *state.fail_load.lock().expect("fail load") = Some("cannot import file: boom".to_string());

        let report = run_with(Arc::clone(&state), config(1, 0), &files(&["broken"]));
        assert_eq!(report.results.len(), 1);
        assert_eq!(report.results[0].outcome, Outcome::Failed);
        assert_eq!(report.results[0].test_name, "<collection>");
        assert!(report.results[0]
            .error
            .as_ref()
            .expect("error")
            .message
            .contains("import error"));
        assert_eq!(exit_code(&report.results), 1);
    }

    #[test]
    fn two_tests_in_one_file_produce_no_duplicate_results() {
        let state = Arc::new(FakeState::default());
        let report = run_with(Arc::clone(&state), config(1, 0), &files(&["two"]));

        assert_eq!(report.results.len(), 2);
        let names: Vec<&str> = report
            .results
            .iter()
            .map(|result| result.test_name.as_str())
            .collect();
        assert_eq!(names, vec!["one", "two"]);
    }
}
