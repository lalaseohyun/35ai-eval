// stage.js — 빔 무대 (16:9). 진행자 화면 바로 위에 깔린다. 모양은 X배너(261201_AI교육과정성과공유회_x배너) 그대로
//   대기: 왼쪽 큰 QR · 오른쪽 입장한 사람 동그라미 · 아래 발표 순서판(추첨되는 대로 공이 찬다)
//   발표: 지금 발표자 크게 · 아래 발표 순서판 (진행자는 순서판 이름을 눌러 발표를 바꾼다)
//   시상: 상 소개 → 수상자 한 명씩 + 응원·피드백
import { EVENT, REVEAL_ORDER } from './config.js';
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

export function createStage(root, { onSlot = null } = {}) {
  let mode = '', B = null, ready = false, slideKey = '';

  // ── 발표 순서판 ─────────────────────────────────────────
  function updateRail(S, st) {
    const R = B.rail, cur = S.session?.currentPresenterId, opened = S.session?.opened || {};
    if (R.n !== st.slots.length) { R.box.replaceChildren(); R.map = new Map(); R.n = st.slots.length; }
    for (const s of st.slots) {
      let el = R.map.get(s.n);
      if (!el) {
        el = h(onSlot ? 'button' : 'div', { class: 'slot' }, h('span', { class: 'sb' }), h('span', { class: 'sn' }));
        if (onSlot) el.addEventListener('click', e => onSlot(el._slot, e));
        R.box.append(el); R.map.set(s.n, el);
      }
      el._slot = s;
      const p = s.pid && S.presenters?.[s.pid];
      const was = el.dataset.pid;   // 새로 만든 자리는 undefined
      if (was !== (s.pid || '')) {
        el.dataset.pid = s.pid || '';
        el.querySelector('.sb').replaceChildren(s.pid ? ball(s.n) : h('i', {}, String(s.n)));
        if (s.pid && was === '' && ready) pop(el);
      }
      el.querySelector('.sn').textContent = p ? p.name : '';
      el.classList.toggle('empty', !s.pid);
      el.classList.toggle('now', !!s.pid && s.pid === cur);
      el.classList.toggle('done', !!s.pid && s.pid !== cur && !!opened[s.pid]);
      el.classList.toggle('ex', p?.scored === false);
    }
    const drawn = st.N - st.free.length;
    R.head.replaceChildren('발표 순서', h('span', {}, drawn < st.N ? ` · 추첨 ${drawn} / ${st.N}` : ''));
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

  // ── 발표 중 ─────────────────────────────────────────────
  function liveBody(S, st) {
    const pid = S.session.currentPresenterId, p = S.presenters?.[pid] || {}, n = st.by[pid];
    const ex = p.scored === false;
    return h('div', { class: 'live2' },
      h('div', { class: 'lv-top reveal' }, n ? ball(n) : null, h('span', {}, n ? '번째 발표' : '발표')),
      h('div', { class: 'lv-name reveal' }, p.name || ''),
      projLine(p.title, 'lv-title reveal'),
      h('div', { class: 'lv-note reveal' }, ex ? '평가 없이 함께 듣는 발표입니다' : [h('i', { class: 'pulse' }), '휴대폰에 채점표가 열렸습니다']));
  }
  const closedBody = () => h('div', { class: 'live2' },
    h('div', { class: 'lv-name reveal', style: { fontSize: '6.4cqw' } }, '모든 발표가 끝났습니다'),
    h('div', { class: 'lv-title reveal' }, '잠시 후 시상이 있습니다'));

  function buildBoard() {
    const rail = h('div', { class: `rail${onSlot ? ' click' : ''}` }), head = h('div', { class: 'rail-h' });
    const body = h('div', { class: 'st-body' }), fl = h('div', { class: 'flash' });
    const scr = h('div', { class: 'screen xb' }, xbMark('corner-mark'), body, head, rail, fl, xbBand());
    B = { scr, rail: { box: rail, head, map: new Map(), n: -1 }, body, flash: fl, sub: '', liveKey: '' };
    mount(root, scr);
  }

  function renderBoard(S) {
    const st = drawState(S.presenters, S.draw);
    const loaded = !!S.draw && Object.keys(S.presenters || {}).length > 0;
    const ph = S.session?.phase || 'waiting', cur = S.session?.currentPresenterId;
    const sub = ph === 'closed' ? 'closed' : ph === 'live' && cur && S.presenters?.[cur] ? 'live' : 'lobby';
    if (sub !== B.sub) {
      B.sub = sub; B.liveKey = '';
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
      const key = sub === 'live' ? `${cur}|${p.name}|${p.title}|${st.by[cur]}|${p.scored}` : 'closed';
      if (key !== B.liveKey) {
        B.liveKey = key;
        B.body.replaceChildren(sub === 'live' ? liveBody(S, st) : closedBody());
        B.body.querySelectorAll('.reveal').forEach((el, i) => setTimeout(() => el.classList.add('in'), 80 + i * 160));
      }
    }
    B.prevBy = loaded ? st.by : null;   // 명단·추첨을 다 받은 뒤부터 새로 뽑힌 것만 알린다 (새로고침 때 옛 추첨이 뜨지 않게)
    updateRail(S, st);
  }

  // ── 입장 전 첫 화면: 타이틀만 ────────────────────────────
  function buildTitle() {
    mount(root, h('div', { class: 'screen xb ttl-sc' },
      h('div', { class: 'ttl-main' },
        img('xb-kicker-1line.png', 'kick', '2026 군-학 연계교육(후반기)'),
        img('xb-title-1line.png', 'ttl', 'AI 교육과정 성과공유회'),
        h('div', { class: 'ttl-when' }, `${EVENT.when} · ${EVENT.place}`)),
      xbBand()));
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
        const dense = cm.join('').length > 150 || cm.length > 3;
        return [awardDots(sl.key), h('div', { class: `stage win${dense ? ' dense' : ''}` },
          h('div', { class: 'award-pill' }, sl.label, sl.of > 1 ? h('span', {}, ` ${sl.idx} / ${sl.of}`) : ''),
          h('div', { class: 'winner-row reveal' }, laurel(false), h('div', { class: `winner ${cm.length ? 'with-cmt' : ''}` }, sl.name), laurel(true)),
          projLine(sl.title, 'ptitle reveal'),
          cm.length
            ? h('div', { class: `cmts ${dense ? 'dense' : ''}` }, cm.map(c => h('div', { class: 'cmt reveal' }, c)))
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

  return {
    update(S) {
      const ph = S.session?.phase;
      const want = ph === 'result' && (S.session.reveal || []).length ? 'result' : ph === 'title' ? 'title' : 'board';
      if (want !== mode) { mode = want; slideKey = ''; if (want === 'board') buildBoard(); if (want === 'title') buildTitle(); }
      if (mode === 'result') renderResult(S); else if (mode === 'board') renderBoard(S);
      ready = true;
    }
  };
}
