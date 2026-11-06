// 七十岁以后的底色：这一生自己的回响。
// 原来七十岁以后的日常几乎全是谁都说得通的那几类（老花镜架在额头上、剪指甲要戴两副眼镜、楼下的老伙计又少了一个），
// 一局一局读下来，晚年像是同一个老人。这里的每一句都从这一生里来：出现过的人（发小、初恋、兄弟姐妹、带你长大的人、爸妈走的那一年）、
// 孩子现在在哪（abode.ts）、住过的城市和房子、第一份工作那张合同、年轻时走过的那条路、一辈子的爱好。
// 规矩同 daily.ts：只写字，不改状态，随机数只走第二条流；一句话有几种说法的，按这一生的种子挑（seedSay），连着玩读到的也不一样。
// 并进 daily.ts 的 FRAG，和别的日常一起挑；牌（deck.ts 的 DUSK_P，条目名都以 dusk 开头）的入选概率高，说得通的多半在手里。
import { S } from '../state';
import { seedSay } from '../journal';
import { kidsAlive, sibsAlive } from '../family';
import { JOBS } from '../career';
import { village } from '../docs';
import { hobby } from '../hobby';
import { awayFromHome } from '../place';
import { PAL_KEPT } from './echoes';
import { atKid, grownAt, hostKid, inCare, kidCity } from '../abode';
import type { Kid } from '../types';

type Line = string | [unknown, string];
type Say = (...xs: Line[]) => string | null;
interface Item { ok: () => boolean; text: () => string | null }

const ta = (x?: { sex?: string } | null) => x?.sex === 'M' ? '他' : '她';
const rural = () => S.loc.kind === 'rural';
const old = () => S.age >= 70;
/** 条件成立才拼字（拼字时要用的人、证件此刻一定在） */
const L = (c: unknown, f: () => string): [unknown, string] => [c, c ? f() : ''];
/** 证件上的一栏（docs.ts）：first 是最早的那一份（第一份工作），不然是最近的一份（现在住的房子） */
const docOf = (k: string, first = true) => { const ds = (S.docs || []).filter(d => d.k === k); return first ? ds[0] : ds[ds.length - 1]; };
const docRow = (k: string, row: string, first = true) => docOf(k, first)?.rows.find(r => r[0] === row)?.[1] || '';
const docYear = (k: string) => docOf(k)?.y;
const grown = () => kidsAlive().filter(k => k.age >= 18 && !k.ex);
const gkW = () => (S.flags.grandkids || 0) > 0 ? '孙辈' : '有人';

