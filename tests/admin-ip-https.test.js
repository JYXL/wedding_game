import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir,networkInterfaces} from 'node:os';
import {join,resolve} from 'node:path';
import net from 'node:net';
import {setTimeout as sleep} from 'node:timers/promises';
import {qrSvg} from '../server/local-qr.js';

const root=resolve('.');
async function freePort(start,exclude=[]){
  for(let p=start;p<=3010;p++){
    if(exclude.includes(p))continue;
    const s=net.createServer();
    try{await new Promise((ok,fail)=>{s.once('error',fail);s.listen(p,'127.0.0.1',ok)});await new Promise(r=>s.close(r));return p}catch{try{s.close()}catch{}}
  }
  throw Error(`No free port from ${start} to 3010`);
}

 test('IP HTTPS setup script uses public IP SAN, short-lived ACME cert, HTTP-01, and no DNS name',async()=>{
  const syntax=spawnSync('bash',['-n','scripts/configure-admin-ip.sh'],{encoding:'utf8'});
  assert.equal(syntax.status,0,syntax.stderr);
  const script=await readFile('scripts/configure-admin-ip.sh','utf8');
  assert.match(script,/detectPublicIP/);
  assert.match(script,/profile shortlived/);
  assert.match(script,/disable_tlsalpn_challenge/);
  assert.match(script,/reverse_proxy 127\.0\.0\.1:\$\{GATEWAY_PORT\}/);
  assert.match(script,/WG_PUBLIC_ORIGIN=https:\/\/%s:%s/);
  assert.match(script,/80\/tcp/);
  assert.match(script,/2\.11\.1/);
  assert.match(script,/https:\/\//);
  assert.doesNotMatch(script,/DOMAIN=/);
});

test('Linux HTTPS-by-IP launcher exposes admin only through trusted HTTPS proxy and keeps gateway/backend loopback', {timeout:30000},async()=>{
  const gatewayPort=await freePort(3002);
  const backendPort=await freePort(3001,[gatewayPort]);
  const dir=await mkdtemp(join(tmpdir(),'wg-linux-ip-admin-'));
  const origin='https://8.8.4.4:3000';
  const gateway=`http://127.0.0.1:${gatewayPort}`;
  const backend=`http://127.0.0.1:${backendPort}`;
  const child=spawn('bash',['scripts/start-linux.sh','--public-ip','8.8.4.4','--public-port','3000','--gateway-port',String(gatewayPort),'--backend-port',String(backendPort),'--data-dir',dir],{cwd:root,env:{...process.env,WG_PUBLIC_ORIGIN:origin,WG_ADMIN_PUBLIC:'1',WG_ADMIN_REQUIRE_HTTPS:'1'},stdio:['ignore','pipe','pipe']});
  let log='';child.stdout.on('data',c=>log+=c);child.stderr.on('data',c=>log+=c);
  const exited=new Promise(r=>child.once('exit',r));
  const request=(path,{method='GET',data,token,https=false}={})=>fetch(gateway+path,{method,headers:{...(data?{'content-type':'application/json'}:{}),...(token?{authorization:`Bearer ${token}`}:{}) ,...(https?{'x-forwarded-proto':'https'}:{})},body:data?JSON.stringify(data):undefined});
  try{
    let ready=false;
    for(let i=0;i<300&&child.exitCode===null;i++){
      try{if((await fetch(gateway+'/health')).ok&&log.includes('Local gateway verified:')){ready=true;break}}catch{}
      await sleep(50);
    }
    assert.ok(ready,log);
    assert.match(log,/Public origin: https:\/\/8\.8\.4\.4:3000/);
    assert.match(log,new RegExp(`Gateway listener: 127\\.0\\.0\\.1:${gatewayPort}`));
    assert.match(log,new RegExp(`Backend\/admin listener: 127\\.0\\.0\\.1:${backendPort}`));
    assert.match(log,/Remote admin URL: https:\/\/8\.8\.4\.4:3000\/admin/);
    assert.equal((await request('/admin')).status,426,'plain HTTP must not serve remote admin');
    assert.equal((await request('/api/admin/activities',{https:true})).status,401,'HTTPS admin API requires bearer token');
    const key=(await readFile(join(dir,'admin-token.txt'),'utf8')).trim();
    const headers={token:key,https:true};
    assert.equal((await request('/admin',{https:true})).status,200);
    const rows=await(await request('/api/admin/activities',headers)).json();
    assert.deepEqual(rows,[]);
    const created=await request('/api/admin/activities',{...headers,method:'POST',data:{mode:'money',capacity:300}});
    assert.equal(created.status,201);
    const activity=await created.json();
    const state=await request(`/api/activity/${activity.id}/state`,headers);
    assert.equal(state.status,200);
    assert.equal((await state.json()).count,0);
    const qr=await fetch(backend+`/api/activity/${activity.id}/qr`,{headers:{authorization:`Bearer ${key}`}});
    assert.equal(qr.status,200);
    assert.equal(await qr.text(),qrSvg(`${origin}/play?id=${activity.id}`));
    const participant=await request(`/api/activity/${activity.id}/join`,{method:'POST',data:{demoId:'ip-admin-guest',nickname:'Guest',consent:true}});
    assert.equal(participant.status,200);
    assert.equal((await request('/screen',{https:true})).status,403,'screen is not implicitly exposed');
    const lan=Object.values(networkInterfaces()).flat().find(i=>i.family==='IPv4'&&!i.internal)?.address;
    if(lan){
      await assert.rejects(fetch(`http://${lan}:${gatewayPort}/health`,{signal:AbortSignal.timeout(1200)}));
      await assert.rejects(fetch(`http://${lan}:${backendPort}/health`,{signal:AbortSignal.timeout(1200)}));
    }
  }finally{
    if(child.exitCode===null){child.kill('SIGINT');await exited}
    await rm(dir,{recursive:true,force:true});
  }
  await assert.rejects(fetch(gateway+'/health',{signal:AbortSignal.timeout(1200)}));
});

test('Linux HTTPS IP origin mismatch fails closed and asks to reconfigure certificate',()=>{
  const r=spawnSync('bash',['scripts/start-linux.sh','--public-ip','1.1.1.1','--public-port','3000','--gateway-port','3002','--backend-port','3001'],{cwd:root,env:{...process.env,WG_PUBLIC_ORIGIN:'https://8.8.4.4:3000'},encoding:'utf8',timeout:10000});
  assert.notEqual(r.status,0);
  assert.match(r.stderr,/differs from detected public IP/);
  assert.match(r.stderr,/configure-admin-ip\.sh/);
});
