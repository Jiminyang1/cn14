// 拆迁：家里的老房子被征收（见 AGENTS.md「命运的冲击」「回响」）。
// · 你还小的时候是爸妈定（kinYear 每年抽一次）；十八岁以后问你（抉择 demolish，decisions.ts）；爸妈都走了、老房子留在你名下的，被征收人是你。
// · 补偿写成具体的数：老房子多大、每平米补多少、一共多少钱；换安置房的，按户口本上的人头换几套、说好几年交房（常常晚交）；
//   不签的，可能多拿、可能拖上好几年和邻居闹翻、也可能项目黄了不拆了。
// · 之后几十年接着写（DEMOL_EVENTS 和 demolYear）：爸妈拿这笔钱怎么过日子（存着、换车、借给亲戚、被人骗了）、
//   多出来的安置房租出去收租、老街坊散了、「拆二代」的名声、你买房时爸妈拿得出首付、老了路过老房子原来的地方。
// 出现率不变（DEMOL_P，npm run calib -- tags 里的 demol 约 7%–8%）；数字的出处见 DATA.md「拆迁」。
import { demolDoc } from './docs';
import { S } from './state';
import { log, logLater, out, vary } from './journal';
import { chance, clamp, pick, ri, wpick } from './rng';
import { eff } from './stats';
import { placeHp, placeInc, hpCounty } from './place';
import { PBY } from './data';
import { sibsAlive } from './family';
import { parentsWord } from './parents';
import { rentY } from './housing';
import { wan } from './format';
import { changeMoney } from './accounts';

declare module './types' {
  interface Flags {
    dm?: Dm; // 拆迁的来龙去脉（这一生抽中过一次就不再抽）
  }
}
/** 一次拆迁。a：划进征收范围那年你几岁；kid：你还小，是爸妈定的；mine：继承到你名下的老房子，被征收人是你（i 是 S.inheritedHomes 里的哪一套，share 你占几成） */
export interface Dm {
  a: number; kid?: 1; mine?: 1; share?: number;
  how: 'cash' | 'swap' | 'hold';
  area: number; ppl: number;             // 老房子多大（平米）、户口本上几口人
  total?: number; mine$?: number;        // 一共补了多少钱、你分到多少
  flats?: number; wait?: number; late?: number; got?: number; // 换了几套、说好几年交房、晚交了几年、交房那年你几岁
  hold?: { end: number; up: number; out: 'more' | 'drag' | 'off' }; // 不签：几岁有结果、比原方案多拿几成、结果
  fight?: 1; off?: 1;                    // 和邻居闹翻了；项目黄了，没拆
  fate?: 'keep' | 'car' | 'lend' | 'cheat'; // 爸妈拿这笔钱怎么过日子
  lend?: { rel: string; x: number; back: number | null }; // 亲戚借走的钱：几岁还（null 不还）
  nx?: [number, string][];               // 之后几年的事：[几岁, 哪一件]
}

// ===== 规则 =====
// 父母家的老房子每年被征收的概率（估计）。参照：2013–2022 年全国棚户区改造累计开工 4300 多万套（住建部），
// 约为全国家庭户（2020 年普查 4.94 亿户）的 9%，即高峰期每年约 0.9%。棚改高峰过去以后，城中村改造的规模小得多，
// 这里按大城市、省会 0.3%，一般城市 0.2%，农村（征地）0.1% 估计
export const DEMOL_P = { big: 0.003, capital: 0.003, city: 0.002, rural: 0.001 };
// 补偿是房子估价的多少倍（估计）。条例规定货币补偿不低于类似房地产的市场价格，另有搬迁费、按期签约的奖励；
// 产权调换换到的安置房一般面积更大或位置更好，但要等安置房建好；农村征地按户口上的人头安置，一户常常换到两三套
// cash 是同一套方案折成现金的比例（拿钱比换房少一些）；swapWait 说好几年交房，lateP 晚交的概率（估计：安置房延期交付很常见）
export const DEMOL_K = { cash: { urban: 1.25, rural: 2 }, swap: { urban: 1.4, rural: 2.4 }, swapWait: 3, lateP: 0.35, cashOfSwap: 0.88 };
// 农村按人头：每人约 45 平米的安置面积，一套 90 平米；安置房按县城房价的八成算（估计）
const RURAL_PER = 45, FLAT = 90;
// 补偿款怎么花（估计）：六成给父母换一套房，孩子已经工作的，再拿出三成分给孩子们，剩下的存起来
const DEMOL_HOUSE = 0.6, DEMOL_GIFT = 0.3;

