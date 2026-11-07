// 大学那几年（本科、大专）：一生里时间最多、事也最多的几年，原来时间线上一年两三条，大半是谁都会有的国庆、下雪。
// · 学校的日历（状态事件，每一生都有一回，不进牌）：开学军训、毕业论文、毕业季（散伙饭、毕业照、楼下堆满的旧书）；
// · 室友：大学里认识的一个人，按种子定下这辈子大概会怎么走（留在大城市、回老家考公、出了国、慢慢断了联系），
//   大学里一起吃泡面、替你答到、带你回老家过国庆；后来的婚礼、毕业十年的聚会、来你的城市出差、老了的宿舍群（见 AGENTS.md「回响」）；
// · 大学里的小事（进牌的底色）：社团、挂科、奖学金、通宵、学车、支教、实习、六级、体测、第一台电脑、第一次不在家过中秋；
// · 只在某些处境里有的：家里困难的评助学金，从村里出来的第一次坐地铁。
// 大学那几年每年多一个随机事件的位置（schedule.ts），界面上走得也慢一些（game/pace.ts 的 UNI_K）
import { S } from '../state';
import { eff } from '../stats';
import { seedPick, seedSay, varyLeft, varyOk } from '../journal';
import { calMonth, calYear } from '../monthly';
import { uniYears } from '../docs';
import { PBY, PROVS } from '../data';
import { makeName } from '../names';
import { awayFromHome } from '../place';
import { parentsWord } from '../parents';
import type { Sex } from '../types';

/** 室友。fate：这个人后来大概会怎么走（按种子定）；prov：Ta 是哪个省的人；city：留在了哪座大城市、出国去了哪里；out：毕业那年你几岁 */
export interface Mate {
  name: string; sex: Sex; prov: string; at: number; close: number; alive: boolean;
  fate: 'city' | 'home' | 'abroad' | 'fade'; city?: string; out?: number;
}

// ===== 读到第几年 =====
const UNI = ['本科', '大专'];
export const inUni = () => UNI.includes(S.school);
const span = () => S.school === '大专' ? 3 : uniYears(S.flags.tier, S.flags.major);
/** 读到第几年（从 1 起）：9 月开学算新的一年。S.schoolEnd 是毕业那年（6 月毕业） */
export const uniYr = () => span() - (S.schoolEnd - calYear()) + (calMonth() >= 9 ? 1 : 0);
const lastYr = () => inUni() && uniYr() >= span();
/** 毕业季：最后一年，或者毕业那年六月刚定了毕业去向（decisions.ts 的 graduate 也在六月，先弹出来的话人已经离校了） */
const gradSeason = () => lastYr() || S.done.dec_graduate === S.age && calMonth() === 6 && !!S.flags.uni;

