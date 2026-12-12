//! Discovery and planning types, including deterministic hook ordering.
//!
//! The planner never drops a test: skipped and fixme tests are retained with
//! their modifier so reporters can show them. Every plan carries the real file
//! path it came from.

use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::PathBuf;
use thiserror::Error;

/// A modifier attached to a registered test.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TestModifier {
    Normal,
    Only,
    Skip,
    Fixme,
    Fail,
    Slow,
}

impl TestModifier {
    /// Whether the test body may run at all.
    ///
    /// `skip` and `fixme` tests stay in the plan but never execute.
    pub fn executes(self) -> bool {
        !matches!(self, Self::Skip | Self::Fixme)
    }
}

/// A hook registration kind.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum HookKind {
    BeforeAll,
    AfterAll,
    BeforeEach,
    AfterEach,
}

impl HookKind {
    /// Before hooks run parent-first; after hooks run child-first.
    pub fn runs_parent_first(self) -> bool {
        matches!(self, Self::BeforeAll | Self::BeforeEach)
    }
}

/// The kind of a `describe` suite.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SuiteType {
    Default,
    Serial,
    Parallel,
    Skip,
    Only,
}

/// One discovered test file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredFile {
    pub path: PathBuf,
}

impl DiscoveredFile {
    pub fn new(path: impl Into<PathBuf>) -> Self {
        Self { path: path.into() }
    }
}

/// A test registered by importing a test file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TestDefinition {
    pub id: String,
    pub name: String,
    pub suite_path: Vec<String>,
    pub modifier: TestModifier,
    pub timeout_ms: Option<u64>,
}

/// A hook registered by importing a test file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HookDefinition {
    pub id: String,
    pub kind: HookKind,
    pub suite_path: Vec<String>,
    pub timeout_ms: Option<u64>,
}

/// A suite registered by importing a test file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SuiteDefinition {
    pub path: Vec<String>,
    pub suite_type: SuiteType,
}

/// A successfully imported test file and everything it registered.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectedFile {
    pub file: PathBuf,
    pub project: Option<String>,
    pub tests: Vec<TestDefinition>,
    pub hooks: Vec<HookDefinition>,
    pub suites: Vec<SuiteDefinition>,
}

/// A hook attached to one plan, with the scope it belongs to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlannedHook {
    pub id: String,
    pub suite_path: Vec<String>,
}

/// Everything a worker needs to execute one test in isolation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecutionPlan {
    pub test_id: String,
    pub test_name: String,
    pub suite_path: Vec<String>,
    pub file_path: PathBuf,
    pub project: Option<String>,
    pub modifier: TestModifier,
    pub timeout_ms: u64,
    #[serde(default)]
    pub retry: u32,
    #[serde(default)]
    pub worker_index: u32,
    pub before_all: Vec<PlannedHook>,
    pub before_each: Vec<PlannedHook>,
    pub after_each: Vec<PlannedHook>,
    pub after_all: Vec<PlannedHook>,
}

impl ExecutionPlan {
    /// Skipped and fixme tests remain in the plan but do not execute.
    pub fn should_execute(&self) -> bool {
        self.modifier.executes()
    }
}

/// A rejected plan.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum PlanError {
    #[error("duplicate test id '{0}'")]
    DuplicateTestId(String),
    #[error("duplicate hook id '{0}'")]
    DuplicateHookId(String),
    #[error("test '{test_id}' has a zero timeout")]
    ZeroTimeout { test_id: String },
}

/// Builds execution plans from the definitions collected from one file.
#[derive(Debug, Clone)]
pub struct PlanBuilder {
    file_path: PathBuf,
    project: Option<String>,
    default_timeout_ms: u64,
    tests: Vec<TestDefinition>,
    hooks: Vec<HookDefinition>,
}

impl PlanBuilder {
    pub const DEFAULT_TIMEOUT_MS: u64 = 30_000;

    pub fn new(file_path: impl Into<PathBuf>) -> Self {
        Self {
            file_path: file_path.into(),
            project: None,
            default_timeout_ms: Self::DEFAULT_TIMEOUT_MS,
            tests: Vec::new(),
            hooks: Vec::new(),
        }
    }

    pub fn project(mut self, project: impl Into<String>) -> Self {
        self.project = Some(project.into());
        self
    }

    pub fn default_timeout_ms(mut self, timeout_ms: u64) -> Self {
        self.default_timeout_ms = timeout_ms;
        self
    }

    pub fn with_tests(mut self, tests: Vec<TestDefinition>) -> Self {
        self.tests = tests;
        self
    }

    pub fn with_hooks(mut self, hooks: Vec<HookDefinition>) -> Self {
        self.hooks = hooks;
        self
    }

