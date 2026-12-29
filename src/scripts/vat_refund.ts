/** /vat/review/ 세 걸음 판(2026-11-05 docs/prompts/vat_refund_3steps.md · 설계 docs/design/vat-refund-3steps.md).
 *  ① 기관 고르기 ② 지난 신고서 올리기 ③ 홈택스 매입 목록 올리기 — 걸음마다 금액 띠(#rf-band) 하나가 갱신되고, 끝은 할 일 목록(#rf-todo).
 *  계산은 vat_review.ts 그대로(이 모듈은 'vat-rv-built' 이벤트를 듣고 그리기만). 나라장터 계약(vat_contracts.ts)으로 ① 요약과 ② 기간 비교를 만든다.
 *  추정(계약금액 × 10/110)은 회색 작은 글씨 — 돌려받을 금액이 아니다. 판정은 참고이며 기관의 판단이 아니다. */
import { $, esc, fmt, loadData, getOrg, claimPeriod, ymd, lawLink, uniq, facilityRule, facilityStatus, bizType, downloadText, toCsv, penaltyCalc, type Data, type Basis } from './vat_rules';
import { contractsCtx, type CtrCtx } from './vat_contracts';
import { commonMistakesHtml, refundCalcHtml, refundCalc, PLAIN, plainTodo, type Diag, type CalcRow } from './vat_diag';
import { buildQuestions, askHtml, answer, answerGroup, undo, revenueOf } from './vat_ask';
import { focusHtml, wireFocus, facLaw, salesEst } from './vat_focus';
import { worksAll, worksStale } from './vat_works';
import type { Risk } from './vat_persuade';
import type { AddCheck, SalesCmp } from './vat_quarter';
import type { NextFin } from './vat_casebook';
import type { UResult } from './vat_unlock';
import type { RetRow } from './vat_return';

type Per = { k: string; name: string; filed: string; deduct: number | null; open: boolean; days: number; claim: string; due: string; diff: number | null; should: number };
type AudRow = { biz: string; sup: string; d: string; amt: number; tax: number; ev?: string };
type SumCmp = { keys: string[]; nok: number; sup: number; tax: number; miss: number; n: number; ctrN: number; ctrMiss: number; top: { k: string; sreg: string; sup: string; tax: number; have: number; miss: number; ctr: boolean }[] };
type Built = { nextFin?: NextFin[]; noDate?: number; sums?: SumCmp | null; edge?: string[]; htx?: string[]; salesCmp?: SalesCmp[]; build?: string; bare?: { n: number; tax: number; claim: number; heldClaim: number } | null; noinv?: { n: number; tax: number; claim: number } | null; sumPlus?: { n: number; tax: number; claim: number; top: { sup: string; sreg: string; k: string; tax: number; claim: number }[] } | null; audx?: Record<string, { ret?: RetRow[]; parts?: { name: string; sure: boolean | 'tax'; n: number; amt: number; tax: number }[]; chk?: number; n: number; amt: number; tax: number; est: number; nol?: { n: number; tax: number }; adm?: { n: number; tax: number; fac: string[] }; pm?: { n: number; tax: number; fac: string[]; per: string[] }; own?: { n: number; tax: number; fac: string[] }; next?: { n: number; tax: number; per: string[] }; top: AudRow[]; unk?: { n: number; amt: number; top: AudRow[] }; inv?: { n: number; amt: number } }>; audf?: { k: string; lease: boolean | null; refund: boolean; nd: number }[]; addChk?: AddCheck[]; claim?: { now: number; later: number; g3?: number; wall?: number; risk?: Risk[] } | null; uncov?: { k: string; kind: string; n: number; tax: number; claim: number }[]; biz?: { n: number; todo: number; hint: number; pct: number } | null; salesGap?: { fac: string; nm: string; claim: number }[]; baseTypes?: { seen: string[]; known: string[] } | null; diags?: Diag[]; diag?: string; fsure?: number; facTax?: Record<string, number>; facInfo?: Record<string, { n: number; tax: number; claim: number; ks: string[] }>; recalc?: Record<string, { k: string; adj: number; s0: number; s1: number; n: number; desc: string }[]>; rows: number; U?: UResult; total?: number; capTotal?: number; undAll?: number; needDed?: number; per?: Per[]; sup?: { n: number; assigned: number; ctr: number; taxAll: number; taxAssigned: number; todo: number }; filed: { k: string; deduct: number | null; er: number | null; salesSup?: number | null; total?: number | null; ex5?: number | null; nd2?: number | null }[]; filedState: Record<string, { filed: string; deduct: number | null }>; ctx: { gov: string; name: string } | null };

type TopN = { n: number; tax: number; open: number; all: number };   /* 못 정한 것 가운데 세액 큰 50개 — 건수·세액·경정청구 기간 세액(상한)·미정 전체 세액 */
const D = loadData();
if (D && $('rf-band')) init(D);

