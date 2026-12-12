//! Test file discovery from explicit paths, directories, and glob patterns.
//!
//! Discovery is deterministic (sorted by path), de-duplicates files matched by
//! more than one pattern, and never silently succeeds with an empty set. An
//! explicit file is accepted regardless of its name; directories and default
//! discovery use the TurboSheet test suffixes.

use glob::{glob_with, MatchOptions, Pattern};
use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;
use turbosheet_protocol::plan::DiscoveredFile;

/// Patterns used when the CLI is given no path or glob.
pub const DEFAULT_PATTERNS: [&str; 2] = ["**/*.tsheet.ts", "**/*.tsheet.spec.ts"];

/// Directory names that never contain user test files during a scan.
const IGNORED_DIRECTORIES: [&str; 6] =
    [".git", ".cache", "dist", "node_modules", "target", "vendor"];

/// A discovery request that matched nothing or could not be parsed.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum DiscoveryError {
    #[error("no test files matched: {patterns}")]
    NoMatches { patterns: String },
    #[error("invalid glob pattern '{pattern}': {message}")]
    InvalidPattern { pattern: String, message: String },
    #[error("cannot read directory '{path}': {message}")]
    ReadDirectory { path: String, message: String },
}

/// Find every test file matched by `patterns`, relative to `cwd`.
///
/// With no patterns, the default TurboSheet suffixes are used. An explicit
/// path to a file is always accepted; an explicit directory is scanned
/// recursively for test-suffixed files. Glob results are filtered like a
/// directory scan so generated trees are not traversed twice.
pub fn discover(patterns: &[String], cwd: &Path) -> Result<Vec<DiscoveredFile>, DiscoveryError> {
    let requested: Vec<String> = if patterns.is_empty() {
        DEFAULT_PATTERNS
            .iter()
            .map(|pattern| pattern.to_string())
            .collect()
    } else {
        patterns.to_vec()
    };

    let mut files = BTreeSet::new();
    for pattern in &requested {
        if has_glob_syntax(pattern) {
            collect_glob(pattern, cwd, &mut files)?;
        } else {
            let path = resolve(cwd, pattern);
            if path.is_file() {
                files.insert(normalize(&path));
            } else if path.is_dir() {
                collect_directory(&path, &mut files)?;
            }
        }
    }

    if files.is_empty() {
        return Err(DiscoveryError::NoMatches {
            patterns: requested.join(", "),
        });
    }

    Ok(files.into_iter().map(DiscoveredFile::new).collect())
}

/// Whether a path has one of the test suffixes used by directory scans.
pub fn is_test_file(path: &Path) -> bool {
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy())
        .unwrap_or_default();
    name.ends_with(".tsheet.ts") || name.ends_with(".tsheet.spec.ts")
}

fn has_glob_syntax(pattern: &str) -> bool {
    pattern.contains(['*', '?', '[', ']'])
}

fn collect_glob(
    pattern: &str,
    cwd: &Path,
    files: &mut BTreeSet<PathBuf>,
) -> Result<(), DiscoveryError> {
    let absolute = absolute_pattern(pattern, cwd);
    let options = MatchOptions {
        case_sensitive: true,
        require_literal_separator: false,
        require_literal_leading_dot: true,
    };

    let entries =
        glob_with(&absolute, options).map_err(|error| DiscoveryError::InvalidPattern {
            pattern: pattern.to_string(),
            message: error.to_string(),
        })?;

    for entry in entries {
        let path = entry.map_err(|error| DiscoveryError::InvalidPattern {
            pattern: pattern.to_string(),
            message: error.to_string(),
        })?;
        if !path.is_file() || has_ignored_component(&path) {
            continue;
        }
        files.insert(normalize(&path));
    }

    Ok(())
}

fn collect_directory(
    directory: &Path,
    files: &mut BTreeSet<PathBuf>,
) -> Result<(), DiscoveryError> {
    let mut entries: Vec<_> = fs::read_dir(directory)
        .map_err(|error| DiscoveryError::ReadDirectory {
            path: directory.display().to_string(),
            message: error.to_string(),
        })?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| DiscoveryError::ReadDirectory {
            path: directory.display().to_string(),
            message: error.to_string(),
        })?;
    entries.sort_by_key(|entry| entry.path());

    for entry in entries {
        let path = entry.path();
        let file_type = entry
            .file_type()
            .map_err(|error| DiscoveryError::ReadDirectory {
                path: path.display().to_string(),
                message: error.to_string(),
            })?;

        if file_type.is_dir() {
            if is_ignored_directory(&path) {
                continue;
            }
            collect_directory(&path, files)?;
        } else if (file_type.is_file() || file_type.is_symlink())
            && path.is_file()
            && is_test_file(&path)
        {
            files.insert(normalize(&path));
        }
    }

    Ok(())
}

fn absolute_pattern(pattern: &str, cwd: &Path) -> String {
    let normalized = normalize_pattern_path(pattern);
    if Path::new(pattern).is_absolute() {
        normalized
    } else {
        let escaped = Pattern::escape(&strip_verbatim_prefix(&cwd.to_string_lossy()));
        let escaped = escaped.replace('\\', "/");
        format!("{}/{}", escaped.trim_end_matches('/'), normalized)
    }
}

