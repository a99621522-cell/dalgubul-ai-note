#!/usr/bin/env python3
"""국토교통부 건축물대장(건축HUB, 공공데이터포털 15134735 — https://apis.data.go.kr/1613000/BldRgstHubService)에서
시설의 표제부(주용도·기타용도·대지·건축·연면적·사용승인일)와 층별개요(층마다 용도·면적)를 찾아 로그로 찍는다. 저장소 변경 없음(확인용).

쓰는 곳: 지자체 부가세 돌려받기 — 체육시설이 관람석을 갖춘 경기장(건축물 용도 '관람장')인지, 유료 공간·무료 공간 면적이 얼마인지
(운영자 지시 2026-11-30 '건축물대장도 찾아봐'). 소유자·관리자 이름은 표제부·층별개요에 없고, 있어도 찍지 않는다.

찾는 법: 시군구코드 + 법정동 이름 → (법정동코드를 모르면 101~150 을 차례로 물어 첫 건물의 지번주소로 동 이름을 알아냄) →
그 동의 표제부를 넘겨 가며 도로명주소(newPlatPlc)·지번·건물명에 낱말이 든 건물만.
사용: DATA_GO_KR_KEY=… python3 scripts/fetch_bld_register.py --sgg 27260 --targets '범어동|동대구로50길 121;매호동|233-1;…'
--save DIR: 대상을 '법정동|도로명주소·건물명·지번("범어동 238-3번지")|파일이름' 으로 주면 그 도로명주소(정확히 같은 번지)나 건물명의 표제부·층별개요를 DIR/파일이름.txt 로 저장한다 —
  경정청구 근거자료(07_근거자료 → 04_시설_증빙)에 넣는 공개 자료(운영자 2026-12-04 '준공서류 건축물 대장 등 증빙자료도 붙여'). 소유자 정보는 API 에 없다.
--permit: 건축인허가정보(건축HUB, https://apis.data.go.kr/1613000/ArchPmsHubService, 운영자 활용신청 2026-12-01)에서도 찾는다 —
  아직 사용승인 전이라 건축물대장이 없는 건물(공영차고지 관리동·짓는 중인 복합시설)의 허가 때 용도·연면적과 동별·층별 개요.
"""
import argparse, json, os, sys, time, urllib.error, urllib.parse, urllib.request

BASES = ["https://apis.data.go.kr/1613000/BldRgstHubService", "https://apis.data.go.kr/1613000/BldRgstService_v2"]
UA = {"User-Agent": "daitda-vat (https://vat-daitda.pages.dev)"}
TITLE = ["platPlc", "newPlatPlc", "bldNm", "dongNm", "mainPurpsCdNm", "etcPurps", "platArea", "archArea", "totArea", "vlRatEstmTotArea", "grndFlrCnt", "ugrndFlrCnt",
         "strctCdNm", "useAprDay", "pmsDay", "stcnsDay", "mainAtchGbCdNm", "regstrKindCdNm", "mgmBldrgstPk"]
FLR = ["flrGbCdNm", "flrNo", "flrNoNm", "mainPurpsCdNm", "etcPurps", "area", "mainAtchGbCdNm", "dongNm"]
BASE = None
RETRY = 3
FAILS: list = []   # 끝내 못 받은 쪽(저장 모드에서 놓친 건물이 있을 수 있음을 알림)
PMS = "https://apis.data.go.kr/1613000/ArchPmsHubService"
PTITLE = ["platPlc", "newPlatPlc", "bldNm", "archGbCdNm", "mainPurpsCdNm", "etcPurps", "platArea", "archArea", "totArea", "grndFlrCnt", "ugrndFlrCnt",
          "archPmsDay", "stcnsSchedDay", "realStcnsDay", "useAprDay", "mgmPmsrgstPk"]


def pcall(op, params, key):
    """건축인허가정보 — 응답 꼴은 건축물대장과 같다"""
    q = {"serviceKey": key, "_type": "json", "type": "json", **params}
    url = f"{PMS}/{op}?" + urllib.parse.urlencode(q, safe="%")
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                t = r.read().decode("utf-8", "replace")
            if t.lstrip().startswith("<"):
                print("[인허가 XML 응답]", t[:300].replace("\n", " "), flush=True); return None
            j = json.loads(t); h = j.get("response", {}).get("header", {}); b = j.get("response", {}).get("body", {})
            if h.get("resultCode") not in (None, "00"):
                print("[인허가 오류]", h, flush=True); return None
            it = b.get("items") or []
            if isinstance(it, dict): it = it.get("item") or []
            if isinstance(it, dict): it = [it]
            return int(b.get("totalCount") or 0), it
        except urllib.error.HTTPError as e:
            print(f"[인허가 HTTP {e.code}] {op}", e.read()[:200].decode("utf-8", "replace"), flush=True); return None
        except Exception as e:
            print(f"[인허가 재시도 {i+1}] {e}", flush=True); time.sleep(2 * (i + 1))
    return None


