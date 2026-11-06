// 当了父母：孩子那一段的两个岔路口，和它们几年、十几年以后的回响（见 AGENTS.md「少而重的选择」「回响」）。
// 原来三四十岁当了父母以后，孩子几乎只是背景（要不要孩子、再要一个、婚房陪嫁），没有一件是为孩子做的取舍。
// · 带在身边？（kidstay）：人在外地打工、上班，工作的城市里没有自己的房子（没户口，排不上公办的学位），老大快上小学的那个夏天问一次：
//   带在身边（民办、借读，一年多一笔学费，中考还得回老家考）/ 送回老家给爷爷奶奶（外公外婆）带（留守：一年见一两次，和你疏远，老人的身体）/
//   一个人辞职回老家陪着（家里少一份收入，夫妻两地）。你自己小时候是留守、随迁的，写进去。
// · 上初中（kidschool）：老大小学最后一年的春天问一次。按处境是不同的一问：
//   农村：去县城的私立初中 / 去县城陪读 / 在镇上读；人在外地、孩子带在身边：送回老家读初中 / 留下读民办 / 回老家陪读
//   （你小时候的「回老家读书」，kid.ts 的 kidMigBack，从爸妈这一边看）；孩子在老家的：接到身边 / 回去陪读 / 就让孩子在老家住校；
//   在本地的城里：上民办 / 就近上公办 / 辞职在家管孩子。
// 孩子在不在身边记在每个孩子身上（Kid.away）：日常、事件里写「送孩子上学」「家长会」「陪着写作业」之前先看 withMe；
// 不在身边的写打电话、过年回去、寄东西、爷爷奶奶说孩子怎么样（这里的 KIDS_EVENTS、daily.ts 的 kidFar）。
// 后果：孩子小时候和你的亲疏（actions.ts 的 closeYear：不在身边的目标值低）、长大以后一直记着（Kid.tie）、中考高考有一点倾斜（Kid.edge，family.ts 的 kidsMonth）、
// 孩子的婚礼、你老了以后孩子常不常来。自动的人生按处境定（不抽签）：收入、在哪工作、老家有没有老人能带、你自己小时候是不是留守。
// 抉择由 decisions.ts 并进 DEC、每个月开始时由 kidsDecisions 判定；回响由 events.ts 并进 EVENTS。
import type { Kid, Loc, Parent, Partner } from '../types';
import { S } from '../state';
import { chance, clamp, pick, ri, wpick } from '../rng';
import { eff } from '../stats';
import { wan } from '../format';
import { evTimes, log, major, noteMoney, seedSay, vary } from '../journal';
import { nowM } from '../calendar';
import { calMonth } from '../monthly';
import { kidsAlive } from '../family';
import { awayFromHome, homeCity, homeCounty, MUNI, moveTo, placeInc, placeName } from '../place';
import { DORM_JOBS, JOBS, didJob, hire, homeJob, isWorking, quitJob } from '../career';
import { becameJob, partnerJob } from '../romance';
import { anyParent, gpRaised, parentRetired, parentsWord } from '../parents';
import { hhIncome } from '../housing';
import { liquidBalance } from '../accounts';
import { pz } from '../personality';
import { whereKid } from '../abode';

declare module '../types' {
  interface Kid {
    away?: 'home' | 'pt'; // 不在你身边：home 在老家（跟着爷爷奶奶、外公外婆，大了住校），pt 另一半带着在老家。离婚后跟着对方的是 ex，不算这个
    awayM?: number;       // 这一回不在身边是从哪个月开始的（nowM）
    awayY?: number;       // 一共有几年不在身边（回到身边、长大的时候累计）
    mig?: number;         // 跟着你在外地上学、户口在老家：中考那年得回去考（kidsTick）
    fee?: { y: number; until: number }; // 每年 9 月交的学费（民办、借读）：一年多少，交到出生后第几个月（你的 nowM）
    edge?: number;        // 学业的倾斜：加在高考考上本科的权重上（family.ts 的 kidsMonth），大约 −0.1 到 +0.15
    kz?: string;          // 上初中那一问的去向（kidschool 的 k，回响用）
    cared?: number;       // 你辞了工作陪过 Ta（回老家、陪读）：长大以后记着
    told?: number;        // 婚礼那天的回响写过了
    zk?: number;          // 中考考上了重点（1）还是没有（0）：弟弟妹妹中考时接着写
  }
  interface Partner { care?: number } // 回老家陪着孩子：到出生后第几个月为止（这期间不会「调到你这边来」，romance.ts 的 marriedStep）
  interface Life { kids2?: Kids2 }
}
interface Kids2 {
  /** 带在身边？：选了什么、几岁、问的是哪个孩子、老家谁带（孩子的叫法）、回去的是谁、在哪座城市问的、你自己小时候留守过 */
  stay?: { k: 'bring' | 'home' | 'back'; at: number; kid: string; gp: string; who?: 'me' | 'pt'; city: string };
  /** 上初中：选了什么、几岁、哪个孩子、是哪一种处境（rural 农村 / mig 在外地带在身边 / lb 孩子在老家 / city 本地的城里）、陪读的是谁、在哪儿上学 */
  sch?: { k: string; at: number; kid: string; v: string; who?: 'me' | 'pt'; town: string };
  /** 有一个人辞了工作陪着孩子：谁、陪哪个孩子、到哪个月、原来在哪儿做什么（陪完回去）、为了哪一问 */
  care?: { who: 'me' | 'pt'; kid: string; until: number; from?: Loc; job?: string; why: 'stay' | 'sch' };
}

// ===== 小工具 =====
const K2 = () => (S.kids2 ||= {});
const ta = (k: { sex: string }) => k.sex === 'M' ? '他' : '她';
const ma = () => S.sex === 'M' ? '爸' : '妈';
const pt = (): Partner | null => S.fam.married && S.fam.partner?.alive ? S.fam.partner : null;
const once = (id: string) => S.done['dec_' + id] == null;
const r1000 = (x: number) => Math.round(x / 1e3) * 1e3;
const inR = (x: number, lo: number, hi: number) => x >= lo && x <= hi;
/** 孩子出生了几个月（按你的 nowM） */
const moOf = (k: Kid) => nowM() - k.bornM;
/** 这个孩子跟着你过：在世，没跟着离了婚的对方，也不在老家 */
export const withMe = (k: Kid) => k.alive && !k.ex && !k.away;
/** 不在你身边、在老家的孩子（跟着老人或者另一半） */
export const kidsFar = () => kidsAlive().filter(k => !k.ex && !!k.away);
const minors = () => kidsAlive().filter(k => !k.ex && k.age < 15);
/** 在工作的城市有自己的房子：有房就有学位（简化：不管是不是北京、上海） */
const ownHere = () => !!S.house && S.house.city === S.loc.city;
/** 老家县城有房 */
const houseCounty = () => !!S.house && S.house.city === homeCounty();
// 公历 cm 月起，到 9 月开学还有几个月
const toSept = (cm = calMonth()) => (9 - cm + 12) % 12;
// 上小学：9 月时出生满 73–84 个月（family.ts 的 KID_SCHOOL_MO）；上初中晚六年；中考在上初中以后第 33 个月（6 月），高考在上小学以后第 141 个月
const SCH1: [number, number] = [73, 84], SCH2: [number, number] = [145, 156], ZK: [number, number] = [178, 189], GK: [number, number] = [214, 225];

