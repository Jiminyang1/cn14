// 日常：年节、生活片段、由状态触发的节点。让每一年都有几件小事，不至于空着。
// 规则：这里只往时间线上写字（类型 'day'），不改任何会影响模拟的状态，随机数只用第二条流（rng.ts 的 rnd2），
// 所以日常内容加多少、怎么改，人生的走向都一位不变（tests/daily.test.ts 检查），校准也不用重做。
// 无界面的人生（同伴、校准脚本）不排日常。
import { S } from '../state';
import { chance2, pick2, rnd2 } from '../rng';
import { log } from '../journal';
import { awayFromHome, farFromParents } from '../place';
import { rite } from './echoes';
import { springLocal, springOnly } from './origin';
import { JOBS, inDorm, isWorking } from '../career';
import { gkAge, kidsAlive, sibsAlive } from '../family';
import { anyParent, bothParents, carer, dadAlive as dad, momAlive as mom, parentRetired, parentsWord } from '../parents';
import { inKg, plainHome } from '../schedule';
import { loanBal } from '../housing';
import { MILESTONES } from '../lifecycle';
import { planOf } from '../plans';
import { calYear } from '../monthly';
import { gpWord, withMe } from './kids';
import { nowM } from '../calendar';
import { flavor } from './flavor';
import { dusk } from './dusk';
import { dayHand, markHand } from './deck';
import { atKid, grownAt, hostKid, inCare, kidCity, kidsW as kidsN } from '../abode';
import { demDx } from '../health';

// 开关（测试里会关掉它，验证日常不影响模拟）
export const DAILY = { on: true };

// ===== 处境 =====
// 写到谁、写到什么，条件里就要有什么：提到爸爸、妈妈先看在不在世（「爸妈」要两人都在），写幼儿园要真的在上，
// 写「回老家」要人不在老家，写「孩子们」要有两个以上在世的孩子，写「公司发了……」要有单位
const rural = () => S.loc.kind === 'rural';
const big = () => S.loc.kind === 'big';
const kid = () => S.age < 12;
const student = () => !!S.school;
const working = () => isWorking();
const blue = () => working() && !!JOBS[S.job].blue;
const office = () => working() && !JOBS[S.job].blue && S.job !== 'boss'; // 上班族（小老板自己当老板，算在 shop 里）
const retired = () => S.job === 'retired';
// 没有「单位」的营生：自己干的、跑平台的、打零工的，过节没人发东西
const NO_UNIT = new Set(['farmer', 'rider', 'driver', 'shop', 'boss', 'build', 'migrant', 'retired', 'seeking', 'home', 'student']);
const unit = () => working() && !NO_UNIT.has(S.job);
const unitW = () => S.job === 'factory' || S.job === 'skilled' ? '厂里' : JOBS[S.job]?.priv ? '公司' : '单位'; // 文字是先拼好再挑的，没工作时也会被调用
const old = () => S.age >= 60;
const single = () => !S.fam.married && !S.fam.dating;
const married = () => S.fam.married && !!S.fam.partner && S.fam.partner.alive;
const widowed = () => !!S.fam.partner && !S.fam.partner.alive;
// 另一半走了不到两年：不催婚、不写「单身桌」
const justLost = () => S.flags.widowed != null && S.age - S.flags.widowed <= 2;
// 配偶在上班（退休了、务农的不算加班）；也有单位
const ptWorks = () => married() && !!S.fam.partner.jk && !S.fam.partner.retired && S.fam.partner.jk !== 'farmer';
const ptUnit = () => ptWorks() && !NO_UNIT.has(S.fam.partner.jk);
// 父母：「爸妈」只在两人都在世时写；离了婚的不写成一起的场面
const together = () => bothParents() && !S.flags.parDiv;
/** 在世的父母合起来怎么称呼（离了婚的两个人不合称）；都不在了是 null */
const famW = () => S.flags.parDiv && bothParents() ? null : parentsWord();
const pron = (w: string) => w === '爸妈' ? '他们' : w === '爸爸' ? '他' : '她';
// 跟着打工的爸妈在城里长大、现在还在那座城市：户口在老家（awayFromHome），爸妈却就在身边
const migHome = () => !!S.flags.mig && !S.flags.migBack && [S.fam.dad, S.fam.mom].some(p => p.alive && p.wloc?.city === S.loc.city);
const apart = () => farFromParents() && anyParent() && !migHome();   // 和爸妈分隔两地（打电话、回家过年才说得通）
const withParents = () => !!S.flags.parWithMe && anyParent() && S.age >= 18;
// 在世的父母里有病倒了、要人照顾的
const sick = () => (mom() && !!S.fam.mom.ill) || (dad() && !!S.fam.dad.ill);
// 晚年住在孩子家、每个孩子在哪，都只问 abode.ts：写「孩子回来」「一个人」「寄给孩子」「打视频」之前先看这个。
// 孩子就在本地、每天坐公交过去带孙辈的（late.ts 带孙辈抉择的 gk.same），晚上回自己家，不算住在孩子家
const withKids = () => atKid();
/** 不和你住、在外头过的成年孩子：far 在外地、国外的（寄东西、打视频），out 连同城的也算（回来过年、来吃饭） */
const farKids = () => grownAt('far', 'abroad'), outKids = () => grownAt('near', 'town', 'far', 'abroad');
/** 住的是谁家（「在子女家过年」写上名字） */
const hostW = () => hostKid()?.name || '子女';
// 孙辈住在你这里：送回来带（late.ts 的 care === 'back'），还没被接去上小学
const gkHere = () => S.late?.gk?.care === 'back' && S.late.gk.done == null;
const inHome = () => inCare(); // 住养老院
// 养老院里住你屋里的：老两口一起住进去的是双人房，「同屋的老人」就是老伴，别的老人在隔壁
const roomW = () => married() ? '隔壁屋' : '同屋';
// 一个人住：没有在世的配偶，不和子女、父母同住，不住养老院，家里也没有没成年的孩子
const alone = () => !married() && !withKids() && !S.flags.oldLive && !withParents() && !kidsAlive().some(k => k.age < 18 && withMe(k));
const noParents = () => !S.fam.mom.alive && !S.fam.dad.alive;
const leftBehind = () => !!S.flags.lb && S.age < 16;
// 留守时在外打工的是谁（父母去世时 family.ts 的 parentGone 会跟着改）
const outW = () => S.flags.lbWho === 'both' ? '爸妈' : S.flags.lbWho === 'dad' ? '爸爸' : '妈妈';
// 小时候在身边的父母：在世，而且不在外打工
// 父母离了婚的：不跟着生活的那一位也不在身边
const momHome = () => mom() && !(leftBehind() && S.flags.lbWho !== 'dad') && !(S.flags.parDiv && S.flags.parDivWith === 'dad');
// 留守长大的：十六岁以后不算留守了（leftBehind），可在家读书的那几年，在外打工的妈妈也还没回来
const momOut = () => !!S.flags.lb && S.flags.lbWho !== 'dad' && !S.indep && S.age <= 18;
// 一起过日子的妈妈：父母离婚后你跟着爸爸的，妈妈另过（「回家妈妈做菜」「和家里视频，妈妈说」「妈妈煮了长寿面」都不是她）
const momKin = () => mom() && !(S.flags.parDiv && S.flags.parDivWith === 'dad');
const dadHome = () => dad() && !(leftBehind() && S.flags.lbWho !== 'mom') && !(S.flags.parDiv && S.flags.parDivWith !== 'dad');
const homeW = () => momHome() && dadHome() ? (S.flags.parDiv ? null : '爸妈') : momHome() ? '妈妈' : dadHome() ? '爸爸' : null;
// 孩子：「孩子们」要两个以上
const nKids = () => kidsAlive().length;
const kidsW = () => nKids() >= 2 ? '孩子们' : '孩子';
// 跟着你过的孩子：离婚后跟着对方的、送回老家的（content/kids.ts 的 withMe）不算。写「送孩子上学」「家长群」「下楼看月亮」之前先看这个
const youngKids = () => kidsAlive().some(k => k.age < 12 && withMe(k));
const schoolKids = () => kidsAlive().some(k => k.age >= 6 && k.age < 18 && withMe(k));
// 跟着你过的孩子里有这个年纪的（「进入青春期」「送孩子上学」先看孩子多大）
const kidAt = (lo: number, hi: number) => kidsAlive().some(k => withMe(k) && k.age >= lo && k.age <= hi);
// 不在身边、在老家的孩子里有这个年纪的：w 是跟着谁（home 老人或者住校，pt 另一半）
const farAt = (lo: number, hi: number, w?: 'home' | 'pt') => kidsAlive().some(k => !k.ex && !!k.away && (!w || k.away === w) && k.age >= lo && k.age <= hi);
// 和配偶住在一座城市（两地分居的不写「留一盏灯」「晚饭后在小区里走走」）
const near = () => married() && S.fam.partner.city === S.loc.city;
const grownKids = () => kidsAlive().some(k => k.age >= 22);
const grownN = () => kidsAlive().filter(k => k.age >= 18).length;
// 在世的哥哥姐姐怎么称呼：「哥哥」「姐姐」「哥哥们」「姐姐们」「哥哥姐姐」，没有是 null（只有弟弟妹妹的不算）
const elderW = () => {
  const e = sibsAlive().filter(x => x.rel === '哥哥' || x.rel === '姐姐');
  if (!e.length) return null;
  if (e.length === 1) return e[0].rel;
  return e.every(x => x.rel === '哥哥') ? '哥哥们' : e.every(x => x.rel === '姐姐') ? '姐姐们' : '哥哥姐姐';
};
// 在城里租房住：没有这座城市的房子，不在农村（住自建房），不和子女同住、不住养老院、不跟父母住；
// 在老家还有父母、父母有自己的房子的，算住在家里
const renting = () => S.indep && !(S.house && S.house.city === S.loc.city) && !rural() && !S.flags.oldLive && !S.flags.grandHelp && !S.flags.parWithMe
  && (awayFromHome() || !anyParent() || S.famHouse?.type === 'rent');
// 住厂里、工地的宿舍：没成家的工人（career.ts 的 DORM_JOBS），和租房、「续租」不同时写
const dorm = () => inDorm() && !married();
// 老同学聚的地方：老家是农村、在老家长大的在镇上
const oldHaunt = () => S.home.kind === 'rural' && (!S.flags.mig || S.flags.migBack) ? '镇上的饭馆' : '以前常去的那家饭馆';
// 冬天会不会下雪（两广、海南、福建、云南大多不下）；冬至吃饺子是北方的习惯，南方多吃汤圆
const NO_SNOW = new Set(['GD', 'GX', 'HI', 'FJ', 'YN']);
const NORTH = new Set(['HE', 'SX', 'NM', 'LN', 'JL', 'HL', 'SD', 'HA', 'SN', 'GS', 'NX', 'QH', 'XJ', 'BJ', 'TJ']);
const snowy = () => !NO_SNOW.has(S.loc.p);
const northern = () => NORTH.has(S.loc.p);
const poor = () => S.q <= 2;
const flush = () => S.money > 50e4;
const broke = () => S.indep && (S.debt || 0) > S.money;
const city = () => S.loc.city;

