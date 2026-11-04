// 家人：兄弟姐妹、自己的孩子（怀孕、出生、长大），以及家人的变化（生日那个月长一岁、配偶的工作和养老金；每个月判定去世、父母病倒）。
import { hospital, kidDoc, markDoc } from './docs';
import type { Kid, Partner, Sex, Sibling } from './types';

import { JOBS, PEN_MIN_YEARS, PEN_YEARS, RESID_PENSION, RESID_PENSION_JOBS, isWorking, retireAgeOf } from './career';
import { PBY } from './data';
import { S } from './state';
import { log, major, seedRoll, seedSay } from './journal';
import { wan } from './format';
import { liquidBalance } from './accounts';
import { chance, clamp, gauss, pick, wpick } from './rng';
import { MONTHS, calMonth, calYear, perMonth } from './monthly';
import { nowM } from './calendar';
import { eff } from './stats';
import { kinLT, qMonth } from './mortality';
import { makeName } from './names';
import { loveOf, partnerInc, partnerJob } from './romance';
import { placeInc } from './place';
import { atKid, comeW, kidsW, moveOutKid, settleKids } from './abode';

declare module './types' {
  interface Flags {
    // 怀孕：due 是第几个月出生（年龄 × 12 + 月份）；pa、sur 是孩子另一位家长的名字和姓（离婚、丧偶以后孩子照样出生，证件和姓氏用得到）
    preg?: { due: number; pa: string; sur: string } | null;
    gkAt?: number; // 第一个孙辈出生时你几岁（写带孙辈的事看孙辈多大：刚出生的不「接送上学」）
    // 先你而去的孩子：名字、性别、走时几岁、你几岁、出生后第几个月（nowM）、有没有留下孩子。回响（content/echoes.ts「孩子先走」）和幸福的目标值（stats.ts 的 griefH）用
    kidLost?: { name: string; sex: Sex; age: number; at: number; m: number; gk?: number }[];
  }
  interface Kid { diedAt?: number; rt?: number } // diedAt：走的时候你几岁；rt：高考复读，1 这一年在复读、2 复读过了
}

// ===== 兄弟姐妹 =====
// 参数来源见 DATA.md「兄弟姐妹」
export const SIB = {
  // 生你时妈妈的年龄（均值、标准差），按你是第几个孩子：2020 年普查分孩次平均生育年龄（城市 / 乡村），减 0.5 岁换算到生育当时（普查表 6-3）
  // 二孩、三孩的抽样均值调低了一些，抵消「妈妈生第一个孩子时至少 20 岁」这条限制把平均年龄往上推的效果；模拟出的结果约为 27.2 / 30.2 / 32.3 岁（普查全国 26.7 / 29.8 / 31.2，三孩仍偏高约 1 岁）
  momAge: { urban: { 1: [27.8, 4.2], 2: [30.5, 4.2], 3: [31.2, 4.5] }, rural: { 1: [25.4, 4], 2: [27.4, 4.2], 3: [29.0, 4.5] } },
  // 第 n 个孩子之后，下一个孩子差几岁（均值、标准差，最少 1 岁）：一二孩间隔，2010 年代全国约 5.5–6 年（按平均生育年龄差，偏高；2017 年全国生育状况抽样调查）；二三孩间隔没有全国数据，估计约 3.5 年
  gap: { 1: [4.8, 2.5], 2: [3.5, 2] },
  // 分孩次出生性别比（女 = 100）：2020 年普查，城市 112.0 / 108.3 / 144.3，乡村 114.1 / 104.9 / 125.4
  srb: { urban: { 1: 112, 2: 108.3, 3: 144.3 }, rural: { 1: 114.1, 2: 104.9, 3: 125.4 } },
  // 已经有 n 个孩子的家庭，以后还会再生一个的比例：全国一孩→二孩约 0.6、二孩→三孩约 0.16–0.19（2017 年全国生育状况抽样调查、北方七省队列研究）；城乡差异没有找到数据，按农村高、城镇低估计
  more: { 1: { urban: 0.5, rural: 0.68 }, 2: { urban: 0.12, rural: 0.25 } },
  // 再生的倾向：[还没有儿子时, 已有儿子时] 的倍数（重男轻女，估计；三孩性别比 132 远高于二孩 107）
  noSon: { 1: [1.3, 0.8], 2: [2.2, 0.65] },
  momMax: 42, // 妈妈超过这个年龄一般不再生
};
export const UR = () => S.rural ? 'rural' : 'urban';
export const boyOf = order => { const r = SIB.srb[UR()][Math.min(3, order)]; return chance(r / (100 + r)); };
// 你上面的哥哥姐姐是男是女：按分孩次性别比抽，再按「没有儿子更可能接着生」加权（拒绝抽样）
export function olderSibSexes(n) {
  let kMax = 1; for (let i = 1; i <= n; i++) kMax *= Math.max(...SIB.noSon[Math.min(2, i)]);
  for (let t = 0; t < 50; t++) {
    const sx = []; for (let i = 1; i <= n; i++) sx.push(boyOf(i) ? 'M' : 'F');
    let w = 1;
    for (let i = 1; i <= n; i++) { const k = SIB.noSon[Math.min(2, i)]; w *= sx.slice(0, i).includes('M') ? k[1] : k[0]; }
    if (chance(w / kMax)) return sx;
  }
  return Array.from({ length: n }, () => chance(0.5) ? 'M' : 'F');
}
// 以后还会不会有弟弟妹妹：出生时就定好在你几岁时出生
export function planNextSib() {
  const f = S.fam, n = 1 + f.sibs.length;
  S.flags.nextSib = null;
  if (n >= 3 || !SIB.more[n]) return;
  const hasSon = S.sex === 'M' || f.sibs.some(s => s.sex === 'M');
  const p = SIB.more[n][S.rural ? 'rural' : 'urban'] * SIB.noSon[n][hasSon ? 1 : 0];
  if (!chance(Math.min(0.95, p))) return;
  const at = S.age + Math.max(1, Math.round(gauss(...SIB.gap[n]))); // 这个函数总在最小的孩子刚出生时调用
  if (f.mom.age + (at - S.age) > SIB.momMax) return;
  S.flags.nextSib = at;
}
export function newSib() {
  const f = S.fam, sx = boyOf(2 + f.sibs.length) ? 'M' : 'F';
  // 第二个弟弟妹妹：接着前一个写（原来两回一字不差）
  const before = f.sibs.filter(s => s.rel === '弟弟' || s.rel === '妹妹').length, w = sx === 'M' ? '弟弟' : '妹妹';
  f.sibs.push({ rel: w, sex: sx, age: 0, alive: true });
  eff({ h: -1, so: 2 });
  log(before ? `家里又添了一个${w}。${f.dad.alive ? '这回你已经是大孩子了，大人们忙不过来的时候，摇篮就交给你看着。' : '爸爸没能等到这一天。'}`
    : `家里多了一个${w}。${f.dad.alive ? '大人的注意力一下子都跑到了小婴儿身上。' : '爸爸没能等到这一天。'}`, 'ev');
  planNextSib();
}
// 弟弟妹妹出生的前提：妈妈在世、父母没有离婚，爸爸在世或者走了还不到一个孕期（遗腹子）
const sibCanCome = () => {
  const f = S.fam;
  return f.mom.alive && !S.flags.parDiv && (f.dad.alive || f.dad.diedM != null && nowM() - f.dad.diedM <= PREG_MONTHS);
};
export const sibsAlive = () => S.fam.sibs.filter(s => s.alive);
/** 你和这位兄弟姐妹两个人怎么说：兄弟俩、姐妹俩、姐弟俩、兄妹俩 */
export const pairOf = (s: Sibling) => S.sex === s.sex ? (S.sex === 'M' ? '兄弟俩' : '姐妹俩') : ['姐姐', '弟弟'].includes(s.rel) ? '姐弟俩' : '兄妹俩';
/** 你连同还在世的兄弟姐妹一共几个人，说成一个词：两个人说「兄妹俩」，都是男的说「兄弟三个」，都是女的说「姐妹三个」，
 *  别的说「兄弟姐妹四个」（原来写「兄弟姐妹2人平分」） */
