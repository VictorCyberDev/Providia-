from pathlib import Path
source = Path(__file__).with_name('scholarship-guest-next-action.sql').read_text()
import sqlite3
def query(sessions, events=(), config=True, allow=True):
    q=source.replace("extract(epoch from e.at)", "e.at")
    if config: q=q.replace("values (cast(null as bigint), cast(null as bigint))","values (10000, 15000)")
    if allow: q=q.replace("values (cast(null as text))","values ('/opportunities/alpha'), ('/opportunities/beta'), ('/opportunities/beta')")
    db=sqlite3.connect(":memory:")
    db.execute("attach database ':memory:' as public")
    db.create_function("to_timestamp",1,lambda x:x)
    db.execute("create table public.analytics_events(session_id text, path text, kind text, name text, at integer)")
    db.executemany("insert into public.analytics_events values (?,?,?,?,?)", [*sessions,*events])
    return db.execute(q).fetchone()
a='/opportunities/alpha'; b='/opportunities/beta'; signup='scholarship_signup_intent'; provider='scholarship_official_click'
def row(i,p,time,name=None): return (str(i),p,'view' if name is None else 'event',name,time)
v=[row(i,a,10000) for i in range(60)]
acted=[row(i,a,10001,signup) for i in range(20)] + [row(i,a,10001,provider) for i in range(20,40)]
assert query(v, acted)==('DIRECTIONAL_ONLY', 60,20,20,0,20)
assert query(v, acted,config=False)==('NO_VERIFIED_WINDOW',None,None,None,None,None)
assert query(v, acted,allow=False)==('NO_VERIFIED_WINDOW',None,None,None,None,None)
assert query(v[:49], acted)==('NOT_REPORTABLE',None,None,None,None,None)
assert query(v, [row(0,a,10001,signup)])==('NOT_REPORTABLE',None,None,None,None,None)
both=[row(i,a,10001,signup) for i in range(20,25)]
assert query(v, acted+both)==('DIRECTIONAL_ONLY',60,20,15,5,20)
noise=[row(0,a,10001,signup),row(2,b,10001,provider),row(40,a,9999,provider),row(41,a,10000,provider),row(42,a,11800,provider),row(43,a,15000,provider),row(80,a,13201),row(80,a,13202,provider),row(81,a,10500),row(81,b,10500),row(81,a,10600,provider),row(82,'/opportunities/other',10001)]
assert query(v, acted+noise)==('DIRECTIONAL_ONLY',60,20,20,0,20)
repeat=[row(20,b,10002), row(20,b,10003,signup), row(20,a,10005,signup),row(0,a,10400)]
assert query(v, acted+repeat)==('DIRECTIONAL_ONLY',60,20,20,0,20)
assert query(v, acted+[row(0, a,10000,provider)])==('DIRECTIONAL_ONLY',60,20,20,0,20)
print('9 local SQLite SQL-contract assertions passed with adapter only for PostgreSQL epoch functions.')
