// 一生的推进：出生、每年的安排（事件、抉择、里程碑）、逐步推进、年初年末的结算，以及同一秒出生的同伴。
import { birthDoc, idCardYear } from './docs';
import type { Life } from './types';

import { CAUSE, milestone } from './mortality';
import { CROSS_PROV, LABOR_OUT, NATION, PROVS, REGION_OF } from './data';
import { DEC } from './content/decisions';
import { fireDaily } from './content/daily';
import { funerals } from './content/echoes';
import { EVMAP } from './content/events';
import { focusMonth } from './focus';
import { JOBS, isWorking, mainJob, retire, retireAge } from './career';
import { S, setS } from './state';
import { SIB, UR, boyOf, familyMonth, olderSibSexes, planNextSib, sibYearStart } from './family';
import { log, moneyAround, moveLabel, out } from './journal';
import { MONTHS, monthStart } from './monthly';
import { planMonth, planYearSchedule, scheduleYearStart } from './schedule';
import { famHouseInit, famWealthInit, familyIncomeInit, makeParent, setParentJob } from './parents';
import { chance, clamp, gauss, ri, rnd, wpick } from './rng';
import { cityLoc, migrantCity, moveTo, placeInc, placeName } from './place';
import { die, healthMonth } from './health';
import { bodyMonth, driftMonth } from './stats';
import { studyMonth } from './education';
import { moneyMonth } from './finance';
import { kinYear } from './kin';
import { turnsYear } from './turns';
import { actsMonth, actsYear } from './actions';
import { cardsMonth, offerCard } from './cards';
import { plansMonth, plansYear } from './plans';
import { loveMonth } from './romance';
import { makeName } from './names';
import { ethHome } from './content/origin';
import { balanceW, persInit, persWords, persYear, shape, shownOf, tiltW, whyPick } from './personality';

