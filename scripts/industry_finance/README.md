# 업종별 재무 분석 엑셀

`/policy/daegu-industry-finance-analysis/` 의 엑셀을 만드는 곳. 형식 규칙은 `docs/prompts/excel_usability.md`, 공용 함수는 `scripts/xlsx_style.py`.

## 갱신 순서

1. `python3 scripts/company_report/make_xlsx.py` — 관리표(`docs/drafts/대구기업_리포트_관리표.xlsx`)와 사이트판 회사 데이터(끝에서 `make_company_book.py` 를 불러 회사 전체·산업 묶음별 시트 판 `public/files/daegu-company-data.xlsx`)
2. `python3 scripts/industry_finance/build.py` — 내부판(`docs/drafts/대구기업_업종별_재무분석_20261211.xlsx`)·공개판(`public/files/daegu-industry-finance-analysis.xlsx`)
3. `python3 scripts/industry_finance/verify.py` — 형식·합계 행·피벗·표지 구·군 고르기 검사(LibreOffice 로 다시 계산). `결과: PASS` 가 아니면 올리지 않는다
4. 숫자가 바뀌었으면 `build.py` 의 `VERSION` 과 `CHANGES`(90 바뀐 것 시트)를 고친다
5. `src/lib/reportFiles.ts` 의 `xlsxSize` 를 새 크기로

`q3_2026_notes.tsv` 는 상장 60곳 3분기 공시 발췌(수주잔고·부문·리포트 뒤 공시) — 사람이 원문을 대조해 고친 값이라 다시 만들지 않는다.
