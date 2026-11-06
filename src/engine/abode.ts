// 住在哪、和谁住、每个孩子在哪：晚年的句子只问这里。
// 原来各处各写各的条件：日常看 oldLive、grandHelp，带孙辈看 gk.same，回响看 Kid.city，离世那一幕看亲疏，
// 一局里先写「孩子就住在两站路外」，同一年又是「孩子在外地工作，一个月打一次电话」；住在孩子家，还「在孩子的朋友圈里看到」孙辈考上了大学。
// 现在三件事各只有一个答案：
// · 你和谁住（abode）：养老院 care、孩子家 kid、和老伴 pt、一个人 alone；没成年的孩子在不在家另看 kidsHome；
// · 每个孩子在哪（whereKid）：住在一起 with、同城离得近 near、同城住得远 town、外地 far、国外 abroad；
// · 孩子落脚在哪座城市（kidCity）：读大学那一问、带孙辈时定下的照着用，没定的按种子推一个（不耗随机数、不改状态，日常里也能问），
//   孩子满 22 岁、晚年每个月由 settleKids 记下来，你后来搬了家，孩子还在原来那座城市。
// 写「回来过年」「打电话」「赶回来」「来接你」「孩子们」之前，先问这里。
import type { Kid, Loc } from './types';
import { S } from './state';
import { PBY } from './data';
import { CITY } from './real.generated';
import { kidsAlive } from './family';
import { cityLoc, moveTo } from './place';
import { seedPick, seedRoll, seedSay } from './journal';

declare module './types' {
  interface Flags {
    oldWith?: string; // 晚年住在哪个孩子家（名字）：搬去和子女住的那一刻记下，以后「孩子家」「住在 Ta 家」说的都是这一位
  }
}

const close = (k: Kid) => k.close ?? 70; // 和 actions.ts 的 kidClose 一样（不引那个文件，免得模块循环）
const married = () => S.fam.married && !!S.fam.partner?.alive;

// ===== 你和谁住 =====
/** 住养老院 */
export const inCare = () => S.flags.oldLive === 'home';
/** 住在孩子家：晚年搬去和子女住（oldLive 'kid'），或者去孩子那边带孙辈、住在 Ta 家（grandHelp）。
 *  孩子就在本地、每天坐公交过去带的（late.ts 带孙辈的 gk.same），晚上回自己家，不算 */
export const atKid = () => S.flags.oldLive === 'kid' || !!S.flags.grandHelp && !S.late?.gk?.same;
/** 老伴和你住在一起：结着婚、Ta 在世、在同一座城市；去外地带孙辈、老伴一个人留在家的（gk.apart）不算 */
export const withPt = () => married() && S.fam.partner.city === S.loc.city && !(S.flags.grandHelp && S.late?.gk?.apart != null);
/** 和谁住：care 养老院、kid 孩子家、pt 和老伴（两个人过）、alone 一个人（家里可能还有没成年的孩子，见 kidsHome） */
export type Abode = 'care' | 'kid' | 'pt' | 'alone';
export const abode = (): Abode => inCare() ? 'care' : atKid() ? 'kid' : withPt() ? 'pt' : 'alone';
/** 在你家里住着的孩子：没成年、跟着你过的（离婚后跟着对方的、送回老家的不算） */
export const kidsHome = () => kidsAlive().filter(k => k.age < 18 && !k.ex && !k.away);

/** 能住进谁家：在国内、不是离婚后跟着对方长大的、成了家（结了婚，或者三十岁以上自己过）；亲疏很低的不会来接你。
 *  刚毕业、还没成家的孩子没有「Ta 家」（原来五十八岁搬进了二十五岁女儿的家） */
const hostable = (k: Kid) => k.alive && (!!k.married || k.age >= 30) && !k.ex && !k.abroad && close(k) >= 25;
/** 该住进谁家：和你在一座城市的优先，再看亲疏、谁大 */
export function pickHost(): Kid | null {
  const ks = kidsAlive().filter(hostable);
  if (!ks.length) return null;
  return ks.sort((a, b) => Number(kidCity(b) === S.loc.city) - Number(kidCity(a) === S.loc.city) || close(b) - close(a) || a.bornM - b.bornM)[0];
}
/** 你住在谁家（不在孩子家是 null；Ta 走了、你留下来帮着带孙辈的，也是 null，那个家还在） */
export function hostKid(): Kid | null {
  if (!atKid()) return null;
  const ks = kidsAlive(), n = S.flags.oldWith;
  if (n) return ks.find(k => k.name === n) || null;
  // 去孩子那边带孙辈的：住的是孙辈爸妈的家
  const g = S.late?.gk;
  if (S.flags.grandHelp && g) { const k = ks.find(x => x.name === g.of); if (k) return k; }
  return pickHost();
}
/** 搬去和孩子住（退休以后、手头紧了、晚年那一问、老伴走后）：住进 Ta 家，Ta 在别的城市就跟着搬过去。返回住进了谁家 */
export function moveInKid(pref?: Kid | null): Kid | null {
  const k = pref && hostable(pref) ? pref : pickHost();
  // 住在村里、孩子在城里的，搬进城里（同城住得远的那种）：先看清楚 Ta 在哪，再记下住进了 Ta 家
  const c = k && kidCity(k), go = !!k && (c !== S.loc.city || S.loc.kind === 'rural' && whereKid(k) === 'town');
  S.flags.oldLive = 'kid';
  if (!k) return null;
  S.flags.oldWith = k.name;
  if (go) moveTo(locOf(c));
  return k;
}
/** 从孩子家搬出来（再婚、住养老院、搬回自己的房子、孩子走了） */
export function moveOutKid() { S.flags.oldLive = S.flags.oldLive === 'kid' ? undefined : S.flags.oldLive; S.flags.grandHelp = undefined; S.flags.oldWith = undefined; }
/** 一座城市在哪个省：地级市数据里有的照着用，再找各省的城市名单，都没有的按老家算 */
function locOf(city: string): Loc {
  const p = CITY[city]?.p || Object.keys(PBY).find(id => PBY[id].cities.includes(city)) || S.home.p;
  return cityLoc(p, city);
}

