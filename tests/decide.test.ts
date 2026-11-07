// 弹窗只在真正的岔路口出现：只剩一项能选的不弹；反复出现的抉择只在要紧的时候问；婚恋上不替玩家拿主意
import { expect, test } from 'vitest';
import * as E from '../src/engine';
import { KEEP } from '../src/engine/turns';

function adult(seed = 4242) {
  E.birth(seed);
  const L = E.S;
  L.age = 27; L.auto = false; L.school = null; L.indep = true; L.queue = [];
  L.fam.married = false; L.fam.dating = null; L.cand = null; L.cand2 = null;
  return L;
}
function dating(L: any, years = 3) {
  const p = E.makePartner('friends');
  p.age = L.age; p.metAt = L.age - years; p.love = 65; p.wh = 0;
  L.fam.dating = p;
  return p;
}

test('a decision with only one choice left resolves silently', () => {
  const L = adult();
  const D = E.DEC as any;
  let picked = '';
  D.__one = { build: () => ({ title: '测试', body: '', choices: [{ k: 'a', label: '甲', off: true }, { k: 'b', label: '乙' }] }), apply: (k: string) => { picked = k; return null; } };
  E.openDec('__one');
  delete D.__one;
  expect(L.pending).toBeNull();
  expect(picked).toBe('b');
});

const home = (L: any) => ({ city: L.loc.city, p: L.loc.p, v: 1e6, paid: 1e6, at: L.age });
// 二十五岁、在一起三年，家里没人催（不然二十八岁起「催婚」也是一回）
function couple() {
  const L = adult(); L.age = 25;
  const p = dating(L); p.age = 25;
  L.fam.mom.alive = L.fam.dad.alive = false;
  return { L, p };
}

test('marriage: asked the first time, then only when something changes, each time a different sheet; quiet years change nothing', () => {
  const { L, p } = couple();
  E.openDec('marry');
  expect(L.pending?.d.title).toBe('谈婚论嫁');
  const first = L.pending.d.choices.map((c: any) => c.label).join();
  E.resolveDec('marry', L.pending.d, 'wait:think');
  L.age += 2; p.age += 2;
  expect(E.DEC.marry.build()).not.toBeNull(); // 这一年照样谈到了结婚的事，只是光过了两年、处境没变，不问
  const before = JSON.stringify(p);
  E.openDec('marry');
  expect(L.pending).toBeNull();          // 没问
  expect(L.fam.dating).toBe(p);           // 也没替你求婚、分手
  expect(JSON.stringify(p)).toBe(before); // 什么都没变
  L.house = home(L);                      // 买了房：处境变了，又是一回，单子也不一样
  E.openDec('marry');
  expect(L.pending?.d.title).toBe('有了房子');
  expect(L.pending.d.choices.map((c: any) => c.label).join()).not.toBe(first);
});

test('marriage: the same situation never asks twice, and after three talks only a big change asks again', () => {
  const { L, p } = couple();
  const ask = () => { E.openDec('marry'); const t = L.pending?.d.title ?? null; if (L.pending) E.resolveDec('marry', L.pending.d, 'wait:think'); return t; };
  expect(ask()).toBe('谈婚论嫁');
  L.house = home(L); L.age += 2; p.age += 2; expect(ask()).toBe('有了房子');
  // 问满三回以后，只有大事才再问：毕业了、工作稳了这种不问；Ta 等不下去了（Ta 家里开始给 Ta 介绍别人）还是要问，刚问过的隔两年
  p.wn = 3;
  L.age += 2; p.age += 2; // Ta 二十九了，还没到等不下去的年纪
  expect(E.wedOccs(p)).toEqual([]);
  L.age += 1; p.age += 1;
  expect(E.wedOccs(p)).toEqual(['push']);
  expect(ask()).toBe('等不起了');
  expect(E.wedOccs(p)).toEqual([]);
});

test('marriage late in life: no graduating or stable job to wait for, and waiting does not drive the other away', () => {
  const L = adult(); L.age = 70; L.job = 'retired';
  const p = dating(L); p.age = 70; p.jk = null; p.job = null; p.retired = 1;
  E.openDec('marry');
  const d = L.pending.d;
  expect(d.choices.map((c: any) => c.label).join()).not.toMatch(/毕业|工作稳定/);
  E.resolveDec('marry', d, 'wait:think');
  L.age += 3; p.age += 3;
  expect(E.wedTerms(p).restless).toBe(false);
});

test('marriage: said wait for a house and never bought one: asked again after three years', () => {
  const L = adult();
  L.job = 'clerk';
  const p = dating(L);
  E.openDec('marry');
  E.resolveDec('marry', L.pending.d, 'wait:house');
  L.age += 3; p.age += 3;
  E.openDec('marry');
  expect(L.pending?.id).toBe('marry');
  expect(L.pending.d.body).toContain('房子还是没买上');
  expect(L.pending.d.body).not.toContain('现在房子有了');
});

