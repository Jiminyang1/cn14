// 人到中年：四十到六十岁的三个岔路口，和它们几年、十几年以后的回响（见 AGENTS.md「少而重的选择」「回响」）。
// 原来活得长的人，四十岁以后到退休几乎没有一个弹窗：孩子大了、工作定了，日子只剩日常片段。这里放三个一生只问一次的决定，
// 每一个都按处境出现，代价写在选项下面，后果过几年、十几年才回来：
// · 孩子去哪儿读大学（kidcollege）：老大考上大学的那个暑假。就在近处读 / 去不远的省城、邻省 / 去很远的地方 / 家里拿得出的，送出国。
//   钱（一年多花多少）、孩子以后离你多远。弟弟妹妹考上大学不再问（quiet），按处境自动定。自动的人生不再永远留在身边：
//   看孩子的分数、想不想往外走（种子定）、和你亲不亲、家里拿不拿得出钱（grown.ts 的 colPull、colDef）。
//   毕业以后落在哪座城市、长大以后走哪条路，在 grown.ts（Kid.city、Kid.dist、Kid.ln）；
// · 换一行？（midjob）：四十出头到五十多，手上的活越来越难。学一门手艺、考个证换一行 / 拿出积蓄开个小店 / 守着现在的工作。
//   考没考下来一年以后知道，店开得怎么样两三年以后知道，十几年以后还会被提起；
// · 体检报告（midhealth）：四十七到五十九岁，体检查出了毛病。少干点、少挣点 / 把身体当回事（健身、每年体检、戒烟）/ 开点药，照旧。
//   几年以后复查，真生了大病的那一年，当年那张报告会被翻出来。
// 回老家照顾爸妈不在这里：人在外地、爸妈老了是「回老家？」（homeback），爸妈病倒了是「爸妈病了」（parentcare），都在 decisions.ts。
// 自动的人生按处境定（不抽签）：家里的钱、孩子还小不小、房贷、干的是什么活、性格（和 kids.ts 一样用 pickBy）。
// 抉择由 decisions.ts 并进 DEC，每个月开始时由 midMonth 结算到期的事、由 midDecisions 判定这个月该问哪一个；回响由 events.ts 并进 EVENTS。
import type { Kid } from '../types';
import { S } from '../state';
import { chance, ri, wpick } from '../rng';
import { eff } from '../stats';
import { wan } from '../format';
import { evTimes, log, major, noteMoney, seedFresh, seedSay, vary, type SayOpt } from '../journal';
import { nowM } from '../calendar';
import { calMonth, perMonth } from '../monthly';
import { kidsAlive } from '../family';
import { kidClose } from '../actions';
import { PBY } from '../data';
import { placeInc } from '../place';
import { JOBS, hire, isWorking, quitJob, raise, retireAge } from '../career';
import { liquidBalance, changeMoney } from '../accounts';
import { loanBal } from '../housing';
import { marryKid } from '../kin';
import { UNI_YEARS, uniFee } from '../finance';
import { pz } from '../personality';
import { PLANS } from '../plans';
import { GROWN_DEC, GROWN_DOM, GROWN_EVENTS, abroadOf, colDef, colPull, farCity, grownDecisions, grownMonth, midCity, mjOf, nearCity } from './grown';
import { whereKid, kidCity, kidWhereW } from '../abode';
import { mjKid } from './major';

declare module '../types' {
  interface Kid {
    go?: 'near' | 'mid' | 'far' | 'abroad';    // 去哪儿读的大学（抉择 kidcollege）：近处 / 不远（省城、邻近几省）/ 很远 / 国外
    gc?: string;                               // 读书的那座城市（国外的是城市名）
    gl?: string;                               // 出国读书的：哪个国家
    ent?: number;                              // 哪个月开学（nowM）
    goOff?: number;                            // 开学那天写过了
    goW?: number;                              // 孩子想往外走，留在了近处（志愿表的回响）
    goFee?: { y: number; until: number };      // 比在本省读多花的钱：每年 9 月交，交到出生后第几个月（你的 nowM）
    abroad?: number;                           // 人在国外：出国读书还没回来，或者毕业以后留在了那边（grown.ts 的 settle）
  }
  interface Life { mid?: Mid }
}
interface Mid {
  /** 孩子去哪儿读大学：头一回问的是哪个孩子、选了什么、你几岁（弟弟妹妹的不再问；每个孩子去了哪儿记在 Kid.go、Kid.gc） */
  col?: { k: string; at: number; kid: string };
  /** 换一行？：选了什么、几岁、原来做什么、学的是什么（learn）、店的本钱（shop）、到哪个月见分晓、结果 */
  job?: { k: 'learn' | 'shop' | 'stay'; at: number; from: string; what: string; to?: string; p?: number; cap?: number; due?: number; res?: 'ok' | 'fail' | 'boom' | 'meh' | 'bust' };
  /** 体检报告：选了什么、几岁、查出了什么 */
  hc?: { k: 'slow' | 'fix' | 'keep'; at: number; what: string; quit?: number };
}
const M = () => (S.mid ||= {});
const once = (id: string) => S.done['dec_' + id] == null;
const doneAge = (id: string) => S.done['dec_' + id];
const ta = (k: { sex: string }) => k.sex === 'M' ? '他' : '她';
const r1000 = (x: number) => Math.round(x / 1e3) * 1e3;
const pt = () => S.fam.married && S.fam.partner?.alive ? S.fam.partner : null;
const minors = () => kidsAlive().some(k => !k.ex && k.age < 18);
function pickBy(sc: Record<string, number>) { let best = '', v = -Infinity; for (const k in sc) if (sc[k] > v) { v = sc[k]; best = k; } return best; }
/** 按处境定下的那一项权重为 1，别的为 0：自动抉择（无界面、勾了自动、超时）就选它，不抽签 */
const byDef = (ch: any[], sc: Record<string, number>) => {
  const def = pickBy(Object.fromEntries(ch.filter(c => !c.off).map(c => [c.k, sc[c.k] ?? -9])));
  for (const c of ch) c.w = c.k === def ? 1 : 0;
  return ch;
};
// 这一年里有没有排过别的大抉择：两个中年的岔路口不挤在一年里，也不和裁员、婚姻、爸妈病了、分家挤在一起
const BUSY = ['kidcollege', 'midjob', 'midhealth', 'homeback', 'crisis', 'split', 'heritage', 'parentcare', 'layofflist', 'kidmoney', 'kidback', 'kididle'];
const calm = () => BUSY.every(id => nowM() - (S.decAt?.[id] ?? -Infinity) >= 12);
// 每年概率 p，按月换算（和 decisions.ts 的 yearly 一样：同一个年龄年里最多一次）
const PM = new Map<number, number>();
const yearly = (id: string, p: number) => {
  if (doneAge(id) === S.age) return false;
  let q = PM.get(p); if (q == null) PM.set(p, q = perMonth(p));
  return chance(q);
};

