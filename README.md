# amount-panel

Amount-success tracker for the recharge worker.
The worker calls **one** endpoint whenever a recharge amount succeeds; this panel logs it, shows
history + totals, and has a calculator. Zero dependencies — pure Node, no `npm install` needed.

```
GET /api/add?amount=1800&worker=1&cid=abc123
```

---

## Features

- **Live panel** — total amount, entry count, today's total, this month's total
- **History** — every amount with date/time (local), source worker / customer id
- **Clear history** — admin only (with confirm)
- **Two passwords** — `admin` and `moderator`
  - admin: can change the moderator password, can clear history
  - moderator: read-only view of the panel
- **Calculator** — sits next to the total, `Σ total` button drops the current total into the display,
  then `+ − × ÷ %` shortcuts
- **Auto refresh** every 15s, plus a manual ↻
- **CORS open** on `/api/add` so any client (node, browser, curl) can call it

---

## Deploy

### Option 1 — Replit (fastest)

1. Replit → **Create App → Import from GitHub** → pick this repo
2. Run. That's it (`node server.js`, `.replit` already sets it up)
3. Copy the public URL, e.g. `https://amount-panel.username.replit.app`

> Replit keeps the `data/` folder between restarts, so history survives.

### Option 2 — Render / Fly / any VPS

- Build: none · Start: `node server.js` · Port: `PORT` env
- Attach a persistent disk (or set `DATA_FILE=/mnt/disk/data.json`) if you want the history to survive
  redeploys.

### Option 3 — local

```bash
node server.js         # http://localhost:3000
```

---

## Environment variables

| var | default | meaning |
|---|---|---|
| `PORT` | `3000` | http port |
| `ADMIN_PASS` | `admin@2026` | initial admin password (only used on first run / until changed) |
| `MOD_PASS` | `mod@2026` | initial moderator password (only used on first run / until changed) |
| `ADD_KEY` | *(empty)* | if set, `/api/add` requires `&key=<ADD_KEY>` |
| `DATA_FILE` | `./data/data.json` | where entries + password hashes are stored |

**Change both passwords right after the first deploy** — either through the panel (admin can change the
moderator password) or with the env vars before the first start.

Passwords are stored as `salt:sha256(salt|password)` in `data/data.json`; the plaintext is never written.

---

## API

### Add an amount (the worker's call)

```
GET /api/add?amount=1800[&worker=1][&cid=<customer id>][&key=<ADD_KEY>]
```

`200 OK`

```json
{ "ok": true, "entry": { "id": "a1b2c3", "amount": 1800, "at": "2026-12-01T23:21:00.000Z", "worker": "1" },
  "total": 1800, "today": 1800, "count": 1 }
```

Errors: `400` bad/missing amount, `401` bad `key`.

### Panel endpoints (session token in `Authorization: Bearer …`)

| method | path | who | what |
|---|---|---|---|
| POST | `/api/login` | anyone | `{password}` → `{role, token}` |
| GET | `/api/entries?limit=500` | any session | `{totals, entries}` (newest first) |
| POST | `/api/clear` | admin | wipes history |
| POST | `/api/password` | admin | `{role:"mod", newPassword:"…"}` |
| POST | `/api/password` | admin | `{role:"admin", currentPassword:"…", newPassword:"…"}` |
| GET | `/api/health` | anyone | `{ok, total, count, memoryOnly}` |

---

## Local smoke test

```bash
node server.js &
curl "http://localhost:3000/api/add?amount=1800&worker=1"
curl "http://localhost:3000/api/add?amount=1300&worker=1"
curl -X POST http://localhost:3000/api/login -d '{"password":"admin@2026"}'   # -> token
curl -H "Authorization: Bearer <token>" http://localhost:3000/api/entries
```

---

## Notes / limits

- Amount must be `> 0` (max 100,000,000). Decimals are kept to 2 places.
- History keeps the newest 20,000 entries.
- If the host has no writable disk the server logs `memory only` and the panel shows a warning —
  history then resets on restart. Use a persistent disk for production.
- `/api/add` is intentionally unauthenticated unless you set `ADD_KEY`.
