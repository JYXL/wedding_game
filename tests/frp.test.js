import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir,networkInterfaces} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {setTimeout as sleep} from 'node:timers/promises';
import {frpDomain,frpcConfig,superviseFrpc,checkFrp,monitorFrp} from '../scripts/frp-supervisor.js';
import {qrSvg} from '../server/local-qr.js';

test('FRP uses fixed DNS, WSS 443, verified system CAs, loopback only and a token file',()=>{
  const cfg=frpcConfig('Games.Example.com',3001,'C:\\private\\client_token');
  assert.equal(cfg.serverAddr,'games.example.com');assert.equal(cfg.serverPort,443);assert.equal(cfg.loginFailExit,false);
  assert.equal(cfg.transport.protocol,'wss');assert.equal(cfg.transport.tls.useSystemCa,true);
  assert.equal(cfg.auth.token,undefined);assert.equal(cfg.auth.tokenSource.file.path,'C:\\private\\client_token');
  assert.deepEqual(cfg.proxies,[{name:'wedding-games',type:'tcp',localIP:'127.0.0.1',localPort:3001,remotePort:16001}]);
  for(const x of ['','https://games.example.com','example.com:443','example.com/path','127.0.0.1','localhost','x.example.com\n{}','a..com'])assert.throws(()=>frpDomain(x),undefined,x);
});
test('supervisor restarts an exited FRPC without terminating caller and stops its child',async()=>{
  const children=[],logs=[];
  const spawnFn=()=>{const p=new EventEmitter();p.exitCode=null;p.signalCode=null;p.kill=()=>{p.signalCode='SIGTERM';p.emit('exit',null,'SIGTERM');};children.push(p);return p;};
  const supervisor=superviseFrpc('fake',['-c','config'],{spawnFn,log:x=>logs.push(x),minDelay:10,maxDelay:20});
  try{assert.equal(children.length,1);children[0].exitCode=1;children[0].emit('exit',1,null);await sleep(40);assert.equal(children.length,2);assert.match(logs[0],/game stays online locally/);
    children[1].exitCode=1;children[1].emit('exit',1,null);await sleep(60);assert.equal(children.length,3);
  }finally{await supervisor.stop()}
  assert.equal(children[2].signalCode,'SIGTERM');await sleep(40);assert.equal(children.length,3);
});
test('public health verifies this exact instance and requires admin 403',async()=>{
  const origin='https://games.example.com',instance='test-instance';
  function fake({id=instance,admin=403,health=200}={}){return async url=>url.endsWith('/health')?new Response(JSON.stringify({ok:true,public:true,lanOrigin:origin}),{status:health,headers:{'x-wg-instance':id}}):new Response('',{status:admin});}
  await checkFrp(origin,instance,{fetchFn:fake()});
  await assert.rejects(checkFrp(origin,instance,{fetchFn:fake({id:'other'})}),/does not reach/);
  await assert.rejects(checkFrp(origin,instance,{fetchFn:fake({admin:200})}),/isolation failed/);
  await assert.rejects(checkFrp(origin,instance,{fetchFn:fake({health:502})}),/502/);
});
test('public monitoring reports offline, recovered and offline without throwing or stopping game',async()=>{
  const ac=new AbortController(),logs=[];let i=0;
  const guard=setTimeout(()=>ac.abort(),1000);
  try{await monitorFrp('https://games.example.com','id',ac.signal,{interval:5,check:async()=>{i++;if(i===4)ac.abort();if(i===1||i===3)throw Error('offline')},log:x=>logs.push(x)});}finally{clearTimeout(guard)}
  assert.equal(logs.length,3);assert.match(logs[0],/NOT verified/);assert.match(logs[1],/Public HTTPS verified/);assert.match(logs[2],/NOT verified/);
});
async function reserve(){const s=net.createServer();await new Promise((r,j)=>{s.once('error',j);s.listen(0,'127.0.0.1',r)});return s;}
async function release(s){const p=s.address().port;await new Promise(r=>s.close(r));return p;}
test('FRP launcher survives failing client, fixed QR and scores state remain local, both ports loopback', {timeout:30000},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'wg-frp-'));
  const token='b'.repeat(64),tokenFile=join(dir,'client_token');await writeFile(tokenFile,token);
  const a=await reserve(),b=await reserve(),port=await release(a),gatewayPort=await release(b);
  const origin='https://games.example.com',local=`http://127.0.0.1:${port}`,pub=`http://127.0.0.1:${gatewayPort}`;
  // Use Node as an intentionally failing fake FRPC (node -c JSON fails).
  // This is not an actual FRP connection or TLS test.
  const p=spawn(process.execPath,['scripts/tunnel-launcher.js'],{env:{...process.env,WG_TUNNEL_MODE:'frp',WG_PORT:String(port),WG_GATEWAY_PORT:String(gatewayPort),WG_FRP_DOMAIN:'games.example.com',WG_FRPC:process.execPath,WG_FRP_TOKEN_FILE:tokenFile,WG_FRP_CONFIG_DIR:dir,WG_DATA_DIR:dir,MONEY_BGM_FILE:'',PUBLIC_ORIGIN:'http://stale.example.com'},stdio:['ignore','pipe','pipe']});
  let log='';p.stdout.on('data',c=>log+=c);p.stderr.on('data',c=>log+=c);const exited=new Promise(r=>p.once('exit',r));
  try{
    for(let i=0;i<200&&!log.includes('client exited')&&p.exitCode===null;i++)await sleep(50);
    assert.match(log,/Local gateway verified/);assert.match(log,/client exited/);assert.match(log,/game stays online locally/);assert.equal(p.exitCode,null);
    const h=await fetch(pub+'/health');assert.match(h.headers.get('x-wg-instance'),/^[a-f0-9]{32}$/);assert.equal((await h.json()).lanOrigin,origin);
    const key=(await readFile(join(dir,'admin-token.txt'),'utf8')).trim(),headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};
    const res=await fetch(local+'/api/admin/activities',{method:'POST',headers,body:JSON.stringify({mode:'money',capacity:300})});assert.equal(res.status,201);
    const activity=await res.json(),route='/api/activity/'+activity.id+'/';
    assert.equal(await(await fetch(local+route+'qr',{headers})).text(),qrSvg(origin+'/play?id='+activity.id));
    assert.equal((await fetch(pub+'/admin')).status,403);assert.equal((await fetch(pub+route+'state',{headers})).status,403);assert.equal((await fetch(pub+'/audio/wedding-bgm.mp3')).status,403);
    assert.equal((await fetch(pub+route+'join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({demoId:'guest',nickname:'Guest',consent:true})})).status,200);
    await sleep(2400);assert.ok((log.match(/client exited/g)||[]).length>=2);assert.equal(p.exitCode,null);
    assert.equal((await(await fetch(local+route+'state',{headers})).json()).count,1);
    const lan=Object.values(networkInterfaces()).flat().find(i=>i.family==='IPv4'&&!i.internal)?.address;
    if(lan)for(const x of [port,gatewayPort])await assert.rejects(fetch(`http://${lan}:${x}/health`,{signal:AbortSignal.timeout(1500)}));
    const cfg=await readFile(join(dir,'frpc.generated.json'),'utf8');assert.ok(!cfg.includes(token));assert.ok(!log.includes(token));
  }finally{if(p.exitCode===null){p.kill('SIGINT');await exited}await rm(dir,{recursive:true,force:true});}
  await assert.rejects(fetch(pub+'/health',{signal:AbortSignal.timeout(1500)}));await assert.rejects(fetch(local+'/health',{signal:AbortSignal.timeout(1500)}));
});