// ===== 出生 =====
export function birth(seed, opts: { year?: number; headless?: boolean } = {}) {
  setS(<Life>{
    seed, rs: seed | 0, age: 0, t: 0, month: 0, birthYear: opts.year || 2026, birthMonth: 1,
    st: {}, flags: {}, done: {}, recent: [], log: [], years: [], queue: [], fT: {}, places: [], jobs: [],
    stats: { maxMoney: 0 }, phase: 'life', money: 0, income: 0, job: null, jobY: 0, wageK: 1,
    school: null, schoolEnd: null, edu: 0, house: null, pending: null, headless: !!opts.headless,
  });
  S.birthMonth = ri(1, 12);
  const p = wpick(PROVS.map(x => [x, x.b]));
  S.born = p.id;
  S.rural = !chance(p.u / 100);
  S.order = wpick([[1, NATION.order[0]], [2, NATION.order[1]], [3, NATION.order[2]]]); // 你是第几个孩子（孩次结构，国家统计局）
  S.sex = boyOf(S.order) ? 'M' : 'F'; // 分孩次出生性别比
  let eth = '汉族', r = rnd();
  for (const [e, sh] of p.eth) { if (r < sh) { eth = e; break; } r -= sh; }
  S.eth = eth;
  const L = ethHome(cityLoc(p.id), eth); // 少数民族多半生在聚居的地方（content/origin.ts）
  if (S.rural) L.kind = 'rural';
  S.loc = L; S.home = { ...L }; S.places = [L.city];
  const nm = makeName(S.sex, eth, undefined, S.birthYear);
  S.name = nm.full; S.surname = nm.sur;

  // 父母：和你本人同一套「学历 → 职业 → 工资」逻辑生成；家境由他们的收入反推（js/parents.js）
  // 哥哥姐姐：相邻两个孩子差几岁随机抽；妈妈生第一个孩子时至少 20 岁
  const gaps = []; for (let i = 1; i < S.order; i++) gaps.push(Math.max(1, Math.round(gauss(...SIB.gap[i]))));
  const span = gaps.reduce((a, b) => a + b, 0);
  const momAge = Math.round(clamp(Math.max(gauss(...SIB.momAge[UR()][S.order]), span + 20 + Math.max(0, gauss(1, 2))), 19, 45));
  S.fam = {
    mom: makeParent('F', momAge, S.rural, p.id),
    dad: makeParent('M', Math.round(clamp(momAge + gauss(2.5, 2.5), 20, 55)), S.rural, p.id),
    sibs: [], partner: null, married: false, kids: [], dating: null,
  };
  // 爸妈的名字：按他们自己的出生年代起（九十年代、八十年代的名字），爸爸和你同姓。用在出生登记表、人际关系上
  const F0 = S.fam;
  F0.dad.name = makeName('M', eth, S.surname || undefined, S.birthYear - F0.dad.age, [S.name]).full;
  F0.mom.name = makeName('F', eth, undefined, S.birthYear - F0.mom.age, [S.name]).full;
  S.indep = false;
  S.famMoney = 0; // 出生后在 planYear 之前设置
  const sexes = olderSibSexes(S.order - 1);
  let age = span;
  for (let i = 0; i < S.order - 1; i++) { S.fam.sibs.push({ rel: sexes[i] === 'M' ? '哥哥' : '姐姐', sex: sexes[i], age, alive: true }); age -= gaps[i]; }
  planNextSib();

  // 留守 / 随迁
  // 夫妻常常一起外出打工
  if (S.fam.dad.jk === 'migrant' && S.rural && S.fam.mom.jk !== 'migrant' && chance(0.6)) setParentJob(S.fam.mom, 'migrant');
  const dm = S.fam.dad.jk === 'migrant', mm = S.fam.mom.jk === 'migrant';
  // 2024 年义务教育阶段：随迁子女 1309 万（外省迁入 47%、本省外县 53%），农村留守儿童 858 万（统计年鉴 21-12）
  if (dm && mm) {
    // 随迁子女里外省迁入占 47%，高于外出农民工整体的跨省比例 38.3%；按地区比例同步放大
    if (chance(0.6)) { S.flags.mig = 1; moveTo(migrantCity(chance(Math.min(0.9, CROSS_PROV[REGION_OF[p.id] || 'west'] * 0.47 / 0.383)))); }
    else { S.flags.lb = 'both'; S.flags.lbWho = 'both'; S.flags.carer = chance(0.7) ? '奶奶' : '外婆'; }
  } else if ((dm || mm) && LABOR_OUT.has(p.id)) { S.flags.lb = 'one'; S.flags.lbWho = dm ? 'dad' : 'mom'; }

  S.st = {
    hl: clamp(gauss(76, 7) - (S.rural ? 2 : 0), 30, 98),
    h: clamp(gauss(62, 6), 30, 90),
    kn: clamp(gauss(48, 10), 10, 90), // 家境的影响在建档后补上
    so: clamp(gauss(55, 7), 25, 85),
  };
  familyIncomeInit(); // 家境由父母收入决定
  persInit(); // 性格（只用第三条随机数流）
  if (S.flags.lb === 'both') shape({ n: 0.15, e: -0.05 }); // 父母都外出的留守儿童：敏感一些（方向有研究支持，幅度是估计）
  // 家境、父母学历：家庭背景与成绩的相关约 0.32（中国研究元分析；PISA 京沪苏浙约解释一成差异），父母学历的梯度比收入陡（CFPS 2018）
  S.st.kn = clamp(S.st.kn + (S.q - 3) * 1.5 + (Math.max(S.fam.mom.edu, S.fam.dad.edu) - 4) * 2, 10, 90);
  famHouseInit();
  famWealthInit(); // 家里原有的积蓄和欠款
  log(birthText(), 'birth');
  birthDoc();
  planYear();
  return S;
}
export function birthText() {
  const f = S.fam;
  // 哥哥姐姐按称呼数一数，年纪大的那一类在前：「两个姐姐」「一个哥哥和两个姐姐」（原来写成「姐姐和姐姐」）
  const n: Record<string, number> = {};
  for (const s of f.sibs) n[s.rel] = (n[s.rel] || 0) + 1;
  const order = S.order === 1 ? '你是家里第一个孩子' : `你上面有${Object.keys(n).map(r => `${['', '一', '两', '三', '四', '五'][n[r]] || n[r]}个${r}`).join('和')}`;
  const where = S.flags.mig ? `出生在${placeName()}。你的户口在${placeName(S.home)}，爸妈在这里打工` : `出生在${placeName()}`;
  return `${S.birthYear}年${S.birthMonth}月，你${where}，是个${S.sex === 'M' ? '男孩' : '女孩'}。${order}。`;
}