const famLiving = () => S.fam.mom.alive || S.fam.dad.alive;
const rural = () => S.home.kind === 'rural';
const ur = () => rural() ? 'rural' : 'urban';
const r1k = (x: number) => Math.round(x / 1e3) * 1e3;
/** 继承到你名下、还在老家的那套老房子 */
const myOld = () => S.inheritedHomes?.findIndex(h => h.p === S.home.p && h.city === S.home.city) ?? -1;

/** 这一年家里的老房子会不会被征收（只抽一次，抽中了就不会再有）。爸妈都走了的，看继承到你名下的老房子 */
export function demolDue() {
  if (S.flags.dm || S.flags.demol != null) return false;
  const H = S.famHouse;
  const fam = !!H && ['self', 'own'].includes(H.type) && H.v > 0 && famLiving();
  if (!fam && !(S.indep && !famLiving() && myOld() >= 0)) return false;
  return chance(DEMOL_P[S.home.kind] ?? 0.002);
}

/** 整套老房子值多少（你名下的只是一份时，按份额折回整套） */
function wholeV(): number {
  if (famLiving() || myOld() < 0) return S.famHouse?.v || 0;
  const h = S.inheritedHomes[myOld()];
  return h.v / Math.max(0.1, h.share || 1);
}
/** 这一次的方案：老房子多大、户口上几口人、货币补偿多少、换几套安置房值多少 */
export function demolPlan() {
  const v = wholeV(), R = rural();
  // 户口本上的人：爸妈（还在的）、你、兄弟姐妹、同住的祖父母。你已经独立、成了家的，户口早迁走了，只算爸妈
  // 农村的户口多半留在村里（宅基地、承包地跟着户口），孩子们出去工作了也算；城里的人数只是写给你看的
  const par = (S.fam.mom.alive ? 1 : 0) + (S.fam.dad.alive ? 1 : 0);
  const ppl = clamp(par + (R || !S.indep ? 1 + sibsAlive().length : 0) + (S.indep ? 0 : S.fam.gp || 0), 1, 7);
  if (R) {
    const area = clamp(Math.round((80 + 25 * ppl) / 10) * 10, 100, 260); // 自建房，两三层：人多的人家盖得大
    const flats = clamp(Math.round(ppl * RURAL_PER / FLAT + 0.3), 1, 4);
    const swap = r1k(Math.max(v * DEMOL_K.swap.rural * flats / 2, flats * FLAT * hpCounty(PBY[S.home.p]) * 0.8));
    return { area, ppl, flats, swap, cash: r1k(swap * DEMOL_K.cashOfSwap) };
  }
  const area = clamp(Math.round(v / placeHp(S.home)), 40, 140);
  const flats = area >= 95 ? 2 : 1; // 大一些的老房子换一大一小两套
  const swap = r1k(v * (flats === 2 ? 1.5 : DEMOL_K.swap.urban));
  return { area, ppl, flats, swap, cash: r1k(v * DEMOL_K.cash.urban) };
}
const perM2 = (total: number, area: number) => wan(Math.round(total / area / 100) * 100);
const oldWord = () => rural() ? '老家的宅子' : '家里的老房子';
const CN = ['零', '一', '两', '三', '四', '五', '六', '七', '八'];
const who = () => parentsWord() || '家里';

