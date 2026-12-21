/**
 * 지자체 부가가치세 점검기 — 공용 규칙·도구 모듈 (운영자 지시 2026-10-27, v2 1단계)
 * data/vat/rules.yml 을 페이지가 JSON(#vat-data, VatData.astro)으로 묻어 주면 여기서 읽는다.
 * judge(): 지출 한 건 판정(공제·안분·불공제·세액 없음·확인) — /vat/tools/ 판정기와 /vat/monthly/ 시설 기록이 같은 규칙을 쓴다.
 * 그 아래는 v2 의 기관 설정(org.json)·시설 월간 기록(ledger)·인계표(CSV)·신고 마감 D-day 도구. 서버 없음, localStorage 와 파일만. 개인정보(이름·전화)는 담지 않는다.
 */
export type Basis = { law: string; art: string };
/** 유권해석·판례·심판례(rules.yml rulings, 2026-10-28) — 번호·요지만, 평가 없음 */
export type Inquiry = { key: string; fac?: string; title: string; channel: string; facts: string[]; questions: string[]; views: { name: string; text: string }[]; laws: Basis[]; rulings?: string[]; attach?: string[] };
export type Ruling = { id: string; kind: string; no: string; title: string; gist: string; note?: string; src?: string; url?: string; verify?: boolean; law_id?: number; ulex?: string; tt?: string; text?: string; adverse?: boolean /* 우리 결론과 반대인 사례 — 사이트·질의 초안에만, 세무서에 내는 06·07 에는 붙이지 않음 */ };
export type Opt = { key: string; name: string };
export type Glossary = { key: string; term: string; plain: string; text: string; basis?: Basis[] };
export type FacilityRule = { key: string; name: string; status: 'taxable' | 'exempt' | 'check'; group: string; note: string; verify?: boolean; interp?: boolean; cond?: string; rulings?: string[]; basis: Basis[]; contractor_status?: 'taxable' | 'exempt' | 'check' | 'none'; contractor_note?: string };
export type Data = {
  lock?: string;   // 지자체 한 곳 전용 사이트(VAT_GOV 빌드) — 그 지자체로 바로 시작, 다른 기관 고르기 없음
  version: string; verified?: { date: string; act: string; decree: string; rule: string; basic?: string }; law_url: string; form_version?: string; laws: Record<string, string>;
  taxable_principle: { summary: string; basis: Basis[]; notes: string[] };
  facilities: FacilityRule[];
  rules: { nondeductible: { key: string; no: string; name: string; fix: string; basis: Basis[] }[]; card: { summary: string; not_allowed: string; verify?: boolean; practice?: string[] }; late_invoice: { summary: string; verify?: boolean };
    common: { summary: string; formula: string; skip: { key: string; name: string; cond: string; ratio_lt?: number; amount_lt?: number }[]; no_supply: string; prelim: string };
    recalc: { rates: { building: number; other: number }; threshold_pp: number };
    filing: { periods: { name: string; span: string; due: string }[]; notes: string[]; claim?: string; verify?: boolean };
    /** 세무회계법인 관점 검토(2026-10-27) — 면세비율 관리·신축 설계·조기환급·가산세 */
    ratio_mgmt?: { proof: { key: Evid; name: string; text: string }[]; exempt_supply: string[]; timing: string; basis: Basis[]; rulings?: string[] };
    build?: { area: string; early_refund: string; refund_days: { file_within: number; refund_within: number; normal_within: number }; pre_reg: string; land: string; basis: Basis[] };
    admin_common?: { summary: string; caution: string; interp?: boolean; basis: Basis[]; rulings?: string[] };
    subsidy_settle?: { summary: string; todo: string };
    develop?: { land_sale: string; land_cost: string; timing: string; refund: string; housing: string; basis: Basis[] };
    entity_unit?: { summary: string; caution: string; basis: Basis[] };
    agency_contract?: { key: string; text: string }[];
    /** 세무서 담당 조사관 설득 꾸러미(2026-11-24, docs/prompts/vat_persuade_taxoffice.md) — 질문 은행·등급·증빙 요청·사전 상담 대본 */
    persuade?: Persuade;
    agency_exempt?: { summary: string; exclusions: string[]; caution: string; basis: Basis[]; rulings?: string[] };
    /** 겸용 시설 공사의 다섯 갈래(2026-11-05) — 과세 부분 전용 / 같이 쓰는 시설 / 면세 부분 전용 / 부지 토목 / 공공 도로·인도 */
    /** 공개 지출 자료 세부사업 유형(2026-11-05) — 사업명 낱말 짐작, 위에서부터 처음 맞는 하나 */
    biz_types?: { key: string; name: string; re: string; hint: string; low?: boolean }[];
    works?: { note: string; options: { key: CwKey; name: string; short: string; why: string; basis: Basis[]; verify?: boolean }[] };
    penalty?: { list_missing_claim?: number; under_report: number; no_report: number; late_pay_daily: number; late_pay_daily_old?: { until: string; rate: number }; late_pay_max_years: number; amend_relief: { months: number; rate: number }[]; late_file_relief: { months: number; rate: number }[]; invoice_late: number; list_missing: number; card_claim_after_assess?: number; card_list_missing?: number; sales_list?: { missing: number; late: number }; lease_list_missing?: number; issue?: { key: string; name: string; rate: number; note?: string }[]; issue_note?: string; manual_src?: string; note: string; basis: Basis[] };
    deemed_rent?: { rates: Record<string, number>; src: string } };
  inputs: Record<'use' | 'kind' | 'proof' | 'supplier' | 'timing', Opt[]>;
  checklist: { stage: string; id: string; text: string; basis: Basis[] }[];
  revenue_items?: RevenueItem[];
  presets?: Preset[];
  govs?: { audit?: { id: string; title: string; what: string; basis: string; cases: { id: string; org: string; date: string; title: string; url?: string }[]; hits: { src: string; name: string }[]; n: number; all?: boolean; ctrFrom?: string; ctrl?: { date: string; nm: string; amt: number; corp: string; reg: string; part: string; sure: boolean }[]; ctrp?: { name: string; sure: boolean | 'tax'; n: number; amt: number; bid: number; top: { date: string; nm: string; amt: number; corp: string; mth: string }[] }[]; rows?: { text: string; sup?: string; no?: string; taxzero?: boolean; taxpos?: boolean; lease?: boolean; mok?: string; ctrsup?: string; parts?: { name: string; re: string; sure: boolean | 'tax' }[]; mode: 'tax' | 'upper' | 'unclaimed' | 'check'; route: string; note: string } }[]; upload_sent?: boolean; attach_works?: boolean; sreg_checked?: Record<string, string>; card_status?: Record<string, string> /* 국세청 상태조회로 본 카드 가맹점 번호 → 과세유형 메모(08 적기 칸) */; card_simple?: Record<string, string> /* 간이과세자(영수증 발급 대상)로 확인한 카드 가맹점 번호 → 확인 메모(법 제46조 제3항 — 그 전표 매입세액은 공제 안 됨) */; upload_note?: string; upload?: { key: string; what: string; how?: string; parts?: { name: string; match: string }[] }[]; docs?: { dept: string; what: string; use: string }[]; news?: { date: string; title: string; items: string[]; todo?: string[] }[]; key: string; name: string; level: string; status: string; corp: { name: string; bizno?: string; src?: string; note?: string }[]; traits: string[]; aliases?: Record<string, string[]>; focus?: { key: string; title: string; match: string; why: string; todo?: string; area?: boolean }[]; exclude_note?: string; preset?: number; revenue?: number; contracts?: { from: string; to: string; n: number } }[];   // 지자체별 특성(data/vat/govs.yml)
  cases?: AuditCase[];   // 감사·권익위·경정청구 공표 사례(data/vat/cases.yml)
  orgs?: OrgNo[];   // 기관 사업자등록번호(data/vat/orgs — 나라장터 수요기관정보 또는 2차 자료, verify 면 홈택스 상태조회로 확인)
  rulings?: Ruling[];
  inquiries?: Inquiry[];
  glossary?: Glossary[];
  sources_help?: { key: string; name: string; where: string; note?: string }[];
};
export type RevenueItem = { key: string; group: string; name: string; status: 'taxable' | 'exempt' | 'check' | 'none'; type?: string; basis: Basis[]; deduct: string; note?: string; only?: 'contractor' | 'gov'; contractor_status?: 'taxable' | 'exempt' | 'check' | 'none'; contractor_note?: string; rulings?: string[] };
/** 기관 종류(운영자 2026-10-27 '시설관리공단 분야도 해야지'): gov = 지자체(제19호 면세 적용), contractor = 수탁기관(시설관리공단·재단 — 일반 사업자 기준, 군 대행사업은 군 명의) */
export type OrgKind = 'gov' | 'contractor';
export type Verdict = 'ok' | 'split' | 'no' | 'none' | 'check';
export const LABEL: Record<Verdict, string> = { ok: '공제', split: '안분 뒤 공제(공통)', no: '불공제', none: '매입세액 없음', check: '확인 필요' };
/** 시설 담당 화면의 신호등 이름(세법 용어 대신) */
export const SIGNAL: Record<Verdict, string> = { ok: '초록 · 공제됩니다', split: '파랑 · 공통 — 신고 때 나눕니다', no: '빨강 · 공제 안 됩니다', none: '회색 · 부가세가 없는 지출', check: '노랑 · 확인이 필요합니다' };
export type Input = { use: string; kind: string; proof: string; supplier: string; timing: string };
export type Out = { v: Verdict; title: string; why: string[]; todo: string[]; basis: Basis[]; verify?: boolean; recalc?: boolean; split?: boolean };
export const LAW: Record<string, string> = { act: '법', decree: '시행령', rule: '시행규칙', basic: '국세기본법', special: '조특법', special_decree: '조특법 시행령', waste: '폐기물관리법' };

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
export const num = (s: string | undefined | null) => { const v = Number(String(s ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(v) ? v : 0; };
export const fmt = (n: number) => Math.round(n).toLocaleString('ko-KR');
/** 계산 버전 — 배포한 커밋 7자리와 빌드한 날(astro.config.mjs vite define). 결과 화면·분기 서류 00·06 에 적어 '어느 계산으로 나온 금액'인지 남긴다(운영자 2026-12-08) */
export const VAT_BUILD: string = typeof __VAT_BUILD__ === 'string' ? __VAT_BUILD__ : 'dev';
export const pct = (r: number) => (r * 100).toFixed(2).replace(/\.?0+$/, '') + '%';
export const esc = (s: string) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);

export function loadData(): Data | null { const el = document.getElementById('vat-data'); if (!el) return null; try { return JSON.parse(el.textContent || '') as Data; } catch { return null; } }
export const lawUrl = (D: Data, b: Basis) => D.law_url.replace('{law}', D.laws[b.law]).replace('{art}', b.art);
export const lawText = (b: Basis) => `${LAW[b.law]} ${b.art}`;
export const lawLink = (D: Data, b: Basis) => `<a href="${lawUrl(D, b)}" target="_blank" rel="noopener">${lawText(b)}</a>`;
export function uniq(b: Basis[]) { const seen = new Set<string>(); return b.filter(x => { const k = x.law + x.art; if (seen.has(k)) return false; seen.add(k); return true; }); }
export const optName = (D: Data, g: keyof Data['inputs'], k: string) => D.inputs[g].find(o => o.key === k)?.name ?? k;

/* ---------- 지출 한 건 판정 (조문 번호·뜻만, 평가 아님) ---------- */
export function judge(D: Data, i: Input): Out {
const nd = (k: string) => D.rules.nondeductible.find(n => n.key === k)!;
const B = (law: string, art: string): Basis => ({ law, art });
  const why: string[] = [], todo: string[] = [], basis: Basis[] = []; let verify = false;
  const done = (v: Verdict, title: string, extra: Partial<Out> = {}): Out => ({ v, title, why, todo, basis, verify, ...extra });
  // 1. 부가가치세 거래가 아니거나 면세 거래 — 공제할 세액 자체가 없다
  if (i.kind === 'payroll' || i.kind === 'tax') { why.push('급여·세금·공과금·과태료는 재화·용역의 공급이 아니어서 부가가치세가 붙지 않습니다.'); return done('none', '매입세액이 없는 지출'); }
  if (i.kind === 'insurance' || i.kind === 'exempt_goods') { why.push('보험·금융 용역, 수돗물·도서·교육·의료 같은 면세 재화·용역에는 매입세액이 없습니다.'); basis.push(B('act', '제26조')); return done('none', '면세 거래 — 매입세액 없음'); }
  if (i.proof === 'bill') { why.push('계산서는 면세 거래의 증빙이라 공제할 세액이 없습니다.'); todo.push('과세 거래인데 계산서를 받았다면 공급자에게 세금계산서로 다시 발급을 요청합니다.'); basis.push(B('act', '제26조'), B('act', '제38조')); return done('none', '계산서(면세 거래) — 매입세액 없음'); }
  // 2. 증빙 요건
  if (i.proof === 'receipt') { const n = nd('no_invoice'); why.push(`세금계산서(또는 요건을 갖춘 신용카드매출전표)를 받지 않은 매입세액은 공제하지 않습니다(${n.no}).`); todo.push('공급자가 일반과세자면 공급받는 자를 우리 기관 사업자등록번호로 한 세금계산서를, 카드 결제면 부가가치세액이 따로 적힌 전표를 받습니다.'); todo.push('공급자가 세금계산서를 끊어 주지 않거나 부도·폐업했으면 매입자발행세금계산서(법 제34조의2 — 거래사실확인 신청, 세무서 확인 뒤 매입자가 발급)로 공제받는 길이 있습니다.'); basis.push(...n.basis, B('act', '제34조의2')); return done('no', '증빙 없음 — 불공제'); }
  if (i.proof === 'tax_invoice_other') { const n = nd('no_invoice'); why.push(`공급받는 자가 우리 기관이 아닌 세금계산서는 '사실과 다른 세금계산서'로 공제하지 않습니다(${n.no}).`); todo.push('공급자에게 공급받는 자를 지자체(과세사업 등록번호)로 한 수정세금계산서를 요청합니다. 기한이 있습니다 — 착오로 잘못 적힌 것이면 기한 없이(시행령 제70조 제1항 제5호), 착오가 아닌 사유면 공급일이 속한 과세기간의 확정신고기한 다음 날부터 1년 안에만(제6호) 수정세금계산서를 발급할 수 있고, 그 뒤에는 공제가 영구히 막힙니다. 그 시설이 수탁기관 자기 사업이라면 그 기관의 매입세액이지 우리 것이 아닙니다 — 위·수탁 계약에서 사업자가 누구인지 확인합니다.'); todo.push('공급자가 폐업·부도로 수정세금계산서를 못 끊어 주면 매입자발행세금계산서(법 제34조의2, 거래사실확인 신청)를 검토합니다.'); basis.push(...n.basis, B('decree', '제75조'), B('decree', '제70조'), B('act', '제34조의2')); return done('no', '다른 명의 세금계산서 — 불공제'); }
  if (i.proof === 'card_novat') { why.push('부가가치세액이 따로 적히지 않은 전표, 세금계산서를 발급할 수 없는 간이과세자·면세사업자의 전표는 공제 요건을 갖추지 못합니다.'); todo.push('공급자가 일반과세자면 부가가치세액이 구분된 전표 재발급 또는 세금계산서를 요청합니다. 간이(발급 불가)·면세 공급자면 공제할 수 없습니다.'); basis.push(B('act', '제46조')); verify = !!D.rules.card.verify; return done('no', '요건 못 갖춘 카드 전표 — 불공제'); }
  if (i.proof === 'card_vat') {
    if (i.supplier === 'simple_no') { why.push('세금계산서를 발급할 수 없는 간이과세자·면세사업자의 카드 전표는 공제하지 못합니다.'); basis.push(B('act', '제46조')); return done('no', '영수증 발급 기간 간이과세자·면세 공급자 카드 전표 — 불공제'); }
    if (i.supplier === 'unknown') { why.push('카드 전표로 공제하려면 공급자가 일반과세자(또는 세금계산서를 발급할 수 있는 간이과세자)여야 합니다.'); todo.push('홈택스 「사업자등록 상태 조회」로 공급자의 과세 유형을 확인한 뒤 다시 판정합니다.'); basis.push(B('act', '제46조')); return done('check', '공급자 과세 유형 확인 필요'); }
    todo.push('신고 때 「신용카드매출전표등 수령명세서」에 적고 전표를 5년 보관합니다. 목욕·이발·미용업, 여객운송업(전세버스 제외), 입장권 발행 사업, 비급여 미용 진료, 무도·자동차운전학원의 전표는 공제하지 못합니다(시행령 제88조 제5항).'); basis.push(B('decree', '제88조')); basis.push(B('act', '제46조'), B('act', '제71조')); verify = !!D.rules.card.verify;
  }
  // 3. 종류로 불공제
  if (i.kind === 'land') { const n = nd('land'); why.push(`토지 취득·조성·형질변경, 토지만 쓰려는 건물 철거비의 매입세액은 공제하지 않습니다(${n.no}, 시행령 제80조).`); todo.push('건물 신축·수선 몫이 섞여 있으면 계약·견적에서 토지 관련분과 나눠 적습니다 — 건물분은 공제 대상입니다.'); basis.push(...n.basis); return done('no', '토지 관련 매입세액 — 불공제'); }
  if (i.kind === 'car') { const n = nd('car'); why.push(`8인승 이하 비영업용 승용차의 구입·임차·유지(유류·수리) 매입세액은 공제하지 않습니다(${n.no}).`); todo.push('9인승 이상 승합차·화물차·경차·운수업 등 영업용이면 대상이 아니므로 차종을 확인합니다.'); basis.push(...n.basis); return done('no', '비영업용 승용차 — 불공제'); }
  if (i.kind === 'entertain') { const n = nd('entertain'); why.push(`기업업무추진비(접대비)와 이와 유사한 비용의 매입세액은 공제하지 않습니다(${n.no}).`); todo.push('직원 복리후생비·광고선전비는 여기 들지 않으므로 지출 성격을 서류에 적습니다.'); basis.push(...n.basis); return done('no', '접대·기념품 — 불공제'); }
  // 4. 시기
  if (i.timing === 'prereg') { const n = nd('pre_reg'); why.push(`사업자등록 신청 전의 매입세액은 공제하지 않습니다(${n.no}). 다만 공급시기가 속하는 과세기간이 끝난 뒤 20일 이내에 등록을 신청하면 그 과세기간 시작일까지의 매입세액은 공제됩니다.`); todo.push('등록 신청일과 공급시기가 속한 과세기간 종료일을 견주어 20일 이내인지 확인합니다. 새 과세사업은 시작 전에 등록(또는 업종 추가)합니다.'); basis.push(...n.basis); return done('check', '등록 전 매입세액 — 20일 요건 확인'); }
  if (i.timing === 'late') { why.push(D.rules.late_invoice.summary); todo.push('공급시기가 속한 과세기간의 확정신고기한까지 받았으면 그대로 공제(시행령 제75조 제3호). 그 뒤 1년 안에 받았으면 수정신고·경정청구서와 함께 내야 공제(제7호). 1년이 지났으면 공제할 수 없습니다.'); basis.push(B('decree', '제75조')); verify = verify || !!D.rules.late_invoice.verify; }
  // 5. 위탁수수료·복리후생 성격
  if (i.kind === 'outsource') { why.push('민간 수탁기관이 지자체에 공급하는 용역은 과세이고 세금계산서를 받습니다. 지방공단·시군구가 설립한 유일한 지방공사가 국가·지자체 사업을 대행하고 받는 대행사업비·대행수수료는 조세특례제한법 제106조 제1항 제6호로 면제라 계산서가 오고 매입세액이 없습니다(소매·음식·숙박·부동산임대·체육시설·주차장 등 단서 업종의 대행은 국세청 회신(서면-2017-부가-0547)은 과세로 보았지만, 조세심판원 합동회의(조심2024중4134, 2025)·조심2024인4609(2025)는 대행 용역은 단서 업종이 아니라 면세라고 결정 — 협약서·관할 세무서로 확인). 실비를 전달·정산하는 돈이면 용역 공급이 아니어서 세금계산서 대상이 아닙니다.'); todo.push('위·수탁 계약서에서 대행 수수료(용역)와 사업비 실비 정산을 나눠 보고, 용역분은 아래 귀속(과세·면세·공통)에 따라 공제·안분합니다.'); todo.push('민간위탁 사업비가 보조금 교부(수탁자 사업에 대한 지원)면 용역 대가가 아니어서 세금계산서 대상이 아니고, 수탁자가 문화원·재단·협의회 같은 공익 목적 단체면 그 용역이 면세(법 제26조 제1항 제18호, 시행령 제45조 — 주무관청 허가·등록 단체의 실비·무상 공급 등)일 수 있어 계산서가 옵니다. 어느 쪽인지 협약서의 대가 조항으로 가릅니다.'); basis.push(B('act', '제26조'), B('act', '제38조'), B('decree', '제75조'), B('special', '제106조'), B('special_decree', '제106조')); if (i.use === 'unknown') return done('check', '위탁수수료 — 용역인지 실비 정산인지 확인'); }
  if (i.kind === 'welfare') { why.push('직원 복리후생비는 접대비가 아니며 사업 관련 지출입니다. 그 직원이 어느 사업(과세·면세) 일을 하는지에 따라 귀속이 정해집니다.'); }
  // 6. 귀속
  const cap = i.kind === 'building' || i.kind === 'equip';
  if (i.use === 'exempt') { const n = nd('exempt_use'); why.push(`면세사업·고유 행정사무에 쓰인 매입세액은 공제하지 않습니다(${n.no}).`); todo.push('과세 시설과 함께 쓰인 지출이라면 "면세"가 아니라 "공통"으로 다시 판정합니다.'); basis.push(...n.basis); return done('no', '면세사업 관련 — 불공제'); }
  if (i.use === 'taxable') { why.push('과세사업에만 쓰인 지출의 매입세액은 전액 공제합니다. 실지귀속이 분명하므로 안분하지 않습니다.'); todo.push('지출 원장·계약서에 어느 과세 시설인지 적어 실지귀속 근거를 남깁니다.'); if (cap) todo.push('감가상각자산은 뒤에 면세사업에도 쓰이게 되면 재계산 대상이 되므로 취득 과세기간·매입세액을 자산 대장에 적어 둡니다.'); basis.push(B('act', '제38조'), B('act', '제40조'), B('decree', '제81조')); return done('ok', '과세사업 실지귀속 — 전액 공제', { recalc: cap }); }
  if (i.use === 'common') { why.push('과세·면세에 함께 쓰여 실지귀속을 가를 수 없는 공통매입세액은 총공급가액 중 면세공급가액 비율로 안분해 면세분을 뺍니다.'); todo.push('아래 「공통매입세액 안분 계산기」로 불공제분을 구합니다(면세비율 5% 미만·공통매입세액 500만 원 미만, 5만 원 미만이면 안분 생략). 예정신고 때 안분한 것은 확정신고 때 정산합니다.'); todo.push('계량기·계약을 시설별로 나눌 수 있으면 나눠 실지귀속으로 바꿉니다 — 과세 시설분은 전액 공제됩니다.'); if (cap) todo.push('감가상각자산은 뒤 과세기간 면세비율이 5%p 이상 바뀌면 납부세액을 재계산합니다(법 제41조, 시행령 제83조).'); basis.push(B('act', '제40조'), B('decree', '제81조'), B('decree', '제82조')); if (cap) basis.push(B('act', '제41조'), B('decree', '제83조')); return done('split', '공통매입세액 — 안분 뒤 공제', { recalc: cap, split: true }); }
  why.push('어느 사업에 쓰였는지 모르면 공제 여부를 정할 수 없습니다. 실지귀속을 먼저 가릅니다.'); todo.push('지출 결의서·계약서·검수 조서에서 어느 시설(과세 시설/행정청사/겸용)에 쓰였는지 확인합니다. 시설이 과세사업인지는 「3. 우리 시설은 과세사업인가」 표로 봅니다.'); basis.push(B('act', '제40조'), B('decree', '제81조'));
  return done('check', '귀속(과세·면세·공통) 확인 필요');
}

/* ---------- v2: 기관 설정(org.json) · 시설 기록 · 인계표 ---------- */
export type Run = 'direct' | 'entrusted_org' | 'entrusted_own' | 'unknown';
/** 수탁기관(공단) 설정일 때 운영 방식 이름 — direct = 공단 자기 사업, entrusted_org = 군 대행(군 명의 사업), entrusted_own 은 쓰지 않음 */
export const RUN_NAME_C: Record<Run, string> = { direct: '공단 자기 사업(공단 이름으로 신고)', entrusted_org: '군·시 사업의 대행(군 명의 사업 — 공단 수입은 대행수수료)', entrusted_own: '(쓰지 않음)', unknown: '확인 필요 — 위탁계약으로 정하세요' };
export const runName = (kind: OrgKind | undefined, r: Run) => (kind === 'contractor' ? RUN_NAME_C : RUN_NAME)[r];
export const RUN_NAME: Record<Run, string> = { direct: '우리 기관이 직접 운영', entrusted_org: '위탁 — 우리 기관 명의 사업(수탁기관은 대행)', entrusted_own: '위탁 — 수탁기관 자기 사업(수탁기관이 신고)', unknown: '확인 필요 — 위·수탁 계약으로 정하세요' };
export type Fee = 'taxable' | 'paid_check' | 'free' | 'unknown';
/** 수탁기관 자기 사업 시설에서 우리 기관이 수탁기관에게 받는 것 — 군 부담 지출(수선·장비)의 매입세액 공제 여부를 가른다. 초록은 사용료를 과세로 신고하고 있을 때만(세무사 평가 2차) */
export const FEE_NAME: Record<Fee, string> = { taxable: '사용료·임대료를 받고, 그 사용료를 과세(부동산임대)로 신고하고 있다', paid_check: '사용료·임대료를 받지만 과세로 신고하는지 모름(면세로 보고 있음)', free: '받지 않는다(무상 사용허가·무상 임대)', unknown: '모름 — 위·수탁 계약·사용허가서로 확인' };
/** track=false: '지출 기록 대상 아님'(마찰 3) — 면세 시설·수탁기관 자기 사업처럼 우리 공제와 무관한 시설. 판정이 아니라 기록 범위 표시 */
/** 기관이 확인해 준 사실(예시 설정 confirmed — 면적표로 정한 과세 몫·과세 매출 신고 여부 등). 있으면 '추정'·'매출 확인' 단계를 건너뛴다 */
export type Confirmed = { land?: boolean /* false = 토지 조성 공종(부지 정지·절토·성토·옹벽)이 섞였을 수 있어 공사 내역서로 나눠야 함(시행령 제80조) */; wall?: boolean | 'free' /* false = 부지 경계를 받치는 옹벽·석축(조성공사 — 건물·시설을 받치는지 도면으로 아직 모름)은 이번 청구에서 빼고 「확인 뒤 청구」(4등급)로 둠 — 도면·공유재산대장(구축물 등재)으로 확인하면 넣음. 심사부가2013-0213·부가가치세과-437(부지 조성 옹벽 불공제) ↔ 조심2014부3273(공제). 'free' = 준공도면으로 무료 구역(족구장 등)만 받치는 옹벽임을 확인 — 무료 구역 공종(불공제, 명세서 ⑤)으로 옮김(2026-12-14 운영자 '토목 공사가 세액공제 되는지 여부야'). true(또는 없음) = 유료 구장·건물이 놓인 부지를 받치는 구축물 — 과세 면적 비율, 그 도면 사실은 src.wall */; wpart?: { match: string; len: number; tax?: number; free?: number }[] /* 옹벽 한 줄(공종 이름 정규식, 공백 뺀 이름에 맞춤)을 준공도면 전개도의 구간 길이(m)로 나눔: tax = 유료 구장만 받치는 길이(과세 전용), free = 무료·면세 구역(주차장 등)만 받치는 길이(불공제), 나머지 = 면적 비율 — 근거 글은 src.wpart (vat_works wpartMap) */; under?: boolean /* 건물 아닌 조성공사인데 지하층 건물(지하 주차장 등)이 있어, 토목 시트의 흙막이 가시설이 그 터파기용임을 준공도면(설계개요·횡단면도)으로 확인 — 건물 공사로 면적 비율(부가22601-1375·부가46015-65) */; area?: boolean /* false = 유료·무료 구역이 섞였을 수 있어 면적을 확인해야 함 */; sales?: 'yes' | 'no'; seats?: 'yes' | 'no' | 'taxed' | 'split' /* taxed = 관람석은 있지만 기관이 과세(운동시설 대여)로 판단해 신고해 옴 — 청구하되 법 설명 상자로 위험을 알림 / split = 관람석 있는 경기장 몫은 면세(경기장 운영업)로 보고 별도 과세 시설(헬스장 등)과 과세기간별 공급가액 비율(period_split)로 나눔 — 관람석 질문 없이 과세 몫만 청구 */; lessons?: 'yes' | 'no' | 'split'; park?: 'yes' | 'no' /* no = 토지이용계획으로 도시계획시설 공원(체육공원)이 아님을 확인 — 지자체 체육공원 안 운동시설 이용료 면세(재경부 306)에 해당하지 않음 */; unreported?: string[] /* 사용료 매출을 신고하지 않은 과세기간('2024-1') — 그 기간 매입은 청구하지 않음 */; amend?: string[] /* unreported 가운데 그 매출을 이번 경정청구서 과세표준에 넣어 함께 고치는 과세기간 — 매입도 청구하고, 사용료 수입 실적표의 그 해 과세 공급가액을 신고서 기간의 운영 일수로 나눠 (4) 기타 매출에 더함(돌려받을 세액 = 매입세액 − 그 매출세액) */; open?: string /* 개관일 'YYYY-MM-DD' — 첫해 매출을 운영 일수로 나눌 때 */; src?: Record<string, string> /* 세션이 공개 자료로 정한 답의 근거(필드 → 글) — 없으면 기관 확인 */ };   /* lessons 'split' = 강습(면세)·사용료(과세) 공급가액으로 과세 몫을 나눠 share 에 넣음(예시 설정 rev_split) */
/** 공사 내역서 한 줄(공종 소제목)을 준공내역서의 실별 금액 비율로 과세 전용(tax)·면세·무료 구역 전용(free)으로 가름 — m 은 띄어쓰기 뺀 줄 이름 정규식, 나머지 몫은 원래 분류 그대로 */
export type WSplit = { m: string; sec?: string /* 내역서 큰 묶음(A. 체육시설·B. 진입도로 등 — 단계 1 줄 이름, 띄어쓰기 뺌)이 맞을 때만 */; tax?: number; free?: number; why: string };
export type OrgFacility = { confirmed?: Confirmed; id: string; type: string; name: string; run: Run; contractor_dept?: string; reg_no?: string; income: string[]; deposit: boolean; note?: string; fee?: Fee; decision?: string; kind?: OrgKind; alias?: string[]; rev?: string[]; track?: boolean; answers?: Record<string, { label: string; at: string; auto?: boolean; prev?: { type: string; run: Run; share?: number; pmode?: boolean } }>; salesTaxed?: boolean; share?: number; split?: { match: string; to: string }[] /* 이 시설로 붙은 건 가운데 품목·사업명이 match(정규식)에 맞으면 to(시설 이름)로 옮김 — 예: 조성공사 본공사(토지 공종 확인)·무료 구역 */; sub?: boolean; works?: boolean /* 공사 내역서(엑셀)를 올리면 공종별로 나눠 공제 몫을 정하는 건립공사 묶음(청구를 미루지는 않음) */; wsplit?: WSplit[] /* 공사 내역서 줄을 실(방)별로 다시 가름 — 예시 설정 데이터 */; parking?: 'common' /* split 으로만 닿는 시설 — 이름 일치에 쓰지 않음 */; entrust_plan?: string /* 위탁(수탁자 자기 사업)으로 바꿀 예정·바꾼 날짜와 내용 — 간주공급 경고 */; reg_date?: string /* 사업자등록 신청일 YYYY-MM-DD — 등록 전 매입(법 제39조 제1항 제8호) 판정 */; fee_start?: string /* 사용료를 처음 받은 과세기간 'YYYY-H'(무료 시범운영 뒤 유료 개관) — 사용료 수입 대조에서 그 전 과세기간은 0, 그해 제2기부터면 그 기간에 그해 실적 전부(2026-12-17 수성구 반다비) */; salesIn?: Record<string, number> /* 함께 고치는 매출 — 신고서 기간(YYYY-MM 첫 달) → 그 기간 세외수입 수납액(부가세 포함). 있으면 연간 실적 날짜 비례 어림 대신 이 값 ÷ 1.1 */; feeYears?: Record<string, { tax: number; ex: number }> /* 사용료 수입 실적표의 연간 실적(해 → 과세 공급가액(부가세 뺀 값)·면세) — 사용료 수입 대조에서 세입예산 어림 대신 씀(2026-12-08 운영자 '사용료 수입 대조 시트도 연도별 실적으로 바꿔') */; pmode?: boolean; plabel?: { tax: string; ex: string }; psplit?: Record<string, { tax: number; ex: number; yr?: number; ytax?: number; yex?: number; exyr?: number /* 면세 쪽만 그 해 연간 실적 ÷ 2(반기 면세가 0 이거나 더 작을 때 — 적게 청구하는 쪽) */ }> /* 과세기간별 공급가액 비율(시행령 제81조 제1항, 사업단위별 — 서면-2017-부가-1499): pmode 면 share 대신 psplit['YYYY-H'] 의 과세 ÷ (과세 + 면세), 그 기간 값이 없으면 확인 뒤(청구 안 함) — 2026-12-02 대구스타디움 공연 대관 */ };
/** 확인 질문(예시 설정 시설의 ask — docs/design/vat-minimize.md 3절): 고르면 시설 유형·운영 방식이 바뀌고 메모가 덧붙는다 */
export type AskOpt = { label: string; patch?: { type?: string; run?: Run; note?: string; salesTaxed?: boolean; share?: number | null; period_split?: { tax: string; ex: string } } };
export type AskDef = { id: string; q: string; why?: string; opts: AskOpt[]; default?: number; group?: string; gq?: string; gyes?: number };
export type Preset = { key: string; org: string; read: string; note: string; findings?: string[]; sources: { title: string; url: string; eff: string }[]; facilities: { name: string; type: string; op?: string; run?: string; share?: number; contractor?: string; term?: string; note?: string; alias?: string[]; ask?: AskDef[]; confirmed?: Confirmed; rev_split?: { taxable: number; exempt: number; basis: string }; split?: { match: string; to: string }[]; sub?: boolean; works?: boolean /* 공사 내역서(엑셀)를 올리면 공종별로 나눠 공제 몫을 정하는 건립공사 묶음(청구를 미루지는 않음) */; wsplit?: WSplit[] /* 공사 내역서 줄을 실(방)별로 다시 가름 — 예시 설정 데이터 */; parking?: 'common'; period_values?: Record<string, { tax: number; ex: number }>; period_split?: boolean | { tax: string; ex: string }; reg_date?: string; entrust_plan?: string; fee_start?: string; law?: FacLaw; evidence?: { name: string; text: string }[] }[] };
/** 시설별 법 규정·국세청 회신 — 담당자가 읽는 설명(예시 설정 law). items 는 제목·본문, rulings 는 rules.yml rulings id, sales 는 '국세청 답변대로 하면(면세)' 매출세액 환급 어림 근거 */
export type FacLaw = { items: { t: string; b: string; tx?: boolean | string /* 세무서에 내는 06·07 에 붙일 항목만 true(문장을 바꿔 붙이면 그 글) — 없으면 담당자용(지금 판단·위험·기관 회신·할 일)이라 붙이지 않음 */ }[]; rulings?: string[]; sales?: { amt: number; basis: string; ks?: string[] } };
/** 세출 사업·부서 글자 → 시설 자동 귀속 규칙(붙여넣기 때 사업명·부서 열로 '어디에'를 자동으로, 담당자가 고른 결과를 배워 쌓는다 — 세무회계법인 관점 3번) */
export type MapRule = { pat: string; fid: string; use?: UseQ };
/** filing: 신고를 누가 하나 — self 기관이 직접(기본) / agent 세무대리인(회계사·세무사)에게 의뢰(agent_org 는 대리인 기관 이름만, 사람 이름·전화 없음). 어느 쪽이든 근거 자료는 기관이 만든다(운영자 2026-11-03) */
export type Org = { v: 1; preset_sig?: string; org: string; dept: string; unit: 'site' | 'entity'; reg_no?: string; reg_src?: string; facilities: OrgFacility[]; handover_day: number; created: string; kind?: OrgKind; parent?: string; map?: MapRule[]; filing?: 'self' | 'agent'; agent_org?: string; agent_days?: number };
/** 매핑 글자 정규화 — 공백·대소문자 외에 '2026년'·'2026회계연도'·'제3차'·'(2026)' 같은 연도·차수 표시를 떼어 해마다 새 규칙이 되지 않게(세무회계법인 2차 7번) */
const normPat = (s: string) => String(s ?? '').replace(/\(?\d{4}(년도?|회계연도)?\)?/g, '').replace(/제?\d+(차|회|기)/g, '').replace(/[\s\-_·.,()]/g, '').toLowerCase();
/** 사업명·부서 글자에 맞는 규칙 — 사업명 정확히 → 부서 정확히 → 4자 이상 규칙이 사업명에 포함 순 */
export function matchMap(org: Org | null, biz: string, dept: string): MapRule | undefined {
  const rules = org?.map ?? []; if (!rules.length) return undefined; const b = normPat(biz), d = normPat(dept);
  return (b && rules.find(r => normPat(r.pat) === b)) || (d && rules.find(r => normPat(r.pat) === d)) || (b && rules.find(r => normPat(r.pat).length >= 4 && b.includes(normPat(r.pat)))) || undefined;
}
/** 시설 이름 일치(2차 UX 마찰 6): 매핑표가 없을 때 사업명·부서·내용 글자에 시설 이름(별칭 포함, 공백·괄호 제거 2글자 이상)이 들어가면 가장 긴 일치 시설을 제안 — 기관 설정의 이름만 쓰고 규칙 판정과 무관 */
/** 이름 일치에 쓰지 않는 시설 이름 — 세입예산서에서 불러온 수입 항목('도로'·'하천'·'공유재산' 사용료·점용료, '…수수료'·'…수입')과 임차인 이름('사회적협동조합 ○○').
 *  '도로'가 도로 공사 계약 수백 건에 붙어 과세 시설 계약으로 세던 것(2026-11-05 동구 나라장터 계약) */
const GENERIC_FAC = /^(도로|하천|공유수면|공유재산|국유재산|기타|구유재산|군유재산|시유재산|사용료수입|주차요금수입|주차요금|시설녹지|공연|공연입장료|입장료)$/;   // '공연'(세입 '공연입장료'에서 만든 시설 이름)이 '찾아가는 문화공연' 행사 용역에 붙던 것(2026-11-18 남구)
export const noNameMatch = (name: string) => { const n = String(name ?? '').replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim(); return !n || GENERIC_FAC.test(n.replace(/\s/g, '')) || /(점용료|수수료|수입|대부료|임대료|사용료|요금|판매|수탁료|입장료|관람료)(\s*등)?$/.test(n) || /점용료|사용료|임대료|대부료|수수료/.test(n) || /협동조합|조합\s|^\(?(주|사|재)\)/.test(n) || /^(국\s*[·ㆍ]?\s*공유|공유|국유)\s*재산/.test(n) || /\d+(-\d+)?\s*외\s*\d+\s*필지|\d+(-\d+)?\s*번지/.test(n) || /부지$/.test(n) || /(설치|건축물|토지)$/.test(n) || /\s내\s/.test(n); };   /* 세입 '…태양광발전시설 설치'·'성서홈플러스(…) 건축물·토지'·'망우당공원 택시쉼터 내 식당' 같은 이름은 '설치'·'건축물'·'식당' 낱말로 관계없는 공사 수천 건에 붙어 쓰지 않음(2026-12-02 대구시) */   /* 세입 '전기자동차 충전시설 등 부지 사용료'에서 온 '…부지' 이름은 '○○ 부지 철거·조성' 공사 전부에 붙어 쓰지 않음(2026-12-02 달서구) */   /* 토지 지번 이름(대부 토지)은 지출 이름 일치에 쓰지 않음 */   /* '국·공유재산' 같은 재산 일반 이름은 지출 이름 일치에 쓰지 않음(2026-11-24 수성구) */
/* 같은 기관 설정·같은 글자는 한 번만 계산한다(2026-11-25 수성구 — 매입 27,082건을 다시 열 때 이 함수가 건마다 여러 번 불려 1~2분 멈췄다).
   시설 낱말 준비(낱말·빈도·종류 글자)는 기관 설정의 시설 목록마다 한 번, 같은 글자 묶음의 답은 한 번 */
const mfnCache = new WeakMap<OrgFacility[], { sig: string; m: Map<string, OrgFacility | undefined>; prep: MfnPrep }>();
const mfnNorm = (x: string) => String(x ?? '').replace(/[\s()（）·,.\-_/]/g, '').toLowerCase();
const mfnTok = (nm: string) => String(nm ?? '').split(/[\s()（）·,.\-_/]+/).map(t => t.toLowerCase()).filter(t => t.length >= 2 && !/^\d+$/.test(t) && !/^\d*(필지|번지|외|개소|곳)$/.test(t));   /* 숫자·'3필지' 같은 낱말은 가름에 쓰지 않는다(2026-11-25 수성구 — 대부 토지 '수성동4가 1226-18 외 3필지'가 '두산동 911-6 외 3필지' 개발부담금 용역에 붙던 것) */
/* 가름에 못 쓰는 흔한 낱말 — '생활체육시설'·'체육센터': 별칭 '진밭골 생활체육시설'이 '에덴어린이공원 외 2개소 생활체육시설(야외운동기구)' 같은 공원 사업에 붙던 것(2026-11-24), 이 낱말은 지명(진밭골)과 함께일 때만.
   '체육시설' — '하빈지구 체육시설'이 원오교·강창교 체육시설 계약에 붙던 것(2026-11-05). '임대' — '군유재산 임대'가 '임대주택단지간 도시계획도로'·'정수기 임대'에 붙던 것(2026-11-05 나라장터 계약) */
const MFN_STOP = new Set(['운영', '관리', '사업', '시설', '센터', '공단', '본부', '지원', '위탁', '직영', '조리', '이용', '주민', '복지', '체육', '문화', '공원', '회관', '종합', '생활', '지역', '청사', '사무소', '사무실', '행정', '군청', '시청', '구청', '기타', '일반', '임대', '임차', '대여', '구입', '체육시설', '생활체육시설', '체육센터', '운동기구', '야외운동기구', '하천', '하천수', '시설물', '본관', '별관', '부설', '부설주차장', '유료주차장']);   /* '본관'·'부설주차장' — '수성구청 본관'이 '보건소 본관 냉난방기'에, '구청사 부설 유료주차장'이 다른 시설 부설주차장 공사에 붙던 것(2026-11-25) */
type MfnName = { full: string; all: string[]; last: string; lastN: string; place: string[]; stem: string; okLast: boolean };
type MfnPrep = { f: OrgFacility; names: MfnName[] }[];
function mfnPrep(org: Org): MfnPrep {
  /* 낱말 사전: 시설 이름·별칭을 괄호·공백·가운뎃점으로 나눈 낱말(2글자 이상)이 몇 시설에 나오는지 — 3곳 이상에 나오는 낱말('달성'·'체육' 등)은 가름에 쓰지 않는다 */
  const freq = new Map<string, number>(); for (const f of org.facilities) { const ts = new Set([f.name, ...(f.alias ?? [])].flatMap(mfnTok)); for (const t of ts) freq.set(t, (freq.get(t) ?? 0) + 1); }
  const ok = (t: string) => (freq.get(t) ?? 0) < 3 && !MFN_STOP.has(t) && mfnNorm(t).length >= 2;
  return org.facilities.filter(f => !f.sub && !noNameMatch(f.name)).map(f => ({ f, names: [f.name, ...(f.alias ?? [])].map(nm => { const base = nm.replace(/\(.*$/, ''); const all = mfnTok(base); const last = all[all.length - 1] ?? ''; return { full: mfnNorm(base), all, last, lastN: mfnNorm(last), place: [...new Set(all.slice(0, -1))].filter(ok), stem: last.length >= 4 ? mfnNorm(last.slice(-3)) : '', okLast: !!last && ok(last) }; }) }));
}
export function matchFacilityName(org: Org | null, ...texts: string[]): OrgFacility | undefined {
  if (!org) return undefined; let c = mfnCache.get(org.facilities); const sig = `${org.facilities.length}:${org.facilities.reduce((n, f) => n + f.name.length * 31 + (f.alias ?? []).reduce((m, x) => m + x.length, 0), 0)}`;   /* 시설 이름·별칭이 바뀌면 다시 준비 */
  if (!c || c.sig !== sig) { c = { sig, m: new Map(), prep: mfnPrep(org) }; mfnCache.set(org.facilities, c); }
  const key = texts.map(t => String(t ?? '')).join('\u0004'); if (c.m.has(key)) return c.m.get(key); const r = matchFacilityName0(c.prep, texts); c.m.set(key, r); return r; }
/** 시설 이름 일치 — 이름·별칭 전체가 들어 있거나, 낱말 일치는 시설 종류가 맞을 때만(2026-11-04 — 3년치 공개 지출에서 '비슬산 자연휴양림'이 '비슬산 참꽃 문화제'·'비슬산 유스호스텔 관리' 같은 다른 사업 7개에 붙음):
 *  시설 이름의 마지막 낱말(종류: 자연휴양림·파크골프장·유스호스텔)이 있거나, 앞 낱말(지명) + 종류 글자(마지막 낱말 끝 3글자, 예: 휴양림)가 함께 있어야 한다.
 *  지명만 둘('화원 동산')은 붙이지 않는다. 마지막 낱말이 흔한 낱말('센터')이면 가를 낱말 둘이 있어야. 낱말이 하나뿐인 이름은 그 하나로 */
function matchFacilityName0(prep: MfnPrep, texts: string[]): OrgFacility | undefined {
  const hay = mfnNorm(texts.filter(Boolean).join(' ')); if (hay.length < 2) return undefined;
  const has = (t: string) => hay.includes(mfnNorm(t));
  const road = (w: string) => new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(도로|진입로|길|교량|교)').test(hay);   // '휴양림도로 확포장'·'휴양림길 인도' — 시설로 가는 도로 공사는 시설 지출이 아니다
  let best: OrgFacility | undefined, bl = 0;
  for (const { f, names } of prep) {
    for (const x of names) if (x.full.length >= 2 && x.full.length > bl && hay.includes(x.full)) { bl = x.full.length; best = f; }
    for (const x of names) {
      if (!x.all.length) continue; let n = 0; const placeLen = () => x.place.filter(has).reduce((a, t) => a + mfnNorm(t).length, 0);
      if (x.all.length === 1) { if (x.okLast && hay.includes(x.lastN) && !road(x.lastN)) n = x.lastN.length; }
      else if (x.okLast && hay.includes(x.lastN) && !road(x.lastN)) n = x.lastN.length + placeLen();
      else if (x.stem && hay.includes(x.stem) && !road(x.stem) && x.place.some(has)) n = x.stem.length + placeLen();
      else if (x.all.some(t => mfnNorm(t) === hay)) n = hay.length;   // 입력 전체가 시설 이름의 한 낱말과 같을 때(매출 붙여넣기에 '테크노폴리스'만 적음)
      else if (!x.okLast && x.place.filter(has).length >= 2) n = placeLen();
      if (n > bl) { bl = n; best = f; }
    }
  }
  return best;
}
export function learnMap(org: Org, pat: string, fid: string, use?: UseQ) { const p = String(pat ?? '').trim(); if (!p || !fid) return false; const rules = org.map ?? (org.map = []); const i = rules.findIndex(r => normPat(r.pat) === normPat(p)); const r = { pat: p, fid, use }; if (i >= 0) { if (rules[i].fid === fid && rules[i].use === use) return false; rules[i] = r; } else rules.push(r); return true; }
export type ProofQ = 'e_invoice' | 'p_invoice' | 'card' | 'cash' | 'bill' | 'none';
export type PayeeQ = 'org' | 'contractor' | 'person' | 'unknown';
export type UseQ = 'this' | 'multi' | 'admin' | 'unknown';
/** 전용(이 시설만) 지출의 실지귀속 근거 — rules.yml ratio_mgmt.proof 와 같은 키(세무회계법인 관점 4번: 증빙 없는 전용은 조사 때 공통으로 뒤집힐 수 있다) */
export type Evid = 'contract' | 'meter' | 'inspection' | 'none';
export const EVID_Q: Opt[] = [{ key: 'contract', name: '계약·발주서에 시설이 적혀 있다' }, { key: 'meter', name: '시설별 계량기·검침 기록' }, { key: 'inspection', name: '검수 조서·작업 일지에 시설 표시' }, { key: 'none', name: '아직 없음' }];
export type LedgerRow = { id: string; d: string; desc: string; amt: number; tax: number; proof: ProofQ; payee: PayeeQ; vat_sep: boolean; use: UseQ; what: string; asset: boolean; late: boolean; subsidy?: boolean; fix_due?: string; sup?: string; sreg?: string; evid?: Evid; biz?: string; v: Verdict; title: string; todo: string; basis: string; done: boolean };
export const PROOF_Q: Opt[] = [
  { key: 'e_invoice', name: '전자세금계산서(홈택스·메일로 온 것)' }, { key: 'p_invoice', name: '종이 세금계산서' },
  { key: 'card', name: '신용카드 전표(법인·클린카드)' }, { key: 'cash', name: '현금영수증(사업자 지출증빙)' },
  { key: 'bill', name: '계산서(세금계산서가 아닌 것, 면세)' }, { key: 'none', name: '간이영수증·없음' }];
export const PAYEE_Q: Opt[] = [{ key: 'org', name: '우리 기관(군·시)' }, { key: 'contractor', name: '공단·수탁기관' }, { key: 'person', name: '직원 개인' }, { key: 'unknown', name: '모름·안 적혀 있음' }];
export const PAYEE_Q_C: Opt[] = [{ key: 'org', name: '우리 기관(공단·재단)' }, { key: 'contractor', name: '군·시(위탁기관)' }, { key: 'person', name: '직원 개인' }, { key: 'unknown', name: '모름·안 적혀 있음' }];
export const payeeQ = (kind: OrgKind | undefined) => kind === 'contractor' ? PAYEE_Q_C : PAYEE_Q;
export const USE_Q: Opt[] = [{ key: 'this', name: '이 시설만' }, { key: 'multi', name: '여러 시설이 같이' }, { key: 'admin', name: '사무실·행정 일과 함께' }, { key: 'unknown', name: '모름' }];
export const WHAT_Q: Opt[] = [
  { key: 'utility', name: '전기·가스·통신 요금' }, { key: 'service', name: '청소·경비·용역·인쇄' }, { key: 'repair', name: '수선·공사' }, { key: 'equip', name: '비품·장비·소모품' },
  { key: 'car_pass', name: '승용차(8인승 이하) 기름·수리·리스' }, { key: 'car_other', name: '승합·화물·경차 관련' }, { key: 'guest', name: '손님 접대·선물·기념품' }, { key: 'staff', name: '직원 식사·복리후생' },
  { key: 'payroll_tax', name: '급여·세금·공과금·과태료' }, { key: 'insurance', name: '보험료·금융 수수료' }, { key: 'land', name: '토지 매입·부지 조성' }, { key: 'water', name: '수도요금·도서·교육 등 면세' }, { key: 'other', name: '그 밖의 것' }];
export const ASSET_WHAT = new Set(['repair', 'equip', 'car_other']);
export const ORG_KEY = 'vat-org-v1', LEDGER_KEY = 'vat-ledger-v1';
const lsGet = <T,>(k: string): T | null => { try { const s = localStorage.getItem(k); return s ? JSON.parse(s) as T : null; } catch { return null; } };
const lsSet = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장 못 해도 계속 */ } };
export const getOrg = () => lsGet<Org>(ORG_KEY);
/** 마지막 저장 시각(공무원 UX 재설계 2026-10-28, 문맥 바) — 새 키, 기존 키·파일 형식은 그대로 */
export const SAVED_KEY = 'vat-saved-v1';
export type SavedAt = { org?: string; ledger?: string; filings?: string };
export const getSaved = (): SavedAt => lsGet<SavedAt>(SAVED_KEY) ?? {};
export function markSaved(what: keyof SavedAt) { const a = getSaved(); a[what] = new Date().toISOString(); lsSet(SAVED_KEY, a); try { document.dispatchEvent(new CustomEvent('vat:saved', { detail: { what } })); } catch { /* */ } }
export const setOrg = (o: Org | null) => { if (o) { lsSet(ORG_KEY, o); markSaved('org'); } else { try { localStorage.removeItem(ORG_KEY); } catch { /* */ } } };
export const allLedgers = () => lsGet<Record<string, LedgerRow[]>>(LEDGER_KEY) ?? {};
export const getLedger = (fid: string, month: string) => allLedgers()[`${fid}:${month}`] ?? [];
export const setLedger = (fid: string, month: string, rows: LedgerRow[]) => { const a = allLedgers(); a[`${fid}:${month}`] = rows; lsSet(LEDGER_KEY, a); markSaved('ledger'); };
export const facilityRule = (D: Data, f: OrgFacility) => D.facilities.find(x => x.key === f.type);
export type FacStatus = 'taxable' | 'exempt' | 'check' | 'own' | 'agency';
export function facilityStatus(D: Data, f: OrgFacility): FacStatus {
  if (f.kind === 'contractor') { if (f.run === 'entrusted_org') return 'agency'; const r = facilityRule(D, f); const cs = r?.contractor_status ?? r?.status ?? 'check'; return cs === 'none' ? 'exempt' : cs; }
  if (f.run === 'entrusted_own') return 'own'; return facilityRule(D, f)?.status ?? 'check';
}
export const STATUS_LABEL_SHORT: Record<string, string> = { taxable: '과세', exempt: '면세', check: '확인 필요', own: '수탁기관 신고', agency: '군 대행' };
/** 신고 준비에 넣을 시설: 우리 기관 사업이거나, 수탁기관 자기 사업이어도 우리 기관이 사용료를 받아 과세(임대)로 신고하는 시설(군 부담 지출이 그 임대사업의 매입) */
export const inFiling = (D: Data, f: OrgFacility) => { const s = facilityStatus(D, f); return s === 'agency' ? false : s !== 'own' || f.fee === 'taxable'; };
/** 매출(1)(3)(4)을 묻는 시설: 과세·확인 필요 + 사용료를 받는 수탁 시설 */
export const salesFacility = (D: Data, f: OrgFacility) => { const s = facilityStatus(D, f); return s === 'taxable' || s === 'check' || (s === 'own' && f.fee === 'taxable'); };
/** 수정세금계산서 발급 기한(착오 외 사유, 시행령 제70조 제1항 제6호): 공급일이 속한 과세기간의 확정신고기한 다음 날부터 1년 */
export function fixDue(d: string, today = new Date()) { const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)); if (!y || !m) return null; const due = m <= 6 ? new Date(y + 1, 6, 25) : new Date(y + 2, 0, 25); const t = new Date(today.getFullYear(), today.getMonth(), today.getDate()); return { due: ymd(due), days: Math.round((due.getTime() - t.getTime()) / 86400000) }; }
/** 과세기간(확정 기준)과 경정청구 기한(법정신고기한이 지난 후 5년, 국세기본법 제45조의2 제1항 — 2026-10-02 시행 판 대조) */
/** 시설 과세 몫 — 과세기간별 공급가액 비율(pmode)이면 그 기간 값(없으면 null = 확인 뒤), 아니면 share(없으면 undefined) */
export function periodShare(f: OrgFacility, pkey: string): number | null | undefined {
  if (!f.pmode) return f.share;
  const v = f.psplit?.[pkey]; if (!v || !(v.tax + v.ex > 0)) return null;
  return Math.round(v.tax / (v.tax + v.ex) * 10000) / 10000;
}
export function claimPeriod(d: string, today = new Date()) { const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)); if (!y || !m || y < 1990 || y > 2099 || m > 12) return null; const half = m <= 6 ? 1 : 2; const due = half === 1 ? new Date(y, 6, 25) : new Date(y + 1, 0, 25); const claim = new Date(due.getFullYear() + 5, due.getMonth(), due.getDate()); const t = new Date(today.getFullYear(), today.getMonth(), today.getDate()); return { key: `${y}-${half}`, name: `${y}년 제${half}기(${half === 1 ? '1~6' : '7~12'}월)`, due: ymd(due), claim: ymd(claim), days: Math.round((claim.getTime() - t.getTime()) / 86400000) }; }
export const STATUS_WORD: Record<string, string> = { agency: '군 대행 — 군 명의 사업(지출은 군 등록번호 세금계산서, 공단 수입은 대행수수료)', taxable: '과세 — 부가세를 신고하는 시설', exempt: '면세 — 매출세액도 매입세액 공제도 없음', check: '확인 필요 — 시설의 운영 방식(계속·반복 대관인지 등)에 따라 과세·면세가 갈림', own: '수탁기관 자기 사업 — 우리 신고 아님' };

