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
import { PAL_KEPT, PAL_LIFE } from './content/echoes';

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
  if (S.flags.oldLive === 'kid') return '孩子家';
  return '家里';
}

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
    return il.treat === 'none' ? `${head}。你没有去大医院，在家里熬到了最后。` : `${head}，走在${where}的病房里。`;
  }
  if (il) return `查出${c}以后，你还没来得及去治，就走了。`;
  if (k === 'dementia') return say([`最后那几年，你渐渐认不出人了。${a}岁，你在${place(null)}走了。`, `${a}岁，你在${place(null)}走了。走之前那几年，你已经记不得自己是谁。`]);
  const lead = widowYrs != null && widowYrs >= 1 ? `${pt.name}走后的第${widowYrs}年，` : `${a}岁那年${ss}，`;
  const where = place(null), at = where === '家里' ? '在自己的床上' : `在${where}`;
  if (k === 'old') return say([`${lead}你${at}睡着了，再没有醒来。`, `${a}岁，你${at}安安静静地走了，没受什么罪。`, `${lead}一个早上，你没有像往常一样起床。你是在睡梦里走的。`]);
  // 没确诊过就走了的大病：发现时已经是晚期
  if ((k === 'cancer' || k === 'liver' || k === 'leukemia') && a >= 30) return say([`${a}岁那年，你查出${c}的时候已经是晚期，没过几个月就走了。`, `${a}岁那年${ss}，你一直以为只是累，查出来已经是${c}晚期。你走得很快。`]);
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
  if (a < 18) return N.par ? say([`${N.par}很多年都没有动过你的书包。`, `${N.par}把你的照片摆在堂屋里，每年你生日那天都多摆一副碗筷。`]) : '带你长大的人，在你的坟前坐了很久。';
  if (sudden) {
    if (N.pt) return say([`${N.pt.name}接到电话的时候，还在等你回家吃饭。`, `${N.pt.name}赶到的时候，你已经说不出话了。`]);
    if (N.par && a < 50) return `${N.par}白发人送黑发人，在灵前哭得站不起来。`;
    if (N.closeKids.length) return say([`${names(N.closeKids)}连夜赶回来，没能见上最后一面。`, `${names(N.closeKids)}接到电话就往回赶，到家的时候，你已经走了。`, `${names(N.closeKids)}赶到医院的时候，你已经闭上了眼睛。`]);
    if (N.sibs.length) return `是${N.sibs[0].rel}来替你办的后事。`;
    return ATTACK.has(k) ? '是邻居发现的，那时候灯还开着。' : '过了好几天，才有人来认领。';
  }
  if (N.par && a < 50 && !N.pt) return `${N.par}一直守在床边。白发人送黑发人，${N.par === '爸妈' ? '他们' : N.par === '妈妈' ? '她' : '他'}一下子老了很多。`;
  if (N.pt && N.closeKids.length) return say([`${N.pt.name}握着你的手，${names(N.closeKids)}守在床边${N.gk ? '，孙辈们站在门口不敢出声' : ''}。`, `走的时候，${N.pt.name}、${names(N.closeKids)}都在身边。`]);
  if (N.pt) return say([`${N.pt.name}一直握着你的手，${N.pt.sex === 'M' ? '他' : '她'}说你走的时候很安静。`, `${N.pt.name}在床边守了最后一夜。`]);
  if (N.closeKids.length) return N.gk >= 2 ? `${names(N.closeKids)}${all(N.closeKids)}赶回来了，孙辈们围在床边，屋里挤得站不下。` : N.closeKids.length > 1 ? say([`${names(N.closeKids)}守在床边，一直握着你的手。`, `最后那几天，${names(N.closeKids)}轮流陪着你。`]) : say([`${N.closeKids[0].name}守在床边，一直握着你的手。`, `最后那几天，${N.closeKids[0].name}请了假，一直陪着你。`]);
  if (N.farKids.length) return `${names(N.farKids)}在外地，接到电话往回赶，到的时候已经来不及了。`;
  if (N.kids.length) return `${names(N.kids)}赶回来，陪你走完了最后一程。`;
  if (N.pal) return `${N.pal.name}拄着拐杖来看过你一次，你们说起了小时候的事。`;
  if (N.sibs.length) return `${N.sibs[0].rel}来看过你，替你把后事都安排好了。`;
  if (S.flags.oldLive === 'home') return '是护工先发现的。那几年里，和你说话最多的就是她。';
  const lost = S.fam.kids.filter(x => !x.alive && x.age >= 18).pop();
  if (lost) return `${lost.name}走在了你前面。最后那段日子，家里只剩你一个人。`;
  return say(['身边没有人。是邻居发现你好几天没出门，才敲开了门。', '走的时候身边没有人，桌上的茶还是温的。']);
}

// ===== 第三句：和这一生呼应 =====
function echo(k: string, a: number): string {
  if (a < 30) return '';
  const born = bornAt(), here = S.loc.city === S.home.city && !S.flags.mig, nearHome = S.loc.p === S.home.p;
  const pal = S.ppl?.pal, carer = S.flags.lb === 'both' ? S.flags.carer : null;
  if (k === 'dementia' && carer) return `糊涂以后，你常常喊${carer}。那是小时候带你长大的人。`;
  if (k === 'dementia') return `你最后记得的，是${bornAt(true)}的老房子。`;
  // 一辈子的朋友前几年先走了：最后惦记的是 Ta
  if (pal && !pal.alive && pal.close >= PAL_LIFE && S.done.palGone != null && a - S.done.palGone <= 10)
    return say([`${pal.name}走后，你常说，那个约好要和你考同一所高中的人，在那边等你。`, `${pal.name}已经先走了。你们${pal.at}岁认识，你常说下辈子还做朋友。`]);
  // 走得早的：留下的孩子还小
  const small = kidsAlive().filter(x => x.age < 18).sort((x, y) => x.age - y.age)[0];
  if (a < 60) return small ? `${small.name}那年才${small.age ? small.age + '岁' : '出生不久'}。` : '';
  const loc = placeName(S.loc);
  if (here) return S.places.length === 1 ? say([`你在${born}出生，这一辈子都没有离开过这里。`, `${a}年前，你就是在这里出生的，一辈子没有走远。`])
    : say([`你在${born}出生，在外面走了一圈，最后还是在这里走完了这一生。`, `${a}年前，你就是在这里出生的。`]);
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