/** 补偿款到了家里的账上：六成换房，孩子已经工作的分三成给孩子们，剩下的存起来。被征收人是你的，按份额进你的存款 */
function payCash(total: number) {
  const dm = S.flags.dm;
  dm.total = total;
  if (dm.mine) {
    const i = myOld(), h = S.inheritedHomes[i], x = r1k(total * (h?.share || 1));
    if (i >= 0) S.inheritedHomes.splice(i, 1);
    changeMoney(x); dm.mine$ = x;
    return { total, mine: x };
  }
  const H = S.famHouse, gift = S.indep ? total * DEMOL_GIFT : 0, mine = gift / (1 + sibsAlive().length);
  S.famHouse = { type: 'own', v: r1k(total * DEMOL_HOUSE), where: H.where };
  S.famMoney += total * (1 - DEMOL_HOUSE) - gift;
  if (mine) changeMoney(mine);
  dm.mine$ = mine;
  return { total, mine };
}
/** 换安置房：房子的估值换成几套安置房的，等几年交房 */
function paySwap(P: ReturnType<typeof demolPlan>) {
  const dm = S.flags.dm;
  dm.flats = P.flats; dm.wait = DEMOL_K.swapWait;
  dm.late = chance(DEMOL_K.lateP) ? ri(1, 3) : 0;
  dm.got = S.age + dm.wait + dm.late;
  S.flags.demolSwap = dm.got;
  if (dm.mine) { const h = S.inheritedHomes[myOld()]; if (h) h.v = r1k(P.swap * (h.share || 1)); }
  else S.famHouse = { ...S.famHouse, v: P.swap };
}
// 爸妈拿这笔钱怎么过：多半存着、换房；有的换车、装修、买金子；有的借给了亲戚；少数被人拉去投了理财，血本无归（估计）
const FATE_W = { keep: 4, car: 3, lend: 1.5, cheat: 1 };
const REL = ['表叔', '舅舅', '大伯', '小姨父', '堂哥'];
const BIZ = ['开一家饭店', '跑运输', '做建材生意', '在县城开厂', '包工程'];
/** 拆完以后的几件事排进以后的年份（demolYear 到了那一岁写） */
function plan(dm: Dm, cash: boolean) {
  const nx: [number, string][] = [], a = S.age;
  if (!dm.mine && cash) {
    dm.fate = wpick(FATE_W);
    if (dm.fate === 'car') nx.push([a + 1, 'car']);
    if (dm.fate === 'lend' || chance(0.35)) nx.push([a + ri(1, 3), 'kin']);
    if (dm.fate === 'cheat') nx.push([a + ri(2, 5), 'cheat']);
  }
  if (!dm.mine) nx.push([a + (cash ? ri(2, 4) : (dm.wait + dm.late + 1)), 'nb']); // 老街坊散了：拿钱的搬走以后，换房的住进安置小区以后
  if (dm.kid && a <= 15) nx.push([Math.max(a + 1, 9), 'school']);
  dm.nx = nx;
}
function begin(how: Dm['how']) {
  const P = demolPlan(), mine = !famLiving();
  const dm: Dm = { a: S.age, how, area: P.area, ppl: P.ppl };
  if (S.age < 18) dm.kid = 1;
  if (mine) { dm.mine = 1; dm.share = S.inheritedHomes[myOld()]?.share || 1; }
  S.flags.dm = dm;
  return { P, dm };
}