/** 시설 담당의 현장 질문 답 → 판정 입력. 조문은 judge 가 붙인다. */
export function toInput(D: Data, org: Org, f: OrgFacility, q: { proof: ProofQ; payee: PayeeQ; vat_sep: boolean; use: UseQ; what: string; asset: boolean; late: boolean; subsidy?: boolean }): { input: Input; override?: Out; note?: string } {
  const st = facilityStatus(D, f);
  if (st === 'agency') {   // 수탁기관 설정 + 군 대행 사업: 지출은 군 명의여야 군이 공제. 공단 명의면 재청구 구조인지 확인
    if (q.payee === 'contractor') return { input: { use: 'unknown', kind: 'general', proof: 'tax_invoice', supplier: 'general', timing: 'now' }, override: { v: 'none', title: '군 명의 세금계산서 — 군이 공제(공단 기록 아님)', why: ['군 대행 사업의 지출을 군 등록번호로 받았습니다. 그 매입세액은 군이 신고에 넣습니다.'], todo: ['이 영수증은 군 신고 담당에게 보냅니다(매입 인계표). 공단 장부에는 실비 정산 내역으로만.'], basis: [{ law: 'act', art: '제38조' }] } };
    return { input: { use: 'unknown', kind: 'general', proof: 'tax_invoice', supplier: 'general', timing: 'now' }, override: { v: 'check', title: '군 대행 사업 지출을 공단 명의로 받음 — 어느 쪽이 공제하는지 확인', why: ['군 명의 사업(대행)의 지출인데 세금계산서가 공단 이름입니다. 군은 자기 명의가 아니라 공제하지 못하고, 공단은 이 지출이 공단의 과세 용역(대행수수료)과 이어질 때만 공제합니다. 둘 다 아니면 이 매입세액은 누구도 받지 못합니다.'], todo: ['① 공급자에게 군 등록번호로 수정세금계산서를 요청해 군이 공제하거나(착오 외 사유는 확정신고기한 다음 날부터 1년), ② 공단이 군에 대행 용역으로 세금계산서를 발급(과세 매출)하는 재청구 구조라면 공단이 공제 — 위탁계약이 어느 쪽인지 확인해 하나로 맞춥니다.'], basis: [{ law: 'act', art: '제38조' }, { law: 'act', art: '제39조' }, { law: 'decree', art: '제70조' }] } };
  }
  if (st === 'own') {   // 수탁기관 자기 사업 시설 — 수탁기관이 낸 돈은 그 기관 것, 우리 기관이 직접 낸 돈(수선·장비 등)은 사용료를 받는 임대(과세)인지로 가른다
    if (q.payee === 'contractor') return { input: { use: 'unknown', kind: 'general', proof: 'receipt', supplier: 'unknown', timing: 'now' }, override: { v: 'check', title: '수탁기관 명의 지출 — 그 기관이 신고합니다', why: ['수탁기관 자기 사업으로 설정된 시설에서 수탁기관 이름으로 낸 돈입니다. 그 기관이 지자체가 아니므로 매입세액도 그 기관 것입니다.'], todo: ['이 지출은 수탁기관의 장부에 적습니다. 우리 기관이 낸 돈(수선·장비 등)만 여기에 적습니다. 설정이 틀렸으면 신고 담당 부서에 알려 기관 설정을 고칩니다.'], basis: [{ law: 'act', art: '제3조' }, { law: 'act', art: '제26조' }] } };
    if (f.fee === 'paid_check') return { input: { use: 'unknown', kind: 'general', proof: 'tax_invoice', supplier: 'general', timing: 'now' }, override: { v: 'check', title: '받는 사용료가 과세로 신고되는지 확인', why: ['우리 기관이 수탁기관에게 사용료·임대료를 받지만 그 사용료를 과세(부동산임대)로 신고하는지 정해지지 않았습니다. 행정재산 사용허가 사용료도 장소 사용 대가라 부동산임대업으로 과세된다는 것이 재경부 부가가치세제과-186(2007)·법제처 15-0228 의 기준이므로 과세로 신고해야 하고, 과세로 신고할 때만 이 시설에 우리 기관이 낸 돈의 매입세액을 공제할 수 있습니다.'], todo: ['신고 담당 부서가 그 사용료를 과세로 신고하는지(사업자등록·매출 신고) 확인해 기관 설정에서 "과세로 신고하고 있다"로 바꾸면 다시 판정됩니다. 면세로 보고 있다면 이 돈은 공제하지 못합니다.'], basis: [{ law: 'act', art: '제26조' }, { law: 'decree', art: '제46조' }, { law: 'act', art: '제39조' }] } };
    if ((f.fee ?? 'unknown') === 'unknown') return { input: { use: 'unknown', kind: 'general', proof: 'tax_invoice', supplier: 'general', timing: 'now' }, override: { v: 'check', title: '우리 기관이 수탁기관에게 사용료를 받는지 확인', why: ['수탁기관 자기 사업 시설에 우리 기관이 직접 낸 돈입니다. 우리 기관이 수탁기관에게 사용료·임대료를 받아 과세(부동산임대)로 신고하면 이 돈은 그 임대사업의 매입세액이라 공제할 수 있고, 무상으로 쓰게 하면 우리 기관의 과세사업이 아니어서 공제하지 못합니다.'], todo: ['위·수탁 계약서·사용허가서에서 사용료·임대료 조항을 보고 기관 설정(이 시설의 "수탁기관에게 받는 것")을 고르면 다시 판정됩니다.'], basis: [{ law: 'act', art: '제26조' }, { law: 'decree', art: '제46조' }, { law: 'act', art: '제39조' }] } };
    if (f.fee === 'free') return { input: { use: 'exempt', kind: 'general', proof: 'tax_invoice', supplier: 'general', timing: 'now' }, override: { v: 'no', title: '무상 사용 시설의 군 부담 지출 — 불공제', why: ['우리 기관이 수탁기관에게 사용료를 받지 않는 시설입니다. 무상으로 쓰게 하는 것은 우리 기관의 과세사업이 아니어서, 우리 기관이 낸 수선·장비 비용의 매입세액은 면세사업등 관련 매입세액으로 공제하지 못합니다(법 제39조 제1항 제7호).'], todo: ['앞으로 이 시설에 큰 수선·설비 지출이 예정돼 있으면, 사용료를 받는 유상 사용허가(과세)로 바꿀 수 있는지 재산 담당·세무대리인과 검토합니다 — 유상으로 바꾸면 그 뒤 지출을 공제할 수 있고, 그 전에 산 건물·설비의 불공제 매입세액도 과세사업 전환 매입세액(시행령 제85조)으로 일부 되살릴 수 있습니다(판단은 기관 몫).'], basis: [{ law: 'act', art: '제39조' }, { law: 'act', art: '제26조' }, { law: 'decree', art: '제46조' }] } };
  }
  let proof: string, supplier = 'general';
  if (q.proof === 'e_invoice' || q.proof === 'p_invoice') {
    if (q.payee === 'unknown') return { input: { use: 'unknown', kind: 'general', proof: 'tax_invoice', supplier: 'general', timing: 'now' }, override: { v: 'check', title: '세금계산서의 "공급받는 자"를 확인하세요', why: ['세금계산서는 공급받는 자가 우리 기관 등록번호로 돼 있어야 우리 매입세액입니다.'], todo: [`세금계산서 오른쪽 "공급받는 자" 칸의 등록번호가 ${org.unit === 'entity' ? (org.reg_no || '우리 기관 번호') : (f.reg_no || '이 시설의 등록번호')} 인지 봅니다. 수탁기관 번호면 수정세금계산서를 요청합니다.`], basis: [{ law: 'act', art: '제32조' }, { law: 'act', art: '제39조' }] } };
    proof = q.payee === 'org' ? 'tax_invoice' : 'tax_invoice_other';
  } else if (q.proof === 'card' || q.proof === 'cash') { proof = q.vat_sep ? 'card_vat' : 'card_novat'; supplier = q.vat_sep ? 'general' : 'unknown'; }
  else proof = q.proof === 'bill' ? 'bill' : 'receipt';
  const hasOther = org.facilities.some(x => x.id !== f.id && facilityStatus(D, x) !== 'taxable');
  const use = q.use === 'this' ? (st === 'taxable' || (st === 'own' && f.fee === 'taxable') ? 'taxable' : st === 'exempt' ? 'exempt' : 'unknown') : q.use === 'multi' ? (hasOther ? 'common' : 'taxable') : q.use === 'admin' ? 'common' : 'unknown';
  const kind = ({ utility: 'general', service: 'general', repair: q.asset ? 'building' : 'general', equip: q.asset ? 'equip' : 'general', car_pass: 'car', car_other: q.asset ? 'equip' : 'general', guest: 'entertain', staff: 'welfare', payroll_tax: 'payroll', insurance: 'insurance', land: 'land', water: 'exempt_goods', other: 'general' } as Record<string, string>)[q.what] ?? 'general';
  const notes = [st === 'check' && q.use === 'this' ? (f.kind === 'contractor' ? `이 시설 유형은 수탁기관 기준으로 확인이 필요합니다: ${facilityRule(D, f)?.contractor_note ?? '유권해석·분류'}.` : '이 시설 유형은 과세인지 면세인지 유권해석·분류로 정해야 합니다(기관 설정의 "확인 필요"). 신고 담당 부서가 정하면 다시 판정됩니다.') : '', f.run === 'unknown' ? '이 시설의 운영 방식(우리 기관 명의 대행인지 수탁기관 자기 사업인지)이 아직 정해지지 않았습니다. 수탁기관 자기 사업이면 이 매입세액은 우리 것이 아닙니다 — 기관 설정에서 위·수탁 계약대로 고르세요.' : '', st === 'own' ? '수탁기관 자기 사업 시설이지만 우리 기관이 사용료·임대료를 받아 과세(부동산임대)로 신고하는 시설이므로, 우리 기관이 직접 낸 이 돈은 그 임대사업의 지출로 봅니다 — 사용료가 과세로 신고되고 있어야 합니다.' : '', q.subsidy ? '국비·시비 보조금으로 집행한 지출이라도 공제 여부는 쓰임(과세·면세)으로만 정합니다 — 보조금이라서 공제가 안 되는 것이 아닙니다. 면세사업 보조금을 받았다면 신고 담당이 안분 때 면세공급가액에 넣습니다(시행령 제81조 제1항).' : ''].filter(Boolean); const note = notes.length ? notes.join(' ') : undefined;
  const extra: string[] = [];
  if (q.use === 'admin' && use === 'common') extra.push('행정 일과 함께 쓴 지출은 본청·행정 공통으로 따로 모읍니다 — 고유 행정사무는 공급가액이 없어 공급가액 비율로 못 나누고 매입가액·예정공급가액·예정사용면적 비율 순서(시행령 제81조 제4항)로 안분하며, 안분 기준은 유권해석으로 확인합니다.');
  if (q.subsidy && D.rules.subsidy_settle) extra.push(`보조사업 지출: ${D.rules.subsidy_settle.summary}`);
  const note2 = [note, ...extra].filter(Boolean).join(' ') || undefined;
  return { input: { use, kind, proof, supplier, timing: q.late ? 'late' : 'now' }, note: note2 };
}

