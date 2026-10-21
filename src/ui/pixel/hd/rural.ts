// 农村的家：远山、梯田、坡上的村子，一条村道，门前的池塘和大树，自家的院子和房子（老砖房或者贴瓷砖的两层小楼）。
// 四季不一样：春天油菜花、夏天稻子和晾的衣服、秋天晒谷子挂玉米、冬天下雪码白菜；过年贴春联挂灯笼放烟花。
import type { View } from '../world';
import { Buf, H, W, birds, clouds, dith, fireworks, hash3, hex, lantern, leafOf, makeClouds, makeTree, mix, mul, seeded, sky, snow, tree, type Cloud, type Light, type RGB, type Tree } from './core';
import { family } from './people';

const HOR = 62, ROAD = 92, YARD = 110;
const SNOW: RGB = [236, 240, 244];

interface Layout { clouds: Cloud[]; huts: { x: number; y: number; w: number; h: number; white: boolean }[]; tree: Tree; tree2: Tree; villa: boolean; poles: number[] }
const cache = new Map<number, Layout>();
function layout(seed: number): Layout {
  let L = cache.get(seed);
  if (L) return L;
  const R = seeded(seed * 17 + 5);
  const huts = [];
  for (let i = 0; i < 7; i++) { const x = R.ri(0, 230); huts.push({ x, y: 66 + R.ri(-4, 6) - Math.round(Math.sin(x * 0.03) * 3), w: R.ri(7, 11), h: R.ri(4, 6), white: R.r() < 0.7 }); }
  huts.sort((a, b) => a.y - b.y);
  L = { clouds: makeClouds(seed, 5, 30), huts, tree: makeTree(R, 92, 114, 15), tree2: makeTree(R, 226, 108, 10), villa: R.r() < 0.55, poles: [18, 78, 138, 198] };
  cache.set(seed, L);
  return L;
}

