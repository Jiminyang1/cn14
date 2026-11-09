// 主动行动：玩家自己拿主意的事（回家看看、给家人钱、旅行、买车、装修、报班考证）。
// · 每项都要花钱、一年有次数上限，钱不够就做不了（不借钱）；
// · 家人之间有亲疏：父母一个值，每个孩子各一个（Kid.close）。离得远会慢慢淡，回家、给钱、一起旅行、格子放在「家人」上会变亲；
// · 亲疏兑现成具体的结果：父母临终你在不在身边（family.ts）、晚年孩子给多少钱（tight.ts 的 kidSupportY）、
//   能不能搬去和孩子住（抉择 oldcare）、老了以后孩子常不常回来（content/echoes.ts）；
// · 玩家每做一件，记一条输入（game/replay.ts 的 applyInput，type 'act'），重放时一样；
// · 自动抉择、无界面的人生按普通人的习惯做一些（autoActs），不然自动的人生个个都和父母、孩子疏远。
import { S } from './state';
import { chance, clamp, pick, ri } from './rng';
import { eff } from './stats';
import { log, moneyAround, noRain, rainSaid } from './journal';
import { placeInc, farFromParents } from './place';
import { anyParent, parentsWord } from './parents';
import { kidsAlive } from './family';
import { JOBS, RAISE, isWorking, raise } from './career';
import { slotW } from './focus';
import { nowM } from './calendar';
import { liquidBalance } from './accounts';
import { wan } from './format';
import { inHand } from './content/deck';

declare module './types' {
  interface Life {
    close?: { par: number };                     // 和父母的亲疏（0–100）
    actN?: { a: number; n: Record<string, number> }; // 这一年（几岁那年）每项行动做了几次
    actAt?: Record<string, number>;               // 每项行动上一次是几岁做的（有冷却的用）
    actLog?: Record<string, number>;              // 自动做的行动上一次写进时间线是几岁（doAct）
  }
  interface Kid { close?: number }               // 和这个孩子的亲疏（0–100）
  interface Flags {
    car?: number;                                // 有车（几岁买的）
    pet?: number;                                // 养了猫或狗（几岁养的）
    cert?: { at: number; ok: boolean } | null;    // 报了班考证：出生后第几个月出结果、考没考过
  }
}

// ===== 亲疏 =====
export const parClose = () => S.close?.par ?? 70;
const addPar = (x: number) => { (S.close ||= { par: 70 }).par = clamp(parClose() + x, 0, 100); };
export const kidClose = (k: { close?: number }) => k.close ?? 70;
const addKids = (x: number, adultOnly = false) => { for (const k of kidsAlive()) if (!adultOnly || k.age >= 18) k.close = clamp(kidClose(k) + x, 0, 100); };
/** 亲疏怎么说 */
export const closeWord = (c: number) => c >= 75 ? '很亲' : c >= 55 ? '还算亲' : c >= 35 ? '有点疏远' : '很少联系';
/** 成年孩子的亲疏（平均），没有成年孩子是 null */
export const grownClose = () => { const ks = kidsAlive().filter(k => k.age >= 18); return ks.length ? ks.reduce((t, k) => t + kidClose(k), 0) / ks.length : null; };

/** 生日那个月：亲疏每年向一个目标值靠拢（父母一年走 25%，孩子 20%）。目标值看去年你是怎么做的：
 *  · 结婚时你帮了多少（kin.ts 的 KID_HELP），孩子一直记着；晚年帮没帮着带孙辈、房子留给了谁也一样（content/late.ts 的 tie）；
 *  · 父母：基础 60；住得远 −25；去年回过家 +13、给过钱 +5（每样一年一次）；和你住一起 +20。只看行动，不看格子：
 *    「家人」格子管的是自己的小家（配偶、孩子），父母那边要你自己回去、自己给（见 AGENTS.md）；
 *  · 成年的孩子：基础 45；去年一起旅行、给过钱各 +8；「家人」每格 +12，「工作」每格 −8（忙着工作的父母和孩子远）；
 *  · 小时候的孩子：基础 65；「家人」每格 +12，「工作」每格 −10；不在身边的低一截（送回老家 −30，另一半带着 −12）。
 *  自动的人生大致落在五六十；常回家的会越来越亲，不管不问的几年就疏远了 */
