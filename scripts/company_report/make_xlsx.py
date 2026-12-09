#!/usr/bin/env python3
"""기업 리포트 관리표(엑셀) — 운영자 지시 2026-12-09 '작성한 기업들은 엑셀파일로 만들어서 관리하게 쉽게 만들어'.

읽는 것: src/lib/reportFiles.ts(사이트에 올린 리포트), scripts/company_report/queue.csv(비상장 순서표),
         scripts/company_report/pending_entries.jsonl(작성했지만 목록 등록 전), scripts/state/dart_corp.json·company_financials.csv(상장사 구·군·매출)
쓰는 것: docs/drafts/대구기업_리포트_관리표.xlsx — 시트 '요약' · '기업 리포트'(회사 하나에 한 줄) · '비상장 순서표'(495곳, 상태·예정일) · '그 밖의 리포트'
매일 30곳을 올린 뒤 다시 돌린다(README '하루 한 번 할 일' 5번). 필요: pip install openpyxl
"""
from __future__ import annotations

import csv
import json
import re
from datetime import date, timedelta
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

ROOT = Path(__file__).resolve().parents[2]
SITE = "https://daitda.co.kr"
OUT = ROOT / "docs/drafts/대구기업_리포트_관리표.xlsx"
PER_DAY = 30
ALIAS = {"에스에프에이넥셀": "SFA넥셀", "에이치씨홈센타": "HC홈센타", "채비": "채비(주)", "에이치씨보광산업": "HC보광산업"}   # 리포트 제목 → DART 이름
QALIAS = {"에스테크": "S-Tech", "HD현대로보틱스": "에이치디현대로보틱스", "유엔디로보틱스": "유엔디"}   # 리포트 제목 → 감사보고서 순서표 이름


def report_files() -> list[dict]:
    s = (ROOT / "src/lib/reportFiles.ts").read_text(encoding="utf-8")
    body = s.split("export const REPORT_FILES", 1)[1]
    out = []
    for blk in re.findall(r"\{ slug: .*?date: '[\d-]+' \}", body, re.S):
        g = lambda k: (re.search(rf"{k}: '((?:[^'\\]|\\.)*)'", blk) or [None, ""])[1].replace("\\'", "'")
        topics = re.findall(r"'([^']*)'", (re.search(r"topics: \[([^\]]*)\]", blk) or [None, ""])[1])
        out.append({"slug": g("slug"), "title": g("title"), "summary": g("summary"), "topics": topics,
                    "date": g("date"), "hwpx": g("hwpx"), "pdf": g("pdf"), "href": g("href")})
    return out


def company_of(title: str) -> str:
    n = re.split(r"[,(]", title, 1)[0].strip()
    return n


