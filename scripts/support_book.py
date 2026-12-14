"""지원받은 대구 기업 엑셀 — 기관별·산업별·기업별로 내려받기 (운영자 지시 2026-12-14).

  python3 scripts/support_book.py   →  docs/drafts/대구_지원받은기업_내역.xlsx  +  public/files/daegu-support-history.xlsx

읽는 것: scripts/data/support_history.csv(지원사업 이력, 공공데이터포털 공개 명단) + 기업 사전(팩토리온·산단 외 기업 CSV).
산업 그룹은 사이트와 같이 config/industry_groups.yml 규칙(scripts/industry.py classify)으로 다시 판정한다.
/support/ 화면(src/lib/supportFirms.ts)과 같은 묶음 — 기업 사전 id 가 있으면 그 기업, 없으면 이름으로 한 곳.
개인 성명으로 보이는 이름은 뺀다(src/lib/csv.ts looksLikePersonName 과 같은 규칙).
시트
  한 시트(운영자 지시 2026-12-14 '엑셀파일 한 시트에 다 표시해') — 지원 한 건 한 줄, 엑셀 표 필터로
  기관별(지원 기관)·산업별(산업 그룹)·사업별(사업)·기업별(회사)·구·군·연도를 거른다(요청 경과: 기관·산업·기업별 → '지원 사업별로도' → '산업별 필터도').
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

    by = defaultdict(list)
    for x in recs:
        by[x["key"]].append(x)
    nfirm = Counter(x["key"] for x in recs)
    nprog = Counter(x["program"] for x in recs)
    # 한 시트에 전부(운영자 지시 2026-12-14 '엑셀파일 한 시트에 다 표시해') — 머리글 ▼ 로 기관·산업·사업·기업·구·군·연도를 거른다
    H = H4[:4] + ["그 기업 지원 건수(건)"] + H4[4:11] + ["그 사업 지원 건수(건)"] + H4[11:]
    rows = []
    for x in recs:
        r = row4(x)
        rows.append(r[:4] + [nfirm[x["key"]]] + r[4:11] + [nprog[x["program"]]] + r[11:])
    srcs = Counter(x["source"] for x in recs)
    nlink = len({x["key"] for x in recs if x["id"]})
    wb = Workbook()
    ws = wb.active
    ws.title = "지원 내역"
    cap = [f"대구 지원받은 기업 {len(by):,}곳 · 지원 내역 {len(recs):,}건 ({years[0]}~{years[-1]}년) — 한 건 한 줄, 만든 날 {date.today().isoformat()}",
           "거르는 법: 머리글 ▼ 단추 — 기관별은 '지원 기관', 산업별은 '산업 그룹', 사업별은 '사업', 기업별은 '회사', 그 밖에 구·군·연도·재원·유형. 여러 칸을 함께 거를 수 있고, 아래 '합계(보이는 행)'는 거른 행만 셉니다.",
           f"출처: 공공데이터포털 공개 명단 {len(srcs)}종({', '.join(s.replace('(공공데이터포털)', '') for s, _ in srcs.most_common(4))} 등). 기업 사전과 이어진 곳 {nlink:,}곳, 이름만 있는 곳 {len(by) - nlink:,}곳(산업 그룹 '{UNLINKED}').",
           "주의: 공개 명단에 이름이 실린 지원만(비공개 지원 없음). 회사 이름으로 이어 동명 다른 회사가 섞일 수 있음. 금액은 원문에 있는 건만이라 합계는 전체 지원액이 아님. 정렬은 회사 가나다이며 평가·순위가 아닙니다."]
    X.write_table(ws, H, rows, "T_Support", widths={**W4, "그 기업 지원 건수(건)": 10, "그 사업 지원 건수(건)": 10}, totals=T4, caption=cap)
    for i in range(1, len(cap) + 1):
        ws.row_dimensions[i].height = 15
    probs = X.check_workbook(wb, banned=r"추천|순위|선두|TOP")  # 우수기업·유망은 원 명단·사업 이름(일자리우수기업 인증, 유망 …)에만 나옴
    for p in probs:
        print("형식 확인:", p)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUT)
    shutil.copyfile(OUT, PUB)
    print(f"{OUT} {OUT.stat().st_size // 1024}KB 시트 {len(wb.sheetnames)} · 기업 {len(by)} · 내역 {len(recs)} (원 이력 {len(hist)}, 개인 성명·목록 제외 {skipped}) · 기관 {len(funders)} · 산업 {len(grps)} · 사업 {len(nprog)}")
    return 1 if probs else 0


if __name__ == "__main__":
    raise SystemExit(main())