export function closeYear() {
  const last = S.actN && S.actN.a === S.age - 1 ? S.actN.n : {}, n = (k: string) => last[k] || 0;
  const fam = slotW('family'), work = slotW('work');
  if (anyParent() && S.age >= 18) {
    const T = 60 + (S.flags.parWithMe ? 20 : farFromParents() ? -25 : 0) + (n('visit') ? 13 : 0) + (n('giveParents') ? 5 : 0);
    addPar((clamp(T, 0, 100) - parClose()) * 0.25);
  }
  for (const k of kidsAlive()) {
    // 没成年、不在身边的（content/kids.ts 的 Kid.away）：送回老家跟着老人的 −30，另一半带着在老家的 −12
    const far = k.away === 'home' ? 30 : k.away === 'pt' ? 12 : 0;
    const T = k.age >= 18 ? 45 + (k.help || 0) + (k.tie || 0) + 8 * Math.min(1, n('trip')) + 8 * Math.min(1, n('giveKid')) + 12 * fam - 8 * work : 65 + 12 * fam - 10 * work - far;
    k.close = clamp(kidClose(k) + (clamp(T, 0, 100) - kidClose(k)) * 0.2, 0, 100);
  }
}

// ===== 行动 =====
// g：分在哪一栏（家人 / 生活）；max：一年最多几次；gap：隔几年才能再做；cost：要花多少（一次）；ok：现在能不能做；run：做了以后（返回时间线上的一句）；
// fx：做了有什么用，行动单上写出来（和 run 里实际加减的一致；「↑」是亲疏这类没有固定数的）；
// no：列出来、但眼下做不成的原因（银行不批这类），没有就是 ''；self：钱由 run 自己付（买房的首付、提前还的贷款），cost 只用来比手上的钱够不够；
// big：时间线上记成人生大事；auto：自动的人生（无界面、勾了自动抉择）做不做，确定的规则，不抽签。
// p：做了能不能成（考证考没考过、烟戒没戒掉）的几率，就是 run 里那一下 chance() 用的数；行动单上画成和抉择选项一样的五个圆点（ui/Odds.tsx），fx 里不写百分比。
// d、fx、p、cost、ok、no 界面上也会调用：不能消耗随机数，也不能改状态
export interface Act {
  n: string; g: 'kin' | 'life' | 'health' | 'money' | 'study'; d: () => string; max: number; gap?: number; cost: () => number; ok: () => boolean; run: () => string; fx?: () => string[]; p?: () => number;
  no?: () => string; self?: boolean; big?: boolean; auto?: () => boolean;
  keep?: boolean; // 自动的人生替你做的也总要写一句（买车、装修这种改了处境的；见 doAct）
  want?: boolean; // 「想办的事」：挂在「三、计划」卡片的「今年」一行由玩家自己做（买房、买车、考证……）。别的不给玩家看，按自动的规则做（autoActs）
}

