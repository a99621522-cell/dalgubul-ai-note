/** 공급자에게 돌려받는 부가가치세 — 반환 요청 서류 묶음(2026-12-06 운영자 '산림조합에 환급요구할 금액과 근거 … 양식과 필요한 서류를 조사해서 양식에 맞게 만들어서 다운 받을 수 있게 해').
 *  감사 지적 유형 가운데 '받은 곳에서 돌려받는' 것(산림조합 면세 산림사업·생활폐기물·지장물 이설비·손실보전금)에 대해, 올린 e호조 지출에서 부가세를 낸 건을 공급자별로 묶어
 *  ① 반환 요청 공문(Word — 한글에서 열어 기관 공문 서식으로 옮김) ② 반환 요청 명세(엑셀) ③ 근거 법령 발췌 ④ 처리 절차 안내 ⑤ 담당자가 먼저 볼 것 을 zip 으로 만든다.
 *  금액은 올린 지출 그대로(새 계산 없음). 담당자 이름·전화·계좌는 넣지 않는다(기관이 적음). 판정은 참고이며 기관의 판단이 아니다. 브라우저 안에서만 만든다. */
import { zipStore, claimPeriod, iGa } from './vat_rules';
import { xlsxBlob } from './xlsx_write';
import { buildDocx } from './company_docx';
import { p, type Block } from './pdf';
import { headTitle } from './vat_claimform';

export type RetRow = { d: string; apno?: string; sup: string; sreg: string; biz: string; desc: string; amt: number; tax: number; ev: string; part?: string; sure?: boolean | 'tax' };
export type RetCheck = { id: string; title: string; basis: string; route?: string; note?: string; cases: { org: string; date: string; title: string }[]; est?: boolean; mode?: string };
/* est: e호조 지출을 올리기 전 — 나라장터 계약을 건으로, 반환 요청액은 계약금액 ÷ 11 어림(실제 받은 세금계산서 부가세로 고쳐 발송) */

