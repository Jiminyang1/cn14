// 校准：old（晚年的钱按出身和这一辈子拉开了没有）。运行：npm run calib -- old [N]（默认 600；PASSIVE=1 按不动行动的玩家跑）
// 按出生城乡、家境、做得最久的那一行分组，看 65 岁、75 岁时的存款（现金 + 理财基金 − 欠款）、每月养老金、每月开销、欠债，
// 退休时提出的公积金，晚年手头紧的有多少（65 岁以后拮据的年份），以及寿命。目标（大方向）见 docs/finance.md「晚年的钱」
// @ts-nocheck —— 统计用的一次性脚本，不做类型检查
import * as E from './lib';
import { birth, mainWork, runHeadlessYear } from './lib';
import { applyInput } from '../../src/game/replay';
const N = +process.argv[3] || 600;
const PASSIVE = process.env.PASSIVE === '1';
function passiveYear(L) {
  const a = L.age;
  for (let k = 0; L.phase === 'life' && L.age === a && k < 5000; k++) {
    const P = L.pending;
    if (P && P.type === 'dec') applyInput({ a: L.age, t: L.t, type: 'decide', id: P.id, k: E.autoPick(P.d) });
    else if (P) L.pending = null;
    else E.tick(1);
  }
}
const GROUP = { farmer: '务农', migrant: '进城务工', build: '进城务工', rider: '骑手司机', driver: '骑手司机', shop: '个体户',
  factory: '工人', skilled: '工人', clerk: '职员', sales: '职员', tech: '职员', engineer: '职员', boss: '小老板',
  civil: '体制内', teacher: '体制内', doctor: '体制内', nurse: '体制内' };
