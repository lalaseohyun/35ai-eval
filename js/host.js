// host.js — ② 진행자 + 빔 한 화면. 노트북을 빔에 연결하고 이 화면을 띄운다.
//   무대(16:9)가 화면 전체. [운영] 패널의 발표 순서에서 이름을 누르거나 → 키를 누르면 그 발표가 시작되고 모든 휴대폰에 채점표가 열린다.
//   오른쪽 아래 버튼: 메인 / 심사기준 / QR / 운영 / 결과발표. 운영 패널이 열려 있을 때 무대를 누르면 닫힌다.
//   ?view 를 붙이면 조작 없는 보기 전용 (다른 모니터용)
import { init, safeWrite, onConnection, P, DEMO, withDemo } from './db.js';
import { SEED_PRESENTERS, AWARDS, REVEAL_ORDER, ITEMS, EVENT } from './config.js';
import { aggregate, pickWinners, fmt } from './score.js';
import { h, mount, ball } from './ui.js';
import { buildRoster, circles, drawState } from './roster.js';
import { createStage } from './stage.js?v=1209j';
import { claimSlot, releaseSlot } from './draw.js?v=1209d';

const VIEW = new URLSearchParams(location.search).has('view');
const app = document.getElementById('app');
const stageRoot = h('div', { class: 'stage-root' }), uiRoot = h('div', { class: 'ui-root' });
const S = {
  online: false, session: {}, presenters: {}, raters: {}, scores: {}, presence: {}, draw: null, cheers: {},
  panel: false, showAgg: false, awards: null, overrides: {}, editing: false, cmtSel: {}, cmtOpen: false
};
let be, stage;

const phaseOf = () => S.session?.phase || 'waiting';
const cur = () => S.session?.currentPresenterId || null;
const opened = pid => !!S.session?.opened?.[pid];
const DS = () => drawState(S.presenters, S.draw);
const sortedPresenters = () => Object.entries(S.presenters || {}).sort((a, b) => (a[1].order ?? 99) - (b[1].order ?? 99));
const subCount = pid => Object.keys(S.scores?.[pid] || {}).length;
// 제출 기대 인원 = 입장한 사람 중 그 발표의 발표자 본인을 뺀 수 (휴대폰이 잠겨 잠시 끊겨도 포함)
const expectedFor = pid => Object.values(S.raters || {}).filter(r => r?.name && r.selfPresenterId !== pid).length;
// 집계·시상은 뽑은 발표 순서를 순서로 쓴다 (같은 상 안 공개 순서 · 동점 기본 순서)
// 응원 한마디 (멘티미터 open ended): 들어온 순서대로 [id, {uid,text,at}]
const cheerList = pid => Object.entries(S.cheers?.[pid] || {}).filter(([, c]) => c?.text).sort((a, b) => (a[1].at || 0) - (b[1].at || 0) || (a[0] < b[0] ? -1 : 1));
// 발표 전 단계: 메인 → 심사기준 → QR 입장
const PRE = ['title', 'rules', 'waiting'];
// 지금 빔에 보이는 것: title | rules | qr | live | result  (session.screen 이 있으면 그게 먼저)
const beam = () => {
  const sc = S.session?.screen, ph = phaseOf(), v = sc || (ph === 'waiting' ? 'qr' : ph);
  return v === 'title' || v === 'rules' || v === 'qr' ? v : ph === 'result' ? 'result' : 'live';
};
const presOrdered = () => { const by = DS().by; return Object.fromEntries(Object.entries(S.presenters || {}).map(([pid, p]) => [pid, { ...p, order: by[pid] ?? 100 + (p.order ?? 0) }])); };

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