// ===== 孩子去哪儿读大学 =====
// 外地、国外的城市按这一生的种子挑（grown.ts 的 midCity、farCity、abroadOf，不耗随机数）
// 出国读本科一年的学费加生活费（英、澳、加、美大致 25–45 万，估计取 30 万）
const ABROAD_Y = 300000;
/** 这个孩子今年考上了大学、还没定去哪儿读：年纪最大的那个（离婚判给对方的不算；复读过的晚一岁） */
const freshKid = () => kidsAlive().filter(k => !k.ex && k.age <= (k.rt ? 20 : 19) && k.uni == null && !k.go && !!k.path && (k.path.includes('本科') || k.path.includes('大专')))
  .sort((a, b) => a.bornM - b.bornM)[0];
const lvOf = (k: Kid) => k.path.includes('本科') ? '本科' : '大专';
const we = () => pt() ? '你们' : '你';
/** 一句话按种子挑，同一局里另一个孩子写过的不再用（和 grown.ts 的 sayK 一样） */
const sayK = (key: string, k: Kid, xs: SayOpt[]) => seedFresh('gw.' + key, xs) || seedSay('gw.' + key + '.' + k.name, xs);

// ===== 换一行？ =====
// 按干的是什么活分几类：为什么是现在、学什么、开什么店、守着是什么样子。to：学成了换成哪一行（没有的就是同一行里涨一截）
interface JobWay { why: string; learn: string; what: string; to?: string; p: number; shop: string; stay: string; own?: string }
function jobWay(): JobWay | null {
  const j = S.job, a = S.age;
  if (j === 'farmer') return { why: `地里忙一年，刨去种子化肥，剩不下几个钱。村里年轻人都走了，你今年${a}岁。`, learn: '去考个挖掘机证，跟着工程队干', what: '挖掘机', to: 'skilled', p: 0.6, shop: '在镇上开个小超市', stay: '接着种地' };
  if (j === 'factory' || j === 'migrant') return { why: seedSay('mjF', ['厂里新上了一批机器人，线上用的人少了一半。车间主任说，四十五岁以上的明年不一定续签。', `流水线上的年轻人越来越多，你是那一排里年纪最大的。夜班熬一宿，要缓两天。`]), learn: '去考个电工证，当技术工人', what: '电工证', to: 'skilled', p: 0.6, shop: '和老乡合伙开个小饭馆', stay: '能干一天是一天' };
  if (j === 'build') return { why: '工地上的活越来越难接，包工头的钱拖了大半年才结。你的腰也不如从前了。', learn: '去考个焊工证，进厂当技术工人', what: '焊工证', to: 'skilled', p: 0.6, shop: '回镇上开个建材店', stay: '跟着包工头接着干' };
  if (j === 'rider' || j === 'driver') return { why: `${j === 'rider' ? '送了这些年外卖' : '开了这些年网约车'}，膝盖一到阴天就疼。平台的单价又降了。`, learn: '去学修车，学门手艺', what: '汽修', to: 'skilled', p: 0.6, shop: '盘个小店，自己当老板', stay: `接着${j === 'rider' ? '送' : '跑'}` };
  if (j === 'skilled') return { why: '厂里来了几个年轻的技术员，会编程。你会的那些，机器慢慢也会了。', learn: '去学数控编程，考个技师证', what: '技师证', p: 0.6, shop: '出去单干，开个维修铺', stay: '守着现在的岗位' };
  if (j === 'sales' || j === 'clerk') return { why: seedSay('mjO', ['部门新来的领导比你小十二岁。你在这个岗位上，工资好几年没动过了。', '公司又在「优化」，名单一轮一轮地传。你在这个岗位上，工资好几年没动过了。']), learn: '晚上去考个中级会计师，换个岗位', what: '中级会计师', p: 0.45, shop: '辞职，和朋友合伙开个店', stay: '守着这份工作，熬到退休' };
  if (j === 'tech') return { why: '组里的人一茬一茬地换，你是年纪最大的那个。每次开会，你都觉得自己说的话没人在听。', learn: '考教师资格证，去中学教信息技术', what: '教师资格证', to: 'teacher', p: 0.6, shop: '和以前的同事合伙开个工作室', own: 'boss', stay: '接着写代码，能写一天是一天' };
  if (j === 'engineer') return { why: '项目一个接一个，出差一年两百天。你在这个位置上，好几年没往上动过了。', learn: '考个注册工程师', what: '注册工程师', p: 0.4, shop: '辞职，自己出来接项目', own: 'boss', stay: '守着现在的单位' };
  return null; // 教师、医生、护士、公务员守着铁饭碗；个体户、小老板本来就是自己干
}
/** 开店的本钱：当地一年多的收入（估计） */
const shopCap = () => r1000(placeInc() * 1.2);

// ===== 体检报告 =====
// 查出了什么：看处境，不耗随机数（抽烟的是肺上的结节，干重活、熬夜的是心脏和血压，别的是三高）
function finding(): string {
  const J = JOBS[S.job];
  if (S.flags.smoke) return '肺上有一个八毫米的结节，医生让半年以后再拍一次片子';
  if (S.job === 'tech' || (J?.hl ?? 0) <= -2) return '血压一百六，心电图上有一段不太对';
  return '血糖、血脂都偏高，还有中度脂肪肝';
}
const finding0 = (w: string) => w.startsWith('肺') ? '肺上那个结节' : w.startsWith('血压') ? '血压' : '血糖、血脂';
/** 复查的结果：结节说「长没长」，血压、血糖说「降没降」 */
const better = (w: string) => w.startsWith('肺') ? '肺上那个结节没再长，医生说可以一年查一次了' : `${finding0(w)}降下来了`;
// 结节长大了要接着写完：增强CT做了没有、结果怎样（原来停在「下个月就去做增强CT」，之后再没下文）
const worse = (w: string) => w.startsWith('肺') ? '肺上那个结节比上回大了一圈' : `${finding0(w)}比上回又高了，报告上的箭头多了两个`;
const worseThen = (w: string) => w.startsWith('肺') ? '增强CT做完，等结果的那三天，你一根烟也没抽。结果出来，医生说还不像坏东西，让你半年以后再来。' : '';
/** 体检查出了什么，说成时间线上的半句：选完以后那一条要先说查出了什么（原来只在弹窗里写，时间线上几年以后突然冒出「肺上那个结节没再长」） */
const found = (w: string) => `体检查出来，${w.replace(/，医生让.*$/, '')}`;
/** 健身、每年体检合起来一个月多少钱（和行动里那两项一样算） */
const fixMo = () => {
  const g = PLANS.gym?.opts.find(o => o.k === 'gym')?.monthly?.() || 0, c = PLANS.checkup?.opts.find(o => o.k === 'yearly')?.monthly?.() || 0;
  return g + c;
};

