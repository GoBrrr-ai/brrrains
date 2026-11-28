// server.js — the Sanctuary: zero-dependency persistence & pages for Brrrains.
//
// One process serves everything:
//   /.......................the src (index.html + src/*)
//   /studio................the skin's dev bench (brains-studio.html, raw module)
//   /app.html, /explore, /c/<id>, /u/<name>, /compare/..., /account ... the sanctuary SPA (React, built to pages/dist)
//   /api/*.................JSON: auth, creature registry, rankings, comparisons
//
// Storage: node:sqlite (bundled; no npm install, ever).
// Auth:    pbkdf2-sha256 (120k), HttpOnly session cookie, 30 days.
//
// Fitness is computed server-side from declared stats so rankings are at least
// self-consistent:
//     fitness = children*3 + kills*2 + meals/10 + age/100  (+ tiny brain bonus)

import { createServer as mkHttp } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { pbkdf2Sync, randomBytes, timingSafeEqual, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { existsSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sanctuaryFitness as fitnessOf } from './src/core/fitness.js'; // the rank law — stated once, enforced here (audit)
import { networkInterfaces } from 'node:os';
import { N_GENES } from './src/core/genome.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SESSION_COOKIE = 'brrrains_session';
const SESSION_DAYS = 30;

// -- db ----------------------------------------------------------------------
export function openDb(dbPath = path.join(ROOT, 'brrrains.db')) {
  // the rebrand bridge: a pre-rebrand save is adopted silently, once
  const legacyDb = path.join(ROOT, 'emojai.db');
  try { if (!existsSync(dbPath) && existsSync(legacyDb)) copyFileSync(legacyDb, dbPath); } catch { /* fresh is fine */ }
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      pass TEXT NOT NULL,
      created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created INTEGER NOT NULL,
      expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS creatures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      name TEXT,
      mind_id TEXT NOT NULL DEFAULT 'neural',
      species_name TEXT,
      hue INTEGER,
      generation INTEGER DEFAULT 1,
      genes TEXT NOT NULL,
      brain TEXT,
      brain_complexity INTEGER DEFAULT 0,
      age INTEGER DEFAULT 0,
      kills INTEGER DEFAULT 0,
      children INTEGER DEFAULT 0,
      meals INTEGER DEFAULT 0,
      dist REAL DEFAULT 0,
      tick INTEGER DEFAULT 0,
      seed TEXT,
      fitness REAL NOT NULL DEFAULT 0,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS c_fitness ON creatures(fitness DESC);
    CREATE INDEX IF NOT EXISTS c_user ON creatures(user_id);
    CREATE INDEX IF NOT EXISTS c_species ON creatures(species_name);
  `);
  return db;
}

// -- tiny http kit -------------------------------------------------------------
const json = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
};
const readBody = (req, limit = 2e6) => new Promise((resolve, reject) => {
  let data = '';
  req.on('data', (c) => { data += c; if (data.length > limit) { reject(new Error('payload too large')); req.destroy(); } });
  req.on('end', () => resolve(data));
  req.on('error', reject);
});
const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } }; // a raw % in the cookie jar must not 500 the session (CR)
const cookies = (req) => Object.fromEntries(
  (req.headers.cookie ?? '').split(';').map((p) => p.trim().split('=').map(dec)).filter((p) => p[0])
);
const USER_RE = /^[a-zA-Z0-9_-]{2,24}$/;

// the auth throttle — a fixed-window per-IP counter, generous (a LAN tool, not a fortress)
const rlHits = new Map(); // ip -> { win, n }
const rateOk = (ip, max = 30, ms = 60e3) => {
  const now = Date.now();
  if (rlHits.size > 4096) for (const [k, v] of rlHits) if (now - v.win >= ms) rlHits.delete(k); // lazy prune rides the check
  const e = rlHits.get(ip);
  if (!e || now - e.win >= ms) { rlHits.set(ip, { win: now, n: 1 }); return true; }
  return ++e.n <= max;
};

const hashPass = (pass, salt = randomBytes(16).toString('hex')) =>
  `pbkdf2$120000$${salt}$${pbkdf2Sync(pass, salt, 120000, 32, 'sha256').toString('hex')}`;

const verifyPass = (pass, stored) => {
  try {
    const [, iters, salt, hash] = stored.split('$');
    const calc = pbkdf2Sync(pass, salt, +iters, 32, 'sha256').toString('hex');
    return timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(calc, 'hex'));
  } catch { return false; }
};

// -- app -----------------------------------------------------------------------
export function createApp({ dbPath = path.join(ROOT, 'brrrains.db'), staticRoot = ROOT } = {}) {
  const db = openDb(dbPath);
  const sessionCache = new Map();
  const dbgSnap = { last: null, lastRecv: 0, hist: [] }; // debug relay ring (see /api/debug/*)
  const dbgCfg = { brains: false, ids: null, events: 12 }; // pushed back to the page on every POST

  const userFromReq = (req) => {
    const token = cookies(req)[SESSION_COOKIE];
    if (!token) return null;
    const cached = sessionCache.get(token);
    if (cached) return cached.expires > Date.now() ? cached.user : (sessionCache.delete(token), null);
    const row = db.prepare(
      'SELECT u.id, u.name, s.expires FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?'
    ).get(token);
    if (!row || row.expires < Date.now()) return null;
    const user = { id: row.id, name: row.name };
    sessionCache.set(token, { user, expires: row.expires }); // expiry rides along — rechecked on hit
    return user;
  };

  const pruneSessions = db.prepare('DELETE FROM sessions WHERE expires < ?'); // expired rows die on the next login — the table stays bounded (CR)
  const setSession = (res, userId) => {
    if (sessionCache.size > 4096) { // bounded: on login storms, halve the cache
      for (const t of [...sessionCache.keys()].slice(0, sessionCache.size - 2048)) sessionCache.delete(t);
    }    const token = randomUUID().replaceAll('-', '') + randomBytes(8).toString('hex');
    const expires = Date.now() + SESSION_DAYS * 864e5;
    pruneSessions.run(Date.now());
    db.prepare('INSERT INTO sessions (token, user_id, created, expires) VALUES (?,?,?,?)').run(token, userId, Date.now(), expires);
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; Max-Age=${SESSION_DAYS * 86400}; SameSite=Lax`);
    return token;
  };

  const creatureRow = (r) => r && ({
    id: r.id, user: r.uname ?? null, name: r.name, mindId: r.mind_id,
    species: r.species_name, hue: r.hue, generation: r.generation,
    genes: JSON.parse(r.genes), brain: r.brain ? JSON.parse(r.brain) : null,
    brainComplexity: r.brain_complexity,
    stats: { age: r.age, kills: r.kills, children: r.children, meals: r.meals, dist: r.dist },
    tick: r.tick, seed: r.seed, fitness: +r.fitness, created: r.created,
  });

  const VALID_SORTS = {
    fitness: 'fitness DESC', recent: 'created DESC', oldest: 'age DESC',
    kills: 'kills DESC', children: 'children DESC', brain: 'brain_complexity DESC',
  };

    // -- api --------------------------------------------------------------------
  const api = async (req, res, url) => {
    const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean); // ['api', ...]

    // ---- auth ----
    if (req.method === 'POST' && url.pathname === '/api/register') {
      if (!rateOk(req.socket?.remoteAddress ?? '?')) return json(res, 429, { error: 'too many attempts — wait a minute' });
      let body;
      try { body = JSON.parse((await readBody(req)) || '{}'); } catch { return json(res, 400, { error: 'bad json' }); }
      const { name, pass } = body ?? {};
      if (!USER_RE.test(name ?? '')) return json(res, 400, { error: 'name: 2-24 chars, letters/digits/_/-' });
      if (typeof pass !== 'string' || pass.length < 6) return json(res, 400, { error: 'password: min 6 chars' });
      const exists = db.prepare('SELECT id FROM users WHERE name = ?').get(name);
      if (exists) return json(res, 409, { error: 'name taken' });
      const info = db.prepare('INSERT INTO users (name, pass, created) VALUES (?,?,?)').run(name, hashPass(pass), Date.now());
      setSession(res, info.lastInsertRowid);
      return json(res, 201, { user: { id: info.lastInsertRowid, name } });
    }
    if (req.method === 'POST' && url.pathname === '/api/login') {
      if (!rateOk(req.socket?.remoteAddress ?? '?')) return json(res, 429, { error: 'too many attempts — wait a minute' });
      let body;
      try { body = JSON.parse((await readBody(req)) || '{}'); } catch { return json(res, 400, { error: 'bad json' }); }
      const { name, pass } = body ?? {};
      const row = db.prepare('SELECT id, pass FROM users WHERE name = ?').get(name ?? '');
      if (!row || !verifyPass(pass ?? '', row.pass)) return json(res, 401, { error: 'bad credentials' });
      setSession(res, row.id);
      return json(res, 200, { user: { id: row.id, name } });
    }
    if (req.method === 'POST' && url.pathname === '/api/logout') {
      const token = cookies(req)[SESSION_COOKIE];
      if (token) { db.prepare('DELETE FROM sessions WHERE token = ?').run(token); sessionCache.delete(token); }
      res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax`);
      return json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/me') {
      const u = userFromReq(req);
      if (!u) return json(res, 200, { user: null });
      const count = db.prepare('SELECT COUNT(*) n FROM creatures WHERE user_id = ?').get(u.id).n;
      return json(res, 200, { user: { ...u, creatures: count } });
    }

    // ---- creatures ----
    if (req.method === 'POST' && url.pathname === '/api/creatures') {
      const user = userFromReq(req);
      let b;
      try { b = JSON.parse((await readBody(req)) || '{}'); } catch { return json(res, 400, { error: 'bad json' }); }
      const genes = b.genes;
      if (!Array.isArray(genes) || genes.length < 16 || genes.length > N_GENES || genes.some((g) => typeof g !== 'number' || !Number.isFinite(g)))
        return json(res, 400, { error: `genes: array of 16..${N_GENES} finite numbers` }); // r10h: 24 froze in the 24-gene era
      const s = {
        age: Math.max(0, Math.min(1e9, +b.stats?.age || 0)),
        kills: Math.max(0, Math.min(1e6, +b.stats?.kills || 0)) | 0,
        children: Math.max(0, Math.min(1e6, +b.stats?.children || 0)) | 0,
        meals: Math.max(0, Math.min(1e9, +b.stats?.meals || 0)) | 0,
        brainComplexity: Math.max(0, Math.min(1e6, +b.brainComplexity || 0)) | 0,
      };
      const info = db.prepare(`
        INSERT INTO creatures (user_id, name, mind_id, species_name, hue, generation, genes, brain,
          brain_complexity, age, kills, children, meals, dist, tick, seed, fitness, created)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(
        user?.id ?? null,
        String(b.name ?? '').slice(0, 48) || null,
        String(b.mindId ?? 'neural').slice(0, 32),
        b.speciesName ? String(b.speciesName).slice(0, 32) : null,
        Number.isFinite(+b.hue) ? Math.round(+b.hue) % 360 : null,
        Math.max(1, Math.min(1e6, +b.generation || 1)) | 0,
        JSON.stringify(genes),
        b.brain && typeof b.brain === 'object' ? JSON.stringify(b.brain) : null,
        s.brainComplexity, s.age, s.kills, s.children,
        s.meals,
        Math.max(0, Math.min(1e9, +b.stats?.dist || 0)),
        Math.max(0, Math.min(1e12, +b.tick || 0)) | 0,
        b.seed ? String(b.seed).slice(0, 64) : null,
        fitnessOf({ ...s, dist: 0 }),
        Date.now(),
      );
      const row = db.prepare(`
        SELECT c.*, u.name uname FROM creatures c LEFT JOIN users u ON u.id = c.user_id WHERE c.id = ?
      `).get(info.lastInsertRowid);
      return json(res, 201, { creature: creatureRow(row) });
    }

    if (parts[0] === 'api' && parts[1] === 'creatures' && req.method === 'GET') {
      // /api/creatures | /api/creatures/:id | /api/creatures/compare
      if (parts[2] === 'compare') {
        const q = url.searchParams;
        const a = q.get('a'), b2 = q.get('b');
        const get = (id) => db.prepare(`
          SELECT c.*, u.name uname FROM creatures c LEFT JOIN users u ON u.id = c.user_id WHERE c.id = ?
        `).get(id);
        const A = get(+a), B = get(+b2);
        if (!A || !B) return json(res, 404, { error: 'creature not found' });
        return json(res, 200, { a: creatureRow(A), b: creatureRow(B) });
      }
      if (parts[2]) {
        const row = db.prepare(`
          SELECT c.*, u.name uname FROM creatures c LEFT JOIN users u ON u.id = c.user_id WHERE c.id = ?
        `).get(+parts[2]);
        if (!row) return json(res, 404, { error: 'not found' });
        return json(res, 200, { creature: creatureRow(row) });
      }
      // listing / rankings
      const q = url.searchParams;
      const sort = VALID_SORTS[q.get('sort')] ?? VALID_SORTS.fitness;
      const limit = Math.min(200, Math.max(1, +q.get('limit') || 50));
      const offset = Math.max(0, +q.get('offset') || 0);
      const where = [], args = [];
      if (q.get('species')) { where.push('species_name = ?'); args.push(q.get('species')); }
      if (q.get('mind')) { where.push('mind_id = ?'); args.push(q.get('mind')); }
      if (q.get('user')) { where.push('u.name = ?'); args.push(q.get('user')); }
      if (q.get('minFitness')) { where.push('fitness >= ?'); args.push(+q.get('minFitness') || 0); }
      const rows = db.prepare(`
        SELECT c.*, u.name uname FROM creatures c LEFT JOIN users u ON u.id = c.user_id
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY ${sort} LIMIT ? OFFSET ?
      `).all(...args, limit, offset);
      const total = db.prepare(`SELECT COUNT(*) n FROM creatures c LEFT JOIN users u ON u.id=c.user_id
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`).get(...args).n;
      return json(res, 200, { total, creatures: rows.map(creatureRow) });
    }

    // ---- debug relay (the dbg tooling; see src/debug/query.js) -----------------
    // The game page PUSHES snapshots ~1Hz; dbg.mjs GETs them. In-memory only —
    // diagnostics, not data: nothing here touches the db.
    if (parts[0] === 'api' && parts[1] === 'debug') {
      const sub = parts[2];
      if (req.method === 'POST' && sub === 'snapshot') {
        let b;
        try { b = JSON.parse((await readBody(req)) || '{}'); } catch { return json(res, 400, { error: 'bad json' }); }
        if (!b || typeof b !== 'object' || !('tick' in b)) return json(res, 400, { error: 'snapshot: object with tick required' });
        dbgSnap.last = b; dbgSnap.lastRecv = Date.now();
        dbgSnap.hist.push(b);
        if (dbgSnap.hist.length > 360) dbgSnap.hist.splice(0, dbgSnap.hist.length - 360); // 6 minutes @1Hz
        return json(res, 200, { ok: 1, cfg: dbgCfg });
      }
      if (req.method === 'GET' && sub === 'snapshot') {
        return json(res, 200, {
          snapshot: dbgSnap.last,
          ageMs: dbgSnap.last ? Date.now() - dbgSnap.lastRecv : null,
          cfg: dbgCfg,
        });
      }
      if (req.method === 'GET' && sub === 'history') {
        const n = Math.min(360, Math.max(1, +url.searchParams.get('n') || 60));
        return json(res, 200, { history: dbgSnap.hist.slice(-n) });
      }
      if (req.method === 'POST' && sub === 'config') {
        let b;
        try { b = JSON.parse((await readBody(req)) || '{}'); } catch { return json(res, 400, { error: 'bad json' }); }
        if ('brains' in b) dbgCfg.brains = !!b.brains;
        if ('ids' in b) dbgCfg.ids = Array.isArray(b.ids) ? b.ids.map(Number).filter(Number.isFinite).slice(0, 16) : null;
        if ('events' in b) dbgCfg.events = Math.max(0, Math.min(200, b.events | 0));
        return json(res, 200, { ok: 1, cfg: dbgCfg });
      }
      if (req.method === 'GET' && sub === 'config') return json(res, 200, { cfg: dbgCfg });
    }

    if (parts[0] === 'api' && parts[1] === 'species') {
      const rows = db.prepare(`
        SELECT species_name name, COUNT(*) n, MAX(fitness) best FROM creatures
        WHERE species_name IS NOT NULL GROUP BY species_name ORDER BY n DESC LIMIT 100
      `).all();
      return json(res, 200, { species: rows });
    }

    if (parts[0] === 'api' && parts[1] === 'users' && parts[2]) {
      const u = db.prepare('SELECT id, name, created FROM users WHERE name = ?').get(parts[2]);
      if (!u) return json(res, 404, { error: 'no such user' });
      const stats = db.prepare(`
        SELECT COUNT(*) creatures, COALESCE(MAX(fitness),0) best, COALESCE(SUM(kills),0) kills,
               COALESCE(SUM(children),0) children FROM creatures WHERE user_id = ?
      `).get(u.id);
      const top = db.prepare(`
        SELECT c.*, u.name uname FROM creatures c LEFT JOIN users u ON u.id=c.user_id
        WHERE user_id = ? ORDER BY fitness DESC LIMIT 10
      `).all(u.id);
      return json(res, 200, { user: { id: u.id, name: u.name, created: u.created, ...stats }, top: top.map(creatureRow) });
    }

    return json(res, 404, { error: 'unknown api route' });
  };

  // -- static + rewrites ---------------------------------------------------------
  const MIME = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
    '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.db': 'application/octet-stream',
  };
  const PAGE_REWRITES = new Map([
    ['/studio', '/brains-studio.html'], // the skin's dev bench (the Creature Studio lives in-game now)
    ['/explore', '/pages/dist/index.html'], ['/account', '/pages/dist/index.html'], ['/app.html', '/pages/dist/index.html'],
  ]);

  async function serveStatic(res, pathname) {
    let rel = pathname === '/' ? '/index.html' : PAGE_REWRITES.get(pathname) ?? pathname;
    // creature/user deep links → SPA (it reads location.pathname)
    if (/^\/c\/[^/]+$/.test(pathname) || /^\/user\/[^/]+$/.test(pathname) || /^\/compare\//.test(pathname)) rel = '/pages/dist/index.html';
    if (rel.startsWith('/assets/')) rel = `/pages/dist${rel}`; // vite-hashed sanctuary bundles
    if (/\.db($|-wal|-shm)$/.test(rel)) { res.writeHead(404); return res.end(); }
    const abs = path.join(staticRoot, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
    if (!abs.startsWith(staticRoot)) { res.writeHead(403); return res.end(); }
    try {
      const data = await readFile(abs);
      const ext = path.extname(abs).toLowerCase();
      const immutable = rel.startsWith('/pages/dist/assets/'); // vite content-hashed bundles
      res.writeHead(200, {
        'Content-Type': MIME[ext] ?? 'application/octet-stream',
        'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
        // R5 enabler (r5-perf): crossOriginIsolated → SharedArrayBuffer for
        // the worker-sliced sim. Same-origin only; no CORS surface change.
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
      });
      res.end(data);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('not found');
    }
  }

  const server = mkHttp(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
      return await serveStatic(res, url.pathname);
    } catch (err) {
      console.error('[sanctuary]', err);
      json(res, 500, { error: String(err?.message ?? err) });
    }
  });

  server.db = db;
  return server;
}

// -- run directly ----------------------------------------------------------------
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = +process.env.PORT || 8123;
  const host = process.env.HOST || '0.0.0.0'; // LAN-visible by default — visit from any device
  const server = createApp();
  server.on('error', (err) => {
    if (err?.code === 'EADDRINUSE') {
      console.error(`🧬 port ${port} is already in use — another Brrrains is probably still running.
   fix:  lsof -ti :${port} | xargs kill     # stop it
   or:   PORT=${port + 1} npm start        # this instance elsewhere`);
    } else {
      console.error('🧬 server error:', err?.message ?? err);
    }
    process.exit(1);
  });
  server.listen(port, host, () => {
    const lan = Object.values(networkInterfaces())
      .flat()?.filter((i) => i?.family === 'IPv4' && !i.internal)
      .map((i) => i.address)?.[0];
    console.log(`🧬 Brrrains on http://localhost:${port}  (game, sanctuary, api)`);
    if (lan) console.log(`   also on the LAN →  http://${lan}:${port}`);
  });
}
