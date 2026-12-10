import fs from 'node:fs';
import { readCsv, normName } from './csv';

/** 재무제표 항목별(운영자 지시 2026-12-09 '재무제표도 각 항목 셀 별로 넣어' → '앱에도 올려').
 *  scripts/collect_fin_items.py → data/dart/fin_items.csv(상장 = DART 전체 재무제표 API, 비상장 = 감사보고서 원문 재무제표, 2023~2025)
 *  과 data/dart/audit_overview.csv(감사보고서 주석 '일반사항'의 설립·소재지·사업 문장 — 주주·지분·대표 문장은 뺌). 값 그대로, 평가 없음. */
export type FinBlock = { code: string; name: string; kind: string; years: string[]; fs: Record<string, string>; src: Record<string, string>; v: Record<string, Record<string, number>>; checks: Record<string, string[]> };

export const FIN_GROUPS: [string, string[]][] = [
  ['재무상태표', ['유동자산', '현금및현금성자산', '매출채권', '재고자산', '비유동자산', '유형자산', '무형자산', '매각예정자산', '자산총계', '유동부채', '단기차입금', '유동성장기부채', '비유동부채', '장기차입금', '부채총계', '자본금', '이익잉여금', '자본총계']],
  ['손익계산서', ['매출액', '매출원가', '매출총이익', '판매비와관리비', '영업이익', '기타수익', '기타비용', '금융수익', '금융비용', '이자비용', '법인세비용차감전순이익', '법인세비용', '당기순이익']],
  ['현금흐름표', ['영업활동현금흐름', '투자활동현금흐름', '재무활동현금흐름', '유형자산의취득', '감가상각비']],
];

let _blocks: Map<string, FinBlock> | undefined;
let _byName: Map<string, FinBlock> | undefined;
function load() {
  if (_blocks) return;
  _blocks = new Map(); _byName = new Map();
  for (const r of readCsv('data/dart/fin_items.csv')) {
    let b = _blocks.get(r.corp_code);
    if (!b) { b = { code: r.corp_code, name: r.name, kind: r.kind, years: [], fs: {}, src: {}, v: {}, checks: {} }; _blocks.set(r.corp_code, b); }
    if (!b.v[r.fy]) { b.v[r.fy] = {}; b.years.push(r.fy); b.fs[r.fy] = r.fs; b.src[r.fy] = r.src.replace('(전기)', ''); }
    b.v[r.fy][r.item] = Number(r.value);
  }
  const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(Math.abs(b) * 0.02, 1e6);
  for (const b of _blocks.values()) {
    b.years.sort();
    for (const y of b.years) {
      const x = b.v[y]; const c: string[] = [];
      const has = (...k: string[]) => k.every(z => z in x);
      if (has('유동자산', '비유동자산', '자산총계') && !near(x['유동자산'] + x['비유동자산'], x['자산총계']) && !near(x['유동자산'] + x['비유동자산'] + (x['매각예정자산'] ?? 0), x['자산총계'])) c.push('유동+비유동(+매각예정) ≠ 자산총계');
      if (has('부채총계', '자본총계', '자산총계') && !near(x['부채총계'] + x['자본총계'], x['자산총계'])) c.push('부채+자본 ≠ 자산총계');
      b.checks[y] = c;
    }
    _byName!.set(normName(b.name), b);
  }
}
export function finItemsByCode(code: string): FinBlock | undefined { load(); return _blocks!.get(code); }
export function finItemsByName(name: string): FinBlock | undefined { load(); return _byName!.get(normName(name)); }

let _ov: Map<string, Record<string, string>> | undefined;
export function auditOverview(code: string): Record<string, string> | undefined {
  _ov ??= new Map(readCsv('data/dart/audit_overview.csv').map(r => [r.corp_code, r]));
  return _ov.get(code);
}
export const reportXlsx = () => fs.existsSync('public/files/daegu-company-reports.xlsx') ? { href: '/files/daegu-company-reports.xlsx', size: `${Math.round(fs.statSync('public/files/daegu-company-reports.xlsx').size / 1024)}KB` } : null;
export const dataXlsx = () => fs.existsSync('public/files/daegu-company-data.xlsx') ? { href: '/files/daegu-company-data.xlsx', size: `${Math.round(fs.statSync('public/files/daegu-company-data.xlsx').size / 1024)}KB` } : null;
