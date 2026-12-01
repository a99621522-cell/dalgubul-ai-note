#!/usr/bin/env python3
"""공개 누리집 화면·파일을 증빙으로 저장한다 — 화면은 브라우저(Playwright)로 그려 PDF(A4) + 전체 화면 PNG, 파일 주소(.pdf·.hwp·.xlsx 등)는 그대로 받는다.
결과는 out 폴더 → 워크플로가 아티팩트로 올린다(저장소에는 넣지 않음). 받은 날·주소를 manifest.csv 에 남긴다.

쓰는 곳: 지자체 부가세 돌려받기 — 경정청구 때 세무서에 낼 공개 자료 증빙(시설 요금·층별 면적·세입예산서 등, 운영자 지시 2026-12-01 '관련자료는 증빙할 수 있도록 다운받아놔').
사용: python3 scripts/save_pages.py out '이름=주소;이름=주소'
"""
import csv, datetime, os, re, sys, time, urllib.request
from playwright.sync_api import sync_playwright

FILE_RE = re.compile(r"\.(pdf|hwp|hwpx|xls|xlsx|xlsm|zip|doc|docx)(\?|$)", re.I)


def safe(n: str) -> str:
    return re.sub(r'[\\/:*?"<>|\s]+', '_', n).strip('_')[:80]


def main():
    out, spec = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    items = [x.partition('=') for x in spec.split(';') if x.strip()]
    rows = []
    now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).strftime('%Y-%m-%d %H:%M KST')
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(locale='ko-KR', viewport={'width': 1366, 'height': 900}, accept_downloads=True)
        pg = ctx.new_page()
        for i, (name, _, url) in enumerate(items, 1):
            name, url = name.strip(), url.strip() or name.strip()
            base = f"{i:02d}_{safe(name)}"
            ok, note = False, ''
            for k in range(3):
                try:
                    if FILE_RE.search(url):
                        ext = FILE_RE.search(url).group(1).lower()
                        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (daitda-vat evidence)'})
                        with urllib.request.urlopen(req, timeout=90) as r: data = r.read()
                        open(os.path.join(out, f"{base}.{ext}"), 'wb').write(data); note = f"파일 {len(data):,}B"
                    else:
                        pg.goto(url, timeout=90000, wait_until='networkidle'); time.sleep(2)
                        pg.screenshot(path=os.path.join(out, f"{base}.png"), full_page=True)
                        pg.emulate_media(media='screen')
                        pg.pdf(path=os.path.join(out, f"{base}.pdf"), format='A4', print_background=True, margin={'top': '10mm', 'bottom': '10mm', 'left': '8mm', 'right': '8mm'})
                        note = f"화면 PDF·PNG (제목: {pg.title()[:60]})"
                    ok = True; break
                except Exception as e:
                    note = f"실패: {e}"[:200]; time.sleep(5 * (k + 1))
            print(f"{base}: {note}", flush=True)
            rows.append({'번호': i, '이름': name, '주소': url, '받은 때': now, '결과': note})
        b.close()
    with open(os.path.join(out, 'manifest.csv'), 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=['번호', '이름', '주소', '받은 때', '결과']); w.writeheader(); w.writerows(rows)


if __name__ == '__main__':
    main()