def call(op, params, key):
    global BASE
    for base in ([BASE] if BASE else BASES):
        q = {"serviceKey": key, "_type": "json", "type": "json", **params}
        url = f"{base}/{op}?" + urllib.parse.urlencode(q, safe="%")
        for i in range(RETRY):
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                    t = r.read().decode("utf-8", "replace")
                if t.lstrip().startswith("<"):
                    if "Unavailable" in t or "LIMITED" in t: raise ValueError("서비스 일시 불가")
                    print(f"[XML 응답 {base.rsplit('/',1)[-1]}]", t[:300].replace("\n", " "), flush=True); break
                j = json.loads(t); h = j.get("response", {}).get("header", {}); b = j.get("response", {}).get("body", {})
                if h.get("resultCode") not in (None, "00"):
                    print("[오류]", h, flush=True); break
                it = b.get("items") or []
                if isinstance(it, dict): it = it.get("item") or []
                if isinstance(it, dict): it = [it]
                BASE = base
                return int(b.get("totalCount") or 0), it
            except Exception as e:
                print(f"[재시도 {i+1}] {e}", flush=True); time.sleep(min(30, 3 * (i + 1)))
    FAILS.append(params.get("pageNo", "?")); return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sgg", default="27260")
    ap.add_argument("--targets", required=True, help="'법정동|낱말,낱말;…' — 낱말은 도로명주소·지번·건물명 가운데 하나에 들면 됨. 법정동 자리에 '*' 면 찾은 모든 동·리에서")
    ap.add_argument("--permit", action="store_true", help="건축인허가정보에서도 찾기(사용승인 전 건물)")
    ap.add_argument("--save", default="", help="저장 폴더(대상 셋째 칸 = 파일 이름)")
    ap.add_argument("--emd", default="", help="군 지역 읍면 앞 세 자리(쉼표, 예 250,253,256) — 주면 리 코드(읍면×100+21~60)를 차례로 물어 리 이름을 찾음")
    a = ap.parse_args(); key = os.environ.get("DATA_GO_KR_KEY", "")
    if not key: print("DATA_GO_KR_KEY 없음"); sys.exit(2)
    global RETRY
    if a.save: RETRY = 8
    want = {}; saves = []; saves_done = []   # (법정동, 도로명주소, 파일이름)
    for t in a.targets.split(";"):
        if "|" not in t: continue
        if a.save and t.count("|") == 2:
            d, w, nm = (x.strip() for x in t.split("|")); saves.append((d, w, nm)); want.setdefault(d, []).append(w); continue
        d, w = t.split("|", 1); want.setdefault(d.strip(), []).extend(x.strip() for x in w.split(",") if x.strip())
    codes = {}
    cand = [f"{e}{r:02d}" for e in a.emd.split(",") if e.strip() for r in range(21, 61)] if a.emd else [f"{c}00" for c in range(101, 151)]
    for i, bj in enumerate(cand):
        r = call("getBrTitleInfo", {"sigunguCd": a.sgg, "bjdongCd": bj, "numOfRows": "1", "pageNo": "1"}, key)
        if r is None:
            if i == 0: print("건축물대장 API 를 쓸 수 없음 — 활용신청 확인"); sys.exit(2)
            continue
        n, it = r
        if not it: continue
        nm = (it[0].get("platPlc") or "").split()
        dong = next((x for x in reversed(nm) if x.endswith(("동", "가", "리")) and not x[0].isdigit()), "?")
        if a.emd: dong = next((x for x in nm if x.endswith(("읍", "면"))), "") + " " + dong
        codes[dong.strip()] = (bj, n); print(f"법정동 {bj} = {dong.strip()} ({n}동)", flush=True)
        time.sleep(0.2)
    jobs = []
    for dong, words in want.items():
        if dong == "*": jobs += [(d, words) for d in codes]
        elif dong in codes: jobs.append((dong, words))
        else:
            m = [d for d in codes if d.endswith(dong) or d.startswith(dong)]   # 군 지역은 '현풍'처럼 읍면 앞글자로 그 읍면의 모든 리
            if m: jobs += [(d, words) for d in m]
            else: print(f"\n## {dong}: 법정동코드를 못 찾음")
    saved = {}
    # 지번('238-3번지'·'산7-25번지')으로 준 대상은 쪽을 넘기지 않고 그 번지를 바로 묻는다 — 503 으로 쪽을 놓쳐도 빠지지 않게
    import re as _re
    for d, w, nm in list(saves):
        m = _re.search(r"(산)?(\d+)(?:-(\d+))?번지$", w)
        if not m: continue
        ds = [x for x in codes if x == d or x.endswith(d) or x.startswith(d) or x.endswith(w.split()[0])]
        for dong in ds:
            bj = codes[dong][0]; q = {"sigunguCd": a.sgg, "bjdongCd": bj, "platGbCd": "1" if m.group(1) else "0", "bun": f"{int(m.group(2)):04d}", "ji": f"{int(m.group(3) or 0):04d}", "numOfRows": "100", "pageNo": "1"}
            r = call("getBrTitleInfo", q, key)
            if not r: print(f"[지번 조회 응답 없음] {nm}: {dong} {w}", flush=True); continue
            print(f"[지번 조회] {nm}: {dong} {w} → {len(r[1])}건 " + " | ".join(f"{x.get('platPlc')} {x.get('bldNm') or ''} {x.get('mainPurpsCdNm') or ''}" for x in r[1][:8]), flush=True)
            num = w.split()[-1].replace("번지", "")
            for it in r[1]:
                pp = str(it.get("platPlc") or "").replace("번지", "").strip()
                if not (pp.endswith(" " + num) or pp.endswith(" " + w.replace("번지", "").strip())): continue
                fr = call("getBrFlrOulnInfo", q, key); fl = [f for f in (fr[1] if fr else []) if not (it.get("dongNm") and f.get("dongNm") and f.get("dongNm") != it.get("dongNm"))]
                saved.setdefault(nm, []).append((it, fl)); print(f"[지번으로 찾음] {nm}: {it.get('platPlc')} {it.get('bldNm') or ''} {it.get('dongNm') or ''}", flush=True)
        if nm in saved:
            saves.remove((d, w, nm)); saves_done.append((d, w, nm))
            for ws in want.values():
                while w in ws: ws.remove(w)
    for dong, words in jobs:
        if not words and not a.permit: continue
        bj, n = codes[dong]; print(f"\n## {dong}({bj}) 표제부 {n}건에서 {words}", flush=True)
        hits = []
        for p in range(1, n // 100 + 2):
            r = call("getBrTitleInfo", {"sigunguCd": a.sgg, "bjdongCd": bj, "numOfRows": "100", "pageNo": str(p)}, key)
            if not r: continue
            for it in r[1]:
                s = " ".join(str(it.get(k) or "") for k in ("newPlatPlc", "platPlc", "bldNm"))
                if any(w in s for w in words): hits.append(it)
            time.sleep(0.2)
        for it in hits:
            print("\n### 표제부"); [print(f"  {k}: {it.get(k)}") for k in TITLE if it.get(k) not in (None, "")]
            q = {"sigunguCd": a.sgg, "bjdongCd": bj, "platGbCd": it.get("platGbCd") or "0", "bun": it.get("bun") or "", "ji": it.get("ji") or "", "numOfRows": "200", "pageNo": "1"}
            r = call("getBrFlrOulnInfo", q, key); fl = []
            if r:
                print(f"  -- 층별개요 {r[0]}줄")
                for f in r[1]:
                    if it.get("dongNm") and f.get("dongNm") and f.get("dongNm") != it.get("dongNm"): continue
                    print("   ", " | ".join(str(f.get(k) or "") for k in FLR)); fl.append(f)
            for d, w, nm in saves:
                if d == dong or dong.endswith(d) or dong.startswith(d):
                    np_ = str(it.get("newPlatPlc") or "")
                    if f" {w} (" in np_ or np_.endswith(f" {w}") or w in str(it.get("bldNm") or "") or str(it.get("platPlc") or "").endswith(" " + w): saved.setdefault(nm, []).append((it, fl))   # 도로명주소가 없는 건물은 건물명으로
        if not hits: print("  찾는 낱말이 든 건물 없음")
        if not a.permit: continue
        r = pcall("getApBasisOulnInfo", {"sigunguCd": a.sgg, "bjdongCd": bj, "numOfRows": "1", "pageNo": "1"}, key)
        if r is None: print("  (건축인허가정보를 쓸 수 없음 — 활용신청 확인)"); continue
        pn = r[0]; print(f"  -- 건축인허가 {pn}건에서 찾기", flush=True); phits = []
        for p in range(1, pn // 100 + 2):
            r = pcall("getApBasisOulnInfo", {"sigunguCd": a.sgg, "bjdongCd": bj, "numOfRows": "100", "pageNo": str(p)}, key)
            if not r: continue
            for it in r[1]:
                s2 = " ".join(str(it.get(k) or "") for k in ("newPlatPlc", "platPlc", "bldNm"))
                if any(w in s2 for w in words): phits.append(it)
            time.sleep(0.2)
        for it in phits:
            print("\n### 건축인허가 기본개요"); [print(f"  {k}: {it.get(k)}") for k in PTITLE if it.get(k) not in (None, "")]
            q = {"sigunguCd": a.sgg, "bjdongCd": bj, "platGbCd": it.get("platGbCd") or "0", "bun": it.get("bun") or "", "ji": it.get("ji") or "", "numOfRows": "200", "pageNo": "1"}
            for op, lab in (("getApDongOulnInfo", "동별개요"), ("getApFlrOulnInfo", "층별개요")):
                r = pcall(op, q, key)
                if not r: continue
                print(f"  -- {lab} {r[0]}줄")
                for f in r[1]:
                    if it.get("mgmPmsrgstPk") and f.get("mgmPmsrgstPk") and f.get("mgmPmsrgstPk") != it.get("mgmPmsrgstPk"): continue
                    print("   ", " | ".join(f"{k}={f.get(k)}" for k in ("dongNm", "flrGbCdNm", "flrNoNm", "mainPurpsCdNm", "etcPurps", "area", "archArea", "totArea") if f.get(k) not in (None, "")))
        if not phits: print("  건축인허가에도 찾는 낱말이 든 건물 없음")
    if a.save:
        write_saves(a, saves + saves_done, saved)
        if FAILS: print(f"[주의] 끝내 받지 못한 요청 {len(FAILS)}개 — 놓친 건물이 있을 수 있음(다시 실행)")


LAB = {"platPlc": "대지위치(지번)", "newPlatPlc": "도로명주소", "bldNm": "건물명", "dongNm": "동 이름", "mainPurpsCdNm": "주용도", "etcPurps": "기타용도", "platArea": "대지면적(㎡)",
       "archArea": "건축면적(㎡)", "totArea": "연면적(㎡)", "vlRatEstmTotArea": "용적률산정 연면적(㎡)", "grndFlrCnt": "지상 층수", "ugrndFlrCnt": "지하 층수", "strctCdNm": "구조",
       "useAprDay": "사용승인일", "pmsDay": "허가일", "stcnsDay": "착공일", "mainAtchGbCdNm": "주/부속", "regstrKindCdNm": "대장 종류"}


def write_saves(a, saves, saved):
    os.makedirs(a.save, exist_ok=True); today = time.strftime("%Y-%m-%d")
    for d, w, nm in saves:
        L = saved.get(nm) or []
        if not L: print(f"[저장 안 함] {nm}: {d} {w} 건물을 못 찾음"); continue
        out = [f"건축물대장(표제부·층별개요) — {nm}", f"찾은 기준: {w} ({d}) — 도로명주소(같은 번지) 또는 건물명이 같은 건물",
               f"출처: 국토교통부 건축물대장정보(건축HUB 오픈API, 공공데이터포털 15134735) — {today} 조회. 공개 정보이며 소유자 정보는 들어 있지 않습니다.",
               "열람·발급: 정부24 '건축물대장 등초본 발급(열람)' 또는 세움터에서 같은 주소로 — 세무서가 원본을 달라고 하면 그 발급본을 붙입니다.", ""]
        for i, (it, fl) in enumerate(L, 1):
            out.append(f"■ 건물 {i}" + (f" — {it.get('bldNm')}" if str(it.get('bldNm') or '').strip() else "") + (f" {it.get('dongNm')}" if str(it.get('dongNm') or '').strip() else ""))
            for k, lab in LAB.items():
                v = str(it.get(k) or "").strip()
                if v: out.append(f"  {lab}: {v}")
            if fl:
                out.append("  층별개요(층 | 용도 | 기타용도 | 면적㎡)")
                tot = 0.0
                for f in sorted(fl, key=lambda f: (0 if f.get("flrGbCdNm") == "지하" else 1, (-1 if f.get("flrGbCdNm") == "지하" else 1) * int(float(f.get("flrNo") or 0)))):
                    try: tot += float(f.get("area") or 0)
                    except ValueError: pass
                    out.append(f"    {f.get('flrNoNm') or ''} | {f.get('mainPurpsCdNm') or ''} | {str(f.get('etcPurps') or '').strip()} | {f.get('area') or ''}")
                out.append(f"    층별 면적 합 {tot:,.2f}㎡")
            out.append("")
        fp = os.path.join(a.save, f"{nm}.txt")
        with open(fp, "w", encoding="utf-8") as fh: fh.write("\n".join(out))
        print(f"[저장] {fp} — 건물 {len(L)}동")


if __name__ == "__main__":
    main()
