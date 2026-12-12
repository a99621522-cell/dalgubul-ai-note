#!/usr/bin/env python3
"""대구 본사 회사 재무제표 항목별 값(운영자 지시 2026-12-09 '재무제표도 각 항목 셀 별로 넣어').

대상: scripts/state/dart_corp.json 의 대구 상장사 + scripts/company_report/queue.csv 의 비상장(감사보고서) 회사.
  상장 — DART 단일회사 전체 재무제표 API(fnlttSinglAcntAll, 사업보고서 11011, 연결 먼저·없으면 별도) 2023~2025
  비상장 — 최근 감사보고서 두 건 원문의 재무상태표·손익계산서·현금흐름표 표(당기·전기) → 2023~2025(늦은 보고서 값 우선)
항목은 ITEMS 의 표준 이름으로 맞춘다(과목 칸 정규식, 띄어쓰기를 지운 글자). 못 맞춘 과목은 버린다.
→ data/dart/fin_items.csv  corp_code,name,kind,fy,fs,item,value(원),src(rcept_no)
  python3 scripts/collect_fin_items.py [--only listed|unlisted] [--limit N] [--codes 고유번호,…]
API 실패는 로그 후 건너뛴다. 이미 받은 (회사, 보고서)는 다시 받지 않는다(--force 면 다시).
"""
from __future__ import annotations

import csv
import json
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import collect_dart_notes as N  # noqa: E402  get·doc_xml·clean·nums·stmt_of·ROMAN
from html import unescape as _ue  # noqa: E402
N.unescape = getattr(N, "unescape", _ue)

OUT = ROOT / "data/dart/fin_items.csv"
R = N.ROMAN
NOTE = r"(\(주석?[\d,\s]*\))?"


def P(alts: str) -> str:
    return rf"^(?:{R})?(?:{alts}){NOTE}$"


# (표준 항목, 재무제표, 과목 정규식) — 위에서부터 처음 맞는 하나. 같은 항목은 한 번만(첫 줄)
ITEMS = [
    ("유동자산", "BS", P(r"유동자산")),
    ("현금및현금성자산", "BS", P(r"현금및현금성자산|현금및현금등가물")),
    ("매출채권", "BS", P(r"매출채권|매출채권및기타채권|매출채권및기타유동채권|매출채권및수취채권")),
    ("재고자산", "BS", P(r"재고자산")),
    ("비유동자산", "BS", P(r"비유동자산")),
    ("매각예정자산", "BS", P(r"매각예정(비유동)?자산(집단)?|매각예정분류자산")),
    ("유형자산", "BS", P(r"유형자산")),
    ("무형자산", "BS", P(r"무형자산")),
    ("자산총계", "BS", P(r"자산총계")),
    ("유동부채", "BS", P(r"유동부채")),
    ("단기차입금", "BS", P(r"단기차입금")),
    ("유동성장기부채", "BS", P(r"유동성장기(차입금|부채)")),
    ("비유동부채", "BS", P(r"비유동부채")),
    ("장기차입금", "BS", P(r"장기차입금")),
    ("부채총계", "BS", P(r"부채총계")),
    ("자본금", "BS", P(r"자본금")),
    ("이익잉여금", "BS", P(r"이익잉여금(\(결손금\))?|결손금|미처분이익잉여금")),
    ("자본총계", "BS", P(r"자본총계")),
    ("매출액", "IS", P(r"매출액|매출|영업수익|수익\(매출액\)")),
    ("매출원가", "IS", P(r"매출원가|영업원가")),
    ("매출총이익", "IS", P(r"매출총(이익|손실|손익)(\((매출총)?(이익|손실)\))?")),
    ("판매비와관리비", "IS", P(r"판매비와(일반)?관리비|판매비및(일반)?관리비|판매관리비")),
    ("영업이익", "IS", P(r"영업(이익|손실|손익)(\((영업)?(이익|손실)\))?")),
    ("기타수익", "IS", P(r"기타(영업외)?수익|영업외수익")),
    ("기타비용", "IS", P(r"기타(영업외)?비용|영업외비용")),
    ("금융수익", "IS", P(r"금융수익")),
    ("금융비용", "IS", P(r"금융(원가|비용)")),
    ("이자비용", "IS", P(r"이자비용")),
    ("법인세비용차감전순이익", "IS", P(r"법인세(비용)?차감전(계속사업)?순?(이익|손실|손익)(\((순)?(이익|손실)\))?")),
    ("법인세비용", "IS", P(r"(계속(사업|영업)(손익)?)?(법인세비용(\(수익\))?|법인세등|법인세수익(\(비용\))?)")),   # '계속사업손익법인세비용(수익)'(2026-12-09 제이에스엔)
    ("당기순이익", "IS", P(r"당기순(이익|손실|손익)(\((순)?(이익|손실|실)\))?")),   # '당기순이익(순실)' 오타(2026-12-09 에스제이이노테크)
    ("영업활동현금흐름", "CF", P(r"영업활동(으로인한|으로부터의|에서의|으로부터)?(순)?현금(흐름|유입|유출|유입\(유출\))")),
    ("투자활동현금흐름", "CF", P(r"투자활동(으로인한|으로부터의|에서의|으로부터)?(순)?현금(흐름|유입|유출|유입\(유출\))")),
    ("재무활동현금흐름", "CF", P(r"재무활동(으로인한|으로부터의|에서의|으로부터)?(순)?현금(흐름|유입|유출|유입\(유출\))")),
    ("유형자산의취득", "CF", P(r"유형자산(의)?취득")),
    ("감가상각비", "CF", P(r"(유형자산)?감가상각비")),
]
ITEM_ORDER = [k for k, _, _ in ITEMS]
LOSS = {"매출총이익", "영업이익", "법인세비용차감전순이익", "당기순이익"}
UNIT = {"원": 1, "천원": 1000, "백만원": 1000000}
UNIT_RE = re.compile(r"단위\s*[:：]?\s*(백만원|천원|원)")


