#!/bin/bash
# 분기 묶음 한 번에 만들기: 빌드 → 화면에 기관 자료 올리기 → 분기 묶음 내려받기 → 풀기 → 줄 모음 → (이전 판과 줄 대조) → 점검 → 분기별 zip
# 2026-12-20 운영자 '그렇게해'(앱 평가 — 다른 사람도 명령 한 줄로 다시 만들 수 있게). 기관 자료와 결과는 저장소 밖 폴더에만 둔다.
# 사용: scripts/vat_pack/run.sh <지자체 키> <자료 폴더> <결과 폴더> [이전 결과 폴더]
#   자료 폴더(있는 것만 올림, 이 순서로):
#     works/   준공내역서(xls·xlsx·hwpx)           filed/   당초 부가세 신고서 PDF
#     ehojo/   e호조 지출 자료(txt·xls·xlsx)        list/    홈택스 매입 명세서 목록(xlsx)
#     hometax/ 홈택스 매입 전자세금계산서 목록(xls, 6개씩)   fee/     시설 사용료 실적표(xlsx)
#   환경: VAT_LOCAL_GOVS=<json>(가맹점 과세유형 등 저장소에 넣지 않는 설정), GONGSA_LOCAL=<json>(공사별 엑셀의 금액 설명), PORT(기본 4401)
#   결과 폴더: 분기_묶음.zip, z/(푼 것), rows.pkl, check.txt, zq/(분기별 zip), zb/(zq 전체를 380MB 안쪽 묶음 몇 개로), 이전 결과가 있으면 바뀐_분기.txt·zq_changed/(바뀐 분기 zip 만), 공사별_공제근거.xlsx(data/vat/gongsa/<지자체>.yml 이 있을 때)
set -euo pipefail
GOV=${1:?지자체 키}; IN=$(realpath "${2:?자료 폴더}"); OUT=${3:?결과 폴더}; PREV=${4:-}
mkdir -p "$OUT"; OUT=$(realpath "$OUT"); PORT=${PORT:-4401}
ROOT=$(cd "$(dirname "$0")/../.." && pwd); cd "$ROOT"
echo "■ 형식 검사"; npm run -s check:vat
echo "■ 빌드($GOV)"; VAT_SITE=1 VAT_GOV="$GOV" VAT_SITE_URL="http://localhost:$PORT" npm run -s build > "$OUT/build.log" 2>&1 || { tail -20 "$OUT/build.log"; exit 1; }
SITE=$(mktemp -d); mkdir -p "$SITE/vat"; cp -r dist/vat/review "$SITE/vat/review"; cp -r dist/_astro dist/fonts "$SITE/"
for f in favicon.svg vat-revenue.json vat-laws.json; do [ -f "dist/$f" ] && cp "dist/$f" "$SITE/"; done; [ -d dist/vat-expense ] && cp -r dist/vat-expense "$SITE/"
(cd "$SITE" && exec python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1) & SRV=$!; trap 'kill $SRV 2>/dev/null || true' EXIT; sleep 2
B=(); [ -d "$IN/works" ] && B+=("$IN/works"':\.(xlsx?|hwpx)$')
FE=(); for d in filed ehojo; do [ -d "$IN/$d" ] && FE+=("$IN/$d"); done; [ ${#FE[@]} -gt 0 ] && B+=("$(IFS=+; echo "${FE[*]}")"':\.(pdf|txt|xlsx?)$')   # 신고서와 지출은 한 번에(화면이 함께 맞춰 봄)
[ -d "$IN/list" ] && B+=("$IN/list"':\.xlsx$'); [ -d "$IN/hometax" ] && B+=("$IN/hometax"':\.xls$@6'); [ -d "$IN/fee" ] && B+=("$IN/fee"':\.xlsx$')
echo "■ 화면에 올리기(${#B[@]}묶음)"; node scripts/vat_pack/live.cjs "http://127.0.0.1:$PORT/vat/review/" "$OUT" "${B[@]}"
echo "■ 풀기"; rm -rf "${OUT:?}/z"; mkdir "$OUT/z"; (cd "$OUT/z" && unzip -q ../분기_묶음.zip)
echo "■ 줄 모음"; python3 -I scripts/vat_pack/rows.py "$OUT/z" "$OUT/rows.pkl"
[ -n "$PREV" ] && { echo "■ 이전 판과 줄 대조"; python3 -I scripts/vat_pack/rowdiff.py "$PREV/rows.pkl" "$OUT/rows.pkl" > "$OUT/rowdiff.txt"; head -40 "$OUT/rowdiff.txt"; }   # tee | head 는 40줄이 넘으면 SIGPIPE 로 pipefail 에 걸려 멈춘다(2026-12-24)
echo "■ 점검"; A=(); [ -d "$IN/filed" ] && A+=(--filed "$IN/filed"); [ -d "$IN/hometax" ] && A+=(--hometax "$IN/hometax")
python3 -I scripts/vat_pack/check.py "$OUT/z" "${A[@]}" | tee "$OUT/check.txt" | tail -30
echo "■ 분기별 zip"; python3 -I scripts/vat_pack/pack.py "$OUT/z" "$OUT/zq" | tail -3
for f in "$OUT"/z/00*; do [ -f "$f" ] && cp "$f" "$OUT/zq/"; done
echo "■ 내려받기 묶음(380MB 안쪽, 한글 이름 UTF-8)"; rm -rf "${OUT:?}/zb"; python3 -I scripts/vat_pack/bundle.py "$OUT/zq" "$OUT/zb" "${GOV}_경정청구_전체분기" | tail -4
[ -n "$PREV" ] && [ -d "$PREV/z" ] && { echo "■ 바뀐 분기만"; python3 -I scripts/vat_pack/qdiff.py "$PREV/z" "$OUT/z" "$OUT/zq" "$OUT" > "$OUT/qdiff.log"; head -40 "$OUT/qdiff.log"; }
if [ -f "data/vat/gongsa/$GOV.yml" ]; then echo "■ 공사별 공제 근거 엑셀"; L=(); [ -n "${GONGSA_LOCAL:-}" ] && L=(--local "$GONGSA_LOCAL")
  python3 -I scripts/vat_pack/gongsa_xlsx.py "$OUT/z" "data/vat/gongsa/$GOV.yml" "$OUT/공사별_공제근거.xlsx" "${L[@]}" | tail -c 120; echo; fi
echo "■ 끝 — $OUT"
