"""지원받은 대구 기업 엑셀 — 기관별·산업별·기업별로 내려받기 (운영자 지시 2026-12-14).

  python3 scripts/support_book.py   →  docs/drafts/대구_지원받은기업_내역.xlsx  +  public/files/daegu-support-history.xlsx

읽는 것: scripts/data/support_history.csv(지원사업 이력, 공공데이터포털 공개 명단) + 기업 사전(팩토리온·산단 외 기업 CSV).
산업 그룹은 사이트와 같이 config/industry_groups.yml 규칙(scripts/industry.py classify)으로 다시 판정한다.
/support/ 화면(src/lib/supportFirms.ts)과 같은 묶음 — 기업 사전 id 가 있으면 그 기업, 없으면 이름으로 한 곳.
개인 성명으로 보이는 이름은 뺀다(src/lib/csv.ts looksLikePersonName 과 같은 규칙).
시트
  00 안내 · 01 기관별 요약 · 02 산업별 요약 · 03 기업별(한 곳 한 줄) · 04 지원 내역(전체, 한 건 한 줄)
  05 사업별 요약(사업 하나 한 줄, 받은 기업 이름) · 06 고르기(사업·산업 그룹·기관·구·군·연도를 고르면 맞는 내역 — 운영자 지시 2026-12-14 '지원 사업별로도'·'산업별 필터도')
  11~ 기관별 지원 내역 · 41~ 산업별 지원 내역 · 90 열 사전
값은 원문 그대로, 계산은 건수 세기·합계만. 평가·순위 없음.
"""
from __future__ import annotations

import csv
import re
import shutil
import sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

from openpyxl import Workbook

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import industry  # noqa: E402
import xlsx_style as X  # noqa: E402

OUT = ROOT / "docs/drafts/대구_지원받은기업_내역.xlsx"
PUB = ROOT / "public/files/daegu-support-history.xlsx"
SITE = "https://daitda.co.kr"
UNLINKED = "기업 사전 미연결"
GU_ORDER = ["중구", "동구", "서구", "남구", "북구", "수성구", "달서구", "달성군", "군위군"]
LAYERS = ["국비", "시비", "구비"]
TYPES = ["R&D", "선정", "등록", "인증", "참여"]

# --- src/lib/csv.ts looksLikePersonName 과 같은 규칙 ---
BIZ_SUFFIXES = ['산업', '공업', '기업', '테크', '정밀', '섬유', '식품', '상사', '상회', '공장', '제작소', '기계', '화학', '전자', '금속', '물산', '건설', '시스템', '코리아',
                '개발', '스틸', '패션', '인쇄', '유통', '에너지', '가공', '제조', '공사', '공방', '기공', '직물', '부동산', '유니온']
SURNAMES = set('강고공곽구국권금기길김나남노도라류마맹명모문민박반방배백변봉부사서석선설성소손송신심안양어엄여연염예오옥왕용우원위유육윤은이인임장전정제조주지진차채천최추탁편표하한함허현홍황')
SURNAMES2 = ['남궁', '황보', '제갈', '선우', '독고', '사공', '서문', '동방']
LOAN = set('넷니닷드들디람랩룩링맥몰밀벡벤북샘샵센스앤엔엘온잉젠촌카캠컴코크텍토트팜팩폴프플홈')
NOT_PERSON = {'고운들', '고운홈', '신일신', '어울림', '오우이', '원일키', '위니아', '이지유', '인벤토', '지구촌', '한사람'}


def looks_like_person(raw: str) -> bool:
    n = raw.strip()
    if n in NOT_PERSON or any(s in n for s in BIZ_SUFFIXES) or n.endswith('사'):
        return False
    loan = lambda t: any(ch in LOAN for ch in t)
    if re.fullmatch(r'[가-힣]{3}', n):
        return n[0] in SURNAMES and not loan(n[1:])
    if re.fullmatch(r'[가-힣]{4}', n):
        return any(n.startswith(s) for s in SURNAMES2) and not loan(n[2:])
    return False


CORP = re.compile(r'^\s*([（(]\s*(주|유|사|재|자|합)\s*[)）]|㈜|주식회사|유한회사|사단법인|재단법인|농업회사법인|유한책임회사)\s*|\s*([（(]\s*(주|유)\s*[)）]|㈜|주식회사|유한회사|유한책임회사)\s*$')


