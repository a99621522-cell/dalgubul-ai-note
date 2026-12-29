/** 지자체 맞춤 '먼저 볼 곳'(운영자 지시 2026-11-08 '수성구만 별도의 사이트로 구현해봐' — docs/prompts/vat_suseong_officer.md 2~4단계).
 *  data/vat/govs.yml 의 focus(시설 묶음: 이름 정규식·왜·할 일·area)와 exclude_note 로 그린다 — 코드에 지자체 이름이 없다.
 *  금액은 이미 있는 값만 모은다: 매입 목록을 올렸으면 시설별 세액(facTax), 아니면 경정청구가 되는 과세기간의 나라장터 계약 세액 어림(참고).
 *  area 묶음은 '전체 면적 / 과세로 쓰는 면적' 두 칸으로 시설 과세 몫(share)을 정한다(시행령 제81조 제4항) — 새 판정 규칙 없음, share 는 질문 엔진이 쓰는 그 값.
 *  판정은 참고이며 기관의 판단이 아니다. */
import { esc, fmt, setOrg, ymd, facilityStatus, STATUS_LABEL_SHORT, govUnit, claimPeriod, rulingsHtml, type Data, type Org, type OrgFacility, type FacLaw } from './vat_rules';

type Focus = NonNullable<NonNullable<Data['govs']>[number]['focus']>[number];
export type Stake = Map<string, { tax: number; est: number }>;

const rx = (s: string) => { try { return new RegExp(s); } catch { return null; } };
/** 과세 몫 표시 — 면적으로 정함 / 답함 / 조사 기본값(추정) / 없음 */
function shareLabel(D: Data, f: OrgFacility, U = '기관'): string {
  if (f.pmode) { const n = Object.values(f.psplit ?? {}).filter(v => v.tax + v.ex > 0).length; return `과세 몫 — 과세기간마다 그 기간 과세·면세 공급가액 비율(시행령 제81조 제1항) <span class="vbadge${n ? ' ok' : ''}">${n ? `${n}개 기간 입력` : '입력 전 — 청구하지 않음'}</span>`; }
  if (f.confirmed?.area && typeof f.share === 'number' && !f.answers?.area) {
    /* 기관이 확인해 준 면적('[날짜 구 확인]'·'[날짜 군 확인]')과 공개 자료(건축물대장·누리집·설계 면적)로 세션이 정한 면적을 가른다(운영자 2026-12-01 '자료 요구하지 말고') */
    const note = f.note ?? ''; const pct = Math.round(f.share * 1000) / 10;
    const m = /\[[^\]]*(?:구|군|시|기관) 확인\]\s*([^—]+?)(?:\s*—|$)/.exec(note);
    if (m) return `과세 몫 ${pct}% <span class="vbadge ok">${esc(U)} 확인</span> — ${esc(m[1].trim().slice(0, 90))}`;
    return `과세 몫 ${pct}% <span class="vbadge ok">공개 자료로 정함</span> — 건축물대장·관리기관 누리집·설계 면적${/적게 잡/.test(note) ? ', 공개 자료로 셀 수 있는 만큼만(적게 잡음)' : ''}`;
  }
  const a = f.answers?.area; if (a) return `과세 몫 ${Math.round((f.share ?? 0) * 1000) / 10}% — ${esc(a.label)}`;
  if (f.share === 0 && !Object.values(f.answers ?? {}).some(x => !x.auto)) return `과세 몫 — 과세로 쓰는 면적 비율(시행령 제81조 제4항) <span class="vbadge">면적 넣기 전 — 청구하지 않음</span>`;   /* 공개 자료로 면적을 셀 수 없는 시설은 어림 비율을 두지 않는다(운영자 2026-12-02 '퍼센트는 무슨 근거야?') */
  if (typeof f.share !== 'number') { const st = facilityStatus(D, f); return st === 'exempt' ? '면세·행정 — 공제하지 않음(나눌 필요 없음)' : st === 'taxable' ? '전액 과세 — 나눌 필요 없음' : '과세 몫 — 시설 전체를 한 성격으로 봄'; }
  const man = Object.values(f.answers ?? {}).some(x => !x.auto); const pct = Math.round(f.share * 1000) / 10;
  return man ? `과세 몫 ${pct}%(확인 질문 답)` : `과세 몫 ${pct}% <b class="rf-guess">추정</b> — 조사로 정한 기본값, 면적을 넣으면 바뀝니다`;
}

