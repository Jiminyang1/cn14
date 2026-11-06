// 学了不喜欢的专业：高考没录到想学的（服从调剂分过去的、「先看学校」拿专业换学校的、征集志愿捡的空位），这件事在这一生里接着走。
// · 录取的时候记下想学的（wantMj：第一张选的专业，先看学校的是「没定」）、是不是调剂过来的（mjAdj）、哪一年录的（mjAt）：mjMark
// · 大一下学期（录取第二年的 4 月）问一次「转专业？」（switchmj，岔路口，一生一次）：
//   申请转去想学的（p：学识、学校、那个专业热不热；高职机会小一些）/ 将就读下去 / 退学回去复读（六月再考一次，晚一年）。
//   实际读的 ≠ 想学的、或者调剂过来的才问；先看学校的、读的又是冷门的，按性格和学识有一部分人问（mjAsk，不耗随机数）。
//   自动的人生按性格和学识定一项（mjDef），不抽签
// · 读下去的（没去申请的、转没转成的，记在 mjMeh）：找工作对口的少一些、想学的那一行多一些（career.ts 的 jobWeights）；
//   毕业去向多一项「转行去做X」，考研可以跨专业考想学的（decisions.ts 的 graduate）
// · 回响：大学里读着没劲；同学聚会上坐在旁边的人当年学的就是那个专业；工作里碰到那一行；孩子填志愿，你说「学你想学的」（mid.ts 的 kidcollege）；
//   老了翻出当年的录取通知书。小传里转没转成、一辈子干了这一行的，写成一条线（story.ts 的 mjThread）
// 抉择由 decisions.ts 并进 DEC、在 monthDecisions 里排；回响由 events.ts 并进 EVENTS
import type { Choice, Kid, Life } from '../types';
import { S } from '../state';
import { chance, clamp } from '../rng';
import { eff } from '../stats';
import { seedPick, seedSay } from '../journal';
import { calMonth, calYear } from '../monthly';
import { MAJOR_LIST, majorsOf, wishW } from '../education';
import { markDoc, uniYears } from '../docs';
import { JOBS, MAJOR_JOBS, dreamJobs, isWorking, mainWork, mjDream } from '../career';
import { moveTo } from '../place';
import { pz } from '../personality';
import { makeName } from '../names';
import { parentsWord } from '../parents';

declare module '../types' {
  interface Flags {
    wantMj?: string;  // 高考第一张选的专业（先看学校的是「没定」）
    mjAdj?: 1;        // 录到的专业是调剂过来的（征集志愿捡的空位也算）
    mjAt?: number;    // 哪一年录取的：第二年 4 月问转专业
    /** 转专业那一问：选了什么、转没转成、从哪个转去哪个、几岁、在哪所学校；cross：后来跨专业考研读了想学的 */
    mjSw?: { k: 'go' | 'stay' | 'redo'; ok?: 1; from: string; to?: string; a: number; uni: string; cross?: 1 };
    mjMeh?: string;   // 将就读下去的那个专业（没去申请的、转没转成的）；跨专业考研读成了想学的，清掉
  }
  interface Kid { mjMine?: 1 } // 填志愿那年你说了「学你想学的」（mid.ts 的 kidcollege）
}

/** 高考录取（或者滑档以后读了征集志愿）的时候：记下想学的、是不是调剂的 */
export function mjMark(want: string | null, adj: boolean) {
  S.flags.wantMj = want || '没定'; S.flags.mjAdj = adj ? 1 : undefined; S.flags.mjAt = calYear();
}
/** 这个月该不该排「转专业？」：录取第二年的 4 月，人在读本科、大专（复读、退学了的不算） */
export const mjDue = () => !!S.flags.wantMj && S.flags.mjAt === calYear() - 1 && calMonth() === 4 && (S.school === '本科' || S.school === '大专') && !!S.flags.major && S.done.dec_switchmj == null;

const heat = (n: string) => MAJOR_LIST.find(m => m.n === n)?.heat ?? 1;
// 转专业成不成：看成绩（学识），名校的转专业政策松一些，高职的名额少；转进最热的那几个（计算机、临床、电子信息）难一些（估计）
const TIER_B: Record<string, number> = { top: 0.12, '211': 0.08, ben1: 0.03, ben: 0, zhuan: -0.1 };
export const switchP = (to: string) => clamp(0.32 + (S.st.kn - 64) / 40 + (TIER_B[S.flags.tier] ?? 0) - (heat(to) < 0.8 ? 0.1 : 0), 0.05, 0.8);
const ZHUAN_T = new Set(['zhuan', 'zhiben']);
/** 说起这所学校：有校名的说校名，没有的说「太原那所普通本科院校」 */
const uniCall = (U: { name: string; city: string }) => U.name.includes('一所') ? `${U.city}那所${U.name.slice(U.name.lastIndexOf('一所') + 2)}` : U.name;

