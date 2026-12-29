// 지자체 전용 사이트(VAT_SITE=1 VAT_GOV=<키> 빌드, deploy_vat_gov.yml) 확인 시험 — 열면 그 지자체로 바로 시작하는지, 다른 지자체 자료·고르기가 없는지, 신고서를 놓으면 금액이 나오는지.
// 쓰는 법: (cd out && python3 -m http.server 4401 &) ; node scripts/vat_gov_site_test.mjs --base http://localhost:4401 --gov suseong
import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path';
const args = process.argv.slice(2); const arg = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const base = arg('--base', 'http://localhost:4401'); const gov = arg('--gov', 'suseong');
const FX = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'hometax', 'dalseong5y'); const files = fs.readdirSync(FX).sort().slice(0, 2).map(f => path.join(FX, f));
const browser = await chromium.launch(process.env.PLAYWRIGHT_BROWSERS_PATH ? {} : { executablePath: '/opt/pw-browsers/chromium' }).catch(() => chromium.launch());
let fail = 0; const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? ' — ' + info : ''}`); if (!cond) fail++; };
const pg = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
const bad = []; pg.on('response', r => { if (r.status() >= 400 && !/favicon/.test(r.url())) bad.push(`${r.status()} ${r.url()}`); });
const errs = []; pg.on('pageerror', e => errs.push(String(e)));
await pg.goto(base + '/vat/review/');   // 새 브라우저(저장 없음) — 열자마자 startFromLink 가 설정을 만들고 한 번 다시 연다
for (let i = 0; i < 40; i++) { await pg.waitForTimeout(500); try { if (await pg.evaluate(() => !!localStorage.getItem('vat-org-v1') && document.readyState === 'complete')) break; } catch { /* 다시 여는 중 */ } }
await pg.waitForLoadState('load'); await pg.waitForTimeout(2000);
const D = await pg.evaluate(() => JSON.parse(document.getElementById('vat-data')?.textContent || '{}'));
ok('G1 lock 값', D.lock === gov, D.lock);
ok('G2 지자체 프로필·예시 설정이 그 지자체만', (D.govs ?? []).length === 1 && D.govs[0].key === gov && (D.presets ?? []).every(p => p.key === gov), `govs ${(D.govs ?? []).map(g => g.key)} presets ${(D.presets ?? []).map(p => p.key)}`);
const org = await pg.evaluate(() => JSON.parse(localStorage.getItem('vat-org-v1') || 'null'));
const name = D.govs?.[0]?.name ?? '';
ok('G3 열자마자 그 지자체 기관 설정', !!org && org.org === name && org.facilities.length > 0, org ? `${org.org} 시설 ${org.facilities.length}곳` : '없음');
const h1 = await pg.textContent('h1'); ok('G4 제목에 지자체 이름', h1.includes(name.replace(/^대구광역시 /, '')), h1);
const sel = await pg.$$eval('[data-qs-sel] option', os => os.map(o => o.textContent)); ok('G5 다른 기관 고르기 없음', sel.every(t => !/그 밖의 기관/.test(t)) && sel.filter(t => /대구광역시|구 —|군 —/.test(t)).length <= 1, sel.join(' | '));
ok('G6 처음부터 다시 단추', (await pg.locator('[data-ctx-switch]').textContent()) === '처음부터 다시');
const idx = await pg.evaluate(async () => (await (await fetch('/vat-expense/index.json')).json()).govs.map(g => g.key));
ok('G7 공개 지출 목록이 그 지자체만', idx.every(k => k === gov), idx.join(','));
const rev = await pg.evaluate(async () => (await (await fetch('/vat-revenue.json')).json()).govs.map(g => g.key));
ok('G8 세입예산서가 그 지자체만', rev.every(k => k === gov), rev.join(','));
/* 지자체 맞춤 '먼저 볼 곳'(govs.yml focus) — 묶음이 있는 지자체만 */
if ((D.govs?.[0]?.focus ?? []).length) {
  /* G33 자료 올리기 전에도 감사 지적 점검이 첫 화면에(운영자 2026-12-07 '달성군은 산림조합 자료 잘 보이게 바꿔') — 나라장터 계약 면세 범위 부가세 상한 1천만 원 넘는 지자체만 */
  { const big = (D.govs?.[0]?.audit ?? []).some(c => (c.ctrp ?? []).filter(q => q.sure === true).reduce((n, q) => n + Math.floor(q.amt / 11), 0) >= 10000000);
    const t = (await pg.textContent('#rf-aud-top').catch(() => '')) ?? ''; if (big) { await pg.click('#rf-aud-top [data-aud-go]'); await pg.waitForTimeout(400); const opened = await pg.evaluate(() => !!document.getElementById('rf-audit')?.open && [...document.querySelectorAll('.rf-s1-info')].every(d => d.open)); ok('G33 감사 지적 점검 한 줄이 접힌 기관 정보 밖에 — 누르면 펼침', /돌려받을 돈/.test(t) && /최대/.test(t) && /원/.test(t) && opened, `${t.replace(/\s+/g, ' ').slice(0, 90)} · 펼침 ${opened}`); await pg.evaluate(() => document.querySelectorAll('.rf-s1-info, #rf-audit').forEach(d => { d.open = false; })); } else ok('G33 감사 지적 한 줄 없음(계약 면세 범위 작음)', !t, t.slice(0, 60)); }
  ok('G11b 먼저 볼 곳은 처음에 접힘(3차 UX)', await pg.evaluate(() => !document.getElementById('rf-focus')?.open), ''); await pg.evaluate(() => { document.querySelectorAll('.rf-s1-info').forEach(x => { x.open = true; }); const d = document.getElementById('rf-focus'); if (d) d.open = true; });   /* 자료를 올리기 전에는 기관 정보(먼저 볼 곳 포함)가 한 줄로 접혀 있음(2026-12-04) */
  const g = await pg.$$eval('#rf-focus .rf-focus-g', els => els.length);
  ok('G11 먼저 볼 곳 묶음', g >= 2 && await pg.locator('#rf-focus').isVisible(), `${g}묶음`);
  const own = await pg.evaluate(() => JSON.parse(localStorage.getItem('vat-org-v1') || '{}').facilities.filter(f => f.run === 'entrusted_own').length);
  const shown = await pg.$$eval('#rf-focus > details li', els => els.length);   // 시설 줄 안 「법 규정·국세청 회신」 상자는 빼고 '신고에 넣지 않는 곳' 목록만
  ok('G12 신고에 넣지 않는 곳 = 수탁기관 자기 사업 시설', shown === own && (own > 0 || !D.govs[0].exclude_note), `${shown}/${own}`);   // exclude_note 를 둔 지자체는 그런 시설이 있어야 한다
  { const want = (D.presets ?? []).flatMap(p => p.facilities.filter(f => f.law)).length;   /* 예시 설정 law(법 규정·국세청 회신) → 시설 줄 아래 상자, 매입세액 줄 포함(2026-12-03) */
    if (want) { const L = await pg.$$eval('#rf-focus .rf-law', els => els.map(e => e.textContent ?? ''));
      ok('G21 시설별 법 규정·국세청 회신 상자 — 매입세액 줄·국세청 답변대로면 매출세액 환급', L.length >= 1 && L.every(t => /매입세액/.test(t) && /국세청/.test(t)) && L.some(t => /매출세액/.test(t)), `${L.length}/${want}`); } }
  { const hid = await pg.$$eval('#rf-focus .rf-area[hidden]', els => els.filter(el => getComputedStyle(el).display === 'none').length);   /* hidden 이 CSS 에 덮여 보이던 것(2026-12-03) — 실제로 안 보이는지 */ const areaRe = (D.govs[0].focus ?? []).filter(g => g.area).map(g => new RegExp(g.match).source); const conf = await pg.evaluate(R => JSON.parse(localStorage.getItem('vat-org-v1') || '{}').facilities.filter(f => f.confirmed?.area && !f.sub && R.some(r => new RegExp(r).test(f.name))).length, areaRe);   /* 면적 칸은 면적 묶음(focus area) 시설에만 — 다른 묶음(캠핑장)의 면적 확인 시설은 세지 않음(2026-12-06 달서구) */
    ok('G13b 기관이 면적을 확인한 시설은 면적 칸 숨김·확인값 표시', (conf === 0 || (hid > 0 && await pg.locator('#rf-focus .vbadge.ok').count() > 0)), `${hid}/${conf}`);
    const ob = pg.locator('#rf-focus [data-area-open]').first(); if (await ob.count()) await ob.click(); }
  const box = pg.locator('#rf-focus li > .rf-area:not([hidden])').first();   /* 과세기간별 시설의 '면적도 넣기(선택)' 칸(접힘)은 빼고 */
  if (!(D.govs[0].focus ?? []).some(g => g.area)) { /* 면적 나누기 묶음이 없는 지자체 */ } else if (await box.count()) {
    const fid = await box.getAttribute('data-fid');
    await box.locator('[data-area-tot]').fill('1000'); await box.locator('[data-area-tax]').fill('250');
    await Promise.all([pg.waitForLoadState('load'), box.locator('[data-area-go]').click()]); await pg.waitForTimeout(2500);
    const sh = await pg.evaluate(id => JSON.parse(localStorage.getItem('vat-org-v1') || '{}').facilities.find(f => f.id === id)?.share, fid);
    const lab = await pg.locator(`#rf-focus .rf-area[data-fid="${fid}"]`).evaluate(el => el.parentElement.textContent);
    ok('G13 면적 두 칸 → 과세 몫 25% 저장·표시', sh === 0.25 && /25%/.test(lab), `share ${sh}`);
  } else ok('G13 면적 칸', false, '없음');
  /* G17 과세기간별 공급가액 칸(예시 설정 period_split — 대구스타디움 공연 대관, 2026-12-02): 넣으면 그 기간 비율 저장·표시 */
  { const pb = pg.locator('#rf-focus .rf-period').first();
    if (await pb.count()) { await pg.evaluate(() => { const d = document.getElementById('rf-focus'); if (d) d.open = true; document.querySelectorAll('#rf-focus .rf-period').forEach(x => { x.open = true; }); });
      const fid = await pb.getAttribute('data-fid'); const k = await pb.locator('[data-ps-tax]').first().getAttribute('data-ps-tax');
      await pb.locator('[data-ps-tax]').first().fill('900'); await pb.locator('[data-ps-ex]').first().fill('100');
      await Promise.all([pg.waitForLoadState('load'), pb.locator('[data-ps-go]').click()]); await pg.waitForTimeout(2500);
      const ps = await pg.evaluate(id => JSON.parse(localStorage.getItem('vat-org-v1') || '{}').facilities.find(f => f.id === id)?.psplit, fid);
      const lab = await pg.locator(`#rf-focus .rf-period[data-fid="${fid}"]`).evaluate(el => el.parentElement.textContent);
      const nps = Object.keys(ps ?? {}).length;   /* 예시 설정에 결산서 값(period_values)이 이미 있으면 그만큼 더 — 넣은 기간 수 그대로(2026-12-06 달서구·남구) */
      ok('G17 과세기간별 공급가액 칸 → 그 기간 값 저장·「N개 기간 입력」 표시', ps?.[k]?.tax === 900 && ps?.[k]?.ex === 100 && new RegExp(`${nps}개 기간 입력`).test(lab), JSON.stringify(ps));
    } }
  /* G18 근거 없는 비율 정리(2026-12-02): 과세기간별 시설은 예시 설정의 수입 이름을 칸 머리에, 면적을 모르는 시설은 '면적 넣기 전 — 청구하지 않음', 위탁 예정 시설은 표시 */
  { const o = await pg.evaluate(() => JSON.parse(localStorage.getItem('vat-org-v1') || '{}')); const ft = await pg.evaluate(() => { const d = document.getElementById('rf-focus'); return d ? d.textContent.replace(/\s+/g, ' ') : ''; });
    const pl = (o.facilities ?? []).filter(f => f.pmode && f.plabel); const z = (o.facilities ?? []).filter(f => f.share === 0 && !f.confirmed?.area && !Object.values(f.answers ?? {}).some(x => !x.auto));   /* 기관이 '사용료 없음'으로 확인해 0 으로 둔 시설(confirmed.area)은 면적 칸이 아니라 확인 문장 — 2026-12-08 수성유원지 */ const en = (o.facilities ?? []).filter(f => f.entrust_plan);
    const shown = (f) => ft.includes(f.name);
    const okPl = pl.filter(shown).every(f => ft.includes(f.plabel.tax)); const okZ = !z.some(shown) || /면적 넣기 전 — 청구하지 않음/.test(ft); const okE = !en.some(shown) || /위탁 예정/.test(ft);
    ok('G18 과세기간별 수입 이름·면적 넣기 전 청구 안 함·위탁 예정 표시', okPl && okZ && okE, `plabel ${pl.length} · share0 ${z.length} · 위탁 ${en.length}`); }
}
/* G20 바뀐 것 알림(govs.yml news, 2026-12-03): 처음엔 펼침 → 「확인했어요」 → 다시 열면 접힌 한 줄 */
if ((D.govs[0].news ?? []).length) { const o1 = await pg.evaluate(() => document.getElementById('rf-news')?.open ?? null); const tx = await pg.textContent('#rf-news').catch(() => '');
  await pg.evaluate(() => document.querySelectorAll('.rf-s1-info').forEach(d => { d.open = true; }));   /* 자료를 올리기 전에는 기관 정보가 한 줄로 접혀 있음(2026-12-04) */
  await pg.click('#rf-news-ok'); await pg.reload(); await pg.waitForTimeout(2000); const o2 = await pg.evaluate(() => [document.getElementById('rf-news')?.open, !!document.getElementById('rf-news-ok')]);
  ok('G20 바뀐 것 알림 — 처음 펼침·확인 뒤 접힘', o1 === true && /바뀐 것/.test(tx ?? '') && o2[0] === false && o2[1] === false, JSON.stringify([o1, o2])); }
