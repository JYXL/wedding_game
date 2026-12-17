import {configureTimeouts,isMediaUpload} from './http-timeouts.js';
import http from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';

// Participant routes remain deliberately small. Admin routes are separately
// classified and require a strong bearer token. HTTPS is enforced by default;
// an explicit HTTP deployment can disable that check, but bearer tokens then
// travel in cleartext and must only be used on trusted networks.
const assets = new Set(['/play','/health','/style.css','/app.js','/welcome.js','/lottery.js','/money.js','/money-audio.js','/music-admin.js','/money-bgm-admin.js','/audio/cash.mp3']);
const activity = id => `/api/activity/${id}`;
const activityId = '[a-f0-9]{16}';

export function publicRoute(method, path) {
  if (method === 'GET' && assets.has(path)) return true;
  if (method === 'GET' && new RegExp(`^${activity(activityId)}/(?:state|image/[a-f0-9]{24})$`).test(path)) return true;
  return method === 'POST' && new RegExp(`^${activity(activityId)}/(?:join|answer|swipe)$`).test(path);
}

export function adminRoute(method, path) {
  if (method === 'GET' && path === '/admin') return 'ui';
  if (path === '/api/admin/session' && ['GET','POST','DELETE'].includes(method)) return 'api';
  if (path.startsWith('/api/admin/')) return 'api';
  if (method === 'GET' && (path === '/screen' || path === '/audio/go.wav' ||
      /^\/audio\/(?:ready|three|two|one|money-bgm)\.mp3$/.test(path) ||
      new RegExp(`^${activity(activityId)}/qr-public$`).test(path))) return 'screen';
  if (method === 'GET' && new RegExp(`^${activity(activityId)}/(?:music|qr|winners)$`).test(path)) return 'api';
  if (method === 'POST' && new RegExp(`^${activity(activityId)}/control/[a-z-]+$`).test(path)) return 'api';
  return false;
}

function digest(value) {
  return createHash('sha256').update(String(value ?? '')).digest();
}
function secureEqual(a, b) {
  return timingSafeEqual(digest(a), digest(b));
}
function loopback(address) {
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address);
}
function hasAdminSessionCookie(req) {
  return String(req.headers.cookie || '').split(';').some(part => part.trim().startsWith('wg_admin_session='));
}
function secureViaTrustedProxy(req) {
  // Never trust X-Forwarded-Proto from an internet client. Caddy runs on the
  // same host and connects to this gateway through loopback.
  return Boolean(req.socket.encrypted) || (loopback(req.socket.remoteAddress) && String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https');
}

export function createGateway({port, adminToken, instance, adminPublic = false, adminRequireHttps = true}) {
  const agent = new http.Agent({keepAlive:true, maxSockets:256, maxFreeSockets:32});
  const server = http.createServer((req,res)=>{
    function reject(status,error,extra={}){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...extra});res.end(JSON.stringify({error}));}
    // Disallow ambiguous paths, encoded path components, absolute-form requests.
    const raw=req.url||'', path=raw.split('?')[0];
    if(!path.startsWith('/')||path.includes('%')||path.includes('\\'))return reject(403,'Public participant access only');

    const adminKind=adminRoute(req.method,path);
    const authorization=String(req.headers.authorization||'');
    const adminCredential=Boolean(adminToken) && secureEqual(authorization,`Bearer ${adminToken}`);
    const adminSession=hasAdminSessionCookie(req);
    const adminState=req.method==='GET' && new RegExp(`^${activity(activityId)}/state$`).test(path) && (adminCredential||adminSession);

    if(adminKind || adminState){
      if(!adminPublic)return reject(403,'Remote admin access is disabled');
      if(adminRequireHttps && !secureViaTrustedProxy(req))return reject(426,'Remote admin access requires HTTPS. Configure Caddy and use the HTTPS domain.');
      if(adminKind==='screen'&&!adminCredential&&!adminSession)return reject(403,'请先在同一浏览器登录主持人后台，再打开现场大屏');
      // The backend validates the bearer token or HttpOnly admin session cookie.
      // The gateway only enforces the exposure policy and never trusts cookie presence as authentication.
    }else if(!publicRoute(req.method,path)){
      return reject(403,'Public participant access only');
    }else if(adminCredential){
      // Do not let the administrator credential leak into participant-only
      // endpoints. The state endpoint is the only shared route that accepts it.
      return reject(403,'Admin credentials are not accepted on participant routes');
    }

    const headers={host:`127.0.0.1:${port}`,'x-forwarded-host':String(req.headers.host||''),'x-forwarded-proto':(loopback(req.socket.remoteAddress)&&String(req.headers['x-forwarded-proto']||'').toLowerCase()==='https')?'https':(req.socket.encrypted?'https':'http'),'x-forwarded-for':String(req.socket.remoteAddress||'')};
    for(const k of ['authorization','cookie','origin','sec-fetch-site','content-type','content-length','accept','accept-encoding'])if(req.headers[k]!==undefined)headers[k]=req.headers[k];
    // Direct LAN screens need no login. Mark proxied screen resources for
    // authentication by the backend, which owns the session store.
    if(adminKind==='screen')headers['x-wg-require-admin']='1';
    const mediaTransfer=isMediaUpload(req.method,path)||path==='/api/admin/welcome-photo'||path==='/api/admin/music/file'||path==='/audio/money-bgm.mp3';
    const upstream=http.request({hostname:'127.0.0.1',port,path:raw,method:req.method,headers,agent,timeout:mediaTransfer?60000:15000},r=>{
      const out={...r.headers};for(const k of ['connection','keep-alive','transfer-encoding','upgrade','proxy-authenticate','trailer'])delete out[k];
      if(instance&&path==='/health'){out['x-wg-instance']=instance;out['cache-control']='no-store';}
      res.writeHead(r.statusCode,out);r.pipe(res);
    });
    upstream.on('timeout',()=>upstream.destroy());
    upstream.on('error',()=>{if(!res.headersSent)reject(503,'Local game server not ready');else res.destroy()});
    req.on('aborted',()=>upstream.destroy());res.on('close',()=>{if(!res.writableEnded)upstream.destroy()});req.pipe(upstream);
  });
  configureTimeouts(server);
  server.on('close',()=>agent.destroy());return server;
}
