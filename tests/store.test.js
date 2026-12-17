import test from 'node:test';
import assert from 'node:assert/strict';
import {Store,sampleQuestions,normalize} from '../server/store.js';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
function fixture(opts={}){const s=new Store(':memory:');const a=s.create({name:'test',...opts}).id;const user=n=>{const v=s.join(a,'identity-'+n,{nickname:'guest'+n,consent:true});return s.auth(v.token,a)};const start=()=>{s.control(a,'next');s.control(a,'start');return s.round(s.activity(a))};return {s,a,user,start}}
const correct=r=>JSON.parse(r.answers)[0];
const submit=(s,a,p,r,key,answer=correct(r),time=r.start+1)=>s.submit(a,p,{roundId:r.id,requestId:key,answer},time);
test('12 wedding clues, 5 random distinct fill-in questions, 3 awards and unlimited wins',()=>{const {s,a}=fixture();try{assert.equal(sampleQuestions.length,12);assert.equal(s.rules(s.activity(a)).maxWins,0);assert.equal(s.rules(s.activity(a)).winnersPerRound,3);const pool=new Set(sampleQuestions.map(q=>q.answers[0]));const orders=new Set();for(let i=0;i<12;i++){const id=i===0?a:s.create({name:'random'}).id;const rows=s.all('SELECT answers,options FROM rounds WHERE activity=? ORDER BY pos',id);assert.equal(rows.length,5);const answers=rows.map(correct);assert.equal(new Set(answers).size,5);assert.ok(answers.every(x=>pool.has(x)));assert.ok(rows.every(r=>JSON.parse(r.options).length===0));orders.add(answers.join(','))}assert.ok(orders.size>1)}finally{s.close()}});
test('top three, idempotency, same person once per round, same three can win all five rounds, independent claim',()=>{const {s,a,user,start}=fixture();try{const ps=[1,2,3,4].map(user);for(let i=0;i<5;i++){const r=start();assert.equal(s.publicState(a).round.answers,undefined);assert.equal(submit(s,a,ps[0],r,'early',correct(r),r.start-1).result,'CLOSED');for(let j=0;j<3;j++){const v=submit(s,a,ps[j],r,'win');assert.equal(v.result,'WINNER');assert.equal(v.rank,j+1);assert.equal(submit(s,a,ps[j],r,'win').replayed,true);if(j<2){assert.equal(s.publicState(a).round.answers,undefined);assert.equal(s.publicState(a,ps[j]).myRank,j+1);assert.equal(submit(s,a,ps[j],r,'again').result,'ALREADY_WON')}}assert.equal(submit(s,a,ps[3],r,'late').result,'CORRECT');assert.equal(s.round(s.activity(a)).status,'ACTIVE');assert.equal(s.publicState(a).round.answers,undefined);s.control(a,'stop');assert.equal(submit(s,a,ps[3],r,'closed').result,'CLOSED');assert.deepEqual(s.publicState(a).round.winners.map(w=>w.id),ps.slice(0,3).map(p=>p.id));assert.equal(s.publicState(a).round.answers[0],correct(r))}assert.equal(s.winners(a).length,15);assert.equal(s.publicState(a).remainingPrizes,undefined);assert.equal(s.publicState(a,ps[0]).mine.length,5);const w=s.winners(a);s.control(a,'claim',{awardId:w[1].awardId});assert.equal(s.winners(a)[1].claimed,1);assert.equal(s.winners(a)[0].claimed,0);s.control(a,'finish')}finally{s.close()}});
test('unlimited time and wrong attempts, rate limiting and normalized correct answer',()=>{const {s,a,user,start}=fixture({maxAttempts:2,seconds:5});try{const p=user(1),r=start();assert.equal(r.deadline,null);assert.equal(s.rules(s.activity(a)).maxAttempts,0);assert.equal(submit(s,a,p,r,'1','wrong').result,'WRONG');assert.equal(submit(s,a,p,r,'2','wrong',r.start+20).result,'RATE_LIMIT');for(let i=0;i<30;i++)assert.equal(submit(s,a,p,r,'wrong-'+i,'wrong',r.start+400*(i+1)).result,'WRONG');assert.equal(s.phase(s.activity(a),r,r.start+86400000),'ACTIVE');assert.equal(submit(s,a,p,r,'ok',' '+correct(r).split('').join(' ')+'！',r.start+86400000).result,'WINNER');s.control(a,'stop');assert.equal(submit(s,a,user(2),r,'late',correct(r),r.start+86400001).result,'CLOSED')}finally{s.close()}});
test('capacity, duplicate join, isolation, consent, deletion',()=>{const {s,a,user}=fixture({capacity:1});try{const p=user(1);assert.equal(user(1).id,p.id);assert.throws(()=>user(2),{status:409});assert.throws(()=>s.join(a,'bad',{nickname:'bad'}),{status:400});const b=s.create({name:'other'}).id;const x=s.join(b,'identity-1',{nickname:'other',consent:true});assert.throws(()=>s.auth(x.token,a),{status:401});s.control(a,'finish');s.control(a,'delete');assert.throws(()=>s.publicState(a),{status:404});assert.equal(s.get('SELECT count(*) n FROM people WHERE activity=?',a).n,0)}finally{s.close()}});
test('manual reveal with fewer than 3 winners',()=>{const {s,a,user,start}=fixture({autoReveal:false});try{const r=start();assert.equal(submit(s,a,user(1),r,'1').rank,1);s.control(a,'stop');assert.equal(s.publicState(a).phase,'LOCKED');assert.equal(s.publicState(a).round.winners,undefined);s.control(a,'reveal');assert.equal(s.publicState(a).round.winners.length,1)}finally{s.close()}});
test('legacy database winner migration and claim survives reopen',()=>{const dir=mkdtempSync(join(tmpdir(),'wg-migrate-'));let s;try{const f=join(dir,'db.sqlite');s=new Store(f);const a=s.create({name:'legacy',questions:[sampleQuestions[0]],winnersPerRound:1,maxWins:1}).id;const u=s.join(a,'old',{nickname:'old',consent:true});s.control(a,'next');s.control(a,'start');const r=s.round(s.activity(a));s.run('UPDATE rounds SET winner=?,won_at=?,claimed=1,status=? WHERE id=?',u.id,r.start+5,'REVEALED',r.id);s.run('UPDATE activities SET rules=? WHERE id=?',JSON.stringify({maxWins:1,maxAttempts:3,capacity:300,seconds:30,autoReveal:true}),a);s.db.exec('DROP TABLE awards; CREATE UNIQUE INDEX one_winner ON submissions(round) WHERE result=\'WINNER\';');s.close();s=new Store(f);assert.equal(s.winners(a).length,1);assert.equal(s.winners(a)[0].claimed,1);assert.equal(s.rules(s.activity(a)).winnersPerRound,1);s.close();s=new Store(f);assert.equal(s.winners(a).length,1)}finally{s?.close();rmSync(dir,{recursive:true,force:true})}});

