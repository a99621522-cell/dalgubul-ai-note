/** 분기(신고서)별 경정청구 서류 — 운영자 지시 2026-12-03 '부가가치세 경정신고 시 필요한 서류와 양식을 조사해서 분기별로 세무서에 경정에 필요한 서류를 작성해서 다운 받을 수 있도록'.
 *  지난 신고서 한 장(예정 = 1~3·7~9월, 확정 = 4~6·10~12월 — 한 분기)마다 폴더 하나:
 *   00 제출 안내(홈택스 경로·기한·붙일 것 점검표) · 01 경정청구서(국세기본법 시행규칙 별지 제16호의2서식) · 02 경정 후 신고서 칸(부가가치세법 시행규칙 별지 제21호서식)
 *   03 공제받지 못할 매입세액 명세서 경정 후(별지 제22호서식) · 04 매입처별 세금계산서합계표 밑자료(별지 제39호서식(1)) · 05 경정청구 사유서 · 06 세금계산서별 근거(엑셀)
 *  새 계산 없음 — 값은 caseCorrDocs(고친 값)·caseQuarters(그 신고기간 매입 건)와 올린 신고서에서 읽은 숫자 그대로. 판정은 참고이며 기관의 판단이 아니다. */
import { csvSafe, fmt, zipStore, lawUrl, ndBasis, VAT_BUILD, type Data, type Org, type Basis } from './vat_rules';
import type { Works } from './vat_works';
import type { CtrCtx } from './vat_contracts';
import { corrReason, type CorrDoc } from './vat_diag';
import type { CbRow, QCase, Split, NextFin } from './vat_casebook';
import { saleSrc } from './vat_casebook';
import { claimFormPdf, reasonDocPdf, cellName, koDate, type Kit, type Att } from './vat_claimform';
import { xlsxBlob } from './xlsx_write';
type Cell = string | number | null | undefined;
import type { FiledDoc } from './vat_unlock';

export type QFile = { name: string; data: string | Uint8Array };
/** 사용료 수입과 신고 과세표준의 과세기간별 대조(vat_review salesCmp — 운영자 2026-12-08 평가 6): exp 는 과세 시설 공급가액(실적 또는 세입예산 ÷ 2 ÷ 1.1 어림), filed 는 신고서 과세 매출 공급가액, base 는 과세표준 명세 업종 줄 */
export type SalesCmp = { k: string; facs: { fac: string; exp: number; src: '실적' | '실적표' | '유료 전' | '첫 유료' | '예산 어림' }[]; exp: number; est: boolean; filed: number | null; base: { code: string; label: string; amt: number }[]; diff: number | null; part?: boolean };   /* part — 그 과세기간에 확정신고서가 아직 없음(예정 신고분만, 2026-12-13 여덟 번째 검토): 반기 수입과 석 달 신고를 견주지 않는다 */
export type QItem = { key: string; folder: string; label: string; c: CorrDoc; q?: QCase };

