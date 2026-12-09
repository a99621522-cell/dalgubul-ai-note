#!/usr/bin/env python3
"""DART 실적 설명 문구 — 대구 본사 상장회사(유가증권·코스닥)의 분기·반기·사업보고서 본문과 기업설명회(IR) 자료에서
회사가 적은 실적 변동 이유·향후 전망 문장을 골라 남긴다(운영자 지시 2026-10-12 '실적이유와 가이던스는 없어? → 1 2 다해봐').

1) 정기보고서 본문 → data/dart/report_notes.csv
   scripts/data/company_financials_q.csv 의 회사별 최근 정기보고서 2건(접수번호)을 OpenDART 공시서류원본(document.xml)으로 받아
   'IV. 이사의 경영진단 및 분석의견'(분기보고서는 생략하는 회사가 많다 — 생략이면 mdna=생략)과
   'II. 사업의 내용' 중 사업의 개요·매출 및 수주상황·기타 참고사항의 문단(표 제외)에서
   ① 이유: 실적 낱말(매출·이익·수주…) + 증감 낱말 + 원인 표현(…으로 인해·…에 따라·영향) 이 함께 든 문장
   ② 전망: 시점 낱말(향후·하반기·내년·2027년…) + 전망 표현(전망·예상·계획·목표·예정…) 이 함께 든 문장
   을 회사 문구 그대로(문장당 180자 안, 보고서당 각 4문장 안) 남긴다. 예측정보 주의 문구·회계 기준 설명은 뺀다. 평가·해석 없음.
2) 기업설명회(IR) → data/dart/ir.csv
   공시검색에서 '기업설명회(IR)개최' 공시를 골라 원문의 개최 목적·주요 내용 구절과,
   첨부 IR 자료(PDF)가 dart.fss.or.kr 에서 받아지면(robots.txt 확인) pdftotext 로 글자를 뽑아 전망·목표·가이던스 낱말이 든 줄(8줄 안)을 남긴다.
   PDF 원문은 저장하지 않는다.
API·접속 실패는 로그 후 건너뛰고 못 받은 회사는 기존 행을 남긴다. 키: DART_KEY.

사용: python3 scripts/collect_dart_notes.py [--months 15] [--probe 회사명] [--no-ir] [--no-report]
  --probe: 그 회사만, 섹션 제목·뽑은 문장·IR 첨부 페이지 구조를 로그로(저장 안 함)
  --disclosure <낱말>: --probe 와 함께 쓰면 최근 --months 달 공시 중 제목에 그 낱말이 든 공시(예: 전환사채)의 원문을 표까지 로그로(저장 안 함). 전환사채면 주요사항보고서 API(cvbdIsDecsn)의 자금조달 목적별 금액도 찍는다
  --corp-search <낱말> [--exact] [--doc-kw 감사보고서,사업보고서]: 캐시 밖 회사(비상장 계열사 등)를 DART 고유번호 목록에서 이름으로 찾아 기업개황·최근 --months 달 공시 목록을 로그로(저장 안 함). --dump 면 가장 최근 공시 원문, --dump-all 이면 최대 5건 원문
  --audit-scan [--since YYYYMMDD] [--sample N] [--rand N]: 대구 비상장 외감 회사 재무 현황표 조사(감사보고서 제출 목록 × 기업 사전 이름 × 기업개황 주소, 표본 재무 읽기) — 로그만
  --robot-scan [--names-file 경로]: 대구 본사 공시 회사 + 이름 파일의 회사(본사 대구)의 최근 정기보고서·감사보고서에서 로봇 낱말 줄 → data/dart/robot_scan.csv
  --dump: --probe 와 함께 쓰면 보고서의 '회사의 개요'(정관 사업목적 등)·'사업의 내용'·'경영진단' 본문을 표까지 글자로 로그에(공시 원문 확인용)
"""
from __future__ import annotations

import csv
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import zipfile
from datetime import date, timedelta
from html import unescape
from pathlib import Path
from urllib import robotparser

import requests

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "scripts" / "state" / "dart_corp.json"
QCSV = ROOT / "scripts" / "data" / "company_financials_q.csv"
OUT_R = ROOT / "data" / "dart" / "report_notes.csv"
OUT_I = ROOT / "data" / "dart" / "ir.csv"
API = "https://opendart.fss.or.kr/api"
WEB = "https://dart.fss.or.kr"
UA = {"User-Agent": "Mozilla/5.0 daitda-note-bot/1.0 (+https://daitda.co.kr)"}
KEY = os.environ.get("DART_KEY", "").strip()
LISTED = {"Y": "유가증권", "K": "코스닥"}
CALLS = [0]
COLS_R = ["corp_code", "name", "year", "quarter", "report_nm", "mdna", "kind", "section", "sentence", "rcept_no", "url", "as_of"]
COLS_I = ["rcept_dt", "corp_code", "name", "report_nm", "purpose", "content", "posted", "ir_page", "pdf", "guidance", "rcept_no", "url", "att_url", "as_of"]

PERF_W = r"(매출|영업이익|순이익|이익|손실|실적|수익성|수익|판매량|판매|수주|물량|출하|가동률|원가율|마진)"
CHG_W = r"(증가|감소|개선|악화|확대|축소|흑자|적자|상승|하락|호조|부진|성장|둔화|회복|증대|저하)"
CAUSE_W = r"(요인|영향입니다|영향이|으로 인해|으로 인하여|로 인해|로 인하여|에 따라|에 따른|영향으로|영향을|의 영향|덕분|때문|기인|힘입어|반영되어|으로 매출|로 매출)"
TIME_W = r"(향후|하반기|상반기|내년|차기|익년|금년|올해|중장기|앞으로|202[6-9]년|20[3-9]\d년|다음 분기|4분기|하반기에)"
FWD_W = r"(전망|예상|예정|계획|목표|기대|추진할|추진하고|노력할|것으로 보|할 것|될 것|확대할|강화할|진출할)"
BOILER = r"(유동성위험|자금관리계획|IMF|경제성장률|참고하시기|참고 바랍|다음과 같습니다|기밀|비공개|기재하지 않|예측정보|책임을 지지|보장할 수 없|보장하지|투자자는|유의하시|K-IFRS|기준서|회계정책|주석|감사인|재작성|공시대상기간)"
GUIDE_W = re.compile(r"(가이던스|guidance|outlook|전망|목표|target|계획|예상|\b20[2-3]\dE\b|E\)|Plan\b)", re.I)


def redact(e: object) -> str:
    return re.sub(r"crtfc_key=[^&\s]+", "crtfc_key=***", str(e))


def get(path: str, **params) -> dict | None:
    params["crtfc_key"] = KEY
    CALLS[0] += 1
    for attempt in (1, 2):
        try:
            r = requests.get(f"{API}/{path}", params=params, headers=UA, timeout=30)
            r.raise_for_status()
            j = r.json()
            break
        except Exception as e:  # noqa: BLE001
            if attempt == 2:
                print(f"[dart_notes] {path} 실패: {redact(e)[:160]}")
                return None
            time.sleep(3)
    st = j.get("status")
    if st == "013":
        return {"list": []}
    if st == "020":
        print("[dart_notes] 사용 한도 초과(020) — 여기서 멈춤")
        raise SystemExit(0)
    if st != "000":
        print(f"[dart_notes] {path} 오류 {st}: {j.get('message')}")
        return None
    return j


