// 回看这一生（结局页用）：一段小传、几个人生标签、人生大事、走过的岔路口。只读，不碰随机数。
import type { Fork, Life, LogEntry } from './types';
import { EDU_LV } from './education';
import { CAUSE } from './mortality';
import { BIG, PBY } from './data';
import { JOBS, mainJob } from './career';
import { wan } from './format';
import { FOCUS } from './focus';
import { FY, PAL_KEPT, PAL_LIFE } from './content/echoes';
import { MEET_HOW } from './romance';

// ===== 人生标签 =====
// r：有多少见。按无界面人生里的出现率定（npm run calib -- tags）：不到 3% 是罕见（3），3%–12% 少见（2），其余常见（1）。
// 太常见的稀有标签改条件让它名副其实（黄昏恋要六十岁以后），不只是改 r。千万家财原来要两千万才压到少见：钱攒得太容易了，
// 生活开销跟着收入涨以后（budget.ts）回到一千万，是罕见的
// 标签收集在浏览器里（game/storage.ts 的 PastLife.tags），首页和结局页显示收集了几种
export interface Tag { k: string; n: string; d: string; r: 1 | 2 | 3 }
const kidsOf = (L: Life) => L.fam.kids.filter(k => k.alive || k.age >= 18);
const hasJob = (L: Life, j: string) => L.jobs.some(x => x.job === j);
const bigCityLife = (L: Life) => L.places.some(c => BIG[c]);
const loveName = (L: Life) => L.fam.partner?.name;
export const TAGS: [Tag, (L: Life) => boolean][] = [
  [{ k: 'lb', n: '留守儿童', d: '小时候爸妈在外打工', r: 2 }, L => !!L.flags.lb],
  [{ k: 'mig', n: '随迁子女', d: '跟着打工的爸妈在城里长大', r: 2 }, L => !!L.flags.mig],
  [{ k: 'home', n: '没离开过家乡', d: '一辈子生活在出生的地方', r: 1 }, L => L.places.length === 1 && !L.flags.mig],
  [{ k: 'drift', n: '漂泊', d: '在四座以上的城市生活过', r: 1 }, L => L.places.length >= 4],
  [{ k: 'bigcity', n: '大城市的异乡人', d: '从农村走到了一线城市', r: 1 }, L => L.rural && bigCityLife(L)],
  [{ k: 'tiku', n: '小镇做题家', d: '从农村或县城考进了 985、211', r: 2 }, L => (L.rural || L.home.kind === 'city') && (L.flags.tier === 'top' || L.flags.tier === '211')],
  [{ k: 'top', n: '名校生', d: '读了 985', r: 2 }, L => L.flags.tier === 'top'],
  [{ k: 'redo', n: '复读过', d: '又考了一次', r: 2 }, L => !!L.flags.zkRedo || L.done.dec_slip != null],
  [{ k: 'early-work', n: '早早出来打工', d: '初中毕业就去工作了', r: 2 }, L => L.edu <= 2 && L.jobs.length > 0],
  [{ k: 'civil', n: '铁饭碗', d: '考上了公务员', r: 2 }, L => hasJob(L, 'civil')],
  [{ k: 'boss', n: '当过老板', d: '自己干过一番事', r: 2 }, L => hasJob(L, 'boss')],
  [{ k: 'boom', n: '赌赢了', d: '跟着发小创业，做成了', r: 3 }, L => L.ppl?.pal?.venture === 'boom' && L.done.dec_venture != null && L.flags.ventureNo == null],
  [{ k: 'bust', n: '赌输了', d: '跟着发小创业，赔光了', r: 3 }, L => L.ppl?.pal?.venture === 'bust' && L.done.dec_venture != null && L.flags.ventureNo == null],
  [{ k: 'missed', n: '错过的那班车', d: '没跟发小去，后来那家公司做成了', r: 3 }, L => L.ppl?.pal?.venture === 'boom' && L.flags.ventureNo != null],
  [{ k: 'demol', n: '拆二代', d: '家里的老房子拆迁了', r: 2 }, L => L.flags.demol != null],
  [{ k: 'rich', n: '千万家财', d: '存款最多时超过一千万', r: 3 }, L => L.stats.maxMoney >= 1e7],
  [{ k: 'debt', n: '带着债走', d: '离开时还欠着钱', r: 3 }, L => (L.debt || 0) > L.money + 1e4],
  [{ k: 'firstlove', n: '和初恋走到了一起', d: '少年时喜欢的那个人，后来成了伴侣', r: 3 }, L => !!L.ppl?.crush && loveName(L) === L.ppl.crush.name],
  [{ k: 'pal', n: '一辈子的朋友', d: '和发小的交情一直没断', r: 1 }, L => !!L.ppl?.pal && L.ppl.pal.close >= PAL_LIFE],
  [{ k: 'nowed', n: '自己选的路', d: '决定不结婚，一个人过了这一辈子', r: 2 }, L => !L.fam.partner && L.flags.divorced == null && L.flags.soloAt != null && L.age >= 40],
  [{ k: 'solo', n: '一个人过', d: '一辈子没有结婚', r: 3 }, L => !L.fam.partner && L.flags.divorced == null && L.flags.soloAt == null && L.age >= 40],
  [{ k: 'divorce', n: '离过婚', d: '', r: 2 }, L => L.flags.divorced != null],
  [{ k: 'late', n: '黄昏恋', d: '六十岁以后又结了婚', r: 2 }, L => (L.fam.partner?.marriedAt ?? 0) >= 60],
  [{ k: 'widow', n: '送走了老伴', d: '', r: 1 }, L => !!L.fam.partner && !L.fam.partner.alive],
  [{ k: 'nokid', n: '没有孩子', d: '结了婚，没有孩子', r: 2 }, L => (L.fam.partner != null || L.flags.divorced != null) && L.fam.kids.length === 0 && L.age >= 45],
  [{ k: 'manykid', n: '儿孙满堂', d: '有三个以上的孩子', r: 3 }, L => kidsOf(L).length >= 3],
  [{ k: 'survivor', n: '挺过了大病', d: '', r: 1 }, L => !!L.flags.survivor],
  [{ k: 'work', n: '工作狂', d: '一辈子的时间大多给了工作', r: 3 }, L => (L.fy?.work || 0) >= FY.work],
  [{ k: 'family', n: '顾家', d: '一辈子的时间大多给了家人', r: 3 }, L => (L.fy?.family || 0) >= FY.family],
  [{ k: 'hobby', n: '活出了自己', d: '几十年没放下自己的爱好', r: 3 }, L => (L.fy?.hobby || 0) >= FY.hobby],
  [{ k: 'health', n: '养生达人', d: '几十年早睡早起、跑步散步', r: 3 }, L => (L.fy?.sport || 0) + (L.fy?.rest || 0) >= FY.health],
  [{ k: 'friends', n: '朋友遍天下', d: '一辈子的时间大多给了朋友', r: 3 }, L => (L.fy?.friends || 0) >= FY.friends],
  [{ k: 'long', n: '长寿', d: '活过了九十岁', r: 1 }, L => !!L.death && L.death.age >= 90],
  [{ k: 'cent', n: '百岁老人', d: '活过了一百岁', r: 3 }, L => !!L.death && L.death.age >= 100],
  [{ k: 'short', n: '走得太早', d: '没活到四十五岁', r: 2 }, L => !!L.death && L.death.age < 45],
];
export const TAG_N = TAGS.length;
export const lifeTags = (L: Life): Tag[] => TAGS.filter(([, ok]) => { try { return ok(L); } catch { return false; } }).map(([t]) => t);
// 只有走完才算数的标签（这时候还没离开过家乡、还欠着钱，都不能先下结论）
const END_ONLY = new Set(['home', 'debt']);
/** 活着的时候已经拿到的标签（主界面「岔路口」上面那一行） */
export const liveTags = (L: Life): Tag[] => L.death ? lifeTags(L) : lifeTags(L).filter(t => !END_ONLY.has(t.k));

