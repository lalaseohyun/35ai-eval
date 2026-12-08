// host.js — ② 진행자 콘솔 (노트북. 빔에 띄우지 않는다)
import { init, safeWrite, onConnection, P, DEMO, withDemo } from './db.js';
import { SEED_PRESENTERS, AWARDS, REVEAL_ORDER, ITEMS } from './config.js';
import { aggregate, pickWinners, fmt } from './score.js';
import { h, aiMark, mount } from './ui.js';

const root = document.getElementById('app');
const S = {
  uid: null, authed: false, online: false,
  session: {}, presenters: {}, raters: {}, scores: {}, presence: {},
  selected: null, showAgg: false, awards: null, overrides: {}, editing: false
};
let be;

const phaseOf = () => S.session?.phase || 'waiting';
const cur = () => S.session?.currentPresenterId || null;
const locked = pid => !!S.session?.locked?.[pid];
const sortedPresenters = () => Object.entries(S.presenters || {}).sort((a, b) => (a[1].order ?? 99) - (b[1].order ?? 99));
const subCount = pid => Object.keys(S.scores?.[pid] || {}).length;
const onlineRaters = () => Object.entries(S.presence || {});
const expectedFor = pid => onlineRaters().filter(([, v]) => v?.self !== pid).length;

function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3000);
}
async function write(path, value, mode = 'set') {
  const res = await safeWrite(P(path), value, { mode });
  if (!res.ok) toast(`저장 실패: ${res.error}`);
  return res.ok;
}
const setSession = patch => write('session', patch, 'update');

// ── 진행 동작 ─────────────────────────────────────────────
async function startPresenter(pid) {
  const p = S.presenters[pid];
  if (['presenting', 'scoring'].includes(phaseOf()) && cur() && cur() !== pid) {
    return toast(`지금 ${S.presenters[cur()]?.name} 님 발표가 진행 중입니다. 먼저 “채점 마감”을 눌러 주세요.`);
  }
  if (locked(pid) && !confirm(`${p.name} 님은 이미 진행하고 잠근 발표입니다.\n다시 열까요? (이미 낸 사람은 다시 낼 수 없습니다)`)) return;
  if (await setSession({ phase: 'presenting', currentPresenterId: pid, [`locked/${pid}`]: null })) S.selected = pid;
}
const openScoring = () => setSession({ phase: 'scoring' });
async function closeCurrent() {
  const pid = cur(); if (!pid) return;
  const p = S.presenters[pid];
  const missing = p.scored === false ? 0 : Math.max(0, expectedFor(pid) - subCount(pid));
  const msg = p.scored === false
    ? `${p.name} 님 발표를 마칠까요?`
    : `${p.name} 님 채점을 마감하고 잠글까요?\n\n제출 ${subCount(pid)}명${missing ? ` · 미제출 ${missing}명은 무효 처리됩니다` : ''}\n잠근 뒤에는 수정할 수 없습니다.`;
  if (!confirm(msg)) return;
  if (await setSession({ phase: 'waiting', currentPresenterId: null, [`locked/${pid}`]: true, progress: null })) S.selected = null;
}
async function endAll() {
  if (cur()) return toast('진행 중인 발표를 먼저 마감해 주세요.');
  if (confirm('전체 발표를 종료할까요? 교육생 화면에 “수고하셨습니다”가 뜹니다.')) setSession({ phase: 'closed' });
}