def match(head: str, st: str | None) -> str | None:
    head = head.rstrip(":：")
    for key, s, pat in ITEMS:
        if (st is None or st == s or (st == "CIS" and s == "IS")) and re.match(pat, head):
            return key
    return None


def items_from_audit(xml: str) -> dict[str, tuple[int, int | None]]:
    """감사보고서 원문 → {항목: (당기, 전기)} — collect_dart_notes.fin_from_audit 와 같은 표 읽기(단위·표 제목·칸 수)"""
    unit, got, ctx = 1, {}, None
    tabs: list[tuple[str, dict]] = []   # 표마다 따로 읽고 마지막에 큰 표부터 합친다
    # '<P' 뒤에 낱말 경계 — '<PGBRK>'(쪽 나눔)를 문단 시작으로 읽어 뒤의 재무상태표 표를 통째로 삼키던 것(2026-12-10 비젼사이언스)
    for tok in re.finditer(r"<TABLE.*?</TABLE>|<(?:P|TITLE|SPAN)(?=[\s>])[^>]*>(.*?)</(?:P|TITLE|SPAN)>", xml, re.S | re.I):
        if tok.group(0)[:6].upper() != "<TABLE":
            txt = N.clean(tok.group(1) or "")
            st = N.stmt_of(txt)
            if st:
                ctx = st
            mu = UNIT_RE.search(txt.replace(" ", ""))
            if mu:
                unit = UNIT[mu.group(1)]
            continue
        trs = re.findall(r"<TR[^>]*>(.*?)</TR>", tok.group(0), re.S | re.I)
        for tr in trs[:3]:
            mu = UNIT_RE.search(N.clean(tr).replace(" ", ""))
            if mu:
                unit = UNIT[mu.group(1)]
                break
        tst = None
        for tr in trs[:2]:   # 표 첫 줄 제목 — '재 무 상 태 표 제45(당)기 …' 처럼 길어도 앞 글자로
            t = re.sub(r"\s+", "", N.clean(tr))[:24]
            tst = N.stmt_of(t) or next((v for k, v in (("자본변동표", "SCE"), ("현금흐름표", "CF"), ("손익계산서", "IS"), ("재무상태표", "BS"), ("대차대조표", "BS")) if k in t), None)
            if tst:
                break
        if not tst:   # 제목을 못 찾으면 표 안 과목으로(2026-12-09: 제목이 표 밖 긴 글이라 ctx 가 비던 감사보고서)
            heads = {re.sub(r"[\s\dⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ.()주석,]", "", N.clean((re.findall(r"<T[DHE][^>]*>(.*?)</T[DHE]>", tr, re.S | re.I) or [""])[0])) for tr in trs}
            if any(re.search(r"\d{4}\.\d{2}\.\d{2}|전기초|당기초|전기말|당기말|처분전이익잉여금|차기이월|결손금처리", h) for h in heads):
                tst = "SCE"   # 자본변동표·이익잉여금처분계산서의 '당기순이익' 줄(전기 줄이 앞에 옴)을 손익계산서로 읽던 것(2026-12-09 우성파워텍)
            elif {"자산총계", "부채총계", "부채와자본총계"} & heads:
                tst = "BS"
            elif any(h.startswith("영업활동") for h in heads):
                tst = "CF"
            elif {"매출원가", "판매비와관리비", "매출총이익"} & heads or any(h.startswith("당기순") for h in heads):
                tst = "IS"
        if tst:
            ctx = tst
        if DEBUG and (len(got) < 30 or any("자산총계" in N.clean(tr).replace(" ", "") for tr in trs[:60])):
            hs = [re.sub(r"\s+", "", N.clean((re.findall(r"<T[DHE][^>]*>(.*?)</T[DHE]>", tr, re.S | re.I) or [""])[0]))[:14] for tr in trs[:6]]
            c1 = [N.clean(c)[:16] for c in re.findall(r"<T[DHE][^>]*>(.*?)</T[DHE]>", trs[min(3, len(trs) - 1)] if trs else "", re.S | re.I)]
            print(f"  [표] tst={tst} ctx={ctx} 줄{len(trs)} {hs} | {c1}", flush=True)
        if ctx not in ("BS", "IS", "CF"):
            continue
        got = {}
        tabs.append((ctx, got))
        for tr in trs:
            cells = [N.clean(c) for c in re.findall(r"<T[DHE][^>]*>(.*?)</T[DHE]>", tr, re.S | re.I)]
            if not cells or not cells[0]:
                continue
            head = re.sub(r"\s+", "", cells[0])
            key = match(head, ctx)
            if not key or key in got:
                continue
            vals = [re.sub(r"[=＝`‘’]+", "", c) for c in cells[1:]]   # '(294,351,483)=====' 처럼 밑줄 표시가 붙은 칸(2026-12-09 비젼디지텍)
            n = N.nums(vals)
            if not n:
                continue
            # '-'·'_' 칸(금액 없음)을 0 으로 — 빼면 전기 금액이 당기 자리로 밀린다(2026-12-09 비젼디지텍·에스.씨.엠 법인세)
            vv = [None if not c.strip() else 0 if re.fullmatch(r"\s*[-_–—－]\s*", c) else (N.nums([c]) or [None])[0] for c in vals]
            real = [x is not None and not re.fullmatch(r"\s*[-_–—－]\s*", c) for x, c in zip(vv, vals)]
            if len(vv) == 4 and not (real[0] and real[1]) and not (real[2] and real[3]):   # 당기·전기마다 숫자 한 칸(소계 또는 합계)일 때만 — 당기·전기·증감 표는 아님
                # 4칸 표(당기 소계·합계, 전기 소계·합계)는 자리로 읽는다 — 빈 소계 칸의 '-' 를 0 으로 세면
                # 당기 합계가 전기 자리로 밀린다(2026-12-09 씨엠에스·대진전산시스템 '법인세등' 줄)
                cur = vv[1] if vv[1] is not None else vv[0]
                prev = vv[3] if vv[3] is not None else vv[2]
                if cur is None:
                    continue
            else:
                n = [x for x in vv if x is not None]
                if len(n) == 3 and n[0] == n[1]:   # 소계 칸과 합계 칸에 같은 당기 금액(2026-12-10 케이.피.씨 비유동자산)
                    n = n[1:]
                if not n or len(n) == 3:
                    continue
                cur, prev = (n[1], n[3]) if len(n) >= 4 else (n[0], n[1]) if len(n) == 2 else (n[0], None)
            if DEBUG and key in ("법인세비용", "법인세비용차감전순이익", "당기순이익"):
                print(f"  [칸] {ctx} {head[:20]} {vals} -> {cur} / {prev}", flush=True)
            if key in LOSS and loss_name(head):
                cur, prev = -cur, (-prev if prev is not None else None)   # 과목이 '손실'이면 양수 = 손실, 괄호(음수) = 이익
            if key == "법인세비용" and tax_gain(head):   # '법인세수익'·'법인세수익(비용)' 양수 = 수익
                cur, prev = -cur, (-prev if prev is not None else None)
            got[key] = (cur * unit, prev * unit if prev is not None else None)
        if DEBUG and got:
            print(f"  [표값] ctx={ctx} 과목{len(got)} " + " ".join(f"{k}={v[0]}" for k, v in list(got.items())[:12]), flush=True)
    # 같은 재무제표로 읽힌 표가 여럿이면 과목을 많이 맞춘 표(본 재무제표)부터 — 재무제표 앞에 실린 작은 주석 표
    # (지분법 적용 효과·오류 수정 표의 자산총계·자본총계 줄)를 먼저 집던 것(2026-12-09 우성파워텍·올소테크)
    got = {}
    for _, tg in sorted(tabs, key=lambda t: -len(t[1])):
        for k, v in tg.items():
            got.setdefault(k, v)
    alt: dict = {}
    items_from_text(xml, alt)   # 재무제표를 글로 실은 보고서 — 표 쪽이 주석 표를 잘못 집었을 수 있다(2026-12-09 아진피앤피)
    # 재무제표마다(재무상태표·손익계산서·현금흐름표) 표와 글 중 합계가 맞는 쪽을 고른다 — 문서 전체로 한쪽만 고르면
    # 쪽 나눔 뒤 표가 다 읽히게 된 뒤 주석 표(천 원 단위)가 본 손익계산서를 밀어내던 것(2026-12-10 대지철강·에이비테크)
    out: dict = {}
    for st in ("BS", "IS", "CF"):
        t = {k: v for k, v in got.items() if ITEM_ST[k] == st}
        x = {k: v for k, v in alt.items() if ITEM_ST[k] == st}
        pick, other = (x, t) if st_score(x, st) > st_score(t, st) else (t, x)
        if DEBUG:
            print(f"  [고름] {st} 표 {st_score(t, st)}점 {len(t)}과목 · 글 {st_score(x, st)}점 {len(x)}과목 → {'글' if pick is x else '표'}", flush=True)
        out.update(pick)
        for k in NOTE_ITEMS & other.keys() - pick.keys():   # 주석에만 나오는 과목은 다른 쪽에서 채운다
            out[k] = other[k]
    return norm_signs(out)


