// 单位：一份工作 = 单位类型 × 行当（career.ts 的 JOBS）× 城市。
// 同样是写代码，在一家互联网大厂和在一家民企，年包、加班、裁员、往后涨多快都不一样；同样是坐办公室，在国有大行和在小公司也不一样。
// 行当的 m 是这一行全国的平均（统计局口径），单位的 m 是在这一行里、这类单位比一般单位高多少。大部分人在民企、工厂、
// 国企、事业单位，这几类取 1 上下，各行的平均大致不变（进大厂、外企、银行的人少）。
// 不写任何真实公司的名字：只写类型（「一家互联网大厂」「一家外企」「一家国有大行」……）；劳动合同上的甲方是虚构的名字（docs.ts）。
//
// 行情（2025–26 届，税前年包，大方向；见 DATA.md「单位」）：
// · 一线互联网大厂：开发 36–52 万、算法 44–60 万；工作 3–5 年 50–80 万；二线城市的分部打七八折（wageBase 的城市差已经含了一大半）；
// · 外企：应届 18–30 万，工作几年 30–50 万；
// · 银行：国有大行总行管培 18–25 万；分行柜员一线 10–12 万、二线 5–7 万；客户经理看业绩；
// · 央企 12–18 万，地方国企 8–15 万；公务员、事业编 6–12 万（一线高些）；
// · 民企：本科起薪每月六千多；普通开发 0–3 年 10–20 万。
// 这些是估计，按「一线应届开发落在 35–55 万、普通公司本科应届七八万到十来万」对过（npm run calib -- org）。
import { S } from './state';
import { seedPick } from './journal';
import type { Loc } from './types';

declare module './types' {
  interface Life {
    org?: string;   // 现在这份工作的单位类型（ORGS 的 k）；没有单位的（种地、开店、跑外卖）是 'self'
    role?: string;  // 岗位（「后端开发」「柜员」）：没有就写行当的名字
  }
}

export interface Org {
  n: string;                    // 一般的叫法：「一家互联网大厂」
  m: number;                    // 工资倍数（相对这一行的一般单位）
  mj?: Record<string, number>;  // 某几行的工资倍数另算（银行的客户经理、国企的程序员）
  hl?: number; h?: number;      // 每年对健康、幸福的影响（和 JOBS 的 hl、h 叠加）
  risk: number; r35: number;    // 裁员风险的倍数：平时、35 岁以后
  bz?: 1;                       // 有编制
  gr?: number;                  // 成长：工龄曲线涨多少的幂（>1 往后涨得快），见 career.ts 的 expCurve
  promo: number;                // 升一级年包涨多少（倍数）
  ly?: number;                  // 升职要的年头的倍数（大厂快、体制内慢）
}
export const ORGS: Record<string, Org> = {
  bigtech: { n: '一家互联网大厂', m: 1.7, mj: { clerk: 1.6, engineer: 1.55, sales: 1.45 }, hl: -1.5, h: -1, risk: 1, r35: 2, gr: 1.06, promo: 1.18, ly: 0.8 },
  foreign: { n: '一家外企', m: 1.5, mj: { tech: 1.2, engineer: 1.25 }, hl: 0.5, h: 1, risk: 0.8, r35: 1.2, gr: 0.95, promo: 1.08 },
  csoe: { n: '一家央企', m: 1.2, mj: { tech: 0.75 }, hl: 0.5, h: 0.5, risk: 0.15, r35: 0.1, gr: 0.9, promo: 1.07, ly: 1.15 },
  soe: { n: '一家地方国企', m: 0.98, mj: { tech: 0.6, skilled: 1.1 }, hl: 0.5, h: 0.5, risk: 0.3, r35: 0.2, gr: 0.9, promo: 1.06, ly: 1.15 },
  bank: { n: '一家国有大行', m: 1.5, mj: { sales: 2.6, tech: 0.85 }, hl: -0.5, h: -0.5, risk: 0.3, r35: 0.3, promo: 1.1 },
  cbank: { n: '一家城商行', m: 1.1, mj: { sales: 1.8, tech: 0.7 }, hl: -0.5, h: -0.5, risk: 0.5, r35: 0.5, promo: 1.08 },
  gov: { n: '机关单位', m: 1, risk: 0, r35: 0, bz: 1, promo: 1.06, ly: 1.2 },
  inst: { n: '事业单位', m: 1, risk: 0, r35: 0, bz: 1, promo: 1.08 },
  private: { n: '一家民企', m: 0.88, risk: 1.15, r35: 1.1, promo: 1.1 },
  startup: { n: '一家创业公司', m: 1, hl: -1, risk: 2.5, r35: 1.5, gr: 1.05, promo: 1.12, ly: 0.85 },
  factory: { n: '一家工厂', m: 0.95, risk: 1, r35: 1, promo: 1.08 },
  self: { n: '', m: 1, risk: 1, r35: 1, promo: 1.1 },
};
const O = (k?: string) => ORGS[k || 'self'] || ORGS.self;
export const orgOf = () => O(S.org);
/** 这一行在这类单位的工资倍数 */
export const orgM = (org: string | undefined, job: string) => { const o = O(org); return o.mj?.[job] ?? o.m; };
/** 有编制：机关、事业单位 */
export const bzOrg = (org = S.org) => !!O(org).bz;

