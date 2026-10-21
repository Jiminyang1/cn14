// 城里的家：江边。对岸是一排楼（大城市有玻璃幕墙、电视塔，县城是矮一些的老小区，后面露出山），
// 江上有渡轮和渔船，倒影跟着水波晃；这边是江堤步道：树、路灯、长椅、来往的人、钓鱼的、烤红薯摊，傍晚有人跳广场舞。
import type { View } from '../world';
import { Buf, H, W, birds, clouds, dith, fireworks, hash3, hex, lantern, leafOf, makeClouds, makeTree, mix, mul, seeded, sky, snow, tree, type Cloud, type Light, type RGB, type Tree } from './core';
import { family } from './people';

const HOR = 86, WTOP = 92, WBOT = 110, WALK = 113, GRASS = 128;

interface Bld { x: number; w: number; h: number; kind: 'res' | 'glass' | 'old'; wall: RGB; roof: number; green: boolean; sign: boolean; seed: number }
interface Layout { clouds: Cloud[]; far: { x: number; w: number; h: number }[]; back: Bld[]; front: Bld[]; cars: { x: number; dir: number; v: number; c: RGB }[]; walkers: Walker[]; trees: Tree[]; bushes: { x: number; y: number; r: number }[]; tower: boolean; crane: number | null }
interface Walker { x: number; dir: number; v: number; y: number; shirt: RGB; pants: RGB; hair: RGB; kid?: boolean; arms?: boolean }

const WALLS = ['#E9DCC2', '#E2C7B6', '#EDE2B8', '#D8D5CE', '#E8D3C6', '#CFD9D6', '#F1E7D6'].map(hex);
const SHIRT = ['#C8473A', '#3D6FA8', '#F2F0EA', '#E0B040', '#4E8A62', '#8E5A9E', '#2E3440'].map(hex), PANTS = ['#2E3440', '#4A5A78', '#6B5A4A', '#2F3E58'].map(hex);
const cache = new Map<string, Layout>();
/** 这一局的城：按 seed 和城市大小定一次，之后每一帧都用它 */
function layout(seed: number, big: boolean): Layout {
  const key = seed + '|' + big;
  let L = cache.get(key);
  if (L) return L;
  const R = seeded(seed * 13 + (big ? 7 : 3));
  const row = (minH: number, maxH: number, gap: number, holes: number, glassK: number, oldK: number) => {
    const out: Bld[] = [];
    for (let x = -4; x < W + 4;) {
      if (R.r() < holes) { x += R.ri(8, 16); continue; } // 留空当：远山、电视塔从这里露出来
      const q = R.r(), kind: Bld['kind'] = q < glassK ? 'glass' : q < glassK + oldK ? 'old' : 'res';
      const w = kind === 'glass' ? R.ri(11, 16) : kind === 'old' ? R.ri(12, 19) : R.ri(13, 22);
      const h = kind === 'glass' ? R.ri(maxH - 6, maxH + 12) : kind === 'old' ? R.ri(minH - 4, minH + 4) : R.ri(minH, maxH);
      out.push({ x, w, h, kind, wall: kind === 'old' ? hex(R.pick(['#B4705A', '#A9624F', '#C08A6A'])) : kind === 'glass' ? hex(R.pick(['#7EA9C8', '#8DB3C2', '#6F95B8'])) : R.pick(WALLS), roof: R.r(), green: R.r() < 0.45, sign: R.r() < 0.3, seed: R.ri(1, 1e6) });
      x += w + R.ri(0, gap);
    }
    return out;
  };
  const far = [];
  for (let x = -3; x < W;) { const w = R.ri(5, 10); far.push({ x, w, h: R.ri(big ? 8 : 4, big ? 26 : 12) }); x += w + R.ri(0, 2); }
  const cars = [];
  for (let i = 0; i < 7; i++) cars.push({ x: R.ri(0, W), dir: i % 2 ? 1 : -1, v: 10 + R.r() * 12, c: hex(R.pick(['#C8473A', '#F2F0EA', '#2E3440', '#3D6FA8', '#E0B040', '#7A8088'])) });
  const walkers: Walker[] = [];
  for (let i = 0; i < 7; i++) walkers.push({ x: R.ri(0, W), dir: R.r() < 0.5 ? 1 : -1, v: 4 + R.r() * 5, y: R.ri(117, 121), shirt: R.pick(SHIRT), pants: R.pick(PANTS), hair: hex(R.pick(['#1E1A18', '#2C2420', '#D8D4CC'])), kid: R.r() < 0.2 });
  const trees = [10, 70, 166, 230].map(x => makeTree(R, x, 120, R.ri(9, 12)));
  const bushes = [];
  for (let x = -5; x < W + 5; x += R.ri(6, 11)) bushes.push({ x, r: R.ri(4, 7), y: R.ri(130, 134) });
  L = {
    clouds: makeClouds(seed, 6, 44), far, cars, walkers, trees, bushes, tower: big,
    back: big ? row(26, 44, 3, 0.2, 0.3, 0.1) : row(16, 28, 4, 0.25, 0.05, 0.25),
    front: big ? row(16, 30, 2, 0, 0.12, 0.15) : row(12, 22, 2, 0.05, 0, 0.35),
    crane: R.r() < (big ? 0.8 : 0.5) ? R.ri(60, 110) : null,
  };
  cache.set(key, L);
  return L;
}

