// roster.js — 동그라미 명단(발표자 + 참관)과 입장자 매칭. 순수 함수
import { OBSERVERS } from './config.js';

export const norm = s => String(s || '').replace(/\s+/g, '').toLowerCase();

/** 발표자(명단 번호 순) + 참관 → [{ id, name, role, presenterId }] */
export function buildRoster(presenters = {}) {
  const ps = Object.entries(presenters || {})
    .filter(([, p]) => p?.name)
    .sort((a, b) => (a[1].order ?? 99) - (b[1].order ?? 99))
    .map(([pid, p]) => ({ id: pid, name: p.name, role: null, presenterId: pid }));
  const os = Object.entries(OBSERVERS)
    .sort((a, b) => a[1].order - b[1].order)
    .map(([id, o]) => ({ id, name: o.name, role: o.role, presenterId: null }));
  return [...ps, ...os];
}

/**
 * 발표 순서 추첨 상태. 번호는 1 ~ 발표자 수. draw = { slots:{ n: pid }, by:{ pid: n } }
 * → { N, by, slots:[{n,pid}], free:[n], undrawn:[pid], order:[pid] }
 *   order = 뽑은 번호 순 + 아직 안 뽑은 사람(명단 순)
 */
export function drawState(presenters = {}, draw = {}) {
  const pids = Object.entries(presenters || {})
    .filter(([, p]) => p?.name)
    .sort((a, b) => (a[1].order ?? 99) - (b[1].order ?? 99))
    .map(([pid]) => pid);
  const by = {};
  for (const pid of pids) { const n = draw?.by?.[pid]; if (Number.isInteger(n) && n > 0) by[pid] = n; }
  const N = Math.max(pids.length, 0, ...Object.values(by));
  const owner = Object.fromEntries(Object.entries(by).map(([pid, n]) => [n, pid]));
  const slots = Array.from({ length: N }, (_, i) => ({ n: i + 1, pid: owner[i + 1] || null }));
  // slots 는 RTDB가 배열로 돌려줄 수 있으므로 번호로만 읽는다
  const taken = new Set(Object.values(by));
  for (let n = 1; n <= N; n++) if (draw?.slots?.[n]) taken.add(n);
  const free = slots.filter(s => !taken.has(s.n)).map(s => s.n);
  const undrawn = pids.filter(pid => !(pid in by));
  return { N, by, slots, free, undrawn, order: [...slots.filter(s => s.pid).map(s => s.pid), ...undrawn] };
}

/** 입력한 이름에 명단 이름이 통째로 들어 있으면 일치 ("박진표 대대장" → 박진표) */
export function matchRoster(roster, typed) {
  const t = norm(typed);
  if (!t) return [];
  const exact = roster.filter(r => norm(r.name) === t);
  return exact.length ? exact : roster.filter(r => norm(r.name).length >= 2 && t.includes(norm(r.name)));
}

/**
 * 화면에 그릴 동그라미 목록. 명단 동그라미 먼저, 명단에 없는 입장자는 뒤에 하나씩.
 * → [{ key, name, role, presenterId, uids:[], joined, online }]
 */
export function circles(roster, raters = {}, presence = {}) {
  const ids = new Set(roster.map(r => r.id));
  const byRoster = new Map(roster.map(r => [r.id, []]));
  const extras = [];
  for (const [uid, r] of Object.entries(raters || {})) {
    if (!r?.name) continue;
    if (r.rosterId && ids.has(r.rosterId)) byRoster.get(r.rosterId).push(uid);
    else extras.push([uid, r]);
  }
  const on = uid => !!presence?.[uid];
  const out = roster.map(r => {
    const uids = byRoster.get(r.id);
    return { key: r.id, name: r.name, role: r.role, presenterId: r.presenterId, uids, joined: uids.length > 0, online: uids.some(on) };
  });
  extras.sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
  for (const [uid, r] of extras) {
    out.push({ key: uid, name: r.name, role: null, presenterId: r.selfPresenterId || null, uids: [uid], joined: true, online: on(uid), extra: true });
  }
  return out;
}