/** 从满足条件的几句里挑一句：[条件, 文字] 或直接文字。每一句一生只写一次；都写过了就这次不写（日常是底色，宁少勿重复，见 AGENTS.md「不重复」）。
 *  年节这种年年有的，靠一句句随年纪、处境变：小时候抢红包，长大了在群里发红包，老了看孙辈抢 */
// 记的是「哪一条的第几句」，不是写出来的字：「53岁生日，以前每年都是刘家豪记着……」和三十年后再婚又丧偶的
// 「85岁生日，以前每年都是刘一鸣记着……」是同一句话，换了名字、岁数、你/你们也不能再写一遍
// 每一句还要是这一生手里的牌（deck.ts 的 dayHand）：不在手里的这一生一般读不到，只有补牌（spare，见 planDaily）时才从牌堆里拿
let cur = '', dry = false, spare = false, dryN = 0;
function say(...xs: (string | [unknown, string])[]): string | null {
  const used = (S.dayDone ||= {});
  const fresh: [string, string][] = [];
  xs.forEach((x, i) => { const k = `${cur}.${i}`; if ((typeof x === 'string' || x[0]) && used[k] == null) { const t = typeof x === 'string' ? x : x[1]; if (spare || dayHand(k, t)) fresh.push([k, t]); } });
  if (!fresh.length) return null;
  if (dry) { dryN = fresh.length; return DRY; }
  const [k, t] = pick2(fresh);
  used[k] = S.age;
  return t;
}

// ===== 年节：按公历月份放进这一年 =====
// 一个「年龄年」从生日那个月开始：公历 m 月对应这一年的进度
const atMonth = (m: number) => ((((m - S.birthMonth) % 12) + 12) % 12 + rnd2()) / 12;

interface DayItem { ok?: () => boolean; text: () => string | null; gap?: number; once?: boolean }

