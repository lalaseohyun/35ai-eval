// result.js — ③ 빔프로젝터 화면 (16:9)
//   시상 전: 입장 현황 동그라미 (김제 퀴즈 대기화면의 존 동그라미를 사람 이름으로)
//   시상(result): 진행자가 게시한 슬라이드를 한 장씩 — 상 소개 → 수상자 한 명씩 + 응원·피드백
//   → · PageDown · Space = 다음 / ← · PageUp = 이전 (이 창에 포커스가 있을 때) · F = 전체화면
import { init, P, DEMO } from './db.js';
import { EVENT, REVEAL_ORDER } from './config.js';
import { h, aiMark, mount, laurel } from './ui.js';
import { buildRoster, circles } from './roster.js';

const root = document.getElementById('app');
const S = { session: {}, presenters: {}, raters: {}, key: '' };
let be, lobby = null;

const frame = () => [h('div', { class: 'dots' }), h('div', { class: 'frame' }), ...['tl', 'tr', 'bl', 'br'].map(c => h('i', { class: `corner ${c}` }))];
const logos = () => h('img', { class: 'logos', src: '../assets/logos_white_transparent.png', alt: '한국IT서비스산업협회 · 전북대학교 SW중심대학사업단 · 제35보병사단 · 라인교육연구소' });
const prize = p => h('div', { class: 'prize' }, p?.[0] && h('span', { class: 'star' }, '✳'), p?.[0] && h('span', { class: 'cl' }, p[0]), h('span', {}, p?.[1] || ''));
const screen = (...kids) => h('div', { class: 'screen' }, frame(), ...kids, logos());

// ── 입장 현황 ─────────────────────────────────────────────
// 동그라미 DOM을 이름별로 유지한다. 새로 켜진 동그라미만 팝 효과가 나도록 통째로 다시 그리지 않는다.
function renderLobby() {
  const list = circles(buildRoster(S.presenters), S.raters, {});
  if (!lobby) {
    const count = h('div', { class: 'lb-count' });
    const grid = h('div', { class: 'cgrid' });
    const sub = h('div', { class: 'wait-sub' });
    mount(root, screen(h('div', { class: 'stage lobby' }, aiMark(EVENT.title), sub, count, grid)));
    lobby = { count, grid, sub, map: new Map() };
  }
  const ph = S.session?.phase || 'waiting';
  lobby.sub.textContent = ph === 'closed' ? '모든 발표가 끝났습니다 · 잠시 후 시상이 있습니다' : `${EVENT.subtitle} · ${EVENT.place}`;
  const rosterN = list.filter(c => !c.extra).length;
  const lit = list.filter(c => !c.extra && c.joined).length;
  const extra = list.filter(c => c.extra).length;
  lobby.count.replaceChildren(h('b', {}, String(lit)), ` / ${rosterN}명 입장`, extra ? h('span', {}, `  +${extra}`) : '');
  const keep = new Set();
  list.forEach((c, i) => {
    keep.add(c.key);
    let el = lobby.map.get(c.key);
    if (!el) {
      el = h('div', { class: 'cc' }, h('span', { class: 'nm' }), h('span', { class: 'rl' }));
      lobby.map.set(c.key, el);
    }
    el.querySelector('.nm').textContent = c.name;
    el.querySelector('.rl').textContent = c.role || '';
    el.classList.toggle('long', c.name.length > 3);
    el.classList.toggle('extra', !!c.extra);
    const was = el.classList.contains('on');
    el.classList.toggle('on', c.joined);
    if (c.joined && !was && lobby.ready) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
    if (lobby.grid.children[i] !== el) lobby.grid.insertBefore(el, lobby.grid.children[i] || null);
  });
  for (const [k, el] of lobby.map) if (!keep.has(k)) { el.remove(); lobby.map.delete(k); }
  lobby.grid.classList.toggle('many', list.length > 18);
  lobby.grid.classList.toggle('lots', list.length > 24);
  lobby.ready = true;
}

// ── 시상 슬라이드 ─────────────────────────────────────────
function awardDots(key) {
  const i = REVEAL_ORDER.indexOf(key);
  return h('div', { class: 'steps' }, REVEAL_ORDER.map((_, j) => h('i', { class: j <= i ? 'on' : '' })));
}