/* G24 기관에서 받아 올릴 자료(govs.yml upload, 2026-12-04): ② 맨 위 목록·제목, 올리면 '반영' 표시 */
const UP = D.govs[0].upload ?? [];
if (UP.length) { const h2 = await pg.textContent('#rf-go2-h'); const li = await pg.$$eval('#rf-need ol.rf-need-l > li', ls => ls.length); const s1 = await pg.evaluate(() => !!document.querySelector('#rf-s1-body .rf-s1-info'));
  ok('G24 담당자 자료 목록 — 제목·항목 수·기관 정보 접힘', /보내 주신 자료 그대로 올리기|가지고 계신 자료 올리기/.test(h2 ?? '') && li >= UP.length + 2 && /업체별 합계/.test(await pg.textContent('#rf-need') ?? '') && /6월·12월/.test(await pg.textContent('#rf-need') ?? '') && s1, `${h2} · ${li}/${UP.length}+공통 · 접힘 ${s1}`); }
await pg.setInputFiles('#rf-all-file', files); await pg.waitForTimeout(3500);
if (UP.length) { const t = await pg.textContent('#rf-need'); ok('G24b 올린 뒤 반영 표시', /반영/.test(t ?? '') && /결과에 반영했습니다/.test(t ?? ''), (t ?? '').replace(/\s+/g, ' ').slice(0, 80)); }
/* G32 업체별 합계(홈택스 매입처별 세금계산서합계표, 2026-12-06 운영자 '다른 지자체에 요구할 자료'): 놓으면 업체별 합계로 읽고 ② 목록에 과세기간·업체 수 */
if (UP.length) { await pg.setInputFiles('#rf-all-file', [path.join(path.dirname(FX), 'sumlist_2023_1.csv')]); await pg.waitForTimeout(3000);
  const t = (await pg.textContent('#rf-need') ?? '').replace(/\s+/g, ' '); const fl = (await pg.textContent('#rf-all-list').catch(() => '')) ?? '';
  ok('G32 업체별 합계 읽기 — 2023년 제1기·업체 2곳', /업체 2곳/.test(t) && /업체별 합계/.test(fl + t), t.slice(t.indexOf('업체별 합계'), t.indexOf('업체별 합계') + 120)); }
const amt = await pg.textContent('#rf-sum-amt').catch(() => ''); const sum = await pg.textContent('#rf-sum').catch(() => ''); ok('G9 신고서를 놓으면 결과 문장', /\d원/.test(amt ?? '') && (sum ?? '').includes(name.replace(/^대구광역시 /, '')), `${amt} · ${(sum ?? '').replace(/\s+/g, ' ').slice(0, 60)}`);
/* G27 신고서를 올리면 감사 지적 점검마다 '올린 신고서 대조' 줄(세입 처리 점검은 모든 지자체) — 2026-12-06 */
{ const au = await pg.evaluate(() => ({ n: document.querySelectorAll('#rf-audit .rf-audit-l > li').length, f: [...document.querySelectorAll('#rf-audit .rf-audit-f')].map(x => x.textContent.slice(0, 60)) }));
  ok('G27 신고서 올린 뒤 감사 지적 대조 줄', au.n >= 1 && au.f.length >= 1 && au.f.some(t => /환급|세입 처리/.test(t)), JSON.stringify(au).slice(0, 300)); }
{ const t = await pg.textContent('#rf-mytodo').catch(() => ''); const n = await pg.locator('#rf-mytodo .rf-mytodo-l > li').count(); ok('G19 결과 아래 \'○○ 담당자가 할 일\' 목록(남은 일·바로 가기)', /담당자가 할 일/.test(t ?? '') && n >= 3 && /돌려받는 신청 내기/.test(t ?? ''), `${n}개`); }
/* G19b 건물 건립공사(works·이름에 건립)의 공사 내역서를 옛 규칙(v 없음·v 2)으로 나눠 둔 저장분이 있으면 '공사 내역서 다시 올리기' 할 일(2026-12-07 공종별 규칙 v 3) */
{ const bf = await pg.evaluate(() => { const o = JSON.parse(localStorage.getItem('vat-org-v1') || '{}'); const f = (o.facilities || []).find(x => x.works || /건립|신축|증축/.test(x.name)); if (!f) return null;
    localStorage.setItem('vat-works-v1', JSON.stringify({ [f.name]: { src: '시험.xlsx', at: '2026-12-01', area: 0.5, eff: 0.4, wallOk: false, sums: { tax: 1, common: 1, land: 0, free: 0, wall: 0, ovh: 0, skip: 0 }, lines: [{ label: '시험', cls: 'common', amt: 1 }] } })); return f.name; });
  if (bf) { await pg.reload(); await pg.waitForTimeout(3000); const t = (await pg.textContent('#rf-mytodo').catch(() => '')) ?? ''; ok('G19b 옛 규칙으로 나눈 건립공사 내역서 → 다시 올리기 할 일', /공사 내역서 다시 올리기/.test(t) && t.includes(bf.replace(/\(.*?\)/g, '').trim()), `${bf} · ${/공사 내역서 다시 올리기/.test(t)}`);
    await pg.evaluate(() => localStorage.removeItem('vat-works-v1')); await pg.reload(); await pg.waitForTimeout(2500); } }
{ const g = await pg.evaluate(() => ({ files: document.getElementById('rf-files')?.checkVisibility() ?? false, ref: document.getElementById('rf-ref')?.checkVisibility() ?? false, open: !!document.getElementById('rf-qtr')?.open, first: (() => { const q = document.getElementById('rf-qtr'), b = document.getElementById('rf-dl-get'); return !!q && !!b && !!(q.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); })() }));
  ok('G25 결과 = 분기별 금액·서류가 맨 앞에 펼쳐짐, 파일별로 보기·참고는 「검토·고치기」 접힘 안(2026-12-04)', !g.files && !g.ref && g.open && g.first, JSON.stringify(g)); }
