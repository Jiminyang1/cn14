// 日程：每年、每个月排哪些事件、抉择、里程碑，以及入学、退休。
// 生日那个月（planYearSchedule）：定下这一年的随机事件落在哪几个月、做每年一次的抉择判定（落在随机的月份）、排里程碑和日常；
// 每个月开始时（planMonth）：学校的日历（9 月开学、6 月考试和毕业），按当时的处境抽这个月的随机事件，判定状态事件（离婚、军训……），检查这个月该弹出的抉择。
import type { QueueItem } from './types';
import { S } from './state';
import { chance, ri, rnd, wpick } from './rng';
import { log, major, seedSay } from './journal';
import { dn, primarySchool } from './docs';
import { PBY } from './data';
import { EVENTS, EV_DOM, recall } from './content/events';
import { huntMonth, monthDecisions, schoolDecision, yearDecisions } from './content/decisions';
import { planDaily } from './content/daily';
import { countyMid, inDeck } from './content/kid';
import { evCap } from './content/deck';
import { domK, slotsYear } from './focus';
import { carer } from './parents';
import { farmPension, isWorking, retire, retireAge } from './career';
import { MILESTONES } from './lifecycle';
import { plainHome } from './place';
import { MONTHS, calMonth, calYear, monthStart, posIn } from './monthly';
import { entryYear, nowM } from './calendar';
import { reportCard } from './personality';
import { demDx } from './health';

declare module './types' {
  interface Life {
    evAt?: number[];                 // 这一年随机事件的位置（生日那个月定好；到了那个月才按当时的处境抽是哪件事）
    decAt?: Record<string, number>;  // 各抉择最近一次排进日程是出生后的第几个月（按月的间隔用，见 content/decisions.ts）
  }
  interface Flags {
    kg?: number;    // 幼儿园：1 上了、0 没上（满 3 岁那年 9 月定，见 schoolMonth）；之前是 undefined
    board?: number; // 农村的初中住校（小学毕业那年 9 月定）：住校的不再写「每天骑车上学」，走读的不写「背着口粮去住校」
  }
}
/** 正在上幼儿园（上了幼儿园、还没上小学）。写幼儿园的事件、日常、抉择都要看这个 */
export const inKg = () => S.flags.kg === 1 && !S.school && S.edu === 0;
export { plainHome }; // 在 place.ts（丧事的「后山」也要用，content/echoes.ts 不从这里引，免得模块循环）

/** 放进队列，保持按 at 排序（同一时刻的排在已有条目后面） */
export function enqueue(e: QueueItem) {
  let i = S.queue.length;
  while (i > 0 && S.queue[i - 1].at > e.at) i--;
  S.queue.splice(i, 0, e);
}
const queued = (type: QueueItem['type'], id: string) => S.queue.some(e => e.type === type && e.id === id);

