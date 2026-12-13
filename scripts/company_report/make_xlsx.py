#!/usr/bin/env python3
"""기업 리포트 관리표(엑셀) — 운영자 지시 2026-12-09 '작성한 기업들은 엑셀파일로 만들어서 관리하게 쉽게 만들어'.

읽는 것: src/lib/reportFiles.ts(사이트에 올린 리포트), scripts/company_report/queue.csv(비상장 순서표),
         scripts/company_report/pending_entries.jsonl(작성했지만 목록 등록 전), scripts/state/dart_corp.json·company_financials.csv(상장사 구·군·매출)
쓰는 것: docs/drafts/대구기업_리포트_관리표.xlsx — 시트 '요약' · '기업 리포트'(회사 하나에 한 줄) · '비상장 순서표'(제조업·서비스업, 상태·예정일) · '그 밖의 리포트'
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
import sys  # noqa: E402
sys.path.insert(0, str(ROOT / "scripts"))
import xlsx_style as X  # noqa: E402  — 표·숫자 형식·인쇄(docs/prompts/excel_usability.md, 2026-12-13)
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


SUMM: dict[str, str] = {}   # slug → 리포트 요약(main 이 채움)
FIN_ITEMS = ROOT / "data/dart/fin_items.csv"
AUDIT_OV = ROOT / "data/dart/audit_overview.csv"


def first_sent(t: str, n: int = 260) -> str:
    t = re.sub(r"\s+", " ", t or "").strip()
    if len(t) <= n:
        return t
    cut = t.rfind(". ", 0, n)
    return t[: cut + 1] if cut > 80 else t[:n] + "…"


def made_of(ov: str) -> str:
    """개요 문장에서 '…을(를) 제조·판매' 의 목적어만(예: '자동차 소결부품')."""
    m = re.search(r"([가-힣A-Za-z0-9·,() ]{2,60}?)(?:의|을|를)\s*(?:제조|생산|가공|판매|도매|제작)", ov or "")
    if not m:
        m = re.search(r"([가-힣A-Za-z0-9·, ]{2,40}?)\s*제조업", ov or "")
    if not m:
        return ""
    t = re.sub(r"^.*?(?:년|일)\s*(?:에\s*)?(?:설립되어|설립되었으며|설립하여)?\s*", "", m.group(1)).strip(" ,")
    t = re.sub(r"^(?:주로|주요|주된|사업목적으로|목적으로)\s*", "", t)
    return t if 2 <= len(t) <= 50 else ""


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
    prod = {}   # 상장: 사업보고서 주요 제품(가장 최근 해, 비중 큰 순)
    for r in csv.DictReader(open(ROOT / "scripts/data/company_products.csv", encoding="utf-8")):
        prod.setdefault(r["corp_code"], {}).setdefault(r["year"], []).append(r)
    def prod_txt(code: str) -> str:
        P = prod.get(code)
        if not P:
            return ""
        rs = P[max(P)]
        rs = sorted(rs, key=lambda r: -float(r["share_pct"] or 0))
        out = []
        for r in rs[:6]:
            nm = (r["product"] or r["segment"]).strip()
            if nm and nm not in ("기타", "합계", "계") and not any(nm == re.sub(r"\(\d+%\)$", "", x) for x in out):
                out.append(f"{nm}({float(r['share_pct']):.0f}%)" if r["share_pct"] else nm)
        return ", ".join(out)
    mg = {r["corp_code"]: r for r in csv.DictReader(open(ROOT / "data/dart/mgmt.csv", encoding="utf-8"))} if (ROOT / "data/dart/mgmt.csv").exists() else {}
    aov = {r["corp_code"]: r for r in csv.DictReader(open(AUDIT_OV, encoding="utf-8"))} if AUDIT_OV.exists() else {}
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
    # 업종 이름: 통계청 한국표준산업분류 10차(scripts/data/ksic10.csv, 2~5자리 전 단계) 먼저 — DART 기업개황 업종 코드가 이 분류다.
    # 국민연금 '사업장업종코드'는 국세청 업종코드라 KSIC 와 번호가 겹쳐 엉뚱한 이름이 붙었다(2026-12-12 HS화성 41112 → '기타모집수당…'). 이름표에 쓰지 않는다.
    ksic_std = {r["Industy_code"]: r["Industy_name"] for r in csv.DictReader(open(ROOT / "scripts/data/ksic10.csv", encoding="utf-8-sig"))}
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
    rev = {v: k for k, v in ALIAS.items()}
    rep = {norm(ALIAS.get(r[1], r[1])): r for r in comp_rows}   # 회사 리포트(번호 포함 행) — DART 이름으로
    rep.update({norm(QALIAS.get(r[1], r[1])): r for r in comp_rows})

    def kname(code: str) -> str:
        return (ksic_std.get(code) or ksic_name.get(code, "")) if code else ""

    cols = ["번호", "회사", "구분", "시장", "DART 고유번호", "구·군", "업종 코드", "업종 이름", "산업 묶음",
            "무엇을 만드나(제품)", "공장등록 단지", "공장등록 생산품", "공장등록 종사자(명)", f"국민연금 가입자(명, {nps_month[:4]}-{nps_month[4:]})", "직원 수(사업보고서, 명)",
            "재무 기준", "매출 2023(억 원)", "매출 2024(억 원)", "매출 2025(억 원)", "영업이익 2023(억 원)", "영업이익 2024(억 원)", "영업이익 2025(억 원)",
            "순이익 2023(억 원)", "순이익 2024(억 원)", "순이익 2025(억 원)", "자산 2025(억 원)", "부채 2025(억 원)", "자본 2025(억 원)",
            "매출 증감률 2025(%)", "영업이익률 2025(%)", "부채비율 2025(%)",
            "회사 개요(DART 공시 원문 발췌)", "요약(리포트 또는 DART 값)", "리포트", "리포트 주소", "한글 파일", "재무 출처"]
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
        sector = kname(ksic) or (n or {}).get("cname", "") or f.get("sector", "")
        if kind == "상장":
            ov = first_sent((mg.get(code) or {}).get("overview", ""), 300)
            ovs = "DART 사업보고서 '경영진단' 개요" if ov else ""
        else:
            ov = (aov.get(code) or {}).get("overview", "")
            ovs = "DART 감사보고서 주석 '일반사항'" if ov else ""
        made = prod_txt(code) if kind == "상장" else ""
        made = made or made_of(ov) or f.get("product", "") or sector
        if r and SUMM.get(r[11]):
            summ = SUMM[r[11]]
        elif s25 or s24:
            yy = "2025" if s25 else "2024"
            o = g(yy, "o")
            bits = [f"{name}({sector or '업종 미상'}{', ' + dist if dist else ''})."]
            if ov:
                bits.append(first_sent(ov, 160))
            bits.append(f"매출 {s23:,.1f}억 원(2023) → {(s25 or s24):,.1f}억 원({yy})" if s23 else f"매출 {(s25 or s24):,.1f}억 원({yy})")
            if o is not None:
                bits[-1] += f", 영업{'이익' if o >= 0 else '손실'} {abs(o):,.1f}억 원"
            if l25 is not None and e25:
                bits[-1] += f", 부채비율 {l25 / e25 * 100:.0f}%" if e25 > 0 else ", 자본잠식"
            bits[-1] += f"({'DART 사업보고서' if kind == '상장' else 'DART 감사보고서'})."
            bits.append("자동 정리 — 평가·전망은 싣지 않음.")
            summ = " ".join(bits)
        else:
            summ = ""
        rows.append([0, name, kind, market, code, dist or f.get("district", ""), ksic, sector, group,
                     made, f.get("complex", ""), f.get("product", ""), f.get("workers") or None, n["n"] if n else None, emp_dart,
                     fs, s23, s24, s25, g("2023", "o"), g("2024", "o"), o25, g("2023", "n"), g("2024", "n"), g("2025", "n"), a25, l25, e25,
                     round((s25 / s24 - 1) * 100, 1) if s25 and s24 else None,
                     round(o25 / s25 * 100, 1) if o25 is not None and s25 else None,
                     round(l25 / e25 * 100, 1) if l25 is not None and e25 and e25 > 0 else None,
                     (ov + (f" [{ovs}]" if ovs else "")) if ov else "", summ,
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


COLDESC = {   # 열 사전 — 칸 이름(단위 뺀 앞부분) → 뜻
    "번호": "시트 안 줄 번호(다시 만들면 바뀔 수 있음 — 회사는 DART 고유번호로 잇기)",
    "회사": "회사 이름(DART 공시 이름)", "구분": "상장 / 비상장", "시장": "유가증권·코스닥·코넥스",
    "DART 고유번호": "금융감독원 전자공시 회사 고유번호 8자리(글자) — 다른 표와 잇는 열쇠",
    "구·군": "본사 소재 구·군(DART 기업개황 또는 감사보고서)", "업종 코드": "한국표준산업분류(KSIC) 코드(글자)",
    "업종 이름": "KSIC 10차 이름", "산업 묶음": "다잇다 산업 그룹 11개 규칙(config/industry_groups.yml)",
    "무엇을 만드나(제품)": "사업보고서 주요 제품 → 없으면 공장등록 생산품", "공장등록 단지": "팩토리온 공장등록 단지",
    "공장등록 생산품": "팩토리온 공장등록 생산품", "공장등록 종사자": "팩토리온 신고 종사자, 같은 이름 공장 합",
    "국민연금 가입자": "국민연금 가입 사업장 공개 파일, 같은 이름 사업장 합", "직원 수": "사업보고서 '직원 등의 현황' 합계",
    "재무 기준": "연결 / 별도", "매출": "매출액(영업수익)", "영업이익": "영업이익(손실은 음수)", "순이익": "당기순이익(손실은 음수)",
    "자산": "자산총계", "부채": "부채총계", "자본": "자본총계",
    "매출 증감률": "(2025 매출 ÷ 2024 매출 − 1) × 100", "영업이익률": "영업이익 ÷ 매출 × 100", "부채비율": "부채 ÷ 자본 × 100(자본잠식은 빈칸)",
    "회사 개요": "DART 공시 원문에서 옮긴 사업 개요", "요약": "리포트 요약 또는 DART 값으로 만든 문장(평가·전망 없음)",
    "리포트": "다잇다 리포트 제목", "리포트 주소": "사이트 리포트 주소", "한글 파일": "리포트 한글 파일 주소", "재무 출처": "재무 값을 읽은 공시",
    "사업연도": "결산 연도", "재무제표": "연결 / 별도", "읽은 과목 수": "35개 과목 가운데 값을 읽은 수", "합계 대조": "유동+비유동=자산총계 등 검산 결과 — '맞음'이 아니면 원문 확인",
    "원문(DART)": "공시 원문 링크", "매출(억 원, 최근)": "가장 최근 사업연도 매출", "리포트 제목": "다잇다 리포트 제목", "올린 날": "사이트에 올린 날",
    "상태": "작성 상태", "사이트 주소": "사이트 주소", "slug": "리포트 주소 이름", "확인 필요": "작성 때 확인 못 한 것", "메모": "운영자용 빈칸",
    "순서": "작성 순서", "작성일": "리포트 작성일", "예정일(어림)": "하루 작성 수로 어림한 날", "확인 필요·건너뛴 까닭": "확인할 것 또는 건너뛴 까닭",
    "제목": "리포트 제목", "주제": "주제",
}


def coldict(wb, sheets: dict):
    """'열 사전' 시트 — 시트 · 칸 · 단위 · 뜻"""
    rows = []
    for sh, cols in sheets.items():
        for c in cols:
            c = str(c)
            m = re.match(r"^(.*?)\s*\(([^()]*)\)$", c)
            base, unit = (m.group(1), m.group(2)) if m and not c.startswith(("무엇을", "예정일", "원문")) else (c, "")
            base0 = re.sub(r"\s*20\d\d$", "", base).strip()
            d = COLDESC.get(c) or COLDESC.get(base) or COLDESC.get(base0) or COLDESC.get(base0.split("(")[0].strip()) or ""
            if not d:
                k = next((k for k in COLDESC if c.startswith(k)), None)
                d = COLDESC.get(k, "") if k else ("재무제표 과목(공시 이름을 맞춘 것)" if unit == "백만 원" else "")
            rows.append([sh, c, unit, d])
    X.write_table(wb.create_sheet("열 사전"), ["시트", "칸", "단위", "뜻"], rows, "T_Columns", widths={"시트": 18, "칸": 34, "단위": 16, "뜻": 80})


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
    for f in files + pend:
        SUMM[f["slug"]] = f.get("summary", "")
    corp = json.loads((ROOT / "scripts/state/dart_corp.json").read_text(encoding="utf-8"))
    byname = {v["name"]: v for v in corp.values() if isinstance(v, dict) and v.get("daegu")}
    fin = {}
    for r in csv.DictReader(open(ROOT / "scripts/data/company_financials.csv", encoding="utf-8")):
        if r["year"] >= fin.get(r["name"], {}).get("year", ""):
            fin[r["name"]] = r

    wb = Workbook()
    head_font, head_fill = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="1F4E79")

    TNAME = {"기업 데이터(가공용)": "T_Firms", "기업 데이터": "T_Firms", "재무제표(항목별)": "T_FinItems", "기업 리포트": "T_Reports", "비상장 순서표": "T_Queue", "그 밖의 리포트": "T_Other", "열 사전": "T_Columns"}

    def sheet(ws, cols, rows, widths):
        """엑셀 표 하나(필터·숫자 형식·코드 글자·고정·인쇄) — xlsx_style.write_table"""
        X.write_table(ws, cols, rows, TNAME[ws.title], widths=dict(zip(cols, widths)))

    # 리포트마다 운영자가 확인할 것(작성 때 적은 메모, 운영자 지시 2026-12-10 '엑셀에도 반영해')
    cp = ROOT / "scripts/company_report/checks.csv"
    checks = {r["slug"]: r["check"] for r in csv.DictReader(open(cp, encoding="utf-8"))} if cp.exists() else {}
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
                          f"{SITE}/policy/{f['slug']}/", f"{SITE}{f['hwpx']}" if f.get("hwpx") else "", f["slug"], checks.get(f["slug"], ""), ""])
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
        note = r["slug"] if r["status"] == "skip" else checks.get(r["slug"], "")   # 건너뛴 곳은 까닭, 쓴 곳은 확인할 것
        qrows.append([i, r["name"], r["district"], r["group"], r["ksic"], r["fy"], int(r["sales_eok"] or 0), ko.get(r["status"], r["status"]), r["date"], plan, site, r["corp_code"], note, ""])

    ws = wb.active
    ws.title = "요약"
    cnt = lambda k: sum(1 for r in comp_rows if r[2] == k)
    st = {k: sum(1 for r in q if r["status"] == k) for k in ko}
    summary = [
        ["대구 기업 리포트 관리표", ""], ["만든 날", today.isoformat()], ["", ""],
        ["사이트·작성 회사 리포트", len(comp_rows)], ["  상장", cnt("상장")], ["  비상장", cnt("비상장")],
        ["그 밖의 리포트(종합·정책 자료)", len(other_rows)], ["", ""],
        ["비상장 순서표(감사보고서 있는 대구 본사 제조업·서비스업)", len(q)],
    ] + [[f"  {ko[k]}", v] for k, v in st.items() if v] + [
        ["", ""], ["하루에 쓰는 곳", PER_DAY], ["남은 곳이 끝나는 날(어림)", (today + timedelta(days=-(-st.get("todo", 0) // PER_DAY))).isoformat() if st.get("todo") else "끝"],
        ["", ""], ["시트", "기업 데이터(가공용) = 상장·비상장 회사 하나에 한 줄(업종·무엇을 만드나·종업원·재무 2023~2025·비율·DART 개요·요약·리포트 주소) / 재무제표(항목별) = 회사 × 사업연도 한 줄, 재무상태표·손익계산서·현금흐름표 과목 35개 칸(백만 원) / 기업 리포트 = 리포트 있는 회사(사이트 주소·한글 파일) / 비상장 순서표 = 제조업·서비스업 회사 상태·예정일 / 그 밖의 리포트"],
        ["메모 칸", "각 시트 맨 오른쪽 '메모'는 운영자용 빈칸(다시 만들면 지워지니 따로 적을 것은 다른 이름으로 저장)"],
    ]
    for r in summary:
        ws.append(r)
    ws["A1"].font = Font(bold=True, size=14)
    ws.column_dimensions["A"].width, ws.column_dimensions["B"].width = 46, 70

    dcols, drows = company_data(comp_rows, q)
    ws_d = wb.create_sheet("기업 데이터(가공용)", 1)
    DW = [6, 20, 7, 8, 11, 8, 8, 24, 11, 34, 16, 28, 10, 10, 10, 7] + [10] * 15 + [60, 80, 12, 40, 44, 18]
    DNOTE = "단위: 매출·이익·자산·부채·자본은 억 원(원 단위 공시 ÷ 1억, 소수 한 자리). 비율은 공시 값 나눗셈. 비어 있으면 공시·자료 없음. 국민연금·공장등록은 회사 이름이 같은 사업장을 더한 값(동명 다른 회사가 섞일 수 있음)."
    sheet(ws_d, dcols, drows, DW)
    ws_d.cell(row=len(drows) + 3, column=2, value=DNOTE).font = X.FONT
    fcols, frows, FW = [], [], []
    FNOTE = "단위: 백만 원(공시 원 단위 ÷ 100만, 반올림). 상장 = DART 사업보고서 전체 재무제표(연결 먼저, 없으면 별도). 비상장 = DART 감사보고서 원문 재무제표 표(별도, 당기·전기). 같은 과목이 회사마다 다른 이름으로 공시돼 맞추지 못한 과목은 빈칸. 손실·유출은 음수. '합계 대조'가 '맞음'이 아니면 그 줄은 원문을 확인(값은 원문 그대로 두고 고치지 않음). '번호'는 '기업 데이터(가공용)' 시트 번호와 같다."
    # 재무제표(항목별) — 회사 × 사업연도 한 줄, 과목마다 한 칸(백만 원)
    if FIN_ITEMS.exists():
        ITEM_ORDER = re.findall(r'^    \("([^"]+)", "(?:BS|IS|CF)"', (ROOT / "scripts/collect_fin_items.py").read_text(encoding="utf-8"), re.M)
        info = {r[4]: r for r in drows if r[4]}
        fi = {}
        for r in csv.DictReader(open(FIN_ITEMS, encoding="utf-8")):
            if r["fy"] not in ("2023", "2024", "2025"):
                continue
            d = fi.setdefault((r["corp_code"], r["fy"]), {"fs": r["fs"], "src": r["src"].replace("(전기)", ""), "name": r["name"], "kind": r["kind"]})
            d[r["item"]] = int(r["value"])
        for (code, fy), d in sorted(fi.items(), key=lambda kv: ((info.get(kv[0][0]) or [9999])[0], kv[0][0], kv[0][1])):
            i0 = info.get(code)
            chk = []   # 합계 대조 — 맞지 않으면 원문을 볼 것(값은 고치지 않는다)
            near = lambda a, b: abs(a - b) <= max(abs(b) * 0.02, 1e6)
            g = d.get
            if all(k in d for k in ("유동자산", "비유동자산", "자산총계")) and not near(g("유동자산") + g("비유동자산"), g("자산총계")) and not near(g("유동자산") + g("비유동자산") + (g("매각예정자산") or 0), g("자산총계")):   # 매각예정자산은 유동자산 안(상장 XBRL)일 때와 따로(대구백화점)일 때가 있다
                chk.append("유동+비유동(+매각예정) ≠ 자산총계")
            if all(k in d for k in ("부채총계", "자본총계", "자산총계")) and not near(g("부채총계") + g("자본총계"), g("자산총계")):
                chk.append("부채+자본 ≠ 자산총계")
            if all(k in d for k in ("매출총이익", "판매비와관리비", "영업이익")) and not near(g("매출총이익") - g("판매비와관리비"), g("영업이익")):
                chk.append("매출총이익−판관비 ≠ 영업이익(기타 영업손익이 있으면 정상)")
            if all(k in d for k in ("법인세비용차감전순이익", "법인세비용", "당기순이익")) and not near(g("법인세비용차감전순이익") - g("법인세비용"), g("당기순이익")) and not near(g("법인세비용차감전순이익") + g("법인세비용"), g("당기순이익")):
                chk.append("세전이익−법인세 ≠ 순이익(중단영업이 있으면 정상)")
            frows.append([i0[0] if i0 else None, i0[1] if i0 else d["name"], d["kind"], code, i0[5] if i0 else "", i0[7] if i0 else "", int(fy), d["fs"]]
                         + [round(d[k] / 1e6) if k in d else None for k in ITEM_ORDER]
                         + [sum(1 for k in ITEM_ORDER if k in d), "; ".join(chk) or "맞음",
                            f"https://dart.fss.or.kr/dsaf001/main.do?rcpNo={d['src']}" if d["src"] else ""])
        ws_f = wb.create_sheet("재무제표(항목별)", 2)
        fcols[:] = ["번호", "회사", "구분", "DART 고유번호", "구·군", "업종 이름", "사업연도", "재무제표"] + [f"{k}(백만 원)" for k in ITEM_ORDER] + ["읽은 과목 수(개)", "합계 대조", "원문(DART)"]
        FW = [6, 20, 7, 11, 8, 20, 8, 7] + [11] * len(ITEM_ORDER) + [8, 30, 44]
        sheet(ws_f, fcols, frows, FW)
        ws_f.cell(row=len(frows) + 3, column=2, value=FNOTE).font = X.FONT
    sheet(wb.create_sheet("기업 리포트"),
          ["번호", "회사", "구분", "구·군", "업종", "매출(억 원, 최근)", "리포트 제목", "올린 날", "상태", "사이트 주소", "한글 파일", "slug", "확인 필요", "메모"],
          comp_rows, [6, 18, 7, 9, 12, 10, 60, 11, 14, 48, 52, 32, 60, 20])
    sheet(wb.create_sheet("비상장 순서표"),
          ["순서", "회사", "구·군", "산업 묶음", "업종 코드", "사업연도", "매출(억 원)", "상태", "작성일", "예정일(어림)", "사이트 주소", "DART 고유번호", "확인 필요·건너뛴 까닭", "메모"],
          qrows, [6, 20, 9, 12, 9, 8, 10, 18, 11, 12, 48, 12, 60, 20])
    sheet(wb.create_sheet("그 밖의 리포트"), ["올린 날", "제목", "주제", "사이트 주소"], other_rows, [11, 70, 30, 48])
    coldict(wb, {n: [c.value for c in wb[n][1]] for n in wb.sheetnames if n != "요약"})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUT)
    # 관리표 통째로 사이트에도(운영자 지시 2026-12-10 '엑셀 사이트에 올려' → '관리표 통째로')
    import shutil
    shutil.copyfile(OUT, ROOT / "public/files/daegu-company-reports.xlsx")
    # 사이트 내려받기 판(운영자 지시 2026-12-09 '앱에도 올려') — 관리용 시트(요약·리포트 목록·순서표)와 '리포트' 칸은 빼고 기업 데이터·재무제표만.
    # 표(Table)가 있는 시트에서 열을 지우면 표 범위가 깨지므로 지우지 않고 새로 쓴다(2026-12-13)
    pub = Workbook()
    info = pub.active
    info.title = "안내"
    for r in [["대구 본사 회사 데이터(공시 값)", ""], ["만든 날", today.isoformat()], ["", ""],
              ["기업 데이터", "상장 회사와 감사보고서를 내는 대구 본사 비상장 제조업 회사 — 회사 하나에 한 줄: 업종·무엇을 만드나·공장등록·국민연금 가입자·직원·매출·영업이익·순이익 2023~2025(억 원)·자산·부채·자본·비율·DART 공시 개요·요약·리포트 주소"],
              ["재무제표(항목별)", "회사 × 사업연도(2023~2025) 한 줄 — 재무상태표 17·손익계산서 13·현금흐름표 5 과목(백만 원), 원문 링크, 합계 대조"],
              ["열 사전", "시트마다 칸 이름·단위·뜻"],
              ["쓰는 법", "시트마다 엑셀 표(필터 단추)로 되어 있어 머리글 단추로 거르고, 피벗 테이블 원본으로 바로 쓸 수 있습니다. 단위는 머리글 괄호 안. 코드(DART 고유번호·업종 코드)는 글자라 앞자리 0이 남습니다."],
              ["출처", "금융감독원 전자공시(DART) 사업보고서·감사보고서, 팩토리온 공장등록, 국민연금 가입 사업장(공공데이터포털). 값은 공시 그대로이며 평가·순위가 아닙니다."],
              ["주의", "국민연금·공장등록은 이름이 같은 사업장을 더한 값이라 동명 회사가 섞일 수 있습니다. 과목 이름이 회사마다 달라 맞추지 못한 칸은 비어 있습니다. '합계 대조'가 '맞음'이 아닌 줄은 원문을 확인하세요."],
              ["사이트", SITE + "/listed/"]]:
        info.append(r)
    for row in info.iter_rows():
        for c in row:
            c.font = X.FONT
            c.alignment = Alignment(wrap_text=True, vertical="top")
    info["A1"].font = X.FONT_T
    info.column_dimensions["A"].width, info.column_dimensions["B"].width = 20, 110
    keep = [k for k, c in enumerate(dcols) if c != "리포트"]
    pc = [dcols[k] for k in keep]
    t = X.write_table(pub.create_sheet("기업 데이터"), pc, [[r[k] for k in keep] for r in drows], "T_Firms",
                      widths=dict(zip(dcols, DW)))
    pub["기업 데이터"].cell(row=t["last"] + 2, column=2, value=DNOTE).font = X.FONT
    if FIN_ITEMS.exists():
        t = X.write_table(pub.create_sheet("재무제표(항목별)"), fcols, frows, "T_FinItems", widths=dict(zip(fcols, FW)))
        pub["재무제표(항목별)"].cell(row=t["last"] + 2, column=2, value=FNOTE).font = X.FONT
    coldict(pub, {"기업 데이터": pc, **({"재무제표(항목별)": fcols} if FIN_ITEMS.exists() else {})})
    for w in (wb, pub):
        for p in X.check_workbook(w, banned=r"(?!x)x"):   # 리포트 제목은 원문이라 낱말 검사는 하지 않고 형식만
            print("형식 확인:", p)
    PUB = ROOT / "public/files/daegu-company-data.xlsx"
    pub.save(PUB)
    print(f"{PUB} {PUB.stat().st_size // 1024}KB")
    print(f"{OUT} — 회사 리포트 {len(comp_rows)}(상장 {cnt('상장')}·비상장 {cnt('비상장')}), 그 밖 {len(other_rows)}, 순서표 {len(q)} {st}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