// ===== 老家的老人 =====
// 带孙辈的是你的爸妈（配偶的爸妈没有单独的状态，不算）：在世、没病倒、七十六岁以内、不在外面打工
const ableAt = (p: Parent, male: boolean, maxAge: number) => p.alive && !p.ill && p.age <= maxAge && !(p.jk === 'migrant' && !parentRetired(p, male));
const gpAble = (maxAge = 76) => ableAt(S.fam.mom, false, maxAge) || ableAt(S.fam.dad, true, maxAge);
/** 孩子怎么叫他们：爷爷奶奶（你是爸爸）、外公外婆（你是妈妈）；只剩一位的叫一位 */
export function gpWord() {
  const m = S.fam.mom.alive, d = S.fam.dad.alive, M = S.sex === 'M';
  if (m && d) return M ? '爷爷奶奶' : '外公外婆';
  if (m) return M ? '奶奶' : '外婆';
  if (d) return M ? '爷爷' : '外公';
  return null;
}
const gpTa = (w: string) => w.length > 2 ? '他们' : /[爷公]/.test(w) ? '他' : '她';
/** 老人带不了的原因（选项下面写的） */
function gpWhy() {
  const f = S.fam, ps = [f.mom, f.dad].filter(p => p.alive);
  if (!ps.length) return `${S.sex === 'M' ? '爷爷奶奶' : '外公外婆'}都不在了`;
  if (ps.some(p => p.ill)) return `${parentsWord()}身体不好，自己还要人照顾`;
  if (ps.some(p => p.jk === 'migrant' && !parentRetired(p, p === f.dad))) return `${parentsWord()}自己还在外面打工`;
  return `${parentsWord()}都七十多了，带不动`;
}

// ===== 你自己小时候 =====
// 留守、随迁、小学毕业被送回老家（kid.ts 的 kidGoCity、kidMigBack）：当了父母，轮到你替孩子选
export function myPast(): string {
  const F = S.flags, at = S.home.kind === 'rural' ? '村口' : '车站';
  if (F.lb === 'both') return `你自己就是${F.carer || '奶奶'}带大的。你还记得每年正月十五一过，爸妈拎着蛇皮袋走出${at}的背影。`;
  if (F.lb === 'one') return `你小时候，${F.lbWho === 'dad' ? '爸爸' : '妈妈'}也在外面打工，一年只回来一次。`;
  if (F.mig && F.migBack) return '你自己小学毕业那年，也是被送回老家读的初中。';
  if (F.mig) return '你自己就是跟着爸妈在出租屋里长大的，知道没有户口是什么滋味。';
  return '';
}
const lbMe = () => S.flags.lb === 'both';
// 孩子一岁那年，你没答应把孩子放在老家（kid.ts 的回响 echoGoCity）
const vowed = () => S.done.echoGoCity != null && S.flags.kid?.kidGoCity === 'stay';

// ===== 去哪儿 =====
// 回老家住在哪：老家县城有房子的住县城，老家是农村的回村里，老家是城市的回那座城市
const homeLoc = (): Loc => houseCounty() ? { p: S.home.p, city: homeCounty(), kind: 'city' } : { ...S.home };
// 陪读、上私立初中的地方：老家县城有房子的就在县城；老家是农村的去县城（直辖市的郊区去区里），老家是城市的就是那座城市
const townLoc = (): Loc => houseCounty() ? { p: S.home.p, city: homeCounty(), kind: 'city' } : S.home.kind !== 'rural' ? { ...S.home } : MUNI.has(S.home.p) ? homeCity() : { p: S.home.p, city: homeCounty(), kind: 'city' };
const townW = (L: Loc) => L.city === homeCounty() ? '县城' : L.city;
const topW = (L: Loc) => L.city === homeCounty() ? '县一中' : L.kind === 'big' ? '区里的重点高中' : '市里的重点高中';
// 回去陪孩子的：妈妈（你是妈妈，或者没有另一半）；你是爸爸、妻子挣得不比你多一大截的，是妻子
function carerWho(): 'me' | 'pt' {
  const p = pt(); if (!p) return 'me';
  if (S.sex === 'F') return 'me';
  return p.jk && !p.retired && p.inc > Math.max(1, S.income) * 1.5 ? 'me' : 'pt';
}
// 搬走以后：配偶有工作的，不弹「一起走？」，两地分居（去陪孩子是说好的）
function splitUp(until?: number) {
  S.queue = S.queue.filter(e => !(e.type === 'dec' && e.id === 'wedMove'));
  const p = pt();
  // 本来就两地分居的，从那时候算起（romance.ts 的 marriedStep：分居两年以后才可能调到一起）
  if (p && p.city !== S.loc.city) { p.apart ??= nowM(); if (until != null) p.care = until; }
}
// 自动的人生：按处境打分，取最高的那一项（不抽签）；性格只是很小的一项
function pickBy(sc: Record<string, number>) { let best = '', v = -Infinity; for (const k in sc) if (sc[k] > v) { v = sc[k]; best = k; } return best; }
const ratioW = (L: Loc) => { const r = placeInc(L) / placeInc(); return r >= 0.95 ? '和这里差不多' : `大约只有这里的${Math.max(1, Math.round(r * 10))}成`; };
/** 老家怎么说：农村的就说「老家」（「湖南娄底的农村的工资」读着别扭） */
const homeName = (L: Loc = S.home) => L.kind === 'rural' ? '老家' : L.city === homeCounty() ? '老家县城' : placeName(L);
/** 老人多大了：「外公71岁了」「外公外婆都六十多了」 */
function gpAges() {
  const ps = [S.fam.mom, S.fam.dad].filter(p => p.alive), g = gpWord();
  if (!ps.length || !g) return '';
  if (ps.length === 1) return `${g}${ps[0].age}岁了`;
  const lo = Math.min(...ps.map(p => p.age)), hi = Math.max(...ps.map(p => p.age)), d = Math.floor(lo / 10);
  return Math.floor(hi / 10) === d ? `${g}都${'五六七八'[d - 5] || ''}十多了` : `${g}一个${lo}、一个${hi}了`;
}
const jobW = () => DORM_JOBS.has(S.job) || S.job === 'build' ? '打工' : S.job === 'rider' ? '送外卖' : S.job === 'driver' ? '跑车' : isWorking() ? '上班' : '过日子';
const blue = () => isWorking() && !!JOBS[S.job].blue;
/** 老大（还跟着你、没离婚判给对方的里年纪最大的） */
const eldest = () => kidsAlive().filter(k => !k.ex).sort((a, b) => a.bornM - b.bornM)[0];

// ===== 每个月开始时（decisions.ts 的 monthDecisions 调用） =====
/** 先把孩子在哪儿的变化结一下（老人带不动了、陪读到期了、长大了、交学费……），再返回这个月该问的抉择 */
export function kidsDecisions(): string[] {
  if (!S.fam.kids.length) return [];
  kidsTick();
  const d: string[] = [];
  if (stayAsk()) d.push('kidstay');
  else if (schAsk()) d.push('kidschool');
  return d;
}
// 带在身边？：人在外地、这里没有房子，老大今年九月上小学（5–7 月问）
function stayAsk() {
  if (!once('kidstay') || !S.indep || !awayFromHome() || ownHere() || S.flags.parWithMe || S.flags.disabled) return false;
  if (!isWorking() && !pt()?.jk) return false;
  const cm = calMonth(); if (cm < 5 || cm > 7) return false;
  const k = eldest(); return !!k && !k.away && inR(moOf(k) + toSept(cm), ...SCH1);
}
// 上初中：老大今年九月上初中（3–6 月问）；有人正陪着孩子在老家的，择校的事是 Ta 拿主意，不问
function schAsk() {
  if (!once('kidschool') || !S.indep || S.age > 62 || K2().care || S.flags.disabled) return false;
  const cm = calMonth(); if (cm < 3 || cm > 6) return false;
  const k = eldest(); if (!k || k.away === 'pt' || !inR(moOf(k) + toSept(cm), ...SCH2)) return false;
  // 本地城里的：民办一年的学费是当地人一年收入的三成多，家里不宽裕的根本不会去想，不是岔路口（孩子就近上公办）
  return schV(k) !== 'city' || hhIncome() >= placeInc() * 2 || liquidBalance() >= K2Fee('city') * 4;
}
/** 上初中那一问是哪一种处境：lb 孩子在老家 / mig 在外地、孩子带在身边 / rural 农村 / city 本地的城里（在外地买了房的也算） */
const schV = (k: Kid) => k.away === 'home' ? 'lb' : awayFromHome() && !ownHere() ? 'mig' : S.loc.kind === 'rural' ? 'rural' : 'city';

