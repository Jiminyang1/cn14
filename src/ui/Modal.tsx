// 弹窗：抉择单（含高考填报志愿）。选定后在那一行盖一个「已定」章，再结算。
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { GK_FIELDS, MAJOR_LIST, NO_TIAOJI, S, TIER_N, calMonth, calYear, groupLine, majorP, majorsOf, type Decision, type Pending } from '../engine';
import { game } from '../game/controller';
import { Odds } from './Odds';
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
// next：点了不结算、换成下一张单子的那几项（高考第一张上的专业：接着选去哪读）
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

// 高考两张单子（引擎的 content/gaokao.ts）：第一张「想学什么」，选了专业（或「先看学校」）换成第二张「去哪读」；
// 第二张最后是「自己一个个填」（逐个学校填的表）。只有最后定下的那一下是一条输入：「第一张的 k|第二张」
function Zhiyuan({ P, photo }: { P: Extract<Pending, { type: 'dec' }>; photo: ReactNode }) {
  const [base, setBase] = useState<string | null>(null);
  const [self, setSelf] = useState(false);
  const c = P.d.ctx;
  // key：换一张单子就重新挂载，盖章的状态不会串
  if (base && self) return <ZhiyuanForm key={'self' + base} P={P} photo={photo} base={base} back={() => setSelf(false)} />;
  if (base) return <GkSchools key={base} P={P} photo={photo} base={base} back={() => setBase(null)} self={() => setSelf(true)} />;
  return <DecisionSheet key="major" P={P} photo={photo} next={k => { if (!c.opts?.[k]) return false; setBase(k); return true; }} />;
}

// 别的两步的抉择（毕业去向的「考研」→「考什么」）：ctx.next 里有的那几项，点了换成第二张；定下的是「第一张的 k|第二张的 k」
function TwoStep({ P, photo }: { P: Extract<Pending, { type: 'dec' }>; photo: ReactNode }) {
  const [base, setBase] = useState<string | null>(null);
  const nx = P.d.ctx?.next || {}, s = base ? nx[base] : null;
  if (s) return <DecisionSheet key={base} P={P} photo={photo} extras={[{ label: '回去重选', onClick: () => setBase(null) }]}
    head={{ k: '抉择', title: s.title, body: s.body, choices: s.opts.map((o: { k: string; label: string; p?: number }) => ({ k: `${base}|${o.k}`, label: o.label, p: o.p })) }} />;
  return <DecisionSheet key="first" P={P} photo={photo} next={k => { if (!nx[k]) return false; setBase(k); return true; }} />;
}

/** 第二张「去哪读」：这个专业能去的几所学校（冲、稳、保、离家近），选一所就定了 */
export function GkSchools({ P, photo, base, back, self }: { P: Extract<Pending, { type: 'dec' }>; photo: ReactNode; base: string; back: () => void; self: () => void }) {
  const c = P.d.ctx, opts = c.opts[base] || [];
  const head = {
    k: '志愿', title: '去哪读',
    body: `${c.score}分，全省前${(c.rank * 100).toFixed(c.rank < 0.01 ? 2 : 1)}%。${c.head?.[base] || ''}`,
    choices: opts.map((o, i) => ({ k: `${base}|${i}`, label: o.label, p: o.p })),
  };
  const extras: Extra[] = [];
  if (c.cands.length) extras.push({ label: '自己一个个填', onClick: self });
  extras.push({ label: '回去重选', onClick: back });
  return <DecisionSheet P={P} photo={photo} head={head} extras={extras} />;
}

