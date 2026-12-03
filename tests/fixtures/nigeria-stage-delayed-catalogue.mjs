import http from 'node:http';
// Delayed, disposable, empty catalogue REST. The app still has its editorial data.
http.createServer((req,res)=>{
  const path = new URL(req.url,'http://127.0.0.1:39331');
  if(req.method!=='GET' || path.pathname!=='/rest/v1/collected_opportunities' || path.searchParams.get('status')!=='eq.live' || req.headers.apikey!=='fake-local-preview-key') { res.writeHead(404);res.end();return;}
  setTimeout(()=>{res.writeHead(200,{'Content-Type':'application/json'});res.end('[]');},400);
}).listen(39331,'127.0.0.1');