// ===== 孩子在哪儿：每个月结一下 =====
/** 一段不在身边的日子结束：记下几年，长大以后的亲疏（tie）跟着变 */
function homeAgain(k: Kid) {
  if (!k.away) return;
  const y = Math.max(0, (nowM() - (k.awayM ?? nowM())) / 12), big = (k.awayM ?? 0) - k.bornM >= 14 * 12;
  k.awayY = (k.awayY || 0) + y;
  // 在老家跟着老人长大的，长大以后和你隔着一层；跟着另一半的，和你远一些；上了高中才去住校的，不太算
  k.tie = (k.tie || 0) - (k.away === 'home' ? Math.min(9, y * (big ? 0.5 : 1.2)) : Math.min(4, y * 0.5));
  k.away = undefined; k.awayM = undefined;
}
function sendAway(k: Kid, w: 'home' | 'pt') { k.away = w; k.awayM = nowM(); k.mig = undefined; }
function kidsTick() {
  const now = nowM(), cm = calMonth(), K = K2(), p = pt();
  const C = K.care;
  // 陪着孩子的另一半不在了（走了、离了），或者一家人又住到了一起（你回了老家）：那一段就结束了
  if (C && C.who === 'pt' && (!p || C.why === 'stay' && p.city === S.loc.city)) { K.care = undefined; if (p) p.care = undefined; }
  // 陪孩子的那一段到期了
  else if (C && now >= C.until) endCare(C);
  for (const k of S.fam.kids) {
    if (!k.alive) { k.away = undefined; continue; }
    if (k.ex) { homeAgain(k); continue; }
    // 婚礼那天：小时候不在身边的、你辞了工作陪过的
    if (k.married && !k.told && ((k.awayY || 0) >= 4 || k.cared)) { k.told = 1; wedLine(k); }
    const mo = now - k.bornM;
    // 长大了：高考考完（或者十九岁）就不算「不在身边」了，去哪儿是孩子自己的事
    if (mo >= GK[1] + 1 || k.age >= 19) { homeAgain(k); k.mig = undefined; continue; }
    if (k.away === 'pt') {
      // 另一半走了、离了：孩子回到你身边（判给对方的在 custody 里记 ex）
      if (!p) { homeAgain(k); log(`${k.name}从老家回到了你身边。`, 'ev'); continue; }
      if (p.city === S.loc.city) homeAgain(k); // 你搬过去了，或者 Ta 带着孩子过来了
    } else if (k.away === 'home') {
      if (!awayFromHome()) {
        homeAgain(k);
        log(k.age < 13 ? `回到老家以后，${k.name}总算又跟你住在一起了。头几天，${ta(k)}吃饭的时候老是偷偷看你。` : `回到老家以后，${k.name}周末从学校回来，回的是你们自己的家了。${ta(k)}进门喊了一声「${ma()}」，有点不习惯。`, 'ev');
        continue;
      }
      if (S.flags.parWithMe) { homeAgain(k); log(`${parentsWord() || '老人'}搬来和你一起住，${k.name}也跟着来了。`, 'ev'); continue; }
      // 老人带不动了（走了、病倒了、八十多了）：还小的孩子接到身边；上了高中的住校
      if (!gpAble(82) && mo < ZK[0]) {
        homeAgain(k); k.mig = 1;
        const gone = !anyParent();
        major(`${gone ? `${k.name}是${gpRaised(S.age - k.age)}带大的。老人走了，` : `${parentsWord()}身体不行了，带不动${k.name}了。`}你把${ta(k)}接到了${S.loc.city}。一路上，${ta(k)}抱着书包坐在靠窗的位子，一直看着外面，不说话。`, 'ev');
        eff({ h: -2 });
        if (!k.fee) k.fee = { y: r1000(placeInc() * (blue() ? 0.12 : 0.2)), until: now + Math.max(0, ZK[1] - mo) + 1 };
      }
    }
    // 跟着你在外地上学、户口在老家的：中考得回老家考，考完在老家读高中、住校
    if (k.mig && cm === 6 && inR(mo, ...ZK)) zkBack(k);
    else if (k.kz && cm === 6 && inR(mo, ...ZK)) zkLine(k);
    if (cm === 9) {
      if (inR(mo, ...SCH1)) schoolStart(k);
      if (inR(mo, ...SCH2)) juniorStart(k);
      if (k.fee && now < k.fee.until && withinFee(k)) { eff({ money: -k.fee.y }); noteMoney(`${k.name}的学费`, -k.fee.y); }
    }
  }
}
// 学费只在孩子还在那儿上学时交：送回老家、离婚判给对方的不交
const withinFee = (k: Kid) => !k.away || k.kz === 'pay';
/** 弟弟妹妹上小学：跟着老大当年的安排走（一家人不会一个带在身边、一个送回去，除非情况变了） */
function schoolStart(k: Kid) {
  const K = K2(), st = K.stay, big = S.fam.kids.find(x => x !== k && x.alive && !x.ex && x.bornM < k.bornM);
  if (!k.away && st && st.kid !== k.name && awayFromHome() && !ownHere()) {
    if (st.k === 'home' && big?.away === 'home' && gpAble()) sendAway(k, 'home');
    else if (st.k === 'back' && big?.away === 'pt' && pt()?.care) sendAway(k, 'pt');
    else { k.mig = 1; k.fee ||= { y: r1000(placeInc() * (blue() ? 0.12 : 0.2)), until: nowM() + 106 }; }
  }
  if (!k.away) return; // 在身边的上小学，family.ts 照常写
  const g = gpWord() || '老人', p = pt();
  if (k.away === 'home') log(big?.away === 'home' && big.age < 12 ? `${k.name}也在老家上了小学，和${big.name}在一个学校。${g}每天早上送两个孩子出门，再回来喂鸡。`
    : `${k.name}在老家上了小学。开学那天是${g}送去的。${g}在电话里说，${ta(k)}没哭，就是回来以后一个人坐在门槛上，坐了一下午。`, 'ev');
  else log(`${k.name}在老家上了小学，是${p ? p.name : '家里人'}送去的。手机上来了一张照片：${ta(k)}背着新书包站在校门口，嘴撅着。`, 'ev');
}
/** 弟弟妹妹上初中：老大上了私立的，也上；老大被送回老家读的，也送回去 */
function juniorStart(k: Kid) {
  const sc = K2().sch; if (!sc || sc.kid === k.name || k.kz) return;
  if (sc.k === 'pay' && liquidBalance() > 0) { k.kz = 'pay'; k.edge = (k.edge || 0) + 0.06; k.fee = { y: K2Fee(sc.v), until: nowM() + 34 }; log(`${k.name}也进了${sc.town === S.loc.city ? '' : sc.town + '的'}那所私立初中。家里两份学费，你把账算了又算。`, 'ev'); }
  else if (sc.k === 'send' && !k.away && gpAble()) { k.kz = 'send'; sendAway(k, 'home'); k.fee = undefined; log(`${k.name}小学毕业，也回了老家读初中，跟着${gpWord()}过。`, 'ev'); }
}
const K2Fee = (v: string) => v === 'rural' ? r1000(placeInc(townLoc()) * 0.25) : r1000(placeInc() * (v === 'city' ? 0.35 : 0.3));

