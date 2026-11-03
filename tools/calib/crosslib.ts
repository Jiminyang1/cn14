// 跨局重复的算法：calib cross 和 tests/deck.test.ts 共用。
// 和界面一样小步推进、抉择按自动抉择选；句子里的数字抹成 #，这一生里出现过的人名抹成「某」，抉择那一行不算。
// 每句话记下来源，看重复出在哪里：
//   day   日常（content/daily.ts、flavor.ts），这一生手里的牌
//   spare 日常里补的牌（这个年纪手里的牌用完了，从牌堆里补的：缺句子的地方）
//   deck  进牌的小事件（content/deck.ts 的 DECK_EV）
//   act   行动（actions.ts 的 doAct，条目的 id 是 act_ 加行动名；自动抉择打开时自动的人生会做）
//   ev    别的事件、抉择的结果、状态变化：结构性的，不进牌
import * as E from '../../src/engine';

export type Src = 'day' | 'spare' | 'deck' | 'act' | 'ev';
// dup：一局里第二次读到的同一句（日常、行动），应该是 0
export interface LifeRead { seed: number; years: number; lines: Map<string, Src>; day: number; dup: string[]; spare: { a: number; t: string }[] }
export interface Cross {
  lives: LifeRead[];
  ratios: number[];                 // 第 i+2 局里前面几局读过的句子占几成
  seen: Map<string, number>;        // 句子 → 出现在几局（补的牌不算在里面：看的是手里的牌）
  seenAll: Map<string, number>;     // 句子 → 出现在几局（全算）
  src: Map<string, Src>;            // 句子 → 来源（第一次读到时）
}

export const seedsOf = (n: number, s0 = 20261) => Array.from({ length: n }, (_, i) => (s0 + i * 7919) | 0);

export function live(seed: number, auto = false, dt = 0.37) {
  E.newLife(seed);
  const L = E.S;
  L.auto = auto;
  let g = 0;
  while (L.phase === 'life' && g++ < 200000) {
    const P = L.pending;
    if (P && P.type === 'dec') E.resolveDec(P.id, P.d, E.autoPick(P.d));
    else if (P) L.pending = null;
    else E.tick(dt);
  }
  return L;
}
// 这一生里有名字的人：抹掉，同一句模板换了人名也算同一句
function namesOf(L: any): string[] {
  const out = new Set<string>([L.name]);
  const add = (n?: string) => { if (n && n.length >= 2) out.add(n); };
  const f = L.fam || {};
  add(f.dad?.name); add(f.mom?.name); add(f.partner?.name); add(f.dating?.name);
  for (const k of f.kids || []) add(k.name);
  for (const s of f.sibs || []) add(s.name);
  for (const l of L.loves || []) add(l.name);
  for (const p of Object.values(L.ppl || {}) as any[]) add(p?.name);
  return [...out].sort((a, b) => b.length - a.length);
}
const norm = (t: string, names: string[]) => { let s = t.replace(/\d+(\.\d+)?/g, '#'); for (const n of names) s = s.split(n).join('某'); return s; };
export function cross(seeds: number[], auto = false, dt = 0.37): Cross {
  const lives: LifeRead[] = [], seen = new Map<string, number>(), seenAll = new Map<string, number>(), src = new Map<string, Src>(), ratios: number[] = [];
  for (const [i, seed] of seeds.entries()) {
    E.DAY_SPARE.length = 0;
    const L = live(seed, auto, dt), names = namesOf(L);
    const spareT = new Set(E.DAY_SPARE.map(x => norm(x.t, names)));
    const lines = new Map<string, Src>();
    let day = 0;
    const dup: string[] = [];
    for (const e of L.log) {
      if (e.k === 'choice') continue;
      const s = norm(e.t, names);
      const c: Src = e.k === 'day' ? (spareT.has(s) ? 'spare' : 'day') : e.id && E.DECK_EV.has(e.id) ? 'deck' : e.id?.startsWith('act_') ? 'act' : 'ev';
      if (e.k === 'day') day++;
      if ((c === 'day' || c === 'spare' || c === 'act') && lines.has(s)) dup.push(s);
      lines.set(s, c);
    }
    const old = [...lines.keys()].filter(s => seenAll.has(s)).length;
    if (i > 0) ratios.push(old / lines.size);
    for (const [s, c] of lines) {
      seenAll.set(s, (seenAll.get(s) || 0) + 1);
      if (c !== 'spare') seen.set(s, (seen.get(s) || 0) + 1);
      if (!src.has(s) || src.get(s) === 'spare') src.set(s, c);
    }
    lives.push({ seed, years: L.age + 1, lines, day, dup, spare: [...E.DAY_SPARE] });
  }
  return { lives, ratios, seen, seenAll, src };
}
export const mean = (xs: number[]) => xs.reduce((t, x) => t + x, 0) / Math.max(1, xs.length);
