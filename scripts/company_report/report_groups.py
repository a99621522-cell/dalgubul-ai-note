#!/usr/bin/env python3
"""기업 리포트 업종 판정 — /policy/ 업종별 보기(docs/prompts/company_reports_by_industry.md, 운영자 지시 2026-12-29 '그대로 실행해').

REPORT_FILES(src/lib/reportFiles.ts) 의 리포트마다 회사·업종 코드·산업 그룹(config/industry_groups.yml, 사이트 다른 곳과 같은 규칙)·
구·군·기업 사전 id 를 정해 scripts/company_report/report_groups.csv 로 쓴다. 사이트(src/lib/reportGroups.ts)는 이 CSV 만 읽는다.

업종 코드 찾는 순서: ① 비상장 순서표 queue.csv(감사보고서 회사, DART 업종 코드) ② DART 기업개황 캐시(상장 dart_corp.json ·
비상장 dart_audit_corp.json — 본사 대구, 이름 일치) ③ 기업 사전(팩토리온·산단 외 목록, 이름이 한 곳과만 같을 때) ④ 리포트 요약 문장을
같은 규칙의 키워드로. 손으로 고친 줄은 CSV 의 fixed=1 — 다음 실행에서 덮지 않는다.

  python3 scripts/company_report/report_groups.py          # CSV 다시 쓰고 그룹별 건수·못 정한 것 출력
"""
from __future__ import annotations

import csv
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from industry import classify, key_of, config  # noqa: E402
from make_xlsx import report_files, company_of, ALIAS, QALIAS  # noqa: E402

OUT = ROOT / "scripts/company_report/report_groups.csv"
COLS = ["slug", "company", "market", "corp_code", "ksic", "ksic_name", "group", "district", "cid", "basis", "fixed"]
# 규칙으로는 틀리게 잡히는 리포트(사람이 리포트 본문을 보고 정함) — fixed=1 로 쓴다
FIX = {
    "bigwave-ai-agent": ("software", "리포트 본문: AI 소프트웨어(요약의 '자동차부품 FMEA' 낱말로 자동차로 잡혀 고침)"),
    "cnm-robotics-pressfit": ("machinery", "리포트 본문: 압입 자동화 장비(서보프레스) — 공장등록 업종 26299 대신"),
    "cl-technology-battery-automation": ("machinery", "리포트 본문: 2차전지 공장자동화 설비 제조 — DART 업종 42202 대신"),
    "taegutec-aero-tungsten": ("machinery", "리포트 본문: 초경 절삭공구 제조(DART 공시 없음)"),
}
GU = ["중구", "동구", "서구", "남구", "북구", "수성구", "달서구", "달성군", "군위군"]


def norm(s: str) -> str:   # src/lib/csv.ts normName 과 같은 규칙
    s = re.sub(r"\(주\)|㈜|\(유\)|주식회사|유한회사", "", s or "")
    return re.sub(r"[\s\-_.,·ㆍ&/()\[\]'\"]", "", s).lower()


def ksic_names() -> dict[str, str]:
    return {r["Industy_code"]: r["Industy_name"] for r in csv.DictReader(open(ROOT / "scripts/data/ksic10.csv", encoding="utf-8"))}


def gu_of(text: str) -> str:
    for g in sorted(GU, key=len, reverse=True):   # '달서구' 안의 '서구'를 먼저 잡지 않게 긴 이름부터
        if g in (text or ""):
            return g
    return ""


