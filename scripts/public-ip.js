import {isIPv4} from 'node:net';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
export const IPIP_URL='https://myip.ipip.net';
export const PUBLIC_IP_ENDPOINTS=[
  IPIP_URL,
  'https://4.ipw.cn',
  'https://api.ipify.org',
  'https://icanhazip.com',
  'https://ifconfig.me/ip'
];

// Reject private, shared, loopback, link-local, documentation and other
// common non-public ranges. This does not prove inbound reachability.
export function publicIPv4(value){
  const ip=String(value??'').trim();
  if(!isIPv4(ip))throw Error('Expected a valid public IPv4 address');
  const [a,b,c]=ip.split('.').map(Number);
  if(a===0||a===10||a===127||a>=224||a===100&&b>=64&&b<=127||
    a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&b===168||
    a===192&&b===0&&(c===0||c===2)||a===192&&b===88&&c===99||
    a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113)
    throw Error('IPv4 is not a usable public address: '+ip);
  return ip;
}
export function parseIpip(text){
  const matches=[...new Set(String(text).match(/(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g)||[])];
  if(matches.length!==1)throw Error('IP response must contain exactly one IPv4 address');
  return publicIPv4(matches[0]);
}
export async function detectPublicIP(run=exec){
  const failures=[];
  for(const endpoint of PUBLIC_IP_ENDPOINTS){
    try{
      const {stdout}=await run(process.platform==='win32'?'curl.exe':'curl',
        ['-4','-fsS','--connect-timeout','5','--max-time','8',endpoint],
        {timeout:10000,maxBuffer:65536,windowsHide:true});
      return parseIpip(stdout);
    }catch(e){failures.push(`${endpoint}: ${e.code||e.message}`)}
  }
  throw Error('Public IP lookup failed. Tried '+failures.join('; ')+'. Set WG_PUBLIC_IP or pass -PublicIp with the router/server WAN IPv4 and retry.');
}