// ── 진행 ──────────────────────────────────────────────────
// 이름 한 번 누르면 끝. 채점 열기·마감 버튼은 없다. 채점은 “전체 발표 종료” 전까지 열린 발표 모두에 열려 있다.
async function startPresenter(pid) {
  if (!S.presenters[pid]) return;
  if (pid === cur() && phaseOf() === 'live') return;
  if (phaseOf() === 'closed' && !confirm('전체 발표를 종료한 뒤입니다. 발표를 다시 열까요?')) return;
  if (phaseOf() === 'result') return toast('시상 중에는 발표를 바꿀 수 없습니다. 운영 패널에서 시상 모드를 끄세요.');
  await setSession({ phase: 'live', currentPresenterId: pid, [`opened/${pid}`]: true, screen: null });
}
function stepPresenter(d) {
  const order = DS().order;
  if (!order.length) return;
  const i = order.indexOf(cur());
  const next = i < 0 ? (d > 0 ? order[0] : null) : order[i + d];
  if (next) startPresenter(next);
  else if (d > 0) { if (phaseOf() === 'live') endAll(); }   // 마지막 발표에서 → 는 전체 발표 종료
  else toast('첫 발표입니다');
}
async function endAll() {
  const pid = cur(), p = pid && S.presenters[pid];
  const left = DS().order.filter(x => !opened(x)).map(x => S.presenters[x].name);
  const lines = ['전체 발표를 종료할까요?', '휴대폰 채점이 모두 닫히고 “수고하셨습니다”가 뜹니다.'];
  if (p && p.scored !== false) lines.push('', `지금 발표 ${p.name} · 평가 제출 ${subCount(pid)} / ${expectedFor(pid)}명`);
  if (left.length) lines.push('', `아직 시작하지 않은 발표: ${left.join(', ')}`);
  if (!confirm(lines.join('\n'))) return;
  if (await setSession({ phase: 'closed', screen: null })) toast('전체 발표를 종료했습니다. 빔에 마무리 화면이 뜹니다.');
}
const reopen = () => setSession({ phase: 'live', screen: null });
const toWaiting = () => setSession({ phase: 'waiting', currentPresenterId: null, screen: null });
// 입장 전 첫 화면: 타이틀만 (추첨이 시작되면 발표 순서가 함께 뜬다). 휴대폰 입장은 이때도 된다.
const toTitle = () => setSession({ phase: 'title', currentPresenterId: null, screen: null });
const toRules = () => setSession({ phase: 'rules', currentPresenterId: null, screen: null });
// [메인] [심사기준] [QR]: 발표 전에는 그 단계로 가고, 발표·시상 중에는 진행 상태는 그대로 두고 빔에만 잠깐 띄운다 (한 번 더 누르면 원래 화면)
const peek = (sc, go) => { if (PRE.includes(phaseOf())) return go(); setSession({ screen: S.session?.screen === sc ? null : sc }); };
const showMain = () => peek('title', toTitle);
const showRules = () => peek('rules', toRules);
const showQR = () => peek('qr', toWaiting);
// [결과발표]: 시상 중이면 시상 화면으로 돌아오고, 아니면 수상자를 산출해 바로 시상을 시작한다
function goResult() {
  if (phaseOf() === 'result') { if (S.session?.screen) setSession({ screen: null }); return; }
  publishResult(true);
}
const hideCheer = (pid, id) => write(`cheers/${pid}/${id}`, null);

// ── 발표 순서 (입구 아이패드 /draw/ 에서 뽑는다. 여기서는 빠진 사람만 대신 처리) ──
async function drawFor(pid, n = null) {
  const r = await claimSlot(pid, S.presenters, n, { show: true });
  if (!r.ok) toast(r.error === 'TAKEN' ? '그 번호는 이미 찼습니다' : r.error === 'FULL' ? '남은 번호가 없습니다' : `실패: ${r.error}`);
  else toast(`${S.presenters[pid].name} → ${r.n}번`);
}
async function drawRest() {
  const rest = DS().undrawn;
  if (!rest.length || !confirm(`아직 안 뽑은 ${rest.length}명을 남은 번호에 무작위로 넣을까요?\n${rest.map(p => S.presenters[p].name).join(', ')}`)) return;
  for (const pid of rest) { const r = await claimSlot(pid, S.presenters, null, { show: true }); if (!r.ok) return toast(`실패: ${r.error}`); }
  toast('모두 넣었습니다');
}
async function unDraw(pid) {
  const n = DS().by[pid];
  if (n && confirm(`${S.presenters[pid].name} 님의 ${n}번을 지울까요? (다시 뽑을 수 있게)`)) { const r = await releaseSlot(pid, n); if (!r.ok) toast(`실패: ${r.error}`); }
}
async function resetDraw() {
  if (!confirm('발표 순서 추첨을 모두 지울까요? 아이패드 추첨통에 공이 전부 다시 들어갑니다.')) return;
  const st = DS(), patch = {};
  for (let n = 1; n <= st.N; n++) patch[`slots/${n}`] = null;
  for (const pid of Object.keys(S.presenters || {})) { patch[`by/${pid}`] = null; patch[`at/${pid}`] = null; patch[`shown/${pid}`] = null; }
  const r = await safeWrite(P('draw'), patch, { mode: 'update', verify: false });
  if (!r.ok) toast(`실패: ${r.error}`);
}

// ── 시상 ──────────────────────────────────────────────────
// 응원 기본 선택: 6자 이상인 것 먼저, 최대 3개. 진행자가 게시 전에 바꾼다. (문구 자체로 저장 — 점수가 늘어도 어긋나지 않게)
const defaultPick = cs => [...cs.filter(c => c.length >= 6), ...cs.filter(c => c.length < 6)].slice(0, 3);
const MAX_CMT = 4;
function computeAwards() {
  const rows = aggregate(presOrdered(), S.scores, S.raters);
  for (const r of rows) r.comments = [...new Set([...cheerList(r.pid).map(([, c]) => c.text.trim()), ...r.comments])].filter(Boolean);
  S.awards = { rows, picks: pickWinners(rows, S.overrides) };
  for (const a of S.awards.picks) for (const w of a.winners) {
    if (!S.cmtSel[w.pid]) S.cmtSel[w.pid] = defaultPick(w.comments);
    else S.cmtSel[w.pid] = S.cmtSel[w.pid].filter(c => w.comments.includes(c));
  }
}
const winnersOf = pick => [...pick.winners].sort((x, y) => x.order - y.order);   // 같은 상 안에서는 발표 순서 (순위가 드러나지 않게)

