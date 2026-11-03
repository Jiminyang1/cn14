// 跨局重复：一个玩家连着玩好几局，读到的句子里有多少是前几局读过的。
//   npm run calib -- cross [局数]   （默认 30 局，和界面一样小步推进、抉择按自动抉择选）
// 句子里的数字抹成 #，这一生里出现过的人名抹成「某」，抉择那一行不算。打印：
//   · 第 N 局里有多少句子在前面几局读过（新玩家试玩的感受：第 5、6 局读过的超过六成就腻了）
//   · 出现在一半以上的局里的句子（除了出生、上学这类结构性的，越少越好）
// 一句话在很多局里都出现不一定是错的（「上小学了」），但写成具体场景的句子（「跑完了人生第一个半程马拉松」）每局都有，读第二局就腻
import * as E from '../../src/engine';

const N = +(process.argv[3] || 30);
const seeds = Array.from({ length: N }, (_, i) => (20261 + i * 7919) | 0);

function live(seed: number) {
  E.newLife(seed);
  const L = E.S;
  L.auto = false;
  let g = 0;
  while (L.phase === 'life' && g++ < 200000) {
    const P = L.pending;
    if (P && P.type === 'dec') E.resolveDec(P.id, P.d, E.autoPick(P.d));
    else if (P) L.pending = null;
    else E.tick(0.37);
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

const seen = new Map<string, number>(); // 句子 → 出现在几局
const ratios: number[] = [];
for (const [i, seed] of seeds.entries()) {
  const L = live(seed), names = namesOf(L);
  const mine = new Set<string>();
  for (const e of L.log) if (e.k !== 'choice') mine.add(norm(e.t, names));
  const old = [...mine].filter(s => seen.has(s)).length;
  if (i > 0) ratios.push(old / mine.size);
  for (const s of mine) seen.set(s, (seen.get(s) || 0) + 1);
}
const pct = (x: number) => (x * 100).toFixed(0) + '%';
console.log(`${N} 局。第 N 局里前面读过的句子：` + ratios.slice(0, 9).map((r, i) => `第${i + 2}局 ${pct(r)}`).join('　'));
const tail = ratios.slice(-10);
console.log(`最后 10 局平均 ${pct(tail.reduce((t, r) => t + r, 0) / tail.length)}`);
const rows = [...seen].map(([s, c]) => [s, c / N] as [string, number]).sort((a, b) => b[1] - a[1]);
console.log(`\n出现在一半以上的局里的句子：${rows.filter(r => r[1] >= 0.5).length} 句；三成以上：${rows.filter(r => r[1] >= 0.3).length} 句\n`);
for (const [s, r] of rows.filter(r => r[1] >= 0.3).slice(0, +(process.env.TOP || 80))) console.log(`${pct(r).padStart(4)}　${s.slice(0, 80)}`);
