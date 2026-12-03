import http from 'node:http';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const fixture=JSON.parse(readFileSync(new URL('./femi-bewaji.review.json',import.meta.url),'utf8'));
const switchPath=process.env.FEMI_EPHEMERAL_ENABLE_FILE;
assert.ok(switchPath?.startsWith('/tmp/'));
assert.equal(fixture.record.status,'review-only');
assert.equal(fixture.reviewOnly,true);
assert.equal(fixture.releaseStatus,'unapproved');
assert.ok(!('opens' in fixture.record));
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1:39319');
  if(req.method!=='GET'||url.pathname!=='/rest/v1/collected_opportunities'||url.searchParams.get('status')!=='eq.live'||req.headers.apikey!=='fake-local-preview-key'){
    res.writeHead(404);res.end();return;
  }
  res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
  // Emulate the public API result ONLY in this ephemeral process. The actual fixture
  // never has publication status and no persistence/network connector is available.
  res.end(JSON.stringify(existsSync(switchPath) ? [{record:fixture.record}] : []));
});
server.listen(39319,'127.0.0.1');
