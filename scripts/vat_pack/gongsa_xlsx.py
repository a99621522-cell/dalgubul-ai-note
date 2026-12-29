"""공사별 공제 근거 엑셀(세무서 제출용) — 공사비 매입세액을 왜·얼마나 돌려받는지 공사마다 단계별로.
2026-12-20 운영자 '공사를로 환급한 이유를 준공도면 준공명세서를 이유로 각 공정별로 어떻게 나누어서 나왔는지 각 공사별로 엑셀로 정리해서
세무서에 근거를 제시할 수 있도록 자세하게 정리해. 세무서 공무원도 도면이나 명세서 보고는 모를거야' → '그렇게해'(저장소로).
사용: python3 -I scripts/vat_pack/gongsa_xlsx.py <분기 묶음을 푼 폴더> <시설 자료 yml> <출력.xlsx> [--local <json>]
  시설 자료 yml: data/vat/gongsa/<지자체>.yml (면적 표·공사 설명·비율로 나눈 공사). --local: 금액이 든 설명을 덧씌우는 저장소 밖 파일.
  읽는 것: 각 분기 06 엑셀 「세금계산서별 근거」, 첨부_준공내역서/공사내역서_공종분류_<시설>.csv(화면이 준공내역서를 공종별로 나눈 표).
  검사: 도면 면적으로 다시 계산한 공제 몫 = 공종분류 csv 의 공제 몫, 공종 합 = 분류별 합(±5원), 비율 공사의 줄마다 공제 = 세액 × 비율."""
import sys, glob, csv, re, json, collections, warnings
import openpyxl, yaml
from openpyxl.styles import Font, Alignment, PatternFill, Border, Side
from openpyxl.utils import get_column_letter
warnings.filterwarnings('ignore')
A = [a for a in sys.argv[1:] if not a.startswith('--')]
Z, SPEC, OUT = A[0], A[1], A[2]
LOCAL = json.load(open(sys.argv[sys.argv.index('--local') + 1])) if '--local' in sys.argv else {}
SP = yaml.safe_load(open(SPEC, encoding='utf-8'))
N = lambda s: int(str(s).replace(',', '') or 0) if s not in (None, '') else 0

# ---------- 06 세금계산서별 근거 (모든 분기) ----------
INV = collections.defaultdict(list)
for d in sorted(glob.glob(Z + '/20*')):
    q = d.split('/')[-1]; ql = q[:4] + '년 ' + q[6] + '분기'
    rows = list(openpyxl.load_workbook(glob.glob(d + '/06_*.xlsx')[0], read_only=True)['세금계산서별 근거'].iter_rows(values_only=True))
    h = next(i for i, r in enumerate(rows) if r and '시설' in r and '판정' in r); H = rows[h]; ix = {k: H.index(k) for k in H if k}
    for r in rows[h + 1:]:
        if not r or not r[ix['공급자']]: continue
        INV[r[ix['시설']]].append(dict(q=ql, dt=r[ix['작성일자']], ap=r[ix['승인번호']] or '(카드·승인번호 없음)', sup=r[ix['공급자']], reg=r[ix['공급자 사업자등록번호']],
                                      item=r[ix['품목·사업명']], amt=N(r[ix['공급가액']]), tax=N(r[ix['세액']]), ded=N(r[ix['공제로 옮기는 세액']]), why=r[ix['판정']]))

# ---------- 공종 분류표 csv ----------
def load_cls(fac):
    f = sorted(glob.glob(f'{Z}/*/첨부_준공내역서/공사내역서_공종분류_{fac}.csv'))[0]
    rows = list(csv.reader(open(f, encoding='utf-8-sig')))
    meta = {r[0]: r[1] for r in rows[:4] if len(r) >= 2}
    i = next(i for i, r in enumerate(rows) if r and r[0] == '공종')
    lines = [r for r in rows[i + 1:] if len(r) >= 4 and r[0]]
    j = next(i for i, r in enumerate(rows) if r and r[0] == '분류')
    sums = {r[0]: int(r[1]) for r in rows[j + 1:i] if len(r) >= 2 and r[0]}
    return meta, lines, sums

def code(t):
    for p, c in (('과세 시설 전용', 'tax'), ('같이 쓰는 공종', 'common'), ('토지 조성', 'land'), ('무료 구역 전용', 'free'), ('간접비', 'ovh'), ('옹벽·석축', 'wall')):
        if t.startswith(p): return c
    raise SystemExit('분류 모름: ' + t)