// 「平静的一段时间」：给低权重事件一个参照，避免总有事情发生
export const QUIET_W = a => a < 18 ? 1.5 : 5;
// 两种事件分开放，状态事件再按公历月份分好（第一次用到时分；events.ts 和这个文件互相引用，模块加载时 EVENTS 可能还没好）。
// 每个月都要过一遍，不要每次都筛
let EV_LISTS: { slot: any[]; st: any[][] } | null = null;
const evLists = () => EV_LISTS || (EV_LISTS = {
  slot: EVENTS.filter(e => !e.pm),
  st: Array.from({ length: MONTHS + 1 }, (_, cm) => EVENTS.filter(e => e.pm && (!e.mo || e.mo.includes(cm)))),
});
/** 这个事件现在能不能发生：年龄、只发生一次、冷却、公历月份（mo）、条件 */
function evOK(ev, cm: number) {
  if (S.age < ev.a[0] || S.age > ev.a[1]) return false;
  if (ev.once && S.done[ev.id] != null) return false;
  if (ev.gap && S.done[ev.id] != null && S.age - S.done[ev.id] < ev.gap) return false;
  if (ev.max && (S.evN?.[ev.id] || 0) >= ev.max) return false; // 一生最多几次：说法用完了就不再发生（见 AGENTS.md「不重复」）
  if ((S.evN?.[ev.id] || 0) >= evCap(ev)) return false;         // 这一生手里的牌（content/deck.ts）：小事件不是每一生都有，会反复发生的也只来几回
  if (ev.mo && !ev.mo.includes(cm)) return false;
  // 认知症的那几年（health.ts）：回想从前的事不再来；确诊以后，随机事件也不再来，只剩状态事件（灾害、家里人的事）
  if (S.flags.dem && (recall(ev.id) || !ev.pm && demDx())) return false;
  return !ev.c || !!ev.c();
}
// 孩子走后的一年里（family.ts 的 kidGone），聚会、玩乐、恋爱这类轻快的事很少再有：家里还在难过，读起来也不该紧接着「吃火锅吃到半夜」
const MOURN_DOM = new Set(['leisure', 'social', 'love']), MOURN_ID = new Set(['famHome', 'lottery']);
const mourning = () => { const L = S.flags.kidLost; return !!L?.length && nowM() - L[L.length - 1].m < 12; };
/** 第 m 个月的一个随机事件位置上抽是哪件事（null 是平静的一段时间）。
 *  带季节的事件（mo）只在那几个公历月份可选，权重乘「12 ÷ 月数」，让一年里被抽中的机会和不分季节时差不多；
 *  状态事件（pm）不参与抽取，每个月单独判定（见 planMonth） */
export function chooseEvent(used: Set<string> = new Set(), m = S.month) {
  const cm = calMonth(m), w: [string | null, number][] = [[null, QUIET_W(S.age)]], dk: Record<string, number> = {}, mourn = mourning();
  for (const ev of evLists().slot) {
    if (used.has(ev.id) || !evOK(ev, cm)) continue;
    let wt = typeof ev.w === 'function' ? ev.w() : (ev.w == null ? 1 : ev.w);
    if (ev.mo) wt *= MONTHS / ev.mo.length;
    if (S.recent.includes(ev.id)) wt *= 0.1;
    const dom = EV_DOM[ev.id]; if (dom) wt *= dk[dom] ??= domK(dom); // 格子所在领域的事更容易抽到（focus.ts）
    if (mourn && (dom && MOURN_DOM.has(dom) || MOURN_ID.has(ev.id))) wt *= 0.1;
    if (wt > 0) w.push([ev.id, wt]);
  }
  return wpick(w);
}

/** 生日那个月：定下这一年的事件位置、每年一次的抉择、里程碑、日常，排好这一年的格子 */
export function planYearSchedule() {
  // 上一年最后一个月给「下个月」排的事（at > 1）挪到这一年的第一个月；其余的都已经发生过
  S.queue = S.queue.filter(e => e.at > 1).map(e => ({ ...e, at: Math.min(e.at - 1, posIn(0, 1)) }));
  S.fT = {}; S.fStart = 0;
  // 随机事件：每年 2–3 个位置，分层铺满一整年（第 i 个落在这一年的第 i 段里，段内随机），生日那个月和它前一个月也会有；
  // 是哪件事，到了那个月按当时的处境再抽。这样每年的事件数和原来一样，只是条件（在不在职、结没结婚……）看的是事发那个月的状态。
  // 读大学的那几年是一生里时间最多、事也最多的几年：多一个位置（content/campus.ts）
  const n = S.age < 6 ? 2 : ['本科', '大专', '硕士'].includes(S.school) ? 4 : 3;
  S.evAt = [];
  for (let i = 0; i < n; i++) S.evAt.push((i + rnd()) / n);
  // 每年判定一次的抉择（结婚、裁员名单、拆迁）：落在这一年随机的一个月
  for (const id of yearDecisions()) enqueue({ at: posIn(ri(0, MONTHS - 1), rnd()), type: 'dec', id });
  if (MILESTONES.includes(S.age)) enqueue({ at: 0.02, type: 'ms' });
  planDaily(); // 日常：只用第二条随机数流，不影响上面这些
  S.queue.sort((a, b) => a.at - b.at);
  slotsYear();
}

