import { expect, test } from 'vitest';
import * as E from '../src/engine';
import { fpow } from '../src/engine/fmath';

function household() {
  E.birth(5000, { headless: true });
  const life = E.S;
  life.age = 40; life.indep = true; life.school = null;
  life.loc = E.cityLoc('HA', '郑州'); life.home = { ...life.loc };
  life.fam.mom.alive = false; life.fam.dad.alive = false;
  life.fam.partner = null; life.fam.married = false; life.fam.kids = []; life.fam.sibs = [];
  life.flags = { inherited: 1 }; life.famMoney = 0; life.famDebt = 0;
  life.house = { city: life.loc.city, p: life.loc.p, v: 1000000, paid: 1000000, at: 30 };
  life.loans = []; life.hpf = 0; life.hpfOn = false; life.hpK = 1;
  life.job = 'clerk'; life.jobY = 15; life.wageK = 1; life.wageK0 = undefined;
  life.wageK *= 120000 / E.wageRate();
  life.money = 100000; life.debt = 0;
  return life;
}

function checkStatement(bill: E.MonthlyStatement) {
  const expected = bill.opening + bill.events + bill.transfers + bill.income + bill.depositInterest
    - bill.living - (bill.plans || 0) - bill.rent - bill.mortgage - bill.debtRepaid;
  expect(bill.closing).toBeCloseTo(expected, 6);
  expect(bill.closing).toBeGreaterThanOrEqual(0);
}

test('the living tier follows income and savings, and the bill adds up', () => {
  const bills = [100000, 10000000].map(cash => {
    household().money = cash;
    E.moneyMonth(0);
    checkStatement(E.S.statement);
    return E.S.statement;
  });
  // 存款多的人家日子过得更宽裕，花得也多（钱不会只攒不花）
  expect(bills[1].tier).toBeGreaterThan(bills[0].tier);
  expect(bills[1].living).toBeGreaterThan(bills[0].living);
});

test('living costs: household size and income set the share of income spent', () => {
  const c = 29300, y0 = 54188; // 全国城镇每人日常开销（去掉折算的房租）、人均收入
  const share = (incY: number, adults: number, kids: number[], k = 'normal') =>
    E.livingCost(E.incUnits(incY / 12, 0, y0), c, E.familySize(adults, kids), k) * 12 / incY;
  // 一般收入的人一个人过，日常开销花掉六七成（房子另算，budget.ts 的 LIVE_K）；两口子都上班最能存钱，有了孩子花得多，只有一个人挣钱的更紧
  expect(share(60000, 1, [])).toBeGreaterThan(0.6);
  expect(share(60000, 1, [])).toBeLessThan(0.85);
  expect(share(120000, 2, [])).toBeLessThan(share(60000, 1, []));
  expect(share(120000, 2, [9])).toBeGreaterThan(share(120000, 2, []));
  expect(share(120000, 2, [3, 9])).toBeGreaterThan(share(120000, 2, [9]));
  expect(share(70000, 2, [4])).toBeGreaterThan(0.6);
  // 收入越高，花掉的比例越低
  expect(share(300000, 2, [9])).toBeLessThan(share(120000, 2, [9]));
  // 再省也省不过吃穿的底线；底线就是拮据
  expect(E.livingCost(0, c, 1)).toBeCloseTo(c / 12 * E.FLOOR, 6);
  expect(E.tierOf(E.livingCost(0, c, 1), c, 1)).toBe(0);
  // 普通人家（两口子一年到手十四万、一个上学的孩子）照常过是普通，省着过就成了拮据，过好一点是小康；一年到手十万的照常过也是拮据
  const q = E.incUnits(140000 / 12, 0, y0), n = E.familySize(2, [9]);
  const q10 = E.incUnits(100000 / 12, 0, y0);
  expect(E.tierOf(E.livingCost(q10, c, n), c, n)).toBe(0);
  expect(E.tierOf(E.livingCost(q, c, n), c, n)).toBe(1);
  expect(E.tierOf(E.livingCost(q, c, n, 'save'), c, n)).toBe(0);
  expect(E.tierOf(E.livingCost(q, c, n, 'more'), c, n)).toBe(2);
  // 收入高的一个人过：照常是宽裕；省着过就是当地普通人家的日子，花的比照常少一半多
  const qr = E.incUnits(400000 / 12, 0, y0), cr = (k: string) => E.livingCost(qr, c, 1, k);
  expect(E.tierOf(cr('normal'), c, 1)).toBeGreaterThanOrEqual(3);
  expect(E.tierOf(cr('save'), c, 1)).toBe(1);
  expect(cr('save')).toBeLessThan(cr('normal') * 0.5);
  // 收入一下子少了，日子每年最多紧一成半
  expect(E.incUnits(0, 0, y0, 2)).toBeCloseTo(1.7, 6);
});

