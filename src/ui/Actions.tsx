// 抉择单收起来以后浮着的「等待抉择」（「今年」能做的事在「三、计划」卡片上，Plan.tsx）
import { S } from '../engine';
import { game } from '../game/controller';
import './actions.css';

/** 抉择单收起来以后，浮在页面上的「等待抉择」：游戏停着，点它回去选 */
export function PendingFloat() {
  const P = S.pending;
  if (!P || P.type !== 'dec' || game.hidden !== game.pendingKey()) return null;
  return <button className="pend-float" type="button" onClick={() => game.showDec()}>
    <span className="pend-k">等待抉择</span><b>{P.d.title.replace(/[？?]$/, '')}</b>
  </button>;
}