// ===== 人：发小、初恋、搭伙的老同学 =====
const pal = () => S.ppl?.pal;
const palAlive = () => { const p = pal(); return !!p?.alive && p.close >= PAL_KEPT && !(p.fate === 'fall' && p.made == null); };
// 一辈子的朋友走了（早早没了的那一种另有回响：palEarlyOld）
const palGone = () => { const p = pal(); return !!p && !p.alive && p.fate !== 'early' && p.close >= PAL_KEPT && S.done.palGone != null; };
// 闹翻了、到老也没和好、人还在
const palFell = () => { const p = pal(); return !!p?.alive && p.fate === 'fall' && p.fell != null && p.made == null; };
const crush = () => { const c = S.ppl?.crush; return c && c.alive && S.fam.partner?.name !== c.name ? c : null; };
const mate = () => S.late?.mate?.alive ? S.late.mate : null;
const people = (): Line[] => {
  const p = pal(), c = crush(), m = mate(), home = S.home.kind === 'rural';
  return [
    L(palAlive(), () => seedSay('dkPal', [`${p.name}打来电话，没什么事，开口就问你「还活着没有」。你说：「你先走，我不送。」两个人在电话两头笑了半天。`,
      `你和${p.name}每个星期通一回电话，说来说去还是小时候那几件事。挂电话之前，${ta(p)}总要再说一遍：「还是你记性好。」`,
      `${p.name}托人捎来一袋${home ? '老家的红薯干' : '老街上那家铺子的点心'}，说是小时候你最爱吃的。你自己都忘了，${ta(p)}还记着。`,
      `${p.name}在视频里给你看${ta(p)}家阳台上的一盆花，说是从你小时候${home ? '家门口' : '楼下'}那棵树上掐的枝，养了几十年了。你凑近了看，看不清，还是说「好」。`])),
    L(palAlive() && S.age >= 78, () => seedSay('dkPalOld', [`${p.name}的耳朵也背了。你们俩打电话，一个喊一个答，喊了半天，说的是两件事。`,
      `${p.name}住院了。你去看${ta(p)}，两个老人隔着病床，谁也没说病的事，说的是${home ? '小时候在河里摸鱼' : '小时候在楼道里玩捉迷藏'}，谁先被抓住的。`,
      `你和${p.name}约好了，开春以后去${home ? '村口' : '小时候那条街上'}走一走。约了三年，一回也没去成。`])),
    L(palGone(), () => seedSay('dkPalGone', [`手机里${p.name}的号码还存着。你没删，有时候翻到了，就停下来看一会儿。`,
      `${p.name}走了以后，再也没有人跟你说「你还记不记得」了。有些事，只剩你一个人记得。`,
      `做梦梦见${p.name}，还是小时候的样子，站在${home ? '村口' : '楼下'}喊你出去玩。你应了一声，醒了。`,
      `路过一家小卖部，门口摆着一排汽水。你想起和${p.name}小时候凑钱买一瓶，一人一口，喝到最后一口，谁也不肯喝。`])),
    L(palFell(), () => seedSay('dkPalFell', [`听人说${p.name}住进了医院。你拿起电话，拨了一半，又放下了。`, `老同学群里，${p.name}发了一张${ta(p)}孙子的照片。你盯着看了很久，没点赞，也没退出去。`,
      `有人问你还记不记得${p.name}。你说记得，又说早就不来往了。人家问为什么，你想了想，说：「年头太久，忘了。」其实你没忘。`])),
    L(!!c && S.age <= 85, () => seedSay('dkCrush', [`超市里有个背影，像极了${c.name}。你跟着走了两排货架，那人一回头，不是。你自己笑了。`,
      `翻旧相册，翻到一张小学的合影。第二排左数第三个是${c.name}，${c.sex === 'F' ? '扎着两个小辫' : '剃着小平头'}。你看了很久，把那张照片抽出来，夹进了书里。`,
      `收音机里放了一首老歌，是你十几岁那年满街都在放的。你想起${c.name}，想起那时候不敢跟${ta(c)}说话，绕了好几条路，就为了从${ta(c)}家门口走一回。`,
      `有人说在医院碰见了${c.name}，头发全白了，还是那么爱笑。你听了，「哦」了一声，那天晚上却翻来覆去睡不着。`])),
    L(!!m, () => seedSay('dkMate', [`${m.name}又在群里张罗这个星期的饭了。轮到谁做东、上回谁欠了一顿，${ta(m)}记得比谁都清楚。`,
      `${m.name}说想学做你那道拿手菜，在你家厨房里站了一下午，记了满满一页纸。回去做出来，还是不一样。`])),
  ];
};

