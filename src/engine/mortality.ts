// 生命表与死亡：分省、城乡、性别的逐岁死亡概率，以及死因。

import { fexp, fpow } from './fmath';
import { BIRTH_TOTAL, PBY, PROVS } from './data';
import { CAUSE_REAL, Q0_NAT, QX_NAT } from './real.generated';
import { S } from './state';
import { clamp, wpick } from './rng';
import { griefH, hlExp } from './stats';
import { log } from './journal';
import { MONTHS, perMonth } from './monthly';
import { nowM } from './calendar';
import { rural } from './content/events';

// ===== 生命表 =====
// 有全国分性别的真实生命表（QX_NAT）时：以它的年龄形状为底，按比例风险缩放，使预期寿命对上各省的值；
// 没有时退回 Gompertz-Makeham 曲线。两种情况下 0 岁的死亡概率都单独给定。
export const LT_CACHE = {};
export function natQx(sex) {
  if (!QX_NAT[sex]) return null;
  const k = '_full' + sex;
  if (QX_NAT[k]) return QX_NAT[k];
  const q = QX_NAT[sex].slice(0, 101);
  // 100 岁以后按最后十年的增长率外推到 119
  const g = fpow(q[100] / q[90], 1 / 10);
  for (let x = 101; x < 120; x++) q.push(Math.min(0.95, q[x - 1] * g));
  q.push(1);
  return (QX_NAT[k] = q);
}
export function lifeTable(le, q0, sex) {
  const key = le.toFixed(2) + '|' + q0.toFixed(5) + '|' + (sex || '');
  if (LT_CACHE[key]) return LT_CACHE[key];
  const base = natQx(sex);
  const A = 0.0002, b = 0.092;
  const build = base
    ? m => { const kk = fexp(m), q = [q0]; for (let x = 1; x < 120; x++) q.push(Math.min(1, 1 - fpow(1 - base[x], kk))); q.push(1); return q; }
    : m => { const a = fexp(m), q = [q0]; for (let x = 1; x < 120; x++) q.push(Math.min(1, 1 - fexp(-(A + a * fexp(b * x))))); q.push(1); return q; };
  const e0 = q => { let l = 1, e = 0; for (let x = 0; x <= 120; x++) { const l2 = l * (1 - q[x]); e += l2 + (l - l2) * (x === 0 ? 0.15 : 0.5); l = l2; } return e; };
  let lo = base ? -4 : -22, hi = base ? 4 : -3;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (e0(build(m)) > le) lo = m; else hi = m; }
  const q = build((lo + hi) / 2);
  const l = [1];
  for (let x = 0; x < 120; x++) l.push(l[x] * (1 - q[x]));
  return (LT_CACHE[key] = { q, l });
}
// 各省之间的差距来自人口普查；全国整体水平对齐联合国 WPP 2024（比官方口径略低，见 DATA.md）。
export const LE_TARGET = { M: 75.25, F: 80.97 };            // UN WPP 2024
export const RURAL_LE = { rural: -1.0, urban: 0.6 };        // 城乡差距（粗略）
export const leRaw = (pid, sex, rural) => { const p = PBY[pid]; return (sex === 'F' ? (p.leF || p.le + 2.95) : (p.leM || p.le - 2.56)) + (rural ? RURAL_LE.rural : RURAL_LE.urban); };
export const LE_SHIFT = {};
for (const sx of ['M', 'F']) {
  let t = 0, n = 0;
  for (const p of PROVS) { const u = p.u / 100; t += p.b * (u * leRaw(p.id, sx, false) + (1 - u) * leRaw(p.id, sx, true)); n += p.b; }
  LE_SHIFT[sx] = LE_TARGET[sx] - t / n;
}
export const leOf = (pid, sex, rural) => leRaw(pid, sex, rural) + LE_SHIFT[sex];
// 婴儿死亡率：全国水平用 UN IGME 2024（男 4.3‰、女 3.9‰），各省、城乡按相对倍数分配，再归一到全国水平
export const IMK_NORM = PROVS.reduce((t, p) => t + p.b * p.imk * (p.u / 100 * 0.8 + (1 - p.u / 100) * 1.3), 0) / BIRTH_TOTAL;
export const q0Of = (pid, rural, sex = 'M') => Q0_NAT[sex] * PBY[pid].imk * (rural ? 1.3 : 0.8) / IMK_NORM;
// 你本人的生命表：每个月都要用，按（出生省份、性别、城乡）记住上一次的结果，省掉拼缓存键
let ltKey: [string, string, boolean] | null = null, ltVal: { q: number[]; l: number[] } | null = null;
export const LT = () => {
  if (!ltKey || ltKey[0] !== S.born || ltKey[1] !== S.sex || ltKey[2] !== S.rural) { ltVal = lifeTable(leOf(S.born, S.sex, S.rural), q0Of(S.born, S.rural, S.sex), S.sex); ltKey = [S.born, S.sex, S.rural]; }
  return ltVal;
};
/** 一张生命表第 x 岁的每月死亡概率（年概率按 perMonth 换算；每张表只算一次，挂在表上） */
export function qMonth(T: { q: number[]; qm?: number[] }, x: number) {
  return (T.qm || (T.qm = T.q.map(perMonth)))[Math.min(119, x)];
}
// 家人的生命表：父母按你出生的地方（比你这一代低 3 岁，估计），兄弟姐妹和你同一代、同一个出生地（就是你自己那张表的口径），
// 配偶、孩子按你现在住的省。每个月都要查好几次：按 种类 → 省 → 性别 分层缓存，不拼字符串键
const KIN_LT = { par: {}, parR: {}, sib: {}, sibR: {}, pt: {}, kid: {} };
export function kinLT(kind: 'par' | 'sib' | 'pt' | 'kid', sex: string) {
  const home = kind === 'par' || kind === 'sib', pid = home ? S.born : S.loc.p;
  const byP = KIN_LT[home && S.rural ? kind + 'R' : kind], bySex = byP[pid] || (byP[pid] = {});
  return bySex[sex] || (bySex[sex] = kind === 'par'
    ? lifeTable(leOf(pid, sex, S.rural) - 3, 0.005, sex)
    : kind === 'sib' ? lifeTable(leOf(pid, sex, S.rural), q0Of(pid, S.rural, sex), sex)
    : lifeTable(leOf(pid, sex, false), kind === 'pt' ? 0.004 : 0.003, sex));
}
export function parentQ(p, male) { return kinLT('par', male ? 'M' : 'F').q[Math.min(119, p.age)]; }