/** 陪孩子的那一段到期了：回老家陪着的另一半回来；你自己陪读的，回原来的地方接着干 */
function endCare(C: NonNullable<Kids2['care']>) {
  const K = K2(); K.care = undefined;
  const k = kidsAlive().find(x => x.name === C.kid), p = pt();
  if (p) p.care = undefined;
  if (C.who === 'pt') {
    if (!p) return;
    const back = p.city !== S.loc.city;
    if (back) { p.city = S.loc.city; p.apart = undefined; }
    if (p.jk === 'home' || back) partnerJob(p);
    // 孩子们：上了高中的留在老家住校；还小的跟着回来，在这边上学
    for (const x of S.fam.kids) if (x.away === 'pt') {
      homeAgain(x);
      if (!back || !x.alive || x.age >= 18) continue;
      if (C.why === 'sch' || x.age >= 15) sendAway(x, 'home');
      else { x.mig = 1; x.fee ||= { y: r1000(placeInc() * 0.2), until: nowM() + Math.max(1, ZK[1] - (nowM() - x.bornM)) }; }
    }
    if (!k) return;
    if (C.why === 'stay') log(back ? `${k.name}高考考完了。在老家陪了${ta(k)}这么多年，${p.name}收拾了两个箱子，回到了${S.loc.city}。你们又住在一个屋檐下了，头几个月，两个人都有点不习惯。` : `${k.name}高考考完了，${p.name}又出去上班了。`, 'ev');
    else log(back ? `${k.name}上了高中，住校了。陪读的三年到头了，${p.name}回到了${S.loc.city}，${p.jk ? '重新找了份工作' : '在家歇着'}。` : `${k.name}上了高中。在家管了${ta(k)}三年，${p.name}又出去上班了。`, 'ev');
    return;
  }
  // 你自己：陪完了，回原来的城市（moveTo 会写和另一半团聚那一句），或者就在这儿重新找工作
  if (k) { k.cared = 1; k.tie = (k.tie || 0) + 8; }
  const job = C.job && JOBS[C.job]?.m ? C.job : 'clerk';
  if (C.from && C.from.city !== S.loc.city) {
    // 先写这一句，再搬（moveTo 会接着写和另一半团聚的那一句）
    const F = C.from, did = job === 'farmer' ? '接着种地' : job === 'migrant' ? '进了一家厂打工' : `做了${JOBS[job].n}`;
    log(`${k ? `${k.name}上了高中，住校了。` : ''}陪读的三年到头了，你回了${F.kind === 'rural' ? '村里' : F.city}，${did}。`, 'ev');
    hire(job, F); splitUp(); // 另一半本来就不在那边的，接着两地分居（不再问「一起走？」）
    if (k && k.age < 18 && awayFromHome()) sendAway(k, 'home'); // 孩子留在老家读高中，住校
  } else if (S.job === 'home') {
    S.job = 'seeking'; S.flags.hunt = { at: nowM() + ri(2, 6), job, home: 1 };
    log(`${k ? `${k.name}中考考完了。` : ''}在家管了这三年，你开始重新找工作。简历上空着的那三年，面试的人都要问一句。`, 'ev');
  }
}

/** 跟着你在外地读书的孩子，中考回老家考（户口在那边），考完留在老家读高中 */
function zkBack(k: Kid) {
  k.mig = undefined;
  const good = zkRoll(k, -0.06), L = townLoc(), g = gpWord();
  const paid = k.kz === 'stay' || k.kz === 'bring' ? '三年民办的学费交了，' : '';
  sendAway(k, 'home');
  const was = S.fam.kids.find(o => o !== k && o.zk != null);
  k.zk = good ? 1 : 0;
  if (was) { log(`轮到${k.name}回老家中考了。${good ? `${ta(k)}考上了${topW(L)}` : `${ta(k)}考得一般`}，九月也留在老家读高中，住校。`, 'ev'); return; }
  const here = (k.awayY || 0) >= 2 ? `在${S.loc.city}读了三年初中` : `在${S.loc.city}读了这么多年书`; // 小学在老家读的，只跟着你读了初中
  major(`${k.name}回${homeName()}参加中考。${here}，${paid}最后还是得回去考：课本不一样，考场在${townW(L)}，人生地不熟。${good ? `${ta(k)}考上了${topW(L)}。` : `${ta(k)}考得一般，上了一所普通高中。`}九月开学，${ta(k)}留在老家读高中，住校${g ? `，周末去${g}那儿` : ''}。`, 'ev');
}
/** 上初中那一问的回响：中考考得怎么样 */
function zkLine(k: Kid) {
  // 在老家住校读的（送回去的、本来就在老家的），写老人在电话里怎么说
  // 上的私立初中在哪：农村送去县城读的在县城；城里摇号进的民办就在这座城市（原来一律按县城，一家人在成都，考上的却是「县一中」）
  const z = k.away === 'home' && (k.kz === 'near' || k.kz === 'send') ? 'send' : k.kz, L = z === 'pay' && K2().sch?.v !== 'rural' ? S.loc : z === 'pay' || z === 'go' || z === 'send' || z === 'near' && S.loc.kind === 'rural' ? townLoc() : S.loc, top = topW(L);
  const good = zkRoll(k, 0), C = K2().sch, who = C?.who === 'pt' && pt() ? pt().name : '你', g = gpWord() || '老人';
  const t = ta(k);
  const lines: Record<string, [string, string]> = {
    pay: [`${k.name}中考考上了${top}。那三年私立的学费，你心里算过不止一遍，这回总算觉得值了。`, `${k.name}中考考得一般，上了一所普通高中。三年私立的学费，谁也没再提。`],
    go: [`${k.name}中考考上了${top}。陪读的三年，${who}瘦了一圈。放榜那天，${who}在学校门口的红榜前站了很久。`, `${k.name}中考差了几分，没上${top}。${who}陪了三年，什么也没说，只是那天晚上饭做得特别多。`],
    near: [`${k.name}就在${S.loc.kind === 'rural' ? '镇上' : '家门口'}读的初中，中考照样考上了${top}。`, `${k.name}中考考得一般，上了${S.loc.kind === 'rural' ? '镇上的高中' : '一所普通高中'}。`],
    send: [`${k.name}在老家中考，考上了${top}。${g}在电话里说，村里有人放了一挂鞭炮。`, `${k.name}在老家中考，考得不好。${g}在电话里叹气：「没人管着，心野了。」`],
    quit: [`${k.name}中考考上了${top}。在家管了${t}三年，${who}说这辈子没这么累过。`, `${k.name}中考考得一般。${who}在家管了${t}三年，最后那几个月，两个人几乎不说话。`],
  };
  const x = lines[z]; if (!x) return;
  // 老二中考：接着老大写，不是同一句话换个名字
  const was = S.fam.kids.find(o => o !== k && o.zk != null);
  k.zk = good ? 1 : 0;
  if (was) { log(`${k.name}中考${good ? `也考上了${top}` : '考得一般'}${was.zk === k.zk ? `，和${was.name}当年一样` : good ? `，${was.name}当年没考上的` : ''}。`, good ? 'good' : 'ev'); return; }
  log(good ? x[0] : x[1], good ? 'good' : 'ev');
}
/** 中考考没考上重点：家境、学业的倾斜，加上一点运气；考上了的，高考也好一点 */
function zkRoll(k: Kid, d: number) {
  const good = chance(clamp(0.28 + S.q * 0.04 + (S.edu >= 6 ? 0.08 : 0) + (k.edge || 0) * 2 + d, 0.08, 0.85));
  k.edge = (k.edge || 0) + (good ? 0.04 : -0.02);
  return good;
}
/** 婚礼那天 */
function wedLine(k: Kid) {
  const t = ta(k), g = gpWord(), y = Math.round(k.awayY || 0);
  // 老二的婚礼：接着老大写，不是同一句话换个名字
  const was = S.fam.kids.find(o => o !== k && o.told && o.married);
  if (k.cared && !was?.cared) { k.tie = (k.tie || 0) + 2; log(`${k.name}的婚礼上，${t}拿着话筒说：「最想谢谢我${ma()}。那几年，${ma()}辞了工作陪着我，天天五点半起来做早饭。」你在台下低着头，抹了一把眼睛。`, 'good'); return; }
  if (was) { log(`${k.name}也结婚了。${g ? `敬茶的时候，${t}和${was.name}当年一样，先端给了${g}。` : `婚礼上，${t}说起在老家长大的那些年，和${was.name}说的差不多。`}`, 'ev'); return; }
  if (g) log(`${k.name}的婚礼上，新人改口敬茶，${t}先端给了${g}。${g}的手抖得接不住。你坐在一边，想起那年夏天把${t}送回老家的那个早上。`, 'ev');
  else log(`${k.name}的婚礼上，${t}讲了几句话，说最想谢谢的人是${S.sex === 'M' ? '爷爷奶奶' : '外公外婆'}，可惜没能等到这一天。${y >= 8 ? `${t}在老家长了${y}年。` : ''}你坐在主桌，跟着大家一起鼓掌。`, 'ev');
}