/* G23 분기(신고서)별 경정청구 서류(2026-12-03): 펼치면 신고서마다 한 줄 → 받기 = zip(제출 안내·경정청구서~사유서 한 PDF) */
{ await pg.evaluate(() => { const d = document.getElementById('rf-qtr'); if (d) d.open = true; });
  const has = await pg.waitForSelector('#rf-dl-q-0', { timeout: 60000 }).then(() => true).catch(() => false);
  let names = '', xl = {}; if (has) { const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 120000 }), pg.click('#rf-dl-q-0')]); const buf = fs.readFileSync(await dl.path());
    xl = { file: buf.includes(Buffer.from('06_경정내용·근거법령·판례·국세청회신.xlsx')), keep: buf.includes(Buffer.from('08_기관_보관용(세무서_질문_대비·사용료_수입_대조)_내지_않음.xlsx')), sheets: ['경정 내용', '근거 법령', '판례·국세청 회신', '증빙 목록', '세무서가 물으면 답할 것', '사용료 수입 대조'].filter(n => buf.includes(Buffer.from(`name="${n}"`))).length, ver: buf.includes(Buffer.from('계산 버전')), law: buf.includes(Buffer.from('제45조의2')), first: buf.includes(Buffer.from('먼저 신청하고, 증빙은 세무서가 요구하면')), seven: buf.includes(Buffer.from('07_세무서가_요구하면_내는_증빙')) };
    names = ['00_먼저_읽기(제출_순서·기한).txt', '01_경정청구서와_첨부서류(01~05).pdf'].filter(n => buf.includes(Buffer.from(n))).join(','); }
  const n = await pg.locator('.rf-qc').count();
  ok('G23 분기별 경정청구 서류 — 신고서마다 받기(안내·제출서류 PDF)', has && n >= 1 && names.split(',').length === 2, `${n}줄 · ${names}`);
  ok('G23b 분기마다 경정 내용·근거 법령·판례·국세청 회신 엑셀 한 파일(2026-12-04) + 세무서가 물으면 답할 것·사용료 수입 대조 시트(08 기관 보관용, 2026-12-13)·계산 버전(2026-12-08)', xl.file && xl.keep && xl.sheets === 6 && xl.law && xl.ver, JSON.stringify(xl));
  /* G23x 세무서에 내는 06·07 에 기관 안의 글이 없는지(2026-12-13 분기 서류 세 번째 검토 — 운영자 '다시 검토해 할때마다 오류가 있네'): 기관 회신 날짜·조사 메모·사이트 조작 안내·반대 해석·반대 결론 사례(rules.yml adverse) */
  if (has) { const unz = b => { const o = {}; let i = 0; while (i + 30 <= b.length && b.readUInt32LE(i) === 0x04034b50) { const m = b.readUInt16LE(i + 8), cs = b.readUInt32LE(i + 18), nl = b.readUInt16LE(i + 26), xl2 = b.readUInt16LE(i + 28); const nm = b.subarray(i + 30, i + 30 + nl).toString('utf8'), st0 = i + 30 + nl + xl2; o[nm] = m === 0 ? b.subarray(st0, st0 + cs) : null; i = st0 + cs; } return o; };
    const [dl2] = await Promise.all([pg.waitForEvent('download', { timeout: 120000 }), pg.click('#rf-dl-q-0')]); const top = unz(fs.readFileSync(await dl2.path())); let txt = '';
    for (const [n, d] of Object.entries(top)) { if (!d || !/(^|\/)0[67]_/.test(n)) continue; for (const [m, e] of Object.entries(unz(d))) if (e && /\.(xml|txt|csv)$/.test(m) && !/^03_/.test(m)) txt += e.toString('utf8') + '\n'; }
    const yml = fs.readFileSync(path.join(process.cwd(), 'data/vat/rules.yml'), 'utf8'); const adv = [...yml.matchAll(/\n  - id: [^\n]+\n    adverse: true\n(?:    [^\n]*\n)*?    "no": ([^\n(]+)/g)].map(m => m[1].trim());
    const pats = [/회신\(20\d\d-\d\d-\d\d\)/, /세무서가 그렇게 보면/, /청구하면 세무서가/, /먼저 볼 곳/, /조사 메모/, /\[20\d\d-\d\d-\d\d [^\]]*조사\]/, /(넣으|올리|표시하|고르|채우|적으|확인하)세요/, /지금 판단 —/, /세무서가 물으면 답할 것/, /판정은 참고이며 기관의 판단/, /붙임 엑셀/];
    const hit = [...pats.filter(r => r.test(txt)).map(String), ...adv.filter(a => txt.includes(a))];
    ok('G23x 세무서에 내는 06·07 에 기관 안의 글·반대 결론 사례 없음', txt.length > 1000 && !hit.length, JSON.stringify({ len: txt.length, adv, hit })); }
  /* G23d 먼저 신청하고 증빙은 세무서가 요구하면(운영자 2026-12-07): 00 안내에 그 절, 07 파일 이름이 '세무서가 요구하면 내는 증빙' */
  ok('G23d 00 안내 — 먼저 신청, 증빙은 세무서가 요구하면 · 07 이름', xl.first && xl.seven, JSON.stringify({ first: xl.first, seven: xl.seven })); }
/* G23f 신고서 대비 경정 비교 엑셀(운영자 2026-12-08 '비교 엑셸 자료는 앱에서도 다운 받을 수 있게해'): 단추 하나로 5시트 엑셀, 분기 수·합계가 분기 표와 같음 */
{ const has = await pg.locator('#rf-dl-q-cmp').count() > 0; let r = { has, sheets: 0, name: '', n: 0 /* 파일 크기 */, qn: 0 };
  if (has) { const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 120000 }), pg.click('#rf-dl-q-cmp')]); const buf = fs.readFileSync(await dl.path()); r.name = dl.suggestedFilename();
    r.sheets = ['0. 연도별 합계', '1. 전체 분기 금액', '2. 신고서 칸 비교', '3. 분기별 시설 내역', '4. 바뀐 이유와 근거'].filter(n => buf.includes(Buffer.from(`name="${n}"`))).length;
    r.qn = await pg.locator('.rf-qc').count(); r.n = buf.length; }
  ok('G23f 신고서 대비 비교 엑셀 — 단추·5시트·파일 이름', r.has && r.sheets === 5 && (/신고서대비_경정_비교/.test(r.name) || r.name === 'download' /* 헤드리스 크로미움이 잇단 내려받기의 이름을 'download'로 주는 것(G31 과 같음) */), JSON.stringify(r)); }
/* G23c 같은 과세기간 예정·확정은 함께 내라는 안내(분기 표·안내 파일) — 반기 묶음 단추는 두지 않음(운영자 2026-12-06) */
{ const t = await pg.textContent('.rf-qtr-half').catch(() => ''); ok('G23c 같은 과세기간 예정·확정 함께 내기 안내, 반기 묶음 단추 없음', /같은 날 함께/.test(t ?? '') && await pg.locator('#rf-dl-h-all').count() === 0, (t ?? '').slice(0, 60)); }
/* G26 분기 카드(docs/prompts/vat_suseong_result_submit.md) — 카드마다 금액·기한·이유·근거·받기, 카드 합 = 합계, 받은 분기는 '받음', 「세무서에 냈음」 → '제출함', 휴대폰 폭 가로 스크롤 없음 */
{ const c = await pg.evaluate(() => { const L = [...document.querySelectorAll('.rf-qc')]; const amt = t => Number((t ?? '').replace(/[^\d]/g, '')) || 0;
    return { n: L.length, full: L.filter(x => x.querySelector('.rf-qc-amt') && x.querySelector('.rf-qc-due') && x.querySelector('.rf-qc-why')?.textContent.trim() && x.querySelector('.rf-qc-law a') && x.querySelector('[id^="rf-dl-q-"]')).length,
      sum: L.reduce((n, x) => n + amt(x.querySelector('.rf-qc-amt')?.textContent), 0), tot: amt(document.querySelector('.rf-qtr-tot b:nth-of-type(2)')?.textContent), got: !!document.querySelector('.rf-qc .vbadge.muted') }; });
  ok('G26 분기 카드 — 금액·기한·이유·근거·받기가 다 있고 카드 합 = 합계, 받은 분기 표시', c.n >= 1 && c.full === c.n && c.sum === c.tot && c.got, JSON.stringify(c));
  const key = await pg.getAttribute('.rf-qc button[data-qsent]', 'data-qsent'); await pg.click('.rf-qc button[data-qsent]'); await pg.waitForTimeout(300);
  const sent = await pg.evaluate(k => { const L = [...document.querySelectorAll('.rf-qc')]; const x = L.find(e => e.dataset.qkey === k); return { last: L[L.length - 1]?.dataset.qkey === k, cls: x?.classList.contains('rf-qc-sent') }; }, key);
  await pg.click(`.rf-qc button[data-qsent="${key}"]`); await pg.waitForTimeout(200);
  await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(400);
  const hs = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); await pg.setViewportSize({ width: 1366, height: 768 });
  ok('G26b 「세무서에 냈음」을 누르면 \'제출함\'으로 맨 아래 · 휴대폰 폭 가로 스크롤 없음', sent.last && sent.cls && hs <= 0, JSON.stringify({ ...sent, hs }));
  /* G26c 기록 파일(운영자 2026-12-20 「1해」) — 제출 기록을 적으면 '이 브라우저에만' 안내 → 「기록 파일 받기」 → 새 브라우저에서 파일을 놓으면 되살아남, 다른 기관 기록은 넣지 않음 */
  await pg.click(`.rf-qc button[data-qsent="${key}"]`); await pg.waitForTimeout(400);
  await pg.fill(`details[data-qtrack="${key}"] input[data-qtf=rcpt]`, 'G26C-0001'); await pg.press(`details[data-qtrack="${key}"] input[data-qtf=rcpt]`, 'Tab'); await pg.waitForTimeout(400);
  const nag0 = await pg.locator('.rf-rec-nag').count();
  const [rdl] = await Promise.all([pg.waitForEvent('download', { timeout: 30000 }), pg.click('#rf-rec-dl')]); const rec = JSON.parse(fs.readFileSync(await rdl.path(), 'utf8')); await pg.waitForTimeout(300);
  const nag1 = await pg.locator('.rf-rec-nag').count();
  const ctx2 = await browser.newContext({ viewport: { width: 1366, height: 768 } }); const p2 = await ctx2.newPage(); const e2 = []; p2.on('pageerror', e => e2.push(String(e)));
  await p2.goto(base + '/vat/review/'); for (let i = 0; i < 40; i++) { await p2.waitForTimeout(500); try { if (await p2.evaluate(() => !!localStorage.getItem('vat-org-v1') && document.readyState === 'complete')) break; } catch { /* */ } }
  await p2.waitForLoadState('load'); await p2.waitForTimeout(2000);
  const other = { ...rec, org: '다른 기관', sent: { 'x|1': { sent: '2026-01-01', rcpt: 'NO' } } };
  await p2.setInputFiles('#rf-all-file', [{ name: '기록.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(rec)) }, { name: '남의기록.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(other)) }]);
  await p2.waitForTimeout(3000);
  const r2 = await p2.evaluate(() => ({ sent: localStorage.getItem('vat-qtr-sent-v1') ?? '', li: [...document.querySelectorAll('#rf-all-list li')].map(l => l.textContent.replace(/\s+/g, ' ')) }));
  await ctx2.close();
  ok('G26c 기록 파일 — 이 브라우저에만 안내 → 받으면 안내 사라짐 → 새 브라우저에 놓으면 접수번호 되살림 · 다른 기관 기록은 넣지 않음', rec.kind === 'vat-refund-records' && rec.org === name && rec.sent?.[key]?.rcpt === 'G26C-0001' && nag0 === 1 && nag1 === 0
    && r2.sent.includes('G26C-0001') && !r2.sent.includes('"NO"') && r2.li.some(t => /기록 파일/.test(t)) && r2.li.some(t => /다른 기관/.test(t)) && !e2.length, JSON.stringify({ nag0, nag1, li: r2.li, e2 }).slice(0, 400));
  /* G26d 낸 뒤 주고받기(운영자 2026-12-21 「2와 3해」) — 보완 요청 받음 → 요청 붙여넣기 → 질문 맞춤 표시 → 회신서 묶음(Word + 작성 안내) /
     거부 → 다툴 세액 = 청구 전액 → 통지서 이유 → 불복 준비 묶음(길·기한 안내 + 이유서 Word) */
  { const T = `details[data-qtrack="${key}"]`; const op = () => pg.evaluate(t => { const d = document.querySelector(t); if (d) d.open = true; }, T);
    await op(); await pg.click(`${T} button[data-qask="1"]`); await pg.waitForTimeout(300); await op();
    await pg.fill(`${T} textarea[data-qtf=ask]`, '아래 자료를 제출하여 주시기 바랍니다.\n1. 체육관 관람석 설치 여부\n2. 공통매입세액 안분 근거(용도별 면적표)\n3. 사용료 수입이 과세표준 신고에 포함되었는지 확인할 세입 결산 자료');
    await pg.press(`${T} textarea[data-qtf=ask]`, 'Tab'); await pg.waitForTimeout(400); await op();
    const note = (await pg.textContent(`${T} .rf-qt-ask`).catch(() => '')) ?? '';
    const [d1] = await Promise.all([pg.waitForEvent('download', { timeout: 60000 }), pg.click(`${T} button[data-qreply]`)]); const z1 = fs.readFileSync(await d1.path()).toString('utf8');
    await op(); await pg.click(`${T} button[data-qres="deny"]`); await pg.waitForTimeout(400); await op();
    const amt = (await pg.textContent(T).catch(() => '')) ?? '';
    await pg.fill(`${T} textarea[data-qtf=why]`, '해당 체육관은 관람석을 갖춘 경기장으로 면세사업에 해당함.'); await pg.press(`${T} textarea[data-qtf=why]`, 'Tab'); await pg.waitForTimeout(400); await op();
    const [d2] = await Promise.all([pg.waitForEvent('download', { timeout: 60000 }), pg.click(`${T} button[data-qappeal]`)]); const z2 = fs.readFileSync(await d2.path()).toString('utf8');
    const tr = await pg.evaluate(([o, k]) => JSON.parse(localStorage.getItem('vat-qtr-sent-v1') || '{}')[o]?.[k] ?? {}, [name, key]);
    ok('G26d 보완 요청 → 요청 3개 질문 맞춤·회신서 묶음 / 거부 → 다툴 세액·불복 길·기한·이유서', /요청 3개/.test(note) && /Q12/.test(note) && /Q19/.test(note) && /Q10/.test(note)
      && /1_보완요청_회신서/.test(z1) && /요청 항목과 맞춘 질문/.test(z1) && /다툴 수 있는 세액/.test(amt) && /불복 기한/.test(z2) && /심판청구/.test(z2) && /제55조 제9항/.test(z2) && /2_불복이유서/.test(z2)
      && tr.askD && /관람석/.test(tr.why ?? '') && !errs.length, JSON.stringify({ note: note.slice(0, 200), amt: /다툴 수 있는 세액[^원]*원/.exec(amt)?.[0], tr: Object.keys(tr) }));
    await op(); await pg.click(`${T} button[data-qres=""]`).catch(() => {}); await pg.waitForTimeout(200);
    /* G26e 환급 들어옴 → 예산성과금 심사 안내(운영자 2026-12-24 '앱도 고쳐' — 지방재정법 제48조·시행령 제51조 제3항) */
    const perf0 = await pg.$$eval('.rf-qtr-perf', e => e.length); await op(); await pg.click(`${T} button[data-qres="ok"]`); await pg.waitForTimeout(400); await op();
    await pg.click(`${T} button[data-qref="1"]`); await pg.waitForTimeout(400);
    const perf = (await pg.textContent('.rf-qtr-perf').catch(() => '')) ?? '';
    ok('G26e 환급 들어옴 → 예산성과금 심사 안내(10%·2천만 원·법 제48조·시행령 제51조 제3항)', perf0 === 0 && /예산성과금/.test(perf) && /10%/.test(perf) && /2천만 원/.test(perf) && /제48조/.test(perf) && /제51조 제3항/.test(perf) && !errs.length, perf.slice(0, 200));
    await op(); await pg.click(`${T} button[data-qref=""]`).catch(() => {}); await pg.waitForTimeout(200); await op(); await pg.click(`${T} button[data-qres=""]`).catch(() => {}); await pg.waitForTimeout(200); }
  await pg.click(`.rf-qc button[data-qsent="${key}"]`); await pg.waitForTimeout(300); }
