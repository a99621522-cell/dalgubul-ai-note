/** 기업 리포트 업종(산업 그룹) — scripts/company_report/report_groups.py 가 쓴 report_groups.csv 를 읽는다
 *  (docs/prompts/company_reports_by_industry.md, 운영자 지시 2026-12-29). 산업 그룹은 config/industry_groups.yml(사이트 다른 곳과 같은 규칙). */
import { readCsv } from './csv';
import { industryGroups } from './industry';
import { REPORT_FILES, type ReportFile } from './reportFiles';

export type ReportGroup = { slug: string; company: string; market: '' | 'listed' | 'unlisted'; corp: string; ksic: string; ksicName: string; group: string; district: string; cid: string };
let memo: Map<string, ReportGroup> | null = null;
export function reportGroups(): Map<string, ReportGroup> {
  if (memo) return memo;
  memo = new Map(readCsv('scripts/company_report/report_groups.csv').map(r => [r.slug, {
    slug: r.slug, company: r.company, market: (r.market || '') as ReportGroup['market'], corp: r.corp_code, ksic: r.ksic,
    ksicName: r.ksic_name, group: r.group, district: r.district, cid: r.cid,
  }]));
  return memo;
}
export const reportGroupOf = (slug: string) => reportGroups().get(slug);
export const GU_ORDER = ['중구', '동구', '서구', '남구', '북구', '수성구', '달서구', '달성군', '군위군'];
/** 기업 리포트(회사 하나)만, 그룹이 있는 것 */
export function companyReports(): (ReportFile & { rg: ReportGroup })[] {
  const g = reportGroups();
  return REPORT_FILES.flatMap(f => { const rg = g.get(f.slug); return rg && rg.market && rg.group ? [{ ...f, rg }] : []; });
}
/** 그룹별 건수(그룹 순서는 industry_groups.yml) */
export function reportGroupCounts() {
  const n = new Map<string, number>();
  for (const f of companyReports()) n.set(f.rg.group, (n.get(f.rg.group) ?? 0) + 1);
  return industryGroups().map(g => ({ ...g, n: n.get(g.key) ?? 0 })).filter(g => g.n > 0);
}
/** 회사 → 그 회사 리포트(기업 사전 id · DART 고유번호로 찾음) */
let byCid: Map<string, ReportFile[]> | null = null, byCorp: Map<string, ReportFile[]> | null = null;
function idx() {
  if (byCid && byCorp) return;
  byCid = new Map(); byCorp = new Map();
  for (const f of companyReports()) {
    if (f.rg.cid) byCid.set(f.rg.cid, [...(byCid.get(f.rg.cid) ?? []), f]);
    if (f.rg.corp) byCorp.set(f.rg.corp, [...(byCorp.get(f.rg.corp) ?? []), f]);
  }
}
export const reportsOfCompany = (cid: string) => { idx(); return byCid!.get(cid) ?? []; };
export const reportsOfCorp = (corp: string) => { idx(); return byCorp!.get(corp) ?? []; };
/** 업종이 아닌 주제 칩(구·군·시장·단지·지정 명단·실적 등) — 업종 칩은 산업 그룹 이름 하나로 보인다 */
const KEEP = /^(상장기업|비상장기업|실적|수출|투자|해외법인|벤처기업|이노비즈|연구소기업|스타기업|Pre-스타기업|3030기업|외국인투자기업|월드클래스|강소기업|예비유니콘)$|산업단지|산단|특구|테크노폴리스|알파시티|첨복|단지$|^(중구|동구|서구|남구|북구|수성구|달서구|달성군|군위군)$/;
export const keepTopic = (t: string) => KEEP.test(t);
