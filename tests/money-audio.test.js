import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {audibleEnd,moneyCue,createMoneyClock,installMoneyPresentation,createSound} from '../web/money-audio.js';
import {Store} from '../server/store.js';
test('READY / 3 / 2 / 1 countdown boundaries and 4-second server preparation',()=>{
  const start=4000;assert.deepEqual([0,999,1000,2000,3000,3999,4000].map(t=>moneyCue(start,t)),['READY','READY','3','2','1','1','']);
  const s=new Store(':memory:');try{const a=s.create({mode:'money',seconds:10}).id;s.control(a,'next');const before=Date.now();s.control(a,'start');const r=s.round(s.activity(a));assert.ok(r.start-before>=4000&&r.start-Date.now()<=4000);assert.equal(r.deadline-r.start,10000);const e=s.create({mode:'emoji'}).id;s.control(e,'next');s.control(e,'start');const er=s.round(s.activity(e));assert.ok(er.start-Date.now()<=3000&&er.start-Date.now()>2900)}finally{s.close()}
});
test('clock interpolates without poll, prevents same-round backward jumps, resets for a new round',()=>{let t=0;const clock=createMoneyClock(()=>t);const state={mode:'money',phase:'COUNTDOWN',now:1000,round:{id:'a',start:5000,deadline:15000}};clock.update(state);assert.equal(clock.read().cue,'READY');t=1100;assert.equal(clock.read().cue,'3');clock.update({...state,now:2000});assert.equal(clock.read().now,2100);t=3100;assert.equal(clock.read().cue,'1');t=4000;assert.equal(clock.read().cue,'');clock.update({...state,now:5100,phase:'ACTIVE'});assert.equal(clock.read().remaining,9900);t=15000;assert.equal(clock.read().remaining,0);clock.update({...state,now:16000,round:{id:'b',start:20000,deadline:30000}});assert.equal(clock.read().cue,'READY')});
test('screen voices once per cue, music only while active, stops on deadline or host stop; player has no screen audio',async()=>{let t=0;const clock=createMoneyClock(()=>t),calls=[];const sound={prepare(){},async unlock(){return true},play(k){calls.push(k);return {}},background(){calls.push('bgm')},stop(){calls.push('stop')}};const button={classList:{toggle(){}},textContent:''},doc={hidden:false,querySelector(){return null}};const p=installMoneyPresentation({screen:true,button,clock,sound,documentRef:doc,autoTick:false});const state={mode:'money',phase:'COUNTDOWN',now:0,round:{id:'a',start:4000,deadline:14000}};p.update(state);await Promise.resolve();for(const n of [100,1000,1300,2000,2900,3000,3500]){t=n;p.tick()}assert.deepEqual(calls.filter(x=>x!=='stop'),['READY','3','2','1']);t=4000;p.tick();assert.ok(!calls.includes('bgm'));p.update({...state,now:4000,phase:'ACTIVE'});assert.equal(calls.at(-1),'bgm');t=14000;p.tick();assert.equal(calls.at(-1),'stop');p.update({...state,now:14000,phase:'REVEALED'});assert.equal(calls.at(-1),'stop');p.destroy();const player=installMoneyPresentation({clock:createMoneyClock(()=>0),documentRef:doc,autoTick:false});player.update(state);player.tick();player.destroy()});
test('offline voice, music and cash assets are present; mini-program cash audio matches web',()=>{for(const k of ['ready','three','two','one','cash','rush']){const b=readFileSync(new URL('../web/audio/'+k+'.mp3',import.meta.url));assert.ok(b.length>1000);assert.ok(b.subarray(0,3).toString()==='ID3'||b[0]===0xff)}assert.deepEqual(readFileSync(new URL('../web/audio/cash.mp3',import.meta.url)),readFileSync(new URL('../miniprogram/assets/cash.mp3',import.meta.url)))});

