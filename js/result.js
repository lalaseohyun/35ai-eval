// result.js — ③ 결과발표 (빔프로젝터 16:9). 진행자 암호 없이 열린다. 점수는 받지 않는다.
import { init, P, DEMO } from './db.js';
import { EVENT } from './config.js';
import { h, aiMark, mount, laurel } from './ui.js';

const root = document.getElementById('app');
const S = { session: {}, presenters: {}, key: '' };
let qrSvg = null;

function qr() {
  if (qrSvg === null) {
    try { const c = window.qrcode(0, 'M'); c.addData(EVENT.joinUrl); c.make(); qrSvg = c.createSvgTag({ scalable: true, margin: 0 }); }
    catch { qrSvg = ''; }
  }
  return h('div', { class: 'qr', html: qrSvg });
}

const frame = () => [h('div', { class: 'dots' }), h('div', { class: 'frame' }), ...['tl', 'tr', 'bl', 'br'].map(c => h('i', { class: `corner ${c}` }))];
const logos = () => h('img', { class: 'logos', src: '../assets/logos_white_transparent.png', alt: '한국IT서비스산업협회 · 전북대학교 SW중심대학사업단 · 제35보병사단 · 라인교육연구소' });
const prize = p => h('div', { class: 'prize' }, p[0] && h('span', { class: 'star' }, '✳'), p[0] && h('span', { class: 'cl' }, p[0]), h('span', {}, p[1]));

function waitStage() {
  const s = S.session, ph = s.phase || 'waiting', pid = s.currentPresenterId, p = pid && S.presenters?.[pid];
  if (p && (ph === 'presenting' || ph === 'scoring')) {
    const g = s.progress;
    return h('div', { class: 'stage' },
      aiMark(EVENT.title),
      h('div', { class: 'now-line', style: { marginTop: '3cqw' } }, ph === 'scoring' ? '채점 중' : '지금 발표'),
      h('div', { class: 'now-name chrome' }, p.name),
      h('div', { class: 'now-title' }, p.title),
      g && p.scored !== false && ph === 'scoring' && h('div', { class: 'now-prog' },
        h('div', { class: 'bar' }, h('i', { style: { width: `${g.expected ? Math.min(100, g.submitted / g.expected * 100) : 0}%` } })),
        h('div', { class: 't' }, `제출 ${g.submitted} / ${g.expected}명`)));
  }
  return h('div', { class: 'stage wait' },
    aiMark(EVENT.title),
    h('div', { class: 'wait-sub' }, ph === 'closed' ? '모든 발표가 끝났습니다 · 잠시 후 시상이 있습니다' : `${EVENT.subtitle} · ${EVENT.place}`),
    ph !== 'closed' && h('div', { class: 'wait-url' }, qr(), h('div', { class: 'u' }, h('small', {}, '와이파이 끄고 데이터로 접속'), EVENT.joinLabel)),
    h('div', { class: 'wait-count' }, '지금 ', h('b', {}, String(s.online || 0)), '명 접속 중'));
}

function awardStage(a, idx, total) {
  const n = a.winners.length;
  const steps = h('div', { class: 'steps' }, ...Array.from({ length: total }, (_, i) => h('i', { class: i <= idx ? 'on' : '' })));
  const head = [aiMark(EVENT.title), h('div', { class: 'award chrome' }, a.label.replace('AI혁신상', 'AI 혁신상')), h('div', { class: 'meaning' }, a.meaning)];
  let body;
  if (n === 1) {
    const w = a.winners[0];
    body = [h('div', { class: 'winner-row reveal' }, laurel(false), h('div', { class: 'winner chrome' }, w.name), laurel(true)),
      h('div', { class: 'ptitle reveal' }, w.title),
      h('div', { class: 'reveal' }, prize(a.prize)),
      (w.comments || []).length ? h('div', { class: 'cmts reveal' }, w.comments.map(c => h('span', {}, c))) : null];
  } else {
    body = [h('div', { class: `multi n${n}` }, a.winners.map(w => h('div', { class: 'w reveal' }, h('div', { class: 'nm chrome' }, w.name), h('div', { class: 'tt' }, w.title)))),
      h('div', { class: 'reveal' }, prize(a.prize))];
  }
  return [steps, h('div', { class: 'stage' }, head, body)];
}

function render() {
  const s = S.session, ph = s.phase, step = s.resultStep || 0, rev = s.reveal || [];
  let key, content;
  if (ph === 'result' && step > 0 && rev[step - 1]) {
    key = `award|${step}|${JSON.stringify(rev[step - 1])}`;
    content = awardStage(rev[step - 1], step - 1, rev.length);
  } else if (ph === 'result') {
    key = 'ceremony';
    content = [h('div', { class: 'stage wait' }, aiMark(EVENT.title), h('div', { class: 'award chrome', style: { marginTop: '3cqw' } }, '시상'), h('div', { class: 'wait-sub' }, `${EVENT.subtitle} · ${EVENT.place}`))];
  } else {
    key = `wait|${ph}|${s.currentPresenterId}|${JSON.stringify(s.progress)}|${s.online}|${S.presenters?.[s.currentPresenterId]?.name}`;
    content = [waitStage()];
  }
  if (key === S.key) return;
  const isAward = key.startsWith('award') && !S.key.startsWith(key.split('|').slice(0, 2).join('|'));
  S.key = key;
  mount(root, h('div', { class: 'screen' }, frame(), content, logos()));
  if (isAward) {
    // 상 이름 먼저 → 2.5초 뒤 수상자 (여러 명이면 한 명씩)
    const els = [...root.querySelectorAll('.reveal')];
    els.forEach((el, i) => setTimeout(() => el.classList.add('in'), 2500 + i * 700));
  } else root.querySelectorAll('.reveal').forEach(el => el.classList.add('in'));
}

async function main() {
  if (DEMO) document.body.append(h('div', { class: 'demo-badge' }, 'DEMO'));
  mount(root, h('div', { class: 'screen' }, frame(), h('div', { class: 'stage wait' }, aiMark(EVENT.title)), logos()));
  const be = await init();
  await be.signIn().catch(() => {});
  be.watch(P('session'), v => { S.session = v || {}; render(); });
  be.watch(P('presenters'), v => { S.presenters = v || {}; render(); });
  // F 키 또는 더블클릭 = 전체화면
  const fs = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  addEventListener('keydown', e => { if (e.key === 'f' || e.key === 'F') fs(); });
  addEventListener('dblclick', fs);
}
main();
