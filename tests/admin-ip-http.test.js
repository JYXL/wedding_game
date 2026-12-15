import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import net from 'node:net';
import {setTimeout as sleep} from 'node:timers/promises';

const root=resolve('.');
async function freePort(start=3000,exclude=[]){
  for(let p=start;p<=3010;p++){
    if(exclude.includes(p))continue;
    const s=net.createServer();
    try{await new Promise((ok,fail)=>{s.once('error',fail);s.listen(p,'127.0.0.1',ok)});await new Promise(r=>s.close(r));return p}catch{try{s.close()}catch{}}
  }
  throw Error('No free port in 3000-3010');
}

test('HTTP IP admin setup script syntax and configuration are explicit', async()=>{
  const r=spawnSync('bash',['-n','scripts/configure-admin-http.sh'],{cwd:root,encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
  const s=await readFile('scripts/configure-admin-http.sh','utf8');
  assert.match(s,/WG_PUBLIC_ORIGIN=http:\/\//);
  assert.match(s,/WG_ADMIN_PUBLIC=1/);
  assert.match(s,/WG_ADMIN_REQUIRE_HTTPS=0/);
  assert.match(s,/disable --now caddy\.service/);
  assert.match(s,/bearer token.*intercepted|bearer token is sent without encryption/i);
});

test('Linux raw HTTP mode exposes admin UI by IP:port but protects admin APIs with bearer token', {timeout:30000}, async()=>{
  const publicPort=await freePort(3000);
  const backendPort=await freePort(3000,[publicPort]);
  const dir=await mkdtemp(join(tmpdir(),'wg-linux-http-admin-'));
  const origin=`http://8.8.4.4:${publicPort}`;
  const gateway=`http://127.0.0.1:${publicPort}`;
  const child=spawn('bash',['scripts/start-linux.sh','--public-ip','8.8.4.4','--public-port',String(publicPort),'--gateway-port',String(publicPort),'--backend-port',String(backendPort),'--data-dir',dir],{
    cwd:root,
    env:{...process.env,WG_PUBLIC_ORIGIN:origin,WG_ADMIN_PUBLIC:'1',WG_ADMIN_REQUIRE_HTTPS:'0'},
    stdio:['ignore','pipe','pipe']
  });
  let log='';child.stdout.on('data',c=>log+=c);child.stderr.on('data',c=>log+=c);
  const exited=new Promise(r=>child.once('exit',r));
  const request=(path,{method='GET',data,token}={})=>fetch(gateway+path,{method,headers:{...(data?{'content-type':'application/json'}:{}),...(token?{authorization:`Bearer ${token}`}:{})},body:data?JSON.stringify(data):undefined});
  try{
    let ready=false;
    for(let i=0;i<300&&child.exitCode===null;i++){
      try{if((await fetch(gateway+'/health')).ok&&log.includes('Local gateway verified:')){ready=true;break}}catch{}
      await sleep(50);
    }
    assert.ok(ready,log);
    assert.ok(log.includes(`Public origin: ${origin}`),log);
    assert.match(log,new RegExp(`Gateway listener: 0\\.0\\.0\\.0:${publicPort}`));
    assert.match(log,new RegExp(`Backend/admin listener: 127\\.0\\.0\\.1:${backendPort}`));
    assert.ok(log.includes(`Remote admin URL: ${origin}/admin`),log);
    assert.match(log,/PLAIN HTTP \(INSECURE/);
    assert.equal((await request('/admin')).status,200,'admin login shell is reachable over HTTP');
    assert.equal((await request('/api/admin/activities')).status,401,'admin API rejects missing bearer token');
    assert.equal((await request('/api/admin/activities',{token:'wrong-token'})).status,401,'admin API rejects invalid bearer token');
    const key=(await readFile(join(dir,'admin-token.txt'),'utf8')).trim();
    const rows=await (await request('/api/admin/activities',{token:key})).json();
    assert.deepEqual(rows,[],'valid bearer token opens admin API');
    const created=await request('/api/admin/activities',{method:'POST',token:key,data:{mode:'money',capacity:300}});
    assert.equal(created.status,201);
    const activity=await created.json();
    const participantResponse=await request(`/api/activity/${activity.id}/join`,{method:'POST',data:{demoId:'http-admin-guest',nickname:'Guest',consent:true}});
    assert.equal(participantResponse.status,200,'participant join remains available');
    assert.equal((await request('/screen')).status,403,'screen is not implicitly exposed');
  }finally{
    if(child.exitCode===null){child.kill('SIGINT');await exited}
    await rm(dir,{recursive:true,force:true});
  }
  await assert.rejects(fetch(gateway+'/health',{signal:AbortSignal.timeout(1200)}));
});

test('HTTP origin mismatch fails closed and asks to reconfigure IP URL',()=>{
  const r=spawnSync('bash',['scripts/start-linux.sh','--public-ip','1.1.1.1','--public-port','3000','--gateway-port','3000','--backend-port','3001'],{
    cwd:root,
    env:{...process.env,WG_PUBLIC_ORIGIN:'http://8.8.4.4:3000',WG_ADMIN_PUBLIC:'1',WG_ADMIN_REQUIRE_HTTPS:'0'},
    encoding:'utf8',timeout:10000
  });
  assert.notEqual(r.status,0);
  assert.match(r.stderr,/differs from detected public IP/);
  assert.match(r.stderr,/configure-admin-http\.sh/);
});