function buildSlides() {
  const byKey = Object.fromEntries(S.awards.picks.map(p => [p.key, p]));
  const slides = [{ kind: 'cover' }];
  for (const k of REVEAL_ORDER) {
    const a = AWARDS.find(x => x.key === k), ws = winnersOf(byKey[k]);
    slides.push({ kind: 'award', key: k, label: a.label, meaning: a.meaning, count: a.count, prize: a.prize });
    ws.forEach((w, i) => slides.push({
      kind: 'winner', key: k, label: a.label, prize: a.prize, idx: i + 1, of: ws.length,
      name: w.name, title: w.title, comments: (S.cmtSel[w.pid] || []).slice(0, MAX_CMT)
    }));
  }
  slides.push({ kind: 'finale', groups: [...REVEAL_ORDER].reverse().map(k => ({ label: AWARDS.find(x => x.key === k).label, names: winnersOf(byKey[k]).map(w => w.name) })) });
  return slides;
}
async function publishResult(fromDock = false) {
  const ph = phaseOf();
  if (fromDock && !confirm(`결과발표를 시작할까요?${ph === 'live' ? '\n휴대폰 채점과 응원이 모두 닫힙니다.' : ''}\n\n수상자는 지금 점수로 정해지고, 응원은 수상자마다 3개까지 이름 없이 나갑니다.\n(바꾸려면 [운영] → 집계·시상에서 고른 뒤 다시 게시)`)) return;
  computeAwards();
  const ties = S.awards.picks.filter(p => p.tie && !p.overridden);
  if (ties.length && !confirm(`동점이 정리되지 않은 상이 있습니다: ${ties.map(t => t.label).join(', ')}\n지금 순서(발표 순서)대로 게시할까요?`)) return;
  const slides = buildSlides();
  const again = ph === 'result';
  if (!fromDock && !confirm(`${again ? '수정한 내용으로 다시 게시할까요?' : '화면을 시상 모드로 바꿀까요?'}\n\n${slides.length}장 · 점수는 나가지 않습니다.\n응원·피드백은 고른 것만 이름 없이 나갑니다.`)) return;
  const step = again ? Math.min(S.session?.resultStep || 0, slides.length - 1) : 0;
  if (await setSession({ phase: 'result', reveal: slides, resultStep: step, screen: null })) { S.cmtOpen = false; S.panel = false; render(); toast('시상 시작. → · PageDown · Space 로 한 장씩 넘기세요.'); }
}
const slideName = sl => !sl ? '' : sl.kind === 'cover' ? '표지 · 시상' : sl.kind === 'award' ? `${sl.label} 소개` : sl.kind === 'winner' ? `${sl.label} · ${sl.name}` : '마무리 · 축하합니다';
const gotoStep = n => {
  const len = (S.session?.reveal || []).length;
  if (!len) return;
  setSession({ resultStep: Math.max(0, Math.min(len - 1, n)) });
};
const stepResult = d => gotoStep((S.session?.resultStep || 0) + d);

function downloadCSV() {
  const pres = presOrdered(), by = DS().by;
  const rows = aggregate(pres, S.scores, S.raters);
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['구분', '발표 순서', '발표자', '제목', '평가자', ...ITEMS.map(i => i.label), '합계', '코멘트'].map(esc).join(',')];
  for (const [pid, p] of Object.entries(pres).sort((a, b) => a[1].order - b[1].order)) {
    for (const [uid, s] of Object.entries(S.scores?.[pid] || {})) {
      const sum = ITEMS.reduce((a, i) => a + (s[i.key] || 0), 0);
      lines.push(['원점수', by[pid] ?? '', p.name, p.title, S.raters?.[uid]?.name || uid, ...ITEMS.map(i => s[i.key]), sum, s.comment || ''].map(esc).join(','));
    }
  }
  lines.push('');
  lines.push(['구분', '발표 순서', '발표자', '응원 한마디'].map(esc).join(','));
  for (const [pid, p] of Object.entries(pres).sort((a, b) => a[1].order - b[1].order)) for (const [, c] of cheerList(pid)) lines.push(['응원', by[pid] ?? '', p.name, c.text].map(esc).join(','));
  lines.push('');
  lines.push(['구분', '발표 순서', '발표자', '제목', '평가자 수', ...ITEMS.map(i => `${i.label} 평균`), '종합(40)', '창의구현상 점수', '가치발견상 점수'].map(esc).join(','));
  for (const r of rows) lines.push(['집계', by[r.pid] ?? '', r.name, r.title, r.n, ...ITEMS.map(i => fmt(r.avg[i.key], 3)), fmt(r.total, 3), fmt(r.creativityScore, 3), fmt(r.valueScore, 3)].map(esc).join(','));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `성과공유회_평가_${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}.csv` });
  document.body.append(a); a.click(); a.remove();
}