// ── 시상 ──────────────────────────────────────────────────
function computeAwards() {
  const rows = aggregate(S.presenters, S.scores, S.raters);
  S.awards = { rows, picks: pickWinners(rows, S.overrides) };
}
function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
async function publishResult() {
  computeAwards();
  const ties = S.awards.picks.filter(p => p.tie && !p.overridden);
  if (ties.length && !confirm(`동점이 정리되지 않은 상이 있습니다: ${ties.map(t => t.label).join(', ')}\n지금 순서(명단 번호 순)대로 게시할까요?`)) return;
  const byKey = Object.fromEntries(S.awards.picks.map(p => [p.key, p]));
  const reveal = REVEAL_ORDER.map(k => {
    const a = AWARDS.find(x => x.key === k), pick = byKey[k];
    return {
      key: k, label: a.label, meaning: a.meaning, prize: a.prize,
      winners: pick.winners.map(r => ({ name: r.name, title: r.title, comments: a.count === 1 ? shuffle(r.comments).slice(0, 3) : [] }))
    };
  });
  if (!confirm('결과 화면에 시상 순서를 게시하고 시상 모드로 바꿀까요?\n(점수는 게시되지 않습니다)')) return;
  if (await setSession({ phase: 'result', reveal, resultStep: 0 })) toast('게시했습니다. “다음 상 공개”로 한 상씩 넘기세요.');
}
const stepResult = d => {
  const n = (S.session?.reveal || []).length;
  setSession({ resultStep: Math.max(0, Math.min(n, (S.session?.resultStep || 0) + d)) });
};

function downloadCSV() {
  const rows = aggregate(S.presenters, S.scores, S.raters);
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['구분', '발표자', '제목', '평가자', ...ITEMS.map(i => i.label), '합계', '코멘트'].map(esc).join(',')];
  for (const [pid, p] of sortedPresenters()) {
    for (const [uid, s] of Object.entries(S.scores?.[pid] || {})) {
      const sum = ITEMS.reduce((a, i) => a + (s[i.key] || 0), 0);
      lines.push(['원점수', p.name, p.title, S.raters?.[uid]?.name || uid, ...ITEMS.map(i => s[i.key]), sum, s.comment || ''].map(esc).join(','));
    }
  }
  lines.push('');
  lines.push(['구분', '발표자', '제목', '평가자 수', ...ITEMS.map(i => `${i.label} 평균`), '종합(40)', '창의구현상 점수', '가치발견상 점수'].map(esc).join(','));
  for (const r of rows) lines.push(['집계', r.name, r.title, r.n, ...ITEMS.map(i => fmt(r.avg[i.key], 3)), fmt(r.total, 3), fmt(r.creativityScore, 3), fmt(r.valueScore, 3)].map(esc).join(','));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `성과공유회_평가_${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}.csv` });
  document.body.append(a); a.click(); a.remove();
}

async function resetAll() {
  const v = prompt('모든 점수·평가자·진행 상태를 지웁니다. 되돌릴 수 없습니다.\n계속하려면 “초기화”라고 입력하세요.');
  if (v !== '초기화') return;
  const ok = await write('', { presenters: S.presenters || SEED_PRESENTERS, session: { phase: 'waiting' } }, 'set');
  if (ok) { S.awards = null; S.overrides = {}; S.selected = null; toast('초기화했습니다. 교육생은 다시 입장해야 합니다.'); }
}

// ── 화면 ──────────────────────────────────────────────────
const PHASES = [['waiting', '대기'], ['presenting', '발표 중'], ['scoring', '채점 중'], ['closed', '종료'], ['result', '시상']];

function header() {
  return h('div', { class: 'host-top' },
    aiMark('성과공유회 · 진행자'),
    h('span', { class: 'phase' }, PHASES.map(([k, l]) => h('span', { class: phaseOf() === k ? 'on' : '' }, l))),
    h('span', { class: `conn${S.online ? ' on' : ''}` }, S.online ? '연결됨' : '연결 끊김'),
    h('a', { href: withDemo('../result/'), target: '_blank', style: { color: 'var(--text-dim)', fontSize: '13px' } }, '결과 화면 열기 ↗'));
}

