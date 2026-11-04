// 回响：前面出现过的人、做过的选择，后面再回来（见 AGENTS.md「回响」）。
// · 人：发小（bestie 事件里认识）、初恋（kidCrush / crush 里喜欢上的那个人）、小时候被欺负的那个同学。名字和去向记在 S.ppl；
// · 选择：童年小抉择（S.flags.kid）、走过的岔路口（S.forks），过了几十年在时间线上被提起。
// 回响事件和一般的随机事件一样排进每年的位置（schedule.ts），权重高一些，到了年龄窗口多半会遇到。
// 发小那条线里有两个真正的岔路口：拉你合伙创业（venture）、找你借钱（palloan），放在 ECHO_DEC 里，由 decisions.ts 并进 DEC。
import type { Fork, Kid, Sex } from '../types';
import { calYear } from '../monthly';
import { S } from '../state';
import { chance, clamp, pick, ri, wpick } from '../rng';
import { makeName } from '../names';
import { eff } from '../stats';
import { wan } from '../format';
import { placeInc } from '../place';
import { kidsAlive, sibsAlive } from '../family';
import { moneyAround, out, seedSay, vary } from '../journal';
import { nowM } from '../calendar';
import { WHY_N, makePartner, type Love } from '../romance';
import { hire, isWorking, quitJob } from '../career';
import { awayFromHome, farFromParents, plainHome } from '../place';
import { bothParents, carer, parentsWord } from '../parents';
import { grownClose } from '../actions';
import { hobby } from '../hobby';

// 和发小的交情，时间线、小传、标签、离世那一幕都按这两条线说，免得一边写「渐渐走远了」、一边写「做了六十年的朋友」：
// PAL_LIFE 以上是一辈子的朋友（标签「一辈子的朋友」），PAL_KEPT 以上交情一直还在（走的时候写「做了几十年的朋友」），再低就是走远了
export const PAL_LIFE = 65, PAL_KEPT = 40;
/** 一个反复出现的人。close：和你的亲疏（0–100）；fate：这个人这一生大概会怎么走 */
export interface Pal {
  name: string; sex: Sex; at: number; close: number; alive: boolean;
  fate?: 'home' | 'big' | 'rich' | 'down' | 'abroad';
  city?: string; gao?: boolean;            // 发小去了哪座城市；中考上没上普通高中
  single?: boolean;                        // 初恋：同学聚会时还是一个人
  venture?: 'boom' | 'meh' | 'bust';       // 发小拉你创业，那家公司后来怎么样了（你去没去都一样）
  loan?: { amt: number; at: number; back: number | null }; // 借给发小的钱：几岁借的、几岁还（null 不还）
  vow?: 'gao' | 'city' | 'base' | 'wed' | 'swap'; // 小时候的约定：考同一所高中、一起去大城市、秘密基地、给对方当伴郎伴娘、交换最宝贝的东西
}
declare module '../types' {
  interface Life { ppl?: { pal?: Pal; crush?: Pal; bullied?: Pal } }
}

const ta = (p: Pal) => p.sex === 'M' ? '他' : '她';
const BIG_CITIES = ['深圳', '上海', '北京', '杭州', '广州', '成都'];
// 发小留在老家做什么：读过高中的多半读了大学回来，没读的早早工作了。跟着爸妈在城里长大的，发小留在的是那座城市
const homeJobs = (gao: boolean, home: string, county: string, town: string) => gao
  ? [`进了${county}的银行`, `回${town}的中学当了老师`, `考进了${home}的派出所`, `进了${county}的电厂`]
  : [`在${home}开了一家小超市`, `在${town}开了一家修车铺`, `在${town}开了一家快递驿站`, `在${county}的厂里当了班组长`];
const ppl = () => (S.ppl ||= {});
const person = (sex: Sex): Pal => ({ name: makeName(sex, chance(0.92) ? '汉族' : S.eth, undefined, S.birthYear).full, sex, at: S.age, close: 60, alive: true });
const kidPick = (id: string) => S.flags.kid && S.flags.kid[id];
/** 一辈子在某一项上放了多少格·年（focus.ts 的 S.fy） */
const fy = (k: string) => (S.fy && S.fy[k]) || 0;
// 回响和人生标签的门槛：比自动分配下九成的人生都高（活过 60 岁的人生里：工作 p90 约 26、家人 37、爱好 21、运动加养身体约 50、朋友 33）
export const FY = { work: 32, family: 42, hobby: 25, health: 58, friends: 38 };

// ===== 认识的人 =====
/** 交到最好的朋友（events.ts 的 bestie）：多半同性。这个人以后大概会怎么走，现在就定下 */
export function meetPal() {
  const p = person(chance(0.85) ? S.sex : S.sex === 'M' ? 'F' : 'M');
  p.close = 55;
  p.fate = wpick([['home', 3], ['big', 3], ['rich', 1.2], ['down', 1.5], ['abroad', 0.5]]);
  p.city = p.fate === 'big' || p.fate === 'rich' ? pick(BIG_CITIES) : null;
  p.gao = chance(0.62);
  // 小时候的约定（原来人人都是「约好考同一所高中」，葬礼上想起的也是这一句）：中考、婚礼、葬礼都接着它写
  p.vow = pick([...(S.age >= 9 ? ['gao', 'gao'] : []), 'city', ...(S.age <= 11 ? ['base'] : []), ...(p.sex === S.sex ? ['wed'] : []), 'swap']);
  ppl().pal = p;
  return p;
}
// 交换的东西：交朋友时、几十年后送别时是同一样（seedSay 同一个 key，按种子挑，挑到的总是同一个）
const SWAP: [string, string, string][] = [['一盒攒了很久的卡片', '一颗最大的玻璃弹珠', '那颗玻璃弹珠'], ['一本翻烂了的漫画书', '一个会发光的钥匙扣', '那个钥匙扣，早就不亮了'],
  ['一张自己画的藏宝图', '一块从河边捡来的、心形的石头', '那块心形的石头'], ['一支带香味的自动铅笔', '一枚亮闪闪的徽章', '那枚徽章，上面的漆都掉光了']];
const swapI = () => +seedSay('palSwap', ['0', '1', '2', '3']);
/** 交到最好的朋友那一句：说的是你们的约定 */
export function palMeetText(p: Pal) {
  const n = p.name, t = ta(p), r = S.loc.kind === 'rural';
  if (p.vow === 'city') return seedSay('palCity', [`交到了一个最好的朋友，叫${n}。你们趴在${r ? '村口的桥栏杆上' : '楼顶的栏杆上'}说好了：长大了，一起去大城市。`, `交到了一个最好的朋友，叫${n}。你们看电视里的大城市，一栋楼比一栋楼高。${t}说：「长大了我们一起去。」你说好。`]);
  if (p.vow === 'base') return seedSay('palBase', [`和${n}成了最好的朋友。你们在${r ? '后山的一个土坡后面' : '小区后面的空地上'}搭了一个「秘密基地」，说好了谁也不告诉。`, `和${n}成了最好的朋友。你们在${r ? '村后的竹林里' : '车棚后面的角落里'}有一个「秘密基地」，里面藏着一个饼干盒，装满了你们俩的宝贝。`]);
  if (p.vow === 'wed') return seedSay('palWed', [`和${n}成了最好的朋友。你们拉了钩：以后谁先结婚，另一个就当${S.sex === 'M' ? '伴郎' : '伴娘'}。`, `和${n}成了最好的朋友。${t}说以后结婚要请你当${S.sex === 'M' ? '伴郎' : '伴娘'}，你说那你也得当我的。你们为了谁先结婚吵了一下午。`]);
  if (p.vow === 'swap') { const [mine, his] = SWAP[swapI()]; return `和${n}成了最好的朋友。你们交换了自己最宝贝的东西：你给了${t}${mine}，${t}给了你${his}。`; }
  return seedSay('palGao', [`交到了一个最好的朋友，叫${n}。你们约好以后考同一所高中。`, `交到了一个最好的朋友，叫${n}。你们每天一起上学，在路口等对方，谁也没迟到过。说好了以后考同一所高中。`,
    `和${n}成了最好的朋友。期末考完，你们对着答案估分，说好了，以后要考同一所高中。`]);
}
/** 发小走了，你想起的是小时候的那个约定 */
const palVowTail = (p: Pal) => p.vow === 'city' ? `葬礼上你一直在想，小时候你们趴在栏杆上说好了，长大了一起去大城市。`
  : p.vow === 'base' ? `葬礼回来，你绕到了小时候的那个「秘密基地」。那里早就${S.home.kind === 'rural' ? '长满了荒草' : '盖起了楼'}，你还是在那儿站了一会儿。`
  : p.vow === 'wed' ? `葬礼上你一直在想，小时候你们拉过钩：谁先结婚，另一个就当${S.sex === 'M' ? '伴郎' : '伴娘'}。${S.done.palWed != null && p.close >= 45 ? `${ta(p)}后来真的来了。` : ''}`
  : p.vow === 'swap' ? `回到家，你翻出了${SWAP[swapI()][2]}。几十年了，它一直在你的抽屉里。`
  : '葬礼上你一直在想，那年你们约好要考同一所高中。';
/** 喜欢上的那个人（kidCrush 抉择、crush 事件）：异性，只认第一个 */
export function meetCrush() {
  const P = ppl();
  return P.crush ||= person(S.sex === 'M' ? 'F' : 'M');
}

// ===== 回响事件 =====
const pal = () => S.ppl?.pal?.alive ? S.ppl.pal : null;
const married = () => S.fam.married && !!S.fam.partner && S.fam.partner.alive;
const justMarried = () => married() && S.age - S.fam.partner.marriedAt <= 1;
const taL = (l: Love) => l.sex === 'M' ? '他' : '她';
// 后来又走到一起的（兜兜转转又在一起了、又结了婚）：旧的那一段不再当前任写，不然「碰见了 Ta，牵着一个孩子」写的是你自己的另一半
const cameBack = (l: Love) => (S.loves || []).some(x => x !== l && x.kind === 'love' && x.name === l.name && x.at >= l.at);
// 分开至少 y 年的前任（没和你结过婚的）
const ex = (y: number) => (S.loves || []).find(l => l.kind === 'love' && l.end != null && l.wed == null && S.age - l.end >= y && !cameBack(l));
// 因为外面的事分开、至少五年的前任
const exOut = () => (S.loves || []).find(l => l.kind === 'love' && l.end != null && l.wed == null && ['ldr', 'parents', 'house', 'wait'].includes(l.why) && S.age - l.end >= 5 && !cameBack(l));
// 没选的人，至少五年前（在一起过的人不算「没追的」：又联系上了没再在一起的，是前任）
const missed = () => (S.loves || []).find(l => l.kind === 'missed' && S.age - l.at >= 5 && !(S.loves || []).some(x => x.kind === 'love' && x.name === l.name));
// 一个人：离了婚、丧偶的，或者三十五岁以后一直没结婚的
const alone = () => !S.fam.married && !S.fam.dating && !S.cand && (S.flags.divorced != null || S.flags.widowed != null || S.age >= 35 && !S.fam.partner);
/** 把一个抉择排在稍后：回响事件引出的岔路口。快到年底的就排在当下（不能排到现在之前：原来封顶 0.999，
 *  一年最后一刻发生的事会把抉择排进过去，真实游玩时马上弹出、重放时却停在它前面，重放对不上） */
function soon(id: string) {
  const at = S.t + 0.005 <= 0.999 ? S.t + 0.005 : S.t;
  let i = S.queue.length; while (i > 0 && S.queue[i - 1].at > at) i--;
  S.queue.splice(i, 0, { at, type: 'dec', id });
}

// ===== 当年没选的那条路（echoFork）=====
// 只想那些真改了走向的（读书、去不去大城市、结不结婚、要不要孩子……）：「要是当年裁员名单上选了主动去谈」读着不像会在半夜想起来的事
const FORK_LIGHT = new Set(['layofflist', 'jobhop', 'palloan', 'sibloan', 'kidhome', 'heritage', 'oldhome', 'house', 'custody', 'tight', 'illness', 'newyear', 'parents']);
const forkStill = (f: { a: number; id: string; alt: string[] }) => f.a >= 15 && f.a <= 40 && f.alt.length > 0 && !FORK_LIGHT.has(f.id)
  && !(f.id === 'single' && (S.loves || []).some(l => l.wed != null && l.wed > f.a));

