// 孩子长大以后：高考完到成家立业，每个孩子自己的一条线（见 AGENTS.md「回响」「少而重的选择」）。
// 原来孩子考上大学以后只剩三句：志愿填在本地、毕业回了家、每个周末回来吃饭，六局几乎一字不差（「去哪儿读大学」自动的人生永远选离家近）。
// 现在：
// · 去哪儿读（mid.ts 的 kidcollege）：自动的人生看孩子的分数、想不想往外走（种子定）、和你亲不亲、家里拿不拿得出钱（colPull）；
// · 落脚（settle）：毕业那年（没读大学的，十九岁）定下孩子在哪座城市过日子：就在你这座城市 / 本省、邻近几省 / 很远的外省 / 国外。
//   记在 Kid.city、Kid.cp、Kid.dist、Kid.abroad、Kid.land：晚年谁常来、谁过年才回、谁只能视频，late.ts、farewell.ts 那边读这几样；
//   住在你家里的（在家待着的、离了婚搬回来的）是 Kid.live；
// · 一条线（Kid.ln，pickLine）：高考完那个夏天按种子定（不耗随机数），看孩子的性子（family.ts 的 kidOut、kidGrit，种子定）、
//   和你亲不亲、小时候你怎么待 Ta（留守 awayY、陪读 cared）、家里的钱。平平稳稳的、学了不喜欢的专业、去了远方不回来、不结婚、
//   结了又离、在家待着、创业、和你吵翻、回来考公。兄弟姐妹已经走了的那条，再挑中的机会很小：几个孩子各走各的。
//   有分量的三件是抉择：孩子创业找你要钱（kidmoney）、离了婚带着孩子要回来住（kidback）、毕业几年还在家待着（kididle）；
//   别的是时间线上的几句话，隔几年接着写（每一步在哪个月也按种子定，Kid.lnM）。
// · 句子：每一句备三四种说法（sayK：按种子挑，同一局里另一个孩子写过的那句不再用）。
import type { Kid } from '../types';
import { S } from '../state';
import { chance, clamp } from '../rng';
import { eff } from '../stats';
import { wan } from '../format';
import { log, major, noteMoney, seedFresh, seedPick, seedRoll, seedSay, type SayOpt } from '../journal';
import { nowM } from '../calendar';
import { calMonth } from '../monthly';
import { kidGrit, kidOut, kidsAlive } from '../family';
import { PBY } from '../data';
import { placeInc } from '../place';
import { changeMoney, liquidBalance } from '../accounts';
import { kidClose } from '../actions';
import { pz } from '../personality';
import { sellHouse, sellInherited } from '../housing';

export type Line = 'steady' | 'major' | 'gone' | 'single' | 'div' | 'idle' | 'biz' | 'feud' | 'civil';
declare module '../types' {
  interface Kid {
    dist?: 'here' | 'near' | 'far' | 'abroad'; // 落脚以后离你多远：here 和你同一座城市 / near 本省、邻近几省 / far 很远的外省 / abroad 国外
    cp?: string;      // 落脚的城市在哪个省（国外的没有）
    land?: string;    // 在国外的：哪个国家
    mj?: string;      // 大学学的什么（按种子挑，mjOf）
    set?: number;     // 落脚了：定下 city、dist 的那个月（nowM）
    ln?: Line;        // 长大以后的那条线
    lnS?: number;     // 那条线走到了第几步（0 还没开始；99 走完了）
    lnM?: number;     // 下一步在哪个月（nowM）
    live?: number;    // 住在你家里：1 在家待着（idle）、2 离了婚带着孩子搬回来（kidback 选了 in）
    single?: number;  // 跟你说了不打算结婚（你几岁）
    div?: number;     // 离了婚（你几岁）
    feud?: number;    // 和你吵翻了（你几岁）
    mend?: number;    // 后来和好了（你几岁）
    idle?: number;    // 毕业以后在家待着、没出去工作，从你几岁起（找到了工作就清掉）
    biz?: { need: number; give: number; k: string; p: number; at: number; what: string; res?: 'ok' | 'bust' | 'drop' }; // 创业：差多少、你给了多少、怎么给的、撑下去的几率、几岁、做什么
    rent?: { y: number; until: number }; // 你在附近给 Ta 租的房：一年多少、交到哪个月
    ask?: 'money' | 'back' | 'idle';    // 等着问你的那件事（grownDecisions）
  }
}

// ===== 小工具 =====
const ta = (k: { sex: string }) => k.sex === 'M' ? '他' : '她';
const ma = () => S.sex === 'M' ? '爸' : '妈';
const pt = () => S.fam.married && S.fam.partner?.alive ? S.fam.partner : null;
const we = () => pt() ? '你们' : '你';
const r1000 = (x: number) => Math.round(x / 1e3) * 1e3;
const moOf = (k: Kid) => nowM() - k.bornM;
export const isCol = (k: Kid) => !!k.path && (k.path.includes('本科') || k.path.includes('大专'));
const ben = (k: Kid) => !!k.path?.includes('本科');
/** 按种子挑一句：同一局里另一个孩子写过的那句不再用（seedFresh 记着），都写过了再按这个孩子挑 */
const sayK = (key: string, k: Kid, xs: SayOpt[]) => seedFresh('gw.' + key, xs) || seedSay('gw.' + key + '.' + k.name, xs);
/** 这个孩子的第 i 个数（0–1）：种子和名字定 */
const roll = (k: Kid, key: string) => seedRoll(`kid.${key}.${k.name}`);
/** 在 [lo, hi] 个月以后（种子定） */
const after = (k: Kid, key: string, lo: number, hi: number) => nowM() + lo + Math.floor(roll(k, key) * (hi - lo + 1));
/** 孩子满 a 岁以后的某个月（种子定在那一年里） */
const atAge = (k: Kid, key: string, lo: number, hi: number) => k.bornM + lo * 12 + Math.floor(roll(k, key) * ((hi - lo + 1) * 12));
const grown = () => kidsAlive().filter(k => !k.ex && k.age >= 17);
const here = (k: Kid) => k.dist === 'here' && k.city === S.loc.city;
/** 孩子那座城市怎么说：和你同一座城市的说「家」 */
const cityW = (k: Kid) => k.abroad ? k.city || k.land || '国外' : k.city || '外地';

// ===== 城市 =====
// 几大块（估计）：同一块里，高铁一两个到三四个钟头，算「不远」（near）；不在一块的算「很远」（far）
const AREA: Record<string, number> = { BJ: 1, TJ: 1, HE: 1, SX: 1, NM: 1, SD: 1, LN: 2, JL: 2, HL: 2, SH: 3, JS: 3, ZJ: 3, AH: 3, FJ: 3, JX: 3,
  HA: 4, HB: 4, HN: 4, GD: 5, GX: 5, HI: 5, CQ: 6, SC: 6, GZ: 6, YN: 6, XZ: 6, SN: 7, GS: 7, QH: 7, NX: 7, XJ: 7 };
