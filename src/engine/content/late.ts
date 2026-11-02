// 晚年：后半生真正的岔路口，和把前半生接回来的回响（见 AGENTS.md「少而重的选择」「回响」）。
// 原来 63 岁「退休以后」、78 岁「晚年」之后，时间线上几乎只剩日常片段。这里放五个一生只问一次的岔路口（每一局多半只遇到其中两三个）：
// · 带孙辈（gkcare）：第一个孙辈出生、你已经退休，孩子来问能不能帮着带。去孩子那边带 / 送回来带 / 出钱 / 不带，
//   代价是自己的身体、和老伴分开、和孩子的亲疏；几年以后孙辈上学、问起你小时候、考上大学，都回来；
// · 老伴走后（widow）：守着这个家 / 搬去和孩子住 / 回老家去 / 再找个老伴（黄昏恋：玩家自己的婚恋抉择，不问就是守着这个家）；
// · 房子留给谁（will）：两个以上成年的孩子、或者再婚的老伴和孩子，名下有房。留给儿子 / 照顾你的那个 / 平分 / 先不立，
//   孩子们的亲疏跟着变，几年以后在你面前看得出来；
// · 趁还走得动（lasttrip）：去看发小、去当年没去成的那座城市、回出生的地方，还是哪儿也不去；
// · 身后事（grave，八十岁以后）：和老伴葬在一起 / 回去葬在爸妈旁边 / 树葬，不给孩子添麻烦。
// 回响事件和 echoes.ts 的一样排进每年的随机事件位置（events.ts 并进 EVENTS）；抉择由 decisions.ts 并进 DEC，
// 状态触发的两个（带孙辈、老伴走后）每个月开始时由 lateMonth 判定，事件引出的三个（遗嘱、远行、身后事）由事件 soon() 排进来。
import type { Kid, Sex } from '../types';
import { S } from '../state';
import { chance, clamp, pick, ri, wpick } from '../rng';
import { eff } from '../stats';
import { wan } from '../format';
import { nowM } from '../calendar';
import { PBY } from '../data';
import { kidsAlive, sibsAlive } from '../family';
import { kidClose } from '../actions';
import { awayFromHome, placeInc } from '../place';
import { makePartner, soon } from '../romance';
import { goHomeOld } from '../turns';
import { liquidBalance } from '../accounts';