if (!(D.govs?.[0]?.corp ?? []).length) {   /* 공단이 없는 지자체: 다른 지자체 구조(공단 대행·군 명의)가 화면에 남지 않는지 — 접힌 펼침까지 */
  const txt = await pg.evaluate(() => { document.querySelectorAll('details').forEach(d => { d.open = true; }); const m = document.querySelector('main').cloneNode(true); m.querySelectorAll('script,style,template,.ruling-src').forEach(x => x.remove()); return m.textContent   /* 유권해석 원문(.ruling-src)은 인용이라 뺌 */.replace(/\s+/g, ' '); });
  const rx = /군$/.test(name) ? /.{0,30}(시설관리공단|공단 대행|공단·공사 대행|대행 면제|대행사업비).{0,30}/g : /.{0,30}(시설관리공단|공단 대행|공단·공사 대행|대행 면제|대행사업비|군 명의|군 세입|군이 직접|군 대행).{0,30}/g;   // 군 지자체는 '군 명의' 가 맞는 말
  const bad = [...txt.matchAll(rx)].map(m => m[0]);
  ok('G14 공단·대행·군 문구 없음(접힌 곳 포함)', bad.length === 0, bad.slice(0, 3).join(' | '));
}
/* G15 예전 예시 설정으로 만든 브라우저(preset_sig 없음·시설 수 다름)는 열 때 새 설정으로 바뀌고, 돌려받기 기록의 시설 지정은 이름으로 이어진다(2026-11-25) */
if ((D.presets ?? []).length) { const o0 = await pg.evaluate(() => JSON.parse(localStorage.getItem('vat-org-v1'))); const f0 = o0.facilities[0];
  await pg.evaluate(([o, f]) => { const old = { ...o, preset_sig: undefined, facilities: o.facilities.slice(0, 3).map((x, i) => ({ ...x, id: 'old' + i })) }; localStorage.setItem('vat-org-v1', JSON.stringify(old)); localStorage.setItem('vat-review-v1', JSON.stringify({ v: 1, reg: '', rows: [], filed: {}, sup: {}, biz: { '시험사업': { fid: 'old0', use: 'this' } } })); }, [o0, f0]);
  await pg.reload(); await pg.waitForTimeout(2500);
  const o1 = await pg.evaluate(() => JSON.parse(localStorage.getItem('vat-org-v1'))); const r1 = await pg.evaluate(() => JSON.parse(localStorage.getItem('vat-review-v1') || '{}'));
  const nid = o1.facilities.find(x => x.name === f0.name)?.id;
  ok('G15 예전 설정 → 새 예시 설정으로 바뀜·시설 지정 이어짐', o1.facilities.length === o0.facilities.length && !!o1.preset_sig && r1.biz?.['시험사업']?.fid === nid, `${o1.facilities.length}/${o0.facilities.length} ${o1.preset_sig} ${r1.biz?.['시험사업']?.fid}→${nid}`); }