def doc_xml(rcept_no: str) -> str:
    """공시서류원본 zip 에서 본문 XML(접수번호.xml, 없으면 가장 큰 파일) 글자"""
    try:
        r = requests.get(f"{API}/document.xml", params={"crtfc_key": KEY, "rcept_no": rcept_no}, headers=UA, timeout=90)
        r.raise_for_status()
        z = zipfile.ZipFile(io.BytesIO(r.content))
    except Exception as e:  # noqa: BLE001
        print(f"[dart_notes] 원문 {rcept_no} 실패: {redact(e)[:120]}")
        return ""
    names = z.namelist()
    main = next((n for n in names if n.startswith(rcept_no) and n.endswith(".xml") and "_" not in n), None)
    main = main or max(names, key=lambda n: z.getinfo(n).file_size)
    raw = z.read(main)
    for enc in ("utf-8", "euc-kr", "cp949"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", "ignore")


DUMP = [False]   # --dump(--probe 와 함께): 사업의 내용·경영진단 본문을 표까지 로그로


def clean(s: str) -> str:
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", unescape(s)).strip()


def sections(xml: str) -> list[tuple[str, int, int]]:
    """(제목, 시작, 끝) — 끝은 다음 제목 위치"""
    ts = [(clean(m.group(1)), m.start()) for m in re.finditer(r"<TITLE[^>]*>(.*?)</TITLE>", xml, re.S)]
    return [(t, s, ts[i + 1][1] if i + 1 < len(ts) else len(xml)) for i, (t, s) in enumerate(ts)]


def top_block(secs: list, pat: str, xml: str) -> str:
    """로마 숫자 장(章) 제목이 pat 에 맞는 곳부터 다음 장 제목 앞까지"""
    roman = re.compile(r"^(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)\.\s")
    for i, (t, s, _) in enumerate(secs):
        if roman.match(t) and re.search(pat, t):
            e = next((s2 for (t2, s2, _) in secs[i + 1:] if roman.match(t2)), len(xml))
            return xml[s:e]
    return ""


def paragraphs(block: str) -> list[tuple[str, str]]:
    """(소제목, 문단) — 표 안 글자는 뺀다"""
    block = re.sub(r"<TABLE.*?</TABLE>", " ", block, flags=re.S | re.I)
    out, cur = [], ""
    for m in re.finditer(r"<TITLE[^>]*>(.*?)</TITLE>|<P[^>]*>(.*?)</P>", block, re.S):
        if m.group(1) is not None:
            cur = clean(m.group(1))
        else:
            t = clean(m.group(2))
            if len(t) >= 15:
                out.append((cur, t))
    return out


def dump_block(name: str, blk: str, limit: int = 120000) -> None:
    """--dump: 장 본문을 표까지 글자로 로그에 찍는다(공시 원문 확인용, 저장 안 함)"""
    out = []
    for m in re.finditer(r"<TITLE[^>]*>(.*?)</TITLE>|<TABLE.*?</TABLE>|<P[^>]*>(.*?)</P>", blk, re.S | re.I):
        if m.group(1) is not None:
            out.append(f"\n### {clean(m.group(1))}")
        elif m.group(0)[:6].upper() == "<TABLE":
            for tr in re.findall(r"<TR[^>]*>(.*?)</TR>", m.group(0), re.S | re.I):
                cells = [clean(c) for c in re.findall(r"<T[DHE][^>]*>(.*?)</T[DHE]>", tr, re.S | re.I)]
                if any(cells):
                    out.append("| " + " | ".join(cells) + " |")
        else:
            t = clean(m.group(2) or "")
            if t:
                out.append(t)
    text = "\n".join(out)
    print(f"===== dump {name} ({len(text)}자) =====\n{text[:limit]}\n===== dump 끝 =====")


def grep_block(name: str, blk: str, pat: str, before: int = 3, after: int = 30) -> None:
    """--disclosure … --grep 정규식: 원문을 dump_block 과 같은 줄(제목·문단·표 행)로 바꿔 정규식에 맞는 줄의 앞 3줄·뒤 30줄만 찍는다(겹치면 합침)"""
    lines = []
    for m in re.finditer(r"<TITLE[^>]*>(.*?)</TITLE>|<TABLE.*?</TABLE>|<P[^>]*>(.*?)</P>", blk, re.S | re.I):
        if m.group(1) is not None:
            lines.append(f"### {clean(m.group(1))}")
        elif m.group(0)[:6].upper() == "<TABLE":
            for tr in re.findall(r"<TR[^>]*>(.*?)</TR>", m.group(0), re.S | re.I):
                cells = [clean(c) for c in re.findall(r"<T[DHE][^>]*>(.*?)</T[DHE]>", tr, re.S | re.I)]
                if any(cells):
                    lines.append("| " + " | ".join(cells) + " |")
        else:
            t = clean(m.group(2) or "")
            if t:
                lines.append(t)
    rx = re.compile(pat)
    keep = set()
    for i, l in enumerate(lines):
        if rx.search(l):
            keep.update(range(max(0, i - before), min(len(lines), i + after + 1)))
    print(f"===== grep {name} /{pat}/ ({len(keep)}줄 / 전체 {len(lines)}줄) =====")
    prev = -2
    for i in sorted(keep):
        if i != prev + 1:
            print("…")
        print(lines[i]); prev = i
    print("===== grep 끝 =====")


def sentences(p: str) -> list[str]:
    parts = re.split(r"(?<=[다음함됨임])\.(?=\s|\(|\d|\[|[가-힣A-Za-z-])\s*|\s(?=[①-⑩]|\(\d+\)\s|[가-하]\.\s|-\s)", p)
    return [s.strip(" -·") for s in parts if s and len(s.strip()) >= 12]


PERIOD_W = r"(당분기|당반기|당기|전분기|전기|전년|동기|대비|20[12]\d년|상반기|하반기|1분기|2분기|3분기|4분기)"
MARKET_W = r"(따르면|시장 ?규모|CAGR|연평균|억 ?달러|조 ?달러|보고서|전망하고 있습니다|예측되고|추정되고|없음|해당사항)"


def classify(s: str, own: bool = True) -> str:
    """own=False 는 '사업의 내용'(산업 일반 설명이 많다): 이유는 기간 낱말, 전망은 '당사' 가 든 문장만"""
    if re.search(BOILER, s) or re.match(r"^\(?주\s?\d", s) or "주1)" in s[:40]:
        return ""
    if re.search(TIME_W, s) and re.search(FWD_W, s) and not re.search(MARKET_W, s) and (own or re.search(r"(당사|회사는|당사는)", s)):
        return "전망"
    if (re.search(PERF_W, s) and re.search(CHG_W, s) and re.search(CAUSE_W, s)
            and (re.search(r"(았|었|였|했|됐|되었|하였|쳤|켰|졌|렸|왔|냈)", s) or "요인" in s)
            and not re.search(r"수 있(습니다|음|다)", s) and re.search(PERIOD_W, s)
            and (own or re.search(r"(당사|당기|당분기|당반기|전년 ?동기|전년 ?대비|전기 ?대비)", s))):
        return "이유"
    return ""


def cut(s: str, n: int = 180) -> str:
    return s if len(s) <= n else s[:n].rstrip() + "…"


def report_notes(code: str, meta: dict, rep: dict, probe: bool) -> list[dict]:
    xml = doc_xml(rep["rcept_no"])
    time.sleep(0.3)
    if not xml:
        return []
    secs = sections(xml)
    mdna_blk = top_block(secs, r"경영진단|분석의견", xml)
    mdna_par = paragraphs(mdna_blk) if mdna_blk else []
    body = " ".join(p for _, p in mdna_par)
    if not mdna_blk:
        mdna = "없음"
    elif re.search(r"기재(하지 않|를 생략|생략)|생략(합니다|하였습니다)|해당사항 없|작성하지 않", body[:400]) or len(body) < 150:
        mdna = "생략"
    else:
        mdna = "있음"
    biz_blk = top_block(secs, r"사업의 내용", xml)
    biz_par = [(t, p) for t, p in paragraphs(biz_blk) if re.search(r"사업의 개요|영업의 (개황|현황)|매출 및 수주|기타 참고|시장 ?여건|산업의 (특성|전망)", t)]
    if probe and DUMP[0]:
        dump_block(f"{rep['report_nm']} 회사의 개요", top_block(secs, r"회사의 개요", xml), 40000)
        dump_block(f"{rep['report_nm']} 사업의 내용", biz_blk)
        dump_block(f"{rep['report_nm']} 경영진단", mdna_blk, 40000)
    if probe:
        print(f"== probe {meta['name']} {rep['year']}.{rep['quarter']}Q {rep['report_nm']} 장 제목: "
              f"{[t for t, _, _ in secs if re.match(r'^[IVX]+\.', t)]}")
        print(f"   경영진단: {mdna} 문단 {len(mdna_par)} · 사업의 내용 문단 {len(biz_par)} · 앞부분: {body[:200]}")
        subs = list(dict.fromkeys(t for t, _ in mdna_par))
        print(f"   경영진단 소제목: {subs[:15]}")
        for t, ptxt in mdna_par[6:14]:
            print(f"     ({t}) {ptxt[:200]}")
            for sn in sentences(ptxt)[:3]:
                print(f"        · [{classify(sn) or '-'}] {sn[:120]}")
    rows, seen = [], set()
    count = {"이유": 0, "전망": 0}
    for sec_name, pars in (("경영진단", mdna_par if mdna == "있음" else []), ("사업의 내용", biz_par)):
        for sub, p in pars:
            sents = sentences(p)
            # '…증가하였습니다. 이는 …영향입니다' 처럼 원인이 다음 문장에 있으면 붙여 본다
            merged = []
            for j, x in enumerate(sents):
                nx = sents[j + 1] if j + 1 < len(sents) else ""
                if (nx and re.match(r"^(이는|이러한|이에|이것은)", nx) and re.search(CAUSE_W, nx)
                        and re.search(PERF_W, x) and re.search(CHG_W, x)):
                    merged.append(x.rstrip(".") + ". " + nx)
                elif not (merged and x and merged[-1].endswith(x)):
                    merged.append(x)
            for s in merged:
                k = classify(s, own=(sec_name == "경영진단"))
                if not k or count[k] >= 4 or s[:60] in seen:
                    continue
                seen.add(s[:60])
                count[k] += 1
                rows.append({"corp_code": code, "name": meta.get("name", ""), "year": rep["year"], "quarter": rep["quarter"],
                             "report_nm": rep["report_nm"], "mdna": mdna, "kind": k, "section": f"{sec_name} · {sub}"[:60],
                             "sentence": cut(s, 260), "rcept_no": rep["rcept_no"],
                             "url": f"{WEB}/dsaf001/main.do?rcpNo={rep['rcept_no']}", "as_of": date.today().isoformat()})
                if probe:
                    print(f"   [{k}] ({sec_name}·{sub}) {cut(s)}")
    if not rows:   # 문장이 없어도 경영진단 여부는 남긴다
        rows.append({"corp_code": code, "name": meta.get("name", ""), "year": rep["year"], "quarter": rep["quarter"],
                     "report_nm": rep["report_nm"], "mdna": mdna, "kind": "", "section": "", "sentence": "",
                     "rcept_no": rep["rcept_no"], "url": f"{WEB}/dsaf001/main.do?rcpNo={rep['rcept_no']}", "as_of": date.today().isoformat()})
    return rows


# ---------- IR ----------
ROBOTS: dict[str, robotparser.RobotFileParser | None] = {}


def allowed(url: str) -> bool:
    host = re.match(r"https?://[^/]+", url).group(0)
    if host not in ROBOTS:
        rp = robotparser.RobotFileParser()
        try:
            r = requests.get(host + "/robots.txt", headers=UA, timeout=20)
            rp.parse(r.text.splitlines() if r.status_code == 200 else [])
            print(f"[dart_notes] {host}/robots.txt HTTP {r.status_code}")
            ROBOTS[host] = rp
        except Exception as e:  # noqa: BLE001
            print(f"[dart_notes] robots.txt 실패 {host}: {str(e)[:100]} — 이 호스트는 받지 않음")
            ROBOTS[host] = None
    rp = ROBOTS[host]
    return bool(rp) and rp.can_fetch(UA["User-Agent"], url)


def web(url: str, referer: str = "") -> requests.Response | None:
    if not allowed(url):
        print(f"[dart_notes] robots.txt 가 막음: {url}")
        return None
    try:
        r = requests.get(url, headers={**UA, **({"Referer": referer} if referer else {})}, timeout=60)
        time.sleep(1.0)
        r.raise_for_status()
        return r
    except Exception as e:  # noqa: BLE001
        print(f"[dart_notes] 받기 실패 {url}: {str(e)[:120]}")
        return None


def field(text: str, keys: list[str], n: int = 200) -> str:
    for k in keys:
        m = re.search(re.escape(k), text)
        if m:
            s = text[m.end(): m.end() + n + 40].strip(" :-·)")
            s = re.sub(r"^\(?요약\)?\s*", "", s)
            s = re.split(r"\s※|기타 투자판단|관련공시|개최장소|개최 장소|참석대상|참가대상|\s\d{1,2}\s*\.\s*(?:개최|일시|장소|대상|방식|기타|결정|IR 자료|관련)", s)[0].strip()
            return cut(s, n)
    return ""


def pdf_lines(pdf: bytes) -> list[str]:
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "a.pdf"
        p.write_bytes(pdf)
        try:
            t = subprocess.run(["pdftotext", "-layout", str(p), "-"], capture_output=True, timeout=120).stdout.decode("utf-8", "ignore")
        except Exception as e:  # noqa: BLE001
            print(f"[dart_notes] pdftotext 실패: {e}")
            return []
    out, seen = [], set()
    for ln in t.splitlines():
        s = re.sub(r"\s{2,}", "  ", ln).strip()
        if len(s) < 8 or not GUIDE_W.search(s) or not re.search(r"\d", s) or re.search(BOILER, s):
            continue
        if s in seen:
            continue
        seen.add(s)
        out.append(cut(s, 150))
        if len(out) >= 8:
            break
    return out


def ir_attachment(rcept_no: str, probe: bool) -> tuple[str, list[str], str]:
    """(pdf 여부, 전망 줄, 첨부 주소) — dart.fss.or.kr 공시 화면의 첨부 선택 → PDF 내려받기"""
    page = web(f"{WEB}/dsaf001/main.do?rcpNo={rcept_no}")
    if not page:                     # dart.fss.or.kr 공시 화면은 robots.txt 가 막는다(2026-10-12 확인) → 거래소 KIND
        return kind_attachment(rcept_no, probe)
    html = page.text
    opts = re.findall(r'<option[^>]*value="([^"]*)"[^>]*>([^<]*)</option>', html)
    att = [(v, clean(t)) for v, t in opts if re.search(r"rcpNo=\d+|^\d{14}$", v) and t.strip()]
    if probe:
        print(f"   IR 화면 select 옵션: {opts[:12]}")
        for m in re.finditer(r".{0,80}(dcmNo|pdf/download|download).{0,120}", html):
            print("   …", m.group(0)[:220])
    cands = [(re.search(r"\d{14}", v).group(0), t) for v, t in att if re.search(r"\d{14}", v)]
    cands = [c for c in cands if c[0] != rcept_no] or [(rcept_no, "본문")]
    for arc, name in cands:
        sub = web(f"{WEB}/dsaf001/main.do?rcpNo={arc}") if arc != rcept_no else page
        if not sub:
            continue
        dcms = re.findall(r"dcmNo['\"]?\]?\s*[=:]\s*['\"]?(\d+)", sub.text) or re.findall(r"dcmNo=(\d+)", sub.text)
        if probe:
            print(f"   첨부 {name} {arc} dcmNo 후보 {dcms[:5]}")
        for dcm in dict.fromkeys(dcms):
            url = f"{WEB}/pdf/download/pdf.do?rcp_no={arc}&dcm_no={dcm}"
            r = web(url)
            if r is not None and r.content[:4] == b"%PDF":
                lines = pdf_lines(r.content)
                if probe:
                    print(f"   PDF {len(r.content)//1024}KB 전망 줄 {len(lines)}: {lines[:4]}")
                return "예", lines, url
            if probe and r is not None:
                print(f"   {url} → PDF 아님({r.headers.get('content-type')}) {r.text[:200]!r}")
    return "아니오", [], ""


KIND = "https://kind.krx.co.kr"


def kind_attachment(acptno: str, probe: bool) -> tuple[str, list[str], str]:
    """거래소 KIND 공시 뷰어(접수번호가 DART 와 같다)에서 첨부 IR 자료 PDF 를 찾는다. robots.txt 를 지키고, 못 찾으면 빈 값."""
    v = web(f"{KIND}/common/disclsviewer.do?method=search&acptno={acptno}&docno=&viewerhost=&viewerport=", referer=KIND + "/")
    if not v:
        return "", [], ""
    html = v.text
    opts = re.findall(r'<option[^>]*value="([^"]+)"[^>]*>([^<]*)</option>', html)
    if probe:
        print(f"   KIND 뷰어 {len(html)}자 · 옵션 {opts[:10]} · 본문 {re.sub(r'\s+', ' ', html)[:400]!r}")
        for m in re.finditer(r".{0,100}(\.pdf|external|docNo|download|첨부).{0,140}", html):
            print("   …", re.sub(r"\s+", " ", m.group(0))[:240])
    pdfs = re.findall(r'(?:href|src)=["\']([^"\']+\.pdf)["\']', html, re.I)
    docs = [d for d, t in opts if re.match(r"^\d{10,}", d)]
    for d in docs[:6]:
        dn = d.split("|")[0]
        c = web(f"{KIND}/common/disclsviewer.do?method=searchContents&docNo={dn}")
        if not c:
            continue
        found = re.findall(r'(?:href|src)=["\']([^"\']+\.pdf)["\']', c.text, re.I) + re.findall(r'(https?://[^"\'\s]+\.pdf)', c.text, re.I)
        if probe:
            print(f"   KIND 문서 {dn} {len(c.text)}자 PDF 후보 {found[:4]} · 앞부분 {re.sub(r'\s+', ' ', c.text[:300])!r}")
        pdfs += found
    for u in dict.fromkeys(pdfs):
        url = u if u.startswith("http") else KIND + (u if u.startswith("/") else "/" + u)
        r = web(url)
        if r is not None and r.content[:4] == b"%PDF":
            lines = pdf_lines(r.content)
            if probe:
                print(f"   KIND PDF {len(r.content)//1024}KB 전망 줄 {len(lines)}: {lines[:4]}")
            return "예", lines, url
    return "아니오", [], ""


def ir_rows(code: str, meta: dict, months: int, seen: set, probe: bool, budget: list[int]) -> list[dict]:
    bgn = (date.today() - timedelta(days=months * 31)).strftime("%Y%m%d")
    out, page = [], 1
    while True:
        j = get("list.json", corp_code=code, bgn_de=bgn, end_de=date.today().strftime("%Y%m%d"), page_no=page, page_count=100)
        time.sleep(0.12)
        if not j:
            break
        for r in j.get("list", []):
            nm = " ".join((r.get("report_nm") or "").split())
            if "기업설명회" not in nm.replace(" ", "") or "철회" in nm or r["rcept_no"] in seen:
                continue
            text = clean(doc_xml(r["rcept_no"]))
            time.sleep(0.2)
            purpose = field(text, ["개최목적", "개최 목적", "목적"], 120)
            content = field(text, ["주요내용", "주요 내용", "설명회 내용", "IR 내용", "내용"], 200)
            m_post = re.search(r"IR\s*자료\s*게재\s*일시?\s*:?\s*(\d{4}-\d{2}-\d{2})", text)
            m_page = re.search(r"관련\s*웹\s*페이지\s*:?\s*(https?://[^\s<>\"']+)", text)
            pdf, lines, att = ("", [], "")
            if budget[0] > 0:
                budget[0] -= 1
                pdf, lines, att = ir_attachment(r["rcept_no"], probe)
            if probe:
                print(f"== probe IR {r['rcept_dt']} {nm}\n   원문 앞: {text[:500]}\n   목적: {purpose}\n   내용: {content}")
            out.append({"rcept_dt": r.get("rcept_dt", ""), "corp_code": code, "name": meta.get("name") or r.get("corp_name", ""),
                        "report_nm": nm, "purpose": purpose, "content": content,
                        "posted": m_post.group(1) if m_post else "", "ir_page": m_page.group(1).rstrip(".,)") if m_page else "", "pdf": pdf, "guidance": " / ".join(lines),
                        "rcept_no": r["rcept_no"], "url": f"{WEB}/dsaf001/main.do?rcpNo={r['rcept_no']}", "att_url": att,
                        "as_of": date.today().isoformat()})
        if page >= int(j.get("total_page") or 1):
            break
        page += 1
    return out


def latest_reports(n: int = 2) -> dict[str, list[dict]]:
    """회사별 최근 정기보고서 n건 — 분기 실적 CSV 의 접수번호(4분기는 사업보고서)"""
    if not QCSV.exists():
        return {}
    names = {1: "분기보고서(1분기)", 2: "반기보고서", 3: "분기보고서(3분기)", 4: "사업보고서"}
    by: dict[str, dict[str, dict]] = {}
    for r in csv.DictReader(open(QCSV, encoding="utf-8")):
        if not r.get("rcept_no"):
            continue
        q = int(r["quarter"])
        by.setdefault(r["corp_code"], {})[r["rcept_no"]] = {"rcept_no": r["rcept_no"], "year": r["year"], "quarter": r["quarter"],
                                                             "report_nm": f"{r['year']} {names[q]}"}
    out = {}
    for c, d in by.items():
        lst = sorted(d.values(), key=lambda x: (int(x["year"]), int(x["quarter"])), reverse=True)
        pick = lst[:n]
        annual = next((x for x in lst if x["quarter"] == "4"), None)     # 분·반기는 경영진단을 생략하는 회사가 많아 연간 보고서도
        if annual and annual not in pick:
            pick.append(annual)
        out[c] = pick
    return out


def write(path: Path, cols: list[str], rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)


INST = re.compile(r"조합|투자|펀드|파트너스|캐피탈|벤처스|인베스트|사모|신탁|기금|홀딩스|지주|주식회사|㈜|\(주\)|은행|증권|자산운용|창업|재단|공사|Fund|Capital|Partners|Ventures|Inc|LLC|Ltd", re.I)


def norm_name(s: str) -> str:
    return re.sub(r"\(주\)|㈜|주식회사|\(유\)|유한회사|\s|[.,·]", "", s or "")


def flat(xml: str) -> list[str]:
    """원문을 줄 목록으로 — 표는 칸을 | 로 이은 한 줄"""
    out = []
    for m in re.finditer(r"<TABLE.*?</TABLE>|<P[^>]*>(.*?)</P>|<TITLE[^>]*>(.*?)</TITLE>", xml, re.S | re.I):
        if m.group(0)[:6].upper() == "<TABLE":
            for tr in re.findall(r"<TR[^>]*>(.*?)</TR>", m.group(0), re.S | re.I):
                cells = [clean(c) for c in re.findall(r"<T[DHE][^>]*>(.*?)</T[DHE]>", tr, re.S | re.I)]
                if any(cells):
                    out.append(" | ".join(cells))
        else:
            t = clean(m.group(1) or m.group(2) or "")
            if t:
                out.append(t)
    return out


def invest_scan(argv: list[str]) -> int:
    """--invest-scan: 벤처기업명단 '벤처투자유형' 대구 기업(scripts/data/company_facts.csv) + --invest-names 이름들을
    DART 고유번호 목록에서 이름(법인 표기 뺀 정확 일치)으로 찾아, 본사 주소가 대구인 회사의 최근 감사보고서에서
    매출·영업이익·순이익·자본총계, 자본변동표의 우선주·유상증자·전환 줄, 주주 현황의 법인·조합 주주(개인 이름은 세지 않고 건수만)를
    로그로 찍는다(저장 안 함). 운영자 지시 2026-10-19 '투자받은 기업들 부터 조사하자'."""
    names: dict[str, str] = {}
    facts = ROOT / "scripts" / "data" / "company_facts.csv"
    ids = set()
    if facts.exists():
        for r in csv.DictReader(open(facts, encoding="utf-8")):
            if "벤처투자유형" in r.get("detail", ""):
                ids.add(r["id"])
    for f in ("dalseong_companies.csv", "extra_companies.csv"):
        fp = ROOT / "scripts" / "data" / f
        if fp.exists():
            for r in csv.DictReader(open(fp, encoding="utf-8")):
                if r["id"] in ids:
                    names[norm_name(r["name"])] = r["name"]
    if "--invest-names" in argv:
        for n in argv[argv.index("--invest-names") + 1].split(","):
            if n.strip():
                names[norm_name(n)] = n.strip()
    print(f"[invest] 대상 이름 {len(names)}개")
    try:
        r = requests.get(f"{API}/corpCode.xml", params={"crtfc_key": KEY}, headers=UA, timeout=180)
        xml = zipfile.ZipFile(io.BytesIO(r.content)).read("CORPCODE.xml").decode("utf-8", "ignore")
    except Exception as e:  # noqa: BLE001
        print(f"[invest] corpCode 실패: {redact(e)[:120]}")
        return 0
    hits = []
    for m in re.finditer(r"<corp_code>(.*?)</corp_code>\s*<corp_name>(.*?)</corp_name>.*?<stock_code>(.*?)</stock_code>", xml, re.S):
        k = norm_name(clean(m.group(2)))
        if k in names:
            hits.append((clean(m.group(1)), clean(m.group(2)), clean(m.group(3)), names[k]))
    print(f"[invest] 고유번호 목록 이름 일치 {len(hits)}곳")
    bgn = (date.today() - timedelta(days=4 * 366)).strftime("%Y%m%d")
    for code, cname, stock, src in hits:
        info = get("company.json", corp_code=code) or {}
        adr = info.get("adres") or ""
        if not adr.startswith("대구"):   # '해운대구' 같은 주소가 잡히지 않게 앞글자로
            print(f"INVEST\t{cname}\t{code}\t대구 아님\t{adr[:40]}")
            continue
        j = get("list.json", corp_code=code, bgn_de=bgn, end_de=date.today().strftime("%Y%m%d"), page_count=100) or {}
        rows = j.get("list", [])
        aud = [x for x in rows if "감사보고서" in (x.get("report_nm") or "")]
        other = sorted({re.sub(r"\s+", " ", x.get("report_nm") or "") for x in rows if x not in aud})
        head = {"name": cname, "code": code, "stock": stock or "-", "cls": info.get("corp_cls"), "est": info.get("est_dt"),
                "adr": adr[:60], "induty": info.get("induty_code"), "audits": [f"{x.get('rcept_dt')}:{x.get('report_nm')}:{x.get('rcept_no')}" for x in aud],
                "other": other[:15]}
        print("INVEST\t" + json.dumps(head, ensure_ascii=False))
        if not aud:
            continue
        lines = flat(doc_xml(aud[0]["rcept_no"]))
        keep = []
        for ln in lines:
            if re.match(r"^(I\.|Ⅰ\.)?\s*매출액|^(V|Ⅴ)\.\s*영업|당기순이익|당기순손실|^자 ?본 ?총 ?계|^부 ?채 ?총 ?계|^자 ?산 ?총 ?계", ln):
                keep.append("FIN " + ln[:200])
            elif ln.count("|") >= 2 and re.search(r"우선주의 ?발행|우선주 ?발행|유상증자|신주의 ?발행|주식의 ?발행|증자", ln) and re.search(r"\d{3,}", ln):
                keep.append("CAP " + ln[:260])
            elif re.search(r"20(2[3-6])[-.년]\s?\d", ln) and re.search(r"발행|납입|유상증자|투자", ln) and len(ln) < 500:
                keep.append("DATE " + ln[:300])
        sh = [ln for ln in lines if ln.count("|") >= 2 and re.search(r"\d+(\.\d+)?\s*%", ln)]
        inst = [ln for ln in sh if INST.search(ln.split("|")[0])]
        indiv = len(sh) - len(inst)
        for ln in inst[:15]:
            keep.append("SH " + ln[:200])
        keep.append(f"SH 개인·기타 행 {indiv}개(이름 생략)")
        seen = set()
        for k in keep:
            if k not in seen:
                seen.add(k)
                print("INVEST\t" + cname + "\t" + k)
    print(f"[invest] 끝 — API 호출 {CALLS[0]}회")
    return 0


ROMAN = r"(?:(?:[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩⅪⅫ]+|[IVX]+|\d+)[.)]?|[가-하][.)]|\(\d+\))"
FIN_KEYS = [   # (항목, 재무제표, 띄어쓰기를 지운 과목 칸 정규식) — 감사보고서 재무제표 표의 첫 칸(2026-11-03 표본 60곳 점검으로 고침)
    ("sales", "IS", rf"^(?:{ROMAN})?(매출액|매출|영업수익|수익\(매출액\)|매출액\(주석?[\d,]*\)|매출\(주석?[\d,]*\))(\(주석?[\d,\s]*\))?$"),
    ("op", "IS", rf"^(?:{ROMAN})?영업(이익|손실|손익|이익\(손실\)|손실\(이익\))(\(주석?[\d,\s]*\))?$"),
    ("net", "IS", rf"^(?:{ROMAN})?당기순(이익|손실|손익|이익\(손실\)|손실\(이익\))(\(주석?[\d,\s]*\))?$"),
    ("interest", "IS", rf"^(?:{ROMAN})?이자비용(\(주석?[\d,\s]*\))?$"),
    ("assets", "BS", r"^자산총계$"),
    ("liab", "BS", r"^부채총계$"),
    ("equity", "BS", r"^자본총계$"),
    ("ocf", "CF", rf"^(?:{ROMAN})?영업활동(으로인한|으로부터의|에서의|으로부터)?(순)?현금(흐름|유입|유출|유입\(유출\))(\(주석?[\d,\s]*\))?$"),
]
AMOUNT = re.compile(r"\(?-?\d{1,3}(?:,\d{3})+\)?|\(?-?\d{4,}\)?")


def nums(cells: list[str]) -> list[int]:
    """금액 칸만 — 천 단위 쉼표가 맞는 숫자(또는 쉼표 없는 4자리 이상). '26,37' 같은 주석 번호는 뺀다."""
    out = []
    for c in cells:
        c = c.replace(" ", "")
        if AMOUNT.fullmatch(c):
            v = int(re.sub(r"[^\d]", "", c))
            out.append(-v if c.startswith("(") or c.startswith("-") else v)
    return out


def stmt_of(text: str) -> str | None:
    t = re.sub(r"\s+", "", text)
    if len(t) > 40:
        return None
    if "자본변동표" in t or "이익잉여금처분" in t or "결손금처리" in t:
        return "SCE"
    if "현금흐름표" in t:
        return "CF"
    if "손익계산서" in t:
        return "IS"
    if "재무상태표" in t or "대차대조표" in t:
        return "BS"
    return None


def fin_from_audit(xml: str) -> tuple[dict, dict]:
    """감사보고서 원문에서 주요 계정의 (당기, 전기) 값. 표 앞 제목(또는 표 첫 줄)로 어느 재무제표인지 보고 그 안에서만 찾는다.
    표 칸 금액이 2개면 (당기, 전기), 4개면 (2번째, 4번째: 소계 열·합계 열), 3개면 (첫째, 셋째)."""
    UNIT = {"원": 1, "천원": 1000, "백만원": 1000000}
    UNIT_RE = re.compile(r"단위\s*[:：]?\s*(백만원|천원|원)")
    unit = 1   # 표 바로 앞 글·표 머리에 적힌 단위를 그때그때 쓴다(2026-11-03 우성파워텍: 문서 첫 '단위'가 재무제표와 달라 매출이 1,000배)
    got, raw = {}, {}
    weak: dict = {}   # 금액 칸이 3개인 줄(정정 보고서의 '수정 전·후·차이' 표 등) — 2·4칸 줄이 없을 때만 쓴다(2026-11-03 금용기계 정정 감사보고서)
    ctx = None
    for tok in re.finditer(r"<TABLE.*?</TABLE>|<(?:P|TITLE|SPAN)[^>]*>(.*?)</(?:P|TITLE|SPAN)>", xml, re.S | re.I):
        if tok.group(0)[:6].upper() != "<TABLE":
            txt = clean(tok.group(1) or "")
            st = stmt_of(txt)
            if st:
                ctx = st
            mu = UNIT_RE.search(txt.replace(" ", ""))
            if mu:
                unit = UNIT[mu.group(1)]
            continue
        trs = re.findall(r"<TR[^>]*>(.*?)</TR>", tok.group(0), re.S | re.I)
        for tr in trs[:3]:   # 표 머리 줄의 '(단위 : 원)'
            mu = UNIT_RE.search(clean(tr).replace(" ", ""))
            if mu:
                unit = UNIT[mu.group(1)]
                break
        for tr in trs[:2]:   # 제목이 표 첫 줄에 든 양식
            st = stmt_of(clean(tr))
            if st:
                ctx = st
                break
        for tr in trs:
            cells = [clean(c) for c in re.findall(r"<T[DHE][^>]*>(.*?)</T[DHE]>", tr, re.S | re.I)]
            if not cells or not cells[0]:
                continue
            head = re.sub(r"\s+", "", cells[0])
            for key, st, pat in FIN_KEYS:
                if key in got or (ctx and ctx != st) or not re.match(pat, head):
                    continue
                n = nums(cells[1:])
                if not n:
                    continue
                if len(n) == 3:
                    if key not in weak:
                        weak[key] = ((n[0] * unit, n[1] * unit), f"[{ctx}·3칸] " + " | ".join(cells)[:170])
                    continue
                if len(n) >= 4:
                    cur, prev = n[1], n[3]
                elif len(n) == 2:
                    cur, prev = n
                else:
                    cur, prev = n[0], None
                if key in ("op", "net") and "손실" in head and "이익" not in head:   # 과목이 '영업손실'·'당기순손실'인데 금액에 괄호가 없으면 손실로(2026-11-18 씨티셀즈)
                    cur, prev = -abs(cur), (-abs(prev) if prev is not None else None)
                got[key] = (cur * unit, prev * unit if prev is not None else None)
                raw[key] = f"[{ctx}] " + " | ".join(cells)[:170]
    for key, (v, r) in weak.items():
        if key not in got:
            got[key], raw[key] = v, r
    if len(got) < 6:
        fin_from_text(xml, got, raw)
    return got, raw


TEXT_KEYS = [   # 재무제표가 표가 아니라 글로 실린 감사보고서(2026-11-03 한국에스케이에프씰) — '과목 금액 금액' 꼴
    ("assets", "BS", r"자\s*산\s*총\s*계"), ("liab", "BS", r"부\s*채\s*총\s*계"), ("equity", "BS", r"자\s*본\s*총\s*계"),
    ("sales", "IS", r"(?:[ⅠI]\.?\s*)?(?:매\s*출\s*액|영\s*업\s*수\s*익)"), ("op", "IS", r"(?:Ⅴ\.?|Ⅳ\.?)?\s*영\s*업\s*(?:이\s*익|손\s*실|손\s*익)(?:\s*\(\s*손\s*실\s*\))?"),
    ("net", "IS", r"(?:Ⅹ\.?|Ⅸ\.?|Ⅷ\.?)?\s*당\s*기\s*순\s*(?:이\s*익|손\s*실|손\s*익)(?:\s*\(\s*손\s*실\s*\))?"),
    ("interest", "IS", r"이\s*자\s*비\s*용"), ("ocf", "CF", r"(?:Ⅰ\.?\s*)?영업활동\s*(?:으로\s*인한|으로부터의)?\s*현금\s*흐름"),
]
_AMT = r"(\(?-?\d{1,3}(?:,\d{3})+\)?|-)"


def fin_from_text(xml: str, got: dict, raw: dict) -> None:
    text = re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", " ", xml)))
    secs = {}
    for st, pat in (("BS", r"재\s*무\s*상\s*태\s*표\s*제\s*\d+"), ("IS", r"손\s*익\s*계\s*산\s*서\s*제\s*\d+"), ("CF", r"현\s*금\s*흐\s*름\s*표\s*제\s*\d+")):
        m = re.search(pat, text)
        if m:
            secs[st] = text[m.start(): m.start() + 12000]
    for key, st, lab in TEXT_KEYS:
        if key in got or st not in secs:
            continue
        sec = secs[st]
        mu = re.search(r"단위\s*[:：]?\s*(백만원|천원|원)", sec[:400].replace(" ", ""))
        unit = {"원": 1, "천원": 1000, "백만원": 1000000}[mu.group(1)] if mu else 1
        m = re.search(lab + r"(?:\s*\(주석?[^)]*\))?(?:\s+\d{1,2}(?:\s*,\s*\d{1,2})*)?\s+" + _AMT + r"\s+" + _AMT, sec)   # 주석 번호 칸(예: '21,32')을 건너뜀(2026-11-18 비젼사이언스)
        if not m:
            continue
        def val(x: str) -> int | None:
            if x == "-":
                return 0
            v = int(re.sub(r"[^\d]", "", x))
            return -v if x.startswith("(") or x.startswith("-") else v
        a, b = val(m.group(1)), val(m.group(2))
        lab_txt = re.sub(r"\s+", "", m.group(0)[:30])
        if key in ("op", "net") and "손실" in lab_txt and "이익" not in lab_txt:   # '영업손실 2,267,617,477' 꼴
            a, b = -abs(a), (-abs(b) if b is not None else None)
        got[key] = (a * unit, b * unit if b is not None else None)
        raw[key] = f"[{st}·글] " + m.group(0)[:160]


def audit_scan(argv: list[str]) -> int:
    """--audit-scan: 대구 비상장 외부감사 대상 회사 재무 현황표가 만들어지는지 조사(운영자 지시 2026-11-03 '대구 비상장 재무 현황표 조사해봐').
    ① 공시검색(pblntf_ty=F 외부감사관련, 3개월씩)으로 감사보고서 제출 비상장 회사 목록 ② 기업 사전 이름(법인 표기·공장 표시 뗌)과 일치하는 회사의 기업개황 주소로 대구 판정
    ③ 일치하지 않은 회사에서 --rand N 곳을 뽑아 대구 비율 어림(이름 일치로 빠지는 대구 회사 수) ④ 대구 회사 --sample N 곳의 최근 감사보고서에서 주요 계정이 읽히는지.
    로그만(저장 안 함)."""
    import random
    since = argv[argv.index("--since") + 1] if "--since" in argv else (date.today() - timedelta(days=600)).strftime("%Y%m%d")
    sample = int(argv[argv.index("--sample") + 1]) if "--sample" in argv else 60
    rand_n = int(argv[argv.index("--rand") + 1]) if "--rand" in argv else 800
    # ① 감사보고서 제출 목록
    filers: dict[str, dict] = {}
    d0 = date(int(since[:4]), int(since[4:6]), int(since[6:]))
    while d0 < date.today():
        d1 = min(d0 + timedelta(days=89), date.today())
        page, total = 1, 1
        while page <= total:
            j = get("list.json", bgn_de=d0.strftime("%Y%m%d"), end_de=d1.strftime("%Y%m%d"), pblntf_ty="F", page_no=page, page_count=100) or {}
            total = int(j.get("total_page") or 0)
            for x in j.get("list", []):
                nm = x.get("report_nm") or ""
                if "감사보고서" not in nm or (x.get("stock_code") or "").strip():
                    continue
                f = filers.setdefault(x["corp_code"], {"name": x.get("corp_name"), "cls": x.get("corp_cls"), "aud": []})
                f["aud"].append((x.get("rcept_dt"), nm.strip(), x.get("rcept_no")))
            page += 1
        print(f"[audit] {d0}~{d1} 누적 비상장 감사보고서 제출 회사 {len(filers)}곳 (호출 {CALLS[0]})", flush=True)
        d0 = d1 + timedelta(days=1)
    # ② 기업 사전 이름
    def base(n: str) -> str:
        n = re.sub(r"\s*(제?\d+공장|\S*공장|\S*지점|\S*사업장|\S*연구소|\(\S*공장\))$", "", n or "")
        return norm_name(n)
    names: dict[str, list] = {}
    for f in ("dalseong_companies.csv", "extra_companies.csv"):
        fp = ROOT / "scripts" / "data" / f
        if fp.exists():
            for r in csv.DictReader(open(fp, encoding="utf-8")):
                for k in {norm_name(r["name"]), base(r["name"])}:
                    if len(k) >= 2:
                        names.setdefault(k, []).append((r["id"], r.get("sector_code", ""), r.get("district", "")))
    matched = [c for c, f in filers.items() if norm_name(f["name"]) in names]
    rest = [c for c in filers if c not in set(matched)]
    print(f"[audit] 기업 사전 이름 {len(names)}개 / 감사보고서 제출 회사 중 이름 일치 {len(matched)}곳, 불일치 {len(rest)}곳", flush=True)
    def info(code: str) -> dict:
        return get("company.json", corp_code=code) or {}
    daegu = []
    by_ind = {}
    for i, c in enumerate(matched):
        inf = info(c)
        adr = inf.get("adres") or ""
        if adr.startswith("대구"):
            ind = (inf.get("induty_code") or "")[:2]
            daegu.append((c, filers[c]["name"], ind, adr.split()[1] if len(adr.split()) > 1 else "", inf.get("corp_cls")))
            by_ind[ind] = by_ind.get(ind, 0) + 1
        if i % 200 == 0:
            print(f"[audit] 기업개황 {i}/{len(matched)} 대구 {len(daegu)}", flush=True)
    mfg = sum(v for k, v in by_ind.items() if k.isdigit() and 10 <= int(k) <= 34)
    print(f"[audit] 이름 일치 중 본사 대구 {len(daegu)}곳(제조업 10~34 {mfg}곳)")
    print("[audit] 업종 앞 2자리별: " + ", ".join(f"{k}:{v}" for k, v in sorted(by_ind.items(), key=lambda x: -x[1])[:25]))
    gu = {}
    for x in daegu:
        gu[x[3]] = gu.get(x[3], 0) + 1
    print("[audit] 구·군별: " + ", ".join(f"{k}:{v}" for k, v in sorted(gu.items(), key=lambda x: -x[1])))
    # ③ 불일치 표본
    random.seed(7)
    pick = random.sample(rest, min(rand_n, len(rest)))
    hit, hit_mfg, ex = 0, 0, []
    for c in pick:
        inf = info(c)
        if (inf.get("adres") or "").startswith("대구"):
            hit += 1
            ind = (inf.get("induty_code") or "")[:2]
            if ind.isdigit() and 10 <= int(ind) <= 34:
                hit_mfg += 1
                ex.append(f"{filers[c]['name']}({ind})")
    est = round(hit / max(1, len(pick)) * len(rest))
    est_m = round(hit_mfg / max(1, len(pick)) * len(rest))
    print(f"[audit] 불일치 표본 {len(pick)}곳 중 본사 대구 {hit}곳(제조업 {hit_mfg}) → 불일치 {len(rest)}곳 전체 어림 대구 {est}곳(제조업 {est_m}곳)")
    print("[audit] 불일치 대구 제조업 예: " + ", ".join(ex[:20]))
    # ④ 재무 읽기 시험
    ok = {k: 0 for k, _ in FIN_KEYS}
    tried = 0
    for c, nm, ind, gu_, cls in random.sample(daegu, min(sample, len(daegu))):
        aud = sorted(filers[c]["aud"], reverse=True)
        sep = [a for a in aud if not a[1].startswith("연결") and "[기재정정]연결" not in a[1]] or aud
        rd, rn, rno = sep[0]
        xml = doc_xml(rno)
        if not xml:
            continue
        tried += 1
        got, raw = fin_from_audit(xml)
        for k in got:
            ok[k] += 1
        miss = [k for k, _ in FIN_KEYS if k not in got]
        print("AUDIT\t" + json.dumps({"name": nm, "ind": ind, "gu": gu_, "report": rn, "rcept": rno,
                                       "got": {k: v for k, v in got.items()}, "miss": miss}, ensure_ascii=False))
        if tried <= 12:
            for k, v in raw.items():
                print(f"AUDITRAW\t{nm}\t{k}\t{v}")
    print("[audit] 재무 읽기 성공(표본 %d곳): " % tried + ", ".join(f"{k} {v}" for k, v in ok.items()))
    print(f"[audit] 끝 — API 호출 {CALLS[0]}회")
    return 0


PLACE = re.compile(r"유상증자결정|전환사채권발행결정|신주인수권부사채권발행결정|교환사채권발행결정")
PLACE_API = {"유상증자": "piicDecsn.json", "전환사채": "cvbdIsDecsn.json", "신주인수권": "bdwtIsDecsn.json", "교환사채": "exbdIsDecsn.json"}
PERSON = re.compile(r"^[가-힣]{2,4}$")


def placement_scan(argv: list[str]) -> int:
    """--placement-scan: 대구 본사 공시 회사(캐시 daegu) + --invest-names 이름(본사 대구만)의 2024-07 이후
    유상증자·전환사채·신주인수권부사채·교환사채 발행 결정 공시를 찾아 구조화 API 값(증자 방식·주식 수·자금 용도·사채 총액·발행 방법)과
    원문의 배정 대상자·납입일·발행가 줄을 로그로 찍는다(저장 안 함). 사람 이름으로 보이는 칸은 '(개인)'으로 바꾼다.
    운영자 지시 2026-10-19 '다른 투자 받은 기업도 조사해봐'."""
    cache = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}
    corps = {c: v.get("name") for c, v in cache.items() if v.get("daegu")}
    if "--invest-names" in argv:
        want = {norm_name(n) for n in argv[argv.index("--invest-names") + 1].split(",") if n.strip()}
        try:
            r = requests.get(f"{API}/corpCode.xml", params={"crtfc_key": KEY}, headers=UA, timeout=180)
            xml = zipfile.ZipFile(io.BytesIO(r.content)).read("CORPCODE.xml").decode("utf-8", "ignore")
            for m in re.finditer(r"<corp_code>(.*?)</corp_code>\s*<corp_name>(.*?)</corp_name>", xml, re.S):
                if norm_name(clean(m.group(2))) in want and clean(m.group(1)) not in corps:
                    code = clean(m.group(1))
                    adr = (get("company.json", corp_code=code) or {}).get("adres") or ""
                    if adr.startswith("대구"):
                        corps[code] = clean(m.group(2))
                    else:
                        print(f"PLACE\t{clean(m.group(2))}\t대구 아님\t{adr[:30]}")
        except Exception as e:  # noqa: BLE001
            print(f"[place] corpCode 실패: {redact(e)[:120]}")
    bgn = argv[argv.index("--since") + 1] if "--since" in argv else "20240701"
    end = date.today().strftime("%Y%m%d")
    if "--skip" in argv:   # 로그가 5,000줄을 넘어 앞부분이 잘릴 때 이미 본 회사를 뺀다
        skip = {norm_name(n) for n in argv[argv.index("--skip") + 1].split(",")}
        corps = {c: n for c, n in corps.items() if norm_name(n or "") not in skip}
    print(f"[place] 대상 {len(corps)}곳, {bgn} 부터")
    for code, name in sorted(corps.items(), key=lambda x: x[1] or ""):
        rows, page = [], 1
        while True:
            j = get("list.json", corp_code=code, bgn_de=bgn, end_de=end, pblntf_ty="B", page_no=page, page_count=100) or {}
            rows += j.get("list", [])
            if page >= int(j.get("total_page") or 1):
                break
            page += 1
        hits = [x for x in rows if PLACE.search(x.get("report_nm") or "") and "자회사" not in (x.get("report_nm") or "")]
        if not hits:
            continue
        api_rows = {}
        for key, ep in PLACE_API.items():
            if any(key in (x.get("report_nm") or "") for x in hits):
                for row in (get(ep, corp_code=code, bgn_de=bgn, end_de=end) or {}).get("list", []):
                    api_rows[row.get("rcept_no")] = {k: v for k, v in row.items() if v not in ("", "-") and k not in ("corp_code", "corp_name", "corp_cls")}
        for x in hits:
            rn = x.get("rcept_no")
            print(f"PLACE\t{name}\t{x.get('rcept_dt')}\t{re.sub(chr(32)+'+', ' ', x.get('report_nm') or '')}\t{rn}")
            if rn in api_rows:
                print(f"PLACE\t{name}\tAPI " + json.dumps(api_rows[rn], ensure_ascii=False))
            if "정정" in (x.get("report_nm") or ""):   # 정정 공시는 목록·API 값만(본문은 원 공시와 거의 같다)
                continue
            lines = flat(doc_xml(rn))
            on = 0
            for ln in lines:
                if re.search(r"배정\s?대상자|제3자배정 대상|대상자명|발행 대상자|사채 ?발행 ?대상", ln):
                    on = 25
                if on or re.search(r"납입일|신주 발행가액|발행가액|사채의 ?권면|증자방식|사채발행방법|자금조달의 목적|선정경위|최대주주와의 관계", ln):
                    cells = [("(개인)" if PERSON.match(c.strip()) and not INST.search(c) else c) for c in ln.split(" | ")]
                    print(f"PLACE\t{name}\tDOC " + " | ".join(cells)[:260])
                    on = max(on - 1, 0)
    print(f"[place] 끝 — API 호출 {CALLS[0]}회")
    return 0


