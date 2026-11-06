// 日子的波折：二十五到六十岁，钱上的坎不只是被裁、生意关门。车坏了、房子漏水、搬家、骑车蹭了人、孩子住院、爸妈住院、
// 工钱被拖欠、给人做了担保、工资降了。一笔就是几个月的结余：攒下了钱的扛得住，家里拿得出的有爸妈兜着，
// 手上没钱的就去借，欠下的钱要好几年才还得上（finance.ts 每个月先拿出一份还债，日子跟着紧）。
// 原来这类开销只有零星的随份子、地震洪水（当地人均收入的一两成），中年以后钱几乎不再是问题（见 docs/finance.md「日子的压力」）。
// 每一种一生最多一回，同一个人一生遇上两三回，每回读起来不一样。不标领域（EV_DOM）：格子放在哪儿，都躲不开这些
import { S } from '../state';
import { wpick } from '../rng';
import { eff } from '../stats';
import { wan } from '../format';
import { noteMoney, seedSay } from '../journal';
import { placeInc } from '../place';
import { JOBS, isWorking, raise } from '../career';
import { wageRate } from '../finance';
import { kidsAlive, sibsAlive } from '../family';
import { anyParent, parentsWord } from '../parents';
import { parentsCan, parWord } from '../tight';
import { withMe } from './kids';

declare module '../types' {
  interface Flags { bills?: string[] } // 遇上过哪几种意外的大开销（strain.ts，每种一生一回）
}

const had = (k: string) => (S.flags.bills || []).includes(k);
const mate = () => S.fam.married && S.fam.partner?.alive ? S.fam.partner : null;
const youngKid = () => kidsAlive().find(k => !k.ex && k.age < 12 && withMe(k));
const blueJob = () => isWorking() && ['build', 'migrant', 'factory'].includes(S.job);
// 每一种：能不能遇上、权重、要花当地人均收入的几成、怎么写
type Bill = { k: string; ok: () => boolean; w: number; x: () => number; t: (x: string) => string };
const BILLS: Bill[] = [
  { k: 'car', ok: () => S.flags.car != null && S.age - S.flags.car >= 4, w: 2, x: () => 0.3, t: x => seedSay('billCar', [
    `车在高速上抛了锚，拖去修理厂一看，变速箱坏了。修车加上拖车，花了${x}。`, `车被追了尾，对方没买够保险，扯皮了两个月，最后自己贴了${x}修车。`,
    `车开了几年，毛病一样一样冒出来：换轮胎、换电瓶、修空调，这一年光修车就花了${x}。`]) },
  { k: 'leak', ok: () => !!S.house && S.house.city === S.loc.city && S.loc.kind !== 'rural', w: 2, x: () => 0.3, t: x => seedSay('billLeak', [
    `卫生间的防水坏了，水渗到了楼下。楼下的吊顶、地板要赔，自家的卫生间也要砸了重做，前前后后花了${x}。`,
    `半夜水管爆了，客厅的地板泡了一夜。地板、柜子、墙面全要重弄，花了${x}。`, `房子住了些年头，墙皮一块一块往下掉，电线也老了。请人来修了一遍，花了${x}。`]) },
  { k: 'move', ok: () => !S.house && S.loc.kind !== 'rural' && S.flags.oldLive == null, w: 2, x: () => 0.2, t: x => seedSay('billMove', [
    `房东要卖房，限一个月搬走。押金扣了一半，搬家、中介费、新房子押一付三，一下子花出去${x}。`,
    `房东说下个月起房租涨五百，你算了算，还是搬了。搬家、中介、押金，前后花了${x}。`, `租的房子到期，房东要收回去给儿子结婚用。你在附近找了三个周末，搬家加上新房子的押金，花了${x}。`]) },
  { k: 'crash', ok: () => S.age < 65, w: 1.2, x: () => 0.5, t: x => seedSay('billCrash', [
    `下雨天骑电动车，蹭倒了一个过马路的老人。人没大事，医药费、误工费、营养费加在一起，赔了${x}。`,
    `倒车的时候撞上了一辆停着的好车，保险只赔了一部分，自己又掏了${x}。`, `楼上掉下去的花盆砸了楼下的车。花盆是你家的，你赔了${x}。`]) },
  { k: 'kidHosp', ok: () => !!youngKid(), w: 2, x: () => 0.2, t: x => { const k = youngKid(); return seedSay('billKid', [
    `${k.name}半夜高烧不退，转成了肺炎，住了十天院。医保报了一部分，自己还掏了${x}。${mate() ? `你和${mate().name}轮流请假守在床边。` : ''}`,
    `${k.name}从滑梯上摔下来，胳膊骨折了，做了手术。医保报完，还掏了${x}。`, `${k.name}查出来要做个小手术，跑了两家医院。手术顺利，自付的部分是${x}。`]); } },
  { k: 'parHosp', ok: () => anyParent() && S.q <= 3 && S.age >= 28, w: 2.5, x: () => 0.6 / (1 + Math.min(2, sibsAlive().length)), t: x => { const w = parentsWord() || '爸妈', one = w === '爸妈' ? '爸爸' : w;
    return seedSay('billPar', [`${one}${S.home.kind === 'rural' ? '在地里干活' : '下楼买菜'}摔了一跤，股骨骨折，要换关节。医保报完，剩下的${sibsAlive().length ? '几个孩子分摊' : '都是你出'}，你出了${x}。`,
      `${one}查出了心脏的毛病，要放支架。${w === '爸妈' ? '家里' : one}拿不出钱，你转过去${x}。`, [S.home.kind !== 'big', `${one}半夜犯病送进了县医院，又转到了市里。前后住了一个月，你出了${x}。`],
      `${one}的眼睛看不清了，要做白内障手术，两只眼睛分两回做。加上来回的路费，你出了${x}。`]); } },
  { k: 'arrears', ok: blueJob, w: 2.5, x: () => wageRate() / 4 / placeInc(), t: x => seedSay('billWage', [
    `包工头跑了，三个月的工钱没拿到，加起来${x}。你们几个工友去劳动监察大队登记了，钱到现在也没要回来。`,
    `厂里欠了三个月的工资，老板说等回款。等到年底，厂子关了门，${x}的工钱一分没见着。`, `年底去结工钱，老板说工程款没下来，先打了张欠条。那${x}的欠条，你一直压在枕头底下。`]) },
  { k: 'guar', ok: () => S.age >= 30, w: 0.5, x: () => 0.8, t: x => seedSay('billGuar', [
    `前几年给一个朋友的贷款做了担保。朋友的生意赔了，人找不着了，银行的电话打到了你这里。你替他还了${x}。`,
    `亲戚借钱的时候，你在借条上签了担保人的名字。后来他还不上，债主找上了门，你替他还了${x}。`]) },
  { k: 'oldHome', ok: () => anyParent() && S.home.kind === 'rural' && S.loc.city !== S.home.city && S.age >= 28, w: 1.5, x: () => 0.35, t: x => { const w = parentsWord() || '爸妈';
    return seedSay('billHome', [`老家的房子漏雨，墙也裂了。${w}打电话来说要翻修屋顶，你寄回去${x}。`, `老家的老房子塌了半边，${w}搬去了邻居家借住。你寄回去${x}，把房子重新修了起来。`]); } },
];

