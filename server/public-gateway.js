import http from 'node:http';

// Fail closed: only browser participant assets and actions are exposed.
const assets = new Set(['/play','/health','/style.css','/app.js','/money.js','/money-audio.js','/music-admin.js','/money-bgm-admin.js','/audio/cash.mp3']);
export function publicRoute(method, path) {
  if (method === 'GET' && assets.has(path)) return true;
  if (method === 'GET' && /^\/api\/activity\/[a-f0-9]{16}\/(?:state|image\/[a-f0-9]{24})$/.test(path)) return true;
  return method === 'POST' && /^\/api\/activity\/[a-f0-9]{16}\/(?:join|answer|swipe)$/.test(path);
}
export function createGateway({port, adminToken, instance}) {
  const agent = new http.Agent({keepAlive:true, maxSockets:256, maxFreeSockets:32});
  const server = http.createServer((req,res)=>{
    function reject(status,error){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify({error}));}
    // Disallow ambiguous paths, encoded path components, absolute-form requests.
    const raw=req.url||'', path=raw.split('?')[0];
    if(!path.startsWith('/')||path.includes('%')||path.includes('\\')||!publicRoute(req.method,path))return reject(403,'Public participant access only');
    if(req.headers.authorization === 'Bearer '+adminToken)return reject(403,'Admin credentials are not accepted on public routes');
    const headers={host:`127.0.0.1:${port}`};
    for(const k of ['authorization','content-type','content-length','accept','accept-encoding'])if(req.headers[k]!==undefined)headers[k]=req.headers[k];
    const upstream=http.request({hostname:'127.0.0.1',port,path:raw,method:req.method,headers,agent,timeout:15000},r=>{
      const out={...r.headers};for(const k of ['connection','keep-alive','transfer-encoding','upgrade','proxy-authenticate','trailer'])delete out[k];
      if(instance&&path==='/health'){out['x-wg-instance']=instance;out['cache-control']='no-store';}
      res.writeHead(r.statusCode,out);r.pipe(res);
    });
    upstream.on('timeout',()=>upstream.destroy());
    upstream.on('error',()=>{if(!res.headersSent)reject(503,'Local game server not ready');else res.destroy()});
    req.on('aborted',()=>upstream.destroy());res.on('close',()=>{if(!res.writableEnded)upstream.destroy()});req.pipe(upstream);
  });
  server.requestTimeout=15000;server.headersTimeout=10000;server.keepAliveTimeout=5000;
  server.on('close',()=>agent.destroy());return server;
}
