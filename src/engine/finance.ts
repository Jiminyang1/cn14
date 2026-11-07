// 你自己的账：经济独立、每个月的收入和开销。

import { fexp, fpow } from './fmath';
import { JOBS, RESID_LOW, RESID_PENSION_JOBS, expK, jobM, wageMonth } from './career';
import { PBY } from './data';
import { S } from './state';
import { clamp, gauss } from './rng';
import { familyMoneyMonth } from './household';
import { HPF_JOB, houseMonth, hpfMonth, loanMonth, loanPayY, plusMonth, rentDraw, rentY } from './housing';
import { log, noteMoney, nth, nthOf, seedSay, type SayOpt } from './journal';
import { NAT_URBAN_INC, placeCons, placeHp, placeInc, placeLive, wageBase } from './place';
import { wan } from './format';
import { MONTHS, calMonth, calYear } from './monthly';
import { turnsMonth } from './turns';
import { partnerLoc } from './romance';
import { supportMonth } from './family';
import { dedOf, netOf, penBase, type DedRow, type NetPay } from './tax';
import type { Kid, Partner } from './types';
import { changeMoney, liquidBalance, repayDebt } from './accounts';
import { SCHOOL_COST, STU_LOAN_CAP } from './household';
import { nowM } from './calendar';
import { carUpkeepY } from './actions';
import { familySize, floorCost, incUnits, LIVE_MID, liveX, livingCost, POOR_LONG, poorStep, styleOf, tierOf } from './budget';
import { invBal } from './plans/invest';
import { dibaoMonth, freshAidMonth, frugalEnd, frugalK, kidAdvMonth, kidSupportY, tightMonth } from './tight';
import { burdenMonth, kidCostY, parAidY, parGiveY } from './burden';

declare module './types' {
  interface Life {
    incLuck?: { a: number; z: number }; // 这一年个体户、销售、小老板的收入运气（几岁那年抽的、标准正态值）
    uiY?: number;   // 失业保险缴费年数（上一次领失业保险金以后重新算）
    uiM?: number;   // 还能领几个月失业保险金
    uiOn?: boolean; // 这一段待业已经办了领取
    net?: number;   // 现在的年收入（到手）：这个月到手的钱 × 12（S.income 是税前）
    tier?: number;  // 这一年照计划过的是哪一档（budget.ts 的 TIERS，每年过生日定）；经济独立以后才有。每个月实际过的是账单上的 tier
    incQ?: number;  // 这一年的收入相当于当地几个人的（budget.ts 的 incUnits，每年过生日、换了工作、丢了工作时定）
    incJob?: string; // 定 incQ 时干的是哪一行（换了、丢了就重新定）
    debtTop?: number; // 这一回欠得最多的时候欠了多少（还清那天写一句）
    poorLongA?: number; // 上一回写「好几年了，日子一直紧巴巴的」是几岁
    poorM?: number; // 拮据的月份（budget.ts 的 poorStep）：攒多了就是长期拮据
    liveX?: number; // 这个月每人实际花的钱是当地的几倍（budget.ts 的 liveX）
    tierSaid?: number; tierSaidA?: number; tierPrev?: number; // 时间线上一次写的是哪一档、几岁写的；再上一次写的是哪一档（又回到那一档就是来回跳）
  }
  interface Kid { uni?: number; uniLoan?: number } // 上大学到出生后第几个月为止（uniMonth）；办过助学贷款
  interface Flags {
    careLv?: number; // 住的是哪一种养老院：0 一般的、1 便宜的多人间、2 特困供养（不要钱）
    maid?: number;   // 晚年在家请了保姆（抉择 oldcare）：每月付 maidFeeY，钱不够了就辞
  }
}
// 档位变了，时间线上写一句
// 一辈子起起落落好几回：同一档第二回到，写「又」；每档的说法用完了就不再写（档位照变）。
// 每一回按处境有几种说法（journal.ts 的 seedSay，按种子挑，不耗随机数）：原来每档一句，「日子过得宽裕了，买东西不太看价钱了」八成的局里都有
// flush：真攒下了钱（存款够当地十五年的人均收入）。「开口借钱的亲戚」「客户经理送月饼」只写给他们：花得多、没攒下钱的人家，不会有人上门借钱
const who = () => { const pt = S.fam.married && S.fam.partner?.alive ? S.fam.partner : null; return { pt: pt?.name || '', ta: pt?.sex === 'M' ? '他' : '她', kid: S.fam.kids.some(k => k.alive && !k.ex && k.age >= 4 && k.age < 18), big: S.loc.kind === 'big', rural: S.loc.kind === 'rural', city: S.loc.city,
  flush: S.money + invBal() >= placeInc() * 15 }; };
