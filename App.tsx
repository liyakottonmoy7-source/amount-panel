import {useCallback, useEffect, useMemo, useState} from 'react';

/**
 * Amount Panel - AI Studio (client-side) build.
 *
 * The recharge worker reports a successful amount with a plain GET:
 *   GET https://api.thingspeak.com/update?api_key=<WRITE_KEY>&field1=<amount>&field2=<worker>&field3=<cid>
 * ThingSpeak stores one feed entry per report (server timestamp), and this panel reads
 *   GET https://api.thingspeak.com/channels/<CHANNEL_ID>/feeds.json?results=800
 * No backend server is involved, so the whole thing runs inside AI Studio.
 */

type Entry = {id: number; amount: number; worker: string; cid: string; at: string};
type Cfg = {channelId: string; readKey: string; writeKey: string; userKey: string};
type Role = 'admin' | 'mod';
type Auth = {adminHash: string; modHash: string};

const TS = 'https://api.thingspeak.com';
const CFG_KEY = 'amount_panel_cfg_v1';
const AUTH_KEY = 'amount_panel_auth_v1';
const ROLE_KEY = 'amount_panel_role';
const DEF_ADMIN = 'admin@2026';
const DEF_MOD = 'mod@2026';

const EMPTY_CFG: Cfg = {channelId: '', readKey: '', writeKey: '', userKey: ''};

function loadCfg(): Cfg {
  try {
    const raw = localStorage.getItem(CFG_KEY);
    if (raw) return {...EMPTY_CFG, ...(JSON.parse(raw) as Partial<Cfg>)};
  } catch {
    /* storage blocked */
  }
  return {...EMPTY_CFG};
}

function saveCfg(c: Cfg) {
  try {
    localStorage.setItem(CFG_KEY, JSON.stringify(c));
  } catch {
    /* ignore */
  }
}

function readRole(): Role | '' {
  try {
    const r = sessionStorage.getItem(ROLE_KEY);
    return r === 'admin' || r === 'mod' ? r : '';
  } catch {
    return '';
  }
}

async function sha256(s: string): Promise<string> {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return Array.from(new Uint8Array(buf))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return 'x' + h.toString(16);
  }
}

function fmt(n: number): string {
  if (!isFinite(n)) return '0';
  const neg = n < 0;
  const s = (Math.round(Math.abs(n) * 100) / 100).toString();
  const p = s.split('.');
  p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '-' : '') + p.join('.');
}

function computeTotals(list: Entry[]) {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  let total = 0;
  let today = 0;
  let month = 0;
  for (const e of list) {
    const t = new Date(e.at);
    if (isNaN(t.getTime())) continue;
    total += e.amount;
    if (t.getFullYear() === y && t.getMonth() === m) {
      month += e.amount;
      if (t.getDate() === d) today += e.amount;
    }
  }
  return {total, today, month, count: list.length};
}

function feedUrl(cfg: Cfg): string {
  const base = `${TS}/channels/${encodeURIComponent(cfg.channelId.trim())}/feeds.json?results=800`;
  return cfg.readKey.trim() ? `${base}&api_key=${encodeURIComponent(cfg.readKey.trim())}` : base;
}

function updateUrl(cfg: Cfg, amount: number, worker = '1'): string {
  return (
    `${TS}/update?api_key=${encodeURIComponent(cfg.writeKey.trim())}` +
    `&field1=${encodeURIComponent(String(amount))}&field2=${encodeURIComponent(worker)}`
  );
}

