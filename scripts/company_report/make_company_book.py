"""대구 본사 공시 회사 전체를 한 엑셀에 — 산업별 시트·업종 거르기·재무제표 고르기 (운영자 지시 2026-12-13).

  python3 scripts/company_report/make_company_book.py   (make_xlsx.py 끝에서도 부름)

읽는 것: 관리표(docs/drafts/대구기업_리포트_관리표.xlsx, make_xlsx.py 가 만듦) — 산업 묶음은
업종별 재무 분석(build.py load)과 같은 규칙(상장사 묶음·이차전지 소재·로봇 → 기계·금속).
시트
  00 안내          — 시트 목록(누르면 이동)·쓰는 법
  01 재무제표 고르기 — 산업 묶음·업종(중분류)·구·군·회사를 고르면 과목 35개 2023~2025 합계와 그 회사 재무제표
  02 전체 기업      — 회사 하나에 한 줄(모든 회사), 표 필터로 산업 묶음·업종·구·군 거르기
  03 재무제표(항목별) — 회사 × 사업연도 한 줄, 과목 35개(백만 원) + 산업 묶음·업종 칸(필터)
  11~ 산업 묶음별   — 02 와 같은 칸, 그 묶음 회사만
  90 열 사전
숫자는 관리표 값 그대로(억 원·백만 원), 계산은 나눗셈과 합계만. 평가·순위 없음.
"""
from __future__ import annotations

import csv
import sys
from datetime import date
from pathlib import Path

import numpy as np
from openpyxl import Workbook
from openpyxl.styles import Alignment
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "scripts/industry_finance"))
import xlsx_style as X  # noqa: E402
import build as B  # noqa: E402

OUT = ROOT / "docs/drafts/대구기업_전체_산업별_재무.xlsx"
PUB = ROOT / "public/files/daegu-company-data.xlsx"   # 사이트 /listed/ 회사 데이터 내려받기(운영자 지시 2026-12-14 '사이트에 올려')
YEARS = [2023, 2024, 2025]
OTHER = "미분류(공시 재무 없음)"


def ksic2_names() -> dict:
    rows = csv.DictReader(open(ROOT / "scripts/data/ksic10.csv", encoding="utf-8-sig"))
    return {r["Industy_code"]: r["Industy_name"] for r in rows if len(r["Industy_code"]) == 2}


def num(v):
    try:
        f = float(v)
        return None if np.isnan(f) else f
    except (TypeError, ValueError):
        return None


