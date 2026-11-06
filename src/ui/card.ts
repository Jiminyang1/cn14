// 分享卡片：结局页「分享」生成的一张竖版图片（PNG），档案的样子：档案号、名字、生卒、出生地、离世那一句、
// 小传里最重的一两件事、三个标签、一个岔路口和「另一个你」，底下是「14亿分之1」和档案号（别人拿档案号能出生成同一个婴儿）。
// 分三步：cardInfo 从这一生里挑要写的（只读，不碰随机数）；cardLayout 排版成一串绘制指令（量字宽的函数传进来，
// 测试里不用真的 canvas）；drawCard 照着画。
import { deathText, forkW, lifeStory, lifeTags, storyMoments, storyThreads, type Fork, type Life } from '../engine';
import type { AltLife } from '../game/altlife';
import { fileNoOf } from '../game/seed';
import { Pix, personAt } from './pixel/pix';
import { ground } from './pixel/kit';
import { outfit } from './pixel/world';

// ===== 要写什么 =====
export interface CardFork { a: number; title: string; pick: string; alt: { label: string; t: string } | null }
export interface CardInfo {
  no: string; name: string; sex: 'M' | 'F'; age: number;
  born: string; died: string;    // 「2026年11月 · 山西运城」「2119年4月 · 享年93岁」
  scene: string;                 // 离世那一句
  moments: string[];             // 小传里最重的一两件事
  tags: { n: string; rare: string; r: number }[];
  fork: CardFork | null;
  day: string | null;            // 今日人生：「11.02」
}
const RARE = ['', '', '少见', '罕见'];
/** 离世那一幕太长的只留第一句 */
const SCENE_MAX = 60;
/** 小传里的那条线，放上卡片最多多长 */
const THREAD_MAX = 72;
const firstSentence = (t: string) => { const i = t.indexOf('。'); return i > 0 ? t.slice(0, i + 1) : t; };
const mmdd = (day: string) => { const [, m, d] = day.split('-'); return `${m}.${d}`; };

/** 卡片上放哪个岔路口：「另一个你」算出来了的；人人都要过的关口（中考、高考、毕业去向）往后排——
 *  每张卡都是中考、都是「报了职业高中」，分享出去就没什么可看的。然后是另一个你和这一生差得最多的（score，和那一步有关的才算足数，
 *  game/altlife.ts）、分量最重的（forkW）、越早的 */
const EVERYONE = new Set(['kidCounty', 'zhongkao', 'slip', 'gaokao', 'vocgrad', 'graduate']);
export function cardFork(forks: Fork[], alts: Record<number, AltLife[] | null | undefined>): CardFork | null {
  const xs = forks.map((f, n) => ({ f, x: alts[n]?.[0] || null }));
  const best = xs.slice().sort((p, q) => +!!q.x - +!!p.x || +EVERYONE.has(p.f.id) - +EVERYONE.has(q.f.id) || (q.x?.score ?? 0) - (p.x?.score ?? 0) || forkW(q.f) - forkW(p.f) || (q.x?.diff ?? 0) - (p.x?.diff ?? 0) || p.f.a - q.f.a || (p.f.t ?? 0) - (q.f.t ?? 0))[0];
  if (!best) return null;
  const { f, x } = best;
  // 那一步太短的（「张小满留在了西宁。」），接上后来怎么样了（「后来他一直跟在你身边长大」）；最后那一句不上卡片
  return { a: f.a, title: f.title, pick: f.pick, alt: x ? { label: x.label, t: x.step && x.step.length >= 20 ? x.step : x.head || x.line } : null };
}