export default function App() {
  const [cfg, setCfg] = useState<Cfg>(loadCfg);
  const [role, setRole] = useState<Role | ''>(readRole);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const configured = cfg.channelId.trim().length > 0;

  const load = useCallback(async () => {
    if (!cfg.channelId.trim()) return;
    setLoading(true);
    setErr('');
    try {
      const r = await fetch(feedUrl(cfg), {cache: 'no-store'});
      if (!r.ok) throw new Error(`ThingSpeak ${r.status}`);
      const j = (await r.json()) as {feeds?: Array<Record<string, unknown>>};
      const list: Entry[] = (j.feeds || [])
        .map(f => ({
          id: Number(f.entry_id),
          amount: Number(f.field1),
          worker: String(f.field2 ?? '').trim(),
          cid: String(f.field3 ?? '').trim(),
          at: String(f.created_at ?? ''),
        }))
        .filter(e => isFinite(e.amount) && e.amount > 0)
        .reverse();
      setEntries(list);
      setStatus('updated ' + new Date().toLocaleTimeString());
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'load failed');
    } finally {
      setLoading(false);
    }
  }, [cfg]);

  useEffect(() => {
    if (!role) return;
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [role, load]);

  const totals = useMemo(() => computeTotals(entries), [entries]);

  const logout = () => {
    try {
      sessionStorage.removeItem(ROLE_KEY);
    } catch {
      /* ignore */
    }
    setRole('');
  };

  if (!role) {
    return <Login onLogin={r => setRole(r)} />;
  }

  return (
    <div className="wrap">
      <div className="top">
        <h1>
          amount <b>panel</b>
        </h1>
        <div className="row tight">
          <span className={'badge' + (role === 'admin' ? ' admin' : '')}>{role}</span>
          <button className="ghost" onClick={() => load()} disabled={loading} title="refresh">
            ↻
          </button>
          <button className="ghost danger" onClick={logout}>
            exit
          </button>
        </div>
      </div>

      {!configured && (
        <div className="card">
          <h2>Setup needed</h2>
          <p className="muted" style={{marginTop: 0}}>
            Channel ID na dile panel kichu dekhbe na. Niche Setup card e ThingSpeak Channel ID + Write API Key
            bosao (details README e).
          </p>
          <div className="err">{err}</div>
        </div>
      )}

      <div className="card">
        <h2>
          <span>Summary</span>
          <span className="muted" style={{textTransform: 'none', letterSpacing: 0}}>
            {loading ? 'loading…' : status}
          </span>
        </h2>
        <div className="grid">
          <div className="stat">
            <div className="k">Total amount</div>
            <div className="v">{fmt(totals.total)}</div>
          </div>
          <div className="stat gold">
            <div className="k">Entries</div>
            <div className="v">{fmt(totals.count)}</div>
          </div>
          <div className="stat">
            <div className="k">Today</div>
            <div className="v">{fmt(totals.today)}</div>
          </div>
          <div className="stat">
            <div className="k">This month</div>
            <div className="v">{fmt(totals.month)}</div>
          </div>
        </div>
        <div className="err">{err}</div>
      </div>

      <Calculator total={totals.total} />

      <div className="card">
        <h2>
          <span>History</span>
          <span className="muted" style={{textTransform: 'none', letterSpacing: 0}}>
            {entries.length} rows
          </span>
        </h2>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Time</th>
                <th>Amount</th>
                <th>Src</th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 && (
                <tr>
                  <td colSpan={4} className="muted">
                    no entries
                  </td>
                </tr>
              )}
              {entries.map((e, i) => (
                <tr key={e.id}>
                  <td className="muted">{entries.length - i}</td>
                  <td>{new Date(e.at).toLocaleString()}</td>
                  <td className="amt">{fmt(e.amount)}</td>
                  <td className="muted">{e.worker ? `w${e.worker}` : e.cid ? e.cid.slice(0, 8) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {role === 'admin' && <ClearHistory cfg={cfg} onDone={load} />}
      </div>

      <SetupCard cfg={cfg} onSave={setCfg} onReload={load} />

      {role === 'admin' && <PasswordCard />}

      <div className="foot">amount panel · ai studio build</div>
    </div>
  );
}

function Login({onLogin}: {onLogin: (r: Role) => void}) {
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!pass) return;
    setBusy(true);
    setErr('');
    try {
      let auth: Auth | null = null;
      const raw = localStorage.getItem(AUTH_KEY);
      if (raw) auth = JSON.parse(raw) as Auth;
      if (!auth) {
        auth = {adminHash: await sha256(DEF_ADMIN), modHash: await sha256(DEF_MOD)};
        localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
      }
      const h = await sha256(pass);
      const found: Role | '' = h === auth.adminHash ? 'admin' : h === auth.modHash ? 'mod' : '';
      if (!found) {
        setErr('wrong password');
        return;
      }
      try {
        sessionStorage.setItem(ROLE_KEY, found);
      } catch {
        /* ignore */
      }
      onLogin(found);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'login failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wrap">
      <h1>
        amount <b>panel</b>
      </h1>
      <div className="card">
        <h2>Login</h2>
        <input
          type="password"
          placeholder="enter password"
          value={pass}
          autoFocus
          onChange={e => setPass(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') submit();
          }}
        />
        <div className="err">{err}</div>
        <button className="primary" style={{width: '100%', marginTop: 6}} onClick={submit} disabled={busy}>
          {busy ? '…' : 'Enter'}
        </button>
        <p className="muted" style={{margin: '12px 0 0'}}>
          admin: history clear + moderator password change. moderator: read only.
        </p>
      </div>
    </div>
  );
}

function Calculator({total}: {total: number}) {
  const [disp, setDisp] = useState('0');
  const [acc, setAcc] = useState<number | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [fresh, setFresh] = useState(true);
  const [sub, setSub] = useState('');

  const cur = () => {
    const n = Number(disp);
    return isFinite(n) ? n : 0;
  };

  const apply = (a: number, b: number, o: string) => {
    if (o === '+') return a + b;
    if (o === '-') return a - b;
    if (o === '*') return a * b;
    if (o === '/') return b === 0 ? NaN : a / b;
    return b;
  };

  const sym = (o: string) => ({'+': '+', '-': '−', '*': '×', '/': '÷'} as Record<string, string>)[o] || o;

  const press = (k: string) => {
    if (/^[0-9]$/.test(k) || k === '.' || k === '00') {
      if (fresh) {
        setDisp(k === '.' ? '0.' : k);
        setFresh(false);
      } else if (k === '.') {
        if (disp.indexOf('.') < 0) setDisp(disp + '.');
      } else {
        setDisp((disp === '0' ? '' : disp) + k);
      }
      return;
    }
    if (k === 'clear') {
      setDisp('0');
      setAcc(null);
      setOp(null);
      setFresh(true);
      setSub('');
      return;
    }
    if (k === 'back') {
      setDisp(disp.length > 1 ? disp.slice(0, -1) : '0');
      return;
    }
    if (k === 'total') {
      setDisp(String(total || 0));
      setFresh(false);
      return;
    }
    if (k === 'pct') {
      setDisp(String(cur() / 100));
      setFresh(false);
      return;
    }
    if (k.startsWith('op:')) {
      const o = k.slice(3);
      let base = acc;
      let nextDisp = disp;
      if (op !== null && !fresh) {
        base = apply(acc ?? 0, cur(), op);
        nextDisp = String(base);
        setAcc(base);
        setDisp(nextDisp);
      } else {
        base = cur();
        setAcc(base);
      }
      setOp(o);
      setFresh(true);
      setSub(fmt(base ?? 0) + ' ' + sym(o));
      return;
    }
    if (k === 'eq') {
      if (op !== null) {
        const b = cur();
        const r = apply(acc ?? 0, b, op);
        setSub(fmt(acc ?? 0) + ' ' + sym(op) + ' ' + fmt(b) + ' =');
        setDisp(isFinite(r) ? String(r) : '0');
        setAcc(null);
        setOp(null);
        setFresh(true);
      } else {
        setFresh(true);
      }
    }
  };

  const keys: Array<{k: string; label: string; cls?: string; span?: number}> = [
    {k: 'clear', label: 'C', cls: 'fn'},
    {k: 'total', label: 'Σ total', cls: 'fn'},
    {k: 'back', label: '⌫', cls: 'fn'},
    {k: 'op:/', label: '÷', cls: 'op'},
    {k: '7', label: '7'},
    {k: '8', label: '8'},
    {k: '9', label: '9'},
    {k: 'op:*', label: '×', cls: 'op'},
    {k: '4', label: '4'},
    {k: '5', label: '5'},
    {k: '6', label: '6'},
    {k: 'op:-', label: '−', cls: 'op'},
    {k: '1', label: '1'},
    {k: '2', label: '2'},
    {k: '3', label: '3'},
    {k: 'op:+', label: '+', cls: 'op'},
    {k: '0', label: '0'},
    {k: '00', label: '00'},
    {k: '.', label: '.'},
    {k: 'pct', label: '%', cls: 'op'},
    {k: 'eq', label: '=', cls: 'eq', span: 4},
  ];

  return (
    <div className="card">
      <h2>
        <span>Calculator</span>
        <span className="muted" style={{textTransform: 'none', letterSpacing: 0}}>
          Σ total shortcut
        </span>
      </h2>
      <div className="calc-disp">{fmt(Number(disp) || 0)}</div>
      <div className="calc-sub">{sub}</div>
      <div className="keys">
        {keys.map(k => (
          <button
            key={k.k}
            className={k.cls || ''}
            style={k.span ? {gridColumn: `span ${k.span}`} : undefined}
            onClick={() => press(k.k)}
          >
            {k.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function SetupCard({cfg, onSave, onReload}: {cfg: Cfg; onSave: (c: Cfg) => void; onReload: () => void}) {
  const [open, setOpen] = useState(!cfg.channelId);
  const [draft, setDraft] = useState<Cfg>(cfg);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => setDraft(cfg), [cfg]);

  const save = () => {
    const clean: Cfg = {
      channelId: draft.channelId.trim(),
      readKey: draft.readKey.trim(),
      writeKey: draft.writeKey.trim(),
      userKey: draft.userKey.trim(),
    };
    saveCfg(clean);
    onSave(clean);
    setMsg('saved');
    setOpen(false);
    onReload();
  };

  const testAdd = async () => {
    if (!draft.writeKey.trim() || !draft.channelId.trim()) {
      setMsg('channel id + write key lagbe');
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      const r = await fetch(
        `${TS}/update?api_key=${encodeURIComponent(draft.writeKey.trim())}&field1=10&field2=panel`,
        {cache: 'no-store'},
      );
      const txt = (await r.text()).trim();
      setMsg(txt === '0' ? 'rejected (15s rate limit?)' : 'test entry ok (id ' + txt + ')');
      onReload();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <h2>
        <span>ThingSpeak setup</span>
        <button className="ghost" style={{padding: '2px 8px', fontSize: 11}} onClick={() => setOpen(!open)}>
          {open ? 'hide' : 'show'}
        </button>
      </h2>
      {!open && <div className="muted">channel {cfg.channelId || '— not set —'}</div>}
      {open && (
        <div>
          <div className="muted" style={{marginBottom: 8}}>
            thingspeak.com → Channels → My Channels → New Channel (fields: amount, worker, cid). Tarpor Channel ID +
            API Keys ekhane bosao.
          </div>
          <input
            placeholder="Channel ID (e.g. 2345678)"
            value={draft.channelId}
            onChange={e => setDraft({...draft, channelId: e.target.value})}
          />
          <div style={{height: 8}} />
          <input
            placeholder="Write API Key"
            value={draft.writeKey}
            onChange={e => setDraft({...draft, writeKey: e.target.value})}
          />
          <div style={{height: 8}} />
          <input
            placeholder="Read API Key (channel private hole)"
            value={draft.readKey}
            onChange={e => setDraft({...draft, readKey: e.target.value})}
          />
          <div style={{height: 8}} />
          <input
            placeholder="User API Key (history clear er jonno)"
            value={draft.userKey}
            onChange={e => setDraft({...draft, userKey: e.target.value})}
          />
          <div className="row" style={{marginTop: 10}}>
            <button className="primary" onClick={save}>
              Save
            </button>
            <button onClick={testAdd} disabled={busy}>
              Test add 10
            </button>
          </div>
          <div className="ok">{msg}</div>
          {cfg.channelId && cfg.writeKey && (
            <>
              <div className="muted" style={{marginTop: 10, marginBottom: 4}}>
                Worker report URL (script e ei GET ta bosbe):
              </div>
              <div className="code">{updateUrl(cfg, 1800, '1')}</div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ClearHistory({cfg, onDone}: {cfg: Cfg; onDone: () => void}) {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const clear = async () => {
    if (!cfg.channelId.trim() || !cfg.userKey.trim()) {
      setMsg('User API Key lagbe (Setup card)');
      return;
    }
    if (!window.confirm('Puro history clear korbe? Undo nei.')) return;
    setBusy(true);
    setMsg('');
    try {
      const r = await fetch(
        `${TS}/channels/${encodeURIComponent(cfg.channelId.trim())}/feeds.json?api_key=${encodeURIComponent(
          cfg.userKey.trim(),
        )}`,
        {method: 'DELETE'},
      );
      setMsg(r.ok ? 'cleared' : `ThingSpeak ${r.status}`);
      onDone();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{marginTop: 12}}>
      <button className="danger" onClick={clear} disabled={busy} style={{width: '100%'}}>
        {busy ? 'clearing…' : 'Clear history'}
      </button>
      <div className="err">{msg}</div>
    </div>
  );
}

function PasswordCard() {
  const [modPass, setModPass] = useState('');
  const [curAdmin, setCurAdmin] = useState('');
  const [newAdmin, setNewAdmin] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadAuth = (): Auth | null => {
    try {
      const raw = localStorage.getItem(AUTH_KEY);
      return raw ? (JSON.parse(raw) as Auth) : null;
    } catch {
      return null;
    }
  };

  const writeAuth = (a: Auth) => {
    try {
      localStorage.setItem(AUTH_KEY, JSON.stringify(a));
    } catch {
      /* ignore */
    }
  };

  const changeMod = async () => {
    setErr('');
    setMsg('');
    if (modPass.trim().length < 4) {
      setErr('minimum 4 characters');
      return;
    }
    const a = loadAuth();
    if (!a) {
      setErr('auth store missing');
      return;
    }
    writeAuth({...a, modHash: await sha256(modPass.trim())});
    setModPass('');
    setMsg('moderator password changed');
  };

  const changeAdmin = async () => {
    setErr('');
    setMsg('');
    const a = loadAuth();
    if (!a) {
      setErr('auth store missing');
      return;
    }
    if ((await sha256(curAdmin)) !== a.adminHash) {
      setErr('current admin password wrong');
      return;
    }
    if (newAdmin.trim().length < 4) {
      setErr('new password minimum 4 characters');
      return;
    }
    writeAuth({...a, adminHash: await sha256(newAdmin.trim())});
    setCurAdmin('');
    setNewAdmin('');
    setMsg('admin password changed');
  };

  return (
    <div className="card">
      <h2>Passwords (admin)</h2>
      <input
        type="password"
        placeholder="new MODERATOR password"
        value={modPass}
        onChange={e => setModPass(e.target.value)}
      />
      <div className="row" style={{marginTop: 8}}>
        <button className="primary" onClick={changeMod}>
          Change moderator
        </button>
      </div>
      <div style={{height: 14}} />
      <input
        type="password"
        placeholder="current ADMIN password"
        value={curAdmin}
        onChange={e => setCurAdmin(e.target.value)}
      />
      <div style={{height: 8}} />
      <input
        type="password"
        placeholder="new ADMIN password"
        value={newAdmin}
        onChange={e => setNewAdmin(e.target.value)}
      />
      <div className="row" style={{marginTop: 8}}>
        <button onClick={changeAdmin}>Change admin</button>
      </div>
      <div className="ok">{msg}</div>
      <div className="err">{err}</div>
      <p className="muted" style={{marginBottom: 0}}>
        Note: ei build client-side, tai password + history config browser er localStorage e thake. Real multi-device
        auth chai hole server version (`server-node/`) use koro.
      </p>
    </div>
  );
}