CLS = {  # 쉬운 말 · 공제 비율 설명 · 근거
 'tax':    ('① 유료 시설에만 쓰임', '100%(전액)', '사용료를 받는(과세) 시설에만 쓰인 공사라 그 매입세액은 전부 과세사업 몫 — 부가가치세법 제38조 제1항, 시행령 제81조 제1항(실지귀속)'),
 'common': ('② 유료·무료가 같이 씀', '과세 면적 비율', '어느 한쪽에만 쓰였다고 나눌 수 없는 공사(건물 뼈대·배수·포장·조경 등)라 유료 시설 면적 비율만큼만 공제 — 시행령 제81조 제4항'),
 'wall':   ('③ 옹벽·석축(구축물)', '과세 면적 비율', '콘크리트·돌로 따로 쌓아 시설 부지를 받치는 구조물은 땅이 아니라 감가상각자산(구축물)이라 공제 대상, 같이 쓰는 부지라 면적 비율 — 집행기준 39-80-1, 조심2014부3273·조심2013부1373, 심사부가2010-0206·2008-0092'),
 'land':   ('④ 땅을 고르는 공사', '0%(공제 안 함)', '흙깎기·흙쌓기·부지 정지·임목 제거·기존 건물 철거는 토지의 가치를 높이는 비용이라 공제하지 않음 — 부가가치세법 제39조 제1항 제7호, 시행령 제80조, 집행기준 39-80-1'),
 'free':   ('⑤ 무료·면세 구역에만 쓰임', '0%(공제 안 함)', '사용료를 받지 않는 구역(족구장·놀이터·보도·면세 주차장·도서관 쪽 등)에만 쓰인 공사라 과세사업과 관계없음 — 부가가치세법 제39조 제1항 제4호·제7호'),
 'ovh':    ('⑥ 간접비', '직접공사비와 같은 비율', '안전·환경·품질관리비처럼 공사 전체에 붙는 비용이라 위 ①~⑤ 직접공사비의 공제 몫과 같은 비율로 나눔'),
}

# ---------- 시설 자료(yml) ----------
MAIN = [dict(m, rows=[(r['구분'], r['곳'], r['면적']) for r in m['rows']]) for m in SP['main']]
SUB = [(x['key'], x['what'], LOCAL.get('sub', {}).get(x['key'], {}).get('how', x['how']), LOCAL.get('sub', {}).get(x['key'], {}).get('formula', x['formula']), x['src']) for x in SP['sub']]

