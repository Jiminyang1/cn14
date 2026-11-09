// 三、计划（经济独立以后）：卡片上直接改，不开小窗、不暂停（6–17 岁的时间格子也是在卡片里点开改的，前后一样）。
// 一行一样：时间（两格，点一格在下面展开选项）、日子（过日子的档；「体检 · 钱放在」再点开两行）、爸妈（多久回去一次，plans/par.ts）、
// 今年（可做可不做的事：碰上的牌 engine/cards.ts，加上想办的事 actions.ts 的 want；点一个在下面展开，写花多少、几率，再点才做）、每月（收支）。
// 原来「行动」是卡片角上的一个下拉、计划是一个小窗：下拉盖住大事记，小窗把卡片上那三行又抄了一遍，见 git 历史
import { useState, useSyncExternalStore } from 'react';
import {
  ACTS, FOCUS, PLANS, S, actState, cardWhy, focusList, focusMore, liquidBalance, myLiving, peek, planOf, slotN, styleFx, wan, wantsShown, type Card,
} from '../engine';
import { game } from '../game/controller';
import { Odds } from './Odds';
import { perMonth } from './Year';
import './plan.css';

export const FOCUS_C: Record<string, string> = { study: 'var(--kn)', play: 'var(--h)', friends: 'var(--so)', sport: 'var(--hl)', work: 'var(--ink2)', love: '#C2557A', family: 'var(--kraft)', hobby: '#2F8C8C', rest: '#7C9A5E' };
const STAT_N: Record<string, string> = { h: '幸福', hl: '健康', kn: '学识', so: '人际' };
const STAT_C: Record<string, string> = { h: 'var(--h)', hl: 'var(--hl)', kn: 'var(--kn)', so: 'var(--so)' };
/** 时间格子选项旁边的箭头：这一项让哪几项升（↑）或降（↓） */
export const Arrows = ({ k }: { k: string }) => <span className="fx">{(Object.entries(FOCUS[k].e) as [string, number][]).map(([st, v]) =>
  <span key={st} style={{ color: STAT_C[st] }}>{STAT_N[st]}{v > 0 ? '↑' : '↓'}</span>)}</span>;

// 效果写成圆点加字：颜色是体检表上那一项的颜色（健康绿、幸福黄、人际紫、学识蓝；和某个人的感情算人际），说不上是哪一项的不带点
const FX_C: [RegExp, string][] = [[/^健康/, 'var(--hl)'], [/^幸福/, 'var(--h)'], [/^学识/, 'var(--kn)'], [/^(人际|感情|和)/, 'var(--so)']];
export function FxDot({ t }: { t: string }) {
  const c = FX_C.find(([re]) => re.test(t))?.[1];
  return <span className={'fxd' + (c ? '' : ' plain')}>{c && <i style={{ background: c }} />}{t}</span>;
}

// 别处（鉴定意见里「该戒烟了」这类短语）要在卡片上点开某一件想办的事
let want: string | null = null;
const ls = new Set<() => void>();
export function openWant(k: string) { want = 'w:' + k; ls.forEach(f => f()); }
const useWant = () => useSyncExternalStore(f => { ls.add(f); return () => { ls.delete(f); }; }, () => want, () => want);

const yuan = (v: number) => Math.round(v).toLocaleString('zh-CN');
const SHORT: [RegExp, string][] = [[/^办张健身卡，?常去$/, '办卡常去'], [/^每年全面/, '每年'], [/^全存银行$/, '银行'], [/^买点理财$/, '理财'], [/^买点基金$/, '基金']];
const short = (s: string) => SHORT.reduce((t, [re, v]) => t.replace(re, v), s);
const nowM = () => S.age * 12 + S.month;

/** 一个计划的几档：一排小按钮，选中的实心 */
function Seg({ k }: { k: string }) {
  const P = PLANS[k], cur = planOf(k);
  return <div className="pl-seg" role="radiogroup" aria-label={P.n}>
    {P.opts.map(o => <button key={o.k} type="button" role="radio" aria-checked={cur === o.k} className={cur === o.k ? 'on' : ''} title={o.sub?.() || undefined}
      onClick={() => { if (cur !== o.k) game.plan(k, o.k); }}>{short(o.label)}</button>)}
  </div>;
}