/* ---------- 마감 ---------- */
export const DEADLINES = [{ m: 1, d: 25, name: '제2기 확정신고(지난해 7~12월)' }, { m: 4, d: 25, name: '제1기 예정신고(1~3월)' }, { m: 7, d: 25, name: '제1기 확정신고(1~6월)' }, { m: 10, d: 25, name: '제2기 예정신고(7~9월)' }];
export function nextFiling(today = new Date()) {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  for (let y = t.getFullYear(); y <= t.getFullYear() + 1; y++) for (const x of DEADLINES) { const due = new Date(y, x.m - 1, x.d); if (due >= t) return { name: x.name, due, days: Math.round((due.getTime() - t.getTime()) / 86400000) }; }
  return { name: '', due: t, days: 0 };
}
export function handoverDue(day: number, today = new Date()) { const t = new Date(today.getFullYear(), today.getMonth(), today.getDate()); let due = new Date(t.getFullYear(), t.getMonth(), day); if (due < t) due = new Date(t.getFullYear(), t.getMonth() + 1, day); return { due, days: Math.round((due.getTime() - t.getTime()) / 86400000) }; }
/** 기관 이름의 끝 낱말(군·구·시) — 화면 문구의 '군'을 기관에 맞게(2026-11-08 수성구 전용 사이트). 모르면 '기관' */
export const govUnit = (name?: string | null) => { const m = (name ?? '').trim().match(/(군|구|시)(청)?$/); return m ? m[1] : '기관'; };
/** 받침 있으면 '이', 없으면 '가'(군이·구가·시가·기관이) */
export const iGa = (w: string) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 ? '이' : '가'; };
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const monthStr = (d = new Date()) => ymd(d).slice(0, 7);
export const periodOf = (month: string) => { const m = Number(month.slice(5, 7)); return m <= 3 ? '제1기 예정' : m <= 6 ? '제1기 확정' : m <= 9 ? '제2기 예정' : '제2기 확정'; };

