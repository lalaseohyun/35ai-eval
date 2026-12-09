// rater.js — ① 교육생 휴대폰 (즐거운 상호피드백 시간)
//   이름 입장 (발표 순서는 입구 아이패드 /draw/ 에서 뽑는다) → 진행자가 발표자 이름을 누르면 그 사람 채점표가 바로 열린다
//   채점은 "전체 발표 종료" 전까지 열려 있다. 놓친 발표는 위쪽 “아직 안 낸 채점”에서 이어서 낸다.
import { init, safeWrite, onConnection, P, DEMO } from './db.js';
import { ITEMS, DEFAULT_SCORE, EVENT } from './config.js';
import { h, mount, store, ball, projLine } from './ui.js';
import { buildRoster, matchRoster, drawState } from './roster.js';

const root = document.getElementById('app');
const S = { join: null, uid: null, me: null, session: null, presenters: null, draw: {}, online: false, submitting: false, error: null, viewKey: '', manual: null, edit: null, mine: false, mineVals: {} };
const K = { me: () => `ev35:me:${S.uid}`, sub: () => `ev35:sub:${S.uid}`, draft: pid => `ev35:draft:${S.uid}:${pid}`, cheer: pid => `ev35:cheer:${S.uid}:${pid}`, sent: pid => `ev35:sent:${S.uid}:${pid}` };
let be;

const submittedSet = () => new Set(store.get(K.sub(), []));
const markSubmitted = pid => store.set(K.sub(), [...submittedSet().add(pid)]);
const DS = () => drawState(S.presenters, S.draw);

function top() {
  return h('div', { class: 'ph-top' },
    h('img', { class: 'ph-logo', src: new URL('../assets/xb-title-sm.png', import.meta.url).href, alt: 'AI 교육과정 성과공유회' }),
    h('span', { class: `conn${S.online ? ' on' : ''}` }, S.me ? S.me.name : (S.online ? '연결됨' : '연결 중')));
}

// ── 입장 ──────────────────────────────────────────────────
// 이름 입력 → 명단과 같으면 "○○ 님 맞으세요?" → 발표자면 본인 발표를 자동으로 연결
const roster = () => buildRoster(S.presenters);
const presenceOf = me => ({ name: me.name, self: me.selfPresenterId || null, rosterId: me.rosterId || null });

async function enter(entry, typed) {
  const me = entry
    ? { name: entry.name, rosterId: entry.id, selfPresenterId: entry.presenterId || null, joinedAt: Date.now() }
    : { name: typed, rosterId: null, selfPresenterId: null, joinedAt: Date.now() };
  S.join = { ...S.join, busy: true }; render(true);
  const res = await safeWrite(P(`raters/${S.uid}`), me);
  if (!res.ok) { S.join = { ...S.join, busy: false }; render(true); return toast(netMsg(res.error)); }
  S.me = me; S.join = { step: 'name' }; store.set(K.me(), me);
  startPresence();
  render(true);
}

