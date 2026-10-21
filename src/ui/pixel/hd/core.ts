// 高清像素画的底子（240×135，是旧画面 96×54 的 2.5 倍）：一块 32 位的像素缓冲，加上天空、云、日夜、季节、树、天气这些各个场景共用的部件。
// · 画面一直在动（云、水、人、车、窗灯），一天的光按真实时间慢慢转（DAY_SEC 一圈），不跟着游戏的月份跳；
// · 场景的布局（楼多高、树在哪）按这一局的 seed 定，同一局每次看到的是同一座城、同一个村；
// · 只用于界面，不碰引擎的随机数。
import type { Season } from '../kit';

export const W = 240, H = 135;
export const DAY_SEC = 120; // 白天 → 黄昏 → 夜里 → 天亮，一圈两分钟

export type RGB = [number, number, number];
export const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const mul = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** 有序抖点的阈值（0–1）：两种颜色之间的过渡按它交错 */
export const dith = (x: number, y: number) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
/** 确定性的伪随机，三个整数进、0–1 出 */
export const hash3 = (a: number, b: number, c: number) => { let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
/** 按种子出一串固定的随机数（场景布局用） */
export function seeded(seed: number) {
  let s = seed | 0;
  const r = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return { r, ri: (a: number, b: number) => a + Math.floor(r() * (b - a + 1)), pick: <T,>(a: T[]) => a[Math.floor(r() * a.length)] };
}

/** 像素缓冲。px 受环境光影响（夜里变暗变蓝）；glow 是自己会发光的（窗灯、路灯、车灯、天空） */
export class Buf {
  d = new Uint32Array(W * H);
  amb: RGB = [1, 1, 1];
  private set(x: number, y: number, r: number, g: number, b: number) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    this.d[y * W + x] = (255 << 24) | (clamp(b) << 16) | (clamp(g) << 8) | clamp(r);
  }
  px(x: number, y: number, c: RGB) { this.set(x, y, c[0] * this.amb[0], c[1] * this.amb[1], c[2] * this.amb[2]); }
  glow(x: number, y: number, c: RGB) { this.set(x, y, c[0], c[1], c[2]); }
  get(x: number, y: number): RGB { const v = this.d[Math.max(0, Math.min(H - 1, y | 0)) * W + Math.max(0, Math.min(W - 1, x | 0))]; return [v & 255, (v >> 8) & 255, (v >> 16) & 255]; }
  blend(x: number, y: number, c: RGB, k: number) { if (x < 0 || y < 0 || x >= W || y >= H) return; const o = this.get(x, y); this.set(x, y, o[0] + (c[0] - o[0]) * k, o[1] + (c[1] - o[1]) * k, o[2] + (c[2] - o[2]) * k); }
  rect(x: number, y: number, w: number, h: number, c: RGB, lit = false) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) lit ? this.glow(x + i, y + j, c) : this.px(x + i, y + j, c); }
  /** 画到 canvas 上（canvas 的尺寸就是 W×H，靠 CSS 放大） */
  paint(cv: HTMLCanvasElement) {
    if (cv.width !== W) cv.width = W;
    if (cv.height !== H) cv.height = H;
    const g = cv.getContext('2d');
    if (!g) return;
    const im = g.createImageData(W, H);
    new Uint32Array(im.data.buffer).set(this.d);
    g.putImageData(im, 0, 0);
  }
}
const clamp = (v: number) => Math.max(0, Math.min(255, v | 0));

