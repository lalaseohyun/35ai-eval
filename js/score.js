// score.js — 집계와 수상자 산출. 순수 함수 (DOM·DB 없음)
import { ITEMS, AWARDS } from './config.js';

const KEYS = ITEMS.map(i => i.key);
const valid = s => s && KEYS.every(k => Number.isInteger(s[k]) && s[k] >= 1 && s[k] <= 10);

/**
 * presenters: { pid: {name,title,scored,...} }
 * scores:     { pid: { uid: {value,capability,creativity,growth,comment,at} } }
 * raters:     { uid: { name, selfPresenterId } }
 * → [{ pid, name, title, n, avg:{value..}, total, creativityScore, valueScore, comments:[] }]
 *   평가 제외(scored:false)는 빠진다. 평가자가 0명이면 total = null.
 */
export function aggregate(presenters = {}, scores = {}, raters = {}) {
  const rows = [];
  for (const [pid, p] of Object.entries(presenters || {})) {
    if (!p || p.scored === false) continue;
    const list = Object.entries(scores?.[pid] || {})
      .filter(([uid, s]) => valid(s) && raters?.[uid]?.selfPresenterId !== pid)   // 자기 채점 제외
      .map(([, s]) => s);
    const n = list.length;
    const avg = {};
    for (const k of KEYS) avg[k] = n ? list.reduce((a, s) => a + s[k], 0) / n : null;
    const total = n ? KEYS.reduce((a, k) => a + avg[k], 0) : null;
    rows.push({
      pid, name: p.name, title: p.title, order: p.order ?? 99, n, avg, total,
      // 특화항목 평균(10점)을 40점 척도로 맞춘 뒤 20% 가중
      innovationScore: total,
      creativityScore: n ? total * 0.8 + avg.creativity * 4 * 0.2 : null,
      valueScore: n ? total * 0.8 + avg.value * 4 * 0.2 : null,
      growthScore: total,
      comments: list.map(s => (s.comment || '').trim()).filter(Boolean)
    });
  }
  return rows.sort((a, b) => (b.total ?? -1) - (a.total ?? -1) || a.order - b.order);
}

const EPS = 1e-9;
const eq = (a, b) => a !== null && b !== null && Math.abs(a - b) < EPS;

/**
 * 상위 상부터 차례로 뽑는다. 이미 받은 사람은 다음 상 후보에서 빠진다.
 * overrides: { awardKey: [pid, ...] } — 동점일 때 진행자가 고른 결과
 * → [{ key, label, count, winners:[row], tie:{ cut, candidates:[row] } | null }]
 *   tie: 마지막 자리와 같은 점수인 후보가 자리 밖에도 있을 때. candidates = 그 점수의 전원
 */
export function pickWinners(rows, overrides = {}) {
  const taken = new Set();
  const out = [];
  for (const a of AWARDS) {
    const field = `${a.key}Score`;
    const pool = rows
      .filter(r => !taken.has(r.pid))
      .sort((x, y) => (y[field] ?? -1) - (x[field] ?? -1) || x.order - y.order);
    let winners = pool.slice(0, a.count);
    let tie = null;
    const last = winners[winners.length - 1];
    if (last && last[field] !== null) {
      const same = pool.filter(r => eq(r[field], last[field]));
      const inside = winners.filter(r => eq(r[field], last[field]));
      if (same.length > inside.length) tie = { seats: inside.length, candidates: same, score: last[field] };
    }
    const ov = overrides?.[a.key];
    if (ov && ov.length === a.count && ov.every(pid => pool.some(r => r.pid === pid))) {
      winners = ov.map(pid => pool.find(r => r.pid === pid));
    }
    winners.forEach(r => taken.add(r.pid));
    out.push({ key: a.key, label: a.label, count: a.count, field, winners, tie, overridden: !!ov });
  }
  return out;
}

export const fmt = (v, d = 2) => (v === null || v === undefined ? '—' : v.toFixed(d));
