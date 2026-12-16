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


def req(method, url, tries=3, **kw):
    for i in range(tries):
        try:
            r = S.request(method, url, timeout=(15, 60), **kw); time.sleep(1); return r
        except requests.RequestException as e:
            print(f"  다시 시도({i + 1}): {str(e)[:120]}"); time.sleep(5)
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


def taxlaw(queries, grep=""):
    req("GET", f"{TL}/is/USEISA001M.do")
    for q in queries:
        print(f"\n======== 검색: {q}")
        q, _, want_dt = q.partition("@")
        by_date = q.endswith("!"); q = q.rstrip("!")
        if q.startswith("ID:"):
            detail(q[3:]); continue
        d = action("ASEISA001MR01", {"schVcb": q, "startCount": 1, "collection": "question,precedent", "wnKey": "", "searchType": "",
                                      "sortField": "DATE/DESC" if by_date else "SCORE/DESC", "listCount": 20, "ntstTlawClCdList": [], "icldVcbCtl": [], "exclVcbCtl": [], "rltnStttCtl": []})
        if not d: continue
        hits = []
        for col in (d.get("searchResultVO") or {}).get("collectionList") or []:
            for x in (col.get("resultList") or [])[:20]:
                hits.append((col.get("collectionId") or col.get("collection") or "", x))
        if not hits: print("  결과 없음"); continue
        key = re.sub(r"[^0-9A-Za-z가-힣]", "", q)
        key = re.sub(r"^서면(\d)팀", r"서면인터넷방문상담\1팀", key)
        best = None
        for col, x in hits[:30]:
            title = clean(x.get("TITLE") or x.get("DCM_TTL") or x.get("NTST_DCM_TTL") or "")
            no = clean(x.get("DOCU_NO_STR1") or x.get("DCM_NO") or x.get("NTST_DCM_DSCM_CNTN") or x.get("DOC_NO") or "")
            dt = clean(x.get("DCM_DT") or x.get("NTST_DCM_RGT_DT") or x.get("DATE") or "")
            print(f"  [{col}] {no} {dt} · {title[:70]} · DOC_ID={x.get('DOC_ID')}")
            if grep:
                body = clean(str(x.get("CNTN") or "")) + " " + clean(str(x.get("GIST_CNTN") or ""))
                for m in list(re.finditer(grep, body))[:3]:
                    print(f"      … {body[max(0, m.start() - 120):m.end() + 160]}")
            nos = re.sub(r"[^0-9A-Za-z가-힣]", "", clean(x.get("DOCU_NO_STR1") or "") + no + title)
            if best is None and key and key in nos and (not want_dt or want_dt in str(x.get("DATE") or "")): best = (col, x)
        if best is None:
            print("  (검색어와 문서번호가 맞는 결과 없음 — 첫 결과의 칸 이름)", sorted(hits[0][1].keys())[:30]); best = hits[0]
        col, x = best; did = x.get("DOC_ID")
        if q.startswith(("조심", "심사", "국심", "대법")) or col == "precedent":
            print(f"  (판례·심판 — 첫 결과 요지) {clean(x.get('GIST_CNTN'))[:1500]}")
            print(f"  (본문 앞) {clean(x.get('CNTN'))[:6000]}")
            continue
        detail(did)


def detail(did):
    det = action("ASIQTB002PR01", {"dcmDVO": {"ntstDcmId": did}})
    if not det: return
    out = []; strings(det, out)
    print(f"  -- 상세 (DOC_ID {did})")
    for p, t in out:
        if re.search(r"\[\d+\]\.ntstDcmDscmCntn$|trilPsagList|dcmRltnStttList", p): continue
        print(f"    {p}: {t[:12000]}")
    raw = json.dumps(det, ensure_ascii=False)
    pairs = list(dict.fromkeys(re.findall(r"(\d{18})_(\d+)", raw)))
    print("    첨부 짝:", pairs[:4])
    for fid, sn in pairs[:2]:
        fetch_file(f"{TL}/downloadPDFFile.do?fleId={fid}&fleSn={sn}", "")


def drf(path, **params):
    params = {"OC": "test", "type": "XML", **params}
    r = req("GET", f"https://www.law.go.kr/DRF/{path}", params=params)
    if r is None: return None
    try: return ET.fromstring(r.content)
    except ET.ParseError: print(f"  XML 아님: {r.text[:200]}"); return None


