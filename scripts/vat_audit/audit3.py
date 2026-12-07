import sys, os, re, csv, glob, subprocess, zipfile, collections
import openpyxl
ROOT, UP3 = sys.argv[1], sys.argv[2]
def num(s):
    s = re.sub(r'[^\d\-△]', '', str(s)).replace('△', '-'); return int(s) if s not in ('', '-') else None
issues = []
def issue(q, m): issues.append((q, m)); print(f'[{q[:16]}] {m}')
# 합계표 per 반기: sreg -> (n, amt, tax)
HT = {}
for f in glob.glob(os.path.join(UP3, '*.xlsx')):
    m = re.search(r'(\d{4})년 (\d)기', os.path.basename(f)); k = f'{m[1]}-{m[2]}'
    wb = openpyxl.load_workbook(f, read_only=True); ws = wb.worksheets[0]; d = {}
    for rr in ws.iter_rows(values_only=True):
        if rr and len(rr) > 6 and isinstance(rr[1], str) and re.fullmatch(r'\d{3}-\d{2}-\d{5}', rr[1]) and isinstance(rr[4], (int, float)) and re.fullmatch(r'[\d,]+', str(rr[3])):
            d[rr[1]] = (int(str(rr[3]).replace(',', '')), rr[4], rr[5], rr[2])
    HT[k] = d