export function cardInfo(L: Life, o: { fork?: CardFork | null; day?: string | null } = {}): CardInfo {
  const d = L.death;
  // 出生地以出生登记表为准（随迁子女出生在父母打工的城市）；农村的补上「的农村」，和小传一样
  const at = L.docs?.find(x => x.k === 'birth')?.rows.find(r => r[0] === '出生地')?.[1] || '';
  const place = at + (L.rural && at && !at.includes('农村') && !at.includes('村子') ? '的农村' : '');
  const scene = deathText(L);
  // 和小传挑得一样，只是少一些：卡片上只放两件，常见的事（裁员、去大城市）不上卡片。
  // 小传里写成线的那一条（重逢、两代留守、发小早早走了）最重，放在头一件；太长的只留第一句
  const th = storyThreads(L)[0], t0 = th ? th.short ?? th.t : '', tt = t0.length <= THREAD_MAX ? t0 : firstSentence(t0);
  let moments = [...(tt && tt.length <= THREAD_MAX ? [tt] : []), ...storyMoments(L, 2).map(m => m.t)].slice(0, 2);
  // 一件少见的事都没有的：用小传里出身后面的那一句（读书、工作）
  if (!moments.length) moments = lifeStory(L).slice(1, 3).filter(s => s.length <= 60).slice(0, 1);
  const tags = lifeTags(L).map((t, i) => ({ t, i })).sort((x, y) => y.t.r - x.t.r || x.i - y.i).slice(0, 3).map(({ t }) => ({ n: t.n, rare: RARE[t.r], r: t.r }));
  return {
    no: fileNoOf(L.seed), name: L.name, sex: L.sex, age: d?.age ?? L.age,
    born: `${L.birthYear}年${L.birthMonth}月${place ? ' · ' + place : ''}`,
    died: d ? `${d.year}年${d.month ? d.month + '月' : ''} · 享年${d.age}岁` : '',
    scene: scene.length > SCENE_MAX ? firstSentence(scene) : scene,
    moments, tags, fork: o.fork ?? null, day: o.day ? mmdd(o.day) : null,
  };
}

// ===== 插画：同一个人从婴儿到走的那一年 =====
// 和画廊里的 ages 一样的一排人，只画到这一生活到的岁数；走的那年和上一张差得多的，添一个那时候的样子
const AGES: [number, number][] = [[0, 3], [2, 11], [7, 20], [15, 30], [32, 43], [70, 58], [86, 74]];
export function lifePix(sex: 'M' | 'F', death: number): Pix {
  const p = new Pix(96, 54);
  p.rect(0, 0, 96, 44, '#efe4cc'); ground(p, 44, '#d8cdb8', { color: '#cbbfa8', step: 3 });
  const xs = AGES.filter(([a]) => a <= death), last = xs[xs.length - 1];
  if (death - last[0] >= 8 && xs.length < AGES.length) xs.push([death, AGES[xs.length][1]]);
  // 一排人放在正中
  const off = Math.round((96 - (xs[xs.length - 1][1] + 8 - xs[0][1])) / 2 - xs[0][1]);
  xs.forEach(([age, x], k) => personAt(p, sex, age, x + off, 44, outfit(age, sex), { t: 0, ph: k }));
  return p;
}

// ===== 排版 =====
// 卡片永远是浅色的档案纸（深色模式下分享出去也是这一张）
export const INK = { paper: '#ECE7DD', card: '#FCFAF5', ink: '#1F2328', ink2: '#50555B', muted: '#7E776B', rule: '#D8CFBE', hair: '#EDE7DC', seal: '#C23B2E', sealSoft: '#F6E3DF', kraft: '#C9A26B', kraftInk: '#2E2112' };
const SERIF = "'Noto Serif SC', 'Songti SC', 'STSong', serif";
const SANS = "-apple-system, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', sans-serif";
const MONO = "'IBM Plex Mono', ui-monospace, 'SF Mono', Menlo, monospace";
const f = (w: number, px: number, fam: string) => `${w} ${px}px ${fam}`;
/** 画卡片前要等它们加载好（canvas 不会自己等网页字体） */
export const CARD_FONTS = [f(900, 100, SERIF), f(700, 30, SERIF), f(500, 38, SERIF), f(500, 26, MONO), f(600, 26, MONO)];

export type Role = 'tab' | 'name' | 'born' | 'died' | 'scene' | 'sec' | 'moment' | 'tag' | 'fork' | 'alt' | 'brand' | 'no' | 'day' | 'seal';
export type Op =
  | { k: 'rect'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; lw?: number }
  | { k: 'text'; x: number; y: number; t: string; font: string; c: string; align?: 'left' | 'right' | 'center'; role?: Role; w: number }
  | { k: 'seal'; x: number; y: number; r: number; lines: string[]; font: string; c: string; rot: number; role?: Role }
  | { k: 'stamp'; x: number; y: number; w: number; h: number; t: string; font: string; c: string; rot: number; role?: Role }
  | { k: 'pix'; x: number; y: number; s: number; w: number; h: number; d: (string | null)[] };
export interface Card { w: number; h: number; ops: Op[] }
export type Measure = (t: string, font: string) => number;

