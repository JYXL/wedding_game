import http from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
const N=Number(process.argv[2]||300),seconds=Number(process.env.MONEY_TEST_SECONDS||45),port=Number(process.env.LOAD_PORT||18766),base=`http://127.0.0.1:${port}`,secret='money-load-only-'.repeat(4);
const dir=await mkdtemp(join(tmpdir(),'wedding-money-'));const proc=spawn(process.execPath,['server/index.js'],{env:{...process.env,PUBLIC_ORIGIN:'',LOCAL_MODE:'1',DEMO_MODE:'0',LAN_ORIGIN:base,ADMIN_TOKEN:secret,HOST:'127.0.0.1',PORT:String(port),DATA_DIR:dir,MUSIC_DIR:join(dir,'audio')},stdio:['ignore','ignore','inherit']});
const sleep=ms=>new Promise(r=>setTimeout(r,Math.max(0,ms)));const times={};
const agent=new http.Agent({keepAlive:true,maxSockets:150,maxFreeSockets:150});
async function req(path,method='GET',body,token='',metric){const t=performance.now();try{return await new Promise((resolve,reject)=>{const data=body?JSON.stringify(body):null;const r=http.request(base+path,{agent,method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(data?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}:{})}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('error',reject);res.on('end',()=>{try{const v=JSON.parse(Buffer.concat(chunks));assert.ok(res.statusCode>=200&&res.statusCode<300,`${res.statusCode} ${JSON.stringify(v)}`);resolve(v)}catch(e){reject(e)}})});r.setTimeout(15000,()=>r.destroy(Error('HTTP timeout '+path)));r.on('error',reject);r.end(data)})}finally{if(metric)(times[metric]??=[]).push(performance.now()-t)}}
function summary(){return Object.fromEntries(Object.entries(times).map(([k,v])=>{v.sort((a,b)=>a-b);return [k,{requests:v.length,p50_ms:+v[Math.floor(v.length*.5)].toFixed(1),p95_ms:+v[Math.floor(v.length*.95)].toFixed(1),max_ms:+v.at(-1).toFixed(1)}]}))}
try{let ready=false;for(let i=0;i<100;i++){try{await req('/health');ready=true;break}catch{await sleep(100)}}assert.ok(ready);
const {id}=await req('/api/admin/activities','POST',{mode:'money',capacity:N,seconds,rounds:1},secret),p='/api/activity/'+id+'/';
const users=await Promise.all(Array.from({length:N},(_,i)=>req(p+'join','POST',{demoId:'load-'+i,nickname:'player-'+i,consent:true},'','join')));assert.equal(new Set(users.map(x=>x.id)).size,N);
await req(p+'control/next','POST',{},secret);await req(p+'control/start','POST',{},secret);const start=await req(p+'state');assert.equal(start.phase,'COUNTDOWN');const {id:rid,deadline,start:beg}=start.round;
let total=0,closed=0,accepted=0;const scores=new Map();
const polls=users.map(async u=>{await sleep(beg-Date.now()+Math.random()*800);while(Date.now()<deadline){const st=await req(p+'state','GET',undefined,u.token,'poll');assert.equal(st.count,undefined);assert.ok(st.round.leaderboard.length<=10);await sleep(650+Math.random()*200)}});
const swipes=users.map(async(u,i)=>{await sleep(beg-Date.now()+350+Math.random()*350);let seq=0,score=0;while(Date.now()<deadline){const v=await req(p+'swipe','POST',{roundId:rid,requestId:'batch-'+(++seq),count:1+i%5},u.token,'swipe');total++;if(v.result==='CLOSED'){closed++;break}assert.equal(v.result,'OK');accepted+=v.accepted;score=v.score;await sleep(350+Math.random()*100)}scores.set(u.id,score)});
await Promise.all([...swipes,...polls]);await sleep(350);const end=await req(p+'state');assert.equal(end.phase,'REVEALED');const winners=await req(p+'winners','GET',undefined,secret);assert.equal(winners.length,Math.min(3,N));const best=[...scores.values()].filter(n=>n>0).sort((a,b)=>b-a).slice(0,3);assert.deepEqual(winners.map(w=>w.score),best);for(const w of end.round.winners)assert.equal(w.score,scores.get(w.id));const late=await req(p+'swipe','POST',{roundId:rid,requestId:'late',count:10},users[0].token);assert.equal(late.result,'CLOSED');assert.equal((await req(p+'winners','GET',undefined,secret)).length,winners.length);
console.log(JSON.stringify({mode:'money',participants:N,seconds,swipeRequests:total,closedAtDeadline:closed,acceptedNotes:accepted,totalAwards:winners.length,topScores:best,metrics:summary(),note:'Local synthetic HTTP load, not physical swipes, Wi-Fi or public network guarantee.'},null,2));
}finally{agent.destroy();proc.kill();await new Promise(r=>proc.once('exit',r));await rm(dir,{recursive:true,force:true})}
