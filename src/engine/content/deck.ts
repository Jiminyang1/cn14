// 这一生的牌（见 AGENTS.md「不重复」）。
// 日常片段（daily.ts、flavor.ts 的每一句）和小事件（events.ts）是所有人生共用的一个池子：原来每一生都把池子抽走一大半，
// 新玩家连着玩，第三局起时间线上一半以上的句子都读过（「跑完了人生第一个半程马拉松」「家族群里轮到你发红包了」局局都有）。
// 现在每一生只拿到这副牌里的一部分：每一句日常、每一个小事件按入选概率 p 决定这一生有没有。
// · 不碰随机数：按这一生的种子和名目哈希（docs.ts 的 dn），用到时再算，不用存。同一个种子永远是同一副牌（重放、「另一个你」都一样）；
// · 人生大事、状态事件、回响、和这一生的处境直接相关的事不进牌：这里没列的事件都照常发生，进牌的只有底色；
// · p 高的留给真正普遍、读第二遍也不腻的；具体到画面的（半马、健身卡、配眼镜、范文、炒股、被骗……）p 低；
// · 牌少了，一生不能跟着空：日常挑条目时只挑手里还有句子的，这个年纪的牌用完了才从牌堆里补一张（daily.ts 的 planDaily）；
//   一句话一生还是只写一次，不会因为牌少而重复。
// 换着说（journal.ts 的 vary）的每一种说法不单独进牌：一件事一生里发生几回，就用掉几种说法，哪几种都一样常见，
// 能让每种说法少出现的只有让这件事少发生几回。所以会反复发生的小事件先看这一生有没有它，有的话再看最多来几回（evCap），说法跟着少用。
// 行动的说法（actions.ts 的 actSay）也进牌：自动的人生替你做的，只写手里的那几句。
import { S } from '../state';
import { dn } from '../docs';

// ===== 哈希：0–1 之间的一个数，只由种子和名目决定 =====
// dn 是 FNV-1a 取模：低位混得不匀，再过一遍 murmur3 的收尾（fmix32），相邻的名目（「第 1 句」「第 2 句」）才互不相干
const fmix = (h: number) => { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; };
let memoSeed: number | null = null;
const memo = new Map<string, number>(), capMemo = new Map<string, number>();
// 同伴的人生（lifecycle.ts 的 runCompanion）换了 S，牌也跟着换
const sync = () => { if (memoSeed !== S.seed) { memo.clear(); capMemo.clear(); memoSeed = S.seed; } };
const u01 = (key: string) => {
  sync();
  let u = memo.get(key);
  if (u == null) memo.set(key, u = fmix(dn('deck|' + key, 0x100000000)) / 0x100000000);
  return u;
};
/** 开关和整体的松紧（校准脚本用：关掉牌看原来的样子；kDay 把日常每一句的 p 一起放大缩小，看密度和重复怎么换） */
export const DECK = { on: true, kDay: 1 };
/** 这一生有没有这张牌 */
export const inHand = (key: string, p: number) => !DECK.on || p >= 1 || (p > 0 && u01(key) < p);

