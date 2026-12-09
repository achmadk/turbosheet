//! Pure-Rust core for TurboSheet.
//!
//! This crate contains the runner protocol, planning, configuration, and
//! result types. It must not depend on N-API or a Node runtime; the N-API
//! binding lives in `turbosheet-napi` and consumes this crate.

/// The workspace version reported by the CLI and native binding.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

#[cfg(test)]
mod tests {
    #[test]
    fn reports_the_package_version() {
        assert_eq!(super::VERSION, env!("CARGO_PKG_VERSION"));
        assert!(!super::VERSION.is_empty());
    }
}
