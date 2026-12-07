import sys, os, re, csv, glob, subprocess, json, zipfile, io
import openpyxl
ROOT = sys.argv[1]
def num(s):
    s = re.sub(r'[^\d\-△]', '', str(s)); s = s.replace('△', '-')
    return int(s) if s not in ('', '-') else None
BAD = re.compile(r'undefined|NaN|\bnull\b|\(none\)|Infinity|\[object|아침 판|옛 규칙|운영자 지시|TODO|\?\?|\$\{')
issues = []
def issue(q, msg): issues.append((q, msg)); print(f'[{q}] {msg}')
# 00 목록
lst = open(os.path.join(ROOT, '00_분기별_목록.txt'), encoding='utf-8').read()
tot = num(re.search(r'합계[^\d]*([\d,]+)원', lst).group(1)) if re.search(r'합계[^\d]*([\d,]+)원', lst) else None
cards = {}
for m in re.finditer(r'^- (.+?): 돌려받을 세액 ([\d,]+)원 · 기한 (\S+) \(D-(\d+)\) → 폴더 (\S+)', lst, re.M):
    cards[m.group(5)] = dict(name=m.group(1), amt=num(m.group(2)), due=m.group(3), d=int(m.group(4)))
print('목록 분기', len(cards), '합계', tot, 'sum', sum(c['amt'] for c in cards.values()))
if tot != sum(c['amt'] for c in cards.values()): issue('00', '목록 합계 ≠ 카드 합')
if BAD.search(lst): issue('00', 'BAD string in 목록: ' + BAD.search(lst).group(0))
for q in sorted(os.listdir(ROOT)):
    d = os.path.join(ROOT, q)
    if not os.path.isdir(d): continue
    c = cards.get(q)
    if not c: issue(q, '목록에 없는 폴더'); continue
    files = os.listdir(d)
    t00 = open(os.path.join(d, [f for f in files if f.startswith('00_')][0]), encoding='utf-8').read()
    pdf = [f for f in files if f.endswith('.pdf')][0]
    txt = subprocess.run(['pdftotext', '-layout', os.path.join(d, pdf), '-'], capture_output=True, text=True).stdout
    for name, t in (('00', t00), ('01', txt)):
        m = BAD.search(t)
        if m: issue(q, f'BAD string in {name}: {m.group(0)}')
    # 00 amounts
    m = re.search(r'돌려받을 세액: ([\d,]+)원', t00)
    if not m or num(m.group(1)) != c['amt']: issue(q, f'00 돌려받을 세액 {m and m.group(1)} ≠ 카드 {c["amt"]}')
    # 01: ⑰
    m = re.search(r'⑰ 환급받을 세액\s+([\d,]+) 원', txt)
    if not m or num(m.group(1)) != c['amt']: issue(q, f'01 ⑰ {m and m.group(1)} ≠ 카드')
    # 02 rows
    def row(label):
        mm = re.search(re.escape(label) + r'[^\n]*?([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s*$', txt, re.M)
        return [num(x) for x in mm.groups()] if mm else None
    r15, r16, r17, r18 = row('(15) 그 밖의 공제매입세액'), row('(16) 합계'), row('(17) 공제받지 못할 매입세액'), row('(18) 차감계')
    if not all([r15, r16, r17, r18]): issue(q, f'02 칸을 못 읽음 15={r15} 16={r16} 17={r17} 18={r18}')
    else:
        if r16[3] - r17[3] != r18[3]: issue(q, f'02 (16)-(17)≠(18) {r16[3]}-{r17[3]}≠{r18[3]}')
        if r16[2] - r17[2] != r18[2]: issue(q, f'02 공급가액 (16)-(17)≠(18)')
        if r18[3] - r18[1] != c['amt']: issue(q, f'02 (18) 경정후−당초 {r18[3]-r18[1]} ≠ 카드 {c["amt"]}')
        if r16[3] - r16[1] != r15[3] - r15[1]: issue(q, f'02 (16) 변화 ≠ (15) 변화')
    # 22호 합계
    m = re.search(r'⑨ 합계 → 신고서 \(17\)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]*)\s*([\d,]+)\s+([\d,]+)', txt)
    if m and r17:
        if num(m.group(3)) != r17[1] or num(m.group(6)) != r17[3]: issue(q, f'22호 합계 {m.group(3)}→{m.group(6)} ≠ 02 (17) {r17[1]}→{r17[3]}')
    elif r17 and r17[1]: issue(q, '22호 합계 줄을 못 읽음')
    # 04 csv
    f04 = [f for f in files if f.startswith('04_')]; f04b = [f for f in files if f.startswith('04b')]
    s04 = s04b = 0; neg = 0
    if f04:
        rows = list(csv.DictReader(open(os.path.join(d, f04[0]), encoding='utf-8-sig')))
        for r in rows:
            v = num(r['공제로 옮기는 세액']); tx = num(r['세액']); s04 += v
            if v < 0: neg += 1
            if tx is not None and tx > 0 and v > tx: issue(q, f'04 공제 몫 > 세액: {r["상호"]} {v}>{tx}')
    if f04b:
        rows = list(csv.DictReader(open(os.path.join(d, f04b[0]), encoding='utf-8-sig')))
        for r in rows:
            v = num(r['공제로 옮기는 세액']); tx = num(r['세액']); s04b += v
            if tx is not None and v > tx: issue(q, f'04b 공제 몫 > 세액: {r["가맹점명"]}')
            if re.search(r'식당|국수|커피|카페|베이커리|치킨|피자|주점|호프|횟집|갈비|식육|레스토랑|뷔페|분식|김밥|족발|초밥|떡|마트|편의점|GS25|CU|세븐일레븐|주유|석유|오일|보험|화원|꽃|택시|철도|코레일|고속|항공|톨게이트|한국도로공사|주차', r['가맹점명']):
                issue(q, f'04b 살펴볼 가맹점: {r["가맹점명"]} {v}원')
    if s04 + s04b != c['amt']: issue(q, f'04({s04})+04b({s04b}) = {s04+s04b} ≠ 카드 {c["amt"]}')
    if r15 and s04b != r15[3] - r15[1]: issue(q, f'04b 합 {s04b} ≠ (15) 변화 {r15[3]-r15[1]}')
    # 06 xlsx
    fx = [f for f in files if f.endswith('.xlsx') and f.startswith('06')]
    if fx:
        wb = openpyxl.load_workbook(os.path.join(d, fx[0]), read_only=True)
        for ws in wb.worksheets:
            for rr in ws.iter_rows(values_only=True):
                for x in rr:
                    if isinstance(x, str) and BAD.search(x): issue(q, f'BAD string in 06/{ws.title}: {BAD.search(x).group(0)} :: {x[:80]}')
        ws = wb['경정 내용']; fac_sum = 0; in_fac = False; amt06 = None
        for rr in ws.iter_rows(values_only=True):
            if rr and rr[0] == '돌려받을 세액(원)': amt06 = rr[1]
            if rr and rr[0] == '3. 시설별 내역 — 무엇을 공제로 옮기나': in_fac = True; continue
            if in_fac and rr and len(rr) > 2 and rr[0] and rr[0] != '시설' and isinstance(rr[2], (int, float)): fac_sum += rr[2]
        if amt06 != c['amt']: issue(q, f'06 돌려받을 세액 {amt06} ≠ 카드')
        ws = wb['세금계산서별 근거']; rs = 0; hdr = None
        for rr in ws.iter_rows(values_only=True):
            if hdr is None:
                if rr and rr[0] == '작성일자': hdr = list(rr)
                continue
            if not rr or rr[0] is None: continue
            rec = dict(zip(hdr, rr)); v = rec.get('공제로 옮기는 세액'); 
            if isinstance(v, (int, float)): rs += v
            desc = str(rec.get('품목·사업명') or ''); sup = str(rec.get('공급자') or '')
            if re.search(r'업무추진|간담회|승용|유류|주유|보험료|여비|출장|포상|인건비|급여|보상금|상품권|경조|화환|기념품|선물|회식|격려|워크숍|연수|교육비|강사|출연|보조금|위탁금|대행사업비|분담금|부담금|전기요금|전력|가스|통신|요금', desc):
                issue(q, f'근거 줄 살펴볼 적요: [{sup}] {desc[:70]} → {v}')
        if rs != c['amt']: issue(q, f'06 세금계산서별 근거 합 {rs} ≠ 카드 {c["amt"]}')
        # 시설별 합 should equal 04+04b? facility claim sum == card
        if fac_sum and round(fac_sum) != c['amt']: issue(q, f'06 시설별 합 {fac_sum} ≠ 카드')
    print(f'{q}: 카드 {c["amt"]:,} 04 {s04:,} 04b {s04b:,} 음수줄 {neg} D-{c["d"]}')
print('ISSUES', len(issues))
