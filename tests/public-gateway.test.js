import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {createGateway,publicRoute} from '../server/public-gateway.js';
import {qrSvg} from '../server/local-qr.js';
async function bind(s){await new Promise((ok,fail)=>{s.once('error',fail);s.listen(0,'127.0.0.1',ok)});return s.address().port;}
const close=s=>new Promise(r=>{s.close(r);s.closeAllConnections?.()});
test('participant allowlist rejects privileged and ambiguous routes',()=>{
 const p='/api/activity/'+'a'.repeat(16)+'/';
 for(const x of ['/admin','/screen','/api/admin/activities','/audio/money-bgm.mp3','/audio/wedding-bgm.mp3',p+'winners',p+'qr',p+'qr-public',p+'music',p+'control/start','/play/../admin','/api%2fadmin/activities'])assert.equal(publicRoute('GET',x),false,x);
 assert.equal(publicRoute('POST',p+'control/start'),false);assert.equal(publicRoute('POST',p+'swipe'),true);assert.equal(publicRoute('POST',p+'answer'),true);assert.equal(publicRoute('GET',p+'state'),true);
});
test('gateway integration: public QR, 300 guests, participant auth, and admin isolation',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'wg-public-'));const probe=net.createServer();const port=await bind(probe);await close(probe);
 const key='a'.repeat(64),origin='https://games.example.com',base=`http://127.0.0.1:${port}`;
 const gateway=createGateway({port,adminToken:key}),gp=await bind(gateway),pub=`http://127.0.0.1:${gp}`;
 const child=spawn(process.execPath,['server/index.js'],{env:{...process.env,LOCAL_MODE:'1',DEMO_MODE:'0',HOST:'127.0.0.1',PORT:String(port),PUBLIC_ORIGIN:origin,ADMIN_TOKEN:key,DATA_DIR:dir,TRUST_PROXY:'0',MONEY_BGM_FILE:''},stdio:'ignore'});
 const request=(host,path,data,token)=>fetch(host+path,{method:data?'POST':'GET',headers:{...(data?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:data?JSON.stringify(data):undefined});
 try{
  let ready=false;for(let i=0;i<100;i++){try{if((await fetch(base+'/health')).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,50))}assert.ok(ready);
  assert.equal((await(await request(pub,'/health')).json()).lanOrigin,origin);
  assert.equal((await request(base,'/admin')).status,200);assert.equal((await request(pub,'/play')).status,200);
  for(const f of ['/app.js','/style.css','/money.js','/money-audio.js','/money-bgm-admin.js','/music-admin.js','/audio/cash.mp3'])assert.equal((await request(pub,f)).status,200,f);
  const a=await(await request(base,'/api/admin/activities',{mode:'money',capacity:300},key)).json(),p='/api/activity/'+a.id+'/';
  assert.equal(await(await request(base,p+'qr',null,key)).text(),qrSvg(origin+'/play?id='+a.id));
  for(const route of ['/admin','/screen','/api/admin/activities','/audio/money-bgm.mp3','/audio/wedding-bgm.mp3',p+'music',p+'winners',p+'qr',p+'qr-public'])assert.equal((await request(pub,route,null,key)).status,403,route);
  assert.equal((await request(pub,p+'state',null,key)).status,403);
  assert.equal((await request(pub,p+'control/start',{},key)).status,403);
  const joins=await Promise.all(Array.from({length:300},(_,i)=>request(pub,p+'join',{demoId:'guest-'+i,nickname:'Guest '+i,consent:true})));
  assert.equal(joins.filter(r=>r.status===200).length,300);const people=await Promise.all(joins.map(r=>r.json()));
  const states=await Promise.all(people.map(u=>request(pub,p+'state',null,u.token)));assert.ok(states.every(r=>r.status===200));
  const state=await states[0].json();assert.equal(state.count,undefined);assert.equal(state.mode,'money');
  assert.equal((await(await request(base,p+'state',null,key)).json()).count,300);
  assert.equal((await request(pub,p+'join',{demoId:'guest-301',nickname:'Guest 301',consent:true})).status,409);
 }finally{await close(gateway);if(child.exitCode===null&&child.signalCode===null){const done=new Promise(r=>child.once('exit',r));child.kill();await done}await rm(dir,{recursive:true,force:true});}
});