// ===== 人生大事、岔路口 =====
/** 时间线上的人生大事，按时间先后 */
export const lifeMajors = (L: Life): LogEntry[] => L.log.filter(e => e.x).slice().reverse();
// 每种岔路口有多改变一生的走向（0–5，估计）：读书、去不去大城市、跟不跟发小走、结不结婚这些最重；
// 为钱、为病做的应对（手头紧了、怎么治）、回谁家过年这种不算岔路口（0：不列）。没写的按 2 算
export const FORK_W: Record<string, number> = {
  zhongkao: 5, gaokao: 5, slip: 4, vocgrad: 3, graduate: 5, bigcity: 4, homeback: 3, venture: 5, crisis: 3, marry: 4, single: 4,
  split: 3, nest: 3, ldr: 3, parents: 2, wedMove: 3, baby: 3, custody: 2, house: 2, jobhop: 1, layofflist: 2,
  demolish: 2, parentcare: 2, palloan: 1, sibloan: 1, kidhome: 1, heritage: 1, oldhome: 1, retireplan: 1, oldcare: 1,
  tight: 0, illness: 0, newyear: 0,
};
// 同一个抉择，选了某一条才真正转了向的（离婚）：按这一条的分量算
const FORK_K: Record<string, Record<string, number>> = { split: { divorce: 4 }, nest: { part: 4 } };
const forkW = (f: Fork) => (f.k != null ? FORK_K[f.id]?.[f.k] : undefined) ?? FORK_W[f.id] ?? 2;
/** 走过的岔路口：有结果的（「再处处看」「暂时不要」这种没有下文的不算）、算得上岔路口的（FORK_W 不是 0），同一个抉择只留第一次（裁员名单遇到几次都只列第一次） */
export function forksOf(L: Life): Fork[] {
  const seen = new Set<string>(), out: Fork[] = [];
  for (const f of L.forks || []) {
    if (!f.res || !f.alt.length || !forkW(f)) continue;
    if (seen.has(f.id)) continue;
    seen.add(f.id); out.push(f);
  }
  return out;
}
/** 结局页列出来的岔路口：最改变走向的 3–5 个，按时间先后。越重（FORK_W）、越早（后面的日子越长）、没选的路越多越靠前；
 *  分量够的（3 以上）最多列 5 个，不够 3 个时用轻一些的补上 */
