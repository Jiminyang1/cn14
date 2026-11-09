// 随机事件。
// 事件：{ id, a:[最小年龄,最大年龄], w:权重或函数, c:条件, once:只发生一次, gap:冷却年数, max:一生最多几次, mo:[公历月份], pm:每月的概率, big:人生大事（journal.ts 的 major）, run:()=>文字或{t,k,f} }
// 会反复发生的事：用 vary 换着说，max 不超过说法的条数，一生里就不会读到一字不差的同一句；第二次起能接上前一次的（evTimes），写「又」「这次」
// k: good / bad / loss / ev；f: 附带的一条真实统计
// 两种排法（schedule.ts）：
// · 一般的事件：每年 2–3 个位置，到了那个月按权重 w 抽一件。带 mo 的只在这几个公历月份可选（权重自动乘 12 ÷ 月数，一年的发生率大致不变）；
// · 状态事件（有 pm）：不参与抽取，每个月按 pm() 的概率判定（离婚这类按风险算的、军训这类按学校日历的），不占上面的位置。mo、条件、年龄照样检查

import type { Kid } from '../types';
import { divorceDoc, hospital, unitName } from '../docs';
import { JOBS, RAISE, RESID_LOW, inDorm, isWorking, quitJob, raise, residPen, workInCity } from '../career';
import { orgRisk, severance } from '../turns';
import { orgOf } from '../org';
import { pickMajor } from '../education';
import { PBY } from '../data';
import { S } from '../state';
import { evTimes, noRain, nth, rainSaid, seedFresh, seedPick, seedSay, vary, varyIf, varyLeft, varyOk } from '../journal';
import { crisisLine, loveOf, soon } from '../romance';
import { awayFromHome, farFromParents, placeInc } from '../place';
import { anyParent, bothParents, carer, childSupport, divorceSplit, parentsWord } from '../parents';
import { chance, clamp, gauss, pick, ri, wpick } from '../rng';
import { fexp } from '../fmath';
import { eff } from '../stats';
import { gkAge, kidsAlive, sibsAlive } from '../family';
import { partnerPay } from '../finance';
import { wan } from '../format';
import { sibToWed, sibWed } from '../kin';
import { pz, shape, tiltW } from '../personality';
import { calMonth, calYear } from '../monthly';
import { nowM } from '../calendar';
import { inKg } from '../schedule';
import { reimburse } from '../health';
import { ECHO_EVENTS, meetCrush, meetPal, palMeetText } from './echoes';
import { MAJOR_DOM, MAJOR_EVENTS } from './major';
import { LATE_DOM, LATE_EVENTS } from './late';
import { KID_DOM, KID_ECHOES, countyMid, kidSays } from './kid';
import { KIDS_DOM, KIDS_EVENTS, withMe } from './kids';
import { MID_DOM, MID_EVENTS } from './mid';
import { CAMPUS_DOM, CAMPUS_EVENTS } from './campus';
import { STRAIN_EVENTS } from './strain';
import { ORIGIN_DOM, ORIGIN_EVENTS, TONGUE_EVENTS } from './origin';
import { DEMOL_DOM, DEMOL_EVENTS } from '../demol';
import { BACKING_DOM, BACKING_EVENTS } from './backing';
import { slotW } from '../focus';
import { promoCapSay, promoPm, promoReady, promoSay, promoStuck } from './ladder';
import { planOf } from '../plans';
import { hobby } from '../hobby';
import { LIVE_MID, liveFx } from '../budget';
import { atKid, grownAt, kidCity, kidsW, whereKid } from '../abode';

declare module '../types' {
  interface Flags {
    parDivWith?: 'mom' | 'dad'; // 父母离婚后你跟着谁生活（判给谁）
    siteHurt?: number;          // 在工地上摔伤过（几岁）：一辈子只写一回
    viralK?: string;            // 火了的是哪一段视频（随手拍的、上班时、扶老人、广场舞）：回响、小传跟着写
    crashK?: string;            // 车祸是哪一种（过马路、骑电动车、坐大巴）：伤在哪儿、后来哪儿疼跟着写
  }
}

export const rural = () => S.loc.kind === 'rural';
/** 干体力活的（工厂、工地……）：写工作上的事别写成坐办公室的 */
const blue = () => !!JOBS[S.job]?.blue;
// 这一回养老金涨了每月多少（涨完以后调用：S.pension 是一年的，涨了 5%）
const penUpM = () => { const d = S.pension * (0.05 / 1.05) / 12; return d >= 100 ? Math.round(d / 10) * 10 : Math.max(1, Math.round(d)); };
/** 没有「客户」的工作：老师面对的是学生家长，医生护士是病人和家属，公务员是来办事的群众 */
const NO_CLIENT = new Set(['teacher', 'doctor', 'nurse', 'civil']);
const complainer = () => ({ teacher: '家长', doctor: '病人家属', nurse: '病人家属', civil: '来办事的人', tech: '用户', engineer: '甲方', clerk: '别的部门' } as Record<string, string>)[S.job] || '客户';
/** 自己干、没有领导和同事的营生：同事吵架、领导表扬这类事不写 */
const SELF_JOB = new Set(['farmer', 'shop', 'boss', 'rider', 'driver']);

export const dz = t => PBY[S.loc.p].dz.includes(t);
/** 童年抉择选了什么（content/kid.ts 记在 S.flags.kid） */
const kp = (id: string) => S.flags.kid?.[id];
// 周末的班（事件 classes）：和小时候「兴趣班」「奥数班」选的对得上
const classLines = (): (string | [unknown, string])[] => {
  const cl = kp('kidClass'), oly = kp('kidOly');
  return ['周末被报了好几个班：书法和编程，比上学还累。', [oly !== 'no' && oly !== 'one', '周六一整天在英语班和奥数班之间来回跑，午饭在车上吃。'], [!cl || cl === 'piano', '钢琴每天要练一个小时。你一边弹一边看钟，楼下的小孩在喊你出去玩。'], [cl !== 'draw', '画画和跆拳道换着上，一个学期下来，带回家一张奖状和一身淤青。'], [cl === 'draw', '画画班换了老师，一节课只让画鸡蛋。你画了一学期的鸡蛋。']];
};

// 住一次院自付多少：2024 年全国医院次均住院费用 9,870 元（卫健委统计公报），按医保的实际报销比例（health.ts 的 reimburse，在本地看）扣掉报销。
// 原来是当地人均可支配收入的 0.2 倍（中位约 1 万元）、不看医保，比现实高两三倍
export const HOSP_COST = 9870;
const hospOop = () => Math.round(HOSP_COST * (1 - reimburse('local').r) / 100) * 100;

// ===== 文字里的家人 =====
const PW = { mom: '妈妈', dad: '爸爸' } as const;
/** 你跟着生活的父母：父母离婚后是判给的那一位（不在世了换另一位），否则同 parentsWord；都不在了是 null */
const famWord = () => {
  const F = S.flags;
  if (!F.parDiv) return parentsWord();
  const w = F.parDivWith || 'mom', o = w === 'mom' ? 'dad' : 'mom';
  return S.fam[w].alive ? PW[w] : S.fam[o].alive ? PW[o] : null;
};
/** 每天照看你的人：父母都在外打工时是老人（carer）；父母离婚后是你跟着的那一位；其余同 carer() */
const withWho = () => S.flags.lb !== 'both' && S.flags.parDiv ? famWord() || carer() : carer();
/** 留守时在外打工的是谁：「爸妈」「爸爸」「妈妈」。父母离婚后都还在外打工的，说你判给的那一位。那一位已经不在了，或者不再留守（16 岁以后），是 null */
const lbWord = () => {
  const F = S.flags;
  if (!F.lb || !F.lbWho || S.age >= 16) return null;
  if (F.lbWho === 'both' && !F.parDiv) return parentsWord();
  const w = F.lbWho === 'both' ? F.parDivWith || 'mom' : F.lbWho;
  return S.fam[w].alive ? PW[w] : null;
};
const ta = (w: string) => w === '爸妈' ? '他们' : w === '妈妈' ? '她' : '他';
/** 住厂里的宿舍：没买房、没和配偶孩子住在一起（结了婚、两口子在一座城市的，下了班回自己家） */
const dorm = () => !S.house && !kidsAlive().some(k => withMe(k) && k.age < 18) && !(S.fam.married && S.fam.partner?.alive && S.fam.partner.city === S.loc.city);
/** 跟着你过的孩子里有没有这个年纪的（离婚后跟着对方的、送回老家的不算，content/kids.ts 的 withMe）：写「陪孩子写作业」「孩子要中考了」之前先看孩子多大 */
const kidAt = (lo: number, hi: number) => kidsAlive().some(k => withMe(k) && k.age >= lo && k.age <= hi);

// ===== 工作 =====
/** 有单位的工作（能升职、有同事随份子）：不是骑手、司机、个体户、小老板、务农、进城打零工、建筑工地 */
const UNIT = new Set(['factory', 'skilled', 'sales', 'clerk', 'tech', 'engineer', 'teacher', 'doctor', 'nurse', 'civil']);
export const unitJob = () => isWorking() && UNIT.has(S.job);
/** 这个年龄年里刚入职（换了工作、裁员后重新找到的）：不升职 */
const newJob = () => { const j = S.jobs[S.jobs.length - 1]; return !!j && j.age === S.age; };
// ===== 离婚 =====
// 你自己的婚姻：每个月按风险判定会不会出问题（marCrisis），出了问题先有苗头，三个月后问你（抉择 split）：谈开了就过去了，
// 凑合着过的风险翻倍、再出事就是 Ta 提离婚，选离婚就离。有一部分人谈开了、凑合下去了，所以 DIV_BASE 是「出问题」的基准，
// 婚后感情淡了自己也会走到「出问题」（romance.ts 的 marriedStep），DIV_BASE 只管说不清的变故：
// 0.012、婚后感情基准 WED_T0 = 45 时，活到 60 岁离过婚的约 10%（原来约 8%）。
// 年风险 = DIV_BASE × 婚龄曲线 × 婚姻质量 × 60 岁以后的折减 × 省份系数 divK × 双方性格。依据和校准见 DATA.md「离婚（2026-10）」
// · 婚龄曲线：头一年较低，婚后 2–7 年最高（CFPS 的离婚风险随婚龄呈倒 U 型），之后逐段下降，25 年以后只剩一成；
// · 婚姻质量：结婚时合不合得来（fit，均值 0.55、标准差约 0.18）、现在的感情（love，结婚时均值约 63；婚后会变，见 romance.ts 的 marriedStep）、
//   现在的幸福（已婚者均值约 80、标准差约 8）。婚后感情会变（romance.ts 的 marriedStep），感情淡了自己也会走到「出问题」。每个标准差的风险比约 1.6 / 1.2 / 1.3（估计）；
// · 怀孕期间、孩子不满一岁时不离婚（民法典第 1082 条：这段时间男方不得提出离婚。女方提出的很少，简化成都不离）。
// 性格：敏感的人风险高，随和、认真的低（每个标准差的风险比约 1.15 / 0.85 / 0.85，Roberts 2007、Lundberg 2012），夫妻双方各乘一次
const DIV_T = { n: 0.14, a: -0.16, c: -0.16 };
export const DIV_BASE = 0.012;
export const DIV_DUR = (d: number) => d < 1 ? 0.5 : d < 2 ? 0.85 : d < 8 ? 1 : d < 15 ? 0.6 : d < 25 ? 0.3 : 0.1;
const DIV_OLD = 0.3; // 60 岁以后（估计：高龄离婚很少）
/** 有不满一岁的孩子，或者正怀着孕 */
const babyGuard = () => { if (S.flags.preg) return true; const now = nowM(); return S.fam.kids.some(k => k.alive && now - k.bornM < 12); };
/** 现在能不能离婚：已婚、配偶在世、没有怀孕、没有不满一岁的孩子 */
const canDivorce = () => { const f = S.fam, p = f.partner; return f.married && !!p && p.alive && p.marriedAt != null && !babyGuard(); };
/** 离婚：存款分走四成；配偶婚前的房归对方。返回时间线上的一条（人生大事）。why：谁提的、为什么（可以为空） */
export function divorce(p, why = '') {
  S.fam.married = false; S.fam.partner = null; S.flags.divorced = S.age; p.crisis = p.stay = undefined;
  const le = loveOf(p); if (le) le.div = S.age;
  // 有没成年的孩子：接着问孩子跟谁（抉择 custody）
  if (kidsAlive().some(k => k.age < 18 && !k.ex)) { S.flags.custody = { name: p.name, sex: p.sex, net: p.jk && !p.retired ? Math.round(partnerPay(p).net / 12) : 0 }; soon('custody'); }
  divorceDoc(p, kidsAlive().filter(k => k.age < 18 && !k.ex).map(k => `${k.name}（${k.age}岁）`));
  if (S.inv) { S.inv.w *= 0.6; S.inv.f *= 0.6; } // 理财和基金也分走四成，和现金一样
  eff({ h: -8, so: -4, money: -Math.max(0, S.money) * 0.4 });
  const back = S.house?.pt ? (S.house = null, `房子是${p.name}婚前的，归了${p.sex === 'M' ? '他' : '她'}。你搬了出去。`) : '';
  return { t: `${why}你和${p.name}离婚了。${back}`, k: 'bad', x: 1, f: '2023年全国离婚360.5万对，其中民政部门登记259.3万对，其余为法院判决或调解' };
}
/** 你这一年离婚的风险（年概率）；不能离的时候是 0 */
export function divorceRisk() {
  if (!canDivorce()) return 0;
  const p = S.fam.partner;
  // 幸福：已婚的人平常在 75 上下（stats.ts 的 drift），过得不开心的更容易散
  const q = fexp(-2.6 * (p.fit - 0.55) - 0.018 * ((p.love ?? 63) - 63) - 0.03 * (S.st.h - 62));
  // 格子放在「家人」上的，婚姻更稳：一格风险降三成，两格都放降近一半
  // 日子过得紧的更容易为钱吵架，过得宽裕的少一些（budget.ts 的 liveFx）
  return DIV_BASE * DIV_DUR(S.age - p.marriedAt) * q * liveFx(S.liveX ?? LIVE_MID).div * (1 - 0.3 * Math.min(1.6, slotW('family'))) * (S.age >= 60 ? DIV_OLD : 1) * (PBY[S.loc.p].divK || 1) * tiltW(DIV_T) * tiltW(DIV_T, p.pz || null);
}
// 父母离婚：同一条婚龄曲线（婚龄按你的年龄 + 2 估计，上面有哥哥姐姐的按最大的那个算），不看婚姻质量（没有记），按老家的省份系数。
// 只在你 1–17 岁时判定（之后的不影响「跟着谁生活」）。家里有不满一岁的弟弟妹妹时不离（民法典第 1082 条）
const PAR_DIV_K = 0.8; // 父母离婚按原来的 0.0095 算（DIV_BASE 0.012 × 0.8）
function parDivRisk() {
  const f = S.fam;
  if (!bothParents() || S.flags.parDiv) return 0;
  if (f.sibs.some(s => s.alive && s.age < 1)) return 0;
  const older = f.sibs.reduce((m, s) => Math.max(m, s.age - S.age), 0);
  return DIV_BASE * PAR_DIV_K * DIV_DUR(S.age + 2 + older) * (PBY[S.home.p].divK || 1);
}
/** 父母离婚：记下你跟着谁生活（S.flags.parDivWith，两人这时都在世）。
 *  一方在外打工（留守）的，跟着一直在家带你的那一方，不再算留守（和 family.ts 的 parentGone 里「外出的那一方走了」一样；16 岁以后 lb 只是小时候的记录，不动）；
 *  父母都在外打工的，判给一方，照样由老人带；其余跟着妈妈的多（估计 65%） */
function parentsDivorce() {
  const F = S.flags;
  F.parDiv = 1; F.parDivM = nowM(); eff({ h: -10 });
  const lbOne = F.lb === 'one' && (F.lbWho === 'dad' || F.lbWho === 'mom'), out = lbOne ? F.lbWho as 'dad' | 'mom' : null;
  // 你小时候说过跟谁的（content/kid.ts 的 kidFight），八岁以后判给那一位
  const w = out ? (out === 'dad' ? 'mom' : 'dad') : kidSays() || (chance(0.65) ? 'mom' : 'dad'), o = w === 'mom' ? 'dad' : 'mom';
  F.parDivWith = w;
  if (out && S.age < 16) { F.lb = undefined; F.lbWho = undefined; }
  // 分家以后的日子（parents.ts 的 divorceSplit、childSupport）：家里只剩跟着的那一位，另一位按月给抚养费
  const went = divorceSplit(), sup = childSupport(), p = went && S.fam[went];
  const after = (p ? `${PW[went]}不再在家带孩子，${p.jk === 'migrant' ? '出去打工了' : p.jk === 'farmer' ? '下地干活了' : '出去做了' + p.job}。` : '')
    + (sup > 0 ? `${PW[o]}每个月给${wan(sup / 12)}抚养费。` : '');
  const t = out ? `爸妈离婚了。在外打工的${PW[out]}很少再回来，你跟着${PW[w]}生活。`
    : F.lb === 'both' ? `爸妈离婚了。你判给了${PW[w]}，还是跟着${F.carer}在老家生活。`
    : `爸妈离婚了。${PW[o]}搬了出去，你跟着${PW[w]}生活。`;
  return { t: t + after, k: 'bad' };
}