// 先不签的结果（估计）：多拿（一两年）、拖着（三到六年，和邻居闹翻）、项目黄了（一到三年）。抉择单上的几率是多拿
const HOLD_W = { more: 4, drag: 4, off: 1.5 };
const HOLD_OK = HOLD_W.more / (HOLD_W.more + HOLD_W.drag + HOLD_W.off);
/** 拆迁怎么选：cash 货币补偿、swap 产权调换（等几年换安置房）、hold 先不签 */
export function demolish(k: string) {
  const { P, dm } = begin(k as Dm['how']);
  const old = oldWord(), w = dm.mine ? '你' : who(), R = rural();
  if (k === 'hold') {
    // 先不签：还没拆，是岔路口但不是人生大事（small）；几年以后有了结果，那一条才是（demolYear）
    // 结果在这里就定了：多拿（一两年）、拖着（三到六年，和邻居闹翻）、项目黄了（一到三年）
    const o = wpick(HOLD_W) as 'more' | 'drag' | 'off';
    dm.hold = { out: o, end: S.age + (o === 'more' ? ri(1, 2) : o === 'drag' ? ri(3, 6) : ri(1, 3)), up: o === 'more' ? ri(2, 4) / 10 : o === 'drag' ? ri(-1, 1) / 20 : 0 };
    S.flags.demolHold = S.age; eff({ h: -3 });
    const nb = R ? '村里的人家一户户签了字' : '邻居一家家搬走';
    if (dm.kid) return { t: `${old}划进了征收范围。补偿方案贴出来，${w}嫌给得少，没有签字。${nb}，你每天放学，要穿过一片拆了一半的房子才能到家。墙上的“拆”字越画越多。`, small: 1 as const };
    return { t: `${old}划进了征收范围。补偿方案贴出来以后，${w}觉得给少了，没有签字。${nb}，墙上的“拆”字越画越多。`, small: 1 as const };
  }
  S.flags.demol = S.age;
  if (k === 'swap') {
    paySwap(P); plan(dm, false);
    demolDoc(`产权调换 · 安置房${CN[P.flats]}套`);
    eff({ h: 2 });
    if (dm.kid) logLater(kidReact());
    const flats = P.flats >= 2 ? `换了${CN[P.flats]}套安置房` : `换了一套${R ? '' : '更大的'}安置房`;
    const base = R && !dm.mine ? `按户口本上的${CN[P.ppl] || P.ppl}口人，${flats}，每套九十平米上下` : `${P.area}平米的${R ? '老宅子' : '老房子'}，${flats}`;
    // 爸妈已经和你住在一起（接来同住、回老家照顾）：不用另外租房过渡
    const wait = dm.mine ? '' : S.flags.parWithMe ? `这几年${w}跟着你住，按月领临时安置费。` : '这几年先在外面租房住，按月领临时安置费。';
    return { x: 1, t: `${old}拆迁了。${dm.mine ? '被征收人是你，' : ''}${base}，估值约${wan(P.swap)}，说好${CN[dm.wait]}年交房。${wait}`, k: 'good' as const };
  }
  const { total, mine } = payCash(P.cash);
  plan(dm, true);
  demolDoc(`货币补偿 ${wan(total)}`);
  eff({ h: 4 });
  const head = `${old}拆迁了。${P.area}平米的${R ? '自建房' : '老房子'}，按每平米约${perM2(total, P.area)}算，加上搬迁费和按期签约的奖励，一共${wan(total)}。`;
  if (dm.mine) return { x: 1, t: `${head}爸妈都不在了，老房子在你名下，你分到${wan(mine)}。签完字，你一个人回去看了一眼，门上的春联还是妈妈那年贴的。`, k: 'good' as const };
  if (dm.kid) logLater(kidReact());
  return { x: 1, t: head + cashTail(dm, mine), k: 'good' as const };
}
/** 拿到钱以后爸妈怎么安排：你还小的，换一套新房；你已经工作了的，换一套小一点的，分给孩子们一些 */
function cashTail(dm: Dm, mine: number) {
  const w = who();
  if (dm.mine) return '';
  if (dm.kid) return `${w}在${rural() ? '县城' : '附近'}买了一套新房，剩下的钱存了起来。`;
  return `${w}在附近买了一套小一点的房子${mine ? `，还给你们兄弟姐妹每人分了${wan(mine)}` : '，剩下的钱存了起来'}。`;
}
/** 你还小，拆迁那天家里的样子 */
function kidReact() {
  const f = S.fam, d = f.dad.alive, m = f.mom.alive;
  if (S.age < 6) return '你还小，只记得搬家那天，大人把你抱上一辆三轮车，车斗里堆着锅碗瓢盆，还有你的小板凳。';
  const xs: (string | [unknown, string])[] = [
    [d && m, '签字那天，爸爸在楼下抽了半包烟；妈妈连夜给外婆打电话，说着说着哭了。'],
    [m, '妈妈把补偿协议锁进了衣柜，钥匙挂在自己身上。她跟你说了好几遍：「这钱是给你以后念书、成家用的，谁也不许动。」'],
    [d, '搬家那天，爸爸一个人回老房子转了一圈，把门口那块门牌拧了下来，揣在兜里带走了。'],
    '那天晚上，一家人坐在饭桌边上，把补偿协议上的数字算了一遍又一遍。你第一次知道，家里的房子原来值这么多钱。',
  ];
  const ok = xs.filter(x => typeof x === 'string' || x[0]).map(x => typeof x === 'string' ? x : x[1]);
  return pick(ok);
}

