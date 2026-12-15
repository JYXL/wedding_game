import {spawn} from 'node:child_process';
import {isIP} from 'node:net';
import {setTimeout as sleep} from 'node:timers/promises';

export const FRP_VERSION='0.72.0';
export function frpDomain(raw){
  const domain=String(raw||'').trim().toLowerCase();
  if(domain.length>253||isIP(domain)||!domain.includes('.')||!domain.split('.').every(s=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s))||!/^[a-z]/.test(domain.split('.').at(-1)))throw Error('FRP requires a public DNS hostname, without scheme, port or path');
  return domain;
}
export function frpcConfig(domain,port,tokenPath){
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid gateway port');
  return {serverAddr:frpDomain(domain),serverPort:443,loginFailExit:false,
    auth:{method:'token',tokenSource:{type:'file',file:{path:tokenPath}},additionalScopes:['HeartBeats','NewWorkConns']},
    transport:{protocol:'wss',tls:{useSystemCa:true}},
    log:{to:'console',level:'info',disablePrintColor:true},
    proxies:[{name:'wedding-games',type:'tcp',localIP:'127.0.0.1',localPort:port,remotePort:16001}]};
}
// FRPC normally reconnects itself. Unexpected process exit is handled separately
// from the game process, with capped backoff, so offline play/admin stays alive.
export function superviseFrpc(command,args,{spawnFn=spawn,log=console.log,minDelay=2000,maxDelay=30000}={}){
  let current,timer,stopped=false,delay=minDelay;
  function start(){
    if(stopped)return;
    const started=Date.now();
    const p=current=spawnFn(command,args,{stdio:'inherit',windowsHide:true});
    let handled=false;
    function ended(reason){
      if(handled)return;handled=true;if(current===p)current=undefined;
      if(stopped)return;
      if(Date.now()-started>60000)delay=minDelay;
      log(`[FRP] ${reason}; game stays online locally; retry in ${delay/1000}s`);
      timer=setTimeout(start,delay);delay=Math.min(delay*2,maxDelay);
    }
    p.once('error',e=>ended(e.message));p.once('exit',(c,s)=>ended(`client exited (${c??s})`));
  }
  start();
  return {async stop(){stopped=true;clearTimeout(timer);const p=current;if(!p)return;
    if(p.exitCode!==null||p.signalCode!==null)return;
    let done;const exited=new Promise(r=>{done=r;p.once('exit',r);p.once('error',r)});
    try{p.kill()}catch{done()}
    // Timer is unref'ed so an already stopped client does not hold Node open.
    await Promise.race([exited,sleep(2500,undefined,{ref:false})]);
  }};
}
export async function checkFrp(origin,instance,{fetchFn=fetch}={}){
  const options={signal:AbortSignal.timeout(5000),cache:'no-store',redirect:'manual'};
  const health=await fetchFn(origin+'/health',options);
  if(!health.ok)throw Error(`HTTPS health HTTP ${health.status}`);
  const body=await health.json();
  if(!body.ok||!body.public||body.lanOrigin!==origin||health.headers.get('x-wg-instance')!==instance)throw Error('HTTPS endpoint does not reach this local game instance');
  const admin=await fetchFn(origin+'/admin',{...options,signal:AbortSignal.timeout(5000)});
  if(admin.status!==403)throw Error(`Public admin isolation failed (HTTP ${admin.status}, expected 403)`);
}
// An unavailable public path must not terminate the local server. Log only state
// transitions, and recheck after reconnection. Abort sleeping on shutdown.
export async function monitorFrp(origin,instance,signal,{check=checkFrp,log=console.log,interval=10000}={}){
  let previous;
  while(!signal.aborted){
    let ready=false,reason='';
    try{await check(origin,instance);ready=true}catch(e){reason=e.message;}
    if(signal.aborted)break;
    if(ready!==previous){log(ready?`[FRP] Public HTTPS verified: ${origin}`:`[FRP] Public HTTPS NOT verified: ${reason}. Local game remains running; retrying.`);previous=ready;}
    try{await sleep(interval,undefined,{signal,ref:false})}catch{break}
  }
}
