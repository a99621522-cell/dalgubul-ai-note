#!/usr/bin/env python3
"""브이월드(국토교통부 공간정보 오픈플랫폼) 토지이용계획속성조회로 필지의 용도지역·용도지구·도시계획시설(공원·체육시설 등)을 로그로 찍는다.
저장소 변경 없음(확인용).

쓰는 곳: 지자체 부가세 돌려받기 — 체육공원·운동장이 도시계획시설 '공원'(도시공원 안 운동시설 → 체육공원 운영업 면세,
재경부 부가가치세제과-306)인지 '체육시설'(독립 체육시설 → 기타 스포츠시설 운영업 과세)인지 가른다(운영자 지시 2026-12-01).
키는 VWORLD_KEY(브이월드 인증키, GitHub Secrets). 사람 이름·소유자 정보는 묻지 않는다(토지이용계획만).

사용: VWORLD_KEY=… python3 scripts/fetch_landuse.py --targets '다사체육공원=다사체육공원 달성군;종합스포츠파크=대구광역시 달성군 현풍읍 성하리 228-32'
  검색어가 '…리|동 번지' 꼴이면 지번 주소 검색, 아니면 장소 이름 검색(첫 결과의 지번 주소로 다시 찾음).
"""
import argparse, json, os, re, sys, time, urllib.parse, urllib.request

UA = {"User-Agent": "daitda-vat (https://vat-daitda.pages.dev)"}
DOMAIN = os.environ.get("VWORLD_DOMAIN", "https://vat-dalseong.pages.dev")


def get(url: str, params: dict):
    """https → http, domain 붙임 → 뺌 순서로 — 브이월드가 해외 IP·도메인 검사로 502 를 돌려줄 때가 있다"""
    for u, pr in ((url, params), (url.replace("https://", "http://"), params), (url.replace("https://", "http://"), {k: v for k, v in params.items() if k != "domain"})):
        j = get1(u, pr)
        if "_error" not in j: return j
        print(f"    ({u.split('/')[2]}{' domain 없이' if 'domain' not in pr else ''}: {j['_error']})", flush=True)
    return j


def get1(url: str, params: dict):
    q = urllib.parse.urlencode(params)
    last = ""
    for i in range(2):
        try:
            with urllib.request.urlopen(urllib.request.Request(f"{url}?{q}", headers=UA), timeout=40) as r:
                t = r.read().decode("utf-8", "replace")
            try:
                return json.loads(t)
            except Exception:
                return {"_text": t[:400]}
        except Exception as e:
            last = str(e); time.sleep(3 * (i + 1))
    return {"_error": last}


def search(key: str, query: str, typ: str, category: str = ""):
    p = {"service": "search", "request": "search", "version": "2.0", "size": "5", "page": "1", "query": query, "type": typ, "format": "json", "errorformat": "json", "key": key, "domain": DOMAIN}
    if category: p["category"] = category
    j = get("https://api.vworld.kr/req/search", p)
    res = (j.get("response") or {}) if isinstance(j, dict) else {}
    if res.get("status") != "OK":
        return [], json.dumps(j, ensure_ascii=False)[:300]
    return ((res.get("result") or {}).get("items") or []), ""


def pnu_by_point(key: str, x: str, y: str):
    """좌표가 놓인 필지(연속지적도)의 PNU"""
    p = {"service": "data", "request": "GetFeature", "data": "LP_PA_CBND_BUBUN", "geomFilter": f"POINT({x} {y})", "format": "json", "errorformat": "json", "size": "5", "key": key, "domain": DOMAIN}
    j = get("https://api.vworld.kr/req/data", p)
    try:
        fs = j["response"]["result"]["featureCollection"]["features"]
        return [(f["properties"].get("pnu"), f["properties"].get("addr") or f["properties"].get("jibun")) for f in fs]
    except Exception:
        return []


def land_use(key: str, pnu: str):
    p = {"key": key, "pnu": pnu, "format": "json", "numOfRows": "200", "pageNo": "1", "domain": DOMAIN}
    j = get("https://api.vworld.kr/ned/data/getLandUseAttr", p)
    lu = j.get("landUses") if isinstance(j, dict) else None
    if not lu:
        return None, json.dumps(j, ensure_ascii=False)[:400]
    rows = lu.get("field") or []
    if isinstance(rows, dict): rows = [rows]
    return rows, ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--targets", required=True, help="'이름=검색어;…'")
    a = ap.parse_args(); key = os.environ.get("VWORLD_KEY", "")
    if not key: print("VWORLD_KEY 없음"); sys.exit(2)
    for t in [x.strip() for x in a.targets.split(";") if x.strip()]:
        name, _, q = t.partition("="); q = q or name
        print(f"\n## {name} — 검색 '{q}'", flush=True)
        cands = []   # (pnu, 주소)
        if re.search(r"(리|동|가)\s*산?\d+(-\d+)?$", q):
            items, err = search(key, q, "address", "parcel")
            if err: print("  주소 검색 오류:", err)
            for it in items:
                ad = (it.get("address") or {}); pt = it.get("point") or {}
                pnu = it.get("id") if re.fullmatch(r"\d{19}", str(it.get("id") or "")) else ""
                if not pnu and pt: pnu = (pnu_by_point(key, pt.get("x"), pt.get("y")) or [("", "")])[0][0]
                cands.append((pnu, ad.get("parcel") or ad.get("road") or ""))
        else:
            items, err = search(key, q, "place")
            if err: print("  장소 검색 오류:", err)
            for it in items[:3]:
                ad = (it.get("address") or {}); pt = it.get("point") or {}
                print(f"  장소: {it.get('title')} | {ad.get('parcel') or ''} | {ad.get('road') or ''} | {it.get('category') or ''}")
                for pnu, adr in pnu_by_point(key, pt.get("x"), pt.get("y"))[:1]:
                    cands.append((pnu, adr or ad.get("parcel") or ""))
        seen = set()
        for pnu, adr in cands:
            if not pnu or pnu in seen: continue
            seen.add(pnu)
            rows, err = land_use(key, pnu)
            print(f"  ▶ PNU {pnu} {adr}")
            if rows is None: print("    토지이용계획 오류:", err); continue
            for r in rows:
                nm = r.get("prposAreaDstrcCodeNm") or r.get("prposAreaDstrcNm") or ""
                print(f"    - {nm} | {r.get('cnflcAtNm') or r.get('cnflcAt') or ''} | {r.get('ldCodeNm') or ''} {r.get('mnnmSlno') or ''} | 등록 {r.get('registDt') or r.get('lastUpdtDt') or ''}")
            if not rows: print("    (용도지역·지구 없음)")
            time.sleep(0.5)
        if not seen: print("  필지를 못 찾음")


if __name__ == "__main__":
    main()
