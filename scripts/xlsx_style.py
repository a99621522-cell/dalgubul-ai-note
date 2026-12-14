"""엑셀 공용 형식 — 표(ListObject)·숫자 형식·코드 글자·인쇄·열 사전.

운영자 지시 2026-12-13 '엑셀 자료를 제대로 만들어' → `docs/prompts/excel_usability.md` 3절 규칙.
업종별 재무 분석(`scripts/industry_finance/build.py`)과 리포트 관리표(`scripts/company_report/make_xlsx.py`)가 함께 쓴다.

규칙 요약
- 시트마다 엑셀 표 하나(필터 켜짐), 머리글 한 줄, 병합 셀 없음
- 단위는 머리글 끝 괄호: (억 원)·(백만 원)·(%)·(명)·(곳) — 숫자 형식은 머리글로 정한다
- 코드(DART 고유번호·업종 코드·종목코드)는 글자
- 맑은 고딕 10pt, 머리글 굵게 + 옅은 회색 바탕 하나, 좋고 나쁨 색 없음
- A4 가로·너비 1쪽·머리글 반복 인쇄·바닥글
"""
from __future__ import annotations

import re

from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.table import Table, TableStyleInfo

FONT = Font(name="맑은 고딕", size=10)
FONT_B = Font(name="맑은 고딕", size=10, bold=True)
FONT_T = Font(name="맑은 고딕", size=14, bold=True)
FONT_LINK = Font(name="맑은 고딕", size=10, color="0563C1", underline="single")
FILL_HEAD = PatternFill("solid", fgColor="EDEDED")

F_EOK = "#,##0.0"           # 억 원
F_MIL = "#,##0"             # 백만 원
F_INT = "#,##0"             # 명·곳
F_PCT = "0.0"               # 이미 ×100 한 비율
F_CHG = "+0.0;-0.0;0.0"     # 증감률(%p 포함)
F_CHG_INT = "+#,##0;-#,##0;0"
F_IDX = "0.0"
F_YEAR = "0"
F_TXT = "@"

CODE_COLS = re.compile(r"고유번호|업종 코드|종목코드|코드$")


def fmt_for(header: str) -> str | None:
    """머리글 글자로 숫자 형식을 정한다. None 이면 숫자 칸이 아님(글자)."""
    h = str(header)
    if CODE_COLS.search(h):
        return F_TXT
    if h in ("사업연도", "연도", "첫 해", "마지막 해"):
        return F_YEAR
    if h in ("번호", "순서"):
        return F_INT
    if re.search(r"[(,]\s*억 원[),]", h):
        return F_EOK
    if re.search(r"[(,]\s*백만 원[),]", h):
        return F_MIL
    if "(%" in h or "(%p" in h:
        return F_CHG if re.search(r"증감|대비|변화|차이", h) else F_PCT
    if re.search(r"[(,]\s*원[),]", h):
        return F_INT
    if re.search(r"[(,]\s*(명|곳|건|개)[),]", h):
        return F_CHG_INT if "증감" in h else F_INT
    if "2020=100" in h or "지수" in h:
        return F_CHG if "증감" in h else F_IDX
    return None


def _width(header, values) -> float:
    def w(s):
        s = "" if s is None else str(s)
        return sum(2 if ord(ch) > 0x2E80 else 1 for ch in s)
    head = w(header) / 2 + 2          # 머리글은 두 줄까지
    body = max([w(v) for v in values[:300]] or [0]) + 2
    return max(8, min(60, max(head, body)))