export const KEY_FORKS = { min: 3, max: 5, heavy: 3 };
export function keyForks(L: Life): Fork[] {
  const end = L.death?.age ?? L.age;
  const score = (f: Fork) => forkW(f) * 10 + Math.max(0, end - f.a) / 10 + Math.min(2, f.alt.length - 1);
  const all = forksOf(L).map(f => ({ f, s: score(f) })).sort((x, y) => y.s - x.s);
  const heavy = all.filter(x => forkW(x.f) >= KEY_FORKS.heavy).slice(0, KEY_FORKS.max);
  const pick = heavy.length >= KEY_FORKS.min ? heavy : all.slice(0, KEY_FORKS.min);
  return pick.map(x => x.f).sort((x, y) => x.a - y.a || (x.t ?? 0) - (y.t ?? 0));
}

// ===== 感情线 =====
// 少年时喜欢过的人、在一起过的每一个人、没选的人，按时间排成一条（romance.ts 的 S.loves）
export interface LoveRow { a: number; name: string; t: string; k: 'crush' | 'love' | 'wed' | 'missed' }
export function loveLine(L: Life): LoveRow[] {
  const out: LoveRow[] = [], c = L.ppl?.crush;
  if (c) out.push({ a: c.at, name: c.name, t: '少年时喜欢过的人', k: 'crush' });
  for (const l of L.loves || []) {
    const ta = l.sex === 'M' ? '他' : '她';
    // 相亲时选了另一个、那个人却没答应的：选的那个不在线上，要说清楚
    const chose = (n: string) => (L.loves || []).some(x => x.kind === 'love' && x.name === n);
    if (l.kind === 'missed') { out.push({ a: l.at, name: l.name, t: l.with ? `相亲时没选的那个（选了${l.with}${chose(l.with) ? '' : `，${l.with}没答应`}）` : '很聊得来，没有追', k: 'missed' }); continue; }
    const how = l.how === 'blind' ? '相亲认识' : l.how === 'reunion' ? '又联系上' : `在${MEET_HOW[l.how] || '外面'}认识`;
    const yrs = (b: number) => b - l.at ? `${b - l.at}年` : '不到一年';
    const END = { parents: '家里不同意，分了', ldr: '异地以后分了', cold: '感情淡了，分了', wait: `${ta}等不下去了`, house: '没有婚房，散了', no: '没走到结婚' };
    const t = l.wed != null ? `${l.wed}岁结婚` + (l.div != null ? `，${l.div}岁离婚` : l.died != null ? `，${l.died}岁时${ta}走了` : '，一起走到了最后')
      : l.end != null ? `在一起${yrs(l.end)}，${END[l.why] || '分了手'}` : '到最后还在一起';
    out.push({ a: l.at, name: l.name, t: `${how}。${t}`, k: l.wed != null ? 'wed' : 'love' });
  }
  return out.sort((x, y) => x.a - y.a);
}

// ===== 这一生的时间 =====
/** 一辈子在每一项上放了多少格·年，从多到少（结局页画成一条） */
export const lifeTime = (L: Life) => Object.entries(L.fy || {}).filter(([, y]) => y >= 0.5).sort((a, b) => b[1] - a[1]).map(([k, y]) => ({ k, n: FOCUS[k]?.n || k, y }));

// ===== 小传 =====
export const Q_WORD = ['', '家里很穷', '家里不宽裕', '家境普通', '家里过得不错', '家境优渥'];
function mood(L: Life) {
  const ys = L.years.filter(y => y.a >= 18);
  if (!ys.length) return null;
  const h = ys.reduce((s, y) => s + y.h, 0) / ys.length;
  return h >= 78 ? '回头看，这一生大多数时候是开心的。' : h >= 62 ? '回头看，这一生平平淡淡，也有过几段好日子。' : h >= 48 ? '回头看，这一生过得不算轻松。' : '回头看，这一生大多数时候过得很辛苦。';
}