const TIER_UP: (() => SayOpt[][])[] = [() => [],
  () => { const w = who(); return [
    ['日子慢慢稳了下来，不用再月月发愁。', '日子慢慢稳了下来。这个月发了工资，你头一回没有先去算还差多少。', [!!w.pt, `日子慢慢稳了下来。${w.pt}说，这下总算能睡个踏实觉了。`],
      [w.kid, '日子慢慢稳了下来。孩子要的东西，不用再一样一样往后推了。'], [w.rural, '日子慢慢稳了下来，家里的米缸、油桶总是满的。'], [w.big, `在${w.city}总算站稳了脚，房租不用再拖到最后一天交。`]],
    ['日子又稳了下来，总算不用月月数着钱过了。', '又缓过来了一些。月底翻钱包的时候，里面还剩着几张。', [!!w.pt, `日子又稳了下来。${w.pt}把记账的本子收进了抽屉，说先不记了。`]],
    ['又缓过来了。这些年起起落落，钱的事你已经不太慌了。', '又缓过来了。你跟自己说，日子就是这样，一阵紧一阵松。']]; },
  () => { const w = who(); return [
    ['手头宽裕了些，周末敢下馆子了。', '手头宽裕了些。超市里看中的水果，不用再等到晚上打折。', [w.kid, '手头宽裕了些。过年给孩子买新衣服，不用再挑打折的那一排。'],
      [!!w.pt, `手头宽裕了些。${w.pt}过生日，你订了一家路过好几回都没进去过的餐馆。`], [w.rural, '手头宽裕了些，家里换了一台新冰箱，旧的搬去堂屋装了杂物。'], [!w.rural, `手头宽裕了些。周末在${w.city}的商场里逛一圈，不再光看不买了。`]],
    ['手头又宽裕起来了，买菜的时候不用一样一样比价了。', '手头又松了一些。你给自己换了一双好点的鞋，旧的那双穿了四年。'],
    ['日子又好过了一点，周末又能出去吃顿好的了。', '手头又宽裕了一点。这回你没急着花，先存了一笔。']]; },
  () => { const w = who(); return [
    ['日子过得宽裕了，买东西不太看价钱了。', '日子过得宽裕了。逛超市的时候，你不再把东西拿起来看看价签又放回去。', [!!w.pt, `日子过得宽裕了。你和${w.pt}商量好，以后每年出去玩一趟。`],
      [w.kid, '日子过得宽裕了。孩子的兴趣班、夏令营，想报就报。'], [w.big, `在${w.city}，日子过得宽裕了。点外卖不再先看满减，打车也不再先看价钱。`],
      [!w.big, '日子过得宽裕了。过年回去，亲戚们说你有出息，饭桌上把你让到了上座。'], [S.age >= 45, '日子过得宽裕了。年轻时舍不得买的那件大衣，你给自己买了一件。']],
    ['日子又宽裕了起来，想买的东西不用再等打折。', '日子又宽裕了起来。购物车里放了大半年的那几样，一下子全结了账。'],
    ['又过上了买东西不太看价钱的日子。', '又宽裕了。这回你学乖了，先往定期里存了一笔。']]; },
  () => { const w = who(); return [
    ['家里的日子富足了，钱已经不太是问题。', '日子富足了。存款的数字后面多了一位，你看了一会儿，没觉得有多高兴。', [w.kid, '日子富足了。孩子以后的学费、房子的首付，你在心里都算过，够了。'],
      [w.flush, '日子富足了。逢年过节，开口借钱的亲戚也多了起来。'], [!!w.pt, `日子富足了。${w.pt}说，现在就怕两件事：身体不好，孩子不争气。`], [w.flush, '日子富足了。银行的客户经理开始逢年过节给你送月饼、送台历。']],
    ['手头又松快起来了，钱的事不用再操心。', '进项又多了起来。经过前几年那一回，你花钱比以前小心了。']]; }];
const TIER_DOWN: (() => SayOpt[][])[] = [
  () => { const w = who(); return [
    ['钱不够花了，日子过得紧巴巴的。', '钱不够花了。月底的时候，你在超市里只挑打折的菜。', [w.kid, '钱不够花了。孩子说班上同学都有的那样东西，你说再等等。'],
      [!!w.pt, `钱不够花了。${w.pt}把家里的开销列了一张单子，一项一项地往下划。`], [w.rural, '钱不够花了。过年走亲戚的礼，只能少买两样。'], [!w.rural, '钱不够花了。手机里的几个外卖软件，你一个一个卸了。']],
    ['钱又不够花了，又过回了紧巴巴的日子。', '钱又不够花了。你又开始在每个月的最后一个星期吃挂面。'],
    ['又到了月月数着钱过日子的时候。', '又紧巴巴的了。这回你没跟谁说。']]; },
  () => { const w = who(); return [
    ['手头紧了些，能省则省。', '手头紧了些。周末不再下馆子，在家里煮一锅面。', [!!w.pt, `手头紧了些。${w.pt}说今年的新衣服就算了，旧的还能穿。`],
      [w.kid, '手头紧了些。孩子的生日蛋糕，从店里订的换成了自己在家烤的。'], [!w.rural, '手头紧了些。早饭在家里煮两个鸡蛋带走，楼下那家包子铺很久没去了。'], [w.rural, '手头紧了些。院子里多种了两垄菜，能少买一点是一点。']],
    ['手头又紧了，能不买的都不买了。', '手头又紧了。想买的东西，你先放进购物车，过一个月再看还想不想要。'],
    ['又得精打细算了，超市里拿起来的东西，看看价钱又放了回去。', '又得精打细算了。你把这几年的账翻出来看了看，叹了口气。']]; },
  () => { const w = who(); return [
    ['收入少了，日子没以前那么宽裕了。', '收入少了。想买的东西放进购物车，一放就是好几个月。', [!!w.pt, `收入少了。${w.pt}说，今年就别出去玩了。`],
      [w.kid, '收入少了。孩子的兴趣班，从两个减成了一个。'], [S.age >= 45, '收入少了。你跟自己说，这个年纪，稳住就行。'], [w.big, `收入少了。在${w.city}，花钱的地方一样没少。`]],
    ['日子又没那么宽裕了，下馆子的次数少了。', '日子又没那么宽裕了。你把几个会员都停了。'],
    ['又要省着点花了。', '又要省着点花了。好在这些年攒下了一点底子。']]; },
  () => { const w = who(); return [
    // 从富足落到宽裕，日子其实没怎么变：写人怎么过，不念档位（原来「日子从富足退回了宽裕」「又回到了富足」来回播报，像念账本）
    ['钱没前几年挣得多了。你把几样不常用的会员停了，日子照样过。', '这一年挣得少了些。不过这些年攒下的底子还在，你倒没怎么慌。', [!!w.pt, `这一年挣得少了些。${w.pt}说：「本来就够了。」`]],
    ['进项又少了一些。这一回，你连账都懒得算了。', '又少挣了一些。你跟自己说，够用就行。']]; }];
