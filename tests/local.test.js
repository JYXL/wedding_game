import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {localOrigin,publicOrigin,qrSvg} from '../server/local-qr.js';
test('local QR validation',()=>{assert.equal(localOrigin('http://192.168.1.10:3000'),'http://192.168.1.10:3000');assert.throws(()=>localOrigin('http://8.8.8.8'));assert.throws(()=>localOrigin('http://192.168.1.2/path'));assert.match(qrSvg('http://192.168.1.10:3000/play?id=abcdef0123456789'),/<svg/);assert.equal(publicOrigin('https://games.example.com'),'https://games.example.com');assert.equal(publicOrigin('http://203.0.113.10:3000'),'http://203.0.113.10:3000')});
test('local server offline QR, access control, browser identity, and persistence',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'wg-local-'));const probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));const base=`http://127.0.0.1:${port}`,secret='a'.repeat(64);let proc;
 const start=async()=>{proc=spawn(process.execPath,['server/index.js'],{env:{...process.env,PUBLIC_ORIGIN:'',LOCAL_MODE:'1',DEMO_MODE:'0',HOST:'127.0.0.1',LAN_ORIGIN:base,PORT:String(port),ADMIN_TOKEN:secret,DATA_DIR:dir},stdio:'ignore'});for(let i=0;i<100;i++){try{if((await fetch(base+'/health')).ok)return}catch{}await new Promise(r=>setTimeout(r,50))}throw Error('server start failed')};
 const stop=async()=>{if(proc&&proc.exitCode===null){const p=new Promise(r=>proc.once('exit',r));proc.kill();await p}};
 const req=(p,data,token)=>fetch(base+p,{method:data?'POST':'GET',headers:{...(data?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:data?JSON.stringify(data):undefined});
 try{await start();assert.equal((await (await req('/health')).json()).local,true);assert.equal((await req('/play')).status,200);assert.equal((await req('/api/admin/activities')).status,401);const a=await(await req('/api/admin/activities',{name:'local',questions:[{emoji:'A',answers:['a'],prize:'gift'}]},secret)).json();const p='/api/activity/'+a.id+'/';assert.equal((await req(p+'qr')).status,401);const qr=await req(p+'qr-public');assert.match(qr.headers.get('content-type'),/svg/);assert.equal(await qr.text(),qrSvg(base+'/play?id='+a.id));const u=await(await req(p+'join',{demoId:'local-1',nickname:'guest',consent:true})).json();const v=await(await req(p+'join',{demoId:'local-1',nickname:'guest',consent:true})).json();assert.equal(u.id,v.id);const dup=await req(p+'join',{demoId:'local-2',nickname:' GUEST ',consent:true});assert.equal(dup.status,409);assert.match((await dup.json()).error,/昵称已被使用/);const candidates=await Promise.all(Array.from({length:12},(_,i)=>req(p+'join',{demoId:'race-'+i,nickname:'same-name',consent:true})));assert.equal(candidates.filter(r=>r.status===200).length,1);assert.equal(candidates.filter(r=>r.status===409).length,11);await stop();await start();assert.equal((await(await req(p+'state',null,u.token)).json()).count,undefined);assert.equal((await(await req(p+'state',null,secret)).json()).count,2)}finally{await stop();await rm(dir,{recursive:true,force:true})}
});

test('money background serves fallback or configured local MP3 on host',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'wg-bgm-'));const portProbe=net.createServer();await new Promise(r=>portProbe.listen(0,'127.0.0.1',r));const port=portProbe.address().port;await new Promise(r=>portProbe.close(r));const base=`http://127.0.0.1:${port}`;let proc;
 const clip=join(dir,'test.mp3');const sample=await readFile('web/audio/cash.mp3');await writeFile(clip,sample);
 const stop=async()=>{if(proc&&proc.exitCode===null){const done=new Promise(r=>proc.once('exit',r));proc.kill();await done}};
 try{for(const custom of ['',clip]){proc=spawn(process.execPath,['server/index.js'],{env:{...process.env,MONEY_BGM_FILE:custom,PUBLIC_ORIGIN:'',LOCAL_MODE:'1',HOST:'127.0.0.1',LAN_ORIGIN:base,PORT:String(port),ADMIN_TOKEN:'a'.repeat(64),DATA_DIR:dir},stdio:'ignore'});let ready=false;for(let i=0;i<100;i++){try{if((await fetch(base+'/health')).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,50))}assert.ok(ready);const res=await fetch(base+'/audio/money-bgm.mp3');assert.equal(res.status,200);assert.equal(res.headers.get('content-type'),'audio/mpeg');assert.deepEqual(Buffer.from(await res.arrayBuffer()),custom?sample:await readFile('web/audio/wedding-bgm.mp3'));await stop()}}finally{await stop();await rm(dir,{recursive:true,force:true})}
});

