//! Exact least-recently-used order over a contiguous range of pool slots, as a linked list.

use crate::pool::NIL;

pub struct Lru {
    first: u32,
    /// Toward the most recently used end.
    newer: Vec<u32>,
    /// Toward the least recently used end.
    older: Vec<u32>,
    head: u32,
    tail: u32,
}

impl Lru {
    /// Covers slots [first, end). Untouched slots are the oldest, the lowest slot oldest of all.
    pub fn new(first: u32, end: u32) -> Lru {
        let count = end.saturating_sub(first) as usize;
        let mut lru = Lru { first, newer: vec![NIL; count], older: vec![NIL; count], head: NIL, tail: NIL };
        lru.reset();
        lru
    }

    pub fn reset(&mut self) {
        let count = self.newer.len() as u32;
        for i in 0..count {
            self.older[i as usize] = if i == 0 { NIL } else { i - 1 };
            self.newer[i as usize] = if i + 1 == count { NIL } else { i + 1 };
        }
        self.tail = if count == 0 { NIL } else { 0 };
        self.head = if count == 0 { NIL } else { count - 1 };
    }

    /// Makes `slot` the most recently used.
    pub fn touch(&mut self, slot: u32) {
        let i = self.index(slot);
        if self.head == i {
            return;
        }
        self.unlink(i);
        self.older[i as usize] = self.head;
        self.newer[i as usize] = NIL;
        if self.head != NIL {
            self.newer[self.head as usize] = i;
        } else {
            self.tail = i;
        }
        self.head = i;
    }

    /// Makes `slot` the least recently used: the next victim.
    pub fn demote(&mut self, slot: u32) {
        let i = self.index(slot);
        if self.tail == i {
            return;
        }
        self.unlink(i);
        self.newer[i as usize] = self.tail;
        self.older[i as usize] = NIL;
        if self.tail != NIL {
            self.older[self.tail as usize] = i;
        } else {
            self.head = i;
        }
        self.tail = i;
    }

    /// The least recently used slot that `skip` does not refuse.
    pub fn victim(&self, mut skip: impl FnMut(u32) -> bool) -> Option<u32> {
        let mut i = self.tail;
        while i != NIL {
            let slot = self.first + i;
            if !skip(slot) {
                return Some(slot);
            }
            i = self.newer[i as usize];
        }
        None
    }

    #[cfg(test)]
    fn oldest_first(&self) -> Vec<u32> {
        let mut order = Vec::new();
        let mut i = self.tail;
        while i != NIL {
            order.push(self.first + i);
            i = self.newer[i as usize];
        }
        order
    }

    fn index(&self, slot: u32) -> u32 {
        debug_assert!(slot >= self.first && ((slot - self.first) as usize) < self.newer.len());
        slot - self.first
    }

    fn unlink(&mut self, i: u32) {
        let newer = self.newer[i as usize];
        let older = self.older[i as usize];
        if newer != NIL {
            self.older[newer as usize] = older;
        } else {
            self.head = older;
        }
        if older != NIL {
            self.newer[older as usize] = newer;
        } else {
            self.tail = newer;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn untouched_slots_go_first_lowest_first() {
        let lru = Lru::new(4, 8);
        assert_eq!(lru.oldest_first(), vec![4, 5, 6, 7]);
        assert_eq!(lru.victim(|_| false), Some(4));
    }

    #[test]
    fn touch_moves_to_the_newest_end() {
        let mut lru = Lru::new(2, 6);
        lru.touch(2);
        lru.touch(3);
        assert_eq!(lru.oldest_first(), vec![4, 5, 2, 3]);
        lru.touch(2);
        assert_eq!(lru.oldest_first(), vec![4, 5, 3, 2]);
    }

    #[test]
    fn victim_skips_refused_slots_and_may_find_none() {
        let mut lru = Lru::new(0, 3);
        lru.touch(0);
        assert_eq!(lru.victim(|s| s == 1), Some(2));
        assert_eq!(lru.victim(|s| s != 0), Some(0));
        assert_eq!(lru.victim(|_| true), None);
    }

    #[test]
    fn demote_makes_the_next_victim() {
        let mut lru = Lru::new(0, 3);
        lru.touch(0);
        lru.touch(1);
        lru.touch(2);
        lru.demote(2);
        assert_eq!(lru.oldest_first(), vec![2, 0, 1]);
    }
}