/** 意外的大开销：手上的钱不够的，年轻、家里拿得出的找爸妈要；拿不出的去借，记成欠款 */
function bigBill() {
  const can = BILLS.filter(b => !had(b.k) && b.ok());
  if (!can.length) return null;
  const b = wpick(can.map(x => [x, x.w] as [Bill, number]));
  (S.flags.bills ||= []).push(b.k);
  const x = Math.round(placeInc() * b.x() / 100) * 100;
  if (x < 1000) return null;
  let t = b.t(wan(x));
  const short = x - Math.max(0, S.money);
  if (short > 0) {
    if (parentsCan() && S.famMoney * 0.5 >= short) {
      S.famMoney -= short; S.money += short;
      t += seedSay('billPa', [`存款不够，差的${wan(short)}是${parWord()}转过来的。`, `手上的钱不够，你给${parWord()}打了个电话，第二天钱就到了。`]);
    } else t += seedSay('billOwe', [`存款不够，差的${wan(short)}是找亲戚借的。`, `手上只有${wan(Math.max(0, S.money))}，剩下的找朋友借了，说好年底还。`, `差的${wan(short)}刷了信用卡，又借了网贷。`]);
  }
  eff({ money: -x, h: short > 0 ? -6 : -3 });
  noteMoney('意外的开销', -x);
  return { t, k: 'bad' };
}

// 工资降了：私企、工厂效益不好，全员降薪、取消加班、绩效改了算法。几年以后慢慢涨回来（career.ts 的 wageMonth）
const PAY_CUT = 0.85;
const cutOK = () => isWorking() && (!!JOBS[S.job].priv || ['factory', 'skilled', 'driver', 'rider'].includes(S.job));
function payCut() {
  raise(PAY_CUT);
  eff({ h: -4 });
  const office = !!JOBS[S.job].priv;
  return { t: office ? seedSay('cutO', ['公司效益不好，全员降薪一成五。邮件写得很客气，说是「共渡难关」。', '绩效改了算法，每个月到手少了一千多。组里没人说什么，下班的时间却越来越早了。', '年终奖没了，月薪也降了一档。HR 说，愿意留下的签个字。你签了。'])
    : seedSay('cutB', [S.job === 'rider' || S.job === 'driver' ? '平台又改了规则，每一单少了几毛钱。一个月跑下来，比去年少挣了一成多。' : '厂里订单少了，加班取消了。工资条上只剩底薪，比原来少了一截。', '老板说今年行情不好，计件的单价往下调了。你算了算，一个月少了七八百。']), k: 'bad' };
}

export const STRAIN_EVENTS = [
  { id: 'bigBill', a: [24, 62], gap: 5, max: 3, w: () => S.indep ? 1.6 : 0, run: bigBill },
  { id: 'payCut', a: [26, 58], gap: 8, max: 2, w: () => cutOK() ? 0.6 : 0, run: payCut },
];