// ===== 每个月开始时（decisions.ts 的 monthDecisions 最先调用） =====
/** 结算到期的事：孩子长大以后的那条线（grown.ts）、孩子开学、多交的学费、在国外的孩子在那边结婚、考没考下来、店开得怎么样、少干点的那几年 */
export function midMonth() {
  grownMonth();
  const now = nowM(), cm = calMonth();
  // 留在国外的孩子在那边结婚：不问婚房陪嫁（kidhome 问的是这座城市的房子），飞过去参加婚礼
  for (const k of kidsAlive()) if (k.abroad && k.wed === 1) {
    const x = r1000(placeInc() * 0.3);
    marryKid(k, x, 0);
    log(sayK('kcWedA', k, [`${k.name}在${k.city}结婚了，对方是在那边认识的。婚礼${pt() ? '你们' : '你'}是飞过去参加的：在一块草坪上，没有酒席，也没有人闹洞房。你包的红包，${ta(k)}说那边不兴这个，还是收下了。`,
      `${k.name}在${k.city}结婚了。${pt() ? '你们' : '你'}办了签证飞过去，在一间小教堂里坐了半个钟头。回来的飞机上，你翻着手机里的照片，一张也舍不得删。`,
      `${k.name}发来视频，说领证了，对方是同一个实验室的。婚礼说等回国再补办，后来也没补办。`]), 'good');
  }
  // 开学那天、比在本省读多花的钱（在本省读的那一份 finance.ts 的 uniMonth 照常交）
  if (cm === 9) for (const k of kidsAlive()) if (k.go && k.ent != null) {
    if (!k.goOff && now >= k.ent) { k.goOff = 1; log(colOff(k), 'ev'); }
    if (k.goFee && now < k.goFee.until) { changeMoney(-k.goFee.y); noteMoney(`${k.name}${k.go === 'abroad' ? '在国外' : '在外地'}读书多花的钱`, -k.goFee.y); }
  }
  const G = S.mid; if (!G) return;
  const J = G.job;
  if (J && J.due != null && now >= J.due && !J.res) jobDue(J);
  // 少干点的那几年：不加班、不熬夜，身体一年年养回来一点（和常去健身差不多，估计）；退了休、换了工作就不算了
  const H = G.hc;
  if (H && H.k === 'slow' && isWorking()) S.st.hl = Math.min(100, S.st.hl + 0.1);
}
/** 开学那天：近处的、坐大巴去省城的、坐高铁去不远的、去很远的、出国的，各几种说法 */
function colOff(k: Kid) {
  const t = ta(k), p = pt(), c = k.gc || '';
  if (k.go === 'near' && c === S.loc.city) return sayK('kcOffH', k, [`${k.name}开学了。学校离家坐公交四十分钟，住校，周五晚上就背着一大包脏衣服回来了。`,
    `开学那天你开车送${k.name}去的，后备箱塞满了被褥、脸盆、一箱牛奶。宿舍在五楼，你上下跑了五趟。`, `${k.name}不让送，自己拖着箱子坐地铁去的学校。晚上发来一张照片：宿舍的上铺，床帘已经挂好了。`,
    `报到那天下着雨。你帮${k.name}铺好床，在食堂吃了一顿饭才走。走到校门口回头看，${t}已经和室友有说有笑了。`,
    `开学那天，${k.name}只让你送到校门口。你看着${t}拖着箱子走进去，混进一群穿军训服的孩子里，一下子就找不着了。`, `${k.name}住校了，学校离家不过几站地。头一个星期，${t}天天晚上打电话回来，问家里的菜是怎么做的。`,
    `${k.name}的室友是外地来的，开学那天就跟着${t}回家吃了顿饭。你做了一桌菜，两个孩子吃得一点不剩。`]);
  if (k.go === 'near') return sayK('kcOffN', k, [`送${k.name}去${c}报到。大巴开了两个多小时，${t}的宿舍在六楼，你一口气扛了上去。周末${t}说不回来了，下周再回。`,
    `${k.name}去${c}报到，是坐早上第一班大巴走的。${t}在车上给你发消息：「到了，人好多。」`, `送${k.name}去${c}上学，你头一回进了大学的校门。${t}在前面带路，你在后面拎着箱子，觉得${t}一下子长大了。`]);
  if (k.go === 'mid') return sayK('kcOffM', k, [`送${k.name}去${c}报到，高铁一个多钟头。安顿好了，${t}送你到地铁口，挥了挥手就回去了。`,
    `${k.name}去${c}读书了。你送到车站，${t}说：「又不远，放假就回来。」车开了，你在站台上站了一会儿。`, `开学那天，${p ? `你和${p.name}` : '你'}陪${k.name}去了${c}。逛了一圈校园，${t}嫌你们走得慢，让你们早点回去。`]);
  if (k.go === 'far') return sayK('kcOffF', k, [`送${k.name}去${c}报到。铺好床、买好脸盆暖壶，${t}催你们早点回去。回来的路上，${p ? `${p.name}一直看着窗外` : '你一直看着窗外'}，谁也没说话。`,
    `${k.name}一个人拖着箱子去的${c}，不让送。晚上发来一张照片：宿舍的窗户外面，是一大片你没见过的楼。`, `去${c}的火车坐了一整夜。${k.name}在上铺睡得很香，你在下铺一夜没合眼。`,
    `${k.name}去${c}上学了。走的那天早上，你煮了一锅鸡蛋，${t}只带走了四个。`]);
  return sayK('kcOffA', k, [`在机场送${k.name}去${k.gl}。过了安检，${t}回头挥了挥手，就看不见了。${p ? `${p.name}在停车场的车里坐了很久，才把车开出去。` : '你在机场大厅坐了很久，才去坐车。'}`,
    `${k.name}飞去${k.gl}的那天，你一直跟到安检口。${t}的箱子里塞着你装的两包榨菜和一瓶辣椒酱，过安检的时候被拿出来了一瓶。`, `${k.name}到了${c}，发来一句「落地了」。那边是早上，这边是半夜。你看了一眼，又睡不着了。`]);
}
function jobDue(J: NonNullable<Mid['job']>) {
  if (J.k === 'learn') {
    // 中途已经换了工作、丢了工作的：这件事就不了了之了
    if (S.job !== J.from) { J.res = 'fail'; return; }
    if (chance(J.p ?? 0.6)) {
      J.res = 'ok';
      if (J.to) { hire(J.to); eff({ h: 5 }); log(J.to === 'teacher' ? `教师资格证考下来了。你辞了公司的工作，去一所中学教信息技术。工资少了一大截，不过再也不用半夜爬起来改代码了。` : `${J.what}考下来了。你辞了原来的活，${J.to === 'skilled' ? '进了一家厂当技术工人，工资涨了一截' : `做了${JOBS[J.to].n}`}。${J.from === 'farmer' ? '地包给了邻居。' : ''}`, 'good'); }
      else { raise(1.15); eff({ h: 4 }); log(`${J.what}考下来了。单位给你换了个岗位，工资涨了一截。证书你拿回家，${pt() ? `${pt().name}看了半天` : '自己看了半天'}，说比当年的毕业证还好看。`, 'good'); }
    } else { J.res = 'fail'; eff({ h: -3 }); log(vary('mjFail', [`${J.what}没考过。书收进了柜子里，${pt() ? `${pt().name}说明年再考，你` : '你'}说算了。`, `考了两回，${J.what}都差几分。四十多岁的人，坐在考场里，前后左右都是二十来岁的年轻人。你没再报名。`]), 'bad'); }
    return;
  }
  if (J.k === 'shop') {
    if (S.job !== (J.to || 'shop')) { J.res = 'meh'; return; }
    // 开了两三年：做起来了 / 不赚不亏 / 撑不下去（撑得下去的几率画在选项上，SHOP_OK）
    const r = wpick(SHOP_R) as 'boom' | 'meh' | 'bust';
    J.res = r;
    const y = Math.max(2, S.age - J.at), studio = J.to === 'boss';
    if (r === 'boom') {
      if (studio) raise(1.3); else hire('boss');
      eff({ h: 6, so: 3 });
      log(studio ? `出来单干的第${y}年，接的活多得接不过来，又招了几个人。年底算账，比原来上班挣得多。` : `店开了${y}年，做起来了：又开了一家分店，雇了几个人。${pt() ? `${pt().name}管账，你管进货` : '你又管账又管进货'}，忙得脚不沾地。`, 'good');
      return;
    }
    if (r === 'meh') { eff({ h: -1 }); log(studio ? `出来单干${y}年，活时多时少。算下来，挣的和原来上班差不多，就是不用再看谁的脸色。` : `店开了${y}年，不赚不亏。房租一年一涨，你算了算，剩下的也就是给自己发了份工资。`, 'ev'); return; }
    quitJob(studio ? '散伙' : '关店'); eff({ h: -8, money: -(J.cap || 0) * 0.3 });
    major(studio ? `出来单干的第${y}年，接连两个项目的钱没要回来，撑不下去了。投进去的${wan(J.cap || 0)}，差不多都赔了进去。${S.age}岁，又要从头找工作。`
      : `店撑了${y}年，还是关了。转让的牌子挂了三个月，最后连货带桌椅贱卖了。投进去的${wan(J.cap || 0)}，差不多都赔进去了。${S.age}岁，又要从头找工作。`, 'bad');
  }
}