export function sibsWord() {
  const xs = sibsAlive(), n = xs.length + 1;
  if (n === 2) return pairOf(xs[0]);
  const cn = ['', '', '两', '三', '四', '五', '六', '七', '八', '九', '十'][n] || String(n);
  const sx = new Set([S.sex, ...xs.map(x => x.sex)]);
  return sx.size === 1 ? `${S.sex === 'M' ? '兄弟' : '姐妹'}${cn}个` : `兄弟姐妹${cn}个`;
}
/** 最大的孙辈几岁了（还没有孙辈是 -1） */
export const gkAge = () => S.flags.gkAt != null ? S.age - S.flags.gkAt : -1;
// 兄弟姐妹的去世：和你同一代人，用你出生地、城乡、对应性别的生命表（就是你自己的那张表，只是不乘健康、MORT_K 这些修正），按他们当年的年龄每月判定
function sibMonth(s: Sibling) {
  if (!chance(qMonth(kinLT('sib', s.sex), s.age))) return;
  s.alive = false; s.diedAt = S.age;
  // 分量：配偶、父母、孩子 > 兄弟姐妹 > 别的。兄弟姐妹年轻时走是大事，爸妈还在的，是爸妈白发人送黑发人；
  // 八十五岁以后走的写得轻一些，不算大事：那个年纪，同辈的人一个个走，是常事
  const f = S.fam, pw = f.mom.alive && f.dad.alive ? '爸妈' : f.mom.alive ? '妈妈' : f.dad.alive ? '爸爸' : '', last = !sibsAlive().length && f.sibs.length > 0;
  const pair = pairOf(s);
  const alone = last ? `${f.sibs.length > 1 ? '兄弟姐妹里' : pair}，就剩你一个了。` : '';
  // 两个哥哥（姐姐）先后走的，第二个写「另一个」
  const rel = f.sibs.some(x => x !== s && x.rel === s.rel && !x.alive) ? `另一个${s.rel}` : s.rel;
  if (s.age >= 85) { log(`${rel}走了，${s.age}岁。${alone}`, 'loss'); eff({ h: -3, so: -1 }); return; }
  const tail = pw ? `${pw}白发人送黑发人，一下子老了很多。` : alone;
  major(s.age < 18 ? `${rel}走了，才${s.age}岁。${tail}` : `${rel}去世了，享年${s.age}岁。${tail}`, 'loss');
  eff({ h: S.age < 18 || s.age < 60 ? -8 : -5, so: -2 });
}
// ===== 家人的变化 =====
// 年龄一年长一次，在你生日那个月（第 0 岁那年不长：出生时的年龄就是那一年的年龄）。
// 去世、父母生病按月判定，年概率按 perMonth 换算。生命表的口径沿用按年时期：那时是年末先长一岁再判定，
// 所以父母、配偶在你 a 岁这一年用的是「现在的年龄 + 1」那一行，这样一年下来的死亡概率和原来一样，父母、配偶的寿命分布不变。
// 你的孩子按自己的生日算年龄（见下面的 kidsMonth），兄弟姐妹在你的生日那个月长一岁、按当年的年龄判定。
const PAR_ILL_M = perMonth(0.03); // 父母 62 岁以后每年约 3% 病倒、需要人照顾（估计）
function famAgeUp() {
  const f = S.fam;
  for (const k of ['mom', 'dad'] as const) if (f[k].alive) f[k].age++;
  for (const s of f.sibs) if (s.alive) s.age++;
  const pt = f.partner;
  if (pt && pt.alive && f.married) {
    pt.age++;
    // 配偶的收入每年按同一套公式更新；到了退休年龄领养老金（partnerPension）
    if (pt.k != null && !pt.retired) {
      if (!pt.jk && pt.age >= pt.startAge) partnerJob(pt);
      else if (pt.jk) pt.inc = partnerInc(pt);
      if (pt.jk && pt.age >= retireAgeOf(pt.sex, pt.jk)) { pt.retired = 1; pt.inc = Math.round(partnerPension(pt)); }
    }
  }
}
// 配偶的养老金：和你本人同一条规则（career.ts 的 retire），按退休时你所在的省。
// 只交城乡居民养老保险的职业（RESID_PENSION_JOBS）领城乡居民养老金，个体户另加一点经营攒下的收入（和你本人一样，按最后收入的一成）；
// 其余领职工养老金：所在省职工养老金人均 × 平均工资倍数 × 缴费年数（上下限和你本人相同），机关事业单位 ×1.2。
// 配偶没有逐月的缴费记录，简化成：从参加工作一直缴到退休、中间不断（不满 15 年的领居民养老金）；
// 平均工资倍数用退休前的收入 ÷ 当地城镇人均可支配收入 ÷ 2.5（和你本人的口径一样）。配偶的个人系数不变，工龄系数一生平均约 1.03、退休时约 0.97，
// 所以退休前的收入和一生的平均工资差不多，不再折算。退休以后不调整（你本人的养老金也不调，钱都按不变价算）
export function partnerPension(pt: Partner) {
  const pv = PBY[S.loc.p], penE = pv.penE || 45903, penR = pv.penR || RESID_PENSION;
  if (RESID_PENSION_JOBS.has(pt.jk)) return penR + (pt.jk === 'shop' ? pt.inc * 0.1 : 0);
  const y = Math.max(0, pt.age - pt.startAge);
  if (y < PEN_MIN_YEARS) return penR;
  const r = pt.inc / (pv.incU || pv.inc);
  return penE * clamp(r / 2.5, 0.6, 1.8) * clamp(y / PEN_YEARS, 0.45, 1.25) * (JOBS[pt.jk] && JOBS[pt.jk].stable ? 1.2 : 1);
}
// 父母去世那一句：原来只有「享年几岁」和三种亲疏的尾巴，七成的局里一字不差。现在加上 Ta 这一辈子是怎么过的（干的哪一行、病了多久），
// 你在不在身边也多几种说法（seedSay，按种子挑，不耗随机数）。后面紧跟着丧事（content/echoes.ts 的 funerals），赶回去的路上那一句在那边写
const parW = () => S.fam.mom.alive && S.fam.dad.alive ? '爸妈' : S.fam.mom.alive ? '妈妈' : S.fam.dad.alive ? '爸爸' : null;
function parDeathLine(p, male: boolean, c: number, grown: boolean) {
  const w = male ? '爸爸' : '妈妈', ta = male ? '他' : '她', k = male ? 'pdD' : 'pdM', jk = p.jk, rur = S.home.kind === 'rural';
  const near = S.flags.parWithMe || c >= 75;
  const life = S.age < 12 ? '' : seedSay(k + '.life', ['',
    [jk === 'farmer', `${ta}种了一辈子地，走之前那年，还在念叨屋后那块地该翻了。`],
    [jk === 'migrant', `${ta}年轻时在外面打了大半辈子工，老了才回到家里，清闲日子没过上几年。`],
    [jk === 'build', `${ta}在工地上干了大半辈子，一双手到最后都伸不直。`],
    [jk === 'teacher', `${ta}教了一辈子书。床头的抽屉里，还收着几十年来学生寄来的贺卡。`],
    [jk === 'doctor' || jk === 'nurse', `${ta}在医院干了一辈子，见惯了生老病死。轮到自己，倒是一直让你们别担心。`],
    [jk === 'factory' || jk === 'skilled', `${ta}在厂里干了几十年。退休时厂里发的那个搪瓷缸子，一直摆在${ta}的床头。`],
    [jk === 'civil', `${ta}在单位里规规矩矩干了一辈子，退休以后，每天晚上还是准时看新闻。`],
    [jk === 'shop', `${ta}守了半辈子的小店，到老了算账还比计算器快。`],
    [jk === 'driver', `${ta}开了一辈子车，到老了，哪条路怎么走还记得清清楚楚。`],
    [jk === 'home' && !male, `${ta}操持了一辈子的家。走的时候，冰箱里还冻着${ta}包的饺子。`],
    [jk === 'home' && male, `${ta}这辈子没出过远门，守着家，守着你们。`],
    [!!p.ill, `病了这几年，${ta}瘦了一大圈，最后那些天，已经不太认得人了。`],
    [!p.ill && !near, `${ta}走得很突然，前一个星期还在电话里问你吃得好不好。`],
    [rur && p.age >= 75, `${ta}是在老屋里走的，睡在那张睡了几十年的床上。`]]);
  const tail = S.age < 18 ? seedSay(k + '.kid', ['你还没有长大。', [!!S.school, '那天你是被老师从教室里叫出去的，书包还放在课桌上。'], '那几天，大人们说话的时候都避着你。'])
    : !grown ? ''
    : near ? seedSay(k + '.near', ['最后那段日子，你一直在身边。', '最后那段日子，你请了长假，每天守在床边。', `走的那天晚上，你就在床边，握着${ta}的手。`, '最后那几天，你在病床边的陪护椅上睡了一个星期。'])
    : c < 35 ? seedSay(k + '.far', ['你赶回去的时候，已经来不及了。上一次回家，是好几年前。', `接到电话的时候，你在${S.loc.city}。赶到家，${ta}已经走了。上一次见面，还是好几年前的春节。`, `你最后一次跟${ta}说话，是在电话里。${ta}问你什么时候回来，你说忙完这阵。`])
    : '';
  return `${w}去世了，享年${p.age}岁。${life}${tail}`;
}
function parentMonth(p, male: boolean) {
  const T = kinLT('par', male ? 'M' : 'F'), x = p.age + 1;
  if (chance(p.ill ? perMonth(Math.min(1, T.q[Math.min(119, x)] * 2)) : qMonth(T, x))) {
    p.alive = false; p.diedAt = S.age; p.diedM = nowM();
    // 亲疏（actions.ts）：常回家的，最后那段日子你在身边；很少回去的，赶到时已经来不及了
    const c = S.close?.par ?? 70, grown = S.age >= 18 && S.indep;
    major(parDeathLine(p, male, c, grown), 'loss');
    eff({ h: S.age < 18 ? -14 : grown && c < 35 ? -13 : -9, so: -3 });
    // 紧接着办丧事（content/echoes.ts 的 funerals，这个月家人的结算完了就写）。apart：父母离婚后不跟着生活、也不亲的那一位；
    // wm：一直跟着你住（这两样都要在 parentGone 改「跟着谁」、清掉 parWithMe 之前记）
    const F = S.flags, apart = !!F.parDiv && !!F.parDivWith && F.parDivWith !== (male ? 'dad' : 'mom') && c < 60 ? 1 : 0;
    (F.funeral ||= []).push({ who: male ? 'dad' : 'mom', m: nowM(), c, apart, wm: F.parWithMe ? 1 : 0 });
    parentGone(male ? 'dad' : 'mom');
  } else if (x >= 62 && !p.ill && chance(PAR_ILL_M)) p.ill = 1;
}
// 父母一方去世以后：留守的情况跟着变（只在你还是留守儿童的年纪，16 岁以前；之后 lb 只是「小时候留守过」的记录）；
// 父母都不在了，也就不再「跟父母住在一起」
function parentGone(who: 'dad' | 'mom') {
  const F = S.flags, f = S.fam, other = who === 'dad' ? 'mom' : 'dad';
  if (S.age < 16 && F.lbWho) {
    if (F.lbWho === 'both') { F.lb = 'one'; F.lbWho = other; }          // 父母都在外打工：剩下的一方还在外面，你照样由老人带
    else if (F.lbWho === who) { F.lb = undefined; F.lbWho = undefined; } // 外出的那一方走了：在家的那一方本来就在你身边，不再算留守
    else if (!F.carer) F.carer = who === 'mom' ? '奶奶' : '外婆';        // 在家带你的那一方走了、外出的还在外面：交给老人带（估计多是同住的爷爷奶奶）
  }
  if (F.parDiv && F.parDivWith === who) F.parDivWith = other; // 父母离婚后跟着的那一位走了：跟另一位
  if (!f.mom.alive && !f.dad.alive) F.parWithMe = undefined;
}
// 配偶去世：一起走过了几年之外，按怎么认识的、走的时候身边有谁挑一句（seedSay）
function ptDeathLine(pt: Partner) {
  const y = S.age - pt.marriedAt, ta = pt.sex === 'M' ? '他' : '她', g = kidsAlive().filter(k => k.age >= 18 && !k.ex), kids = g.length > 0;
  // 孩子在哪（abode.ts）：外地的「赶回来」，同城的「赶过来」，住在一起的就守在床边；一个孩子写名字，不写「孩子们都」
  const come = g.some(k => comeW(k) === '赶回来') ? '赶回来了' : g.some(k => comeW(k)) ? '赶过来了' : '守在床边';
  return `${pt.name}去世了，享年${pt.age}岁。` + seedSay('ptDie', [`你们一起走过了${y}年。`, `你们一起走过了${y}年。走的前一天，${ta}还在念叨阳台上的花该浇水了。`, `${ta}是在医院走的，你一直握着${ta}的手。你们一起走过了${y}年。`,
    [kids, `${kidsW(g)}${g.length >= 2 ? '都' : ''}${come}。你们一起走过了${y}年，最后那几天，${ta}一直在问你吃饭了没有。`], [pt.how === 'school', `你们是上学时认识的，后来一起走过了${y}年。你到现在还记得${ta}那时候的样子。`],
    [pt.how === 'work', `你们是在单位认识的，那时候${ta}的座位在你斜对面。后来一起走过了${y}年。`], [pt.how === 'blind', `当年是相亲认识的，头一回见面，你们俩都没怎么说话。后来一起走过了${y}年。`]]);
}
function familyDeaths() {
  const f = S.fam;
  if (f.mom.alive) parentMonth(f.mom, false);
  if (f.dad.alive) parentMonth(f.dad, true);
  const pt = f.partner;
  if (pt && pt.alive && f.married && chance(qMonth(kinLT('pt', pt.sex), pt.age + 1))) {
    // 丧偶：不再算已婚，以后还可以再认识人（f.partner 留着，界面显示「丧偶」，再婚时被替换）
    pt.alive = false; f.married = false; S.flags.widowed = S.age; markDoc('marry', `${calYear()}.${calMonth()} 丧偶`, 'gray', true); const le = loveOf(pt); if (le) le.died = S.age; major(ptDeathLine(pt), 'loss'); eff({ h: -15, so: -6 }); (S.flags.funeral ||= []).push({ who: 'pt', m: nowM(), c: 100 });
    if (S.sex === 'M' && S.flags.preg) S.flags.preg = null; // 怀着孩子的是她
  }
  for (const s of f.sibs) if (s.alive) sibMonth(s);
  for (const k of f.kids) {
    if (!k.alive) continue;
    if (chance(qMonth(kinLT('kid', k.sex), k.age))) kidGone(k);
  }
}