function slideView(sl) {
  switch (sl.kind) {
    case 'cover':
      return h('div', { class: 'stage' }, aiMark(EVENT.title),
        h('div', { class: 'cover-title chrome reveal' }, '시상'),
        h('div', { class: 'wait-sub reveal' }, `${EVENT.subtitle} · ${EVENT.place}`));
    case 'award':
      return [awardDots(sl.key), h('div', { class: 'stage' }, aiMark(EVENT.title),
        h('div', { class: 'award-big chrome reveal' }, sl.label.replace('AI혁신상', 'AI 혁신상')),
        h('div', { class: 'meaning reveal' }, sl.meaning),
        h('div', { class: 'award-meta reveal' }, h('span', { class: 'cnt' }, `${sl.count}명`), prize(sl.prize)))];
    case 'winner': {
      const cm = sl.comments || [];
      const dense = cm.join('').length > 150 || cm.length > 3;
      return [awardDots(sl.key), h('div', { class: `stage win${dense ? ' dense' : ''}` },
        h('div', { class: 'award-pill' }, sl.label, sl.of > 1 ? h('span', {}, ` ${sl.idx} / ${sl.of}`) : ''),
        h('div', { class: 'winner-row reveal' }, laurel(false), h('div', { class: `winner chrome ${cm.length ? 'with-cmt' : ''}` }, sl.name), laurel(true)),
        h('div', { class: 'ptitle reveal' }, sl.title),
        cm.length
          ? h('div', { class: `cmts ${dense ? 'dense' : ''}` }, cm.map(c => h('div', { class: 'cmt reveal' }, c)))
          : h('div', { class: 'reveal' }, prize(sl.prize)))];
    }
    case 'finale':
      return h('div', { class: 'stage' }, aiMark(EVENT.title),
        h('div', { class: 'finale-title chrome reveal' }, '축하합니다'),
        h('div', { class: 'finale reveal' }, sl.groups.map(g => h('div', { class: 'fg' }, h('b', {}, g.label), h('span', {}, g.names.join(' · '))))));
    default:
      return h('div', { class: 'stage' }, aiMark(EVENT.title));
  }
}

function renderResult() {
  lobby = null;
  const slides = S.session.reveal || [];
  const step = Math.max(0, Math.min(slides.length - 1, S.session.resultStep || 0));
  const sl = slides[step];
  const key = `r|${step}|${JSON.stringify(sl)}`;
  if (key === S.key) return;
  const stepChanged = !S.key.startsWith(`r|${step}|`);
  S.key = key;
  mount(root, screen(slideView(sl || {})));
  const els = [...root.querySelectorAll('.reveal')];
  if (!stepChanged) return els.forEach(el => el.classList.add('in'));
  // 수상자 장: 이름 → 제목 → 응원을 차례로. 상 소개 장: 바로
  const t0 = sl?.kind === 'winner' ? 700 : 150, gap = sl?.kind === 'winner' ? 900 : 350;
  els.forEach((el, i) => setTimeout(() => el.classList.add('in'), t0 + i * gap));
}

function render() {
  if (S.session?.phase === 'result' && (S.session.reveal || []).length) renderResult();
  else { S.key = ''; renderLobby(); }
}

function go(d) {
  const n = (S.session?.reveal || []).length;
  if (S.session?.phase !== 'result' || !n) return;
  const next = Math.max(0, Math.min(n - 1, (S.session.resultStep || 0) + d));
  if (next !== S.session.resultStep) be.set(P('session/resultStep'), next).catch(() => {});
}

async function main() {
  if (DEMO) document.body.append(h('div', { class: 'demo-badge' }, 'DEMO'));
  mount(root, screen(h('div', { class: 'stage' }, aiMark(EVENT.title))));
  be = await init();
  await be.signIn().catch(() => {});
  be.watch(P('session'), v => { S.session = v || {}; render(); });
  be.watch(P('presenters'), v => { S.presenters = v || {}; render(); });
  be.watch(P('raters'), v => { S.raters = v || {}; render(); }, () => {});
  const fs = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  addEventListener('keydown', e => {
    if (e.key === 'f' || e.key === 'F') return fs();
    if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); go(1); }
    if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); go(-1); }
  });
  addEventListener('dblclick', fs);
}
main();
