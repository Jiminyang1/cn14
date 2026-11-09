// 档案封存：回看这一生。按分量排：最上面是离世那一幕，然后是小传、3–5 个岔路口（每个带「另一个你」：换一条路重走出来的一生）、
// 人生标签；人生大事、这一生的时间、感情线、同一秒建档的人、材料在后面；履历表、这一生的钱、一生曲线收在最下面的「档案附件」里
// （见 AGENTS.md「回看这一生」）。
import { useEffect, useState, type ReactNode } from 'react';
import { CAUSE, EDU_LV, LT, PBY, S, TAG_N, lifeTime, deathText, forkCount, forksOf, keyForks, loveLine, inheritedValue, lifeStory, lifeTags, loanBal, mainJob, lifeMajors, netWorth, persWords, shownZ, wan, wanM, willAfter, type Fork } from '../engine';
import { game } from '../game/controller';
import { forkPlan, type AltLife } from '../game/altlife';
import { loadPast } from '../game/storage';
import { Cell } from './BirthCert';
import { RunId } from './RunId';
import { Curve } from './Sidebar';
import { DocFolder, DocTimeline } from './Docs';
import { MonthlyLedger } from './Finance';
import { dots, fileNo } from './util';
import { FOCUS_C } from './Plan';
import { cardFork, cardInfo, cardPng } from './card';
import { useCopy } from './FileNo';

const RARE = ['', '', '少见', '罕见'];
const NO = '一二三四五六七八九十';

function EndSec({ no, title, meta, className, children }: { no: number; title: string; meta?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={'end-sec' + (className ? ' ' + className : '')}>
      <div className="sec"><span className="no">{NO[no - 1]}</span><h3>{title}</h3>{meta != null && <small>{meta}</small>}</div>
      {children}
    </section>
  );
}