test('nickname uniqueness, same identity rejoin, no avatar, fixed title and prize, public counts hidden',()=>{const {s,a}=fixture();try{const p=s.join(a,'id1',{nickname:'Ａlice ',consent:true,avatar:'not-an-image'});assert.throws(()=>s.join(a,'id2',{nickname:' alice',consent:true}),{status:409,message:/昵称已被使用/});assert.equal(s.join(a,'id1',{nickname:'Alice',consent:true}).id,p.id);const p2=s.join(a,'id2',{nickname:'Bob',consent:true});assert.throws(()=>s.join(a,'id2',{nickname:'ALICE',consent:true}),{status:409});assert.equal(s.get('SELECT nickname FROM people WHERE id=?',p2.id).nickname,'Bob');assert.equal(s.get('SELECT avatar FROM people WHERE id=?',p.id).avatar,null);const b=s.create({name:'other'}).id;assert.ok(s.join(b,'id3',{nickname:'Alice',consent:true}));assert.equal(s.publicState(a).count,undefined);assert.equal(s.publicState(a,null,true).count,2);assert.equal(s.publicState(a).name,'表情包大作战');s.control(a,'next');assert.equal(s.publicState(a).round.prize,'婚礼礼品');assert.equal(s.publicState(a).round.remainingSlots,undefined)}finally{s.close()}});

