//! NOT SWITCHED ON: nothing in Nonlinear starts this gate yet, only `tests/gate.rs` does. No page, command or agent reaches it.
//!
//! The way out for the browser that agents will use. Each storage of it has a gate of its own on this
//! Mac. WebKit sends everything there that a page loads by a name, and shows the gate's word each
//! time. The gate looks the name up, looks at the address, and connects to just that address.
//!
//! What a page loads by a number, such as `http://127.0.0.1`, goes past every gate. A list inside
//! WebKit has to hold that (Task 4 of `docs/superpowers/plans/2026-12-29-watching-agents.md`). Who
//! could do what is in `docs/notes/watching-threats.md`.

mod address;
mod gate;
mod socks;

pub(crate) use address::is_public;
pub use address::{CLOUDS, Host, Network};
pub use gate::{
    Allows, Gate, GateAt, Gates, Held, Lists, NoLists, Ours, Outside, StoreId, TheMac, Through,
    Times, WhyNot,
};
pub use socks::USER;