test('higher pensions improve cash flow instead of being spent in full', () => {
  const changes = [24000, 120000].map(pension => {
    const life = household();
    life.age = 70; life.job = 'retired'; life.pension = pension; life.money = 1000000;
    E.moneyMonth(1);
    checkStatement(life.statement);
    return life.money - 1000000;
  });
  // 钱多了花得也多（budget.ts 的 LIVE_E），但不会全花掉：多出来的养老金至少存下三成
  expect(changes[1] - changes[0]).toBeGreaterThan((120000 - 24000) / 12 * 0.3);
  expect(changes[1] - changes[0]).toBeLessThan((120000 - 24000) / 12 * 0.8);
  expect(changes[1]).toBeGreaterThan(0);
});

test('expenses and explicit borrowing keep cash separate from debt', () => {
  const life = household(); life.money = 100;
  E.changeMoney(-500);
  expect(life.money).toBe(0); expect(life.debt).toBe(400);
  E.changeMoney(1000);
  expect(E.liquidBalance()).toBe(600);
  expect(E.borrowMoney(1000, 700)).toBe(300);
  expect(life.money).toBe(1300); expect(life.debt).toBe(700);
  expect(E.repayDebt(2000)).toBe(700);
  expect(life.money).toBe(600); expect(life.debt).toBe(0);
});

test('an unfunded mortgage accrues arrears instead of reducing principal', () => {
  const life = household(); life.money = 0; life.job = 'seeking';
  life.loans = [{ kind: 'com', bal: 100000, rate: 0.031, years: 20, pay: E.annualPay(100000, 0.031, 20) }];
  E.moneyMonth(1);
  expect(life.loans[0].bal).toBeCloseTo(100000 * (1 + 0.031 / 12), 6);
  expect(E.loanArrears()).toBeGreaterThan(0);
  expect(life.statement.mortgage).toBe(0);
  expect(life.statement.shortfall).toBeGreaterThan(0);
  checkStatement(life.statement);
});

test('funded mortgage amortizes exactly, including arrears recovery and zero interest', () => {
  for (const rate of [0, 0.031]) {
    const life = household();
    const payment = rate ? E.annualPay(100000, rate, 20) : 5000;
    life.loans = [{ kind: 'com', bal: 100000, rate, years: 20, pay: payment }];
    const missed = E.loanMonth(0);
    expect(missed.arrears).toBeGreaterThan(0);
    let paid = 0, interest = missed.interest;
    for (let month = 1; month <= 240 && life.loans.length; month++) {
      const result = E.loanMonth(1000000);
      paid += result.cash + result.hpf; interest += result.interest;
      expect(result.arrears).toBeLessThan(0.01);
    }
    expect(life.loans).toHaveLength(0);
    expect(paid - interest).toBeCloseTo(100000, 5);
  }
});

test('housing fund payments use their own balance and cash statements reconcile', () => {
  const life = household(); life.hpf = 10000;
  life.loans = [{ kind: 'com', bal: 100000, rate: 0.031, years: 20, pay: E.annualPay(100000, 0.031, 20) }];
  E.moneyMonth(1);
  expect(life.statement.mortgage).toBe(0);
  expect(life.statement.mortgageHpf).toBeGreaterThan(0);
  checkStatement(life.statement);
  E.eff({ money: -2000 });
  E.moneyMonth(2);
  expect(life.statement.events).toBe(-2000);
  checkStatement(life.statement);
});

test('rent shortages are owed and the optional part of living costs does not borrow', () => {
  const life = household(); life.money = 0; life.house = null; life.job = 'seeking';
  E.moneyMonth(1);
  expect(life.money).toBe(0); expect(life.debt).toBeGreaterThan(0);
  expect(life.statement.living).toBe(0);
  expect(life.statement.rent).toBe(0);
  checkStatement(life.statement);
});

test('a care home fee covers board instead of being charged on top of basic living', () => {
  const bills = [undefined, 'home'].map(where => {
    const life = household(); life.age = 82; life.job = 'retired'; life.pension = 60000; life.money = 200000;
    life.house = null; life.flags.oldLive = where as 'home' | undefined;
    E.moneyMonth(1); checkStatement(life.statement);
    return life.statement;
  });
  expect(bills[0].living).toBeGreaterThan(0);
  expect(bills[1].living).toBe(0);
  expect(bills[1].rent).toBeCloseTo(E.placeInc(E.S.loc) * E.CARE_K / 12, 6);
});

