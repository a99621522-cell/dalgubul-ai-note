#!/usr/bin/env python3
"""경정청구 근거 원문 대조용(로그만 찍음, 저장소 변경 없음) — 2026-12-15 운영자 '국세청 회신 원문이랑 조례 별표 대조해'.
작성 세션에서 국세법령정보시스템(taxlaw.nts.go.kr)·국가법령정보센터(law.go.kr)가 막혀 러너(vat_source_check.yml)로 돌린다.

1) --taxlaw "검색어1|검색어2|…": 국세법령정보시스템 통합검색(action.do ASEISA001MR01)으로 문서번호를 찾아
   첫 결과 몇 건의 제목·문서번호·일자·문서ID 를 찍고, 문서번호가 검색어와 맞는 건의 상세(질의회신·판례)를 열어 요지·회신 본문을 찍는다.
2) --ordin "자치법규명": 국가법령정보센터 오픈API(DRF, 게스트 OC)로 자치법규 현행·연혁 목록을 찾아
   판마다 시행일·별표에서 '부가가치세' 가 든 줄과 --grep 낱말이 든 줄을 찍는다.
공개 자료만 읽는다. 요청 사이 1초.
"""
import json, re, sys, time
import xml.etree.ElementTree as ET
import requests

UA = "Mozilla/5.0 daitda-note-bot/1.0 (+https://daitda.co.kr)"
TL = "https://taxlaw.nts.go.kr"
S = requests.Session(); S.headers["User-Agent"] = UA


def req(method, url, tries=4, **kw):
    for i in range(tries):
        try:
            r = S.request(method, url, timeout=60, **kw); time.sleep(1); return r
        except requests.RequestException as e:
            print(f"  다시 시도({i + 1}): {str(e)[:120]}"); time.sleep(10)
    return None


def action(aid, param):
    r = req("POST", f"{TL}/action.do", data={"actionId": aid, "paramData": json.dumps(param, ensure_ascii=False)},
            headers={"X-Requested-With": "XMLHttpRequest", "Referer": f"{TL}/is/USEISA001M.do"})
    if r is None: return None
    try: j = r.json()
    except ValueError: print(f"  {aid}: JSON 아님 {r.status_code} {r.text[:200]}"); return None
    if j.get("status") != "SUCCESS": print(f"  {aid}: {j.get('status')} {str(j.get('message'))[:200]}"); return None
    return j.get("data", {}).get(aid)


def clean(t):
    t = re.sub(r"<br\s*/?>", "\n", str(t or "")); t = re.sub(r"<[^>]+>", "", t)
    return re.sub(r"[ \t ]+", " ", t).strip()


def strings(o, out, path=""):
    """상세 응답 안의 긴 글자 칸을 모은다(칸 이름이 업무마다 달라 이름으로 고르지 않는다)"""
    if isinstance(o, dict):
        for k, v in o.items(): strings(v, out, f"{path}.{k}")
    elif isinstance(o, list):
        for i, v in enumerate(o[:20]): strings(v, out, f"{path}[{i}]")
    elif isinstance(o, str) and len(clean(o)) >= 15:
        out.append((path, clean(o)))


def taxlaw(queries):
    req("GET", f"{TL}/is/USEISA001M.do")
    for q in queries:
        print(f"\n======== 검색: {q}")
        d = action("ASEISA001MR01", {"schVcb": q, "startCount": 1, "collection": "question,precedent", "wnKey": "", "searchType": "",
                                      "sortField": "SCORE/DESC", "ntstTlawClCdList": [], "icldVcbCtl": [], "exclVcbCtl": [], "rltnStttCtl": []})
        if not d: continue
        hits = []
        for col in (d.get("searchResultVO") or {}).get("collectionList") or []:
            for x in (col.get("resultList") or [])[:6]:
                hits.append((col.get("collectionId") or col.get("collection") or "", x))
        if not hits: print("  결과 없음"); continue
        key = re.sub(r"\s", "", q)
        best = None
        for col, x in hits[:12]:
            title = clean(x.get("TITLE") or x.get("DCM_TTL") or x.get("NTST_DCM_TTL") or "")
            no = clean(x.get("DCM_NO") or x.get("NTST_DCM_DSCM_CNTN") or x.get("DOC_NO") or "")
            dt = clean(x.get("DCM_DT") or x.get("NTST_DCM_RGT_DT") or x.get("DATE") or "")
            print(f"  [{col}] {no} {dt} · {title[:70]} · DOC_ID={x.get('DOC_ID')}")
            if best is None and key and key in re.sub(r"\s", "", f"{no}{title}"): best = (col, x)
        if best is None:
            print("  (검색어와 문서번호가 맞는 결과 없음 — 첫 결과의 칸 이름)", sorted(hits[0][1].keys())[:30]); best = hits[0]
        col, x = best; did = x.get("DOC_ID")
        for aid in ("ASIQTB002PR01", "ASIPDB002PR01", "ASIPDA002PR01"):
            det = action(aid, {"dcmDVO": {"ntstDcmId": did}})
            if not det: continue
            out = []; strings(det, out)
            print(f"  -- 상세 {aid} (DOC_ID {did})")
            for p, t in out:
                if re.search(r"Cntn|Ttl|Dt|Gist|Nm|Hmpg|Txt", p): print(f"    {p.split('.')[-1]}: {t[:2500]}")
            break


def drf(path, **params):
    params = {"OC": "test", "type": "XML", **params}
    r = req("GET", f"https://www.law.go.kr/DRF/{path}", params=params)
    if r is None: return None
    try: return ET.fromstring(r.content)
    except ET.ParseError: print(f"  XML 아님: {r.text[:200]}"); return None


def ordin(name, words):
    for nw in ("", "2", "3"):
        root = drf("lawSearch.do", target="ordin", query=name, display="50", **({"nw": nw} if nw else {}))
        if root is None: continue
        rows = root.findall(".//law")
        print(f"\n======== 자치법규 검색 '{name}' nw={nw or '기본'}: {len(rows)}건")
        for it in rows:
            g = lambda t: (it.findtext(t) or "").strip()
            print(f"  {g('자치법규명')} · {g('자치법규종류')} · 공포 {g('공포일자')} 시행 {g('시행일자')} · {g('현행연혁구분')} · MST={g('자치법규일련번호')}")
        for it in rows:
            g = lambda t: (it.findtext(t) or "").strip()
            if g("자치법규명").replace(" ", "") != name.replace(" ", ""): continue
            body = drf("lawService.do", target="ordin", MST=g("자치법규일련번호"))
            if body is None: continue
            print(f"\n  ---- {g('자치법규명')} 시행 {g('시행일자')} (MST {g('자치법규일련번호')})")
            for t in ("조문내용", "별표내용"):
                for el in body.iter(t):
                    for line in (el.text or "").splitlines():
                        if re.search("부가가치세" + ("|" + words if words else ""), line): print(f"    [{t}] {line.strip()[:300]}")
            for el in body.iter("별표제목"):
                print(f"    [별표제목] {(el.text or '').strip()}")
        if rows and nw == "": pass


def main():
    a = sys.argv
    if "--taxlaw" in a: taxlaw([q.strip() for q in a[a.index("--taxlaw") + 1].split("|") if q.strip()])
    if "--ordin" in a:
        words = a[a.index("--grep") + 1] if "--grep" in a else ""
        for n in a[a.index("--ordin") + 1].split("|"): ordin(n.strip(), words)


if __name__ == "__main__":
    main()