declare module '../types' {
  interface Life { late?: Late }
  interface Kid {
    city?: string;  // 成家以后住在哪座城市（第一次用到时定下：带孙辈、遗嘱）
    tie?: number;   // 晚年的事，孩子一直记着：帮没帮着带孩子、房子留给了谁。和 help 一样加在亲疏的目标值上（actions.ts 的 closeYear）
  }
}
/** 第一个孙辈。of：是哪个孩子的孩子；care：带孙辈的抉择选了什么（go 去孩子那边、back 送回来、pay 出钱请保姆、no 不带） */
interface GK { nick: string; sex: Sex; of: string; ofSex: Sex; bornM: number; at: number; care?: 'go' | 'back' | 'pay' | 'no'; apart?: number; done?: number }
interface Late {
  gk?: GK;
  wid?: { at: number; m: number };                         // 丧偶：几岁、出生后第几个月（这个文件第一次看到的那个月）
  alone?: { k: string; at: number; pt: string };           // 老伴走后怎么过的；pt：走了的是谁
  look?: number;                                           // 想再找个老伴：到这个月介绍一个人
  will?: { k: string; at: number; to?: string; by?: string }; // 遗嘱：怎么立的、几岁、房子给了谁、没拿到的那一位
  trip?: { k: string; at: number; place: string; pal?: string }; // 趁还走得动：去了哪儿（stay 是没去，place 是最想去的那个地方）
  grave?: { k: string; at: number };                       // 身后事：葬在哪儿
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

// ===== 孙辈 =====
const NICK: Record<Sex, string[]> = { M: ['豆豆', '乐乐', '壮壮', '小宝', '浩浩', '多多', '果果', '球球'], F: ['朵朵', '妞妞', '糖糖', '贝贝', '安安', '甜甜', '小雨', '果果'] };
const gkW = (g: GK) => g.ofSex === 'M' ? (g.sex === 'M' ? '孙子' : '孙女') : (g.sex === 'M' ? '外孙' : '外孙女');
const gpW = (g: GK) => g.ofSex === 'M' ? (S.sex === 'M' ? '爷爷' : '奶奶') : (S.sex === 'M' ? '外公' : '外婆');
const gkAge = (g: GK) => Math.floor((nowM() - g.bornM) / 12);
const gkOf = (g: GK) => kidsAlive().find(k => k.name === g.of);
/** 孩子成家以后住在哪座城市：在大城市、省会的，一部分就在身边；读了本科的多去大城市（估计） */
function kidCity(k: Kid) {
  if (k.city) return k.city;
  const big = S.loc.kind === 'big', cap = S.loc.kind === 'capital', pc = PBY[S.home.p].cities[0];
  if ((big || cap) && chance(big ? 0.55 : 0.35)) return (k.city = S.loc.city);
  const p = k.path || '';
  const w: [string, number][] = p.includes('本科') ? [['深圳', 3], ['上海', 2], ['北京', 2], ['杭州', 2], ['广州', 2], [pc, 3]]
    : p.includes('大专') ? [[pc, 4], ['深圳', 1], ['广州', 1], ['杭州', 1]] : [[pc, 2], ['深圳', 2], ['广州', 2], ['苏州', 1]];
  return (k.city = wpick(w));
}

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
  return w.at >= 55 && !S.fam.married && !S.fam.dating && !S.cand && !!S.fam.partner && !S.fam.partner.alive
    && nowM() - w.m >= 5 && S.flags.oldLive == null;
}
/** 晚年的岔路口最近两年里问过没有：遗嘱、远行由事件引出，别和别的岔路口挤在同一年 */
const lateBusy = () => ['gkcare', 'widow', 'will', 'lasttrip', 'grave'].some(id => doneAge(id) != null && S.age - doneAge(id) < 2);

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
      if (!same) ch.push({ k: 'back', label: `让${k.name}把${g.nick}送回来带`, sub: `${g.nick}跟着你长大，一年见不了几次爸妈`, w: rural() || S.loc.kind === 'city' ? 1.5 : 0.5, tilt: { c: 0.2 } });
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
        if (c.same) return `每天早上七点出门，坐四站公交去${kd.name}家，晚上洗完碗再回来。${g.nick}会叫的第一个人，是「${gp}」。`;
        return `拎着两个大包去了${c.city}，住进了${kd.name}家的次卧。${c.ptStay ? `${p.name}送你到车站，说：「我一个人饿不着。」` : p ? `${p.name}也跟着去了，老两口挤在一间屋里。` : ''}${g.nick}会叫的第一个人，是「${gp}」。`;
      }
      if (k === 'back') {
        tie(kd, 5); eff({ h: 3, hl: -2 });
        return `${kd.name}把${g.nick}送了回来。${t}走的那天，${g.nick}睡着了，没哭。家里又有了小孩的哭声，${kd.name}每个月往家里打钱，过年回来一次。`
          + (S.flags.lb ? `你小时候，也是${S.flags.carer || '家里的老人'}这样把你带大的。` : '');
      }
      if (k === 'pay') { eff({ money: -c.fee }); tie(kd, 2); return `你给${kd.name}转了${wan(c.fee)}，让${t}请个保姆。${t}在电话里说了声「谢谢${me()}」，客客气气的。`; }
      tie(kd, -6); eff({ h: 1 });
      return `你跟${kd.name}说，带了${t}这么多年，想歇歇了。电话那头安静了一会儿，${t}说：「那我问问${kd.sex === 'M' ? '她' : '他'}妈。」`;
    },
  },

  widow: {
    fork: true,
    build: () => {
      const p = S.fam.partner; if (!p || p.alive || S.fam.married) return null;
      const k = closest(), many = grown().length >= 2, t = ta(p.sex), mo = nowM() - late().wid.m + 1;
      const there = !!S.flags.grandHelp && k; // 退休以后已经搬去孩子那边了
      const ch: any[] = [there ? { k: 'stay', label: `接着住在${k.name}家`, sub: '有人照应 · 住在别人家，凡事要看脸色', w: 3, tilt: { a: 0.2 } } : { k: 'stay', label: '守着这个家', sub: '一个人住，自在，也冷清', w: 2.5, tilt: { n: 0.2, c: 0.2 } }];
      if (k && !there) { const c = kidClose(k); ch.push({ k: 'kid', label: `搬去和${k.name}住`, sub: c < 35 ? `${k.name}很少联系，没提过这件事` : `有人照应 · 住在别人家，凡事要看脸色`, off: c < 35, w: 2 * clamp(c / 70, 0.3, 1.5), tilt: { a: 0.3 } }); }
      if (awayFromHome() && !S.flags.disabled) {
        const s = sibsAlive()[0], pl = pal();
        ch.push({ k: 'home', label: `回${S.home.city}去`, sub: `${pl && pl.fate === 'home' ? `${pl.name}还在那边 · ` : s ? `${s.rel}还在那边 · ` : ''}离孩子远了`, w: 1.2, tilt: { r: -0.3 } });
      }
      ch.push({ k: 'love', label: '再找个老伴', sub: k ? `${many ? '孩子们' : k.name}未必同意` : '找个能说话的人', w: 0.6, tilt: { e: 0.4, r: 0.2 } });
      return {
        title: '老伴走后',
        body: `${p.name}走了${mo >= 12 ? '一年' : `${mo}个月`}了。${pick([`${t}的拖鞋还摆在门口，你一直没收。`, '晚上屋里太静，你把电视开着，人坐在阳台上。', `做饭还是习惯做两个人的，剩下的那一份，第二天热了自己吃。`])}${k ? `${many ? '孩子们' : k.name}打电话来，问你以后怎么打算。` : '往后的日子，就剩你一个人了。'}`,
        choices: ch.slice(0, 4), ctx: { kid: k?.name, there },
      };
    },
    apply: (k, c) => {
      const p = S.fam.partner, G = late(), kd = kidsAlive().find(x => x.name === c.kid);
      G.alone = { k, at: S.age, pt: p.name };
      if (k === 'kid' && kd) {
        // 住处已经定了：78 岁的「晚年」（住养老院还是自己住）不再问
        S.flags.oldLive = 'kid'; S.done.dec_oldcare ??= S.age; tie(kd, 3); eff({ so: 3, h: 1 });
        return `把家里锁了，搬去了${kd.name}${kd.city ? `在${kd.city}的` : ''}家。${ta(kd.sex)}把朝南的那间屋腾了出来，床上铺的是新买的床单。`;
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
      if (c.there) { G.alone.k = 'kid'; eff({ so: 1 }); return `${kd ? kd.name : '孩子'}说：「${me()}，你就安心住着。」你把${p.name}的照片摆在了次卧的床头。`; }
      eff({ so: -2 });
      return `${p.name}的东西，你一样一样收进了柜子里，只留下${p.sex === 'M' ? '他的茶杯' : '她的老花镜'}，还放在原来的地方。`;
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
        body: `你名下有一套${where}的房子，估价约${wan(v)}。${ks.map(k => `${k.name}${k.city && k.city !== S.loc.city ? `在${k.city}` : '离得近'}`).join('，')}。${c && kidClose(c) >= 60 ? `平时来得最勤的是${c.name}。` : ''}${past}`,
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
        G.will.to = undefined; return '遗嘱的事想了几个晚上，还是没立。「到时候再说吧。」';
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
      return '遗嘱的事想了几个晚上，还是没立。「都是一家人，到时候让他们自己商量。」';
    },
  },

  lasttrip: {
    fork: true,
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
      if (k === 'stay') { G.trip = { k, at: S.age, place: o[0].place, pal: o[0].k === 'pal' ? pl?.name : undefined }; return '想了想，哪儿也没去。「明年吧，明年天暖和了再说。」'; }
      G.trip = { k, at: S.age, place: t.place, pal: k === 'pal' ? pl?.name : undefined };
      eff({ money: -c.x, hl: -2, h: 5 });
      const we = p ? `你和${p.name}` : '你';
      if (k === 'pal' && pl) {
        pl.close += 15;
        const owed = pl.loan && pl.loan.back == null ? '当年借的那笔钱，谁也没提。' : '';
        if (pl.fate === 'home') return { t: `回${t.place}看${pl.name}。${ta(pl.sex)}骑着电动三轮来车站接${p ? '你们' : '你'}，头发全白了。你们去小时候的学校门口坐了一下午，说的全是那时候的事。${owed}`, k: 'good' };
        return { t: `${we}坐了${t.place === '北京' || t.place === '上海' ? '五个小时' : '大半天'}的高铁去${t.place}看${pl.name}。${ta(pl.sex)}的孙子都上初中了。你们喝了一顿酒，${ta(pl.sex)}喝多了，拉着你说：「那年我们约好考同一所高中，你还记不记得？」${owed}`, k: 'good' };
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

  // 身后事：葬在哪儿。老伴、爸妈、孩子，三头只能顾一头
  grave: {
    fork: true,
    build: () => {
      const o = graveOpts(); if (o.length < 2) return null;
      const k = closest();
      return {
        title: '身后事',
        body: `${S.age}岁了。${k ? `${k.name}吞吞吐吐了半天，还是问了：「${me()}，以后……你想在哪儿？」` : '你把存折、房产证、户口本放进一个铁盒子里，想了想，又拿出一张纸，开始写以后的事。'}`,
        fact: '2016年民政部等九部门发文，推行树葬、海葬、骨灰深埋等节地生态安葬',
        choices: [...o.map(x => ({ k: x.k, label: x.label, sub: x.sub, w: x.w, tilt: x.tilt })), { k: 'none', label: '还早，不想这些', sub: '', w: 0.6, tilt: { n: 0.3 } }],
      };
    },
    apply: k => {
      const G = late(), p = S.fam.partner, kd = closest(), r = S.home.kind === 'rural';
      G.grave = { k, at: S.age };
      if (k === 'pt') { eff({ h: 2 }); return p.alive ? `你和${p.name}说好了，以后葬在一起。${p.name}说：「下辈子还找你。」你说：「下辈子再说。」` : `以后和${p.name}葬在一起。碑上你的名字早就刻好了，描的是红字。`; }
      const away = awayFromHome();
      if (k === 'par') return `以后${away ? `回${S.home.city}，` : ''}${r ? '葬在后山，挨着爸妈' : '葬在爸妈旁边'}。${kd && away ? `${kd.name}说：「那以后清明，我们就回${S.home.city}。」` : ''}`;
      if (k === 'green') { if (kd) tie(kd, -1); return `以后不立碑，骨灰埋在${pick(['公墓的一棵树底下', '一片松树林里'])}。${kd ? `${kd.name}不太同意，你说：「你们忙，别为了我每年跑一趟。」` : '你说，一辈子麻烦别人够多了。'}`; }
      return '你摆摆手：「还早呢，不说这个。」';
    },
  },
};

/** 身后事的几条路：老伴（墓地买好了的写清楚）、爸妈那边（都走了才说得上）、树葬 */
function graveOpts() {
  const o: { k: string; label: string; sub: string; w: number; tilt?: any }[] = [], p = S.fam.partner, F = S.fam;
  const wed = p && (S.fam.married || p.alive === false && S.flags.widowed != null); // 结着婚，或者丧偶（离了婚的不算）
  if (wed) o.push({ k: 'pt', label: `和${p.name}葬在一起`, sub: p.alive ? '买一块双人墓' : S.flags.widowed >= 50 ? '墓地早就买好了，碑上已经刻了你的名字' : `${p.name}的墓在${S.loc.city}`, w: 2.5, tilt: { a: 0.2 } });
  if (!F.mom.alive && !F.dad.alive) {
    const away = awayFromHome(), r = S.home.kind === 'rural';
    o.push({ k: 'par', label: away ? `回${S.home.city}，葬在爸妈旁边` : '葬在爸妈旁边', sub: `${wed ? `离${p.name}远了 · ` : ''}${away ? `孩子们清明得回一趟${S.home.city}` : r ? '后山上，挨着祖坟' : '和爸妈在一个公墓'}`, w: r ? 2 : 1.2, tilt: { r: -0.2 } });
  }
  o.push({ k: 'green', label: '树葬，不立碑', sub: '不给孩子添麻烦 · 以后清明没有坟可上', w: 0.8, tilt: { r: 0.3, a: 0.2 } });
  return o;
}

// ===== 晚年的回响 =====
/** 讲了一辈子的那件事：从走过的岔路口、小时候的处境里挑一件 */
function taleOf(): string | null {
  const F = S.forks || [], f = (id: string) => F.find(x => x.id === id);
  const bc = f('bigcity'); if (bc && bc.pick.startsWith('去')) return `年轻时一个人拖着行李箱${bc.pick}的事`;
  const v = f('venture'), p = S.ppl?.pal; if (v && p) return v.pick.startsWith('辞职') ? `当年辞了职，跟着${p.name}去${p.city}创业的那几年` : `当年${p.name}拉你去创业，你没去的事`;
  if (f('demolish')) return '老房子拆迁那年，全家人坐在一起算补偿款的事';
  if (S.flags.uni && f('gaokao')) return `考上${uniN() === '学校' ? '大学' : uniN()}那年，全家人送你去报到的事`;
  if (S.flags.lb) return '小时候在村口等爸妈过年回来的事';
  if (S.rural) return '小时候走半个小时山路去上学的事';
  return null;
}
/** 听你讲的那个人 */
function listener() {
  const g = late().gk;
  if (g && gkAge(g) >= 10) return g.nick;
  const k = closest(); if (k && kidClose(k) >= 40) return k.name;
  return S.flags.oldLive === 'home' ? `护工小${pick(['王', '李', '张', '刘', '陈'])}` : null;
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
  if (K.kidMoney === 'buy') o.push(`过年，${n}拿着压岁钱问你小时候都买了什么。你想起了那套乐高，比划了半天，${n}也没听明白。`);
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
      const back = g.apart && p ? `${p.name}在车站等你，比你走的时候瘦了一圈。` : '';
      g.apart = undefined; eff({ h: -2, so: 2 });
      return `${g.nick}上小学了，用不着天天接送了。你收拾东西回了家。走的那天，${g.nick}抱着你的腿不撒手，${k.name}掰了好几次才掰开。${back}`;
    }
    if (g.care === 'back') {
      eff({ h: -5 });
      return { t: `${k.name}回来接${g.nick}去${k.city || '城里'}上小学。走的那天，${g.nick}哭着不肯上车，一直喊「${gp}」。车开远了，你还站在${homeW()}。${S.flags.lb ? '小时候，是你站在这里，等爸妈过年回来。' : ''}`, k: 'loss' };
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
    // 高考那个抉择选的是「填报志愿」：说考上了哪儿
    const then = f.pick.startsWith('填报') ? (S.flags.uni ? `，后来考上了${uniN() === '学校' ? `${S.flags.uni.city}的一所学校` : uniN()}` : '') : `，最后选了「${f.pick}」`;
    return `${g.nick}${ex}，${k.name}紧张得睡不着，你倒是很平静。你想起自己${f.a}岁那年的${ex}${then}。这些话你没跟${g.nick}说，只往${ta(g.sex)}书包里塞了两个煮鸡蛋。`;
  } },
  // 孙辈考上大学
  { id: 'gkCollege', a: [65, 105], once: 1, w: 8, c: () => { const g = late().gk; return !!g && gkAge(g) >= 18 && gkAge(g) <= 19 && !!gkOf(g); }, run: () => {
    const g = late().gk, k = gkOf(g), gp = gpW(g);
    if (g.care === 'go' || g.care === 'back') { eff({ h: 6, so: 2 }); return { t: `${g.nick}考上大学了。录取通知书到的那天，${ta(g.sex)}第一个电话打给了你：「${gp}，我考上了！」你握着电话，半天没说出话来。`, k: 'good' }; }
    eff({ h: 2 }); return `${g.nick}考上大学了，你是在${k.name}的朋友圈里看到的。你点了个赞，又在下面打了一行字：「好好读书。」`;
  } },

  // ---- 老伴走后（widow）以后 ----
  { id: 'aloneLife', a: [56, 100], once: 1, w: 6, c: () => { const A = late().alone; return !!A && A.k !== 'love' && S.age - A.at >= 2 && !S.fam.married && S.fam.partner?.name === A.pt; }, run: () => {
    const A = late().alone, k = closest();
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
    return pick(['体检的医生看着你膝盖的片子说，磨得厉害了，「想去哪儿，趁现在。」', '老同学群里，又有一个人的头像变成了黑白的。']);
  } },
  { id: 'tripMiss', a: [74, 105], once: 1, w: 4, c: () => { const T = late().trip; return T?.k === 'stay' && S.age - T.at >= 3; }, run: () => {
    const T = late().trip; eff({ h: -2 });
    if (T.pal && S.ppl?.pal && !S.ppl.pal.alive) return `${T.pal}走了以后，你常想起那年说好要去${T.place}看${ta(S.ppl.pal.sex)}。「明年吧」，你说过好几回。`;
    return `腿脚一年不如一年，那趟${T.place}，终究没去成。电视里一放${T.place}，你就把声音开大一点。`;
  } },

  // ---- 身后事（grave）：一件事引出来，几年以后去看那块地 ----
  { id: 'graveCall', a: [80, 96], once: 1, w: 3, c: () => doneAge('grave') == null && !lateBusy() && S.flags.oldLive !== 'home' && graveOpts().length >= 2, run: () => {
    soon('grave');
    const pl = S.ppl?.pal;
    return pl && !pl.alive && S.done.palGone != null ? `清明去给${pl.name}上坟。${ta(pl.sex)}的墓碑上落满了灰，你用袖子擦了擦，在旁边坐了很久。` : pick(['清明去给爸妈上坟，下山的时候腿软，歇了三回。', '老同学群里又少了一个人。你翻着群成员，数了数还剩几个。']);
  } },
  { id: 'graveBack', a: [82, 110], once: 1, w: 5, c: () => { const G = late().grave; return !!G && G.k !== 'none' && S.age - G.at >= 2; }, run: () => {
    const G = late().grave, p = S.fam.partner, k = closest();
    if (G.k === 'pt' && p) return p.alive ? `你和${p.name}去公墓挑了一块双人墓，朝南。${p.name}嫌贵，你说：「一辈子就买这一回。」` : S.flags.widowed >= 50 ? `去${p.name}的墓前坐了一下午，把碑上你自己名字的红字，又描了一遍。` : `去${p.name}的墓前坐了一下午，跟${ta(p.sex)}说：「再等等。」`;
    if (G.k === 'par') return `${k ? `${k.name}陪你` : '你'}回了一趟${S.home.city}，在爸妈的坟边看好了一块地。你在那儿站了很久，说：「这儿向阳。」`;
    return k ? `${k.name}说以后清明不知道去哪儿看你。你说：「想我了，就去那棵树底下站一会儿。」` : null;
  } },

  // ---- 发小、初恋、小时候的同学：五十年以后的同学会 ----
  { id: 'oldReunion', a: [64, 76], once: 1, w: 4, c: () => S.edu >= 1 && !S.flags.disabled && S.flags.oldLive !== 'home' && !!(S.ppl?.crush || S.ppl?.pal), run: () => {
    const P = S.ppl, c = P.crush, p = P.pal, K = S.flags.kid || {}, out: string[] = [];
    out.push(`初中同学聚会，班长张罗的，说是「毕业五十年」。全班四十几个人，来了${ri(17, 25)}个，有${ri(4, 9)}个已经不在了。`);
    if (p && p.alive) out.push(p.close >= 40 ? `${p.name}和你坐在一起，还像当年那样挨着。` : `${p.name}也来了，你们隔着两张桌子，点了点头。`);
    else if (p) out.push(`${p.name}的座位空着，有人在那儿放了一杯酒。`);
    const pt = S.fam.partner;
    if (c && pt && pt.name === c.name) out.push(!pt.alive ? `大家都没提${c.name}，敬酒的时候，有人拍了拍你的肩膀。` : S.fam.married ? `${c.name}挽着你进来，老同学们起哄：「当年就看出来了！」` : `${c.name}也来了，坐得离你远远的。`);
    else if (c && c.alive) {
      const t = ta(c.sex);
      if (K.kidCrush === 'note' && S.flags.crushOk) out.push(`${c.name}拄着拐杖进来，坐下第一句话就问你：「那张纸条，你还留着没有？」`);
      else if (K.kidCrush === 'note') out.push(`有人又提起当年那张被班主任没收的纸条，${c.name}笑得直拍桌子。`);
      else if (K.kidCrush === 'secret') out.push(`${c.name}坐在你斜对面，满头白发。你想起十三岁那年，在作业本背面写过${t}的名字，又用橡皮擦掉了。`);
      else out.push(`${c.name}也来了，笑起来眼睛还是弯弯的。`);
    }
    if (K.kidBully === 'stand') out.push('当年被堵在厕所门口的那个同学，端着酒杯走过来，敬了你一杯，什么也没说。');
    out.push('散场的时候，大家说好五年以后再聚。谁都没说出口：下一回，不知道还能来几个。');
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
];

/** 回响事件属于哪个领域（events.ts 的 EV_DOM）：格子放在那里，这类事更常遇到 */
export const LATE_DOM: Record<string, string> = { gkAsk: 'family', aloneLife: 'family', oldReunion: 'social', oldTale: 'family' };