function init(D: Data) {
  const org = getOrg(); const today = ymd(new Date());
  let ctx: CtrCtx | null = null; let last: Built | null = null;
  const pName = (k: string) => { const [y, h] = k.split('-'); return `${y}년 제${h}기`; };
  const pInfo = (k: string) => claimPeriod(`${k.split('-')[0]}-${k.split('-')[1] === '1' ? '03' : '09'}-01`)!;
  /* 왜·근거 — 공무원이 납득하도록 항목마다 이유 한 줄과 조문(운영자 2026-11-05 '어떤 항목을 어떻게 해야 되는지 이유는 나와야') */
  const law = (bs?: Basis[]) => { const L = uniq(bs ?? []); return L.length ? L.map(b => lawLink(D, b)).join(' · ') : ''; };
  const B = (law: Basis['law'], art: string): Basis => ({ law, art } as Basis);
  const whyBox = (why: string, how: string, bs?: Basis[]) => `<div class="rf-why"><p><span class="rf-k">왜</span> ${why}</p>${how ? `<p><span class="rf-k">할 일</span> ${how}</p>` : ''}${law(bs) ? `<p><span class="rf-k">근거</span> ${law(bs)}</p>` : ''}</div>`;
  const noFmt = (n: string) => n.replace(/^(\d{3})(\d{2})(\d{5})$/, '$1-$2-$3');
  const g2b = (u: string) => /^https?:/.test(u) ? u : `https://www.g2b.go.kr/link/FIUA027_01/single/?${u}&srchName=ctrtCrst&openUrl=Y`;
  type CR = CtrCtx['rows'][number];
  function ctrWhy(r: CR) {
    const c = r.c; const f = r.a && org ? org.facilities.find(x => x.id === r.a!.fid) : undefined; const rule = f ? facilityRule(D, f) : undefined; const st = f ? facilityStatus(D, f) : undefined;
    const via = r.via === '지정' ? '직접 지정한 시설' : r.via === '매핑표' ? '전에 고른 사업명(매핑표)' : '계약명에 시설 이름이 들어 있음';
    const corps = c.corps.filter(p => /^\d{10}$/.test(p.no)); const corpTxt = corps.length ? corps.map(p => `${esc(p.nm || '(상호 확인)')} <b>${noFmt(p.no)}</b>`).join(', ') : '<span class="note">업체 번호 없음 — 계약명으로 찾기</span>';
    const pn = pName(r.p); let why = '', bs: Basis[] = [], extra = '';
    const win = (r as CR & { inWin?: string[] }).inWin; const pBadge = r.span ? `${pName(r.span.split('~')[0])}~${pName(r.span.split('~')[1])}` : pn;
    if (r.taxable && r.a) {
      const fn = r.a.fid === 'admin' ? '본청·행정 공통' : `「${esc(f?.name ?? '')}」`;
      if (r.a.fid === 'admin' || r.a.use === 'admin') { why = `${fn}에 붙은 지출(${via}) — 행정과 함께 쓰는 지출은 그 기간 면세비율만큼 빼고 공제합니다(안분). ${esc(D.rules.admin_common?.summary ?? '')}`; bs = [B('act', '제40조'), B('decree', '제81조'), ...(D.rules.admin_common?.basis ?? [])]; extra = ' · 그 기간 면세비율(② 신고서의 공제받지 못할 매입세액 명세서)이 있어야 금액이 정해집니다'; }
      else if (r.a.use === 'multi') { why = `${fn}과 다른 시설이 같이 쓰는 지출(${via}) — 과세 시설 몫은 면세비율만큼 빼고 공제합니다(안분)`; bs = [B('act', '제40조'), B('decree', '제81조')]; extra = ' · 그 기간 면세비율이 있어야 금액이 정해집니다'; }
      else if (st === 'check') { why = `${fn}(${via})는 「${esc(rule?.name ?? '')}」 유형 — 운영 방식에 따라 과세·면세가 갈립니다: ${esc(rule?.cond || rule?.note || '')}`; bs = rule?.basis ?? []; extra = ' · 먼저 이 시설의 운영 방식(사용료를 받는지, 계속·반복 대관인지)을 확인하세요'; }
      else { why = `${fn}(${via})는 「${esc(rule?.name ?? '과세 시설')}」 유형으로 두어 과세 시설로 봅니다 — ${esc(rule?.cond || rule?.note || '')} 과세사업에 쓴 지출의 매입세액은 공제 대상입니다(유형이 다르면 확인 질문에서 고치면 다시 셉니다)`; bs = [B('act', '제38조'), ...(rule?.basis ?? [])]; }
    } else { const t = bizType(D, c.nm); why = `시설은 못 붙었지만 계약명이 「${esc(t?.name ?? '')}」 유형입니다 — ${esc(t?.hint ?? '')}`; bs = [B('act', '제38조'), B('act', '제39조')]; extra = ' · 먼저 이 시설이 사용료를 받는(과세) 시설인지 확인하세요 — ③ 매입 목록에서 공급자를 시설에 붙이면 다음부터 저절로 붙습니다'; }
    const wk = c.k === '공사' ? D.rules.works?.options.find(o => o.key === r.cw) : undefined;
    if (c.k === '공사') extra += wk ? ` · 공사 갈래 짐작: ${esc(wk.short)} — ${esc(wk.why)}` : ' · 공사라면 과세 부분 전용인지·같이 쓰는 시설인지·부지 토목인지에 따라 공제가 갈립니다(③ 표 「공사라면」)';
    const how = `① 홈택스 「전자세금계산서 목록조회(매입)」에서 공급자 ${corpTxt} 의 ${esc(c.date)} 이후 세금계산서(선금·기성·준공)를 찾습니다 ② 그 세액이 ${esc(win && win.length > 1 ? `${pName(win[0])}~${pName(win[win.length - 1])}` : pn)} 신고서의 매입세액 (10)~(18)에 들어갔는지 봅니다 — 면세·행정으로 보고 (17) 불공제에 넣었거나 빠졌으면 ③에 그 목록을 올려 경정청구 후보로${extra}`;

    return `<li><p class="rf-ctr"><span class="vbadge">${esc(pBadge)}</span> ${c.url ? `<a href="${esc(g2b(c.url))}" target="_blank" rel="noopener">${esc(c.nm)}</a>` : esc(c.nm)} <span class="note">${esc(c.k)} · 계약 ${esc(c.date)} · 이번 차수 ${fmt(c.amt || c.tot)}원 → 세액 추정 ${fmt(r.est)}원(× 10/110, 참고)${r.span ? ` — 공사 기간(${esc(c.date)}~${esc(c.fin ?? '')})에 날수대로 나눠 경정청구가 되는 ${win?.length ?? 0}개 과세기간 몫만` : ''}</span></p>${whyBox(why, how, bs)}</li>`;
  }
  let whyN = 8;
  /* 경정청구가 되는 과세기간(확정신고기한이 지났고 기한 + 5년 안) — 오늘 기준 */
  const openPeriods = () => { const L: string[] = []; const y0 = new Date().getFullYear() - 6; for (let y = y0; y <= new Date().getFullYear(); y++) for (const h of [1, 2]) { const k = `${y}-${h}`; const P = pInfo(k); if (P.due <= today && P.days >= 0) L.push(k); } return L; };
  const ctrByP = () => { const m = new Map<string, { tax: number; likely: number; nTax: number; nLikely: number; top: string[] }>(); for (const r of ctx?.rows ?? []) { if (!r.p) continue; const x = m.get(r.p) ?? { tax: 0, likely: 0, nTax: 0, nLikely: 0, top: [] }; if (r.taxable) { x.tax += r.est; x.nTax++; } else if (r.likely) { x.likely += r.est; x.nLikely++; } else continue; m.set(r.p, x); } for (const [k, x] of m) x.top = [...new Set((ctx?.rows ?? []).filter(r => r.p === k && (r.taxable || r.likely)).sort((a, b) => b.est - a.est).map(r => r.c.nm))].slice(0, 2); return m; };

  /* 걸음 상태 */
  const stepState = (b: Built | null) => { const s1 = !!org; const s2 = !!b && b.filed.length > 0; const s3 = !!b && b.rows > 0; return { s1, s2, s3 }; };
  const setStep = (id: string, done: boolean, cur: boolean, text: string) => { const li = $(id); if (!li) return; li.classList.toggle('done', done); li.classList.toggle('cur', cur); const st = $(`${id}-st`); if (st) st.innerHTML = text; };

  let candTotal = 0;   /* 매입 목록 없이 계약으로 짐작한 후보(summary 가 셈) — 자세히의 금액 띠·돌려받을 돈 표가 0원만 보이지 않게(운영자 2026-11-25 '이것은 왜 0원으로 나와?') */
  function band(b: Built | null) {
    const el = $('rf-band')!; const U = b?.U; const m = ctrByP(); let est = 0; for (const k of openPeriods()) { const x = m.get(k); if (x) est += x.tax + x.likely; }
    const fs = b?.fsure ?? 0;
    const sub = (U ? `<span>확정(근거 갖춤) <b>${fmt(U.now)}</b>원</span><span>자료를 더 내면 <b>+${fmt(U.docs)}</b>원</span><span>판단 필요 <b>${fmt(U.judge)}</b>원</span>${U.assign ? `<span>시설 정하기 전 <b>${fmt(U.assign)}</b>원(세지 않음)</span>` : ''}` : '') + (fs ? `<span>신고서만으로 다시 계산 <b>+${fmt(fs)}</b>원</span>` : '') + (!U ? `<span>${fs ? '' : '② 지난 신고서를 올리면 바로 계산하고, '}③ 매입 목록을 올리면 더 찾습니다</span>` : '');
    el.innerHTML = `<p class="rf-band-l">지금까지 찾은 돌려받을 수 있는 금액 <span class="meta">경정청구 · 참고 계산, 기관의 판단이 아닙니다</span></p>
      <p class="rf-band-n"><span id="rf-amt">${fmt((U ? U.now + U.docs : 0) + fs)}</span><small>원</small></p>
      <p class="rf-band-s">${sub}</p>${!U && !fs && candTotal > 0 ? `<p class="note rf-band-why">신고서 숫자만으로 다시 계산한 몫은 0원입니다 — 신고서가 받은 부가세를 모두 '사업과 관련 없는 지출'로 돌려받지 않아, 신고서 안에서는 다시 나눌 숫자가 없기 때문입니다. 대신 조달청 계약으로 짐작한 <b>약 ${fmt(candTotal)}원</b>이 맨 위 금액입니다 — 그 업체 세금계산서(홈택스)나 e호조 지출 엑셀로 확인하면 확정 금액이 됩니다.</p>` : ''}
      ${est && !(b?.filed?.length) ? `<p class="rf-est note">참고: 경정청구가 되는 기간에 과세 시설과 관련된 나라장터 계약의 부가세는 약 ${(est / 1e8).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}억 원입니다. 이 가운데 공제받지 않은 몫이 있는지 지난 신고서로 확인합니다(돌려받을 금액이 아님).</p>` : ''}`;
  }

  /** 올린 신고서(과세기간별 임대 업종 매출·환급·불공제)를 감사 지적 점검과 맞춤 — 2026-12-06 운영자 '국세청 신고서가 올라오면 감사지적한 사안도 반영되게해'.
   *  환급만 원칙: 더 내는 신고를 권하지 않고, 같은 모양이면 점검할 곳·청구에서 뺀 몫만 알린다 */
  function auditFiled(b: Built | null): Map<string, { t: string; hit: boolean }> {
    const out = new Map<string, { t: string; hit: boolean }>(); const A = b?.audf ?? []; if (!A.length) return out;
    const nm = (L: { k: string }[]) => L.map(x => pName(x.k)).join(' · ');
    const known = A.filter(x => x.lease !== null), noL = known.filter(x => !x.lease), yesL = known.filter(x => x.lease);
    const lease = !known.length ? { t: '올린 신고서에서 과세표준 명세(업종별 매출)를 읽지 못해 대조하지 못했습니다.', hit: false }
      : noL.length ? { t: `${nm(noL)} 신고서의 과세표준 명세에 부동산임대(대부료·사용료) 매출이 없습니다 — 사용료·대부료를 받고도 부가세를 신고하지 않아 지적받은 사례와 같은 모양인지 세입 실적과 견줘 보세요. 이 사이트는 매출을 더 내는 신고를 권하지 않고, 그 과세기간 임대 시설의 매입세액은 청구에서 뺍니다.`, hit: true }
      : { t: `올린 신고서 ${known.length}개 과세기간 모두 임대 매출이 있습니다 — 신고 쪽은 지적 사례와 다릅니다(받은 대부료가 모두 들어갔는지는 세입 실적과 대조).`, hit: false };
    out.set('usefee_vat', lease); out.set('underground_mall', lease);
    const lb = yesL.filter(x => x.nd > 0);
    if (known.length) out.set('lease_build', lb.length ? { t: `${nm(lb)}에 임대 매출을 신고하면서 매입세액 ${fmt(lb.reduce((n, x) => n + x.nd, 0))}원을 불공제(⑤ 면세사업 관련·② 업무무관)로 두었습니다 — 임대 건물 공사·관리비 매입세액을 공제받지 않아 지적받은 사례(창원·세종)와 같은 모양입니다. 그 가운데 임대 건물 몫은 3 결과의 돌려받을 돈에 들어갑니다(시설 목록에 그 건물이 있어야 함).`, hit: true } : { t: yesL.length ? '임대 매출이 있는 과세기간에 불공제 매입세액이 없습니다 — 지적 사례와 다릅니다.' : '임대 매출이 없어 이 점검은 해당 없습니다.', hit: false });
    const rf = A.filter(x => x.refund);
    out.set('cashout', rf.length ? { t: `${nm(rf)} 신고서는 환급이었습니다 — 그 환급금을 세입세출외현금으로 두지 않고 세입 처리했는지 확인하세요(2025 대구광역시 정부합동감사 지적). 이번 경정청구로 돌려받는 돈도 같습니다.`, hit: true } : { t: '올린 신고서에 환급 과세기간이 없습니다 — 이번 경정청구로 돌려받는 돈만 바로 세입 처리하면 됩니다.', hit: false });
    return out; }
  function step1() {
    const body = $('rf-s1-body'); if (!body) return;
    if (!org) { setStep('rf-s1', false, true, '먼저 기관을 고르세요'); return; }
    const L = openPeriods(); const m = ctrByP(); const uq = (f: (r: CtrCtx['rows'][number]) => boolean) => new Set((ctx?.rows ?? []).filter(r => f(r) && L.includes(r.p)).map(r => r.ck)).size; const nTax = uq(r => r.taxable), nLik = uq(r => r.likely);
    const bar = L.map(k => { const P = pInfo(k); const x = m.get(k); return `<li class="${P.days < 120 ? 'soon' : ''}"><b>${esc(pName(k))}</b> <span class="meta">${P.days < 120 ? '⚠ ' : ''}D-${P.days} · ${esc(P.claim)}까지</span>${x ? ` <span class="note">계약 ${x.nTax + x.nLikely}건</span>` : ''}</li>`; }).join('');
    const gp = (D.govs ?? []).find(g => org.org === g.name || org.org.endsWith(g.name.replace(/^대구광역시\s*/, '')) && g.level === '기초' || (g.level === '광역' && org.org === '대구광역시'));
    const prof = gp ? `<details class="vat-more rf-gov"><summary>${esc(gp.name)}의 특성 — ${esc(gp.status)}${gp.corp.length ? ` · ${esc(gp.corp.map(c => c.name.replace(/\(.*$/, '')).join('·'))}` : ''}</summary>${gp.traits.length ? `<ul class="meta-list">${gp.traits.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}${gp.corp.length ? `<ul class="meta-list">${gp.corp.map(c => `<li>${esc(c.name)}${c.bizno ? ` ${esc(c.bizno)}` : ''}${c.src ? ` <span class="meta">(${esc(c.src)})</span>` : ''}${c.note ? ` — ${esc(c.note)}` : ''}</li>`).join('')}</ul>` : ''}<p class="note">자료: ${[gp.preset ? `예시 설정 시설 ${gp.preset}곳` : '예시 설정 없음(세입예산서 시설 후보만)', gp.revenue ? `2026 세입예산서 ${gp.revenue}줄` : '', gp.contracts?.n ? `나라장터 계약 ${fmt(gp.contracts.n)}건(${esc(gp.contracts.from)}~${esc(gp.contracts.to)})` : '나라장터 계약 아직 없음'].filter(Boolean).join(' · ')}. 다른 지자체로 바꾸려면 위 「기관 바꾸기」.</p></details>` : '';
    /* 바뀐 것 알림(govs.yml news) — 처음엔 펼쳐 보이고 「확인했어요」를 누르면 접힌 한 줄로(2026-12-03 운영자 '수성구청 공무원이 알 수 있도록해') */
    const nw = (gp?.news ?? [])[0]; const nKey = nw ? `vat-news-${gp!.key}-${nw.date}` : ''; let seen = false; try { seen = !!nKey && localStorage.getItem(nKey) === '1'; } catch { /* */ }
    const news = nw ? `<details class="vat-more rf-news${seen ? '' : ' callout info'}" id="rf-news"${seen ? '' : ' open'}><summary><strong>바뀐 것 — ${esc(nw.date)}</strong> ${esc(nw.title)}</summary><ul class="meta-list">${nw.items.map(t => `<li>${esc(t)}</li>`).join('')}</ul>${nw.todo?.length ? `<p><strong>담당자께서 볼 것</strong></p><ul class="meta-list">${nw.todo.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}${seen ? '' : '<p><button type="button" class="btn secondary" id="rf-news-ok">확인했어요</button></p>'}</details>` : '';
    const fresh = !(last && (last.filed.length + (last.rows ?? 0))) && !document.body.dataset.rvSnap;   /* 자료를 올리기 전에는 기관 정보를 한 줄로 접어 ② 자료 올리기가 먼저 보이게(운영자 2026-12-04) */
    /* 다른 지자체 감사 지적과 같은 종류의 사업(data/vat/audit_checks.yml — 운영자 2026-12-06) */
    const ax = last?.audx ?? {};
    const au = (gp?.audit ?? []).filter(c => c.hits.length || c.all || ax[c.id] || c.ctrp?.length);   /* 세출 사업 이름이 없어도 나라장터 계약으로 찾은 점검은 보인다(수성구·동구 등 세출예산서가 없는 곳 — 2026-12-06) */
    const fl = auditFiled(last);
    const audit = au.length ? `<details class="vat-more rf-audit" id="rf-audit"${location.hash === '#rf-audit' || [...fl.values()].some(x => x.hit) || Object.keys(ax).length ? ' open' : ''}><summary>다른 지자체가 감사에서 지적받은 부가가치세 — 이 기관에도 같은 종류 사업 ${au.length}가지${[...fl.values()].some(x => x.hit) ? ` · 올린 신고서와 같은 모양 ${[...fl.values()].filter(x => x.hit).length}가지` : ''}${Object.keys(ax).length ? ` · 올린 지출에서 찾은 금액 약 ${fmt(Object.values(ax).reduce((n, x) => n + x.est, 0))}원` : ''}</summary><p class="note">같은 종류의 사업이 있다는 것은 점검할 곳이라는 뜻이지 잘못이 있다는 뜻이 아닙니다. 사업 이름은 2026 세입·세출예산서와 나라장터 계약(경정청구 기간)에서 찾았습니다.</p><ol class="rf-audit-l">${au.map(c => `<li><b>${esc(c.title)}</b><br><span class="note">${esc(c.what)}</span><br><span class="meta">근거: ${esc(c.basis)}</span>${c.hits.length ? `<br><span class="meta">이 기관의 사업${c.n > c.hits.length ? ` ${c.n}건 가운데 ${c.hits.length}건` : ''}: ${c.hits.map(h => `${esc(h.name)}(${esc(h.src)})`).join(' · ')}</span>` : (c.all ? '<br><span class="meta">모든 지자체에 해당</span>' : '')}${ax[c.id] && ax[c.id].n ? `<p class="rf-audit-f hit"><b>올린 지출에서 찾은 것</b> — ${c.rows?.taxpos ? '부가세를 낸 근거(증빙구분 세금계산서·부가세 칸)가 있는 ' : ''}${fmt(ax[c.id].n)}건 · 지급액 ${fmt(ax[c.id].amt)}원 · ${c.rows?.mode === 'tax' ? `그 가운데 부가세 <b>${fmt(ax[c.id].est)}원</b>이 돌려받을 돈` : c.rows?.mode === 'unclaimed' ? `아직 공제로 세지 않은 부가세 <b>${fmt(ax[c.id].est)}원</b>(공제 후보)` : c.rows?.mode === 'check' ? '정산서에서 확인할 지급액(금액은 그 기관의 신고서로 정해짐)' : `부가세 상당액 상한 <b>${fmt(ax[c.id].est)}원</b>(정산 확인 대상)`}<br><span class="note">${esc(c.rows?.route ?? '')} — ${esc(c.rows?.note ?? '')}</span></p><details class="rf-mt-why"><summary>찾은 건 ${Math.min(8, ax[c.id].n)}개 보기</summary><ul class="meta-list">${ax[c.id].top.map(r => `<li>${esc(r.d)} · ${esc(r.biz)} · ${esc(r.sup)} · ${fmt(r.amt)}원${r.tax ? ` (부가세 ${fmt(r.tax)}원)` : ''}${r.ev ? ` · ${esc(r.ev)}` : ''}</li>`).join('')}</ul></details>` : ''}${(c.rows?.mode === 'upper' || c.rows?.mode === 'check') && ax[c.id]?.ret?.some(r => /^\d{10}$/.test((r.sreg ?? '').replace(/\D/g, ''))) ? `<p class="no-print"><button type="button" class="btn secondary" data-ret="${esc(c.id)}">정산 요청 서류 받기 — 공문·지급 명세·근거(받은 곳 ${fmt(new Set(ax[c.id].ret!.filter(r => /^\d{10}$/.test((r.sreg ?? '').replace(/\D/g, ''))).map(r => r.sreg)).size)}곳)</button><br><small>받은 곳이 보조금(사업비)으로 산 것의 부가세를 공제·환급받았는지 묻고 반납을 요청하는 공문 초안입니다 — 따로 받을 자료 없이 e호조 지출로 만듭니다.</small></p>` : ''}${c.rows?.mode === 'tax' && ax[c.id]?.ret?.some(r => r.tax > 0 && r.sure !== 'tax' && r.sure !== false) ? `<p class="no-print"><button type="button" class="btn secondary" data-ret="${esc(c.id)}">반환 요청 서류 받기 — 공문·명세·근거·절차(공급자 ${fmt(new Set(ax[c.id].ret!.filter(r => r.tax > 0 && r.sure !== 'tax' && r.sure !== false).map(r => r.sreg || r.sup)).size)}곳)</button></p>` : ''}${ax[c.id]?.parts?.length ? `<table class="data-table rf-audit-parts"><thead><tr><th>갈래</th><th>건수</th><th>부가세</th><th>판단</th></tr></thead><tbody>${ax[c.id].parts!.map(q => `<tr><td>${esc(q.name)}</td><td class="num">${fmt(q.n)}</td><td class="num">${fmt(q.tax)}원</td><td>${q.sure === true ? '면세 범위 — 돌려받을 돈에 넣음' : q.sure === 'tax' ? '과세가 맞음 — 넣지 않음' : '계약서로 확인 뒤 — 지금 금액에는 넣지 않음'}</td></tr>`).join('')}</tbody></table>` : ''}${ax[c.id]?.unk ? `<p class="rf-audit-f"><b>증빙을 확인할 지급</b> — ${fmt(ax[c.id].unk!.n)}건 · 지급액 ${fmt(ax[c.id].unk!.amt)}원: 올린 지출 내역의 '부가세' 칸이 없거나 비어 있어 부가세를 냈는지 모릅니다(e호조는 증빙구분을 모두 '전자세금계산서'로 적는 일이 있음). 홈택스 매입 목록(또는 e호조 사업단 요청자료의 부가세 칸)에서 이 지급의 세액을 확인하면 '부가세 냄 → 돌려받을 돈'과 '면세로 바르게 받음'으로 가려집니다.</p><details class="rf-mt-why"><summary>확인할 지급 ${Math.min(5, ax[c.id].unk!.n)}개 보기</summary><ul class="meta-list">${ax[c.id].unk!.top.map(r => `<li>${esc(r.d)} · ${esc(r.biz)} · ${esc(r.sup)} · ${fmt(r.amt)}원</li>`).join('')}</ul></details>` : ''}${ax[c.id]?.adm ? `<p class="rf-audit-f"><b>행정·면세 시설이라 뺀 것</b> — ${fmt(ax[c.id].adm!.n)}건 · 부가세 ${fmt(ax[c.id].adm!.tax)}원: ${esc(ax[c.id].adm!.fac.join(' · '))} — 기관 설정에서 대가를 받지 않는 시설로 정해 공제 후보에서 뺐습니다(부가가치세법 제39조 제1항 제7호).</p>` : ''}${ax[c.id]?.pm ? `<p class="rf-audit-f"><b>과세기간별 사용료 실적을 넣으면 셈하는 것</b> — ${fmt(ax[c.id].pm!.n)}건 · 부가세 ${fmt(ax[c.id].pm!.tax)}원: ${esc(ax[c.id].pm!.fac.join(' · '))}은 이미 시설 목록에 있고, 과세 사용료와 면세 사용료가 섞여 과세기간마다 두 실적의 비율(과세 몫)만 공제합니다(부가가치세법 시행령 제81조 제1항). 실적을 넣지 않은 과세기간(${esc(ax[c.id].pm!.per.join(' · '))})이라 0원으로 두었습니다 — 「먼저 볼 곳」의 그 시설 칸에 과세기간별 사용료를 넣으면 이 부가세 × 과세 몫이 경정청구에 더해집니다(전액이 아님).</p>` : ''}${ax[c.id]?.own ? `<p class="rf-audit-f"><b>수탁기관 시설이라 뺀 것</b> — ${fmt(ax[c.id].own!.n)}건 · 부가세 ${fmt(ax[c.id].own!.tax)}원: ${esc(ax[c.id].own!.fac.join(' · '))} — 민간위탁 시설은 이용료가 수탁기관 수입이라, 기관이 사용료를 받아 과세로 신고하지 않으면 이 공사의 매입세액은 기관이 공제하지 않습니다(부가가치세법 제39조 제1항 제7호).</p>` : ''}${ax[c.id]?.next ? `<p class="rf-audit-f"><b>아직 신고 전 과세기간</b> — ${fmt(ax[c.id].next!.n)}건 · 부가세 ${fmt(ax[c.id].next!.tax)}원(${esc(ax[c.id].next!.per.join(' · '))}): 경정청구가 아니라 그 과세기간 신고에 넣습니다.</p>` : ''}${ax[c.id]?.nol ? `<p class="rf-audit-f"><b>올린 신고서로 뺀 것</b> — ${fmt(ax[c.id].nol!.n)}건 · 부가세 ${fmt(ax[c.id].nol!.tax)}원: 그 과세기간 신고서 과세표준 명세에 임대 업종 매출이 없어 공제 후보에서 뺐습니다(청구하면 세무서가 임대 매출을 함께 경정할 수 있음 — 이 사이트는 더 내는 길을 권하지 않음).</p>` : ''}${ax[c.id]?.inv ? `<p class="rf-audit-f"><b>계산서(면세)로 받은 지급</b> — ${fmt(ax[c.id].inv!.n)}건 · ${fmt(ax[c.id].inv!.amt)}원: 부가세 없이 바르게 받았습니다.</p>` : ''}${fl.get(c.id) ? `<p class="rf-audit-f${fl.get(c.id)!.hit ? ' hit' : ''}"><b>올린 신고서 대조</b> — ${fl.get(c.id)!.t}</p>` : ''}${!ax[c.id]?.n && c.ctrp?.length ? `<p class="rf-audit-f"><b>나라장터 계약에서 찾은 것</b> — ${esc(c.ctrFrom ?? '')} 이후 계약(돌려받는 기한이 남은 기간), 부가세를 붙여 받았는지는 e호조 지출의 부가세 칸으로 확인합니다. 붙였다면 계약금액 ÷ 11이 상한입니다.</p><table class="data-table rf-audit-parts"><thead><tr><th>갈래</th><th>계약</th><th>계약금액</th><th>부가세 상한(÷11)</th><th>판단</th></tr></thead><tbody>${c.ctrp.map(q => `<tr><td>${esc(q.name)}</td><td class="num">${fmt(q.n)}</td><td class="num">${fmt(q.amt)}원</td><td class="num">${q.sure === 'tax' ? '—' : `${fmt(Math.floor(q.amt / 11))}원`}</td><td>${q.sure === true ? '면세(산림조합법 제46조 사업)' : q.sure === 'tax' ? '과세가 맞음' : '계약서로 확인'}</td></tr>`).join('')}</tbody></table>${c.ctrl?.some(r => r.sure) ? `<p class="no-print"><button type="button" class="btn secondary" data-ret="${esc(c.id)}">반환 요청 서류 받기 — 공문·명세·근거·절차(나라장터 계약 기준 어림, 공급자 ${fmt(new Set(c.ctrl.filter(r => r.sure).map(r => r.reg || r.corp)).size)}곳)</button><br><small>e호조 지출을 올리기 전 초안입니다 — 실제로 부가세를 붙여 받았는지·세액은 세금계산서로 확인해 고쳐 보냅니다. 지출 내역을 2에 올리면 실제 부가세 기준으로 다시 만듭니다.</small></p>` : ''}<details class="rf-mt-why"><summary>큰 계약 보기</summary><ul class="meta-list">${c.ctrp.filter(q => q.sure !== 'tax').flatMap(q => q.top.slice(0, 3).map(t => `<li>${esc(t.date)} · ${esc(t.nm)} · ${esc(t.corp)} · ${fmt(t.amt)}원${t.mth ? ` · ${esc(t.mth)}` : ''}</li>`)).join('')}</ul></details>` : ''}<details class="rf-mt-why"><summary>지적 사례 ${c.cases.length}건</summary><ul class="meta-list">${c.cases.map(x => `<li>${esc(x.org)} · ${esc(x.date)} — ${x.url ? `<a href="${esc(x.url)}" rel="noopener noreferrer" target="_blank">${esc(x.title)}</a>` : esc(x.title)}</li>`).join('')}</ul></details></li>`).join('')}</ol></details>` : '';
    const info = `${news}${prof}${audit}${focusHtml(D, getOrg(), stakeOf(last), (last?.rows ?? 0) > 0, last?.recalc, { fac: last?.facInfo, filed: last?.filed })}
      <details class="vat-more rf-s1-more"><summary>이 기관의 공개 자료 · 경정청구 기한</summary>${ctx ? `<p class="note">이미 받아 둔 공개 자료를 붙였습니다 — 나라장터 계약 ${fmt(ctx.cg.rows.length)}건(${esc(ctx.gov.name)}, ${esc(ctx.cg.from)}~): 과세 시설에 붙은 계약 <b>${nTax}</b>건, 시설은 못 붙었지만 공제 가능성 있는 사업 유형 <b>${nLik}</b>건. 업체 사업자등록번호는 ③에서 매입 목록과 저절로 맞춥니다.</p>` : '<p class="note">이 기관의 나라장터 계약 자료는 아직 없습니다 — ②·③만으로도 됩니다.</p>'}
      <details class="vat-more"><summary>경정청구 기한 — 지금 되는 과세기간 ${L.length}개</summary><ul class="rf-dl">${bar}</ul><p class="note">법정신고기한(1~6월 → 7월 25일, 7~12월 → 다음 해 1월 25일) + 5년(국세기본법 제45조의2). ⚠ 는 120일 안.</p></details></details>`;
    /* 자료를 올리기 전에도 바로 보이는 감사 지적 점검(운영자 2026-12-07 '달성군은 산림조합 자료 잘 보이게 바꿔') — 나라장터 계약으로 면세 범위가 1천만 원(부가세 상한) 넘는 점검은 접힌 기관 정보 밖에 한 줄로. 코드에 지자체·조합 이름 없음 */
    const TOPMIN = 10_000_000;
    const topAud = fresh ? au.filter(c => !ax[c.id]?.n && (c.ctrp ?? []).filter(q => q.sure === true).reduce((n, q) => n + Math.floor(q.amt / 11), 0) >= TOPMIN) : [];
    const audTop = topAud.length ? `<div class="callout warn rf-aud-top" id="rf-aud-top">${topAud.map(c => { const ok = (c.ctrp ?? []).filter(q => q.sure === true), ck = (c.ctrp ?? []).filter(q => q.sure === false); const S = (A: typeof ok, f: (q: typeof ok[number]) => number) => A.reduce((n, q) => n + f(q), 0);
      return `<p><strong>경정청구 밖에서 돌려받을 돈 — ${esc(c.title)}</strong><br>나라장터 계약 ${fmt(S(ok, q => q.n))}건(${esc(c.ctrFrom ?? '')} 이후, 면세 범위)에 부가세를 붙여 받았다면 최대 <b>${fmt(S(ok, q => Math.floor(q.amt / 11)))}원</b>을 공급자에게서 돌려받습니다${ck.length ? ` — 계약서로 확인할 ${fmt(S(ck, q => q.n))}건(상한 ${fmt(S(ck, q => Math.floor(q.amt / 11)))}원)은 따로` : ''}. 실제로 붙여 받았는지는 e호조 지출의 부가세 칸으로 확인합니다. <a href="#rf-audit" class="link-btn rf-aud-go" data-aud-go="rf-audit">자세히 보기 · 반환 요청 서류 받기</a></p>`; }).join('')}</div>` : '';
    body.innerHTML = `${audTop}<p><strong>${esc(org.org)}</strong> — 시설 ${org.facilities.length}곳</p>${fresh ? `<details class="vat-more rf-s1-info"${location.hash === '#rf-focus' ? ' open' : ''}><summary>${esc(org.org.replace(/^대구광역시\s*/, '') || org.org)} 정보 — 바뀐 것 · 특성 · 감사 지적 · 먼저 볼 곳</summary>${info}</details>` : info}`;
    body.querySelectorAll<HTMLAnchorElement>('[data-aud-go]').forEach(a => a.addEventListener('click', ev => { ev.preventDefault(); body.querySelectorAll<HTMLDetailsElement>('.rf-s1-info, #rf-audit').forEach(d => { d.open = true; }); document.getElementById('rf-audit')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
    wireFocus(body, getOrg(), () => { location.hash = 'rf-focus'; location.reload(); });
    $('rf-news-ok')?.addEventListener('click', () => { try { localStorage.setItem(nKey, '1'); } catch { /* */ } const d = $('rf-news') as HTMLDetailsElement | null; if (d) { d.open = false; d.classList.remove('callout', 'info'); } $('rf-news-ok')?.parentElement?.remove(); });
    setStep('rf-s1', true, false, '완료');
  }

  function whyList(first: string[]) {
    const L = openPeriods(); const fs = new Set(first);
    /* 공사 기간으로 나눈 조각을 계약 하나로 다시 모은다 — 경정청구가 되는 기간 몫만 더하고, 먼저 볼 기간에 걸친 계약을 앞으로 */
    const by = new Map<string, CR & { hot: boolean; inWin: string[] }>(); for (const r of (ctx?.rows ?? [])) { if (!(r.taxable || r.likely) || !L.includes(r.p)) continue; const x = by.get(r.ck); if (x) { x.est += r.est; x.inWin.push(r.p); x.hot ||= fs.has(r.p); } else by.set(r.ck, { ...r, hot: fs.has(r.p), inWin: [r.p] }); }
    const all = [...by.values()]; if (!all.length) return '';
    const sorted = all.sort((a, c) => (c.hot ? 1 : 0) - (a.hot ? 1 : 0) || (c.taxable ? 1 : 0) - (a.taxable ? 1 : 0) || c.est - a.est);
    return `<details class="vat-more rf-whys" id="rf-why"><summary>계약별로 — 무엇을 · 왜 · 어떻게 (${fmt(all.length)}건 가운데 ${Math.min(whyN, all.length)}건, 먼저 볼 기간·과세 시설·세액 큰 순)</summary>
      <ol class="rf-why-list">${sorted.slice(0, whyN).map(ctrWhy).join('')}</ol>
      ${all.length > whyN ? `<button type="button" class="btn secondary" id="rf-why-more">${Math.min(20, all.length - whyN)}건 더 보기</button>` : ''}
      <p class="note">계약은 '어느 세금계산서를 찾을지' 알려 줄 뿐입니다. 돌려받을 금액은 2에 올린 세금계산서·지출 내역으로만 셉니다. 판정은 참고이며 기관의 판단이 아닙니다.</p></details>`;
  }
  /* ② 맨 위 — 담당자가 가지고 있는 자료(govs.yml upload)와 반영 여부(운영자 2026-12-04 '수성구청에서 준 자료를 올리라고 해야지 — 그 결과를 반영해' → '자료는 수성구 담당자가 가지고 있잖아': 담당자 입장 문구) */
  function need(b: Built | null) {
    const el = $('rf-need'); if (!el) return; const gp = org ? (D.govs ?? []).find(g => g.name === org.org) : undefined;
    /* 모든 지자체에 같은 요청 목록(2026-12-06 운영자 '다른 지자체에 요구할 자료' → '그렇게 해'): 꼭 받을 것(신고서·e호조) + 있으면 금액이 정확해지는 것(업체별 합계·6·12월 목록·과세기간별 사용료 실적·공사 내역서) */
    const pmF = (org?.facilities ?? []).filter(f => f.pmode);
    const EXTRA: { key: string; what: string; how?: string; parts?: { name: string; match: string }[] }[] = [
      /* 전 기간 홈택스 매입 목록을 첫 단계에서(운영자 2026-12-08 '니가 제시한거 고쳐' — 평가 1): 없으면 지출 자료(지출일 기준)로 셈하고 결과 금액에 「추정」 표시 */
      { key: 'hometax', what: '홈택스 전자세금계산서 매입 목록 — 경정청구가 되는 과세기간 전부, 3개월마다 엑셀 1개(5년이면 약 20개)', how: '홈택스 → 조회/발급 → 전자(세금)계산서 → 목록조회 → 매입 → 기간을 3개월씩 → 엑셀 내려받기(법인은 3개월·1,000건 단위). 작성일자·승인번호가 있어 과세기간이 정확해지고, 지출 자료에 없는 세금계산서(공과금·중앙조달 등)를 찾습니다 — 없으면 지출 자료만으로 셈하고 금액 옆에 「추정」을 둡니다' },
      { key: 'sumlist', what: '업체별 합계 — 홈택스 「매입처별 세금계산서합계표」, 과세기간(반기)마다 엑셀 1개', how: '홈택스 → 조회/발급 → 전자(세금)계산서 → 합계표 및 통계조회 → 매입처별 「명세서 조회」 → 파일 내려받기(한 번에 2~5분, 5년이면 10~11개). 받은 지출 자료에서 빠진 업체(공과금·e호조 밖 지급)를 업체 단위로 찾습니다' },
      { key: 'edge', what: '6월·12월 전자세금계산서 목록(매입) — 과세기간 끝 달만, 해마다 2개(공사 업체 세금계산서가 지출 자료보다 크면 모든 달)', how: '홈택스 → 조회/발급 → 전자(세금)계산서 → 목록조회 → 매입 → 6월(또는 12월) 한 달 → 엑셀 내려받기. 6·12월에 받은 세금계산서는 7·1월에 지급되는 일이 많아 지출일로는 과세기간이 어긋납니다 — 올리면 그 지출의 과세기간을 작성일자로 옮깁니다(3·9월은 같은 과세기간이라 필요 없음). 업체별 합계표에서 공사 원도급사의 세액이 지출 자료보다 크면(하도급 직불) 모든 달 목록을 받아 올려야 세금계산서 기준으로 빠짐·이중 계산 없이 셉니다' },
      ...(pmF.length ? [{ key: 'usage', what: `과세기간(반기)별 사용료 실적 — ${pmF.slice(0, 3).map(f => f.name.replace(/\(.*$/, '')).join(' · ')}${pmF.length > 3 ? ` 외 ${pmF.length - 3}곳` : ''}(과세·면세 사용료를 나눈 것)`, how: '시설 담당 부서의 세외수입 수납 자료. 파일로 올리는 것이 아니라 아래 「먼저 볼 곳」의 그 시설 칸에 과세기간마다 넣습니다 — 넣기 전에는 그 시설 공사 부가세를 0원으로 둡니다' }] : []) ];
    const U0 = gp?.upload ?? []; const U = U0.length ? [...U0.filter(u => u.key !== 'works'), ...EXTRA.filter(x => !U0.some(u => u.key === x.key)), ...U0.filter(u => u.key === 'works')] : [];
    if (!org || !U.length) { el.innerHTML = ''; return; }
    const who = `${org.org.replace(/^대구광역시\s*/, '') || org.org}청`; const h = $('rf-go2-h'); if (h) h.textContent = gp?.upload_sent ? '보내 주신 자료 그대로 올리기' : '가지고 계신 자료 올리기';
    const snap = !b && !!document.body.dataset.rvSnap; const L = openPeriods(); const filed = new Set((b?.filed ?? []).map(f => f.k));
    const uc = (b?.uncov ?? []).filter(u => u.n > 0); const W = Object.keys(worksAll());
    const st = (ok: boolean, part: boolean, t: string) => `<span class="vbadge${ok ? '' : part ? ' warn' : ' muted'}">${ok ? '✓ 반영됨' : part ? '일부 반영' : '아직'}</span>${t ? ` <span class="note">${t}</span>` : ''}`;
    const got = snap || !!(b && (b.filed.length + (b.rows ?? 0)));   /* 올린 뒤에는 받는 법 줄을 접고 반영 여부만 */
    const li = U.map(u => { let s = '';
      if (snap) s = '<span class="note">지난번 올린 자료로 계산한 결과가 아래에 있습니다</span>';
      else if (u.key === 'filed') { const have = L.filter(k => filed.has(k)), miss = L.filter(k => !filed.has(k));
        s = st(have.length === L.length && !uc.length, have.length > 0, have.length ? `과세기간 ${have.length}/${L.length}개${miss.length ? ` · 없는 기간: ${miss.map(pName).join(', ')}` : ''}${uc.length ? ` · 빠진 신고서: ${uc.map(x => `${pName(x.k)} ${x.kind}`).join(', ')}(그 기간 매입 ${fmt(uc.reduce((n, x) => n + x.n, 0))}건을 세지 못함)` : ''}` : ''); }
      else if (u.key === 'expense') { const n = b?.rows ?? 0; s = st(n > 0, false, n ? `매입 ${fmt(n)}건` : ''); }
      else if (u.key === 'hometax') { const H = b?.htx ?? []; const have = L.filter(k => H.includes(k)); s = st(have.length === L.length && L.length > 0, have.length > 0, have.length ? `과세기간 ${have.length}/${L.length}개(여섯 달이 모두 있는 기간만)` : (b?.rows ? '지출 자료로만 셈 — 금액은 「추정」' : '')); }
      else if (u.key === 'sumlist') { const S = b?.sums; const have = L.filter(k => S?.keys.includes(k)); s = st(!!S && have.length === L.length, !!S, S ? `과세기간 ${have.length}/${L.length}개 · 업체 ${fmt(S.sup)}곳${S.nok ? ` · 과세기간을 못 읽은 파일 ${S.nok}개(파일 이름에 「2023년 1기」처럼 적어 다시)` : ''}${S.n ? ` · 지출 자료보다 세액이 큰 업체 ${fmt(S.n)}곳 ${fmt(S.miss)}원${S.ctrN ? `(그 가운데 나라장터 계약 업체 ${fmt(S.ctrN)}곳 ${fmt(S.ctrMiss)}원 — 그 업체 매입 목록을 받아 시설로 넣으면 셈)` : ''}` : ''}` : ''); }
      else if (u.key === 'edge') { const E = b?.edge ?? []; const have = L.filter(k => E.includes(k)); s = st(have.length === L.length && L.length > 0, have.length > 0, have.length ? `과세기간 ${have.length}/${L.length}개` : ''); }
      else if (u.key === 'usage') { const done = pmF.filter(f => L.some(k => { const v = f.psplit?.[k]; return !!v && v.tax + v.ex > 0; })); s = st(done.length === pmF.length, done.length > 0, done.length ? `${done.length}/${pmF.length}곳 넣음` : ''); }
      else if (u.key === 'works') { const P = u.parts ?? []; const ok = P.filter(p => W.some(w => new RegExp(p.match).test(w)));
        s = P.length ? st(ok.length === P.length, ok.length > 0, `${ok.length}/${P.length}곳 — ${P.map(p => `${ok.includes(p) ? '✓' : '<b class="rf-miss">☐</b>'} ${esc(p.name)}`).join(' · ')}`) : st(W.length > 0, false, W.length ? `${W.length}곳` : ''); }
      return `<li><b>${esc(u.what)}</b>${/^(works|sumlist|edge|usage)$/.test(u.key) ? ' <span class="vbadge muted">있으면</span>' : u.key === 'hometax' ? ' <span class="vbadge">금액을 확정하려면</span>' : ''} ${s}${u.how && !got ? `<br><span class="note">${esc(u.how)}</span>` : ''}${u.key === 'works' && !got ? '<br><span class="note">없어도 신고서·e호조 지출 내역만으로 계산됩니다 — 토지 조성 공종이 섞인 그 본공사만 받기 전까지 청구하지 않습니다</span>' : ''}</li>`; }).join('');   /* 신고서·e호조만으로 — 공사 내역서는 선택(운영자 2026-12-06) */
    /* 받아 둘 자료(govs.yml docs) — 올리기 전에도 할 일로 보이게(운영자 2026-12-05 '달성군 사이트에 할 일로 넣어'). 자료를 이미 보낸 기관(upload_sent — 수성구)은 보이지 않음(운영자 '고쳐'). 올린 뒤에는 「담당자가 할 일」이 같은 목록을 보인다 */
    const D2 = gp?.docs ?? []; const docsHtml = D2.length && !got && !gp?.upload_sent ? `<p class="rf-need-docs"><strong>함께 받으면 금액이 늘어나는 자료 ${D2.length}가지</strong> <span class="note">— 없어도 위 자료만으로 계산됩니다</span></p><ul class="rf-need-l rf-need-docs-l">${D2.map(x => `<li><b>${esc(x.what)}</b><br><span class="note">받을 곳: ${esc(x.dept)} · 쓰는 곳: ${esc(x.use)}</span></li>`).join('')}</ul>` : '';
    el.innerHTML = `<div class="callout info rf-need"><p><strong>${got ? '올리신 자료는 3 결과에 반영했습니다' : (gp?.upload_sent ? `${esc(who)} 담당자께서 앞서 보내 주신 아래 파일을 그대로 한꺼번에 올리세요.` : `${esc(who)} 담당자께서 가지고 계신 아래 파일을 한꺼번에 올리세요.`)}</strong>${got ? ' 빠진 것을 더 올리면 다시 계산합니다.' : ' 올리면 바로 계산해 3 결과에 반영합니다(파일은 이 브라우저 안에서만 읽음).'}</p><ol class="rf-need-l">${li}</ol>${gp?.upload_note ? `<p class="note">${esc(gp.upload_note)}</p>` : ''}${docsHtml}</div>`;
  }
  function step2(b: Built | null) {
    const box = $('rf-s2-cmp'); if (!box) return;
    const filed = new Map((b?.filed ?? []).map(f => [f.k, f])); const state = b?.filedState ?? {}; const m = ctrByP(); const L = openPeriods();
    const rows = L.map(k => { const f = filed.get(k); const s = state[k]; const ded = f?.deduct ?? s?.deduct ?? null; const x = m.get(k); const est = x ? x.tax + x.likely : 0; const none = s?.filed === 'none';
      const flag = none ? (est ? '기한후신고 후보' : '') : ded === null ? (est ? '신고서 필요' : '') : est > ded ? '먼저 볼 기간' : est > 0 && est > ded * 0.3 ? '살펴볼 기간' : '';
      return { k, ded, est, x, flag, none, P: pInfo(k) }; });
    const first = rows.filter(r => r.flag === '먼저 볼 기간' || r.flag === '기한후신고 후보').sort((a, c) => c.est - a.est);
    const look = rows.filter(r => r.flag === '살펴볼 기간').sort((a, c) => c.est - a.est);
    const pick = [...first, ...look]; const pickTxt = pick.length ? pick.map(r => pName(r.k)).join(', ') : '';
    if (!filed.size && !ctx) { box.innerHTML = ''; } else box.innerHTML = `<div class="scroll-x" tabindex="0" role="region" aria-label="표 가로 스크롤"><table class="data-table vat-table" data-stack="off" id="rf-cmp"><caption>과세기간별 — 신고한 매입세액과 과세 시설일 법한 계약(참고)</caption><thead><tr><th scope="col">과세기간</th><th scope="col">신고한 매입세액 (18)</th><th scope="col">계약 세액 추정(참고)</th><th scope="col">큰 계약</th><th scope="col">경정청구 기한</th><th scope="col">표시</th></tr></thead><tbody>${rows.map(r => `<tr data-pk="${r.k}" class="${r.flag === '먼저 볼 기간' || r.flag === '기한후신고 후보' ? 'rf-hot' : ''}"><th scope="row">${esc(pName(r.k))}</th><td data-label="신고한 매입세액 (18)">${r.none ? '신고 안 함' : r.ded === null ? '<span class="note">—</span>' : fmt(r.ded)}</td><td class="note" data-label="계약 세액 추정(참고)">${r.est ? fmt(r.est) : '—'}</td><td class="note rf-cmp-top" data-label="큰 계약">${r.x?.top.map(esc).join('<br>') ?? ''}</td><td data-label="경정청구 기한">${esc(r.P.claim)} <span class="meta">D-${r.P.days}</span></td><td data-label="표시">${r.flag ? `<span class="vbadge">${esc(r.flag)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>
      <p class="note">계약 세액 추정은 과세 시설(또는 공통)에 붙은 계약과 공제 가능성 있는 사업 유형 계약의 계약금액 × 10/110 입니다. 신고 매입세액은 모든 지출의 합계라 견줌은 '먼저 볼 순서'일 뿐 증거가 아닙니다. 공사 기성·준공 세금계산서는 계약 다음 기에 나올 수 있습니다.</p>
      <p class="rf-pick" id="rf-pick">${pickTxt ? `<strong>홈택스에서 받을 기간:</strong> ${esc(pickTxt)} <span class="note">— 위 2에서 이 기간의 매입 목록부터 올리세요(나머지 기간은 그다음).</span>` : filed.size ? '<strong>홈택스에서 받을 기간:</strong> 계약으로는 눈에 띄는 기간이 없습니다 — 위 2에 경정청구가 되는 기간 전부를 올리세요.' : '<span class="note">지난 신고서를 올리면 기간마다 신고한 매입세액이 채워지고, 먼저 볼 기간이 표시됩니다.</span>'}</p>${whyList(pick.map(r => r.k))}`;
    $('rf-why-more')?.addEventListener('click', () => { whyN += 20; step2(last); const d = $('rf-why') as HTMLDetailsElement | null; if (d) d.open = true; });
    const done = !!b && b.filed.length > 0; setStep('rf-s2', done, !!org && !done, done ? `신고서 ${b!.filed.length}개 과세기간` : '위 2에서 신고서를 올리세요');
    { const det = $('rf-s2-more') as HTMLDetailsElement | null; const sum = $('rf-s2-more-sum'); if (det && det.dataset.done !== String(done)) { det.dataset.done = String(done); det.open = !done; }   /* 신고서를 올렸으면 목록·표는 접고 결과를 먼저 */
      if (sum) sum.textContent = done ? `올린 신고서 ${b!.filed.length}개 과세기간 — 목록·과세기간별 신고 값 펼치기` : '올린 신고서 목록 · 과세기간별 신고 값'; }
  }

  function step3(b: Built | null) {
    const done = !!b && b.rows > 0; const s = b?.sup;
    setStep('rf-s3', done && !!s && s.todo === 0, !!org && !done || (!!s && s.todo > 0), done && s ? `${fmt(b!.rows)}건 · 공급자 ${s.n}곳 중 저절로·직접 붙음 ${s.assigned}곳${s.ctr ? `(계약 업체 번호 일치 ${s.ctr}곳)` : ''}${s.todo ? ` · <b>남은 ${s.todo}곳</b>` : ''}` : '매입 목록 엑셀을 놓으세요');
  }

  function todo(b: Built | null) {
    const el = $('rf-todo'); if (!el) return; const U = b?.U;
    if (!U) { el.innerHTML = `<p class="note">${!org ? '① 기관을 고르면 시작합니다.' : '2에 매입 목록을 올리면 할 일 목록이 나옵니다.'}</p>`; return; }
    const perOf = (k: string) => U.per.find(p => p.k === k); const dOf = (ks: string[]) => ks.map(k => perOf(k)).filter(p => p && !p.expired && !p.future).sort((a, c) => a!.days - c!.days)[0];
    const needWhy = (key: string, whats: string[]) => { const ks = key.split('+'); const ws: string[] = [], bs: Basis[] = [];
      for (const k of ks) { if (k.startsWith('fac:')) { ws.push('세무서가 공제를 인정하려면 ① 그 지출이 이 시설 것이고 ② 이 시설이 과세사업(사용료를 받아 부가세를 신고)이라는 것을 보여야 합니다 — 면세사업에 쓴 매입세액은 공제하지 않습니다'); bs.push(B('act', '제38조'), B('act', '제39조')); }
        else if (k.startsWith('ratio:')) { ws.push('여러 시설·행정이 같이 쓴 지출은 그 과세기간 면세비율만큼 빼고 공제합니다(안분) — 비율이 있어야 금액이 정해집니다'); bs.push(B('act', '제40조'), B('decree', '제81조')); }
        else if (k.startsWith('fix:')) { ws.push('공급받는 자가 우리 등록번호가 아닌 세금계산서는 공제하지 않습니다 — 공급자가 공급받는 자를 고친 수정세금계산서를 발급하면 공제할 수 있습니다(확정신고기한 다음 날부터 1년 안)'); bs.push(B('act', '제39조'), B('decree', '제70조')); } }
      return whyBox(ws.join(' / '), whats.map(esc).join(' / ') + ' — 자료가 있으면 \'자세히 보기\'의 자료별 표에서 「있음」에 표시하세요', bs); };
    const judgeWhy = (key: string) => { if (key === 'admin') { const a = D.rules.admin_common; return whyBox(esc(a?.summary ?? '본청·행정 공통 지출은 고유사무에 공급가액이 없어 공급가액 비율로 나눌 수 없습니다'), `안분 기준(매입가액·예정공급가액·예정사용면적 중 하나)을 정하고, 기준이 굳지 않으면 국세청 질의서 초안(\'자세히 보기\'의 근거 절)으로 세무서에 묻습니다${a?.caution ? ` — ${esc(a.caution)}` : ''}`, [B('decree', '제81조'), ...(a?.basis ?? [])]); }
      const t = key.startsWith('type:') ? D.facilities.find(x => x.key === key.slice(5)) : undefined; return whyBox(`${esc(t?.name ?? '이 시설 유형')}은 운영 방식에 따라 과세·면세가 갈립니다${t?.cond ? `: ${esc(t.cond)}` : ''}`, '시설의 실제 운영 방식(사용료를 받는지, 계속·반복인지)을 확인해 기관 설정 시설 카드에 적고, 기준이 애매하면 질의서 초안으로 세무서에 묻습니다', t?.basis); };
    type T = { amt: number; days: number; html: string };
    const L: T[] = [];
    const nowPer = U.per.filter(p => p.now > 0 && !p.expired && !p.future); if (U.now > 0) { const d = nowPer.sort((a, c) => a.days - c.days)[0]; L.push({ amt: U.now, days: d?.days ?? 9999, html: `<b>지금 자료로 청구할 수 있는 금액 ${fmt(U.now)}원</b> — ${nowPer.map(p => esc(pName(p.k))).join(', ')}` + whyBox('과세 시설에 쓴 지출(공통 지출은 면세비율만큼 뺀 몫)의 매입세액이 그 기간 신고한 매입세액 (18)보다 많습니다. 모자란 몫은 법정신고기한 뒤 5년 안에 경정청구로 돌려받습니다', '아래 「경정청구 묶음 내려받기」로 붙임 자료(과세기간별 결과·건별 명세·공급자별 합계·사유 초안·근거 조문)를 받아 홈택스 「신고서 수정(경정청구)」에 넣습니다', [B('act', '제38조'), B('basic', '제45조의2')]) }); }
    for (const n of U.needs) { const d = dOf([...n.byK.keys()]); L.push({ amt: n.amount, days: d?.days ?? 9999, html: `<b>${esc(n.labels.join(' · '))}</b> → 약 <b>${fmt(n.amount)}원</b> <span class="note">(${n.n}건)</span>` + needWhy(n.key, n.whats) }); }
    for (const j of U.judgeList) L.push({ amt: j.amount, days: 9999, html: `<b>판단 필요: ${esc(j.label)}</b> — 약 ${fmt(j.amount)}원 <span class="note">(${j.n}건)</span>` + judgeWhy(j.key) });
    /* '시설을 못 정한 공급자' 항목은 두지 않는다 — 시설이 안 정해진 지출은 면세·행정으로 셈에서 빼고 담당자에게 정하라고 하지 않는다(운영자 2026-12-08 '확인해야 할 일 없애') */
    if (b?.needDed) L.push({ amt: 0, days: 9999, html: `<b>신고 값이 없는 과세기간 ${b.needDed}개</b>` + whyBox('경정청구 금액은 \'공제받았어야 할 매입세액 − 신고 때 공제받은 매입세액 (18)\' 입니다. 신고 값이 없으면 목록 전부가 빠졌다고 보는 상한만 셀 수 있습니다', '②에 그 기간 신고서(홈택스 「신고서 조회」 PDF)를 올리면 실제 차이가 나옵니다', [B('basic', '제45조의2')]) });
    L.sort((a, c) => c.amt - a.amt || a.days - c.days);
    const dd = (d: number) => d < 9999 ? `<span class="vbadge${d < 120 ? ' warn' : ''}">D-${d}</span> ` : '';
    el.innerHTML = L.length ? `<ol class="rf-todo">${L.map(t => `<li>${dd(t.days)}${t.html}</li>`).join('')}</ol>` : '<p class="note">지금 자료로는 돌려받을 금액이 보이지 않습니다. 시설의 과세·면세 표시와 ③ 귀속을 다시 확인하세요.</p>';
    el.insertAdjacentHTML('beforeend', `<div class="actions"><button type="button" class="btn" id="rf-zip">경정청구 묶음 내려받기(zip)</button> <button type="button" class="btn secondary" id="rf-print">할 일 인쇄</button> <span class="note">묶음: 과세기간별 결과·건별 명세·공급자별 합계(합계표 추가분)·근거 조문·사유 초안·질의서 초안</span></div>`);
    $('rf-zip')?.addEventListener('click', () => { const z = $('rv-zip'); if (z) z.click(); });
    $('rf-print')?.addEventListener('click', () => { document.body.dataset.printHead = `지난 돈 돌려받기 — 할 일 · ${org?.org ?? ''} · ${today}`; document.body.classList.add('print-todo'); window.print(); setTimeout(() => document.body.classList.remove('print-todo'), 500); });
  }

  function calc(b: Built | null) { const el = $('rf-calc'); if (!el) return; const L = openPeriods(); const estBy = new Map<string, number>();
    for (const r of ctx?.rows ?? []) if (r.taxable && L.includes(r.p)) estBy.set(r.p, (estBy.get(r.p) ?? 0) + r.est);
    const nm = (k: string) => { const [y, h] = k.split('-'); return `${y}년 제${h}기`; }; const win = L.length ? `${nm(L[0])} ~ ${nm(L[L.length - 1])} (${L.length}개 과세기간)` : '';
    el.innerHTML = b?.diags?.length ? refundCalcHtml(D, b.diags, estBy, win) : '';
    document.querySelectorAll<HTMLButtonElement>('[data-copy-memo]:not([data-wired])').forEach(b => { b.dataset.wired = '1'; b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(b.dataset.copyMemo ?? ''); b.textContent = '복사했어요'; } catch { window.prompt('아래 글을 복사하세요', b.dataset.copyMemo ?? ''); } }); });
    $('rf-calc-zip')?.addEventListener('click', () => { const z = $('rv-zip'); if (z) z.click(); else document.dispatchEvent(new CustomEvent('vat-filed-bundle')); });
    el.querySelectorAll<HTMLAnchorElement>('[data-open-dg]').forEach(a => a.addEventListener('click', () => { const d = document.getElementById(`rf-dg-${a.dataset.openDg}`) as HTMLDetailsElement | null; if (d) d.open = true; })); }
  function diag(b: Built | null) { const el = $('rf-diag'); if (!el) return; el.innerHTML = b?.diag ? b.diag : commonMistakesHtml(D); el.querySelectorAll<HTMLButtonElement>('[data-copy-memo]:not([data-wired])').forEach(x => { x.dataset.wired = '1'; x.addEventListener('click', async () => { try { await navigator.clipboard.writeText(x.dataset.copyMemo ?? ''); x.textContent = '복사했어요'; } catch { window.prompt('아래 글을 복사하세요', x.dataset.copyMemo ?? ''); } }); }); }
  const forced = new Set<string>();
  /* 시설별로 걸린 돈 — 매입 목록 세액(tax)과 경정청구가 되는 과세기간의 계약 세액 어림(est). 질문 엔진·'먼저 볼 곳'이 같이 쓴다 */
  function stakeOf(b: Built | null) { const L = openPeriods();
    const stake = new Map<string, { tax: number; est: number }>(); for (const [k, v] of Object.entries(b?.facTax ?? {})) stake.set(k, { tax: v, est: 0 });
    for (const r of ctx?.rows ?? []) { if (!r.a || !L.includes(r.p)) continue; const x = stake.get(r.a.fid) ?? { tax: 0, est: 0 }; x.est += r.est; stake.set(r.a.fid, x); }
    return stake; }
  function ask(b: Built | null) { const el = $('rf-ask'); if (!el) return; const o = getOrg();
    const stake = stakeOf(b);
    const hasList = (b?.rows ?? 0) > 0; const fl = b?.filed ?? []; const salesFiled = fl.length ? fl.reduce((s, f) => s + (f.salesSup ?? 0), 0) : null;
    const all = buildQuestions(D, o, stake, { hasList, salesFiled, forced, baseTypes: b?.baseTypes ?? null }); const qs = hasList ? all : all.filter(q => forced.has(q.key) || q.members.some(m => forced.has(`${m.fid}|${m.def.id}`)));   /* 매입 목록을 올리기 전에는 묻지 않는다(계약 어림만으로는 금액이 갈리지 않음) — 「바꾸기」로 연 것만 */
    el.innerHTML = askHtml(D, o, qs, hasList, stake);
    const done = () => { location.hash = 'rf-ask'; location.reload(); };
    el.querySelectorAll<HTMLButtonElement>('.rf-q [data-ans]').forEach(btn => btn.addEventListener('click', () => { const box = btn.closest<HTMLElement>('.rf-q')!; const q = qs.find(x => x.key === box.dataset.qkey); const oo = getOrg(); if (!q || !oo) return; answer(oo, q.members[0].fid, q.members[0].def, btn.dataset.ans === 'x' ? null : Number(btn.dataset.ans)); done(); }));
    el.querySelectorAll<HTMLButtonElement>('[data-gsub],[data-gsub-x]').forEach(btn => btn.addEventListener('click', () => { const key = btn.dataset.gsub ?? btn.dataset.gsubX!; const q = qs.find(x => x.key === key); const oo = getOrg(); if (!q || !oo) return;
      const on = new Set([...el.querySelectorAll<HTMLInputElement>('input[data-gm]')].filter(i => i.dataset.gm === key && i.checked).map(i => i.dataset.fid!)); answerGroup(oo, q, on, btn.dataset.gsubX !== undefined); done(); }));
    el.querySelectorAll<HTMLButtonElement>('[data-reask]').forEach(btn => btn.addEventListener('click', () => { forced.add(btn.dataset.reask!); ask(last); $('rf-ask')?.scrollIntoView({ block: 'start' }); }));
    el.querySelectorAll<HTMLButtonElement>('[data-undo]').forEach(btn => btn.addEventListener('click', () => { const [fid, id] = btn.dataset.undo!.split('|'); const oo = getOrg(); if (!oo) return; undo(oo, fid, id); done(); }));
  }
  /* ③ 결과 요약 — 쉬운 화면(2026-11-05 docs/prompts/vat_review_ux_easiest.md): 한 문장 → 금액 두 칸(확정 / 확인하면 늘어날 수 있는 몫, 참고 어림은 접힘)
     → 출처 사슬 → 과세기간별 한 줄(무엇이 · 얼마 · 기한, 펼치면 왜·할 일·근거) → 빠진 기간 · 0원 → 내려받기 둘. 숫자는 refundCalc(돌려받을 돈 표)와 같다 — 새 계산 없음 */
  const josa = (w: string) => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '은' : '는'; };
  function summary(b: Built | null) {
    const el = $('rf-sum'); if (!el) return; if (!b && document.body.dataset.rvSnap) return;   /* 저장된 결과 화면(vat_review)을 덮지 않음 */
    const nF = b?.filed.length ?? 0, nR = b?.rows ?? 0;
    setStep('rf-go2', nF + nR > 0, !!org && nF + nR === 0, nF + nR ? `신고서 ${nF}개 과세기간${nR ? ` · 매입 ${fmt(nR)}건` : ''}` : org ? '파일을 놓으세요' : '기관을 고르면 열립니다');
    const done3 = (t: string) => setStep('rf-go3', !!t, false, t);
    if (!org) { el.innerHTML = '<p class="rf-empty">기관을 고르고 파일을 올리면 여기에 돌려받을 금액이 나옵니다.</p>'; done3(''); return; }
    if (!b || !(nF + nR)) { el.innerHTML = '<p class="rf-empty">2에 홈택스에서 받은 지난 신고서 PDF 를 놓으면 여기에 돌려받을 금액이 나옵니다.</p>'; done3(''); return; }
    const L = openPeriods(); const estBy = new Map<string, number>(); for (const r of ctx?.rows ?? []) if (r.taxable && L.includes(r.p)) estBy.set(r.p, (estBy.get(r.p) ?? 0) + r.est);
    const diags = b.diags ?? []; const R = refundCalc(diags, estBy); const U = b.U; const listOnly = !diags.length && !!U;
    /* 매입 목록이 있으면 첫 금액 = 고친 신고서의 '이번 청구'(쟁점 1·2등급), 확인 뒤 낼 몫(3·4등급)은 '더 확인하면' 쪽으로 — 화면과 받는 파일이 같은 숫자(2026-11-25) */
    const cs = !listOnly && b.claim && (b.claim.now + b.claim.later) > 0 ? b.claim : null;
    /* 세금계산서 기준(2026-12-07 운영자 '그렇게 바꿔' → '17억 4천만원은 근거가 확실하냐고? 세금계산서는 있잖아'): 합계표가 없는 과세기간의 홈택스 전용 줄(bare.heldClaim)과 원도급사 합계표 초과분(sumPlus)은 확인 뒤 더 청구로, 합계표에 세금계산서가 없는 업체 지출(noinv)은 뺌 */
    const bareHold = b.bare?.heldClaim ?? 0, sumPlusC = b.sumPlus?.claim ?? 0, noInvC = b.noinv?.claim ?? 0;
    const later4 = (cs ? Math.max(0, cs.later - (cs.g3 ?? 0)) : 0) + bareHold; const g3 = cs?.g3 ?? 0; const wallH = cs?.wall ?? 0;   /* 그 가운데 조성공사 옹벽 확인 뒤 몫(2026-12-10) */   /* 확인 뒤 청구 = 4등급만 — 3등급(그 기간 사용료 매출 미신고)은 환급만 원칙으로 청구하지 않는 몫이라 '더 청구'에 넣지 않는다(2026-12-03 수성구 실제 자료) */
    const sure = listOnly ? U!.now : cs ? cs.now : R.sure; const upto = listOnly ? U!.docs + U!.judge : R.upto + later4; const est = listOnly ? 0 : R.est;
    const ex = diags.filter(d => d.state === 'expired' || d.days < 0);
    /* 매입 목록 없이 더 찾기(운영자 2026-11-05 '매입 목록 없이도 더 찾을 수 있게 해'): 신고서를 올린 과세기간마다
       '그 기간 신고서의 받은 부가세 합계 (16)' < '과세 시설 전용으로 붙은 나라장터 계약의 부가세 어림(계약금액 × 10/110, 공사 기간에 나눔, 과세 몫 share)' 이면
       차이만큼은 세금계산서가 신고에 아예 들어가지 않았을 수 있다(하한 — (16)에는 다른 지출도 들어 있으므로). 여기에 신고서가 '면세사업 관련'으로
       공제하지 않은 세액(⑤) 가운데 계약 어림까지를 더한 값(계약 어림을 넘지 않게)을 '후보(추정)'로 — 확정·최대와 섞지 않고, 확인할 업체 목록을 준다. 새 판정 규칙 없음 */
    type CC = { k: string; name: string; recv: number; ex5: number; nd2: number; est: number; miss: number; part5: number; cand: number; reg: number; fids: string[]; sups: { no: string; nm: string; est: number; ctrs: { nm: string; date: string; k: string; fac: string; est: number }[] }[] };
    const cands: CC[] = [];
    if (!nR && ctx) { const fk = new Map(b.filed.map(f => [f.k, f]));
      for (const k of L) { const f = fk.get(k); if (!f || f.total == null) continue;
        const rs = (ctx.rows ?? []).filter(r => r.p === k && r.taxable && r.a && r.a.fid !== 'admin' && r.a.fid !== 'exempt' && r.a.use !== 'admin' && r.a.use !== 'multi');
        const est = rs.reduce((n, r) => n + r.est, 0); if (!est) continue;
        const miss = Math.max(0, est - f.total); const nd25 = (f.ex5 ?? 0) + (f.nd2 ?? 0); const part5 = Math.min(nd25, est);   /* ⑤ 면세사업 관련 + ② 사업과 직접 관련 없는 지출(2026-11-24 수성구청: 매입세액 전부를 ②로 불공제) — 과세 시설 계약 몫이 들어 있을 수 있는 불공제 */ const cand = Math.min(est, miss + part5); if (cand <= 0) continue;
        const bySup = new Map<string, CC['sups'][number]>(); for (const r of rs) { const cs = r.c.corps.filter(p => /^\d{10}$/.test(p.no)); const key = cs[0]?.no ?? `?${r.c.nm}`; const x = bySup.get(key) ?? { no: cs[0]?.no ?? '', nm: cs.map(p => p.nm).join('·') || '(상호 확인)', est: 0, ctrs: [] }; x.est += r.est; const fac = org.facilities.find(q => q.id === r.a!.fid)?.name ?? ''; x.ctrs.push({ nm: r.c.nm, date: r.c.date, k: r.c.k, fac, est: r.est }); bySup.set(key, x); }
        cands.push({ k, name: pName(k), recv: f.total, ex5: nd25, nd2: f.nd2 ?? 0, est, miss, part5, cand, reg: cand - part5, fids: [...new Set(rs.map(r => r.a!.fid))], sups: [...bySup.values()].sort((a, c) => c.est - a.est) }); } }
    const candSum = cands.reduce((n, c) => n + c.cand, 0); candTotal = nR ? 0 : candSum; const candIn = cands.reduce((n, c) => n + c.part5, 0); const candReg = candSum - candIn;
    /* 세무 검토 반영(2026-11-05 운영자 '순서대로 수정해' — 세무법인 관점 평가 1~4):
       ① 신고서에 없던 몫(candReg)은 그 시설이 사업자등록돼 있었고 세금계산서가 그 번호로 발급됐을 때만 — 등록 전 매입세액 불공제(법 제39조 제1항 제8호), 고유번호 기재분은 공급받는자가 달라 수정세금계산서(시행령 제70조) 기한 안에만
       ② 확정 가운데 안분·정산을 다시 한 몫은 원신고가 공급가액 비율로 나눴을 때만 맞음(시행령 제81조 제4항, 대법원 2017두55329)
       ③ 순액 — 과세 시설 몫은 그 시설 사용료를 과세 매출로 신고해 왔을 때만 그대로; 아니면 매출세액·과소신고·납부지연 가산세(세입예산서 연 수입 기준 어림)를 뺀다 */
    const APP = new Set(['apportion-calc', 'settle', 'no-apportion']); const sureApp = listOnly ? 0 : R.rows.filter(r => r.kind === 'sure' && APP.has(r.f.key)).reduce((n, r) => n + (r.f.effect ?? 0), 0);
    let salesTax = 0, salesPen = 0; const noRev = new Set<string>(); const revF = new Set<string>();
    /* 그 기간 신고서의 과세 매출((1)~(4) 공급가액)에 이미 들어 있을 만큼은 빼고, 시설 수입(세입예산 연 수입 ÷ 2, 부가세 포함 금액으로 보고 ÷ 11)이 신고 매출을 넘는 몫만 위험으로 센다 */
    for (const c of cands) { const P = pInfo(c.k); let gross = 0; for (const fid of c.fids) { const f = org.facilities.find(q => q.id === fid); if (!f) continue; const rv = revenueOf(f); if (!rv) { noRev.add(f.name); continue; } revF.add(f.name); gross += rv / 2; }
      const filedSales = (b.filed.find(f => f.k === c.k)?.salesSup ?? 0) * 1.1; const tax = Math.round(Math.max(0, gross - filedSales) / 11); if (!tax) continue; salesTax += tax; salesPen += penaltyCalc(D, { tax, due: P.due, payDate: today, kind: 'under' }).total; } const supN = new Set(cands.flatMap(c => c.sups.map(x => x.no || x.nm))).size;
    /* 감사 지적 유형(다른 지자체가 지적받은 부가세)을 올린 e호조 지출에서 찾은 돈 — 경정청구와 길이 달라 따로 세고 합계를 보인다(2026-12-06 운영자 '다른 감사결과 사업도 e호조 지출과 국세청신고서만 있으면 환급액 계산에 반영') */
    const gpA = (D.govs ?? []).find(g => g.name === org.org)?.audit ?? []; const modeOf = (id: string) => gpA.find(c => c.id === id)?.rows?.mode;
    let audV = 0, audC = 0, audU = 0, audK = 0, audUnk = 0, audChk = 0, audPm = 0; const audT: string[] = [];
    for (const [id, x] of Object.entries(b.audx ?? {})) { const m = modeOf(id); audUnk += x.unk?.n ?? 0; audPm += x.pm?.tax ?? 0; if (!x.n) continue; const t = gpA.find(c => c.id === id)?.title ?? id;
      if (m === 'tax') audChk += x.chk ?? 0; if (m === 'tax' && x.est > 0) { audV += x.est; audT.push(t.replace(/에 얹어 준 부가가치세$|에 붙은 부가가치세$|의 부가가치세$/, '')); } else if (m === 'unclaimed') audC += x.est; else if (m === 'upper') audU += x.est; else if (m === 'check') audK += x.amt; }
    const audAny = audV + audC + audU + audK + audChk + audPm > 0 || audUnk > 0;
    const audHtml = audAny ? `<p class="rf-sum-l2 rf-sum-aud" id="rf-sum-aud">경정청구 말고도, 다른 지자체가 감사에서 지적받은 부가세와 같은 지급을 올린 지출에서 찾았습니다${audV > 0 ? ` — 받은 곳에서 돌려받을 부가세 <b id="rf-sum-vend">${fmt(audV)}원</b>(${esc(audT.slice(0, 3).join('·'))}${audT.length > 3 ? ` 외 ${audT.length - 3}가지` : ''} — 수정세금계산서로 반납받음)` : ''}${audChk > 0 ? ` · 계약서로 면세 사업인지 확인하면 더 돌려받을 수 있는 부가세 ${fmt(audChk)}원` : ''}${audC > 0 ? ` · 시설로 넣으면 경정청구에 더해질 공제 후보 ${fmt(audC)}원` : ''}${audPm > 0 ? ` · 과세기간별 사용료 실적을 넣으면 과세 몫만 더해질 시설 공사 부가세 ${fmt(audPm)}원` : ''}${audU > 0 ? ` · 보조금 정산으로 반납받을 상한 ${fmt(audU)}원` : ''}${audK > 0 ? ` · 정산서로 확인할 위탁·출연 지급 ${fmt(audK)}원` : ''}${audUnk > 0 ? ` · 부가세를 냈는지 증빙을 확인할 지급 ${fmt(audUnk)}건` : ''}.${audV > 0 && sure > 0 ? ` 경정청구와 합치면 지금 돌려받을 돈은 약 <b id="rf-sum-all">${fmt(sure + audV)}원</b>입니다.` : ''} <a href="#rf-audit" data-open-sec="rf-audit">건별로 보기</a></p>` : '';
    const nm = org.org; const htxMiss = nR > 0 && L.some(k => !(b.htx ?? []).includes(k));   /* 홈택스 목록이 전 기간에 없으면 지출일 기준 셈이라 「추정」(평가 1) */
    const amt = `<b id="rf-sum-amt" class="rf-sum-n">${fmt(sure)}원</b>${htxMiss && sure > 0 ? `<span class="vbadge warn rf-sum-est" id="rf-sum-est" title="홈택스 매입 목록을 전 기간 올리기 전 — 지출 자료(지출일 기준)로 셈한 값">추정</span>` : ''}`;
    const estNote = htxMiss && sure > 0 ? `<p class="note rf-est-note" id="rf-est-note">「추정」 — 홈택스 매입 목록이 없는 과세기간은 지출 자료의 지출일로 과세기간을 정했고, 지출 자료에 없는 세금계산서는 넣지 않았습니다. 2에 홈택스 매입 목록(전 기간)을 올리면 작성일자 기준으로 확정됩니다.</p>` : '';
    const head = sure > 0 ? `<p class="rf-sum-l"><strong>${esc(nm)}</strong>${josa(nm)} 지난 신고를 고쳐 신청하면(경정청구) ${amt}을 돌려받을 수 있습니다.${later4 > 0 ? ` ${wallH > 0 && wallH >= later4 - bareHold ? '조성공사 옹벽의 도면 확인이 남은' : wallH > 0 ? '과세 몫을 정할 자료(과세기간별 수입·면적)가 없거나 조성공사 옹벽의 도면 확인이 남은' : '과세 몫을 정할 자료(과세기간별 수입·면적)가 없는'} <b id="rf-sum-later">${fmt(later4)}원</b>은 넣지 않았습니다(「먼저 볼 곳」에 그 시설${wallH > 0 ? `, 옹벽 ${fmt(wallH)}원은 아래 할 일 「옹벽 도면 확인하고 더 청구」` : ''}${bareHold > 0 ? `, 지출 자료에 없는 홈택스 세금계산서 ${fmt(bareHold)}원` : ''}, 지금 금액에는 넣지 않음).` : ''}${sumPlusC > 0 ? ` 지금 금액에는 매입처별 세금계산서합계표에만 있는 원도급사 세금계산서 몫 ${fmt(sumPlusC)}원이 들어 있습니다(하도급 직불·올리지 않은 달 — 세무서가 가진 합계표 기준).` : ''}${noInvC > 0 ? ` 합계표에 세금계산서가 없는 업체에 지급한 ${fmt(noInvC)}원은 넣지 않았습니다(하도급 직불 — 원도급사 세금계산서로 셈, 아래 할 일).` : ''}${g3 > 0 ? ` 사용료를 과세 매출로 신고하지 않은 기간의 ${fmt(g3)}원은 청구하지 않습니다(아래 할 일의 「알아 둘 것」).` : ''}${later4 > 0 || g3 > 0 ? '' : upto > 0 ? ` 자료를 더 확인하면 <b>최대 ${fmt(upto)}원</b>까지 늘어날 수 있습니다.` : ''}</p>`
      : upto > 0 ? `<p class="rf-sum-l">지금 올린 숫자만으로 바로 돌려받을 돈은 ${amt}이지만, 자료를 더 확인하면 <b>최대 ${fmt(upto)}원</b>을 돌려받을 수 있습니다.</p>`
      : candSum > 0 && !nR ? `<p class="rf-sum-l">매입 목록이 없어 <b>조달청 나라장터 계약</b>(공사·용역·물품 ${fmt(new Set((ctx?.rows ?? []).filter(r => r.taxable && cands.some(c => c.k === r.p)).map(r => r.ck)).size)}건)을 매입 자료로 썼습니다 — <strong>${esc(nm)}</strong>${josa(nm)} 약 <b id="rf-sum-cand">${fmt(candSum)}원</b>을 돌려받을 수 있을 것으로 보입니다(계약 금액으로 짐작한 값 — 아래 업체 세금계산서로 확인하면 확정).</p>`
      : `<p class="rf-sum-l">찾은 돌려받을 돈: ${amt}</p>`;   /* 신고서만 올렸을 때 조달청 계약을 매입 자료로(운영자 2026-11-24 '매입이 없던데 매입은 조달청 api를 통해 가져와') */
    const headCand = candSum > 0 && (sure > 0 || upto > 0 || nR) ? `<p class="rf-sum-l2">매입 목록 없이 나라장터 계약으로 보면${candIn ? ` 신고서에 들어 있던 세금계산서 가운데 <b>약 ${fmt(candIn)}원</b>을` : ''}${candIn && candReg ? ',' : ''}${candReg ? ` 그 시설이 사업자등록돼 있었고 세금계산서가 그 번호로 발급됐다면 <b>약 ${fmt(candReg)}원</b>을` : ''} 더 돌려받을 수 있을지 모릅니다 — 업체 ${supN}곳의 세금계산서만 확인하면 됩니다(추정, 아래 「매입 목록 없이 더 찾은 것」).</p>` : '';
    const gap = b.salesGap ?? []; const gapSum = gap.reduce((n, g) => n + g.claim, 0);   /* 매출 신고가 없는 업종의 공제 몫(2026-11-24) */
    const netHtml = sure > 0 || candSum > 0 ? `<p class="rf-net" id="rf-net"><span class="rf-k">순으로 보면</span> ${sure > 0 ? (gapSum > 0 ? `확정 ${fmt(sure)}원 가운데 <b id="rf-net-gap">${fmt(Math.min(gapSum, sure))}원</b>(${esc(gap.slice(0, 3).map(g => g.fac.replace(/\(.*?\)/g, '').trim()).join('·'))}${gap.length > 3 ? ` 외 ${gap.length - 3}곳` : ''})은 신고서 과세표준 명세에 그 업종(${esc([...new Set(gap.map(g => g.nm))].join('·'))}) 매출이 없습니다 — 사용료·임대료를 과세 매출로 신고하지 않았다면 이 몫만 공제받을 수 없고 세무서가 매출 누락을 함께 볼 수 있으니, 매출 신고를 확인한 뒤 청구하세요. 나머지 ${fmt(Math.max(0, sure - gapSum))}원은 계산을 바로잡는 것이라 매출 쪽 영향 없이 돌려받습니다.` : `확정 ${fmt(sure)}원은 계산을 바로잡는 것이라 매출 쪽 영향 없이 그대로 돌려받습니다.`) : ''}${candSum > 0 ? ` 계약으로 찾은 후보 ${fmt(candSum)}원은 그 시설 사용료를 과세 매출로 신고해 왔을 때만 그대로입니다.${salesTax ? ` 그 시설들 수입이 신고서의 과세 매출보다 많은 기간에는 신고하지 않은 사용료가 있을 수 있어, 그 부가세 약 <b>${fmt(salesTax)}원</b>과 가산세 약 <b>${fmt(salesPen)}원</b>을 빼면 순으로 약 <b id="rf-net-amt">${fmt(candSum - salesTax - salesPen)}원</b>입니다(2026년 세입예산 수입 ÷ 2 − 그 기간 신고 과세 매출, 어림 — ${esc([...revF].slice(0, 3).join('·'))}${revF.size > 3 ? ` 외 ${revF.size - 3}곳` : ''}).` : ''}${noRev.size ? ` ${esc([...noRev].slice(0, 3).join('·'))}${noRev.size > 3 ? ` 외 ${noRev.size - 3}곳` : ''}은 수입 자료가 없어 매출 쪽을 세지 못했습니다.` : ''}` : ''}</p>` : '';
    const cells = `<div class="rf-sum-cells"><div><span class="meta">확정 — 신고서 숫자로 다시 계산</span><b>${fmt(sure)}원</b></div>${upto > 0 ? `<div><span class="meta">확인하면 늘어날 수 있는 몫(최대)</span><b>+${fmt(upto)}원</b></div>` : ''}${audV > 0 ? `<div class="rf-aud-cell"><span class="meta">감사 지적 유형 — 받은 곳에서 돌려받을 부가세</span><b>+${fmt(audV)}원</b></div>` : ''}${candSum > 0 ? `<div class="rf-cand-cell"><span class="meta">계약으로 찾은 후보(추정)</span><b id="rf-cand-amt">+${fmt(candIn)}원</b>${candReg ? `<span class="meta" id="rf-cand-reg">사업자등록·번호가 맞으면 +${fmt(candReg)}원 더</span>` : ''}</div>` : ''}</div>${sureApp > 0 ? `<p class="note rf-sure-cond" id="rf-sure-cond">확정 가운데 ${fmt(sureApp)}원은 함께 쓴 비용의 부가세를 나누는 계산을 다시 한 몫입니다 — 원래 신고가 공급가액 비율로 나눴을 때만 맞습니다. 본청·행정과 함께 쓴 비용처럼 공급가액이 없는 쪽이 섞이면 매입가액·면적 같은 다른 기준을 써야 할 수 있으니(시행령 제81조 제4항, 대법원 2017두55329), 원래 신고서의 「공제받지 못할 매입세액 명세서」가 어떤 기준으로 나눴는지 먼저 확인하세요.</p>` : ''}${est ? `<details class="vat-more rf-est-more"><summary>참고 어림 보기</summary><p class="note">나라장터 계약 금액으로 짐작한 값 약 ${fmt(est)}원 — 신청할 금액이 아닙니다. 매입 목록을 올리면 실제 세금계산서로 셉니다.</p></details>` : ''}`;
    const src = `${estNote}<p class="rf-src note">과세기간 ${nF}개의 신고서${nR ? `와 매입 ${fmt(nR)}건` : '로'}${nR ? '으로' : ''} 다시 계산했습니다 · 계산 버전 <span id="rf-build">${esc(b.build ?? '')}</span> · 참고 계산이며 기관의 판단이 아닙니다.</p>`;
    /* 과세기간별 한 줄 */
    const byK = new Map<string, CalcRow[]>(); const other: CalcRow[] = []; let miss: CalcRow | null = null;
    for (const r of R.rows) { if (r.k === 'nofile') { miss = r; continue; } if (r.kind === 'sure' || r.kind === 'upto') { const a = byK.get(r.k) ?? []; a.push(r); byK.set(r.k, a); } else other.push(r); }
    const plainT = (r: CalcRow) => PLAIN[r.f.key]?.t ?? r.f.title; const plainTodoR = (r: CalcRow) => plainTodo(r.f, r.kind === 'sure', nR > 0);
    const money = (r: CalcRow) => r.kind === 'sure' ? `<b class="num">${fmt(r.f.effect ?? 0)}원</b>` : `<span class="num">최대 ${fmt(r.f.effect ?? 0)}원</span>`;
    const why = (r: CalcRow) => `<details class="rf-row-why"><summary>왜 · 어떻게</summary><p><span class="rf-k">할 일</span> ${esc(plainTodoR(r))}</p><p class="note"><span class="rf-k">이유</span> ${esc(r.f.what)}</p>${APP.has(r.f.key) ? `<p class="note"><span class="rf-k">확인</span> 원래 신고가 공급가액 비율로 나눴을 때의 금액입니다. 매입가액·면적 기준으로 나눴다면 이 금액은 맞지 않습니다(시행령 제81조 제4항).</p>` : ''}${r.f.basis.length ? `<p class="note"><span class="rf-k">근거</span> ${law(r.f.basis)}</p>` : ''}${r.kind === 'sure' && diags.find(d => d.k === r.k)?.corrected?.length ? `<p><a href="#rf-dg-${esc(r.k)}" data-open-dg="${esc(r.k)}">고친 신고서 보기 ↓</a></p>` : ''}</details>`;
    const ks = [...byK.keys()].sort((a, c) => { const s = (k: string) => byK.get(k)!.reduce((n, r) => n + (r.kind === 'sure' ? (r.f.effect ?? 0) * 1e3 : (r.f.effect ?? 0)), 0); return s(c) - s(a); });
    const rows = ks.map(k => { const rs = byK.get(k)!; const r0 = rs[0]; return `<li class="rf-row"><div class="rf-row-h"><b>${esc(r0.name)}</b> <span class="meta">신청 기한 ${esc(r0.claim)}${r0.days <= 120 ? ' ⚠' : ''} · D-${r0.days}</span></div><ul>${rs.map(r => `<li><span class="rf-row-t">${esc(plainT(r))}</span> ${money(r)}${why(r)}</li>`).join('')}</ul></li>`; }).join('');
    const listUl = rows ? `<h3 class="rf-sum-h">과세기간별</h3><ol class="rf-rows">${rows}</ol>` : '';
    const otherHtml = other.length ? `<details class="vat-more"><summary>그 밖에 확인할 것 ${other.length}건(금액 없음)</summary><ul class="meta-list">${other.map(r => `<li><b>${esc(r.name)}</b> — ${esc(plainT(r))}<br><span class="note">${esc(plainTodoR(r))}</span></li>`).join('')}</ul></details>` : '';
    const missHtml = miss ? `<p class="callout warn rf-miss-l">⚠ 신고서를 올리지 않은 과세기간이 있습니다 — ${esc(miss.f.what.replace(/ — 이 기간들도.*$/, ''))}. 올리면 더 찾을 수 있습니다.</p>` : '';
    const uc = (b.uncov ?? []).filter(u => u.claim > 0 || u.tax > 0);
    const uncovHtml = uc.length ? `<p class="callout warn rf-uncov" id="rf-uncov">⚠ ${uc.map(u => `${esc(pName(u.k))} ${esc(u.kind)}신고서`).join(' · ')}를 올리지 않아, 그 신고기간 매입 ${fmt(uc.reduce((n, u) => n + u.n, 0))}건(그 가운데 공제 대상 세액 ${fmt(uc.reduce((n, u) => n + u.claim, 0))}원)은 금액에 넣지 않았습니다 — 그 신고가 공제받은 세액을 알아야 돌려받을 몫을 셀 수 있습니다. 홈택스 신고내역에서 그 신고서 PDF 를 받아 2에 놓으면 더해집니다.</p>` : '';
    const noDateHtml = b.noDate ? `<p class="note" id="rf-nodate">날짜를 읽지 못한 지출 ${fmt(b.noDate)}건은 과세기간을 정할 수 없어 금액에 넣지 않았습니다(원본에서 작성일자·지출일 칸을 확인해 다시 올리면 더해집니다).</p>` : '';
    const exHtml = ex.length ? `<p class="note">경정청구 기한(5년)이 지난 ${ex.length}개 과세기간(${ex.map(d => esc(d.name)).join(' · ')})은 돌려받을 수 없어 뺐습니다.</p>` : '';
    /* 매입세액을 모두 '② 사업과 직접 관련 없는 지출'로 불공제한 신고(2026-11-24 수성구청 실물) — '찾은 것이 없습니다'가 아니라 매입 목록을 올리라고 먼저 말한다 */
    const allU = b.filed.filter(f => (f.total ?? 0) > 0 && (f.nd2 ?? 0) >= (f.total ?? 0) * 0.9 && (f.salesSup ?? 0) > 0);
    const allUHtml = allU.length && !nR ? `<div class="callout warn rf-allu" id="rf-allu"><p><b>신고서 ${allU.length}개 과세기간 모두, 받은 세금계산서 부가세 ${fmt(allU.reduce((n, f) => n + (f.nd2 ?? 0), 0))}원을 '② 사업과 직접 관련 없는 지출'로 돌려받지 않았습니다.</b> 그런데 같은 신고서에 사용료 등 과세 매출을 신고했습니다 — 돈을 받는 시설(체육관·임대 등)에 쓴 공사·관리·운영비 부가세는 돌려받을 수 있고(부가가치세법 제38조), 행정과 같이 쓴 지출은 나눠 돌려받습니다(시행령 제81조).</p><p>얼마인지는 신고서 숫자로는 알 수 없습니다 — <b>같은 기간 매입 목록 엑셀</b>(e호조 지출 내역 또는 홈택스 전자세금계산서 매입 목록)을 2에 놓으면 시설별로 계산합니다.</p></div>` : '';
    const zero = sure === 0 && upto === 0 && candSum === 0 && !allUHtml && !audV ? `<div class="rf-zero"><p><b>찾은 것이 없습니다.</b> 이런 경우일 수 있습니다:</p><ol><li>지난 신고가 맞게 되어 있습니다.</li><li>신고서 숫자만으로는 보이지 않는 것 — 돈을 받는 시설(체육관·주차장·임대 등)에 쓴 비용을 공제하지 않은 경우는 <b>매입 목록 엑셀</b>을 올려야 찾습니다.</li><li>${ex.length && !rows ? '올린 신고서가 모두 경정청구 기한(5년)이 지났습니다.' : '올린 신고서가 일부 기간뿐입니다 — 5년치를 모두 올려 보세요.'}</li></ol></div>` : '';
    const sup = b.biz ? '' /* 세부사업 정하기는 '담당자가 할 일' 1번에 있다 — 같은 안내를 두 번 두지 않음(2026-12-03) */ : b.sup?.todo ? `<p class="note">매입 목록의 공급자 ${b.sup.todo}곳은 어느 시설 것인지 정하지 못해 아직 셈에 없습니다 — <a href="#rf-files" data-open-sec="rf-files">파일별로 보기·고치기</a>에서 정하세요.</p>` : '';
    const CASES = '<p class="note rf-dl-cases no-print">돌려받을 신고서마다 세무서에 낼 것 — 한 장 요약, 국세청 서식에 숫자를 다 채운 PDF(홈택스로 내면 따로 적을 것 없음), 이유·근거, 할 일: <button type="button" class="link-btn" id="rf-dl-cases">세무서 제출 묶음 받기</button></p><div id="rf-confirm" class="no-print"></div>';   /* 2026-11-24 — 강조 단추는 하나로 두고 글 줄 링크로 */
    /* 받는 길 하나(3차 UX, docs/design/vat-review-ux3-spec.md) — 강조 단추 「고친 신고서 받기」 = zip(국세청 서식 PDF·Word·과세기간별 엑셀·안내 + 참고/ 세무서 제출 묶음). 나머지 형식은 작은 글 줄로 */
    const dl0 = sure > 0 || upto > 0 || candSum > 0 ? `<details class="vat-more rf-qtr no-print" id="rf-qtr" open><summary><strong>분기별 돌려받을 금액 · 경정청구서와 제출 서류 받기</strong></summary><div id="rf-qtr-body"><p class="note">분기별 금액을 만드는 중… <button type="button" class="link-btn" id="rf-qtr-show">분기별 금액 보기</button></p></div></details>
      <div class="rf-dl actions no-print"><button type="button" class="btn secondary" id="rf-dl-get">모든 분기 한 파일로 받기(고친 신고서)</button></div>
      <p class="note rf-dl-alt no-print">국세청 서식 PDF·고칠 수 있는 Word·과세기간별 이유·근거 엑셀이 한 파일(zip)에 들어 있습니다. 따로 받기: <button type="button" class="link-btn" id="rf-dl-p">PDF만</button> · <button type="button" class="link-btn" id="rf-dl-w">Word만</button> · <button type="button" class="link-btn" id="rf-dl-x">엑셀만</button> · <button type="button" class="link-btn" id="rf-dl-cases">세무서 제출 묶음(전체)</button> · <button type="button" class="link-btn" id="rf-dl-submit">계산 자료 전체(엑셀+PDF)</button></p>
<div id="rf-confirm" class="no-print"></div>
      <details class="vat-more rf-dl-more no-print"><summary>다른 형식·홈택스에 넣는 법</summary><p class="note">돌려받는 신청은 홈택스 → 신고/납부 → 세금신고 → 부가가치세 → 경정청구 메뉴에서, 받은 파일의 「고친 신고서」 값을 칸마다 옮겨 적으면 됩니다.${sure > 0 ? ` 결재·서면 제출용 <button type="button" class="link-btn" id="rf-dl-form-pdf">경정청구서(국세청 서식) PDF 받기</button> · <button type="button" class="link-btn" id="rf-dl-form">보기·인쇄</button> · <button type="button" class="link-btn" id="rf-dl-reason">경정청구 사유서(근거 법령·붙임) PDF</button>` : ''}</p><div class="actions"><button type="button" class="btn secondary" id="rf-dl-xlsx">엑셀만</button><button type="button" class="btn secondary" id="rf-dl-pdf">PDF 만</button></div></details>` : '';
    const dl = dl0 || (b.filed.length ? `${CASES}` : '');   /* 신고서별 작업서는 금액이 없어도(2026-11-24) */
    function candRows(): (string | number)[][] { return [['과세기간', '업체(상호)', '사업자등록번호', '계약명', '종류', '계약일', '시설', '부가세 어림(이 기간 몫)', '이 기간 신고서 받은 부가세 합계(16)', '이 기간 신고서에 들어 있던 몫(면세사업 관련 불공제 중)', '이 기간 신고서에 없던 몫(사업자등록·번호 확인 뒤)', '확인할 것'], ...cands.flatMap(c => c.sups.flatMap(x => x.ctrs.map(t => [c.name, x.nm, x.no, t.nm, t.k, t.date, t.fac, t.est, c.recv, c.part5, c.reg, '① 사업자등록(등록 전 매입 불공제, 법 제39조 제1항 제8호) ② 세금계산서 받는 쪽 번호(고유번호면 수정세금계산서 기한) ③ 사용료 과세 매출 신고'])))]; }
    const candHtml = cands.length ? `<section class="rf-cand" id="rf-cand" aria-labelledby="rf-cand-h"><h3 id="rf-cand-h">매입 목록 없이 더 찾은 것 — 나라장터 계약으로(추정)</h3>
      <p class="note">돈을 받는 시설(체육관·주차장·임대 등)에 쓴 공사·용역·물품 계약의 부가세는 돌려받을 수 있는 돈입니다. 그런데 그 기간 신고서에서 <b>받은 부가세 합계</b>가 이 계약들의 부가세보다 적으면, 세금계산서 일부가 신고에서 빠졌을 수 있습니다. 매입 목록을 통째로 받을 필요 없이 <b>아래 업체만</b> 확인하면 됩니다. 계약 금액으로 짐작한 값이라 신청 금액이 아닙니다.</p>
      <div class="callout warn rf-cand-cond" id="rf-cand-cond"><p><b>돌려받으려면 세 가지가 맞아야 합니다</b></p><ol>
        <li><b>그 시설(사업장)이 그 기간에 사업자등록이 되어 있었나</b> — 등록 신청 전에 산 것의 부가세는 공제하지 않습니다(과세기간이 끝난 뒤 20일 안에 등록을 신청했으면 예외).${org.unit === 'entity' ? ' 사업자 단위 과세라면 그 시설이 종된 사업장으로 신고돼 있으면 됩니다.' : ''}</li>
        <li><b>세금계산서의 받는 쪽 번호가 그 사업자등록번호인가</b> — 고유번호로 받은 세금계산서는 받는 쪽이 달라 공제되지 않을 수 있고, 공급자가 번호를 고쳐 다시 발급(수정세금계산서)할 수 있는 것은 확정신고기한 다음 날부터 1년 안뿐이라 대부분 지났습니다.</li>
        <li><b>그 시설 사용료를 과세 매출로 신고해 왔나</b> — 아니면 사용료의 부가세와 가산세를 먼저 셉니다(위 '순으로 보면').</li></ol>
        <p class="note">그래서 「신고서에 들어 있던 몫」(번호가 맞게 받아 신고했지만 '면세사업 관련'·'사업과 직접 관련 없는 지출' 등으로 공제하지 않은 것)이 먼저이고, 「신고서에 없던 몫」은 위 두 가지가 확인된 뒤에만 셉니다. <span class="rf-k">근거</span> ${law([B('act', '제39조'), B('decree', '제70조'), B('decree', '제75조')])}</p></div>
      <ol class="rf-rows">${cands.map(c => `<li class="rf-row rf-cand-row" data-k="${esc(c.k)}"><div class="rf-row-h"><b>${esc(c.name)}</b> <span class="num">약 ${fmt(c.cand)}원</span></div>
        <p class="note">신고서의 받은 부가세 합계 ${fmt(c.recv)}원 · 과세 시설 계약의 부가세 약 ${fmt(c.est)}원</p>
        <ul class="rf-cand-tiers">${c.part5 ? `<li><span class="vbadge">신고서에 들어 있던 몫</span> 약 <b>${fmt(c.part5)}원</b> — 신고서가 ${c.nd2 && c.ex5 > c.nd2 ? `'면세사업 관련'·'사업과 직접 관련 없는 지출'로` : c.nd2 ? `'사업과 직접 관련 없는 지출'로` : `'면세사업 관련'으로`} 돌려받지 않은 ${fmt(c.ex5)}원 가운데 이 계약 몫일 수 있어요. 시설이 과세로 확인되면 돌려받습니다.</li>` : ''}${c.reg ? `<li><span class="vbadge warn">신고서에 없던 몫</span> 약 <b>${fmt(c.reg)}원</b> — 신고에 들어가지 않았을 수 있어요. 사업자등록 여부와 세금계산서의 받는 쪽 번호를 확인한 뒤에만 돌려받을 수 있습니다.</li>` : ''}</ul>
        ${c.sups.length > 3 ? `<p class="note">큰 업체 3곳만 확인해도 약 ${fmt(c.sups.slice(0, 3).reduce((n, x) => n + x.est, 0))}원(계약 몫의 ${Math.round(c.sups.slice(0, 3).reduce((n, x) => n + x.est, 0) / c.est * 100)}%)을 볼 수 있어요.</p>` : ''}<details class="rf-row-why"><summary>확인할 업체 ${c.sups.length}곳 · 왜 · 어떻게</summary><ul class="meta-list">${c.sups.slice(0, 12).map(x => `<li><b>${esc(x.nm)}</b>${x.no ? ` ${esc(x.no.replace(/^(\d{3})(\d{2})(\d{5})$/, '$1-$2-$3'))}` : ''} — 약 ${fmt(x.est)}원<br><span class="note">${x.ctrs.slice(0, 3).map(t => `${esc(t.nm)}(${esc(t.k)} · ${esc(t.date)}${t.fac ? ` · ${esc(t.fac)}` : ''})`).join(' / ')}${x.ctrs.length > 3 ? ` 외 ${x.ctrs.length - 3}건` : ''}</span></li>`).join('')}</ul>${c.sups.length > 12 ? `<p class="note">나머지 ${c.sups.length - 12}곳은 업체 목록 파일에 있습니다.</p>` : ''}
          <p><span class="rf-k">할 일</span> 홈택스 → 조회/발급 → 전자세금계산서 → 목록조회 → 매입에서 기간을 ${esc(c.name)}로 두고 '거래처 사업자등록번호'에 위 번호를 넣어 조회합니다. 나온 세금계산서 엑셀을 2에 놓으면 확정 금액으로 바뀝니다.</p>
          <p class="note"><span class="rf-k">이유</span> 돈을 받는 시설(과세사업)에 쓴 비용의 부가세는 돌려받습니다(공제). 세금계산서가 신고에 빠졌거나 '면세사업 관련'으로 처리됐다면 고쳐 신청할 수 있습니다.</p>
          <p class="note"><span class="rf-k">근거</span> ${law([B('act', '제38조'), B('act', '제39조'), B('basic', '제45조의2')])}</p></details></li>`).join('')}</ol>
      <div class="actions no-print"><button type="button" class="btn secondary" id="rf-cand-csv">확인할 업체 목록 받기(CSV)</button></div></section>` : '';
    /* 사용료 수입 ↔ 신고 과세표준 대조표(운영자 2026-12-08 — 평가 6): 과세기간마다 과세 시설 공급가액(실적 또는 세입예산 어림)과 신고한 과세 매출을 나란히 — 수입이 더 많은 기간은 세무서가 매출 누락으로 볼 수 있어 미리 본다. 새 계산 없음 */
    const SC = b.salesCmp ?? []; const salesHtml = SC.length ? `<details class="vat-more rf-sales-cmp" id="rf-sales-cmp"><summary>사용료 수입과 신고한 과세 매출 대조 — 과세기간 ${SC.length}개${SC.some(x => (x.diff ?? 0) > 0) ? ` · <b>수입이 신고보다 많은 기간 ${SC.filter(x => (x.diff ?? 0) > 0).length}개</b>` : ''}</summary>
      <div class="scroll-x" tabindex="0" role="region" aria-label="표 가로 스크롤"><table class="data-table vat-table" data-stack="off" id="rf-sales-tbl"><caption>과세 시설 수입(공급가액) ↔ 신고서 과세 매출 — 실적표는 사용료 수입 실적표의 그 해 실적 ÷ 2, 실적은 과세기간별로 넣은 값, 예산 어림은 2026 세입예산 ÷ 2 ÷ 1.1</caption><thead><tr><th scope="col">과세기간</th><th scope="col">과세 시설 수입(공급가액)</th><th scope="col">근거</th><th scope="col">신고한 과세 매출</th><th scope="col">명세 업종</th><th scope="col">차이(수입 − 신고)</th></tr></thead><tbody>${SC.map(x => `<tr class="${(x.diff ?? 0) > 0 ? 'rf-hot' : ''}"><th scope="row">${esc(pName(x.k))}</th><td>${fmt(x.exp)}</td><td class="note">${x.facs.slice(0, 3).map(f => `${esc(f.fac.replace(/\(.*?\)/g, '').trim())} ${fmt(f.exp)}(${f.src})`).join(' · ')}${x.facs.length > 3 ? ` 외 ${x.facs.length - 3}곳` : ''}</td><td>${x.filed === null ? '<span class="note">—</span>' : fmt(x.filed)}</td><td class="note">${x.base.slice(0, 3).map(bb => `${esc(bb.label)} ${fmt(bb.amt)}`).join(' · ') || '—'}</td><td>${x.diff === null ? (x.part ? '<span class="note">확정 신고 전</span>' : '—') : `<b>${x.diff > 0 ? '+' : ''}${fmt(x.diff)}</b>`}</td></tr>`).join('')}</tbody></table></div>
      <p class="note">수입이 신고보다 많은 기간은 그 시설 사용료가 과세 매출에 다 들어갔는지 세입 결산과 맞춰 보세요 — 세무서가 경정청구를 검토하며 함께 볼 수 있습니다. 어림은 예산 기준이라 「먼저 볼 곳」에서 과세기간별 실적을 넣으면 그 값으로 바뀝니다. 같은 표가 분기 서류 08 기관 보관용 엑셀(세무서에 내지 않음)의 「사용료 수입 대조」 시트에 있습니다.</p></details>` : '';
    const moreIn = netHtml + headCand + cells + missHtml + uncovHtml + noDateHtml + listUl + salesHtml + candHtml + otherHtml + exHtml;   /* 자세히 — 과세기간별 내용·후보·확인 문단은 접어 두고 같은 내용은 받는 파일에(3차 UX) */
    const more = moreIn.trim() ? `<details class="vat-more rf-sum-more" id="rf-sum-more"><summary>과세기간별로 보기 — 무엇을 왜 고치나${rows ? `(${ks.length}개)` : ''} · 금액 나눠 보기 · 확인할 것</summary>${moreIn}</details>` : '';
    el.innerHTML = head + audHtml + src + dl + '<div id="rf-mytodo"></div>' + allUHtml + zero + sup + more;
    document.dispatchEvent(new CustomEvent('vat-qtr-mount'));
    document.dispatchEvent(new CustomEvent('vat-cand', { detail: cands.length ? candRows() : [] }));   /* 신고서만 올린 묶음(vat_review)에 '추가분 합계표 밑자료'로 */
    $('rf-cand-csv')?.addEventListener('click', () => downloadText(`확인할_업체_목록_${org.org}_${today}.csv`.replace(/\s+/g, '_'), toCsv(candRows()), 'text/csv;charset=utf-8'));
    done3(sure > 0 ? `${fmt(sure)}원${audV > 0 ? ` + 감사 지적 유형 ${fmt(audV)}원` : ''}` : audV > 0 ? `감사 지적 유형 ${fmt(audV)}원` : upto > 0 ? `최대 ${fmt(upto)}원` : candSum > 0 ? `후보 약 ${fmt(candSum)}원` : '찾은 것 없음');
    const fire = (want: 'zip' | 'xlsx' | 'pdf') => { const id = { zip: 'rv-zip', xlsx: 'rv-xlsx', pdf: 'rv-pdf' }[want]; const z = $(id); if (z) z.click(); else document.dispatchEvent(new CustomEvent('vat-filed-bundle', { detail: { want } })); };
    $('rf-dl-submit')?.addEventListener('click', () => fire('zip')); $('rf-dl-xlsx')?.addEventListener('click', () => fire('xlsx')); $('rf-dl-pdf')?.addEventListener('click', () => fire('pdf'));
    el.querySelectorAll<HTMLAnchorElement>('[data-open-dg]').forEach(a => a.addEventListener('click', () => { const rv = $('rf-reviewer') as HTMLDetailsElement | null; if (rv) rv.open = true; const dd = $('rf-detail') as HTMLDetailsElement | null; if (dd) dd.open = true; const d = document.getElementById(`rf-dg-${a.dataset.openDg}`) as HTMLDetailsElement | null; if (d) d.open = true; }));
    el.querySelectorAll<HTMLAnchorElement>('[data-open-sec]').forEach(a => a.addEventListener('click', () => { const rv = $('rf-reviewer') as HTMLDetailsElement | null; if (rv) rv.open = true; const d = $(a.dataset.openSec!) as HTMLDetailsElement | null; if (d) d.open = true; let p = d?.parentElement?.closest('details') ?? null; while (p) { p.open = true; p = p.parentElement?.closest('details') ?? null; } }));
  }
  /* 담당자가 할 일(운영자 2026-12-03 '수성구 담당자가 해야할 일이 나오도록해') — 결과 바로 아래, 지금 상태에서 남은 일을 순서대로. 새 계산 없음: 이미 있는 값(세부사업 지정·확인 질문·
     세무서에 내기 전 확인·면적/과세기간 수입 칸·빠진 신고서·신청 기한)을 세어 바로가기를 단다 */
  let confState: { done: number; total: number } | null = null;
  document.addEventListener('vat-conf', e => { confState = (e as CustomEvent<{ done: number; total: number }>).detail; mytodo(last); });
  function mytodo(b: Built | null) {
    const el = $('rf-mytodo'); if (!el || !org || !b || !((b.filed.length) + (b.rows ?? 0))) { if (el) el.innerHTML = ''; return; }
    const who = org.org.replace(/^대구광역시\s*/, '') || '대구시';
    type It = { done: boolean; t: string; d?: string; go?: string; id?: string; list?: string[] /* 이미 esc 한 HTML 줄 */ };
    const L: It[] = []; const nF = b.filed.length, nR = b.rows ?? 0; const diags = b.diags ?? [];
    const miss = diags.find(d => d.findings.some(f => f.key === 'nofile')); const uc = (b.uncov ?? []).filter(u => u.n > 0);
    L.push(miss || uc.length ? { done: false, t: '빠진 신고서 올리기', d: [miss ? '신고서를 올리지 않은 과세기간이 있습니다' : '', uc.length ? `${uc.map(u => `${pName(u.k)} ${u.kind}신고서`).join(' · ')}가 없어 그 기간 매입 ${fmt(uc.reduce((n, u) => n + u.n, 0))}건을 세지 못했습니다` : ''].filter(Boolean).join(' — ') + ' — 홈택스 신고내역에서 PDF 로 받아 2에 놓습니다', go: 'rf-go2' } : { done: true, t: `지난 신고서 올리기 — ${nF}개 과세기간` });
    L.push(nR ? { done: true, t: `지출 내역 올리기 — 매입 ${fmt(nR)}건` } : { done: false, t: '지출 내역 올리기(더 찾을 때)', d: 'e호조 매입세금계산서 내역(회계 부서가 e호조 사업단에 요청해 받는 파일)을 2에 놓으면, 신고서 숫자만으로는 안 보이던 시설 지출을 찾습니다', go: 'rf-go2' });
    /* 할 일을 세액 상위 50개로 압축하고 기대 증가 금액(상한)을 함께(운영자 2026-12-08 — 평가 2) */
    const topTxt = (top: TopN | undefined, unit: string) => top?.n ? ` 세액 큰 ${fmt(top.n)}${unit}(세액 ${fmt(top.tax)}원)만 정하면 미정 세액의 ${Math.round(top.all ? top.tax / top.all * 100 : 0)}%가 정해집니다 — 모두 과세 시설 지출이라면 돌려받을 돈이 최대 ${fmt(top.open)}원까지 늘어날 수 있습니다(경정청구 기간 몫, 상한).` : '';
    const infoL: string[] = [];   /* 할 일이 아니라 알아 둘 것으로 내려간 항목(2026-12-08 운영자 '확인해야 할 일 없애') */
    const stake = stakeOf(b); const hasList = nR > 0; const money = (id: string) => { const s = stake.get(id); return s ? (hasList ? s.tax : s.est) : 0; };
    const pend = org.facilities.filter(f => f.track !== false && money(f.id) > 0 && ((f.pmode && !Object.values(f.psplit ?? {}).some(v => v.tax + v.ex > 0)) || (f.share === 0 && !f.answers?.area && !f.confirmed?.area)));
    const sn = (n: string) => n.replace(/\(.*?\)/g, '').trim();
    const pendNote = pend.map(f => `${sn(f.name)}: ${f.pmode ? `과세기간별 ${f.plabel?.tax ?? '과세 수입'}·${f.plabel?.ex ?? '면세 수입'} 공급가액 자료가 없어` : '과세로 쓰는 면적 자료가 없어'} 이 시설 매입세액은 넣지 않았습니다`);   /* 담당자 할 일이 아니라 알아 둘 것(운영자 2026-12-08 '확인해야 할 일 없애') */
    /* 건물 건립공사의 토목 시트를 공종별(국세청 회신·집행기준 39-80-1)로 가르고 토공사 소제목까지 읽는 규칙(2026-12-07)보다 먼저 올린 공사 내역서 — 저장분은 옛 규칙이라 다시 올려야 함 */
    const WA = worksAll(); const stale = org.facilities.filter(f => worksStale(f, WA[f.name]));
    if (stale.length) L.push({ done: false, t: `공사 내역서 다시 올리기 — ${stale.map(f => sn(f.name)).join(' · ')}`, d: '2026-12-07부터 건물 건립공사의 토목 시트는 국세청 회신(부가22601-1375·부가46015-240·부가46015-65)과 집행기준 39-80-1 기준으로 공종별로 가릅니다 — 지하층 터파기·흙막이 가시설·영구배수와 우수·오수·구내 포장 같은 구축물은 건물 비율로 공제 몫에, 흙깎기·흙쌓기·부지 정지와 옛 건물 철거는 토지 관련(시행령 제80조)으로 뺍니다. 토공사 한 줄에 섞인 소제목(흙깎기·건물지하층 토공·흙운반)도 읽습니다. 앞서 올린 내역서는 옛 규칙으로 나뉘어 있습니다 — 원본이 이 브라우저에 남아 있으면 화면을 열 때 자동으로 다시 나누고, 이 할 일이 남아 있으면 원본이 없는 것이니 같은 준공내역서를 「파일 올리기」에 다시 놓으면 새 규칙으로 다시 나눕니다 — 다시 올리기 전까지는 옛 공제 몫 그대로입니다', go: 'rf-all-file' });
    /* 홈택스 목록에만 있는 세금계산서(지출 자료에 같은 건 없음)가 공급자 지정으로 청구에 들어가 있으면 — 2026-12-07 수성구 6월·12월 목록 실자료: 세액의 절반쯤은 지출 자료에 없었음(다른 회계·공동수급·요금 등 사유 확인 필요) */
    if (b?.noinv && $('rf-dl-get')) infoL.push(`합계표에 세금계산서가 없거나 적은 업체 지출 — ${fmt(b.noinv.n)}건 세액 ${fmt(b.noinv.tax)}원(공제 몫 ${fmt(b.noinv.claim)}원은 지금 금액에 넣지 않음)`);
    if (b?.sumPlus && $('rf-dl-get')) infoL.push(`합계표에만 있는 원도급사 세금계산서 몫을 넣었음 — ${fmt(b.sumPlus.n)}건(업체·과세기간) 세액 ${fmt(b.sumPlus.tax)}원(공제 몫 ${fmt(b.sumPlus.claim)}원, 지금 금액에 들어 있음)`);
    if (b?.bare && $('rf-dl-get')) infoL.push(`지출 자료에 없는 홈택스 세금계산서 확인 — ${fmt(b.bare.n)}건 세액 ${fmt(b.bare.tax)}원(공제 몫 ${fmt(b.bare.claim)}원${b.bare.heldClaim > 0 ? ` 가운데 ${fmt(b.bare.heldClaim)}원은 합계표 없는 과세기간이라 「확인 뒤 더 청구」로 둠` : ' — 합계표 있는 과세기간이라 세금계산서 기준으로 청구에 들어 있음'})`);
    const gp = (D.govs ?? []).find(g => g.name === org.org); const docs = gp?.docs ?? [];   /* 받아 둘 자료(govs.yml docs) — 받을 곳·자료·쓰는 곳 */
    /* 받아 둘 자료는 신청 뒤 '세무서가 증빙을 요구하면' 항목으로(운영자 2026-12-07 '일단 신청하고 세무서에서 증빙자료 가져오라고 하면 그때 요구하는 자료를 주는게 좋을것 같아') */
    /* 공급받는자 번호 확인 — 당초 신고에 없던 세금계산서를 더하는 분기만(그 밖의 분기는 당초 신고 (10) 안에서 (17)→(18)이라 확인할 필요 없음). 운영자 2026-12-03 */
    const chk = gp?.sreg_checked ?? {}; const acAll = b.addChk ?? []; const acOk = acAll.filter(a => chk[a.k]); const ac = acAll.filter(a => !chk[a.k]);   /* 기관이 이미 확인해 준 분기(govs.yml sreg_checked)는 끝난 일로 */
    if (ac.length && $('rf-dl-get')) infoL.push(`당초 신고에 없던 세금계산서를 더하는 분기(${ac.map(a => a.label.split(' — ')[0]).join(' · ')} — 추가분 ${fmt(ac.reduce((n, a) => n + a.add, 0))}원)는 그 세금계산서가 사업자등록번호${org.reg_no ? `(${org.reg_no})` : ''}로 발급된 것만 공제됩니다 — 업체 목록은 분기 서류 04 파일`);
    const hasAmt = !!$('rf-dl-get'); if (hasAmt) L.push({ done: false, t: '고친 신고서 받기', d: '국세청 서식 PDF·고칠 수 있는 Word·과세기간별 이유·근거 엑셀이 한 파일(zip)로. 세무서에 낼 서류를 분기(신고서)마다 따로 받으려면 그 아래 「분기(신고서)별 서류 받기」', go: 'rf-dl-get' });
    const due = diags.filter(d => d.days >= 0 && (d.gain > 0 || d.state === 'claim')).sort((a, c) => a.days - c.days)[0];
    const dues = diags.filter(d => d.days >= 0 && (d.gain > 0 || d.state === 'claim')).sort((a, c) => a.days - c.days);   /* 과세기간별 신청 기한(국세기본법 제45조의2 — 확정신고기한 + 5년) */
    L.push({ done: false, t: `홈택스에서 돌려받는 신청 내기${due ? ` — 가장 급한 기한 ${due.claim}` : ''}`, d: `돌려받는 신청은 홈택스 → 신고/납부 → 세금신고 → 부가가치세 → 경정청구 메뉴${due ? ` · 가장 급한 기한 ${due.name} ${due.claim}(D-${due.days})` : ''} — 사전 상담 없이 바로 냅니다. 신고서마다 한 건씩 내고, 분기 폴더의 01 PDF(경정청구서·고친 칸·명세서·사유서)와 「첨부_준공내역서」 폴더의 준공(공사)내역서(공종을 나눈 근거 — 공사 내역서를 올린 시설이 든 분기만)를 붙입니다. 그 밖의 근거 엑셀·증빙은 세무서가 요구할 때 냅니다. 예정신고분 기한도 그 기의 확정신고기한부터 5년입니다`, list: dues.length > 1 ? dues.map(d => `${esc(d.name)} — 기한 <b>${esc(d.claim)}</b> (D-${fmt(d.days)})`) : undefined });
    /* 확정신고가 아직인 과세기간의 예정 몫(2026-12-13 운영자 '넣어' — 2026년 3분기 몫을 2027년 1월 확정신고에): 경정청구가 아니라 그 확정신고서 (13) 예정신고 누락분(법 제49조 제1항) */
    for (const x of b.nextFin ?? []) L.push(x.noRows ? { done: false, t: `${x.label.split(' — ')[0]}(${x.months}) 지출 올리기 — ${x.finDue}까지 내는 확정신고에 넣을 몫`, d: `${pName(x.k)} 예정신고서는 올렸지만 ${x.months} 지출 내역이 없어 이 몫을 세지 못했습니다. e호조 지출 내역(${x.months}, 있으면 10~12월까지)을 2에 놓으면 시설별 몫을 셉니다 — 확정신고기한(${x.finDue})이 아직이라 경정청구가 아니라 그 확정신고서의 (13) 예정신고 누락분(매입) 칸에 넣어 공제받습니다(부가가치세법 제49조 제1항). 10~12월 매입도 같은 기준(시설별 과세 몫)으로 넣습니다`, go: 'rf-go2' } : { done: false, t: `${x.label.split(' — ')[0]} 몫 ${fmt(x.gain)}원 — ${x.finDue}까지 내는 확정신고에 넣기`, d: `${pName(x.k)}는 확정신고기한(${x.finDue})이 아직이라 이 몫은 경정청구하지 않습니다(분기 서류 폴더도 없고 위 금액에도 넣지 않았습니다). 그 확정신고서의 (13) 예정신고 누락분(매입) 칸에 넣어 공제받고(부가가치세법 제49조 제1항), 10~12월 매입도 같은 기준(시설별 과세 몫)으로 넣습니다. 확정신고에 넣지 못했으면 기한 뒤 경정청구로 받습니다(기한 ${x.cdue}, 국세청 서면법규과-385)`,
      list: x.facs.slice(0, 10).map(f => `<b>${esc(sn(f.fac))}</b> — ${fmt(f.claim)}원${f.n ? `(세금계산서 ${fmt(f.n)}건)` : ''}`).concat(x.facs.length > 10 ? [`외 ${x.facs.length - 10}곳`] : []) });
    /* 조성공사 옹벽·석축 — 부지 경계인지 건물·시설을 받치는지 도면으로 아직 모르는 것(예시 설정 confirmed.wall === false)은 이번 청구에서 빼 두었다. 구청이 도면·공유재산대장으로 확인하면 더 청구(2026-12-10 운영자 '그렇게 해') */
    const wallF = org.facilities.filter(f => f.confirmed?.wall === false && (WA[f.name]?.sums.wall ?? 0) > 0);
    if (wallF.length && (b.claim?.wall ?? 0) > 0) L.push({ done: false, t: `옹벽 도면 확인하고 더 청구 — ${wallF.map(f => sn(f.name)).join(' · ')}`, d: `이 조성공사들의 옹벽·석축은 이번 청구에 넣지 않았습니다 — 부지를 깎고 쌓은 경계를 받치는 옹벽이면 토지 가치(불공제, 심사부가2013-0213·부가가치세과-437), 건물·구장을 받치거나 시설과 붙은 구축물이면 면적 비율로 공제(조심2014부3273, 집행기준 39-80-1)라 사실로 갈립니다. 아래 두 가지를 구청에서 확인하면 약 ${fmt(b.claim!.wall!)}원을 더 청구합니다(확인 뒤 청구에 들어 있음)`,
      list: [...wallF.map(f => `<b>${esc(sn(f.name))}</b> — 옹벽·석축 공사비 ${fmt(Math.round(WA[f.name]!.sums.wall))}원(공사 내역서 공종)`), '<b>사업 부서</b> — 준공도면(배치도·단면도): 옹벽이 건물·구장·시설을 받치는지, 부지 경계(흙깎기·흙쌓기 면)만 받치는지<br><span class="note">시설을 받치면 구축물(공제), 부지 경계면 토지 조성 쪽</span>', '<b>재산 관리 부서</b> — 공유재산대장: 옹벽을 구축물로 따로 올려 감가상각하는지<br><span class="note">구축물로 따로 관리하면 토지와 구분되는 자산이라는 근거</span>'] });
    /* 세무서가 증빙(보완)을 요구하면 그때 — 분기 폴더 07 증빙 압축파일·06 엑셀 + 받아 둘 자료(govs.yml docs) + 계약서·준공검사조서(운영자 2026-12-07 '일단 신청하고 세무서에서 증빙자료 가져오라고 하면 그때') */
    L.push({ done: false, t: '세무서가 증빙을 요구하면 그때 내기', d: '신청은 지금 서류로 먼저 냅니다. 세무서가 사유 증명자료나 시설 자료를 더 요구하면(처리기간 2개월 안의 보완 요청) 그 분기 폴더의 07 증빙 압축파일(법령 조문·국세청 회신·판례·건축물대장·공사 내역서·나라장터 계약 목록)과 06 엑셀을 보내고, 아래 자료는 그때 받아 냅니다 — 금액이 늘어나는 자료는 받으면 다시 계산해 반영합니다',
      list: [...docs.map(x => `<b>${esc(x.dept)}</b> — ${esc(x.what)}<br><span class="note">${esc(x.use)}</span>`), ...(docs.some(x => /계약서|검사조서/.test(x.what)) ? [] : ['<b>각 사업 부서</b> — 그 시설 공사·용역의 계약서·준공(기성)검사조서<br><span class="note">세무서가 시설 귀속을 물을 때</span>']),
        ...(b?.sumPlus ? ['<b>계약 부서</b> — 하도급 직불 서류: 원도급 계약서, 하도급대금 직접지급 합의서·통보서, 기성·준공검사조서, 하수급인 지급 내역의 합이 원도급 기성과 맞는 대조표<br><span class="note">원도급사 세금계산서 금액이 그 업체에 지급한 돈보다 큰 까닭(합계표 보완 몫)을 세무서가 물을 때</span>'] : [])] });
    /* 면세로 고쳐 매출세액을 돌려받는 시설(예시 설정 law.sales.ks — 그 시설 사용료를 과세로 신고한 과세기간) */
    for (const f of org.facilities) { const law = facLaw(D, org, f); const ks = law?.sales?.ks ?? []; if (!law?.sales || !ks.length) continue;
      const ex = (f.plabel?.ex ?? law.sales.basis).replace(/\(.*?\)/g, '').trim(); const est = salesEst(law.sales, ks.length);
      const pre = ks.filter(k => k.endsWith('P')).map(k => k.slice(0, -1)), full = ks.filter(k => !k.endsWith('P'));   /* 'YYYY-HP' = 예정신고분만(확정신고에 다시 넣지 않는 금액 — 법 제49조 제1항 단서) */
      infoL.push(`${sn(f.name)} ${ex}는 면세로 보아 그동안 낸 사용료 매출세액을 돌려받는 길(${[...full.map(pName), ...pre.map(k => `${pName(k)} 예정분`)].join('·')} — ${est.head}: ${est.body})이 따로 있습니다 — 이번 매입세액 청구와 별도이고 지금 금액에 넣지 않았습니다`); }   /* 운영자 2026-12-08 '20억 받는 것만 확실히 해' — 할 일이 아니라 알아 둘 것 */
    /* 감사 지적 유형(면세 용역에 붙은 부가세 등)은 1의 「감사 지적」 상자에만 — 할 일에 두지 않음(운영자 2026-12-08 '이 것은 대부분 필요 없는 거야. 20억 받는 것만 확실히 해') */
    L.push({ done: false, t: '돌려받으면 바로 세입 처리', d: '세입세출외현금으로 남겨 두지 않습니다(2025 대구광역시 정부합동감사 지적) — 보조사업 지출에서 돌려받은 몫은 보조금 정산에 넣습니다' });
    /* 운영자 2026-12-24 '예산 절감 관련 인센티브 제도 소개도 카톡으로 작성해줘' → '앱도 고쳐' — 지방재정법 제48조·시행령 제51조 제3항(국가법령정보센터 원문 확인) */
    L.push({ done: false, t: '세입에 들어오면 예산성과금 심사 신청', d: '돌려받은 세액은 수입증대라 예산성과금 심사위원회(위원장 부단체장)에 성과금 지급 심사를 신청할 수 있습니다(지방재정법 제48조, 시행령 제54조) — 수입증대액의 10% 범위, 1인당 2천만 원까지(시행령 제51조 제3항). 환급 결정 통지서·세입 처리 내역·신고서 대비 비교 엑셀을 붙입니다' });
    const todoL = L.filter(x => !x.done), doneL = L.filter(x => x.done);
    /* 알아 둘 것 — 청구하지 않는 몫·세무서가 볼 수 있는 위험(묶음 00·12 와 같은 어림)·법 설명이 있는 시설 */
    const warn: string[] = [...infoL.map(esc), ...pendNote.map(esc)]; const risk = b.claim?.risk ?? [];
    if (b.claim?.g3) warn.push(`청구하지 않는 몫 ${fmt(b.claim.g3)}원 — 그 과세기간 사용료를 과세 매출로 신고하지 않은 시설의 매입세액은 이번 청구에서 뺐습니다(매출을 함께 고쳐 더 내는 길은 이 사이트에서 권하지 않음)`);
    for (const r of risk) warn.push(`${esc(r.fac)} ${pName(r.first)}${r.first !== r.last ? ` ~ ${pName(r.last)}` : ''} 사용료 매출 미신고 — 세무서가 경정청구를 검토하며 함께 볼 수 있습니다: 매출세액 약 ${fmt(r.sales)}원 + 과소신고·납부지연 가산세 약 ${fmt(r.pen)}원(연 수입 ${fmt(r.rev)}원 기준 어림)${b.claim?.now ? ` — 이번 청구 ${fmt(b.claim.now)}원보다 ${r.sales + r.pen < b.claim.now ? '작아 전체로는 돌려받는 쪽' : '클 수 있어 내기 전에 세입 결산과 맞춰 보기'}` : ''}`);
    const flM = auditFiled(b); const flHit = (gp?.audit ?? []).filter(c => flM.get(c.id)?.hit); if (flHit.length) warn.push(`올린 신고서가 다른 지자체 감사 지적과 같은 모양인 것 ${flHit.length}가지: ${flHit.map(c => esc(c.title)).join(' · ')} — 1의 「감사 지적」에서 과세기간과 할 일을 봅니다`);
    const auN = (gp?.audit ?? []).filter(c => c.n > 0 && !flM.get(c.id)?.hit); if (auN.length) warn.push(`다른 지자체가 감사에서 지적받은 부가가치세와 같은 종류의 사업이 ${auN.length}가지 있습니다: ${auN.map(c => esc(c.title)).join(' · ')} — 1의 「감사 지적」에서 사업 이름·사례를 보고 점검합니다(있다는 것만으로 잘못은 아님)`);
    const lawF = org.facilities.filter(f => facLaw(D, org, f)); if (lawF.length) warn.push(`법 설명을 붙인 시설: ${lawF.map(f => esc(sn(f.name))).join(' · ')} — 세무서가 과세·면세를 다르게 볼 수 있는 곳이라 「먼저 볼 곳」의 「법 규정·국세청 회신」을 읽고 사전 상담 때 묻습니다(경정청구 심사에서 거부되면 그 몫만 빠지지만, 환급을 받은 뒤 조사에서 뒤집히면 받은 세액에 납부지연가산세가 붙습니다 — 국세기본법 제47조의4)`);
    /* 다음 신고부터 — 지난 신고서가 매입세액을 모두 ② 업무무관으로 불공제했으면(실제 신고서 2026-12-03 수성구) */
    const allu = b.filed.some(x => (x.nd2 ?? 0) > 0 && (x.total ?? 0) > 0 && (x.nd2 ?? 0) >= 0.9 * (x.total ?? 0)); const next: string[] = [];
    if (allu) { next.push('과세로 신고하는 시설(체육시설·임대 등)의 공사·관리·운영비 매입세액은 \'② 사업과 직접 관련 없는 지출\'이 아니라 공제받는 매입세액 (18)로 신고합니다(부가가치세법 제38조)', '고유사무 지출의 불공제 사유는 \'⑤ 면세사업등 관련\'입니다(부가가치세법 제39조 제1항 제7호)'); }
    if (org.facilities.some(f => typeof f.share === 'number' && f.share > 0 && f.share < 1 && (f.works || f.confirmed?.area))) next.push('예정사용면적 비율로 공제한 신축 건물은 사용면적이 확정되는 과세기간 확정신고 때 정산하고(시행령 제82조), 그 뒤 면세 사용면적 비율이 취득(또는 마지막 재계산) 과세기간보다 5%p 이상 달라지면 재계산합니다(부가가치세법 제41조·시행령 제83조)');
    for (const f of org.facilities) { const law = facLaw(D, org, f); if (!law?.sales?.ks?.length) continue; const exn = `${sn(f.name)} ${(f.plabel?.ex ?? law.sales.basis).replace(/\(.*?\)/g, '').trim()}`; const c = exn.charCodeAt(exn.length - 1); next.push(`${esc(exn)}${c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '은' : '는'} 면세 수입금액으로 신고합니다`); }
    const go = (x: It) => x.go ? ` <a href="#${x.go}" class="link-btn rf-mt-go" data-mt-go="${x.go}">바로 가기</a>` : '';
    el.innerHTML = `<section class="rf-mytodo" aria-labelledby="rf-mytodo-h"><h3 id="rf-mytodo-h">${esc(who)} 담당자가 할 일 <span class="meta">남은 일 ${todoL.length}개 · 위에서부터 차례로</span></h3>
      ${doneL.length ? `<p class="note rf-mt-done">✓ 끝난 일: ${doneL.map(x => esc(x.t)).join(' · ')}</p>` : ''}
      <ol class="rf-mytodo-l">${todoL.map((x, i) => { const ul = x.list?.length ? `<ul class="meta-list">${x.list.map(t => `<li>${t}</li>`).join('')}</ul>` : '';
        return `<li${x.id ? ` id="${x.id}"` : ''}${i === 0 ? ' class="now"' : ''}><b>${esc(x.t)}</b>${go(x)}${x.d || ul ? (i === 0 ? `<br><span class="note">${esc(x.d ?? '')}</span>${ul}` : `<details class="rf-mt-why"><summary>${x.list?.length && !x.go ? '자세히' : '어떻게'}</summary>${x.d ? `<p class="note">${esc(x.d)}</p>` : ''}${ul}</details>`) : ''}</li>`; }).join('')}</ol>
      ${warn.length ? `<details class="vat-more rf-mt-warn" id="rf-mt-warn"><summary><b>알아 둘 것</b> ${warn.length}가지</summary><ul class="meta-list">${warn.map(t => `<li>${t}</li>`).join('')}</ul></details>` : ''}
      ${next.length ? `<details class="vat-more rf-mt-next" id="rf-mt-next"><summary><b>다음 신고부터</b> — 같은 일이 되풀이되지 않게</summary><ul class="meta-list">${next.map(t => `<li>${t}</li>`).join('')}</ul></details>` : ''}</section>`;
    el.querySelectorAll<HTMLAnchorElement>('[data-mt-go]').forEach(a => a.addEventListener('click', ev => { const id = a.dataset.mtGo!;
      if (id === 'rf-dl-get') { ev.preventDefault(); ($('rf-dl-get') as HTMLButtonElement | null)?.click(); return; }
      if (id === 'rv-biz-box') { const d = $('rf-files') as HTMLDetailsElement | null; if (d) d.open = true; }
      const t = $(id); if (t instanceof HTMLDetailsElement) t.open = true; let p = t?.parentElement?.closest('details') ?? null; while (p) { p.open = true; p = p.parentElement?.closest('details') ?? null; } }));
  }
  function draw() { const b = last; summary(b); band(b); calc(b); step1(); ask(b); need(b); step2(b); step3(b); diag(b); todo(b); mytodo(b); }
  document.addEventListener('vat-rv-built', e => { last = (e as CustomEvent<Built>).detail; draw(); });
  /* 공급자에게 반환 요청 서류 받기(vat_return.ts — 공문 Word·명세 엑셀·근거·절차 zip) */
  document.addEventListener('click', ev => { const t = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-ret]'); if (!t || !org) return; const id = t.dataset.ret!; const x = last?.audx?.[id]; const c = (D.govs ?? []).find(g => g.name === org.org)?.audit?.find(q => q.id === id); if (!c) return;
    /* 지출을 올리기 전이면 나라장터 계약을 건으로(계약금액 ÷ 11 어림) — 2026-12-06 운영자 '사이트에서 담당공무원이 다운 받을 수 있게' */
    const est = !x?.ret?.length; const rows: RetRow[] = est ? (c.ctrl ?? []).map(r => { const tax = Math.floor(r.amt / 11); return { d: r.date, sup: r.corp, sreg: r.reg, biz: r.nm, desc: '나라장터 계약(계약금액 기준 어림)', amt: r.amt - tax, tax, ev: '계약', part: r.part, sure: r.sure }; }) : x!.ret!;
    if (!rows.length) return;
    t.disabled = true; const lab = t.textContent; t.textContent = '만드는 중…';
    void import('./vat_return').then(async M => { const z = await M.returnZip(org.org, { id: c.id, title: c.title, basis: c.basis, route: c.rows?.route, note: c.rows?.note, cases: c.cases, est, mode: c.rows?.mode }, rows, today); const a = document.createElement('a'); a.href = URL.createObjectURL(z.blob); a.download = z.name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); })
      .catch(e => { console.error(e); alert('서류를 만들지 못했습니다.'); }).finally(() => { t.disabled = false; t.textContent = lab; }); });
  void contractsCtx(D, org).then(c => { ctx = c; draw(); });
  draw();
  /* '다른 방법' 펼침 안 탭 / 자세히 보기로 가는 링크 */
  document.querySelectorAll<HTMLAnchorElement>('a[href="#rf-more"]').forEach(a => a.addEventListener('click', () => { const d = $('rf-more') as HTMLDetailsElement | null; if (d) d.open = true; }));
}