// 孩子去读书、工作的城市：城市、省、有好本科（1）还是只是大专、打工去得多（0）。排在前面的是去得多的
const GO_CITY: [string, string, number][] = [
  ['北京', 'BJ', 1], ['上海', 'SH', 1], ['深圳', 'GD', 1], ['广州', 'GD', 1], ['杭州', 'ZJ', 1], ['南京', 'JS', 1], ['武汉', 'HB', 1], ['成都', 'SC', 1], ['西安', 'SN', 1],
  ['重庆', 'CQ', 1], ['长沙', 'HN', 1], ['天津', 'TJ', 1], ['厦门', 'FJ', 1], ['济南', 'SD', 1], ['青岛', 'SD', 1], ['合肥', 'AH', 1], ['郑州', 'HA', 1],
  ['哈尔滨', 'HL', 1], ['大连', 'LN', 1], ['沈阳', 'LN', 1], ['昆明', 'YN', 1], ['兰州', 'GS', 1], ['南宁', 'GX', 1], ['福州', 'FJ', 1],
  ['苏州', 'JS', 0], ['东莞', 'GD', 0], ['宁波', 'ZJ', 0], ['佛山', 'GD', 0],
];
const TOP = new Set(['北京', '上海', '深圳', '广州', '杭州', '南京', '武汉', '成都', '西安']);
const DORM_CITY = new Set(['深圳', '东莞', '广州', '苏州', '杭州', '宁波', '佛山']); // 没读大学出去打工的，多去这几座
export const provOf = (c: string) => GO_CITY.find(x => x[0] === c)?.[1] ?? Object.values(PBY).find((p: any) => p.cities.includes(c))?.id;
/** 离家近的那座城市：住在村里的是省城 */
export const nearCity = () => S.loc.kind === 'rural' ? PBY[S.loc.p].cities[0] : S.loc.city;
const sameArea = (p?: string) => !!p && (p === S.loc.p || AREA[p] === AREA[S.loc.p]);
/** 不远的一座城市：本省的省城（你不在那儿的话），或者同一块里的大城市。没有就是 '' */
export function midCity(k: Kid, lv: string) {
  const skip = new Set([S.loc.city, nearCity()]), cap = PBY[S.loc.p].cities[0];
  const xs = GO_CITY.filter(x => !skip.has(x[0]) && sameArea(x[1]) && (lv !== '本科' || x[2])).map(x => x[0]);
  if (!skip.has(cap) && !xs.includes(cap)) xs.unshift(cap);
  if (!xs.length) return '';
  // 省城、大城市在前，挑中的机会大一些
  return seedPick('kcMid' + k.name, xs.map((c, i) => [c, c === cap ? 3 : TOP.has(c) ? 2 : 1 / (1 + i * 0.1)]));
}
/** 很远的一座城市：不在你这一块的。读本科的去有好大学的，没读大学的多去南方的厂 */
export function farCity(k: Kid, lv: string) {
  const xs = GO_CITY.filter(x => x[0] !== S.loc.city && !sameArea(x[1]) && (lv !== '本科' || x[2]) && (lv !== '' || DORM_CITY.has(x[0]) || TOP.has(x[0])));
  const ys = xs.length ? xs : GO_CITY.filter(x => x[0] !== S.loc.city);
  return seedPick('kcFar' + k.name + lv, ys.map(x => [x[0], TOP.has(x[0]) ? 3 : DORM_CITY.has(x[0]) && lv !== '本科' ? 2.5 : 1]));
}
const ABROAD: [string, string][] = [['英国', '伦敦'], ['澳大利亚', '墨尔本'], ['加拿大', '多伦多'], ['美国', '洛杉矶'], ['新加坡', '新加坡'], ['日本', '东京'], ['德国', '慕尼黑']];
export const abroadOf = (k: Kid): [string, string] => seedPick('kcAb' + k.name, ABROAD.map(x => [x, 1]));
/** 这座城市离你多远 */
export function distOf(city: string, p?: string): 'here' | 'near' | 'far' {
  if (city === S.loc.city) return 'here';
  return sameArea(p ?? provOf(city)) ? 'near' : 'far';
}

// ===== 去哪儿读：自动的人生 =====
/** 孩子往外走的劲有多大（自动的人生选哪一项用）：孩子自己想不想走（种子定）占大头，分数高的多去外面读，和你亲的、家里拿不出钱的留在近处；
 *  小时候不在你身边长大的（留守四年以上），走得更远一些 */
export function colPull(k: Kid, short: boolean) {
  const cl = clamp((kidClose(k) - 62) / 25, -1, 1), sc = (ben(k) ? 0.15 : 0) + clamp(k.edge || 0, -0.15, 0.2) * 1.5 + (k.zk ? 0.08 : 0);
  return kidOut(k) * 1.5 + sc - 0.3 * cl + ((k.awayY || 0) >= 4 ? 0.2 : 0) + 0.08 * pz('r') - 0.08 * pz('a') - (short ? 0.45 : 0);
}
/** 按往外走的劲定下去哪儿：近处 / 不远 / 很远 / 出国（有的那几项里挑） */
export function colDef(v: number, has: Set<string>, rich: boolean) {
  if (has.has('abroad') && rich && v >= 1.3) return 'abroad';
  if (v >= 1.38 && has.has('far')) return 'far';
  if (v >= 0.85 && has.has('mid')) return 'mid';
  if (v >= 1.05 && has.has('far')) return 'far';
  return 'near';
}

// ===== 学什么、做什么 =====
// 读了大学的学什么（按种子挑），毕业以后做什么。城市在前半句里说过了，这里不再说
const MJ_BEN: [string, string][] = [
  ['会计', '在一家会计师事务所做审计，每年三四月忙得脚不沾地'], ['计算机', '在一家互联网公司写代码'], ['临床医学', '在一家医院当住院医生，三天一个夜班'],
  ['汉语言文学', '在一所中学教语文'], ['土木工程', '进了一家建筑公司，跟着项目跑工地'], ['法学', '在一家律所当律师助理'], ['英语', '在一家外贸公司做跟单'],
  ['机械工程', '进了一家汽车厂当工程师'], ['新闻学', '做新媒体编辑，天天追热点'], ['金融', '在一家银行做柜员'], ['电气工程', '进了当地的供电局'],
];
const MJ_ZHUAN: [string, string][] = [
  ['护理', '在一家医院当护士，三班倒'], ['汽车维修', '在一家4S店修车'], ['学前教育', '在一家幼儿园当老师'], ['电子商务', '在一家电商公司做运营'],
  ['计算机应用', '在一家公司做网管'], ['数控技术', '在一家工厂当技术员'], ['物流管理', '在一个物流园做调度'], ['酒店管理', '在一家酒店做前台'],
];
// 没读大学的：出去做什么（1 是男孩才说得通的）
const WORK0: [string, number][] = [
  ['在电子厂上流水线', 0], ['送外卖', 1], ['跟着亲戚在工地上干活', 1], ['在一家理发店当学徒', 0], ['在一家奶茶店打工，后来当上了店长', 0], ['跟着人做直播带货', 0], ['在一家汽修厂当学徒', 1],
];
export const mjOf = (k: Kid) => k.mj ||= seedPick('kMj' + k.name, (ben(k) ? MJ_BEN : MJ_ZHUAN).map(x => [x[0], 1]));
const jobOf = (k: Kid) => {
  if (isCol(k)) { const m = mjOf(k); return [...MJ_BEN, ...MJ_ZHUAN].find(y => y[0] === m)?.[1] || '找了份工作'; }
  return seedPick('kW0' + k.name, WORK0.filter(x => !x[1] || k.sex === 'M').map(x => [x[0], 1]));
};
// 学了不喜欢的专业的：毕业以后去做了别的
const OTHER = ['考了两年公务员，考上了街道办', '做起了短视频，粉丝涨到了几万', '在一家培训机构教小孩子画画', '开了一家花店', '去一家健身房当了教练', '跟着朋友做婚礼策划，一到周末就忙'];

