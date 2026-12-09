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
ALIAS = {"에스에프에이넥셀": "SFA넥셀", "에이치씨홈센타": "HC홈센타", "채비": "채비(주)", "에이치씨보광산업": "HC보광산업", "에이치에스화성": "HS화성", "케이비아이메탈": "KBI메탈", "티비씨": "티비씨"}   # 리포트 제목 → DART 이름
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


# ---------------------------------------------------------------- 기업 데이터(한 시트, 가공용) — 운영자 지시 2026-12-09
# '한 엑셀에 기업명 재무제표 업종 종업원 등을 모두 넣어서 공무원이 쉽게 가공할 수 있도록'
def norm(n: str) -> str:
    return re.sub(r"\(주\)|㈜|주식회사|\(유\)|유한회사|\s|\(|\)", "", n or "")


def eok(x):
    try:
        return round(float(x) / 1e8, 1)
    except (TypeError, ValueError):
        return None


def company_data(comp_rows: list[list], q: list[dict]) -> tuple[list[str], list[list]]:
    corp = json.loads((ROOT / "scripts/state/dart_corp.json").read_text(encoding="utf-8"))
    listed = {k: v for k, v in corp.items() if isinstance(v, dict) and v.get("daegu") and v.get("corp_cls") in ("Y", "K", "N")}
    mk = {"Y": "유가증권", "K": "코스닥", "N": "코넥스"}
    finL = {}
    for r in csv.DictReader(open(ROOT / "scripts/data/company_financials.csv", encoding="utf-8")):
        finL.setdefault(r["corp_code"], {})[r["year"]] = r
    empL = {}
    for r in csv.DictReader(open(ROOT / "scripts/data/company_employees.csv", encoding="utf-8")):
        if r["year"] >= empL.get(r["corp_code"], {}).get("year", ""):
            empL[r["corp_code"]] = r
    finU = {}
    for r in csv.DictReader(open(ROOT / "scripts/data/company_financials_audit.csv", encoding="utf-8")):
        cur = finU.setdefault(r["corp_code"], {}).get(r["fy"])
        if not cur or r["rcept_no"] > cur["rcept_no"]:
            finU[r["corp_code"]][r["fy"]] = r
    # 공장등록(팩토리온) — 이름이 같은 공장을 합침(종사자 합, 단지·생산품은 종사자가 큰 공장)
    fo = {}
    for r in csv.DictReader(open(ROOT / "scripts/data/dalseong_companies.csv", encoding="utf-8")):
        k = norm(r["name"])
        if not k:
            continue
        w = int(r["workers"] or 0) if (r["workers"] or "").isdigit() else 0
        d = fo.setdefault(k, {"workers": 0, "n": 0, "best": -1})
        d["workers"] += w
        d["n"] += 1
        if w > d["best"]:
            d.update(best=w, complex=r["complex"], product=r["product"], sector=r["sector"], code=r["sector_code"], district=r["district"], addr=r["address"])
    ksic_name = {}
    for d in fo.values():
        if d.get("code"):
            ksic_name.setdefault(d["code"], d.get("sector", ""))
    # 국민연금(가장 최근 달) — 같은 이름 사업장 합, 탈퇴 사업장 제외
    nps_files = sorted((ROOT / "data/nps").glob("??????.csv"))
    nps, nps_month = {}, ""
    if nps_files:
        nps_month = nps_files[-1].stem
        for r in csv.DictReader(open(nps_files[-1], encoding="utf-8")):
            if r.get("사업장가입상태코드") == "2":
                continue
            k = norm(r["사업장명"])
            d = nps.setdefault(k, {"n": 0, "sites": 0, "code": r.get("사업장업종코드", ""), "cname": r.get("사업장업종코드명", "")})
            d["n"] += int(r["가입자수"] or 0)
            d["sites"] += 1
            ksic_name.setdefault((r.get("사업장업종코드") or "")[:5], r.get("사업장업종코드명", ""))
    rev = {v: k for k, v in ALIAS.items()}
    rep = {norm(ALIAS.get(r[1], r[1])): r for r in comp_rows}   # 회사 리포트(번호 포함 행) — DART 이름으로
    rep.update({norm(QALIAS.get(r[1], r[1])): r for r in comp_rows})

    def kname(code: str) -> str:
        return ksic_name.get(code, "") if code else ""

    cols = ["번호", "회사", "구분", "시장", "DART 고유번호", "구·군", "업종 코드", "업종 이름", "산업 묶음",
            "공장등록 단지", "공장등록 생산품", "공장등록 종사자(명)", f"국민연금 가입자(명, {nps_month[:4]}-{nps_month[4:]})", "직원 수(사업보고서, 명)",
            "재무 기준", "매출 2023", "매출 2024", "매출 2025", "영업이익 2023", "영업이익 2024", "영업이익 2025",
            "순이익 2023", "순이익 2024", "순이익 2025", "자산 2025", "부채 2025", "자본 2025",
            "매출 증감률 2025(%)", "영업이익률 2025(%)", "부채비율 2025(%)", "리포트", "리포트 주소", "한글 파일", "재무 출처"]
    rows, seen = [], set()

    def add(name, kind, market, code, dist, ksic, group, fin3, fs, emp_dart, src):
        k = norm(name)
        seen.add(k)
        alt = norm(rev.get(name, ""))   # 'HC보광산업' ↔ '에이치씨보광산업' 처럼 공장등록·국민연금 이름이 다른 경우
        if alt:
            seen.add(alt)
        f = fo.get(k) or fo.get(alt) or {}
        n = nps.get(k) or nps.get(alt)
        g = lambda y, key: eok((fin3.get(y) or {}).get(key))
        s23, s24, s25 = g("2023", "s"), g("2024", "s"), g("2025", "s")
        o25, a25, l25, e25 = g("2025", "o"), g("2025", "a"), g("2025", "l"), g("2025", "e")
        r = rep.get(k)
        rows.append([0, name, kind, market, code, dist or f.get("district", ""), ksic, kname(ksic) or (n or {}).get("cname", "") or f.get("sector", ""), group,
                     f.get("complex", ""), f.get("product", ""), f.get("workers") or None, n["n"] if n else None, emp_dart,
                     fs, s23, s24, s25, g("2023", "o"), g("2024", "o"), o25, g("2023", "n"), g("2024", "n"), g("2025", "n"), a25, l25, e25,
                     round((s25 / s24 - 1) * 100, 1) if s25 and s24 else None,
                     round(o25 / s25 * 100, 1) if o25 is not None and s25 else None,
                     round(l25 / e25 * 100, 1) if l25 is not None and e25 and e25 > 0 else None,
                     r[8] if r else "", r[9] if r else "", r[10] if r else "", src])

    for code, v in sorted(listed.items(), key=lambda kv: kv[1]["name"]):
        F = finL.get(code, {})
        fin3 = {y: {"s": r["revenue"], "o": r["operating_income"], "n": r["net_income"], "a": r["total_assets"], "l": r["total_liabilities"], "e": r["total_equity"]} for y, r in F.items()}
        fs = (F.get("2025") or F.get("2024") or {}).get("fs", "")
        e = empL.get(code)
        add(v["name"], "상장", mk.get(v["corp_cls"], ""), code, (v.get("region") or "").replace("대구광역시 ", ""), v.get("induty_code", ""), "", fin3, fs,
            int(e["employees"]) if e and e.get("employees") else None, "DART 사업보고서 주요계정")
    for r in q:
        F = finU.get(r["corp_code"], {})
        fin3 = {y: {"s": x["sales"], "o": x["op"], "n": x["net"], "a": x["assets"], "l": x["liab"], "e": x["equity"]} for y, x in F.items()}
        fs = (F.get("2025") or F.get("2024") or {}).get("fs", "")
        add(r["name"], "비상장", "", r["corp_code"], r["district"], r["ksic"], r["group"], fin3, fs, None, "DART 감사보고서")
    for r in comp_rows:   # 리포트는 있는데 위 두 목록에 없는 회사(감사보고서 없는 비상장 등)
        if norm(r[1]) not in seen and norm(ALIAS.get(r[1], r[1])) not in seen and norm(QALIAS.get(r[1], r[1])) not in seen:
            add(r[1], r[2], "", "", r[3], "", "", {}, "", None, "")
    for i, r in enumerate(rows, 1):
        r[0] = i
    return cols, rows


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
        ["", ""], ["시트", "기업 데이터(가공용) = 상장·비상장 회사 하나에 한 줄(업종·종업원·재무 2023~2025·비율·리포트 주소) / 기업 리포트 = 리포트 있는 회사(사이트 주소·한글 파일) / 비상장 순서표 = 495곳 상태·예정일 / 그 밖의 리포트"],
        ["메모 칸", "각 시트 맨 오른쪽 '메모'는 운영자용 빈칸(다시 만들면 지워지니 따로 적을 것은 다른 이름으로 저장)"],
    ]
    for r in summary:
        ws.append(r)
    ws["A1"].font = Font(bold=True, size=14)
    ws.column_dimensions["A"].width, ws.column_dimensions["B"].width = 46, 70

    dcols, drows = company_data(comp_rows, q)
    ws_d = wb.create_sheet("기업 데이터(가공용)", 1)
    sheet(ws_d, dcols, drows, [6, 20, 7, 8, 11, 8, 8, 24, 11, 16, 28, 10, 10, 10, 7] + [10] * 15 + [12, 40, 44, 18])
    for row in ws_d.iter_rows(min_row=2):
        for c in row[15:30]:
            if isinstance(c.value, (int, float)):
                c.number_format = "#,##0.0"
    ws_d.cell(row=len(drows) + 3, column=2, value="단위: 매출·이익·자산·부채·자본은 억 원(원 단위 공시 ÷ 1억, 소수 한 자리). 비율은 공시 값 나눗셈. 비어 있으면 공시·자료 없음. 국민연금·공장등록은 회사 이름이 같은 사업장을 더한 값(동명 다른 회사가 섞일 수 있음).")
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
