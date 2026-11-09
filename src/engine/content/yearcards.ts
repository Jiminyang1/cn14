// 「今年」的牌（cards.ts）里的八张：一生里各碰上一回、可做可不做的事。做了没做，后面都会回来（见 AGENTS.md「回响」）。
// · 心里一动的（itch）：替被欺负的同桌出头、暑假去打工、带爸妈出去玩、回老家修老屋、去孩子那儿住一个冬天。
//   不是每一生都有：按 deck.ts 的 inHand 定这一生手里有没有这张（不耗随机数）；到期没理会的，悄悄放下（花钱的那几张）或按性格定；
// · 碰上的（hit）：发小结婚请你当伴郎伴娘、老家亲戚托你给孩子找活、孩子想学琴上补习班。到期没理会的也是一种回答（ignore）：
//   发小只收到了份子钱、亲戚说你忘本、孩子没学成。
// 记在 S.yc（和发小一样，一个人进 S.ppl：同桌 desk），回响写在 echoes.ts（同学会上敬你一杯、满月酒、丧事上来的人、那张合影……）
// 和老屋的抉择（decisions.ts 的 oldhome、heritage）里。
// 排进日程：每年判定的在 ycDecisions（decisions.ts 的 yearDecisions，落在随机月份）；有季节的（暑假、过冬）在 ycMonth（monthDecisions，到了那个月判定一次）。
import type { Kid, Sex } from '../types';
import { S } from '../state';
import { chance, clamp, ri } from '../rng';
import { eff } from '../stats';
import { wan } from '../format';
import { seedPick, seedRoll, seedSay } from '../journal';
import { calMonth } from '../monthly';
import { kidsAlive } from '../family';
import { awayFromHome, placeInc, placeName } from '../place';
import { isWorking } from '../career';
import { anyParent, bothParents, carer, parentsWord } from '../parents';
import { kidClose, parClose } from '../actions';
import { liquidBalance } from '../accounts';
import { makeName } from '../names';
import { atKid, inCare, kidCity, whereKid } from '../abode';
import { withMe } from './kids';
import { inHand } from './deck';
import type { Pal } from './echoes';

/** 八张牌做了什么。k 是选的那一项（mute：到期没理会） */
export interface YC {
  desk?: { k: string; at: number };
  job?: { k: string; at: number; gig: string; pay: number; gift: string; who: string };
  best?: { k: string; at: number };
  kin?: { k: string; at: number; rel: string; name: string; sex: Sex; call: string; ok?: number };
  lesson?: { k: string; at: number; kid: string; what: 'piano' | 'class' };
  trip?: { k: string; at: number; place: string; pose: string; who: ('mom' | 'dad')[] };
  roof?: { k: string; at: number };
  winter?: { k: string; at: number; kid: string; pt?: number };
}
declare module '../types' {
  interface Life { yc?: YC }
}
const yc = () => (S.yc ||= {});
const ta = (sex: Sex) => sex === 'M' ? '他' : '她';
const taW = (w: string) => w === '爸妈' ? '他们' : /[爸爷公]/.test(w) ? '他' : '她';
const once = (id: string) => S.done['dec_' + id] == null;
const ptNow = () => S.fam.married && S.fam.partner?.alive ? S.fam.partner : null;
const r100 = (x: number) => Math.max(100, Math.round(x / 100) * 100);
/** 自动的人生不替你花手上没有的钱：付不起的那一项权重是 0（界面上照样列着，点的时候钱不够就点不了） */
const payW = (x: number, w: number) => liquidBalance() >= x ? w : 0;
const addPar = (x: number) => { (S.close ||= { par: 70 }).par = clamp(parClose() + x, 0, 100); };
/** 孩子一直记着（和 late.ts 的 tie 一样：加在亲疏的目标值上，成年以后才算） */
const tie = (k: Kid, x: number) => { k.tie = (k.tie || 0) + x; k.close = clamp(kidClose(k) + x, 0, 100); };
// 心里一动的牌，这一生有没有（deck.ts）
const P_ITCH = { ycDesk: 0.55, ycSummer: 0.6, ycTrip: 0.65, ycRoof: 0.6, ycWinter: 0.6 };
const itch = (id: keyof typeof P_ITCH) => inHand('c:' + id, P_ITCH[id]);

// ===== 排进日程 =====
/** 每年判定一次（落在这一年随机的一个月） */
export function ycDecisions(): string[] {
  const a = S.age, d: string[] = [];
  if (a >= 13 && a <= 17 && once('ycDesk') && ['初中', '高中', '职高', '复读'].includes(S.school) && itch('ycDesk') && chance(0.16)) d.push('ycDesk');
  if (a >= 22 && a <= 35 && once('ycBest') && bestOK() && chance(0.11)) d.push('ycBest');
  if (a >= 30 && a <= 45 && once('ycKin') && kinOK() && chance(S.home.kind === 'rural' ? 0.06 : 0.035)) d.push('ycKin');
  if (a >= 28 && a <= 52 && once('ycLesson') && !!lessonKid() && chance(0.1)) d.push('ycLesson');
  if (a >= 42 && a <= 60 && once('ycTrip') && tripOK() && itch('ycTrip') && chance(0.12)) d.push('ycTrip');
  if (a >= 48 && a <= 70 && once('ycRoof') && roofOK() && itch('ycRoof') && chance(0.15)) d.push('ycRoof');
  return d;
}
/** 有季节的两张：暑假前（6 月）、入冬前（10 月）判定一次 */
export function ycMonth(): string[] {
  const a = S.age, cm = calMonth(), d: string[] = [];
  if (cm === 6 && a >= 16 && a <= 18 && once('ycSummer') && !S.indep && ['高中', '职高'].includes(S.school) && itch('ycSummer') && chance(0.35)) d.push('ycSummer');
  if (cm === 10 && a >= 64 && a <= 82 && once('ycWinter') && !!winterKid() && itch('ycWinter') && chance(0.25)) d.push('ycWinter');
  return d;
}

