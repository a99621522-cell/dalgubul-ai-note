"""두 꾸러미(이전·이번)의 분기별 06 '세금계산서별 근거' 줄을 대조해 돌려받을 세액의 변화를 줄 단위로 보인다.
사용: python3 -I rowdiff.py <이전 폴더> <이번 폴더> [--all]
키 = 작성일자|승인번호|공급자 사업자등록번호|공급가액|세액|품목 앞 40자. 같은 키가 여러 줄이면 순서대로 짝짓는다."""
import sys, os, glob, re, collections, warnings
warnings.filterwarnings('ignore')
import openpyxl

def quarters(d):
    out = {}
    for p in sorted(glob.glob(os.path.join(d, '*분기*'))):
        if os.path.isdir(p): out[os.path.basename(p)[:12]] = p
    return out

def rows(qdir):
    f = [x for x in os.listdir(qdir) if x.startswith('06')]
    if not f: return None, {}
    wb = openpyxl.load_workbook(os.path.join(qdir, f[0]), read_only=True, data_only=True)
    ws = wb['세금계산서별 근거']; hdr = None; R = collections.defaultdict(list)
    for rr in ws.iter_rows(values_only=True):
        if hdr is None:
            if rr and rr[0] == '작성일자': hdr = list(rr)
            continue
        if not rr or rr[0] is None: continue
        r = dict(zip(hdr, rr))
        key = (str(r['작성일자']), str(r.get('승인번호') or ''), str(r['공급자 사업자등록번호']), str(r['공급가액']), str(r['세액']), str(r['품목·사업명'])[:40])
        R[key].append(r)
    tot = None
    ws0 = wb[wb.sheetnames[0]]
    for rr in ws0.iter_rows(values_only=True):
        if rr and rr[0] == '돌려받을 세액(원)': tot = int(rr[1]); break
    return tot, R

def n(x):
    try: return int(str(x).replace(',', ''))
    except: return 0

def main():
    a, b = sys.argv[1], sys.argv[2]; show_all = '--all' in sys.argv
    QA, QB = quarters(a), quarters(b); TA = TB = 0; lines = []
    for q in sorted(set(QA) | set(QB)):
        ta, RA = rows(QA[q]) if q in QA else (0, {}); tb, RB = rows(QB[q]) if q in QB else (0, {})
        ta = ta or 0; tb = tb or 0; TA += ta; TB += tb
        ch = []
        for k in set(RA) | set(RB):
            la, lb = RA.get(k, []), RB.get(k, [])
            for i in range(max(len(la), len(lb))):
                ra = la[i] if i < len(la) else None; rb = lb[i] if i < len(lb) else None
                ca = n(ra['공제로 옮기는 세액']) if ra else 0; cb = n(rb['공제로 옮기는 세액']) if rb else 0
                if ca == cb and (ra and rb and ra['판정'] == rb['판정']): continue
                r = rb or ra
                kind = '빠짐' if not rb else '새로' if not ra else '바뀜'
                ch.append((cb - ca, kind, k[0], k[1] or '-', r['공급자'], n(r['세액']), ca, cb, (rb or ra)['판정'], (ra['판정'] if ra and rb and ra['판정'] != rb['판정'] else '')))
        if tb != ta or ch:
            lines.append(f"\n[{q}] 돌려받을 세액 {ta:,} → {tb:,} ({tb - ta:+,})  줄 변화 {len(ch)}개 (줄 공제 몫 합 {sum(c[0] for c in ch):+,})")
            for c in sorted(ch, key=lambda c: abs(c[0]), reverse=True)[: None if show_all else 12]:
                d, kind, dt, ap, sup, tax, ca, cb, lab, lab0 = c
                lines.append(f"  {d:+,}  {kind}  {dt} {ap[-10:]:>10} {sup[:16]:<16} 세액 {tax:,}  공제 몫 {ca:,} → {cb:,}  {lab[:46]}" + (f"  (전: {lab0[:30]})" if lab0 else ''))
            if not show_all and len(ch) > 12: lines.append(f"  … 그 밖에 {len(ch) - 12}줄 (--all)")
    print(f"전체 돌려받을 세액 {TA:,} → {TB:,} ({TB - TA:+,})")
    print('\n'.join(lines) if lines else '바뀐 분기 없음')

main()