COST = {"매출원가", "판매비와관리비", "기타비용", "금융비용", "이자비용"}


def loss_name(head: str) -> bool:
    """과목 이름의 본 낱말이 '손실'인가 — '당기순손실(이익)'·'영업손실'은 양수 = 손실, '당기순이익(손실)'은 괄호 = 손실.
    괄호 안 낱말은 보지 않는다(2026-12-09 삼익테크·신정기공·케이비팩토리: '…손실(이익)' 을 이익 과목으로 읽던 것)."""
    base = re.sub(r"\([^)]*\)", "", head)
    return "손실" in base and "이익" not in base


def tax_gain(head: str) -> bool:
    """'법인세수익'·'법인세수익(비용)' 처럼 본 낱말이 수익인 과목 — '법인세비용(수익)'은 아님"""
    base = re.sub(r"\([^)]*\)", "", head)
    return "수익" in base and "비용" not in base


def norm_signs(got: dict) -> dict:
    """비용 과목은 양수로(보고서마다 괄호를 쓰기도 안 쓰기도 함). '법인세수익' 과목은 수익 = 음수 비용으로."""
    for k in COST & got.keys():
        c, p_ = got[k]
        got[k] = (abs(c), abs(p_) if p_ is not None else None)
    return got


ITEM_ST = {k: s for k, s, _ in ITEMS}
NOTE_ITEMS = {"이자비용", "감가상각비", "유형자산의취득"}