// ===== 家里的人：兄弟姐妹、爸妈、带你长大的人、走了的老伴 =====
const kin = (): Line[] => {
  const f = S.fam, sib = sibsAlive()[0], lost = f.sibs.length > 0 && !sibsAlive().length;
  const mom = f.mom, dad = f.dad, par = !mom.alive && S.age >= mom.age + 3 ? mom : !dad.alive && S.age >= dad.age + 3 ? dad : null; // 比 Ta 走的那年大出好几岁了才说得出口
  const pw = par === mom ? '妈妈' : '爸爸', pt = f.partner, gone = !!pt && !pt.alive && S.flags.widowed != null, home = S.home.kind === 'rural';
  return [
    L(!!sib, () => seedSay('dkSib', [`${sib.rel}打来电话，说的还是老家的事：谁家的房子翻新了，谁家的老人走了。你们俩加起来${Math.floor((S.age + sib.age) / 10) * 10}多岁了，说起话来还像小时候一样抢。`,
      `${sib.rel}寄来一张小时候的照片，说是收拾屋子翻出来的。照片上的你们俩站在${home ? '老屋门口' : '旧楼底下'}，一个哭一个笑，谁也想不起来那天是为了什么。`,
      `${sib.rel}在电话里说起小时候你偷吃了${ta(sib)}一块糖，${ta(sib)}挨了一顿打。你说没有这回事，${ta(sib)}说有。吵了半天，两个人都笑了。`,
      `过年给${sib.rel}打电话拜年，${ta(sib)}那边吵吵嚷嚷的，一屋子的小辈。${ta(sib)}扯着嗓子说：「你什么时候回来？」你说明年，说了好几年了。`])),
    L(lost, () => seedSay('dkSibLost', ['兄弟姐妹都走了。过年再也没有人叫你的小名，你自己有时候都快忘了，小时候家里人是怎么喊你的。',
      `兄弟姐妹几个，就剩你了。那个过年才热闹一回的群，后来就只有你一个人在里面发「新年好」。`,
      `收拾东西，翻出小时候兄弟姐妹几个的合影。照片上的人，就剩你一个了。你数了一遍，又数了一遍。`])),
    L(!!par, () => seedSay('dkPar', [`你今年${S.age}岁，比${pw}走的那年还大了${S.age - par.age}岁。照镜子的时候，你越来越像${ta(par)}。`,
      `你如今比${pw}走的时候还老。有时候一抬手、一叹气，你自己都吓一跳：跟${ta(par)}当年一模一样。`,
      `${pw}走的那年${par.age}岁。那时候你觉得${ta(par)}已经很老了。现在你${S.age}了，才知道那个岁数，心里还是年轻的。`,
      `你说话越来越像${pw}了，连骂孙辈的那几句都一样。说完了，你自己愣一下。`])),
    L(!!S.flags.lb && !!S.flags.carer, () => seedSay('dkCarer', [`你常想起${S.flags.carer}。小时候${S.flags.carer}送你上学，一路上不说话，只是攥着你的手。现在你也到了${S.flags.carer}那个岁数。`,
      `${S.flags.carer}带你长大的那几年，你记得的不多：冬天的灶台、夏天的蒲扇、一碗放了糖的鸡蛋羹。到老了，反倒越记越清楚。`])),
    L(gone && pt.how === 'school', () => `路过一所中学，正赶上放学。一群穿校服的孩子从你身边跑过去，你想起${pt.name}那时候的样子，在路边站了一会儿。`),
    L(gone && pt.how === 'blind', () => `有人在给你孙辈张罗相亲。你想起当年和${pt.name}头一回见面，两个人坐在饭馆里，一顿饭说了不到十句话。`),
    L(gone && S.age - (S.flags.widowed ?? S.age) >= 5, () => seedSay('dkPt', [`${pt.name}走了${S.age - S.flags.widowed}年了。你说话的时候，还是常说「我们」。`, `你做饭还是按${pt.name}的口味放盐。孩子说咸，你说：「${ta(pt)}就爱吃咸的。」`,
      `${pt.name}的手机你一直留着，每个月去交一回话费。号码停了，就好像${ta(pt)}又走了一回。`])),
  ];
};

// ===== 孩子现在在哪（abode.ts）=====
const kids = (): Line[] => {
  const far = grownAt('far')[0], ab = grownAt('abroad')[0], near = grownAt('near', 'town')[0], h = atKid() ? hostKid() : null;
  const two = grown().length >= 2 ? grown().sort((a, b) => a.bornM - b.bornM).slice(0, 2) : null;
  const sib2 = (k: Kid) => k.sex === 'M' ? '哥哥' : '姐姐';
  return [
    L(!!far, () => seedSay('dkFar|' + far.name, [`${far.name}在${kidCity(far)}的家，你去过两回。你只记得${ta(far)}家楼下有个小卖部，别的都记不清了。`,
      `每天晚上七点，${far.name}从${kidCity(far)}打来视频。你把手机支在茶杯上，一边看一边剥橘子，说的都是今天吃了什么。`,
      `${kidCity(far)}的天气预报，你每天都看。比自己这边的还上心。`,
      `${far.name}寄回来一箱${kidCity(far)}的特产，你吃不惯，分给了邻居。纸箱子你没扔，叠好了放在床底下，上面有${ta(far)}写的地址。`])),
    L(!!ab, () => seedSay('dkAb|' + ab.name, [`${ab.name}那边是白天，你这边是夜里。睡不着的时候，你就翻${ta(ab)}发的照片，看那边的太阳。`,
      `${ab.name}寄回来一盒${kidCity(ab)}的巧克力，包装上的字你一个也不认识。你分给了楼里的小孩，自己留了一块，放在冰箱里，一直没吃。`,
      `你让人教你在手机上看${kidCity(ab)}现在几点。学会了以后，每天晚上睡觉前都看一眼：${ab.name}该起床了。`])),
    L(!!near, () => seedSay('dkNear|' + near.name, [`${near.name}每回来，都把你冰箱里过期的东西清一遍。${ta(near)}一走，你又从垃圾袋里捡回来两样。`,
      `${near.name}给你配了一部大字的手机，把${ta(near)}的号码设成了一键拨号。你一回也没按过，怕${ta(near)}在上班。`,
      `${near.name}每个周末来，进门先看你的药盒，再看冰箱，最后看你。你说你又不是小孩，${ta(near)}说：「你现在就是。」`,
      `下雨天，${near.name}打电话来，让你别出门，菜${ta(near)}下了班送过来。你嘴上答应，挂了电话，还是撑着伞去了趟菜市场。`])),
    L(!!h, () => seedSay('dkHost|' + h.name, [`住在${h.name}家这些年，${ta(h)}家的洗衣机你学会了，学不会的是那个扫地机器人。它一过来，你就把脚抬起来。`,
      `${h.name}家的阳台上，有一盆花是你从${S.home.kind === 'rural' ? '老家院子里' : '自己家'}带过来的。别的都是${ta(h)}的，就这一盆是你的。`,
      `${h.name}每天出门前都要喊一声「走了啊」。你在屋里应一声。有一天${ta(h)}出差，早上没人喊，你在床上躺了很久。`,
      `你在${h.name}家住的那间屋，墙上挂着你从老家带来的一张旧挂历。早就过期了，你不让摘。`])),
    L(!!two, () => seedSay('dkTwo', [`${two[0].name}和${two[1].name}小时候为了一个遥控器能打一架。现在过年两家人凑一桌，${two[1].name}还是管${two[0].name}叫「${sib2(two[0])}」，抢着给你夹菜。`,
      `${two[0].name}和${two[1].name}在电话里为了你的事商量，商量着商量着就吵起来了，跟小时候抢一个苹果一样。你在旁边听着，心里倒是踏实。`])),
  ];
};