// ===== 死亡 =====
export const CAUSE = {
  perinatal: '早产或出生时的并发症', congenital: '先天性疾病', pneumonia: '肺炎', drown: '溺水', traffic: '交通事故', accident: '意外伤害',
  leukemia: '白血病', cancer: '癌症', heart: '心脏病', stroke: '脑卒中（中风）', resp: '慢性呼吸系统疾病', liver: '肝病',
  suicide: '自杀', old: '衰老', disaster: '自然灾害', other: '疾病',
  diabetes: '糖尿病', kidney: '肾病', dementia: '阿尔茨海默病等认知症', maternal: '孕产期并发症',
};
export const DIAG = {
  cancer: '体检时发现了一个阴影，进一步检查后，医生说是癌症。',
  heart: '胸口一阵剧痛，被送进医院。医生说是冠心病，心脏的血管堵了。',
  stroke: '一天早上起床时半边身子发麻，被送去医院，确诊是脑卒中。',
  liver: '一直觉得累，查出来是肝硬化。',
  resp: '咳嗽和气短越来越重，确诊为慢性阻塞性肺病。',
};
/** 同一种病第二回确诊（上一回治好了、挺过来了）：接着上一回写，不是一字不差的同一句 */
export const DIAG2 = {
  cancer: '复查的时候又发现了一个阴影。上一回挺过来了，这一回，医生说是新长的。',
  heart: '胸口又疼了起来，又被送进了医院。还是心脏的血管，这回堵的是另一根。',
  stroke: '又中风了一回。这一次，半边身子麻了一整天也没缓过来。',
  liver: '那种累又回来了。复查的结果出来，肝上的毛病又重了。',
  resp: '咳嗽又重了，喘得爬不了楼。医生说，肺上的老毛病又犯了。',
};
// npm run calib -- mortk。按月判定以后重调（原来 M 1.43、F 1.57）：大病治疗按月判满 5 年（原来按年只判到约 4.6 年）、
// 确诊后等着治疗的几个月里其他死因照常存在，女性的模拟寿命短了约 0.4 岁，F 调到 1.51；男性不用动。
// 这是在「确诊后一两个月内就弹出治疗抉择」（日程按月以后）的前提下校准的
export const MORT_K = { M: 1.43, F: 1.51 };
export function deathProb() {
  const hm = S.age < 15 ? 1 : clamp(fexp((hlExp(S.age) - S.st.hl) / 30), 0.6, 2.2);
  // ×MORT_K：抵消“确诊后治愈”带走的那部分死亡，使模拟的平均寿命对上生命表
  return LT().q[Math.min(119, S.age)] * hm * (S.age >= 35 ? MORT_K[S.sex] : 1) * (S.flags.smoke && S.age > 40 ? 1.3 : 1);
}
// 死因要看处境：
// · 孕产期并发症只落在怀孕中或产后一年内的女性身上。死因表里这一项是同一档年龄所有女性的平均，所以在这段时间里放大 MATERNAL_K 倍，
//   使整体比例不变：模拟里怀孕或产后一年内的月份占女性的 7.0%（15–34 岁）、2.8%（35–59 岁）（npm run calib -- sim 的 perinatalShare），
//   倍数取倒数 14、36。折算下来 15–34 岁每次生育约 15 / 10 万（这个年龄的女性年死亡率约 0.035%，其中 1.8% 是孕产期并发症，× 14、× 约 21 个月），和孕产妇死亡率（2023 年 15.1 / 10 万）相当。
// · 认知症在 60 岁以前很少致死：死因表 35–59 岁那一档的认知症几乎都在 55 岁以后（认知症死亡率随年龄约每 4 年翻一番，比全因死亡率涨得快），
//   所以 60 岁以前每早一岁再乘 e^−0.2（55 岁约 0.45，50 岁约 0.17，45 岁约 0.06，估计）
export const MATERNAL_K = { young: 14, old: 36 };
const perinatal = () => !!S.flags.preg || S.fam.kids.some(k => nowM() - k.bornM < MONTHS);
export function pickCause() {
  const tbl = CAUSE_REAL[S.sex];
  const row = tbl.find(r => S.age >= r[0] && S.age <= r[1]);
  const w = { ...row[2] };
  if (w.maternal) w.maternal = S.sex === 'F' && perinatal() ? w.maternal * MATERNAL_K[S.age < 35 ? 'young' : 'old'] : 0;
  if (w.dementia && S.age < 60) w.dementia *= fexp(0.2 * (S.age - 59));
  // 长久的痛苦（幸福一直很低）让自杀多一些。送走孩子的悲伤照样压着幸福（stats.ts 的 griefH 和那一下的重击），但不算进这一条：
  // 对一个游戏来说，「孩子走了，接着自己也走了」太沉。孩子走后三年里不落在这一项上（读起来就是因为孩子），十年里不放大，
  // 之后比的是去掉悲伤那一份的幸福。整体的自杀占比不变（npm run calib -- sim）
  const lostY = Math.min(Infinity, ...(S.flags.kidLost || []).map(x => S.age - x.at));
  if (w.suicide && lostY < 3) w.suicide = 0;
  else if (w.suicide && S.st.h - griefH() < 35 && lostY >= 10) w.suicide *= 2.5;
  if (w.cancer && S.flags.smoke) w.cancer *= 1.4;
  if (w.traffic) w.traffic *= PBY[S.loc.p].trafK || 1; // 各省交通事故死亡率差异（统计年鉴 24-6）
  return wpick(w);
}
export function milestone() {
  const l = LT().l[S.age], sx = S.sex === 'M' ? '男孩' : '女孩', pv = PBY[S.born].n;
  // 每一次换一种说法：60 岁说「已经不在了」的，80 岁说「还活着」的，90、100 岁说「每十个、每一百个里剩几个」
  const pct = l * 100, few = (k: number) => Math.max(1, Math.round(l * k));
  if (S.age === 5) log(`五岁生日。在${pv}，同年出生的孩子里大约每千人有${Math.max(1, Math.round((1 - l) * 1000))}人没能活到五岁。你走过了这一关。`, 'ms');
  else if (S.age < 70) log(`${S.age}岁。同一年在${pv}出生的${sx}里，大约${Math.max(1, Math.round(100 - pct))}%已经不在了。`, 'ms');
  else if (S.age < 85) log(`${S.age}岁。同一年在${pv}出生的${sx}里，大约${Math.round(pct)}%还活着。`, 'ms');
  else if (S.age < 95) log(`${S.age}岁。和你同一年在${pv}出生的${sx}，${l >= 0.1 ? `每十个里只剩${CN[few(10)]}个` : `每一百个里只剩${few(100)}个`}还在。`, 'ms');
  else log(`${S.age}岁。同一年在${pv}出生的${sx}，${l >= 0.001 ? `每一千个里只有${few(1000)}个` : '几乎没有人'}活到了今天。`, 'ms');
}
const CN = ['零', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十'];
