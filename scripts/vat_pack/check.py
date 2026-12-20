"""분기 묶음 전체 점검 — 신고서 칸 산식·04/04b/06 합계·법령 첨부·세금계산서 대조. 틀린 것만 보이고 마지막에 건수.
사용: python3 -I scripts/vat_pack/check.py <푼 폴더> [--filed <당초 신고서 PDF 폴더>] [--hometax <홈택스 매입 전자세금계산서 목록 xls 폴더>]
  ① 묶음 안 대조: 00 안내 돌려받을 세액 = 01 PDF 사유서 = ⑨ 차이 + 카드(04b) − 매출세액 증가(빠진 매출을 함께 넣은 분기), 06 = 04 + 04b
  ② 당초 신고서(--filed): 01 PDF 「당초」 칸이 실제 신고서 숫자와 같은지, 경정 칸 산식((16)·(18)·㉰·(30))
  ③ 매입처별(04) = 06 세금계산서 줄을 사업자번호로 묶은 합
  ④ 본문에 인용한 법령 조문·판례 번호가 07 근거 압축에 들어 있는지
  ⑤ 세금계산서(--hometax): 승인번호가 홈택스 목록에 있고 작성일자 같음, 분기 안, 공제 ≤ 세액, 여러 분기에 두 번 넣지 않음, 취소분 아님"""
import sys, os, re, csv, glob, zipfile, subprocess, tempfile, collections, datetime, warnings
import openpyxl
warnings.filterwarnings('ignore')
args = sys.argv[1:]; Z = args[0]
opt = lambda k: args[args.index(k) + 1] if k in args else None
FILED, HT = opt('--filed'), opt('--hometax')
N = lambda s: int(str(s).replace(',', '') or 0) if s not in (None, '') else 0
QS = sorted(d for d in glob.glob(os.path.join(Z, '20*')) if os.path.isdir(d))
TMP = tempfile.mkdtemp(prefix='vatchk_')
def pdftxt(p):
    o = os.path.join(TMP, f'{abs(hash(p))}.txt'); subprocess.run(['pdftotext', '-layout', p, o], check=True); return open(o).read()
from concurrent.futures import ThreadPoolExecutor
with ThreadPoolExecutor(os.cpu_count() or 4) as ex:   # 01 PDF 가 커서 글자 뽑기가 오래 걸림 — 분기마다 동시에
    PDF = dict(zip((os.path.basename(d) for d in QS), ex.map(lambda d: pdftxt(glob.glob(os.path.join(d, '01_*.pdf'))[0]), QS)))
def rows06(d):
    rows = list(openpyxl.load_workbook(glob.glob(os.path.join(d, '06_*.xlsx'))[0], read_only=True, data_only=True)['세금계산서별 근거'].iter_rows(values_only=True))
    h = next(i for i, r in enumerate(rows) if r and '시설' in r and '판정' in r); H = rows[h]
    return {k: H.index(k) for k in H if k}, [r for r in rows[h + 1:] if r and r[H.index('공급자')]]
def csvrows(d, pat):
    g = glob.glob(os.path.join(d, pat)); return list(csv.DictReader(open(g[0], encoding='utf-8-sig'))) if g else []
def dsales(t):
    m = re.search(r'\n\(9\) 합계\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)', t); return N(m.group(4)) - N(m.group(2)) if m else 0
bad = collections.Counter(); out = lambda part, q, msg: (bad.update([part]), print(f'[{part}] {q} {msg}'))
total = 0
# ① 묶음 안 대조
for d in QS:
    q = os.path.basename(d); t = PDF[q]; g = open(glob.glob(os.path.join(d, '00_*.txt'))[0]).read()
    a0 = N(re.search(r'돌려받을 세액: ([\d,]+)원', g).group(1)); total += a0
    ms = re.search(r'\n돌려받을 세액\s+([\d,]+)원', t)
    if not ms or N(ms.group(1)) != a0: out('①', q, f'00 안내 {a0:,} ≠ 01 사유서 {ms and ms.group(1)}')
    s4 = sum(N(r['공제로 옮기는 세액']) for r in csvrows(d, '04_*.csv')); s4b = sum(N(r['공제로 옮기는 세액']) for r in csvrows(d, '04b_*.csv'))
    mc = re.search(r'신용카드매출전표 몫 ([\d,]+)원\(04b\)', t); card = N(mc.group(1)) if mc else 0
    if card != s4b: out('①', q, f'04b {s4b:,} ≠ 본문 카드 {card:,}')
    m9 = re.search(r'⑨ 합계 → 신고서 \(17\)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)', t)
    ds = dsales(t)   # 신고하지 않았던 매출을 함께 넣은 분기는 돌려받을 세액 = 매입 증가 − 매출세액 증가
    if m9 and N(m9.group(3)) - N(m9.group(6)) + card - ds != a0: out('①', q, f'⑨ 차이 + 카드 − 매출 증가 {ds:,} ≠ {a0:,}')
    ix, rs = rows06(d); s6 = sum(N(r[ix['공제로 옮기는 세액']]) for r in rs)
    if s6 != s4 + s4b and s6 != s4: out('①', q, f'06 {s6:,} ≠ 04 {s4:,} + 04b {s4b:,}')