def st_score(x: dict, st: str) -> int:
    """재무제표 하나의 점수 — 합계가 맞는 식 하나에 100점 + 읽은 과목 수(0.1% 안)"""
    ok = lambda a, b: abs(a - b) <= max(1000, abs(b) * 0.001)
    c = lambda k: x[k][0]
    has = lambda *ks: all(k in x for k in ks)
    n = len(x)
    if st == "BS":
        if has("유동자산", "비유동자산", "자산총계") and (ok(c("유동자산") + c("비유동자산"), c("자산총계")) or ok(c("유동자산") + c("비유동자산") + (c("매각예정자산") if "매각예정자산" in x else 0), c("자산총계"))):
            n += 100
        if has("부채총계", "자본총계", "자산총계") and ok(c("부채총계") + c("자본총계"), c("자산총계")):
            n += 100
        if has("유동부채", "비유동부채", "부채총계") and ok(c("유동부채") + c("비유동부채"), c("부채총계")):
            n += 100
    elif st == "IS":
        if has("매출액", "매출원가", "매출총이익") and ok(c("매출액") - abs(c("매출원가")), c("매출총이익")):
            n += 100
        if has("매출총이익", "판매비와관리비", "영업이익") and ok(c("매출총이익") - abs(c("판매비와관리비")), c("영업이익")):
            n += 100
        if has("법인세비용차감전순이익", "당기순이익") and ok(c("법인세비용차감전순이익") - (c("법인세비용") if "법인세비용" in x else 0), c("당기순이익")):
            n += 100
    return n


