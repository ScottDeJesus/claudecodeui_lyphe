//! The store against a real backing file in a folder on /home (a tmpfs would be refused).

use std::path::{Path, PathBuf};

use kv_tier::{Config, LookaheadMode, Store};

const ROW: usize = 1024;

fn scratch_dir(label: &str) -> PathBuf {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("target").join("test-scratch").join(format!("{label}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("create scratch dir");
    dir
}

fn config(dir: &Path, n_ring: u32, cut: u32, hint: u32, cache_extra: u32) -> Config {
    Config {
        dir: dir.to_path_buf(),
        name: "t".into(),
        n_layers: 2,
        row_bytes_k: ROW as u32,
        row_bytes_v: ROW as u32,
        cells_per_block: 4,
        n_cells: 4096,
        n_ring,
        n_slots: n_ring + cut + hint + cache_extra,
        cut_blocks_max: cut,
        hint_blocks_max: hint,
        queue_depth: 16,
        lookahead: LookaheadMode::Off,
    }
}

fn expected_byte(layer: u32, cell: i32, is_v: bool, i: usize) -> u8 {
    (layer as i32 * 131 + cell * 7 + i as i32 + if is_v { 90 } else { 0 }) as u8
}

/// Writes the cell's pattern into its row of both K and V in one layer.
fn write_row(store: &Store, layer: u32, row: i32, cell: i32) {
    for (is_v, base) in [(false, store.pool_k(layer).unwrap()), (true, store.pool_v(layer).unwrap())] {
        for i in 0..ROW {
            // SAFETY: row comes from the store, so it lies inside the layer's K/V area.
            unsafe { *base.add(row as usize * ROW + i) = expected_byte(layer, cell, is_v, i) };
        }
    }
}

fn row_matches(store: &Store, layer: u32, row: i32, cell: i32) -> bool {
    [(false, store.pool_k(layer).unwrap()), (true, store.pool_v(layer).unwrap())].iter().all(|&(is_v, base)| {
        // SAFETY: as write_row.
        (0..ROW).all(|i| unsafe { *base.add(row as usize * ROW + i) } == expected_byte(layer, cell, is_v, i))
    })
}

/// Begins `cells`, fills every layer's rows with the pattern and commits.
fn write_cells(store: &mut Store, cells: &[i32]) -> Vec<i32> {
    let mut rows = vec![0; cells.len()];
    store.begin(cells, &mut rows).expect("begin");
    for layer in 0..store.config().n_layers {
        for (&row, &cell) in rows.iter().zip(cells) {
            write_row(store, layer, row, cell);
        }
    }
    store.commit(0).expect("commit");
    rows
}

fn cells_of_blocks(blocks: std::ops::Range<i32>) -> Vec<i32> {
    blocks.flat_map(|b| (0..4).map(move |k| b * 4 + k)).collect()
}

fn write_blocks(store: &mut Store, blocks: std::ops::Range<i32>) {
    for block in blocks {
        write_cells(store, &cells_of_blocks(block..block + 1));
    }
}

fn map_and_check(store: &mut Store, layer: u32, blocks: std::ops::Range<i32>) {
    let cells = cells_of_blocks(blocks);
    let mut rows = vec![0; cells.len()];
    store.map(layer, &cells, &mut rows).expect("map");
    for (&row, &cell) in rows.iter().zip(&cells) {
        assert!(row_matches(store, layer, row, cell), "layer {layer} cell {cell} row {row} holds the wrong data");
    }
}

#[test]
fn pool_under_the_floor_is_refused_naming_mib() {
    let dir = scratch_dir("floor");
    let mut cfg = config(&dir, 260, 4104, 512, 0);
    cfg.n_layers = 10;
    cfg.n_slots = 4875;
    let err = Store::open(cfg.clone()).err().expect("under the floor");
    assert_eq!(err.errno, libc_einval());
    assert!(err.message.contains("381 MiB"), "{}", err.message);
    cfg.n_slots = 4876;
    Store::open(cfg).expect("exactly the floor opens");
    std::fs::remove_dir(&dir).ok();
}

fn libc_einval() -> i32 {
    22
}

#[test]
fn a_tmpfs_folder_is_refused() {
    let shm = Path::new("/dev/shm");
    if !shm.is_dir() {
        return;
    }
    let err = Store::open(config(shm, 4, 2, 0, 0)).err().expect("tmpfs refused");
    assert!(err.message.contains("tmpfs"), "{}", err.message);
}

#[test]
fn ring_wraps_and_blocks_round_trip_through_cache_and_file() {
    let dir = scratch_dir("wrap");
    let mut store = Store::open(config(&dir, 4, 2, 0, 0)).unwrap();
    let mut slots = Vec::new();
    for block in 0..10 {
        let rows = write_cells(&mut store, &cells_of_blocks(block..block + 1));
        slots.push(rows[0] / 4);
    }
    assert_eq!(slots[..6], [0, 1, 2, 3, 0, 1], "a ring slot coming round is reused in order");
    for layer in 0..2 {
        for block in 0..10 {
            map_and_check(&mut store, layer, block..block + 1);
        }
    }
    let reads = store.layer_stats(0).unwrap().reads;
    assert!(reads >= 2, "blocks older than the cache came back from the file (reads {reads})");
    drop(store);
    std::fs::remove_dir(&dir).ok();
}

#[test]
fn lru_never_takes_a_victim_named_in_the_call() {
    let dir = scratch_dir("lru");
    let mut store = Store::open(config(&dir, 4, 6, 0, 4)).unwrap();
    write_blocks(&mut store, 0..20);
    store.clear().unwrap();
    map_and_check(&mut store, 0, 0..5);
    map_and_check(&mut store, 0, 5..10);
    // The cache holds blocks 0..9 with block 0 the oldest; name it with five new blocks.
    let named: Vec<i32> = cells_of_blocks(0..1).into_iter().chain(cells_of_blocks(10..15)).collect();
    let mut rows = vec![0; named.len()];
    store.map(0, &named, &mut rows).unwrap();
    let before = store.layer_stats(0).unwrap();
    map_and_check(&mut store, 0, 0..1);
    let after_zero = store.layer_stats(0).unwrap();
    assert_eq!(after_zero.hits, before.hits + 1, "block 0 survived because the call named it");
    map_and_check(&mut store, 0, 1..2);
    assert_eq!(store.layer_stats(0).unwrap().misses, after_zero.misses + 1, "block 1 was the oldest unnamed and was evicted");
    drop(store);
    std::fs::remove_dir(&dir).ok();
}

#[test]
fn a_hinted_block_is_awaited_not_read_again() {
    let dir = scratch_dir("hint");
    let mut store = Store::open(config(&dir, 4, 2, 2, 2)).unwrap();
    write_blocks(&mut store, 0..12);
    store.clear().unwrap();
    store.hint(1, &cells_of_blocks(0..2)).unwrap();
    map_and_check(&mut store, 1, 0..2);
    let stats = store.layer_stats(1).unwrap();
    assert_eq!((stats.reads, stats.hint_hits, stats.misses), (2, 2, 0));
    drop(store);
    std::fs::remove_dir(&dir).ok();
}

#[test]
fn truncate_makes_a_partial_block_the_rings_tail() {
    let dir = scratch_dir("truncate");
    let mut store = Store::open(config(&dir, 4, 2, 0, 0)).unwrap();
    let rows = write_cells(&mut store, &(0..10).collect::<Vec<i32>>());
    let writes_after_commit = store.layer_stats(0).unwrap().writes;
    assert_eq!(writes_after_commit, 2, "only the two complete blocks were written behind; the tail stayed");
    // Cell 9 goes away and comes back at the same row; cell 8 keeps its data.
    store.truncate(9).unwrap();
    let mut again = [0];
    store.begin(&[9], &mut again).unwrap();
    assert_eq!(again[0], rows[9]);
    assert!(row_matches(&store, 0, rows[8], 8));
    // Cut into block 1: block 2 leaves the ring, cells 6 and 7 are rewritten in block 1's slot.
    store.truncate(6).unwrap();
    let mut tail = [0, 0];
    store.begin(&[6, 7], &mut tail).unwrap();
    assert_eq!(tail, [rows[6], rows[7]]);
    store.commit(0).unwrap();
    // Push block 1 out of the ring, then cut into it again: it must come back from the cache or file.
    write_blocks(&mut store, 2..10);
    store.truncate(5).unwrap();
    let mut back = [0];
    store.begin(&[5], &mut back).unwrap();
    for layer in 0..2 {
        assert!(row_matches(&store, layer, back[0] - 1, 4), "layer {layer}: cell 4 survived the round trip");
    }
    drop(store);
    std::fs::remove_dir(&dir).ok();
}

#[test]
fn chunk_groups_follow_the_read_cache() {
    let dir = scratch_dir("chunks");
    let store = Store::open(config(&dir, 4, 3, 1, 5)).unwrap();
    // Cache of 3 + 5 = 8 slots beside 1 hint: 8 / 3 = 2 groups.
    assert_eq!(store.chunk_groups(8), 2);
    assert_eq!(store.chunk_groups(1), 1);
    drop(store);
    std::fs::remove_dir(&dir).ok();
}