// ===== 条件 =====
const pal = (): Pal | null => S.ppl?.pal?.alive ? S.ppl.pal : null;
// 发小要结婚：同性的发小（伴郎伴娘）、交情还在、没出国、没闹翻（为了婚礼闹翻的那一条，Ta 的婚礼你是不去的，见 echoes.ts 的 palFall）
const bestOK = () => { const p = pal(); return !!p && p.sex === S.sex && p.close >= 35 && p.fate !== 'abroad' && !(p.fate === 'fall' && (p.fell != null || p.why === 'wed')) && S.indep; };
// 老家来人：你在外面的城市上班
const kinOK = () => S.indep && isWorking() && awayFromHome() && S.loc.kind !== 'rural';
/** 想学琴、想上补习班的孩子：7–14 岁、在你身边，挑最大的那个 */
const lessonKid = () => S.indep ? kidsAlive().filter(k => withMe(k) && k.age >= 7 && k.age <= 14).sort((x, y) => y.age - x.age)[0] : undefined;
// 带爸妈出去玩：在世的那一位（两位）都还走得动
const tripOK = () => S.indep && anyParent() && [S.fam.mom, S.fam.dad].every(p => !p.alive || p.age <= 84 && !p.ill) && !S.flags.disabled;
/** 老屋还在：老家在村里，没拆，爸妈还住着；或者爸妈走后你留着没卖（抉择 oldhome 的 keep） */
const oldRoof = () => S.home.kind === 'rural' && S.flags.demol == null && (anyParent() && S.famHouse?.type === 'self' || S.flags.oldHome?.k === 'keep' && S.flags.oldHome.rur && !!S.inheritedHomes?.some(h => h.reviewed));
const roofOK = () => S.indep && oldRoof();
/** 在外地的成年孩子，挑最亲的那个。你住在孩子家、养老院、去带孙辈、候鸟过冬的不算 */
function winterKid(): Kid | undefined {
  if (atKid() || inCare() || S.flags.snowbird || S.flags.grandHelp || S.st.hl < 40 || S.flags.disabled || S.done.kidHelpBack != null) return undefined; // kidHelpBack：孩子记着当年帮的首付，已经把你接过去住过一个冬天（events.ts）
  return kidsAlive().filter(k => !k.ex && k.age >= 22 && whereKid(k) === 'far').sort((x, y) => kidClose(y) - kidClose(x))[0];
}

// ===== 亲戚：怎么叫 =====
// 托你的是谁、Ta 家的孩子是你的什么人、怎么叫你
const KIN: { rel: string; kid: (s: Sex) => string; call: (me: Sex) => string; sur?: 1 }[] = [
  { rel: '表姐', kid: s => s === 'M' ? '表姐家的儿子' : '表姐家的闺女', call: me => me === 'M' ? '舅' : '姨' },
  { rel: '表哥', kid: s => s === 'M' ? '表哥家的儿子' : '表哥家的闺女', call: me => me === 'M' ? '表叔' : '表姑' },
  { rel: '堂哥', kid: s => s === 'M' ? '堂哥家的儿子' : '堂哥家的闺女', call: me => me === 'M' ? '叔' : '姑', sur: 1 },
  { rel: '二姨', kid: s => s === 'M' ? '表弟' : '表妹', call: me => me === 'M' ? '哥' : '姐' },
  { rel: '三舅', kid: s => s === 'M' ? '表弟' : '表妹', call: me => me === 'M' ? '哥' : '姐' },
];
const KIN_JOB_P = 0.7; // 托人找的活，找没找到、干不干得下来（估计）

