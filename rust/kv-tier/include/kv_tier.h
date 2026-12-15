#ifndef KV_TIER_H
#define KV_TIER_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct kvt_store kvt_store;
typedef struct kvt_config {
    const char * dir;          // backing-file folder, O_DIRECT-capable (ext4); a tmpfs is refused
    const char * name;         // file <dir>/<name>.kvt, created fresh at open (mode 0600), unlinked at close
    uint32_t n_layers;         // tiered layers in graph order (qwen4exp: 10)
    uint32_t row_bytes_k;      // one cell's K row in one layer (1024)
    uint32_t row_bytes_v;      // (1024)
    uint32_t cells_per_block;  // 4; cells_per_block * row bytes must be a multiple of 4096
    uint32_t n_cells;          // the context's cells (524288)
    uint32_t n_ring;           // write-ring slots: 2 * (n_ubatch / 4 + 2)
    uint32_t n_slots;          // pool slots per layer, ring included
    uint32_t cut_blocks_max;   // distinct blocks one row-list group can need: n_group * (top_k / 4 + 1) = 8 * 513 for qwen4exp
    uint32_t hint_blocks_max;  // 512
    uint32_t queue_depth;      // io_uring entries, 128
    uint32_t lookahead;        // 0 off, 1 on, 2 ab (alternate every 32 committed tokens)
} kvt_config;
kvt_store *  kvt_open(const kvt_config * cfg, char * err, size_t err_len);  // NULL and a message on refusal, e.g. a pool under the floor (n_ring + cut_blocks_max + hint_blocks_max slots per layer), named in MiB
void         kvt_close(kvt_store * s);
void *       kvt_pool_base(kvt_store * s, size_t * bytes);                 // one 2 MiB-aligned region holding every layer's K and V slots
void *       kvt_pool_k(kvt_store * s, uint32_t layer);                    // row r at + r * row_bytes_k; slot i is rows 4i..4i+3
void *       kvt_pool_v(kvt_store * s, uint32_t layer);
int32_t      kvt_rows(const kvt_store * s);                                // n_slots * cells_per_block, the row count of every tiered K and V tensor
int          kvt_begin(kvt_store * s, const int32_t * cells, uint32_t n, int32_t * rows_out);   // the step's new cells to ring rows, identical in every layer; waits for a write still out on a ring slot it reuses
int          kvt_map(kvt_store * s, uint32_t layer, const int32_t * cells, uint32_t n, int32_t * rows_out);   // a row list (negative entries are padding and pass through) to pool rows; returns when every block is resident
int          kvt_hint(kvt_store * s, uint32_t layer, const int32_t * cells, uint32_t n);   // starts reads and returns at once
int          kvt_commit(kvt_store * s, uint64_t step_us);                  // after the step's compute: writes completed ring blocks behind
int          kvt_truncate(kvt_store * s, int32_t cell0);                   // cells >= cell0 are gone; a partial block becomes the ring's tail
int          kvt_clear(kvt_store * s);
int          kvt_lookahead_active(const kvt_store * s);                    // asked by the graph builder each step
uint32_t     kvt_chunk_groups(const kvt_store * s, uint32_t n_groups);    // row-list groups one cut can always hold, 1..n_groups
int          kvt_stats_json(const kvt_store * s, char * buf, size_t len);  // the stats line below
const char * kvt_last_error(const kvt_store * s);

#ifdef __cplusplus
}
#endif

#endif