/** 想转去哪个：想学的那个（这所学校开的话）；先看学校的、调剂过来的，按心里想读的（wishW）在这所学校里比现在热的专业中挑一个（按种子，不耗随机数） */
function target(cur: string, want: string | null) {
  const U = S.flags.uni; if (!U) return null;
  const has = majorsOf(U).map(m => m.n).filter(n => n !== cur);
  if (want) return has.includes(want) ? want : null;
  const hot = has.filter(n => heat(n) < heat(cur) - 0.1);
  return hot.length ? seedPick('mjTo', hot.map(n => [n, wishW(n)])) : null;
}
/** 先看学校、没被调剂的：读的是冷门的、又不是随遇而安的人才问（性格和学识，不耗随机数） */
const mjAsk = (cur: string) => heat(cur) >= 1.1 && 0.5 * pz('n') + 0.4 * pz('r') - 0.3 * pz('a') + (S.st.kn - 70) / 25 > 0.1;

export const MAJOR_DEC = {
  switchmj: {
    fork: true,
    build: () => {
      const U = S.flags.uni, cur = S.flags.major, w = S.flags.wantMj;
      if (!U || !cur || !w) return null;
      const any = w === '没定', want = any ? null : w, adj = !!S.flags.mjAdj;
      if (want === cur || any && !adj && !mjAsk(cur)) return null;
      // 退学复读：二十一岁以下、以前没复读过的（高考那一条记过两回就是复读过）
      const to = target(cur, want), redo = S.age <= 21 && S.log.filter(e => e.id === 'dec_gaokao').length < 2, zhuan = ZHUAN_T.has(U.tier);
      if (!to && !redo) return null;
      const p = to ? switchP(to) : 0, ch: Choice[] = [];
      // 转去临床的要多读一年（本科临床五年）：写在小字里
      const longer = to && !zhuan ? uniYears(U.tier, to) - uniYears(U.tier, cur) : 0;
      if (to) ch.push({ k: 'go', label: `申请转到${to}`, sub: longer > 0 ? `转过去要补修几门课，多读${longer}年` : '转过去要补修几门课', tilt: { r: 0.3, c: 0.2 }, p });
      ch.push({ k: 'stay', label: '将就读下去', sub: `毕业证上写的是${cur}`, tilt: { r: -0.3, a: 0.2 } });
      if (redo) ch.push({ k: 'redo', label: '退学，回去复读再考一次', sub: '晚一年，这一年的学费不退', tilt: { r: 0.5, c: 0.3 } });
      // 自动的人生：按性格和学识定一项（不抽签）。敢闯、认真、有把握的去申请；又敢闯又读得好、想学的够不着的退学重考；别的读下去
      const drive = 0.6 * pz('r') + 0.4 * pz('c') + (p - 0.42) * 3 + (want ? 0.3 : 0) + (adj ? 0.2 : 0);
      const def = redo && want && !to && pz('r') + pz('c') > 0.6 && S.st.kn >= 60 ? 'redo'
        : redo && want && pz('r') + pz('c') > 0.7 && S.st.kn >= 58 && heat(want) <= heat(cur) - 0.25 ? 'redo'
        : to && drive > 0 ? 'go' : 'stay';
      for (const c of ch) c.w = c.k === def ? 1 : 0;
      const uni = U.name.includes('一所') ? '学校' : U.name;
      const head = want ? `大一快读完了。你当初想学的是${want}，读的是${cur}${adj ? '，调剂过来的' : ''}。` : adj ? `大一快读完了。${cur}是调剂过来的，读了一年，还是读不进去。` : `大一快读完了。当初先挑的学校，专业是${cur}，读了一年，越读越没劲。`;
      const tail = to ? `${uni}每年春天有一次转专业，${to}只收几个人。` : `${uni}没有${want}这个专业。`;
      return { title: '转专业？', body: head + tail, fact: '多数高校允许大一学生申请转专业，名额一般不超过本专业人数的一成，热门专业要看成绩（各校转专业办法，估计）', choices: ch, ctx: { cur, to, p, want, adj, uni: uniCall(U), longer } };
    },
    apply: (k: string, c: any) => {
      const sw = S.flags.mjSw = { k: k as 'go' | 'stay' | 'redo', from: c.cur, to: c.to || undefined, a: S.age, uni: c.uni } as NonNullable<typeof S.flags.mjSw>;
      if (k === 'go') {
        if (chance(c.p)) {
          sw.ok = 1; S.flags.major = c.to; S.flags.mjMeh = undefined; S.schoolEnd += c.longer;
          markDoc('admit', `转入${c.to}`, 'blue');
          eff({ h: 6 });
          return { t: seedSay('mjGoOk', [`转专业的名单贴出来，${c.to}那一栏有你的名字。搬去新班级那天，原来的室友帮你把书扛了过去。`,
            `笔试、面试都过了，下学期起你学${c.to}。${c.cur}的课本你留了一本，扉页上写着你的名字。`,
            `转进了${c.to}。新班上的人都比你早学了一年，头一个学期你天天泡在图书馆补课。`]), k: 'good' };
        }
        S.flags.mjMeh = c.cur; eff({ h: -5 });
        return { t: seedSay('mjGoNo', [`转专业的名单贴出来，${c.to}只收了几个人，没有你。你在公告栏前站了一会儿，回宿舍接着背${c.cur}的书。`,
          `面试的老师问你为什么想学${c.to}，你说了很多。结果出来，差了两名。`,
          `申请交上去，没转成。${c.to}的名额，都给了绩点排在前面的人。`]), k: 'bad', small: 1 };
      }
      if (k === 'stay') {
        S.flags.mjMeh = c.cur; eff({ h: -2 });
        const pw = parentsWord();
        return { t: seedSay('mjStay', [`转专业的申请表你领了一张，在抽屉里放到截止那天，没交。`,
          `想了一个春天，还是没去申请。${c.cur}就${c.cur}吧，你跟自己说，读出来再说。`,
          [!!pw, `${pw}在电话里说：「能读上就不错了，别折腾。」你把转专业的事放下了。`]]), small: 1 };
      }
      // 退学复读：回户口所在的地方，插进高三的班，六月再考一次（decisions.ts 的 gaokao 接着走，和去年的分数比）
      markDoc('admit', '退学', 'gray');
      const uni = c.uni;
      S.flags.uni = undefined; S.flags.major = undefined; S.flags.tier = undefined;
      S.school = '复读'; S.schoolEnd = calYear();
      if (S.loc.city !== S.home.city) moveTo(S.home);
      eff({ h: -6, kn: 3 });
      return { t: seedSay('mjRedo', [`办了退学，回到${S.home.city}，插进高三的教室，六月再考一次。${uni}的校徽你摘了下来，收进了抽屉。`,
        `你从${uni}退了学。班主任在电话里劝了你半个钟头。回家那天，${parentsWord() || '家里'}一句话也没说，给你收拾出了原来那张书桌。`,
        `退学手续办了一个下午。回到高中的复读班，同桌比你小一岁，问你大学是什么样的。你说：「也就那样。」`]), k: 'ev' };
    },
  },
};