// ===== 一天里的光，和季节 =====
export interface Light {
  top: RGB; hor: RGB; amb: RGB; haze: RGB; water: RGB; cHi: RGB; cMid: RGB; cLo: RGB; mtn: RGB;
  night: number; // 0 白天 … 1 深夜：窗灯、路灯按它亮
  dusk: number;  // 黄昏的程度：太阳落下去、天变橙
  p: number;     // 一天走到哪（0–1）
}
type Pal = Omit<Light, 'night' | 'dusk' | 'p'>;
const P = (o: Record<Exclude<keyof Pal, 'amb'>, string>, amb: RGB): Pal => ({ top: hex(o.top), hor: hex(o.hor), amb, haze: hex(o.haze), water: hex(o.water), cHi: hex(o.cHi), cMid: hex(o.cMid), cLo: hex(o.cLo), mtn: hex(o.mtn) });
const DAY = P({ top: '#3F86C4', hor: '#BFE3EC', haze: '#A9C9D6', water: '#4F8FAE', cHi: '#FFFFFF', cMid: '#E4EEF4', cLo: '#B5CAD9', mtn: '#7FA3B6' }, [1, 1, 1]);
const DUSK = P({ top: '#3A4B82', hor: '#F4A462', haze: '#C58C86', water: '#5A5A7E', cHi: '#FFD4A8', cMid: '#E89A88', cLo: '#8A6A8C', mtn: '#7A6688' }, [1, 0.8, 0.66]);
const NIGHT = P({ top: '#0A1430', hor: '#26365F', haze: '#2B3A60', water: '#16223E', cHi: '#56658C', cMid: '#3A4870', cLo: '#273458', mtn: '#1E2A4A' }, [0.34, 0.4, 0.62]);
// 冬天的白天偏灰白，夏天的白天更蓝
const WINTER_DAY = P({ top: '#7FA2BE', hor: '#DCE6EA', haze: '#C3CFD6', water: '#6E8EA2', cHi: '#FFFFFF', cMid: '#E6EAEE', cLo: '#BCC6D0', mtn: '#9AABB8' }, [1, 1, 1.02]);
const KEYS: [number, 'day' | 'dusk' | 'night'][] = [[0, 'day'], [0.42, 'day'], [0.55, 'dusk'], [0.66, 'night'], [0.9, 'night'], [0.96, 'dusk'], [1, 'day']];
export type Daytime = 'cycle' | 'day' | 'dusk' | 'night';
export function lightAt(tSec: number, season: Season, mode: Daytime = 'cycle'): Light {
  const p = mode === 'day' ? 0.2 : mode === 'dusk' ? 0.55 : mode === 'night' ? 0.78 : (tSec / DAY_SEC) % 1;
  const pal = { day: season === 'winter' ? WINTER_DAY : DAY, dusk: DUSK, night: NIGHT };
  for (let i = 0; i < KEYS.length - 1; i++) {
    const [a, ka] = KEYS[i], [b, kb] = KEYS[i + 1];
    if (p < a || p > b) continue;
    const k = b === a ? 0 : (p - a) / (b - a), A = pal[ka], B = pal[kb], o = {} as Pal;
    for (const key in A) (o as Record<string, RGB>)[key] = mix((A as Record<string, RGB>)[key], (B as Record<string, RGB>)[key], k);
    const nw = (ka === 'night' ? 1 - k : 0) + (kb === 'night' ? k : 0), dw = (ka === 'dusk' ? 1 - k : 0) + (kb === 'dusk' ? k : 0);
    return { ...o, night: Math.min(1, nw + dw * 0.35), dusk: dw, p };
  }
  return { ...pal.day, night: 0, dusk: 0, p };
}

