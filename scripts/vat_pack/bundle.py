"""모든 분기 zip 을 내려받기 크기 한도(기본 380MB) 안의 묶음 몇 개로 — 메일·대화창 올리기 한도(400MB)에 걸리지 않게.
사용: python3 -I scripts/vat_pack/bundle.py <zq 폴더> <출력 폴더> <묶음 이름 앞부분> [한도 MB]
묶음마다 00 안내 파일(00_·00b·00c …)을 함께 넣고, 안의 맨 위 폴더 이름은 <묶음 이름 앞부분> 하나 — 여러 묶음을 한곳에 풀면 한 폴더에 모인다.
zip 안 이름은 UTF-8 표시(flag 0x800)·NFC: 윈도우 탐색기에서 한글 이름이 비어 보이지 않게(운영자 2026-12-24 '아무것도 안보여' — zip 명령으로 만든 묶음은 표시가 없어 탐색기가 빈 폴더로 보였음).
분기 zip 은 이미 압축돼 있어 다시 압축하지 않는다(STORED)."""
import sys, os, re, zipfile, unicodedata
zq, out, stem = sys.argv[1], sys.argv[2], sys.argv[3]
lim = float(sys.argv[4] if len(sys.argv) > 4 else 380) * 2**20
os.makedirs(out, exist_ok=True)
top = unicodedata.normalize('NFC', stem)
head = sorted(f for f in os.listdir(zq) if f.startswith('00') and os.path.isfile(os.path.join(zq, f)))
qs = sorted(f for f in os.listdir(zq) if re.match(r'\d\d_', f) and f.endswith('.zip') and not f.startswith('00'))
hs = sum(os.path.getsize(os.path.join(zq, f)) for f in head)
parts, cur, sz = [], [], hs
for f in qs:
    n = os.path.getsize(os.path.join(zq, f))
    if cur and sz + n > lim: parts.append(cur); cur, sz = [], hs
    cur.append(f); sz += n
if cur: parts.append(cur)
bad = 0
for i, fs in enumerate(parts, 1):
    a, b = fs[0][:2], fs[-1][:2]
    zp = os.path.join(out, f'{stem}_{i}of{len(parts)}({a}-{b}번).zip')
    with zipfile.ZipFile(zp, 'w', zipfile.ZIP_STORED) as z:
        for f in head + fs: z.write(os.path.join(zq, f), unicodedata.normalize('NFC', f'{top}/{f}'))
    zf = zipfile.ZipFile(zp); infos = zf.infolist()
    ok = (zf.testzip() is None and [i.filename.split('/', 1)[1] for i in infos] == [unicodedata.normalize('NFC', f) for f in head + fs]
          and all(i.flag_bits & 0x800 or i.filename.isascii() for i in infos)
          and all(zf.getinfo(i.filename).file_size == os.path.getsize(os.path.join(zq, f)) for i, f in zip(infos, head + fs))
          and os.path.getsize(zp) <= lim + 2**20)
    bad += not ok
    print(os.path.basename(zp), f'{os.path.getsize(zp) / 2**20:.0f}MB', f'분기 {len(fs)}개', '대조 OK' if ok else '대조 틀림')
print('묶음', len(parts), '| 틀림', bad); sys.exit(1 if bad else 0)
