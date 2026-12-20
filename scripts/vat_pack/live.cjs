// 부가세 돌려받기 화면(/vat/review/)에 기관 자료를 차례로 올리고, 분기 묶음(zip)·신고서 대비 비교(xlsx)를 내려받는다.
// 2026-12-20 운영자 '그렇게해'(앱 평가 — 다른 사람도 명령 한 줄로 다시 만들 수 있게). 기관 자료는 저장소 밖 폴더에서 읽는다.
// 사용: node scripts/vat_pack/live.cjs <화면 주소> <출력 폴더> <올릴 묶음>...
//   올릴 묶음 = 폴더[+폴더…][:정규식][@한 번에 올릴 개수]   예) in/works:xlsx?$  in/filed+in/ehojo:(pdf|txt)$  in/up5:xls$@6
//   묶음은 적은 순서대로 올리고, 하나 올릴 때마다 화면이 계산을 마칠 때까지 기다린다.
// 환경 LIVE_AFTER=<js> 면 내려받은 뒤 그 모듈(async (pg, { say, dl, text, waitIdle, OUT }) => …)을 부른다 — 실제 자료로 화면 시험.
// 결과: <출력 폴더>/분기_묶음.zip, 신고서대비_비교.xlsx, live.log 에 화면 요약(합계·분기 카드·할 일)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const [URL, OUT, ...SPECS] = process.argv.slice(2);
if (!URL || !OUT || !SPECS.length) { console.error('사용: node live.cjs <주소> <출력 폴더> <폴더[:정규식][@개수]>...'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const mime = n => /\.pdf$/i.test(n) ? 'application/pdf' : /\.xls$/i.test(n) ? 'application/vnd.ms-excel' : 'application/octet-stream';
const batches = SPECS.map(s => { const m = s.match(/^(.*?)(?::([^@]*))?(?:@(\d+))?$/); return { dir: m[1], re: new RegExp(m[2] || '.', 'i'), chunk: Number(m[3] || 0) }; });
const busy = pg => pg.evaluate(() => !!document.querySelector('.rf-busy') || !!document.getElementById('rf-reload'));
const waitIdle = async (pg, min = 4, max = 300) => { for (let i = 0; i < max; i++) { await pg.waitForTimeout(2000); if (!(await busy(pg)) && i >= min) return; } throw new Error('화면이 10분 넘게 계산 중'); };
const text = (pg, sel, n = 8000) => pg.evaluate(([s, n]) => (document.querySelector(s)?.innerText ?? '(없음)').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').slice(0, n), [sel, n]);
(async () => {
  const log = []; const say = (...a) => { const t = a.join(' '); log.push(t); console.log(t); };
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
  const errs = []; pg.on('pageerror', e => { errs.push(String(e)); say('화면 오류', String(e).slice(0, 300)); });
  await pg.goto(URL); await pg.waitForSelector('#rf-all-file', { state: 'attached', timeout: 60000 }); await pg.waitForTimeout(2500);
  for (const bt of batches) {
    const files = bt.dir.split('+').flatMap(d => fs.readdirSync(d).filter(n => bt.re.test(n) && fs.statSync(path.join(d, n)).isFile()).sort().map(n => path.join(d, n)));
    const names = files.map(f => path.basename(f));
    if (!names.length) { say('건너뜀(파일 없음)', bt.dir); continue; }
    const step = bt.chunk || names.length;
    for (let i = 0; i < names.length; i += step) {
      // 한글 파일 이름은 buffer 로(경로로 주면 Playwright 가 이름을 놓치는 일이 있음)
      await pg.setInputFiles('#rf-all-file', files.slice(i, i + step).map(f => ({ name: path.basename(f), mimeType: mime(f), buffer: fs.readFileSync(f) })));
      await waitIdle(pg, 6);
    }
    say('올림', bt.dir, names.length + '개', '|', (await text(pg, '#rf-all-msg', 300)).replace(/\n/g, ' '));
  }
  await pg.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true; }));
  say('--- 합계'); say(await pg.evaluate(() => [...document.querySelectorAll('#rf-sum > p, #rf-sum .rf-sum-l, #rf-sum-amt, #rf-sum-later')].map(e => e.innerText.replace(/\s+/g, ' ')).join('\n').slice(0, 2500)));
  say('--- 분기 카드'); say(await pg.evaluate(() => [...document.querySelectorAll('#rf-qtr li.rf-qc')].map(l => l.dataset.qkey + ' | ' + l.innerText.replace(/\s+/g, ' ').slice(0, 200)).join('\n')));
  say('--- 내가 할 일'); say(await text(pg, '#rf-mytodo', 6000));
  const dl = async (sel, file) => { const w = pg.waitForEvent('download', { timeout: 600000 }); await pg.click(sel); const d = await w; const p = path.join(OUT, file); await d.saveAs(p); say('내려받음', file, fs.statSync(p).size); };
  await dl('#rf-dl-q-all', '분기_묶음.zip');
  if (await pg.locator('#rf-dl-q-cmp').count()) await dl('#rf-dl-q-cmp', '신고서대비_비교.xlsx');
  if (process.env.LIVE_AFTER) await require(path.resolve(process.env.LIVE_AFTER))(pg, { say, dl, text, waitIdle, OUT });   // 화면 시험(저장소 밖 스크립트) — 자료를 다 올린 화면에서
  fs.writeFileSync(path.join(OUT, 'live.log'), log.join('\n') + '\n');
  await b.close();
  if (errs.length) { console.error('화면 오류', errs.length, '건 — live.log'); process.exit(3); }
})().catch(e => { console.error(e); process.exit(1); });