def main() -> int:
    kn = ksic_names()
    old = {}
    if OUT.exists():
        old = {r["slug"]: r for r in csv.DictReader(open(OUT, encoding="utf-8"))}
    queue = {r["slug"]: r for r in csv.DictReader(open(ROOT / "scripts/company_report/queue.csv", encoding="utf-8")) if r["slug"]}
    qname = {norm(r["name"]): r for r in csv.DictReader(open(ROOT / "scripts/company_report/queue.csv", encoding="utf-8"))}
    dl = json.load(open(ROOT / "scripts/state/dart_corp.json", encoding="utf-8"))
    da = json.load(open(ROOT / "scripts/state/dart_audit_corp.json", encoding="utf-8"))
    listed = {}
    for cc, v in dl.items():
        if (v.get("daegu") or str(v.get("region", "")).startswith("대구")) and v.get("corp_cls") in ("Y", "K", "N"):
            listed.setdefault(norm(v.get("name", "")), (cc, v))
    audit = {}
    for cc, v in da.items():
        if str(v.get("region", "")).startswith("대구"):
            audit.setdefault(norm(v.get("name", "")), []).append((cc, v))
    comp: dict[str, list[dict]] = {}
    for f in ("scripts/data/dalseong_companies.csv", "scripts/data/extra_companies.csv"):
        for r in csv.DictReader(open(ROOT / f, encoding="utf-8")):
            comp.setdefault(norm(r["name"]), []).append(r)

    def dict_hit(name: str, gu: str) -> dict | None:
        rows = comp.get(norm(name), [])
        if gu:
            rows = [r for r in rows if r["district"] == gu] or rows
        rows = [r for r in rows if r["district"] in GU]
        if not rows:
            return None
        # 같은 회사 공장 기록이 여럿이면 종사자가 가장 큰 기록(통계의 primary 와 같은 생각)
        ids = {r["id"] for r in rows}
        names = {norm(r["name"]) for r in rows}
        if len(names) > 1:
            return None
        return max(rows, key=lambda r: int(r.get("workers") or 0)) if ids else None

    out, notes = [], Counter()
    for f in report_files():
        sl, tp = f["slug"], f["topics"]
        if old.get(sl, {}).get("fixed") == "1" and sl not in FIX:
            out.append(old[sl]); notes["손으로 고침"] += 1
            continue
        row = {c: "" for c in COLS}
        row["slug"] = sl
        is_co = "상장기업" in tp or "비상장기업" in tp
        both = "상장기업" in tp and "비상장기업" in tp
        name = company_of(f["title"])
        # 제목이 '회사 이름 + 설명'(쉼표 없이)이면 앞 낱말 1~3개로 다시 찾는다(예: 'iM금융지주 3분기 실적')
        toks = f["title"].split()
        for k in (1, 2, 3):
            c = " ".join(toks[:k])
            if any(norm(x) in idx for x in (c, ALIAS.get(c, c), QALIAS.get(c, c)) for idx in (qname, listed, audit)):
                name = c.rstrip(",·:—-")
                break
        q = queue.get(sl) or qname.get(norm(QALIAS.get(name, name)))
        gu = gu_of(" ".join(tp)) or gu_of(f["summary"][:80])
        code = basis = cc = ""
        if q and not both:
            row["market"] = "unlisted"; name = q["name"]; cc = q["corp_code"]; code = q["ksic"]; gu = q["district"] or gu
            basis = "감사보고서 순서표(DART 업종 코드)"
            a = da.get(cc)
            if a and len(str(a.get("ksic", ""))) > len(code):
                code = str(a["ksic"])
        elif is_co and not both:
            dn = ALIAS.get(name, name)
            hit = listed.get(norm(dn))
            if hit and "상장기업" in tp:
                cc, v = hit; code = str(v.get("induty_code", "")); row["market"] = "listed"; basis = "DART 기업개황(상장)"
                gu = gu or gu_of(v.get("region", ""))
            else:
                ah = audit.get(norm(dn)) or []
                if len(ah) == 1:
                    cc, v = ah[0]; code = str(v.get("ksic", "")); basis = "DART 기업개황(감사보고서 회사)"
                    gu = gu or v.get("district", "")
                row["market"] = "listed" if "상장기업" in tp else "unlisted"
        if row["market"] and not (q or cc or dict_hit(name, gu)) and " " in name:
            row["market"] = ""   # 회사 하나가 아니라 여러 회사를 모은 자료(상장기업 분기 실적·스타기업 현황 등)
        if not row["market"]:
            row["basis"] = "기업 외 자료(여러 회사·통계·정책)"
            out.append(row); notes["기업 외"] += 1
            continue
        row["company"], row["corp_code"] = name, cc
        d = dict_hit(name, gu)
        if d:
            row["cid"] = d["id"]
            gu = gu or d["district"]
            if not code and d.get("sector_code"):
                code, basis = d["sector_code"], "기업 사전 업종 코드"
        sec = kn.get(code, "") or kn.get(code[:3], "") or kn.get(code[:2], "")
        if code:
            g = classify(code, sec, "")
        else:
            g = classify("", f["summary"][:200], " ".join(tp))
            basis = "리포트 요약 낱말"
        if g == config()["unclassified"]:
            g = classify("", f["summary"][:200], " ".join(tp))
            basis += " → 요약 낱말"
        row["ksic"] = code
        row["ksic_name"] = kn.get(code[:2], "") if code else ""
        row["group"] = key_of(g) or ""
        row["district"] = gu if gu in GU else ""
        row["basis"] = basis
        if sl in FIX:
            row["group"], row["basis"], row["fixed"] = FIX[sl][0], FIX[sl][1], "1"
        out.append(row)
        notes[basis] += 1

    with open(OUT, "w", encoding="utf-8", newline="") as fo:
        w = csv.DictWriter(fo, fieldnames=COLS)
        w.writeheader()
        w.writerows(out)
    co = [r for r in out if r["market"]]
    names = {g["key"]: g["name"] for g in config()["groups"]}
    print(f"리포트 {len(out)}건 · 기업 리포트 {len(co)}건(상장 {sum(r['market']=='listed' for r in co)} · 비상장 {sum(r['market']=='unlisted' for r in co)})")
    for k, n in Counter(r["group"] for r in co).most_common():
        print(f"  {names.get(k, '(못 정함)'):<10} {n}")
    print("근거:", dict(notes))
    miss = [r for r in co if not r["group"]]
    print(f"업종을 정하지 못한 기업 리포트 {len(miss)}건", *[f"\n  {r['slug']} {r['company']}" for r in miss])
    print(f"구·군 없음 {sum(not r['district'] for r in co)}건 · 기업 사전 연결 {sum(bool(r['cid']) for r in co)}건")
    return 0


if __name__ == "__main__":
    sys.exit(main())
