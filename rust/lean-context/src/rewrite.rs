//! The rewrite of one request body: compact the turn that just ended, then swap in every finished turn.
//! Any failure leaves the body as received; rows already made stay, because a short form is made once.

use crate::compact;
use crate::fail::Fail;
use crate::scan;
use crate::splice;
use crate::stores::{ChatId, Stores};
use crate::swap;

#[derive(Debug, Clone, Copy)]
pub struct Options {
    pub drop_thinking: bool,
}

/// What a request did, as the log line reports it.
#[derive(Debug, Clone, Copy, Default)]
pub struct Counts {
    /// Calls whose short forms were written into this body.
    pub swapped: usize,
    /// Rows made by this request.
    pub compacted: usize,
    pub notices: usize,
    pub pointers: usize,
    pub think_dropped: usize,
    pub think_freed: u64,
}

pub struct Outcome {
    /// The spliced body; `None` when the bytes as received go out.
    pub body: Option<Vec<u8>>,
    pub counts: Counts,
    pub fail: Option<Fail>,
}

pub fn rewrite(body: &[u8], stores: &Stores, chat: &ChatId, options: Options) -> Outcome {
    let mut counts = Counts::default();
    match run(body, stores, chat, options, &mut counts) {
        Ok(body) => Outcome { body, counts, fail: None },
        Err(fail) => Outcome {
            body: None,
            counts: Counts { compacted: counts.compacted, ..Counts::default() },
            fail: Some(fail),
        },
    }
}

fn run(body: &[u8], stores: &Stores, chat: &ChatId, options: Options, counts: &mut Counts) -> Result<Option<Vec<u8>>, Fail> {
    let scan = scan::scan(body)?;
    let turns = scan.finished_turns();
    let Some(most_recent) = turns.last() else { return Ok(None) };
    let Some(store) = stores.open(chat)? else { return Ok(None) };
    compact::compact_turn(&scan, most_recent.clone(), &store, counts)?;
    let mut splices = Vec::new();
    for turn in &turns {
        swap::swap_turn(&scan, turn.clone(), &store, options, &mut splices, counts)?;
    }
    if splices.is_empty() {
        return Ok(None);
    }
    splice::apply(body, splices).map(Some)
}