test('configurable random draws use distinct items and reject impossible counts',t=>{
  const s=new Store(':memory:');
  t.after(()=>s.close());
  for(let n=1;n<=6;n++)s.saveSong({title:'歌曲'+n,answers:['歌曲'+n],artist:'歌手',durationMs:12000});
  for(const [mode,key,limit] of [['emoji','questionCount',12],['music','songCount',6]]){
    for(const count of [1,2,limit]){
      const {id}=s.create({mode,[key]:count});
      const rows=s.all('SELECT answers FROM rounds WHERE activity=?',id);
      assert.equal(new Set(rows.map(correct)).size,count);
      assert.equal(s.publicState(id).total,count);
    }
    for(const invalid of [0,-1,1.1,'2',null,limit+1])
      assert.throws(()=>s.create({mode,[key]:invalid}),{status:400});
  }
  const custom=s.create({questions:sampleQuestions.slice(0,2),questionCount:1});
  assert.equal(s.publicState(custom.id).total,1);
});

test('finish returns all four games to the same welcome screen without losing admission or prizes',t=>{
  const s=new Store(':memory:');
  t.after(()=>s.close());
  const weddingId=s.wedding().id;
  const {token}=s.join(weddingId,'guest',{nickname:'小雨',consent:true});
  const guest=s.auth(token,weddingId);
  const welcome=()=>s.liveState(weddingId,s.auth(token,weddingId));
  assert.equal(welcome().rules.capacity,300);
  s.saveSong({title:'喜乐',artist:'歌手',answers:['喜乐'],durationMs:12000});
  for(const config of [{mode:'lottery',slots:1},{mode:'music',songCount:1},{mode:'emoji',questionCount:2},{mode:'money'}]){
    const {id}=s.create({weddingId,previousId:weddingId,...config});
    assert.equal(welcome().mode,config.mode);
    assert.equal(s.liveState(weddingId,null,true).rules.capacity,300);
    if(config.mode==='lottery'){
      s.control(id,'draw');
      s.run('UPDATE rounds SET start=? WHERE activity=?',Date.now()-1,id);
      assert.equal(welcome().phase,'REVEALED');
    }
    s.control(id,'finish');
    assert.equal(s.publicState(id).phase,'FINISHED');
    assert.equal(s.liveId(weddingId),weddingId);
    assert.equal(welcome().mode,'welcome');
    assert.equal(welcome().nickname,guest.nickname);
    assert.equal(welcome().history[0].prize,'红包');
    assert.equal(s.liveState(weddingId,null,true).count,1);
    assert.equal(s.winners(weddingId).length,1);
  }
});

test('wedding welcome persists across games, retains omitted photos and clears with the wedding',()=>{
  const s=new Store(':memory:');
  try{
    const {id}=s.wedding();
    const fields={id,groom:'新郎',bride:'新娘',date:'2028-02-29',greeting:'欢迎光临'};
    const first=s.saveWelcome({...fields,photo:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='});
    assert.match(first.photoVersion,/^[a-f0-9]{24}$/);
    assert.throws(()=>s.saveWelcome({...fields,date:'2027-02-29'}),/日期/);
    assert.throws(()=>s.saveWelcome({...fields,groom:'张'.repeat(21)}),/姓名/);
    assert.throws(()=>s.saveWelcome({...fields,photo:'data:image/png;base64,AAAA'}),/图片/);
    const edited=s.saveWelcome({...fields,greeting:'谢谢大家'});
    assert.equal(edited.photoVersion,first.photoVersion);
    assert.equal(edited.greeting,'谢谢大家');
    assert.deepEqual(s.liveState(id).welcome,edited);
    const game=s.startGame({weddingId:id,previousId:id,mode:'money'});
    assert.deepEqual(s.liveState(id).welcome,edited);
    s.control(game.id,'finish');
    assert.equal(s.liveState(id).mode,'welcome');
    assert.deepEqual(s.liveState(id).welcome,edited);
    const next=s.clearWedding(id);
    assert.equal(s.welcome(next.id).groom,'');
    assert.equal(s.get('SELECT count(*) n FROM wedding_welcome').n,0);
  }finally{s.close()}
});
