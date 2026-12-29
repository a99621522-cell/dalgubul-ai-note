/* 조성공사 공사 내역서(산출내역서·「보내 주실 자료」 기입표) → 공사 종류별로 나눠 그 본공사의 공제 몫(share)을 정한다.
 *  운영자 지시 2026-11-30 '수성구의 자료만 엑셀이나 pdf로 넣으면 바로 작동할 수 있도록' — 예시 설정에서 confirmed.land === false 인 시설
 *  (조성공사 본공사: 토지 조성 공종이 섞여 청구를 미룬 시설)에 공종별 금액이 들어오면 청구로 옮긴다. 새 판정 규칙 없음 — 나누는 기준은
 *  부가가치세법 제39조 제1항 제7호·시행령 제80조(토지 조성 불공제), 제39조 제1항 제7호·제10조 제1항(무료 구역 = 고유사무), 시행령 제81조 제4항(공통 = 면적 비율).
 *  공제 몫 = (유료 구장 전용 + (공통 + 옹벽*) × 유료 면적 비율) ÷ 직접공사비 — 간접비(일반관리비·이윤·보험료)는 직접공사비 비율대로라 비율에 영향 없음.
 *  *옹벽·석축·보강토(와 그것을 쌓는 흙막이 가시설)는 공통 공종처럼 면적 비율로 넣는다(2026-12-09 운영자 '근거가 있으면 넣고 근거도 반영해', WORKS_V 5) — 콘크리트·석재 구조물은 토지와 구분되는 감가상각자산인 구축물
 *   (집행기준 39-80-1, 조심2014부3273 2014-12-31 임야를 평탄화한 공장 부지의 보강토 옹벽 공제, 조심2013부1373 2013-07-03 건물을 앉히려 쌓은 석축·옹벽 공제,
 *   심사부가2010-0206 2010-12-23 성토·절토면을 지키는 철근콘크리트 옹벽 공제, 심사부가2008-0092 2008-09-30 공장 부지 경사면 옹벽·석축 공제 — 법인세법 시행규칙 별표 5 구축물).
 *   부지를 깎고 쌓은 토공(흙깎기·흙쌓기·부지 정지)은 그대로 토지 관련(land)으로 빼서, 옹벽까지 토지 가치로 본 심사부가2013-0213 과 갈린다. wallOk=false 는 예시 설정 confirmed.wall === false 인 시설(조성공사 — 옹벽이 건물·시설을 받치는지 부지 경계인지 도면으로 아직 모름)만: 그 몫은 이번 청구에서 빼고 「확인 뒤 청구」(4등급, wallHeld)로 둔다(2026-12-10 운영자 '그렇게 해').
 *  건물 건립공사(works 또는 이름에 건립·신축·증축)의 토목 시트(또는 '토목공사' 묶음) 줄은 공종별로 가른다(wclsCivil) — 운영자 지시 2026-12-07 '토목공정 전체를 제외하지 말고 국세청 답변 해당 법령 판례를 근거로 공정별로 구분해서 작성해'
 *  (같은 날 아침의 '토목공사 전부 제외'를 되돌림). 기준: ① 지하층 터파기·흙막이 가시설(H-PILE·CIP·SGR·ANCHOR·버팀보·띠장)·영구배수·차수·계측·터파기 잔토 운반 = 건물 공사(건물 원가) → 면적 비율
 *  — 국세청 부가22601-1375(1992-09-02 지하층 신축 터파기·잔토 붕괴를 막는 흙막이 공제), 부가46015-240(1993-03-05 지하토목 중기사용료·버팀목·버팀철근 공제), 부가46015-65(1998-01-10 콘도 지하층 터파기·흙막이 공제, 각 층 건축물 대지조성은 불공제), 집행기준 39-80-1 공제 사례
 *  ② 우수·오수·배수·관로·맨홀·측구·집수정·구내 포장·경계석·구조물·교통안전시설·부대공·도급자재 = 토지와 구분되는 구축물 → 면적 비율(집행기준 39-80-1: 옹벽·석축·하수도·맨홀·구내 콘크리트 포장 공제) ③ 흙깎기·흙쌓기·절토·성토·부지 정지·대지조성·형질변경·임목·표토·측량·시추 = 토지 조성 → 불공제(시행령 제80조 제1·3호, 부가-437 2013-05-16 공장부지 조성)
 *  ④ 기존 건축물·구조물 철거(철거·해체·깨기·폐기물 상차) = 토지의 자본적 지출 → 불공제(시행령 제80조 제2호, 재소비-208 2004-02-24; 과세사업에 쓰던 자기 건물 철거만 공제 — 서면3팀-2528, 지자체 옛 행정 시설은 아님) ⑤ 옹벽·석축·보강토 = 구축물(wall — v 5 부터 면적 비율, 머리 주석 *). 절토·성토·사토가 터파기인지 토지 조성인지는 사실판단(서면3팀-1740 2004-08-25)이라 소제목까지 읽어 가른다(readWorks 의 '.N)' 줄).
 *  건축 공종 안의 토공사(터파기·되메우기)는 건물 기초라 그대로 건물 공사. 운동장·차고지 조성공사(건물 아님)는 줄마다(wcls) 가른다 — 같은 회신·집행기준을 조성공사에 맞춘 것(2026-12-07 두산·진밭골 실물 대조, 운영자 '진밭골 등 다른 공사는 관련 없어?'):
 *  토공·흙깎기·흙쌓기·부지 정지·임목과 그 사토 운반('토공 — 운반') = 토지 조성(불공제), 기존 구조물·포장 철거(깨기·폐기물 상차·처리) = 토지 자본적 지출(재소비-208), 옹벽·석축과 그 자재(PC패널·구조물(옹벽)자재)·건물 없는 조성공사의 흙막이 가시설 = 구축물(wall, 면적 비율),
 *  배수·우수·오수·관로·데크·식재·골재·하차비 = 구축물·공용(면적 비율), 환경관리비·환경개선비·품질시험비·안전시설·스마트안전장비 = 간접(ovh, 비율에 영향 없음). 이름만으로 모르는 줄(운반·도급자재대·하차비·골재)은 바로 위 묶음 이름을 붙여 가른다(GENERIC).
 *  결과는 이 브라우저 localStorage(vat-works-v1)에만 둔다 — 시설 이름 → 공종별 합계. */
import type { Org, OrgFacility } from './vat_rules';
import { idbGet, idbSet } from './vat_store';
import type { FileTable } from './vat_files';
/** 담당자가 올린 공사 내역서 원본(준공·설계 내역서) — 분기별 증빙 압축파일(07 — 세무서가 요구하면 냄 → 04_시설_증빙)에 그대로 붙인다(운영자 2026-12-04 '준공서류 건축물 대장 등 증빙자료도 붙여').
 *  이 브라우저의 IndexedDB 에만(파일은 밖으로 나가지 않음). 목록은 localStorage 'vat-works-files-v1' {시설 이름: 파일 이름} */
