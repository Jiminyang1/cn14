// 晚年：后半生真正的岔路口，和把前半生接回来的回响（见 AGENTS.md「少而重的选择」「回响」）。
// 原来 63 岁「退休以后」、78 岁「晚年」之后，时间线上几乎只剩日常片段。这里放五个一生只问一次的岔路口（每一局多半只遇到其中两三个）：
// · 带孙辈（gkcare）：第一个孙辈出生、你已经退休，孩子来问能不能帮着带。去孩子那边带 / 送回来带 / 出钱 / 不带，
//   代价是自己的身体、和老伴分开、和孩子的亲疏；几年以后孙辈上学、问起你小时候、考上大学，都回来；
// · 老伴走后（widow）：守着这个家 / 搬去和孩子住 / 回老家去 / 再找个老伴（黄昏恋：玩家自己的婚恋抉择，不问就是守着这个家）；
// · 房子留给谁（will）：两个以上成年的孩子、或者再婚的老伴和孩子，名下有房。留给儿子 / 照顾你的那个 / 平分 / 先不立，
//   孩子们的亲疏跟着变，几年以后在你面前看得出来；
// · 趁还走得动（lasttrip）：去看发小、去当年没去成的那座城市、回出生的地方，还是哪儿也不去；
// · 身后事（grave，八十岁以后）：和老伴葬在一起 / 回去葬在爸妈旁边 / 树葬，不给孩子添麻烦；
// · 谁来签字（guard，一个人过的晚年：没有老伴、没有常来往的孩子）：住院时没有家属签字，引出意定监护：托付给侄子外甥 / 老朋友 / 社区，
//   还是到时候再说。以后住院、离世那一幕里，在床边的就是这个人。
// 九十岁以后（快进的十年）留几件有分量的事：四世同堂、九十大寿、那一桌老同学就剩你了、百岁。
// 回响事件和 echoes.ts 的一样排进每年的随机事件位置（events.ts 并进 EVENTS）；抉择由 decisions.ts 并进 DEC，
// 状态触发的两个（带孙辈、老伴走后）每个月开始时由 lateMonth 判定，事件引出的三个（遗嘱、远行、身后事）由事件 soon() 排进来。
import type { Fork, Kid, Sex } from '../types';
import { S } from '../state';
import { chance, clamp, pick, ri } from '../rng';
import { eff } from '../stats';
import { wan } from '../format';
import { nowM } from '../calendar';
import { kidsAlive, sibsAlive } from '../family';
import { kidClose } from '../actions';
import { awayFromHome, placeInc, plainHome } from '../place';
import { makePartner, soon } from '../romance';
import { makeName } from '../names';
import { calYear } from '../monthly';
import { goHomeOld } from '../turns';
import { liquidBalance } from '../accounts';
import { PAL_KEPT, hill, rite, tibetan, yard } from './echoes';
import { seedPick, seedSay } from '../journal';
import { atKid, hostKid, whereKid, kidCity as cityOfKid, kidWhereW, kidsW, moveInKid, pickHost } from '../abode';
import { toyThat } from './kid';

declare module '../types' {
  interface Life { late?: Late }
  interface Kid {
    city?: string;  // 成家以后住在哪座城市（第一次用到时定下：带孙辈、遗嘱）
    tie?: number;   // 晚年的事，孩子一直记着：帮没帮着带孩子、房子留给了谁。和 help 一样加在亲疏的目标值上（actions.ts 的 closeYear）
  }
}
/** 第一个孙辈。of：是哪个孩子的孩子；care：带孙辈的抉择选了什么（go 去孩子那边、back 送回来、pay 出钱请保姆、no 不带） */
// same：孩子就在本地，每天坐公交过去带、晚上回自己家（不算和子女住，daily.ts 的 withKids）
interface GK { nick: string; sex: Sex; of: string; ofSex: Sex; bornM: number; at: number; care?: 'go' | 'back' | 'pay' | 'no'; apart?: number; done?: number; same?: number }
/** 一个人过的晚年里认识的人：搭伙吃饭的老同学（soloOld）、意定监护托付的侄子外甥（guard）。gone：走的时候你几岁 */
// call：Ta 怎么叫你（侄子外甥叫你「姑」「舅」……）；rel：Ta 是你的什么人；sib：Ta 是哪一位兄弟姐妹家的
interface Mate { name: string; sex: Sex; at: number; alive: boolean; gone?: number; call?: string; rel?: string; sib?: string }
interface Late {
  gk?: GK;
  wid?: { at: number; m: number };                         // 丧偶：几岁、出生后第几个月（这个文件第一次看到的那个月）
  alone?: { k: string; at: number; pt: string };           // 老伴走后怎么过的；pt：走了的是谁
  look?: number;                                           // 想再找个老伴：到这个月介绍一个人
  will?: { k: string; at: number; to?: string; by?: string }; // 遗嘱：怎么立的、几岁、房子给了谁、没拿到的那一位
  trip?: { k: string; at: number; place: string; pal?: string; of?: string }; // 趁还走得动：去了哪儿（stay 是没去，place 是最想去的那个地方，of 是那是哪一种）
  grave?: { k: string; at: number };                       // 身后事：葬在哪儿
  mate?: Mate;                                             // 搭伙的老同学（soloOld）
  guard?: { k: string; at: number; who?: Mate };           // 谁来签字（意定监护）：kin 侄子外甥、pal 老朋友、org 社区或养老院、none 没定
}
const late = () => (S.late ||= {});
const doneAge = (id: string) => S.done['dec_' + id];
const ta = (sex: Sex) => sex === 'M' ? '他' : '她';
const me = () => S.sex === 'M' ? '爸' : '妈';
const ptNow = () => S.fam.married && S.fam.partner?.alive ? S.fam.partner : null;
const grown = () => kidsAlive().filter(k => !k.ex && k.age >= 18);
const closest = () => grown().sort((a, b) => kidClose(b) - kidClose(a))[0];
const tie = (k: Kid, x: number) => { k.tie = (k.tie || 0) + x; k.close = clamp(kidClose(k) + x, 0, 100); };
const pal = () => S.ppl?.pal?.alive ? S.ppl.pal : null;
const rural = () => S.loc.kind === 'rural';
const NUM = ['', '一', '两', '三', '四', '五'];
const homeW = () => rural() ? '村口' : '楼下';
/** 一个人过的晚年：没有在世的老伴，也没有常来往、成了年的孩子（很少联系的不算），没和孩子住 */
// 离婚后跟着另一半长大的孩子（ex）还常来往的，也不算一个人过（原来有儿子、后来还搬去和儿子住的人，七十四岁「你说没有家属」）
const lonely = () => !ptNow() && !S.fam.dating && !atKid() && !kidsAlive().some(k => k.age >= 18 && kidClose(k) >= 25);

// ===== 孙辈 =====
const NICK: Record<Sex, string[]> = { M: ['豆豆', '乐乐', '壮壮', '小宝', '浩浩', '多多', '果果', '球球'], F: ['朵朵', '妞妞', '糖糖', '贝贝', '安安', '甜甜', '小雨', '果果'] };
const gkW = (g: GK) => g.ofSex === 'M' ? (g.sex === 'M' ? '孙子' : '孙女') : (g.sex === 'M' ? '外孙' : '外孙女');
const gpW = (g: GK) => g.ofSex === 'M' ? (S.sex === 'M' ? '爷爷' : '奶奶') : (S.sex === 'M' ? '外公' : '外婆');
const gkAge = (g: GK) => Math.floor((nowM() - g.bornM) / 12);
const gkOf = (g: GK) => kidsAlive().find(k => k.name === g.of);
/** 孩子成家以后住在哪座城市：按种子推（abode.ts 的 kidCity，日常里问到的也是这一座），问到了就记下来 */
const kidCity = (k: Kid) => (k.city ||= cityOfKid(k));

// ===== 每个月开始时（decisions.ts 的 monthDecisions 调用） =====
/** 记下晚年几件事发生的时间（第一个孙辈出生、丧偶），返回这个月该弹出的晚年抉择 */
export function lateMonth(): string[] {
  if (S.age < 50 || !S.indep) return [];
  const G = late(), d: string[] = [];
  // 第一个孙辈：family.ts 只记了个数（上个月月底出生的），这里给 Ta 一个小名，后面的回响都叫这个名字
  if ((S.flags.grandkids || 0) > 0 && !G.gk) {
    const k = S.fam.kids.find(x => (x.gk || 0) > 0);
    if (k) { const sex: Sex = chance(0.52) ? 'M' : 'F'; G.gk = { nick: pick(NICK[sex]), sex, of: k.name, ofSex: k.sex, bornM: nowM() - 1, at: S.age }; }
  }
  if (S.flags.widowed != null && G.wid?.at !== S.flags.widowed) G.wid = { at: S.flags.widowed, m: nowM() };
  if (S.fam.married || S.fam.dating) G.look = undefined; // 想再找个伴的，自己已经遇上了
  // 两个大抉择不挤在一起：离「退休以后」、离另一个至少半年
  if (gkAsk() && spaced('retireplan', 'widow')) d.push('gkcare');
  else if (widowAsk() && spaced('retireplan', 'gkcare')) d.push('widow');
  return d;
}
/** 这几个抉择最近半年里都没排过（schedule.ts 的 S.decAt：排进日程是出生后第几个月） */
const spaced = (...ids: string[]) => ids.every(id => nowM() - (S.decAt?.[id] ?? -Infinity) >= 6);
// 带孙辈：已经退休、身体还行、还没有搬去孩子那边（「退休以后」选了去带孩子的，不再问）；孙辈三岁以前问。
// 孙辈在你退休前就出生了的，「退休以后」那一次已经问过（去帮子女带孩子），这里不再问
function gkAsk() {
  const g = late().gk; if (!g || g.care || doneAge('gkcare') != null) return false;
  const k = gkOf(g); if (!k || k.ex || kidClose(k) < 25) return false; // 很少联系的孩子，不会来开这个口
  const rp = doneAge('retireplan');
  return S.job === 'retired' && (rp == null || rp < g.at) && nowM() - g.bornM <= 36 && S.age <= 75
    && !S.flags.disabled && S.st.hl > 35 && !S.flags.grandHelp && S.flags.oldLive == null;
}
// 老伴走后：五十五岁以后丧偶、还是一个人，五个月以后（丧事、七七都过了）
function widowAsk() {
  const w = late().wid; if (!w || doneAge('widow') != null) return false;
  // 只在走后的头三年里问：原来不封顶，和孩子同住的晚年，孩子先走、搬出来一个人住以后（老伴已经走了七年），又弹出「老伴走后」
  return w.at >= 55 && !S.fam.married && !S.fam.dating && !S.cand && !!S.fam.partner && !S.fam.partner.alive
    && nowM() - w.m >= 5 && nowM() - w.m <= 36 && S.flags.oldLive == null;
}
/** 晚年的岔路口最近两年里问过没有：遗嘱、远行由事件引出，别和别的岔路口挤在同一年 */
const lateBusy = () => ['gkcare', 'widow', 'will', 'lasttrip', 'grave', 'guard'].some(id => doneAge(id) != null && S.age - doneAge(id) < 2);