def hwp5_text(b):
    """한글 5.0 본문 글자(문단마다 줄, 표 칸은 문단으로) — olefile + zlib"""
    import olefile, io, zlib, struct
    ole = olefile.OleFileIO(io.BytesIO(b))
    comp = bool(struct.unpack("<I", ole.openstream("FileHeader").read()[36:40])[0] & 1)
    out = []
    secs = sorted([e for e in ole.listdir() if e[0] == "BodyText"], key=lambda e: int(re.sub(r"\D", "", e[1]) or 0))
    for e in secs:
        data = ole.openstream(e).read()
        if comp: data = zlib.decompressobj(-15).decompress(data)
        i = 0
        while i + 4 <= len(data):
            h = struct.unpack("<I", data[i:i + 4])[0]; tag = h & 0x3FF; size = h >> 20; i += 4
            if size == 0xFFF: size = struct.unpack("<I", data[i:i + 4])[0]; i += 4
            rec = data[i:i + size]; i += size
            if tag == 67:
                t = []; j = 0
                while j + 2 <= len(rec):
                    c = struct.unpack("<H", rec[j:j + 2])[0]
                    if c in (1, 2, 3, 11, 12, 14, 15, 16, 17, 18, 21, 22, 23): j += 16; continue
                    if c in (4, 5, 6, 7, 8, 9, 19, 20): j += 16; continue
                    if c in (10, 13): t.append("\n"); j += 2; continue
                    if c < 32: j += 2; continue
                    t.append(chr(c)); j += 2
                out.append("".join(t).strip())
    return "\n".join(x for x in out if x)


def fetch_file(url, words):
    import subprocess, tempfile, zipfile, io, os
    r = req("GET", url)
    if r is None: return
    b = r.content; kind = "pdf" if b[:4] == b"%PDF" else "hwp" if b[:4] == b"\xd0\xcf\x11\xe0" else "zip" if b[:2] == b"PK" else "?"
    print(f"\n  ==== 첨부 {url} {r.status_code} {len(b)}바이트 {kind} {r.headers.get('content-disposition', '')[:120]}")
    with tempfile.TemporaryDirectory() as d:
        f = os.path.join(d, "f")
        open(f, "wb").write(b)
        txt = ""
        try:
            if kind == "pdf": txt = subprocess.run(["pdftotext", "-layout", f, "-"], capture_output=True, text=True, timeout=120).stdout
            elif kind == "hwp": txt = hwp5_text(b)
            elif kind == "zip":
                z = zipfile.ZipFile(io.BytesIO(b))
                for n in sorted(z.namelist()):
                    if re.match(r"Contents/section\d+\.xml", n):
                        x = z.read(n).decode("utf-8", "replace")
                        x = re.sub(r"</hp:p>", "\n", x); x = re.sub(r"</hp:tc>", " | ", x)
                        txt += re.sub(r"<[^>]+>", "", x)
        except Exception as e:
            print("   읽기 실패", e)
    print(txt[:20000])


def ordin_direct(seq, words):
    for prm in ({"MST": seq}, {"ID": seq}):
        body = drf("lawService.do", target="ordin", **prm)
        if body is None: continue
        txt = ET.tostring(body, encoding="unicode")
        print(f"\n======== 자치법규 본문 {prm}: {len(txt)}자 · 앞 {txt[:300]}")
        for t in ("자치법규명", "시행일자", "공포번호"):
            print(f"  {t}: {body.findtext('.//' + t)}")
        for el in body.iter():
            if el.tag in ("별표제목", "별표내용") or (el.tag == "조문내용" and re.search("부가가치세|" + (words or "x^"), el.text or "")):
                print(f"  [{el.tag}] {(el.text or '').strip()[:6000]}")
        break
    for url in (f"https://www.law.go.kr/LSW/ordinInfoR.do?ordinSeq={seq}", f"https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq={seq}"):
        r = req("GET", url)
        if r is None: continue
        t = re.sub(r"<[^>]+>", " ", r.text); t = re.sub(r"\s+", " ", t)
        print(f"\n======== {url} {r.status_code} {len(t)}자")
        for m in re.finditer("부가가치세|별표", t):
            print("   …", t[max(0, m.start() - 200): m.start() + 300])
        print("  앞:", t[:300])
        for m in sorted(set(re.findall(r"(?:flSeq|bylSeq|BylInfo|bylInfo|fileDown|flDownload|ordinByl)[^\"'<>]{0,160}", r.text)))[:40]:
            print("   링크:", m)
        for m in sorted(set(re.findall(r"[\w.]*(?:[Hh]st|Rvs|History|ordinId|lsId)\w*[^\"'<>]{0,140}", r.text)))[:40]:
            print("   연혁?:", m)
        for m in re.finditer(r"연혁", r.text):
            print("   연혁 원문:", r.text[max(0, m.start() - 300): m.start() + 200].replace("\n", " "))
        if "ordinInfoR" in url:
            for fl in dict.fromkeys(re.findall(r"flDownload\.do\?gubun=&amp;flSeq=(\d+)", r.text)):
                fetch_file(f"https://www.law.go.kr/LSW/flDownload.do?gubun=&flSeq={fl}", words)
        for m in re.finditer(r"별표\s*3", r.text):
            print("   원문:", r.text[max(0, m.start() - 400): m.start() + 200].replace("\n", " "))