const SPRING: DayItem = {
  ok: () => S.age >= 1,
  text: () => {
    // 民族、地方的过年（content/origin.ts）：四成的年份先从这些里挑；信伊斯兰教的人家不过春节（只放假），只写这些，写完了就不写
    const loc = springLocal(), og = () => { cur = 'springOg'; const t = say(...loc); cur = 'spring'; return t; };
    if (springOnly()) return loc.length ? og() : null;
    // 「第一个春节」要真是第一个：后走的那一位走了一年以内（春节不是年年都写，原来第三年才轮到，也写「第一个」）
    const gone = Math.max(S.fam.mom.diedAt ?? -99, S.fam.dad.diedAt ?? -99);
    if (noParents() && S.age >= 18 && !S.dayDone?.springAlone && S.age - gone <= 1) { (S.dayDone ||= {}).springAlone = S.age; return '父母走后的第一个春节。年夜饭照样做了一桌，可你总觉得少了点什么。'; }
    if (loc.length && chance2(0.4)) { const t = og(); if (t) return t; }
    const ow = outW(), pw = famW(), gk = grownN();
    // 腊月里说了今年不回去（content/kid.ts 的回响 echoNY）：这个春节只写在外面过的年
    const go = S.flags.nyStay !== calYear();
    if (!go) { cur = 'springStay'; return say([anyParent(), `除夕夜，你在${city()}煮了一袋速冻饺子，开着视频，和家里隔着屏幕一起看春晚。`], '大年初一的街上空荡荡的，你走了很远，才找到一家开着门的小馆子。'); }
    // 跑车的人：外卖骑手、网约车司机
    const gigW = S.job === 'rider' ? '送外卖' : '跑车';
    return say(
      [S.age < 6 && leftBehind(), `过年了，在外打工的${ow}回来了。你躲在${carer()}身后，过了好几天才肯让${pron(ow)}抱。`],
      [S.age < 6 && !S.flags.lb && mom(), '过年了。大人们把你抱来抱去，红包塞满了口袋，最后都被妈妈收走了。'],
      [S.age < 6, '第一次看到放烟花，你捂着耳朵又舍不得走。'],
      [S.age >= 6 && leftBehind(), `${ow}腊月二十八才到家。你一整天都跟在${pron(ow)}后面，生怕一眨眼${pron(ow)}又走了。`],
      // 妈妈在身边；这一年压岁钱是你自己拿的主意（content/kid.ts 的「压岁钱」）就不写
      [S.age >= 6 && S.age < 18 && momHome() && !momOut() && S.done.dec_kidMoney !== S.age, '压岁钱刚拿到手，妈妈就说“我先帮你存着”。'],
      [S.age >= 6 && S.age < 18 && rural(), '大年初一跟着大人挨家挨户拜年，口袋里塞满了瓜子和糖。'],
      [S.age >= 6 && S.age < 18 && !rural(), '城里不让放鞭炮，除夕夜一家人守着电视看春晚，十二点一过都去睡了。'],
      [S.age >= 6 && S.age < 18 && student(), '寒假作业还剩一大半，过年这几天谁也顾不上管你。'],
      [student() && S.age >= 18 && apart() && momKin(), '放寒假回家，妈妈每天变着花样做菜，一周胖了三斤。'],
      [working() && apart() && together(), '抢了好几天的票，终于挤上了回家的车。到家时爸妈已经在路口等着了。'],
      [working() && apart() && momKin(), `今年没抢到票，在${city()}过年。除夕夜和家里视频，妈妈一直说“没事，明年早点抢”。`],
      [working() && apart() && S.money > 0, '回家前特意买了新衣服、拎了几箱礼品。在外面过得怎么样，过年这几天总要撑一撑。'],
      [['rider', 'driver'].includes(S.job) && awayFromHome(), `春节期间单价高，你留在城里没回家。除夕夜的街上空荡荡的，只有你们这些${gigW}的人。`],
      [['factory', 'migrant', 'skilled', 'build'].includes(S.job) && awayFromHome(), `${S.job === 'build' ? '工地停工' : '厂里放假'}早，你提前半个月就回了老家，在家里待到正月十五才走。`],
      // 说了不打算结婚的，家里慢慢不催了（抉择 single）：不再写催婚
      [single() && !S.flags.noWed && !justLost() && S.age >= 25 && S.age < 40, '饭桌上，亲戚们又问起有没有对象。你低头扒饭，假装没听见。'],
      [single() && !S.flags.noWed && !justLost() && S.age >= 28 && S.age < 40, '今年过年，你提前想好了一套说辞应付亲戚。结果还没开口，就被安排了两场相亲。'],
      [working() && S.age >= 22 && S.age < 35, '饭桌上，表哥问你一个月挣多少。你报了个数，他笑了笑没说话。'],
      // 两边老家在一个省，才能除夕一家、初二一家；不在一个省的，结婚后头一个春节就定了回谁家（抉择 newyear）
      [married() && S.age < 50 && anyParent() && S.fam.partner.home === S.home.p, '今年回谁家过年，你们商量了半个月，最后决定除夕在一家、初二去另一家。'],
      // 老家在农村、人在外面，家里还有人
      [kidsAlive().some(k => k.age >= 2 && k.age < 12 && withMe(k)) && awayFromHome() && S.home.kind === 'rural' && anyParent(), '带着孩子回老家过年。孩子不习惯旱厕和冷屋子，哭了好几回。'],
      // 孩子在老家（content/kids.ts）：回去过年就是回去看孩子
      [farAt(7, 14, 'home') && !!gpWord(), `回老家过年。孩子的寒假作业摊在桌上，你翻了翻，好几页的签字都是${gpWord()}一笔一画写的「阅」。`],
      [farAt(4, 13, 'home') && awayFromHome(), '大年初六要走了。前一天晚上，孩子把你的鞋藏了起来，藏在床底下最里面。'],
      [youngKids(), '孩子收到一堆红包，你又一个个原样包了回去。'],
      // 孩子回来过年：不和孩子住在一起（withKids）、不住养老院才说得上「回来」
      // 不忙着回来的，是在外地的那几个（同城的说不上「不回来过年」）
      [old() && outKids().length > 0 && !withKids() && !S.flags.oldLive, outKids().length >= 2 ? '孩子们都回来了，屋子里一下子满了。你从早忙到晚，累，但高兴。' : `${outKids()[0]?.name}回来过年了，屋子里一下子热闹起来。你从早忙到晚，累，但高兴。`],
      [old() && farKids().length > 0 && !withKids() && !S.flags.oldLive, `${kidsN(farKids())}说今年工作忙，不回来过年了。你炖了一锅肉，吃了三天。`],
      [old() && withKids(), `在${hostW()}家过年。年夜饭你想下厨，被推出了厨房，只好坐在客厅里剥蒜。`],
      [old() && widowed() && !inHome() && S.flags.widowed != null && S.age - S.flags.widowed <= 5, '老伴走后的春节格外安静。你照着老习惯，多摆了一副碗筷。'],
      [inHome(), '养老院里过年，食堂包了饺子，走廊上挂了一串红灯笼。能回家的老人都被接走了，留下的几个凑了一桌。'],
      [old() && nKids() === 0 && alone(), '一个人过年。邻居送来一盘饺子，你们在门口聊了很久。'],
      [S.age >= 30 && together(), '爸妈又老了一些。吃完年夜饭，你发现爸爸已经靠在沙发上睡着了。'],
      [S.age >= 30 && !bothParents() && dad(), '爸爸又老了一些。吃完年夜饭，你发现他已经靠在沙发上睡着了。'],
      [S.age >= 30 && !bothParents() && mom(), '妈妈又老了一些。吃完年夜饭，她坐在沙发上看春晚，看着看着就睡着了。'],
      // 红包：小时候被收走（上面），年轻时在群里抢，后来轮到你发，老了看孙辈抢
      [S.age >= 18 && S.age < 30, '除夕夜，家族群里的红包一个接一个，你抢到的加起来不到五块钱。'],
      [S.age >= 30 && S.age < 55 && working(), '家族群里轮到你发红包了。两百块分成二十个，几秒钟就被抢光了，下面刷了一排「谢谢老板」。'],
      [S.age >= 25 && S.age < 50 && S.indep, '给亲戚家的小孩包压岁钱，一个两百。孩子转身就交给了大人，跟你小时候一模一样。'],
      [old() && (S.flags.grandkids || 0) >= 2 && gkAge() >= 8, '除夕夜在家族群里发了个红包，看着孙辈们抢，一个人对着手机笑。'],
      [S.age >= 6 && S.age < 18, '除夕夜说好要守岁，你撑到十一点就在沙发上睡着了。'],
      [S.age >= 6 && S.age < 14 && dadHome(), '贴春联的时候，你负责递胶带，爸爸在梯子上问“正不正”。'],
      // 二十出头还轮不到「谁结婚了」（法定婚龄男 22、女 20）；跟着爸妈在城里长大的，老同学不在镇上
      [S.age >= 18 && S.age < 22, `大年初二，几个老同学约在${oldHaunt()}。有人在读大学，有人已经上班了，聊着聊着，话题就岔开了。`],
      [S.age >= 22 && S.age < 30, `大年初二，几个老同学约在${oldHaunt()}，聊着聊着就聊到了谁结婚了。`],
      // 七天假是上班的人才有；最后一天收拾行李，说明人在外地
      [S.age >= 22 && S.age < 60 && unit() && awayFromHome(), '七天假：前三天走亲戚，后三天在床上躺着，最后一天收拾行李。'],
      [S.age >= 22 && working() && !!pw && S.money > 0, `给${pw}包了个红包，${pron(pw)}推辞了半天才收下。`],
      // 春晚：小时候守着看（上面），中年边包饺子边看，后来认识的演员越来越少
      [S.age >= 30 && S.age < 50 && !alone(), '大年三十，一家人边包饺子边看春晚，小品一个也没记住。'],
      [S.age >= 50 && S.age < 75, '春晚里的演员，你认识的越来越少了。看到一个老面孔出来，你对着电视说了一句：「他也老了。」'],
      [S.age >= 75, '春晚还开着，你在沙发上睡着了。醒来的时候，晚会已经唱到了最后一首歌。'],
      [S.age >= 40 && S.age < 65 && married(), '年夜饭在你们家做，一大家子十几口人，你在厨房里忙了一整天。'],
      [rural() && S.age >= 18, '村里过年的人越来越少，很多房子的门一年只开这几天。'],
      [old(), '正月里来拜年的人来来往往，你常常记不清谁是谁家的孩子了。'],
      [old() && rural(), '过完年，村里的年轻人又都走了，村口只剩下几个老人晒太阳。'],
    );
  },
};
const HOLIDAYS: (DayItem & { id: string; m: number[] })[] = [
  { id: 'qingming', m: [4], ok: () => S.age >= 6, text: () => say(
    // 上坟烧纸是汉族的清明（蒙古族也上坟，不烧纸）；信伊斯兰教的人家、藏族不过清明（content/echoes.ts 的 rite）
    [rural() && rite() === 'han', `清明节，跟着家里人${plainHome() ? '去村外的祖坟地' : '上山'}扫墓。大人在坟前烧纸，小声说着家里这一年的事。`],
    [!rural() && S.age < 18 && student(), '清明放了三天假。作业写了一半，剩下的时间都在玩手机。'],
    [noParents() && S.age >= 30 && (rite() === 'han' || rite() === 'mongol'), `清明${awayFromHome() ? '回去' : ''}给父母扫墓。墓碑前的照片，比你记忆里的他们年轻。`],
    [S.age >= 18 && awayFromHome() && !noParents() && (rite() === 'han' || rite() === 'mongol'), '清明没能回去扫墓，家里人在群里发了几张照片。'],
    [old() && (rite() === 'han' || rite() === 'mongol'), '清明去给老朋友们扫墓。一年比一年走得慢，要去的地方却一年比一年多。'],
    [S.age >= 6 && S.age < 15 && rural(), '清明前后，跟着大人去田埂上挖野菜，回来包了一顿荠菜饺子。'],
    [!rural() && S.age >= 22 && S.age < 60, '清明放假，天气好，城里的公园里全是放风筝的人。'],
    [S.age >= 18 && S.age < 60 && rite() === 'han' && !noParents() && !awayFromHome(), '清明跟着家里人去扫墓，路上堵了两个钟头。到了坟前，大人们都不说话了。'],
  ) },
  { id: 'childrenDay', m: [6], ok: () => S.age >= 3 && S.age <= 12, text: () => {
    const hw = homeW(), ow = outW();
    return say(
      [inKg(), '六一儿童节，幼儿园开联欢会，你脸上画了一颗红五角星，表演完领到一袋零食。'],
      [S.age > 6 && student(), '六一儿童节，学校放了半天假，下午全班一起看电影。'],
      [S.age > 6 && !rural() && !!hw, `六一儿童节，${hw}带你去商场，答应给你买一样东西，你挑了一个小时。`],
      [rural() && S.school === '小学', '六一儿童节，村小学排了一个节目，你站在最后一排，只记住了第一句词。'],
      [leftBehind(), `六一儿童节，${ow}打来电话，说给你寄了新衣服，过几天就到。`],
      [S.age >= 6 && student(), '六一儿童节，学校发了一个笔记本和一支笔。你舍不得用，压在了抽屉最底下。'],
      [inKg(), '六一儿童节，幼儿园请家长来看表演。你在台上一直往下找人，找到了就笑，动作全忘了。'],
    );
  } },
  { id: 'lantern', m: [2, 3], ok: () => S.age >= 2 && S.age <= 14, text: () => say(
    [S.age < 7, '元宵节，大人给你买了一盏兔子灯，你提着它在院子里转了一圈又一圈。'],
    [rural(), '元宵节，村里耍龙灯，你跟在队伍后面跑了半个村子。'],
    [!rural(), '元宵节，一家人吃了汤圆，你一口气吃了八个。'],
    [S.age >= 7, '元宵节晚上去看灯会，猜中了一个灯谜，换到一支铅笔。'],
    [S.age >= 6, '元宵节跟着大人去逛庙会，糖葫芦一手一串，回家的时候粘了一袖子。'],
    [S.age >= 8 && !rural(), '元宵节晚上，楼下有人放烟花。你趴在窗户上看，一直看到最后一朵也灭了。'],
  ) },
  { id: 'winterBreak', m: [1, 2], ok: () => S.age >= 6 && S.age <= 14 && student(), text: () => say(
    '寒假作业本上画满了小人，题目一道都还没做。',
    `放寒假了，每天睡到中午，被${carer()}从被窝里拎起来。`,
    [rural(), '寒假里帮家里杀年猪，你负责按住猪尾巴。'],
    [!rural() && !S.flags.mig && S.q >= 3, '寒假报了一个冬令营，每天在冰场上摔跤。'],
    '寒假的最后一天晚上，你把作业摊了一床，一边写一边哭，大人在旁边一边骂一边帮你对答案。',
  ) },
  { id: 'dragon', m: [6], ok: () => S.age >= 3, text: () => {
    const gk = grownN();
    return say(
      [S.age < 12, '端午节，外婆包的粽子，你只吃了里面的肉。'],
      [S.age >= 18 && apart() && momKin(), '端午节，妈妈寄来一箱自己包的粽子，快递路上压扁了几个。'],
      [S.age >= 18 && unit(), `端午节${unitW()}发了一盒粽子，你转手送给了楼下的保安。`],
      // 给孩子寄：孩子成年了、不住在一起
      [old() && outKids().length > 0 && !S.flags.oldLive && !withKids(), farKids().length >= 2 ? '端午节包了一大锅粽子，给几个孩子各寄了一袋。' : farKids().length ? `端午节包了一大锅粽子，给${farKids()[0].name}寄了一大袋。` : `端午节包了一大锅粽子，${kidsN(outKids())}来吃饭，走的时候${outKids().length >= 2 ? '一人' : ''}拎走了一大袋。`],
      [S.age >= 12 && S.age < 18, '端午节放了一天假。你一口气吃了三个粽子，下午才想起来作业还没动。'],
      [rural() && S.age >= 3 && S.age < 14, `端午节，${carer()}在门框上插了一把艾草，又在你手腕上系了一根五彩绳，说要戴到下第一场雨。`],
      [!northern() && S.age >= 18 && S.age < 65, '端午节去河边看龙舟赛，锣鼓敲得震天响。你站在人堆后面，只看见了一截船头。'],
      [married() && S.age < 60, `端午节，${S.fam.partner?.name}非要自己包粽子。包出来的一半散了，你们就着锅吃了一晚上的糯米饭。`],
    );
  } },
  { id: 'summer', m: [7, 8], ok: () => S.age >= 6 && S.age < 18 && student(), text: () => {
    const ow = outW();
    return say(
      [rural(), '暑假在家帮忙干活，傍晚和伙伴们去河边抓鱼。'],
      [leftBehind(), `暑假去了${ow}打工的城市。${pron(ow)}白天上班，你一个人在出租屋里看了一个月电视。`],
      [!rural() && !S.flags.mig && S.q >= 3, '暑假被安排了两个补习班，中间还去了一趟海边。'],
      // 跟着爸妈在城里打工的随迁孩子：暑假没人带
      [!!S.flags.mig && !leftBehind() && !!homeW(), `暑假${homeW()}白天上班，你跟着去了几回，趴在${pron(homeW())}干活的地方写作业。`],
      [!rural(), '暑假的下午，空调、西瓜和手机。作业留到了最后一个星期。'],
      '暑假作业最后三天才开始赶，晚上写到一点。',
      [S.age >= 12, '暑假最热的那几天，你躲在家里吹风扇，切开一个西瓜，一个人吃掉了一半。'],
      [rural() && S.age < 15, '暑假的晚上在院子里乘凉。蚊香点了一盘又一盘，大人们摇着扇子说话，你听着听着就睡着了。'],
    );
  } },
  { id: 'kaixue', m: [9], ok: () => S.school === '小学' || S.school === '初中' || S.school === '高中', text: () => say(
    '开学了，换了新的班主任。第一天就布置了一篇作文：《我的暑假》。',
    [S.school === '高中', '开学第一周就是摸底考试，你的名字排在了中间。'],
    [S.school === '小学', `开学领了新课本，回家让${carer()}帮忙包书皮。`],
    [rural() && S.school === '初中' && !!S.flags.board, `开学了，背着一周的口粮去${S.flags.kid?.kidCounty === 'county' ? '县城' : '镇上'}住校。`],
  ) },
  { id: 'teacher', m: [9], ok: () => S.job === 'teacher', text: () => say(
    '教师节，学生们送了一张手写的贺卡，你夹在了教案里。',
    '新学期开学，带了一个新班。点名的时候，你已经能记住一半的名字。',
  ) },
  { id: 'midautumn', m: [9, 10], ok: () => S.age >= 6, text: () => {
    const pw = famW(), ow = outW(), us = married() || nKids() > 0 ? '你们' : '你', gk = grownN();
    return say(
      [S.age < 18 && !leftBehind(), '中秋节，一家人在阳台上吃月饼。你只挑蛋黄的吃。'],
      [leftBehind(), `中秋节，${ow}没有回来。你和${carer()}分了一个月饼，电话里说了几句就挂了。`],
      [S.age >= 18 && apart() && momKin() && !married(), '中秋节一个人在外面，给家里打了个电话。妈妈说月饼给你留着呢。'],
      [withParents() && !!pw, `中秋节，${pw}跟${us}一起过。饭后一家人在楼下散步，老人走得慢，${us}也放慢了脚步。`],
      [unit(), `中秋节${unitW()}发了月饼礼盒，盒子很大，月饼很小。`],
      [married() && youngKids(), '中秋晚上带着孩子下楼看月亮，孩子问月亮上有没有人。'],
      [old() && farKids().length >= 2, '中秋节，孩子们打来视频电话，屏幕里一家家的人轮流跟你说话。'],
      [old() && farKids().length === 1, `中秋节，${farKids()[0]?.name}从${farKids()[0] ? kidCity(farKids()[0]) : ''}打来视频电话，问你月饼吃了没有。`],
      [working() && S.age >= 22 && S.age < 60, '中秋节加班。下了班在路边买了一块月饼，站在公交站台上吃完了。'],
      [rural() && S.age < 18, '中秋节，院子里摆了一张小桌，一个月饼切成好几块，一家人分着吃。'],
      [S.age >= 30 && apart() && !!pw, `中秋节回不去，给${pw}寄了一盒月饼。电话里${pron(pw)}说太贵了，下回别买。`],
      [old() && married(), `中秋节晚上，老两口在${rural() ? '院子里' : '阳台上'}坐着，一人掰了半块月饼，说今年的月亮没有往年的圆。`],
    );
  } },
  { id: 'national', m: [10], ok: () => S.age >= 6, text: () => say(
    [S.age < 18 && student(), '国庆七天假，作业发了一大摞。'],
    [S.age >= 18 && S.money > 0 && !old(), '国庆假期哪里都没去，在家睡了七天。'],
    [working() && S.age >= 22 && S.age < 35, '国庆假期，同学结婚，你随了礼、喝了酒，坐最后一班高铁回来。'],
    [married() && youngKids() && working(), '国庆带孩子出去玩了三天，回来比上班还累。'],
    [old(), '国庆节，电视里放着阅兵和晚会，你看着看着就睡着了。'],
    [S.age >= 18 && S.age < 60, '国庆假期去了一趟景区，人比风景多。你在人堆里拍了一张照，只拍到了前面那人的后脑勺。'],
    [S.age >= 22 && apart(), '国庆回了一趟家。七天假，路上就花了两天。'],
    [old() && !inHome() && !rural(), '国庆节，小区门口挂满了小红旗。你下楼的时候，特意绕到大门口看了一眼。'],
  ) },
  { id: 'double11', m: [11], ok: () => S.age >= 16 && S.age < 70, text: () => say(
    '双十一凑满减凑到半夜，第二天发现买的东西大部分用不上。',
    [poor() || broke(), '双十一购物车里放了很多东西，最后只买了一包纸巾。'],
    [married() && kidsAlive().some(k => k.age < 3), '双十一给孩子囤了一年的纸尿裤和奶粉。'],
    [old() && grownN() > 0, '网上看了个广告，买了一个按摩仪，用了两次。孩子说你，你说是打折买的。'],
    [S.age >= 22 && S.age < 50, '双十一抢了一堆东西，快递堆满了门口。拆到最后一个，你已经想不起来它是什么时候买的了。'],
    [S.age >= 50 && grownN() > 0, '双十一，孩子在网上给你下单了一个电饭煲。你说家里的还能用，孩子说早该换了。'],
  ) },
  { id: 'winter', m: [12, 1], ok: () => true, text: () => say(
    [S.age < 12 && rural(), '冬天，屋里没有暖气，你手上长了冻疮。'],
    [S.age >= 3 && S.age < 12 && !rural() && snowy(), '下雪了，你在楼下堆了一个歪歪扭扭的雪人。'],
    [S.school === '高中', '冬天的早晨六点，天还没亮，教室里已经坐满了人。'],
    [['rider', 'driver', 'build'].includes(S.job), `最冷的那几天，你${S.job === 'driver' ? '在车里一坐' : '在外面一站'}就是一整天，${S.job === 'driver' ? '腿都伸不直' : '脸冻得发木'}。`],
    [old(), '入冬以后，你很少出门了。窗台上晒着几个橘子皮。'],
    [S.age >= 18 && S.age < 60 && unit(), '年底了，各种总结、考核和聚餐，一年就这样过去了。'],
    [!alone() && !inHome(), '流感季，家里人轮流发烧，一屋子的咳嗽声。'],
    [S.age >= 14 && snowy(), '第一场雪下来的那天，朋友圈里全是雪景。'],
    northern() ? '冬至吃了饺子，说是吃了不冻耳朵。' : '冬至，家里煮了一锅汤圆，说吃了就又大了一岁。',
    [office() && !!JOBS[S.job].priv, '十二月了，离年度指标还差一截。周末也泡在公司里。'],
    [S.age >= 30 && S.age < 60, '天一冷，膝盖就开始隐隐作痛。'],
    [!rural() && S.age >= 22 && S.age < 60, `${city()}降温了。你翻出去年的羽绒服，口袋里还揣着一张去年的电影票。`],
    [!northern() && !rural() && S.age >= 18, '南方的冬天没有暖气，湿冷往骨头缝里钻。你在被窝里塞了两个热水袋。'],
    [northern() && S.age >= 18 && !rural(), '来暖气的那天，屋里一下子暖和了。你把窗台上的绿萝往里挪了挪。'],
    [married() && youngKids() && snowy(), '下雪了，你陪孩子在楼下堆雪人，自己玩得比孩子还疯。'],
    [old() && !inHome() && snowy(), `冬天的早上起不来，被窝里暖和。你躺着听${rural() ? '院子里' : '楼下'}扫雪的声音，听了半个钟头。`],
    [student() && S.age >= 7 && S.age < 18, '期末考试赶上降温，考场的窗户关不严，你一边哈手一边写字。'],
  ) },
];