export const EVENTS = [
  // ---------- 0–5 岁 ----------
  { id: 'vax', a: [0, 0], once: 1, w: 5, run: () => { eff({ hl: 2 }); return { t: seedSay('vax', ['在社区医院打了乙肝疫苗和卡介苗。之后几年，那本小小的接种本上会盖满章。', `第一次打疫苗。${rural() ? '乡卫生院' : '社区医院'}的护士手很快，你还没来得及哭，针就拔出来了。`, '打完疫苗，你哭了一路。那本黄色的接种本，后来跟着你搬了好几回家。']), f: '国家免疫规划疫苗对适龄儿童免费接种' }; } },
  { id: 'steps', a: [1, 1], once: 1, w: 4, run: () => { eff({ h: 2 }); const w = withWho(); return seedSay('steps', [`你迈出了第一步，${w}赶紧掏出手机录了下来。`, `你扶着沙发站起来，松开手，摇摇晃晃走了三步，一头扑进了${w}怀里。`, `你在${rural() ? '院子里' : '客厅里'}迈出了第一步，摔了个屁股墩，自己爬起来又走。`]); } },
  // 第一个词：叫的是每天带你的人；爸妈都在身边时也常常先叫「爸爸」
  { id: 'word', a: [1, 2], once: 1, w: 3, run: () => { const c = withWho(); return `你说出了第一个词：“${c === '妈妈' && bothParents() && !S.flags.parDiv && chance(0.4) ? '爸爸' : c}”。`; } },
  { id: 'oldDrift', a: [0, 2], once: 1, w: () => !rural() && !S.flags.lb ? 3 : 0, c: anyParent, run: () => { eff({ so: 2 }); return { t: `奶奶从老家坐了一夜火车赶来，帮${famWord()}带你。她在城里谁也不认识，每天推着你在小区里一圈圈地转。`, f: '随子女进城照顾孙辈的老人，常被称为“老漂族”' }; } },
  { id: 'fever', a: [0, 5], gap: 2, max: 3, w: 2, run: () => { eff({ hl: -2 }); const w = withWho(), again = evTimes('fever') > 1;
    return rural() ? vary('feverR', ['半夜发高烧，家里人抱着你骑电动车去镇卫生院。', again ? '又发烧了，烧到三十九度多。镇卫生院的医生给你打了一针，你哭得半条街都听得见。' : '烧到三十九度多，镇卫生院的医生给你打了一针，你哭得半条街都听得见。', '换季的时候咳了半个月，家里人天天给你熬梨水。'])
      : vary('feverC', [`半夜发高烧，${w}抱着你去儿童医院，急诊排了三个小时队。`, again ? `又发烧了。这回${w}有了经验，退烧药、体温计都备在床头，一夜量了七八次。` : `发烧烧了三天，${w}一夜量了七八次体温。`, '得了一场肺炎，在儿童医院输了一个星期的液，手背上全是针眼。']); } },
  { id: 'tablet', a: [2, 8], once: 1, w: 3, run: () => { eff({ kn: -1, h: 2 }); return seedSay('tablet', ['大人忙的时候，就把手机递给你。短视频一刷就是一下午。', '你学会了自己解锁手机，比大人还快。动画片一集接一集，一喊吃饭就哭。', `${withWho()}做饭的时候，就把平板支在桌上给你放儿歌。你跟着唱，一个字也唱不对。`]); } },
  // 留守：在外打工的是谁按 lbWho（父母去世、离婚时跟着更新），那一位不在了就没有这两件事。
  // 过年的事（lbSpring、urge、springHome）是状态事件：只剩 1–2 月可选以后，放在每年 2–3 个位置里抽，一年的发生率掉了三到六成（位置落在 1–2 月的机会不到一半），
  // 所以改成春节前后每个月按概率判定（概率按改前的年发生率校准，见 DATA.md「随机事件的排法」）
  // 打电话、过年回来：留守的那几年一年一两回，每回写的不一样（第一回是「每周打来一次电话」这种常态，后面是具体的某一回）
  { id: 'lbCall', a: [1, 15], gap: 3, max: 4, w: 4, c: () => !!lbWord(), run: () => {
    const w = lbWord(), t = ta(w), small = S.age < 6; eff({ h: -2, so: -1 });
    const first = S.flags.lb === 'both' ? `每个星期天晚上，和在外打工的${w}视频。信号不好，画面总是卡住。${S.age < 5 ? '你不太认得屏幕里的人。' : '说着说着就不知道该说什么了。'}` : `在外打工的${w}每周打来一次电话，问的总是“听不听话”${S.school ? '“考了多少分”' : '“饭吃得多不多”'}。`;
    return { t: evTimes('lbCall') === 1 ? first : vary('lbCall', [
      small ? `${w}在视频里叫你的名字，你躲到${carer()}身后，偷偷从胳膊底下往外看。` : `${w}视频的时候，你把奖状举到镜头前面。${t}在那头一直笑，说了好几遍“真棒”。`,
      `${w}寄回来一个包裹：两件新衣服，一盒巧克力。衣服大了一号，${carer()}说明年正好穿。`,
      small ? `${w}在电话里让你叫人，你叫了一声就跑开了。` : `${w}在电话里问你想要什么。你想了很久，说想要${t}回来。电话那头好一会儿没说话。`,
      `${w}换了一个城市打工，电话号码也换了。你把新号码抄在了作业本的最后一页。`,
    ]), f: '2024年义务教育阶段有农村留守儿童858万、进城务工人员随迁子女1309万（中国统计年鉴2025）' };
  } },
  { id: 'lbSpring', a: [2, 15], gap: 2, max: 4, mo: [1, 2], pm: () => LB_SPRING_PM, c: () => !!lbWord(), run: () => { const w = lbWord(), t = ta(w); eff({ h: 3 }); return S.flags.lb === 'both'
    ? vary('lbSpring2', [`过年了，${w}从外地回来，给你带了新衣服。正月初八${t}又走了，你追着车跑了很远。`, `${w}腊月底才到家，带回来一大包零食。正月十五还没过，${t}又走了，零食你藏在床底下吃了半个月。`, `${w}回来过年，你又长高了一截，${t}拉着你在门框上比了又比。走的那天，你躲在屋里没出来送。`, `过年那几天，${w}带你去镇上买了新鞋。回来的路上，你一直问${t}什么时候走，${t}没回答。`])
    : vary('lbSpring1', [`过年时一家人终于聚齐了。初六那天，${w}又背上行李去了车站。`, `${w}回来过年，给你带了一个新书包。初六一早${t}又走了，你背着书包在门口站了很久。`, `${w}回来过年那几天，你寸步不离地跟着。走的那天早上你装睡，等${t}出了门才哭。`, `年夜饭桌上，${w}给你夹了一筷子又一筷子菜，问你在学校的事。你答得很小声，像在跟客人说话。`]); } },

  // 童年（2026-10 补充）：让 0–5 岁每年也有几件事。效果都很小，多数只动幸福、人际
  { id: 'zhuazhou', a: [1, 1], once: 1, w: () => rural() ? 3 : 2, run: () => { const g = pick([['一支笔', '以后是读书的料'], ['一把算盘', '以后会算账'], ['一个手机', '以后离不开手机'], ['一张钞票', '以后能挣钱'], ['一把勺子', '以后是个吃货']]); eff({ h: 1, so: 1 }); return `周岁抓周，你一把抓住了${g[0]}。大人们笑着说：「${g[1]}。」`; } },
  { id: 'bump', a: [1, 5], once: 1, w: 1.5, run: () => { eff({ hl: -1, h: -1 }); return pick(['从床上滚下来，额头磕在床头柜上，缝了两针。', '在楼梯上摔了一跤，膝盖上留了个疤。', '学走路的时候撞到桌角，额头肿了一个大包。']); } },
  { id: 'picky', a: [2, 5], once: 1, w: 1, run: () => { eff({ hl: -1 }); const w = withWho(); return seedSay('picky', [`开始挑食，青菜一口不吃。${w}追着你喂饭，一顿饭要喂一个小时。`, `开始挑食，只肯吃白米饭拌汤。${w}把青菜剁碎了藏进鸡蛋羹里，被你一口吐了出来。`, `吃饭的时候非要看着动画片，电视一关，你的嘴就闭上了。${w}拿你没办法。`]); } },
  { id: 'lostToy', a: [2, 5], once: 1, w: 1, run: () => { eff({ h: -1 }); return pick(['心爱的小熊玩偶弄丢了，你哭了一下午。', '最喜欢的小汽车被别的小朋友拿走了，你哭着回了家。']); } },
  // 幼儿园：上了幼儿园、还没上小学（inKg）。入园在满 3 岁那年的 9 月，所以年龄放宽到 2–6 岁
  { id: 'redFlower', a: [2, 6], once: 1, w: () => rural() ? 1.4 : 2, c: inKg, run: () => { eff({ h: 1, so: 1 }); return seedSay('redFlower', ['在幼儿园得了一朵小红花。回家的路上，你一直举着给每个人看。', '在幼儿园得了一朵小红花，贴在额头上，洗脸的时候都不肯撕。', '午睡睡得最好，老师奖了你一朵小红花。晚上你闭着眼不说话，说明天还要。']); } },
  { id: 'kgSick', a: [2, 6], gap: 2, max: 2, w: 1.5, c: inKg, run: () => { eff({ hl: -1, h: -1 }); return vary('kgSick', ['幼儿园里流行手足口病，班上停课了一个星期，你也被传上了。', '上了幼儿园以后，三天两头感冒，药就没断过。']); } },
  { id: 'kgCry', a: [2, 5], once: 1, w: 1.5, c: () => !rural() && inKg(), run: () => { eff({ so: 1 }); return seedSay('kgCry', ['在幼儿园和小朋友抢玩具，被老师罚坐了五分钟。', '在幼儿园和小朋友抢一辆小汽车，两个人都哭了。老师一人发了一块饼干，你们又一起玩了。',
    '午睡的时候不肯睡，在小床上翻来覆去，被老师抱到了走廊的小椅子上。', '在幼儿园学会了一首儿歌，回家唱了一晚上，调跑得厉害。', '在幼儿园交了第一个好朋友。第二天闹掰了，第三天又好了。',
    `在幼儿园把同桌的积木推倒了，老师让你去道歉。你憋了半天，憋出一句「对不起」，回家跟${withWho()}说是同桌先推的。`]); } },
  { id: 'zoo', a: [3, 7], once: 1, w: () => rural() ? 0.3 : 1.5, run: () => { eff({ h: 1 }); return pick(['第一次去动物园，看见了大熊猫，它一直在睡觉。', '去海洋馆看了海豚表演，被溅了一身水。']); } },
  { id: 'chicks', a: [2, 7], once: 1, w: () => rural() ? 2 : 0, run: () => { eff({ h: 1 }); return seedSay('chicks', ['家里孵了一窝小鸡，你每天蹲在旁边看，给每一只都起了名字。', '老母鸡孵出了一窝小鸡，黄澄澄的一团。你趴在鸡窝前一只一只地数，总是数不清。',
      `跟着${carer()}去喂鸡，你抓了一把米，一下子全撒在了自己脚上，鸡围着你啄了一圈。`, '屋檐下来了一窝燕子。你每天仰着头看，看小燕子张着黄嘴等喂。', '家里的鸭子下了一个蛋，你捧着它跑了半个村子给人看。']); } },
  { id: 'grandStory', a: [2, 7], once: 1, w:() => S.flags.lb || rural() ? 1.5 : 0.8, run: () => { eff({ so: 1, h: 1 }); return `每天晚上，${S.flags.lb === 'both' ? S.flags.carer : chance(0.5) ? '奶奶' : '外婆'}给你讲以前的事。很多年以后，你还记得其中几个。`; } },
  { id: 'cartoon', a: [3, 7], once: 1, w: 1.5, run: () => { eff({ h: 1 }); return `迷上了一部动画片《${pick(['熊出没', '小猪佩奇', '汪汪队立大功', '喜羊羊与灰太狼'])}》，天天要看，看完一集又一集。`; } },
  // 吵架的对象：在世、年纪也还小（3–20 岁）的兄弟姐妹
  { id: 'sibSquabble', a: [3, 12], gap: 2, max: 4, w: () => sibPals().length ? 1.5 : 0, run: () => { const s = pick(sibPals()); eff({ h: -1, so: 1 }); return vary('sibSquabble', [`和${s.rel}为了一块蛋糕吵起来，最后两个人都挨了骂。`, `和${s.rel}抢遥控器，抢着抢着打了起来。大人把电视一关，谁也别看了。`, `和${s.rel}为了谁坐窗边吵了一路，到了地方又和好了。`, `${s.rel}把你的玩具弄坏了。你哭着去告状，结果两个人一起罚站。`]); } },
  // ---------- 6–14 岁 ----------
  { id: 'redscarf', a: [7, 8], once: 1, w: 2, c: () => !!S.school, run: () => { eff({ h: 1, so: 1 }); const w = lbWord(), ww = withWho();
    return seedSay('redscarf', ['戴上了红领巾，入了少先队。', '入队仪式上，高年级的哥哥姐姐给你系上了红领巾。你低头看了一整天，生怕它歪了。',
      [S.st.kn > 55, '第一批入了少先队。红领巾是新的，角上还有折痕，你晚上睡觉都没舍得摘。'], [S.st.kn <= 52, '第二批才入的队。第一批的同学戴着红领巾在走廊里走来走去，你装作没看见。'],
      [!rural() && !S.flags.lb, `入队那天，${ww}请了假来看仪式，站在操场边的家长堆里朝你挥手。`], [rural(), '入队那天发的红领巾，洗了几回就褪成了粉色。你还是天天戴着。'],
      [!!w, `戴上了红领巾。晚上打电话，你跟${w}说了，${ta(w || '')}在电话那头说了好几遍「好，好」。`], `戴上了红领巾，可总系不好。每天早上出门前，都是${ww}给你系。`]); } },
  { id: 'homework', a: [6, 14], gap: 2, max: 4, w:() => rural() ? 1 : 3, c: () => !!S.school, run: () => { eff({ kn: 2, h: -2 }); const w = withWho(); return vary('homework', [`家长群里，老师又@了你${w}。那天的作业写到晚上十点。`, `数学卷子要家长签字。${w}看了一眼分数，没说话，签了。`, '一张手抄报画到半夜，第二天交上去，发现别人的都是打印的。', `${w}在旁边盯着你写作业，橡皮擦破了两块。`]); } },
  // 近视：现实里一半左右的孩子近视（原来 w 2，十年里局局都配了眼镜）。城里的、书读得多的多一些
  { id: 'myopia', a: [7, 16], once: 1, w: () => (rural() ? 0.15 : 0.3) * (S.st.kn > 60 ? 1.5 : 1), run: () => { eff({ hl: -1 }); return { t: pick(['看黑板越来越模糊，配了人生第一副眼镜。', '体检查出近视两百度。家里说是玩手机玩的，你说是写作业写的。', '坐在后排看不清黑板，被调到了第二排。配上眼镜那天，你才发现对面楼上的每一扇窗户都看得清。']), f: '2025年全国儿童青少年总体近视率为49.9%（国家疾控局）' }; } },
  // 周末的班：城里家里过得去的孩子；跟着爸妈打工的随迁孩子没有（content/kid.ts 抽题时也一样）。
  // 小时候「兴趣班」说了什么都不学的不再有（回响里说「一个班都没上过」）；没学钢琴的不写练琴，说过不去奥数班的不写奥数
  // 说得通的几句用完了就不再有（varyLeft），不重复
  { id: 'classes', a: [7, 15], gap: 2, max: 4, w: () => !rural() && !S.flags.mig && S.q >= 3 && kp('kidClass') !== 'none' && varyLeft('classes', classLines()) ? 2.5 : 0, run: () => {
    eff({ kn: 3, h: -3, money: 0 }); return varyOk('classes', classLines());
  } },
  { id: 'olympiad', a: [9, 14], once: 1, w: () => S.st.kn > 62 ? 2 : 0, run: () => { eff({ kn: 2, h: 4 }); const w = lbWord(), ww = withWho();
    return { t: seedSay('olympiad', ['数学竞赛拿了奖。奖状被贴在家里最显眼的那面墙上。', '数学竞赛拿了个二等奖。颁奖那天在大礼堂，你上台的时候差点被台阶绊倒。', [rural(), '镇上的数学竞赛拿了第一。校长在升旗仪式上念了你的名字，下面的同学都扭头看你。'],
      '数学竞赛拿了奖，奖品是一本厚厚的习题集。你翻了两页，又放回去了。', [!!w, `数学竞赛拿了奖。你把奖状拍了照发给${w}，${ta(w || '')}隔了一天才回：「真棒，过年给你买新衣服。」`], [!w && !!ww, `数学竞赛拿了奖。${ww}逢人就提，提得你都不好意思出门了。`]]), k: 'good' }; } },
  { id: 'bestie', a: [6, 14], once: 1, w: 2, run: () => { eff({ so: 6, h: 3 }); return palMeetText(meetPal()); } },
  // 被欺负：活到 16 岁的人里约三成遇到过（原来约 85%）。人际差的、留守的风险高一些。依据见 DATA.md「校园欺凌」
  { id: 'bully', big: 1, a: [7, 15], once: 1, w: () => (S.st.so < 45 ? 0.1 : 0.03) * (S.flags.lb ? 1.5 : 1), c: () => !!S.school, run: () => {
    eff({ h: -6, so: -3 }); shape({ n: 0.1, e: -0.05 });
    // 人生大事，写清楚是怎么回事：住校的在宿舍里，留守的没人可说
    const w = lbWord(), board = S.school === '初中' && !!S.flags.board;
    const how = board ? '宿舍里几个人抢你的饭票，把你的被子扔到水房里' : S.age < 11 ? '几个高年级的堵在厕所门口，抢你的零花钱' : '几个同学给你起外号，往你书包里倒水，把你的作业本撕了';
    return { t: `在学校被欺负了。${how}。你没敢告诉家里，${w ? `${w}打电话来问，你只说「挺好的」` : seedSay('bullyHide', ['每天早上都说肚子疼，不想去上学', '放学了就在外面绕一大圈才回家，等身上的脏印子干了再进门', '晚上躲在被子里哭，第二天照样背着书包出门'])}。`, k: 'bad' };
  } },
  { id: 'cadre', a: [7, 14], once: 1, w: () => S.st.kn > 55 ? 2 : 0.8, run: () => { eff({ so: 2, h: 2 }); return `当上了${pick(['班长', '学习委员', '数学课代表', '体育委员', '语文课代表', '劳动委员', '小组长'])}。`; } },
  { id: 'phone', a: [10, 14], once: 1, w: 2, run: () => { eff({ h: 2, kn: -1 }); const w = lbWord() || famWord() || '家里人'; return seedSay('phone', [`有了自己的第一部手机，是${w}换下来的旧手机。`, `有了自己的第一部手机，${w}换下来的，屏幕角上裂了一道缝。你贴了一张膜，当宝贝一样揣着。`, `考试考好了，${w}兑现承诺，给你买了一部新手机。你把手机壳换了三回。`]); } },
  { id: 'game', a: [10, 17], once: 1, w: 2, run: () => { eff({ h: 3, kn: -2 }); return { t: seedSay('game', ['迷上了一款手游。可是防沉迷规定，你只能在周五到周日晚上八点到九点玩。', '迷上了一款手游，周五晚上八点一到就上线。九点一到被踢下来，你盯着屏幕发了半天呆。', '和同学组队玩一款手游。每个周末的那一个钟头，比上什么课都准时。']), f: '2021年起，网络游戏企业只能在周五、周六、周日和法定节假日20时至21时向未成年人提供1小时服务' }; } },
  { id: 'migSchool', a: [6, 7], once: 1, w: () => S.flags.mig ? 10 : 0, c: anyParent, run: () => { eff({ h: -2 }); return { t: `因为没有${S.loc.city}户口，${famWord()}准备了居住证、社保记录、租房合同一大摞材料，才让你在这里上了小学。`, f: '随迁子女在流入地入学，通常需要提供居住证、社保缴纳等证明材料' }; } },
  { id: 'river', a: [6, 13], once: 1, mo: [6, 7, 8], w: () => rural() ? 2 : 0.4, run: () => { eff({ h: 2 }); return { t: seedSay('river', ['夏天和伙伴偷偷去河里游泳，被大人揪回来狠狠骂了一顿。', `夏天和伙伴偷偷去${rural() ? '水库' : '河边'}游泳。回来头发还湿着，${withWho()}一摸就知道了，罚你在门口站了一个钟头。`, '夏天跟着大孩子去河里摸鱼，一脚踩空呛了好几口水。回家以后你一个字都没敢说。']), f: '溺水是中国中小学生意外死亡的主要原因之一' }; } },
  // 农忙：按老家在哪、几月份（FARM_WORK）：北方收麦子、掰玉米，南方插秧、收稻子，产茶的省份春天摘茶叶，青藏高原收青稞、挖土豆
  { id: 'farmHelp', a: [8, 15], gap: 2, max: 3, mo: [3, 4, 5, 6, 8, 9, 10], w: () => rural() ? 2.5 : 0, c: () => !!farmWork().length, run: () => { eff({ hl: 1, so: 1 }); const w = pick(farmWork());
    return vary('farmHelp', [`农忙时请假回家帮忙${w}，晒得黢黑。`, `${evTimes('farmHelp') > 1 ? '又' : ''}到了${w}的时候，天不亮就被叫起来下地，中午在田埂上吃饭。`, `跟着大人${w}，干了一整天，腰都直不起来，晚上躺下就睡着了。`]); } },
  { id: 'snack', a: [6, 11], once: 1, w: 1, run: () => { eff({ h: 2 }); return seedSay('snack', ['放学路过小卖部，用攒下的零花钱买了辣条，和同学分着吃。', '放学路过校门口的小摊，用攒了一个星期的零花钱买了一根烤肠，一路吃到家。', '偷偷用零花钱买了一包辣条，吃完把袋子塞进了垃圾桶最底下，还是被闻出来了。']); } },
  // 父母吵架：两人都在世、没有离婚，也不是都在外打工（一方在外的少一些，过年回来时吵）。离婚另有状态事件 parentsDiv
  { id: 'parentFight', a: [4, 16], gap: 3, max: 4, w:() => S.flags.lb === 'both' ? 0 : S.flags.lb ? 0.5 : 1, c: () => bothParents() && !S.flags.parDiv, run: () => { eff({ h: -4 }); return vary('parentFight', ['爸妈又吵架了，你躲在房间里假装写作业。', '吃饭的时候爸妈谁也不理谁，你扒完饭就回了房间。', '半夜听到客厅里摔东西的声音。第二天早上，桌上照样摆着早饭。', '爸妈吵完架，妈妈拉着你说了很久的话，你一句也没听进去。']); } },
  { id: 'parentsDiv', big: 1, a: [1, 17], pm: () => parDivRisk() / 12, c: () => parDivRisk() > 0, run: parentsDivorce },
  // 住校：小学毕业升初中时一起定（schedule.ts 的 schoolMonth，S.flags.board），不再另写一条
  // 体育中考在初三下学期：从初三开学（9 月）到 5 月
  { id: 'peTest', a: [13, 15], once: 1, w: 2.5, c: () => S.school === '初中' && (calYear() === S.schoolEnd ? calMonth() <= 5 : calYear() === S.schoolEnd - 1 && calMonth() >= 9), run: () => { eff({ hl: 2 }); return seedSay('peTest', ['为了体育中考，每天放学练跳绳和立定跳远。', '为了体育中考，每天早上六点去操场跑圈。考完那天，你把跑鞋扔在了阳台上，一个月没碰。', '体育中考前一个月，每天练实心球，胳膊酸得抬不起来，写作业的时候手都在抖。']); } },

  // 童年（2026-10 补充）：小学、初中
  { id: 'sportsDay', a: [7, 13], gap: 3, max: 3, w: 1.2, c: () => !!S.school, run: () => { eff({ h: 1, hl: 1 }); return vary('sportsDay', ['运动会上跑了第三名，领到一个印着「奖」字的笔记本。', '运动会接力赛，你跑最后一棒，被人追上了。全班都没怪你，你还是哭了。', '拔河比赛你们班赢了，手心磨出了水泡。']); } },
  { id: 'chickenpox', a: [5, 10], once: 1, w: 1, run: () => { eff({ hl: -1, h: -1 }); return seedSay('chickenpox', ['出了水痘，脸上身上都是，痒得睡不着，在家休息了两个星期。', `出了水痘，在家休息了两个星期。${withWho()}把你的指甲剪得秃秃的，怕你挠破了留疤。`, '班上好几个同学出了水痘，你也没躲过。在家待了两个星期，回学校的时候，作业堆了一桌子。']); } },
  { id: 'essay', a: [7, 13], once: 1, w: () => S.st.kn > 60 ? 0.6 : S.st.kn > 50 ? 0.2 : 0.05, c: () => !!S.school, run: () => { eff({ h: 1, kn: 1 }); return pick(['作文被老师当成范文在班上念了。你低着头，耳朵都红了。', '作文被贴在了学校的宣传栏上。每次路过你都假装没看见，其实每次都看了一眼。', rural() ? `一篇写${carer()}的作文，被老师送去镇上比赛，得了个三等奖。奖状贴在了堂屋的墙上。` : `一篇写${carer()}的作文，被老师送去区里比赛，得了个三等奖。奖状一直贴在你床头。`]); } },
  { id: 'pet', a: [6, 13], once: 1, w: 1, run: () => { eff({ h: 1 }); return rural() ? '家里的狗生了一窝小狗，你挑了最小的一只，天天带着它满村跑。' : pick([`软磨硬泡了半年，${withWho()}终于同意养一只小猫。`, '从学校门口买了两只小乌龟，养在脸盆里。', '在校门口买了一盒蚕，每天放学去楼下找桑叶。结茧那天，你守在盒子边上看了一晚上。', `楼下捡回来一只流浪狗，${withWho()}说只能养在阳台上。没过一个月，它就睡到了你床边。`]); } },
  // 留守的孩子放假去爸妈打工的城市：暑假、寒假（其余月份写「第一次坐高铁」）
  { id: 'firstTrain', a: [6, 14], once: 1, w: () => S.flags.lb || S.flags.mig ? 2 : 1, run: () => { eff({ h: 1 }); const w = lbWord(), cm = calMonth(); return w && [1, 2, 7, 8].includes(cm) ? `${cm >= 7 ? '暑假' : '寒假'}第一次坐火车，去${w}打工的城市。你趴在窗边看了一路。` : '第一次坐高铁，窗外的房子一闪就过去了。'; } },
  { id: 'fightKid', a: [8, 14], once: 1, w: () => S.sex === 'M' ? 1.2 : 0.4, c: () => !!S.school, run: () => { eff({ h: -2, so: -1 }); const w = withWho(); return seedSay('fightKid', [`在学校和同学打了一架，被叫了家长。回家的路上，${w}一句话都没说。`, `在学校和同学打了一架，起因是他说你的名字难听。${w}被叫到学校，回来的路上问你疼不疼。`, '在学校和同学打了一架，两个人都挂了彩。第二天放学，你们一起被罚扫操场，扫着扫着又说上话了。']); } },
  { id: 'campSummer', a: [9, 14], once: 1, mo: [7, 8], w: () => !rural() && !S.flags.mig && S.q >= 4 ? 1.5 : 0, run: () => { eff({ so: 1, h: 1 }); return seedSay('campSummer', ['暑假去了一个星期的夏令营，认识了几个外地的朋友，回来以后还通了一阵子信。', '暑假去了一个科技夏令营，在营地里拼了一台机器人。最后一天展示，它走了三步就倒了。',
      '暑假去了外地的夏令营，第一次离家一个星期。头两天天天给家里打电话，后来就忘了。', '暑假报了一个游学营，去了好几所大学参观。你在一所大学的门口拍了张照片，说以后要考这里。',
      `夏令营里学会了游泳，晒成了黑炭。回家的时候，${withWho()}差点没认出你。`]); } },
  { id: 'keyKid', a: [7, 12], once: 1, w: () => !rural() && !S.flags.lb ? 1.2 : 0, c: () => !!S.school && anyParent(), run: () => { eff({ so: 1 }); const w = famWord(); return seedSay('keyKid', [`脖子上挂着家里的钥匙，放学自己回家，写完作业等${w}下班。`, `放学自己回家，钥匙用一根红绳拴在书包上。写完作业就趴在窗台上，看楼下有没有${w}的身影。`, `开始自己放学回家。${w}在冰箱上贴了张纸条：饭在锅里，热一下再吃。`]); } },
  { id: 'newYearShow', a: [6, 12], once: 1, mo: [12, 1], w: 1, c: () => !!S.school, run: () => { eff({ so: 1, h: 1 }); return seedSay('newYearShow', ['元旦晚会上和同学一起表演了节目，脸上被老师涂了两团红胭脂。', '元旦晚会上，你们班演了一个小品。你演一棵树，一句台词也没有，在台上站得笔直。', '元旦晚会上合唱，你站在第二排，嘴张得很大，声音很小。']); } },
  // ---------- 15–18 岁 ----------
  // 军训：上高中、职高那年的 8 月底或 9 月（按学校日历，状态事件；中考在 6 月，录取以后 S.school 就是高中了）
  { id: 'jxun', a: [13, 18], once: 1, mo: [8, 9], pm: () => 0.42, c: () => (S.school === '高中' || S.school === '职高') && calYear() === S.schoolEnd - 3, run: () => { eff({ hl: 1, so: 2 }); return seedSay('jxun', ['开学先是一周军训，晒脱了一层皮。', '开学先是一周军训。站军姿站到第三天，旁边的同学晕倒了，你心里居然有点羡慕。',
      '军训最后一天会操，你们班拿了第二。教官走的时候，班上好几个人哭了。', '军训的时候，你因为同手同脚被教官叫出了列，全连都笑了。后来正步你踢得最好。',
      [S.school === '职高', '职高的军训练了十天，教官是退伍回来的，比你们大不了几岁。'], '军训那几天一直下雨，在走廊里叠被子、拉歌。被子叠成了豆腐块，晚上睡觉都舍不得拆。']); } },
  { id: 'crush', a: [13, 17], once: 1, w: 2, c: () => !!S.school && !S.flags.kid?.kidCrush /* 抉择「喜欢的人」（content/kid.ts）写过了 */, run: () => { eff({ h: 3 }); const c = meetCrush(), t = c.sex === 'M' ? '他' : '她', board = !!S.flags.board || countyMid();
    return `喜欢上了班里的${c.name}。` + seedSay('crush', ['传的小纸条被班主任没收了。', `你们隔着两排座位，你一节课回头看了好几次，${t}一次也没发现。`, `${t}借过你一块橡皮，你一直没还，夹在了文具盒最底下。`,
      `每天放学故意绕远路，就为了跟${t}走同一段。`, `你在日记本上写满了${t}的名字，又一页一页撕掉了。`, `运动会上${t}跑八百米，你在终点喊得比谁都大声。`,
      [board, `晚自习下课，你们在宿舍楼下说了几句话。那几句话，你记了一个星期。`], [!board, `你把和${t}的聊天框置顶了，一句话也不敢发。`]]); } },
  // 高考百日誓师：高考那一年的 2 月底、3 月初（按学校日历，状态事件）。复读的也算
  { id: 'gk100', a: [16, 20], once: 1, mo: [2, 3], pm: () => 0.65, c: () => (S.school === '高中' || S.school === '复读') && calYear() === S.schoolEnd, run: () => { eff({ kn: 2, h: -2 }); const fw = famWord();
    return seedSay('gk100', S.school === '复读' ? ['复读的这一年，百日誓师又开了一回。去年喊过的口号，这回你喊得很小声。', '复读班也开百日誓师。你在横幅上签名的时候，看见了去年自己的名字还在角上。'] : ['高考百日誓师大会上，全年级一起喊口号，喊得嗓子都哑了。',
      '百日誓师，班主任让每个人在横幅上签名。你写下了想去的学校，写完又用手挡住了。', [!!fw && !S.flags.lb, `百日誓师那天，家长也来了。${fw}站在操场边，跟着一起举拳头。`],
      '高考倒计时牌翻到了一百。教室后面的黑板上，每个人贴了一张便利贴，写着想考的学校。', '百日誓师大会，校长讲了四十分钟。散了会回到教室，谁也没说话，埋头做卷子。',
      [S.home.kind === 'rural' || S.loc.kind === 'city', '百日誓师在县中的操场上开，几千人一起举拳头。那天风很大，你的卷子被吹跑了一张。']]); } },
  { id: 'nosleep', a: [16, 17], once: 1, w: 3, c: () => S.school === '高中', run: () => { eff({ hl: -3, kn: 3 }); return seedSay('nosleep', ['每天早上六点起床，晚自习上到十点半，一天只睡六个小时。', '高三的教室后面挂着倒计时牌。你每天五点五十起床，晚自习下了课，回宿舍还要打着手电再做一套卷子。', '每天的作息排得满满当当，课间十分钟趴在桌上就能睡着。你说这辈子都没这么困过。']); } },
  // 职高的实习按专业：学护理的在医院、学前教育的在幼儿园、学烹饪的在后厨……（原来人人都是「去工厂实习，在流水线上站十个小时」）
  { id: 'vocIntern', a: [16, 17], once: 1, w: 4, c: () => S.school === '职高', run: () => { eff({ hl: -2, money: 3000 }); const v = S.flags.vocMj || '';
    return seedSay('vocIntern', [[['数控技术', '计算机应用', '电子商务', ''].includes(v), '学校安排去工厂“实习”，在流水线上一站就是十个小时。'],
      [['数控技术', '计算机应用', ''].includes(v), '学校安排去一家电子厂顶岗实习，一个月三千块，宿舍八个人一间。说是对口，其实是在流水线上插零件。'],
      [v === '护理', '去县医院实习，跟着带教老师三班倒。头一个夜班，你在护士站的椅子上坐着都能睡着。'], [v === '护理', '去医院实习，第一次给病人扎针，病人看你手抖，自己把胳膊伸直了：「没事，你扎。」'],
      [v === '学前教育', '去幼儿园顶岗实习，一个人看二十几个孩子午睡。有一个怎么也不肯睡，你给他讲了一中午的故事。'],
      [v === '烹饪', '去饭店后厨实习，从洗菜、杀鱼干起，一天站十几个小时，手被水泡得发白。'], [v === '电子商务', '双十一前被学校派去电商仓库「实习」，打包、贴单，一晚上封了几百个箱子。'],
      [v === '会计', '去一家公司的财务室实习，帮着整理了一个月的发票，学会了怎么看一张发票是不是真的。'],
      [v === '汽车维修', '去4S店实习，从洗车、换机油干起。师傅说，先把螺丝拧对了再说别的。'], [v === '美容美发', '去理发店实习，洗了三个月的头，手被洗发水泡得脱了皮。']]); } },

  // ---------- 大学 ----------
  { id: 'dorm', a: [17, 22], once: 1, w: 6, c: () => ['本科', '大专'].includes(S.school) && S.schoolEnd - calYear() >= (S.school === '本科' ? 3 : 2), run: () => { eff({ so: 5, h: 3 }); return seedSay('dorm', ['大学宿舍住了六个人，来自五个省。熄灯后的卧谈会能聊到凌晨。', '大学宿舍四个人，南方的嫌北方的说话冲，北方的嫌南方的菜太甜。一个学期下来，谁也离不开谁了。', '上床下桌的四人间，你分到了靠门的位置。室友打呼噜，你买了一副耳塞，戴了四年。']); } },
  { id: 'cet', a: [18, 21], once: 1, w: 2, c: () => S.school === '本科', run: () => { eff({ kn: 2 }); return chance(0.6) ? '大学英语四级一次就过了。' : '大学英语四级考了两次才过。'; } },
  { id: 'parttime', a: [18, 22], once: 1, w: 2, c: () => ['本科', '大专'].includes(S.school), run: () => { eff({ money: 4000, so: 1 }); return `周末去${pick(['做家教', '发传单', '奶茶店打工', '商场做促销'])}，赚点生活费。`; } },
  { id: 'major', a: [18, 19], once: 1, w: 10, c: () => ['本科', '大专'].includes(S.school) && !S.flags.major, run: () => { S.flags.major = pickMajor(S.school === '大专'); return `你的专业是${S.flags.major}。`; } },

  // ---------- 工作与生活 ----------
  // 第一次自己租房：开始上班、在外面没地方住的头几个月（状态事件，原来随机排，会排在「又到了续租的时候」好几年以后）。住厂里、工地宿舍的不算；结了婚的不是「自己」租，也不和陌生人合租
  { id: 'firstRent', a: [16, 40], once: 1, pm: () => 0.4, c: () => (isWorking() || S.job === 'seeking') && S.indep && !S.fam.married && !rural() && !S.house && !inDorm() && !S.flags.parWithMe && (awayFromHome() || !anyParent() || S.famHouse?.type === 'rent'), run: () => {
    // 手上有钱的（继承了遗产、攒下了一大笔）不住城中村、不和陌生人合租；三十岁以后才头一回租房的，多半是爸妈走了、老房子没了
    const rich = S.money > placeInc() * 3, late = S.age >= 30 && !anyParent();
    eff({ h: -1 });
    const c = S.loc.city, big = S.loc.kind === 'big';
    return `${late ? '爸妈都走了，' : ''}第一次自己租房。` + (rich ? (big ? '挑了一套离公司近的一居室，一个人住。' : '租了一套小两居，一个人住，屋里空荡荡的。')
      : seedSay('firstRent', big ? ['城中村的单间，窗户对着隔壁楼的墙。', `${c}郊区的一间隔断房，房东用石膏板把客厅隔成了三间，你住中间那间，没有窗户。`, '离地铁站走二十分钟的老小区，六楼，没有电梯，房租是工资的三分之一。', [S.edu >= 5, '和两个大学同学合租了一套老房子，客厅当饭厅，周末一起做饭。']]
        : ['老小区的一间次卧，和陌生人合租。', `${c}老城区的一间单间，楼下是菜市场，早上五点就开始吆喝。`, '单位附近的一间小屋。房东是个老太太，住在楼下，每个月上来收一回房租，顺便看看你屋里收拾得干不干净。', '老小区的一间次卧，室友是个上夜班的，你们俩住了半年，只打过几次照面。']));
  } },
  // 加班按这一行写：写代码、做项目的是「上线」「项目延期」，跑业务的是冲业绩，坐办公室的是月底结账、赶材料（原来做出纳的也「项目上线那天在工位上睡着了」）
  { id: 'overtime', a: [22, 45], gap: 3, max: 6, w: () => ['tech', 'clerk', 'engineer', 'sales'].includes(S.job) ? 3 : 0, run: () => {
    eff({ hl: -4, h: -3, money: placeInc() * 0.1 });
    const j = S.job, proj = j === 'tech' || j === 'engineer', acct = j === 'clerk' && (S.flags.major === '会计' || S.flags.vocMj === '会计');
    return varyOk('overtime', [[proj, '连续加了一个月的班。项目上线那天，你在工位上睡着了。'], '凌晨一点，工作群里还在@你。你回了一句「收到」，关灯躺下，又爬起来改了一版。', '周末也在加班。楼下的保安都认识你了，见面就说「又来了」。',
      [j === 'sales', '年底冲业绩，连着三个周末没休。体检的时候医生问你最近是不是睡得很少。'], [proj, '项目延期，全组在公司住了一个星期，折叠床就塞在工位底下。'], '加班到凌晨，下楼的时候突然一阵心慌，在路边蹲了好一会儿才缓过来。第二天照常去上班。',
      [acct, '月底结账加上年底审计，你连着半个月十一点以后才走。账对平的那一刻，你趴在桌上睡着了。'], [j === 'clerk' && !acct, '领导要的材料第二天一早就得交。你在办公室改到凌晨，打印机卡了三回纸。'],
      [j === 'clerk', '季度汇报前，部门所有人都在加班做报表。你做完最后一张，天已经亮了。'], [j === 'sales', '为了一个大客户的方案，你连着一个星期改到半夜。对方看完说：「再便宜一点。」']]); } },
  { id: 'riderRain', a: [16, 60], gap: 3, max: 6, w: () => S.job === 'rider' ? 4 : 0, run: () => { eff({ hl: -2, h: -2 }); return vary('riderRain', ['下暴雨的晚上订单最多。你在积水里骑了四个小时，超时一单就被扣钱。', '一个顾客给了你差评，说汤洒了。那一单白跑了，还扣了五十。', '电梯坏了，你提着外卖爬上二十七楼。开门的人说了声谢谢，还给了你一瓶水。', '平台又改了算法，同样跑一天，到手少了一百多。', '冬天的早上，手冻得握不住车把。一单一单地跑，到中午才缓过来。', '小区保安不让外卖进门。你在风口等顾客下楼，等了二十分钟，那一单还是超时了。']); } },
  // 跑了两年以上的换一行：年轻的骑手走得快；三十五岁以后还在跑的，多半就这么一直跑下去了（开网约车的尤其是）
  { id: 'gigExit', a: [20, 58], gap: 2, w: () => !['rider', 'driver'].includes(S.job) || S.jobY < 2 ? 0 : (S.job === 'rider' ? 1.3 : 1) * (S.age >= 35 ? 0.4 : 1), run: () => { const was = JOBS[S.job].n; workInCity({ no: ['rider', 'driver', 'migrant'] }); const now = JOBS[S.job].n;
    // 第二回接着第一回写（原来二十五岁、五十岁各读到一回「做了几年外卖骑手，换成了销售」）
    return evTimes('gigExit') === 1 ? `做了几年${was}，换成了${now}。` : `又一次从${was}换了出来，这回做${now}。${S.age >= 45 ? '这个年纪，再在路上跑，身子骨顶不住了。' : '跑了这些年，路熟了，人也跑累了。'}`; } },
  { id: 'factoryLine', a: [16, 60], gap: 3, max: 6, w: () => ['factory', 'migrant'].includes(S.job) ? 3 : 0, run: () => { eff({ hl: -2, money: placeInc() * 0.05 }); return vary('factoryLine', [dorm() ? '旺季每天上十二个小时的班，宿舍八个人一间。' : '旺季每天上十二个小时的班，回到家倒头就睡，第二天一睁眼又是六点。', '流水线换了新机器，班组里裁了三个人。你被留了下来，一个人干两个人的活。', '这个月加班多，工资条上的数字是平时的一倍半。你给家里转了一半。', '夜班上到第三个星期，白天怎么也睡不着。', '车间里的机器声太大，下了班耳朵还嗡嗡地响。', '厂里订单少了，一个月只开了半个月的工，工资也只发了一半。', '车间里换了新的考勤系统，迟到一分钟扣五十。工友们骂了一个月，后来都提前十分钟到。', '年底厂里发了一箱橙子，你分了一半给宿舍楼下看门的大爷。', `厂里来了一批外省的新工人，说话你听不太懂。干了一个月，你学会了他们老家的几句骂人话。`]); } },
  { id: 'buildSite', a: [16, 65], gap: 3, max: 4, w: () => S.job === 'build' ? 3 : 0, run: () => { eff({ hl: -3 }); if (chance(0.05) && !S.flags.siteHurt) { S.flags.siteHurt = S.age; eff({ hl: -10, money: -placeInc() * 0.3 }); return { t: '在工地上从脚手架摔下来，腿骨折了，躺了三个月。', k: 'bad' }; }
    return vary('buildSite', ['工程结束，包工头拖了三个月才把工钱结清。', '夏天在工地上扎钢筋，中午的钢筋烫得不敢摸。旁边的工友中暑倒了一个。', '跟着包工头换了一个城市的工地，住的还是一样的板房。', '年底讨工钱，一群人在项目部门口等了三天，最后拿到了七成。']); } },
  // 催婚：过年时（1–2 月，状态事件）。在谈恋爱的、丧偶不到一年的不问；人在老家的是「走亲戚」，不是「回家」。第一回是七大姑八大姨，后面一年一个样
  { id: 'urge', a: [25, 40], gap: 2, max: 5, mo: [1, 2], pm: () => URGE_PM, c: () => !S.fam.married && !S.fam.dating && !S.flags.noWed && !(S.flags.widowed != null && S.age - S.flags.widowed <= 1) && S.flags.nyStay !== calYear(), run: () => {
    eff({ h: -3 });
    const fw = famWord(), home = awayFromHome() ? '过年回家' : '过年走亲戚';
    if (evTimes('urge') === 1) return home + seedSay('urge1', ['，七大姑八大姨轮流问：“有对象了吗？什么时候结婚？”', '，饭桌上大姨第一个开口：「有对象没有？」一桌人都停下了筷子。',
      '，表姐抱着孩子坐到你旁边：「你看，多好玩，你也抓紧。」', [!!fw, `，${fw}私下跟你说，隔壁谁家的孩子都会打酱油了。你说知道了。`], '，姑妈拉着你的手说要给你介绍一个，照片已经发到你微信上了。',
      [S.sex === 'F', '，奶奶辈的亲戚拉着你说：「女孩子挑来挑去，好的都让别人挑走了。」你笑着给她剥了个橘子。'], [S.sex === 'M', '，舅舅给你倒了一杯酒：「男人先立业后成家，可也不能光立业。」一桌人都笑了。']]);
    return vary('urge', [`又是一年。饭桌上还没开吃，${S.age >= 30 ? '二姨就说起了谁家的孩子都上小学了' : '大姑就问起了有没有对象'}。你埋头吃菜，一句没接。`,
      fw ? `今年${home.slice(2)}，亲戚们问得少了，${fw}倒是叹气叹得更多了。` : `今年${home.slice(2)}，亲戚们问得少了，看你的眼神还是那样。`,
      `${S.age}岁了，过年还是被问什么时候结婚。你学会了笑着说「快了快了」。`,
      '亲戚们换了个问法：「是不是要求太高了？」你说是，大家就都不说话了。']);
  } },
  // 去过的地方不再去第二回；后半句一生只写一回（原来按对象的名字挑，同一个人去几趟就是同一句：一局里读到三遍「最后一天赶上下雨，你们在旅馆里打了一下午的牌」）。
  // 旅行里下雨的那一句，这一生写过一回（约会、旅游、带家人出去玩，见 tripRain）就不再写
  { id: 'dateTrip', a: [18, 50], gap: 2, w: 1.2, c: () => !!S.fam.dating, run: () => {
    const d = S.fam.dating; d.love = clamp(d.love + 6, 0, 100); eff({ h: 3, money: -placeInc() * 0.04 });
    const far = d.city !== S.loc.city, t = taOf(d.sex);
    const tail = far ? seedFresh('dateTripFar', ['难得见一次面。', '两个人从两座城市出发，在那儿碰的头。', `分开的时候，你们在车站抱了很久，${t}的车开走了你才转身。`, '回去的车上，你把这几天的照片翻了一遍又一遍。'])
      : seedFresh('dateTrip', ['回来以后，你们把照片打印出来，贴在了出租屋的墙上。', '一路上为了吃什么吵了三回，回来以后，两个人都说下回还要一起去。', [noRain(), '最后一天赶上下雨，你们在旅馆里打了一下午的牌。'],
        `晚上两个人坐在${t}挑的那家小店门口，一直坐到人家打烊。`, `${t}在街边的小摊上给你挑了一个手串，说不值钱，你戴了好几年。`, '走了一整天的路，回到旅馆，两个人连话都不想说，倒头就睡。']);
    return { t: `和${d.name}去${vary('dateCity', ['厦门', '大理', '成都', '青岛', '西安', '桂林', '长沙', '昆明', '泉州', '洛阳', '重庆', '丽江'])}玩了几天。${rainSaid(tail)}`, k: 'good' };
  } },
  { id: 'dateFight', a: [18, 50], gap: 2, w: () => S.fam.dating && S.fam.dating.fit < 0.5 ? 1.5 : 0.6, c: () => !!S.fam.dating, run: () => { const d = S.fam.dating; d.love = clamp(d.love - 8, 0, 100); eff({ h: -3 }); return varyOk('dateFight', [`和${d.name}为了一件小事吵了一架，冷战了一个星期。`, `${d.name}嫌你回消息太慢，吵了一架。`, [S.age >= 22, `${d.name}说你从来不考虑你们的以后。`], [isWorking(), `约好的周末，你临时加班。${d.name}在电话里没说什么，挂了以后一晚上没回消息。`], [isWorking() && S.age >= 22, `和${d.name}为了过年去谁家吵了起来，最后谁家也没去。`], [!!S.school, `考试周你天天泡在图书馆，${d.name}说你眼里只有书。`],
      [d.city !== S.loc.city, `视频的时候，你们都没什么话说。${d.name}先挂了，你对着黑下去的屏幕坐了很久。`], [S.age >= 26, `${d.name}的妈妈打电话来，问你们什么时候定下来。挂了电话，你们为这件事吵了一晚上。`],
      `${d.name}过生日，你订的花送错了地址。${d.name}没生气，你倒是生了自己一晚上的气，两个人反而吵了起来。`]); } },
  // 份子钱：有单位的写同事结婚，其余写朋友。每隔几年一回，一生最多五回，年纪大了随的是老同事家的孩子、白事
  { id: 'redEnv', a: [22, 70], gap: 6, max: 5, w: 1, run: () => { const x = ri(2, 10) * 100, fw = famWord(); eff({ money: -x * ri(2, 5) }); return vary('redEnv', [`这一年随了好几份份子钱，${unitJob() ? '同事' : '朋友'}结婚、亲戚家孩子考上大学，每份${x}元。`, `五月到十月，几乎每个月都有一场婚礼。随出去的份子，加起来快有一个月的工资。`, `一个多年不联系的老同学发来请帖。你想了半天，还是转了${x}元。`, `亲戚家办满月酒，你包了${x}元。回来的路上算了算，这几年随出去的，大概是收不回来了。`,
    S.age >= 45 ? `老同事家的孩子结婚，请你去喝喜酒。新郎是你看着长大的，上次见他还在上小学。你随了${x}元。` : fw ? `表弟结婚，${fw}让你随${x}元。你说现在都这个数？${fw}说：「${S.fam.married || S.fam.partner || S.flags.divorced != null ? '你结婚的时候人家也来了' : '你结婚的时候人家也要来的'}。」` : `表弟结婚，你随了${x}元。酒席上一桌人你认得的不到一半。`,
    S.age >= 55 ? `这几年请帖少了，白事的消息多了。你翻出一个白信封，装了${x}元。` : `微信里收到一张电子请帖，名字有点眼熟。你点开又关上，过了两天，还是转了${x}元。`]); } },
  // 私企岗位（销售、职员、程序员、工程师）改成先听到风声、再决定怎么应对：抉择 layofflist（turns.ts）
  // 这个年龄年里刚升过职的不裁
  { id: 'layoff', big: 1, a: [20, 60], gap: 4, w: () => isWorking() && !JOBS[S.job].priv ? JOBS[S.job].risk * 4 * orgRisk() : 0, c: () => S.done.promo !== S.age, run: () => {
      const boss = ['boss', 'shop'].includes(S.job), comp = boss ? 0 : severance(), bl = blue(); // 离职以后就看不出原来干的是哪一行了
      quitJob(boss ? '歇业' : '裁员', 'red'); eff({ h: -8, money: comp });
      return boss ? { t: nth('shut') === 1 ? '生意越来越难做，最后关了门。' : vary('shut2', ['店又撑不下去了。这回你没急着找下一个门面，在家歇了一个月。', '房租、工钱、货款，月月都在倒贴。年底你把店又盘了出去。']), k: 'bad' }
        : { t: bl ? vary('layoffB', [`厂里订单少了，整条线停了，名单上有你。按工龄拿到了${wan(comp)}的补偿。`, `厂子搬去了外省，愿意跟着走的不多，你也没走。按工龄拿到了${wan(comp)}的补偿。`, `换了一批自动化的机器，你那个工位没了。按工龄拿到了${wan(comp)}的补偿。`])
          : vary('layoff', [`公司裁员，名单上有你。按工龄拿到了${wan(comp)}的经济补偿，工资发到离职那天为止。`, `单位效益不好，又裁了一批人，这回轮到了你。按工龄拿到了${wan(comp)}的补偿。`, `部门整个撤掉了。你抱着纸箱走出大楼，补偿按工龄算，${wan(comp)}。`]), k: 'bad', f: '劳动合同法：经济补偿按在本单位工作的年数，每满一年支付一个月工资；没有提前30天通知的，再多付一个月（俗称“N+1”）' };
    } },
  // 升职：一级一级往上走，升到哪一级看本事和在这一行的年头（content/ladder.ts），不是到了岁数就升。够着了下一级，每个月有一点机会升上去
  // （状态事件，不占事件的位置；格子放在工作上的机会大）。这个年龄年里刚入职的、被裁过的不升。涨工资统一用 raise（越接近上限涨得越少）
  { id: 'promo', a: [20, 59], gap: 2, max: 6, pm: promoPm, c: () => unitJob() && !newJob() && S.done.layoff !== S.age && promoReady(), run: () => {
    const t = promoSay(); raise(orgOf().promo); eff({ h: 4 }); // 升一级涨多少看单位（org.ts 的 promo）：大厂涨得多，体制内涨得少
    return t ? { t, k: 'good' } : null;
  } },
  // 年头早就够了、本事不够，卡在这一级上不去：一行写一回
  { id: 'promoCap', a: [30, 59], pm: () => 0.02, c: () => unitJob() && promoStuck(), run: () => { eff({ h: -2 }); return promoCapSay(); } },
  // 炒股：在单位上班的跟着同事，其余跟着朋友、老同事。第一回是「跟着谁买了股票」，后面接着前面写
  { id: 'stock', a: [25, 65], gap: 6, max: 4, w: () => (unitJob() && !blue() ? 0.6 : 0.25) * fexp(0.6 * pz('r')), c: () => S.money > placeInc() * 0.5 && S.job !== 'farmer', run: () => {
    // 投进去的是存款的三成，最多当地四年的人均收入（估计）：原来跟着存款涨，四百多万存款的人一回就「赚了66.8万元」
    const g = gauss(-0.05, 0.25), x = Math.round(Math.min(S.money * 0.3, placeInc() * 4) * g / 100) * 100, first = evTimes('stock') === 1;
    const who = unitJob() ? (blue() ? '工友' : '同事') : ['shop', 'boss'].includes(S.job) ? '生意上的朋友' : isWorking() ? '朋友' : '老同事';
    eff({ money: x, h: g > 0 ? 2 : -3 });
    if (g > 0) return first ? `跟着${who}买了股票，赚了${wan(x)}。` : vary('stockUp', [`又进了一回股市，这次运气不错，赚了${wan(x)}。`, `${who}推荐的一只股票涨了，你跟着赚了${wan(x)}。那天晚饭多喝了两杯。`, `这两年行情好，账户里多出来${wan(x)}。你卖掉的第二天，它又涨了一截。`, `一只放了好几年没管的股票突然涨了，你一看，赚了${wan(x)}。卖完了，你把软件又删了一回。`,
      `赚了${wan(x)}。你没跟家里说，悄悄给自己换了一部新手机。`, `${who}说该跑了，你跟着卖了，落袋${wan(x)}。后来那只股票跌了一半，你在饭桌上说了好几回。`]);
    return first ? `跟着${who}买了股票，亏了${wan(-x)}。` : vary('stockDown', [`又进了一回股市，还是亏，这次是${wan(-x)}。你把炒股软件删了。`, `${who}说这只股票稳。你买了，跌了一半才割肉，亏了${wan(-x)}。`, `本想着这回能赚一笔，结果套进去${wan(-x)}，到现在也没解套。`]);
  } },
  // 买车是玩家自己的行动了（actions.ts）；自动的人生在 autoActs 里替你买
  // 旅游：按月份写是哪个假期
  // 旅行：玩家自己在「行动」里安排；开着自动抉择（和无界面的人生）时才自己发生
  // 一生同一句不写两遍（原来说法用完了从头再来）：去过的城市不再去，说法写完了这一趟就不写；下雨的那一句一生一回（tripRain）
  { id: 'travel', a: [20, 75], gap: 4, max: 6, w: 1, c: () => S.money > 0 && (S.headless || !!S.auto), run: () => { eff({ h: 3, money: -placeInc() * 0.08 }); const go = `${HOLIDAY[calMonth()]}去${vary('travelCity', ['西安', '三亚', '大理', '重庆', '青岛', '张家界', '哈尔滨', '桂林', '敦煌', '厦门'])}`;
    return rainSaid(varyIf('travel', [[1, `${go}旅游，景区人山人海，看人比看风景多。`], [1, `${go}玩了几天。拍了几百张照片，回来以后一张也没再看过。`], [1, `${go}。在一家小馆子里吃到了这辈子吃过最好吃的一碗面，后来再也没找到那家店。`],
      [noRain(), `${go}，赶上下雨，在酒店里躺了两天。倒也挺好。`], [1, `${go}，${S.fam.married ? '和另一半' : '一个人'}看了一场日出。`], [1, `${go}，跟了一个旅行团，导游一路都在催。回来以后记得最清楚的，是大巴上邻座那个大爷讲的笑话。`],
      [1, `${go}，没做什么攻略，每天睡到自然醒，出门随便走走。回来以后，你说这是去过最舒服的一回。`]])); } },
  // 春运回家：1–2 月（状态事件），在外省、父母还有人在、没有跟你住在一起
  // 一生最多六回：带不带孩子、爸妈在路口等着的样子，一回和一回不一样
  { id: 'springHome', a: [18, 60], gap: 3, max: 6, mo: [1, 2], pm: () => SPRING_PM, c: () => S.loc.p !== S.home.p && !S.flags.parWithMe && anyParent() && S.flags.nyStay !== calYear(), run: () => {
    // 这一代人回家坐的是高铁、开的是电车：几个小时，不是站二三十个小时的绿皮车（原来 2050 年代还写「在车厢连接处站了30个小时」）
    eff({ h: 2, so: 2 }); const fw = famWord(), at = S.home.kind === 'rural' ? '村口' : '小区门口';
    return varyOk('springHome', [`春运抢票抢了三天，坐了${ri(4, 9)}个小时的高铁回家过年。`, `只抢到一张高铁的站票，在车厢连接处站了${ri(2, 5)}个小时，到家的时候腿都是酸的。`, [S.flags.car != null, `今年开车回家，高速上堵了${ri(5, 12)}个小时，服务区排队充电又排了一个钟头。`], '年三十那天才到家，一进门，饺子已经下锅了。',
      '今年抢到了一张夜车的卧铺。半夜醒过来，车窗外黑漆漆的，只有偶尔一个小站的灯一闪而过。', `从${S.loc.city}回家的高铁上，一车厢的人都拎着大包小包。到了站，你在出站口的人堆里一眼就找到了${famWord() || '家里人'}。`,
      kidsAlive().some(k => k.age < 10 && withMe(k)) ? '带着孩子回家过年，大包小包拎了五个。孩子在车上睡了一路，你一路没合眼。'
        // 孩子在老家（content/kids.ts）：回家过年就是回去看孩子
        : kidsAlive().some(k => k.age < 14 && k.away === 'home') ? `春运回家，一路上你都在想孩子又长多高了。到了${at}，孩子跑过来，跑到跟前又站住了，不知道该叫什么。`
        : '回家过年的车上，邻座的人一路都在打电话报平安。你也给家里发了一条：快到了。',
      S.age >= 40 ? `回家过年。车窗外的田一年比一年少，楼一年比一年多。${fw}在${at}等着，又老了一些。` : `坐了一夜的车回家过年。下车的时候天刚亮，${fw}已经在出站口等了一个钟头。`]);
  } },
  // 学会抽烟：男性大约一半、女性百分之几（原来权重 1.6 和 0.1，有界面的人生里男人全都抽、女人六成也抽）
  { id: 'smoke', a: [15, 40], once: 1, w: () => S.sex === 'M' ? 0.09 : 0.004, run: () => { S.flags.smoke = 1; eff({ hl: -3 }); return { t: S.age < 18 ? '和几个同学躲在厕所里学会了抽烟。' : S.age < 22 ? '开始抽烟了。宿舍里的人都抽，你也跟着抽上了。' : '开始抽烟了。一开始是应酬时别人递过来的。', f: S.sex === 'M' ? '中国成年男性的吸烟率远高于女性' : '中国成年女性的吸烟率约2%，男性约50%（2018年中国成人烟草调查）' }; } }, // 脚注按性别：女孩学会抽烟，配「男性的吸烟率远高于女性」读着像说错了人
  // 戒烟：玩家在「行动」里自己去戒（plans/health.ts）；自动的人生（无界面、自动抉择）才自己发生
  { id: 'quitSmoke', a: [30, 75], once: 1, w: 0.8, c: () => !!S.flags.smoke && (S.headless || !!S.auto), run: () => { S.flags.smoke = 0; eff({ hl: 3 }); return { t: '戒烟了。试了好几次，这次终于成功。', k: 'good' }; } },
  // 饭局：跑业务的、当老板的陪客户签单，公务员是公务接待，坐办公室的是部门聚餐、庆功宴，医生是科室聚餐。老师、护士不写（原来护士也「陪了一晚上客户，单子签下来了」）
  { id: 'drink', a: [22, 55], gap: 4, max: 4, c: () => office() && !['teacher', 'nurse'].includes(S.job), w: () => ['sales', 'boss'].includes(S.job) ? 2 : S.job === 'civil' ? 0.8 : 0.3, run: () => {
    const j = S.job, client = ['sales', 'boss'].includes(j), desk = ['clerk', 'tech', 'engineer'].includes(j);
    const t = varyOk('drink', ['饭局上被一轮轮敬酒，喝到吐。', [!client, '酒桌上领导说「感情深，一口闷」。你闷了，第二天头疼了一整天。'], [client, '陪客户喝到半夜，打车回家，在楼下坐了半个小时才上楼。'],
      '体检说你有脂肪肝。你看着报告，想起这几年喝过的酒。', [!client, '饭局上你学会了把酒倒进茶杯里，可还是被领导发现了，罚了三杯。'],
      [client, `在${S.loc.city}陪了一晚上客户，单子签下来了。你在路边吐完，给家里发了一条「到家了」，其实还在打车。`],
      [j === 'civil', '上面来人检查，晚上的接待你作陪。菜是按标准点的，你一杯一杯地替领导挡。'],
      [desk, '项目做完，部门聚餐。领导挨个敬酒，轮到你的时候，你站起来一口干了，坐下以后半天没说出话来。'],
      [j === 'doctor', '科室聚餐，主任举着杯子说「明天谁也别迟到」。你喝到一半，手机响了，急诊叫你回去。']]);
    if (!t) return null;
    eff({ hl: -2 }); return t;
  } },
  // 低落：会反复来，第二回起写「又」——认得出它来了，还是不知道跟谁说
  // 原来幸福过得去的人也常来，十局里七八局都抑郁过（多在高中那几年）。过得差的人多，过得好的人少；头一回按处境说
  { id: 'low', a: [14, 70], gap: 6, max: 4, w: () => S.st.h < 35 ? 1.2 : S.st.h < 45 ? 0.3 : S.st.h < 55 ? 0.06 : 0.01, run: () => {
    eff({ h: -3 }); const first = evTimes('low') === 1;
    if (chance(0.15)) { eff({ h: 8 }); return { t: first ? '有一段时间每天都很累，什么都不想做。后来你去医院看了心理科，慢慢好了一些。' : vary('lowCure', ['那种什么都不想做的日子又来了。这一次你没有硬撑，去医院挂了心理科，吃了半年药，慢慢缓了过来。', '又是一段很难熬的日子。你终于跟身边的人说了，他们陪你去看了医生。']), f: '中国抑郁障碍患者中，一年内接受过任何治疗的不到一成（Lancet Psychiatry 2021）。全国心理援助热线：12356' }; }
    const firstT = S.age < 19 && S.school ? '有一阵子，每天早上醒来都不想睁眼。你照常去上学、照常做题，只是越来越不爱说话了。没有人看出来。'
      : S.flags.divorced != null && S.age - S.flags.divorced <= 2 ? '离婚以后的那段日子，每天下班回到家，你就坐在黑着灯的客厅里，一坐就是半夜。你跟谁都说「挺好的」。'
      : S.job === 'seeking' ? '找不到工作的那几个月，你白天不想出门，晚上睡不着。手机响了也不想接，你没有告诉任何人。'
      : '有一段时间每天都很累，什么都不想做，觉得一切都没有意义。你没有告诉任何人。';
    return { t: first ? firstT : vary('low', ['那种什么都不想做的日子又回来了。早上醒来盯着天花板，要过很久才起得来。', '又是一段很难熬的日子。你已经认得出它来了，只是还是不知道该跟谁说。', '有好几个月，回到家就往床上一躺，灯也不开，一整天不想说一句话。']), k: 'bad', f: '全国心理援助热线：12356' };
  } },
  // 离婚：状态事件，风险见上面的 divorceRisk（每个月取年风险的 1/12）。月初排进来、月中才发生，c 在发生时再查一次（这个月里刚怀上的不离）
  // 婚姻出问题：原来这一下就是离婚，现在是苗头（三个月后问你，抉择 split）。你选了先这么过着的，再出一次事就是 Ta 提离婚。
  // 时机还是 divorceRisk（合不合得来、感情、幸福、婚龄、性格）；凑合着过的风险翻倍
  { id: 'marCrisis', a: [20, 100], pm: () => divorceRisk() / 12 * (S.fam.partner?.stay != null ? 2 : 1), c: () => canDivorce() && (S.fam.partner.crisis == null || S.fam.partner.stay != null), run: () => {
    const p = S.fam.partner;
    if (p.stay != null) return divorce(p, `${p.name}提出了离婚。`);
    p.crisis = nowM();
    eff({ h: -4 });
    return { t: crisisLine(p), k: 'bad' };
  } },
  // 孩子上学：哪一句说得通看孩子多大（五岁的不写作业，七岁的不备考）
  { id: 'kidSchool', a: [28, 55], gap: 3, max: 5, w: 2, c: () => kidAt(6, 17), run: () => { eff({ h: -2, money: -placeInc() * 0.1 }); return varyIf('kidSchool', [[kidAt(6, 11), '为了孩子上学，研究学区、排队报名，跑了好几趟。'], [kidAt(7, 14), '每天晚上辅导孩子写作业，气得血压都上来了。'], [true, '孩子的家长群一天几百条消息。'], [true, '开家长会，老师点名说孩子上课走神。回家的路上，你想了一路该怎么开口。'], [kidAt(12, 17), '孩子要考试了，家里晚上不开电视，说话都压着嗓子。']]); } },
  { id: 'reunion', a: [30, 60], gap: 10, w: 1, run: () => { eff({ so: 2, h: S.relInc > 0 ? 2 : -2 }); return vary('reunion', ['同学聚会。有人开着好车来，有人没来。大家聊着聊着，就开始聊房子和孩子。', '同学聚会，当年的班长致辞，说「二十年了，大家都没怎么变」。所有人都笑了。', '同学聚会上，有人提起了已经不在的一位同学。桌上安静了一会儿，又有人举起了杯子。', '同学聚会，回了一趟母校。教学楼翻新了，你们的教室变成了实验室。', `回${S.home.city}参加同学聚会。当年最调皮的那个，现在是你们中学的副校长。`, '同学聚会，有人带来了当年的毕业纪念册。翻到你那一页，上面写着「祝你考上清华」，大家笑成一片。']); } },
  { id: 'scam', a: [25, 90], gap: 12, max: 2, w:() => S.age > 60 ? 0.6 : 0.15, c: () => S.money > 0, run: () => {
    const x = Math.round(Math.min(S.money * 0.3, placeInc() * (S.age > 60 ? 0.5 : 0.3) * (evTimes('scam') >= 2 ? 0.55 : 1)) / 100) * 100; eff({ money: -x, h: -4 });
    const t = S.age > 60 ? varyOk('scamOld', [`听了几次“健康讲座”，买了${wan(x)}的保健品。`, [rural() || S.st.hl < 60, `有人上门推销“磁疗床垫”，说能治腰疼。你买了一张，花了${wan(x)}。`], `一个自称是老同事儿子的人打来电话借钱，说得有鼻子有眼。你转了${wan(x)}，后来才知道是骗子。`, [kidsAlive().some(k => k.age >= 20), `电话里的人哭着喊你，说出了车祸要赔钱。你一听像是孙辈的声音，转了${wan(x)}。挂了电话才想起来打给孩子。`], [!rural(), `楼下新开了一家“养老服务中心”，每天送鸡蛋。你在那儿存了${wan(x)}，说是一年给一成的利息。半年后门上贴了封条。`]])
      : varyOk('scam', [[!blue(), `接到自称“公检法”的电话，说你的账户涉嫌洗钱。你按他们说的转了${wan(x)}，转完才觉得不对。`], [unitJob() || S.job === 'tech', `在网上碰到一个“稳赚不赔”的投资群，投进去${wan(x)}，群第二天就解散了。`], `网购退款，对方让你下载一个软件。卡里的${wan(x)}没了。`, [blue() || S.job === 'seeking', `一个中介说能介绍去待遇好的厂，先交押金和体检费。你交了${wan(x)}，再打电话已经是空号。`], [['shop', 'boss'].includes(S.job) && x >= 1e4, `一个“大客户”订了一批货，付款的截图做得跟真的一样。货发出去了，钱一分没到，损失了${wan(x)}。`], [!S.fam.married && !S.fam.dating && S.age < 50, `网上认识的人聊了两个月，说带你一起做投资。你投进去${wan(x)}，人就再也联系不上了。`]]);
    return t ? { t, k: 'bad' } : null; } },
  { id: 'visitHome', a: [22, 60], gap: 4, max: 6, w: () => farFromParents() && anyParent() ? 2 : 0, run: () => { const w = parentsWord(); eff({ so: 2, h: 1 }); return vary('visitHome', [`坐高铁回老家看${w}。${ta(w)}老了很多，饭桌上的菜却还是你小时候爱吃的。`, `请了几天假回去看${w}。走的时候，${ta(w)}往你的行李箱里塞满了吃的，拉都拉不上。`, `回老家住了一个星期。第三天就开始吵架，最后一天又舍不得走。`, `回去看${w}，发现家里的灯泡坏了好几个，${ta(w)}一直没说。你一个个换好了。`, `五一回去了一趟。${w}早早买好了菜，冰箱塞得满满的，说是怕你回来没得吃。`, `回老家待了几天。${ta(w)}拉着你去串门，见人就说你在${S.loc.city}${isWorking() ? '上班' : ''}。`, `回${S.home.city}看${w}。临走那天${ta(w)}送你到车站，车开出去很远，你回头看，${ta(w)}还站在那儿。`, `回去看${w}，帮${ta(w)}把手机里没用的软件都删了，又教了一遍视频通话。下回打过来，${ta(w)}的脸只露了半张。`]); } },
  // 体检报告：开着「定期体检」的人由计划自己写结果（plans/health.ts），这里不再重复。
  // 隔几年一回，一生最多四回：每回多一个箭头（血压、血脂、血糖、尿酸各一回），第二回起写「又多了一个」。脚注只挂在血压上（那条是高血压的患病率）
  { id: 'checkup', a: [35, 75], gap: 5, max: 4, w: 1.5, c: () => planOf('checkup') !== 'yearly', run: () => {
    eff({ hl: -1 }); const x = vary('checkupX', ['血压', '血脂', '血糖', '尿酸']);
    const t = evTimes('checkup') === 1 ? `体检报告上有几个向上的箭头：${x}偏高。`
      : vary('checkup', [`今年的体检报告上又多了一个箭头：${x}也偏高了。`, `体检查出${x}偏高。医生翻了翻你往年的报告，说「得注意了」。`, `体检报告拿回来，${x}那一栏也标上了箭头。你把它和往年的报告摞在一起，越摞越厚。`]);
    return x === '血压' ? { t, f: '中国18岁及以上居民高血压患病率为27.5%（2018年调查，2020年发布）' } : t;
  } },
  // 自然灾害：各省受灾人口相对全国的倍数（统计年鉴 8-25，2024）决定频率，农作物受灾面积的构成决定类型；地震按原来的地区名单
  // 一生最多五回。按住处和年纪换说法（住养老院的没有「家具泡坏了一半」，小孩是学校停课，老人是被人背出去），同一种灾第二回起写「又」：
  // 每种灾的说法一生各用一次（varyIf），此刻说得通的都用过了就不写（原来地震只有一句、寒潮三句，碰上五回就一字不差地重复）
  { id: 'disaster', a: [0, 100], gap: 9, max: 5, w: () => 0.3 * Math.min(4, PBY[S.loc.p].dzK || (PBY[S.loc.p].dz.length ? 1 : 0)), run: () => {
      const P = PBY[S.loc.p], w = { ...(P.dzW || {}) };
      if (P.dz.includes('quake')) w.quake = 0.15; if (P.dz.includes('sand')) w.sand = 0.1;
      const t = Object.keys(w).length ? wpick(w) : pick(P.dz.length ? P.dz : ['flood']);
      const again = (S.nth?.['dz.' + t] || 0) > 0, inHome = S.flags.oldLive === 'home', own = !inHome, kid = S.age < 15, pupil = S.age >= 6 && kid, old = S.age >= 65 && own, r = rural();
      const job = isWorking() && S.age < 65, nk = kidsAlive().filter(k => k.age >= 18).length, who = nk >= 2 ? '孩子们' : nk ? '孩子' : '邻居';
      const say = (xs: [unknown, string][]) => { const x = varyIf('dz.' + t, xs); if (x) nth('dz.' + t); return x; };
      // 在哪儿：写上城市名，连着玩不再是同一场台风、同一场大水。只加在一部分说法里
      const here = S.loc.city;
      if (t === 'quake') {
        // story.ts 的「遇上了地震」认的是「地震」两个字
        const x = say([[own && !kid, `${again ? '又地震了。' : '发生了地震。'}房子裂了几道缝，一家人在帐篷里住了一个月。`],
          [pupil && !again, '地震那天正在上课。老师喊大家往操场跑，你跑出教室才发现，鞋掉了一只。'],
          [pupil && again, '又地震了。这回不用老师喊，你第一个钻到了桌子底下。'],
          [r && own, `夜里地震了。${again ? '这一回' : ''}全村人都跑到了打谷场上，裹着被子坐到天亮，谁家的房子都不敢回。`],
          [!r && own && !old, '半夜楼晃了起来，吊灯摇个不停。一家人跑下楼，在小区的空地上站到天亮。后来新闻说是地震，震中离这里不到一百公里。'],
          [old, `地震的时候你正在午睡，床晃得厉害。你${S.age >= 80 ? '腿脚不灵便，下不了楼，' : ''}扶着床沿等它停下来。墙上裂了一道缝，${who}第二天就来看你。`],
          [inHome, '夜里地震了。护工一间一间敲门，把走不动的老人背下了楼。你裹着毯子坐在院子里，等到了天亮。'],
          [again && own && !kid, '又地震了。这回家里早备好了应急包，跑下楼的时候，你手里还拎着它。']]);
        if (!x) return null;
        eff({ h: -6, money: inHome ? 0 : -placeInc() * 0.3 }); return { t: x, k: 'bad' };
      }
      if (t === 'flood') {
        // story.ts 的「发大水」认的是「洪水」「发大水」
        const x = say([[own, `连续暴雨，${here}${r ? '一带' : ''}发了洪水，家里一楼被淹，在安置点住了几天。`], [own && !r, '暴雨下了一整夜，楼下的车泡在水里，一家人在楼上等了两天水才退。'],
          [own, again ? '又发大水了。这次早有准备，东西提前搬上了楼，还是在亲戚家住了一个星期。' : '发大水了。东西赶在水进门之前搬上了楼，一家人在亲戚家住了一个星期。'],
          [own && r, '汛期，河水漫过了堤。村里的大喇叭喊了一夜，天亮的时候，水已经到了膝盖。'], [own && !r && !kid && !old, `一场暴雨，${here}的路成了河。你蹚着齐腰的水回家，第二天就发起了烧。`],
          [own, '一场大水过后，墙上留下一道黄色的印子，比你的腰还高。家具泡坏了一半，晒了半个月才敢用。'],
          [own && r && !kid, '大水把田淹了，一季的庄稼全泡在水里，只捞回来几捆。'], [own && r && again, '又发大水了。村里人都有了经验，牲口提前赶上了坡，粮食搬上了楼顶。'],
          [pupil, '发大水，学校停了课。你趴在窗台上，看着大人们蹚着水往外搬东西。'], [old, `暴雨下了一夜，水漫进了屋。${who}蹚着水过来，把你背到了高处。`],
          [inHome, '发大水了。养老院一楼进了水，护工们把老人一个个扶上了二楼。你在走廊上坐了两天，听着楼下的抽水机响个不停。'],
          [inHome, '雨下了一个星期，养老院门口的路淹了，送菜的车进不来，那几天顿顿是挂面。'],
          [inHome && again, '又下了一场大暴雨。养老院这回早早把一楼的老人都挪上了楼，你在楼上的活动室里打了两天牌。']]);
        if (!x) return null;
        eff({ h: -4, money: inHome ? 0 : -placeInc() * 0.15 }); return { t: x, k: 'bad' };
      }
      if (t === 'typhoon') {
        const x = say([[own && S.age < 65, `台风过境${here}，停${kid ? '课' : '课停工'}两天，窗户玻璃被吹裂了。`], [true, `台风过后，${r ? '村里的路上' : `${here}的街上`}全是断了的树枝和吹翻的广告牌，一个星期才收拾干净。`],
          [own, `${again ? `又一个台风要在${here}附近登陆。` : `台风要在${here}附近登陆了。`}提前买好了水和泡面，窗户贴了米字胶带，一家人在屋里听了一夜的风。`], [own && !r, '台风把楼下的大树刮倒了，砸坏了两辆车。停电停了一天一夜。'],
          [own, '台风夜里登陆，整栋楼都在晃。你睡不着，站在窗前看对面的广告牌被风一块一块撕下来。'], [own && r, '台风过境，地里的庄稼倒了一大片，大棚的膜被掀得精光。'],
          [job && !r, '台风天照样上班。在门口被风吹得站不住，伞骨全折了，进门的时候裤腿湿到了膝盖。'], [again && !kid, `又刮台风了。${S.age >= 60 ? '这么多年了，你还是怕那个风声。' : '这么多回下来，你已经知道哪扇窗最先漏风。'}`],
          [inHome, '台风来的那一夜，养老院的窗户关得死死的，护工挨个屋查了三遍。你一夜没睡，听着风在走廊里呜呜地响。']]);
        if (!x) return null;
        eff({ h: -2 }); return x;
      }
      if (t === 'drought') {
        const land = r && (S.age < 18 || S.job === 'farmer' || S.jobs.some(j => j.job === 'farmer') || S.fam.partner?.jk === 'farmer');
        const x = say([[own && land, '大旱，地里的庄稼减产了一大半。'], [own && land, '一个夏天没下几滴雨，井里的水越来越浅。地里的苗晒蔫了，补种了一遍也没救回来。'],
          [own && land && again, '又旱了。这回村里打了一口深井，庄稼总算保住了一半。'], [own && r && !land, '一个夏天没下几滴雨，村里的自来水隔天才来一回。你把水缸、水桶都接满了，洗菜的水留着浇院子里的菜。'],
          [own && !r, `持续干旱，${here}限时供水了好几周。`], [own && !r, '一个夏天没怎么下雨，水库见了底。小区里贴出通知，晚上十点以后停水。'], [own && !r, '那年夏天旱得厉害。家里的盆啊桶啊都接满了水，洗菜的水留着冲厕所。'],
          [inHome, '那年夏天旱得厉害，养老院限时供水，洗澡排到了一个星期一回。']]);
        if (!x) return null;
        eff({ h: -2, money: r && own ? -placeInc() * 0.15 : 0 }); return r && own ? { t: x, k: 'bad' } : x;
      }
      if (t === 'hail') {
        const x = say([[own && r, '一场冰雹把快熟的庄稼砸坏了。'], [own && r, '下了一场冰雹，鸡蛋那么大。大棚的顶棚砸穿了好几处。'], [own && r, '一场冰雹下了一刻钟，果树上的果子落了一地，剩下的也全是坑。'],
          [own && !r, `${here}下了一场冰雹，砸坏了停在路边的车。`], [own && !r, '下了十分钟冰雹，窗台上的花全砸烂了，楼下一排车的玻璃都裂了。'], [job && !r, '下班路上碰上冰雹，你躲在公交站里，听着顶棚被砸得噼啪响。'],
          [own && !r, '冰雹过后，满街都是碎树叶。修车铺门口排起了长队，都是来补玻璃的。'], [pupil, '放学的时候下起了冰雹，你顶着书包往家跑，书包上砸出好几个坑。'],
          [inHome, '下了一场冰雹，养老院院子里的花全砸烂了。你隔着窗户看了一会儿，跟同屋的老人说，小时候也下过这么大的。']]);
        if (!x) return null;
        eff({ h: -2, money: r && own ? -placeInc() * 0.1 : 0 }); return x;
      }
      if (t === 'cold') {
        const x = say([[own && S.age < 65, `一场大雪加寒潮，道路结冰，停${kid ? '课' : '课停工'}了好几天。`], [own, `${again ? '又' : ''}来了一场寒潮，水管冻裂了，家里停了三天水。`],
          [own && (S.fam.married && !!S.fam.partner?.alive || atKid() || kidsAlive().some(k => k.age < 18 && !k.ex)), '一夜大雪压断了电线，停电停了两天。一家人裹着被子坐在一起，点着蜡烛吃饭。'], [pupil, '下了一场大雪，学校停了课。你和小伙伴在外面堆雪人，手冻得通红也不肯回家。'],
          [old, '寒潮来了，你一个冬天没怎么出门，穿着棉袄坐在屋里，手里一直捧着热水杯。'], [own && r, '寒潮过后，地里的菜冻坏了一大片，大棚也压塌了一个。'],
          [own && again, '又是一场寒潮。这回提前给水管裹上了旧棉絮，总算没冻裂。'], [job, '寒潮那几天，早上出门，电动车的坐垫上结了一层霜，手套戴了两层还是冻得发麻。'],
          [inHome, '寒潮来了，养老院不让老人出门，一个星期都关在屋里。你天天趴在窗台上看外面的雪。']]);
        if (!x) return null;
        eff({ hl: -1 }); return x;
      }
      const x = say([[own, '沙尘暴来了，天空一片昏黄，出门要戴口罩。'], [own, '一场沙尘暴过后，窗台上积了厚厚一层土，擦了三遍还是黄的。'], [pupil, '沙尘暴来了，学校停了体育课。放学路上，你眯着眼睛走，嘴里全是沙子。'],
        [own && r, '沙尘暴过后，刚出苗的地全被埋了，只好重新种了一遍。'], [own && again, '又刮沙尘暴了。窗缝这回早早用胶带封上了，屋里还是一股土味。'],
        [inHome, '沙尘暴来了，养老院的窗缝里塞满了湿毛巾。护工一天拖了三遍地，还是一层黄。']]);
      if (!x) return null;
      eff({ hl: -1 }); return x;
    } },
  // ---------- 兄弟姐妹 ----------
  { id: 'sibWed', a: [8, 75], w: 2.5, c: () => !!sibToWed() && (S.fam.mom.alive || S.fam.dad.alive), run: sibWed },
  // ---------- 老年 ----------
  { id: 'dance', a: [50, 85], once: 1, w: () => S.sex === 'F' ? 3 : 0.8, c: () => S.job === 'retired' || S.age > 58, run: () => { eff({ so: 5, hl: 2, h: 3 }); return seedSay('dance', ['加入了小区的广场舞队，每天晚上七点准时出现。', '加入了广场舞队。队里统一买了一身红衣服，你穿着照了张相，发在了家族群里。', `每天晚饭后去${rural() ? '村口的晒谷场' : '小区门口的空地'}跳舞。音箱一响，你比谁都来得早。`]); } },
  // 带孙辈：第一回是常态（说了不带、出钱请保姆、孙辈已经接回去了的不再有（late.ts 的带孙辈抉择）；搬去子女家带孙辈的人，抉择里已经写过「比上班还忙」，这里换一句），后面是具体的某一回。住养老院的不带
  { id: 'grandcare', a: [50, 80], gap: 5, max: 4, w: 2, c: () => kidsAlive().some(k => k.gk) && S.flags.oldLive !== 'home' && !['no', 'pay'].includes(S.late?.gk?.care) && !S.late?.gk?.done, run: () => {
    eff({ so: 3, hl: -1, h: 2 });
    // 孙辈多大：刚出生的是换尿布、冲奶粉，上了学才是接送、放暑假
    const g = gkAge(), G = S.late?.gk;
    // 真的在带：和子女住、搬去子女那边、每天过去、孙辈送回来了。没问过带不带的（还在上班、和孩子很少联系），只是偶尔搭把手
    const caring = S.flags.oldLive === 'kid' || !!S.flags.grandHelp || G?.care === 'go' || G?.care === 'back';
    if (evTimes('grandcare') === 1 && caring) return g < 5 ? seedSay('gc1', ['帮子女带孙辈，换尿布、冲奶粉，半夜还要起来哄。比上班还累。', '帮子女带孙辈。奶粉怎么冲、尿不湿怎么换，年轻人列了一张单子贴在冰箱上，跟你当年带孩子全不一样。'])
      : S.flags.grandHelp && !G?.same ? '在子女家住久了，孙辈一放学就往你屋里跑，作业也要趴在你床边写。' : seedSay('gc2', ['帮子女带孙辈，每天接送上学、做饭，比上班还忙。', `帮子女带孙辈。每天下午四点，你准时出现在校门口，跟一群老人站在一起，说的都是各家的孙辈。`]);
    // 每句一生一次（原来按孙辈年纪二选一的几句用完了从头来，「不用天天接送了」读到两回）；说得通的用完了就不写
    const together = S.flags.oldLive === 'kid' || !!S.flags.grandHelp && !G?.same;
    return varyIf('grandcare', [[g >= 6 && !together, '孙辈放暑假，被送到你这里住了一个多月。走的时候晒黑了一圈，你也累瘦了一圈。'], [g >= 1 && g < 6, '孙辈学会走路了，一刻也离不了人。你跟在后面弯着腰，一天下来腰都直不起来。'],
      [true, '孙辈半夜发烧，子女第二天要上班，你在医院陪着输了三天液。'], [g >= 10, '孙辈长大了些，不用天天接送了。你反倒不习惯，下午三点多还是会抬头看一眼钟。'],
      [g <= 2, '孙辈会叫人了，第一个学会的是「爷爷」「奶奶」还是「外公」「外婆」，两家人争了好几天。'], [g >= 3 && g < 7, '孙辈幼儿园开家长会，子女走不开，是你去的。一屋子年轻爸妈，就你一个白头发。'],
      [g >= 7 && g < 13, '孙辈的作业要家长签字，你戴上老花镜看了半天，签了自己的名字。第二天老师在群里问，这是谁签的。']]);
  } },
  { id: 'phoneOld', a: [60, 85], once: 1, w: 1.5, run: () => { eff({ h: 2 }); return seedSay('phoneOld', ['去医院挂号，窗口全撤了，换成了一排刷脸的机器。你在机器前站了半天，脸怎么也对不准，最后是保安帮你弄好的。', '银行的柜台撤了一半，剩下的全是机器。你站在机器前，屏幕上的字一行一行往外跳，你还没看完，它就退回去了。', '家里的电视换了新的，遥控器上一个按钮都没有，得对着它说话。你说了三遍「新闻」，它给你放了一首歌。']); } }, // 这一代老人遇到的新东西：不是「学会了扫码付款」（2026 年出生的人，六十岁时那是小时候就会的）
  { id: 'oldFriend', a: [65, 105], gap: 5, max: 5, w: 2, c: () => S.done.palGone == null || S.age - S.done.palGone > 2, run: () => { eff({ so: -3, h: -4 }); return vary('oldFriend', ['以前的老邻居走了。搬走以后你们只在过年时通个电话，今年的电话，是他儿子接的。', '以前一起下棋的老张走了。公园的石桌边上，少了一个人。', '老同事打来电话，说又有一个人走了。你挂了电话，在窗前站了很久。', S.flags.oldLive === 'home' ? '隔壁屋的老李住进了医院，没再回来。他的床空了两天，又住进了新人。' : '常一起遛弯的老李住进了医院，没再出来。你去他家楼下站了一会儿。', '翻手机通讯录，好几个号码已经打不通了。你一个也没删。']); } },
  // 住院：老了以后隔几年一回，一生最多五回；第二回起写「又」，病因不重样
  { id: 'hosp', a: [65, 105], gap: 3, max: 5, w: 1.5, run: () => {
    eff({ hl: -3, money: -hospOop() });
    const r = vary('hospWhy', ['肺炎', '摔跤骨折', '心律不齐', '白内障手术', '胆结石', '腰椎间盘突出']), n = kidsAlive().length;
    if (evTimes('hosp') === 1) return `因为${r}住了一次院。` + seedSay('hosp1', ['', `住的是${hospital('old')}，${n ? '孩子跑前跑后办手续' : '手续是你自己一项一项跑下来的'}。`, '同病房的老人比你大几岁，每天跟你讲他年轻时候的事，你出院那天，他还没讲完。', '出院那天，你在医院门口站了一会儿，觉得外面的空气特别好闻。']);
    return vary('hosp', [`又住了一次院，这回是${r}。`, `因为${r}住院，在医院待了半个月，同病房的老人换了两拨。`, `${r}，又进了医院。${n >= 2 ? `孩子们轮流${kidsAlive().every(k => k.age >= 60) ? '' : '请假'}来陪床。` : n === 1 ? (kidsAlive()[0].age >= 60 ? `孩子自己也${'六七八九'[Math.min(3, Math.floor(kidsAlive()[0].age / 10) - 6)]}十多了，还是来陪床，晚上就睡在折叠椅上。` : '孩子请了假来陪床，晚上就睡在折叠椅上。') : '护工比你还熟悉这间病房。'}`, `因为${r}住了一次院。出院的时候，医生叮嘱你以后每三个月来复查一次。`]);
  } },
  // 养老金上调：钱照涨，时间线上写过五回就不再写。一个月多了多少照实算（这一回涨的 5%），城乡居民养老金是十几块，职工养老金是一两百
  { id: 'pensionUp', a: [63, 105], gap: 5, w: 1, c: () => S.job === 'retired', run: () => { S.pension *= 1.05; return evTimes('pensionUp') > 5 ? null : vary('pensionUp', ['养老金又涨了一点。', S.flags.oldLive === 'home' ? '养老院门口贴了张通知，说养老金又涨了。几个老人戴着老花镜，凑在跟前看了半天。' : `${rural() ? '村里' : '社区'}的群里说养老金涨了。你去银行查了查，每个月多了${penUpM()}块。`, `养老金涨了。老伙计们在${rural() ? '村口' : '楼下'}算了半天，谁涨得多谁涨得少。`, `养老金涨了一点。你没跟谁说，${(S.flags.grandkids || 0) > 0 ? '过年给孙辈的红包多包了一百' : S.flags.oldLive === 'home' ? '托护工去楼下买了一袋橘子，分给了隔壁几屋的老人' : '买菜的时候多买了一条鱼'}。`, `听说养老金又调了。你让${kidsAlive().length ? '孩子' : '社区的工作人员'}在手机上帮你查，数了两遍。`,
      S.fam.married && S.fam.partner?.alive ? `养老金涨了。${S.fam.partner.name}拿着计算器，把你们俩的加在一起算了一遍，说：「够买菜了。」` : '养老金涨了。你在挂历上那个月的格子里画了一个圈。',
      rural() && residPen() ? `村里的大喇叭说养老金涨了。几个老人蹲在村口算了半天，算出来一个月多了${penUpM()}块，笑着说「够买两斤肉」。` : '银行门口排队取钱的老人比平时多。你也排进去，取出来数了数，又存了回去。',
      `${S.loc.city}的新闻里说，养老金又涨了。你把那条新闻截了图，发给了${kidsAlive().length ? '孩子' : '老伙计'}，又在后面加了三个感叹号。`]); } },
  // ---------- 格子放在哪，就多遇到哪一类事（权重低，格子所在领域乘上 domK 才常见，见 EV_DOM 和 focus.ts） ----------
  // 格子放在哪一类上，这一类就常来：说法多备几种，一生最多五六回（max），用完了就不再来
  // 出差、陪客户：坐办公室的才有（老师、医生、护士不陪客户喝酒，见 NO_CLIENT）
  { id: 'workTrip', a: [22, 60], gap: 3, max: 5, w: 0.5, c: () => isWorking() && !SELF_JOB.has(S.job) && !blue() && !NO_CLIENT.has(S.job), run: () => { eff({ hl: -1, h: -1 }); return vary('workTrip', ['出差了半个月，在酒店里吃了十几顿外卖。', '跟着领导去外地谈项目，酒桌上替他挡了三杯酒。', evTimes('workTrip') === 1 ? '第一次一个人出差，在高铁上把方案改了三遍。' : '一个人去外地出差，在高铁上把方案改了三遍。', '在外地开了三天会，白天开会，晚上陪人吃饭，回到酒店倒头就睡。', '出差赶上航班延误，在机场坐了一夜，第二天直接去见了客户。', '出差住的酒店窗户对着一堵墙。你在房间里开了三天的视频会，走的时候才发现楼下就是一个公园。', '出差回来，给家里带了一盒当地的点心。在机场买的，比外面贵一倍，家里人说还没有楼下的好吃。']); } },
  // 同事、领导这两件：有单位的才有（SELF_JOB 不写）。说法按坐办公室的（office 里有工位、方案、报告、项目）、干体力活的、
  // 老师医生公务员分开（原来六十岁的公务员「项目拿了年度奖，奖杯摆在了工位上」，进城打零工的「和同事因为一个方案吵了起来」）
  { id: 'workClash', a: [22, 60], gap: 4, max: 5, w: 0.4, c: () => isWorking() && !SELF_JOB.has(S.job), run: () => {
    const desk = !blue(), priv = !!JOBS[S.job]?.priv;
    const x = varyIf('workClash', [[desk, '和同事因为一件事吵了起来，之后在电梯里遇到都不说话。'], [desk && !['teacher', 'doctor', 'nurse'].includes(S.job), '领导当着全组的面批评你的报告。你回到座位上，盯着屏幕看了很久。'],
      [desk, `被${complainer()}投诉了一次。你写了三页的情况说明，没人看。`], [blue(), '班长把出错的锅甩到了你头上，扣了你半个月的奖金。'], [blue(), '新来的组长看你不顺眼，最累的活都排给你。'],
      [priv, '你熬了几个晚上做的东西，被别人拿去汇报了。领导当着大家的面夸了他。'], [priv, '改了一个星期的方案，被一句「方向不对」全推翻了。'],
      [blue(), '和一起干活的工友为了谁多干谁少干吵了一架，之后吃饭都不坐一桌。'], [!priv && desk && !['doctor', 'nurse'].includes(S.job), '评先进的名额给了领导身边的人。你在会上鼓了掌，回到办公室把门关上了。'],
      // 医院、学校的说法（原来护士、老师也是「批评你的报告」「回到办公室把门关上」）
      [S.job === 'nurse', '护士长当着全科的面说你交班没交清楚。你回到护士站，低着头把记录又核了一遍。'],
      [S.job === 'doctor', '查房的时候，主任当着病人和家属的面说你的病历写得不清楚。你回到值班室，一个字一个字地改。'],
      [S.job === 'teacher', '校长在全校大会上点了你们班的名，说纪律最差。你回到办公室，把下一节班会课的教案重写了一遍。'],
      [S.job === 'doctor' || S.job === 'nurse', '评先进的名额给了主任身边的人。你在会上鼓了掌，下了会照样去病房。']]);
    if (!x) return null;
    eff({ h: -3, so: -1 }); return x;
  } },
  { id: 'workPraise', a: [22, 60], gap: 4, max: 5, w: 0.4, c: () => isWorking() && !SELF_JOB.has(S.job), run: () => {
    const priv = !!JOBS[S.job]?.priv, j = S.job;
    const x = varyIf('workPraise', [[priv, '你做的项目拿了年度奖。奖金不多，奖杯摆在了工位上。'], [S.age < 45, '新来的同事说，进来之前就听说过你。'], [true, '年终总结会上，领导拿你的事当了例子。'],
      [blue(), '车间里的老师傅当着大家的面说，你这活儿干得地道。'], [j === 'teacher', '带的班这次统考排了年级第一，校长在会上点了你的名。'], [j === 'doctor' || j === 'nurse', '一个出院的病人送来一面锦旗，挂在了科室的走廊上。'],
      [j === 'civil', '经手的一件事办得漂亮，局里发文通报表扬了一回。'], [['sales', 'engineer'].includes(j), '一个老客户点名要你来对接，领导在群里提了一句。'], [true, '带的新人第一次独立把事情做成了，跑来跟你说谢谢。'],
      [S.age >= 45, `年轻人有拿不准的事，都先来问你。${j === 'build' ? '工地上' : blue() ? '厂里' : '单位里'}都叫你「${S.surname ? '老' + S.surname : S.sex === 'M' ? '老大哥' : '老大姐'}」。`]]);
    if (!x) return null;
    eff({ h: 3, so: 1 }); return { t: x, k: 'good' };
  } },
  // 陪孩子：写作业要孩子上了学；中风以后行动不便的，不去当啦啦队、不放风筝；不上班的不用「请假」
  { id: 'famKid', a: [24, 60], gap: 3, max: 3, w: 0.5, c: () => kidAt(3, 12), run: () => {
    eff({ h: 3, so: 1 });
    const able = !S.flags.disabled;
    return varyIf('famKid', [[able, '周末带孩子去公园放风筝。线断了，风筝飞走了，孩子笑得比放起来还开心。'], [kidAt(7, 12), '陪孩子写作业到十点，一道题讲到第三遍，你自己先急了。'],
      [able && kidAt(6, 12), `孩子学校开运动会，你${isWorking() ? '请了假' : '早早'}去当啦啦队，嗓子喊哑了。`], [!able && kidAt(7, 12), '孩子放学回来，趴在你床边写作业，写完了念给你听。']]);
  } },
  // 对方是独生子女：Ta 爸妈老了，只有你们两个能照顾（你也是独生子女的，四个老人就靠你们俩）
  { id: 'inlawCare', a: [42, 66], once: 1, w: 1.2, c: () => S.fam.married && !!S.fam.partner?.alive && !!S.fam.partner.only && S.age - S.fam.partner.marriedAt >= 2, run: () => {
    const p = S.fam.partner, who = pick(['爸爸', '妈妈']), four = !S.fam.sibs.some(b => b.alive) && (S.fam.mom.alive || S.fam.dad.alive);
    eff({ h: -4, hl: -1, money: -placeInc() * 0.3 });
    const t = pick([
      `${p.name}的${who}住院了。${p.name}是独生子女，没有兄弟姐妹能搭把手，你们请了假两头跑，跑了一个多月。`,
      `半夜接到电话，${p.name}的${who}摔了一跤。${p.name}是独生子女，你们连夜开车赶回去，在医院陪了两个星期。`,
    ]);
    return { t: t + (four ? '你也是独生子女。四个老人，就你们两个。' : ''), k: 'bad' };
  } },
  // 回响：孩子结婚那年你帮了多少（kin.ts 的 KID_HELP），老了以后回来。帮得多的那个孩子更常来、生病时守着你；一分没帮的那个，心里一直有个疙瘩
  // 「当年」要隔几年才说得出口：结婚满五年以后（原来刚陪嫁了车，同一年就「车已经旧了」）
  { id: 'kidHelpBack', a: [66, 88], once: 1, w: 3, c: () => kidsAlive().some(k => helpBack(k)), run: () => {
    const k = kidsAlive().filter(helpBack).sort((x, y) => Math.abs(y.help) - Math.abs(x.help))[0];
    const ta = k.sex === 'M' ? '他' : '她';
    // 孩子在哪（abode.ts 的 whereKid）：你就住在 Ta 家的，没有「来接你去家里过年」「接过去住了一个冬天」「很少回来」；在国外的不开车来接
    const w = whereKid(k), home = w === 'with';
    if (k.help > 0) {
      eff({ h: 3 });
      const car = home ? `周末，${k.name}开着当年陪嫁的那辆车，拉你去郊外转了一圈。车已经旧了，${ta}一直没舍得换。`
        : w === 'far' ? `${k.name}开了一整天的车，从${kidCity(k)}回来接你去那边过年。开的还是当年陪嫁的那辆车，已经旧了，${ta}一直没舍得换。`
        : `${k.name}开着当年陪嫁的那辆车来接你去家里过年。车已经旧了，${ta}一直没舍得换。`;
      const hosp = `你住院那几天，${k.name}${w === 'abroad' ? `从${kidCity(k)}飞了回来` : '请了假'}，在病床边守了两个星期。护士说你家孩子真孝顺。`;
      if (k.hk !== 'house') return { t: vary('kidHelpCar', w === 'abroad' ? [hosp] : [hosp, car]), k: 'good' };
      return { t: vary('kidHelpGood', [`你住院那几天，${k.name}${w === 'abroad' ? `从${kidCity(k)}飞了回来` : '请了假'}，在病床边守了两个星期。护士说你家孩子真孝顺。当年那套婚房的首付，${ta}一直记着。`, home ? `你住的是${k.name}家朝南的那间屋，是孙辈腾出来的。${ta}说：「这房子当年也有你们的一份。」` : `${k.name}把你接过去住了一个冬天。孙辈的房间腾给了你，${ta}说：「这房子当年也有你们的一份。」`]), k: 'good' }; // 已经跟着孩子住的，不是「接过去住了一个冬天」
    }
    eff({ h: -3 });
    return { t: vary('kidHelpSore', [home ? `住在${k.name}家，一个屋檐下，${ta}一天也跟你说不上几句话。有一回喝多了，${ta}说起结婚那年，家里一分钱没帮上。` : `${k.name}很少回来，逢年过节打个电话，说两句就挂了。有一回喝多了，${ta}说起结婚那年，家里一分钱没帮上。`, `你生病住院，${k.name}来看了一次，坐了半个小时就走了。你想起${ta}结婚那年，你说的那句「房子你们自己想办法」。`]), k: 'bad' };
  } },
  { id: 'famParents', a: [28, 65], gap: 3, max: 5, w: 0.5, c: () => bothParents() && !S.flags.parDiv, run: () => { eff({ h: 2, so: 1 }); return vary('famParents', ['带爸妈去做了一次全面体检，排了一上午的队。爸爸一直说「花这个钱干什么」。', '周末陪妈妈去逛菜市场，她跟每个摊主都介绍「这是我孩子」。', '给爸妈换了一台大电视，遥控器教了三遍。', '过年给爸妈拍了一张合影，洗出来装了框。妈妈把它摆在了电视机旁边。', '带爸妈出去旅游了一趟。爸爸一路上嫌这嫌那，回来以后逢人就讲。', '爸妈结婚纪念日，你订了一家饭店。爸爸说浪费钱，吃完了又让服务员给他们俩拍了张照。', '帮爸妈把老房子的卫生间改成了防滑的，装了扶手。妈妈说：「我们还没老到那个份上。」', `给爸妈买了两张${S.home.city}到海边的车票。妈妈第一次看见海，站在沙滩上，半天没说话。`]); } },
  { id: 'famHome', a: [24, 85], gap: 4, max: 5, w: 0.4, c: () => S.fam.married && !!S.fam.partner && S.fam.partner.alive, run: () => {
    const p = S.fam.partner, tp = p.sex === 'M' ? '他' : '她'; eff({ h: 3 }); p.love = clamp((p.love ?? 63) + 3, 0, 100);
    return vary('famHome', [kidsAlive().some(k => withMe(k)) ? '一家人难得在家吃了一顿晚饭，谁都没看手机。' : `难得和${p.name}都在家，两个人做了一桌菜，谁都没看手机。`, `结婚纪念日，你和${p.name}回到了第一次约会的那家店。店还在，老板换了。`, `周末和${p.name}把家里大扫除了一遍，翻出了结婚时的照片，看了一下午。`,
      `难得都休息，和${p.name}去看了一场电影。散场出来才想起来，上一次两个人一起看电影已经是好几年前了。`, p.city === S.loc.city ? `${p.name}病了几天，你在家照顾。病好了，${tp}说这几天你熬的粥比外面的好喝。` : `${p.name}病了几天，你请了假赶过去。病好了，${tp}说这几天你熬的粥比外面的好喝。`,
      `${p.name}过生日，你偷偷学了一道${tp}老家的菜，做咸了。${tp}吃了两碗饭，说正好。`, `周末下雨，哪儿也没去。你和${p.name}一人一头窝在沙发上，各看各的书，一下午没说几句话，却觉得很好。`]);
  } },
  { id: 'halfMara', a: [20, 60], once: 1, w: () => planOf('gym') === 'gym' ? 0.5 : 0.08, c: () => !rural() && !blue() && S.st.hl >= 55, run: () => { eff({ hl: 2, h: 4 }); return { t: pick(['跑完了人生第一个半程马拉松。到终点的时候，腿已经不是自己的了。', `报名了${S.loc.city}的马拉松，跑的是半程。最后三公里是走完的，到了终点，一个不认识的人递给你一瓶水。`, '跟着同事报了一个半马，练了两个月。跑完那天，你把奖牌挂在了床头。']), k: 'good' }; } },
  // 健身：只在健身计划开着时发生（plans/health.ts）
  { id: 'keepFit', a: [18, 75], gap: 4, max: 5, w: 0.4, c: () => planOf('gym') === 'gym', run: () => { eff({ hl: 2, h: 1 }); return vary('keepFit', ['办的健身卡，这次居然坚持了一整年。', '每天晚饭后绕着小区走一万步，保安都认识你了。', '体检的时候，几项指标都比去年好了。', '健身房里的教练换了三拨，你还在。', '爬楼梯一口气上了六楼，到了才发现自己没怎么喘。']); } },
  // 七十岁以后换一套说法：「坐三个小时的车去另一座城市看展」是年轻时候的事。
  // 写的是这一生具体的那个爱好（hobby.ts）：原来从头到尾是「自己的爱好」「相关的东西」，不说是什么
  { id: 'hobbyDeep', a: [16, 85], gap: 5, max: 6, w: 0.4, run: () => {
    eff({ h: 3 }); const h = hobby(), corner = S.flags.oldLive === 'home' ? '床头的柜子' : '一个屋角';
    if (S.age >= 70) return vary('hobbyOld', h.old.map(t => t.replace('{corner}', corner)));
    const who = S.fam.married || kidsAlive().length ? '家里人' : '来串门的朋友';
    // 瞒着家里人买东西，要有家里人：结了婚的、和爸妈住的、还在家里读书的；寄到哪儿看在干什么
    const hide = !!h.buy && (S.fam.married && !!S.fam.partner?.alive || !S.indep), to = unitJob() ? '单位' : S.school ? '学校门口的快递站' : '小区外面的驿站';
    return varyOk('hobbyDeep', [`周末都泡在${h.n}上，${h.wk}。`, h.group, h.win, h.learn, [!!h.room, (h.room || '').replace('{who}', who)], h.far,
      `${h.n}认识的朋友，比在别处认识的加起来都多。`, h.show(S.loc.city), [hide, `${h.buy}花的钱，你不敢让家里人知道，快递都寄到了${to}。`]]);
  } },
  // 六十岁以后换一套说法：「陪失恋的朋友喝到凌晨三点」「朋友的孩子满月」是年轻时候的事；当伴郎伴娘要等朋友到了结婚的年纪（原来十六岁就当伴郎）
  { id: 'friendsNight', a: [16, 80], gap: 4, max: 6, w: 0.4, run: () => { eff({ so: 2, h: 2, hl: -1 }); if (S.age >= 60) return vary('friendsOld', ['几个老伙计在楼下的小饭馆喝了两杯，说的都是年轻时候的事。', '老朋友的孙子结婚，一桌人里只有你还记得他爷爷当年追女孩的糗事。', '半夜接到老朋友的电话，说睡不着，想找人说说话。你们一直聊到天快亮。', '老朋友过七十大寿，你提着一箱酒去了。一桌人比谁吃的药多，比完了哈哈大笑。', '几个老同学约着去水库钓鱼，一条也没钓着。回来的路上都说，下回还来。', '老朋友住了院，你去看他。两个人在病房里下了一盘棋，护士进来赶了三回。']); return varyOk('friendsNight', ['和几个朋友吃火锅吃到半夜，聊的都是十年前的事。', '朋友失恋了，你陪着喝到凌晨三点。', '几个朋友组了个周末爬山的群，坚持了两个月就散了。', '老朋友搬去了外地，走之前一伙人在烧烤摊坐到天亮。', [S.age >= 24, '朋友的孩子满月，一桌人里只有你还记得他当年追女孩的糗事。'], '半夜接到朋友的电话，说想找人说说话。你们在路边坐到天快亮。', '一个老朋友过生日，几个人挤在他家里，喝着喝着就聊到了各自的爸妈。', `几个朋友在${S.loc.city}的老街上找到一家开了二十年的小馆子，吃完说好，以后每年都来。`, [S.age >= 22 && S.age <= 45 && S.yc?.best == null, `朋友结婚，请你当${S.sex === 'M' ? '伴郎' : '伴娘'}。堵门、敬酒、抢捧花，一天下来，你比新人还累。`]]); } },
  // ---------- 少见的大事：一辈子碰上的人不多，碰上了就是人生大事（权重是估计，一生里各约百分之一到几） ----------
  // 一生只该轮到少数人的事（中彩票、救人、走红、车祸、同学成了明星）：权重定在一生里遇到的约 2%、4%、4%、4%、8%（npm run calib -- tags 的「时刻」）。
  // 原来 0.02–0.05，算上季节（mo）和领域的加成，三到五成的人生都会遇到，小传里写出来也不稀奇了。
  // 视频火了、车祸后来又压到四个百分点上下（原来实测各一成半，六局里就有两局）；碰上了的也不是同一件事：几种完全不同的版本，按处境挑，回响跟着版本写
  { id: 'lottery', big: 1, a: [25, 75], once: 1, w: 0.002, run: () => { const x = Math.round(placeInc() * ri(3, 8) / 1e3) * 1e3; eff({ money: x, h: 8 }); return { t: `随手买的彩票中了二等奖，税后到手${wan(x)}。你把彩票复印了一份，原件锁进了抽屉，好几天没睡好觉。`, k: 'good' }; } },
  { id: 'hero', big: 1, a: [16, 65], once: 1, mo: [6, 7, 8], w: 0.0036, run: () => { eff({ so: 8, h: 6, hl: -2 }); return { t: `在河边跳下去，救起了一个落水的孩子。本地新闻播了你的名字，${isWorking() ? '单位给你发了一面锦旗' : '居委会给你送了一面锦旗'}。孩子的家长每年过年都来看你。`, k: 'good' }; } },
  { id: 'viral', big: 1, a: [18, 55], once: 1, w: 0.0025, run: () => {
    eff({ h: 5, so: 4 });
    const k = S.flags.viralK = seedPick('viralK', [['clip', 1], ['work', isWorking() ? 1 : 0], ['help', 1], ['square', S.age >= 40 ? 1.2 : 0]]);
    if (k === 'work') return { t: `上班时被同事拍下的一段视频火了：${blue() ? '你在流水线上一边干活一边哼歌' : '你在工位上对着电脑叹了一口长气'}，被人配上字幕，转了几十万次。单位里的人见了你都学那一下。一个月以后，就没人提了。`, k: 'good' };
    if (k === 'help') return { t: '在路边扶起一个摔倒的老人，被路过的人拍了下来。视频火了，评论区里有人说你是好人，也有人说是摆拍。你一条也没回。过了一个月，就没人记得了。', k: 'good' };
    if (k === 'square') return { t: `在${S.loc.city}的广场上跳舞的视频火了，一夜之间几十万人看过。${kidsAlive().some(x => x.age >= 18) ? '孩子打电话来，说同事都在转。' : '老同学都发来链接问是不是你。'}你嘴上说丢人，偷偷看了好几遍。`, k: 'good' };
    return { t: `随手拍的一段视频火了，一夜之间涨了二十多万粉丝，评论区里全是陌生人。一个月以后，热度就过去了，你还是你。`, k: 'good' };
  } },
  { id: 'crash', big: 1, a: [18, 80], once: 1, w: 0.002, run: () => {
    eff({ hl: -18, h: -8, money: -placeInc() * 0.3 });
    const k = S.flags.crashK = seedPick('crashK', [['red', 1], ['ebike', S.age <= 70 ? 1 : 0], ['bus', 1]]);
    if (k === 'ebike') return { t: '骑电动车下班的路上，被一辆拐弯的货车刮倒，锁骨断了，在医院住了两个月。那辆电动车，你后来再也没骑过。', k: 'bad' };
    if (k === 'bus') return { t: `坐大巴回${S.home.city}，高速上追了尾。你被卡在两排座位中间，腰伤了，在床上躺了三个月才下地。`, k: 'bad' };
    return { t: `过马路的时候被一辆闯红灯的车撞了，在医院躺了三个月。出院那天，你走得很慢，觉得外面的阳光特别刺眼。`, k: 'bad' };
  } },
  // 少见的大事过了几年还会被提起（AGENTS.md「回响」）：救起的孩子长大了、中过奖的名声、火过的视频、车祸留下的腿疼
  { id: 'heroBack', a: [26, 90], once: 1, w: 4, c: () => S.done.hero != null && S.age - S.done.hero >= 10, run: () => {
    const t = ri(0, 1) ? '他' : '她'; eff({ h: 5, so: 2 });
    return { t: `当年你从河里救上来的那个孩子考上了大学。${t}拿着录取通知书来家里，给你鞠了一躬。你都快认不出来了，那年${t}才那么一点高。`, k: 'good' };
  } },
  { id: 'lotteryBack', a: [28, 90], once: 1, w: 3, c: () => S.done.lottery != null && S.age - S.done.lottery >= 3, run: () => {
    eff({ so: -2 });
    return '中彩票那件事，亲戚们到现在还会提起。谁家要借钱，第一个电话都打给你。';
  } },
  { id: 'viralBack', a: [24, 80], once: 1, w: 3, c: () => S.done.viral != null && S.age - S.done.viral >= 6, run: () => {
    eff({ h: 2 });
    const k = S.flags.viralK;
    if (k === 'work') return '那段在单位里火过的视频，现在还有新来的同事翻出来学。你装作没听见，心里有点得意。';
    if (k === 'help') return '当年被你扶起来的那个老人，家里人辗转找到了你，拎着一箱牛奶上门道谢。老人前年走了，走之前还念叨着要谢谢你。';
    if (k === 'square') return '广场上一起跳舞的老伙伴，到现在还管你叫「网红」。你说早过气了，跳舞的时候，站的还是最前排。';
    return '有人在网上翻出了你当年火过的那段视频，配上字幕又转了一圈。你点开看了看，那时候的自己真年轻。';
  } },
  { id: 'crashBack', a: [20, 100], once: 1, w: 3, c: () => S.done.crash != null && S.age - S.done.crash >= 2, run: () => {
    eff({ hl: -1 });
    const k = S.flags.crashK;
    if (k === 'ebike') return '锁骨里的那块钢板一直没取。每回过安检，机器都要响一声，你已经习惯了跟人解释。';
    if (k === 'bus') return '腰上的老伤一到变天就犯，弯腰捡个东西都得扶着墙。坐车的时候，你总是第一个系上安全带。';
    return '每到阴雨天，当年被车撞过的那条腿就隐隐作痛。过马路的时候，你总要左右看两遍。';
  } },
  { id: 'star', a: [25, 60], once: 1, w: 0.009, c: () => S.edu >= 1, run: () => { eff({ h: 2 }); return `电视上出现了一张熟悉的脸：初中坐在你后排的那个同学，现在成了演员。你跟身边的人说「我认识他」，没人信。`; } },
  // ---------- 回响：前面出现过的人和选择（content/echoes.ts） ----------
  ...ECHO_EVENTS,
  ...LATE_EVENTS, // 晚年的回响（content/late.ts）
  ...KID_ECHOES, // 童年抉择的回响（content/kid.ts）
  ...KIDS_EVENTS, // 当了父母那一段的回响（content/kids.ts）
  ...MID_EVENTS, // 人到中年那几个岔路口的回响（content/mid.ts）
  ...ORIGIN_EVENTS, ...TONGUE_EVENTS, // 这片地方、这个民族才有的事，家乡话的回响（content/origin.ts）
  ...DEMOL_EVENTS, // 拆迁以后几十年的回响（demol.ts）
  ...BACKING_EVENTS, // 家里兜底的那几条路，后来的回响（content/backing.ts）
  ...MAJOR_EVENTS, // 学了不喜欢的专业，后来的回响（content/major.ts）
  ...STRAIN_EVENTS, // 日子的波折：意外的大开销、工资降了（content/strain.ts）
  ...CAMPUS_EVENTS, // 大学那几年：军训、室友和后来的回响、社团、挂科、实习、毕业季（content/campus.ts）
];
/** 想起从前的那些事（回响）：得了认知症以后不再来（health.ts 的认知症那几年；原来九十五岁、走前两年还清清楚楚地想起小时候的红绳）。
 *  模块加载时这几个数组可能还没好（和 schedule.ts 互相引用），第一次用到时再建 */