type Recalc = Record<string, { k: string; adj: number; s0: number; s1: number; n: number; desc: string }[]>;
export type FacInfo = Record<string, { n: number; tax: number; claim: number; ks: string[] }>;
export type LawExt = { fac?: FacInfo; filed?: { k: string; nd2?: number | null; total?: number | null }[] };
/** 예시 설정의 시설 법 설명(law) — 기관 이름·시설 이름으로 찾는다 */
export function facLaw(D: Data, org: Org, f: OrgFacility): FacLaw | undefined { return (D.presets ?? []).find(p => p.org === org.org)?.facilities.find(x => x.name === f.name)?.law; }
const pk = (k: string) => k.replace(/^(\d{4})-(\d)$/, '$1년 제$2기');
/** 이 시설 매입세액(올린 매입 목록) — 몇 건·얼마, 당초 신고에서 어떻게 됐고 이번 청구에 얼마를 넣었나 */
export function facTaxLines(f: OrgFacility, x: LawExt | undefined, U = '기관'): string[] {
  const i = x?.fac?.[f.id]; if (!i || !i.n) return [`매입 목록(지출 내역)을 올리면 이 시설에 붙은 세금계산서 건수와 매입세액이 여기에 나옵니다.`];
  const ks = [...i.ks].sort(); const L: string[] = [];
  L.push(`이 시설에는 매입세액이 있습니다 — 경정청구가 되는 과세기간 ${ks.length}개(${pk(ks[0])}~${pk(ks[ks.length - 1])})에 세금계산서 ${fmt(i.n)}건, 매입세액 ${fmt(i.tax)}원이 이 시설 공사·관리·운영비로 붙었습니다.`);
  const nd = ks.filter(k => (x?.filed ?? []).some(d => d.k === k && (d.nd2 ?? 0) > 0));
  const fk = ks.filter(k => (x?.filed ?? []).some(d => d.k === k));
  if (nd.length) L.push(`올린 신고서를 보면 이 가운데 ${nd.length}개 과세기간(${nd.map(pk).join(', ')})은 받은 세금계산서의 매입세액을 신고서 (10)·(16)에 신고했지만 '② 사업과 직접 관련 없는 지출'로 공제받지 못할 매입세액 (17)에 넣어 공제받지 않았습니다. 당초 신고에 넣지 않은 세금계산서는 매입처별 세금계산서합계표를 경정청구서와 함께 냅니다(부가가치세법 시행령 제74조 제2호, 가산세 없음).`);
  else if (fk.length) L.push(`올린 신고서의 이 과세기간들에는 '② 사업과 직접 관련 없는 지출' 불공제가 없습니다 — 신고서 (10)·(17)과 이 시설 세금계산서를 맞춰 보세요.`);
  else L.push(`그 과세기간 신고서를 올리면 당초 이 매입세액을 어떻게 신고했는지(공제·불공제)가 함께 나옵니다.`);
  if (i.claim > 0) L.push(`이번 경정청구에서는 이 시설 매입세액 가운데 ${fmt(Math.round(i.claim))}원을 공제받는 매입세액 (18)으로 옮겨 신고합니다(부가가치세법 제38조, 국세기본법 제45조의2).`);
  else if (f.pmode) L.push(`과세기간별 과세·면세 공급가액을 아래 칸에 넣기 전이라 아직 청구 금액에 넣지 않았습니다 — 넣은 과세기간만 그 비율로 공제받는 매입세액에 넣습니다(시행령 제81조 제1항).`);
  else L.push(`지금 설정으로는 청구 금액에 넣지 않았습니다(면적·확인 질문 답에 따라 바뀝니다).`);
  return L;
}
/** 매출세액 어림 — ks(그 시설 사용료를 과세로 신고한 과세기간)가 있으면 그 기간만, 없으면 경정청구가 되는 과세기간 전부 */
export function salesEst(sa: NonNullable<FacLaw['sales']>, nOpen: number): { head: string; body: string } {
  /* ks 의 'YYYY-HP' = 그 과세기간 예정신고분(3개월)만 — 반 과세기간으로 센다 */
  const y = Math.round(sa.amt * 10 / 110); const n = sa.ks?.length ? sa.ks.reduce((s, k) => s + (k.endsWith('P') ? 0.5 : 1), 0) : nOpen; const tot = Math.round(y * n / 2);
  const kn = (k: string) => `${k.slice(0, 4)}년 제${k.slice(5, 6)}기${k.endsWith('P') ? ' 예정분' : ''}`;
  const per = sa.ks?.length ? `매출세액을 신고한 과세기간 ${sa.ks.map(kn).join('·')}` : `경정청구가 되는 과세기간 ${n}개`;
  return { head: sa.ks?.length ? '면세로 고치면 돌려받을 매출세액 어림' : '국세청 답변대로(면세) 하면 돌려받을 매출세액 어림',
    body: `연 사용료 ${fmt(sa.amt)}원(${sa.basis}) × 10/110 = 1년 약 ${fmt(y)}원, ${per}이면 약 ${fmt(tot)}원. 세입예산으로 잡은 어림이고, 실제 금액은 그 과세기간 신고서 과세표준에 넣은 이 시설 사용료 금액 × 10/110 입니다.` };
}
function lawBox(D: Data, org: Org, f: OrgFacility, x: LawExt | undefined, U: string, nOpen: number): string {
  const law = facLaw(D, org, f); if (!law) return '';
  const tl = facTaxLines(f, x, U).map(t => `<li>${esc(t)}</li>`).join('');
  const it = law.items.map(a => `<li><b>${esc(a.t)}</b><br>${esc(a.b)}</li>`).join('');
  const sl = law.sales ? (() => { const t = salesEst(law.sales, nOpen); return `<p class="note"><b>${esc(t.head)}</b> — ${esc(t.body)}</p>`; })() : '';
  return `<details class="vat-more rf-law" open><summary><strong>법 규정·국세청 회신 — 담당자께서 읽을 것</strong></summary><p class="note"><b>이 시설 매입세액</b></p><ul class="meta-list">${tl}</ul><ol class="meta-list">${it}</ol>${sl}${rulingsHtml(D, law.rulings, '국세청 회신·해석 원문 요지')}</details>`;
}
/** 내려받는 글 — 법 설명이 있는 시설마다 매입세액·법 규정·국세청 회신·매출세액 어림 */
export function facLawText(D: Data, org: Org | null, ext?: LawExt): string {
  if (!org) return ''; const nOpen = openPeriods().length; const out: string[] = [];
  for (const f of org.facilities) { const law = facLaw(D, org, f); if (!law) continue;
    out.push(`■ ${f.name}`, '', '[이 시설 매입세액]', ...facTaxLines(f, ext, govUnit(org.org)).map(t => `- ${t}`), '');
    law.items.forEach((a, i) => out.push(`${i + 1}. ${a.t}`, `   ${a.b}`, ''));
    if (law.sales) { const t = salesEst(law.sales, nOpen); out.push(`[${t.head}] ${t.body}`, ''); }
    const rl = (law.rulings ?? []).map(id => (D.rulings ?? []).find(r => r.id === id)).filter(Boolean) as NonNullable<Data['rulings']>;
    if (rl.length) { out.push('[국세청 회신·해석 요지]'); rl.forEach(r => out.push(`- ${r.no} — ${r.title}: ${r.gist}`)); out.push(''); } }
  return out.length ? [`시설별 법 규정·국세청 회신 — ${org.org} (판정은 참고이며 기관의 판단이 아닙니다)`, '', ...out].join('\n') : '';
}
export function focusHtml(D: Data, org: Org | null, stake: Stake, hasList: boolean, recalc?: Recalc, ext?: LawExt): string {
  if (!org) return '';
  const tail = (n: string) => n.replace(/^대구광역시\s*/, ''); const gp = (D.govs ?? []).find(g => org.org === g.name) ?? (D.govs ?? []).find(g => tail(g.name) && org.org.endsWith(tail(g.name)));   /* '대구광역시'는 꼬리가 빈 글자라 모든 기관에 맞던 것(2026-11-24 수성구 화면에 대구시 묶음) */
  if (!gp?.focus?.length) return '';
  const U = govUnit(org.org); const used = new Set<string>();
  const money = (f: OrgFacility) => { const s = stake.get(f.id); return s ? (hasList ? s.tax : s.est) : 0; };
  const unit = hasList ? '매입 목록 세액' : '계약 세액 어림(참고)';
  const groups = gp.focus.map((g: Focus) => {
    const r = rx(g.match); const fs = r ? org.facilities.filter(f => f.track !== false && r.test(f.name) && !used.has(f.id)) : []; fs.forEach(f => used.add(f.id));
    if (!fs.length) return '';
    const sum = fs.reduce((s, f) => s + (facilityStatus(D, f) !== 'exempt' || (typeof f.share === 'number' && f.share > 0) ? money(f) : 0), 0);   /* 면세 쪽 시설(무료 구역·체험관 등 split 으로 나눈 곳)의 계약은 묶음 합에서 뺀다 — 과세 몫만(2026-12-02 달서구: 캠핑장 묶음 5.55억 → 2.23억) */
    const rows = fs.map(f => {
      const st = facilityStatus(D, f); const m = money(f);
      const conf = !!f.confirmed?.area && !f.answers?.area;   /* 기관이 면적을 확인해 준 시설은 칸을 숨기고 확인값만 — 고칠 때만 연다(운영자 2026-11-25 '반영했는데 이런 화면이 있어?') */
      const areaBox = (hid: boolean) => `<div class="rf-area" data-fid="${esc(f.id)}"${hid ? ' hidden' : ''}><label>전체 면적 <input type="number" min="0" step="0.01" inputmode="decimal" data-area-tot aria-label="${esc(f.name)} 전체 면적(㎡)">㎡</label> <label>과세로 쓰는 면적 <input type="number" min="0" step="0.01" inputmode="decimal" data-area-tax aria-label="${esc(f.name)} 과세로 쓰는 면적(㎡)">㎡</label> <button type="button" class="btn secondary" data-area-go>이 면적으로</button><span class="note" data-area-msg role="status"></span></div>`;
      const pmArea = f.pmode ? `<details class="vat-more"><summary>면적도 넣기(선택) <span class="meta">${f.answers?.area ? esc(f.answers.area.label) : '개관 전 공사·건물 관리비용'}</span></summary><p class="note">공급가액이 없는 과세기간(개관 전 건립 등)의 공사는 예정사용면적(시행령 제81조 제4항 단서), 청소·경비·시설관리처럼 면적으로 가를 수 있는 건물 관리비는 면적 비율(조심2014서3012)로 나눕니다. 넣지 않으면 그 몫은 청구하지 않습니다.</p>${areaBox(false)}</details>` : '';
      const needArea = typeof f.share === 'number' || (!f.sub && st !== 'exempt');   /* 전액 과세 전용·면세 구역처럼 나눌 일이 없는 시설은 면적 칸을 두지 않는다(운영자 2026-12-03 '건축물 대장에 나와 있지 않아?') */
      const area = g.area && needArea ? `${conf ? ` <button type="button" class="link-btn" data-area-open="${esc(f.id)}">면적 다시 넣기</button>` : ''}<div class="rf-area" data-fid="${esc(f.id)}"${conf ? ' hidden' : ''}><label>전체 면적 <input type="number" min="0" step="0.01" inputmode="decimal" data-area-tot aria-label="${esc(f.name)} 전체 면적(㎡)">㎡</label> <label>과세로 쓰는 면적 <input type="number" min="0" step="0.01" inputmode="decimal" data-area-tax aria-label="${esc(f.name)} 과세로 쓰는 면적(㎡)">㎡</label> <button type="button" class="btn secondary" data-area-go>이 면적으로</button><span class="note" data-area-msg role="status"></span></div>` : '';
      return `<li><b>${esc(f.name)}</b> <span class="vbadge">${esc(STATUS_LABEL_SHORT[st] ?? st)}</span>${m ? ` <span class="meta">${unit} ${fmt(m)}원</span>` : ''}${g.area || typeof f.share === 'number' || f.pmode ? `<br><span class="note">${shareLabel(D, f, U)}</span>` : ''}${f.entrust_plan ? `<br><span class="note"><span class="vbadge">위탁 예정</span> ${esc(f.entrust_plan)} — 지난 공제는 그대로, 무상 위탁이면 위탁 때 남은 가치만큼 간주공급(법 제10조) 가능 · 유상 위탁(사용료)이면 임대로 이어짐</span>` : ''}${lawBox(D, org, f, ext, U, openPeriods().length)}${f.pmode ? periodBox(f) + pmArea + recalcBox(recalc?.[f.id]) : area}</li>`;
    }).join('');
    return `<li class="rf-focus-g"><p class="rf-focus-t"><b>${esc(g.title)}</b>${sum ? ` <span class="meta">${unit} 과세 몫 합 ${fmt(sum)}원</span>` : ''}</p>
      <p class="note">${esc(g.why)}</p>${g.todo ? `<p class="note"><b>할 일</b> ${esc(g.todo)}</p>` : ''}<ul class="rf-focus-f">${rows}</ul></li>`;
  }).filter(Boolean);
  if (!groups.length) return '';
  const own = org.facilities.filter(f => f.run === 'entrusted_own');
  const ex = own.length ? `<details class="vat-more"><summary>${esc(U)} 신고에 넣지 않는 곳 ${own.length}곳 <span class="meta">재단·민간위탁 — 수탁자 명의</span></summary><p class="note">${esc(gp.exclude_note ?? '수탁기관이 자기 사업으로 운영하는 시설은 그 기관이 신고합니다.')}</p><ul class="meta-list">${own.map(f => `<li>${esc(f.name)}</li>`).join('')}</ul><p class="note">매입 목록에 이 시설 공급자가 있으면 ③ 공급자 표에서 그 시설로 붙이세요 — 공제 금액에 0원으로 들어갑니다.</p></details>` : '';
  return `<details class="vat-more rf-focus" id="rf-focus"><summary>${esc(org.org)}에서 먼저 볼 곳 ${groups.length}묶음 <span class="meta">${hasList ? '매입 목록 세액' : '나라장터 계약 어림(돌려받을 금액 아님)'} · 참고, 기관의 판단이 아닙니다</span></summary>
    <ol class="rf-focus-l">${groups.join('')}</ol>${ex}</details>`;
}