# ② 당초 신고서
if FILED:
    num = lambda s: [N(x) for x in re.findall(r'-?[\d,]*\d', s) if re.fullmatch(r'-?\d{1,3}(,\d{3})*|0', x)]
    sg = lambda x: -N(x[1:]) if x.startswith('△') else N(x)
    for d in QS:
        q = os.path.basename(d); y = q[:4]; qn = int(q[6]); ki = (qn + 1) // 2; kind = '예정' if qn % 2 else '확정'
        ff = [p for p in glob.glob(os.path.join(FILED, '*.pdf')) if os.path.basename(p).startswith(y + '년') and re.search(f'{ki}기[ _]{kind}', os.path.basename(p))]
        if len(ff) != 1: out('②', q, f'당초 신고서 {len(ff)}개'); continue
        ft, t = pdftxt(ff[0]), PDF[q]; A, B = {}, {}
        for k in range(1, 19):
            m = re.search(r'\(%d\)([^\n]*)' % k, ft); A[k] = num(re.sub(r'\d+/100', '', m.group(1))) if m else []
            m = re.search(r'\n\(%d\) [^\n]*' % k, t); B[k] = num(re.sub(r'\(1[0-7]\)|\(\d\)', '', m.group(0)[5:])) if m else []
        m = re.search(r'㉰\s+([\d,]+)', ft); Ada = N(m.group(1)) if m else None
        m = re.search(r'\(30\)\s+(-?[\d,]+)', ft); A30 = N(m.group(1)) if m else None
        m = re.search(r'매출세액 \(9\) − 매입세액 \(18\)\s+(△?[\d,]+)\s+(△?[\d,]+)', t); Bda = (sg(m.group(1)), sg(m.group(2))) if m else None
        m = re.search(r'차감·가감하여 납부할 세액\(환급받을 세액\)\s+(△?[\d,]+)\s+(△?[\d,]+)', t); B30 = (sg(m.group(1)), sg(m.group(2))) if m else None
        for k in range(1, 19):
            a, b = A[k], B[k]
            if not b: out('②', q, f'({k}) 01 PDF에 없음'); continue
            if k == 11: continue
            if (len(a) == 2 and b[:2] != a) or (len(a) == 1 and a[0] not in b[:2]): out('②', q, f'({k}) 당초 {b[:2]} ≠ 신고서 {a}')
        if Bda and Bda[0] != Ada: out('②', q, f'㉰ 당초 {Bda[0]} ≠ 신고서 {Ada}')
        if B30 and B30[0] != A30: out('②', q, f'(30) 당초 {B30[0]} ≠ 신고서 {A30}')
        g = lambda k, i: B[k][i] if len(B[k]) > i else 0
        if g(10, 3) + g(12, 3) + g(13, 3) + g(14, 3) + g(15, 3) != g(16, 3): out('②', q, '(16) 경정 산식')
        if g(16, 3) - g(17, 3) != g(18, 3): out('②', q, '(18) 경정 산식')
        if Bda and g(9, 3) - g(18, 3) != Bda[1]: out('②', q, '㉰ 경정 산식')
        if B30 and B30[0] - B30[1] != g(18, 3) - g(18, 1) - dsales(t): out('②', q, '(30) 차이 ≠ (18) 증가 − (9) 증가')
