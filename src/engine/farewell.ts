// 离世那一幕：时间线上最后一件大事，也是结局页最上面的那一段。两三句话：在哪、怎么走的，谁在身边，再和这一生呼应一下
// （出生的地方、先走的老伴、小时候带你的人、一辈子没断的朋友）。
// 按死因分三类：猝然（车祸、意外、突发的心梗中风）、久病（治了几年的大病、认知症）、寿终（衰老、高龄的慢性病）；再按处境挑说法。
// 只读状态，不碰任何一条随机数流：同一种情况的几种说法按这一生的种子挑（docs.ts 的 dn），
// 所以开不开日常、日常抽了几次，离世那一幕都一样（tests/daily.test.ts）；同一个种子重放也一样
import { S } from './state';
import { CAUSE } from './mortality';
import { placeName } from './place';
import { dn, hospital, village } from './docs';
import { kidsAlive, sibsAlive } from './family';
import { kidClose } from './actions';
import { MONTHS } from './monthly';
import { nowM } from './calendar';
import { PAL_KEPT, PAL_LIFE, rite, tibetan } from './content/echoes';
import { atKid, hostKid, kidCity, whereKid } from './abode';
import type { Kid } from './types';

// 换着说：第几次挑就用第几个键，同一条路走下来挑的总是同一句
let nth = 0;
const say = <T,>(xs: T[]): T => xs[dn('farewell' + nth++, xs.length)];
const SUDDEN = new Set(['traffic', 'accident', 'drown', 'disaster', 'maternal']);
const ATTACK = new Set(['heart', 'stroke']);
const SEASON = (m: number) => m >= 3 && m <= 5 ? '春天' : m >= 6 && m <= 8 ? '夏天' : m >= 9 && m <= 11 ? '秋天' : '冬天';

/** 出生的地方（随迁子女出生在父母打工的城市，以出生登记表为准）；农村写到村。short：农村只写村名 */
function bornAt(short = false) {
  const b = S.docs?.find(x => x.k === 'birth')?.rows.find(r => r[0] === '出生地')?.[1] || placeName(S.home);
  return S.home.kind === 'rural' && !S.flags.mig ? (short ? village() : `${S.home.city}的${village()}`) : b;
}
/** 身边的人 */
function near() {
  const f = S.fam, pt = f.married && f.partner?.alive ? f.partner : null;
  // 成年的孩子不管离婚后跟着谁，到最后都算（亲不亲看 kidClose）
  const kids = kidsAlive().filter(k => k.age >= 18), small = kidsAlive().filter(k => k.age < 18 && !k.ex);
  const closeKids = kids.filter(k => kidClose(k) >= 50), farKids = kids.filter(k => kidClose(k) < 35);
  const par = f.mom.alive && f.dad.alive && !S.flags.parDiv ? '爸妈' : f.mom.alive ? '妈妈' : f.dad.alive ? '爸爸' : null;
  const pal = S.ppl?.pal?.alive && S.ppl.pal.close >= PAL_KEPT ? S.ppl.pal : null;
  return { pt, kids, small, closeKids, farKids, par, pal, sibs: sibsAlive(), gk: S.flags.grandkids || 0 };
}
/** 一个人过的晚年托付的人（content/late.ts 的谁来签字）：侄子外甥、老朋友（还在世的）、社区；搭伙的老同学 */
function guardian() {
  const g = S.late?.guard, w = g?.who;
  const alive = (n: string) => S.ppl?.pal?.name === n ? S.ppl.pal.alive : !!S.late?.mate?.alive && S.late.mate.name === n;
  if (g?.k === 'kin' && w) return { k: 'kin', w };
  if (g?.k === 'pal' && w && alive(w.name)) return { k: 'pal', w };
  if (g?.k === 'org') return { k: 'org', w: null };
  return null;
}
const taW = (x: { sex: string }) => x.sex === 'M' ? '他' : '她';
const names = (ks: { name: string }[]) => ks.length <= 2 ? ks.map(k => k.name).join('和') : `${ks.slice(0, 2).map(k => k.name).join('、')}他们几个`;
/** 几个人「都」：一个人不说「都」 */
const all = (ks: unknown[]) => ks.length > 1 ? '都' : '';