// ===== 一条线：高考完那个夏天定下 =====
/** 按孩子的性子、和你亲不亲、小时候你怎么待 Ta、家里的钱，按种子挑一条（不耗随机数）。兄弟姐妹走过的那条，再挑中的机会很小 */
function pickLine(k: Kid): Line {
  const out = kidOut(k), grit = kidGrit(k), cl = kidClose(k), lb = (k.awayY || 0) >= 4, col = isCol(k), rich = S.q >= 3 || liquidBalance() > placeInc() * 3;
  const taken = new Set(S.fam.kids.filter(x => x !== k && x.ln).map(x => x.ln));
  const w: [Line, number][] = [
    ['steady', 2.4],
    ['major', col ? 0.9 : 0],
    ['gone', out >= 0.55 ? 0.9 + (cl < 55 ? 0.5 : 0) + (lb ? 0.6 : 0) : 0],
    ['single', 0.75 + (S.loc.kind === 'big' ? 0.35 : 0)],
    ['div', 0.85],
    ['idle', (!col || !ben(k)) && grit < 0.45 && out < 0.7 ? 0.8 + (rich ? 0.4 : 0) : 0],
    ['biz', grit >= 0.45 ? 0.55 + (rich ? 0.3 : 0) + (out >= 0.4 ? 0.15 : 0) : 0],
    ['feud', (cl < 62 || lb) && grit >= 0.35 ? 0.7 + (lb ? 0.6 : 0) + (cl < 45 ? 0.5 : 0) : 0],
    ['civil', out < 0.5 ? 0.85 + (S.job === 'civil' || S.job === 'teacher' ? 0.4 : 0) : 0],
  ];
  return seedPick('kLn' + k.name, w.map(([l, x]) => [l, taken.has(l) ? x * (l === 'steady' ? 0.5 : 0.1) : x]));
}

// ===== 落脚 =====
/** 毕业那年（没读大学的十九岁）定下孩子在哪座城市过日子（按种子，不耗随机数）。在外面读书的多半留在那边；
 *  和你亲的、本来就不想走的回到身边；回来考公、在家待着的回来；去了远方不回来的不回来 */
function settle(k: Kid) {
  const out = kidOut(k), cl = clamp((kidClose(k) - 60) / 30, -1, 1);
  let home = ({ near: 0.66, mid: 0.32, far: 0.25, abroad: 0.1 } as Record<string, number>)[k.go || ''] ?? 0.42;
  home += 0.3 * (0.5 - out) + 0.12 * cl - ((k.awayY || 0) >= 4 ? 0.12 : 0);
  if (k.ln === 'civil' || k.ln === 'idle') home = 1;
  if (k.ln === 'gone') home = 0;
  const lv = !isCol(k) ? '' : ben(k) ? '本科' : '大专';
  let city = S.loc.city, p: string | undefined = S.loc.p, land: string | undefined;
  if (roll(k, 'set') < home) { /* 回到你身边 */ }
  else if (k.go === 'abroad' && (roll(k, 'ab') < 0.75 || k.ln === 'gone')) { city = k.gc || abroadOf(k)[1]; land = k.gl || abroadOf(k)[0]; p = undefined; }
  else if (k.gc && k.go !== 'near' && k.go !== 'abroad' && roll(k, 'stay') < 0.75) { city = k.gc; p = provOf(city); }
  else if (out >= 0.72 || !midCity(k, lv)) { city = farCity(k, lv); p = provOf(city); }
  else { city = midCity(k, lv); p = provOf(city); }
  k.city = city; k.cp = p; k.set = nowM();
  if (land) { k.abroad = 1; k.land = land; k.dist = 'abroad'; } else { k.abroad = undefined; k.dist = distOf(city, p); }
  k.tie = (k.tie || 0) + (k.dist === 'here' ? 3 : k.dist === 'far' ? -2 : k.dist === 'abroad' ? -4 : 0);
  if (k.ex) return; // 跟着对方长大的：知道 Ta 在哪儿就够了，不写
  if (k.ln === 'idle') { k.idle = S.age; k.live = 1; }
  log(gradLine(k), 'ev');
}
/** 毕业那一句：去了哪儿、做什么、以后多久回来一趟。回来考公的、在家待着的、学了不喜欢的专业的，各说各的 */
function gradLine(k: Kid) {
  const t = ta(k), c = cityW(k), col = isCol(k), home = k.dist === 'here', same = !!k.gc && k.gc === k.city, L = k.ln;
  const wait = L === 'idle' || L === 'civil'; // 还没去上班
  const lead = !col ? sayK('g0Lead', k, [`高考完的第二年，${k.name}${home ? '留在了家里' : `跟着同学去了${c}`}`, `${k.name}没再读书，${home ? (wait ? '在家里待着' : `就在${c}找了活干`) : `一个人去了${c}`}`, `${k.name}出去工作了，${home ? `没走远，就在${c}` : `去的是${c}`}`])
    : home ? (k.go === 'near' || !k.go ? sayK('gLeadH', k, [`${k.name}毕业了，回了家`, `${k.name}毕业了，没往外走`, wait ? `${k.name}毕业了，搬回了家里` : `${k.name}毕业了，就在${c}找了工作`]) : sayK('gLeadB', k, [`${k.name}毕业以后回到了${c}`, `在外面读了几年书，${k.name}还是回来了`, `${k.name}毕业了，从${k.gc}回到了${c}`]))
    : k.abroad ? sayK('gLeadA', k, [`${k.name}毕业以后留在了${k.land}`, `${k.name}在${k.land}读完了书，没回来`, `${k.name}毕业了，在${c}找到了工作`])
    : same ? sayK('gLeadS', k, [`${k.name}毕业以后留在了${c}`, `${k.name}毕业了，没回来，留在了${c}`, `${k.name}在${c}读完了书，就在那边找了工作`])
    : sayK('gLeadG', k, [`${k.name}毕业以后去了${c}`, `${k.name}毕业了，一个人去了${c}`, `${k.name}毕业了，跟着同学去了${c}闯`]);
  const job = L === 'idle' ? (col ? sayK('gIdle', k, ['投了几份简历，都没下文，就在家里待着', '说先歇一阵再找工作。这一歇，就没了下文', `说要考研，书买了一摞，${t}一页也没翻`]) : sayK('gIdle0', k, ['说出去打工太累', '在厂里干了两个月，嫌累，回来了', '天天在家打游戏，说是在想以后干什么']))
    : L === 'civil' ? sayK('gCiv', k, [`说要考公务员，每天早上七点准时去图书馆`, `报了一个考公的培训班，一万多块，${t}说考不上再去找工作`, `在家复习考公务员，书桌上贴着一张倒计时`])
    : L === 'major' && col ? `${t}学的是${mjOf(k)}，可一天也没干过这一行：${seedPick('kOther' + k.name, OTHER.map(f => [f, 1]))}`
    : k.abroad ? sayK('gJobA', k, ['在一家公司做数据分析', '在一家华人开的公司上班', '读完书又读了一个硕士，在学校里做研究', '在一家咨询公司上班，天天加班']) : jobOf(k);
  const tail = home ? (wait ? '' : sayK('gTailH', k, ['每个周末回来吃饭，进门先打开冰箱。', `住回了家里。早上你做好早饭，${t}咬着包子就出了门。`, `租了个离单位近的房子，说想自己住。你嘴上说好，第一个月就去打扫了三回。`, `住在单位宿舍，一个星期回来一两趟，走的时候拎走一袋你包的饺子。`]))
    : k.dist === 'near' ? sayK('gTailN', k, ['坐高铁一个多钟头。节假日回来，走的时候后备箱塞得满满的。', '离家两三个钟头的车程。逢年过节回来，平时就在家里的群里发个红包。', `你算了算，开车三个钟头，想去随时能去。${t}说你别老来。`])
    : k.dist === 'abroad' ? sayK('gTailA', k, [`视频里，${t}身后是一扇大窗户，外面在下雨。你说「挺好」。挂了电话，你一个人坐了很久。`, `${t}说先干几年再说。你知道「先干几年」是什么意思。`, `${t}的房间你没动，床单换了一回，又铺回原来那一床。`])
    : sayK('gTailF', k, [`你去看过一次：${t}和人合租，房间只放得下一张床和一张桌子。${t}说挺好，你没说什么，回来的路上一直在算那边的房价。`, `${t}打电话回来说不回去了。你说「挺好」，挂了电话，在阳台上站了很久。`,
      '一年回来两趟，春节一趟，国庆一趟。每次走，你都送到车站。', `过年回来一趟，住不了几天又走了。走的那天，你往${t}箱子里塞了两罐辣酱。`]);
  return `${lead}${L === 'major' && col ? '。' : '，'}${job}。${tail}`;
}

