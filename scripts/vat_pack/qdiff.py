"""바뀐 분기만 골라내기 — 이전 판(z/)과 이번 판(z/)을 분기 폴더마다 내용으로 견준다(운영자 2026-12-20 「그렇게 해」, 업그레이드 1).
사용: python3 -I scripts/vat_pack/qdiff.py <이전 z> <이번 z> <이번 zq> <결과 폴더>
  견주는 것: txt·csv 글자, PDF 글자(pdftotext), 엑셀 칸 값(모든 시트), zip 안 파일 CRC, 그 밖은 바이트.
  만든 날(각 판의 오늘 날짜)은 지우고 견준다 — 날만 다른 분기는 바뀌지 않은 것.
  결과: <결과 폴더>/바뀐_분기.txt, <결과 폴더>/zq_changed/(바뀐 분기 zip 만, 00 목록 파일 함께)"""
import sys, os, re, zipfile, subprocess, datetime, shutil
from concurrent.futures import ThreadPoolExecutor
import warnings, openpyxl
warnings.filterwarnings('ignore', module='openpyxl')

prev, cur, zq, out = sys.argv[1:5]

def quarters(z):
    return sorted(d for d in os.listdir(z) if d.startswith('20') and os.path.isdir(os.path.join(z, d)))

def today_of(z):
    p = os.path.join(z, '00_분기별_목록.txt')
    for q in [p] + [os.path.join(z, d, f) for d in quarters(z)[:1] for f in os.listdir(os.path.join(z, d)) if f.startswith('00')]:
        try: m = re.search(r'\((\d{4})-(\d{2})-(\d{2})(?:\s*작성)?\)', open(q, encoding='utf-8-sig').read(4000))
        except (OSError, UnicodeDecodeError): m = None
        if m: return datetime.date(*map(int, m.groups()))
    t = os.path.getmtime(p) if os.path.exists(p) else os.path.getmtime(z)
    return datetime.date.fromtimestamp(t)

def date_rx(d):
    y, m, dd = d.year, d.month, d.day
    return re.compile(rf'{y}\s*[-.년]\s*0?{m}\s*[-.월]\s*0?{dd}\s*[.일]?')

RX = {prev: date_rx(today_of(prev)), cur: date_rx(today_of(cur))}

def norm(side, s):
    return re.sub(r'D-\d+', 'D-n', RX[side].sub('<오늘>', s))   # 기한까지 남은 날도 만든 날 따라 달라짐

def sig(side, path):
    ext = os.path.splitext(path)[1].lower()
    try:
        if ext in ('.txt', '.csv'):
            b = open(path, 'rb').read()
            for enc in ('utf-8-sig', 'cp949'):
                try: return norm(side, b.decode(enc))
                except UnicodeDecodeError: pass
            return b
        if ext == '.pdf':
            r = subprocess.run(['pdftotext', '-layout', path, '-'], capture_output=True, timeout=300)
            return norm(side, r.stdout.decode('utf-8', 'replace'))
        if ext == '.xlsx':
            wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
            return norm(side, repr([(ws.title, [tuple(r) for r in ws.iter_rows(values_only=True)]) for ws in wb.worksheets]))
        if ext == '.zip':
            with zipfile.ZipFile(path) as z:
                return sorted((i.filename, i.CRC, i.file_size) for i in z.infolist())
    except Exception as e:  # 못 읽으면 바이트로
        print('  (읽기 실패 — 바이트로 견줌)', path, e, file=sys.stderr)
    return open(path, 'rb').read()

def files(base):
    return {os.path.relpath(os.path.join(r, f), base): os.path.join(r, f) for r, _, fs in os.walk(base) for f in fs}


def compare(q):
    a, b = os.path.join(prev, q), os.path.join(cur, q)
    if not os.path.isdir(a): return q, ['새 분기']
    fa, fb = files(a), files(b); why = []
    for k in sorted(set(fa) - set(fb)): why.append(f'빠진 파일 {k}')
    for k in sorted(set(fb) - set(fa)): why.append(f'새 파일 {k}')
    for k in sorted(set(fa) & set(fb)):
        if open(fa[k], 'rb').read() == open(fb[k], 'rb').read(): continue
        if sig(prev, fa[k]) != sig(cur, fb[k]): why.append(f'내용 바뀜 {k}')
    return q, why

QC, QP = quarters(cur), quarters(prev)
with ThreadPoolExecutor(max_workers=os.cpu_count() or 4) as ex:
    res = dict(ex.map(compare, QC))
gone = [q for q in QP if q not in QC]
changed = [q for q in QC if res[q]]

os.makedirs(out, exist_ok=True)
dst = os.path.join(out, 'zq_changed')
if os.path.isdir(dst): shutil.rmtree(dst)
os.makedirs(dst)
zips = {re.sub(r'^\d+_', '', os.path.splitext(f)[0]): f for f in os.listdir(zq) if f.endswith('.zip')}
for q in changed:
    if q in zips: shutil.copy2(os.path.join(zq, zips[q]), os.path.join(dst, zips[q]))
for f in os.listdir(cur):
    if f.startswith('00') and os.path.isfile(os.path.join(cur, f)): shutil.copy2(os.path.join(cur, f), os.path.join(dst, f))

L = [f'바뀐 분기 {len(changed)}개 / 전체 {len(QC)}개' + (f' · 없어진 분기 {len(gone)}개' if gone else '')]
for q in changed:
    L.append(f'■ {q}'); L += [f'   - {w}' for w in res[q][:20]]
    if len(res[q]) > 20: L.append(f'   … 외 {len(res[q]) - 20}개')
for q in gone: L.append(f'■ {q} — 이번 판에 없음(청구할 금액이 없어졌을 수 있음)')
if not changed and not gone: L.append('모든 분기 내용이 이전 판과 같습니다 — 다시 보낼 것 없음.')
open(os.path.join(out, '바뀐_분기.txt'), 'w', encoding='utf-8').write('\n'.join(L) + '\n')
print('\n'.join(L))