export const CARD_W = 1080;
const M = 48;            // 卡片外面露出来的一圈纸
const TAB_H = 58;
const P = 72;            // 档案页的内边距
const X0 = M + P, X1 = CARD_W - M - P, CW = X1 - X0;
// 行首不放的标点：挂在上一行末尾
const CLOSE = '，。、；：？！）」』”’…';
// 断行的最小单位：汉字、标点一个一个来；数字、字母连成一串，带上后面紧跟的那个字（「75年」「93岁」「20万」），不拆开、也不和单位分到两行
const TOKEN = /[A-Za-z0-9.%]+[㐀-鿿]?|./gsu;
const cutEnd = (s: string) => s.replace(/[，。、；：]$/, '');
/** 按字宽断行：中文逐字断，数字连同单位不拆（「75年前」不断成「7」「5年前」，也不断成「75」「年前」）；
 *  超过 max 行的截断，末尾加省略号，截的时候也是一整串一整串地退（不会剩下半个数） */
export function wrap(t: string, font: string, w: number, measure: Measure, max = 99): string[] {
  const out: string[][] = [];
  let cur: string[] = [];
  for (const tk of t.match(TOKEN) || []) {
    if (cur.length && !CLOSE.includes(tk[0]) && measure(cur.join('') + tk, font) > w) { out.push(cur); cur = [tk]; } else cur.push(tk);
  }
  if (cur.length) out.push(cur);
  const lines = out.map(x => x.join(''));
  if (lines.length <= max) return lines;
  const last = out[max - 1].slice();
  while (last.length && measure(cutEnd(last.join('')) + '……', font) > w) last.pop();
  return [...lines.slice(0, max - 1), cutEnd(last.join('')) + '……'];
}