// ===== 说法 =====
// 每项行动备好几种说法（[条件, 文字] 或文字），一生里没用过的先用，都用过了再一轮一轮地轮着用：玩家自己点的，每一次都要有一句话。
// 自动的人生替你做的（doAct 的 auto）只写这一生手里的牌（content/deck.ts）、又没写过的那几句，用完了这一回就不写：
// 原来自动的人生一年一趟地带家人出去玩，一生十几回「一家人去厦门，路上堵了三个小时」，局局都是那几句。
// S.vary[id] 记这一生写过哪几句（不清零，写过的再轮到也不算新的），S.vary[id + '~'] 记这一轮轮到过哪几句
const P_ACT = 0.5;
let actFresh = true;
function actSay(id: string, xs: (string | [unknown, string])[]): string {
  const V = (S.vary ||= {}), cyc = id + '~', ok = xs.map((x, i) => typeof x === 'string' || x[0] ? i : -1).filter(i => i >= 0);
  if (!ok.length) return '';
  let free = ok.filter(i => !(V[id] & (1 << i)));
  const mine = free.filter(i => inHand(`a:${id}.${i}`, P_ACT));
  actFresh = mine.length > 0;
  if (mine.length) free = mine;
  else if (!free.length) {
    free = ok.filter(i => !(V[cyc] & (1 << i)));
    if (!free.length) { for (const i of ok) V[cyc] &= ~(1 << i); free = ok; }
  }
  const i = pick(free), x = xs[i];
  V[id] = (V[id] || 0) | (1 << i); V[cyc] = (V[cyc] || 0) | (1 << i);
  return typeof x === 'string' ? x : x[1];
}
// 旅行去哪儿：海边、山里、古城、吃的、看雪……说法跟着地方走（「在沙滩上挖坑」只在海边）
const DEST: [string, 'sea' | 'hill' | 'old' | 'food' | 'snow' | 'sand' | 'south'][] = [
  ['三亚', 'sea'], ['青岛', 'sea'], ['厦门', 'sea'], ['北海', 'sea'], ['大理', 'hill'], ['桂林', 'hill'], ['张家界', 'hill'], ['黄山', 'hill'],
  ['西安', 'old'], ['北京', 'old'], ['南京', 'old'], ['洛阳', 'old'], ['成都', 'food'], ['重庆', 'food'], ['长沙', 'food'], ['哈尔滨', 'snow'], ['长白山', 'snow'],
  ['敦煌', 'sand'], ['西双版纳', 'south'],
];
const ABROAD = ['日本', '泰国', '新加坡', '韩国', '法国', '意大利', '新西兰', '埃及', '冰岛', '土耳其', '越南', '西班牙', '澳大利亚', '马来西亚'];
const inc = () => placeInc();
// 养车（油钱、保险、停车、保养）：每年约当地人均可支配收入的两成（估计：一般城市一年一万上下，大城市停车贵、一年两万多）。
// 75 岁以后不再开车。每月从余钱里出，记进生活开销（finance.ts 的 moneyMonth）；any：不管现在有没有车（买车之前的行动单上写）
// 车开到 CAR_SCRAP 年还没换的，送去报废（以后想开车得再买一辆）
export const CAR_UPKEEP = 0.2, CAR_LIFE = 10, CAR_STOP = 75, CAR_SCRAP = 20;
export const carUpkeepY = (any = false) => (any || S.flags.car != null) && S.age < CAR_STOP && S.indep ? Math.round(placeInc() * CAR_UPKEEP / 100) * 100 : 0;
/** 路费：离老家越远越贵（同省便宜，跨省贵），按当地收入算（估计） */
const tripCost = () => Math.round(inc() * (S.loc.p === S.home.p ? 0.01 : 0.03) / 100) * 100;
const people = () => 1 + Number(!!(S.fam.married && S.fam.partner?.alive)) + kidsAlive().filter(k => k.age < 18).length;
const workingAdult = () => S.indep && S.age >= 18;
// 报班考证明年考不考得过：看学识（估计）：学识 50 约六成，70 约八成
const certP = () => clamp(0.6 + (S.st.kn - 50) / 100, 0.3, 0.9);

