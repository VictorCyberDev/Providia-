import http from 'node:http';
const url='https://provider.invalid/official-scholarship';
const checked=new Date().toISOString().slice(0,10);
const verification=Object.fromEntries(['officialSource','applicationPortal','deadline','funding','eligibility','provider'].map(k=>[k,{status:'confirmed',checkedAt:checked,source:url,method:'collector',evidence:'Disposable synthetic browser fixture'}]));
const record={slug:'runtime-share-synthetic-award',status:'review-only',title:'Synthetic scholarship share test',shortTitle:'Synthetic scholarship share test',summary:'Only for this loopback proof',provider:'Synthetic provider',type:'scholarship',hostCountry:'CA',eligibleCountries:['CA'],levels:['undergraduate'],fields:['any'],funding:'partial',amountText:'Synthetic amount',eligibilityNote:'Synthetic eligibility',lastVerified:checked,deadline:'2031-01-01',officialUrl:url,sources:[url,'https://provider.invalid/synthetic-eligibility'],requirements:[],verification};
http.createServer((req,res)=>{
 const path=new URL(req.url,'http://127.0.0.1:39331');
 if(req.method!=='GET'||path.pathname!=='/rest/v1/collected_opportunities'||path.searchParams.get('status')!=='eq.live'||req.headers.apikey!=='fake-local-preview-key'){res.writeHead(404);res.end();return;}
 res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify([{record}]));
}).listen(39331,'127.0.0.1');
