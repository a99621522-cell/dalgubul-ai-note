// 수성구 결과 확인·제출 UX 측정(docs/prompts/vat_suseong_result_submit.md 1·5단계).
// 지어낸 신고서 20장(ux3) + e호조 지출 텍스트 1개(ux3_ehojo, 2만 건) + 공사 내역서 시험 파일 4개를 한 번에 놓고 '결과 → 한 분기 서류 받기'까지 잰다.
// 쓰는 법: node scripts/vat_suseong_submit_measure.mjs --base http://localhost:4414 --label before > docs/design/vat-suseong-submit-before.tsv  (수성구 전용 빌드)
import { chromium } from 'playwright'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { ehojoTsv } from './fixtures/hometax/ux3_ehojo.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const base = arg('--base', 'http://localhost:4414'), label = arg('--label', 'now');
const HX = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'hometax');
const filed = fs.readdirSync(path.join(HX, 'ux3')).sort().map(f => path.join(HX, 'ux3', f));
const works = fs.readdirSync(path.join(HX, 'works')).filter(f => !/README/.test(f)).map(f => path.join(HX, 'works', f));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vat-sub-')); const eh = path.join(tmp, 'ehojo_expense.txt'); fs.writeFileSync(eh, ehojoTsv(20000));
const files = [...filed, eh, ...works];
const JARGON = /\(\d{1,2}\)|[⑤⑩⑪⑫⑭⑮⑯⑰⑱⑲⑳]|안분|면세비율|정산|재계산|과세표준|불공제|매입세액|경정청구|기한후신고/g;
/* 풀이가 붙은 낱말(? 단추가 같은 줄에 있거나, 쉬운 말이 함께 있는 줄)은 세지 않는다 */
const jargon = pg => pg.evaluate(src => { const rx = new RegExp(src, 'g'); const el = document.getElementById('rf-go3'); if (!el) return -1; let n = 0;
  const walk = (node) => { for (const c of node.children) { if (!c.checkVisibility()) continue; if (c.matches('p,li,h3,h4,summary,td,th,div.rf-qc-h,div.rf-qc-why') && !c.querySelector('p,li,div,table')) { const t = c.innerText; const help = !!c.querySelector('button.help'); if (!help && !/공제받은|공제받지|돌려받|빼고|나누어|다시 셈|미리 낸|낼 세금|산 물건/.test(t)) n += (t.match(rx) ?? []).length; } else walk(c); } };
  walk(el); return n; }, JARGON.source);
const vis = (pg, sel) => pg.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.checkVisibility() && e.getBoundingClientRect().height > 0).length, sel);
const browser = await chromium.launch();
console.log(['label', 'viewport', 'actions_to_amount', 'drop_to_amount_s', 'files_check', 'chars_result_to_first_quarter_dl', 'result_jargon_unexplained', 'clicks_to_quarter_docs', 'quarter_zip_names', 'h_scroll_px', 'wide_tables', 'controls_visible', 'page_screens'].join('\t'));
for (const vp of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
  const c = await browser.newContext({ viewport: vp, acceptDownloads: true }); const pg = await c.newPage();
  await pg.goto(base + '/vat/review/', { waitUntil: 'load' }); await pg.waitForTimeout(4000); await pg.waitForLoadState('load'); await pg.evaluate(() => { localStorage.clear(); try { indexedDB.deleteDatabase('vat-store'); } catch { /* */ } }); await pg.reload({ waitUntil: 'load' }); await pg.waitForTimeout(3000); await pg.waitForLoadState('load');
  await pg.waitForSelector('#rf-all-file', { state: 'attached', timeout: 60000 }); await pg.waitForTimeout(2500);
  let A = 0; const t0 = Date.now(); await pg.setInputFiles('#rf-all-file', files); A++;
  await pg.waitForFunction(() => /\d원/.test(document.getElementById('rf-sum-amt')?.textContent ?? ''), null, { timeout: 240000 }).catch(() => {});
  await pg.waitForFunction(() => /\d+건/.test(document.getElementById('rv-stat')?.textContent ?? ''), null, { timeout: 240000 }).catch(() => {});
  await pg.waitForTimeout(2500); const dropS = ((Date.now() - t0) / 1000).toFixed(1);
  const fcheck = (await pg.evaluate(() => document.getElementById('rf-need')?.innerText ?? '')).replace(/\s+/g, ' ').match(/\d+\s*\/\s*\d+/g)?.join(' ') ?? '-';
  /* 한 분기 서류 받기 단추가 보이기까지 누르기 수 */
  let clicks = 0; let q0 = await pg.locator('#rf-dl-q-0').isVisible().catch(() => false);
  if (!q0) { const sm = pg.locator('#rf-qtr > summary'); if (await sm.isVisible().catch(() => false)) { await sm.click(); clicks++; } await pg.waitForSelector('#rf-dl-q-0', { timeout: 60000 }).catch(() => {}); q0 = await pg.locator('#rf-dl-q-0').isVisible().catch(() => false); }
  const chars = q0 ? await pg.evaluate(() => { const s = document.getElementById('rf-go3'); const b = document.getElementById('rf-dl-q-0'); const r = document.createRange(); r.setStartBefore(s); r.setEndBefore(b); return r.toString().replace(/\s+/g, ' ').length; }) : -1;
  const jg = await jargon(pg);
  let names = '-'; if (q0) { const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 180000 }).catch(() => null), pg.click('#rf-dl-q-0')]); clicks++; if (dl) { const fp = path.join(tmp, 'q0.zip'); await dl.saveAs(fp); names = (await import('node:child_process')).execSync(`unzip -Z1 "${fp}"`).toString().split('\n').filter(Boolean).map(n => n.split('/').pop()).filter(Boolean).map(n => n.slice(0, 3)).join(','); } }
  const hs = await pg.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth));
  const wide = await pg.evaluate(() => [...document.querySelectorAll('#rf-go3 table')].filter(t => t.checkVisibility() && t.scrollWidth > (t.closest('.scroll-x') ?? t.parentElement).clientWidth + 2).length);
  const ctl = await vis(pg, '#rf-go3 button, #rf-go3 select, #rf-go3 input:not([type=hidden]), #rf-go3 summary, #rf-go3 a');
  const screens = (await pg.evaluate(() => document.documentElement.scrollHeight) / vp.height).toFixed(1);
  console.log([label, `${vp.width}x${vp.height}`, A, dropS, fcheck, chars, jg, clicks, names, hs, wide, ctl, screens].join('\t'));
  await c.close();
}
await browser.close(); fs.rmSync(tmp, { recursive: true, force: true });