/** 档位变了时间线上写哪一句：刚退休那一回落下来，写退休；其余按这一档第几次到，每一次按处境挑一句 */
function tierLine(t: number, up: boolean) {
  const w0 = who();
  // 只在退休以后头几年写（原来五十五岁退休、六十九岁日子才紧下来，也写「不干活了，进项只剩……」）；
  // 攒下了一大笔钱的不写「日子跟着紧了些」（原来一百多万存款的人退休也这么写）
  if (!up && S.job === 'retired' && !S.nth?.tierRet && S.age - (S.retA ?? S.age) <= 3) {
    nth('tierRet'); const w = w0;
    if (w.flush) return null;
    // 只有城乡居民养老金的，少的不是「一截」：工资、收成没了，只剩每月一两百块
    if ((S.pension || 0) / MONTHS < RESID_LOW) return seedSay('tierRetR', [`不干活了，进项只剩每月${wan(S.pension / MONTHS)}的养老金。家里的开销，你一样一样往下砍。`,
      [w.rural, `地交出去以后，家里就没了进项，每月${wan(S.pension / MONTHS)}的养老金只够买米买油。`], [!w.rural, `不干了以后，每月只有${wan(S.pension / MONTHS)}的养老金。在${w.city}，这点钱交完水电就没剩多少。`],
      [!!w.pt, `不干活了，家里就靠每月那点养老金。你和${w.pt}商量着，能不花的都不花了。`]]);
    return seedSay('tierRet', ['退休以后进项少了一截，日子跟着紧了些。', '退休以后，工资条换成了养老金，少了一大截。你把家里的开销重新算了一遍。', [!!w.pt, `退休以后进项少了一截。你和${w.pt}商量着，买菜改去早市。`],
      '退休以后进项少了一截。以前不看价钱买的水果，现在要挑一挑了。', [!w.rural, `退休以后进项少了一截。在${w.city}过日子处处要钱，你出门改坐公交，不打车了。`]]);
  }
  // 老伴走了，一个人的开销少了，档位算出来往上走：这不是「日子好过了」，不写（原来丧偶的下一年写「日子过得宽裕了，买东西不太看价钱了」）
  if (up && S.flags.widowed != null && S.age - S.flags.widowed <= 2) return null;
  // 退了休的：档位跟着存款、子女给的钱上下，读着和每月那点养老金对不上（一个月两百多块养老金的人「从富足退回了宽裕」）。
  // 只写真落到了紧巴巴、又没攒下钱的那一回；晚年的手头宽不宽，日常里另有写法（content/flavor.ts 的 oldMoney）
  if (S.job === 'retired' && (up || t > 1 || w0.flush)) return null;
  const k = (up ? 'tierUp' : 'tierDown') + t, xs = (up ? TIER_UP : TIER_DOWN)[t]();
  const n = nth(k);
  return n <= xs.length ? seedSay(`${k}.${n}`, xs[n - 1]) : null;
}
// 生活开销里吃穿的底线（budget.ts 的 floorCost）一定要付，钱不够就是缺口（「手头紧了」）；多出来的只从余钱里出，不借钱

// 经济独立：开始工作（或毕业/辍学后离开学校）才有自己的账户；之前钱的进出都算家里的。
// · 父母都已经去世的：家里账上剩下的钱（遗产扣掉这些年的生活费、学费）转给你；
// · 上学时借的助学贷款（household.ts 的 stuDebt，只有学费的缺口）转到你名下；家里别的欠款留在父母账上
export function goIndep() {
  if (S.indep !== false) return;
  S.indep = true; S.indepAt = S.age; S.indepM = nowM();
  const f = S.fam;
  if (!f.mom.alive && !f.dad.alive && S.famMoney > 0) {
    const x = S.famMoney; changeMoney(x); S.famMoney = 0; noteMoney('父母留下的钱', x);
    log(`开始自己过日子了。父母留下的钱这些年由亲戚帮着管，供你吃穿上学，剩下的${wan(x)}交到了你手里。`, 'ev');
  }
  if (S.stuDebt > 0) { S.debt = (S.debt || 0) + S.stuDebt; const x = wan(S.stuDebt); log(seedSay('stuDebt', [`开始工作时，身上还背着${x}的助学贷款。`, `第一个月的工资到账，你先算了算：身上还背着${x}的助学贷款，每个月还多少，要还几年。`,
    `毕业了，助学贷款也到了要还的时候。账上欠着${x}，你把还款日设在了发工资的第二天。`, `开始工作了，${x}的助学贷款跟着你一起毕了业。`]), 'ev'); S.stuDebt = 0; }
}
export const REL_REF = 0.84;
// 欠着钱的，每个月先拿出欠款的 1/DEBT_PLAN 还（估计：两年还清），最多拿出到手收入的 DEBT_PLAN_MAX
const DEBT_PLAN = 24, DEBT_PLAN_MAX = 0.4;
// 丢了工作、退休那个月，日子一下子紧下来：最多比原来少这么多（平常收入少了每年最多少一成半，budget.ts 的 HABIT）
const HABIT_LOST = 0.7;
// 还清了一大笔欠款（至少当地人均收入的三成）的那个月写一句：紧日子的盼头
function debtLine() {
  const d = S.debt || 0;
  if (d > 1) { if (d > (S.debtTop || 0)) S.debtTop = d; return; }
  const top = S.debtTop || 0; S.debtTop = 0;
  if (top < placeInc() * 0.3 || S.flags.frugal) return; // 节衣缩食的还清了，tight.ts 的 frugalEnd 写
  const w = who(), x = wan(top);
  const t = nthOf('debtClear', [
    seedSay('debtClear1', [`最后一笔欠款还上了。前前后后欠了${x}，你把借条从抽屉里翻出来，撕了。`, `欠的${x}，终于一分不剩地还清了。那天晚上你睡得特别沉。`,
      [!!w.pt, `还清最后一笔钱的那天，你和${w.pt}去楼下的小馆子炒了两个菜，要了一瓶啤酒。`], [w.kid, `欠的${x}还清了。周末你带孩子去吃了一顿肯德基，孩子问今天是什么日子。`],
      [w.rural, `欠的${x}还清了。过年回村里，你挨家挨户把人情还上，腰杆也直了些。`]]),
    seedSay('debtClear2', [`又把欠的${x}还清了。你把记账的本子翻到新的一页，在最上面写了个「存」字。`, '欠的钱又还清了。你跟自己说，往后手里一定得留点余钱。']),
  ]);
  if (t) log(t, 'good');
}
// 存款按年 1%：活期几乎没有利息，一年定期约 1%（2025 年）。钱不随年份涨（都是今天的钱），利息不能再高：物价也在涨，多出来的利息就是白赚的
const SAVE_INT_M = fpow(1.01, 1 / MONTHS), DEBT_INT_M = fpow(1.04, 1 / MONTHS);

