/** 경정청구서 — 국세기본법 시행규칙 별지 제16호의2서식(1) 「과세표준 및 세액의 결정(경정)청구서」 칸 배치 그대로, 숫자를 채운 인쇄용 HTML
 *  (운영자 지시 2026-11-09 '경정청구 서식도 국세청 서식에 맞게 숫자로 채워서 만들어'). 서식 원문: 국가법령정보센터 국세기본법 시행규칙 [시행 2026. 3. 20.] 별지 제16호의2서식(1) <개정 2025. 3. 21.> PDF.
 *  고친 신고서 한 장(CorrDoc)마다 한 쪽. 새 계산 없음 — 값은 신고서에서 읽은 숫자와 진단(correctedFilings)의 고친 값 그대로.
 *  부가가치세는 서식의 '산출세액' 칸을 신고서의 납부(환급)세액(매출세액 − 매입세액)으로, '납부할 세액'을 차감·가감하여 납부할 세액으로 옮긴다(작성 안내에 적음).
 *  성명·주민등록번호·주소·전화·계좌·최초신고일·서명은 비워 둔다(기관이 적음 — 이 앱은 사람 이름·전화를 다루지 않음). 판정은 참고이며 기관의 판단이 아니다. */
import { esc, fmt } from './vat_rules';
import { corrReason, type CorrDoc } from './vat_diag';
/** 경정 후 과세표준 — 함께 고치는 매출(CorrDoc.sale)이 있으면 그 공급가액을 더함 */
const tbAfter = (c: CorrDoc): number | null => c.tb == null ? null : c.tb + (c.sale?.amt ?? 0);

const won = (v: number | null | undefined) => v == null ? '' : v < 0 ? `△${fmt(-v)}` : fmt(v);
/** '2023-01-19' → '2023. 1. 19.' (서식 날짜 꼴) */
export const koDate = (d: string) => { const m = d.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); return m ? `${m[1]}. ${Number(m[2])}. ${Number(m[3])}.` : d; };
/** 서명 줄 청구인 — 신고서의 대표자가 있으면 '…구청장 이름'(상호는 ⑥ 칸에 있어 되풀이하지 않음) */
const signer = (orgName: string, rep?: string) => rep ? (headTitle(orgName) ? `${headTitle(orgName)} ${rep}` : `${orgName} ${rep}`) : orgName;
/** 신고서 칸 이름 — 지금 서식(별지 제21호서식 <개정 2026. 3. 20.>) 번호로만(운영자 2026-12-03 '경정청구서는 바뀐 서식으로'). 옛 서식 사본도 판독 때 지금 번호로 옮겨 읽는다 */
export const cellName = (n: number, label: string) => `(${n}) ${label}`;
/** 분기별 제출 묶음에서 첨부서류 칸·사유서 붙임을 그 폴더 파일로 바꿀 때 */
/** list — 지금 붙이는 것(서식 첨부서류 칸·사유서 4. 붙임), later — 세무서가 증빙을 요구하면 그때 내는 것(운영자 2026-12-07 '일단 신청하고 세무서에서 증빙자료 가져오라고 하면 그때') */
export type Att = { form: string; list: string[]; later?: string[] };
/** 법정신고기한(예정 4·10월 25일, 확정 7월·다음 해 1월 25일). 토·일이면 다음 월요일(공휴일은 반영하지 않음 — 안내에 적음) */
function dueDate(y: number, h: number, kind: string): string {
  const pre = /예정/.test(kind); const [yy, mm] = h === 1 ? (pre ? [y, 4] : [y, 7]) : (pre ? [y, 10] : [y + 1, 1]);
  const d = new Date(yy, mm - 1, 25); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
}
const CSS = `@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font-family:'Malgun Gothic','맑은 고딕',sans-serif;font-size:10pt;color:#000;margin:0;background:#eee}
.page{background:#fff;width:186mm;min-height:270mm;margin:8mm auto;padding:6mm;page-break-after:always}.page:last-child{page-break-after:auto}
.top{display:flex;justify-content:space-between;font-size:8.5pt}h1{text-align:center;font-size:16pt;margin:4mm 0 1mm;letter-spacing:1px}.sub{text-align:center;font-size:9pt;margin-bottom:2mm}
table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{border:.6pt solid #000;padding:1.6mm 2mm;vertical-align:middle;font-weight:normal;text-align:left;word-break:keep-all}
th{background:#f2f2f2}.c{text-align:center}.r{text-align:right;font-variant-numeric:tabular-nums}.v{font-weight:bold}.hint{color:#777;font-size:8.5pt}.thick{border-top:1.4pt solid #000}
.side{width:9mm;text-align:center;writing-mode:vertical-rl;letter-spacing:4px}.stmt{padding:3mm 2mm;line-height:1.7}.sig{text-align:right;padding:2mm 6mm}.to{font-size:12pt;padding:3mm 2mm}
.note{font-size:9pt;line-height:1.6}.note li{margin:1mm 0}.bar{max-width:186mm;margin:6mm auto 0;display:flex;gap:8px;align-items:center}.bar button{font:inherit;padding:6px 12px}
@media print{body{background:#fff}.page{margin:0;width:auto;min-height:auto;padding:0}.no-print{display:none}}`;