/* G16 조성공사 공사 내역서(산출내역서 엑셀·기입표 한글, 값은 지어냄)를 놓으면 토지 공종 확인 시설이 공종별로 나뉘어 청구로 옮겨진다(vat_works.ts, 2026-11-30) */
if ((D.presets ?? []).some(p => p.facilities.some(f => f.confirmed?.land === false)) && ['suseong', 'dalseong'].includes(gov)) {   /* 시험 자료(works/)는 수성구·달성군 시설 이름으로 만든 것 — 다른 지자체는 건너뜀 */ const WX = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'hometax', 'works');
  const land = (D.presets[0].facilities ?? []).filter(f => f.confirmed?.land === false).map(f => f.name);
  const wf = fs.readdirSync(WX).filter(f => /\.(hwpx|xlsx)$/.test(f)).map(f => ({ name: f, mimeType: 'application/octet-stream', buffer: fs.readFileSync(path.join(WX, f)) }));   /* 한글 파일 이름은 buffer 로(Playwright 가 경로의 한글 이름을 놓치는 일) */
  await pg.goto(base + '/vat/review/'); await pg.waitForTimeout(2500); await pg.setInputFiles('#rf-all-file', wf); await pg.waitForTimeout(5000);
  const w = await pg.evaluate(() => JSON.parse(localStorage.getItem('vat-works-v1') || '{}')); const hit = Object.keys(w).filter(k => land.includes(k));
  const li = await pg.locator('#rf-all-list li', { hasText: '공사 내역서' }).count();
  ok('G16 공사 내역서 → 본공사 공종 나눔(공제 몫 저장·목록 표시)', hit.length >= 1 && li >= 1 && hit.every(k => w[k].eff > 0 && w[k].eff < 1), `${hit.length}곳 ${hit.map(k => w[k].eff).join(',')} · 목록 ${li}`);
  /* G41 조성공사 옹벽 확인 뒤 청구(운영자 2026-12-10 '그렇게 해'): 예시 설정 confirmed.wall === false 시설은 옹벽·석축(wall)을 공제 몫에서 뺌 — wallOk false, eff = (전용 + 공통 × 면적) ÷ 직접공사비 < 옹벽을 넣은 값 */
  { const wn = (D.presets[0].facilities ?? []).filter(f => f.confirmed?.wall === false).map(f => f.name); const wk = Object.keys(w).filter(k => wn.includes(k) && (w[k].sums?.wall ?? 0) > 0);
    if (wk.length) { const chk = wk.map(k => { const x = w[k], S = x.sums, d = S.tax + S.common + S.land + S.free + S.wall + S.civil; const no = (S.tax + S.common * x.area) / d, yes = (S.tax + (S.common + S.wall) * x.area) / d; return x.wallOk === false && Math.abs(x.eff - no) < 2e-4 && yes > x.eff; });
      const ht = (await pg.textContent('#rf-all-list').catch(() => '')) ?? '';
      ok('G41 옹벽 확인 뒤 — confirmed.wall:false 시설은 옹벽을 공제 몫에서 뺌(목록에 도면 확인 문구)', chk.every(Boolean) && /도면·공유재산대장으로 확인한 뒤 청구/.test(ht), `${wk.length}곳 ${chk.join(',')}`); }
    else console.log('SKIP G41 — 옹벽 줄이 있는 confirmed.wall:false 시설 내역서 없음'); }
  /* G16b 건물 건립공사(테크노스포츠센터)의 토목 줄은 공종별(wclsCivil, 운영자 2026-12-07 '토목공정 전체를 제외하지 말고 국세청 답변 해당 법령 판례를 근거로 공정별로') — 기입표의 '토목 — 토공(부지 조성)' 5억 = 토지 조성(land), '토목 — 주차장·보도 포장' 3억 = 구축물(common, 집행기준 39-80-1 구내 포장 공제), civil 없음 */
  /* G23e 준공내역서 첨부(운영자 2026-12-07 '수성구 증빙자료에는 준공내역서를 첨부하도록해' → '다른 자치단체도'): 공사 내역서가 반영된 시설이 든 분기 zip 에는 07 안(04_시설_증빙)뿐 아니라 「첨부_준공내역서/」(공종 분류표·원본)도 들어가고 00 안내·첨부서류 칸에 적힘(attach_works: false 지자체만 07 안에만) */
  { const aw = D.govs?.[0]?.attach_works ?? true;
    await pg.setInputFiles('#rf-all-file', files); await pg.waitForTimeout(4000);   /* 신고서를 한 번 더 놓아 결과(분기 카드)를 다시 그리게 — 공사 내역서만 올리면 매입 0건이라 다시 계산하지 않음 */
    await pg.evaluate(() => { const d = document.getElementById('rf-qtr'); if (d) d.open = true; }); const hasQ = await pg.waitForSelector('#rf-dl-q-0', { timeout: 60000 }).then(() => true).catch(() => false);
    if (!hasQ) ok('G23e 준공내역서 첨부 — 분기 서류 단추 없음', false, '#rf-dl-q-0 없음');
    else { const allBtn = await pg.locator('#rf-dl-q-all').count(); const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 180000 }), pg.click(allBtn ? '#rf-dl-q-all' : '#rf-dl-q-0')]); const buf = fs.readFileSync(await dl.path());
      const in07 = buf.includes(Buffer.from('04_시설_증빙/공사내역서_')), inAtt = buf.includes(Buffer.from('첨부_준공내역서/공사내역서_')), guide = buf.includes(Buffer.from('폴더의 준공(공사)내역서')), form = buf.includes(Buffer.from('준공(공사)내역서 — 공종별 집계·분류표'));
      ok(`G23e 준공내역서 첨부 — attach_works=${aw}: 07 안에 공사내역서가 있으면 첨부_준공내역서 폴더·00 안내·첨부서류 칸에도`, aw ? (in07 ? inAtt && guide && form : !inAtt) : (!inAtt && !guide), JSON.stringify({ aw, in07, inAtt, guide, form })); } }
  const mf0 = wf.find(f => /\.xlsx$/.test(f.name) && /준공내역서/.test(f.name)) ?? wf.find(f => /\.xlsx$/.test(f.name));
  const tk = hit.find(k => /테크노/.test(k)); if (tk) { const s = w[tk].sums; ok('G16b 건물 건립공사의 토목 줄 공종별 — 부지 조성 토공 land·구내 포장 common·civil 없음', s.land === 500000000 && !s.civil && !s.free && Math.abs(w[tk].eff - (400000000 + 4300000000 * w[tk].area) / 5200000000) < 0.001, JSON.stringify({ civil: s.civil, land: s.land, free: s.free, eff: w[tk].eff, area: w[tk].area })); }
  /* G19c 옛 규칙 판(v 2)으로 나뉜 건물 건립공사 저장분이라도 원본 파일이 이 브라우저(IndexedDB vat-store/kv 'vat-works-files-v1|시설')에 남아 있으면 화면을 열 때 자동으로 다시 나눔(vat_works.ts worksRefresh — 운영자 2026-12-07 '결과가 왜 그대로야'): 다시 올리지 않아도 v 3·'다시 올리기' 할 일 없음 */
  if (tk && mf0) { await pg.evaluate(async ([fac, name, b64]) => { const w = JSON.parse(localStorage.getItem('vat-works-v1') || '{}'); w[fac] = { ...(w[fac] ?? {}), v: 2, src: '옛판.xlsx', at: '2026-12-07', area: w[fac]?.area ?? 0.5, eff: 0.1, wallOk: false, sums: { tax: 0, common: 1, land: 0, free: 0, wall: 0, civil: 1, ovh: 0, skip: 0 }, lines: [{ label: '시험', cls: 'civil', amt: 1, disc: '토목' }] }; localStorage.setItem('vat-works-v1', JSON.stringify(w));
      const L = JSON.parse(localStorage.getItem('vat-works-files-v1') || '{}'); L[fac] = name; localStorage.setItem('vat-works-files-v1', JSON.stringify(L));
      await new Promise((res, rej) => { const r = indexedDB.open('vat-store', 1); r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('kv')) r.result.createObjectStore('kv'); }; r.onerror = () => rej(r.error); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').put(b64, `vat-works-files-v1|${fac}`); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }; }); }, [tk, mf0.name, mf0.buffer.toString('base64')]);
    await pg.reload(); await pg.waitForTimeout(6000); const w2 = await pg.evaluate(() => JSON.parse(localStorage.getItem('vat-works-v1') || '{}')); const t2 = (await pg.textContent('#rf-mytodo').catch(() => '')) ?? '';
    ok('G19c 옛 판 저장분 + 브라우저에 남은 원본 → 열 때 자동으로 공종별 다시 나눔(v 4 이상, 다시 올리기 할 일 없음)', (w2[tk]?.v ?? 0) >= 4 && (w2[tk]?.sums?.civil ?? 0) === 0 && w2[tk]?.src === mf0.name && !/공사 내역서 다시 올리기/.test(t2), JSON.stringify({ v: w2[tk]?.v, civil: w2[tk]?.sums?.civil, src: w2[tk]?.src, todo: /다시 올리기/.test(t2) })); }
  await pg.evaluate(() => { localStorage.removeItem('vat-works-v1'); localStorage.removeItem('vat-works-files-v1'); });
  /* G22 공사 종류마다 시트가 따로인 준공내역서(2026-12-03 수성구 실물 배치를 본뜬 지어낸 값) — 요약 줄·관급자재·일위대가를 빼고 공종별로 합친다 */
  const mf = wf.find(f => /준공내역서/.test(f.name)); const goTo = land.find(n => /고산/.test(n));
  if (mf && goTo) { await pg.goto(base + '/vat/review/'); await pg.waitForTimeout(2500); await pg.setInputFiles('#rf-all-file', [mf]); await pg.waitForTimeout(4000);
    const s2 = await pg.evaluate(k => JSON.parse(localStorage.getItem('vat-works-v1') || '{}')[k]?.sums ?? null, goTo);
    ok('G22 시트가 여러 개인 준공내역서 — 공종별 합계(요약 줄·관급 빼고)', !!s2 && s2.tax === 70000000 && s2.common === 145000000 && s2.land === 100000000 && s2.wall === 0 && s2.free === 20000000, JSON.stringify(s2));   /* 고산은 준공도면으로 옹벽이 무료 족구장만 받친다고 확인(예시 설정 confirmed.wall 'free', 2026-12-14) — 옹벽 줄은 free 로 */
    await pg.evaluate(() => localStorage.removeItem('vat-works-v1')); } }
/* G30 지출을 올리기 전 — 나라장터 계약 기준 반환 요청 서류(계약금액 ÷ 11 어림)를 바로 받는다(2026-12-06 운영자 '사이트에서 담당공무원이 다운 받을 수 있게') */
if ((D.govs?.[0]?.audit ?? []).some(c => c.id === 'exempt_forest' && (c.ctrl ?? []).some(r => r.sure))) {
  await pg.goto(base + '/vat/review/'); await pg.waitForTimeout(3000); await pg.evaluate(() => { const d = document.querySelector('#rf-audit'); if (d) { d.open = true; d.querySelectorAll('details').forEach(x => x.open = true); } let p = d?.parentElement; while (p) { if (p.tagName === 'DETAILS') p.open = true; p = p.parentElement; } });
  const b = pg.locator('#rf-audit [data-ret="exempt_forest"]').first(); const has = await b.count();
  const [dl] = has ? await Promise.all([pg.waitForEvent('download', { timeout: 30000 }).catch(() => null), b.click({ timeout: 10000 }).catch(() => {})]) : [null];
  const zp = dl ? await dl.path().catch(() => null) : null; const zb = zp ? fs.readFileSync(zp) : null;
  ok('G30 지출 올리기 전 — 나라장터 계약 기준 반환 요청 서류 zip', !!zb && /계약기준/.test(dl.suggestedFilename()) && zb.includes(Buffer.from('01_반환요청_공문')) && zb.includes(Buffer.from('02_반환요청_명세.xlsx')), `단추 ${has} · ${dl ? dl.suggestedFilename() : '받기 없음'}`); }
/* G28 e호조 지출의 증빙구분·부가세 칸으로 감사 지적(산림조합 대행 산림사업) 가르기 — 세금계산서(부가세 냄)·계산서(면세)·증빙 확인 필요(2026-12-06) */
/* G34 홈택스 6월·12월 「전자세금계산서 목록」과 e호조 지출의 같은 세금계산서는 한 번만(2026-12-07 수성구 실자료 — 날짜·적요가 달라 겹침으로 안 걸려 청구가 부풀던 것): 승인번호가 같거나, 같은 공급자·세액이 ±240일 안(한 장을 나눠 지급한 2~3건 합도). 올리는 순서가 바뀌어도 같고, 지출 자료에 없는 줄만 남는다 */
{ const ehC = '순번,상호,사업자번호,지출액,공급가액,부가세,지출결의일자,회계구분,세부사업,통계목,부서명,적요,증빙구분,전자세금계산서일련번호\n1,시험건설,1234567890,55000000,50000000,5000000,2024-07-15,일반회계,시험사업,401-01 시설비,체육진흥과,기성금,전자세금계산서,\n2,시험건설,1234567890,33000000,30000000,3000000,2024-07-20,일반회계,시험사업,401-01 시설비,체육진흥과,기성금 2차,전자세금계산서,\n3,시험통신,2223334444,110000,100000,10000,2024-06-28,일반회계,시험사업,201-01 사무관리비,체육진흥과,전화료,전자세금계산서,20240620-41000000-00000001\n';
  const hxC = '작성일자,승인번호,발급일자,전송일자,공급자사업자등록번호,상호,공급가액,세액,합계금액\n2024-06-30,20240630-41000000-11111111,2024-07-05,2024-07-06,123-45-67890,시험건설,80000000,8000000,88000000\n2024-06-20,20240620-41000000-00000001,2024-06-21,2024-06-22,222-33-34444,시험통신,100000,10000,110000\n2024-06-10,20240610-41000000-22222222,2024-06-11,2024-06-12,555-66-67777,시험설비,2000000,200000,2200000\n';
  const run = async (order) => { await pg.evaluate(() => localStorage.removeItem('vat-review-v1')); await pg.goto(base + '/vat/review/'); await pg.waitForTimeout(2500);
    const F = { eh: { name: 'ehojo_g34.csv', mimeType: 'text/csv', buffer: Buffer.from(ehC) }, hx: { name: '2024년 6월 매입전자세금계산서목록_g34.csv', mimeType: 'text/csv', buffer: Buffer.from(hxC) } };
    for (const k of order) { await pg.setInputFiles('#rf-all-file', [F[k]]); await pg.waitForTimeout(4000); }
    return pg.evaluate(() => { const s = JSON.parse(localStorage.getItem('vat-review-v1') || '{}'); const R = s.rows || []; return { n: R.length, bare: R.filter(r => !r.biz).map(r => r.sup), mv: R.filter(r => r.sup === '시험건설').map(r => `${r.d}|${r.pkey}|${r.dpay}`).sort() }; }); };
  const a = await run(['eh', 'hx']), b = await run(['hx', 'eh']);
  ok('G34 홈택스 목록 ↔ e호조 같은 세금계산서 한 번만(승인번호·공급자+세액 ±240일·나눠 지급 합) — 순서 무관, 지출 자료에 없는 줄만 남음', a.n === 4 && b.n === 4 && a.bare.join() === '시험설비' && b.bare.join() === '시험설비', JSON.stringify({ a, b }));
  /* G34b 맞은 지출 줄은 홈택스 작성일자로 과세기간을 옮긴다(6월 세금계산서를 7월에 지급 → 제1기, 지출일은 dpay 로) — 운영자 2026-12-07 '반기별로 이월 되거나 누락되는 것 해결했어?' */
  ok('G34b 홈택스 작성일자로 과세기간 옮김(6월 세금계산서·7월 지급 → 제1기, 지출일은 dpay) — 순서 무관', a.mv.join('|') === '2024-06-30|2024-1|2024-07-15|2024-06-30|2024-1|2024-07-20' && b.mv.join('|') === a.mv.join('|'), JSON.stringify({ a: a.mv, b: b.mv }));
  await pg.evaluate(() => localStorage.removeItem('vat-review-v1')); }
/* G35 e호조 전체 지출 텍스트에 섞인 구매카드 줄(증빙구분 '지방자치단체구매카드')은 줄마다 카드 매입(src card, 부가세 따로 적힘)으로 — 세금계산서 (10)칸이 아니라 신용카드 (14)칸(2026-12-07 수성구 전체기간 텍스트) */
{ const C = '순번,상호,사업자번호,지출액,공급가액,부가세,지출결의일자,회계구분,세부사업,통계목,부서명,적요,증빙구분,전자세금계산서일련번호\n1,시험마트,3334445555,110000,100000,10000,2024-05-10,일반회계,시험사업,201-01 사무관리비,체육진흥과,소모품,지방자치단체구매카드,\n2,시험건설,1234567890,55000000,50000000,5000000,2024-07-15,일반회계,시험사업,401-01 시설비,체육진흥과,기성금,전자세금계산서,\n';
  await pg.evaluate(() => localStorage.removeItem('vat-review-v1')); await pg.goto(base + '/vat/review/'); await pg.waitForTimeout(2500); await pg.setInputFiles('#rf-all-file', [{ name: 'ehojo_g35.csv', mimeType: 'text/csv', buffer: Buffer.from(C) }]); await pg.waitForTimeout(4000);
  const g = await pg.evaluate(() => { const R = (JSON.parse(localStorage.getItem('vat-review-v1') || '{}').rows || []); return R.map(r => `${r.sup}:${r.src}:${r.vat_sep}`).sort(); });
  ok('G35 e호조 텍스트의 구매카드 줄은 줄마다 카드 매입(src card·vat_sep), 세금계산서 줄은 inv', g.join('|') === '시험건설:inv:undefined|시험마트:card:true', JSON.stringify(g));
  await pg.evaluate(() => localStorage.removeItem('vat-review-v1')); }
/* G36 e호조 텍스트의 밀린 줄('10:법인 사업자' 칸이 끼어 사업자번호부터 오른쪽으로 하나 밀림 — 날짜 칸에 번호)과 날짜 아닌 날짜 칸 — 칸을 빼고 읽고, 날짜를 못 읽은 줄은 빼며 화면이 멈추지 않는다(2026-12-07 수성구 전체기간 텍스트 — 과세기간 '1-2'로 .due 오류) */
{ const C = '순번\t상호\t대표자명\t사업자번호\t지출액\t공급가액\t부가세\t공제금액\t원인행위번호\t등록일자\t지출결의일자\t지급명령일자\t지급명령번호\t지급명령승인\t회계구분\t세부사업\t부서명\t적요\t증빙구분\t전자세금계산서일련번호\n1\t시험상품권\t홍길동\t10:법인 사업자\t5028107740\t"290,000"\t"290,000"\t\t\t00014180\t2021-10-27\t2021-10-27\t2021-10-27\t00013471\t지급명령-이체결재\t일반회계\t시험사업\t총무과\t상품권 구입\t일반\n2\t시험건설\t김공사\t1234567890\t55000000\t50000000\t5000000\t\t00000001\t2024-07-15\t2024-07-15\t2024-07-15\t00000002\t지급명령-이체결재\t일반회계\t시험사업\t체육진흥과\t기성금\t전자세금계산서\t\n3\t시험통신\t이통신\t2223334444\t110000\t100000\t10000\t\t00000003\t00015433\t00015433\t00015433\t00000004\t지급명령-이체결재\t일반회계\t시험사업\t체육진흥과\t전화료\t전자세금계산서\t\n';
  await pg.evaluate(() => localStorage.removeItem('vat-review-v1')); await pg.goto(base + '/vat/review/'); await pg.waitForTimeout(2500); const e36 = []; const h36 = e => e36.push(String(e).slice(0, 120)); pg.on('pageerror', h36);
  await pg.setInputFiles('#rf-all-file', [{ name: 'ehojo_g36.txt', mimeType: 'text/plain', buffer: Buffer.from(C) }]); await pg.waitForTimeout(5000); pg.off('pageerror', h36);
  const g = await pg.evaluate(() => (JSON.parse(localStorage.getItem('vat-review-v1') || '{}').rows || []).map(r => `${r.sup}:${r.sreg}:${r.d}:${r.tax}`).sort());
  ok('G36 e호조 텍스트의 밀린 줄 바로 읽기(사업자번호·날짜·세액)·날짜 아닌 줄 빼기·오류 없음', g.join('|') === '시험건설:1234567890:2024-07-15:5000000|시험상품권:5028107740:2021-10-27:0' && e36.length === 0, JSON.stringify({ g, e36 }));
  await pg.evaluate(() => localStorage.removeItem('vat-review-v1')); }
/* G37 카드 매입은 (15)로(2026-12-07 서류 재검토): 과세 시설에 붙은 지방자치단체구매카드 줄은 세금계산서합계표 밑자료(04)가 아니라 신용카드매출전표등 수령명세서 밑자료(04b)로, 02 고친 칸에 (15), 세금계산서 줄은 04 에만 — 신고서 2021년 제2기 확정(fixture) + 2021-10·11 지출 2건을 과세 전용 시설에 직접 붙임 */
{ const C = '순번,상호,사업자번호,지출액,공급가액,부가세,지출결의일자,회계구분,세부사업,통계목,부서명,적요,증빙구분,전자세금계산서일련번호\n1,시험마트,3334445555,110000,100000,10000,2021-10-10,일반회계,시험사업,201-01 사무관리비,체육진흥과,소모품,지방자치단체구매카드,\n2,시험건설,1234567890,55000000,50000000,5000000,2021-11-15,일반회계,시험사업,401-01 시설비,체육진흥과,기성금,전자세금계산서,\n';
  await pg.evaluate(() => localStorage.removeItem('vat-review-v1')); await pg.goto(base + '/vat/review/'); await pg.waitForTimeout(2500);
  await pg.setInputFiles('#rf-all-file', [{ name: path.basename(files[0]), mimeType: 'text/plain', buffer: fs.readFileSync(files[0]) }, { name: 'ehojo_g37.csv', mimeType: 'text/csv', buffer: Buffer.from(C) }]); await pg.waitForTimeout(5000);
  const fid = await pg.evaluate(() => { const o = JSON.parse(localStorage.getItem('vat-org-v1') || '{}'); const T = ['sports', 'lodging', 'lease']; const f = (o.facilities || []).find(x => T.includes(x.type) && !x.pmode && (x.share == null || x.share >= 1) && x.run !== 'entrusted_own' && x.run !== 'unknown' && !x.sub) || (o.facilities || []).find(x => T.includes(x.type) && x.run !== 'entrusted_own');
    if (!f) return null; const st = JSON.parse(localStorage.getItem('vat-review-v1') || '{}'); for (const r of st.rows || []) { r.manual = true; r.fid = f.id; r.use = 'this'; } localStorage.setItem('vat-review-v1', JSON.stringify(st)); return f.id; });
  let r37 = { fid, card: null, zip: '', skip: '' };
  if (fid) { await pg.reload(); await pg.waitForTimeout(4000); await pg.evaluate(() => { const d = document.getElementById('rf-qtr'); if (d) d.open = true; });
    r37.card = await pg.evaluate(() => (JSON.parse(localStorage.getItem('vat-review-v1') || '{}').rows || []).map(r => `${r.sup}:${r.src}`).sort().join('|'));
    const btn = pg.locator('.rf-qc[data-qkey="2021-2|1"] button[id^="rf-dl-q-"]'); const has = await btn.count().catch(() => 0);
    if (!has) r37.skip = '2021년 제2기 확정 청구 몫 없음(이 지자체 시설 등급)';
    if (has) { const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 120000 }), btn.first().click()]); const buf = fs.readFileSync(await dl.path()); const T = s => buf.includes(Buffer.from(s));
      r37.zip = JSON.stringify({ b04: T('04_매입처별_세금계산서합계표_밑자료.csv'), b04b: T('04b_신용카드매출전표등_수령명세서_밑자료.csv'), g15: T('04b 신용카드매출전표등 수령명세서 밑자료'), c15: T('(15) 「작성하기」'), mart04: (() => { const u = buf.toString('utf8'), n = '04_매입처별_세금계산서합계표_밑자료.csv'; const i = u.indexOf(n) + n.length, j = u.indexOf('PK\u0003\u0004', i); return u.slice(i, j < 0 ? i + 4000 : j).includes('시험마트'); })() }); } }
  let ok40 = null;