/* ---------- 파일 ---------- */
/** CSV 칸이 =·+·-·@ 로 시작하면 엑셀이 수식으로 실행할 수 있어 앞에 ' 를 붙인다(숫자·음수·백분율은 그대로) — 세금계산서 상호·품목처럼 남이 쓴 글자가 들어오므로 */
export const csvSafe = (s: string) => /^[=+\-@\t\r]/.test(s) && !/^([-+]?[\d,.]+%?|-)$/.test(s) ? "'" + s : s;
export function toCsv(rows: (string | number)[][]) { return '\ufeff' + rows.map(r => r.map(c => { const s = csvSafe(String(c ?? '')); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n'); }
export function downloadText(name: string, text: string, mime = 'text/plain;charset=utf-8') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0); }
export function readJsonFile(file: File): Promise<unknown> { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => { try { res(JSON.parse(String(r.result))); } catch (e) { rej(e); } }; r.onerror = rej; r.readAsText(file, 'utf-8'); }); }
export const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

/* ---------- v2 2단계: 신고 준비(/vat/prepare/) — 기간·칸·신고 기록 ---------- */
export type PeriodKey = string; // '2026-1P' 제1기 예정 · '2026-1F' 제1기 확정 · '2026-2P' · '2026-2F'
export function periodInfo(key: PeriodKey) {
  const y = Number(key.slice(0, 4)); const half = Number(key[5]) as 1 | 2; const kind = key[6] as 'P' | 'F';
  const mm = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => `${y}-${String(a + i).padStart(2, '0')}`);
  const own = kind === 'P' ? (half === 1 ? mm(1, 3) : mm(7, 9)) : (half === 1 ? mm(4, 6) : mm(10, 12));
  const prelim = kind === 'F' ? (half === 1 ? mm(1, 3) : mm(7, 9)) : [];
  const full = half === 1 ? mm(1, 6) : mm(7, 12);
  const due = kind === 'P' ? (half === 1 ? `${y}-04-25` : `${y}-10-25`) : (half === 1 ? `${y}-07-25` : `${y + 1}-01-25`);
  return { y, half, kind, own, prelim, full, due, name: `${y}년 제${half}기 ${kind === 'P' ? '예정' : '확정'}신고`, prelimKey: kind === 'F' ? `${y}-${half}P` : null };
}
export const periodKeyOf = (month: string): PeriodKey => { const y = month.slice(0, 4); const m = Number(month.slice(5, 7)); return `${y}-${m <= 3 ? '1P' : m <= 6 ? '1F' : m <= 9 ? '2P' : '2F'}`; };
/** 일반과세자 부가가치세 신고서(시행규칙 별지 제21호서식, 2026-04-01 시행 판에서 확인) 칸 */
export const CELLS: { no: string; name: string; group: string }[] = [
  { no: '1', name: '과세 — 세금계산서 발급분', group: '매출' }, { no: '3', name: '과세 — 신용카드·현금영수증 발행분', group: '매출' }, { no: '4', name: '과세 — 기타(정규영수증 외 매출분, 간주임대료 포함)', group: '매출' },
  { no: '10', name: '세금계산서 수취분 — 일반매입', group: '매입' }, { no: '12', name: '세금계산서 수취분 — 고정자산매입', group: '매입' }, { no: '13', name: '예정신고 누락분', group: '매입' },
  { no: '44', name: '그 밖의 공제매입세액 — 신용카드매출전표등 수령명세서 제출분 일반매입', group: '매입(15)' }, { no: '45', name: '그 밖의 공제매입세액 — 신용카드매출전표등 수령명세서 제출분 고정자산매입', group: '매입(15)' },
  { no: '53', name: '공제받지 못할 매입세액', group: '불공제(17)' }, { no: '54', name: '공통매입세액 중 면세사업등 해당 세액', group: '불공제(17)' }];
