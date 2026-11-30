#!/usr/bin/env python3
"""조달청 「나라장터 입찰공고정보서비스」(공공데이터포털 15129394, https://apis.data.go.kr/1230000/ad/BidPublicInfoService)로
공고명에 낱말이 든 입찰공고를 찾아 공고번호·공고명·공고기관·수요기관·추정가격·첨부(공고규격서·설계서) 주소를 로그로 찍고,
--files 면 첨부를 하나씩 file_probe.py 로 열어 형식·시트와 공종 낱말(토목·건축·조경…)이 든 줄을 찍는다. 저장소 변경 없음(확인용).

쓰는 곳: 지자체 부가세 돌려받기 — 체육시설 조성공사의 공종별 금액(토지 조성·건축·조경·주차장)을 입찰 때 공개된 설계 내역서로 확인해
토지 관련 매입세액(부가가치세법 시행령 제80조)과 무료 구역 몫을 가른다(운영자 지시 2026-11-30 '조달입찰했을텐데 조달청 자료 찾아보면 되잖아').
담당자 이름·전화(ntceInsttOfcl*·dminsttOfcl* 등)는 찍지 않는다. 키는 DATA_GO_KR_KEY — 이 API 에 활용신청이 되어 있어야 한다.

사용: DATA_GO_KR_KEY=… python3 scripts/fetch_g2b_bid.py --names 진밭골,제2구민운동장,두산레포츠 --from 2022-08-01 --to 2022-10-12 [--kinds 공사,용역,물품] [--files]
"""
import argparse, re, datetime as dt, json, os, subprocess, sys, time, urllib.error, urllib.parse, urllib.request

BASES = ["https://apis.data.go.kr/1230000/ad/BidPublicInfoService02", "https://apis.data.go.kr/1230000/ad/BidPublicInfoService"]   # 2026-11 포털 표기는 …02
BASE = None
OPV = {}
OPS = {"공사": "getBidPblancListInfoCnstwkPPSSrch", "용역": "getBidPblancListInfoServcPPSSrch", "물품": "getBidPblancListInfoThngPPSSrch"}
UA = {"User-Agent": "daitda-vat (https://vat-daitda.pages.dev)"}
SKIP = ("Ofcl", "Tel", "Email", "Nm" + "Ofcl")   # 사람 이름·전화·전자우편 칸은 찍지 않는다
SHOW = ["bidNtceNo", "bidNtceOrd", "bidNtceNm", "ntceInsttNm", "dminsttNm", "bidNtceDt", "bidMethdNm", "cntrctCnclsMthdNm", "presmptPrce", "asignBdgtAmt",
        "bsisAmt", "opengDt", "bidNtceDtlUrl", "bidNtceUrl", "stdNtceDocUrl", "cnstrtsiteRgnNm", "mainCnsttyNm", "sucsfbidMthdNm"]


def call1(base, op, params, key):
    q = {"serviceKey": key, "type": "json", **params}
    url = f"{base}/{op}?" + urllib.parse.urlencode(q, safe="%")
    for i in range(2):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                t = r.read().decode("utf-8", "replace")
            if t.lstrip().startswith("<"):
                return ("xml", t[:300].replace("\n", " "))
            j = json.loads(t); b = j.get("response", {}).get("body", {}); h = j.get("response", {}).get("header", {})
            if h.get("resultCode") not in (None, "00"):
                return ("err", str(h))
            it = b.get("items") or []
            if isinstance(it, dict): it = it.get("item") or []
            if isinstance(it, dict): it = [it]
            return ("ok", {"total": int(b.get("totalCount") or 0), "items": it})
        except urllib.error.HTTPError as e:
            return ("http", f"HTTP {e.code} " + e.read()[:300].decode("utf-8", "replace").replace("\n", " "))
        except Exception as e:
            time.sleep(3 * (i + 1)); last = str(e)
    return ("net", last)


def call(op, params, key):
    """주소(…02 유무)·오퍼레이션 이름(…02 유무)을 처음 한 번 맞춰 둔다"""
    global BASE
    tries = [(BASE, OPV[op])] if BASE and op in OPV else [(b, o) for b in BASES for o in (op, op + "02")]
    for b, o in tries:
        k, v = call1(b, o, params, key)
        if k == "ok":
            BASE = b; OPV[op] = o; return v
        print(f"[{k}] {b.rsplit('/', 1)[-1]}/{o}: {v}", flush=True)
    return None


