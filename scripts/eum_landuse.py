#!/usr/bin/env python3
"""토지이음(eum.go.kr) 토지이용계획 열람 화면을 브라우저(Playwright)로 그려 필지의 지목·면적·용도지역·지구·도시계획시설을 로그로 찍는다.
저장소 변경 없음(확인용). 브이월드 API 는 해외 IP 를 막고(502), 토지이음 화면은 미국 러너에서도 열린다(2026-12-01 확인).

쓰는 곳: 지자체 부가세 돌려받기 — 체육공원·운동장이 도시계획시설 '공원'(체육공원 운영업 면세, 재경부 부가가치세제과-306)인지
'체육시설'(기타 스포츠시설 운영업 과세)인지 가른다. 지목(공원·체육용지)도 함께.
사용: python3 scripts/eum_landuse.py '이름=PNU 19자리 또는 주소·건물명;…'
"""
import re, sys, time
from playwright.sync_api import sync_playwright

BASE = "https://www.eum.go.kr/web/ar/lu/luLandDet.jsp"


def section(txt: str) -> str:
    t = re.sub(r"[ \t]+", " ", txt)
    i = t.find("소재지"); j = t.find("확인도면", i + 1)
    if i < 0: return ""
    s = t[i:(j if j > 0 else i + 3000)]
    return re.sub(r"\s*\n\s*", " ‖ ", s)[:2500]


def run(targets):
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(locale="ko-KR")
        for item in targets:
            name, _, q = item.partition("="); q = (q or name).strip()
            print(f"\n## {name} — {q}", flush=True)
            try:
                if re.fullmatch(r"\d{19}", q):
                    pg.goto(f"{BASE}?selGbn=umd&isNoScr=script&mode=search&pnu={q}", timeout=60000)
                else:
                    pg.goto(BASE, timeout=60000); time.sleep(2)
                    box = pg.locator("input[type=text]:visible").filter(has_not=pg.locator("[readonly]")).first
                    for sel in ("#recSearch", "input[placeholder*='지번']", "input[title*='주소']", "input[type=text]:visible"):
                        if pg.locator(sel).count(): box = pg.locator(sel).first; break
                    box.fill(q); box.press("Enter"); time.sleep(4)
                    lst = pg.locator("a:visible", has_text=re.compile(r"(대구|달성|수성)"))
                    if "pnu=" not in pg.url and lst.count():
                        print("  후보:", " / ".join(lst.nth(k).inner_text().strip()[:60] for k in range(min(5, lst.count()))))
                        lst.first.click(); time.sleep(4)
                pg.wait_for_load_state("networkidle", timeout=30000); time.sleep(2)
                m = re.search(r"pnu=(\d{19})", pg.url)
                print("  주소창:", pg.url[-60:], "PNU", m.group(1) if m else "-")
                sec = section(pg.inner_text("body"))
                print("  ", sec if sec else "(지목·용도 칸을 못 찾음)", flush=True)
            except Exception as e:
                print("  오류:", e, flush=True)
        b.close()


if __name__ == "__main__":
    run([x for x in sys.argv[1].split(";") if x.strip()])