export type Filing = { v: 1; org: string; period: PeriodKey; saved: string; cells: Record<string, { amt: number; tax: number }>; row_ids: string[];
  groups: { key: string; name: string; taxable: number; exempt: number; ratio: number; common_tax: number; nondeduct: number; skipped?: string; basis?: string; oneoff?: number;
    /** 본청·행정 공통(세무회계법인 2차 1번): 행정 일과 함께 쓴 지출은 공급가액 비율을 못 쓰므로 따로 — 기준(매입가액·예정공급가액·예정사용면적)·면세등 몫·전체·비율·불공제 */
    admin_tax?: number; admin_basis?: string; admin_ex?: number; admin_tot?: number; admin_ratio?: number; admin_nondeduct?: number }[];
  assets: { id: string; facility: string; desc: string; period: PeriodKey; tax: number; kind: 'building' | 'other'; common: boolean; ratio0: number; group: string }[];
  sales: Record<string, { c1: number; c3: number; c4: number; dep?: number; days?: number; rate?: number; deem?: number }>;
  /** 등록 단위(사업장)별 신고서 값 — 사업장별 등록이면 등록번호마다 신고서 한 장(세무사 평가 3차) */
  units?: { key: string; name: string; cells: Record<string, { amt: number; tax: number }>; supply: number; pay: number }[] };