/** 住在县城（「老家的县城」这种地名）：医院就叫县医院 */
const county = () => S.loc.kind === 'rural' || S.loc.city.includes('县城');
/** 走在哪里 */
function place(il: { treat?: string } | null) {
  if (S.flags.oldLive === 'home') return '养老院';
  if (il?.treat === 'big') return S.loc.kind === 'big' || S.loc.kind === 'capital' ? hospital('end') : '省城大医院';
  if (il?.treat === 'local') return county() ? '县医院' : hospital('end');
  if (atKid()) return hostW();
  return '家里';
}
/** 住在谁家（abode.ts）：写上名字，「在吴禾禾家走了」；孩子先走了、你留下来帮着带孙辈的，还是「孩子家」 */
const hostW = () => { const h = hostKid(); return h ? `${h.name}家` : '孩子家'; };
/** 孩子们是不是都在跟前：住在一起、同城的不「赶回来」，在外地、国外的才是（abode.ts 的 whereKid） */
const away = (ks: Kid[]) => ks.some(k => whereKid(k) === 'far' || whereKid(k) === 'abroad');
const host = () => atKid() ? hostKid() : null;

// ===== 第一句：几岁、在哪、怎么走的 =====
function opening(k: string, a: number): string {
  const c = CAUSE[k], il = S.flags.ill && S.flags.ill.k === k ? S.flags.ill : null, ss = SEASON(S.death?.month || 1);
  const pt = S.fam.partner, widowYrs = pt && !pt.alive && S.flags.widowed != null ? a - S.flags.widowed : null;
  if (k === 'traffic') return say([`${a}岁那年${ss}，你在${S.loc.city}的一个路口出了车祸，没能等到救护车。`, `${a}岁那年，你在回家的路上出了车祸。送到医院的时候，已经来不及了。`]);
  if (k === 'drown') return say([`${a}岁那年夏天，你在水边出了意外，再也没有上来。`, `${a}岁那年，你溺水走了。`]);
  if (k === 'disaster') return `${a}岁那年，${S.loc.city}遭了灾，你没能躲过去。`;
  if (k === 'accident') return S.job === 'build' ? `${a}岁那年，工地上出了事故，你没能被救回来。` : S.job === 'factory' || S.job === 'migrant' ? `${a}岁那年，车间里出了事故，你没能被救回来。` : say([`${a}岁那年，一场意外来得太快，你什么都没来得及说。`, `${a}岁那年，你出了意外，走得很突然。`]);
  if (k === 'maternal') return `${a}岁那年，你因为孕产期并发症走了。`;
  if (ATTACK.has(k) && !il) return k === 'heart'
    ? say([`${a}岁那年${ss}，一个平常的晚上，你突然胸口剧痛，倒下以后再没有醒来。`, `${a}岁，你因为心脏病突然走了，前一天还好好的。`])
    : say([`${a}岁那年${ss}的一个早上，你起床时半边身子突然动不了，送到医院没能救回来。`, `${a}岁，你突发中风，没有再醒过来。`]);
  if (il && il.treat) {
    const y = a - il.at, where = place(il);
    const head = y >= 1 ? `查出${c}的第${y + 1}年，你还是没能挺过去` : `查出${c}还不到一年，你就走了`;
    // 住养老院的：治完了回养老院，最后走在那里（原来写成「走在养老院的病房里」）
    return il.treat === 'none' ? `${head}。你没有去大医院，在${S.flags.oldLive === 'home' ? '养老院' : atKid() ? hostW() : '家里'}熬到了最后。` : where === '养老院' ? `${head}，最后走在了养老院里。` : `${head}，走在${where}的病房里。`;
  }
  if (il) return `查出${c}以后，你还没来得及去治，就走了。`;
  if (k === 'dementia') return say([`最后那几年，你渐渐认不出人了。${a}岁，你在${place(null)}走了。`, `${a}岁，你在${place(null)}走了。走之前那几年，你已经记不得自己是谁。`]);
  const lead = widowYrs != null && widowYrs >= 1 && widowYrs <= 25 ? `${pt.name}走后的第${widowYrs}年，` : `${a}岁那年${ss}，`;
  const where = place(null), at = where === '家里' ? '在自己的床上' : `在${where}`;
  if (k === 'old') return say([`${lead}你${at}睡着了，再没有醒来。`, `${a}岁，你${at}安安静静地走了，没受什么罪。`, `${lead}一个早上，你没有像往常一样起床。你是在睡梦里走的。`]);
  // 没确诊过就走了的大病：发现时已经是晚期
  if ((k === 'cancer' || k === 'liver' || k === 'leukemia') && a >= 30) return say([`${a}岁那年，你查出${c}的时候已经是晚期，没过几个月就走了。`, `${a}岁那年${ss}，你一直以为只是累，查出来已经是${c}晚期。你走得很快。`, ...(a >= 70 ? [`${a}岁那年，你总说胃口不好，查出来已经是${c}晚期。你说这把年纪了，不折腾了，几个月以后就走了。`] : [])]);
  const of = k === 'other' ? '' : `因为${c}`;
  if (a >= 60) return say([`${lead}你${of}住进了医院，没有再出来。`, `${a}岁，你${of}${at}走了，走得不算痛苦。`]);
  return `${a}岁，你${of}离开了这个世界。`;
}