// ===== 生日：不是里程碑的年份，偶尔写一句 =====
const BIRTHDAY: DayItem = {
  ok: () => S.age >= 3 && !MILESTONES.includes(S.age),
  text: () => say(
    [S.age < 12 && !leftBehind(), `${S.age}岁生日，许了一个愿，说出来就不灵了。`],
    [S.age < 12 && leftBehind(), `${S.age}岁生日，${carer()}给你煮了一碗长寿面，卧了两个鸡蛋。`],
    [S.age >= 12 && S.age < 18, `${S.age}岁生日，朋友们凑钱买了一个小蛋糕，奶油抹了一脸。`],
    [S.age >= 18 && single() && S.age < 40, `${S.age}岁生日，一个人点了外卖。手机上收到几条祝福，大多是银行和商家发的。`],
    [S.age >= 18 && S.age < 45 && married(), `${S.age}岁生日，${S.fam.partner?.sex === 'M' ? '他' : '她'}订了一家餐厅，你们吃到很晚。`],
    [S.age >= 40 && married(), `${S.age}岁生日，${S.fam.partner?.name}做了一桌菜，买了一个小蛋糕，只插了一根蜡烛。`],
    // 「以前每年都是 Ta 记着」：老伴走后头几年
    [S.age >= 50 && widowed() && alone() && S.flags.widowed != null && S.age - S.flags.widowed <= 3, `${S.age}岁生日。以前每年都是${S.fam.partner?.name}记着，今年没人提，你自己煮了一碗面。`],
    [S.age >= 18 && apart() && mom(), `${S.age}岁生日，妈妈一大早打来电话，第一句是“吃面了没有”。`],
    [S.age >= 18 && momKin() && !apart() && !momOut() && (withParents() || S.age < 30 && !awayFromHome()), `${S.age}岁生日，妈妈一早煮了一碗长寿面，卧了两个鸡蛋。`],
    [S.age % 10 === 0 && S.age >= 30 && S.age < 60, `${S.age}岁了。你对着镜子看了一会儿，发现了几根白头发。`],
    [old() && grownN() > 0, `${S.age}岁生日，${grownN() >= 2 ? '孩子们' : '孩子'}张罗着给你过寿，你嘴上说别折腾，心里高兴。`],
    // 记不清自己多大：八十五岁以后才说得通（原来六十岁就这么写，刚退休、还在上班的人也「不太记得自己的年纪」）
    [S.age >= 85, `${S.age}岁生日。你不太记得自己的年纪了，是别人提醒的。`],
    [old() && S.age < 85 && alone(), `${S.age}岁生日，自己下了一碗面，卧了一个荷包蛋。`],
    [inHome(), `${S.age}岁生日。养老院的食堂给你多加了一个鸡蛋，${married() ? S.fam.partner.name : '同屋的老人'}给你唱了一遍生日歌，调子跑得很远。`],
  ),
};