test('marriage: the thing you waited for happening asks again', () => {
  const L = adult();
  L.job = 'clerk';
  const p = dating(L);
  E.openDec('marry');
  E.resolveDec('marry', L.pending.d, 'wait:house');
  L.age++; p.age++;
  L.house = { city: L.loc.city, p: L.loc.p, v: 1e6, paid: 1e6, at: L.age };
  E.openDec('marry');
  expect(L.pending?.id).toBe('marry');
  expect(L.pending.d.body).toContain('现在房子有了');
});

test('romance: an ordinary person is not pursued for you', () => {
  const L = adult();
  L.flags.romAsk = 1; L.slots = ['work', 'friends']; L.slotPin = [false, false];
  L.loves = [{ name: '甲', sex: 'F', at: 25, how: 'friends', kind: 'love', end: 26 }];
  const c = E.makePartner('friends');
  c.fit = 0.4; c.jk = 'factory'; c.house = false; c.q = 3;
  L.cand = c;
  E.openDec('romance');
  expect(L.pending).toBeNull();
  expect(L.fam.dating).toBeNull();
  expect(L.cand).toBeNull();
});

test('proposing from the actions list: terms are shown, and it goes through the same rules as the popup', () => {
  const L = adult();
  L.job = 'clerk'; L.money = 1e6;
  const p = dating(L);
  expect(E.actState('propose').ok).toBe(true);
  expect(E.ACTS.propose.fx!().some(t => t.startsWith('酒席'))).toBe(true);
  E.doAct('propose');
  expect(L.fam.married).toBe(true);
  expect(L.fam.partner).toBe(p);
  expect(L.log.some(e => e.x && e.t.includes(p.name))).toBe(true);
});

test('buying a house from the actions list: blocked with a reason when the bank says no', () => {
  const L = adult();
  L.job = 'clerk'; L.money = 0; L.house = null; L.debt = 0;
  const st = E.actState('house');
  expect(st.ok).toBe(false);
  expect(st.why).not.toBe('');
  L.money = 5e7;
  expect(E.actState('house').ok).toBe(true);
  E.doAct('house');
  expect(L.house).not.toBeNull();
  expect(L.house.city).toBe(L.loc.city);
});

test('repeated decisions: outside offers are asked at most three times, five years apart; the rest are decided quietly, never quitting to start a business', () => {
  const L = adult();
  L.job = 'clerk';
  const at: number[] = [];
  for (let a = 26; a <= 50; a += 2) {
    L.age = a; L.pending = null;
    E.openDec('jobhop');
    if (L.pending) { at.push(a); E.resolveDec('jobhop', L.pending.d, 'stay'); }
    expect(L.job).toBe('clerk');
  }
  expect(at.length).toBeGreaterThanOrEqual(1);
  expect(at.length).toBeLessThanOrEqual(3);
  for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(5);
});

test('repeated decisions: the layoff list is asked once; later rounds are decided by temperament and read as "again"', () => {
  const L = adult();
  let asked = 0;
  for (let a = 28; a <= 44; a += 4) {
    L.age = a; L.pending = null; L.job = 'clerk'; L.empY = 5; L.jobY = 5;
    E.openDec('layofflist');
    if (L.pending) {
      asked++;
      // 胜算是选项上的几率（和判定用的同一个数），小字里只写托关系看得见的依据和代价
      const c = L.pending.d.choices.find((x: any) => x.k === 'connect');
      expect(c.p).toBeCloseTo(KEEP.connect());
      expect(c.sub).toMatch(/人缘/);
      expect(c.sub).not.toMatch(/成|一半一半|把握/);
      E.resolveDec('layofflist', L.pending.d, 'stay');
    }
  }
  const texts = L.log.filter((e: any) => e.id === 'dec_layofflist').map((e: any) => e.t).reverse();
  expect(asked).toBe(1);
  expect(texts.length).toBeGreaterThan(1);
  for (const t of texts.slice(1)) expect(t).toContain('又');
});

test('romance: the odds are not printed, and a seventy-six-year-old is not told to mind the job first', () => {
  const L = adult(); L.age = 76; L.job = 'retired';
  const c = E.makePartner('hobby'); c.retired = 1; c.fit = 0.8; c.jk = null;
  L.cand = c;
  E.openDec('romance');
  const d = L.pending.d, all = d.choices.map((x: any) => x.label + (x.sub || '')).join();
  expect(all).not.toContain('先顾好眼前的事');
  expect(all).not.toMatch(/可能：约/);
});

