# Security Policy — Brrrains

## The honest threat model

The sanctuary (`server.js`) is a **single-process, unauthenticated-by-default src
server**: creature registry, accounts, pages. It is built for localhost, LAN and
trusted deployments — like the src it serves. The API itself is CORS-restricted to
same-origin.

## Supported

- Latest `main`, latest tagged release. Node **≥ 22.5** (bundled `node:sqlite`).

## Data & secrets

- Passwords: PBKDF2-SHA-256, 120 000 iterations, per-user salt. Sessions: opaque
  tokens, HttpOnly cookies, 30-day expiry, `SameSite=Lax`.
- The SQLite file (`brrrains.db*`) contains salted hashes, not credentials; it is
  excluded from static serving.
- LLM/JEV keys (settings → llm/jev) live in the *player's* `localStorage` and go
  browser→provider directly; the server never sees them.

## Before exposing beyond localhost

1. Put TLS in front (caddy/nginx) — cookies are `SameSite`, not `Secure` (HSTS is
   the proxy's job).
2. Rate-limit `/api/register` and `/api/login` at the proxy; the server deliberately
   does not (yet — see the CR notes in the git history).
3. `GET /api/*` is read-heavy by design; if you open writes publicly, add a proxy
   auth layer or run behind an ingress with auth.

## Reporting

Open a GitHub issue prefixed `security:` with reproduction steps, or the
pull request that fixes it. For anything credential-shaped, scrub secrets first —
the repo practices what the `.env`-less setup preaches: **no secrets in the repo, ever.**
