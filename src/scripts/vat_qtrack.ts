/* 분기 카드 제출·결과 추적(운영자 2026-12-20 「그렇게 해」 — 업그레이드 3)
   낸 뒤 접수번호·세무서 통지(인정·일부·거부)·환급 입금을 기록하고, 국세기본법 기한(통지 2개월·불복 90일)을 보이며,
   세무서가 인정하지 않은 시설이 아직 내지 않은 분기에 들어 있으면 알리고 그 시설을 빼고 다시 계산할 수 있게 한다.
   기록은 이 브라우저(localStorage)에만, 기관 이름별로. 달력 없이 단추(오늘)와 글자 날짜. */

export type QRes = 'ok' | 'part' | 'deny';
export type QTrack = { got?: string; sent?: string; rcpt?: string; res?: QRes; resD?: string; resAmt?: number; facs?: string[]; refD?: string; refAmt?: number; memo?: string };
export type QSent = Record<string, QTrack>;

export const SENT_KEY = 'vat-qtr-sent-v1', DROP_KEY = 'vat-qtr-drop-v1';
export const RES_LABEL: Record<QRes, string> = { ok: '전부 인정', part: '일부 인정', deny: '거부' };

const jget = <T>(k: string): Record<string, T> => { try { return JSON.parse(localStorage.getItem(k) ?? '{}') ?? {}; } catch { return {}; } };
const jset = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장 못 해도 화면에는 반영 */ } };
const empty = (v: unknown) => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'number' && !Number.isFinite(v));

export const sentOfOrg = (org: string): QSent => jget<QSent>(SENT_KEY)[org] ?? {};
/** 한 분기 기록 고치기 — 빈 값은 지운다. 제출 날을 지우면 결과·환급 기록도 함께 지운다(받음 표시는 남김) */
export function sentPutOrg(org: string, key: string, v: Partial<QTrack>) {
  const A = jget<QSent>(SENT_KEY); const S = A[org] ??= {}; const x: QTrack = { ...S[key], ...v };
  if (!x.sent) for (const f of ['rcpt', 'res', 'resD', 'resAmt', 'facs', 'refD', 'refAmt', 'memo'] as const) delete x[f];
  for (const [f, val] of Object.entries(x)) if (empty(val)) delete (x as Record<string, unknown>)[f];
  if (Object.keys(x).length) S[key] = x; else delete S[key];
  jset(SENT_KEY, A);
}

export const dropOfOrg = (org: string): string[] => jget<string[]>(DROP_KEY)[org] ?? [];
export const dropPutOrg = (org: string, facs: string[]) => { const A = jget<string[]>(DROP_KEY); if (facs.length) A[org] = [...new Set(facs)]; else delete A[org]; jset(DROP_KEY, A); };

/** 'YYYY-MM-DD' 에 달·날 더하기 — 국세기본법 제45조의2③(청구 받은 날부터 2개월 안 통지), 제61조·제66조·제68조(통지 받은 날부터 90일 안 이의신청·심사·심판) */
export function dateAdd(s: string, months: number, days = 0): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? ''); if (!m) return '';
  const y = +m[1], mo = +m[2] - 1 + months, d = +m[3];
  const last = new Date(y, mo + 1, 0).getDate();   /* 12-31 + 2개월 = 2월 말일(민법 제160조③ — 해당 날이 없으면 그 달 말일) */
  const t = new Date(y, mo, Math.min(d, last) + days);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}
export const daysLeft = (to: string, from: string) => Math.round((new Date(to).getTime() - new Date(from).getTime()) / 864e5);
/** 글자 날짜 고르기 — 2026-12-20, 2026.12.20, 20261220, 26.12.20 */
export function parseDay(s: string): string {
  const t = String(s ?? '').trim(); let m = /^(\d{4})\D?(\d{1,2})\D?(\d{1,2})\D?$/.exec(t) ?? /^(\d{2})\D(\d{1,2})\D(\d{1,2})\D?$/.exec(t); if (!m) return '';
  const y = m[1].length === 2 ? 2000 + +m[1] : +m[1], mo = +m[2], d = +m[3]; if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** 줄 날짜가 든 신고서 키(`${해}-${기}|${예정 0·확정 1}`) */
export const rowKey = (d: string) => { const y = +String(d).slice(0, 4), m = +String(d).slice(5, 7); return `${y}-${m <= 6 ? 1 : 2}|${(m - 1) % 6 < 3 ? 0 : 1}`; };
/** 이미 낸 신고서에 든 줄인가 — 예정 신고서가 따로 없는 기(확정 하나에 6개월)는 확정을 냈으면 6개월 모두 낸 것 */
export function rowSent(d: string, S: QSent, keys: Set<string>): boolean {
  const k = rowKey(d); if (S[k]?.sent) return true;
  const [h] = k.split('|'); return k.endsWith('|0') && !keys.has(k) && !!S[`${h}|1`]?.sent;
}
/** 세무서가 인정하지 않은 시설(일부 인정·거부 기록에 고른 시설) — 시설 → 그 판단을 받은 분기 키 */
export function refused(S: QSent): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const [k, x] of Object.entries(S)) if (x.sent && (x.res === 'part' || x.res === 'deny')) for (const f of x.facs ?? []) m.set(f, [...(m.get(f) ?? []), k]);
  return m;
}