/** 每个月开始时（第 0 个月在 planYearSchedule 之后）：学校的日历、这个月的随机事件、这个月该弹出的抉择 */
export function planMonth(m: number) {
  schoolMonth(m);
  huntMonth();
  const lo = monthStart(m), hi = monthStart(m + 1);
  for (const at of S.evAt || []) {
    if (at < lo || at >= hi) continue;
    const used = new Set(S.queue.filter(e => e.type === 'ev').map(e => e.id));
    const id = chooseEvent(used, m);
    if (id) enqueue({ at, type: 'ev', id });
  }
  // 状态事件（离婚、父母离婚、按学校日历的军训、百日誓师……）：每个月按各自的概率判定，不占上面的位置
  const cm = calMonth(m);
  for (const ev of evLists().st[cm]) {
    if (!evOK(ev, cm) || queued('ev', ev.id)) continue;
    const p = ev.pm();
    if (p > 0 && chance(p)) enqueue({ at: posIn(m, rnd()), type: 'ev', id: ev.id });
  }
  // 状态触发的抉择（待业、生病、父母病了……）每个月都查，状态一出现，下个月开始时就排进来；同一个月最多两个
  let k = 0;
  for (const id of monthDecisions()) {
    if (queued('dec', id)) continue;
    (S.decAt ||= {})[id] = nowM();
    enqueue({ at: posIn(m, rnd()), type: 'dec', id });
    if (++k >= 2) break;
  }
}