ROBOT = re.compile(r"로봇|로보틱스|휴머노이드|협동 ?로봇|매니퓰레이터|엔드 ?이펙터|그리퍼|그립퍼|툴 ?체인저|액추에이터|엑추에이터|감속기|\bAMR\b|\bAGV\b|모베드|MobED|\bRobot", re.I)
SKIP_SEC = re.compile(r"임원|직원|주주|이사회|감사제도|감사인|보수|특수관계|우발|제재|소송|배당|증권의 발행|자본금 변동")
OUT_RB = ROOT / "data" / "dart" / "robot_scan.csv"
COLS_RB = ["corp_code", "name", "stock", "corp_cls", "induty", "district", "report_nm", "rcept_dt", "hits", "section", "line", "rcept_no", "url", "as_of"]


def robot_lines(xml: str) -> list[tuple[str, str]]:
    """(장·절 제목, 줄) — 로봇 낱말이 든 문단·표 행. 임원·주주·감사 등 사람·지배구조 절은 뺀다"""
    out, sec = [], ""
    for m in re.finditer(r"<TITLE[^>]*>(.*?)</TITLE>|<TABLE.*?</TABLE>|<P[^>]*>(.*?)</P>", xml, re.S | re.I):
        if m.group(1) is not None:
            sec = clean(m.group(1))[:40]
            continue
        if SKIP_SEC.search(sec):
            continue
        if m.group(0)[:6].upper() == "<TABLE":
            for tr in re.findall(r"<TR[^>]*>(.*?)</TR>", m.group(0), re.S | re.I):
                cells = [clean(c) for c in re.findall(r"<T[DHE][^>]*>(.*?)</T[DHE]>", tr, re.S | re.I)]
                ln = " | ".join(c for c in cells if c)
                if ROBOT.search(ln):
                    out.append((sec, "표: " + ln))
        else:
            for s in sentences(clean(m.group(2) or "")) or [clean(m.group(2) or "")]:
                if ROBOT.search(s):
                    out.append((sec, s))
    seen, uniq = set(), []
    for sec, ln in out:
        k = ln[:120]
        if k not in seen:
            seen.add(k)
            uniq.append((sec, ln))
    return uniq