# ③ 매입처별 = 06
for d in QS:
    q = os.path.basename(d); ix, rs = rows06(d); inv = collections.defaultdict(lambda: [0, 0, 0])
    cbreg = {r[[k for k in r if '사업자' in k][0]].replace('-', '') for r in csvrows(d, '04b_*.csv')}
    for r in rs:
        a = inv[str(r[ix['공급자 사업자등록번호']] or '').replace('-', '')]; a[0] += N(r[ix['공급가액']]); a[1] += N(r[ix['세액']]); a[2] += N(r[ix['공제로 옮기는 세액']])
    s4 = set()
    for r in csvrows(d, '04_*.csv'):
        reg = r['매입처 사업자등록번호'].replace('-', ''); s4.add(reg); a = inv.get(reg)
        if not a: out('③', q, f'{r["상호"][:10]} 06에 없음'); continue
        if reg in cbreg: continue   # 세금계산서와 카드가 함께 있는 매입처는 06 에서 합쳐짐 — 전체 합계는 ①에서 봄
        for i, k in ((0, '공급가액'), (1, '세액'), (2, '공제로 옮기는 세액')):
            if N(r[k]) != a[i]: out('③', q, f'{r["상호"][:10]} {k} 04 {N(r[k]):,} ≠ 06 {a[i]:,}')
# ④ 법령·판례 첨부
miss = collections.Counter()
for d in QS:
    q = os.path.basename(d); z = zipfile.ZipFile(glob.glob(os.path.join(d, '07_*.zip'))[0]); names = z.namelist()
    laws = ' '.join(n for n in names if '02_' in n); rul = ' '.join(n for n in names if '03_' in n)
    wb = openpyxl.load_workbook(glob.glob(os.path.join(d, '06_*.xlsx'))[0], read_only=True, data_only=True)
    T = re.sub(r'\s+', ' ', PDF[q] + ' ' + ' '.join(str(c) for s in wb.sheetnames if s != '판례·국세청 회신' for r in wb[s].iter_rows(values_only=True) for c in r if c)
               + ' ' + ' '.join(z.read(n).decode('utf-8', 'ignore') for n in names if n.endswith('01_근거_요약.txt')))
    for m in re.finditer(r'(부가가치세법 시행령|부가가치세법|국세기본법) 제(\d+)조(의\d+)?', T):
        art = f'제{m.group(2)}조{m.group(3) or ""}'
        if art not in laws: miss[f'{m.group(1)} {art}'] += 1
    for m in re.finditer(r'(법규과-|부가가치세과-|부가46015-|부가22601-|재소비-|서면3팀-|조심|심사부가)\s?(\d{4}[가-힣]+\d+|\d+)', T):
        if m.group(2) not in rul: miss[m.group(0)[:30]] += 1
for k, v in miss.most_common(): out('④', '', f'첨부에 없음: {k} ({v}곳)')
# ⑤ 홈택스 목록
if HT:
    import xlrd
    H, M, POS = {}, collections.defaultdict(list), collections.defaultdict(list)
    for f in glob.glob(os.path.join(HT, '*.xls')):
        s = xlrd.open_workbook(f).sheet_by_index(0)
        for i in range(s.nrows):
            r = s.row_values(i)
            if str(r[0])[:2] != '20' or not isinstance(r[16], float): continue
            ap = str(r[1]).replace('-', '').lower(); H[ap] = r; (M if r[16] < 0 else POS)[(str(r[4]), abs(round(r[16])), str(r[0])[:10])].append(ap)
    seen = collections.defaultdict(list)
    for d in QS:
        q = os.path.basename(d); y, qn = int(q[:4]), int(q[6]); lo, hi = f'{y}-{(qn - 1) * 3 + 1:02d}', f'{y}-{qn * 3:02d}'; ix, rs = rows06(d)
        for r in rs:
            c = r[ix['공제로 옮기는 세액']]
            if not c: continue
            ap = (r[ix['승인번호']] or '').lower(); t = r[ix['세액']] or 0; dt = str(r[ix['작성일자']])[:10]
            if abs(c) > abs(t) + 1: out('⑤', q, f'공제 > 세액 {dt} {r[ix["공급자"]]}')
            if not (lo <= dt[:7] <= hi): out('⑤', q, f'분기 밖 {dt} {r[ix["공급자"]]}')
            if not ap: continue
            seen[ap].append((q, t)); x = H.get(ap)
            if not x: out('⑤', q, f'홈택스 목록에 없음 {ap}'); continue
            if str(x[0])[:10] != dt: out('⑤', q, f'작성일자 다름 {ap}')
            k = (str(x[4]), abs(round(x[16])), str(x[0])[:10])
            if x[16] > 0 and len(M.get(k, [])) >= len(POS[k]): out('⑤', q, f'취소된 세금계산서 {ap}')
    for k, v in seen.items():
        if len({a for a, _ in v}) > 1: out('⑤', '', f'여러 분기에 들어감 {k} {v}')
        if k in H and sum(t for _, t in v) > H[k][16] + len(v): out('⑤', '', f'세액 초과 {k}')
print(f'분기 {len(QS)} · 돌려받을 세액 합계 {total:,}원 · 틀린 것', dict(bad) or 0)