function listCol() {
  return h('div', { class: 'col' },
    h('h3', {}, '발표자 명단 · 눌러서 선택', h('button', { onclick: () => { S.editing = true; render(); } }, '명단 수정')),
    h('div', { class: 'plist' }, sortedPresenters().map(([pid, p]) => {
      const now = cur() === pid;
      const cls = ['pl', now && 'now', locked(pid) && 'done', S.selected === pid && 'sel', p.scored === false && 'ex'].filter(Boolean).join(' ');
      const s = p.scored === false ? '평가 제외' : (subCount(pid) || now || locked(pid)) ? `${locked(pid) ? '🔒 ' : ''}${subCount(pid)}명` : '—';
      return h('button', { class: cls, onclick: () => { S.selected = pid; render(); } },
        h('div', {}, p.name, h('small', {}, p.title)), h('span', { class: 's' }, s));
    })));
}

function midCol() {
  const ph = phaseOf(), pid = cur(), p = pid && S.presenters[pid];
  const sel = S.selected && S.presenters[S.selected];
  const inProgress = ['presenting', 'scoring'].includes(ph) && p;
  const show = inProgress ? p : sel;
  const showPid = inProgress ? pid : S.selected;
  const excluded = show?.scored === false;
  const card = h('div', { class: 'card now-card' },
    h('div', { class: 'lab' }, inProgress ? (ph === 'scoring' ? '채점 중' : '발표 중') : show ? '선택됨 · 아직 시작 전' : '명단에서 발표자를 고르세요'),
    h('div', { class: 'nm' }, show ? show.name : '—'),
    h('div', { class: 'tt' }, show ? `${show.title} · ${show.track === '전문' ? '전문교육' : '범용교육'}${excluded ? ' · 평가 제외' : ''}` : ''));
  const ctrl = h('div', { class: 'ctrl' },
    h('button', { class: `btn ${!inProgress && sel ? 'main' : 'sub'}`, disabled: inProgress || !sel || ['closed', 'result'].includes(ph), onclick: () => startPresenter(S.selected) }, '① 발표 시작'),
    h('button', { class: `btn ${ph === 'presenting' && !excluded ? 'main' : 'sub'}`, disabled: ph !== 'presenting' || excluded, onclick: openScoring }, ph === 'scoring' ? '채점 열림 ✓' : '② 채점 열기'),
    h('button', { class: `btn ${ph === 'scoring' || (ph === 'presenting' && excluded) ? 'main' : 'sub'}`, disabled: !inProgress, onclick: closeCurrent }, excluded ? '③ 발표 종료' : '③ 채점 마감·잠금'));

  const nodes = [card, ctrl];
  if (inProgress && !excluded) {
    const n = subCount(pid), exp = expectedFor(pid);
    const done = new Set(Object.keys(S.scores?.[pid] || {}));
    const missing = onlineRaters().filter(([uid, v]) => v?.self !== pid && !done.has(uid)).map(([, v]) => v?.name || '?');
    nodes.push(h('div', { class: 'stat' },
      h('div', { class: 'card' }, h('div', { class: 'k' }, '제출'), h('div', { class: 'v' }, String(n), h('small', {}, ` / ${exp}명`)), h('div', { class: 'prog' }, h('i', { style: { width: `${exp ? Math.min(100, n / exp * 100) : 0}%` } }))),
      h('div', { class: 'card' }, h('div', { class: 'k' }, '접속 중'), h('div', { class: 'v' }, String(onlineRaters().length), h('small', {}, '명')), h('div', { class: 'note', style: { marginTop: '8px' } }, `입장 기록 ${Object.keys(S.raters || {}).length}명`))));
    nodes.push(h('div', { class: 'card', style: { padding: '14px 18px' } }, h('div', { class: 'note' },
      ph === 'presenting' ? '발표가 끝나면 “② 채점 열기”. 그 전에는 교육생이 점수만 매겨 두고 제출은 못 합니다.'
        : [missing.length ? ['아직 안 낸 사람 ', h('b', {}, missing.join(' · '))] : h('b', {}, '접속자 전원 제출 완료'), h('br'), '시간 제한 없음 — 거의 다 내면 “③ 채점 마감·잠금”. 미제출은 무효 처리됩니다.'])));
  } else if (inProgress && excluded) {
    nodes.push(h('div', { class: 'card', style: { padding: '14px 18px' } }, h('div', { class: 'note' }, '평가 제외 발표입니다. 휴대폰에는 “발표 중입니다”만 보입니다. 끝나면 “③ 발표 종료”.')));
  } else if (ph === 'closed' || ph === 'result') {
    nodes.push(h('div', { class: 'card', style: { padding: '14px 18px' } }, h('div', { class: 'note' }, ph === 'closed' ? '전체 발표 종료. 오른쪽에서 “수상자 산출” → 확인 → “결과 화면에 게시”.' : '시상 모드. 오른쪽 “다음 상 공개”로 한 상씩 넘깁니다.')));
  } else {
    nodes.push(h('div', { class: 'card', style: { padding: '14px 18px' } }, h('div', { class: 'note' },
      `접속 중 ${onlineRaters().length}명 · 진행 완료 ${Object.keys(S.session?.locked || {}).length} / ${sortedPresenters().length}`, h('br'),
      '제비뽑기로 불린 사람을 왼쪽 명단에서 고르고 “① 발표 시작”.')));
  }
  nodes.push(h('div', { class: 'row-btns', style: { marginTop: 'auto' } },
    h('button', { class: 'btn sub', disabled: ph === 'closed' || ph === 'result', onclick: endAll }, '전체 발표 종료'),
    h('button', { class: 'btn ghost', disabled: ph === 'waiting', onclick: () => { if (confirm('대기 상태로 돌릴까요? (점수·잠금은 그대로)')) setSession({ phase: 'waiting', currentPresenterId: null }); } }, '대기로 돌리기'),
    h('button', { class: 'btn danger', onclick: resetAll }, '전체 초기화')));
  return h('div', { class: 'mid' }, nodes);
}