// ===== 孩子先走 =====
// 白发人送黑发人：一生里最重的几件事之一。按孩子多大、怎么走的、你多大写成一个场景；Ta 留下的孩子、离婚后跟着对方的，也写进去。
// 健康、幸福都是重击，之后十年幸福的目标值都压着（stats.ts 的 griefH），忌日、孙辈、老了以后还会想起（content/echoes.ts「孩子先走」）
const KID_CAUSE = {
  baby: ['一场高烧', '先天的心脏病', '肺炎'],
  small: ['一场急病', '肺炎', '摔伤'],
  teen: ['溺水', '车祸', '白血病'],
  student: ['车祸', '溺水', '癌症', '心梗'],
  adult: ['车祸', '心梗', '癌症', '意外'],
  mid: ['癌症', '脑出血', '心梗', '车祸'],
};
function kidGone(k: Kid) {
  const mo = nowM() - k.bornM, a = k.age, me = S.age, n = k.name, ta = k.sex === 'M' ? '他' : '她';
  k.alive = false; k.diedAt = me;
  const f = S.fam, pt = f.married && f.partner && f.partner.alive && f.partner.marriedAt != null && f.partner.marriedAt <= k.bornAt ? f.partner : null;
  const out: string[] = [], summer = [5, 6, 7, 8, 9].includes(calMonth()); // 溺水只在天热的时候
  const cause = (xs: string[]) => pick(xs.filter(c => c !== '溺水' || summer));
  if (a === 0) {
    if (!mo) out.push(`${n}出生没几天就走了。你只抱过${ta}几次，${ta}的小手攥着你的手指，攥得很紧。那张出生医学证明，后来一直压在抽屉最底下。`);
    else out.push(`${n}走了，出生才${mo}个月。${pick(KID_CAUSE.baby)}，从送进医院到走，不到一个星期。`,
      pick(['那个小小的骨灰盒，你一只手就捧得住。', `小床、奶瓶、还没拆封的尿不湿，${pt ? pt.name : '你'}一样也不让人动。`]));
  } else if (a < 6) {
    const c = pick(KID_CAUSE.small);
    out.push(`${n}走了，才${a}岁。${c === '摔伤' ? `一转眼的工夫，${ta}从楼梯上摔了下去，再也没有醒过来` : `${c}，来得又急又凶，医生也没有办法`}。`,
      pick([`${ta}的小鞋还摆在门口，你每天进门都要看一眼。`, `${ta}最喜欢的那个玩具，你放进了${ta}的小骨灰盒里。`]));
  } else if (a < 18) {
    const c = cause(KID_CAUSE.teen);
    out.push(`${n}走了，才${a}岁。${c === '溺水' ? `${[7, 8].includes(calMonth()) ? '暑假里' : '周末'}${ta}和同学去河边玩，再也没有回来` : c === '车祸' ? '放学路上的一场车祸' : `查出白血病以后，${pt ? '你们' : '你'}跑遍了能去的医院，${ta}还是没撑过那个冬天`}。`,
      pick([`${ta}的书包还挂在门后，作业本上的字写到一半。`, `学校里给${ta}留着座位，班主任说，同学们折了一千只纸鹤。`]));
  } else {
    const study = a < 23 && !k.path?.startsWith('没有'); // 还在读书
    const c = cause(a < 40 ? (study ? KID_CAUSE.student : KID_CAUSE.adult) : KID_CAUSE.mid), slow = c === '癌症';
    const how = { 车祸: '出了车祸，没有抢救过来', 溺水: '和同学去水库游泳，再也没有上来', 心梗: `在${study ? '学校' : '单位'}突然倒下，是心梗，送到医院已经晚了`,
      癌症: '查出癌症，治了一年多，还是没留住', 脑出血: '脑出血，在ICU里躺了十几天', 意外: '在外地出了意外，等你赶到，人已经没了' }[c];
    const ma = S.sex === 'M' ? '爸' : '妈';
    out.push(`${n}走了，才${a}岁。${ta}${how}。`);
    if (k.ex) out.push(`离婚以后，${ta}一直跟着对方生活，你们一年见不了几面。`);
    // 和你吵翻了、还没和好的（content/grown.ts 的 Kid.feud）：到最后也没说上话
    else if (k.feud != null && k.mend == null) out.push(pick([`你们已经${Math.max(2, me - k.feud)}年没说过话了。你一直想，等${ta}先开口。`, `那一架以后，你们${Math.max(2, me - k.feud)}年没见过面。${ta}的电话号码，你存着，一直没打。`]));
    else if (slow) out.push(pick([`最后那几个月，你一直守在病床边，看着${ta}一天天瘦下去。`, `${ta}走的那天，拉着你的手说：「${ma}，别哭。」`]));
    else out.push(pick([`出事前几天，${ta}还打电话来，说周末回来吃饭。`, `${ta}手机里存着你的号码，备注是「${ma}」，一直置顶。`]));
    out.push(me >= 60 ? `白发人送黑发人。你${me}岁了，一直以为，会是${ta}送你走。` : '白发人送黑发人。葬礼上你站不住，是被人扶着的。');
    if (k.gk) out.push(a < 45 ? `${ta}留下的孩子还小，抱着你的腿，问${k.sex === 'M' ? '爸爸' : '妈妈'}去哪了。` : `${ta}的孩子扶着你，站在${ta}的灵前。`);
  }
  // 还没长大的孩子：另一半、爷爷奶奶，那以后的家
  if (a < 18) {
    if (k.ex) out.push(`离婚以后，${ta}跟着对方生活，你一个月才见${ta}一次。最后一次见面，${ta}还问你下次什么时候来。`);
    if (pt) out.push(pick([`${pt.name}抱着${ta}的小外套，在床边坐了一整夜。`, `${pt.name}好几个月不愿意出门，一听见楼下有小孩笑，就把窗户关上。`]));
    const pw = f.mom.alive && f.dad.alive ? '爸妈' : f.mom.alive ? '妈妈' : f.dad.alive ? '爸爸' : '';
    if (pw && a > 0) out.push(`${pw}赶来的时候，一进门就哭得站不住。`);
    out.push('那以后很久，家里没有人笑过。');
  }
  // 一直跟着这个孩子住的（S.flags.oldLive、grandHelp 都是「和子女住」）：Ta 留下了孩子的，留下来帮着带；没有的，那个家里没有你的孩子了，搬出来
  // 住的就是 Ta 家（abode.ts 的 oldWith；去 Ta 那边带孙辈的也是）：原来只看还有没有别的孩子，住在儿子家、儿子走了，还写成住在另一个孩子家
  const we = f.married && f.partner?.alive, host = atKid() && (S.flags.oldWith === n || !S.flags.oldWith && (S.late?.gk?.of === n || !kidsAlive().length));
  if (host) {
    if (k.gk) out.push(`${we ? '你们' : '你'}没有搬走，留下来帮着带${ta}的孩子。`);
    else { moveOutKid(); out.push(we ? `那之后，你们从${ta}家搬了出来。` : `那之后，你从${ta}家搬了出来，一个人住。`); }
  }
  major(out.join(''), 'loss');
  (S.flags.kidLost ||= []).push({ name: n, sex: k.sex, age: a, at: me, m: nowM(), ...(k.gk ? { gk: k.gk } : {}) });
  eff({ h: a === 0 ? -25 : -30, hl: me >= 60 ? -10 : -5, so: -5 });
}
export const kidsAlive = () => S.fam.kids.filter(k => k.alive);
/** 抚养费（每月）：到手收入的两成一个孩子，最多一半，取整到百元（估计） */
export const supportOf = (net: number, n: number) => n > 0 ? Math.round(Math.max(0, net) * Math.min(0.5, 0.2 * n) / 100) * 100 : 0;
/** 这个月的抚养费：收的为正、给的为负；孩子满十八岁那个月停 */
export function supportMonth() {
  const s = S.flags.support; if (!s) return 0;
  if (nowM() >= s.until) { S.flags.support = undefined; return 0; }
  return s.m;
}
/** 孩子出生。pa：另一位家长（默认是现在的配偶；怀孕期间离婚、丧偶的，用怀孕时记下的） */
export function haveKid(pa?: { name: string; sur: string }) {
  const o = pa || S.fam.partner, on = o ? o.name : '';
  const _k = haveKid0(pa); kidDoc(_k, on); return _k;
}
export function haveKid0(pa?: { name: string; sur: string }) {
  const sex: Sex = chance(0.524) ? 'M' : 'F';
  const o = pa || S.fam.partner;
  const sur = S.sex === 'M' ? S.surname : (o ? o.sur : S.surname);
  const nm = makeName(sex, S.eth, sur || undefined, calYear(), [S.name, o && o.name]);
  const k: Kid = { name: nm.full, sex, bornAt: S.age, bornM: nowM(), age: 0, alive: true };
  S.fam.kids.push(k);
  return k;
}