function hills(b: Buf, L: Light, v: View) {
  const s = v.season, snowy = s === 'winter';
  // 远山两层，蓝灰；山顶的雪跟着天色暗下去
  const cap = (k: number): RGB => { const c = mix(SNOW, L.hor, k); return [c[0] * L.amb[0], c[1] * L.amb[1], c[2] * L.amb[2]]; };
  for (let x = 0; x < W; x++) {
    const h1 = 34 + Math.sin(x * 0.03) * 7 + Math.sin(x * 0.09 + 1) * 3, h2 = 44 + Math.sin(x * 0.045 + 2) * 6 + Math.sin(x * 0.13) * 2;
    for (let y = Math.round(h1); y < HOR + 10; y++) b.glow(x, y, snowy && y < h1 + 3 ? cap(0.3) : mix(L.mtn, L.hor, 0.45));
    for (let y = Math.round(h2); y < HOR + 10; y++) b.glow(x, y, snowy && y < h2 + 2 ? cap(0.2) : mix(L.mtn, L.hor, 0.2));
  }
  b.amb = L.amb;
  // 近处的山坡：梯田一层层
  const G: Record<string, string[]> = { spring: ['#6FA84E', '#8BC05C'], summer: ['#4F8A3E', '#66A04A'], autumn: ['#B89A48', '#CDB25A'], winter: ['#D6DCE0', '#E8ECEF'] }, g = G[s].map(hex);
  for (let x = 0; x < W; x++) {
    const top = Math.round(58 + Math.sin(x * 0.025 + 0.5) * 6 + Math.sin(x * 0.08) * 2);
    for (let y = top; y < 80; y++) b.px(x, y, (y - top) % 4 === 0 ? mul(g[0], 0.82) : g[((y - top) >> 2) % 2]);
  }
}
function village(b: Buf, L: Light, t: number, lay: Layout, v: View) {
  for (const h of lay.huts) {
    const wall = h.white ? hex('#E8E4DA') : hex('#B4705A'), roof = hex('#5B5E66');
    b.rect(h.x, h.y - h.h, h.w, h.h, wall);
    b.rect(h.x - 1, h.y - h.h - 2, h.w + 2, 2, v.season === 'winter' ? SNOW : roof);
    for (let x = h.x + 1; x < h.x + h.w - 1; x += 3) { const on = L.night > 0.3 && hash3(x, h.y, 2) < 0.6; on ? b.glow(x, h.y - h.h + 1, [255, 214, 140]) : b.px(x, h.y - h.h + 1, hex('#5E7389')); }
    // 炊烟（傍晚做饭的时候多）
    if (hash3(h.x, 1, 1) < 0.5 + L.dusk * 0.5) for (let i = 0; i < 5; i++) { const sy = h.y - h.h - 3 - ((t * 3 + i * 3) % 14); b.blend(h.x + 2 + Math.round(Math.sin(t + i) * 1.2), sy, [228, 228, 232], 0.35 * (1 - (h.y - h.h - 3 - sy) / 14)); }
  }
}
function fields(b: Buf, L: Light, t: number, v: View) {
  const s = v.season;
  for (let y = 78; y < ROAD; y++) for (let x = 0; x < W; x++) {
    const plot = Math.floor((x + (y - 78) * 1.6) / 34) % 3, row = (y + plot) % 2;
    let c: RGB;
    if (s === 'spring') c = plot === 1 ? (row ? hex('#F2D23A') : hex('#E0B830')) : row ? hex('#7DB650') : hex('#6AA244'); // 油菜花和麦苗
    else if (s === 'summer') c = row ? hex('#5C9A44') : hex('#4A8838'); // 稻子
    else if (s === 'autumn') c = plot === 2 ? (row ? hex('#9A7A4A') : hex('#8A6A3E')) : row ? hex('#E0B848') : hex('#D2A63A'); // 金黄的稻子，割了的地
    else c = (y + plot) % 3 === 0 && hash3(x >> 2, y, 1) < 0.6 ? hex('#A08A70') : SNOW; // 雪盖住的田，露出几道垄
    if (Math.floor((x + (y - 78) * 1.6)) % 34 === 0) c = hex('#A38A62'); // 田埂
    if (s === 'summer' || s === 'spring') { const w = Math.sin(t * 1.5 + x * 0.15 - y * 0.3); if (w > 0.85 && row) c = mix(c, [255, 255, 255], 0.15); } // 风吹过
    b.px(x, y, c);
  }
  // 电线杆和电线
  for (const x of [18, 78, 138, 198]) { for (let y = 66; y < 86; y++) b.px(x, y, hex('#6E5A4A')); b.rect(x - 2, 67, 5, 1, hex('#6E5A4A')); }
  for (let x = 18; x < 198; x++) { const k = ((x - 18) % 60) / 60, sag = Math.round(Math.sin(k * Math.PI) * 3); b.px(x, 67 + sag, hex('#3A3F45')); }
  // 电线上停着几只麻雀
  if (L.night < 0.5) for (const x of [40, 46, 104]) { const sag = Math.round(Math.sin(((x - 18) % 60) / 60 * Math.PI) * 3), hop = (Math.floor(t * 2 + x) % 7 === 0) ? 1 : 0; b.px(x, 66 + sag - hop, hex('#5A4636')); b.px(x + 1, 66 + sag - hop, hex('#7A5E46')); }
}
function road(b: Buf, L: Light, t: number) {
  b.rect(0, ROAD, W, 4, hex('#B0AA9C'));
  for (let x = 0; x < W; x++) if (hash3(x, 1, 3) < 0.2) b.px(x, ROAD + 1 + (x % 3), hex('#9C968A'));
  b.rect(0, ROAD + 4, W, 1, hex('#8A8476'));
  // 三轮车，来来回回
  const x = ((t * 9) % (W + 30)) - 15;
  b.rect(x, ROAD - 2, 8, 3, hex('#3D6FA8')); b.rect(x + 8, ROAD - 3, 3, 3, hex('#C8473A')); b.px(x + 1, ROAD + 1, [30, 30, 30]); b.px(x + 6, ROAD + 1, [30, 30, 30]); b.px(x + 9, ROAD + 1, [30, 30, 30]);
  b.px(x + 9, ROAD - 5, hex('#1E1A18')); b.px(x + 9, ROAD - 4, [232, 190, 160]);
  if (L.night > 0.3) b.glow(x + 11, ROAD - 2, [255, 240, 190]);
}
function pond(b: Buf, L: Light, t: number, v: View) {
  const x0 = 0, x1 = 66, y0 = 100, y1 = 116;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const edge = Math.abs((x - 33) / 34) ** 2 + Math.abs((y - 108) / 9) ** 2;
    if (edge > 1) continue;
    if (v.season === 'winter') { b.px(x, y, hash3(x, y, 4) < 0.2 ? hex('#C8D4DC') : hex('#DCE4EA')); continue; } // 结冰
    const sy = y0 - 1 - (y - y0) * 2, off = Math.round(Math.sin(y * 0.8 + t * 2) * 0.8);
    b.glow(x, y, mix(mul(b.get(x + off, Math.max(0, sy)), 0.9), L.water, 0.5));
    if (hash3(Math.floor(x / 4), y, Math.floor(t * 2)) < 0.05) b.blend(x, y, mix(L.hor, [255, 255, 255], 0.5), 0.5);
  }
  if (v.season === 'winter') return;
  // 鸭子游来游去
  for (let k = 0; k < 3; k++) {
    const x = 14 + k * 12 + Math.round(Math.sin(t * 0.5 + k * 2) * 8), y = 104 + k * 3;
    b.rect(x, y, 4, 2, k ? [244, 240, 230] : [120, 100, 70]); b.px(x + 3, y - 1, k ? [244, 240, 230] : [60, 110, 70]); b.px(x + 4, y - 1, [230, 160, 50]);
    b.blend(x - 1, y + 2, [230, 240, 250], 0.4);
  }
  // 夏夜的萤火虫
  if (v.season === 'summer' && L.night > 0.5) for (let i = 0; i < 9; i++) { const fx = 6 + hash3(i, 1, 2) * 60 + Math.sin(t + i) * 4, fy = 96 + hash3(i, 2, 2) * 14 + Math.cos(t * 1.3 + i) * 3; if (Math.sin(t * 3 + i * 2) > 0) b.glow(fx, fy, [210, 255, 130]); }
}
function house(b: Buf, L: Light, t: number, lay: Layout, v: View) {
  const s = v.season, snowy = s === 'winter', x0 = lay.villa ? 142 : 138, x1 = lay.villa ? 206 : 204, base = YARD, fest = v.festival === 'spring';
  const on = L.night > 0.3, lampC: RGB = [255, 214, 140];
  const win = (x: number, y: number, w: number, h: number, k: number) => { const lit = on && hash3(x, y, 9) < 0.8 * k; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) lit ? b.glow(x + i, y + j, lampC) : b.px(x + i, y + j, mix(hex('#6E8EA6'), [255, 255, 255], (i + j) % 5 === 0 ? 0.3 : 0)); b.rect(x - 1, y + h, w + 2, 1, hex('#D8D4CA')); };
  let doorX: number, doorY: number;
  if (lay.villa) {
    // 两层小楼：外墙贴白瓷砖，蓝玻璃窗，平顶，楼顶一圈栏杆
    const top = 66, wall = hex('#EEEAE2'), shade = hex('#D4CFC4');
    for (let y = top; y < base; y++) for (let x = x0; x < x1; x++) b.px(x, y, x > x1 - 4 ? shade : (x - x0) % 6 === 0 || (y - top) % 4 === 0 ? mix(wall, shade, 0.5) : wall);
    b.rect(x0 - 2, top - 2, x1 - x0 + 4, 2, hex('#B8B2A6'));
    for (let x = x0; x < x1; x += 3) b.rect(x, top - 6, 1, 4, hex('#9C968A'));
    b.rect(x0, top - 6, x1 - x0, 1, hex('#9C968A'));
    if (snowy) b.rect(x0 - 2, top - 3, x1 - x0 + 4, 1, SNOW);
    b.rect(x0 - 3, top - 1, x1 - x0 + 6, 1, hex('#B4483A')); // 屋檐一圈红
    b.rect(x0 - 2, 86, x1 - x0 + 4, 2, hex('#B8B2A6')); // 二楼的阳台沿
    for (let x = x0; x < x1; x += 2) b.px(x, 85, hex('#9C968A'));
    for (const wx of [x0 + 6, x0 + 28, x0 + 50]) win(wx, 71, 8, 10, 1);
    for (const wx of [x0 + 6, x0 + 50]) win(wx, 93, 8, 10, 1.2);
    doorX = x0 + 25; doorY = 93;
    b.rect(doorX, doorY, 14, base - doorY, hex('#B23A2E')); b.rect(doorX + 6, doorY, 2, base - doorY, hex('#8E2A22'));
    for (let y = doorY + 2; y < base; y += 4) b.rect(doorX + 1, y, 12, 1, hex('#9E3328'));
  } else {
    // 老砖房：红砖墙、灰瓦的坡顶、木门
    const top = 80, wall = hex('#A8706A'), mort = hex('#94605A');
    for (let y = top; y < base; y++) for (let x = x0; x < x1; x++) b.px(x, y, (y - top) % 3 === 0 || (x + ((y - top) / 3 | 0) * 2) % 5 === 0 ? mort : wall);
    for (let k = 0; k < 12; k++) b.rect(x0 - 4 + k, top - 1 - k, x1 - x0 + 8 - k * 2, 1, snowy && k > 8 ? SNOW : k % 2 ? hex('#4F4A44') : hex('#5B5650'));
    if (snowy) for (let x = x0; x < x1; x += 2) b.px(x, top - 2, SNOW);
    b.rect(x0 + 60, top - 22, 4, 10, hex('#94605A')); // 烟囱
    for (let i = 0; i < 6; i++) { const sy = top - 24 - ((t * 4 + i * 3) % 18); b.blend(x0 + 62 + Math.round(Math.sin(t + i) * 1.5), sy, [228, 228, 232], 0.4 * (1 - (top - 24 - sy) / 18)); }
    for (const wx of [x0 + 8, x0 + 46]) win(wx, 88, 10, 9, 1);
    doorX = x0 + 26; doorY = 86;
    b.rect(doorX, doorY, 15, base - doorY, hex('#7A4A2A')); b.rect(doorX + 7, doorY, 1, base - doorY, hex('#5A3620'));
  }
  // 门上：过年贴春联、门楣横批、挂灯笼；结婚贴喜字；家里有人走了贴白的
  const dw = 14;
  if (v.props.mourning) { b.rect(doorX - 3, doorY, 2, base - doorY, [240, 240, 236]); b.rect(doorX + dw + 1, doorY, 2, base - doorY, [240, 240, 236]); }
  else if (fest || v.props.wedding) {
    b.rect(doorX - 3, doorY, 2, base - doorY, hex('#C8372D')); b.rect(doorX + dw + 1, doorY, 2, base - doorY, hex('#C8372D')); b.rect(doorX, doorY - 3, dw, 2, hex('#C8372D'));
    for (let y = doorY + 2; y < base - 2; y += 3) { b.px(doorX - 2, y, hex('#E8C060')); b.px(doorX + dw + 2, y, hex('#E8C060')); }
    lantern(b, L, doorX - 8, doorY - 6, t); lantern(b, L, doorX + dw + 5, doorY - 6, t);
  }
  if (v.props.wedding) { b.rect(doorX + 3, doorY + 4, dw - 6, dw - 6, hex('#C8372D')); for (let j = 0; j < dw - 8; j += 2) b.rect(doorX + 4, doorY + 5 + j, dw - 8, 1, hex('#E8C060')); }
  if (v.props.demolish) { const cx = x1 - 12, cy = lay.villa ? 78 : 96; for (let a = 0; a < 40; a++) b.px(Math.round(cx + 6 * Math.cos(a / 40 * 6.283)), Math.round(cy + 6 * Math.sin(a / 40 * 6.283)), hex('#C8372D')); b.rect(cx - 3, cy - 2, 7, 1, hex('#C8372D')); b.rect(cx, cy - 4, 1, 8, hex('#C8372D')); b.rect(cx - 3, cy + 2, 7, 1, hex('#C8372D')); }
  // 门口亮一盏灯
  if (on) { b.glow(doorX + (dw >> 1), doorY - 2, [255, 236, 180]); for (let y = doorY; y < YARD + 10; y++) for (let x = -10; x <= 10; x++) { const k = (1 - Math.abs(x) / 11) * (1 - (y - doorY) / 40) * 0.6 * L.night; if (dith(doorX + 8 + x, y) < k) b.blend(doorX + 8 + x, y, [255, 214, 140], 0.3); } }
  // 秋天屋檐下挂玉米、辣椒
  if (s === 'autumn' || snowy) for (const cx of [x0 + 4, x0 + 26]) for (let j = 0; j < 7; j++) b.rect(cx + (j % 2), (lay.villa ? 88 : 82) + j * 2, 2, 2, j % 3 === 2 ? hex('#C8372D') : hex('#E8B030'));
}
function yard(b: Buf, L: Light, t: number, v: View) {
  const s = v.season, snowy = s === 'winter';
  // 院子地面：夯土；冬天积雪；秋天晒着谷子
  for (let y = YARD; y < H; y++) for (let x = 0; x < W; x++) {
    let c: RGB = hash3(x, y, 7) < 0.1 ? hex('#B8956A') : hex('#C9A873');
    if (snowy) c = hash3(x, y, 7) < 0.12 ? hex('#D0D6DC') : SNOW;
    if (s === 'autumn' && x > 150 && x < 232 && y > 120) c = (x + y) % 3 ? hex('#E0B848') : hex('#C99C30');
    b.px(x, y, c);
  }
  // 村道和院子之间的一溜草坡
  const verge = leafOf(snowy ? 'winter' : s === 'autumn' ? 'autumn' : 'summer');
  for (let y = ROAD + 5; y < YARD; y++) for (let x = 0; x < W; x++) b.px(x, y, snowy ? (hash3(x, y, 3) < 0.15 ? hex('#C8D0D8') : SNOW) : hash3(x, y, 3) < 0.2 ? verge[1] : snowy ? SNOW : verge[s === 'autumn' ? 3 : 2]);
  // 池塘边的草、院墙
  for (let x = 0; x < 72; x++) b.px(x, 99 + (hash3(x, 1, 1) < 0.5 ? 0 : 1), leafOf(snowy ? 'winter' : s === 'autumn' ? 'autumn' : 'summer')[2]);
  for (let x = 110; x < 128; x++) for (let y = 100; y < YARD; y++) b.px(x, y, (y - 100) % 3 === 0 ? hex('#94605A') : hex('#A8706A'));
  if (snowy) b.rect(110, 99, 18, 1, SNOW);
  // 墙根：柴火垛、水缸；冬天码白菜、蜂窝煤
  for (let j = 0; j < 4; j++) b.rect(216 + (j % 2), 112 + j * 2, 18, 2, j % 2 ? hex('#8A6A44') : hex('#A07E54'));
  b.rect(204, 112, 8, 7, hex('#6E5A4A')); b.rect(205, 112, 6, 1, snowy ? SNOW : hex('#3E5A6E'));
  if (snowy) for (let i = 0; i < 4; i++) { b.rect(186 + i * 4, 116, 3, 3, hex('#8AB86A')); b.px(187 + i * 4, 116, hex('#E8F0D8')); }
  // 夏天拉根绳晾衣服
  if (s === 'summer' || s === 'spring') {
    b.rect(110, 96, 1, 16, hex('#6E5A4A')); b.rect(137, 96, 1, 16, hex('#6E5A4A'));
    for (let x = 110; x < 138; x++) b.px(x, 97 + Math.round(Math.sin((x - 110) / 28 * Math.PI) * 2), hex('#6E6A62'));
    const CL = ['#C8473A', '#3D6FA8', '#F2F0EA'].map(hex);
    for (let k = 0; k < 3; k++) { const x = 113 + k * 8, sw = Math.round(Math.sin(t * 2 + k) * 0.8); b.rect(x + sw, 99, 5, 6, CL[k]); b.rect(x + 1 + sw, 105, 3, 2, CL[k]); }
  }
  // 两只鸡在院子里啄米
  for (let k = 0; k < 2; k++) {
    const x = 22 + k * 18 + Math.round(Math.sin((t + k * 3) / 2.5) * 6), peck = Math.floor(t * 3 + k) % 4 === 0 ? 1 : 0, y = 123 + k * 4;
    b.rect(x, y, 4, 3, [244, 240, 230]); b.rect(x + 3, y - 2 + peck, 2, 2, [244, 240, 230]); b.px(x + 5, y - 1 + peck, hex('#E0A030')); b.px(x + 4, y - 3 + peck, hex('#C8372D'));
    b.px(x + 1, y + 3, hex('#E0A030')); b.px(x + 3, y + 3, hex('#E0A030'));
  }
  // 大黄狗趴在门边，尾巴摇
  const dx = 176, dy = 122, wag = Math.floor(t * 3) % 2;
  b.rect(dx, dy, 9, 3, hex('#C08A4A')); b.rect(dx + 7, dy - 2, 4, 3, hex('#C08A4A')); b.px(dx + 10, dy - 1, hex('#2E2620')); b.px(dx + 8, dy - 3, hex('#9A6A36'));
  b.px(dx - 1, dy - wag, hex('#C08A4A')); b.px(dx - 2, dy - 1 - wag, hex('#C08A4A'));
}

/** 画一帧。t 是秒（连续），beat 是旧画面的节拍（家里人的动作用） */
export function drawRural(b: Buf, v: View, L: Light, t: number, beat: number) {
  const lay = layout(v.seed);
  b.amb = [1, 1, 1];
  sky(b, L, t, HOR + 10, v.seed, v.festival === 'midautumn');
  if (v.festival === 'spring') fireworks(b, L, t, HOR);
  clouds(b, L, t, lay.clouds); birds(b, L, t, 24);
  hills(b, L, v);
  village(b, L, t, lay, v);
  fields(b, L, t, v);
  road(b, L, t);
  yard(b, L, t, v);
  pond(b, L, t, v);
  house(b, L, t, lay, v);
  tree(b, lay.tree2, v.season, t);
  tree(b, lay.tree, v.season, t);
  family(b, v, 131, 100, beat);
  if (v.season === 'winter') snow(b, t);
}