function one(c: CorrDoc, orgName: string, orgReg: string): string {
  const [y, h] = c.k.split('-').map(Number); const P = `${y}년 제${h}기 ${c.kind}`;
  const reg = c.reg || orgReg;
  const credit = c.payBefore != null && c.pen != null && c.due != null ? c.payBefore + c.pen - c.due : null;   // ⑭ = ⑫ + ⑬ − ⑮ (서식 작성방법 5의 식을 거꾸로)
  const row = (n: string, label: string, a: string, b: string, hint = '') => `<tr><th>${n} ${label}</th><td class="r v">${a}</td><td class="r v">${b}${hint ? `<div class="hint">${hint}</div>` : ''}</td></tr>`;
  const blank = (t: string) => `<span class="hint">${esc(t)}</span>`;
  return `<section class="page">
  <div class="top"><span>[별지 제16호의2서식(1)] &lt;개정 2025. 3. 21.&gt;</span><span>(앞쪽)</span></div>
  <h1>과세표준 및 세액의 결정(경정)청구서</h1>
  <table><tr><td class="sub" style="border:0">[「국세기본법」 제45조의2 또는 「소득세법」 제118조의15에 따른 결정(경정) 청구]</td><td style="width:22mm" class="c">처리기간<br>2개월</td></tr></table>
  <table class="thick">
    <colgroup><col style="width:9mm"><col style="width:30mm"><col><col style="width:32mm"><col></colgroup>
    <tr><td class="side" rowspan="3">청구인</td><th>① 성 명</th><td>${c.rep ? `<span class="v">${esc(headTitle(orgName) ? `${headTitle(orgName)} ${c.rep}` : c.rep)}</span>` : headTitle(orgName) ? `<span class="v">${esc(headTitle(orgName))}</span> ${blank('성명')}` : blank('기관장 성명')}</td><th>② 주민등록번호</th><td>${blank('(기관은 적지 않음)')}</td></tr>
    <tr><th>④ 주소(거소) 또는 영업소</th><td${c.addr ? ' class="v"' : ''}>${c.addr ? esc(c.addr) : blank('기관 소재지')}</td><th>③ 사업자등록번호</th><td class="v">${esc(reg) || blank('신고서의 사업자등록번호')}</td></tr>
    <tr><th>⑥ 상 호</th><td class="v">${esc(orgName)}</td><th>⑤ 전화번호</th><td${c.tel ? ' class="v"' : ''}>${c.tel ? esc(c.tel) : blank('담당 부서 전화')}</td></tr>
  </table>
  <table class="thick"><tr><th class="c" colspan="4">신 고 내 용</th></tr>
    <tr><th style="width:32mm">⑦ 법정신고일</th><td class="v">${dueDate(y, h, c.kind)}</td><th style="width:32mm">⑧ 최초신고일</th><td${c.filedOn ? ' class="v"' : ''}>${c.filedOn ? esc(koDate(c.filedOn)) : blank('홈택스 신고내역의 접수일')}</td></tr>
    <tr><th>⑨ 결정(경정)<br>청구이유</th><td colspan="3">${esc(corrReason(c))}<div class="hint">과세기간: ${esc(P)} · 신고서 파일 ${esc(c.file)}</div></td></tr>
  </table>
  <table><colgroup><col style="width:46mm"><col><col></colgroup>
    <tr><th class="c">구 분</th><th class="c">최 초 신 고</th><th class="c">결 정(경 정) 청 구</th></tr>
    ${row('⑩', '세 목', '부가가치세', '부가가치세')}
    ${row('⑪', '과세표준금액', won(c.tb), won(tbAfter(c)), c.tb == null ? '신고서 (9) 합계 금액' : '')}
    ${row('⑫', '산출세액', won(c.payBefore), won(c.payAfter), '부가가치세: 납부(환급)세액 = 매출세액 − 공제받는 매입세액')}
    ${row('⑬', '가산세액', won(c.pen), won(c.pen), c.pen == null ? '신고서 가산세액 계(당초와 같음)' : '당초와 같음')}
    ${row('⑭', '공제 및 감면세액', won(credit), won(credit), credit == null ? '신고서 경감·공제세액·예정신고 미환급·예정고지 등(당초와 같음)' : '⑫ + ⑬ − ⑮ (당초와 같음)')}
    ${row('⑮', '납부할 세액', won(c.due), c.due == null ? '' : won(c.due - c.delta), c.due == null ? `신고서 차감·가감하여 납부할 세액 − ${fmt(c.delta)}` : '')}
    <tr><th>⑯ 국세환급금 계좌신고</th><td colspan="2">거래은행 ${blank('         ')} 은행 ${blank('      ')} 지점 &nbsp; 계좌번호 ${blank(ACCT_HINT)}</td></tr>
    <tr class="thick"><th>⑰ 환급받을 세액</th><td colspan="2" class="r v" style="font-size:12pt">${fmt(c.delta)} 원</td></tr>
  </table>
  <table><tr><td class="stmt">「국세기본법」 제45조의2, 같은 법 시행령 제25조의3, 「소득세법」 제118조의15 및 같은 법 시행령 제178조의11에 따라 위와 같이 청구합니다.</td></tr>
    <tr><td class="sig">${todayKo()}<br><br>청구인 &nbsp; ${esc(signer(orgName, c.rep))} &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; (서명 또는 인)</td></tr>
    <tr><td class="to">${c.office ? esc(c.office) : blank('관할')} 세무서장 귀하</td></tr></table>
  <table><colgroup><col style="width:30mm"><col><col style="width:26mm"></colgroup>
    <tr><th>첨부서류</th><td>결정(경정)청구 사유 증명자료 — 최초 신고서 사본, 고친 신고서·명세서(붙임 엑셀 또는 사유서 2항), 공제받지 못할 매입세액 명세서(고친 값)${c.parts.length ? ', 공통매입세액 안분·정산 계산 근거' : ''}</td><td class="c">수수료<br>없음</td></tr></table>
</section>`;
}