// ===== 后续 =====
/** 这一生做得最久的，是那个不喜欢的专业主要的去处（不是想学的那一行也有的）：学了不喜欢的，干了一辈子 */
export function mjStuck(L: Life) {
  const sw = L.flags.mjSw, j = mainWork(L).job; if (!sw || !j) return false;
  return (MAJOR_JOBS[sw.from]?.[j] ?? 0) >= 1.5 && !(sw.to && j in (MAJOR_JOBS[sw.to] || {}));
}
/** 毕业去向里「转行去做X」：想学的那一行里、和现在这个专业对口的不一样的那一份（医生、护士要执照，没有） */
export function turnJob(): string | null {
  const cur = S.flags.major, d = mjDream();
  if (!S.flags.mjMeh || S.flags.mjMeh !== cur || !d) return null;
  // 现在这个专业主要的去处（学生物的有少数当工程师，不算）
  const mine = new Set(Object.entries(MAJOR_JOBS[cur] || {}).filter(([, w]) => w >= 1.5).map(([j]) => j));
  const xs = Object.entries(dreamJobs(d)).filter(([j]) => !mine.has(j) && JOBS[j]?.m > 0).sort((a, b) => b[1] - a[1]);
  return xs[0]?.[0] || null;
}
/** 毕业那天（读着不喜欢的）：一句 */
export const mjGradLine = () => {
  const cur = S.flags.major, y = S.school === '大专' ? '三' : '四';
  if (!S.flags.mjMeh || S.flags.mjMeh !== cur || S.school === '硕士') return '';
  return seedSay('mjGrad', [`毕业那天，你把${cur}的专业书捆成一摞，论斤卖给了楼下收废品的。`, `拍毕业照那天，你穿着学士服想：这${y}年，总算熬完了。`,
    `毕业典礼上念到${cur}专业，你跟着站起来，觉得念的是别人的名字。`, `收拾宿舍，${cur}的课本几乎是新的。你一本也没带走。`]);
};