// ===== 入学的那几句 =====
// 上幼儿园、上小学、升初中每一生都有：原来城里的一句、农村的一两句，连着玩局局都一样（「上小学了。开学第一天，门口挤满了拍照的家长。」七成多的局里都有）。
// 现在拆成几截按这一生挑（journal.ts 的 seedSay，不耗随机数）：在哪上的（学校的名字和成绩单上的一样，docs.ts 的 primarySchool）、谁送去的、那天的一个画面
/** 开学那天送你去的人：留守的是带你的老人或在家的那一方；父母离了婚的是你跟着的那一位；其余爸爸妈妈里挑 */
function sendWho(key: string) {
  if (S.flags.lb || S.flags.parDiv) return carer();
  const f = S.fam;
  return seedSay(key, [[f.mom.alive, '妈妈'], [f.dad.alive, '爸爸'], [f.mom.alive && f.dad.alive, '爸妈'], [f.mom.alive && f.dad.alive, '妈妈']]) || carer();
}
const taOf = (w: string) => w === '爸妈' ? '他们' : /[爸爷公]/.test(w) ? '他' : '她';
function kgLine(rural: boolean) {
  const who = sendWho('kg.who'), ta = taOf(who), mig = !!S.flags.mig && !S.flags.migBack;
  const where = rural
    ? seedSay('kg.at', ['上了镇上的幼儿园，每天坐校车来回。', `上了镇上的中心幼儿园。每天早上${who}骑电动三轮送你去，车斗里垫着一床旧棉絮。`, '上了村口的幼儿园，一个班二十来个孩子，大的小的坐在一起。'])
    : mig ? seedSay('kg.at', [`上幼儿园了，是${S.loc.city}城中村里的一家民办园，老师说话和你家一个口音。`, '上幼儿园了。公办园排不上，上的是巷子里的一家民办园，一楼原来是个服装店。'])
    : seedSay('kg.at', ['上幼儿园了。', '上幼儿园了，小区旁边的公办园，报名那天门口排到了马路上。', [S.q >= 4, '上幼儿园了，一所双语幼儿园，老师都叫英文名。'], [S.q <= 3, '上幼儿园了，离家两条街的一所民办园，一个月的学费顶家里半个月的菜钱。'], `上幼儿园了。${who}给你买了一个小书包，上面印着你最喜欢的动画片。`]);
  const scene = seedSay('kg.scene', ['', '分到了小班，午睡的小床在靠窗那一排。', `老师在你衣服上别了一张写着名字的贴纸，晚上回家${who}也没舍得撕。`, '第一天的午饭有鸡腿，你回家说了一晚上。', `下午四点放学，${who}每天都站在门口最前面。`, [rural, `${who}把你送到门口，在外面站了一会儿才走。${ta}说你连头都没回。`], [!rural, '班里的小朋友带着各种各样的水壶，你一个一个看过去，觉得自己的最好看。']]);
  return scene ? `${where}${where.endsWith('。') ? '' : '。'}${scene}` : where;
}
function primaryLine(rural: boolean) {
  const who = sendWho('pri.who'), ta = taOf(who), sch = primarySchool(), mig = !!S.flags.mig && !S.flags.migBack;
  if (mig) return `上小学了。在${S.loc.city}借读，开学前${who}跑了好几趟，居住证、社保证明、租房合同，材料凑了一大袋。` + seedSay('pri.mig', ['开学那天，班里一半的孩子和你一样，说话带着老家的口音。', `${who}在校门口叮嘱你：「人家问你是哪儿的，就说是${PBY[S.home.p].n}的。」`, '学校在厂区后面，放学的时候，校门口停满了电动车。']);
  if (rural) {
    const go = seedSay('pri.go', [plainHome() ? '背上新书包，沿着田埂走半个小时，去村里的小学。' : '背上新书包，走半个小时的山路去村里的小学。',
      `上小学了，在${sch}。${who}送你到校门口，往你兜里塞了一个煮鸡蛋，说中午饿了吃。`,
      `上小学了。村里的小学撤并了，要去镇上的中心小学，每天早上六点半在村口等校车。`,
      `上小学了，在${sch}。一个年级只有一个班，你们班十几个人，老师教语文也教数学。`]);
    return go + seedSay('pri.r', ['', `新书包是${who}去镇上赶集买的，你背着它在院子里转了好几圈。`, '开学第一天，老师让你们在本子上写自己的名字，你写了半节课。', [ta !== '他们', `${who}在路口站着，一直看着你走进校门。`]]);
  }
  const open = seedSay('pri.open', [`上小学了，进了${sch}。`, `上小学了，在${sch}读一年级。`, '上小学了。']);
  const scene = seedSay('pri.c', ['开学第一天，门口挤满了拍照的家长。', `${who}请了半天假送你，在校门口给你拍了一张照片。照片上你板着脸，手里攥着书包带。`,
    '开学第一天，老师让每个人站起来说自己的名字。轮到你的时候，你脑子一下空了。', '第一节课学写自己的名字，你的名字笔画多，写出了格子。',
    `放学的时候，校门外的家长站成一排，你一眼就找到了${who}。`, '新校服大了一号，袖子挽了两道。', '一年级的教室在一楼，窗外是操场。你上课的时候总往外看。']);
  return open + scene;
}
function middleLine(rural: boolean, town: boolean) {
  if (rural) {
    const t = countyMid() ? '小学毕业，去县城读初中，开始住校。每周回家一次。'
      : S.flags.board ? '小学毕业，去镇上读初中，开始住校。每周回家一次，带一罐家里腌的咸菜。' : town ? '小学毕业，去镇上读初中。' : '小学毕业，去镇上读初中，每天骑车来回，路上二十分钟。';
    return t + seedSay('mid.r', ['', [S.flags.board || countyMid(), '宿舍是上下铺，一间屋住十二个人，第一个晚上你没怎么睡着。'], [S.flags.board || countyMid(), `第一次离家住。${carer()}给你缝了一个装饭票的小布袋，挂在脖子上。`], '毕业照上，你站在最后一排，只露出半个脑袋。', '小学的同学，一半去了别的学校，一半跟你分在了一个班。']);
  }
  const no = '一二三四五六七八九'[dn('mid', 9)];
  return seedSay('mid.c', ['小学毕业，上了初中。', `小学毕业，按片区分到了${S.home.city}${no}中。`, `小学毕业，上了${S.home.city}第${no}中学。`])
    + seedSay('mid.c2', ['', '毕业那天，同学们在校服上互相签名，你那件被签满了，后来一直没洗。', '初中离家远了，你开始自己坐公交上学。', '书包换成了更大的双肩包，里面的书一下子多了一倍。', '分班考试那天下着雨，你的鞋湿了一上午。', '毕业照上，你站在最后一排，只露出半个脑袋。']);
}