// ===== 每个月月底 =====
/** 钱：你自己和父母家的收支、房贷、公积金，每月结算一个月的量。
 *  工资按这个月月底的工作发：年中换工作、被裁员、找到工作、退休，都从那个月起按新的状态算（一个月之内不再细分） */
export function moneyMonth(m: number) {
  const opening = S.statement?.closing ?? S.money;
  // 持续的计划（plans.ts）这个月花的钱在 moneyMonth 之前扣，单独记一行，不算进「其他」
  const plans = S.planSpend || 0; S.planSpend = 0;
  // 孩子上大学的学费和生活费在开学那个月交，记在账单的「其他」里（年终小结写明是谁的）
  if (S.indep && S.age >= 15) uniMonth(m);
  const events = S.money - opening + plans;
  const beforeFamily = S.money;
  familyMoneyMonth(m);
  if (S.indep === false && S.job && !S.school && S.age >= 15) goIndep();
  if (S.indep === false || S.age < 15) return;
  let transfers = S.money - beforeFamily;
  const J = JOBS[S.job], H = here(), working = !!(J && J.m > 0);
  const f = S.fam, mate = f.married && f.partner && f.partner.alive ? f.partner : null;
  // 工资是税前的：先算这个月的税前工资（折成一年），扣掉五险、公积金个人部分和个税（tax.ts），到手的钱进存款，公积金进公积金账户
  let gross = 0, net = 0, hpfOwn = 0, myW = 0;
  if (working) {
    wageMonth(); // 比同龄同行多涨的工资慢慢回落（career.ts）
    myW = H.wb * jobM() * S.wageK * expK() * incomeLuck(J.v); // 一年的税前工资，即 wageRate() × 收入运气
    const pay = myPay(myW, mate);
    gross += myW / MONTHS; net += pay.net / MONTHS; hpfOwn = pay.hpf / MONTHS;
    if (!S.flags.noSI) penMonth(penBase(myW, S.job, S.loc.p) / MONTHS);
    if ((J.stable || J.priv) && !S.flags.noSI) S.uiY = plusMonth(S.uiY); // 有单位的工作交失业保险（和 career.ts 的 hire 设 empIns 的条件一样）
    if (m === MONTHS - 1) { S.jobY++; if (J.v) luckLog(J.v); } // 工龄按年记：这一年最后一个月还在上班就加一年
    S.empY = plusMonth(S.empY); // 在本单位的年数按月记
  }
  const ui = uiMonth(); // 失业保险金免个税
  gross += ui; net += ui;
  if (S.job === 'retired') {
    // 养老金免个税，子女给的钱也不交税；子女垫付过钱的，先从他们每月给的钱里扣回（tight.ts）
    const x = retireMonthly(H.cons) - kidAdvMonth(kidSupportY(H.cons) / MONTHS);
    gross += x; net += x;
  } else if (S.job === 'farmer' && S.pension) { const x = S.pension / MONTHS; gross += x; net += x; } // 还在种地、已经领城乡居民养老金的（career.ts 的 farmPension）
  S.income = Math.round(gross * MONTHS); // 现在的年收入（税前，这个月 × 12）
  S.net = Math.round(net * MONTHS);      // 到手
  const P = H.inc, mp = mate ? matePay(mate, myW) : null;
  const beforeHpf = S.money;
  hpfMonth(hpfOwn, working, mp ? mp.hpf / MONTHS : 0);
  transfers += S.money - beforeHpf;
  const lateLife = turnsMonth(m);
  const earned = net + (mp ? mp.net / MONTHS : 0) + lateLife.income;
  const aid = dibaoMonth(earned, mate ? 2 : 1); // 低保：按户人均收入补到当地标准（tight.ts）
  const hh = earned + aid;
  changeMoney(hh);
  houseMonth(m);
  // 离婚以后的抚养费（family.ts），算在往来里
  const sup = supportMonth(); if (sup) { changeMoney(sup); transfers += sup; }
  // 生活开销（budget.ts）：收入每年过生日那个月看一次，刚独立的当月就看；家里几口人按这个月的算
  const size = mySize();
  // 住养老院：费用里包了吃住，不再另付生活开销。房租（或养老院的费用）这个月要付多少
  const inCare = S.flags.oldLive === 'home';
  const ownHere = S.house && S.house.city === S.loc.city;
  // 保姆的钱和房租、养老院一样是每个月一定要付的（账单上记在同一行）
  const maid = S.flags.maid && !inCare && S.flags.oldLive !== 'kid' ? maidFeeY() / MONTHS : 0;
  const rentDue = maid + (inCare ? careFeeY() / MONTHS
    : !ownHere && S.loc.kind !== 'rural' && S.flags.oldLive !== 'kid' && !S.flags.grandHelp ? rentY(H.hp, size > 1) / MONTHS : 0);
  const jobKey = S.job || '';
  if (S.incQ == null || m === 0 || S.incJob !== jobKey) {
    // 日子按月供、房租交完剩下的钱过（「每个月一发工资，先把房贷还上，剩下的才是自己的」）：背着房贷的人家吃穿上省一些，
    // 不然收入一少（退休、失业）房贷就断。存款也算理财和基金里的钱（plans/invest.ts）：钱挪进去不该让日子突然变紧。
    // 孩子的班、给爸妈的钱（burden.ts）也先拿出来；欠着钱的，每个月先拿出一份还债（DEBT_PLAN）。
    // 换了工作、丢了工作当月就重新算：丢了工作的那个月起就要省，不等到过生日（原来被裁以后照旧过了大半年，存款垫着，看不出来）
    const owe = Math.min((S.debt || 0) / DEBT_PLAN, hh * DEBT_PLAN_MAX);
    const fixed = loanPayY() / MONTHS + rentDue + (kidCostY() + parGiveY() - parAidY()) / MONTHS + owe;
    const lost = S.incJob != null && S.incJob !== jobKey && (S.job === 'seeking' || S.job === 'retired');
    S.incQ = incUnits(Math.max(0, hh - fixed), S.money + invBal(), H.inc, S.incQ, lost ? HABIT_LOST : undefined);
    S.incJob = jobKey;
    const t = tierOf(livingCost(S.incQ, H.live, size, styleOf()), H.live, size);
    // 时间线只在日子真的变了的时候写：和上一次写的那档不一样，并且离上一次写已经三年以上（收入一年好一年坏、档位来回跳的不写）
    // 一生里写不了几回：又回到上上一回那一档的（来回跳）隔八年以上，写过三回以后隔六年以上
    const said = S.tierSaid ?? S.tier, gap = S.tierSaidA == null ? 99 : S.age - S.tierSaidA;
    if (said != null && t !== said && gap >= (t === S.tierPrev ? 8 : (S.nth?.tierAny || 0) >= 3 ? 6 : 3)) {
      const line = tierLine(t, t > said); if (line) { log(line, t > said ? 'good' : 'bad'); nth('tierAny'); } S.tierPrev = said; S.tierSaid = t; S.tierSaidA = S.age;
    } else if (said == null) S.tierSaid = t;
    S.tier = t;
  }
  // 节衣缩食的（tight.ts）：欠款还清以前，必要的那部分少花一些
  // 照计划要花多少：收入、几口人，加上玩家的生活方式（plans/style.ts）
  const full = inCare ? 0 : livingCost(S.incQ, H.live, size, styleOf());
  const basic = Math.min(full, floorCost(H.live, size)) * frugalK();
  const basicPaid = Math.min(S.money, basic);
  S.money -= basicPaid;
  const rentHpf = rentDraw(rentDue);
  changeMoney(rentHpf); transfers += rentHpf;
  const rent = Math.min(S.money, rentDue);
  changeMoney(-rentDue);
  const mortgage = loanMonth(S.money);
  S.money -= mortgage.cash;
  const debtInterest = (S.debt || 0) * (DEBT_INT_M - 1);
  S.debt = (S.debt || 0) + debtInterest;
  const reserve = basic + rentDue;
  const debtRepaid = repayDebt(Math.max(0, S.money - reserve));
  debtLine();
  // 孩子的补习班、学杂费，给爸妈的钱（burden.ts）：只从余钱里出，交不上的那几个月就停了
  const bd = burdenMonth(Math.max(0, S.money - reserve));
  S.money -= bd.kid + bd.par; transfers -= bd.par;
  // 档位里必要以外的部分，加上候鸟过冬这类晚年的开销（turns.ts）：只从余钱里出
  // 养车（油钱、保险、停车、保养）也只从余钱里出，记进生活开销，但不算日子过得好坏（档位、增减益只看吃穿用度）
  const car = Math.min(carUpkeepY() / MONTHS, Math.max(0, S.money - reserve));
  S.money -= car;
  const extra = Math.min(full - Math.min(full, basic) + lateLife.cost, Math.max(0, S.money - reserve));
  S.money -= extra;
  const living = basicPaid + extra + car + bd.kid;
  // 这个月实际过的是哪一档：钱不够、只付得起底线的，就是拮据（住养老院的按计划的算）
  const tierNow = inCare ? S.tier : tierOf(living - car - bd.kid, H.live, size);
  S.liveX = inCare ? LIVE_MID : liveX(living - car - bd.kid, H.live, size); // 过得好坏的增减益看它（budget.ts 的 liveFx）
  S.poorM = poorStep(S.poorM, tierNow);
  // 拮据的月份在三年上下来回的，隔几年才再写一回；这一年刚写过「日子慢慢稳了下来」的不写
  if (S.poorM === POOR_LONG && S.age - (S.poorLongA ?? -99) >= 6 && !(S.tierSaidA === S.age && (S.tierSaid ?? 0) > 0)) {
    S.poorLongA = S.age;
    const t = nthOf('poorLong', ['好几年了，日子一直紧巴巴的。人也跟着憔悴了。', '又是好几年紧巴巴的日子。镜子里的人，看着比实际年纪老。']); if (t) log(t, 'bad');
  }
  const depositInterest = S.money * (SAVE_INT_M - 1);
  S.money += depositInterest;
  const previous = S.statement;
  S.statement = { year: calYear(m), month: calMonth(m), opening, closing: S.money, events, transfers, income: hh,
    incomeDetails: { personal: net, partner: mp ? mp.net / MONTHS : 0, rehire: lateLife.income, ...(aid ? { aid } : {}) },
    tier: tierNow, living, plans, rent, mortgage: mortgage.cash, mortgageInterest: mortgage.interest,
    mortgageHpf: mortgage.hpf, debtRepaid, depositInterest, debtInterest,
    shortfall: basic - basicPaid + rentDue - rent, arrears: mortgage.arrears, debt: S.debt };
  if (!S.headless) {
    const history = S.statements ||= previous ? [previous] : [];
    const last = history[history.length - 1];
    if (last?.year === S.statement.year && last.month === S.statement.month) history[history.length - 1] = S.statement;
    else history.push(S.statement);
  }
  const totals = S.cashflow ||= { months: 0, income: 0, spending: 0, mortgage: 0, debtRepaid: 0 };
  totals.months++; totals.income += hh; totals.spending += living + rent + plans;
  totals.mortgage += mortgage.cash; totals.debtRepaid += debtRepaid;
  S.relInc = clamp((hh * MONTHS / (f.married ? 1.6 : 1) / (P * REL_REF) - 1) * 6, -10, 10);
  // 存款最多的时候（结局页、标签「千万家财」）：现金加上理财和基金，都是攒下的钱（只看现金的话，钱多的人一半放在理财里，看着少了一半）
  const saved = S.money + invBal();
  if (saved > S.stats.maxMoney) S.stats.maxMoney = saved;
  tightMonth(S.statement.shortfall, previous?.debt ?? 0);
  if (maid) maidMonth();
  freshAidMonth(P, H.cons); // 刚出校门手头紧：家里接济，不弹窗
  frugalEnd();
}
// 保姆：存款见了底、这个月付不起了，就辞了（之后手头紧了的抉择照常问）
function maidMonth() {
  if (!(S.statement.shortfall > 1) && S.money > maidFeeY() / MONTHS) return;
  S.flags.maid = 0;
  const kids = S.fam.kids.some(k => k.alive && k.age >= 25);
  log(seedSay('maidEnd', [kids ? '存款见了底，保姆辞了。孩子们商量好，轮流回来照看你。' : '存款见了底，保姆请不起了。往后的日子，就靠自己慢慢挪。',
    `保姆走的那天，把你常吃的几样药按早中晚分好，装进了药盒。${kids ? '往后是孩子们轮流来。' : '往后就靠你自己了。'}`]), 'bad');
}
/** 你的小家算几个人（budget.ts 的 familySize）：你、配偶、还在上学年纪、跟着你的孩子。
 *  跟着对方的孩子不算你家的人口；在外地上大学的孩子住在学校，学费生活费另交（uniMonth），也不算 */