export function cardLayout(info: CardInfo, measure: Measure, pix?: Pix): Card {
  const ops: Op[] = [];
  const text = (x: number, y: number, t: string, font: string, c: string, role?: Role, align: 'left' | 'right' | 'center' = 'left') => {
    const w = measure(t, font);
    ops.push({ k: 'text', x, y, t, font, c, align, role, w });
    return w;
  };
  // 一段字：从 top 往下排，返回下一段的 top。基线放在行高里字的下沿附近
  const para = (top: number, t: string, font: string, size: number, lh: number, c: string, role: Role, max = 99, x = X0, w = CW) => {
    const ls = wrap(t, font, w, measure, max);
    ls.forEach((l, i) => text(x, top + i * lh + (lh - size) / 2 + size * 0.86, l, font, c, role));
    return top + ls.length * lh;
  };
  // ---- 索引签：人生档案 · No. ----
  const tabF = f(700, 26, SERIF), tabNoF = f(500, 24, MONO);
  const tabW = 36 + measure('人生档案', tabF) + 18 + measure('No. ' + info.no, tabNoF) + 36;
  ops.push({ k: 'rect', x: M, y: M, w: tabW, h: TAB_H, fill: INK.kraft });
  const tw = text(M + 36, M + 39, '人生档案', tabF, INK.kraftInk, 'tab');
  text(M + 36 + tw + 18, M + 38, 'No. ' + info.no, tabNoF, INK.kraftInk, 'tab');
  const top = M + TAB_H;
  const body = ops.length; // 档案页的底色要等量出高度再插到前面
  let y = top + 64;
  // ---- 名字（太长的缩小，给右上角的章留出地方）----
  const nameMax = CW - 230;
  let ns = 104;
  while (ns > 56 && measure(info.name, f(900, ns, SERIF)) > nameMax) ns -= 4;
  text(X0, y + ns * 0.9, info.name, f(900, ns, SERIF), INK.ink, 'name');
  y += ns + 36;
  // ---- 档案表：出生、离世 ----
  const kF = f(500, 24, SERIF), vF = f(500, 30, SANS), kw = 108;
  const row = (k: string, v: string, role: Role) => {
    if (!v) return;
    text(X0, y + 38, k, kF, INK.muted);
    const end = para(y + 12, v, vF, 30, 44, INK.ink, role, 2, X0 + kw, CW - kw);
    y = end + 14;
    ops.push({ k: 'rect', x: X0, y, w: CW, h: 2, fill: INK.hair });
    y += 2;
  };
  ops.push({ k: 'rect', x: X0, y, w: CW, h: 2, fill: INK.ink });
  y += 2;
  row('出生', info.born, 'born');
  row('离世', info.died, 'died');
  y += 44;
  // ---- 插画 ----
  if (pix) {
    const s = Math.floor(CW / pix.w), pw = pix.w * s, ph = pix.h * s, px = X0 + Math.round((CW - pw) / 2);
    ops.push({ k: 'rect', x: px - 10, y: y - 10, w: pw + 20, h: ph + 20, stroke: INK.rule, lw: 2 });
    ops.push({ k: 'pix', x: px, y, s, w: pix.w, h: pix.h, d: pix.d });
    y += ph + 52;
  }
  // ---- 离世那一句 ----
  y = para(y, info.scene, f(500, 38, SERIF), 38, 66, INK.ink, 'scene', 4) + 40;
  // ---- 编号的分节：一 生平 二 人生标签 三 岔路口 ----
  const NO = '一二三四';
  let no = 0;
  const sec = (title: string) => {
    const nf = f(900, 30, SERIF), hf = f(700, 30, SERIF);
    const nw = text(X0, y + 34, NO[no++], nf, INK.seal, 'sec');
    // 标题字距拉开一点（和页面上的 .sec h3 一样）
    let x = X0 + nw + 18;
    for (const ch of title) { const w = text(x, y + 34, ch, hf, INK.ink, 'sec'); x += w + 5; }
    y += 50;
    ops.push({ k: 'rect', x: X0, y, w: CW, h: 2, fill: INK.ink });
    y += 22;
  };
  if (info.moments.length) {
    sec('生平');
    for (const m of info.moments) y = para(y, m, f(500, 32, SERIF), 32, 54, INK.ink, 'moment', 3) + 12;
    y += 36;
  }
  if (info.tags.length) {
    sec('人生标签');
    // 一样高的格子；有「少见」「罕见」的，名字下面写一行小红字，没有的名字放在格子中间
    const tf = f(700, 32, SERIF), rf = f(700, 22, SANS), gap = 18, bh = info.tags.some(t => t.rare) ? 104 : 74;
    let x = X0;
    for (const t of info.tags) {
      const w = Math.max(measure(t.n, tf), t.rare ? measure(t.rare, rf) : 0) + 48;
      if (x > X0 && x + w > X1) { x = X0; y += bh + gap; }
      ops.push({ k: 'rect', x, y, w, h: bh, fill: t.r >= 3 ? INK.sealSoft : INK.card, stroke: t.r >= 3 ? INK.seal : t.r === 2 ? INK.kraft : INK.rule, lw: 2 });
      text(x + 24, y + (t.rare ? 48 : bh / 2 + 12), t.n, tf, INK.ink, 'tag');
      if (t.rare) text(x + 24, y + 84, t.rare, rf, INK.seal, 'tag');
      x += w + gap;
    }
    y += bh + 52;
  }
  const F = info.fork;
  if (F) {
    sec('岔路口');
    const aw = text(X0, y + 34, `${F.a}岁`, f(500, 26, MONO), INK.muted, 'fork');
    text(X0 + aw + 18, y + 35, F.title, f(700, 32, SERIF), INK.ink, 'fork');
    y += 56;
    // 「定」：和页面上的抉择一样盖一个小方章
    ops.push({ k: 'stamp', x: X0, y: y + 4, w: 38, h: 38, t: '定', font: f(700, 22, SERIF), c: INK.seal, rot: -6 * Math.PI / 180, role: 'fork' });
    y = para(y, F.pick, f(500, 30, SANS), 30, 46, INK.ink, 'fork', 2, X0 + 56, CW - 56) + 18;
    if (F.alt) {
      const lf = f(700, 24, SANS);
      const lw = text(X0 + 24, y + 30, '另一个你', lf, INK.seal, 'alt');
      // 几条路走出来一样、合成一条的，选项会写得很长：只占一行，放不下的截断
      const lbF = f(500, 24, SANS), lx = X0 + 24 + lw + 16;
      text(lx, y + 30, wrap(F.alt.label, lbF, X1 - lx, measure, 1)[0], lbF, INK.muted, 'alt');
      const t0 = y;
      y = para(y + 44, F.alt.t, f(500, 32, SERIF), 32, 54, INK.ink, 'alt', 4, X0 + 24, CW - 24);
      ops.push({ k: 'rect', x: X0, y: t0, w: 4, h: y - t0, fill: INK.kraft });
    }
    y += 40;
  }
  // ---- 底下一行：14亿分之1、档案号 ----
  y += 16;
  ops.push({ k: 'rect', x: X0, y, w: CW, h: 2, fill: INK.ink });
  y += 30;
  const bf = f(900, 40, SERIF);
  const bw = text(X0, y + 42, '14亿分之', bf, INK.ink, 'brand');
  const b1 = text(X0 + bw, y + 42, '1', bf, INK.seal, 'brand');
  if (info.day) {
    const df = f(700, 22, SERIF), t = `今日人生 ${info.day}`, w = measure(t, df) + 28;
    ops.push({ k: 'stamp', x: X0 + bw + b1 + 26, y: y + 6, w, h: 44, t, font: df, c: INK.seal, rot: -4 * Math.PI / 180, role: 'day' });
  }
  text(X1, y + 40, 'No. ' + info.no, f(600, 28, MONO), INK.muted, 'no', 'right');
  y += 60;
  const bottom = y + P - 16, H = bottom + M;
  // 档案页：纸、页面、顶上一条墨线；右上角「档案封存」的章最后盖
  ops.splice(body, 0, { k: 'rect', x: M, y: top, w: CARD_W - 2 * M, h: bottom - top, fill: INK.card }, { k: 'rect', x: M, y: top, w: CARD_W - 2 * M, h: 2, fill: INK.ink });
  ops.unshift({ k: 'rect', x: 0, y: 0, w: CARD_W, h: H, fill: INK.paper });
  ops.push({ k: 'seal', x: X1 - 74, y: top + 118, r: 76, lines: ['档案', '封存'], font: f(700, 34, SERIF), c: INK.seal, rot: -14 * Math.PI / 180, role: 'seal' });
  return { w: CARD_W, h: H, ops };
}