// ===== 回响 =====
/** 孩子填志愿（mid.ts 的 kidcollege）：自己当年没学成想学的（没去申请、没转成），替孩子坚持一回「学你想学的」，一生一次。
 *  孩子本来要走「学了不喜欢的专业」那条线的（grown.ts 的 ln），这一回改成平平稳稳的那条 */
export function mjKid(k: Kid, mj: string, t: string): string {
  const sw = S.flags.mjSw;
  if (!sw || sw.ok || sw.cross || sw.k === 'redo' || S.done.mjKid != null) return '';
  S.done.mjKid = S.age; k.mjMine = 1;
  const was = k.ln === 'major';
  if (was) k.ln = 'steady';
  const alt = mj === '会计' ? '师范' : '会计', adj = S.flags.mjAdj ? '（调剂）' : '';
  return seedSay('mjKid', [[was, `亲戚们都劝${k.name}报个好找工作的专业。你只说了一句：「学你想学的。」${t}最后报了${mj}。你当年读的是${sw.from}，这事你没跟${t}提过。`],
    `填志愿那天，${k.name}问你该报什么。你说：「你想学什么，就报什么。」${t}报了${mj}。你想起自己那张录取通知书，专业那一栏是${sw.from}${adj}。`,
    `家里有人想让${k.name}报${alt}，说稳当。你头一回在这种事上没让步：「让${t}学${t}想学的。」${t}报了${mj}。`]);
}
const meh = () => !!S.flags.mjMeh && S.flags.mjMeh === S.flags.major;
// 几十年后回来的那一条：读下去的一生只来一条（同学聚会、工作里碰到那一行、翻出录取通知书，按种子挑）；转成了的、退学重考的只有录取通知书那一条
// 已经在想学的那一行里干着的，没有「工作里碰到那一行」；三条里来过一条就不再来
const ECHO_IDS = ['mjReunion', 'mjWork', 'mjLetter'];
const echo = (id: string) => !ECHO_IDS.some(x => S.done[x] != null) && (!S.flags.mjSw || S.flags.mjSw.ok || S.flags.mjSw.k === 'redo' ? id === 'mjLetter'
  : seedPick('mjEcho', [['mjReunion', 1], ['mjWork', isWorking() && !dreamIn(mjDream() || '') ? 1 : 0], ['mjLetter', 0.7]]) === id);