// ===== 遗嘱：谁有得分 =====
/** 名下的房子（自己住的，或者继承来的）：估价 */
const houseV = () => S.house ? S.house.v : S.inheritedHomes?.length ? S.inheritedHomes[0].v * S.inheritedHomes[0].share : 0;
/** 再婚的老伴：和你的孩子不是一家出来的 */
const stepPt = () => { const p = ptNow(); return p && (S.flags.widowed != null || S.flags.divorced != null) && grown().every(k => k.bornAt < (p.marriedAt ?? 0)) ? p : null; };
const canWill = () => houseV() > 0 && grown().filter(k => k.age >= 25).length >= 2 || houseV() > 0 && grown().length === 1 && !!stepPt();

// ===== 趁还走得动：能去哪儿 =====
interface Trip { k: string; label: string; sub: string; place: string; w: number }
function tripOpts(): Trip[] {
  const o: Trip[] = [], p = pal(), F = S.forks || [];
  if (p && p.close >= 30 && p.fate !== 'abroad') {
    const where = p.fate === 'home' ? S.home.city : p.city;
    if (where && where !== S.loc.city && (p.fate !== 'home' || awayFromHome())) o.push({ k: 'pal', label: `去${where}看${p.name}`, sub: `${S.age - p.at}年的朋友，好些年没见了`, place: where, w: 2 * clamp(p.close / 60, 0.5, 1.5) });
  }
  // 当年没去成的城市：「去大城市闯一闯？」选了留下（选项写的是「去某地」）
  const bc = F.find(f => f.id === 'bigcity' && !f.pick.startsWith('去'));
  const miss = bc?.alt.find(a => a.startsWith('去'))?.slice(1);
  if (miss && miss !== S.loc.city && !S.places.includes(miss)) o.push({ k: 'city', label: `去${miss}看看`, sub: `${bc.a}岁那年没去成的地方`, place: miss, w: 1.5 });
  if (awayFromHome()) o.push({ k: 'home', label: `回${S.home.city}看看`, sub: rural() || S.home.kind === 'rural' ? '村口、老屋、爸妈的坟' : '小时候的学校、爸妈的坟', place: S.home.city, w: 2 });
  // 读大学的那座城市：毕业以后没在那儿工作过、安过家的
  const U = S.flags.uni, uy = U && doneAge('gaokao') != null ? S.age - doneAge('gaokao') : null; // 高考那年走的
  if (U && U.city !== S.loc.city && U.city !== S.home.city && S.house?.city !== U.city && !S.jobs.some(j => j.city === U.city) && o.length < 3)
    o.push({ k: 'uni', label: `回${U.city}看看母校`, sub: `${uniN() === '学校' ? '' : uniN() + '，'}${uy && uy >= 10 ? `${Math.floor(uy / 10) * 10}多年没回去了` : '毕业以后就没回去过'}`, place: U.city, w: 1.2 });
  // 一个真想去的地方都没有的，不问；有的再添一个「一辈子没去过」的北京
  if (o.length && o.length < 3 && !S.places.includes('北京')) o.push({ k: 'bj', label: '去北京看一次升旗', sub: '一辈子没去过', place: '北京', w: 0.8 });
  return o;
}
/** 母校的名字：只记了「某地的一所普通本科院校」这类说法的，叫「学校」 */
const uniN = () => { const n = S.flags.uni?.name || ''; return !n || n.includes('一所') ? '学校' : n; };
const tripCost = () => Math.round(placeInc() * (ptNow() ? 0.08 : 0.05) / 100) * 100;

