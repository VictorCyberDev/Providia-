import http from 'node:http';
// Disposable local-only catalogue, no real awards or provider credentials.
const plusDays = (n) => new Date(Date.now()+n*86400000).toISOString().slice(0,10);
const record = {
  slug: 'proofbridge-nearest-scholarship',
  title: 'ProofBridge Nearest Scholarship',
  provider: 'Synthetic QA Foundation',
  status: 'live',
  officialUrl: 'https://proofbridge.example.test/apply',
  sources: ['https://proofbridge.example.test/apply','https://proofbridge.example.test/terms'],
  hostCountry: 'NG',
  eligibleCountries: 'any',
  deadline: plusDays(7),
  lastVerified: plusDays(0),
  levels: ['undergraduate'],
  fields: ['engineering'],
  funding: 'full',
  type: 'scholarship',
  verification: Object.fromEntries(['officialSource','eligibility','deadline','funding','provider','applicationPortal'].map(k=>[k,{status:'confirmed',checkedAt:plusDays(0),source:'https://proofbridge.example.test/apply'}])),
};
http.createServer((req,res)=>{
  const path = new URL(req.url,'http://127.0.0.1:39331');
  if(req.method!=='GET' || path.pathname!=='/rest/v1/collected_opportunities' || path.searchParams.get('status')!=='eq.live' || req.headers.apikey!=='fake-local-preview-key') { res.writeHead(404);res.end();return;}
  console.log("mock catalogue request");
  setTimeout(()=>{if(process.env.QA_CATALOGUE_FAILURE === '503') { res.writeHead(503,{'Content-Type':'application/json'}); res.end('{"message":"Synthetic upstream outage"}'); return; } res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify([{ record }]));},400);
}).listen(39331,'127.0.0.1');