// ===== 室友 =====
const BIG = ['上海', '北京', '深圳', '杭州', '广州', '成都', '南京', '武汉'];
const LANDS = ['英国', '澳大利亚', '加拿大', '德国', '新加坡', '日本'];
export const mate = () => S.ppl?.mate?.alive ? S.ppl.mate : null;
const ta = (m: Mate) => m.sex === 'M' ? '他' : '她';
const pn = (m: Mate) => PBY[m.prov]?.n || '外省';
/** 认识室友：同性（宿舍分男女），外省人；这辈子大概会怎么走现在就定下（不耗随机数）。读得好的学校出国的多一些 */
function meetMate(): Mate {
  const others = PROVS.filter(p => p.id !== S.home.p).map(p => p.id);
  const fate = seedPick<Mate['fate']>('mateFate', [['city', 3], ['home', 2.4], ['abroad', ['top', '211'].includes(S.flags.tier) ? 1.2 : 0.35], ['fade', 2]]);
  const m: Mate = {
    name: makeName(S.sex, '汉族', undefined, S.birthYear, [S.name, S.ppl?.pal?.name, S.ppl?.crush?.name]).full,
    sex: S.sex, prov: seedSay('mateProv', others), at: S.age, close: 58, alive: true, fate,
    city: fate === 'city' ? seedSay('mateCity', BIG) : fate === 'abroad' ? seedSay('mateLand', LANDS) : undefined,
  };
  (S.ppl ||= {}).mate = m;
  return m;
}
function mateMeetText(m: Mate) {
  const n = m.name, t = ta(m), p = pn(m);
  return seedSay('mateMeet', [
    `宿舍里和你最合得来的是${n}，${p}人。开学第一个星期，你们就把学校后街的小馆子吃了个遍。`,
    `${n}是${p}人，说话带着口音。第一天自我介绍，全宿舍没一个人听清${t}叫什么，${t}只好在白板上写了一遍。后来你们成了最好的朋友。`,
    [!!parentsWord(), `报到那天，${n}的爸妈和你${parentsWord()}在楼道里聊了半天，走的时候互相留了电话，说孩子交给对方照看。`],
    `${n}是${p}人，开学背了一大包家里的特产，挨个床位地分。你吃了第一口，就记住了这个人。`,
  ]);
}
const brokeUp = () => (S.loves || []).some(l => l.kind === 'love' && l.end != null && S.age - l.end <= 1 && l.wed == null);
/** 大学里和室友的事：一生最多三件，每件只写一回 */
const nights = (m: Mate): (string | [unknown, string])[] => {
  const n = m.name, t = ta(m);
  return [
    `半夜饿了，${n}从柜子里翻出两包泡面。你们蹲在走廊的插座边上煮，宿管查房的手电筒照过来，两个人端着锅就往回跑。`,
    `${n}替你答了一学期的到。期末去考那门课，老师盯着你看了半天：「原来你长这样。」`,
    [S.home.p !== m.prov, `国庆跟着${n}回了一趟${pn(m)}。${t}妈妈做了一桌子菜，一直往你碗里夹，你吃撑了也没敢说。`],
    `生活费花完的那个月，${n}二话没说转了你五百。你还的时候，${t}说：「急什么。」`,
    [brokeUp(), `你失恋的那天晚上，${n}陪你在操场上一圈一圈地走，一句话也没问。`],
    `你半夜烧到三十九度，${n}套上外套，扶着你走去了校医院，在走廊的长椅上陪你挂完了水。`,
    `宿舍几个人通宵打游戏，${n}输了，第二天穿着拖鞋去上了早八。`,
  ];
};

// ===== 毕业季 =====
function gradText() {
  const m = mate(), scene = seedSay('gradScene', [
    [S.school === '本科', '拍毕业照那天太阳很大，学士服是租的，帽子总往下掉。'],
    '宿舍楼下堆满了不要的书、脸盆和台灯，收废品的三轮车一趟一趟地拉。',
    '最后一晚，宿舍熄了灯，谁也没睡着，有一搭没一搭地聊到天亮。',
  ]);
  if (!m) return scene;
  m.out = S.age;
  const n = m.name, t = ta(m);
  const say = m.fate === 'city' ? `散伙饭上，${n}喝多了，搂着你的肩膀说：「以后来${m.city}，找我。」`
    : m.fate === 'home' ? `${n}要回${pn(m)}考公务员。散伙饭上${t}说：「以后路过${pn(m)}，吃住我全包。」`
    : m.fate === 'abroad' ? `${n}拿到了${m.city}的录取，八月就走。散伙饭上${t}挨个敬酒，到你这儿碰了一下杯，什么也没说。`
    : `散伙饭吃到一半，${n}说还有事，先走了。你没想到，那是最后一次见${t}。`;
  if (m.fate === 'fade') m.close = Math.min(m.close, 20); // 慢慢断了联系：人际关系里写「很少联系」
  const bye = m.fate === 'city' || m.fate === 'home' ? `第二天一早，你送${t}到了校门口。` : '';
  // 「最后一晚」接在散伙饭后面、送别前面；毕业照、楼下的旧书放在最前面
  return scene.startsWith('最后一晚') ? say + scene + bye : scene + say + bye;
}

