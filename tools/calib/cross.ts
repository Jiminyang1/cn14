// 跨局重复：一个玩家连着玩好几局，读到的句子里有多少是前几局读过的。
//   npm run calib -- cross [局数]          （默认 30 局，和界面一样小步推进、抉择按自动抉择选）
//   AUTO=1 npm run calib -- cross [局数]   打开「自动抉择」：自动的人生会做行动（actions.ts 的 autoActs）、自己去旅行、戒烟
//   TOP=120 多列几句；SRC=day 只列这一种来源的（day spare deck act ev，见 crosslib.ts）
// 句子里的数字抹成 #，这一生里出现过的人名抹成「某」，抉择那一行不算。打印：
//   · 第 N 局里有多少句子在前面几局读过（新玩家试玩的感受：第 5、6 局读过的超过六成就腻了）
//   · 每一局的句子按来源分：日常、补的牌、进牌的小事件、行动、结构性的，各有几句、读过几成
//   · 日常补了几张牌，按年龄段（手里的牌用完了才补：补得多的年纪就是缺句子的地方）
//   · 出现在一半以上的局里的句子（除了出生、上学这类结构性的，越少越好）
// 一句话在很多局里都出现不一定是错的（「上小学了」），但写成具体场景的句子（「跑完了人生第一个半程马拉松」）每局都有，读第二局就腻
import { cross, mean, seedsOf, type Src } from './crosslib';

const N = +(process.argv[3] || 30), auto = !!process.env.AUTO;
const R = cross(seedsOf(N), auto);
const pct = (x: number) => (x * 100).toFixed(0) + '%';
console.log(`${N} 局${auto ? '（自动抉择）' : ''}。第 N 局里前面读过的句子：` + R.ratios.slice(0, 9).map((r, i) => `第${i + 2}局 ${pct(r)}`).join('　'));
console.log(`最后 10 局平均 ${pct(mean(R.ratios.slice(-10)))}`);

// 按来源：最后 10 局里每局几句、其中读过几成
const NAME: Record<Src, string> = { day: '日常', spare: '补的牌', deck: '进牌的小事件', act: '行动', ev: '结构性的' };
const tail = R.lives.slice(-10), before = (i: number) => new Set(R.lives.slice(0, R.lives.length - 10 + i).flatMap(l => [...l.lines.keys()]));
const by: Record<string, { all: number; old: number }> = {};
tail.forEach((l, i) => { const b = before(i); for (const [s, c] of l.lines) { const x = (by[c] ||= { all: 0, old: 0 }); x.all++; if (b.has(s)) x.old++; } });
console.log('最后 10 局，每局：' + (Object.keys(NAME) as Src[]).filter(c => by[c]).map(c => `${NAME[c]} ${(by[c].all / 10).toFixed(0)} 句（读过 ${pct(by[c].old / by[c].all)}）`).join('　'));

// 日常的密度、补的牌
const years = R.lives.reduce((t, l) => t + l.years, 0), days = R.lives.reduce((t, l) => t + l.day, 0);
const BANDS: [number, number][] = [[0, 17], [18, 29], [30, 44], [45, 59], [60, 74], [75, 120]];
const sp = BANDS.map(([lo, hi]) => R.lives.reduce((t, l) => t + l.spare.filter(x => x.a >= lo && x.a <= hi).length, 0) / N);
console.log(`日常每年 ${(days / years).toFixed(2)} 条；补的牌每局 ${sp.reduce((a, b) => a + b, 0).toFixed(1)} 张：` + BANDS.map(([lo, hi], i) => `${lo}–${hi < 120 ? hi : ''}岁 ${sp[i].toFixed(1)}`).join('　'));

const rows = [...R.seenAll].map(([s, c]) => [s, c / N] as [string, number]).sort((a, b) => b[1] - a[1]);
console.log(`\n出现在一半以上的局里的句子：${rows.filter(r => r[1] >= 0.5).length} 句；三成以上：${rows.filter(r => r[1] >= 0.3).length} 句\n`);
const only = process.env.SRC as Src | undefined;
// 日常多列一个数：不算补的牌、是手里的牌的有几局（补得多的句子，前后两个数差得多）
for (const [s, r] of rows.filter(r => r[1] >= 0.3 && (!only || R.src.get(r[0]) === only)).slice(0, +(process.env.TOP || 80))) {
  const c = R.src.get(s)!, h = (R.seen.get(s) || 0) / N;
  console.log(`${pct(r).padStart(4)} ${c === 'day' || c === 'spare' ? `手里${pct(h).padStart(4)}` : '        '}　${(NAME[c] || '').padEnd(6, '　')}${s.slice(0, 70)}`);
}