// ===== 住过的地方、走过的路 =====
const firstCity = () => { const f = S.forks?.find(x => x.id === 'bigcity' && x.k === 'go'); return f ? { a: f.a, city: f.pick.replace(/^去/, '') } : null; };
const uniName = () => { const n = S.flags.uni?.name || ''; return n && !n.includes('一所') ? n : ''; };
const road = (): Line[] => {
  const emp = docRow('job', '甲方'), work = docRow('job', '工种'), wp = docRow('job', '务工地'), y = docYear('job');
  // 现在住的这套房子的不动产权证（坐落写的是「城市 · 小区 几栋 几楼」），城市对得上才写小区名
  const at = docRow('house', '坐落', false).split(' · '), H = S.house, here = !!H && H.city === S.loc.city, est = here && at[0] === H.city ? (at[1] || '').replace(/ \d+ 栋.*$/, '') : '';
  const places = S.places.filter((c, i) => S.places.indexOf(c) === i), bc = firstCity(), u = uniName();
  const j0 = S.jobs[0], jLong = longJob();
  return [
    L(!!emp && !!y, () => seedSay('dkEmp', [`收拾抽屉，翻出了${y}年的那份劳动合同，甲方一栏写着「${emp}」。那家${emp.includes('公司') ? '公司' : '单位'}后来怎么样了，你也不知道。你把它压回了最底下。`,
      `路过${emp.replace(/有限公司$/, '')}原来那栋楼，招牌早换了。你${y}年第一天去报到，就是从这个门进去的，手里攥着一份打印的简历。`,
      `有人问你第一份工作在哪儿。你张口就说「${emp}」，连门口保安姓什么都记得。昨天吃的什么，倒想不起来了。`])),
    L(!emp && !!work && !!y, () => seedSay('dkWork', [`收拾抽屉，翻出了${y}年的那张务工登记，工种一栏写着「${work}」，务工地是${wp}。照片上的那个人，头发还是黑的。`,
      `${gkW()}问你年轻时候干什么的。你说${work}，${y}年在${wp}。说着说着，你伸出手给${(S.flags.grandkids || 0) > 0 ? '孙辈' : '人家'}看，手上的茧子早就没了。`])),
    L(!!est && !atKid() && !inCare() && S.age - H.at >= 20, () => seedSay('dkHouse', [`在${est}住了${S.age - H.at}年，楼里的老邻居换了大半。电梯里碰见的年轻人，都叫你「老住户」。`,
      `${S.age - H.at}年前搬进这套房子的时候，你在门框上刻了一道。那道印子还在，刷了两回墙，你都让师傅绕开了。`,
      `${est}门口那排树，是你搬来那年种下的，才手腕粗。现在得两个人才抱得过来。`])),
    L(places.length >= 3, () => seedSay('dkPlaces', [`你这一辈子住过${places.length}座城市：${places.slice(0, 4).join('、')}${places.length > 4 ? '……' : ''}。${gkW()}问你最喜欢哪一座，你想了半天，说是${S.home.city}。`,
      `睡不着的时候，你把这辈子住过的地方挨个想一遍：${places.slice(0, 4).join('、')}${places.length > 4 ? '……' : ''}。想到一半，就睡着了。`])),
    L(!!bc && bc.city !== S.loc.city, () => seedSay('dkBig', [`电视里在放${bc.city}的新闻，满屏的高楼。你${bc.a}岁那年一个人拖着箱子去的就是那儿，如今那地方的样子，你一点也认不出来了。`,
      `${bc.a}岁那年去${bc.city}，火车上站了一夜。后来的事，你都记不太清了，就记得那一夜车窗外的灯，一盏一盏往后跑。`])),
    L(!!bc && bc.city === S.loc.city && S.age - bc.a >= 40, () => `${bc.a}岁那年一个人拖着箱子来的${bc.city}，一住就是${S.age - bc.a}年。你说起「回家」，说的已经是这里了。`),
    L(!!u, () => seedSay('dkUni', [`${u}的校友群里，你们那一届还说话的就剩十来个人。有人发了一张当年宿舍楼的照片，说楼要拆了，底下一排人回了「唉」。`,
      [(S.flags.grandkids || 0) > 0, `你还留着${u}的校徽，别针锈了，字还清楚。孙辈拿去别在衣服上，神气了一下午。`]])),
    L(awayFromHome() && S.home.kind === 'rural', () => seedSay('dkVillage', [`你在手机地图上找${village()}，放大了好几回，才认出村口那条路。路边多了好几栋你不认识的房子。`,
      `老家来人，说${village()}的小学早就没了，孩子都去镇上读书。你在${village()}小学念过的那几间教室，后来堆过化肥，现在不知道是什么了。`])),
    L(!!j0 && !!JOBS[j0.job] && S.age - j0.age >= 45 && j0.job !== jLong, () => `有人问你这辈子干过什么。你说最早是${JOBS[j0.job].n}，${j0.age}岁，在${j0.city}。后来干的那些，说着说着就说乱了。`),
  ];
};
/** 做得最久的那一行 */
function longJob() {
  const at: Record<string, number> = {};
  S.jobs.forEach((j, i) => { const end = S.jobs[i + 1]?.age ?? S.age; at[j.job] = (at[j.job] || 0) + Math.max(0, end - j.age); });
  return Object.keys(at).sort((a, b) => at[b] - at[a])[0];
}