// ===== 少见的时刻 =====
// 小传要写出这一生最特别的那两三件事，不能只是出身、学历、工作、婚姻的模板。
// 每一种时刻：w 是分量（这件事有多少见 × 对一生的冲击有多大，1–10，估计；出现率见 npm run calib -- tags 的「时刻」），
// at 从这一生的状态里找出它发生在几岁（没发生是 null），t 写成小传里的一句话（第三人称）。
// 事件、抉择写进时间线的那一条带着 id（journal.ts 的 LogEntry.id），从那里找；家人去世、拆迁这些从状态里找
export interface Moment { k: string; w: number; a: number; t: string }
// w 可以看这一生的处境（同样是去大城市，从农村去的分量更重）
type MomentDef = { k: string; w: number | ((L: Life) => number); at: (L: Life) => number | null | undefined; t: (L: Life, he: string, a: number) => string };
const entry = (L: Life, id: string, ok: (e: LogEntry) => boolean = () => true) => { for (let i = L.log.length - 1; i >= 0; i--) { const e = L.log[i]; if (e.id === id && ok(e)) return e; } return null; };
const evAt = (id: string, ok?: (e: LogEntry) => boolean) => (L: Life) => entry(L, id, ok)?.a;
const venture = (L: Life) => L.ppl?.pal?.venture;
const joined = (L: Life) => L.done.dec_venture != null && L.flags.ventureNo == null;
const kidGone = (L: Life) => L.fam.kids.filter(k => !k.alive).sort((x, y) => (x.bornAt + x.age) - (y.bornAt + y.age))[0];
const parEarly = (L: Life) => (['dad', 'mom'] as const).map(w => ({ w, p: L.fam[w] })).filter(x => !x.p.alive && x.p.diedAt != null && x.p.diedAt < 18).sort((x, y) => x.p.diedAt - y.p.diedAt)[0];
const sibEarly = (L: Life) => L.fam.sibs.filter(x => !x.alive && x.diedAt != null && x.age < 40).sort((x, y) => x.diedAt - y.diedAt)[0];
const illAt = (L: Life) => L.docs?.find(d => d.k === 'ill');
const cut = (e: LogEntry) => e.k === 'bad' || e.t.startsWith('你主动找HR谈了');
/** 第一次去大城市工作（出生在大城市的不算） */
const bigJob = (L: Life) => BIG[L.home.city] ? null : L.jobs.find(j => BIG[j.city]);
const firstJob = (L: Life, ks: string[]) => L.jobs.find(j => ks.includes(j.job));
const careBack = (L: Life) => entry(L, 'dec_parentcare', e => e.t.startsWith('辞了在') || e.t.startsWith('离开'));
const kidHouse = (L: Life) => entry(L, 'dec_kidhome', e => e.t.includes('全部首付'));
export const MOMENTS: MomentDef[] = [
  { k: 'kidGone', w: 10, at: L => { const k = kidGone(L); return k ? k.bornAt + k.age : null; },
    t: (L, he, a) => { const k = kidGone(L), w = k.sex === 'M' ? '儿子' : '女儿'; return k.age < 1 ? `${a}岁那年，${he}的${w}${k.name}出生没多久就走了。` : k.age >= 30 ? `${a}岁那年，${w}${k.name}走在了${he}前面，那年${k.name}${k.age}岁。` : `${a}岁那年，${he}的${w}${k.name}走了，才${k.age}岁。`; } },
  { k: 'lottery', w: 9, at: evAt('lottery'), t: (L, he, a) => `${a}岁那年，${he}随手买的彩票中了二等奖，原件锁在抽屉里好几天没睡好觉。` },
  { k: 'hero', w: 9, at: evAt('hero'), t: (L, he, a) => `${a}岁那年夏天，${he}跳进河里，救起了一个落水的孩子。那家人后来每年过年都来看${he}。` },
  { k: 'boom', w: 9, at: L => venture(L) === 'boom' && joined(L) ? L.done.dec_venture : null, t: (L, he, a) => `${a}岁那年，${he}辞了工作，跟着发小${L.ppl.pal.name}去${L.ppl.pal.city || '外地'}创业，赌赢了。` },
  { k: 'parEarly', w: 8, at: L => parEarly(L)?.p.diedAt, t: (L, he, a) => { const x = parEarly(L), w = x.w === 'dad' ? '爸爸' : '妈妈'; return a === 0 ? `${w}在${he}出生那年就走了，${he}不记得${w}的样子。` : `${a}岁那年，${he}的${w}走了。`; } },
  { k: 'viral', w: 7, at: evAt('viral'), t: (L, he, a) => `${a}岁那年，${he}随手拍的一段视频火了，一夜之间涨了二十多万粉丝；一个月以后，热度就过去了。` },
  { k: 'bust', w: 7, at: L => venture(L) === 'bust' && joined(L) ? L.done.dec_venture : null, t: (L, he, a) => `${a}岁那年，${he}跟着发小${L.ppl.pal.name}去创业，赔光了积蓄。` },
  { k: 'missed', w: 6, at: L => venture(L) === 'boom' && L.flags.ventureNo != null ? L.flags.ventureNo : null, t: (L, he, a) => `${a}岁那年，发小${L.ppl.pal.name}拉${he}去${L.ppl.pal.city || '外地'}创业，${he}没去；后来那家公司做成了。` },
  { k: 'sibEarly', w: 6, at: L => sibEarly(L)?.diedAt, t: (L, he, a) => { const x = sibEarly(L); return `${a}岁那年，${he}的${x.rel}走了，才${x.age}岁。`; } },
  { k: 'crash', w: 6, at: evAt('crash'), t: (L, he, a) => `${a}岁那年，${he}过马路时被一辆闯红灯的车撞了，在医院躺了三个月。` },
  // 七十五岁以后查出来、挺过来的：说的是又活了多少年（九十三岁查出、九十八岁走的，「治了五年，挺了过来」读着不对）
  { k: 'survivor', w: 5, at: L => L.flags.survivor ? illAt(L)?.a : null, t: (L, he, a) => { const d = illAt(L).rows.find(r => r[0] === '诊断')?.[1] || '大病', end = L.death?.age ?? L.age; return a >= 75 ? `${a}岁那年，${he}查出了${d}，硬是挺了过来，又过了${end - a}年。` : `${a}岁那年，${he}查出了${d}，治了五年，挺了过来。`; } },
  { k: 'badCredit', w: 5, at: L => L.flags.badCredit, t: (L, he, a) => `${a}岁那年，房贷还不上，房子被法拍了。` },
  { k: 'demol', w: 5, at: L => L.flags.demol, t: (L, he, a) => `${a}岁那年，老家的房子拆迁了，${L.flags.demolSwap !== undefined ? '换了一套安置房' : '分到了一笔钱'}。` },
  { k: 'disabled', w: 5, at: L => L.flags.disabled ? illAt(L)?.a ?? null : null, t: (L, he, a) => `${a}岁那年中风以后，${he}的半边身子一直不太灵便。` },
  { k: 'bully', w: 3, at: evAt('bully'), t: (L, he, a) => `${a}岁那年，${he}在学校被几个同学欺负，一直没敢告诉家里。` },
  { k: 'layoff', w: 3, at: L => [evAt('layoff', e => e.k === 'bad' && e.t.startsWith('公司裁员'))(L), evAt('dec_layofflist', cut)(L), L.done.dec_crisis].filter(x => x != null).sort((x, y) => x - y)[0],
    t: (L, he, a) => a === L.done.dec_crisis ? `${a}岁那年，${he}所在的部门被整个裁撤了。` : `${a}岁那年，公司裁员，名单上有${he}。` },
  { k: 'shut', w: 3, at: evAt('layoff', e => e.t.startsWith('生意越来越难做')), t: (L, he, a) => `${a}岁那年，生意越来越难做，${he}的店关了门。` },
  { k: 'civil', w: 4, at: L => (L.flags.civilN || 0) >= 3 && hasJob(L, 'civil') ? L.jobs.find(j => j.job === 'civil')?.age : null, t: (L, he, a) => `${he}考了${L.flags.civilN}次公务员，${a}岁那年终于考上了。` },
  { k: 'dibao', w: 4, at: evAt('dec_tight', e => e.t.startsWith('去社区申请了低保')), t: (L, he, a) => `${a}岁那年，日子实在过不下去，${he}去社区申请了低保。` },
  { k: 'quake', w: 4, at: evAt('disaster', e => e.t.includes('地震')), t: (L, he, a) => `${a}岁那年，${he}遇上了一场地震。` }, // 地震按住处有好几种说法（events.ts 的 disaster），不都是「在帐篷里住了一个月」
  { k: 'flood', w: 1, at: evAt('disaster', e => e.t.includes('洪水') || e.t.includes('发大水')), t: (L, he, a) => `${a}岁那年发大水，${he}遭了一回水灾。` },
  { k: 'kidFirst', w: 3, at: evAt('kidFeast', e => e.t.includes('第一个大学生')), t: (L, he, a) => `${a}岁那年，${he}的孩子考上了大学，是家里第一个大学生。` },
  { k: 'star', w: 3, at: evAt('star'), t: (L, he, a) => `${a}岁那年，${he}在电视上认出了初中坐在后排的同学，人家成了演员。` },
  // 普通的一生里也有只属于这一生的转折：去大城市、复读、考公、开店、回老家照顾父母、买房、住进养老院
  { k: 'bigMove', w: L => L.rural ? 3 : 2, at: L => bigJob(L)?.age, t: (L, he, a) => L.rural ? `${a}岁那年，${he}从老家一个人去了${bigJob(L).city}。` : `${a}岁那年，${he}去${bigJob(L).city}闯了闯。` },
  { k: 'redoGk', w: 3, at: evAt('dec_gaokao', e => e.t.startsWith('回到高三')), t: (L, he, a) => `${a}岁那年高考没考好，${he}又复读了一年。` },
  { k: 'redoSlip', w: 3, at: evAt('dec_slip', e => e.t.startsWith('决定复读')), t: (L, he, a) => `${a}岁那年高考滑了档，${he}又复读了一年。` },
  { k: 'redoZk', w: 3, at: evAt('dec_zhongkao', e => e.t.startsWith('又回到初三')), t: (L, he, a) => `${a}岁那年中考没考上，${he}又读了一年初三。` },
  { k: 'civilOK', w: 3, at: L => (L.flags.civilN || 0) < 3 ? firstJob(L, ['civil'])?.age : null, t: (L, he, a) => `${a}岁那年，${he}考上了公务员。` },
  { k: 'ownBiz', w: 3, at: L => firstJob(L, ['boss', 'shop'])?.age, t: (L, he, a) => `${a}岁那年，${he}自己开了一家店。` },
  { k: 'careBack', w: 3, at: L => careBack(L)?.a, t: (L, he, a) => `${a}岁那年，${careBack(L).t.match(/照顾(爸爸|妈妈)/)?.[1] || '父母'}病了，${he}回了老家去照顾。` },
  { k: 'house', w: 2, at: evAt('dec_house', e => /在\S+?买了/.test(e.t)), t: (L, he, a) => `${a}岁那年，${he}在${entry(L, 'dec_house', e => /在\S+?买了/.test(e.t)).t.match(/在(\S+?)买了/)[1]}买了房。` },
  { k: 'kidHouse', w: 2, at: L => kidHouse(L)?.a, t: (L, he, a) => `${a}岁那年，${kidHouse(L).t.split('结婚了')[0]}结婚，婚房的首付${he}全出了。` },
  { k: 'sibLoan', w: 2, at: L => L.flags.sibLoan && L.flags.sibLoan.back == null ? L.flags.sibLoan.at : null, t: (L, he, a) => `${a}岁那年借给${L.flags.sibLoan.rel}的${wan(L.flags.sibLoan.amt)}，一直没有还回来。` },
  { k: 'palLoan', w: 2, at: L => L.ppl?.pal?.loan && L.ppl.pal.loan.back == null ? L.ppl.pal.loan.at : null, t: (L, he, a) => `${a}岁那年借给发小${L.ppl.pal.name}的${wan(L.ppl.pal.loan.amt)}，${he}后来再也没提过。` },
  { k: 'snow', w: 2, at: evAt('dec_retireplan', e => e.t.includes('海南')), t: (L, he, a) => `${a}岁退休以后，${he}每年冬天都去海南过冬。` },
  { k: 'oldHome', w: 2, at: L => L.flags.oldLive === 'home' ? L.done.dec_oldcare : null, t: (L, he, a) => `${a}岁那年，${he}住进了养老院。` },
];
/** 这一生发生过的少见的时刻，按分量从重到轻 */
export function lifeMoments(L: Life): Moment[] {
  const he = L.sex === 'M' ? '他' : '她', out: Moment[] = [];
  for (const m of MOMENTS) {
    let a: number | null | undefined;
    try { a = m.at(L); } catch { a = null; }
    if (a == null) continue;
    out.push({ k: m.k, w: typeof m.w === 'function' ? m.w(L) : m.w, a, t: m.t(L, he, a) });
  }
  return out.sort((x, y) => y.w - x.w || x.a - y.a);
}
/** 写进小传的：最重的两三件（分量 2 以上），按时间先后 */
export const STORY_MOMENTS = { n: 3, min: 2 };
export const storyMoments = (L: Life) => lifeMoments(L).filter(m => m.w >= STORY_MOMENTS.min).slice(0, STORY_MOMENTS.n).sort((x, y) => x.a - y.a);