// 想起当年没选的那条路，用自己的话说（原来是「要是当年选了『分手』」，把弹窗标题和选项原样塞进引号里，像机器写的）
// 职高毕业那年没去的那份工作：按学的专业说（原来一律是「进了厂当技术工人」，学护理的那一条是去医院当护士）
const VOC_ALT: Record<string, string> = {
  护理: '去医院当了护士，现在大概已经带着一群小护士了', 学前教育: '去幼儿园当了老师，现在教过的孩子都该工作了', 烹饪: '去饭馆后厨学了手艺，现在大概有了自己的小馆子',
  电子商务: '去电商公司做了运营，现在会在做什么', 汽车维修: '去修车厂当了技工，现在大概已经是带徒弟的老师傅了',
};
function forkThought(f: Fork, alt: string, altLabel = ''): string {
  const a = f.a, k = f.k || '', n = S.age - a, pw = parentsWord();
  const who = f.title.startsWith('妈妈') ? '妈妈' : '爸爸', t = who === '妈妈' ? '她' : '他';
  const kidsN = S.fam.kids.filter(x => x.alive).length;
  const T: Record<string, () => string | null> = {
    marry: () => k === 'yes'
      ? S.flags.divorced != null && S.flags.divorced > a ? `有时会想起${a}岁那年答应结婚的那个晚上。要是那时候再等一等、看清楚一点，后来那些年会不会好过一些？`
        : alt === 'no' ? `有时会想起${a}岁那年。要是那时候没点头，现在每天一起吃晚饭的，会是谁？` : `有时会想，${a}岁那年要是没那么急着结婚，再处几年，日子会不会是另一个样子。想到这儿你又笑了：哪有那么多要是。`
      : k === 'no' ? `有时会想起${a}岁那年分开的那个人。要是那天点了头，现在的日子会是什么样子？`
      : `${a}岁那年，你说「再等等」。后来的事，就这么一点点定了下来。有时你会想，要是那天直接点了头呢？`,
    baby: () => f.title.includes('再要')
      ? k === 'no' ? `有时会想，要是${a}岁那年再要一个，家里现在会不会热闹一点。` : kidsN >= 2 ? `最累的那几年，你也想过：要是${a}岁那年没再要一个呢？现在看着两个孩子凑在一块儿说话，这个念头早就没了。` : null
      : k === 'yes' ? (kidsN ? `有时会想，要是${a}岁那年没要孩子，你会去多少地方、过多少自在日子。可一想起孩子小时候攥着你手指的样子，这个念头就散了。` : null)
      : kidsN === 0 ? `有时会算一算：要是${a}岁那年要了孩子，现在${n >= 22 ? '也该工作了' : n >= 18 ? '该上大学了' : `也该${n}岁了`}。` : null,
    zhongkao: () => k === 'work' ? `${a}岁就出来干活了。有时看到穿校服的孩子，你会想：要是那年接着读下去，后来的路会不会宽一点。`
      : k === 'redo' ? '中考复读的那一年，你后来很少提起。有时会想，要是那年直接去读了，现在会在哪儿。'
      : k === 'voc' ? '有时会想起中考那年。要是那时候复读一年、再考一次，你会不会也坐进高中的教室？'
      : '有时会想，要是中考那年去读了职高，早几年学门手艺出来干活，现在会是什么样子。',
    gaokao: () => k === 'work' ? `${a}岁那年没去读大学，直接出来工作。有时看到别人家孩子的毕业照，你会想起那张没填的志愿表。`
      : k === 'redo' ? '复读的那一年，你后来很少提起。有时会想，要是那年就去读了，现在会在哪儿。'
      : '有时会想起填志愿的那个晚上。要是那时候填了另一所学校、另一座城市，现在身边的，会是另一群人吧。',
    graduate: () => alt === 'big' ? '有时会想，要是毕业那年去了大城市，现在会不会也在哪栋高楼里，过着另一种日子。'
      : alt === 'civil' ? '有时会想，要是毕业那年考了编，日子会不会安稳些。可安稳日子是什么样的，你也说不太清。'
      : alt === 'home' ? `有时会想，要是毕业那年回了家乡，现在${pw ? `离${pw}很近，周末回去吃顿饭，走路就到` : '大概天天走在小时候走过的那几条街上'}。`
      : alt === 'kaoyan' ? '有时会想，要是毕业那年接着读了研，现在走的会不会是另一条路。'
      : alt === 'abroad' ? `有时会想，要是毕业那年去${altLabel.match(/去(.+?)读研/)?.[1] || '国外'}读了研，现在会在哪儿，说着哪一种话。`
      : '有时会想，要是毕业那年留在了读书的那座城市，现在会认识些什么人。',
    bigcity: () => k === 'go' ? `有时会想，要是${a}岁那年没去大城市、留在了老家，日子大概会简单一些，离家也近一些。`
      : `${a}岁那年没去大城市。有时在电视上看到那里的楼，你会想，那里本来也可能有一扇窗户是你的。`,
    vocgrad: () => alt === 'zhuan' ? '有时会想，要是职高毕业那年接着去读了大专，现在会在做什么。'
      : alt === 'skilled' ? `有时会想，要是职高毕业那年${VOC_ALT[S.flags.vocMj] || '进了厂当技术工人，现在大概已经是带徒弟的老师傅了'}。`
      : '有时会想，要是职高毕业那年去了大城市打工，现在会在哪儿。',
    parentcare: () => alt === 'back' ? `有时会想起${who}病倒的那一年。要是那时候辞了工作回去照顾，能不能多陪${t}一些日子？`
      : `有时会想起${who}病倒的那一年。那时候拿的主意，到现在你也说不清对不对。`,
    single: () => k === 'solo' ? `${a}岁那年，你说不打算结婚了。有时夜里醒来也会想：要是那时候去相了亲呢？想完了，翻个身又睡着了。`
      : k === 'look' ? `${a}岁那年去相了亲。有时会想，要是那时候不着急，等一个自己遇上的人，会是什么样子。`
      : `${a}岁那年，你说遇到了再说。后来就这么一年一年过去了。有时也会想，要是那时候主动一点呢？`,
    ldr: () => k === 'split' ? `有时会想起${a}岁那年因为异地分开的那个人。要是那时候咬咬牙坚持下去，现在会怎么样？`
      : `有时会想起${a}岁那年，两个人在两座城市的那段日子。要是那时候分开了，现在的你会在哪儿？`,
    split: () => k === 'divorce' ? `有时会想起${a}岁那年离婚的那个晚上。要是那时候再好好谈一次……你也知道，没有那么多要是。`
      : k === 'stay' ? `${a}岁那年，你们决定先这么过着。有时你会想，要是那时候分开了，现在会不会轻松一些。`
      : `${a}岁那年，你们坐下来好好谈了一次。有时想起来还后怕：要是那天谁先摔了门呢？`,
    homeback: () => k === 'home' ? '有时会想，要是那时候没回老家、还在外面，现在会是什么样子。'
      : pw ? `有时会想，要是那时候回了老家，能不能多陪${pw}几年。` : '有时会想，要是那时候回了老家，现在会不会过得踏实一点。',
    wedMove: () => k === 'apart' ? '两地分居的那几年，有时你会想，要是那时候让对方跟了过来，会不会少吵很多架。'
      : '有时会想，那年对方跟着你来了这座城市，把自己的工作放下了。你一直没问过，后不后悔。',
  };
  return T[f.id]?.() || `有时会想起${a}岁那年拿的那个主意。要是当时走了另一条路，现在会在哪里、过着什么样的日子？`;
}

// ===== 你的婚礼上的发小 =====
function palWedText() {
  const p = pal(), role = p.sex === S.sex ? (S.sex === 'M' ? '伴郎' : '伴娘') : '证婚人';
  // 小时候拉过钩当伴郎伴娘的（vow），婚礼上接着那一回写
  const hooked = p.vow === 'wed' && p.sex === S.sex;
  if (p.close >= 45) {
    p.close += 5; eff({ h: 2, so: 2 });
    // 从哪儿来：发小现在在哪（留在老家的、去了别的城市的、出了国的），婚礼在哪办（老家的流水席、县城的酒店、你上班那座城市的酒店）。
    // 原来一律「特意从老家赶回来」：两个人都在杭州、婚礼也在杭州，也是从老家赶回来
    const pt = S.fam.partner, atHome = pt.wedHow === 'farm' || (S.sex === 'M' ? S.home.kind === 'rural' : pt.rural);
    const wedAt = atHome ? (S.sex === 'M' ? 'home' : 'pt') : S.loc.city === S.home.city ? 'home' : S.loc.city;
    const from = p.fate === 'abroad' ? 'abroad' : p.city && p.city !== S.home.city ? p.city : 'home';
    const come = from === wedAt ? `${p.name}一大早就来了，帮着张罗了一整天，当了你的${role}` : from === 'abroad' ? `${p.name}特意从国外赶回来当你的${role}`
      : from === 'home' ? `${p.name}特意从老家赶${wedAt === 'pt' ? '过去' : '过来'}当你的${role}` : `${p.name}特意从${from}赶${wedAt === 'home' ? '回来' : '过来'}当你的${role}`;
    return `${come}，${hooked ? `说小时候拉过钩的，不能不算数。` : ''}敬酒的时候喝得比你还多。`;
  }
  eff({ h: -1 }); return `婚礼前给${p.name}发了请帖。${ta(p)}说实在走不开，转了一个大红包，附了一句「一定幸福」。${hooked ? '小时候拉过钩的事，你没提。' : ''}`;
}
/** 刚办完酒席：发小来没来（原来是排进以后某一年的事件，读着像婚礼过了一年才来当伴郎）。写过了，回响 palWed 就不再来 */
export function palAtWed(): string | null {
  if (!pal() || S.done.palWed != null || !married() || !['farm', 'hotel'].includes(S.fam.partner.wedHow)) return null;
  S.done.palWed = S.age; (S.evN ||= {}).palWed = 1;
  return palWedText();
}

// ===== 白事 =====
// 丧事按家里的规矩办（rite）：信伊斯兰教的几个民族土葬、速葬，不用棺材，请阿訇念经、做站礼；藏族请喇嘛念经，按老家的习俗天葬、火葬或水葬；
// 蒙古族请喇嘛念经，葬在家里的老坟地；其余的按城乡：农村在家里设灵堂、请吹打、村里人帮忙，火化以后照老规矩入棺下葬；城里在殡仪馆开告别会、骨灰进公墓。
// 原来不分民族，藏族爸爸的丧事也是「堂屋里搭起了灵棚」「火化以后入了棺」。藏族的写得克制：只写请喇嘛、点灯、送走，不写天葬台上的事。
// 来的人（兄弟姐妹、老家的发小、你的孩子）、之后的日子（头七、想打电话）都从已有的状态里来；第二场丧事接着第一场写（「又」「上一回」）。
// 去世的那个月、紧跟着去世那一条写（funerals，lifecycle.ts 的 endMonth 在家人的结算之后调用）：原来排到下个月，中间会夹着随礼、过年。
// 丧事的花费扣掉收的白包（估计约一半），兄弟姐妹分摊
declare module '../types' {
  // 等着办的丧事：谁、去世是出生后第几个月、当时和父母的亲疏、是不是离婚后不跟着生活的那一位、去世时是不是跟着你住（parentGone 会清掉 parWithMe）
  interface Flags { funeral?: { who: 'dad' | 'mom' | 'pt'; m: number; c: number; apart?: number; wm?: number }[] }
}
const MUSLIM = new Set(['回族', '维吾尔族', '哈萨克族', '东乡族', '撒拉族', '保安族', '柯尔克孜族', '塔吉克族', '乌孜别克族', '塔塔尔族']);
/** 家里办白事的规矩。一家人一个规矩：父母、配偶、你自己的后事都照它（按你的民族和老家）。
 *  muslim 土葬、速葬；sky / fire / water 藏族的天葬、火葬、水葬；mongol 蒙古族；han 其余的（按城乡）。
 *  藏族各地不一样：西藏，青海、四川、甘肃的农牧区多天葬，有的河谷地方水葬；别处的城里和云南多火葬。哪一家是哪一种按种子定（不耗随机数） */