/** 경정청구가 되는 과세기간(끝난 것만) — 'YYYY-H' */
function openPeriods(today = new Date()): string[] { const out: string[] = []; for (let y = today.getFullYear() - 6; y <= today.getFullYear(); y++) for (const h of [1, 2]) { const p = claimPeriod(`${y}-${h === 1 ? '03' : '09'}-01`, today); const end = new Date(y, h === 1 ? 6 : 12, 1); if (p && p.days >= 0 && end <= today) out.push(p.key); } return out; }
/** 과세기간별 공급가액 칸 — 과세(공연·행사 대관료 등)·면세(경기·운동 사용료 등), 천원 */
function periodBox(f: OrgFacility): string {
  const L = f.plabel ?? { tax: '공연·행사 대관료 등', ex: '경기·운동 사용료 등' };
  const rows = openPeriods().map(k => { const v = f.psplit?.[k]; const r = v && v.tax + v.ex > 0 ? `${Math.round(v.tax / (v.tax + v.ex) * 1000) / 10}%` : '—';
    return `<tr><th scope="row">${esc(k.replace('-', '년 제'))}기</th><td><input type="number" min="0" step="1" inputmode="numeric" data-ps-tax="${k}" value="${v ? v.tax : ''}" aria-label="${esc(k)} 과세 공급가액(원)"></td><td><input type="number" min="0" step="1" inputmode="numeric" data-ps-ex="${k}" value="${v ? v.ex : ''}" aria-label="${esc(k)} 면세 공급가액(원)"></td><td>${r}</td></tr>`; }).join('');
  return `<details class="vat-more rf-period" data-fid="${esc(f.id)}"><summary>과세기간별 공급가액 넣기 <span class="meta">세입 실적·대장, 원 — 사용료 수입 실적표 엑셀을 「올리기」에 놓으면 저절로 채워짐</span></summary><div class="scroll-x"><table class="data-table" data-stack="off"><thead><tr><th scope="col">과세기간</th><th scope="col">과세 — ${esc(L.tax)}</th><th scope="col">면세 — ${esc(L.ex)}</th><th scope="col">과세 몫</th></tr></thead><tbody>${rows}</tbody></table></div><p class="note">비운 과세기간은 청구하지 않습니다. 돈을 받지 않은 사용(기관이 주최한 행사 등)은 넣지 않습니다.</p><button type="button" class="btn secondary" data-ps-go>이 값으로 다시 계산</button> <span class="note" data-ps-msg role="status"></span></details>`;
}