async function resetAll() {
  const v = prompt('모든 점수·응원·입장한 사람·발표 순서 추첨·진행 상태를 지웁니다. 되돌릴 수 없습니다.\n입장한 휴대폰은 모두 처음 입장 화면으로 돌아갑니다.\n계속하려면 “초기화”라고 입력하세요.');
  if (v !== '초기화') return;
  // 규칙상 점수·평가자·추첨은 하나씩 지우는 것만 허용되므로 경로별로 null을 보낸다 (명단은 그대로)
  const patch = { session: { phase: 'title' } };
  for (const [pid, m] of Object.entries(S.scores || {})) for (const uid of Object.keys(m || {})) patch[`scores/${pid}/${uid}`] = null;
  for (const uid of Object.keys(S.raters || {})) patch[`raters/${uid}`] = null;
  for (const uid of Object.keys(S.presence || {})) patch[`presence/${uid}`] = null;
  for (const [pid, m] of Object.entries(S.cheers || {})) for (const id of Object.keys(m || {})) patch[`cheers/${pid}/${id}`] = null;
  for (let n = 1; n <= DS().N; n++) patch[`draw/slots/${n}`] = null;
  for (const pid of Object.keys(S.presenters || {})) { patch[`draw/by/${pid}`] = null; patch[`draw/at/${pid}`] = null; patch[`draw/shown/${pid}`] = null; }
  const res = await safeWrite(P(''), patch, { mode: 'update', verify: false });
  if (!res.ok) return toast(`초기화 실패: ${res.error}`);
  S.awards = null; S.overrides = {}; S.cmtSel = {};
  toast('초기화했습니다. 입장한 휴대폰은 모두 입장 화면으로 돌아갑니다.');
}
// 한 사람만 내보내기 (테스트로 들어온 사람 등): 입장 기록·낸 점수를 지우면 그 휴대폰은 입장 화면으로 돌아간다
async function kick(c) {
  if (!c.joined || !c.uids.length) return;
  const nScore = c.uids.reduce((a, u) => a + Object.values(S.scores || {}).filter(m => m?.[u]).length, 0);
  if (!confirm(`${c.name} 님을 내보낼까요?${c.uids.length > 1 ? ` (휴대폰 ${c.uids.length}대)` : ''}\n그 휴대폰은 처음 입장 화면으로 돌아갑니다.${nScore ? `\n낸 점수 ${nScore}개도 함께 지웁니다.` : ''}`)) return;
  const patch = {};
  for (const u of c.uids) {
    patch[`raters/${u}`] = null; patch[`presence/${u}`] = null;
    for (const [pid, m] of Object.entries(S.scores || {})) if (m?.[u]) patch[`scores/${pid}/${u}`] = null;
  }
  const res = await safeWrite(P(''), patch, { mode: 'update', verify: false });
  toast(res.ok ? `${c.name} 님을 내보냈습니다` : `실패: ${res.error}`);
}

