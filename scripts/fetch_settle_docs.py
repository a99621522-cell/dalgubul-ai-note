#!/usr/bin/env python3
"""지자체 결산서(세입결산) PDF 받기 → pdftotext -layout → data/vat/revenue/settle/<key>_<year>_<n>.txt.gz (운영자 지시 2026-12-02 '2번부터 해').

까닭: 과세·면세가 섞인 시설의 공통 지출은 그 과세기간의 공급가액 비율로 나눈다(부가가치세법 시행령 제81조 제1항).
예산 비율을 지난 기간에 쓰지 않으려고 그해 수입 실적(결산)을 찾는다 — 결산서는 공개 자료(공공누리).

대구시: 주민참여 재정 포털 결산(jumin.daegu.go.kr/budget/account/accountSheet.do) — 해마다 결산서 파일 목록(filedownload('…pdf')),
POST /budget/account/fileDownload.do (CSRFToken·fileName). 파일 이름에 '세입'이 든 것만 받는다(--all 이면 목록만 모두 찍음).
받은 뒤 시설 낱말(--grep)이 든 줄을 앞뒤 줄과 함께 로그로 찍는다.

사용: python3 scripts/fetch_settle_docs.py --years 2021,2022,2023,2024,2025 [--list] [--grep 정규식] [--curl]
"""
from __future__ import annotations

import gzip
import re
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_revenue_docs as F  # noqa: E402  get()·curl 대체·재시도를 같이 쓴다

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "vat" / "revenue" / "settle"
BASE = "https://jumin.daegu.go.kr/budget/account"
GREP = r"명복공원|매점|간송|스타디움|체육시설관리|대구체육관|시민운동장|복합문화센터|물빛|지하도상가|혁신지원센터|지식산업센터"


def arg(name: str, default: str = "") -> str:
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


def token(html: str) -> str:
    m = re.search(r'name="CSRFToken"\s+value="([^"]+)"', html) or re.search(r'value="([^"]+)"\s+name="CSRFToken"', html)
    return m.group(1) if m else ""


def dalseong(years: list[str], grep: re.Pattern) -> int:
    """달성군: 누리집 '결산서' 쪽의 해마다 한 파일(images/content/<연도> 회계연도 결산서.pdf) — 크기가 커서 시설 낱말 든 줄 앞뒤만 남긴다."""
    from urllib.parse import quote
    tmp = Path(tempfile.mkdtemp()); n = 0
    for y in years:
        url = "https://www.dalseong.daegu.kr/cmsh/dalseong.daegu.kr/images/content/" + quote(f"{y} 회계연도 결산서.pdf")
        pdf = tmp / f"{y}.pdf"
        data = F.get(url, out=pdf, referer="https://www.dalseong.daegu.kr/index.do?menu_id=00002056", tries=3, timeout=600, backoff=20)
        if not data.startswith(b"%PDF"):
            print(f"!! 달성군 {y}: PDF 아님({len(data)}B)"); continue
        txt = tmp / f"{y}.txt"; subprocess.run(["pdftotext", "-layout", str(pdf), str(txt)], capture_output=True)
        lines = txt.read_text(encoding="utf-8", errors="ignore").splitlines() if txt.exists() else []
        keep: set[int] = set()
        for k, l in enumerate(lines):
            if grep.search(l):
                keep.update(range(max(0, k - 3), min(len(lines), k + 4)))
        dest = OUT / f"dalseong_{y}_excerpt.txt.gz"
        with gzip.open(dest, "wt", encoding="utf-8") as fh:
            fh.write(f"# 출처: 대구광역시 달성군 {y} 회계연도 결산서(누리집 결산서 쪽) — 시설 낱말 든 줄 앞뒤만 발췌, 원문 {len(lines)}줄\n")
            last = -2
            for k in sorted(keep):
                if k != last + 1: fh.write("…\n")
                fh.write(f"{k + 1}: {lines[k]}\n"); last = k
        print(f"== 달성군 {y}: {len(data) // 1024}KB, {len(lines)}줄, 발췌 {len(keep)}줄 → {dest.name}")
        for k in sorted(keep)[:200]:
            print(f"   {k + 1}: {lines[k].rstrip()[:200]}")
        n += 1
    return n


