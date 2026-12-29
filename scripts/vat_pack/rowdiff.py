"""두 판(rows.py 결과)의 세금계산서 줄을 비교 — 공제 세액·판정·줄 수가 바뀐 줄만 보인다.
사용: python3 -I scripts/vat_pack/rowdiff.py <이전.pkl> <새.pkl>   (바뀐 줄이 없으면 '바뀐 줄 0')"""
import sys, pickle, collections
a, b = (pickle.load(open(p, 'rb')) for p in sys.argv[1:3])
key = lambda r: (r[0], r[1], r[2], r[4], r[6], r[7])   # 분기·작성일자·승인번호·공급자·공급가액·품목
A, B = collections.defaultdict(list), collections.defaultdict(list)
for r in a: A[key(r)].append(r)
for r in b: B[key(r)].append(r)
ch = []
for k in set(A) | set(B):
    xa = sum(float(r[11] or 0) for r in A.get(k, [])); xb = sum(float(r[11] or 0) for r in B.get(k, []))
    fa = A[k][0][9] if A.get(k) else '-'; fb = B[k][0][9] if B.get(k) else '-'
    if abs(xa - xb) > 0.5 or fa != fb or len(A.get(k, [])) != len(B.get(k, [])): ch.append((xb - xa, k, fa, fb, xa, xb))
print('줄', len(a), '→', len(b), '| 바뀐 줄', len(ch), '| 공제 차이', f'{round(sum(c[0] for c in ch)):,}')
for d, k, fa, fb, xa, xb in sorted(ch, key=lambda x: (x[1][0], str(x[1][1]))):
    print(f"{round(d):>12,} | {k[0][:12]} {str(k[1])[:10]} {str(k[3])[:10]} | {str(k[4])[:50]} | {str(fa)[:20]} → {str(fb)[:24]} | {xa:,.0f} → {xb:,.0f}")