/** 고친 신고서들 → 경정청구서 서식 HTML 문서(인쇄·PDF 저장용). 없으면 빈 문자열 */
/** 기관장 직위(① 성명 칸에 미리 — 이름은 넣지 않음): …구 → 구청장, …군 → 군수, …시 → 시장 */
/** 청구 날짜 = 받은 날(공무원이 적지 않게, 운영자 2026-11-24 '기관장 성명 등도 입력하지 않도록' — 다른 날 내면 고침) */
const todayKo = () => { const d = new Date(); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`; };
const ACCT_HINT = '(비워 두면 세무서가 국세환급금 통지서로 알림 — 계좌로 받으려면 홈택스 경정청구 화면에서 계좌를 고름)';
export const headTitle = (org: string) => { const s = org.trim(); return !s ? '' : /구$/.test(s) ? `${s}청장` : /군$/.test(s) ? `${s}수` : /(시|도)$/.test(s) ? `${s}장` : `${s} 기관장`; };
export function claimFormHtml(M: Map<string, CorrDoc[]>, orgName: string, orgReg = ''): string {
  const L = [...M].sort().flatMap(([, v]) => v).filter(c => c.delta > 0);
  if (!L.length) return '';
  const total = L.reduce((s, c) => s + c.delta, 0);
  const guide = `<section class="page note"><h1 style="font-size:13pt">경정청구서 작성 안내 (이 쪽은 제출하지 않음)</h1>
  <ul>
    <li>국세기본법 시행규칙 별지 제16호의2서식(1) 「과세표준 및 세액의 결정(경정)청구서」 칸 배치대로, 신고서에서 읽은 숫자와 고친 값을 채웠습니다. 고친 신고서 한 장마다 한 쪽, 모두 ${L.length}쪽 · 환급받을 세액 합계 ${fmt(total)}원입니다.</li>
    <li>채운 칸: ③ 사업자등록번호(신고서), ⑥ 상호(기관 이름), ⑦ 법정신고일(토·일이면 다음 월요일 — 공휴일은 확인하세요), ⑨ 청구이유, ⑩~⑮ 최초 신고·경정 청구 값, ⑰ 환급받을 세액.</li>
    <li>① 성명(신고서의 대표자)·④ 주소·⑤ 전화(신고서의 사업장 전화)·⑧ 최초신고일·관할 세무서는 올린 신고서에서 읽어 채웠고, 청구 날짜는 받은 날입니다. 적을 칸은 없고, 서면으로 낼 때만 서명(또는 직인)을 합니다. ⑯ 환급 계좌는 신고서에 없어 비워 두었습니다 — 비워 두면 세무서가 국세환급금 통지서로 알리고, 계좌로 받으려면 홈택스 경정청구 화면에서 계좌를 고릅니다. 못 읽은 칸만 회색 안내로 남겼습니다.</li>
    <li>부가가치세는 서식의 '산출세액'을 신고서의 납부(환급)세액(매출세액 − 공제받는 매입세액)으로 적었습니다. 가산세·경감공제세액은 이번 청구로 바뀌지 않아 당초와 같은 값입니다. 신고서에서 그 칸을 못 읽은 경우는 비워 두었으니 홈택스 신고서 값을 적으세요.</li>
    <li>홈택스로 청구할 때는 신고/납부 → 세금신고 → 부가가치세 → 경정청구 화면에 같은 값을 넣고, 이 서식은 결재·보관용으로 씁니다. 서면으로 낼 때는 이 서식에 최초 신고서 사본과 고친 신고서·증명자료를 붙여 관할 세무서에 냅니다(국세기본법 시행규칙 제12조의2).</li>
    <li>숫자는 올린 신고서로 다시 계산한 참고값입니다. 판정은 참고이며 기관의 판단이 아닙니다 — 제출 전 담당자가 신고서와 대조하세요.</li>
  </ul></section>`;
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>경정청구서(별지 제16호의2서식) — ${esc(orgName)}</title><style>${CSS}</style></head><body>
<div class="bar no-print"><button type="button" onclick="window.print()">인쇄 · PDF로 저장</button><span>A4 세로로 인쇄됩니다. PDF는 인쇄 창에서 'PDF로 저장'을 고르세요.</span></div>
${guide}${L.map(c => one(c, orgName, orgReg)).join('\n')}</body></html>`;
}

/** 같은 서식을 PDF 로(운영자 지시 2026-11-09 'pdf로 다운 받을 수 있게 해야되') — 칸 배치·값은 claimFormHtml 과 같다. A4 세로, 고친 신고서 한 장마다 한 쪽, 작성 안내는 맨 뒤 쪽(제출하지 않음).
 *  글꼴·그리기는 pdf.ts pdfKit(Pretendard 통째로). 회색 글씨는 기관이 적을 칸의 안내. */