/* G40 기존 신고서 대비 더함·빼함(운영자 2026-12-10) — 펼치면 계산, 줄 단추에 마우스를 올리면 까닭 말풍선, 누르면 자세한 까닭 줄이 열림, 신고서마다 더함 − 빼함 = 돌려받을 세액 */
if (fid && !r37.skip) { await pg.evaluate(() => { document.querySelectorAll('details').forEach(d => { if (d.querySelector('#rf-diff-box')) d.open = true; }); const d = document.getElementById('rf-diff-box'); d.open = true; d.scrollIntoView(); });
  await pg.waitForSelector('#rf-diff-body .rf-dw-btn', { timeout: 30000 }).catch(() => {}); const b = pg.locator('.rf-dw-btn').first(); const n = await pg.locator('.rf-dw-btn').count();
  let tip = '', open = '', det = ''; if (n) { await b.hover(); await pg.waitForTimeout(200); tip = (await pg.locator('#rf-dw-tip').isVisible()) ? (await pg.textContent('#rf-dw-tip')) ?? '' : ''; await b.click(); await pg.waitForTimeout(200); open = await b.getAttribute('aria-expanded') ?? ''; det = await pg.locator('tr.rf-dw').first().innerText(); }
  const sumOk = await pg.evaluate(() => [...document.querySelectorAll('#rf-diff-body .meta-list li')].every(li => { const t = li.textContent ?? ''; const v = (re) => Number((t.match(re)?.[1] ?? '0').replace(/,/g, '')); return v(/더함 [\d,]+줄 ([\d,]+)원/) - v(/빼함 [\d,]+줄 ([\d,]+)원/) === v(/돌려받을 세액 ([\d,]+)원/); }));
  ok40 = () => ok('G40 기존 신고서 대비 더함·빼함 — 말풍선·누르면 까닭·신고서마다 합 = 돌려받을 세액', n > 0 && /누르면 자세히/.test(tip) && open === 'true' && /당초 신고서/.test(det) && /경정 후/.test(det) && sumOk, JSON.stringify({ n, tip: tip.slice(0, 60), open, sumOk })); }
  const z = r37.zip ? JSON.parse(r37.zip) : {}; if (!fid) r37.skip = '과세 전용 시설(sports·lodging·lease) 없음';
  /* 과세 전용 시설이 없거나 그 분기 청구 몫이 없는 지자체는 건너뜀(수성구에서 실제로 확인) */
  ok(`G37 카드 매입 → (15)·04b 수령명세서 밑자료, 세금계산서 줄만 04 — 카드 줄은 04 에 없음${r37.skip ? ` (건너뜀: ${r37.skip})` : ''}`, !!r37.skip || (!!fid && r37.card === '시험건설:inv|시험마트:card' && z.b04 && z.b04b && z.g15 && z.c15 && !z.mart04), JSON.stringify(r37).slice(0, 400));
  if (ok40) ok40(); else console.log(`SKIP G40 — ${r37.skip || '과세 전용 시설 없음'}`);
  await pg.evaluate(() => localStorage.removeItem('vat-review-v1')); }