// ── 조작 막대 (늘 보인다) ─────────────────────────────────
const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
const togglePanel = () => { S.panel = !S.panel; render(); };
// 전체화면 아이콘: 네 모서리가 바깥으로(켜기) / 안으로(끄기)
const fsIcon = on => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${on ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'}"/></svg>`;

// 마지막 발표 중(또는 모든 발표를 연 뒤)에는 [발표 종료], 종료 뒤에는 [✓ 발표 종료]
function endBtn() {
  const ph = phaseOf(), order = DS().order;
  if (ph === 'closed') return h('button', { class: `dk done${beam() === 'live' ? ' on' : ''}`, title: '전체 발표 종료됨 (다시 열기는 운영 패널)', onclick: () => { if (S.session?.screen) setSession({ screen: null }); } }, '✓ 발표 종료');
  if (ph === 'live' && order.length && (cur() === order[order.length - 1] || order.every(opened))) return h('button', { class: 'dk main', title: '전체 발표 종료 (마지막 발표에서 → 키)', onclick: endAll }, '발표 종료');
  return null;
}
function dock() {
  const b = beam();
  return h('div', { class: 'dock' },
    h('button', { class: `dk${b === 'title' ? ' on' : ''}`, title: '메인 타이틀 화면 (M)', onclick: showMain }, '메인'),
    h('button', { class: `dk${b === 'rules' ? ' on' : ''}`, title: '심사기준 화면 (C)', onclick: showRules }, '심사기준'),
    h('button', { class: `dk${b === 'qr' ? ' on' : ''}`, title: '입장 QR 화면 (Q)', onclick: showQR }, 'QR'),
    h('button', { class: `dk${S.panel ? ' on' : ''}`, title: '운영 패널 (O)', onclick: togglePanel }, '운영'),
    endBtn(),
    h('button', { class: `dk${b === 'result' ? ' on' : ''}`, title: '결과발표', onclick: goResult }, '결과발표'),
    h('button', { class: 'dk fs', title: document.fullscreenElement ? '전체화면 끄기 (F)' : '전체화면 (F)', 'aria-label': '전체화면', onclick: fullscreen, html: fsIcon(!!document.fullscreenElement) }),
    h('span', { class: `dk-conn${S.online ? ' on' : ''}`, title: S.online ? '연결됨' : '연결 끊김' }));
}

// ── 운영 패널 ─────────────────────────────────────────────
const PH = { title: '타이틀', rules: '심사기준', waiting: '입장·추첨', live: '발표 중', closed: '발표 종료', result: '시상' };

function panelView() {
  const ph = phaseOf();
  return h('div', { class: 'panel' },
    h('div', { class: 'pn-head' }, h('b', {}, '운영'), h('span', { class: 'pn-ph' }, PH[ph] || ph),
      h('span', { class: `conn${S.online ? ' on' : ''}` }, S.online ? '연결됨' : '연결 끊김'),
      h('button', { class: 'pn-x', onclick: togglePanel }, '닫기 ✕')),
    ph === 'result' ? resultSection() : progressSection(),
    orderSection(),
    awardSection(),
    h('div', { class: 'pn-sec' }, h('h3', {}, '관리'),
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn sub', onclick: () => { S.editing = true; render(); } }, '명단 수정'),
        h('button', { class: 'btn sub', onclick: downloadCSV }, 'CSV 내려받기'),
        h('a', { class: 'btn ghost', href: withDemo('../draw/'), target: '_blank' }, '추첨 화면 ↗'),
        h('button', { class: 'btn ghost', onclick: fullscreen }, '전체화면 (F)'),
        h('button', { class: 'btn danger', onclick: resetAll }, '전체 초기화'))),
    h('div', { class: 'note', style: { marginTop: '8px' } }, '키: → 다음 (메인 → 심사기준 → QR 입장 → 1번 발표 → …) · ← 이전 · M 메인 · C 심사기준 · Q 입장 QR · O 운영 · F 전체화면 · 무대를 누르면 운영 닫힘'));
}

function progressSection() {
  const ph = phaseOf(), pid = cur(), p = pid && S.presenters[pid];
  const scoring = ph === 'live' && p && p.scored !== false ? pid : null;
  const nodes = [h('h3', {}, '진행')];
  if (scoring) {
    const n = subCount(pid), exp = expectedFor(pid);
    nodes.push(h('div', { class: 'card sumline' },
      h('div', {}, h('span', { class: 'k' }, `${p.name} 제출`), h('b', {}, String(n)), h('small', {}, ` / ${exp}명`)),
      h('div', { class: 'prog' }, h('i', { style: { width: `${exp ? Math.min(100, n / exp * 100) : 0}%` } }))));
  } else if (ph === 'live' && p) nodes.push(h('div', { class: 'note' }, `${p.name} 님 — 평가 제외 발표 (휴대폰에는 “채점하지 않습니다”)`));
  else if (ph === 'title') nodes.push(h('div', { class: 'note' }, '지금 빔에는 메인 타이틀이 보입니다. 아이패드에서 추첨이 시작되면 발표 순서(이름 · 프로젝트명)가 함께 뜹니다. 다음은 [심사기준] (→ 키).'));
  else if (ph === 'rules') nodes.push(h('div', { class: 'note' }, '지금 빔에는 심사기준이 보입니다. 입장을 받을 때 오른쪽 아래 [QR]을 누르세요 (→ 키).'));
  else if (ph === 'waiting') nodes.push(h('div', { class: 'note' }, '아래 “발표 순서”에서 첫 발표자 이름을 누르면 시작합니다 (→ 키는 1번부터). 채점 열기·마감 버튼은 없습니다.'));
  else if (ph === 'closed') nodes.push(h('div', { class: 'note' }, '모든 채점이 닫혔습니다. 아래 “수상자 산출” → 동점 정리 → “응원·피드백 고르기” → “시상 시작”.'));
  nodes.push(board(scoring));
  if (ph === 'live' && p) nodes.push(cheerMod(pid));
  nodes.push(h('div', { class: 'row-btns' },
    ph === 'live' && h('button', { class: 'btn main', onclick: endAll }, '전체 발표 종료'),
    ph === 'closed' && h('button', { class: 'btn sub', onclick: reopen }, '발표 다시 열기')));
  return h('div', { class: 'pn-sec' }, nodes);
}

