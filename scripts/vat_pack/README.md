# 분기 묶음 만들기 (scripts/vat_pack)

2026-12-20 운영자 '그렇게해'(앱 평가 — "다른 사람도 명령 한 줄로 다시 만들 수 있게"). 화면(/vat/review/)에 기관 자료를 올려
분기별 경정청구 서류 묶음을 내려받고, 이전 판과 줄마다 대조하고, 점검하고, 카톡으로 보낼 분기별 zip 과 공사별 공제 근거 엑셀을 만든다.

## 한 줄로

```bash
VAT_LOCAL_GOVS=~/local/local_govs.json GONGSA_LOCAL=~/local/gongsa_local.json \
  scripts/vat_pack/run.sh suseong ~/자료 ~/결과/새판 ~/결과/이전판
```

- 처음 한 번: `npm ci`, Playwright(`npm i --no-save playwright && npx playwright install chromium`), `pip install openpyxl xlrd pyyaml`, `pdftotext`(poppler-utils).
- 걸리는 시간: 빌드 3분 + 화면 계산 5~10분 + 점검 몇 분.

## 자료 폴더(있는 것만, 이 순서로 올림)

| 폴더 | 무엇 |
|---|---|
| `works/` | 준공내역서(xls·xlsx·hwpx) |
| `filed/` | 당초 부가가치세 신고서 PDF(파일 이름에 `2022년 1기 예정` 처럼 연도·기·예정/확정) |
| `ehojo/` | e호조 지출 자료(txt·xls·xlsx) — `filed/` 와 한 번에 올림 |
| `list/` | 홈택스 매입 명세서 목록(xlsx) |
| `hometax/` | 홈택스 매입 전자세금계산서 목록(xls, 6개씩 나눠 올림) |
| `fee/` | 시설 사용료 실적표(xlsx) |

## 결과 폴더

| 파일 | 무엇 |
|---|---|
| `분기_묶음.zip`, `z/` | 화면에서 내려받은 전체 묶음과 푼 것 |
| `live.log` | 화면 요약(합계·분기 카드·할 일). 화면 오류가 나면 끝 코드 3 |
| `rows.pkl`, `rowdiff.txt` | 06 세금계산서 줄 모음, 이전 판과 바뀐 줄 |
| `check.txt` | 점검 결과(아래). 마지막 줄 `틀린 것 0` 이 정상 |
| `zq/` | 분기별 zip(`01_<분기>.zip` …)과 00 안내 파일 — 원본과 바이트 대조 끝난 것 |
| `zb/` | `zq/` 전체를 380MB 안쪽 묶음 몇 개로(`<지자체>_경정청구_전체분기_1of3(01-07번).zip` …) — 메일·대화창 올리기 한도에 걸리지 않게. 묶음마다 00 파일을 넣고 맨 위 폴더 이름이 같아 한곳에 풀면 한 폴더에 모임. 한글 이름은 UTF-8 표시를 붙여 윈도우 탐색기에서 빈 폴더로 보이지 않음(`zip` 명령으로 다시 묶지 말 것) |
| `바뀐_분기.txt`, `zq_changed/` | 이전 결과 폴더를 주었을 때만 — 분기마다 내용(txt·csv 글자, PDF 글자, 엑셀 칸 값, zip 안 CRC, 만든 날은 빼고)을 견줘 바뀐 분기와 바뀐 파일, 그 분기 zip 만(00 목록 함께). 보낸 뒤 자료가 바뀌면 이것만 다시 보낸다 |
| `공사별_공제근거.xlsx` | `data/vat/gongsa/<지자체>.yml` 이 있을 때만 — 세무서 제출용 공사별 근거 |

## 따로 돌리기

```bash
python3 -I scripts/vat_pack/rows.py <푼 폴더> <rows.pkl>
python3 -I scripts/vat_pack/rowdiff.py <이전 rows.pkl> <새 rows.pkl>
python3 -I scripts/vat_pack/check.py <푼 폴더> --filed <신고서 PDF 폴더> --hometax <홈택스 xls 폴더>
python3 -I scripts/vat_pack/pack.py <푼 폴더> <zip 폴더>
python3 -I scripts/vat_pack/qdiff.py <이전 z> <이번 z> <이번 zq> <결과 폴더>
python3 -I scripts/vat_pack/gongsa_xlsx.py <푼 폴더> data/vat/gongsa/<지자체>.yml <출력.xlsx> [--local <json>]
```

## 점검(check.py)이 보는 것

1. 묶음 안: 00 안내의 돌려받을 세액 = 01 PDF 사유서 = ⑨ 차이 + 카드(04b), 06 합계 = 04 + 04b
2. 당초 신고서: 01 PDF 의 「당초」 칸 = 실제 신고서 숫자, 경정 칸 산식((16)·(18)·㉰·(30))
3. 매입처별(04) = 06 세금계산서 줄을 사업자번호로 묶은 합(세금계산서·카드가 함께 있는 매입처는 1의 전체 합계로)
4. 본문·06·근거 요약에 인용한 법령 조문·판례 번호가 07 근거 압축에 들어 있음
5. 세금계산서: 홈택스 목록에 있음·작성일자 같음·분기 안·공제 ≤ 세액·두 분기에 겹치지 않음·취소분 아님

## 지킬 것

- 자료·결과 폴더, `VAT_LOCAL_GOVS`·`GONGSA_LOCAL` 파일은 저장소에 넣지 않는다(기관 자료·사업자번호·내역서 금액).
- `data/vat/gongsa/*.yml` 에는 면적·길이·개수·비율·날짜만. 금액이 든 설명은 `--local` 로 덧씌운다.
- 코드에는 지자체 이름을 쓰지 않는다(시설 이름은 yml 에만).