let RECALL: Set<string> | null = null;
export const recall = (id: string) => (RECALL ||= new Set([...ECHO_EVENTS, ...LATE_EVENTS, ...KID_ECHOES, ...MID_EVENTS, ...TONGUE_EVENTS, ...DEMOL_EVENTS, ...BACKING_EVENTS, ...MAJOR_EVENTS].map(e => e.id))).has(id);
// 坐办公室的工作：出差、饭局、领导、客户、方案、工位。务农、打工、开店、跑外卖的没有这些（原来回老家种地以后照样「项目拿了年度奖」「被客户投诉」）
function office() { return isWorking() && !JOBS[S.job].blue; }
// 过年的状态事件每个月（1 月、2 月）的概率
const LB_SPRING_PM = 0.18, URGE_PM = 0.5, SPRING_PM = 0.25;
// 农忙的活（按老家所在的地方、公历月份）。原来不分南北：河南的孩子摘茶叶，青海的孩子插秧
const FARM_NORTH = new Set(['HE', 'SX', 'NM', 'LN', 'JL', 'HL', 'SD', 'HA', 'SN', 'GS', 'NX', 'XJ', 'BJ', 'TJ']);
const FARM_HIGH = new Set(['QH', 'XZ']);
const FARM_TEA = new Set(['ZJ', 'FJ', 'AH', 'JX', 'HN', 'HB', 'GZ', 'YN', 'SC', 'CQ', 'GX']);
const FARM_CHILI = new Set(['HN', 'GZ', 'SC', 'CQ', 'JX', 'YN', 'HB']);
const FARM_CORN = new Set(['GZ', 'YN', 'SC', 'CQ', 'GX']); // 西南的山地也种玉米
const FARM_WORK = {
  north: { 5: ['收麦子'], 6: ['收麦子'], 9: ['掰玉米'], 10: ['掰玉米', '种麦子'] },
  high: { 4: ['种青稞'], 5: ['种土豆'], 8: ['收青稞'], 9: ['收青稞', '挖土豆'], 10: ['挖土豆'] },
  south: { 4: ['插秧'], 5: ['插秧'], 6: ['插秧'], 9: ['收稻子'], 10: ['收稻子'] },
};
function farmWork(): string[] {
  const p = S.home.p, m = calMonth();
  if (FARM_HIGH.has(p)) return FARM_WORK.high[m] || [];
  if (FARM_NORTH.has(p)) return FARM_WORK.north[m] || [];
  const w = [...(FARM_WORK.south[m] || [])];
  if (FARM_TEA.has(p) && (m === 3 || m === 4)) w.push('摘茶叶');
  if (FARM_CHILI.has(p) && (m === 8 || m === 9)) w.push('摘辣椒');
  if (FARM_CORN.has(p) && (m === 8 || m === 9)) w.push('掰玉米');
  return w;
}
const taOf = (sex: string) => sex === 'M' ? '他' : '她';
// 旅游放的是哪个假（按公历月份）
const HOLIDAY = { 1: '春节假期', 2: '春节假期', 3: '请了几天年假', 4: '五一假期', 5: '五一假期', 6: '端午假期', 7: '夏天请了年假', 8: '夏天请了年假', 9: '国庆假期', 10: '国庆假期', 11: '请了几天年假', 12: '元旦假期' };
/** 结婚那年帮得多、或者一分没帮的孩子，结婚满五年了（kidHelpBack） */
const helpBack = (k: Kid) => !!k.married && !!k.help && Math.abs(k.help) >= 6 && S.age - (k.wedA ?? 0) >= 5;
/** 一起玩、会吵架的兄弟姐妹：在世，3–20 岁 */
const sibPals = () => sibsAlive().filter(s => s.age >= 3 && s.age <= 20);