/** office: 세무서에 내는 판 — 신고서 파일 이름·바닥 안내 문구·작성 안내 쪽을 넣지 않는다(2026-11-24 세무법인·조사관 역할 시험) */
export type Kit = Awaited<ReturnType<typeof import('./pdf').pdfKit>>;
/** kit 을 주면 그 PDF 에 쪽을 더하고 저장하지 않는다(null) — 분기별 제출 서류를 한 PDF 로(글꼴을 한 번만 넣으려고, 2026-12-03) */
export async function claimFormPdf(M: Map<string, CorrDoc[]>, orgName: string, orgReg = '', office = false, kit?: Kit, att?: Att): Promise<Blob | null> {
  const L = [...M].sort().flatMap(([, v]) => v).filter(c => c.delta > 0);
  if (!L.length) return null;
  const K: Kit = kit ? kit : await (await import('./pdf')).pdfKit();
  const { doc, text, width, lines, MM, INK, MUTED } = K; const BG = K.rgb(0.95, 0.95, 0.95);
  if (!kit) doc.setTitle(`경정청구서(별지 제16호의2서식) — ${orgName}`);
  const PW = 210 * MM, PH = 297 * MM, X0 = 12 * MM, W = 186 * MM, PAD = 1.8 * MM;
  type Seg = { t: string; size?: number; bold?: boolean; hint?: boolean };
  type C = { w: number; segs: Seg[]; align?: 'l' | 'c' | 'r'; th?: boolean; vert?: boolean };
  let pg = doc.addPage([PW, PH]); let y = PH - 12 * MM;
  const segLines = (s: Seg, w: number) => lines(s.t, s.size ?? 9.5, w);
  const lh = (s: Seg) => (s.size ?? 9.5) * 1.4;
  /** 칸 한 줄 그리기 — 칸마다 글을 줄로 나눠 가장 높은 칸에 맞추고, 위아래 가운데. 반환: 높이 */
  const row = (cells: C[], minH = 8 * MM, top = 0.6) => {
    const ws = cells.map(c => c.w * MM);
    const laid = cells.map((c, i) => c.vert ? { L: [] as { s: Seg; t: string }[], h: [...c.segs.map(s => s.t).join('')].length * 11 } : (() => { const out: { s: Seg; t: string }[] = []; c.segs.forEach(s => segLines(s, ws[i] - 2 * PAD).forEach(t => out.push({ s, t }))); return { L: out, h: out.reduce((a, o) => a + lh(o.s), 0) }; })());
    const h = Math.max(minH, ...laid.map(l => l.h + 2 * PAD));
    let x = X0;
    cells.forEach((c, i) => {
      const w = ws[i];
      pg.drawRectangle({ x, y: y - h, width: w, height: h, color: c.th ? BG : undefined, borderColor: INK, borderWidth: 0.6 });
      if (c.vert) { const ch = [...c.segs.map(s => s.t).join('')]; let yy = y - (h - ch.length * 11) / 2 - 9; ch.forEach(t => { text(pg, t, { x: x + (w - width(t, 9.5)) / 2, y: yy, size: 9.5 }); yy -= 11; }); }
      else { let yy = y - (h - laid[i].h) / 2; laid[i].L.forEach(({ s, t }) => { const sz = s.size ?? 9.5; const tw = width(t, sz); const a = c.align ?? (c.th ? 'l' : 'l');
        const tx = a === 'c' ? x + (w - tw) / 2 : a === 'r' ? x + w - PAD - tw : x + PAD; text(pg, t, { x: tx, y: yy - sz * 1.05, size: sz, color: s.hint ? MUTED : INK }, !!s.bold); yy -= lh(s); }); }
      x += w;
    });
    if (top > 0.6) pg.drawLine({ start: { x: X0, y }, end: { x: X0 + W, y }, thickness: top, color: INK });
    y -= h; return h;
  };
  const v = (t: string, bold = true): Seg[] => [{ t, bold }];
  const hint = (t: string): Seg[] => [{ t, size: 8, hint: true }];
  const th = (t: string, w: number, align: 'l' | 'c' = 'l'): C => ({ w, segs: [{ t }], th: true, align });
  for (const c of L) {
    if (y < PH - 13 * MM) { pg = doc.addPage([PW, PH]); y = PH - 12 * MM; }
    const [yr, hf] = c.k.split('-').map(Number); const P = `${yr}년 제${hf}기 ${c.kind}`; const reg = c.reg || orgReg;
    const credit = c.payBefore != null && c.pen != null && c.due != null ? c.payBefore + c.pen - c.due : null;
    text(pg, '[별지 제16호의2서식(1)] <개정 2025. 3. 21.>', { x: X0, y: y - 8, size: 8 }); text(pg, '(앞쪽)', { x: X0 + W - width('(앞쪽)', 8), y: y - 8, size: 8 }); y -= 8 * MM;
    const T = '과세표준 및 세액의 결정(경정)청구서'; text(pg, T, { x: (PW - width(T, 16)) / 2, y: y - 16, size: 16 }, true); y -= 9 * MM;
    { const s = '[「국세기본법」 제45조의2 또는 「소득세법」 제118조의15에 따른 결정(경정) 청구]'; const yt = y;
      text(pg, s, { x: X0 + (164 * MM - width(s, 8.5)) / 2, y: y - 6 * MM, size: 8.5 }); y = yt; const x2 = X0 + 164 * MM;
      pg.drawRectangle({ x: x2, y: y - 10 * MM, width: 22 * MM, height: 10 * MM, borderColor: INK, borderWidth: 0.6 });
      ['처리기간', '2개월'].forEach((t, i) => text(pg, t, { x: x2 + (22 * MM - width(t, 8.5)) / 2, y: y - 4 * MM - i * 4 * MM, size: 8.5 })); y -= 12 * MM; }
    const R = 57.5;
    const y1 = y; row([{ w: 9, segs: [{ t: '' }] }, th('① 성 명', 30), { w: R, segs: c.rep ? v(headTitle(orgName) ? `${headTitle(orgName)} ${c.rep}` : c.rep) : headTitle(orgName) ? [...v(headTitle(orgName)), { t: '  (성명)', size: 7.5, hint: true }] : hint('기관장 성명') }, th('② 주민등록번호', 32), { w: R, segs: hint('(기관은 적지 않음)') }], 8.5 * MM, 1.4);
    row([{ w: 9, segs: [{ t: '' }] }, th('④ 주소(거소) 또는 영업소', 30), { w: R, segs: c.addr ? [{ t: c.addr, size: 8.5, bold: true }] : hint('기관 소재지') }, th('③ 사업자등록번호', 32), { w: R, segs: reg ? v(reg) : hint('신고서의 사업자등록번호') }], 8.5 * MM);
    row([{ w: 9, segs: [{ t: '' }] }, th('⑥ 상 호', 30), { w: R, segs: v(orgName) }, th('⑤ 전화번호', 32), { w: R, segs: c.tel ? v(c.tel) : hint('담당 부서 전화') }], 8.5 * MM);
    { const hh = y1 - y; pg.drawRectangle({ x: X0, y, width: 9 * MM, height: hh, color: K.rgb(1, 1, 1), borderColor: INK, borderWidth: 0.6 });
      const ch = [...'청구인']; let yy = y + hh / 2 + ch.length * 6 - 9; ch.forEach(t => { text(pg, t, { x: X0 + (9 * MM - width(t, 9.5)) / 2, y: yy, size: 9.5 }); yy -= 12; }); }
    y -= 2 * MM;
    row([{ ...th('신 고 내 용', 186, 'c') }], 7 * MM, 1.4);
    row([th('⑦ 법정신고일', 32), { w: 61, segs: v(dueDate(yr, hf, c.kind)) }, th('⑧ 최초신고일', 32), { w: 61, segs: c.filedOn ? v(koDate(c.filedOn)) : hint('홈택스 신고내역의 접수일') }], 7.5 * MM);
    row([th('⑨ 결정(경정) 청구이유', 32), { w: 154, segs: [{ t: corrReason(c), size: 8.5 }, { t: office ? `과세기간: ${P}` : `과세기간: ${P} · 신고서 파일 ${c.file}`, size: 7.5, hint: true }] }], 14 * MM);
    y -= 2 * MM;
    row([th('구 분', 46, 'c'), th('최 초 신 고', 70, 'c'), th('결 정(경 정) 청 구', 70, 'c')], 7 * MM, 1.4);
    const num = (n: string, label: string, a: string, b: string, hn = '') => row([th(`${n} ${label}`, 46), { w: 70, segs: a ? v(a) : [{ t: '' }], align: 'r' }, { w: 70, segs: [...(b ? v(b) : []), ...(hn ? hint(hn) : [])].length ? [...(b ? v(b) : []), ...(hn ? hint(hn) : [])] : [{ t: '' }], align: 'r' }], 8 * MM);
    num('⑩', '세 목', '부가가치세', '부가가치세');
    num('⑪', '과세표준금액', won(c.tb), won(tbAfter(c)), c.tb == null ? '신고서 (9) 합계 금액' : '');
    num('⑫', '산출세액', won(c.payBefore), won(c.payAfter), '납부(환급)세액 = 매출세액 − 공제 매입세액');
    num('⑬', '가산세액', won(c.pen), won(c.pen), c.pen == null ? '신고서 가산세액 계(당초와 같음)' : '당초와 같음');
    num('⑭', '공제 및 감면세액', won(credit), won(credit), credit == null ? '신고서 경감·공제세액 등(당초와 같음)' : '⑫ + ⑬ − ⑮ (당초와 같음)');
    num('⑮', '납부할 세액', won(c.due), c.due == null ? '' : won(c.due - c.delta), c.due == null ? `신고서 차감·가감하여 납부할 세액 − ${fmt(c.delta)}` : '');
    row([th('⑯ 국세환급금 계좌신고', 46), { w: 140, segs: [{ t: '거래은행             은행           지점    계좌번호 ' }, ...(office ? [] : [{ t: '(비워 두면 국세환급금 통지서로 — 계좌는 홈택스 화면에서)', size: 7, hint: true }])] }], 8 * MM);
    row([th('⑰ 환급받을 세액', 46), { w: 140, segs: [{ t: `${fmt(c.delta)} 원`, size: 12, bold: true }], align: 'r' }], 9 * MM, 1.4);
    y -= 2 * MM;
    row([{ w: 186, segs: [{ t: '「국세기본법」 제45조의2, 같은 법 시행령 제25조의3, 「소득세법」 제118조의15 및 같은 법 시행령 제178조의11에 따라 위와 같이 청구합니다.' }] }], 10 * MM);
    { const top = y; row([{ w: 186, segs: [{ t: todayKo() }, { t: ' ' }, { t: `청구인  ${signer(orgName, c.rep)}            (서명 또는 인)` }], align: 'r' }], 16 * MM); void top; }
    row([{ w: 186, segs: c.office ? [{ t: `${c.office} 세무서장 귀하`, size: 12 }] : [{ t: '관할', size: 8, hint: true }, { t: '세무서장 귀하', size: 12 }] }], 12 * MM);
    y -= 2 * MM;
    row([th('첨부서류', 30), { w: 130, segs: [{ t: att ? att.form : `결정(경정)청구 사유 증명자료 — 최초 신고서 사본, 고친 신고서·명세서(붙임 엑셀 또는 사유서 2항), 공제받지 못할 매입세액 명세서(고친 값)${c.parts.length ? ', 공통매입세액 안분·정산 계산 근거' : ''}`, size: 8 }] }, { w: 26, segs: [{ t: '수수료' }, { t: '없음' }], align: 'c' }], 12 * MM);
    if (!office) text(pg, `${location.host} · 판정은 참고이며 기관의 판단이 아닙니다`, { x: X0, y: 7 * MM, size: 7, color: MUTED });
  }
  if (!office) {
  /* 작성 안내 쪽(맨 뒤 — 제출하지 않음) */
  pg = doc.addPage([PW, PH]); y = PH - 14 * MM;
  const total = L.reduce((s, c) => s + c.delta, 0);
  text(pg, '경정청구서 작성 안내 (이 쪽은 제출하지 않음)', { x: X0, y: y - 13, size: 13 }, true); y -= 10 * MM;
  const G = [`국세기본법 시행규칙 별지 제16호의2서식(1) 「과세표준 및 세액의 결정(경정)청구서」 칸 배치대로, 신고서에서 읽은 숫자와 고친 값을 채웠습니다. 고친 신고서 한 장마다 한 쪽, 모두 ${L.length}쪽 · 환급받을 세액 합계 ${fmt(total)}원입니다.`,
    '채운 칸: ③ 사업자등록번호·④ 주소·⑧ 최초신고일·관할 세무서(신고서), ⑥ 상호(기관 이름), ⑦ 법정신고일(토·일이면 다음 월요일 — 공휴일은 확인하세요), ⑨ 청구이유, ⑩~⑮ 최초 신고·경정 청구 값, ⑰ 환급받을 세액.',
    '① 성명(신고서의 대표자)·④ 주소·⑤ 전화(신고서의 사업장 전화)·⑧ 최초신고일·관할 세무서는 올린 신고서에서 읽어 채웠고, 청구 날짜는 받은 날입니다. 적을 칸은 없고, 서면으로 낼 때만 서명(또는 직인)을 합니다. ⑯ 환급 계좌는 신고서에 없어 비워 두었습니다 — 비워 두면 세무서가 국세환급금 통지서로 알리고, 계좌로 받으려면 홈택스 경정청구 화면에서 계좌를 고릅니다. 못 읽은 칸만 회색 안내로 남겼습니다.',
    "부가가치세는 서식의 '산출세액'을 신고서의 납부(환급)세액(매출세액 − 공제받는 매입세액)으로 적었습니다. 가산세·경감공제세액은 이번 청구로 바뀌지 않아 당초와 같은 값입니다. 신고서에서 그 칸을 못 읽은 경우는 비워 두었으니 홈택스 신고서 값을 적으세요.",
    '홈택스로 청구할 때는 신고/납부 → 세금신고 → 부가가치세 → 경정청구 화면에 같은 값을 넣고, 이 서식은 결재·보관용으로 씁니다. 서면으로 낼 때는 이 서식에 최초 신고서 사본과 고친 신고서·증명자료를 붙여 관할 세무서에 냅니다(국세기본법 시행규칙 제12조의2).',
    '숫자는 올린 신고서로 다시 계산한 참고값입니다. 판정은 참고이며 기관의 판단이 아닙니다 — 제출 전 담당자가 신고서와 대조하세요.'];
  for (const g of G) { lines(g, 10, W - 6 * MM).forEach((t, i) => { if (i === 0) text(pg, '•', { x: X0, y: y - 10, size: 10 }); text(pg, t, { x: X0 + 5 * MM, y: y - 10, size: 10 }); y -= 15; }); y -= 5; }
  }
  return kit ? null : K.save();
}

