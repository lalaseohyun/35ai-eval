// stage.js — 빔 무대 (16:9). 진행자 화면 바로 위에 깔린다. 모양은 X배너(261201_AI교육과정성과공유회_x배너) 그대로
//   대기: 왼쪽 큰 QR · 오른쪽 입장한 사람 동그라미 (발표 순서는 이름 옆 번호 공)
//   발표: 지금 발표자 + 응원 한마디 카드 벽 (멘티미터 open ended 처럼 들어오는 대로 뜬다) + 오른쪽 위 평가 제출 인원
//   시상: 상 소개 → 수상자 한 명씩 + 응원·피드백
//   메인(타이틀): 행사 제목만. 아이패드에서 누가 뽑기 시작하면 발표 순서 14칸(이름 · 프로젝트명)이 함께 뜬다
//   심사기준: 채점 4항목과 설명
//   session.screen = 'title' | 'rules' | 'qr' 이면 진행 상태와 상관없이 그 화면을 잠깐 띄운다 (운영 중 메인·심사기준·QR 보기)
import { EVENT, REVEAL_ORDER, ITEMS } from './config.js';
import { h, mount, laurel, ball, xbMark, xbBand, projLine } from './ui.js';
import { buildRoster, circles, drawState } from './roster.js';

const img = (f, cls, alt) => h('img', { class: cls, src: new URL(`../assets/${f}`, import.meta.url).href, alt });
const prize = p => h('div', { class: 'prize' }, p?.[0] && h('span', { class: 'star' }, '✳'), p?.[0] && h('span', { class: 'cl' }, p[0]), h('span', {}, p?.[1] || ''));
const pop = el => { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); };

export function qrBox(url) {
  let code;
  try {
    const q = window.qrcode(0, 'M'); q.addData(url); q.make();
    code = h('div', { class: 'qr', html: q.createSvgTag({ scalable: true, margin: 0 }) });
  } catch { code = h('div', { class: 'qr fail' }, url); }
  return h('div', { class: 'qrside' }, h('div', { class: 'qrcard' }, code));
}

const WALL_MAX = 12;
// 추첨 번호는 아이패드에서 캡슐이 열리고(draw/shown) 4.5초 뒤에 빔에 띄운다. 공개 신호가 안 오면 20초 뒤에라도 띄운다
const SHOW_DELAY = 4500, HOLD_MS = 20000;
const hue = id => { let x = 0; for (const ch of String(id)) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return x % 7; };