// ===== 哪些抉择今年会出现 =====
/** 能不能考虑要孩子：怀着孕的时候不能 */
export function canBaby() {
  if (S.flags.preg) return false;
  const wifeAge = S.sex === 'F' ? S.age : S.fam.partner.age;
  return wifeAge >= 22 && wifeAge <= 42 && kidsAlive().length < 3;
}
// 已婚、能生的人每年决定要孩子的概率（按已有几个孩子）。按月以后结婚更早，原来的 [0.3, 0.09, 0.02] 让人均孩子从 1.14 升到 1.20；
// 整体乘约 0.83 回到 1.11（联合国估计近年总和生育率约 1.0，2020 年普查 1.3）
// 已婚、能生的人每年问一次要不要孩子的概率。头胎：结婚半年以后、头三年里每年 0.75（平均结婚一年左右问），以后每年 0.15；
// 说了「暂时不要」的，有界面的人生两年后再问（抉择 baby 的 quiet，monthDecisions 里也按这个等）。
// 原来头胎也是每年 0.25：结婚七年都可能一次没问过，加上说了不要以后四年不问，女性三十一二岁才生头胎（2020 年普查平均初育年龄约 27.5 岁）。
// 头胎早了，要老二的年头就多了：老二从 0.075 降到 0.05，人均孩子仍在 1.1 左右
export const babyP = () => {
  const n = kidsAlive().length, p = S.fam.partner;
  if (n) return [0, 0.05, 0.017][Math.min(2, n)];
  const mo = !p ? 0 : p.wedM != null ? nowM() - p.wedM : (S.age - (p.marriedAt ?? S.age)) * MONTHS;
  return mo < 6 ? 0 : mo < 36 ? 0.75 : 0.15;
};