test('admin imports local BGM, toggles shared setting, persists and resets without exposing filename in public state',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'wg-bgm-import-'));const probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));const base=`http://127.0.0.1:${port}`,secret='b'.repeat(64);let proc;
 const start=async()=>{proc=spawn(process.execPath,['server/index.js'],{env:{...process.env,MONEY_BGM_FILE:'',PUBLIC_ORIGIN:'',LOCAL_MODE:'1',HOST:'127.0.0.1',LAN_ORIGIN:base,PORT:String(port),ADMIN_TOKEN:secret,DATA_DIR:dir},stdio:'ignore'});for(let i=0;i<100;i++){try{if((await fetch(base+'/health')).ok)return}catch{}await new Promise(r=>setTimeout(r,50))}throw Error('server start failed')};
 const stop=async()=>{if(proc&&proc.exitCode===null){const done=new Promise(r=>proc.once('exit',r));proc.kill();await done}};
 const config='/api/admin/money-bgm',headers={Authorization:'Bearer '+secret,'Content-Type':'application/json'};
 const get=async()=>await(await fetch(base+config,{headers})).json();
 const set=enabled=>fetch(base+config,{method:'POST',headers,body:JSON.stringify({enabled})});
 const upload=(name,data,duration=2,auth=true,startSeconds=0,endSeconds="")=>fetch(base+config+'/upload?'+new URLSearchParams({name,duration:String(duration),startSeconds:String(startSeconds),endSeconds}),{method:'POST',headers:auth?{Authorization:'Bearer '+secret}:{},body:data});
 const sample=await readFile('web/audio/wedding-bgm.mp3');const wav=Buffer.alloc(32044);wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
 try{await start();const initial=await get();assert.equal(initial.enabled,true);assert.equal((await fetch(base+config)).status,401);assert.equal((await upload('test.wav',wav,2,false)).status,401);assert.equal((await upload('../test.wav',wav)).status,400);assert.equal((await upload('invalid.mp3',Buffer.from('not an audio file'))).status,400);assert.equal((await upload('test.wav',wav,0)).status,400);
 assert.equal((await upload('test.wav',wav,2,true,2)).status,400);assert.equal((await upload('test.wav',wav,2,true,-1)).status,400);assert.equal((await upload('test.wav',wav,2,true,0.5,0.4)).status,400);
 const imported=await upload('test.wav',wav,2,true,0.5,1.75);assert.equal(imported.status,201);const info=await imported.json();assert.equal(info.name,'test.wav');assert.equal(info.source,'upload');assert.notEqual(info.revision,initial.revision);const audio=await fetch(base+'/audio/money-bgm.mp3');assert.equal(audio.headers.get('content-type'),'audio/wav');assert.deepEqual(Buffer.from(await audio.arrayBuffer()),wav);
 const a=await(await fetch(base+'/api/admin/activities',{method:'POST',headers,body:JSON.stringify({mode:'money'})})).json();const state=async()=>await(await fetch(base+'/api/activity/'+a.id+'/state')).json();assert.deepEqual((await state()).moneyAudio,{enabled:true,revision:info.revision,startSeconds:0.5,endSeconds:1.75});
 const setRange=body=>fetch(base+config,{method:'POST',headers,body:JSON.stringify(body)});
 for(const endSeconds of [-1,0,.5,2.01,'1',false]){
   assert.equal((await setRange({endSeconds})).status,400);
   assert.equal((await get()).endSeconds,1.75);
 }
 assert.equal((await setRange({startSeconds:1.8})).status,400);
 assert.equal((await setRange({endSeconds:null})).status,200);
 assert.equal((await state()).moneyAudio.endSeconds,null);
 assert.equal((await setRange({startSeconds:.75,endSeconds:2})).status,200);
 const setStart=n=>fetch(base+config,{method:'POST',headers,body:JSON.stringify({startSeconds:n})});assert.equal((await setStart(2)).status,400);assert.equal((await setStart('1')).status,400);assert.equal((await setStart(1.25)).status,200);assert.equal((await state()).moneyAudio.startSeconds,1.25);assert.equal((await state()).moneyAudio.enabled,true);assert.equal((await set(false)).status,200);assert.equal((await state()).moneyAudio.enabled,false);assert.equal((await set('false')).status,400);await stop();await start();assert.equal((await get()).enabled,false);assert.equal((await get()).name,'test.wav');assert.equal((await get()).startSeconds,1.25);assert.equal((await get()).endSeconds,2);assert.deepEqual(Buffer.from(await(await fetch(base+'/audio/money-bgm.mp3')).arrayBuffer()),wav);assert.equal((await set(true)).status,200);assert.equal((await fetch(base+config,{method:'DELETE',headers})).status,200);assert.notEqual((await get()).source,'upload');assert.equal((await get()).startSeconds,0);assert.equal((await get()).endSeconds,null);assert.deepEqual(Buffer.from(await(await fetch(base+'/audio/money-bgm.mp3')).arrayBuffer()),sample);
 }finally{await stop();await rm(dir,{recursive:true,force:true})}
});