// 店开两三年以后：做起来了 / 不赚不亏 / 撑不下去（估计）。选项上的几率是撑得下去（没关门）
const SHOP_R: [string, number][] = [['boom', 0.25], ['meh', 0.4], ['bust', 0.35]];
const SHOP_OK = 1 - SHOP_R.find(x => x[0] === 'bust')![1] / SHOP_R.reduce((t, x) => t + x[1], 0);
// 体检以后戒烟戒不戒得掉：和行动里的「戒烟」同一个成功率（plans/health.ts 的 quitP：四十岁以后 +0.1，生着大病的不会走到这一问；这里不引那个文件，免得模块循环）
const fixQuitP = () => Math.min(0.75, Math.max(0.1, 0.35 + 0.12 * pz('c') + 0.1));

/** 这个月该问哪一个中年的岔路口（和别的年份的抉择一样，同一个月最多排两个，见 schedule.ts） */
export function midDecisions(): string[] {
  const a = S.age, d: string[] = [];
  if (!S.indep || S.flags.disabled) return d;
  // 老大考上了大学的那个暑假（7、8 月；6 月底才出分）：一生只问这一次
  const cm = calMonth();
  if (a >= 34 && (cm === 7 || cm === 8) && freshKid()) d.push('kidcollege');
  // 孩子长大以后来问你的事（grown.ts）：创业要钱、离了婚要回来住、在家待着
  d.push(...grownDecisions());
  if (!calm()) return d;
  const J = JOBS[S.job];
  // 离退休不到四年的不问（干体力活的女性五十五岁退休：五十三岁问换一行说不通）
  if (isWorking() && a >= 41 && a <= Math.min(54, retireAge() - 4) && once('midjob') && !J.stable && jobWay() && yearly('midjob', 0.2)) d.push('midjob');
  else if (a >= 47 && a <= 59 && once('midhealth') && !S.flags.ill && !S.flags.survivor && (S.st.hl < 72 || S.flags.smoke) && yearly('midhealth', 0.25)) d.push('midhealth');
  return d;
}

