/** 신고별 경정청구 작업서(엑셀) — 부가세 신고를 모르는 공무원이 그대로 따라 하게(운영자 2026-11-24 '공공세무 전문가·사이트 구축 전문가라면 … 신고한 사례별로 경정신고서 만들고 근거와 이유를 제시해줘, 엑셀파일이 좋을 것 같아').
 *  올린 신고서(예정·확정) 한 장마다 시트 한 장: 홈택스 경정청구 화면에 옮길 칸(당초 → 경정 후) · 불공제 명세서 고칠 값 · 쉬운 말 이유 · 근거 조문과 유권해석 · 시설별 내역 · 확인할 것 · 붙임 서류 · 검토란.
 *  숫자는 돌려받기 화면의 건별 판정(judge — 새 규칙 없음)을 그 신고서의 신고기간 달에 맞춰 나눈 것. 매입 목록이 없으면 나라장터 계약 어림(추정)을 그 과세기간 확정 신고서에 둔다.
 *  담당자 이름·전화는 넣지 않는다(검토란은 빈칸). 판정은 참고이며 기관의 판단이 아니다. */
import { fmt, LAW, lawUrl, ndBasis, type Data, type Basis } from './vat_rules';
import { latestDocs, type BaseRow, type FiledDoc } from './vat_unlock';
import { xlsxBlob, type Sheet } from './xlsx_write';
import { corrReason, type CorrDoc } from './vat_diag';
import { worksAll } from './vat_works';

export type CbRow = { d: string; apno?: string; dpay?: string; card?: boolean; sum?: boolean /* 합계표 보완 줄(세금계산서가 아니라 같은 업체 세금계산서의 올리지 않은 몫) — 매수에 세지 않음 */; sup: string; sreg: string; desc: string; tax: number; amt: number; claim: number; fac: string; facType?: string; share?: number; label: string; basis: Basis[]; why: string[] };
export type CbCand = { k: string; amt: number; byFac: { fac: string; est: number; type?: string; share?: number }[]; sups: number };
type Cell = (string | number | null | undefined);