/** 경정청구 사유서(붙임) — 운영자 2026-11-18 '경정한 이유도 첨부하지?'. 경정청구서 ⑨ 칸은 짧게 들어가므로, 과세기간마다 한 쪽에
 *  청구 이유 문장(⑨ 와 같은 corrReason)·고친 칸(당초 → 경정 후)·근거 법령·붙임 목록을 적어 홈택스 경정청구의 '증빙서류 첨부'로 올린다.
 *  새 계산 없음 — 숫자는 CorrDoc(고친 신고서) 그대로. 사람 이름·전화 없음. */
const LAW_RX = /((?:부가가치세법|국세기본법|조세특례제한법)(?:\s*시행령)?|같은 법 시행령|같은 법|시행령)?\s*(제\d+조(?:의\d+)?(?:\s*제\d+항)?(?:\s*제\d+호)?)/g;
export function reasonLaws(c: CorrDoc): string[] {
  const out = ['국세기본법 제45조의2 제1항(결정 또는 경정의 청구)']; let pre = '부가가치세법';
  for (const m of corrReason(c).matchAll(LAW_RX)) {
    const g = (m[1] ?? '').replace(/\s+/g, ' '); if (g) pre = g === '같은 법 시행령' || g === '시행령' ? '부가가치세법 시행령' : g === '같은 법' ? '부가가치세법' : g;
    const full = `${pre} ${m[2].replace(/\s+/g, ' ')}`; if (!/^국세기본법 제45조의2/.test(full) && !out.includes(full)) out.push(full); }
  if (c.parts.some(p => p.sec === '안분') && !out.some(x => /시행령 제81조/.test(x))) out.push('부가가치세법 시행령 제81조(공통매입세액의 안분 계산)');
  if (c.parts.some(p => /정산/.test(p.sec)) && !out.some(x => /시행령 제82조/.test(x))) out.push('부가가치세법 시행령 제82조(공통매입세액의 정산)');
  /* 같은 조문의 항·호가 따로 있으면 조 단위 줄은 빼기(제38조 제1항 제1호 와 제38조 가 둘 다 적히던 것, 2026-12-08) */
  return out.filter(x => !out.some(y => y !== x && y.startsWith(x + ' ')));
}
const claimDue = (y: number, h: number) => h === 1 ? `${y + 5}-07-25` : `${y + 6}-01-25`;
export function attachList(c: CorrDoc): string[] {
  const list = /세금계산서/.test(corrReason(c));
  return ['당초 신고서 사본(홈택스 신고내역 출력)', '고친 신고서(당초 → 경정 후 값, 이 사유서 2항)', ...(c.parts.length || /공통매입세액|면세사업/.test(corrReason(c)) ? ['공제받지 못할 매입세액 명세서(고친 값)'] : []), ...(list ? ['매입처별 세금계산서합계표(추가분) — 빠진 세금계산서 목록'] : []), ...(/시설/.test(corrReason(c)) ? ['그 시설의 과세 근거(조례 요금표·사용료 세입 내역·과세 매출 신고 내역)'] : [])];
}
export function reasonDocText(M: Map<string, CorrDoc[]>, orgName: string, orgReg = ''): string {
  const L = [...M].sort().flatMap(([, v]) => v).filter(c => c.delta > 0); if (!L.length) return '';
  return L.map(c => { const [y, h] = c.k.split('-').map(Number);
    const chg = c.cells.filter(x => x.before !== x.after).map(x => `  ${cellName(x.n, x.label)}: ${won(x.before)} → ${won(x.after)}`);
    if (c.payBefore != null && c.payAfter != null) chg.push(`  납부(환급)세액(매출세액 − 공제 매입세액): ${won(c.payBefore)} → ${won(c.payAfter)}`);
    return [`경정청구 사유서 — ${y}년 제${h}기 ${c.kind} (판정은 참고이며 기관의 판단이 아닙니다 — 제출 전 기관이 확인)`, `청구인: ${orgName} · 사업자등록번호 ${c.reg || orgReg || '(신고서 번호)'} · 세목 부가가치세`, `법정신고기한 ${dueDate(y, h, c.kind)} · 경정청구 기한 ${koDate(claimDue(y, h))} · 돌려받을 세액 ${fmt(c.delta)}원`, '', '1. 청구 이유', `  ${corrReason(c)}`, '', '2. 고친 내용(당초 → 경정 후)', ...(chg.length ? chg : ['  (고친 칸 없음)']), '', '3. 근거 법령', ...reasonLaws(c).map(x => `  - ${x}`), '', '4. 붙임', ...attachList(c).map((x, i) => `  ${i + 1}. ${x}`)].join('\n'); }).join('\n\n' + '─'.repeat(40) + '\n\n') + '\n';
}
export async function reasonDocPdf(M: Map<string, CorrDoc[]>, orgName: string, orgReg = '', office = false, kit?: Kit, att?: Att): Promise<Blob | null> {
  const L = [...M].sort().flatMap(([, v]) => v).filter(c => c.delta > 0); if (!L.length) return null;
  const K: Kit = kit ? kit : await (await import('./pdf')).pdfKit(); const { doc, text, width, lines, MM, INK, MUTED } = K;
  if (!kit) doc.setTitle(`경정청구 사유서 — ${orgName}`);
  const PW = 210 * MM, PH = 297 * MM, X0 = 18 * MM, W = 174 * MM;
  for (const c of L) {
    const [yr, hf] = c.k.split('-').map(Number); let pg = doc.addPage([PW, PH]); let y = PH - 18 * MM;
    const need = (h: number) => { if (y - h < 18 * MM) { pg = doc.addPage([PW, PH]); y = PH - 18 * MM; } };
    /* keep: 절 제목이 쪽 끝에 홀로 남지 않게 — 제목과 다음 세 줄이 들어갈 자리가 없으면 다음 쪽으로(2026-12-08 2021년 제2기 확정 재검토: '4. 붙임' 제목만 앞 쪽에 남던 것) */
    const para = (t: string, size = 10, bold = false, indent = 0, color = INK, keep = 0) => { let first = true; for (const ln of lines(t, size, W - indent)) { need(size * 1.5 + (first ? keep : 0)); first = false; text(pg, ln, { x: X0 + indent, y: y - size, size, color }, bold); y -= size * 1.5; } };
    const KEEP = 10 * 1.5 * 3 + 1 * MM;
    text(pg, '붙임', { x: X0, y: y - 9, size: 9, color: MUTED }); y -= 6 * MM;
    const T = '경정청구 사유서'; text(pg, T, { x: (PW - width(T, 17)) / 2, y: y - 17, size: 17 }, true); y -= 12 * MM;
    const meta: [string, string][] = [['청구인', orgName], ['사업자등록번호', c.reg || orgReg || '(신고서의 사업자등록번호)'], ['세목·과세기간', `부가가치세 ${yr}년 제${hf}기 ${c.kind}`], ['법정신고기한 · 경정청구 기한', `${dueDate(yr, hf, c.kind)} · ${koDate(claimDue(yr, hf))}`], ['돌려받을 세액', `${fmt(c.delta)}원`]];
    for (const [a, b] of meta) { const h = 7 * MM; pg.drawRectangle({ x: X0, y: y - h, width: 50 * MM, height: h, color: K.rgb(0.95, 0.95, 0.95), borderColor: INK, borderWidth: 0.5 }); pg.drawRectangle({ x: X0 + 50 * MM, y: y - h, width: W - 50 * MM, height: h, borderColor: INK, borderWidth: 0.5 });
      text(pg, a, { x: X0 + 2 * MM, y: y - h / 2 - 3.3, size: 9.5 }); text(pg, b, { x: X0 + 52 * MM, y: y - h / 2 - 3.3, size: 9.5 }, a === '돌려받을 세액'); y -= h; }
    y -= 6 * MM;
    para('1. 청구 이유', 11.5, true, 0, INK, KEEP); y -= 1 * MM; para(corrReason(c), 10, false, 4 * MM); y -= 4 * MM;
    para('2. 고친 내용(당초 → 경정 후)', 11.5, true, 0, INK, KEEP); y -= 1 * MM;
    const rows = c.cells.filter(x => x.before !== x.after).map(x => [cellName(x.n, x.label), won(x.before), won(x.after)]);
    for (const p of c.parts) for (const r of p.rows) rows.push([`공제받지 못할 매입세액 명세서 — ${p.sec}: ${r.label}`, won(r.before), won(r.after)]);   /* 공통매입세액 안분·정산 계산 줄(조사관 역할 시험 2026-11-24 — 62,500원을 검증할 식이 없다) */
    if (c.payBefore != null && c.payAfter != null) rows.push(['납부(환급)세액(매출세액 − 공제 매입세액)', won(c.payBefore), won(c.payAfter)]);
    const cw = [94 * MM, 40 * MM, 40 * MM];
    const trow = (r: string[], head = false) => { const ls = lines(r[0], 9.5, cw[0] - 4 * MM); const h = Math.max(7 * MM, ls.length * 9.5 * 1.4 + 3 * MM); need(h); let x = X0;
      r.forEach((t, i) => { pg.drawRectangle({ x, y: y - h, width: cw[i], height: h, color: head ? K.rgb(0.95, 0.95, 0.95) : undefined, borderColor: INK, borderWidth: 0.5 });
        if (i === 0) ls.forEach((ln, j) => text(pg, ln, { x: x + 2 * MM, y: y - 1.5 * MM - 9.5 - j * 9.5 * 1.4, size: 9.5 }, head)); else text(pg, t, { x: head ? x + (cw[i] - width(t, 9.5)) / 2 : x + cw[i] - 2 * MM - width(t, 9.5), y: y - h / 2 - 3.3, size: 9.5 }, head);
        x += cw[i]; }); y -= h; };
    trow(['칸·항목', '당초', '경정 후'], true); (rows.length ? rows : [['(고친 칸 없음)', '', '']]).forEach(r => trow(r)); y -= 5 * MM;
    para('3. 근거 법령', 11.5, true, 0, INK, KEEP); y -= 1 * MM; reasonLaws(c).forEach(x => para(`- ${x}`, 10, false, 4 * MM)); y -= 4 * MM;
    para('4. 붙임', 11.5, true, 0, INK, KEEP); y -= 1 * MM; (att ? att.list : attachList(c)).forEach((x, i) => para(`${i + 1}. ${x}`, 10, false, 4 * MM));
    /* 사유서가 한 쪽을 넘겨 ※ 줄 한두 줄만 다음 쪽에 남던 것(2026-12-08 2021년 제2기 예정 재검토) → 괄호 속 설명은 떼고 파일 번호만(자세한 목록은 00 안내) */
    const brief = (x: string) => x.replace(/\(((?:엑셀 )?\d\d[a-z]?) — [^()]*\)$/, '($1)').replace(/\((?!(?:엑셀 )?\d\d[a-z]?\))[^()]*\)$/, '');
    if (att?.later?.length) { y -= 2 * MM; para(`※ 아래 자료는 세무서가 증빙을 요구하면 그때 냅니다: ${att.later.map(brief).join(' · ')}`, 9.5, false, 4 * MM); } y -= 6 * MM;
    if (!office) para('이 사유서는 지난 신고서(와 매입 목록)를 다시 계산한 결과입니다. 판정은 참고이며 기관의 판단이 아닙니다 — 제출 전 금액·사실을 기관이 확인합니다.', 8.5, false, 0, MUTED);
  }
  return kit ? null : await K.save();
}