test('autoplay block retries on a page gesture without changing host setting',async()=>{
 let unlocked=false,attempts=0;const calls=[],events={};const sound={async unlock(){attempts++;return unlocked},play(k){calls.push(k);return {}},background(){calls.push('bgm')},stop(){calls.push('stop')}};
 const hint={hidden:true,classList:{toggle(k,v){hint.hidden=v}}},doc={hidden:false,querySelector(){return null},addEventListener(k,fn){events[k]=fn},removeEventListener(){}};
 const p=installMoneyPresentation({screen:true,hint,clock:createMoneyClock(()=>0),sound,documentRef:doc,autoTick:false});const s={mode:'money',phase:'ACTIVE',now:5000,round:{id:'one',start:4000,deadline:49000}};
 p.update(s);await Promise.resolve();assert.equal(attempts,1);assert.equal(hint.hidden,false);assert.ok(!calls.includes('bgm'));unlocked=true;events.click();await Promise.resolve();assert.equal(hint.hidden,true);assert.equal(calls.at(-1),'bgm');p.update({...s,moneyAudio:{enabled:false}});assert.equal(calls.at(-1),'stop');events.click();assert.equal(attempts,2);p.destroy();
});
test('unified host mute stops countdown and BGM; enables again and sets start offset',async()=>{let t=0;const calls=[];const sound={async unlock(){return true},play(k){calls.push(k);return {}},background(n){calls.push(['bgm',n])},stop(){calls.push('stop')},setBackgroundVersion(v){calls.push(v)},setBackgroundStart(v){calls.push(['start',v])}};const p=installMoneyPresentation({screen:true,clock:createMoneyClock(()=>t),sound,documentRef:{hidden:false,querySelector(){return null}},autoTick:false});const s={mode:'money',phase:'COUNTDOWN',now:0,round:{id:'r',start:4000,deadline:49000},moneyAudio:{enabled:false,revision:'a',startSeconds:12}};p.update(s);await Promise.resolve();assert.ok(!calls.includes('READY'));p.update({...s,moneyAudio:{...s.moneyAudio,enabled:true}});await Promise.resolve();assert.ok(calls.includes('READY'));assert.ok(calls.some(x=>Array.isArray(x)&&x[0]==='start'&&x[1]===12));t=1000;p.update({...s,now:1000});assert.equal(calls.includes('3'),false);t=4000;p.update({...s,phase:'ACTIVE',now:4000});assert.ok(!calls.some(x=>Array.isArray(x)&&x[0]==='bgm'));p.update({...s,phase:'ACTIVE',now:4000,moneyAudio:{...s.moneyAudio,enabled:true}});assert.deepEqual(calls.at(-1),['bgm',0]);p.update({...s,phase:'ACTIVE',now:4000});p.tick();assert.ok(calls.at(-1)[0]!=='bgm');p.destroy()});
test('audio starts at selected offset and loops only the selected tail',async()=>{const previous=globalThis.AudioContext,originalFetch=globalThis.fetch;const sources=[];class Mock {state='running';destination={};decodeAudioData(){return Promise.resolve({duration:37})}createGain(){return {gain:{},connect(){},disconnect(){}}}createBufferSource(){const source={connect(){},disconnect(){},start(_,n){this.offset=n},stop(){}};sources.push(source);return source}}try{globalThis.AudioContext=Mock;globalThis.fetch=async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)});const sound=createSound(['bgm']);await sound.unlock();sound.setBackgroundStart(10);sound.background(30);assert.equal(sources[0].loopStart,10);assert.equal(sources[0].loopEnd,37);assert.equal(sources[0].offset,13);sound.setBackgroundStart(12);sound.background(0);assert.equal(sources[1].offset,12);sound.stop()}finally{globalThis.AudioContext=previous;globalThis.fetch=originalFetch}});
test('admin contains one master sound switch outside upload, screen contains no audio toggle',()=>{const admin=readFileSync(new URL('../web/admin.html',import.meta.url),'utf8'),screen=readFileSync(new URL('../web/screen.html',import.meta.url),'utf8');assert.equal((admin.match(/id="moneyBgmLiveToggle"/g)||[]).length,1);assert.ok(admin.indexOf('id="moneyBgmLiveToggle"')<admin.indexOf('id="moneyBgmAdmin"'));assert.ok(!admin.includes('id="moneyBgmToggle"'));assert.ok(admin.includes('id="moneyBgmStart"'));assert.ok(!screen.includes('id="moneySound"'));assert.ok(!screen.includes('id="moneyUnlock"'));assert.ok(screen.includes('id="moneyAudioHint"'))});

