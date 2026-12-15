import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir,networkInterfaces} from 'node:os';
import {join,resolve} from 'node:path';
import net from 'node:net';
import {setTimeout as sleep} from 'node:timers/promises';
import {detectPublicIP,PUBLIC_IP_ENDPOINTS,publicIPv4} from '../scripts/public-ip.js';
import {qrSvg} from '../server/local-qr.js';

const root=resolve('.');
async function freePortInRange(start=3000, exclude=[]){
  for(let port=start;port<=3010;port++){
    if(exclude.includes(port)) continue;
    const s=net.createServer();
    try{await new Promise((ok,fail)=>{s.once('error',fail);s.listen(port,'127.0.0.1',ok)});await new Promise(r=>s.close(r));return port}catch{try{s.close()}catch{}}
  }
  throw Error('No free port in 3000-3010 for Linux integration test');
}

test('Linux public IP detection tries IPIP first then fallback endpoints',async()=>{
  const calls=[];
  const ip=await detectPublicIP(async(cmd,args)=>{
    calls.push(args.at(-1));
    if(calls.length===1)throw Object.assign(Error('timeout'),{code:28});
    return {stdout:'8.8.4.4\n'};
  });
  assert.equal(ip,'8.8.4.4');
  assert.deepEqual(calls,[PUBLIC_IP_ENDPOINTS[0],PUBLIC_IP_ENDPOINTS[1]]);
  await assert.rejects(detectPublicIP(async()=>{throw Object.assign(Error('offline'),{code:7})}),/WG_PUBLIC_IP or pass -PublicIp/);
  assert.equal(publicIPv4('1.1.1.1'),'1.1.1.1');
});

test('Linux scripts pass bash syntax validation and document the requested firewall range',async()=>{
  for(const file of ['scripts/start-linux.sh','scripts/install-linux.sh','scripts/stop-linux.sh','scripts/status-linux.sh','scripts/uninstall-linux.sh','scripts/configure-admin-https.sh','scripts/configure-admin-ip.sh']){
    const r=spawnSync('bash',['-n',file],{encoding:'utf8'});
    assert.equal(r.status,0,`${file}: ${r.stderr}`);
  }
  const installer=spawnSync('bash',['scripts/install-linux.sh','--help'],{encoding:'utf8'});
  assert.equal(installer.status,0,installer.stderr);
  assert.match(installer.stdout,/3000-3010/);
  const installScript=await readFile('scripts/install-linux.sh','utf8');
  assert.match(installScript,/ufw allow 3000:3010\/tcp/);
  assert.match(installScript,/--add-port=3000-3010\/tcp/);
  assert.match(installScript,/wedding-games.service/);
  const httpsSetup=await readFile('scripts/configure-admin-https.sh','utf8');assert.match(httpsSetup,/reverse_proxy 127\.0\.0\.1:3002/);assert.match(httpsSetup,/WG_PUBLIC_ORIGIN/);assert.match(httpsSetup,/443\/tcp/);
  const caddy=await readFile('deploy/linux/Caddyfile.example','utf8');assert.match(caddy,/X-Forwarded-Proto/);assert.match(caddy,/127\.0\.0\.1:3002/);
  const start=await readFile('scripts/start-linux.sh','utf8');
  assert.match(start,/WG_PUBLIC_PORT/);assert.match(start,/WG_BACKEND_PORT/);assert.match(start,/WG_DIRECT_PUBLIC=1/);assert.match(start,/WG_ADMIN_PUBLIC/);assert.match(start,/WG_ADMIN_REQUIRE_HTTPS/);assert.match(start,/WG_PUBLIC_ORIGIN/);
});