def main() -> int:
    q = list(csv.DictReader(open(ROOT / "scripts/company_report/queue.csv", encoding="utf-8")))
    qslug = {r["slug"]: r for r in q if r["slug"]}
    qname = {r["name"]: r for r in q}
    pend = []
    pp = ROOT / "scripts/company_report/pending_entries.jsonl"
    if pp.exists():
        for line in pp.read_text(encoding="utf-8").splitlines():
            if line.strip():
                sl, ti, tp, sm = json.loads(line)
                pend.append({"slug": sl, "title": ti, "summary": sm, "topics": tp, "date": qslug.get(sl, {}).get("date", ""), "hwpx": f"/hwpx/{sl}.hwpx", "pending": True})
    files = report_files()
    corp = json.loads((ROOT / "scripts/state/dart_corp.json").read_text(encoding="utf-8"))
    byname = {v["name"]: v for v in corp.values() if isinstance(v, dict) and v.get("daegu")}
    fin = {}
    for r in csv.DictReader(open(ROOT / "scripts/data/company_financials.csv", encoding="utf-8")):
        if r["year"] >= fin.get(r["name"], {}).get("year", ""):
            fin[r["name"]] = r

    wb = Workbook()
    head_font, head_fill = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="1F4E79")

    def sheet(ws, cols, rows, widths):
        ws.append(cols)
        for c in ws[1]:
            c.font, c.fill, c.alignment = head_font, head_fill, Alignment(vertical="center", wrap_text=True)
        for r in rows:
            ws.append(r)
        for i, w in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(i)].width = w
        ws.freeze_panes = "B2"
        ws.auto_filter.ref = ws.dimensions
        for row in ws.iter_rows(min_row=2):
            for c in row:
                c.alignment = Alignment(vertical="top", wrap_text=isinstance(c.value, str) and len(c.value) > 40)
                if isinstance(c.value, str) and c.value.startswith("https://"):
                    c.hyperlink, c.style = c.value, "Hyperlink"

    # 기업 리포트(회사 하나에 한 줄)
    comp_rows, other_rows = [], []
    allr = [dict(f, pending=False) for f in files] + pend
    for f in allr:
        kind = "상장" if "상장기업" in f["topics"] else "비상장" if "비상장기업" in f["topics"] else ""
        name = company_of(f["title"])
        spaced = " " in name
        if spaced:   # '대성하이텍 진출 선언', 'iM금융지주 3분기 실적' 처럼 회사 이름 뒤에 말이 붙은 제목
            name = name.split()[0]
        name = re.sub(r"\(.*$", "", name)
        qq = qslug.get(f["slug"]) or qname.get(QALIAS.get(name, name))
        known = name in byname or ALIAS.get(name) in byname or qq is not None
        is_company = bool(kind) and (known or (not spaced and "," in f["title"]))
        if not is_company:
            other_rows.append([f["date"], f["title"], ", ".join(f["topics"]), f"{SITE}/policy/{f['slug']}/"])
            continue
        v = byname.get(ALIAS.get(name, name)) or next((x for n, x in byname.items() if n and (n in name or name.startswith(n))), None)
        if qq:
            dist, grp, sales = qq["district"], qq["group"], int(qq["sales_eok"] or 0)
        elif v:
            dist = (v.get("region") or "").replace("대구광역시 ", "")
            fr = fin.get(v["name"])
            sales = round(int(fr["revenue"]) / 1e8) if fr and fr.get("revenue") else None
            grp = v.get("induty_code", "")
        else:
            dist, grp, sales = "", "", None
        comp_rows.append([name, kind, dist, grp, sales, f["title"], f["date"], "작성 — 목록 등록 전" if f["pending"] else "사이트에 있음",
                          f"{SITE}/policy/{f['slug']}/", f"{SITE}{f['hwpx']}" if f.get("hwpx") else "", f["slug"], ""])
    comp_rows.sort(key=lambda r: (r[1] != "상장", r[0]))
    comp_rows = [[i] + r for i, r in enumerate(comp_rows, 1)]

    # 비상장 순서표 — 예정일은 오늘 뒤 하루 30곳으로 어림
    ko = {"todo": "예정", "doing": "쓰는 중", "written": "작성(등록 전)", "site": "사이트에 있음", "draft": "초안만(운영자 수정 대기)", "skip": "건너뜀"}
    today, n_todo = date.today(), 0
    qrows = []
    for i, r in enumerate(q, 1):
        plan = ""
        if r["status"] == "todo":
            plan = (today + timedelta(days=1 + n_todo // PER_DAY)).isoformat()
            n_todo += 1
        site = f"{SITE}/policy/{r['slug']}/" if r["slug"] and r["status"] in ("site", "written") else ""
        qrows.append([i, r["name"], r["district"], r["group"], r["ksic"], r["fy"], int(r["sales_eok"] or 0), ko.get(r["status"], r["status"]), r["date"], plan, site, r["corp_code"], ""])

    ws = wb.active
    ws.title = "요약"
    cnt = lambda k: sum(1 for r in comp_rows if r[2] == k)
    st = {k: sum(1 for r in q if r["status"] == k) for k in ko}
    summary = [
        ["대구 기업 리포트 관리표", ""], ["만든 날", today.isoformat()], ["", ""],
        ["사이트·작성 회사 리포트", len(comp_rows)], ["  상장", cnt("상장")], ["  비상장", cnt("비상장")],
        ["그 밖의 리포트(종합·정책 자료)", len(other_rows)], ["", ""],
        ["비상장 순서표(감사보고서 있는 대구 본사 제조업)", len(q)],
    ] + [[f"  {ko[k]}", v] for k, v in st.items() if v] + [
        ["", ""], ["하루에 쓰는 곳", PER_DAY], ["남은 곳이 끝나는 날(어림)", (today + timedelta(days=-(-st.get("todo", 0) // PER_DAY))).isoformat() if st.get("todo") else "끝"],
        ["", ""], ["시트", "기업 리포트 = 회사 하나에 한 줄(사이트 주소·한글 파일) / 비상장 순서표 = 495곳 상태·예정일 / 그 밖의 리포트"],
        ["메모 칸", "각 시트 맨 오른쪽 '메모'는 운영자용 빈칸(다시 만들면 지워지니 따로 적을 것은 다른 이름으로 저장)"],
    ]
    for r in summary:
        ws.append(r)
    ws["A1"].font = Font(bold=True, size=14)
    ws.column_dimensions["A"].width, ws.column_dimensions["B"].width = 46, 70

    sheet(wb.create_sheet("기업 리포트"),
          ["번호", "회사", "구분", "구·군", "업종", "매출(억 원, 최근)", "리포트 제목", "올린 날", "상태", "사이트 주소", "한글 파일", "slug", "메모"],
          comp_rows, [6, 18, 7, 9, 12, 10, 60, 11, 14, 48, 52, 32, 20])
    sheet(wb.create_sheet("비상장 순서표"),
          ["순서", "회사", "구·군", "산업 묶음", "업종 코드", "사업연도", "매출(억 원)", "상태", "작성일", "예정일(어림)", "사이트 주소", "DART 고유번호", "메모"],
          qrows, [6, 20, 9, 12, 9, 8, 10, 18, 11, 12, 48, 12, 20])
    sheet(wb.create_sheet("그 밖의 리포트"), ["올린 날", "제목", "주제", "사이트 주소"], other_rows, [11, 70, 30, 48])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUT)
    print(f"{OUT} — 회사 리포트 {len(comp_rows)}(상장 {cnt('상장')}·비상장 {cnt('비상장')}), 그 밖 {len(other_rows)}, 순서표 {len(q)} {st}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
