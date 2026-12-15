//! kv_tier: the SSD context store of the tiered llama.cpp build.
//!
//! The attention K/V of a very long context lives in a file on an NVMe drive; a small pool of
//! RAM slots holds what the step needs. `Store` is the whole behaviour; `ffi` is its C face
//! (include/kv_tier.h), and `kvt-replay` drives it from a recorded run.

pub mod config;
pub mod error;
pub mod ffi;

mod commit;
mod file;
mod hint;
mod io;
mod lru;
mod map;
mod pool;
mod ring;
mod stats;
mod store;
mod traffic;
mod truncate;

pub use config::{Config, LookaheadMode, MIB};
pub use error::{KvtError, KvtResult};
pub use stats::LayerStats;
pub use store::Store;