test('frugal living spends less on basics until the debt is cleared', () => {
  const bills = [0, 1].map(frugal => {
    const life = household(); life.flags.frugal = frugal; life.debt = 50000; life.money = 0;
    E.moneyMonth(1); checkStatement(life.statement);
    return life.statement.living;
  });
  expect(bills[1]).toBeCloseTo(bills[0] * E.FRUGAL_K, 6);
  const life = household(); life.flags.frugal = 1; life.debt = 0; life.money = 100000;
  E.moneyMonth(1);
  expect(life.flags.frugal).toBe(0);
});

test('minimum living allowance tops household income up to the local standard and stops when no longer eligible', () => {
  const life = household(); life.house = null; life.money = 0; life.job = 'retired'; life.pension = 3000; life.age = 75;
  life.fam.kids = []; life.flags.dibao = 1;
  E.moneyMonth(1); checkStatement(life.statement);
  expect(life.statement.incomeDetails.aid).toBeCloseTo(E.DIBAO_M.city - 3000 / 12, 6);
  expect(life.statement.income).toBeCloseTo(E.DIBAO_M.city, 6);
  life.pension = 60000;
  E.moneyMonth(2);
  expect(life.flags.dibao).toBe(0);
  expect(life.statement.incomeDetails.aid).toBeUndefined();
});

test('money from parents and children is transferred, not created', () => {
  const life = household(); life.debt = 30000; life.money = 0; life.fam.mom.alive = true; life.famMoney = 200000; life.famDebt = 0; life.age = 25;
  const x = E.askParents(E.placeCons());
  expect(x).toBeGreaterThan(30000);
  expect(life.famMoney).toBeCloseTo(200000 - x, 6);
  expect(life.debt).toBe(0);
  expect(life.money + life.famMoney).toBeCloseTo(200000 - 30000, 6);
  // 子女垫付的，从他们以后每月给的钱里扣回
  const old = household(); old.age = 75; old.job = 'retired'; old.pension = 24000; old.debt = 10000; old.money = 0;
  old.fam.kids = [{ name: '甲', sex: 'M', bornAt: 30, bornM: 360, age: 45, alive: true }];
  const lent = E.askKids(E.placeCons());
  expect(lent).toBe(10000); expect(old.kidAdv).toBe(10000); expect(old.debt).toBe(0);
  const support = E.kidSupportY(E.placeCons()) / 12;
  E.moneyMonth(1);
  expect(old.kidAdv).toBeCloseTo(10000 - support, 6);
  expect(old.statement.income).toBeCloseTo(24000 / 12, 6);
});

test('the tight-money decision offers only the ways out that fit the situation', () => {
  const keys = () => E.DEC.tight.build().choices.filter(c => !c.off).map(c => c.k);
  const young = household(); young.age = 25; young.house = null; young.debt = 20000; young.money = 0;
  young.fam.mom.alive = true; young.famMoney = 100000; young.famDebt = 0; young.statement = undefined;
  expect(keys()).toEqual(expect.arrayContaining(['parents', 'frugal', 'hold']));
  expect(keys()).not.toContain('sell'); expect(keys()).not.toContain('kids');
  const old = household(); old.age = 66; old.job = 'retired'; old.pension = 20000; old.debt = 20000; old.money = 0;
  old.fam.kids = [{ name: '甲', sex: 'F', bornAt: 28, bornM: 336, age: 44, alive: true }];
  expect(keys()).toEqual(expect.arrayContaining(['sell', 'downsize', 'kids', 'ask', 'work', 'frugal', 'hold']));
  expect(keys()).not.toContain('parents'); expect(keys()).not.toContain('dibao'); // 有房的不能申请低保
});

test('parents pay mortgages from their actual funds while employed', () => {
  const balances = [0, 500000].map(mortgage => {
    const life = household();
    for (const parent of [life.fam.mom, life.fam.dad]) {
      parent.alive = true; parent.age = 45; parent.jk = 'farmer';
    }
    life.famMoney = 100000; life.famDebt = mortgage; life.famDebtWhy = '房贷'; life.famDebtYears = 20;
    life.famHouse = { type: 'own', v: 1000000 };
    E.familyMoneyMonth(1);
    return life.famMoney;
  });
  expect(balances[0] - balances[1]).toBeCloseTo(E.annualPay(500000, 0.031, 20) / 12 * fpow(1.01, 1 / 12), 5);
});