export function mySize() {
  const f = S.fam, mate = f.married && f.partner && f.partner.alive;
  return familySize(mate ? 2 : 1, f.kids.filter(child => child.alive && child.age < 22 && !child.ex && !kidAtUni(child)).map(child => child.age));
}
// ===== 孩子上大学 =====
// 孩子高考考上本科、大专（family.ts 的 kidsMonth 在 6 月记下 k.path），那年 9 月起每年开学交一学年的学费和生活费，本科四年、大专三年。
// 学费加最省的生活费和你自己上学时家里交的一样（household.ts 的 SCHOOL_COST）；生活费跟着家里的日子走，
// 家里每人花的钱是一般人家的几倍，就多给几倍（0.8–2.5 倍，估计）：普通人家一年两万上下，宽裕的人家四五万。
// 手上的钱不够的，不够的部分孩子去办助学贷款（每年不超过上限，算孩子的），再不够的你去借
export const UNI_YEARS: Record<string, number> = { 本科: 4, 大专: 3 };
const uniLv = (k: Kid) => !k.path ? null : k.path.includes('本科') ? '本科' : k.path.includes('大专') ? '大专' : null;
/** 这个孩子正在上大学（学费生活费由你交） */
export const kidAtUni = (k: Kid) => k.uni != null && nowM() < k.uni;
/** 这一学年的学费和生活费 */
export const uniFee = (lv: string) => Math.round(SCHOOL_COST[lv] * clamp((S.liveX ?? LIVE_MID) / LIVE_MID, 0.8, 2.5) / 100) * 100;
function uniMonth(m: number) {
  if (calMonth(m) !== 9) return;
  for (const k of S.fam.kids) {
    const lv = uniLv(k);
    if (!k.alive || k.ex || !lv) continue;
    const first = k.uni == null;
    if (first) { if (k.age > (k.rt ? 20 : 19)) continue; k.uni = nowM() + UNI_YEARS[lv] * MONTHS; } // 复读过一年的晚一岁
    if (!kidAtUni(k)) continue;
    const fee = uniFee(lv), cash = Math.max(0, liquidBalance());
    const loan = Math.min(Math.max(0, fee - cash), STU_LOAN_CAP[lv]);
    changeMoney(loan - fee);
    if (first) {
      const t = k.sex === 'M' ? '他' : '她', pt = S.fam.married && S.fam.partner?.alive ? S.fam.partner.name : '', x = wan(fee);
      log(seedSay('uniFee' + k.name, [`${k.name}的录取通知书里夹着缴费单。学费加上每个月的生活费，一年要${x}。`, `${k.name}的录取通知书是快递送来的，信封上印着学校的大门。里面夹着一张缴费单，学费加生活费，一年要${x}。`,
        `开学前，你把${k.name}的学费和头一个月的生活费一起转了过去。算下来，一年要${x}。`, [!loan && !!pt, `交完${k.name}的学费，你和${pt}算了算，学费加生活费一年要${x}。${pt}说：「供得起。」`],
        [lv === '大专', `${k.name}去读大专了。学费不算贵，加上生活费，一年也要${x}。`], [!loan, `${k.name}的学费、住宿费、生活费，你列了一张表，一年要${x}。${t}看了一眼，说以后一定还你，你说用不着。`]])
        + (loan ? `家里一时拿不出这么多，${k.name}办了${wan(loan)}的助学贷款。` : ''), 'ev');
    }
    else if (loan && !k.uniLoan) log(`又到开学交钱的时候，家里手头紧，${k.name}办了${wan(loan)}的助学贷款。`, 'ev');
    if (loan) k.uniLoan = 1;
    noteMoney(`${k.name}的学费和生活费`, loan - fee);
  }
}
/** 照生活方式 k（plans/style.ts 的选项）过，这个月要花多少、算哪一档（行动单上给玩家看） */
export function myLiving(k: string) {
  const H = here(), size = mySize(), cost = livingCost(S.incQ ?? 1, H.live, size, k);
  return { cost, tier: tierOf(cost, H.live, size), x: liveX(cost, H.live, size) };
}
// ===== 失业保险金 =====
// 《失业保险条例》第14、17条：缴费满 1 年、非本人意愿中断就业的可以领；缴费 1–5 年最长 12 个月、5–10 年 18 个月、10 年以上 24 个月；
// 重新就业后再失业的，缴费时间重新计算，上次没领完的月数可以合并，最长 24 个月。
// 金额：2024 年全国月人均 1,898 元（人社部统计公报），各地按最低工资的八到九成定，地区差距比收入差距小：
// 按所在省城镇人均可支配收入相对全国的 0.5 次方调整（估计；北京约 2,470 元/月，实际 2,000–2,400 元）。
// 简化：只要待业、交过失业保险就领，不区分是不是自己辞职（游戏里待业多是被裁、公司倒闭、没考上）
export const UI_YEAR = 1898 * 12;
export const uiEntitle = (y = S.uiY || 0) => y >= 10 ? 24 : y >= 5 ? 18 : y >= 1 ? 12 : 0;
/** 现在失业的话最长能领几个月（裁员抉择的卡片可以用它） */
export const uiMonths = () => S.flags.empIns ? Math.min(24, (S.uiM || 0) + uiEntitle()) : 0;
export const uiPay = () => { const pv = PBY[S.loc.p]; return UI_YEAR * fpow((pv.incU || pv.inc) / NAT_URBAN_INC, 0.5); };
// 失业登记：第二回起接着前一回写
// 第几回办失业登记：第四回起写是第几回（原来四回以后都是「又失业了。」，一局里读到两遍一样的）
// 第一回按种子换几种说法（原来六成多的局里一字不差）
const uiReg = (n: number) => [seedSay('uiReg', ['办了失业登记，', `去${S.loc.city}的人社局办了失业登记，取号排了一上午。`, '在手机上办了失业登记，比想的简单，十分钟就填完了。', '去社区的服务站办了失业登记，窗口的大姐说：「别急，会找着的。」']),
  '又去办了一次失业登记，窗口的人翻了翻你以前的记录。', '第三次去办失业登记，窗口的人已经认得你了。'][n - 1] ?? `第${['', '', '', '', '四', '五', '六', '七', '八', '九'][n] || n}次办失业登记。`;