const LAWFULL: Record<string, string> = { act: '부가가치세법', decree: '부가가치세법 시행령', rule: '부가가치세법 시행규칙', basic: '국세기본법', special: '조세특례제한법', special_decree: '조세특례제한법 시행령', waste: '폐기물관리법' };
/** 자주 나오는 조문 — 무엇을 정한 조문인지 한 줄(조문 제목) */
const ART: Record<string, string> = {
  'act 제38조': '공제하는 매입세액 — 사업에 쓰려고 산 재화·용역의 부가세는 매출세액에서 뺀다', 'act 제39조': '공제하지 아니하는 매입세액 — 사업과 관련 없는 지출(제1항 제4호)·면세사업 관련(제1항 제7호) 등',
  'act 제40조': '공통매입세액의 안분 — 과세·면세에 같이 쓴 매입세액은 나눠서 공제', 'act 제26조': '면세 — 국가·지자체가 공급하는 재화·용역은 면세(제1항 제19호), 다만 시행령 제46조에 적힌 사업은 과세',
  'decree 제46조': '국가·지자체가 공급해도 과세되는 사업 — 스포츠시설 운영업·부동산 임대업·숙박업 등', 'decree 제81조': '공통매입세액의 안분 계산 — 공급가액 비율, 그게 없으면 매입가액·예정공급가액·예정사용면적 비율(제4항)',
  'decree 제82조': '공통매입세액의 정산', 'decree 제83조': '납부세액·환급세액의 재계산', 'decree 제70조': '수정세금계산서 발급 사유와 기한',
  'basic 제45조의2': '경정 등의 청구 — 법정신고기한이 지난 뒤 5년 안에 과다 신고한 세액을 고쳐 달라고 청구', 'basic 제52조': '국세환급가산금 — 돌려받을 때 이자 상당액을 더함',
};
const lawLine = (D: Data, b: Basis) => [`${LAWFULL[b.law] ?? LAW[b.law] ?? b.law} ${b.art}`, ART[`${b.law} ${b.art}`] ?? '(시설 종류 판정에 쓴 조문 — 원문 링크에서 확인)', (() => { try { return lawUrl(D, b); } catch { return ''; } })()];
const pName = (k: string) => { const [y, h] = k.split('-'); return `${y}년 제${h}기`; };
/** 법정신고기한(예정 4·10월 25일, 확정 7월·다음 해 1월 25일 — 토·일이면 다음 월요일, 공휴일은 반영하지 않음) */
function legalDue(y: number, h: number, pre: boolean): string { const [yy, mm] = h === 1 ? (pre ? [y, 4] : [y, 7]) : (pre ? [y, 10] : [y + 1, 1]); const d = new Date(yy, mm - 1, 25); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
/** 경정청구 기한 — 그 과세기간 확정신고기한 + 5년(국세기본법 제45조의2 제1항). 예정신고분도 확정신고기한부터 센다(서면법규과-385) */
const claimDue = (y: number, h: number) => h === 1 ? `${y + 5}-07-25` : `${y + 6}-01-25`;
const days = (to: string, today: string) => Math.round((new Date(to).getTime() - new Date(today).getTime()) / 864e5);
const tax = (d: FiledDoc, n: number) => d.cells[n]?.tax ?? null;
const amt = (d: FiledDoc, n: number) => d.cells[n]?.amt ?? null;

export type CbIn = { subOf?: Record<string, string> /* 하위 시설(예시 설정 split 의 to) → 상위 시설 — 확인 질문은 상위 시설에만 묻고 답을 하위 시설이 이어받는다 */; entrust?: Record<string, string> /* 위탁(수탁자 자기 사업)으로 바꿀 예정인 시설 — 간주공급 경고 */; pmFac?: string[] /* 과세기간별 공급가액 비율 시설 — 넣은 실적 비율이라 추정 아님 */; org: string; reg: string; today: string; docs: FiledDoc[]; rows: CbRow[]; revText?: Record<string, string>; cand?: CbCand[]; corr?: Map<string, CorrDoc[]>; revByFac?: Record<string, number>; areaFac?: string[]; needArea?: string[]; needLand?: string[]; wallHeld?: Record<string, number> /* 이번 청구에서 뺀 옹벽·석축의 공제 몫(시설 이름 → 넣었을 때 공제 몫 − 지금 공제 몫, vat_works wallHeld) — 4등급 「확인 뒤 청구」 줄로 */; conf?: Conf; deptByFac?: Record<string, string>; bizSt?: Record<string, string>; fee?: Record<string, Record<string, { tax: number; ex: number }>> /* 시설 이름 → 해 → 사용료 수입 실적표 연간 과세·면세 공급가액(confirmed.amend 매출 계산) */; salesIn?: Record<string, Record<string, number>> /* 시설 이름 → 신고서 기간(YYYY-MM 첫 달) → 화면에 넣은 실제 수납액(부가세 포함, 원) — 있으면 운영 일수 어림 대신(2026-12-20 운영자 '그렇게 해' — 추가 자료 넣는 칸) */ };
/** 제출 전 확인(화면에서 누름, 2026-11-24 운영자 '공무원이 기재 할 일을 최대한 줄여') — 시설별 관람석·강습료·과세 매출 신고, 당초 안분 기준, 3등급 수정신고를 같이 낼지. 'yes'·'no' 만, 비면 모름 */
export type Conf = { fac?: Record<string, { seats?: 'yes' | 'no' | 'taxed' | 'split'; lessons?: 'yes' | 'no' | 'split'; sales?: 'yes' | 'no'; unreported?: string[]; amend?: string[]; open?: string }>; apport?: 'supply' | 'other'; g3?: 'together' | 'later'; at?: string };   /* revByFac: 시설 이름 → 세입예산 연 수입(원, 기관 설정 메모의 세입예산서 줄) */   /* corr: 신고서 숫자만으로 고친 값(진단의 안분 재계산 등) */
const short = (n: string) => n.replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
/** 신고서별 고친 신고서 → 국세청 경정청구서 서식(vat_claimform claimFormPdf)·사유서에 그대로 넣는 값. 열쇠 'YYYY-H|0(예정)·1(확정)' 순서가 PDF 쪽 순서 */
/* 등급 고르기에서 뺀 시설(이 분기 지출 줄은 있으나 이번 청구에 넣지 않은 것 — 사용료 매출을 신고하지 않은 과세기간·관람석 확인 등) — 서류(00 안내·06 시설별 내역·근거 요약)에 '뺀 시설'로 적어, 금액이 왜 작은지 서류만 보고 알 수 있게(2026-12-08 2024년 제1기 예정 재검토: 2024년 사용료 매출 미신고 시설의 지출이 아무 설명 없이 빠져 있던 것) */
export type Held = { fac: string; grade: Grade; n: number; tax: number; amt: number; why: string };
export type Case = { d: FiledDoc; k: string; pre: boolean; nextFin: boolean; name: string; rows: CbRow[]; listTax: number; should: number; gainAmt: number | null; gain: number; cardG: number; cardAmt: number; est?: CbCand; due: string; cdue: string; left: number; mode: 'list' | 'cand' | 'corr' | 'none'; sheet: string; corr?: CorrDoc; held?: Held[] };
type FacSum = { fac: string; type?: string; share?: number; n: number; tax: number; claim: number; label: string };
function buildCases(D: Data, o: CbIn, pick?: (g: Grade) => boolean): { cases: Case[]; docs: FiledDoc[]; facsOf: (c: Case) => FacSum[] } {
  void D; const docs = latestDocs(o.docs).sort((a, b) => a.year - b.year || a.half - b.half || a.from - b.from);
  const cand = new Map((o.cand ?? []).map(c => [c.k, c]));
  /* 카드 몫(2026-12-07 서류 재검토): 지방자치단체구매카드(신용카드) 매출전표로 받은 지출의 공제 몫은 세금계산서가 아니라 그 밖의 공제매입세액 (15)로 — 신용카드매출전표등 수령명세서를 경정청구서와 함께(법 제46조 제3항, 시행령 제74조 제2호).
     돌려받을 몫 gain 가운데 카드 줄 공제 몫(당초 (15)에 이미 든 세액은 뺌)까지를 카드 몫으로, 나머지는 세금계산서 몫(splitGain 의 cut·add) */
  const cardPart = (rows: CbRow[], d: FiledDoc, gain: number) => { const cc = rows.filter(r => r.card && r.claim > 0); const ct = cc.reduce((n, r) => n + r.claim, 0); const have = Math.max(0, d.cells[15]?.tax ?? 0);
    const cardG = Math.max(0, Math.min(gain, ct - have)); const ca = cc.reduce((n, r) => n + (r.tax ? Math.round(r.amt * r.claim / r.tax) : 0), 0); return { cardG, cardAmt: ct && cardG ? Math.round(ca * cardG / ct) : 0 }; };
  /* 신고서 → 그 신고기간 달의 매입 건 */
  const cases: Case[] = docs.map(d => {
    const k = `${d.year}-${d.half}`; const pre = d.kind === '예정'; const mon = (r: CbRow) => { const y = Number(r.d.slice(0, 4)), m = Number(r.d.slice(5, 7)); return y === d.year && m >= d.from && m <= d.to; };
    const rows = o.rows.filter(mon); const listTax = rows.reduce((n, r) => n + r.tax, 0); const should = rows.reduce((n, r) => n + r.claim, 0);
    const ded = tax(d, 18) ?? 0; const est = !o.rows.length && !pre ? cand.get(k) : undefined;
    const corr = o.corr?.get(k)?.find(x => x.kind === d.kind && x.delta > 0);
    const gain = rows.length ? Math.max(0, should - ded) : est ? est.amt : corr ? corr.delta : 0; const sAmt = rows.reduce((n, r) => n + (r.tax ? Math.round(r.amt * r.claim / r.tax) : 0), 0); const gainAmt = rows.length && should > 0 ? Math.round(sAmt * gain / should) : null;
    const cdue = claimDue(d.year, d.half);   /* 예정신고분도 확정신고기한부터 5년(국세청 서면법규과-385, 서울고법 2008누9142) */
    const nextFin = pre && !docs.some(x => x.year === d.year && x.half === d.half && x.kind !== '예정') && legalDue(d.year, d.half, false) >= o.today;   /* 확정신고가 아직 — 경정청구 대신 확정신고 (13) 예정신고 누락분으로 */
    return { d, k, pre, name: `${pName(k)} ${d.kind}`, rows, nextFin, listTax, should, gainAmt, gain, ...cardPart(rows, d, gain), est, due: legalDue(d.year, d.half, pre), cdue, left: days(cdue, o.today), mode: rows.length ? 'list' : est ? 'cand' : corr ? 'corr' : 'none', corr: rows.length || est ? undefined : corr, sheet: `${String(d.year).slice(2)}-${d.half}기 ${d.kind}` };
  });
  function facsOf(c: Case): FacSum[] { const m = new Map<string, { fac: string; type?: string; share?: number; n: number; tax: number; claim: number; label: string }>();
    if (c.mode === 'list') for (const r of c.rows) { if (!r.claim) continue; const x = m.get(r.fac) ?? { fac: r.fac, type: r.facType, share: r.share, n: 0, tax: 0, claim: 0, label: r.label }; x.n++; x.tax += r.tax; x.claim += r.claim; m.set(r.fac, x); }
    else if (c.est) { const tot = c.est.byFac.reduce((n, x) => n + x.est, 0) || 1; for (const x of c.est.byFac) m.set(x.fac, { fac: x.fac, type: x.type, share: x.share, n: 0, tax: x.est, claim: Math.round(c.est.amt * x.est / tot), label: '나라장터 계약 어림' + (typeof x.share === 'number' && x.share < 1 ? `(과세 몫 ${Math.round(x.share * 100)}% 반영)` : '') }); }
    return [...m.values()].sort((a, b) => b.claim - a.claim); }
  /* 등급 고르기(세무서 설득 꾸러미 '먼저 낼 묶음' = 1·2등급) — 고른 쟁점의 시설만 남기고 돌려받을 몫을 그 합으로 */
  if (pick) for (const c of cases) { if (c.left < 0 || c.gain <= 0) continue; const all = issuesOf(D, o, c, facsOf, docs); const sel = all.filter(i => pick(i.grade)); const g = sel.reduce((n, i) => n + i.amt, 0);
    /* 건수·세액은 그 시설의 청구 몫이 있는 줄 전부(수정세금계산서의 음수 줄도) — 공제 몫은 비례 배분한 쟁점 금액이 아니라 그 시설 줄의 공제 몫 합(2026-12-08 2024년 제2기 확정 재검토: 음수 줄이 빠져 건수·세액이 실제보다 크게 적히던 것) */
    c.held = all.filter(i => !pick(i.grade) && !i.wall /* 옹벽 확인 뒤 몫은 시설 줄이 청구에 그대로 있어 '뺀 시설'이 아님 — 사유서 문장·공종 분류표로 */).map(i => { const R = c.rows.filter(r => r.claim !== 0 && r.fac === i.fac); return { fac: i.fac, grade: i.grade, n: R.length, tax: R.reduce((n, r) => n + r.tax, 0), amt: R.reduce((n, r) => n + r.claim, 0), why: i.why }; });
    if (c.mode === 'corr') { if (!g) { c.gain = 0; c.corr = undefined; c.mode = 'none'; } continue; }
    const keep = new Set(sel.map(i => i.fac)); c.gainAmt = c.gainAmt != null && c.gain ? Math.round(c.gainAmt * g / c.gain) : c.gainAmt; c.gain = g;
    c.rows = c.rows.filter(r => !r.claim || keep.has(r.fac)); Object.assign(c, cardPart(c.rows, c.d, c.gain)); if (c.est) c.est = { ...c.est, amt: g, byFac: c.est.byFac.filter(x => keep.has(x.fac)) }; }
  return { cases, docs, facsOf };
}
/** 쟁점 등급(세무서 설득 꾸러미, 2026-11-24 docs/prompts/vat_persuade_taxoffice.md) — 판정이 아니라 제출 방법을 정하는 꼬리표.
 *  1 계산 정정(신고서 숫자만) · 2 증빙으로 끝남(과세 시설 지출) · 3 매출과 함께(신고서 과세표준 명세에 그 업종 매출이 없는 시설) · 4 해석 다툼(기준 '확인' 시설·관람석 가능 경기장·추정 과세 몫·본청 공통) */
export type Grade = 1 | 2 | 3 | 4;
export type Issue = { key: string; k: string; name: string; pre: boolean; grade: Grade; fac: string; type?: string; amt: number; why: string; est: boolean; q: string[]; left: number; cdue: string; due: string; gap?: string; wall?: boolean /* 옹벽·석축 확인 뒤 청구 몫 — c.gain 바깥 */ };
export const GAP: Record<string, [RegExp, string]> = { lodging: [/^55/, '숙박업'], lease: [/^70/, '부동산임대업'], sports: [/^(809|9113)/, '스포츠시설 운영업'] };
/** 그 과세기간 신고서(예정·확정)의 과세표준 명세에 매출이 없는 업종(시설 유형 열쇠). 그 기간 명세를 못 읽었으면 전체 신고서로, 아무 명세도 없으면 빈 집합(모름 — 3등급으로 보내지 않음) */
export function gapTypes(docs: FiledDoc[], k?: string): Set<string> {
  const pd = k ? docs.filter(d => `${d.year}-${d.half}` === k) : []; const s = new Set<string>();
  const has = (ds: FiledDoc[], re: RegExp) => ds.some(d => (d.codes ?? []).some(x => re.test(x.code) && !x.zero));
  if (!pd.length || !pd.some(d => d.codes?.length)) { const all = docs.flatMap(d => d.codes ?? []); if (!all.length) return s; for (const [t, [re]] of Object.entries(GAP)) if (!all.some(x => re.test(x.code) && !x.zero)) s.add(t); return s; }
  /* 그 기간 명세에 업종코드가 없는 과세 매출이 있으면(코드 있는 줄 합 < 과세표준 (9) — (34) 수입금액 제외 줄은 서식상 코드를 적지 않음) 그 줄이 무슨 업종인지 모른다 — 다른 과세기간 절반 이상에 나오는 업종만 그 줄로 본다(환급만: 넓게 보면 매출 없는 시설을 청구해 더 낼 수 있음). */
  const unread = pd.some(d => { const tb = d.cells[9]?.amt; const sum = (d.base ?? []).reduce((n, b) => n + (b.code ? b.amt : 0), 0); return tb != null && tb > 0 && sum < tb - 1000; });
  const others = [...new Set(docs.map(d => `${d.year}-${d.half}`))].filter(x => x !== k);
  for (const [t, [re]] of Object.entries(GAP)) { if (has(pd, re) || (t === 'lease' && leaseAlt(pd))) continue;
    const n = others.filter(x => has(docs.filter(d => `${d.year}-${d.half}` === x), re)).length;
    if (unread && others.length && n * 2 >= others.length) continue; s.add(t); }
  return s; }
/** 부동산임대업(70…) 줄이 없거나 0원이어도, 그 기간 명세에 '임대'가 든 다른 업종 줄(예: 무형재산권 임대업)에 매출이 있으면 임대·대부료를 그 줄로 신고했다고 본다 —
 *  공유재산 대부는 세금계산서를 발급하므로 (1) 세금계산서 발급분과 함께 그 줄에 들어가 매출세액은 낸 것(업종코드만 다름). */
export function leaseAlt(ds: FiledDoc[]): BaseRow | null {
  for (const d of ds) for (const b of d.base ?? []) if (b.code && !/^70/.test(b.code) && b.amt > 0 && /임\s*대/.test(b.label)) return b;
  return null; }
const STADIUM = /운동장|경기장|야구장|축구장|구장/;
function gradeFac(D: Data, o: CbIn, f: { fac: string; type?: string; share?: number }, gap: Set<string>, k = ''): { grade: Grade; why: string; q: string[]; gap?: string } {
  const fr = f.type ? D.facilities.find(x => x.key === f.type) : undefined;
  if (f.fac === '본청·행정 공통') return { grade: 4, why: '본청·행정과 같이 쓴 지출 — 나누는 기준(매입가액·예정사용면적)을 먼저 정함', q: ['Q22'] };
  if (fr?.status === 'check') return { grade: 4, why: `시설 유형 '${fr.name}'의 과세 여부가 운영 방식(사실)에 달림`, q: ['Q09'] };
  const cf = o.conf?.fac?.[f.fac];
  /* 기관이 '그 과세기간 사용료 매출을 신고하지 않았다'고 알려 준 기간(예시 설정 confirmed.unreported — 2026-12-03 수성구 체육시설 사용료 수입 실적표) — 환급만 원칙: 그 기간 매입은 청구하지 않는다 */
  if (k && (cf?.unreported ?? []).includes(k) && !(cf?.amend ?? []).includes(k)) return { grade: 3, why: '이 과세기간 사용료를 과세 매출로 신고하지 않음(기관 사용료 수입 실적표·공개 자료로 확인) — 이번 청구에서 뺌(청구하면 세무서가 그 기간 매출세액·가산세를 함께 경정해 더 낼 수 있음)', q: ['Q10', 'Q28'], gap: '사용료' };
  if (f.type === 'sports' && cf?.seats === 'yes') return { grade: 4, why: '관중용 관람석이 있음(청구인 확인) — 경기장 운영업 면세 여부를 질의로 정한 뒤 청구', q: ['Q12'] };
  /* 직영 강습·강좌 수강료는 면세 — 시행령 제46조 제3호가 지자체에도 과세하는 업종(부동산임대·도소매·음식·숙박·골프장·스키장·기타 스포츠시설 운영업)에 교육서비스업이 없다(재경부 부가가치세제과-186 질의 7·8 — 서예·꽃꽂이·어학 등 8839에 속하지 않는 강좌; 관람석 없는 수영장 안 강습은 시설 이용에 딸린 지도로 본 수원지방법원 2021구합70760 도 있어 사실판단). 세입에 강습·수강료·레슨·수영 프로그램이 있으면 그 몫만큼 매입세액을 나눠야 하므로(시행령 제81조) 청구인이 '강습 수입 없음'을 확인하기 전에는 나중 묶음(2026-11-25 수성구 법령 검토) */
  if (f.type === 'sports' && cf?.lessons !== 'no' && cf?.lessons !== 'split' && /수강료|강습료|수영\s*프로그램/.test(o.revText?.[f.fac] ?? '')) return { grade: 4, why: '세입에 직영 강습·강좌 수강료가 있음 — 강습은 면세(교육, 시행령 제46조 제3호에 없음)라 그 몫을 빼는 비율(공급가액 비율, 시행령 제81조)을 정한 뒤 청구', q: ['Q14'] };
  if (f.type === 'sports' && cf?.lessons === 'yes') return { grade: 4, why: '직영 강습료 수입이 있음(청구인 확인) — 강습 몫(면세)을 빼는 비율을 정한 뒤 청구', q: ['Q14'] };
  /* 관람석 의심은 이름만으로 하지 않는다(2026-11-24 운영자 '관람객이 없을꺼야, 세입 보면 알 수 있잖아') — 시설 메모(세입예산서 줄)를 알면 입장료·관람료 수입이 있을 때만.
     환급만 원칙에서도 안전: 과세로 청구했는데 세무서가 경기장(면세)으로 보면 매입세액 대신 그동안 과세로 낸 사용료 매출세액을 돌려받는 쪽이라 더 낼 일이 없다 */
  const known = o.revText && f.fac in o.revText; const spect = /입장료|관람료|관람석|관중/.test(o.revText?.[f.fac] ?? '');
  if (f.type === 'sports' && STADIUM.test(f.fac) && cf?.seats !== 'no' && cf?.seats !== 'taxed' && cf?.seats !== 'split' && (!known || spect)) return { grade: 4, why: '관람석을 갖춘 경기장인지 확인 필요 — 관람석이 있으면 경기장 운영업으로 면세', q: ['Q12'] };
  if ((o.needLand ?? []).includes(f.fac)) return { grade: 4, why: '조성공사 본공사에 토지 조성 공종(부지 정지·절토·성토·옹벽·벌목)이 섞였을 수 있음 — 토지의 자본적 지출 매입세액은 과세 시설이어도 불공제라(부가가치세법 제39조 제1항 제7호, 시행령 제80조) 공사 내역서로 그 공종을 뺀 뒤 청구', q: ['Q19'] };   /* 2026-11-30 법령 검토 */
  if ((o.needArea ?? []).includes(f.fac) && !(o.areaFac ?? []).includes(f.fac)) return { grade: 4, why: '조성공사에 유료 대관 공간과 무료 개방 구역(주차장·조경·산책로·무료 구장)이 섞였을 수 있음 — 설계·준공도면 면적으로 나눈 뒤 과세 면적 비율로 청구(시행령 제81조 제4항, 무료 구역은 고유업무라 불공제)', q: ['Q19'] };   /* 2026-11-25 운영자 '무료 구역을 빼지 않고 전액 청구하면 가산세' */
  if (typeof f.share === 'number' && f.share < 1 && !(o.areaFac ?? []).includes(f.fac) && !(o.pmFac ?? []).includes(f.fac)) return { grade: 4, why: `같이 쓰는 건물 — 과세 몫 ${Math.round(f.share * 100)}%는 추정, 용도별 면적표로 정해야 함`, q: ['Q19'] };
  if (cf?.sales === 'no') return { grade: 3, why: '그 기간 사용료를 과세 매출로 신고하지 않음(청구인 확인) — 이번 청구에서 뺌(청구하면 세무서가 매출세액·가산세를 함께 경정해 더 낼 수 있음)', q: ['Q10', 'Q28'], gap: '사용료' };
  /* 사용허가·점용료는 부동산임대업(법제처 15-0228)이라 임대 업종 줄로 대조 — confItems 의 gapKey 와 같게(2026-12-03 법령 재검토: 공원 점용 몫은 점용료를 과세 매출로 신고한 기간만) */
  const gk = f.type === 'use_permit' ? 'lease' : f.type;
  if (gk && gap.has(gk) && cf?.sales !== 'yes') return { grade: 3, why: `신고서 과세표준 명세에 ${GAP[gk][1]} 매출이 없음 — 사용료를 과세 매출로 신고했는지 먼저 확인`, q: ['Q10', 'Q28'], gap: GAP[gk][1] };
  return { grade: 2, why: '과세 매출을 신고하는 시설의 지출 — 세금계산서·계약서로 그 시설 것임을 보임', q: ['Q09', 'Q16'] };
}
function issuesOf(D: Data, o: CbIn, c: Case, facsOf: (c: Case) => FacSum[], docs: FiledDoc[]): Issue[] {
  const base = { key: `${c.k}|${c.pre ? 0 : 1}`, k: c.k, name: c.name, pre: c.pre, left: c.left, cdue: c.cdue, due: c.due };
  if (c.mode === 'corr' && c.corr) return [{ ...base, grade: o.conf?.apport === 'other' ? 4 : 1, fac: '(신고서 숫자로 다시 계산)', amt: c.corr.delta, why: o.conf?.apport === 'other' ? '당초 명세서가 공급가액 비율이 아닌 기준으로 나눔(청구인 확인) — 나눌 기준을 질의로 정한 뒤 청구' : `당초 명세서의 공통매입세액 ${[...new Set(c.corr.parts.map(x => x.sec.replace(/\(.*\)/, '')))].join('·') || '안분'} 계산을 신고서 숫자로 다시 하면 불공제가 줄어듦`, est: false, q: ['Q20', 'Q21'] }];
  const F = facsOf(c).filter(f => f.claim > 0); const tot = F.reduce((n, f) => n + f.claim, 0); if (!tot || c.gain <= 0) return [];
  const gap = gapTypes(docs, c.k); const out: Issue[] = F.map(f => ({ ...base, ...gradeFac(D, o, f, gap, c.k), fac: f.fac, type: f.type, amt: Math.floor(c.gain * f.claim / tot), est: c.mode === 'cand' }));
  const rest = c.gain - out.reduce((n, x) => n + x.amt, 0); if (out.length) out[0].amt += rest;
  /* 조성공사의 옹벽·석축(부지 경계인지 도면으로 아직 모름 — 예시 설정 confirmed.wall === false)은 공제 몫에서 빼 두었다 — 넣었을 때 늘어날 몫을 4등급(확인 뒤 청구)으로 따로 센다.
     그 시설 몫(c.gain × 시설 공제 ÷ 합계)에 공제 몫 비(뺀 몫 ÷ 지금 몫)를 곱한 어림 — 이번 청구(c.gain)에는 들어 있지 않다(2026-12-10 운영자 '그렇게 해') */
  for (const f of F) { const h = o.wallHeld?.[f.fac] ?? 0; if (!(h > 0) || !(typeof f.share === 'number' && f.share > 0)) continue; const amt = Math.floor(c.gain * f.claim / tot * h / f.share); if (amt <= 0) continue;
    out.push({ ...base, grade: 4, why: '조성공사의 옹벽·석축이 건물·시설을 받치는 구축물인지, 부지 경계(흙깎기·흙쌓기 면)를 받치는 토지 조성인지 도면으로 아직 확인하지 않음 — 부지 조성 옹벽은 토지 가치로 보아 불공제(심사부가2013-0213, 부가가치세과-437)라 이번 청구에서 빼고, 도면(옹벽 위치·높이)과 공유재산대장(옹벽을 구축물로 따로 올려 감가상각하는지)으로 구축물임을 확인하면 면적 비율로 더 청구(조심2014부3273 — 공장 부지 보강토 옹벽 공제, 집행기준 39-80-1)', q: ['Q19'], fac: f.fac, type: f.type, amt, est: c.mode === 'cand', wall: true }); }
  return out;
}
/** 경정청구할 신고서(기한 안·확정신고 전 예정 제외·돌려받을 몫 > 0)의 쟁점 목록 — 금액 큰 순이 아니라 신고서 순 */
export function caseIssues(D: Data, o: CbIn): Issue[] { const { cases, docs, facsOf } = buildCases(D, o); return cases.filter(c => c.left >= 0 && !c.nextFin && c.gain > 0).flatMap(c => issuesOf(D, o, c, facsOf, docs)); }
/** 돌려받을 몫 나누기(2026-11-24 수성구 2021년 제2기 — (18)이 (16)보다 커지던 것): 당초 (17)에서 뺄 수 있는 몫 cut(당초 (17)을 넘지 않음)과
 *  당초 신고에 아예 없던 세금계산서라 (10)·(16)에 더할 몫 add(매입처별 세금계산서합계표를 경정청구서와 함께 냄 — 부가가치세법 시행령 제74조 제2호, 가산세 없음 제108조 제6항) */
export type Split = { byInv?: boolean /* 추가분을 당초 합계표(전자분 0매)로 가름 — 어림 아님 */; cut: number; add: number; addAmt: number | null; cutAmt: number | null; card: number; cardAmt: number;
  /* 당초 신고에 들어갈 수 없는 세금계산서(세액 작은 것부터 더해 당초 (10)+(12) 세액을 넘는 것 — 2026-12-08 2021년 제2기 확정 재검토: 당초 (10)보다 세액이 큰 세금계산서를 '당초 (17)에서 뺀다'고 적던 것)는
     (10)에 세액 전부(addFull)를 더하고 그 면세 몫(addNd)은 공통매입세액 안분으로 (17)에 더한다. add 는 그 가운데 공제 몫(= g − cut). nd 는 03 명세서 안분 줄(시설·비율별) */
  addFull: number; addFullAmt: number; addNd: number; addNdAmt: number; addN: number; newRows: CbRow[]; nd: NdX[];
  /* addNd 가운데 공사 내역서 공종으로 나뉜 토지 관련(토지 조성·철거·도면 확인 전 옹벽 — 명세서 ⑥)·무료 구역 전용(면세 — 명세서 ⑤) 몫. 나머지(addNd − 둘)만 3-1 공통매입세액 안분(2026-12-13 여섯 번째 검토: 조성공사 선금의 토지 조성 몫까지 '사용 면적 비율 면세 몫'으로 3-1 에 적던 것) */
  addLand: number; addLandAmt: number; addLandN: number; addFree: number; addFreeAmt: number; addFreeN: number };
export type NdX = { fac: string; share: number; tax: number; amt: number; nd: number; land: number; landAmt: number; free: number; freeAmt: number; pm?: boolean /* 과세기간별 공급가액 비율 시설(시행령 제81조 제1항) — 아니면 사용 면적 비율(제4항) */ };
export const SPLIT0: Split = { cut: 0, add: 0, addAmt: 0, cutAmt: 0, card: 0, cardAmt: 0, addFull: 0, addFullAmt: 0, addNd: 0, addNdAmt: 0, addN: 0, newRows: [], nd: [], addLand: 0, addLandAmt: 0, addLandN: 0, addFree: 0, addFreeAmt: 0, addFreeN: 0 };
/** 함께 고치는 매출(예시 설정 confirmed.amend — 사용료 매출을 신고하지 않았던 과세기간을 이번 경정청구서에서 바로잡음, 2026-12-19 운영자 「2024년 포함판으로 20개 분기 다시 만들어」).
 *  사용료 수입 실적표의 그 해 과세 공급가액(o.fee — 부가세 포함 요금을 1.1 로 나눈 값)을 신고서 기간과 겹치는 운영 일수(개관일 open 부터 그 해 끝까지 가운데)로 나눈다 — 반기·분기 실적이 없을 때의 어림이라 사유서·안내에 그렇게 적는다.
 *  매출세액은 공급가액의 10%(부가가치세법 제30조). 같은 신고서의 돌려받을 세액은 매입세액 공제 몫에서 이 매출세액을 뺀 값 */
/** 함께 고치는 매출 한 문장 — 사유서·06 경정 내용 공용 */
export function saleReason(s: LateSale, gain: number): string {
  const f = s.facs.map(x => `${x.fac} ${fmt(x.amt)}원(${saleSrc(x, '실적의 ')})`).join(', ');
  return ` 또한 같은 과세기간 사용료 매출 공급가액 ${fmt(s.amt)}원(${f})을 과세표준에서 빠뜨렸으므로 (4) 기타(정규영수증 외 매출분)에 더하고 매출세액 ${fmt(s.tax)}원을 더하여(부가가치세법 제29조·제30조), 공제받을 매입세액 ${fmt(gain)}원에서 이 매출세액을 뺀 ${fmt(gain - s.tax)}원의 환급을 청구함 — ${s.est ? '공급가액은 사용료 수입 실적표의 그 해 과세 사용료(부가가치세 포함 금액으로 보아 1.1 로 나눔)를 개관일부터의 운영 일수로 이 신고 기간에 나눈 값이며, 세외수입 수납부의 수납일별 금액(카드·현금영수증분은 (3) 칸)으로 고쳐 적을 수 있음.' : '공급가액은 세외수입 수납부의 이 신고 기간 수납액(부가가치세 포함)을 1.1 로 나눈 값임(카드·현금영수증분은 (3) 칸).'}`; }
export type LateSaleFac = { fac: string; amt: number; days: number; total: number; year: number; from: string; to: string; src?: string /* 기관 설정의 시설 이름(fac 는 보이는 이름으로 줄인 것) */; pk: string /* 신고서 기간 키 YYYY-MM(첫 달) — salesIn 키 */; gross?: number /* 넣은 수납액(부가세 포함) — 있으면 amt = gross ÷ 1.1 */ };
export type LateSale = { amt: number; tax: number; est: boolean /* 운영 일수 어림이 하나라도 있으면 true */; facs: LateSaleFac[] };
/** 매출 공급가액을 어떻게 셌는지 한 토막 — 넣은 수납액이면 그 금액, 아니면 연간 실적의 운영 일수 몫 */
export const saleSrc = (x: LateSaleFac, est = '사용료 수입 실적의 '): string => x.gross != null ? `${x.from}~${x.to} 세외수입 수납액 ${fmt(x.gross)}원 ÷ 1.1` : `${x.year}년 ${est}${x.days}/${x.total}일`;   /* est: 어림 문장의 가운데 말 — 자리마다 이전 판 글자 그대로(보낸 서류와 같게) */
export function lateSale(o: CbIn, d: FiledDoc): LateSale | null {
  const k = `${d.year}-${d.half}`; const out: LateSale = { amt: 0, tax: 0, est: false, facs: [] };
  const day = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))) / 864e5;
  const ymd0 = (y: number, m: number, dd: number) => `${y}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  const iso = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10); const pk = `${d.year}-${String(d.from).padStart(2, '0')}`;
  for (const [fac, cf] of Object.entries(o.conf?.fac ?? {})) { if (!(cf?.amend ?? []).includes(k)) continue; const fy = o.fee?.[fac]?.[String(d.year)]; const inp = o.salesIn?.[fac]?.[pk];
    if (inp == null && !(fy?.tax && fy.tax > 0)) continue;
    const y = d.year; const s0 = cf.open && cf.open.slice(0, 4) === String(y) ? cf.open : ymd0(y, 1, 1); const e0 = ymd0(y, 12, 31);
    const last = new Date(Date.UTC(y, d.to, 0)).getUTCDate(); const a = Math.max(day(s0), day(ymd0(y, d.from, 1))), b = Math.min(day(e0), day(ymd0(y, d.to, last)));
    const days = Math.max(0, b - a + 1), total = day(e0) - day(s0) + 1; if (!days) continue;
    const gross = inp != null && inp >= 0 ? Math.round(inp) : undefined;   /* 넣은 수납액이 0 이면 그 기간 매출 없음 */
    const amt = gross != null ? Math.round(gross / 1.1) : Math.round(fy!.tax * days / total); if (gross == null) out.est = true;
    if (!amt && gross == null) continue; out.amt += amt; out.facs.push({ fac, amt, days, total, year: y, from: iso(a), to: iso(b), pk, ...(gross != null ? { gross } : {}) }); }
  if (!out.facs.length || !out.amt) return null; out.tax = Math.round(out.amt / 10); return out; }
export function splitGain(d: FiledDoc, g0: number, ga0: number | null | undefined, cd?: { cardG: number; cardAmt: number; rows?: CbRow[] }, pmFac: string[] = []): Split {
  /* 카드 몫 먼저 — (15)로 가고 세금계산서 몫만 (17)·(10)으로 나눔 */
  const card = Math.min(g0, Math.max(0, cd?.cardG ?? 0)); const cardAmt = card ? Math.max(0, cd?.cardAmt ?? 0) : 0; const g = g0 - card; const ga = ga0 != null ? Math.max(0, ga0 - cardAmt) : ga0;
  const c17 = Math.max(0, d.cells[17]?.tax ?? 0), a17 = d.cells[17]?.amt ?? null;
  const R = (cd?.rows ?? []).filter(r => !r.card && r.claim > 0);
  if (!R.length) { const cut = Math.min(g, c17); const add = g - cut;
    if (add > 0 && ga != null && a17 != null) return { ...SPLIT0, cut, add, addAmt: Math.max(0, ga - a17), cutAmt: Math.min(ga, a17), card, cardAmt, addFull: add, addFullAmt: Math.max(0, ga - a17) };   /* (17)을 다 빼면 뺀 공급가액 = 당초 (17) 금액 */
    const addAmt = ga != null && g ? Math.round(ga * add / g) : null;
    return { ...SPLIT0, cut, add, addAmt, cutAmt: ga != null ? ga - (addAmt ?? 0) : null, card, cardAmt, addFull: add, addFullAmt: addAmt ?? 0 }; }
  /* 세액 작은 것부터 당초 (10)+(12) 세액 안에 들어가는 만큼만 '당초 신고에 넣은 것'으로 — 넘는 것은 당초 신고에 없던 세금계산서 */
  const cap = Math.max(0, d.cells[10]?.tax ?? 0) + Math.max(0, d.cells[12]?.tax ?? 0); const ded = Math.max(0, d.cells[18]?.tax ?? 0);
  /* 당초 신고서와 함께 저장된 매입처별 세금계산서합계표에 전자세금계산서가 한 장도 없으면(전자분 소계 0) 당초 (10)은 「전자세금계산서 외」 명세의 업체 것뿐 — 승인번호가 있거나 그 명세에 없는 업체의 세금계산서는 어림 없이 당초 신고에 없던 것(2026-12-14 분기 재검토: 수성구 2021년 제2기) */
  const inv = d.inv, dg = (x: string) => (x ?? '').replace(/\D/g, ''); const sure = (r: CbRow) => !!inv?.eZero && (!!r.apno || !inv.paper.includes(dg(r.sreg)));
  const inR: CbRow[] = [], newR: CbRow[] = []; let cum = 0; for (const r of [...R].sort((a, b) => a.tax - b.tax)) { if (!sure(r) && cum + r.tax <= cap + 1) { cum += r.tax; inR.push(r); } else newR.push(r); }
  const cl = (L: CbRow[]) => L.reduce((n, r) => n + r.claim, 0), camt = (L: CbRow[]) => L.reduce((n, r) => n + (r.tax ? Math.round(r.amt * r.claim / r.tax) : 0), 0);
  let claimIn = cl(inR), claimNew = cl(newR);
  { let rem = ded; const x = Math.min(rem, claimIn); claimIn -= x; rem -= x; claimNew -= Math.min(rem, claimNew); }   /* 당초 (18)에 이미 든 공제는 당초 신고분에서 먼저 */
  { const diff = g - (claimIn + claimNew); if (diff) { if (claimNew + diff >= 0) claimNew += diff; else { claimIn = Math.max(0, claimIn + claimNew + diff); claimNew = 0; } } }   /* 돌려받을 몫과 맞춤(반올림·카드 몫) */
  const cut = Math.min(claimIn, c17), excess = claimIn - cut, add = claimNew + excess;
  const taxNew = newR.reduce((n, r) => n + r.tax, 0), amtNew = newR.reduce((n, r) => n + r.amt, 0), newAmt = camt(newR), exAmt = claimIn > 0 ? Math.round(camt(inR) * excess / claimIn) : 0;
  const addNd = Math.max(0, taxNew - claimNew), addNdAmt = Math.max(0, amtNew - newAmt); const addAmt = newAmt + exAmt;
  const cutAmt = ga != null ? Math.max(0, Math.min(ga - addAmt, a17 ?? Infinity)) : null;
  const K = new Set<string>(); for (const r of newR) if (!r.sum) K.add(r.apno || `${r.sreg || r.sup}|${r.d}|${(r.desc ?? '').replace(/\s+/g, '')}`);
  const ndM = new Map<string, NdX>(); const WA = worksAll(); const LK = new Set<string>(), FK = new Set<string>();
  for (const r of newR) { const share = r.tax > 0 ? Math.round(r.claim / r.tax * 10000) / 10000 : 1; const k = pmFac.includes(r.fac) ? r.fac : `${r.fac}|${share}`; /* 공급가액 비율 시설은 그 과세기간 비율이 하나 — 줄마다 원 단위 반올림으로 비율이 조금 달라도 한 줄로 */ const x = ndM.get(k) ?? { fac: r.fac, share, tax: 0, amt: 0, nd: 0, land: 0, landAmt: 0, free: 0, freeAmt: 0, ...(pmFac.includes(r.fac) ? { pm: true } : {}) }; const nd = r.tax - r.claim; x.tax += r.tax; x.amt += r.amt; x.nd += nd;
    /* 시설 공사 내역서 공종 비율(eff)로 공제한 줄이면 불공제 몫을 공종대로 — 토지(land·civil·도면 확인 전 wall) → ⑥, 무료 구역(free) → ⑤, 같이 쓰는 공종의 면세 몫만 3-1 */
    const w = WA[r.fac]; const S = w?.sums; const dir = S ? S.tax + S.common + S.land + S.free + S.wall + S.civil : 0;
    if (S && dir > 0 && nd > 0 && Math.abs(share - w!.eff) < 0.002) { const fl = (S.land + S.civil + (w!.wallOk ? 0 : S.wall)) / dir, ff = S.free / dir; const lt = Math.min(nd, Math.round(r.tax * fl)), ft = Math.min(nd - lt, Math.round(r.tax * ff));
      x.land += lt; x.landAmt += Math.round(r.amt * fl); x.free += ft; x.freeAmt += Math.round(r.amt * ff); const id = r.apno || `${r.sreg || r.sup}|${r.d}`; if (lt > 0) LK.add(id); if (ft > 0) FK.add(id); }
    ndM.set(k, x); }
  const ndL = [...ndM.values()].filter(x => x.nd > 0).sort((a, b) => b.nd - a.nd); const sm = (f: (x: NdX) => number) => ndL.reduce((n, x) => n + f(x), 0);
  return { ...(inv?.eZero && newR.some(sure) ? { byInv: true } : {}), cut, add, addAmt, cutAmt, card, cardAmt, addFull: taxNew + excess, addFullAmt: amtNew + exAmt, addNd, addNdAmt, addN: K.size, newRows: newR, nd: ndL,
    addLand: sm(x => x.land), addLandAmt: sm(x => x.landAmt), addLandN: LK.size, addFree: sm(x => x.free), addFreeAmt: sm(x => x.freeAmt), addFreeN: FK.size }; }
export function caseCorrDocs(D: Data, o: CbIn, pick?: (g: Grade) => boolean): Map<string, CorrDoc[]> {
  const M = new Map<string, CorrDoc[]>(); const { cases, facsOf } = buildCases(D, o, pick);
  const most = (xs: (string | undefined)[]) => { const c = new Map<string, number>(); for (const x of xs) if (x) c.set(x, (c.get(x) ?? 0) + 1); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''; };
  const addr0 = most(cases.map(c => c.d.addr)), office0 = most(cases.map(c => c.d.office)), rep0 = most(cases.map(c => c.d.rep)), tel0 = most(cases.map(c => c.d.tel));
  for (const c of cases) { if (c.left < 0 || c.nextFin || c.gain <= 0) continue; const d = c.d; const t = (n: number) => d.cells[n]?.tax ?? null;
    const ded = t(18) ?? 0, c9 = t(9); const F = facsOf(c); const nd2 = d.nd?.reasons[2]?.tax ?? 0, nd5 = d.nd?.reasons[5]?.tax ?? 0; const why = nd2 >= nd5 && nd2 > 0 ? "'사업과 직접 관련 없는 지출'(부가가치세법 제39조 제1항 제4호)" : nd5 > 0 ? "'면세사업 관련'(부가가치세법 제39조 제1항 제7호)" : '불공제';   /* 불공제했던 사유 칸의 조문까지 사유서에(2026-12-13 분기 서류 세 번째 검토) */
    if (c.mode === 'corr' && c.corr) { M.set(`${c.k}|${c.pre ? 0 : 1}`, [{ ...c.corr, reg: c.corr.reg || d.reg || o.reg, addr: d.addr || addr0 || undefined, rep: rep0 || d.rep || undefined, tel: tel0 || d.tel || undefined, filedOn: d.filedOn, office: d.office || office0 || undefined, pen: c.corr.pen ?? d.pen ?? null, due: c.corr.due ?? d.due ?? null, tb: c.corr.tb ?? d.cells[9]?.amt ?? null }]); continue; }
    /* 시설 이름은 상위 시설로 모아 한 번씩 — 건립·조성 공사 묶음·전용 구역(split 의 하위 시설)을 따로 세면 같은 시설이 두 번 나오고 'N곳'이 부풀었다(2026-12-13 아홉 번째 검토) */
    const site = [...new Set(F.map(f => short(o.subOf?.[f.fac] ?? f.fac)))];
    /* 시행령 제46조는 공제 조문이 아니라 지자체가 공급해도 면세하지 않는 사업의 범위 — 공제는 법 제38조 제1항 제1호, 그 시설이 과세사업인 까닭으로 제46조 제3호의 업종을 붙인다(2026-12-14 열한 번째 검토: '공제 대상(제38조, 시행령 제46조)'로 잘못 이어 붙어 있었음) */
    const IND: Record<string, string> = { lease: '부동산임대업', use_permit: '부동산임대업', sports: '기타 스포츠시설 운영업', golf: '골프장 및 스키장 운영업', food: '음식점업·소매업', lodging: '숙박업' };
    const inds = [...new Set(F.map(f => IND[f.type ?? '']).filter(Boolean))];
    const lawPub = `부가가치세법 제38조 제1항 제1호${inds.length ? ` — 지방자치단체가 공급하는 것이라도 ${inds.join('·')}은 면세하지 않음: 같은 법 시행령 제46조 제3호` : ''}`;
    const names = site.slice(0, 3).join('·') + (site.length > 3 ? ` 등 ${site.length}곳` : '');
    const sp = splitGain(d, c.gain, c.gainAmt, c, o.pmFac);
    /* 카드 몫은 세금계산서 몫(불공제 cut·추가 add)과 별개의 (15) 금액 — '이 가운데'라고 쓰면 불공제 몫 안에 든 것처럼 읽혀 '그 밖에'로, 합계를 함께 적음(2026-12-08 2022년 제1기 예정 재검토) */
    const gT = c.gain - sp.card;   /* 세금계산서 몫 */
    const cardS = sp.card > 0 ? ` 그 밖에 ${fmt(sp.card)}원은 부가가치세액이 따로 적힌 지방자치단체구매카드(신용카드) 매출전표로 받았는데 당초 신고에 넣지 않은 것이라 신용카드매출전표등 수령명세서를 경정청구서와 함께 제출하고(부가가치세법 제46조 제3항, 같은 법 시행령 제74조 제2호) 그 밖의 공제매입세액 (15)에 더함 — 돌려받을 세액은 모두 ${fmt(c.gain)}원.` : '';
    /* 안분 기준 한 문장(운영자 2026-12-07 '사유서에 시설 단위 공급가액 비율 쓴 이유 한 문장 넣어') — 세무서가 사업장 전체 공급가액 비율을 요구할 수 있어, 시설마다 실지귀속을 먼저 가른 뒤 그 시설 안의 비율로 나눈 까닭을 적는다(과세·면세가 섞인 시설이 있을 때만) */
    const apS = F.some(f => typeof f.share === 'number' && f.share < 1) ? ' 공통매입세액은 사업장 전체 공급가액 비율이 아니라 시설(건물·부지)마다 실지귀속을 먼저 가른 뒤 그 시설 안의 과세·면세 비율로 나눴으며, 공급가액이 없는 행정·무료 몫과 섞인 지출은 공급가액 비율을 쓸 수 없어 사용 면적 비율로 나눴음(부가가치세법 시행령 제81조 — 제1항·제4항, 부가가치세 집행기준 40-81-6 제1호, 대법원 2018. 1. 25. 선고 2017두55329 판결).' : '';
    /* 건물 건립공사를 준공내역서로 나눈 분기 — 지하층 터파기·흙막이를 공제 쪽에 넣은 근거 한 문장(운영자 2026-12-10 '흙막이 공사가 환급 받을 수 있다는 근거를 환급 근거에 넣었어?') */
    const WK = worksAll(); const wkS = F.some(f => /건립|신축|증축/.test(f.fac) && (WK[f.fac]?.lines ?? []).some(l => l.cls === 'common' && /흙막이|터파기|지하층|버팀|가시설/.test(l.label.replace(/\s+/g, '')))) ? ' 건립공사는 준공내역서로 공종을 나눠, 건물 지하층을 짓기 위한 터파기·흙막이 가시설(버팀보·CIP·SGR·앵커)·영구배수 공사는 토지 관련이 아니라 건물 공사이므로 과세 면적 비율로 공제하고(국세청 부가22601-1375·부가46015-65, 부가가치세 집행기준 39-80-1) 부지 조성·흙깎기·기존 건축물 철거 공종은 공제에서 뺐음(같은 법 시행령 제80조).' : '';
    /* 옹벽·석축(wall)을 공제 몫에 넣은 시설(WORKS_V 5)이 이 분기에 있으면 그 근거 — 2026-12-09 운영자 '근거가 있으면 넣고 근거도 반영해' */
    const wkOf = (fac: string) => WK[fac] ?? Object.entries(WK).find(([k]) => k.split('(')[0] === fac.split('(')[0])?.[1];
    const wlH = F.some(f => { const w = wkOf(f.fac); return !!w && w.wallOk === false && w.lines.some(l => l.cls === 'wall'); }) ? ' 조성공사의 옹벽·석축 가운데 건물·시설을 받치는지 도면으로 확인하지 않은 것은 이번 청구의 공제 몫에 넣지 않았음.' : '';
    /* 공제 몫에 넣은 옹벽이 어느 공사의 것인지로 부른다 — 2026-12-13 분기 서류 재검토: 조성공사 옹벽을 뺀 뒤에도 '조성공사의 옹벽은 공제하였음'이라 적혀(넣은 것은 건립공사 옹벽뿐) 사실과 달랐음 */
    const wlIn = F.filter(f => { const w = wkOf(f.fac); return !!w && w.wallOk !== false && w.lines.some(l => l.cls === 'wall'); }); const wlB = wlIn.filter(f => /건립|신축|증축/.test(f.fac)).length;
    /* 준공도면으로 확인한 조성공사 옹벽·흙막이(예시 설정 confirmed.wall·under → vat_works drawMap, 2026-12-14 운영자 '토목 공사가 세액공제 되는지 여부야') */
    const wlD = wlIn.some(f => !/건립|신축|증축/.test(f.fac) && !!wkOf(f.fac)?.wallSrc);
    const ugS = F.some(f => (wkOf(f.fac)?.lines ?? []).some(l => l.cls === 'common' && /지하층 건물 터파기의 흙막이\(준공도면 확인\)$/.test(l.label))) ? ' 조성공사 가운데 지하층 건물(지하 주차장)을 짓기 위한 흙막이 가시설은 준공도면(설계개요·횡단면도)으로 그 터파기용임을 확인해 건물 공사로 보아 과세 면적 비율로 공제하였음(국세청 부가22601-1375·부가46015-65).' : '';
    const fwS = F.some(f => (wkOf(f.fac)?.lines ?? []).some(l => l.cls === 'free' && /무료 구역만 받치는 옹벽\(준공도면 확인\)$/.test(l.label))) ? ' 무료로 여는 구역(족구장 등)만 받치는 옹벽은 준공도면으로 위치를 확인해 공제하지 않았음(부가가치세법 제39조 제1항 제7호).' : '';
    const wpS = F.some(f => (wkOf(f.fac)?.lines ?? []).some(l => l.cls === 'tax' && / — 유료 구장만 받치는 구간 [\d.]+m\/[\d.]+m\(준공도면 전개도 길이 비례\)$/.test(l.label))) ? ' 유료 구장만 받치는 옹벽 구간은 준공도면(옹벽 전개도·횡단면도)으로 확인해 과세사업 전용 구축물로 전액 공제하고, 주차장 진입부 등 무료·면세 구역만 받치는 구간은 공제하지 않았으며, 금액은 구간 길이로 나눔(시행령 제81조 제1항).' : '';
    const wlWho = wlB === wlIn.length ? '건립공사' : wlB ? '건립·조성공사' : '조성공사';
    const wlS = (wlIn.length ? ` ${wlWho}의 옹벽·석축은 콘크리트·석재로 따로 쌓은 구조물로 토지와 구분되는 감가상각자산인 구축물이므로 과세 면적 비율로 공제하였음(부가가치세 집행기준 39-80-1, 조세심판원 조심2014부3273·조심2013부1373, 국세청 심사부가2010-0206·심사부가2008-0092; 흙깎기·흙쌓기·부지 정지 공종은 토지 관련으로 뺌)${wlD ? `. 조성공사 옹벽은 준공도면으로 유료 구장·건물이 놓인 부지를 받치는 것을 확인함` : ''}.` : '') + wlH + ugS + fwS + wpS;
    const tail = `${apS}${wkS}${wlS}${cardS} 세부 근거는 붙임 서류.`;   /* 06 엑셀은 세무서가 요구할 때 내므로 '붙임 엑셀'이라 하지 않는다(2026-12-13 네 번째 검토) */
    /* 개관 전(건립·조성 중) 분기는 '사용료를 과세 매출로 신고하는 시설'이 그 분기의 사실이 아니다 — 공사비는 과세사업에 '사용될' 재화·용역의 매입세액(법 제38조 제1항 제1호)이고 개관 뒤 사용료를 과세 매출로 신고한다는 문장으로(2026-12-08 실자료 재검토, 2021~2025년 공사 분기) */
    const building = F.some(f => /건립|조성|신축|건설/.test(f.fac));
    /* 사용료를 신고하지 않은 과세기간이 있는 시설(예시 설정 confirmed.unreported)이 들어 있으면 '개관 뒤 신고함'을 그대로 단정하지 않는다 — 그 기간 매입은 청구에서 뺐다는 사실을 함께(2026-12-13 네 번째 검토) */
    const cfu = (f: FacSum) => o.conf?.fac?.[f.fac]; const unrep = F.some(f => (cfu(f)?.unreported ?? []).some(k => !(cfu(f)?.amend ?? []).includes(k))); const amd = F.some(f => (cfu(f)?.amend ?? []).length > 0);
    /* 미신고 과세기간을 모두 함께 고치면(confirmed.amend) '뺌'이 아니라 '함께 고침' */
    const unrepS = unrep ? ' — 사용료를 과세 매출로 신고하지 않은 과세기간의 매입은 이번 청구에서 뺌' : amd ? ' — 사용료 매출을 신고하지 않았던 과세기간은 그 매출을 그 과세기간 경정청구서 과세표준에 넣어 함께 고침' : '';
    const head = building ? `사용료를 과세 매출로 신고하는 시설(${names} — 건립·조성 중이던 분기의 공사비는 과세사업에 사용될 재화·용역의 매입세액으로 공제 대상이고(부가가치세법 제38조 제1항 제1호) 개관 뒤 사용료를 과세 매출로 신고함${unrepS})` : `사용료를 과세 매출로 신고하는 시설(${names}${unrepS})`;
    const reason = sp.add > 0 ? `${head}의 공사·관리·운영비 매입세액 ${fmt(gT)}원 가운데 ${sp.cut ? `${fmt(sp.cut)}원은 ${why}로 불공제하고 ` : ''}${fmt(sp.add)}원은 받은 세금계산서를 신고에 넣지 않았음. 과세사업에 쓴 매입세액은 공제 대상(${lawPub})이므로 빠진 세금계산서${sp.addN ? ` ${sp.addN}매(세액 ${fmt(sp.addFull)}원)` : ''}를 매입처별 세금계산서합계표로 함께 제출해 (10)에 더하고${sp.addNd > 0 ? ` 공제하지 않는 몫 ${fmt(sp.addNd)}원은 (17)에 더하여${sp.addLand + sp.addFree > 0 ? `(공사 내역서 공종대로 ${[sp.addLand ? `토지 조성·철거 몫 ${fmt(sp.addLand)}원은 토지의 자본적 지출 관련(같은 법 시행령 제80조)` : '', sp.addFree ? `무료 구역 몫 ${fmt(sp.addFree)}원은 면세사업등 관련` : '', sp.addNd - sp.addLand - sp.addFree > 0 ? `같이 쓰는 공종의 면세 몫 ${fmt(sp.addNd - sp.addLand - sp.addFree)}원은 공통매입세액 안분(${ndBasis(sp.nd).how})` : ''].filter(Boolean).join(', ')})` : `(공통매입세액 안분 — ${ndBasis(sp.nd).how})`}` : ''}(같은 법 시행령 제74조 제2호) 공제받는 매입세액을 ${fmt(gT)}원 늘려 경정을 청구함.${tail}` : sp.cut > 0 ? `${head}의 공사·관리·운영비 매입세액 ${fmt(sp.cut)}원을 ${why}로 불공제함. 과세사업에 쓴 매입세액은 공제 대상(${lawPub})이므로 공제받지 못할 매입세액을 ${fmt(sp.cut)}원 줄여 경정을 청구함${F.some(f => typeof f.share === 'number' && f.share < 1) ? '(같이 쓰는 건물은 과세 면적 비율만, 같은 법 시행령 제81조)' : ''}${c.mode === 'cand' ? ' — 금액은 계약으로 짐작한 값, 세금계산서로 확인 뒤 확정' : ''}.${tail}` : `사용료를 과세 매출로 신고하는 시설(${names})의 운영비 매입세액 ${fmt(c.gain)}원은 부가가치세액이 따로 적힌 지방자치단체구매카드(신용카드) 매출전표로 받은 것인데 당초 신고에 넣지 않았음. 과세사업에 쓴 매입세액은 공제 대상(부가가치세법 제38조·제46조 제3항, 같은 법 시행령 제46조)이므로 신용카드매출전표등 수령명세서를 경정청구서와 함께 제출하고(같은 법 시행령 제74조 제2호) 그 밖의 공제매입세액 (15)에 ${fmt(c.gain)}원을 더해 경정을 청구함. 세부 근거는 붙임 엑셀·사유서.`;
    const doc: CorrDoc = { k: c.k, kind: d.kind, file: d.file, reg: d.reg || o.reg, delta: c.gain, reason, addr: d.addr || addr0 || undefined, rep: rep0 || d.rep || undefined, tel: tel0 || d.tel || undefined, filedOn: d.filedOn, office: d.office || office0 || undefined,
      cells: [...(sp.add > 0 ? [{ n: 10, label: '세금계산서 수취분 일반매입', amt: d.cells[10]?.amt ?? null, before: t(10), after: (t(10) ?? 0) + sp.addFull }] : []), ...(sp.card > 0 ? [{ n: 15, label: '그 밖의 공제매입세액(신용카드매출전표등 수령명세서 제출분)', amt: d.cells[15]?.amt ?? null, before: t(15), after: (t(15) ?? 0) + sp.card }] : []), { n: 16, label: '매입세액 합계', amt: d.cells[16]?.amt ?? null, before: t(16), after: (t(16) ?? 0) + sp.addFull + sp.card }, { n: 17, label: '공제받지 못할 매입세액', amt: d.cells[17]?.amt ?? null, before: t(17), after: t(17) != null ? t(17)! - sp.cut + sp.addNd : null }, { n: 18, label: '차감계(공제받는 매입세액)', amt: d.cells[18]?.amt ?? null, before: ded, after: ded + c.gain }],
      parts: [...(d.nd || sp.addLand || sp.addFree ? [{ sec: '명세서', rows: (() => { const nd6 = d.nd?.reasons[6]?.tax ?? 0; const cutN = nd2 >= nd5 ? 2 : 5; const cb = cutN === 2 ? nd2 : nd5;
          /* 당초 신고에 없던 세금계산서의 토지 조성 몫은 ⑥, 무료 구역 몫은 ⑤ 에 더함 — 그 줄 경정 후 = 당초 − 뺀 몫 + 더한 몫 */
          return [...(d.nd ? [{ label: cutN === 2 ? '② 사업과 직접 관련 없는 지출' : '⑤ 면세사업등 관련', before: cb, after: cb - Math.min(sp.cut, cb) + (cutN === 5 ? sp.addFree : 0) }] : []),
            ...(sp.addFree > 0 && cutN !== 5 ? [{ label: '⑤ 면세사업등 관련', before: nd5, after: nd5 + sp.addFree }] : []), ...(sp.addLand > 0 ? [{ label: '⑥ 토지의 자본적 지출 관련', before: nd6, after: nd6 + sp.addLand }] : [])]; })() }] : []),
        ...(sp.addNd - sp.addLand - sp.addFree > 0 ? [{ sec: '안분', rows: [{ label: `⑭ 불공제 매입세액 — 당초 신고에 없던 세금계산서의 공통매입세액 안분(면세 몫, ${ndBasis(sp.nd).how})`, before: d.nd?.common?.nd ?? 0, after: (d.nd?.common?.nd ?? 0) + sp.addNd - sp.addLand - sp.addFree }] }] : [])],
      payBefore: c9 != null ? c9 - ded : null, payAfter: c9 != null ? c9 - ded - c.gain : null, tb: d.cells[9]?.amt ?? null, pen: d.pen ?? null, due: d.due ?? null };
    /* 함께 고치는 매출(confirmed.amend) — (4) 기타 매출·(9) 합계·과세표준에 더하고 돌려받을 세액에서 그 매출세액을 뺀다. 돌려받을 세액이 0 이하가 되면 경정청구가 아니라 수정신고라 이 신고서는 청구 목록에서 빠진다(delta > 0 만) */
    const ls = lateSale(o, d);
    if (ls) { doc.sale = { amt: ls.amt, tax: ls.tax, est: ls.est, facs: ls.facs.map(x => ({ ...x, src: x.fac, fac: short(o.subOf?.[x.fac] ?? x.fac) })) }; doc.delta = c.gain - ls.tax;
      doc.cells = [{ n: 4, label: '과세 기타(정규영수증 외 매출분)', amt: d.cells[4]?.amt ?? null, before: t(4), after: (t(4) ?? 0) + ls.tax }, { n: 9, label: '매출 합계', amt: d.cells[9]?.amt ?? null, before: t(9), after: (t(9) ?? 0) + ls.tax }, ...doc.cells];
      if (doc.payAfter != null) doc.payAfter += ls.tax; doc.reason = `${doc.reason ?? ''}${saleReason(doc.sale, c.gain)}`; }
    M.set(`${c.k}|${c.pre ? 0 : 1}`, [doc]); }
  let pg = 0; for (const k of [...M.keys()].sort()) for (const x of M.get(k)!) x.page = ++pg;
  return M;
}

/** 신고서(분기)마다 그 신고의 원본 신고서·이번에 공제로 옮기는 매입 건·시설 합계 — caseCorrDocs 와 같은 열쇠('YYYY-H|0예정·1확정')·같은 등급 고르기(분기별 경정청구 서류, 2026-12-03) */
export type QCase = { d: FiledDoc; k: string; pre: boolean; name: string; rows: CbRow[]; facs: { fac: string; type?: string; share?: number; n: number; tax: number; claim: number; label: string }[]; held: Held[]; due: string; cdue: string; left: number; mode: Case['mode']; listTax: number; split: Split };
/** 확정신고가 아직인 과세기간의 예정신고 몫(2026-12-13 운영자 '넣어' — 2026년 3분기 몫을 2027년 1월 확정신고에) — 경정청구 대신 그 과세기간 확정신고서 (13) 예정신고 누락분으로(부가가치세법 제49조 제1항).
 *  caseQuarters 와 같은 등급 고르기(pick)라 이번 청구 기준과 같은 몫. 분기 폴더는 만들지 않는다 */
export type NextFin = { k: string; label: string; months: string; gain: number; noRows: boolean; finDue: string; cdue: string; facs: { fac: string; n: number; claim: number }[] };   /* noRows — 예정신고서는 올렸지만 그 석 달 지출 내역이 없어 셀 수 없음(수성구 2026-12: e호조 자료가 6월까지) */
export function nextFinCases(D: Data, o: CbIn, pick?: (g: Grade) => boolean): NextFin[] {
  const { cases, facsOf } = buildCases(D, o, pick);
  return cases.filter(c => c.nextFin && (c.gain > 0 || (!c.rows.length && c.mode === 'none'))).map(c => ({ k: c.k, label: `${c.d.year}년 ${Math.ceil(c.d.from / 3)}분기 — 제${c.d.half}기 예정신고(${c.d.from}~${c.d.to}월)`, months: `${c.d.from}~${c.d.to}월`, gain: c.gain, noRows: c.gain <= 0, finDue: legalDue(c.d.year, c.d.half, false), cdue: c.cdue, facs: facsOf(c).filter(f => f.claim > 0).map(f => ({ fac: f.fac, n: f.n, claim: f.claim })) }));
}
export function caseQuarters(D: Data, o: CbIn, pick?: (g: Grade) => boolean): Map<string, QCase> {
  const out = new Map<string, QCase>(); const { cases, facsOf } = buildCases(D, o, pick);
  for (const c of cases) { if (c.left < 0 || c.nextFin || c.gain <= 0) continue;
    out.set(`${c.k}|${c.pre ? 0 : 1}`, { d: c.d, k: c.k, pre: c.pre, name: c.name, rows: c.rows.filter(r => r.claim !== 0) /* 음수 줄(수정세금계산서)도 — gain 은 음수를 뺀 값이라 04 밑자료·06 근거 합이 청구 금액과 같아야 함(2026-12-07 실자료 대조에서 한 분기의 04 밑자료가 청구 금액보다 컸던 까닭) */, facs: facsOf(c).map(f => ({ fac: f.fac, type: f.type, share: f.share, n: f.n, tax: f.tax, claim: f.claim, label: f.label })), held: c.held ?? [], due: c.due, cdue: c.cdue, left: c.left, mode: c.mode, listTax: c.listTax, split: splitGain(c.d, c.gain, c.gainAmt, c, o.pmFac) }); }
  return out;
}

/** 법령 검토 표 — 원문을 대조한 결론만(평가·절세 문구 없음). 판정은 참고이며 기관의 판단이 아니다 */
export const LEGAL: string[][] = [
  ['지자체 체육시설 사용료의 과세 여부', '지자체가 공급하는 재화·용역은 면세가 원칙이지만, 시행령 제46조 제3호에 적힌 사업(부동산임대업·도매 및 소매업·음식점업·숙박업·골프장 및 스키장 운영업·기타 스포츠시설 운영업)은 과세. 관람석이 없는 수영장·헬스장·테니스장·풋살장·구장 이용료는 기타 스포츠시설 운영업으로 과세이고, 그 시설 매입세액은 공제 대상.', '부가가치세법 제26조 제1항 제19호, 같은 법 시행령 제46조 제3호(2025. 12. 30. 개정 현행 원문 대조), 재경부 부가가치세제과-186(2007. 3. 22.) 질의 8·31, 서면3팀-1502', '사용료에 부가세를 포함해 과세 신고해 온 직영 체육시설의 공사·관리비 매입세액은 공제 대상 — 이번 경정청구의 중심', '시설마다 조례 사용료 표(부가가치세 포함 문구)와 과세표준 명세 업종(809…)을 확인'],
  ['관람석을 갖춘 경기장', '일반 관중이 경기를 관람할 수 있는 시설(다중의 관중을 위한 관람석)을 갖춘 운동장·야구장·축구장·공인 수영장·체육관은 경기장 운영업이라 면세. 경기 없는 시간에 운동 공간으로 빌려주고 받는 사용료도 면세 — 그 뒤 대부분 생활체육·강습에 써도 같음. 관람용 경기장과 별도 시설인 헬스장·에어로빅장은 과세. 이용자 대기·후보선수용 좌석은 관람석이 아님. 건축물대장 "운동시설"은 관람석 바닥면적 1천㎡ 미만이라는 뜻일 뿐 관람석이 없다는 증거가 아님(건축법 시행령 별표 1).', '재경부 부가가치세제과-306 답변3(2007. 4. 25. — 서면인터넷방문상담3팀-1330 이 구청 구민운동장 관람석 400석 질의에 인용), 법규과-209(2013. 2. 26., 관람석 688석 공인 실내수영장 — 건설 매입세액 불공제), 조세심판원 조심2014중1463(2014. 9. 5. — 지자체가 강습 위주 사용을 들어 낸 과세 경정청구 기각), 통계청 회신(2012. 4. 9.)', '관람석이 있는 운동장으로 판정되면 그 시설 몫은 공제되지 않고(감액), 그동안 과세로 낸 사용료 매출세액을 돌려받는 경정청구로 바뀜', '구민운동장·체육관·수영장의 관람석 유무·규모를 건축물대장·시설 현황으로 확인'],
  ['체육공원 안 운동시설', '지자체가 설치·운영하는 체육공원(시민공원) 안 운동시설 이용료는 체육공원 및 유사공원 운영업으로 면세. 사업자가 빌려 자기 계산으로 운영하면 과세.', '재경부 부가가치세제과-306(2007. 4. 25.)', '도시계획시설 공원 안 시설이면 그 시설 매입세액은 공제 대상이 아님', '도시관리계획 결정(공원) 여부 확인'],
  ['체육시설 안 강습·교육 강좌', '지자체가 직영하는 문화센터 교육 강좌(서예·꽃꽂이·어학 등 기타 운동시설 운영업에 속하지 않는 강좌)는 면세. 체육시설 사용료와 에어로빅시설·탁구장·테니스장·관람석 없는 수영장 운영은 기타 운동시설 운영업으로 과세. 수영 강습은 지자체 시설의 일반인 수강료를 과세로 본 국세청 회신이 있음(청소년 수강료만 청소년수련시설 교육용역 면세). 민간 사건은 교육이 주인지 시설 이용이 주인지 사실판단(심판례가 갈림, 시설만 쓰는 요금이 따로 있으면 강습은 딸린 지도로 본 판결 있음).', '재경부 부가가치세제과-186 질의 7·8·31(요가·댄스는 질의 14 — 운동시설 없는 교육시설 다목적실일 때 면세), 국세청 서면3팀-1313(2008. 6. 26., 지자체 청소년수련관 일반인 수영강습 수강료 과세), 수원지방법원 2021구합70760, 부가46015-1069, 조심2021서1060, 조심2022구6472', '강습료를 면세로 보면 그 체육센터는 과세·면세 공통 — 공급가액 비율로 안분(시행령 제81조)', '강습료·자유 이용료 수입을 나눠 보고 관할 세무서에 강습료 과세 여부 확인'],
  ['야영장·휴양림 숙박', '지자체가 직접 운영하는 오토캠핑장·야영장은 기타 관광 숙박시설 운영업으로 과세(관련 매입세액 공제). 자연휴양림 숲속의 집은 2007년 회신이 자연공원 운영업으로 과세하지 않는다고 했으나 그 뒤 회신은 확인 못함.', '국세청 기준-2016-법령해석부가-0149(2016. 8. 11.), 법규부가2012-402, 재경부 부가가치세제과-186 질의 18', '야영장 사용료를 숙박업 과세 매출로 신고하지 않았다면 매입세액만 공제받을 수 없음', '과세표준 명세에 숙박업(55…) 매출이 있는지 확인'],
  ['사용허가·점용료·임대', '행정재산 사용허가 사용료, 도로·하천·공원 점용료, 건물 일부 임대(카페·은행·자판기 자리)는 부동산임대업으로 과세.', '법제처 15-0228(2015. 7. 22.), 재경부 부가가치세제과-186 질의 9·15·24(서면3팀-927·1534 와 부가가치세과-341 이 인용 — 무단점용 변상금은 손해배상금이라 과세대상 아님)', '임대 공간이 있는 건물의 공통 매입세액은 임대 면적 비율만큼 공제 대상', '임대 면적·사용허가 면적 확인, 부동산임대업(70…) 매출 신고 여부 대조'],
  ['공영주차장', '지자체 직영 주차장 주차요금은 시행령 제46조 열거 업종(주차장 운영업 없음)이 아니라 면세 — 매입세액 불공제. 지방공단이 위임받아 운영하고 이용자에게 받는 주차료도 면세. 민간 수탁자가 자기 책임·계산으로 운영하면 그 주차료는 수탁자 과세 매출이고, 주차장을 통째로 쓰게 하고 지자체가 정액(계약금액)을 받으면 장소 사용 대가라 부동산임대업(과세) 쪽.', '부가가치세법 시행령 제46조 제3호, 재경부 부가가치세제과-186 질의 6(서면3팀-1036 인용), 부가46015-927(1995, 포괄 위탁·자기 계산 주차료 과세), 재경부 186 질의 24(행정재산 사용 대가 과세)', '직영 공영주차장 공사비 부가세는 돌려받을 수 없음(이 계산에서 0) — 정액 위탁 주차장은 계약금액을 과세 매출로 신고해 왔을 때만 공제 대상', '정액 위탁 주차장은 신고서 임대 업종 줄에 계약금액이 있는지 대조'],
  ['개관 전 공사비 매입세액', '과세사업에 쓸 시설을 짓는 동안의 매입세액도 사업자등록 뒤 공급분이면 공제 대상(공급시기가 속한 과세기간). 과세·면세가 섞인 건물은 예정사용면적 비율로 나누고 완공 뒤 실제 면적으로 정산.', '부가가치세법 제38조, 같은 법 시행령 제81조 제4항 단서·제82조, 부산 남구 국민체육센터(2관) 건립비 부가세 15.49억 원 경정청구 환급(2024. 12.)', '건립 중이던 체육시설·복합시설 공사비가 이번 금액의 큰 몫', '설계도면의 용도별 면적으로 과세 몫 확인(시설 설정의 추정값을 실제 면적으로)'],
  ['공용 공간(주차장·기계실·계단)', '한 건물에 과세 시설과 면세·행정 시설이 함께 있으면 과세 전용 면적은 전액 공제, 면세 전용 면적은 불공제하고, 함께 쓰는 공용 면적만 나눔. 면세 쪽이 대가 없는 고유사무라 공급가액이 없고, 신축 건물은 과세·면세에 쓸 예정면적을 가를 수 있어 예정사용면적 비율을 먼저 쓰므로(시행령 제81조 제4항 단서) 공용 면적은 과세·면세 전용 면적 비율로 나눔 — 결과는 과세 전용 ÷ (과세 전용 + 면세 전용). 주차장이 유료(지자체 직영 주차장 = 면세)면 공용이 아니라 면세 전용.', '부가가치세 집행기준 40-81-6 제1호(전용 면적 실지귀속) — 같은 기준 제3호는 주차장·기계실 등 건물 전체 공용 면적을 전체 공급가액 비율로 나누지만 공급가액이 없을 때는 부가가치세법 시행령 제81조 제4항 제3호·단서(예정사용면적)·제82조(정산)·제83조(재계산), 대법원 2018. 1. 25. 선고 2017두55329·2016. 3. 24. 선고 2013두19875(대가 없는 사업은 공급가액 비율을 유추할 수 없음 — 2018. 2. 13. 시행령 제81조 제1항 개정 뒤 면세사업등 관련 국고·공공보조금은 면세공급가액에 넣음), 조심2014서3012(관리비 면적 안분)', '건물 공통 공사·관리비는 이 비율로 넣음', '준공도면 층별·실별 면적(공용 면적 따로)으로 확인, 주차요금 수입 유무는 세입예산서로'],
  ['본청·행정과 같이 쓴 지출', '고유사무(공급가액 없음)가 섞인 공통매입세액은 공급가액 비율을 그대로 쓸 수 없고 매입가액·예정공급가액·예정사용면적 등 다른 합리적 기준으로 나눔.', '대법원 2017두55329, 부가가치세법 시행령 제81조 제4항, 조심2014서3012', '이 계산은 본청 공통 지출을 공제에 넣지 않음(보수적)', '기준을 정하면 세무서 질의로 굳힌 뒤 추가 청구'],
  ['불공제 사유 칸', '고유사무(비과세) 지출은 면세사업등 관련(제7호)이고, 과세 시설 지출은 공제 대상 — ② 사업과 직접 관련 없는 지출(제4호) 하나로 묶을 수 없음.', '부가가치세법 제39조 제1항 제4호·제7호, 같은 법 제10조 제1항(면세사업등 = 면세사업 + 부가가치세가 과세되지 아니하는 사업)', '경정청구서·명세서에서 과세 시설 몫을 ②(또는 ⑤)에서 빼 공제받는 매입세액 (18)로 옮김', '없음'],
  ['경정청구 기한', '법정신고기한이 지난 뒤 5년 안. 예정신고분도 확정신고기한부터 셈. 세무서는 청구일부터 2개월 안에 결과 통지.', '국세기본법 제45조의2 제1항·제3항, 국세청 서면법규과-385(2013. 4. 3.), 서울고법 2008누9142', '2021년 제2기는 2027-01-25가 기한(가장 급함)', '기한이 가까운 신고서부터 접수'],
  ['사업자등록 전·다른 번호로 받은 세금계산서', '사업자등록 신청 전 매입세액은 불공제(과세기간 끝난 뒤 20일 안 신청분은 예외). 고유번호 등 다른 번호로 받은 세금계산서는 받는 쪽이 달라 공제 어려움 — 수정세금계산서는 기한 안에만.', '부가가치세법 제39조 제1항 제2호·제8호, 같은 법 시행령 제70조 제1항', '사업자등록 무렵 과세기간(신고서 (16)이 매입 목록보다 크게 작은 기간)은 금액이 조건부', '홈택스 매입 목록에서 그 세금계산서의 받는 쪽 번호 확인'],
  ['사업장 단위', '지자체가 시행령 제46조 제3호 사업(임대·체육시설 등 과세 사업)을 하면 그 사업장은 사업에 관한 업무를 총괄하는 장소 — 본청 번호 하나로 모든 시설을 신고하는 것이 이 조문에 맞음. 다만 위임·위탁·대리로 공급하면 수임자·수탁자가 업무를 총괄하는 장소가 사업장(그 시설은 수탁자 신고). 사업소 등을 따로 등록해 왔다면 그 번호로 받은 세금계산서는 그 번호 신고로.', '부가가치세법 제6조, 같은 법 시행령 제8조 제1항 표 제13호(현행 원문 대조), 재경부 부가가치세제과-186 질의 1(산하기관 — 표 제13호 신설 전 회신)', '본청 번호로 받은 세금계산서는 본청 신고서 하나로 경정청구', '따로 등록한 사업소가 있으면 그 번호와 받은 세금계산서 확인'],
  ['국비·기금 재원', '보조금을 재원으로 산 것이어도 세금계산서를 받은 과세사업 매입세액은 공제 대상. 돌려받은 부가세는 세외수입으로 계상하는 것이 원칙(같은 사업 재투자 가능).', '국세청 부가가치세과-116(2013. 2. 4.), 국고보조금 통합관리지침 제26조 제2항, 지방보조금 관리기준 제19조 제2항', '환급금을 국가에 반납할 의무는 원칙상 없음 — 기금 보조는 기금 정산 지침 확인', '보조사업 교부조건·기금 정산 지침에 부가세 환급금 조항이 있는지 확인'],
  ['매출 쪽 대조', '경정청구를 검토하는 세무서가 과세 시설의 매출 신고도 함께 볼 수 있음 — 공제받는 시설의 사용료가 과세 매출로 빠짐없이 신고됐는지가 전제.', '부가가치세법 제38조(과세사업 관련 매입세액), 국세기본법 제45조의2', '사용료 신고가 빠진 시설이 있으면 그 매출세액·가산세가 함께 생김', '과세표준 명세 업종과 세입 결산의 사용료 수입을 기간별로 대조'],
  ['환급가산금·세입 처리', '경정청구로 돌려받는 세액에는 국세환급가산금이 붙음 — 기산일은 납부한 세액을 경정으로 돌려받으면 납부일 다음 날(국세기본법 시행령 제43조의3 제1항 제1호), 부가가치세 환급세액을 경정해 돌려받으면 신청일부터 30일이 지난 날의 다음 날(같은 항 제4호), 이율은 연 3.1%(같은 법 시행규칙 제19조의3, 2026-07-01 시행 시행령 원문 대조). 돌려받은 돈은 세입세출외현금에 두지 말고 바로 세입 처리.', '국세기본법 제52조, 같은 법 시행령 제43조의3 제1항 제1호·제4호, 같은 법 시행규칙 제19조의3, 2025년 대구광역시 정부합동감사 지적(부가세 납부잔액 보관)', '환급액이 이 계산보다 가산금만큼 많을 수 있음', '환급 통지 뒤 세입 처리 부서와 맞춤'],
];

/** 세무서 검토 — 경정청구를 받은 세무서가 확인하는 순서(실무 관점, 평가 아님) */
const TAXOFFICE: string[][] = [
  ['청구서 형식과 사유 증명 서류', '경정청구서에는 청구인의 성명·주소, 경정 전과 후의 과세표준·세액, 청구 이유를 적고(시행령 제25조의3 제1항), 서식의 첨부서류 칸대로 사유 증명자료를 붙인다. 세무서는 청구일부터 2개월 안에 결과를 알린다.', '경정청구서(이 묶음 1번), 사유서(3번), 당초 신고서 사본, 고친 공제받지 못할 매입세액 명세서', '국세기본법 제45조의2 제1항·제3항, 같은 법 시행령 제25조의3 제1항, 같은 법 시행규칙 별지 제16호의2서식'],
  ['공제 시설이 실제로 과세 매출을 신고해 왔는지', '매입세액은 과세사업에 쓴 것만 공제된다. 세무서는 과세표준 명세 업종과 그 시설 사용료 수입을 맞춰 보고, 매출이 빠졌으면 공제만 인정하지 않고 매출 누락을 함께 경정할 수 있다.', '시설별 사용료 수입(세입 결산)과 과세표준 명세 업종별 금액 대조표 — 빠진 시설은 청구에서 빼거나 매출 수정신고를 함께', '부가가치세법 제38조·제48조·제49조, 국세기본법 제45조의2'],
  ['세금계산서 하나하나의 실지귀속', '어느 시설 공사·관리에 쓴 것인지가 공제 여부를 가른다. 큰 공사부터 표본으로 본다.', '이 파일 「건별 근거」 + 큰 계약의 계약서·준공검사조서·설계 내역(시설명이 드러나는 것)', '부가가치세법 제38조·제40조'],
  ['같이 쓰는 건물의 과세 몫', '추정 비율은 인정되지 않는다. 신축 건물은 예정사용면적으로 나누고, 면적이 확정되는 과세기간 확정신고 때 정산해야 한다.', '설계도면·건축물대장의 용도별 면적표(수영장·헬스장·도서관·가족센터·주차장 등), 완공 뒤 정산 계산', '부가가치세법 시행령 제81조 제4항 단서·제82조 제2호·제83조'],
  ['관람석이 있는 경기장인지', '관람석을 갖춘 운동장·수영장은 경기장 운영업으로 면세라 그 매입세액은 공제되지 않는다. 운동장은 현장 확인이 나올 수 있다.', '관람석 유무·좌석 수(건축물대장·시설 현황), 사용료 조례 별표', '재경부 부가가치세제과-306 답변3(서면3팀-1330 인용), 법규과-209, 부가가치세법 시행령 제46조 제3호'],
  ['강습료의 성격', '체육센터 수입의 대부분이 강습이면 교육 용역(면세) 여부를 묻고, 면세면 공통매입세액 안분을 요구할 수 있다.', '체육센터별 강습료·자유 이용료 수입 구분, 강습 운영 방식', '재경부 부가가치세제과-186 질의 7·8·31, 서면3팀-1313, 수원지방법원 2021구합70760, 조심2021서1060·조심2022구6472'],
  ['개관 전 공사비', '과세사업에 쓸 시설인지(사용료 조례·운영 계획)와 사업자등록 뒤 공급분인지를 본다.', '사용료 조례(부가가치세 포함 문구)·개관 일정·운영 계획, 사업자등록증(개업일)', '부가가치세법 제38조·제39조 제1항 제8호'],
  ['받는 쪽 번호와 합계표', '세금계산서의 공급받는자가 구의 사업자등록번호여야 한다. 신고 때 매입처별 세금계산서합계표에 빠진 세금계산서는 경정청구서와 함께 합계표를 내면 공제된다.', '홈택스 매입 목록(공급받는자 번호 확인), 빠진 세금계산서의 매입처별 세금계산서합계표', '부가가치세법 제39조 제1항 제1호·제2호, 같은 법 시행령 제74조 제2호·제75조'],
  ['사업장 단위', '시설이 별도 사업장인데 본청 번호로 신고했다면 사업장 문제를 본다.', '사업자등록증(사업자단위과세 여부), 시설별 사업장 등록 현황', '부가가치세법 제6조·제8조, 재경부 부가가치세제과-186 질의 1'],
  ['환급 규모에 따른 검증', '환급액이 크면 서면 검토에 그치지 않고 현장 확인·환급 검증이 나올 수 있다. 결과에 동의하지 않으면 통지일(통지가 없으면 2개월이 지난 날)부터 90일 안에 이의신청·심사청구·심판청구.', '담당 부서 연락 창구 하나로 정하고, 위 서류를 시설별 묶음으로', '국세기본법 제45조의2 제3항, 제61조·제66조·제68조'],
  ['매출 누락이 드러났을 때의 가산세', '과소신고 가산세 10%, 납부지연 가산세(하루 10만분의 22), 사업자에게 빌려주고 세금계산서를 발급하지 않았으면 공급가액의 2%. 법정신고기한 뒤 2년 안에 스스로 수정신고하면 과소신고 가산세가 감면된다(1개월 90% ~ 2년 10%).', '빠진 매출이 있으면 경정청구와 같은 때에 수정신고(감면 기간 안의 과세기간부터)', '국세기본법 제47조의3·제47조의4·제48조 제2항, 부가가치세법 제60조 제2항'],
];
/** office: 세무서에 내는 판 — 공무원용 안내(먼저 읽기·신고별 요약·세무서가 볼 것·법령 검토·쉬운 말·확인할 것·붙임 체크·검토란)를 빼고, 청구하는 신고서 시트와 건별 근거만 */
export function caseBook(D: Data, o: CbIn, pick?: (g: Grade) => boolean, lead: Sheet[] = [], office = false, note = ''): Blob | null {
  const { cases, docs, facsOf } = buildCases(D, o, pick); if (!docs.length) return null; const facs = facsOf;
  const pages = new Map<string, number>(); for (const [k, v] of caseCorrDocs(D, o, pick)) pages.set(k, v[0].page ?? 0);
  const pageOf = (c: Case) => pages.get(`${c.k}|${c.pre ? 0 : 1}`) ?? 0;
  const open = cases.filter(c => c.left >= 0 && !c.nextFin);
  const total = open.reduce((n, c) => n + c.gain, 0);
  const sheets: Sheet[] = [];

  /* 1. 먼저 읽기 */
  if (!office) { const R: Cell[][] = []; const st: Record<number, number> = {}; const add = (r: Cell[], s = 0) => { if (s) st[R.length] = s; R.push(r); };
    add([`${o.org} 부가가치세 경정청구 작업서 — 신고서별`], 2); add([`${o.today} 작성 · 지자체 부가세 돌려받기(참고 계산 — 신고 책임은 신고인, 판정은 기관의 판단이 아닙니다)`]);
    add([`사업자등록번호 ${o.reg || '(확인)'} · 올린 신고서 ${docs.length}장 · 경정청구 기한 안 ${open.length}장 · 돌려받을 세액 합계(어림) ${fmt(total)}원${o.rows.length ? '' : ' — 매입 목록이 없어 조달청 나라장터 계약으로 짐작한 값'}`], 1); add([]);
    add(['이 파일로 하는 일 — 순서대로'], 3);
    [['1', '「신고별 요약」 시트에서 경정청구 기한이 가까운 신고서부터 봅니다(남은 날이 적은 순).'],
     ['2', '그 신고서 시트의 「확인할 것」을 하나씩 확인합니다 — 시설이 사용료를 과세로 신고해 온 곳인지, 같이 쓰는 건물의 면적, 세금계산서의 받는 쪽 사업자등록번호.'],
     ['2-1', '「법령 검토」 시트에 쟁점마다 결론·근거(법령·국세청 회신·판례·지침)·이 청구에 미치는 영향·할 일을 정리했습니다. 「확인할 것」이 왜 필요한지 여기서 봅니다.'],
     ['3', '함께 받은 「경정청구서(국세청 서식)」 PDF 의 그 쪽(요약의 「경정청구서 PDF 쪽」)을 엽니다. 숫자·이유·주소·최초신고일·세무서는 다 채워 두었습니다 — 기관장 성명·서명, 담당 전화, 환급 받을 세입 계좌, 청구 날짜만 적습니다.'],
     ['4', '내는 길은 둘 중 하나: ① 서면 — 그 쪽 경정청구서 + 같은 쪽 번호의 「경정청구 사유서」 + 붙임 서류를 관할 세무서에 냅니다. ② 홈택스 — 신고/납부 → 세금신고 → 부가가치세 → 경정청구에서 과세기간·예정/확정을 고르고, 시트 「1.」의 경정 후 값을 옮긴 뒤 경정청구서·사유서 PDF 를 첨부합니다.'],
     ['5', '세무서는 청구를 받은 날부터 2개월 안에 결과를 알려 줍니다(국세기본법 제45조의2 제3항). 돌려받은 돈은 세입으로 처리합니다 — 보관하다 감사에서 지적받은 사례가 있습니다.'],
     ['6', '과세인지 면세인지 판단이 어려운 시설은 시트의 「확인할 것」대로 관할 세무서에 묻거나 홈택스 서면질의로 먼저 확인합니다.']].forEach(r => add(r, 4));
    add([]); add(['처음 보는 말'], 3);
    [['매입세액', '우리 기관이 물건·공사·용역을 사면서 업체에 낸 부가세(세금계산서의 세액)'], ['공제', '낸 매입세액을 우리가 받은 부가세(매출세액)에서 빼 주는 것 — 빼면 그만큼 덜 내거나 돌려받습니다'],
     ['불공제', '매입세액을 빼 주지 않는 것 — 행정(고유사무)·면세 시설에 쓴 돈은 불공제입니다'], ['과세 시설', '사용료를 받아 부가세를 내는 시설(예: 사용료에 부가세를 포함하는 체육시설, 빌려준 공간) — 이 시설에 쓴 돈의 부가세는 공제됩니다'],
     ['안분', '과세 시설과 행정이 같이 쓴 지출의 부가세를 비율(면적·공급가액)로 나눠 과세 몫만 공제하는 것'], ['경정청구', '이미 낸 신고가 세금을 많이 내도록 잘못됐을 때 5년 안에 고쳐 달라고 하는 신청'],
     ['예정·확정', '부가세는 6개월(과세기간)마다 확정신고, 그 가운데 앞 3개월은 예정신고를 합니다'], ['(16)(17)(18)', '신고서 칸 번호 — (16) 받은 매입세액 합계, (17) 그 가운데 공제받지 못할 것, (18) 공제받은 것(= (16) − (17))']].forEach(r => add(r, 4));
    add([]); add(['계산 방식'], 3);
    add([`매입 건마다 어느 시설 것인지·과세인지를 정해(돌려받기 화면의 판정, 시설 설정의 과세 몫) 공제 대상 세액을 세고, 신고서의 신고기간 달로 나눠 그 신고서가 공제받은 (18)과 견줬습니다. 차이가 돌려받을 세액입니다.${o.rows.length ? '' : ' 매입 목록이 없을 때는 과세 시설에 붙은 나라장터 계약 금액의 부가세(10/110)를 그 과세기간 확정 신고서에 두었습니다 — 짐작한 값이라 세금계산서로 확인해야 확정됩니다.'}`], 4);
    sheets.push({ name: '먼저 읽기', rows: R, style: st, freeze: false, widths: [16, 110] }); }

  /* 2. 신고별 요약 — 기한 가까운 순 */
  if (!office) { const head = ['순서', '신고서', '시트', '경정청구서 PDF 쪽', '신고기간', '법정신고기한', '경정청구 기한', '남은 날', '당초 공제받은 매입세액 (18)', '경정 후 (18)', '돌려받을 세액', '근거', '주된 이유', '확인할 것'];
    const L = [...cases].sort((a, b) => (a.left < 0 ? 1e9 : a.left) - (b.left < 0 ? 1e9 : b.left) || b.gain - a.gain);
    const rows: Cell[][] = [head, ...L.map((c, i) => { const ded = tax(c.d, 18) ?? 0; const why = topReason(c); return [i + 1, c.name, c.sheet, pageOf(c) || '—', `${c.d.year}-${String(c.d.from).padStart(2, '0')} ~ ${String(c.d.to).padStart(2, '0')}월`, c.due, c.cdue, c.left < 0 ? '기한 지남' : c.nextFin ? `확정신고(${legalDue(c.d.year, c.d.half, false)})에 넣기` : c.left, ded, c.gain ? ded + c.gain : ded, c.left < 0 || c.nextFin ? 0 : c.gain, c.mode === 'list' ? '매입 목록(세금계산서)' : c.mode === 'cand' ? '조달청 계약(추정)' : c.mode === 'corr' ? '신고서 숫자 재계산' : '—', why, checks(c).length]; }),
      [], ['', '합계(기한 안)', '', '', '', '', '', '', '', '', total]];
    sheets.push({ name: '신고별 요약', rows, widths: [6, 18, 14, 10, 16, 12, 12, 9, 16, 16, 16, 18, 70, 10] }); }
  /* 2-1. 법령 검토 — 쟁점별 결론·근거·이 기관에 미치는 영향·할 일(2026-11-24 운영자 '부가가치세 전문가 입장에서 관련 법령·지침·국세청 질의 답변 등 가능한 모든 수단으로 검토') */
  /* 2-2. 세무서 검토 — 이 경정청구를 받은 관할 세무서 담당자가 확인할 것과 준비할 것(2026-11-24 운영자 '수성구 부가세 담당 세무서 공무원 입장에서도 검토') */
  if (!office) sheets.push({ name: '세무서가 볼 것', rows: [['순서', '세무서가 확인하는 것', '왜', '미리 준비할 것', '근거'], ...TAXOFFICE.map((r, i) => [i + 1, ...r])], widths: [6, 44, 52, 52, 40], style: Object.fromEntries(TAXOFFICE.map((_, i) => [i + 1, 4])) });
  if (!office) sheets.push({ name: '법령 검토', rows: [['쟁점', '결론', '근거(법령·유권해석·판례·지침)', '이 경정청구에 미치는 영향', '할 일'], ...LEGAL], widths: [26, 60, 50, 50, 46], style: Object.fromEntries(LEGAL.map((_, i) => [i + 1, 4])) });

  /* 3. 신고서마다 한 장 */
  function topReason(c: Case): string {
    if (!c.gain) return c.mode === 'none' ? (!o.rows.length && c.pre ? '계약 어림은 같은 과세기간 확정 신고서 시트에 합쳐 둠(예정분 포함)' : '이 신고기간 매입 자료가 없어 계산하지 않음') : '고칠 것을 찾지 못함';
    if (c.mode === 'corr') return '신고서 숫자로 다시 계산 — 공통매입세액 안분·정산 계산이 맞지 않음';
    const byF = facs(c).slice(0, 3).map(f => f.fac).join('·');
    const nd2 = c.d.nd?.reasons[2]?.tax ?? 0; const c16 = tax(c.d, 16) ?? 0;
    return `${nd2 > 0 && nd2 >= c16 * 0.9 ? "매입세액 전부를 '② 사업과 직접 관련 없는 지출'로 불공제 — " : ''}과세 시설(${byF || '시설 확인'}) 매입세액을 공제하지 않음`;
  }

  function checks(c: Case): string[] {
    const out: string[] = []; if (!c.gain) return out; const F = facs(c);
    if (c.mode === 'corr') return ['원래 신고서의 「공제받지 못할 매입세액 명세서」가 공급가액 비율로 나눴는지 확인 — 매입가액·면적 기준이면 이 금액은 맞지 않습니다(시행령 제81조 제4항, 대법원 2017두55329)', '안분에 쓴 총공급가액·면세공급가액을 그 기간 장부와 대조'];
    out.push(`이 시설들이 그 기간에 사용료를 과세 매출로 신고해 왔는지 — 신고서 과세표준 명세(업종)와 조례 사용료 표('부가가치세 포함' 문구)로 확인: ${F.slice(0, 6).map(f => f.fac).join(', ')}`);
    for (const f of F) if (typeof f.share === 'number' && f.share < 1) out.push((o.pmFac ?? []).includes(f.fac) ? `「${f.fac}」은 과세 몫 ${Math.round(f.share * 1000) / 10}%로 계산했습니다 — 이 과세기간 과세·면세 공급가액 실적(입력값)의 비율(시행령 제81조 제1항). 세무서에 그 기간 세입 실적·대장을 냅니다` : (o.areaFac ?? []).includes(f.fac) ? `「${f.fac}」은 과세 몫 ${Math.round(f.share * 1000) / 10}%로 계산했습니다 — 면적(확인값·입력값)의 비율(시행령 제81조 제4항). 면적 근거(건축물대장·설계도서·임대 대장)를 붙입니다` : `「${f.fac}」은 과세 몫 ${Math.round(f.share * 100)}%로 계산했습니다(추정 기본값) — 건축물대장·사용허가서의 면적으로 과세로 쓰는 비율을 확인(시행령 제81조 제4항)`);
    /* 위탁 예정 시설(운영자 2026-12-02 '7번') — 지난 공제는 그대로지만 위탁 뒤 쓰임에 따라 간주공급이 생길 수 있음 */
    for (const f of F) { const plan = o.entrust?.[f.fac]; if (plan) out.push(`위탁 예정 — 「${f.fac}」: ${plan}. 지난 과세기간 공제(이 청구)는 그때 과세 사업에 썼으므로 그대로입니다. 다만 위탁 뒤 수탁자가 자기 사업으로 이용료를 받고 기관은 대가 없이 시설을 넘기면, 공제받은 건물·설비를 과세 사업에 쓰지 않게 되어 남은 가치(취득가액 × (1 − 체감률 × 경과 과세기간 수), 건물 5%·그 밖 25%)만큼 간주공급(부가가치세법 제10조, 시행령 제66조)으로 매출세액을 낼 수 있습니다. 수탁자에게 사용료를 받는 유상 위탁이면 부동산 임대(과세)로 이어져 간주공급이 아닙니다 — 위탁 협약 전에 사용료 방식을 관할 세무서와 맞춥니다`); }
    /* 안분 단위 맞추기(운영자 2026-12-02 '5번'): 당초 신고가 사업장 전체 면세비율로 공통매입세액을 나눴는데 이 청구는 시설(사업단위)별 비율로 나눈 몫이 있으면 같은 지출이 두 번 들어가지 않게 */
    if (F.some(f => typeof f.share === 'number' && f.share < 1) && ((c.d as { nd?: { common?: { tax: number } } }).nd?.common?.tax ?? 0) > 0) out.push(`안분 단위 — 당초 신고는 사업장 전체 면세비율로 공통매입세액 ${fmt((c.d as { nd?: { common?: { tax: number } } }).nd!.common!.tax)}원을 나눴습니다. 이 청구는 시설(사업단위)별 비율로 나눈 몫이 있어, 그 지출이 당초 공통매입세액에 들어 있었다면 공통매입세액에서 빼고 시설 비율로만 계산합니다(같은 지출 두 번 공제 방지). 사업단위별 안분은 인정되지만(서면-2017-부가-1499) 기준을 바꾸는 까닭을 사유서에 적고 관할 세무서와 먼저 맞춥니다`);
    if (c.mode === 'list') { const cl = c.rows.filter(r => r.claim); const noAp = cl.filter(r => !r.apno), mv = cl.filter(r => r.dpay);
      if (mv.length) out.push(`작성일자(승인번호 앞 8자리)와 지출일이 다른 세금계산서 ${mv.length}건 — 과세기간은 작성일자(공급시기)로 넣었습니다: ${mv.slice(0, 3).map(r => `${r.d} 작성 · ${r.dpay} 지출 · ${r.desc.slice(0, 24)}`).join(' / ')}`);
      const bz = o.bizSt ?? {}; const reg = (r: CbRow) => r.sreg.replace(/\D/g, '');
      const closed = cl.filter(r => { const m = /^(폐업|휴업)\s*(\d{4}-\d{2}-\d{2})?/.exec(bz[reg(r)] ?? ''); return m && (!m[2] || r.d > m[2]); });
      if (closed.length) out.push(`공급자가 폐업(휴업)한 뒤 작성된 세금계산서 ${closed.length}건(공제로 옮기는 세액 ${fmt(closed.reduce((n, r) => n + r.claim, 0))}원) — 국세청 사업자 상태조회 기준. 폐업 뒤 발급분은 사실과 다른 세금계산서로 불공제될 수 있어(부가가치세법 제39조 제1항 제2호) 작성일자·공급시기를 확인: ${closed.slice(0, 3).map(r => `${r.d} ${r.sup}(${bz[reg(r)]})`).join(' / ')}`);
      const exSup = cl.filter(r => bz[reg(r)] === '면세');
      if (exSup.length) out.push(`면세사업자(국세청 상태조회)가 공급자인 건 ${exSup.length}건 — 면세사업자는 세금계산서가 아니라 계산서를 발급하므로 매입세액이 없습니다. 세액이 적힌 까닭(과세 겸업 등)을 확인: ${exSup.slice(0, 3).map(r => r.sup).join(', ')}`);
      if (noAp.length) out.push(`승인번호가 없는 세금계산서 ${noAp.length}건(공제로 옮기는 세액 ${fmt(noAp.reduce((n, r) => n + r.claim, 0))}원) — 지출 내역의 날짜로 과세기간을 정했습니다. 세무서는 작성일자로 보므로 홈택스 → 조회/발급 → 전자세금계산서 → 목록조회(매입)에서 받은 목록(작성일자·승인번호)을 돌려받기 화면에 올려 다시 받으면 이 줄이 없어집니다(달 끝에 발급·다음 달 지급한 선금·준공금이 엇갈리기 쉬움)`); }
    if (c.mode === 'list' && c.listTax > (tax(c.d, 16) ?? 0) + 1000) out.push(`매입 목록 세액 ${fmt(c.listTax)}원이 신고서 받은 매입세액 (16) ${fmt(tax(c.d, 16) ?? 0)}원보다 ${fmt(c.listTax - (tax(c.d, 16) ?? 0))}원 많습니다 — 신고에 아예 안 들어간 세금계산서가 있다는 뜻입니다. 그 세금계산서의 받는 쪽 번호가 우리 사업자등록번호인지 홈택스 매입 목록으로 확인하고, 맞으면 (10)(16)도 늘립니다(고유번호로 받았으면 공제 어려움, 수정세금계산서 기한 시행령 제70조)`);
    if (c.mode === 'cand') out.push('매입 목록 대신 나라장터 계약 금액으로 짐작한 값입니다 — 홈택스 → 조회/발급 → 전자세금계산서 → 목록조회(매입)에서 이 기간 세금계산서를 받아 돌려받기 화면에 올리면 확정 금액으로 바뀝니다');
    if (c.pre) out.push('예정신고분 — 경정청구 기한은 확정신고기한부터 5년입니다(국세청 서면법규과-385). 예정신고서를 따로 고칠지, 같은 과세기간 확정신고 경정청구에 합칠지는 관할 세무서와 맞춥니다');
    /* 법령 검토(2026-11-24) — 시설 종류별로 판정이 갈리는 사실 */
    const SPORT = F.filter(f => f.type === 'sports' || f.type === 'golf');
    if (SPORT.length) out.push(`관람석 확인 — ${SPORT.slice(0, 6).map(f => short(f.fac)).join(', ')}: 일반 관중이 경기를 볼 수 있는 관람석을 갖춘 경기장(운동장·공인 수영장·체육관)이면 경기장 운영업이라 면세입니다(재경부 부가가치세제과-306 답변3 — 서면3팀-1330 이 구청 구민운동장 관람석 400석 질의에 인용, 법규과-209 관람석 688석 공인 수영장). 그러면 그 시설 몫은 공제되지 않고(시설별 내역 금액만큼 줄어듦), 대신 그동안 과세로 낸 사용료의 매출세액을 돌려받는 경정청구가 됩니다. 이용자 대기·후보선수용 좌석만 있으면 관람석이 아닙니다(통계청 회신). 세입에 입장료·관람료가 없고 사용료에 부가세를 붙여 과세로 신고해 온 운동장은 운동시설 대여로 보아 이번 청구에 넣었습니다 — 세무서가 경기장(면세)으로 보더라도 매출세액을 돌려받는 쪽이라 더 낼 일은 없습니다.`);
    if (F.some(f => /수영|체육센터|국민체육|반다비/.test(f.fac))) out.push('강습료 비중 확인 — 지자체가 직영하는 교육·문화 강좌(서예·꽃꽂이·어학 등)는 면세 여지가 있습니다(재경부 부가가치세제과-186 질의 7·8). 관람석 없는 수영장·에어로빅시설·탁구장은 기타 운동시설 운영업 과세 목록에 있고(같은 회신 질의 31), 지자체 시설의 일반인 수영강습 수강료를 과세로 본 회신(서면3팀-1313)과 시설만 쓰는 요금이 따로 있으면 강습은 시설 이용에 딸린 지도로 본 판결(수원지방법원 2021구합70760)도 있습니다. 수영 등 강습료를 면세로 보면 그 체육센터는 과세(자유 이용)·면세(강습) 공통이라 공급가액 비율로 나눠야 합니다(시행령 제81조) — 관할 세무서에 강습료 과세 여부를 먼저 확인');
    { const codes = c.d.codes ?? []; if (codes.length) { const has = (re: RegExp) => codes.some(x => re.test(x.code) && !x.zero); const need: [string, RegExp, string][] = [['lodging', /^55/, '숙박업(55…)'], ['lease', /^70/, '부동산임대업(70…)'], ['sports', /^(809|9113)/, '스포츠시설 운영업(809…)']];
      /* (34) 수입금액 제외 줄은 서식상 업종코드를 적지 않는다 — 과세표준 (9)에는 들어가 매출세액은 낸 몫 */
      const tb = c.d.cells[9]?.amt ?? 0; const un = tb - (c.d.base ?? []).reduce((n, b) => n + (b.code ? b.amt : 0), 0);
      if (un > 1000) out.push(`업종코드 없는 과세 매출 ${fmt(un)}원 — 과세표준 명세의 (34) 수입금액 제외 줄처럼 업종코드를 적지 않는 줄에 들어간 매출입니다(서식상 이 줄에는 코드가 없음). 과세표준에는 들어가 매출세액은 낸 것이니, 아래 시설 사용료가 여기에 들어 있는지 그 기간 세입 실적으로 맞춰 봅니다.`);
      for (const [t, re, nm] of need) { const fs = F.filter(f => f.type === t); if (!fs.length || has(re)) continue;
        const alt = t === 'lease' ? leaseAlt([c.d]) : null;
        if (alt) { const rev = fs.reduce((n, f) => n + (o.revByFac?.[f.fac] ?? 0), 0); const mo = Math.max(1, (c.d.to ?? 12) - (c.d.from ?? 1) + 1); const per = Math.round(rev * mo / 12 / 1.1);
          out.push(`임대 매출 확인 — 이 신고서의 부동산임대업(70…) 줄은 ${codes.some(x => /^70/.test(x.code)) ? '0원이지만' : '없지만'} 업태·종목에 '임대'가 든 다른 업종 줄(업종코드 ${alt.code})에 ${fmt(alt.amt)}원이 있습니다. 공유재산 대부료는 세금계산서를 발급하는 매출이라 (1) 세금계산서 발급분과 함께 그 줄로 신고한 것으로 보아 ${fs.map(f => short(f.fac)).join(', ')} 몫을 청구에 넣었습니다(과세표준·매출세액은 이미 들어 있고 업종코드만 다름)${rev ? ` — 세입예산의 사용료·대부료 연 ${fmt(rev)}원이면 이 신고 기간(${mo}개월) 공급가액은 약 ${fmt(per)}원으로 그 줄 금액 안에 들어갑니다` : ''}. 홈택스 매출 전자세금계산서 목록에서 대부 받은 업체(은행·카페 등) 앞으로 발급한 세금계산서가 있는지 한 번 확인합니다.`); continue; }
        if (un > 1000) { out.push(`매출 대조 — 이 신고서 명세에 ${nm} 줄은 없고 업종코드 없는 과세 매출 ${fmt(un)}원이 있습니다. ${fs.map(f => short(f.fac)).join(', ')}의 사용료가 그 줄에 들어 있으면 과세 매출로 신고한 것이라 이 시설 매입세액 청구로 더 낼 일은 없습니다 — 세입 실적과 금액을 맞춰 확인.`); continue; }
        const rev = fs.reduce((n, f) => n + (o.revByFac?.[f.fac] ?? 0), 0); const vat = Math.round(rev / 11); const claim = fs.reduce((n, f) => n + f.claim, 0);
        out.push(`매출 대조(세무서가 먼저 볼 것) — 이 신고서 과세표준 명세에 ${nm} 매출이 없습니다(읽은 업종코드: ${codes.map(x => x.code + (x.zero ? '(0원)' : '')).join(', ')}). ${fs.map(f => short(f.fac)).join(', ')}의 사용료·임대료를 과세 매출로 신고하지 않았다면 매입세액(이 신고서 ${fmt(claim)}원)만 공제받을 수 없고, 세무서가 경정청구를 검토하며 매출 누락을 함께 경정할 수 있습니다${rev ? ` — 세입예산 연 ${fmt(rev)}원이면 부가세 연 약 ${fmt(vat)}원(부가세 포함 금액 ÷ 11), 5년이면 약 ${fmt(vat * 5)}원과 과소신고·납부지연 가산세${t === 'lease' ? '·세금계산서 미발급 가산세(사업자에게 빌려준 경우 공급가액의 2%)' : ''}로 이 시설 공제보다 클 수 있습니다` : ''}. 먼저 다른 업종에 묶어 신고했는지 확인하고, 빠졌으면 이 시설 몫은 청구하지 않습니다(이 앱은 돌려받는 청구만 만듭니다)`); } } }
    if (c.mode === 'list' && c.rows.some(r => r.claim && /건립|조성|증축|신축|리모델링|건설/.test(r.desc))) out.push('재원 확인 — 국비·기금으로 지은 시설이어도 매입세액은 공제됩니다. 돌려받은 부가세는 국고보조금 통합관리지침 제26조 제2항(지방보조금은 지방보조금 관리기준 제19조 제2항)에 따라 세외수입으로 계상하는 것이 원칙(같은 사업 재투자 가능) — 국민체육진흥기금 보조면 기금 사용·정산 지침도 확인');
    if (F.some(f => /공통|본청|행정/.test(f.fac + f.label))) out.push('본청·행정과 같이 쓴 지출은 공급가액이 없는 고유사무가 섞여 매입가액·면적 같은 다른 기준이 필요할 수 있습니다(대법원 2017두55329) — 기준을 정해 세무서 질의로 굳힙니다');
    out.push('수탁기관(재단·민간위탁)이 운영하는 시설 지출은 그 기관 몫이라 넣지 않았습니다 — 위·수탁 협약서의 사용료(무상·유상) 조항 확인');
    return out; }
  function reasonText(c: Case): string {
    if (c.mode === 'corr' && c.corr) return corrReason(c.corr) + ` 이에 따라 납부세액 ${fmt(c.gain)}원을 돌려주시기 바랍니다(국세기본법 제45조의2 제1항).`;
    const F = facs(c); const nd2 = c.d.nd?.reasons[2]?.tax ?? 0; const c16 = tax(c.d, 16) ?? 0; const ded = tax(c.d, 18) ?? 0;
    const a = `청구인 ${o.org}(${o.reg || '사업자등록번호'})은 ${pName(c.k)} ${c.d.kind}신고(신고기간 ${c.d.year}. ${c.d.from}. ~ ${c.d.to}.)에서 받은 세금계산서 매입세액 ${fmt(c16)}원 가운데 ${fmt(ded)}원만 공제받았습니다${nd2 > 0 ? `(${fmt(nd2)}원은 '사업과 직접 관련 없는 지출'로 불공제)` : ''}.`;
    const b = F.length ? ` 그러나 이 가운데 ${F.slice(0, 5).map(f => `${f.fac} ${fmt(f.claim)}원`).join(', ')}${F.length > 5 ? ` 외 ${F.length - 5}곳` : ''}은 청구인이 사용료를 받아 과세 매출로 신고하는 시설(지방자치단체가 공급하더라도 과세되는 사업, 부가가치세법 제26조 제1항 제19호·같은 법 시행령 제46조)의 공사·관리·운영에 쓴 것으로 공제 대상 매입세액(같은 법 제38조)입니다.` : '';
    const sh = F.filter(f => typeof f.share === 'number' && f.share < 1); const cc = sh.length ? ` 과세·면세 공간이 섞인 건물(${sh.map(f => f.fac).join(', ')})의 매입세액은 과세로 쓰는 면적 비율만큼만 넣었습니다 — 과세 전용 면적은 전액, 면세 전용 면적은 빼고, 주차장·기계실 같은 공용 면적은 과세·면세 전용 면적 비율로 나눴습니다 — 면세 쪽이 대가 없는 고유사무라 공급가액 비율을 쓸 수 없어 사용면적 비율로 나눔(같은 법 제40조, 시행령 제81조 제4항 제3호 — 건물을 신축·취득한 경우는 같은 항 단서로 예정사용면적을 먼저, 부가가치세 집행기준 40-81-6 제1호 — 전용 면적은 실지귀속).` : '';
    const sp = splitGain(c.d, c.gain, c.gainAmt, c, o.pmFac);
    const d = sp.add > 0
      ? ` 이 가운데 ${fmt(sp.add)}원은 받은 세금계산서를 당초 신고에 넣지 않은 것이라 매입처별 세금계산서합계표를 이 청구서와 함께 제출합니다(같은 법 시행령 제74조 제2호). 따라서 매입세액 (16)을 ${fmt(c16)}원에서 ${fmt(c16 + sp.addFull)}원으로${sp.cut || sp.addNd ? `, 공제받지 못할 매입세액 (17)을 ${fmt(tax(c.d, 17) ?? 0)}원에서 ${fmt(Math.max(0, (tax(c.d, 17) ?? 0) - sp.cut) + sp.addNd)}원으로` : ''}, 공제받는 매입세액 (18)을 ${fmt(ded)}원에서 ${fmt(ded + c.gain)}원으로 고쳐 납부세액 ${fmt(c.gain)}원을 돌려주시기 바랍니다(국세기본법 제45조의2 제1항).`
      : ` 따라서 공제받지 못할 매입세액 (17)을 ${fmt(tax(c.d, 17) ?? 0)}원에서 ${fmt(Math.max(0, (tax(c.d, 17) ?? 0) - c.gain))}원으로, 공제받는 매입세액 (18)을 ${fmt(ded)}원에서 ${fmt(ded + c.gain)}원으로 고쳐 납부세액 ${fmt(c.gain)}원을 돌려주시기 바랍니다(국세기본법 제45조의2 제1항).`;
    const ls = lateSale(o, c.d);
    return a + b + cc + d + (ls ? saleReason(ls, c.gain) : ''); }
  function plain(c: Case): string {
    if (c.mode === 'corr') return `신고서 숫자를 다시 계산해 보니 같이 쓴 비용의 부가세를 나누는 계산이 맞지 않아 ${fmt(c.gain)}원을 더 냈습니다. 그 몫을 돌려 달라고 신청하는 것입니다.`;
    const F = facs(c); if (!c.gain) return '이 신고서에서 고칠 것을 찾지 못했습니다.';
    return `돈을 받는 시설(${F.slice(0, 4).map(f => f.fac).join(', ')})에 쓴 공사·관리비의 부가세는 원래 돌려받을 수 있는 돈인데, 신고 때 '행정에 쓴 돈'과 같이 묶어 돌려받지 않은 것으로 처리했습니다. 그 몫 ${fmt(c.gain)}원을 돌려 달라고 신청하는 것입니다.${c.mode === 'cand' ? ' (계약 금액으로 짐작한 값 — 세금계산서로 확인 필요)' : ''}`; }

  for (const c of cases) { if (office && (c.left < 0 || c.nextFin || c.gain <= 0)) continue;
    const d = c.d; const R: Cell[][] = []; const st: Record<number, number> = {}; const add = (r: Cell[], s = 0) => { if (s) st[R.length] = s; R.push(r); };
    const c16 = tax(d, 16), c17 = tax(d, 17), c18 = tax(d, 18), c9 = tax(d, 9); const ded = c18 ?? 0; const g = c.left < 0 ? 0 : c.gain;
    add([`${c.name} 경정청구 — ${o.org}${note}`], 2);
    add(['신고기간', `${d.year}. ${d.from}. ~ ${d.to}. (${d.kind})`, '법정신고기한', c.due, '경정청구 기한', `${c.cdue}${c.left < 0 ? ' — 지남(청구 불가)' : ` (D-${c.left})`}`]);
    add(['사업자등록번호', d.reg || o.reg || '', office ? '' : '당초 신고 파일', office ? '' : d.file, '근거 자료', c.mode === 'list' ? `매입 목록 ${c.rows.length}건` : c.mode === 'cand' ? '조달청 나라장터 계약(추정)' : c.mode === 'corr' ? '신고서 숫자 재계산' : '없음']);
    const ls = c.left < 0 ? null : lateSale(o, d); const lt = ls?.tax ?? 0;   /* 함께 고치는 매출(confirmed.amend) */
    add(office ? ['돌려받을 세액', g - lt] : ['돌려받을 세액', g - lt, '쉬운 말', plain(c)], 5);
    if (pageOf(c) && !office) add(['경정청구서', `함께 받은 「경정청구서(국세청 서식)」 PDF ${pageOf(c)}쪽 — 숫자를 다 채워 두었습니다. 기관장 성명·서명, 전화, 환급 계좌, 날짜만 적으면 됩니다. 같은 쪽 번호의 「경정청구 사유서」 PDF 를 붙임으로 냅니다.`], 5);
    if (c.nextFin) add(['', `이 과세기간 확정신고(기한 ${legalDue(d.year, d.half, false)})가 아직이라 경정청구를 하지 않고, 확정신고서의 (13) 예정신고 누락분 칸(매입)에 이 ${fmt(g)}원을 넣어 공제받습니다. 아래 값은 그 계산 근거입니다(요약 합계에서는 뺐습니다).`], 5);
    add([]);
    add(['1. 홈택스 경정청구 화면에 넣을 값 (일반과세자 신고서 칸 — 지금 서식 [별지 제21호서식] <개정 2026. 3. 20.> 번호, 2025-07-04 전 서식으로 낸 신고도 이 번호로 옮김)'], 3); add(['칸', '이름', '당초 금액', '당초 세액', '경정 후 금액', '경정 후 세액', '바뀌는 세액', '설명'], 1);
    const sales: [number, string][] = [[1, '세금계산서 발급분(과세 매출)'], [3, '신용카드·현금영수증 발행분'], [4, '기타(정규영수증 외 매출분)'], [9, '과세표준 및 매출세액 합계']];
    for (const [n, nm] of sales) { const hit = !!ls && (n === 4 || n === 9); if (!d.cells[n] && !hit) continue;
      add([`(${n})`, nm, amt(d, n), tax(d, n), hit ? (amt(d, n) ?? 0) + ls!.amt : amt(d, n), hit ? (tax(d, n) ?? 0) + lt : tax(d, n), hit ? lt : 0, hit ? `그 과세기간 신고에서 빠뜨린 사용료 공급가액 ${fmt(ls!.amt)}원을 더함(${ls!.facs.map(x => `${short(o.subOf?.[x.fac] ?? x.fac)} — ${saleSrc(x)}`).join(', ')}) — 카드·현금영수증분은 (3) 칸으로` : '매출은 바꾸지 않음'], hit ? 1 : 0); }
    const ga = c.left < 0 ? 0 : c.gainAmt; const sp: Split = c.mode === 'corr' ? { ...SPLIT0, cut: g, cutAmt: ga } : splitGain(d, g, ga, c, o.pmFac);
    const plus = (a: number | null, b: number | null) => a != null && b != null ? a + b : null;
    add(['(10)', '세금계산서 수취분 일반매입', amt(d, 10), tax(d, 10), sp.add ? plus(amt(d, 10), sp.addFullAmt) : amt(d, 10), sp.add ? (tax(d, 10) ?? 0) + sp.addFull : tax(d, 10), sp.addFull, sp.add ? `당초 신고에 넣지 않은 세금계산서${sp.addN ? ` ${sp.addN}매` : ''} 세액 ${fmt(sp.addFull)}원을 더함(공제 몫 ${fmt(sp.add)}원${sp.addNd > 0 ? `, 면세 몫 ${fmt(sp.addNd)}원은 공통매입세액 안분으로 (17)에` : ''}) — 매입처별 세금계산서합계표를 경정청구서와 함께 냄(시행령 제74조 제2호, 가산세 없음 — 제108조 제6항). 건별은 붙임 「건별 근거」` : '이미 신고에 들어 있는 세금계산서 — 그대로'], sp.add ? 1 : 0);
    if (sp.card) add(['(15)', '그 밖의 공제매입세액(신용카드매출전표등 수령명세서 제출분)', amt(d, 15), tax(d, 15), plus(amt(d, 15) ?? 0, sp.cardAmt), (tax(d, 15) ?? 0) + sp.card, sp.card, `부가가치세액이 따로 적힌 지방자치단체구매카드(신용카드) 매출전표분 ${fmt(sp.card)}원을 더함 — 신용카드매출전표등 수령명세서를 경정청구서와 함께 냄(법 제46조 제3항, 시행령 제74조 제2호). 건별은 붙임 「건별 근거」`], 1);
    add(['(16)', '매입세액 합계', amt(d, 16), c16, sp.add || sp.card ? plus(amt(d, 16), sp.addFullAmt + sp.cardAmt) : amt(d, 16), sp.add || sp.card ? (c16 ?? 0) + sp.addFull + sp.card : c16, sp.addFull + sp.card, sp.add && sp.card ? '(10)·(15)가 늘어난 만큼' : sp.add ? '(10)이 늘어난 만큼' : sp.card ? '(15)가 늘어난 만큼' : '그대로']);
    const a17 = c17 != null && c17 - sp.cut + sp.addNd <= 0 ? 0 : amt(d, 17) != null && sp.cutAmt != null ? Math.max(0, (amt(d, 17) ?? 0) - sp.cutAmt) + sp.addNdAmt : null;
    add(['(17)', '공제받지 못할 매입세액', amt(d, 17), c17, a17, c17 != null ? Math.max(0, c17 - sp.cut) + sp.addNd : null, sp.addNd - sp.cut, (c.mode === 'corr' ? '공통매입세액 면세분을 다시 계산해 줄임(아래 2.)' : ga != null ? '과세 시설 몫(공급가액·세액)을 빼서 줄임' : '과세 시설 몫을 빼서 줄임 — 금액 칸은 세금계산서 공급가액 합으로 맞추기') + (sp.addNd > 0 ? ` + 당초 신고에 없던 세금계산서의 면세 몫 ${fmt(sp.addNd)}원(공통매입세액 안분)을 더함` : '')], 1);
    add(['(18)', '차감계(공제받는 매입세액)', amt(d, 18), c18, amt(d, 18) != null && ga != null ? (amt(d, 18) ?? 0) + ga : null, ded + g, g, sp.add || sp.card ? `(16) − (17) — ${[sp.cut ? `당초 (17)에서 뺀 ${fmt(sp.cut)}원` : '', sp.add ? `신고에 없던 세금계산서 ${fmt(sp.add)}원` : '', sp.card ? `신용카드 매출전표분 ${fmt(sp.card)}원` : ''].filter(Boolean).join(' + ')}` : '(16) − (17)'], 1);
    if (c9 != null) add(['', '납부(환급)세액 = 매출세액 − (18)', null, c9 - ded, null, c9 - ded - g + lt, -g + lt, lt ? `매입 쪽 ${fmt(g)}원 − 함께 고친 매출세액 ${fmt(lt)}원 → 돌려받음` : '이만큼 덜 내야 했음 → 돌려받음']);
    if (d.due != null) add(['(30)', '차가감 납부할 세액(환급받을 세액)', null, d.due, null, d.due - g + lt, -g + lt, '경정 후 값이 음수(−)면 그만큼 돌려받는다는 뜻']);
    if (c.mode === 'corr' && c.corr?.parts.length) { add([]); add(['2. 공제받지 못할 매입세액 명세서 — 공통매입세액 안분·정산 계산(당초 → 경정 후)'], 3); add(['항목', '', '', '', '당초', '경정 후', '차이', '설명'], 1);
      for (const p of c.corr.parts) for (const r of p.rows) add([`${p.sec}: ${r.label}`, '', null, null, r.before, r.after, r.before != null && r.after != null ? r.after - r.before : null, '부가가치세법 시행령 제81조 제1항 식(공통매입세액 × 면세공급가액 ÷ 총공급가액)으로 다시 계산']);
      add(['※ 당초 명세서가 공급가액 비율로 나눈 경우의 재계산입니다. 총공급가액에는 과세 공급가액((1)~(4))과 면세 공급가액을 모두 넣습니다.'], 4); }
    else { add([]); add(['2. 공제받지 못할 매입세액 명세서 — 고칠 값 ([별지 제22호서식] <개정 2014.3.14> — 홈택스 출력본과 같은 판)'], 3); add(['사유', '', '당초 매수', '당초 공급가액', '당초 세액', '경정 후 세액', '바뀌는 세액', '설명'], 1);
    const RN = ['① 필요적 기재사항 누락 등', '② 사업과 직접 관련 없는 지출', '③ 비영업용 소형승용차', '④ 기업업무추진비 등', '⑤ 면세사업등 관련', '⑥ 토지의 자본적 지출', '⑦ 사업자등록 전 매입세액', '⑧ 금·구리 스크랩'];
    const rs = d.nd?.reasons ?? {}; const target = (rs[2]?.tax ?? 0) >= (rs[5]?.tax ?? 0) ? 2 : 5; let left = g;
    const cutN = c.rows.filter(r => r.claim).length; RN.forEach((nm, i) => { const n = i + 1, x = rs[n]; if (!x?.tax && n !== target) return; const cut = n === target ? Math.min(left, x?.tax ?? 0) : 0; if (n === target) left -= cut; add([nm, '', x?.n ?? null, x?.amt ?? null, x?.tax ?? 0, (x?.tax ?? 0) - cut, -cut, n === target && cut ? `과세 시설 몫을 이 사유에서 뺌 — 경정 후 ${x?.n != null && cutN && !sp.add ? `${x.n - cutN}매 · ` : ''}${x?.amt != null && sp.cutAmt != null ? `공급가액 ${fmt((x?.tax ?? 0) - cut <= 0 ? 0 : Math.max(0, x.amt - sp.cutAmt))}원` : '공급가액은 세금계산서 합으로'}${sp.add ? ` · 나머지 ${fmt(sp.add)}원은 당초 신고에 없던 세금계산서라 이 명세서가 아니라 (10)에 더함` : ''}(뺀 세금계산서는 붙임 「건별 근거」)` : '']); });
    if (!d.nd) add(['(이 신고서에 명세서가 없음)', '', null, null, null, null, null, '당초 신고 때 낸 명세서를 홈택스 신고내역에서 확인']); }
    add([]); add(['3. 이유'], 3);
    add(['청구 사유(그대로 붙여넣기)', reasonText(c)], 4);
    if (!office) add(['쉬운 말', plain(c)], 4);
    add([]); add(['4. 근거 — 법령'], 3); add(['조문', '무엇을 정했나', '원문 링크'], 1);
    const bs: Basis[] = c.mode === 'corr' ? [{ law: 'basic', art: '제45조의2' }, { law: 'act', art: '제40조' }, { law: 'decree', art: '제81조' }, { law: 'decree', art: '제82조' }] : [{ law: 'basic', art: '제45조의2' }, { law: 'act', art: '제38조' }, { law: 'act', art: '제39조' }, { law: 'act', art: '제26조' }, { law: 'decree', art: '제46조' }];
    for (const r of c.rows) if (r.claim) for (const b of r.basis) if (!(b.law === 'rule' && b.art === '제35조') && !bs.some(x => x.law === b.law && x.art === b.art)) bs.push(b);   /* 시행규칙 제35조(과세 공급 범위 세부 — 국군 관계자 등)는 이 청구와 무관해 싣지 않음(세무법인 역할 시험 2026-11-24) */
    if (facs(c).some(f => typeof f.share === 'number' && f.share < 1)) for (const b of [{ law: 'act', art: '제40조' }, { law: 'decree', art: '제81조' }]) if (!bs.some(x => x.law === b.law && x.art === b.art)) bs.push(b);
    for (const b of bs) add(lawLine(D, b), 4);
    const types = [...new Set(facs(c).map(f => f.type).filter(Boolean) as string[])]; const rids = [...new Set(types.flatMap(t => D.facilities.find(x => x.key === t)?.rulings ?? []))];
    const RL = (D.rulings ?? []).filter(x => rids.includes(x.id));
    if (RL.length) { add([]); add(['5. 근거 — 유권해석·판례(같은 종류 시설)'], 3); add(['번호', '제목·요지', '원문'], 1); for (const x of RL) add([x.no, `${x.title} — ${x.gist}${x.verify ? ' (원문 확인 필요)' : ''}`, x.url ?? ''], 4); }
    for (const t of types) { const fr = D.facilities.find(x => x.key === t); if (fr?.cond) { if (!RL.length) { add([]); add(['5. 근거 — 시설 종류 기준'], 3); } add([fr.name, fr.cond], 4); } }
    add([]); add(['시설별 내역'], 3); add(['시설', '판정', '건수', '이 기간 매입세액', '공제 대상 세액', '과세 몫'], 1);
    for (const f of facs(c)) add([f.fac, f.label, f.n || null, f.tax, f.claim, typeof f.share === 'number' && f.share < 1 ? `${Math.round(f.share * 100)}%(추정)` : '100%']);
    if (!office) { add([]); add(['확인할 것 — 확인하면 ☑'], 3); for (const x of checks(c)) add(['☐', x], 4); }
    if (!office) { add([]); add(['6. 붙임 서류'], 3);
    ['당초 신고서 사본(홈택스 → 신고/납부 → 세금신고 → 신고내역 조회 출력)', '고친 공제받지 못할 매입세액 명세서(위 2.)', '시설이 과세 사업이라는 근거 — 사용료 조례 별표(부가가치세 포함 문구)·과세표준 명세의 업종', '그 시설에 쓴 지출이라는 근거 — 계약서·검수조서·세금계산서 목록(이 파일 「건별 근거」)', ...(facs(c).some(f => typeof f.share === 'number' && f.share < 1) ? ['면적 근거 — 건축물대장·사용허가서(과세로 쓰는 면적)'] : [])].forEach(x => add(['☐', x], 4)); }
    if (!office) { add([]); add(['7. 검토'], 3); add(['작성', '', '검토', '', '결재', '']); add(['작성일', '', '세무서 접수일', '', '결과 통지일', '']); }
    sheets.push({ name: c.sheet, rows: R, style: st, freeze: false, widths: [22, 40, 16, 16, 16, 16, 14, 60] });
  }

  /* 4. 건별 근거 */
  if (o.rows.length) {
    const rows: Cell[][] = [['신고서(시트)', '작성일자', '승인번호', '지출일(다르면)', '공급자', '공급자 등록번호', '품목·사업명', '공급가액', '세액', '시설', '판정', '공제 대상 세액', '근거 조문', '이유']];
    for (const c of cases) for (const r of c.rows) if (r.claim) rows.push([c.sheet, r.d, r.apno ?? '', r.dpay ?? '', r.sup, r.sreg, r.desc, r.amt, r.tax, r.fac, r.label, r.claim, r.basis.filter(b => !(b.law === 'rule' && b.art === '제35조')).map(b => `${LAW[b.law] ?? b.law} ${b.art}`).join(' · '), r.why.join(' ')]);
    sheets.push({ name: '건별 근거', rows, widths: [14, 11, 26, 11, 24, 14, 40, 14, 12, 28, 30, 14, 26, 60] });
  }
  return xlsxBlob([...lead, ...sheets]);
}