const FKEY = 'vat-works-files-v1';
export async function worksFileSave(fac: string, f: File) { try { const b = new Uint8Array(await f.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); await idbSet(`${FKEY}|${fac}`, btoa(s)); const L = JSON.parse(localStorage.getItem(FKEY) ?? '{}'); L[fac] = f.name; localStorage.setItem(FKEY, JSON.stringify(L)); } catch { /* 못 남겨도 계산은 그대로 */ } }
export async function worksFilesAll(): Promise<Record<string, { name: string; data: Uint8Array }>> { const out: Record<string, { name: string; data: Uint8Array }> = {};
  try { const L = JSON.parse(localStorage.getItem(FKEY) ?? '{}') as Record<string, string>; for (const [fac, name] of Object.entries(L)) { const b = await idbGet(`${FKEY}|${fac}`); if (!b) continue; const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); out[fac] = { name, data: u }; } } catch { /* */ }
  return out; }

export type WCls = 'tax' | 'common' | 'land' | 'free' | 'wall' | 'civil' | 'ovh' | 'skip';
/** disc — 공사 종류(건축·토목·기계·조경·전기·통신·소방): 시트 이름이나 위 묶음 줄('02. 토목공사')에서 */
export type WLine = { label: string; cls: WCls; amt: number; disc?: string; sec?: string /* 내역서 큰 묶음(단계 1 — A. 체육시설·B. 진입도로) 이름 — 같은 이름의 공종(우수관·원형맨홀)이 묶음마다 따로 있을 때 wsplit.sec 로 가름 */ };
/** v — 나누는 규칙 판: 2 = 건물 건립공사의 토목공사 전부 제외(2026-12-07 아침, 되돌림), 3 = 토목 시트를 공종별로(wclsCivil)·토공사 소제목 읽기(2026-12-07), 4 = 설비 설치·철거(이설)는 건물 설비, 조경석쌓기는 석축(wall), 건축·기계·조경 시트의 공사 부산물 처리는 건물 공사(2026-12-07 실물 대조), 5 = 옹벽·석축(wall)을 구축물로 면적 비율에 넣음(2026-12-09), 6 = 예시 설정 wsplit(실별 금액 비율로 과세 전용·면세 구역 전용 가름, 2026-12-17), 7 = 수목·교목 제거(반출)는 임목 제거로 토지 조성(2026-12-17). 없거나 3보다 작으면 옛 규칙으로 나눈 것(worksStale) */
export type Works = { v?: number; src: string; at: string; area: number; eff: number; wallOk: boolean; sums: Record<WCls, number>; lines: WLine[]; wallSrc?: string /* 옹벽·흙막이를 어떻게 확인했나(예시 설정 confirmed.src.wall — 준공도면 사실) — 세무서에 내는 근거 문장에 */ };
export const WORKS_V = 10;   /* 10 — 계약·기성 차수 칸(총차 계약·2차 계약·전회·금회·누계 기성)이 이어진 내역서는 '총차 계약' 묶음의 합계 금액 칸 하나만 읽음 — 줄의 가장 큰 숫자가 앞 묶음(설계 변경 전 값)·오른쪽 메모 칸에서 잡히던 것(2026-12-19 행복드림센터) */   /* 9 — '가설비'를 기계(설비) 공종으로 잘못 읽어 토목 시트에서 빠지던 것, 번호 칸(8.6)을 금액으로 읽던 것·고재대(음수) 줄, 큰 묶음(sec) 읽기(2026-12-19 두산) */   /* 8 — 머리의 비고 열 뒤에 둘째 재료비·노무비·합계 묶음(요청액)이 있으면 그 묶음을 읽지 않음(2026-12-18 진밭골) */
/** 건물 건립공사인데 옛 규칙(토목 줄 전부 제외 또는 소제목 없이 가름)으로 나눈 저장분 — 내역서를 다시 올려야 새 규칙으로 바뀜(저장분에는 토공사 소제목이 없어 다시 못 가름) */
export const worksStale = (_f: Pick<OrgFacility, 'name' | 'works'>, w: Works | undefined) => !!w && (w.v ?? 1) < WORKS_V;   /* v 4 부터 조성공사(건물 아님)도 — 조경석쌓기·설비 이설 기준이 바뀜(2026-12-07) */
export const WCLS_LABEL: Record<WCls, string> = { tax: '공제(유료 구장·시설 전용)', common: '면적 비율(같이 쓰는 공사)', land: '불공제(토지 조성·기존 건축물 철거 — 시행령 제80조)', free: '불공제(무료·면세 구역 전용·주차장·도로)', civil: '불공제(옛 규칙 2026-12-07 아침 판 — 토목공사 전부; 내역서를 다시 올리면 공종별로 다시 나눔)', wall: '면적 비율(옹벽·석축 — 토지와 구분되는 구축물: 집행기준 39-80-1, 조심2014부3273·조심2013부1373, 심사부가2010-0206·심사부가2008-0092)', ovh: '간접비(비율대로)', skip: '셈 안 함(부가세·합계)' };
const KEY = 'vat-works-v1';

export const worksAll = (): Record<string, Works> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Works>; } catch { return {}; } };
const worksSave = (m: Record<string, Works>) => { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* 저장 못 해도 계속 */ } };
export const worksMerge = (m: Record<string, Works>) => worksSave({ ...worksAll(), ...m });   /* 기록 파일 되살리기(vat_qtrack) */
export const worksDel = (fac: string) => { const m = worksAll(); delete m[fac]; worksSave(m); };