// ===== 晚年的抉择 =====
export const LATE_DEC = {
  gkcare: {
    fork: true,
    build: () => {
      const g = late().gk, k = g && gkOf(g); if (!k) return null;
      const city = kidCity(k), same = city === S.loc.city, t = ta(k.sex), w = gkW(g), p = ptNow();
      // 老伴还没退休的，走不开：要去就只能一个人去
      const ptStay = !!p && !same && !!p.jk && !p.retired;
      const fee = Math.round(placeInc() * 1.5 / 1e3) * 1e3; // 帮着付三年保姆钱（估计）
      const mo = nowM() - g.bornM, c = kidClose(k);
      const ch: any[] = [
        { k: 'go', label: same ? `每天去${k.name}家带${w}` : `去${city}带${w}`, sub: `和${k.name}更亲 · 累${same ? '' : ' · 离开老朋友'}${ptStay ? ` · ${p.name}还没退休，得一个人留在家` : ''}`, w: 3 * clamp(c / 70, 0.4, 1.4), tilt: { a: 0.4 } },
      ];
      // 孩子自己小时候就是在老家长大的（content/kids.ts 的 awayY）
      const lbKid = (k.awayY || 0) >= 5;
      if (!same) ch.push({ k: 'back', label: `让${k.name}把${g.nick}送回来带`, sub: `${g.nick}跟着你长大，一年见不了几次爸妈${lbKid ? ` · ${k.name}小时候就是这么过来的` : ''}`, w: rural() || S.loc.kind === 'city' ? 1.5 : 0.5, tilt: { c: 0.2 } });
      if (liquidBalance() >= fee * 1.5) ch.push({ k: 'pay', label: '出钱请个保姆', sub: `帮着付三年，约${wan(fee)}`, w: 0.8, tilt: { c: 0.2, a: -0.2 } });
      ch.push({ k: 'no', label: '不去，过自己的日子', sub: `${k.name}会有想法 · ${k.sex === 'M' ? '儿媳' : '女婿'}那边的老人去带`, w: 1.2, tilt: { a: -0.4, r: 0.2 } });
      return {
        title: '带孙辈',
        body: `${k.name}的${w}${g.nick}${mo < 12 ? `${Math.max(1, mo)}个月` : `${Math.floor(mo / 12)}岁`}了。${same ? `${k.name}也在${city}，` : `${k.name}在${city}，`}两口子都要上班。${t}打来电话，绕了半天才说：「${me()}，能不能来帮着带两年？」${c >= 75 ? '' : c < 45 ? `这是${t}这几年头一回开口求你。` : ''}`,
        fact: '全国流动老人近1800万，其中43%是为了照顾晚辈（国家卫计委《中国流动人口发展报告2016》）',
        choices: ch, ctx: { city, same, ptStay, fee },
      };
    },
    apply: (k, c) => {
      const g = late().gk, kd = gkOf(g), t = ta(kd.sex), p = ptNow(), gp = gpW(g);
      g.care = k;
      if (k === 'go') {
        S.flags.grandHelp = 1; tie(kd, 8); eff({ hl: -3, so: c.same ? -1 : -3, h: 3 });
        if (c.ptStay) g.apart = S.age;
        if (c.same) g.same = 1;
        // 同城的远近照 abode.ts（kidWhereW 说的「两站路外」「城那头」也是这一家）
        if (c.same) { const far = whereKid(kd) === 'town', r = S.loc.kind === 'rural'; return `每天早上${far ? '六点' : '七点'}出门，${far ? (r ? '坐头一班班车进城' : '坐一个钟头的地铁') : '坐四站公交'}去${kd.name}家，晚上洗完碗再回来。${g.nick}会叫的第一个人，是「${gp}」。`; }
        return `拎着两个大包去了${c.city}，住进了${kd.name}家的次卧。${c.ptStay ? `${p.name}送你到车站，说：「我一个人饿不着。」` : p ? `${p.name}也跟着去了，老两口挤在一间屋里。` : ''}${g.nick}会叫的第一个人，是「${gp}」。`;
      }
      if (k === 'back') {
        tie(kd, 5); eff({ h: 3, hl: -2 });
        return `${kd.name}把${g.nick}送了回来。${t}走的那天，${g.nick}睡着了，没哭。家里又有了小孩的哭声，${kd.name}每个月往家里打钱，过年回来一次。`
          + ((kd.awayY || 0) >= 5 ? `临走前，${kd.name}在门口站了一会儿，说：「我小时候，也是这么被送回来的。」你没接话。` : S.flags.lb ? `你小时候，也是${S.flags.carer || '家里的老人'}这样把你带大的。` : '');
      }
      // 出钱请保姆、不去：你的日子照旧，是岔路口但不是人生大事（small）；去带、把孩子送回来带才是
      if (k === 'pay') { eff({ money: -c.fee }); tie(kd, 2); return { t: `你给${kd.name}转了${wan(c.fee)}，让${t}请个保姆。${t}在电话里说了声「谢谢${me()}」，客客气气的。`, small: 1 }; }
      tie(kd, -6); eff({ h: 1 });
      return { t: `你跟${kd.name}说，带了${t}这么多年，想歇歇了。电话那头安静了一会儿，${t}说：「那我问问${kd.sex === 'M' ? '她' : '他'}妈。」`, small: 1 };
    },
  },

  widow: {
    fork: true,
    build: () => {
      const p = S.fam.partner; if (!p || p.alive || S.fam.married) return null;
      // 退休以后已经搬去孩子那边了（本地每天过去带孙辈的不算：晚上还回自己家）：问的是接着住在 Ta 家（住的是哪一位，abode.ts 的 hostKid）。
      // 要搬去和孩子住的，住进哪一位家里也按 abode.ts 的 pickHost：同城的优先，再看亲疏（原来按最亲的那个，住进了外地孩子家，城市却没变）
      const host = atKid() ? hostKid() : null, there = !!S.flags.grandHelp && !late().gk?.same && !!host;
      const k = there ? host : pickHost() || closest(), many = grown().length >= 2, t = ta(p.sex), mo = nowM() - late().wid.m + 1;
      const ch: any[] = [there ? { k: 'stay', label: `接着住在${k.name}家`, sub: '有人照应 · 住在别人家，凡事要看脸色', w: 3, tilt: { a: 0.2 } } : { k: 'stay', label: '守着这个家', sub: '一个人住，自在，也冷清', w: 2.5, tilt: { n: 0.2, c: 0.2 } }];
      if (k && !there && !k.abroad) { const c = kidClose(k), far = cityOfKid(k) !== S.loc.city; ch.push({ k: 'kid', label: far ? `去${cityOfKid(k)}和${k.name}住` : `搬去和${k.name}住`, sub: c < 35 ? `${k.name}很少联系，没提过这件事` : `有人照应 · 住在别人家，凡事要看脸色${far ? ' · 离开住了多年的地方' : ''}`, off: c < 35, w: 2 * clamp(c / 70, 0.3, 1.5), tilt: { a: 0.3 } }); }
      if (awayFromHome() && !S.flags.disabled) {
        const s = sibsAlive()[0], pl = pal();
        ch.push({ k: 'home', label: `回${S.home.city}去`, sub: `${pl && pl.fate === 'home' ? `${pl.name}还在那边 · ` : s ? `${s.rel}还在那边 · ` : ''}离孩子远了`, w: 1.2, tilt: { r: -0.3 } });
      }
      if (S.age <= 85) ch.push({ k: 'love', label: '再找个老伴', sub: k ? `${many ? '孩子们' : k.name}未必同意` : '找个能说话的人', w: 0.6, tilt: { e: 0.4, r: 0.2 } });
      return {
        title: '老伴走后',
        body: `${p.name}走了${mo >= 24 ? '两年多' : mo >= 12 ? '一年多' : `${mo}个月`}了。${pick([`${t}的拖鞋还摆在门口，你一直没收。`, '晚上屋里太静，你把电视开着，人坐在阳台上。', `做饭还是习惯做两个人的，剩下的那一份，第二天热了自己吃。`])}${k ? (there ? `晚饭桌上，${k.name}问你以后怎么打算。` : `${many ? '孩子们' : k.name}${whereKid(k) === 'near' ? '过来吃饭' : '打电话来'}，问你以后怎么打算。`) : '往后的日子，就剩你一个人了。'}`,
        choices: ch.slice(0, 4), ctx: { kid: k?.name, there },
      };
    },
    apply: (k, c) => {
      const p = S.fam.partner, G = late(), kd = kidsAlive().find(x => x.name === c.kid);
      G.alone = { k, at: S.age, pt: p.name };
      if (k === 'kid' && kd) {
        // 住处已经定了：78 岁的「晚年」（住养老院还是自己住）不再问
        const was = S.loc.city, at = moveInKid(kd) || kd; S.done.dec_oldcare ??= S.age; tie(at, 3); eff({ so: 3, h: 1 });
        return `把家里锁了，搬去了${at.name}${S.loc.city !== was ? `在${S.loc.city}的` : ''}家。${ta(at.sex)}把朝南的那间屋腾了出来，床上铺的是新买的床单。`;
      }
      if (k === 'home') {
        goHomeOld(); S.flags.grandHelp = undefined; eff({ so: 2, h: 2 });
        const pl = pal(), s = sibsAlive()[0];
        return `收拾了几箱东西，回了${S.home.city}。${pl && pl.fate === 'home' ? `${pl.name}骑着电动车来车站接你，${ta(pl.sex)}的头发也白了一大半。` : s ? `${s.rel}来车站接你，一路上说的都是小时候的事。` : '老街还在，认得你的人不多了。'}`;
      }
      if (k === 'love') {
        G.look = nowM() + ri(4, 14); eff({ so: 2, h: 1 });
        return `${kd ? `你跟${kd.name}说想再找个伴，${ta(kd.sex)}半天没说话。` : ''}你报了老年大学的${pick(['合唱团', '书法班', '交谊舞班', '摄影班'])}，每周去两次。`;
      }
      // 接着住在孩子家、守着这个家：维持现状，是岔路口但不是人生大事（small，大事是老伴走了那一天）
      // 原来是去孩子那边带孙辈、临时住着的，这回就在那座城市住下了
      if (c.there) { G.alone.k = 'kid'; moveInKid(kd); S.done.dec_oldcare ??= S.age; eff({ so: 1 }); return { t: `${kd ? kd.name : '孩子'}说：「${me()}，你就安心住着。」你把${p.name}的照片摆在了次卧的床头。`, small: 1 }; }
      eff({ so: -2 });
      return { t: `${p.name}的东西，你一样一样收进了柜子里，只留下${p.sex === 'M' ? '他的茶杯' : '她的老花镜'}，还放在原来的地方。`, small: 1 };
    },
  },

  will: {
    fork: true,
    build: () => {
      if (!canWill()) return null;
      const ks = grown(), v = houseV(), sp = stepPt(), H = S.flags.heir, sib = H && S.fam.sibs[H.sib];
      const where = S.house ? S.house.city : S.inheritedHomes[0].city;
      const past = H && sib ? `当年爸妈没留下话，你和${sib.rel}${H.k === 'court' ? '为了老房子打了一年多官司' : H.k === 'give' ? `把老房子让给了${sib.rel}` : H.k === 'take' ? '按老规矩，房子归了你' : '把老房子卖了平分'}。` : '';
      const ch: any[] = [];
      if (sp) {
        const k = ks[0], t = ta(k.sex);
        ch.push({ k: 'kid', label: `留给${k.name}`, sub: `${sp.name}以后住哪儿，没有着落`, w: 2, tilt: { a: -0.2 } });
        ch.push({ k: 'pt', label: `留给${sp.name}`, sub: `${k.name}会觉得这个家没${t}的份了`, w: 0.8, tilt: { a: 0.3 } });
        ch.push({ k: 'live', label: `留给${k.name}，${sp.name}住到老`, sub: '去登记一个居住权', w: 2, tilt: { c: 0.4 } });
        ch.push({ k: 'none', label: '先不立，到时候再说', sub: '', w: 1, tilt: { c: -0.3 } });
        return {
          title: '房子留给谁', body: `你名下有一套${where}的房子，估价约${wan(v)}。${sp.name}跟了你${S.age - (sp.marriedAt ?? S.age)}年，${k.name}是你和前一位生的。两边谁都没提这件事，可谁都在等你开口。${past}`,
          fact: '《民法典》2021年起施行：打印遗嘱、录音录像遗嘱有效，公证遗嘱不再优先；还新设了居住权',
          choices: ch, ctx: { kid: k.name, pt: sp.name, v },
        };
      }
      const sons = ks.filter(k => k.sex === 'M'), daus = ks.filter(k => k.sex === 'F'), c = closest(), c2 = ks.filter(k => k !== c).sort((a, b) => kidClose(b) - kidClose(a))[0];
      const son = sons.sort((a, b) => b.age - a.age)[0], sonOpt = !!son && daus.length > 0;
      if (sonOpt) ch.push({ k: 'son', label: `留给${son.name}`, sub: `按老规矩 · ${daus.map(d => d.name).join('、')}心里会有疙瘩`, w: rural() || S.home.kind === 'rural' ? 2 : 0.8, tilt: { a: -0.2, c: -0.1 } });
      // 照顾你最多的那个：亲疏明显高出一截才说得上
      if (c && c2 && kidClose(c) - kidClose(c2) >= 10 && !(sonOpt && c === son)) ch.push({ k: 'carer', label: `留给${c.name}`, sub: `这些年都是${ta(c.sex)}在跑 · 别的孩子会有想法`, w: 1.4, tilt: { a: 0.2 } });
      ch.push({ k: 'equal', label: `${NUM[ks.length] || ks.length}个孩子平分`, sub: '谁也不多拿，以后得把房子卖了分', w: 2, tilt: { c: 0.3 } });
      ch.push({ k: 'none', label: '先不立，让他们自己商量', sub: '现在不伤和气', w: 1.2, tilt: { c: -0.3, n: -0.2 } });
      return {
        title: '房子留给谁',
        body: `你名下有一套${where}的房子，估价约${wan(v)}。${ks.map(k => `${k.name}${whereKid(k) === 'with' ? '和你住在一起' : whereKid(k) === 'near' || whereKid(k) === 'town' ? '离得近' : kidWhereW(k)}`).join('，')}。${c && kidClose(c) >= 60 ? `平时来得最勤的是${c.name}。` : ''}${past}`,
        fact: '《民法典》2021年起施行：打印遗嘱、录音录像遗嘱有效，公证遗嘱不再优先',
        choices: ch, ctx: { son: son?.name, carer: c?.name, n: ks.length, v },
      };
    },
    apply: (k, c) => {
      const G = late(), ks = grown(), byName = (n: string) => ks.find(x => x.name === n);
      if (c.pt) {
        const kd = byName(c.kid);
        G.will = { k, at: S.age, to: k === 'pt' ? c.pt : c.kid, by: k === 'pt' ? c.kid : c.pt };
        if (k === 'kid') { if (kd) tie(kd, 4); const p = ptNow(); if (p) p.love = clamp((p.love ?? 60) - 8, 0, 100); return `立了遗嘱，房子留给${c.kid}。${c.pt}看了一眼，说：「应该的。」那天晚上${ta(p ? p.sex : 'F')}一直没睡着。`; }
        if (k === 'pt') { if (kd) tie(kd, -10); return `立了遗嘱，房子留给${c.pt}。${c.kid}知道以后，在电话里说了一句「我知道了」，就挂了。`; }
        if (k === 'live') { if (kd) tie(kd, 2); return `去公证处立了遗嘱：房子归${c.kid}，${c.pt}可以一直住到老，又去登记了居住权。从公证处出来，三个人一起吃了顿饭。`; }
        G.will.to = undefined; return { t: '遗嘱的事想了几个晚上，还是没立。「到时候再说吧。」', small: 1 }; // 没立：你走以后才见分晓（willAfter），不是这时候的大事
      }
      if (k === 'son' || k === 'carer') {
        // 没拿到房子的那一位：留给儿子时是女儿
        const to = byName(k === 'son' ? c.son : c.carer), rest = ks.filter(x => x !== to).sort((a, b) => (a.sex === 'F' ? 0 : 1) - (b.sex === 'F' ? 0 : 1));
        if (to) tie(to, k === 'son' ? 5 : 6);
        for (const x of rest) tie(x, x.sex === 'F' && k === 'son' ? -8 : -5);
        G.will = { k, at: S.age, to: to?.name, by: rest[0]?.name };
        if (k === 'son') return `去公证处立了遗嘱，房子留给${to.name}。${rest[0].name}知道以后，打电话来只说了一句：「你们一直都这样。」`;
        return `立了遗嘱，房子留给${to.name}。${ta(to.sex)}说不要，你说：「这些年都是你在跑。」${rest.length === 1 ? rest[0].name : '别的孩子'}没说什么。`;
      }
      G.will = { k, at: S.age };
      if (k === 'equal') { for (const x of ks) tie(x, 1); return `立了遗嘱：房子以后卖了，${NUM[c.n] || c.n}个孩子平分。你把遗嘱复印了${NUM[c.n] || c.n}份，一人一份。`; }
      return { t: '遗嘱的事想了几个晚上，还是没立。「都是一家人，到时候让他们自己商量。」', small: 1 };
    },
  },

  lasttrip: {
    fork: true,
    card: 'hit', ignore: () => 'stay', // 「今年」的一张牌：一年里没动身，就是哪儿也没去
    build: () => {
      const o = tripOpts(); if (!o.length || S.st.hl < 40 || S.flags.disabled) return null;
      const x = tripCost(), p = ptNow();
      return {
        title: '趁还走得动',
        body: `${S.age}岁了。${p ? `${p.name}说：「再不去，就走不动了。」` : '一个人坐在阳台上，想了一下午：还有没有一个地方，是一定要去的。'}`,
        choices: [
          ...o.slice(0, 3).map(t => ({ k: t.k, label: t.label, sub: `${t.sub} · 路费约${wan(x)} · 累`, w: t.w })),
          { k: 'stay', label: '哪儿也不去了', sub: '年纪大了，经不起折腾', w: 1.1, tilt: { r: -0.4, n: 0.2 } },
        ],
        ctx: { o, x },
      };
    },
    apply: (k, c) => {
      const G = late(), o: Trip[] = c.o, t = o.find(x => x.k === k), pl = pal(), p = ptNow();
      // 哪儿也没去：岔路口（结局里列出没去的那几个地方），但什么都没发生，不是人生大事（small）
      if (k === 'stay') { G.trip = { k, at: S.age, place: o[0].place, pal: o[0].k === 'pal' ? pl?.name : undefined, of: o[0].k }; return { t: '想了想，哪儿也没去。「明年吧，明年天暖和了再说。」', small: 1 }; }
      G.trip = { k, at: S.age, place: t.place, pal: k === 'pal' ? pl?.name : undefined };
      eff({ money: -c.x, hl: -2, h: 5 });
      const we = p ? `你和${p.name}` : '你';
      if (k === 'pal' && pl) {
        pl.close += 15;
        const owed = pl.loan && pl.loan.back == null ? '当年借的那笔钱，谁也没提。' : '';
        if (pl.fate === 'home') return { t: `回${t.place}看${pl.name}。${ta(pl.sex)}骑着电动三轮来车站接${p ? '你们' : '你'}，头发全白了。你们去小时候的学校门口坐了一下午，说的全是那时候的事。${owed}`, k: 'good' };
        return { t: `${we}坐了${t.place === '北京' || t.place === '上海' ? '五个小时' : '大半天'}的高铁去${t.place}看${pl.name}。${ta(pl.sex)}的孙子都上初中了。你们喝了一顿酒，${ta(pl.sex)}喝多了，拉着你说：「${vowAsk(pl.vow)}」${owed}`, k: 'good' };
      }
      if (k === 'city') return { t: `${we}去了${t.place}。${t.sub.replace('没去成的地方', '')}没来的地方，现在到处是高楼，地铁线多得看不过来。你在${pick(['江边', '老街口', '天桥上'])}站了很久，想：要是当年来了……`, k: 'good' };
      if (k === 'uni') return { t: `${we}回了一趟${t.place}。${uniN()}的大门换了，宿舍楼还是那几栋。你在当年住过的那栋楼下站了很久，一个学生过来问：「${S.sex === 'M' ? '爷爷' : '奶奶'}，您找谁？」`, k: 'good' };
      if (k === 'home') {
        const r = S.home.kind === 'rural';
        return { t: `${we}回了一趟${t.place}。${r ? '村口那棵树还在，树下坐着的老人你一个也不认识' : '小时候住的那片老房子拆了，盖起了商场'}。你去给爸妈上了坟，在坟前说了很久的话，${p ? `${p.name}在旁边` : '风很大'}，没人催你走。`, k: 'good' };
      }
      return { t: `${we}去北京看了一次升旗。凌晨三点就去排队，旗升起来的时候，你跟着唱了国歌，唱着唱着，眼睛就湿了。`, k: 'good' };
    },
  },

  // 谁来签字（意定监护）：一个人过的晚年，没有老伴、没有常来往的孩子。托付给侄子外甥（欠一份人情）、老朋友（Ta 也老了）、
  // 社区或养老院（按规矩来，没有人情），还是到时候再说。以后住院（decisions.ts 的 careBy）、离世那一幕（farewell.ts）在床边的就是这个人
  guard: {
    fork: true,
    build: () => {
      if (!lonely()) return null;
      const kin = kinOpt(), p = pal(), m = late().mate?.alive ? late().mate : null, home = S.flags.oldLive === 'home';
      const fr = p && p.close >= PAL_KEPT ? p : m, dec = DECADE[Math.floor(S.age / 10)];
      const ch: any[] = [];
      if (kin) ch.push({ k: 'kin', label: `托付给${kin.sib}家的${kin.rel}${kin.name}`, sub: `逢年过节才见一面 · ${ta(kin.sex)}自己也有一家子要顾`, w: 2, tilt: { a: 0.2 } });
      if (fr) ch.push({ k: 'pal', label: `和${fr.name}互相托付`, sub: `${fr === p ? `认识${S.age - fr.at}年了` : '搭伙吃了这些年的饭'} · ${ta(fr.sex)}也是${dec}十多岁的人了`, w: 1.5, tilt: { e: 0.2, a: 0.2 } });
      ch.push({ k: 'org', label: home ? '托给养老院' : '和社区签意定监护', sub: '去公证处，一条一条写清楚 · 没有人情，也不欠人情', w: 1.3, tilt: { c: 0.3, e: -0.2 } });
      ch.push({ k: 'none', label: '不想这些，到时候再说', sub: '下回住院，还是麻烦社区', w: 1, tilt: { n: 0.2, c: -0.3 } });
      return {
        title: '谁来签字',
        body: `${S.age}岁了。出院那天，${home ? '护工推着你回了养老院' : '你一个人办手续、拿药、打车回家'}。一路上都在想：下一回，要是自己签不了字了呢？`,
        fact: '《民法典》第三十三条：成年人可以事先书面指定，自己失去行为能力以后由谁来当监护人（意定监护），一般到公证处办',
        choices: ch, ctx: { kin, fr: fr ? { name: fr.name, sex: fr.sex, at: fr.at, alive: true } : null, pal: !!fr && fr === p },
      };
    },
    apply: (k, c) => {
      const G = late();
      G.guard = { k, at: S.age };
      if (k === 'kin' && c.kin) { const w: Mate = c.kin; G.guard.who = w; eff({ h: 2 }); return `去公证处签了意定监护，监护人一栏写的是${w.name}。${ta(w.sex)}在电话里说：「${w.call}，你放心。」`; }
      if (k === 'pal' && c.fr) { G.guard.who = c.fr; eff({ h: 3, so: 2 }); return `你和${c.fr.name}说好了：谁先签不了字，另一个就去签。两个人去公证处一人签了一份，出来在门口的小馆子吃了碗面，谁都没提那张纸上写的是什么。`; }
      if (k === 'org') { eff({ h: 1 }); return `去公证处签了意定监护，托给了${S.flags.oldLive === 'home' ? '养老院' : '社区'}。工作人员把条款一条一条念给你听：住院谁签字、存折放在哪儿、后事怎么办。你一条一条点头。`; }
      return { t: '你把出院小结塞进抽屉里。「到时候再说吧。」', minor: 1 }; // 没定下：维持现状，不算岔路口，也不是大事
    },
  },

  // 身后事：葬在哪儿。老伴、爸妈、孩子，三头只能顾一头
  grave: {
    fork: true,
    // 老伴走的时候买了双人墓、碑上先刻了你的名字（描红）：这件事那时候就定了，不再问，记一句「以后和 Ta 葬在一起」。
    // 原来照样弹出来，自动抉择还会选「葬在爸妈旁边（离 Ta 远了）」
    quiet: () => carved() && S.fam.partner && !S.fam.married ? 'pt' : false,
    build: () => {
      const o = graveOpts(); if (o.length < 2) return null;
      const k = closest();
      return {
        title: '身后事',
        body: `${S.age}岁了。${k ? `${k.name}吞吞吐吐了半天，还是问了：「${me()}，以后……你想在哪儿？」` : '你把存折、房产证、户口本放进一个铁盒子里，想了想，又拿出一张纸，开始写以后的事。'}`,
        fact: '2016年民政部等九部门发文，推行树葬、海葬、骨灰深埋等节地生态安葬',
        choices: [...o.map(x => ({ k: x.k, label: x.label, sub: x.sub, w: x.w, tilt: x.tilt })), { k: 'none', label: '还早，不想这些', sub: '', w: carved() ? 0 : 0.6, tilt: { n: 0.3 } }],
      };
    },
    apply: k => {
      const G = late(), p = S.fam.partner, kd = closest(), r = S.home.kind === 'rural';
      G.grave = { k, at: S.age };
      if (k === 'pt') { eff({ h: 2 }); return p.alive ? `你和${p.name}说好了，以后葬在一起。${p.name}说：「下辈子还找你。」你说：「下辈子再说。」` : rite() === 'han' && S.done.redName != null ? `以后和${p.name}葬在一起。碑上你的名字早就刻好了，描的是红字。` : `以后和${p.name}葬在一起，旁边那块地早就留好了。`; }
      const away = awayFromHome(), R = rite();
      if (k === 'rite') return `你跟${kd ? kd.name : '家里人'}说，到时候${away ? `把你送回${S.home.city}，` : ''}${R === 'sky' ? '按老家的规矩天葬' : R === 'water' ? '按老家的规矩水葬' : '火化了，骨灰送到寺里'}，请喇嘛念经，${kd ? '别哭出声' : '别太麻烦人'}。`;
      if (k === 'here') { if (kd) tie(kd, -1); return `以后就在${S.loc.city}火化，请喇嘛来念经就行。${kd ? `${kd.name}不太同意，你说：「你们忙，别为了我来回折腾。」` : '你说，一辈子麻烦别人够多了。'}`; }
      if (k === 'par') return `以后${away ? `回${S.home.city}，` : ''}${R === 'muslim' ? `葬在${yard()}里，挨着爸妈` : r ? `葬在${R === 'mongol' ? '家里的老坟地' : hill()}，挨着爸妈` : '葬在爸妈旁边'}。${kd && away ? `${kd.name}说：「那以后${R === 'han' ? '清明' : '每年'}，我们就回${S.home.city}。」` : ''}`;
      if (k === 'green') { if (kd) tie(kd, -1); return `以后不立碑，骨灰埋在${pick(['公墓的一棵树底下', '一片松树林里'])}。${kd ? `${kd.name}不太同意，你说：「你们忙，别为了我每年跑一趟。」` : '你说，一辈子麻烦别人够多了。'}`; }
      return { t: '你摆摆手：「还早呢，不说这个。」', minor: 1 }; // 没定下：维持现状，不算岔路口，也不是大事
    },
  },
};