// 单位的叫法：事业单位按行当说（学校、医院），工厂里的、工地上的按活说
export function orgName(org = S.org, job = S.job): string {
  if (org === 'inst') return job === 'teacher' ? (S.flags.major === '学前教育' || S.flags.vocMj === '学前教育' ? '一所公立幼儿园' : '一所公立学校') : job === 'doctor' || job === 'nurse' ? '一家公立医院' : '一家事业单位';
  if (org === 'factory') return job === 'migrant' ? '一家厂' : '一家工厂';
  return O(org).n;
}

// ===== 没有 offer、按行情找到的工作：落在哪类单位 =====
// 失业后再找、回老家、跳去大城市、职高出来进厂……这些走 career.ts 的 pickJob，单位按这里的权重定（大多是民企、工厂）。
// 按种子哈希挑（seedPick，不耗随机数），改了权重不牵动这一生的走向
const DEF_ORG: Record<string, Record<string, number>> = {
  tech: { private: 6, startup: 2, soe: 0.6, foreign: 0.3, cbank: 0.3 },
  engineer: { private: 5, soe: 2, csoe: 1, foreign: 0.5, startup: 0.4 },
  clerk: { private: 6, soe: 1.5, cbank: 0.6, startup: 0.5, foreign: 0.3 },
  sales: { private: 7, startup: 0.6, cbank: 0.4 },
  skilled: { factory: 4, soe: 1 },
  factory: { factory: 1 }, migrant: { factory: 1 },
  teacher: { inst: 1 }, doctor: { inst: 1 }, nurse: { inst: 1 }, civil: { gov: 1 },
};
/** 在 L 找到的这份工作落在哪类单位。县城、村里没有外企、创业公司 */
export function defOrg(job: string, L: Loc = S.loc): string {
  const W = DEF_ORG[job]; if (!W) return 'self';
  const small = L.kind === 'rural' || L.kind === 'city';
  const xs = Object.entries(W).map(([k, w]) => [k, small && (k === 'foreign' || k === 'startup') ? 0 : w] as [string, number]);
  return seedPick(`org|${(S.jobs || []).length}|${job}`, xs);
}

// ===== 岗位 =====
// 每一行几种岗位：写在 offer 和劳动合同上（「后端开发」「柜员」），k 是相对这一行的工资倍数（算法高两成多）。
// ok 看专业、学历、单位；按 offer 定下来（content/offers.ts），没有 offer 的按种子挑
export interface Role { n: string; k?: number; ok?: (org: string) => boolean; w?: number }
const mj = () => S.flags.major || '';
export const ROLES: Record<string, Role[]> = {
  tech: [{ n: '后端开发', w: 4 }, { n: '前端开发', w: 2 }, { n: '客户端开发', w: 1.5, ok: o => o === 'bigtech' || o === 'startup' }, { n: '测试开发', k: 0.85, w: 1 },
    { n: '算法工程师', k: 1.25, w: 2, ok: o => (o === 'bigtech' || o === 'foreign' || o === 'startup') && (S.edu >= 7 || ['数学', '计算机', '电子信息', '物理'].includes(mj()) && S.st.kn >= 72) }],
  engineer: [{ n: '硬件工程师', w: 2, ok: () => ['电子信息', '计算机', '物理'].includes(mj()) }, { n: '结构工程师', w: 2, ok: () => ['机械工程', '土木工程'].includes(mj()) },
    { n: '工艺工程师', w: 2, ok: () => ['机械工程', '化学', '材料'].includes(mj()) }, { n: '施工员', w: 3, ok: () => ['土木工程', '地质'].includes(mj()) }, { n: '研发工程师', w: 1 }],
  clerk: [{ n: '柜员', w: 4, ok: o => o === 'bank' || o === 'cbank' }, { n: '管培生', k: 1.15, w: 1, ok: o => (o === 'bank' || o === 'csoe' || o === 'foreign') && S.edu >= 6 },
    { n: '财务', w: 3, ok: () => mj() === '会计' || S.flags.vocMj === '会计' }, { n: '法务', w: 3, ok: () => mj() === '法学' }, { n: '运营', w: 2, ok: o => o === 'bigtech' || o === 'startup' || o === 'private' },
    { n: '产品经理', k: 1.15, w: 1.5, ok: o => o === 'bigtech' || o === 'startup' }, { n: '行政', w: 1, ok: o => o !== 'bank' && o !== 'cbank' }, { n: '人事', w: 1, ok: o => o !== 'bank' && o !== 'cbank' }],
  sales: [{ n: '客户经理', w: 4, ok: o => o === 'bank' || o === 'cbank' }, { n: '销售', w: 3, ok: o => o !== 'bank' && o !== 'cbank' }, { n: '商务', w: 1, ok: o => o === 'bigtech' || o === 'foreign' || o === 'startup' }],
};
export const rolesOf = (job: string, org: string) => (ROLES[job] || []).filter(r => !r.ok || r.ok(org));
export const roleK = (job: string, role?: string) => (ROLES[job] || []).find(r => r.n === role)?.k ?? 1;
/** 没有 offer 的：按种子挑一个说得通的岗位 */
export function defRole(job: string, org: string): string | undefined {
  const rs = rolesOf(job, org).filter(r => (r.k ?? 1) <= 1); if (!rs.length) return undefined;
  return seedPick(`role|${(S.jobs || []).length}|${job}`, rs.map(r => [r.n, r.w ?? 1]));
}
