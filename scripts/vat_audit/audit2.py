import sys, os, re, csv, glob, subprocess, datetime, math
import openpyxl
ROOT = sys.argv[1]
def num(s):
    s = re.sub(r'[^\d\-△]', '', str(s)).replace('△', '-')
    return int(s) if s not in ('', '-') else None
issues = []
def issue(q, m): issues.append((q, m)); print(f'[{q[:16]}] {m}')
def _pkg_day():
    # 꾸러미를 만든 날(00_분기별_목록.txt 첫 줄의 (YYYY-MM-DD)) — D-day 는 그날 기준으로 찍힌다
    try:
        m = re.search(r'\((\d{4})-(\d{2})-(\d{2})\)', open(os.path.join(ROOT, '00_분기별_목록.txt'), encoding='utf-8').readline())
        if m: return datetime.date(*map(int, m.groups()))
    except OSError: pass
    return datetime.date.today()
TODAY = _pkg_day()
def kdate(s):
    m = re.match(r'(\d{4})\. (\d{1,2})\. (\d{1,2})\.', s.strip()); return datetime.date(*map(int, m.groups())) if m else None
def biz_day(d):
    while d.weekday() >= 5: d += datetime.timedelta(days=1)
    return d
for q in sorted(os.listdir(ROOT)):
    d = os.path.join(ROOT, q)
    if not os.path.isdir(d): continue
    m = re.match(r'(\d{4})년_(\d)분기_제(\d)기_(예정|확정)\((\d+)-(\d+)월\)', q); y, qn, half, kind, m1, m2 = int(m[1]), int(m[2]), int(m[3]), m[4], int(m[5]), int(m[6])
    files = os.listdir(d); txt = subprocess.run(['pdftotext', '-layout', os.path.join(d, [f for f in files if f.endswith('.pdf')][0]), '-'], capture_output=True, text=True).stdout
    t00 = open(os.path.join(d, [f for f in files if f.startswith('00_')][0]), encoding='utf-8').read()
    # 7. 법정신고일 / 경정청구 기한
    ld = re.search(r'⑦ 법정신고일\s+(\d{4}\. \d{1,2}\. \d{1,2}\.)', txt); fd = re.search(r'⑧ 최초신고일\s+(\d{4}\. \d{1,2}\. \d{1,2}\.)', txt)
    exp_due = biz_day(datetime.date(y, m2 + 1 if m2 < 12 else 1, 25) if m2 < 12 else datetime.date(y + 1, 1, 25))
    if not ld or kdate(ld[1]) != exp_due: issue(q, f'⑦ 법정신고일 {ld and ld[1]} ≠ 기대 {exp_due}')
    if fd and ld and kdate(fd[1]) > kdate(ld[1]): issue(q, f'⑧ 최초신고일 {fd[1]} 이 법정신고일 뒤')
    # 경정청구 기한 = 그 과세기간 확정신고기한 + 5년
    fin = biz_day(datetime.date(y + (1 if half == 2 else 0), 1 if half == 2 else 7, 25)); exp_claim = datetime.date(fin.year + 5, fin.month, fin.day)
    cd = re.search(r'경정청구 기한: (\d{4}\. \d{1,2}\. \d{1,2}\.) \(D-(\d+)\)', t00)
    if not cd: issue(q, '00 경정청구 기한 못 읽음')
    else:
        if kdate(cd[1]) != exp_claim: issue(q, f'경정청구 기한 {cd[1]} ≠ 기대 {exp_claim}(확정신고기한+5년)')
        if int(cd[2]) != (kdate(cd[1]) - TODAY).days: issue(q, f'D-{cd[2]} ≠ {(kdate(cd[1]) - TODAY).days}')
    # 1. 22호 사유별 줄: 경정 후 ≤ 당초, 사유 ⑥ 토지/⑤ 면세 줄에서 뺀 것은 없는지(②에서만 빼는 설계)
    for ln in txt.split('\n'):
        mm = re.match(r'\s*([①-⑧]) (.+?)\s{2,}([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]*)\s*([\d,]+)\s+([\d,]+)\s*$', ln)
        if mm:
            no, name, c0, a0, t0, c1, a1, t1 = mm.groups()
            if num(t1) > num(t0): issue(q, f'22호 {no}{name[:12]} 경정 후 {t1} > 당초 {t0}')
            if num(t1) < num(t0) and no != '②': issue(q, f'22호 {no}{name[:12]} 줄에서 뺌 {t0}→{t1} (② 외)')
    # 4/6/11/12. 06 세금계산서별 근거
    fx = [f for f in files if f.startswith('06')]
    wb = openpyxl.load_workbook(os.path.join(d, fx[0]), read_only=True); ws = wb['세금계산서별 근거']; hdr = None; n = 0; neg = 0; rates = {}
    # facility 과세 몫 from 경정 내용
    fshare = {}; on = False
    for rr in wb['경정 내용'].iter_rows(values_only=True):
        if rr and rr[0] == '3. 시설별 내역 — 무엇을 공제로 옮기나': on = True; continue
        if on and rr and len(rr) > 6 and rr[0] and rr[0] != '시설': 
            s = str(rr[6]); mm = re.match(r'([\d.]+)%', s); fshare[rr[0]] = float(mm[1]) / 100 if mm else (1.0 if s.startswith('전액') else None)
    for rr in ws.iter_rows(values_only=True):
        if hdr is None:
            if rr and rr[0] == '작성일자': hdr = list(rr)
            continue
        if not rr or rr[0] is None: continue
        r = dict(zip(hdr, rr)); n += 1
        dd = str(r['작성일자']); amt, tax, cl = r['공급가액'], r['세액'], r['공제로 옮기는 세액']
        if not (f'{y}-{m1:02d}' <= dd[:7] <= f'{y}-{m2:02d}'): issue(q, f'작성일자 {dd} 분기 밖: {r["공급자"]} {r["품목·사업명"][:30]}')
        if tax < 0: neg += 1
        if amt and tax and abs(abs(tax) - abs(amt) * 0.1) > max(2, abs(amt) * 0.002): issue(q, f'세액≠공급가액 10%: {r["공급자"]} 공급가액 {amt} 세액 {tax} :: {str(r["품목·사업명"])[:40]}')
        if abs(cl) > abs(tax) + 1: issue(q, f'공제 몫 {cl} > 세액 {tax}: {r["공급자"]}')
        lab = str(r['판정']); mm = re.search(r'과세 몫 ([\d.]+)%', lab)
        if '합계표 세액 안에서' in lab: continue
        if mm:
            rate = float(mm[1]) / 100
            if abs(cl - math.floor(tax * rate)) > max(3, abs(tax) * 0.006): issue(q, f'공제 몫 {cl} ≠ 세액 {tax}×{rate}: {r["공급자"]} {lab[:40]}')
        elif '전액 공제' in lab:
            if cl != tax: issue(q, f'전액 공제인데 {cl} ≠ 세액 {tax}: {r["공급자"]}')
        else: issue(q, f'판정 글 해석 불가: {lab[:60]}')
        fs = fshare.get(r['시설'])
        if fs is not None and mm and abs(rate - fs) > 0.0051 and '공급가액 비율' not in lab: issue(q, f'줄 과세 몫 {rate} ≠ 시설 과세 몫 {fs}: {r["시설"][:20]} {lab[:30]}')
    # 9. 공종분류표 집계
    for f in glob.glob(os.path.join(d, '첨부_준공내역서', '*공종분류*.csv')):
        rows = list(csv.reader(open(f, encoding='utf-8-sig'))); area = eff = None; sums = {}; lines = {}; mode = 0; wall_in = False
        for r in rows:
            if not r: continue
            if r[0] == '과세 면적 비율': area = float(r[1].rstrip('%')) / 100
            elif r[0] == '공종을 나눈 뒤 공제 몫': eff = float(r[1].rstrip('%')) / 100
            elif r[0] == '분류': mode = 1; continue
            elif r[0] == '공종': mode = 2; continue
            elif mode == 1 and len(r) >= 2 and r[1].lstrip('-').isdigit():
                sums[r[0]] = int(r[1])
                # 옹벽·석축: 준공도면으로 확인돼 공제 몫에 넣은 판(뜻에 '공제' — '공제 안 함'·'넣지 않음' 아님)
                if r[0] == 'wall' and len(r) > 2 and '공제' in r[2] and '공제 안' not in r[2] and '넣지 않' not in r[2]: wall_in = True
            elif mode == 2 and len(r) >= 3 and r[2].lstrip('-').isdigit(): lines[r[1]] = lines.get(r[1], 0) + int(r[2])
        label_of = {'과세 시설 전용 — 전액 공제': 'tax', '같이 쓰는 공종 — 과세 면적 비율': 'common', '무료 구역 전용 — 공제 안 함': 'free', '간접비 — 직접공사비 비율대로': 'ovh'}
        for lab, v in lines.items():
            k = label_of.get(lab) or ('land' if lab.startswith('토지') else 'wall' if lab.startswith('옹벽') else 'civil' if lab.startswith('건물 건립') else 'skip' if lab.startswith('관급') else lab)
            if abs(sums.get(k, 0) - v) > 2: issue(q, f'공종분류 {os.path.basename(f)[12:30]} {k} 요약 {sums.get(k)} ≠ 줄 합 {v}')
        direct = sum(v for k, v in sums.items() if k not in ('ovh', 'skip')); ded = sums.get('tax', 0) + (sums.get('common', 0) + (sums.get('wall', 0) if wall_in else 0)) * area
        if direct: 
            calc = ded / direct   # 간접비는 직접공사비 비율대로 → 비율 불변
            if abs(calc - eff) > 0.0006: issue(q, f'공종분류 {os.path.basename(f)[12:30]} 공제 몫 {eff} ≠ 계산 {calc:.4f} (tax+(common[+wall])×area)/직접비')
    print(f'{q[:28]} 근거 {n}줄 음수 {neg} 시설몫 {len(fshare)}')
print('ISSUES2', len(issues))