// ===== 谁来签字：一个人过的晚年能托付给谁 =====
/** 侄子外甥：结过婚的兄弟姐妹家的孩子（家里没记这些孩子的名字，问到时起一个）。Ta 怎么叫你，看是哥哥弟弟还是姐姐妹妹家的、你比 Ta 爸妈大还是小 */
function kinOpt(): Mate | null {
  const b = S.fam.sibs.filter(x => x.married != null).sort((x, y) => Number(y.alive) - Number(x.alive))[0];
  if (!b) return null;
  const sex: Sex = chance(0.6) ? 'M' : 'F', bro = b.sex === 'M', older = b.rel === '哥哥' || b.rel === '姐姐';
  const call = bro ? (S.sex === 'M' ? (older ? '叔' : '大伯') : '姑') : (S.sex === 'M' ? '舅' : older ? '小姨' : '大姨');
  const rel = bro ? (sex === 'M' ? '侄子' : '侄女') : (sex === 'M' ? '外甥' : '外甥女');
  const name = makeName(sex, S.eth, bro ? S.surname || undefined : undefined, calYear() - Math.max(25, S.age - 28), [S.name]).full;
  return { name, sex, at: S.age, alive: true, call, rel, sib: b.rel };
}
/** 托付过的老朋友还在不在：发小（echoes.ts 的 S.ppl.pal）或者搭伙的老同学（mate） */
const frAlive = (w: Mate) => S.ppl?.pal?.name === w.name ? S.ppl.pal.alive : late().mate?.name === w.name ? late().mate.alive : false;
const DECADE = ['', '', '', '', '', '', '六', '七', '八', '九', '一百'];
/** 碑上的照片是几岁拍的：发小和你同岁，走的那年你几岁（S.done.palGone），照片就是那之前几年的样子（原来一律写「五十来岁」，二十八岁就走了的也是） */
const photoAge = (a: number) => { const x = Math.max(16, a - 3); return x < 20 ? '十几岁' : `${['', '', '二', '三', '四', '五', '六', '七', '八', '九'][Math.min(9, Math.floor(x / 10))]}十来岁`; };

