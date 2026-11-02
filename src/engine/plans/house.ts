// 住房：「行动」里的买房、回老家买房、提前还房贷（见 AGENTS.md「行动」）。
// 抉择 house、prepay 只在要紧的那一两次停下来问（content/decisions.ts）；别的时候买不买、还不还，是玩家自己拿主意。
// 自动的人生（无界面、勾了自动抉择）按确定的规则买房（auto），不抽签；提前还房贷照旧由抉择 prepay 定
import { S } from '../state';
import { eff } from '../stats';
import { wan } from '../format';
import { isWorking } from '../career';
import { placeInc } from '../place';
import { parentsWord } from '../parents';
import { LOAN_RULES, badCredit, buyNow, hhIncome, houseHelp, houseHere, houseHome, inlawHelp, loanArrears, loanBal, loanPayY, mate, ownDown, prepayLoans } from '../housing';
import { defineAct } from '../actions';

type Offer = NonNullable<ReturnType<typeof houseHome>> | ReturnType<typeof houseHere>;
/** 行动单上照哪一种贷款写：批得下来的里月供最少的；都批不下来的，写银行肯批、只是首付凑不齐的那一种，再不然写商贷 */
const shown = (H: Offer) => H.plan || (S.debt > 0 ? null : H.plans.find(p => p.pay <= hhIncome() * LOAN_RULES.dti)) || H.plans[0];
/** 为什么买不成。首付凑不齐的不写在这里：由 actState 按 cost 写「还差多少」 */
const noWhy = (H: Offer | null) => {
  if (!H || H.plan) return '';
  if (badCredit()) return '征信有不良记录';
  if (S.debt > 0) return '先还清欠款';
  return shown(H).pay > hhIncome() * LOAN_RULES.dti ? '月供超过收入一半，银行不批' : '';
};
const fx = (H: Offer | null, h: number) => {
  if (!H) return [];
  const p = shown(H), help = houseHelp(), pt = mate(), inlaw = inlawHelp();
  return [`首付${wan(p.down)}`, `月供约${wan(p.pay / 12)}`, `${p.parts[0].years}年`, help ? `${parentsWord() || '爸妈'}出${wan(help)}` : '',
    pt && inlaw ? `${pt.name}家里出${wan(inlaw)}` : '', S.hpf ? `公积金${wan(Math.min(S.hpf, p.down))}` : '', `幸福 +${h}`].filter(Boolean);
};
const canTry = () => S.indep && isWorking() && !S.house && S.age >= 22 && S.age <= 60;

// 自动的人生什么时候买（确定的规则，估计）：结了婚、二十七岁以后的，月供不超过家里到手收入的三成；三十二岁以后的单身，两成五；
// 对方家里等着婚房、或者说了「等买了房再结婚」的，四成。在这里买不起、结了婚三十二岁以后的，老家买得轻松（两成五以内）就回老家买
const ratio = (H: Offer) => H.plan ? H.plan.pay / Math.max(1, hhIncome()) : Infinity;
const wedWait = () => { const d = S.fam.dating; return !!d && (d.wh === 2 || d.wf === 'house'); };
const autoHere = () => {
  const r = ratio(houseHere());
  return (S.fam.married && S.age >= 27 && r <= 0.3) || (S.age >= 32 && r <= 0.25) || (wedWait() && r <= 0.4);
};
const autoHome = () => { const O = houseHome(); return !!O && S.fam.married && S.age >= 32 && !houseHere().plan && ratio(O) <= 0.25; };

defineAct('house', {
  n: '买房', g: 'life', max: 1, self: true, big: true,
  d: () => { const H = houseHere(); return `在${H.L.city}买一套90平米的房子，约${wan(H.price)}`; },
  ok: canTry,
  no: () => noWhy(houseHere()),
  cost: () => ownDown(shown(houseHere())),
  fx: () => fx(houseHere(), 5),
  run: () => { const H = houseHere(); if (!H.plan) return ''; const t = buyNow(H.price, H.L, H.plan); eff({ h: 5 }); return t; },
  auto: autoHere,
});
defineAct('houseHome', {
  n: '回老家买房', g: 'life', max: 1, self: true, big: true,
  d: () => { const O = houseHome(); return O ? `在${O.L.city}买一套90平米的房子，约${wan(O.price)}，平时空着` : ''; },
  ok: () => canTry() && !!houseHome(),
  no: () => noWhy(houseHome()),
  cost: () => { const O = houseHome(); return O ? ownDown(shown(O)) : 0; },
  fx: () => fx(houseHome(), 2),
  run: () => { const O = houseHome(); if (!O?.plan) return ''; const t = buyNow(O.price, O.L, O.plan, true); eff({ h: 2 }); return t; },
  auto: autoHome,
});

// 提前还：留出半年的收入应急，其余按万取整，最少一万
const preAmt = () => Math.min(loanBal(), Math.max(1e4, Math.floor((S.money - placeInc() * 0.5) / 1e4) * 1e4));
defineAct('prepay', {
  n: '提前还房贷', g: 'money', max: 1, self: true,
  d: () => `房贷还剩${wan(loanBal())}，月供${wan(loanPayY() / 12)}`,
  ok: () => S.indep && loanBal() > 0,
  no: () => S.debt > 0 || loanArrears() > 0 ? '先还上欠着的钱' : '',
  cost: () => loanBal() > 0 ? preAmt() : 0,
  fx: () => { const x = preAmt(); return x >= loanBal() ? ['还清房贷', '幸福 +4'] : [`月供降到约${wan(prepayLoans(x, true) / 12)}`, '幸福 +2']; },
  run: () => {
    const x = preAmt(), all = x >= loanBal();
    prepayLoans(x); eff({ h: all ? 4 : 2 });
    return all ? '把房贷一次还清了。' : `提前还了${wan(x)}，月供降到了${wan(loanPayY() / 12)}。`;
  },
});