def sort_name(s: str) -> str:
    k = CORP.sub('', CORP.sub('', s or '')).strip() or s
    return ("0" if re.match(r'[0-9A-Za-z가-힣ㄱ-ㅎ]', k) else "1") + k


def read(p):
    return list(csv.DictReader(open(ROOT / p, encoding="utf-8-sig")))


def main() -> int:
    co = {}
    for r in read("scripts/data/dalseong_companies.csv") + read("scripts/data/extra_companies.csv"):
        if looks_like_person(r["name"]):
            continue
        r["grp"] = industry.classify(r.get("sector_code", ""), r.get("sector", ""), r.get("product", ""))
        co[r["id"]] = r
    hist = [r for r in read("scripts/data/support_history.csv") if r["program"]]

    recs, skipped = [], 0
    for r in hist:
        c = co.get(r["id"]) if r["id"] else None
        if (r["id"] and not c) or (not r["id"] and looks_like_person(r["name"])):
            skipped += 1
            continue
        key = r["id"] or f"n:{r['name']}"
        amt = None
        if r["amount"]:
            try:
                amt = float(r["amount"])
            except ValueError:
                amt = None
        recs.append({**r, "key": key, "cname": c["name"] if c else r["name"], "gu": (c["district"] if c else r["district"]) or "미상",
                     "grp": c["grp"] if c else UNLINKED, "complex": c.get("complex", "") if c else "", "sector": c.get("sector", "") if c else "",
                     "product": c.get("product", "") if c else "", "workers": c.get("workers", "") if c else "", "amt": amt,
                     "url": f"{SITE}/companies/{r['id']}/" if c else ""})
    recs.sort(key=lambda x: (sort_name(x["cname"]), x["key"], x["year"], x["funder"], x["program"]))

    funders = [f for f, _ in Counter(x["funder"] for x in recs).most_common()]
    groups_order = [g["name"] for g in industry.groups()]
    grps = [g for g in groups_order if any(x["grp"] == g for x in recs)]
    grps += sorted({x["grp"] for x in recs} - set(grps) - {UNLINKED}) + ([UNLINKED] if any(x["grp"] == UNLINKED for x in recs) else [])
    years = sorted({x["year"] for x in recs if x["year"]})

    def num(v):
        try:
            return int(float(v))
        except (TypeError, ValueError):
            return None

    # 04 지원 내역(한 건 한 줄)
    H4 = ["회사", "기업 사전 id", "구·군", "산업 그룹", "단지", "업종", "생산품", "연도", "재원", "지원 기관", "사업", "유형", "금액(원)", "출처", "출처 주소", "기준일", "기업 사전 주소"]
    row4 = lambda x: [x["cname"], x["id"], x["gu"], x["grp"], x["complex"], x["sector"], x["product"], num(x["year"]), x["layer"], x["funder"], x["program"],
                      x["type"], x["amt"], x["source"], x["source_url"], x["as_of"], x["url"]]
    W4 = {"회사": 22, "업종": 24, "생산품": 22, "사업": 40, "출처": 30, "출처 주소": 30, "기업 사전 주소": 30, "지원 기관": 20}
    T4 = {"지원 기관": "count", "금액(원)": "sum"}   # 첫 칸에 세기를 두면 합계 이름표를 덮는다
    CAP4 = "머리글 ▼ 단추로 지원 기관·산업 그룹·구·군·연도·재원·유형을 거르면 아래 합계(보이는 행)가 거른 건만 셉니다. 금액은 원문에 있는 건만(대부분 비어 있음)."

    # 03 기업별(한 곳 한 줄)
    by = defaultdict(list)
    for x in recs:
        by[x["key"]].append(x)
    H3 = (["회사", "기업 사전 id", "구·군", "산업 그룹", "단지", "업종", "생산품", "공장등록 종사자(명)", "지원 건수(건)", "지원 기관 수(곳)", "첫 해", "마지막 해"]
          + [f"{l}(건)" for l in LAYERS] + [f"{t}(건)" for t in TYPES]
          + ["지원 기관", "사업(최근 순)", "금액 공개 건수(건)", "공개 금액 합(원)", "기업 사전 주소"])
    r3 = []
    for key, xs in by.items():
        x0 = xs[0]
        ys = sorted({num(x["year"]) for x in xs if x["year"]})
        lc, tc = Counter(x["layer"] for x in xs), Counter(x["type"] for x in xs)
        progs = []
        for x in sorted(xs, key=lambda x: x["year"], reverse=True):
            p = f"{x['year']} {x['program']}"
            if p not in progs:
                progs.append(p)
        am = [x["amt"] for x in xs if x["amt"] is not None]
        r3.append([x0["cname"], x0["id"], x0["gu"], x0["grp"], x0["complex"], x0["sector"], x0["product"], num(x0["workers"]), len(xs),
                   len({x["funder"] for x in xs}), ys[0] if ys else None, ys[-1] if ys else None]
                  + [lc.get(l, 0) for l in LAYERS] + [tc.get(t, 0) for t in TYPES]
                  + [" · ".join(sorted({x["funder"] for x in xs})), " · ".join(progs)[:1500], len(am), sum(am) if am else None, x0["url"]])
    W3 = {"회사": 22, "업종": 24, "생산품": 22, "지원 기관": 30, "사업(최근 순)": 60, "기업 사전 주소": 30}
    T3 = {"산업 그룹": "count", "지원 건수(건)": "sum", **{f"{l}(건)": "sum" for l in LAYERS}, **{f"{t}(건)": "sum" for t in TYPES},
          "금액 공개 건수(건)": "sum", "공개 금액 합(원)": "sum"}

    def summary(keyf, label, values):
        H = [label, "지원 건수(건)", "기업 수(곳)", "첫 해", "마지막 해"] + [f"{l}(건)" for l in LAYERS] + [f"{t}(건)" for t in TYPES] \
            + [f"{y}년(건)" for y in years] + ["금액 공개 건수(건)", "공개 금액 합(원)", "시트"]
        rows = []
        for v in values:
            xs = [x for x in recs if keyf(x) == v]
            ys = sorted({num(x["year"]) for x in xs if x["year"]})
            lc, tc, yc = Counter(x["layer"] for x in xs), Counter(x["type"] for x in xs), Counter(x["year"] for x in xs)
            am = [x["amt"] for x in xs if x["amt"] is not None]
            rows.append([v, len(xs), len({x["key"] for x in xs}), ys[0] if ys else None, ys[-1] if ys else None]
                        + [lc.get(l, 0) for l in LAYERS] + [tc.get(t, 0) for t in TYPES] + [yc.get(y, 0) for y in years]
                        + [len(am), sum(am) if am else None, ""])
        T = {"지원 건수(건)": "sum", **{f"{l}(건)": "sum" for l in LAYERS}, **{f"{t}(건)": "sum" for t in TYPES},
             **{f"{y}년(건)": "sum" for y in years}, "금액 공개 건수(건)": "sum", "공개 금액 합(원)": "sum"}
        return H, rows, T

    wb = Workbook()
    cover = wb.active
    cover.title = "00 안내"
    ws1, ws2 = wb.create_sheet("01 기관별 요약"), wb.create_sheet("02 산업별 요약")
    ws3, ws4 = wb.create_sheet("03 기업별"), wb.create_sheet("04 지원 내역(전체)")
    ws5, ws6 = wb.create_sheet("05 사업별 요약"), wb.create_sheet("06 고르기")

    def safe(t):
        return re.sub(r'[:\\/?*\[\]]', '·', t)[:31]

    fsheets, gsheets = [], []
    for i, f in enumerate(funders, 11):
        xs = [x for x in recs if x["funder"] == f]
        t = safe(f"{i} {f}")
        X.write_table(wb.create_sheet(t), H4, [row4(x) for x in xs], f"T_F{i}", widths=W4, totals=T4,
                      caption=[f"{f} — 지원 {len(xs):,}건 · 기업 {len({x['key'] for x in xs}):,}곳", CAP4])
        fsheets.append((t, f, len(xs), len({x['key'] for x in xs})))
    for i, g in enumerate(grps, 41):
        xs = [x for x in recs if x["grp"] == g]
        t = safe(f"{i} {g}")
        cap = [f"{g} — 지원 {len(xs):,}건 · 기업 {len({x['key'] for x in xs}):,}곳", CAP4]
        if g == UNLINKED:
            cap.append("공개 명단의 회사 이름이 기업 사전(공장등록·국민연금 등) 기록과 맞지 않은 곳 — 구·군·업종을 알 수 없어 비어 있습니다.")
        X.write_table(wb.create_sheet(t), H4, [row4(x) for x in xs], f"T_G{i}", widths=W4, totals=T4, caption=cap)
        gsheets.append((t, g, len(xs), len({x['key'] for x in xs})))

    H1, rows1, T1 = summary(lambda x: x["funder"], "지원 기관", funders)
    for r, (t, *_) in zip(rows1, fsheets):
        r[-1] = t
    X.write_table(ws1, H1, rows1, "T_ByFunder", totals=T1, widths={"지원 기관": 30, "시트": 24},
                  caption=["지원 기관별 — 지원 건수·기업 수·재원·유형·연도", "기업 수는 기관마다 따로 셉니다(한 기업이 여러 기관에서 받았으면 기관마다 한 번). 합계 행의 기업 수는 더하지 않습니다. 정렬은 건수 많은 순(순위가 아님). 기관 시트 이름 칸을 보고 11~ 시트로 가세요."])
    H2, rows2, T2 = summary(lambda x: x["grp"], "산업 그룹", grps)
    for r, (t, *_) in zip(rows2, gsheets):
        r[-1] = t
    X.write_table(ws2, H2, rows2, "T_ByGroup", totals=T2, widths={"산업 그룹": 22, "시트": 24},
                  caption=["산업 그룹별 — 기업 사전의 산업 그룹(config/industry_groups.yml 규칙, 사이트와 같음)", "기업 수는 그룹마다 따로 셉니다. 순서는 사이트 산업 그룹 순서(순위가 아님)."])
    # 02 아래: 산업 그룹 × 지원 기관 건수 교차표(값만, 표 하나 원칙에 맞춰 일반 셀)
    rr = ws2.max_row + 3
    ws2.cell(row=rr, column=1, value="산업 그룹 × 지원 기관 — 지원 건수(건)").font = X.FONT_B
    for j, h in enumerate(["산업 그룹"] + funders, 1):
        c = ws2.cell(row=rr + 1, column=j, value=h)
        c.font, c.fill = X.FONT_B, X.FILL_HEAD
    cross = Counter((x["grp"], x["funder"]) for x in recs)
    for k, g in enumerate(grps, rr + 2):
        ws2.cell(row=k, column=1, value=g).font = X.FONT
        for j, f in enumerate(funders, 2):
            c = ws2.cell(row=k, column=j, value=cross.get((g, f), 0))
            c.font, c.number_format = X.FONT, "#,##0"
    X.write_table(ws3, H3, r3, "T_Firms", widths=W3, totals=T3,
                  caption=[f"기업별 — {len(r3):,}곳, 한 곳 한 줄", "머리글 ▼ 로 산업 그룹·구·군·지원 기관(낱말 포함)을 거릅니다. 정렬은 회사 가나다(순위가 아님). 건별 내역은 04 시트."])
    # 04: 맨 앞 숨김 '고른 순번' — 06 고르기의 조건(사업·산업 그룹·지원 기관·구·군·연도)에 맞으면 1, 2, 3 … (앞 줄 값 + 1)
    SEL = "'06 고르기'!"
    PICK = [("사업", "사업"), ("산업 그룹", "산업 그룹"), ("지원 기관", "지원 기관"), ("구·군", "구·군"), ("연도", "연도")]
    from openpyxl.utils import get_column_letter as GL
    hr4 = 3      # caption 2줄 뒤 머리글 줄
    colL = {h: GL(H4.index(h) + 2) for h in H4}
    r4 = []
    for i, x in enumerate(recs):
        rw = hr4 + 1 + i
        cond = ",".join(f'OR({SEL}$B${3 + k}="전체",{colL[h]}{rw}&""={SEL}$B${3 + k}&"")' for k, (_, h) in enumerate(PICK))
        r4.append([f"=IF(AND({cond}),N(A{rw - 1})+1,N(A{rw - 1}))"] + row4(x))
    t4 = X.write_table(ws4, ["고른 순번"] + H4, r4, "T_All", widths={"고른 순번": 8, **W4}, totals=T4,
                       caption=[f"지원 내역 전체 — {len(recs):,}건, 한 건 한 줄", CAP4 + " '사업' ▼ 로 지원 사업 하나만 고를 수 있습니다."])
    assert t4["header_row"] == hr4
    ws4.column_dimensions["A"].hidden = True
    seq = Counter(x["program"] for x in recs)

    # 05 사업별 요약
    progs = sorted(seq, key=lambda p: (-seq[p], p))
    H5 = ["사업", "산업 그룹(받은 기업)", "지원 기관", "재원", "유형", "지원 건수(건)", "기업 수(곳)", "첫 해", "마지막 해"] + [f"{y}년(건)" for y in years] + ["받은 기업", "출처"]
    r5 = []
    for pg in progs:
        xs = [x for x in recs if x["program"] == pg]
        ys = sorted({num(x["year"]) for x in xs if x["year"]})
        yc = Counter(x["year"] for x in xs)
        names = list(dict.fromkeys(x["cname"] for x in xs))
        r5.append([pg, " · ".join(g for g in grps if any(x["grp"] == g for x in xs)), " · ".join(sorted({x["funder"] for x in xs})), " · ".join(sorted({x["layer"] for x in xs})), " · ".join(sorted({x["type"] for x in xs})),
                   len(xs), len({x["key"] for x in xs}), ys[0] if ys else None, ys[-1] if ys else None] + [yc.get(y, 0) for y in years]
                  + [" · ".join(names)[:1500], " · ".join(sorted({x["source"] for x in xs}))])
    X.write_table(ws5, H5, r5, "T_ByProgram", widths={"사업": 40, "산업 그룹(받은 기업)": 24, "지원 기관": 22, "받은 기업": 60, "출처": 30},
                  totals={"지원 기관": "count", "지원 건수(건)": "sum", **{f"{y}년(건)": "sum" for y in years}},
                  caption=[f"지원 사업별 — {len(r5):,}개 사업, 사업 하나 한 줄", "머리글 ▼ 로 산업 그룹(받은 기업 — 텍스트 필터 → 포함)·지원 기관·재원·유형을 거르거나 '사업' 칸에서 낱말로 찾습니다(텍스트 필터 → 포함). 정렬은 건수 많은 순(순위가 아님). 한 사업의 기업 목록을 표로 보려면 06 고르기."])

    # 06 고르기 — 사업·산업 그룹·지원 기관·구·군·연도를 고르면 04 의 맞는 건을 차례로(운영자 지시 2026-12-14 '지원 사업별로도'·'산업별 필터도')
    lst = wb.create_sheet("목록")
    lists = [["전체"] + sorted(progs), ["전체"] + grps, ["전체"] + funders,
             ["전체"] + [g for g in GU_ORDER if any(x["gu"] == g for x in recs)] + ["미상"], ["전체"] + years[::-1]]
    for j, vals in enumerate(lists, 1):
        for k, v in enumerate(vals, 1):
            lst.cell(row=k, column=j, value=v)
    lst.sheet_state = "hidden"
    from openpyxl.worksheet.datavalidation import DataValidation
    ws6.cell(row=1, column=1, value="지원 내역 고르기").font = X.FONT_T
    for k, ((lab, _), vals) in enumerate(zip(PICK, lists)):
        ws6.cell(row=3 + k, column=1, value=lab).font = X.FONT_B
        c = ws6.cell(row=3 + k, column=2, value="전체")
        c.font, c.fill = X.FONT_B, X.FILL_HEAD
        dv = DataValidation(type="list", formula1=f"=목록!${GL(k + 1)}$1:${GL(k + 1)}${len(vals)}", allow_blank=False, showDropDown=False)
        dv.add(c)
        ws6.add_data_validation(dv)
    ws6.cell(row=3, column=3, value="회색 칸(B3~B7)을 누르면 ▼ 목록이 나옵니다. 여러 칸을 함께 고르면 모두 맞는 건만 나옵니다. '전체'는 거르지 않음.").font = X.FONT
    S, f0, fl = "'04 지원 내역(전체)'!", t4["first"], t4["last"]
    rng = lambda h: f"{S}${t4['cols'][h]}${f0}:${t4['cols'][h]}${fl}"
    show = ["회사", "사업", "산업 그룹", "구·군", "업종", "연도", "재원", "지원 기관", "유형", "금액(원)", "기업 사전 주소"]
    hr = 11
    ws6.cell(row=8, column=1, value="맞는 지원 건수(건)").font = X.FONT_B
    c = ws6.cell(row=8, column=2, value=f'=MAX({rng("고른 순번")})')
    c.font, c.number_format = X.FONT_B, "#,##0"
    ws6.cell(row=9, column=1, value="공개 금액 합(원)").font = X.FONT_B
    c = ws6.cell(row=9, column=2, value=f"=SUM({GL(3 + show.index('금액(원)'))}{hr + 1}:{GL(3 + show.index('금액(원)'))}{hr + len(recs)})")
    c.font, c.number_format = X.FONT_B, "#,##0"
    for j, h in enumerate(["번호", "04 줄"] + show, 1):
        cc = ws6.cell(row=hr, column=j, value=h)
        cc.font, cc.fill = X.FONT_B, X.FILL_HEAD
    for i in range(1, len(recs) + 1):
        r = hr + i
        ws6.cell(row=r, column=1, value=f'=IF({i}<=$B$8,{i},"")').font = X.FONT
        ws6.cell(row=r, column=2, value=f'=IF({i}>$B$8,"",MATCH({i},{rng("고른 순번")},0))').font = X.FONT
        for j, h in enumerate(show, 3):
            cc = ws6.cell(row=r, column=j, value=f'=IF($B{r}="","",IF(INDEX({rng(h)},$B{r})="","",INDEX({rng(h)},$B{r})))')
            cc.font = X.FONT
            cc.number_format = "#,##0" if h == "금액(원)" else "0" if h == "연도" else "General"
    for j, w in enumerate([6, 6, 24, 36, 14, 8, 24, 6, 6, 20, 8, 14, 32], 1):
        ws6.column_dimensions[GL(j)].width = w
    ws6.column_dimensions["B"].hidden = False   # B 는 고르는 칸(B3~B9)도 있어 숨기지 않음 — 11줄 아래 B 는 04 표 안 위치
    ws6.freeze_panes = f"C{hr + 1}"
    X.page(ws6, hr)

    D = {"회사": "기업 사전 이름(연결 안 된 곳은 공개 명단의 이름)", "기업 사전 id": "다잇다 기업 사전 번호(글자) — 비어 있으면 기업 사전 미연결",
         "구·군": "기업 사전 주소의 구·군(미연결은 미상)", "산업 그룹": "기업 사전 업종 코드·업종·생산품으로 판정한 11개 그룹", "단지": "팩토리온 단지(산단 외·개별입지 포함)",
         "업종": "기업 사전 업종(공장등록·국민연금)", "생산품": "공장등록 생산품", "공장등록 종사자(명)": "팩토리온 신고 종사자", "연도": "명단·과제의 연도",
         "재원": "국비 / 시비 / 구비(지원 기관으로 가름)", "지원 기관": "사업을 맡은 부처·기관", "사업": "공개 명단의 사업·과제 이름", "유형": "R&D(과제) / 선정 / 등록 / 인증 / 참여",
         "금액(원)": "원문에 있는 금액만(원). 대부분 공개되지 않아 비어 있음", "출처": "공공데이터포털 파일 이름", "출처 주소": "공공데이터포털 주소", "기준일": "원 자료 기준일",
         "기업 사전 주소": "다잇다 기업 페이지", "지원 건수(건)": "공개 명단에 실린 건수(한 사업 여러 해면 해마다)", "지원 기관 수(곳)": "서로 다른 지원 기관 수",
         "첫 해": "가장 이른 연도", "마지막 해": "가장 늦은 연도", "사업(최근 순)": "연도 + 사업 이름, 최근 것부터", "금액 공개 건수(건)": "금액이 있는 건수",
         "공개 금액 합(원)": "금액이 있는 건만 더한 값 — 전체 지원액이 아님", "받은 기업": "그 사업 명단에 실린 기업 이름(앞 1,500자)",
         "재원·유형(05)": "",  "기업 수(곳)": "그 묶음에서 지원받은 서로 다른 기업 수", "시트": "그 묶음의 건별 내역 시트"}
    dic = []
    for sh, hs in (("01·02 요약", H1[:1] + H2[:1] + H1[1:]), ("03 기업별", H3), ("04·11~·41~ 지원 내역", H4), ("05 사업별 요약", H5)):
        for h in dict.fromkeys(hs):
            unit = h[h.rfind("(") + 1:-1] if h.endswith(")") and "(" in h else ""
            base = h.rsplit("(", 1)[0] if unit else h
            d = D.get(h) or D.get(base) or ("그 재원의 건수" if base in LAYERS else "그 유형의 건수" if base in TYPES else "그해 건수" if re.fullmatch(r"\d{4}년", base) else "")
            dic.append([sh, h, unit, d])
    X.write_table(wb.create_sheet("90 열 사전"), ["시트", "칸", "단위", "뜻"], dic, "T_Dict", widths={"시트": 22, "칸": 26, "단위": 10, "뜻": 70})

    srcs = Counter(x["source"] for x in recs)
    nlink = len({x["key"] for x in recs if x["id"]})
    rows = [["만든 날", date.today().isoformat()],
            ["무엇", f"공공데이터포털에 공개된 과제·선정·인증 명단에 실린 대구 기업 {len(by):,}곳의 지원 내역 {len(recs):,}건 ({years[0]}~{years[-1]}년). 기업 사전과 이어진 곳 {nlink:,}곳, 이름만 있는 곳 {len(by) - nlink:,}곳."],
            ["출처", " · ".join(f"{s} {n:,}건" for s, n in srcs.most_common())],
            ["사업별로 보기", "05 시트는 사업 하나 한 줄(받은 기업 이름 포함), 06 고르기 시트는 사업·산업 그룹·지원 기관·구·군·연도 칸에서 고르면 모두 맞는 지원 내역이 표로 나옵니다. 04 시트 '사업' ▼ 로도 거를 수 있습니다."],
            ["거르는 법", "03·04·05·11~·41~ 시트는 엑셀 표라 머리글 ▼ 단추로 지원 기관·산업 그룹·구·군·연도·재원·유형을 거릅니다. 표 아래 '합계(보이는 행)'는 거른 행만 셉니다."],
            ["주의", "공개 명단에 이름이 실린 지원만 담았습니다(정책자금 등 비공개 지원은 없음). 회사 이름으로 이었으므로 이름이 같은 다른 회사가 섞일 수 있습니다. "
                     "금액은 원문에 있는 건만이라 합계는 전체 지원액이 아닙니다. 값은 원문 그대로이며 평가·순위가 아닙니다."],
            ["", ""], ["시트", ""]]
    toc = [("01 기관별 요약", f"지원 기관 {len(funders)}곳"), ("02 산업별 요약", f"산업 그룹 {len(grps)}개 + 그룹 × 기관 교차표"),
           ("03 기업별", f"{len(r3):,}곳 한 줄씩"), ("04 지원 내역(전체)", f"{len(recs):,}건"),
           ("05 사업별 요약", f"지원 사업 {len(r5):,}개"), ("06 고르기", "사업·산업 그룹·기관·구·군·연도를 고르면 맞는 지원 내역")] \
        + [(t, f"{f} · {n:,}건 · {m:,}곳") for t, f, n, m in fsheets] + [(t, f"{g} · {n:,}건 · {m:,}곳") for t, g, n, m in gsheets] + [("90 열 사전", "칸 뜻·단위")]
    X.text_sheet(cover, "대구 지원받은 기업 — 기관별·산업별·기업별 지원 내역", rows, widths=(22, 110))
    base = 3 + len(rows)
    for k, (t, d) in enumerate(toc):
        c = cover.cell(row=base + k, column=1, value=t)
        c.hyperlink, c.font = f"#'{t}'!A1", X.FONT_LINK
        cover.cell(row=base + k, column=2, value=d).font = X.FONT

    probs = X.check_workbook(wb, banned=r"추천|순위|선두|TOP")  # 우수기업·유망은 원 명단·사업 이름(일자리우수기업 인증, 유망 …)에만 나옴
    for p in probs:
        print("형식 확인:", p)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUT)
    shutil.copyfile(OUT, PUB)
    print(f"{OUT} {OUT.stat().st_size // 1024}KB 시트 {len(wb.sheetnames)} · 기업 {len(by)} · 내역 {len(recs)} (원 이력 {len(hist)}, 개인 성명·목록 제외 {skipped}) · 기관 {len(funders)} · 산업 {len(grps)}")
    return 1 if probs else 0


if __name__ == "__main__":
    raise SystemExit(main())
