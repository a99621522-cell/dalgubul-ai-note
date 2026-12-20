"""분기 폴더마다 zip 하나(카톡으로 보내기 좋게) — 01_<분기>.zip … 그리고 원본과 바이트 단위로 대조.
사용: python3 -I scripts/vat_pack/pack.py <푼 폴더> <출력 폴더>
zip 안 이름은 UTF-8(한글 이름 깨짐 없음)·NFC, 맨 위 폴더는 분기 이름 하나."""
import sys, os, zipfile, unicodedata
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
qs = sorted(d for d in os.listdir(src) if d.startswith('20') and os.path.isdir(os.path.join(src, d)))
bad = 0
for n, q in enumerate(qs, 1):
    zp, base = os.path.join(out, f'{n:02d}_{q}.zip'), os.path.join(src, q)
    with zipfile.ZipFile(zp, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        z.write(base, q + '/')
        for r, ds, fs in os.walk(base):
            ds.sort()
            for d in ds: p = os.path.join(r, d); z.write(p, os.path.join(q, os.path.relpath(p, base)) + '/')
            for f in sorted(fs): p = os.path.join(r, f); z.write(p, os.path.join(q, os.path.relpath(p, base)))
    zf = zipfile.ZipFile(zp); infos = [i for i in zf.infolist() if not i.is_dir()]
    names = {i.filename.split('/', 1)[1]: i for i in infos}
    orig = {os.path.relpath(os.path.join(r, f), base): os.path.join(r, f) for r, _, fs in os.walk(base) for f in fs}
    ok = (set(names) == set(orig) and all(zf.read(names[k]) == open(orig[k], 'rb').read() for k in orig)
          and all(i.flag_bits & 0x800 or i.filename.isascii() for i in infos) and all(unicodedata.is_normalized('NFC', i.filename) for i in infos)
          and {i.filename.split('/')[0] for i in infos} == {q} and zf.testzip() is None)
    bad += not ok
    print(os.path.basename(zp), f'{os.path.getsize(zp) / 1e6:.0f}MB', len(infos), '파일', '대조 OK' if ok else '대조 틀림')
print('분기', len(qs), '| 틀림', bad); sys.exit(1 if bad else 0)