/** 같은 서식을 Word(.docx)로 — 고칠 수 있는 문서(한글에서 열어 고치고 HWP 로 저장 가능). 운영자 2026-11-25 '고친 신고서는 국세청 양식으로 pdf 파일과 수정할 수 있는 문서 파일로'.
 *  신고서마다: 경정청구서(별지 제16호의2서식 칸 ①~⑰, 값은 claimFormHtml 과 같다) → 사유서(이유·고친 칸·근거 법령·붙임). 병합 칸은 표 행으로 풀어 적는다 */
export async function claimFormDocx(M: Map<string, CorrDoc[]>, orgName: string, orgReg = ''): Promise<Blob> {
  const { p, table } = await import('./pdf'); const { buildDocx } = await import('./company_docx');
  const L = [...M].sort().flatMap(([, v]) => v).filter(c => c.delta > 0); const out: ReturnType<typeof p>[] = [];
  L.forEach((c, i) => { const [y, h] = c.k.split('-').map(Number); const P = `${y}년 제${h}기 ${c.kind}`; const reg = c.reg || orgReg;
    const credit = c.payBefore != null && c.pen != null && c.due != null ? c.payBefore + c.pen - c.due : null;
    const name = c.rep ? (headTitle(orgName) ? `${headTitle(orgName)} ${c.rep}` : c.rep) : headTitle(orgName);
    if (i) out.push(p('pagebreak', ['', 'pagebreak']));
    out.push(p('kicker', ['[별지 제16호의2서식(1)] <개정 2025. 3. 21.>                                         (앞쪽)', 'kicker']), p('title', ['과세표준 및 세액의 결정(경정)청구서', 'title']),
      p('note', ['[「국세기본법」 제45조의2 또는 「소득세법」 제118조의15에 따른 결정(경정) 청구]      처리기간 2개월', 'note']),
      table([['청구인', '', '', ''], ['① 성 명', name || '', '② 주민등록번호', '(기관은 적지 않음)'], ['④ 주소(거소) 또는 영업소', c.addr ?? '', '③ 사업자등록번호', reg], ['⑥ 상 호', orgName, '⑤ 전화번호', c.tel ?? '']], { head: true, widths: [22, 32, 20, 26] }),
      table([['신 고 내 용', '', '', ''], ['⑦ 법정신고일', dueDate(y, h, c.kind), '⑧ 최초신고일', c.filedOn ? koDate(c.filedOn) : ''], ['⑨ 결정(경정) 청구이유', corrReason(c), '', '']], { head: true, widths: [22, 40, 18, 20] }),
      table([['구 분', '최 초 신 고', '결 정(경 정) 청 구'], ['⑩ 세 목', '부가가치세', '부가가치세'], ['⑪ 과세표준금액', won(c.tb), won(tbAfter(c))], ['⑫ 산출세액', won(c.payBefore), won(c.payAfter)], ['⑬ 가산세액', won(c.pen), won(c.pen)], ['⑭ 공제 및 감면세액', won(credit), won(credit)], ['⑮ 납부할 세액', won(c.due), c.due == null ? '' : won(c.due - c.delta)], ['⑯ 국세환급금 계좌신고', '거래은행        은행        지점', '계좌번호'], ['⑰ 환급받을 세액', '', `${fmt(c.delta)} 원`]], { head: true, widths: [30, 35, 35] }),
      p('body', ['「국세기본법」 제45조의2, 같은 법 시행령 제25조의3, 「소득세법」 제118조의15 및 같은 법 시행령 제178조의11에 따라 위와 같이 청구합니다.', 'body']),
      p('body', [`${todayKo()}          청구인  ${name || orgName}          (서명 또는 인)`, 'body']),
      p('body', [`${c.office ?? '        '} 세무서장 귀하`, 'body']),
      table([['첨부서류', '결정(경정)청구 사유 증명자료 — 최초 신고서 사본, 고친 신고서·명세서, 공제받지 못할 매입세액 명세서(고친 값)' + (c.parts.length ? ', 공통매입세액 안분·정산 계산 근거' : ''), '수수료 없음']], { head: false, widths: [18, 66, 16] }),
      p('note', [`과세기간: ${P} · ⑪~⑮는 신고서에서 읽은 값과 다시 계산한 값입니다(⑫ 산출세액 = 매출세액 − 공제받는 매입세액). 판정은 참고이며 기관의 판단이 아닙니다 — 제출 전 신고서와 대조하세요.`, 'note']),
      p('pagebreak', ['', 'pagebreak']),
      p('title', [`결정(경정) 청구 사유서 — ${P}`, 'title']),
      table([['청구인', orgName], ['사업자등록번호', reg], ['과세기간', P], ['법정신고기한', dueDate(y, h, c.kind)], ['돌려받을 세액', `${fmt(c.delta)}원`]], { head: false, widths: [25, 75] }),
      p('h3', ['1. 청구 이유', 'h3']), p('body', [corrReason(c), 'body']),
      p('h3', ['2. 고친 칸(당초 → 경정 후)', 'h3']),
      table([['칸', '당초 신고', '경정 후'], ...c.cells.filter(x => x.before !== x.after).map(x => [cellName(x.n, x.label), won(x.before), won(x.after)]), ...(c.payBefore != null && c.payAfter != null ? [['납부(환급)세액', won(c.payBefore), won(c.payAfter)]] : [])], { head: true, widths: [50, 25, 25] }),
      ...c.parts.flatMap(pt => [p('body', [`· ${pt.sec}`, 'body']), table([['항목', '당초', '경정 후'], ...pt.rows.map(r => [r.label, won(r.before), won(r.after)])], { head: true, widths: [50, 25, 25] })]),
      p('h3', ['3. 근거 법령·규정', 'h3']), ...reasonLaws(c).map(t => p('body', [`- ${t}`, 'body'])),
      p('h3', ['4. 붙임(근거 자료)', 'h3']), ...attachList(c).map((t, j) => p('body', [`${j + 1}. ${t}`, 'body']))); });
  if (!L.length) out.push(p('body', ['이번에 청구할 고친 신고서가 없습니다.', 'body']));
  return buildDocx(out, '과세표준 및 세액의 결정(경정)청구서');
}