// ===== 生日那个月 =====
/** 家人长一岁（配偶的工作、收入跟着更新），然后弟弟妹妹出生（出生时就定好了在你几岁时出生） */
export function sibYearStart() {
  if (S.age > 0) famAgeUp();
  if (S.flags.nextSib === S.age && sibCanCome()) newSib();
}

// ===== 你的孩子长大 =====
// 年龄按孩子自己的生日算：出生后满几个 12 个月，在孩子的生日那个月长一岁（原来按你的生日长，0 岁那一年平均只有约 5.5 个月）。
// 上小学和你本人同一条线（calendar.ts）：9 月 1 日前满 6 岁的当年 9 月入学，也就是 9 月时出生满 73–84 个月的那一次；
// 高考在入学后第 12 年的 6 月，也就是 6 月时出生满 214–225 个月
const KID_SCHOOL_MO: [number, number] = [73, 84], KID_GAOKAO_MO: [number, number] = [214, 225], KID_RETAKE_MO: [number, number] = [226, 237];
const inR = (x: number, r: [number, number]) => x >= r[0] && x <= r[1];
// 孩子自己的性子（0–1，按种子和名字定，不耗随机数）：一辈子不变，长大以后去哪儿、走哪条路都看它（content/grown.ts）。
// out：想不想往外走（去外地读书、去大城市、出国）；grit：倔不倔、要不要强（复读、创业、和你吵起来不低头）
export const kidOut = (k: Kid) => seedRoll('kidOut|' + k.name);
export const kidGrit = (k: Kid) => seedRoll('kidGrit|' + k.name);
/** 考砸了要不要复读：只考上大专、没考上的，要强的孩子（没考上的更要强才肯），家里拿得出复读的钱 */
const wantRetake = (k: Kid, t: string) => !k.ex && !k.rt && (t.includes('大专') ? kidGrit(k) >= 0.8 : t.startsWith('没有') && kidGrit(k) >= 0.9 && S.q >= 2)
  && (S.q >= 3 || liquidBalance() >= placeInc() * 0.4);