// ===== 抉择：十八岁以后、或者老房子在你名下 =====
export function demolBuild() {
  const pw = parentsWord();
  if (!pw && myOld() < 0) return null; // 年初排下以后爸妈都走了、老房子又已经卖了
  const P = demolPlan(), R = rural(), v = wholeV(), mineH = !pw;
  const share = mineH ? S.inheritedHomes[myOld()].share || 1 : 1;
  const yours = (x: number) => share < 0.999 ? `（你占${Math.round(share * 100)}%，约${wan(x * share)}）` : '';
  // 农村的写「老家的宅子」（原来是「湖南岳阳的农村老家的宅子」），城里的带上城市名
  const where = R ? '老家' : (S.famHouse?.where || S.home.city);
  const body = mineH
    ? `${where}爸妈留下的${R ? '老宅' : '老房子'}划进了征收范围，墙上画了一个红圈，里面写着“拆”。房子在你名下，征收办打电话来，约你去谈。房子估价约${wan(v)}。`
    : `${R ? '老家的宅子' : `${where}家里的老房子`}划进了征收范围，墙上画了一个红圈，里面写着“拆”。${pw}打电话来，问你的意思。老房子${P.area}平米，估价约${wan(v)}。`;
  const flats = P.flats >= 2 ? `${CN[P.flats]}套` : '一套';
  return {
    title: '拆迁',
    body,
    card: [['货币补偿', `一次拿${wan(P.cash)}${yours(P.cash)}，每平米约${perM2(P.cash, P.area)}`], ['产权调换', `${R && !mineH ? `按${CN[P.ppl] || P.ppl}口人换` : '换'}${flats}安置房，约值${wan(P.swap)}，说好${CN[DEMOL_K.swapWait]}年交房`], ['不签', '邻居签了一大半']] as [string, string][],
    fact: '《国有土地上房屋征收与补偿条例》：货币补偿不得低于类似房地产的市场价格；被征收人可以选择货币补偿，也可以选择房屋产权调换。2013–2022 年全国棚户区改造累计开工 4300 多万套（住建部）',
    choices: [
      { k: 'cash', label: '拿钱', sub: mineH ? `一次拿到${wan(P.cash * share)}` : `一次拿到${wan(P.cash)}，${pw}另买房子`, w: 3, tilt: { r: -0.2 } },
      { k: 'swap', label: '换安置房', sub: `换${flats}，更值钱，但要等${CN[DEMOL_K.swapWait]}年，常常晚交`, w: 2 },
      { k: 'hold', label: '先不签，当钉子户', sub: '多拿两三成；不成就拖上好几年，和邻居闹翻', w: 0.6, tilt: { r: 0.5, a: -0.4 }, p: HOLD_OK },
    ],
  };
}