def robot_scan(argv: list[str]) -> int:
    """--robot-scan: 대구 본사 공시 회사(캐시 daegu) + --names-file 의 이름(DART 고유번호 목록 정확 일치, 본사 주소 대구만)의
    최근 정기보고서(사업보고서·반기보고서, 둘 다 있으면 둘 다) 또는 감사보고서 원문에서 로봇 관련 낱말이 든 문장·표 행을
    회사 문구 그대로(줄당 240자 안, 회사당 40줄 안) data/dart/robot_scan.csv 로 남기고 로그에도 찍는다.
    대구 로봇 기업 2단계 분류(사업 확인 기준)의 근거 확인용 — 운영자 지시 2026-10-21 '2단계는 다트를 자세히 봐야겠네'.
    낱말 기준이라 감속기·액추에이터처럼 자동차 부품에 쓰인 말도 걸린다. 해석·평가 없음."""
    cache = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}
    corps = {c: {"name": v.get("name"), "stock": v.get("stock_code") or "", "cls": v.get("corp_cls"), "induty": v.get("induty_code"),
                 "district": (v.get("region") or "").replace("대구광역시 ", "")} for c, v in cache.items() if v.get("daegu")}
    if "--names-file" in argv:
        fp = ROOT / argv[argv.index("--names-file") + 1]
        want = {}
        for ln in fp.read_text(encoding="utf-8").splitlines():
            ln = ln.split("#")[0].strip()
            if ln:
                want[norm_name(ln)] = ln
        try:
            r = requests.get(f"{API}/corpCode.xml", params={"crtfc_key": KEY}, headers=UA, timeout=180)
            xml = zipfile.ZipFile(io.BytesIO(r.content)).read("CORPCODE.xml").decode("utf-8", "ignore")
        except Exception as e:  # noqa: BLE001
            print(f"[robot] corpCode 실패: {redact(e)[:120]}")
            xml = ""
        found = set()
        for m in re.finditer(r"<corp_code>(.*?)</corp_code>\s*<corp_name>(.*?)</corp_name>.*?<stock_code>(.*?)</stock_code>", xml, re.S):
            k = norm_name(clean(m.group(2)))
            code = clean(m.group(1))
            if k in want and code not in corps:
                info = get("company.json", corp_code=code) or {}
                adr = info.get("adres") or ""
                if not adr.startswith("대구"):
                    print(f"ROBOT\t{clean(m.group(2))}\t본사 대구 아님\t{adr[:30]}")
                    continue
                found.add(k)
                corps[code] = {"name": clean(m.group(2)), "stock": clean(m.group(3)), "cls": info.get("corp_cls"),
                               "induty": info.get("induty_code"), "district": " ".join(adr.split()[1:2])}
        found |= {norm_name(v["name"] or "") for v in corps.values()}
        miss = [v for k, v in want.items() if k not in found]
        print(f"[robot] 이름 {len(want)}개 중 DART 에 없음(또는 대구 아님) {len(miss)}개: {', '.join(miss)[:1500]}")
    print(f"[robot] 대상 {len(corps)}곳")
    bgn = (date.today() - timedelta(days=800)).strftime("%Y%m%d")
    end = date.today().strftime("%Y%m%d")
    rows = []
    for code, c in sorted(corps.items(), key=lambda x: x[1]["name"] or ""):
        lst = (get("list.json", corp_code=code, bgn_de=bgn, end_de=end, page_count=100) or {}).get("list", [])
        lst = [x for x in lst if "정정" not in (x.get("report_nm") or "") and "첨부" not in (x.get("report_nm") or "")]
        ann = next((x for x in lst if re.search(r"사업보고서", x.get("report_nm") or "")), None)
        half = next((x for x in lst if re.search(r"반기보고서|분기보고서", x.get("report_nm") or "")), None)
        aud = next((x for x in lst if re.search(r"감사보고서", x.get("report_nm") or "")), None)
        picks = [x for x in (half, ann) if x] or ([aud] if aud else [])
        if half and ann and half["rcept_dt"] < ann["rcept_dt"]:
            picks = [ann]
        if not picks:
            print(f"ROBOT\t{c['name']}\t보고서 없음(최근 800일)")
            continue
        got = []
        for rep in picks:
            for sec, ln in robot_lines(doc_xml(rep["rcept_no"])):
                got.append((rep, sec, ln))
        hdr = f"{c['name']}\t{c['stock'] or '-'}\t{c['cls']}\t업종 {c['induty']}\t{c['district']}"
        print(f"ROBOT\t{hdr}\t{' + '.join(re.sub(chr(32)+'+', ' ', r['report_nm']) for r in picks)}\t로봇 낱말 줄 {len(got)}")
        for rep, sec, ln in got[:40]:
            print(f"ROBOT\t{c['name']}\t[{sec}] {cut(ln, 240)}")
            rows.append({"corp_code": code, "name": c["name"], "stock": c["stock"], "corp_cls": c["cls"], "induty": c["induty"],
                         "district": c["district"], "report_nm": re.sub(r"\s+", " ", rep["report_nm"]), "rcept_dt": rep["rcept_dt"],
                         "hits": len(got), "section": sec, "line": cut(ln, 240), "rcept_no": rep["rcept_no"],
                         "url": f"{WEB}/dsaf001/main.do?rcpNo={rep['rcept_no']}", "as_of": date.today().isoformat()})
        if not got:
            rows.append({"corp_code": code, "name": c["name"], "stock": c["stock"], "corp_cls": c["cls"], "induty": c["induty"],
                         "district": c["district"], "report_nm": re.sub(r"\s+", " ", picks[0]["report_nm"]), "rcept_dt": picks[0]["rcept_dt"],
                         "hits": 0, "section": "", "line": "", "rcept_no": picks[0]["rcept_no"],
                         "url": f"{WEB}/dsaf001/main.do?rcpNo={picks[0]['rcept_no']}", "as_of": date.today().isoformat()})
    write(OUT_RB, COLS_RB, rows)
    print(f"[robot] 저장 {OUT_RB.relative_to(ROOT)} {len(rows)}행 · 로봇 낱말 있는 회사 {len({r['corp_code'] for r in rows if r['hits']})}곳 · API {CALLS[0]}회")
    return 0


