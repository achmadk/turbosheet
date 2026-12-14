use std::env;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use turbosheet_core::{
    discover, exit_code, install_shutdown_handlers, ExecutionPlan, LoadedDefinitions, ReporterKind,
    RunSummary, Scheduler, SchedulerConfig, TestResult, TimeoutConfig, Worker, WorkerCommand,
    WorkerSupervisor,
};

const WORKER_ENTRY_ENV: &str = "TURBOSHEET_WORKER_ENTRY";

fn print_help() {
    println!(
        "tsheet {}\n\nUsage: tsheet <command>\n\nCommands:\n  test    Run tests\n\nOptions:\n  -h, --help       Print help\n  -V, --version    Print version",
        turbosheet_core::VERSION
    );
}

fn print_test_help() {
    println!(
        "Usage: tsheet test [paths or globs...] [options]\n\nOptions:\n  --reporter <name>   list, line, dot, json, junit, html, github (default: list)\n  --workers <n>       Worker processes (default: 1)\n  --retries <n>       Retry failed tests n times (default: 0)\n  --timeout <ms>      Per-test timeout (default: 30000)\n  -h, --help          Print this help"
    );
}

fn main() -> ExitCode {
    match env::args().nth(1).as_deref() {
        None | Some("-h") | Some("--help") => {
            print_help();
            ExitCode::SUCCESS
        }
        Some("-V") | Some("--version") => {
            println!("tsheet {}", turbosheet_core::VERSION);
            ExitCode::SUCCESS
        }
        Some("test") => {
            let args: Vec<String> = env::args().skip(2).collect();
            if args.iter().any(|arg| arg == "-h" || arg == "--help") {
                print_test_help();
                return ExitCode::SUCCESS;
            }
            match parse_test_args(&args) {
                Ok(options) => run_tests(&options),
                Err(message) => {
                    eprintln!("tsheet test: {message}");
                    ExitCode::from(2)
                }
            }
        }
        Some(command) => {
            eprintln!("tsheet: unknown command '{command}'");
            print_help();
            ExitCode::from(2)
        }
    }
}

struct TestOptions {
    patterns: Vec<String>,
    reporter: ReporterKind,
    workers: usize,
    retries: u32,
    timeout_ms: u64,
    project: Option<String>,
}

fn parse_test_args(args: &[String]) -> Result<TestOptions, String> {
    let mut options = TestOptions {
        patterns: Vec::new(),
        reporter: ReporterKind::List,
        workers: 1,
        retries: 0,
        timeout_ms: 30_000,
        project: None,
    };

    let mut index = 0;
    while index < args.len() {
        let arg = args[index].as_str();
        match arg {
            "--reporter" => {
                let value = next_value(args, &mut index, arg)?;
                options.reporter = value
                    .parse::<ReporterKind>()
                    .map_err(|error| error.to_string())?;
            }
            "--workers" => {
                options.workers = parse_number(args, &mut index, arg)?;
            }
            "--retries" => {
                options.retries = parse_number(args, &mut index, arg)?;
            }
            "--timeout" => {
                options.timeout_ms = parse_number(args, &mut index, arg)?;
            }
            "--project" => {
                options.project = Some(next_value(args, &mut index, arg)?.to_string());
            }
            other if other.starts_with('-') => {
                return Err(format!("unknown option '{other}'"));
            }
            other => options.patterns.push(other.to_string()),
        }
        index += 1;
    }

    if options.timeout_ms == 0 {
        return Err("--timeout must be greater than zero".to_string());
    }

    Ok(options)
}

fn next_value<'a>(args: &'a [String], index: &mut usize, flag: &str) -> Result<&'a str, String> {
    *index += 1;
    args.get(*index)
        .map(String::as_str)
        .ok_or_else(|| format!("{flag} requires a value"))
}

fn parse_number<T: std::str::FromStr>(
    args: &[String],
    index: &mut usize,
    flag: &str,
) -> Result<T, String> {
    let value = next_value(args, index, flag)?;
    value
        .parse()
        .map_err(|_| format!("{flag} expects a number, got '{value}'"))
}

fn run_tests(options: &TestOptions) -> ExitCode {
    if let Err(error) = install_shutdown_handlers() {
        eprintln!("tsheet test: {error}");
        return ExitCode::from(1);
    }

    let cwd = match env::current_dir() {
        Ok(cwd) => cwd,
        Err(error) => {
            eprintln!("tsheet test: cannot read the working directory: {error}");
            return ExitCode::from(1);
        }
    };

    let files = match discover(&options.patterns, &cwd) {
        Ok(files) => files,
        Err(error) => {
            eprintln!("tsheet test: {error}");
            return ExitCode::from(1);
        }
    };

    let entry = match resolve_worker_entry(&cwd) {
        Some(entry) => entry,
        None => {
            eprintln!(
                "tsheet test: cannot find the worker entry packages/test/src/main.ts; \
                 run from the repository or set {WORKER_ENTRY_ENV}"
            );
            return ExitCode::from(1);
        }
    };

    let response_timeout_ms = options.timeout_ms.saturating_add(5_000);
    let timeouts = match TimeoutConfig::new(options.timeout_ms, 10_000, response_timeout_ms) {
        Ok(timeouts) => timeouts,
        Err(error) => {
            eprintln!("tsheet test: {error}");
            return ExitCode::from(1);
        }
    };

    let config = SchedulerConfig::new(options.workers, options.retries, timeouts, 5_000)
        .with_project(options.project.clone());
    let factory = move || -> Result<Box<dyn Worker>, String> {
        let command = WorkerCommand::node(entry.clone());
        WorkerSupervisor::spawn(command, timeouts)
            .map(|worker| Box::new(SupervisedWorker(worker)) as Box<dyn Worker>)
            .map_err(|error| error.to_string())
    };

    let report = Scheduler::new(config, &factory).run(&files);

    let mut reporter = options.reporter.create();
    for result in &report.results {
        reporter.on_test_result(result);
    }
    let summary = RunSummary::from_results(&report.results);
    reporter.on_complete(&summary);
    let output = reporter.render();
    print!("{output}");
    if !output.ends_with('\n') {
        println!();
    }

    ExitCode::from(exit_code(&report.results) as u8)
}

fn resolve_worker_entry(cwd: &Path) -> Option<PathBuf> {
    if let Some(path) = env::var_os(WORKER_ENTRY_ENV) {
        let path = PathBuf::from(path);
        if path.is_file() {
            return Some(path);
        }
    }

    let mut starts = vec![cwd.to_path_buf()];
    if let Ok(exe) = env::current_exe() {
        starts.extend(exe.ancestors().map(Path::to_path_buf));
    }

    for start in starts {
        for ancestor in start.ancestors() {
            let candidate = ancestor.join("packages/test/src/main.ts");
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }

    None
}

struct SupervisedWorker(WorkerSupervisor);

impl Worker for SupervisedWorker {
    fn load(&mut self, file: &str) -> Result<LoadedDefinitions, String> {
        self.0.load(file).map_err(|error| error.to_string())
    }

    fn run(&mut self, plans: &[ExecutionPlan]) -> Vec<TestResult> {
        self.0.run(plans)
    }

    fn shutdown(&mut self, grace_ms: u64) -> Result<(), String> {
        self.0.shutdown(grace_ms).map_err(|error| error.to_string())
    }

    fn is_alive(&self) -> bool {
        self.0.is_alive()
    }
}