// ===== 生活片段：按人生阶段和处境挑 =====
const FRAG: Record<string, DayItem> = {
  // 0–5 岁
  toddlerWords: { ok: () => S.age >= 2 && S.age < 6, text: () => say('学会了数到十，见人就数给人听。', '开始问“为什么”，问得大人答不上来。', '最喜欢的玩具是一个旧纸盒子。') },
  toddlerFear: { ok: () => S.age >= 1 && S.age < 6, text: () => say('去打疫苗，进门就开始哭。', '晚上不肯一个人睡，非要开着灯。', `在${rural() ? '院子里' : '楼下'}摔了一跤，膝盖破了皮，哭完又跑去玩了。`) },
  toddlerRural: { ok: () => S.age >= 2 && S.age < 6 && rural(), text: () => say(`跟着${carer()}去赶集，回来时手里攥着一个糖人。`, '在院子里追鸡，被大鹅追着跑了半个院子。', '下雨天在泥地里踩水，回家挨了一顿骂。') },
  toddlerCity: { ok: () => S.age >= 2 && S.age < 6 && !rural(), text: () => say('小区滑梯上排队的小孩比你还多。', '每天晚上要听同一个故事，讲错一个字都不行。', '第一次坐地铁，一直扒着窗户看隧道里的灯。') },
  babyLife: { ok: () => S.age < 2, text: () => say([S.age < 1, '学会了翻身，又学会了爬，家里的东西都得往高处放。'], [S.age < 1, '长了第一颗牙，抓到什么都往嘴里塞。'], [S.age < 1, '第一次吃辅食，糊了一脸米糊。'], '夜里总要醒几次，大人轮流抱着你在屋里走。') },
  toddlerHome: { ok: () => S.age >= 2 && S.age < 6, text: () => say('学会了自己穿鞋，左右总是穿反。', '每天早上要看着大人刷牙，自己也要拿着牙刷比划。', '把家里的锅碗瓢盆全拿出来，敲了一下午。', '躲猫猫的时候，你总是躲在窗帘后面，脚露在外面。', '画了一张全家福，每个人都只有一个圆脑袋和四根棍子。', [!!elderW(), `跟在${elderW()}屁股后面，${elderW() === '哥哥' ? '他' : elderW() === '姐姐' ? '她' : '他们'}去哪你就去哪。`]) },
  toddlerTalk: { ok: () => S.age >= 2 && S.age < 6, text: () => say('问大人：「我是从哪里来的？」大人支支吾吾说是捡来的。', '说要当科学家，过了一个星期又说要当卖冰淇淋的。', '学会了背《静夜思》，见人就背一遍。', '会认几十个字了，路上看见招牌就大声念出来。') },
  kidLife: { ok: () => S.age >= 6 && S.age < 12, text: () => say('换了一颗门牙，把掉下来的牙扔到了房顶上。', '收集了一抽屉的干脆面卡片。', '和同学交换日记本，上面写满了「友谊长存」。', '学会了跳皮筋，一边跳一边念口诀。', '放学路上踩水坑，回家被骂了一顿。', '第一次自己去小卖部买东西，找回来的零钱数了三遍。', [rural(), '和小伙伴去河边摸鱼，裤腿湿到了膝盖。'], [!rural(), '在小区里学会了骑没有辅助轮的自行车。']) },
  kidPlay: { ok: () => S.age >= 6 && S.age < 13, text: () => say('和邻居家的孩子玩捉迷藏，一直玩到天黑被叫回家。', '攒了一整盒卡片，那是你最宝贵的东西。', '养了几只蚕，每天放学都去摘桑叶。', '学会了骑自行车，膝盖上摔破了好几块。', `帮${carer()}去小卖部买酱油，找回的零钱买了一根冰棍。`, [dadHome(), '跟爸爸抢电视遥控器，从来没抢赢过。'], [poor(), '新学期穿的校服是表哥穿剩下的，袖子长了一截。']) },
  teen: { ok: () => S.age >= 12 && S.age < 18, text: () => say('偷偷用零花钱买了一本漫画，藏在床垫底下。', [student(), '和朋友在群里聊到半夜，第二天上课一直打瞌睡。'], [!!homeW(), `第一次和${homeW()}大吵一架，摔门进了自己房间。`], '跟着喜欢的歌手学唱歌，录下来又删掉了。', '个子一下子蹿高了，裤子短了一截。') },
  // 小学、初中
  schoolDay: { ok: () => S.age >= 6 && S.age < 15 && student(), text: () => say('期末考试数学考砸了，回家前在门口站了很久。', '运动会报了 800 米，跑完在操场上躺了半节课。', '班里换座位，你和最好的朋友分开了。', '春游去了公园，带的零食比午饭还多。', '上课传纸条被抓，在走廊里站了一节课。', '学校组织看电影，回来要写观后感。', `家长会后，${carer()}回来脸色不太好看。`) },
  // 村小走着去（开学那天写过走多远，这里不再报时间）；初中住校的写宿舍，走读的写骑车（schedule.ts 的 S.flags.board）
  schoolRural: { ok: () => S.age >= 6 && S.age < 15 && rural() && student(), text: () => {
    const pri = S.school === '小学', mid = S.school === '初中', board = mid && !!S.flags.board;
    return say(
      [pri, plainHome() ? '上学的那条田埂走了好几年，哪一段下雨会积水、哪户人家的狗会叫，你闭着眼都知道。' : '上学的那条山路走了好几年，哪块石头会晃、哪户人家的狗会叫，你闭着眼都知道。'],
      [pri, '学校的英语老师同时教语文和音乐。'],
      [pri || mid && !board, '下大雨，学校提前放学，你和同学们踩着泥回家。'],
      [board, '宿舍十几个人一间。熄了灯，还有人躲在被子里打着手电看书。'],
      [mid && !board, '每天骑车去镇上上学，下雨天裤腿上全是泥点。'],
    );
  } },
  // 托管班是小学生的事；挂过钥匙、自己回家的（events.ts 的 keyKid），不再倒回去写托管班。周末上补习班的是城里家里过得去的，跟着爸妈打工的随迁孩子不算
  schoolCity: { ok: () => S.age >= 6 && S.age < 15 && !rural() && student(), text: () => say([S.age <= 10 && S.done.keyKid == null, '放学后先去托管班，写完作业才被接回家。'], '同学过生日请全班吃蛋糕，回家你也想要。', [!S.flags.mig && S.q >= 3, `周末的补习班在商场里，补完课${carer()}会带你去吃一顿好的。`]) },
  // 高中、中职
  highSchool: { ok: () => (S.school === '高中' || S.school === '复读') , text: () => say('月考排名贴在教室后面，你看了一眼就走开了。', '晚自习偷偷在课本下面看小说。', '食堂的饭永远是那几样，你每天都要排队抢鸡腿。', '体育课被数学老师占了。', '你的书桌上堆的书，比你坐着还高。') },
  // 职高的日子按学的专业写（原来学护理、学计算机的也「第一次自己拆装发动机，满手油污」）
  vocational: { ok: () => S.school === '职高', text: () => {
    const v = S.flags.vocMj || '', shop = ['数控技术', '汽车维修', '计算机应用', ''].includes(v);
    return say([v === '汽车维修' || !v, '实训课上第一次自己拆装发动机，满手油污。'], [v === '汽车维修', '实训车间里停着几辆报废的旧车，一个班轮流钻到车底下，看谁先找到漏油的地方。'],
      [v === '数控技术', '实训课上第一次开数控车床，车出来的零件差了两丝，老师拿卡尺一量，扔回了料框。'], [v === '数控技术', '车间里的机床一响，说话就得喊。下了实训课，耳朵还嗡嗡的。'],
      [v === '护理', '穿上护士服去医院见习，跟着老师一间一间病房地走。第一次在假人身上扎针，你的手一直在抖。'], [v === '护理', '护理课上练铺床，四个角要折成一样的直角。你铺了一下午，老师才点了头。'],
      [v === '学前教育', '去幼儿园见习，一个小朋友抱着你的腿不撒手，喊你「老师」。你愣了一下，才反应过来是在叫你。'], [v === '学前教育', '舞蹈、钢琴、简笔画一样都不能落下。宿舍里每天晚上都有人对着墙练儿歌。'],
      [v === '计算机应用', '实训课上拆装电脑，一台主机拆开又装上，按下开关，屏幕亮了。'], [v === '计算机应用', '学校机房的电脑老得卡，你们一边等它开机，一边比谁打字快。'],
      [v === '烹饪', '刀工课上切了一下午的土豆丝，老师拿起一根对着光看了看，说还不够细。'], [v === '烹饪', '颠勺练得手腕都肿了。周末回家给家里人炒了一盘菜，盐放多了，大家还是吃完了。'],
      [v === '电子商务', '实训课上给网店拍货，一件衣服挂在白墙前拍了几十张，修图修到晚上。'], [v === '电子商务', '学校和一家网店合作，你们轮流在直播间里当助播，嗓子喊哑了，卖出去十几单。'],
      [v === '会计', '会计课上练点钞，一沓练功券点得飞快，老师在旁边掐着表。你的手指头磨出了茧。'], [v === '会计', '借方、贷方、记账凭证，作业本上画了一学期的表格。'],
      [v === '美容美发', '实训课上第一次给真人剪头发，是同学自己送上门的。剪完以后，他戴了一个星期的帽子。'], [v === '美容美发', '对着假人头练了一学期的吹风，胳膊酸得抬不起来。'],
      [shop, '班里一半的人在想毕业以后去哪个厂。'], [!shop, '班里的人聊的都是毕业以后去哪儿上班，有人说要去大城市。'], [rural() || S.home.kind === 'rural', '周末去镇上的网吧，一坐就是一个下午。']);
  } },
  // 大学
  college: { ok: () => ['大专', '本科', '硕士'].includes(S.school), text: () => say('期末周，图书馆一大早就占满了座。', '选课系统一开放就崩了，你抢到的全是没人要的课。', '社团招新，你加了三个，最后只去了一个。', '宿舍夜聊聊到天亮，第二天的早课全宿舍都没去。', [awayFromHome(), '国庆没回家，和室友坐了一夜的硬座去邻省玩，回来的时候嗓子都哑了。'], '在食堂吃饭时，看到招聘会的海报贴满了一面墙。',
    '早八的课，闹钟响了三遍，你踩着上课铃冲进了教室，坐下才发现袜子穿反了。', '快递站门口排了三十多个人，你拿着取件码，等了二十分钟领到一包纸巾。',
    '食堂打菜的阿姨手一抖，半勺肉又回到了锅里。', '宿舍十一点断电，你们点着台灯赶作业，台灯也没电了。', '小组作业四个人，最后是你一个人做完的PPT。',
    '学校里有一只橘猫，谁都喂，胖得跳不上花坛。', '水课点名，全班到了一半，老师说：「没来的同学，替我谢谢他们。」', [S.school === '本科' || S.school === '硕士', '在图书馆最里面的那排书架上，翻到一本几十年前的旧书，借书卡上签着好几个名字。']) },
  // 上班
  commuteBig: { ok: () => office() && big(), text: () => say('早高峰的地铁挤不上去，你等了三趟。', '通勤单程一个半小时，你在地铁上刷完了一整部剧。', [renting() && S.done.firstRent != null, '房东说下个月房租要涨三百。'], '加班到十点，楼下的便利店成了你的食堂。') },
  commute: { ok: () => office() && !big(), text: () => say('每天骑电动车上下班，下雨天一身湿。', '周一的例会开了两个小时，讲的和上周差不多。', '同事离职了，他的活分到了你头上。', '年终奖比去年少了一些，大家都没说什么。', `${unitW() === '公司' ? '公司' : '单位'}团建去爬山，领导走在最前面，大家只好跟着。`, '工作群里的消息半夜还在响。') },
  factory: { ok: () => ['factory', 'migrant', 'skilled'].includes(S.job), text: () => say('流水线换了新的机器，产量指标又涨了。', [dorm(), '宿舍里有人走了，又来了新人，你已经记不住名字。'], '下了夜班，在厂门口的早点摊吃一碗粉，回去倒头就睡，醒来天又黑了。', '厂门口的小饭馆换了老板，菜少了，价钱没变。') },
  site: { ok: () => S.job === 'build', text: () => say('工地换到了城市另一头，每天坐一个小时的车。', '工头说这个月的钱下个月一起结。', '工友们在工棚里一起看手机里的家人。') },
  rider: { ok: () => S.job === 'rider' || S.job === 'driver', text: () => say('平台又调了规则，同样跑一天，到手少了一些。', [S.job === 'rider', '电动车的电池不行了，换一块要一千多。'], [S.job === 'driver', '车该保养了，换了机油和刹车片，一个星期白跑。'], [S.job === 'rider', '有一单送晚了，被顾客投诉，那一单白跑了。'], [S.job === 'driver', '一个乘客给了差评，这个月的奖励没了。'], '在路边等单的时候，和同行聊起各自老家的事。') },
  farmer: { ok: () => S.job === 'farmer', text: () => say('今年雨水好，地里的收成还不错。', '化肥又涨价了，算下来一亩地挣不了几个钱。', '村里的年轻人都出去了，农忙时只能请邻村的人帮忙。', '赶集时卖了几筐菜，换回了一袋米和一桶油。') },
  shop: { ok: () => S.job === 'shop' || S.job === 'boss', text: () => say('隔壁新开了一家同样的店，你这个月的生意少了一截。', '店里从早开到晚，一年到头没有休息日。', '房东要涨租金，你算了半天，决定再撑一年。') },
  // 夜班是医生护士的；老师的是晚自习
  publicJob: { ok: () => ['civil', 'teacher', 'doctor', 'nurse'].includes(S.job), text: () => say('又要迎接检查，写了一个星期的材料。', '单位组织体检，你的报告上多了一个箭头。', [['doctor', 'nurse'].includes(S.job), '值了一个夜班，第二天下午才睡醒。'], [S.job === 'teacher', '晚自习下课，你最后一个走出教学楼。保安老张冲你点了点头。']) },
  jobless: { ok: () => S.job === 'seeking' && S.age >= 18, text: () => say('投出去的简历大多没有回音。', [apart(), '白天在家投简历，晚上不太敢接家里的电话。'], [!apart() && !!famW(), `白天在家投简历。吃饭的时候${famW()}不问，你也不说。`], '去面试，等了两个小时，聊了十分钟。') },
  // 感情与家
  // 一个人过的日子：家里有跟着你的孩子的（离了婚、丧偶带着孩子）不是「一个人吃」「单身桌」
  singleLife: { ok: () => single() && S.age >= 23 && S.age < 50 && !justLost() && !kidAt(0, 17), text: () => say('周末一个人去看了场电影，散场时外面下雨了。', '朋友结婚，你坐在“单身桌”。', '学会了做几个菜，一个人吃也要好好吃。', '深夜刷到老同学晒娃的照片，点了个赞。') },
  // 说过不打算结婚、后来又和人走到一起的，不再写一个人的日子
  soloLife: { ok: () => !!S.flags.noWed && single() && S.age >= 33, text: () => say('一个人去了趟云南，没跟团，走到哪儿算哪儿。', '给自己买了一份商业养老保险，填受益人那一栏时想了很久。', [S.fam.sibs.some(b => b.alive), '侄子侄女来拜年，你包的红包最厚。'], '周末在家做了三个菜，开了瓶酒，一个人吃得挺好。', [S.age >= 45, '体检报告出来，你一个人去拿，一个人看，一个人去复查。']) },
  dating: { ok: () => !!S.fam.dating, text: () => say(`和${S.fam.dating.name}看完电影，在路边吃了一碗面。`, `${S.fam.dating.name}送了你一个小礼物，你一直放在包里。`, `和${S.fam.dating.name}为了周末去哪儿吵了几句，晚上又和好了。`, `${S.fam.dating.name}记得你随口说过的一家店，周末带你去了。你自己都忘了说过。`,
    `和${S.fam.dating.name}在${city()}的老街上走了一晚上，脚走疼了，谁也没提回去。`, `${S.fam.dating.name}的生日，你提前一个月就开始准备，结果那天下大雨，蛋糕在路上淋湿了。${S.fam.dating.sex === 'M' ? '他' : '她'}笑着说没事，你们在路边把它吃完了。`) },
  marriedLife: { ok: () => married() && S.age < 65, text: () => say([near(), `你和${S.fam.partner.name}为了谁洗碗吵了一架，第二天谁都不记得了。`], `结婚纪念日，${S.fam.partner.name}记得，你忘了。`, [near() && unit() && ptUnit(), `晚饭后和${S.fam.partner.name}在小区里走了几圈，说了说各自单位的事。`], [near() && ptWorks(), `${S.fam.partner.name}加班到很晚，你留了一盏灯。`], [!near(), `${S.fam.partner.name}在视频里给你看新买的窗帘。你说好看，其实屏幕上只看得清一块颜色。`],
    [near(), `${S.fam.partner.name}打呼噜越来越响了。你买了一副耳塞，戴上以后，又觉得太安静了，睡不着。`], [near(), `周末去逛家具城，你和${S.fam.partner.name}为了一张沙发的颜色争了一下午，最后买了第三种颜色。`],
    [near() && !youngKids(), `下班回家，${S.fam.partner.name}已经把饭做好了，坐在桌边等你。你们一边吃一边说今天的事，菜凉了也没察觉。`], `你和${S.fam.partner.name}的手机壁纸，用的是同一张照片。谁也没说过要换。`,
    [near() && S.age >= 35, `${S.fam.partner.name}半夜咳嗽，你迷迷糊糊爬起来倒了一杯温水，放在床头，又睡着了。早上起来，水杯是空的。`]) },
  // 翻身、长第一颗牙、满一百天、学叫人是头一年的事：要有不满一岁的孩子（原来两岁的孩子也「学会了翻身」）
  baby: { ok: () => kidsAlive().some(k => k.age < 3 && withMe(k)), text: () => { const us = married() ? '你们' : '你', b0 = kidsAlive().some(k => k.age < 1 && withMe(k)), b1 = kidsAlive().some(k => k.age < 2 && withMe(k)); return say(`孩子半夜哭醒好几次，${us}${married() ? '轮流' : '一次次'}抱着在屋里走。`, [b1, '孩子会叫“爸爸”“妈妈”了，全家人高兴了一整天。'], `孩子发烧，${us}在儿童医院的走廊里坐了一夜。`, [b0, '孩子长了第一颗牙，咬着你的手指不撒嘴。你疼得直咧嘴，还是让孩子咬着。'], [b0, `孩子满一百天，${us}去照相馆拍了一张照片。孩子从头哭到尾，最后那张是哭着的。`],
      [b0, '孩子学会了翻身，一个没看住，从床上滚了下来。哭声把楼下的邻居都招上来了。']); } },
  parenting: { ok: () => schoolKids(), text: () => say('家长群里每天几十条消息，你只敢在深夜一条条看。', '孩子的期末成绩出来了，你忍着没发火。', [kidAt(6, 12) && !S.flags.disabled, '每天早上送孩子上学，路上堵得要命。'], [kidAt(6, 12), '给孩子报了兴趣班，孩子坚持了两个月。'], [kidAt(12, 17), '孩子进入了青春期，关上房门不太跟你说话了。'], [kidAt(6, 12), '孩子的手工作业，最后是你熬夜做完的。交上去以后，老师给了个「优」。'],
    [kidAt(7, 12), `开家长会，孩子的座位在第${'一二三四五'[S.age % 5]}排。你坐在那张小椅子上，膝盖顶着桌子坐了两个钟头。`], [kidAt(10, 17) && poor(), '孩子说班上同学都有的东西，你说你小时候什么都没有。说完你就后悔了，这话你小时候也听过。'],
    [kidAt(13, 17), '孩子期中考试考得不错，你在家族群里发了一张成绩单，被孩子知道了，三天没理你。']) },
  // 孩子在老家（content/kids.ts 的 Kid.away）：打电话、寄东西、老人说孩子怎么样
  kidFar: { ok: () => farAt(4, 17) && S.age < 65, text: () => { const g = gpWord() || '', p = married() ? S.fam.partner.name : null; return say(
    [farAt(4, 14, 'home') && !!g, `给老家的孩子寄了一箱零食和一双新球鞋。${g}打电话来说鞋大了一码，留着明年穿。`],
    [farAt(7, 15, 'home') && !!g, `${g}在电话里说，孩子期中考试考了全班第五。你高兴了一晚上，第二天跟身边的人说了好几遍。`],
    [farAt(6, 17, 'home') && !!g, `开学前给${g}转了一笔钱，让给孩子交学费、买书包。${g}说用不了这么多，你说多的给${g.length > 2 ? '你们' : '您'}买点肉。`],
    [farAt(4, 17, 'pt') && !!p, `${p}在视频里说，孩子又长高了，去年买的裤子短了一截。`],
    [farAt(12, 17), '孩子在电话里话越来越少，问一句答一句。挂了电话，你盯着手机看了很久。'],
    [farAt(4, 13, 'home'), '夜里刷到一个视频，留守的孩子对着镜头说想爸妈。你看完，把手机扣在了床上。'],
  ); } },
  // 「在外地工作」要真有一个在外地工作的孩子（abode.ts 的 whereKid），写上是谁、在哪：原来孩子就在本市，同一年先「每个周末回来吃饭」，接着「在外地工作，一个月打一次电话」
  kidsAway: { ok: () => grownKids() && S.age >= 45 && !S.flags.oldLive && !withKids(), text: () => {
    const far = grownAt('far').filter(k => k.age >= 22)[0], near = grownAt('near').filter(k => k.age >= 22)[0];
    return say([!!far, `${far?.name}在${far ? kidCity(far) : ''}工作，一个月打一次电话，每次都说“挺好的”。`], [kidsAlive().some(k => k.age >= 22 && !k.married), '孩子带对象回家吃饭，你提前三天就开始准备菜。'], [kidsAlive().some(k => k.age >= 24 && k.age <= 40 && !k.ex && k.hk !== 'house'), `孩子说想买房，${married() ? '你们' : '你'}把存折翻出来算了一晚上。`], // 二十多到四十岁、婚房还没让你出过钱的孩子
      [!!near, `${near?.name}住得近，下了班常拐过来吃饭。吃完抹抹嘴就走，碗也不洗。`]);
  } },
  // 父母老了：只看还在世的那一位（去世的父母年龄停在去世那年）
  parentsAging: { ok: () => S.age >= 30 && (mom() && S.fam.mom.age >= 60 || dad() && S.fam.dad.age >= 60), text: () => {
    const pw = famW(), lp = parentsWord();
    return say(
      [apart() && together(), '爸妈隔三岔五打视频来，也不说什么事，只是为了看看你。'],
      [apart() && dad(), '回家时发现，爸爸的背比以前驼了。'],
      [apart() && mom(), '妈妈在电话里说腿疼，你让她去医院看看，她说没事。'],
      [together() && !withParents(), '爸妈把你小时候的东西都留着，一样也舍不得扔。'],
      // 病倒了要人照顾的（抉择 parentcare）不会自己去买菜、给你装菜
      [withParents() && working() && !sick(), `老人起得早，你出门上班时，${pron(lp)}已经买完菜回来了。`],
      [withParents() && momKin() && !S.fam.mom.ill, `妈妈总嫌${married() ? '你们' : '你'}买的菜贵，每天自己去早市。`],
      [!apart() && !withParents() && momKin() && !S.fam.mom.ill && !!pw, `周末回${pw}家吃饭，走的时候妈妈总要给你装一兜菜。`],
    );
  } },
  money: { ok: () => S.indep && S.age >= 22 && S.age < 60, text: () => say(
    [broke() && working(), '月底了，信用卡账单比工资先到。'],
    [broke(), '找朋友借了点钱周转，说好下个月还。'],
    // 「研究理财」是坐办公室的人的事（买了理财、基金的不写这句）；干活的、种地的有自己的存法（下面）
    [flush() && planOf('invest') === 'bank' && office(), '你开始研究理财，看了很多文章，最后还是把钱存了定期。'],
    [flush() && planOf('invest') === 'bank' && office() && big(), '同事们都在聊基金，你听了一个星期，最后什么也没买。'],
    [flush() && planOf('invest') === 'bank' && near(), `你和${S.fam.partner?.name}为了钱怎么放吵了一架：一个想买理财，一个说放银行踏实。最后谁也没说服谁，钱还在银行里。`],
    [loanBal() > 0 && working(), '每个月一发工资，先把房贷还上，剩下的才是自己的。'],
    [renting() && !dorm() && S.done.firstRent != null, '又到了续租的时候，你在附近看了几套房子，都差不多。'], // 先写过第一次租房
    // 钱不宽裕、也不算紧的年轻人（原来谁都有这一句）
    [!flush() && !broke() && S.age < 35 && !blue() && renting(), '算了一下这一年的开销，钱都不知道花到哪里去了。'],
    [flush() && planOf('invest') === 'bank' && blue(), '工友拉你一起买理财，你说钱放在银行里踏实，利息少点就少点。'],
    [S.money > 5e4 && S.job === 'farmer', '卖粮的钱存进了镇上的银行。柜台的人换了好几茬，你还是只认那一个窗口。'],
  ) },
  // 健身卡是城里上班、没在健身的人办的（plans/health.ts 的 gym）；戒烟是抽烟的人的事；干力气活的疼在腰上、手上
  health: { ok: () => S.age >= 35 && !old(), text: () => say(
    [!blue(), '体检报告上多了几个向上的箭头，你决定少吃点夜宵。'],
    [!blue(), '颈椎不舒服，去推拿了几次。'],
    [office() && !rural() && planOf('gym') !== 'gym', '办了一张健身卡，去了四次。'],
    [!!S.flags.smoke && S.age >= 42, '开始戒烟、戒酒、早睡，坚持了一个月。'],
    [!!S.flags.smoke && S.age < 45, '又说要戒烟。烟盒扔了两回，又在楼下的小卖部买了回来。'],
    [!!S.flags.smoke && kidAt(7, 14), `孩子在作文里写「我希望${S.sex === 'M' ? '爸爸' : '妈妈'}不抽烟」。你看完，把那包烟放进了抽屉，三天没碰。`],
    [blue(), '腰疼得直不起来，贴了一个月的膏药，照样干活。'],
    [blue(), '手上的老茧裂了口子，一碰水就疼。你缠上胶布，接着干活。'],
    [S.sex === 'F', '去医院做了个检查，等结果的那几天，你什么都没跟家里说。结果出来没事，你在医院门口站了很久。'],
    [!blue() && !S.flags.smoke, '睡眠越来越浅，一点动静就醒。醒了就睁着眼，等天亮。'],
  ) },
  weekend: { ok: () => S.age >= 18 && S.age < 60 && !student(), text: () => say('周末去爬了一次山，下山时腿一直发抖。', [anyParent(), `换了一部新手机，旧的给了${parentsWord()}。`], [!S.house && !rural(), '在网上看了很多讨论房价的帖子，越看越焦虑。'], '在路上偶遇多年不联系的老同学，加了微信，之后再没聊过。', [!rural(), '小区门口新开了一家早餐店，你成了常客。'], [!rural(), '因为一点小事和邻居吵了一架，后来在电梯里碰见都有点尴尬。'], [!flush(), '夏天热得睡不着，空调开了一整夜，电费单吓了你一跳。'], [!!S.house, '周末收拾储物间，翻出了一箱以前的旧东西，坐在地上看到天黑。'], '周末睡到中午，起来煮了一碗面，窗外在下雨，你觉得这样就挺好。',
    [!rural(), `周末在${city()}的老城区转了一圈，发现小时候以为很远的地方，走路二十分钟就到了。`], '换季收拾衣柜，翻出好几件买了就没穿过的衣服，吊牌还挂着。',
    [!rural() && S.age < 45, '周末去看了一场演唱会，从头站到尾，第二天嗓子哑了。'], '手机坏了，送去修了三天。那三天你过得出奇地安静。') }, // 房价帖子是没房的人看的，电梯、早餐店在城里，储物间要有自己的房子
  // 老年。这一代人（2026 年前后出生）的手机、网购、发红包是从小就会的：写的是跟不上新出的东西，不是「学会了用手机付钱」
  oldMorning: { ok: () => old() && S.age < 85 && !inHome(), text: () => say(rural() ? '逢集就去镇上，和几个摊主都成了熟人。' : '每天早上去菜市场，和几个摊主都成了熟人。', `在${rural() ? '村口' : '公园里'}看人下棋，看了一上午，一句话没说。`, '跟着短视频学做菜，做出来的和视频里不太一样。', '老同学群里每天都有人转发养生文章。', `在${rural() ? '院子里' : '阳台上'}种了几盆花，每天浇水。`, '手机又更新了，图标全换了位置。你对着屏幕找了半天，才找到打电话的那一个。', [!rural(), '早上跟着一群老人在公园里打太极。'], [awayFromHome(), '给老家的亲戚打电话，聊着聊着就聊到了以前的人。'], '每天晚上准时看新闻和天气预报。', [!rural(), '早上去公园，看一群老人甩鞭子，啪啪地响。你看了半个月，也买了一根。'], `${rural() ? '村口' : '小区门口'}新开了一家早点铺，你每天去吃一碗豆腐脑，老板娘不用问就知道你要不要辣。`,
    '跟着老年大学学写毛笔字，写了一个学期的「永」字。') },
  // 孙辈「来住几天」只对不住在一起的人说得通（送回来带的孙辈本来就住你这儿）；「每天接放学」要和孙辈住在一起：
  // 孙辈上了小学、被接走了，或者说了不带的，不再每天接
  oldGrand: { ok: () => old() && (S.flags.grandkids || 0) > 0 && !inHome(), text: () => { const g = gkAge(); return say([!withKids() && !gkHere() && g >= 3, '孙辈来住了几天，家里热闹了。他们走后，屋里一下子空了。'], [g >= 7, '孙辈教你玩一个新出的游戏，你学了好几遍，还是输。'], [g >= 6 && g < 13 && !!hostKid()?.gk, '每天接孙辈放学，在校门口和别的老人聊天。'], [!!hostKid()?.gk && g >= 6, '孙辈放学回来，第一件事是跑进你屋里，问今天有什么好吃的。'], [g <= 1, '抱着刚出生的孙辈，你说长得像你，亲家说长得像他们，谁也不让谁。']); } },
  oldHealth: { ok: () => S.age >= 65, text: () => say('去医院开药，挂号、排队、取药，用了一整个上午。', '腿脚不如从前了，上楼要歇两次。', '记性变差了，出门常常忘了带钥匙。', '夜里睡不着，开着手机听书，听到天亮。', '牙不好了，去配了一副假牙。', '每天吃的药越来越多，你在药盒上贴了纸条，写着早上、中午、晚上。', `去医院做检查，抽了六管血。护士说「${S.sex === 'F' ? '阿姨' : '大爷'}忍一下」，你说：「我这辈子什么没忍过。」`, '老花镜放哪儿了，一天要找三回。最后发现它就架在额头上。',
    '晚上睡不着，白天坐着坐着就打起了盹。手里的手机滑到了地上，你也没醒。') },
  // 一个人住：没有在世的配偶，没搬去子女家、没住养老院（alone）
  oldAlone: { ok: () => old() && alone(), text: () => say('一个人吃饭，饭菜做多了，就吃两顿。', '邻居家的孩子常来串门，你给他们拿糖吃。', '社区的工作人员来看你，问你有没有什么需要。') },
  // 住养老院：不去菜市场、不在阳台种花，日子是另一种样子
  oldHome: { ok: () => inHome(), text: () => say('养老院每天下午有人来教唱歌。你坐在最后一排，跟着哼。', `${roomW()}的老人半夜咳嗽，你也睡不着，${married() ? `和${S.fam.partner.name}就着夜灯说了半宿的话` : '两个人就着夜灯说了半宿的话'}。`, '护工给你剪指甲，说你的手真暖和。', '院子里有一棵石榴树。你每天推着助行器过去看它一回，看它开花，看它结果。', '养老院的走廊很长，你每天饭后走三个来回，算是散步。') },
  veryOld: { ok: () => S.age >= 85, text: () => say('大部分时间坐在窗边晒太阳。', [nKids() >= 2, '有时叫错孩子们的名字，他们笑着答应。'], [nKids() === 1, '有时把孩子叫成别人的名字，孩子笑着答应。'], '翻看旧照片，照片里的很多人已经不在了。', '你常常想起小时候的事，比昨天的事还清楚。', `耳朵几乎听不见了，跟人说话全靠看嘴。${nKids() >= 2 ? '孩子们' : nKids() ? '孩子' : '来看你的人'}说话都对着你，一个字一个字地说。`, '过一个生日，蛋糕上的蜡烛插不下了，就插了一根。你吹了三口才吹灭，一屋子的人都在鼓掌。') },
};
// 每一种活法自己的底色（干哪一行、在哪、钱紧不紧、男女、人生阶段），见 content/flavor.ts
Object.assign(FRAG, flavor(say));
// 七十岁以后这一生自己的回响（content/dusk.ts）：出现过的人、孩子在哪、住过的地方、第一份工作、一辈子的爱好
Object.assign(FRAG, dusk(say));