/* 공사 종류 이름(·분류 칸 글자)으로 나누기 — 「보내 주실 자료」 기입표는 분류 칸을 먼저 본다 */
/** 이름만으로는 무엇의 것인지 모르는 줄 — readWorks 가 바로 위 묶음 이름을 앞에 붙임 */
/** '정압기 설치 및 철거'·'배관 설치및철거'처럼 설치와 철거가 한 줄 = 설비 이설·교체(건물·구조물 철거가 아님) */
const EQUIP_MOVE = /^(?!.*(건물|건축물|구조물|시설물|포장|기존)).*설치(및|,|·|와|과)?철거/;
const GENERIC = /^(운반|운반비|기타|기타공사|부대공|부대공사|자재대|도급자재대|사급자재|자재|하차비|상차비|골재|레미콘|이형철근|철근|잡자재|잡비|공통|소운반|기타자재|자재운반|운반및하차)$/;
export function wcls(label: string, hint = '', disc = ''): WCls {
  const h = hint.replace(/\s+/g, ''), l = label.replace(/\s+/g, '');
  if (/부가가치세|^합계|합계\(|총계|소계|^계$|도급액|총공사비|관급|차대비/.test(l)) return 'skip';   /* 관급자재(도급자·관급자 관급)는 구가 따로 산 자재라 본공사 세금계산서에 없다 — 그 자재 세금계산서는 품목 이름으로 따로 판정 */
  if (h) { if (/^공제/.test(h)) return 'tax'; if (/불공제\(토지/.test(h)) return 'land'; if (/^불공제/.test(h)) return 'free'; if (/판단|옹벽/.test(h)) return 'wall'; if (/직접공사비비율|간접/.test(h)) return 'ovh'; if (/면적비율|건물용도/.test(h)) return 'common'; if (/^—|^-$/.test(h)) return 'skip'; }
  if (/간접|일반관리비|이윤|보험료|안전관리비|산업안전|환경보전|환경관리비|환경개선|품질시험|품질관리|재해예방|스마트안전|안전시설|안전점검|하도급|보증수수료|퇴직공제|건강|연금|노인장기|공사손해/.test(l)) return 'ovh';
  if (/축중계|세륜|세차|가설울타리|가설휀스|가설방음|현장사무/.test(l)) return 'common';   /* 공사용 가설 — '해체'·'철거' 낱말이 있어도 철거 공종이 아님 */
  if (EQUIP_MOVE.test(l)) return 'common';   /* 설비(정압기·배관·장비) 설치 및 철거 = 설비 이설·교체 — 건물 설비 원가, 토지 철거 아님(2026-12-07 행복드림 기계 시트 '정압기설치및철거공사') */
  if (disc && disc !== '토목' && /폐기물|상차|부산물/.test(l) && !/철거|해체|깨기|임목|벌목/.test(l)) return 'common';   /* 건축·기계·조경 시트의 공사 부산물 처리 — 건물 공사에서 나온 것(철거 폐기물이 아님) */
  if (/토공|흙깎|흙깍|흙쌓|절토|성토|부지정지|부지조성|벌목|벌개|임목|(수목|교목|관목)(제거|반출)|제근|벌근|표토|사토|순성토|형질|정지공/.test(l) && !/옹벽|흙막이/.test(l)) return 'land';   /* 수목·교목 제거(반출) = 기존 임목 제거 — 그 폐기물 처리와 같이 토지 조성(2026-12-17 행복드림 조경 시트 '수목제거') */
  /* 조성공사의 기존 구조물·포장 철거(깨기·폐기물 상차·처리) = 토지 자본적 지출(시행령 제80조 제2호, 재소비-208) — 2026-12-07 두산·진밭골 실물 대조 */
  if (/철거|깨기|헐기|폐기물|상차|부산물|(건물|건축물|구조물|시설물)해체|해체공사/.test(l)) return 'land';
  /* 옹벽·석축과 그 자재(PC패널식 옹벽·구조물(옹벽)자재), 건물 없는 조성공사의 흙막이 가시설(옹벽·구조물을 쌓으려 절토면을 받치는 가설) = 구축물 공사(wall) */
  if (/옹벽|보강토|성곽|석축|사면|법면|PC패널|패널식|흙막이|가시설|조경석쌓|돌쌓기|자연석쌓/i.test(l)) return 'wall';   /* 조경석·자연석 쌓기는 경사지 흙을 받치는 석축(구축물) — 2026-12-07 진밭골 */
  if (/진입도로|도로|주차|아스콘|아스팔트|잔디블|점토블|보도|도막|탄성|우레탄|마사토|투수|농구|족구|놀이|경계석|차선|카스토퍼/.test(l)) return 'free';   /* 식재·조경은 부지 전체 공용이라 면적 비율(토지 가치를 높이지 않는 조경 공제 — 심사부가99-0991) */
  if (/인조잔디|클레이|휀스|펜스|울타리|골대|네트|운동시설|스포츠조명|팀벤치|선수/.test(l)) return 'tax';
  return 'common';
}

/** 건물 건립공사의 토목 시트 줄 — 국세청 회신·집행기준 39-80-1 기준으로 공종별(머리 주석 ①~⑤). 기입표의 분류 칸보다 이 기준이 앞선다(같은 기준으로 모든 지자체) */
export function wclsCivil(label: string): WCls {
  const l = label.replace(/\s+/g, '');
  if (/부가가치세|^합계|합계\(|총계|소계|^계$|도급액|총공사비|관급|차대비/.test(l)) return 'skip';
  if (/간접|일반관리비|이윤|보험료|안전관리비|산업안전|환경보전|환경관리비|환경개선|품질관리|품질시험|재해예방|스마트안전|안전시설|안전점검|하도급|보증수수료|퇴직공제|건강|연금|노인장기|공사손해/.test(l)) return 'ovh';
  if (/옹벽|보강토|석축|사면|법면|PC패널|패널식/i.test(l)) return 'wall';
  /* ① 건물 공사 — 지하층 터파기·흙막이·영구배수·계측·잔토 운반(사실판단: 터파기에서 나온 흙) */
  if (/터파기|굴착|지하|흙막이|버팀|띠장|엄지|H-?PILE|PILE|말뚝|C\.?I\.?P|S\.?G\.?R|ANCHOR|앵커|그라우팅|가시설|영구배수|차수|계측|사토운반|흙운반|잔토|되메우기|되메움|기초/i.test(l)) return 'common';
  /* ④ 기존 건축물·구조물 철거 — 토지의 자본적 지출(시행령 제80조 제2호, 재소비-208) */
  if (/축중계|세륜|세차|가설울타리|가설방음|현장사무|가설/.test(l)) return 'common';
  if (EQUIP_MOVE.test(l)) return 'common';   /* 설비 설치 및 철거(이설) — 건물 설비 */   /* 공사용 가설(사토 반출 축중계·세륜) — 철거·해체 낱말이 있어도 건물 공사 */
  if (/철거|깨기|헐기|폐기물|상차|부산물|(건물|건축물|구조물|시설물)해체|해체공사/.test(l)) return 'land';
  /* ③ 토지 조성 — 시행령 제80조 제1·3호(부가-437) */
  if (/흙깎|흙깍|흙쌓|절토|성토|순성토|부지정지|부지조성|정지공|대지조성|단지조성|택지|형질|벌개|벌목|임목|(수목|교목|관목)(제거|반출)|제근|벌근|표토|측량|지적|시추|지반조사|^토공사?$|^토공$/.test(l)) return 'land';
  /* ② 구축물·그 밖(우수·오수·관로·맨홀·측구·포장·경계석·구조물·교통안전·부대·도급자재·운반비) — 토지와 구분되는 구축물(집행기준 39-80-1) */
  return 'common';
}

const num = (s: string) => { const t = String(s ?? '').replace(/[,\s원]/g, ''); if (!/^-?\d+(\.\d+)?$/.test(t)) return NaN; return Number(t); };
const LVL = (m: string) => { const t = m.trim(); if (t === '◎') return 0; if (t === '○' || /^[A-Z]\.$/.test(t)) return 1; if (t === '-' || /^\d{1,2}\.$/.test(t)) return 2; if (/^\d+\.\d+$/.test(t)) return 3; return -1; };

/** 표 하나를 공사 내역서로 읽는다 — ① 기입표(머리글 '공사 종류'·'최종 금액') ② 산출내역서 집계(공종 번호·◎○ 표시가 있는 줄의 금액) */
export function readWorks(rows: string[][], min = 3): WLine[] | null {
  const hi = rows.findIndex(r => r.some(c => /공사\s*종류/.test(c)) && r.some(c => /최종\s*금액|금액\s*\(원\)/.test(c)));
  if (hi >= 0) { const h = rows[hi]; const cL = h.findIndex(c => /공사\s*종류/.test(c)), cH = h.findIndex(c => /분류/.test(c)), cA = h.findIndex(c => /최종\s*금액|금액\s*\(원\)/.test(c));
    const out: WLine[] = []; for (const r of rows.slice(hi + 1)) { const lab = (r[cL] ?? '').trim(); const a = num(r[cA] ?? ''); if (!lab || !(a > 0)) continue; out.push({ label: lab, cls: wcls(lab, cH >= 0 ? r[cH] ?? '' : ''), amt: a, disc: discOf(lab) || undefined }); }
    return out.length ? out : null; }
  /* 산출내역서 — 공종 표시(01. / 0101. / 010101 / ◎ ○ 1. 1.1)가 있는 줄만, 그 줄의 가장 큰 숫자(합계 금액). 겹치지 않게 '잎'(다음 줄이 같거나 위 단계)만 더한다 */
  type C = { lvl: number; label: string; amt: number; disc?: string; sec?: string }; const cand: C[] = []; const anc: string[] = [];   /* anc — 지금 줄 위의 묶음 줄 이름(단계별) → 잎 줄의 공사 종류(건축·토목…) */
  /* 표 머리(품명·규격 … 합계·비고)가 닿는 열까지만 숫자를 본다 — 표 오른쪽 바깥에 남겨 둔 계산 메모 칸(행복드림센터 조경내역서 66~68열: 다른 줄의 누계·검산 값)이 그 줄의 금액으로 잡히던 것(2026-12-07) */
  const hi0 = rows.findIndex(r => r.some(c => /품\s*명|공\s*종\s*명|명\s*칭/.test(String(c ?? ''))) && r.some(c => /금\s*액|합\s*계/.test(String(c ?? ''))));
  const lastCol = (r: string[]) => { let k = -1; r.forEach((c, i) => { if (String(c ?? '').trim() !== '') k = i; }); return k; };
  /* 머리 첫 줄에 '비고'가 합계·금액 칸 뒤에 있고 그 오른쪽에 재료비·노무비·합계 머리가 또 있으면 비고 열까지 — 진밭골 준공내역서 건축 시트는 비고 오른쪽(41~54열)에 요청액·증감액과 또 한 벌의 재료비·노무비·경비·합계(설계 변경 전 값)가 이어져, 줄마다 준공 금액과 요청 금액 가운데 큰 값이 잡히던 것(2026-12-18) */
  const bigoAt = (r: string[]) => { const h = r.map(c => String(c ?? '').replace(/\s+/g, '')); const a = h.findIndex(c => /금액|합계/.test(c)); const b = h.findIndex((c, i) => i > a && /^비고$/.test(c)); return a >= 0 && b > a && h.slice(b + 1).some(c => /^(재료비|노무비|합계)$/.test(c)) ? b : -1; };   /* 비고 뒤에 재료비·노무비·합계 머리가 또 있을 때만(둘째 금액 묶음) — 행복드림센터처럼 비고 뒤가 계약·기성 차수(총차·2차·누계 기성) 칸인 내역서는 아래 grpCol 로 */
  /* 머리 첫 줄에 '…계약'·'…기성' 묶음 머리가 둘 이상(행복드림센터: 총차 계약·2차 계약·전회·금회·누계 기성) — '총차(최종·변경·준공) 계약' 묶음 안의 마지막 '금액' 칸만 읽는다. 앞 묶음(품명 바로 옆 재료비~합계)은 설계 변경 전 값이 남아 있어 줄의 가장 큰 숫자를 쓰면 공종별 집계표 총차와 어긋나던 것(2026-12-19 운영자 '할때 마다 금액이 달라지네') */
  const grpCol = (() => { if (hi0 < 0) return -1; const h = rows[hi0].map(c => String(c ?? '').replace(/\s+/g, '')); const gs = h.map((c, i) => /계약|기성/.test(c) ? i : -1).filter(i => i >= 0); if (gs.length < 2) return -1;
    const g = gs.find(i => /총차|최종|변경|준공/.test(h[i])) ?? gs[0]; const e = gs.find(i => i > g) ?? h.length; let col = -1;
    for (const r of rows.slice(hi0 + 1, hi0 + 4)) r.forEach((c, i) => { if (i >= g && i < e && /^금액$/.test(String(c ?? '').replace(/\s+/g, ''))) col = Math.max(col, i); });
    return col; })();
  const maxCol = hi0 >= 0 ? (bigoAt(rows[hi0]) >= 0 ? bigoAt(rows[hi0]) : lastCol(rows[hi0])) : Infinity;   /* 머리 첫 줄(품명 … 비고)의 끝 열까지 — 아래 묶음 줄(단가·금액)은 오른쪽 메모 칸까지 이어지는 일이 있어 보지 않음 */
  for (const r0 of rows) { const r = maxCol === Infinity ? r0 : r0.slice(0, maxCol + 1); const cells = r.map(c => String(c ?? '').trim()); let lvl = -1, label = '', cut = -1;
    const i0 = cells.findIndex(c => c !== ''); if (i0 < 0) continue; const c0 = cells[i0];
    const code = /^(\d{2}(?:\d{2}){0,3})\.?\s+(.+)$/.exec(c0); const one = /^(\d{1,2})\.\s+(\S.*)$/.exec(c0); const sub = /^\.?\s*\(?(\d{1,2})\)\s*(\S.*)$/.exec(c0);
    if (code) { lvl = code[1].length / 2 - 1; label = code[2]; } else if (one) { lvl = 4; label = one[2]; }   /* '1. 장비설치공사'처럼 번호와 이름이 한 칸 — 코드 줄(01~01010101)보다 아래 단계로 */
    else if (sub && anc.slice(0, 5).some(Boolean)) { lvl = 5; label = sub[2]; }   /* '.2) 건물지하층 토공'·'(1) 흙깎기' 같은 소제목(공종 번호 줄 아래에 있을 때만 — 기성·공제금 표의 '(1)' 줄은 아님) — 토공사 한 줄에 터파기와 부지 정지가 섞여 있어 소제목까지 읽어 가른다(서면3팀-1740 사실판단, 2026-12-07) */
    else { const L = LVL(c0); if (L >= 0 && cells[i0 + 1]) { lvl = L; label = cells[i0 + 1]; cut = i0; } }
    /* 번호 칸(8.6 등)은 금액이 아님. 양수 금액이 없고 음수만 있는 줄(고재대 — 철거 고철 값을 공사비에서 뺌)은 그 음수 */
    if (lvl < 0 || !label) continue; const all = grpCol >= 0 ? [num(cells[grpCol] ?? '')].filter(x => Number.isFinite(x) && x !== 0) : cells.map((c, i) => i === cut ? NaN : num(c)).filter(x => Number.isFinite(x) && x !== 0); const nums = all.filter(x => x > 0); const amt = nums.length ? Math.max(...nums) : all.length && (grpCol >= 0 || /고재|고철|발생재|스크랩/.test(label.replace(/\s+/g, ''))) ? Math.min(...all) : 0;
    anc.length = lvl; anc[lvl] = label; let disc = discOf(label); for (let k = lvl - 1; !disc && k >= 0; k--) disc = discOf(anc[k] ?? '');
    /* '운반'·'도급자재대'·'하차비'처럼 이름만으로는 무엇의 것인지 모르는 줄은 바로 위 묶음 이름을 앞에 붙인다('토공 — 운반' → 토지 조성 흙의 사토 운반, '흙막이공사 — 도급자재대' → 건물 공사) — 두산 토목 내역서의 '1.7 운반'(사토운반)이 공통으로 잡히던 것(2026-12-07) */
    let par = ''; for (let k = lvl - 1; !par && k >= 0; k--) par = anc[k] ?? ''; if (par && GENERIC.test(label.replace(/\s+/g, ''))) label = `${par.trim()} — ${label.trim()}`;
    /* 품질시험비 묶음 아래 줄(보조기층·석재(경계석)·레미콘 시험)은 시험 이름이 공종 낱말이라 공통·무료로 잡히던 것 — 묶음 이름을 앞에 붙여 다른 시설의 품질시험비처럼 간접비(2026-12-19 진밭골) */
    const qa = anc.slice(0, lvl).find(a => /품질(시험|관리)/.test((a ?? '').replace(/\s+/g, ''))); if (qa && !/품질(시험|관리)/.test(label.replace(/\s+/g, ''))) label = `${qa.trim()} — ${label.trim()}`;
    cand.push({ lvl, label, amt, disc: disc || undefined, sec: lvl > 1 ? anc[1] : undefined }); }
  const isLeaf = (i: number) => { const nx = cand[i + 1]; return !nx || nx.lvl <= cand[i].lvl; }; const key = (c: C) => `${c.lvl}|${c.label.replace(/\s+/g, '')}`;
  const parents = new Set(cand.filter((c, i) => !isLeaf(i)).map(key));   /* 맨 앞 요약(01. 건축공사·02. 토목공사…)과 뒤 세부가 겹치는 집계표 — 아래에 세부가 있는 이름은 요약 줄을 빼고 세부만 */
  /* 관급자재 묶음(도급자관급자재대·관급자관급자재대) 아래 줄은 모두 뺀다 — 같은 내역서가 요약과 세부를 두 번 싣는 것(행복드림센터)은 같은 줄을 한 번만 */
  const out: WLine[] = []; const seen = new Set<string>(); let kanLvl = -1;
  for (let i = 0; i < cand.length; i++) { const c = cand[i]; if (kanLvl >= 0 && c.lvl > kanLvl) continue; kanLvl = /관급/.test(c.label) ? c.lvl : -1; if (kanLvl >= 0) continue;
    const sk = `${key(c)}|${c.amt}`; if (seen.has(sk)) continue; seen.add(sk); if (isLeaf(i) && c.amt !== 0 && !parents.has(key(c))) out.push({ label: c.label, cls: wcls(c.label, '', c.disc), amt: c.amt, disc: c.disc, ...(c.sec ? { sec: c.sec.replace(/\s+/g, '') } : {}) }); }
  return out.filter(l => l.cls !== 'skip').length >= min ? out : null;
}

/** 시트 이름 → 이 내역서에서 읽을 시트(집계표·총괄표·내역서 — 일위대가·단가·수량 산출은 뺌) */
export const WORKS_SHEET = /집계|총괄표|내역서/;
const WORKS_NOT = /일위|단가|기계경비|중기|수량|산출|자재|노임|원가/;
const DISC: [string, RegExp][] = [['건축', /건축/], ['토목', /토목/], ['기계', /기계|(?<!가)설비/], ['조경', /조경/], ['전기', /전기/], ['통신', /통신/], ['소방', /소방/]];
const discOf = (s: string) => { const t = s.replace(/\s+/g, ''); return DISC.find(([, r]) => r.test(t))?.[0] ?? ''; };
/** 한 파일(엑셀)의 여러 시트를 한꺼번에 — 공사 종류(건축·토목·기계…)마다 줄이 가장 많은(가장 자세한) 시트 하나를 쓰고,
 *  다른 시트에 자세히 있는 공사 종류의 요약 줄(예: 건축 집계표 안의 '토목공사' 한 줄)은 뺀다(두 번 세지 않게). 2026-12-03 수성구 공사 내역서 4개 */
export function readWorksBook(tables: { sheet?: string; rows: string[][] }[]): { lines: WLine[]; sheets: string[] } | null {
  const raw = tables.filter(t => !t.sheet || !WORKS_NOT.test(t.sheet)).map(t => { const head = t.rows.slice(0, 5).map(r => r.join(' ')).join(' '); return { sheet: t.sheet ?? '', disc: discOf(t.sheet ?? '') || discOf(head.replace(/공\s*사\s*명\s*:?/, '')), lines: readWorks(t.rows, 1) ?? [] }; });
  const discs = new Set(raw.filter(x => x.disc && x.lines.length).map(x => x.disc));
  /* 시트마다: 이름에 글자가 있는 줄만, 다른 시트에 자세히 있는 공사 종류의 요약 줄(건축 집계표 안의 '토목공사' 한 줄 등)은 뺌 */
  const got = raw.map(g => { const lines = g.lines.filter(l => /[가-힣A-Za-z]/.test(l.label)).filter(l => { const ld = discOf(l.label); return !(ld && ld !== g.disc && discs.has(ld) && (/공사|공종|설비/.test(l.label) || !g.disc)); });
    /* 건축공사 안의 토공사(터파기·되메우기)는 건물 기초 공사라 건물 원가 — 토지 조성(시행령 제80조)이 아니다. 부지정지·벌목은 그대로 */
    for (const l of lines) { if (g.disc && !l.disc) l.disc = g.disc; if (g.disc === '건축' && l.cls === 'land' && /토공|터파기|되메우기/.test(l.label.replace(/\s+/g, '')) && !/부지정지|형질|벌목|벌개|임목/.test(l.label.replace(/\s+/g, ''))) l.cls = 'common'; }
    return { ...g, lines, tot: lines.filter(l => l.cls !== 'skip').reduce((n, l) => n + l.amt, 0) }; }).filter(g => g.lines.length && g.tot > 0);
  if (!got.length) return null;
  /* 공사 종류마다 하나 — 금액이 그 종류에서 가장 큰 시트의 85% 이상인 것 가운데 줄이 가장 많은(가장 자세한) 시트. 세부 내역서가 일위대가 수량 줄로 어지러우면 금액이 모자라 집계표가 남는다 */
  const best = new Map<string, typeof got[number]>(); for (const d of new Set(got.map(g => g.disc))) { const gs = got.filter(g => g.disc === d); const mx = Math.max(...gs.map(g => g.tot)); best.set(d, gs.filter(g => g.tot >= mx * 0.85).sort((x, y) => y.lines.length - x.lines.length)[0]); }
  if (best.size > 1 && best.has('') && [...best.keys()].some(Boolean)) { const e = best.get('')!; if (e.lines.every(l => discOf(l.label))) best.delete(''); }
  const lines = [...best.values()].flatMap(g => g.lines);
  return lines.filter(l => l.cls !== 'skip').length >= 3 ? { lines, sheets: [...best.values()].map(g => g.sheet) } : null;
}

/** 어느 본공사인가 — 토지 공종 확인 시설(confirmed.land === false)의 이름 첫 낱말·split 로 이어진 시설의 이름·별칭이 파일 이름이나 표 글자에 있으면 */
export function worksTarget(org: Org | null, text: string): OrgFacility | null {
  const land = (org?.facilities ?? []).filter(f => f.confirmed?.land === false || f.works || worksAll()[f.name]); let best: OrgFacility | null = null, bs = 0;
  for (const f of land) { const parents = (org?.facilities ?? []).filter(p => (p.split ?? []).some(s => s.to === f.name));
    const keys = [f.name.split(/\s/)[0], ...parents.flatMap(p => [p.name.split(/[\s(]/)[0], ...(p.alias ?? [])])].filter(k => k.length >= 2);
    const sc = [...new Set(keys)].reduce((n, k) => n + (text.includes(k) ? k.length : 0), 0); if (sc > bs) { bs = sc; best = f; } }
  return best;
}

export function worksCalc(lines: WLine[], area: number, wallOk = true): { eff: number; sums: Record<WCls, number> } {
  const sums = { tax: 0, common: 0, land: 0, free: 0, wall: 0, civil: 0, ovh: 0, skip: 0 } as Record<WCls, number>; for (const l of lines) sums[l.cls] += l.amt;
  const direct = sums.tax + sums.common + sums.land + sums.free + sums.wall + sums.civil; if (!(direct > 0)) return { eff: 0, sums };
  const eff = (sums.tax + (sums.common + (wallOk ? sums.wall : 0)) * area) / direct; return { eff: Math.round(eff * 10000) / 10000, sums };
}

/** 준공도면으로 확인한 사실(예시 설정)대로 공종을 옮긴다 — 되돌릴 수 있게 꼬리표를 붙임(설정이 바뀌면 꼬리표 줄을 원래 분류로).
 *  confirmed.wall === 'free': 옹벽·석축이 무료 구역(족구장 등)만 받침 → free(불공제). confirmed.under: 조성공사 안 지하층 건물의 흙막이 가시설 → common(건물 공사, 면적 비율).
 *  2026-12-14 운영자 '니가 준공도면 관련 자료 요구해서 보낸 거야 반영해'·'토목 공사가 세액공제 되는지 여부야' */
export const W_FREE = ' — 무료 구역만 받치는 옹벽(준공도면 확인)', W_UNDERB = ' — 지하층 건물 터파기의 흙막이(준공도면 확인)';
/** confirmed.wpart: 옹벽 한 줄을 준공도면 전개도의 구간 길이로 나눔 — 유료 구장만 받치는 구간(tax m)은 과세 전용, 무료·면세 구역(주차장 등)만 받치는 구간(free m)은 불공제, 나머지 구간은 면적 비율(실지귀속, 시행령 제81조 제1항).
 *  꼬리표 줄은 drawMap 이 먼저 한 줄로 합친 뒤 지금 설정대로 다시 나눔 — 설정이 바뀌거나 빠져도 같은 결과(2026-12-14 운영자 '진밭골이랑 두산 옹벽도 준공도면 확인해') */
export const W_PART = /^(.*) — (유료 구장만 받치는 구간|무료·면세 구역만 받치는 구간|나머지 구간) [\d.]+m\/[\d.]+m\(준공도면 전개도 길이 비례\)$/;
function wpartMap(f: Pick<OrgFacility, 'confirmed'>, lines: WLine[]): WLine[] {
  const out: WLine[] = []; const at = new Map<string, number>();
  for (const l of lines) { const m = W_PART.exec(l.label); if (!m) { out.push(l); continue; }
    const k = `${m[1]}|${l.disc ?? ''}`; const i = at.get(k); if (i === undefined) { at.set(k, out.length); out.push({ ...l, label: m[1], cls: 'wall' }); } else out[i] = { ...out[i], amt: out[i].amt + l.amt }; }
  for (const i of at.values()) out[i] = { ...out[i], amt: Math.round(out[i].amt) };
  const P = f.confirmed?.wpart; if (!P?.length) return out;
  return out.flatMap(l => { const p = l.cls === 'wall' ? P.find(q => new RegExp(q.match).test(l.label.replace(/\s+/g, ''))) : undefined; if (!p || !(p.len > 0)) return [l];
    const tx = Math.max(0, p.tax ?? 0), fr = Math.max(0, p.free ?? 0), rest = p.len - tx - fr; if (rest < -1e-9) return [l];
    const part = (cls: WCls, m: number, nm: string): WLine[] => m > 0 ? [{ ...l, cls, amt: l.amt * m / p.len, label: `${l.label} — ${nm} ${m}m/${p.len}m(준공도면 전개도 길이 비례)` }] : [];
    return [...part('tax', tx, '유료 구장만 받치는 구간'), ...part('free', fr, '무료·면세 구역만 받치는 구간'), ...part('wall', Math.round(rest * 1000) / 1000, '나머지 구간')]; });
}
export function drawMap(f: Pick<OrgFacility, 'confirmed'>, lines: WLine[]): WLine[] {
  const fr = f.confirmed?.wall === 'free', un = !!f.confirmed?.under, nl = (x: string) => x.replace(/\s+/g, '');
  return wpartMap(f, lines).map(l => {
    if (W_PART.test(l.label)) return l;
    if (l.label.endsWith(W_FREE) && !fr) return { ...l, cls: 'wall' as WCls, label: l.label.slice(0, -W_FREE.length) };
    if (l.label.endsWith(W_UNDERB) && !un) return { ...l, cls: 'wall' as WCls, label: l.label.slice(0, -W_UNDERB.length) };
    if (l.cls !== 'wall') return l;
    if (un && /흙막이|가시설/.test(nl(l.label))) return { ...l, cls: 'common' as WCls, label: l.label + W_UNDERB };
    if (fr) return { ...l, cls: 'free' as WCls, label: l.label + W_FREE };
    return l; });
}

/** 건물을 짓는 공사인가 — 예시 설정 works, 또는 시설 이름의 건립·신축·증축(테크노스포츠센터·달성화석박물관·수성행복드림센터 건립공사). 운동장·차고지 조성공사는 아니다 */
export const isBuilding = (f: Pick<OrgFacility, 'name' | 'works'>) => !!f.works || /건립|신축|증축/.test(f.name);

/** 저장 — 시설의 원래 유료 면적 비율(area)은 처음 넣을 때의 share */
export function worksPut(f: OrgFacility, src: string, lines: WLine[], wallOk = f.confirmed?.wall !== false): Works {
  /* 주차·차고지 칸을 빌려주는 것이 사업인 시설(공영차고지 등 — 사용허가·임대 과세)은 포장·주차면·차선이 그 과세사업 자체라 '무료 주차장'이 아니라 공제 */
  if (/^(use_permit|lease)$/.test(f.type)) lines = lines.map(l => l.cls === 'free' && /주차|아스콘|아스팔트|포장|차선|카스토퍼|경계석|보도/.test(l.label.replace(/\s+/g, '')) ? { ...l, cls: 'tax' as WCls } : l);
  /* 무료 공용 주차장·진입로(예시 설정 parking: common)는 유료·무료 이용자가 함께 쓰는 공용 면적 — 불공제가 아니라 면적 비율(부가가치세 집행기준 40-81-6, 사례의 무료 주차장). 유료 주차장(지자체 직영 = 면세)은 그대로 불공제 */
  if (f.parking === 'common') lines = lines.map(l => l.cls === 'free' && /주차|아스콘|아스팔트|잔디블|차선|카스토퍼|진입도로/.test(l.label.replace(/\s+/g, '')) ? { ...l, cls: 'common' as WCls } : l);
  /* 건물 건립공사(works) — 지하층 터파기·흙막이는 건물 공사(건물 원가)라 면적 비율. 체육 시설의 수영장·헬스장 공종은 사용료를 과세로 받는 공간 전용이라 전액 */
  if (f.works) lines = lines.map(l => l.cls === 'land' && /토공|터파기|흙막이|되메우기/.test(l.label.replace(/\s+/g, '')) && !/부지정지|형질|벌목|벌개|임목/.test(l.label.replace(/\s+/g, '')) ? { ...l, cls: 'common' as WCls } : l);
  if (f.type === 'sports') lines = lines.map(l => l.cls === 'common' && /수영장|유아풀|체온유지탕|헬스장/.test(l.label.replace(/\s+/g, '')) ? { ...l, cls: 'tax' as WCls } : l);
  /* 건물 건립공사의 토목 시트 줄은 국세청 회신·집행기준 39-80-1 기준으로 공종별(wclsCivil — 머리 주석 ①~⑤). 운영자 지시 2026-12-07 '토목공정 전체를 제외하지 말고 … 공정별로 구분'. 건축 공종 안 토공사(기초 터파기)는 그대로 */
  /* 철거 묶음(예: '지하구조물 철거') 아래 줄은 이름이 '토 및 지정공사'처럼 일반 공종이어도 옛 구조물을 걷어 내는 공사(그 기초 터파기·되메우기)라 철거와 같이 토지 관련(시행령 제80조, 재소비-208) — 공통으로 잡히던 것(2026-12-19 행복드림센터, 적게 잡는 쪽) */
  const demoSec = (l: WLine) => !!l.sec && /철거$/.test(l.sec.replace(/\s+/g, '')) && !EQUIP_MOVE.test(l.sec.replace(/\s+/g, ''));
  lines = lines.map(l => l.cls === 'common' && demoSec(l) ? { ...l, cls: 'land' as WCls } : l);
  if (isBuilding(f)) { lines = lines.map(l => { if (l.disc !== '토목' || l.cls === 'skip') return l; const c0 = wclsCivil(l.label); return { ...l, cls: c0 === 'common' && demoSec(l) ? 'land' as WCls : c0 }; });
    /* 흙운반·사토 처리는 터파기 흙인지 토지 조성 흙인지 사실판단(서면3팀-1740) — 같은 토목 시트의 토공 줄 금액 비례로 둘로 가름(흙깎기·흙쌓기·절토·성토 몫 → 토지 관련, 터파기·지하층 토공 몫 → 건물) */
    const nl = (x: string) => x.replace(/\s+/g, ''); const civ = lines.filter(l => l.disc === '토목'); const sum = (L: WLine[]) => L.reduce((n, l) => n + l.amt, 0);
    const soilLand = sum(civ.filter(l => l.cls === 'land' && /흙깎|흙깍|흙쌓|절토|성토/.test(nl(l.label)))), soilBld = sum(civ.filter(l => l.cls === 'common' && /터파기|토공/.test(nl(l.label)) && !/운반|사토|잔토/.test(nl(l.label))));
    if (soilLand > 0 && soilBld > 0) { const r = soilLand / (soilLand + soilBld), pc = `${Math.round(r * 1000) / 10}%`;
      lines = lines.flatMap(l => l.disc === '토목' && l.cls === 'common' && /흙운반|사토운반|사토처리|잔토처리|잔토운반|토사운반/.test(nl(l.label)) ? [{ ...l, amt: l.amt * (1 - r), label: `${l.label} — 터파기 흙 몫(토공 금액 비례)` }, { ...l, cls: 'land' as WCls, amt: l.amt * r, label: `${l.label} — 흙깎기·흙쌓기 흙 몫 ${pc}(토공 금액 비례, 서면3팀-1740 사실판단)` }] : [l]); } }
  /* 예시 설정 wsplit — 준공내역서가 실 이름([헬스장]·[도서관] 등)을 단 공종 소제목 줄은 그 실별 금액 비율로 과세 전용·면세 구역 전용으로 가름(집행기준 40-81-6 제1호 실지귀속, 운영자 지시 2026-12-17 '도면 준공내역서 모두 자세하게 검토해') */
  if (f.wsplit?.length) { const nl = (x: string) => x.replace(/\s+/g, ''); const rules = f.wsplit.map(w => ({ ...w, re: new RegExp(w.m), se: w.sec ? new RegExp(w.sec) : null }));
    lines = lines.flatMap(l => { const w = rules.find(r => r.re.test(nl(l.label)) && (!r.se || r.se.test(l.sec ?? ''))); if (!w || l.cls === 'skip' || l.cls === 'ovh') return [l];
      const t = Math.max(0, Math.min(1, w.tax ?? 0)), fr = Math.max(0, Math.min(1 - t, w.free ?? 0)), rest = 1 - t - fr, out: WLine[] = [];
      if (t > 0) out.push({ ...l, cls: 'tax', amt: l.amt * t, label: `${l.label} — 과세 전용 몫${t < 1 ? ` ${Math.round(t * 1000) / 10}%` : ''}(${w.why})` });
      if (fr > 0) out.push({ ...l, cls: 'free', amt: l.amt * fr, label: `${l.label} — 면세·무료 구역 전용 몫${fr < 1 ? ` ${Math.round(fr * 1000) / 10}%` : ''}(${w.why})` });
      if (rest > 1e-9) out.push({ ...l, amt: l.amt * rest, label: `${l.label} — 나머지 몫(같이 쓰는 실)` });
      return out; }); }
  lines = drawMap(f, lines);
  const m = worksAll(); const area = m[f.name]?.area ?? (typeof f.share === 'number' ? f.share : 1); const { eff, sums } = worksCalc(lines, area, wallOk);
  const ws = f.confirmed?.src?.wall; const w: Works = { v: WORKS_V, src, at: new Date().toISOString().slice(0, 10), area, eff, wallOk, sums, lines, ...(ws ? { wallSrc: ws } : {}) }; m[f.name] = w; worksSave(m); return w;
}

/** 옛 규칙 판(v < WORKS_V)으로 나뉜 저장분을, 이 브라우저에 남긴 원본 파일(worksFileSave)로 다시 읽어 지금 규칙으로 다시 나눔 — 담당자가 같은 내역서를 다시 올리지 않아도 된다
 *  (운영자 2026-12-07 '결과가 왜 그대로야' — 사이트를 고쳐도 저장분이 옛 판이면 금액이 그대로였음). 원본이 없는 시설(파일을 남기기 전 저장분)은 그대로 두어 '다시 올리기' 할 일로. 되돌아오는 값: 다시 나눈 시설 이름 */
export async function worksRefresh(org: Org | null, read: (f: File) => Promise<FileTable[]>): Promise<string[]> {
  if (!org) return []; const m = worksAll(); const stale = org.facilities.filter(f => worksStale(f, m[f.name])); if (!stale.length) return [];
  const files = await worksFilesAll(); const done: string[] = [];
  for (const f of stale) { const b = files[f.name]; if (!b) continue;
    try { const ts = await read(new File([b.data as BlobPart], b.name)); const bk = readWorksBook(ts); if (!bk) continue; worksPut(f, b.name, bk.lines); done.push(f.name);   /* v 5 — 옛 저장분의 wallOk 는 따르지 않고 예시 설정 confirmed.wall 로 정함 */ } catch { /* 원본을 못 읽으면 다시 올리기 할 일 그대로 */ } }
  return done;
}

/** 시설 목록에 반영(메모리) — 공종별 금액이 들어온 본공사는 토지 공종 확인을 마친 것으로 보고 공제 몫을 바꾼다 */
export function applyWorks(org: Org | null) {
  if (!org) return; const m = worksAll();
  let dirty = false;
  for (const f of org.facilities) { let w = m[f.name]; if (!w) continue;
    /* 옹벽 넣을지는 저장분이 아니라 예시 설정(confirmed.wall)을 따른다 — 설정이 바뀌면 공제 몫을 다시 계산해 저장(공종 분류표·증빙도 같은 값을 읽게) */
    const wo = f.confirmed?.wall !== false; const L = drawMap(f, w.lines); const ws = f.confirmed?.src?.wall;
    if (w.wallOk !== wo || L.length !== w.lines.length || L.some((l, i) => l.label !== w!.lines[i].label || l.cls !== w!.lines[i].cls || l.amt !== w!.lines[i].amt) || (w.wallSrc ?? '') !== (ws ?? '')) { const c = worksCalc(L, w.area, wo); const { wallSrc: _o, ...rest } = w; w = { ...rest, lines: L, wallOk: wo, eff: c.eff, sums: c.sums, ...(ws ? { wallSrc: ws } : {}) }; m[f.name] = w; dirty = true; }
    f.share = w.eff; f.confirmed = { ...(f.confirmed ?? {}), land: true };
    (f.answers ??= {}).works = { label: `공사 내역서(${w.src}, ${w.at})로 공종을 나눠 공제 몫 ${Math.round(w.eff * 1000) / 10}%${worksStale(f, w) ? ' — 옛 규칙으로 나뉜 저장분이라 내역서를 다시 올리면 국세청 회신·집행기준 39-80-1 기준(지하 터파기·흙막이·구축물은 공제 몫, 부지 정지·철거는 토지 관련)으로 다시 나눔' : ''}`, at: w.at }; }
  if (dirty) worksSave(m);
}

/** 이번 청구에서 뺀 옹벽·석축 몫(공제 몫 차이) — 넣었을 때 공제 몫 − 지금 공제 몫. 확인 뒤 청구(4등급) 금액을 어림하는 데 쓴다 */
export function wallHeld(w: Works | undefined): number { if (!w || w.wallOk || !(w.sums.wall > 0)) return 0; return Math.max(0, worksCalc(w.lines, w.area, true).eff - w.eff); }

export function worksHtml(fac: string, w: Works, esc: (s: string) => string, fmt: (n: number) => string): string {
  const s = w.sums; const direct = s.tax + s.common + s.land + s.free + s.wall + s.civil; const p = (x: number) => direct ? `${Math.round(x / direct * 1000) / 10}%` : '';
  const rows = (['tax', 'common', 'wall', 'land', 'free', 'civil', 'ovh'] as WCls[]).filter(k => s[k] > 0).map(k => `<tr><td>${esc(WCLS_LABEL[k])}</td><td class="num">${fmt(s[k])}</td><td class="num">${k === 'ovh' ? '' : p(s[k])}</td></tr>`).join('');
  return `<b>${esc(fac)}</b> — 공제 몫 <b>${Math.round(w.eff * 1000) / 10}%</b>(유료 구장 전용 전액 + 같이 쓰는 공사 × 유료 면적 ${Math.round(w.area * 1000) / 10}%${w.wallOk ? ' + 옹벽·석축(구축물) × 면적' : s.wall > 0 ? `, 옹벽·석축 ${fmt(s.wall)}원은 부지 경계인지 도면·공유재산대장으로 확인한 뒤 청구 — 지금은 넣지 않음` : ''}${s.civil > 0 ? ', 건물 건립의 토목공사는 뺌' : ''}) <details><summary>공종별 합계·줄 ${w.lines.length}개</summary><table class="data-table"><thead><tr><th>분류</th><th>금액(원)</th><th>직접공사비 중</th></tr></thead><tbody>${rows}</tbody></table><ul class="note">${w.lines.map(l => `<li>${esc(l.label)} — ${fmt(l.amt)}원 · ${esc(WCLS_LABEL[l.cls])}</li>`).join('')}</ul></details>`;
}
