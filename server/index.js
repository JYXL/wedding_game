import {configureTimeouts} from './http-timeouts.js';
import http from 'node:http';
import { MoneyBgm, MAX_BGM } from './money-bgm.js';
import { mkdirSync, readFileSync, createReadStream, statSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localOrigin, publicOrigin, qrSvg } from './local-qr.js';
import { timingSafeEqual, randomBytes } from 'node:crypto';
import { Store, sampleQuestions, fail, str, hash } from './store.js';
import { searchMusic, resolveCatalog, parseRef } from './music-search.js';
import { musicRoot, localAudio, saveAudio, onlineUrl, validateSong, MAX_AUDIO } from './music.js';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const env=process.env;
const local=env.LOCAL_MODE==='1';
const demo=local||env.DEMO_MODE==='1';
const lanOrigin=local?(env.PUBLIC_ORIGIN?publicOrigin(env.PUBLIC_ORIGIN):localOrigin(env.LAN_ORIGIN||'http://127.0.0.1:'+(env.PORT||3000))):null;
const adminToken=env.ADMIN_TOKEN;
if(!adminToken||((local||!demo)&&adminToken.length<32))throw Error('Set ADMIN_TOKEN (32+ characters in production)');
if(!demo&&(!env.WX_APPID||!env.WX_SECRET))throw Error('Set WX_APPID and WX_SECRET');
const dir=resolve(env.DATA_DIR||'data');mkdirSync(dir,{recursive:true});
// Only an explicitly configured local MP3 is read; no request-controlled paths.
const defaultMoneyBgm=resolve(root,'data/music/victory-45s.mp3');
const customMoneyBgm=env.MONEY_BGM_FILE?resolve(env.MONEY_BGM_FILE):existsSync(defaultMoneyBgm)?defaultMoneyBgm:null;
if(customMoneyBgm){const st=statSync(customMoneyBgm);if(!/\.mp3$/i.test(customMoneyBgm)||!st.isFile()||st.size<1||st.size>16*1024*1024)throw Error('MONEY_BGM_FILE must be a local MP3 (1 byte to 16 MiB)');console.log('Money BGM: custom local clip (prepare 45 seconds before use)')}else console.log('Money BGM: supplied wedding audio (local playback)');
const moneyBgm=new MoneyBgm(dir,customMoneyBgm,resolve(root,'web','audio','wedding-bgm.mp3'));
const store=new Store(resolve(dir,'games.sqlite'));
const musicDir=musicRoot(resolve(env.MUSIC_DIR||resolve(dir,'music')));
async function resolvedUrl(source,song){if(!parseRef(source))return onlineUrl(source);const track=await resolveCatalog(source);if(song&&(song.title!==track.title||song.artist!==track.artist))fail(409,'歌曲信息已变化，请重新搜索录入');return track.url}
const assets={'/':'index.html','/admin':'admin.html','/screen':'screen.html','/play':'play.html','/app.js':'app.js','/welcome.js':'welcome.js','/lottery.js':'lottery.js','/style.css':'style.css','/music-admin.js':'music-admin.js','/money.js':'money.js','/money-audio.js':'money-audio.js','/money-bgm-admin.js':'money-bgm-admin.js','/audio/ready.mp3':'audio/ready.mp3','/audio/three.mp3':'audio/three.mp3','/audio/two.mp3':'audio/two.mp3','/audio/one.mp3':'audio/one.mp3','/audio/go.wav':'audio/go.wav','/audio/cash.mp3':'audio/cash.mp3','/audio/rush.mp3':'audio/rush.mp3'};
const mime={wav:'audio/wav',mp3:'audio/mpeg',html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8'};
const token=req=>req.headers.authorization?.startsWith('Bearer ')?req.headers.authorization.slice(7):'';
const isLoopback=req=>['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
const ADMIN_SESSION_COOKIE='wg_admin_session';
const ADMIN_SESSION_TTL_MS=8*60*60*1000;
const adminSessions=new Map();
const cookieValue=(req,name)=>{
  const prefix=name+'=';
  for(const part of String(req.headers.cookie||'').split(';')){
    const item=part.trim();
    if(item.startsWith(prefix))return item.slice(prefix.length);
  }
  return '';
};
const sessionKey=req=>cookieValue(req,ADMIN_SESSION_COOKIE);
function validAdminSession(req){
  const value=sessionKey(req);if(!value)return false;
  const key=hash(value),record=adminSessions.get(key);
  if(!record)return false;
  if(record.expiresAt<=Date.now()){adminSessions.delete(key);return false;}
  return true;
}
const bearerAdmin=req=>timingSafeEqual(Buffer.from(hash(token(req))),Buffer.from(hash(adminToken)));
const isAdmin=req=>(!local||!env.PUBLIC_ORIGIN||isLoopback(req))&&(bearerAdmin(req)||validAdminSession(req));
const requireAdmin=req=>{if(!isAdmin(req))fail(401,'主持人登录已失效，请重新登录')};
function requestIsSecure(req){
  return Boolean(req.socket.encrypted)||(isLoopback(req)&&String(req.headers['x-forwarded-proto']||'').toLowerCase()==='https');
}
function requestHasSameOrigin(req){
  const origin=req.headers.origin;
  if(!origin)return true;
  try{
    const expectedHost=String(req.headers['x-forwarded-host']||req.headers.host||'').toLowerCase();
    const expectedProto=String(req.headers['x-forwarded-proto']||(requestIsSecure(req)?'https':'http')).toLowerCase();
    const parsed=new URL(origin);
    if(parsed.host.toLowerCase()!==expectedHost||parsed.protocol!==expectedProto+':')return false;
    if(String(req.headers['sec-fetch-site']||'').toLowerCase()==='cross-site')return false;
    return true;
  }catch{return false;}
}
function createAdminSession(req,res){
  const value=randomBytes(32).toString('base64url'),key=hash(value),now=Date.now();
  for(const [k,v] of adminSessions)if(v.expiresAt<=now)adminSessions.delete(k);
  while(adminSessions.size>=256)adminSessions.delete(adminSessions.keys().next().value);
  adminSessions.set(key,{expiresAt:now+ADMIN_SESSION_TTL_MS});
  const secure=requestIsSecure(req)?'; Secure':'';
  res.setHeader('Set-Cookie',`${ADMIN_SESSION_COOKIE}=${value}; Path=/; Max-Age=${Math.floor(ADMIN_SESSION_TTL_MS/1000)}; HttpOnly; SameSite=Strict${secure}`);
}
function destroyAdminSession(req,res){
  const value=sessionKey(req);if(value)adminSessions.delete(hash(value));
  const secure=requestIsSecure(req)?'; Secure':'';
  res.setHeader('Set-Cookie',`${ADMIN_SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict${secure}`);
}
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
function audioFile(res,source){const a=localAudio(musicDir,source);res.writeHead(200,{'Content-Type':a.type,'Content-Length':a.size,'Cache-Control':'no-store'});const stream=createReadStream(a.file);stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res)}
async function rawAudio(req,max=MAX_AUDIO){let n=0;const chunks=[];for await(const c of req){n+=c.length;if(n>max)fail(413,'音频超过大小限制');chunks.push(c)}return Buffer.concat(chunks)}
function binary(res,type,data,cache='no-store'){res.writeHead(200,{'Content-Type':type,'Cache-Control':cache});res.end(Buffer.from(data))}
async function body(req,limit=8*1024*1024){if(!String(req.headers['content-type']||'').startsWith('application/json'))fail(415,'需要 application/json');let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>limit)fail(413,'请求太大');chunks.push(c)}try{const v=JSON.parse(Buffer.concat(chunks).toString());if(!v||Array.isArray(v)||typeof v!=='object')throw Error();return v}catch{fail(400,'JSON 格式错误')}}
const rate=new Map();
function rateKey(k,max,ms){const now=Date.now();let v=rate.get(k);if(!v||now>=v.end){v={n:0,end:now+ms};rate.set(k,v)}if(++v.n>max)fail(429,'操作过于频繁')}
function limit(req,key,max,ms){const ip=env.TRUST_PROXY==='1'?String(req.headers['x-real-ip']||req.socket.remoteAddress):req.socket.remoteAddress;rateKey(ip+':'+key,max,ms)}
const cleanup=setInterval(()=>{for(const[k,v]of rate)if(v.end<Date.now())rate.delete(k)},60000);cleanup.unref();
async function wechatJSON(url){let out;try{out=await (await fetch(url,{signal:AbortSignal.timeout(10000)})).json()}catch{fail(502,'微信接口暂时不可用')}if(out.errcode)fail(502,`微信接口错误 ${out.errcode}`);return out}
async function identity(b){if(demo&&b.demoId)return 'demo:'+str(b.demoId,100,'模拟身份');const code=str(b.code,200,'微信登录凭证');if(!env.WX_APPID||!env.WX_SECRET)fail(503,'未配置微信 AppID/Secret');const u=new URL('https://api.weixin.qq.com/sns/jscode2session');u.search=new URLSearchParams({appid:env.WX_APPID,secret:env.WX_SECRET,js_code:code,grant_type:'authorization_code'});const v=await wechatJSON(u);if(!v.openid)fail(502,'微信身份获取失败');return 'wx:'+v.openid}
let accessToken='',accessExpires=0;
async function qr(aid){store.activity(aid);if(!env.WX_APPID||!env.WX_SECRET)fail(503,'请配置微信 AppID/Secret');if(Date.now()>=accessExpires){const u=new URL('https://api.weixin.qq.com/cgi-bin/token');u.search=new URLSearchParams({grant_type:'client_credential',appid:env.WX_APPID,secret:env.WX_SECRET});const v=await wechatJSON(u);accessToken=v.access_token;accessExpires=Date.now()+(v.expires_in-120)*1000}const r=await fetch('https://api.weixin.qq.com/wxa/getwxacodeunlimit?access_token='+encodeURIComponent(accessToken),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scene:aid,page:'pages/index/index',check_path:env.WX_CODE_ENV==='release',env_version:env.WX_CODE_ENV||'trial',width:430}),signal:AbortSignal.timeout(10000)});const t=r.headers.get('content-type')||'';if(!t.startsWith('image/')){let e={};try{e=await r.json()}catch{}fail(502,`小程序码生成失败 ${e.errcode||r.status}`)}return {type:t,bytes:Buffer.from(await r.arrayBuffer())}}
const server=http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob: https:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try{
    const url=new URL(req.url,'http://localhost'),p=url.pathname,m=req.method;
    const remoteScreen=req.headers['x-wg-require-admin']==='1';
    if(remoteScreen)requireAdmin(req);
    if(p==='/api/admin/session/login'&&m==='POST'){
      if(!requestHasSameOrigin(req))fail(403,'跨站登录请求已拒绝');
      const clientIp=isLoopback(req)&&req.headers['x-forwarded-for']?String(req.headers['x-forwarded-for']):String(req.socket.remoteAddress||'unknown');
      rateKey('admin-login:'+clientIp,10,60000);
      const b=await body(req,2048),supplied=String(b.token||'');
      if(!timingSafeEqual(Buffer.from(hash(supplied)),Buffer.from(hash(adminToken))))fail(401,'主持人密钥无效');
      createAdminSession(req,res);
      return json(res,200,{authenticated:true,expiresIn:Math.floor(ADMIN_SESSION_TTL_MS/1000)});
    }
    if(p==='/api/admin/session'){
      if(m==='GET'){
        if(!validAdminSession(req))fail(401,'尚未登录或登录已过期');
        return json(res,200,{authenticated:true,expiresIn:Math.max(0,Math.floor((adminSessions.get(hash(sessionKey(req))).expiresAt-Date.now())/1000))});
      }
      if(m==='DELETE'){
        if(!requestHasSameOrigin(req))fail(403,'跨站退出请求已拒绝');
        destroyAdminSession(req,res);
        return json(res,200,{authenticated:false});
      }
      fail(405,'Method not allowed');
    }
    if(local&&env.PUBLIC_ORIGIN&&p==='/admin'&&!isLoopback(req))fail(403,'Admin is available only on the host PC');
    if(p==='/api/admin/money-bgm'){requireAdmin(req);if(m==='GET')return json(res,200,moneyBgm.info());if(m==='POST'){const b=await body(req,1024);return json(res,200,moneyBgm.settings(b))}if(m==='DELETE')return json(res,200,moneyBgm.reset())}
    if(m==='POST'&&p==='/api/admin/money-bgm/upload'){
      requireAdmin(req);
      const params=url.searchParams,end=params.get('endSeconds');
      return json(res,201,moneyBgm.upload(params.get('name')||'',Number(params.get('duration')),
        await rawAudio(req,MAX_BGM),Number(params.get('startSeconds')||0),end?Number(end):null));
    }
    if(m==='GET'&&p==='/audio/money-bgm.mp3'){
      const a=moneyBgm.file();
      if(a.custom&&!isLoopback(req)&&req.socket.remoteAddress!==req.socket.localAddress)fail(403,'Custom music is available only on the host PC');
      return binary(res,a.type,readFileSync(a.file),'no-store');
    }
    if(m==='GET'&&assets[p]){if(p==='/play'&&!demo)fail(404,'仅本地演示模式开放');const f=assets[p];return binary(res,mime[f.split('.').pop()],readFileSync(resolve(root,'web',f)),f.startsWith('audio/')&&!remoteScreen?'public, max-age=3600':'no-store')}
    if(m==='GET'&&p==='/health')return json(res,200,{ok:true,demo,local,lanOrigin,public:!!(local&&env.PUBLIC_ORIGIN)});
    if(p==='/api/admin/songs'){requireAdmin(req);if(m==='GET')return json(res,200,store.songs());if(m==='POST'){const song=validateSong(await body(req,32768),musicDir);if(song.kind==='url'){const track=await resolveCatalog(song.source);if(track.title!==song.title||track.artist!==song.artist)fail(409,'歌曲信息已变化，请重新搜索试听');}return json(res,201,store.saveSong(song))}}
    if(m==='POST'&&p==='/api/admin/music/search'){requireAdmin(req);limit(req,'music-search',60,60000);return json(res,200,await searchMusic(await body(req,8192)))}
    if(m==='POST'&&p==='/api/admin/music/upload'){requireAdmin(req);const data=await rawAudio(req);return json(res,201,{source:saveAudio(musicDir,url.searchParams.get('name')||'',data)})}
    if(m==='POST'&&p==='/api/admin/music/resolve'){requireAdmin(req);const b=await body(req,8192);if(b.kind==='local'){localAudio(musicDir,b.source);return json(res,200,{url:'/api/admin/music/file?name='+encodeURIComponent(b.source),local:true})}if(b.kind==='url')return json(res,200,{url:await resolvedUrl(b.source),local:false});fail(400,'无效音频来源')}
    if(m==='GET'&&p==='/api/admin/music/file'){requireAdmin(req);return audioFile(res,url.searchParams.get('name'))}
    const songDelete=/^\/api\/admin\/songs\/([a-f0-9]{24})$/.exec(p);if(m==='DELETE'&&songDelete){requireAdmin(req);return json(res,200,store.deleteSong(songDelete[1]))}
    if(m==='GET'&&p==='/api/admin/sample'){requireAdmin(req);return json(res,200,sampleQuestions)}
    if(m==='POST'&&p==='/api/admin/welcome'){
      requireAdmin(req);
      return json(res,200,store.saveWelcome(await body(req,6*1024*1024)));
    }
    if(m==='GET'&&p==='/api/admin/welcome-photo'){
      requireAdmin(req);
      const photo=store.get('SELECT mime,photo FROM wedding_welcome WHERE wedding=? AND photoVersion=?',
        str(url.searchParams.get('id'),16,'婚礼编号'),str(url.searchParams.get('v'),24,'照片版本'));
      if(!photo?.photo)fail(404,'婚纱照不存在');
      return binary(res,photo.mime,photo.photo,'private, no-store');
    }
    if(m==='POST'&&p==='/api/admin/wedding'){
      requireAdmin(req);
      await body(req,1024);
      return json(res,200,store.wedding());
    }
    if(m==='DELETE'&&p==='/api/admin/wedding'){
      requireAdmin(req);
      const b=await body(req,1024);
      return json(res,200,store.clearWedding(str(b.id,16,'婚礼编号')));
    }
    if(m==='GET'&&p==='/api/admin/activities'){requireAdmin(req);return json(res,200,store.all('SELECT id,name,finished,created FROM activities ORDER BY created DESC'))}
    if(m==='POST'&&p==='/api/admin/activities'){requireAdmin(req);return json(res,201,store.create(await body(req)))}
    const av=/^\/api\/avatar\/([a-f0-9]{24})$/.exec(p);if(m==='GET'&&av){const x=store.get('SELECT avatar,avatar_type FROM people WHERE id=?',av[1]);if(!x?.avatar)fail(404,'头像不存在');return binary(res,x.avatar_type,x.avatar,'private, max-age=60')}
    const match=/^\/api\/activity\/([a-f0-9]{16})(?:\/(.*))?$/.exec(p);if(!match)fail(404,'Not found');const [,aid,action='state']=match;
    if(m==='GET'&&action==='music'){requireAdmin(req);const a=store.activity(aid),r=store.round(a);if(!r?.music||!['WAITING','ACTIVE'].includes(store.phase(a,r,Date.now())))fail(409,'当前没有待播放歌曲');const song=JSON.parse(r.music);if(song.kind==='local'){localAudio(musicDir,song.source);return json(res,200,{url:'/api/admin/music/file?name='+encodeURIComponent(song.source),local:true,roundId:r.id})}return json(res,200,{url:await resolvedUrl(song.source,song),local:false,roundId:r.id})}
    if(m==='GET'&&action==='state'){const a=isAdmin(req);const person=token(req)&&!a?store.auth(token(req),aid):null;const s=store.liveState(aid,person,a);if(s.mode==='money')s.moneyAudio=moneyBgm.publicInfo();return json(res,200,s)}
    if(m==='GET'&&action.startsWith('image/')){const rid=action.slice(6),a=store.activity(aid),r=store.get('SELECT * FROM rounds WHERE activity=? AND id=?',aid,rid);if(!r?.image)fail(404,'图片不存在');const phase=store.phase(a,r,Date.now());if(!isAdmin(req)&&(r.pos!==a.current||!['ACTIVE','LOCKED','REVEALED'].includes(phase)))fail(403,'图片尚未公布');return binary(res,r.image_type,r.image,'private, max-age=60')}
    if(m==='POST'&&action==='join'){limit(req,'join',1000,60000);const b=await body(req,600000);store.activity(aid);const ident=await identity(b);return json(res,200,store.join(aid,ident,b))}
    if(m==='POST'&&action==='swipe'){const person=store.auth(token(req),aid);rateKey('swipe:'+person.id,10,1000);const b=await body(req,2048);return json(res,200,store.swipe(store.liveId(aid),person,b,Date.now()))}
    if(m==='POST'&&action==='answer'){const person=store.auth(token(req),aid);const b=await body(req,8192);const received=Date.now();return json(res,200,store.submit(store.liveId(aid),person,b,received))}
    if(m==='GET'&&action==='qr'){requireAdmin(req);if(local){store.activity(aid);return binary(res,'image/svg+xml',qrSvg(lanOrigin+'/play?id='+aid))}const q=await qr(aid);store.run('INSERT OR REPLACE INTO qr_codes VALUES(?,?,?)',aid,q.type,q.bytes);return binary(res,q.type,q.bytes)}
    if(m==='GET'&&action==='qr-public'){if(local){store.activity(aid);return binary(res,'image/svg+xml',qrSvg(lanOrigin+'/play?id='+aid))}const q=store.get('SELECT mime,data FROM qr_codes WHERE activity=?',aid);if(!q)fail(404,'尚未生成小程序码');return binary(res,q.mime,q.data)}
    if(m==='GET'&&action==='winners'){requireAdmin(req);return json(res,200,store.winners(aid))}
    if(m==='POST'&&action.startsWith('control/')){requireAdmin(req);const b=await body(req,8192);return json(res,200,store.control(aid,action.slice(8),b))}
    fail(404,'Not found');
  }catch(e){if(!e.status)console.error('request failed:',e.name,e.code||'');if(!res.headersSent)json(res,e.status||500,{error:e.status?e.message:'服务端错误'});else res.end()}
});
configureTimeouts(server);
server.listen(Number(env.PORT||3000),env.HOST||'127.0.0.1',()=>console.log(`Wedding Games running on ${env.HOST||'127.0.0.1'}:${env.PORT||3000} (demo=${demo})`));
const moneyTimer=setInterval(()=>{try{store.settleDueMoney()}catch(e){console.error('money settlement:',e.message)}},250);moneyTimer.unref();
function stop(){clearInterval(moneyTimer);server.close(()=>{store.close();process.exit(0)});setTimeout(()=>process.exit(1),5000).unref()}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