/** 직전 과세기간(확정 기준) 열쇠 — 예정고지 판단(법 제48조 제3항·영 제90조 제4항: 직전 과세기간 공급가액 합계 1억5천만 원 미만 법인은 예정고지) */
export const prevPeriodKey = (k: PeriodKey): PeriodKey => { const y = Number(k.slice(0, 4)); const half = Number(k[5]); return half === 1 ? `${y - 1}-2F` : `${y}-1F`; };
export const PRELIM_NOTICE_LIMIT = 150_000_000;
export const FILINGS_KEY = 'vat-filings-v1';
export const getFilings = (): Record<PeriodKey, Filing> => lsGet<Record<PeriodKey, Filing>>(FILINGS_KEY) ?? {};
export const saveFiling = (f: Filing) => { const a = getFilings(); a[f.period] = f; lsSet(FILINGS_KEY, a); markSaved('filings'); };
/** 과세사업 전환 매입세액(시행령 제85조): 면세사업용으로 불공제됐던 감가상각자산을 과세사업에 쓰기 시작하면 불공제 매입세액 × (1 − 체감률(건물 5%·그 밖 25%) × 경과 과세기간 수)를 전환한 과세기간 확정신고에 공제. 공통으로 쓰면 × 그 과세기간 과세공급가액 비율(5% 미만이면 없음, 제2항). 취득이 과세기간 개시일 뒤면 개시일 취득으로 봄(제6항) */
export function convertCredit(tax: number, kind: 'building' | 'other', acquired: PeriodKey, convertTo: PeriodKey, taxableRatio = 1) { const hi = (k: PeriodKey) => Number(k.slice(0, 4)) * 2 + (Number(k[5]) - 1); const n = Math.max(0, hi(convertTo) - hi(acquired)); const remain = Math.max(0, 1 - (kind === 'building' ? 0.05 : 0.25) * n); const ratio = taxableRatio < 0.05 ? 0 : taxableRatio; return { n, remain, credit: Math.floor(tax * remain * ratio) }; }
/** 간주임대료 공급가액(시행령 제65조 제1항): 보증금 × 과세대상 기간 일수 × 이자율 ÷ 365(윤년 366). 이자율은 기획재정부령 정기예금 이자율 — 사용자가 넣는다 */
export const deemedRent = (deposit: number, days: number, rate: number, year: number) => Math.floor(deposit * days * rate / ((year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365));

/* ---------- v2 3단계: 표 붙여넣기(엑셀·홈택스·카드 명세) · zip(라이브러리 없음) ---------- */
/** TSV/CSV 글자 → 행렬. 앞 5줄 안에 탭이 있으면 탭, 없으면 쉼표. 따옴표로 싼 칸은 줄바꿈도 품는다 — 홈택스 사업용신용카드 엑셀의 머리글 '가맹점(줄바꿈)사업자번호'·'공제여부(줄바꿈)결정'을 엑셀에서 복사하면 "…" 로 싸여 온다(2026-11-03 실제 배치로 시험). 빈 줄은 뺀다 */
export function parseTable(text: string): string[][] {
  const t = text.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, ''); if (!t.trim()) return [];
  const delim = t.split('\n').slice(0, 5).some(l => l.includes('\t')) ? '\t' : ',';
  const rows: string[][] = []; let row: string[] = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) { const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"' && cur === '') q = true;
    else if (ch === delim) { row.push(cur.trim()); cur = ''; }
    else if (ch === '\n') { row.push(cur.trim()); if (row.some(c => c)) rows.push(row); row = []; cur = ''; }
    else cur += ch; }
  row.push(cur.trim()); if (row.some(c => c)) rows.push(row);
  return rows;
}
/** 날짜 칸 → 'YYYY-MM-DD'. 2026-10-01·2026.10.01·20261001·'20261001.0' 과 엑셀 날짜 일련번호(46023 = 2026-01-02, xls 원값)도 읽는다. 못 읽으면 '' */
export function parseDateCell(v: string): string { const s = (v ?? '').trim(); const m = s.match(/(\d{4})[.\-/]?(\d{2})[.\-/]?(\d{2})/); if (m) return +m[1] >= 1990 && +m[1] <= 2099 && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31 ? `${m[1]}-${m[2]}-${m[3]}` : '';   /* '00015433'(지급명령번호 같은 번호)이 0001-54-33 으로 읽혀 과세기간 '1-2'가 생기고 화면이 멈추던 것(2026-12-07 수성구 e호조 텍스트 — 칸이 하나 밀린 줄) */ const n = s.match(/^(\d{5})(?:\.0+)?$/); if (n) { const d = new Date(Date.UTC(1899, 11, 30) + Number(n[1]) * 86400000); return d.toISOString().slice(0, 10); } return ''; }
/** 머리글 낱말로 열 짐작(홈택스 전자세금계산서 목록·카드사 이용내역·엑셀 장부 공통) */
/** 머리글 낱말로 열 짐작(홈택스 전자세금계산서 목록·사업용신용카드 매입내역·카드사 이용내역·엑셀 장부 공통). `pri` 가 있으면 그 낱말이 든 열을 먼저 찾고, 없을 때 `re` 로 찾는다 — 홈택스 매입 목록은 '비고'(19열)가 '품목명'(22열)보다 앞이라 품목이 비고로 잡히던 것(2026-11-03 실제 홈택스 엑셀 배치로 시험) */
export const COL_GUESS: { key: string; name: string; re: RegExp; pri?: RegExp }[] = [
  { key: 'date', name: '날짜', re: /작성일|거래일|발급일|승인일|이용일|일자|날짜|date/i },
  { key: 'apno', name: '승인번호(전자세금계산서)', re: /승인번호|전자세금계산서일련번호|세금계산서일련번호|^일련번호$/ },   // 앞 8자리 = 작성일자 — 과세기간은 작성일자로(세무서 담당 관점 검토 2026-11-24: 지출일 기준이면 12월 발급·1월 지급 건이 엇갈림)
  { key: 'desc', name: '내용(품목)', re: /품목|내용|적요|품명|비고|메모|사용처/, pri: /품목명|품명|^내용$|적요/ },
  { key: 'remark', name: '비고(조달 사업명)', re: /^비고$/ },   // 홈택스 전자세금계산서 목록의 '비고' — 조달청 관급자재 세금계산서는 품목명이 '인조잔디'·'스포츠조명기구'뿐이고 어느 공사의 자재인지는 비고에만 있다(2026-12-14 수성구 분기 매입 목록)
  { key: 'kind', name: '분류·증빙구분(세금계산서·계산서)', re: /전자세금계산서분류|^분류$|계산서분류|증빙구분|증빙종류|증빙유형|^증빙$/ },   // e호조 지출의 '증빙구분'도 — 계산서(면세)·세금계산서(부가세)로 면세 공급에 부가세가 붙었는지 가름(2026-12-06)   // 홈택스 목록의 '계산서'(면세) 행은 매입세액이 없다
  { key: 'deduct', name: '공제여부(홈택스 카드)', re: /공제여부|부가세공제|공제구분/ },   // 사업용신용카드 매입내역의 '공제여부 결정'(공제/불공제) — 간이·면세 공급자는 당연불공제
  { key: 'mok', name: '통계목(e호조)', re: /^통계목$|통계목명|^편성목$/ },   // 감사 지적 점검에서 보조금·위탁 지급 가르기(2026-12-06)
  { key: 'payee_reg', name: '공급받는자 등록번호', re: /공급받는자.*등록번호|공급받는자등록|매입자.*등록번호/ },
  { key: 'supplier_reg', name: '공급자 등록번호', re: /^(?!.*공급받는자)(?!.*매입자).*(공급자.*등록번호|공급자등록|사업자등록번호|사업자번호|등록번호)/ },   // 등록번호 열은 상호보다 먼저 — '공급자등록번호' 가 상호로 잡히지 않게(2026-10-27 경정청구 집계 비교 오류)
  { key: 'supplier', name: '공급자(상호·가맹점)', re: /^(?!.*번호)(?!.*등록)(?!.*대표자)(?!.*공급받는자).*(공급자상호|공급자|상호|가맹점|거래처|판매자|업체|영수인|지급처|수령인)/ },   // 영수인·지급처: 지자체 지출 내역(재정 포털·e호조)   // 홈택스 목록의 '공급자대표자명'·'공급받는자상호'는 뺌
  { key: 'biz', name: '사업명(세부사업·예산과목)', re: /세부사업|단위사업|사업명|사업코드|예산과목|과목|사업$/ },   // 세출 사업 → 시설 자동 귀속(세무회계법인 관점 3번)
  { key: 'dept', name: '부서(실·과·팀)', re: /부서|실과|담당과|^과$|^팀$|소속/ },
  { key: 'amt', name: '공급가액', re: /공급가액|공급가|과세금액|순금액/ },
  { key: 'tax', name: '세액(부가세)', re: /세액|부가세|부가가치세|vat/i },
  { key: 'jno', name: '지급명령번호(e호조)', re: /^지급명령번호$|^지출결의번호$|^결의번호$/ },   // 같은 날·같은 적요로 따로 치른 지출을 겹침으로 빼지 않게(2026-12-15)
  { key: 'total', name: '합계(부가세 포함)', re: /합계금액|합계|총액|총금액|승인금액|결제금액|이용금액|지출액|지급액|지급금액/ }];   // 지출액·지급액: 지자체 지출 내역(세액 칸이 없어 ÷1.1)
export function guessColumns(header: string[]) { const m: Record<string, number> = {}; const taken = () => Object.values(m); for (const g of COL_GUESS) { let i = g.pri ? header.findIndex((h, j) => !taken().includes(j) && g.pri!.test(h.replace(/\s/g, ''))) : -1; if (i < 0) i = header.findIndex((h, j) => !taken().includes(j) && g.re.test(h.replace(/\s/g, ''))); if (i >= 0) m[g.key] = i; } return m; }
/** 붙여넣은 행렬에서 머리글 줄을 찾는다 — 홈택스 엑셀은 1~3행이 제목·조회기간이고 4행이 머리글(시트 전체를 복사해 붙여넣는 담당자가 많다). 앞 20행 가운데 열 짐작이 가장 많이 맞는 줄(2개 이상)을 머리글로 보고, 그 윗줄이 '공급자'·'공급받는자' 같은 묶음 머리(2단 머리글, 병합 칸은 앞 값이 이어짐)면 합쳐 '공급자등록번호'·'공급받는자상호'처럼 만든다. 머리글이 없으면 i = -1 */
export function findHeader(grid: string[][]): { i: number; header: string[]; map: Record<string, number> } {
  let best = { i: -1, header: [] as string[], map: {} as Record<string, number>, n: 0 };
  for (let i = 0; i < Math.min(grid.length, 20); i++) { const row = grid[i]; const m = guessColumns(row); const n = Object.keys(m).length; if (n > best.n) best = { i, header: row, map: m, n }; }
  if (best.n < 2) return { i: -1, header: [], map: {} };
  if (best.i > 0) { const above = grid[best.i - 1]; const group = /공급자|공급받는자|매입자|매출자|가맹점/; if (above.some(c => group.test(c.replace(/\s/g, ''))) && above.filter(c => c.trim()).length < best.header.filter(c => c.trim()).length) { let last = ''; const sub = /등록번호|사업자번호|종사업장|상호|대표자|주소|이메일|성명|법인명/; const merged = best.header.map((h, j) => { const a = (above[j] ?? '').trim(); if (a) last = a; const t = h.trim(); if (!t) return a && !group.test(a.replace(/\s/g, '')) ? a : h;   // 세로로 병합된 칸(작성일자 등)은 윗줄 값
        return group.test(last.replace(/\s/g, '')) && sub.test(t) && !t.includes(last) ? last + t : h; }); const m2 = guessColumns(merged); if (Object.keys(m2).length >= best.n) return { i: best.i, header: merged.map(h => h.replace(/\s*\n\s*/g, ' ')), map: m2 }; } }
  /* 묶음 머리가 위에 있고 세부 이름(등록번호·상호…)이 그 아래 줄인 2단(세로 병합: 작성일자 같은 일반 열은 윗줄에만 값) — 아랫줄을 합쳐 머리글로 삼고 자료는 그다음 줄부터 */
  const below = grid[best.i + 1]; const group2 = /공급자|공급받는자|매입자|매출자|가맹점/, sub2 = /^(등록번호|사업자등록번호|사업자번호|종사업장번호|상호|대표자명|주소|이메일\d?|성명|법인명)$/;
  if (below && best.header.some(c => group2.test(c.replace(/\s/g, ''))) && below.some(c => c.trim()) && below.every(c => !c.trim() || sub2.test(c.trim()))) { let last = ''; const merged = best.header.map((h, j) => { const a = h.trim(); if (a) last = a; const b = (below[j] ?? '').trim(); return b ? (group2.test(last.replace(/\s/g, '')) ? last + b : b) : h; }); const m2 = guessColumns(merged); if (Object.keys(m2).length > best.n) return { i: best.i + 1, header: merged.map(h => h.replace(/\s*\n\s*/g, ' ')), map: m2 }; }
  return { i: best.i, header: best.header.map(h => h.replace(/\s*\n\s*/g, ' ')), map: best.map };
}
export const WHAT_GUESS: { re: RegExp; key: string }[] = [
  { re: /전기|한전|한국전력|가스|도시가스|통신|KT|SKT|LGU|인터넷|전화|수도|상하수도/i, key: 'utility' }, { re: /수도요금|상수도|도서|교육|진료/, key: 'water' }, { re: /감정평가|측량|보상/, key: 'land' }, { re: /청소|경비|용역|인쇄|홍보|방역|소독|위탁|수수료|검토|심의|인증|감리|설계/, key: 'service' },   /* 수수료·검토·평가… 를 '토지|부지|조성'보다 먼저 — 조성 사업 이름이 든 설계안전성검토 수수료가 토지(불공제)로 읽히던 것(2026-12-08 2022년 제2기 예정 재검토). 토지 감정평가·지적측량 수수료는 예시 설정의 split 으로 토지 취득 시설에 따로 붙는다 */
  /* '정비'는 차량 말이 함께 있을 때만 승용차 쪽 — 시설물·설비·환경 정비가 '정비' 한 글자로 승용차 유지비(불공제)로 읽히던 것(2026-12-08 2026년 제1기 확정 재검토) */
  { re: /(차량|관용차|자동차|승용)[^\n]*(정비|수리|점검)|(정비|수리)[^\n]*(차량|관용차|자동차)/, key: 'car_pass' },
  { re: /수선|공사|보수|교체|도장|방수|설치|정비/, key: 'repair' }, { re: /비품|장비|소모품|사무용품|물품|구입|구매/, key: 'equip' }, { re: /주유|유류|휘발유|경유|세차|타이어|렌트|리스료|리스\s*차|차량[^\n]*리스/, key: 'car_pass' },   /* '리스'만 쓰면 크리스마스·팰리스·바리스타가 승용차로 읽힘 */
  { re: /식대|회식|다과|간식|커피|음료|식사/, key: 'staff' }, { re: /선물|기념품|화환|경조|접대/, key: 'guest' }, { re: /보험/, key: 'insurance' }, { re: /토지|부지|조성/, key: 'land' }];
