/* 낸 뒤 세무서와 주고받기(운영자 2026-12-21 「2와 3해」)
   2 보완 요청 회신 — 세무서가 보낸 요청(문서·전화 받아 적은 것)을 붙여넣으면 항목으로 나누고 질문 은행(rules.persuade.questions 의 kw)과 맞춰,
     그 분기 서류 묶음의 파일 이름(qmap)과 그 분기 시설·세금계산서·고친 칸을 붙인 회신서(Word)와 작성 안내(내지 않음)를 만든다.
   3 일부 인정·거부 뒤 — 불복 길과 기한(국세기본법 제55조·제61조·제62조·제65조·제66조·제68조·제69조·제80조의2·제56조 — 저장 원문 data/guidelines/national-tax-basic 대조)과
     불복 이유서 초안(처분 내용·통지 이유·청구인 주장·관계 법령·회신 판례). 새 판정·계산 없음 — 분기 묶음(06·07)과 같은 evidGather 값.
   세무서에 내는 문서에는 결론의 근거만, 기관 안 메모·사람 이름 없음. 사실이 확인되지 않은 곳은 '[확인 후 기재: …]' 그대로 둔다 */
import { fmt, type Data, type PersuadeQ } from './vat_rules';
import { evidGather, qmap, type QItem, type EvidCtx, type Gathered } from './vat_quarter';
import { dateAdd, daysLeft, RES_LABEL, type QTrack } from './vat_qtrack';
import { koDate } from './vat_claimform';

export type Ask = { t: string; qs: PersuadeQ[] };