const ORDER = ['务农', '进城务工', '骑手司机', '个体户', '工人', '职员', '小老板', '体制内', '没工作'];
const q = (a, p) => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const w = x => Number.isFinite(x) ? (Math.abs(x) >= 1e5 ? Math.round(x / 1e4) + '万' : (x / 1e4).toFixed(1) + '万') : '-';
const y = x => Number.isFinite(x) ? String(Math.round(x)) : '-';
const pc = (a, f) => a.length ? (a.filter(f).length / a.length * 100).toFixed(0) + '%' : '-';
const cash = L => L.money + (L.inv ? L.inv.w + L.inv.f : 0) - (L.debt || 0);
const rows = [], t0 = Date.now(); let errs = 0;
for (let i = 0; i < N; i++) {
  try {
    birth(9100 + i * 17, { headless: !PASSIVE });
    const L = E.S; let g = 0, hpfLast = 0;
    if (PASSIVE) L.auto = false;
    const r = { rural: L.rural, q: L.q, at: {}, hpfOut: 0, tight: 0, oldY: 0, care: 0, kidLive: 0, dibao: 0, sold: 0 };
    while (L.phase === 'life' && g++ < 130) {
      const wasRet = L.job === 'retired', hadHouse = !!L.house;
      if (PASSIVE) passiveYear(L); else runHeadlessYear();
      if (L.phase !== 'life') break;
      if (!wasRet && L.job === 'retired') { r.hpfOut = Math.max(0, hpfLast - (L.hpf || 0)); r.peny = L.pen?.y || 0; r.penM = (L.pension || 0) / 12; } // 退休那年提出来的（配偶的那一份留在账户里）
      hpfLast = L.hpf || 0;
      if (L.age >= 65) {
        r.oldY++; const st = L.statement;
        if (st && (st.tier === 0 || st.shortfall > 1)) r.tight++;
        if (L.flags.oldLive === 'home') r.care++;
        if (L.flags.oldLive === 'kid') r.kidLive++;
        if (L.flags.dibao) r.dibao++;
        if (hadHouse && !L.house) r.sold++;
      }
      if (L.age === 65 || L.age === 75) {
        const st = L.statement || {};
        const kid = E.kidSupportY(E.placeCons(L.loc)) / 12;
        r.at[L.age] = { c: cash(L), pen: (L.pension || 0) / 12, kid, live: (st.living || 0) + (st.rent || 0), debt: L.debt || 0, tier: st.tier,
          emp: (L.pen?.y || 0) >= 15, house: !!L.house };
      }
    }
    const mw = mainWork(L).job;
    r.g = GROUP[mw] || '没工作'; r.death = L.death?.age ?? L.age; r.job = mw;
    r.topUp = L.log.some(e => e.t.includes('一次补缴了')); r.maid = L.log.some(e => e.t.includes('保姆') && e.t.includes('每月'));
    r.cheap = L.flags.careLv === 1; r.free = L.flags.careLv === 2; r.oddJob = L.log.some(e => e.t.startsWith('歇不起'));
    rows.push(r);
  } catch (e) { errs++; if (errs < 4) console.log('ERR', e.stack.split('\n').slice(0, 3).join(' | ')); }
}
console.log(`${rows.length} 局，报错 ${errs}，耗时 ${((Date.now() - t0) / 1000).toFixed(0)} 秒${PASSIVE ? '（PASSIVE）' : ''}。存款 = 现金 + 理财基金 − 欠款；钱都是一个月的，存款除外`);
function table(title, key, keys) {
  console.log(`\n== ${title}`);
  console.log(['组', '人数', '寿命中位', '55岁前走', '活到65', '65岁存款p25/p50/p75', '65岁养老金/月', '65岁子女给/月', '65岁开销/月', '75岁存款p25/p50', '75岁<5万', '晚年紧(≥3年拮据)', '公积金提取p50/p90', '养老院', '跟子女住'].join(' | '));
  for (const k of keys) {
    const rs = rows.filter(r => key(r) === k); if (!rs.length) continue;
    const a65 = rs.filter(r => r.at[65]).map(r => r.at[65]), a75 = rs.filter(r => r.at[75]).map(r => r.at[75]);
    const old = rs.filter(r => r.oldY >= 5), hp = rs.filter(r => r.at[65] && r.hpfOut > 0).map(r => r.hpfOut);
    console.log([k, rs.length, y(q(rs.map(r => r.death), 0.5)), pc(rs.filter(r => r.death >= 18), r => r.death < 55), pc(rs, r => r.at[65]),
      `${w(q(a65.map(x => x.c), 0.25))}/${w(q(a65.map(x => x.c), 0.5))}/${w(q(a65.map(x => x.c), 0.75))}`,
      y(q(a65.map(x => x.pen), 0.5)), y(q(a65.map(x => x.kid), 0.5)), y(q(a65.map(x => x.live), 0.5)),
      `${w(q(a75.map(x => x.c), 0.25))}/${w(q(a75.map(x => x.c), 0.5))}`, pc(a75, x => x.c < 5e4),
      pc(old, r => r.tight >= 3), hp.length ? `${w(q(hp, 0.5))}/${w(q(hp, 0.9))}` : '-',
      pc(old, r => r.care > 0), pc(old, r => r.kidLive > 0)].join(' | '));
  }
}
table('按做得最久的那一行', r => r.g, ORDER);
table('按出生', r => r.rural ? '农村' : '城镇', ['农村', '城镇']);
table('按家境', r => '家境' + r.q, [1, 2, 3, 4, 5].map(k => '家境' + k));
const all = rows.filter(r => r.at[65]).map(r => r.at[65]), old = rows.filter(r => r.oldY >= 5);
const all75 = rows.filter(r => r.at[75]).map(r => r.at[75]);
console.log(`\n全部：65 岁存款 p10 ${w(q(all.map(x => x.c), 0.1))}、中位 ${w(q(all.map(x => x.c), 0.5))}，75 岁不到 5 万 ${pc(all75, x => x.c < 5e4)}，职工养老金 ${pc(all, x => x.emp)}；65 岁以后活满 5 年的人里晚年手头紧（≥3 年拮据）${pc(old, r => r.tight >= 3)}，领过低保 ${pc(old, r => r.dibao > 0)}，65 岁以后卖了房 ${pc(old, r => r.sold > 0)}`);
const ret = rows.filter(r => r.peny != null);
console.log(`退休时职工养老保险交了：0 年 ${pc(ret, r => r.peny === 0)}，1–9 年 ${pc(ret, r => r.peny > 0 && r.peny < 10)}，10–14 年 ${pc(ret, r => r.peny >= 10 && r.peny < 15)}，15 年以上 ${pc(ret, r => r.peny >= 15)}；补缴凑满 ${ret.filter(r => r.topUp).length} 人；每月养老金不到 900 元 ${pc(ret, r => r.penM < 900)}`);
console.log(`晚年：请保姆 ${rows.filter(r => r.maid).length}，便宜的养老院 ${rows.filter(r => r.cheap).length}，特困供养 ${rows.filter(r => r.free).length}，歇不起再找活干 ${rows.filter(r => r.oddJob).length}（共 ${rows.length} 局）`);
const hpAll = rows.filter(r => r.hpfOut > 0).map(r => r.hpfOut);
console.log(`退休提取公积金：有 ${hpAll.length} 人，p50 ${w(q(hpAll, 0.5))}，p90 ${w(q(hpAll, 0.9))}，≥100万 ${pc(hpAll, x => x >= 1e6)}`);