export function rite(): 'muslim' | 'sky' | 'fire' | 'water' | 'mongol' | 'han' {
  const e = S.eth, p = S.home.p;
  if (MUSLIM.has(e)) return 'muslim';
  if (e === '藏族') {
    if (p !== 'XZ' && (S.home.kind !== 'rural' || p === 'YN')) return 'fire';
    const h = (S.seed >>> 0) % 10;
    return h < (p === 'XZ' ? 8 : 6) ? 'sky' : h < 9 ? 'fire' : 'water';
  }
  return e === '蒙古族' ? 'mongol' : 'han';
}
export const tibetan = () => ['sky', 'fire', 'water'].includes(rite());
/** 农村的坟在哪：平原上的村子没有后山，葬在村外的祖坟地 */
export const hill = () => plainHome() ? '村外的祖坟地' : '后山';
/** 信伊斯兰教的人家：念经的人、坟地的叫法（回族说阿訇、坟园；维吾尔族、哈萨克族说墓地） */
const imam = () => S.eth === '哈萨克族' ? '毛拉' : '阿訇';
export const yard = () => S.eth === '维吾尔族' || S.eth === '哈萨克族' ? '墓地' : '坟园';
/** 已经走了至少三年的父母（梦见、听语音） */
const lostPar = () => { const f = S.fam; return !f.dad.alive && f.dad.diedAt != null && S.age - f.dad.diedAt >= 3 ? f.dad : !f.mom.alive && f.mom.diedAt != null && S.age - f.mom.diedAt >= 3 ? f.mom : null; };
/** 家人走了的那个月，紧接着去世那一条写丧事。三岁以前的不写（记不得） */
export function funerals() {
  const F = S.flags;
  while (F.funeral?.length) {
    const e = F.funeral.shift();
    if (!F.funeral.length) F.funeral = undefined;
    if (S.age < 3) continue;
    let r; moneyAround(() => '办丧事', () => { r = e.who === 'pt' ? ptFuneral() : parFuneral(e); });
    out(r, 'ev', false, 'funeral');
  }
}
/** 这一场的仪式：几种说法。十四岁以前是大人带着你；first：这一生第一场丧事（才写「村里人都来帮忙」） */
function riteLines(w: string, ta: string, rur: boolean, first: boolean): string {
  const R = rite();
  if (R === 'muslim') {
    if (S.age < 14) return `家里一下子来了很多人，大人们跟着${imam()}低声念经。你挤在后面，不太明白发生了什么，只知道${w}不会再回来了。`;
    const hui = yard() === '坟园';
    return vary('funeralM', [
      `按规矩，人走了要尽快入土。第二天一早，洗净了身子，用白布裹好，没有棺材，${hui ? '放进清真寺的经匣里，抬到寺里做了站者那则' : '抬到清真寺做了站礼'}，就送去了${yard()}。`,
      `${imam()}来了，亲戚邻居站满了院子，跟着一起念经。${S.sex === 'F' ? `按规矩，女人不去${yard()}。你站在门口，看着他们抬着${w}走远。` : `你和几个男人抬着${w}，一路走到了${yard()}。`}`,
      `没有停灵，没有吹打，也没有花圈。${w}走后的第二天就入了土，${yard()}里多了一个小小的土堆。`,
    ]) + (!first ? '' : S.eth === '维吾尔族' ? '三天里家里没有动过锅灶，饭都是邻居们一锅一锅送来的。' : S.eth === '哈萨克族' ? '远处牧场上的亲戚都赶来了，院子外面停满了摩托车。' : '邻居们都来帮忙，挖坟、抬经匣、招呼来人，不用谁去请。');
  }
  if (R === 'sky' || R === 'fire' || R === 'water') {
    if (S.age < 14) return `家里请来了喇嘛，日夜念经，酥油灯一直亮着。大人说不要哭出声，怕${w}走得不安心。你就跪在灯前，看着那一点火苗。`;
    const t = R === 'sky' ? vary('funeralSky', [
      `家里请来了喇嘛，日夜念经，酥油灯一直没有灭。按喇嘛算好的日子，天还没亮，${w}就被送去了天葬台。你没有跟上山，在佛龛前跪到了天亮。`,
      `${w}走后，家里停了几天，每天都有喇嘛来念经。出殡那天，亲戚们把${ta}送到${rur ? '村口' : '路口'}，按老家的规矩，送去了天葬台。`,
    ]) : R === 'fire' ? `家里请来了喇嘛，念了几天经。${w}火化以后，骨灰一部分撒进了河里，一部分掺进泥里做成了擦擦，送到了寺里。`
      : `家里请来了喇嘛，念了几天经。按老家的规矩，${w}是水葬的：天亮以前，喇嘛在河边念完了经，送${ta}走了。`;
    return t + (first && rur ? '村里的人都来了，有的送来一包酥油，有的送来一袋青稞，在灯前磕个头就走。' : '');
  }
  if (R === 'mongol') {
    if (S.age < 14) return `家里请了喇嘛来念经，灵前的佛灯一直亮着。你跟着大人跪在后面，不太明白发生了什么，只知道${w}不会再回来了。`;
    if (!rur) return '在殡仪馆办了告别仪式，又请了喇嘛来家里念经。';
    return vary('funeralMg', ['请了喇嘛来念经，灵前的佛灯点了三天。出殡那天天还没亮，车往草原深处开了很远。', '亲戚们从各个嘎查赶来，院子外面停满了摩托车。喇嘛念了三天经，出殡选在了清早。'])
      + (first ? '邻居们都来帮忙，杀羊、熬茶、招呼来人，不用谁去请。' : '');
  }
  if (S.age < 14) return `大人让你跪在灵前，给每一个来的人磕头。你不太明白发生了什么，只知道${w}不会再起来了。`;
  if (rur) return vary('funeralR', ['灵堂设在堂屋，请了吹打班子，唢呐吹了三天三夜。你披麻戴孝，跪在灵前，给每一个来吊唁的人磕头。', '堂屋里搭起了灵棚，长明灯三天三夜没有灭。你跪在灵前烧纸，一张接一张，膝盖跪得没了知觉。', `请先生看了日子，停灵三天。夜里守灵的人围着火盆打牌、说话，说的都是${w}年轻时候的事。`])
    + (first ? '村里的人都来帮忙，搭棚、做饭、抬棺，不用谁去请。' : '');
  return vary('funeralC', [`在殡仪馆办了告别仪式。${ta}的老同事来了几个，有人念了悼词，三分钟就念完了一辈子。`, '在殡仪馆办了告别仪式。来吊唁的人排着队鞠躬，很多人你都不认识，他们却都认得你。', `告别厅里放着${ta}生前爱听的歌。你站在门口，一个一个地给来的人回礼，一直回到嗓子哑了。`]);
}
function parFuneral(e: { who: 'dad' | 'mom' | 'pt'; c: number; apart?: number; wm?: number }) {
  const F = S.flags, isDad = e.who === 'dad', w = isDad ? '爸爸' : '妈妈', ow = isDad ? '妈妈' : '爸爸', ta = isDad ? '他' : '她';
  const other = isDad ? S.fam.mom : S.fam.dad, rur = S.home.kind === 'rural', sibs = sibsAlive(), p = pal(), R = rite();
  if (S.age < 6) return { t: `${w}的葬礼，你还太小，只记得来了很多人，很吵，有人一直在哭。后来大人说，那几天你一直在问${w}去哪了。`, k: 'loss' };
  const out: string[] = [];
  // 父母离了婚的：另一位不是 Ta 的老伴，不写「头七那天妈妈留了一盏灯」「葬在一起」。apart：离婚后不跟着生活、也不亲的那一位
  // prev：前一场丧事送走的是谁（这是第二场）
  const div = !!F.parDiv, apart = !!e.apart, first = S.done.funeralOne == null, prev = first ? null : ow;
  S.done.funeralOne ??= S.age;
  if (apart) out.push(`爸妈离婚以后，你和${w}很少见面。葬礼上，你站在最后面，不知道自己该站在哪里。`);
  else if (S.age >= 18 && S.loc.city !== S.home.city && e.c >= 35 && e.c < 75 && !e.wm) out.push(R === 'muslim' ? `你连夜赶回了${S.home.city}。按规矩，第二天就要下葬，你差一点没赶上。` : `你连夜赶回了${S.home.city}。`); // 很少回去的、一直在身边的，去世那一条已经写了
  out.push(riteLines(w, ta, rur, first));
  // 守灵、发小：第二场接着第一场写（原来两场都是「你和哥哥轮流守灵，谁也没怎么说话」「陪你守了一夜」）
  const watch = R === 'muslim' ? `守在${w}身边` : tibetan() ? '守在灯前' : '守灵';
  if (S.age >= 14) {
    if (sibs.length === 1) out.push(prev ? `又是你和${sibs[0].rel}${watch}。上一回，是${prev}走的时候。` : `你和${sibs[0].rel}轮流${watch}，谁也没怎么说话。`);
    else if (sibs.length > 1) out.push(prev ? `兄弟姐妹${sibs.length + 1}个又凑齐了，上一回还是${prev}走的时候。` : `兄弟姐妹${sibs.length + 1}个轮流${watch}，好多年没有凑得这么齐了。`);
  }
  if (p && p.fate === 'home' && p.close >= 40 && S.age >= 15) {
    p.close += 5;
    const last = S.done.palFuneral, him = p.sex === 'M' ? '他' : '她';
    out.push(last != null ? `${p.name}又来了。${S.age - last >= 5 ? `${S.age - last}年前送${prev}的那一回，也是${him}陪着你。` : `${him}什么都没说，帮着招呼了一天的人。`}`
      : R === 'muslim' ? `${p.name}也来了，什么都没说，一直陪你站到最后。` : `${p.name}也来了，什么都没说，陪你守了一夜。`);
    S.done.palFuneral = S.age;
  }
  const kid = kidsAlive().find(k => !k.ex && k.age >= 4 && k.age <= 12);
  if (kid) out.push(`${kid.name}第一次见这种场面，一直紧紧拉着你的衣角。`);
  // 葬在哪：离了婚的不葬在一起
  const beside = !other.alive && !div;
  if (R === 'muslim') { if (beside) out.push(`${w}葬在了${ow}旁边。`); }
  else if (R === 'mongol') out.push(rur ? `${w}葬在了家里的老坟地${beside ? `，挨着${ow}` : ''}。` : beside ? `骨灰和${ow}的葬在了一起。` : '骨灰送回了老家的坟地。');
  else if (R === 'han') out.push(rur ? `火化以后，照老家的规矩还是入了棺。出殡那天，${w}葬在了${hill()}${beside ? `，挨着${ow}` : ''}。` : beside ? `骨灰和${ow}的放在了一起。` : '骨灰安放在了城郊的公墓。');
  // 之后的日子：老伴还在的，写老伴；离了婚的、老伴也走了的，写你
  if (other.alive && !div) out.push(R === 'muslim' ? (yard() === '坟园' ? `第七天，家里炸了油香，请${imam()}来念了经。四十天的时候，${ow}又请了一回。` : `第七天、第四十天，${ow}都${S.eth === '哈萨克族' ? '宰了羊' : '做了乃孜尔'}，请亲戚邻居来家里念经。`)
    : tibetan() ? `七七四十九天里，家里每七天请喇嘛来念一次经，${ow}每天早上给佛龛前的灯添一勺酥油。`
    : R === 'mongol' ? `四十九天里，家里的佛灯一直点着，${ow}每天早上都去添一回油。`
    : pick([`头七那天晚上，${ow}在门口留了一盏灯，说怕${w}回来找不着家。`, `头七那天，${ow}一个人在${w}的房间里坐了一晚上，第二天早上照样起来做饭。`, `${ow}把${w}的衣服一件件叠好，说要烧过去，「那边冷」。`]));
  else {
    if (tibetan() && S.age >= 14) out.push(`七七四十九天里，你每隔七天去一趟寺里，给${w}点一盏灯。`);
    if (S.age >= 18) out.push(`回去以后，你好几次拿起手机，想给${w}打个电话。`);
  }
  const cost = placeInc(S.home) * (rur ? 0.6 : 0.5) * 0.5;
  eff({ money: -Math.round(cost / (1 + sibs.length) / 100) * 100, h: -2 });
  return { t: out.join(''), k: 'loss' };
}
function ptFuneral() {
  const p = S.fam.partner; if (!p || p.alive) return null;
  const t = taP(p.sex), yrs = S.age - p.marriedAt, grown = kidsAlive().filter(k => !k.ex && k.age >= 18), small = kidsAlive().find(k => !k.ex && k.age < 12), R = rite();
  const photo = `${p.name}的葬礼上，遗像是你挑的：${yrs >= 15 ? '你们结婚那年拍的，那时候' + t + '笑得最好看' : '去年过年拍的，' + t + '还嫌自己胖了'}。`;
  const out: string[] = [];
  if (R === 'muslim') out.push(`${p.name}走后的第二天就下了葬。按规矩，没有遗像，也没有花圈，${yard()}里多了一个小小的土堆。`, S.age >= 50 ? `你托${imam()}在旁边给自己也留了一块地。` : '你在坟前站了很久，不知道以后的日子该怎么过。');
  else if (tibetan()) out.push(`${p.name}走后，家里请来了喇嘛，念了七天经。${R === 'sky' ? '按老家的规矩，送去了天葬台' : R === 'water' ? '按老家的规矩，是水葬的' : '火化以后，骨灰掺进泥里做成了擦擦，送到了寺里'}。`,
    S.age >= 50 ? '七七四十九天里，你每天早上给佛龛前的灯添一勺酥油。' : '你在佛龛前坐了很久，不知道以后的日子该怎么过。');
  else if (R === 'mongol') out.push(photo + '又请了喇嘛来念了三天经。', S.age >= 50 ? `你在${S.home.kind === 'rural' ? '家里的老坟地' : '墓地'}给自己也留了一块地方，就在${t}旁边。` : '你在墓前站了很久，不知道以后的日子该怎么过。');
  else {
    // 第二回丧偶：你的名字早些年已经刻在了前一位的碑上
    out.push(photo, S.age < 50 ? '你在墓前站了很久，不知道以后的日子该怎么过。' : S.done.redName != null ? '这一回你没有再买双人墓。你的名字，早些年已经刻在了另一块碑上。' : '你买了一块双人的墓地。立碑的时候，你的名字也先刻了上去，描的是红字。');
    if (S.age >= 50) S.done.redName ??= S.age;
  }
  // 之后的日子看住在哪儿：住养老院的、和孩子住在一起的，没有「家里的东西一样也没动」「孩子陪你住了一个月」。
  // 不写碗筷：「老伴走后的春节，多摆了一副碗筷」是日常里的（原来这里也写「习惯摆两副碗筷」，隔一年又读到一遍）
  const inHome = S.flags.oldLive === 'home', withKid = S.flags.oldLive === 'kid' || !!S.flags.grandHelp && !S.late?.gk?.same;
  if (small) out.push(`${small.name}还小，问你${t}什么时候回来。`);
  else if (grown.length && !inHome && !withKid) out.push(`${grown.length >= 2 ? '孩子们轮流' : grown[0].name}陪你住了一个月。`);
  if (inHome) out.push(pick([`养老院那间屋里，${t}的床空了出来。护工问要不要换个小一点的房间，你说不用。`, `${t}的床头柜你没让人收拾，老花镜、药盒，都还摆在原来的地方。`, `晚上你还是面朝${t}那张床睡，听不见${t}打呼噜，反倒睡不着。`]));
  else if (withKid) out.push(pick(['那天晚上，你一个人在孩子家的阳台上坐到很晚。孩子们进进出出，说话都放轻了。', `${t}的老花镜你一直放在床头，孩子收拾屋子，你不让动。`, `晚上你一个人在屋里，把${t}的旧衣服叠了又拆、拆了又叠。`]));
  else out.push(pick([`家里的东西你一样也没动，${t}的牙刷还插在杯子里。`, `${t}的拖鞋还摆在门口，你每天进门都要绕过去。`, `晚上你还是只睡床的一边，另一边留给${t}。`]));
  eff({ money: -Math.round(placeInc() * 0.3 / 100) * 100 });
  return { t: out.join(''), k: 'loss' };
}