// ===== 一辈子的爱好（hobby.ts）=====
// 一辈子没放下的（fyHobby，echoes.ts）另有回响，这里写的是还在弄、弄不动了的那些日子
const fun = (): Line[] => {
  const h = hobby();
  return [
    seedSay('dkFunPals', [`年轻时${h.n}认识的那群人，如今还剩几个，偶尔在群里发一张照片，底下一排「赞」。`,
      `${h.club}里，你是年纪最大的那个。年轻人有不懂的来问你，你说一半，留一半，说剩下的得自己琢磨。`,
      `${h.n}${h.n.length > 2 ? '' : '这件事'}，你从年轻弄到老。有人问你图什么，你说不图什么，就是坐下来的时候，心里静。`]),
    L(!inCare(), () => seedSay('dkFun', [`${h.n}的那些家什，你擦干净收进了柜子。每隔一阵子拿出来看看，又放回去。`, `下午没事，你又摆弄起${h.n}的东西来。弄了没一会儿就累了，坐在那儿看着它们，也觉得高兴。`,
      `${gkW()}问你${h.n}有什么意思。你想教，说了两句就累了，挥挥手：「等你老了就知道了。」`])),
  ];
};

const D: Record<string, [() => boolean, () => Line[]]> = {
  duskPeople: [old, people],
  duskKin: [old, kin],
  duskKids: [() => old() && grown().length > 0, kids],
  duskRoad: [old, road],
  duskFun: [() => old() && S.age <= 92, fun],
};
/** 并进 daily.ts 的 FRAG：说法用 daily.ts 的 say（一句一生只写一次，记在 S.dayDone 里） */
export function dusk(say: Say): Record<string, Item> {
  const out: Record<string, Item> = {};
  for (const id in D) { const [ok, xs] = D[id]; out[id] = { ok, text: () => say(...xs()) }; }
  return out;
}