// ===== 第二句：谁在身边 =====
function company(k: string, a: number): string {
  const N = near(), sudden = SUDDEN.has(k) || ATTACK.has(k) && !(S.flags.ill && S.flags.ill.k === k);
  if (k === 'maternal') {
    const baby = kidsAlive().filter(x => nowM() - x.bornM < MONTHS).pop();
    return baby ? `孩子活了下来。${N.pt ? N.pt.name : N.par || '家里人'}抱着${baby.name}，在医院的走廊里站了一夜。` : '肚子里的孩子，也没能留下来。';
  }
  // 家里的规矩（content/echoes.ts 的 rite）：天葬、水葬的没有坟；信伊斯兰教的人家不摆遗像、没有灵堂
  if (a < 18) return N.par ? say([`${N.par}很多年都没有动过你的书包。`, rite() === 'muslim' || tibetan() ? `${N.par}每年你生日那天，都多摆一副碗筷。` : `${N.par}把你的照片摆在堂屋里，每年你生日那天都多摆一副碗筷。`])
    : tibetan() ? '带你长大的人，在寺里给你点了很久的灯。' : '带你长大的人，在你的坟前坐了很久。';
  if (sudden) {
    // 老两口一起住养老院的：Ta 就睡在旁边那张床上
    if (N.pt && S.flags.oldLive === 'home') return `${N.pt.name}就睡在旁边那张床上，喊了你两声，你没有应。`;
    if (N.pt && a >= 75) return say([`${N.pt.name}在厨房里喊你吃饭，喊了两声，没有人应。`, `${N.pt.name}早上醒来，伸手推了推你，你已经没有了呼吸。`]);
    if (N.pt) return say([`${N.pt.name}接到电话的时候，还在等你回家吃饭。`, `${N.pt.name}赶到的时候，你已经说不出话了。`]);
    if (N.par && a < 50) return `${N.par}白发人送黑发人，${rite() === 'muslim' ? '哭得站不起来' : '在灵前哭得站不起来'}。`;
    // 住在孩子家的：Ta 就在家里；孩子同城的是赶到医院，在外地的才是连夜往回赶（原来住两站路外、一直同住的，也写「连夜赶回来」）
    const h = host();
    if (h && N.kids.includes(h)) return ATTACK.has(k) ? say([`${h.name}听见动静冲进屋，你已经说不出话了。`, `是${h.name}叫的救护车，一路上一直握着你的手。`]) : `${h.name}接到电话赶到医院的时候，你已经闭上了眼睛。`;
    if (N.closeKids.length) {
      const ab = N.closeKids.filter(x => whereKid(x) === 'abroad');
      if (ab.length === N.closeKids.length) return `${names(ab)}从${kidCity(ab[0])}坐了十几个小时的飞机赶回来，没能见上最后一面。`;
      return away(N.closeKids) ? say([`${names(N.closeKids)}连夜赶回来，没能见上最后一面。`, `${names(N.closeKids)}接到电话就往回赶，到家的时候，你已经走了。`, `${names(N.closeKids)}赶到医院的时候，你已经闭上了眼睛。`])
        : say([`${names(N.closeKids)}接到电话就赶了过来，到医院的时候，你已经闭上了眼睛。`, `${names(N.closeKids)}赶到的时候，你已经走了。桌上的茶还是温的。`]);
    }
    // 很少联系的孩子：也来了，只是晚了
    if (N.kids.length) return away(N.kids) ? `${names(N.kids)}接到电话，第二天才赶到。后事是${N.kids.length > 1 ? '他们' : taW(N.kids[0])}办的。` : `${names(N.kids)}接到电话赶过来，已经晚了。后事是${N.kids.length > 1 ? '他们' : taW(N.kids[0])}办的。`;
    const G = guardian();
    if (G?.k === 'kin') return `${G.w.name}接到电话连夜赶来，后事都是${taW(G.w)}办的。`;
    if (N.sibs.length) return `是${N.sibs[0].rel}来替你办的后事。`;
    // 住养老院的：不是邻居发现的
    if (S.flags.oldLive === 'home') return ATTACK.has(k) ? '是护工夜里查房时发现的，床头的灯还开着。' : '养老院的院长打了好几个电话，才找到能来签字的人。';
    return ATTACK.has(k) ? '是邻居发现的，那时候灯还开着。' : '过了好几天，才有人来认领。';
  }
  if (N.par && a < 50 && !N.pt) return `${N.par}一直守在床边。白发人送黑发人，${N.par === '爸妈' ? '他们' : N.par === '妈妈' ? '她' : '他'}一下子老了很多。`;
  if (N.pt && N.closeKids.length) return say([`${N.pt.name}握着你的手，${names(N.closeKids)}守在床边${N.gk ? '，孙辈们站在门口不敢出声' : ''}。`, `走的时候，${N.pt.name}、${names(N.closeKids)}都在身边。`]);
  if (N.pt) return say([`${N.pt.name}一直握着你的手，${N.pt.sex === 'M' ? '他' : '她'}说你走的时候很安静。`, `${N.pt.name}在床边守了最后一夜。`]);
  // 都在跟前的（住在一起、同城）不写「赶回来」
  if (N.closeKids.length) return N.gk >= 2 ? say([away(N.closeKids) ? `${names(N.closeKids)}${all(N.closeKids)}赶回来了，孙辈们围在床边，屋里挤得站不下。` : `${names(N.closeKids)}${all(N.closeKids)}守在床边，孙辈们挤在门口，屋里站不下。`, `${names(N.closeKids)}${all(N.closeKids)}${away(N.closeKids) ? '回来了' : '来了'}。孙辈们一个一个进屋叫你，你一个一个应，应到后来，就只是点头。`]) : N.closeKids.length > 1 ? say([`${names(N.closeKids)}守在床边，一直握着你的手。`, `最后那几天，${names(N.closeKids)}轮流陪着你。`]) : say([`${N.closeKids[0].name}守在床边，一直握着你的手。`, `最后那几天，${N.closeKids[0].name}请了假，一直陪着你。`]);
  // 很少联系的孩子（亲疏低）不一定在外地：同城的是「赶过来」
  const h = host();
  if (N.farKids.length) return h && N.farKids.includes(h) ? `${h.name}那几天一直在加班。回到家的时候，你已经走了。` : away(N.farKids) ? `${names(N.farKids)}在外地，接到电话往回赶，到的时候已经来不及了。` : `${names(N.farKids)}接到电话赶过来，到的时候已经来不及了。`;
  if (N.kids.length) return h && N.kids.includes(h) ? `${h.name}请了假，陪你走完了最后一程。` : `${names(N.kids)}${away(N.kids) ? '赶回来' : '赶过来'}，陪你走完了最后一程。`;
  const G = guardian(), m = S.late?.mate?.alive ? S.late.mate : null;
  if (G?.k === 'kin') return `${G.w.name}守在床边。公证书上写好的那些事，${taW(G.w)}一件一件都照着办了。`;
  if (G?.k === 'pal') return `${G.w.name}拄着拐杖来了，在床边坐了一下午。走的时候，${taW(G.w)}握着你的手说：「你先走，我随后就来。」`;
  if (N.pal) return `${N.pal.name}${a >= 70 ? '拄着拐杖' : ''}来看过你一次，你们说起了小时候的事。`;
  if (m) return `${m.name}隔一天就来一趟，坐在床边，说的还是那些年搭伙吃饭的事。`;
  if (G?.k === 'org') return '社区的人和护工守在床边。意定监护书上写好的那些事，一件一件都照着办了。';
  if (N.sibs.length) return `${N.sibs[0].rel}来看过你，替你把后事都安排好了。`;
  // 走在养老院还是医院都说得通（原来写「是护工先发现的」，住进医院、没有再出来的也这么写）
  if (S.flags.oldLive === 'home') return '最后那段日子，守在床边的是养老院的护工。那几年里，和你说话最多的就是她。';
  const lost = S.fam.kids.filter(x => !x.alive && x.age >= 18).pop();
  if (lost) return `${lost.name}走在了你前面。最后那段日子，家里只剩你一个人。`;
  return say(['身边没有人。是邻居发现你好几天没出门，才敲开了门。', '走的时候身边没有人，桌上的茶还是温的。']);
}

