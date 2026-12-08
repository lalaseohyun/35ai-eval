// ui.js — 작은 DOM 도우미
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

/** AI▮▮▮ 로고타입 */
export const aiMark = (text) => h('span', { class: 'ai-mark' },
  h('span', { class: 'ai' }, 'AI', h('span', { class: 'bars' }, ...Array.from({ length: 7 }, () => h('i')))),
  h('span', { class: 'txt' }, text));

export const mount = (root, ...nodes) => { root.replaceChildren(...nodes.flat()); };

export const store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 비공개 모드 */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* */ } }
};

/** 번호 동그라미. 색은 X배너 AI 막대 7색을 번호 차례로 */
export const ball = (n, cls = '') => h('span', { class: `ball c${(Math.max(1, n) - 1) % 7}${cls ? ` ${cls}` : ''}` }, h('b', {}, String(n)));

/** X배너 로고타입 그림 (2026 군-학 연계교육(후반기) / AI 교육과정 성과공유회) */
const asset = f => new URL(`../assets/${f}`, import.meta.url).href;
export const xbMark = (cls = '', { kicker = true, small = false } = {}) => h('div', { class: `xb-mark ${cls}` },
  kicker ? h('img', { class: 'kick', src: asset('xb-kicker.png'), alt: '2026 군-학 연계교육(후반기)' }) : null,
  h('img', { class: 'ttl', src: asset(small ? 'xb-title-sm.png' : 'xb-title.png'), alt: 'AI 교육과정 성과공유회' }));
/** 아래 밝은 로고 판 */
export const xbBand = () => h('div', { class: 'xb-band' }, h('img', { src: asset('xb-logos.png'), alt: '한국IT서비스산업협회 · 전북대학교 SW중심대학사업단 · 제35보병사단 · 라인교육연구소' }));
/** "프로젝트명 : 제목" */
export const projLine = (title, cls = '') => title ? h('div', { class: cls }, h('span', { class: 'pj' }, '프로젝트명 : '), title) : null;

export const laurel = (flip) => {
  const s = `<svg class="laurel" viewBox="0 0 60 100" fill="none" stroke="currentColor" stroke-width="2.4"${flip ? ' style="transform:scaleX(-1)"' : ''}><path d="M48 96 C20 80 10 50 22 8"/><g fill="currentColor" stroke="none"><ellipse cx="14" cy="20" rx="3.2" ry="8" transform="rotate(-30 14 20)"/><ellipse cx="11" cy="36" rx="3.2" ry="8" transform="rotate(-50 11 36)"/><ellipse cx="11" cy="52" rx="3.2" ry="8" transform="rotate(-65 11 52)"/><ellipse cx="16" cy="68" rx="3.2" ry="8" transform="rotate(-80 16 68)"/><ellipse cx="27" cy="82" rx="3.2" ry="8" transform="rotate(-95 27 82)"/><ellipse cx="27" cy="22" rx="2.8" ry="7" transform="rotate(25 27 22)"/><ellipse cx="25" cy="40" rx="2.8" ry="7" transform="rotate(10 25 40)"/><ellipse cx="27" cy="57" rx="2.8" ry="7" transform="rotate(-5 27 57)"/><ellipse cx="34" cy="72" rx="2.8" ry="7" transform="rotate(-20 34 72)"/></g></svg>`;
  const t = document.createElement('template'); t.innerHTML = s; return t.content.firstChild;
};