function joinView() {
  const J = S.join || (S.join = { step: 'name' });
  const busyBtn = (label, cls, fn) => h('button', { class: `btn ${cls}`, disabled: J.busy, onclick: fn }, J.busy ? '입장 중…' : label);
  const sub = r => (r.presenterId ? '발표자' : [r.org, r.role || '참관'].filter(Boolean).join(' '));

  if (J.step === 'confirm') {
    const r = J.cand, n = r.presenterId && DS().by[r.presenterId];
    return [top(), h('div', { class: 'join' },
      h('h1', {}, h('span', { class: 'hl' }, r.name), ' 님 맞으세요?'),
      r.presenterId ? projLine(S.presenters?.[r.presenterId]?.title, 'pj-line') : null,
      h('p', {}, r.presenterId
        ? ['오늘 발표자시군요. ', n ? `발표 순서는 ${n}번이에요.` : '발표 순서는 입구 아이패드에서 뽑아 주세요.']
        : sub(r))),
      busyBtn('네, 입장할게요', 'main', () => enter(r)),
      h('button', { class: 'btn ghost', disabled: J.busy, onclick: () => { S.join = { step: 'unknown', typed: J.typed }; render(true); } }, '아니에요')];
  }
  if (J.step === 'pick') {
    return [top(), h('div', { class: 'join' },
      h('h1', {}, '어느 분이세요?'),
      ...J.cands.map(r => h('button', { class: 'btn sub', disabled: J.busy, onclick: () => enter(r) }, `${r.name} · ${sub(r)}`)),
      h('button', { class: 'btn ghost', onclick: () => { S.join = { step: 'unknown', typed: J.typed }; render(true); } }, '여기에 없어요'))];
  }
  if (J.step === 'unknown') {
    const sel = h('select', { class: 'field' }, h('option', { value: '' }, '명단에서 고르기'),
      roster().map(r => h('option', { value: r.id }, `${r.name} · ${sub(r)}`)));
    return [top(), h('div', { class: 'join' },
      h('h1', {}, '명단에 없는 이름이에요'),
      h('p', {}, '오늘 발표자나 참관 평가자라면 명단에서 골라 주세요.', h('br'), '아니면 입력한 이름 그대로 들어가도 됩니다.'),
      sel,
      busyBtn('고른 이름으로 입장', 'sub', () => { const r = roster().find(x => x.id === sel.value); if (!r) return toast('명단에서 골라 주세요'); enter(r); })),
      busyBtn(`“${J.typed}” 그대로 입장`, 'main', () => enter(null, J.typed)),
      h('button', { class: 'btn ghost', onclick: () => { S.join = { step: 'name', typed: J.typed }; render(true); } }, '이름 다시 쓰기')];
  }
  const name = h('input', { class: 'field', placeholder: '이름', maxLength: 20, autocomplete: 'name', value: J.typed || S.me?.name || '' });
  const btn = h('button', { class: 'btn main', onclick: () => {
    const n = name.value.trim();
    if (!n) { name.focus(); return toast('이름을 적어 주세요'); }
    const m = matchRoster(roster(), n);
    S.join = m.length === 1 ? { step: 'confirm', typed: n, cand: m[0] } : m.length > 1 ? { step: 'pick', typed: n, cands: m } : { step: 'unknown', typed: n };
    render(true);
  } }, '입장하기');
  name.addEventListener('keydown', e => { if (e.key === 'Enter') btn.click(); });
  return [top(), h('div', { class: 'join' },
    h('h1', {}, '즐거운 ', h('span', { class: 'hl' }, '상호피드백'), ' 시간'),
    h('p', {}, '본인의 이름을 적어 주세요.', h('br'), '발표가 바뀔 때마다 화면이 바뀝니다.'),
    name),
    h('div', { class: 'hint' }, '와이파이를 끄고 데이터로 접속해 주세요'),
    btn];
}

// ── 대기·안내 화면 ───────────────────────────────────────
const msgView = (title, body, icon = h('div', { class: 'pulse' }), extra = null) => [top(), h('div', { class: 'center' }, icon, h('h2', {}, title), h('p', {}, ...body), extra)];

// 열린 발표 중 아직 안 낸 것 (내 발표 · 평가 제외 · 지금 보고 있는 것 빼고), 발표 순서대로
function pending(except) {
  const ds = DS(), sub = submittedSet();
  return Object.keys(S.session?.opened || {})
    .filter(pid => S.presenters?.[pid] && S.presenters[pid].scored !== false && pid !== S.me?.selfPresenterId && pid !== except && !sub.has(pid))
    .sort((a, b) => (ds.by[a] ?? 99) - (ds.by[b] ?? 99));
}
function chips(except) {
  const list = pending(except), mine = mineList();
  if (!list.length && !mine.length) return null;
  return h('div', { class: 'catch' },
    list.length ? [h('div', { class: 'catch-h' }, '아직 안 낸 채점'),
      h('div', { class: 'catch-row' }, list.map(pid => h('button', { class: 'chip', onclick: () => { S.manual = pid; S.error = null; render(true); } }, S.presenters[pid].name)))] : null,
    mine.length ? h('button', { class: `mine-link${list.length ? ' sep' : ''}`, onclick: openMine }, `내가 낸 점수 보기·고치기 (${mine.length})`, h('span', {}, '›')) : null);
}