def ordin_hist(seq, words, since="2019"):
    r = req("GET", f"https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq={seq}")
    if r is None: return
    ids = re.findall(r"ordinId[\"']?\s*(?:=|:|value=)\s*[\"']?(\d{4,})", r.text)
    print(f"\n======== 연혁 찾기 ordinSeq={seq}: ordinId 후보 {sorted(set(ids))[:5]}")
    for m in re.finditer(r"ordinHstListR\.do", r.text):
        print("   호출:", r.text[max(0, m.start() - 300): m.start() + 400].replace("\n", " "))
        break
    for oid in sorted(set(ids))[:2]:
        for prm in (f"ordinId={oid}", f"ordinId={oid}&ordinSeq={seq}"):
            h = req("POST", f"https://www.law.go.kr/LSW/ordinHstListR.do?{prm}")
            if h is None: continue
            t = re.sub(r"<[^>]+>", " ", h.text); t = re.sub(r"\s+", " ", t)
            print("   원문 HTML:", h.text[:3000].replace("\n", " "))
            seqs = list(dict.fromkeys(re.findall(r"(?<![\d.])(\d{6,8})(?![\d.])", h.text)))
            print(f"  ordinHstListR {prm}: {h.status_code} {len(t)}자 앞 {t[:1500]}")
            print("   seq 후보:", seqs[:60])
            vers = re.findall(r"(\d{7})[^<]{0,400}?시행\s*(\d{4}\.\s*\d{1,2}\.\s*\d{1,2})", h.text)
            print("   판:", vers[:60])
            if seqs:
                for sq in seqs[:12]:
                    if sq != seq: byl3(sq)
                return


def byl3(seq):
    r = req("GET", f"https://www.law.go.kr/LSW/ordinInfoR.do?ordinSeq={seq}")
    if r is None: return
    head = re.search(r"\[시행[^\]]*\]\s*\[[^\]]*\]", re.sub(r"<[^>]+>", " ", r.text))
    print(f"\n======== 판 ordinSeq={seq} {head.group(0) if head else '(머리 없음)'}")
    m = re.search(r"\[별표\s*3\][^<]*</a>\s*(?:<[^>]+>\s*)*?<a href=\"flDownload\.do\?gubun=&amp;flSeq=(\d+)", r.text)
    if not m:
        fls = re.findall(r"\[별표\s*(\d+)\]([^<]{0,60})[\s\S]{0,600}?flSeq=(\d+)", r.text)
        print("   별표 후보:", fls[:6]); m2 = [f for f in fls if f[0] == "3"]
        if not m2: return
        fl = m2[0][2]
    else: fl = m.group(1)
    fetch_file(f"https://www.law.go.kr/LSW/flDownload.do?gubun=&flSeq={fl}", "")


LG = "https://www.law.go.kr"


def html_text(h):
    h = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", h)
    h = re.sub(r"(?i)<br\s*/?>|</p>|</div>|</li>|</tr>", "\n", h)
    t = re.sub(r"<[^>]+>", " ", h)
    t = t.replace("&nbsp;", " ").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&").replace("&middot;", "·")
    return "\n".join(re.sub(r"[ \t]+", " ", x).strip() for x in t.splitlines() if x.strip())


