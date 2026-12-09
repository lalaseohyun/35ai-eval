// draw.js — 발표 순서 추첨. 번호 자리는 한 번 잡으면 덮어쓸 수 없다 (규칙: !data.exists()).
//   두 사람이 같은 번호를 동시에 잡으면 늦은 쪽이 거절되고, 남은 번호로 다시 뽑는다.
import { safeWrite, P, be } from './db.js';
import { drawState } from './roster.js';

/** pid의 번호를 뽑는다. n을 주면 그 번호로 (진행자 지정). → { ok, n, already?, error? } */
export async function claimSlot(pid, presenters, n = null, { show = false } = {}) {
  for (let i = 0; i < 6; i++) {
    const st = drawState(presenters, (await be().get(P('draw')).catch(() => null)) || {});
    if (st.by[pid]) return { ok: true, n: st.by[pid], already: true };
    if (n !== null && !st.free.includes(n)) return { ok: false, error: 'TAKEN' };
    if (!st.free.length) return { ok: false, error: 'FULL' };
    const pick = n ?? st.free[Math.floor(Math.random() * st.free.length)];
    const val = { [`slots/${pick}`]: pid, [`by/${pid}`]: pick, [`at/${pid}`]: Date.now() };
    if (show) val[`shown/${pid}`] = Date.now();   // 진행자가 대신 넣을 때는 바로 빔에
    const res = await safeWrite(P('draw'), val, { mode: 'update' });
    if (res.ok) return { ok: true, n: pick };
    if (!['PERMISSION_DENIED', 'VERIFY_MISMATCH'].includes(res.error)) return res;
  }
  return { ok: false, error: 'BUSY' };
}

/** 한 사람의 번호를 지운다 (진행자) */
export const releaseSlot = (pid, n) => safeWrite(P('draw'), { [`slots/${n}`]: null, [`by/${pid}`]: null, [`at/${pid}`]: null, [`shown/${pid}`]: null }, { mode: 'update', verify: false });

/** 아이패드에서 캡슐이 열려 번호가 공개됐다 → 이때부터 빔(진행 화면)에 뜬다 */
export const markShown = pid => safeWrite(P(`draw/shown/${pid}`), Date.now(), { verify: false });