const MARK = /^\s*(?:\d{1,2}\s*[.)．]|\(\d{1,2}\)|[①-⑳]|[가-하]\s*[.)]|[-•·▪○□◦*※]\s)/;
const PREAMBLE = /아래|다음과 ?같이|하기|안녕|감사합니다|협조|드립니다\.?$|관련하여.*(요청|제출)/;
/** 요청 글을 항목으로 — 번호·기호로 시작하는 줄이 새 항목, 아니면 앞 항목에 이어 붙임. 번호가 없으면 문장(…바랍니다/…주십시오/?)마다 */
export function splitAsks(text: string): string[] {
  const lines = String(text ?? '').replace(/\r/g, '').split('\n').map(s => s.trim()).filter(Boolean);
  let items: string[] = [];
  for (const l of lines) { if (MARK.test(l) || !items.length) items.push(l.replace(MARK, '').trim()); else items[items.length - 1] += ' ' + l; }
  if (items.length <= 1) items = (items[0] ?? '').split(/(?<=바랍니다\.?|주십시오\.?|주세요\.?|[?？]|[가-힣][.。])\s+/).map(s => s.trim()).filter(Boolean);
  return items.filter(s => s.replace(/\s/g, '').length >= 4);
}
const GENERIC = new Set(['Q04']);   /* '이유·사유·소명'은 거의 모든 요청에 나와, 다른 질문이 맞으면 뺀다 */
/** 맨 바깥 '|' 로만 나눔 — '매출.*(신고|누락)' 같은 괄호 안 '|' 는 그대로 */
const alts = (kw: string) => { const o: string[] = []; let d = 0, b = ''; for (const ch of kw) { if (ch === '(') d++; else if (ch === ')') d--; if (ch === '|' && d === 0) { o.push(b); b = ''; } else b += ch; } o.push(b); return o.filter(Boolean); };
const score = (t: string, q: PersuadeQ) => alts(q.kw ?? '').reduce((n, a) => { try { return n + (new RegExp(a).test(t) ? 1 : 0); } catch { return n; } }, 0);
/** 항목마다 질문 은행의 가장 가까운 질문(같은 점수면 둘까지). 맞는 질문이 없고 머리말·인사 줄이면 항목에서 뺀다 */
export function matchAsks(text: string, Q: PersuadeQ[], all = false): Ask[] {
  const out: Ask[] = [];
  for (const t of splitAsks(text)) {
    let sc = Q.map(q => ({ q, s: score(t, q) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
    if (sc.some(x => !GENERIC.has(x.q.id))) sc = sc.filter(x => !GENERIC.has(x.q.id));
    const best = sc[0]?.s ?? 0; const qs = (all ? sc : sc.filter(x => x.s === best)).slice(0, all ? 3 : 2).map(x => x.q);   /* 통지서 이유는 한 문장에 쟁점이 여럿이라(관람석·강습) 맞는 것 모두 */
    if (!qs.length && PREAMBLE.test(t)) continue;
    out.push({ t, qs });
  }
  return out;
}

const FAC_Q = new Set(['Q09', 'Q10', 'Q11', 'Q12', 'Q13', 'Q14', 'Q15', 'Q17', 'Q18', 'Q19', 'Q20', 'Q20a', 'Q21', 'Q22']);
const ROW_Q = new Set(['Q05', 'Q06', 'Q08', 'Q16', 'Q25', 'Q26']);
const CELL_Q = new Set(['Q03', 'Q06', 'Q07']);
/* 질문마다 볼 시설(관람석·공원·강습은 체육시설만, 면적·안분은 나눈 시설만)과 시설 확인 문장(분기 07 의 '이 시설 확인')에서 고를 낱말 */
const FAC_PICK: Record<string, (f: Gathered['facs'][number]) => boolean> = { Q12: f => /체육/.test(f.type), Q13: f => /체육/.test(f.type), Q14: f => /체육/.test(f.type), Q19: f => !!f.share && !/^전액/.test(f.share), Q20: f => !!f.share && !/^전액/.test(f.share), Q20a: f => /공급가액 비율/.test(f.share), Q21: f => !!f.share && !/^전액/.test(f.share) };
const CHK_KW: Record<string, RegExp> = { Q09: /사용료|조례|요금|과세/, Q10: /매출|신고|사용료|세입|실적/, Q11: /무료|무상|개방|운영/, Q12: /관람석|경기장/, Q13: /공원|도시계획/, Q14: /강좌|수강|강습|교육/, Q15: /개관|준공|사업자등록/, Q18: /위탁|수탁|민간|재단/, Q19: /면적|도면|비율/, Q21: /면적|비율|정산/ };
const cut = (s: string, n = 400) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };
/** 그 분기 값 — 질문 종류에 따라 시설·세금계산서·고친 칸. 판단 기준은 시설 유형마다 한 번(cond: false 면 생략 — 불복 이유서는 시설별로 따로 적음) */
function facts(it: QItem, g: Gathered, qs: PersuadeQ[], only?: string[], cond = true): string[] {
  const L: string[] = []; const ids = [...new Set(qs.map(q => q.id))];
  if (ids.includes('Q02')) { const [y, h] = it.c.k.split('-').map(Number); L.push(`이 과세기간의 경정청구 기한: ${koDate(h === 1 ? `${y + 5}-07-25` : `${y + 6}-01-25`)}`); }
  if (ids.some(i => CELL_Q.has(i))) for (const x of it.c.cells) if (x.before != null && x.after != null && x.before !== x.after) L.push(`(${x.n}) ${x.label}: 당초 ${fmt(x.before)}원 → 경정 후 ${fmt(x.after)}원`);
  if (ids.some(i => FAC_Q.has(i))) {
    const pick = ids.map(i => FAC_PICK[i]).filter(Boolean); const kw = ids.map(i => CHK_KW[i]).filter(Boolean);
    const F = g.facs.filter(f => (!only?.length || only.includes(f.fac)) && (!pick.length || pick.some(fn => fn(f))));
    const conds = new Map<string, string>();
    for (const f of F) { L.push(`${f.fac} — ${[f.type && `${f.type}(${f.status})`, f.share && `과세 몫 ${f.share}`, f.claim ? `공제로 옮기는 세액 ${fmt(f.claim)}원${f.n ? `(${f.n}건)` : ''}` : ''].filter(Boolean).join(' · ')}`);
      if (kw.length) for (const m of (f.law ?? '').matchAll(/\[이 시설 확인\]\s*([^\n]+)/g)) if (kw.some(r => r.test(m[1]))) L.push(`  확인: ${cut(m[1], 500)}`);
      if (cond && f.type && f.cond && !conds.has(f.type)) conds.set(f.type, f.cond); }
    if (!F.length) L.push('이 질문에 해당하는 시설은 이 과세기간 청구에 없습니다.');
    for (const [t, c] of conds) L.push(`판단 기준(${t}): ${cut(c, 700)}`);
  }
  if (ids.some(i => ROW_Q.has(i))) { const R = (it.q?.rows ?? []).filter(r => r.claim > 0 && (!only?.length || only.includes(r.fac)));
    if (R.length) { L.push(`공제로 옮기는 세금계산서 ${fmt(R.length)}건, 세액 ${fmt(R.reduce((n, r) => n + r.tax, 0))}원 중 공제로 옮기는 세액 ${fmt(R.reduce((n, r) => n + r.claim, 0))}원(건별 목록: 06 「세금계산서별 근거」 시트)`);
      for (const r of [...R].sort((a, b) => b.claim - a.claim).slice(0, 5)) L.push(`  ${r.d} ${r.sup} — ${cut(r.desc, 60)} · 세액 ${fmt(r.tax)}원 → ${r.fac}`); } }
  return L;
}
const blank = (s: string) => (s.match(/\[확인 후 기재[^\]]*\]/g) ?? []);

/* ── 2 보완 요청 회신 ── */
export type AnsFn = (id: string) => string | null;
const ansOf = (q: PersuadeQ, af?: AnsFn) => qmap(af?.(q.id) ?? q.answer);
export async function replyFiles(it: QItem, org: string, reg: string, tr: QTrack, ev: EvidCtx, today: string, af?: AnsFn): Promise<{ name: string; data: string | Uint8Array }[]> {
  const D: Data = ev.D; const Q = D.rules.persuade?.questions ?? []; const g = evidGather(it, org, ev);
  const asks = matchAsks(tr.ask ?? '', Q);
  const { p, table } = await import('./pdf'); const { buildDocx } = await import('./company_docx');
  const B: ReturnType<typeof p>[] = [];
  B.push(p('title', ['부가가치세 경정청구 자료 보완 요청에 대한 회신', 'title']));
  B.push(table([['청구인', `${org}${reg ? ` (사업자등록번호 ${reg})` : ''}`], ['대상', `${it.label} 경정청구${tr.sent ? ` — ${koDate(tr.sent)} 청구` : ''}${tr.rcpt ? `, 접수번호 ${tr.rcpt}` : ''}`],
    ['요청 받은 날', tr.askD ? koDate(tr.askD) : ''], ['회신 날짜', koDate(today)]], { head: false, widths: [1, 4] }));
  B.push(p('body', ['요청하신 사항을 아래와 같이 회신합니다.', 'body']));
  B.push(p('h3', ['1. 요청 사항별 회신', 'h3']));
  const att = new Set<string>(); const fill: string[] = [];
  asks.forEach((a, i) => {
    const ans = a.qs.length ? a.qs.map(q => ansOf(q, af)).join(' ') : '[확인 후 기재: 요청하신 자료와 설명]';
    const basis = [...new Set(a.qs.map(q => q.basis).filter(Boolean))].join(' / ');
    for (const q of a.qs) for (const e of qmap(q.evid).split(/[,·]\s*(?![^()]*\))/).map(s => s.trim()).filter(Boolean)) att.add(e);
    const fx = facts(it, g, a.qs);
    B.push(table([['요청 ' + (i + 1), a.t], ['회신', ans], ...(fx.length ? [['이 과세기간 내용', fx.join('\n')]] : []), ...(basis ? [['근거', basis]] : [])], { head: false, widths: [1, 5] }));
    B.push(p('spacer', ['', 'body']));
    fill.push(...blank(ans).map(b => `요청 ${i + 1}: ${b}`));
  });
  if (!asks.length) B.push(p('body', ['[확인 후 기재: 세무서 요청 내용을 화면의 「보완 요청」 칸에 붙여넣은 뒤 다시 받기]', 'body']));
  B.push(p('h3', ['2. 붙임', 'h3']));
  const attL = [...att]; (attL.length ? attL : ['같은 분기 서류 묶음 01 경정청구서와 첨부서류', '06 경정내용·근거법령·판례·국세청회신']).forEach((x, i) => B.push(p('body', [`${i + 1}. ${x}`, 'body'])));
  const docx = new Uint8Array(await (await buildDocx(B, '경정청구 자료 보완 요청 회신')).arrayBuffer());
  /* 작성 안내(기관 안에서만) */
  const G: string[] = [`${it.label} — 세무서 보완 요청 회신 작성 안내 (${org})`, '이 파일은 세무서에 내지 않습니다.', ''];
  if (tr.askDue) { const l = daysLeft(tr.askDue, today); G.push(`회신 기한: ${koDate(tr.askDue)}${l >= 0 ? ` (D-${l})` : ' (지남)'}`, ''); }
  G.push('■ 요청 항목과 맞춘 질문', ...asks.flatMap((a, i) => [`${i + 1}. ${cut(a.t, 160)}`, ...(a.qs.length ? a.qs.map(q => `   → ${q.id} ${q.q}${q.need ? `\n      준비할 것: ${q.need}` : ''}${q.fallback ? `\n      못 갖추면: ${q.fallback}` : ''}`) : ['   → 질문 은행에 없는 요청입니다. 요청한 자료를 붙이고 회신 칸에 한두 줄로 적습니다.']), '']));
  G.push('■ 적어 넣을 곳', ...(fill.length ? fill.map(s => `  ${s}`) : ['  없음 — 회신서를 읽고 사실과 다르면 고쳐 적습니다.']), '');
  G.push('■ 순서', '1. 1_회신서(Word)를 열어 요청마다 회신 칸을 읽고, [확인 후 기재] 칸을 채웁니다.', '2. 붙임은 이 분기 서류 묶음에 있는 파일입니다(07 증빙 압축파일은 요구한 것만 꺼내 냄).',
    '3. 세무서가 알려 준 방법(홈택스 또는 서면)으로 냅니다.', '4. 앱의 분기 카드 「제출 뒤 기록」에서 「회신 보냄(오늘)」을 누릅니다.', '',
    '참고: 세무서는 청구를 받은 날부터 2개월 안에 결과를 알려야 합니다(국세기본법 제45조의2 제3항). 보완 요청이 이 기간을 멈춘다는 규정은 같은 조에 없습니다.');
  const base = `보완요청_회신_${it.folder}`;
  return [{ name: `${base}/1_보완요청_회신서(세무서에_냄).docx`, data: docx }, { name: `${base}/2_작성_안내(내지_않음).txt`, data: G.join('\r\n') }];
}

