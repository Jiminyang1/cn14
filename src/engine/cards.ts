// 「今年」的牌：可做可不做的事。不弹窗、不暂停，挂在「三、计划」卡片的「今年」一行，玩家想做就点开做。
// · 和弹窗抉择分开：弹窗是必须回答的岔路口（S.pending，停下来等你）；牌是摆在那里的事，没人理就顺其自然；
// · 牌就是一个抉择（content/decisions.ts 的 DEC），定义上标了 card：openDec 不弹窗，改成挂一张牌（offerCard）。
//   挂牌时 build 好的单子（选项、代价、几率 p）存进 S.cards：界面上看到的几率就是判定用的那个数，重放也不用重新 build；
// · 玩家做了：一条输入（game/replay.ts 的 applyInput，type 'card'），照常走 resolveDec；选项带 cost 的，做的那一刻手上的钱要够；
// · 一张牌挂 CARD_M 个月。到期没理会的（cardsMonth）：按 DEC 的 ignore 定（爸妈、孩子这类分量重的，写一句「那年你没回去」）；
//   没写 ignore 的按这个人的性格顺其自然（autoPick），和原来 quiet 定下的一样；ignore 返回 null 的，悄悄放下，什么也不写；
// · 自动的人生（无界面、勾了自动抉择）不挂牌，当场按自动抉择定掉（不然手动局会像原来的行动那样，没人替你做就一直不做）；
// · 同时挂着的最多 MAX_CARDS 张。满了以后再来的（不重的）当场顺其自然地定掉。
import type { Decision } from './types';
import { S } from './state';
import { nowM } from './calendar';
import { liquidBalance } from './accounts';
import { DEC } from './content/decisions';
import { autoPick, resolveDec } from './lifecycle';

export interface Card { id: string; d: Decision; at: number; until: number; heavy?: 1; k?: string; res?: string }
declare module './types' {
  interface Life { cards?: Card[] }
}
export const CARD_M = 12, MAX_CARDS = 3;
// 抉择定义上的三样：card（'hit' 碰上的、'itch' 心里一动的、'heavy' 分量重的碰上的）、cardM（挂几个月，默认 CARD_M；跟回家的小狗这种当下的事只挂一季）、ignore（到期没理会选哪个；null 是悄悄放下）
const decOf = (id: string): any => (DEC as any)[id];

/** 还没理会的牌 */
export const cardsOpen = () => (S.cards || []).filter(c => c.k == null);

/** 挂一张牌（openDec 里，抉择定义上有 card 的）。挂不上（满了）返回 false，由 openDec 当场定掉 */
export function offerCard(id: string, d: Decision): boolean {
  const D = decOf(id), heavy = D.card === 'heavy';
  if (S.cards?.some(c => c.id === id && c.k == null)) return true;
  if (!heavy && cardsOpen().length >= MAX_CARDS) return false;
  (S.cards ||= []).push({ id, d, at: nowM(), until: nowM() + (D.cardM || CARD_M), ...(heavy ? { heavy: 1 as const } : {}) });
  return true;
}

/** 这一项现在能不能做：不能做的原因，能做是 '' */
export function cardWhy(c: Card, k: string) {
  const o = c.d.choices.find(x => x.k === k);
  if (!o || o.off) return '做不了';
  if (o.cost && liquidBalance() < o.cost) return '手头的钱不够';
  return '';
}

/** 玩家做了（输入 'card'）。做不了就什么都不做 */
export function playCard(id: string, k: string) {
  const c = cardsOpen().find(x => x.id === id); if (!c || cardWhy(c, k)) return false;
  const n0 = S.log.length;
  c.k = k;
  resolveDec(id, c.d, k);
  // 结果那一句（选了什么那一行不算）：牌变灰以后写在牌上
  c.res = S.log.slice(0, S.log.length - n0).find(e => e.k !== 'choice')?.t;
  return true;
}

/** 每个月月底：到期的牌收掉。没理会的按 ignore / 性格定 */
export function cardsMonth() {
  if (!S.cards?.length) return;
  const now = nowM(), due = S.cards.filter(c => now >= c.until);
  if (!due.length) return;
  S.cards = S.cards.filter(c => now < c.until);
  for (const c of due) {
    if (c.k != null) continue;
    const D = decOf(c.id); if (!D) continue;
    const k = D.ignore ? D.ignore(c.d) : autoPick(c.d);
    if (k != null) resolveDec(c.id, c.d, k, true);
  }
}