// ===== 年度计划 =====
// 里程碑：和同一年出生的人比一比还剩多少（mortality.ts 的 milestone）。只挑数字有分量的几岁：
// 1、15、30 岁时几乎所有人都还在，读了也没感觉；一生读两三次就够，每次说法不一样
export const MILESTONES = [5, 60, 80, 90, 100];
// 调用前 S.month 已经是 0（出生时、endYear 长一岁时设好），年初结算里的 calYear()、nowM() 才是生日那个月的
export function planYear() {
  yearStart();
  if (S.phase !== 'life') return;
  planYearSchedule();
  planMonth(0);
}
// ===== 推进 =====
// 推进 dtYears 年（一年 = 1）。遇到需要玩家决定的抉择就停下。
export const tick = (dtYears: number) => tickTo(Math.min(S.t + dtYears, 1));
// 推进到这一年的进度 t（0–1）。结果只取决于在哪些时刻做了什么（抉择、改重心），与每一步走多远（帧率、倍速）无关，所以可以精确重放。
// 按月推进：每跨过一个月的边界，先触发这个月里排到的事，再做这个月的结算（endMonth）；第 12 个月结算完就是一年的结束
export function tickTo(t: number) {
  if (!S || S.phase !== 'life' || S.pending) return;
  const target = Math.min(t, 1);
  for (;;) {
    const m = S.month, end = monthStart(m + 1), upto = Math.min(target, end);
    while (S.queue.length && S.queue[0].at <= upto) {
      const e = S.queue.shift();
      S.t = e.at;
      fire(e);
      if (S.pending || S.phase !== 'life') return;
    }
    if (target < end) { S.t = Math.max(S.t, target); return; }
    S.t = end;
    endMonth(m);
    if (S.phase !== 'life') return;
    if (m === MONTHS - 1) { endYear(); return; }
    S.month = m + 1;
    planMonth(S.month);
  }
}
export function fire(e) {
  if (e.type === 'ev') {
    const ev = EVMAP[e.id];
    if (!ev || (ev.c && !ev.c())) return;
    S.done[ev.id] = S.age;
    (S.evN ||= {})[ev.id] = (S.evN[ev.id] || 0) + 1; // 一生里第几次（事件的 max、文字里的「又」）
    S.recent = [ev.id, ...S.recent].slice(0, 8);
    let r; moneyAround(() => moveLabel(r), () => { r = ev.run(); });
    out(r, 'ev', !!ev.big, ev.id);
  } else if (e.type === 'dec') openDec(e.id);
  else if (e.type === 'ms') milestone();
  else if (e.type === 'day') fireDaily(e.id);
}
// quiet：这一次不值得停下来问玩家（又认识了一个人、又一年要不要结婚……），顺其自然地定下，时间线上只写结果（见 AGENTS.md「抉择」）。
// 返回 true 按自动抉择抽；返回一个 k 就选它（维持现状，比如「再处处看」「暂时不要」：大事不能不问玩家就替 Ta 定了；
// 也可以是选项单上没有的 k，由 apply 自己处理，比如「keep」什么都不变）。
// 勾了「自动抉择」的，玩家已经把抉择交给了电脑：返回 k 的也按自动抉择抽，和无界面的人生一样
// decHook.stop：「另一个你」（game/altlife.ts）要在一个顺其自然定下的抉择上换一条路，那一次就照常停下来
export const decHook: { stop?: (id: string) => boolean } = {};
export function openDec(id) {
  const D = DEC[id]; if (!D) return;
  const d = D.build(); if (!d) return;
  S.done['dec_' + id] = S.age;
  if (S.headless) { resolveDec(id, d, autoPick(d)); return; }
  // 「今年」的牌（cards.ts）：不弹窗，挂在卡片上等玩家做；勾了自动抉择的、挂满了的，当场顺其自然地定掉
  if (D.card) { if (S.auto || !offerCard(id, d)) resolveDec(id, d, autoPick(d), true); return; }
  // 能选的只剩一项（比如买房全被银行拒了，只剩「继续租房」）：不是选择，不弹窗，静静按那一项结算
  const live = d.choices.filter(c => !c.off);
  if (live.length === 1) { resolveDec(id, d, live[0].k, true); return; }
  const q = D.quiet && D.quiet(d);
  if (q && !decHook.stop?.(id)) { resolveDec(id, d, typeof q === 'string' && !S.auto ? q : autoPick(d), true); return; }
  S.pending = { type: 'dec', id, d };
}
// 自动抉择：按选项的权重抽，权重再乘上性格的倾向（tilt）。性格把选中的那一项抬高了不少时，记下理由（resolveDec 写在记录下面）
// 基础权重先做份额修正（balanceW）：性格只决定谁选哪一项，人群里选各项的比例和不看性格时一样。
// 画着几率的选项（p）按几率打折：成的把握不到三成五的，越小越少选（原来自动的人生照样去选只有一成的「悄悄投简历」、只有5%的考公）
export const pW = (p?: number) => p == null ? 1 : Math.max(0.08, Math.min(1, p / 0.35));
export function autoPick(d) {
  const cs = d.choices.filter(c => !c.off), ts = cs.map(c => c.tilt), w0 = cs.map(c => (c.w == null ? 1 : c.w) * pW(c.p));
  const wb = S.pers ? balanceW(w0, ts) : w0, w = cs.map((c, i) => wb[i] * tiltW(c.tilt));
  const k = wpick(cs.map((c, i) => [c.k, w[i]]));
  if (S.pers) {
    const i = cs.findIndex(c => c.k === k), t = i >= 0 && !cs[i].noWhy ? whyPick(wb, ts, i) : null;
    d.why = t ? { k, t } : undefined;
  }
  return k;
}
// fork：一生里的岔路口。记下选了哪条、没选的有哪几条，结局回顾里列出来；结果记成人生大事。
// 没问玩家就定下的（quiet、只剩一项）不算岔路口；结果带 minor 的（「再等等」这类维持现状）也不算，也不记成大事。
// 结果带 small 的还是岔路口（结局回顾里列、「另一个你」能换一条路），只是这个结果本身不是人生大事：
// 名单上没有你、Ta 不肯过来、请了护工、怀上了（出生那天才是大事）……见 AGENTS.md「轻重」
// 记下在这一年的哪个时刻（t）、选的和没选的各是哪个 k：「另一个你」靠这些找到那一次抉择、换成另一条路重走
// 带志愿表的抉择（高考的「学校|专业」，content/gaokao.ts；考研的「kaoyan|学校|专业」）：D.base 取出单子上的那一项、D.label 说成一句；
// 没走的路是单子上别的几项（填的不是单子上的哪一项的，就是单子上的每一项）。结果里带 pick 的（「学了临床医学，去了武汉」），岔路口那一行写它
export function resolveDec(id, d, k, quiet = false) {
  const D = DEC[id], k0 = D.base ? D.base(k) : k;
  const c = d.choices.find(x => x.k === k0) || { label: k }, label = D.label ? D.label(k, d) : c.label;
  S.pending = null;
  if (!quiet) log(`${d.title} —— ${label}`, 'choice', d.why && d.why.k === k ? d.why.t : null);
  const r = moneyAround(() => d.title.replace(/[？?]$/, ''), () => D.apply(k, d.ctx || {}));
  const fork = !!D.fork && !(r && typeof r === 'object' && r.minor);
  if (fork && !quiet && !S.headless) {
    const alt = d.choices.filter(x => x.k !== k0 && !x.off);
    S.forks ||= [];
    S.forks.push({ a: S.age, t: S.t, id, title: d.title, pick: (r && typeof r === 'object' && r.pick) || label, k, alt: alt.map(x => x.label), ks: alt.map(x => x.k), res: r ? (typeof r === 'string' ? r : r.t) : null });
  }
  out(r, 'ev', fork && !(r && typeof r === 'object' && r.small), 'dec_' + id);
}
// 无界面的人生（同伴、校准）一次跑完一年：和有界面时一样按月推进、记下每件事发生在什么时候，只是抉择会被自动做掉
export function runHeadlessYear() { tickTo(1); }

