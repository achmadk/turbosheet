use std::path::{Path, PathBuf};

const PREBUILD_COMMAND: &str = "vp run build:js";

fn repo_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()
        .unwrap_or_else(|_| Path::new(env!("CARGO_MANIFEST_DIR")).join("../.."))
}

fn payload_path(root: &Path, name: &str) -> PathBuf {
    root.join("js/dist").join(name)
}

fn verify_payload(root: &Path, name: &str) -> PathBuf {
    let path = payload_path(root, name);
    let metadata = std::fs::metadata(&path).unwrap_or_else(|_| {
        panic!(
            "Missing generated injected-script payload: {}\n\
             Run `{}` before building the N-API crate. The build does not invoke a package manager or the network.",
            path.display(),
            PREBUILD_COMMAND
        )
    });

    if !metadata.is_file() || metadata.len() == 0 {
        panic!(
            "Generated injected-script payload is empty or not a file: {}\n\
             Run `{}` before building the N-API crate.",
            path.display(),
            PREBUILD_COMMAND
        );
    }

    path
}

fn source_is_newer(source: &Path, payload: &Path) -> bool {
    let source_modified = source.metadata().and_then(|m| m.modified());
    let payload_modified = payload.metadata().and_then(|m| m.modified());
    matches!((source_modified, payload_modified), (Ok(s), Ok(p)) if s > p)
}

fn main() {
    napi_build::setup();

    let root = repo_root();
    let sources = [
        ("injected-core.ts", "core.mjs"),
        ("injected-actions.ts", "actions.mjs"),
    ];

    for (source_name, payload_name) in sources {
        let source = root.join("js/src").join(source_name);
        let payload = verify_payload(&root, payload_name);

        if source_is_newer(&source, &payload) {
            panic!(
                "Generated injected-script payload is older than its source: {}\n\
                 Run `{}` to regenerate {}.",
                source.display(),
                PREBUILD_COMMAND,
                payload.display()
            );
        }

        println!("cargo:rerun-if-changed={}", source.display());
        println!("cargo:rerun-if-changed={}", payload.display());
    }
}