def write_table(ws, header: list[str], rows: list[list], name: str, *, start_row: int = 1, caption: list[str] | None = None,
                widths: dict | None = None, wrap_cols: tuple = (), totals: dict | None = None, footer: str = "다잇다 · 공개 자료") -> dict:
    """ws 에 표 하나를 쓴다. caption 은 표 위 줄(첫 줄 굵게). totals = {열 이름: 'sum'|'count'|('ratio', 분자 열, 분모 열)} → 표 아래 합계 행(SUBTOTAL, 필터 걸면 보이는 행만).
    돌려주는 값: {'header_row', 'first', 'last', 'cols': {열 이름: 열 글자}}"""
    r0 = start_row
    for i, line in enumerate(caption or []):
        c = ws.cell(row=r0, column=1, value=line)
        c.font = FONT_B if i == 0 else FONT
        r0 += 1
    if caption:
        r0 += 0
    hr = r0
    fmts = [fmt_for(h) for h in header]
    for j, h in enumerate(header, 1):
        c = ws.cell(row=hr, column=j, value=str(h))
        c.font, c.fill = FONT_B, FILL_HEAD
        c.alignment = Alignment(vertical="center", wrap_text=True)
    for i, row in enumerate(rows, 1):
        for j, v in enumerate(row, 1):
            f = fmts[j - 1]
            if isinstance(v, float) and v != v:      # NaN → 빈칸
                v = None
            if f == F_TXT and v is not None and not isinstance(v, str):
                v = str(int(v)) if isinstance(v, float) and v.is_integer() else str(v)
            if f not in (None, F_TXT) and isinstance(v, str) and v.strip() in ("", "-", "—", "–"):
                v = None
            c = ws.cell(row=hr + i, column=j, value=v)
            c.font = FONT
            if isinstance(v, str) and v.startswith(("https://", "http://")):
                c.hyperlink, c.font = v, FONT_LINK
            if f and (isinstance(v, (int, float)) or f == F_TXT):
                c.number_format = f
            if header[j - 1] in wrap_cols or (isinstance(v, str) and len(v) > 60):
                c.alignment = Alignment(vertical="top", wrap_text=True)
            else:
                c.alignment = Alignment(vertical="top")
    last = hr + max(len(rows), 1)
    if not rows:     # 빈 표는 엑셀이 못 연다 — 빈 줄 하나
        for j in range(1, len(header) + 1):
            ws.cell(row=last, column=j).font = FONT
    ref = f"A{hr}:{get_column_letter(len(header))}{last}"
    t = Table(displayName=name, ref=ref)
    t.tableStyleInfo = TableStyleInfo(name="TableStyleLight1", showRowStripes=True, showColumnStripes=False)
    ws.add_table(t)
    cols = {h: get_column_letter(j) for j, h in enumerate(header, 1)}
    if totals:
        tr = last + 1
        ws.cell(row=tr, column=1, value="합계(보이는 행)").font = FONT_B
        for h, how in totals.items():
            col = cols[h]
            rng = f"{col}{hr + 1}:{col}{last}"
            if how == "sum":
                f = f"=SUBTOTAL(109,{rng})"
            elif how == "count":
                f = f"=SUBTOTAL(103,{rng})"
            else:
                kind, num, den = how
                n, d = cols[num], cols[den]
                a, b = f"SUBTOTAL(109,{n}{hr + 1}:{n}{last})", f"SUBTOTAL(109,{d}{hr + 1}:{d}{last})"
                f = f'=IFERROR({a}/{b}*100,"")' if kind == "ratio" else f'=IFERROR(({a}/{b}-1)*100,"")'
            c = ws.cell(row=tr, column=header.index(h) + 1, value=f)
            c.font, c.number_format = FONT_B, fmts[header.index(h)] or F_EOK
    for j, h in enumerate(header, 1):
        wv = (widths or {}).get(h) or _width(h, [r[j - 1] for r in rows])
        ws.column_dimensions[get_column_letter(j)].width = wv
    ws.freeze_panes = f"B{hr + 1}"
    page(ws, hr, footer)
    return {"header_row": hr, "first": hr + 1, "last": last, "cols": cols}


def page(ws, header_row: int | None = None, footer: str = "다잇다 · 공개 자료"):
    ws.page_setup.orientation = "landscape"
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    if header_row:
        ws.print_title_rows = f"{header_row}:{header_row}"
    ws.oddFooter.center.text = f"{footer} · &A · &P/&N"
    ws.oddFooter.center.font = "맑은 고딕"
    ws.page_margins.left = ws.page_margins.right = 0.4


def text_sheet(ws, title: str, rows: list[list], widths=(22, 100)):
    """표가 아닌 안내 시트(표지 등). 첫 줄 제목."""
    ws.cell(row=1, column=1, value=title).font = FONT_T
    for i, r in enumerate(rows, 3):
        for j, v in enumerate(r, 1):
            c = ws.cell(row=i, column=j, value=v)
            c.font = FONT_B if j == 1 and v else FONT
            c.alignment = Alignment(vertical="top", wrap_text=True)
    for j, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(j)].width = w
    page(ws)


def check_workbook(wb, banned=r"추천|순위|유망|우수기업|선두|TOP") -> list[str]:
    """형식 검사 — 문제를 글로 돌려준다(빈 목록이면 통과)."""
    probs = []
    pat_b = re.compile(banned)
    pat_p = re.compile(r"\b01[016789]-?\d{3,4}-?\d{4}\b|[\w.+-]+@[\w-]+\.[\w.]+")
    for ws in wb.worksheets:
        if ws.merged_cells.ranges:
            probs.append(f"{ws.title}: 병합 셀 {len(ws.merged_cells.ranges)}")
        for t in ws.tables.values():
            r1 = int(re.search(r"\d+", t.ref).group())
            hdr = {c.column: c.value for c in ws[r1]}
            mn, mx = t.ref.split(":")
            last = int(re.search(r"\d+", mx).group())
            for row in ws.iter_rows(min_row=r1 + 1, max_row=last):
                for c in row:
                    h = hdr.get(c.column)
                    if isinstance(c.value, (int, float)) and not isinstance(c.value, bool) and c.number_format == "General":
                        probs.append(f"{ws.title}: '{h}' 숫자 칸 형식이 일반({c.coordinate})")
                        break
                    if h and CODE_COLS.search(str(h)) and c.value is not None and not isinstance(c.value, str):
                        probs.append(f"{ws.title}: '{h}' 코드가 숫자({c.coordinate})")
                        break
        for row in ws.iter_rows():
            for c in row:
                if isinstance(c.value, str):
                    if pat_b.search(c.value) and "순위가 아님" not in c.value and "순위 없음" not in c.value and "평가·순위" not in c.value and "순위나" not in c.value:
                        probs.append(f"{ws.title}: 금지 낱말 '{pat_b.search(c.value).group()}' ({c.coordinate})")
                    if pat_p.search(c.value):
                        probs.append(f"{ws.title}: 전화·이메일 꼴 ({c.coordinate})")
    seen = set()
    return [p for p in probs if not (p in seen or seen.add(p))]