// 지금 발표자에게 들어온 응원 한마디 — 빔에 뜨면 안 될 것은 숨긴다
function cheerMod(pid) {
  const cs = cheerList(pid).reverse();
  return h('div', { class: 'card cheer-mod' },
    h('div', { class: 'board-h' }, h('b', {}, `응원 한마디 · ${cs.length}개`), h('span', {}, '빔에는 최근 12개')),
    cs.length ? h('div', { class: 'cm-list' }, cs.slice(0, 40).map(([id, c]) => h('div', { class: 'cm-row' }, h('span', {}, c.text),
      h('button', { class: 'lnk', onclick: () => { if (confirm(`이 응원을 지울까요?\n“${c.text}”`)) hideCheer(pid, id); } }, '숨기기'))))
      : h('div', { class: 'note' }, '아직 없습니다'));
}

// 김제 퀴즈의 존 제출 현황 동그라미를 사람 단위로
function board(scoringPid) {
  const list = circles(buildRoster(S.presenters), S.raters, S.presence);
  const done = new Set(Object.keys(S.scores?.[scoringPid] || {}));
  const isSelf = c => scoringPid && (c.presenterId === scoringPid || c.uids.some(u => S.raters?.[u]?.selfPresenterId === scoringPid));
  let joined = 0, online = 0;
  const items = list.map(c => {
    if (c.joined) joined++;
    if (c.online) online++;
    let st = 'off';
    if (isSelf(c)) st = 'self';
    else if (!c.joined) st = 'off';
    else if (scoringPid && c.uids.some(u => done.has(u))) st = 'done';
    else st = 'in';
    const away = c.joined && !c.online;
    const tip = `${c.name}${c.role ? ` ${c.role}` : ''} — ${st === 'self' ? '발표자 본인' : st === 'done' ? '제출' : st === 'in' ? (scoringPid ? '미제출' : '입장') : '미입장'}${away ? ' · 지금 연결 끊김' : ''}`;
    return h('div', { class: `hc ${st}${away ? ' away' : ''}${c.extra ? ' extra' : ''}${c.joined ? ' kick' : ''}`, title: c.joined ? `${tip} · 눌러서 내보내기` : tip, onclick: c.joined ? () => kick(c) : null },
      h('span', {}, c.name), st === 'done' && h('i', {}, '✓'), c.uids.length > 1 && h('em', {}, `×${c.uids.length}`));
  });
  return h('div', { class: 'card board' },
    h('div', { class: 'board-h' }, h('b', {}, scoringPid ? `제출 현황 · ${S.presenters[scoringPid]?.name}` : '입장 현황'), h('span', {}, `입장 ${joined} · 지금 연결 ${online}`)),
    h('div', { class: 'hgrid' }, items),
    h('div', { class: 'legend' },
      h('span', {}, h('i', { class: 'hc off' }), '미입장'),
      h('span', {}, h('i', { class: 'hc in' }), scoringPid ? '미제출' : '입장'),
      scoringPid && h('span', {}, h('i', { class: 'hc done' }), '제출'),
      scoringPid && h('span', {}, h('i', { class: 'hc self' }), '본인'),
      h('span', {}, h('i', { class: 'hc in away' }), '연결 끊김'),
      h('span', {}, '입장한 사람을 누르면 내보내기')));
}

function orderSection() {
  const st = DS();
  const row = pid => {
    const p = S.presenters[pid], n = st.by[pid], now = cur() === pid && phaseOf() === 'live';
    const s = p.scored === false ? '평가 제외' : opened(pid) ? `제출 ${subCount(pid)}` : '';
    return h('div', { class: `ord${now ? ' now' : ''}${opened(pid) && !now ? ' done' : ''}` },
      h('button', { class: 'ord-main', title: '이 발표 시작', onclick: () => startPresenter(pid) },
        n ? ball(n, 'sm') : h('span', { class: 'ord-nb' }, '–'), h('span', { class: 'ord-nm' }, p.name, h('small', {}, p.title)), h('span', { class: 'ord-s' }, now ? '발표 중' : s)),
      n ? h('button', { class: 'ord-x', title: '번호 지우기', onclick: () => unDraw(pid) }, '번호 지우기')
        : h('button', { class: 'ord-x hl', onclick: () => drawFor(pid) }, '대신 뽑기'));
  };
  return h('div', { class: 'pn-sec' },
    h('h3', {}, `발표 순서 · 추첨 ${st.N - st.free.length}/${st.N}`),
    h('div', { class: 'note' }, '입구 아이패드에서 뽑은 순서입니다. 이름을 누르면 그 발표가 바로 시작됩니다.'),
    h('div', { class: 'ords' }, st.order.map(row)),
    h('div', { class: 'row-btns' },
      st.undrawn.length > 0 && h('button', { class: 'btn sub', onclick: drawRest }, `남은 ${st.undrawn.length}명 자동 추첨`),
      h('button', { class: 'btn ghost', onclick: resetDraw }, '추첨 초기화')));
}