fn normalize_pattern_path(path: &str) -> String {
    strip_verbatim_prefix(path).replace('\\', "/")
}

#[cfg(windows)]
fn strip_verbatim_prefix(path: &str) -> String {
    if let Some(rest) = path.strip_prefix("\\\\?\\UNC\\") {
        format!("\\\\{rest}")
    } else if let Some(rest) = path.strip_prefix("\\\\?\\") {
        rest.to_string()
    } else {
        path.to_string()
    }
}

#[cfg(not(windows))]
fn strip_verbatim_prefix(path: &str) -> String {
    path.to_string()
}

fn resolve(cwd: &Path, path: &str) -> PathBuf {
    let path = Path::new(path);
    if path.is_absolute() {
        path.to_path_buf()
    } else {
        cwd.join(path)
    }
}

fn normalize(path: &Path) -> PathBuf {
    path.canonicalize().unwrap_or_else(|_| path.to_path_buf())
}

fn has_ignored_component(path: &Path) -> bool {
    path.components().any(|component| {
        let text = component.as_os_str().to_string_lossy();
        IGNORED_DIRECTORIES.contains(&text.as_ref())
    })
}

fn is_ignored_directory(path: &Path) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .map(|name| IGNORED_DIRECTORIES.contains(&name))
        .unwrap_or(false)
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;
    use std::fs::{create_dir_all, write};

    fn fixture_tree() -> tempfile::TempDir {
        let root = tempfile::tempdir().expect("temp dir");
        write(
            root.path().join("top.tsheet.ts"),
            "export const top = true;\n",
        )
        .expect("write top");
        create_dir_all(root.path().join("nested/deep")).expect("nested dirs");
        write(
            root.path().join("nested/deep/inner.tsheet.ts"),
            "export const inner = true;\n",
        )
        .expect("write inner");
        write(
            root.path().join("nested/helper.ts"),
            "export const helper = true;\n",
        )
        .expect("write helper");
        create_dir_all(root.path().join("node_modules/pkg")).expect("ignored dirs");
        write(
            root.path().join("node_modules/pkg/ignored.tsheet.ts"),
            "export const ignored = true;\n",
        )
        .expect("write ignored");
        root
    }

    #[test]
    fn a_glob_finds_a_nested_fixture() {
        let root = fixture_tree();
        let root_path = root.path().canonicalize().expect("canonical fixture root");
        let files =
            discover(&["**/*.tsheet.ts".to_string()], &root_path).expect("discover nested files");

        let names: Vec<String> = files
            .iter()
            .map(|file| {
                file.path
                    .strip_prefix(&root_path)
                    .expect("path under root")
                    .to_string_lossy()
                    .replace('\\', "/")
            })
            .collect();
        assert_eq!(names, vec!["nested/deep/inner.tsheet.ts", "top.tsheet.ts"]);
    }

    #[test]
    fn an_explicit_path_is_returned_even_without_a_test_suffix() {
        let root = fixture_tree();
        let files = discover(&["nested/helper.ts".to_string()], root.path())
            .expect("discover explicit path");

        assert_eq!(files.len(), 1);
        assert_eq!(
            files[0].path,
            root.path().join("nested/helper.ts").canonicalize().unwrap()
        );
    }

    #[test]
    fn a_directory_scan_skips_generated_trees() {
        let root = fixture_tree();
        let files = discover(&[".".to_string()], root.path()).expect("scan directory");

        let names: Vec<String> = files
            .iter()
            .map(|file| file.path.file_name().unwrap().to_string_lossy().to_string())
            .collect();
        assert_eq!(names, vec!["inner.tsheet.ts", "top.tsheet.ts"]);
    }

    #[test]
    fn overlapping_patterns_are_deduplicated() {
        let root = fixture_tree();
        let files = discover(
            &[
                "**/*.tsheet.ts".to_string(),
                "nested/deep/inner.tsheet.ts".to_string(),
            ],
            root.path(),
        )
        .expect("discover deduplicated");

        assert_eq!(files.len(), 2);
    }

    #[test]
    fn no_matches_is_an_error_naming_every_pattern() {
        let root = fixture_tree();
        let error = discover(&["missing/**/*.tsheet.ts".to_string()], root.path())
            .expect_err("no matches must fail");

        assert_eq!(
            error,
            DiscoveryError::NoMatches {
                patterns: "missing/**/*.tsheet.ts".to_string()
            }
        );
        assert!(error.to_string().contains("missing/**/*.tsheet.ts"));
    }

    #[test]
    fn default_patterns_find_both_supported_suffixes() {
        let root = tempfile::tempdir().expect("temp dir");
        write(root.path().join("a.tsheet.ts"), "export {};\n").expect("write a");
        write(root.path().join("b.tsheet.spec.ts"), "export {};\n").expect("write b");
        write(root.path().join("c.spec.ts"), "export {};\n").expect("write c");

        let files = discover(&[], root.path()).expect("default discovery");
        assert_eq!(files.len(), 2);
    }

    #[test]
    fn an_invalid_glob_is_reported() {
        let root = fixture_tree();
        let error = discover(&["[".to_string()], root.path()).expect_err("invalid glob must fail");
        assert!(matches!(error, DiscoveryError::InvalidPattern { .. }));
    }
}
