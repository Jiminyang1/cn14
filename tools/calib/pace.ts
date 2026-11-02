// 校准：pace。按界面的节奏（每帧 1/60 秒，倍数平滑地跟上 src/game/pace.ts 的 paceK）跑完整的一生，
// 看一生大约几分钟、每个年龄段一年实际走几秒。改了节奏常量、加了很多抉择或回响以后跑一下，把结果填回 pace.ts 的 SEC_*。
// 不算做抉择的时间和人生大事的停顿。运行：npm run calib -- pace [N]（加 --flat 看原来一年 40 秒、6 岁以前快一倍的节奏）
import * as E from './lib';
import { YEAR_SEC, lifeMin, paceK } from '../../src/game/pace';

const N = +process.argv[3] || 30, flat = process.argv.includes('--flat');
const EASE = 0.5, DT = 1 / 60; // 和 controller.ts 的主循环一样
const secAt = new Array(120).fill(0), yrsAt = new Array(120).fill(0);
let tot = 0, totLe = 0, totEst = 0;
for (let i = 0; i < N; i++) {
  E.newLife((9001 + i * 7919) | 0);
  const L = E.S; L.auto = false;
  let sec = 0, cur = 1;
  for (let g = 0; L.phase === 'life' && g < 2e6; g++) {
    const P = L.pending;
    if (P && P.type === 'dec') { E.resolveDec(P.id, P.d, E.autoPick(P.d)); continue; }
    if (P) { L.pending = null; continue; }
    const k = flat ? (L.age < 6 ? 2 : 1) : paceK(L);
    cur = flat ? k : cur + (k - cur) * Math.min(1, DT / EASE);
    const a = L.age, t0 = L.t;
    E.tick(DT * cur / YEAR_SEC);
    sec += DT; secAt[a] += DT; yrsAt[a] += (L.age === a ? L.t : 1) - t0;
  }
  const le = E.leOf(L.born, L.sex, L.rural);
  tot += sec; totLe += le; totEst += lifeMin(le);
}
const br = (a0: number, a1: number) => { let s = 0, y = 0; for (let a = a0; a < a1; a++) { s += secAt[a]; y += yrsAt[a]; } return +(s / Math.max(1e-9, y)).toFixed(1); };
console.log(JSON.stringify({
  n: N, 一生几分钟: +(tot / N / 60).toFixed(1), 预期寿命: +(totLe / N).toFixed(1), 登记表估计几分钟: +(totEst / N).toFixed(1),
  一年几秒: { '0-5': br(0, 6), '6-59': br(6, 60), '60+': br(60, 120), '6-19': br(6, 20), '20-39': br(20, 40), '40-59': br(40, 60), '60-79': br(60, 80), '80+': br(80, 120) },
}, null, 1));