// ===== 每个月开始时（mid.ts 的 midMonth 最先调用） =====
export function grownMonth() {
  const ks = grown(); if (!ks.length) return;
  const now = nowM(), cm = calMonth();
  for (const k of ks) {
    // 高考完的那个夏天：定下这个孩子的一条线（复读的那一年等再考完）
    if (!k.ln && k.path && k.rt !== 1 && cm >= 7) { k.ln = pickLine(k); k.lnS = 0; }
    if (!k.ln) continue;
    // 落脚：读大学的毕业那年六月（k.uni 是交到第几个月），没读的十九岁
    if (k.set == null && (k.uni != null ? now >= k.uni - 3 : !isCol(k) || k.ex ? k.age >= 19 : false)) { settle(k); startLine(k); }
    // 和你吵翻了还没和好的孩子要结婚：不来问你婚房的事
    if (k.wed === 1 && k.feud != null && k.mend == null) quietWed(k);
    if (k.set != null && !k.ex && k.lnS! < 99 && k.lnM != null && now >= k.lnM && !k.ask) step(k);
    // 一年的开销：在家待着的、你给租的房
    if (cm === 1) {
      if (k.idle != null && k.live === 1) { const x = r1000(placeInc() * 0.25); changeMoney(-x); noteMoney(`养着在家的${k.name}`, -x); }
      if (k.rent && now < k.rent.until) { changeMoney(-k.rent.y); noteMoney(`给${k.name}租的房`, -k.rent.y); }
    }
  }
  // 在大学里：学了不喜欢的专业的，打电话回来
  for (const k of ks) if (k.ln === 'major' && k.uni != null && k.set == null && k.age >= 20 && !S.done['kMjCall' + k.name]) {
    S.done['kMjCall' + k.name] = S.age;
    log(sayK('mjCall', k, [`${k.name}打电话回来，说学的${mjOf(k)}一点意思也没有，上课全在睡觉。你说熬一熬就毕业了。`, `${k.name}放寒假回来，说想转专业，${mjOf(k)}${ta(k)}一天也不想学了。学校不让转，${ta(k)}在屋里闷了好几天。`,
      `${k.name}说当初填${mjOf(k)}是听了你的。你说那时候都说这个好找工作，${ta(k)}没接话。`]), 'ev');
  }
}
/** 落脚以后，那条线的第一步在哪个月 */
function startLine(k: Kid) {
  const L = k.ln;
  k.lnS = 1;
  k.lnM = L === 'steady' ? atAge(k, 's1', 27, 31) : L === 'major' ? atAge(k, 'm1', 30, 34) : L === 'gone' ? atAge(k, 'g1', 25, 28) : L === 'single' ? atAge(k, 'n1', 29, 32)
    : L === 'div' ? atAge(k, 'd1', 26, 34) : L === 'idle' ? after(k, 'i1', 18, 30) : L === 'biz' ? atAge(k, 'b1', 26, 31) : L === 'feud' ? atAge(k, 'f1', 25, 33) : after(k, 'c1', 10, 22);
  if (k.lnM < nowM()) k.lnM = nowM() + 6;
}
const done = (k: Kid) => { k.lnS = 99; k.lnM = undefined; };
const tie = (k: Kid, x: number) => { k.tie = (k.tie || 0) + x; k.close = clamp(kidClose(k) + x, 0, 100); };
/** 那条线的下一步 */
function step(k: Kid) {
  const t = ta(k), c = cityW(k), s = k.lnS!, p = pt();
  switch (k.ln) {
    case 'steady': {
      // 一件过日子的事：买房、升职、换工作（按在哪、成没成家挑一句）
      log(sayK('st1', k, [[here(k) && !!k.married, `${k.name}在你家附近的小区买了房，首付是小两口自己攒的。装修那几个月，你天天过去盯着。`], [here(k) && !k.married, `${k.name}自己攒钱付了首付，在城东买了一套小两居。拿到钥匙那天，${t}先带你去看了一圈。`], [!here(k) && !k.abroad, `${k.name}在${c}贷款买了一套小房子，六十几平，在五环外。${t}发来一段视频，一间一间地拍给你看。`],
        [isCol(k), `${k.name}升了职，管着七八个人。电话里${t}说话的口气，越来越像个领导。`], [isCol(k), `${k.name}跳了一回槽，工资涨了一截。${t}说新单位食堂不行，别的都好。`],
        // 没读大学的：攒钱、换活、自己干
        [!isCol(k), `${k.name}换了好几份活，现在在一家物流公司开货车，一个月能挣一万出头。${t}说比坐办公室的同学挣得还多。`], [!isCol(k), `${k.name}攒钱买了一辆二手车，过年开回来的。在${S.loc.kind === 'rural' ? '村口' : '楼下'}停了半天，才进门。`],
        [!isCol(k), `${k.name}从学徒干起，后来自己盘了个小门面。开张那天，${t}给你打视频，身后的招牌上挂着红绸子。`], [!!k.married, `${k.name}两口子吵了一架，${t}半夜打电话给你。你听了半天，最后说：「过日子都这样。」`], [k.abroad, `${k.name}在${c}考下了驾照，买了一辆二手车。视频里${t}坐在驾驶座上，笑得跟个孩子似的。`]]), 'ev');
      eff({ h: 1 }); return done(k);
    }
    case 'major': {
      log(sayK('mj1', k, [`过年吃饭的时候，${k.name}说起当年学的${mjOf(k)}，说要是重来一次，打死也不学了。一桌人都笑了，你没笑。`, `${k.name}收拾旧东西，翻出一摞${mjOf(k)}的课本，问你要不要卖废品。你说留着吧。`,
        `有人问${k.name}学的什么，${t}说：「${mjOf(k)}。不过早就不干了。」说得很轻松。`]), 'ev');
      return done(k);
    }
    case 'gone': {
      if (s === 1) {
        if (cm() > 2) { k.lnM = nowM() + (13 - cm()); return; } // 等到过年
        log(sayK('gn1', k, [`过年${k.name}说不回来了，公司要值班。年夜饭${we()}照样做了一桌，${t}的碗筷你也摆上了。`, `${k.name}说今年过年不回来，和朋友去${k.abroad ? '海边' : '云南'}玩。你在电话里说「去吧」，挂了电话，把买好的年货又放回了柜子里。`,
          `腊月二十八，${k.name}打电话说抢不到票了。你说那就别回了，路上挤。说完你自己先挂了电话。`]), 'ev');
        tie(k, -3); eff({ h: -2 }); k.lnS = 2; k.lnM = atAge(k, 'g2', 31, 35); return;
      }
      log(sayK('gn2', k, [`${k.name}在${c}${k.abroad ? '买了房子' : '买了房，落了户'}。你去住了半个月，那边的菜吃不惯，话也说不上。回来的路上你就知道了：${t}是不会回来了。`, `${k.name}在电话里说，以后就在${c}了。你说好。那天晚上你把${t}小时候的奖状翻出来，一张一张看了很久。`,
        `一年到头，${k.name}打回来的电话，你一只手数得过来。每次都是「挺好的」「忙」「你们注意身体」。`]), 'ev');
      tie(k, -4); eff({ h: -2 }); return done(k);
    }
    case 'single': {
      if (k.married) return done(k); // 已经结了（当年说的不算了）
      if (s === 1) {
        k.single = S.age;
        // 催不催：家里是农村的、性子不爱冒险的，多半要催；随和、敢闯的随孩子去
        const push = S.home.kind === 'rural' ? pz('r') < 0.3 : pz('a') < 0 && pz('r') < 0.2;
        log(push ? sayK('sg1p', k, [`${k.name}三十了。过年你又提了一回相亲，${t}放下筷子说：「我不打算结婚了。」那顿饭谁也没再说话。`, `你托人给${k.name}介绍了一个，${t}去见了一面就回来了，跟你说以后别再介绍了：「我一个人挺好。」你们吵了一架。`,
          `亲戚问起${k.name}什么时候结婚，你说快了。${t}当着一桌人说：「不结。」你脸上挂不住，好几个月没给${t}打电话。`,
          `你偷偷把${k.name}的照片挂到了公园的相亲角。${t}知道了，在电话里跟你吵了一个钟头，最后说：「我不结婚，这事没得商量。」`, `${k.name}过年回来，你一提相亲，${t}初二就走了，说单位有事。后来${t}才跟你说实话：不打算结婚了。`])
          : sayK('sg1', k, [`${k.name}跟你说，不打算结婚了。你想了一晚上，第二天给${t}发了一句：「你自己过得好就行。」`, `${k.name}三十了，还是一个人。${t}说不想将就。你没再催，只是逢年过节，亲戚问起来，你替${t}挡着。`,
            `${k.name}说一个人过挺好的，房子、车都是自己挣的。你嘴上说「随你」，转身问${p ? p.name : '自己'}：「以后谁照顾${t}？」`]), 'ev');
        tie(k, push ? -6 : 3); k.lnS = 2; k.lnM = atAge(k, 'n2', 38, 42); return;
      }
      log(sayK('sg2', k, [`${k.name}一个人过了这些年，养了一只猫，周末去爬山。你去${t}那儿住了几天，屋里收拾得比你家还干净。`, `${k.name}四十了，一个人。过年回来，${t}给你买了一台按摩椅，说：「我没孩子，就孝敬你。」`,
        `${k.name}说给自己买了一份养老保险，受益人写的是你。你说：「我比你老。」${t}笑了。`]), 'ev');
      tie(k, 2); return done(k);
    }
    case 'div': {
      if (!k.married || k.wedA == null) { if (k.age >= 42) return done(k); k.lnM = nowM() + 12; return; } // 还没结婚：等
      if (s === 1) {
        if (S.age - k.wedA < 3 + Math.floor(roll(k, 'd2') * 6)) { k.lnM = nowM() + 12; return; }
        // 你正住在孩子家、帮着带孙辈：这几年小两口不散（等你回来再说；孩子过了五十就不写了）
        if (S.flags.oldLive === 'kid' || S.flags.grandHelp) { if (k.age >= 50) return done(k); k.lnM = nowM() + 12; return; }
        k.div = S.age; k.married = undefined;
        // 有孩子、就在附近、和你不生分的：带着孩子要回来住，问你（kidback）
        if ((k.gk || 0) > 0 && (k.dist === 'here' || k.dist === 'near') && kidClose(k) >= 35 && !S.flags.oldLive && !S.flags.grandHelp && S.indep) { k.ask = 'back'; k.lnS = 2; return; }
        major(sayK('dv1', k, [`${k.name}离婚了。${t}在电话里说得很平静，像在说别人的事。你挂了电话，在沙发上坐到半夜。`, `${k.name}离婚了，结婚${S.age - k.wedA}年。${(k.gk || 0) > 0 ? `孩子跟了${k.sex === 'M' ? '妈妈' : '爸爸'}，${t}一个月去看一次。` : '没有孩子，分得倒也干脆。'}你问为什么，${t}说：「过不到一块儿。」`,
          `${k.name}离婚了。办完手续那天，${t}回家吃了顿饭，吃完就走了，一句也没提。你收拾碗的时候，发现${t}的那碗饭没动几口。`]), 'loss');
        eff({ h: -4 }); k.lnS = 3; k.lnM = after(k, 'd3', 30, 72); return;
      }
      // 再婚（一半上下）：不再问婚房，一家人吃顿饭
      if (roll(k, 'remar') < 0.45 && k.age <= 50) {
        k.married = 1;
        log(sayK('dv3', k, [`${k.name}再婚了。没办酒席，两家人在饭店吃了顿饭。对方话不多，给你夹了好几回菜。`, `${k.name}又结婚了，对方也是离过婚的。领证那天${t}给你发了张照片，两个人都笑得有点拘谨。`, `${k.name}带了个人回家吃饭，说是要一起过日子了。你多炒了两个菜。`]), 'good');
        eff({ h: 3 }); tie(k, 2);
      }
      if (k.live === 2) { k.live = undefined; log(`${k.name}带着孩子搬出去住了。家里一下子安静了，你把${t}睡过的那张床收拾出来，又空着了。`, 'ev'); }
      return done(k);
    }
    case 'idle': {
      if (k.idle == null) return done(k);
      if (s === 1) { k.ask = 'idle'; k.lnS = 2; return; }
      // 由着 Ta 的：过了几年，自己出去了，或者还在家
      if (roll(k, 'i3') < 0.6) { k.idle = undefined; k.live = undefined; log(sayK('id3', k, [`${k.name}三十岁那年，自己出去找了份工作，在超市做理货。第一个月发了工资，给你买了一双鞋。`, `${k.name}跟着一个同学去学了做蛋糕，后来在小区门口租了个门面。你每天下午过去帮着看一会儿店。`, `${k.name}考了个证，进了一家物业公司。上班那天早上，${t}起得比你还早。`]), 'good'); tie(k, 3); }
      else log(sayK('id3n', k, [`${k.name}还是在家里。你和${p ? p.name : '自己'}商量过，以后这套房子，就留给${t}住。`, `楼下的邻居问起${k.name}在哪儿上班，你说在家里帮忙。说完，你自己都不信。`]), 'ev');
      return done(k);
    }
    case 'biz': {
      if (s === 1) { if (k.abroad || !S.indep) return done(k); k.ask = 'money'; k.lnS = 2; return; }
      return bizResult(k);
    }
    case 'feud': {
      if (s === 1) {
        const lb = (k.awayY || 0) >= 4, help = (k.help || 0) < 0;
        major(lb ? sayK('fd1l', k, [`为了一点小事，你和${k.name}吵了起来。吵到最后，${t}红着眼睛说：「我小时候你们在哪儿？现在来管我？」你一句话也说不出来。`, `你说了${k.name}几句，${t}摔了门：「我是${gw()}带大的，你没资格说我。」那以后，${t}的电话一个也没接。`])
          : help ? sayK('fd1h', k, [`又说起当年婚房的事，${k.name}说：「别人家爸妈是怎么帮的，你们是怎么帮的？」话说到这份上，谁也收不回来了。那以后，${t}很少再回来。`, `${k.name}买房差一笔首付，开口找你借，你没借。${t}在电话里说了一句「我知道了」，就挂了。之后一年多，${t}没再打来。`])
          : sayK('fd1', k, [`${k.name}要辞职去${k.dist === 'here' ? '外地' : '更远的地方'}，你不同意，两个人在电话里吵了起来。${t}说：「我的事不用你管。」那以后，${t}把你的微信设成了不让看朋友圈。`,
            `你看不上${k.name}找的那个人，话说重了。${t}说：「那你就当没我这个孩子。」那以后，${t}过年没再回来。`, `一顿饭吃到一半，你和${k.name}为了钱的事吵翻了。${t}摔门走的时候说：「你这辈子就知道管我。」你们有好几年没说过话。`]), 'loss');
        k.feud = S.age; tie(k, -22); eff({ h: -6 });
        k.lnS = 2; k.lnM = after(k, 'f2', 48, 144); return;
      }
      // 和好（六成多）：你病了、孙辈出生、过年。没和好的，就一直这样
      if (roll(k, 'mend') < 0.65) {
        k.mend = S.age;
        const sick = S.st.hl < 55 || !!S.flags.ill;
        log(sick ? sayK('fd2s', k, [`你住院的第三天，${k.name}来了，在病房门口站了好一会儿才进来。${t}给你削了一个苹果，谁也没提当年的事。`, `听说你病了，${k.name}连夜赶了回来。${t}坐在床边，说了一句「${ma()}，我错了」。你说：「我也有不对。」`])
          : sayK('fd2', k, [`那年除夕，门铃响了，是${k.name}。${t}拎着两箱水果站在门口，叫了一声「${ma()}」。你转身进厨房，又多下了一盘饺子。`, `${k.name}打来电话，说孩子想见见${S.sex === 'M' ? '爷爷' : '奶奶'}。你在电话这头，半天说不出话来。几年没说话，就这么过去了。`,
            `${k.name}发来一条长长的消息，说这几年想了很多。你戴着老花镜看了三遍，回了一句：「回家吃饭吧。」`]), 'good');
        tie(k, 15); eff({ h: 5 });
      }
      return done(k);
    }
    case 'civil': {
      if (roll(k, 'c2') < 0.75) { k.idle = undefined; log(sayK('cv2', k, [`${k.name}考上了，在${k.city === S.loc.city && S.loc.kind === 'rural' ? '县里' : '区里'}的税务局上班。录取名单出来那天，你截了图，在家里的群里发了三遍。`, `考了两回，${k.name}考上了街道办。第一天上班，${t}穿着你给买的那件白衬衫。`, `${k.name}考进了一家事业单位，离家骑车十分钟。${t}说这辈子就这样了，你说这样挺好。`]), 'good'); tie(k, 3); eff({ h: 3 }); }
      else log(sayK('cv2n', k, [`${k.name}考了三年公务员，最好的一回差了一分半。最后进了一家国企，${t}说也行。`, `${k.name}考公考了三回都没上，后来去了一家银行。那摞复习资料，${t}一直没舍得扔。`]), 'ev');
      return done(k);
    }
  }
}
const cm = () => calMonth();
const gw = () => S.sex === 'M' ? '爷爷奶奶' : '外公外婆';
/** 和你吵翻了还没和好的孩子结婚：你是从别人那儿听说的 */
function quietWed(k: Kid) {
  k.wed = 0; k.married = 1; k.wedA = S.age; k.help = 0;
  major(sayK('fdWed', k, [`${k.name}结婚了。你是从亲戚那儿听说的，婚礼没请你。那天你一个人在家，把电视开得很大。`, `${k.name}结婚了，没告诉你。你是在别人的朋友圈里看到的照片：${k.sex === 'M' ? '他站在穿婚纱的新娘旁边' : '她穿着婚纱'}，笑得很开心。`]), 'loss');
  eff({ h: -4 });
}
/** 创业的结果（两三年以后）：撑下去的几率就是你选的那一项上画的 */
function bizResult(k: Kid) {
  const B = k.biz; if (!B || B.res === 'drop') return done(k);
  const t = ta(k), y = Math.max(2, S.age - B.at), ok = roll(k, 'bizR') < B.p;
  B.res = ok ? 'ok' : 'bust';
  if (ok) {
    log(sayK('bzOk', k, [`${k.name}的${B.what}开了${y}年，做起来了，又雇了几个人。${B.give ? `当年你拿的那${wan(B.give)}，${t}说算你入股，年底给你转了一笔分红。` : `${t}说当年你不给钱是对的，逼着${t}一分一分地省。`}`,
      `${k.name}那个${B.what}，熬过了头两年，现在算是站住了。${t}回来过年，给每个亲戚都包了红包。${B.give ? '你给的那笔钱，' + t + '一年一年还清了。' : ''}`]), 'good');
    if (B.give) changeMoney(r1000(B.give * 0.6));
    tie(k, 4); eff({ h: 4 });
  } else {
    major(B.give ? sayK('bzBust', k, [`${k.name}的${B.what}撑了${y}年，还是关了。你给的${wan(B.give)}，连同${t}自己攒的，都赔了进去。${t}回来那天瘦了一圈，坐在饭桌边一句话不说。你给${t}盛了一碗饭。`,
      `${k.name}的${B.what}倒了。${t}在电话里一直说对不起，说那${wan(B.give)}一定还你。你说：「人没事就好。」挂了电话，你算了算，那是你攒了好些年的钱。`])
      : sayK('bzBust0', k, [`${k.name}的${B.what}撑了${y}年，还是关了。${t}背着十几万的债，在${cityW(k)}一边上班一边还。你知道了，偷偷给${t}转了一笔钱，${t}又转了回来。`, `${k.name}的${B.what}倒了，借的钱一时还不上。${t}没找你开口，你是从别人那儿听说的。`]), 'loss');
    eff({ h: -5 }); tie(k, B.give ? 2 : -2);
  }
  return done(k);
}