/* e호조 감사 지적 시험 자료는 산림조합·보조사업 점검 어느 쪽이 있어도 올린다(2026-12-07 수성구 산림조합 점검을 audit_off 로 끈 뒤 G31 이 자료 없이 돌아 실패하던 것) */
if ((D.govs?.[0]?.audit ?? []).some(c => c.id === 'exempt_forest' || c.id === 'subsidy_refund')) { const AF = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'hometax', 'ehojo_audit.csv');
  await pg.goto(base + '/vat/review/'); await pg.waitForTimeout(2500); await pg.setInputFiles('#rf-all-file', [{ name: 'ehojo_audit.csv', mimeType: 'text/csv', buffer: fs.readFileSync(AF) }]); await pg.waitForTimeout(6000); }
if ((D.govs?.[0]?.audit ?? []).some(c => c.id === 'exempt_forest')) {
  const t = await pg.evaluate(() => { const d = document.querySelector('#rf-audit'); if (d) d.open = true; return (d?.textContent ?? '').replace(/\s+/g, ' '); });
  ok('G28 e호조 증빙구분으로 산림조합 부가세 가르기(냄·면세·확인)', /부가세를 낸 근거.{0,40}1건/.test(t) && /부가세 1,000,000원/.test(t) && /계산서\(면세\)로 받은 지급 — 1건/.test(t) && /증빙을 확인할 지급 — 1건/.test(t) && /받은 곳에서 돌려받을 부가세 1,000,000원/.test(await pg.locator('#rf-sum-aud').textContent().catch(() => '') ?? ''), t.slice(t.indexOf('산림조합'), t.indexOf('산림조합') + 400));
  /* G29 공급자에게 반환 요청 서류(공문 Word·명세 엑셀·근거) zip — 2026-12-06 */
  const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 30000 }).catch(() => null), pg.locator('[data-ret="exempt_forest"]').first().click({ timeout: 10000 }).catch(() => {})]);
  const zp = dl ? await dl.path().catch(() => null) : null; const zb = zp ? fs.readFileSync(zp) : null;
  ok('G29 산림조합 반환 요청 서류 zip(공문 docx·명세 xlsx·먼저 읽기)', !!zb && zb.includes(Buffer.from('01_반환요청_공문')) && zb.includes(Buffer.from('02_반환요청_명세.xlsx')) && zb.includes(Buffer.from('00_먼저_읽기.txt')), dl ? dl.suggestedFilename() : '내려받기 없음'); }
/* G31 보조사업 부가세 정산 요청 서류 — e호조 지급 건(사업자등록번호 있는 받은 곳)으로 공문·명세(2026-12-06 운영자 '감사원 지적 사안도 이들 자료 안에서') */
if ((D.govs?.[0]?.audit ?? []).some(c => c.id === 'subsidy_refund')) { await pg.evaluate(() => { const d = document.querySelector('#rf-audit'); if (d) { d.open = true; d.querySelectorAll('details').forEach(x => x.open = true); } let p = d?.parentElement; while (p) { if (p.tagName === 'DETAILS') p.open = true; p = p.parentElement; } }); const b2 = pg.locator('[data-ret="subsidy_refund"]').first(); const n2 = await b2.count();
  const [d2] = n2 ? await Promise.all([pg.waitForEvent('download', { timeout: 30000 }).catch(() => null), b2.click({ timeout: 10000 }).catch(() => {})]) : [null];
  const p2 = d2 ? await d2.path().catch(() => null) : null; const z2 = p2 ? fs.readFileSync(p2) : null;
  /* 파일 이름: 헤드리스 크로미움이 잇단 내려받기의 이름을 'download'로 주는 것(G23f 와 같음) — 그때는 zip 머리(PK)와 안의 두 파일로 본다(2026-12-20 운영자 'G31 고쳐') */
  const nm2 = d2 ? d2.suggestedFilename() : '', in2 = z2 ? { zip: z2.subarray(0, 2).toString() === 'PK', 공문: z2.includes(Buffer.from('01_정산요청_공문')), 명세: z2.includes(Buffer.from('02_지급_명세.xlsx')) } : null;
  ok('G31 보조사업 부가세 정산 요청 서류 zip(공문·지급 명세)', !!in2 && (/정산요청/.test(nm2) || nm2 === 'download') && in2.zip && in2.공문 && in2.명세, `단추 ${n2} · ${d2 ? nm2 : '받기 없음'} · ${JSON.stringify(in2)}`); }
/* G38 세부사업 표 — 묻는 줄 없음: 조례·규칙·누리집·세입예산서로 사용료를 받는 것이 확인된 시설에 붙은 사업만 청구, 그 밖(돈 안 받는 시설·어느 시설인지 모르는 사업)은 모두 면세·행정으로 셈에서 뺌. 받음·안 받음·모름 단추·부서별 확인표 없음(2026-12-08 운영자 '이게 필요해?'·'부서별 확인표 받기는 필요 없는 것 같은데'·'돈 받는 사업 거의 없는 것 같은데'·'니가 제시한 사업 중 이용료 받는 사업이 없어'). 예시 설정에 직영 과세 시설이 없는 지자체는 '돈 받는' 쪽을 건너뜀 */
{ await pg.evaluate(() => localStorage.removeItem('vat-review-v1')); await pg.goto(base + '/vat/review/'); await pg.waitForTimeout(2500);
  const fac = await pg.evaluate(() => { const o = JSON.parse(localStorage.getItem('vat-org-v1') || 'null'); const f = (o?.facilities ?? []).find(x => ['sports', 'lodging', 'lease'].includes(x.type) && x.run === 'direct' && !x.sub && x.track !== false && !x.pmode && x.share !== 0 && x.confirmed?.area !== false && x.confirmed?.land !== false);   /* 과세기간 수입(pmode)·면적 자료를 넣기 전에는 청구 0 인 시설은 빼고 고름(2026-12-08 대구시 대구스타디움 period_split 으로 G38 실패) */ return f ? { id: f.id, name: f.name, short: f.name.split('(')[0].trim() } : null; });
  const kPay = `${fac?.short ?? '시험'} 운영관리`, kNo = '시험1동 행정복지센터 이전', kAsk = '시험마을 다목적 대관홀 조성';
  const C = '순번,상호,사업자번호,지출액,공급가액,부가세,지출결의일자,회계구분,세부사업,통계목,부서명,적요,증빙구분\n' + [[kPay, '체육진흥과', '시설 보수'], [kNo, '행정지원과', '청사 공사'], [kAsk, '문화관광과', '조성공사']].map((r, i) => `${i + 1},시험업체${i},12345678${i}0,11000000,10000000,1000000,2024-0${i + 4}-15,일반회계,${r[0]},401-01 시설비,${r[1]},${r[2]},전자세금계산서`).join('\n');
  await pg.setInputFiles('#rf-all-file', [{ name: 'ehojo_g38.csv', mimeType: 'text/csv', buffer: Buffer.from(C) }]); await pg.waitForTimeout(4000);
  const openAll = () => pg.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true; })); await openAll();   /* 전용 사이트는 ③ 표가 「검토·고치기」 펼침 안에 있어 열어야 보인다 */
  const row = async (k) => pg.evaluate(k => { const tr = [...document.querySelectorAll('#rv-biz tr[data-bk]')].find(t => t.dataset.bk === k); if (!tr) return null; const td = tr.querySelectorAll('td'); return { chip: tr.querySelector('.vbadge')?.textContent ?? '', fac: td[3]?.firstChild?.textContent?.trim() ?? '', sel: tr.querySelector('[data-bz-fid]')?.value ?? '', claim: td[5]?.textContent ?? '' }; }, k);
  const nPayRows = await pg.$$eval('#rv-biz tr[data-bk]', trs => trs.length);   /* 기본 거르기 = 돈 받는 시설만 */
  const noAsk = await pg.evaluate(() => !document.querySelector('[data-yn],[data-yn-k],#rv-biz-xlsx,#rv-bb-pay,#rv-bb-nopay,#rv-bb-rest') && !/답할 것|받습니까|확인표/.test(document.querySelector('#rv-biz-box')?.textContent ?? ''));
  await pg.evaluate(() => document.querySelector('[data-bf="all"]')?.click()); await pg.waitForTimeout(500); await openAll();
  const rPay = await row(kPay), rNo = await row(kNo), rAsk = await row(kAsk);
  const biz1 = await pg.evaluate(() => JSON.parse(localStorage.getItem('vat-review-v1') || '{}').biz || {});
  ok('G38 세부사업 표 — 돈 받는 시설(정해진 것)만 청구 · 돈 안 받는 시설·모르는 사업은 면세·행정 · 묻는 줄·확인표 없음', nPayRows === (fac ? 1 : 0) && noAsk && !!rPay && (fac ? /확인 없이 넣음/.test(rPay.chip) && rPay.sel === fac.id && rPay.claim !== '0' : /면세·행정/.test(rPay.chip)) && !!rNo && /면세·행정/.test(rNo.chip) && rNo.claim === '0' && !!rAsk && /면세·행정/.test(rAsk.chip) && rAsk.fac === '면세·행정' && rAsk.claim === '0' && !biz1[kAsk] && !biz1[kNo], JSON.stringify({ fac: fac?.name, nPayRows, noAsk, rPay, rNo, rAsk, b: biz1 }));
  const todo = await pg.evaluate(() => document.querySelector('#rf-mytodo')?.textContent?.replace(/\s+/g, ' ') ?? '');
  ok('G38b 담당자가 할 일 — 확인·정하기 항목 없음(받기 → 홈택스 신청 → 세입 처리)', !/시설 정하기|확인 질문|세무서에 내기 전 확인|받는 쪽 번호 확인|증빙 확인|정산 확인|부서별 확인표/.test(todo) && (!todo || /홈택스/.test(todo)), todo.slice(0, 400));
  await pg.evaluate(() => localStorage.removeItem('vat-review-v1')); }
