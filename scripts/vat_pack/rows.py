"""분기 묶음을 푼 폴더의 06 엑셀 「세금계산서별 근거」 줄을 모두 모아 한 파일(pickle)로 — rowdiff.py 로 두 판을 줄마다 비교할 때 쓴다.
사용: python3 -I scripts/vat_pack/rows.py <푼 폴더> <출력.pkl>"""
import sys, glob, os, re, pickle, warnings
import openpyxl
warnings.filterwarnings('ignore')
Z, OUT = sys.argv[1], sys.argv[2]
allr = []
for f in sorted(glob.glob(os.path.join(Z, '20*', '06_*.xlsx'))):
    q = os.path.basename(os.path.dirname(f)); h = False
    for r in openpyxl.load_workbook(f, read_only=True, data_only=True)['세금계산서별 근거'].iter_rows(values_only=True):
        if r and r[0] == '작성일자': h = True; continue
        if h and r and r[0] and re.match(r'\d{4}-\d\d-\d\d', str(r[0])): allr.append((q,) + tuple(r[:11]))
pickle.dump(allr, open(OUT, 'wb'))
print('줄', len(allr), '공제 합계', f"{round(sum(float(x[11] or 0) for x in allr)):,}")