test('retirement keeps established consumption habits when pension income falls', () => {
  const life = household();
  life.age = 70; life.job = 'retired'; life.pension = 24000;
  life.incQ = 4; life.money = 1000000;
  for (let month = 0; month < 12; month++) E.moneyMonth(month);
  expect(life.tier).toBeGreaterThanOrEqual(2); // 收入少了，日子是慢慢紧下来的
  expect(life.statement.living).toBeGreaterThan(life.statement.income);
  expect(life.money).toBeLessThan(1000000);
  checkStatement(life.statement);
});

test('parents cannot pay down a mortgage using an empty account', () => {
  const life = household(); life.indep = false; life.age = 10; life.school = null;
  for (const parent of [life.fam.mom, life.fam.dad]) {
    parent.alive = true; parent.age = 80; parent.jk = 'farmer';
  }
  life.famMoney = 0; life.famDebt = 500000; life.famDebtWhy = '房贷'; life.famDebtYears = 20;
  life.famHouse = { type: 'own', v: 1000000 };
  E.familyMoneyMonth(1);
  expect(life.famDebt).toBeGreaterThan(500000);
  expect(life.money).toBe(100000);
});

test('inherited property remains an asset until explicitly sold', () => {
  const life = household(); life.flags.inherited = 0;
  life.famHouse = { type: 'own', v: 1000000, where: '郑州' }; life.famMoney = 20000;
  E.inheritSplit(1, true);
  expect(life.money).toBe(120000);
  expect(E.inheritedValue()).toBe(1000000);
  const worth = E.netWorth();
  expect(E.sellInherited(0)).toBe(950000);
  expect(E.inheritedValue()).toBe(0);
  expect(E.netWorth()).toBe(worth - 50000);
});

test('estate liabilities are settled before inheritance without duplicating assets', () => {
  const life = household(); life.flags.inherited = 0;
  life.famHouse = { type: 'own', v: 1000000 }; life.famMoney = 20000; life.famDebt = 120000;
  E.inheritSplit(1, true);
  expect(life.money).toBe(100000); expect(E.inheritedValue()).toBe(900000);
  E.inherit();
  expect(E.inheritedValue()).toBe(900000);
});

// ===== 钱流到看得见的地方（2026-11）=====
test('a child at college: fees every September, out of the household, student loan when short', () => {
  const life = household();
  const kid: E.Kid = { name: '小明', sex: 'M', bornAt: 22, bornM: 22 * 12, age: 18, alive: true, path: '考上了一所不错的本科' };
  life.fam.kids = [kid];
  const sep = E.monthOfCal(9);
  life.month = sep; life.money = 1000000;
  const fee = E.uniFee('本科');
  E.moneyMonth(sep);
  expect(kid.uni).toBe(life.age * 12 + sep + 4 * 12); // 本科四年
  expect(life.statement.events).toBeCloseTo(-fee, 6); // 学费生活费记在「其他」
  expect(E.mySize()).toBe(1);                                      // 住在学校，不算家里吃饭的人
  checkStatement(life.statement);
  // 第二年开学，手上的钱不够：不够的部分孩子办助学贷款（每年不超过上限，超出的才是你的欠款）
  life.age += 1; life.money = 5000; delete life.statement;
  const fee2 = E.uniFee('本科');
  E.moneyMonth(sep);
  expect(kid.uniLoan).toBe(1);
  expect(life.debt || 0).toBeLessThanOrEqual(Math.max(0, fee2 - 5000 - E.STU_LOAN_CAP['本科']) + 1e-6);
  // 毕业以后不再交
  life.age += 3; life.money = 1000000; delete life.statement;
  E.moneyMonth(sep);
  expect(life.statement.events).toBe(0);
});

test('a teenager\'s classes are paid first, before the family decides how to live; a lost job tightens living at once', () => {
  const life = household();
  E.moneyMonth(0);
  const q0 = life.incQ;
  // 孩子十三岁：补习班、学杂费先拿出来（burden.ts），记进生活开销，不算进档位
  life.fam.kids = [{ name: '小雨', sex: 'F', bornAt: 27, bornM: 0, age: 13, alive: true }];
  life.incQ = undefined;
  E.moneyMonth(0);
  checkStatement(life.statement);
  expect(E.kidCostY()).toBeGreaterThan(0);
  expect(life.incQ).toBeCloseTo(E.incUnits(life.statement.income - E.kidCostY() / 12, life.money, E.placeInc()), 0);
  expect(life.incQ).toBeLessThan(q0);
  // 丢了工作：当月就按新的收入过，一下子最多少三成，不等到过生日
  const q1 = life.incQ;
  life.job = 'seeking';
  E.moneyMonth(1);
  checkStatement(life.statement);
  expect(life.incQ).toBeCloseTo(q1 * 0.7, 6);
});