/** 老伴的碑上先刻了你的名字（echoes.ts 的 ptFuneral，汉族的规矩）：双人墓那时候就买好了。
 *  刻名字的是这一位（丧偶的那一年就是刻名字的那一年）：再婚以后又送走一位的，你的名字刻在前一位的碑上 */
const carved = () => rite() === 'han' && S.done.redName != null && S.flags.widowed === S.done.redName && !S.fam.married;
/** 身后事的几条路：老伴（墓地买好了的写清楚）、爸妈那边（都走了才说得上）、树葬。按家里的规矩（echoes.ts 的 rite）：
 *  信伊斯兰教的人家土葬，没有树葬（要先火化），坟地叫坟园、墓地，碑上不先刻名字；藏族天葬、水葬、火化后送到寺里的，不说「葬在一起」，
 *  问的是按老家的规矩、还是就在这边火化（不在老家的才问得上）；蒙古族葬在家里的老坟地 */
function graveOpts() {
  const o: { k: string; label: string; sub: string; w: number; tilt?: any }[] = [], p = S.fam.partner, F = S.fam, R = rite(), away = awayFromHome(), r = S.home.kind === 'rural';
  if (tibetan()) {
    o.push({ k: 'rite', label: R === 'sky' ? '按老家的规矩，天葬' : R === 'water' ? '按老家的规矩，水葬' : '火化，骨灰送回寺里', sub: away ? `回${S.home.city}，请喇嘛算日子` : '请喇嘛算日子', w: 2.5, tilt: { r: -0.2 } });
    if (away) o.push({ k: 'here', label: `就在${S.loc.city}火化`, sub: '不让孩子们来回折腾 · 请喇嘛来念经', w: 1, tilt: { r: 0.3, a: 0.2 } });
    return o;
  }
  const wed = p && (S.fam.married || p.alive === false && S.flags.widowed != null); // 结着婚，或者丧偶（离了婚的不算）
  const cv = carved();
  // 自动抉择的权重：夫妻多半葬在一起，老伴已经葬下了的更是；碑上刻了你名字的，几乎一定（这时一般也不会问，见 grave 的 quiet）
  if (wed) o.push({ k: 'pt', label: `和${p.name}葬在一起`, sub: p.alive ? (R === 'muslim' ? `${yard()}里两块挨着的地` : '买一块双人墓') : cv ? '墓地早就买好了，碑上已经刻了你的名字' : `${p.name}的墓在${S.loc.city}`, w: cv ? 20 : p.alive ? 4 : 5, tilt: { a: 0.2 } });
  // 自动抉择：有老伴的（在世的、葬下了的）很少撇下 Ta 回去葬在爸妈旁边（原来乡下的权重是 2，五局里一局八十一岁自动选了「离老伴远了」）
  if (!F.mom.alive && !F.dad.alive) {
    const at = R === 'muslim' ? `${yard()}里，挨着老辈人` : R === 'mongol' && r ? '家里的老坟地，挨着老辈人' : r ? (plainHome() ? '村外的祖坟地里，挨着老辈人' : '后山上，挨着祖坟') : '和爸妈在一个公墓';
    o.push({ k: 'par', label: away ? `回${S.home.city}，葬在爸妈旁边` : '葬在爸妈旁边', sub: `${wed ? `离${p.name}远了 · ` : ''}${away ? (kidsAlive().length ? `孩子们清明得回一趟${S.home.city}` : `回到${S.home.city}，离开了几十年的地方`) : at}`, w: wed ? 0.3 : r ? 2 : 1.2, tilt: { r: -0.2 } });
  }
  if (R !== 'muslim') o.push({ k: 'green', label: '树葬，不立碑', sub: kidsAlive().length ? '不给孩子添麻烦 · 以后清明没有坟可上' : '不给谁添麻烦 · 世上不再有一块刻着你名字的碑', w: 0.8, tilt: { r: 0.3, a: 0.2 } });
  return o;
}

/** 想起自己当年的中考、高考：按当年选的那一条（f.k）和后来真的去了哪儿说成一句话，不用按钮上的字（「最后选了『读普通高中，三年后考大学』」） */
function examThen(f: Fork): string {
  const k = f.k || '', u = S.flags.uni, uni = u ? (uniN() === '学校' ? `${u.city}的一所学校` : uniN()) : '';
  if (f.id === 'zhongkao') return k === 'gao' ? '，那年考上了高中' : k === 'priv' ? '，家里花钱让你上了民办高中' : k === 'voc' ? '，最后去读了职高'
    : k === 'redo' ? '，那年没考好，又读了一年初三' : k === 'work' ? '，那年没再读下去，早早出来干了活' : '';
  if (k === 'redo') return `，那年没考好，又复读了一年${uni ? `，第二年考上了${uni}` : ''}`;
  if (k === 'work') return '，那年没去读大学，直接出来工作了';
  return uni ? `，后来考上了${uni}` : S.edu < 5 ? '，那年没有被录取' : '';
}

/** 老了以后发小提起的那个约定：按小时候真约过的那一种说（content/echoes.ts 的 Pal.vow） */
const vowAsk = (v?: string) => v === 'gao' ? '那年我们约好考同一所高中，你还记不记得？' : v === 'city' ? '小时候我们说好了，长大一起去大城市。你还记不记得？'
  : v === 'base' ? '咱们那个「秘密基地」，你还记不记得在哪儿？' : v === 'wed' ? '小时候拉过钩，谁先结婚另一个就去当伴郎伴娘。你还记不记得？'
  : v === 'swap' ? '小时候换给我的那个东西，我到现在还留着。你的那个呢？' : '小时候的那些事，你还记不记得？';

// ===== 晚年的回响 =====
/** 讲了一辈子的那件事：从走过的岔路口、小时候的处境里挑一件 */
function taleOf(): string | null {
  const F = S.forks || [], f = (id: string) => F.find(x => x.id === id);
  const bc = f('bigcity'); if (bc && bc.pick.startsWith('去')) return `年轻时一个人拖着行李箱${bc.pick}的事`;
  const v = f('venture'), p = S.ppl?.pal; if (v && p) return v.pick.startsWith('辞职') ? `当年辞了职，跟着${p.name}去${p.city}创业的那几年` : v.pick.startsWith('不辞职') ? `当年把一笔钱投进了${p.name}的公司的事` : `当年${p.name}拉你去创业，你没去的事`; // 只投了钱的不是「没去」
  if (f('demolish')) return '老房子拆迁那年，全家人坐在一起算补偿款的事';
  if (S.flags.uni && f('gaokao')) return `考上${uniN() === '学校' ? '大学' : uniN()}那年，全家人送你去报到的事`;
  if (S.flags.lb) return '小时候在村口等爸妈过年回来的事';
  if (S.rural) return '小时候走半个小时山路去上学的事';
  return null;
}
/** 听你讲的那个人 */
// 事件的条件里也要调用，不用随机数：护工姓什么按年龄定
function listener() {
  const g = late().gk;
  if (g && gkAge(g) >= 10) return g.nick;
  const p = ptNow(); if (p) return p.name; // 听了几十年的人
  const k = closest(); if (k && kidClose(k) >= 40) return k.name;
  return S.flags.oldLive === 'home' && S.age - (S.done.dec_oldcare ?? S.age) >= 2 ? `护工小${['王', '李', '张', '刘', '陈'][S.age % 5]}` : null;
}
/** 孙辈问起你小时候：从童年的小抉择（S.flags.kid）、留守、农村里挑 */
function kidTales(n: string): string[] {
  const K = S.flags.kid || {}, o: string[] = [];
  if (S.flags.lb) o.push(`${n}问你小时候是什么样的。你说，你小时候爸妈在外面打工，一年只回来一次。${n}问：「那你想他们吗？」你说忘了。`);
  if (S.rural) o.push(`${n}问你小时候玩什么。你说下河摸鱼、上树掏鸟窝，走半个小时山路去上学。${n}瞪大了眼睛，说像电视里演的。`);
  if (K.kidBully === 'stand') o.push(`${n}说班上有个同学总被欺负。你讲了小时候在厕所门口站出来的那件事，讲完又加了一句：「先去告诉老师。」`);
  if (K.kidWallet === 'teacher') o.push(`${n}捡到一块橡皮交给了老师，回来找你邀功。你说你小时候捡到过一个钱包，也交给了老师。${n}问里面有多少钱，你说两百。${n}说：「才两百啊。」`);
  if (K.kidWallet === 'keep') o.push(`${n}问你小时候有没有做过坏事。你想了很久，说捡到过一个钱包，没交。${n}睁大眼睛看着你，你说：「所以你别学。」`);
  if (K.kidCopy === 'copy') o.push(`${n}写作业偷偷抄答案，被你看见了。你没告诉${n}的爸妈。你小时候也抄过同桌的作业。`);
  // 买的是什么按当年记下的说（kid.ts 的 toyThat）：原来一律是「那套乐高」，九岁那年买的明明是漫画书
  const toy = toyThat();
  if (K.kidMoney === 'buy' && toy) o.push(`过年，${n}拿着压岁钱问你小时候都买了什么。你想起了${toy}，比划了半天，${n}也没听明白。`);
  if (K.kidCrush === 'note') o.push(`${n}问你有没有给人递过纸条。你说递过，被班主任没收了。${n}笑得在沙发上打滚。`);
  if (K.kidClass === 'draw' || K.kidClass === 'piano') o.push(`${n}去上${K.kidClass === 'draw' ? '画画' : '钢琴'}课，不想去，哭了一路。你说你小时候也学过，${n}不信，你${K.kidClass === 'draw' ? '拿起笔画了一只小鸡' : '在琴上弹了半首曲子'}。`);
  if (!o.length) o.push(`${n}翻出你小时候的照片，问这个瘦瘦的小孩是谁。你说是你，${n}怎么也不信。`);
  return o;
}