// ===== 抉择 =====
/** 这个月该问的：孩子创业要钱、离了婚要回来住、在家待了好几年 */
export function grownDecisions(): string[] {
  if (!S.indep) return [];
  const d: string[] = [];
  for (const k of kidsAlive()) {
    if (k.ask === 'money') d.push('kidmoney');
    else if (k.ask === 'back') d.push('kidback');
    else if (k.ask === 'idle') d.push('kididle');
  }
  return [...new Set(d)];
}
const askKid = (w: Kid['ask']) => kidsAlive().find(k => k.ask === w);
function pickBy(sc: Record<string, number>) { let best = '', v = -Infinity; for (const k in sc) if (sc[k] > v) { v = sc[k]; best = k; } return best; }
/** 按处境定下的那一项权重为 1，别的为 0：自动的人生选它，不抽签 */
const byDef = (ch: any[], sc: Record<string, number>) => { const def = pickBy(Object.fromEntries(ch.filter(c => !c.off).map(c => [c.k, sc[c.k] ?? -9]))); for (const c of ch) c.w = c.k === def ? 1 : 0; return ch; };
// 创业做什么：在大城市的、在身边的、在国外的
const BIZ = ['奶茶店', '做短视频的工作室', '网店，卖老家的特产', '民宿', '健身房', '小饭馆', '宠物店'];
// 撑下去的几率（估计）：本钱给足的高一点，自己去借网贷的低一点
const BIZ_P = 0.4;