print('합계표 반기', sorted(HT))
seen_ap = {}; seen_tuple = collections.Counter(); per_half = collections.defaultdict(lambda: collections.defaultdict(lambda: [0, 0, 0]))
for q in sorted(os.listdir(ROOT)):
    d = os.path.join(ROOT, q)
    if not os.path.isdir(d): continue
    m = re.match(r'(\d{4})년_(\d)분기_제(\d)기', q); y, half = m[1], m[3]; hk = f'{y}-{half}'
    files = os.listdir(d)
    txt = subprocess.run(['pdftotext', '-layout', os.path.join(d, [f for f in files if f.endswith('.pdf')][0]), '-'], capture_output=True, text=True).stdout
    # 04 csv vs pdf header
    rows = list(csv.DictReader(open(os.path.join(d, [f for f in files if f.startswith('04_')][0]), encoding='utf-8-sig')))
    n_sup = len(rows); n_cnt = sum(int(r['매수']) for r in rows); s_amt = sum(num(r['공급가액']) for r in rows); s_tax = sum(num(r['세액']) for r in rows)
    mm = re.search(r'이번 청구의 근거 세금계산서 전체\s+(\d+)\s+(\d+)\s+([\d,]+)\s+([\d,]+)', txt)
    if not mm: issue(q, '04 PDF 합계 줄 못 읽음')
    elif (int(mm[1]), int(mm[2]), num(mm[3]), num(mm[4])) != (n_sup, n_cnt, s_amt, s_tax): issue(q, f'04 PDF 합계 {mm.groups()} ≠ CSV ({n_sup},{n_cnt},{s_amt},{s_tax})')
    # 당초 (10)+(12) in 04 vs 02
    m10 = re.search(r'당초 신고 세금계산서 수취분 \(10\)\+\(12\)\s+([\d,]+)\s+([\d,]+)', txt); r10 = re.search(r'\(10\) 세금계산서 수취분 — 일반매입\s+([\d,]+)\s+([\d,]+)', txt); r12 = re.search(r'\(12\) 세금계산서 수취분 — 고정자산 매입\s+([\d,]+)\s+([\d,]+)', txt)
    if m10 and r10 and r12 and (num(m10[1]) != num(r10[1]) + num(r12[1]) or num(m10[2]) != num(r10[2]) + num(r12[2])): issue(q, f'04 당초 (10)+(12) {m10.groups()} ≠ 02 {r10.groups()}+{r12.groups()}')
    for r in rows:
        sreg = r['매입처 사업자등록번호']
        if not re.fullmatch(r'\d{3}-\d{2}-\d{5}', sreg): issue(q, f'04 사업자등록번호 형식: {sreg} {r["상호"]}')
        p = per_half[hk][sreg]; p[0] += int(r['매수']); p[1] += num(r['세액']); p[2] += num(r['공제로 옮기는 세액'])
    # 04b csv vs pdf
    f4b = [f for f in files if f.startswith('04b')]
    if f4b:
        rb = list(csv.DictReader(open(os.path.join(d, f4b[0]), encoding='utf-8-sig')))
        mb = re.search(r'이번 청구의 근거 카드 매출전표 전체(?:[^\n]*\n){0,2}[^\d\n]*?(\d+)\s+(\d+)\s+([\d,]+)\s+([\d,]+)', txt)
        tot = (len(rb), sum(int(r['건수']) for r in rb), sum(num(r['공급가액']) for r in rb), sum(num(r['세액']) for r in rb))
        if not mb: issue(q, '04b PDF 합계 못 읽음')
        elif (int(mb[1]), int(mb[2]), num(mb[3]), num(mb[4])) != tot: issue(q, f'04b PDF 합계 {mb.groups()} ≠ CSV {tot}')
    # 06 rows: dup check
    wb = openpyxl.load_workbook(os.path.join(d, [f for f in files if f.startswith('06')][0]), read_only=True); ws = wb['세금계산서별 근거']; hdr = None; local = collections.Counter(); local_sup = {}
    for rr in ws.iter_rows(values_only=True):
        if hdr is None:
            if rr and rr[0] == '작성일자': hdr = list(rr)
            continue
        if not rr or rr[0] is None: continue
        r = dict(zip(hdr, rr)); ap = r.get('승인번호')
        if ap:
            if not re.fullmatch(r'\d{8}[0-9a-zA-Z]{16}', str(ap)): issue(q, f'승인번호 형식: {ap}')
            if ap in seen_ap and seen_ap[ap] != q: issue(q, f'승인번호 중복(다른 분기 {seen_ap[ap][:12]}): {ap} {r["공급자"]} {r["세액"]}')
            local[ap] += 1; seen_ap[ap] = q; local_sup.setdefault(ap, set()).add(r['공급자 사업자등록번호'])
        t = (str(r['작성일자']), r['공급자 사업자등록번호'], r['공급가액'], r['세액'], str(r['품목·사업명'])[:40]); seen_tuple[t] += 1
    for ap, c in local.items():
        if len(local_sup[ap]) > 1: issue(q, f'같은 승인번호가 여러 업체에 {c}번: {ap} {sorted(local_sup[ap])}')
        elif c > 1: print(f'  [{q[:12]}] 같은 세금계산서를 나눠 지급한 줄 {c}개(같은 업체): {ap}')
    # 증빙 목록 vs 07 zip
    z7 = [f for f in files if f.startswith('07')]
    if z7:
        names = set(os.path.basename(n) for n in zipfile.ZipFile(os.path.join(d, z7[0])).namelist()); att = set(os.listdir(os.path.join(d, '첨부_준공내역서'))) if '첨부_준공내역서' in files else set()
        for rr in wb['증빙 목록'].iter_rows(values_only=True):
            if rr and rr[0] and rr[0] != '증빙' and isinstance(rr[1], str) and ('압축파일' in rr[1] or '첨부_준공내역서' in rr[1]):
                if rr[0] not in names and rr[0] not in att: issue(q, f'증빙 목록의 파일이 07·첨부 폴더에 없음: {rr[0]}')
    print(q[:28], '04 업체', n_sup, '매수', n_cnt)
for t, c in seen_tuple.items():
    if c > 1: issue('전체', f'같은 (작성일자·공급자·금액·적요) 줄 {c}번: {t}')
# 04 per 반기 vs 합계표
for hk, d in sorted(per_half.items()):
    H = HT.get(hk)
    if not H: print(hk, '합계표 없음'); continue
    for sreg, (n, tax, claim) in d.items():
        h = H.get(sreg)
        if not h: issue(hk, f'합계표에 없는 업체가 04에: {sreg} 세액 {tax}'); continue
        if tax > h[2] + 1: issue(hk, f'04 세액 {tax} > 합계표 세액 {h[2]}: {h[3]}')
        if n > h[0]: issue(hk, f'04 매수 {n} > 합계표 매수 {h[0]}: {h[3]}')
print('ISSUES3', len(issues))