/** 这个月的失业保险金：待业的第一个月办领取，之后每月发一次，领满为止 */
function uiMonth() {
  if (S.job !== 'seeking') { S.uiOn = false; return 0; }
  if (!S.uiOn) {
    S.uiOn = true; S.uiM = uiMonths(); S.uiY = 0;
    // 写成人话：每个月能领多少、能领多久。原来是「开始领失业保险金：每月约1640元，最多领18个月」配《失业保险条例》第17条，像人社局的通知
    if (S.uiM) { const m = S.uiM, d = m === 12 ? '一年' : m === 18 ? '一年半' : m === 24 ? '两年' : `${m}个月`; log(`${uiReg(nth('uiReg'))}失业金每个月能领${Math.round(uiPay() / MONTHS / 100) * 100}块上下，能领${d}。`, 'ev'); }
  }
  if (!(S.uiM > 0)) return 0;
  S.uiM--;
  return uiPay() / MONTHS;
}
// 当地的收入、消费、房价、工资基数只取决于在哪里（地点数据是常量）：每月都要用，按地点缓存，只省掉重复计算，结果完全相同
let hereKey: { p: string; city: string; kind: string } = null, hereVal: { inc: number; cons: number; live: number; hp: number; wb: number } = null;
function here() {
  const L = S.loc, k = hereKey;
  if (!k || k.p !== L.p || k.city !== L.city || k.kind !== L.kind) {
    hereKey = { p: L.p, city: L.city, kind: L.kind };
    hereVal = { inc: placeInc(L), cons: placeCons(L), live: placeLive(L), hp: placeHp(L), wb: wageBase(L) };
  }
  return hereVal;
}
// 个体户、销售、小老板的收入一年好一年坏：每年抽一次（这一年第一个干这类工作的月份，通常就是第 0 个月），这一年每个月都乘同一个倍数。
// 抽的是标准正态值 z，倍数是 exp(v·z − v²/2)（原来是 exp(v·z)，均值 exp(v²/2)：小老板被放大到 ×1.28、个体户 ×1.20）。年中换到另一种波动的行当，沿用这一年的运气。
// z 限在 ±LUCK_Z 以内（估计）：原来不封顶，小老板偶尔抽到 ×10（一年税前一百六十多万），存款一年翻倍，时间线上却什么都没有。
// 封顶以后最多约 小老板 ×3.2、个体户 ×2.8、销售 ×1.9，最少约 ×0.2、×0.26、×0.47；再除以封顶后的均值（luckMean），这一行多年平均的收入仍是 JOBS 里的倍数。
// 倍数到 LUCK_LOG 以上的年份，在这一年最后一个月写进时间线（moneyMonth）
export const LUCK_Z = 2, LUCK_LOG = 1.8;
const luckMeans = new Map<number, number>();
// exp(v·clamp(z) − v²/2) 的均值：在 [−8, 8] 上按 0.001 的步长数值积分（每种 v 只算一次；只用加减乘除和 fexp，各环境结果相同）
function luckMean(v: number) {
  let k = luckMeans.get(v);
  if (k == null) {
    k = 0;
    for (let i = -8000; i <= 8000; i++) { const z = i / 1000; k += fexp(-z * z / 2 + v * clamp(z, -LUCK_Z, LUCK_Z) - v * v / 2); }
    k = k / 1000 / Math.sqrt(2 * Math.PI);
    luckMeans.set(v, k);
  }
  return k;
}
export const luckOf = (v: number, z: number) => fexp(v * clamp(z, -LUCK_Z, LUCK_Z) - v * v / 2) / luckMean(v);
function incomeLuck(v: number) {
  if (!v) return 1;
  const L = S.incLuck && S.incLuck.a === S.age ? S.incLuck : (S.incLuck = { a: S.age, z: gauss(0, 1) });
  return luckOf(v, L.z);
}
/** 这一年已经抽好的收入运气倍数（界面显示用，不消耗随机数；这一年还没抽过就是 1） */
export function incomeLuckNow(v = (JOBS[S.job] || {} as any).v) {
  return v && S.incLuck && S.incLuck.a === S.age ? luckOf(v, S.incLuck.z) : 1;
}
// 第 n 回好年景按种子挑一句；说法用完了不再写
const luckOfN = (id: string, xs: string[][]) => { const n = nth(id); return n <= xs.length ? seedSay(`${id}.${n}`, xs[n - 1]) : null; };
// 收入运气特别好的一年：在这一年最后一个月写一条
function luckLog(v: number) {
  const k = incomeLuckNow(v);
  if (k < LUCK_LOG) return;
  // 好年景一辈子会有几回：第二回起换个说法，三回以后不再写。
  // 不念「税前约X万元，是平常年份的2.1倍」（像念财报）：说成人话，赚的顶得上平常几年
  const r = k >= 2.6 ? '顶得上平常两三年' : k >= 2.2 ? '顶得上平常两年还多' : '顶得上平常两年';
  const t = S.job === 'sales'
    ? luckOfN('luckSales', [[`这一年业绩特别好，提成拿了不少，一年挣的${r}。`, `这一年签下了好几个大单，挣的${r}。年底你请组里的人吃了一顿火锅。`,
      `这一年的业绩排进了公司前几名。发奖金那天，你先给家里转了一笔。`], [`又是业绩好的一年。年会上你上台领了奖，奖状带回家，在柜子上摆了好几个月。`], [`这一年单子一个接一个，月月都有提成。年底一算，${r}。`]])
    : luckOfN('luckShop', [[`这一年生意特别好，年底一算，赚的${r}。`, `这一年赶上了好时候，店里天天有人排队。年底一算，赚的${r}。`,
      `这一年生意出奇地好。年底对账的时候，你以为自己算错了。`], [`生意又好了一年。年底盘账的时候，你算了两遍。`], [`这一年运气好，进货的钱刚压下去就卖空了，赚的${r}。`]]);
  if (t) log(t, 'good');
}
// 职工养老保险的缴费记录：交了几年（y）、每年工资相对当地城镇人均可支配收入的倍数之和（r）、其中在机关事业单位的年数（s）。
// 只交城乡居民养老保险的职业（务农、打零工、个体户……）不算。每个月在岗记一个月（w 是这个月的缴费基数：本人工资限在社平工资的 60%–300%，
// 小老板按灵活就业 60% 档，见 tax.ts 的 penBase）：y、s 加 1/12 年，r 加这个月缴费基数折成一整年后的倍数 × 1/12，所以 r ÷ y 仍是平均倍数
export function penMonth(w: number) {
  if (RESID_PENSION_JOBS.has(S.job)) return;
  const pv = PBY[S.loc.p], P = S.pen || (S.pen = { y: 0, r: 0, s: 0 });
  P.y = plusMonth(P.y); P.r += w / (pv.incU || pv.inc); if (JOBS[S.job].stable) P.s = plusMonth(P.s);
}
// 退休以后每月的收入：养老金，加上成年子女每人每年给的一些（按当地消费水平估计）
function retireMonthly(cons: number) {
  return ((S.pension || 0) + kidSupportY(cons)) / MONTHS;
}
// 养老院：每人每年约当地人均可支配收入的一半（估计；含吃住和日常照料，普通床位多在每月两三千元），老伴还在的两个人一起住。
// 有便宜的：乡镇敬老院、公办养老院的多人间约一半的钱（CARE_LOW_K，估计）；没有子女、没有进项的特困老人，敬老院由政府供养，不要钱（careLv 2）
export const CARE_K = 0.5, CARE_LOW_K = 0.25;
const careN = () => 1 + Number(!!(S.fam.married && S.fam.partner && S.fam.partner.alive));
export const careFeeY = (lv = S.flags.careLv || 0) => placeInc() * (lv >= 2 ? 0 : lv === 1 ? CARE_LOW_K : CARE_K) * careN();
// 在家请保姆：每年约当地人均可支配收入的六成（估计；和给父母请护工一样，household.ts 的 NURSE_K），一家请一个
export const MAID_K = 0.6;
export const maidFeeY = () => placeInc() * MAID_K;
/** 退休以后一年的到手收入：养老金、成年子女给的，加上老伴的收入（养老院的抉择用来看付不付得起） */
export function oldIncomeY() {
  const f = S.fam, mate = f.married && f.partner && f.partner.alive ? f.partner : null;
  return retireMonthly(here().cons) * MONTHS + (mate ? matePay(mate, 0).net : 0);
}
/** 界面用：这个月的收入，税前（gross）和到手（net），不消耗随机数。上班的是工资（含销售的提成系数、个体户和小老板的生意系数），扣五险一金、个税；
 *  退休的是养老金加成年子女给的；待业的是失业保险金（都不交税）。和 moneyMonth 里记进 S.income / S.net 的同一套算法（那两个是上个月月底的 × 12），不含配偶的收入、返聘 */