// ── 낸 점수 고치기 (전체 발표 종료 전까지) ─────────────────────
// 열린 발표 중 내가 이미 낸 것, 발표 순서대로
function mineList() {
  if (S.session?.phase !== 'live') return [];
  const ds = DS(), sub = submittedSet();
  return Object.keys(S.session?.opened || {})
    .filter(pid => S.presenters?.[pid] && S.presenters[pid].scored !== false && pid !== S.me?.selfPresenterId && sub.has(pid))
    .sort((a, b) => (ds.by[a] ?? 99) - (ds.by[b] ?? 99));
}
const sumOf = v => ITEMS.reduce((a, i) => a + (Number(v?.[i.key]) || 0), 0);
async function openMine() {
  S.mine = true; S.edit = null; S.error = null; render(true);
  const need = mineList().filter(pid => !S.mineVals[pid]);
  await Promise.all(need.map(async pid => { const v = await be.get(P(`scores/${pid}/${S.uid}`)).catch(() => null); if (v) S.mineVals[pid] = v; }));
  if (need.length) render(true);
}
async function openEdit(pid) {
  S.error = null;
  const v = await be.get(P(`scores/${pid}/${S.uid}`)).catch(() => null);
  if (!v) return toast('저장된 점수를 불러오지 못했어요. 다시 눌러 주세요.');
  S.mineVals[pid] = v;
  store.set(K.draft(pid), { ...Object.fromEntries(ITEMS.map(i => [i.key, Number(v[i.key]) || DEFAULT_SCORE])), comment: v.comment || '' });
  S.edit = pid; S.mine = false; render(true);
}
const closeEdit = () => { if (S.edit) store.del(K.draft(S.edit)); S.edit = null; S.error = null; render(true); };
function mineView() {
  const ds = DS(), list = mineList();
  return [top(), h('div', { class: 'mine' },
    h('h2', {}, '내가 낸 점수'),
    h('p', { class: 'mine-sub' }, '누르면 고칠 수 있어요 · 전체 발표가 끝나기 전까지'),
    list.length ? list.map(pid => {
      const p = S.presenters[pid], v = S.mineVals[pid], n = ds.by[pid];
      return h('button', { class: 'card mrow', onclick: () => openEdit(pid) },
        n ? ball(n, 'sm') : h('span', { class: 'mr-nb' }, '–'),
        h('span', { class: 'mr-t' }, h('b', {}, p.name), p.title ? h('small', {}, `프로젝트명 : ${p.title}`) : null),
        h('span', { class: 'mr-s' }, v ? h('b', {}, String(sumOf(v))) : '…', v ? h('small', {}, '점') : null),
        h('span', { class: 'mr-go' }, '고치기'));
    }) : h('p', { class: 'mine-sub' }, '아직 낸 점수가 없어요'),
    h('button', { class: 'btn sub', onclick: () => { S.mine = false; render(true); } }, '← 돌아가기'))];
}