export const ACTS: Record<string, Act> = {
  visit: {
    n: '回家看看', g: 'kin', max: 1, d: () => `回${S.home.city}看${parentsWord()}`,
    cost: tripCost, ok: () => workingAdult() && anyParent() && farFromParents() && !S.flags.parWithMe,
    fx: () => [`和${parentsWord()} ↑`, '人际 +1'],
    run: () => {
      addPar(3); eff({ so: 1 }); // 幸福不在这里加：自动的人生年年回家，年年加就成了持续的加成；跟爸妈亲，幸福的目标值高一点（stats.ts）
      const w = parentsWord(), ta = w === '爸妈' ? '他们' : w === '妈妈' ? '她' : '他', oldP = [S.fam.mom, S.fam.dad].some(p => p.alive && p.age >= 62);
      return actSay('actVisit', [`请了几天假回去看${w}。${ta}一大早就在路口等着。`, `回家住了几天。走的时候，${w}往你的箱子里塞满了吃的。`, `回去陪${w}吃了几顿饭，听${ta}把邻居家的事讲了一遍又一遍。`,
        [S.home.kind === 'rural', `回家帮${w}把屋顶漏雨的地方修好了。`], `回了一趟${S.home.city}。你的房间${ta}早就收拾好了，被子晒过，有太阳的味道。`,
        `回家待了一个周末。${w}一大早去菜市场买了你爱吃的菜，做了满满一桌，自己没怎么动筷子。`, `回去才发现，家里的热水器坏了小半年，${ta}一直没跟你说。你找人修好了才走。`,
        `回家那几天，晚上和${w}坐在一起看电视，谁也没怎么说话，${ta}却一直不肯去睡。`, [oldP, `回去陪${w}去医院复查，排了一上午的队。医生说没什么大事，${ta}一出医院就说饿了。`],
        `过节回了趟家。${w}把亲戚都叫来吃饭，饭桌上一直说你在${S.loc.city}过得多好。`]);
    },
  },
  giveParents: {
    n: '给爸妈钱', g: 'kin', max: 1, d: () => `转给${parentsWord()}一个月的工资`,
    cost: () => Math.round(Math.max(inc() / 12, (S.net || 0) / 12) / 100) * 100, ok: () => workingAdult() && anyParent() && S.age >= 22,
    fx: () => [`和${parentsWord()} ↑`, '钱进爸妈的存款'],
    run: () => {
      addPar(3);
      const w = parentsWord(), ta = w === '爸妈' ? '他们' : w === '妈妈' ? '她' : '他';
      return actSay('actGive', [`给${w}转了一笔钱。${w}嘴上说不要，第二天发来一张新衣服的照片。`, `给${w}转了一个月的工资。过了几天打电话，才知道${ta}一分没动，说给你存着。`,
        `给${w}转了钱，叮嘱${ta}别省着。${ta}说知道了，下回打电话，还是在说菜又涨价了。`, `给家里寄了钱，又在网上给${w}买了一台新洗衣机。${ta}在电话里说：「旧的还能用。」`,
        `转给${w}一笔钱。${ta}回了一条语音，说了好长一段，最后一句是「你自己留着点」。`, `把年终奖分了一半给${w}。${ta}拿去把家里的窗户换了，说冬天不漏风了。`]);
    },
  },
  giveKid: {
    n: '给孩子钱', g: 'kin', max: 1, d: () => '贴补成家立业的孩子',
    cost: () => Math.round(inc() * 0.5 / 1e3) * 1e3, ok: () => S.indep && kidsAlive().some(k => k.age >= 22),
    fx: () => ['和孩子 ↑'],
    run: () => {
      addKids(3, true);
      const k = kidsAlive().filter(x => x.age >= 22).sort((a, b) => b.age - a.age)[0], ta = k?.sex === 'F' ? '她' : '他', me = S.sex === 'F' ? '妈' : '爸';
      return actSay('actGiveKid', [[!!k?.married, '给孩子转了一笔钱，说是给小两口过日子用的。'], '孩子说手头紧，你没多问，转了一笔过去。', `孩子换工作的那几个月，你每个月都给${ta}转点钱。`,
        `给孩子转了一笔钱。孩子回了一句「不用」，过了一会儿，又回了一句「谢谢${me}」。`, '孩子要换房子，你把攒了几年的钱转了过去，说是借的，其实没打算要回来。',
        `过年给孩子包了一个厚厚的红包。${ta}说都多大了，你说多大也是孩子。`]);
    },
  },
  trip: {
    n: '带家人旅行', g: 'kin', max: 1, d: () => '一家人出去玩几天',
    cost: () => Math.round(inc() * 0.08 * Math.max(2, people()) / 100) * 100,
    ok: () => workingAdult() && (!!(S.fam.married && S.fam.partner?.alive) || kidsAlive().length > 0),
    fx: () => ['幸福 +4', ...(S.fam.married && S.fam.partner?.alive ? ['感情 ↑'] : []), ...(kidsAlive().length ? ['和孩子 ↑'] : [])],
    run: () => {
      const p = S.fam.married && S.fam.partner?.alive ? S.fam.partner : null;
      eff({ h: 4 });
      if (p) p.love = clamp((p.love ?? 63) + 5, 0, 100);
      addKids(3);
      const [where, t] = DEST[ri(0, DEST.length - 1)];
      const kid = kidsAlive().some(k => k.age < 12 && !k.ex);
      return rainSaid(actSay('actTripFam', [[t === 'sea' && kid, `一家人去${where}玩了几天。孩子在沙滩上挖了一下午的坑，回酒店的时候，鞋里倒出来半把沙子。`], `一家人去${where}玩了几天，照片发满了一个朋友圈。`,
        [t === 'sea' || t === 'south', `带家人去${where}，在酒店的阳台上看了一场日落。`], `一家人去${where}，路上堵了三个小时，到了以后都说值。`,
        [t === 'hill', `一家人去${where}爬山，${kid ? '孩子爬到一半就要人背' : '爬到一半就有人喊着要坐缆车'}，到了山顶，又都说值。`],
        [t === 'old', `带家人去${where}看古迹。导游讲了一路，回来以后谁也记不清讲了什么，只记得那里的面好吃。`],
        [t === 'food', `一家人去${where}，三天吃了九顿，回来一上秤，每个人都胖了两斤。`],
        [t === 'snow', `一家人去${where}看雪。${kid ? '孩子第一次见这么厚的雪，躺在雪地里不肯起来' : '冻得直跺脚，还是在雪地里拍了一下午的照片'}。`],
        [t === 'sand', `一家人去${where}，在沙山上骑了骆驼。晚上的星星多得数不过来。`],
        [noRain(), `去${where}的那几天一直下雨，一家人在酒店里打了三天牌，倒也开心。`], [kid, `带孩子去${where}。孩子最喜欢的不是景点，是酒店里的自助早餐。`],
        [!!p && kid, `一家人去了${where}。晚上孩子睡了，你和${p?.name}在老街上走到很晚，像刚认识那会儿。`], [!!p && !kidsAlive().some(k => k.age < 18 && !k.ex), `和${p?.name}去了${where}。晚上两个人在老街上走到很晚，像刚认识那会儿。`]]));
    },
  },
  hostParents: {
    n: '接爸妈来住一阵', g: 'kin', max: 1, d: () => `把${parentsWord()}接到${S.loc.city}住一个月`,
    cost: () => Math.round(inc() * 0.03 / 100) * 100 + tripCost(),
    ok: () => workingAdult() && anyParent() && farFromParents() && !S.flags.parWithMe && S.age >= 24,
    fx: () => [`和${parentsWord()} ↑`, '幸福 +2', ...(S.fam.married && S.fam.partner?.alive ? ['感情 −2'] : [])],
    run: () => {
      addPar(5); eff({ h: 2 });
      const p = S.fam.married && S.fam.partner?.alive ? S.fam.partner : null;
      if (p) p.love = clamp((p.love ?? 63) - 2, 0, 100); // 住一个月，难免有点摩擦
      const w = parentsWord(), ta = w === '爸妈' ? '他们' : w === '妈妈' ? '她' : '他';
      const own = !!S.house && S.house.city === S.loc.city;
      return p ? actSay('actHostM', [`把${w}接来住了一个月。${ta}每天早上五点起来做饭，${p.sex === 'M' ? '丈夫' : '妻子'}嘴上没说什么。`, `${w}来住了一个月，家里的菜咸了不少。走的那天，冰箱里塞满了包好的饺子。`,
        `${w}来住了一个月，每天天不亮就下楼，没几天就和小区里的老人混熟了。`, `把${w}接来住了一阵。${ta}嫌空调太凉、菜太淡，走的时候却说下回还来。`])
        : actSay('actHost', [`把${w}接来住了一个月，带${ta}在${S.loc.city}到处转了转。${ta}说城里太挤，住不惯。`, [!own, `${w}来住了一个月，你的出租屋第一次这么干净。`],
          `把${w}接来住了一个月。${ta}每天给你做饭，你下班回到家，桌上的菜总是热着。`, `${w}来${S.loc.city}住了一个月。你带${ta}去坐地铁，${ta}一直抓着扶手，说比老家的公交稳当。`]);
    },
  },
  abroad: {
    n: '出国旅行', g: 'life', max: 1, gap: 4, want: true, d: () => '出国走走，看看外面',
    cost: () => Math.round(inc() * 0.2 / 1e3) * 1e3, ok: workingAdult,
    fx: () => ['幸福 +6', '学识 +1'],
    run: () => {
      eff({ h: 6, kn: 1 });
      const where = ABROAD[ri(0, ABROAD.length - 1)], first = S.actAt?.abroad == null;
      return actSay('actAbroad', [`一个人去了${where}。语言不通，比划着点了一桌菜，吃得很开心。`, `去${where}待了十天，回来以后看什么都觉得新鲜了一阵。`, [first, `第一次出国，去的${where}。在机场排队盖章的时候，手心都是汗。`],
        `去${where}待了一个星期，手机里存了几百张照片。回来发了一条朋友圈，删了又发。`, `去了${where}，在街边的小店里坐了一下午，什么也没干，觉得很好。`,
        `跟团去了${where}，每天五点起床赶路，购物店进了三家。回来的飞机上，你睡了一路。`, `去${where}之前做了一个月的攻略，到了以后一样也没按计划来。`]);
    },
  },
  dinner: {
    n: '请朋友吃饭', g: 'life', max: 1, d: () => '叫上几个老朋友聚一聚',
    cost: () => Math.round(inc() * 0.01 / 100) * 100, ok: workingAdult,
    fx: () => ['人际 +2', '幸福 +1'],
    run: () => {
      eff({ so: 2, h: 1 });
      return actSay('actDinner', ['请几个老朋友吃了顿饭，聊到饭店打烊。', '组了个饭局，有人带了自己酿的酒，大家都喝多了。', '请朋友吃火锅。说起上学时候的事，笑了一晚上。',
        [isWorking(), '请几个同事吃饭。说起刚进来那几年一起加班的日子，都说那时候苦，说着说着都笑了。'], '叫了几个朋友来家里吃饭。你下厨做了一桌菜，有两个咸了，大家还是吃光了。',
        '请朋友吃饭，有个人带了刚上小学的孩子，一桌人都在逗孩子。', '组了个局，来的人比说好的少了两个。剩下的几个喝到很晚，谁也没提那两个人。']);
    },
  },
  pet: {
    n: '养只猫或狗', g: 'life', max: 1, d: () => '家里添个伴',
    cost: () => Math.round(inc() * 0.03 / 100) * 100, ok: () => workingAdult() && S.flags.pet == null,
    fx: () => ['幸福 +4'],
    run: () => {
      S.flags.pet = S.age; eff({ h: 4 });
      return actSay('actPet', ['从朋友那里抱回来一只小猫。它第一天躲在床底下，第三天就睡在你的枕头上了。', '养了一只狗。每天早晚下楼遛两次，慢慢认识了小区里一半的人。',
        '在楼下捡了一只流浪猫，带去打了疫苗，取了个名字。从此每天下班，它都蹲在门口等你。', '从救助站领养了一只老狗。它不爱动，整天趴在你脚边。']);
    },
  },
  car: {
    n: '买车', g: 'life', max: 1, want: true, d: () => '买一辆车',
    cost: () => Math.round(inc() * 1.0 / 1e3) * 1e3, ok: () => workingAdult() && S.flags.car == null && S.age <= 65,
    fx: () => [`养车每年约${wan(carUpkeepY(true))}`, '幸福 +5'],
    keep: true,
    run: () => {
      S.flags.car = S.age; eff({ h: 5 });
      return actSay('actCar', [[farFromParents(), '买了一辆车。过年终于可以自己开车回家了。'], '买了一辆车，周末终于可以开出去转转了。', '提车那天，你开着它绕着城里转了一大圈，舍不得停下来。',
        [kidsAlive().some(k => k.age >= 6 && k.age < 12 && !k.ex && !k.away), '买了一辆车。第一回开车送孩子上学，孩子坐在后座上，一路都在按车窗。']]);
    },
  },
  // 车开到 CAR_LIFE 年，可以换一辆（自动的人生：手上的钱够买三辆、车开了十二年以上才换）
  carNew: {
    n: '换车', g: 'life', max: 1, d: () => `现在这辆车开了${S.age - (S.flags.car ?? S.age)}年`,
    cost: () => Math.round(inc() * 1.0 / 1e3) * 1e3, ok: () => workingAdult() && S.flags.car != null && S.age - S.flags.car >= CAR_LIFE && S.age <= 70,
    fx: () => ['幸福 +3'],
    run: () => {
      const y = S.age - S.flags.car; S.flags.car = S.age; eff({ h: 3 });
      return actSay('actCarNew', [`那辆车开了${y}年，修车铺的师傅都劝你换了。换了一辆新的，旧车卖了不到一万块。`, `换了一辆车。旧车开了${y}年，交出钥匙的时候，你拍了拍方向盘。`,
        '换了一辆新车。车上的按钮多得你琢磨了一个星期，最后常用的还是那几个。', `旧车开了${y}年。换车那天，你把挂在后视镜上的平安符摘下来，挂到了新车上。`]);
    },
    keep: true,
    auto: () => S.age - S.flags.car >= 12 && liquidBalance() > ACTS.carNew.cost() * 3,
  },
  renovate: {
    n: '装修房子', g: 'life', max: 1, gap: 10, d: () => `把${S.house?.city}的房子翻新一遍`,
    cost: () => Math.round(inc() * 0.8 / 1e3) * 1e3, ok: () => !!S.house && S.indep,
    fx: () => ['幸福 +5'],
    // 不再 keep：装修现在不给玩家看、照自动的规则做（手动局也一样），隔十年一回，一生好几回；总要写一句的话，说法用完了就一字不差地重来
    run: () => {
      eff({ h: 5 });
      const fam = !!(S.fam.married && S.fam.partner?.alive) || kidsAlive().some(k => k.age < 18 && !k.ex);
      return actSay('actReno', ['把房子重新装修了一遍。搬回去的那天，你在客厅里站了很久。', [fam, '装修拖了三个月，吵了好几架，住进去以后都觉得值。'],
        '把厨房和卫生间重新弄了一遍。装修那两个月，借住在亲戚家，天天两头跑。', [fam, '房子翻新了，墙刷成了你一直想要的颜色。家里人说太亮，住了几天也都习惯了。'],
        '装修的时候和师傅吵了好几回，最后瓷砖还是铺歪了一块。你每次进卫生间都要看它一眼。', '房子重新装了一遍。换下来的旧家具舍不得扔，堆在阳台上，一堆就是好几年。']);
    },
  },
  hobbyClass: {
    n: '报个兴趣班', g: 'study', max: 1, d: () => '学画画、学乐器、学游泳',
    cost: () => Math.round(inc() * 0.04 / 100) * 100, ok: workingAdult,
    fx: () => ['幸福 +3', '学识 +1'],
    run: () => {
      eff({ h: 3, kn: 1 });
      return actSay('actHobby', ['报了个周末的画画班。画得不怎么样，但每周最盼那两个小时。', '学了半年吉他，终于能完整弹下来一首歌。', [S.age >= 30 && S.age < 40, '报了个游泳班，三十多岁才学会换气。'],
        '报了个书法班，每周写两个小时。字没练出来多少，心倒是静了。', '报了个舞蹈班。一屋子人里你跳得最差，可一次课都没落下。',
        '学了一阵子摄影，买了一台二手相机，周末背着到处拍。', '报了个烘焙班。烤出来的第一个蛋糕塌了一半，你还是拍了照片发给家里人。',
        `学了半年钢琴，${S.age >= 40 ? '手指头不如年轻人灵活' : '手指头总是跟不上'}，能弹的曲子还是那几首。`]);
    },
  },
  course: {
    n: '报班考证', g: 'study', max: 1, gap: 5, keep: true, want: true, d: () => '周末上课，明年考证，考下来能涨工资',
    cost: () => Math.round(inc() * 0.3 / 1e3) * 1e3, ok: () => isWorking() && S.age <= 50 && !!JOBS[S.job]?.m && !S.flags.cert,
    fx: () => ['学识 +2', '幸福 −2', '考下来涨工资'],
    p: certP,
    run: () => {
      S.flags.cert = { at: nowM() + 12, ok: chance(certP()) };
      eff({ h: -2, kn: 2 });
      return actSay('actCourse', ['报了个班，每个周末去上课，晚上回来接着看书。', '报了个考证的班。白天上班，晚上和周末上课，一个学期下来，书上画满了红线。',
        [S.age >= 30, '报了个考证的班。班上的同学大多比你年轻，你坐在第一排。'], '报了个班准备考证。下了班就去单位附近的自习室，一坐坐到十点。']);
    },
  },
};
/** 模块注册自己的一次性行动（plans/*.ts 的健康、理财……） */
export function defineAct(k: string, A: Act) { ACTS[k] = A; }
const actKeys = () => Object.keys(ACTS);

