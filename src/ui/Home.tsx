// 首页。第一屏只讲那个钩子：14 亿分之 1，随机出生在中国的某个角落，只有一次的一生；旁边是今日人生（今天所有人都出生成同一个婴儿）
// 和用档案号出生（朋友那一局的同一个婴儿），过过人生的还有已封存的档案。
// 往下是附页：此刻出生的婴儿会落在哪里、数据从哪来。这一版的更新（changes.ts）只给过过人生的老玩家看，收成一个小入口。
// 首页上的婴儿预览（babyOf）借用 S 算完就放回去，不碰当前这一生的随机数
import { useEffect, useMemo, useState } from 'react';
import { BIRTH_TOTAL, NATION, PROVS, TAG_N } from '../engine';
import { game, hasSave } from '../game/controller';
import { babyOf, dayKey, daySeed, fileDigits, fileNoOf, randomSeed, seedOfFileNo, type Baby } from '../game/seed';
import { loadPast, type PastLife } from '../game/storage';
import { CHANGES } from './changes';
import { QW, dots, sexW } from './util';
import './home.css';

const T0 = performance.now();
const YEAR_SEC = 31557600;

// 打开页面以后出生、离世的人数，每帧更新
function Counters() {
  const [s, setS] = useState(0);
  useEffect(() => {
    let id = 0;
    const f = () => { setS((performance.now() - T0) / 1000); id = requestAnimationFrame(f); };
    id = requestAnimationFrame(f);
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <div className="counters">
      <div><b>{Math.floor(s * NATION.births / YEAR_SEC).toLocaleString('zh-CN')}</b><span>打开这一页以后出生的婴儿</span></div>
      <div><b>{Math.floor(s * NATION.deaths / YEAR_SEC).toLocaleString('zh-CN')}</b><span>同一段时间里离世的人</span></div>
    </div>
  );
}

// 按各省出生人数：前 9 个省单列，其余合并
function Distribution() {
  const all = PROVS.slice().sort((a, b) => b.b - a.b);
  const rows = all.slice(0, 9).map(p => ({ n: p.n, v: p.b / BIRTH_TOTAL, other: false }));
  rows.push({ n: `其余${all.length - 9}个省区市`, v: all.slice(9).reduce((t, p) => t + p.b, 0) / BIRTH_TOTAL, other: true });
  const mx = Math.max(...rows.map(r => r.v));
  return <>{rows.map(r => (
    <div key={r.n} className={'br' + (r.other ? ' other' : '')}>
      <span>{r.n}</span><i style={{ '--w': (r.v / mx * 100).toFixed(1) + '%' } as React.CSSProperties} /><b>{(r.v * 100).toFixed(1)}%</b>
    </div>
  ))}</>;
}

// 一个婴儿：名字，性别 · 出生地 · 家境
function BabyLine({ b }: { b: Baby }) {
  return (
    <div className="baby">
      <b className="baby-n">{b.name}</b>
      <span>{sexW(b.sex)}</span><span>{b.place}</span><span><i className="dots">{dots(b.q)}</i> {QW[b.q - 1]}</span>
    </div>
  );
}

const md = (day: string) => { const [, m, d] = day.split('-').map(Number); return { m, d }; };

// 今日人生：今天的婴儿是谁；今天已经把 Ta 过成了几种人生
function Today({ past, day }: { past: PastLife[]; day: string }) {
  const b = useMemo(() => babyOf(daySeed(day)), [day]);
  const mine = past.filter(p => p.day === day);
  const { m, d } = md(day);
  return (
    <section className="pg today">
      <div className="sec"><span className="no">今</span><h3>今日人生</h3><small>{m}月{d}日</small></div>
      <BabyLine b={b} />
      <div className="go-row">
        <button className="go" type="button" onClick={() => game.bornToday(day)}>出生</button>
        {mine.length > 0 && <span className="go-n">今天过了 {mine.length} 次</span>}
      </div>
      {mine.length > 0 && (
        <ol className="lives">
          {mine.slice(0, 6).map((p, i) => <li key={i}><span className="age">享年{p.age}岁</span><span>{p.line || p.cause}</span></li>)}
        </ol>
      )}
    </section>
  );
}

// 用档案号出生：抄对了先看到是哪个婴儿；分享来的链接（?no=档案号）先填好
function FileEntry() {
  const [v, setV] = useState(() => (typeof location !== 'undefined' && new URLSearchParams(location.search).get('no')) || '');
  const seed = seedOfFileNo(v);
  const b = useMemo(() => seed == null ? null : babyOf(seed), [seed]);
  const bad = seed == null && fileDigits(v).length >= 11;
  return (
    <section className="pg fno">
      <div className="sec"><span className="no">号</span><h3>档案号</h3></div>
      <form className="fno-f" onSubmit={e => { e.preventDefault(); if (seed != null) game.bornFile(v); }}>
        <input className="mono" value={v} onChange={e => setV(e.target.value)} inputMode="numeric" autoComplete="off" spellCheck={false}
          placeholder={fileNoOf(0)} aria-label="档案号" aria-invalid={bad || undefined} />
        <button className="go" type="submit" disabled={seed == null}>出生</button>
      </form>
      {b && <BabyLine b={b} />}
    </section>
  );
}

// 已封存的档案：过过的人生。今日人生的那几局盖一个日子
function Past({ past, day }: { past: PastLife[]; day: string }) {
  return (
    <section className="pg past">
      <div className="sec"><span className="no">档</span><h3>已封存的档案</h3><small>见过 {new Set(past.flatMap(p => p.tags || [])).size} / {TAG_N} 种人生标签</small></div>
      {past.slice(0, 12).map((p, i) => (
        <div key={i} className="toc">
          <span className="tt">{p.name}</span>
          {p.day && <span className="pday">{p.day === day ? '今日' : `${md(p.day).m}.${md(p.day).d}`}</span>}
          <span className="muted small">{p.place}</span><span className="lead" /><span className="d">{p.y0} – {p.y1}</span><span className="age">享年{p.age}岁</span><span className="muted small">{p.line || p.cause}</span>
        </div>
      ))}
    </section>
  );
}

export function Home() {
  const [seed0] = useState(randomSeed); // 「出生」用的种子：档案签上写的就是这个婴儿的档案号
  const sv = hasSave();
  const past = loadPast();
  const day = dayKey();
  return (
    <div className="home">
      <div className="home-top">
        <section className="home-hero">
          <span className="ftab"><b>人生档案</b><span className="mono">No. {fileNoOf(seed0)}</span></span>
          <div className="rule">
            <h1 className="brand">14亿分之<span>1</span></h1>
            <p className="lead">随机出生在中国的某个角落，过完只有一次的一生。生在哪个省、城里还是农村、谁家的孩子，都由不得你选。就像当初的你一样。</p>
            <Counters />
            <div className="home-cta">
              <button className="stamp-btn" type="button" onClick={() => game.born(seed0)}>出生</button>
              {sv && <button className="resume" type="button" onClick={() => game.resume()}>继续上次的人生<small>{sv.name} · {sv.age} 岁</small></button>}
            </div>
          </div>
        </section>
        <div className="home-side">
          <Today past={past} day={day} />
          <FileEntry />
        </div>
      </div>

      {past.length > 0 && (
        <div className="home-mid">
          <Past past={past} day={day} />
          <details className="changes">
            <summary><span className="no">新</span>更新<small className="mono">Beta {CHANGES[0].v} · {CHANGES[0].d}</small></summary>
            <ul>{CHANGES[0].items.map((t, i) => <li key={i}>{t}</li>)}</ul>
          </details>
        </div>
      )}

      <div className="home-low">
        <section className="notes3">
          <div><h4>材料目录</h4><p>出生、升学、毕业、工作、结婚、买房、退休……人生每过一道关口，档案里就多一份材料。</p></div>
          <div><h4>同批建档</h4><p>那一秒，中国还有其他婴儿出生。四个人的一生会按同样的统计走完，并排放在你旁边。</p></div>
          <div className="wide"><h4>数据从哪来</h4><p>依据国家统计局、联合国等公开数据。出生、收入、房价、养老金来自统计年鉴；寿命和死因用联合国、WHO 数据；教育、婚育、医疗来自教育部、民政部、卫健委等。官方与国际数字不一致时，采用国际口径。每个数字旁的小 i 都能点开看怎么算的。</p></div>
        </section>
        <section className="pg home-dist">
          <div className="sec"><span className="no">附</span><h3>此刻出生的婴儿会落在哪里</h3><small>2024 年</small></div>
          <Distribution />
          <p className="hint">按各省出生人数 ·《中国统计年鉴2025》</p>
          <div className="seal">待建档</div>
        </section>
      </div>

      <p className="footnote">疾病、死亡、自杀等沉重的事，也会按统计发生，但不会描写场面。如果你正在经历很难熬的时候，可以拨打全国心理援助热线 <b>12356</b>。</p>
    </div>
  );
}
