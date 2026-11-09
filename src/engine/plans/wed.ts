// 求婚：在一起的时候，「行动」里随时可以求婚，不用等每年那一次谈婚论嫁（抉择 marry 只在要紧的时候停下来问）。
// 对方家里答不答应、彩礼、两家的看法，和抉择 marry 里选「求婚」完全一样（同一个 apply）。
// 自动的人生不走这里：照旧由每年的抉择 marry 定
import { S } from '../state';
import { wan } from '../format';
import { out } from '../journal';
import { placeInc } from '../place';
import { loveWord, togYrs, wedAgeOK, wedTerms } from '../romance';
import { DEC } from '../content/decisions';
import { defineAct } from '../actions';

defineAct('propose', {
  n: '求婚', g: 'kin', max: 1, self: true, want: true,
  d: () => { const p = S.fam.dating; return `和${p.name}在一起${togYrs(p)}年，感情${loveWord(p.love)}`; },
  // 双方到了法定婚龄、在一起一年以上
  ok: () => { const p = S.fam.dating; return S.indep && !!p && !S.fam.married && wedAgeOK(p) && S.age - p.metAt >= 1; },
  cost: () => 0,
  // 抉择 marry 的选项下面写的那些代价，这里一样写出来：彩礼谁出、对方家里要不要婚房、两家满不满意、Ta 还等不等得下去
  fx: () => {
    const p = S.fam.dating, t = wedTerms(p), par = S.fam.mom.alive || S.fam.dad.alive, ta = p.sex === 'M' ? '他' : '她';
    const bride = t.amt < 1000 ? '' : S.sex === 'M' ? `彩礼${wan(t.amt)}（${par && !(p.par < 0) ? '家里出' : '自己出'}）` : `男方给彩礼${wan(p.tpar < 0 ? Math.round(t.amt / 2e3) * 1e3 : t.amt)}`;
    const house = !t.wantHouse ? '' : t.wh === 2 ? (t.relent ? '没有房子，这次多半会松口' : '没有房子，这次多半还是不行') : '没有房子，对方家里不会同意';
    return [bride, S.age >= 50 ? '' : `酒席约${wan(placeInc() * 0.1)}`, house, p.par < 0 ? '家里不太同意' : '', p.tpar < 0 ? `${p.name}家里不太满意` : '',
      t.restless ? `${p.name}家里在给${ta}介绍别人` : '', !t.wantHouse || t.relent ? '幸福 +8' : ''].filter(Boolean);
  },
  // 结果自己写进时间线（结婚是人生大事；被拒、分手的那几句由 apply 和 breakUp 写）
  run: () => {
    const p = S.fam.dating, t = wedTerms(p); p.wh = t.wh;
    // 被拒（对方家里要婚房）那一句带 small：不是人生大事
    const r = DEC.marry.apply('yes', t);
    out(r, 'ev', !(r && typeof r === 'object' && r.small));
    return '';
  },
});