# ---------- 서식 ----------
wb = openpyxl.Workbook(); wb.remove(wb.active)
TH = Side(style='thin', color='999999'); BD = Border(left=TH, right=TH, top=TH, bottom=TH)
HF = PatternFill('solid', fgColor='DCE6F1'); SF = PatternFill('solid', fgColor='F2F2F2'); KF = PatternFill('solid', fgColor='FFF2CC')
WR = Alignment(wrap_text=True, vertical='top')
class S:
    def __init__(s, title, widths): s.ws = wb.create_sheet(title[:31]); s.r = 1; [s.ws.column_dimensions.__getitem__(get_column_letter(i + 1)).__setattr__('width', w) for i, w in enumerate(widths)]
    def t(s, text, size=13): c = s.ws.cell(s.r, 1, text); c.font = Font(bold=True, size=size); s.r += 1
    def p(s, text, span=8, bold=False, fill=None):
        c = s.ws.cell(s.r, 1, text); c.alignment = WR; c.font = Font(bold=bold)
        if fill: c.fill = fill
        s.ws.merge_cells(start_row=s.r, start_column=1, end_row=s.r, end_column=span)
        tw = sum((s.ws.column_dimensions[get_column_letter(i + 1)].width or 10) for i in range(span)); per = max(20, int(tw / 1.55))
        s.ws.row_dimensions[s.r].height = max(16, 16 * sum(1 + len(x) // per for x in text.split('\n'))); s.r += 1
    def row(s, vals, head=False, fill=None, fmt=None, merge=None):
        for i, v in enumerate(vals):
            c = s.ws.cell(s.r, i + 1, v); c.border = BD; c.alignment = WR
            if head: c.font = Font(bold=True); c.fill = HF
            elif fill: c.fill = fill
            if isinstance(v, (int, float)) and not isinstance(v, bool): c.number_format = (fmt or {}).get(i, '#,##0')
        nl = 1
        for i, v in enumerate(vals):
            if v is None or isinstance(v, (int, float)): continue
            cols = range(i, merge[1]) if merge and i == merge[0] - 1 else [i]
            w = sum(s.ws.column_dimensions[get_column_letter(j + 1)].width or 10 for j in cols); per = max(4, int(w / 1.55))
            nl = max(nl, sum(1 + len(x) // per for x in str(v).split('\n')))
        if merge:
            for j in range(merge[0] + 1, merge[1] + 1): s.ws.cell(s.r, j).border = BD
            s.ws.merge_cells(start_row=s.r, start_column=merge[0], end_row=s.r, end_column=merge[1])
        s.r += 1; s.ws.row_dimensions[s.r - 1].height = max(16, 15.5 * nl)
    def gap(s): s.r += 1

# ---------- 0. 읽는 법 ----------
s = S('① 읽는 법', [110])
s.t(SP['title'], 15)
for x in SP['intro']:
    s.p(x, span=1, bold=x.startswith('■'))

# ---------- 각 공사 ----------
SUMROWS = []
for m in MAIN:
    meta, lines, sums = load_cls(m['key']); area = m['area']
    direct = sum(v for k, v in sums.items() if k != 'ovh'); eff_csv = float(meta['공종을 나눈 뒤 공제 몫'].rstrip('%')) / 100
    eff = (sums.get('tax', 0) + (sums.get('common', 0) + sums.get('wall', 0)) * area) / direct
    assert abs(round(eff, 4) - eff_csv) < 0.00006, (m['name'], eff, eff_csv)
    assert abs(sum(int(r[2]) for r in lines) - sum(sums.values())) <= 5, m['name']
    inv = sorted(INV[m['key']], key=lambda x: (x['q'], str(x['dt'])))
    tt, td = sum(x['tax'] for x in inv), sum(x['ded'] for x in inv)
    SUMROWS.append((m['name'], '준공내역서 공종별', round(eff_csv, 4), len(inv), sum(x['amt'] for x in inv), tt, td, m['short']))
    s = S(m['short'], [6, 40, 14, 26, 28, 16, 66, 16, 15])
    s.t(f'{m["name"]} — 공사비 매입세액 공제 근거', 15)
    s.p(f'한눈에: 청구 기간의 이 공사 세금계산서 {len(inv)}장, 세액 {tt:,}원 가운데 {td:,}원({eff_csv:.2%})을 공제로 옮깁니다.', 9, True, KF)
    s.p(f'이 공사로 지은 것: {m["what"]}', 9); s.p(f'확인한 자료: {m["docs"]}', 9); s.gap()
    s.t('1단계 — 준공도면으로 본 면적: 과세 면적 비율'); s.row(['', '구역·실', '면적(㎡)', '구분'], head=True)
    for i, (k, nm, a) in enumerate(m['rows'], 1): s.row([i, nm, a, k], fill=SF if '뺌' in k else None, fmt={2: '#,##0.00'})
    s.p(f'계산: {m["formula"]}', 9, True, KF)
    for x in m['note']: s.p('· ' + x, 9)
    s.gap()
    s.t('2단계 — 준공내역서 공종을 여섯 가지로 나눔')
    s.row(['', '분류', '공제 비율', '뜻과 근거'], head=True, merge=(4, 7))
    for k in ('tax', 'common', 'wall', 'land', 'free', 'ovh'):
        if sums.get(k): s.row(['', CLS[k][0], CLS[k][1], CLS[k][2]], merge=(4, 7))
    s.gap(); s.t('공종별 분류표(준공내역서 금액 — 부가가치세 뺀 공급가액)')
    s.row(['번호', '공종(준공내역서 이름)', '준공 금액(원)', '분류', '공제 비율', '공제 대상 금액(원)', '이렇게 나눈 까닭'], head=True)
    for i, r in enumerate(lines, 1):
        c = code(r[1]); amt = int(r[2]); rate = 1.0 if c == 'tax' else area if c in ('common', 'wall') else 0.0 if c in ('land', 'free') else eff
        lab, _, det = r[0].partition(' — ')
        why = (det + ' / ' if det else '') + (r[3] if r[3] and r[3] != r[1] else CLS[c][2])
        s.row([i, lab, amt, CLS[c][0], rate, round(amt * rate), why], fmt={4: '0.00%'})
    s.gap(); s.t('공제 몫 계산')
    s.row(['', '분류', '금액(원)', '공제 비율', '', '공제 대상 금액(원)'], head=True)
    tot_d = 0
    for k in ('tax', 'common', 'wall', 'land', 'free'):
        if not sums.get(k): continue
        rate = 1.0 if k == 'tax' else area if k in ('common', 'wall') else 0.0; d = round(sums[k] * rate); tot_d += d
        s.row(['', CLS[k][0], sums[k], rate, '', d], fmt={3: '0.00%'})
    s.row(['', '직접공사비 합계(①~⑤)', direct, tot_d / direct, '', tot_d], fill=KF, fmt={3: '0.00%'})
    if sums.get('ovh'): s.row(['', CLS['ovh'][0], sums['ovh'], eff, '', round(sums['ovh'] * eff)], fmt={3: '0.00%'})
    s.p(f'공제 몫 = (① {sums.get("tax",0):,} + (②+③) {sums.get("common",0)+sums.get("wall",0):,} × {area:.2%}) ÷ 직접공사비 {direct:,} = {eff_csv:.2%}  — 간접비(⑥)는 같은 비율이라 공사 전체의 공제 몫도 {eff_csv:.2%}', 9, True, KF)
    s.gap(); s.t('3단계 — 세금계산서(선금·기성금·준공금)마다 적용')
    s.p(f'준공내역서는 공사 전체의 내역이라, 이 공사 이름으로 받은 세금계산서는 모두 같은 공제 몫 {eff_csv:.2%}를 곱합니다(원 단위 반올림).', 9)
    s.row(['', '분기(신고서)', '작성일자', '공급자', '승인번호', '공급가액(원)', '품목·사업명', '세액(원)', '공제 세액(원)'], head=True)
    for x in inv: s.row(['', x['q'], x['dt'], x['sup'], x['ap'], x['amt'], x['item'], x['tax'], x['ded']])
    s.row(['', '합계', '', f'{len(inv)}장', '', sum(x['amt'] for x in inv), '', tt, td], fill=KF)
    s.ws.freeze_panes = None

# ---------- 비율로 나눈 공사 ----------
s = S('⑦ 비율로 나눈 공사', [6, 40, 14, 26, 28, 16, 66, 16, 15])
s.t('비율로 나눈 공사 — 준공내역서 공종 대신 도면의 면적·길이·개수로 그 공사 전체에 한 비율', 15)
s.p('아래 공사는 공사 내역이 한 가지 물건·마감뿐이어서, 그 물건이 놓인 자리를 도면으로 세어 유료 시설 몫을 정했습니다.', 9)
for key, what, how, f, src in SUB:
    inv = sorted(INV[key], key=lambda x: (x['q'], str(x['dt']))); tt, td = sum(x['tax'] for x in inv), sum(x['ded'] for x in inv)
    rate = float(re.search(r'= ([\d.]+)%', f)[1]) / 100
    for x in inv: assert abs(x['ded'] - x['tax'] * rate) <= max(2, x['tax'] * 0.0006), (key, x)
    SUMROWS.append((key.split('(')[0], '도면 비율', round(rate, 4), len(inv), sum(x['amt'] for x in inv), tt, td, '⑦ 비율로 나눈 공사'))
    s.gap(); s.t('■ ' + key, 12)
    s.p(f'무엇: {what}', 9); s.p(f'어떻게 셌나: {how}', 9); s.p(f'계산: {f}', 9, True, KF); s.p(f'자료: {src}', 9)
    s.row(['', '분기(신고서)', '작성일자', '공급자', '승인번호', '공급가액(원)', '품목·사업명', '세액(원)', '공제 세액(원)'], head=True)
    for x in inv: s.row(['', x['q'], x['dt'], x['sup'], x['ap'], x['amt'], x['item'], x['tax'], x['ded']])
    s.row(['', '합계', '', f'{len(inv)}장', '', sum(x['amt'] for x in inv), '', tt, td], fill=KF)

# ---------- 공사별 합계(맨 앞 두 번째) ----------
s = S('② 공사별 합계', [44, 18, 12, 10, 18, 18, 18, 20]); wb.move_sheet(s.ws, offset=-(len(wb.sheetnames) - 2))
s.t(f"공사별 합계 — 청구 기간({SP['period']}) 세금계산서", 15)
s.row(['공사', '나눈 방법', '공제 몫', '세금계산서', '공급가액(원)', '세액(원)', '공제로 옮기는 세액(원)', '자세히'], head=True)
for r in SUMROWS: s.row(list(r[:2]) + [r[2]] + list(r[3:]), fmt={2: '0.00%'})
s.row(['합계', '', None, sum(r[3] for r in SUMROWS), sum(r[4] for r in SUMROWS), sum(r[5] for r in SUMROWS), sum(r[6] for r in SUMROWS), ''], fill=KF)
s.p('공제 몫 = 공제로 옮기는 세액 ÷ 세액. 세금계산서마다 원 단위로 반올림해 합계가 몇 원 다를 수 있습니다.', 8)
s.p('이 밖의 시설 지출(유료 구장 전용 시설물·운영비 등)은 각 분기 06 엑셀 「세금계산서별 근거」에 시설·판정과 함께 있습니다.', 8)

# ---------- 용어 풀이 ----------
s = S('⑧ 용어 풀이', [24, 100])
s.t('용어 풀이', 15); s.row(['용어', '쉬운 말'], head=True)
for a, b in [('매입세액', '물건·공사를 살 때 낸 부가가치세. 과세 매출(사용료)을 내는 데 쓴 것이면 매출세액에서 빼 줌(공제)'),
             ('공제받지 못할 매입세액', '과세사업과 관계없다고 보아 빼 주지 않은 매입세액. 당초 신고에서 이 공사비 세액이 여기에 들어 있었음'),
             ('과세 시설 / 면세·무료 구역', '사용료를 부가가치세 포함으로 받는 곳(수영장·헬스장·배드민턴장·테니스장·축구장·야구장·풋살장) / 사용료를 받지 않거나 면세인 곳(족구장·놀이터·보도·도서관·가족센터·직영 주차장 등)'),
             ('실지귀속', '어느 시설에 쓰였는지 분명한 지출은 그 시설로 바로 나눔(시행령 제81조 제1항)'),
             ('공통매입세액 / 면적 비율 안분', '유료·무료가 같이 쓰는 공사의 세액은 유료 시설이 차지하는 면적 비율만큼만 공제(시행령 제81조 제4항)'),
             ('준공내역서', '공사가 끝난 뒤 실제로 한 공사 항목(공종)마다 수량·단가·금액을 적은 표. 공사비가 어디에 얼마 들었는지 보여 줌'),
             ('준공도면 / 실시설계 도면', '실제로 지은 모양을 그린 도면 / 짓기 전 최종 설계 도면. 실마다·구역마다 면적과 위치를 확인할 수 있음'),
             ('공종', '공사 항목(예: 토공, 철근콘크리트, 포장공, 설비공사)'),
             ('토공·부지 정지', '땅을 깎거나(흙깎기·절토) 쌓아(흙쌓기·성토) 평평하게 만드는 공사 — 땅값을 높이는 일이라 공제 안 함'),
             ('터파기·흙막이 가시설', '건물 지하층을 짓기 위해 땅을 파고, 파는 동안 흙이 무너지지 않게 임시로 막는 공사 — 건물을 짓는 공사라 공제 대상(면적 비율)'),
             ('옹벽·석축', '높은 땅이 무너지지 않게 콘크리트나 돌로 쌓은 벽 — 땅과 따로 있는 구조물(구축물)이라 공제 대상. 무료 구역만 받치면 공제 안 함'),
             ('구축물', '건물은 아니지만 땅 위에 따로 만든 시설(옹벽·포장·배수 구조물 등). 땅과 달리 감가상각되는 자산이라 매입세액 공제 대상'),
             ('맹암거(유공관)', '인조잔디 구장 밑에 묻어 빗물을 빼는 구멍 뚫린 관 — 구장 밑에만 있으면 그 구장 전용'),
             ('보조기층', '포장(인조잔디·아스팔트) 바로 밑에 까는 자갈층'),
             ('클레이', '야구장 내야에 까는 흙 포장'),
             ('간접비', '안전관리·환경관리·품질시험비처럼 공사 전체에 붙는 비용'),
             ('관급자재 / 사급자재', '구가 따로 사서 공사 업체에 대 준 자재 / 공사 업체가 직접 사서 쓴 자재'),
             ('선금·기성금·준공금', '공사비를 나눠 주는 것 — 시작할 때(선금), 공사 중 한 만큼(기성금), 끝난 뒤(준공금). 세금계산서가 그때마다 나옴'),
             ('공급가액 / 세액', '부가가치세를 뺀 공사 금액 / 그 10%인 부가가치세')]:
    s.row([a, b])
for ws in wb:
    ws.page_setup.orientation = 'landscape'; ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.sheet_properties.pageSetUpPr.fitToPage = True; ws.page_setup.fitToWidth = 1; ws.page_setup.fitToHeight = 0
    ws.page_margins.left = ws.page_margins.right = 0.4; ws.page_margins.top = ws.page_margins.bottom = 0.5
    ws.print_options.horizontalCentered = True
    ws.oddFooter.center.text = '&A — &P / &N쪽'
wb.save(OUT)
print('saved', OUT, [(r[0][:20], r[2], r[6]) for r in SUMROWS], sum(r[6] for r in SUMROWS))
