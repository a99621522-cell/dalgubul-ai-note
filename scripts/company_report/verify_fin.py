"""게시된 비상장 기업 리포트(HWPX)의 첫 실적 표 숫자를 DART 재무 항목(data/dart/fin_items.csv)과 대조한다.

운영자 지시 2026-12-11 '순서대로 해'(다음 할 일 1번: 리포트 숫자 원문 대조).
- 대상: scripts/company_report/queue.csv 의 status=site 회사(slug 가 비면 reportFiles.ts 제목 앞머리로 찾음)
- 리포트 표: '구분 | 2023년 | 2024년 | 2025년' 머리의 첫 표, 값은 억 원(소수 한 자리, '−' 음수, '—' 빈칸)
- 비교 항목: 매출액(영업수익)·영업이익·당기순이익·자산총계·부채총계·자본총계
- 같다고 보는 범위: |차이| ≤ 0.15억 원 또는 1% 이내
- 결과: data/dart/report_fin_check.csv(어긋난 칸만) + 요약 출력. 리포트를 고치지는 않는다.

  python3 scripts/company_report/verify_fin.py [--all]   # --all 이면 맞는 칸도 csv 에
"""
import csv
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ITEMS = {"매출액": "매출액", "영업수익": "매출액", "매출": "매출액", "영업이익": "영업이익", "영업손익": "영업이익",
         "당기순이익": "당기순이익", "당기순손익": "당기순이익", "자산총계": "자산총계", "부채총계": "부채총계", "자본총계": "자본총계"}


def tables(xml: str):
    for t in re.findall(r"<hp:tbl\b.*?</hp:tbl>", xml, re.S):
        rows = []
        for r in re.findall(r"<hp:tr\b.*?</hp:tr>", t, re.S):
            rows.append(["".join(re.findall(r"<hp:t>([^<]*)</hp:t>", c)).strip()
                         for c in re.findall(r"<hp:tc\b.*?</hp:tc>", r, re.S)])
        yield rows


def num(s: str):
    s = s.replace("−", "-").replace("△", "-").replace(",", "").strip()
    m = re.fullmatch(r"\(?(-?\d+(?:\.\d+)?)\)?", s)
    if not m:
        return None
    v = float(m.group(1))
    return -abs(v) if s.startswith("(") else v


def first_fin_table(path: Path):
    try:
        z = zipfile.ZipFile(path)
    except Exception:
        return None
    xml = "".join(z.read(n).decode("utf-8", "ignore") for n in sorted(z.namelist()) if re.match(r"Contents/section\d+\.xml", n))
    for rows in tables(xml):
        if not rows or not rows[0] or rows[0][0].replace(" ", "") != "구분":
            continue
        years = [re.match(r"(20\d\d)", c) for c in rows[0][1:]]
        if not any(years):
            continue
        hdr = rows[0][1:]
        out = {}
        for r in rows[1:]:
            key = re.sub(r"\s|\(.*?\)", "", r[0]) if r else ""
            item = ITEMS.get(key)
            if not item or item in {k for (k, _) in out}:
                continue
            for h, c in zip(hdr, r[1:]):
                y = re.match(r"(20\d\d)", h)
                v = num(c)
                if y and v is not None:
                    out[(item, y.group(1))] = (v, h)
        if out:
            return out
    return None


def main(argv):
    allrows = "--all" in argv
    fin = {}
    for r in csv.DictReader(open(ROOT / "data/dart/fin_items.csv", encoding="utf-8")):
        try:
            fin[(r["corp_code"], r["fy"], r["item"])] = float(r["value"]) / 1e8
        except ValueError:
            pass
    rf = (ROOT / "src/lib/reportFiles.ts").read_text(encoding="utf-8")
    title_slug = re.findall(r"slug:\s*'([^']+)'[\s\S]{0,400}?title:\s*'([^']+)'", rf) + \
        [(s, t) for t, s in re.findall(r"title:\s*'([^']+)'[\s\S]{0,400}?slug:\s*'([^']+)'", rf)]
    q = [r for r in csv.DictReader(open(ROOT / "scripts/company_report/queue.csv", encoding="utf-8")) if r["status"] == "site"]
    res, stat = [], {"회사": 0, "표 못 찾음": 0, "칸": 0, "같음": 0, "다름": 0, "DART 없음": 0}
    for r in q:
        slug = r["slug"]
        if not slug:
            cand = [s for s, t in title_slug if t.split(",")[0].strip().replace("(주)", "") == r["name"]]
            slug = cand[0] if cand else ""
        p = ROOT / "public/hwpx" / f"{slug}.hwpx"
        if not slug or not p.exists():
            p = next((ROOT / "public/hwpx").glob(f"{slug}*.hwpx"), None) if slug else None
        stat["회사"] += 1
        t = first_fin_table(p) if p else None
        if not t:
            stat["표 못 찾음"] += 1
            res.append({"corp_code": r["corp_code"], "name": r["name"], "slug": slug, "item": "", "fy": "", "report": "", "dart": "", "diff": "", "note": "실적 표 못 찾음"})
            continue
        for (item, y), (v, h) in sorted(t.items()):
            stat["칸"] += 1
            d = fin.get((r["corp_code"], y, item))
            if d is None:
                stat["DART 없음"] += 1
                continue
            same = abs(v - d) <= 0.15 or (d and abs(v - d) / abs(d) <= 0.01)
            note = ""
            if not same:
                if abs(v + d) <= 0.15 or (d and abs(v + d) / abs(d) <= 0.01):
                    note = "부호 반대"
                elif d and 9.5 <= abs(v / d) <= 10.5 or d and 0.095 <= abs(v / d) <= 0.105:
                    note = "단위 10배"
                elif "연결" in h or "미감사" in h or "감사" in h:
                    note = "머리: " + h
            stat["같음" if same else "다름"] += 1
            if not same or allrows:
                res.append({"corp_code": r["corp_code"], "name": r["name"], "slug": slug, "item": item, "fy": y,
                            "report": v, "dart": round(d, 1), "diff": round(v - d, 1), "note": note})
    out = ROOT / "data/dart/report_fin_check.csv"
    with open(out, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["corp_code", "name", "slug", "item", "fy", "report", "dart", "diff", "note"])
        w.writeheader()
        w.writerows(res)
    print(stat)
    print("어긋난 회사", len({x["corp_code"] for x in res if x["item"]}), "→", out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