// ===== 画 =====
type Ctx = Pick<CanvasRenderingContext2D, 'fillStyle' | 'strokeStyle' | 'lineWidth' | 'font' | 'textAlign' | 'textBaseline' | 'globalAlpha' | 'fillRect' | 'strokeRect' | 'fillText' | 'beginPath' | 'arc' | 'stroke' | 'save' | 'restore' | 'translate' | 'rotate'>;
export function drawCard(g: Ctx, card: Card) {
  g.textBaseline = 'alphabetic';
  for (const o of card.ops) {
    if (o.k === 'rect') {
      if (o.fill) { g.fillStyle = o.fill; g.fillRect(o.x, o.y, o.w, o.h); }
      if (o.stroke) { g.strokeStyle = o.stroke; g.lineWidth = o.lw || 1; g.strokeRect(o.x, o.y, o.w, o.h); }
    } else if (o.k === 'text') {
      g.font = o.font; g.fillStyle = o.c; g.textAlign = o.align || 'left';
      g.fillText(o.t, o.x, o.y);
    } else if (o.k === 'pix') {
      o.d.forEach((c, i) => { if (c) { g.fillStyle = c; g.fillRect(o.x + (i % o.w) * o.s, o.y + Math.floor(i / o.w) * o.s, o.s, o.s); } });
    } else {
      // 印章：转一点角度，颜色淡一点，像真的盖上去的
      g.save(); g.globalAlpha = 0.88; g.translate(o.x + (o.k === 'stamp' ? o.w / 2 : 0), o.y + (o.k === 'stamp' ? o.h / 2 : 0)); g.rotate(o.rot);
      g.strokeStyle = o.c; g.fillStyle = o.c; g.font = o.font; g.textAlign = 'center';
      if (o.k === 'seal') {
        g.lineWidth = 6; g.beginPath(); g.arc(0, 0, o.r, 0, Math.PI * 2); g.stroke();
        g.lineWidth = 2; g.beginPath(); g.arc(0, 0, o.r - 10, 0, Math.PI * 2); g.stroke();
        o.lines.forEach((l, i) => g.fillText(l, 0, (i - (o.lines.length - 1) / 2) * 42 + 12));
      } else {
        g.lineWidth = 3; g.strokeRect(-o.w / 2, -o.h / 2, o.w, o.h);
        g.fillText(o.t, 0, 8);
      }
      g.restore();
    }
  }
}

/** 在浏览器里画出卡片，返回 PNG。字体先加载好（页面上已有的那几种），量字宽用 canvas 自己的 measureText */
export async function cardPng(info: CardInfo): Promise<Blob | null> {
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  if (!g) return null;
  const all = [info.no, info.name, info.born, info.died, info.scene, ...info.moments, ...info.tags.flatMap(t => [t.n, t.rare]), info.fork?.title, info.fork?.pick, info.fork?.alt?.label, info.fork?.alt?.t, '人生档案今日人生出生离世生平人生标签岔路口另一个你定14亿分之1档案封存一二三四No.'].join('');
  try { await Promise.all(CARD_FONTS.map(x => document.fonts?.load(x, all))); } catch { /* 字体没加载上就用系统字体 */ }
  const measure: Measure = (t, font) => { g.font = font; return g.measureText(t).width; };
  const card = cardLayout(info, measure, lifePix(info.sex, info.age));
  cv.width = card.w; cv.height = card.h;
  drawCard(g, card);
  return new Promise(res => cv.toBlob(b => res(b), 'image/png'));
}