def weeks(frm, to):
    """조회 기간은 7일까지(2026-11-10 포털 공지) — YYYY-MM 또는 YYYY-MM-DD"""
    f = dt.date.fromisoformat(frm if len(frm) > 7 else frm + "-01"); e = dt.date.fromisoformat(to) if len(to) > 7 else (dt.date.fromisoformat(to + "-01").replace(day=28) + dt.timedelta(days=4)).replace(day=1) - dt.timedelta(days=1)
    while f <= e:
        g = min(f + dt.timedelta(days=6), e)
        yield f, g
        f = g + dt.timedelta(days=1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--names", required=True)
    ap.add_argument("--from", dest="frm", required=True)
    ap.add_argument("--to", required=True)
    ap.add_argument("--kinds", default="공사,용역,물품")
    ap.add_argument("--inst", default="", help="공고기관 이름(부분) — 비우면 묻지 않고 결과만 거른다")
    ap.add_argument("--files", action="store_true")
    ap.add_argument("--save", default="", help="첨부 원본을 이 폴더에 받기(워크플로가 아티팩트로 올림, 저장소에는 넣지 않음)")
    a = ap.parse_args(); key = os.environ.get("DATA_GO_KR_KEY", "")
    if not key: print("DATA_GO_KR_KEY 없음"); sys.exit(2)
    seen = {}
    for kind in [k for k in a.kinds.split(",") if k in OPS]:
        for nm in [n for n in a.names.split(",") if n]:
            for f0, f1 in weeks(a.frm, a.to):
                p = {"inqryDiv": "1", "inqryBgnDt": f0.strftime("%Y%m%d") + "0000", "inqryEndDt": f1.strftime("%Y%m%d") + "2359", "bidNtceNm": nm, "numOfRows": "100", "pageNo": "1"}
                if a.inst: p["ntceInsttNm"] = a.inst
                r = call(OPS[kind], p, key)
                if r is None:
                    if not BASE: print("입찰공고 API 를 쓸 수 없음 — 활용신청 확인"); sys.exit(2)
                    continue
                for it in r["items"]:
                    k = (it.get("bidNtceNo"), it.get("bidNtceOrd"))
                    if k in seen: continue
                    seen[k] = (kind, it)
                time.sleep(0.4)
    print(f"== 공고 {len(seen)}건", flush=True)
    for (no, ordn), (kind, it) in sorted(seen.items(), key=lambda x: str(x[1][1].get("bidNtceDt"))):
        print(f"\n### [{kind}] {it.get('bidNtceNm')} — {no}-{ordn}", flush=True)
        for f in SHOW:
            if it.get(f) not in (None, ""): print(f"  {f}: {it.get(f)}")
        docs = []
        for i in range(1, 11):
            u = it.get(f"ntceSpecDocUrl{i}"); n = it.get(f"ntceSpecFileNm{i}")
            if u: docs.append((n, u)); print(f"  첨부{i}: {n} — {u}")
        others = sorted(k for k, v in it.items() if v not in (None, "") and not any(s in k for s in SKIP) and k not in SHOW and not k.startswith("ntceSpec"))
        print("  (그 밖의 칸)", ", ".join(others)[:600])
        if a.save:
            d = os.path.join(a.save, f"{no}-{ordn}"); os.makedirs(d, exist_ok=True)
            for n, u in docs:
                fn = re.sub(r'[\\/:*?"<>|]', "_", n or "file")
                try:
                    with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=120) as r, open(os.path.join(d, fn), "wb") as w:
                        w.write(r.read())
                    print(f"  받음: {fn}", flush=True)
                except Exception as e:
                    print(f"  받기 실패 {fn}: {e}", flush=True)
        if a.files:
            for n, u in docs:
                print(f"\n---- 첨부 열기: {n}", flush=True)
                try:
                    subprocess.run([sys.executable, "scripts/file_probe.py", u, "집계,공종,토목,건축,조경,포장,옹벽,토공,주차,부대,전기,기계,소방,통신,관급"], timeout=240)
                except Exception as e:
                    print("  열기 실패", e)


if __name__ == "__main__":
    main()