/* G39 사용료 수입 실적표 올리기 → 과세기간별 과세·면세 공급가액(psplit) 자동 입력(2026-12-08 운영자 '체육시설 사용료 수입 실적은 반영했어?') — 과세기간별 비율 시설(period_split)이 없는 지자체는 건너뜀 */
{ await pg.evaluate(() => localStorage.removeItem('vat-review-v1')); await pg.goto(base + '/vat/review/'); await pg.waitForTimeout(2500);
  const pf = await pg.evaluate(() => { const o = JSON.parse(localStorage.getItem('vat-org-v1') || 'null'); const f = (o?.facilities ?? []).find(x => x.pmode && x.track !== false); if (!f) return null; const tok = s => (s ?? '').replace(/\(.*?\)/g, ' ').split(/[·,\s/]+/).filter(t => t.length >= 2 && !/^(사용료|임대료|대관료|입장료|이용료|과세|면세|등)$/.test(t))[0] ?? ''; const g = (o?.facilities ?? []).find(x => !x.pmode && !x.sub && !x.works && x.parking !== 'common' && x.track !== false && x.type === 'sports' && x.name.split('(')[0].trim().length >= 4); return { id: f.id, name: f.name, base: f.name.split('(')[0].trim(), tx: tok(f.plabel?.tax), ex: tok(f.plabel?.ex), g: g ? { id: g.id, base: g.name.split('(')[0].trim() } : null }; });
  if (pf) { const y0 = new Date().getFullYear() - 2;
    /* 과세기간별 비율 시설이 아닌 과세 시설 줄(이름 한 글자 오타)은 연간 실적(feeYears)으로 — 사용료 수입 대조에 씀(2026-12-08 '사용료 수입 대조 시트도 연도별 실적으로 바꿔') */
    const gb = pf.g ? pf.g.base.slice(0, -1) + (pf.g.base.endsWith('장') ? '잠' : '장') : '';
    const C = '체육시설별 사용료 수입 실적\n,' + [y0, y0 + 1].map(y => `${y}년`).join(',') + ',비고\n' + `${pf.base}(${pf.tx})_과세,11000000,22000000,\n${pf.base}(${pf.ex})_면세,30000000,30000000,\n시험다른시설(수영장)_과세,5000000,5000000,\n${pf.g ? `${gb}(시험)_과세,7700000,8800000,\n` : ''}`;
    await pg.setInputFiles('#rf-all-file', [{ name: '체육시설_사용료_수입_실적.csv', mimeType: 'text/csv', buffer: Buffer.from('﻿' + C) }]); await pg.waitForTimeout(3500);
    const ps = await pg.evaluate(id => { const o = JSON.parse(localStorage.getItem('vat-org-v1') || 'null'); return (o?.facilities ?? []).find(x => x.id === id)?.psplit ?? null; }, pf.id);
    const li = await pg.$$eval('#rf-all-list li', ls => ls.map(l => l.textContent.replace(/\s+/g, ' ')).filter(t => /실적표/.test(t)).join(' | '));
    const k1 = `${y0}-1`, k2 = `${y0 + 1}-2`, v1 = ps?.[k1], v2 = ps?.[k2];
    ok('G39 사용료 수입 실적표 → 과세기간별 공급가액(연간 ÷ 2, 과세 줄은 ÷ 1.1, 이름표로 과세·면세 자리)', !!v1 && v1.tax === Math.round(11000000 / 1.1 / 2) && v1.ex === 15000000 && !!v2 && v2.tax === Math.round(22000000 / 1.1 / 2) && v2.ex === 15000000 && /과세기간별 과세·면세 공급가액으로 넣음/.test(li) && /쓰지 않은 줄 1개/.test(li), JSON.stringify({ pf, ps, li }).slice(0, 500)); }
  if (pf) { const y0 = new Date().getFullYear() - 2;
    const fy = await pg.evaluate(ids => { const o = JSON.parse(localStorage.getItem('vat-org-v1') || 'null'); return ids.map(id => (o?.facilities ?? []).find(x => x.id === id)?.feeYears ?? null); }, [pf.id, pf.g?.id ?? '']);
    const a = fy[0]?.[String(y0)], b = fy[1]?.[String(y0)], b2 = fy[1]?.[String(y0 + 1)];
    ok('G39b 실적표 연간 실적(feeYears) — 비율 시설(과세 ÷ 1.1·면세)과 그 밖의 과세 시설(이름 한 글자 오타도 같은 시설로) — 사용료 수입 대조에 씀', !!a && a.tax === Math.round(11000000 / 1.1) && a.ex === 30000000 && (!pf.g || (!!b && b.tax === 7000000 && !!b2 && b2.tax === 8000000)), JSON.stringify({ g: pf.g, fy }).slice(0, 400)); }
  /* G39c 반기 시트의 석 달 칸(2024년 1~3월·4~6월 …, 2026-12-24 수성구 5차 회신 실적표): 비율 시설은 그 과세기간에 더하고, 매출을 함께 고치는 시설(confirmed.amend)은 신고서 기간별 수납액(salesIn) — 이름이 다른데 '부가세액'이라 적힌 줄도 그 시설 줄 */
  { const t = await pg.evaluate(() => { const o = JSON.parse(localStorage.getItem('vat-org-v1') || 'null'); const F = o?.facilities ?? []; const p = F.find(x => x.pmode && x.track !== false); const a = F.find(x => !x.pmode && !x.sub && !x.works && x.track !== false && (x.confirmed?.amend ?? []).length); const tok = s => (s ?? '').replace(/\(.*?\)/g, ' ').split(/[·,\s/]+/).filter(t => t.length >= 2 && !/^(사용료|임대료|대관료|입장료|이용료|과세|면세|등)$/.test(t))[0] ?? '';
      return p && a ? { p: { id: p.id, base: p.name.split('(')[0].trim(), tx: tok(p.plabel?.tax) }, a: { id: a.id, base: a.name.split('(')[0].trim(), y: a.confirmed.amend[0].split('-')[0], am: a.confirmed.amend } } : null; });
    if (t && t.a.am.includes(`${t.a.y}-1`) && t.a.am.includes(`${t.a.y}-2`)) { const Y = t.a.y;
      const C = '체육시설별 사용료 수입 실적\n,,' + ['1월~3월', '4월~6월', '7월~9월', '10월~12월'].map(m => `${Y}년 ${m}`).join(',') + ',비고\n' + `${t.p.base}(${t.p.tx})_과세,공급가액,100,200,300,,\n,부가세액,10,20,30,,\n${t.a.base}(시험)_과세,부가세액,개관 전,1100000,2200000,3300000,\n`;
      await pg.setInputFiles('#rf-all-file', [{ name: '체육시설_사용료_수입_실적_분기.csv', mimeType: 'text/csv', buffer: Buffer.from('\ufeff' + C) }]); await pg.waitForTimeout(3500);
      const r = await pg.evaluate(ids => { const o = JSON.parse(localStorage.getItem('vat-org-v1') || 'null'); const F = o?.facilities ?? []; return { ps: F.find(x => x.id === ids[0])?.psplit ?? null, si: F.find(x => x.id === ids[1])?.salesIn ?? null }; }, [t.p.id, t.a.id]);
      ok('G39c 석 달 칸 → 과세기간 합(비율 시설)·신고서 기간 수납액(함께 고치는 매출)', r.ps?.[`${Y}-1`]?.tax === 300 && r.ps?.[`${Y}-2`]?.tax === 300 && r.si?.[`${Y}-04`] === 1100000 && r.si?.[`${Y}-07`] === 2200000 && r.si?.[`${Y}-10`] === 3300000 && !(`${Y}-01` in (r.si ?? {})), JSON.stringify({ t, r }).slice(0, 500)); } }
  await pg.evaluate(() => localStorage.removeItem('vat-review-v1')); }
ok('G10 404·스크립트 오류 없음', bad.length === 0 && errs.length === 0, [...bad, ...errs].join(' ; '));
await browser.close();
console.log(fail ? `실패 ${fail}` : '모두 통과'); process.exit(fail ? 1 : 0);