// ===== 晚年 =====
/** 后半生最有分量的一两件（content/late.ts 的 S.late）：带孙辈、那趟远行（没去成的也写）、老伴走后搬去了哪儿、托付给了谁、搭伙的老同学。
 *  小传原来写到结婚、孩子就停了，六十岁以后的三十年一个字都没有 */
function lateLine(L: Life, he: string): string {
  const G = L.late; if (!G) return '';
  const out: [number, string][] = [], g = G.gk, T = G.trip, A = G.alone, W = G.guard?.who, M = G.mate;
  const bc = T?.k === 'city' ? (L.forks || []).find(f => f.id === 'bigcity') : null; // 当年没去成的那座城市
  if (g && (g.care === 'go' || g.care === 'back') && L.done.dec_gkcare != null) {
    const w = g.ofSex === 'M' ? (g.sex === 'M' ? '孙子' : '孙女') : (g.sex === 'M' ? '外孙' : '外孙女');
    const city = L.fam.kids.find(k => k.name === g.of)?.city;
    // 孙辈上了小学（gkGone 记下 done）才是「一直带到上小学」；没等到那一天就走了的，是带到了最后
    const till = g.done != null ? `一直带到${g.nick}上小学` : '一直带到自己走的那一年';
    out.push([L.done.dec_gkcare, g.care === 'back' ? `${L.done.dec_gkcare}岁那年，${g.of}把${w}${g.nick}送回来，${he}${till}。`
      : `${L.done.dec_gkcare}岁那年，${he}${g.same || !city ? `每天去${g.of}家` : `去${city}`}帮着带${w}${g.nick}，${till}。`]);
  }
  if (T) out.push([T.at, T.k === 'stay' ? (T.place === L.home.city || T.of === 'uni' ? `${he}一直想回${T.place}看看，到最后也没回去。` : T.of === 'pal' && T.pal ? `${he}一直想去${T.place}看${T.pal}，到最后也没去成。` : `${he}一直想去${T.place}，到最后也没去成。`)
    : `${T.at}岁那年，${he}${T.k === 'bj' ? '去北京看了一次升旗' : T.k === 'pal' && T.pal ? `去${T.place}看了${T.pal}` : T.k === 'home' ? `回了一趟${T.place}` : T.k === 'uni' ? `回${T.place}看了一眼母校` : bc ? `去了一趟${T.place}，${bc.a}岁那年没去成的地方` : `去了一趟${T.place}`}。`]);
  if (A && (A.k === 'home' || A.k === 'kid') && L.fam.partner?.name === A.pt) out.push([A.at, A.k === 'home' ? `${A.pt}走后，${he}回了${L.home.city}。` : `${A.pt}走后，${he}搬去和孩子一起住。`]);
  if (W && G.guard.k === 'kin') out.push([G.guard.at, `晚年的事，${he}托付给了${W.sib}家的${W.rel}${W.name}。`]);
  else if (W && G.guard.k === 'pal') out.push([G.guard.at, `${he}和${W.name}说好了：谁先签不了字，另一个就去签。`]);
  else if (M) out.push([M.at, `${M.at}岁以后，${he}和几个一个人过的老同学搭伙吃饭，张罗的是${M.name}。`]);
  // 上面都没有的长寿的一生：四世同堂、在养老院过了多少年（小传的「时刻」里没写的）、活过了一百岁
  const end = L.death?.age ?? L.age;
  if (g && L.done.ggk != null) out.push([L.done.ggk, `${L.done.ggk}岁那年，${g.nick}的孩子出生，${he}当上了太${g.ofSex === 'M' ? (L.sex === 'M' ? '爷爷' : '奶奶') : (L.sex === 'M' ? '外公' : '外婆')}。`]);
  if (L.flags.oldLive === 'home' && L.done.dec_oldcare != null && end - L.done.dec_oldcare >= 5 && !storyMoments(L).some(m => m.k === 'oldHome'))
    out.push([L.done.dec_oldcare, `${L.done.dec_oldcare}岁那年，${he}住进了养老院，在那里过了${end - L.done.dec_oldcare}年。`]);
  if (end >= 100) out.push([end, `${he}活过了一百岁。`]);
  return out.slice(0, 2).sort((x, y) => x[0] - y[0]).map(x => x[1]).join('');
}