def score(x: dict) -> int:
    """재무상태표 합계가 맞으면 높게 — 맞는 합계 하나에 100점 + 읽은 과목 수"""
    near = lambda a, b: abs(a - b) <= max(abs(b) * 0.02, 1e6)
    n = len(x)
    c = lambda k: x[k][0]
    if all(k in x for k in ("유동자산", "비유동자산", "자산총계")) and (near(c("유동자산") + c("비유동자산"), c("자산총계")) or near(c("유동자산") + c("비유동자산") + (c("매각예정자산") if "매각예정자산" in x else 0), c("자산총계"))):
        n += 100
    if all(k in x for k in ("부채총계", "자본총계", "자산총계")) and near(c("부채총계") + c("자본총계"), c("자산총계")):
        n += 100
    if all(k in x for k in ("매출액", "매출원가", "매출총이익")) and near(c("매출액") - abs(c("매출원가")), c("매출총이익")):
        n += 50
    if all(k in x for k in ("법인세비용차감전순이익", "당기순이익")) and abs(c("법인세비용차감전순이익") - (c("법인세비용") if "법인세비용" in x else 0) - c("당기순이익")) <= max(1000, abs(c("당기순이익")) * 0.001):
        n += 50   # 세전 − 법인세 = 순이익(법인세 줄이 없으면 세전 = 순) — 글 읽기가 빈 당기 칸에 전기 금액을 넣은 것을 가린다(2026-12-09 경희정공)
    return n


DEBUG = "--debug" in sys.argv
DUMP = "--dump" in sys.argv   # 상장: 재무상태표 계정 줄 전부 로그 / 비상장: 감사보고서 원문을 data/dart/xml/ 에 저장(워크플로 아티팩트, 커밋 안 함)
OV_OUT = ROOT / "data/dart/audit_overview.csv"
OV_DROP = re.compile(r"주주|지분|소유|대표이사|대표자|이사회|%|퍼센트|주식수|보통주|우선주|자본금|발행")


def overview_from_audit(xml: str) -> str:
    """감사보고서 주석 1 '일반사항(회사의 개요)'에서 설립·소재지·사업 내용 문장만(주주·지분·대표 문장은 뺀다 — 개인 이름이 섞임)."""
    text = re.sub(r"\s+", " ", N.unescape(re.sub(r"<[^>]+>", " ", xml)))
    st = None
    for m in re.finditer(r"일\s*반\s*적?\s*사\s*항|회\s*사\s*의?\s*개\s*요|당\s*사\s*의\s*개\s*요", text):
        k = re.search(r"설립|영위|사업\s*목적|주\s*영업", text[m.end(): m.end() + 150])
        if k:   # 그 낱말이 든 문장 처음부터(앞 '일반사항' 글이 회계 기준 설명인 보고서)
            kk = m.end() + k.start()
            dot = max(text.rfind(". ", m.end(), kk), text.rfind("개요", m.end(), kk))
            st = dot + 2 if dot >= 0 else m.end()
            break
    if DEBUG:
        print("  [개요]", st, text[st: st + 200] if st else "", flush=True)
    if st is None:
        return ""
    seg = text[st: st + 1800]
    end = re.search(r"\s(?:2\.|\(2\)|1\.2|\(\d\)\s*주주|2\)\s)", seg)
    seg = seg[: end.start()] if end else seg
    out = []
    for sen in re.split(r"(?<=[다음함])\.\s|(?<=니다)\.\s", seg):
        sen = sen.strip(" .")
        if len(sen) < 12 or OV_DROP.search(sen):
            continue
        if re.search(r"설립|제조|판매|생산|사업|영위|본사|본점|공장|소재|위치|가공|도매|서비스|개발|이전|상호|변경", sen):
            out.append(sen + ".")
        if sum(len(x) for x in out) > 360:
            break
    return " ".join(out)[:420]


TXT_SEC = (("BS", r"(?:재\s*무\s*상\s*태\s*표|대\s*차\s*대\s*조\s*표)\s*제\s*\d+"), ("IS", r"(?:포\s*괄\s*)?손\s*익\s*계\s*산\s*서\s*제\s*\d+"), ("CF", r"현\s*금\s*흐\s*름\s*표\s*제\s*\d+"))
TXT_AMT = re.compile(r"\(?-?\d{1,3}(?:,\d{3})+\)?|\(?-?\d{4,}\)?|-|_")


