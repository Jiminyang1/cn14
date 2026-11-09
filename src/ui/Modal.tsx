// 弹窗：抉择单（含高考、考研的志愿表）。选定后在那一行盖一个「已定」章，再结算。
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { GK_ROWS, S, calMonth, calYear, gkApps, gkFit, gkKey, gkMajors, gkOdds, gkSchoolLabel, type Decision, type GkRow, type Pending } from '../engine';
import { game } from '../game/controller';
import { Odds } from './Odds';
import { Pick } from './Pick';
import { Photo, decScene } from './Photo';
import { fileNo } from './util';
import './actions.css';

const STAMP_MS = 420;            // 盖章动画
const AUTO_SHOW_MS = 900;        // 自动抉择：先停一下，再标出选项
const AUTO_PICK_MS = 700;        // 标出以后再结算

/** 盖章并结算：返回 [已选的 k, 选择函数] */
function useChoose(): [string | null, (k: string) => void] {
  const [picked, setPicked] = useState<string | null>(null);
  const busy = useRef(false);
  const choose = (k: string) => {
    if (busy.current) return;
    busy.current = true;
    setPicked(k);
    setTimeout(() => game.decide(k), STAMP_MS);
  };
  return [picked, choose];
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const when = () => `${calYear()}.${pad2(calMonth())} · ${S.age} 周岁`;

/** 抉择单的头：栏目字、标题、日期；正文和附注，有配图的话放在右边 */
function Head({ k, title, children, photo }: { k: string; title: string; children?: ReactNode; photo?: ReactNode }) {
  return <>
    <div className="ds-h"><span className="k">{k}</span><h3 id="ds-title">{title}</h3><span className="meta">{when()}</span></div>
    <div className="ds-body"><div>{children}</div>{photo}</div>
  </>;
}
/** 资料卡和附注：放在正文和配图下面，占满整行。一个人的卡片一行放两项（长的独占一行），相亲的两个人并排成三列 */
function Card({ d }: { d: Decision }) {
  const pair = !!d.card?.some(r => r[2] != null);
  return <>
    {d.card && <div className={'pcard' + (pair ? '' : ' kv')}>{d.card.map(([k, v, v2], i) => pair
      ? <div key={i} className={'row r2' + (i === 0 ? ' hd' : '')}><span className="k">{k}</span><span className="v">{v}</span><span className="v">{v2}</span></div>
      : <div key={i} className={'row' + (v.length > 9 ? ' w' : '')}><span className="k">{k}</span><span className="v">{v}</span></div>)}</div>}
    {d.fact && <p className="fact"><b>附注</b>{d.fact}</p>}
  </>;
}

/** 选项：一行一个，选中的那一行盖章 */
// p：这一项「成了」的几率，画在右侧（Odds.tsx）
function Choice({ n, on, picked, disabled, onClick, children, p }: { n: number; on: boolean; picked: boolean; disabled?: boolean; onClick: () => void; children: ReactNode; p?: number }) {
  return (
    <button type="button" className={on ? 'pick' : undefined} aria-pressed={on} disabled={disabled} onClick={onClick}>
      <span className="n">{pad2(n)}</span>{p == null ? <span>{children}</span> : <span className="ch-p"><span>{children}</span><Odds p={p} /></span>}
      {picked ? <span className="seal stamp-in">已定</span> : <span />}
    </button>
  );
}

function AutoFoot() {
  return (
    <div className="ds-foot">
      <span>{S.auto ? '自动抉择中…' : ''}</span>
      <label className="chk"><input type="checkbox" checked={!!S.auto} onChange={e => game.setAuto(e.target.checked)} /> 之后自动抉择</label>
    </div>
  );
}

type Extra = { label: string; sub?: string; onClick: () => void };
// extras：排在最后、不盖章的几项（高考的「自己一个个填」「换一个专业」：点了换一张单子）。
// next：点了不结算、换成下一张单子的那几项（高考第一张上的学校：接着选读什么）
function DecisionSheet({ P, photo, extras = [], next, head }: { P: Extract<Pending, { type: 'dec' }>; photo: ReactNode; extras?: Extra[]; next?: (k: string) => boolean; head?: { k: string; title: string; body: string; choices: { k: string; label: string; sub?: string; p?: number }[] } }) {
  const d = P.d;
  const [picked, choose] = useChoose();
  const [hint, setHint] = useState<string | null>(null);
  useEffect(() => {
    if (!S.auto || head) return;
    const k = game.autoChoice(P); // 同一个弹窗只抽一次，抽过会记进局日志
    let t2: number;
    const t1 = window.setTimeout(() => { setHint(k); t2 = window.setTimeout(() => choose(k), AUTO_PICK_MS); }, AUTO_SHOW_MS);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [P]); // eslint-disable-line react-hooks/exhaustive-deps
  const on = picked || hint, cs = head ? head.choices : d.choices;
  return <>
    <Head k={head ? head.k : '抉择'} title={head ? head.title : d.title} photo={photo}><p>{head ? head.body : d.body}</p></Head>
    {!head && <Card d={d} />}
    <div className="ds-ask"><b>请选择一项</b></div>
    <div className="choices">
      {cs.map((c, i) => (
        <Choice key={c.k} n={i + 1} on={on === c.k} picked={picked === c.k} disabled={(c as { off?: boolean }).off} p={c.p} onClick={() => { if (!next?.(c.k)) choose(c.k); }}>
          <span className="lb">{c.label}</span>{c.sub && <small>{c.sub}</small>}
        </Choice>
      ))}
      {extras.map((x, i) => <Choice key={x.label} n={cs.length + i + 1} on={false} picked={false} disabled={!!picked} onClick={x.onClick}>
        <span className="lb">{x.label}</span>{x.sub && <small>{x.sub}</small>}
      </Choice>)}
    </div>
    <AutoFoot />
  </>;
}

// 别的两步的抉择（毕业去向的「考研」→ 考哪所、考什么）：ctx.next 里有的那几项，点了换成第二张（一行两个选择框的志愿表，PairForm）；
// 定下的是「第一张的 k|第二张的 k」
function TwoStep({ P, photo }: { P: Extract<Pending, { type: 'dec' }>; photo: ReactNode }) {
  const [base, setBase] = useState<string | null>(null);
  const nx = P.d.ctx?.next || {}, s = base ? nx[base] : null;
  if (s?.pair) return <PairForm key={base} P={P} photo={photo} base={base!} s={s} back={() => setBase(null)} />;
  return <DecisionSheet key="first" P={P} photo={photo} next={k => { if (!nx[k]) return false; setBase(k); return true; }} />;
}

type PairS = { title: string; body: string; pair: { a: { label: string; opts: { k: string; label: string; p?: number }[] }; b: { label: string; opts: { k: string; label: string }[] }; p: Record<string, number>; d: string } };
/** 一行两个选择框（考研：学校、专业），右边是这一对的几率；提交的那一下是「base|a|b」 */
function PairForm({ P, photo, base, s, back }: { P: Extract<Pending, { type: 'dec' }>; photo: ReactNode; base: string; s: PairS; back: () => void }) {
  const { a, b, p, d } = s.pair, [a0, b0] = d.split('|');
  const [x, setX] = useState(a0), [y, setY] = useState(b0);
  const [picked, choose] = useChoose();
  const k = `${base}|${x}|${y}`, odds = p[`${x}|${y}`];
  return <>
    <Head k="抉择" title={s.title} photo={photo}><p>{s.body}</p></Head>
    <div className="ds-ask"><b>填报志愿</b></div>
    <div className="gkf">
      <div className="gkf-row one">
        <Pick label={a.label} value={x} disabled={!!picked} opts={a.opts} onChange={setX} />
        <Pick label={b.label} value={y} disabled={!!picked} opts={b.opts} onChange={setY} />
        {odds != null ? <Odds p={odds} /> : <span />}
      </div>
    </div>
    <div className="ds-ask"><b>请选择一项</b></div>
    <div className="choices">
      <Choice n={1} on={picked === k} picked={picked === k} disabled={!!picked} onClick={() => choose(k)}><span className="lb">报名</span></Choice>
      <Choice n={2} on={false} picked={false} disabled={!!picked} onClick={back}><span className="lb">回去重选</span></Choice>
    </div>
    <AutoFoot />
  </>;
}

// 高考的志愿表（引擎的 content/gaokao.ts）：冲、稳、保三行，每一行只能挑自己那一档的两三所学校、这所学校的六七个专业，右边是录到这个专业的几率；
// 一行一行投，第一行够得上的录取。冲那一行可以不填。三行都可能落空、不服从调剂可能退档的，下面写一句。
// 提交的那一下是一条输入：「冲;稳;保」（不服从调剂的加「|x」）；还有复读、不读了
const ROW_N: Record<string, string> = { 冲: '冲', 稳: '稳', 保: '保底' };
export function GkForm({ P, photo }: { P: Extract<Pending, { type: 'dec' }>; photo: ReactNode }) {
  const d = P.d, c = d.ctx, us: any[] = c.us, slots: number[][] = c.slots;
  const [rows, setRows] = useState<GkRow[]>(() => c.d.map((r: GkRow) => r && { ...r }));
  const [adjust, setAdjust] = useState(true);
  const [picked, choose] = useChoose();
  const set = (j: number, r: GkRow) => setRows(xs => xs.map((x, k) => k === j ? r : x));
  const o = gkOdds(gkApps(us, rows), c.score, adjust), filled = rows.some(Boolean);
  const sub = gkKey(rows, adjust), others = d.choices.filter(x => !x.k.includes(':'));
  return <>
    <Head k="抉择" title={d.title} photo={photo}><p>{d.body}</p></Head>
    <Card d={d} />
    <div className="ds-ask"><b>填报志愿</b></div>
    <div className="gkf">
      {GK_ROWS.map((g, j) => {
        const r = rows[j], ms = r ? gkMajors(us[r.i], c.score, c.hi, c.order, c.want) : [], p = r ? ms.find(m => m.n === r.major)?.p : undefined;
        const opts = slots[j].map(i => ({ k: String(i), label: gkSchoolLabel(us[i]), p: us[i].p }));
        return (
          <div className="gkf-row" key={g}>
            <span className="gkf-g">{ROW_N[g]}</span>
            <Pick label={`${ROW_N[g]}：学校`} value={r ? String(r.i) : ''} disabled={!!picked || !opts.length}
              opts={[...opts, { k: '', label: g === '冲' ? '不冲' : '不填' }]}
              onChange={k => set(j, k === '' ? null : { i: +k, major: gkFit(us[+k], c.score, c.hi, c.order, r?.major, c.want) })} />
            <Pick label={`${ROW_N[g]}：专业`} value={r?.major ?? ''} disabled={!!picked || !r}
              opts={ms.map(m => ({ k: m.n, label: m.n, p: m.p }))} onChange={k => r && set(j, { i: r.i, major: k })} />
            {p != null ? <Odds p={p} /> : <span />}
          </div>
        );
      })}
      {filled && o.slip >= 0.02 && <p className="gkf-if">填的这几所要是都没够上，就滑档了，只能等征集志愿或者复读。</p>}
      {filled && !adjust && o.rej >= 0.02 && <p className="gkf-if">不服从调剂：分数够上了学校、没够上报的专业，会被退档，后面的志愿也不再投，只能等征集志愿或者复读。</p>}
    </div>
    <label className="chk gkf-tj"><input type="checkbox" checked={adjust} disabled={!!picked} onChange={e => setAdjust(e.target.checked)} /> 服从专业调剂</label>
    <div className="ds-ask"><b>请选择一项</b></div>
    <div className="choices">
      <Choice n={1} on={picked === sub} picked={picked === sub} disabled={!!picked || !filled} onClick={() => choose(sub)}><span className="lb">提交志愿</span></Choice>
      {others.map((x, j) => <Choice key={x.k} n={j + 2} on={picked === x.k} picked={picked === x.k} disabled={!!picked} onClick={() => choose(x.k)}>
        <span className="lb">{x.label}</span>
      </Choice>)}
    </div>
    <AutoFoot />
  </>;
}

// 抉择的结果（game.result）：同一张抉择单翻到「结果」这一页，写这一下发生了什么，附注照写；点「继续」才往下走
function Result({ R }: { R: NonNullable<typeof game.result> }) {
  const sc = R.scene && decScene(R.scene), photo = sc ? <Photo {...sc} /> : null, f = R.es.find(e => e.f)?.f;
  return <>
    <Head k="结果" title={R.title} photo={photo}>{R.es.map((e, i) => <p key={i} className={e.k === 'good' || e.k === 'bad' ? 'res-' + e.k : undefined}>{e.t}</p>)}</Head>
    {f && <p className="fact"><b>附注</b>{f}</p>}
    <div className="choices">
      <Choice n={1} on={false} picked={false} onClick={() => game.closeResult()}><span className="lb">继续</span></Choice>
    </div>
  </>;
}

export function Modal() {
  const R = game.result;
  if (R) return (
    <div className="modal">
      <div className="ds" key={'res' + R.id + S.age}>
        <span className="ftab"><b>抉择单</b><span className="mono">No. {fileNo(S)}</span></span>
        <div className="ds-sheet" role="dialog" aria-modal="true" aria-labelledby="ds-title"><Result R={R} /></div>
      </div>
    </div>
  );
  const P = S.pending;
  if (!P || game.hidden === game.pendingKey()) return null; // 收起来了：页面上浮着「等待抉择」（Actions.tsx 的 PendingFloat），点了再打开
  const scene = decScene(P);
  const photo = scene ? <Photo {...scene} /> : null;
  const body = P.d.form === 'zhiyuan' && !S.auto && P.d.ctx?.d ? <GkForm P={P} photo={photo} />
    : P.d.ctx?.next && Object.keys(P.d.ctx.next).length && !S.auto ? <TwoStep P={P} photo={photo} />
    : <DecisionSheet P={P} photo={photo} />;
  // 第几份抉择单：已经做过的抉择数 + 1（只读日志，不碰随机数）
  const no = S.log.reduce((n, e) => n + (e.k === 'choice' ? 1 : 0), 0) + 1;
  // key：每个新的抉择重新挂载，状态不会串
  return (
    <div className="modal">
      <div className="ds" key={P.id + S.age}>
        <span className="ftab"><b>抉择单</b><span className="mono">No. {fileNo(S)} · 第 {pad2(no)} 份</span></span>
        <div className="ds-sheet" role="dialog" aria-modal="true" aria-labelledby="ds-title">
          {/* 右上角的 ×：先关上看看左右的情况。抉择没定，游戏一直停着，必须回来选（页面上浮着的「等待抉择」，或者按 ▶） */}
          {!S.auto && <button type="button" className="ds-x" aria-label="先关上，稍后再选" title="先关上，看看左右的情况；这件事还得选，点页面上的「等待抉择」回来" onClick={() => game.hideDec()}>×</button>}
          {body}
        </div>
      </div>
    </div>
  );
}
