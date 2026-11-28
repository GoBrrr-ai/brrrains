# Sanctuary & sharing

The **Sanctuary** is the persistence & community layer: a zero-dependency
Node server (`server.js`, `node:http` + `node:sqlite`) serving the game, the
API and the pages.

```sh
node server.js                 # http://localhost:8123
PORT=8124 node server.js       # a second world
```

## What it does

![the rankings — the ark's ledger, the fitness law in the header](img/brrrains_sanctuary.jpg)

- **accounts** — register/login; PBKDF2-SHA-256 (120 000 iterations,
  per-user salt), opaque session tokens in HttpOnly cookies (30 days,
  SameSite=Lax). The SQLite file stores salted hashes, never credentials, and
  is excluded from static serving; it is **never committed** (`brrrains.db*`).
- **the ark** — publish any creature *at any point of its evolution*, with
  full JSON archive; optional **auto-publish on death** so the rankings fill
  themselves. A world-ending drama spares nothing
  *in the world* — the ark is how a lineage survives its god.
- **rankings & pages** — the sanctuary SPA (`pages/`) renders the standings
  and the deep creature page: the brain painted by the same neuron renderer,
  the full gene ledger, and the seed-link/compare/archive actions — plus
  side-by-side
  **comparison** (`#/compare/a/b`): genome diff, life histories. The ranking
  ruler is `src/core/fitness.js` — stated once, tested, game-law not
  host-secret. Accounts are optional: browse and seed anonymously, sign in
  to publish and keep a keeper's page.

## Champion travel

1. **`#dna=` URLs** — a champion genome packs into the URL hash. Open it on a
   fresh world and the creature *seeds in* (the gate: dna seeds only empty
   worlds — the toast tells you).
2. **the menagerie** — creator-made designs persist locally
   (`brrrains.creatures.v1`); load any onto any world.
3. **JSON export** — creature → file from inspector/menagerie; the archive
   format is versioned (`kind: 'brrrains-creature'`).

Legacy saves migrate silently: pre-rebrand `emojai.*` localStorage keys and an
existing `emojai.db` are adopted on first touch. Nothing user-owned was
orphaned by the rename.

## Running it for real

- LAN: the banner prints the LAN URL on boot.
- Reverse proxy/https: any static front works; the API is same-origin CORS.
- Backups: copy `brrrains.db*` (WAL included) while the server is down.

---

The trust boundary is documented in
[SECURITY](../.github/SECURITY.md); the machine room:
[architecture](ARCHITECTURE.md).
