import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import net from 'node:net';
import {createGateway} from '../server/public-gateway.js';

const root=resolve('.');
async function freePort(){const s=net.createServer();await new Promise((ok,fail)=>{s.once('error',fail);s.listen(0,'127.0.0.1',ok)});const p=s.address().port;await new Promise(r=>s.close(r));return p;}
const close=s=>new Promise(r=>{s.close(r);s.closeAllConnections?.()});

test('admin session login issues HttpOnly cookie, restores automatically, and logout revokes it', {timeout:30000}, async()=>{
  const backendPort=await freePort(),key='c'.repeat(64),dir=await mkdtemp(join(tmpdir(),'wg-admin-session-'));
  const gateway=createGateway({port:backendPort,adminToken:key,adminPublic:true,adminRequireHttps:false});
  await new Promise((ok,fail)=>{gateway.once('error',fail);gateway.listen(0,'127.0.0.1',ok)});
  const base=`http://127.0.0.1:${gateway.address().port}`;
  const child=spawn(process.execPath,['server/index.js'],{cwd:root,env:{...process.env,LOCAL_MODE:'1',DEMO_MODE:'0',HOST:'127.0.0.1',PORT:String(backendPort),PUBLIC_ORIGIN:base,ADMIN_TOKEN:key,DATA_DIR:dir,TRUST_PROXY:'0',MONEY_BGM_FILE:''},stdio:'ignore'});
  const req=(path,{method='GET',data,cookie,origin=base,headers={}}={})=>fetch(base+path,{method,headers:{...(data?{'content-type':'application/json'}:{}),...(cookie?{cookie}:{}),...(origin?{origin}:{}),...headers},body:data?JSON.stringify(data):undefined,credentials:'same-origin'});
  try{
    let ready=false;for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${backendPort}/health`)).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,50))}assert.ok(ready);
    assert.equal((await req('/api/admin/session')).status,401,'new browser has no admin session');
    assert.equal((await req('/api/admin/activities')).status,401,'admin APIs remain protected');
    assert.equal((await req('/api/admin/session/login',{method:'POST',data:{token:'wrong'}})).status,401,'wrong token is rejected');
    assert.equal((await req('/api/admin/session/login',{method:'POST',data:{token:key},origin:'http://evil.example'})).status,403,'cross-origin login is rejected');
    const login=await req('/api/admin/session/login',{method:'POST',data:{token:key}});
    assert.equal(login.status,200);assert.deepEqual(await login.json(),{authenticated:true,expiresIn:28800});
    const setCookie=login.headers.get('set-cookie');assert.ok(setCookie);assert.match(setCookie,/wg_admin_session=/);assert.match(setCookie,/HttpOnly/i);assert.match(setCookie,/SameSite=Strict/i);assert.match(setCookie,/Max-Age=28800/);assert.doesNotMatch(setCookie,/Secure/i,'raw HTTP cookie is not marked Secure because it would not be sent over HTTP');
    const cookie=setCookie.split(';')[0];
    assert.equal((await req('/api/admin/session',{cookie})).status,200,'page reload restores session from cookie');
    const rows=await req('/api/admin/activities',{cookie});assert.equal(rows.status,200,'HttpOnly cookie authorizes admin APIs without exposing bearer token to JavaScript');assert.deepEqual(await rows.json(),[]);
    const created=await req('/api/admin/activities',{method:'POST',cookie,data:{mode:'money',capacity:300}});assert.equal(created.status,201);
    const {id}=await created.json();
    const screen='/screen?id='+id;
    const qr='/api/activity/'+id+'/qr-public';
    const resources=[screen,qr,'/audio/go.wav',...['ready','three','two','one','money-bgm'].map(name=>'/audio/'+name+'.mp3')];
    for(const path of resources){
      assert.equal((await req(path)).status,403,path);
      assert.equal((await req(path,{cookie:'wg_admin_session=invalid'})).status,401,path);
      const response=await req(path,{cookie});
      assert.equal(response.status,200,path);
      assert.equal(response.headers.get('cache-control'),'no-store');
      if(path===screen)assert.match(await response.text(),/data-page="screen"/);
      else if(path===qr)assert.match(response.headers.get('content-type'),/^image\/svg/);
      else assert.equal(response.headers.get('content-type'),path.endsWith('.wav')?'audio/wav':'audio/mpeg');
    }
    const entry=await (await req('/api/admin/wedding',{method:'POST',cookie,data:{}})).json();
    const data={id:entry.id,groom:'小宇',bride:'小雅',date:'2026-10-01',greeting:'欢迎大家',photo:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='};
    assert.equal((await req('/api/admin/welcome',{method:'POST',data})).status,401);
    const saved=await req('/api/admin/welcome',{method:'POST',cookie,data});
    assert.equal(saved.status,200);
    const profile=await saved.json();
    const photoPath='/api/admin/welcome-photo?id='+entry.id+'&v='+profile.photoVersion;
    assert.equal((await req(photoPath)).status,401);
    const photo=await req(photoPath,{cookie});
    assert.equal(photo.status,200);
    assert.equal(photo.headers.get('content-type'),'image/png');
    assert.match(photo.headers.get('cache-control'),/no-store/);
    assert.equal(Buffer.from(await photo.arrayBuffer()).toString('base64'),data.photo.split(',')[1]);
    const state=await (await req('/api/activity/'+entry.id+'/state')).json();
    assert.deepEqual(state.welcome,profile);
    assert.equal('photo' in state.welcome,false);
    assert.equal((await req('/api/admin/welcome',{method:'POST',cookie,data:{...data,photo:null}})).status,200);
    assert.equal((await req(photoPath,{cookie})).status,404);
    const logout=await req('/api/admin/session',{method:'DELETE',cookie});assert.equal(logout.status,200);
    assert.match(logout.headers.get('set-cookie')||'',/Max-Age=0/);
    assert.equal((await req(screen,{cookie})).status,401,'logout also revokes remote screen access');
    assert.equal((await req('/api/admin/session',{cookie})).status,401,'revoked session cannot be restored');
    assert.equal((await req('/api/admin/activities',{cookie})).status,401,'revoked session cannot access admin APIs');
  }finally{
    await close(gateway);
    if(child.exitCode===null&&child.signalCode===null){const done=new Promise(r=>child.once('exit',r));child.kill();await done}
    await rm(dir,{recursive:true,force:true});
  }
});

test('admin frontend restores via cookie and never embeds or persists the admin token', async()=>{
  const {readFile}=await import('node:fs/promises');
  const [html,app,music,bgm]=await Promise.all([
    readFile('web/admin.html','utf8'),readFile('web/app.js','utf8'),
    readFile('web/music-admin.js','utf8'),readFile('web/money-bgm-admin.js','utf8')
  ]);
  assert.match(app,/api\/admin\/session\/login/);
  assert.match(app,/api\/admin\/session','GET'/);
  assert.match(app,/credentials:'same-origin'/);
  assert.match(html,/id="logout"/);
  const adminCode=app.slice(app.indexOf('async function admin()'),app.indexOf('async function screen()'));
  assert.doesNotMatch(adminCode,/localStorage\./i,'admin token/session is not stored by frontend JavaScript');
  assert.doesNotMatch(html,/value="[a-f0-9]{32,}"/i);
  assert.doesNotMatch(music+bgm,/Authorization:\s*['"]Bearer/);
});
