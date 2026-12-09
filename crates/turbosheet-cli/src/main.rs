use std::process::ExitCode;

fn print_help() {
    println!(
        "tsheet {}\n\nUsage: tsheet [command]\n\nCommands:\n  test    Run tests (not implemented in this build)\n\nOptions:\n  -h, --help       Print help\n  -V, --version    Print version",
        turbosheet_core::VERSION
    );
}

fn main() -> ExitCode {
    match std::env::args().nth(1).as_deref() {
        None | Some("-h") | Some("--help") => {
            print_help();
            ExitCode::SUCCESS
        }
        Some("-V") | Some("--version") => {
            println!("tsheet {}", turbosheet_core::VERSION);
            ExitCode::SUCCESS
        }
        Some(command) => {
            eprintln!("tsheet: unknown command '{command}'");
            print_help();
            ExitCode::from(2)
        }
    }
}