// ===== 每个孩子在哪 =====
/** 孩子落脚的城市：定下了的照着用，没定的按种子推（和原来 late.ts 的 kidCity 同一套权重：在大城市、省会的一部分就在身边，读了本科的多去大城市） */
export function kidCity(k: Kid): string {
  if (k.city) return k.city;
  const big = S.loc.kind === 'big', cap = S.loc.kind === 'capital', pc = PBY[S.home.p].cities[0], here = S.loc.city;
  if ((big || cap) && seedRoll('kidHere|' + k.name) < (big ? 0.55 : 0.35)) return here;
  const p = k.path || '';
  // 地级市、县城、村里的：没读本科的有一部分留在本地（估计）
  const stay = big || cap ? 0 : p.includes('本科') ? 0 : 1.5;
  const w: [string, number][] = p.includes('本科') ? [['深圳', 3], ['上海', 2], ['北京', 2], ['杭州', 2], ['广州', 2], [pc, 3]]
    : p.includes('大专') ? [[pc, 4], ['深圳', 1], ['广州', 1], ['杭州', 1], [here, stay]] : [[pc, 2], ['深圳', 2], ['广州', 2], ['苏州', 1], [here, stay]];
  return seedPick('kidCity|' + k.name, w);
}
/** 孩子满 22 岁、成家立业以后：把落脚的城市记下来（你后来搬了家，孩子还在那座城市）。不耗随机数 */
export function settleKids() {
  for (const k of kidsAlive()) if (k.age >= 22 && !k.city) k.city = kidCity(k);
}
/** 同城的孩子离你近不近：按种子定（不耗随机数）。城里一半多住得近（隔几站路）；村里的多半在城里，住在村里、镇上的少 */
const nearBy = (k: Kid) => seedRoll('kidNear|' + k.name) < (S.loc.kind === 'rural' ? 0.3 : S.loc.kind === 'big' ? 0.4 : 0.6);
export type KidAt = 'with' | 'near' | 'town' | 'far' | 'abroad';
/** 这个孩子在哪：with 和你住在一起（你住在 Ta 家，或者 Ta 还没成年、跟着你过）、near 同城离得近、town 同城住得远（你在村里、Ta 在城里也是）、far 外地、abroad 国外 */
export function whereKid(k: Kid): KidAt {
  if (atKid() && hostKid() === k) return 'with';
  if (k.age < 18) return k.ex || k.away ? (k.ex ? 'town' : 'far') : 'with';
  if (k.abroad) return 'abroad';
  if (kidCity(k) !== S.loc.city) return 'far';
  return nearBy(k) ? 'near' : 'town';
}
/** 成年、活着、不是离婚后跟着对方长大的孩子里，在这几处的 */
export const grownAt = (...w: KidAt[]) => kidsAlive().filter(k => k.age >= 18 && !k.ex && w.includes(whereKid(k)));
/** 有成年的孩子不和你住、在外头过（「孩子回来」「寄给孩子」「等孩子回来带走」说得通） */
export const kidsOut = () => grownAt('near', 'town', 'far', 'abroad').length > 0;
/** 成年的孩子都在外地、国外（「孩子不在身边」「一年回来一趟」） */
export const kidsAllAway = () => { const g = kidsAlive().filter(k => k.age >= 18 && !k.ex); return g.length > 0 && g.every(k => whereKid(k) === 'far' || whereKid(k) === 'abroad'); };

// ===== 怎么说 =====
/** 几个孩子合起来怎么叫：两个以上「孩子们」，一个就叫名字（没有名字时「孩子」） */
export const kidsW = (ks: Kid[], name = true) => ks.length >= 2 ? '孩子们' : ks.length && name ? ks[0].name : '孩子';
/** 孩子住在哪，说成一截（接在名字后面）：「就住在两站路外」「住在城那头」「在深圳」「在伦敦」「和你住在一起」 */
export function kidWhereW(k: Kid): string {
  const w = whereKid(k), r = S.loc.kind === 'rural';
  if (w === 'with') return '和你住在一起';
  if (w === 'near') return r ? seedSay('kidNearR|' + k.name, ['就住在村里', '就在镇上']) : seedSay('kidNearW|' + k.name, ['就住在两站路外', '就住在隔壁小区', '住得不远，走路十来分钟']);
  if (w === 'town') return r ? `在${kidCity(k)}城里` : seedSay('kidTownW|' + k.name, ['住在城那头', '住在新区，坐地铁要一个钟头']);
  return `在${kidCity(k)}`;
}
/** 孩子赶来：住得远的「赶回来」、同城的「赶过来」、住在一起的不用赶 */
export const comeW = (k: Kid) => { const w = whereKid(k); return w === 'with' ? '' : w === 'near' || w === 'town' ? '赶过来' : '赶回来'; };