export const LATE_EVENTS: any[] = [
  // ---- 带孙辈（gkcare）以后 ----
  // 去孩子那边带、老伴留在家：两地分着住
  { id: 'gkApart', a: [55, 85], once: 1, w: 6, c: () => { const g = late().gk; return !!g?.apart && S.age - g.apart >= 1 && !g.done && !!ptNow(); }, run: () => {
    const p = ptNow(); eff({ h: -2 });
    return `${p.name}一个人在家。每天晚上八点，你们视频十分钟，${ta(p.sex)}总说「挺好的」。镜头后面的锅里，是第三天的剩菜。`;
  } },
  // 孙辈上小学：去带的回家，送回来的被接走，没带的认生
  { id: 'gkGone', a: [55, 90], once: 1, w: 12, c: () => { const g = late().gk; return !!g && !!g.care && g.care !== 'pay' && gkAge(g) >= 6 && !!gkOf(g); }, run: () => {
    const g = late().gk, k = gkOf(g), gp = gpW(g), p = ptNow();
    g.done = S.age;
    if (g.care === 'go') {
      S.flags.grandHelp = undefined;
      // 每天坐公交过去的：不用再去了；老伴走后说好接着住在孩子家的（widow 的 there，oldLive 是 kid）：不搬走
      if (g.same) { eff({ h: -2, so: 2 }); return `${g.nick}上小学了，放学有${k.name}接，用不着你天天过去了。头几天早上你还是七点就醒，穿好了衣服，才想起来不用出门。`; }
      if (S.flags.oldLive === 'kid') { eff({ h: -1 }); return `${g.nick}上小学了，用不着天天接送了。你还住在${k.name}家，只是白天屋里空了，你在阳台上一坐就是一下午，等着四点半${ta(g.sex)}放学进门。`; }
      const back = g.apart && p ? `${p.name}在车站等你，比你走的时候瘦了一圈。` : '';
      g.apart = undefined; eff({ h: -2, so: 2 });
      return `${g.nick}上小学了，用不着天天接送了。你收拾东西回了家。走的那天，${g.nick}抱着你的腿不撒手，${k.name}掰了好几次才掰开。${back}`;
    }
    if (g.care === 'back') {
      eff({ h: -5 });
      return { t: `${k.name}回来接${g.nick}去${kidCity(k)}上小学。走的那天，${g.nick}哭着不肯上车，一直喊「${gp}」。车开远了，你还站在${homeW()}。${S.flags.lb ? '小时候，是你站在这里，等爸妈过年回来。' : ''}`, k: 'loss' };
    }
    eff({ h: -2 });
    return `过年${k.name}一家回来。${g.nick}躲在${k.name}身后，叫了一声「${gp}」就跑开了。你给的红包，${g.nick}先看了看${k.name}，才敢接。`;
  } },
  // 孙辈问起你小时候的事
  { id: 'gkAsk', a: [60, 100], once: 1, w: 5, c: () => { const g = late().gk; return !!g && gkAge(g) >= 7 && gkAge(g) <= 14; }, run: () => {
    eff({ h: 3 }); return { t: pick(kidTales(late().gk.nick)), k: 'good' };
  } },
  // 孙辈中考、高考：想起你自己那一年
  { id: 'gkExam', a: [65, 100], once: 1, w: 5, c: () => { const g = late().gk, a = g && gkAge(g); return (a === 15 || a === 18) && !!gkOf(g) && !!S.forks?.some(f => f.id === (a === 15 ? 'zhongkao' : 'gaokao')); }, run: () => {
    const g = late().gk, a = gkAge(g), f = S.forks.find(x => x.id === (a === 15 ? 'zhongkao' : 'gaokao')), k = gkOf(g);
    const ex = a === 15 ? '中考' : '高考';
    const then = examThen(f);
    return `${g.nick}${ex}，${k.name}紧张得睡不着，你倒是很平静。你想起自己${f.a}岁那年的${ex}${then}。这些话你没跟${g.nick}说，只往${ta(g.sex)}书包里塞了两个煮鸡蛋。`;
  } },
  // 孙辈考上大学
  { id: 'gkCollege', a: [65, 105], once: 1, w: 8, c: () => { const g = late().gk; return !!g && gkAge(g) >= 18 && gkAge(g) <= 19 && !!gkOf(g); }, run: () => {
    const g = late().gk, k = gkOf(g), gp = gpW(g);
    if (g.care === 'go' || g.care === 'back') { eff({ h: 6, so: 2 }); return { t: `${g.nick}考上大学了。录取通知书到的那天，${ta(g.sex)}第一个电话打给了你：「${gp}，我考上了！」你握着电话，半天没说出话来。`, k: 'good' }; }
    // 没帮着带的那一家：住在一起的、就在同城的，喜讯是当面听到的；住得远的，是在朋友圈里看到的
    eff({ h: 2 });
    const w = whereKid(k);
    if (w === 'with') return `${g.nick}考上大学了。录取通知书寄到家里，是你签收的。你没拆，一直攥在手里，等${g.nick}放学回来。`;
    if (w === 'near' || w === 'town') return `${g.nick}考上大学了。${k.name}一家晚上过来报的喜，${g.nick}进门就喊「${gpW(g)}」。你从抽屉里摸出一个早就包好的红包。`;
    return `${g.nick}考上大学了，你是在${k.name}的朋友圈里看到的。你点了个赞，又在下面打了一行字：「好好读书。」`;
  } },

  // ---- 老伴走后（widow）以后 ----
  { id: 'aloneLife', a: [56, 100], once: 1, w: 6, c: () => { const A = late().alone; return !!A && A.k !== 'love' && S.age - A.at >= 2 && !S.fam.married && S.fam.partner?.name === A.pt; }, run: () => {
    // 住在谁家就写谁（abode.ts 的 hostKid）：原来写的是最亲的那个孩子，不一定是你住的那一家
    const A = late().alone, k = A.k === 'kid' ? hostKid() || closest() : closest();
    if (A.k === 'kid' && k) {
      if (kidClose(k) >= 60) { eff({ h: 4, so: 2 }); return { t: `住在${k.name}家，${ta(k.sex)}下班进门第一句话就是：「${me()}，今天吃什么？」你做的菜，一家人吃得精光。`, k: 'good' }; }
      eff({ h: -3 }); return `住在${k.name}家，什么都好，就是夜里睡不着。你想回自己家住几天，又怕${ta(k.sex)}多心，话到嘴边又咽了回去。`;
    }
    if (A.k === 'home') {
      const pl = pal(); eff({ h: 4, so: 3 });
      return { t: pl && pl.fate === 'home' ? `回老家以后，每天下午和${pl.name}在河边下棋，一下就是一下午。${ta(pl.sex)}叫你的小名，几十年没人这么叫了。` : '回老家以后，每天早上去菜市场，碰见的都是小时候的同学。他们叫你的小名，几十年没人这么叫了。', k: 'good' };
    }
    eff({ h: 2 });
    return `学会了做${A.pt}拿手的${pick(['红烧肉', '酸菜鱼', '炸酱面', '韭菜盒子', '糖醋排骨', '疙瘩汤'])}。做出来的味道总是差一点，你一个人吃完了。`;
  } },
  // 想再找个老伴：老年大学、广场舞上认识一个人（引出「心动」）。认识了以后的事都在 romance.ts：成不成、结不结婚、子女点不点头（echoes.ts 的 lateWed）
  { id: 'lateMeet', a: [55, 90], pm: () => 1, c: () => { const G = late(); return G.look != null && nowM() >= G.look && !S.fam.married && !S.fam.dating && !S.cand; }, run: () => {
    const G = late(); G.look = undefined;
    const p = makePartner('hobby'); p.age = clamp(S.age + ri(-4, 3), 50, 95); p.jk = null; p.job = null; p.inc = Math.round(placeInc() * 0.4); p.retired = 1; p.city = S.loc.city;
    S.cand = p; soon('romance');
    return `${p.sex === 'M' ? '老年大学' : '广场舞队'}里有个叫${p.name}的，${pick([`老伴也走了好几年`, '孩子都在外地'])}。散了以后，你们一起走到公交站，又多聊了两站地。`;
  } },

  // ---- 房子留给谁（will）：一件事引出来，几年以后看得出来 ----
  { id: 'willNews', a: [74, 90], once: 1, w: 3, c: () => doneAge('will') == null && !lateBusy() && canWill(), run: () => {
    soon('will');
    return pick([`楼下的${pick(['老李', '老周', '老陈'])}走了，没留遗嘱。几个孩子为了那套房子闹上了法院，出殡那天都没站在一起。回来以后，你一晚上没睡着。`,
      `老同事的追悼会上，${pick(['他', '她'])}的两个孩子站在灵堂两头，谁也不看谁。听说是为了房子，官司已经打了一年。`]);
  } },
  { id: 'willBack', a: [72, 105], once: 1, w: 6, c: () => { const W = late().will; return !!W && S.age - W.at >= 2; }, run: () => {
    const W = late().will, ks = grown(), to = ks.find(k => k.name === W.to), by = ks.find(k => k.name === W.by);
    if (W.k === 'son' && by) { eff({ h: -3 }); return `${by.name}好几年过年没回来。今年回来了，在厨房里帮你洗碗，背对着你说：「${me()}，我不是要那套房子。」`; }
    if (W.k === 'carer' && to) { eff({ h: 2 }); return `${to.name}隔三岔五就过来，买菜、做饭、陪你去医院。${by ? `${by.name}有一回在电话里说：「反正房子也是给${ta(to.sex)}的。」你装作没听见。` : ''}`; }
    if (W.k === 'pt' && by) { eff({ h: -4 }); return `${by.name}半年没给你打电话。过年发来一条短信：「${me()}，保重身体。」`; }
    if (W.k === 'live' || W.k === 'kid') { const p = ptNow(); if (!p) return null; return W.k === 'live' ? `${p.name}把居住权的登记证明锁进了抽屉，说：「这下我心里踏实了。」` : `${p.name}开始悄悄攒钱，存折放在${p.sex === 'F' ? '娘家' : '老家'}侄子那里。你知道，没说破。`; }
    if (W.k === 'equal') { eff({ h: 2 }); return `你住院那几天，${ks.length >= 3 ? '几个孩子' : '两个孩子'}排了班，一人三天，谁也不多，谁也不少。`; }
    if (ks.length >= 2) { eff({ h: -5 }); return { t: `你住院的时候，听见${ks[0].name}和${ks[1].name}在走廊里压着声音吵架，吵的是那套房子。你闭着眼睛，假装睡着了。`, k: 'bad' }; }
    return null;
  } },

  // ---- 趁还走得动（lasttrip）：一件事引出来；没去成的，后来再也没去成 ----
  { id: 'tripCall', a: [70, 84], once: 1, w: 3, c: () => doneAge('lasttrip') == null && !lateBusy() && S.st.hl >= 45 && !S.flags.disabled && S.flags.oldLive !== 'home' && tripOpts().length > 0, run: () => {
    soon('lasttrip');
    return pick(['体检的医生看着你膝盖的片子说，磨得厉害了，「想去哪儿，趁现在。」', '老同学群里，又有一个人的头像变成了黑白的。', '楼下一起晒太阳的老伙计，上个月还说要去看海，这个月人就住进了医院。',
      `${S.loc.city}入了冬。你站在窗前看了很久，想起有几个地方，说了一辈子要去，一直没去。`]);
  } },
  { id: 'tripMiss', a: [74, 105], once: 1, w: 4, c: () => { const T = late().trip; return T?.k === 'stay' && S.age - T.at >= 3; }, run: () => {
    const T = late().trip; eff({ h: -2 });
    if (T.pal && S.ppl?.pal && !S.ppl.pal.alive) return `${T.pal}走了以后，你常想起那年说好要去${T.place}看${ta(S.ppl.pal.sex)}。「明年吧」，你说过好几回。`;
    if (T.place === S.home.city) return `腿脚一年不如一年，回${T.place}的那一趟，终究没成行。电视里一放${T.place}的新闻，你就把声音开大一点。`;
    return `腿脚一年不如一年，那趟${T.place}，终究没去成。电视里一放${T.place}，你就把声音开大一点。`;
  } },

  // ---- 身后事（grave）：一件事引出来，几年以后去看那块地 ----
  { id: 'graveCall', a: [80, 96], once: 1, w: 3, c: () => doneAge('grave') == null && !lateBusy() && graveOpts().length >= 2, run: () => {
    soon('grave');
    const pl = S.ppl?.pal;
    // 住养老院的：身后事是从同屋的老人身上想起来的
    if (S.flags.oldLive === 'home') return pick([`${ptNow() ? '隔壁屋' : '同屋'}的老人夜里走了。第二天一早，那张床就换上了新床单。`, '养老院里又办了一回后事。护工收拾遗物的时候，你在门口看了很久：一个人一辈子，装了两个纸箱。']);
    if (pl && !pl.alive && pl.fell != null && pl.made == null) return `清明，你第一次去给${pl.name}上坟。${ta(pl.sex)}走的时候，你没去送。你在碑前站了很久，说：「那件事，早就不怪你了。」`;
    return pl && !pl.alive && S.done.palGone != null ? `清明去给${pl.name}上坟。` + seedSay('palGrave', [`${ta(pl.sex)}的墓碑上落满了灰，你用袖子擦了擦，在旁边坐了很久。`, `你带了一瓶${ta(pl.sex)}以前爱喝的酒，倒了一半在碑前，剩下的自己喝了。`,
      `碑上的照片是${ta(pl.sex)}${photoAge(S.done.palGone)}时候拍的。你看着那张照片，想，自己现在比${ta(pl.sex)}那时候老多了。`]) : pick([tibetan() ? '去寺里给爸妈点灯，回来的路上腿软，歇了三回。' : `${rite() === 'han' ? '清明' : ''}去给爸妈上坟，${S.home.kind === 'rural' && !plainHome() ? '下山的时候' : '回来的路上'}腿软，歇了三回。`, '老同学群里又少了一个人。你翻着群成员，数了数还剩几个。']);
  } },
  { id: 'graveBack', a: [82, 110], once: 1, w: 5, c: () => { const G = late().grave; return !!G && G.k !== 'none' && S.age - G.at >= 2; }, run: () => {
    const G = late().grave, p = S.fam.partner, k = closest();
    const R = rite();
    if (G.k === 'rite' || G.k === 'here') return `${k ? `${k.name}陪你` : '你'}去了一趟寺里，给自己点了一盏灯。喇嘛问你还有什么放不下的，你想了想，说没有了。`;
    if (G.k === 'pt' && p) return p.alive ? (R === 'muslim' ? `你和${p.name}去${yard()}看好了两块挨着的地。${p.name}说：「这儿安静。」` : `你和${p.name}去公墓挑了一块双人墓，朝南。${p.name}嫌贵，你说：「一辈子就买这一回。」`)
      : R === 'han' && S.done.redName != null ? `去${p.name}的墓前坐了一下午，把碑上你自己名字的红字，又描了一遍。` : `去${p.name}的坟前坐了一下午，跟${ta(p.sex)}说：「再等等。」`;
    // 爸妈的骨灰放的是公墓的格位（echoes.ts 的 parFuneral）：订的是旁边那一格，不是「坟边的一块地」
    if (G.k === 'par') return `${k ? `${k.name}陪你` : '你'}${awayFromHome() ? `回了一趟${S.home.city}` : R === 'muslim' ? `去了一趟${yard()}` : S.home.kind === 'rural' ? `去了一趟${R === 'mongol' ? '家里的老坟地' : hill()}` : '去了一趟公墓'}，`
      + (S.done.parNiche != null && S.home.kind !== 'rural' && R === 'han' ? '在爸妈那一格的旁边，订下了一个格位。你伸手摸了摸那块小小的石板，说：「挨着就好。」' : '在爸妈的坟边看好了一块地。你在那儿站了很久，说：「这儿向阳。」');
    return k ? `${k.name}说以后清明不知道去哪儿看你。你说：「想我了，就去那棵树底下站一会儿。」` : null;
  } },

  // ---- 发小、初恋、小时候的同学：五十年以后的同学会 ----
  // 哪一年聚按种子定（64 到 74 岁之间）：原来一满 64 岁就聚，三局的初恋都是 64 岁那年在同学会上见到
  { id: 'oldReunion', a: [64, 76], once: 1, w: 4, c: () => S.age >= seedPick('reunionA', [[64, 1], [66, 1], [68, 1], [70, 1], [72, 1]]) && S.edu >= 1 && !S.flags.disabled && S.flags.oldLive !== 'home' && !!(S.ppl?.crush || S.ppl?.pal), run: () => {
    const P = S.ppl, c = P.crush, p = P.pal, K = S.flags.kid || {}, out: string[] = [];
    // 谁张罗的、怎么聚的，换几种说法（原来十局里八局都是同一桌「毕业五十年」，后来六局里三局是「体育委员一个一个打电话约的」）；
    // 按种子挑（不耗随机数），只读完小学的是小学同学
    const sch = S.edu >= 2 ? '初中' : '小学', home = S.home.city;
    const intro = seedSay('oldReunion', [`${sch}同学聚会，班长张罗的，说是「毕业五十年」。全班四十几个人，来了${ri(17, 25)}个，有${ri(4, 9)}个已经不在了。`,
      `一个在老家开饭店的老同学，把能找到的${sch}同学都拉进了一个群，说今年无论如何要聚一回。那天来了${ri(14, 22)}个，包间挤得满满的。`,
      `${sch}同学聚会，是当年的体育委员一个一个打电话约的。有几个电话打过去，接的是家里人，说人已经走了好几年了。来的人里，有一半你得看胸前的名牌才认得出。`,
      `一个老同学的孙女帮着建了个群，${sch}的同学一个一个被找了回来。聚会那天，大家先在母校门口拍了张合照。学校早就翻修过了，只有门口那棵树还是原来那棵。`,
      `母校办校庆，请老校友回去。你们那一届来了十几个，被安排坐在操场边上的第一排，听台上的小学生朗诵。散了以后，几个人溜到当年的教室门口，往里看了半天。`,
      `当年的班主任过八十大寿，学生们凑钱在${home}订了两桌。老师耳朵背了，却一个一个叫得出名字，叫到你的时候，还说起你当年${seedSay('teacher80', ['上课偷看小说', '把粉笔头扔进了墨水瓶', '期末考了全班第一'])}。`,
      `有个老同学在${home}的老城区开了一家茶馆，说给大家留了个包间，每月第一个星期六，谁有空谁来。你第一次去，一屋子人，有一半你叫不出名字。`]);
    out.push(intro);
    // 散场站在哪儿门口：茶馆的是茶馆，回母校的是校门口（原来一律「站在饭店门口」）
    const door = intro.includes('茶馆') ? '茶馆门口' : intro.includes('母校') ? '校门口' : '饭店门口';
    // 发小：各条命运到了这一桌上也不一样（echoes.ts 的 palFate）
    if (p && p.alive) {
      const t = p.sex === 'M' ? '他' : '她';
      out.push(p.fate === 'fall' && p.fell != null && p.made == null ? `${p.name}也来了。你们隔着一张桌子，谁也没先开口。`
        : p.fate === 'abroad' ? (p.close >= 40 ? `${p.name}从${p.city}回来了，一桌人围着${t}问东问西。${t}一直拉着你，说回来就是想见你。` : `${p.name}没回来，在群里发了一段视频，背景是外国的街道。`)
        : p.fate === 'far' && p.close < 40 ? `有人问起${p.name}，说${t}好像还在${p.city}，谁也没有${t}的电话。`
        : p.fate === 'rich' && p.close >= 40 ? `${p.name}也来了，派车把几个腿脚不好的老同学一个一个接了过来。散场的时候，${t}搂着你的肩膀，说这一桌人里，${t}最想见的是你。`
        : p.close >= 40 ? `${p.name}和你坐在一起，还像当年那样挨着。` : `${p.name}也来了，你们隔着两张桌子，点了点头。`);
    } else if (p && p.fate === 'early') out.push(`有人提起了${p.name}，说${p.sex === 'M' ? '他' : '她'}要是还在……一桌人都安静了一会儿。`);
    else if (p) out.push(seedSay('reunionPal', [`${p.name}的座位空着，有人在那儿放了一杯酒。`, `有人带来了一张${p.name}年轻时候的照片，立在桌子中间。照片里的人还是二十来岁。`, `举杯的时候，有人说：「这一杯，敬${p.name}。」一桌人都站了起来。`]));
    const pt = S.fam.partner;
    if (c && pt && pt.name === c.name) out.push(!pt.alive ? `大家都没提${c.name}，敬酒的时候，有人拍了拍你的肩膀。` : S.fam.married ? `${c.name}挽着你进来，老同学们起哄：「当年就看出来了！」` : `${c.name}也来了，坐得离你远远的。`);
    else if (c && c.alive) {
      const t = ta(c.sex);
      if (K.kidCrush === 'note' && S.flags.crushOk) out.push(`${c.name}拄着拐杖进来，坐下第一句话就问你：「那张纸条，你还留着没有？」`);
      else if (K.kidCrush === 'note') out.push(`有人又提起当年那张被班主任没收的纸条，${c.name}笑得直拍桌子。`);
      // 藏在心里的那一位：几种说法按种子挑（原来三局都是同一句「坐在你斜对面，满头白发」）
      else if (K.kidCrush === 'secret') out.push(seedSay('reunionCrush', [`${c.name}坐在你斜对面，满头白发。你想起十三岁那年，在作业本背面写过${t}的名字，又用橡皮擦掉了。`,
        `合影的时候，${c.name}正好站在你前面。你看着${t}的白头发，想起那年写在作业本背面、又用橡皮擦掉的名字。这件事，到今天也没人知道。`,
        `有人说起当年班上谁喜欢谁，一桌人哄笑。说来说去，没人提到你。你看了一眼${c.name}，${t}正低头给旁边的人夹菜。`,
        `${c.name}也来了，跟你握了握手，问你身体怎么样。你说挺好。几十年了，你还是不太敢看${t}的眼睛。`]));
      else out.push(`${c.name}也来了，${pick(c.sex === 'F' ? ['笑起来眼睛还是弯弯的。', '头发全白了，说话还是那么快，一桌人都插不上嘴。'] : ['头发白了，嗓门还是那么大。', '背有点驼了，跟你握手的时候，还是有点不好意思。'])}`);
    }
    if (K.kidBully === 'stand') out.push('当年被堵在厕所门口的那个同学，端着酒杯走过来，敬了你一杯，什么也没说。');
    // 十几岁时替 Ta 出过头的同桌（content/yearcards.ts）：前些年的同学会上已经敬过你一回
    const D = S.ppl?.desk;
    if (D?.alive && S.yc?.desk?.k === 'stand' && S.done.ycDeskToast != null) out.push(`${D.name}又端着杯子过来敬你，这一回杯子里是茶。`);
    out.push(pick(['散场的时候，大家说好五年以后再聚。谁都没说出口：下一回，不知道还能来几个。', `散场的时候天已经黑了。一群老人站在${door}，谁也不先走，最后是被孩子们一个一个接回家的。`, '临走前，有人提议唱一首当年的歌。唱到一半好几个人忘了词，就那么哼着唱完了。']));
    eff({ h: 3, so: 2 });
    return out.join('');
  } },

  // ---- 讲了一辈子的那件事 ----
  { id: 'oldTale', a: [80, 105], once: 1, w: 4, c: () => !!taleOf() && !!listener(), run: () => {
    const t = taleOf(), n = listener();
    eff({ h: 2 });
    return chance(0.5) ? `你又讲起了${t}。${n}说这个故事听了不下二十遍了，还是搬了个小板凳，坐着听你讲完。`
      : `你又讲起了${t}，讲到一半，忘了讲到哪儿了。${n}接着往下讲，一个字都没差。`;
  } },

  // ---- 一个人过的晚年 ----
  // 不打算结婚的人：几个一个人过的老同学搭伙（原来在 echoes.ts，结了婚的也会遇到；搭伙的人现在有了名字，后来住养老院、走了都接得上）
  { id: 'soloOld', a: [60, 82], once: 1, w: 4, c: () => !!S.flags.noWed && !S.fam.married && !S.fam.dating, run: () => {
    const sex: Sex = chance(0.6) ? S.sex : S.sex === 'M' ? 'F' : 'M';
    const m = late().mate = { name: makeName(sex, S.eth, undefined, S.birthYear, [S.name]).full, sex, at: S.age, alive: true };
    eff({ h: 3, so: 2 });
    return { t: `和几个同样一个人过的老同学搭起了伙，每周轮流做东吃一顿饭，张罗的是${m.name}。说好了，以后住同一家养老院。`, k: 'good' };
  } },
  // 当年说好住同一家养老院：住进去的头两年
  { id: 'mateHome', a: [62, 105], once: 1, w: 12, c: () => !!late().mate && S.flags.oldLive === 'home' && S.age - (S.done.dec_oldcare ?? S.age) <= 2, run: () => {
    const m = late().mate;
    if (m.alive) { eff({ h: 4, so: 3 }); return { t: `住进养老院那天，${m.name}在门口等你。当年说好住同一家，${ta(m.sex)}先来了半年，把隔壁那间屋给你占着。`, k: 'good' }; }
    eff({ h: -2 }); return `当年说好住同一家养老院的那几个老同学，最后只来了你一个。${m.name}${S.age - (m.gone ?? S.age) >= 2 ? '前几年' : '前些日子'}就走了。`;
  } },
  { id: 'mateGone', a: [75, 105], once: 1, w: 1, c: () => { const m = late().mate; return !!m && m.alive && S.age - m.at >= 6; }, run: () => {
    const m = late().mate; m.alive = false; m.gone = S.age; eff({ h: -4, so: -2 });
    if (S.flags.oldLive === 'home' && S.done.mateHome != null) return { t: `${m.name}走了。隔壁那间屋，第二天就住进了新人。搭伙吃饭那些年，${ta(m.sex)}总说自己做的红烧肉最好吃，其实是你做的好吃，你一直没跟${ta(m.sex)}说。`, k: 'loss' };
    return { t: `${m.name}走了。每周轮流做东的那顿饭，从四个人吃到三个人，又吃到两个人。这个星期轮到你做东，你还是做了两个人的菜。`, k: 'loss' };
  } },
  // 谁来签字（guard）：住院时没有家属签字，引出来；几年以后看得出托付得怎么样
  { id: 'guardCall', a: [66, 88], once: 1, w: 2, c: () => doneAge('guard') == null && !lateBusy() && lonely(), run: () => {
    soon('guard');
    const h = S.flags.oldLive === 'home';
    return pick([`做白内障手术，护士拿来一张知情同意书，问家属在哪儿。${kidsAlive().some(k => k.age >= 18) ? '你说孩子在外地，赶不回来' : '你说没有家属'}。最后是${h ? '养老院的院长' : '社区的人'}赶来签的字。`, '夜里突然头晕得站不住，你自己打了120。急诊的医生问：「家里人呢？」你说：「就我一个。」']);
  } },
  { id: 'guardBack', a: [68, 105], once: 1, w: 5, c: () => { const g = late().guard; return !!g && S.age - g.at >= 2; }, run: () => {
    const g = late().guard, w = g.who, sur = ['王', '李', '张', '刘', '陈'][S.age % 5];
    if (g.k === 'kin' && w) { eff({ h: 3 }); return { t: `${w.name}每个月来一趟，拎一箱牛奶，坐半个小时就走。有一回你住院，听见${ta(w.sex)}在走廊上打电话：「我${w.call}住院了，这几天我走不开。」你在病房里听着，心里一热。`, k: 'good' }; }
    if (g.k === 'pal' && w) {
      if (frAlive(w)) { eff({ h: 2 }); return `${w.name}住院了，这回换你去签的字。你拄着拐杖站在护士站，一笔一画写自己的名字。${ta(w.sex)}躺在床上笑：「这下扯平了。」`; }
      eff({ h: -3 }); return { t: `${w.name}先走了。那份公证书还压在你的抽屉里，监护人那一栏上的名字，再也签不了字了。`, k: 'loss' };
    }
    if (g.k === 'org') return S.flags.oldLive === 'home' ? `养老院的社工小${sur}每个星期来你屋里坐一会儿，问你药吃了没有，存折上的钱够不够。临走总说：「有事按铃。」`
      : `社区的小${sur}每个月来一次，量血压，看看冰箱里还有没有吃的。走的时候总说：「有事打这个电话。」你把那个号码抄在了日历上。`;
    eff({ h: -2 }); return '又住了一回院。还是社区的人来签的字，这回换了个年轻人，不认识你，签完就走了。';
  } },

  // ---- 九十岁以后：快进过去的十年里，留几件有分量的事 ----
  // 四世同堂：第一个孙辈也当了爸妈
  { id: 'ggk', a: [75, 110], once: 1, w: 6, c: () => { const g = late().gk; return !!g && gkAge(g) >= 27; }, run: () => {
    const g = late().gk; eff({ h: 5, so: 2 });
    return { t: `${g.nick}的孩子出生了。满月那天，${g.nick}抱着孩子来看你，让孩子叫「太${gpW(g)}」。孩子当然还不会叫。你把孩子接过来，手抖得厉害：${g.nick}刚生下来的时候，也是这么小一点。`, k: 'good' };
  } },
  { id: 'ninety', a: [90, 90], once: 1, w: 30, run: () => {
    const ks = kidsAlive().filter(k => !k.ex && k.age >= 18), p = ptNow(), pl = pal(), n = S.flags.grandkids || 0, four = S.done.ggk != null;
    eff({ h: 4, so: 2 });
    const old = pl && pl.close >= PAL_KEPT ? `${pl.name}也来了，拄着拐杖坐在你旁边。两个九十岁的人，你看我，我看你，笑出了声。` : '';
    if (S.flags.oldLive === 'home') return { t: `九十岁生日。养老院给这个月过生日的老人一起过，你坐在最中间，院长说你是院里年纪最大的。${ks.length ? `${ks[0].name}${ks[0].age >= 60 ? '一早就' : '请了假'}赶来，给你剥了一个橘子，一瓣一瓣递到你手里。` : '大家鼓掌，你也跟着鼓掌。'}${old}`, k: 'good' };
    if (ks.length) return { t: `九十大寿。${ks.length >= 2 ? '孩子们' : ks[0].name}在饭店订了${n >= 2 ? '三' : '两'}桌，${n ? '孙辈们一个一个上来给你拜寿' : '亲戚们一个一个上来敬酒'}。蛋糕上插着「9」和「0」两根蜡烛，你吹了三回才吹灭。${p ? `${p.name}坐在你旁边，抢着替你切蛋糕。` : ''}拍全家福的时候，${four ? '四代人站了三排' : '一家人挤成两排'}，你坐在最中间，不知道该往哪儿看。${old}`, k: 'good' };
    return { t: `九十岁生日。${rural() ? '村里' : '社区'}的人提着蛋糕上门，说九十岁以上的老人每个月有一笔高龄津贴。临走拍了张照片，说要贴在宣传栏上。${p ? `你和${p.name}换了身干净衣服，并排坐着，对着镜头笑了笑。` : '你换了件干净衣服，对着镜头笑了笑。'}${old}`, k: 'good' };
  } },
  // 最后一个：毕业五十年那一桌老同学（oldReunion），就剩你了
  { id: 'lastOne', a: [86, 110], once: 1, w: 5, c: () => !pal() && S.edu >= 1, run: () => {
    eff({ h: -3 });
    if (S.done.oldReunion != null) return { t: seedSay('lastOne0', ['老了以后的那次同学聚会，后来又聚过两回，一回比一回少。', '那次同学聚会以后，大家说好五年一聚。第二回来了一桌，第三回只坐满了半桌。', '同学群里的人，一年比一年少说话。']) + seedSay('lastOne', ['今年清明，那天坐在你旁边的老同学，家里人打来电话，说人走了。那一桌人，就剩你了。', '最后一个跟你还通电话的老同学，上个月也走了。那一桌人，就剩你了。', '今年过年，你在群里发了一句「新年好」，没有一个人回。那一桌人，就剩你了。']), k: 'loss' };
    return { t: '老同学群里很久没有人说话了。你点开群成员一个一个往下翻，最后在群里发了一句「还有人吗」。到晚上，也没有人回。', k: 'loss' };
  } },
  { id: 'hundred', a: [100, 100], once: 1, w: 40, run: () => {
    const ks = kidsAlive().filter(k => !k.ex), four = S.done.ggk != null;
    eff({ h: 5 });
    const hang = S.flags.oldLive === 'home' ? `院长把匾挂在了养老院的大厅里${ks.length ? `，${ks.length >= 2 ? '孩子们' : ks[0].name}在匾底下陪你拍了张照` : ''}` : ks.length ? `${ks.length >= 2 ? '孩子们' : ks[0].name}把匾挂在了${rural() ? '堂屋' : '客厅'}正中间` : '匾挂在了你的床头';
    return { t: `一百岁。${rural() ? '镇上' : '区里'}的干部敲着锣送来一块「寿」字匾和一个红包，${hang}。${four ? '四代人挤了一屋子，最小的那个问你，' : '有人问你，'}一百岁是什么感觉。你想了想，说：「就是一觉一觉睡过来的。」`, k: 'good', x: 1 };
  } },
];

/** 回响事件属于哪个领域（events.ts 的 EV_DOM）：格子放在那里，这类事更常遇到 */
export const LATE_DOM: Record<string, string> = { gkAsk: 'family', aloneLife: 'family', oldReunion: 'social', oldTale: 'family', soloOld: 'social' };
