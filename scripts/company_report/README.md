# scripts/company_report — 대구 비상장 회사 리포트 하루 30곳(운영자 지시 2026-12-09 '하루에 30개씩 해')

`queue.csv` — 대구 본사 비상장 제조업 가운데 DART 감사보고서가 있는 495곳(`scripts/data/company_financials_audit.csv` 의
최근 사업연도 매출 큰 순). 칸: corp_code, name, district, group, ksic, fy, sales_eok, status, slug, date.

status: `todo`(아직) · `doing`(쓰는 중) · `written`(HWPX 만듦, 목록 등록 전) · `site`(사이트에 있음) · `draft`(초안만 운영자에게 넘김 — 건너뜀) · `skip`(감사보고서 원문 없음 등, slug 칸에 사유)


**서비스업 확장(운영자 지시 2026-12-11 '비상장 서비스업 401곳')**: 제조업 495곳이 끝난 뒤 `data/dart/daegu_service_fin.csv`(collect_dart_audit.py --service, 대구 본사 비상장 서비스업 감사보고서 401곳) 가운데 queue 에 없고 리포트도 없는 398곳을 최근 사업연도 매출 큰 순으로 queue.csv 끝에 붙였다(group 칸 '서비스·<업종 묶음>'). 하는 일은 같고, 하위 작업 안내에 서비스업 메모(매출 구성·공사수익·임대수익 등, 공장등록 없음)를 더했다.

## 하루 한 번 할 일(정해진 시각에 이 세션을 깨우는 예약 작업)

1. `queue.csv` 에서 `todo` 를 위에서부터 30곳 골라 `doing` 으로.
2. 감사보고서 원문: `gh workflow run dart_notes.yml --ref <작업 브랜치> -f probe=x -f args="--corp-search <고유번호 쉼표 9~10개> --doc-kw 감사보고서 --months 30 --dump --dump-all --no-ir --no-report"` 를
   3~4번 나눠(같은 워크플로는 대기 하나만 — 하나 끝나면 다음), 로그를 `=== 회사 corp_code=…` 줄로 회사마다 자른다(주소가 '대구'로 시작하는 것만).
3. 회사 3곳씩 리포트 작성(하위 에이전트 여럿을 함께): 틀은 `example_unlisted_hanse.py`(제목 → 한 줄 소개 → Ⅰ 감사보고서 실적 표·막대 차트 →
   Ⅱ 내력·새 사업 까닭 → Ⅲ 제품·기술 → Ⅳ 신사업(연구개발비·유형자산 취득·종속기업·특수관계자) → Ⅴ 일정 → Ⅵ 대구 접점(팩토리온·국민연금·벤처·지원 이력) → 주석·출처),
   도우미 `hw.py`·`rep.py`·`rb.py`, `scripts/hwpx_blocks.build_hwpx(form=True, cover=False)` → `public/hwpx/<slug>.hwpx` + `docs/drafts/<회사>_<주제>_<YYYYMMDD>.hwpx`,
   `python3 scripts/hwpx_check.py` PASS·WARN 0. 평가·전망·회사 목표 수치·사람 이름·순위 낱말 금지, 원문에 없는 수치 금지, 원문 못 연 보도는 '검색 요지'.
4. 회사마다 [slug, title, topics, summary] 한 줄을 `pending_entries.jsonl` 에 더하고 queue 를 `written` 으로. 회사마다 운영자가 확인할 것 한 줄을 `checks.csv`(slug, corp_code, name, check)에 더한다 — 관리표의 「확인 필요」 칸(운영자 지시 2026-12-10). 건너뛴 회사는 queue 의 slug 칸에 까닭을 적으면 순서표에 보인다.
5. 30곳이 끝나면 `pending_entries.jsonl` 을 `src/lib/reportFiles.ts` `REPORT_FILES` 맨 앞에 넣고(hwpxSize 는 파일 크기, date 는 그날),
   `pending_entries.jsonl` 을 비우고 queue 를 `site` 로 → `python3 scripts/company_report/make_xlsx.py`(관리표 엑셀 `docs/drafts/대구기업_리포트_관리표.xlsx` 다시 만들기, `pip install openpyxl` 필요) → 커밋·PR·병합(main) → 배포 확인 → 운영자에게 회사 이름·주소·확인 필요 항목을 짧게 알리고 관리표 엑셀 파일을 보낸다(운영자 지시 2026-12-09 '작성한 기업들은 엑셀파일로 만들어서 관리하게 쉽게').