    /// Build a plan for every registered test, including skipped and fixme.
    pub fn build(self) -> Result<Vec<ExecutionPlan>, PlanError> {
        self.validate_unique_ids()?;

        let mut plans = Vec::with_capacity(self.tests.len());
        for (index, test) in self.tests.iter().enumerate() {
            let mut timeout_ms = test.timeout_ms.unwrap_or(self.default_timeout_ms);
            if test.modifier == TestModifier::Slow {
                timeout_ms = timeout_ms.saturating_mul(3);
            }
            if timeout_ms == 0 {
                return Err(PlanError::ZeroTimeout {
                    test_id: test.id.clone(),
                });
            }

            let before_all =
                self.collect_ordered_hooks(HookKind::BeforeAll, &test.suite_path, true, |suite| {
                    is_first_test_for_suite(&self.tests, index, suite)
                });
            let before_each =
                self.collect_ordered_hooks(HookKind::BeforeEach, &test.suite_path, true, |_| true);
            let after_each =
                self.collect_ordered_hooks(HookKind::AfterEach, &test.suite_path, false, |_| true);
            let after_all =
                self.collect_ordered_hooks(HookKind::AfterAll, &test.suite_path, false, |suite| {
                    is_last_test_for_suite(&self.tests, index, suite)
                });

            plans.push(ExecutionPlan {
                test_id: test.id.clone(),
                test_name: test.name.clone(),
                suite_path: test.suite_path.clone(),
                file_path: self.file_path.clone(),
                project: self.project.clone(),
                modifier: test.modifier,
                timeout_ms,
                retry: 0,
                worker_index: 0,
                before_all,
                before_each,
                after_each,
                after_all,
            });
        }

        Ok(plans)
    }

    fn validate_unique_ids(&self) -> Result<(), PlanError> {
        let mut test_ids = HashSet::new();
        for test in &self.tests {
            if !test_ids.insert(test.id.as_str()) {
                return Err(PlanError::DuplicateTestId(test.id.clone()));
            }
        }

        let mut hook_ids = HashSet::new();
        for hook in &self.hooks {
            if !hook_ids.insert(hook.id.as_str()) {
                return Err(PlanError::DuplicateHookId(hook.id.clone()));
            }
        }

        Ok(())
    }

    fn collect_ordered_hooks(
        &self,
        kind: HookKind,
        suite_path: &[String],
        parent_first: bool,
        include: impl Fn(&[String]) -> bool,
    ) -> Vec<PlannedHook> {
        let mut planned = Vec::new();
        for ancestor in ancestor_paths(suite_path, parent_first) {
            if !include(ancestor) {
                continue;
            }
            for hook in &self.hooks {
                if hook.kind == kind && hook.suite_path == ancestor {
                    planned.push(PlannedHook {
                        id: hook.id.clone(),
                        suite_path: hook.suite_path.clone(),
                    });
                }
            }
        }
        planned
    }
}

fn ancestor_paths(path: &[String], parent_first: bool) -> Vec<&[String]> {
    let mut ancestors: Vec<&[String]> = (0..=path.len()).map(|depth| &path[..depth]).collect();
    if !parent_first {
        ancestors.reverse();
    }
    ancestors
}

fn is_first_test_for_suite(tests: &[TestDefinition], index: usize, suite: &[String]) -> bool {
    !tests[..index]
        .iter()
        .any(|test| test.suite_path.starts_with(suite))
}

fn is_last_test_for_suite(tests: &[TestDefinition], index: usize, suite: &[String]) -> bool {
    !tests[index + 1..]
        .iter()
        .any(|test| test.suite_path.starts_with(suite))
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;

    fn test(id: &str, modifier: TestModifier) -> TestDefinition {
        TestDefinition {
            id: id.to_string(),
            name: id.to_string(),
            suite_path: vec!["suite".to_string()],
            modifier,
            timeout_ms: None,
        }
    }

    #[test]
    fn duplicate_ids_are_rejected() {
        let error = PlanBuilder::new("/tmp/a.tsheet.ts")
            .with_tests(vec![
                test("same", TestModifier::Normal),
                test("same", TestModifier::Normal),
            ])
            .build()
            .expect_err("duplicate test ids must fail");
        assert_eq!(error, PlanError::DuplicateTestId("same".to_string()));
    }

    #[test]
    fn slow_triples_the_timeout() {
        let plans = PlanBuilder::new("/tmp/a.tsheet.ts")
            .default_timeout_ms(100)
            .with_tests(vec![test("slow", TestModifier::Slow)])
            .build()
            .expect("build plan");
        assert_eq!(plans[0].timeout_ms, 300);
    }

    #[test]
    fn zero_timeout_is_rejected() {
        let error = PlanBuilder::new("/tmp/a.tsheet.ts")
            .default_timeout_ms(0)
            .with_tests(vec![test("zero", TestModifier::Normal)])
            .build()
            .expect_err("zero timeout must fail");
        assert_eq!(
            error,
            PlanError::ZeroTimeout {
                test_id: "zero".to_string()
            }
        );
    }

    #[test]
    fn ancestor_paths_include_the_file_scope() {
        let path = vec!["parent".to_string(), "child".to_string()];
        let parents = ancestor_paths(&path, true);
        assert_eq!(
            parents,
            vec![&[][..], &["parent".to_string()][..], &path[..]]
        );
        let children = ancestor_paths(&path, false);
        assert_eq!(
            children,
            vec![&path[..], &["parent".to_string()][..], &[][..]]
        );
    }
}