// ===== 生日那个月：一年的开始 =====
// 顺序和原来的「年初」一样：弟弟妹妹出生 → 家里的大事 → 返聘、候鸟 → 入学、退休。
// 你的孩子在他们自己的生日那个月长一岁（family.ts 的 familyMonth），不在这里
export function yearStart() {
  sibYearStart();
  kinYear();
  turnsYear();
  actsYear();
  plansYear();
  scheduleYearStart();
}

// ===== 年末结算 =====
// 每个月月底的结算，各领域的钩子都在自己的文件里。顺序很重要（和原来的年末结算一致）：
// 重心 → 身体 → 钱 → 家人 → 恋爱 → 健康幸福的变化 → 记一笔一生曲线 → 生病和死亡
function endMonth(m: number) {
  focusMonth(m);
  bodyMonth(m);
  studyMonth();
  plansMonth();
  moneyMonth(m);
  familyMonth(m);
  funerals(); // 家人这个月走了的，丧事紧跟着去世那一条写
  loveMonth(m);
  actsMonth();
  cardsMonth();
  if (S.phase !== 'life') return;
  driftMonth(m);
  if (m === MONTHS - 1) S.years.push({ a: S.age, h: Math.round(S.st.h), hl: Math.round(S.st.hl), m: Math.round(S.money), s: statusLabel() });
  healthMonth(m);
}
// 第 12 个月结算完：长一岁，排下一年
export function endYear() {
  S.age++; S.t = 0; S.month = 0;
  if (S.age >= 110) { die('old'); return; }
  persYear();
  idCardYear(); // 16 岁办身份证，26、46 岁换证（docs.ts）
  planYear();
}
export function statusLabel() {
  if (S.age < 3) return '婴儿';
  if (S.age < 6) return '幼儿';
  if (S.school) return `读${S.school}`;
  if (S.job === 'seeking' && S.flags.disabled) return '养病'; // 中风致残以后辞了职，到病退年龄以前
  if (S.job) return S.job === 'retired' ? '退休' : `${JOBS[S.job].n} · ${S.loc.city}`;
  return '';
}

// ===== 同一秒出生的人 =====
export function runCompanion(seed) {
  const keep = S;
  try {
    birth(seed, { headless: true });
    const c = S;
    const tr = [];
    let guard = 0;
    while (c.phase === 'life' && guard++ < 130) { tr[c.age] = statusLabel(); runHeadlessYear(); }
    return summarizeCompanion(c, tr);
  } finally {
    setS(keep);
  }
}
function summarizeCompanion(c, tr) {
  return {
    name: c.name, sex: c.sex, eth: c.eth, born: c.born, place: placeName(c.home), rural: c.rural, q: c.q,
    death: c.death, edu: c.edu, job: mainJob(c), married: c.fam.married || c.flags.widowed != null, kids: c.fam.kids.length, places: c.places, tr,
    pw: c.pers && c.age >= 3 ? persWords(shownOf(c.pers.z, Math.min(c.age, 40), c.sex), 2) : undefined, // 同伴旁边整个一生都显示：按成年（40 岁，或离世时）的样子
  };
}
export function newLife(seed) {
  birth(seed);
  const me = S;
  me.comps = [1, 2, 3, 4].map(i => runCompanion((seed * 31 + i * 7919) | 0));
  setS(me);
  return me;
}