## 관리표 엑셀
`make_xlsx.py` → `docs/drafts/대구기업_리포트_관리표.xlsx`: 요약(건수·남은 곳·끝나는 날 어림) · **기업 데이터(가공용)**(운영자 지시 2026-12-09 '한 엑셀에 기업명 재무제표 업종 종업원 등을 모두 넣어서 공무원이 쉽게 가공' — 상장 60·감사보고서 비상장 495·그 밖의 리포트 회사가 한 줄씩: 시장·DART 고유번호·구·군·업종 코드·이름·산업 묶음·공장등록 단지·생산품·종사자·국민연금 가입자(최신 달)·사업보고서 직원 수·재무 기준·매출·영업이익·순이익 2023~2025·자산·부채·자본 2025(억 원 숫자 칸)·매출 증감률·영업이익률·부채비율·리포트 주소; 국민연금·공장등록은 이름이 같은 사업장 합이라 비거나 동명 회사가 섞일 수 있음. 운영자 지시 2026-12-09 '기업별 어떤 제품을 만드는지 그리고 dart나 감사보고서에 올라온 내용도 요약해서 넣어' — '무엇을 만드나(제품)'(상장 = 사업보고서 주요 제품·비중 `scripts/data/company_products.csv`, 비상장 = 감사보고서 주석 '일반사항'의 '…의 제조' 목적어, 없으면 공장등록 생산품·업종), '회사 개요(DART 공시 원문 발췌)'(상장 = `data/dart/mgmt.csv` 경영진단 개요, 비상장 = `data/dart/audit_overview.csv` — 설립·소재지·사업 문장만, 주주·지분·대표 문장은 뺌), '요약'(리포트가 있으면 리포트 요약, 없으면 개요 첫 문장 + 매출·영업이익·부채비율을 공시 값으로 자동 정리)) · **재무제표(항목별)**(운영자 지시 2026-12-09 '재무제표도 각 항목 셀 별로 넣어' — `scripts/collect_fin_items.py` + `.github/workflows/dart_fin_items.yml` → `data/dart/fin_items.csv`: 회사 × 사업연도(2023~2025) 한 줄, 재무상태표 17·손익계산서 13·현금흐름표 5 과목 칸(백만 원), 상장 = DART 전체 재무제표 API 연결 먼저, 비상장 = 감사보고서 원문 표(표가 아니라 글로 실린 보고서는 글에서) 별도 당기·전기; 회사마다 과목 이름이 달라 못 맞춘 칸은 빈칸) · 기업 리포트(회사 하나에 한 줄 — 구분·구·군·업종·매출·제목·올린 날·상태·사이트 주소·한글 파일) · 비상장 순서표(495곳 상태·작성일·예정일) · 그 밖의 리포트. 맨 오른쪽 '메모'는 운영자용 빈칸(다시 만들면 지워짐).

## 숫자 원문 대조(2026-12-11)

`python3 scripts/company_report/verify_fin.py` — 사이트에 올린 비상장 리포트(queue status=site)의 첫 실적 표(매출·영업이익·순이익·자산·부채·자본, 억 원)를 `data/dart/fin_items.csv` 와 대조해 어긋난 칸만 `data/dart/report_fin_check.csv` 로. 2026-12-11 첫 대조: 821곳 13,989칸 중 13,673칸 같음. 남은 차이는 ① 리포트가 연결 표(표 주석에 '연결'), ② 다음 해 보고서의 재작성 비교 표시·K-IFRS 전환 칸(주석에 근거), ③ 3월 결산 회사의 사업연도 이름 차이(나라테크·세왕교통·경북고속) — 모두 원문 숫자라 리포트는 고치지 않았다. 수집기 쪽 오류(괄호 음수를 양수로 읽은 순손익·영업손실 13칸, 호텔라온제나 2025 주석 재작성 표의 전기 값 3칸)는 `data/dart/fin_items_fix.csv` 에 원문 값을 적어 `collect_fin_items.py apply_fixes` 가 다시 수집할 때마다 덮어쓴다.