// ===== 日常 =====
/** 日常的一句（没在 DAY_PAT、DAY_ITEM 里的）。再低，30 岁以后的牌就不够用了，补的牌一多，跨局反而更重复（见 calib cross 的「补的牌」） */
export const P_DAY = 0.42;
// 句子里有这几个字的，按这个 p（先到先得，比条目的 p 优先）。具体到画面的、一读就记住的放这里
const DAY_PAT: [string, number][] = [
  // 春节：一年一次，最常写的那几句
  ['家族群里轮到你发红包', 0.25], ['表哥问你一个月挣多少', 0.25], ['春晚里的演员', 0.3], ['给亲戚家的小孩包压岁钱', 0.3],
  ['家族群里的红包一个接一个', 0.3], ['唱到了最后一首歌', 0.3], ['撑到十一点', 0.35], ['边包饺子边看春晚', 0.35], ['年夜饭在你们家做', 0.35],
  ['原样包了回去', 0.35], ['记不清谁是谁家的孩子', 0.35], ['压岁钱刚拿到手', 0.35], ['寒假作业还剩一大半', 0.35], ['城里不让放鞭炮', 0.4],
  // 成年以后的片段
  ['健身卡', 0.15], ['戒烟、戒酒、早睡', 0.25], ['颈椎不舒服', 0.3], ['电费单', 0.25], ['和邻居吵了一架', 0.25], ['储物间', 0.25],
  ['讨论房价', 0.3], ['偶遇多年不联系', 0.3], ['新开了一家早餐店', 0.3], ['爬了一次山', 0.3], ['研究理财', 0.25],
  ['钱都不知道花到哪里', 0.3], ['凑满减', 0.3], ['只买了一包纸巾', 0.3], ['按摩仪', 0.25], ['单身桌', 0.35],
  ['谁洗碗吵了一架', 0.3], ['结婚纪念日', 0.3], ['留了一盏灯', 0.35], ['各自单位的事', 0.35], ['转手送给了楼下的保安', 0.25], ['盒子很大，月饼很小', 0.25],
  ['总结、考核和聚餐', 0.35], ['你哪边都不是', 0.25], ['流感季', 0.35], ['膝盖就开始隐隐作痛', 0.35], ['朋友圈里全是雪景', 0.35], ['同学结婚，你随了礼', 0.35],
  ['在家睡了七天', 0.35], ['前三天走亲戚', 0.35], ['续租', 0.35], ['一个月打一次电话', 0.35], ['存折翻出来算了一晚上', 0.35],
  // 生日
  ['许了一个愿', 0.35], ['奶油抹了一脸', 0.3], ['只插了一根蜡烛', 0.3], ['大多是银行和商家发的', 0.3], ['吃面了没有', 0.35],
  ['订了一家餐厅', 0.35], ['发现了几根白头发', 0.35], ['嘴上说别折腾', 0.35], ['卧了两个鸡蛋', 0.35],
  // 老了
  ['刷脸', 0.3], ['配了一副假牙', 0.3], ['药盒上贴了纸条', 0.3], ['听书，听到天亮', 0.3], ['上楼要歇两次', 0.35], ['忘了带钥匙', 0.35],
  ['看人下棋', 0.3], ['打太极', 0.3], ['养生文章', 0.3], ['图标全换了位置', 0.25], ['种了几盆花', 0.35], ['新闻和天气预报', 0.35],
  ['和几个摊主都成了熟人', 0.35], ['跟着短视频学做菜', 0.3], ['橘子皮', 0.35], ['阅兵和晚会', 0.35],
  // 七十岁以后撑场面的那几句：谁都说得通，读一遍就记住了，连着玩局局都有。少放，让位给这一生自己的回响（dusk.ts）
  ['架在额头上', 0.12], ['两副眼镜', 0.12], ['老伙计，今年又少了一个', 0.15], ['年轻的志愿者', 0.15], ['分不清是早上还是下午', 0.2],
  ['站起来要扶一下桌子', 0.2], ['比天气预报还准', 0.2], ['一碗饭要分两顿吃', 0.2], ['大部分时间坐在窗边', 0.2], ['小夜灯', 0.2],
  // 小时候
  ['干脆面卡片', 0.3], ['友谊长存', 0.3], ['跳皮筋', 0.35], ['扔到了房顶上', 0.35], ['零钱数了三遍', 0.35], ['漫画，藏在床垫底下', 0.3],
  ['录下来又删掉了', 0.35], ['只挑蛋黄的吃', 0.3], ['兔子灯', 0.35], ['猜中了一个灯谜', 0.3], ['《我的暑假》', 0.3], ['包书皮', 0.35],
];
// 按条目（daily.ts、flavor.ts 的条目名）：整条都普遍一些、或者都更具体的。没列的按 P_DAY
const DAY_ITEM: Record<string, number> = { spring: 0.34, birthday: 0.34, qingming: 0.3, childrenDay: 0.3, lantern: 0.3, winterBreak: 0.3, dragon: 0.3, summer: 0.3, kaixue: 0.3, midautumn: 0.3, national: 0.3, double11: 0.3, winter: 0.3,
  // 七十岁以后谁都一样的身体、回忆、天气、老伙计：少拿几张；这一生自己的回响（content/dusk.ts）多半在手里
  oldBody: 0.28, oldHealth: 0.3, veryOld: 0.3, oldDays: 0.3, oldFolks: 0.3, oldMind: 0.35 };
/** 七十岁以后这一生自己的回响（content/dusk.ts 的条目，名字都以 dusk 开头）：都是这一生真有过的人和事，说得通的多半在手里 */
const DUSK_P = 0.85;
/** 日常的一句：key 是「条目.第几句」（daily.ts 的 say），t 是这一句的字 */
export const dayHand = (key: string, t: string) => {
  let p: number | undefined;
  for (const [s, q] of DAY_PAT) if (t.includes(s)) { p = q; break; }
  const item = key.slice(0, key.lastIndexOf('.'));
  return inHand('d:' + key, (p ?? DAY_ITEM[item] ?? (item.startsWith('dusk') ? DUSK_P : P_DAY)) * DECK.kDay);
};