export function YearPlan() {
  const n = slotN(), slots = S.slots || [], l = focusList();
  const [open, setOpen] = useState<string | null>(null);
  const sel = open, tog = (k: string) => setOpen(open === k ? null : k);
  const pm = perMonth();
  const slotAt = sel?.startsWith('s:') ? +sel.slice(2) : null;
  const style = planOf('style'), live = style ? myLiving(style) : null;
  const sub = ['checkup', 'gym', 'invest'].filter(k => planOf(k) != null);
  const I = S.inv, inv = I && I.w + I.f >= 1 ? [I.w >= 1 && `理财 ${wan(I.w)}`, I.f >= 1 && `基金 ${wan(I.f)}`, Math.abs(I.gw + I.gf) >= 1 && `今年 ${I.gw + I.gf > 0 ? '+' : '−'}${wan(Math.abs(I.gw + I.gf))}`].filter(Boolean).join(' · ') : '';


  return (
    <section className="pg plan year-plan">
      <div className="sec"><span className="no">三</span><h3>计划</h3></div>
      <div className="pl">
        {n > 0 && <div className="pl-r">
          <span className="pl-k">时间</span>
          <div className="pl-v">
            {Array.from({ length: n }, (_, i) => slots[i]).map((k, i) =>
              <button key={i} type="button" className={'pl-slot' + (slotAt === i ? ' on' : '')} aria-expanded={slotAt === i} style={{ '--c': k ? FOCUS_C[k] : 'var(--muted)' } as React.CSSProperties}
                aria-label={`第${i ? '二' : '一'}格：${k ? FOCUS[k].n : '空'}，点一下修改`} onClick={() => tog('s:' + i)}>
                <i /><b>{k ? FOCUS[k].n : '—'}</b>
              </button>)}
          </div>
        </div>}
        {slotAt != null && <div className="picks pl-picks" role="radiogroup" aria-label={`第${slotAt ? '二' : '一'}格放在哪里`}>
          {l.map(k => <button key={k} type="button" role="radio" aria-checked={slots[slotAt] === k} className={'pick' + (slots[slotAt] === k ? ' on' : '')} title={FOCUS[k].d}
            style={{ '--c': FOCUS_C[k] } as React.CSSProperties} onClick={() => { game.setSlot(slotAt, k); setOpen(null); }}>
            <span className="pick-h"><i />{FOCUS[k].n}{n > 1 && slots[slotAt ? 0 : 1] === k && <small>（全力投入）</small>}<Arrows k={k} /></span>
            <span className="pick-d">{focusMore(k)}</span>
          </button>)}
        </div>}

        {style && <div className="pl-r">
          <span className="pl-k">日子</span>
          <div className="pl-v">
            <Seg k="style" />
            {live && <small className="pl-note">{(() => { const fx = styleFx(style); const a = Object.entries(fx).map(([st, v]) => STAT_N[st] + (v > 0 ? '↑' : '↓')).join(' '); return `每月 ${yuan(live.cost)}${a ? ' · ' + a : ''}`; })()}</small>}
            {sub.length > 0 && <button type="button" className={'pl-more' + (sel === 'sub' ? ' on' : '')} aria-expanded={sel === 'sub'} onClick={() => tog('sub')}>{sub.map(k => k === 'invest' ? '钱放在' : k === 'checkup' ? '体检' : '健身').join(' · ')}</button>}
          </div>
        </div>}
        {sel === 'sub' && <div className="pl-subs">
          {sub.map(k => <div key={k} className="pl-r sub">
            <span className="pl-k">{k === 'invest' ? '钱放在' : k === 'checkup' ? '体检' : '健身'}</span>
            <div className="pl-v"><Seg k={k} />{k === 'invest' && inv && <small className="pl-note">{inv}</small>}</div>
          </div>)}
        </div>}

        {planOf('par') != null && <div className="pl-r">
          <span className="pl-k">爸妈</span>
          <div className="pl-v"><Seg k="par" />{(() => { const t = PLANS.par.opts.find(o => o.k === planOf('par'))?.sub?.(); return t ? <small className="pl-note">{t}</small> : null; })()}</div>
        </div>}


        <ThisYear />
        <div className="pl-r">
          <span className="pl-k">每月</span>
          <div className="pl-v pl-led">
            <span><em>收入</em><b className="mono">{yuan(pm.income + pm.int)}</b></span>
            <span><em>支出</em><b className="mono">{yuan(pm.income + pm.int - pm.left)}</b></span>
            <span><em>结余</em><b className={'mono ' + (pm.left >= 0 ? 'money-up' : 'neg')}>{(pm.left >= 0 ? '+' : '−') + yuan(Math.abs(pm.left))}</b></span>
          </div>
        </div>
      </div>
    </section>
  );
}

