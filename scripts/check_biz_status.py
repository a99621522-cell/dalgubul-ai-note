#!/usr/bin/env python3
"""국세청 사업자등록정보 상태조회(공공데이터포털 15081808, https://api.odcloud.kr/api/nts-businessman/v1/status)로
나라장터 계약(data/vat/contracts/<지자체>.json)의 업체 사업자등록번호가 지금 계속·휴업·폐업인지, 과세 유형(일반·간이·면세)이 무엇인지 확인해
로그로 찍는다(운영자 활용신청 2026-12-01). --save 면 계속·일반과세가 아닌 업체만 data/vat/contracts/biz_status.json 에(번호 → 상태·폐업일·과세 유형) — 앱이 면세사업자 계약을 계약 어림에서 빼고, 폐업일 뒤 작성된 세금계산서를 「확인할 것」에 띄운다.

쓰는 곳: 지자체 부가세 돌려받기 — 경정청구로 공제할 세금계산서 가운데 ① 공급 때 이미 폐업한 업체(폐업일 뒤 작성 — 사실과 다른 세금계산서,
부가가치세법 제39조 제1항 제2호), ② 면세사업자(세금계산서가 아니라 계산서 — 매입세액 없음), ③ 간이과세자(2021-07 뒤 연 매출 4,800만 원 미만은
세금계산서를 못 냄, 법 제36조의2)를 미리 골라 세무서가 공제를 거절할 건을 줄인다. 사람 이름은 찍지 않는다(상호는 이미 계약 자료에 있음).
사용: DATA_GO_KR_KEY=… python3 scripts/check_biz_status.py --govs dalseong,suseong [--since 2021-07]
"""
import argparse, collections, json, os, sys, time, urllib.error, urllib.parse, urllib.request

URL = "https://api.odcloud.kr/api/nts-businessman/v1/status"
UA = {"User-Agent": "daitda-vat (https://vat-daitda.pages.dev)", "Content-Type": "application/json", "Accept": "application/json"}