// ===== 第三句：和这一生呼应 =====
// 只说这一生真有过的事：发小的那个约定按 S.ppl.pal.vow 说（原来不管有没有约好，都是「约好要和你考同一所高中的人」），
// 出国读过书的不说「一辈子没有离开过这里」
/** 发小是个什么样的人：小时候的那个约定 */
function palWho(p: { vow?: string; at: number }) {
  if (p.vow === 'gao') return '那个约好要和你考同一所高中的人';
  if (p.vow === 'city') return '那个和你说好长大了一起去大城市的人';
  if (p.vow === 'base') return '那个和你一起搭过「秘密基地」的人';
  if (p.vow === 'wed') return `那个和你拉过钩、说好给你当${S.sex === 'M' ? '伴郎' : '伴娘'}的人`;
  if (p.vow === 'swap') return '那个和你交换过最宝贝的东西的人';
  return `那个${p.at}岁就认识的人`;
}
function echo(k: string, a: number): string {
  if (a < 30) return '';
  const born = bornAt(), here = S.loc.city === S.home.city && !S.flags.mig, nearHome = S.loc.p === S.home.p;
  const pal = S.ppl?.pal, carer = S.flags.lb === 'both' ? S.flags.carer : null;
  // 几年前那张体检报告选了「开点药，照旧」（content/mid.ts 的 midhealth）、后来心梗中风突然走了的：接上那一回（原来猝死只有一句，和两年前那一问没关系）
  const hc = S.mid?.hc;
  if (ATTACK.has(k) && !(S.flags.ill && S.flags.ill.k === k) && hc?.k === 'keep' && a - hc.at <= 15)
    return `收拾遗物的时候，${S.fam.married || kidsAlive().length || sibsAlive().length ? '家里人' : '来帮忙的人'}在抽屉最里面翻出了${a - hc.at <= 1 ? '去年' : `${['', '', '两', '三', '四', '五', '六', '七', '八', '九', '十'][a - hc.at] || a - hc.at}年前`}的那张体检报告。医生用红笔圈过的那几项，你后来再也没去查过。`;
  if (k === 'dementia' && carer) return `糊涂以后，你常常喊${carer}。那是小时候带你长大的人。`;
  if (k === 'dementia') return `你最后记得的，是${bornAt(true)}的老房子。`;
  // 一辈子的朋友前几年先走了：最后惦记的是 Ta
  if (pal && !pal.alive && pal.close >= PAL_LIFE && S.done.palGone != null && a - S.done.palGone <= 10)
    return say([`${pal.name}走后，你常说，${palWho(pal)}，在那边等你。`, `${pal.name}已经先走了。你们${pal.at}岁认识，你常说下辈子还做朋友。`]);
  // 走得早的：留下的孩子还小
  const small = kidsAlive().filter(x => x.age < 18).sort((x, y) => x.age - y.age)[0];
  if (a < 60) return small ? `${small.name}那年才${small.age ? small.age + '岁' : '出生不久'}。` : '';
  const loc = placeName(S.loc), ab = S.flags.abroad;
  if (here && S.places.length === 1 && ab) return `你在${born}出生，年轻时去${ab.n}读过${ab.y === 1 ? '一' : '两'}年书，最后还是在这里走完了这一生。`;
  if (here) return S.places.length === 1 ? say([`你在${born}出生，这一辈子都没有离开过这里。`, `${a}年前，你就是在这里出生的，一辈子没有走远。`, '你在这里出生，在这里长大，在这里老去，最后也是在这里走的。'])
    : say([`你在${born}出生，在外面走了一圈，最后还是在这里走完了这一生。`, `${a}年前，你就是在这里出生的。`, `${a}年前你从这里出发，走过了${['', '', '两', '三', '四', '五', '六', '七', '八', '九', '十'][S.places.length] || S.places.length}座城市，最后又回到了这里。`]);
  if (nearHome && S.loc.city.includes('老家')) return say([`${a}年前，你出生在${born}；老了以后回到老家的县城，在那里走完了这一生。`, `你出生在${born}，绕了一大圈，最后落脚在老家的县城，离出生的地方不远。`]);
  if (nearHome) return `${a}年前，你出生在${born}；最后走在${loc}，离那里不远。`;
  return say([`${a}年前，你出生在${born}；走的时候，你在${loc}。`, `你出生在${born}，最后走在离那里很远的${loc}。`]);
}

/** 离世那一幕（health.ts 的 die 写进时间线，记成人生大事） */
export function deathScene(k: string): string {
  const a = S.age;
  nth = 0;
  if (a === 0) return (k === 'perinatal' ? '出生后没多久，你因为早产并发症离开了这个世界。' : `还不满一岁，你因为${CAUSE[k]}离开了这个世界。`) + '那张出生证明，家里人一直收在柜子最里面。';
  if (k === 'suicide') return `${a}岁那年，你在长久的痛苦里结束了自己的生命。很多人到那时候才知道，你一直过得这么难。`;
  return [opening(k, a), company(k, a), echo(k, a)].filter(Boolean).join('');
}
