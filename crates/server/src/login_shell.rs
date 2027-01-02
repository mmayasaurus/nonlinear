//! Asks the owner's login shell for one thing: whether the word `non` leads to this app's own
//! command in Terminal. It starts no AI program, and nothing of what the shell prints goes on.

use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::AtomicBool;
use std::time::Duration;

use nix::unistd::{Uid, User};
use nonlinear_wire::take_out_paid;

use crate::programs::{Places, ask, is_same};

impl Places {
    /// The shell of the account, if these are the real places of its owner and we know how to
    /// start it. A home folder for tests has none.
    pub(crate) fn login_shell(&self) -> Option<PathBuf> {
        if !self.tokens {
            return None;
        }
        let user = User::from_uid(Uid::current()).ok().flatten()?;
        (is_same(&user.dir, &self.home)
            && matches!(
                user.shell.to_str(),
                Some("/bin/zsh" | "/bin/bash" | "/bin/sh")
            ))
        .then_some(user.shell)
    }

    /// Finder's PATH isn't Terminal's. Ask the login shell only whether the name
    /// leads to this app's command. Never run non or pass on the shell's output.
    pub(crate) fn non_by_name(&self, stop: &AtomicBool) -> bool {
        let Some(non) = &self.non else { return false };
        let Some(shell) = self.login_shell() else {
            return false;
        };
        let mut command = Command::new(shell);
        command
            .current_dir(&self.home)
            .args([
                "-lic",
                r#"test "$(command -v non)" -ef "$1" && exit 42"#,
                "non",
            ])
            .arg(non);
        take_out_paid(&mut command, &[]);
        ask(command, Duration::from_secs(2), stop).is_ok_and(|said| said.code == Some(42))
    }
}