/** 세부사업 유형 — rules.yml biz_types 를 위에서부터 맞춰 처음 맞는 하나(없으면 undefined). 판정이 아니라 '먼저 볼 사업' 묶음 */
const BT_CACHE = new WeakMap<object, { key: string; name: string; hint: string; low: boolean; rx: RegExp }[]>();
export function bizType(D: Data, name: string) { const L = D.rules.biz_types; if (!L?.length) return undefined; let c = BT_CACHE.get(L); if (!c) { c = L.map(t => ({ key: t.key, name: t.name, hint: t.hint, low: !!t.low, rx: new RegExp(t.re) })); BT_CACHE.set(L, c); } return c.find(t => t.rx.test(name)); }
/** 표 정렬 순서 — 0 공제 가능성이 있는 유형 / 1 대부분 공제 없는 유형(도로·직영 주차장·상인회 보조) / 2 유형 없음 */
export const bizTypeRank = (t: { low: boolean } | undefined) => !t ? 2 : t.low ? 1 : 0;
export const bizTypeBadge = (t: { name: string; hint: string } | undefined) => t ? `<span class="vbadge" title="${esc(t.hint)}">${esc(t.name)}</span>` : '<span class="note">—</span>';
export const bizTypeSel = (D: Data, cur: string, attr: string) => `<select ${attr} aria-label="유형으로 거르기"><option value="">유형: 전체(공제 가능성 있는 유형 먼저)</option><option value="typed" ${cur === 'typed' ? 'selected' : ''}>유형 있는 사업만</option>${(D.rules.biz_types ?? []).map(t => `<option value="${esc(t.key)}" ${cur === t.key ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}<option value="none" ${cur === 'none' ? 'selected' : ''}>유형 없음</option></select>`;
/** 공사 갈래(rules.yml works) — 휴양림처럼 과세(숙박)·면세(입장)가 한 시설에 섞인 곳의 공사를 다섯 가지로 가른다. 판정은 judge 그대로, 귀속(use)·종류(kind)만 바꾼다 */
export type CwKey = 'c_tax' | 'c_shared' | 'c_exempt' | 'c_land' | 'c_road';
export const CW_KEYS: CwKey[] = ['c_tax', 'c_shared', 'c_exempt', 'c_land', 'c_road'];
export const isCw = (k: string | undefined): k is CwKey => !!k && (CW_KEYS as string[]).includes(k);
/** 사업명·품목 글자로 짐작하는 것은 도로·토목 둘뿐 — 나머지 셋은 어느 동을 짓는지 사람이 안다 */
/* 건물 본공사(건축·건립·신축·증축·리모델링·기계 설비)는 계약명에 '토목'이 함께 적혀도(예: '○○센터 건립공사(건축, 토목, 조경, 기계)') 부지 토목으로 보지 않는다 — 2026-11-05 달성군 테크노스포츠센터·교육문화복지센터 건립 본공사가 빠지던 것 */
const BUILD_RX = /건축|건립|신축|증축|개축|리모델링|기계|설비|전기|소방|통신/;
/* 신축·조성을 위한 기존 건축물·구조물 철거(철거·해체 공사와 그 감리·석면 해체·철거 폐기물)와 조성공사의 임목·건설 폐기물 처리 = 불공제(건축물이 있는 토지를 취득해 헐면 토지의 자본적 지출 — 재소비-208·집행기준 39-80-1 ① 제1호, 토지만 쓰면 시행령 제80조 제2호; 공제는 과세사업에 쓰던 자기 건물을 헐고 신축하는 경우뿐 — 같은 집행기준 ② 제5호) —
   공사 내역서 공종 분류(vat_works ④)와 같은 기준을 따로 계약한 세금계산서에도(2026-12-13 분기 서류 다섯 번째 검토: 내역서의 철거 줄은 뺐는데 따로 낸 철거·석면 해체·해체 감리·조성공사 폐기물 세금계산서는 시설 과세 몫으로 들어가 있었음). 건물 안 수선·교체의 철거는 건물 공사라 제외 */
export const DEMO_RX = /(?:철거|해체)\s*(?:공사|감리|용역)|석면\s*(?:해체|처리)|비산\s*농도|철거[^,]*폐기물|임목\s*폐기물|벌목|벌개|조성\s*공사[^,]*폐기물/;
const DEMO_NOT = /냉난방|에어컨|현수막|간판|가구|칸막이|내부|실내|리모델링|개보수|보수|수선|교체|부스/;
export const isDemo = (s: string) => DEMO_RX.test(s) && !DEMO_NOT.test(s);
/* 토지 조사(매장문화재 조사·감정평가·지적·경계 측량) = 토지 관련(시행령 제80조) — 같은 검토에서 조성공사 문화재 참관조사 용역이 시설 과세 몫으로 들어가 있었음 */
export const LANDSURV_RX = /문화재[^,]{0,8}조사|감정\s*평가|지적\s*측량|경계\s*측량|분할\s*측량/;
export const guessCw = (s: string): CwKey | undefined => isDemo(s) || LANDSURV_RX.test(s) ? 'c_land' : /도로|진입로|인도\s*(설치|정비|개설)|보도\s*(설치|정비)|교량|확\s*포장/.test(s) && !/건립|신축|증축/.test(s) ? 'c_road' : /부지\s*조성|택지\s*조성|형질\s*변경|절토|성토|정지\s*작업|매립/.test(s) && !BUILD_RX.test(s) ? 'c_land' : undefined;   /* 맨 '토목'은 빼다 — '체육공원 축구장 개보수 토목공사'는 시설 공사이지 토지 조성(시행령 제80조)이 아니다 */
/** 공사 갈래가 정해졌을 때의 공제 비율 — 0(면세 전용·토목·공공 도로) / 1(과세 전용) / 1 − 면세비율(같이 쓰는 시설) / null(못 셈). base 는 갈래가 없을 때의 비율 */
export function cwRate(cw: CwKey | undefined, base: number | null, er: number | null, facStatus?: string): number | null {
  if (!cw) return base;
  if (cw === 'c_exempt' || cw === 'c_land' || cw === 'c_road') return 0;
  if (cw === 'c_shared') return er === null ? null : 1 - er / 100;
  return facStatus === 'exempt' || facStatus === 'own' || facStatus === 'agency' ? 0 : facStatus ? 1 : base;
}
export const cwSel = (D: Data, cur: string | undefined, attr: string, guessed?: string) => `<select ${attr} aria-label="공사라면"><option value="">${guessed && isCw(guessed) ? `(짐작: ${esc(D.rules.works?.options.find(o => o.key === guessed)?.short ?? '')})` : '(공사라면 고르기)'}</option><option value="no" ${cur === 'no' ? 'selected' : ''}>공사 아님</option>${(D.rules.works?.options ?? []).map(o => `<option value="${o.key}" title="${esc(o.name)}" ${cur === o.key ? 'selected' : ''}>${esc(o.short)}</option>`).join('')}</select>`;
export const guessWhat = (s: string) => { for (const g of WHAT_GUESS) if (g.re.test(s)) return g.key; return 'other'; };
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const enc = new TextEncoder(), dec = new TextDecoder();
/** 저장 전용(압축 없음) zip — 파일 이름은 UTF-8 */
export function zipStore(files: { name: string; data: string | Uint8Array }[]): Blob {
  const parts: Uint8Array[] = []; const cd: Uint8Array[] = []; let off = 0; const now = new Date();
  const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff, dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;
  const u16 = (v: number) => [v & 0xff, (v >> 8) & 0xff], u32 = (v: number) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff];
  for (const f of files) {
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data; const name = enc.encode(f.name); const crc = crc32(data);
    const lh = new Uint8Array([...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(dosTime), ...u16(dosDate), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...name]);
    cd.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(dosTime), ...u16(dosDate), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off), ...name]));
    parts.push(lh, data); off += lh.length + data.length;
  }
  const cdSize = cd.reduce((s, c) => s + c.length, 0);
  const eocd = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(off), ...u16(0)]);
  return new Blob([...parts, ...cd, eocd] as BlobPart[], { type: 'application/zip' });
}
/** zip 풀기 — 저장(0)과 deflate(8, DecompressionStream) */
export async function unzip(buf: ArrayBuffer): Promise<{ name: string; data: Uint8Array }[]> {
  const b = new Uint8Array(buf); const dv = new DataView(buf); let e = b.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('zip 아님');
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out: { name: string; data: Uint8Array }[] = [];
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break; const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nl)); const lnl = dv.getUint16(lo + 26, true), lxl = dv.getUint16(lo + 28, true); const start = lo + 30 + lnl + lxl; let data = b.slice(start, start + csize);
    if (method === 8) { const ds = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')); data = new Uint8Array(await new Response(ds).arrayBuffer()); }
    if (!name.endsWith('/')) out.push({ name, data }); p += 46 + nl + xl + cl;
  }
  return out;
}
export const utf8 = (d: Uint8Array) => dec.decode(d);
export function downloadBlob(name: string, blob: Blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0); }
export const setAllLedgers = (a: Record<string, LedgerRow[]>) => { lsSet(LEDGER_KEY, a); markSaved('ledger'); };
export const setFilings = (a: Record<PeriodKey, Filing>) => { lsSet(FILINGS_KEY, a); markSaved('filings'); };

/* ── 세무회계법인 관점 검토(2026-10-27) 도우미 ── */
/** 조기환급 일정(법 제59조 제2항 제2호·시행령 제107조 제4항): 공사 기간을 매월 또는 매 2월 조기환급기간으로 끊고, 기간 끝 +25일 신고기한, 신고기한 +15일 환급 기한. 예정·확정신고기간 경계는 넘기지 않는다 */
export function earlyRefundSchedule(startMonth: string, endMonth: string, every: 1 | 2, D?: Data | null) {
  const fw = D?.rules.build?.refund_days.file_within ?? 25, rw = D?.rules.build?.refund_days.refund_within ?? 15;
  const toN = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1; const toM = (n: number) => `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`;
  const a = toN(startMonth), b = toN(endMonth); const out: { from: string; to: string; fileDue: string; refundBy: string; quarterDue: string }[] = []; if (!(a <= b) || b - a > 60) return out;
  let i = a; while (i <= b) { const q = Math.floor((i % 12) / 3); const qEnd = Math.floor(i / 12) * 12 + q * 3 + 2; let j = Math.min(i + every - 1, b, qEnd);
    const last = new Date(Math.floor(j / 12), j % 12 + 1, 0); const fileDue = new Date(last.getFullYear(), last.getMonth(), last.getDate() + fw); const refundBy = new Date(fileDue.getFullYear(), fileDue.getMonth(), fileDue.getDate() + rw);
    const qd = new Date(Math.floor(qEnd / 12), qEnd % 12 + 1, 25);
    out.push({ from: toM(i), to: toM(j), fileDue: ymd(fileDue), refundBy: ymd(refundBy), quarterDue: ymd(qd) }); i = j + 1; }
  return out;
}
export type PersuadeQ = { id: string; step: number; files: string; q: string; why: string; basis: string; evid: string; app: string; need: string; req: string; fallback: string; answer: string; kw?: string /* 세무서 보완 요청·거부 통지 문장과 맞출 낱말(정규식) — vat_reply */ };
export type Persuade = { verified: string; law_note: string; steps: string[]; grades: { g: 1 | 2 | 3 | 4; name: string; plain: string; how: string }[]; questions: PersuadeQ[]; requests: { key: string; dept: string; docs: string; why: string }[]; script: string[]; disclose_none: string };
/** 가산세 어림(국세기본법 제47조의2·제47조의3·제47조의4·제48조, 부정행위 아님): 과소(또는 무)신고 세액, 법정신고기한, 수정신고·납부일 → 신고 가산세(감면 뒤)·납부지연 가산세 */
export function penaltyCalc(D: Data | null, p: { tax: number; due: string; payDate: string; kind: 'under' | 'none' }) {
  const R = D?.rules.penalty; const rateFile = p.kind === 'none' ? (R?.no_report ?? 0.2) : (R?.under_report ?? 0.1); const daily = R?.late_pay_daily ?? 0.00022; const maxY = R?.late_pay_max_years ?? 5;
  const d0 = new Date(p.due), d1 = new Date(p.payDate); const days = Math.max(0, Math.min(Math.round((d1.getTime() - d0.getTime()) / 86400000) - 1, maxY * 365));   // 법정납부기한 다음 날부터 납부일 전날까지(제47조의4 제1항 제1호)
  const months = (d1.getFullYear() - d0.getFullYear()) * 12 + (d1.getMonth() - d0.getMonth()) - (d1.getDate() <= d0.getDate() ? 1 : 0) + 1;   // 경과 개월(이하 기준)
  const relief = (p.kind === 'none' ? R?.late_file_relief : R?.amend_relief) ?? []; const rl = relief.find(r => months <= r.months)?.rate ?? 0;
  const file = Math.floor(p.tax * rateFile); const fileAfter = file - Math.floor(file * rl); const old = R?.late_pay_daily_old; let oldDays = 0; if (old && days > 0) { const first = new Date(d0.getTime() + 86400000), cut = new Date(old.until); if (first <= cut) oldDays = Math.min(days, Math.round((cut.getTime() - first.getTime()) / 86400000) + 1); }   /* 2022-02-14 까지의 날은 10만분의 25(대통령령 제32424호 부칙 제6조) */
  const late = oldDays ? Math.floor(p.tax * (days - oldDays) * daily + p.tax * oldDays * (old?.rate ?? daily)) : Math.floor(p.tax * days * daily);   // 감면액을 먼저 자르고 뺀다(1 − 0.9 의 부동소수 오차로 1원이 어긋나던 것)
  return { days, months, rateFile, file, relief: rl, fileAfter, late, total: fileAfter + late };
}

/** 유권해석·판례 목록 HTML(번호·제목·요지·출처) — 평가 없이 요지만. ids 가 없으면 빈 문자열 */
export function rulingsHtml(D: Data, ids: string[] | undefined, title = '근거 유권해석·판례'): string {
  const esc = (x: string) => x.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
  const list = (ids ?? []).map(id => (D.rulings ?? []).find(r => r.id === id)).filter((r): r is Ruling => !!r);
  if (!list.length) return '';
  return `<details class="vat-more rulings"><summary><strong>${esc(title)}</strong> ${list.length}건 — 번호·요지만, 원문은 국세법령정보시스템·조세심판원·대법원에서 번호로</summary><ul class="meta-list">${list.map(r => `<li><span class="vbadge">${esc(r.kind)}</span> <strong>${esc(r.no)}</strong> ${esc(r.title)}${r.verify ? ' <span class="verdict check">원문 확인 필요</span>' : ''}<br/><span class="note">${esc(r.gist)}${r.note ? ' — ' + esc(r.note) : ''}${r.src ? ` <em>(${esc(r.src)}${r.url ? `, <a href="${esc(r.url)}" target="_blank" rel="noopener">읽은 곳</a>` : ''})</em>` : ''}</span>${r.text ? `<details class="vat-more ruling-src"><summary>원문 보기 (${r.text.length.toLocaleString('ko-KR')}자)</summary><pre style="white-space:pre-wrap;font-size:var(--small);line-height:1.5;max-height:24rem;overflow:auto;border:1px solid var(--line-strong);padding:.75rem;border-radius:var(--radius)">${esc(r.text)}</pre></details>` : ''}</li>`).join('')}</ul></details>`;
}

/** 국세청 질의서 초안 글자(운영자 2026-10-28 '국세청 질의도 붙여'): {org}·{facilities}·{basis} 를 채우고 [ ] 는 기관이 채운다. 사람 이름·전화·금액 없음 */
export function inquiryText(D: Data, q: Inquiry, ctx: Record<string, string> = {}): string {
  const fill = (t: string) => t.replace(/\{(org|facilities|basis)\}/g, (_, k) => ctx[k] || ({ org: '[기관명]', facilities: '[과세 시설 목록]', basis: '[안분 기준: 매입가액 비율 / 예정사용면적 비율 가운데 기관이 고른 것]' } as Record<string, string>)[k]);
  const laws = q.laws.map(b => `${D.laws[b.law] ?? b.law} ${b.art}`).join(', ');
  const rl = (q.rulings ?? []).map(id => (D.rulings ?? []).find(r => r.id === id)).filter((r): r is Ruling => !!r);
  const L: string[] = [];
  L.push(`부가가치세 법령해석 질의서 (초안)`, ``, `제목: ${q.title}`, `질의 기관: ${fill('{org}')} (사업자등록번호: [          ])`, `보내는 길: ${q.channel}`, ``);
  L.push(`1. 사실관계`); q.facts.forEach((f, i) => L.push(`  ${i + 1}) ${fill(f)}`)); L.push(``);
  L.push(`2. 질의 내용`); q.questions.forEach((f, i) => L.push(`  ${i + 1}) ${fill(f)}`)); L.push(``);
  L.push(`3. 질의자 의견(쟁점을 보이는 두 읽기이며 기관의 입장이 아님)`); q.views.forEach(v => L.push(`  ${v.name}: ${fill(v.text)}`)); L.push(``);
  L.push(`4. 관련 법령: ${laws}`);
  if (rl.length) { L.push(`5. 참고한 유권해석·판례`); rl.forEach(r => L.push(`  - ${r.no} ${r.title}: ${r.gist}`)); }
  if (q.attach?.length) L.push(``, `붙임: ${q.attach.join(', ')}`);
  L.push(``, `※ 이 초안은 지자체 부가세 절감 점검기(${location.host}/vat/)가 만든 틀입니다. [ ] 안을 기관의 사실관계로 채우고, 담당 부서·연락처는 제출 때 적습니다. 답변을 받으면 그 번호·날짜를 기관 설정의 '확인 결과·근거'에 남깁니다.`);
  return L.join('\n');
}
/** 질의서 펼침 상자 — 복사·txt 내려받기 단추. 만든 뒤 wireInquiry(상자 부모) 를 불러야 단추가 움직인다 */
export function inquiryHtml(D: Data, q: Inquiry, ctx: Record<string, string> = {}, open = false): string {
  const esc2 = (x: string) => x.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
  const txt = inquiryText(D, q, ctx);
  return `<details class="vat-more inquiry" data-inq="${esc2(q.key)}" ${open ? 'open' : ''}><summary><strong>국세청 질의서 초안</strong> — ${esc2(q.title)}</summary><p class="note">[ ] 안을 기관의 사실관계로 채워 보냅니다. ${esc2(q.channel)}</p><pre class="inq-text" style="white-space:pre-wrap;font-size:var(--small);line-height:1.5;max-height:28rem;overflow:auto;border:1px solid var(--line-strong);padding:.75rem;border-radius:var(--radius)">${esc2(txt)}</pre><div class="actions"><button type="button" class="btn secondary" data-inq-copy>글자 복사</button><button type="button" class="btn secondary" data-inq-dl>txt 내려받기</button></div></details>`;
}
export function wireInquiry(root: ParentNode) {
  root.querySelectorAll<HTMLElement>('details.inquiry').forEach(d => {
    const pre = d.querySelector('pre.inq-text')!; const key = d.dataset.inq ?? 'inquiry';
    d.querySelector('[data-inq-copy]')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(pre.textContent ?? ''); } catch { /* */ } });
    d.querySelector('[data-inq-dl]')?.addEventListener('click', () => downloadText(`부가세_질의서_초안_${key}.txt`, pre.textContent ?? ''));
  });
}

/* ── 공무원 UX 재설계(2026-10-28, docs/design/vat-ux-spec.md) 공용 UI 도우미 — 규칙·계산과 무관 ── */
/** 처리할 것 집계(대시보드·문맥 바·신고 준비 요약이 같은 식으로): 빨강·노랑 미처리 + 근거 없는 전용 지출 */
/** 설정 완성도(2차 UX 마찰 1·10, 2026-11-03): 운영 방식 '확인 필요'·등록번호 없음(사업장별)·담당 부서 없음 — 비어 있으면 대시보드 1차 행동이 '설정 마저 채우기' */
export type AuditCase = { id: string; kind: string; org: string; date: string; title: string; facts: string; amount?: string; keys: string[]; mistakes?: string[]; src: string; url?: string; verify?: boolean };
export type OrgNo = { key?: string; name: string; aliases?: string[]; bizno: string; src: string; verify?: boolean; code?: string };
const normOrgName = (x: string) => { const y = x.replace(/\s/g, '').replace(/^대구광역시/, '').replace(/^대구/, '').replace(/청$/, ''); return y === '' || y === '시' ? '대구본청' : y; };   // '대구광역시'·'대구시청'은 본청(떼고 나면 빈 글자라 못 찾던 것)
/** 기관 이름으로 공개 자료의 사업자등록번호 찾기 — 이름·별칭을 띄어쓰기·'대구광역시'·'청' 을 떼고 견준다 */
export function findOrgNo(D: Data | null, name: string): OrgNo | undefined { if (!D?.orgs || !name.trim()) return undefined; const n = normOrgName(name); if (!n) return undefined; return D.orgs.find(o => [o.name, ...(o.aliases ?? [])].some(a => normOrgName(a) === n)); }
export const orgNoNote = (o: OrgNo) => `${o.src}${o.verify ? ' — 2차 자료라 홈택스 「사업자등록 상태조회」로 확인' : ''}`;
export function setupGaps(org: Org | null) { if (!org) return null; const pending = org.facilities.filter(f => f.run === 'unknown' && f.track !== false).length; const noreg = org.unit === 'site' ? org.facilities.filter(f => !f.reg_no && f.track !== false).length : (org.reg_no ? 0 : 1); const dept = !org.dept; return { pending, noreg, dept, total: pending + noreg + (dept ? 1 : 0) }; }
/** '지출 없음' 표시(마찰 3): 시설·달에 지출이 없었다고 담당자가 표시한 것 — 기록이 아니라 범위 표시. 처리할 것·대시보드의 '기록 없는 시설·달'에서 뺀다. 인수인계 zip 에 포함 */
export const NOLOG_KEY = 'vat-nolog-v1';
export const getNolog = (): Record<string, true> => lsGet<Record<string, true>>(NOLOG_KEY) ?? {};
export const setNolog = (m: Record<string, true>) => lsSet(NOLOG_KEY, m);
export const isNolog = (fid: string, month: string, m = getNolog()) => !!m[`${fid}:${month}`];
/** 이번 주 열쇠(월요일 날짜) — 대시보드 '이번 주 할 일' 체크 저장용 */
export function weekKey(d = new Date()) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const wd = (x.getDay() + 6) % 7; x.setDate(x.getDate() - wd); return ymd(x); }
export function openItems(rows = Object.values(allLedgers()).flat()) {
  const today = ymd(new Date());
  const red = rows.filter(r => r.v === 'no' && !r.done && r.payee === 'contractor'), yellow = rows.filter(r => r.v === 'check' && !r.done);
  const noEvid = rows.filter(r => r.v === 'ok' && r.use === 'this' && (!r.evid || r.evid === 'none') && r.tax > 0 && !r.done);
  const sum = (a: LedgerRow[]) => a.reduce((s, r) => s + r.tax, 0);
  return { red, yellow, noEvid, redTax: sum(red), yellowTax: sum(yellow), noEvidTax: sum(noEvid), expired: red.filter(r => r.fix_due && r.fix_due < today).length, total: red.length + yellow.length + noEvid.length };
}
/** 용어 사전 ? 단추(rules.yml glossary) — <button class="help" data-term=key>: 누르면 뒤에 <span class="pop" role="note"> 두 문장 + 조문. Esc·바깥 클릭·포커스 이탈로 닫힘 */
export const helpBtn = (D: Data | null, key: string, label?: string) => { const g = D?.glossary?.find(x => x.key === key); return g ? `<button type="button" class="help" data-term="${esc(key)}" aria-expanded="false" aria-label="${esc(label ?? g.term)} 설명">?</button>` : ''; };
/** 입력값 출처 ? 단추(rules.yml sources_help, 2차 UX 마찰 5): helpWire 가 data-text 로 띄운다 */
export const srcBtn = (D: Data | null, key: string) => { const h = D?.sources_help?.find(x => x.key === key); return h ? `<button type="button" class="help src" data-src="${esc(key)}" data-text="${esc(`어디서 가져오나 — ${h.name}\n${h.where}${h.note ? '\n※ ' + h.note : ''}`)}" aria-expanded="false" aria-label="${esc(h.name)} 어디서 가져오나">?</button>` : ''; };
export function helpWire(root: ParentNode, D: Data | null) {
  if (!D) return;
  const close = (b: HTMLButtonElement) => { b.setAttribute('aria-expanded', 'false'); b.nextElementSibling?.classList.contains('pop') && b.nextElementSibling.remove(); };
  const closeAll = () => root.querySelectorAll<HTMLButtonElement>('button.help[aria-expanded=true]').forEach(close);
  root.querySelectorAll<HTMLButtonElement>('button.help[data-term], button.help[data-text]').forEach(b => { if (b.dataset.wired) return; b.dataset.wired = '1';
    b.addEventListener('click', e => { e.stopPropagation(); const open = b.getAttribute('aria-expanded') === 'true'; closeAll(); if (open) return; const g = b.dataset.term ? D.glossary!.find(x => x.key === b.dataset.term) : undefined; if (!g && !b.dataset.text) return;
      const sp = document.createElement('span'); sp.className = 'pop'; sp.setAttribute('role', 'note'); sp.innerHTML = (g ? `<b>${esc(g.term)}</b> <span class="note">= ${esc(g.plain)}</span><br>${esc(g.text)}${g.basis?.length ? `<br><span class="note">${uniq(g.basis).map(x => lawLink(D, x)).join(' · ')}</span>` : ''}` : esc(b.dataset.text ?? '').replace(/\n/g, '<br>')) + ` <button type="button" class="link-btn pop-x" aria-label="설명 닫기">닫기</button>`;
      b.after(sp); b.setAttribute('aria-expanded', 'true'); sp.querySelector('.pop-x')!.addEventListener('click', () => { close(b); b.focus(); }); });
    b.addEventListener('keydown', e => { if (e.key === 'Escape') { close(b); } }); });
  if (!(root as HTMLElement & { __helpWired?: boolean }).__helpWired) { (root as HTMLElement & { __helpWired?: boolean }).__helpWired = true; document.addEventListener('click', e => { if (!(e.target as HTMLElement).closest('.pop, button.help')) closeAll(); }); document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAll(); }); }
}
/** 토스트(role=status) + 되돌리기 명령 스택 — 넣기·삭제·덮어쓰기 뒤 10초 안에 되돌림. 세션 안 최대 20개 */
const undoStack: { label: string; undo: () => void }[] = [];
let toastTimer = 0;
export function toast(msg: string, undo?: { label?: string; fn: () => void }, ms = 10000) {
  let t = document.getElementById('vat-toast'); if (!t) { t = document.createElement('div'); t.id = 'vat-toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t); }
  if (undo) { undoStack.push({ label: msg, undo: undo.fn }); if (undoStack.length > 20) undoStack.shift(); }
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? ` <button type="button" class="link-btn" data-undo>${esc(undo.label ?? '되돌리기')}</button>` : ''} <button type="button" class="link-btn" data-x aria-label="알림 닫기">닫기</button>`; t.hidden = false;
  t.querySelector('[data-undo]')?.addEventListener('click', () => { const u = undoStack.pop(); if (u) { try { u.undo(); } catch { /* */ } } t!.hidden = true; });
  t.querySelector('[data-x]')!.addEventListener('click', () => { t!.hidden = true; });
  window.clearTimeout(toastTimer); toastTimer = window.setTimeout(() => { t!.hidden = true; }, ms);
}
export function undoLast() { const u = undoStack.pop(); if (!u) return false; try { u.undo(); } catch { /* */ } toast(`되돌렸습니다: ${u.label}`); return true; }
/** 확인 대화상자(<dialog>, 스크린리더 포커스 유지) — 지우기·덮어쓰기 같은 되돌리기 어려운 동작 앞에서만. dialog 가 없으면 confirm */
export function vatConfirm(msg: string, ok = '계속', cancel = '취소'): Promise<boolean> {
  return new Promise(res => {
    if (typeof HTMLDialogElement === 'undefined') { res(window.confirm(msg)); return; }
    let d = document.getElementById('vat-dlg') as HTMLDialogElement | null; if (!d) { d = document.createElement('dialog'); d.id = 'vat-dlg'; d.className = 'vat-dlg'; document.body.appendChild(d); }
    d.innerHTML = `<form method="dialog"><p>${esc(msg)}</p><div class="actions"><button type="submit" class="btn" value="ok">${esc(ok)}</button><button type="submit" class="btn secondary" value="cancel" autofocus>${esc(cancel)}</button></div></form>`;
    d.onclose = () => res(d!.returnValue === 'ok'); d.showModal();
  });
}
/** 표 안 키보드 이동(스프레드시트 느낌, ARIA grid 아님): ↑↓ 같은 열의 위·아래 칸 입력으로, 체크 칸에서 Space 는 기본 토글 */
export function gridKeys(table: HTMLTableElement) {
  if (table.dataset.gridKeys) return; table.dataset.gridKeys = '1';
  table.addEventListener('keydown', e => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return; const el = e.target as HTMLElement; if (!/^(INPUT|SELECT|BUTTON)$/.test(el.tagName) || (el as HTMLInputElement).type === 'text' && e.altKey) return;
    if (el.tagName === 'SELECT' && !e.altKey) return;   // select 는 화살표로 값을 바꾸므로 Alt+화살표로 이동
    const td = el.closest('td,th'); const tr = td?.parentElement as HTMLTableRowElement | null; if (!td || !tr) return; const col = [...tr.children].indexOf(td);
    let nx = e.key === 'ArrowDown' ? tr.nextElementSibling : tr.previousElementSibling; while (nx && (nx as HTMLElement).hidden) nx = e.key === 'ArrowDown' ? nx.nextElementSibling : nx.previousElementSibling;
    const cell = nx?.children[col] as HTMLElement | undefined; const f = cell?.querySelector<HTMLElement>('input,select,button'); if (f) { e.preventDefault(); f.focus(); }
  });
}
export const reduceMotion = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
export const scrollTo = (el: Element | null | undefined) => el?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });

/** 3-1 공통매입세액 안분(새로 더한 세금계산서 몫)의 기준 — 시설마다 과세기간 공급가액 비율(시행령 제81조 제1항, pmode) 또는 사용 면적 비율(제4항).
 *  2026-12-15 분기별 검토(운영자 '분기별 자료가 정확한지 각 분기별로 검토해'): 과세기간 공급가액 비율로 나눈 시설까지 '사용 면적 비율: 제4항'으로 적던 것 */
export function ndBasis(nd: { nd: number; land?: number; free?: number; pm?: boolean }[]): { how: string; art: string } {
  const L = nd.filter(x => x.nd - (x.land ?? 0) - (x.free ?? 0) > 0); const p = L.some(x => x.pm), a = L.some(x => !x.pm);
  return p && a ? { how: '시설마다 과세기간 공급가액 비율 또는 사용 면적 비율', art: '시행령 제81조 제1항·제4항' } : p ? { how: '과세기간 과세·면세 공급가액 비율', art: '시행령 제81조 제1항' } : { how: '사용 면적 비율', art: '시행령 제81조 제4항' };
}