export const GROWN_DEC = {
  kidmoney: {
    fork: true,
    build: () => {
      const k = askKid('money'); if (!k) return null;
      const t = ta(k), what = k.biz?.what || seedPick('kBiz' + k.name, BIZ.map(x => [x, 1]));
      const need = k.biz?.need || r1000(placeInc() * (1.2 + roll(k, 'bizN') * 1.8)), cash = Math.max(0, liquidBalance());
      const inh = S.inheritedHomes?.[0], hv = inh ? r1000(inh.v * 0.95) : S.house ? r1000(S.house.v * 0.95) : 0;
      const half = r1000(need * 0.35);
      const ch: any[] = [
        { k: 'all', label: `差的都给${t}`, sub: `${wan(need)} · ${cash >= need ? `手上的钱剩约${wan(cash - need)}` : '手上的钱不够'}`, off: cash < need, p: Math.min(0.9, BIZ_P + 0.12) },
        ...(cash < need && hv > need ? [{ k: 'sell', label: inh ? `把${inh.city}的老房子卖了，给${t}凑上` : `把房子卖了，给${t}凑上`, sub: `房子约${wan(hv)}${inh ? '' : ' · 以后租房住'}`, p: Math.min(0.9, BIZ_P + 0.12) }] : []),
        { k: 'part', label: '给一部分，剩下的让' + t + '自己想办法', sub: `${wan(half)}`, off: cash < half, p: BIZ_P },
        { k: 'no', label: `不给，劝${t}别辞职`, sub: kidGrit(k) >= 0.7 ? `${t}多半自己去借` : `${t}多半就不干了` },
      ];
      const cl = (kidClose(k) - 60) / 30, rich = cash >= need * 2.5;
      byDef(ch, {
        all: 0.6 + (rich ? 0.8 : 0) + (cash >= need * 6 ? 0.6 : 0) + 0.4 * cl + 0.2 * pz('r') - 0.2 * pz('n'),
        sell: 0.1 + (cl > 0.5 && !!inh ? 0.6 : 0) - 0.3 * pz('n'),
        part: 0.9 + (cash >= half * 2 ? 0.2 : -0.4) + 0.2 * pz('a'),
        no: 0.7 + (cash < half * 2 ? 0.6 : 0) + 0.3 * pz('n') - 0.3 * cl,
      });
      const lead = seedSay('kmLead' + k.name, [`${k.name}想辞了工作，和朋友合伙开一家${what}。${t}把账算给你听：本钱要不少，自己攒的那点不够，还差${wan(need)}。`,
        `${k.name}周末回来，吃完饭没走，坐在沙发上跟你说想出来单干，开一家${what}。说了半天，最后才说出口：还差${wan(need)}。`,
        `${k.name}打来电话，说看好了一个门面，想开一家${what}。${t}说得很兴奋，说到钱的时候，声音低了下去：还差${wan(need)}。`]);
      return { title: '孩子要创业', body: `${lead}${pt() ? `${pt().name}没说话，看着你。` : ''}`, choices: ch, ctx: { kid: k.name, need, half, what, hv } };
    },
    apply: (key: string, c: any) => {
      const k = kidsAlive().find(x => x.name === c.kid); if (!k) return null;
      const t = ta(k); k.ask = undefined;
      // 时间线上只有这一句（弹窗里的那段话不进时间线）：先说是什么事
      const why = seedSay('kmWhy' + k.name, [`${k.name}想辞了工作开一家${c.what}，还差${wan(c.need)}。`, `${k.name}要出来单干，开一家${c.what}，本钱还差${wan(c.need)}。`]);
      const p = key === 'no' ? BIZ_P - 0.15 : key === 'part' ? BIZ_P : Math.min(0.9, BIZ_P + 0.12);
      const go = key !== 'no' || kidGrit(k) >= 0.7;
      let give = 0, sold = '', old = false;
      if (key === 'all') give = c.need;
      else if (key === 'part') give = c.half;
      else if (key === 'sell') { old = !!S.inheritedHomes?.length; if (old) { sold = S.inheritedHomes[0].city; sellInherited(0); } else { sold = S.house?.city || ''; sellHouse(0.95); } give = c.need; }
      if (give) { changeMoney(-give); noteMoney(`给${k.name}创业`, -give); }
      k.biz = { need: c.need, give, k: key, p, at: S.age, what: c.what, ...(go ? {} : { res: 'drop' as const }) };
      k.lnM = after(k, 'b2', 24, 40);
      if (!go) { tie(k, -4); k.lnS = 99; return { t: why + seedSay('kmNo' + k.name, [`你劝${k.name}别辞职，说现在生意不好做。${t}听完没吭声，第二天照常去上班了。那以后，${t}再没提过这件事。`, `你说不行。${k.name}说「知道了」，就回了自己屋。过了好几年，${t}有一回喝多了，说当年要是开成了……后面的话没说完。`]), small: 1 }; }
      if (key === 'no') { tie(k, -6); return { t: why + `你没给钱。${k.name}还是辞了职，从网上借了一笔，${c.what}照样开了起来。开张那天，${t}没叫你。`, small: 1 }; }
      tie(k, key === 'part' ? 2 : 6); eff({ h: key === 'sell' ? -3 : 0 });
      if (key === 'sell') return why + `你把${sold}的${old ? '老房子' : '房子'}卖了，钱打给了${k.name}。签完字那天，你在那间屋里站了很久。${k.name}的${c.what}开张，第一个请的是你。`;
      return key === 'all' ? why + seedSay('kmAll' + k.name, [`你把存折拿了出来。${k.name}的${c.what}开张那天，门口摆满了花篮，${t}拉着你在门口拍了一张照片。`, `你给${k.name}转了${wan(give)}。${t}说：「${ma()}，我一定还你。」你说：「先干好再说。」`])
        : { t: why + `你给了${k.name}${wan(give)}，剩下的${t}找同学凑上了。${c.what}开张那天，你去了，站在角落里看了一会儿。`, small: 1 };
    },
  },
  kidback: {
    fork: true,
    build: () => {
      const k = askKid('back'); if (!k) return null;
      const t = ta(k), n = (k.gk || 0) >= 2 ? '两个孩子' : '孩子', rentY = r1000(placeInc() * 0.3), own = !!S.house;
      const ch: any[] = [
        { k: 'in', label: `让${t}带着${n}搬回来住`, sub: `${own ? '家里挤一点' : '租的房子挤一点'} · 帮着带${n} · 一年多花约${wan(r1000(placeInc() * 0.25))}` },
        { k: 'rent', label: `在附近给${t}租一套房`, sub: `一年房租约${wan(rentY)}，先租三年 · 隔三岔五过去帮忙`, off: liquidBalance() < rentY },
        { k: 'no', label: `让${t}自己安排`, sub: '亲疏↓' },
      ];
      const cl = (kidClose(k) - 60) / 30;
      byDef(ch, {
        in: 0.9 + 0.6 * cl + (own ? 0.3 : -0.4) + 0.3 * pz('a') - (S.age >= 70 ? 0.4 : 0),
        rent: 0.7 + (liquidBalance() >= rentY * 4 ? 0.4 : -0.6) + 0.2 * pz('c'),
        no: 0.5 - 0.6 * cl + 0.3 * pz('r') + (S.age >= 70 ? 0.3 : 0),
      });
      const body = seedSay('kbBody' + k.name, [`${k.name}离婚了，结婚${S.age - (k.wedA ?? S.age)}年。${n}跟着${t}。${t}在电话里问，能不能先回家住一阵，等找到房子再说。`,
        `${k.name}离婚了。那天晚上${t}带着${n}站在门口，箱子还没拆。${t}说：「${ma()}，我们先在家住几天。」`,
        `${k.name}离婚了，房子归了对方。${t}带着${n}在外面租了半个月的房，终于还是开口了：能不能回家住。`]);
      return { title: '孩子离婚了', body, choices: ch, ctx: { kid: k.name, rentY, n } };
    },
    apply: (key: string, c: any) => {
      const k = kidsAlive().find(x => x.name === c.kid); if (!k) return null;
      const t = ta(k); k.ask = undefined; k.lnS = 3; k.lnM = after(k, 'd3', 30, 72);
      eff({ h: -3 });
      const dv = `${k.name}离婚了，结婚${Math.max(1, (k.div ?? S.age) - (k.wedA ?? S.age))}年。`;
      if (key === 'in') {
        k.live = 2; k.city = S.loc.city; k.cp = S.loc.p; k.dist = 'here'; tie(k, 8); eff({ so: 2 });
        return dv + seedSay('kbIn' + k.name, [`${t}带着${c.n}搬了回来。家里一下子挤了，早上卫生间要排队。晚上${c.n}趴在你腿上看动画片，你觉得挤一点也好。`, `你把${k.name}小时候的房间收拾了出来。${c.n}第一天晚上哭着要回原来的家，是你抱着哄睡的。`]);
      }
      if (key === 'rent') {
        k.rent = { y: c.rentY, until: nowM() + 36 }; k.city = S.loc.city; k.cp = S.loc.p; k.dist = 'here'; tie(k, 6);
        return dv + `你在小区对面给${t}租了一套两居室，一年${wan(c.rentY)}。每天下午你去接${c.n}放学，吃了晚饭再送回去。`;
      }
      tie(k, -8);
      return dv + `${t}想带着${c.n}回家住一阵，你说家里住不下。${k.name}说「知道了」，带着${c.n}在外面租了房子。之后好几个月，${t}没怎么回来。`;
    },
  },
  kididle: {
    fork: true,
    build: () => {
      const k = askKid('idle'); if (!k) return null;
      const t = ta(k), y = Math.max(2, S.age - (k.idle ?? S.age)), cost = r1000(placeInc() * 0.25), fee = r1000(placeInc() * 0.15), p = pt();
      const ch: any[] = [
        { k: 'job', label: `托关系给${t}找份工作`, sub: `请客送礼约${wan(fee)}`, p: 0.55 },
        { k: 'cut', label: `断了${t}的零花钱，逼${t}出去`, sub: '亲疏↓', p: 0.6 },
        { k: 'let', label: `由着${t}，再等等`, sub: `每年多养一个人，约${wan(cost)}` },
      ];
      const cl = (kidClose(k) - 60) / 30;
      byDef(ch, {
        job: 0.8 + 0.3 * pz('c') + (S.job === 'civil' || S.job === 'teacher' ? 0.3 : 0),
        cut: 0.5 + 0.4 * pz('r') - 0.4 * pz('a') - 0.3 * cl,
        let: 0.6 + (liquidBalance() > cost * 5 ? 0.4 : -0.4) + 0.3 * pz('a') + 0.2 * cl,
      });
      const body = seedSay('kiBody' + k.name, [`${k.name}在家待了${y}年了。白天睡到中午，晚上对着电脑到两三点。${p ? `${p.name}说再这样下去，人就废了。` : '你说了几回，没用。'}`,
        `${k.name}在家待到第${y}年，同学一个个都上了班，${t}连同学聚会都不去了。你给${t}的零花钱，一个月比一个月花得快。`,
        `楼下的邻居问${k.name}在哪儿上班，你支支吾吾答不上来。${t}在家待了${y}年，饭点出来吃饭，吃完就回屋。`]);
      return { title: '孩子在家待着', body, choices: ch, ctx: { kid: k.name, fee, cost } };
    },
    apply: (key: string, c: any) => {
      const k = kidsAlive().find(x => x.name === c.kid); if (!k) return null;
      const t = ta(k); k.ask = undefined;
      const y = `${k.name}在家待了${Math.max(2, S.age - (k.idle ?? S.age))}年了。`;
      if (key === 'let') { k.lnS = 3; k.lnM = atAge(k, 'i3', 30, 32); if (k.lnM < nowM()) k.lnM = after(k, 'i3b', 24, 48); eff({ h: -1 }); return { t: y + `你没再逼${t}。${t}说再想想，你说好。饭桌上，你们都不提工作的事。`, small: 1 }; }
      done(k);
      if (key === 'job') {
        changeMoney(-c.fee); noteMoney(`给${k.name}找工作`, -c.fee);
        if (chance(0.55)) { k.idle = undefined; tie(k, 2); return y + `你托了老同学，请了两顿饭，给${t}在一家单位找了个岗位。头一个月${t}天天喊累，第二个月不喊了。`; }
        eff({ h: -2 }); return y + `你托人给${t}找了份工作。干了三个月，${t}说领导针对${t}，辞了，又回到了家里。`;
      }
      tie(k, -5);
      if (chance(0.6)) { k.idle = undefined; k.live = undefined; const far = kidOut(k) >= 0.5, city = far ? farCity(k, '') : midCity(k, '') || farCity(k, ''); k.city = city; k.cp = provOf(city); k.dist = distOf(city, k.cp);
        return y + `你停了${t}的零花钱。${t}跟你大吵一架，第二天收拾了一个包就走了。半年以后打电话回来，说在${city}找了份工作，包吃包住。`; }
      return y + `你停了${t}的零花钱。${t}在朋友家住了两个月，又回来了，进门叫了一声「${ma()}」，你没说什么，去热了饭。`;
    },
  },
};