// ===== 能不能做 =====
const used = (k: string) => S.actN && S.actN.a === S.age ? S.actN.n[k] || 0 : 0;
/** 这一项现在的状态：能做 / 为什么不能做、还剩几次 */
export function actState(k: string) {
  const A = ACTS[k], left = A.max - used(k), cost = A.cost();
  const cool = A.gap && S.actAt?.[k] != null && S.age - S.actAt[k] < A.gap ? A.gap - (S.age - S.actAt[k]) : 0;
  const why = !A.ok() ? '现在做不了' : cool ? `${cool}年后才能再做` : left <= 0 ? '今年已经做过了' : A.no?.() || (cost > 0 && liquidBalance() < cost ? '手头的钱不够' : ''); // 不花钱的（戒烟）欠着钱也能做
  return { ok: !why, why, left: Math.max(0, left), cost };
}
/** 现在能做的行动（界面只列出能做的和「今年做过了」「钱不够」的，完全不相干的不列） */
export const actsShown = () => actKeys().filter(k => ACTS[k].ok());

// 自动的人生年年回家、给钱，每次都记一句，一辈子就是十几条一样的话：自动做的这几项，第一次和隔了 QUIET_Y 年以上才记
const QUIET = new Set(['visit', 'giveParents', 'giveKid']), QUIET_Y = 8;
/** 做一件（玩家的输入、自动的人生都走这里）。做不了就什么都不做。auto：自动的人生替你做的 */
export function doAct(k: string, auto = false) {
  const A = ACTS[k]; if (!A) return false;
  const st = actState(k); if (!st.ok) return false;
  moneyAround(() => A.n, () => {
    if (k === 'giveParents') { S.money -= st.cost; S.famMoney = (S.famMoney || 0) + st.cost; }
    else if (!A.self) eff({ money: -st.cost });
    actFresh = true;
    const t = A.run(), seen = S.actLog?.[k];
    // run 自己写了时间线的（求婚：结果可能是好几句），返回空串。自动做的：手里的说法用完了就不写（keep 的总要写，见 actSay）
    if (t && (!auto || (actFresh || A.keep) && (!QUIET.has(k) || seen == null || S.age - seen >= QUIET_Y))) { log(t, 'ev', null, null, !!A.big); S.log[0].id = 'act_' + k; (S.actLog ||= {})[k] = S.age; }
  });
  if (!S.actN || S.actN.a !== S.age) S.actN = { a: S.age, n: {} };
  S.actN.n[k] = (S.actN.n[k] || 0) + 1;
  (S.actAt ||= {})[k] = S.age;
  return true;
}