def main() -> int:
    co, fs = B.load()
    co = co[co["번호"].astype(str).str.match(r"^\d+$")].copy()
    K2 = ksic2_names()
    co["grp"] = co["grp"].fillna(OTHER)
    co["ksic2"] = co["ksic2"].where(co["ksic2"].notna(), None)
    co["mid"] = [f"{k} {K2[k]}" if k in K2 else "미상" for k in co["ksic2"]]
    co["구·군"] = co["구·군"].fillna("").astype(str).str.replace("대구 ", "", regex=False).replace({"": "미상", "nan": "미상"})
    # 같은 이름 회사(엠텍 2곳)는 고유번호를 붙여 고르기 목록에서 가른다
    dup = co["회사"].duplicated(keep=False)
    co["name"] = np.where(dup, co["회사"] + "(" + co["DART 고유번호"].fillna("") + ")", co["회사"])
    nm = dict(zip(co["DART 고유번호"], co["name"]))
    mid_by = dict(zip(co["DART 고유번호"], co["mid"]))
    npc = next(c for c in co.columns if c.startswith("국민연금 가입자"))
    fin = [f"{v} {y}(억 원)" for v in ("매출", "영업이익", "순이익") for y in YEARS] + [f"{v} 2025(억 원)" for v in ("자산", "부채", "자본")]
    ratio = ["매출 증감률 2025(%)", "영업이익률 2025(%)", "부채비율 2025(%)"]
    H = ["번호", "회사", "구분", "시장", "DART 고유번호", "구·군", "산업 묶음", "업종 중분류", "업종 코드", "업종 이름", "무엇을 만드나(제품)",
         "공장등록 종사자(명)", npc, "직원 수(사업보고서, 명)", "재무 기준"] + fin + ratio + ["리포트 주소", "재무 출처"]
    srcmap = {"산업 묶음": "grp", "업종 중분류": "mid", "회사": "name"}
    numeric = set(fin + ratio + ["공장등록 종사자(명)", npc, "직원 수(사업보고서, 명)", "번호"])

    def row(r):
        out = []
        for h in H:
            v = r[srcmap.get(h, h)]
            if h in numeric:
                v = num(v)
                if h == "번호" and v is not None:
                    v = int(v)
            elif v is None or (isinstance(v, float) and np.isnan(v)) or str(v) == "nan":
                v = ""
            out.append(v)
        return out

    service = lambda g: g.startswith("서비스")
    groups = sorted(co["grp"].unique(), key=lambda g: (g == OTHER, service(g), g))
    co = co.assign(_o=co["grp"].map({g: i for i, g in enumerate(groups)})).sort_values(["_o", "name"])
    allrows = [row(r) for _, r in co.iterrows()]
    W = {"회사": 18, "무엇을 만드나(제품)": 30, "업종 이름": 22, "업종 중분류": 18, "산업 묶음": 14, "리포트 주소": 36, "재무 출처": 16, npc: 12}
    TOT = {"회사": "count", "매출 2025(억 원)": "sum", "영업이익 2025(억 원)": "sum", "순이익 2025(억 원)": "sum",
           "자산 2025(억 원)": "sum", "부채 2025(억 원)": "sum", "자본 2025(억 원)": "sum",
           "영업이익률 2025(%)": ("ratio", "영업이익 2025(억 원)", "매출 2025(억 원)"), "부채비율 2025(%)": ("ratio", "부채 2025(억 원)", "자본 2025(억 원)")}

    wb = Workbook()
    cover = wb.active
    cover.title = "00 안내"
    view = wb.create_sheet("01 재무제표 고르기")
    ws02 = wb.create_sheet("02 전체 기업")
    X.write_table(ws02, H, allrows, "T_All", widths=W, totals=TOT,
                  caption=[f"대구 본사 공시 회사 전체 {len(allrows):,}곳 — 회사 하나에 한 줄", "머리글 ▼ 단추로 산업 묶음·업종 중분류·업종 이름·구·군을 거르면 아래 합계(보이는 행)가 거른 회사만 셉니다. 정렬은 산업 묶음 → 회사 가나다(순위 아님)."])

    # 03 재무제표(항목별)
    items = [c for c in fs.columns if c not in ("번호", "회사", "구분", "DART 고유번호", "구·군", "업종 이름", "사업연도", "재무제표", "읽은 과목 수", "합계 대조", "원문(DART)",
                                                    "grp", "ksic2", "구·군_c", "mfg", "시장", "업종 코드", "업종 코드_c") and not c.startswith("국민연금")]
    items = [c for c in items if fs[c].dtype.kind in "fi" and not c.startswith("읽은")]
    fs = fs.copy()
    fs["name"] = fs["DART 고유번호"].map(nm).fillna(fs["회사"])
    fs["mid"] = fs["DART 고유번호"].map(mid_by).fillna("미상")
    fs["grp"] = fs["grp"].fillna(OTHER)
    fs["구·군"] = fs["구·군"].replace({"nan": "미상", "": "미상"})
    fs = fs.assign(_o=fs["grp"].map({g: i for i, g in enumerate(groups)})).sort_values(["_o", "name", "사업연도"])
    H3 = ["열쇠", "회사", "구분", "DART 고유번호", "구·군", "산업 묶음", "업종 중분류", "업종 이름", "사업연도", "재무제표"] + [f"{c}(백만 원)" for c in items] + ["합계 대조", "원문(DART)"]
    r3 = []
    for _, r in fs.iterrows():
        r3.append([f"{r['name']}|{int(r['사업연도'])}", r["name"], r["구분"], r["DART 고유번호"], r["구·군"], r["grp"], r["mid"],
                   "" if str(r["업종 이름"]) == "nan" else r["업종 이름"], int(r["사업연도"]), r["재무제표"]]
                  + [num(r[c]) for c in items] + [r["합계 대조"], "" if str(r["원문(DART)"]) == "nan" else r["원문(DART)"]])
    ws03 = wb.create_sheet("03 재무제표(항목별)")
    t3 = X.write_table(ws03, H3, r3, "T_Fin", widths={"열쇠": 12, "회사": 18, "업종 이름": 20, "업종 중분류": 18, "합계 대조": 24, "원문(DART)": 30},
                       totals={f"{c}(백만 원)": "sum" for c in ("매출액", "영업이익", "당기순이익", "자산총계", "부채총계", "자본총계")},
                       caption=["회사 × 사업연도 한 줄 — 재무상태표·손익계산서·현금흐름표 과목(백만 원)",
                                "합계(보이는 행)는 사업연도 ▼ 로 한 해만 고른 뒤 보세요(여러 해를 더하면 뜻이 없음). '열쇠'는 01 시트가 찾는 칸."])
    ws03.column_dimensions["A"].hidden = True

    # 산업 묶음별 시트
    sheets_grp = []
    for i, g in enumerate(groups, 11):
        rows = [r for r in allrows if r[H.index("산업 묶음")] == g]
        title = f"{i} {g}"[:31].replace("/", "·")
        ws = wb.create_sheet(title)
        X.write_table(ws, H, rows, f"T_G{i}", widths=W, totals=TOT,
                      caption=[f"{g} — {len(rows):,}곳", "머리글 ▼ 로 업종 중분류·업종 이름·구·군을 거릅니다. 같은 칸·같은 값이 02 전체 기업에도 있습니다."])
        sheets_grp.append((title, g, len(rows)))

    # 고르기 목록(숨김)
    lst = wb.create_sheet("목록")
    withfin = fs.drop_duplicates("name")[["grp", "name"]].values.tolist()
    lst.cell(row=1, column=1, value="산업 묶음")
    lst.cell(row=1, column=2, value="회사")
    for k, (g, n) in enumerate(withfin, 2):
        lst.cell(row=k, column=1, value=g)
        lst.cell(row=k, column=2, value=n)
    gl = ["전체"] + [g for g in groups if g in set(fs["grp"])]
    ml = ["전체"] + sorted(set(fs["mid"]), key=lambda s: (s == "미상", s))
    gul = ["전체"] + [g for g in B.GU_ORDER if g in set(fs["구·군"])] + (["미상"] if "미상" in set(fs["구·군"]) else [])
    for col, vals in ((4, gl), (5, ml), (6, gul)):
        for k, v in enumerate(vals, 1):
            lst.cell(row=k, column=col, value=v)
    lst.sheet_state = "hidden"
    nlist = len(withfin) + 1

    # 01 재무제표 고르기
    view.cell(row=1, column=1, value="재무제표 고르기").font = X.FONT_T
    labels = [("산업 묶음", "전체", f"=목록!$D$1:$D${len(gl)}"), ("업종(중분류)", "전체", f"=목록!$E$1:$E${len(ml)}"),
              ("구·군", "전체", f"=목록!$F$1:$F${len(gul)}"),
              ("회사(아래 ② 표)", "",
               f'=OFFSET(목록!$B$1,IF($B$3="전체",1,MATCH($B$3,목록!$A$1:$A${nlist},0)-1),0,IF($B$3="전체",{nlist - 1},COUNTIF(목록!$A$1:$A${nlist},$B$3)),1)')]
    for k, (lab, dflt, f) in enumerate(labels, 3):
        view.cell(row=k, column=1, value=lab).font = X.FONT_B
        c = view.cell(row=k, column=2, value=dflt)
        c.font, c.fill = X.FONT_B, X.FILL_HEAD
        dv = DataValidation(type="list", formula1=f, allow_blank=True, showDropDown=False)
        dv.add(c)
        view.add_data_validation(dv)
    view.cell(row=3, column=3, value="칸을 누르면 ▼ 목록이 나옵니다. 고르면 ① 합계가 그 묶음·업종·구·군 회사만으로 다시 계산됩니다.").font = X.FONT
    view.cell(row=6, column=3, value="회사 목록은 위에서 고른 산업 묶음 회사만 보입니다(전체면 모든 회사). 회사 이름을 바로 적어도 됩니다.").font = X.FONT

    S = "'03 재무제표(항목별)'!"
    f0, fl = t3["first"], t3["last"]
    rng = lambda h: f"{S}${t3['cols'][h]}${f0}:${t3['cols'][h]}${fl}"
    crit = (f'{rng("산업 묶음")},IF($B$3="전체","*",$B$3),{rng("업종 중분류")},IF($B$4="전체","*",$B$4),'
            f'{rng("구·군")},IF($B$5="전체","*",$B$5)')
    r0 = 8
    view.cell(row=r0, column=1, value="① 고른 묶음·업종·구·군 합계(백만 원) — 과목마다 값이 있는 회사만 더함").font = X.FONT_B
    hdr = ["과목"] + [f"{y} 합계(백만 원)" for y in YEARS] + [f"{y} 값 있는 회사(곳)" for y in YEARS]
    for j, h in enumerate(hdr, 1):
        c = view.cell(row=r0 + 1, column=j, value=h)
        c.font, c.fill = X.FONT_B, X.FILL_HEAD
        c.alignment = Alignment(wrap_text=True, vertical="center")
    rr = r0 + 2
    view.cell(row=rr, column=1, value="회사 수(그해 재무 있는 곳)").font = X.FONT
    for j, y in enumerate(YEARS):
        c = view.cell(row=rr, column=5 + j, value=f'=COUNTIFS({crit},{rng("사업연도")},{y})')
        c.font, c.number_format = X.FONT, "#,##0"
    for it in items:
        rr += 1
        h = f"{it}(백만 원)"
        view.cell(row=rr, column=1, value=it).font = X.FONT
        for j, y in enumerate(YEARS):
            c = view.cell(row=rr, column=2 + j, value=f'=SUMIFS({rng(h)},{crit},{rng("사업연도")},{y})')
            c.font, c.number_format = X.FONT, "#,##0"
            c = view.cell(row=rr, column=5 + j, value=f'=COUNTIFS({crit},{rng("사업연도")},{y},{rng(h)},"<>")')
            c.font, c.number_format = X.FONT, "#,##0"
    rr += 2
    view.cell(row=rr, column=1, value="② 고른 회사의 재무제표(백만 원) — B6 칸에서 회사를 고르세요").font = X.FONT_B
    rr += 1
    for j, h in enumerate(["과목"] + [str(y) for y in YEARS], 1):
        c = view.cell(row=rr, column=j, value=h)
        c.font, c.fill = X.FONT_B, X.FILL_HEAD
    key = rng("열쇠")
    for lab, h, fmt in [("재무제표 기준", "재무제표", "@"), ("합계 대조", "합계 대조", "@")] + [(it, f"{it}(백만 원)", "#,##0") for it in items]:
        rr += 1
        view.cell(row=rr, column=1, value=lab).font = X.FONT
        for j, y in enumerate(YEARS):
            m = f'MATCH($B$6&"|{y}",{key},0)'
            f = f'=IF($B$6="","",IFERROR(IF(INDEX({rng(h)},{m})="","",INDEX({rng(h)},{m})),"—"))'
            c = view.cell(row=rr, column=2 + j, value=f)
            c.font, c.number_format = X.FONT, fmt
    view.cell(row=rr + 2, column=1, value="— 는 그해 재무가 없음(감사보고서·사업보고서를 아직 못 읽었거나 공시 없음). 값은 관리표 재무제표(항목별) 그대로.").font = X.FONT
    view.column_dimensions["A"].width = 30
    for j in range(2, 8):
        view.column_dimensions[chr(64 + j)].width = 16
    view.freeze_panes = "B10"
    X.page(view, None)

    # 90 열 사전
    D = {"번호": "관리표 기업 데이터 번호", "회사": "DART 공시 회사 이름(같은 이름은 고유번호를 붙임)", "구분": "상장 / 비상장", "시장": "유가증권·코스닥·코넥스",
         "DART 고유번호": "전자공시 회사 고유번호 8자리(글자)", "구·군": "본사 구·군", "산업 묶음": "업종별 재무 분석과 같은 묶음(상장사는 만드는 것 기준 지정, 이차전지 소재 따로)",
         "업종 중분류": "한국표준산업분류(10차) 앞 두 자리와 이름", "업종 코드": "KSIC 코드(글자)", "업종 이름": "KSIC 10차 이름",
         "무엇을 만드나(제품)": "사업보고서 주요 제품 → 없으면 공장등록 생산품", "공장등록 종사자(명)": "팩토리온 신고 종사자, 같은 이름 공장 합",
         npc: "국민연금 가입 사업장 공개 파일, 같은 이름 사업장 합", "직원 수(사업보고서, 명)": "사업보고서 직원 현황 합계", "재무 기준": "연결 / 별도 / 개별",
         "매출 증감률 2025(%)": "(2025 ÷ 2024 − 1) × 100", "영업이익률 2025(%)": "영업이익 ÷ 매출 × 100", "부채비율 2025(%)": "부채 ÷ 자본 × 100",
         "리포트 주소": "다잇다 기업 리포트", "재무 출처": "재무를 읽은 공시", "열쇠": "회사|사업연도 — 01 시트가 찾는 칸(숨김)", "사업연도": "결산 연도",
         "재무제표": "연결 / 별도", "합계 대조": "유동+비유동=자산총계 등 검산 — '맞음'이 아니면 원문 확인", "원문(DART)": "공시 원문 링크"}
    dic = []
    for sh, hs in (("02 전체 기업·11~ 산업 묶음", H), ("03 재무제표(항목별)", H3)):
        for h in hs:
            base = h.rsplit("(", 1)[0].strip() if h.endswith(")") else h
            d = D.get(h) or D.get(base) or ("관리표 기업 데이터 값(공시 원 단위 ÷ 1억)" if "(억 원)" in h else "재무제표 과목(공시 이름을 맞춘 것, 원 ÷ 100만)" if "(백만 원)" in h else "")
            unit = h[h.rfind("(") + 1:-1] if h.endswith(")") and "(" in h else ""
            dic.append([sh, h, unit, d])
    X.write_table(wb.create_sheet("90 열 사전"), ["시트", "칸", "단위", "뜻"], dic, "T_Dict", widths={"시트": 24, "칸": 30, "단위": 14, "뜻": 70})

    # 00 안내
    nfin = fs["name"].nunique()
    rows = [["만든 날", date.today().isoformat()],
            ["회사", f"대구 본사 DART 공시 회사 {len(allrows):,}곳(상장 {sum(1 for r in allrows if r[2] == '상장')}·비상장 {sum(1 for r in allrows if r[2] == '비상장')}), 이 가운데 재무제표를 읽은 곳 {nfin:,}곳"],
            ["출처", "금융감독원 전자공시(DART) 사업보고서·감사보고서, 팩토리온 공장등록, 국민연금 가입 사업장(공공데이터포털). 값은 공시 그대로이며 평가·순위가 아닙니다."],
            ["거르는 법", "02·03·11~ 시트는 엑셀 표라 머리글 ▼ 단추로 산업 묶음·업종 중분류·업종 이름·구·군·사업연도를 거릅니다. 표 아래 '합계(보이는 행)'는 거른 행만 더합니다."],
            ["재무제표 고르기", "01 시트에서 산업 묶음·업종·구·군을 고르면 과목 35개의 2023~2025 합계가, 회사를 고르면 그 회사 재무제표가 나옵니다."],
            ["주의", "국민연금·공장등록은 이름이 같은 사업장을 더한 값이라 동명 회사가 섞일 수 있습니다. 과목 이름이 회사마다 달라 맞추지 못한 칸은 비어 있습니다. 한국가스공사·iM금융지주도 들어 있습니다(업종별 재무 분석 합계에서는 뺀 회사)."],
            ["", ""], ["시트", ""]]
    toc = [("01 재무제표 고르기", "고르면 합계·회사 재무제표"), ("02 전체 기업", f"{len(allrows):,}곳 한 줄씩"), ("03 재무제표(항목별)", f"{len(r3):,}줄(회사 × 사업연도)")] \
        + [(t, f"{n:,}곳") for t, _, n in sheets_grp] + [("90 열 사전", "칸 뜻·단위")]
    X.text_sheet(cover, "대구 본사 회사 전체 — 산업별·재무제표", rows, widths=(22, 110))
    base = 3 + len(rows)
    for k, (t, d) in enumerate(toc):
        c = cover.cell(row=base + k, column=1, value=t)
        c.hyperlink, c.font = f"#'{t}'!A1", X.FONT_LINK
        cover.cell(row=base + k, column=2, value=d).font = X.FONT

    probs = X.check_workbook(wb, banned=r"(?!x)x")
    for p in probs:
        print("형식 확인:", p)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUT)
    import shutil
    shutil.copyfile(OUT, PUB)
    print(f"{OUT} {OUT.stat().st_size // 1024}KB 시트 {len(wb.sheetnames)} · 회사 {len(allrows)} · 재무 줄 {len(r3)} · 묶음 {len(groups)}")
    return 1 if probs else 0


if __name__ == "__main__":
    raise SystemExit(main())