test('Linux launcher uses public gateway on port range, loopback backend, fixed QR and admin isolation', {timeout:30000},async()=>{
  const gatewayPort=await freePortInRange();
  let backendPort;
  for(let p=3000;p<=3010;p++)if(p!==gatewayPort){
    const s=net.createServer();try{await new Promise((ok,fail)=>{s.once('error',fail);s.listen(p,'127.0.0.1',ok)});await new Promise(r=>s.close(r));backendPort=p;break}catch{try{s.close()}catch{}}
  }
  assert.ok(backendPort);
  const dir=await mkdtemp(join(tmpdir(),'wg-linux-'));
  const origin=`http://8.8.4.4:${gatewayPort}`,gateway=`http://127.0.0.1:${gatewayPort}`,backend=`http://127.0.0.1:${backendPort}`;
  const child=spawn('bash',['scripts/start-linux.sh','--public-ip','8.8.4.4','--public-port',String(gatewayPort),'--backend-port',String(backendPort),'--data-dir',dir],{cwd:root,env:{...process.env},stdio:['ignore','pipe','pipe']});
  let log='';child.stdout.on('data',c=>log+=c);child.stderr.on('data',c=>log+=c);
  const exited=new Promise(r=>child.once('exit',r));
  try{
    let ready=false;
    for(let i=0;i<300&&child.exitCode===null;i++){
      try{if((await fetch(gateway+'/health')).ok && log.includes('Linux public origin (')){ready=true;break}}catch{}
      await sleep(50);
    }
    assert.ok(ready,log);
    assert.match(log,/Linux public origin/);
    assert.match(log,/Admin key file/);
    assert.ok(!log.includes('Admin key (keep private):'));
    const h=await(await fetch(gateway+'/health')).json();assert.equal(h.lanOrigin,origin);assert.equal(h.public,true);
    assert.equal((await fetch(gateway+'/admin')).status,426);
    assert.equal((await fetch(gateway+'/admin',{headers:{'X-Forwarded-Proto':'https'}})).status,200);
    assert.equal((await fetch(backend+'/admin')).status,200);
    const lan=Object.values(networkInterfaces()).flat().find(i=>i.family==='IPv4'&&!i.internal)?.address;
    if(lan){
      assert.equal((await fetch(`http://${lan}:${gatewayPort}/health`)).status,200);
      await assert.rejects(fetch(`http://${lan}:${backendPort}/health`,{signal:AbortSignal.timeout(1200)}));
    }
    const key=(await readFile(join(dir,'admin-token.txt'),'utf8')).trim();
    const headers={authorization:`Bearer ${key}`,'content-type':'application/json'};
    const created=await fetch(backend+'/api/admin/activities',{method:'POST',headers,body:JSON.stringify({mode:'money',capacity:300})});
    assert.equal(created.status,201);
    const activity=await created.json();
    const qr=await fetch(backend+`/api/activity/${activity.id}/qr`,{headers});
    assert.equal(qr.status,200);assert.equal(await qr.text(),qrSvg(origin+`/play?id=${activity.id}`));
    const joined=await fetch(gateway+`/api/activity/${activity.id}/join`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({demoId:'linux-guest',nickname:'Linux Guest',consent:true})});
    assert.equal(joined.status,200);
  }finally{
    if(child.exitCode===null){child.kill('SIGINT');await exited}
    await rm(dir,{recursive:true,force:true});
  }
  await assert.rejects(fetch(gateway+'/health',{signal:AbortSignal.timeout(1200)}));
});

test('Linux HTTPS domain mode binds gateway to loopback so Caddy is the only public entry', {timeout:30000}, async()=>{
  const gatewayPort=await freePortInRange(3002);let backendPort;
  for(let p=3001;p<=3010;p++)if(p!==gatewayPort){const s=net.createServer();try{await new Promise((ok,fail)=>{s.once('error',fail);s.listen(p,'127.0.0.1',ok)});await new Promise(r=>s.close(r));backendPort=p;break}catch{try{s.close()}catch{}}}
  assert.ok(backendPort);
  const dir=await mkdtemp(join(tmpdir(),'wg-linux-https-'));
  const gateway=`http://127.0.0.1:${gatewayPort}`;
  const child=spawn('bash',['scripts/start-linux.sh','--public-ip','8.8.4.4','--public-port','3000','--gateway-port',String(gatewayPort),'--backend-port',String(backendPort),'--data-dir',dir],{cwd:root,env:{...process.env,WG_PUBLIC_ORIGIN:'https://games.example.com'},stdio:['ignore','pipe','pipe']});
  let log='';child.stdout.on('data',c=>log+=c);child.stderr.on('data',c=>log+=c);const exited=new Promise(r=>child.once('exit',r));
  try{
    let ready=false;for(let i=0;i<300&&child.exitCode===null;i++){try{if((await fetch(gateway+'/health')).ok&&log.includes('Local gateway verified:')){ready=true;break}}catch{}await sleep(50)}
    assert.ok(ready,log);assert.match(log,/Public origin: https:\/\/games\.example\.com/);assert.match(log,/Gateway listener: 127\.0\.0\.1:/);
    assert.equal((await fetch(gateway+'/admin')).status,426);
    assert.equal((await fetch(gateway+'/admin',{headers:{'X-Forwarded-Proto':'https'}})).status,200);
    const lan=Object.values(networkInterfaces()).flat().find(i=>i.family==='IPv4'&&!i.internal)?.address;
    if(lan)await assert.rejects(fetch(`http://${lan}:${gatewayPort}/health`,{signal:AbortSignal.timeout(1200)}));
  }finally{if(child.exitCode===null){child.kill('SIGINT');await exited}await rm(dir,{recursive:true,force:true});}
});
