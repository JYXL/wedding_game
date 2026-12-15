import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir,networkInterfaces} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {setTimeout as sleep} from 'node:timers/promises';
import {detectPublicIP,parseIpip,publicIPv4,IPIP_URL} from '../scripts/public-ip.js';
import {qrSvg} from '../server/local-qr.js';

test('IPIP Chinese response parses public IPv4 and rejects ambiguous or reserved addresses',()=>{
  assert.equal(parseIpip('\u5f53\u524d IP\uff1a8.8.4.4  \u6765\u81ea\u4e8e\uff1aexample\r\n'),'8.8.4.4');
  for(const text of ['', 'HTML error','1.1.1.1 8.8.8.8','999.1.1.1','192.168.100.6','100.64.1.2','127.0.0.1','203.0.113.25','172.31.1.1','169.254.1.1','224.0.0.1'])assert.throws(()=>parseIpip(text),undefined,text);
  assert.equal(publicIPv4(' 8.8.4.4 '),'8.8.4.4');
});
test('IP lookup uses curl with bounded timeout; empty or failed output gives manual override hint',async()=>{
  const ip=await detectPublicIP(async(cmd,args,opts)=>{assert.match(cmd,/curl(?:\.exe)?$/);assert.deepEqual(args,['-4','-fsS','--connect-timeout','5','--max-time','8',IPIP_URL]);assert.equal(opts.timeout,10000);return {stdout:'IP: 8.8.4.4'}});
  assert.equal(ip,'8.8.4.4');
  await assert.rejects(detectPublicIP(async()=>({stdout:''})),/-PublicIp/);
  await assert.rejects(detectPublicIP(async()=>{throw Object.assign(Error('timeout'),{code:28})}),/28.*-PublicIp/);
});
async function reserve(){const s=net.createServer();await new Promise((r,j)=>{s.once('error',j);s.listen(0,'127.0.0.1',r)});return s;}
async function freePort(s){const p=s.address().port;await new Promise(r=>s.close(r));return p;}
test('direct launcher: manual public IP, QR, isolated admin, external listener and shutdown', {timeout:30000},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'wg-direct-'));
  const a=await reserve(),b=await reserve();const port=await freePort(a),gateway=await freePort(b);
  const origin='http://8.8.4.4:8080',local=`http://127.0.0.1:${port}`,pub=`http://127.0.0.1:${gateway}`;
  const child=spawn(process.execPath,['scripts/tunnel-launcher.js'],{env:{...process.env,WG_TUNNEL_MODE:'direct',WG_PORT:String(port),WG_GATEWAY_PORT:String(gateway),WG_PUBLIC_PORT:'8080',WG_PUBLIC_IP:'8.8.4.4',WG_DATA_DIR:dir,PUBLIC_ORIGIN:'https://stale.example.com',MONEY_BGM_FILE:'',WG_CLOUDFLARED:'nonexistent-cloudflared'},stdio:['ignore','pipe','pipe']});
  let log='';child.stdout.on('data',c=>log+=c);child.stderr.on('data',c=>log+=c);
  const exited=new Promise(r=>child.once('exit',r));
  try{
    for(let i=0;i<200&&!log.includes('Local gateway verified:')&&child.exitCode===null;i++)await sleep(50);
    assert.match(log,/Local gateway verified:/);assert.match(log,/NOT externally verified/);assert.ok(!log.includes('Public HTTPS verified'));
    assert.equal((await (await fetch(pub+'/health')).json()).lanOrigin,origin);
    const key=(await readFile(join(dir,'admin-token.txt'),'utf8')).trim(),headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};
    const res=await fetch(local+'/api/admin/activities',{method:'POST',headers,body:JSON.stringify({mode:'money',capacity:300})});assert.equal(res.status,201);
    const activity=await res.json();const p='/api/activity/'+activity.id+'/';
    assert.equal(await(await fetch(local+p+'qr',{headers})).text(),qrSvg(origin+'/play?id='+activity.id));
    assert.equal((await fetch(pub+'/admin')).status,403);assert.equal((await fetch(pub+p+'state',{headers})).status,403);assert.equal((await fetch(pub+'/audio/money-bgm.mp3')).status,403);
    const joined=await fetch(pub+p+'join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({demoId:'test-guest',nickname:'Guest',consent:true})});assert.equal(joined.status,200);
    // On a host with a non-loopback interface, check actual bind separation.
    const lan=Object.values(networkInterfaces()).flat().find(i=>i.family==='IPv4'&&!i.internal)?.address;
    if(lan){assert.equal((await fetch(`http://${lan}:${gateway}/health`,{signal:AbortSignal.timeout(2000)})).status,200);await assert.rejects(fetch(`http://${lan}:${port}/admin`,{signal:AbortSignal.timeout(2000)}));}
  }finally{if(child.exitCode===null){child.kill('SIGINT');await exited}await rm(dir,{recursive:true,force:true});}
  await assert.rejects(fetch(pub+'/health',{signal:AbortSignal.timeout(1500)}));await assert.rejects(fetch(local+'/health',{signal:AbortSignal.timeout(1500)}));
});