// ── 응원 한마디 (멘티미터 open ended 처럼: 몇 번이든 보내면 앞 화면에 카드로 뜬다) ──
function cheerBox(pid) {
  const p = S.presenters?.[pid];
  if (!p || pid === S.me?.selfPresenterId) return null;
  const ta = h('textarea', { class: 'field ch-in', rows: 3, maxLength: 100, placeholder: '응원 메시지를 적어 주세요', value: store.get(K.cheer(pid), '') });
  const cnt = h('span', { class: 'ch-n' }, `${ta.value.length} / 100`);
  const sent = h('span', { class: 'ch-sent' });
  const paint = () => { const n = store.get(K.sent(pid), 0); sent.textContent = n ? `보낸 응원 ${n}개` : ''; };
  const btn = h('button', { class: 'btn main ch-send', onclick: () => sendCheer(pid, ta, btn, cnt, paint) }, '보내기');
  ta.addEventListener('input', () => { store.set(K.cheer(pid), ta.value); cnt.textContent = `${ta.value.length} / 100`; });
  paint();
  return h('div', { class: 'card cheer' },
    h('div', { class: 'ch-q' }, h('b', {}, p.name), ' 님께 응원 한마디'),
    ta, h('div', { class: 'ch-row' }, cnt, sent), btn);
}
async function sendCheer(pid, ta, btn, cnt, paint) {
  const text = ta.value.replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!text) { ta.focus(); return toast('응원 메시지를 적어 주세요'); }
  btn.disabled = true; btn.textContent = '보내는 중…';
  const cid = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}_${String(S.uid).slice(0, 6)}`;
  const res = await safeWrite(P(`cheers/${pid}/${cid}`), { uid: S.uid, text, at: be.now() });
  btn.disabled = false; btn.textContent = '보내기';
  if (res.ok) {
    ta.value = ''; store.del(K.cheer(pid)); cnt.textContent = '0 / 100';
    store.set(K.sent(pid), store.get(K.sent(pid), 0) + 1); paint();
    toast('응원을 보냈어요');
  } else toast(res.error === 'PERMISSION_DENIED' ? '지금은 응원을 보낼 수 없어요' : netMsg(res.error));
}

// ── 채점 ──────────────────────────────────────────────────
function scoreView(pid, p, isCurrent, edit = false) {
  const draft = store.get(K.draft(pid), null) || Object.fromEntries(ITEMS.map(i => [i.key, DEFAULT_SCORE]));
  const totalEl = h('span', { class: 'n' });
  const save = () => store.set(K.draft(pid), draft);
  const setTotal = () => { totalEl.replaceChildren(String(ITEMS.reduce((a, i) => a + draft[i.key], 0)), h('small', {}, ' / 40')); };
  setTotal();
  const items = ITEMS.map(it => {
    const em = h('em', {}, String(draft[it.key]));
    const r = h('input', { type: 'range', min: 1, max: 10, step: 1, value: draft[it.key], 'aria-label': it.label });
    const paint = () => r.style.setProperty('--p', `${((draft[it.key] - 1) / 9) * 100}%`);
    paint();
    r.addEventListener('input', () => { draft[it.key] = Number(r.value); em.textContent = r.value; paint(); setTotal(); save(); });
    return h('div', { class: 'card it' }, h('div', { class: 'h' }, h('b', {}, it.label), em), h('p', {}, it.desc), r,
      h('div', { class: 'ticks' }, ...Array.from({ length: 10 }, (_, i) => h('span', {}, String(i + 1)))));
  });
  const n = DS().by[pid];
  const curName = S.presenters?.[S.session?.currentPresenterId]?.name;
  const now = curName && S.session?.currentPresenterId !== pid ? ` · 지금은 ${curName} 님 발표 중` : '';
  return [top(),
    edit ? null : chips(pid),
    h('div', { class: `who${edit ? ' editing' : ''}` },
      h('div', { class: 'lab' }, n ? ball(n, 'sm') : null, edit ? h('b', { class: 'hl' }, '점수 고치기') : null, edit ? now : isCurrent ? '지금 발표' : `놓친 채점${now}`),
      h('div', { class: 'name' }, p.name), projLine(p.title, 'title'),
      edit ? h('button', { class: 'linkbtn', style: { padding: '6px 0' }, onclick: closeEdit }, '← 고치지 않고 돌아가기')
        : !isCurrent && h('button', { class: 'linkbtn', style: { padding: '6px 0' }, onclick: () => { S.manual = null; render(true); } }, '← 지금 발표로 돌아가기')),
    isCurrent && !edit ? cheerBox(pid) : null,
    h('div', { class: 'card total' }, h('span', { style: { color: 'var(--text-dim)', fontSize: '14px' } }, '합계'), totalEl),
    h('div', { class: 'items' }, items),
    h('div', { class: 'submitbar' },
      S.error ? h('div', { class: 'hint', style: { color: '#ffb0b0' } }, S.error) : h('div', { class: 'hint' }, edit ? '고친 점수로 바뀝니다 · 전체 발표 종료 전까지 고칠 수 있어요' : '시간 제한 없음 · 낸 뒤에도 발표 종료 전까지 고칠 수 있어요'),
      h('button', { class: 'btn main', disabled: S.submitting, onclick: () => submit(pid, draft, edit) }, S.submitting ? '보내는 중…' : edit ? '고친 점수 저장' : '제출하기'))];
}

async function submit(pid, draft, edit = false) {
  if (S.submitting) return;
  S.submitting = true; S.error = null; render(true);
  const val = Object.fromEntries(ITEMS.map(i => [i.key, draft[i.key]]));
  const c = (draft.comment || '').trim().slice(0, 100);   // 예전 방식 코멘트가 있으면 고칠 때도 그대로
  if (c) val.comment = c;
  val.at = be.now();
  const res = await safeWrite(P(`scores/${pid}/${S.uid}`), val);
  S.submitting = false;
  if (res.ok) {
    markSubmitted(pid); store.del(K.draft(pid)); S.mineVals[pid] = { ...val, at: Date.now() };
    if (S.manual === pid) S.manual = null;
    if (edit) { S.edit = null; toast(`${S.presenters?.[pid]?.name || ''} 님 점수를 고쳤어요 (${sumOf(val)}점)`); }
  }
  else if (res.error === 'PERMISSION_DENIED' && edit) S.error = '채점이 닫혀 고칠 수 없어요.';
  else if (res.error === 'PERMISSION_DENIED') {
    // 이미 냈거나(다른 탭) 채점이 닫혔다
    const mine = await be.get(P(`scores/${pid}/${S.uid}`)).catch(() => null);
    if (mine) { markSubmitted(pid); if (S.manual === pid) S.manual = null; }
    else S.error = '채점이 닫혀 제출되지 않았어요.';
  } else S.error = netMsg(res.error);
  render(true);
}

const netMsg = code => code === 'TIMEOUT' ? '신호가 약해요. 잠시 뒤 다시 눌러 주세요.' : code === 'PERMISSION_DENIED' ? '권한이 없어요. 새로고침해 주세요.' : `전송 실패 (${code}). 다시 눌러 주세요.`;

function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 2600);
}

// ── 화면 고르기 ──────────────────────────────────────────
function render(force = false) {
  if (!S.presenters && !S.session) return mount(root, h('div', { class: 'ph' }, msgView('불러오는 중…', [''])));
  let key, view;
  const s = S.session || {}, phase = s.phase || 'waiting', cur = s.currentPresenterId;
  const ds = DS(), myPid = S.me?.selfPresenterId, myN = myPid && ds.by[myPid];
  if (S.manual && !pending().includes(S.manual)) S.manual = null;
  if (S.edit && !mineList().includes(S.edit)) { store.del(K.draft(S.edit)); S.edit = null; }
  if (S.mine && phase !== 'live') S.mine = false;
  const pid = S.manual || cur, p = pid && S.presenters?.[pid];
  const sub = submittedSet();
  const pend = () => pending(pid).join(',');
  if (!S.me) { key = `join|${S.join?.step || 'name'}`; view = joinView; }
  else if (phase === 'closed') { key = 'closed'; view = () => msgView('수고하셨습니다', ['모든 발표가 끝났어요.', h('br'), '잠시 후 시상이 있습니다.'], h('div', { class: 'big-check' }, '✓')); }
  else if (phase === 'result') { key = 'result'; view = () => msgView('시상 중입니다', ['앞 화면을 봐 주세요 🎉'], h('div', { class: 'big-check' }, '★')); }
  else if (phase === 'live' && S.edit) { key = `edit|${S.edit}|${S.submitting}|${S.error}|${cur}`; view = () => scoreView(S.edit, S.presenters[S.edit], false, true); }
  else if (phase === 'live' && S.mine) { key = `mine|${mineList().join(',')}|${Object.keys(S.mineVals).length}`; view = mineView; }
  else if (phase === 'live' && p) {
    if (pid === myPid) { key = `self|${pid}|${pend()}|${mineList().length}`; view = () => msgView('발표 중입니다', ['지금은 내 발표 차례예요.', h('br'), '본인 발표는 채점하지 않습니다.'], undefined, chips(pid)); }
    else if (p.scored === false) { key = `ex|${pid}|${pend()}|${mineList().length}`; view = () => msgView('발표 중입니다', [`${p.name} 님 발표`, h('br'), '이 발표는 채점하지 않습니다.'], undefined, [cheerBox(pid), chips(pid)]); }
    else if (sub.has(pid)) { key = `done|${pid}|${pend()}|${mineList().length}`; view = () => msgView('제출 완료', [`${p.name} 님 채점이 저장됐어요.`, h('br'), '다음 발표가 시작되면 자동으로 열려요.'], h('div', { class: 'big-check' }, '✓'),
      [cheerBox(pid), h('button', { class: 'btn sub fix-now', onclick: () => openEdit(pid) }, '방금 낸 점수 고치기'), chips(pid)]); }
    else { key = `score|${pid}|${!!S.manual}|${S.submitting}|${S.error}|${pend()}|${mineList().length}`; view = () => scoreView(pid, p, !S.manual); }
  }
  else {
    const drawn = ds.N - ds.free.length;
    key = `wait|${myN}|${drawn}`;
    view = () => msgView(myN ? `내 발표 순서 ${myN}번` : '곧 시작합니다',
      ['발표가 시작되면 채점표가 자동으로 열립니다.', h('br'),
        h('span', { class: 'dim' }, myPid && !myN ? '발표 순서는 입구 아이패드에서 뽑아 주세요' : `발표 순서 추첨 ${drawn} / ${ds.N}`)],
      myN ? h('div', { class: 'my-ord' }, ball(myN)) : undefined);
  }
  if (!force && key === S.viewKey) return; // 같은 화면이면 다시 그리지 않는다 (슬라이더·입력 보호)
  S.viewKey = key;
  const nodes = view();
  if (S.me && !key.startsWith('join')) nodes.push(h('div', { style: { textAlign: 'center' } }, h('button', { class: 'linkbtn', onclick: () => { S.me = null; S.join = { step: 'name' }; store.del(K.me()); render(true); } }, '이름 바꾸기')));
  mount(root, h('div', { class: 'ph' }, nodes));
  window.scrollTo(0, 0);
}

// 다른 기기·탭에서 이미 낸 채점을 서버에서 확인 (발표마다 한 번)
const checked = new Set();
async function syncSubmitted() {
  if (!S.me) return;
  const sub = submittedSet();
  const ids = Object.keys(S.session?.opened || {}).filter(pid => !sub.has(pid) && !checked.has(pid));
  await Promise.all(ids.map(async pid => {
    checked.add(pid);
    const mine = await be.get(P(`scores/${pid}/${S.uid}`)).catch(() => { checked.delete(pid); return null; });
    if (mine) markSubmitted(pid);
  }));
}

let presOff = null;
function startPresence() { presOff?.(); presOff = be.presence(P(`presence/${S.uid}`), presenceOf(S.me)); }
function leave() {
  presOff?.(); presOff = null;
  be.remove(P(`presence/${S.uid}`)).catch(() => {});
  for (const pid of Object.keys(S.presenters || {})) { store.del(K.draft(pid)); store.del(K.cheer(pid)); store.del(K.sent(pid)); }
  store.del(K.me()); store.del(K.sub()); checked.clear();
  S.me = null; S.join = { step: 'name' }; S.edit = null; S.manual = null; S.mine = false; S.mineVals = {}; S.error = null;
  render(true);
}

async function main() {
  if (DEMO) document.body.append(h('div', { class: 'demo-badge' }, 'DEMO'));
  render();
  try { be = await init(); S.uid = await be.signIn(); }
  catch (e) { return mount(root, h('div', { class: 'ph' }, msgView('접속할 수 없어요', ['와이파이를 끄고 데이터로 다시 열어 주세요.', h('br'), String(e?.code || e?.message || e)]))); }
  S.me = store.get(K.me(), null);
  if (!S.me) {   // 같은 기기에서 저장소가 지워졌을 때 서버의 내 정보로 복구
    const r = await be.get(P(`raters/${S.uid}`)).catch(() => null);
    if (r?.name) { S.me = r; store.set(K.me(), r); }
  }
  if (S.me) startPresence();
  // 진행자가 “전체 초기화”나 “내보내기”로 내 입장 기록을 지우면 처음 입장 화면으로 돌아간다
  be.watch(P(`raters/${S.uid}`), v => {
    if (v || !S.me) return;
    leave();
  }, () => {});
  onConnection(on => { S.online = on; document.querySelector('.ph-top .conn')?.classList.toggle('on', on); });
  const fail = e => mount(root, h('div', { class: 'ph' }, msgView('아직 열리지 않았어요', ['진행자에게 알려 주세요.', h('br'), String(e?.code || e?.message || e)])));
  be.watch(P('presenters'), v => { S.presenters = v || {}; render(); }, fail);
  be.watch(P('draw'), v => { S.draw = v || {}; render(); }, () => {});
  let lastCur = null;
  be.watch(P('session'), async v => {
    S.session = v || {};
    // 진행자가 다음 발표자를 누르면 놓친 채점 보던 것도 접고 지금 발표로 간다
    if (S.session.currentPresenterId !== lastCur) { lastCur = S.session.currentPresenterId; S.manual = null; S.error = null; }
    await syncSubmitted();
    render();
  }, fail);
}
main();
document.title = `즐거운 상호피드백 시간 · ${EVENT.title}`;
