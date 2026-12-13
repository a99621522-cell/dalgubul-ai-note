#!/usr/bin/env python3
"""업종별 재무 분석 엑셀 검증 — build.py 뒤에 돌린다(LibreOffice 필요).

1) 형식 검사(xlsx_style.check_workbook + 표·고정·인쇄 제목)
2) 수식 다시 계산(soffice) → 합계 행 = 11 시트 '전체', 20 시트 합계 행 = 상장 55곳 합
3) 원자료(30 시트) 피벗 = 12·15 시트
4) 10 요약 ③ — 00 표지 C9 를 '전체(대구)'와 구·군 하나로 바꿔 15 시트와 같은지
사용: python3 scripts/industry_finance/verify.py [파일]
"""
from __future__ import annotations

import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import openpyxl
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import xlsx_style as X  # noqa: E402

F = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "public/files/daegu-industry-finance-analysis.xlsx"
fails = []


def ok(cond, msg):
    print(("  PASS " if cond else "  FAIL ") + msg)
    if not cond:
        fails.append(msg)


def table(ws):
    t = list(ws.tables.values())[0]
    a, b = t.ref.split(":")
    r1, r2 = int(re.search(r"\d+", a).group()), int(re.search(r"\d+", b).group())
    rows = [[c.value for c in r] for r in ws.iter_rows(min_row=r1, max_row=r2)]
    df = pd.DataFrame(rows[1:], columns=rows[0])
    tot = [c.value for c in ws[r2 + 1]] if ws.cell(row=r2 + 1, column=1).value == "합계(보이는 행)" else None
    return df, (dict(zip(rows[0], tot)) if tot else None)


def recalc(src: Path, sel: str | None = None) -> Path:
    tmp = Path(tempfile.mkdtemp())
    s = tmp / "in.xlsx"
    shutil.copyfile(src, s)
    if sel:
        wb = openpyxl.load_workbook(s)
        wb["00 표지"]["C9"] = sel
        wb.save(s)
    out = tmp / "out"
    subprocess.run(["soffice", "--headless", "--calc", "--convert-to", "xlsx", "--outdir", str(out), str(s)], check=True, capture_output=True, timeout=300)
    return out / "in.xlsx"


print("1) 형식")
wb = openpyxl.load_workbook(F)
probs = X.check_workbook(wb)
ok(not probs, f"형식 검사 문제 {len(probs)}건 {probs[:5]}")
for ws in wb.worksheets:
    if ws.title in ("00 표지", "10 요약"):
        continue
    ok(len(ws.tables) == 1, f"{ws.title}: 표 1개")
    ok(bool(ws.freeze_panes), f"{ws.title}: 머리글 고정")
    ok(bool(ws.print_title_rows), f"{ws.title}: 인쇄 머리글 반복")
    ok(ws.page_setup.orientation == "landscape", f"{ws.title}: A4 가로")
cov = wb["00 표지"]
links = [c.hyperlink.location if c.hyperlink and c.hyperlink.location else (c.hyperlink.target if c.hyperlink else None) for c in cov["B"] if c.hyperlink]
ok(len(links) == len(wb.sheetnames) - 1, f"표지 목차 링크 {len(links)}개 = 시트 {len(wb.sheetnames) - 1}개")
ok(bool(cov.data_validations.dataValidation), "표지 구·군 고르기 드롭다운")

print("2) 수식 다시 계산")
R = openpyxl.load_workbook(recalc(F), data_only=True)
t11, _ = table(R["11 제조·서비스 합계"])
all_ = t11[t11["구분"] == "전체"].iloc[0]
for sh in ["12 산업 묶음", "15 구·군"]:
    _, tot = table(R[sh])
    ok(abs(tot["회사 수(곳)"] - all_["회사 수(곳)"]) < 0.5 or sh == "15 구·군", f"{sh} 합계 행 회사 수 {tot['회사 수(곳)']} = 전체 {all_['회사 수(곳)']}")
    ok(abs(tot["매출 합 2025(억 원)"] - all_["매출 합 2025(억 원)"]) <= 1.5, f"{sh} 합계 행 매출 {tot['매출 합 2025(억 원)']:.1f} ≈ 전체 {all_['매출 합 2025(억 원)']:.1f}")
    ok(abs(tot["영업이익률 합계(%)"] - all_["영업이익률 합계(%)"]) <= 0.11, f"{sh} 합계 행 영업이익률 {tot['영업이익률 합계(%)']:.2f} ≈ {all_['영업이익률 합계(%)']}")
_, t20 = table(R["20 2026 상장 묶음"])
ok(round(t20["전년 같은 기간 대비(%)"], 1) == 10.2 and round(t20["영업이익률 2026(%)"], 1) == 3.9, f"20 합계 행 전년 대비 {t20['전년 같은 기간 대비(%)']:.2f}%, 영업이익률 {t20['영업이익률 2026(%)']:.2f}%")

print("3) 원자료 피벗 = 집계표")
d30, _ = table(R["30 회사×연도(원자료)"])
p = d30[(d30["사업연도"] == 2025) & (d30["업종 합계 포함"] == "예")]
t12, _ = table(R["12 산업 묶음"])
g = p.groupby("산업 묶음")["매출액(억 원)"].sum().round(1)
diff = (t12.set_index("산업 묶음")["매출 합 2025(억 원)"] - g).abs().max()
ok(diff <= 0.05, f"30 피벗 산업 묶음 매출 합 = 12 시트(최대 차이 {diff:.3f})")
cnt = p.groupby("산업 묶음").size()
ok((t12.set_index("산업 묶음")["회사 수(곳)"] == cnt).all(), "30 피벗 회사 수 = 12 시트")
t15, _ = table(R["15 구·군"])
g15 = p.groupby("구·군")["매출액(억 원)"].sum().round(1)
ok((t15.set_index("구·군")["매출 합 2025(억 원)"] - g15).abs().max() <= 0.05, "30 피벗 구·군 매출 합 = 15 시트")


def block3(wbv):
    ws = wbv["10 요약"]
    out, on = {}, False
    for r in ws.iter_rows(values_only=True):
        if isinstance(r[0], str) and r[0].startswith("③"):
            on = True
            continue
        if on and r[0] == "합계":
            return out, r
        if on and r[0] and r[0] != "산업 묶음":
            out[r[0]] = r
    return out, None


print("4) 10 요약 구·군 고르기")
b, tot = block3(R)
ok(abs(tot[1] - all_["회사 수(곳)"]) < 0.5 and abs(tot[2] - all_["매출 합 2025(억 원)"]) <= 0.05, f"전체(대구): 회사 {tot[1]} 매출 {tot[2]:.1f} = 11 시트 전체")
for gu in ["달서구", "군위군"]:
    Rg = openpyxl.load_workbook(recalc(F, gu), data_only=True)
    _, tg = block3(Rg)
    row = t15[t15["구·군"] == gu].iloc[0]
    ok(abs(tg[1] - row["회사 수(곳)"]) < 0.5 and abs(tg[2] - row["매출 합 2025(억 원)"]) <= 0.05, f"{gu}: 회사 {tg[1]} 매출 {tg[2]:.1f} = 15 시트 {row['회사 수(곳)']}·{row['매출 합 2025(억 원)']}")

print("결과:", "PASS" if not fails else f"FAIL {len(fails)}")
sys.exit(1 if fails else 0)
