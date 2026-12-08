// db.js — Firebase RTDB 래퍼. 주소에 ?demo 를 붙이면 백엔드 없이 이 브라우저 안(localStorage)에서만 돈다.
//   데모: 같은 브라우저의 여러 탭이 서로 동기화된다 (교육생 탭 여러 개 + 진행자 + 결과 화면으로 리허설 가능)
import { FIREBASE, ROOT } from './config.js';

export const DEMO = new URLSearchParams(location.search).has('demo');
export const P = path => `${ROOT}/${path}`;      // ev35/...
const ACK_TIMEOUT = 8000;

const withTimeout = (promise, ms) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'TIMEOUT' })), ms);
  promise.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
});
const errorCode = e => /permission.denied/i.test(`${e?.code} ${e?.message}`) ? 'PERMISSION_DENIED' : (e?.code || 'UNKNOWN');

function normalize(v) {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object') return v;
  const out = {};
  for (const k of Object.keys(v).sort()) { const n = normalize(v[k]); if (n !== null) out[k] = n; }
  return Object.keys(out).length ? out : null;
}
const same = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));

let backend;

// ── 실제 Firebase ─────────────────────────────────────────
async function firebaseBackend() {
  const V = '10.12.2';
  const [{ initializeApp }, D, A] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-database.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`)
  ]);
  const app = initializeApp(FIREBASE);
  const db = D.getDatabase(app);
  const auth = A.getAuth(app);
  const r = p => D.ref(db, p);
  return {
    async signIn() {
      const user = await new Promise(res => {
        const off = A.onAuthStateChanged(auth, u => { off(); res(u); });
      });
      if (user) return user.uid;
      return (await A.signInAnonymously(auth)).user.uid;
    },
    set: (p, v) => D.set(r(p), v),
    update: (p, v) => D.update(r(p), v),
    remove: p => D.remove(r(p)),
    get: async p => (await D.get(r(p))).val(),
    watch: (p, cb, onErr) => D.onValue(r(p), s => cb(s.val()), onErr),
    presence(p, value) {
      // 연결될 때마다 다시 올리고, 끊기면 서버가 지운다
      return D.onValue(r('.info/connected'), s => {
        if (s.val() !== true) return;
        D.onDisconnect(r(p)).remove().then(() => D.set(r(p), value)).catch(() => {});
      });
    },
    now: () => D.serverTimestamp()
  };
}

// ── 데모 (localStorage) ───────────────────────────────────
function demoBackend() {
  const KEY = 'ev35demo';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const parts = p => p.split('/').filter(Boolean);
  const getAt = (tree, p) => parts(p).reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), tree) ?? null;
  const setAt = (tree, p, v) => {
    const ks = parts(p); let n = tree;
    ks.slice(0, -1).forEach(k => { if (!n[k] || typeof n[k] !== 'object') n[k] = {}; n = n[k]; });
    if (v === null || v === undefined) delete n[ks.at(-1)]; else n[ks.at(-1)] = JSON.parse(JSON.stringify(v));
  };
  const subs = new Set();
  const fire = () => { const t = load(); subs.forEach(s => s.cb(getAt(t, s.p))); };
  const save = t => { localStorage.setItem(KEY, JSON.stringify(t)); fire(); };
  window.addEventListener('storage', e => { if (e.key === KEY) fire(); });
  const tabId = sessionStorage.getItem('ev35demo:uid') || `demo_${Math.random().toString(36).slice(2, 8)}`;
  sessionStorage.setItem('ev35demo:uid', tabId);
  return {
    async signIn() { return tabId; },
    async set(p, v) { const t = load(); setAt(t, p, v); save(t); },
    async update(p, v) { const t = load(); for (const [k, x] of Object.entries(v)) setAt(t, `${p}/${k}`, x); save(t); },
    async remove(p) { const t = load(); setAt(t, p, null); save(t); },
    async get(p) { return getAt(load(), p); },
    watch(p, cb) { const s = { p, cb }; subs.add(s); cb(getAt(load(), p)); return () => subs.delete(s); },
    presence(p, value) {
      this.set(p, value);
      window.addEventListener('pagehide', () => { const t = load(); setAt(t, p, null); localStorage.setItem(KEY, JSON.stringify(t)); });
      return () => {};
    },
    now: () => Date.now(),
    reset() { localStorage.removeItem(KEY); fire(); }
  };
}

export async function init() {
  if (backend) return backend;
  backend = DEMO ? demoBackend() : await firebaseBackend();
  return backend;
}
export const be = () => backend;

/** 쓰기 → 서버 확인 → 같은 경로 재조회로 값 일치 확인. 던지지 않고 { ok, error } */
export async function safeWrite(path, value, { mode = 'set', verify = true, timeout = ACK_TIMEOUT } = {}) {
  try {
    await withTimeout(mode === 'update' ? backend.update(path, value) : backend.set(path, value), timeout);
    if (verify) {
      const back = mode === 'update'
        ? Object.fromEntries(await Promise.all(Object.keys(value).map(async k => [k, await backend.get(`${path}/${k}`)])))
        : await backend.get(path);
      const sent = mode === 'update' ? value : value;
      // 서버 시각(at)은 보낸 값과 다르므로 비교에서 뺀다
      const strip = o => (o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'at')) : o);
      if (!same(strip(back), strip(sent))) throw Object.assign(new Error('mismatch'), { code: 'VERIFY_MISMATCH' });
    }
    return { ok: true, error: null };
  } catch (e) {
    return { ok: false, error: errorCode(e) };
  }
}

export const onConnection = cb => DEMO ? (cb(navigator.onLine), () => {}) : backend.watch('.info/connected', v => cb(v === true));

/** 링크에 ?demo 를 이어 붙인다 */
export const withDemo = url => (DEMO ? `${url}${url.includes('?') ? '&' : '?'}demo` : url);