function mountains(b: Buf, L: Light, tall: boolean) {
  for (let x = 0; x < W; x++) {
    const h1 = (tall ? 58 : 66) + Math.sin(x * 0.045) * 5 + Math.sin(x * 0.14 + 1) * 2, h2 = (tall ? 66 : 72) + Math.sin(x * 0.065 + 2) * 4 + Math.sin(x * 0.2) * 1.5;
    for (let y = Math.round(h1); y < HOR; y++) b.glow(x, y, mix(L.mtn, L.hor, 0.45));
    for (let y = Math.round(h2); y < HOR; y++) b.glow(x, y, mix(L.mtn, L.hor, 0.2));
  }
}
function farCity(b: Buf, L: Light, t: number, lay: Layout) {
  const c = mix(hex('#9FB4C2'), L.haze, 0.6);
  for (const f of lay.far) {
    b.rect(f.x, HOR - f.h - 3, f.w, f.h + 3, mix(c, L.hor, 0.15), true);
    if (L.night > 0.4) for (let y = HOR - f.h; y < HOR - 2; y += 3) for (let x = f.x + 1; x < f.x + f.w - 1; x += 2) if (hash3(x, y, 7) < 0.22 * L.night) b.glow(x, y, mix(c, [255, 214, 140], 0.7));
  }
  if (!lay.tower) return;
  // 电视塔
  const tx = 178, tc = mix(hex('#C9C2BC'), L.haze, 0.35), red = mix(hex('#C8574E'), L.haze, 0.3);
  b.rect(tx, 26, 2, HOR - 26, tc, true); b.rect(tx - 1, 52, 4, HOR - 52, tc, true);
  for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) if (x * x + y * y <= 25) b.glow(tx + 1 + x, 62 + y, x < -2 ? mix(red, [255, 255, 255], 0.15) : red);
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (x * x + y * y <= 9) b.glow(tx + 1 + x, 41 + y, red);
  b.rect(tx, 14, 1, 12, tc, true);
  if (L.night > 0.3 && Math.floor(t * 1.5) % 2) b.glow(tx, 13, [255, 80, 70]);
}
function building(b: Buf, o: Bld, L: Light, t: number, hz: number, season: string) {
  const top = HOR - o.h, wall = mix(o.wall, L.haze, hz), dark = mul(wall, 0.78), lite = mix(wall, [255, 255, 255], 0.18);
  const lit = (x: number, y: number, k: number) => L.night > 0.25 && hash3(x, y, o.seed + Math.floor(t / 4 + hash3(x, y, 3) * 9)) < k * L.night;
  const LAMP = mix([255, 214, 140], [255, 240, 200], hash3(o.seed, 1, 1));
  const snowy = season === 'winter';
  for (let y = top; y < HOR; y++) for (let x = o.x; x < o.x + o.w; x++) b.px(x, y, x >= o.x + o.w - 2 ? dark : x === o.x ? lite : wall);
  if (o.kind === 'glass') {
    for (let y = top + 2; y < HOR; y++) for (let x = o.x + 1; x < o.x + o.w - 2; x++) {
      if ((x - o.x) % 3 === 0) b.px(x, y, mul(wall, 0.86));
      else if (((x - o.x) + (y - top) * 0.6) % 12 < 2.5) b.px(x, y, mix(wall, [255, 255, 255], 0.35));
      if ((y - top) % 3 === 1 && (x - o.x) % 3 && lit(x, y, 0.5)) b.glow(x, y, mix(LAMP, [200, 230, 255], 0.5));
    }
    b.rect(o.x + 2, top - 2, o.w - 5, 2, snowy ? [236, 240, 244] : mul(wall, 0.7));
    b.rect(o.x + (o.w >> 1), top - 7, 1, 5, mul(wall, 0.6));
    if (L.night > 0.3 && Math.floor(t + o.seed) % 2) b.glow(o.x + (o.w >> 1), top - 8, [255, 70, 60]);
    return;
  }
  const fh = o.kind === 'old' ? 4 : 4;
  for (let y = top + 3; y < HOR - 2; y += fh) {
    for (let x = o.x + 2; x < o.x + o.w - 3; x += 3) {
      const on = lit(x, y, o.kind === 'old' ? 0.55 : 0.45);
      if (on) b.rect(x, y, 2, 2, LAMP, true); else b.rect(x, y, 2, 2, mix(hex('#5E7389'), wall, 0.15));
      if (o.kind === 'res' && hz < 0.2) {
        const h = hash3(x, y, o.seed);
        if (h < 0.16) b.px(x + 2, y, [238, 238, 234]); // 空调外机
        else if (h < 0.26) b.px(x, y + 2, leafOf('summer')[3]); // 阳台上的花
        else if (h < 0.33) b.px(x - 1, y + 1, hex(['#C8473A', '#3D6FA8', '#E0B040'][Math.floor(h * 100) % 3])); // 晾的衣服
      }
    }
  }
  if (snowy) b.rect(o.x, top - 1, o.w, 1, [236, 240, 244]);
  else if (o.green) for (let x = o.x + 1; x < o.x + o.w - 1; x++) { b.px(x, top - 1, leafOf('summer')[2 + (x & 1)]); if (hash3(x, top, 5) < 0.4) b.px(x, top - 2, leafOf('summer')[3]); }
  if (o.roof < 0.5) { b.rect(o.x + 2, top - 3, 4, 3, hex('#9AA1A6')); if (snowy) b.rect(o.x + 2, top - 4, 4, 1, [236, 240, 244]); }
  if (o.roof > 0.7) b.rect(o.x + o.w - 5, top - 6, 1, 6, hex('#6E747A'));
  // 楼上的红招牌，夜里亮
  if (o.sign && o.kind !== 'old' && hz < 0.2) {
    const sx = o.x + 2, sy = top + 4, on = L.night > 0.3;
    b.rect(sx, sy, 2, 7, hex('#C23B2E'), on);
    for (let j = 0; j < 3; j++) on ? b.glow(sx, sy + 1 + j * 2, [255, 240, 200]) : b.px(sx, sy + 1 + j * 2, [250, 240, 220]);
  }
}
function crane(b: Buf, L: Light, t: number, x0: number) {
  const top = 34, c = hex('#E2A33A'), d = hex('#B57A26');
  for (let y = top; y < HOR - 22; y++) { b.px(x0, y, c); b.px(x0 + 2, y, c); if ((y + x0) % 3 === 0) b.px(x0 + 1, y, d); }
  for (let x = x0 - 14; x < x0 + 34; x++) { b.px(x, top, c); if (x % 3 === 0) b.px(x, top + 1, d); }
  b.rect(x0 - 14, top + 1, 4, 2, hex('#7D848A'));
  b.rect(x0, top - 4, 3, 4, c);
  const tr = x0 + 8 + Math.round((Math.sin(t * 0.25) * 0.5 + 0.5) * 22), hl = 8 + Math.round((Math.sin(t * 0.4) * 0.5 + 0.5) * 14);
  for (let y = top + 1; y < top + hl; y++) b.px(tr, y, hex('#3A3F45'));
  b.rect(tr - 1, top + hl, 3, 1, hex('#3A3F45'));
  if (L.night > 0.3) b.glow(x0 + 1, top - 5, Math.floor(t * 2) % 2 ? [255, 70, 60] : [120, 30, 30]);
}
function road(b: Buf, L: Light, t: number, lay: Layout) {
  b.rect(0, HOR, W, 3, hex('#5C6066'));
  for (let x = 0; x < W; x += 7) b.px(x + ((t * 5) | 0) % 7, HOR + 1, hex('#B8B4A8'));
  for (const c of lay.cars) {
    const x = ((c.x + c.dir * t * c.v) % (W + 16) + W + 16) % (W + 16) - 8, y = c.dir > 0 ? HOR : HOR + 1;
    b.rect(x, y - 1, 5, 2, c.c); b.rect(x + 1, y - 2, 3, 1, mix(c.c, [255, 255, 255], 0.2));
    if (L.night > 0.3) { b.glow(c.dir > 0 ? x + 5 : x - 1, y, [255, 240, 190]); b.glow(c.dir > 0 ? x - 1 : x + 5, y, [230, 60, 50]); }
  }
  for (let y = HOR + 3; y < WTOP; y++) for (let x = 0; x < W; x++) b.px(x, y, (x + y * 3) % 8 === 0 ? hex('#8A8578') : hex('#A8A294'));
}
function river(b: Buf, L: Light, t: number) {
  for (let y = WTOP; y < WBOT; y++) {
    const d = y - WTOP, sy = WTOP - 1 - Math.round(d * 1.15);
    for (let x = 0; x < W; x++) {
      const off = Math.round(Math.sin(d * 0.9 + t * 2.2 + x * 0.05) * (0.6 + d / 10));
      b.glow(x, y, mix(mul(b.get(x + off, sy), 0.92), L.water, Math.min(0.9, 0.42 + d * 0.022)));
    }
    for (let x = 0; x < W; x += 3) {
      const h = hash3(Math.floor(x / 5), y, Math.floor(t * 2.5 + x * 0.01));
      if (h < 0.06) { const n = 2 + (h * 60 | 0) % 2; for (let i = 0; i < n; i++) b.blend(x + i, y, mix(L.hor, [255, 255, 255], 0.5), 0.55); }
    }
  }
  const sw = 1 - L.night * 0.9;
  if (sw > 0.2) for (let y = WTOP; y < WBOT; y++) for (let x = 36; x < 57; x++) if (hash3(x, y, Math.floor(t * 4)) < 0.16 * sw * (1 - Math.abs(x - 46) / 11)) b.glow(x, y, mix([255, 238, 190], [255, 170, 90], L.dusk));
}
function boats(b: Buf, L: Light, t: number) {
  const fx = ((t * 3.5) % (W + 50)) - 34, fy = 98;
  b.rect(fx, fy, 18, 2, hex('#F2F0EA')); b.rect(fx + 1, fy + 2, 16, 2, hex('#C8473A')); b.rect(fx + 4, fy - 3, 10, 3, hex('#E8E4DA'));
  for (let i = 0; i < 3; i++) L.night > 0.3 ? b.rect(fx + 5 + i * 3, fy - 2, 2, 1, [255, 220, 150], true) : b.rect(fx + 5 + i * 3, fy - 2, 2, 1, hex('#5E7389'));
  b.rect(fx + 12, fy - 6, 2, 3, hex('#C8473A'));
  for (let i = 1; i < 11; i++) if (hash3(i, Math.floor(t * 3), 9) < 0.6) b.blend(fx - i * 1.5, fy + 3 + (i % 2), [235, 245, 250], 0.5);
  const bx = W - ((t * 2) % (W + 30)), by = 105;
  b.rect(bx, by, 7, 2, hex('#7A5236')); b.rect(bx + 2, by - 2, 3, 2, hex('#4E8A62'));
  if (L.night > 0.3) b.glow(bx + 3, by - 3, [255, 200, 120]);
}
function lamp(b: Buf, L: Light, x: number, lanterns: boolean, t: number) {
  const c = hex('#4A4F55');
  for (let y = 99; y < 121; y++) b.px(x, y, c);
  b.rect(x - 2, 97, 5, 2, c);
  const on = L.night > 0.3;
  on ? b.rect(x - 1, 99, 3, 1, [255, 228, 160], true) : b.rect(x - 1, 99, 3, 1, hex('#E8E4DA'));
  if (on) for (let y = 100; y < 124; y++) for (let x2 = -7; x2 <= 7; x2++) { const k = (1 - Math.abs(x2) / 8) * (1 - (y - 100) / 25) * 0.9 * L.night; if (dith(x + x2, y) < k) b.blend(x + x2, y, [255, 214, 140], 0.45); }
  if (lanterns) { lantern(b, L, x - 4, 101, t); lantern(b, L, x + 2, 101, t); }
}
/** 步道上的小人（7 格高），和前景的家里人不是一个比例：离得远 */
function walker(b: Buf, x: number, y: number, p: Walker, t: number, sit = false) {
  const f = Math.floor(t * 4 + x) % 2, skin: RGB = [232, 190, 160];
  x = Math.round(x);
  if (p.kid) y += 2;
  b.px(x, y - 7, p.hair); b.px(x + 1, y - 7, p.hair); b.px(x, y - 6, skin); b.px(x + 1, y - 6, skin);
  b.rect(x - (p.arms ? 1 : 0), y - 5, 2 + (p.arms ? 2 : 0), 2, p.shirt);
  if (p.arms) { b.px(x - 1, y - 6 - f, skin); b.px(x + 2, y - 6 - (1 - f), skin); }
  if (sit) { b.rect(x, y - 3, 3, 1, p.pants); return; }
  b.rect(x, y - 3, 2, 2, p.pants);
  if (f) { b.px(x - 1, y - 1, p.pants); b.px(x + 2, y - 1, p.pants); } else { b.px(x, y - 1, p.pants); b.px(x + 1, y - 1, p.pants); }
}
function bank(b: Buf, v: View) {
  const snowy = v.season === 'winter';
  for (let x = 0; x < W; x++) { b.px(x, WBOT, hex('#D8D4CA')); b.px(x, WBOT + 1, hex('#9C978C')); if (x % 5 === 0) b.rect(x, WBOT + 2, 1, 2, hex('#B4AFA4')); }
  for (let y = WALK; y < GRASS - 2; y++) for (let x = 0; x < W; x++) b.px(x, y, snowy && hash3(x, y, 6) < 0.55 ? [232, 236, 240] : ((x + (y >> 1) * 5) % 10 === 0 || y % 4 === 0) ? hex('#BDB6A8') : hex('#CFC8B9'));
  b.rect(0, GRASS - 2, W, 2, hex('#A8A090'));
  const g = leafOf(v.season === 'autumn' ? 'summer' : v.season);
  for (let y = GRASS; y < H; y++) for (let x = 0; x < W; x++) b.px(x, y, snowy ? (hash3(x, y, 2) < 0.15 ? [208, 214, 222] : [236, 240, 244]) : hash3(x, y, 2) < 0.12 ? g[1] : g[2]);
}
function life(b: Buf, L: Light, t: number, lay: Layout, v: View) {
  // 长椅上的老两口
  b.rect(44, 118, 8, 1, hex('#8A5A3A')); b.rect(44, 116, 8, 1, hex('#8A5A3A')); b.px(45, 119, hex('#4A4F55')); b.px(50, 119, hex('#4A4F55'));
  walker(b, 46, 119, { shirt: hex('#8E5A9E'), pants: hex('#2E3440'), hair: hex('#D8D4CC') } as Walker, 0, true);
  walker(b, 49, 119, { shirt: hex('#4A5A78'), pants: hex('#2E3440'), hair: hex('#D8D4CC') } as Walker, 0, true);
  // 钓鱼的
  const fx = 132;
  walker(b, fx, 116, { shirt: hex('#4E6E58'), pants: hex('#3A3F45'), hair: hex('#1E1A18') } as Walker, 0, true);
  for (let i = 0; i < 12; i++) b.px(fx + 2 + i, 109 - Math.round(i * 0.55), hex('#3A3F45'));
  const fl = Math.round(Math.sin(t * 3) * 0.6);
  for (let y = 103; y < 107 + fl; y++) if (y % 2) b.px(fx + 14, y, hex('#9A9890'));
  b.glow(fx + 14, 107 + fl, [230, 70, 60]);
  // 傍晚以后有人跳广场舞
  if (L.dusk + L.night > 0.4 && v.season !== 'winter') {
    const SH = ['#D23C5A', '#E86A9A', '#C8473A', '#8E5A9E', '#E86A9A', '#D23C5A'].map(hex);
    for (let i = 0; i < 6; i++) walker(b, 190 + (i % 3) * 5 + (i > 2 ? 2 : 0), 119 + (i > 2 ? 3 : 0), { shirt: SH[i], pants: hex('#2E3440'), hair: hex('#1E1A18'), arms: true } as Walker, t + i * 0.5);
    b.rect(207, 118, 2, 2, hex('#2E3440')); if (Math.floor(t * 4) % 2) b.glow(208, 118, [120, 230, 120]);
  }
  // 烤红薯摊（秋冬）或者卖冰棍的（春夏）
  const cx = 214, cold = v.season === 'autumn' || v.season === 'winter';
  b.rect(cx, 115, 7, 4, hex(cold ? '#7A5236' : '#3D6FA8')); b.px(cx + 1, 119, [30, 30, 30]); b.px(cx + 5, 119, [30, 30, 30]);
  for (let i = 0; i < 11; i++) b.px(cx - 2 + i, 109 + (Math.abs(i - 5) * 0.3 | 0), i % 4 < 2 ? hex('#C8473A') : hex('#F2F0EA'));
  b.rect(cx + 3, 110, 1, 5, hex('#4A4F55'));
  if (cold) for (let i = 0; i < 4; i++) { const sy = 114 - ((t * 5 + i * 4) % 14); b.blend(cx + 2 + Math.round(Math.sin(t * 2 + i)), sy, [240, 240, 240], 0.35 * (1 - (114 - sy) / 14)); }
  // 来往的人、骑车的
  for (const w of lay.walkers) walker(b, ((w.x + w.dir * t * w.v) % (W + 16) + W + 16) % (W + 16) - 8, w.y, w, t);
  const bx = ((t * 15) % (W + 24)) - 12;
  for (const wx of [bx, bx + 5]) { b.px(wx - 1, 123, [40, 40, 40]); b.px(wx + 1, 123, [40, 40, 40]); b.px(wx, 122, [40, 40, 40]); b.px(wx, 124, [40, 40, 40]); }
  b.rect(bx, 121, 5, 1, hex('#3EA0D8'));
  walker(b, bx + 2, 121, { shirt: hex('#F2F0EA'), pants: hex('#2E3440'), hair: hex('#1E1A18') } as Walker, 0, true);
}
function brush(b: Buf, lay: Layout, v: View) {
  const g = leafOf(v.season === 'winter' ? 'winter' : v.season === 'autumn' ? 'summer' : v.season);
  for (const o of lay.bushes) for (let y = -o.r; y <= o.r; y++) for (let x = -o.r; x <= o.r; x++) {
    if (x * x + y * y > o.r * o.r) continue;
    const k = (-x - y) / (o.r * 2) + 0.5 + (dith(o.x + x, o.y + y) - 0.5) * 0.5;
    b.px(o.x + x, o.y + y, v.season === 'winter' && y < -o.r + 2 ? [236, 240, 244] : g[Math.max(0, Math.min(3, Math.round(k * 3)))]);
  }
}