test('5s loop bounds remain fixed and no invalid offset falls back to intro',async()=>{
 const {backgroundLoop}=await import('../web/money-audio.js');
 assert.deepEqual(backgroundLoop(37,5),{loopStart:5,loopEnd:37,offset:5});
 assert.equal(backgroundLoop(37,5,32).offset,5);
 assert.equal(backgroundLoop(37,5,64).offset,5);
 assert.equal(backgroundLoop(37,5,33).offset,6);
 assert.equal(backgroundLoop(37,5,45).offset,18);
 assert.equal(backgroundLoop(37,37),null);
 assert.equal(backgroundLoop(37,-1),null);
});
test('admin preview restarts at selected 5s on every ended event',async()=>{
 const {installPreviewLoop}=await import('../web/money-bgm-admin.js');
 let start=5;const events={},positions=[];
 const audio={loop:true,duration:37,currentTime:0,addEventListener(k,fn){events[k]=fn},play(){positions.push(this.currentTime);return Promise.resolve()}};
 const preview=installPreviewLoop(audio,()=>start);assert.equal(audio.loop,false);
 preview.seek();assert.equal(audio.currentTime,5);
 preview.setEnd(34);audio.currentTime=34.05;events.timeupdate();assert.equal(audio.currentTime,5);
 audio.paused=true;audio.currentTime=35;events.timeupdate();assert.equal(audio.currentTime,35);
 audio.paused=false;preview.setEnd(Infinity);
 for(let i=0;i<3;i++){audio.currentTime=37;events.ended();assert.equal(audio.currentTime,5)}
 assert.deepEqual(positions,[5,5,5]);audio.currentTime=0;events.seeking();assert.equal(audio.currentTime,5);
 start=12.5;audio.currentTime=37;events.ended();assert.equal(audio.currentTime,12.5);
 start=40;audio.currentTime=37;events.ended();assert.deepEqual(positions,[5,5,5,12.5]);
});
test('each screen playback begins at selected segment start even after polling delay',async()=>{
 const calls=[];const sound={async unlock(){return true},play(){return {}},stop(){},background(n){calls.push(n)},setBackgroundStart(n){assert.equal(n,5)}};
 const p=installMoneyPresentation({screen:true,clock:createMoneyClock(()=>0),sound,documentRef:{hidden:false,querySelector(){return null}},autoTick:false});
 const s={mode:'money',phase:'ACTIVE',now:4800,round:{id:'r1',start:4000,deadline:49000},moneyAudio:{enabled:true,startSeconds:5}};
 p.update(s);await Promise.resolve();assert.equal(calls.at(-1),0);
 p.update({...s,now:54800,round:{id:'r2',start:54000,deadline:99000}});assert.equal(calls.at(-1),0);p.destroy();
});

test('loop end skips only sustained trailing silence on all channels',()=>{
  const channels=[new Float32Array(35000),new Float32Array(35000)];
  const buffer={duration:35,sampleRate:1000,length:35000,numberOfChannels:2,getChannelData:i=>channels[i]};
  assert.equal(audibleEnd(buffer),35);
  channels[0][29000]=.75;
  channels[1][31999]=-.1;
  channels[0][34000]=.0001;
  assert.equal(audibleEnd(buffer),32);
  channels[1][34900]=.8;
  assert.equal(audibleEnd(buffer),35);
});

test('35 second track loops back to 5 seconds at each 30 second boundary',async()=>{
  const {backgroundLoop}=await import('../web/money-audio.js');
  for(const t of [0,30,60,90])assert.equal(backgroundLoop(35,5,t).offset,5);
  assert.equal(backgroundLoop(35,5,59.75).offset,34.75);
  assert.equal(backgroundLoop(35,5,60.25).offset,5.25);
});

test('GO plays once at zero, survives the active poll and skips a late join',async()=>{
  const calls=[];
  const sound={async unlock(){return true},play(k){calls.push(k);return {}},stop(){calls.push('stop')},background(){calls.push('bgm')}};
  const p=installMoneyPresentation({screen:true,sound,clock:createMoneyClock(()=>0),autoTick:false});
  const update=(id,phase,now)=>p.update({mode:'money',phase,now,round:{id,start:4000,deadline:14000}});
  update('a','COUNTDOWN',3900);
  await Promise.resolve();
  update('a','COUNTDOWN',4000);
  p.tick();
  update('a','ACTIVE',4150);
  assert.deepEqual(calls.slice(-2),['GO','bgm']);
  update('b','COUNTDOWN',3800);
  update('b','ACTIVE',4100);
  assert.deepEqual(calls.slice(-2),['GO','bgm']);
  update('b','ACTIVE',4300);
  update('c','ACTIVE',4600);
  update('d','COUNTDOWN',3500);
  update('d','ACTIVE',8500);
  assert.equal(calls.filter(k=>k==='GO').length,2);
  p.destroy();
});

test('GO is an offline PCM audio asset',()=>{
  const wav=readFileSync(new URL('../web/audio/go.wav',import.meta.url));
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.toString('ascii',8,12),'WAVE');
  assert.equal(wav.readUInt16LE(20),1);
  assert.equal(wav.readUInt32LE(40),wav.length-44);
});