// ===== 每个月：考证出结果 =====
export function actsMonth() {
  const c = S.flags.cert;
  if (!c || nowM() < c.at) return;
  S.flags.cert = null;
  if (!isWorking()) { log('证书考下来了，可这时候已经不在原来那份工作上了。', 'ev'); return; }
  if (c.ok) { raise(RAISE.promo); eff({ h: 4 }); log('证考下来了。拿着证书去找领导，工资涨了一档。', 'good'); }
  else { eff({ h: -3 }); log('考试没过，差了几分。花出去的报名费，就当买了个教训。', 'bad'); }
}

// ===== 自动的人生：按普通人的习惯做一些（估计） =====
// 一年回一两次家，偶尔给爸妈钱、出去玩，手头宽裕了买车、装修。生日那个月做（也是亲疏变化的时候）
// 回家看看、给爸妈钱、接爸妈来住不在这里：按「爸妈」那一档做（plans/par.ts），手动局、自动的人生都一样。
// mine：玩家自己玩的局。「想办的事」（want）留给玩家自己点，这里只做不给玩家看的那几样（带家人旅行、贴补孩子、装修、换车……），
// 原来手动局一样都不跑，不去翻行动单的人一辈子没带家人出去玩过
export function autoActs(mine = false) {
  if (!S.indep || S.age < 18) return;
  const rich = (k: string, n: number) => liquidBalance() > ACTS[k].cost() * n;
  const may = (k: string) => !(mine && ACTS[k].want) && ACTS[k].ok();
  if (may('trip') && rich('trip', 8) && chance(0.35)) doAct('trip', true);
  if (may('car') && rich('car', 2.5) && S.age >= 25 && chance(0.15)) doAct('car', true);
  if (may('renovate') && rich('renovate', 3) && chance(0.08)) doAct('renovate', true);
  if (may('giveKid') && rich('giveKid', 4) && chance(0.2)) doAct('giveKid', true);
  if (may('course') && rich('course', 4) && S.age <= 35 && chance(0.06)) doAct('course', true);
  // 模块自己定了默认规则的（plans/house.ts 的买房……）：能做、规则说做，就做
  for (const k of actKeys()) { const A = ACTS[k]; if (A.auto && !(mine && A.want) && actState(k).ok && A.auto()) doAct(k, true); }
}
/** 「想办的事」：现在挂得出来的（能做的，加上只差钱的） */
export const wantsShown = () => actKeys().filter(k => ACTS[k].want && ACTS[k].ok());

/** 生日那个月：亲疏变化，自动的人生做这一年的行动 */
export function actsYear() {
  closeYear();
  if (S.flags.car != null && S.age - S.flags.car >= CAR_SCRAP) {
    S.flags.car = undefined;
    if (S.indep && S.age < CAR_STOP) log('那辆车开了二十年，送去报废了。', 'ev');
  }
  autoActs(!(S.headless || S.auto));
}