/** 사용료 수입 실적표 → 과세기간별 공급가액(운영자 2026-12-08 '체육시설 사용료 수입 실적은 반영했어?').
 *  기관(체육진흥과 등)이 주는 표: 첫 칸 '시설(세부)_과세|면세', 머리 줄에 '2021년 … 2026년', 칸은 연간 수입(시트가 여럿이면 모두 — 머리 줄이 '2021년 7월~12월'처럼 반기면 그 과세기간 공급가액 그대로, 2026-12-14). 과세기간별 비율(pmode) 시설만 받는다 —
 *  세부 이름을 예시 설정 이름표(plabel.tax/ex)의 낱말과 맞춰 과세·면세 자리를 정하고(기관이 과세로 신고해 온 줄이라도 법령 판단이 면세인 세부는 면세 자리),
 *  없으면 표의 _과세/_면세 표시. 연간 값을 반으로 나눠 그해 두 과세기간에 넣고, 부가세를 붙여 신고한 줄(_과세)은 1.1 로 나눠 공급가액으로(적게 잡는 쪽).
 *  값은 기관 설정(브라우저 localStorage)에만 남는다 — 저장소·서버로 나가지 않는다. 새 판정 규칙 없음(periodShare 가 쓰는 비율만 채움). */
export function importFeeSheet(org: Org | null, rows: string[][], today = new Date(), extra: string[][][] = []): { hits: { name: string; years: number[]; n: number; half?: number }[]; annual: { name: string; years: number[] }[]; skipped: string[]; mixed: string[]; sales?: { name: string; keys: string[] }[] } | null {
  if (!org) return null;
  /* 시트가 여럿이면 모두(2026-12-14 수성구 실적표 새 판 — 첫 시트가 반기, 둘째 시트가 연간): 머리에 「YYYY년 M월~M월」이 두 칸 이상이면 반기 시트(공급가액 줄만, 부가세액 줄은 뺌 — 1.1 로 나누지 않음), 아니면 연간 시트 */
  const yr = (c: string) => c.match(/((?:19|20)\d{2})\s*년/);
  const HALF = /((?:19|20)\d{2})\s*년\s*(\d{1,2})\s*월\s*[~∼～\-]\s*(\d{1,2})\s*월/;
  const numOf = (c: unknown): number | null => { const s0 = String(c ?? '').trim(); if (!/\d/.test(s0)) return null; const v = Number(s0.replace(/[^\d.-]/g, '')); return Number.isFinite(v) ? v : null; };
  const norm = (x: string) => x.replace(/[\s()·_\-—,.]/g, '');
  const GEN = /^(사용료|임대료|대관료|입장료|이용료|과세|면세|등|있는|경기장|관람석)$/;
  const toks = (label: string) => label.replace(/\(.*?\)/g, ' ').split(/[·,\s/]+/).map(norm).filter(t => t.length >= 2 && !GEN.test(t));
  const fit = (t: string, sub: string) => t.includes(sub) || sub.includes(t) || (sub.length >= 3 && t.endsWith(sub.slice(-3)));
  const pm = org.facilities.filter(f => f.pmode && f.track !== false);
  /* 연간 실적은 과세기간별 비율 시설이 아니어도 남긴다(사용료 수입 대조 — 운영자 2026-12-08 '사용료 수입 대조 시트도 연도별 실적으로 바꿔'): 이름 묶음의 본 시설만(split 으로 갈라진 전용 몫·건립공사 묶음은 빼고), 한 글자 오타(진반골→진밭골)는 같은 길이에 한 글자 차이면 같은 것으로 */
  /* 이름 맞추기는 점수로(2026-12-08 분기 서류 재검토 — 수성구민운동장의 별칭 '구민운동장'이 '고산구민운동장' 줄까지 끌어가 2024~2026년 과세기간 비율이 틀리던 것):
     3 같은 이름 · 2 같은 길이에 한 글자 차이(진반골→진밭골) · 1 한쪽이 다른 쪽을 품음 — 가장 높은 시설 하나만, 같은 점수면 먼저 적힌 시설 */
  const score = (a: string, b: string) => a.length < 2 || b.length < 2 ? 0 : a === b ? 3 : a.length === b.length && a.length >= 5 && [...a].filter((ch, i) => ch !== b[i]).length <= 1 ? 2 : a.includes(b) || b.includes(a) ? 1 : 0;
  const facScore = (f: OrgFacility, base: string) => Math.max(0, ...[f.name, ...(f.alias ?? [])].map(a => score(base, norm(a.split('(')[0]))));
  const main = org.facilities.filter(f => f.track !== false && !f.sub && !f.works);   /* parking:'common'(지출 줄 이름 일치에 안 쓰는 본 시설 — 고산구민운동장·진밭골 생활체육센터)도 수입 실적은 그 시설 것 */
  const best = (base: string): OrgFacility | undefined => { let b: OrgFacility | undefined; let bs = 0; for (const f of [...pm, ...main.filter(x => !x.pmode)]) { const sc = facScore(f, base); if (sc > bs) { bs = sc; b = f; } } return b; };
  const classify = (name: string) => { const m = name.match(/^(.*?)(?:\(([^)]*)\))?\s*(?:[_\s]+)?(과세|면세)?\s*$/); if (!m) return null;
    const base = norm(m[1]), sub = norm(m[2] ?? ''); const tag = m[3]; const hit = best(base); const f = hit?.pmode ? hit : undefined;
    const side: 'tax' | 'ex' | null = !f ? (tag === '과세' ? 'tax' : tag === '면세' ? 'ex' : null) : f.plabel && sub && toks(f.plabel.ex).some(t => fit(t, sub)) ? 'ex' : f.plabel && sub && toks(f.plabel.tax).some(t => fit(t, sub)) ? 'tax' : tag === '과세' ? 'tax' : tag === '면세' ? 'ex' : null;
    return { hit, f, side, tag }; };
  const ann = new Map<string, { f: OrgFacility; y: Record<number, { tax: number; ex: number }> }>();
  const acc = new Map<string, { f: OrgFacility; y: Record<number, { tax: number; ex: number }>; n: number }>(); const skipped: string[] = [];
  /* 반기 시트: 시설 → 과세기간('YYYY-1'·'YYYY-2') → 과세·면세 공급가액(그 쪽 줄에 숫자가 있을 때만 — 빈칸·'구분 불가' 글자는 모름) */
  const half = new Map<string, { f: OrgFacility; p: Record<string, { tax?: number; ex?: number }>; n: number }>();
  const sales = new Map<string, { f: OrgFacility; p: Record<string, number>; n: number }>();
  let anySheet = false; const mixed = new Map<string, string>(); const MIXED = /구분\s*불가|구분할\s*수\s*없/;
  for (const sh of [rows, ...extra]) {
    const hh = sh.findIndex(r => r.filter(c => HALF.test(c ?? '')).length >= 2);
    if (hh >= 0) { anySheet = true;
      /* 칸: 1~6월·7~12월(반기)뿐 아니라 그 안의 석 달 칸(2024년 1~3월·4~6월 …)도 그 과세기간에 더함 — 2026-12-24 수성구 5차 회신 실적표(2024년만 분기 칸, 병합 칸은 왼쪽 칸에만 값). 석 달 칸은 신고서 기간(첫 달) 키도 남김 → 함께 고치는 매출(salesIn) */
      const cols: [number, string, string | null][] = []; sh[hh].forEach((c, i) => { const m = String(c ?? '').match(HALF); if (!m) return; const m1 = Number(m[2]), m2 = Number(m[3]); const q = m2 - m1 === 2 && [1, 4, 7, 10].includes(m1) ? `${m[1]}-${String(m1).padStart(2, '0')}` : null; if (m1 >= 1 && m2 <= 6 && m1 <= m2) cols.push([i, `${m[1]}-1`, q]); else if (m1 >= 7 && m2 <= 12 && m1 <= m2) cols.push([i, `${m[1]}-2`, q]); });
      let prev = '';
      for (const r of sh.slice(hh + 1)) { const name = String(r[0] ?? '').trim(); if (!name || /^[※*]|^합\s*계/.test(name)) continue; const dup = name === prev; prev = name; if (/부가세|세액/.test(String(r[1] ?? '')) && dup) continue;   /* 부가세액 줄은 시설 이름이 앞 줄과 같을 때만(병합 칸이면 이름 없음) — 이름이 다른데 '부가세액'이라 적힌 줄(고산구민운동장(야구장))은 그 시설의 첫 줄 */
        const c = classify(name); if (!c) continue; const { f, side, hit } = c; if (f && r.some(x => MIXED.test(String(x ?? '')))) { mixed.set(f.id, name); continue; }
        if (!f) { /* 과세기간별 비율 시설이 아닌 과세 시설: 매출을 신고하지 않아 경정청구서에 함께 고쳐 넣는 기간(confirmed.amend)의 석 달 칸은 그 신고서 기간 수납액(부가세 포함 — 과세 줄은 연간 시트처럼 부가세 포함 금액으로 봄) */
          const am = hit?.confirmed?.amend ?? []; if (hit && side === 'tax' && am.length) { for (const [ci, k, q] of cols) { if (!q || !am.includes(k)) continue; const v = numOf(r[ci]); if (v === null) continue; const s0 = sales.get(hit.id) ?? { f: hit, p: {}, n: 0 }; sales.set(hit.id, s0); s0.p[q] = (s0.p[q] ?? 0) + Math.max(0, v); s0.n++; } continue; }
          if (c.tag && !hit) skipped.push(name); continue; }
        if (!side) { skipped.push(name); continue; }
        const h = half.get(f.id) ?? { f, p: {}, n: 0 }; half.set(f.id, h); h.n++;
        for (const [ci, k] of cols) { const v = numOf(r[ci]); if (v === null) continue; const o = h.p[k] ?? {}; o[side] = (o[side] ?? 0) + Math.max(0, v); h.p[k] = o; } }
      continue; }
    const hi = sh.findIndex(r => r.filter(c => yr(c ?? '')).length >= 2); if (hi < 0) continue; anySheet = true;
    const years: [number, number][] = []; sh[hi].forEach((c, i) => { const m = yr(c ?? ''); if (m) years.push([i, Number(m[1])]); });
    for (const r of sh.slice(hi + 1)) { const name = (r[0] ?? '').trim(); if (!name || /^[※*]|^합\s*계/.test(name)) continue;
      const c = classify(name); if (!c) continue; const { hit, f, side, tag } = c; if (hit && r.some(x => MIXED.test(String(x ?? '')))) { mixed.set(hit.id, name); continue; }
      /* 연간 실적 — 본 시설 하나에(과세기간별 비율 시설이면 그 시설, 아니면 이름이 맞는 첫 본 시설). 칸이 비어 있으면 그 해는 모름(0 이 적혀 있으면 0) */
      const af = hit;
      if (af && side) { const a = ann.get(af.id) ?? { f: af, y: {} }; ann.set(af.id, a);
        for (const [ci, y] of years) { const v = numOf(r[ci]); if (v === null) continue; const o = a.y[y] ?? { tax: 0, ex: 0 }; o[side] += v > 0 && tag === '과세' ? v / 1.1 : Math.max(0, v); a.y[y] = o; } }
      if (!f) { if (tag && !af) skipped.push(name); continue; }
      if (!side) { skipped.push(name); continue; }
      const a = acc.get(f.id) ?? { f, y: {}, n: 0 }; acc.set(f.id, a); a.n++;
      for (const [ci, y] of years) { const v = numOf(r[ci]) ?? 0; if (!(v > 0)) continue; const amt = tag === '과세' ? v / 1.1 : v; const o = a.y[y] ?? { tax: 0, ex: 0 }; o[side] += amt; a.y[y] = o; } } }
  if (!anySheet) return null;
  /* 실적표가 '과세/면세 수입 구분 불가'라고 적은 시설은 다른 시트의 합계도 쓰지 않는다 — 합계 줄을 면세(또는 과세) 실적으로 읽으면 근거가 틀린다(2026-12-14 운영자 '그렇게 해': 국민체육센터 실내체육관 줄이 헬스장·강좌실까지 합친 금액). 과세기간별 칸은 비운 채 두어 나눈 금액을 넣은 기간만 청구 */
  for (const [id, name] of mixed) { acc.delete(id); half.delete(id); ann.delete(id); }
  const hits: { name: string; years: number[]; n: number; half?: number }[] = [];
  const ids = [...new Set([...acc.keys(), ...half.keys()])];
  for (const id of ids) { const a = acc.get(id), h = half.get(id); const f = (a ?? h)!.f; const ps = { ...(f.psplit ?? {}) }; const ys = new Set<number>(); let hn = 0;
    const yset = new Set<number>([...Object.keys(a?.y ?? {}).map(Number), ...Object.keys(h?.p ?? {}).map(k => Number(k.split('-')[0]))]);
    for (const y of [...yset].sort()) for (const hf of [1, 2]) { const p = claimPeriod(`${y}-${hf === 1 ? '03' : '09'}-01`, today); const end = new Date(y, hf === 1 ? 6 : 12, 1); if (!p || p.days < 0 || end > today) continue;
      const an = a?.y[y]; const hv = h?.p[`${y}-${hf}`];
      /* 과세 쪽은 반기 값(그 과세기간 실제 공급가액, 시행령 제81조 제1항)이 있으면 그것, 없으면 연간 ÷ 2. 면세 쪽은 둘 가운데 큰 값 — 반기 시트가 0 인데 연간 시트에 면세 수입이 있는 해(수성구민운동장 축구장 2021~2024)는 적게 청구하는 쪽으로 */
      const tax = typeof hv?.tax === 'number' ? hv.tax : an ? an.tax / 2 : 0;
      const ex = Math.max(hv?.ex ?? 0, an ? an.ex / 2 : 0);
      if (!(tax + ex > 0)) continue;
      const fromHalf = typeof hv?.tax === 'number' || (hv?.ex ?? 0) >= (an ? an.ex / 2 : 0) && typeof hv?.ex === 'number';
      ps[p.key] = fromHalf ? { tax: Math.round(tax), ex: Math.round(ex), ...(an && an.ex / 2 > (hv?.ex ?? 0) ? { exyr: y, yex: Math.round(an.ex) } : {}) } : { tax: Math.round(tax), ex: Math.round(ex), yr: y, ytax: Math.round(an!.tax), yex: Math.round(an!.ex) };   /* yr: 연간 실적을 나눈 값 — 판정 글에 '그 해 연간 실적 비율'로 적는다(2026-12-13 여섯 번째 검토) */
      if (fromHalf) hn++; ys.add(y); }
    const yl = [...ys].sort(); if (!yl.length) continue; f.psplit = ps;
    f.note = `${f.note ?? ''} [사용료 수입 실적표 ${ymd(today)}] ${yl[0]}~${yl[yl.length - 1]}년 — ${hn ? `반기 실적(공급가액) ${hn}개 과세기간${hn < Object.keys(ps).length ? ', 나머지는 연간 실적 ÷ 2' : ''}` : '연간 실적 ÷ 2'}로 ${Object.keys(ps).length}개 과세기간 입력(과세 줄은 부가세를 뺀 공급가액, 반기가 0 이고 연간에 면세 수입이 있으면 큰 면세 값)`.trim();
    hits.push({ name: f.name, years: yl, n: (a?.n ?? 0) + (h?.n ?? 0), ...(hn ? { half: hn } : {}) }); }
  /* 연간 시트가 없는 시설은 반기 값을 더해 그 해 실적으로(사용료 수입 대조) */
  for (const h of half.values()) { if (ann.has(h.f.id)) continue; const y: Record<number, { tax: number; ex: number }> = {}; for (const [k, v] of Object.entries(h.p)) { const yy = Number(k.split('-')[0]); const o = y[yy] ?? { tax: 0, ex: 0 }; o.tax += v.tax ?? 0; o.ex += v.ex ?? 0; y[yy] = o; } ann.set(h.f.id, { f: h.f, y }); }
  const annual: { name: string; years: number[] }[] = [];
  for (const a of ann.values()) { const ys = Object.keys(a.y).map(Number).sort(); if (!ys.length) continue; const fy = { ...(a.f.feeYears ?? {}) }; for (const y of ys) fy[String(y)] = { tax: Math.round(a.y[y].tax), ex: Math.round(a.y[y].ex) }; a.f.feeYears = fy; annual.push({ name: a.f.name, years: ys }); }
  const sold: { name: string; keys: string[] }[] = [];
  for (const s0 of sales.values()) { const ks = Object.keys(s0.p).sort(); if (!ks.length) continue; s0.f.salesIn = { ...(s0.f.salesIn ?? {}), ...s0.p };
    s0.f.note = `${s0.f.note ?? ''} [사용료 수입 실적표 ${ymd(today)}] 함께 고치는 매출 — 신고서 기간 ${ks.join('·')} 수납액(부가세 포함)`.trim(); sold.push({ name: s0.f.name, keys: ks }); }
  if (hits.length || annual.length || sold.length) setOrg(org);
  return { hits, annual, skipped, mixed: [...mixed.values()], sales: sold };
}

