import concurrent.futures, datetime, hashlib, json, pathlib, re, urllib.request, urllib.error
ROOT=pathlib.Path(__file__).resolve().parents[1]
PAGES=[
 '/', '/opportunities', '/scholarships',
 '/opportunities/the-cannes-lions-2027-scholarship',
 '/opportunities/crassh-visiting-fellowships-20272028',
 '/opportunities/toyota-scholarship-program',
 '/newsroom/crassh-global-south-fellowship-2028-african-researchers',
 '/newsroom/cannes-lions-scholarship-2027-eligibility-deadline-guide',
 '/newsroom/toyota-scholarship-2026-us-partner-verification-checklist',
 '/signup?utm_source=newsroom&utm_medium=organic&utm_campaign=growth-guides-20261105',
 '/signup/email','/login','/pricing','/partners/ambassador',
 '/api/health','/api/pricing','/admin/growth/tracker','/api/admin/growth-tracker','/api/growth/read_state'
]
def check(path):
 url='https://providia.app'+path
 for attempt in range(2):
  try:
   with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Providia-Production-QA/1.0'}),timeout=30) as response:
    status=response.status; final=response.url; body=response.read().decode('utf-8','replace')
   break
  except urllib.error.HTTPError as e:
   status=e.code; final=e.url; body=e.read().decode('utf-8','replace');break
  except Exception as e:
   if attempt==1:return {'path':path,'error':type(e).__name__,'passed':False}
 row={'path':path,'status':status,'final_url':final,'checked_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'body_sha256':hashlib.sha256(body.encode()).hexdigest()}
 row['passed']= status in (401,403,404) if path.startswith('/api/admin/') or path.startswith('/api/growth/') else status==200
 if path.startswith('/admin/'):
  row['auth_boundary']=any(x in final for x in ['/login','/signup']) or 'sign in' in body.lower() or 'log in' in body.lower()
  row['passed']=row['passed'] and row['auth_boundary']
 if path.startswith('/newsroom/'):
  row['canonical']=re.findall(r'<link[^>]+rel="canonical"[^>]+href="([^"]+)',body)
  row['signup_cta']='growth-guides-20261105' in body and '/signup?' in body
  row['plus_cta']='href="/pricing"' in body
  row['sources']='Official sources' in body
  row['passed']=row['passed'] and bool(row['canonical']) and row['signup_cta'] and row['plus_cta'] and row['sources']
 if path=='/opportunities/the-cannes-lions-2027-scholarship':
  row['source_details_match']='26 June 1997' in body and '00:01 GMT' in body and 'not restricted to postgraduate students' in body
  row['passed']=row['passed'] and row['source_details_match']
 if path=='/api/pricing':row['pricing']=json.loads(body)
 return row
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool: rows=list(pool.map(check,PAGES))
out=ROOT/'docs/growth/recovery-20261105';out.mkdir(parents=True,exist_ok=True)
(out/'public-smoke.json').write_text(json.dumps(rows,indent=2))
print(json.dumps(rows,indent=2))