// ===== 抉择 =====
export const MID_DEC = {
  ...GROWN_DEC, // 孩子长大以后来问你的事（grown.ts）
  kidcollege: {
    fork: true,
    // 弟弟妹妹考上大学不再问：按处境自动定（同一个问题不反复问）
    quiet: () => !!M().col,
    build: () => {
      const k = freshKid(); if (!k) return null;
      const lv = lvOf(k), t = ta(k), Y = UNI_YEARS[lv], base = uniFee(lv), cash = Math.max(0, liquidBalance());
      const nc = nearCity(), mc = midCity(k, lv), fc = farCity(k, lv), [land, ac] = abroadOf(k);
      const extraM = r1000(base * 0.25), extra = r1000(base * 0.4), abY = Math.max(0, ABROAD_Y - base);
      const nearL = S.loc.kind === 'rural' ? `报${nc}的学校，离家近` : nc === PBY[S.loc.p].cities[0] || lv === '大专' ? `就在${nc}读` : `留在${PBY[S.loc.p].n}，报离家近的学校`;
      const ch: any[] = [
        { k: 'near', label: nearL, sub: `一年约${wan(base)} · 周末能回家` },
        ...(mc ? [{ k: 'mid', label: `去${mc}读`, sub: `一年多花约${wan(extraM)} · 节假日回来` }] : []),
        { k: 'far', label: `去${fc}读`, sub: `一年多花约${wan(extra)} · 一年回来一两趟，毕业多半留在那边` },
      ];
      // 送出国：手上的钱够付一年半的才说得上（不然不是一条路，不列出来）
      const canAb = lv === '本科' && cash >= ABROAD_Y * 1.5;
      if (canAb) ch.push({ k: 'abroad', label: `送${t}去${land}读书`, sub: `一年约${wan(ABROAD_Y)}，${Y}年约${wan(ABROAD_Y * Y)} · 多半留在国外，一年见一面` });
      // 自动的人生：孩子自己想走多远（种子定）、分数、和你亲不亲、家里拿不拿得出外地多花的那份钱（grown.ts 的 colPull）
      const v = colPull(k, cash < extra * Y), def = colDef(v, new Set(ch.map(c => c.k)), cash >= ABROAD_Y * Y);
      for (const c of ch) c.w = c.k === def ? 1 : 0;
      // 孩子自己怎么想：想走远的、想去不远的、想留在近处的
      const wants = v >= 1.1 ? seedSay('kcWant' + k.name, [`${t}自己想去${fc}，说那边机会多。`, `${t}嘴上说「都行」，可志愿书翻得最多的那几页，都是${fc}的学校。`, `${t}班上考得好的，大半都报了外省。`])
        : v >= 0.8 && mc ? seedSay('kcWantM' + k.name, [`${t}说想去${mc}，不远不近，放假能回来。`, `${t}问你：「${mc}的学校怎么样？」问了好几回。`, `${t}的同桌报了${mc}，${t}也想去。`])
        : seedSay('kcWantN' + k.name, [`${t}说想离家近一点，周末能回来吃饭。`, `${t}说不想跑太远，「外面哪有家里好」。`, `${t}翻了半天志愿书，最后说：「我就在家门口读吧。」`]);
      const pw = pt() ? seedSay('kcPw' + k.name, [`${pt().name}想让${t}留在身边。`, `${pt().name}说孩子大了，让${t}自己定。`, `${pt().name}一晚上没说话，最后说了一句：「别走太远。」`]) : '';
      const sib = S.fam.kids.find(x => x !== k && x.go && x.gc);
      return {
        title: '去哪儿读大学', body: `${k.name}${lv === '本科' ? '考上了本科' : '考上了大专'}。${sib ? `${sib.name}当年去的是${sib.gc}。` : '填志愿那几天，一家人对着志愿书研究到半夜。'}${wants}${pw}${canAb ? `${t}的同学里，有几个已经在办出国了。` : ''}`,
        choices: ch, ctx: { kid: k.name, lv, nc, mc, fc, land, ac, extra, extraM, abY, Y, v },
      };
    },
    apply: (k: string, c: any) => {
      const kd = kidsAlive().find(x => x.name === c.kid); if (!kd) return null;
      const t = ta(kd), now = nowM(), entry = now + ((9 - calMonth() + 12) % 12), until = entry + c.Y * 12;
      const city = k === 'near' ? c.nc : k === 'mid' ? c.mc : k === 'far' ? c.fc : c.ac;
      kd.go = k as any; kd.gc = city; kd.ent = entry; if (k === 'abroad') kd.gl = c.land;
      M().col ||= { k, at: S.age, kid: kd.name };
      const mj = mjOf(kd), pw = pt() ? pt().name : '';
      // 你自己当年学了不喜欢的专业（content/major.ts）：替孩子坚持一回「学你想学的」
      const mjW = mjKid(kd, mj, t) || seedSay('kcMj' + kd.name, ['', `专业挑的是${mj}。`, `专业是${t}自己挑的：${mj}。`, `专业报的是${mj}，你说这个好找工作。`]);
      // 孩子长大以后和你的亲疏（actions.ts 的 closeYear）：留在身边的近一些，去了外地、国外的远一些
      if (k === 'near') {
        kd.tie = (kd.tie || 0) + 4; eff({ h: 1 }); if (c.v >= 0.9) kd.goW = 1;
        return { t: sayK('kcNear', kd, [[c.v >= 0.9, `${kd.name}的志愿填的都是${c.nc}的学校。${t}有点不甘心，填完那天一个人在屋里坐了一晚上。你心里松了一口气。`],
          `${kd.name}报了${c.nc}的学校，说离家近，周末能回来吃饭。你嘴上说「没出息」，转身就去菜市场买了条鱼。`, `志愿表交上去那天，${kd.name}说：「我就在${c.nc}读，你们放心。」你说：「谁不放心了。」`,
          `${kd.name}的志愿一个也没出${PBY[S.loc.p].n}。${pw ? `${pw}高兴了好几天，` : ''}逢人就说孩子懂事。`, `${kd.name}说外面的学校看了一圈，还是${c.nc}的好，吃得惯。你没说什么，那天晚上多喝了两杯。`,
          `填志愿那天，${kd.name}把${c.nc}的几所学校排在了最前面。${t}说：「离家近，有事好照应。」你听着，觉得${t}像个大人了。`]) + mjW, small: 1 };
      }
      if (k === 'mid') {
        kd.goFee = { y: c.extraM, until };
        return { t: sayK('kcMid', kd, [`${kd.name}报了${c.mc}的学校。${t}说不远，高铁一个多钟头，想回来就回来。`, `${kd.name}的志愿填在了${c.mc}。你在地图上量了量：比你想的近，也比你想的远。`,
          `${kd.name}最后挑了${c.mc}的一所学校，说那边的专业好一点。你说：「放假就回来。」`]) + mjW, small: 1 };
      }
      if (k === 'far') {
        kd.tie = (kd.tie || 0) - 3; kd.goFee = { y: c.extra, until };
        return { t: sayK('kcFar', kd, [`${kd.name}的志愿全填在了${c.fc}。你嘴上说「去吧，趁年轻」，夜里翻来覆去睡不着。`, `${kd.name}报了${c.fc}的学校。你查了查，路上要大半天。`,
          `${kd.name}说要去${c.fc}，越远越好。你听了心里一沉，嘴上说：「去看看也好。」`, `${kd.name}的志愿书上，${c.fc}那几页画满了圈。${pw ? `${pw}劝了两回` : '你劝了两回'}，没劝住。`]) + mjW, small: 1 };
      }
      kd.tie = (kd.tie || 0) - 8; kd.abroad = 1; kd.goFee = { y: c.abY, until };
      return sayK('kcAbr', kd, [`托中介办了${c.land}的学校，一年${wan(ABROAD_Y)}。签证下来那天，你把${kd.name}的护照翻来覆去看了好几遍。`, `${kd.name}要去${c.land}读书了。办签证、买机票、换外币，你跑了一个暑假，比${t}还忙。`,
        `送${kd.name}出国的钱，是${we()}攒了半辈子的。${t}说以后挣了钱都还你，你说先把书读好。`]) + (S.flags.abroad ? `你自己当年出国读书，${S.flags.abroad.city}的冬天有多冷，你还记得。` : '');
    },
  },

  midjob: {
    fork: true,
    build: () => {
      const W = jobWay(); if (!W || !isWorking()) return null;
      const J = JOBS[S.job], cap = shopCap(), cash = liquidBalance(), fee = r1000(placeInc() * 0.1), canShop = cash >= cap;
      // 考不考得下来、店撑不撑得下去：画在选项上的几率（jobDue 判定用的同一个数）
      const learnSub = W.to === 'teacher' ? `报班考证约${wan(fee)} · 当老师工资少一大截，不用再怕裁员`
        : `报班约${wan(fee)}，晚上和周末学一年${W.to ? ` · 考下来就换一行，工资高一截` : ' · 考下来工资涨一截'}`;
      const ch: any[] = [
        { k: 'learn', label: W.learn, sub: learnSub, p: W.p },
        { k: 'shop', label: W.shop, sub: canShop ? `本钱约${wan(cap)}，辞了现在的活` : `本钱要约${wan(cap)}，手上的钱不够`, off: !canShop, ...(canShop ? { p: SHOP_OK } : {}) },
        { k: 'stay', label: W.stay, sub: J.blue ? '收入不变 · 活一年比一年难干' : '收入不变 · 年纪越大越难挪' },
      ];
      // 自动的人生：认真的人去学、去考；敢闯、手上有钱的开店；背着房贷、孩子还小、年纪大的守着
      byDef(ch, {
        learn: 0.9 + (J.blue ? 0.4 : 0) + 0.4 * pz('c') - (S.age >= 50 ? 0.4 : 0),
        shop: 0.4 + 0.6 * pz('r') + 0.2 * pz('e') + (cash >= cap * 3 ? 0.3 : 0) - (minors() ? 0.3 : 0),
        stay: 1.2 + (loanBal() > 0 ? 0.2 : 0) + (S.age >= 50 ? 0.3 : 0) - 0.3 * pz('r') + 0.2 * pz('n'),
      });
      const why = [loanBal() > 0 ? `房贷还欠${wan(loanBal())}` : '', minors() ? '孩子还在上学' : ''].filter(Boolean).join('，');
      return {
        title: '换一行？', body: `${W.why}${why ? `${why}。` : ''}`,
        choices: ch, ctx: { fee, cap, way: W },
      };
    },
    apply: (k: string, c: any) => {
      const W: JobWay = c.way, from = S.job;
      if (k === 'stay') { M().job = { k: 'stay', at: S.age, from, what: '' }; eff({ h: -1 }); return { t: seedSay('mjStay', ['你想了几天，还是没动。第二天一早，照常去上班。', `你跟${pt() ? pt().name : '自己'}说：「这把年纪了，折腾不起。」第二天照常上班。`]), small: 1 }; }
      if (k === 'learn') {
        changeMoney(-c.fee);
        M().job = { k: 'learn', at: S.age, from, what: W.what, to: W.to, p: W.p, due: nowM() + 12 };
        return { t: `报了${W.what}的班。下了班去上课，周末在家做题，${pt() ? `${pt().name}说你比孩子还用功` : '桌上的书越堆越高'}。`, small: 1 };
      }
      // 写代码的、当工程师的出来单干是开工作室、接项目（小老板），别的是个体户
      const own = W.own || 'shop';
      quitJob('辞职'); hire(own); changeMoney(-c.cap);
      M().job = { k: 'shop', at: S.age, from, what: W.shop, to: own, cap: c.cap, due: nowM() + ri(24, 36) };
      eff({ h: 2 });
      return `辞了干了这些年的活，拿出${wan(c.cap)}，${W.shop.replace(/^辞职，|^出去单干，|^回镇上/, '')}。开张那天放了一挂鞭炮，${pt() ? `${pt().name}站在门口发糖` : '你站在门口发糖'}。`;
    },
  },

  midhealth: {
    fork: true,
    build: () => {
      if (S.flags.ill) return null;
      const w = finding(), work = isWorking(), J = JOBS[S.job], blue = !!J?.blue, own = S.job === 'shop' || S.job === 'boss';
      const m = fixMo(), easy = !S.tightM && liquidBalance() > placeInc() * 0.5;
      const slowL = own ? '店交给别人看一半，不再起早贪黑' : blue ? '换个轻省点的活，少挣点' : '不再拼了，推掉加班和应酬';
      const ch: any[] = [];
      if (work) ch.push({ k: 'slow', label: slowL, sub: '收入少一成半 · 身体慢慢养回来' });
      // 抽烟的：几率是烟戒不戒得掉
      ch.push({ k: 'fix', label: S.flags.smoke ? '把烟戒了，每天走一万步' : '每天走一万步，每年做一次全面体检', sub: `健身、体检每月约${wan(m)}${S.flags.smoke ? '' : ' · 有毛病早发现'}`, ...(S.flags.smoke ? { p: fixQuitP() } : {}) });
      ch.push({ k: 'keep', label: '开点药，照旧', sub: work ? '不耽误挣钱 · 身体自己扛着' : '省事 · 身体自己扛着' });
      byDef(ch, {
        slow: 0.5 + ((J?.hl ?? 0) <= -2 ? 0.4 : 0) + (liquidBalance() >= placeInc() * 2 ? 0.3 : -0.3) - (minors() || loanBal() > 0 ? 0.4 : 0) + 0.3 * pz('n') - 0.2 * pz('r'),
        fix: 0.8 + 0.5 * pz('c') + (easy ? 0.2 : -0.5),
        keep: 0.9 + 0.3 * pz('r') - 0.3 * pz('c') + (S.tightM ? 0.4 : 0),
      });
      const tie = [minors() ? '孩子还在上学' : '', loanBal() > 0 ? `房贷还欠${wan(loanBal())}` : ''].filter(Boolean).join('，');
      return {
        title: '体检报告', body: `${work && !own && !blue ? '单位组织体检' : '社区组织免费体检'}，报告上${w}。医生把报告翻到最后一页：「不是大病，可不能再这么下去了。」${tie ? `${tie}。` : ''}`,
        fact: '中国18岁及以上居民高血压患病率为27.5%（2018年调查，2020年发布）',
        choices: ch, ctx: { w },
      };
    },
    apply: (k: string, c: any) => {
      const H: Mid['hc'] = { k: k as any, at: S.age, what: c.w };
      M().hc = H;
      if (k === 'slow') {
        raise(0.85); eff({ hl: 3, h: 2 });
        const own = S.job === 'shop' || S.job === 'boss';
        return { t: `${found(c.w)}。` + (own ? '店里的事交出去一半。早上不用五点起来进货了，你还有点不习惯。' : JOBS[S.job]?.blue ? '跟领导说了，换到了轻省点的岗位，工资少了一截。下了班，你开始在小区里散步。' : '你推掉了一半的应酬，加班也不再抢着去。年底的评优没有你，工资少了一截。'), small: 1 };
      }
      if (k === 'fix') {
        (S.plans ||= {}).gym = 'gym'; S.plans.checkup = 'yearly';
        eff({ hl: 2 });
        let q = '';
        if (S.flags.smoke) {
          if (chance(fixQuitP())) { S.flags.smoke = 0; H.quit = 1; q = '烟也戒了：头一个月，你手里总得攥点什么。'; }
          else q = '烟戒了三个月，又抽上了，只是少了一半。';
        }
        return { t: `${found(c.w)}。办了张健身卡，每天晚饭后走一万步，还约好了明年的体检。${q}`, small: 1 };
      }
      eff({ h: -1 });
      return { t: `${found(c.w)}。${c.w.startsWith('肺') ? '医生让半年以后再拍一次片子，你答应了，后来就忘了' : '药开回来了，吃了两个月，自己就停了'}。日子照旧。`, small: 1 };
    },
  },
};

