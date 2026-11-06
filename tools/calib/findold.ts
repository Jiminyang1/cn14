// 找几局活到老的人生来读：npm run calib -- findold <起始种子> <局数>。和 npm run life 一样小步推进、按自动抉择选，
// 每局打一行：种子、寿命、家境、城乡、做得最久的那一行、每月养老金、职工养老保险交了几年、离世时的存款
// @ts-nocheck —— 统计用的一次性脚本，不做类型检查
import * as E from './lib';
import { applyInput } from '../../src/game/replay';
const from = +process.argv[3] || 1, n = +process.argv[4] || 200;
for (let seed = from; seed < from + n; seed++) {
  E.newLife(seed); const L = E.S; L.auto = false; let g = 0;
  while (L.phase === 'life' && g++ < 200000) {
    const P = L.pending;
    if (P && P.type === 'dec') applyInput({ a: L.age, t: L.t, type: 'decide', id: P.id, k: E.autoPick(P.d) });
    else if (P) L.pending = null; else E.tick(1);
  }
  const mw = E.mainWork(L).job;
  console.log(seed, L.death.age, 'q' + L.q, L.rural ? '农' : '城', mw, 'pen' + Math.round((L.pension || 0) / 12), 'peny' + Math.round(L.pen?.y || 0), 'cash' + Math.round(L.money / 1e4));
}