def revstate(dates: list[str], grep: re.Pattern, gov: str = "01") -> None:
    """대구시 주민참여 재정 포털 '세입현황'(texoperateRevenueState.do): 날짜(ymd)까지의 세입코드별 누계 — 반기 끝(06-30·12-31) 누계로 과세기간별 수입을 본다."""
    tmp = Path(tempfile.mkdtemp()); jar = tmp / "jar"
    url = "https://jumin.daegu.go.kr/budget/texoperate/texoperateRevenueState.do"
    page = F.get(url, jar=jar, tries=6, timeout=60, backoff=30).decode("utf-8", "ignore")
    tk = token(page)
    if not tk:
        print("!! 세입현황 화면·토큰 없음"); return
    for d in dates:
        html = F.get(url, post={"CSRFToken": tk, "localGovCd": gov, "searchYear": d[:4], "ymd": d}, referer=url, jar=jar, tries=4, timeout=90, backoff=20).decode("utf-8", "ignore")
        tk = token(html) or tk
        rows = [re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " | ", r)).strip(" |") for r in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S)]
        print(f"== 세입현황 {gov} {d}: 행 {len(rows)}개")
        for r in rows[:8]:
            print(f"   {r[:220]}")
        for r in rows:
            if grep.search(r):
                print(f"   * {r[:220]}")
        m = re.findall(r"(ajax|url)\s*:\s*['\"]([^'\"]+)", html)
        if m and d == dates[0]:
            print("   스크립트 요청:", ", ".join(sorted({x[1] for x in m}))[:300])


def main() -> int:
    F.USE_CURL = "--curl" in sys.argv
    years = [y for y in arg("--years", "2021,2022,2023,2024,2025").split(",") if y]
    grep = re.compile(arg("--grep", GREP))
    OUT.mkdir(parents=True, exist_ok=True)
    if "--revstate" in sys.argv:
        revstate(arg("--dates", "2025-06-30,2025-12-31").split(","), re.compile(arg("--grep", GREP + "|사용료|입장료|매점|임대")), arg("--gov-cd", "01"))
        return 0
    if "--dalseong" in sys.argv:
        dalseong(years, re.compile(arg("--grep", "화석박물관|카페|뮤지엄|관람료")))
        return 0
    tmp = Path(tempfile.mkdtemp())
    jar = tmp / "jar"
    F.CURL_FOR = True   # 포털은 세션 쿠키·CSRF 를 쓰므로 curl 쿠키 통을 쓴다
    page = F.get(f"{BASE}/accountSheet.do", jar=jar, tries=6, timeout=60, backoff=30).decode("utf-8", "ignore")
    tk = token(page)
    if not tk:
        print("!! 결산 화면 또는 CSRF 토큰을 받지 못함")
        return 3
    saved = 0
    for y in years:
        html = F.get(f"{BASE}/accountSheet.do", post={"CSRFToken": tk, "gubunYear": y}, referer=f"{BASE}/accountSheet.do", jar=jar, tries=4, timeout=60, backoff=20).decode("utf-8", "ignore")
        tk = token(html) or tk
        rows = re.findall(r"<tr>(.*?)</tr>", html, re.S)
        names: list[tuple[str, str]] = []
        for r in rows:
            m = re.search(r"filedownload\(\s*[\"']([^\"']+)[\"']", r)
            if not m:
                continue
            label = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", r)).strip()
            names.append((m.group(1), label))
        print(f"== {y} 결산서 파일 {len(names)}개")
        for n, lab in names:
            print(f"   {n}  ← {lab[:80]}")
        if "--list" in sys.argv:
            continue
        for i, (n, lab) in enumerate(names):
            if not re.search(arg("--pick", "일반회계 ?세입결산"), f"{n} {lab}"):   # 기본: 일반회계 세입결산(시설 사용료·매점 수입이 든 곳)
                continue
            pdf = tmp / f"{y}_{i}.pdf"
            data = F.get(f"{BASE}/fileDownload.do", out=pdf, post={"CSRFToken": tk, "fileName": n}, referer=f"{BASE}/accountSheet.do", jar=jar, tries=4, timeout=240, backoff=20)
            if not data.startswith(b"%PDF"):
                print(f"   !! {n}: PDF 아님({len(data)}B)")
                continue
            txt = tmp / f"{y}_{i}.txt"
            subprocess.run(["pdftotext", "-layout", str(pdf), str(txt)], capture_output=True)
            if not txt.exists():
                print(f"   !! {n}: 글자 없음")
                continue
            body = txt.read_text(encoding="utf-8", errors="ignore")
            dest = OUT / f"daegu_{y}_{i:02d}.txt.gz"
            with gzip.open(dest, "wt", encoding="utf-8") as fh:
                fh.write(f"# 출처: 대구광역시 주민참여 재정 포털 결산서 {y}회계연도 — {n}\n# {lab}\n")
                fh.write(body)
            saved += 1
            lines = body.splitlines()
            hits = [k for k, l in enumerate(lines) if grep.search(l)]
            print(f"   받음 {n} → {dest.name} ({len(lines)}줄, 낱말 든 줄 {len(hits)}개)")
            for k in hits[:120]:
                for l in lines[max(0, k - 1):k + 2]:
                    print(f"     | {l.rstrip()[:200]}")
                print("     |")
    print(f"저장 {saved}개")
    return 0


if __name__ == "__main__":
    sys.exit(main())