// ===== 状态节点：由这一生的数据触发，各只出现一次 =====
/** 状态节点的说法：说得通的几句里挑一句（第二条随机流），一句都说不通才用 dflt */
const markLine = (xs: [unknown, string][], dflt: string) => { const ok = xs.filter(x => x[0]).map(x => x[1]); return ok.length ? pick2(ok) : dflt; };
const uniKid = () => kidsAlive().find(k => (k.age === 18 || k.age === 19) && !!k.path && k.path.startsWith('考上'));
const MARKS: Record<string, DayItem> = {
  // 一下子跨过两道坎的（继承、拆迁、卖房）：只写一百万，不再回头写「第一次过了十万」
  // 存款的坎跟着人走（原来谁都是「看了好几遍」「你没告诉任何人」，外卖骑手也一样）：家里穷、干力气活的先有一万这道坎；
  // 十万、一百万按这一行、这个处境写，挑得出几句就在里面挑，都不合适才用原来那句
  save1w: { ok: () => S.indep && S.money >= 1e4 && S.money < 10e4 && S.age < 40 && (S.q <= 2 || blue()), text: () => markLine([
    [['rider', 'driver'].includes(S.job), '卡里第一次存下了一万块。你没舍得动，换电池的钱，是又跑了半个月攒出来的。'],
    [blue() && anyParent(), '第一次存下了一万块。你给家里打电话，说的是「挺好的，不缺钱」，这回是真的。'],
    [S.job === 'farmer', '卖了一季的粮，卡里第一次有了一万块。'],
    [S.age < 25, '第一次存下了一万块。你把这个数截了图，存在手机里，没发给任何人。'],
  ], '第一次存下了一万块。钱不多，可这是你自己一分一分攒下的。') },
  save10w: { ok: () => S.indep && S.money >= 10e4 && S.money < 100e4, text: () => markLine([
    [S.q >= 4, '存款过了十万。家里给的不算，这是你自己挣来的第一个十万。'],
    [S.job === 'rider', '存款第一次过了十万。你算了算，差不多是一万多单外卖。'],
    [S.job === 'farmer', '卖完今年的粮，卡里第一次有了六位数。从镇上的银行出来，你骑得特别慢。'],
    [blue() && S.job !== 'farmer', '存款第一次过了十万。你想起刚出来干活那年，一个月只敢花几百块。'],
    [married(), `两个人的存款第一次过了十万。你和${S.fam.partner?.name}没庆祝，那天晚饭多炒了一个菜。`],
    [married() && kidAt(0, 12), '两个人的存款第一次过了十万。你算了算，离孩子上学要花的钱还差得远，可总算有了个底。'],
    [renting(), '存款第一次过了十万。你在网上查了查附近的房价，算了算首付，又把网页关了。'],
    [working() && !!JOBS[S.job].priv && S.age < 30, '存款第一次过了十万。那天下班，你在公司楼下的便利店多买了一瓶饮料，没舍得买贵的那种。'],
    [S.age >= 40, '存款第一次过了十万。来得比你想的晚，可总算是来了。'],
  ], '存款第一次过了十万。你看着那串数字，看了好几遍。') },
  save100w: { ok: () => S.indep && S.money >= 100e4, text: () => { (S.dayDone ||= {}).save10w ??= S.age; return markLine([
    [S.flags.demol != null && S.age - S.flags.demol <= 1, '拆迁款到了账，存款一下子过了一百万。你看着那串数字，总觉得不像是自己的。'],
    [S.flags.inhM != null && nowM() - S.flags.inhM <= 12, '爸妈留下的钱转到了你的卡上，存款过了一百万。你宁可没有这笔钱。'],
    [blue(), '存款过了一百万。这是一年一年的力气换来的，你还是舍不得打车。'],
    [['shop', 'boss'].includes(S.job), '存款过了一百万。做生意这些年，有过账上只剩几百块的时候，你没忘。'],
    [['tech', 'engineer'].includes(S.job) && big(), `存款过了一百万。同事说在${city()}这点钱也就够个首付，你笑了笑，还是高兴了一晚上。`],
    [married() && S.age < 60, `存款过了一百万。你和${S.fam.partner?.name}躺在床上算了半天，算完谁也没睡着。`],
    [married() && kidAt(0, 22) && S.age < 60, `存款过了一百万。你和${S.fam.partner?.name}商量了一晚上，决定先不跟孩子说。`],
    [big() && !S.house, `存款过了一百万。可在${city()}，这些钱还买不起一套像样的房子。你关了手机，接着去上班。`],
    [!big() && !rural() && working(), '存款过了一百万。在这座城里，这已经不算少了。你还是每天骑电动车去上班。'],
    [S.age >= 60 && grownKids(), '存款过了一百万。你想了想，这些钱以后都是孩子的。'],
    [S.age >= 60 && nKids() === 0, '存款过了一百万。你想了想，够自己住个好点的养老院了。'],
    [S.q <= 2 && anyParent(), '存款过了一百万。你给家里打了个电话，东拉西扯说了半天，到最后也没提这件事。'],
  ], '存款过了一百万。你没告诉任何人。'); } },
  // 务农、打工的爸妈没有「上班」可退：到了领城乡居民养老金的年纪，地照种、活照干
  dadRetire: { ok: () => S.age >= 10 && S.fam.dad.alive && parentRetired(S.fam.dad, true), text: () => S.fam.dad.jk === 'farmer' ? '爸爸到了领养老金的年纪。每个月那点钱不多，地他照样种，说闲不住。'
    : S.fam.dad.jk === 'migrant' ? '爸爸不再出去打工了，每个月领一点养老金。他说在外面干了大半辈子，这回该歇歇了，没过几天又去帮人家盖房子。' : '爸爸退休了。他说终于可以好好歇歇，结果没几天就闲不住了。' },
  momRetire: { ok: () => S.age >= 10 && S.fam.mom.alive && parentRetired(S.fam.mom, false), text: () => S.fam.mom.jk === 'farmer' ? '妈妈到了领养老金的年纪。钱不多，头一个月她就去集上买了一口新锅，地还是天天去。'
    : S.fam.mom.jk === 'migrant' ? '妈妈不再出去打工了，每个月领一点养老金。她说钱够买菜，剩下的都存着。' : S.fam.mom.jk === 'home' ? '妈妈到了领养老金的年纪。她一辈子没上过班，拿到第一笔钱那天，高兴得给每个人都打了电话。' : '妈妈退休了，开始每天去跳广场舞，比上班时还忙。' },
  kidJunior: { ok: () => kidsAlive().some(k => k.age === 12 && withMe(k)), text: () => '孩子上初中了，个子快赶上你了。' },
  // 孩子考上了大学、大专，去学校报到（高考在 6 月，family.ts 的 kidsMonth 记下 k.path）
  // 在老家长大的（content/kids.ts 的 awayY）：是从老家直接去的学校，家里没有那间空下来的屋
  // 开学那天已经写过送 Ta 去报到的（content/mid.ts 的 colOff，Kid.goOff）不再写
  kidAway: { ok: () => !!uniKid() && !uniKid().goOff, text: () => { const k = uniKid(), w = k.path.includes('大专') ? '读大专' : '上大学', t = k.sex === 'M' ? '他' : '她';
    return (k.awayY || 0) >= 2.5 ? `${k.name}去${w}了，是从老家直接去的学校。你赶过去送${t}，帮${t}铺好了床。${t}说：「你回去吧，我自己行。」` : `${k.name}去${w}了。送走那天，你在空荡荡的房间里坐了很久。`; } },
  // 退休第一天：干了一辈子的那一行还在身上（原来九成的人生都是同一句「六点就醒了」）
  firstRetired: { ok: () => retired(), text: () => { const w = S.jobs[S.jobs.length - 1]?.job; return markLine([
    [w === 'teacher', '退休后的第一个早晨，你还是六点就醒了。躺了一会儿，想起再也不用去看早读了。'],
    [w === 'clerk' && big(), '退休第一天，你照常七点出了门，走到地铁口才想起来，转身去菜市场买了一把葱。'],
    [w === 'clerk' && !big(), '退休第一天，你把单位发的那个保温杯洗干净，放在了柜子最上面。'],
    [w === 'sales', '退休后的第一天，手机还是响了一回，是个老客户问你还做不做。你说不做了，他说：「可惜了。」'],
    [['tech', 'engineer'].includes(w), '退休第一天，你把电脑合上，放进了柜子里。然后在沙发上坐了一上午，不知道手该往哪儿放。'],
    [['doctor', 'nurse'].includes(w), '退休后的第一个晚上，你睡得很不踏实，总觉得呼叫铃要响。'],
    [['factory', 'skilled', 'migrant', 'build'].includes(w), '退休后的第一个早晨，没有闹钟，没有班车。你在楼下转了三圈，不知道这一天该干什么。'],
    [w === 'civil', '退休后的第一个星期一，你把手机放在桌上，一上午没响过一回。'],
    [['rider', 'driver'].includes(w), '不跑了。第一天早上醒来，你还是下意识地去摸手机，看有没有单。'],
    [['shop', 'boss'].includes(w), '退休后的第一天，你还是去了那条街。店门开着，里面是别人。'],
    [w === 'farmer', '地种不动了，交给了别人种。第一天早上，你还是扛着锄头走到了地头，站了一会儿又回来了。'],
  ], w === 'farmer' ? '地交给别人种了。第一天早上醒来，你躺在床上听了很久的鸡叫。' : '退休后的第一个早晨，你还是六点就醒了，想了一会儿才想起不用上班。'); } },
  houseHalf: { ok: () => !!S.house && loanBal() > 0 && loanBal() < S.house.paid * 0.4, text: () => '房贷已经还了一大半。你算了算，还要再还几年。' },
};