// ===== 事件 =====
const knW = (lo: number, hi: number) => S.st.kn < lo ? 3 : S.st.kn < hi ? 1 : 0.3;
export const CAMPUS_EVENTS = [
  // 学校的日历
  { id: 'uniJx', a: [16, 25], once: 1, mo: [9], pm: () => 0.85, c: () => inUni() && uniYr() === 1, run: () => { eff({ hl: 1, so: 1 }); return seedSay('uniJx', [
    '大学的军训两个星期，晒得只剩眼睛和牙是白的。结训那天拉歌，你们连喊哑了嗓子。',
    '军训的教官是个比你还小一岁的兵。最后一天他走的时候，好几个人追着车跑。',
    '军训站军姿，一只苍蝇在你脸上爬了半分钟，你一动没动。教官走过来，说了句「好样的」。',
    '军训那半个月，每天晚上在操场上拉歌。你们连的口号喊了四年，毕业那天还有人喊。',
  ]); } },
  { id: 'mateMeet', a: [16, 25], once: 1, mo: [9, 10, 11], pm: () => 0.6, c: () => inUni() && uniYr() === 1 && !S.ppl?.mate, run: () => { eff({ so: 3, h: 2 }); return mateMeetText(meetMate()); } },
  { id: 'thesis', a: [20, 32], once: 1, mo: [4, 5], pm: () => 0.4, c: () => (S.school === '本科' || S.school === '硕士') && S.schoolEnd === calYear(), run: () => { eff({ kn: 1, h: -1 }); return seedSay('thesis', [
    '毕业论文改到第五稿，导师在最后一页写了两个字：「可以。」',
    '答辩的时候，老师问了一个你从没想过的问题。你愣了五秒，硬着头皮答完，出来腿都是软的。',
    '论文查重卡在百分之十五，你把同一段话换着说法改了七遍。',
  ]); } },
  { id: 'uniGrad', a: [19, 30], once: 1, mo: [6], pm: () => 1, c: () => gradSeason(), run: () => { eff({ h: 1, so: 1 }); return gradText(); } },

  // 室友
  { id: 'mateNight', a: [17, 26], max: 3, w: () => mate() && varyLeft('mateNight', nights(mate())) ? 5 : 0, c: () => inUni() && !!mate(), run: () => {
    const m = mate(); m.close = Math.min(100, m.close + 6); eff({ h: 2, so: 1 });
    return varyOk('mateNight', nights(m)) || '';
  } },
  { id: 'mateRift', a: [18, 26], once: 1, w: 0.5, c: () => inUni() && uniYr() >= 2 && !!mate(), run: () => {
    const m = mate(), n = m.name, why = seedSay('mateRiftWhy', ['空调开几度', '熄灯以后打游戏的声音', '谁该倒垃圾']); m.close = Math.max(0, m.close - 3); eff({ h: -1 });
    return seedSay('mateRift', [`和${n}为了${why}冷战了半个学期。后来是${n}先开的口：「去吃饭不？」就这么过去了。`,
      `有一阵子，你和${n}为了${why}谁也不理谁，在宿舍里擦肩都侧着身子。期末前一天晚上，${ta(m)}把复印好的笔记往你桌上一放，什么也没说。`]);
  } },
  { id: 'mateWed', a: [24, 38], once: 1, w: 3, c: () => { const m = mate(); return !!m && m.out != null && S.age - m.out >= 2 && m.fate !== 'fade' && m.close >= 40; }, run: () => {
    const m = mate(), n = m.name, t = ta(m); eff({ h: 2, so: 2, money: -2000 });
    return m.fate === 'abroad' ? `${n}在${m.city}结婚了。你没去成，在视频里看完了整场婚礼。那边是中午，你这边是凌晨三点。`
      : m.fate === 'city' ? seedSay('mateWedCity', [`${n}在${m.city}结婚，请你当${S.sex === 'M' ? '伴郎' : '伴娘'}。台上${t}念誓词念到一半哭了，你在旁边递纸巾，自己也没忍住。`,
        `${n}在${m.city}结婚。敬酒敬到你这桌，${t}跟新人那一位介绍你：「我大学的室友，我俩的事你别问，问就是没有。」一桌人都笑了。`])
      : seedSay('mateWedHome', [`${n}结婚，婚礼在${pn(m)}老家办。你坐了一夜的火车赶过去，${t}在门口等你，第一句话是：「一点没变。」`,
        `${n}在${pn(m)}老家结婚，摆了几十桌。你是从最远的地方来的，被安排在主桌，${t}爸妈挨个给你敬酒，说「听孩子提了你好多年」。`]);
  } },
  { id: 'mateTen', a: [27, 42], once: 1, w: 8, c: () => { const m = S.ppl?.mate; return !!m && m.out != null && S.age - m.out >= 10 && S.age - m.out <= 11; }, run: () => {
    const m = S.ppl.mate, n = m.name, t = ta(m); eff({ so: 2, h: 1 });
    return !m.alive ? `毕业十年，宿舍的人回了一趟学校。少了${n}，谁也没提，最后一杯酒大家都没喝完，倒在了地上。`
      : m.fate === 'city' ? `毕业十年，宿舍的人回了一趟学校。${n}胖了一圈，一进校门就嚷嚷着要去吃当年那家烧烤。店早就关了，你们在门口拍了一张合影。`
      : m.fate === 'home' ? `毕业十年聚会，${n}从${pn(m)}赶过来，拎了两箱家里的特产，说是给你们几个分的。饭桌上${t}说起在单位的事，一套一套的，你们都笑${t}变了。`
      : m.fate === 'abroad' ? `毕业十年，宿舍群里约了聚会。${n}在${m.city}，打来视频，手机在桌上传了一圈，每个人都对着屏幕说了几句。`
      : `毕业十年，宿舍群里约了聚会。有人艾特了${n}好几次，${t}一直没回。那天的合影里，少了一个人。`;
  } },
  { id: 'mateVisit', a: [26, 52], once: 1, w: 2, c: () => { const m = mate(); return !!m && m.out != null && S.age - m.out >= 3 && m.close >= 35 && (m.fate === 'home' || m.fate === 'city' && m.city !== S.loc.city); }, run: () => {
    const m = mate(); m.close = Math.min(100, m.close + 4); eff({ h: 2, so: 1 });
    return seedSay('mateVisit', [`${m.name}来${S.loc.city}出差，你们约在一家小馆子。聊起当年宿舍里谁的呼噜最响，笑得服务员都看了过来。走的时候${ta(m)}说：「下回去我那儿，我请。」`,
      `${m.name}路过${S.loc.city}，在你家楼下的烧烤摊坐到半夜。你们说起毕业那天在校门口，谁都没哭，结果上了车都哭了。`]);
  } },
  { id: 'mateFade', a: [28, 46], once: 1, w: 2, c: () => { const m = mate(); return !!m && m.fate === 'fade' && m.out != null && S.age - m.out >= 4; }, run: () =>
    `刷到${mate().name}的朋友圈，在一个你没去过的城市，抱着一个孩子。你点了个赞，想说点什么，打了几个字，又删了。` },
  { id: 'mateOld', a: [60, 85], once: 1, w: 1.5, c: () => { const m = mate(); return !!m && m.out != null; }, run: () => {
    const m = mate(), n = m.name, t = ta(m);
    if (m.fate === 'fade') { m.alive = false; return `听说${n}走了。你翻出毕业照找了半天，才在后排的角落里认出${t}。`; }
    if (m.fate === 'abroad') return `${n}从${m.city}回来了，说老了还是想回来。你们约在当年的学校门口见，两个人都没认出那条街。`;
    return seedSay('mateOld', [`大学宿舍的群还在。每天早上，${n}准时发一张「早安」的图，几十年了，一天也没断过。`,
      `${n}退休了，在宿舍群里发了一张钓鱼的照片，配了一句：「当年宿舍里起得最晚的，现在天不亮就出门。」`,
      `${n}的孙辈考上了你们当年那所学校。${t}在群里发了录取通知书的照片，后面跟了一排感叹号。`]);
  } },

  // 只在某些处境里有的
  { id: 'aid', a: [17, 25], once: 1, w: 3, c: () => inUni() && S.q <= 2, run: () => { eff({ money: 3300, h: -1 }); return seedSay('aid', [
    '班里评助学金，要在班会上讲家里的情况。你站在讲台上讲到一半，看见底下有人在玩手机，反倒松了一口气。评上了，一年三千三。',
    '评上了国家助学金，一年三千三。辅导员私下找你，问钱够不够花，你说够了。出了办公室，你去食堂打了一份带肉的菜。',
    '助学金的名单贴在公告栏上，你的名字在第三行。你看了一眼就走开了，那几天去食堂都绕着那块公告栏走。',
  ]); } },
  { id: 'metro', a: [17, 25], once: 1, w: 4, c: () => inUni() && uniYr() === 1 && S.home.kind === 'rural' && S.loc.kind !== 'rural', run: () => { eff({ h: 1 }); return seedSay('metro', [
    '长这么大第一次坐地铁。你学着前面的人刷卡进站，闸机「嘀」的一声，你吓了一跳。',
    '第一次进电影院，是室友请的。你把票根夹在了笔记本里，夹了好多年。',
    '同学们聊的歌、电影、游戏，你大半没听过。你没吭声，晚上躺在床上，一个一个地搜。',
  ]); } },

  // 大学里的小事（进牌，见 deck.ts）
  { id: 'club', a: [17, 24], once: 1, w: 3, c: () => inUni() && uniYr() <= 2, run: () => { eff({ so: 3, h: 2 }); return seedSay('club', [
    '进了学生会，开会、写策划、借教室。大二竞选部长，差了两票。',
    '加了吉他社。学了一年，只会弹《晴天》的前奏。',
    '进了辩论队，一路打到校赛半决赛，输给了法学院。回去的路上，你们还在争最后那一辩该怎么说。',
    '在轮滑社认识了一群人，周末晚上绕着操场滑，一直滑到熄灯。',
    '报了志愿者协会，每个周六去敬老院陪老人聊天。有个爷爷每次都把你认成他孙子。',
  ]); } },
  { id: 'failExam', a: [17, 25], once: 1, w: () => knW(52, 62), c: () => inUni(), run: () => { eff({ h: -2, kn: 1 }); return seedSay('failExam', [
    '高数挂了。补考那天，考场里坐满了熟面孔，大家互相点了点头。',
    '期末前一晚通宵复习，第二天在考场上脑子一片空白。成绩出来，五十八分。你去找老师，老师说：「明年见。」',
    '一门专业课挂了，补考又没过，只能跟着下一届重修。坐在学弟学妹中间，你总挑最后一排。',
  ]); } },
  { id: 'scholar', a: [18, 25], once: 1, w: () => S.st.kn >= 66 ? 3 : S.st.kn >= 58 ? 1 : 0, c: () => inUni() && uniYr() >= 2, run: () => { eff({ money: 5000, h: 3 }); return seedSay('scholar', [
    [S.q <= 2, '评上了国家励志奖学金，五千块。钱到账那天，你给家里打了个电话，电话那头半天没说话。'],
    '拿了一等奖学金。你给爸妈各买了一件羽绒服，剩下的存了起来。',
    '拿了奖学金，请宿舍的人吃了一顿烧烤，喝到最后，有人站在椅子上唱歌。',
  ]); } },
  { id: 'allnight', a: [17, 25], once: 1, w: 2, c: () => inUni(), run: () => { eff({ h: 1, hl: -1 }); return seedSay('allnight', [
    '第一次在网吧通宵。天亮出来，街边的早点铺刚开门，你买了两个包子，回宿舍倒头睡到了下午。',
    '期末大作业的截止是晚上十二点，你十一点五十八分点了提交。',
    '宿舍几个人通宵看完了一整季的剧。天亮的时候，窗外的鸟都在叫。',
  ]); } },
  { id: 'license', a: [17, 25], once: 1, mo: [7, 8], w: 2, c: () => inUni(), run: () => { eff({ money: -4000 }); return seedSay('license', [
    '暑假在老家的驾校学车。科目二挂了一次，教练骂得你不敢抬头。拿到驾照那天，你坐在车里半天，不知道往哪开。',
    '大学的暑假考了驾照。练车的场子离家二十里，每天早上五点就得出门。',
    '和同学一起在学校旁边的驾校报了名，教练每次都叫你们「那两个大学生」。',
  ]); } },
  { id: 'volunteer', a: [17, 25], once: 1, mo: [7, 8], w: 1.2, c: () => inUni(), run: () => { eff({ h: 3, so: 2 }); return seedSay('volunteer', [
    `暑假跟着学校去${seedSay('volPlace', ['贵州', '甘肃', '云南', '广西'])}的山里支教一个月。走的那天，孩子们追着车跑了很远。`,
    '去一场大型活动当志愿者，发了一件印着字的 T 恤。那件衣服，你后来穿了好多年。',
    '暑假去社区当志愿者，帮老人在手机上挂号、交电费。有个奶奶塞给你一兜鸡蛋，你推了三回没推掉。',
  ]); } },
  { id: 'intern', a: [19, 25], once: 1, mo: [6, 7, 8], w: 4, c: () => inUni() && uniYr() >= span() - 1, run: () => { eff({ kn: 1, so: 1, money: 2000 }); return seedSay('intern', [
    `暑假去${S.flags.uni?.city || S.loc.city}的一家公司实习。每天挤地铁，工资两千，一半交了房租。`,
    '实习的活是复印、订会议室、取快递。最后一天，带你的人拍拍你说：「以后想来，跟我说一声。」',
    '实习那两个月，你第一次知道上班是什么滋味：早上起不来，晚上不想睡。',
  ]); } },
  { id: 'cet6', a: [18, 25], once: 1, w: 1.5, c: () => S.school === '本科' && S.done.cet != null && S.st.kn >= 55, run: () => { eff({ kn: 1 }); return seedSay('cet6', [
    '六级考了三回，第三回四百二十六分，刚好压线。',
    '六级一次就过了。你把成绩单截图发给了高中的英语老师，老师回了一个大拇指。',
  ]); } },
  { id: 'uniFit', a: [17, 25], once: 1, w: 1.2, c: () => inUni(), run: () => { eff({ hl: 1 }); return seedSay('uniFit', [
    `体测跑${S.sex === 'M' ? '一千' : '八百'}米，最后一圈眼前发黑。成绩刚好及格，你坐在跑道边上半天没站起来。`,
    '学校要求每学期跑够一百公里，你和室友每天晚上绕着操场刷步数，刷到最后，倒真喜欢上了跑步。',
  ]); } },
  { id: 'laptop', a: [17, 25], once: 1, w: 1.5, c: () => inUni() && uniYr() === 1, run: () => seedSay('laptop', [
    [S.q >= 3, '开学前，爸妈给你买了一台笔记本电脑。你用了七年，键盘上的字都磨没了。'],
    [S.q <= 2 && !!parentsWord(), `开学前，${parentsWord()}给你买了一台笔记本电脑，花了四千多。后来你才知道，那是家里大半年攒下的钱。`],
    '用的是表哥淘汰下来的旧电脑，开机要三分钟，风扇响得像拖拉机。',
  ]) },
  { id: 'homesick', a: [17, 25], once: 1, w: 2, c: () => inUni() && uniYr() === 1 && awayFromHome() && !!parentsWord(), run: () => { eff({ h: -1 }); return seedSay('homesick', [
    [[9, 10].includes(calMonth()), '第一个不在家过的中秋。食堂发了一块月饼，你拍了张照发到家族群里，妈妈回了一串语音，你走到楼道里一条一条地听完。'],
    `${parentsWord()}在电话里问你吃不吃得惯，你说吃得惯。挂了电话，你去食堂打了一份最像家里的菜，吃了一半。`,
    '军训完第一次给家里打电话，说着说着，嗓子就堵住了。你说信号不好，先挂了。',
  ]); } },
];
export const CAMPUS_DOM: Record<string, string> = {
  mateNight: 'social', mateRift: 'social', mateVisit: 'social', club: 'social', volunteer: 'social',
  failExam: 'study', scholar: 'study', cet6: 'study', thesis: 'study',
  allnight: 'leisure', license: 'leisure', laptop: 'leisure', uniFit: 'health', intern: 'work', homesick: 'family',
};