export function createStage(root) {
  let mode = '', B = null, ready = false, slideKey = '';
  const seenAt = new Map(), shownAt = new Map(), out = new Set();
  let drawSeeded = false, holdT = 0, lastS = null;
  /** 아직 공개되지 않은 번호를 뺀 추첨 데이터 */
  function visibleDraw(S) {
    const d = S.draw || {}, by = d.by || {}, shown = d.shown || {}, now = Date.now();
    if (!S.draw || !Object.keys(S.presenters || {}).length) return d;
    for (const pid of [...seenAt.keys()]) if (!by[pid]) { seenAt.delete(pid); shownAt.delete(pid); out.delete(pid); }
    const hide = new Set();
    let next = Infinity;
    for (const pid of Object.keys(by)) {
      const first = !seenAt.has(pid);
      if (first) seenAt.set(pid, drawSeeded ? now : 0);   // 화면을 연 순간 이미 있던 번호는 바로 보인다
      if (out.has(pid)) continue;                          // 한 번 띄운 번호는 계속 보인다
      let left;
      if (shown[pid]) {
        if (!shownAt.has(pid)) shownAt.set(pid, first ? 0 : now);   // 번호와 공개 신호가 함께 오면(진행자 대신 뽑기) 바로
        left = shownAt.get(pid) + SHOW_DELAY - now;
      } else left = seenAt.get(pid) + HOLD_MS - now;
      if (left > 0) { hide.add(pid); next = Math.min(next, left); } else out.add(pid);
    }
    drawSeeded = true;
    clearTimeout(holdT);
    if (next < Infinity) holdT = setTimeout(() => lastS && api.update(lastS), next + 50);
    if (!hide.size) return d;
    const slots = {}, fb = {}, fa = {};
    for (const [n, pid] of Object.entries(d.slots || {})) if (pid && !hide.has(pid)) slots[n] = pid;
    for (const [pid, n] of Object.entries(by)) if (!hide.has(pid)) { fb[pid] = n; if (d.at?.[pid]) fa[pid] = d.at[pid]; }
    return { ...d, slots, by: fb, at: fa };
  }

  // ── 대기: QR + 입장 동그라미 ────────────────────────────
  function lobbyBody() {
    const count = h('div', { class: 'lb-count' }), grid = h('div', { class: 'cgrid' });
    B.lobby = { count, grid, map: new Map() };
    return h('div', { class: 'lobby2' }, qrBox(EVENT.joinUrl),
      h('div', { class: 'joinside' },
        h('div', { class: 'lb-title' },
          img('xb-kicker-1line.png', 'kick', '2026 군-학 연계교육(후반기)'),
          img('xb-title-1line.png', 'ttl', 'AI 교육과정 성과공유회')),
        count, grid));
  }
  function updateLobby(S, st) {
    const L = B.lobby;
    const list = circles(buildRoster(S.presenters), S.raters, {});
    const rosterN = list.filter(c => !c.extra).length, lit = list.filter(c => !c.extra && c.joined).length, extra = list.filter(c => c.extra).length;
    L.count.replaceChildren(h('b', {}, String(lit)), `/ ${rosterN}명 입장`, extra ? h('span', {}, ` +${extra}`) : '');
    const keep = new Set();
    list.forEach((c, i) => {
      keep.add(c.key);
      let el = L.map.get(c.key);
      if (!el) { el = h('div', { class: 'cc' }, h('span', { class: 'nm' }), h('span', { class: 'rl' }), h('span', { class: 'cb' })); L.map.set(c.key, el); }
      el.querySelector('.nm').textContent = c.name;
      el.querySelector('.rl').textContent = c.role || '';
      const n = c.presenterId && !c.extra ? st.by[c.presenterId] : null;
      const cb = el.querySelector('.cb');
      if (cb.dataset.n !== String(n || '')) { const was = cb.dataset.n; cb.dataset.n = n || ''; cb.replaceChildren(n ? ball(n, 'xs') : ''); if (n && was === '' && ready) pop(cb); }
      el.classList.toggle('long', c.name.length > 3);
      el.classList.toggle('extra', !!c.extra);
      const was = el.classList.contains('on');
      el.classList.toggle('on', c.joined);
      if (c.joined && !was && ready) pop(el);
      if (L.grid.children[i] !== el) L.grid.insertBefore(el, L.grid.children[i] || null);
    });
    for (const [k, el] of L.map) if (!keep.has(k)) { el.remove(); L.map.delete(k); }
    L.grid.classList.toggle('many', list.length > 21);
    L.grid.classList.toggle('lots', list.length > 32);
  }

  // 누가 공을 뽑으면 무대 가운데 잠깐 크게
  let flashT = 0;
  function flash(n, p = {}) {
    B.flash.replaceChildren(ball(n), h('div', { class: 'fl-t' }, h('small', {}, `${n}번째 발표`), h('b', {}, p.name || ''), p.title ? h('em', {}, '프로젝트명 : ', p.title) : null));
    B.flash.classList.remove('show'); void B.flash.offsetWidth; B.flash.classList.add('show');
    clearTimeout(flashT); flashT = setTimeout(() => B.flash.classList.remove('show'), 2600);
  }

  // ── 발표 중: 발표자 + 응원 한마디 벽 ────────────────────
  function liveBody(S, st) {
    const pid = S.session.currentPresenterId, p = S.presenters?.[pid] || {}, n = st.by[pid];
    const wall = h('div', { class: 'wall' });
    B.wall = { box: wall, map: new Map(), pid, seeded: false, empty: h('div', { class: 'wall-empty' }, '휴대폰으로 응원 한마디를 보내 주세요') };
    return h('div', { class: 'live3' },
      h('div', { class: 'lv-head' },
        h('div', { class: 'lv-top reveal' }, n ? ball(n) : null, h('span', {}, n ? '번째 발표' : '발표')),
        h('div', { class: 'lv-name reveal' }, p.name || ''),
        projLine(p.title, 'lv-title reveal'),
        p.scored === false ? h('div', { class: 'lv-note reveal' }, '평가 없이 함께 듣는 발표입니다') : null),
      wall);
  }
  function updateWall(S) {
    const W = B.wall;
    if (!W) return;
    const list = Object.entries(S.cheers?.[W.pid] || {})
      .filter(([, c]) => c?.text)
      .sort((a, b) => (a[1].at || 0) - (b[1].at || 0) || (a[0] < b[0] ? -1 : 1));
    const show = list.slice(-WALL_MAX).reverse();   // 새 응원이 맨 앞
    const keep = new Set(show.map(([id]) => id));
    for (const [id, el] of W.map) if (!keep.has(id)) { el.remove(); W.map.delete(id); }
    show.forEach(([id, c], i) => {
      let el = W.map.get(id);
      if (!el) {
        const len = c.text.length;   // 긴 응원은 카드를 넓히고 글자를 조금 작게
        el = h('div', { class: `ck k${hue(id)}${len > 60 ? ' xl' : len > 30 ? ' lg' : ''}` }, c.text);
        W.map.set(id, el); if (W.seeded) el.classList.add('new');
      }
      if (W.box.children[i] !== el) W.box.insertBefore(el, W.box.children[i] || null);
    });
    if (!show.length) W.box.replaceChildren(W.empty); else W.empty.remove();
    W.box.dataset.n = show.length > 8 ? 'many' : show.length > 3 ? 'mid' : 'few';
    W.seeded = true;
    // 벽 아래로 잘리는 (오래된) 카드는 반만 보이지 않게 숨긴다
    requestAnimationFrame(() => {
      const bottom = W.box.getBoundingClientRect().bottom + 1;
      for (const el of W.box.children) { el.style.visibility = ''; if (el.getBoundingClientRect().bottom > bottom) el.style.visibility = 'hidden'; }
    });
  }
  // 지금 발표자 평가를 몇 명이 냈는지 (입장한 사람 중 발표자 본인 제외가 분모)
  function updateSubc(S, pid) {
    const el = B.subc, p = pid && S.presenters?.[pid];
    el.hidden = !p || p.scored === false;
    if (el.hidden) return;
    const n = Object.keys(S.scores?.[pid] || {}).length;
    const exp = Object.values(S.raters || {}).filter(r => r?.name && r.selfPresenterId !== pid).length;
    const b = el.querySelector('b');
    if (b.textContent !== String(n)) { const was = b.textContent; b.textContent = String(n); if (was !== '' && el.dataset.pid === pid) pop(b); }
    el.dataset.pid = pid;
    el.querySelector('small').textContent = `/ ${exp}명`;
    el.querySelector('.bar i').style.width = `${exp ? Math.min(100, n / exp * 100) : 0}%`;
    el.classList.toggle('full', exp > 0 && n >= exp);
  }
  // 전체 발표 종료: 발표 순서대로 한 명씩 ✓ 가 찍힌다 (시작하지 않은 발표는 흐리게)
  function closedBody(S, st) {
    const opened = S.session?.opened || {};
    const grid = h('div', { class: 'tb-grid' }, st.order.map((pid, i) => {
      const n = st.by[pid];
      const el = h('div', { class: `ts on fin${opened[pid] ? ' ok' : ''}` },
        h('span', { class: 'no' }, n ? ball(n) : h('i', {}, '–')), h('span', { class: 'nm' }, S.presenters?.[pid]?.name || ''));
      el.style.setProperty('--i', i);
      return el;
    }));
    grid.style.setProperty('--cols', st.order.length > 8 ? Math.ceil(st.order.length / 2) : Math.max(1, st.order.length));
    return h('div', { class: 'live2 fin-wrap' },
      h('div', { class: 'fin-t reveal' }, '모든 발표가 끝났습니다'),
      h('div', { class: 'fin-grid reveal' }, grid),
      h('div', { class: 'lv-title reveal' }, '잠시 후 시상이 있습니다'));
  }

  function buildBoard() {
    const body = h('div', { class: 'st-body' }), fl = h('div', { class: 'flash' });
    const scr = h('div', { class: 'screen xb' }, xbMark('corner-mark'), body, fl, xbBand());
    const sc = h('div', { class: 'subc', hidden: true }, h('span', { class: 'k' }, '평가 제출'), h('b'), h('small'), h('i', { class: 'bar' }, h('i')));
    scr.append(sc);
    B = { scr, body, flash: fl, sub: '', liveKey: '', wall: null, subc: sc };
    mount(root, scr);
  }

  function renderBoard(S) {
    const st = drawState(S.presenters, S.draw);   // update()에서 공개된 번호만 남긴 draw
    const loaded = !!S.draw && Object.keys(S.presenters || {}).length > 0;
    const ph = S.session?.phase || 'waiting', cur = S.session?.currentPresenterId;
    const sub = S.session?.screen === 'qr' ? 'lobby' : ph === 'closed' ? 'closed' : ph === 'live' && cur && S.presenters?.[cur] ? 'live' : 'lobby';
    if (sub !== B.sub) {
      B.sub = sub; B.liveKey = ''; B.wall = null;
      B.body.replaceChildren(sub === 'lobby' ? lobbyBody() : '');
      B.body.className = `st-body ${sub}`;
      B.scr.classList.toggle('lobby', sub === 'lobby');
    }
    if (sub === 'lobby') {
      // 새로 뽑힌 번호를 찾아 잠깐 크게
      if (ready && B.prevBy && loaded) for (const [pid, n] of Object.entries(st.by)) if (!B.prevBy[pid]) flash(n, S.presenters?.[pid]);
      updateLobby(S, st);
    } else {
      const p = S.presenters?.[cur] || {};
      const key = sub === 'live' ? `${cur}|${p.name}|${p.title}|${st.by[cur]}|${p.scored}`
        : `closed|${st.order.map(x => `${x}:${st.by[x] || ''}:${S.presenters?.[x]?.name}:${S.session?.opened?.[x] ? 1 : 0}`).join()}`;
      if (key !== B.liveKey) {
        B.liveKey = key; B.wall = null;
        B.body.replaceChildren(sub === 'live' ? liveBody(S, st) : closedBody(S, st));
        B.body.querySelectorAll('.reveal').forEach((el, i) => setTimeout(() => el.classList.add('in'), 80 + i * 160));
      }
      if (sub === 'live') updateWall(S);
    }
    updateSubc(S, sub === 'live' ? cur : null);
    B.prevBy = loaded ? st.by : null;   // 명단·추첨을 다 받은 뒤부터 새로 뽑힌 것만 알린다 (새로고침 때 옛 추첨이 뜨지 않게)
  }

  // ── 메인 화면: 타이틀 → (추첨이 시작되면) 타이틀 + 발표 순서 ─────
  function buildTitle() {
    const grid = h('div', { class: 'or-grid' }), cnt = h('span'), fl = h('div', { class: 'flash' });
    const main = h('div', { class: 'ttl-main' },
      img('xb-kicker-1line.png', 'kick', '2026 군-학 연계교육(후반기)'),
      img('xb-title-1line.png', 'ttl', 'AI 교육과정 성과공유회'),
      h('div', { class: 'ttl-when' }, `${EVENT.when} · ${EVENT.place}`),
      h('div', { class: 'tb' }, h('div', { class: 'tb-h' }, '발표 순서', cnt), grid));
    const scr = h('div', { class: 'screen xb ttl-sc' }, main, fl, xbBand());
    B = { scr, main, flash: fl, tb: { grid, cnt, map: new Map() }, prevBy: null, wd: null };
    mount(root, scr);
  }
  function renderTitle(S) {
    const st = drawState(S.presenters, S.draw), T = B.tb;
    const loaded = !!S.draw && Object.keys(S.presenters || {}).length > 0;
    // 아이패드에서 첫 사람이 [뽑기]를 누르는 순간 발표 순서판이 나타난다 (번호는 캡슐이 열리고 4.5초 뒤)
    const wd = !!S.drawStarted && st.N > 0;
    if (wd !== B.wd) {
      B.scr.classList.toggle('wd', wd);
      if (B.wd !== null && ready) { B.main.classList.remove('swap'); void B.main.offsetWidth; B.main.classList.add('swap'); }
      B.wd = wd;
    }
    const fresh = ready && B.prevBy && loaded ? Object.keys(st.by).filter(pid => !B.prevBy[pid]) : [];
    for (const pid of fresh) flash(st.by[pid], S.presenters?.[pid]);   // 가운데 크게 → 사라지면서 칸이 채워진다
    const newN = fresh.length ? st.by[fresh[fresh.length - 1]] : null;
    T.grid.style.setProperty('--rows', Math.max(1, Math.ceil(st.N / 2)));   // 두 줄: 왼쪽 1~7, 오른쪽 8~14
    st.slots.forEach((s, i) => {
      let el = T.map.get(s.n);
      if (!el) { el = h('div', { class: 'or' }, h('span', { class: 'no' }), h('span', { class: 'tx' }, h('b', { class: 'nm' }), h('span', { class: 'pt' }))); T.map.set(s.n, el); }
      const p = s.pid ? S.presenters?.[s.pid] : null, name = p?.name || '', title = p?.title || '';
      const k = `${s.pid || ''}|${name}|${title}`;
      if (el.dataset.k !== k) {
        el.dataset.k = k;
        el.querySelector('.no').replaceChildren(s.pid ? ball(s.n) : h('i', {}, String(s.n)));
        el.querySelector('.nm').textContent = name;
        el.querySelector('.pt').replaceChildren(...(title ? [h('span', { class: 'pj' }, '프로젝트명 : '), title] : []));
        el.classList.toggle('on', !!s.pid);
        if (!s.pid) el.classList.remove('new');
      }
      if (s.n === newN) { T.grid.querySelectorAll('.or.new').forEach(x => x.classList.remove('new')); void el.offsetWidth; el.classList.add('new'); }
      if (T.grid.children[i] !== el) T.grid.insertBefore(el, T.grid.children[i] || null);
    });
    for (const [n, el] of T.map) if (n > st.N) { el.remove(); T.map.delete(n); }
    T.cnt.textContent = st.N ? ` · ${Object.keys(st.by).length} / ${st.N}` : '';
    B.prevBy = loaded ? st.by : null;
  }

  // ── 심사기준: 채점 4항목 (문구는 config ITEMS 그대로) ────────
  function buildRules() {
    const scr = h('div', { class: 'screen xb rules-sc' }, xbMark('corner-mark'),
      h('div', { class: 'rl-wrap' },
        h('div', { class: 'rl-h reveal' }, '심사기준'),
        h('div', { class: 'rl-sub reveal' }, '휴대폰으로 항목마다 1 ~ 10점'),
        h('div', { class: 'rl-grid' }, ITEMS.map((it, i) => h('div', { class: `rl-card c${i} reveal` },
          h('span', { class: 'rl-no' }, String(i + 1).padStart(2, '0')),
          h('b', {}, it.label),
          h('p', {}, it.desc))))),
      xbBand());
    B = { scr };
    mount(root, scr);
    scr.querySelectorAll('.reveal').forEach((el, i) => setTimeout(() => el.classList.add('in'), 80 + i * 150));
  }

  // ── 시상 슬라이드 ───────────────────────────────────────
  const awardDots = key => { const i = REVEAL_ORDER.indexOf(key); return h('div', { class: 'steps' }, REVEAL_ORDER.map((_, j) => h('i', { class: j <= i ? 'on' : '' }))); };
  function slideView(sl) {
    switch (sl.kind) {
      case 'cover':
        return h('div', { class: 'stage cover' }, xbMark('big'),
          h('div', { class: 'cover-title reveal' }, '시상'),
          h('div', { class: 'wait-sub reveal' }, `2026. 12. 9. · ${EVENT.place}`));
      case 'award':
        return [awardDots(sl.key), h('div', { class: 'stage' },
          h('div', { class: 'award-big reveal' }, sl.label.replace('AI혁신상', 'AI 혁신상')),
          h('div', { class: 'meaning reveal' }, sl.meaning),
          h('div', { class: 'award-meta reveal' }, h('span', { class: 'cnt' }, `${sl.count}명`), prize(sl.prize)))];
      case 'winner': {
        const cm = sl.comments || [];
        const total = cm.join('').length, dense = total > 150 || cm.length > 3, tight = total > 220;
        return [awardDots(sl.key), h('div', { class: `stage win${dense ? ' dense' : ''}` },
          h('div', { class: 'award-pill' }, sl.label, sl.of > 1 ? h('span', {}, ` ${sl.idx} / ${sl.of}`) : ''),
          h('div', { class: 'winner-row reveal' }, laurel(false), h('div', { class: `winner ${cm.length ? 'with-cmt' : ''}` }, sl.name), laurel(true)),
          projLine(sl.title, 'ptitle reveal'),
          cm.length
            ? h('div', { class: `cmts${dense ? ' dense' : ''}${tight ? ' tight' : ''}` }, cm.map(c => h('div', { class: 'cmt reveal' }, c)))
            : h('div', { class: 'reveal' }, prize(sl.prize)))];
      }
      case 'finale':
        return h('div', { class: 'stage' },
          h('div', { class: 'finale-title reveal' }, '축하합니다'),
          h('div', { class: 'finale reveal' }, sl.groups.map(g => h('div', { class: 'fg' }, h('b', {}, g.label), h('span', {}, g.names.join(' · '))))));
      default:
        return h('div', { class: 'stage cover' }, xbMark('big'));
    }
  }
  function renderResult(S) {
    const slides = S.session.reveal || [];
    const step = Math.max(0, Math.min(slides.length - 1, S.session.resultStep || 0));
    const sl = slides[step];
    const key = `${step}|${JSON.stringify(sl)}`;
    if (key === slideKey) return;
    const stepChanged = !slideKey.startsWith(`${step}|`);
    slideKey = key;
    const cover = !sl || sl.kind === 'cover';
    mount(root, h('div', { class: 'screen xb aw' }, cover ? null : xbMark('corner-mark'), slideView(sl || {}), xbBand()));
    const els = [...root.querySelectorAll('.reveal')];
    if (!stepChanged) return els.forEach(el => el.classList.add('in'));
    // 수상자 장: 이름 → 제목 → 응원을 차례로. 상 소개 장: 바로
    const t0 = sl?.kind === 'winner' ? 700 : 150, gap = sl?.kind === 'winner' ? 900 : 350;
    els.forEach((el, i) => setTimeout(() => el.classList.add('in'), t0 + i * gap));
  }

  const api = {
    update(S0) {
      lastS = S0;
      const S = { ...S0, draw: visibleDraw(S0), drawStarted: Object.keys(S0.draw?.by || {}).length > 0 };
      const ph = S.session?.phase, scr = S.session?.screen;
      const want = scr === 'title' ? 'title' : scr === 'rules' ? 'rules' : scr === 'qr' ? 'board'
        : ph === 'result' && (S.session.reveal || []).length ? 'result' : ph === 'title' ? 'title' : ph === 'rules' ? 'rules' : 'board';
      if (want !== mode) { mode = want; slideKey = ''; if (want === 'board') buildBoard(); if (want === 'title') buildTitle(); if (want === 'rules') buildRules(); }
      if (mode === 'result') renderResult(S); else if (mode === 'board') renderBoard(S); else if (mode === 'title') renderTitle(S);
      ready = true;
    }
  };
  return api;
}