function retakeLine(k: Kid, t: string, fee: number) {
  const ta = k.sex === 'M' ? '他' : '她', x = t.includes('大专') ? '只考上了大专' : '没考上';
  return seedSay('krt' + k.name, [`${k.name}参加了高考，${x}。分数出来那天，${ta}把自己关在屋里，第二天早上出来说：「我要复读。」`,
    `${k.name}参加了高考，${x}。${ta}说不甘心，要再考一年。你托人找了一所复读学校，一年${wan(fee)}。`,
    `${k.name}参加了高考，离本科线差了二十来分。${ta}班上考砸了的几个同学都去复读了，${ta}也去了。`,
    `${k.name}参加了高考，${x}。${ta}在饭桌上说：「再给我一年。」你看着${ta}，点了点头。`]);
}
function retakeDone(k: Kid, t: string) {
  const ta = k.sex === 'M' ? '他' : '她';
  return t.includes('本科') ? seedSay('krt2' + k.name, [`复读了一年，${k.name}又进了一回考场。这回考上了一所本科。查完分，${ta}给复读班的班主任打了个电话，说着说着哭了。`,
    `${k.name}复读的那一年，瘦了十几斤。第二年考上了本科，${ta}把去年的那张成绩单撕了。`, `复读了一年，${k.name}考上了本科，比去年多了六十多分。你在家里的群里发了个红包，谁也没说为什么。`])
    : seedSay('krt2' + k.name, [`复读了一年，${k.name}还是只考上了大专，比去年多了十几分。${ta}没再说什么，去报了到。`, `${k.name}复读完又考了一回，${t.includes('大专') ? '还是大专' : '还是没考上'}。${ta}说认了，那一年就当是多读了一年书。`,
      `第二年高考，${k.name}考得比去年还差一点。${ta}在屋里坐了一下午，出来说：「不考了。」`]);
}
// 老大上小学、高考：原来「某上小学了。」八成的局里都有。按你小时候是谁送去上学的、你在哪、干什么挑一句接在后面（seedSay）
function kidSchoolLine(k: Kid) {
  const t = k.sex === 'M' ? '他' : '她', pt = S.fam.married && S.fam.partner?.alive && S.fam.partner.city === S.loc.city ? S.fam.partner.name : '';
  return `${k.name}上小学了。` + seedSay('kpri' + k.name, ['', '开学那天，你请了半天假，在校门口一直站到最后一个家长都走了。', `开学第一天，${k.name}进了校门就没回头。你站在门口，倒是有点失落。`,
    `开学前一天晚上，你在${t}的每一支铅笔上都贴了名字。`, [!!pt, `你和${pt}一起送去的，在校门口给${t}拍了一张照片。`],
    [S.flags.lb === 'both', `开学那天，是你自己送${t}去的。你小时候上学，是${S.flags.carer || '奶奶'}送的。`], [S.loc.kind === 'rural', `学校在镇上。每天早上你骑电动车送，${t}坐在后座上，搂着你的腰。`],
    [isWorking() && S.loc.kind !== 'rural', '开学那天你请了假。家长群比工作群还热闹，一上午响个不停。']]);
}
function kidGkTail(k: Kid, t: string) {
  const ta = k.sex === 'M' ? '他' : '她';
  return t.includes('本科') ? seedSay('kgk' + k.name, ['', '查分那天，你比孩子还紧张，网页刷新了好几遍。', '填志愿那几天，一家人对着厚厚一本志愿书研究到半夜。', [S.edu <= 3, `你自己没读过大学。${k.name}的分数出来，你看了半天，才弄明白这个分算高还是低。`], [S.edu >= 6, '你想起自己高考的那一年，也是这样的六月。']])
    : t.includes('大专') ? seedSay('kgk' + k.name, ['', `分数不算高。${ta}说先读着，以后再想办法专升本。`, '你说大专也挺好，学门手艺。说完，你一个人在阳台上站了一会儿。'])
    : seedSay('kgk' + k.name, ['', `${ta}说不想再读书了，要出去挣钱。你劝了几回，没劝住。`]);
}
function kidsMonth(m: number) {
  const cm = calMonth(m), now = nowM();
  for (const k of S.fam.kids) {
    if (!k.alive) continue;
    const mo = now - k.bornM, a = Math.floor(mo / MONTHS);
    if (a !== k.age) { k.age = a; kidBirthday(k); }
    // 老二、老三上学、高考：接着老大写（「也」「轮到」），不是同一句话换个名字
    const big = S.fam.kids.find(x => x !== k && x.alive && !x.ex && !x.away && x.bornM < k.bornM && x.age >= 7);
    // 送回老家的孩子上小学，content/kids.ts 在这个月开始时写（是老人送去的，不是你一手牵一个）
    if (cm === 9 && inR(mo, KID_SCHOOL_MO) && !k.away) log(!big ? kidSchoolLine(k) : big.age <= 12 ? `${k.name}也上小学了，和${big.name}在同一所学校。早上你一手牵一个送去。` : `${k.name}也上小学了。${big.name}当年的书包，${k.sex === 'M' ? '他' : '她'}嫌旧，不肯背。`, 'ev');
    const re = k.rt === 1 && inR(mo, KID_RETAKE_MO);
    if (cm === 6 && (inR(mo, KID_GAOKAO_MO) && !k.rt || re)) {
      // edge：小时候在不在身边、上初中那一问（content/kids.ts）留下的一点倾斜；复读了一年的，考上本科的机会大一些，至少能上个大专
      const e = (k.edge || 0) + (re ? 0.15 : 0);
      const t = wpick([['考上了一所不错的本科', Math.max(0.05, 0.25 + S.q * 0.06 + (S.edu >= 6 ? 0.2 : 0) + e)], ['考上了大专', 0.5], ['没有继续读书，出去工作了', re ? 0.03 : Math.max(0.02, 0.25 - S.q * 0.03 - e / 2)]]);
      if (re) { k.rt = 2; k.path = t; log(retakeDone(k, t), t.includes('本科') ? 'good' : 'ev'); continue; }
      // 考砸了、要强的孩子：复读一年（这一年不填志愿，content/mid.ts 的 kidcollege 等明年）
      if (wantRetake(k, t)) { const fee = Math.round(placeInc() * 0.2 / 1e3) * 1e3; k.rt = 1; eff({ money: -fee }); log(retakeLine(k, t, fee), 'ev'); continue; }
      const was = S.fam.kids.find(x => x !== k && x.path && x.bornM < k.bornM);
      k.path = t; log(was ? `轮到${k.name}高考了，${t}${was.path === t ? `，和${was.name}当年一样` : ''}。` : `${k.name}参加了高考，${t}。` + kidGkTail(k, t), 'ev');
    }
  }
}
// 孩子的生日那个月：每年一次的结婚、生孩子判定
function kidBirthday(k: Kid) {
  if (k.age >= 22) settleKids(); // 成家立业的年纪：落脚的城市记下来（abode.ts），你以后搬了家，孩子还在那里
  // 今年要结婚：先由抉择 kidhome 定家里出多少钱。不打算结婚的、离过婚的（再婚在 content/grown.ts 写）不走这一步
  if (k.age >= 23 && k.age <= 38 && !k.married && !k.wed && k.ln !== 'single' && k.div == null && k.rt !== 1 && chance(0.11)) k.wed = 1;
  if (k.married && (k.gk || 0) < 2 && k.age <= 42 && chance(0.12)) {
    k.gk = (k.gk || 0) + 1; S.flags.grandkids = (S.flags.grandkids || 0) + 1; S.flags.gkAt ??= S.age;
    // 儿子的孩子叫你爷爷、奶奶，女儿的孩子叫你外公、外婆
    const gp = k.sex === 'M' ? (S.sex === 'M' ? '爷爷' : '奶奶') : (S.sex === 'M' ? '外公' : '外婆');
    // 头一回当上这个称呼才写「当上了」；同一个孩子的第二个、或者另一个同性别孩子的，是家里又添了一个
    const again = S.fam.kids.some(x => x !== k && x.sex === k.sex && x.gk);
    log(k.gk === 2 ? `${k.name}的第二个孩子出生了。你抱在怀里，说比${k.name}小时候还沉。` : again ? `${k.name}的孩子也出生了。家里的孙辈又多了一个。` : `你当上了${gp}。${k.name}的孩子出生了。`, 'good'); eff({ h: 6, so: 4 });
  }
}