// ===== 排进这一年 =====
const ALL: Record<string, DayItem> = { spring: SPRING, birthday: BIRTHDAY, ...Object.fromEntries(HOLIDAYS.map(h => [h.id, h])), ...FRAG, ...MARKS };
const lastAt = (id: string) => (S.dayDone || {})[id];
const fresh = (id: string, gap: number) => lastAt(id) == null || S.age - lastAt(id) >= gap;
// 这一条现在还有几句话可说：手里有、没写过、此刻说得通的句子还剩几句（试着挑一回，不真的挑、不碰第二条随机数，S.dayDone 原样放回）。
// 牌少了，排日常时只排有话可说的条目，一年才不会因为抽到一条没句子的而空着
const DRY = '·';
function canSay(id: string, it: DayItem, any = false) {
  const keep = S.dayDone;
  S.dayDone = { ...keep }; dry = true; spare = any; cur = id; dryN = 0;
  try { return it.text() != null ? Math.max(1, dryN) : 0; } finally { dry = spare = false; S.dayDone = keep; }
}
// 按还剩几句挑条目：剩得多的常来，每一句被写到的机会差不多。原来按条目平均挑，句子少的条目（「健身卡」那一条只有四句）
// 一生里次次都被挑到、四句全用完，局局都读到同一句；句子多的条目反而有一半的句子很少露面
function drawW(xs: [string, number][]) {
  let t = 0; for (const [, w] of xs) t += w;
  let r = rnd2() * t;
  for (let i = 0; i < xs.length; i++) { r -= xs[i][1]; if (r < 0) return xs.splice(i, 1)[0][0]; }
  return xs.pop()![0];
}
// 补牌：这一年手里的生活片段一条都排不上（这个年纪的牌少，用完了），就从牌堆里补一条（此刻说得通、这一生还没写过的，不管在不在手里），
// 一年至少有一条片段，日常不至于空着。补牌的条目在队列里记成「+条目」。补了多少张就是这个年纪缺多少句：
// DAY_SPARE 记下补过的（几岁、写的是哪一句），只给校准脚本和测试看，不是这一生的状态
export const DAY_SPARE: { a: number; t: string }[] = [];