// ===== 回响（随机事件，events.ts 经 mid.ts 并进 EVENTS） =====
// 小时候被送回老家的孩子，自己当了父母：说什么也不把孩子送回去
const lbParent = () => kidsAlive().find(k => !k.ex && (k.awayY || 0) >= 4 && (k.gk || 0) > 0 && !k.feud);
export const GROWN_EVENTS: any[] = [
  { id: 'gwLb', a: [50, 85], once: 1, w: 4, c: () => !!lbParent() && S.late?.gk?.care !== 'back' && !S.flags.grandHelp, run: () => {
    const k = lbParent(), t = ta(k), y = Math.round(k.awayY || 0);
    return seedSay('gwLb', [`${k.name}的孩子满一岁，有人问要不要送回来给你带。${k.name}说不用：「我自己带。我小时候就是被送回去的。」你在电话这头，半天没说话。`,
      `${k.name}两口子再忙，也没把孩子送走。${t}说：「我在老家等了${y}年，一年就盼着过年那几天。」你听着，想起那年夏天车站的那个早上。`,
      `${k.name}给孩子换了三个保姆，就是不肯送回来。${t}说：「孩子得跟着爸妈。」你知道${t}这话是说给谁听的。`]);
  } },
];
export const GROWN_DOM: Record<string, string> = { gwLb: 'family' };