// ===== 抉择 =====
export const KIDS_DEC = {
  kidstay: {
    fork: true,
    build: () => {
      const k = eldest(); if (!k) return null;
      const city = S.loc.city, p = pt(), g = gpWord(), able = gpAble(), who = carerWho(), H = homeLoc();
      const fee = r1000(placeInc() * (blue() ? 0.12 : 0.2)); // 打工子弟学校、民办小学一年的学费（估计）
      const inc = hhIncome(), afford = inc >= placeInc() * 2 || liquidBalance() >= fee * 4;
      const two = minors().length >= 2;
      const past = myPast(), vow = vowed() ? `${k.name}一岁那年，你说过不把${ta(k)}放在老家。` : '';
      const gpSay = able ? `${parentsWord()}打电话来说：「送回来吧，我们带。」` : `老家那边，${gpWhy()}。`;
      const ch: any[] = [
        { k: 'bring', label: `带在身边，在${city}上学`, sub: `一年学费约${wan(fee)} · 租的房子挤 · 中考还得回老家考` },
        { k: 'home', label: `送回老家，让${g || '老人'}带`, sub: able ? `一年见一两次 · 和你疏远 · ${gpAges()}` : '老家没有人能带', off: !able },
        who === 'me'
          ? { k: 'back', label: `辞了这边的工作，回老家陪着${two ? '孩子' : k.name}`, sub: `${homeName(H)}的工资${ratioW(H)}${p && p.jk && !p.retired ? ` · 和${p.name}两地分居` : ''}` }
          : { k: 'back', label: `让${p.name}带${two ? '孩子' : k.name}回老家`, sub: `${p.name}在老家找份活，挣得少一截 · 两地分居，到孩子高考` },
      ];
      // 自动的人生：干体力活、钱紧、老人带得了的多半送回去；坐办公室、钱宽裕的带在身边；自己是留守长大的，咬着牙也带在身边
      const sc: Record<string, number> = {
        bring: 1 + (blue() ? 0 : 1) + (afford ? 0.5 : -1.5) + (lbMe() ? 1.5 : 0) + (vowed() ? 2 : 0) + (S.flags.mig ? 0.4 : 0) + 0.3 * pz('r') + 0.2 * pz('e'),
        home: able ? 1.5 + (blue() ? 1 : 0) + (afford ? 0 : 1) + (S.home.kind === 'rural' ? 0.5 : 0) - (lbMe() ? 1.5 : 0) + 0.3 * pz('a') - 0.3 * pz('r') : -99,
        back: 0.4 + (!able && !afford ? 2 : 0) + (houseCounty() ? 0.6 + (blue() ? 0.6 : 0) : 0) + 0.2 * pz('a'),
      };
      const def = pickBy(sc);
      for (const c of ch) c.w = c.k === def ? 1 : 0;
      return {
        title: '带在身边？',
        body: `${k.name}九月就该上小学了。${isWorking() ? `你在${city}${jobW()}` : `你们一家在${city}`}，${houseCounty() ? '房子买在老家县城' : '一直租房住'}，户口在${placeName(S.home)}。没有${city}的户口，公办学校排不上，民办的一年学费约${wan(fee)}。${gpSay}${past}${vow}`,
        fact: '2024年义务教育阶段有随迁子女1309万人、农村留守儿童858万人（教育统计）',
        choices: ch, ctx: { fee, kid: k.name, who, g: g || '老人' },
      };
    },
    apply: (k: string, c: any) => {
      const kid = kidsAlive().find(x => x.name === c.kid); if (!kid) return null;
      const t = ta(kid), p = pt(), city = S.loc.city, now = nowM(), entry = now + toSept(), kids = minors().filter(x => !x.away);
      const two = kids.length >= 2, us = two ? '两个孩子' : kid.name;
      K2().stay = { k: k as any, at: S.age, kid: kid.name, gp: c.g, city, ...(k === 'back' ? { who: c.who } : {}) };
      if (k === 'bring') {
        for (const x of kids) x.mig = 1;
        kid.fee = { y: c.fee, until: entry + 106 }; kid.edge = (kid.edge || 0) + 0.02;
        eff({ h: 2 });
        return `${kid.name}留在了${city}。居住证、社保证明、租房合同、老家开的证明，你跑了四趟，一摞材料交上去，进了一所民办小学。${lbMe() ? '你小时候没能跟着爸妈，你的孩子可以。' : `开学那天，${t}的新书包上别着学校发的胸牌。`}`;
      }
      if (k === 'home') {
        for (const x of kids) { sendAway(x, 'home'); x.close = clamp((x.close ?? 70) - 6, 0, 100); x.edge = (x.edge || 0) - 0.05; }
        eff({ h: -5 });
        const at = S.home.kind === 'rural' ? '村口' : '楼下';
        return `七月底，你把${us}送回了${placeName(S.home)}。走的那天早上，${two ? '小的' : t}还没睡醒，${c.g}抱着${two ? '' : t}站在${at}。车开出去很远，你都没敢回头。`
          + (lbMe() ? `你小时候，${S.flags.carer || '奶奶'}也是这样抱着你，站在${at}送爸妈。` : '');
      }
      // 回老家陪着
      const H = homeLoc();
      if (c.who === 'me' || !p) {
        const was = S.loc.city, job = homeJob(H);
        hire(job, H); splitUp();
        for (const x of kids) { x.cared = 1; x.tie = (x.tie || 0) + 4; }
        kid.edge = (kid.edge || 0) + 0.02; eff({ h: 2, so: -2 });
        const q = pt();
        return `辞了${was}的工作，带着${us}回了${placeName(H)}，${job === 'farmer' ? '帮家里种地' : didJob()}。${q && q.city !== S.loc.city ? `${q.name}留在${was}，每个月把工资打回来，过年才回来住几天。` : ''}开学那天，是你送${t}去的学校。`;
      }
      // 另一半回去：在老家找份活，到孩子高考
      const until = entry + 142; // 上小学以后第 141 个月高考，到高考完的那个月
      p.city = S.home.city; partnerJob(p); p.apart = now; p.care = until; // 老家县城不是一个能查到的城市名：按老家那座城市算工资
      for (const x of kids) sendAway(x, 'pt');
      K2().care = { who: 'pt', kid: kid.name, until, why: 'stay' };
      kid.edge = (kid.edge || 0) + 0.02; eff({ h: -2 });
      return `${p.name}辞了${city}的工作，带着${us}回了${placeName(H)}，${p.jk === 'migrant' ? '在县城的厂里找了份活' : becameJob(p)}。你一个人留在${city}，下了班回到屋里，屋里安安静静的。周五晚上视频，${t}举着作业本给你看。`;
    },
  },

  kidschool: {
    fork: true,
    build: () => {
      const k = eldest(); if (!k) return null;
      const v = schV(k);
      const p = pt(), who = carerWho(), whoN = who === 'me' ? '你' : p.name, T = townLoc(), tw = townW(T), t = ta(k);
      const fee = K2Fee(v), g = gpWord(), able = gpAble();
      // 拿得出：三年的学费放得下，一家的收入也撑得住（在外地的、本地城里的，要比当地一般人家宽裕）
      const afford = liquidBalance() >= fee * (v === 'city' ? 4 : 3) && hhIncome() >= (v === 'rural' ? fee * 3 : placeInc() * (v === 'city' ? 3 : 1.8));
      // 陪读的那一位在不在挣钱：本来就在家的，辞职不是代价
      const mom = who === 'me' ? (isWorking() ? S.job : null) : (p.jk && p.jk !== 'home' && !p.retired ? p.jk : null);
      const momLow = !mom || mom === 'farmer' || DORM_JOBS.has(mom);
      const quitW = mom === 'farmer' ? '地里的活顾不上了' : mom ? `${who === 'me' ? '你' : p.name}辞了工作，不再挣钱` : `${whoN}本来就在家`;
      const goLabel = (where: string) => who === 'me' ? `你${where}陪读` : `让${p.name}${where}陪读`;
      let body = '', ch: any[] = [], sc: Record<string, number> = {}, fact: string | undefined;
      const past = myPast();
      if (v === 'rural') {
        body = `${k.name}小学快毕业了。镇上的初中这几年走了好几个老师，${tw}的私立初中一年学费加住宿约${wan(fee)}。村里好几家的${S.sex === 'M' ? '媳妇' : '女人'}都去了${tw}，在学校边上租房子陪读。`;
        ch = [
          { k: 'pay', label: `送去${tw}读私立初中`, sub: `一年约${wan(fee)} · 住校，一周回来一次` },
          { k: 'go', label: goLabel(`去${tw}`), sub: `在学校边上租间屋 · ${quitW}${p && p.city === S.loc.city ? ` · ${who === 'me' ? p.name : '你'}一个人在家` : ''}` },
          { k: 'near', label: '就在镇上读', sub: '天天回家 · 镇中学的升学率一般' },
        ];
        sc = { pay: (afford ? 1.4 : -1) + 0.2 * pz('c'), go: (momLow ? 1 : -0.5) + (houseCounty() ? 1 : 0) + (afford ? 0.2 : -0.5) + 0.2 * pz('a'), near: 1 + (afford ? -0.5 : 0.5) };
      } else if (v === 'mig') {
        body = `${k.name}小学快毕业了。户口不在${S.loc.city}，中考还得回${placeName(S.home)}考，老家的课本和这边不一样。留在这边读民办初中，一年学费约${wan(fee)}；送回老家读，${able ? `${g}说能照看` : '老家已经没有老人能照看了，只能住校'}。${past}`;
        ch = [
          { k: 'send', label: '送回老家读初中', sub: `住校${able ? `，周末去${g}那儿` : ''} · 早点适应老家的课本 · 见不着你` },
          { k: 'stay', label: `留在${S.loc.city}读民办`, sub: `一年学费约${wan(fee)} · 跟着你 · 中考还得回去考` },
          { k: 'go', label: goLabel('回老家'), sub: `${quitW} · ${p ? '两地分居' : '离开这边'}，陪三年` },
        ];
        sc = { stay: (afford ? 1.5 : -1) + (lbMe() ? 1 : 0) + 0.2 * pz('r'), send: (able ? 1.2 : 0.2) + (afford ? 0 : 1) + (blue() ? 0.4 : 0) - (lbMe() ? 1 : 0), go: 0.5 + (houseCounty() ? 0.8 : 0) + (!able ? 0.7 : 0) + (momLow ? 0.3 : 0) };
      } else if (v === 'lb') {
        const yrs = Math.round((nowM() - (k.awayM ?? nowM())) / 12) + (k.awayY || 0);
        body = `${k.name}小学快毕业了，在老家跟着${g || '老人'}过了${yrs >= 2 ? yrs + '年' : '这些年'}。${g || '老人'}在电话里说：「上了初中，我们就管不住了。」接到${S.loc.city}读民办，一年学费约${wan(fee)}，中考还得回去考。`;
        ch = [
          { k: 'bring', label: `接到${S.loc.city}读初中`, sub: `一年学费约${wan(fee)} · 天天见着 · 中考还得回去考` },
          { k: 'go', label: goLabel('回老家'), sub: `${quitW} · ${p ? '两地分居' : '离开这边'}，陪三年` },
          { k: 'near', label: `就让${k.name}在老家住校`, sub: `${g ? `${g}周末照看` : '周末一个人'} · 青春期没人管` },
        ];
        sc = { near: 1.2 + (afford ? 0 : 0.5) - 0.2 * pz('n'), bring: (afford ? 1.3 : -1) + (!able ? 0.6 : 0) + (lbMe() ? 0.5 : 0), go: 0.4 + (houseCounty() ? 0.8 : 0) + (!able ? 0.6 : 0) + (momLow ? 0.2 : 0) };
      } else {
        body = `${k.name}小学快毕业了。家门口对口的是一所普通的公办初中；${k.name}摇号摇中了一所民办初中，一年学费约${wan(fee)}。家长群里天天有人在算，哪所学校的重点率高几个点。`;
        fact = '2020年起义务教育阶段民办学校与公办学校同步招生，报名人数超过招生计划的，电脑随机录取';
        ch = [
          { k: 'pay', label: '上民办初中', sub: `一年学费约${wan(fee)} · 作业多，竞争狠` },
          { k: 'near', label: '就近上公办', sub: '不花钱 · 离家近，睡得够' },
          ...(mom ? [{ k: 'quit', label: who === 'me' ? '你辞职，在家专心管孩子' : `让${p.name}辞职，在家管孩子`, sub: `家里少一份收入 · 管到中考` }] : []),
        ];
        sc = { pay: (afford ? 1.4 : -1) + 0.2 * pz('c') + (S.edu >= 6 ? 0.3 : 0), near: 1.2, quit: (momLow ? 0.5 : -1) + (afford ? 0.3 : -1) + 0.2 * pz('n') };
      }
      const def = pickBy(Object.fromEntries(ch.map(c => [c.k, sc[c.k] ?? 0])));
      for (const c of ch) c.w = c.k === def ? 1 : 0;
      return { title: '上初中', body, fact, choices: ch, ctx: { kid: k.name, v, fee, who, town: T, tw } };
    },
    apply: (k: string, c: any) => {
      const kid = kidsAlive().find(x => x.name === c.kid); if (!kid) return null;
      const t = ta(kid), p = pt(), now = nowM(), entry = now + toSept(), until = entry + 34; // 上初中以后第 33 个月中考，到中考完的那个月
      const T: Loc = c.town, g = gpWord();
      K2().sch = { k, at: S.age, kid: kid.name, v: c.v, town: c.tw, ...(k === 'go' || k === 'quit' ? { who: c.who } : {}) };
      kid.kz = k === 'quit' ? 'quit' : k === 'bring' || k === 'stay' ? 'stay' : k;
      if (k === 'pay') {
        kid.fee = { y: c.fee, until }; kid.edge = (kid.edge || 0) + 0.08; eff({ h: -1 });
        return c.v === 'rural' ? `九月，送${kid.name}去了${c.tw}的私立初中。学校发了两套校服、一张饭卡，住八个人一间的宿舍。周五下午，你在村口等那趟回来的班车。`
          : `${kid.name}去了那所民办初中。开学第一个月，家长群里发了四次排名，${t}每天写作业写到十一点。`;
      }
      if (k === 'near') {
        if (c.v === 'lb') return { t: `${kid.name}留在老家，上了${townW(T)}的初中，住校。${g ? `周末回${g}那儿，` : ''}一个月给你打两次电话。`, small: 1 };
        return { t: c.v === 'rural' ? `${kid.name}在镇上读初中，每天骑车来回，中午在学校吃一顿。` : seedSay('kidMid' + kid.name, [`${kid.name}上了家门口的公办初中，早上七点出门，走路十分钟。`, `${kid.name}按片区上了${S.loc.city}的一所公办初中。离家近，中午还能回家吃饭。`,
          `${kid.name}上了家门口的公办初中。开学那天${kid.sex === 'M' ? '他' : '她'}不让你送，说同学看见了丢人。`]), small: 1 };
      }
      if (k === 'send') {
        sendAway(kid, 'home'); kid.fee = undefined; kid.edge = (kid.edge || 0) - 0.04; kid.close = clamp((kid.close ?? 70) - 6, 0, 100); eff({ h: -4 });
        return `九月，${kid.name}回了${placeName(S.home)}，在${townW(T)}读初中，住校${g ? `，周末去${g}那儿` : ''}。走之前那天晚上，${t}把自己的东西收进一个箱子，说：「我又不是不回来。」`
          + (S.flags.migBack ? '你小学毕业那年，也是这样被送回去的。' : '');
      }
      if (k === 'stay' || k === 'bring') {
        const was = kid.away === 'home';
        if (was) { homeAgain(kid); kid.close = clamp((kid.close ?? 70) + 6, 0, 100); eff({ h: 3 }); }
        kid.mig = 1; kid.fee = { y: c.fee, until }; kid.edge = (kid.edge || 0) + 0.02;
        return was ? `暑假里，你把${kid.name}接到了${S.loc.city}。${t}长高了一大截，叫你的时候还有点别扭。${g ? `${g}送到车站，塞给${t}一袋煮鸡蛋。` : ''}九月，${t}进了一所民办初中。`
          : `${kid.name}留在${S.loc.city}，读了一所民办初中。班上一半的同学和${t}一样，户口都不在这里。`;
      }
      // 陪读：辞了工作，到学校边上去（本地城里的「辞职在家管孩子」不搬）
      const move = k === 'go' && T.city !== S.loc.city;
      const mover = c.who === 'me' || !p ? 'me' : 'pt';
      kid.edge = (kid.edge || 0) + 0.1; kid.close = clamp((kid.close ?? 70) + 6, 0, 100);
      if (mover === 'me') {
        const from: Loc = { ...S.loc }, job = isWorking() ? S.job : S.flags.lastJob || 'clerk';
        // 种地的不是「辞职」：地托给家里人种
        const left = S.job === 'farmer' ? `把地托给了${parentsWord() || '邻居'}，` : isWorking() ? `辞了${from.kind === 'rural' ? '' : from.city}的工作，` : '';
        if (isWorking()) quitJob('辞职');
        if (move) { moveTo(T); splitUp(until); }
        S.job = 'home';
        if (kid.away) homeAgain(kid);
        kid.mig = undefined;
        K2().care = { who: 'me', kid: kid.name, until, from: move ? from : undefined, job, why: 'sch' };
        eff({ h: -2, so: -2 });
        if (!move) return `你辞了工作。每天早上六点起来做早饭，晚上陪${kid.name}写作业到十点，家长群里的消息，你回得最快。`;
        return `你${left}在${c.tw}${S.house && S.house.city === T.city ? '自家的房子里' : '学校后面租了一间屋'}陪${kid.name}读书。每天五点半起来做早饭，${t}上学去了，你就去菜市场，下午等着放学。那条街上，住的都是陪读的${S.sex === 'M' ? '家长' : '妈妈'}。`;
      }
      // 另一半去陪读
      const pj = p.jk && JOBS[p.jk]?.m ? JOBS[p.jk].n : '';
      p.jk = p.job = 'home'; p.inc = 0; p.care = until;
      K2().care = { who: 'pt', kid: kid.name, until, why: 'sch' };
      if (move) {
        p.city = T.city === homeCounty() ? S.home.city : T.city; p.apart = now;
        if (kid.away === 'home') homeAgain(kid);
        sendAway(kid, 'pt');
      }
      eff({ h: -1 });
      if (!move) return `${p.name}辞了${pj ? pj + '的' : ''}工作，在家专心管${kid.name}。家里少了一份收入，晚饭桌上，你们说的都是${t}的成绩。`;
      return `${p.name}${pj ? `辞了${pj}的工作，` : ''}去${c.tw}在学校后面租了一间屋，陪${kid.name}读书。你一个人留在${S.loc.city}，每个月把钱打过去，周末打视频，常常说不了几句${t}就要去写作业了。`;
    },
  },
};