/* 조문 발췌 — 저장소 data/guidelines 원문(조세특례제한법·시행령 2026-09-18 시행, 시행규칙 별표 10 2025-03-21 개정, 부가가치세법 시행령, 국세기본법 2026-10-02 시행)과 산림조합법(2026-09-18 시행, law.go.kr 2026-12-06 읽음)에서 옮김 */
const L_TSP = ['조세특례제한법 제106조 제1항 제6호', '대통령령으로 정하는 정부업무를 대행하는 단체가 공급하는 재화 또는 용역으로서 대통령령으로 정하는 것(부가가치세 면제)'];
const L_DEC = ['같은 법 시행령 제106조 제7항 제15호', '「산림조합법」에 의한 조합ㆍ중앙회 및 산림계'];
const L_ANX = ['같은 법 시행규칙 별표 10 제15호(정부업무대행단체의 면세사업)', '「산림조합법」 제46조(제1항제2호 마목을 제외한다) 및 제108조에 따른 사업과 산림계가 영위하는 사업. 다만 인삼제조업(백삼제조업을 제외한다) 및 인삼ㆍ홍삼제품제조업, 산림도로시공업, 휴양림조성업, 삼림욕장ㆍ수목원의 조성ㆍ관리사업, 보관사업(…), 법 제106조제1항제12호에 해당하지 아니하는 목재펠릿을 공급하는 사업, 보호예수 업무와 「부가가치세법 시행령」 제40조제4항제1호부터 제5호까지의 규정에 따른 용역을 제공하는 사업은 제외한다.'];
const L_SJ = ['산림조합법 제46조 제1항(지역조합의 사업) 가운데', '2. 경제사업 — 아. 가로수 식재 및 조경사업 / 3. 산림경영사업 — 나. 산림경영계획의 작성과 양묘장조성, 조림, 숲가꾸기, 벌채 및 특수산림사업지구에서의 산림사업, 다. 임도의 시설 및 보수, 사방, 산지복구나 그 밖의 산림토목공사의 시공 및 유지ㆍ관리, 라. 산림복지시설, 수목원, 생태숲, 도시림, 생활림, 학교숲, 숲속수련장, 산림박물관, 수렵장의 조성과 그 시설의 설치ㆍ관리, 사. 산림병해충ㆍ산사태ㆍ산불 등 재해의 예방ㆍ방제 및 복구 등 산림보호사업, 아. 나목부터 마목까지 및 사목의 규정에 따른 사업의 설계ㆍ감리 / 9. 국가, 공공단체, 중앙회 또는 다른 조합에서 위탁하는 사업'];
const L_V70 = ['부가가치세법 시행령 제70조 제1항 제8호(수정세금계산서 발급사유)', '면세 등 발급대상이 아닌 거래 등에 대하여 발급한 경우: 처음에 발급한 세금계산서의 내용대로 붉은색 글씨로 쓰거나 음(陰)의 표시를 하여 발급'];
const L_V32 = ['부가가치세법 제32조 제7항', '세금계산서 또는 전자세금계산서의 기재사항을 착오로 잘못 적거나 세금계산서 또는 전자세금계산서를 발급한 후 그 기재사항에 관하여 대통령령으로 정하는 사유가 발생하면 대통령령으로 정하는 바에 따라 수정한 세금계산서 또는 수정한 전자세금계산서를 발급할 수 있다.'];
const L_NTB = ['국세기본법 제45조의2 제1항', '과세표준신고서를 법정신고기한까지 제출한 자 … 는 … 과세표준 및 세액의 결정 또는 경정을 법정신고기한이 지난 후 5년 이내에 관할 세무서장에게 청구할 수 있다.'];
const L_CIT = ['법인세법 제121조', '법인이 재화나 용역을 공급하면 … 계산서를 작성하여 공급받는 자에게 발급하여야 한다(면세 공급은 세금계산서가 아니라 계산서).'];
const LAWS: Record<string, string[][]> = {
  exempt_forest: [L_TSP, L_DEC, L_ANX, L_SJ, L_V32, L_V70, L_NTB, L_CIT],
  exempt_waste: [['부가가치세법 제26조 제1항 및 같은 법 시행령', '생활폐기물 수집·운반·처리 용역 등 면세 용역(기관 사업의 근거 조문은 계약서와 함께 확인)'], L_V32, L_V70, L_NTB, L_CIT],
  relocation_vat: [['부가가치세법 제4조(과세대상)', '재화 또는 용역의 공급에 대하여 과세 — 손실보상 성격의 이전비·분담금은 공급의 대가가 아님(감사원 감심 2012-147 등)'], L_V32, L_V70, L_NTB],
  loss_comp: [['부가가치세법 제4조(과세대상)', '손실보전금·재정지원금은 재화·용역 공급의 대가가 아님(공급가액에 포함되지 않음)'], L_V32, L_V70, L_NTB],
};
const lawsOf = (id: string) => LAWS[id] ?? [L_V32, L_V70, L_NTB];