// ===== 本命年 =====
// 生肖按公历年份算（出生那年 + 12、24……，不管春节落在几月）。每一轮记下是谁给的（S.flags.bmn，存的是称呼），后面几轮接着提：
// 十二岁是妈妈或者带你的老人，二十四岁妈妈寄快递，三十六岁换成另一半，四十八岁孩子还回来，六十岁第一次没人买了……
declare module '../types' {
  interface Flags { bmn?: string[]; bmnY?: number; bmnKid?: string; bmnKidY?: number } // 每个本命年是谁给的（第 r 轮在 r − 1）；上一次是公历哪年；给哪个孩子买过、哪年
}
/** 今年是你的第几个本命年（12 岁那年是 1），不是本命年是 0 */
const bmnRound = () => { const d = calYear() - S.birthYear; return d > 0 && d % 12 === 0 ? d / 12 : 0; };
/** 孩子出生的公历年份（bornM 是你出生后的第几个月） */
const kidBornY = (k: Kid) => S.birthYear + Math.floor((k.bornM + S.birthMonth - 1) / 12);
/** 今年正是第一个本命年、跟着你生活的孩子（送回老家的不算，content/kids.ts） */
const kidBmn = () => kidsAlive().find(k => !k.ex && !k.away && calYear() - kidBornY(k) === 12);
const taP = (sex: Sex) => sex === 'M' ? '他' : '她';
/** 留下来没卖的爸妈的老房子（抉择 oldhome 选了留着，房子还在名下） */
const keptHome = () => S.flags.oldHome?.k === 'keep' && !!S.inheritedHomes?.some(h => h.reviewed);
/** 分老房子时的那一位兄弟姐妹，还在世的 */
const heirSib = () => { const s = S.fam.sibs[S.flags.heir?.sib ?? -1]; return s && s.alive ? s : null; };
/** 今年刚考上大学（本科、大专）、跟着你生活的孩子 */
const kidCollege = () => kidsAlive().find(k => !k.ex && k.age <= 19 && !!k.path && k.path.startsWith('考上'));
const rural = () => S.loc.kind === 'rural';
/** 你和孩子同一年本命年（孩子十二岁） */
function bmnBoth(k: Kid) {
  S.flags.bmnKid = k.name; S.flags.bmnKidY = calYear(); S.done.bmnKid = S.age;
  const t = taP(k.sex);
  return { t: `你和${k.name}是一个属相，今年是你们俩的本命年。你买了两条红腰带，一人一条。${t}嫌土，你说：「我都系了，你还嫌？」${t}这才系上。`, who: '自己' };
}
function bmnLine(r: number): { t: string; who: string } {
  const f = S.fam, mom = f.mom.alive, far = farFromParents(), had = S.flags.bmn || [];
  const p = married() ? f.partner : null, d = f.dating;
  const kid = kidsAlive().filter(k => !k.ex && k.age >= 10).sort((a, b) => b.age - a.age)[0];
  // 上一轮还是妈妈买的，这一轮她不在了
  const momGone = !mom && had[r - 2] === '妈妈' ? '这是第一个妈妈不在的本命年。' : '';
  const self = (t: string) => ({ t, who: '自己' });
  if (r === 1) {
    if (S.flags.lb === 'both' && bothParents() && S.flags.carer) { const c = S.flags.carer; return { t: seedSay('bmn1lb', [`第一个本命年。${c}从镇上扯了一截红绳，系在你手腕上，说能挡灾。爸妈在电话里特意问了一句：「红绳系上没有？」`,
      `第一个本命年。爸妈从打工的地方寄回来一个包裹，里面是一条红腰带。${c}帮你系上，说：「你爸妈惦记着呢。」`, `第一个本命年。大年三十爸妈回来了，妈妈从包里掏出一根红绳，系在你手腕上，系了个死结。过完年他们走了，红绳你戴了一整年。`]), who: c }; }
    // 爸妈离婚后跟着爸爸过的：妈妈已经搬出去了，十二岁这一回是爸爸
    // pick 的条数可以加（只耗一个随机数），农村那几句不耗随机数，按种子挑（seedSay）
    if (mom && !(S.flags.parDiv && S.flags.parDivWith === 'dad')) return { t: rural() ? seedSay('bmn1r', ['第一个本命年。妈妈去集上扯了一截红绳，编成手链给你戴上，说是辟邪。你嫌土，第二天就藏进了袖子里。', '第一个本命年。妈妈去镇上赶集，买回来一条红腰带，又在上面缝了一枚铜钱。',
      '第一个本命年。大年初一，妈妈让你穿上新做的红棉袄，领着你挨家挨户去拜年。', `第一个本命年。${S.home.city}乡下的老规矩，本命年要系红绳。妈妈搓了一根，系在你的脚脖子上。`])
      : pick(['第一个本命年。妈妈买了一条红腰带，非要你系上，说是辟邪。你嫌土，偷偷塞进了书包最底下。', '第一个本命年。妈妈给你买了一身红秋衣秋裤，你死活不肯穿去学校，最后穿在了最里面。', '第一个本命年。妈妈在你手腕上系了一根红绳，打了个死结，说「不许摘」。洗澡的时候也没摘下来。',
        '第一个本命年。妈妈从庙会上请回来一个红色的小香囊，挂在你的书包拉链上。同学问起来，你说是钥匙扣。', '第一个本命年。大年三十晚上，妈妈给你换上了一双新的红袜子，说穿着它跨年，一年都顺。',
        `第一个本命年。妈妈在网上买了一条红腰带，上面绣着你的属相。你嫌丢人，她就把它缝在了你秋裤的腰上。`]), who: '妈妈' };
    if (f.dad.alive) return { t: seedSay('bmn1d', ['第一个本命年。爸爸不懂这些，听同事说了才去买了一双红袜子回来，大了两个码。', '第一个本命年。爸爸在网上搜了半天「本命年要买什么」，最后买回来一条红腰带和一包红绳，说：「都戴上，保险。」']), who: '爸爸' };
    const c = carer(); return { t: seedSay('bmn1c', [`第一个本命年。${c}给你系上一根红绳，系好了，又摸了摸你的头。`, `第一个本命年。${c}翻箱倒柜找出一截红布，给你缝了个小口袋，挂在书包上。`]), who: c };
  }
  if (r === 2) {
    if (mom) return { t: far ? pick(['又是本命年。妈妈寄来一个快递：两条红内裤、两双红袜子，还有一张纸条：「别嫌土，穿上。」', '又是本命年。妈妈在电话里问了三遍你的鞋码，过了几天，寄来了一大包红袜子，够穿一整年。', '又是本命年。快递里是一条红腰带，妈妈说是去庙里开过光的。你笑她迷信，挂了电话，还是系上了。',
      `又是本命年。从${S.home.city}寄来一个快递，里面是一条红围巾和一袋家里晒的腊肉。妈妈在电话里说：「围巾戴上，腊肉分给同事。」`, `又是本命年。妈妈视频的时候把一条红腰带举到镜头前，问你喜不喜欢。你说喜欢，第三天就收到了。`]) : `又是本命年。妈妈${rural() ? '去集上' : '去超市'}买了红袜子，塞进你的抽屉。${had[0] === '妈妈' ? '「十二岁那回是我给你弄的，」她说，「这回也得我来。」' : ''}`, who: '妈妈' };
    if (d) return { t: seedSay('bmn2d', [`第二个本命年。${d.name}送了你一根红绳手链，说：「今年我罩着你。」`, `第二个本命年。${d.name}在${S.loc.city}的庙会上给你求了一根红绳，排了一个钟头的队。`]), who: d.name };
    if (f.dad.alive) return { t: '本命年。爸爸打来电话，支支吾吾了半天，最后说：「你妈以前，总记着给你买红袜子。」第二天你收到了一个快递。', who: '爸爸' };
    return self(seedSay('bmn2s', ['第二个本命年。没人提醒你，是刷到商场的广告才想起来的。你买了一双红袜子，没告诉任何人。', `第二个本命年。${S.loc.city}的商场里摆满了红色的东西，你站在那儿看了一会儿，买了一双袜子就走了。`]));
  }
  if (r === 3) {
    if (mom && p) return { t: far ? seedSay('bmn3', [`第三个本命年。妈妈的快递又来了，拆开一看，里面是两份：一份是你的，一份上面写着「给${p.name}」。`, `第三个本命年。从${S.home.city}寄来的快递里，两双红袜子用皮筋捆着，一双大一双小。小的那双是给${p.name}的，妈妈说「别让${taP(p.sex)}光看着」。`,
        `第三个本命年。妈妈寄来的红腰带，${p.name}先拆开了，在自己身上比了比，说：「妈连我的也买了。」`]) : seedSay('bmn3n', [`第三个本命年。妈妈的袋子又来了，拆开一看，里面是两份：一份是你的，一份上面写着「给${p.name}」。`, `第三个本命年。妈妈拎着一袋红袜子上门，给你一双，给${p.name}一双，说一家人都要红红火火的。`]), who: '妈妈' };
    if (mom) return { t: far ? seedSay('bmn3m', ['第三个本命年。妈妈的快递又到了，一年比一年寄得早。你打电话说早不兴这个了，她说：「你多大我都记着。」', `第三个本命年。${S.home.city}寄来的快递，腊月二十就到了。拆开是一条红腰带，上面别着一张纸条，字歪歪扭扭的：「平安」。`]) : '第三个本命年。一大早，妈妈就把红袜子放在了你床头。你说早不兴这个了，她说：「你多大我都记着。」', who: '妈妈' };
    if (p) return { t: seedSay('bmn3p', [`第三个本命年。${p.name}在你枕头底下塞了一条红腰带。你问${taP(p.sex)}什么时候信这个了，${taP(p.sex)}说：「宁可信其有。」`, `第三个本命年。${p.name}给你买了一身红秋衣，说是在网上抢的，「本命年就得穿红的」。你穿上照了照镜子，像个大红包。`]), who: p.name };
    return self(`第三个本命年。你在网上下单了一双红袜子，付钱的时候，想起了${had[0] && had[0] !== '自己' ? had[0] : '小时候'}给你系的那根红绳。`);
  }
  if (r === 4) {
    const momToo = mom ? `${f.mom.age}岁的妈妈也打来电话，问你红袜子穿上没有。` : '';
    if (kid) return { t: (S.flags.bmnKid === kid.name ? `第四个本命年。${kid.name}给你买了一条红腰带，说：「${calYear() - (S.flags.bmnKidY ?? 0) <= 4 ? '前几年' : '当年'}你非让我系，今年轮到你了。」` : `第四个本命年。${kid.name}${kid.age < 18 ? '拿零花钱' : '在网上'}给你买了一条红腰带，包装上印着「本命年大吉」。你系上了，在镜子前照了半天。`) + momToo, who: kid.name };
    if (mom) return { t: pick([`第四个本命年。${f.mom.age}岁的妈妈托人捎来一双红袜子，说是她自己去挑的，挑了一上午。`, `第四个本命年。${f.mom.age}岁的妈妈在电话里说，今年眼睛花了，红袜子是让邻居帮着在网上买的，「你看看颜色正不正」。`, `第四个本命年。${f.mom.age}岁的妈妈给你织了一条红围巾，针脚没有以前密了。`,
      `第四个本命年。回${S.home.city}过年，${f.mom.age}岁的妈妈从柜子里拿出一双红袜子，说早就买好了，「怕你不回来，就寄过去」。`]), who: '妈妈' };
    if (p) return { t: seedSay('bmn4p', [`第四个本命年。${p.name}去庙里求了一根红绳，回来给你系上，说：「平平安安的。」`, `第四个本命年。${p.name}把一条红腰带放在你的公文包里。你开会的时候摸到了，没拿出来。`]), who: p.name };
    return self(seedSay('bmn4s', ['第四个本命年。你给自己买了一条红腰带，系上，又解了下来，放进了抽屉。', '第四个本命年。路过一家卖红绳的小摊，你停下来挑了一根，摊主说：「本命年吧？平安。」']));
  }
  if (r === 5) {
    if (mom) return { t: seedSay('bmn5m', [`又一个本命年，转眼就是花甲。${f.mom.age}岁的妈妈从柜子里翻出一条红腰带，说：「你六十了，在我这儿还是孩子。」`, `花甲之年。${f.mom.age}岁的妈妈拄着拐，非要自己去给你买红袜子。你陪着她在超市里慢慢走，她挑了半天，挑了一双最红的。`]), who: '妈妈' };
    const grown = kidsAlive().filter(k => k.age >= 22);
    if (grown.length) { const g = grown.length >= 2 ? '孩子们' : grown[0].name; return { t: seedSay('bmn5', [`花甲之年。${g}订了一桌菜，给你过了六十大寿，还买了一条红腰带。你系上的时候，想起了很多年前的事。`, `花甲之年。${g}在${S.loc.city}的一家饭店订了个包间，蛋糕上插着一个6和一个0。你吹蜡烛的时候，一口气没吹完。`,
      `花甲之年。${g}给你过了六十大寿，寿面是${rural() ? '在院子里支起大锅下的' : '饭店里现拉的'}，长得一碗盛不下。红腰带是${g}挑的，你系上了，一整天没解。`]) + momGone, who: '孩子' }; }
    if (p) return { t: seedSay('bmn5p', [`花甲之年。${p.name}给你买了一条红腰带，说：「以后年年我给你买。」`, `花甲之年。${p.name}在家里做了一桌菜，煮了一碗长寿面，面底下卧着两个鸡蛋。`]) + momGone, who: p.name };
    return self(seedSay('bmn5s', ['花甲之年。你自己去超市买了一双红袜子，在那排红色的货架前站了很久。', `花甲之年。你一个人去${S.loc.city}的老字号吃了一碗面，跟老板说今天六十了。老板给你多加了一个蛋。`]) + momGone);
  }
  if (r === 6) {
    if (S.flags.grandkids && kid) return { t: pick(['第六个本命年。孙辈画了一张画送你，画上的你系着一条大大的红腰带，比人还宽。', '第六个本命年。小孙子听说「本命年要穿红的」，把自己的红领巾解下来，系在了你的手腕上。',
      '第六个本命年。孙辈用压岁钱给你买了一双红袜子，非要看着你穿上。你穿上了，在屋里走了两圈给他们看。', `第六个本命年。一家人在${S.loc.city}的饭店里给你过了七十二岁，孙辈抢着往你碗里夹菜，碗里堆成了小山。`]), who: '孙辈' };
    // 和子女住在一起的，没有「寄来」「回来过年」
    if (kid && S.flags.oldLive === 'kid') return { t: seedSay('bmn6k', [`第六个本命年。大年三十一早，${kid.name}把一条红腰带放在你枕头边，说是在网上挑了好久。你嘴上说「浪费钱」，当天就系上了。`, `第六个本命年。${kid.name}给你买了一件红毛衣，你说太艳了，穿出去让人笑话。过了几天，你穿着它去楼下晒了一下午太阳。`]), who: kid.name };
    if (kid) return { t: pick([`第六个本命年。${kid.name}寄来了红袜子，附了一句：「今年少出门，少操心。」`, `第六个本命年。${kid.name}回来过年，从包里掏出一条红腰带，说是在网上挑了好久。你嘴上说「浪费钱」，当天就系上了。`]), who: kid.name };
    if (p) return { t: seedSay('bmn6p', [`第六个本命年。${p.name}给你系红腰带，手有点抖，系了三次才系好。`, `第六个本命年。${p.name}说你们俩加起来快一百五十岁了，还系什么红腰带。说完，还是给你系上了。`]), who: p.name };
    return self(seedSay('bmn6s', ['第六个本命年。楼下的老邻居送了你一双红袜子，说她自己也有一双。', '第六个本命年。社区过年发慰问品，里面有一双红袜子。你拿回家，当天就换上了。']));
  }
  if (r === 7) {
    const kids = kidsAlive().length > 0;
    const home = S.flags.oldLive === 'kid'; // 和子女住在一起：没有「回来」「临走」
    return { t: `第七个本命年。老话说「七十三，八十四，阎王不请自己去」。${kids ? home ? seedSay('bmn7h', ['饭桌上谁也没提这句话。那一年，孩子们下班回家都比平时早。', '这句话谁也没提。那一年，孩子们周末哪儿也不去，就在家里陪你看电视。']) : pick(['孩子们谁也不提这句话，只是这一年回来得特别勤。', '过年的饭桌上，谁也没提这句话。临走时，孩子在你床头放了一双红袜子。',
      `孩子们谁也没提这句话。可那一年，从外地打回来的电话，一个星期比一个星期多。`, '过年那几天，孩子们抢着给你夹菜，谁也不提这句话。你自己倒先笑了：「我还早着呢。」']) : seedSay('bmn7s', ['你自己先把这句话说了出来，笑了一阵。', `你把这句话说给${rural() ? '村口' : '楼下'}的老伙计听，几个人笑了半天，谁也不当真。`])}`, who: kids ? '孩子' : '自己' };
  }
  const first = had[0] && had[0] !== '自己' ? had[0] : null;
  return { t: `第${'一二三四五六七八九十'[r - 1]}个本命年。${first ? `有人问你还记不记得第一个本命年。你想了很久，说：「是${first}给我系的红绳。」` : '你已经记不清，第一根红绳是谁给系上的了。'}`, who: '自己' };
}