// ===== 学校的日历（见 calendar.ts）=====
// 9 月：上幼儿园、上小学、小学毕业升初中；6 月：中考、高考；6–7 月：职高、大学毕业
function schoolMonth(m: number) {
  const cm = calMonth(m), cy = calYear(m), rural = S.loc.kind === 'rural';
  if (cm === 9) {
    if (cy === entryYear() - 3 && !S.school) {
      S.flags.kg = chance(rural ? 0.85 : 0.96) ? 1 : 0;
      if (S.flags.kg) {
        log(kgLine(rural), 'ev', null, 'kinder');
        // 「幼儿园第一天」紧跟着入园出现（原来按年龄窗口随机排，会排在入园之前，没上幼儿园的人也会遇到）；只有这一局抽到了这道题的（content/kid.ts）
        if (S.done.dec_kidKg == null && !queued('dec', 'kidKg') && inDeck('kidKg')) enqueue({ at: posIn(m, 0.1 + rnd() * 0.3), type: 'dec', id: 'kidKg' });
      } else log(`没有上幼儿园，每天跟着${carer()}在家附近转。`, 'ev');
    }
    if (!S.school && S.edu === 0 && S.age <= 8 && cy >= entryYear()) {
      S.school = '小学'; S.schoolEnd = cy + 6;
      major(primaryLine(rural), 'ev', 'primary');
    } else if (S.school === '小学' && cy >= S.schoolEnd) {
      S.school = '初中'; S.schoolEnd = cy + 3; S.edu = 1;
      // 农村的初中：去县城的住校；说了留在镇上的每天骑车（content/kid.ts 的「县城的初中」）；没问过的多半住校（估计八成五）
      const town = S.flags.kid?.kidCounty === 'town';
      S.flags.board = rural && (countyMid() || !town && chance(0.85)) ? 1 : 0;
      log(middleLine(rural, town), 'ev', null, 'middle');
    }
  }
  if (cm === 1 && S.school === '小学' && cy === S.schoolEnd - 5) reportCard(); // 一年级上学期期末
  if (cm === 6 && S.school && S.school !== '小学' && cy >= S.schoolEnd) {
    const id = schoolDecision();
    if (!id || queued('dec', id)) return;
    // 中考在 6 月中下旬，高考成绩和填志愿在 6 月下旬；毕业去向在 6 月或 7 月
    const late = id === 'gaokao' ? 0.75 : id === 'zhongkao' ? 0.5 : 0.3;
    const mm = (id === 'graduate' || id === 'vocgrad') && m < MONTHS - 1 && chance(0.5) ? m + 1 : m;
    enqueue({ at: posIn(mm, mm === m ? late + rnd() * (0.95 - late) : rnd() * 0.6), type: 'dec', id });
  }
}

/** 生日那个月：退休、不再种地（入学按公历 9 月，见 schoolMonth） */
export function scheduleYearStart() {
  // 到了退休年龄还在待业的，也直接退休（按原来那一行的退休年龄），不再找工作
  if ((isWorking() || S.job === 'seeking') && S.age >= retireAge()) retire();
  farmPension(); // 种地的满 60 岁领城乡居民养老金，地接着种
}
