import { VAT_GOV } from './vatLock';
import { lockGov } from './vatLock';
import fs from 'node:fs';
import yaml from 'js-yaml';
import { readCsv } from './csv';
/** 지자체 부가가치세 매입세액 점검기 규칙(data/vat/rules.yml, 운영자 지시 2026-10-27). 조문 번호·뜻만, 평가 없음. 브라우저 판정은 src/scripts/vat_check.ts */
export type Basis = { law: 'act' | 'decree' | 'rule' | 'basic' | 'special' | 'special_decree' | 'waste'; art: string };
export type Facility = { key: string; name: string; status: 'taxable' | 'exempt' | 'check'; group: string; note: string; verify?: boolean; interp?: boolean; cond?: string; rulings?: string[]; basis: Basis[] };
export type Opt = { key: string; name: string };
export type NonDed = { key: string; no: string; name: string; fix: string; basis: Basis[] };
export type Skip = { key: string; name: string; cond: string; ratio_lt?: number; amount_lt?: number };
export type CheckItem = { stage: string; id: string; text: string; basis: Basis[] };
export type Preset = { key: string; org: string; read: string; note: string; findings?: string[]; sources: { title: string; url: string; eff: string }[]; facilities: { name: string; type: string; op?: string; run?: string; share?: number; contractor?: string; term?: string; note?: string; alias?: string[]; ask?: unknown[]; confirmed?: Record<string, unknown>; rev_split?: { taxable: number; exempt: number; basis: string }; split?: { match: string; to: string }[]; sub?: boolean; works?: boolean /* 공사 내역서(엑셀)를 올리면 공종별로 나눠 공제 몫을 정하는 건립공사 묶음(청구를 미루지는 않음) */; wsplit?: { m: string; sec?: string; tax?: number; free?: number; why: string }[]; parking?: 'common'; period_values?: Record<string, { tax: number; ex: number }>; period_split?: boolean | { tax: string; ex: string }; reg_date?: string; entrust_plan?: string; fee_start?: string; law?: { items: { t: string; b: string }[]; rulings?: string[]; sales?: { amt: number; basis: string; ks?: string[] } } }[] };
export type VatRules = {
  version: string; verified?: { date: string; act: string; decree: string; rule: string }; law_url: string; laws: Record<string, string>;
  taxable_principle: { summary: string; basis: Basis[]; notes: string[] };
  facilities: Facility[];
  rules: {
    deductible: { summary: string; basis: Basis[] };
    nondeductible: NonDed[];
    card: { summary: string; not_allowed: string; basis: Basis[]; verify?: boolean };
    late_invoice: { summary: string; basis: Basis[]; verify?: boolean };
    common: { summary: string; formula: string; skip: Skip[]; no_supply: string; prelim: string; basis: Basis[] };
    recalc: { summary: string; formula: string; rates: { building: number; other: number }; threshold_pp: number; basis: Basis[] };
    convert: { summary: string; basis: Basis[]; verify?: boolean };
    filing: { periods: { name: string; span: string; due: string }[]; notes: string[]; basis: Basis[]; verify?: boolean };
  };
  inputs: Record<'use' | 'kind' | 'proof' | 'supplier' | 'timing', Opt[]>;
  common_items: { item: string; vat: string; tip: string }[];
  checklist: CheckItem[];
  glossary?: { key: string; term: string; plain: string; text: string; basis?: Basis[] }[];
};
let cache: VatRules | null = null;
export function vatRules(): VatRules | null {
  if (cache) return cache;
  const p = 'data/vat/rules.yml';
  if (!fs.existsSync(p)) return null;
  cache = yaml.load(fs.readFileSync(p, 'utf-8')) as VatRules;
  /* 유권해석·판례 원문(data/vat/rulings/<id>.txt, scripts/fetch_vat_rulings.py 가 국가법령정보센터·조세심판원·U-LEX 에서 받음 — 운영자 2026-10-28 '니가 받아서 붙여') */
  const dir = 'data/vat/rulings';
  for (const r of ((cache as unknown as { rulings?: { id: string; text?: string }[] }).rulings ?? [])) { const f = `${dir}/${r.id}.txt`; if (fs.existsSync(f)) r.text = fs.readFileSync(f, 'utf-8'); }
  return cache;
}
/** 국가법령정보센터 조문 링크: https://www.law.go.kr/법령/부가가치세법/제39조 */
export const lawUrl = (r: VatRules, b: Basis) => r.law_url.replace('{law}', r.laws[b.law]).replace('{art}', b.art);
export const lawName = (r: VatRules, b: Basis) => ({ act: '법', decree: '시행령', rule: '시행규칙', basic: '국세기본법', special: '조특법', special_decree: '조특법 시행령', waste: '폐기물관리법' } as Record<string, string>)[b.law] + ' ' + b.art;
/** 예시 설정(data/vat/presets/*.yml — 공개 자치법규로 만든 시설 목록, 운영 방식·등록번호 없음) */
export function vatPresets(): Preset[] {
  const dir = 'data/vat/presets'; if (!fs.existsSync(dir)) return [];
  const L = fs.readdirSync(dir).filter(f => f.endsWith('.yml')).sort().map(f => yaml.load(fs.readFileSync(`${dir}/${f}`, 'utf-8')) as Preset).filter(p => lockGov([{ key: p.key }]).length > 0);
  /* 증빙 파일(evidence: [{ file: 이름 }]) — data/vat/evidence/<지자체>/<이름>.txt (건축물대장 표제부·층별개요 등 공개 자료, bld_register.yml save) 를 글자로 붙인다. 파일이 없으면 뺀다 */
  for (const p of L) for (const f of p.facilities as { evidence?: { name?: string; text?: string; file?: string }[] }[]) if (f.evidence) f.evidence = f.evidence.flatMap(e => {
    if (!e.file) return [e]; const fp = `data/vat/evidence/${p.key}/${e.file}.txt`; return fs.existsSync(fp) ? [{ name: `${e.file}.txt`, text: fs.readFileSync(fp, 'utf-8') }] : []; }) as never;
  return L;
}
/** 기관 사업자등록번호(data/vat/orgs — 나라장터 수요기관 CSV 가 있으면 먼저, 그다음 2차 자료 yml) */
export function vatOrgNumbers(): OrgNo[] {
  const out: OrgNo[] = []; const csvp = 'data/vat/orgs/daegu_g2b.csv', ymlp = 'data/vat/orgs/daegu_orgs.yml';
  if (fs.existsSync(csvp)) { const lines = fs.readFileSync(csvp, 'utf-8').replace(/\r/g, '').split('\n').filter(Boolean); const head = lines[0].split(','); const ix = (k: string) => head.indexOf(k);
    for (const l of lines.slice(1)) { const c = l.split(','); const bz = (c[ix('bizno')] ?? '').replace(/\D/g, ''); if (bz.length !== 10) continue; if (ix('kind') >= 0 && !/지방자치단체|지방공기업|출자출연/.test(c[ix('kind')] ?? '')) continue; /* 국가기관·준정부기관·우체국 등은 점검기 대상이 아니라 화면에 싣지 않는다 */ out.push({ name: c[ix('name')] ?? '', code: c[ix('code')] || undefined, bizno: `${bz.slice(0, 3)}-${bz.slice(3, 5)}-${bz.slice(5)}`, src: '나라장터 수요기관정보(조달청, 공공데이터포털 15129466)' }); } }
  if (fs.existsSync(ymlp)) { const y = yaml.load(fs.readFileSync(ymlp, 'utf-8')) as { orgs?: OrgNo[] }; for (const o of y.orgs ?? []) if (!out.some(x => x.bizno === o.bizno)) out.push(o); }
  return out;
}
/** 지자체별 특성(data/vat/govs.yml) + 자료 범위(예시 설정 시설 수·세입예산서 줄 수·나라장터 계약 기간과 건수) */
/** 지자체 맞춤 '먼저 볼 곳'(govs.yml focus — 2026-11-08 수성구 전용 사이트) */
export type GovFocus = { key: string; title: string; match: string; why: string; todo?: string; area?: boolean };
export type GovProfile = { audit?: AuditCheck[]; audit_off?: Record<string, string>; upload_sent?: boolean; attach_works?: boolean; sreg_checked?: Record<string, string>; upload_note?: string; upload?: { key: string; what: string; how?: string; parts?: { name: string; match: string }[] }[]; docs?: { dept: string; what: string; use: string }[]; news?: { date: string; title: string; items: string[]; todo?: string[] }[]; key: string; name: string; level: string; status: string; corp: { name: string; bizno?: string; src?: string; note?: string }[]; traits: string[]; focus?: GovFocus[]; exclude_note?: string; aliases?: Record<string, string[]>; preset?: number; revenue?: number; contracts?: { from: string; to: string; n: number } };
/* 빌드 한 번에 한 번만 계산 — Base.astro 가 페이지마다 부르는데 감사 지적 점검이 지자체 나라장터 계약 파일(대구시 13MB)을 읽어 1만여 쪽 빌드가 몇 시간 걸렸다(2026-12-06) */
let govsMemo: GovProfile[] | null = null;
export function vatGovs(): GovProfile[] { if (govsMemo) return govsMemo; govsMemo = vatGovsRaw(); return govsMemo; }
function vatGovsRaw(): GovProfile[] {
  const p = 'data/vat/govs.yml'; if (!fs.existsSync(p)) return []; const L = ((yaml.load(fs.readFileSync(p, 'utf-8')) as { govs?: GovProfile[] }).govs ?? []);
  const presets = vatPresets();
  return lockGov(L).map(g => { const out: GovProfile = { ...g, corp: g.corp ?? [], traits: g.traits ?? [] }; const pr = presets.find(x => x.key === g.key); if (pr) out.preset = pr.facilities.length;
    const rv = `data/vat/revenue/${g.key}_2026.csv`; if (fs.existsSync(rv)) out.revenue = fs.readFileSync(rv, 'utf-8').split('\n').filter(Boolean).length - 1;
    const ct = `data/vat/contracts/${g.key}.json`; if (fs.existsSync(ct)) { try { const j = JSON.parse(fs.readFileSync(ct, 'utf-8')) as { from?: string; to?: string; rows?: unknown[] }; out.contracts = { from: j.from ?? '', to: j.to ?? '', n: j.rows?.length ?? 0 }; } catch { /* */ } }
    const au = vatAuditChecks(g.key).filter(c => !(g.audit_off ?? {})[c.id]); if (au.length) out.audit = au;   /* govs.yml audit_off: { 점검 id: 지운 까닭 } — 기관이 확인해 준 점검은 그 지자체 화면에서 뺀다(2026-12-07 수성구 산림조합) */
    /* 저장소 밖 기관 자료 덧씌우기(VAT_LOCAL_GOVS = { 지자체 키: { card_simple: {...}, ... } } JSON 경로) — 카드 가맹점 번호처럼 공개 저장소에 올리지 않을 값(2026-12-20 운영자 「API로 조회해」) */
    const lp = process.env.VAT_LOCAL_GOVS; if (lp && fs.existsSync(lp)) { const lo = (JSON.parse(fs.readFileSync(lp, 'utf-8')) as Record<string, Record<string, unknown>>)[g.key] ?? {}; const o = out as Record<string, unknown>;
      for (const [k, v] of Object.entries(lo)) o[k] = v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' ? { ...(o[k] as object), ...(v as object) } : v; }
    return out; });
}
/** 다른 지자체 감사 지적과 같은 종류의 사업(data/vat/audit_checks.yml — 운영자 2026-12-06 '조세와 관련해 감사지적 받은 사업이 타 지자체에도 있으면 반영될 수 있도록 해').
 *  지자체의 2026 세출 세부사업·세입 사업·나라장터 계약(경정청구 기간) 이름만 맞춘다 — 금액은 싣지 않음. 있다는 것은 점검할 곳이라는 뜻이지 잘못이 있다는 뜻이 아님 */
export type AuditRows = { text: string; sup?: string; no?: string; taxzero?: boolean; taxpos?: boolean; lease?: boolean; mok?: string; ctrsup?: string; parts?: { name: string; re: string; sure: boolean | 'tax' }[]; mode: 'tax' | 'upper' | 'unclaimed' | 'check'; route: string; note: string };
export type AuditCtrPart = { name: string; sure: boolean | 'tax'; n: number; amt: number; bid: number; top: { date: string; nm: string; amt: number; corp: string; mth: string }[] };
export type AuditCtrRow = { date: string; nm: string; amt: number; corp: string; reg: string; part: string; sure: boolean };
export type AuditCheck = { ctrl?: AuditCtrRow[]; ctrp?: AuditCtrPart[]; ctrFrom?: string; rows?: AuditRows; id: string; title: string; what: string; basis: string; cases: { id: string; org: string; date: string; title: string; url?: string }[]; hits: { src: string; name: string }[]; n: number; all?: boolean };
export function vatAuditChecks(key: string): AuditCheck[] {
  const p = 'data/vat/audit_checks.yml'; if (!fs.existsSync(p)) return [];
  const defs = ((yaml.load(fs.readFileSync(p, 'utf-8')) as { checks?: { id: string; title: string; what: string; basis: string; cases: string[]; all?: boolean; exp?: string; rev?: string; ctr?: string; no?: string; rows?: AuditRows }[] }).checks ?? []);
  /* 감사 지적 점검의 사례는 공단·공사 구조 사례만 뺀다 — '대행' 낱말만으로 빼면 산림조합(정부 대행 산림사업)·보조사업 점검이 공단 없는 지자체 사이트에서 통째로 빠졌다(2026-12-06) */
  const cases = new Map(vatCasesAll().filter(c => !noCorpLock() || !/공단|지방공사|도시공사|도시관리공사/.test(`${c.org} ${c.title} ${c.facts}`)).map(c => [c.id, c]));
  const names = (rel: string, col: string) => readCsv(rel).map(r => (r[col] ?? '').trim()).filter(Boolean);
  const exp = names(`data/vat/revenue/${key}_2026_exp.csv`, 'detail'); const rev = names(`data/vat/revenue/${key}_2026.csv`, 'item');
  type CRow = { nm?: string; date?: string; amt?: number; tot?: number; mth?: string; corps?: { nm?: string }[] };
  let ctr: string[] = []; let crows: CRow[] = []; const cp = `data/vat/contracts/${key}.json`;
  if (fs.existsSync(cp)) { try { const j = JSON.parse(fs.readFileSync(cp, 'utf-8')) as { rows?: CRow[] }; crows = (j.rows ?? []).filter(r => r && typeof r === 'object'); ctr = crows.filter(r => (r.date ?? '') >= '2021-07-01').map(r => (r.nm ?? '').trim()).filter(Boolean); } catch { /* */ } }
  /* 돌려받는 기한(그 과세기간 확정신고기한 + 5년)이 남은 가장 이른 과세기간의 첫날 — 빌드한 날 기준 */
  const openFrom = (() => { const t = new Date(); for (let y = t.getFullYear() - 7; y <= t.getFullYear(); y++) for (const h of [1, 2]) { const dl = h === 1 ? new Date(y + 5, 6, 25) : new Date(y + 6, 0, 25); if (dl >= t) return `${y}-${h === 1 ? '01' : '07'}-01`; } return '2021-07-01'; })();
  const out: AuditCheck[] = [];
  for (const d of defs) {
    const cs = d.cases.map(id => cases.get(id)).filter((c): c is AuditCase => !!c).map(c => ({ id: c.id, org: c.org, date: c.date, title: c.title, ...(c.url ? { url: c.url } : {}) }));
    if (!cs.length) continue;
    const hits: { src: string; name: string }[] = []; const seen = new Set<string>();
    const no = d.no ? new RegExp(d.no) : null;
    const scan = (rx: string | undefined, L: string[], src: string) => { if (!rx) return; const r = new RegExp(rx); for (const n of L) if (r.test(n) && !(no && no.test(n)) && !seen.has(n)) { seen.add(n); hits.push({ src, name: n }); } };
    scan(d.exp, exp, '세출예산'); scan(d.rev, rev, '세입예산'); scan(d.ctr, ctr, '나라장터 계약');
    if (!hits.length && !d.all && !d.rows) continue;   /* rows 가 있는 점검은 올린 e호조 지출로 찾으므로 예산 이름이 없어도 둔다(화면은 찾은 것이 있을 때만) */
    /* 공급자 이름으로 나라장터 계약을 갈래(parts)마다 — 지출 자료를 올리기 전에도 지자체마다 어디에 얼마가 걸렸는지(2026-12-06 운영자 '다른 지자체도 반영해') */
    let ctrp: AuditCtrPart[] | undefined; const ctrl: AuditCtrRow[] = [];
    if (d.rows?.ctrsup && d.rows.parts?.length) { const sp = new RegExp(d.rows.ctrsup); const m = new Map<string, AuditCtrPart>(); const rno = d.rows.no ? new RegExp(d.rows.no) : null; const other = { name: '그 밖(확인 필요)', re: '', sure: false as const };
      for (const r of crows) { const nm = (r.nm ?? '').trim(); if (!nm || (r.date ?? '') < openFrom || !(r.corps ?? []).some(c => sp.test(c.nm ?? '')) || (rno && rno.test(nm))) continue;
        const pt0 = d.rows.parts.find(q => new RegExp(q.re).test(nm)); const pt = pt0?.sure === 'tax' && d.rows.parts.some(z => z.sure === true && new RegExp(z.re).test(nm)) ? { name: '과세·면세 갈래 겹침(확인 필요)', re: '', sure: false as const } : pt0 ?? other; const x = m.get(pt.name) ?? { name: pt.name, sure: pt.sure, n: 0, amt: 0, bid: 0, top: [] }; const a = r.amt || r.tot || 0;
        x.n++; x.amt += a; if (/경쟁/.test(r.mth ?? '')) x.bid++; const co = (r.corps ?? []).find(c => sp.test(c.nm ?? '')); x.top.push({ date: r.date ?? '', nm, amt: a, corp: co?.nm ?? '', mth: r.mth ?? '' }); m.set(pt.name, x);
        if (pt.sure !== 'tax' && a > 0 && ctrl.length < 400) ctrl.push({ date: r.date ?? '', nm, amt: a, corp: co?.nm ?? '', reg: String((co as { no?: string } | undefined)?.no ?? ''), part: pt.name, sure: pt.sure === true }); }
      ctrp = [...m.values()].map(x => ({ ...x, top: x.top.sort((a, b) => b.amt - a.amt).slice(0, 6) })).sort((a, b) => (a.sure === true ? 0 : a.sure === false ? 1 : 2) - (b.sure === true ? 0 : b.sure === false ? 1 : 2) || b.amt - a.amt); if (!ctrp.length) ctrp = undefined; }
    out.push({ ...(ctrp ? { ctrp, ctrFrom: openFrom, ...(ctrl.length ? { ctrl } : {}) } : {}), ...(d.rows ? { rows: d.rows } : {}), id: d.id, title: d.title, what: d.what, basis: d.basis, cases: cs, hits: hits.slice(0, 8), n: hits.length, ...(d.all ? { all: true } : {}) });
  }
  return out;
}
/** 감사·권익위·경정청구 공표 사례(data/vat/cases.yml) */
export type AuditCase = { id: string; kind: string; org: string; date: string; title: string; facts: string; amount?: string; keys: string[]; mistakes?: string[]; src: string; url?: string; verify?: boolean };
/** 공단이 없는 지자체 전용 사이트(VAT_GOV 빌드)에서는 공단·대행 사례를 빼 헷갈리지 않게(운영자 2026-11-08 '공단대행 등은 수성구 공무원이 헷갈릴 수 있잖아') */
const noCorpLock = () => { if (!VAT_GOV) return false; const g = ((fs.existsSync('data/vat/govs.yml') ? (yaml.load(fs.readFileSync('data/vat/govs.yml', 'utf-8')) as { govs?: { key: string; corp?: unknown[] }[] }).govs : []) ?? []).find(x => x.key === VAT_GOV); return !!g && !(g.corp ?? []).length; };
const CORP_RX = /공단|대행|지방공사|도시공사|도시관리공사/;
export function vatCasesAll(): AuditCase[] { const p = 'data/vat/cases.yml'; if (!fs.existsSync(p)) return []; return ((yaml.load(fs.readFileSync(p, 'utf-8')) as { cases?: AuditCase[] }).cases ?? []); }
export function vatCases(): AuditCase[] { const L = vatCasesAll(); return noCorpLock() ? L.filter(c => !CORP_RX.test(`${c.org} ${c.title} ${c.facts}`) && !(c.keys ?? []).includes('agency')) : L; }
export type OrgNo = { key?: string; name: string; aliases?: string[]; bizno: string; src: string; verify?: boolean; code?: string };
export const STATUS_LABEL: Record<Facility['status'], string> = { taxable: '과세', exempt: '면세', check: '확인 필요' };

/** 감사원 감사결과 공개문에서 부가가치세·매입세액·경정청구·세금계산서가 나온 문단(data/vat/audits/bai, scripts/fetch_bai_vat.py — 운영자 2026-11-03 '감사원 감사 지적사항도 포함시켜'). 발췌 그대로, 평가 없음 */
export type BaiHit = { page: number; kw: string; rel?: 'core' | 'mention'; head: string; text: string; file?: string };
const BAI_CORE = (t: string) => (/부가가치세|부가세|매입세액|매출세액/.test(t) && /매입세액|경정청구|환급|신고|납부|공제|가산세|합계표|안분|납세|과세표준|불공제|과세사업|면세사업|세금계산서/.test(t)) || /매입세액|부가가치세\s*(신고|환급|공제|납부|가산세|경정|예수)/.test(t);
export type BaiReport = { srno: number; title: string; openDt: string; field: string; kind: string; url: string; files: string[]; fetched?: string; hits: BaiHit[]; core: number };
export function vatBai(): { reports: BaiReport[]; scanned: number; noPdf: number; fetched: string } {
  const dir = 'data/vat/audits/bai'; const ip = `${dir}/index.json`; if (!fs.existsSync(ip)) return { reports: [], scanned: 0, noPdf: 0, fetched: '' };
  const idx = JSON.parse(fs.readFileSync(ip, 'utf-8')) as Record<string, { status: string; hits?: number; openDt?: string }>;
  const reports: BaiReport[] = []; let fetched = '';
  for (const [srno, m] of Object.entries(idx)) { if (!m.hits) continue; const p = `${dir}/${srno}.json`; if (!fs.existsSync(p)) continue; const r = JSON.parse(fs.readFileSync(p, 'utf-8')) as BaiReport; r.hits = r.hits.map(h => ({ ...h, rel: h.rel ?? (BAI_CORE(h.text) ? 'core' : 'mention') })).sort((a, b) => (a.rel === 'core' ? 0 : 1) - (b.rel === 'core' ? 0 : 1) || a.page - b.page); r.core = r.hits.filter(h => h.rel === 'core').length; reports.push(r); if ((r.fetched ?? '') > fetched) fetched = r.fetched ?? ''; }
  reports.sort((a, b) => (b.core > 0 ? 1 : 0) - (a.core > 0 ? 1 : 0) || b.openDt.localeCompare(a.openDt));
  return { reports: noCorpLock() ? reports.filter(r => !CORP_RX.test(r.title)) : reports, scanned: Object.values(idx).filter(m => m.status === 'done').length, noPdf: Object.values(idx).filter(m => m.status === 'hwp').length, fetched };
}