function aggTable() {
  const rows = aggregate(S.presenters, S.scores, S.raters);
  return h('table', { class: 'agg' },
    h('tr', {}, h('th', {}, '이름'), h('th', {}, 'n'), ITEMS.map(i => h('th', {}, i.label.slice(0, 2))), h('th', {}, '종합')),
    rows.map(r => h('tr', {}, h('td', {}, r.name), h('td', {}, r.n), ITEMS.map(i => h('td', {}, fmt(r.avg[i.key], 1))), h('td', {}, h('b', {}, fmt(r.total, 2))))));
}

function awardsView() {
  if (!S.awards) return null;
  const fieldLabel = { innovationScore: '종합', creativityScore: '창의 가중', valueScore: '가치 가중', growthScore: '종합' };
  return h('div', { class: 'side' }, S.awards.picks.map(a => {
    const tieBox = a.tie && h('div', { class: 'tie' },
      `동점 ${fmt(a.tie.score)}점 — ${a.tie.candidates.length}명 중 ${a.tie.seats}명을 고르세요`, h('br'),
      a.tie.candidates.map(r => {
        const box = h('input', { type: 'checkbox', checked: a.winners.some(w => w.pid === r.pid), onchange: () => {
          const boxes = [...box.closest('.tie').querySelectorAll('input')];
          // 자리보다 많이 고르면 방금 누른 것 말고 먼저 골라져 있던 것을 푼다
          if (box.checked) for (const o of boxes) { if (boxes.filter(x => x.checked).length <= a.tie.seats) break; if (o !== box && o.checked) o.checked = false; }
          const chosen = boxes.filter(x => x.checked).map(x => x.value);
          if (chosen.length !== a.tie.seats) return;
          const fixed = a.winners.filter(w => !a.tie.candidates.some(c => c.pid === w.pid)).map(w => w.pid);
          S.overrides[a.key] = [...fixed, ...chosen]; computeAwards(); render();
        } });
        box.value = r.pid;
        return h('label', {}, box, r.name);
      }));
    return h('div', { class: 'card award-box' },
      h('h4', {}, a.label, h('small', {}, `${a.count}명 · ${fieldLabel[a.field]}`)),
      h('ol', {}, a.winners.map(w => h('li', {}, w.name, h('span', {}, `${fmt(w[a.field])} · ${w.n}명 평가`)))),
      tieBox);
  }));
}

