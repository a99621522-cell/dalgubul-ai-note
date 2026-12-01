import { lockGov } from './vatLock';
import fs from 'node:fs';
/** 조달청 나라장터 계약정보(data/vat/contracts/<gov>.json, scripts/fetch_g2b_contracts.py) → /vat-expense/contracts-<gov>.json.
 *  '지난 돈 돌려받기' 공개 지출 자료 탭의 '나라장터 계약' 표 — 받아 올 세금계산서를 계약(업체·등록번호) 단위로 적는다(운영자 2026-11-05 '조달청 api 연결 → 그렇게해').
 *  계약금액은 지출액과 겹쳐 공제 추정에 더하지 않는다. 담당자·대표자 이름은 수집 단계에서 저장하지 않는다. */
export type Corp = { nm: string; no: string; sh?: string; st?: string };   /* st: 국세청 상태조회(biz_status.json) — '폐업 2023-12-31'·'휴업'·'면세'·'간이' */
export type Contract = { k: '공사' | '용역' | '물품'; no: string; nm: string; inst: string; dept: string; dmn: string[]; date: string; tot: number; amt: number; mth: string; lng: string; cls: string; corps: Corp[]; url: string; fin?: string };
export type ContractGov = { v: 1; key: string; name: string; fetched: string; from: string; to: string; source: string; note: string; rows: Contract[] };
const DIR = 'data/vat/contracts';
/** 같은 원계약번호(상세 주소의 ctrtNo)는 마지막 변경(ctrtChgOrd·변경일시) 한 줄만, 계약일은 처음 계약일 — 수집 스크립트 latest_by_contract 와 같은 규칙.
 *  변경계약마다 통합계약번호가 새로 붙어 같은 계약이 여러 줄이 되던 것(2026-11-05 달성군 25,319줄 → 12,176건). */
/** 계약 기간 글자(prd) → 끝나는 날(YYYY-MM-DD). '착공후 금차 641일'·'착공후 480 일'·'2026. 5. 31.까지'·'20211231'·'… ~ 2024.6.30' — 공사 기성·준공 세금계산서가 기간 내내 나오므로 세액 어림을 과세기간마다 나누는 데 쓴다(2026-11-05) */
export function contractEnd(date: string, prd: string): string | undefined {
  const d0 = new Date(date); if (!date || isNaN(+d0)) return undefined; const t = String(prd ?? '');
  const ymd = (d: Date) => d.toISOString().slice(0, 10); const ok = (d: Date) => !isNaN(+d) && d >= d0 && d.getFullYear() - d0.getFullYear() <= 6 ? ymd(d) : undefined;
  const n = /금차\s*([\d,]+)\s*일/.exec(t) ?? /([\d,]+)\s*일/.exec(t);
  if (n) { const k = Number(n[1].replace(/,/g, '')); if (k > 0 && k < 2500) return ok(new Date(+d0 + k * 86400000)); }
  const ds = [...t.matchAll(/(20\d{2})\s*[.\-년]\s*(\d{1,2})\s*[.\-월]\s*(\d{1,2})/g)].map(m => new Date(`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`));
  const c8 = [...t.matchAll(/\b(20\d{2})(\d{2})(\d{2})\b/g)].map(m => new Date(`${m[1]}-${m[2]}-${m[3]}`));
  const last = [...ds, ...c8].filter(d => !isNaN(+d)).sort((a, b) => +b - +a)[0]; return last ? ok(last) : undefined;
}
export function latestByContract<T extends { no: string; k: string; nm: string; date: string; url: string; chg?: string }>(rows: T[]): T[] {
  const id = (r: T) => { const m = /ctrtNo=([^&]+)/.exec(r.url), o = /ctrtChgOrd=([^&]+)/.exec(r.url); return [m?.[1] || r.no || `${r.k}|${r.nm}|${r.date}`, o?.[1] ?? ''] as const; };
  const best = new Map<string, T>(), first = new Map<string, string>();
  for (const r of rows) { const [k, o] = id(r); const cur = best.get(k); if (!cur || `${o}|${r.chg ?? ''}` > `${id(cur)[1]}|${cur.chg ?? ''}`) best.set(k, r); if (r.date && (!first.has(k) || r.date < first.get(k)!)) first.set(k, r.date); }
  return [...best.entries()].map(([k, r]) => ({ ...r, date: first.get(k) ?? r.date }));
}
let cache: ContractGov[] | null = null;
/** 국세청 사업자 상태(scripts/check_biz_status.py --save) — 계속·일반과세가 아닌 업체만 */
let bsCache: Record<string, { s?: string; end?: string; tx?: string }> | null = null;
function bizStatus(): Record<string, { s?: string; end?: string; tx?: string }> { if (bsCache) return bsCache; try { return (bsCache = JSON.parse(fs.readFileSync(`${DIR}/biz_status.json`, 'utf-8')).rows ?? {}); } catch { return (bsCache = {}); } }
const stOf = (b?: { s?: string; end?: string; tx?: string }) => !b ? undefined : b.tx === '면세' || b.tx === '고유번호' ? '면세' : b.s && b.s !== '계속' ? `${b.s}${b.end ? ' ' + b.end : ''}` : b.tx || undefined;
export function vatContractGovs(): ContractGov[] {
  if (cache) return lockGov(cache);
  if (!fs.existsSync(DIR)) return (cache = []);
  return lockGov(cache = fs.readdirSync(DIR).filter(f => f.endsWith('.json') && f !== 'state.json' && f !== 'biz_status.json').map(f => { try { return JSON.parse(fs.readFileSync(`${DIR}/${f}`, 'utf-8')) as ContractGov; } catch { return null; } })
    .filter((g): g is ContractGov => !!g && g.v === 1 && Array.isArray(g.rows))
    .map(g => ({ ...g, rows: latestByContract(g.rows).map(({ chg, prd, bgn, end, ...r }: Contract & { chg?: string; prd?: string; bgn?: string; end?: string }) => { const fin = contractEnd(r.date, prd ?? ''); const bs = bizStatus(); const r2 = { ...r, corps: r.corps.map(c => { const st = stOf(bs[c.no]); return st ? { ...c, st } : c; }) }; return fin && fin > r.date ? { ...r2, fin } : r2; }) })));   // 변경일시(수집 때 병합용)·계약기간은 화면에 안 보냄 — 파일을 줄인다
}