// ===== 生日那个月：拆迁和之后几年的事 =====
// demolDue 保持年度概率：你还小的时候在这里每年调用一次（爸妈定）；成年以后由抉择那边每年调用一次、落在随机的月份
export function demolYear() {
  const a = S.age, F = S.flags;
  if (a >= 1 && a < 18 && demolDue()) out(demolish(wpick({ cash: 0.55, swap: 0.4, hold: 0.1 })), 'ev', false, 'demol');
  const dm = F.dm;
  if (!dm) return;
  if (F.demolSwap === a) { F.demolSwap = null; out(handOver(dm), 'ev', false, 'demolGot'); }
  if (dm.hold && a === dm.hold.end) out(holdEnd(dm), 'ev', false, 'demolHold');
  for (const [at, k] of dm.nx || []) if (at === a) { const r = after(dm, k); if (r) out(r, 'ev', false, 'demol_' + k); }
  if (dm.lend && dm.lend.back === a) {
    S.famMoney += dm.lend.x; const L = dm.lend; dm.lend = null;
    if (famLiving()) log(`${L.rel}把当年借的${wan(L.x)}还上了，还拎来两只鸡。${who()}高兴了好几天。`, 'good');
  }
  // 多出来的几套安置房租出去：每年的房租进家里的账（爸妈在的时候）
  if (!dm.mine && (dm.flats || 0) >= 2 && dm.got != null && a > dm.got && famLiving()) S.famMoney += flatRent() * (dm.flats - 1);
}
const flatPrice = () => rural() ? hpCounty(PBY[S.home.p]) * 0.8 : placeHp(S.home);
// 一套九十平米的安置房一年的房租（housing.ts 的 rentY 按六十平米算一家人租的房子）
const flatRent = () => rentY(flatPrice(), true) * 1.5;
/** 安置房交房 */
function handOver(dm: Dm) {
  const w = parentsWord(), late = dm.late ? `比说好的晚了${CN[dm.late]}年。` : '';
  if (dm.mine) return { t: `安置房交房了，${late}你去拿了钥匙。站在空荡荡的新房子里，你想，爸妈要是还在，该多高兴。`, k: 'loss' };
  if (!famLiving()) return { t: `安置房交房了，${late}可是爸妈没能等到住进去。`, k: 'loss' };
  const rent = (dm.flats || 1) >= 2 ? `另外${CN[dm.flats - 1]}套租了出去，每个月收${wan(flatRent() * (dm.flats - 1) / 12)}的房租。` : '';
  if (S.flags.parWithMe) return { t: `安置房交房了。${late}${w}跟着你住惯了，新房子先空着，过年才回去住几天，坐一回电梯。${rent}`, k: 'good' };
  return { t: `安置房交房了。${late}${w}搬进了新楼，第一次住上了有电梯的房子。${rent}`, k: 'good' };
}
/** 不签的结果 */
function holdEnd(dm: Dm) {
  const H = dm.hold, w = dm.mine ? '你' : who(), yrs = S.age - dm.a, P = demolPlan();
  S.flags.demolHold = null;
  if (H.out === 'off') {
    dm.off = 1; eff({ h: -2 });
    return { t: `拖了${CN[yrs]}年，规划改了，这一片不拆了。墙上的“拆”字被雨水冲得只剩一个红圈，搬走的邻居再也没回来，${dm.mine ? '老宅孤零零地立在半条空街上' : `${w}守着半条空街`}。`, k: 'bad' };
  }
  S.flags.demol = S.age;
  const { total, mine } = payCash(r1k(P.cash * (1 + H.up)));
  plan(dm, true);
  demolDoc(`货币补偿 ${wan(total)}`);
  const tail = cashTail(dm, mine);
  if (dm.kid) logLater(kidReact());
  if (H.out === 'more') {
    eff({ h: 3 });
    return { x: 1, t: `拖了${yrs === 1 ? '一' : CN[yrs]}年，征收方又加了一些。最后签了字，比当初的方案多拿了${CN[Math.round(H.up * 10)]}成，一共${wan(total)}。${tail}`, k: 'good' };
  }
  dm.fight = 1; eff({ h: -6, so: -3 });
  return { x: 1, t: `一拖就是${CN[yrs]}年。整片地方就剩${dm.mine ? '你' : '你们'}一家，工程停着，有人在门上贴了纸条骂人。最后还是签了，一共${wan(total)}，和当初的方案差不多。${tail}老邻居们见了面，不再打招呼。`, k: 'bad' };
}
/** 拆完以后几年里的事 */
function after(dm: Dm, k: string) {
  const w = parentsWord(), R = rural();
  if (!w && k !== 'school') return null;
  const d = S.fam.dad.alive, m = S.fam.mom.alive;
  if (k === 'car') {
    S.famMoney -= placeInc(S.home) * 4;
    return d ? `家里换了一辆新车。爸爸开着它回${R ? '村里' : '老城区'}，特意在原来家门口那条路上多绕了一圈。`
      : `妈妈给自己买了一只金镯子，过年走亲戚的时候，总把袖子往上挽一挽。`;
  }
  if (k === 'kin') {
    const rel = pick(REL), x = r1k(Math.min(S.famMoney * 0.25, (dm.total || placeInc(S.home) * 20) * 0.2));
    if (x < 5e4) return null;
    const bad = dm.fate === 'lend';
    S.famMoney -= x;
    dm.lend = { rel, x, back: bad ? null : S.age + ri(2, 5) };
    const t = `${rel}上门来借钱，说要${pick(BIZ)}，开口就是${wan(x)}。${w}${w === '爸妈' ? '商量了一晚上' : '想了一晚上'}，借了。`;
    if (bad) (dm.nx ||= []).push([S.age + ri(4, 7), 'kinBad']);
    return t;
  }
  if (k === 'kinBad') return dm.lend ? { t: `借给${dm.lend.rel}的${wan(dm.lend.x)}，这么多年也没还。逢年过节两家人见了面，谁也不提这件事。`, k: 'bad' } : null;
  if (k === 'cheat') {
    const x = r1k(Math.max(0, S.famMoney) * ri(4, 6) / 10);
    if (x < 5e4) return null;
    S.famMoney -= x; eff({ h: -3 });
    return { t: `${d ? '爸爸' : '妈妈'}听了朋友的话，把${wan(x)}拆迁款投进了一个理财项目，说一年有百分之十五的利息。头两年按月返钱，第三年，那家公司的老板跑了。${m && d ? '那段时间，爸妈天天吵架。' : ''}`, k: 'bad' };
  }
  if (k === 'nb') {
    if (dm.fight) return null;
    return R ? '村子拆了以后，乡亲们散到了县城的几个安置小区里。逢年过节，大家在一个微信群里发红包，群名还是村子的名字。'
      : vary('demolNb', ['老邻居们拿了钱，散到了城里的各个角落。以前楼下修自行车的大爷，你再也没见过。', '老街坊们有的拿了钱，有的分到了安置房，散到了城里各处。妈妈说，以前出门买个菜要打十几声招呼，现在电梯里碰见的人一个也不认识。']);
  }
  if (k === 'school') {
    if (!S.school || S.age > 18) return null;
    return (dm.flats || 0) >= 2 ? `班上有人知道了你家拆迁换了${CN[dm.flats]}套房，「拆二代」这个外号叫了一个学期。你说房子是爸妈的，没人听。`
      : '班上有人知道了你家拆迁的事，「拆二代」这个外号叫了一个学期。有人找你借钱，你说你也没有，没人信。';
  }
  return null;
}

