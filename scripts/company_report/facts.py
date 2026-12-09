import csv,json,sys,glob,os
os.chdir('/home/user/dalgubul-ai-note')
names=sys.argv[1].split(',')
c=json.load(open('scripts/state/dart_corp.json'))
codes={k:v for k,v in c.items() if isinstance(v,dict) and v.get('daegu') and any(n in v.get('name','') for n in names)}
def rows(p):
    try: return list(csv.DictReader(open(p,encoding='utf-8')))
    except Exception as e: return []
def eok(x):
    try: return f"{int(float(x))/1e8:,.1f}"
    except: return x
for code,v in codes.items():
    out=open(f'/tmp/claude-0/-home-user-dalgubul-ai-note/58d36c0f-1968-5d2a-8eb8-94cb41052e7a/scratchpad/nine/{v["name"]}.facts.txt','w')
    P=lambda *a: print(*a,file=out)
    P('##',code,v)
    P('# 연간 재무(억 원)')
    for r in rows('scripts/data/company_financials.csv'):
        if r['corp_code']==code: P(r['year'],r['fs'],'매출',eok(r['revenue']),'영업',eok(r['operating_income']),'순',eok(r['net_income']),'자산',eok(r['total_assets']),'부채',eok(r['total_liabilities']),'자본',eok(r['total_equity']),r['source_url'])
    P('# 분기')
    for r in rows('scripts/data/company_financials_q.csv'):
        if r['corp_code']==code: P(r['year'],'Q'+r['quarter'],r['fs'],'매출',eok(r['revenue']),'영업',eok(r['operating_income']),'순',eok(r['net_income']),'누적매출',eok(r['revenue_cum']),'누적영업',eok(r['operating_income_cum']),'전년동기매출',eok(r['revenue_prev']),'derived',r['derived'])
    P('# 잠정')
    for r in rows('data/dart/prelim.csv'):
        if r['corp_code']==code: P({k:r[k] for k in ('rcept_dt','year','quarter','fs','revenue','operating_income','net_income','revenue_prev','operating_income_prev','unit_note','report_nm')})
    for f,ks in [('scripts/data/company_employees.csv',('year','employees','regular','contract','male','female','avg_tenure','avg_salary')),('scripts/data/company_employees_half.csv',('year','employees','regular','contract')),('scripts/data/company_rnd.csv',('year','rnd_won','ratio_pct')),('scripts/data/company_products.csv',('year','segment','product','use','share_pct')),('scripts/data/company_investments.csv',None),('data/dart/performance.csv',None),('data/dart/mgmt.csv',None),('data/dart/future.csv',None),('data/dart/report_notes.csv',None),('data/dart/ir.csv',None),('data/dart/capex_scan.csv',None)]:
        rr=[r for r in rows(f) if r.get('corp_code')==code]
        if rr:
            P('#',f)
            for r in rr: P({k:r[k] for k in ks} if ks else {k:val for k,val in r.items() if val and k not in('corp_code','source_url','url','as_of')})
    out.close()
    print(v['name'],code)
