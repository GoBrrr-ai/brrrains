// src/core/soa.js — structure-of-arrays entity state (r2-full).
// Hot scalar state lives in typed-array columns indexed by slot; a dense list
// packs live slots 0..n so tick phases iterate contiguous memory instead of a
// Set of megamorphic objects. Facade objects (the creature "entities") keep
// their public shape via prototype accessors backed by `slot → column` —
// consumers never learn the layout (see creature.js CProto).
//
// Death releases the slot immediately: the dying tick's handlers read live
// values (corpse spawn, hall of fame snapshot) and the sweep happens in the
// same phase that marked the death — see creature.js tick:cleanup.

/**
 * Build a column store. schema maps name → TypedArray constructor.
 * Plain typed arrays (r10j: the worker program is gone). The `cols` object
 * is stable for the store's lifetime (grow mutates its keys in place);
 * `dense` is rebind-on-grow, so read it fresh per tick.
 */
export function makeStore(schema, cap = 512) {
  const alloc = (ctor, n) => new ctor(n); // r10j: plain — the worker bridge is gone
  let capNow = cap;
  const cols = {};
  const allocCols = (n) => { for (const k in schema) cols[k] = alloc(schema[k], n); };
  allocCols(capNow);
  let n = 0;                                     // packed population
  let dense = alloc(Int32Array, capNow);         // dense position → slot
  let denseAt = alloc(Int32Array, capNow);       // slot → dense position
  let nextSlot = 0;
  const free = [];
  const owner = new Array(capNow).fill(null);    // slot → facade (for mind dispatch)

  const grow = () => {
    capNow *= 2;
    for (const k in cols) { const nc = alloc(schema[k], capNow); nc.set(cols[k]); cols[k] = nc; }
    const nd = alloc(Int32Array, capNow); nd.set(dense); dense = nd;
    const na = alloc(Int32Array, capNow); na.set(denseAt); denseAt = na;
    owner.length = capNow;
  };

  return {
    cols,
    owner,
    /** dense list — rebinds on grow; fetch per tick, never cache across */
    get dense() { return dense; },
    get n() { return n; },
    get capacity() { return capNow; },

    /** Register a new entity, returns its slot. */
    claim(ent) {
      if (n === capNow) grow();
      const s = free.length ? free.pop() : nextSlot++;
      dense[n] = s; denseAt[s] = n; n++;
      owner[s] = ent;
      return s;
    },

    /** Release (swap-remove). Values stay readable until the slot is reused. */
    release(slot) {
      const p = denseAt[slot];
      if (p < 0 || p >= n || dense[p] !== slot) return; // already gone
      const last = dense[--n];
      dense[p] = last; denseAt[last] = p;
      free.push(slot);
      owner[slot] = null;
    },

  };
}

// flag bits for the shared `flags` column
export const F_DEAD = 1, F_SLEEP = 2, F_REST = 4, F_JUV = 8, F_HASACT = 16, F_STARVED = 32; // r11f: the starve-edge latch (hysteresis, no flapping)