test('a car costs upkeep every month, counted in living costs but not in the living tier', () => {
  const run = (car: boolean) => { const life = household(); life.money = 1000000; if (car) life.flags.car = 35; E.moneyMonth(1); checkStatement(life.statement); return life.statement; };
  const no = run(false), yes = run(true);
  expect(E.carUpkeepY()).toBeGreaterThan(0);
  expect(yes.living - no.living).toBeCloseTo(E.carUpkeepY() / 12, 6);
  expect(yes.tier).toBe(no.tier);
});

test('a hired caregiver for an ill parent is paid monthly from the parents\' account', () => {
  const famAfter = (nurse: boolean) => {
    const life = household();
    for (const p of [life.fam.mom, life.fam.dad]) { p.alive = true; p.age = 76; p.jk = 'farmer'; }
    life.fam.mom.ill = 2; if (nurse) life.fam.mom.nurse = 1;
    life.famMoney = 500000; life.famDebt = 0; life.famHouse = { type: 'own', v: 500000 };
    E.familyMoneyMonth(1);
    return life.famMoney;
  };
  expect(famAfter(false) - famAfter(true)).toBeCloseTo(E.nurseY() / 12 * fpow(1.01, 1 / 12), 3);
});

test('trading up sells the old house, pays off its mortgage and starts a new one', () => {
  const life = household();
  life.money = 800000; life.house.at = 30;
  life.loans = [{ kind: 'com', bal: 200000, rate: 0.031, years: 15, pay: E.annualPay(200000, 0.031, 15) }];
  const O = E.houseUp();
  expect(O.plan).toBeTruthy();
  const cash = life.money;
  E.upsize(O);
  expect(life.house.m2).toBe(E.UP_M2);
  expect(life.house.v).toBe(O.price);
  expect(E.loanBal()).toBeCloseTo(O.plan.parts.reduce((t, p) => t + p.bal, 0), 6);
  expect(life.money).toBeCloseTo(cash + O.net - O.plan.down, 6); // 卖旧房到手的钱先付新房的首付，多的留下、不够的从存款出
});

test('rent: a single person shares a flat, a family rents a whole one', () => {
  expect(E.rentY(10000, true)).toBeGreaterThan(E.rentY(10000, false) * 2);
});

test('monthly statements reconcile throughout complete simulated lives', () => {
  for (let seed = 5000; seed < 5012; seed++) {
    E.birth(seed, { headless: true });
    for (let month = 0; E.S.phase === 'life' && month < 1400; month++) {
      E.tick(1 / 12);
      expect(Number.isFinite(E.S.money)).toBe(true);
      expect(E.S.money).toBeGreaterThanOrEqual(0);
      expect(E.S.debt || 0).toBeGreaterThanOrEqual(0);
      if (E.S.statement) checkStatement(E.S.statement);
    }
    expect(E.S.phase).toBe('end');
  }
});

test('monthly history preserves earlier statements and survives a saved-game round trip', () => {
  const life = household(); life.headless = false;
  E.moneyMonth(0);
  const first = JSON.parse(JSON.stringify(life.statement));
  E.changeMoney(-1500);
  E.moneyMonth(1);
  expect(life.statements).toHaveLength(2);
  expect(life.statements[0]).toEqual(first);
  expect(life.statements[1].events).toBe(-1500);
  expect(life.statements[1].incomeDetails.personal).toBe(life.statements[1].income);
  E.setS(JSON.parse(JSON.stringify(life)));
  E.moneyMonth(2);
  expect(E.S.statements).toHaveLength(3);
  expect(E.S.statements[0]).toEqual(first);
  expect(E.S.statements[2].opening).toBe(E.S.statements[1].closing);
  for (const bill of E.S.statements) checkStatement(bill);
});

test('existing saves retain their last statement when monthly history starts', () => {
  const life = household(); life.headless = false;
  E.moneyMonth(0);
  const previous = life.statement;
  delete life.statements;
  E.moneyMonth(1);
  expect(life.statements).toHaveLength(2);
  expect(life.statements[0]).toEqual(previous);
  expect(life.statements[1].opening).toBe(previous.closing);
});