def status(nos, key):
    url = URL + "?" + urllib.parse.urlencode({"serviceKey": key, "returnType": "JSON"}, safe="%")
    body = json.dumps({"b_no": nos}).encode()
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=body, headers=UA, method="POST"), timeout=60) as r:
                j = json.loads(r.read().decode("utf-8", "replace"))
            return j.get("data") or []
        except urllib.error.HTTPError as e:
            print(f"[HTTP {e.code}]", e.read()[:300].decode("utf-8", "replace"), flush=True)
            if e.code in (401, 403): sys.exit(2)
        except Exception as e:
            print(f"[재시도 {i+1}] {e}", flush=True)
        time.sleep(3 * (i + 1))
    return []


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--govs", default="dalseong,suseong")
    ap.add_argument("--since", default="2021-07", help="이 달 뒤 계약만(경정청구 기간)")
    ap.add_argument("--save", default="", help="계속·일반과세가 아닌 업체 상태를 이 JSON 에(data/vat/contracts/biz_status.json)")
    ap.add_argument("--nos", default="", help="'이름=번호;…' — 계약 자료와 무관하게 이 번호만 조회해 로그로(저장 안 함)")
    a = ap.parse_args(); key = os.environ.get("DATA_GO_KR_KEY", "")
    if not key: print("DATA_GO_KR_KEY 없음"); sys.exit(2)
    if a.nos:
        pairs = [x.partition("=") for x in a.nos.split(";") if x.strip()]
        want = {"".join(ch for ch in (no or nm) if ch.isdigit()): nm.strip() for nm, _, no in pairs}
        ok = [n for n in want if len(n) == 10]   # 국세청은 한 번에 100개까지(넘으면 413 TOO_LARGE_REQUEST)
        for d in [d for i in range(0, len(ok), 100) for d in status(ok[i:i + 100], key)]:
            print(f"  {want.get(d.get('b_no'), '')} {d.get('b_no')} | {d.get('b_stt') or '국세청에 없는 번호'} | {d.get('tax_type')} | 폐업일 {d.get('end_dt') or '-'} | 과세유형 전환일 {d.get('tax_type_change_dt') or '-'} | 단위과세 {d.get('utcc_yn') or '-'}", flush=True)
        return
    keep = {}
    for g in [x for x in a.govs.split(",") if x]:
        rows = json.load(open(f"data/vat/contracts/{g}.json", encoding="utf-8"))["rows"]
        corp = {}   # 번호 → (상호, [(계약일, 계약명, 금액)])
        for r in rows:
            if r.get("date", "") < a.since: continue
            for c in r.get("corps") or []:
                no = "".join(ch for ch in str(c.get("no") or "") if ch.isdigit())
                if len(no) != 10: continue
                corp.setdefault(no, [c.get("nm") or "", []])[1].append((r["date"], r["nm"], r.get("amt") or r.get("tot") or 0))
        nos = sorted(corp); print(f"\n## {g}: 계약 업체 {len(nos)}곳({a.since} 뒤 계약)", flush=True)
        res = {}
        for i in range(0, len(nos), 100):
            for d in status(nos[i:i + 100], key): res[d.get("b_no")] = d
            time.sleep(0.3)
        cnt = collections.Counter((d.get("b_stt") or "미등록", d.get("tax_type") or "") for d in res.values())
        print("  상태·과세유형:"); [print(f"   {n:5d}  {k[0]} · {k[1]}") for k, n in cnt.most_common()]
        def show(title, pick):
            hit = [(no, d) for no, d in res.items() if pick(d)]
            print(f"\n  ### {title} {len(hit)}곳")
            for no, d in sorted(hit, key=lambda x: -sum(c[2] for c in corp[x[0]][1]))[:40]:
                nm, cs = corp[no]; last = max(c[0] for c in cs); tot = sum(c[2] for c in cs)
                after = [c for c in cs if d.get("end_dt") and c[0].replace("-", "") > d["end_dt"]]
                print(f"   {no} {nm} | {d.get('b_stt')} 폐업일 {d.get('end_dt') or '-'} | {d.get('tax_type')} | 계약 {len(cs)}건 {tot/1e8:.2f}억 마지막 {last}"
                      + (f" | 폐업일 뒤 계약 {len(after)}건" if after else ""))
        show("폐업·휴업", lambda d: (d.get("b_stt_cd") or "") in ("02", "03"))
        show("면세사업자(계산서 — 매입세액 없음)", lambda d: "면세" in (d.get("tax_type") or ""))
        show("간이과세자", lambda d: "간이" in (d.get("tax_type") or ""))
        show("국세청에 없는 번호", lambda d: not d.get("b_stt"))
        for no, d in res.items():
            s, tx, end = d.get("b_stt") or "", d.get("tax_type") or "", d.get("end_dt") or ""
            if s == "계속사업자" and "일반과세자" in tx: continue
            keep[no] = {k: v for k, v in (("s", s.replace("사업자", "").replace("자", "") if s else "미등록"), ("end", f"{end[:4]}-{end[4:6]}-{end[6:8]}" if len(end) == 8 else ""), ("tx", "면세" if "면세" in tx else "간이" if "간이" in tx else "고유번호" if "고유번호" in tx else "")) if v}
    if a.save:
        import datetime
        old = {}
        if os.path.exists(a.save):
            try: old = json.load(open(a.save, encoding="utf-8")).get("rows", {})
            except Exception: old = {}
        old.update(keep)
        json.dump({"v": 1, "checked": datetime.date.today().isoformat(), "source": "국세청 사업자등록정보 상태조회(공공데이터포털 15081808)", "note": "나라장터 계약 업체 가운데 계속·일반과세자가 아닌 곳만 — s 상태(폐업·휴업), end 폐업일, tx 과세 유형(면세·간이)", "rows": dict(sorted(old.items()))},
                  open(a.save, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
        print(f"\n저장: {a.save} {len(old)}곳")


if __name__ == "__main__":
    main()