// ===== 每个月月底 =====
/** 家人：怀孕到期的孩子出生，孩子长大（生日、入学、高考），父母、兄弟姐妹、配偶、孩子的去世，父母病倒。每个月判定一次 */
export function familyMonth(m: number) {
  const pg = S.flags.preg;
  if (pg && S.age * MONTHS + m >= pg.due) babyBorn(pg);
  kidsMonth(m);
  familyDeaths();
}
// 孕期按 40 周（约 9.2 个月）算：决定要孩子的那个月不算，往后第 9 个月月底出生，离做决定 9–10 个月
export const PREG_MONTHS = 9;
/** 决定要孩子以后：怀孕，约十个月后出生（familyMonth 里到期出生）。返回给抉择用的一段话 */
export function conceive() {
  const p = S.fam.partner;
  if (S.flags.preg || !p) return null;
  S.flags.preg = { due: S.age * MONTHS + S.month + PREG_MONTHS, pa: p.name, sur: p.sur };
  // 第二胎起写「又」，说是老几
  const n = S.fam.kids.length, who = S.sex === 'F' ? '你' : p.name;
  // 第一胎按种子换几种说法（原来就是一句「怀孕了」）；第二胎起让大的那个也出场。收烟灰缸的是抽烟的人（原来六局里四局都收了烟灰缸）
  const pw = parW(), o = S.fam.kids.filter(x => x.alive && !x.ex && x.age >= 3).pop(), belly = S.sex === 'F' ? '你' : p.name;
  return { t: n === 0 ? `${who}怀孕了。` + seedSay('preg0', ['', '验孕棒上的两道杠，你们对着看了好几遍。', 'B超单上那一小团影子，你们拍了照，没事就翻出来看。', [S.sex === 'F', '头三个月吐得厉害，闻到油烟就想跑。'],
      [S.sex === 'M' && !!S.flags.smoke, '你把家里的烟灰缸收了起来，又把楼道里堆的杂物清了一遍。'], [!!pw, `打电话告诉${pw}，电话那头高兴得说话都结巴了。`],
      [S.sex === 'M', `${p.name}说想吃酸的。你半夜跑了三条街，买回来一袋青杏，${p.sex === 'F' ? '她' : '他'}只吃了一个。`]])
    : `${who}又怀孕了，这一胎是老${['', '大', '二', '三', '四', '五', '六'][n + 1] || n + 1}。` + (o ? seedSay('preg' + n, ['', `${o.name}趴在${belly}的肚子上听了半天，说里面有人在敲门。`]) : ''), k: 'good' as const };
}
// 孩子出生那一句：几斤几两、在哪家医院、那天的样子（seedSay，按种子挑；原来只有「某出生了，是个男孩」）
const NO_SNOW = new Set(['GD', 'GX', 'HI', 'FJ', 'YN']);
function bornScene(kid: Kid, mate: boolean) {
  const wt = seedSay('bw' + kid.name, ['五斤八两', '六斤二两', '六斤半', '六斤九两', '七斤整', '七斤二两', '七斤四两', '七斤八两', '八斤一两']), cm = calMonth(), pw = parW();
  return wt + '。' + seedSay('bb' + kid.name, ['', `在${hospital('birth')}。`, [S.sex === 'M' && mate, '你在产房外面等了一整夜。护士抱出来的时候，你不敢伸手接。'], [S.sex === 'F', '生的时候疼了一整夜。护士把孩子放在你胸口，你哭了，孩子也哭了。'],
    [!!pw, `${pw}第二天一早就赶到了医院，抱着就不肯撒手。`], [(cm === 12 || cm <= 2) && !NO_SNOW.has(S.loc.p), '那天下着雪，病房的窗户上结了一层雾。'], [cm >= 6 && cm <= 8, '那天热得厉害，孩子的哭声比谁都响。'],
    [S.sex === 'M' && mate, '你给家族群发了一张照片，小脸皱巴巴的，像个小老头。消息一下子刷了几十条。']]);
}
// 出生：高兴，也花钱（生产、坐月子；数字沿用原来「要孩子」抉择里的）
function babyBorn(pg: { pa: string; sur: string }) {
  S.flags.preg = null;
  const pt = S.fam.partner, same = !!pt && pt.name === pg.pa;
  const kid = haveKid(same ? undefined : { name: pg.pa, sur: pg.sur });
  eff({ h: 6, so: 4, money: -placeInc() * 0.3 });
  // 配偶在怀孕期间去世（只会是你怀着孩子），或者离了婚
  const widow = same ? !pt.alive : S.flags.widowed != null && S.age - S.flags.widowed <= 1;
  const tail = same && pt.alive ? '' : widow ? '孩子的爸爸没能等到这一天。' : `这时你和${pg.pa}已经分开了。`;
  // 老二起：上面的孩子当上了哥哥姐姐
  const olders = S.fam.kids.filter(x => x !== kid && x.alive && !x.ex), o = olders[olders.length - 1];
  const sib = olders.length === 1 ? `${o.name}当上了${o.sex === 'M' ? '哥哥' : '姐姐'}。` : olders.length >= 2 ? `家里现在有${olders.length + 1}个孩子了。` : '';
  major(`${kid.name}出生了，是个${kid.sex === 'M' ? '男孩' : '女孩'}，${bornScene(kid, same && pt.alive)}${tail}${sib}`, 'good');
}