const ta = (sex: string) => sex === 'M' ? '他' : '她';
// 想学的那一行，别人在做的样子
const DREAM_DO: Record<string, string> = { doctor: '在市医院当医生', teacher: '在一所中学教书', tech: '在一家互联网公司写代码', engineer: '当了工程师', clerk: '在一家公司坐办公室', sales: '做销售做到了区域经理', nurse: '当了护士长', skilled: '开了一家修车厂' };
const dreamDo = (d: string) => { const j = Object.entries(MAJOR_JOBS[d] || {}).sort((a, b) => b[1] - a[1])[0]?.[0]; return (j && DREAM_DO[j]) || `做的就是${d}这一行`; };
const dreamIn = (d: string) => S.job in (MAJOR_JOBS[d] || {});
export const MAJOR_EVENTS: any[] = [
  // 大学里读着没劲
  { id: 'mjBored', a: [18, 24], once: 1, w: 6, c: () => meh() && (S.school === '本科' || S.school === '大专') && S.age > (S.flags.mjSw?.a ?? 99), run: () => {
    const cur = S.flags.major, d = mjDream();
    return seedSay('mjBored', [`${cur}的课你总坐在最后一排。期末考前三天才翻开课本，低空飞过。`, [!!d, `你常溜去${d}的教室蹭课，坐在最后一排，没人认得你。`],
      `大二了，${cur}的课越来越难，你越来越不想去。室友说你每天就醒着两个小时。`, [!!d, `图书馆里你借得最多的是${d}的书。${cur}的课本，还是开学时的样子。`]]);
  } },
  // 同学聚会：坐在旁边的人，当年学的就是你想学的那个专业
  { id: 'mjReunion', a: [32, 56], once: 1, w: 3, c: () => echo('mjReunion') && !!S.flags.mjSw && !S.flags.mjSw.ok && !S.flags.mjSw.cross && !!mjDream() && S.flags.major !== mjDream() && S.age - S.flags.mjSw.a >= 12, run: () => {
    const d = mjDream()!, sex = seedPick('mjPalSex', [['M', 1], ['F', 1]]) as 'M' | 'F', n = makeName(sex, '汉族', undefined, S.birthYear).full, t = ta(sex);
    const mine = dreamIn(d) ? '你后来也进了这一行，绕了一大圈。' : '';
    return { t: seedSay('mjReunion', [`高中同学聚会，坐你旁边的${n}当年考的就是${d}。${t}现在${dreamDo(d)}。说起这些年，你听得很仔细，没说当年你也想学这个。${mine}`,
      `同学聚会上，${n}说起自己的工作，一口一个行话。${t}当年学的是${d}，现在${dreamDo(d)}。你端着杯子听，${S.flags.mjSw!.k === 'go' ? '想起那年春天没转成的专业' : '想起大一那年领了又没交的那张转专业申请表'}。${mine}`,
      `聚会散场，${n}和你顺路。${t}学的是${d}，${dreamDo(d)}。${t}说：「你当年不是也想学这个吗？」你笑了笑，说早忘了。${mine}`]), k: 'ev' };
  } },
  // 工作里碰到那一行
  { id: 'mjWork', a: [26, 50], once: 1, w: 3, c: () => echo('mjWork') && meh() && !!mjDream() && isWorking() && !dreamIn(mjDream()!), run: () => {
    const d = mjDream()!, j = Object.entries(MAJOR_JOBS[d] || {}).sort((a, b) => b[1] - a[1])[0]?.[0], pw = parentsWord() || '家里人';
    if (j === 'doctor') return `陪${pw}去医院看病，接诊的大夫和你差不多年纪，胸牌上写着「主治医师」。走出诊室，你想起当年填的第一个志愿就是${d}。`;
    if (j === 'teacher') return '单位去一所中学做活动，你在教室后面站了一节课。讲台上的老师和你同岁，粉笔灰落了一肩膀。你看得出了神。';
    if (j === 'tech') return `单位新上了一套系统，来调试的是个年轻人，对着屏幕敲了一下午代码。你在旁边看着，想起当年你想学的就是${d}。`;
    if (j === 'nurse') return `住院的那几天，给你扎针的护士手又快又稳。你想起当年报的是${d}，后来没学成。`;
    return `工作上和一个学${d}出身的人打交道。说起本行，${seedSay('mjWorkTa', ['他', '她'])}头头是道。你听着，一句也没插。`;
  } },
  // 老了翻出当年的录取通知书
  { id: 'mjLetter', a: [60, 88], once: 1, w: 2, c: () => echo('mjLetter') && !!S.flags.mjSw && (S.docs || []).some(d => d.k === 'admit'), run: () => {
    const sw = S.flags.mjSw!, uni = sw.uni, n = (S.docs || []).filter(d => d.k === 'admit').length;
    if (sw.k === 'redo') return n >= 2 ? `收拾旧东西，翻出了两张录取通知书。头一张是${uni}的，${sw.from}专业，上面盖着「退学」。那一年你只读了大一。` : `收拾旧东西，翻出了${uni}的录取通知书，上面盖着「退学」。那一年你只读了大一。`;
    if (sw.ok) return `收拾旧东西，翻出了当年${uni}的录取通知书。专业那一栏是${sw.from}，旁边盖着一个蓝章：转入${sw.to}。这一辈子，就是从那一年拐的弯。`;
    // 不喜欢的那个专业，做得最久的就是它对口的那一行
    const stuck = !!S.flags.mjMeh && mjStuck(S);
    return `收拾旧东西，翻出了当年的录取通知书。专业那一栏写着${sw.from}${S.flags.mjAdj ? '（调剂）' : ''}。${stuck ? '这个专业你不喜欢，却干了一辈子。' : ''}你看了很久，又把它压回了箱底。`;
  } },
];
export const MAJOR_DOM: Record<string, string> = { mjBored: 'study', mjReunion: 'social', mjWork: 'work' };
