#!/usr/bin/env python3
"""브이월드(국토교통부 공간정보 오픈플랫폼) 토지이용계획속성조회로 필지의 용도지역·용도지구·도시계획시설(공원·체육시설 등)을 로그로 찍는다.
저장소 변경 없음(확인용).

쓰는 곳: 지자체 부가세 돌려받기 — 체육공원·운동장이 도시계획시설 '공원'(도시공원 안 운동시설 → 체육공원 운영업 면세,
재경부 부가가치세제과-306)인지 '체육시설'(독립 체육시설 → 기타 스포츠시설 운영업 과세)인지 가른다(운영자 지시 2026-12-01).
키는 VWORLD_KEY(브이월드 인증키, GitHub Secrets). 사람 이름·소유자 정보는 묻지 않는다(토지이용계획만).

사용: VWORLD_KEY=… python3 scripts/fetch_landuse.py --targets '다사체육공원=다사체육공원 달성군;종합스포츠파크=대구광역시 달성군 현풍읍 성하리 228-32'
  검색어가 '…리|동 번지' 꼴이면 지번 주소 검색, 아니면 장소 이름 검색(첫 결과의 지번 주소로 다시 찾음).
"""
import argparse, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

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
        except urllib.error.HTTPError as e:
            body = e.read()[:400].decode("utf-8", "replace").replace("\n", " ")
            return {"_error": f"HTTP {e.code} {body}"}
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


if __name__ == "__main__" and not os.environ.get("LANDUSE_ALT") and not os.environ.get("PARK_STD"):
    main()


# ── 다른 길(2026-12-01 — 브이월드가 해외 IP 를 막아 502): 공공데이터포털 게이트웨이의 국토교통부 NSDI API, 토지이음 열람 화면 ──
ALT = [
    ("토지이용계획(공공데이터포털)", "https://apis.data.go.kr/1611000/nsdi/LandUseService/attr/getLandUseAttr", "DATA_GO_KR_KEY"),
    ("토지특성(공공데이터포털)", "https://apis.data.go.kr/1611000/nsdi/LandCharacteristicsService/attr/getLandCharacteristics", "DATA_GO_KR_KEY"),
    ("토지임야(공공데이터포털)", "https://apis.data.go.kr/1611000/nsdi/eios/LadfrlService/attr/getLadfrlAttr", "DATA_GO_KR_KEY"),
]


def alt(pnus: str):
    for item in [x for x in pnus.split(";") if x.strip()]:
        name, _, pnu = item.partition("="); pnu = pnu.strip()
        print(f"\n## {name} PNU {pnu}", flush=True)
        for lab, url, env in ALT:
            k = urllib.parse.unquote(os.environ.get(env, ""))
            if not k: print(f"  {lab}: 키 없음"); continue
            p = {"serviceKey": k, "pnu": pnu, "format": "json", "numOfRows": "100", "pageNo": "1"}
            if "LandCharacteristics" in url: p["stdrYear"] = "2025"
            j = get1(url, p)
            print(f"  [{lab}] {json.dumps(j, ensure_ascii=False)[:900]}", flush=True)
        for u in (f"https://www.eum.go.kr/web/ar/lu/luLandDet.jsp?selGbn=umd&isNoScr=script&mode=search&pnu={pnu}",
                  f"https://www.eum.go.kr/web/ar/lu/luLandDetUseGYAjax.jsp?pnu={pnu}"):
            try:
                with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=40) as r:
                    t = r.read().decode("utf-8", "replace")
                txt = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", t))
                hit = [m.group(0) for m in re.finditer(r".{0,40}(공원|체육시설|체육공원|도시계획시설|용도지역|지목).{0,60}", txt)][:12]
                print(f"  [토지이음 {u.split('/')[-1][:24]}] {len(t)}자 · " + " ‖ ".join(hit), flush=True)
            except Exception as e:
                print(f"  [토지이음] {e}", flush=True)


if __name__ == "__main__" and os.environ.get("LANDUSE_ALT"):
    alt(os.environ["LANDUSE_ALT"])


# ── 전국도시공원정보표준데이터(공공데이터포털 표준데이터 API) — 도시공원으로 지정된 공원만 실린다(2026-12-01) ──
def park_std(words: str):
    k = urllib.parse.unquote(os.environ.get("DATA_GO_KR_KEY", ""))   # 포털 '인코딩된 키'(%3D…)를 urlencode 가 한 번 더 바꾸지 않게 되돌림
    ws = [w for w in words.split(",") if w]
    for url in ("https://api.data.go.kr/openapi/tn_pubr_public_cty_park_info_api", "http://api.data.go.kr/openapi/tn_pubr_public_cty_park_info_api",
                "https://apis.data.go.kr/openapi/tn_pubr_public_cty_park_info_api"):
        rows, page, total = [], 1, None
        while True:
            j = get1(url, {"serviceKey": k, "pageNo": str(page), "numOfRows": "1000", "type": "json"})
            body = ((j.get("response") or {}).get("body") or {}) if isinstance(j, dict) else {}
            if not body:
                print(f"  [{url.split('//')[0]}] 응답: {json.dumps(j, ensure_ascii=False)[:500]}", flush=True); break
            it = body.get("items") or []
            if isinstance(it, dict): it = it.get("item") or []
            rows += it; total = int(body.get("totalCount") or 0)
            if page * 1000 >= total or not it: break
            page += 1; time.sleep(0.3)
        if not rows: continue
        dg = [r for r in rows if "대구" in (r.get("lnmadr") or r.get("rdnmadr") or r.get("institutionNm") or "")]
        print(f"전체 {total}곳 · 대구 {len(dg)}곳", flush=True)
        keys = ["parkNm", "parkSe", "lnmadr", "rdnmadr", "parkAr", "appnNtfcDate", "institutionNm", "referenceDate"]
        for r in dg:
            nm = r.get("parkNm") or ""
            if (r.get("parkSe") or "").startswith("체육") or any(w in nm or w in (r.get("lnmadr") or "") for w in ws):
                print("  ", " | ".join(f"{x}={r.get(x)}" for x in keys if r.get(x)), flush=True)
        print("  (대구 공원구분 분포)", dict(__import__("collections").Counter(r.get("parkSe") for r in dg)), flush=True)
        return
    print("표준데이터 API 를 쓸 수 없음")


if __name__ == "__main__" and os.environ.get("PARK_STD"):
    park_std(os.environ["PARK_STD"])