function awardSection() {
  const ph = phaseOf();
  const nodes = [h('h3', {}, '집계·시상', h('button', { class: 'lnk', onclick: () => { S.showAgg = !S.showAgg; render(); } }, S.showAgg ? '점수표 접기' : '점수표 펼치기'))];
  if (S.showAgg) nodes.push(h('div', { class: 'card', style: { padding: '10px 12px' } }, aggTable()));
  nodes.push(h('div', { class: 'row-btns' },
    h('button', { class: 'btn sub', onclick: () => { if (ph !== 'closed' && ph !== 'result' && !confirm('아직 전체 발표 종료 전입니다. 그래도 산출할까요?')) return; S.overrides = {}; computeAwards(); render(); } }, '수상자 산출'),
    S.awards && h('button', { class: 'btn sub', onclick: () => { S.cmtOpen = true; render(); } }, '응원·피드백 고르기'),
    S.awards && h('button', { class: 'btn main', onclick: publishResult }, ph === 'result' ? '수정 내용 다시 게시' : '시상 시작')));
  const aw = awardsView();
  if (aw) nodes.push(aw);
  return h('div', { class: 'pn-sec' }, nodes);
}

function resultSection() {
  const slides = S.session?.reveal || [], step = Math.min(S.session?.resultStep || 0, Math.max(0, slides.length - 1));
  return h('div', { class: 'pn-sec' },
    h('h3', {}, `시상 진행 · ${step + 1} / ${slides.length}`),
    h('div', { class: 'note' }, '→ · PageDown · Space 다음 / ← · PageUp 이전. 목록을 누르면 그 장으로 갑니다.'),
    h('div', { class: 'card slidelist' }, slides.map((sl, i) => h('button', { class: `sli ${i === step ? 'on' : ''} ${sl.kind}`, onclick: () => gotoStep(i) },
      h('span', {}, String(i + 1)), slideName(sl), sl.kind === 'winner' && h('small', {}, `응원 ${(sl.comments || []).length}`)))),
    h('div', { class: 'row-btns' },
      h('button', { class: 'btn ghost', onclick: () => { if (confirm('시상 모드를 끄고 발표 종료 화면으로 돌릴까요?')) setSession({ phase: 'closed' }); } }, '시상 모드 끄기')));
}

function cmtDialog() {
  if (!S.awards) return null;
  const byKey = Object.fromEntries(S.awards.picks.map(p => [p.key, p]));
  return h('div', { class: 'overlay', onclick: e => { if (e.target === e.currentTarget) { S.cmtOpen = false; render(); } } },
    h('div', { class: 'card dialog cmtdlg' },
      h('h2', {}, '응원·피드백 고르기'),
      h('p', {}, `수상자마다 화면에 띄울 응원을 고르세요 (최대 ${MAX_CMT}개, 쓴 사람 이름은 나가지 않습니다). 부적절한 것은 체크를 빼세요.`),
      REVEAL_ORDER.map(k => h('div', { class: 'cg' },
        h('h4', {}, AWARDS.find(a => a.key === k).label),
        winnersOf(byKey[k]).map(w => {
          const sel = new Set(S.cmtSel[w.pid] || []);
          return h('div', { class: 'cw' },
            h('div', { class: 'cw-h' }, h('b', {}, w.name), h('small', {}, w.title), h('span', {}, `${sel.size} / ${w.comments.length}`)),
            w.comments.length ? w.comments.map(c => h('label', { class: 'cl' },
              h('input', { type: 'checkbox', checked: sel.has(c), onchange: e => {
                const cur = new Set(S.cmtSel[w.pid] || []);
                if (e.target.checked) { if (cur.size >= MAX_CMT) { e.target.checked = false; return toast(`한 사람당 ${MAX_CMT}개까지`); } cur.add(c); } else cur.delete(c);
                S.cmtSel[w.pid] = w.comments.filter(x => cur.has(x)); schedule();
              } }), h('span', {}, c)))
              : h('div', { class: 'note' }, '받은 응원이 없습니다 — 화면에는 부상 표기만 나갑니다.'));
        }))),
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn ghost', onclick: () => { S.cmtOpen = false; render(); } }, '닫기'),
        h('button', { class: 'btn main', onclick: publishResult }, phaseOf() === 'result' ? '이대로 다시 게시' : '이대로 시상 시작'))));
}