// ===== 牌 =====
export const YC_DEC = {
  // ---- 13–17 岁：替被欺负的同桌出头。同桌记进 S.ppl.desk：三十年后的同学会、你自己的孩子在学校被欺负时，都回来（echoes.ts 的 ycDeskToast、ycDeskKid）
  ycDesk: {
    card: 'itch', cardM: 3,
    build: () => {
      const sex: Sex = chance(0.7) ? S.sex : S.sex === 'M' ? 'F' : 'M', t = ta(sex);
      const name = makeName(sex, chance(0.92) ? '汉族' : S.eth, undefined, S.birthYear).full;
      const kb = S.flags.kid?.kidBully;
      const past = kb === 'ignore' ? '小学那回，有个同学被堵在厕所门口，你低着头走开了。' : kb === 'stand' ? '小学的时候，你站出来过一回。' : '';
      const how = seedSay('ycDeskHow', [`后排的几个人这学期天天拿${t}寻开心：藏${t}的书包、往${t}的水杯里吐口水，叫${t}的外号叫得全班都跟着笑。`,
        `${t}说话有点结巴。班上有几个人学${t}说话，学了一个学期，今天把${t}的作业本扔进了厕所。`,
        `${t}家里穷，校服穿了三年，袖口都短了一截。后排那几个人叫${t}「捡破烂的」，课间把${t}的饭盒扣在了地上。`]);
      return {
        title: '同桌被欺负',
        body: `同桌${name}${sex === 'M' ? '个子小' : '不爱说话'}。${how}放学的时候，他们又把${t}堵在了车棚后面。${past}`,
        choices: [
          { k: 'stand', label: '冲过去，拦在前面', sub: '可能挨一顿揍 · 会被叫家长', w: 1, tilt: { r: 0.6, a: -0.2 } },
          { k: 'tell', label: '跑去找班主任', sub: '那几个人会记住你', w: 1.4, tilt: { c: 0.4 } },
          { k: 'no', label: '当没看见，从另一头绕出去', sub: '不惹事 · 心里过不去', w: 1.3, tilt: { r: -0.4, n: 0.3 } },
        ],
        ctx: { name, sex },
      };
    },
    apply: (k, c) => {
      const t = ta(c.sex), n = c.name, pw = parentsWord() || carer();
      (S.ppl ||= {}).desk = { name: n, sex: c.sex, at: S.age, close: k === 'stand' ? 75 : k === 'tell' ? 60 : 35, alive: true };
      yc().desk = { k, at: S.age };
      if (k === 'stand') {
        const hit = chance(0.5);
        eff(hit ? { hl: -1, so: 3, h: 1 } : { so: 3, h: 2 });
        const home = `第二天，班主任把${pw}叫到了学校。${pw}在办公室里赔了半天不是，出了校门，${taW(pw)}只问了一句：「疼不疼？」`;
        return hit ? seedSay('ycDeskHit', [`你冲过去拦在${n}前面，挨了好几拳，嘴角破了。${home}`, `你推开了领头的那个，接着就被按在地上揍了一顿，校服扯破了一个口子。${home}`])
          + `从那以后，${n}每天早上都在你桌上放一个煮鸡蛋。`
          : seedSay('ycDeskWin', [`你冲过去吼了一嗓子，把车棚里的人都吼出来了。那几个人骂骂咧咧地走了。${home}`, `你拦在${n}前面，说要去告诉校长。那几个人推了你两下，走了。${home}`])
          + `${n}一路跟着你走到了路口，什么也没说，第二天把作业本借给你抄。`;
      }
      if (k === 'tell') {
        eff({ so: 1 });
        return seedSay('ycDeskTell', [`你一路跑到办公室。班主任把那几个人叫去训了一节课，写了检讨。第二天，你的自行车胎被扎了。`,
          `你去找了班主任。那几个人被叫了家长，在走廊里站了一上午。放学的时候，他们在校门口盯着你看了好一会儿。`]) + `${n}没跟你道谢，只是那之后，课间总等着你一起去打水。`;
      }
      eff({ h: -2 });
      return seedSay('ycDeskNo', [`你推着车从车棚另一头绕了出去。第二天${n}来上课，眼睛是肿的。你一整天没敢往旁边看。`,
        `你装作没看见，骑上车走了。骑出去老远，还听见车棚那边有人在笑。第二天，${n}把课桌往外挪了一点。`]);
    },
  },

  // ---- 16–18 岁：暑假去打工。第一份工钱给家里人买了什么；工作以后某一年发工资的时候想起来（echoes.ts 的 ycJobBack）
  ycSummer: {
    card: 'itch', cardM: 3,
    build: () => {
      const r = S.loc.kind === 'rural';
      const gig = r ? seedSay('ycGigR', ['镇上的饭馆里端盘子', '县城的鞋厂上流水线', '工地上给大人搬砖、递灰桶', '镇上的砖厂搬砖'])
        : seedSay('ycGigC', ['奶茶店里摇奶茶', '超市里理货', '快餐店的后厨洗碗', '商场门口发传单', '小区门口的水果店看店']);
      const pay = r100(placeInc() * (r ? 0.1 : 0.06)), who = parentsWord() || carer();
      return {
        title: '暑假打工',
        body: `${seedSay('ycSummerWhy', ['同学说暑假去打工，一个月能挣一千多。', '放暑假了，班上好几个人都找了活干。', `${who}这几个月一直在算学费，算着算着就叹气。`])}你也想去试试。`,
        choices: [
          { k: 'go', label: `去${gig}`, sub: `一个暑假，挣${wan(pay)}左右 · 暑假的书就别想看了（学识−）`, w: 1.2, tilt: { r: 0.3, c: -0.1 } },
          { k: 'stay', label: '算了，在家过暑假', sub: '睡到中午，补补作业', w: 1, tilt: { c: 0.2 } },
        ],
        ctx: { gig, pay, who },
      };
    },
    apply: (k, c) => {
      const w = c.who, t = taW(w);
      if (k === 'stay') { eff({ h: 1, kn: 1 }); yc().job = { k, at: S.age, gig: c.gig, pay: 0, gift: '', who: w }; return seedSay('ycSummerStay', ['暑假在家，睡到中午，看完了一整部电视剧。作业拖到最后三天才写完。', '暑假哪儿也没去，天天在家吹风扇、写作业，晚上到楼下乘凉。']); }
      const gift = seedSay('ycGift', [[w.includes('妈'), '一件羊毛衫'], [w.includes('爸'), '两条烟'], [w.includes('爸'), '一个保温杯'], [w === '爸妈', '一台电风扇'], [!/[爸妈]/.test(w), '一个按摩捶'], '一个电饭锅']);
      yc().job = { k, at: S.age, gig: c.gig, pay: c.pay, gift, who: w };
      eff({ kn: -2, h: 2, so: 1, money: Math.round(c.pay * 0.4) });
      const how = seedSay('ycSummerHow', [`一天站十个钟头，晚上回家腿都是肿的。`, `头一个星期手上磨了三个泡，后来就不疼了。`, `老板是个急脾气，第一天就骂哭了一个人。你咬着牙干满了两个月。`]);
      return `暑假去${c.gig}。${how}结工钱那天，你攥着${wan(c.pay)}走了三条街，给${w}买了${gift}。` + seedSay('ycGiftSay', [`${w}嘴上说你乱花钱，第二天就${gift.includes('烟') ? '揣着出门了' : '用上了'}。`, `${w}拿在手里看了半天，说了一句「长大了」，转身进了屋。`, `${w}把它收进了柜子里，说留着，舍不得${gift.includes('烟') ? '抽' : '用'}。`]);
    },
  },

  // ---- 22–35 岁：发小结婚，请你当伴郎伴娘。去没去，发小的亲疏跟着变；Ta 的孩子满月叫不叫你（echoes.ts 的 ycBestBaby）
  ycBest: {
    card: 'hit', cardM: 4, ignore: () => 'gift', // 几个月没回话：只随了份子
    build: () => {
      const p = pal(); if (!p || p.sex !== S.sex) return null;
      const role = S.sex === 'M' ? '伴郎' : '伴娘', where = p.city && p.fate !== 'home' ? p.city : S.home.city, away = where !== S.loc.city;
      const red = r100(placeInc() * 0.04), road = away ? r100(placeInc() * (S.loc.p === S.home.p ? 0.01 : 0.03)) : 0;
      const hooked = p.vow === 'wed';
      return {
        title: '发小结婚',
        body: `${p.name}要结婚了，打来电话，第一句就是：「${hooked ? '小时候拉过钩的，' : ''}你得来给我当${role}。」婚礼在${where}${away ? `，离你${S.loc.p === S.home.p ? '几个钟头的车' : '大半天的路'}` : ''}。`,
        choices: [
          { k: 'go', label: `请假去当${role}`, sub: `请${away ? '三' : '一'}天假 · ${away ? '路费和' : ''}份子钱`, cost: red + road, w: payW(red + road, 2.2), tilt: { a: 0.3, e: 0.3 } },
          { k: 'feast', label: `只去喝喜酒，不当${role}`, sub: `${away ? '请一天假 · 路费和' : ''}份子钱`, cost: red + road, w: payW(red + road, 0.8) },
          { k: 'gift', label: '说实在走不开，转一个大红包', sub: '份子钱照随', cost: red, w: payW(red, 1), tilt: { e: -0.3 } },
        ],
        ctx: { role, where, away, red, road, hooked },
      };
    },
    apply: (k, c) => {
      const p = S.ppl?.pal; yc().best = { k, at: S.age };
      if (!p) return null;
      const n = p.name, t = ta(p.sex);
      if (k === 'go') {
        eff({ money: -(c.red + c.road), h: 3, so: 2 }); p.close += 12;
        return seedSay('ycBestGo', [`${c.away ? `请了三天假赶回${c.where}，` : ''}给${n}当${c.role}。接亲的时候被堵在门外，红包塞了三回才进去；敬酒的时候，你替${t}挡了一半。`,
          `${c.away ? `坐了${S.loc.p === S.home.p ? '几个钟头' : '大半天'}的车回${c.where}。` : ''}婚礼上你给${n}当${c.role}，司仪让你说两句，你拿着话筒说起你们小时候的事，台下的老同学笑成一片。`,
          `给${n}当${c.role}。婚礼前一晚你们俩喝到半夜，${t}说：「没想到我比你先。」第二天你顶着两个黑眼圈，站在${t}旁边拍了一天的照。`])
          + (c.hooked ? '小时候拉的钩，算是兑现了一半。' : '');
      }
      if (k === 'feast') {
        eff({ money: -(c.red + c.road), h: 1 }); p.close += 3;
        return `${c.away ? `赶回${c.where}` : '去'}喝了${n}的喜酒。${c.role}是${t}单位的同事，你坐在老同学那一桌，远远地看着${t}挨桌敬酒。${t}敬到你这儿，多碰了一下杯。`;
      }
      eff({ money: -c.red }); p.close -= 8;
      return seedSay('ycBestGift', [`${n}结婚，你说实在走不开，转了一个大红包。${t}回了一句「收到，谢了」。婚礼的照片是在朋友圈里看到的，站在${t}旁边的${c.role}，你不认识。`,
        `${n}的婚礼你没去，托老同学带去了份子钱。后来听说那天${t}一直往门口看。`]);
    },
  },

  // ---- 30–45 岁：老家亲戚托你给孩子在城里找活、先借住你家。帮没帮，爸妈办后事时这家人来不来帮忙（echoes.ts 的 parFuneral、ycKinKid）
  ycKin: {
    card: 'hit', cardM: 4, ignore: () => 'mute', // 一直没回话：亲戚说你忘本
    build: () => {
      if (!kinOK()) return null;
      const K = KIN[+seedSay('ycKinWho', ['0', '1', '2', '3', '4'])], sex: Sex = chance(0.6) ? 'M' : 'F', t = ta(sex);
      const name = makeName(sex, S.eth, K.sur ? S.surname : undefined, S.birthYear + S.age - 19).full, kid = K.kid(sex), age = ri(18, 20);
      const why = seedSay('ycKinWhy', ['高考没考上', '职高毕业了', `在县城的厂里干了一年，嫌没出路`]);
      const pt = ptNow(), own = !!S.house && S.house.city === S.loc.city;
      const live = r100(placeInc() * 0.05), rent = r100(placeInc() * 0.04);
      return {
        title: '老家来人',
        body: `老家的${K.rel}打来电话，先问了问家里，绕了半天才说正事：${kid}${name}${age}岁，${why}，想来${S.loc.city}找个活干。「先在你那儿住一阵，找着活了就搬。」`
          + (pt ? `${pt.name}在旁边听着，没吭声。` : '') + (own ? '' : '你租的房子统共两间屋。'),
        choices: [
          { k: 'take', label: `让${t}来，先住家里，帮着找活`, sub: `家里多住一个人，少说三个月${pt ? ` · ${pt.name}会有意见` : ''}`, cost: live, p: KIN_JOB_P, w: payW(live, 1.4), tilt: { a: 0.5 } },
          { k: 'rent', label: '帮着找活，房子让孩子自己租', sub: '先替孩子垫一个月房租', cost: rent, p: KIN_JOB_P, w: payW(rent, 1.2), tilt: { c: 0.3 } },
          { k: 'no', label: '说这边也难，帮不上', sub: '老家会有人说你', w: 0.9, tilt: { a: -0.5 } },
        ],
        ctx: { rel: K.rel, call: K.call(S.sex), name, sex, live, rent },
      };
    },
    apply: (k, c) => {
      const n = c.name, t = ta(c.sex), pt = ptNow();
      const K: YC['kin'] = yc().kin = { k, at: S.age, rel: c.rel, name: n, sex: c.sex, call: c.call };
      if (k === 'no' || k === 'mute') {
        eff({ so: -2 });
        if (k === 'no') return `你跟${c.rel}说这边也难，找活不容易。${c.rel}说「知道知道」，很快挂了电话。过年回老家，听人说${c.rel}在饭桌上讲你：「出去了，就忘了本。」`;
        return `${c.rel}的电话，你说回头再说，回头就忘了。后来听说${n}去了别的城市。过年回老家，${c.rel}见了你只点了点头。有人传话过来，说你是出去了就忘了本。`;
      }
      const ok = chance(KIN_JOB_P), job = c.sex === 'M' ? seedSay('ycKinJobM', ['一家物流公司的仓库', '一家汽修店', '一家连锁餐馆的后厨', '一家装修队']) : seedSay('ycKinJobF', ['一家连锁超市', '小区的物业', '一家奶茶店', '一家美甲店']);
      if (ok) K.ok = 1;
      if (k === 'take') {
        eff({ money: -c.live, h: -1 }); if (pt) pt.love = clamp((pt.love ?? 63) - 4, 0, 100);
        const sofa = !!S.house && S.house.city === S.loc.city ? '睡在客厅的沙发上' : `在${pt ? '你们' : '你'}屋里搭了一张行军床`;
        const grumble = pt ? seedSay('ycKinPt', [`${pt.name}嘴上不说，那几个月卫生间的灯一直亮到半夜。`, `有一回${pt.name}没忍住，说家里像住了个租客，你们俩为这个吵了一架。`]) : '';
        return ok ? `${n}来了，${sofa}，一住就是三个多月。你托人给${t}在${job}找了个活，${t}干得踏实。搬走那天，${t}把被子叠得方方正正，叫了你一声「${c.call}」。${grumble}`
          : `${n}来了，${sofa}，一住就是三个多月。你托人找的活，${t}换了两份都没干长，最后还是回了老家。走的时候，${t}在门口站了半天，说「给${c.call}添麻烦了」。${grumble}`;
      }
      eff({ money: -c.rent });
      return ok ? `你托人给${n}在${job}找了个活，又帮${t}在城中村租了一间屋，先垫了一个月的房租。${c.rel}打来电话，在那头说了好几遍「还是你有出息」。`
        : `你托人给${n}找了个活，帮${t}租了间屋，垫了一个月的房租。${t}干了不到两个月就走了，房租剩下的半个月，也没人提。`;
    },
  },

  // ---- 30–50 岁：孩子想学琴 / 上补习班。孩子长大以后提起（echoes.ts 的 ycLessonBack）
  ycLesson: {
    card: 'hit', cardM: 6, ignore: () => 'mute', // 一直没顾上：没学
    build: () => {
      const kd = lessonKid(); if (!kd) return null;
      const t = ta(kd.sex), r = S.loc.kind === 'rural';
      const what: 'piano' | 'class' = seedPick('ycLessonWhat|' + kd.name, [['piano', r ? 0.4 : 1.2], ['class', 1]]);
      const year = r100(placeInc() * (what === 'piano' ? 0.16 : 0.22)), inst = r ? '电子琴' : '钢琴', buy = r100(placeInc() * (r ? 0.05 : 0.25));
      if (what === 'piano') return {
        title: `${kd.name}想学${inst}`,
        body: seedSay('ycPianoWhy|' + kd.name, [`${kd.name}放学回来说，同桌在学${inst}，六一的时候上台弹了一首，全班都鼓掌。${t}趴在桌上念叨了一晚上：「我也想学。」`,
          `${kd.name}在商场里看见一台${inst}，站在那儿按了半天，叫${t}走也不走。回来的路上，${t}问了三遍：「我能学吗？」`]),
        choices: [
          { k: 'buy', label: `买一台${inst}，报个班`, sub: `琴钱，加一年的课钱 · 往后每年一笔`, cost: buy + year, w: payW(buy + year, 1.2), tilt: { a: 0.2 } },
          { k: 'rent', label: '先去琴行上课，琴先不买', sub: '一年的课钱 · 回家没琴练', cost: year, w: payW(year, 1), tilt: { c: 0.3 } },
          { k: 'no', label: `跟${t}说，学琴太贵了`, sub: '', w: 1.1, tilt: { c: -0.1 } },
        ],
        ctx: { kid: kd.name, what, inst, cost: buy + year, year },
      };
      return {
        title: `${kd.name}的补习班`,
        body: seedSay('ycClassWhy|' + kd.name, [`${kd.name}班上一大半同学周末都去上补习班。${t}回来说，老师上课讲的题，别人早就在外面做过了。`,
          `家长群里有人发了补习班的报名表，下面一溜接龙。${kd.name}拿着你的手机看了半天，问你：「我去不去？」`]),
        choices: [
          { k: 'go', label: '报一个，周末去上', sub: '一年的课钱', cost: year, w: payW(year, 1.3), tilt: { c: 0.2, n: 0.2 } },
          { k: 'self', label: '不报，晚上你自己教', sub: '每天晚上搭进去两个钟头', w: 0.9, tilt: { c: 0.4 } },
          { k: 'no', label: '不报，学校里学的够了', sub: '', w: 1, tilt: { r: 0.2, n: -0.2 } },
        ],
        ctx: { kid: kd.name, what, cost: year, year },
      };
    },
    apply: (k, c) => {
      const kd = kidsAlive().find(x => x.name === c.kid); yc().lesson = { k, at: S.age, kid: c.kid, what: c.what };
      if (!kd) return null;
      const t = ta(kd.sex), n = kd.name;
      if (k === 'buy' || k === 'rent' || k === 'go') { eff({ money: -c.cost }); kd.close = clamp(kidClose(kd) + 4, 0, 100); }
      if (k === 'buy') return seedSay('ycPianoBuy', [`${c.inst}搬进家那天，${n}围着它转了好几圈，手都不敢碰。`, `买了一台二手的${c.inst}，琴行的师傅调了一下午的音。${n}每天放学第一件事就是掀开琴盖。`]) + `一年的课钱${wan(c.year)}，你交的时候眼都没眨。`;
      if (k === 'rent') return `给${n}报了琴行的课，每个星期六上午一节。家里没琴，${t}就在桌子上画了一排琴键，手指头在上面点来点去。`;
      if (k === 'go') return seedSay('ycClassGo', [`给${n}报了周末的补习班，一年${wan(c.year)}。每个星期六早上，你送${t}到楼下，在门口的早餐摊上等两个钟头。`, `${n}的补习班一年${wan(c.year)}。头一回交钱，你在前台把卡递过去，又收回来看了一眼余额。`]);
      if (k === 'self') { eff({ h: -1 }); kd.close = clamp(kidClose(kd) + 6, 0, 100); return `补习班没报。每天晚上吃完饭，你搬个凳子坐在${n}旁边，一道一道地讲。讲到第三遍，你们俩都急了。`; }
      if (k === 'mute') { kd.close = clamp(kidClose(kd) - 3, 0, 100); return c.what === 'piano' ? `那阵子忙，${n}说了几回想学琴，你都说「过阵子再说」。后来${t}就不提了。` : `补习班的事，说了好几回「再看看」，一学期就过去了。${n}也没再问。`; }
      kd.close = clamp(kidClose(kd) - 2, 0, 100);
      return c.what === 'piano' ? `你跟${n}说，学琴太贵了，等以后。${t}低着头「嗯」了一声，那天晚饭吃得很少。` : `补习班没报。你跟${n}说，学校里学的够用了。${t}看起来倒是松了一口气。`;
    },
  },

  // ---- 45–58 岁：带爸妈出去玩一次。爸妈走后，丧事那一段里写到那次拍的照片（echoes.ts 的 parFuneral）
  ycTrip: {
    card: 'itch', ignore: () => null, // 到期没去：悄悄放下（花钱的事，不替你做）
    build: () => {
      if (!tripOK()) return null;
      const w = parentsWord(), t = taW(w), n = 1 + (bothParents() ? 2 : 1);
      const far = seedSay('ycTripFar', ['北京', '三亚', '桂林', '杭州', '青岛']), ni = +seedSay('ycTripNear', ['0', '1', '2']), near = ['省城边上的一座山', '附近的一个古镇', '离家不远的一个湖'][ni], spot = ['山上', '古镇上', '湖边'][ni];
      const fx = r100(placeInc() * 0.06 * n), nx = r100(placeInc() * 0.015 * n);
      const f = S.fam, age = w === '爸妈' ? `爸爸${f.dad.age}岁，妈妈${f.mom.age}岁了。` : `${w}今年${(w === '爸爸' ? f.dad : f.mom).age}岁了。`;
      return {
        title: `带${w}出去玩`,
        body: seedSay('ycTripWhy', [`打电话的时候，${w}说隔壁家的儿子带老两口去了趟${far}，照片洗出来挂在了堂屋里。说完又补了一句：「我们是走不动了。」`,
          `你翻手机相册，翻到头，和${w}的合影一张也没有。`, `${w}说这辈子走得最远的地方是${S.home.kind === 'rural' ? '县城' : '省城'}。`]) + age,
        choices: [
          { k: 'far', label: `请几天假，带${t}去${far}`, sub: `请一个星期的假 · ${n}个人的路费和住宿`, cost: fx, w: payW(fx, 1.3), tilt: { a: 0.3, r: 0.2 } },
          { k: 'near', label: `就近找个地方，玩两天`, sub: `一个周末 · 去${near}`, cost: nx, w: payW(nx, 1.2) },
          { k: 'no', label: '等明年不忙了再说', sub: '', w: 1, tilt: { c: 0.1, a: -0.2 } },
        ],
        ctx: { w, far, near, spot, fx, nx },
      };
    },
    apply: (k, c) => {
      const w = c.w, t = taW(w), who = (['mom', 'dad'] as const).filter(x => S.fam[x].alive);
      if (k === 'no') { yc().trip = { k, at: S.age, place: c.far, pose: '', who: [...who] }; eff({ h: -1 }); return `跟${w}说，等明年不忙了带${t}出去。${w}说「不去不去，花那个钱干什么」，听着倒像是松了一口气。`; }
      const place = k === 'far' ? c.far : c.spot; // 合影是在哪儿拍的（丧事那一段里写「那年在湖边拍的那张合影」）
      const pose = seedSay('ycTripPose', ['站得笔直，像在单位里拍证件照', '戴着景区门口买的遮阳帽，笑得眼睛都没了', '非要把你拉到中间，自己站在边上', '手里攥着一瓶没舍得喝的矿泉水']);
      yc().trip = { k, at: S.age, place, pose, who: [...who] };
      eff({ money: -(k === 'far' ? c.fx : c.nx), h: 4 }); addPar(k === 'far' ? 8 : 5);
      const tail = `走之前，你们在${place === '北京' ? '天安门前' : '景区的大牌子底下'}拍了一张合影，${w}${pose}。`;
      if (k === 'far') return seedSay('ycTripFarSay', [`请了一个星期的假，带${w}去了${place}。${t}一路上念叨着贵，到了地方又什么都想看，一天走了两万多步，比你还精神。`,
        `带${w}去了${place}。第一次坐飞机，${t}攥着登机牌一直没松手，起飞的时候把你的胳膊捏得生疼。`]) + tail;
      return `周末带${w}去了${c.near}，住了一晚农家乐。${t}说这地方好，下回还来，又说下回就不用你花钱了。` + tail;
    },
  },

  // ---- 50–70 岁：回老家把老屋修一修。修过的，后来老房子的那两个抉择（decisions.ts 的 oldhome、heritage）写得不一样
  ycRoof: {
    card: 'itch', ignore: () => null,
    build: () => {
      if (!roofOK()) return null;
      const w = anyParent() && S.famHouse?.type === 'self' ? parentsWord() : null, t = w ? taW(w) : '';
      const small = r100(Math.max(placeInc(S.home) * 0.4, placeInc() * 0.12)), big = r100(Math.max(placeInc(S.home) * 1.5, placeInc() * 0.45));
      return {
        title: '老屋',
        body: w ? seedSay('ycRoofPar', [`${w}在电话里说，老屋的屋顶又漏了，下雨天堂屋里摆了三个盆。「不要紧，${t}拿塑料布盖上了。」`, `过年回${placeName(S.home)}，你发现老屋的墙裂了一道缝，能塞进去一根手指头。${w}说住了几十年了，塌不了。`])
          : `${placeName(S.home)}的邻居发来几张照片：老屋的屋顶塌了一个角，院门的门轴也锈死了。`,
        choices: [
          { k: 'fix', label: '回去把屋顶翻一翻、墙刷一刷', sub: `请半个月的假 · ${wan(small)}左右`, cost: small, w: payW(small, 1.3), tilt: { c: 0.3 } },
          { k: 'full', label: `大修一回：换瓦，通上自来水，${w ? '给' + t + '修个能洗澡的卫生间' : '修个卫生间'}`, sub: `${wan(big)}左右 · 前后要回去好几趟`, cost: big, w: payW(big, w ? 0.8 : 0.4), tilt: { a: 0.3 } },
          { k: 'no', label: w ? `寄点钱回去，让${t}找人补补` : '算了，老房子，修了也没人住', sub: '', w: 1.1 },
        ],
        ctx: { w, small, big },
      };
    },
    apply: (k, c) => {
      yc().roof = { k, at: S.age };
      const w = c.w, t = w ? taW(w) : '', H = S.famHouse;
      if (k === 'no') {
        if (w) { eff({ money: -r100(c.small * 0.2) }); return `给${w}寄了${wan(r100(c.small * 0.2))}，让${t}找村里的人补补。${t}在电话里说补好了。你知道，多半是又盖了一层塑料布。`; }
        eff({ h: -1 }); return '你看了那几张照片很久，回了一句「谢谢，先这样吧」。老屋就那么空着。';
      }
      const x = k === 'fix' ? c.small : c.big;
      eff({ money: -x, h: 3 }); if (w) addPar(6);
      if (H && H.type === 'self') H.v += Math.round(x * 0.3 / 1e3) * 1e3;
      if (k === 'fix') return seedSay('ycRoofFix', [`请了半个月的假，回${placeName(S.home)}把老屋的屋顶翻了一遍，换了几百片瓦。${w ? `${w}天天在底下扶着梯子，一会儿喊你小心，一会儿喊你下来吃饭。` : '干完活，你一个人坐在院子里，看着新瓦上的太阳。'}`,
        `回去找了几个村里的人，把老屋的墙补好，刷得雪白。${w ? `${w}站在院子里看了半天，说：「跟新的一样。」` : '刷完了，屋里还是一股潮味，可看着亮堂多了。'}`]);
      return `前后回去了四趟，把老屋大修了一回：换了瓦，通了自来水，${w ? `给${w}修了一间能洗热水澡的卫生间。头一回在家里洗上热水澡，${t}在里面待了一个钟头。` : '修了卫生间。修完了，你在里面住了一晚，睡得很踏实。'}`;
    },
  },

  // ---- 65 岁以后：去孩子那儿住一个冬天。和孩子亲了；孙辈以后记得（echoes.ts 的 ycWinterBack）
  ycWinter: {
    card: 'itch', cardM: 3, ignore: () => null,
    build: () => {
      const kd = winterKid(); if (!kd) return null;
      const t = ta(kd.sex), p = ptNow(), me = S.sex === 'M' ? '爸' : '妈', city = kidCity(kd), road = r100(placeInc() * 0.03);
      const g = S.late?.gk, gk = g && g.of === kd.name ? g.nick : null;
      const ch: any[] = p ? [
        { k: 'go', label: '一个人去住一个冬天', sub: `和${p.name}分开两个多月 · 住在孩子家，总有不自在`, cost: road, w: payW(road, 0.8), tilt: { r: 0.2 } },
        { k: 'both', label: `和${p.name}一起去`, sub: '孩子家挤 · 住着不自在', cost: road * 2, w: payW(road * 2, 1.2), tilt: { a: 0.2 } },
      ] : [{ k: 'go', label: '去住一个冬天', sub: '住在孩子家，总有不自在', cost: road, w: payW(road, 1.4), tilt: { r: 0.1 } }];
      ch.push({ k: 'no', label: '不去了，不给孩子添麻烦', sub: '', w: 1.2, tilt: { n: 0.2, e: -0.2 } });
      return {
        title: '去孩子那儿过冬',
        body: `${kd.name}打来视频：「${me}，今年冬天来${city}住吧，${gk ? `${gk}天天念叨你` : '房间都给你收拾好了'}。」` + seedSay('ycWinterWhy', ['你说再看看。挂了电话，你看了看窗户上的冰花。', `你嘴上说再看看，挂了电话，把箱子从床底下拖出来擦了擦。`]),
        choices: ch,
        ctx: { kid: kd.name, city, road, gk },
      };
    },
    apply: (k, c) => {
      const kd = kidsAlive().find(x => x.name === c.kid), p = ptNow();
      yc().winter = { k, at: S.age, kid: c.kid, ...(k === 'go' && p ? { pt: 1 } : {}) };
      if (!kd) return null;
      const t = ta(kd.sex), n = kd.name;
      if (k === 'no') { eff({ h: -1 }); return `跟${n}说今年不去了，家里离不开人。${t}在视频里说「那明年」，你说好。`; }
      eff({ money: -(k === 'both' ? c.road * 2 : c.road), h: 3 }); tie(kd, 6);
      if (k === 'go' && p) p.love = clamp((p.love ?? 63) - 2, 0, 100);
      const home = seedSay('ycWinterHome', [`在${c.city}住了一个冬天。你每天天不亮就起来熬粥，${n}说不用，你说睡不着。`, `在${n}家住了两个多月。白天一家人都出门了，你把屋子擦了一遍又一遍，晚上等着他们进门吃饭。`]);
      const awk = seedSay('ycWinterAwk', ['洗澡的热水器你一直没学会，又不好意思问第二遍。', '小区里一个熟人也没有，下楼转一圈就回来了。', `有天夜里听见${n}两口子在屋里小声说话，你在床上躺着，一动也不敢动。`]);
      const pt = k === 'both' && p ? `${p.name}跟着去了，嫌${c.city}的菜不对味，天天要自己下厨。` : k === 'go' && p ? `每天晚上和${p.name}视频，${ta(p.sex)}说家里的花都浇了。` : '';
      return home + awk + pt + (c.gk ? `走的那天，${c.gk}抱着你的腿不撒手。` : `走的那天，${n}往你的箱子里塞满了东西。`);
    },
  },
};
