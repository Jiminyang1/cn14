// 账本、父母家：各开各的一张小窗（牛皮纸签子写是哪一张），大小跟着内容走：父母家一列，账本宽一些放走势图。
// 计划和「今年」能做的事不在这里：都在「三、计划」卡片上直接改（Plan.tsx）。
// 打开时暂停，关上以后保持暂停（和抉择单一样，想好了玩家自己按 ▶）
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  ACTS, FOCUS, PLANS, Q_WORD, S, TIERS, actState, actsShown, anyParent, closeWord, focusList, focusMore, kidClose, kidsAlive, liquidBalance,
  monthlyPay, myLiving, parClose, partnerPay, peek, planOf, planOpt, plansShown, slotN, slotW, styleFx, wan, type MonthlyStatement,
} from '../engine';
import { game } from '../game/controller';
import { famLine } from './Sidebar';
import { Odds } from './Odds';
import { dots } from './util';
import { Ib } from './TipLayer';
import './year.css';

// ===== 打开、关上（页头、三、五共用一张） =====
let openTab: string | null = null;
const ls = new Set<() => void>();
const ping = () => ls.forEach(f => f());
/** tab：book 账本、par 父母家 */
export function openYear(tab: 'book' | 'par') { openTab = tab; ping(); }
function closeYear() { openTab = null; ping(); }
const useOpenTab = () => useSyncExternalStore(f => { ls.add(f); return () => { ls.delete(f); }; }, () => openTab);
/** 挂在一生页面上：有人打开时才显示 */
export function YearHost() {
  const tab = useOpenTab();
  if (!tab || S.phase !== 'life' || !S.indep) return null;
  return tab === 'book' ? <Sheet key={tab} title="账本" wide><BookPage /></Sheet> : <Sheet key={tab} title="父母家"><ParPage /></Sheet>;
}

const STAT = [['hl', '健康'], ['h', '幸福'], ['so', '人际'], ['kn', '学识']] as const;
const STAT_N: Record<string, string> = { h: '幸福', hl: '健康', kn: '学识', so: '人际' };
const arrows = (e?: Record<string, number>) => e ? Object.entries(e).filter(([, v]) => v).map(([k, v]) => STAT_N[k] + (v > 0 ? '↑' : '↓')).join(' ') : '';
const yuan = (x: number) => Math.round(x).toLocaleString('zh-CN');
const signed = (x: number) => (Math.round(x) > 0 ? '+' : Math.round(x) < 0 ? '−' : '') + yuan(Math.abs(x));
const bills = (): MonthlyStatement[] => S.statements?.length ? S.statements : S.statement ? [S.statement] : [];

/** 照现在的设置过，一个月进多少、花多少、剩多少（按最近一次结算的收入、利息和住房，生活开销按现在选的档）。
 *  int：存款利息（钱多的人一个月好几千，不算进去的话退了休的人看着像在亏）。住养老院的，吃住包在养老院的钱里（记在 rent），不再另算生活开销 */
export function perMonth() {
  const bill = S.statement, f = S.fam, mate = f.married && f.partner?.alive ? f.partner : null;
  const income = bill ? bill.income : monthlyPay().net + ((S.flags.rehire?.inc || 0) + (mate ? partnerPay(mate).net : 0)) / 12;
  const int = bill?.depositInterest || 0;
  const live = S.flags.oldLive === 'home' ? 0 : myLiving(planOf('style') || 'normal').cost;
  const other = plansShown().filter(k => k !== 'style').reduce((t, k) => t + (planOpt(k)?.monthly?.() || 0), 0);
  const rent = bill ? bill.rent : 0, loan = bill ? bill.mortgage : 0;
  return { income, int, live, other, rent, loan, left: income + int - live - other - rent - loan };
}
/** 这一年对体检与鉴定的影响（一整年的量）：格子 + 持续的计划 */
export function yearFx() {
  const fx: Record<string, number> = { hl: 0, h: 0, kn: 0, so: 0 };
  for (const k of new Set(S.slots || [])) if (k && FOCUS[k]) for (const [st, v] of Object.entries(FOCUS[k].e)) fx[st] += (v as number) * slotW(k);
  for (const k of plansShown()) { const e = planOpt(k)?.e; if (e) for (const [st, v] of Object.entries(e)) fx[st] += v as number; }
  return fx;
}