const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`;
const issueDate = (r: RetRow) => { const a = (r.apno ?? '').replace(/\D/g, ''); const m = /^(20\d{2})(\d{2})(\d{2})/.exec(a); return m && +m[2] >= 1 && +m[2] <= 12 ? `${m[1]}-${m[2]}-${m[3]}` : r.d; };
const fname = (s: string) => s.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_').slice(0, 40);
const B = (t: string, st = 'body'): Block => p(st === 'title' || st === 'h3' ? 'body' : 'body', [t, st]);

type Grp = { name: string; reg: string; rows: RetRow[]; tax: number; amt: number; first: string; firstDays: number };
function groups(rows: RetRow[]): Grp[] {
  const m = new Map<string, Grp>();
  for (const r of rows) { const k = r.sreg || r.sup; const g = m.get(k) ?? { name: r.sup.trim() || '(상호 확인)', reg: r.sreg, rows: [], tax: 0, amt: 0, first: '', firstDays: 1e9 }; g.rows.push(r); g.tax += r.tax; g.amt += r.amt; const P = claimPeriod(issueDate(r)); if (P && P.days < g.firstDays) { g.firstDays = P.days; g.first = P.claim; } m.set(k, g); }
  return [...m.values()].sort((a, b) => b.tax - a.tax);
}
const HEAD_E = ['순번', '계약일', '승인번호(세금계산서에서 적기)', '계약일', '계약명', '내용', '계약금액에서 뺀 공급가액 어림(원)', '부가가치세 어림 = 계약금액 ÷ 11(원)', '면세 근거 갈래', '귀 기관 경정청구 기한(계약일 기준 어림)', '남은 날'];
const HEAD = ['순번', '세금계산서 작성일', '승인번호(e호조 전자세금계산서 일련번호)', '지출결의일', '세부사업', '적요(계약·지출 내용)', '공급가액(원)', '부가가치세 = 반환 요청액(원)', '면세 근거 갈래', '귀 기관 경정청구 기한(과세기간 확정신고기한 + 5년)', '남은 날'];
const rowOf = (r: RetRow, i: number) => { const P = claimPeriod(issueDate(r)); return [i + 1, issueDate(r), r.apno ?? '', r.d, r.biz, r.desc, r.amt, r.tax, r.part ?? '', P?.claim ?? '', P ? `D-${P.days}` : '']; };

function letter(org: string, ck: RetCheck, g: Grp, today: string, due: string): Block[] {
  const L = lawsOf(ck.id); const head = headTitle(org) || org;
  const kind = ck.id === 'exempt_forest' ? '산림사업' : '용역';
  const reason = ck.id === 'exempt_forest' ? '「산림조합법」 제46조에 따른 사업으로서 조세특례제한법 제106조 제1항 제6호, 같은 법 시행령 제106조 제7항 제15호, 같은 법 시행규칙 별표 10 제15호에 따라 부가가치세가 면제되는 공급이나'
    : ck.id === 'relocation_vat' || ck.id === 'loss_comp' ? '재화·용역 공급의 대가가 아니어서 부가가치세 과세대상이 아니나' : '부가가치세가 면제되는 공급이나';
  const near = g.rows.map(r => ({ r, P: claimPeriod(issueDate(r)) })).filter(x => x.P && x.P.days <= 365).sort((a, b) => a.P!.days - b.P!.days);
  return [
    B(`수신  ${g.name}${ck.id === 'exempt_forest' ? ' 조합장' : ' 대표'}`, 'body'), B('(경유)', 'body'),
    B(`제목  면세 ${kind} 대가에 포함하여 지급한 부가가치세 반환 요청`, 'h3'),
    B(`1. 관련: ${L.map(x => x[0]).join(', ')}`),
    B(ck.est ? `2. 우리 ${org}${iGa(org)} 귀 ${ck.id === 'exempt_forest' ? '조합' : '기관'}과 계약하여 시행한 붙임 명세의 ${kind}(${g.rows.length}건, 계약금액 ${won(g.amt + g.tax)})은 ${reason}, 대가를 지급하면서 부가가치세 [  ]원(받은 세금계산서 합계 — 계약금액 기준 어림 ${won(g.tax)})이 적힌 세금계산서를 받고 그 부가가치세를 함께 지급하였습니다.`
      : `2. 우리 ${org}${iGa(org)} 귀 ${ck.id === 'exempt_forest' ? '조합' : '기관'}과 계약하여 시행한 붙임 명세의 ${kind}(${g.rows.length}건, 공급가액 ${won(g.amt)})은 ${reason}, 대가를 지급하면서 부가가치세 ${won(g.tax)}이 적힌 세금계산서를 받고 그 부가가치세를 함께 지급하였습니다.`),
    B('3. 이에 다음 사항을 요청하오니 처리 후 그 결과를 회신하여 주시기 바랍니다.'),
    B(`  가. 붙임 명세의 세금계산서에 대하여 부가가치세법 시행령 제70조 제1항 제8호에 따라 처음 발급한 세금계산서의 내용대로 음(-)의 표시를 한 수정(전자)세금계산서를 발급하고, 같은 공급가액으로 계산서를 발급`),
    B(`  나. 귀 ${ck.id === 'exempt_forest' ? '조합' : '기관'}이 신고·납부한 해당 부가가치세에 대하여 관할 세무서에 경정청구(국세기본법 제45조의2)를 하고, 반환 요청액 ${won(g.tax)}을 우리 ${org}에 반환(입금 계좌는 별도 안내)`),
    B(`  다. 처리 결과(수정세금계산서·계산서 승인번호, 경정청구 접수일, 반환일)를 ${due}까지 회신`),
    B(`4. 귀 ${ck.id === 'exempt_forest' ? '조합' : '기관'}의 경정청구는 해당 과세기간 법정신고기한이 지난 후 5년 이내에만 할 수 있으므로, 기한이 가장 이른 건(${g.first || '명세 참조'})부터 처리하여 주시기 바랍니다.${near.length ? ` 1년 안에 기한이 끝나는 건: ${near.slice(0, 5).map(x => `${issueDate(x.r)} 작성분 ${won(x.r.tax)}(기한 ${x.P!.claim})`).join(', ')}${near.length > 5 ? ` 외 ${near.length - 5}건` : ''}.` : ''}`),
    B('붙임  1. 반환 요청 명세 1부.'),
    B('      2. 근거 법령 발췌 1부.'),
    B('      3. 처리 절차 안내 1부.  끝.'),
    B(''),
    B(head, 'h3'),
    B(ck.est ? `(${today} 작성 초안 — 나라장터 계약 기준이라 금액은 계약금액 ÷ 11 어림입니다. 보내기 전에 e호조 지출(부가세 칸)·홈택스 매입 목록으로 실제로 부가세를 붙여 받은 건과 세액을 확인해 [  ]와 명세를 고치고, 계산서(면세)로 바르게 받은 계약은 빼십시오. 판정은 참고입니다.)` : `(${today} 작성 초안 — 기관 공문 서식(문서번호·시행일·담당·전화)으로 옮겨 발송. 금액은 e호조 지출 내역 그대로이며 판정은 참고입니다.)`, 'note'),
    p('pagebreak', ['', 'body']),
    B('붙임 1. 반환 요청 명세', 'h3'),
    { table: [['순번', ck.est ? '계약일' : '세금계산서 작성일', '사업·내용', '공급가액(원)', '부가세 = 반환 요청액(원)', '경정청구 기한'], ...g.rows.map((r, i) => { const P = claimPeriod(issueDate(r)); return [String(i + 1), issueDate(r), `${r.biz}${r.desc && r.desc !== r.biz ? ` — ${r.desc}` : ''}`, r.amt.toLocaleString('ko-KR'), ck.est ? `${r.tax.toLocaleString('ko-KR')}(어림)` : r.tax.toLocaleString('ko-KR'), P?.claim ?? '']; }), ['합계', '', `${g.rows.length}건`, g.amt.toLocaleString('ko-KR'), g.tax.toLocaleString('ko-KR'), '']], widths: [5, 12, 38, 14, 15, 12] },
    B('※ 세금계산서 승인번호·면세 근거 갈래는 함께 보낸 명세 엑셀에 있습니다.', 'note'),
    p('pagebreak', ['', 'body']),
    B('붙임 2. 근거 법령 발췌', 'h3'),
    ...L.flatMap(x => [B(`○ ${x[0]}`), B(`  ${x[1]}`, 'note')]),
    p('pagebreak', ['', 'body']),
    B('붙임 3. 처리 절차 안내', 'h3'),
    ...procedure(ck, org).map(t => B(t)),
  ];
}
function procedure(ck: RetCheck, org: string): string[] {
  return [
    `① (공급자) 처음 발급한 세금계산서의 내용대로 음(-)의 수정전자세금계산서 발급 — 사유: 면세 등 발급대상이 아닌 거래(부가가치세법 시행령 제70조 제1항 제8호). 홈택스 수정세금계산서 발급 메뉴에서 '면세 등 발급대상 아님'을 고름.`,
    `② (공급자) 같은 공급가액으로 전자계산서 발급(법인세법 제121조) — 공급받는자: ${org}(받은 세금계산서와 같은 등록번호·고유번호).`,
    '③ (공급자) 그 과세기간 부가가치세 신고분에 대하여 관할 세무서에 경정청구(국세기본법 제45조의2 — 법정신고기한이 지난 후 5년 이내). 수정세금계산서·계산서 사본과 계약서를 사유 증명자료로 붙임. 세무서는 2개월 안에 통지.',
    `④ (공급자 → ${org}) 반환 요청액을 ${org} 지정 계좌로 반환하고 결과 회신. 세무서 환급 전이라도 반환할 수 있음(계약 당사자 사이의 정산).`,
    `⑤ (${org}) 받은 세금계산서의 매입세액을 ${org} 부가가치세 신고에서 공제받았는지 확인 — 공제받았다면 수정세금계산서로 그 매입세액이 줄어 ${org} 신고도 고쳐야 함(공제받지 않았다면 할 일 없음).`,
    `⑥ (${org}) 반환받은 돈은 바로 세입 처리(같은 회계연도면 지출 반납, 지난 회계연도면 세외수입) — 세입세출외현금으로 두지 않음(2025 대구광역시 정부합동감사 지적). 국비·시비 보조 재원이면 보조금 정산에 반영.`,
    ...(ck.route ? [`※ ${ck.route}`] : []), ...(ck.note ? [`※ ${ck.note}`] : []),
  ];
}
function readme(org: string, ck: RetCheck, G: Grp[], hold: RetRow[], today: string): string {
  const tot = G.reduce((n, g) => n + g.tax, 0);
  return [`${ck.title} — 반환 요청 서류 (${today}, 참고용 초안 · 판정은 참고이며 기관의 판단이 아닙니다)`, '',
    ck.est ? `반환 요청 어림: ${won(tot)} · 공급자 ${G.length}곳 · 계약 ${G.reduce((n, g) => n + g.rows.length, 0)}건 (나라장터 계약 가운데 면세 범위 사업, 돌려받는 기한이 남은 기간 — 계약금액 ÷ 11)` : `반환 요청 합계: ${won(tot)} · 공급자 ${G.length}곳 · ${G.reduce((n, g) => n + g.rows.length, 0)}건 (올린 e호조 지출 가운데 부가세를 낸 건, 돌려받는 기한이 남은 것)`, '',
    ...(ck.est ? ['※ 이 묶음은 e호조 지출을 올리기 전에 만든 계약 기준 초안입니다. 산림조합이 계산서(면세)로 바르게 발급했다면 돌려받을 돈이 없습니다.',
      '   보내기 전에: ① e호조 매입세금계산서 내역(e호조 사업단 요청자료, 부가세 칸 포함)이나 홈택스 매입 목록에서 공급자 번호로 세금계산서를 찾아 실제 부가세를 확인 ② 공문 2항의 [  ]와 명세 금액을 고침 ③ 계산서로 받은 계약은 뺌.',
      '   e호조 지출 내역을 이 사이트 2에 올리면 실제 부가세 기준으로 같은 서류를 다시 만들 수 있습니다.', ''] : []),
    '1. 공급자별 폴더', ...G.map(g => `- ${g.name}${g.reg ? ` (${g.reg})` : ''}: ${g.rows.length}건 · 반환 요청 ${won(g.tax)} · 가장 이른 기한 ${g.first}`), '',
    '2. 폴더마다 들어 있는 것',
    '- 01_반환요청_공문(초안).docx — 수신·제목·관련·요청사항·붙임(명세·근거 법령·처리 절차)까지 한 파일. 한글(HWP)에서 열려 기관 공문 서식으로 옮겨 발송합니다(문서번호·시행일·담당·전화는 기관이 적음).',
    '- 02_반환요청_명세.xlsx — 세금계산서 작성일·승인번호·세부사업·적요·공급가액·부가세(반환 요청액)·면세 근거 갈래·공급자 경정청구 기한.', '',
    '3. 보내기 전에 확인할 것',
    '- 계약서·설계서에 부가가치세가 따로 계상됐는지(계약금액 구성) — 부가세를 포함한 계약이면 이 요청이 맞음.',
    '- 세금계산서를 공급자가 실제로 신고했는지(홈택스 매입 목록에서 승인번호로 조회).',
    `- ${org}${iGa(org)} 이 매입세액을 공제받았는지(공제받았다면 처리 절차 ⑤).`,
    '- 재원이 보조금이면 반환금의 보조금 정산.', '',
    ...(hold.length ? [`4. 지금 요청하지 않은 것 ${hold.length}건(부가세 ${won(hold.reduce((n, r) => n + r.tax, 0))}) — 면세 범위인지 계약서로 먼저 확인할 갈래. 02 명세의 '확인 후 요청' 시트.`, ''] : []),
    '5. 같은 일로 지적받은 곳', ...ck.cases.map(c => `- ${c.org} ${c.date} — ${c.title}`), '',
    '6. 근거', ...lawsOf(ck.id).map(x => `- ${x[0]}: ${x[1]}`)].join('\n');
}

/* 보조사업·위탁사업 — 보조사업자(수탁기관)가 공제·환급받은 매입세액 정산 요청(2026-12-06 운영자 '감사원 지적 사안도 이들 자료 안에서 처리하게 해').
   e호조 지급 건을 받은 곳별로 묶어 공문·명세를 만든다. 사업자등록번호가 없는 개인(대부분 면세 농업인)은 서류를 만들지 않고 건수만 적는다(개인정보). */
const L_SUB = ['국고보조금 통합관리지침 제26조 제2항', '보조사업 시행으로 발생한 부가가치세 환급금 등은 세외수입으로 계상하는 것을 원칙으로 한다. 다만 부가가치세 환급금을 동일한 사업에 재투자 하고자 할 경우에는 그 내역을 명확히 하여 사업계획에 미리 반영하거나 사업계획을 변경하여 사용할 수 있다.'];
const L_LSUB = ['지방보조금 관리기준 제19조 제2항', '지방보조사업 시행으로 발생한 부가가치세 환급금 등은 세외수입으로 계상하는 것을 원칙으로 한다. 다만 부가가치세 환급금을 동일한 사업에 재투자 하고자 할 경우에는 그 내역을 명확히 하여 사업계획에 미리 반영하거나 사업계획을 변경하여 사용할 수 있다.'];
const L_V38 = ['부가가치세법 제38조 제1항', '매출세액에서 공제하는 매입세액은 사업자가 자기의 사업을 위하여 사용하였거나 사용할 목적으로 공급받은 재화 또는 용역에 대한 부가가치세액으로 한다.'];
const isBiz = (r: RetRow) => /^\d{10}$/.test((r.sreg ?? '').replace(/\D/g, ''));
const HEAD_S = ['순번', '지출일', '세부사업', '적요(지출 내용)', '지급액(원)', '부가세 상한 = 지급액 ÷ 11(원)', '통계목·증빙'];
function letterSettle(org: string, ck: RetCheck, g: Grp, today: string, due: string): Block[] {
  const head = headTitle(org) || org; const sub = ck.mode === 'upper'; const what = sub ? '보조금' : '위탁(대행)사업비';
  const L = [L_SUB, L_LSUB, L_V38];
  return [
    B(`수신  ${g.name} 대표`, 'body'), B('(경유)', 'body'),
    B(`제목  ${sub ? '보조사업' : '위탁사업'} 부가가치세 매입세액 공제·환급 여부 확인 및 정산 요청`, 'h3'),
    B(`1. 관련: ${L.map(x => x[0]).join(', ')}`),
    B(`2. 우리 ${org}${iGa(org)} 귀 기관에 지급한 붙임 명세의 ${what}(${g.rows.length}건, ${won(g.amt)})으로 산 재화·용역의 부가가치세를 귀 기관이 부가가치세 신고에서 매입세액으로 공제받았거나 환급받았다면, 그 금액은 ${sub ? '보조사업 시행으로 발생한 부가가치세 환급금으로서 세외수입으로 반납' : '사업비 정산에서 빼고 반납'}하여야 합니다.`),
    B('3. 이에 다음 사항을 회신하여 주시기 바랍니다.'),
    B(`  가. 붙임 명세 지급분으로 산 재화·용역의 매입세액을 공제·환급받았는지와 그 금액(과세기간별) — 매입처별 세금계산서 합계표 또는 부가가치세 신고서 사본 첨부`),
    B(`  나. 공제·환급받은 금액이 있으면 그 금액의 반납(반납 계좌는 별도 안내)`),
    B(`  다. 면세사업자·간이과세자이거나 고유번호(비영리)로 받아 공제받지 않았다면 그 사실`),
    B(`  라. 회신 기한: ${due}`),
    B('붙임  1. 지급 명세 1부.'), B('      2. 근거 법령 발췌 1부.  끝.'), B(''),
    B(head, 'h3'),
    B(`(${today} 작성 초안 — 기관 공문 서식으로 옮겨 발송. 금액은 e호조 지출 내역 그대로이며, 부가세 상한(지급액 ÷ 11)은 지급액 전부가 부가세 붙은 매입일 때의 최대값입니다. 판정은 참고입니다.)`, 'note'),
    p('pagebreak', ['', 'body']), B('붙임 1. 지급 명세', 'h3'),
    { table: [['순번', '지출일', '사업·내용', '지급액(원)', '부가세 상한(원)'], ...g.rows.map((r, i) => [String(i + 1), r.d, `${r.biz}${r.desc && r.desc !== r.biz ? ` — ${r.desc}` : ''}`, r.amt.toLocaleString('ko-KR'), Math.floor(r.amt / 11).toLocaleString('ko-KR')]), ['합계', '', '', g.amt.toLocaleString('ko-KR'), Math.floor(g.amt / 11).toLocaleString('ko-KR')]], widths: [8, 14, 48, 15, 15] } as unknown as Block,
    p('pagebreak', ['', 'body']), B('붙임 2. 근거 법령 발췌', 'h3'), ...L.flatMap(x => [B(`○ ${x[0]}`), B(`  ${x[1]}`, 'note')]),
  ];
}
async function settleZip(org: string, ck: RetCheck, rows: RetRow[], today: string) {
  const biz = rows.filter(r => r.amt > 0 && isBiz(r)), ind = rows.filter(r => r.amt > 0 && !isBiz(r));
  const G = groups(biz.map(r => ({ ...r, tax: ck.mode === 'upper' ? Math.floor(r.amt / 11) : 0 }))).sort((a, b) => b.amt - a.amt);
  const due = (() => { const d = new Date(today); d.setDate(d.getDate() + 30); return d.toISOString().slice(0, 10); })();
  const bin = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
  const tot = G.reduce((n, g) => n + g.amt, 0);
  const files: { name: string; data: string | Uint8Array }[] = [{ name: '00_먼저_읽기.txt', data: [
    `${ck.title} — 정산 요청 서류 (${today}, 참고용 초안 · 판정은 참고이며 기관의 판단이 아닙니다)`, '',
    `받은 곳 ${G.length}곳 · ${biz.length}건 · 지급액 ${won(tot)}${ck.mode === 'upper' ? ` · 부가세 상한(지급액 ÷ 11) ${won(Math.floor(tot / 11))}` : ''} — 올린 e호조 지출 가운데 사업자등록번호가 있는 받은 곳`,
    ...(ind.length ? [`사업자등록번호가 없는 개인 ${ind.length}건(지급액 ${won(ind.reduce((n, r) => n + r.amt, 0))})은 서류를 만들지 않았습니다 — 대부분 면세 농업인이라 매입세액 공제가 없습니다. 일반과세자인 사람이 있으면 같은 서식으로 보냅니다.`] : []), '',
    '1. 받은 곳별 폴더', ...G.map(g => `- ${g.name}${g.reg ? ` (${g.reg})` : ''}: ${g.rows.length}건 · 지급액 ${won(g.amt)}`), '',
    '2. 폴더마다: 01_정산요청_공문(초안).docx — 공제·환급 여부 회신과 반납 요청, 붙임(지급 명세·근거 법령) / 02_지급_명세.xlsx', '',
    '3. 회신을 받으면: 공제·환급받은 금액은 세외수입으로 받고(국고보조금 통합관리지침 제26조 제2항, 지방보조금 관리기준 제19조 제2항), 국비 보조분은 보조금 정산에 반영합니다. 이것은 경정청구가 아니라 보조금 정산입니다.', '',
    '4. 같은 일로 지적받은 곳', ...ck.cases.map(c => `- ${c.org} ${c.date} — ${c.title}`)].join('\n') }];
  for (const [i, g] of G.entries()) {
    const dir = `${String(i + 1).padStart(2, '0')}_${fname(g.name)}`;
    files.push({ name: `${dir}/01_정산요청_공문(초안).docx`, data: await bin(await buildDocx(letterSettle(org, ck, g, today, due), `${g.name} 부가가치세 정산 요청`)) });
    files.push({ name: `${dir}/02_지급_명세.xlsx`, data: await bin(xlsxBlob([{ name: '지급 명세', rows: [HEAD_S, ...g.rows.map((r, j) => [j + 1, r.d, r.biz, r.desc, r.amt, Math.floor(r.amt / 11), r.ev]), ['합계', '', '', '', g.amt, Math.floor(g.amt / 11)]] }, { name: '근거 법령', rows: [['조문', '내용'], L_SUB, L_LSUB, L_V38] }])) });
  }
  return { blob: new Blob([zipStore(files)], { type: 'application/zip' }), name: `${fname(ck.title)}_정산요청_${fname(org)}_${today}.zip`, total: ck.mode === 'upper' ? Math.floor(tot / 11) : 0, n: biz.length };
}

/** 반환 요청 묶음 zip — sure===true(또는 갈래 없음)만 요청, sure===false 는 '확인 후 요청', 'tax' 는 넣지 않음 */
export async function returnZip(org: string, ck: RetCheck, rows: RetRow[], today: string): Promise<{ blob: Blob; name: string; total: number; n: number }> {
  if (ck.mode === 'upper' || ck.mode === 'check') return settleZip(org, ck, rows, today);
  const ok = rows.filter(r => r.tax > 0 && (r.sure === undefined || r.sure === true)), hold = rows.filter(r => r.tax > 0 && r.sure === false);
  const G = groups(ok); const due = (() => { const d = new Date(today); d.setDate(d.getDate() + 30); return d.toISOString().slice(0, 10); })();
  const files: { name: string; data: string | Uint8Array }[] = [{ name: '00_먼저_읽기.txt', data: readme(org, ck, G, hold, today) }];
  const bin = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
  for (const [i, g] of G.entries()) {
    const dir = `${String(i + 1).padStart(2, '0')}_${fname(g.name)}`;
    files.push({ name: `${dir}/01_반환요청_공문(초안).docx`, data: await bin(await buildDocx(letter(org, ck, g, today, due), `${g.name} 부가가치세 반환 요청`)) });
    const hg = hold.filter(r => (r.sreg || r.sup) === (g.reg || g.name));
    const H = ck.est ? HEAD_E : HEAD;
    files.push({ name: `${dir}/02_반환요청_명세.xlsx`, data: await bin(xlsxBlob([{ name: ck.est ? '반환 요청 명세(계약 기준 어림)' : '반환 요청 명세', rows: [H, ...g.rows.map(rowOf), ['합계', '', '', '', '', '', g.amt, g.tax]] }, ...(hg.length ? [{ name: '확인 후 요청', rows: [H, ...hg.map(rowOf)] }] : []), { name: '근거 법령', rows: [['조문', '내용'], ...lawsOf(ck.id)] }])) });
  }
  if (hold.length && !G.length) files.push({ name: '확인_후_요청_명세.xlsx', data: await bin(xlsxBlob([{ name: '확인 후 요청', rows: [ck.est ? HEAD_E : HEAD, ...hold.map(rowOf)] }])) });
  return { blob: new Blob([zipStore(files)], { type: 'application/zip' }), name: `${fname(ck.title)}_반환요청${ck.est ? '(계약기준_어림)' : ''}_${fname(org)}_${today}.zip`, total: G.reduce((n, g) => n + g.tax, 0), n: G.reduce((n, g) => n + g.rows.length, 0) };
}