/** 재계산(시행령 제83조) — 취득 과세기간 비율로 공제한 공사·설비를, 뒤 과세기간 비율이 5%p 이상 바뀐 기간마다 다시 셈. 청구 금액에 넣지 않고 보이기만 */
function recalcBox(L?: { k: string; adj: number; s0: number; s1: number; n: number; desc: string }[]): string {
  if (!L?.length) return '';
  const by = new Map<string, number>(); for (const x of L) by.set(x.k, (by.get(x.k) ?? 0) + x.adj); const tot = [...by.values()].reduce((s, v) => s + v, 0);
  const rows = [...by].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => `<tr><th scope="row">${esc(k.replace('-', '년 제'))}기</th><td class="num">${v >= 0 ? '+' : ''}${fmt(v)}</td><td>${v >= 0 ? '그 기간 추가 공제(경정청구)' : '그 기간 납부(가산할 매입세액)'}</td></tr>`).join('');
  return `<details class="vat-more"><summary>재계산(시행령 제83조) ${by.size}개 기간 <span class="meta">합 ${tot >= 0 ? '+' : ''}${fmt(tot)}원 — 청구 금액에 넣지 않음</span></summary><p class="note">공사·설비는 취득한 과세기간 비율로 공제하고, 뒤 과세기간 비율이 마지막으로 정한 비율보다 5%p 이상 바뀌면 매입세액 × (1 − 체감률 × 경과 과세기간 수) × 비율 증감만큼 다시 셉니다(건물·구축물 5%·20과세기간, 그 밖 25%·4과세기간). 늘면 그 기간 경정청구에 더하고, 줄면 그 기간 수정신고로 냅니다 — 세무서가 함께 보므로 아래 두 방향을 모두 적었습니다.</p><div class="scroll-x"><table class="data-table" data-stack="off"><thead><tr><th scope="col">과세기간</th><th scope="col">재계산 세액(원)</th><th scope="col">뜻</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
}

/** 면적 두 칸 → 과세 몫. 적용하면 저장하고 다시 계산(새로 읽기) */
export function wireFocus(root: HTMLElement, org: Org | null, onDone: () => void) {
  if (!org) return;
  root.querySelectorAll<HTMLElement>('.rf-period').forEach(box => {
    const f = org.facilities.find(x => x.id === box.dataset.fid); if (!f) return;
    box.querySelector<HTMLButtonElement>('[data-ps-go]')!.addEventListener('click', () => {
      const ps: Record<string, { tax: number; ex: number }> = {};
      box.querySelectorAll<HTMLInputElement>('[data-ps-tax]').forEach(i => { const k = i.dataset.psTax!; const ex = box.querySelector<HTMLInputElement>(`[data-ps-ex="${k}"]`); const t = Number(i.value || 0), e = Number(ex?.value || 0); if (t > 0 || e > 0) ps[k] = { tax: Math.max(0, t), ex: Math.max(0, e) }; });
      f.psplit = ps; f.note = `${f.note ?? ''} [과세기간별 공급가액 ${ymd(new Date())}] ${Object.keys(ps).length}개 기간 입력`.trim(); setOrg(org); onDone();
    });
  });
  root.querySelectorAll<HTMLButtonElement>('[data-area-open]').forEach(b => b.addEventListener('click', () => { const box = root.querySelector<HTMLElement>(`.rf-area[data-fid="${CSS.escape(b.dataset.areaOpen!)}"]`); if (box) { box.hidden = false; b.hidden = true; box.querySelector<HTMLInputElement>('input')?.focus(); } }));
  root.querySelectorAll<HTMLElement>('.rf-area').forEach(box => {
    const f = org.facilities.find(x => x.id === box.dataset.fid); if (!f) return;
    const tot = box.querySelector<HTMLInputElement>('[data-area-tot]')!, tax = box.querySelector<HTMLInputElement>('[data-area-tax]')!, msg = box.querySelector<HTMLElement>('[data-area-msg]')!;
    const m = f.answers?.area?.label.match(/([\d.]+)\s*\/\s*([\d.]+)㎡/); if (m) { tax.value = m[1]; tot.value = m[2]; }
    box.querySelector<HTMLButtonElement>('[data-area-go]')!.addEventListener('click', () => {
      const T = Number(tot.value), X = Number(tax.value);
      if (!(T > 0) || !(X >= 0) || X > T) { msg.textContent = '전체 면적은 0보다 크고, 과세로 쓰는 면적은 전체보다 클 수 없습니다.'; (T > 0 ? tax : tot).focus(); return; }
      const share = Math.round(X / T * 10000) / 10000; const prev = f.answers?.area?.prev ?? { type: f.type, run: f.run, share: f.share };
      (f.answers ??= {}).area = { label: `면적 ${X}/${T}㎡ = ${Math.round(share * 1000) / 10}% (${ymd(new Date())} 입력)`, at: ymd(new Date()), prev };
      f.share = share; f.note = `${f.note ?? ''} [면적 ${ymd(new Date())}] 과세로 쓰는 ${X}㎡ / 전체 ${T}㎡ → 과세 몫 ${Math.round(share * 1000) / 10}%`.trim();
      setOrg(org); onDone();
    });
  });
}