const won = (v: number | null | undefined) => v == null ? '' : v < 0 ? `△${fmt(-v)}` : fmt(v);
const bizno = (s: string) => { const d = (s || '').replace(/\D/g, ''); return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : s; };
const bin = async (b: Blob | null) => b ? new Uint8Array(await b.arrayBuffer()) : null;
const csv = (rows: (string | number)[][]) => '﻿' + rows.map(r => r.map(v => { const s = csvSafe(String(v ?? '')); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\r\n') + '\r\n';
/** 법정신고기한(토·일이면 다음 월요일 — 공휴일은 반영하지 않음) */
function legalDue(y: number, h: number, pre: boolean): string { const [yy, mm] = h === 1 ? (pre ? [y, 4] : [y, 7]) : (pre ? [y, 10] : [y + 1, 1]); const d = new Date(yy, mm - 1, 25); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
const claimDue = (y: number, h: number) => h === 1 ? `${y + 5}-07-25` : `${y + 6}-01-25`;   /* 예정신고분도 확정신고기한부터 5년(서면법규과-385) */
/** 확정신고기한이 주말이라 뒤로 밀린 과세기간 — 경정청구 기한은 25일 기준(하루 이틀 이르게)으로 적었다는 말(2026-12-17 5차 검토) */
const cdNote = (y: number, h: number) => { const ld = legalDue(y, h, false); return ld.slice(8) === '25' ? '' : ` — 확정신고기한(${koDate(ld)})이 주말이라 뒤로 밀렸지만 경정청구 기한은 25일 기준으로 하루 이틀 이르게 적음(안전한 쪽)`; };
const days = (to: string, today: string) => Math.round((new Date(to).getTime() - new Date(today).getTime()) / 864e5);

/** 분기 이름 — 신고서의 신고기간 달로(확정신고가 6개월을 덮으면 1~6월) */
function months(c: CorrDoc, q?: QCase): [number, number] { if (q) return [q.d.from, q.d.to]; const h = Number(c.k.split('-')[1]); const pre = /예정/.test(c.kind); return h === 1 ? (pre ? [1, 3] : [4, 6]) : (pre ? [7, 9] : [10, 12]); }
function qName(from: number, to: number): string { if (to - from === 2) return `${Math.ceil(to / 3)}분기`; return `${from}~${to}월`; }

/** 고친 신고서(caseCorrDocs) → 분기 목록(오래된 순). 돌려받을 세액이 있는 신고서만 */
export function quarterItems(M: Map<string, CorrDoc[]>, Q: Map<string, QCase>): QItem[] {
  const out: QItem[] = [];
  for (const [key, L] of [...M].sort((a, b) => a[0].localeCompare(b[0]))) for (const c of L) { if (c.delta <= 0) continue;
    const q = Q.get(key); const [y, h] = c.k.split('-').map(Number); const [f, t] = months(c, q);
    const label = `${y}년 ${qName(f, t)} — 제${h}기 ${c.kind}신고(${f}~${t}월)`;
    out.push({ key, label, folder: `${y}년_${qName(f, t).replace('~', '-')}_제${h}기_${c.kind}(${f}-${t}월)`, c, q }); }
  return out;
}

/** 공급받는자 번호를 꼭 확인할 분기 — 당초 신고에 없던 세금계산서(추가분)를 (10)에 더하는 분기만.
 *  나머지 분기는 당초 신고 (10)에 들어간 세금계산서 안에서 (17) 불공제를 (18) 공제로 옮기므로 번호를 따로 확인하지 않는다(운영자 2026-12-03). */
export type AddCheck = { k: string; label: string; add: number; claim: number; cdue: string; left: number; sups: { sup: string; sreg: string; claim: number }[]; nSup: number };
export function addChecks(items: QItem[]): AddCheck[] {
  return items.filter(it => (it.q?.split.add ?? 0) > 0).map(it => { const S = bySup(it.q).sort((a, b) => b.claim - a.claim);
    return { k: it.c.k, label: it.label, add: it.q!.split.add, claim: it.c.delta, cdue: it.q!.cdue, left: it.q!.left, sups: S.slice(0, 6).map(x => ({ sup: x.sup, sreg: bizno(x.sreg), claim: x.claim })), nSup: S.length }; });
}

/* ── 02 경정 후 부가가치세 신고서 칸(별지 제21호서식) ── */
const SALES: [number, string][] = [[1, '과세 세금계산서 발급분'], [2, '과세 매입자발행 세금계산서'], [3, '과세 신용카드·현금영수증 발행분'], [4, '과세 기타(정규영수증 외 매출분)'], [5, '영세율 세금계산서 발급분'], [6, '영세율 기타'], [7, '예정신고 누락분'], [8, '대손세액 가감'], [9, '합계']];
const BUYS: [number, string][] = [[10, '세금계산서 수취분 — 일반매입'], [11, '세금계산서 수취분 — 수출기업 수입분 납부유예'], [12, '세금계산서 수취분 — 고정자산 매입'], [13, '예정신고 누락분'], [14, '매입자발행 세금계산서'], [15, '그 밖의 공제매입세액'], [16, '합계 (10)−(11)+(12)+(13)+(14)+(15)'], [17, '공제받지 못할 매입세액'], [18, '차감계 (16)−(17)']];
type FRow = { n: number; label: string; a0: number | null; t0: number | null; a1: number | null; t1: number | null };
/** 칸별 당초 → 경정 후. 세액은 CorrDoc 의 고친 값, 금액(공급가액)은 매입 목록의 공급가액 비례(splitGain)로 — 모르면 빈칸 */
export function filingRows(c: CorrDoc, d?: FiledDoc, q?: QCase): { sales: FRow[]; buys: FRow[]; pay0: number | null; pay1: number | null; due0: number | null; due1: number | null; pen: number | null } {
  const cell = (n: number) => d?.cells[n] ?? null; const fix = new Map(c.cells.map(x => [x.n, x]));
  const t0 = (n: number) => fix.get(n)?.before ?? cell(n)?.tax ?? null; const t1 = (n: number) => { const x = fix.get(n); return x ? x.after : t0(n); };
  const a0 = (n: number) => fix.get(n)?.amt ?? cell(n)?.amt ?? null;
  const sp = q?.split; const add = sp ? sp.addFullAmt : null, cut = sp?.cutAmt ?? null, card = sp?.cardAmt ?? 0;   /* (10)·(16)에는 새로 넣는 세금계산서의 공급가액 전부, (17)에는 그 면세 몫 */
  const a1 = (n: number): number | null => { const a = a0(n); if (t1(n) === t0(n)) return a;
    if ((n === 4 || n === 9) && c.sale) return (a ?? 0) + c.sale.amt;   /* 함께 고치는 매출(confirmed.amend) */
    if (n === 15) return (a ?? 0) + card;
    if (n === 10) return a != null && add != null ? a + add : null;
    if (n === 16) return a != null && (add != null || !sp?.add) ? a + (add ?? 0) + card : null;
    if (n === 17) return a != null && cut != null ? a - cut + (sp?.addNdAmt ?? 0) : null;
    if (n === 18) { const x = a1(16), y = a1(17); return x != null && y != null ? x - y : null; }
    return null; };
  const row = (n: number, label: string): FRow => ({ n, label, a0: a0(n), t0: t0(n), a1: a1(n), t1: t1(n) });
  const due0 = c.due ?? d?.due ?? null;
  return { sales: SALES.map(([n, l]) => row(n, l)), buys: BUYS.map(([n, l]) => row(n, l)), pay0: c.payBefore, pay1: c.payAfter, due0, due1: due0 == null ? null : due0 - c.delta, pen: c.pen ?? d?.pen ?? null };
}

/** PDF 공통 — A4 세로 표 */
async function tablePdf(K: Kit, title: string, sub: string[], blocks: { h: string; head: string[]; widths: number[]; rows: string[][]; bold?: number[] }[], foot: string[]): Promise<void> {
  const { doc, text, width, lines, MM, INK, MUTED } = K; const PW = 210 * MM, PH = 297 * MM, X0 = 14 * MM, W = 182 * MM;
  let pg = doc.addPage([PW, PH]); let y = PH - 16 * MM;
  const need = (h: number) => { if (y - h < 16 * MM) { pg = doc.addPage([PW, PH]); y = PH - 16 * MM; } };
  const para = (t: string, size = 9.5, bold = false, color = INK) => { for (const ln of lines(t, size, W)) { need(size * 1.5); text(pg, ln, { x: X0, y: y - size, size, color }, bold); y -= size * 1.5; } };
  text(pg, title, { x: (PW - width(title, 15)) / 2, y: y - 15, size: 15 }, true); y -= 10 * MM;
  for (const s of sub) para(s, 9.5); y -= 3 * MM;
  for (const b of blocks) { need(14 * MM); para(b.h, 10.5, true); y -= 1 * MM; const cw = b.widths.map(w => w * W / b.widths.reduce((s, x) => s + x, 0));
    /* 숫자 칸은 줄을 바꾸지 않는다 — 칸보다 넓으면 글자를 줄여 한 줄로(2,669,350,40 / 0 처럼 끊겨 읽히던 것, 2026-12-03 검사) */
    const isNum = (t: string, i: number, head: boolean) => !head && i > 0 && /^[△\d,.%-]+$/.test(t);
    const fit = (t: string, w: number) => { let z = 8.8; while (z > 6 && width(t, z) * 1.04 > w - 3 * MM) z -= 0.2; return z; };
    const trow = (r: string[], head = false, bold = false) => { const ls = r.map((t, i) => isNum(t, i, head) ? [t] : lines(t, 8.8, cw[i] - 3 * MM)); const h = Math.max(6.4 * MM, Math.max(...ls.map(l => l.length)) * 8.8 * 1.35 + 2.6 * MM); need(h); let x = X0;
      r.forEach((t, i) => { pg.drawRectangle({ x, y: y - h, width: cw[i], height: h, color: head ? K.rgb(0.94, 0.94, 0.94) : undefined, borderColor: INK, borderWidth: 0.5 });
        const num = isNum(t, i, head); const z = num ? fit(t, cw[i]) : 8.8;
        ls[i].forEach((ln, j) => text(pg, ln, { x: num ? x + cw[i] - 1.5 * MM - width(ln, z) * (head || bold ? 1.04 : 1) : head ? x + (cw[i] - width(ln, 8.8)) / 2 : x + 1.5 * MM, y: y - 1.3 * MM - 8.8 - j * 8.8 * 1.35, size: z }, head || bold));
        x += cw[i]; }); y -= h; };
    trow(b.head, true); b.rows.forEach((r, i) => trow(r, false, (b.bold ?? []).includes(i))); y -= 5 * MM; }
  for (const f of foot) para(f, 8.5, false, MUTED);
}

async function filingPdf(K: Kit, it: QItem, org: string, reg: string): Promise<void> {
  const { c, q } = it; const R = filingRows(c, q?.d, q); const [y, h] = c.k.split('-').map(Number);
  const r4 = (x: FRow) => [cellName(x.n, x.label), won(x.a0), won(x.t0), won(x.a1), won(x.t1)];
  return tablePdf(K, '경정 전·후 과세표준 및 세액 — 신고서 칸별', [`경정청구서에 적어야 하는 경정 전·후의 과세표준 및 세액(국세기본법 시행령 제25조의3 제1항 제2·3호)을 일반과세자 부가가치세 ${c.kind}신고서 지금 서식(부가가치세법 시행규칙 [별지 제21호서식] <개정 2026. 3. 20.> — 홈택스 경정청구 화면과 출력 신고서가 쓰는 서식)의 칸 번호대로 나란히 적었습니다. 2025-07-04 전 서식으로 낸 신고도 이 번호로 옮겨 적었습니다.`, `사업자: ${org} · 사업자등록번호 ${bizno(c.reg || reg)} · 과세기간 ${y}년 제${h}기 · 신고 구분 ${c.kind} · 당초 신고서 파일 ${c.file}`],
    [{ h: '과세표준 및 매출세액', head: ['칸', '당초 금액', '당초 세액', '경정 후 금액', '경정 후 세액'], widths: [64, 29, 29, 29, 29], rows: R.sales.map(r4), bold: [8] },
     { h: '매입세액', head: ['칸', '당초 금액', '당초 세액', '경정 후 금액', '경정 후 세액'], widths: [64, 29, 29, 29, 29], rows: R.buys.map(r4), bold: [6, 8] },
     { h: '납부(환급)세액', head: ['항목', '당초', '경정 후'], widths: [92, 44, 44], rows: [['납부(환급)세액 = 매출세액 (9) − 매입세액 (18)', won(R.pay0), won(R.pay1)], ...(R.pen != null ? [['가산세액 계', won(R.pen), won(R.pen)]] : []), ...(R.due0 != null ? [['차감·가감하여 납부할 세액(환급받을 세액)', won(R.due0), won(R.due1)]] : []), ['돌려받을 세액(차이)', '', won(c.delta)]], bold: [1 + (R.pen != null ? 1 : 0) + (R.due0 != null ? 1 : 0)] }],
    [c.sale ? `매출 쪽은 (4) 기타(정규영수증 외 매출분)·(9) 합계에 그 과세기간 신고에서 빠뜨린 사용료 공급가액 ${fmt(c.sale.amt)}원·매출세액 ${fmt(c.sale.tax)}원을 더했습니다(${c.sale.facs.map(x => `${x.fac} — ${saleSrc(x)}`).join(', ')}; 카드·현금영수증으로 받은 몫은 (3) 칸으로 옮겨 적음). 가산세는 당초 신고 그대로입니다 — 고친 뒤에도 환급이라 덜 낸 세액이 없습니다.` : '매출 쪽 칸과 가산세는 당초 신고 그대로입니다.', ...((q?.split.add ?? 0) > 0 ? [`(10)에 더하는 몫과 (17)에서 빼는 몫의 나눔: 근거 세금계산서 가운데 세액 작은 것부터 당초 신고 (10) 세액 안에 드는 것은 "당초 신고에 넣어 불공제했던 것"으로 보아 (17)에서 빼고, 세액 합이 당초 (10)을 넘어 당초 신고에 들어갈 수 없는 세금계산서는 (10)에 세액 전부를 더하고 공제하지 않는 몫은 (17)에 더했습니다(${q!.split.addLand + q!.split.addFree > 0 ? `공사 내역서 공종대로 ${[q!.split.addLand ? '토지 조성·철거 몫 03 명세서 ⑥' : '', q!.split.addFree ? '무료 구역 몫 ⑤' : '', q!.split.addNd - q!.split.addLand - q!.split.addFree > 0 ? '같이 쓰는 공종의 면세 몫 3-1 안분' : ''].filter(Boolean).join(', ')}` : '면세 몫 — 03 명세서 3-1 공통매입세액 안분'}). 이 나눔이 달라져도 (18)과 돌려받을 세액은 같습니다.`] : [])]);   /* 02 는 세무서에 내는 서류 — 채우세요·옮겨 적으세요 같은 담당자 안내와 면책 문구는 00 안내로(2026-12-13 네 번째 검토) */
}

/* ── 03 공제받지 못할 매입세액 명세서(별지 제22호서식) ── */
export const ND: [number, string][] = [[1, '① 필요적 기재사항 누락 등'], [2, '② 사업과 직접 관련 없는 지출'], [3, '③ 개별소비세법 제1조 제2항 제3호에 따른 자동차 구입·유지 및 임차'], [4, '④ 기업업무추진비 및 이와 유사한 비용 관련'], [5, '⑤ 면세사업등 관련'], [6, '⑥ 토지의 자본적 지출 관련'], [7, '⑦ 사업자등록 전 매입세액'], [8, '⑧ 금·구리 스크랩 거래계좌 미사용 관련 매입세액']];
export function ndRows(c: CorrDoc, d?: FiledDoc, cutAmt?: number | null, full?: number | null, sp?: Split): { n: number; label: string; n0: number | null; a0: number | null; t0: number | null; n1: number | null; a1: number | null; t1: number | null }[] {
  const after = new Map<number, number | null>(); for (const p of c.parts) for (const r of p.rows) { const m = r.label.match(/^([①-⑧])/); if (m) after.set('①②③④⑤⑥⑦⑧'.indexOf(m[1]) + 1, r.after); }
  const R = ND.map(([n, label]) => { const x = d?.nd?.reasons[n]; const t0 = x?.tax ?? null; return { n, label, n0: x?.n ?? null, a0: x?.amt ?? null, t0, n1: x?.n ?? null as number | null, a1: x?.amt ?? null as number | null, t1: after.has(n) ? after.get(n)! : t0 }; });
  /* 경정 후 공급가액 — 줄어든 세액만큼 (17)에서 뺀 공급가액(02 신고서 칸의 (17) 경정 후 금액과 같은 값)을 사유별 세액 감소에 비례해 나눔. 모르면 빈칸.
     경정 후 매수 — 세액을 전부 공제로 옮긴 세금계산서(full 장)만 당초 매수에서 빼고, 과세 몫만 옮긴 세금계산서는 불공제에 남으므로 그대로 센다(2026-12-08 분기 서류 재검토 — 빈칸이던 것). 바뀐 줄이 둘 이상이면 어느 줄에서 뺄지 몰라 비움 */
  /* 당초 신고에 없던 세금계산서에서 더한 몫(⑥ 토지 조성·⑤ 무료 구역 — casebook Split.addLand·addFree)은 빼고 줄어든 몫만 cutAmt 로 나눔 */
  const inc = (n: number) => n === 6 ? { t: sp?.addLand ?? 0, a: sp?.addLandAmt ?? 0, k: sp?.addLandN ?? 0 } : n === 5 ? { t: sp?.addFree ?? 0, a: sp?.addFreeAmt ?? 0, k: sp?.addFreeN ?? 0 } : { t: 0, a: 0, k: 0 };
  const dn = R.map(r => r.t0 != null && r.t1 != null ? (r.t0 ?? 0) - (r.t1 - inc(r.n).t) : 0); const D = dn.reduce((a, b) => a + b, 0); const one = dn.filter(Boolean).length === 1;
  R.forEach((r, i) => { const x = inc(r.n); if (!dn[i] && !x.t) return;
    if (dn[i]) { r.n1 = r.t1 === 0 ? 0 : one && full != null && r.n0 != null ? (r.n0 - full >= 1 ? r.n0 - full : r.n0) : null;   /* 당초 매수가 옮긴 장수보다 적으면(당초 신고에 묶어 1매 등으로 적음) 세액이 남는 칸을 0매로 만들지 않고 당초 매수 그대로(2026-12-13 네 번째 검토 — 2024년 제1기 예정) */ r.a1 = r.t1 === 0 ? 0 : r.a0 != null && cutAmt != null && D > 0 ? r.a0 - Math.round(cutAmt * dn[i] / D) : null; }
    else { r.n1 = r.n0 ?? 0; r.a1 = r.a0 ?? 0; }
    if (x.t) { r.n1 = r.n1 == null ? null : r.n1 + x.k; r.a1 = r.a1 == null ? null : r.a1 + x.a; } });
  return R;
}
/** 세액을 전부 공제로 옮긴 세금계산서 수(같은 승인번호는 한 장, 합계표 보완 줄·카드 제외) — 03 명세서 경정 후 매수 */
function fullMoved(q?: QCase): number { const K = new Set<string>(); for (const r of q?.rows ?? []) { if (r.card || r.sum || !(r.tax > 0) || r.claim < r.tax) continue; K.add(r.apno || `${r.sreg || r.sup}|${r.d}|${(r.desc ?? '').replace(/\s+/g, '')}`); } return K.size; }
function hasNd(it: QItem): boolean { return !!it.q?.d.nd || it.c.parts.length > 0; }
const lastDay = (y: number, m: number) => new Date(y, m, 0).getDate();
const ratio = (v: number | null | undefined) => v == null ? '' : String(Math.round(v * 10000) / 10000);
/** 지금 홈택스가 쓰는 서식([별지 제22호서식] <개정 2014.3.14>, 2026-12-03 홈택스 출력 신고서로 확인)의 순서·칸 그대로 — 1. 제출자 인적사항 · 2. 명세(매수·공급가액·매입세액) · 3. 안분 · 4. 정산 · 5. 재계산 */
async function ndPdf(K: Kit, it: QItem, org: string, reg: string): Promise<void> {
  const { c, q } = it; const d = q?.d; if (!hasNd(it)) return; const [y, h] = c.k.split('-').map(Number); const [f, t] = months(c, q);
  const R = ndRows(c, d, q?.split.cutAmt ?? null, fullMoved(q), q?.split); const sum = (k: 'n0' | 'n1' | 'a0' | 'a1' | 't0' | 't1') => R.some(r => r[k] != null) && R.every(r => r[k] != null || r.t0 == null) ? R.reduce((s, r) => s + (r[k] ?? 0), 0) : null;
  const num = (v: number | null) => v == null ? '' : fmt(v);
  type B = { h: string; head: string[]; widths: number[]; rows: string[][]; bold?: number[] };
  const blocks: B[] = [
    { h: '1. 제출자 인적사항', head: ['상호(법인명)', '성명(대표자)', '사업자등록번호'], widths: [40, 30, 30], rows: [[org, c.rep ?? '', bizno(c.reg || reg)]] },
    { h: '2. 공제받지 못할 매입세액 명세(세금계산서) — 당초 → 경정 후', head: ['매입세액 불공제 사유', '당초 매수', '당초 공급가액', '당초 매입세액', '경정 후 매수', '경정 후 공급가액', '경정 후 매입세액'], widths: [44, 11, 27, 26, 11, 27, 26],
      rows: [...R.map(r => [r.label, num(r.n0), won(r.a0), won(r.t0), r.t1 === r.t0 ? num(r.n0) : num(r.n1), won(r.a1), won(r.t1)]), [(q ? q.split.addNd - q.split.addLand - q.split.addFree : 0) > 0 ? '⑨ 합계(신고서 (17) = ⑨ + 3-1 ⑭)' : '⑨ 합계 → 신고서 (17)', num(sum('n0')), won(sum('a0')), won(sum('t0')), num(sum('n1')), won(sum('a1')), won(sum('t1'))]], bold: [8] }];
  const sp3 = q?.split; const cN = (x: { nd: number; land?: number; free?: number }) => x.nd - (x.land ?? 0) - (x.free ?? 0); if (sp3 && sp3.addNd - sp3.addLand - sp3.addFree > 0 && sp3.nd.some(x => cN(x) > 0)) blocks.push({ h: `3-1. 공통매입세액 안분 계산명세(경정 — 당초 신고에 없던 세금계산서분, 안분 기준 ${ndBasis(sp3.nd).how}: ${ndBasis(sp3.nd).art})`, head: ['시설', '⑩ 공급가액', '⑪ 세액', '면세 비율(1 − 과세 몫)', '⑭ 불공제 매입세액'], widths: [64, 30, 30, 26, 30],
    rows: (() => { const L = sp3.nd.filter(x => cN(x) > 0).map(x => { const sh = 1 - cN(x) / x.tax; const am = x.amt - (x.landAmt ?? 0) - (x.freeAmt ?? 0), tx = x.tax - (x.land ?? 0) - (x.free ?? 0); return [ndBasis(sp3.nd).art.includes('·') ? `${x.fac}${x.pm ? ' — 과세기간 공급가액 비율(제1항)' : ' — 사용 면적 비율(제4항)'}` : x.fac, won(am), won(tx), ratio(tx > 0 ? cN(x) / tx : 1 - sh), won(cN(x))]; }); return [...L, ['합계 → 신고서 (17)에 더하는 세액', won(sp3.nd.filter(x => cN(x) > 0).reduce((s, x) => s + x.amt - (x.landAmt ?? 0) - (x.freeAmt ?? 0), 0)), won(sp3.nd.filter(x => cN(x) > 0).reduce((s, x) => s + x.tax - (x.land ?? 0) - (x.free ?? 0), 0)), '', won(sp3.addNd - sp3.addLand - sp3.addFree)]]; })(), bold: [sp3.nd.filter(x => cN(x) > 0).length] });
  const m = d?.nd?.common; const fixed = (sec: RegExp) => c.parts.filter(p => sec.test(p.sec)).flatMap(p => p.rows.filter(r => !/^[①-⑧]/.test(r.label)).map(r => [`${r.label}(경정)`, won(r.before), won(r.after)]));
  if (m && [m.sup, m.tax, m.nd].some(v => v)) blocks.push({ h: '3. 공통매입세액 안분 계산명세(당초 신고 값)', head: ['⑩ 공급가액', '⑪ 세액', '⑫ 총공급가액 등', '⑬ 면세공급가액 등', '⑭ 불공제 매입세액 [⑪×(⑬÷⑫)]'], widths: [20, 20, 20, 20, 20], rows: [[won(m.sup), won(m.tax), won(m.total), won(m.exempt), won(m.nd)]] });
  const st = d?.nd?.settle; if (st && [st.tax, st.ndAll, st.prev, st.add].some(v => v)) blocks.push({ h: '4. 공통매입세액의 정산 명세(당초 신고 값)', head: ['⑮ 총공통매입세액', '⑯ 면세사업등 확정비율', '⑰ 불공제 매입세액 총액(⑮×⑯)', '⑱ 기 불공제 매입세액', '⑲ 가산 또는 공제되는 매입세액(⑰−⑱)'], widths: [20, 20, 20, 20, 20], rows: [[won(st.tax), ratio(st.ratio), won(st.ndAll), won(st.prev), won(st.add)]] });
  const rc = d?.nd?.recalc; if (rc && [rc.tax, rc.add].some(v => v)) blocks.push({ h: '5. 납부세액 또는 환급세액 재계산 명세(당초 신고 값)', head: ['⑳ 해당 재화의 매입세액', '21 경감률', '22 증가 또는 감소된 면세공급가액(사용면적) 비율', '23 가산 또는 공제되는 매입세액'], widths: [25, 25, 25, 25], rows: [[won(rc.tax), ratio(rc.rate), ratio(rc.delta), won(rc.add)]] });
  const ex = fixed(/안분|정산|재계산/); if (ex.length) blocks.push({ h: '3~5 가운데 고친 줄(당초 → 경정 후)', head: ['항목', '당초', '경정 후'], widths: [100, 40, 40], rows: ex });
  return tablePdf(K, '공제받지 못할 매입세액 명세서', ['■ 부가가치세법 시행규칙 [별지 제22호서식] <개정 2014.3.14> — 홈택스가 지금 쓰는 서식의 칸 순서대로, 경정 후 값을 함께 적었습니다.', `${y}년 ${h}기 ( ${y}년 ${String(f).padStart(2, '0')}월 01일 ~ ${y}년 ${String(t).padStart(2, '0')}월 ${lastDay(y, t)}일 ) · ${c.kind}신고`],
    blocks, [`과세사업(사용료를 과세 매출로 신고하는 시설)에 쓴 매입세액을 불공제 사유에서 빼 공제받는 매입세액 (18)로 옮긴 값입니다(부가가치세법 제38조·제39조).${(q?.split.addNd ?? 0) > 0 ? ` 당초 신고에 없던 세금계산서(04 밑자료의 추가분)는 세액 전부를 (10)에 더하고 공제하지 않는 몫을 (17)에 더합니다 — ${q!.split.addLand + q!.split.addFree > 0 ? `공사 내역서 공종대로 ${[q!.split.addLand ? '토지 조성·철거 몫은 ⑥' : '', q!.split.addFree ? '무료 구역 몫은 ⑤' : '', q!.split.addNd - q!.split.addLand - q!.split.addFree > 0 ? '같이 쓰는 공종의 면세 몫은 3-1 안분' : ''].filter(Boolean).join(', ')}` : '그 면세 몫은 3-1 안분'}${q!.split.addNd - q!.split.addLand - q!.split.addFree > 0 ? ' — 신고서 (17) 경정 후 = ⑨ 합계 + 3-1 ⑭' : ''}.` : ''}`, `경정 후 매수는 세액을 전부 공제로 옮긴 세금계산서만 뺀 수입니다 — 과세 몫만 옮긴 세금계산서는 불공제에 남아 그대로 셉니다.${R.some(r => r.t1 !== r.t0 && r.n1 == null) ? ' 경정 후 매수가 빈 칸인 줄은 불공제 사유가 둘 이상 바뀌어 사유별 매수를 나누지 않은 줄입니다.' : ''} 경정 후 공급가액은 02 신고서 (17) 경정 후 금액과 같은 값을 사유별로 나눈 것입니다.`]);
}

/* ── 04 매입처별 세금계산서합계표(별지 제39호서식(1)) 밑자료 ── */
type Sup = { sreg: string; sup: string; n: number; amt: number; tax: number; claim: number; e: number; nw: number; tot: number /* 당초 신고에 없던 것으로 본 줄 수·전체 줄 수(04 의 구분 칸) */ };
/* 04 는 세금계산서 줄만 — 카드 줄은 04b 수령명세서 밑자료(2026-12-07 서류 재검토: 지방자치단체구매카드 매입을 합계표 밑자료에 적던 것) */
/* 매수는 세금계산서 수 — 같은 승인번호의 줄(한 세금계산서를 나눠 지급한 e호조 줄)은 한 장으로 센다(2026-12-07 재검토 4차: 합계표 매수보다 많이 적히던 것) */
function bySup(q?: QCase, card = false): Sup[] { const m = new Map<string, Sup & { ap: Set<string>; dk: Set<string>; nk: Set<string> }>(); const dk = (d: string | undefined, r: CbRow) => `${d ?? ''}|${(r.desc ?? '').replace(/\s+/g, '')}`; const NW = new Set(q?.split.newRows ?? []);
  for (const r of q?.rows ?? []) { if (!!r.card !== card) continue; const k = r.sreg || r.sup; const x = m.get(k) ?? { sreg: r.sreg, sup: r.sup, n: 0, amt: 0, tax: 0, claim: 0, e: 0, nw: 0, tot: 0, ap: new Set<string>(), dk: new Set<string>(), nk: new Set<string>() }; x.tot++; if (NW.has(r)) x.nw++; if (r.apno) { x.ap.add(r.apno); x.dk.add(dk(r.d, r)); if (r.dpay) x.dk.add(dk(r.dpay, r)); } else if (!r.sum) x.nk.add(dk(r.d, r)); x.amt += r.amt; x.tax += r.tax; x.claim += r.claim; m.set(k, x); }
  /* 승인번호 없는 줄은 같은 날·같은 적요면 한 장(한 세금계산서를 사업·회계로 나눠 지급), 승인번호 있는 줄과 같은 날(지급일 포함)·같은 적요면 그 장에 들어감 */
  return [...m.values()].map(({ ap, dk: D, nk, ...x }) => ({ ...x, n: ap.size + [...nk].filter(k => !D.has(k)).length, e: ap.size })).sort((a, b) => b.claim - a.claim); }
async function listPdf(K: Kit, it: QItem, org: string, reg: string): Promise<string | null> {
  const { c, q } = it; const S = bySup(q); if (!S.length) return null; const [y, h] = c.k.split('-').map(Number);
  const T = (L: Sup[]) => [L.length, L.reduce((s, x) => s + x.n, 0), L.reduce((s, x) => s + x.amt, 0), L.reduce((s, x) => s + x.tax, 0)];
  const anyAp = S.some(s => s.e > 0); const E = S.filter(s => s.e === s.n), P = S.filter(s => s.e < s.n);
  const sp = q?.split; const added = (sp?.add ?? 0) > 0; const d = q?.d; const gubun = (s: Sup) => s.nw === 0 ? '당초 신고분으로 봄' : s.nw === s.tot ? '추가(당초 신고에 없음)' : '일부 추가'; const t10 = (d?.cells[10]?.tax ?? 0) + (d?.cells[12]?.tax ?? 0), a10 = (d?.cells[10]?.amt ?? 0) + (d?.cells[12]?.amt ?? 0);
  const fm = (r: (string | number)[]) => r.map((v, i) => i > 1 && typeof v === 'number' ? fmt(v) : String(v));
  const sumRows: string[][] = [fm(['이번 청구의 근거 세금계산서 전체', ...T(S)])];
  if (anyAp) sumRows.push(fm(['  그 가운데 전자세금계산서(승인번호 있음)', ...T(E)]), fm(['  그 가운데 승인번호를 적지 못한 것(지출 자료에 없음)', ...T(P)]));
  sumRows.push(['당초 신고 세금계산서 수취분 (10)+(12)', '', '', fmt(a10), fmt(t10)]);
  if (added) { sumRows.push(['당초 신고에 없던 세금계산서 — 이번에 (10)에 더함(합계표에 적는 것)', '', sp!.addN ? String(sp!.addN) : '', fmt(sp!.addFullAmt), fmt(sp!.addFull)]);
    if (sp!.addNd > 0) { const cn = sp!.addNd - sp!.addLand - sp!.addFree; if (sp!.addLand > 0) sumRows.push(['  그 가운데 토지 조성·철거 몫 → (17) 명세서 ⑥ 토지의 자본적 지출 관련', '', '', fmt(sp!.addLandAmt), fmt(sp!.addLand)]); if (sp!.addFree > 0) sumRows.push(['  그 가운데 무료 구역 몫 → (17) 명세서 ⑤ 면세사업등 관련', '', '', fmt(sp!.addFreeAmt), fmt(sp!.addFree)]); if (cn > 0) sumRows.push([`  그 가운데 ${sp!.addLand + sp!.addFree > 0 ? '같이 쓰는 공종의 ' : ''}면세 몫 → (17) 공통매입세액 안분(03 명세서 3-1)`, '', '', fmt(sp!.addNdAmt - sp!.addLandAmt - sp!.addFreeAmt), fmt(cn)]); }
    sumRows.push(['  그 가운데 공제 몫 → (18)', '', '', sp!.addAmt != null ? fmt(sp!.addAmt) : '', fmt(sp!.add)]); }
  await tablePdf(K, '매입처별 세금계산서합계표 — 경정청구 밑자료', [`[부가가치세법 시행규칙 별지 제39호서식(1)] ${y}년 제${h}기 ${c.kind}신고(${q?.d.from}~${q?.d.to}월) · 사업자: ${org} · ${bizno(c.reg || reg)}`,
    added ? `이 신고서에는 받은 세금계산서 가운데 신고에 넣지 않은 것(${sp!.addN ? `${sp!.addN}매, ` : ''}세액 ${fmt(sp!.addFull)}원 — 그 가운데 공제 몫 ${fmt(sp!.add)}원)이 있습니다 — 그 세금계산서를 매입처별 세금계산서합계표로 경정청구서와 함께 내 세무서(경정기관)가 경정하면 공제되고, 이때 합계표 가산세는 없습니다(부가가치세법 시행령 제74조 제2호, 같은 법 제60조 제7항 제2호 단서·시행령 제108조 제6항). 아래 목록은 이번 청구의 근거가 된 세금계산서 전체이며, 구분 칸의 「추가」가 당초 신고 합계표에 없던 세금계산서입니다.`   /* 04 는 세무서에 내는 PDF — '빼고 작성하세요' 같은 작업 안내는 00 안내로(2026-12-13 네 번째 검토) */
      : '이 신고서의 세금계산서는 당초 신고 (10)·(16)에 들어 있어 합계표를 새로 낼 필요는 없습니다 — 아래는 고친 매입세액의 근거 목록입니다(증빙으로 첨부).'],
    [{ h: '1. 합계', head: ['구분', '매입처 수', '매수', '공급가액', '세액'], widths: [70, 20, 18, 36, 36], rows: sumRows, bold: [0] },
     { h: `2. 매입처별 명세(세액 큰 순${S.length > 80 ? ', 앞 80곳 — 전체는 같은 폴더 04 CSV' : ''})`, head: ['사업자등록번호', '상호(법인명)', '매수', '공급가액', '세액', '공제로 옮기는 세액', ...(added ? ['구분'] : [])], widths: added ? [26, 44, 10, 26, 24, 24, 26] : [28, 56, 12, 30, 27, 27], rows: S.slice(0, 80).map(s => [bizno(s.sreg), s.sup, String(s.n), fmt(s.amt), fmt(s.tax), fmt(s.claim), ...(added ? [gubun(s)] : [])]) }],
    [anyAp ? '전자세금계산서는 국세청에 전송돼 있어 합계표에 매입처별 명세를 적지 않고 합계만 적고, 그 밖의 세금계산서만 매입처별 명세를 적습니다(별지 제39호서식(1) 작성방법). 승인번호를 적지 못한 줄은 지출 자료에 승인번호가 없거나 여러 업체에 같은 번호가 적혀 있어 쓰지 않은 것이며, 전자세금계산서인지는 홈택스 목록조회로 확인할 수 있습니다. 매수는 세금계산서 수(같은 승인번호의 지급 줄은 한 장)이고, 합계표의 세액 가운데 지출 자료에 없는 몫을 보완한 줄은 매수에 넣지 않았습니다.' + (added ? (sp!.byInv ? ' 구분 칸의 "추가"는 당초 신고의 매입처별 세금계산서합계표에 없던 세금계산서입니다 — 당초 합계표에는 전자세금계산서가 한 장도 없고(전자세금계산서 발급받은 분 소계 0매) 그 밖에 발급받은 세금계산서의 매입처별 명세만 있습니다.' : ' 구분 칸의 "추가"는 세액 합이 당초 신고 (10)을 넘어 당초 신고에 들어갈 수 없는 세금계산서(세액 작은 것부터 당초 신고분으로 봄)입니다 — 홈택스 신고 부속서류의 당초 합계표와 대조해 바로잡습니다.') : '') : '이 목록은 지출 내역(e호조 등)에서 만든 것이라 승인번호를 적지 않았습니다. 전자세금계산서는 합계표에 합계만, 그 밖의 세금계산서는 매입처별 명세를 적습니다(별지 제39호서식(1) 작성방법).',
     `'공제로 옮기는 세액'은 세금계산서 세액 가운데 과세 시설 몫(면적·공급가액 비율)입니다. 그 합에서 당초 신고에서 이미 공제받은 몫을 뺀 것${(sp?.card ?? 0) > 0 ? `에 신용카드매출전표 몫 ${fmt(sp!.card)}원(04b)을 더한 것` : ''}이 돌려받을 세액(${fmt(c.delta)}원)입니다.`]);
  const rows: (string | number)[][] = [['과세기간', '신고 구분', '매입처 사업자등록번호', '상호', '매수', '승인번호 있는 매수', '공급가액', '세액', '공제로 옮기는 세액', ...(added ? ['구분'] : [])]];
  for (const s of S) rows.push([`${y}년 제${h}기`, c.kind, bizno(s.sreg), s.sup, s.n, s.e, s.amt, s.tax, s.claim, ...(added ? [gubun(s)] : [])]);
  return csv(rows);
}

/* ── 04b 신용카드매출전표등 수령명세서(별지 제16호서식(1)) 밑자료 — 지방자치단체구매카드로 산 지출의 공제 몫(그 밖의 공제매입세액 (15)) ── */
async function cardPdf(K: Kit, it: QItem, org: string, reg: string): Promise<string | null> {
  const { c, q } = it; const S = bySup(q, true); if (!S.length) return null; const [y, h] = c.k.split('-').map(Number); const sp = q?.split; const d = q?.d;
  const T = (L: Sup[]) => [L.length, L.reduce((s, x) => s + x.n, 0), L.reduce((s, x) => s + x.amt, 0), L.reduce((s, x) => s + x.tax, 0)];
  const fm = (r: (string | number)[]) => r.map((v, i) => i > 1 && typeof v === 'number' ? fmt(v) : String(v));
  const sumRows: string[][] = [fm(['이번 청구의 근거 카드 매출전표 전체(부가세 따로 적힘)', ...T(S)]), ['당초 신고 그 밖의 공제매입세액 (15)', '', '', fmt(d?.cells[15]?.amt ?? 0), fmt(d?.cells[15]?.tax ?? 0)], ['이번에 (15)에 더하는 세액', '', '', fmt(sp?.cardAmt ?? 0), fmt(sp?.card ?? 0)]];
  await tablePdf(K, '신용카드매출전표등 수령명세서 — 경정청구 밑자료', [`[부가가치세법 시행규칙 별지 제16호서식(1)] ${y}년 제${h}기 ${c.kind}신고(${q?.d.from}~${q?.d.to}월) · 사업자: ${org} · ${bizno(c.reg || reg)}`,
    `지방자치단체구매카드(신용카드)로 사고 부가가치세액이 따로 적힌 매출전표를 받은 지출은 세금계산서가 아니라 그 밖의 공제매입세액 (15)로 공제받습니다 — 신용카드매출전표등 수령명세서를 경정청구서와 함께 내면 공제됩니다(부가가치세법 제46조 제3항, 같은 법 시행령 제74조 제2호). 아래는 그 밑자료입니다. 기관(법인) 명의 카드는 홈택스 「사업용 신용카드」에 등록하지 않아도 거래처별 명세 없이 합계만 적어 수령명세서를 낼 수 있어(국세청 부가가치세 신고안내 매뉴얼 문답 — 법인 명의 카드는 등록 절차 없음) 카드회원번호 칸은 비워 두었습니다. 세무서가 요구하면 카드사 이용내역(가맹점·승인일자)으로 보입니다.`],
    [{ h: '1. 합계', head: ['구분', '가맹점 수', '거래 건수', '공급가액', '세액'], widths: [70, 20, 18, 36, 36], rows: sumRows, bold: [0] },
     { h: `2. 가맹점별 명세(세액 큰 순${S.length > 80 ? ', 앞 80곳 — 전체는 같은 폴더 04b CSV' : ''})`, head: ['가맹점 사업자등록번호', '가맹점명', '건수', '공급가액', '세액', '공제로 옮기는 세액'], widths: [28, 56, 12, 30, 27, 27], rows: S.slice(0, 80).map(s => [bizno(s.sreg), s.sup, String(s.n), fmt(s.amt), fmt(s.tax), fmt(s.claim)]) }],
    [`'공제로 옮기는 세액'은 전표 세액 가운데 과세 시설 몫(면적·공급가액 비율)입니다. 전표에 부가세가 따로 적히지 않은 것(면세 가맹점 등)과 접대·업무무관 지출은 넣지 않았습니다(법 제46조 제3항, 제39조).`]);
  const rows: (string | number)[][] = [['과세기간', '신고 구분', '카드회원번호', '가맹점 사업자등록번호', '가맹점명', '건수', '공급가액', '세액', '공제로 옮기는 세액']];
  for (const s of S) rows.push([`${y}년 제${h}기`, c.kind, '', bizno(s.sreg), s.sup, s.n, s.amt, s.tax, s.claim]);
  return csv(rows);
}

/* ── 06 세금계산서별 근거(엑셀) ── */
function rowsXlsx(it: QItem): Blob | null {
  const rs = it.q?.rows ?? []; if (!rs.length) return null;
  const R: Cell[][] = [['작성일자', '승인번호', '지출일', '증빙', '공급자', '공급자 사업자등록번호', '품목·사업명', '공급가액', '세액', '시설', '판정', '공제로 옮기는 세액']];
  for (const r of rs) R.push([r.d, r.apno ?? '', r.dpay ?? '', r.card ? '신용카드 매출전표' : '세금계산서', r.sup, bizno(r.sreg), r.desc, r.amt, r.tax, r.fac, r.label, r.claim]);
  return xlsxBlob([{ name: '세금계산서별 근거', rows: R, widths: [11, 26, 11, 14, 26, 14, 44, 14, 12, 30, 26, 14] }]);
}

/** 질문 은행(rules.persuade)의 답은 「계산 자료 전체」 묶음의 붙임 번호(01 요약서·02 경정청구서·03 사유서·04 재계산표·05 합계표 추가분·06 건별 귀속명세·07 근거 발췌·11 질의 초안·12 수정신고 비교)로 적혀 있다.
 *  분기 폴더에는 그 파일이 없으므로 분기 파일 이름(01 PDF 1쪽·02·03·04·05, 06 시트, 07)으로 바꿔 적는다. 질의 초안·사전답변은 쓰지 않는다(먼저 신청, 2026-12-07) — 2026-12-08 분기 서류 재검토(2021년 제2기 예정) */
const QMAP: [string, string][] = [
  ['기준에 대한 질의 초안을 붙임 11에 두었습니다', '기준은 06 「판례·국세청 회신」 시트의 대법원 2017두55329 판결·부가가치세 집행기준 40-81-6·시행령 제81조 제4항입니다'],
  ['관람석이 있을 수 있는 시설은 이번 청구에서 뺐고(붙임 01 4번), 질의 초안을 붙임 11에 두었습니다', '관람석 유무는 기관의 사용료 수입 실적표·건축물대장으로 정했고, 관람석을 갖춘 경기장 몫은 면세로 보아 청구에 넣지 않았습니다(06 「경정 내용」 시트 3. 시설별 내역)'],
  ['이름이 운동장·경기장·구장인 시설을 4등급으로 떼어 둠', '관람석을 갖춘 운동장·경기장은 면세로 보아 청구에서 뺌(사용료 수입 실적표·건축물대장)'],
  ['예시 설정의 체육공원 여부 질문', '기관 설정의 도시계획시설(공원) 결정 여부'],
  ['붙임 06에 세금계산서마다 시설과 그 시설로 본 이유(계약명·품목·업체)를 적었고, 세액이 큰 계약은 계약서·준공검사조서를 붙였습니다.', '06 「세금계산서별 근거」 시트에 세금계산서마다 시설과 품목·사업명·업체를 적었습니다. 계약서·준공(기성)검사조서는 계약 부서가 보관하며 세무서가 요구하면 냅니다(07 04_시설_증빙의 나라장터 계약 목록으로 계약을 특정).'],
  ['돌려받기 화면은 공급받는자 번호가 우리 번호와 다른 세금계산서를 청구에서 뺍니다(붙임 05 \'공급받는자 등록번호\' 칸).', '공급받는자 번호가 우리 번호와 다른 세금계산서는 청구에서 뺐습니다(00 안내의 받는 쪽 번호 확인 항목).'],
  ['붙임 04 재계산표의 신고서별 시트 「1. 홈택스 경정청구 화면에 넣을 값」에', '02 경정 전·후 과세표준 및 세액(01 PDF)에'],
  ['붙임 04 신고서별 시트 2절에', '03 공제받지 못할 매입세액 명세서 경정 후(01 PDF)에'],
  ['붙임 04에 예정신고 안분과 확정 정산, 재계산 대상 여부를 과세기간마다 적었습니다.', '이 분기의 안분·정산·재계산 값은 03 공제받지 못할 매입세액 명세서 경정 후(01 PDF)에 있습니다.'],
  ['붙임 03 2항·04 2항에', '03 명세서 경정 후(01 PDF)에'],
  ['재계산표(붙임 04) 「2. 공제받지 못할 매입세액 명세서 고칠 값」', '03 공제받지 못할 매입세액 명세서 경정 후(01 PDF)'],
  ['재계산표(붙임 04)', '02 경정 전·후 과세표준 및 세액·03 명세서(01 PDF)'], ['(붙임 04)', '(02 경정 전·후 과세표준 및 세액)'],
  ['검토 요약서 과세기간 표(붙임 01)', '00 안내(기한)·06 「경정 내용」 시트'], ['붙임 01 표의 청구 기한 칸에', '00 안내와 06 「경정 내용」 시트에'], ['붙임 01 3-1에', '06 「경정 내용」 시트 3. 시설별 내역에'],
  ['경정청구서(붙임 02)', '경정청구서(01 PDF 1쪽)'], ['붙임 02 경정청구서에', '01 PDF 1쪽 경정청구서에'],
  ['경정청구 사유서(붙임 03)', '경정청구 사유서(01 PDF 05)'], ['붙임 03 사유서에', '05 사유서(01 PDF)에'],
  ['매입처별 세금계산서합계표 추가분 밑자료(붙임 05)', '매입처별 세금계산서합계표 밑자료(04)'], ['붙임 05에', '04 합계표 밑자료에'], ['(붙임 05 \'당초 신고(16)에\' 칸)', '(04 합계표 밑자료 1. 합계의 「당초 신고 세금계산서 수취분」 줄)'],
  ['건별 귀속명세(붙임 06)', '06 「세금계산서별 근거」 시트'], ['(붙임 06 \'판정\' 칸)', '(06 「세금계산서별 근거」 시트 「판정」 칸)'], ['붙임 06에', '06 「세금계산서별 근거」 시트에'],
  ['근거 발췌(붙임 07)', '06 「근거 법령」·「판례·국세청 회신」 시트'], ['붙임 07에', '06 「근거 법령」·「판례·국세청 회신」 시트에'],
  ['수정신고 함께내기 비교(붙임 12)', '08 기관 보관용 「사용료 수입 대조」 시트'], ['붙임 12처럼 수정신고를 함께 내거나', '수정신고를 함께 내거나'],
];
export const qmap = (t: string) => { let x = t ?? ''; for (const [a, b] of QMAP) x = x.split(a).join(b); return x; };
/* ── 06 경정 내용·근거 법령·판례·국세청 회신(엑셀 한 파일, 분기마다) — 운영자 지시 2026-12-04 '경정하는 내용 근거 법령과 판례 국세청 회신은 별도로 엑셀파일로 하나로 만들어 · 분기별로'.
   시트: 경정 내용(고친 칸·이유·시설별) · 근거 법령(조문 원문) · 판례·국세청 회신(요지·원문) · 세금계산서별 근거 · 증빙 목록. 값은 07 근거자료·05 사유서와 같은 것(새 계산 없음) ── */
const ART_USE: Record<string, string> = {
  'basic|제45조의2': '경정청구 — 법정신고기한이 지난 뒤 5년 안에 과다 납부(과소 환급) 세액을 고쳐 달라고 청구',
  'act|제38조': '공제하는 매입세액 — 사업에 쓰려고 산 재화·용역의 부가세',
  'act|제39조': '공제하지 않는 매입세액 — 면세사업 관련·토지 관련·등록 전 매입 등',
  'act|제40조': '공통매입세액 — 과세·면세에 같이 쓴 것은 실지귀속을 따져 나눔',
  'decree|제46조': '국가·지방자치단체가 공급해도 과세되는 사업(부동산임대·도소매·음식·숙박·골프장·스키장·기타 스포츠시설 운영업 등)',
  'decree|제74조': '매입처별 세금계산서합계표·신용카드매출전표등 수령명세서를 경정청구서와 함께 내 경정기관이 경정하는 경우의 매입세액도 공제(제2호)',
  'decree|제80조': '토지 관련 매입세액 — 토지 조성 공사 등은 공제하지 않음',
  'decree|제81조': '공통매입세액 안분 계산 — 공급가액 비율(제1항), 과세·면세 어느 한쪽 공급가액이 없으면 매입가액·예정공급가액·예정사용면적 비율 순서이고 건물을 신축·취득해 과세·면세에 쓸 예정면적을 가를 수 있으면 예정사용면적을 먼저 씀(제4항 단서)',
  'decree|제82조': '공통매입세액 정산 — 예정사용면적 등으로 나눈 것을 확정된 비율로 다시 계산',
  'act|제26조': '국가·지방자치단체가 공급하는 재화·용역의 면세(제1항 제19호) — 그 범위를 시행령 제46조가 정함',
  'act|제46조': '부가가치세액이 따로 적힌 신용카드매출전표등을 받고 수령명세서를 내면 공제 매입세액으로 봄(제3항) — 지방자치단체구매카드 매입분의 공제 근거(신고서 (15) 그 밖의 공제매입세액 칸)',
  'decree|제4조': '사업의 구분 — 업종은 한국표준산업분류로 가림(제1항), 시설이 과세 업종(기타 스포츠시설 운영업 등)인지의 기준',
  'decree|제108조': '가산세 — 법 제60조 제7항 제2호 단서의 「대통령령으로 정하는 경우」를 시행령 제74조 제1호~제4호로 정함(제6항). 그 가운데 제74조 제2호(합계표를 경정청구서와 함께 내 경정기관이 경정하는 경우)라 합계표 가산세 없음',
  'act|제60조': '가산세 — 합계표에 따르지 않고 세금계산서로 공제받은 매입세액의 가산세(제7항 제2호)에서 대통령령으로 정하는 경우는 뺌(단서 → 시행령 제108조 제6항 → 제74조 제2호)',
  'act|제29조': '과세표준 — 그 과세기간에 공급한 재화·용역의 공급가액 합계(제1항), 부가가치세는 공급가액에 넣지 않음(제3항) — 신고에서 빠뜨린 사용료 매출을 함께 고쳐 넣는 근거',
  'act|제30조': '세율 — 10퍼센트(함께 고쳐 넣는 매출의 매출세액)',
  'act|제49조': '확정신고 — 예정신고를 한 사업자는 이미 신고한 과세표준·세액을 확정신고 때 다시 신고하지 않음(제1항 단서). 예정신고 때 빠진 것은 확정신고서 (13) 예정신고 누락분 칸으로 넣음(예정신고분 경정청구 기한 다툼 때 대안)',
};
/** 이 경정에 쓰는 까닭(ART_USE)이 있는 조문만 06 근거 법령 시트·07 조문 파일·05 목록에 넣는다 — 시설 유형 분류용 조문(시행규칙 제35조 국군 관계자, 영 제41조 주택 임대, 영 제3조 용역의 범위, 영 제65조 임대 공급가액)이 까닭 없이 섞여 세무서가 되물을 수 있던 것(2026-12-08 실자료 재검토) */
const artUsed = (b: Basis) => `${b.law}|${b.art}` in ART_USE;
const MAXC = 32000;
const cut = (t: string) => t.length > MAXC ? `${t.slice(0, MAXC)}\n…(엑셀 칸 글자 수 한도로 줄임 — 같은 분기 07 근거자료 압축파일에 전문)` : t;
/* 세무서에 내는 06·07 에는 뺀 까닭만 — '청구하면 세무서가 …' 같은 기관 안의 판단은 빼고 붙인다(2026-12-13 분기 서류 재검토) */
const rulKind = (no: string) => /조심|심사|심판/.test(no) ? '조세심판·심사례' : /대법원|고등법원|지방법원|\d{2,4}\s*(두|누|구합|구단|다)\s*\d/.test(no) ? '판례' : '국세청·기획재정부 회신';
function basisXlsx(it: QItem, org: string, reg: string, today: string, ev: EvidCtx, g: Gathered): { xl: Blob; keep: Blob } {
  const { c } = it; const [y, h] = c.k.split('-').map(Number); const pre = /예정/.test(c.kind); const cd = claimDue(y, h); const left = days(cd, today);
  /* 1. 경정 내용 */
  const A: Cell[][] = []; const st: Record<number, number> = {}; const sec = (t: string) => { st[A.length] = 3; A.push([t]); };
  st[0] = 2; A.push([`${it.label} 경정청구 — 경정 내용과 근거 (${org})`]);
  A.push(['사업자등록번호', bizno(c.reg || reg)], ['신고', `${y}년 제${h}기 ${c.kind}신고`], ['당초 신고서 파일', c.file], ['법정신고기한', koDate(legalDue(y, h, pre))],
    ['경정청구 기한', `${koDate(cd)}${left >= 0 ? ` (D-${left})` : ' (지남)'}${pre ? ' — 예정신고분도 확정신고기한부터 5년(국세청 서면법규과-385)' : ''}`], ['돌려받을 세액(원)', c.delta], ['작성일', today], ['계산 버전', VAT_BUILD], []);
  sec('1. 고친 칸(부가가치세 신고서 별지 제21호서식 칸 번호)'); st[A.length] = 1; A.push(['칸', '이름', '당초(원)', '경정 후(원)', '차이(원)']);
  for (const x of c.cells) A.push([`(${x.n})`, x.label, x.before ?? '', x.after ?? '', x.before != null && x.after != null ? x.after - x.before : '']);
  A.push([]); sec('2. 청구 이유(경정청구서 ⑨ · 05 사유서 1번과 같음)'); st[A.length] = 4; A.push([corrReason(c)]); A.push([]);
  sec('3. 시설별 내역 — 무엇을 공제로 옮기나'); st[A.length] = 1; A.push(['시설', '건수', '공제로 옮기는 세액(원)', '시설 유형', '과세·면세', '판단 기준', '과세 몫', '공사 내역서', '이 시설의 법 규정·국세청 회신 설명']);
  if (g.facs.length) for (const f of g.facs) { st[A.length] = 4; A.push([f.fac, f.n || '', f.claim, f.type, f.status, f.cond, f.share, f.works, cut(f.law)]); }
  else A.push(['시설별 내역 없음 — 신고서 숫자만으로 고친 분기(안분·정산 재계산 등)']);
  /* 이번 청구에서 뺀 시설(held)은 세무서에 내는 06·07 에 적지 않는다 — 결론의 근거가 아니고 '섞였을 수 있음 — 도면으로 나눈 뒤 청구' 같은 기관 할 일이라(2026-12-15 근거 자료 검토). 00 먼저 읽기·00b 비교 엑셀에 남음 */
  const chk = (ev.D.govs ?? []).find(x => x.name === org)?.sreg_checked?.[it.c.k];
  if (g.added && chk) { A.push([]); sec('받는 쪽 번호 확인'); st[A.length] = 4; A.push([`확인함 — ${chk.replace(/^[^:：]*회신[^:：]*[:：]\s*/, '')}`]); }   /* 06 은 세무서에 내므로 '구 n차 회신(날짜)' 같은 기관 안의 출처는 떼고 확인한 사실만 */
  /* 받는 쪽 번호를 아직 확인하지 않은 분기의 '꼭 확인할 것'은 담당자 할 일 — 00 안내에만(06 은 세무서에 냄, 2026-12-13 네 번째 검토) */
  /* 06 은 기관이 세무서에 내는 근거라 사이트 면책 문구를 싣지 않는다 — 00 안내·08·화면에만(2026-12-13 네 번째 검토) */
  /* 2. 근거 법령 */
  const B: Cell[][] = [['법령', '조문', '이 경정에 쓰는 까닭', '조문 원문(국가법령정보센터 현행)', '국가법령정보센터 주소']]; const bst: Record<number, number> = {};
  for (const b of g.arts) { const t = ev.laws?.arts[`${b.law}|${b.art}`]; bst[B.length] = 4; B.push([LAWFULL[b.law] ?? b.law, b.art, ART_USE[`${b.law}|${b.art}`] ?? '', t ? cut(t) : '원문을 받지 못함 — 주소에서 확인', lawUrl(ev.D, b)]); }
  if (ev.laws?.fetched) B.push([], [`원문 받은 날: ${ev.laws.fetched}`]);
  /* 3. 판례·국세청 회신 */
  const C: Cell[][] = [['구분', '번호', '제목', '요지', '참고', '원문 확인', '원문', '출처']]; const cst: Record<number, number> = {};
  for (const r of g.R) { cst[C.length] = 4; C.push([rulKind(r.no), r.no, r.title, r.gist, r.note ?? '', r.text ? '원문 수록' : r.verify ? '요지(2차 자료)' : '요지', r.text ? cut(r.text) : '', r.url ?? '']); }
  if (!g.R.length) C.push(['이 분기에 붙은 판례·회신 없음 — 근거 법령 시트의 조문으로 청구']);
  /* 4. 세금계산서별 근거 */
  const D_: Cell[][] = [['작성일자', '승인번호', '지출일', '공급자', '공급자 사업자등록번호', '품목·사업명', '공급가액', '세액', '시설', '판정', '공제로 옮기는 세액']];
  for (const r of it.q?.rows ?? []) D_.push([r.d, r.apno ?? '', r.dpay ?? '', r.sup, bizno(r.sreg), r.desc, r.amt, r.tax, r.fac, r.label, r.claim]);
  /* 5. 증빙 목록 */
  const E: Cell[][] = [['증빙', '어디에 있나']];
  /* 첨부 폴더에 실제로 넣는 내역서(worksAttach — 이 분기에 공종을 나눈 시설 것)만 '함께 냄'으로 — 07 에만 든 다른 시설 내역서를 첨부 폴더에 있다고 적던 것(2026-12-08 2022년 제1기 예정 재검토) */
  const waN = new Set(attachWorksOn(ev, org) ? worksAttach(g).map(x => x.name) : []);
  for (const k of [...g.evid.keys(), ...g.bin_.keys()]) E.push([k, waN.has(k) ? `같은 분기 폴더 ${ATT_DIR} — 경정청구서와 함께 냄(07 증빙 압축파일 04_시설_증빙에도)` : '같은 분기 07 증빙 압축파일(세무서가 요구하면 냄)의 04_시설_증빙']);
  for (const k of ['계약서·준공(기성)검사조서', '준공도면(실별 면적표)', '건축물대장 발급본(정부24·세움터)', '시설 조례 요금표', '사용료 세입 실적과 과세 매출 신고 내역(과세표준 명세)']) E.push([k, '담당 부서 보관 — 세무서가 요청하면 냄']);
  E.push(['당초 신고서 사본', '홈택스 신고내역 출력'], ['경정청구서·신고서 칸·명세서·합계표 밑자료·사유서', '같은 분기 01 PDF']);
  /* 6. 세무서가 물으면 답할 것·검토 의견(운영자 2026-12-08 — 평가 5): 질문 은행(rules.persuade) 전부를 단계 순으로, 답 초안 옆에 기관 답변·전문가 의견·확인자 칸을 비워 둔다.
     사전 상담용이 아니다 — 먼저 신청하고(2026-12-07) 세무서가 보완을 요구하거나 물을 때 답하기 위한 것. 해당 없는 질문은 '해당 없음'이라 적으면 된다 */
  const P = ev.D.rules.persuade; const F: Cell[][] = [['단계', '번호', '세무서가 물을 수 있는 것', '왜 묻나', '근거', '끝내는 증빙', '이 꾸러미에 있는 것', '기관이 준비할 것', '답(초안 — 사실이 다르면 고쳐 적음)', '기관 답변(적기)', '전문가 의견(세무대리인·회계 담당)', '확인자·날짜']]; const fst: Record<number, number> = {};
  (P?.steps ?? []).forEach((stp, i) => { for (const q of (P?.questions ?? []).filter(q => q.step === i + 1)) { fst[F.length] = 4; F.push([stp, q.id, q.q, q.why, q.basis, qmap(q.evid), qmap(q.app), q.need, qmap(q.answer), '', '', '']); } });
  if (F.length === 1) F.push(['질문 은행 없음']);
  F.push([], ['이 시트는 세무서에 내는 것이 아닙니다 — 세무서가 물으면 답하고, 전문가 의견을 받았으면 적어 보관합니다. 먼저 신청하고 증빙은 요구할 때 냅니다(2026-12-07).']);
  /* 7. 사용료 수입 대조(평가 6) — 이 분기 과세기간의 과세 시설 공급가액(실적 또는 세입예산 어림)과 신고서 과세 매출·과세표준 명세 업종 줄 */
  const SC = (ev.salesCmp ?? []).find(x => x.k === c.k); const G: Cell[][] = [['구분', '시설·업종', '공급가액(원)', '근거']]; const gst: Record<number, number> = {};
  if (SC) { for (const f of SC.facs) G.push(['과세 시설 수입', f.fac, f.exp, f.src === '실적' ? '과세기간별 사용료 실적(넣은 값)' : f.src === '실적표' ? `사용료 수입 실적표 ${c.k.slice(0, 4)}년 실적 ÷ 2(부가세를 붙여 받은 줄은 ÷ 1.1)${f.exp ? '' : ' — 그 해 수입 없음(개관 전)'}` : f.src === '유료 전' ? '유료 개관 전 과세기간(무료 시범운영) — 사용료 수입 없음' : f.src === '첫 유료' ? `사용료 수입 실적표 ${c.k.slice(0, 4)}년 실적 전부(부가세를 붙여 받은 줄은 ÷ 1.1) — 그해 제2기에 유료로 처음 받음` : '2026 세입예산 연 수입 ÷ 2 ÷ 1.1 — 어림, 그 기간 실적으로 바꿔 보기']);
    gst[G.length] = 1; G.push(['과세 시설 수입 합계', '', SC.exp, SC.est ? '어림 포함' : '실적']); G.push([]);
    for (const b of SC.base) G.push(['신고서 과세표준 명세', `${b.code ? `${b.code} ` : ''}${b.label}`, b.amt, '올린 신고서(예정+확정)']);
    gst[G.length] = 1; G.push(['신고한 과세 매출 공급가액', '', SC.filed ?? '', SC.filed === null ? '신고서를 읽지 못함' : '신고서 (1)~(4)']);
    gst[G.length] = 1; G.push(['차이(수입 − 신고)', '', SC.diff ?? '', SC.diff === null ? (SC.part ? '확정 신고 전(예정 신고분만 들어옴) — 반기 수입과 견주지 않음' : '') : SC.diff > 0 ? (SC.est ? '수입(어림 포함)이 신고보다 많음 — 어림 줄(2026 세입예산)이 섞여 있어 이 차이만으로 누락을 말할 수 없음. 어림 줄을 그 과세기간 세입 결산으로 바꿔 다시 견주기' : '수입이 신고보다 많음 — 그 시설 사용료가 과세 매출에 다 들어갔는지 세입 결산과 맞춰 보기(세무서가 경정청구를 검토하며 함께 볼 수 있음)') : '신고가 수입 이상 — 매출 쪽 위험 낮음']);
    /* 같은 해 두 과세기간을 합쳐 견줌(2026-12-13 여덟 번째 검토) — 공유재산 대부료처럼 1년치를 한 번에 받는 수입은 한 과세기간에 몰려, 반기만 견주면 다른 반기가 '수입이 신고보다 많음'으로 읽힌다 */
    { const y = c.k.slice(0, 4); const Y = (ev.salesCmp ?? []).filter(x => x.k.startsWith(`${y}-`)); if (Y.length === 2 && Y.every(x => x.filed !== null && !x.part)) { const e2 = Y.reduce((n, x) => n + x.exp, 0), f2 = Y.reduce((n, x) => n + (x.filed ?? 0), 0);
      G.push([]); gst[G.length] = 1; G.push([`${y}년 두 과세기간 합 — 수입`, '', e2, Y.some(x => x.est) ? '어림 포함' : '실적']); gst[G.length] = 1; G.push([`${y}년 두 과세기간 합 — 신고한 과세 매출`, '', f2, '두 과세기간 신고서 (1)~(4)']);
      gst[G.length] = 1; G.push([`${y}년 차이(수입 − 신고)`, '', e2 - f2, e2 - f2 > 0 ? '한 해를 합쳐도 수입이 신고보다 많음 — 그 해 세입 결산과 과세 매출을 맞춰 보기' : '한 해를 합치면 신고가 수입 이상 — 반기 차이는 1년치를 한 번에 받는 수입(대부료 등)이 한 과세기간에 몰린 것으로 보임']); } }
    G.push([], [SC.est ? '「어림」 줄은 세입예산 연 수입으로 짐작한 값이라 그 과세기간 실제 수입과 다를 수 있습니다(실적표가 있는 시설은 실적 값). 판정은 참고이며 기관의 판단이 아닙니다.' : '시설 수입은 기관이 낸 사용료 수입 실적표(연간)와 과세기간별 실적을 쓴 값입니다. 판정은 참고이며 기관의 판단이 아닙니다.']); }
  else G.push(['이 과세기간에 견줄 과세 시설 수입 자료 없음(기관 설정 메모의 세입예산서 줄·과세기간별 실적이 없음)']);
  /* 8. 카드 가맹점 과세유형 확인(2026-12-13 분기 서류 네 번째 검토): 간이과세자 가운데 영수증 발급 대상(2021. 7. 1. 전에는 간이과세자 모두)에게 받은 카드 전표는 공제되지 않는다(법 제46조 제3항).
     과세유형은 홈택스 사업자 상태 조회로만 알 수 있어 번호 목록과 적을 칸을 둔다 — 개인사업자(번호 가운데 두 자리 01~79)를 먼저 */
  const CS: Cell[][] = [['가맹점 사업자등록번호', '가맹점명', '구분(번호 가운데 두 자리)', '건수', '세액', '공제로 옮기는 세액', '먼저 볼 것', '홈택스 과세유형(적기 — 일반/간이/간이(영수증)/면세/폐업)', '공제 여부(적기)']]; const cst2: Record<number, number> = {};
  { const S = bySup(it.q, true); const mid = (b: string) => Number(b.replace(/\D/g, '').slice(3, 5)); const ind = (b: string) => { const m = mid(b); return m >= 1 && m <= 79; };
    /* 사업자 상태조회 결과(govs card_status: 번호 → 과세유형 메모, card_simple: 공제에서 뺀 번호 → 까닭)가 있으면 적기 칸을 채움(2026-12-20 운영자 「API로 조회해」) */
    const gp = ev ? (ev.D.govs ?? []).find(x => x.name === org) : undefined; const dg = (b: string) => b.replace(/\D/g, ''); const pick = (m: Record<string, string> | undefined, b: string) => Object.entries(m ?? {}).find(([k]) => dg(k) === dg(b))?.[1];
    for (const x of [...S].sort((p, q) => Number(ind(q.sreg)) - Number(ind(p.sreg)) || q.claim - p.claim)) { const st = pick(gp?.card_status, x.sreg), no = pick(gp?.card_simple, x.sreg);
      CS.push([bizno(x.sreg), x.sup, ind(x.sreg) ? '개인' : mid(x.sreg) >= 81 && mid(x.sreg) <= 88 ? '법인' : '기타', x.n, x.tax, x.claim, st || no ? '확인함' : ind(x.sreg) ? '개인사업자 — 간이과세자인지 확인' : '', st ?? '', no ? `공제 안 함 — ${no}` : st ? '공제' : '']); }
    if (CS.length > 1 && gp?.card_status) CS.push([], ['공제되지 않거나 공제 여부가 분명하지 않은 가맹점(영수증 발급 대상 간이과세자, 거래 뒤 과세유형이 바뀐 곳, 고유번호 단체)의 카드 전표는 청구에서 뺐습니다(부가가치세법 제46조 제3항).']);
    else if (CS.length > 1) { CS.push([], ['홈택스 → 조회/발급 → 사업자상태 → 사업자등록상태조회(사업자등록번호로 조회, 여러 개는 일괄조회)에서 과세유형을 봅니다. 간이과세자 가운데 영수증 발급 대상(직전 연도 공급대가 4,800만 원 미만·신규)과 2021년 6월까지의 간이과세자에게 받은 카드 전표는 공제되지 않습니다(부가가치세법 제46조 제3항). 그런 가맹점이 있으면 번호를 운영자에게 알려 주세요 — 그 전표를 청구에서 빼고 서류를 다시 만듭니다.']); cst2[CS.length - 1] = 4; } }
  /* 세무서가 요구하면 06 을 그대로 낼 수 있게, 기관 안의 점검 시트(질문 대비·사용료 수입 대조)는 08 기관 보관용으로 따로(2026-12-13 분기 서류 세 번째 검토) */
  return { xl: xlsxBlob([
    { name: '경정 내용', rows: A, widths: [30, 12, 18, 22, 10, 40, 30, 30, 40, 60], style: st, freeze: false },
    { name: '근거 법령', rows: B, widths: [22, 12, 44, 90, 40], style: bst },
    { name: '판례·국세청 회신', rows: C, widths: [16, 28, 36, 70, 40, 24, 90, 40], style: cst },
    ...(D_.length > 1 ? [{ name: '세금계산서별 근거', rows: D_, widths: [11, 26, 11, 26, 14, 44, 14, 12, 30, 26, 14] }] : []),
    { name: '증빙 목록', rows: E, widths: [60, 50] }]), keep: xlsxBlob([
    { name: '세무서가 물으면 답할 것', rows: F, widths: [26, 6, 50, 36, 36, 30, 36, 30, 60, 40, 40, 16], style: fst },
    { name: '사용료 수입 대조', rows: G, widths: [22, 40, 16, 70], style: gst }, ...(CS.length > 1 ? [{ name: '카드 가맹점 과세유형 확인', rows: CS, widths: [20, 36, 12, 8, 16, 14, 16, 26, 26], style: cst2 }] : [])]) };
}

/* ── 첨부서류 칸·사유서 붙임 — 이 폴더에 실제로 든 것으로(서식 첨부서류 칸: 결정(경정)청구 사유 증명자료) ── */
/** 준공(공사)내역서는 공종 분류(토지 조성 공종 제외·구축물과 지하 터파기는 건물 공사로, 과세 면적 비율)의 근거라 처음 신청할 때 함께 붙인다 — 모든 지자체 기본(운영자 2026-12-07 '수성구 증빙자료에는 준공내역서를 첨부하도록해' → '달성군도' → '다른 자치단체도 준공내역서 첨부하도록 공무원 안내문에 작성하고 사이트도 반영해').
    data/vat/govs.yml 지자체에 attach_works: false 를 두면 그 지자체만 07 안에만 둔다. 코드에 지자체 이름 없음 */
export const attachWorksOn = (ev: EvidCtx | undefined, org: string): boolean => !!ev && (ev.D.govs ?? []).find(x => x.name === org)?.attach_works !== false;
const ATT_DIR = '첨부_준공내역서';
/** 그 분기에 공제로 옮기는 시설의 공사 내역서(원본 엑셀·공종 분류표)만 — 04_시설_증빙에 넣는 것과 같은 파일 */
function worksAttach(g: Gathered | null): { name: string; data: string | Uint8Array }[] {
  if (!g) return []; const out: { name: string; data: string | Uint8Array }[] = [];
  for (const [k, v] of g.evid) if (k.startsWith('공사내역서_공종분류_')) out.push({ name: k, data: v });
  /* 원본은 이 분기에 공종을 나눈 시설(공종 분류표가 있는 시설)의 내역서만 — 같은 이름 묶음의 다른 시설 내역서(07 증빙에는 그대로)까지 붙이던 것(2026-12-08 분기 서류 재검토) */
  const stem = (x: string) => x.replace(/^공사내역서_원본_/, '').replace(/\.[^.]+$/, '');
  const keep = (k: string) => !g.wsrc.length || g.wsrc.some(src => stem(k) === stem(src));
  for (const [k, v] of g.bin_) if (k.startsWith('공사내역서_원본_') && keep(k)) out.push({ name: k, data: v });
  return out;
}
function qAttach(it: QItem, has: { nd: boolean; list: boolean; added: boolean; xlsx: boolean; card?: boolean }, attach: string[] = []): Att {
  /* 지금 붙이는 것은 01 PDF 안의 02~05 만 — 근거 엑셀·증빙(06·07)·시설 자료는 세무서가 요구하면 그때(운영자 2026-12-07 '일단 신청하고 세무서에서 증빙자료 가져오라고 하면 그때 요구하는 자료를 주는게 좋을것 같아') */
  const list = ['당초 신고서 사본(홈택스 신고내역 출력 — 서면으로 낼 때)', '경정 전·후 과세표준 및 세액 — 신고서 칸별(이 파일 02)', ...(has.nd ? ['공제받지 못할 매입세액 명세서 경정 후(이 파일 03)'] : []),
    ...(has.list ? [has.added ? '매입처별 세금계산서합계표 — 당초 신고에 넣지 않았던 세금계산서분(이 파일 04 밑자료로 작성)' : '고친 매입세액의 근거 세금계산서 목록(이 파일 04)'] : []), ...(has.card ? ['신용카드매출전표등 수령명세서 — 지방자치단체구매카드 매입분(이 파일 04b 밑자료로 작성)'] : []), '경정청구 사유서(이 파일 05)',
    ...(attach.length ? [`준공(공사)내역서 — 공종별 집계·분류표와 원본 엑셀 ${attach.length}개(이 폴더 ${ATT_DIR})`] : [])];
  const later = [...(has.xlsx ? ['경정 내용·근거 법령·판례·국세청 회신(엑셀 06 — 그대로 냄)', `증빙 압축파일(07 — 법령 조문 원문·국세청 회신·판례·건축물대장${attach.length ? '' : '·공사 내역서'}·나라장터 계약 목록)`] : []),
    ...(/시설/.test(corrReason(it.c)) ? ['그 시설의 과세 근거(조례 요금표·사용료 세입 내역·과세 매출 신고 내역)'] : []), '그 시설 공사·용역의 계약서·준공(기성)검사조서(세무서가 시설 귀속을 물을 때)',
    /* 이 분기에 합계표 보완 줄(원도급사 세금계산서 가운데 올린 지출에 없는 몫 — 하도급 직불)이 있으면 그 까닭을 댈 서류(운영자 2026-12-07 '증빙은 어떻게 해?' → '그렇게 해') */
    ...((it.q?.rows ?? []).some(r => r.claim > 0 && /^매입처별 세금계산서합계표/.test(r.desc ?? '')) ? ['하도급 직불·공동도급 서류 — 원도급 계약서(공동수급협정서), 하도급대금 직접지급 합의서·통보서, 기성·준공검사조서, 하수급인(공동수급체 구성원) 지급 내역의 합이 원도급 기성과 맞는 대조표(대표사 세금계산서 금액이 그 업체에 지급한 돈보다 큰 까닭을 물을 때 — 계약 부서 보관)'] : [])];
  /* 서식의 첨부서류 칸은 한 줄 높이(14mm)라 목록 전체를 넣으면 쪽 아래로 넘쳐 글이 잘린다(2026-12-08 실자료 재검토 — 2022년 제2기 확정 1쪽) → 칸에는 짧은 이름만, 자세한 목록은 05 사유서 4. 붙임 */
  const shortN = (x: string) => x.replace(/^당초 신고서 사본.*$/, '당초 신고서 사본').replace(/^경정 전·후 과세표준 및 세액.*\(이 파일 (\d\d[a-z]?)\)$/, '경정 전·후 과세표준·세액($1)').replace(/^공제받지 못할 매입세액 명세서 경정 후.*\(이 파일 (\d\d[a-z]?)\)$/, '불공제 명세서 경정 후($1)')
    .replace(/^매입처별 세금계산서합계표.*\(이 파일 (\d\d[a-z]?)[^)]*\)$/, '매입처별 세금계산서합계표($1)').replace(/^고친 매입세액의 근거 세금계산서 목록\(이 파일 (\d\d[a-z]?)\)$/, '세금계산서 목록($1)').replace(/^신용카드매출전표등 수령명세서.*\(이 파일 (\d\d[a-z]?)[^)]*\)$/, '신용카드매출전표등 수령명세서($1)')
    .replace(/^경정청구 사유서\(이 파일 (\d\d[a-z]?)\)$/, '경정청구 사유서($1)').replace(/^준공\(공사\)내역서 — .*$/, '준공(공사)내역서(공종 분류표·원본)');
  return { list, later, form: `결정(경정)청구 사유 증명자료 — ${list.map(shortN).join(', ')} (자세한 목록은 사유서 4. 붙임)` };
}

/* ── 00 제출 안내 ── */
function guide(it: QItem, org: string, reg: string, today: string, has: { nd: boolean; list: boolean; added: boolean; xlsx: boolean; card?: boolean; cardOk?: boolean }, pages: string[], att: Att, checked?: string, attach: string[] = []): string {
  const { c, q } = it; void q; const [y, h] = c.k.split('-').map(Number); const pre = /예정/.test(c.kind); const cd = claimDue(y, h); const left = days(cd, today);
  return [`${it.label} 경정청구 서류 — ${org} (${today} 작성)`, '', `돌려받을 세액: ${fmt(c.delta)}원`, `법정신고기한: ${koDate(legalDue(y, h, pre))} · 경정청구 기한: ${koDate(cd)}${left >= 0 ? ` (D-${left})` : ' (지남)'}${cdNote(y, h)}${pre ? ' — 예정신고분도 확정신고기한부터 5년(국세청 서면법규과-385, 서울고법 2008누9142)' : ''}`,
    /* 예정신고기한 + 5년이 이미 지난 예정 분기(2026-12 기준 2021년 제2기 예정)는 서면법규과-385 의 기산점 해석에만 의지한다 — 세무서가 기한을 문제 삼으면 같은 과세기간 확정신고 경정청구에 (13) 예정신고 누락분으로 다시 넣는 길(법 제49조 제1항) */
    ...(pre && (() => { const pd = legalDue(y, h, true); return `${Number(pd.slice(0, 4)) + 5}${pd.slice(4)}` < today; })() ? [`※ 예정신고기한 기준 5년(${koDate((() => { const pd = legalDue(y, h, true); return `${Number(pd.slice(0, 4)) + 5}${pd.slice(4)}`; })())})은 이미 지났습니다. 이 청구는 '예정신고분의 경정청구 기간은 확정신고기한이 지난 날부터'라는 국세청 해석(서면법규과-385, 2013. 4. 3.)에 따른 것이니 같은 과세기간 확정 경정청구와 같은 날 내고, 세무서가 기한을 문제 삼으면 그 매입세액을 확정신고 경정청구의 (13) 예정신고 누락분 칸에 넣어 다시 청구합니다(부가가치세법 제49조 제1항).`] : []),
    `사업자등록번호: ${bizno(c.reg || reg)} · 당초 신고서 파일: ${c.file}`, `같은 과세기간(${y}년 제${h}기, ${h === 1 ? '1~6월' : '7~12월'})의 예정·확정 경정청구서는 기한이 같으니 같은 날 함께 내세요 — 예정·확정 경계(3·4월, 9·10월)에서 어긋난 세금계산서도 세무서가 함께 보고 맞출 수 있습니다.`, '',
    /* 이번 청구에서 뺀 시설 — 지출 줄은 있으나 넣지 않은 까닭을 서류에(06 「경정 내용」 3. 시설별 내역에도 같은 줄) */
    ...((it.q?.held ?? []).length ? ['■ 이번 청구에서 뺀 시설(이 분기 지출은 있으나 넣지 않음)', ...(it.q!.held.map(x => `  ${x.fac} — ${x.n}건, 세액 ${fmt(x.tax)}원(공제 몫이면 ${fmt(x.amt)}원): ${x.why}`)), ''] : []),
    ...(c.sale ? ['■ 이 신고서에서 함께 고치는 매출', `  ${c.sale.facs.map(x => x.fac).join('·')}: 그 과세기간 신고에서 빠뜨린 사용료 공급가액 ${fmt(c.sale.amt)}원(매출세액 ${fmt(c.sale.tax)}원)을 (4) 기타 매출·(9) 합계와 경정청구서 과세표준에 더했습니다. 돌려받을 세액 ${fmt(c.delta)}원은 매입세액 공제 몫 ${fmt(c.delta + c.sale.tax)}원에서 이 매출세액을 뺀 값입니다(06·04 의 건별 합계는 매입 쪽 ${fmt(c.delta + c.sale.tax)}원).`,
      c.sale.est ? `  공급가액은 사용료 수입 실적표의 연간 과세 사용료(부가가치세 포함으로 보아 1.1 로 나눔)를 개관일부터의 운영 일수로 이 신고 기간에 나눈 어림입니다(${c.sale.facs.map(x => saleSrc(x, '')).join(', ')}). 세외수입 수납부의 수납일별 금액이 있으면 그 금액으로 고쳐 적고, 카드·현금영수증으로 받은 몫은 (3) 칸에 적습니다.` : `  공급가액은 세외수입 수납부의 이 신고 기간 수납액(부가가치세 포함)을 1.1 로 나눈 값입니다(${c.sale.facs.map(x => saleSrc(x)).join(', ')}). 카드·현금영수증으로 받은 몫은 (3) 칸에 적습니다.`,
      '  고친 뒤에도 이 신고서는 환급이라 덜 낸 세액이 없어 과소신고·납부지연 가산세가 붙지 않습니다. 사업자에게 빌려주고 세금계산서를 발급하지 않은 건이 있으면 그 건은 세금계산서 미발급 가산세(공급가액의 2%) 대상일 수 있습니다. 같은 과세기간 예정·확정 경정청구서를 같은 날 함께 내세요.', ''] : []),
    '■ 먼저 신청하고, 증빙은 세무서가 요구하면 그때 냅니다', attach.length ? `  지금 내는 것은 01 PDF(경정청구서 → 고친 칸 → 명세서 → 합계표 밑자료 → 사유서)와 「${ATT_DIR}」 폴더의 준공(공사)내역서 ${attach.length}개입니다 — 내역서는 공종을 나눈 근거(토지 조성 공종 제외, 지하 터파기·구축물은 건물 공사로, 과세 면적 비율)라 처음부터 붙입니다. 서식의 첨부서류 칸(결정(경정)청구 사유 증명자료)은 02~05 와 준공내역서로 채워집니다.` : '  지금 내는 것은 01 PDF 하나(경정청구서 → 고친 칸 → 명세서 → 합계표 밑자료 → 사유서)입니다. 서식의 첨부서류 칸(결정(경정)청구 사유 증명자료)은 그 안의 02~05 로 채워집니다.', `  06 엑셀·07 증빙 압축파일과 시설 자료(계약서·준공검사조서·조례 요금표·사용료 세입 내역)는 세무서가 보완(증빙)을 요구할 때 냅니다 — 받아 두기만 하고 지금 찾아다니지 않아도 됩니다. 처리기간(2개월) 안에 세무서가 요구하면 그때 07 을 열어 해당 파일을 보내세요.`, '',
    '■ 이 폴더의 파일', '  01_경정청구서와_첨부서류(01~05).pdf — 아래 01~05 를 한 파일로(쪽: ' + pages.join(' · ') + ')', '  01 경정청구서(국세기본법 시행규칙 별지 제16호의2서식) — 숫자를 채웠습니다. 서식의 첨부서류 칸은 「결정(경정)청구 사유 증명자료」 — 02~05 가 그 자료입니다. 서면으로 내면 서명(직인)만 하세요.', '  02 경정 전·후 과세표준 및 세액(신고서 별지 제21호서식 칸 번호대로) — 경정청구서에 적어야 하는 값(국세기본법 시행령 제25조의3 제1항 제2·3호), 홈택스 경정청구 화면에서 바꿀 칸',
    ...(has.nd ? ['  03 공제받지 못할 매입세액 명세서 경정 후(별지 제22호서식) — 불공제 사유에서 뺀 값'] : []),
    ...(has.list ? [`  04 매입처별 세금계산서합계표 밑자료(별지 제39호서식(1)) — ${has.added ? '신고에 넣지 않았던 세금계산서가 있어 경정청구서와 함께 냅니다(부가가치세법 시행령 제74조 제2호)' : '세금계산서는 당초 신고에 들어 있어 근거 목록으로만'}`] : []),
    ...(has.card ? ['  04b 신용카드매출전표등 수령명세서 밑자료(별지 제16호서식(1)) — 지방자치단체구매카드로 산 지출은 세금계산서가 아니라 그 밖의 공제매입세액 (15)로 공제받으므로 수령명세서를 경정청구서와 함께 냅니다(부가가치세법 제46조 제3항, 시행령 제74조 제2호). 기관(법인) 명의 카드는 합계만 적어도 되어 카드회원번호는 비움(국세청 신고안내 매뉴얼 문답) — 세무서가 요구하면 카드사 이용내역'] : []),
    '  05 경정청구 사유서 — 청구 이유·고친 칸·근거 법령·붙임 목록(01 PDF 에 들어 있어 홈택스 「증빙서류 첨부」에 01 을 올리면 됨)', ...(attach.length ? [`  ${ATT_DIR}/ — 준공(공사)내역서 ${attach.length}개(함께 냄): ${attach.join(' · ')}`] : []), ...(has.xlsx ? ['  06 경정 내용·근거 법령·판례·국세청 회신(엑셀 한 파일) — 세무서가 요구하면 냄. 시트: 경정 내용(고친 칸·이유·시설별) · 근거 법령(조문 원문) · 판례·국세청 회신(요지·원문) · 세금계산서별 근거 · 증빙 목록', '  07 증빙 압축파일 — 세무서가 요구하면 냄. 같은 근거의 글 파일과 시설 증빙(건축물대장·공사 내역서·나라장터 계약 목록)', '  08 기관 보관용 엑셀 — 세무서에 내지 않음. 세무서가 물을 수 있는 것과 답 초안(기관 답변·전문가 의견 칸), 사용료 수입과 신고 매출 대조'] : []), '',
    '■ 홈택스로 낼 때(전자 제출)', '  홈택스 → 신고/납부 → 세금신고 → 부가가치세 → 경정청구(메뉴 이름·순서는 홈택스 개편에 따라 다를 수 있음 — 막히면 국세상담센터 126)',
    ...[`${y}년 제${h}기 ${c.kind}신고 당초 내용을 불러옵니다`, '02 의 경정 후 값대로 칸을 고칩니다', ...(has.nd ? ['공제받지 못할 매입세액 명세서를 03 대로 고칩니다'] : []), ...(has.added ? ['매입처별 세금계산서합계표를 04 대로 작성합니다(신고에 넣지 않았던 세금계산서만)'] : []), ...(has.card ? ['그 밖의 공제매입세액 (15) 「작성하기」에서 신용카드매출전표등 수령명세서를 04b 대로 작성합니다'] : []),
      `경정청구 이유를 고르고 05 사유서의 「1. 청구 이유」 문장을 붙여 넣습니다 — 칸에 글자 수 제한이 있어 다 들어가지 않으면 이 짧은 글을 씁니다: 「과세사업(사용료를 과세 매출로 신고하는 시설)에 쓴 매입세액을 '사업과 직접 관련 없는 지출'로 불공제한 것을 공제 대상으로 바로잡아 공제받지 못할 매입세액을 줄임${(it.q?.split.add ?? 0) > 0 ? ', 당초 신고에 빠진 세금계산서 매입세액을 (10)에 더함' : ''}${(it.q?.split.card ?? 0) > 0 ? `, 신용카드매출전표 매입세액 ${fmt(it.q!.split.card)}원을 (15)에 더함` : ''} — 돌려받을 세액 ${fmt(it.c.delta)}원(부가가치세법 제38조·제39조 제1항 제4호, 국세기본법 제45조의2). 상세는 첨부 사유서.」`, attach.length ? `「증빙서류 첨부」에 01_경정청구서와_첨부서류(01~05).pdf 와 ${ATT_DIR} 폴더의 파일 ${attach.length}개를 올립니다(06 엑셀·07 증빙은 세무서가 요구하면 그때)` : '「증빙서류 첨부」에 01_경정청구서와_첨부서류(01~05).pdf 하나만 올립니다(06 엑셀·07 증빙은 세무서가 요구하면 그때)', '환급 계좌를 고르고 제출합니다'].map((t, i) => `  ${'①②③④⑤⑥⑦⑧⑨'[i]} ${t}`),
    '  홈택스로 내면 01 경정청구서는 화면이 대신하므로 따로 내지 않아도 됩니다(결재·보관용).', '',
    '■ 서면(세무서 방문·우편)으로 낼 때', `  01_경정청구서와_첨부서류(01~05).pdf 를 인쇄해 1쪽 경정청구서에 서명(직인)하고, 당초 신고서 사본(홈택스 → 신고/납부 → 세금신고 → 신고내역 조회 출력 — 사유서 붙임 1)을 붙여 관할 세무서${c.office ? `(${c.office})` : ''} 부가가치세과에 냅니다${attach.length ? ` — ${ATT_DIR} 폴더의 준공내역서는 공종별 집계표를 출력하거나 저장매체로 함께` : ''}(06·07 은 요구하면). 처리기간은 2개월입니다(국세기본법 제45조의2 제3항).`, '',
    ...(has.added && it.q?.split.byInv ? ['■ 당초 신고에 없던 세금계산서 — 확인함', `  [v] 04 의 구분 칸 「추가」는 함께 올린 당초 신고서의 매입처별 세금계산서합계표로 가렸습니다 — 그 합계표에 전자세금계산서가 한 장도 없고(전자분 소계 0매) 종이 등 그 밖의 세금계산서 ${it.q.d.inv?.paper.length ?? 0}곳만 있어, 승인번호가 있는 세금계산서와 그 명세에 없는 업체의 세금계산서는 모두 당초 신고에 없던 것입니다`, ''] : []),
    ...(has.added && !it.q?.split.byInv ? ['■ 당초 신고에 없던 세금계산서 — 내기 전에 확인', '  [ ] 04 의 구분 칸 「추가」 세금계산서가 당초 신고의 매입처별 세금계산서합계표(홈택스 신고 부속서류)에 정말 없었는지 공급자 번호·작성일자로 대조합니다 — 이미 있던 건이면 (10)에 더할 것이 아니라 (17)에서 (18)로 옮기는 몫이라 02·03·04 를 다시 만들어야 합니다(돌려받을 세액은 같음)', ''] : []),
    ...(has.card && has.cardOk ? ['■ 카드 전표 — 가맹점 과세유형 확인함', '  [v] 공제되지 않거나 공제 여부가 분명하지 않은 가맹점의 전표는 뺐습니다(부가가치세법 제46조 제3항, 08 「카드 가맹점 과세유형 확인」). 04b 대로 수령명세서를 내고, 카드 사용 내역(카드사 이용대금명세서 등)은 5년 보관합니다', ''] : []),
    ...(has.card && !has.cardOk ? ['■ 카드 전표 — 내기 전에 확인', '  [ ] 카드 가맹점이 간이과세자(영수증 발급 대상)가 아닌지 — 08 기관 보관용 「카드 가맹점 과세유형 확인」 시트의 번호를 홈택스 사업자등록상태조회로 봅니다. 영수증 발급 대상 간이과세자(2021년 6월까지는 간이과세자 모두)에게 받은 전표는 공제되지 않으므로(부가가치세법 제46조 제3항) 그런 가맹점이 있으면 운영자에게 알려 그 전표를 빼고 다시 받습니다', ''] : []),
    '■ 붙일 서류 점검(서식 첨부서류 칸: 결정(경정)청구 사유 증명자료)', ...att.list.map(x => `  [ ] ${x}${has.added && /세금계산서합계표/.test(x) ? ' — 경정청구서와 함께 내 세무서(경정기관)가 경정하면 공제되고 합계표 가산세는 없음(부가가치세법 시행령 제74조 제2호, 같은 법 제60조 제7항 제2호 단서·시행령 제108조 제6항)' : ''}`), ...(has.added && checked ? [`  [v] 받는 쪽 번호 확인함 — ${checked}`] : has.added ? [`  [ ] (꼭 확인) 홈택스 → 조회/발급 → 전자세금계산서 → 목록조회(매입, 이 신고기간)에서 04 의 업체 세금계산서가 나오는지 — 우리 사업자등록번호(${reg})로 받은 것만 목록에 나옵니다. 안 나오는 업체(고유번호 등 다른 번호로 받은 것)는 그 몫을 빼야 합니다(수정세금계산서 기한이 지났으면 고칠 수 없음 — 부가가치세법 시행령 제70조 제1항 제6호)`] : ['  ( ) 세금계산서는 당초 신고 (10)에 이미 들어 있어 공급받는자 번호를 따로 확인하지 않아도 됩니다 — 불공제(17)를 공제(18)로 옮기는 것뿐']).flat(), '',
    '■ 세무서가 증빙을 요구하면 그때 내는 것(지금은 붙이지 않음)', ...(att.later ?? []).map(x => `  ( ) ${x}`), '',
    '■ 이유(사유서 1번과 같음)', `  ${corrReason(c)}`, '', `계산 버전 ${VAT_BUILD} — 화면 결과 아래 「지난 계산과 달라진 것」에서 이 금액이 어느 계산인지 확인할 수 있습니다.`, '판정은 참고이며 기관의 판단이 아닙니다 — 제출 전 금액·사실을 기관이 확인합니다. 돌려받은 세액은 세외수입으로 세입 처리합니다.'].join('\r\n');
}

/** 한 분기 폴더의 파일들 — 제출 서류는 한 PDF(01 경정청구서 → 02 신고서 칸 → 03 명세서 → 04 합계표 밑자료 → 05 사유서, 글꼴을 한 번만 넣어 크기를 줄임) */
export async function quarterFiles(it: QItem, org: string, reg: string, today: string, ev?: EvidCtx): Promise<QFile[]> {
  const one = new Map([[it.key, [it.c]]]); const P = (n: string) => `${it.folder}/${n}`; const out: QFile[] = [];
  const K = await import('./pdf').then(m => m.pdfKit()); K.doc.setTitle(`부가가치세 경정청구 제출 서류 — ${org} ${it.label}`);
  const pages: string[] = []; const mark = (t: string) => { pages.push(`${K.doc.getPageCount() + 1}쪽 ${t}`); };
  const g = ev ? evidGather(it, org, ev) : null;
  const wa = attachWorksOn(ev, org) ? worksAttach(g) : []; const waN = wa.map(x => x.name);
  const nd = hasNd(it), hasList = bySup(it.q).length > 0, added = (it.q?.split.add ?? 0) > 0, hasCard = (it.q?.split.card ?? 0) > 0 && bySup(it.q, true).length > 0, bx = ev && g ? basisXlsx(it, org, reg, today, ev, g) : null, xlB = bx ? bx.xl : rowsXlsx(it); const att = qAttach(it, { nd, list: hasList, added, xlsx: !!xlB, card: hasCard }, waN);
  mark('01 경정청구서(국세기본법 시행규칙 별지 제16호의2서식)'); await claimFormPdf(one, org, reg, true, K, att);
  mark('02 경정 전·후 과세표준 및 세액(신고서 칸별)'); await filingPdf(K, it, org, reg);
  if (nd) { mark('03 공제받지 못할 매입세액 명세서 경정 후(별지 제22호서식)'); await ndPdf(K, it, org, reg); }
  const at = K.doc.getPageCount(); const ls = await listPdf(K, it, org, reg); if (ls) pages.push(`${at + 1}쪽 04 매입처별 세금계산서합계표 밑자료(별지 제39호서식(1))`);
  const atC = K.doc.getPageCount(); const cs = hasCard ? await cardPdf(K, it, org, reg) : null; if (cs) pages.push(`${atC + 1}쪽 04b 신용카드매출전표등 수령명세서 밑자료(별지 제16호서식(1))`);
  mark('05 경정청구 사유서(붙임)'); await reasonDocPdf(one, org, reg, true, K, att);
  const xl = await bin(xlB);
  const checked = ev ? (ev.D.govs ?? []).find(x => x.name === org)?.sreg_checked?.[it.c.k] : undefined;
  out.push({ name: P('00_먼저_읽기(제출_순서·기한).txt'), data: guide(it, org, reg, today, { nd, list: !!ls, added, xlsx: !!xl, card: !!cs, cardOk: !!(ev && (ev.D.govs ?? []).find(x => x.name === org)?.card_status) }, pages, att, checked, waN) });
  { const b = await bin(await K.save()); if (b) out.push({ name: P('01_경정청구서와_첨부서류(01~05).pdf'), data: b }); }
  for (const f of wa) out.push({ name: P(`${ATT_DIR}/${f.name}`), data: typeof f.data === 'string' ? CRLF(f.data) : f.data });
  if (ls) out.push({ name: P('04_매입처별_세금계산서합계표_밑자료.csv'), data: ls });
  if (cs) out.push({ name: P('04b_신용카드매출전표등_수령명세서_밑자료.csv'), data: cs });
  if (xl) out.push({ name: P(g ? '06_경정내용·근거법령·판례·국세청회신.xlsx' : '06_세금계산서별_근거.xlsx'), data: xl });
  { const kp = bx ? await bin(bx.keep) : null; if (kp) out.push({ name: P('08_기관_보관용(세무서_질문_대비·사용료_수입_대조)_내지_않음.xlsx'), data: kp }); }
  if (ev) { try { out.push({ name: P('07_세무서가_요구하면_내는_증빙(법령·국세청회신·판례·시설증빙).zip'), data: await evidZip(it, org, ev, g ?? undefined) }); } catch { /* 근거자료를 못 만들어도 제출 서류는 낸다 */ } }
  return out;
}

/** 분기별 근거자료 압축파일(07) — 운영자 지시 2026-12-04 '각 분기별로 어떤 근거 법적근거 국세청 답변 판례 근거와 도면 등 증빙 자료는 압축파일로'.
    01 근거 요약(그 분기에 공제로 옮기는 시설마다 무엇을·왜) · 02 법령 조문 원문(/vat-laws.json — data/guidelines 국가법령정보센터 원문) ·
    03 국세청 회신·판례(rules.yml rulings 요지 + data/vat/rulings 원문) · 04 시설 증빙(예시 설정 evidence 공개 자료, 담당자가 올린 공사 내역서의 공종 분류표).
    새 판정 없음 — 시설 유형·과세 몫·공종 분류는 화면 계산에 쓴 값 그대로. 판정은 참고이며 기관의 판단이 아니다 */
export type EvidCtx = { D: Data; org: Org | null; laws: { fetched?: string; arts: Record<string, string> } | null; works: Record<string, Works> ; workFiles?: Record<string, { name: string; data: Uint8Array }>; ctr?: CtrCtx | null; salesCmp?: SalesCmp[] };
const LAWFULL: Record<string, string> = { act: '부가가치세법', decree: '부가가치세법 시행령', rule: '부가가치세법 시행규칙', basic: '국세기본법', special: '조세특례제한법', special_decree: '조세특례제한법 시행령', waste: '폐기물관리법' };
const WCLS: Record<string, string> = { tax: '과세 시설 전용 — 전액 공제', common: '같이 쓰는 공종 — 과세 면적 비율', land: '토지 조성(부지 정지·절토·성토·형질변경) — 공제 안 함(시행령 제80조 제1호·제3호). 기존 건축물·구조물 철거 — 과세사업에 쓰던 자기 소유 건물을 헐고 새로 짓는 경우(집행기준 39-80-1 ② 제5호)가 아니어서 공제 안 함', free: '무료 구역 전용 — 공제 안 함', wall: '옹벽·석축 — 토지와 구분되는 구축물이라 과세 면적 비율로 공제(집행기준 39-80-1, 조심2014부3273·조심2013부1373, 심사부가2010-0206·심사부가2008-0092)', civil: '건물 건립의 토목공사 — 토지 관련으로 보아 공제 몫에 넣지 않음(내역서를 다시 올리면 공종별로 다시 나눔)', ovh: '간접비 — 직접공사비 비율대로', skip: '관급자재 등 — 셈에서 뺌' };
const SHARED_RULINGS = ['sc-2017du55329', 'tt-2014seo3012', 'nts-2017-1499', 'guide-40-81-6'];
/* 공사 내역서 공종마다 공제·불공제 근거(운영자 2026-12-10 '흙막이 공사가 환급 받을 수 있다는 근거를 환급 근거에 넣었어?') — 분류는 vat_works 그대로, 여기서는 근거 글과 회신(rules.yml rulings)만 붙인다 */
/* vat_works.ts drawMap 의 꼬리표 — 준공도면으로 확인해 옮긴 줄(2026-12-14) */
const UNDER_DRAW = /지하층 건물 터파기의 흙막이\(준공도면 확인\)$/, FREE_DRAW = /무료 구역만 받치는 옹벽\(준공도면 확인\)$/;
const PART_TAX = / — 유료 구장만 받치는 구간 [\d.]+m\/[\d.]+m\(준공도면 전개도 길이 비례\)$/, PART_FREE = / — 무료·면세 구역만 받치는 구간 [\d.]+m\/[\d.]+m\(준공도면 전개도 길이 비례\)$/;
const W_UNDER = /흙막이|가시설|버팀|띠장|엄지|H-?PILE|C\.?I\.?P|S\.?G\.?R|ANCHOR|앵커|그라우팅|터파기|지하층|영구배수|차수|계측|흙운반.*터파기/i;
const W_STRUCT = /우수|오수|배수|관로|맨홀|측구|집수|포장|경계석|구조물|APRON|노면|도로시설|세륜/;
function worksBasis(l: { label: string; cls: string; disc?: string }, bld: boolean): { t: string; r: string[] } {
  const x = l.label.replace(/\s+/g, '');
  /* 건축공사 안의 토공사·지정공사(기초 터파기·되메우기·말뚝) — vat_works 가 건물 기초로 보아 공제 쪽에 둔 줄인데 근거 칸이 분류 이름만 되풀이해 '왜 토지 조성이 아닌가'가 없었음(2026-12-14 열 번째 검토) */
  if (l.cls === 'common' && l.disc === '건축' && /토공|터파기|되메우기|^토및지정|지정공사/.test(x) && !W_UNDER.test(x)) return { t: '건축공사 안의 토공사·지정공사(건물 기초 터파기·되메우기·지정) — 건물을 짓는 공사이고 대지 조성(집행기준 39-80-1 ① 제4·5호)이 아니라 건물 공사로 공제, 과세 면적 비율(건물 신축을 위한 터파기 공제 — 국세청 부가22601-1375·부가46015-65)', r: ['nts-vat22601-1375', 'nts-vat46015-65', 'guide-39-80-1'] };
  if ((bld || UNDER_DRAW.test(l.label)) && l.cls === 'common' && W_UNDER.test(x)) return { t: '건물 지하층을 짓는 공사(터파기·흙막이) — 건물 공사로 공제, 과세 면적 비율(국세청 부가22601-1375·부가46015-65, 집행기준 39-80-1)', r: ['nts-vat22601-1375', 'nts-vat46015-65', 'guide-39-80-1', ...(/흙운반|사토/.test(x) ? ['nts-s3-1740'] : [])] };
  if (l.cls === 'common' && W_STRUCT.test(x)) return { t: '토지와 구분되는 구축물·구내 포장 — 공제, 과세 면적 비율(집행기준 39-80-1)', r: ['guide-39-80-1'] };
  if (l.cls === 'tax' && PART_TAX.test(l.label)) return { t: '유료 구장만 받치는 옹벽 구간 — 준공도면(L형옹벽 전개도·횡단면도)으로 그 구간 뒤가 유료 구장 부지뿐임을 확인해 과세사업 전용 구축물로 전액 공제, 금액은 구간 길이 비례(부가가치세법 제38조, 시행령 제81조 제1항 실지귀속; 구축물 — 집행기준 39-80-1, 조심2014부3273)', r: ['guide-39-80-1', 'tt-2014-3273'] };
  if (l.cls === 'free' && PART_FREE.test(l.label)) return { t: '무료·면세 구역(주차장 진입부 등)만 받치는 옹벽 구간 — 준공도면(L형옹벽 전개도)으로 위치를 확인, 과세사업에 쓰지 않는 구역의 구축물이라 공제하지 않음, 금액은 구간 길이 비례(부가가치세법 제39조 제1항 제7호)', r: [] };
  if (l.cls === 'free' && FREE_DRAW.test(l.label)) return { t: '무료로 여는 구역(족구장 등)만 받치는 옹벽 — 준공도면으로 위치를 확인, 과세사업에 쓰지 않는 구역의 구축물이라 공제하지 않음(부가가치세법 제39조 제1항 제7호)', r: [] };
  if (l.cls === 'land' && /철거|해체|깨기|폐기물/.test(x)) return { t: '신축·조성을 위한 기존 건축물·구조물 철거 — 과세사업에 쓰던 자기 소유 건물을 헐고 새로 짓는 경우(집행기준 39-80-1 ② 제5호 — 공제)가 아니어서 공제하지 않음. 건축물이 있는 토지를 취득해 헐면 철거한 건축물의 취득가액·철거비는 토지의 자본적 지출(재소비-208, 집행기준 39-80-1 ① 제1호)', r: ['mof-cons-208', 'guide-39-80-1'] };
  if (l.cls === 'land') return { t: `부지 조성(흙깎기·흙쌓기·부지 정지·임목) — 토지 관련이라 불공제(시행령 제80조 제1호, 집행기준 39-80-1 ① 제4호${/흙운반|운반/.test(x) ? ', 흙의 출처는 서면3팀-1740 사실판단' : ''})`, r: ['guide-39-80-1', ...(/운반/.test(x) ? ['nts-s3-1740'] : [])] };
  if (l.cls === 'wall') return { t: `${/흙막이|가시설/.test(x) ? '옹벽·구조물을 쌓으려 절토면을 받치는 흙막이 가시설 — 그 구축물의 공사비라' : '옹벽·석축(콘크리트·석재 구조물) — 토지와 구분되는 감가상각자산인 구축물이라'} 과세 면적 비율로 공제(집행기준 39-80-1, 조세심판원 조심2014부3273·조심2013부1373, 국세청 심사부가2010-0206·심사부가2008-0092). 부지를 깎고 쌓은 흙깎기·흙쌓기·부지 정지는 따로 불공제(시행령 제80조)`, r: ['guide-39-80-1', 'tt-2014-3273', 'tt-2013-1373', 'review-2010-0206', 'review-2008-0092'] };   /* 반대 결론 사례(심사부가2013-0213)는 세무서에 내는 근거에 붙이지 않는다(2026-12-13 분기 서류 재검토) */
  return { t: WCLS[l.cls] ?? '', r: [] };
}
const CRLF = (s: string) => s.replace(/\r?\n/g, '\r\n');
const safeName = (s: string) => s.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);
type FacRow = { fac: string; n: number; claim: number; type: string; status: string; cond: string; share: string; works: string; note: string; law: string };
export type Gathered = { L: string[]; arts: Basis[]; R: NonNullable<Data['rulings']>; evid: Map<string, string>; bin_: Map<string, Uint8Array>; facs: FacRow[]; added: boolean; wsrc: string[] /* 이 분기에 공종을 나눈 공사 내역서 파일 이름 — 첨부_준공내역서에는 이것만 */ };
export function evidGather(it: QItem, org: string, ev: EvidCtx): Gathered {
  const { D } = ev; const pre = (D.presets ?? []).find(p => p.org === ev.org?.org); const amt = it.c.delta; const added = (it.q?.split.add ?? 0) > 0;
  const [y, h] = it.c.k.split('-').map(Number); const cd = claimDue(y, h);
  const arts: Basis[] = [{ law: 'basic', art: '제45조의2' }, { law: 'act', art: '제38조' }, { law: 'act', art: '제39조' }, { law: 'decree', art: '제46조' }];
  const rul: string[] = []; const evid = new Map<string, string>(); const bin_ = new Map<string, Uint8Array>(); let shared = false, works = false; const facs: FacRow[] = []; const wsrc: string[] = [];
  const addArt = (b: Basis) => { const a = (b.art.match(/^제\d+조(의\d+)?/) ?? [b.art])[0]; if (artUsed({ law: b.law, art: a }) && !arts.some(x => x.law === b.law && x.art === a)) arts.push({ law: b.law, art: a }); };
  if (it.c.sale) { addArt({ law: 'act', art: '제29조' }); addArt({ law: 'act', art: '제30조' }); }   /* 함께 고치는 매출(confirmed.amend) */
  const L: string[] = [`${it.label} — 경정청구 근거 요약 (${org})`, '', `돌려받을 세액: ${fmt(amt)}원 · 경정청구 기한: ${koDate(cd)}${cdNote(y, h)}`];
  /* 함께 고치는 매출(confirmed.amend) — 돌려받을 세액이 매입 쪽 합계와 다른 까닭 */
  if (it.c.sale) L.push(`  = 공제받을 매입세액 ${fmt(amt + it.c.sale.tax)}원 − 이 신고 기간에 빠뜨려 함께 고쳐 넣는 사용료 매출세액 ${fmt(it.c.sale.tax)}원(공급가액 ${fmt(it.c.sale.amt)}원: ${it.c.sale.facs.map(x => `${x.fac} — ${saleSrc(x)}`).join(', ')}; 부가가치세법 제29조·제30조)`);
  for (const f of it.q?.facs ?? []) {
    const of = ev.org?.facilities.find(x => x.name === f.fac); const pf = pre?.facilities.find(x => x.name === f.fac); const parent = pre?.facilities.find(x => (x.split ?? []).some(s => s.to === f.fac));
    const ft = D.facilities.find(x => x.key === (f.type ?? of?.type ?? pf?.type)); const sh = f.share ?? of?.share ?? pf?.share;
    L.push('', `● ${f.fac} — ${f.n ? `${f.n}건, ` : ''}공제로 옮기는 세액 ${fmt(f.claim)}원`);
    if (ft) { L.push(`  시설 유형: ${ft.name} — ${ft.status === 'taxable' ? '과세' : ft.status === 'exempt' ? '면세' : '확인'} (${ft.group})`); if (ft.cond) L.push(`  판단 기준: ${ft.cond}`); }
    /* 판단 기준이 든 과세 예외(관람석 경기장·체육공원 안 운동시설·직영 교육 강좌)가 이 시설에 해당하지 않는다는 확인 사실과 그 출처 — 예외만 적고 우리 시설이 왜 해당하지 않는지는 06·07 에 없었음(2026-12-15 운영자 '근거 규정 판례가 … 해당 케이스에 맞는지도 검토해'). 하위 시설(조성공사 본공사·유료 구장 전용)은 위 시설의 확인 사실 */
    const cfx: string[] = []; { const c0 = pf?.confirmed, c1 = parent?.confirmed; const pick = (k: 'seats' | 'park' | 'lessons') => { const v = c0?.[k] ?? c1?.[k]; return { v, s: c0?.src?.[k] ?? (c1?.[k] === v ? c1?.src?.[k] : undefined) }; }; const cf = (c0 || c1) ? { seats: pick('seats'), park: pick('park'), lessons: pick('lessons') } : null;
      if (ft?.key === 'sports' && cf) { if (cf.seats.v === 'no') cfx.push(`관람석 없음${cf.seats.s ? ` — ${cf.seats.s}` : ''}. 관람석을 갖춘 경기장(경기장 운영업 면세)에 해당하지 않음`); if (cf.park.v === 'no') cfx.push(`체육공원 안 시설 아님${cf.park.s ? ` — ${cf.park.s}` : ''}. 지방자치단체 체육공원 안 운동시설 이용료(면세, 재정경제부 부가가치세제과-306)에 해당하지 않음`); if (cf.lessons.v === 'no') cfx.push(`면세 교육용역(강좌) 수입으로 볼 것 없음${cf.lessons.s ? ` — ${cf.lessons.s}` : ''}`); }
      for (const x of cfx) L.push(`  이 시설 확인: ${x}`);
  /* 확인 사실을 모은 증빙 글(예시 설정 evidence)이 있으면 그 파일을 가리킨다 — 2026-12-15 운영자 '근거 자료도 다시 검토해' */
  const cfe = cfx.length ? [...(pf?.evidence ?? []), ...(parent?.evidence ?? [])].find(e => /과세요건_확인/.test(e.name)) : undefined; if (cfe) L.push(`  (확인 사실의 출처: 04_시설_증빙/${cfe.name})`); }
    if (ft) { for (const b of ft.basis ?? []) if (b.law in LAWFULL) addArt(b); for (const r of ft.rulings ?? []) if (!rul.includes(r)) rul.push(r); }
    /* 과세기간별 공급가액 비율 시설(pmode)은 그 과세기간 사용료 수입 실적(과세·면세 공급가액)을 근거로 적고 표를 붙인다 — 2026-12-14 분기 증빙 검증(면적 비율 문장만 있고 실적 자료가 없었음) */
    const pv = of?.pmode ? of.psplit?.[it.c.k] : undefined;
    if (pv && pv.tax + pv.ex > 0) { shared = true; const r = pv.tax / (pv.tax + pv.ex); const lb = of?.plabel;
      L.push(`  과세 몫: ${(r * 100).toFixed(1)}% — 과세·면세 사업에 함께 쓰는 시설이라 이 과세기간의 과세 공급가액 ÷ (과세 + 면세 공급가액) 비율만 공제(부가가치세법 제40조, 시행령 제81조 제1항)`,
        `  ${it.label} 사용료 수입: 과세 ${fmt(pv.tax)}원(${lb?.tax ?? '과세'}, 부가세 뺀 공급가액) · 면세 ${fmt(pv.ex)}원(${lb?.ex ?? '면세'}${pv.exyr ? ` — 반기 실적표 값보다 큰 ${pv.exyr}년 연간 면세 실적 ${fmt(pv.yex ?? 0)}원 ÷ 2를 써서 과세 몫을 적게 잡음` : ''})${pv.yr ? ` — 반기 실적이 없어 ${pv.yr}년 연간 실적(과세 ${fmt(pv.ytax ?? 0)}원 · 면세 ${fmt(pv.yex ?? 0)}원)을 반으로 나눈 값` : ''} (04_시설_증빙의 사용료 수입 실적표)`);
      evid.set(`사용료_수입실적_과세기간별_${safeName(f.fac)}.csv`, csv([['시설', f.fac], ['과세기간', it.label], [], ['구분', '내용', '공급가액(원)'], ['과세', lb?.tax ?? '과세 사용료', pv.tax], ['면세', lb?.ex ?? '면세 사용료', pv.ex], ['합계', '', pv.tax + pv.ex], ['과세 몫', '과세 ÷ 합계', `${(r * 100).toFixed(2)}%`],
        ...(pv.yr ? [[], ['반기 실적이 없어 연간 실적을 반으로 나눔'], ['연도', pv.yr], ['연간 과세 공급가액(원)', pv.ytax ?? 0], ['연간 면세 공급가액(원)', pv.yex ?? 0]] : pv.exyr ? [[], ['면세 공급가액은 반기 실적표 값보다 큰 연간 실적 ÷ 2를 씀(과세 몫을 적게 잡는 쪽)'], ['연도', pv.exyr], ['연간 면세 공급가액(원)', pv.yex ?? 0]] : []),
        [], ['출처: 시설 담당 부서의 사용료 수입 실적표(과세 사용료는 부가세를 뺀 공급가액). 근거: 부가가치세법 시행령 제81조 제1항 — 공통매입세액은 그 과세기간의 총공급가액 중 면세공급가액 비율로 안분']])); }
    const w = ev.works[f.fac] ?? Object.entries(ev.works).find(([k]) => k.split('(')[0] === f.fac.split('(')[0])?.[1];
    /* 공사 내역서로 공종을 나눈 시설은 sh 가 공종을 나눈 뒤 공제 몫(w.eff)이라 '과세 면적 비율'이라 부르면 공종 분류표의 면적 비율과 숫자가 어긋난다(2026-12-15 근거 자료 검토) */
    if (!(pv && pv.tax + pv.ex > 0) && typeof sh === 'number' && sh > 0 && sh < 1) { shared = true; L.push(w ? `  과세 몫: 과세 면적 비율 ${(w.area * 100).toFixed(1)}% — 같이 쓰는 건물·부지라 과세 면적 비율만 공제(부가가치세법 제40조, 시행령 제81조 제4항). 공사비는 아래 공종 분류로 나눈 공제 몫을 씀` : `  과세 몫: ${(sh * 100).toFixed(1)}% — 같이 쓰는 건물·부지라 과세 면적 비율만 공제(부가가치세법 제40조, 시행령 제81조 제4항)`); }
    if (w || pf?.works) works = true;
    if (w) { wsrc.push(safeName(w.src)); L.push(`  공사 내역서로 공종을 나눔: 토지 조성·무료 구역${w.sums.civil > 0 ? '·건물 건립의 토목공사' : ''} 몫을 빼고 공제 몫 ${(w.eff * 100).toFixed(2)}% (04_시설_증빙의 공종 분류표)`);
      { const bld = !!pf?.works || /건립|신축|증축/.test(f.fac); const ub = w.lines.filter(l => l.cls === 'common' && W_UNDER.test(l.label.replace(/\s+/g, '')) && (bld || UNDER_DRAW.test(l.label))); for (const l of w.lines) for (const r of worksBasis(l, bld).r) if (!rul.includes(r)) rul.push(r);
        const wl = w.wallOk !== false ? w.lines.filter(l => l.cls === 'wall') : []; const wh = w.wallOk === false ? w.lines.filter(l => l.cls === 'wall') : [];
        if (wh.length) L.push(`  옹벽·석축(${wh.length}줄, ${fmt(Math.round(wh.reduce((n, l) => n + l.amt, 0)))}원)은 건물·시설을 받치는지 도면으로 확인되지 않아 이번 청구의 공제 몫에 넣지 않음`);
        if (wl.length) L.push(`  옹벽·석축(${wl.length}줄, ${fmt(Math.round(wl.reduce((n, l) => n + l.amt, 0)))}원)은 콘크리트·석재로 따로 쌓은 구조물이라 토지와 구분되는 감가상각자산인 구축물로 보아 과세 면적 비율로 공제 — 부가가치세 집행기준 39-80-1, 조세심판원 조심2014부3273(임야를 평탄화한 공장 부지에서 지상 건축물의 안전을 위해 따로 쌓은 옹벽)·조심2013부1373(건물을 앉히려 쌓은 석축·옹벽), 국세청 심사부가2010-0206(성토·절토면을 지키는 철근콘크리트 옹벽)·심사부가2008-0092(공장 부지 경사면 옹벽·석축)(03_국세청회신·판례). 부지를 깎고 쌓은 흙깎기·흙쌓기·부지 정지는 토지 가치를 높이는 공사라 뺌(시행령 제80조 제1호, 집행기준 39-80-1 ① 제4호)${w.wallSrc ? `. 옹벽 위치: ${w.wallSrc}` : ''}`);
        { const pt = w.lines.filter(l => l.cls === 'tax' && PART_TAX.test(l.label)), pf2 = w.lines.filter(l => l.cls === 'free' && PART_FREE.test(l.label)); const sm = (a: typeof pt) => fmt(Math.round(a.reduce((n, l) => n + l.amt, 0)));
          if (pt.length) L.push(`  유료 구장만 받치는 옹벽 구간(${pt.length}줄, ${sm(pt)}원 — 구간 길이 비례)은 과세사업 전용 구축물이라 전액 공제(시행령 제81조 제1항 실지귀속)${pf2.length ? `, 주차장 진입부 등 무료·면세 구역만 받치는 구간(${pf2.length}줄, ${sm(pf2)}원)은 공제하지 않음(부가가치세법 제39조 제1항 제7호)` : ''}, 나머지 구간은 과세 면적 비율${w.wallSrc && !wl.length ? ` — ${w.wallSrc}` : ''}`); }
        { const fw = w.lines.filter(l => l.cls === 'free' && FREE_DRAW.test(l.label)); if (fw.length) L.push(`  무료 구역만 받치는 옹벽(${fw.length}줄, ${fmt(Math.round(fw.reduce((n, l) => n + l.amt, 0)))}원)은 과세사업에 쓰지 않는 구역의 구축물이라 공제하지 않음(부가가치세법 제39조 제1항 제7호)${w.wallSrc ? ` — ${w.wallSrc}` : ''}`); }
        if (ub.length) L.push(`  지하층 공사(흙막이·버팀보·터파기 등 ${ub.length}줄, ${fmt(Math.round(ub.reduce((n, l) => n + l.amt, 0)))}원)는 건물을 짓는 공사라 토지 관련이 아니므로 과세 면적 비율로 공제 — 국세청 부가22601-1375·부가46015-65, 부가가치세 집행기준 39-80-1(03_국세청회신·판례). 부지 조성·기존 건축물 철거 공종은 뺌(시행령 제80조, 재소비-208)`); }
      evid.set(`공사내역서_공종분류_${safeName(f.fac)}.csv`, csv([['시설', f.fac], ['내역서 파일', w.src], ['과세 면적 비율', `${(w.area * 100).toFixed(1)}%`], ['공종을 나눈 뒤 공제 몫', `${(w.eff * 100).toFixed(2)}%`], [], ['분류', '금액(원)', '뜻'], ...Object.entries(w.sums).filter(([, v]) => Math.round(v) !== 0).map(([k, v]) => [k, Math.round(v), k === 'wall' && w.wallOk === false ? '옹벽·석축 — 건물·시설을 받치는지 도면으로 확인하지 않아 이번 청구에 넣지 않음' : WCLS[k] ?? '']) /* 0원 분류는 적지 않음 — 세무서에 내는 표(2026-12-07 재검토) */, [], ['공종', '분류', '금액(원)', '근거'], ...w.lines.map(l => l.cls === 'wall' && w.wallOk === false ? [l.label, '옹벽·석축 — 건물·시설을 받치는지 도면으로 확인하지 않아 이번 청구에 넣지 않음', Math.round(l.amt), '이번 청구의 공제 몫에서 뺌 — 건물·시설을 받치는 구축물인지 도면으로 확인되지 않음(사유서 1번과 같음)'] : [l.label, WCLS[l.cls] ?? l.cls, Math.round(l.amt), worksBasis(l, !!pf?.works || /건립|신축|증축/.test(f.fac)).t])])); }
    /* 예시 설정의 조사 메모(note)는 사이트 안 작업 메모라 세무서에 내는 근거 글·06 엑셀에 싣지 않는다 — 2026-12-13 분기 서류 재검토: '세입예산서 짐작 키', '「파일 한꺼번에」에 놓으면', '주소 확인 필요', 지금과 다른 옛 공제 비율이 들어가 있었음(12-08 [이렇게 하세요]를 뺀 것과 같은 까닭) */
    const note = '';
    /* [이렇게 하세요]는 화면에서 담당자가 할 일(칸에 넣기·다음 신고)이라 세무서에 내는 근거 글에서 뺀다(2026-12-08 분기 서류 재검토) */
    const lw = pf?.law ?? parent?.law; /* 세무서에 내는 06·07 에는 예시 설정이 tx 로 표시한 법 규정·회신 설명만 — 지금 판단·반대 해석·기관 회신·할 일은 담당자용(2026-12-13 분기 서류 세 번째 검토) */ const lwItems = (lw?.items ?? []).filter(x => x.tx).map(x => ({ t: x.t, b: typeof x.tx === 'string' ? x.tx : x.b })); for (const x of lwItems) L.push(`  [${x.t}] ${x.b}`); for (const r of lw?.rulings ?? []) if (!rul.includes(r)) rul.push(r);
    facs.push({ fac: f.fac, n: f.n, claim: f.claim, type: ft?.name ?? '', status: ft ? (ft.status === 'taxable' ? '과세' : ft.status === 'exempt' ? '면세' : '확인') : '', cond: ft?.cond ?? '', share: pv && pv.tax + pv.ex > 0 ? `${(pv.tax / (pv.tax + pv.ex) * 100).toFixed(1)}% — 이 과세기간 과세 공급가액 비율만 공제(부가가치세법 제40조, 시행령 제81조 제1항)` : typeof sh === 'number' && sh > 0 && sh < 1 ? `${(sh * 100).toFixed(1)}% — 과세 면적 비율만 공제(부가가치세법 제40조, 시행령 제81조 제4항)` : '전액',
      works: w ? `공사 내역서로 토지 조성·무료 구역${w.sums.civil > 0 ? '·건물 건립의 토목공사' : ''} 몫을 빼고 공제 몫 ${(w.eff * 100).toFixed(2)}%` : '', note: note ?? '', law: [...cfx.map(x => `[이 시설 확인] ${x}`), ...lwItems.map(x => `[${x.t}] ${x.b}`)].join('\n\n') });
    for (const e of [...(pf?.evidence ?? []), ...(parent?.evidence ?? [])]) evid.set(e.name, e.text);
    /* 담당자가 올린 공사 내역서 원본(준공·설계 내역서)과 나라장터 계약 목록(계약일·업체·금액·준공) — 같은 시설 묶음(이름 첫 낱말이 같은 시설) */
    /* 시설 묶음 = 예시 설정 split 으로 이어진 시설(위·아래). 이름 첫 낱말만 보면 진밭골 야영장에 진밭골 생활체육센터 내역서·계약이 붙었다(2026-12-14 분기 증빙 검증) */
    const head = (n: string) => n.split(/[\s(]/)[0]; const up = (n: string, d = 0): string => { if (!pre?.facilities.find(x => x.name === n)?.sub) return n; const ps = (pre?.facilities ?? []).filter(x => x.name !== n && (x.split ?? []).some(s => s.to === n)); return ps.length === 1 && d < 5 ? up(ps[0].name, d + 1) : n; };   /* 하위 시설(sub)만 위로 — 본 시설끼리 옮기는 줄(수성구민운동장 → 고산구민운동장 물품)로 묶이지 않게. 여러 시설이 옮겨 보내는 공용 묶음(토지 취득·진입로 등)은 어느 묶음에도 넣지 않음 */
    const fam = (n: string) => pre?.facilities.length ? up(n) === up(f.fac) : head(n) === head(f.fac);
    for (const [k, v] of Object.entries(ev.workFiles ?? {})) if (k === f.fac || fam(k)) bin_.set(`공사내역서_원본_${safeName(v.name)}`, v.data);
    if (ev.ctr) { const ids = new Set((ev.org?.facilities ?? []).filter(x => fam(x.name)).map(x => x.id)); const seen = new Set<string>();
      const rows = ev.ctr.rows.filter(r => r.a && ids.has(r.a.fid) && !seen.has(r.c.no) && seen.add(r.c.no)).sort((x, y) => x.c.date.localeCompare(y.c.date));
      if (rows.length) evid.set(`나라장터_계약목록_${safeName(up(f.fac).split('(')[0].trim())}.csv`, csv([['계약일', '종류', '계약명', '업체(상호)', '업체 사업자등록번호', '계약금액(이번 차수, 원)', '총계약금액(원)', '끝나는 날(준공·납품)', '계약방법', '나라장터 계약 상세'],
        ...rows.map(r => [r.c.date, r.c.k, r.c.nm, r.c.corps.map(c => c.nm).join(' · '), r.c.corps.map(c => bizno(c.no)).join(' · '), r.c.amt || r.c.tot, r.c.tot, r.c.fin ?? '', r.c.mth, r.c.url ? (/^https?:/.test(r.c.url) ? r.c.url : `https://www.g2b.go.kr/link/FIUA027_01/single/?${r.c.url}&srchName=ctrtCrst&openUrl=Y`) : '']),
        [], ['출처: 조달청 나라장터 계약정보서비스(공공데이터포털 15129427). 이 시설에 붙은 계약만 — 계약서·준공(기성)검사조서 원본은 계약 부서 보관']])); }
  }
  if (!(it.q?.facs ?? []).length) L.push('', '● 시설별 내역 없음 — 신고서 숫자만으로 고친 분기(안분·정산 재계산 등). 이유는 같은 폴더 05 사유서');
  /* 사유서(청구 이유)가 드는 조문은 모두 02_법령_조문에 — 신고서 숫자만으로 고친 분기(안분·정산 재계산)는 시설 내역이 없어 시행령 제81·82조가 빠졌다(2026-12-06) */
  { const KEY: Record<string, string> = { '국세기본법': 'basic', '부가가치세법': 'act', '부가가치세법 시행령': 'decree', '부가가치세법 시행규칙': 'rule', '조세특례제한법': 'special', '조세특례제한법 시행령': 'special_decree' };
    const txt = corrReason(it.c).replace(/같은 법 시행령/g, '부가가치세법 시행령');
    for (const m of txt.matchAll(/(국세기본법|부가가치세법|조세특례제한법)(\s*시행령|\s*시행규칙)?\s*((?:제\d+조(?:의\d+)?(?:\s*제\d+항)?(?:\s*제\d+호)?\s*[·,및]?\s*)+)/g)) { const law = KEY[`${m[1]}${m[2] ? ' ' + m[2].trim() : ''}`]; if (!law) continue; for (const x of m[3].matchAll(/제\d+조(?:의\d+)?/g)) addArt({ law, art: x[0] }); }
    if (/시행령 제8[12]조|안분|정산/.test(txt)) { shared = true; } }
  if (shared) { addArt({ law: 'act', art: '제40조' }); addArt({ law: 'decree', art: '제81조' }); for (const r of SHARED_RULINGS) if (!rul.includes(r)) rul.push(r); }
  if (works) { addArt({ law: 'decree', art: '제80조' }); addArt({ law: 'decree', art: '제82조' }); }
  if (added) { addArt({ law: 'decree', art: '제74조' }); addArt({ law: 'decree', art: '제108조' }); addArt({ law: 'act', art: '제60조' }); }
  /* 07 근거 요약·시설 법 설명이 드는 조문도 02_법령_조문에(같은 검토: 시행령 제4조를 인용하고 붙이지 않았음) — '시행령'만 쓴 것은 부가가치세법 시행령 */
  { const KEY2: Record<string, string> = { '국세기본법': 'basic', '부가가치세법': 'act', '부가가치세법 시행령': 'decree', '부가가치세법 시행규칙': 'rule', '시행령': 'decree', '시행규칙': 'rule' };
    const txt = L.join('\n').replace(/같은 법 시행령/g, '부가가치세법 시행령');
    for (const m of txt.matchAll(/(국세기본법|부가가치세법)?\s*(시행령|시행규칙)?\s*((?:제\d+조(?:의\d+)?(?:\s*제\d+항)?(?:\s*제\d+호)?\s*[·,및]?\s*)+)/g)) { if (!m[1] && !m[2]) continue; if (m[1] === '국세기본법' && m[2]) continue; const law = KEY2[m[1] && m[2] ? `${m[1]} ${m[2]}` : (m[1] ?? m[2])!]; if (!law) continue; for (const x of m[3].matchAll(/제\d+조(?:의\d+)?/g)) addArt({ law, art: x[0] }); } }
  if (/예정/.test(it.c.kind ?? '')) addArt({ law: 'act', art: '제49조' });   /* 04 주석이 드는 가산세 없음(시행령 제108조 제6항)까지 — 2026-12-13 일곱 번째 검토 */
  /* 예정신고분은 06 「경정 내용」 기한 칸이 서면법규과-385(확정신고기한부터 5년)에 기댄다 — 그 회신을 03·06 판례 시트에 붙임(일곱 번째 검토: 인용만 하고 붙이지 않았음) */
  if (/예정/.test(it.c.kind ?? '') && !rul.includes('nts-2013-385')) rul.push('nts-2013-385');
  /* 반대 결론 사례(rules.yml adverse: true)는 담당자용 — 세무서에 내는 06·07 에 붙이지 않는다(2026-12-13 분기 서류 세 번째 검토) */
  /* 원문을 받지 못한 판례·회신(요지·2차 요약만 — rulings/<id>.txt 없음)도 세무서에 내는 06·07 에 붙이거나 인용하지 않는다: 세무서가 원문을 찾아 맞춰 볼 수 없는 근거는 확인되지 않은 근거(2026-12-15 운영자 '근거 자료도 다시 검토해' — 수영 강습 지방법원 판결 2건·심판례 1건이 요지만으로 03 폴더에 들어가 있었음) */
  const R = rul.map(id => (D.rulings ?? []).find(r => r.id === id)).filter((r): r is NonNullable<typeof r> => !!r && !r.adverse && !!r.text);
  L.push('', '■ 근거 법령(02_법령_조문 — 국가법령정보센터 현행 원문)', ...arts.map(b => `  ${LAWFULL[b.law] ?? b.law} ${b.art}`),
    '', '■ 국세청 회신·판례(03_국세청회신·판례)', ...(R.length ? R.map(r => `  ${r.no} — ${r.title}`) : ['  없음']),
    '', '■ 증빙', `  이 묶음(04_시설_증빙): ${evid.size + bin_.size ? [...evid.keys(), ...bin_.keys()].join(' · ') : '없음'}`,
    '  담당 부서 보관 — 세무서가 요청하면 냄: 계약서·준공(기성)검사조서, 준공도면 원본(04 의 도면 근거 글이 가리키는 도면), 건축물대장 발급본(정부24·세움터), 공유재산 관리대장, 시설 조례 요금표, 사용료 수입 실적표 원본과 과세 매출 신고 내역(과세표준 명세)',
    '  같은 분기 폴더: 01 경정청구서와 첨부서류 PDF, 06 경정 내용·근거 법령·판례·국세청 회신 엑셀');
  /* '■ 꼭 확인할 것'(홈택스 목록조회로 받는 쪽 번호 확인)은 담당자 할 일이라 00 안내에만 — 07 은 세무서에 내는 근거(2026-12-13 네 번째 검토) */
  return { L, arts, R, evid, bin_, facs, added, wsrc };
}
async function evidZip(it: QItem, org: string, ev: EvidCtx, g0?: Gathered): Promise<Uint8Array> {
  const { L, arts, R, evid, bin_ } = g0 ?? evidGather(it, org, ev);
  const files: { name: string; data: string | Uint8Array }[] = [{ name: '01_근거_요약.txt', data: CRLF(L.join('\n')) }];
  for (const b of arts) { const t = ev.laws?.arts[`${b.law}|${b.art}`]; if (t) files.push({ name: `02_법령_조문/${LAWFULL[b.law] ?? b.law}_${b.art}.txt`, data: CRLF(`${LAWFULL[b.law] ?? b.law} ${b.art} — 국가법령정보센터 원문${ev.laws?.fetched ? `(${ev.laws.fetched} 받음)` : ''}\n\n${t}`) }); }
  if (!ev.laws) files.push({ name: '02_법령_조문/조문_원문을_받지_못함.txt', data: CRLF(`조문 원문을 받지 못했습니다(연결 끊김). 국가법령정보센터에서 확인하세요:\n${arts.map(b => `  ${LAWFULL[b.law] ?? b.law} ${b.art}`).join('\n')}`) });
  for (const r of R) files.push({ name: `03_국세청회신·판례/${safeName(r.no)}.txt`, data: CRLF([r.no, r.title, '', '[요지]', r.gist, ...(r.note ? ['', '[참고]', r.note] : []), ...(r.url ? ['', `출처: ${r.url}`] : []), ...(r.text ? ['', '[원문]', r.text] : r.verify ? ['', '※ 2차 자료에 실린 요지'] : [])].join('\n')) });
  for (const [k, v] of evid) files.push({ name: `04_시설_증빙/${k}`, data: k.endsWith('.txt') ? CRLF(v) : v });
  for (const [k, v] of bin_) files.push({ name: `04_시설_증빙/${k}`, data: v });
  return new Uint8Array(await zipStore(files).arrayBuffer());
}

/** 분기 목록 요약(맨 위 파일) */
/** 신고서 대비 경정 비교 엑셀 — 운영자 지시 2026-12-08 '비교 엑셸 자료는 앱에서도 다운 받을 수 있게해'(보고로 낸 비교표와 같은 짜임).
 *  0 연도별 합계 · 1 전체 분기 금액 · 2 신고서 칸 비교(당초 → 경정 후, 바뀐 칸과 제22호 명세서 줄) · 3 분기별 시설 내역(청구·뺌·카드) · 4 바뀐 이유와 근거(올린 자료에서 뽑음).
 *  새 계산 없음 — 분기 서류 02·03 과 같은 값(filingRows·ndRows). 판정은 참고이며 기관의 판단이 아니다 */
export function compareXlsx(items: QItem[], org: string, today: string): Blob {
  const L = [...items].sort((a, b) => a.c.k.localeCompare(b.c.k) || months(a.c, a.q)[0] - months(b.c, b.q)[0]);
  const per = (it: QItem) => { const [y, h] = it.c.k.split('-').map(Number); const [f, t] = months(it.c, it.q); return `${y}년 제${h}기 ${it.c.kind}(${f}~${t}월)`; };
  const qlab = (it: QItem) => { const [f, t] = months(it.c, it.q); return `${it.c.k.slice(0, 4)}-${qName(f, t)}`; };
  const pct = (s?: number) => s == null || s >= 1 ? '전액(과세 전용)' : `${Math.round(s * 1000) / 10}%`;
  const R = L.map(it => ({ it, F: filingRows(it.c, it.q?.d, it.q), N: ndRows(it.c, it.q?.d, it.q?.split.cutAmt ?? null, fullMoved(it.q), it.q?.split) }));
  const buy = (F: ReturnType<typeof filingRows>, n: number) => F.buys.find(x => x.n === n);
  const tot = L.reduce((s, x) => s + x.c.delta, 0); const cardTot = L.reduce((s, x) => s + (x.q?.split.card ?? 0), 0);
  /* 0. 연도별 합계 */
  const Y = new Map<string, { n: number; amt: number; card: number }>();
  for (const it of L) { const y = it.c.k.slice(0, 4); const o = Y.get(y) ?? { n: 0, amt: 0, card: 0 }; o.n++; o.amt += it.c.delta; o.card += it.q?.split.card ?? 0; Y.set(y, o); }
  const A: Cell[][] = [['연도', '분기(신고서) 수', '돌려받을 세액(원)', '그 가운데 카드 (15)(원)']]; for (const [y, o] of [...Y].sort((a, b) => a[0].localeCompare(b[0]))) A.push([`${y}년`, o.n, o.amt, o.card]);
  const ast: Record<number, number> = { [A.length]: 1 }; A.push(['합계', L.length, tot, cardTot]); A.push([], [`${org} · ${today} 작성 · 계산 버전 ${VAT_BUILD} — 판정은 참고이며 기관의 판단이 아닙니다.`]);
  /* 1. 전체 분기 금액 */
  const B: Cell[][] = [['분기', '과세기간(신고서)', '돌려받을 세액(원)', '(17) 당초 불공제 세액', '(17) 경정 후 불공제 세액', '(18) 당초 공제 세액', '(18) 경정 후 공제 세액', '그 가운데 카드 (15)', '경정청구 기한', '주된 시설(세액 큰 순 3개)']];
  for (const { it, F } of R) { const c17 = buy(F, 17), c18 = buy(F, 18); const top = (it.q?.facs ?? []).filter(f => f.claim > 0).sort((a, b) => b.claim - a.claim).slice(0, 3);
    B.push([qlab(it), per(it), it.c.delta, c17?.t0 ?? '', c17?.t1 ?? '', c18?.t0 ?? '', c18?.t1 ?? '', it.q?.split.card ?? 0, claimDue(...(it.c.k.split('-').map(Number) as [number, number])), top.map(f => `${f.fac.replace(/\(.*$/, '').trim()} ${fmt(f.claim)}`).join(' / ')]); }
  const bst: Record<number, number> = { [B.length]: 1 }; B.push(['합계', `${L.length}건`, tot, '', '', '', '', cardTot, '', '']);
  /* 2. 신고서 칸 비교 — 바뀐 칸만(당초 = 올린 신고서 숫자, 경정 후 = 분기 서류 02·03 과 같은 값) */
  const C: Cell[][] = [['분기', '과세기간(신고서)', '서식', '칸', '당초 공급가액(또는 매수)', '당초 세액', '경정 후 공급가액(또는 매수)', '경정 후 세액', '공급가액(매수) 증감', '세액 증감', '왜 바뀌나']];
  const dif = (a: number | null, b: number | null) => a != null && b != null ? b - a : '';
  const why21: Record<number, string> = { 10: '당초 신고에 넣지 않았던 세금계산서를 더함(공급가액·세액 전부)', 15: '지방자치단체구매카드로 산 지출 — 신용카드매출전표등 수령명세서로 공제', 16: '(10)~(15) 합계', 17: '과세 시설에 쓴 매입세액을 불공제에서 뺌(새로 더한 세금계산서의 면세 몫은 안분해 더함)', 18: '(16) − (17) — 돌려받을 세액' };
  for (const { it, F, N } of R) { const sp = it.q?.split;
    for (const x of [...F.sales, ...F.buys]) { if (x.a0 === x.a1 && x.t0 === x.t1) continue; C.push([qlab(it), per(it), '신고서(별지 제21호서식)', cellName(x.n, x.label), x.a0 ?? '', x.t0 ?? '', x.a1 ?? '', x.t1 ?? '', dif(x.a0, x.a1), dif(x.t0, x.t1), why21[x.n] ?? '']); }
    if (F.pay0 !== F.pay1) C.push([qlab(it), per(it), '신고서(별지 제21호서식)', '납부(환급)세액 = (9) − (18)', '', F.pay0 ?? '', '', F.pay1 ?? '', '', dif(F.pay0, F.pay1), '매입세액 공제가 늘어 그만큼 돌려받음']);
    for (const r of N) { if (r.t0 === r.t1 && r.n0 === r.n1) continue; C.push([qlab(it), per(it), '공제받지 못할 매입세액 명세서(별지 제22호서식)', `${r.label}(매수·세액)`, r.n0 ?? '', r.t0 ?? '', r.n1 ?? '', r.t1 ?? '', dif(r.n0, r.n1), dif(r.t0, r.t1), '세액을 전부 공제로 옮긴 세금계산서만 매수에서 뺌 — 과세 몫만 옮긴 것은 불공제에 남으므로 매수 그대로']); }
    if (sp && sp.addNd - sp.addLand - sp.addFree > 0) C.push([qlab(it), per(it), '공제받지 못할 매입세액 명세서 3-1 안분', '⑭ 불공제 매입세액(당초 신고에 없던 세금계산서의 면세 몫)', '', 0, '', sp.addNd - sp.addLand - sp.addFree, '', sp.addNd - sp.addLand - sp.addFree, `새로 더한 세금계산서 가운데 함께 쓰는 공종의 면세 몫을 ${ndBasis(sp.nd).how}로 안분해 (17)에 더함(${ndBasis(sp.nd).art})`]); }
  /* 3. 분기별 시설 내역 */
  const D: Cell[][] = [['분기', '과세기간(신고서)', '시설', '건수(세금계산서·업체)', '이 분기 지출 세액(원)', '공제로 옮기는 세액(원)', '과세 몫', '판정', '처리']];
  for (const it of L) { const q = it.q; if (!q) continue;
    for (const f of q.facs.filter(x => x.claim > 0).sort((a, b) => b.claim - a.claim)) D.push([qlab(it), per(it), f.fac, f.n || '', f.tax, f.claim, pct(f.share), f.label, '청구 — (17)에서 빼 (18)로']);
    for (const x of q.held) D.push([qlab(it), per(it), x.fac, x.n || '', x.tax, 0, '', `이번 청구에서 뺌: ${x.why}`, `뺌(공제 몫이면 ${fmt(x.amt)}원)`]);
    if (q.split.card > 0) D.push([qlab(it), per(it), '(카드 — 위 시설 금액에 포함) 신용카드매출전표등 수령명세서', bySup(q, true).length || '', '', q.split.card, '', '지방자치단체구매카드 지출', '(15) 그 밖의 공제매입세액로 공제']); }
  /* 4. 바뀐 이유와 근거 — 올린 자료에서 뽑음(시설 이름·비율은 설정·지출 줄의 값 그대로) */
  const nds = new Map<number, number>(); for (const it of L) for (const [n, x] of Object.entries(it.q?.d.nd?.reasons ?? {})) if (x?.tax && Number(n) >= 1 && Number(n) <= 8) nds.set(Number(n), (nds.get(Number(n)) ?? 0) + x.tax);   /* ⑨ 합계 줄은 사유가 아님 */
  const ndNames = [...nds].sort((a, b) => b[1] - a[1]).map(([n]) => ND.find(x => x[0] === n)?.[1] ?? `사유 ${n}`);
  const allZero18 = R.every(({ F }) => !(buy(F, 18)?.t0));
  const facAll = new Map<string, { share: number[]; n: number; claim: number; label: string }>();
  for (const it of L) for (const f of it.q?.facs ?? []) { if (f.claim <= 0) continue; const o = facAll.get(f.fac) ?? { share: [], n: 0, claim: 0, label: f.label }; o.share.push(f.share ?? 1); o.n++; o.claim += f.claim; facAll.set(f.fac, o); }
  const full = [...facAll].filter(([, o]) => o.share.every(s => s >= 1)).sort((a, b) => b[1].claim - a[1].claim);
  const mixed = [...facAll].filter(([, o]) => o.share.some(s => s < 1)).sort((a, b) => b[1].claim - a[1].claim);
  const rng = (a: number[]) => { const lo = Math.min(...a), hi = Math.max(...a); return lo === hi ? pct(lo) : `${pct(lo)}~${pct(hi)}(과세기간별)`; };
  const works = mixed.filter(([f, o]) => /공종|내역서|조성|건립|신축/.test(f + o.label));
  const added = R.filter(({ it }) => (it.q?.split.add ?? 0) > 0);
  const heldAll = new Map<string, { why: string; n: number; tax: number }>(); for (const it of L) for (const x of it.q?.held ?? []) { const o = heldAll.get(x.fac) ?? { why: x.why, n: 0, tax: 0 }; o.n++; o.tax += x.tax; heldAll.set(x.fac, o); }
  const E: Cell[][] = [['항목', '어떻게 달라지나(이유)', '근거']];
  E.push(['당초 신고의 모습', `매입세액을 (17) 공제받지 못할 매입세액에 넣고 제22호 명세서에는 ${ndNames.length ? ndNames.join(' · ') : '불공제 사유'}로 적음${allZero18 ? ' — (18) 공제받는 매입세액은 모든 분기 0' : ''}.`, '부가가치세법 제39조 제1항, 별지 제22호서식']);
  E.push(['경정의 뼈대', '사용료를 부가가치세 포함으로 받아 과세 매출로 신고하는 시설에 쓴 매입세액을 불공제 사유에서 빼 (18) 공제받는 매입세액으로 옮김. 매출 쪽 칸과 가산세는 당초 그대로.', '부가가치세법 제38조(과세사업 매입세액 공제), 제26조 제1항 제18호·시행령 제46조 제3호(지자체 과세 사업), 국세기본법 제45조의2(경정청구)']);
  if (full.length) E.push(['과세 전용 시설 — 전액 공제(실지귀속)', full.map(([f, o]) => `${f}(${o.n}개 분기, ${fmt(o.claim)}원)`).join(' · '), '부가가치세법 제40조, 집행기준 40-81-6 제1호']);
  /* 과세기간별 공급가액 비율 시설(3-1 안분 줄의 pm, 판정 글의 '공급가액')은 제1항, 나머지는 면적 비율(제4항) — 2026-12-15 분기별 검토 */
  const pmS = new Set(items.flatMap(it => [...(it.q?.split.nd ?? []).filter(x => x.pm).map(x => x.fac), ...(it.q?.facs ?? []).filter(f => /공급가액/.test(f.label)).map(f => f.fac)]));
  const mxA = mixed.filter(([f]) => !pmS.has(f)), mxP = mixed.filter(([f]) => pmS.has(f)); const mxL = (L: typeof mixed) => L.map(([f, o]) => `${f} ${rng(o.share)}(${o.n}개 분기, ${fmt(o.claim)}원)`).join(' · ');
  if (mxP.length) E.push(['과세·면세가 섞인 시설 — 과세기간 공급가액 비율로 안분', mxL(mxP), '부가가치세법 시행령 제81조 제1항(그 과세기간 총공급가액 중 면세공급가액 비율)']);
  if (mxA.length) E.push(['과세·면세가 섞인 시설 — 사용 면적 비율로 안분', mxL(mxA), '부가가치세법 시행령 제81조 제4항(공급가액이 없을 때 사용 면적 비율), 대법원 2017두55329']);
  if (works.length) E.push(['조성·건립 공사비 — 준공(공사)내역서 공종으로 나눔', `${works.map(([f]) => f).join(' · ')}: 토지 조성 공종(부지 정지·절토·성토)은 공제 안 함, 건물·시설물 공종과 옹벽·석축(토지와 구분되는 구축물)은 과세 면적 비율. 내역서는 분기 서류의 「${ATT_DIR}」 폴더에 함께 냄.`, '부가가치세법 시행령 제80조 제1호·제3호, 시행령 제81조 제4항, 집행기준 39-80-1, 조심2014부3273, 심사부가2010-0206']);
  if (cardTot > 0) E.push(['카드 지출', `지방자치단체구매카드로 산 지출(${R.filter(({ it }) => (it.q?.split.card ?? 0) > 0).length}개 분기, ${fmt(cardTot)}원)은 세금계산서가 아니라 (15) 그 밖의 공제매입세액(신용카드매출전표등 수령명세서)으로 — (16) 합계도 그만큼 증가.`, '부가가치세법 제46조 제3항, 시행령 제88조 제5항, 별지 제16호서식(1)']);
  E.push(['제22호 명세서 매수', '세액을 전부 공제로 옮긴 세금계산서만 매수에서 빼고, 과세 몫만 옮긴 세금계산서는 불공제에 남으므로 매수 그대로. 공급가액은 (17)에서 뺀 금액을 사유별 세액 감소에 비례해 나눔.', '별지 제22호서식 작성 방법']);
  if (added.length) E.push(['당초 신고에 없던 세금계산서를 더한 분기', added.map(({ it }) => `${per(it)}: (10)·(16)에 ${fmt(it.q!.split.addFull)}원 더하고 공제하지 않는 몫 ${fmt(it.q!.split.addNd)}원은 (17)에 더함${it.q!.split.addLand ? `(토지 조성·철거 몫 ${fmt(it.q!.split.addLand)}원 ⑥` : '('}${it.q!.split.addFree ? `${it.q!.split.addLand ? ', ' : ''}무료 구역 몫 ${fmt(it.q!.split.addFree)}원 ⑤` : ''}${it.q!.split.addNd - it.q!.split.addLand - it.q!.split.addFree > 0 ? `${it.q!.split.addLand + it.q!.split.addFree ? ', ' : ''}면세 몫 ${fmt(it.q!.split.addNd - it.q!.split.addLand - it.q!.split.addFree)}원 3-1 안분` : ''}) — 매입처별 세금계산서합계표 밑자료(04)를 함께 냄`).join(' / '), '부가가치세법 시행령 제74조 제2호(경정청구와 함께 내는 합계표), 제81조 제4항']);
  if (heldAll.size) E.push(['넣지 않은 것(지출은 있으나 이번 청구에서 뺀 시설)', [...heldAll].map(([f, o]) => `${f}(${o.n}개 분기, 지출 세액 ${fmt(o.tax)}원): ${o.why}`).join(' / '), '부가가치세법 제39조 제1항 제7호(면세사업등 관련), 제38조']);
  E.push(['확인', `돌려받을 세액 합계 ${fmt(tot)}원 · ${L.length}개 분기 · 계산 버전 ${VAT_BUILD}. 판정은 참고이며 기관의 판단이 아닙니다 — 제출 전 금액·사실을 기관이 확인합니다.`, '']);
  const est: Record<number, number> = {}; for (let i = 1; i < E.length; i++) est[i] = 4;
  return xlsxBlob([
    { name: '0. 연도별 합계', rows: A, widths: [12, 16, 20, 20], style: ast },
    { name: '1. 전체 분기 금액', rows: B, widths: [11, 26, 18, 18, 18, 16, 18, 14, 12, 70], style: bst },
    { name: '2. 신고서 칸 비교', rows: C, widths: [11, 24, 30, 46, 20, 16, 20, 16, 18, 16, 60] },
    { name: '3. 분기별 시설 내역', rows: D, widths: [11, 24, 58, 12, 16, 18, 16, 40, 30] },
    { name: '4. 바뀐 이유와 근거', rows: E, widths: [30, 110, 60], style: est }]);
}

export function quarterIndex(items: QItem[], org: string, today: string, attach = false, nf: NextFin[] = []): string {
  const L = [...items].sort((a, b) => claimDue(...(a.c.k.split('-').map(Number) as [number, number])).localeCompare(claimDue(...(b.c.k.split('-').map(Number) as [number, number]))));
  return [`분기(신고서)별 경정청구 서류 — ${org} (${today})`, '', '신고서 한 장(한 분기)마다 폴더 하나입니다. 경정청구 기한이 가까운 것부터 내세요.', attach ? `먼저 신청하고, 증빙은 세무서가 요구하면 그때 냅니다 — 폴더마다 01 PDF 와 「${ATT_DIR}」 폴더의 준공(공사)내역서(공종 분류의 근거, 있는 분기만)를 내고, 06 엑셀·07 증빙 압축파일은 보관해 두다가 보완 요청이 오면 보냅니다.` : '먼저 신청하고, 증빙은 세무서가 요구하면 그때 냅니다 — 폴더마다 01 PDF 하나만 내고, 06 엑셀·07 증빙 압축파일은 보관해 두다가 보완 요청이 오면 보냅니다.', '같은 과세기간(1~6월·7~12월)의 예정·확정 경정청구서는 기한이 같으니 같은 날 함께 내세요(예정신고분도 확정신고기한부터 5년, 국세청 서면법규과-385).', '',
    ...L.map(it => { const [y, h] = it.c.k.split('-').map(Number); const cd = claimDue(y, h); const left = days(cd, today); return `- ${it.label}: 돌려받을 세액 ${fmt(it.c.delta)}원 · 기한 ${cd}${left >= 0 ? ` (D-${left})` : ' (지남)'} → 폴더 ${it.folder}`; }), '',
    `합계 ${fmt(items.reduce((s, x) => s + x.c.delta, 0))}원 · ${items.length}건 · 계산 버전 ${VAT_BUILD}`, '',
    /* 확정신고가 아직인 과세기간의 예정 몫 — 경정청구 폴더 없이 확정신고서 (13)으로(2026-12-13 운영자 '넣어') */
    ...(nf.length ? ['■ 경정청구하지 않고 다음 확정신고에 넣는 몫(위 합계에 없음)', ...nf.map(x => x.noRows ? `- ${x.label}: 예정신고서는 올렸지만 ${x.months} 지출 내역이 없어 세지 못했습니다 → 그 지출을 올리면 ${koDate(x.finDue)}까지 내는 ${x.k.replace(/^(\d{4})-(\d)$/, '$1년 제$2기')} 확정신고서의 (13) 예정신고 누락분(매입) 칸에 넣을 몫을 셉니다(부가가치세법 제49조 제1항 — 이 과세기간 확정신고기한이 아직이라 경정청구 대상이 아님).` : `- ${x.label}: ${fmt(x.gain)}원 → ${koDate(x.finDue)}까지 내는 ${x.k.replace(/^(\d{4})-(\d)$/, '$1년 제$2기')} 확정신고서의 (13) 예정신고 누락분(매입) 칸에 넣어 공제받습니다(부가가치세법 제49조 제1항 — 이 과세기간 확정신고기한이 아직이라 경정청구 대상이 아님). 시설별: ${x.facs.slice(0, 8).map(f => `${f.fac.replace(/\(.*?\)/g, '').trim()} ${fmt(f.claim)}원`).join(' · ')}${x.facs.length > 8 ? ` 외 ${x.facs.length - 8}곳` : ''}. 그 확정신고의 10~12월 매입도 같은 기준(시설별 과세 몫)으로 넣습니다. 확정신고에 넣지 못했으면 기한 뒤 경정청구(기한 ${x.cdue}, 국세청 서면법규과-385).`), ''] : []),
    '판정은 참고이며 기관의 판단이 아닙니다.'].join('\r\n');
}