function aggTable() {
  const rows = aggregate(presOrdered(), S.scores, S.raters);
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
    h('p', {}, '이름·제목 수정, 평가 제외 체크, 추가만 됩니다. 삭제 대신 “평가” 체크를 끄세요. 사람을 추가하면 추첨 공도 하나 늘어납니다.'),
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

// ── 그리기 ────────────────────────────────────────────────
function render() {
  stage.update(S);
  if (VIEW) return;
  const pn = uiRoot.querySelector('.panel')?.scrollTop, cy = uiRoot.querySelector('.cmtdlg')?.scrollTop;
  const nodes = [dock()];
  document.body.classList.toggle('pn-open', !!S.panel);
  if (S.panel) nodes.push(panelView());
  // 편집 창은 한 번 만들어 재사용한다 (실시간 갱신으로 다시 그려도 입력 중인 내용이 지워지지 않게)
  if (S.editing) nodes.push(S.editNode ||= editDialog()); else S.editNode = null;
  if (S.cmtOpen && S.awards) nodes.push(cmtDialog());
  if (DEMO) nodes.push(h('div', { class: 'demo-badge' }, 'DEMO · 이 브라우저 안에서만 동작'));
  mount(uiRoot, nodes);
  if (pn) { const el = uiRoot.querySelector('.panel'); if (el) el.scrollTop = pn; }
  if (cy) { const el = uiRoot.querySelector('.cmtdlg'); if (el) el.scrollTop = cy; }
}

let raf = 0;
// rAF는 창이 최소화·가려지면 멈추므로 setTimeout으로 묶는다
const schedule = () => { clearTimeout(raf); raf = setTimeout(render); };


function onKey(e) {
  if (S.editing || S.cmtOpen || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
  const k = e.key, ph = phaseOf();
  if (k === 'f' || k === 'F') return fullscreen();
  if (k === 'o' || k === 'O' || k === 'ㅐ') return togglePanel();
  if (k === 'q' || k === 'Q' || k === 'ㅂ') return showQR();
  if (k === 'm' || k === 'M' || k === 'ㅡ') return showMain();
  if (k === 'c' || k === 'C' || k === 'ㅊ') return showRules();
  if (k === 'Escape') { if (S.panel) { S.panel = false; return render(); } if (S.session?.screen) setSession({ screen: null }); return; }
  if (ph === 'result') {
    if (['ArrowRight', 'PageDown', ' '].includes(k)) { e.preventDefault(); stepResult(1); }
    if (['ArrowLeft', 'PageUp'].includes(k)) { e.preventDefault(); stepResult(-1); }
  } else if (ph === 'title') {
    if (['ArrowRight', 'PageDown', ' '].includes(k)) { e.preventDefault(); toRules(); }
  } else if (ph === 'rules') {
    if (['ArrowLeft', 'PageUp'].includes(k)) { e.preventDefault(); toTitle(); }
    if (['ArrowRight', 'PageDown', ' '].includes(k)) { e.preventDefault(); toWaiting(); }
  } else if (ph === 'waiting') {
    if (['ArrowLeft', 'PageUp'].includes(k)) { e.preventDefault(); toRules(); }
    if (['ArrowRight', 'PageDown'].includes(k)) { e.preventDefault(); stepPresenter(1); }
  } else if (ph === 'live') {
    // 발표 넘기기는 실수 방지로 Space 제외 (무선 포인터는 PageDown/PageUp)
    if (['ArrowRight', 'PageDown'].includes(k)) { e.preventDefault(); stepPresenter(1); }
    if (['ArrowLeft', 'PageUp'].includes(k)) { e.preventDefault(); stepPresenter(-1); }
  }
}

async function main() {
  app.replaceChildren(stageRoot, uiRoot);
  if (VIEW) document.body.classList.add('view');
  stage = createStage(stageRoot);
  // 운영 패널이 열려 있을 때 왼쪽 무대 아무 데나 누르면 닫힌다
  if (!VIEW) stageRoot.addEventListener('click', () => { if (S.panel) { S.panel = false; render(); } });
  stage.update(S);
  try { be = await init(); await be.signIn(); }
  catch (e) { return mount(uiRoot, h('div', { class: 'overlay' }, h('div', { class: 'card dialog' }, h('h2', {}, '연결 실패'), h('p', {}, String(e?.code || e?.message || e))))); }
  if (!VIEW) {
    if (!(await be.get(P('presenters')))) await write('presenters', SEED_PRESENTERS);
    if (!(await be.get(P('session')))) await write('session', { phase: 'title' });
  }
  onConnection(on => { S.online = on; schedule(); });
  be.watch(P('session'), v => { S.session = v || {}; schedule(); });
  be.watch(P('presenters'), v => { S.presenters = v || {}; schedule(); });
  be.watch(P('draw'), v => { S.draw = v || {}; schedule(); });
  be.watch(P('raters'), v => { S.raters = v || {}; schedule(); }, () => {});
  be.watch(P('cheers'), v => { S.cheers = v || {}; if (S.awards) computeAwards(); schedule(); }, () => {});
  if (!VIEW) {
    be.watch(P('scores'), v => { S.scores = v || {}; if (S.awards) computeAwards(); schedule(); });
    be.watch(P('presence'), v => { S.presence = v || {}; schedule(); });
    addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', schedule);   // 아이콘 켜기/끄기 모양 바꾸기
    addEventListener('beforeunload', e => { if (phaseOf() === 'live') { e.preventDefault(); e.returnValue = ''; } });
  } else {
    addEventListener('keydown', e => { if (e.key === 'f' || e.key === 'F') fullscreen(); });
    addEventListener('dblclick', fullscreen);
  }
}
main();