function sideCol() {
  const ph = phaseOf(), step = S.session?.resultStep || 0, rev = S.session?.reveal || [];
  const nodes = [h('h3', {}, '집계', h('button', { onclick: () => { S.showAgg = !S.showAgg; render(); } }, S.showAgg ? '접기' : '펼치기'))];
  nodes.push(S.showAgg ? h('div', { class: 'card', style: { padding: '10px 12px' } }, aggTable()) : h('div', { class: 'card', style: { padding: '14px 16px' } }, h('div', { class: 'note' }, '진행 중에는 접어 두세요.')));
  nodes.push(h('div', { class: 'side', style: { marginTop: '14px' } },
    h('button', { class: 'btn sub', onclick: () => { if (ph !== 'closed' && ph !== 'result' && !confirm('아직 전체 발표 종료 전입니다. 그래도 산출할까요?')) return; S.overrides = {}; computeAwards(); render(); } }, '수상자 산출'),
    S.awards && h('button', { class: 'btn main', onclick: publishResult }, '결과 화면에 게시'),
    ph === 'result' && h('div', { class: 'row-btns' },
      h('button', { class: 'btn sub', disabled: step <= 0, onclick: () => stepResult(-1) }, '← 이전'),
      h('button', { class: 'btn main', disabled: step >= rev.length, onclick: () => stepResult(1) }, step >= rev.length ? '모두 공개됨' : `다음 상 공개 → (${rev[step]?.label || ''})`)),
    h('button', { class: 'btn ghost', onclick: downloadCSV }, 'CSV 내려받기')));
  const aw = awardsView();
  if (aw) nodes.push(h('div', { style: { marginTop: '14px' } }, aw));
  return h('div', { class: 'col' }, nodes);
}

function editDialog() {
  const rows = sortedPresenters().map(([pid, p]) => ({ pid, ...p }));
  const box = h('div', {});
  const draw = () => box.replaceChildren(...rows.map(r => {
    const n = h('input', { class: 'field', value: r.name, oninput: e => { r.name = e.target.value; } });
    const t = h('input', { class: 'field', value: r.title, oninput: e => { r.title = e.target.value; } });
    const c = h('label', { class: 'chk', style: { minHeight: '40px', fontSize: '12px' } }, h('input', { type: 'checkbox', checked: r.scored !== false, onchange: e => { r.scored = e.target.checked ? null : false; } }), '평가');
    return h('div', { class: 'editrow' }, n, t, c);
  }));
  draw();
  return h('div', { class: 'overlay' }, h('div', { class: 'card dialog', style: { width: 'min(720px,100%)', maxHeight: '90vh', overflow: 'auto' } },
    h('h2', {}, '명단 수정'),
    h('p', {}, '이름·제목 수정, 평가 제외 체크, 추가만 됩니다. 삭제 대신 “평가” 체크를 끄세요.'),
    box,
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn sub', onclick: () => { const i = rows.length + 1; rows.push({ pid: `p${String(i).padStart(2, '0')}_${Date.now() % 1000}`, order: i, name: '', title: '', track: '범용' }); draw(); } }, '+ 추가'),
      h('button', { class: 'btn ghost', onclick: () => { S.editing = false; render(); } }, '취소'),
      h('button', { class: 'btn main', onclick: async () => {
        const out = {};
        rows.filter(r => r.name.trim()).forEach((r, i) => {
          const { pid, ...rest } = r;
          out[pid] = { ...rest, name: r.name.trim(), title: r.title.trim(), order: r.order ?? i + 1, scored: r.scored === false ? false : null };
        });
        if (await write('presenters', out)) { S.editing = false; render(); toast('명단을 저장했습니다.'); }
      } }, '저장'))));
}