def main(argv: list[str]) -> int:
    if not KEY:
        print("DART_KEY 없음")
        return 0
    months = int(argv[argv.index("--months") + 1]) if "--months" in argv else 15
    probe = argv[argv.index("--probe") + 1] if "--probe" in argv else ""
    DUMP[0] = "--dump" in argv and bool(probe)
    if "--invest-scan" in argv:
        return invest_scan(argv)
    if "--audit-scan" in argv:
        return audit_scan(argv)
    if "--placement-scan" in argv:
        return placement_scan(argv)
    if "--robot-scan" in argv:
        return robot_scan(argv)
    if "--corp-search" in argv:   # 캐시 밖 회사(비상장 계열사 등)를 DART 고유번호 목록에서 이름으로 찾아 최근 공시 목록만 로그로 — 저장 안 함(2026-10-17 삼보에이앤티 확인)
        kw = argv[argv.index("--corp-search") + 1]
        try:
            r = requests.get(f"{API}/corpCode.xml", params={"crtfc_key": KEY}, headers=UA, timeout=120)
            xml = zipfile.ZipFile(io.BytesIO(r.content)).read("CORPCODE.xml").decode("utf-8", "ignore")
        except Exception as e:  # noqa: BLE001
            print(f"[dart_notes] corpCode 실패: {redact(e)[:120]}")
            return 0
        hits = []   # 낱말을 쉼표로 여럿 주면 낱말마다 최대 6곳(2026-11-18 스타기업 빈칸 찾기)
        all_ = [(clean(m.group(1)), clean(m.group(2)), clean(m.group(3)))
                for m in re.finditer(r"<corp_code>(.*?)</corp_code>\s*<corp_name>(.*?)</corp_name>.*?<stock_code>(.*?)</stock_code>", xml, re.S)]
        kws_ = [k.replace(" ", "") for k in kw.split(",") if k.strip()]
        for k in kws_:
            hk = [h for h in all_ if (h[0] == k if re.fullmatch(r"\d{8}", k) else h[2] == k if re.fullmatch(r"\d{6}|\d{4}[0-9A-Z]{2}", k) else k == h[1].replace(" ", "") if "--exact" in argv else k in h[1].replace(" ", ""))]   # 종목코드(6자리)·고유번호(8자리, 2026-12-09 비상장 리포트 순서표)로도
            print(f"[dart_notes] 고유번호 목록에서 '{k}' {len(hk)}곳: {', '.join(h[1] for h in hk[:20])}")
            hits += hk[:6] if len(kws_) > 1 else hk[:10]
        bgn = (date.today() - timedelta(days=months * 31)).strftime("%Y%m%d")
        for code, name, stock in hits:
            info = get("company.json", corp_code=code) or {}
            print(f"=== {name} corp_code={code} 종목코드={stock or '-'} 법인구분={info.get('corp_cls')} 주소={info.get('adres')} 업종={info.get('induty_code')} 설립일={info.get('est_dt')} 홈페이지={info.get('hm_url')}")
            j = get("list.json", corp_code=code, bgn_de=bgn, end_de=date.today().strftime("%Y%m%d"), page_count=100) or {}
            rows = j.get("list", [])
            print(f"    최근 {months}달 공시 {len(rows)}건")
            for x in rows:
                print(f"    {x.get('rcept_dt')} {x.get('report_nm')} ({x.get('flr_nm')}) https://dart.fss.or.kr/dsaf001/main.do?rcpNo={x.get('rcept_no')}")
            if "--doc-kw" in argv:   # --doc-kw 사업보고서,감사보고서 — 제목에 그 낱말이 든 공시만 원문 대상(--exact 는 이름 완전 일치, 2026-10-29)
                kws = argv[argv.index("--doc-kw") + 1].split(",")
                rows = [x for x in rows if any(k in (x.get("report_nm") or "") for k in kws)]
            if "--dump" in argv and rows:   # 가장 최근 공시(비상장 외감 회사는 감사보고서) 원문을 표까지 로그로, --dump-all 이면 목록 전부(최대 5건)
                for x in (rows[:5] if "--dump-all" in argv else rows[:1]):
                    xml = doc_xml(x["rcept_no"])
                    if xml and "--grep" in argv:   # 긴 원문(사업·반기보고서)은 --grep 정규식에 맞는 줄 앞뒤만(2026-11-12 HD현대 주주 절)
                        grep_block(f"{name} {x.get('report_nm')} {x.get('rcept_dt')}", xml, argv[argv.index("--grep") + 1])
                    elif xml:
                        dump_block(f"{name} {x.get('report_nm')} {x.get('rcept_dt')}", xml)
        return 0
    cache = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}
    corps = {c: v for c, v in cache.items() if v.get("daegu") and v.get("corp_cls") in LISTED}
    if probe and "--any" in argv:   # --any: 캐시 전체(대구 밖 본사·비상장 사업보고서 제출 회사 포함)에서 찾는다, --exact 면 이름 완전 일치(2026-10-29)
        corps = dict(cache)
    if probe:   # 쉼표로 여러 회사(2026-11-16 3분기 실적 이유 확인)
        names = [x.strip() for x in probe.split(",") if x.strip()]
        corps = {c: v for c, v in corps.items() if any((n == (v.get("name") or "") if "--exact" in argv else n in (v.get("name") or "")) for n in names)}
    if not corps:
        print("대상 회사 없음")
        return 0
    if "--disclosure" in argv and probe:   # 정기보고서가 아닌 공시(예: 전환사채권발행결정) 원문을 표까지 로그로 — 저장 안 함(2026-10-17 한국피아이엠 CB 자금 용도 확인)
        kw = argv[argv.index("--disclosure") + 1]
        grep = argv[argv.index("--grep") + 1] if "--grep" in argv else ""   # 정기보고서처럼 긴 원문은 맞는 줄 둘레만(2026-10-27 구영테크 CAR TECH 주석 확인)
        bgn = (date.today() - timedelta(days=months * 31)).strftime("%Y%m%d")
        for code, meta in sorted(corps.items()):
            j = get("list.json", corp_code=code, bgn_de=bgn, end_de=date.today().strftime("%Y%m%d"), page_count=100) or {}
            hits = [x for x in j.get("list", []) if kw in (x.get("report_nm") or "")]
            print(f"[dart_notes] {meta.get('name')} — '{kw}' 공시 {len(hits)}건")
            for x in hits:
                print(f"--- {x.get('rcept_dt')} {x.get('report_nm')} rcept_no={x.get('rcept_no')} https://dart.fss.or.kr/dsaf001/main.do?rcpNo={x.get('rcept_no')}")
                xml = doc_xml(x["rcept_no"])
                if xml and grep:
                    aft = int(argv[argv.index("--after") + 1]) if "--after" in argv else 30
                    grep_block(f"{meta.get('name')} {x.get('report_nm')}", xml, grep, 1 if "--after" in argv else 3, aft)
                elif xml:
                    dump_block(f"{meta.get('name')} {x.get('report_nm')}", xml)
            if "전환사채" in kw:   # 주요사항보고서 구조화 API — 자금조달 목적별 금액
                r = get("cvbdIsDecsn.json", corp_code=code, bgn_de=bgn, end_de=date.today().strftime("%Y%m%d")) or {}
                for row in r.get("list", []):
                    print("[cvbdIsDecsn] " + json.dumps({k: v for k, v in row.items() if v not in ("", "-")}, ensure_ascii=False))
        return 0
    reps = latest_reports(2)
    rrows, irows = [], []
    old_i = list(csv.DictReader(open(OUT_I, encoding="utf-8"))) if OUT_I.exists() else []
    seen_i = {r["rcept_no"] for r in old_i if r.get("pdf")}      # 첨부까지 본 공시만 건너뛴다
    budget = [80 if not probe else 3]
    for i, (code, meta) in enumerate(sorted(corps.items()), 1):
        if probe and "--any" in argv and code not in reps:   # 분기 실적 CSV 밖 회사 — 공시 목록에서 최근 정기보고서를 찾는다
            j = get("list.json", corp_code=code, bgn_de=(date.today() - timedelta(days=480)).strftime("%Y%m%d"),
                    end_de=date.today().strftime("%Y%m%d"), pblntf_ty="A", page_count=100) or {}
            lst = []
            for x in j.get("list", []):
                m = re.search(r"(사업|반기|분기)보고서\s*\((\d{4})\.(\d{2})\)", x.get("report_nm") or "")
                if m and "정정" not in x.get("report_nm", ""):
                    q = {"03": 1, "06": 2, "09": 3, "12": 4}.get(m.group(3), 4)
                    lst.append({"rcept_no": x["rcept_no"], "year": m.group(2), "quarter": str(q), "report_nm": f"{m.group(2)} {x['report_nm']}"})
            lst.sort(key=lambda x: (int(x["year"]), int(x["quarter"])), reverse=True)
            pick = lst[:2]
            ann = next((x for x in lst if x["quarter"] == "4"), None)
            if ann and ann not in pick: pick.append(ann)
            reps[code] = pick
        if "--no-report" not in argv:
            for rep in reps.get(code, []):
                rrows += report_notes(code, meta, rep, bool(probe))
        if "--no-ir" not in argv:
            irows += ir_rows(code, meta, months, seen_i, bool(probe), budget)
        if i % 10 == 0:
            print(f"[dart_notes] {i}/{len(corps)}곳 · 보고서 문장 {len(rrows)} · IR {len(irows)}")
    if probe:
        print(f"[dart_notes] probe 끝 — 보고서 행 {len(rrows)}, IR {len(irows)}, API {CALLS[0]}건(저장 안 함)")
        return 0
    if "--no-report" not in argv:
        done = {r["rcept_no"] for r in rrows}
        old_r = list(csv.DictReader(open(OUT_R, encoding="utf-8"))) if OUT_R.exists() else []
        keep_codes = {c for c in corps}
        valid = {x["rcept_no"] for v in reps.values() for x in v}
        kept = [r for r in old_r if r["rcept_no"] not in done and r["rcept_no"] in valid and r["corp_code"] in keep_codes]
        out_r = sorted(kept + rrows, key=lambda r: (r["name"], -int(r["year"]), -int(r["quarter"]), r["kind"]))
        write(OUT_R, COLS_R, out_r)
        print(f"저장: {OUT_R.relative_to(ROOT)} {len(out_r)}행 · 경영진단 있음 "
              f"{len({r['rcept_no'] for r in out_r if r['mdna'] == '있음'})}건 / 보고서 {len({r['rcept_no'] for r in out_r})}건")
    if "--no-ir" not in argv:
        cutoff = (date.today() - timedelta(days=months * 31)).strftime("%Y%m%d")
        new = {r["rcept_no"] for r in irows}
        out_i = [r for r in old_i if r["rcept_no"] not in new and r["rcept_dt"] >= cutoff] + irows
        out_i.sort(key=lambda r: (r["rcept_dt"], r["rcept_no"]), reverse=True)
        write(OUT_I, COLS_I, out_i)
        print(f"저장: {OUT_I.relative_to(ROOT)} {len(out_i)}건 · PDF 받음 {sum(1 for r in out_i if r['pdf'] == '예')} · API {CALLS[0]}건")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