// 「另一个你」：列哪几个岔路口，要先把每个岔路口没走的路都走一遍，看另一个你和这一生差得多不多（game/altlife.ts 的 forkPlan）。
// 一条约几十毫秒，一生三十来条：在浏览器空闲的时候一条一条走，不卡住页面；都走完了再把挑出来的岔路口一起显示
// （先按分量列、算完再换，正读着的那几行会突然变掉）。只在结局页打开时算一次；引擎在算的时候临时换掉全局的 S，算完换回来
type Alts = Record<number, AltLife[] | null>; // null：这一局对不上，算不出来
const idle = (f: () => void) => {
  const w = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  if (w.requestIdleCallback) { const id = w.requestIdleCallback(f, { timeout: 500 }); return () => w.cancelIdleCallback?.(id); }
  const id = window.setTimeout(f, 30); return () => window.clearTimeout(id);
};
interface Picks { forks: Fork[]; alts: Alts; walked: number; ready: boolean }
function usePicks(): Picks {
  // 没有局日志（读不出这一局的输入）、算的时候出了错：按分量列，不写另一个你
  const plain = (): Picks => { const forks = keyForks(S); return { forks, alts: Object.fromEntries(forks.map((_, n) => [n, null])), walked: forksOf(S).length, ready: true }; };
  const [st, setSt] = useState<Picks>(() => game.run && S.death ? { forks: [], alts: {}, walked: forksOf(S).length, ready: false } : plain());
  useEffect(() => {
    const run = game.run, me = S;
    if (st.ready || !run) return;
    const plan = forkPlan(run, me);
    let cancel = () => {};
    const step = () => {
      if (S !== me) return;
      try {
        if (!plan.step()) { cancel = idle(step); return; }
        const ps = plan.result();
        setSt({ forks: ps.map(p => p.f), alts: Object.fromEntries(ps.map((p, n) => [n, p.alts])), walked: plan.walked, ready: true });
      } catch { setSt(plain()); }
    };
    cancel = idle(step);
    return () => cancel();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return st;
}

function ForkRow({ f, alts }: { f: Fork; alts: AltLife[] | null | undefined }) {
  const [sel, setSel] = useState<string | null>(null);
  const shown = alts ? alts.find(x => x.k === sel) || alts[0] : null;
  // 走出来一样的几条路合成了一条（labels）：几个选项都指向它
  const byLabel = new Map((alts || []).flatMap(x => (x.labels || [x.label]).map(l => [l, x] as const)));
  return (
    <li>
      <div className="fk-h"><span className="mono">{f.a}岁</span><b>{f.title}</b></div>
      <p className="fk-pick"><span className="chop">定</span>{f.pick}</p>
      {f.res && <p className="fk-res">{f.res}</p>}
      <div className="fk-alt">
        <span>没走的路</span>
        {f.alt.map(l => {
          const x = byLabel.get(l);
          return x ? <button key={l} type="button" className={'fk-road' + (x === shown ? ' on' : '')} aria-pressed={x === shown} onClick={() => setSel(x.k)}>{l}</button>
            : <span key={l} className="fk-road off">{l}</span>;
        })}
      </div>
      {alts !== null && <p className="fk-other" aria-live="polite"><b>另一个你</b>{shown ? shown.line : <span className="fk-wait">……</span>}</p>}
    </li>
  );
}

// ===== 分享 =====
// 卡片在「另一个你」都算完以后，空闲的时候先画好：点「分享」时马上交给系统的分享（Web Share API 要在点击的那一下调用，
// 等字体、画图耽误久了会被浏览器拒绝）。不支持分享文件的（电脑上）就下载 PNG
function useCard(forks: Fork[], alts: Alts, ready: boolean) {
  const [png, setPng] = useState<Blob | null>(null);
  const info = () => cardInfo(S, { fork: cardFork(forks, alts), day: game.run?.day });
  useEffect(() => {
    if (!ready) return;
    let live = true;
    const cancel = idle(() => { cardPng(info()).then(b => { if (live) setPng(b); }, () => {}); });
    return () => { live = false; cancel(); };
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return { png, make: () => cardPng(info()) };
}
function save(b: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function ShareBtn({ forks, alts, ready }: { forks: Fork[]; alts: Alts; ready: boolean }) {
  const card = useCard(forks, alts, ready);
  const [busy, setBusy] = useState(false);
  const share = async () => {
    let b = card.png;
    if (!b) { setBusy(true); try { b = await card.make(); } finally { setBusy(false); } }
    if (!b) return;
    const name = `14亿分之1-${S.name}-${fileNo(S)}.png`, file = new File([b], name, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    save(b, name);
  };
  return <button className="btn" type="button" disabled={busy} aria-busy={busy} onClick={share}>分享</button>;
}
// 复制链接：打开就预填好这个档案号（首页的 ?no=）
function LinkBtn() {
  const [done, copy] = useCopy();
  return <button className="btn" type="button" onClick={() => copy(`${location.origin}${location.pathname}?no=${fileNo(S)}`)}>{done ? '已复制' : '复制链接'}</button>;
}

export function End() {
  const [words, setWords] = useState('');
  const [allMajors, setAllMajors] = useState(false);
  const d = S.death, p = PBY[S.born], lt = LT();
  const longer = lt.l[Math.min(120, d.age + 1)];
  const kids = S.fam.kids, he = S.sex === 'M' ? '他' : '她';
  const leave = (then: () => void) => { game.saveLastWords(words.trim()); then(); };
  // 出生地以出生登记表为准：随迁子女出生在父母打工的城市，不是户口所在的老家（S.home）
  const bornAt = S.docs.find(x => x.k === 'birth').rows.find(r => r[0] === '出生地')[1];
  const cashflow = S.cashflow;
  const { forks, alts, walked, ready } = usePicks();
  const story = lifeStory(S), tags = lifeTags(S), majors = lifeMajors(S), loves = loveLine(S);
  const after = willAfter(S); // 晚年立的遗嘱，你走以后怎么样了
  // 收集过的人生标签：所有封存过的档案（这一生在 game.finish 里已经存进去了）
  const seen = new Set(loadPast().flatMap(x => x.tags || []));
  const shownMajors = allMajors ? majors : majors.slice(0, 12);
  const time = lifeTime(S), timeAll = time.reduce((t, x) => t + x.y, 0);
  let no = 0;
  return (
    <div className="wrap narrow">
      <div className="folder sealed">
        <div className="folder-tab">人生档案 · <span className="mono">No. {fileNo(S)}</span></div>
        <div className="folder-body">
          <p className="eyebrow">{S.birthYear}年{S.birthMonth}月 — {d.year}年{d.month ? d.month + '月' : ''} · 享年{d.age}岁</p>
          <div className="end-h">{S.name}</div>
          <p className="end-scene">{deathText(S)}</p>
          {after && <p className="end-after">{after}</p>}
          <p className="end-odds">同一年在{p.n}出生的{S.sex === 'M' ? '男孩' : '女孩'}里，大约 {Math.round(longer * 100)}% 会活得比{he}更久。</p>
        </div>
        <div className="seal seal-lg stamp-in">档案<br />封存</div>
      </div>
      {d.cause === 'suicide' && <p className="help">如果你也正在经历很难熬的时候，请拨打全国心理援助热线 <b>12356</b>，或者告诉身边一个你信任的人。</p>}

      <EndSec no={++no} title="生平" className="end-story">
        {story.map((s, i) => <p key={i}>{s}</p>)}
      </EndSec>

      {(!ready || forks.length > 0) && <EndSec no={++no} title="岔路口" meta={ready && walked > forks.length ? forkCount(walked, forks.length) : null}>
        {ready ? <ul className="forks">
          {forks.map((f, i) => <ForkRow key={`${f.a}-${f.id}-${f.t}`} f={f} alts={alts[i]} />)}
        </ul> : <p className="fk-wait">……</p>}
      </EndSec>}

      {tags.length > 0 && <EndSec no={++no} title="人生标签" meta={`见过 ${seen.size} / ${TAG_N} 种`}>
        <div className="tags">
          {tags.map(t => <span key={t.k} className={'tag r' + t.r} title={t.d}><b>{t.n}</b>{RARE[t.r] && <i>{RARE[t.r]}</i>}{t.d && <small>{t.d}</small>}</span>)}
        </div>
      </EndSec>}

      {majors.length > 0 && <EndSec no={++no} title="人生大事" meta={`${majors.length} 件`}>
        <ol className="majors">
          {shownMajors.map((e, i) => <li key={i} className={e.k}><span className="mono">{e.a}岁</span><p>{e.t}</p></li>)}
        </ol>
        {majors.length > shownMajors.length && <button className="btn" type="button" onClick={() => setAllMajors(true)}>还有 {majors.length - shownMajors.length} 件</button>}
      </EndSec>}

      {timeAll >= 3 && <EndSec no={++no} title="这一生的时间" meta="六岁以后的空闲时间">
        <div className="tbar" role="img" aria-label={time.map(t => `${t.n}${Math.round(t.y)}年`).join('，')}>
          {time.map(t => <span key={t.k} style={{ width: `${t.y / timeAll * 100}%`, background: FOCUS_C[t.k] || 'var(--muted)' }} />)}
        </div>
        <div className="tlegend">{time.map(t => <span key={t.k}><i style={{ background: FOCUS_C[t.k] || 'var(--muted)' }} />{t.n} {Math.round(t.y)}年</span>)}</div>
      </EndSec>}

      {loves.length > 0 && <EndSec no={++no} title="感情线">
        <ol className="loveline">
          {loves.map((l, i) => <li key={i} className={l.k}><span className="mono">{l.a}岁</span><b>{l.name}</b><span>{l.t}</span></li>)}
        </ol>
      </EndSec>}

      <EndSec no={++no} title="同一秒建档的人">
        <table className="cmp">
          <thead><tr><th></th><th>出生</th><th>学历</th><th>工作</th><th>享年</th></tr></thead>
          <tbody>
            <tr><td><b>{S.name}</b></td><td>{bornAt}</td><td>{EDU_LV[S.edu]}</td><td>{mainJob(S) || '—'}</td><td>{d.age}岁</td></tr>
            {S.comps.map((c, i) => <tr key={i}><td>{c.name}</td><td>{c.place}</td><td>{EDU_LV[c.edu]}</td><td>{c.job || '—'}</td><td>{c.death.age}岁 · {CAUSE[c.death.cause]}</td></tr>)}
          </tbody>
        </table>
        <p className="small muted" style={{ margin: 0 }}>没有人选择过自己在哪里出生。</p>
      </EndSec>

      {(S.docs || []).length > 0 && <EndSec no={++no} title="档案里的材料" meta={`${(S.docs || []).length} 份`}>
        <DocTimeline />
      </EndSec>}

      <div className="end-sec">
        <h4>最后，你想对{he}说一句话吗？</h4>
        <textarea maxLength={300} placeholder="只保存在这个浏览器里" value={words} onChange={e => setWords(e.target.value)} />
      </div>
      <div className="end-actions">
        <button className="stamp-btn" onClick={() => leave(() => game.bornNow())}>再出生一次</button>
        <button className="btn" onClick={() => leave(() => game.again())}>用这个档案号再来一次</button>
        <ShareBtn forks={forks} alts={alts} ready={ready} />
        <LinkBtn />
        <button className="btn" onClick={() => leave(() => game.show('home'))}>回到首页</button>
        <button className="btn" title="局 ID、种子、每一次选择和完整状态，反馈问题时附上" onClick={() => game.exportRun()}>导出这一局的日志</button>
      </div>

      <details className="end-more">
        <summary>档案附件：履历表、这一生的钱、一生曲线、证件</summary>
        <div className="form-doc end-sec">
          <h2 className="form-title">履历表</h2>
          <div className="ftable">
            <Cell k="出生" v={bornAt} wide />
            <Cell k="家境" v={<span className="dots">{dots(S.q)}</span>} /><Cell k="学历" v={EDU_LV[S.edu]} /><Cell k="做得最久的工作" v={mainJob(S) || '—'} />
            <Cell k="生活过的城市" v={S.places.join('、')} wide />
            <Cell k="婚姻" v={S.fam.partner ? (S.fam.partner.alive ? '已婚' : '丧偶') : S.flags.divorced ? '离异' : '未婚'} />
            <Cell k="孩子" v={kids.length ? kids.length + '个' : '没有'} /><Cell k="房子" v={S.house ? S.house.city : '没有'} />
            {S.pers && S.age >= 3 && <Cell k="性格" v={persWords(shownZ(), 3).join('、') || '平和'} wide />}
            <Cell k="存款最多的时候" v={wan(S.stats.maxMoney)} /><Cell k="离开时的存款" v={wan(S.money)} /><Cell k="退休金" v={S.pension ? wanM(S.pension) : '—'} />
            <Cell k="其他欠款" v={wan(S.debt || 0)} /><Cell k="继承房产权益" v={wan(inheritedValue())} /><Cell k="净资产" v={wan(netWorth())} />
            <Cell k="剩余房贷" v={wan(loanBal())} /><Cell k="公积金余额" v={wan(S.hpf || 0)} />
          </div>
        </div>
        {cashflow && <div className="sheet end-sec">
          <h4 className="sheet-title">这一生的钱</h4>
          <div className="ftable">
            <Cell k="累计家庭到手收入" v={wan(cashflow.income)} />
            <Cell k="累计日常消费与房租" v={wan(cashflow.spending)} />
            <Cell k="现金偿还房贷" v={wan(cashflow.mortgage)} />
            <Cell k="偿还其他欠款" v={wan(cashflow.debtRepaid)} />
            <Cell k="事件、资产转账及利息净额" v={wan(S.money - cashflow.income + cashflow.spending + cashflow.mortgage + cashflow.debtRepaid)} />
            <Cell k="最终可用现金" v={wan(S.money)} />
          </div>
          <p className="account-note">家庭到手收入含配偶、养老金和返聘；日常消费与房租不含买房、医疗等事件。公积金直接还贷不计入现金支出，继承后未出售的房产不计入现金。</p>
          <h4>逐月收支</h4>
          <MonthlyLedger embedded />
        </div>}
        <div className="sheet end-sec"><h4 className="sheet-title">一生曲线</h4><Curve W={680} H={170} /></div>
      </details>
      <DocFolder />
      <p className="small muted" style={{ marginTop: 10 }}><RunId /></p>
    </div>
  );
}