def items_from_text(xml: str, got: dict) -> None:
    """재무제표가 표가 아니라 글로 실린 감사보고서(2026-12-09 대한소결금속) — 과목 낱말 다음에 오는 금액들."""
    text = re.sub(r"\s+", " ", N.unescape(re.sub(r"<[^>]+>", " ", xml)))
    pos = []
    for st, pat in TXT_SEC:
        m = re.search(pat, text)
        if m:
            pos.append((m.start(), st))
    pos.sort()
    for i, (a, st) in enumerate(pos):
        b = pos[i + 1][0] if i + 1 < len(pos) else a + 20000
        sec = text[a: min(b, a + 20000)]
        mu = UNIT_RE.search(sec[:500].replace(" ", ""))
        unit = UNIT[mu.group(1)] if mu else 1
        lab, amts, dash = [], [], []
        toks = sec.split(" ")
        toks.append("<끝>")
        for t in toks:
            t = t.strip("`'‘’")   # 금액 끝에 붙은 '`'(2026-12-10 에이비테크 '23,039,413,455`')
            if t in ("()", "( )"):   # 빈 괄호(2026-12-10 국제텍 '1,931,115,378 () 2,051,983,958')
                continue
            if TXT_AMT.fullmatch(t):
                if t in ("-", "_"):
                    dash.append(len(amts))
                amts.append(0 if t in ("-", "_") else (-1 if t.startswith(("(", "-")) else 1) * int(re.sub(r"[^\d]", "", t)))
                continue
            if amts and lab:
                key = None
                for k in range(1, min(7, len(lab)) + 1):
                    head = re.sub(r"\(주석?[\d,\s]*\)$", "", "".join(lab[-k:]))
                    key = match(head, st)
                    if key:
                        break
                if key and key not in got:
                    n = amts
                    if len(n) == 3 and not dash and n[0] == n[1]:   # 소계·합계에 같은 당기 금액 — '11467548905 11,467,548,905 9,159,003,302'(2026-12-10 설텍·케이.피.씨)
                        n = n[1:]
                    elif len(n) == 3 and len(dash) == 1:   # 4칸 표를 글로 펼친 줄의 빈 소계 칸 '-' — 빼야 당기·전기 자리가 맞다(2026-12-09 청운다이텍·아이앤피)
                        n = [x for i, x in enumerate(n) if i not in dash]
                    cur, prev = (n[1], n[3]) if len(n) >= 4 else (n[0], n[1]) if len(n) >= 2 else (n[0], None)
                    hd = "".join(lab[-3:])
                    if key in LOSS and loss_name(hd):
                        cur, prev = -cur, (-prev if prev is not None else None)   # 과목이 '손실'이면 양수 = 손실, 괄호(음수) = 이익
                    if key == "법인세비용" and tax_gain(hd):
                        cur, prev = -cur, (-prev if prev is not None else None)
                    got[key] = (cur * unit, prev * unit if prev is not None else None)
                lab, amts, dash = [], [], []
            elif amts:
                amts, dash = [], []
            if re.fullmatch(r",?\d{1,2}(,\d{1,2})*,?|\(주석?[\d,]*\)", t):   # 주석 번호 — '19 ,29'·'4, 21,22,30' 처럼 쉼표가 떨어진 것도(2026-12-10 브이디에스·엘에스메카피온)
                continue
            lab.append(t)
            lab = lab[-8:]


def listed_items(code: str, year: str) -> tuple[str, dict[str, int], str]:
    for fs in ("CFS", "OFS"):
        j = N.get("fnlttSinglAcntAll.json", corp_code=code, bsns_year=year, reprt_code="11011", fs_div=fs) or {}
        rows = j.get("list") or []
        if not rows:
            continue
        got = {}
        for r in rows:
            sj = r.get("sj_div", "")
            if DUMP and sj == "BS":
                print(f"  [BS] {r.get('account_id','')} | {r.get('account_nm','')} | {r.get('thstrm_amount','')}", flush=True)
            head = re.sub(r"\s+", "", r.get("account_nm", ""))
            key = match(head, sj)
            if not key or key in got:
                continue
            v = re.sub(r"[^\d-]", "", r.get("thstrm_amount") or "")
            if v and v != "-":
                got[key] = abs(int(v)) if key in COST else int(v)
        if "이자비용" not in got:   # 상장사 손익계산서는 이자비용을 금융원가에 묶는다 — 현금흐름표 '이자의 지급'으로 채움(2026-12-12, 이자보상 지표용, 발생액이 아니라 지급액)
            for r in rows:
                head = re.sub(r"\s+", "", r.get("account_nm", ""))
                if r.get("sj_div") == "CF" and re.fullmatch(r"\(?-?\)?이자(의)?지급(액)?|이자의지급\(영업\)|이자지급\(영업활동\)", head):
                    v = re.sub(r"[^\d]", "", r.get("thstrm_amount") or "")
                    if v:
                        got["이자비용"] = int(v)
                        break
        return ("연결" if fs == "CFS" else "별도"), got, rows[0].get("rcept_no", "")
    return "", {}, ""


