// 毕业的秋招、工作以后的跳槽：offer 只写「单位类型 · 岗位 · 城市」和年包；选了哪一份就按它入职，年包对得上；
// 不写真实的公司名；大厂要学校和成绩；自动的人生按性格和家境挑，不抽签
import { expect, test } from 'vitest';
import * as E from '../src/engine';

function grad(seed: number, tier: string, kn: number, major = '计算机') {
  E.birth(seed);
  const L = E.S;
  L.age = 22; L.auto = false; L.indep = false; L.queue = []; L.pending = null;
  L.school = '本科'; L.edu = 5; L.flags.tier = tier; L.flags.major = major; L.st.kn = kn;
  L.flags.uni = { name: '一所大学', city: '武汉', prov: 'HB', tier: tier === 'top' ? '985' : 'ben2' };
  return L;
}
// 真实公司、单位的名字（不该出现在任何 offer、证件上）
const REAL = /字节|腾讯|阿里|百度|美团|京东|华为|网易|拼多多|快手|国家电网|工商银行|工行|建设银行|建行|农业银行|中国银行|招商银行|中石油|中石化/;

test('graduate offers: facts only (unit type · role · city, package); taking one hires into it at that package', () => {
  let seen = 0;
  for (let s = 1; s <= 40; s++) {
    const L = grad(100 + s, 'top', 85);
    E.openDec('graduate');
    const d = L.pending?.d; if (!d) continue;
    const os = d.choices.filter(c => c.k[0] === 'o');
    for (const c of os) {
      expect(c.label.split(' · ').length).toBe(3);
      expect(c.sub).toMatch(/^(年薪 [\d.]+万|月薪约\d+元)( · 有编制)?$/);
      expect(c.label + c.sub).not.toMatch(REAL);
      expect(c.p).toBeUndefined(); // offer 已经拿在手上，不画几率
    }
    // 自动的人生：权重只有一项是 1（按处境定下的那一项），不抽签
    expect(d.choices.filter(c => (c.w ?? 0) > 0).length).toBe(1);
    if (!os.length) continue;
    seen++;
    const o = d.ctx.os[0];
    E.resolveDec('graduate', d, 'o0');
    expect(L.org).toBe(o.org);
    expect(L.loc.city).toBe(o.L.city);
    expect(Math.abs(E.wageRate() - o.pkg) / o.pkg).toBeLessThan(0.02);
    const doc = E.lastDoc('job');
    if (doc) expect(doc.rows.map(r => r[1]).join('')).not.toMatch(REAL);
  }
  expect(seen).toBeGreaterThan(20);
});

test('big tech wants school and grades: top students get big-tech offers, weak students at weak schools almost never', () => {
  const bt = (tier: string, kn: number) => {
    let n = 0;
    for (let s = 1; s <= 60; s++) { grad(500 + s, tier, kn); n += E.gradOffers().filter(o => o.org === 'bigtech').length; }
    return n;
  };
  expect(bt('top', 88)).toBeGreaterThan(10);
  expect(bt('ben', 45)).toBeLessThanOrEqual(2);
});

test('a big-tech developer offer in a first-tier city is in the 35–55万 range on average', () => {
  const xs: number[] = [];
  for (let s = 1; s <= 200 && xs.length < 30; s++) {
    const L = grad(900 + s, 'top', 82);
    for (const o of E.gradOffers()) if (o.org === 'bigtech' && o.job === 'tech' && ['北京', '上海', '深圳'].includes(o.L.city) && o.role !== '算法工程师') xs.push(o.pkg);
    void L;
  }
  xs.sort((a, b) => a - b);
  const mid = xs[Math.floor(xs.length / 2)];
  expect(mid).toBeGreaterThan(35e4);
  expect(mid).toBeLessThan(55e4);
});

test('outside offers after work: one or two, with a stay option at the current package', () => {
  let seen = 0;
  for (let s = 1; s <= 30; s++) {
    E.birth(2000 + s);
    const L = E.S;
    L.age = 29; L.auto = false; L.school = null; L.indep = true; L.queue = []; L.pending = null;
    E.hire('tech', E.cityLoc('ZJ', '杭州'), { org: 'private' });
    L.empY = 3; L.jobY = 5;
    E.openDec('jobhop');
    const d = L.pending?.d; if (!d) continue;
    seen++;
    const os = d.choices.filter(c => c.k[0] === 'o');
    expect(os.length).toBeGreaterThanOrEqual(1);
    expect(os.length).toBeLessThanOrEqual(2);
    expect(d.choices.some(c => c.k === 'stay' && /年薪/.test(c.sub || ''))).toBe(true);
    for (const o of d.ctx.os) expect(o.pkg).toBeGreaterThan(0);
    L.pending = null;
  }
  expect(seen).toBeGreaterThan(5);
});

// 考研是两步：第一张「考研」，第二张一行志愿：考哪所学校（本校，再加几所更好的、难一截的）、考什么（接着读本专业，或者跨考）；
// 跨考的几率低一截，考上了往后按它算；考上外校的，开学搬过去，往后按好的那一档算
test('grad school is one row: which school (your own first, better ones are harder) and which major (cross-major is harder); passing moves you and switches the major', () => {
  let n = 0;
  for (let s = 1; s <= 80 && n < 3; s++) {
    const L = grad(300 + s, 'ben1', 95, '市场营销');
    E.openDec('graduate');
    const d = L.pending?.d; if (!d) continue;
    const ky = d.choices.find(c => c.k === 'kaoyan')!, pr = d.ctx.next.kaoyan.pair;
    expect(ky.p).toBeUndefined();
    expect(pr.a.opts[0].label).toMatch(/^本校 · /);
    expect(pr.a.opts.length).toBeGreaterThanOrEqual(2);
    for (const o of pr.a.opts.slice(1)) expect(o.p).toBeLessThan(pr.a.opts[0].p);
    expect(pr.b.opts[0]).toEqual({ k: '市场营销', label: '市场营销（本专业）' });
    const cross = pr.b.opts.slice(1);
    expect(cross.length).toBeGreaterThanOrEqual(2);
    for (const o of cross) { expect(o.label).toBe(o.k + '（跨考）'); expect(pr.p[`0|${o.k}`]).toBeLessThan(pr.p['0|市场营销']); expect(['临床医学', '护理']).not.toContain(o.k); }
    expect(pr.d).toBe('0|市场营销');
    const u = d.ctx.ky.us[1];
    E.resolveDec('graduate', d, 'kaoyan|1|会计');
    expect(L.log.some(e => e.k === 'choice' && e.t === `毕业去向 —— 考${u.name}的研究生，跨考会计`)).toBe(true);
    if (L.flags.toSchool?.s === '硕士') {
      expect(L.flags.major).toBe('会计');
      expect(L.flags.toSchool.loc?.city).toBe(u.city);
      expect(L.flags.ms?.name).toBe(u.name);
      n++;
    }
  }
  expect(n).toBeGreaterThan(0);
});
