// 家里人：用旧画面里同一套人物精灵（pix.ts 的 personAt），站在高清场景的前景里。
// 先画到一张透明的 Pix 上，再按环境光（夜里变暗）贴进高清缓冲。
import { C, Pix, disc, hash, personAt } from '../pix';
import { outfitFor, type Role, type View } from '../world';
import { W, H, hex, type Buf, type RGB } from './core';

const memo = new Map<string, RGB>();
const rgb = (c: string) => { let v = memo.get(c); if (!v) memo.set(c, v = hex(c)); return v; };

/** 把 Pix 上画了东西的格子贴到缓冲上（受环境光影响） */
export function stamp(b: Buf, p: Pix) {
  for (let i = 0; i < p.d.length; i++) { const c = p.d[i]; if (c) b.px(i % p.w, (i / p.w) | 0, rgb(c)); }
}

/** 家里人从左到右排开，居中在 cx 附近，脚踩在 feet 这一行；t 是旧画面的节拍（每 250ms 一拍） */
export function family(b: Buf, v: View, feet: number, cx: number, beat: number) {
  const p = new Pix(W, H), { season } = v;
  const ws = v.people.map(r => r.age < 1 ? 9 : r.age < 4 ? 7 : r.age < 12 ? 8 : 10), gap = v.people.length > 5 ? 1 : 3;
  let x = Math.round(cx - ws.reduce((s, w) => s + w + gap, -gap) / 2);
  // 刚搬家：脚边堆着纸箱
  if (v.props.boxes) for (const [bx, by, bw] of [[x - 14, feet - 5, 8], [x - 12, feet - 10, 6], [x - 5, feet - 4, 5]] as const) { p.rect(bx, by, bw, 5, C.kraft); p.rect(bx, by, bw, 1, C.kraftDk); p.rect(bx + (bw >> 1), by, 1, 5, '#d9c7a6'); }
  v.people.forEach((r, k) => {
    const look = outfitFor(r, season, hash(v.seed + k, r.role.length)), pose = { t: beat, ph: k * 2, nod: r.low ? 1 : 0 };
    if (r.age < 1) {
      p.rect(x, feet - 5, 9, 4, C.pink); p.rect(x, feet - 9, 3, 4, C.pink); p.px(x + 1, feet - 1, C.ink); p.px(x + 7, feet - 1, C.ink);
      personAt(p, r.sex, 0, x + 2, feet - 5, look, pose);
    } else if (r.chair) {
      personAt(p, r.sex, r.age, x, feet - 1, look, { ...pose, sit: true });
      p.rect(x - 1, feet - 8, 1, 7, C.grayDk); p.rect(x, feet - 4, 10, 1, C.grayDk); disc(p, x + 2, feet - 2, 2, C.grayDk);
    } else if (r.ill) {
      p.rect(x, feet - 4, 10, 2, C.wood);
      personAt(p, r.sex, r.age, x, feet - 1, look, { ...pose, sit: true, nod: 1 });
      p.rect(x + 1, feet - 9, 8, 5, '#b7cfdc');
    } else personAt(p, r.sex, r.age, x, feet, look, { ...pose, walk: r.role === 'me' && r.age >= 2 && r.age < 10 });
    // 留守：家里的大人举着手机和在外地的爸爸或妈妈视频
    if (v.away && r.role === (['grandma', 'grandpa', 'mom', 'dad'] as Role[]).find(q => v.people.some(o => o.role === q))) {
      p.rect(x + 9, feet - 14, 3, 4, C.ink); p.rect(x + 10, feet - 13, 1, 2, (beat >> 1) % 2 ? C.sky : C.skyLt);
    }
    x += ws[k] + gap;
  });
  stamp(b, p);
}