/* ── 3 일부 인정·거부 뒤 불복 ── */
const LAWFULL: Record<string, string> = { act: '부가가치세법', decree: '부가가치세법 시행령', rule: '부가가치세법 시행규칙', basic: '국세기본법', special: '조세특례제한법', special_decree: '조세특례제한법 시행령', waste: '폐기물관리법' };
/** 다툴 금액 — 거부면 청구 전액, 일부 인정이면 청구 − 인정(인정액을 안 적었으면 null) */
export const disputed = (it: QItem, tr: QTrack): number | null => tr.res === 'deny' ? it.c.delta : tr.res === 'part' ? (tr.resAmt != null ? Math.max(0, it.c.delta - tr.resAmt) : null) : null;
export async function appealFiles(it: QItem, org: string, reg: string, tr: QTrack, ev: EvidCtx, today: string, sameRisk: string[], af?: AnsFn): Promise<{ name: string; data: string | Uint8Array }[]> {
  const D: Data = ev.D; const Q = D.rules.persuade?.questions ?? []; const g = evidGather(it, org, ev);
  const facs = tr.facs ?? []; const amt = disputed(it, tr); const ad = tr.resD ? dateAdd(tr.resD, 0, 90) : '';
  const asks = matchAsks(tr.why ?? '', Q, true);
  const G: string[] = [`${it.label} — 일부 인정·거부 뒤 불복 길과 기한 (${org})`, '이 파일은 세무서에 내지 않습니다. 조문은 국세기본법 현행 원문(국가법령정보센터)으로 대조했습니다.', '',
    '■ 지금 상태', `  결과: ${tr.res ? RES_LABEL[tr.res] : '—'}${tr.resD ? ` · 통지 받은 날 ${koDate(tr.resD)}` : ''}`, `  청구 세액 ${fmt(it.c.delta)}원${tr.resAmt != null ? ` · 인정 ${fmt(tr.resAmt)}원` : ''}${amt != null ? ` · 다툴 수 있는 세액 ${fmt(amt)}원` : ' · 인정된 금액을 적으면 다툴 세액이 나옵니다'}`,
    ...(facs.length ? [`  판단이 달라진 시설: ${facs.join(', ')}`] : ['  판단이 달라진 시설: 고르지 않음 — 분기 카드에서 고르면 그 시설 근거만 이유서에 넣습니다']),
    `  불복 기한: ${ad ? `${koDate(ad)}${daysLeft(ad, today) >= 0 ? ` (D-${daysLeft(ad, today)})` : ' (지남)'}` : '통지 받은 날을 적으면 나옵니다'} — 통지 받은 날부터 90일(제61조 제1항·제66조 제6항·제68조 제1항)`, '',
    '■ 고를 수 있는 길',
    '  ① 이의신청(하지 않아도 됨) — 처분한 세무서장에게, 또는 세무서장을 거쳐 관할 지방국세청장에게(제55조 제3항, 제66조 제1항).',
    '     결정은 받은 날부터 30일(의견서에 항변하면 60일) 안(제66조 제7항). 결정 통지를 받은 날부터 90일 안에 심사청구나 심판청구를 할 수 있습니다(제61조 제2항, 제68조 제2항).',
    '  ② 심사청구 — 처분한 세무서장을 거쳐 국세청장에게(제61조 제1항, 제62조 제1항). 결정은 받은 날부터 90일 안(제65조 제2항).',
    '  ③ 심판청구 — 처분한 세무서장이나 조세심판원장에게(제68조 제1항, 제69조 제1항). 결정 기간은 심사청구와 같이 90일(제80조의2, 제65조 제2항).',
    '  ※ 같은 처분에 심사청구와 심판청구를 함께 낼 수 없습니다(제55조 제9항). 행정소송은 심사·심판 결정 통지를 받은 날부터 90일 안(제56조 제2항·제3항).',
    '  ※ 「감사원법」에 따른 심사청구도 같은 조문(제45조의2 제3항)이 길로 적고 있습니다.', '',
    '■ 할 일', '  1. 통지서의 이유를 분기 카드 「통지서 이유」 칸에 붙여넣고 이 묶음을 다시 받습니다(이유서 3절이 그 이유에 맞춰집니다).',
    '  2. 2_불복이유서(초안)를 읽고 [확인 후 기재] 칸을 채웁니다. 길(①②③)을 고르고 그 길의 청구서 서식에 옮깁니다.',
    '  3. 붙임은 이 분기 서류 묶음 01·06·07 입니다. 세무서가 처분 이유로 든 사실에 맞는 증빙을 07 에서 꺼냅니다.',
    '  4. 기한 안에 냅니다. 우편으로 기한까지 보낸 청구서는 늦게 닿아도 기한 안에 낸 것으로 봅니다(제61조 제3항).',
    ...(sameRisk.length ? ['', '■ 같은 시설이 든 아직 안 낸 분기', ...sameRisk.map(s => `  ${s}`), '  분기 카드 위 알림의 「아직 안 낸 분기에서 이 시설 빼고 다시 계산」으로 뺄 수 있습니다. 근거가 있으면 그대로 내고 불복으로 다툴 수도 있습니다.'] : [])];
  const { p, table } = await import('./pdf'); const { buildDocx } = await import('./company_docx');
  const B: ReturnType<typeof p>[] = [];
  B.push(p('title', ['불복 이유서(초안)', 'title']), p('kicker', ['이의신청·심사청구·심판청구 서식의 「불복 이유」에 옮겨 적습니다.', 'kicker']));
  B.push(p('h3', ['1. 처분 내용', 'h3']));
  B.push(table([['청구인', `${org}${reg ? ` (사업자등록번호 ${reg})` : ''}`], ['대상', `${it.label} 부가가치세 경정청구${tr.sent ? ` (${koDate(tr.sent)} 청구${tr.rcpt ? `, 접수번호 ${tr.rcpt}` : ''})` : ''}`],
    ['처분', `${tr.res ? RES_LABEL[tr.res] : ''}${tr.resD ? ` — ${koDate(tr.resD)} 통지 받음` : ''}`], ['청구 세액', `${fmt(it.c.delta)}원`], ...(tr.resAmt != null ? [['인정 세액', `${fmt(tr.resAmt)}원`]] : []),
    ['불복하는 세액', amt != null ? `${fmt(amt)}원` : '[확인 후 기재: 청구 세액 − 인정 세액]'], ...(facs.length ? [['해당 시설', facs.join(', ')]] : [])], { head: false, widths: [1, 4] }));
  B.push(p('h3', ['2. 처분 이유(통지서)', 'h3']), p('body', [tr.why?.trim() || '[확인 후 기재: 통지서의 이유를 그대로 옮겨 적기]', 'body']));
  B.push(p('h3', ['3. 청구인 주장', 'h3']));
  const hits = asks.filter(a => a.qs.length);
  if (hits.length) hits.forEach((a, i) => { const fx = facts(it, g, a.qs, facs, false);
    const own = a.qs.map(q => af?.(q.id)).filter((x): x is string => !!x).map(qmap);
    B.push(table([['처분 이유 ' + (i + 1), a.t], ['쟁점', a.qs.map(q => q.q).join(' / ')], ['주장', own.length ? own.join(' ') : '[확인 후 기재: 이 이유에 대한 주장 — 아래 사실·근거와 시설별 판단 기준을 바탕으로]'], ...(fx.length ? [['사실', fx.join('\n')]] : []), ['근거', [...new Set(a.qs.map(q => q.basis))].join(' / ')]], { head: false, widths: [1, 5] })); B.push(p('spacer', ['', 'body'])); });
  else B.push(p('body', ['[확인 후 기재: 통지서 이유에 대한 주장 — 「통지서 이유」 칸을 채우면 맞는 답 초안이 들어갑니다]', 'body']));
  const F = g.facs.filter(f => !facs.length || facs.includes(f.fac));
  for (const f of F) { B.push(p('body', [`● ${f.fac}${f.type ? ` — ${f.type}(${f.status})` : ''}${f.claim ? ` · 공제로 옮긴 세액 ${fmt(f.claim)}원` : ''}`, 'body']));
    if (f.share) B.push(p('body', [`과세 몫: ${f.share}`, 'body'])); if (f.cond) B.push(p('body', [`판단 기준: ${cut(f.cond, 600)}`, 'body'])); if (f.law) B.push(p('body', [cut(f.law, 1200), 'body'])); }
  B.push(p('h3', ['4. 관계 법령', 'h3']));
  g.arts.forEach(a => B.push(p('body', [`${LAWFULL[a.law] ?? a.law} ${a.art}`, 'body'])));
  if (g.R.length) { B.push(p('h3', ['5. 국세청 회신·판례', 'h3'])); for (const r of g.R) B.push(p('body', [`${r.no} — ${r.title}: ${cut(r.gist, 400)}`, 'body'])); }
  B.push(p('h3', [`${g.R.length ? 6 : 5}. 붙임`, 'h3']));
  ['경정청구서와 첨부서류(같은 분기 묶음 01)', '경정 내용·근거 법령·판례·국세청 회신(06)', '세무서가 처분 이유로 든 사실에 맞는 증빙(07 에서 골라)'].forEach((x, i) => B.push(p('body', [`${i + 1}. ${x}`, 'body'])));
  const docx = new Uint8Array(await (await buildDocx(B, '불복 이유서(초안)')).arrayBuffer());
  const base = `불복준비_${it.folder}`;
  return [{ name: `${base}/1_불복_길과_기한(내지_않음).txt`, data: G.join('\r\n') }, { name: `${base}/2_불복이유서(초안).docx`, data: docx }];
}