// 跑到高考那一下（别的抉择自动选）；pass：这一次要不要（不要的话自动选掉，接着找下一局）
function toGaokao(seed: number, pass: (P: any) => boolean) {
  E.newLife(seed); const L = E.S; L.auto = false;
  for (let g = 0; L.phase === 'life' && g < 200000 && L.age < 22; g++) {
    const P = L.pending;
    if (P && P.type === 'dec' && P.id === 'gaokao' && pass(P)) return P;
    if (P && P.type === 'dec') E.resolveDec(P.id, P.d, E.autoPick(P.d));
    else if (P) L.pending = null; else E.tick(0.37);
  }
  return null;
}

test('gaokao: first what to study, then where; options carry no notes, schools carry their odds; the fork says what you studied and where', () => {
  let found = 0;
  for (let seed = 5000; seed < 5000 + 131 * 60 && found < 4; seed += 131) {
    const P = toGaokao(seed, P => P.d.ctx.score >= E.gkLines(E.S.home.p).zhuanke);
    if (!P) continue;
    found++;
    const L = E.S, d = P.d, ben = d.ctx.score >= E.gkLines(L.home.p).benke;
    // 第一张：七个大类（每一局都一样，够不着的划掉），还有先看学校、不读了；哪一项都没有小字、没有几率
    const majors = d.choices.filter((c: any) => c.k.startsWith('mj:'));
    expect(majors.map((c: any) => c.label)).toEqual(E.GK_FIELDS.map(f => f.n));
    for (const c of majors) expect(c.label).toBe(c.k.slice(3));
    for (const c of d.choices) { expect(c.sub || '').toBe(''); expect(c.p).toBeUndefined(); }
    expect(majors.filter((c: any) => !c.off).length).toBeGreaterThanOrEqual(ben ? 5 : 4);
    expect(d.choices.some((c: any) => c.k === 'any')).toBe(true);
    expect(d.choices.some((c: any) => c.k === 'work')).toBe(true);
    // 第二张：大类的是「专业 · 学校 · 城市」，1–7 行，专业都在这个大类里；先看学校的是「学校 · 城市」，1–4 所；都带录取的几率
    for (const c of [...majors.filter((x: any) => !x.off), d.choices.find((x: any) => x.k === 'any')]) {
      const opts = d.ctx.opts[c.k], field = E.GK_FIELDS.find(f => 'mj:' + f.n === c.k);
      expect(opts.length).toBeGreaterThanOrEqual(1);
      expect(opts.length).toBeLessThanOrEqual(field ? 7 : 4);
      expect(new Set(opts.map((o: any) => o.name + o.major)).size).toBe(opts.length);
      for (const o of opts) {
        expect(o.sub).toBeUndefined();
        expect(o.p).toBeGreaterThan(0); expect(o.p).toBeLessThanOrEqual(1);
        if (field) {
          expect(field.ms).toContain(o.major);
          expect(o.apps[0].major).toBe(o.major);
          expect(o.label).toMatch(new RegExp(`^${o.major} · \\S.* · \\S+$`));
        } else expect(o.label).toMatch(/^\S.* · \S+$/); // 「校名 · 城市」，没有校名的是「一所省属重点大学 · 郑州」
      }
    }
    // 选一个专业、第二张的第一所：照平行志愿投档，录取或者滑档；岔路口那一行写学了什么、去了哪，没走的路是别的专业
    const m = majors.find((c: any) => !c.off), k = m.k + '|0', o0 = d.ctx.opts[m.k][0];
    E.resolveDec('gaokao', d, k);
    expect(L.log.some((e: any) => e.id === 'dec_gaokao')).toBe(true);
    expect(L.log.some((e: any) => e.k === 'choice' && e.t === `高考 —— 学${o0.major}，第一志愿${o0.name}`)).toBe(true);
    const f = L.forks.find((x: any) => x.id === 'gaokao')!;
    expect(f.k).toBe(k);
    expect(f.pick).toMatch(/^(学了|报了).+(去了|留在|滑档|退档)/);
    expect(f.ks).not.toContain(m.k);
    expect(f.ks.filter((x: string) => x.startsWith('mj:')).length).toBe(majors.filter((c: any) => !c.off).length - 1);
    if (L.flags.uni) expect(f.pick).toContain(L.flags.major);
  }
  expect(found).toBe(4);
});

test('gaokao: only the major given (auto life, another you) picks a school on its own; the same input gives the same life', () => {
  let P: any = null;
  for (let seed = 6000; !P && seed < 6000 + 97 * 40; seed += 97) P = toGaokao(seed, P => P.d.ctx.score >= E.gkLines(E.S.home.p).benke);
  expect(P).not.toBeNull();
  const k = P.d.choices.find((c: any) => c.k.startsWith('mj:') && !c.off).k, snap = JSON.stringify(E.S);
  const run = () => { const L = JSON.parse(snap); E.setS(L); E.resolveDec('gaokao', L.pending.d, k); return L; };
  const a = run(), b = run();
  expect(a.flags.toSchool || a.queue.some((e: any) => e.id === 'slip')).toBeTruthy();
  expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  if (a.flags.uni) expect(a.flags.uni.name).toBeTruthy();
});
