// 爸妈（持续的计划，plans.ts）：常回去 / 过年回 / 很少回。原来回家看看、给爸妈钱、接爸妈来住是三件要年年去点的行动，
// 玩家不去翻行动单，这个人就一辈子不回家（手动局不跑 autoActs），和爸妈慢慢疏远，临终也多半不在身边，界面上又看不出来。
// 现在设一次一直生效：生日那个月按选的档替你做（actions.ts 的 doAct，自动的说法，不年年写一句）。亲疏怎么变见 actions.ts 的 closeYear。
// · 过年回（默认，自动的人生也是它）：离得远的每年回一趟；手头宽裕的有时给爸妈转一笔钱（和原来自动的人生一样）；
// · 常回去：每年回、每年给钱，隔两年接爸妈来住一阵；
// · 很少回：三年回一趟，不给钱。
import { S } from '../state';
import { chance } from '../rng';
import { definePlan } from '../plans';
import { ACTS, actState, doAct } from '../actions';
import { anyParent, parentsWord } from '../parents';
import { farFromParents } from '../place';
import { liquidBalance } from '../accounts';
import { wan } from '../format';

const rich = (k: string, n: number) => liquidBalance() > ACTS[k].cost() * n;
const did = (k: string) => S.actAt?.[k];
/** 照这个档一年大约花多少（路费、给的钱），选项下面写出来 */
const yearCost = (k: string) => {
  const far = farFromParents(), v = far ? ACTS.visit.cost() : 0, g = ACTS.giveParents.cost();
  return k === 'often' ? v + g + (far ? ACTS.hostParents.cost() / 2 : 0) : k === 'ny' ? v : v / 3;
};

definePlan('par', {
  n: '爸妈', g: 'life',
  d: () => `多久回去看一次${parentsWord()}`,
  ok: () => !!S.indep && S.age >= 18 && anyParent() && !S.flags.parWithMe,
  opts: [
    { k: 'often', label: '常回去', sub: () => `一年约${wan(yearCost('often'))}` },
    { k: 'ny', label: '过年回', sub: () => yearCost('ny') >= 100 ? `一年约${wan(yearCost('ny'))}` : '' },
    { k: 'rare', label: '很少回', sub: () => '' },
  ],
  def: () => 'ny',
  year: k => {
    const far = farFromParents();
    if (k === 'often') {
      if (far) doAct('visit', true);
      if (actState('giveParents').ok && rich('giveParents', 3)) doAct('giveParents', true);
      if (far && S.age >= 24 && (did('hostParents') == null || S.age - did('hostParents') >= 2) && rich('hostParents', 4)) doAct('hostParents', true);
    } else if (k === 'ny') {
      if (far) doAct('visit', true);
      if (actState('giveParents').ok && rich('giveParents', 6) && chance(S.q <= 2 ? 0.5 : 0.25)) doAct('giveParents', true);
    } else if (far && (did('visit') == null || S.age - did('visit') >= 3)) doAct('visit', true);
  },
  say: k => k === 'often' ? `打算以后常回去看看${parentsWord()}。` : k === 'rare' ? '这几年忙，打算少回去几趟。' : null,
});