def law_text(name, words):
    """LAW:법령 이름 — lsInfoP 로 lsiSeq 를 얻고 lsInfoR 본문에서 낱말 든 조문을 찍는다."""
    r = req("GET", f"{LG}/LSW/lsInfoP.do", params={"lsNm": name})
    if r is None: return
    seqs = sorted(set(re.findall(r"lsiSeq[=\"':\s]+(\d{5,7})", r.text)), key=int, reverse=True)
    if not seqs:
        r = req("GET", f"{LG}/법령/{name.replace(' ', '')}") or r
        seqs = sorted(set(re.findall(r"lsiSeq[=\"':\s]+(\d{5,7})", r.text)), key=int, reverse=True)
    print(f"\n======== 법령 '{name}' lsiSeq 후보 {seqs[:5]}")
    if not seqs: print(html_text(r.text)[:800]); return
    ef = re.search(r"efYd[=\"':\s]+(\d{8})", r.text)
    ef = ef.group(1) if ef else ""
    base = {"lsiSeq": seqs[0], "chrClsCd": "010202", "efYd": ef, "urlMode": "lsInfoP", "ancYnChk": "0", "viewCls": "lsInfoP"}
    for m, kw in (("POST", {"data": base}), ("GET", {"params": base}), ("GET", {"params": {"lsiSeq": seqs[0], "efYd": ef}})):
        r2 = req(m, f"{LG}/LSW/lsInfoR.do", **kw)
        if r2 is None: continue
        t = html_text(r2.text)
        print(f"  {m} lsInfoR efYd={ef}: 본문 {len(t)}자 · 앞 {t[:200]}")
        if len(t) > 2000: show_articles(t, words); return


def show_articles(t, words):
    arts = re.split(r"\n(?=제\d+조(?:의\d+)?\s*\()", "\n" + t)
    for a in arts:
        if words and re.search(words, a): print("  ----\n  " + a.strip()[:3000].replace("\n", "\n  "))


def ordin_find(q, words):
    """FIND:낱말 — 자치법규 이름 검색(서버 화면 여러 길) → ordinSeq 를 찾아 본문 전체를 찍는다."""
    seen = {}
    tries = [("GET", f"{LG}/LSW/ordinSc.do", {"params": {"menuId": "3", "query": q}}),
             ("POST", f"{LG}/LSW/ordinScListR.do", {"data": {"q": q, "query": q, "section": "ordinNm", "outmax": "50", "pg": "1", "p1": "", "p2": "", "p3": ""}}),
             ("POST", f"{LG}/LSW/ordinScListR.do", {"data": {"query": q, "q": q, "outmax": "50", "pg": "1"}}),
             ("GET", f"{LG}/자치법규/{q.replace(' ', '')}", {})]
    for m, u, kw in tries:
        r = req(m, u, **kw)
        if r is None: continue
        found = re.findall(r"ordinSeq[=\"':\s,(]+'?(\d{6,8})", r.text) + re.findall(r"ordinView\w*\('?(\d{6,8})", r.text)
        print(f"\n======== 자치법규 찾기 {m} {u[:70]} {r.status_code} {len(r.text)}자 · ordinSeq {sorted(set(found))[:20]}")
        for sq in found:
            i = r.text.find(sq)
            seen.setdefault(sq, html_text(r.text[max(0, i - 400): i + 400])[:200].replace("\n", " "))
        if not found: print("  앞:", html_text(r.text)[:500].replace("\n", " "))
    for sq, ctx in list(seen.items())[:15]:
        print(f"  {sq}: {ctx}")
    want = [sq for sq, ctx in seen.items() if all(w in ctx.replace(" ", "") for w in q.split()[:1])] or list(seen)[:3]
    for sq in want[:3]:
        r = req("GET", f"{LG}/LSW/ordinInfoR.do", params={"ordinSeq": sq})
        if r is None: continue
        t = html_text(r.text)
        print(f"\n======== 본문 ordinSeq {sq} ({len(t)}자)\n{t[:15000]}")


def ordin(name, words):
    if name.startswith("MST:"): return ordin_direct(name[4:], words)
    if name.startswith("HIST:"): return ordin_hist(name[5:], words)
    if name.startswith("LAW:"): return law_text(name[4:], words)
    if name.startswith("FIND:"): return ordin_find(name[5:], words)
    for nw in ("", "2", "3"):
        root = drf("lawSearch.do", target="ordin", query=name, display="50", **({"nw": nw} if nw else {}))
        if root is None: continue
        rows = root.findall(".//law")
        if not rows: print("  응답 앞:", ET.tostring(root, encoding="unicode")[:600])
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
    if "--taxlaw" in a: taxlaw([q.strip() for q in a[a.index("--taxlaw") + 1].split("|") if q.strip()], a[a.index("--grep") + 1] if "--grep" in a else "")
    if "--ordin" in a:
        words = a[a.index("--grep") + 1] if "--grep" in a else ""
        for n in a[a.index("--ordin") + 1].split("|"): ordin(n.strip(), words)


if __name__ == "__main__":
    main()
