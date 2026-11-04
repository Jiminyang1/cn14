// 每年的时间安排：空闲时间放在哪里。6–17 岁 1 格、18 岁起 2 格，两格可以放同一件事（全力投入，第二格打折）。
// 玩家要感觉得到（AGENTS.md）：
// · 状态：每格每年的效果见 FOCUS 的 e，每个月月底按这个月放在各项上的时间结算；幸福例外，抬高的是目标值（focusH）；
// · 遇到什么事：格子所在领域的随机事件更容易抽到（schedule.ts 的 chooseEvent 用 domK），好事坏事一起多；
// · 具体结果：工作 → 涨工资、被挖；恋爱 → 认识人、感情；家人 → 婚姻更稳；
// · 一生的回响：每一项一辈子放了多少年记在 S.fy，几十年后会被提起（content/echoes.ts），结局里也看得到（story.ts）。

import { S } from './state';
import { chance, clamp, wpick } from './rng';
import { JOBS, RAISE, isWorking, raise } from './career';
import { log, seedSay, varyIf } from './journal';
import { MONTHS, perMonth } from './monthly';

declare module './types' {
  interface Life {
    slots?: (string | null)[]; // 这一年的格子（slotN 个）；自动抉择（或无界面）时每年生日那个月替你分好，显示的就是结算的
    slotPin?: boolean[];       // 玩家亲手选过的格子：开着自动抉择也不再替你换（那一项不能再选了才换）
    fy?: Record<string, number>; // 一辈子在每一项上放了多少格·年
  }
}

// ===== 能放什么 =====
// e：一格放满一整年的效果（每个月结算 1/12）；dom：属于哪个领域（这个领域的随机事件更容易抽到）
export const FOCUS = {
  study: { n: '学习', d: '多花时间读书、写作业', e: { kn: 5, h: -2.5, so: -1 }, dom: 'study', ok: () => S.age >= 6 && (S.school || S.age < 18) },
  play: { n: '玩耍', d: '跑出去玩、看动画、打游戏', e: { h: 6, kn: -2, so: 2 }, dom: 'leisure', ok: () => S.age >= 6 && S.age < 18 },
  friends: { n: '朋友', d: '和朋友待在一起', e: { so: 7, h: 3, kn: -1 }, dom: 'social', ok: () => S.age >= 6 },
  sport: { n: '运动', d: '跑步、打球、跳绳', e: { hl: 5, h: 2 }, dom: 'health', ok: () => S.age >= 6 && S.age < 70 },
  work: { n: '工作', d: '加班、学技能、争取升职', e: { h: -2.5, hl: -2.5, so: -1 }, dom: 'work', ok: () => isWorking() },
  love: { n: '恋爱', d: '多出去认识人', e: { so: 2, h: 2 }, dom: 'love', ok: () => S.age >= 18 && S.age < 60 && !S.fam.married },
  family: { n: '家人', d: '陪伴配偶和孩子', e: { so: 4, h: 4 }, dom: 'family', ok: () => S.age >= 22 },
  hobby: { n: '爱好', d: '做自己喜欢的事', e: { h: 6, so: 1 }, dom: 'leisure', ok: () => S.age >= 18 },
  rest: { n: '养身体', d: '好好吃饭睡觉，按时体检', e: { hl: 5, h: 1 }, dom: 'health', ok: () => S.age >= 18 },
};
// 格子旁边写的「有什么用」（状态以外的结果）
const MORE: Record<string, string> = {
  study: '', work: '更容易涨工资、被别的公司挖', love: '更容易认识人，感情更好',
  family: '婚姻更稳，和孩子更亲（父母那边要自己回家看看）', friends: '朋友多了，事也多了', sport: '少生病', rest: '少生病', hobby: '日子过得有滋味', play: '开心',
};
export const focusMore = (k: string) => k === 'study' ? (S.age < 18 ? '成绩更好，中考高考更有把握' : '学得更扎实，毕业去向更好') : MORE[k];
export const focusList = () => Object.keys(FOCUS).filter(k => FOCUS[k].ok());