/** 和发小的交情（echoes.ts 的 PAL_LIFE、PAL_KEPT）：时间线上发小走的那一条、标签「一辈子的朋友」都按同样的线 */
function palLine(L: Life, he: string) {
  const p = L.ppl?.pal; if (!p) return '';
  const gone = !p.alive && L.done.palGone != null ? L.done.palGone : null;
  if (p.close >= PAL_LIFE) return gone != null ? `${p.at}岁时认识的${p.name}，做了${he}一辈子的朋友，在${he}${gone}岁那年先走了。` : `${p.at}岁时认识的${p.name}，做了${he}一辈子的朋友。`;
  if (p.close >= PAL_KEPT) return gone != null ? `小时候最好的朋友${p.name}，交情一直没断，做了${gone - p.at}年的朋友。` : `小时候最好的朋友${p.name}，这些年联系不多，交情一直还在。`;
  return gone != null ? `小时候最好的朋友${p.name}，后来渐渐走远了；${p.name}走的消息，${he}是在老同学群里看到的。` : `小时候最好的朋友${p.name}，后来渐渐走远了。`;
}

// 「做得最久的是进城务工」不通，这几样换个说法
const JOB_WORD: Record<string, string> = { 进城务工: '进城打工', 务农: '种地', 个体户: '开小店' };
/** 一段小传：出身、读书和发小、工作和城市、这一生最少见的两三件事、感情、家人、时间放在哪里、回头看。每句都从这一生的状态里拼出来 */
export function lifeStory(L: Life): string[] {
  const he = L.sex === 'M' ? '他' : '她', P = PBY[L.born], out: string[] = [];
  const born = L.docs?.find(x => x.k === 'birth')?.rows.find(r => r[0] === '出生地')?.[1] || P.n;
  let s = `${L.birthYear}年，${L.name}出生在${born}${L.rural && !born.includes('农村') && !born.includes('村子') ? '的农村' : ''}，${Q_WORD[L.q] || '家境普通'}。`;
  if (L.flags.lb === 'both') s += `爸妈都在外面打工，${he}跟着${L.flags.carer || '老人'}长大。`;
  else if (L.flags.mig) s += `${he}跟着打工的爸妈在城里长大，户口一直在老家。`;
  if (L.flags.parDiv) s += '爸妈在' + he + '小时候离了婚。';
  out.push(s);
  if (!L.death || L.death.age >= 16) {
    const u = L.flags.uni;
    s = u ? `${he}考上了${u.name}${L.flags.major ? `，学的是${L.flags.major}` : ''}。` : L.edu >= 3 ? `${he}读到了${EDU_LV[L.edu]}。` : L.edu === 2 ? `${he}初中毕业就不再读书了。` : '';
    s += palLine(L, he);
    if (s) out.push(s);
  }
  const job = mainJob(L);
  if (job) {
    const cities = [...new Set(L.jobs.map(j => j.city))];
    out.push(`${he}做得最久的是${JOB_WORD[job] || job}${cities.length > 1 ? `，先后在${cities.slice(0, 4).join('、')}工作过` : cities[0] ? `，在${cities[0]}` : ''}。`);
  }
  const ms = storyMoments(L);
  if (ms.length) out.push(ms.map(m => m.t).join(''));
  // 感情：结过的每一次婚（romance.ts 的 S.loves），最多写三段；先走了的、离了的都写上
  const weds = (L.loves || []).filter(l => l.kind === 'love' && l.wed != null).sort((x, y) => x.wed - y.wed).slice(0, 3);
  const endAge = L.death?.age ?? L.age;
  s = weds.map(l => {
    const first = !!L.ppl?.crush && l.name === L.ppl.crush.name;
    const head = first ? `少年时喜欢的${l.name}，在${he}${l.wed}岁那年成了${he}的伴侣` : `${l.wed}岁那年，${he}和${l.name}结了婚`;
    if (l.div != null) return `${head}，${l.div}岁时离了婚。`;
    if (l.died != null) return `${head}${l.died - l.wed > 0 ? `，一起过了${l.died - l.wed}年` : ''}。${l.name}在${he}${l.died}岁那年先走了。`;
    return `${head}${endAge - l.wed > 0 ? `，一起过了${endAge - l.wed}年` : ''}。`;
  }).join('');
  if (!s) s = L.flags.divorced != null ? `${he}结过婚，后来离了，之后一直一个人。` : endAge >= 35 ? `${he}一辈子没有结婚。` : '';
  else if (weds[weds.length - 1].div != null) s += `之后${he}一直一个人。`;
  const ks = L.fam.kids;
  if (ks.length) s += `有${ks.length}个孩子：${ks.map(k => k.name).join('、')}。`;
  if (s) out.push(s);
  const late = lateLine(L, he);
  if (late) out.push(late);
  const top = lifeTime(L).filter(t => t.k !== 'study' && t.k !== 'play')[0];
  if (top && top.y >= 10) out.push(`这一生，${he}把最多的空闲时间给了${top.n}，前后算起来有${Math.round(top.y)}年。`);
  const mo = L.death && L.death.age >= 18 ? mood(L) : null;
  if (mo) out.push(mo);
  return out;
}
// ===== 你走以后：那套房子 =====
// 晚年立的遗嘱（content/late.ts 的 S.late.will）要到你走以后才见分晓。结局页离世那一幕下面写一句：
// 只从这一生走完时的状态推（房子还在不在、谁走在了前面、孩子们和你亲不亲），不抽随机数
const NUM_W = ['', '一', '两', '三', '四', '五'];
const ta = (sex: string) => sex === 'M' ? '他' : '她';
const andJoin = (ns: string[]) => ns.length <= 2 ? ns.join('和') : `${ns.slice(0, -1).join('、')}和${ns[ns.length - 1]}`;
export function willAfter(L: Life): string | null {
  const W = L.late?.will;
  if (!W || !L.death || !L.house && !L.inheritedHomes?.length) return null; // 房子早就不在了，遗嘱也就没什么可分的
  const P = L.fam.partner, ptAlive = !!P && P.alive && L.fam.married, isPt = (n?: string) => !!n && P?.name === n;
  const kid = (n?: string) => n ? L.fam.kids.find(k => k.name === n) : undefined;
  const live = L.fam.kids.filter(k => k.alive && !k.ex && k.age >= 18);
  const close = (n?: string) => kid(n)?.close ?? 70;
  // 再婚的老伴和前一位生的孩子之间（遗嘱上写的是老伴或孩子、另一边是老伴）
  if (W.k === 'pt' && isPt(W.to)) {
    const by = kid(W.by);
    if (ptAlive) return `房子按遗嘱归了${W.to}。${by?.alive ? `${W.by}办完丧事就走了，后来再没进过那个门。` : ''}`;
    return by?.alive ? `遗嘱上写的是${W.to}，可${W.to}走在了你前面，房子最后还是归了${W.by}。` : null;
  }
  if ((W.k === 'kid' || W.k === 'live') && isPt(W.by)) {
    if (!kid(W.to)?.alive) return null;
    if (!ptAlive) return `房子按遗嘱归了${W.to}。`;
    return W.k === 'live' ? `房子按遗嘱归了${W.to}；${W.by}登记过居住权，照旧住在那里。` : `房子按遗嘱归了${W.to}。${W.by}收拾好自己的东西，搬了出去。`;
  }
  if (W.k === 'none' && isPt(W.by)) {
    const k = live[0];
    if (!k) return null;
    return ptAlive ? `没有遗嘱。${W.by}和${k.name}按法定继承各分了一份，房子挂出去卖了。` : `没有遗嘱，房子归了${k.name}。`;
  }
  // 几个孩子之间
  if (W.k === 'son' || W.k === 'carer') {
    const to = kid(W.to), by = kid(W.by);
    if (!to) return null;
    if (!to.alive) return `遗嘱上写的是${W.to}，可${W.to}走在了你前面，房子最后按法定继承分了。`;
    if (!by?.alive) return `房子按遗嘱归了${W.to}。`;
    return `房子按遗嘱归了${W.to}。` + (close(W.by) >= 60 ? `${W.by}没说什么，陪着${W.to}把后事办完了。` : `葬礼上，${W.by}和${W.to}站在灵堂两头。`);
  }
  if (W.k === 'equal') return live.length >= 2 ? `房子按遗嘱卖了，${andJoin(live.map(k => k.name))}一人一份。` : live.length ? `房子按遗嘱卖了，${live[0].name}拿了${ta(live[0].sex)}的那一份。` : null;
  if (W.k === 'none') {
    if (ptAlive && live.length) return `没有遗嘱。房子先给${P.name}住着，孩子们说以后再商量。`;
    if (live.length === 1) return `没有遗嘱，房子归了${live[0].name}。`;
    if (live.length < 2) return null;
    // 孩子们和你的亲疏差得多（有人一直在跑、有人很少回来），就谈不拢
    const cs = live.map(k => close(k.name)), far = Math.max(...cs) - Math.min(...cs) >= 20;
    const ns = andJoin(live.slice(0, 3).map(k => k.name));
    return far ? `没有遗嘱。${ns}为了那套房子打了一年多官司。` : `没有遗嘱。${ns}商量着把房子卖了，钱分成了${NUM_W[live.length] || live.length}份。`;
  }
  return null;
}

/** 首页和结局页用的一句话：这一生是什么样的人生（取最少见的一个标签） */
export const lifeLine = (L: Life) => { const t = lifeTags(L).sort((a, b) => b.r - a.r)[0]; return t ? t.n : JOBS[L.job]?.n || ''; };