function loginView(err) {
  const inp = h('input', { class: 'field', type: 'password', placeholder: '진행자 암호', autocomplete: 'current-password' });
  const btn = h('button', { class: 'btn main', onclick: () => login(inp.value) }, '들어가기');
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') btn.click(); });
  setTimeout(() => inp.focus(), 50);
  return h('div', { class: 'overlay' }, h('div', { class: 'card dialog' },
    aiMark('성과공유회 · 진행자'),
    h('h2', {}, '진행자 암호'),
    h('p', {}, '김제 퀴즈 진행자 암호(Firebase 콘솔의 config/hostKey)와 같습니다.'),
    err && h('p', { style: { color: '#ffb0b0' } }, err), inp, btn));
}

function render() {
  if (!S.authed) return;
  const nodes = [header(), h('div', { class: 'host-grid' }, listCol(), midCol(), sideCol())];
  // 편집 창은 한 번 만들어 재사용한다 (실시간 갱신으로 다시 그려도 입력 중인 내용이 지워지지 않게)
  if (S.editing) nodes.push(S.editNode ||= editDialog()); else S.editNode = null;
  if (DEMO) nodes.push(h('div', { class: 'demo-badge' }, 'DEMO · 이 브라우저 안에서만 동작'));
  mount(root, nodes);
}

// 결과 화면용 제출 진행률 — 점수는 진행자만 읽을 수 있으므로 숫자만 session에 올린다
let lastProg = '';
function pushProgress() {
  const pid = cur(), p = pid && S.presenters[pid];
  const prog = (pid && p?.scored !== false && ['presenting', 'scoring'].includes(phaseOf())) ? { submitted: subCount(pid), expected: expectedFor(pid) } : null;
  const online = onlineRaters().length;
  const k = JSON.stringify([prog, online]);
  if (k === lastProg) return;
  lastProg = k;
  safeWrite(P('session'), { progress: prog, online }, { mode: 'update', verify: false });
}

let raf = 0;
const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { render(); pushProgress(); }); };

async function canRead() { try { await be.get(P('scores')); return true; } catch { return false; } }
async function login(key) {
  key = (key || '').trim(); if (!key) return;
  for (const v of [key, /^\d+$/.test(key) ? Number(key) : null].filter(x => x !== null)) {
    await safeWrite(`hosts/${S.uid}`, v, { verify: false });
    if (await canRead()) return start();
  }
  mount(root, loginView('암호가 맞지 않습니다.'));
}

async function start() {
  S.authed = true;
  if (!(await be.get(P('presenters')))) await write('presenters', SEED_PRESENTERS);
  if (!(await be.get(P('session')))) await write('session', { phase: 'waiting' });
  onConnection(on => { S.online = on; schedule(); });
  be.watch(P('session'), v => { S.session = v || {}; schedule(); });
  be.watch(P('presenters'), v => { S.presenters = v || {}; schedule(); });
  be.watch(P('raters'), v => { S.raters = v || {}; schedule(); });
  be.watch(P('scores'), v => { S.scores = v || {}; if (S.awards) computeAwards(); schedule(); });
  be.watch(P('presence'), v => { S.presence = v || {}; schedule(); });
  window.addEventListener('beforeunload', e => { if (['presenting', 'scoring'].includes(phaseOf())) { e.preventDefault(); e.returnValue = ''; } });
}

async function main() {
  mount(root, h('div', { class: 'overlay' }, h('div', { class: 'card dialog' }, h('p', {}, '연결 중…'))));
  try { be = await init(); S.uid = await be.signIn(); }
  catch (e) { return mount(root, h('div', { class: 'overlay' }, h('div', { class: 'card dialog' }, h('h2', {}, '연결 실패'), h('p', {}, String(e?.code || e?.message || e))))); }
  if (DEMO || await canRead()) return start();
  mount(root, loginView());
}
main();