// ===== 格子 =====
/** 这个年纪有几格：6 岁以前没有（由大人带着），6–17 岁 1 格，18 岁起 2 格 */
export const slotN = (a = S.age) => a < 6 ? 0 : a < 18 ? 1 : 2;
// 两格放同一件事：第二格只算 SAME2（全力投入，效果递减）
export const SAME2 = 0.6;
/** 现在的格子里，重心 k 一共算几格（0、1、1.6） */
export function slotW(k: string, slots = S.slots) {
  let w = 0, seen = false;
  for (const x of slots || []) if (x === k) { w += seen ? SAME2 : 1; seen = true; }
  return w;
}
/** 现在的格子里，领域 dom 一共算几格 */
export function domW(dom: string, slots = S.slots) {
  let w = 0;
  for (const k in FOCUS) if (FOCUS[k].dom === dom) w += slotW(k, slots);
  return w;
}
/** 这个月有没有一格放在「恋爱」上（说过「现在不想谈」的，放上恋爱就是又想谈了，见 romance.ts） */
export const loveNow = () => slotW('love') > 0;
// 格子所在领域的事件更容易抽到：每一格把这个领域的权重抬高 DOM_K 倍（一格 ×3，两格都放 ×4.2）。
// 不做归一：放在哪里，这一生就真的多遇到那一类事
export const DOM_K = 2;
export const domK = (dom: string) => 1 + DOM_K * domW(dom);

// ===== 自动分配 =====
// 按处境：上学的多学习、上班的多工作，年轻单身的多恋爱，结了婚的多陪家人，上了年纪的多养身体
const autoW = (k: string) => ({ study: S.school ? 3 : 1, play: 2, friends: 1.5, sport: 1, work: 3, love: S.flags.noWed ? 0 : S.age < 32 ? 2 : 0.5, family: S.fam.married ? 2.5 : 1, hobby: 1, rest: S.age > 50 ? 2.5 : 0.8 })[k] ?? 1;
// 第二格放和第一格一样的，权重再乘 SAME_W（多数人会分开放）
const SAME_W = 0.5;
export function autoFocus(not: string | null = null) {
  const l = focusList(); if (!l.length) return null;
  return wpick(l.map(k => [k, autoW(k) * (k === not ? SAME_W : 1)]));
}
/** 生日那个月：格子数随年龄变（6 岁、18 岁），不能再选的清掉。玩家亲手选的留着（开着自动抉择也不换）；
 *  其余的每年按这时的处境重新分（不操作也合理：上学时多学习，上了班多工作，结了婚多陪家人） */
export function slotsYear() {
  const n = slotN(), pin = (S.slotPin || []).slice(0, n);
  const cur = (S.slots || []).slice(0, n).map((k, i) => k && FOCUS[k] && FOCUS[k].ok() && pin[i] ? k : null);
  while (cur.length < n) cur.push(null);
  for (let i = 0; i < n; i++) if (!cur[i]) { cur[i] = autoFocus(i ? cur[0] : null); pin[i] = false; }
  S.slots = cur; S.slotPin = pin;
}