// ===== 天空：渐变 + 抖点、星星、太阳、月亮、云、鸟 =====
export function sky(b: Buf, L: Light, t: number, hor: number, seed: number, fullMoon = false) {
  for (let y = 0; y < hor; y++) {
    const f = (y / hor) * 6, i = Math.floor(f), k = f - i;
    for (let x = 0; x < W; x++) b.glow(x, y, mix(L.top, L.hor, Math.min(1, (i + (dith(x, y) < k ? 1 : 0)) / 6)));
  }
  if (L.night > 0.3) for (let i = 0; i < 55; i++) {
    const x = Math.floor(hash3(seed, i, 1) * W), y = Math.floor(hash3(seed, i, 2) * hor * 0.7), tw = 0.5 + 0.5 * Math.sin(t * 2 + i * 1.7);
    if (tw * L.night > 0.45) b.glow(x, y, mix(L.top, [255, 250, 220], Math.min(1, tw * L.night)));
  }
  const sw = 1 - L.night * 0.9;
  if (sw > 0.15) {
    const sx = 46, sy = 22 + L.dusk * 52 + L.night * 30, c = mix([255, 244, 196], [255, 176, 96], L.dusk);
    for (let y = -17; y <= 17; y++) for (let x = -17; x <= 17; x++) {
      if (sy + y >= hor) continue;
      const d = Math.hypot(x, y);
      if (d <= 6) b.glow(sx + x, sy + y, d < 4 ? mix(c, [255, 255, 240], 0.6) : c);
      else if (d < 17 && dith(sx + x, sy + y) < (1 - (d - 6) / 11) * 0.55 * sw) b.blend(sx + x, sy + y, c, 0.35);
    }
  }
  if (L.night > 0.4) {
    // 中秋是满月，平时是月牙
    const mx = 190, my = 18, r = fullMoon ? 7 : 4.5;
    for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) {
      const d = Math.hypot(x, y), cut = fullMoon ? 99 : Math.hypot(x + 2.5, y - 1.5);
      if (d <= r && cut > 3.6) b.glow(mx + x, my + y, mix([60, 70, 110], fullMoon && (x + y) % 5 === 0 && d < r - 2 ? [228, 220, 190] : [246, 240, 214], L.night));
      else if (fullMoon && d < r + 4 && dith(mx + x, my + y) < (1 - (d - r) / 4) * 0.4) b.blend(mx + x, my + y, [246, 240, 214], 0.25);
    }
  }
}
export interface Cloud { x: number; y: number; v: number; parts: { dx: number; dy: number; r: number }[] }
export function makeClouds(seed: number, n: number, yMax: number): Cloud[] {
  const R = seeded(seed * 7 + 1), out: Cloud[] = [];
  for (let i = 0; i < n; i++) {
    const k = R.ri(3, 5), w = R.ri(12, 26), parts = [];
    for (let j = 0; j < k; j++) parts.push({ dx: Math.round((j / (k - 1) - 0.5) * w), dy: R.ri(-2, 1), r: R.ri(2, 5) });
    out.push({ x: R.ri(0, 300), y: R.ri(8, yMax), v: 0.5 + R.r() * 1.2, parts });
  }
  return out;
}
export function clouds(b: Buf, L: Light, t: number, cs: Cloud[]) {
  for (const cl of cs) {
    const cx = ((cl.x + t * cl.v) % 300) - 30;
    for (const p of cl.parts) for (let y = -p.r; y <= p.r; y++) for (let x = -p.r; x <= p.r; x++) {
      if (x * x + y * y > p.r * p.r) continue;
      const X = Math.round(cx + p.dx + x), Y = cl.y + p.dy + y;
      if (Y >= cl.y + 2) continue; // 云底是平的
      const k = (Y - (cl.y - 6)) / 8 + (dith(X, Y) - 0.5) * 0.35;
      b.glow(X, Y, k < 0.35 ? L.cHi : k < 0.8 ? L.cMid : L.cLo);
    }
  }
}
export function birds(b: Buf, L: Light, t: number, y0: number) {
  if (L.night > 0.6) return;
  const bx = ((t * 7) % (W + 60)) - 30, by = y0 + Math.sin(t * 0.3) * 5;
  for (let i = 0; i < 4; i++) {
    const x = Math.round(bx + i * 6 - (i % 2) * 3), y = Math.round(by + Math.abs(i - 1.5) * 2), f = Math.floor(t * 5 + i) % 2, c: RGB = [50, 55, 70];
    b.glow(x, y, c); b.glow(x - 1, y - f, c); b.glow(x + 1, y - f, c); b.glow(x - 2, y - 1 + f, c); b.glow(x + 2, y - 1 + f, c);
  }
}

