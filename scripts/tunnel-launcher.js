import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createGateway} from '../server/public-gateway.js';
import {publicOrigin} from '../server/local-qr.js';
import {detectPublicIP,publicIPv4} from './public-ip.js';
import {frpDomain,frpcConfig,superviseFrpc,monitorFrp} from './frp-supervisor.js';
import {setTimeout as sleep} from 'node:timers/promises';
const env=process.env;
const port=Number(env.WG_PORT||3000), gatewayPort=Number(env.WG_GATEWAY_PORT||3001);
const mode=env.WG_TUNNEL_MODE||'quick', dir=resolve(env.WG_DATA_DIR||'data/local');
const direct=mode==='direct', publicPort=Number(env.WG_PUBLIC_PORT||3000);
const frp=mode==='frp';
const gatewayBind=env.WG_GATEWAY_BIND||(direct?'0.0.0.0':'127.0.0.1');
const adminRequireHttps=env.WG_ADMIN_REQUIRE_HTTPS!=='0';
let gateway,backend,tunnel,frpSupervisor,frpMonitor,stopping=false,exitCode=0;
async function stop(code=0){if(stopping)return;stopping=true;exitCode=code;
  frpMonitor?.abort();
  const frpStopped=frpSupervisor?.stop();
  for(const p of [tunnel,backend])if(p&&p.exitCode===null&&p.signalCode===null){try{p.kill()}catch{}}
  gateway?.close();gateway?.closeAllConnections?.();
  await Promise.all([tunnel,backend].filter(Boolean).map(p=>p.exitCode!==null||p.signalCode!==null?Promise.resolve():Promise.race([new Promise(r=>p.once('exit',r)),sleep(2500)])));
  await frpStopped;
  process.exit(exitCode);
}
process.on('SIGINT',()=>void stop());process.on('SIGTERM',()=>void stop());
function child(command,args,options){const p=spawn(command,args,options);p.on('error',e=>{console.error('Process failed:',e.message);void stop(1)});p.on('exit',(code)=>{if(!stopping){console.error('Required process exited:',code);void stop(1)}});return p}
async function waitHealth(url,origin,timeout=90000){const end=Date.now()+timeout;let reason='not ready';while(Date.now()<end&&!stopping){try{const r=await fetch(url,{signal:AbortSignal.timeout(5000),cache:'no-store',redirect:'error'});if(r.ok){const j=await r.json();if(j.ok&&j.public&&j.lanOrigin===origin)return;}reason=`HTTP ${r.status}`}catch(e){reason=e.message}await sleep(800)}throw Error(`Health check failed: ${url} (${reason})`)}
async function main(){
  if(!['quick','named','existing','direct','frp'].includes(mode)||![port,gatewayPort].every(n=>Number.isInteger(n)&&n>=1024&&n<=65535)||port===gatewayPort)throw Error('Invalid tunnel mode or ports');
  let origin;
  if(direct){
    if(!Number.isInteger(publicPort)||publicPort<1||publicPort>65535)throw Error('Invalid public port');
    if(!env.WG_PUBLIC_IP)console.log('Detecting public IPv4 via IPIP and fallback providers ...');
    const ip=env.WG_PUBLIC_IP?publicIPv4(env.WG_PUBLIC_IP):await detectPublicIP();
    origin=publicOrigin(env.WG_PUBLIC_ORIGIN||`http://${ip}:${publicPort}`);
    console.log('Public IPv4: '+ip+' (detection does not prove inbound reachability)');
  }
  let instance,configPath;
  if(frp){
    origin='https://'+frpDomain(env.WG_FRP_DOMAIN);
    if(!env.WG_FRPC||!env.WG_FRP_TOKEN_FILE)throw Error('FRPC executable and token file are required. Run start-frp.ps1.');
    const tokenPath=resolve(env.WG_FRP_TOKEN_FILE);
    if(!/^[a-fA-F0-9]{64}$/.test((await readFile(tokenPath,'utf8')).trim()))throw Error('FRP token must be the 64-hex token from the cloud server');
    configPath=join(resolve(env.WG_FRP_CONFIG_DIR||'data/frp'),'frpc.generated.json');
    await mkdir(resolve(configPath,'..'),{recursive:true});
    await writeFile(configPath,JSON.stringify(frpcConfig(env.WG_FRP_DOMAIN,gatewayPort,tokenPath),null,2)+'\n',{mode:0o600});
    instance=randomBytes(16).toString('hex');
  }
  await mkdir(dir,{recursive:true});const file=join(dir,'admin-token.txt');let key;
  try{key=(await readFile(file,'utf8')).trim()}catch(e){if(e.code!=='ENOENT')throw e;key=randomBytes(32).toString('hex');await writeFile(file,key+'\n',{flag:'wx',mode:0o600})}if(key.length<32)throw Error('Invalid existing admin-token.txt');
  gateway=createGateway({port,adminToken:key,instance,adminPublic:env.WG_ADMIN_PUBLIC==='1',adminRequireHttps});await new Promise((ok,fail)=>{gateway.once('error',fail);gateway.listen(gatewayPort,gatewayBind,ok)});
  if(mode==='quick'){
    tunnel=child(env.WG_CLOUDFLARED||'cloudflared',['tunnel','--url',`http://127.0.0.1:${gatewayPort}`],{stdio:['ignore','pipe','pipe'],windowsHide:true,env:{...env,TUNNEL_TOKEN:''}});
    origin=await new Promise((ok,fail)=>{let all='';const timeout=setTimeout(()=>fail(Error('No quick tunnel URL after 90 seconds; check outbound network and cloudflared config')),90000);function data(chunk){const t=chunk.toString();process.stderr.write(t);all=(all+t).slice(-16000);const m=all.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i);if(m){clearTimeout(timeout);ok(publicOrigin(m[0]));}}tunnel.stdout.on('data',data);tunnel.stderr.on('data',data);});
  }else if(!direct&&!frp){
    origin=publicOrigin(env.PUBLIC_ORIGIN||'');if(!origin.startsWith('https://'))throw Error('Named/existing tunnel requires HTTPS PUBLIC_ORIGIN');
    if(mode==='named'){
      if(!env.TUNNEL_TOKEN)throw Error('Set TUNNEL_TOKEN first');
      // Token is inherited via environment, never printed or passed in argv.
      tunnel=child(env.WG_CLOUDFLARED||'cloudflared',['tunnel','run'],{stdio:'inherit',windowsHide:true});
    }
  }
  const backendEnv={...env,LOCAL_MODE:'1',DEMO_MODE:'0',HOST:'127.0.0.1',PORT:String(port),DATA_DIR:dir,ADMIN_TOKEN:key,PUBLIC_ORIGIN:origin,TRUST_PROXY:'0'};delete backendEnv.TUNNEL_TOKEN;
  backend=child(process.execPath,['server/index.js'],{env:backendEnv,stdio:'inherit',windowsHide:true});
  await waitHealth(`http://127.0.0.1:${port}/health`,origin,20000);
  const checkOrigin=(direct||frp)?`http://127.0.0.1:${gatewayPort}`:origin;
  await waitHealth(checkOrigin+'/health',origin,(direct||frp)?20000:90000);
  const blocked=await fetch(checkOrigin+'/admin',{signal:AbortSignal.timeout(10000),redirect:'manual'});const expectedAdminStatus=env.WG_ADMIN_PUBLIC==='1'?(adminRequireHttps?426:200):403;if(blocked.status!==expectedAdminStatus)throw Error(`Gateway admin exposure check failed: expected ${expectedAdminStatus}, got ${blocked.status}`);if(env.WG_ADMIN_PUBLIC==='1'){if(adminRequireHttps){const secureAdmin=await fetch(checkOrigin+'/admin',{headers:{'X-Forwarded-Proto':'https'},signal:AbortSignal.timeout(10000),redirect:'manual'});if(secureAdmin.status!==200)throw Error('HTTPS-proxy admin route verification failed');}else{const noKey=await fetch(checkOrigin+'/api/admin/activities',{signal:AbortSignal.timeout(10000)});if(noKey.status!==401)throw Error(`HTTP admin API must require a bearer token; expected 401, got ${noKey.status}`);const keyed=await fetch(checkOrigin+'/api/admin/activities',{headers:{authorization:`Bearer ${key}`},signal:AbortSignal.timeout(10000)});if(keyed.status!==200)throw Error(`HTTP admin API bearer-token check failed: ${keyed.status}`);}}
  if(frp){
    console.log('\nLocal gateway verified: '+checkOrigin+'\nFixed public HTTPS origin (awaiting verification): '+origin+'\nNo inbound ports or router mapping needed on Windows.');
    frpSupervisor=superviseFrpc(env.WG_FRPC,['-c',configPath]);
    frpMonitor=new AbortController();void monitorFrp(origin,instance,frpMonitor.signal);
  }else if(direct){
    if(env.WG_DIRECT_PUBLIC==='1')console.log('\nLocal gateway verified: '+checkOrigin+'\nLinux public origin (NOT externally verified): '+origin+'\nGateway listener: '+gatewayBind+':'+gatewayPort+'\nBackend listener: 127.0.0.1:'+port+'\nRemote admin: '+(env.WG_ADMIN_PUBLIC==='1'?origin+'/admin':'disabled')+'\nAdmin APIs require a valid bearer key'+(adminRequireHttps?' and HTTPS.':' over PLAIN HTTP (INSECURE: bearer token is not encrypted).'));
    else console.log('\nLocal gateway verified: '+checkOrigin+'\nPublic HTTP origin (NOT externally verified): '+origin+'\nRouter TCP mapping: WAN '+publicPort+' -> PC LAN IP:'+gatewayPort+' (never '+port+')\nTest '+origin+'/health from a phone with Wi-Fi OFF. Public IP NAT loopback may not work.');
  }else console.log('\nPublic HTTPS verified: '+origin);
  const adminInfo=env.WG_HIDE_ADMIN_KEY==='1'?'Admin key file (read locally; do not share): '+file:'Admin key (keep private): '+key;
  console.log('Local admin: http://127.0.0.1:'+port+'/admin\nData directory: '+dir+'\n'+adminInfo+'\nKeep this terminal open. Ctrl+C stops the service and managed tunnel.\n');
}
main().catch(e=>{console.error(e.message);void stop(1)});