// ===== 记账 =====
// 改格子：先把旧格子从上次改动到现在这一段时间记上。
// 记账只看「在哪些时刻改了格子」和月底的时刻，与每一步推进多远无关，所以重放逐位一致
export function setSlot(i: number, k: string | null) {
  closeFocus();
  const s = (S.slots || []).slice();
  while (s.length < slotN()) s.push(null);
  if (i >= 0 && i < s.length) { s[i] = k; (S.slotPin ||= [])[i] = true; }
  S.slots = s;
}
function closeFocus() {
  const t0 = S.fStart || 0, dt = S.t - t0;
  if (dt > 0) for (const k of new Set(S.slots || [])) if (k) S.fT[k] = (S.fT[k] || 0) + dt * slotW(k);
  S.fStart = S.t;
}
// 拼工作涨工资：一格放满一年 15% 的机会（两格 1.6 份约 24%），换算成每月；越接近个人上限涨得越少（career.ts 的 raise）
const RAISE_P = 0.15;
// 说法按这一行写：坐办公室的、有编制的、厂里工地上的、种地的、开店当老板的、跑外卖开网约车的（原来种地的也是「领导把最难的活交给你」）。
// 每句一生只用一次，说得通的都用过了照样涨，只是不再写（一生里不读到一字不差的同一句）
const raiseLines = (): [unknown, string][] => {
  const j = S.job, J = JOBS[j] || ({} as any), desk = !J.blue && j !== 'boss', priv = !!J.priv, emp = !J.blue || ['factory', 'skilled', 'build', 'migrant'].includes(j);
  const shop = j === 'shop' || j === 'boss', road = j === 'rider' || j === 'driver';
  // 句子的条数和条件不能动（varyIf 用完了就不再耗随机数，多一句少一句都会牵动这一生）：要多几种说法，就在一句里面按种子换（seedSay）
  const c = S.loc.city, pt = S.fam.married && S.fam.partner?.alive ? S.fam.partner.name : '';
  // 坐在哪儿：护士在护士站、医生在值班室、老师和公务员在办公室，只有公司里的才是「工位」（原来护士也「在工位上坐了一会儿」）
  const seat = j === 'nurse' ? '护士站' : j === 'doctor' ? '值班室' : j === 'teacher' || j === 'civil' ? '办公室' : '工位上';
  return [[emp, seedSay('rw0', ['工作上很拼，涨了工资。', '这一年你几乎没休过周末。年底调薪的时候，你的那一档往上走了一格。', [!!pt, `工作上很拼，涨了工资。${pt}说，涨的那点钱还不够你买药的，你笑了笑。`]])],
    [desk, seedSay('rw1', ['年底考核拿了优秀，工资涨了一档。', `年底考核拿了优秀。拿到结果那天，你在${seat}坐了一会儿，才想起来该高兴。`])],
    [priv, seedSay('rw2', ['项目做得漂亮，领导在会上点了你的名，下个月工资条多了一截。', `项目上线那天，你在${c}的写字楼里熬到了天亮。下个月，工资条上多了一截。`])],
    [emp, seedSay('rw3', ['加了一年的班，换来一次加薪。', '加了一年的班，换来一次加薪。你算了算，摊到每个加班的晚上，也就一顿外卖钱。'])],
    [priv, seedSay('rw4', ['同一批进来的人里，你第一个涨了薪。', '同一批进来的人里，你第一个涨了薪。消息传得很快，那几天食堂里有人冲你挤眼睛。'])],
    [priv || J.stable, seedSay('rw5', ['领导把最难的活交给你，干成了，工资也跟着涨了。', '那件谁都不想接的活落到了你头上。干成以后，领导没多说什么，工资涨了。'])],
    [priv, seedSay('rw6', ['调薪的名单出来，你的名字排在前面。', '调薪的名单出来，你的名字排在前面。你装作没看见，回到工位上，又看了一遍。'])],
    [emp, seedSay('rw7', ['这几年攒下的口碑，换来了一次加薪。', '这几年踏踏实实攒下的口碑，换来了一次加薪。老同事说：「早该给你涨了。」'])],
    [J.blue && emp, '计件的活你干得最快，月底的工资条上多了一截。'], [J.blue && emp, '班长把最难的活交给你，干成了，工资也跟着涨了一级。'],
    [j === 'farmer', '多包了几亩地，起早贪黑忙了一年，卖粮的钱比往年多了一截。'], [j === 'farmer', '跟着村里的合作社种了新品种，收的时候卖了个好价钱。'], [j === 'farmer', '农闲的时候也没歇着，出去打了几个月零工，一年下来多挣了一笔。'],
    [shop, '生意做顺了，回头客越来越多，一个月多挣了一截。'], [shop, '起早贪黑守着店，这一年的流水比去年多了两成。'], [shop, '接下了一笔大单，忙了两个月，赚得比往年都多。'],
    [road, '每天多跑两个小时，这个月的收入排进了站点前十。'], [road, '摸熟了哪片单多、哪个点好等，一个月多挣了一截。'],
    // 各行自己的说法：拼了一年，在这一行里是什么样子
    [j === 'nurse', '这一年你多上了几十个夜班，年底的绩效排在了科里前头。'], [j === 'doctor', '这一年你的门诊量是科里最多的，绩效工资涨了一截。'],
    [j === 'teacher', '带的班期末考了年级第一，绩效奖多发了一截。'], [j === 'civil', '这一年材料写得多、事办得稳，年底考核优秀，多发了一个月的奖励工资。'],
    [j === 'tech', '你负责的系统一整年没出过大故障，年终奖多拿了两个月。'], [j === 'sales', '这一年的业绩排进了前三，提成的比例往上调了一档。'],
    [j === 'engineer', '你盯的那个项目提前交付，项目奖发了一大笔。'], [j === 'skilled', '一年里车间最难的几个活都是你干下来的，技能津贴往上调了一档。'],
    [j === 'clerk', '部门里的杂事你一件件理顺了，年底评了个「优秀员工」，工资涨了一档。']];
};
// 幸福不在这里每年加：每年都加、每年只拉回四分之一，几年下来谁都顶到 100。改成抬高幸福的目标值（focusH，stats.ts 的 drift 用），
// 放在爱好上的那几年日子更有滋味，换走了就慢慢回落
const EFF: Record<string, [string, number][]> = {};
for (const k in FOCUS) EFF[k] = (Object.entries(FOCUS[k].e) as [string, number][]).filter(([s]) => s !== 'h');
/** 现在的格子让幸福的目标值高（低）多少：每一格就是 FOCUS 里写的那个 h（两格放同一件事，第二格打折） */
export function focusH() {
  let t = 0;
  for (const k in FOCUS) { const h = FOCUS[k].e.h; if (h && FOCUS[k].ok()) t += h * slotW(k); }
  return t;
}
/** 重心 k 这个月算 w 格（一格放满一个月是 1）：结算 1/12 年的效果，记进一生的账 */
function applyOne(k: string, w: number) {
  const f = FOCUS[k]; if (!f || !f.ok() || w <= 0) return;
  const x = w / MONTHS, st = S.st;
  for (const [s, v] of EFF[k]) st[s] = clamp(st[s] + v * x * (s === 'kn' && v > 0 ? 1 - st.kn / 115 : 1), 0, 100);
  (S.fy ||= {})[k] = (S.fy[k] || 0) + x;
  if (k === 'work' && w > 0.4 && chance(perMonth(Math.min(0.95, RAISE_P * w)))) { raise(RAISE.work); const t = varyIf('raiseWork', raiseLines()); if (t) log(t, 'good'); }
}
/** 这个月的格子：按这个月在各项上放的时间结算，然后从下个月重新记 */
export function applyFocus() {
  if (S.headless || S.auto) {
    // 自动的月份不看时间账：从月底重新记，清掉玩家在这个月里改格子时记下的。
    // 年中某一格不能再选了（结了婚不能再选恋爱、没了工作不能再选工作），那一格重新抽，保证每个月都有效果
    S.fStart = S.t; S.fT = {};
    const s = S.slots || [];
    for (let i = 0; i < s.length; i++) if (s[i] && !FOCUS[s[i]].ok()) { s[i] = autoFocus(i ? s[0] : null); if (S.slotPin) S.slotPin[i] = false; }
    for (const k of new Set(s)) if (k) applyOne(k, slotW(k, s));
    return;
  }
  closeFocus();
  for (const k in S.fT) applyOne(k, S.fT[k] * MONTHS);
  S.fT = {};
  // 玩家选的那一格不能再选了（结了婚、丢了工作）：下个月起换成按处境的一项，回到自动
  const s = S.slots || [];
  for (let i = 0; i < s.length; i++) if (s[i] && !FOCUS[s[i]].ok()) { s[i] = autoFocus(i ? s[0] : null); if (S.slotPin) S.slotPin[i] = false; }
}

// ===== 每个月月底 =====
export function focusMonth(m: number) {
  applyFocus();
  // 下一年从 t = 0 重新记（planYearSchedule 也会这样重置；这里再做一次，不依赖它）
  if (m === MONTHS - 1) S.fStart = 0;
}