// 状态节点（daily.ts 的 MARKS）：一生只出现一次的那几句。存款、爸妈退休这些是这一生的数据触发的，
// 可每一局都是一字不差的同一句话（「存款第一次过了十万」局局都有），读第二遍就没意思了
// 存款的坎、退休头一天已经按人写了几种说法（markLine），p 不用压得太低
const MARK: Record<string, number> = { save1w: 0.6, save10w: 0.6, save100w: 0.7, firstRetired: 0.6, houseHalf: 0.45, kidJunior: 0.45, kidAway: 0.75, dadRetire: 0.55, momRetire: 0.55 };
export const markHand = (id: string) => inHand('m:' + id, MARK[id] ?? 0.5);

// ===== 小事件 =====
// p：这一生有没有这件事。会反复发生的，有的话第二回起每一回再按 more（默认 MORE）定还来不来，一生最多来几回就是手里有几张；
// n：没有 max 的会反复发生的事，一生最多算几回。live：此刻这件事是处境，不是底色（心情很差时的「低落」），这时不看牌。
// 没列的事件不进牌：人生大事、状态事件（pm）、回响、改变处境的事（抽烟、升职、养老金上调、住院、灾害），
// 和只在某种处境里才有的事（留守、随迁、务农、骑手、工地……本来就只有一部分人生会遇到）
type Card = number | { p: number; n?: number; more?: number; live?: () => boolean };
const MORE = 0.8;
// 近视、范文、半马、炒股、被骗、低落这几件，content/events.ts 已经改成只落在对的人身上、说法跟着人走（权重低了），这里的 p 就不再压得那么低
const EV: Record<string, Card> = {
  // 0–5 岁
  vax: 0.4, steps: 0.6, word: 0.6, oldDrift: 0.55, fever: 0.55, tablet: 0.3, bump: 0.4, picky: 0.45, lostToy: 0.45, redFlower: 0.45,
  kgSick: 0.6, zoo: 0.45, grandStory: 0.45, cartoon: 0.35, sibSquabble: 0.6,
  // 6–14 岁
  homework: 0.45, myopia: 0.45, cadre: 0.35, phone: 0.4, game: 0.3, river: 0.35, snack: 0.3, parentFight: 0.5, peTest: 0.4, sportsDay: 0.5,
  chickenpox: 0.35, essay: 0.6, pet: 0.4, firstTrain: 0.35, fightKid: 0.35, keyKid: 0.45, newYearShow: 0.35,
  // 高中、大学（大学里的小事在 content/campus.ts）
  nosleep: 0.5, dorm: 0.45, parttime: 0.5,
  club: 0.6, failExam: 0.5, scholar: 0.55, allnight: 0.45, license: 0.45, volunteer: 0.4, intern: 0.55, cet6: 0.4, uniFit: 0.4, laptop: 0.45, homesick: 0.5,
  // 工作与生活：成年以后的事大多在这几件上，p 高一些，三十岁以后的时间线才不至于空
  overtime: 0.6, redEnv: 0.5, stock: 0.4, drink: 0.5, low: { p: 0.5, live: () => S.st.h < 40 }, kidSchool: 0.6, reunion: { p: 0.35, n: 4 }, scam: 0.4,
  visitHome: 0.65, checkup: 0.4, dance: 0.4, phoneOld: 0.3, oldFriend: 0.65, workTrip: 0.55, workClash: 0.55, workPraise: 0.5, famKid: 0.55,
  famParents: 0.6, famHome: 0.55, halfMara: 0.5, hobbyDeep: 0.6, friendsNight: 0.6, travel: { p: 0.6, n: 6 },
};
/** 这个事件这一生最多发生几回（没进牌的、此刻是处境的是不限，照事件自己的 once、max） */
export function evCap(ev: { id: string; once?: number; max?: number }) {
  const e = EV[ev.id];
  if (e == null) return Infinity;
  const c = typeof e === 'number' ? { p: e } : e;
  if (c.live?.()) return Infinity;
  sync();
  let k = capMemo.get(ev.id);
  if (k == null) {
    const n = ev.once ? 1 : c.n ?? ev.max ?? 1, more = c.more ?? MORE;
    k = 0;
    if (inHand(`e:${ev.id}`, c.p)) { k = 1; for (let i = 1; i < n; i++) if (inHand(`e:${ev.id}#${i}`, more)) k++; }
    capMemo.set(ev.id, k);
  }
  return k;
}
/** 进了牌的事件（测试、校准用：这些事的句子不该出现在大多数人生里） */
export const DECK_EV = new Set(Object.keys(EV));
