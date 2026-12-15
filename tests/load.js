import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {wav} from './wav.js';
const music=process.argv.includes('--music');const rounds=music?3:5;
const N=Number(process.argv[2]||300),port=Number(process.env.LOAD_PORT||18765),base=`http://127.0.0.1:${port}`,secret='load-test-only-'.repeat(4);
const dir=await mkdtemp(join(tmpdir(),'wedding-load-'));const proc=spawn(process.execPath,['server/index.js'],{env:{...process.env,PUBLIC_ORIGIN:'',LOCAL_MODE:'1',DEMO_MODE:'0',LAN_ORIGIN:base,ADMIN_TOKEN:secret,HOST:'127.0.0.1',PORT:String(port),DATA_DIR:dir,MUSIC_DIR:join(dir,'audio')},stdio:['ignore','ignore','inherit']});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const times={};
async function req(path,method='GET',body,token='',metric){const t=performance.now();try{const r=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});const v=await r.json();assert.ok(r.ok,`${r.status} ${JSON.stringify(v)}`);return v}finally{if(metric)(times[metric]??=[]).push(performance.now()-t)}}
function summary(){const out={};for(const [name,a]of Object.entries(times)){const v=a.sort((x,y)=>x-y);out[name]={requests:v.length,p50_ms:+v[Math.floor(v.length*.5)].toFixed(1),p95_ms:+v[Math.floor(v.length*.95)].toFixed(1),max_ms:+v.at(-1).toFixed(1)}}return out}
try{let ready=false;for(let i=0;i<100;i++){try{await req('/health');ready=true;break}catch{await sleep(100)}}assert.ok(ready,'server failed to start');
if(music){const r=await fetch(base+'/api/admin/music/upload?name=fixture.wav',{method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/octet-stream'},body:wav(30)});assert.ok(r.ok);const {source}=await r.json();for(let i=0;i<3;i++)await req('/api/admin/songs','POST',{title:'Fixture '+i,artist:'Synthetic test',platform:'local',kind:'local',source,durationMs:30000,confirmed:true},secret)}
const {id}=await req('/api/admin/activities','POST',{name:'load test',capacity:N,seconds:30,wedding:true,...(music?{mode:'music'}:{})},secret);const p='/api/activity/'+id+'/';
const users=await Promise.all(Array.from({length:N},(_,i)=>req(p+'join','POST',{demoId:'load-'+i,nickname:'player-'+i,consent:true},'', 'join')));
assert.equal(new Set(users.map(x=>x.id)).size,N);assert.equal((await req(p+'state','GET',undefined,secret)).count,N);
const extra=await fetch(base+p+'join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({demoId:'overflow',nickname:'overflow',consent:true})});assert.equal(extra.status,409);
let running=true;const polling=users.map(async u=>{await sleep(Math.random()*800);while(running){await req(p+'state','GET',undefined,u.token,'poll');await sleep(600+Math.random()*300)}});
const roundResults=[];const priorWinners=[];
try{for(let i=0;i<rounds;i++){
 await req(p+'control/next','POST',{},secret);const waiting=await req(p+'state','GET',undefined,secret);await req(p+'control/start','POST',music?{roundId:waiting.round.id,durationMs:30000}:{},secret);
 const state=await req(p+'state');assert.equal(state.round.answers,undefined);if(music)assert.deepEqual(state.round.options,[]);else assert.equal(state.round.options,undefined);
 const admin=await req(p+'state','GET',undefined,secret);const correct=admin.round.answers[0];
 await sleep(Math.max(0,state.round.start-Date.now())+100);
 const r=await req(p+'state');assert.equal(r.phase,'ACTIVE');assert.equal(r.round.answers,undefined);assert.deepEqual(r.round.options,[]);
 const answers=await Promise.all(users.map((u,j)=>req(p+'answer','POST',{roundId:r.round.id,requestId:'sim-'+j,answer:correct},u.token,'answer')));
 const winners=answers.filter(x=>x.result==='WINNER');assert.equal(winners.length,Math.min(3,N));assert.equal(answers.filter(x=>x.result===(music?'CLOSED':'CORRECT')).length,N-Math.min(3,N));assert.deepEqual(winners.map(x=>x.rank).sort(),Array.from({length:Math.min(3,N)},(_,k)=>k+1));
 const active=await req(p+'state');if(music&&N>=3){assert.equal(active.phase,'REVEALED')}else{assert.equal(active.phase,'ACTIVE');assert.equal(active.round.answers,undefined);if(!music)assert.equal(active.round.deadline,null);await req(p+'control/stop','POST',{},secret)}
 const j=answers.findIndex(x=>x.result==='WINNER');const replay=await req(p+'answer','POST',{roundId:r.round.id,requestId:'sim-'+j,answer:correct},users[j].token);assert.equal(replay.replayed,true);assert.equal(replay.rank,answers[j].rank);
 const pub=await req(p+'state');assert.equal(pub.round.winners.length,Math.min(3,N));priorWinners.push(...pub.round.winners.map(w=>w.id));roundResults.push({round:i+1,WINNER:winners.length,[music?'CLOSED':'CORRECT']:N-winners.length});
}}finally{running=false;await Promise.all(polling)}
const winners=await req(p+'winners','GET',undefined,secret);assert.equal(winners.length,rounds*Math.min(3,N));
console.log(JSON.stringify({participants:N,mode:music?'music':'emoji',rounds,totalAwards:winners.length,distinctWinningPeople:new Set(priorWinners).size,roundResults,metrics:summary(),note:'Local HTTP synthetic test; not a WeChat or public-network capacity guarantee.'},null,2));
}finally{proc.kill();await new Promise(r=>proc.once('exit',r));await rm(dir,{recursive:true,force:true})}