export function planDaily() {
  if (!DAILY.on || S.headless) return;
  if (demDx()) return; // 认知症确诊以后（health.ts）：日常不再写，那几年只有记性一点点变差的那几笔
  const add = (id: string, at: number) => S.queue.push({ at: Math.min(0.995, at), type: 'day', id });
  // 日常是底色：一年两三条就够（AGENTS.md「轻重」）。春节大多数年份写一笔，别的节日一半的年份写一个
  if (SPRING.ok() && canSay('spring', SPRING) > 0 && chance2(0.7)) add('spring', atMonth(chance2(0.6) ? 2 : 1));
  const hs = HOLIDAYS.filter(h => h.ok() && fresh(h.id, 2)).map(h => [h.id, canSay(h.id, h)] as [string, number]).filter(x => x[1] > 0);
  if (hs.length && chance2(0.45)) { const id = drawW(hs), h = HOLIDAYS.find(x => x.id === id)!; add(id, atMonth(pick2(h.m))); }
  if (BIRTHDAY.ok() && canSay('birthday', BIRTHDAY) > 0 && chance2(0.35)) add('birthday', rnd2() * 0.04);
  // 生活片段：一条，一半的年份再多一条；同一类至少隔几年才再出现
  const can = Object.keys(FRAG).filter(id => FRAG[id].ok() && fresh(id, 3));
  const frags = can.map(id => [id, canSay(id, FRAG[id])] as [string, number]).filter(x => x[1] > 0);
  if (!frags.length) { const sp = can.map(id => [id, canSay(id, FRAG[id], true)] as [string, number]).filter(x => x[1] > 0); if (sp.length) add('+' + drawW(sp), 0.05 + rnd2() * 0.9); }
  for (let i = 0, n = S.age < 6 || !chance2(0.5) ? 1 : 2; i < n && frags.length; i++) add(drawW(frags), 0.05 + rnd2() * 0.9);
  for (const id in MARKS) if (lastAt(id) == null && MARKS[id].ok() && markHand(id)) add(id, 0.05 + rnd2() * 0.9);
}

export function fireDaily(qid: string) {
  const sp = qid[0] === '+', id = sp ? qid.slice(1) : qid;
  const it = ALL[id];
  if (!it || (it.ok && !it.ok()) || demDx()) return; // 排进来以后处境变了（或者确诊了认知症）：不写
  if (MARKS[id] && lastAt(id) != null) return;
  cur = id; spare = sp;
  let t: string | null;
  try { t = it.text(); } finally { spare = false; }
  if (!t) return;
  (S.dayDone ||= {})[id] = S.age;
  if (sp && DAY_SPARE.length < 5000) DAY_SPARE.push({ a: S.age, t });
  log(t, 'day');
}