/** 今年：可做可不做的事。成年以后在计划卡片里；小时候碰上的牌（捡到钱包、跟回家的小狗）挂在时间格子下面。什么都没有的时候：成年的写「—」，小时候整行不显示 */
export function ThisYear({ kid = false }: { kid?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [said, setSaid] = useState<{ k: string; t: string } | null>(null);
  const asked = useWant();
  const sel = asked && asked !== open ? asked : open;
  const tog = (k: string) => { want = null; setOpen(sel === k ? null : k); setSaid(null); };
  // 今年：碰上的牌在前（分量重的最前），做过的变灰留着；后面是想办的事。超过四件的，多出来的收在「还有几件」里
  const cards = [...(S.cards || [])].sort((a, b) => Number(a.k != null) - Number(b.k != null) || Number(!a.heavy) - Number(!b.heavy) || a.at - b.at);
  // 能做的在前，只差钱的其次，别的原因做不了的（银行不批、今年做过了）最后：原因只在点开以后写，签上只写「还差多少」
  const rank = (k: string) => { const st = actState(k); return st.ok ? 0 : st.why === '手头的钱不够' ? 1 : 2; };
  const wants = wantsShown().sort((a, b) => rank(a) - rank(b));
  const room = Math.max(1, 4 - cards.length), wantsShownNow = more ? wants : wants.slice(0, room), hidden = wants.length - wantsShownNow.length;
  const openCard = sel?.startsWith('c:') ? cards.find(c => c.id === sel.slice(2)) : null;
  const openWantK = sel?.startsWith('w:') && ACTS[sel.slice(2)] ? sel.slice(2) : null;
  if (kid && !cards.length) return null;
  return <>
    <div className="pl-r">
      <span className="pl-k">今年</span>
      <div className="pl-v yc">
        {!cards.length && !wants.length && <span className="pl-none">—</span>}
        {cards.map(c => <CardTag key={c.id} c={c} on={sel === 'c:' + c.id} onClick={() => tog('c:' + c.id)} />)}
        {wantsShownNow.map(k => {
          const st = actState(k), lack = st.why === '手头的钱不够' ? st.cost - liquidBalance() : 0;
          return <button key={k} type="button" className={'yc-t' + (sel === 'w:' + k ? ' on' : '') + (st.ok ? '' : ' off')} aria-expanded={sel === 'w:' + k} onClick={() => tog('w:' + k)}>
            {ACTS[k].n}{lack > 0 && <small>还差 {wan(lack)}</small>}
          </button>;
        })}
        {hidden > 0 && <button type="button" className="yc-t more" onClick={() => setMore(true)}>还有 {hidden} 件</button>}
      </div>
    </div>
    {openCard && <CardOpen c={openCard} />}
    {openWantK && <WantOpen k={openWantK} said={said?.k === openWantK ? said.t : null} onDone={t => setSaid({ k: openWantK, t })} />}
  </>;
}

/** 一张牌：碰上的带红点；做过的变灰；快到期的写还剩几个月 */
function CardTag({ c, on, onClick }: { c: Card; on: boolean; onClick: () => void }) {
  const left = c.until - nowM();
  return <button type="button" className={'yc-t card' + (c.k != null ? ' done' : c.heavy ? ' heavy' : '') + (on ? ' on' : '')} aria-expanded={on} onClick={onClick}>
    {c.k == null && <i />}{c.d.title.replace(/[？?]$/, '')}{c.k == null && left <= 3 && <small>还剩 {Math.max(1, left)} 个月</small>}
  </button>;
}

/** 点开的牌：事由一段，下面每个做法一行（代价、花多少、几率），点「这样做」才做；做过了写结果 */
function CardOpen({ c }: { c: Card }) {
  return <div className="yc-x">
    {c.d.body && c.k == null && <p className="yc-b">{c.d.body}</p>}
    {c.k != null ? <p className="yc-res">{c.res || '—'}</p> : c.d.choices.filter(o => !o.off).map(o => {
      const why = cardWhy(c, o.k), lack = why === '手头的钱不够' && o.cost ? o.cost - liquidBalance() : 0;
      return <div key={o.k} className="yc-o">
        <div className="yc-ol"><b>{o.label}</b>{o.sub && <small>{o.sub}</small>}</div>
        <div className="yc-om">{o.cost ? <span className="mono">{wan(o.cost)}</span> : null}{o.p != null && <Odds p={o.p} />}</div>
        {why ? <small className="dn">{lack > 0 ? `还差 ${wan(lack)}` : why}</small> : <button type="button" className="yc-go" onClick={() => game.card(c.id, o.k)}>这样做</button>}
      </div>;
    })}
  </div>;
}

/** 点开的想办的事：一句说明、效果、花多少、几率，点「去做」才做；做完写时间线上的那一句 */
export function WantOpen({ k, said, onDone }: { k: string; said: string | null; onDone: (t: string) => void }) {
  const A = ACTS[k], st = actState(k), lack = st.why === '手头的钱不够' ? st.cost - liquidBalance() : 0;
  const go = () => { const n0 = S.log.length; game.act(k); if (S.log.length > n0) onDone(S.log[0].t); };
  if (said) return <div className="yc-x"><p className="yc-res">{said}</p></div>;
  return <div className="yc-x">
    <div className="yc-o">
      <div className="yc-ol"><b>{A.d()}</b>{A.fx && <span className="yc-fx">{A.fx().map(t => <FxDot key={t} t={t} />)}</span>}</div>
      <div className="yc-om">{st.cost > 0 ? <span className="mono">{wan(st.cost)}</span> : A.self ? null : <span>不花钱</span>}{A.p && <Odds p={peek(A.p)} />}</div>
      {st.ok ? <button type="button" className="yc-go" onClick={go}>去做</button> : <small className="dn">{lack > 0 ? `还差 ${wan(lack)}` : st.why === '今年已经做过了' ? '今年做过了' : st.why}</small>}
    </div>
  </div>;
}
