# Amount Panel

Recharge **amount-success tracker**. The worker fires one plain **GET** when an amount succeeds, the panel
logs it (server timestamp), sums it up, and gives you a calculator next to the total.

Built as a **Google AI Studio app** (React + Vite, client-side only) — no backend server needed, because the
storage lives in ThingSpeak (free), which accepts a GET write and exposes CORS-open JSON reads.

```
worker  --GET-->  api.thingspeak.com/update?api_key=<WRITE_KEY>&field1=1800&field2=1
panel   --GET-->  api.thingspeak.com/channels/<CHANNEL_ID>/feeds.json?results=800
```

---

## Features

- Total amount / entries / **today** / **this month**
- History table — amount + date/time + source worker (newest first), 20 s auto refresh
- **Calculator** — `Σ total` drops the current total into the display, then `+ − × ÷ %` shortcuts
  (`00`, `.`, `⌫`, `C`, `=`)
- **Two passwords** — `admin` (clear history + change moderator password + change own password) and
  `moderator` (read only)
- History clear (admin, with confirm)
- Setup card inside the panel: Channel ID / keys, "Test add 10", and the ready-made worker URL

---

## 1. Import into AI Studio

Repo: **https://github.com/liyakottonmoy7-source/amount-panel**

AI Studio → **Build** → *Import from GitHub* → paste the URL above (public, no auth needed).
Layout is the standard AI Studio shape, so it imports as a normal app:

```
index.html  index.tsx  App.tsx  index.css  metadata.json
package.json  tsconfig.json  vite.config.ts
```

## 2. Create the storage (ThingSpeak, free, ~2 min)

1. <https://thingspeak.com> → sign up / log in
2. **Channels → My Channels → New Channel**
   - Field 1: `amount`
   - Field 2: `worker`
   - Field 3: `cid`
   - Visibility: *public* (simplest — then no read key is needed)
3. Open the channel → **API Keys** tab, copy:
   - **Channel ID**
   - **Write API Key**
   - **User API Key** (only needed for *clear history*)
4. Panel → **ThingSpeak setup** card → paste them → **Save** → **Test add 10**

## 3. Hook the worker (one line, later)

The panel shows the exact URL. It is:

```
https://api.thingspeak.com/update?api_key=<WRITE_KEY>&field1=<amount>&field2=<worker>&field3=<cid>
```

Fire-and-forget in the worker's SUCCESS branch:

```js
function reportAmountApi(amount, cid) {
  try {
    fetch('https://api.thingspeak.com/update?api_key=XXXX&field1=' + amount +
          '&field2=1&field3=' + encodeURIComponent(cid || '')).catch(() => {});
  } catch (e) {}
}
```

---

## Default passwords

| role | password |
|---|---|
| admin | `admin@2026` |
| moderator | `mod@2026` |

Admin → *Passwords (admin)* card → change both. Hashes (SHA-256) live in the browser's `localStorage`.
**This is UI-level auth**: a static app cannot keep real secrets, so use it to stop casual eyes, not a
determined attacker. For real multi-device auth use `server-node/` below.

## Limits / gotchas

- ThingSpeak **free** channel: one accepted update per **15 s** (the API answers `0` and drops the write
  if you go faster). One report per successful recharge is far below that.
- The panel reads the newest 800 feeds; older entries stay on the server but are not counted on screen.
  Free accounts keep ~8,000 entries per channel.
- ThingSpeak keeps the timestamps, so the panel never trusts the phone's clock.

---

## Alternative: `server-node/` (own backend)

`server-node/` holds the same panel as a zero-dependency Node server (`GET /api/add?amount=…`, file
storage, bearer-token login, real multi-user auth). Tested 26/26 locally.

```bash
cd server-node
node server.js        # http://localhost:3000
```

Deploy it on Replit / Render / any VPS if you want a real backend instead of ThingSpeak.