export function monthlyPay(): { gross: number; net: number } {
  const J = JOBS[S.job];
  if (J && J.m) { const p = myPay(), pen = S.job === 'farmer' && S.pension ? S.pension / MONTHS : 0; return { gross: p.gross / MONTHS + pen, net: p.net / MONTHS + pen }; }
  const x = S.job === 'retired' ? retireMonthly(here().cons)
    : S.job === 'seeking' && S.flags.empIns && (S.uiOn ? S.uiM > 0 : uiMonths() > 0) ? uiPay() / MONTHS : 0;
  return { gross: x, net: x };
}
// 当前工作的年薪（税前，不含个体户、销售的年度波动）
export const wageRate = () => { const J = JOBS[S.job]; return J && J.m ? wageBase() * jobM() * S.wageK * expK() : 0; };
/** 夫妻俩谁的税前工资高（配偶退休、没有工作时是 0） */
const mateGross = (mate: Partner | null) => mate && !mate.retired && mate.jk ? mate.inc : 0;
const marriedMate = () => S.fam.married && S.fam.partner && S.fam.partner.alive ? S.fam.partner : null;
/** 你的工资明细（一年）：w 是税前年薪（默认是现在的工资 × 这一年的收入运气）。夫妻都有工资时孩子的扣除各扣一半，住房的扣除由工资高的那个扣 */
export function myPay(w = wageRate() * incomeLuckNow(), mate: Partner | null = marriedMate(), rows?: DedRow[]): NetPay {
  const mg = mateGross(mate);
  return netOf(w, { jk: S.job, p: S.loc.p, hpf: S.hpfOn ? S.hpfRate : 0, ded: dedOf(null, true, mg > 0 && w > 0, w >= mg, rows), resid: !!S.flags.noSI });
}
/** 配偶的收入明细（一年）：在职按税前工资扣五险一金、个税；退休以后的养老金免税。myW 是你的税前年薪 */
export function matePay(p: Partner, myW: number, rows?: DedRow[]): NetPay {
  const g = mateGross(p);
  if (!g) return netOf(p.inc || 0, { jk: 'retired', p: S.loc.p });
  return netOf(g, { jk: p.jk, p: S.loc.p, hpf: p.hpf && HPF_JOB[p.jk] ? HPF_JOB[p.jk][1] : 0, ded: dedOf(p, true, myW > 0, g > myW, rows) });
}
/** 对方的收入明细（界面显示「税前 X，到手 Y」用）：配偶同 matePay；恋爱对象只算对方自己的扣除（孩子、住房不算），在对方工作的省份参保 */
export function partnerPay(p: Partner, rows?: DedRow[]): NetPay {
  const f = S.fam;
  if (p === f.partner && f.married) return matePay(p, wageRate() * incomeLuckNow(), rows);
  if (!p.jk || p.retired) return netOf(p.inc || 0, { jk: 'retired', p: S.loc.p });
  return netOf(p.inc, { jk: p.jk, p: partnerLoc(p).p, hpf: p.hpf && HPF_JOB[p.jk] ? HPF_JOB[p.jk][1] : 0, ded: dedOf(p, false, false, false, rows) });
}