// ===== 之后几十年的回响（events.ts 并进 EVENTS） =====
const dmx = () => S.flags.dm;
const done = () => { const d = dmx(); return !!d && !d.off && S.flags.demol != null; };
const big = () => { const d = dmx(); return !!d && ((d.flats || 0) >= 2 || (d.total || d.mine$ || 0) >= placeInc(S.home) * 15); };
const PLACE = ['一座商场', '一个街心公园', '高架桥的桥墩', '一所小学', '一片三十几层的新楼'];
export const DEMOL_EVENTS: any[] = [
  // 「拆二代」：相亲、同学聚会上被人提起（家里拆出了不少的）
  { id: 'dmRep', a: [20, 32], once: 1, w: 6, c: () => done() && big() && S.age - dmx().a >= 2, run: () => {
    const d = dmx();
    if (!S.fam.married && !S.fam.dating) return d.flats >= 2 ? `相亲的时候，介绍人第一句话就是：「家里拆迁了，有${CN[d.flats]}套房。」对面的人抬头看了你一眼。那顿饭，你一直觉得人家看的不是你。`
      : '相亲的时候，介绍人第一句话就是：「家里拆迁的。」那顿饭吃得很客气，你一直觉得人家看的不是你。';
    return '同学聚会，有人起哄：「拆二代请客！」你笑着把账结了。回去的路上想，那钱是爸妈的老房子换的，怎么就成了你的名声。';
  } },
  // 路过老房子原来的地方
  { id: 'dmPlace', a: [30, 70], once: 1, w: 3, c: () => done() && S.age - dmx().a >= 10, run: () => {
    const d = dmx(), x = pick(PLACE);
    return d.kid ? `路过你小时候住的那片地方，那里现在是${x}。你站了一会儿，认不出原来的家门口是哪一块。`
      : `路过老房子原来的地方，那里现在是${x}。你给${parentsWord() || '兄弟姐妹'}拍了张照片发过去，过了很久才回了一句：「认不出来了。」`;
  } },
  // 不签字和邻居闹翻的：过了很多年还记着
  { id: 'dmFeud', a: [20, 80], once: 1, w: 4, c: () => !!dmx()?.fight && S.age - dmx().a >= 4, run: () => {
    eff({ so: -1 });
    const at = S.home.kind === 'rural' ? '在县城的超市门口' : '在老街口';
    return `回老家的时候，${at}碰见了当年隔壁的那家人。对方看了你一眼，把头扭了过去。当年拆迁拖了那么久，那家人一直记着。`;
  } },
  // 晚年碰见老邻居
  { id: 'dmOldNb', a: [60, 90], once: 1, w: 4, c: () => done() && !dmx().fight, run: () => {
    eff({ h: 1 });
    return S.home.kind === 'rural' ? '在县城的菜市场碰见了当年村里的老邻居。两个人站在路边，从老宅院里那棵枣树说起，说到谁家的老人走了，一直说到菜都蔫了。'
      : '在公园的长椅上碰见了当年的老街坊。两个人从老房子楼下那棵梧桐树说起，说到谁搬去了哪里、谁已经不在了，一直坐到天黑。';
  } },
];
export const DEMOL_DOM: Record<string, string> = { dmRep: 'love', dmPlace: 'family', dmOldNb: 'social', dmFeud: 'social' };

/** 买房时爸妈出的钱是不是拆迁款（decisions.ts 的 house 写进说明） */
export const demolHelp = () => { const d = dmx(); return !!d && !d.mine && !d.off && S.flags.demol != null && !!parentsWord(); };
/** 结局小传里的那一句：拆迁换了几套房、分到多少钱 */
export function demolMoment(L: { flags: { dm?: Dm; demolSwap?: number | null } }) {
  const d = L.flags.dm;
  if (!d) return L.flags.demolSwap !== undefined ? '换了一套安置房' : '分到了一笔钱';
  if (d.flats) return d.flats >= 2 ? `换了${CN[d.flats]}套安置房` : '换了一套安置房';
  return d.mine$ ? `分到了${wan(d.mine$)}` : d.total ? `一共补了${wan(d.total)}` : '分到了一笔钱';
}