export const ECHO_EVENTS: any[] = [
  // ---- 发小 ----
  // 中考那年：约好的同一所高中
  // 考上了的那个暑假还没开学（S.school 是空的，去哪读记在 toSchool 里）；中考复读的这一年不写，等再考完
  { id: 'palZk', a: [15, 17], once: 1, w: 8, c: () => !!pal() && S.done.dec_zhongkao != null && S.age - S.done.dec_zhongkao <= 1 && S.school !== '初中', run: () => {
    const p = pal(), me = S.school === '高中' || S.flags.toSchool?.s === '高中';
    // 约好考同一所高中的（vow）才写「约好的」「真的」
    const vowed = !p.vow || p.vow === 'gao';
    const n = p.name, t = ta(p);
    if (me && p.gao) { p.close += 10; eff({ h: 2 }); return vowed ? `你和${n}真的考上了同一所高中。开学那天，你们在校门口拍了一张合照。`
      : p.vow === 'city' ? `你和${n}考上了同一所高中。晚自习下了课，你们趴在走廊的栏杆上，又说起长大了要去哪座大城市。`
      : p.vow === 'base' ? `你和${n}考上了同一所高中。开学前一天，你们最后去了一趟「秘密基地」。那里比记忆里小了好多。`
      : p.vow === 'wed' ? `你和${n}考上了同一所高中，还分在了一个班。排座位的时候，你们俩又被排在了一起。`
      : `你和${n}考上了同一所高中，分在了隔壁班。课间你们常趴在走廊的栏杆上说话。`; }
    if (me) { p.close -= 10; return vowed ? `${n}没考上高中，去了技校。约好的同一所高中，只剩你一个人去了。`
      : p.vow === 'city' ? `${n}没考上高中，去了技校。走之前${t}说：「我先出去，在城里等你。」`
      : seedSay('palZk2', [`${n}没考上高中，去了技校。开学那天你一个人去报到，路上总觉得少了个人。`, `${n}没考上高中，去了技校。暑假最后一天，你们在常去的那家小卖部门口坐了一下午，${t}说「以后你可别不理我」。`]); }
    if (p.gao) { p.close -= 15; eff({ h: -2 }); return `${p.name}考上了高中。开学前${ta(p)}说「周末回来找你玩」。后来周末越来越少。`; }
    p.close += 5; return `你和${p.name}都没读高中。那个夏天，你们天天骑着车在${S.loc.kind === 'rural' ? '镇上' : '街上'}转，谁也不提以后。`;
  } },
  // 各奔东西
  { id: 'palApart', a: [19, 27], once: 1, w: 3, c: () => !!pal() && (S.age >= 22 || !pal().gao || pal().fate === 'abroad' || pal().fate === 'big'), run: () => {
    const p = pal();
    // 跟着爸妈在城里长大的：发小是在那座城市认识的，「回去」的是那里；城里长大的回的是那座城市
    const c = S.flags.mig && !S.flags.migBack ? (S.fam.dad.wloc || S.fam.mom.wloc)?.city : S.home.kind !== 'rural' ? S.home.city : null; // 城里长大的：没有县城和镇上
    if (p.fate === 'home') {
      p.close += 5;
      const job = pick(c ? homeJobs(!!p.gao, c, c, c) : homeJobs(!!p.gao, '老家', '县城', '镇上'));
      // 你也在那座城市：不是「回去」，是常见面
      if (c ? S.loc.city === c : !awayFromHome()) return `${p.name}${job}。你们住得不远，隔一阵就约着吃顿饭，一坐就是一晚上。`;
      return `${p.name}${job}。每次你回${c || '老家'}，${ta(p)}都骑着电动车去车站接你。`;
    }
    if (p.fate === 'abroad') { p.close -= 20; return `${p.name}出国了。时差八个小时，你们约好的视频总是对不上时间。`; }
    if (p.fate === 'down') { p.close -= 5; return `${p.name}换了好几份工作，每份都干不长。你们喝酒的时候，${ta(p)}总说「再等等，机会就来了」。`; }
    p.close -= 12;
    return `${p.name}去了${p.city}。你们的聊天记录，从每天几十条，变成了逢年过节的一句「新年快乐」。`;
  } },
  // 你的婚礼：婚礼那天就写（抉择 marry 办完酒席接着写，见 palAtWed）；这里只兜底
  { id: 'palWed', a: [20, 60], once: 1, w: 12, c: () => !!pal() && justMarried() && ['farm', 'hotel'].includes(S.fam.partner.wedHow), run: () => palWedText() },
  // 发小发达了：拉你一起干（引出抉择 venture）
  { id: 'palCall', a: [26, 45], once: 1, w: 4, c: () => !!pal() && pal().fate === 'rich' && isWorking() && S.indep, run: () => {
    const p = pal(); soon('venture');
    return `很久没联系的${p.name}突然打来电话，聊了一个多小时。挂电话之前，${ta(p)}说：「我在${p.city}有个项目，想拉你一起干。」`;
  } },
  // 当年没去的那家公司，后来怎么样了
  { id: 'palNews', a: [30, 60], once: 1, w: 6, c: () => !!pal()?.venture && S.flags.ventureNo != null && S.age - S.flags.ventureNo >= 3, run: () => {
    const p = pal();
    if (p.venture === 'boom') { eff({ h: -3 }); return { t: `${p.name}的公司做起来了，在${p.city}买了一套大房子。同学群里都在恭喜${ta(p)}。你有时会想：当年要是跟着去了……`, x: 1 }; }
    if (p.venture === 'bust') { eff({ h: 1 }); return `${p.name}的公司倒了，听说欠了不少钱。你庆幸当年没去，心里又有点说不出的滋味。`; }
    return `${p.name}的公司不温不火地开着，前几年说要上市，后来再也没提。`;
  } },
  // 发小过得不好：找你借钱（引出抉择 palloan）
  { id: 'palBroke', a: [30, 58], once: 1, w: 3, c: () => !!pal() && pal().fate === 'down' && S.indep && S.money > placeInc() * 0.3, run: () => {
    const p = pal(); soon('palloan');
    return seedSay('palBroke', [`${p.name}打来电话，东拉西扯了半天，最后吞吞吐吐地说出了来意。`, `${p.name}发来一条消息：「在吗？」隔了十分钟，又发来一大段。你看完，知道是什么事了。`,
      `过年回${S.home.city}，${p.name}请你喝酒。喝到第三杯，${ta(p)}才说出了来意。`, `${p.name}很多年没主动找过你了。那天${ta(p)}打来电话，先问你爸妈身体好不好，又问你孩子多大了，最后才说出了来意。`]);
  } },
  // 借出去的钱
  { id: 'palRepay', a: [30, 80], once: 1, w: 10, c: () => { const l = pal()?.loan; return !!l && l.back != null && S.age >= l.back; }, run: () => {
    const p = pal(), l = p.loan; eff({ money: l.amt, h: 3 }); p.close += 10;
    return { t: `${p.name}把当年借的${wan(l.amt)}还上了，还拎了两瓶酒来。「那时候要不是你……」${ta(p)}没说完，你们就碰了杯。`, k: 'good' };
  } },
  { id: 'palNoRepay', a: [36, 85], once: 1, w: 4, c: () => { const l = pal()?.loan; return !!l && l.back == null && S.age - l.at >= 6; }, run: () => {
    const p = pal(); p.close -= 10; eff({ h: -2 });
    return `${p.name}再也没提过那笔钱。你也没再问。过年的时候${ta(p)}照样发来祝福，你照样回一句「同乐」。`;
  } },
  // 中年
  { id: 'palMid', a: [40, 62], once: 1, w: 2, c: () => !!pal(), run: () => {
    const p = pal(), far = p.close < 35;
    const news = p.fate === 'abroad' ? '回国了，说外面再好也不是家' : p.fate === 'home' ? '的孩子考上了大学，在朋友圈连发了九张图' : p.fate === 'down' ? '又换了一座城市，说这回一定能成' : chance(0.5) ? '离婚了' : '查出了高血压，开始每天早上跑步';
    if (far) return `听老同学说，${p.name}${news}。你点开${ta(p)}的头像，想说点什么，又退了出来。`;
    p.close += 3; return `${p.name}${news}。` + seedSay('palMid', ['那天晚上你们打了很久的电话，像小时候一样。', `你们约着回${S.home.city}的时候见一面，在小时候常去的那条街上喝到了半夜。`, '你们在微信上聊到半夜，聊着聊着，又说回了小时候那些事。']);
  } },
  // 晚年：发小走了
  { id: 'palGone', a: [62, 95], once: 1, w: () => S.age >= 75 ? 3 : 1, c: () => !!pal(), run: () => {
    const p = pal(); p.alive = false; const yrs = S.age - p.at;
    eff({ h: p.close >= PAL_KEPT ? -8 : -3, so: -2 });
    // 一辈子的好朋友走了是大事；八十五岁以后，和兄弟姐妹一样写得轻一些（family.ts 的 sibMonth）
    if (p.close >= PAL_KEPT) return { t: `${p.name}走了。你们${p.at}岁认识，做了${yrs}年的朋友。${palVowTail(p)}`, k: 'loss', ...(S.age < 85 ? { x: 1 } : {}) };
    return { t: seedSay('palGone2', [`${p.name}走了，是在老同学群里看到的消息。你翻出了你们小时候的合照，看了很久。`, `${p.name}走了。你是过了好几个月才听说的，老同学打电话来，说起别的事，顺嘴提了一句。`, `听说${p.name}走了。你们好多年没联系了，你翻了半天手机，连一张合照也没找到。`]), k: 'loss' };
  } },

  // ---- 初恋 ----
  { id: 'crushMeet', a: [26, 55], once: 1, w: 4, c: () => !!S.ppl?.crush, run: () => {
    const c = S.ppl.crush, k = kidPick('kidCrush');
    c.single = chance(0.12);
    const head = seedSay('crushMeet', [`同学聚会上，又见到了${c.name}。`, `回${S.home.city}过年，初中同学聚会，又见到了${c.name}。`, `${S.home.city}的老同学张罗了一场聚会，你又见到了${c.name}。`, `在老同学的婚礼上，又见到了${c.name}。`]);
    if (k === 'note' && S.flags.crushOk) { eff({ h: 2 }); return head + `${ta(c)}笑着问：「那张纸条你还留着吗？」你说早扔了。其实还夹在日记本里。`; }
    if (k === 'note') return head + '有人提起当年那张被班主任没收的纸条，全桌都笑了。你和' + ta(c) + '也跟着笑。';
    if (k === 'secret' && chance(0.4)) { eff({ h: 3 }); return head + `喝到后半场，${ta(c)}突然说：「其实当年我也喜欢过你。」你们都笑了，笑完谁都没说话。`; }
    return head + `${ta(c)}${c.single ? '还是一个人，说这些年一直在外面跑' : seedSay('crushKid', ['手机屏保是孩子的照片', `说孩子${S.age < 30 ? '刚会走路' : S.age < 33 ? '上幼儿园了' : S.age < 40 ? '都上小学了' : S.age < 46 ? '上中学了' : '都上大学了'}，一说起孩子就停不下来`, '胖了一点，笑起来还是老样子，手上戴着婚戒'])}。你没提当年的事，${ta(c)}大概也不记得了。`;
  } },
  // 又成了一个人，那个人也是：重新开始的可能（引出「心动」）
  { id: 'crushAgain', a: [35, 72], once: 1, w: 6, c: () => !!S.ppl?.crush?.single && S.ppl.crush.alive && alone() && S.done.crushMeet != null, run: () => {
    const c = S.ppl.crush, p = makePartner('reunion');
    p.name = c.name; p.sur = c.name.slice(0, 1); p.fit = clamp(p.fit + 0.2, 0.05, 0.95);
    S.cand = p; soon('romance');
    return { t: `${c.name}也是一个人。你们加了微信，从当年的班主任聊到各自的这些年，一直聊到半夜。`, k: 'good' };
  } },

  // ---- 前任、没选的人（S.loves，romance.ts 的感情线） ----
  // 分开两年以后：听说 Ta 结婚了
  { id: 'exWed', a: [22, 50], once: 1, w: 3, c: () => !!ex(2), run: () => {
    const e = ex(2), single = !S.fam.married;
    e.mar = S.age; eff({ h: single ? -2 : -1 });
    return pick([`刷朋友圈，看到${e.name}结婚了。你点了个赞，又取消了。`, `听共同的朋友说，${e.name}结婚了。${single ? '那天晚上你一个人喝了两罐啤酒。' : '你“哦”了一声，接着吃饭。'}`]);
  } },
  // 十年以后：碰见了
  { id: 'exMeet', a: [32, 75], once: 1, w: 3, c: () => !!ex(10), run: () => {
    const e = ex(10), t = taL(e);
    const outside = ['ldr', 'parents', 'house', 'wait'].includes(e.why);
    return pick([`在${S.loc.city}的商场里碰见了${e.name}，${t}牵着一个孩子。你们站着聊了五分钟，谁都没提当年。`, `在高铁站碰见了${e.name}。${t}胖了一点，笑起来还是老样子。`])
      + (outside ? `临走时${t}说：“要是当年……”话没说完，就被广播打断了。` : '');
  } },
  // 当年因为外面的事分开的（异地、家里、房子、等不下去），两个人又都是一个人：重新开始的可能（引出「心动」）
  { id: 'exAgain', a: [30, 68], once: 1, w: 4, c: () => alone() && !!exOut(), run: () => {
    const e = exOut(), p = makePartner('reunion');
    p.name = e.name; p.sur = e.name.slice(0, 1); p.fit = clamp(p.fit + 0.2, 0.05, 0.95);
    S.cand = p; soon('romance');
    // 听说过 Ta 结了婚的：那段婚姻没走下去
    return { t: `当年因为${WHY_N[e.why]}分开的${e.name}，${e.mar != null ? '结了婚又离了，' : ''}现在也是一个人。你们约着吃了顿饭，从中午一直坐到天黑。`, k: 'good' };
  } },
  // 没选的那个人：几年以后听说了 Ta 的消息
  { id: 'missedNews', a: [28, 75], once: 1, w: 3, c: () => !!missed(), run: () => {
    const m = missed(), t = taL(m);
    const now = pick([`${t}后来${m.sex === 'M' ? '娶了一个当老师的' : '嫁给了一个当医生的'}，生了两个孩子`, `${t}去了深圳，自己开了个小公司`, `${t}到现在还是一个人`]);
    const head = m.how === 'blind' ? `听介绍人说，当年相亲见过的${m.name}，` : `听朋友说，当年很聊得来、你却没追的${m.name}，`;
    // 当年选的那个人后来没走下去：会想一想
    const w = m.with && (S.loves || []).find(x => x.kind === 'love' && x.name === m.with);
    return head + now + '。' + (w && (w.end != null || w.div != null) ? `你偶尔会想，要是当年选的是${t}……` : m.with && !w ? `当年你选了${m.with}，结果没成。要是选的是${t}呢？` : '');
  } },

  // ---- 人到中年回不回老家（抉择 homeback）：几年以后，那条路是什么样子 ----
  { id: 'homeBackLife', a: [41, 66], once: 1, w: 5, c: () => { const H = S.flags.homeBack; return !!H && S.age - H.at >= 3 && !!parentsWord() && (H.k === 'bring' ? !!S.flags.parWithMe : H.k === 'home' ? !farFromParents() : farFromParents()); }, run: () => {
    const H = S.flags.homeBack, pw = parentsWord(), rur = S.home.kind === 'rural';
    if (H.k === 'home') { eff({ h: 2 }); return { t: `回老家这几年，工资是少了一截。可${pw}家的灯泡坏了，第二天就换上了；${pw}去医院复查，是你陪着去的。`, k: 'good' }; }
    if (H.k === 'bring') return `${pw}在${S.loc.city}住了几年，认识了楼下几个老人，每天一起去菜市场。过年的时候，还是要念叨老家的${rur ? '院子' : '老邻居'}。`;
    eff({ h: -1 }); return `${pw}在电话里说，${rur ? '隔壁家的孩子回来了，在县城找了份工作' : '楼下老李家的孩子从外地回来了，在本地找了份工作'}，天天能回家吃饭。你「嗯」了一声，没接话。`;
  } },

  // ---- 不打算结婚（抉择 single） ----
  // 家里终于不催了
  { id: 'soloMom', a: [34, 80], once: 1, w: 4, c: () => !!S.flags.noWed && S.flags.soloAt != null && S.age - S.flags.soloAt >= 3 && (S.fam.mom.alive || S.fam.dad.alive), run: () => {
    const who = S.fam.mom.alive ? '妈妈' : '爸爸';
    eff({ h: 3 });
    return { t: `有一年过年，${who}没再提结婚的事。临走时往你包里塞了两罐自己做的辣酱，说：“你自己过得好就行。”`, k: 'good' };
  } },
  // 老了以后几个一个人过的老同学搭伙：在 late.ts（soloOld），后面住养老院、搭伙的人走了都接着写

  // ---- 晚年再婚（五十岁以后，不办酒席的那种）：子女点不点头、房子以后留给谁 ----
  { id: 'lateWed', a: [50, 90], once: 1, w: 10, c: () => married() && S.fam.partner.wedHow === 'none' && S.age - S.fam.partner.marriedAt <= 3 && (S.flags.divorced != null || S.flags.widowed != null), run: () => {
    const p = S.fam.partner, kid = kidsAlive().filter(k => k.age >= 18).sort((a, b) => b.age - a.age)[0], me = S.sex === 'M' ? '爸' : '妈';
    if (kid && S.house && !S.house.pt) { eff({ h: -3 }); return { t: `${kid.name}回家吃饭，一顿饭没说几句话。走的时候在门口问你：“${me}，这房子以后怎么算？”你说早想好了，留给${kid.sex === 'M' ? '他' : '她'}。${p.name}在厨房里洗碗，水一直开着。`, x: 1 }; }
    if (kid) { eff({ h: -2 }); return `${kid.name}一开始不同意，那年过年没回来。第二年拎着东西上了门，叫了${p.name}一声“${p.sex === 'M' ? '叔叔' : '阿姨'}”。`; }
    eff({ h: 2 }); return `${p.name}的孩子来家里吃饭，客客气气的。临走时拉着你的手说，有你陪着${p.sex === 'M' ? '他们爸' : '他们妈'}，他们就放心了。`;
  } },

  // ---- 小时候被欺负的那个同学 ----
  { id: 'bulliedMeet', a: [26, 50], once: 1, w: 3, c: () => !!kidPick('kidBully'), run: () => {
    const k = kidPick('kidBully'), b = (ppl().bullied ||= person(chance(0.7) ? S.sex : S.sex === 'M' ? 'F' : 'M'));
    if (k === 'stand') { eff({ h: 4, so: 3 }); return { t: `在${S.loc.city}办事，窗口里的人一直盯着你看：「你是不是${S.name}？当年在厕所门口……」${b.name}坚持请你吃了一顿饭，说那天${ta(b)}记了一辈子。`, k: 'good' }; }
    if (k === 'tell') { eff({ h: 1, so: 1 }); return `${b.name}在同学群里加了你，说一直记得那天老师来得那么快。你都快忘了这件事。`; }
    // 地铁只在大城市、省会写（永州没有地铁）
    eff({ h: -3 }); return `${S.loc.kind === 'big' || S.loc.kind === 'capital' ? `在${S.loc.city}的地铁上` : `在${S.loc.city}的商场里`}，你好像看见了当年那个被堵在厕所门口的同学。${ta(b)}穿着西装在打电话。你没有上前。`;
  } },

  // ---- 童年的小选择 ----
  { id: 'echoClass', a: [58, 78], once: 1, w: 4, c: () => S.job === 'retired' && ['draw', 'piano', 'swim'].includes(kidPick('kidClass')), run: () => {
    const k = kidPick('kidClass'); eff({ h: 4 });
    if (k === 'draw') return '退休以后报了老年大学的国画班。老师说你画的太阳，怎么总带着一张笑脸。';
    if (k === 'piano') return '把家里那架落了灰的钢琴打开，弹了一首小时候练过的曲子，只记得前半段。';
    return '每天早上去游泳。泳池里的年轻人游不过你，你说这是六岁那年学的。';
  } },
  { id: 'echoLego', a: [30, 60], once: 1, w: 4, c: () => kidPick('kidMoney') === 'buy' && (S.flags.kidX?.toy ?? '一套乐高') === '一套乐高' && kidsAlive().some(k => k.age >= 5 && k.age <= 10), run: () => {
    eff({ h: 3 }); return '回老家翻出了当年用压岁钱买的那套乐高，给孩子玩。缺了好几块，孩子还是玩了一整个下午。';
  } },
  { id: 'echoWallet', a: [25, 45], once: 1, w: 2, c: () => kidPick('kidWallet') === 'keep', run: () => {
    eff({ h: -1 }); return '刷到一条新闻：有个小学生捡到钱包交给了警察。你想起小时候偷偷留下的那两百块钱，藏在书包夹层里，买零食的时候每一口都心里发慌。'; // 和捡钱包那一回写的对上（原来冒出一张捡的时候没提过的全家福）
  } },
  // 留守长大的孩子：现在轮到爸妈等你
  { id: 'echoLb', a: [28, 50], once: 1, w: 3, c: () => !!S.flags.lb && farFromParents() && !!parentsWord(), run: () => {
    const w = parentsWord();
    return `小时候是你在村口等${S.flags.lbWho === 'both' ? '爸妈' : S.flags.lbWho === 'dad' ? '爸爸' : '妈妈'}过年回来。现在是${w}在村口等你，${bothParents() ? '他们' : w === '妈妈' ? '她' : '他'}比你记忆里矮了。`;
  } },

  // ---- 一辈子把时间放在哪里（focus.ts 的 S.fy：每一项放了多少格·年；门槛比自动分配的九成人生都高，偏向某一项的人生才会遇到） ----
  { id: 'fyWork', a: [48, 66], once: 1, w: 6, c: () => fy('work') >= FY.work, run: () => {
    eff({ h: -3 });
    if (kidsAlive().length) return { t: `整理旧照片的时候发现，孩子小时候的照片里几乎没有你：那些年你总在加班。孩子已经长大了，说起小时候，记得的都是${S.fam.partner ? S.fam.partner.name : '别人'}。`, x: 1 };
    return '单位给你发了一张「二十年优秀员工」的奖状。你把它放进抽屉，和这些年的工牌放在一起。';
  } },
  { id: 'fyFamily', a: [58, 88], once: 1, w: 6, c: () => fy('family') >= FY.family && kidsAlive().some(k => k.age >= 25), run: () => {
    eff({ h: 6, so: 3 });
    return { t: '孩子在饭桌上说，小时候最记得的，是每个周末你都带着他们出去，哪怕只是去公园转一圈。你装作没听见，夹了一筷子菜。', k: 'good', x: 1 };
  } },
  { id: 'fyHobby', a: [55, 88], once: 1, w: 5, c: () => fy('hobby') >= FY.hobby, run: () => {
    eff({ h: 5, so: 2 }); return { t: hobby().fy, k: 'good' }; // 写出是什么爱好（hobby.ts）：钓鱼的不办展览
  } },
  { id: 'fyHealth', a: [62, 88], once: 1, w: 5, c: () => fy('sport') + fy('rest') >= FY.health, run: () => {
    eff({ hl: 5, h: 3 }); return { t: '体检的医生翻着报告说，你的身体比同龄人年轻十岁。几十年的早睡早起、跑步散步，算是没白费。', k: 'good' };
  } },
  { id: 'fyFriends', a: [55, 90], once: 1, w: 5, c: () => fy('friends') >= FY.friends, run: () => {
    eff({ so: 5, h: 4 }); return { t: '你住院那几天，来看你的老朋友排着队，护士说没见过这么热闹的病房。', k: 'good' };
  } },
  { id: 'fyNoFriends', a: [60, 90], once: 1, w: 3, c: () => S.fy && fy('friends') < 8 && fy('work') >= 20, run: () => {
    eff({ h: -4, so: -3 }); return '退休以后，手机安静了下来。你翻遍通讯录，找不到一个能约出去喝茶的人。';
  } },

  // ---- 和孩子的亲疏（actions.ts）：老了以后看得出来 ----
  { id: 'kidsNear', a: [62, 90], once: 1, w: 5, c: () => (grownClose() ?? 0) >= 75, run: () => { eff({ h: 6, so: 4 }); return { t: S.flags.oldLive === 'kid' ? '一家人住在一起，每天晚上的饭桌都是满的。邻居说你有福气，你嘴上说「他们烦人」，心里高兴。' : '孩子们每个周末都回来，冰箱永远是满的。邻居说你有福气，你嘴上说「他们烦人」，心里高兴。', k: 'good' }; } }, // 和子女同住的不说「回来」
  { id: 'kidsFar', a: [62, 90], once: 1, w: 5, c: () => { const c = grownClose(); return c != null && c < 35; }, run: () => { eff({ h: -6, so: -3 }); return S.flags.oldLive === 'kid' ? '和孩子住在一个屋檐下，一天也说不上几句话。孩子下班回来就进了自己的屋，门一关，比一个人住还冷清。' : '孩子一年只回来一次，待两天就走。走的那天你送到楼下，转身回来，屋里比原来还空。'; } },

  // ---- 白事之后：过几年还会梦见（丧事本身在去世那个月紧接着写，见 funerals） ----
  { id: 'parDream', a: [20, 95], once: 1, w: 2, c: () => !!lostPar(), run: () => {
    const p = lostPar(), who = p === S.fam.dad ? '爸爸' : '妈妈', t = who === '爸爸' ? '他' : '她';
    eff({ h: -1 });
    // 语音、电话号码只有长大以后才会有。原来多半是同一个梦（「站在楼下喊你回家吃饭」），十局里三局都做过：梦换几种，醒着想起来的也换几种
    const yard = S.home.kind === 'rural' ? '村口' : '楼下';
    return pick([
      `梦见了${who}。${t}还是你小时候的样子，站在${yard}喊你回家吃饭。你醒过来，在黑暗里躺了很久。`,
      `梦见和${who}吵了一架，吵的还是以前那些事。醒来以后你才想起来，${t}已经不在了。你倒宁愿再吵一回。`,
      who === '妈妈' ? '梦见了妈妈。她在厨房里忙，背对着你说「洗手，吃饭了」。你想走过去，就醒了。' : '梦见了爸爸。他在学校门口等你，手里拎着你忘带的外套。你跑过去，就醒了。',
      `在超市的货架前，看到${who}以前常买的那种饼干。你拿起来看了看，又放了回去。`,
      `梦见回到了${S.home.city}的老房子。${who}坐在门口剥豆子，抬头问你：「这回住几天？」你还没回答，就醒了。`,
      `路上听见有人说老家话，声音像极了${who}。你回过头，是个不认识的人。`,
      ...(S.age >= p.age ? [`翻出一张旧照片，${who}抱着还很小的你。你盯着${t}的脸看了很久，发现自己已经比照片里的${t}老了。`] : []),
      ...(p.diedAt >= 18 ? [`整理手机的时候，翻到一条${who}的语音，是那年问你「什么时候回来」。你听了一遍，又听了一遍，没舍得删。`,
        `手机里还存着${who}的号码。有一回手滑拨了出去，听筒里说「您拨打的号码是空号」。你握着手机，坐了很久。`] : []),
    ]);
  } },

  // ---- 爸妈的老房子（抉择 oldhome、heritage）：留着的隔几年回去一趟，最后塌了、拆了；卖了的路过时看一眼；兄弟姐妹之间的后来 ----
  { id: 'oldHomeVisit', a: [25, 88], gap: 4, w: 2.5, c: () => !!keptHome(), run: () => {
    const rur = S.flags.oldHome.rur, x = Math.round(placeInc() * 0.05 / 100) * 100;
    const lines = [`回去给爸妈上坟，在老房子里住了一晚。被子有一股潮味，你还是睡得很沉。`,
      `老房子${rur ? '的屋顶漏雨了' : '的水管爆了，楼下邻居打电话来'}。你${isWorking() ? '请了几天假' : '专门'}回去修，花了${wan(x)}。`,
      `回老房子收拾东西，在门框上找到了小时候量身高划的刻度。最高的那一道，停在你${ri(12, 16)}岁那年。`,
      rur ? `邻居打来电话，说你家门口那棵${pick(['枣树', '柿子树', '石榴树'])}结了一树的果子，问你回不回来摘。` : '回老房子拿东西，信箱里塞满了寄给爸妈的广告。你一张一张拿出来，都没舍得扔。'];
    const t = vary('oldHomeVisit', lines);
    if (t === lines[1]) eff({ money: -x }); else eff({ h: 1 });
    return t;
  } },
  { id: 'oldHomeEnd', a: [40, 95], once: 1, w: 1.5, c: () => !!keptHome() && S.age - S.flags.oldHome.at >= 8, run: () => {
    const i = S.inheritedHomes.findIndex(h => h.reviewed), h = S.inheritedHomes[i];
    if (!S.flags.oldHome.rur) {
      const x = Math.round(h.v * 1.25 / 1e3) * 1e3; S.inheritedHomes.splice(i, 1); eff({ money: x });
      return { t: `老小区划进了旧改，爸妈的房子要拆了。你签了字，拿到补偿款${wan(x)}。搬空那天，你在楼道里坐了很久，最后把门牌号拧了下来。`, x: 1 };
    }
    if (chance(0.5)) {
      const x = Math.round(h.v * 0.8 / 1e3) * 1e3; S.inheritedHomes.splice(i, 1); eff({ money: x, h: -2 });
      return { t: `村里统一规划，空了多年的老宅要拆了，宅基地收回去复垦，给了${wan(x)}的补偿。推土机进村那天，你没有回去。`, x: 1 };
    }
    h.v = Math.round(h.v * 0.3 / 1e3) * 1e3; S.flags.oldHome.k = 'fell'; eff({ h: -4 }); // 塌了：地还在名下，不再回去住
    return { t: '一场大雨过后，老房子塌了半边。你赶回去，站在一地瓦砾前面。你小时候睡的那间屋，露着天。', k: 'loss' };
  } },
  { id: 'oldHomeSold', a: [35, 90], once: 1, w: 2, c: () => (S.flags.oldHome?.k === 'sell' || S.flags.heir?.k === 'equal') && S.age - (S.flags.oldHome?.at ?? S.flags.heir?.at) >= 5, run: () => {
    eff({ h: -1 });
    const r = S.home.kind === 'rural';
    return pick([`路过老家，特意绕到爸妈的老房子那儿。房子换了主人，${r ? '院墙刷成了白色，门口拴着一条不认识的狗' : '阳台上晾着别人家的衣服'}。你在门口站了一会儿，没有敲门。`,
      `回老家办事，忍不住去看了一眼老房子。${r ? '新主人把院子里的菜地铺成了水泥地' : '窗户换成了新的，窗台上那盆花不见了'}。一个小孩从里面跑出来，好奇地看了你一眼。`]);
  } },
  // 房子让给了兄弟姐妹：过几年回去过年
  { id: 'heirGive', a: [30, 90], once: 1, w: 2, c: () => S.flags.heir?.k === 'give' && S.age - S.flags.heir.at >= 3 && !!heirSib(), run: () => {
    const s = heirSib(), gone = S.flags.demol != null; // 老宅拆迁过：分的是安置房或者补偿款买的房子
    if (chance(0.55)) { eff({ h: 3, so: 2 }); return { t: gone ? `回老家过年，${s.rel}拉着你说：「这儿也是你的家。」新楼里给你收拾出一间屋，床单是新换的。窗外看不见老宅的那棵树了。` : `回老家过年，${s.rel}拉着你说：「老屋的门，永远给你留着。」你睡的还是小时候那间屋，床单是新换的。`, k: 'good' }; }
    eff({ h: -2 }); return gone ? `回老家过年。${s.rel}家的新楼里没有你的屋，你在客厅的沙发上睡了三晚。` : `回老家过年。${s.rel}把老屋翻新了，你小时候住的那间屋堆满了杂物。你在门口站了站，什么也没说。`;
  } },
  // 为老房子打过官司：十年以后
  { id: 'heirMake', a: [45, 92], once: 1, w: 2, c: () => S.flags.heir?.k === 'court' && S.age - S.flags.heir.at >= 10 && !!heirSib(), run: () => {
    const s = heirSib(), t = taP(s.sex);
    eff({ so: 3, h: 2 });
    return { t: `听说${s.rel}住院了。你犹豫了好几天，还是拎着水果去了医院。两个人都没提当年的官司。临走的时候，${t}说：「爸妈要是还在……」话没说完，你们都红了眼睛。`, k: 'good' };
  } },

  // ---- 升学宴（抉择 feast）：收下的人情要还；自己的孩子考上大学时，想起当年那一回 ----
  { id: 'feastBack', a: [26, 55], once: 1, w: 3, c: () => !!S.flags.feast && S.indep && S.age - S.flags.feast.at >= 8, run: () => {
    const F = S.flags.feast, pw = parentsWord(), y = Math.max(600, Math.round(F.x * 1.5 / 100) * 100);
    eff({ money: -y });
    if (F.k === 'none') return `${F.who}家的孩子考上了大学，请你去吃升学宴，你随了${y}元。${pw ? `${pw}在电话里叹了口气：「当年咱家没办，这份礼是白随的。」` : ''}你说没关系，人家孩子争气，高兴。`;
    if (pw) return `${pw}${S.flags.parWithMe ? '跟你说' : '打来电话'}：「你${F.who}家的孩子考上大学了，下个月摆酒。当年你考上的时候，人家随了${F.x}元，你得还上，还得多一点。」你转了${y}元，又在后面加了一句「恭喜」。`;
    return `${F.who}家的孩子考上了大学。你翻出当年升学宴的礼簿，${F.who}那一栏写着${F.x}元，是${F.host === 'dad' ? '爸爸' : '妈妈'}的字。你包了${y}元。`;
  } },
  // 第一个孩子考上大学的那个暑假（孩子的高考在 family.ts 的 kidsMonth，那里已经写了考上了什么，这里不再说一遍）
  { id: 'kidFeast', a: [34, 80], once: 1, mo: [7, 8], pm: () => 0.9, c: () => !!kidCollege(), run: () => {
    const k = kidCollege(), t = taP(k.sex), F = S.flags.feast;
    eff({ h: 4, so: 1 });
    // 你没读过大学：农村、家境差的人家，这多半是家里第一个大学生
    if (S.edu < 5 && (S.rural || S.q <= 2)) return { t: `${k.name}的录取通知书寄到了家。${t}是家里第一个大学生。你在门口放了一挂鞭炮，点火的时候，手一直在抖。`, k: 'good' };
    if (S.edu < 5) return { t: `你当年没读成大学。${k.name}的录取通知书到了，你拿在手里翻来覆去看了好几遍，比${t}看得还仔细。`, k: 'good' };
    if (F?.k === 'none') return { t: seedSay('kidFeastN', [`当年你没办升学宴，这回说什么也要给${k.name}办。${t}说现在同学都不兴这个了，你说：「我兴。」`, `当年你考上的时候家里没办酒。这回给${k.name}在${S.loc.city}订了几桌，${t}嫌丢人，你说：「这是给我自己办的。」`]), k: 'good' };
    if (F?.k === 'big') return { t: `你给${k.name}办了升学宴。一桌一桌敬过去的时候，你想起很多年前，${F.host === 'dad' ? '爸爸也是这么一桌一桌敬过去的' : '妈妈也是这么从早忙到晚的'}。${S.fam[F.host].alive ? `这回${F.host === 'dad' ? '他' : '她'}坐在主桌上，${F.host === 'dad' ? '喝得比你还多' : '笑得合不拢嘴'}。` : ''}`, k: 'good' };
    if (F?.k === 'small') return { t: `${k.name}的升学宴和当年你那次一样，只请了几桌至亲。${t}给班主任敬酒的样子，跟你当年一模一样。`, k: 'good' };
    return { t: `录取通知书到了以后，你请亲戚们吃了顿饭。看着${k.name}挨桌敬酒，你觉得自己老了。`, k: 'good' };
  } },

  // ---- 本命年：每十二年一次（过年前后，状态事件）。红绳、红腰带、红袜子是谁给的，一轮一轮地换了人 ----
  { id: 'bmn', a: [11, 110], mo: [1, 2], pm: () => 0.9, c: () => bmnRound() > 0 && S.flags.bmnY !== calYear(), run: () => {
    const n = bmnRound(), k = kidBmn();
    // 孩子和你差 24 岁、同一个属相：同一年本命年，一起写
    const r = k && S.done.bmnKid == null ? bmnBoth(k) : bmnLine(n);
    S.flags.bmnY = calYear(); (S.flags.bmn ||= [])[n - 1] = r.who;
    eff({ h: 1 });
    return r.t;
  } },
  // 孩子的第一个本命年：轮到你买红腰带了（只写第一个孩子的，后面 bmn 里 Ta 会还回来）
  { id: 'bmnKid', a: [20, 80], once: 1, mo: [1, 2], pm: () => 0.8, c: () => !!kidBmn() && bmnRound() === 0, run: () => {
    const k = kidBmn(), t = taP(k.sex);
    S.flags.bmnKid = k.name; S.flags.bmnKidY = calYear(); eff({ h: 1 });
    const gm = S.sex === 'F' ? '外婆' : '奶奶';
    if (S.flags.bmn?.[0] === '妈妈') return seedSay('bmnKid', [`${k.name}十二岁，第一个本命年。你去买了一条红腰带，非要${t}系上。${t}嫌土，第二天就塞进了书包最底下。你没拆穿：你十二岁那年，也是这么干的。`,
      `${k.name}十二岁，第一个本命年。你学着当年妈妈的样子，给${t}系上了一根红绳。${t}说：「你怎么跟${gm}一样。」`,
      [S.fam.mom.alive, `${k.name}十二岁，第一个本命年。你给妈妈打电话，问十二岁那年她给你的那些红东西是在哪儿买的。妈妈说：「你还记得啊。」第二天，${gm}的快递就到了。`]]);
    return pick([`${k.name}十二岁，第一个本命年。你去买了一条红腰带，非要${t}系上。${t}嫌土，第二天就塞进了书包最底下。`,
      `${k.name}十二岁，第一个本命年。你给${t}买了一根红绳。${t}戴着去上学，被同学笑了一天，回来就摘了，可也没扔。`]);
  } },

  // ---- 当年没选的那条路 ----
  // 后来自己又走回去了的不算：说了「不打算结婚」、后来又结了婚的，那一问已经没有「要是当年」了
  { id: 'echoFork', a: [45, 80], once: 1, w: 3, c: () => !!S.forks?.some(forkStill), run: () => {
    // 想的是真正另一条路：「要是当年选了还没想好，再处处看」不算
    const f = pick(S.forks.filter(forkStill)), ix = f.alt.map((_, i) => i), real = ix.filter(i => !/再说|再处处看/.test(f.alt[i])), i = pick(real.length ? real : ix);
    return forkThought(f, f.ks?.[i] || '', f.alt[i]);
  } },

  // ---- 孩子先走（family.ts 的 kidGone）：头几年的忌日、生日，Ta 留下的孩子长大了，老了以后还会算 Ta 今年该多大 ----
  { id: 'kidLostDay', a: [18, 110], once: 1, w: 8, c: () => !!lostKid(1, 3), run: () => {
    const x = lostKid(1, 3), ta = taP(x.sex);
    eff({ h: -4 });
    if (x.age === 0) return { t: `${x.name}走了${['', '一', '两', '三'][S.age - x.at]}年了。那几件没穿过几回的小衣服，你洗了又叠，叠了又洗，最后还是收进了箱子底。`, k: 'loss' };
    if (x.age < 18) return { t: `${x.name}的生日。你还是买了一个小蛋糕，插上${x.age + S.age - x.at}根蜡烛，一家人坐着，谁也没去吹。`, k: 'loss' };
    return { t: `${x.name}走后的第${['', '一', '二', '三'][S.age - x.at]}个忌日，你一个人去了墓地，带了${ta}小时候最爱吃的东西。在墓碑前坐了一下午，这一年家里的事，一件一件说给${ta}听。`, k: 'loss' };
  } },
  { id: 'kidLostGk', a: [40, 110], once: 1, w: 6, c: () => !!lostKid(4, 40, true), run: () => {
    const x = lostKid(4, 40, true);
    eff({ h: 2 });
    return { t: `${x.name}的孩子来看你，个子已经比你高了。笑起来嘴角往一边歪，跟${x.name}小时候一模一样。你看着看着，就把头转了过去。`, k: 'good' };
  } },
  { id: 'kidLostOld', a: [60, 110], once: 1, w: 5, c: () => !!lostKid(8, 99), run: () => {
    const x = lostKid(8, 99), ta = taP(x.sex), now = x.age + S.age - x.at;
    eff({ h: -2 });
    if (x.age < 18) return { t: `要是${x.name}还在，今年也${now}岁了，${now >= 30 ? '该有自己的孩子了' : now >= 22 ? '该工作了' : '该上大学了'}。这个数你常常算，从来没跟别人说过。`, k: 'loss' };
    return { t: `你常常梦见${x.name}。梦里${ta}还是小时候的样子，背着书包从门外跑进来，喊你一声。醒来以后，就再也睡不着了。`, k: 'loss' };
  } },
];
/** 走了 y0–y1 年的孩子（gk：留下了孩子的） */
function lostKid(y0: number, y1: number, gk = false) {
  return (S.flags.kidLost || []).find(x => S.age - x.at >= y0 && S.age - x.at <= y1 && (!gk || !!x.gk));
}