/** 一张小窗：牛皮纸签子写是哪一张、几岁，右边「时间已暂停」；wide：账本要放走势图，宽一些 */
function Sheet({ title, wide, children }: { title: string; wide?: boolean; children: React.ReactNode }) {
  useEffect(() => {
    if (!game.paused) game.togglePause(); // 走正式的暂停：页头跟着变成 ▶，局日志里也记一笔
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') closeYear(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  return (
    <div className="modal yr-modal" onClick={e => { if (e.target === e.currentTarget) closeYear(); }}>
      <div className={'yr-win' + (wide ? ' wide' : '')}>
        <div className="yr-top"><span className="ftab"><b>{title}</b><span className="mono">{S.age} 岁</span></span><span className="yr-paused">时间已暂停</span></div>
        <div className="yr-dlg" role="dialog" aria-label={title}>
          <section className="yr-main">
            <button type="button" className="yr-x" aria-label="关上，游戏保持暂停" onClick={closeYear}>×</button>
            {children}
          </section>
        </div>
      </div>
    </div>
  );
}

// ===== 账本：每年年底的存款走势 + 近 12 个月，点一个月看明细 =====
function BookPage() {
  const all = bills();
  const recent = all.slice(-12);
  const [sel, setSel] = useState(recent.length - 1);
  if (!all.length) return <><div className="yr-hd"><h3>账本</h3></div><p className="yr-sm" style={{ marginTop: 12 }}>—</p></>;
  const b = recent[Math.min(sel, recent.length - 1)];
  // 每年最后一张账单的期末现金
  const ends = new Map<number, number>();
  for (const x of all) ends.set(x.year, x.closing);
  const ys = [...ends.keys()], vs = [...ends.values()], top = Math.max(1, ...vs);
  const W = 470, H = 150, X = (i: number) => 44 + (ys.length > 1 ? i / (ys.length - 1) : 0.5) * (W - 54), Y = (v: number) => 128 - v / top * 112;
  const step = Math.max(1, Math.ceil(ys.length / 8));
  const ch = recent.map(x => x.closing - x.opening), mx = Math.max(1, ...ch.map(v => Math.abs(v)));
  // 这个月的明细：收入拆开写谁挣的；「其他」拆成事件（大笔的写出名目）、家里往来、利息；为 0 的不写
  const inc = b.incomeDetails, mv = (S.moves || []).filter(x => x.y === b.year && x.m === b.month);
  const evLeft = b.events - mv.reduce((t, x) => t + x.x, 0);
  type Line = [string, number, boolean?]; // 名目、金额、是不是缩进的分项
  const lines: Line[] = [['到手', b.income]];
  if (inc) {
    const parts: [string, number][] = [['本人', inc.personal], ['配偶', inc.partner], ['返聘', inc.rehire], ['低保', inc.aid || 0]];
    const shown = parts.filter(([, v]) => Math.round(v) !== 0);
    if (shown.length > 1) for (const [k, v] of shown) lines.push([k, v, true]);
  }
  lines.push([`过日子（${TIERS[b.tier ?? 1]?.n || ''}）`, -b.living], ['持续的计划', -(b.plans || 0)], ['房租', -b.rent], ['房贷', -b.mortgage], ['还欠款', -b.debtRepaid]);
  for (const x of mv) lines.push([x.t, x.x]);
  lines.push([mv.length ? '其他事件' : '事件', evLeft], ['家里往来', b.transfers], ['利息', b.depositInterest]);
  const rows = lines.filter(([, v]) => Math.round(v) !== 0);
  const notes: string[] = [];
  if (b.mortgageHpf > 1) notes.push(`公积金另付房贷 ${yuan(b.mortgageHpf)}`);
  if (b.mortgageInterest > 1) notes.push(`房贷利息 ${yuan(b.mortgageInterest)}，计入贷款`);
  if (b.debtInterest > 1) notes.push(`欠款利息 ${yuan(b.debtInterest)}`);
  // 这个月时间线上发生的事（不算日常片段）
  const said = S.log.filter(e => e.y === b.year && e.m === b.month && e.k !== 'day').slice(0, 3);
  return <>
    <div className="yr-hd"><h3>账本</h3><span className="yr-s">共 {all.length} 个月</span></div>
    <div className="yr-cols">
      <div>
        <div className="yr-gt">存款<small>每年年底</small></div>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="每年年底的现金" className="yr-trend">
          {[0, .5, 1].map(f => <g key={f}><line x1="34" x2={W} y1={Y(top * f)} y2={Y(top * f)} /><text x="0" y={Y(top * f) + 4}>{f ? wan(top * f) : '0'}</text></g>)}
          <polyline points={vs.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')} />
          {ys.map((y, i) => (i % step === 0 || i === ys.length - 1) && <text key={y} className="x" x={X(i)} y={H - 2} textAnchor="middle">{String(y).slice(2)}</text>)}
        </svg>
        <div className="yr-gt" style={{ marginTop: 14 }}>每月<small>近 {recent.length} 个月</small></div>
        <div className="yr-mb" role="radiogroup" aria-label="近几个月的结余">
          {recent.map((x, i) => {
            const v = ch[i];
            return <button key={i} type="button" role="radio" aria-checked={i === sel} className={'yr-mc' + (i === sel ? ' on' : '')} title={`${x.year}年${x.month}月 ${signed(v)}`} onClick={() => setSel(i)}>
              <span className="pos"><u style={{ height: v > 0 ? (v / mx * 100) + '%' : 0 }} /></span>
              <span className="neg"><u style={{ height: v < 0 ? (-v / mx * 100) + '%' : 0 }} /></span>
              <small>{x.month}月</small>
            </button>;
          })}
        </div>
      </div>
      <aside className="yr-res">
        <h4>{b.year} 年 {b.month} 月</h4>
        <div className={'yr-big mono ' + (b.closing >= b.opening ? 'up' : 'dn')}>{signed(b.closing - b.opening)}<i>元</i></div>
        <div className="yr-sl-w">
          <div className="yr-sl sub"><span>月初现金</span><b className="mono">{yuan(b.opening)}</b></div>
          {rows.map(([k, v, sub], i) => <div key={i} className={'yr-sl' + (sub ? ' sub' : '')}><span>{k}</span><b className={'mono ' + (v > 0 && !sub ? 'up' : '')}>{signed(v)}</b></div>)}
          <div className="yr-sl tot"><span>月底现金</span><b className="mono">{yuan(b.closing)}</b></div>
        </div>
        {notes.map(t => <p key={t} className="yr-sm">{t}</p>)}
        {b.debt > 1 && <p className="yr-sm dn">月底欠 {yuan(b.debt)}</p>}
        {b.arrears > 1 && <p className="yr-sm dn">房贷逾期 {yuan(b.arrears)}</p>}
        {b.shortfall > 1 && <p className="yr-sm dn">缺口 {yuan(b.shortfall)}</p>}
        {said.length > 0 && <div className="yr-said-m">{said.map((e, i) => <p key={i}>{e.k === 'choice' ? e.t.replace(/[？?]? —— /, '：') : e.t}</p>)}</div>}
      </aside>
    </div>
  </>;
}

// ===== 父母家 =====
function ParPage() {
  const f = S.fam, H = S.famHouse;
  const ages = (['dad', 'mom'] as const).filter(w => f[w].alive).map(w => f[w].age);
  return <>
    <div className="yr-hd"><h3>父母家</h3>{H?.where && <span className="yr-s">{H.where}</span>}</div>
    <div className="yr-kp4">
      <div><span>家境</span><b className="dots">{dots(S.q)}</b><small>{Q_WORD[S.q]}</small></div>
      <div><span>爸妈</span><b>{ages.length === 2 && ages[0] === ages[1] ? `都 ${ages[0]} 岁` : ages.join(' · ') + ' 岁'}</b></div>
      <div><span>存款</span><b className={'mono' + ((S.famMoney || 0) < 0 ? ' dn' : '')}>{wan(S.famMoney || 0)}</b>{S.famDebt > 0 && <small className="dn">欠 {wan(S.famDebt)}</small>}</div>
      <div><span>和你</span><b>{closeWord(parClose())}</b></div>
    </div>
    <p className="yr-line">{famLine()}</p>
    {S.flags.supportY > 0 && <p className="yr-line">你每年给他们寄生活费，累计约 {wan(S.stats.support || 0)}。</p>}
  </>;
}