def fix_signs(rows: dict) -> int:
    """'손실' 과목의 부호를 같은 표의 합계로 확인 — 부호를 바꾼 값만 합계와 맞으면 바꾼다(2026-12-09: 손실 과목에 괄호를 쓰는 보고서와 안 쓰는 보고서가 섞임)."""
    by = {}
    for (c, fy, k), r in rows.items():
        by.setdefault((c, fy), {})[k] = r
    near = lambda a, b: abs(a - b) <= max(abs(b) * 0.001, 1000)   # 0.1% — 2% 는 중단영업 차이를 부호 오류로 보고 법인세를 뒤집었다(2026-12-09 제이에스엔)
    n = 0
    for x in by.values():
        v = lambda k: int(x[k]["value"])
        for key, ref in (("매출총이익", lambda: v("매출액") - v("매출원가")),
                         ("영업이익", lambda: v("매출총이익") - v("판매비와관리비")),
                         ("당기순이익", lambda: v("법인세비용차감전순이익") - v("법인세비용")),
                         ("법인세비용", lambda: v("법인세비용차감전순이익") - v("당기순이익"))):   # 법인세 수익(환급)을 괄호 없이 적은 보고서 — 비용은 양수, 수익은 음수
            try:
                if key not in x:
                    continue
                cur, rf = v(key), ref()
            except KeyError:
                continue
            if cur and not near(cur, rf) and near(-cur, rf):
                x[key]["value"] = -cur
                n += 1
    return n


FIX = ROOT / "data/dart/fin_items_fix.csv"


def apply_fixes(rows: dict) -> int:
    """data/dart/fin_items_fix.csv — 리포트 원문 대조(scripts/company_report/verify_fin.py)로 확인한 값을 덮어쓴다
    (2026-12-11: 괄호 음수를 양수로 읽은 손익, 주석 재작성 표의 전기 값을 당기로 읽은 것)."""
    if not FIX.exists():
        return 0
    n = 0
    for f in csv.DictReader(open(FIX, encoding="utf-8")):
        key = (f["corp_code"], f["fy"], f["item"])
        if key in rows and str(rows[key]["value"]) != f["value"]:
            rows[key]["value"] = f["value"]
            n += 1
    return n


