//! Process-wide dialog policy.
//!
//! Dialogs are dismissed by default. A caller opts into accepting them once,
//! before navigating, with [`set_accept_dialogs`]. The policy is read on the
//! CDP dialog event, so no fixed sleep is involved.

use std::sync::atomic::{AtomicBool, Ordering};

static ACCEPT_DIALOGS: AtomicBool = AtomicBool::new(false);

pub fn accept_dialogs() -> bool {
    ACCEPT_DIALOGS.load(Ordering::Relaxed)
}

pub fn set_accept_dialogs(accept: bool) {
    ACCEPT_DIALOGS.store(accept, Ordering::Relaxed);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_to_dismiss_and_follows_configuration() {
        ACCEPT_DIALOGS.store(false, Ordering::Relaxed);
        assert!(!accept_dialogs());
        set_accept_dialogs(true);
        assert!(accept_dialogs());
        set_accept_dialogs(false);
        assert!(!accept_dialogs());
    }
}