// ===== 回响 =====
const farKid = (lo: number, hi: number, w?: 'home' | 'pt') => kidsAlive().find(k => !k.ex && !!k.away && (!w || k.away === w) && k.age >= lo && k.age <= hi);
const migKid = (lo: number, hi: number) => kidsAlive().find(k => !k.ex && !k.away && !!k.mig && k.age >= lo && k.age <= hi);
/** 长大了的孩子里，小时候在老家待得最久的 */
const lbGrown = () => kidsAlive().filter(k => !k.ex && k.age >= 25 && (k.awayY || 0) >= 5).sort((a, b) => (b.awayY || 0) - (a.awayY || 0))[0];
const caredGrown = () => kidsAlive().find(k => !k.ex && k.age >= 25 && !!k.cared);
export const KIDS_EVENTS: any[] = [
  // 打电话：在老家的孩子。第二回接着第一回写
  { id: 'kdCall', a: [26, 60], gap: 3, max: 2, w: 3, c: () => !!farKid(6, 13), run: () => {
    const k = farKid(6, 13), t = ta(k), g = gpWord() || '老人', p = pt(), n = evTimes('kdCall');
    eff({ h: -1 });
    if (k.away === 'pt' && p) return n === 1 ? `${p.name}在视频里举着${k.name}的奖状给你看，「三好学生」四个字，你放大了看了好几遍。` : `周五晚上，${k.name}在视频里问：「${ma()}，你这个周末回来吗？」你说下个月。${t}「哦」了一声，把手机还给了${p.name}。`;
    return n === 1 ? `视频里，${k.name}叫了一声「${ma()}」，就把手机塞给了${g}，跑出去玩了。${g}说：「天天念叨你呢。」` : `${k.name}在电话里问你：「你什么时候回来？」你说过年。${t}说：「去年你也是这么说的。」`;
  } },
  // 过年回去：躲在老人身后，走的时候追着车跑
  { id: 'kdNY', a: [26, 60], once: 1, mo: [1, 2], w: 8, c: () => !!farKid(5, 14, 'home') && anyParent(), run: () => {
    const k = farKid(5, 14, 'home'), t = ta(k), g = gpWord();
    eff({ h: -2 }); k.close = clamp((k.close ?? 70) + 3, 0, 100);
    return `过年回去，${k.name}躲在${g}身后，半天才叫了一声「${ma()}」。在家住了七天，${t}才肯挨着你坐。初六走的那天，你没让${t}送，${t}还是追着车跑出去好远。`
      + (lbMe() ? '你想起小时候，你也是这样追着爸妈的车跑的。' : '');
  } },
  // 在老家的孩子到了青春期：老人管不住
  { id: 'kdTeen', a: [30, 62], once: 1, w: 3, c: () => !!farKid(12, 16, 'home') && !K2().care, run: () => {
    const k = farKid(12, 16, 'home'), t = ta(k), g = gpWord();
    eff({ h: -3 }); k.edge = (k.edge || 0) - 0.02;
    return { t: `班主任打来电话，说${k.name}上课睡觉，晚上躲在被窝里玩手机玩到两点。${g ? `${g}管不住，在电话那头叹气：「我说什么${t}都不听。」` : `${t}住校，没有人管。`}你在${S.loc.city}，隔着电话骂了${t}一顿，挂了电话又后悔。`, k: 'bad' };
  } },
  // 带在身边的：城中村、家长会
  { id: 'kdCity', a: [28, 58], once: 1, w: 3, c: () => !!migKid(7, 13), run: () => {
    const k = migKid(7, 13), t = ta(k);
    eff({ h: 1 });
    // 在老家长大、上初中才接过来的：口音；从小跟着你的：只在过年回去过的「家乡」
    const home = (k.awayY || 0) >= 2 ? `开家长会，班主任说${k.name}刚来的时候一开口就是老家口音，同学学${t}说话，${t}一个星期没在班上开口。现在好了，${t}还当上了课代表。`
      : `开家长会，班上一大半孩子的爸妈都是外地口音。老师说，${k.name}的作文《我的家乡》写的是${placeName(S.home)}，可${t}只在过年的时候回去过几次。`;
    return vary('kdCity', [home,
      `出租屋只有一张桌子，吃完饭收拾干净，就是${k.name}的书桌。楼下炒粉的油烟顺着窗户飘进来，${t}趴在那儿写作业，一写就是一晚上。`]);
  } },
  // 花钱上了私立初中的：同学家里的日子
  { id: 'kdPay', a: [30, 62], once: 1, w: 3, c: () => kidsAlive().some(k => k.kz === 'pay' && withMe(k) && k.age >= 13 && k.age <= 15), run: () => {
    const k = kidsAlive().find(x => x.kz === 'pay' && withMe(x) && x.age >= 13 && x.age <= 15), t = ta(k);
    eff({ h: -1 });
    return vary('kdPay', [`${k.name}的同学过生日，请半个班去吃自助餐。${t}回来问你：「我们家算有钱，还是没钱？」`,
      `家长会上，别的家长聊的是暑假去哪个国家游学。你坐在${k.name}的位子上，把那张学费收据折了又折。`]);
  } },
  // 另一半在老家陪着孩子：你一个人在外面
  { id: 'kdApart', a: [28, 60], once: 1, w: 3, c: () => !!farKid(6, 17, 'pt') && !!pt(), run: () => {
    const k = farKid(6, 17, 'pt'), p = pt(), t = ta(k);
    eff({ h: -2 }); p.love = clamp((p.love ?? 63) - 3, 0, 100);
    return `过年回去，${k.name}跟你客客气气的，有什么事都先问${p.name}。那天夜里，${p.name}跟你说：「你也看见了，这个家就跟我们${p.sex === 'F' ? '娘儿俩' : '爷儿俩'}过日子似的。」你没接话，${t}在隔壁屋里打游戏，声音开得很大。`;
  } },
  // 老了：小时候没在身边的孩子，现在也不在你身边
  // mid.ts 的 kcOld 已经写过这个孩子住在哪儿、来得勤不勤的，不再写；「现在也不在你身边」：Ta 得真在外地、国外（abode.ts 的 whereKid）
  { id: 'kdOld', a: [62, 88], once: 1, w: 4, c: () => !!lbGrown() && !S.flags.oldLive && S.done['kcOld.' + lbGrown().name] == null && ['far', 'abroad'].includes(whereKid(lbGrown())), run: () => {
    const k = lbGrown(), t = ta(k), c = k.close ?? 70;
    // 孩子就住在同一座城市的（content/grown.ts 的 Kid.dist）：不是隔着电话，是隔着几站路
    const near = k.dist === 'here' && k.city === S.loc.city;
    if (c >= 60) { eff({ h: 3 }); return { t: near ? `${k.name}说要接你过去一起住：「小时候没跟你住几年，现在补上。」你嘴上说不用，挂了电话，把这句话跟老邻居说了三遍。` : `${k.name}打电话来，说要接你去${t}那边住。「小时候没跟你住几年，现在补上。」你在电话这头，半天没说出话来。`, k: 'good' }; }
    eff({ h: -3 });
    return near ? `${k.name}就住在城里，离你不过几站路，一个月也来不了一回。来了坐一会儿，说的都是「挺好的」「你注意身体」。你想起${t}小时候，你在电话里说的也是这几句。`
      : `${k.name}一个月打一次电话，每次说不到五分钟：「挺好的，你注意身体。」你想起${t}小时候，你也是一个月打一次电话，说的也是这几句。`;
  } },
  // 老了：你辞了工作陪过的那个孩子
  { id: 'kdCared', a: [62, 88], once: 1, w: 3, c: () => !!caredGrown() && S.st.hl < 70, run: () => {
    const k = caredGrown(), t = ta(k);
    eff({ h: 3 }); k.close = clamp((k.close ?? 70) + 3, 0, 100);
    return { t: `你住院那几天，${k.name}请了假，晚上就趴在床边睡。护士说你家孩子真孝顺。${t}说：「我${K2().stay?.k === 'back' ? '上小学那几年' : '中考那几年'}，${ma()}也是这么守着我的。」`, k: 'good' };
  } },
];
// 回响属于哪个领域（events.ts 的 EV_DOM）：格子放在家人上，这类事更容易遇到
export const KIDS_DOM: Record<string, string> = { kdPay: 'family', kdCall: 'family', kdNY: 'family', kdTeen: 'family', kdCity: 'family', kdApart: 'family', kdOld: 'family', kdCared: 'family' };