def main(argv: list[str]) -> int:
    only = argv[argv.index("--only") + 1] if "--only" in argv else ""
    limit = int(argv[argv.index("--limit") + 1]) if "--limit" in argv else 0
    codes = set(argv[argv.index("--codes") + 1].split(",")) if "--codes" in argv else set()
    old = list(csv.DictReader(open(OUT, encoding="utf-8"))) if OUT.exists() else []
    have = {(r["corp_code"], r["src"]) for r in old}
    rows = {(r["corp_code"], r["fy"], r["item"]): r for r in old}
    corp = json.loads((ROOT / "scripts/state/dart_corp.json").read_text(encoding="utf-8"))
    listed = [(k, v["name"]) for k, v in corp.items() if isinstance(v, dict) and v.get("daegu") and v.get("corp_cls") in ("Y", "K", "N")]
    q = [(r["corp_code"], r["name"]) for r in csv.DictReader(open(ROOT / "scripts/company_report/queue.csv", encoding="utf-8"))]
    ovs = {r["corp_code"]: r for r in csv.DictReader(open(OV_OUT, encoding="utf-8"))} if OV_OUT.exists() else {}
    n_done = 0
    if only in ("", "listed"):
        for code, name in listed:
            if codes and code not in codes:
                continue
            for y in ("2025", "2024", "2023"):
                fs, got, src = listed_items(code, y)
                for k, v in got.items():
                    rows[(code, y, k)] = {"corp_code": code, "name": name, "kind": "상장", "fy": y, "fs": fs, "item": k, "value": v, "src": src}
                print(f"[상장] {name} {y} {fs} {len(got)}항목", flush=True)
            n_done += 1
            if limit and n_done >= limit:
                break
    if only in ("", "unlisted"):
        for code, name in q:
            if codes and code not in codes:
                continue
            j = N.get("list.json", corp_code=code, bgn_de="20240101", end_de=time.strftime("%Y%m%d"), page_count=100) or {}
            reps = [x for x in j.get("list", []) if "감사보고서" in (x.get("report_nm") or "") and "연결" not in x.get("report_nm", "")]
            # 같은 사업연도는 늦은 접수(정정)만, 늦은 해부터 두 건
            by_y = {}
            for x in reps:
                m = re.search(r"\((\d{4})\.\d{2}\)", x.get("report_nm", ""))
                if m and (m.group(1) not in by_y or x["rcept_no"] > by_y[m.group(1)]["rcept_no"]):
                    by_y[m.group(1)] = x
            todo = [y for y in sorted(by_y, reverse=True)[:2] if not ((code, by_y[y]["rcept_no"]) in have and "--force" not in argv)]
            # 다시 읽는 보고서의 옛 행은 지운다 — 새로 못 읽은 과목의 옛 값(잘못 읽은 값)이 남지 않게(2026-12-09 아진피앤피 2023 자산총계)
            redo = {by_y[y]["rcept_no"] for y in todo}
            for key in [k for k, r in rows.items() if r["corp_code"] == code and r["kind"] == "비상장" and r["src"].replace("(전기)", "") in redo]:
                del rows[key]
            for y in todo:
                x = by_y[y]
                xml = N.doc_xml(x["rcept_no"])
                if not xml:
                    continue
                if DUMP:
                    (ROOT / "data/dart/xml").mkdir(parents=True, exist_ok=True)
                    (ROOT / "data/dart/xml" / f"{code}_{x['rcept_no']}.xml").write_text(xml, encoding="utf-8")
                    for tr in re.findall(r"<TR[^>]*>(.*?)</TR>", xml, re.S | re.I):   # 표 줄을 그대로 로그(재무상태표 확인용)
                        cells = [re.sub(r"\s+", "", N.clean(c)) for c in re.findall(r"<T[DHE][^>]*>(.*?)</T[DHE]>", tr, re.S | re.I)]
                        if cells and re.search(r"자산|부채|자본|유동|순이익|순손실|법인세|잉여금", cells[0]) and any(re.search(r"\d{1,3},\d{3}", c) for c in cells[1:]):
                            print("  [TR]", x["rcept_no"], " | ".join(cells)[:220], flush=True)
                    t = re.sub(r"\s+", " ", N.unescape(re.sub(r"<[^>]+>", " ", xml)))
                    for pat in (r"(?:재\s*무\s*상\s*태\s*표|대\s*차\s*대\s*조\s*표)\s*제\s*\d+", r"(?:포\s*괄\s*)?손\s*익\s*계\s*산\s*서\s*제\s*\d+"):
                        for m in re.finditer(pat, t):
                            print("  [TXT]", x["rcept_no"], t[m.start(): m.start() + 5000], flush=True)
                            break
                got = items_from_audit(xml)
                if code not in ovs or ovs[code]["fy"] < y:
                    ov = overview_from_audit(xml)
                    if ov:
                        ovs[code] = {"corp_code": code, "name": name, "fy": y, "overview": ov, "src": x["rcept_no"]}
                py = str(int(y) - 1)
                for k, (cur, prev) in got.items():
                    rows[(code, y, k)] = {"corp_code": code, "name": name, "kind": "비상장", "fy": y, "fs": "별도", "item": k, "value": cur, "src": x["rcept_no"]}
                    if prev is not None and (code, py, k) not in rows:   # 전기 값은 그해 보고서가 없을 때만
                        rows[(code, py, k)] = {"corp_code": code, "name": name, "kind": "비상장", "fy": py, "fs": "별도", "item": k, "value": prev, "src": x["rcept_no"] + "(전기)"}
                print(f"[비상장] {name} {y} {len(got)}항목 · 개요 {len(ovs.get(code, {}).get('overview', ''))}자", flush=True)
            n_done += 1
            if limit and n_done >= limit:
                break
    print(f"부호 고침 {fix_signs(rows)}건")
    print(f"원문 대조 고침 {apply_fixes(rows)}건")
    out = sorted(rows.values(), key=lambda r: (r["kind"] != "상장", r["name"], r["fy"], ITEM_ORDER.index(r["item"]) if r["item"] in ITEM_ORDER else 99))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["corp_code", "name", "kind", "fy", "fs", "item", "value", "src"])
        w.writeheader()
        w.writerows(out)
    with open(OV_OUT, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["corp_code", "name", "fy", "overview", "src"])
        w.writeheader()
        w.writerows(sorted(ovs.values(), key=lambda r: r["name"]))
    print(f"→ {OV_OUT} {len(ovs)}곳")
    print(f"→ {OUT} {len(out)}행, 회사 {len({r['corp_code'] for r in out})}곳")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