// 填报志愿：从冲/稳/保里按顺序勾选最多 3 个学校，每个学校选一个专业，再决定是否服从调剂。
// 从第二张进来的：想学的那个专业，学校里有的就先选上
function ZhiyuanForm({ P, photo, base, back }: { P: Extract<Pending, { type: 'dec' }>; photo: ReactNode; base: string; back: () => void }) {
  // 想学的：第一张选的大类里的专业（GK_FIELDS），学校里有的就先选上，热门的在前
  const d = P.d, c = d.ctx, field = GK_FIELDS.find(f => 'mj:' + f.n === base)?.ms || [];
  const [order, setOrder] = useState<number[]>([]);
  // 默认：想学的专业；没有的话，够得着的专业里排在最前的（专业表大致按热门程度排）；都够不着就选把握最大的
  const [majors, setMajors] = useState<Record<number, string>>(() => Object.fromEntries(c.cands.map((u, i) => {
    const ms = majorsOf(u), ok = ms.find(m => field.includes(m.n) && majorP(c.score, u, m) >= 0.3) || ms.find(m => field.includes(m.n)) || ms.find(m => majorP(c.score, u, m) >= 0.5);
    return [i, (ok || ms.reduce((a, b) => majorP(c.score, u, b) > majorP(c.score, u, a) ? b : a)).n];
  })));
  const [adjust, setAdjust] = useState(true);
  const [picked, choose] = useChoose();
  const toggle = (i: number, checked: boolean) => setOrder(o => checked ? (o.length >= 3 ? o : [...o, i]) : o.filter(x => x !== i));
  const submit = () => choose(base + '|apply:' + JSON.stringify({ apps: order.map(i => ({ i, major: majors[i] })), adjust }));
  const group = (g: string, title = g) => {
    const rows = c.cands.map((u, i) => [u, i]).filter(([u]) => u.group === g);
    if (!rows.length) return null;
    return <div key={g}><h4 className="zy-g">{title}</h4>{rows.map(([u, i]) => {
      const k = order.indexOf(i), m = MAJOR_LIST.find(x => x.n === majors[i]) || majorsOf(u)[0];
      return (
        <div key={i} className={'zy-row' + (k >= 0 ? ' on' : '')}>
          <label>
            <input type="checkbox" checked={k >= 0} onChange={e => toggle(i, e.target.checked)} />
            <span className="zy-ord">{k >= 0 ? `第${k + 1}志愿 ` : ''}</span>
            <b>{u.name}</b> <span className="tag">{TIER_N[u.tier]}</span><br />
            <small>{u.city} · {u.prov === S.home.p ? '本省' : '外省'}{u.fee ? ' · 学费高' : ''} · 去年最低投档线约 {u.line} 分 · {u.nt ? '这个专业' : '这个专业所在的组'}约 {groupLine(u, m)} 分</small>
          </label>
          <select value={majors[i]} onChange={e => setMajors(m => ({ ...m, [i]: e.target.value }))}>
            {majorsOf(u).map(m => <option key={m.n} value={m.n}>{m.n} · 约{u.ml?.[m.n] ?? u.line}分</option>)}
          </select>
        </div>
      );
    })}</div>;
  };
  const noTj = NO_TIAOJI.has(S.home.p);
  return <>
    <Head k="志愿" title="自己填" photo={photo}><p>{c.score}分，全省前{(c.rank * 100).toFixed(c.rank < 0.01 ? 2 : 1)}%。{noTj ? '本省按专业投档，没有调剂。' : ''}</p></Head>
    <div className="zy">{group('冲')}{group('稳')}{group('保')}{group('', '其他')}</div>
    {!noTj && <label className="chk" style={{ marginTop: 10 }}><input type="checkbox" checked={adjust} onChange={e => setAdjust(e.target.checked)} /> 服从专业调剂（不服从的话，专业没录上会被退档）</label>}
    <div className="ds-ask"><b>请选择一项</b></div>
    <div className="choices">
      <Choice n={1} on={!!picked} picked={!!picked} disabled={!order.length || !!picked} onClick={submit}>
        <span className="lb">提交志愿</span><small>{order.length ? `已填 ${order.length} 个志愿` : '先勾选至少一个学校'}</small>
      </Choice>
      <Choice n={2} on={false} picked={false} disabled={!!picked} onClick={back}>
        <span className="lb">返回</span>
      </Choice>
    </div>
    <AutoFoot />
  </>;
}

export function Modal() {
  const P = S.pending;
  if (!P || game.hidden === game.pendingKey()) return null; // 收起来了：页面上浮着「等待抉择」（Actions.tsx 的 PendingFloat），点了再打开
  const scene = decScene(P);
  const photo = scene ? <Photo {...scene} /> : null;
  const body = P.d.form === 'zhiyuan' && !S.auto ? <Zhiyuan P={P} photo={photo} />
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