export const EVMAP = {};
// 事件属于哪个领域：格子放在这个领域上，这类事更容易抽到（focus.ts 的 domK），好事坏事一起多
export const EV_DOM: Record<string, string> = {
  homework: 'study', olympiad: 'study', cadre: 'study', essay: 'study', cet: 'study', nosleep: 'study', myopia: 'study',
  workTrip: 'work', workClash: 'work', workPraise: 'work', famKid: 'family', famParents: 'family', inlawCare: 'family', exWed: 'love', exMeet: 'love', exAgain: 'love', missedNews: 'love', famHome: 'family',
  halfMara: 'health', keepFit: 'health', hobbyDeep: 'leisure', friendsNight: 'social',
  game: 'leisure', pet: 'leisure', snack: 'leisure', campSummer: 'leisure', river: 'leisure', travel: 'leisure', dance: 'leisure', phoneOld: 'leisure', viral: 'leisure',
  bestie: 'social', fightKid: 'social', dorm: 'social', reunion: 'social', redEnv: 'social', newYearShow: 'social', oldFriend: 'social', palMid: 'social', crushMeet: 'social', bulliedMeet: 'social', star: 'social',
  sportsDay: 'health', peTest: 'health', checkup: 'health', quitSmoke: 'health',
  overtime: 'work', promo: 'work', drink: 'work', factoryLine: 'work', buildSite: 'work', riderRain: 'work', parttime: 'work', palCall: 'work',
  crush: 'love', dateTrip: 'love', dateFight: 'love',
  visitHome: 'family', kidSchool: 'family', grandcare: 'family', sibWed: 'family', echoLego: 'family', echoLb: 'family',
  ycDeskToast: 'social', ycDeskKid: 'family', ycJobBack: 'work', ycBestBaby: 'social', ycKinKid: 'family', ycLessonBack: 'family', ycWinterBack: 'family', // 「今年」的牌的回响（content/yearcards.ts）
};
Object.assign(EV_DOM, LATE_DOM);
Object.assign(EV_DOM, KID_DOM);
Object.assign(EV_DOM, KIDS_DOM, ORIGIN_DOM, DEMOL_DOM, BACKING_DOM, MID_DOM, MAJOR_DOM, CAMPUS_DOM);
EVENTS.forEach(e => { EVMAP[e.id] = e; });