// ===== 树：一团团的树冠，按季节换颜色；冬天光秃秃的枝丫上压着雪 =====
const LEAF: Record<Season, RGB[]> = {
  spring: ['#2E6A40', '#3F8A4E', '#5FAE5C', '#8ACB6E', '#B9E08A'].map(hex),
  summer: ['#1F4E33', '#2A6A40', '#3A8549', '#55A055', '#7FBE66'].map(hex),
  autumn: ['#7A3E1E', '#A85A24', '#D08A2E', '#E8B048', '#F2D27A'].map(hex),
  winter: ['#5A4A3E', '#6E5A4A', '#86705E', '#9C8774', '#B8A692'].map(hex),
};
export const leafOf = (s: Season) => LEAF[s];
export interface Tree { x: number; base: number; cy: number; r: number; parts: { dx: number; dy: number; r: number }[]; bloom: boolean }
export function makeTree(R: ReturnType<typeof seeded>, x: number, base: number, r: number): Tree {
  const parts = [];
  for (let i = 0; i < 6; i++) parts.push({ dx: R.ri(-r + 3, r - 3), dy: R.ri(-r + 4, 2), r: R.ri(Math.max(2, Math.round(r * 0.45)), Math.max(3, Math.round(r * 0.72))) });
  return { x, base, cy: base - r - 6, r, parts, bloom: R.r() < 0.4 };
}
export function tree(b: Buf, tr: Tree, season: Season, t: number) {
  const trunk = hex('#5A3E2B'), trunkL = hex('#6E4D34');
  for (let y = tr.cy; y < tr.base; y++) { b.px(tr.x, y, trunk); b.px(tr.x + 1, y, trunkL); if (y > tr.base - 4) b.px(tr.x - 1, y, trunk); }
  if (season === 'winter') {
    // 光秃的枝丫，枝头压着雪
    for (let k = 0; k < 7; k++) {
      const a = -Math.PI / 2 + (k - 3) * 0.42, len = tr.r * (0.7 + hash3(tr.x, k, 3) * 0.5);
      for (let s = 0; s < len; s++) { const x = Math.round(tr.x + Math.cos(a) * s), y = Math.round(tr.cy + 4 + Math.sin(a) * s); b.px(x, y, trunk); if (s > len - 2 || (s % 4 === 3)) b.px(x, y - 1, [236, 240, 244]); }
    }
    return;
  }
  const C = LEAF[season], sway = Math.round(Math.sin(t * 0.8 + tr.x) * 0.6);
  for (const p of tr.parts) {
    const cx = tr.x + p.dx + (p.dy < -2 ? sway : 0), cy = tr.cy + p.dy;
    for (let y = -p.r; y <= p.r; y++) for (let x = -p.r; x <= p.r; x++) {
      const d2 = x * x + y * y;
      if (d2 > p.r * p.r) continue;
      const lx = (-x - y) / (p.r * 1.6) + 0.5, edge = Math.sqrt(d2) / p.r;
      const k = lx * 0.75 - edge * 0.35 + (dith(cx + x, cy + y) - 0.5) * 0.5 + (hash3((cx + x) >> 1, (cy + y) >> 1, 4) - 0.5) * 0.4;
      const i = Math.max(0, Math.min(4, Math.round(k * 4 + 1)));
      // 春天有的树开花：粉白的点
      if (season === 'spring' && tr.bloom && hash3(cx + x, cy + y, 9) < 0.18) b.px(cx + x, cy + y, hash3(cx + x, cy + y, 8) < 0.5 ? [244, 196, 210] : [252, 236, 240]);
      else b.px(cx + x, cy + y, C[i]);
    }
  }
}

// ===== 天气、节日 =====
/** 冬天下雪：一片片往下飘 */
export function snow(b: Buf, t: number, n = 70) {
  for (let i = 0; i < n; i++) {
    const x = Math.floor((hash3(i, 1, 5) * W + Math.sin(t * 0.8 + i) * 4 + W) % W), y = Math.floor((hash3(i, 2, 5) * H + t * (6 + hash3(i, 3, 5) * 6)) % H);
    b.glow(x, y, [244, 246, 250]);
  }
}
/** 过年的烟花：夜里在天上一朵朵炸开 */
export function fireworks(b: Buf, L: Light, t: number, hor: number) {
  if (L.night < 0.5) return;
  const COL: RGB[] = [[255, 90, 80], [255, 210, 90], [120, 220, 255], [255, 130, 200], [170, 255, 140]];
  for (let k = 0; k < 3; k++) {
    const cyc = 2.6, ph = (t + k * 0.9) % cyc, n = Math.floor((t + k * 0.9) / cyc);
    const cx = 30 + Math.floor(hash3(n, k, 1) * (W - 60)), cy = 14 + Math.floor(hash3(n, k, 2) * (hor * 0.45)), c = COL[Math.floor(hash3(n, k, 3) * COL.length)];
    if (ph < 0.6) { const y = Math.round(hor - (hor - cy) * (ph / 0.6)); b.glow(cx, y, [255, 240, 200]); b.glow(cx, y + 1, [200, 150, 100]); continue; }
    const r = (ph - 0.6) * 9, fade = 1 - (ph - 0.6) / (cyc - 0.6);
    for (let a = 0; a < 16; a++) { const x = Math.round(cx + Math.cos(a / 16 * 6.283) * r), y = Math.round(cy + Math.sin(a / 16 * 6.283) * r + (ph - 0.6) * 2); if (fade > 0.1) b.blend(x, y, c, fade); }
  }
}
/** 灯笼：一个红色小灯笼，夜里自己发光 */
export function lantern(b: Buf, L: Light, x: number, y: number, t: number) {
  const sw = Math.round(Math.sin(t * 1.5 + x) * 0.5), on = L.night > 0.3, red: RGB = on ? [240, 70, 50] : [200, 46, 36];
  b.px(x + 1, y - 1, [80, 60, 40]);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) (on ? b.glow.bind(b) : b.px.bind(b))(x + i + (j > 0 && j < 3 ? sw : 0), y + j, j === 0 || j === 3 ? mul(red, 0.75) : red);
  b.px(x + 1, y + 4, [220, 180, 60]);
}