/** 画一帧。t 是秒（连续），beat 是旧画面的节拍（家里人的动作用） */
export function drawCity(b: Buf, v: View, L: Light, t: number, beat: number) {
  const lay = layout(v.seed, v.big), fest = v.festival === 'spring' || v.festival === 'midautumn' || v.props.wedding;
  b.amb = [1, 1, 1];
  sky(b, L, t, HOR, v.seed, v.festival === 'midautumn');
  if (v.festival === 'spring') fireworks(b, L, t, HOR);
  clouds(b, L, t, lay.clouds); birds(b, L, t, 30);
  mountains(b, L, !lay.tower);
  farCity(b, L, t, lay);
  b.amb = L.amb;
  for (const o of lay.back) building(b, o, L, t, 0.32, v.season);
  if (lay.crane != null) crane(b, L, t, lay.crane);
  for (const o of lay.front) building(b, o, L, t, 0, v.season);
  road(b, L, t, lay); river(b, L, t); boats(b, L, t); bank(b, v);
  for (const x of [32, 100, 156, 202]) lamp(b, L, x, fest, t);
  for (const tr of lay.trees) tree(b, tr, v.season, t);
  life(b, L, t, lay, v);
  brush(b, lay, v);
  family(b, v, 129, 120, beat);
  if (v.season === 'winter') snow(b, t);
}
