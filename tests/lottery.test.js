import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../server/store.js';

const gift=(name,quantity)=>({name,quantity});
function enter(store,aid,n){
  const {token}=store.join(aid,'guest-'+n,{nickname:'宾客'+n,consent:true});
  return store.auth(token,aid);
}
function reveal(store,aid){
  store.run('UPDATE rounds SET start=? WHERE activity=?',Date.now()-1,aid);
}

test('lottery validates capacity, slots and all gift quantities before creating an activity',t=>{
  const s=new Store(':memory:');
  t.after(()=>s.close());
  for(const bad of [
    {slots:0},{slots:2.5},{slots:'3'},{slots:501,capacity:501},{slots:11,capacity:10},
    {gifts:{}},{gifts:[null]},{gifts:[gift('   ',1)]},{gifts:[gift('a'.repeat(41),1)]},
    {gifts:[gift('花',0)]},{gifts:[gift('花',1.5)]},{gifts:[gift('花',-1)]},
    {gifts:[gift('花',2),gift('糖',2)]}
  ])assert.throws(()=>s.create({mode:'lottery',slots:3,...bad}),{status:400});
  assert.throws(()=>s.create({mode:'lottery'}),{status:400});
  assert.equal(s.get('SELECT count(*) n FROM activities').n,0);
});

test('one draw locks entrants, assigns each prize once and survives restart, claim and deletion',t=>{
  const dir=mkdtempSync(join(tmpdir(),'wg-lottery-'));
  const db=join(dir,'store.db');
  let s=new Store(db);
  t.after(()=>{s.close();rmSync(dir,{recursive:true,force:true})});
  const aid=s.create({mode:'lottery',slots:6,gifts:[gift(' 礼盒 ',2),gift('香薰',1)],redPackets:90}).id;
  const guests=Array.from({length:5},(_,i)=>enter(s,aid,i));
  const lobby=s.publicState(aid,null,true);
  assert.equal(lobby.rules.redPackets,3);
  assert.equal(lobby.count,5);
  assert.equal(lobby.name,'随机抽奖');
  assert.equal(s.publicState(aid).count,undefined);
  assert.throws(()=>s.control(aid,'draw'),{status:409});
  assert.equal(s.publicState(aid).phase,'LOBBY');
  guests.push(enter(s,aid,5),enter(s,aid,6));
  for(const action of ['next','start','stop','reveal'])assert.throws(()=>s.control(aid,action),{status:409});
  s.control(aid,'draw');
  assert.equal(s.publicState(aid).phase,'COUNTDOWN');
  assert.deepEqual(s.winners(aid),[]);
  assert.equal(s.publicState(aid).round.winners,undefined);
  for(const g of guests)assert.deepEqual(s.publicState(aid,g).mine,[]);
  assert.throws(()=>s.control(aid,'finish'),{status:409});
  assert.throws(()=>s.control(aid,'draw'),{status:409});
  assert.throws(()=>enter(s,aid,7),{status:409});
  assert.throws(()=>s.join(aid,'guest-0',{nickname:'改名',consent:true}),{status:409});
  assert.equal(enter(s,aid,0).id,guests[0].id);
  reveal(s,aid);
  const records=s.winners(aid);
  assert.equal(records.length,6);
  assert.equal(new Set(records.map(w=>w.nickname)).size,6);
  assert.deepEqual(records.map(w=>w.prize),['礼盒','礼盒','香薰','红包','红包','红包']);
  const screen=s.publicState(aid);
  assert.equal(screen.phase,'REVEALED');
  assert.deepEqual(screen.round.winners,records.map(({nickname,kind,prize})=>({nickname,kind,prize})));
  for(const guest of guests){
    const w=records.find(x=>x.nickname===guest.nickname);
    const state=s.publicState(aid,guest);
    assert.equal(state.mine.length,w?1:0);
    assert.equal(state.mine[0]?.prize,w?.prize);
    assert.equal(state.round.winners,undefined);
  }
  assert.throws(()=>s.control(aid,'draw'),{status:409});
  s.control(aid,'finish');
  const awardId=records[0].awardId;
  const other=s.create({mode:'lottery',slots:1}).id;
  enter(s,other,0);s.control(other,'draw');reveal(s,other);
  assert.throws(()=>s.control(other,'claim',{awardId}),{status:404});
  assert.equal(s.winners(aid)[0].claimed,0);
  s.control(aid,'claim',{awardId});
  s.close();s=new Store(db);
  const winner=guests.find(g=>g.nickname===records[0].nickname);
  assert.equal(s.publicState(aid,winner).mine[0].claimed,true);
  assert.deepEqual(s.publicState(aid).round.winners,screen.round.winners);
  s.control(aid,'delete');
  assert.equal(s.get('SELECT count(*) n FROM lottery_awards').n,1);
});

test('all red packets and all custom gifts work without a three-winner limit',t=>{
  const s=new Store(':memory:');
  t.after(()=>s.close());
  for(const gifts of [[],[gift('喜糖',10)]]){
    const aid=s.create({mode:'lottery',slots:10,gifts}).id;
    for(let i=0;i<10;i++)enter(s,aid,i);
    s.control(aid,'draw');
    reveal(s,aid);
    const records=s.winners(aid);
    assert.equal(records.length,10);
    assert.ok(records.every(w=>w.kind===(gifts.length?'gift':'redPacket')));
  }
  const quiz=s.create({}).id;
  assert.throws(()=>s.control(quiz,'draw'),{status:400});
});
