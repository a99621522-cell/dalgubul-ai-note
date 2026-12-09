#!/usr/bin/env python3
"""팩토리온 공장등록 명단의 달마다 새로 생긴 공장·빠진 공장 수(운영자 지시 2026-12-09 '신규등록 기업 숫자 업데이트해').

import_factoryon.py 는 (공장 이름, 단지)로 id 를 이어 가고, 새 명단에 없는 기록은 지우지 않고 옛 as_of 그대로 남긴다.
그래서 '그 명단에 있는 공장' = as_of 가 그 명단 달인 행이고, 두 명단을 견주면
  새로 등록 = 이번 명단에 있고 지난 명단에 없던 공장, 빠짐 = 지난 명단에 있고 이번 명단에 없는 공장.

  python3 scripts/factoryon_changes.py --old 옛.csv --new scripts/data/dalseong_companies.csv   # 가져오기 직후(워크플로)
  python3 scripts/factoryon_changes.py --git                                                  # git 기록으로 지난 명단 모두 다시 셈

→ data/stats/factoryon_changes.json  [{month, prev_month, firms, new, gone, new_by_group, new_by_district}] (달 순서)
회사 이름은 싣지 않는다(개수만). 산업 묶음은 build_stats 와 같은 규칙(config/industry_groups.yml)으로 다시 판정.
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import subprocess
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
COMP = "scripts/data/dalseong_companies.csv"
OUT = ROOT / "data/stats/factoryon_changes.json"
sys.path.insert(0, str(ROOT / "scripts"))


def group_of():
    try:
        from industry import classify  # type: ignore
        return lambda r: classify(r.get("sector_code", ""), r.get("sector", ""), r.get("product", "")) or "미분류"
    except Exception:
        return lambda r: r.get("sector_group") or "미분류"


def current(rows: list[dict]) -> tuple[str, dict[str, dict]]:
    """명단 달(가장 많은 as_of)과 그 달 명단에 있는 행(id → 행)."""
    c = Counter(r.get("as_of", "") for r in rows if r.get("as_of"))
    if not c:
        return "", {}
    m = c.most_common(1)[0][0]
    return m, {r["id"]: r for r in rows if r.get("as_of") == m}


def compare(old_rows: list[dict], new_rows: list[dict]) -> dict | None:
    pm, old = current(old_rows)
    m, new = current(new_rows)
    if not m or not pm or m == pm:
        return None
    g = group_of()
    added = [new[i] for i in new.keys() - old.keys()]
    return {
        "month": m, "prev_month": pm, "firms": len(new),
        "new": len(added), "gone": len(old.keys() - new.keys()),
        "new_by_group": dict(Counter(g(r) for r in added).most_common()),
        "new_by_district": dict(Counter(r.get("district") or "기타" for r in added).most_common()),
    }


def read(text: str) -> list[dict]:
    return list(csv.DictReader(io.StringIO(text)))


def save(recs: list[dict]) -> None:
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else []
    by = {r["month"]: r for r in old}
    for r in recs:
        by[r["month"]] = r
    out = [by[k] for k in sorted(by)]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for r in out:
        print(f"{r['prev_month']} → {r['month']}: 명단 {r['firms']:,}곳, 새로 {r['new']}곳, 빠짐 {r['gone']}곳")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--old")
    ap.add_argument("--new", default=str(ROOT / COMP))
    ap.add_argument("--git", action="store_true", help="git 기록의 명단 판을 차례로 견줌(얕은 복제면 가능한 만큼)")
    a = ap.parse_args()
    if a.git:
        hs = subprocess.run(["git", "log", "--format=%H", "--", COMP], cwd=ROOT, capture_output=True, text=True).stdout.split()
        vers = []
        for h in reversed(hs):
            t = subprocess.run(["git", "show", f"{h}:{COMP}"], cwd=ROOT, capture_output=True, text=True).stdout
            rows = read(t)
            m, _ = current(rows)
            if m and (not vers or vers[-1][0] != m):
                vers.append((m, rows))
            elif m and vers:
                vers[-1] = (m, rows)  # 같은 달 명단을 나중에 고친 판이면 늦은 판
        recs = [x for x in (compare(vers[i - 1][1], vers[i][1]) for i in range(1, len(vers))) if x]
        save(recs)
        return 0
    if not a.old:
        ap.error("--old 또는 --git")
    r = compare(read(Path(a.old).read_text(encoding="utf-8")), read(Path(a.new).read_text(encoding="utf-8")))
    if r:
        save([r])
    else:
        print("명단 달이 같거나 읽을 수 없음 — 기록하지 않음")
    return 0


if __name__ == "__main__":
    sys.exit(main())