// ===== 回响引出的岔路口 =====
declare module '../types' {
  interface Flags { ventureNo?: number; crushOk?: number } // 没跟发小去创业是几岁；初中递的纸条对方回了「我也是」
}
export const ECHO_DEC = {
  // 发小拉你合伙创业：真正的大起大落。去不去，那家公司后来的样子都是一样的（p.venture），只是你在不在里面。
  // 辞职跟着干的结果是人生大事；没去、只投了点钱的还是岔路口，但不是大事（small，见 lifecycle.ts 的 resolveDec）
  venture: {
    fork: true,
    build: () => {
      const p = pal(); if (!p || !isWorking()) return null;
      p.venture ||= wpick([['boom', 3], ['meh', 4], ['bust', 3]]);
      const all = Math.round(Math.max(S.money * 0.6, 0) / 1e3) * 1e3, part = Math.round(Math.max(S.money * 0.25, 0) / 1e3) * 1e3;
      return {
        title: '合伙', body: `${p.name}在${p.city}做的事情，说得头头是道：已经拉到了一笔投资，缺一个信得过的人。要你辞职过去，股份给你一成。`,
        fact: '大多数新创办的小企业撑不过五年。',
        choices: [
          { k: 'all', label: '辞职，跟着干', sub: `投进去${wan(all)} 赌一把：可能翻好几倍，也可能全赔`, w: 1, tilt: { r: 0.8 } },
          { k: 'part', label: '不辞职，只投点钱', sub: part >= 1e3 ? `投${wan(part)}` : '手头没什么钱', off: part < 1e3, w: 1.2, tilt: { r: 0.3 } },
          { k: 'no', label: '算了，过安稳日子', sub: '', w: 2.5, tilt: { r: -0.6, n: 0.3 } },
        ], ctx: { all, part },
      };
    },
    apply: (k, ctx) => {
      const p = pal(), v = p.venture;
      if (k === 'no') { S.flags.ventureNo = S.age; p.close -= 5; return { t: `你谢了${p.name}。${ta(p)}说「理解，理解」，那之后很久没再联系。`, small: 1 }; }
      const x = k === 'all' ? ctx.all : ctx.part;
      eff({ money: -x });
      if (k === 'all') { quitJob(); hire('boss', null); p.close += 15; }
      else p.close += 5;
      if (v === 'boom') {
        const back = Math.max(x, placeInc() * (k === 'all' ? 2 : 0.5)) * ri(3, 7);
        eff({ money: back, h: 10, so: 5 });
        return { t: k === 'all' ? `你辞了职去了${p.city}。头两年住在公司，没日没夜。第三年，公司做起来了，你分到了${wan(back)}。` : `投给${p.name}的钱，几年后变成了${wan(back)}。你第一次知道钱可以这样生钱。`, k: 'good', ...(k === 'all' ? {} : { small: 1 }) };
      }
      if (v === 'meh') {
        eff({ money: x * 0.8, h: -2 });
        if (k === 'all') { quitJob(); return `你在${p.name}的公司干了三年，不赚也不亏。最后公司被人收购，你拿回了大部分本钱，重新找工作。`; }
        return { t: `投给${p.name}的钱，几年后连本带利拿回来，比存银行还少一点。`, small: 1 };
      }
      eff({ h: -10 }); p.close -= 10;
      if (k === 'all') { quitJob(); return { t: `公司撑了两年半，倒了。你投进去的${wan(x)}一分没剩，还得从头找工作。你和${p.name}在最后一次散伙饭上都喝多了。`, k: 'bad' }; }
      return { t: `${p.name}的公司倒了，你投的${wan(x)}没了。${ta(p)}说一定会还你，你知道还不了了。`, k: 'bad', small: 1 };
    },
  },
  // 发小找你借钱：岔路口，但借没借都不是人生大事（small）
  palloan: {
    fork: true,
    build: () => {
      const p = pal(); if (!p) return null;
      const amt = Math.round(Math.min(Math.max(placeInc() * 0.5, 1e4), S.money * 0.8) / 1e3) * 1e3;
      if (amt < 5e3) return null;
      return {
        title: '借钱', body: `${p.name}说手头周转不开，想借${wan(amt)}，「最多两年就还」。你们${S.age - p.at}年的交情，这些年${ta(p)}过得一直不太顺。`,
        choices: [
          { k: 'all', label: `借${wan(amt)}`, sub: '可能还，也可能不还', w: 1.5, tilt: { a: 0.5 } },
          { k: 'half', label: `借一半，${wan(amt / 2)}`, sub: '', w: 1.5, tilt: { c: 0.3 } },
          { k: 'no', label: '说自己手头也紧', sub: '这份交情可能就淡了', w: 1, tilt: { a: -0.5 } },
        ], ctx: { amt },
      };
    },
    apply: (k, ctx) => {
      const p = pal();
      if (k === 'no') { p.close -= 25; eff({ h: -2 }); return { t: `你说最近手头也紧。${p.name}说「没事没事」，很快挂了电话。`, small: 1 }; }
      const amt = k === 'all' ? ctx.amt : ctx.amt / 2;
      eff({ money: -amt }); p.close += k === 'all' ? 15 : 5;
      p.loan = { amt, at: S.age, back: chance(0.55) ? S.age + ri(2, 7) : null };
      return { t: `你把${wan(amt)}转了过去。` + seedSay('palLoan', [`${p.name}发来一长串语音，你没听完。`, `${p.name}回了一句「谢了」，后面跟着三个抱拳的表情。`, '转账的备注里，你写的是「不急」。', `${p.name}说等缓过来了请你喝酒。你说好。`]), small: 1 };
    },
  },
};