// ===== 回响 =====
// 几年、十几年以后，当年的那个决定又被提起来
const HC = () => S.mid?.hc, MJ = () => S.mid?.job;
/** 在国外的孩子（离婚判给对方的不算） */
const abKid = () => kidsAlive().find(k => !k.ex && k.abroad && k.age >= 20);
/** 老了以后写孩子在哪儿的那一个：落了脚、三十五岁以上、没和你住在一起、没吵翻（离得最近的那个） */
const DIST_N: Record<string, number> = { here: 0, near: 1, far: 2, abroad: 3 };
// 留守长大、和你生分的那个，kids.ts 的 kdOld 写过了（一个月打一次电话）：这里不再写
const oldKid = () => S.flags.oldLive || S.flags.grandHelp ? undefined : kidsAlive().filter(k => !k.ex && k.set != null && k.age >= 35 && !k.live && !k.rent && whereKid(k) !== 'with' && !(k.feud != null && k.mend == null) && !(S.done.kdOld != null && (k.awayY || 0) >= 5))
  .sort((a, b) => DIST_N[a.dist || 'here'] - DIST_N[b.dist || 'here'])[0];
export const MID_EVENTS: any[] = [
  ...GROWN_EVENTS, // 孩子长大以后的回响（grown.ts）
  // 孩子毕业以后落在哪儿、长大以后走的那条路：grown.ts（每个孩子一条线）
  // 在国外的孩子：隔着时差打电话、飞过去看。第二回接着第一回写
  { id: 'kcCall', a: [44, 100], gap: 8, max: 2, w: 3, c: () => !!abKid(), run: () => {
    const k = abKid(), t = ta(k);
    return evTimes('kcCall') <= 1 ? sayK('kcCall1', k, [`${k.name}从${k.city}打来视频。那边是早上，这边是晚上。${t}在吃早饭，你在洗碗，两个人隔着手机，各忙各的，说了半个钟头。`,
      `${k.name}的视频总是在你快睡的时候打来。${t}那边天刚亮，你这边已经关了灯，又摸黑坐起来接。`, `${k.name}在视频里给你看${t}住的地方：窗外是一片草坪，有人在遛狗。你看了半天，说：「挺好，就是太冷清。」`])
      : sayK('kcCall2', k, [`飞去${k.city}看${k.name}，住了一个月。听不懂话，不认得路，每天在小区里转一圈，等${t}下班。回来的飞机上，你睡得特别香。`,
        `${k.name}说给你办好了签证，让你过去住一阵。你去了，住了二十天，天天在${t}家做饭。走的那天，${t}冰箱里冻满了你包的饺子。`]);
  } },
  // 老了以后：孩子离你多远（和孩子住在一起的、住养老院的不写；和你吵翻了还没和好的不写）
  { id: 'kcOld', a: [60, 100], once: 1, w: 5, c: () => !!oldKid(), run: () => {
    const k = oldKid(), t = ta(k), w = whereKid(k);
    // 现在离你多远只问 abode.ts（whereKid）：你后来搬去了 Ta 那座城市的，不再写「从外地回来」
    if (w === 'abroad') return sayK('kcOldA', k, [`${k.name}在${k.city}待了快二十年了。${(k.gk || 0) > 0 ? '孙辈叫你的那一声，有点洋腔洋调。' : ''}${t}说接你过去住，你去过两回，住不惯，又回来了。`,
      `${k.name}在${k.land}入了籍。${t}说这样出入方便，你说：「你自己知道就行。」挂了电话，你在阳台上站了很久。`, `每年春节，${k.name}从${k.city}打来视频，隔着屏幕给你拜年。你把手机立在饭桌上，像是${t}也坐在那儿。`]);
    if (w === 'far' && k.dist !== 'near') return sayK('kcOldF', k, [`过年${k.name}一家从${k.city}回来，住了五天。走的那天，你往后备箱里塞了两箱吃的。车开走了，屋里一下子空了。`,
      `${k.name}在${k.city}，一年回来一趟。每回走，你都说「不用惦记我」，说完自己先转过身去。`, `${k.name}说等退休了就回来陪你。你算了算，那时候你都快九十了。`]);
    if (w === 'far') return sayK('kcOldN', k, [`${k.name}在${k.city}，开车两三个钟头。你过生日那天，${t}请了假回来，进门先去厨房看了看冰箱。`, `${k.name}说高铁一个钟头，想回就回。可一年下来，也就回来了五六趟。你不怪${t}，${t}忙。`,
      `${k.name}每个月从${k.city}回来一趟，帮你把药分好，装进一个格子药盒里。`]);
    // 同一座城市：亲的隔三岔五来，不亲的一个月来不了一回
    S.done['kcOld.' + k.name] = S.age; // kids.ts 的 kdOld 不再写这个孩子
    if (kidClose(k) < 60) return sayK('kcOldHc', k, [`${k.name}就住在城东，一个月也难得来一回。来了坐一会儿，看看手机，就说还有事。`, `${k.name}离你不过几站路，逢年过节才来。你有时候在超市碰见${t}，两个人都愣了一下。`]);
    return sayK('kcOldH', k, [`${k.name}就住在两站路外，隔三岔五拎着菜过来。你的药吃完了，${t}比你先知道。${k.goW ? '当年那张志愿表，' + t + '没再提过。' : ''}`,
      `${k.name}每天下了班绕过来一趟，坐不了十分钟就走。你知道${t}忙，也知道${t}是来看你的。`, `${k.name}家离你这儿骑车一刻钟。你包了饺子，打个电话，${t}就过来拿，顺手把你的垃圾带下楼。`]);
  } },
  // 换一行：十来年以后
  { id: 'mjLate', a: [52, 90], once: 1, w: 5, c: () => { const J = MJ(); return !!J && !!J.res && S.age - J.at >= 8; }, run: () => {
    const J = MJ();
    if (J.k === 'learn' && J.res === 'ok') return J.to === 'teacher' ? '教师节，收到一个学生寄来的卡片，说是因为你上的课，才去学了计算机。你想起自己在格子间里熬夜的那些年，把卡片夹进了书里。' : `那张${J.what}，你一直压在玻璃板底下。${J.to ? '当年要是没去考，现在大概还在原来那个地方。' : ''}`;
    if (J.k === 'learn') return `收拾书柜，翻出了当年考${J.what}的那几本书，书页里还夹着你写的小纸条。你看了一会儿，又放了回去。`;
    const studio = J.to === 'boss';
    if (J.res === 'boom') return studio ? '当年出来单干时跟着你的那几个年轻人，现在都自己带团队了。过年他们还一起来给你拜年。' : '店开了十几年。当年的熟客，现在带着孩子来了，叫你一声「老板」，你应得比谁都响。';
    if (J.res === 'bust') return studio ? '收拾旧东西，翻出了当年工作室的营业执照，四个角都卷了。你看了一会儿，又塞回了抽屉。' : '路过当年开店的那条街，那个门面现在是一家奶茶店。门口排着队，都是年轻人。你站着看了一会儿，走了。';
    return studio ? '出来单干的这些年，活时多时少。老客户还记得你，有事就打电话来。' : '那家小店还开着。不赚什么钱，熟人路过，进来坐坐，喝口茶。';
  } },
  { id: 'mjStay', a: [50, 64], once: 1, w: 3, c: () => { const J = MJ(); return J?.k === 'stay' && S.age - J.at >= 5 && isWorking(); }, run: () => seedSay('mjStayL', [
    '和你同一批进来的人，走的走、调的调，就剩你一个了。新来的年轻人管你叫「老师傅」。',
    '当年和你一起说要换一行的那个同事，后来真走了，听说干得不错。你没后悔，只是偶尔会想一想。']) },
  // 体检报告：几年以后复查
  { id: 'hcRe', a: [48, 70], once: 1, w: 8, c: () => { const H = HC(); return !!H && S.age - H.at >= 3 && !S.flags.ill; }, run: () => {
    const H = HC();
    if (H.k === 'keep') { eff({ hl: -2 }); return `又到体检的时候。${worse(H.what)}。医生看了看你上回的报告，说：「当时就跟你说过。」${worseThen(H.what)}`; }
    eff({ h: 3 });
    return H.k === 'slow' ? `复查，${better(H.what)}。那天你没坐车，一路走回了家。` : `复查，${better(H.what)}。${H.quit ? '烟戒了这几年，早上起来不咳了。' : ''}你把报告拍了照，发到了家里的群里。`;
  } },
  // 真生了大病：当年那张报告被翻出来
  { id: 'hcIll', a: [46, 100], once: 1, w: 10, c: () => { const H = HC(); return H?.k === 'keep' && !!S.flags.ill && !!S.flags.ill.treat; }, run: () => {
    const H = HC(), p = pt();
    return `住院的时候，${p ? p.name : '你'}翻出了${S.age - H.at}年前的那张体检报告。${finding0(H.what)}那一栏，当年医生用红笔圈过。`;
  } },
  { id: 'hcOld', a: [62, 100], once: 1, w: 4, c: () => { const H = HC(); return (H?.k === 'slow' || H?.k === 'fix') && S.age - H.at >= 10 && !S.flags.ill; }, run: () => {
    const H = HC();
    return H.k === 'slow' ? `你常说，${H.at}岁那年少挣的那些钱，换来了后来这些年。` : seedSay('hcOldF', [`每天晚饭后那一万步，你走了十几年。小区里一起走的人，换了好几拨。`, `${H.at}岁那年办的健身卡，你续了十几年。前台的小姑娘换了好几个，都认得你。`]);
  } },
];
export const MID_DOM: Record<string, string> = { ...GROWN_DOM, kcCall: 'family', kcOld: 'family', mjLate: 'work', mjStay: 'work', hcRe: 'health', hcIll: 'health', hcOld: 'health' };
