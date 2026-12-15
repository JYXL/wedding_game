import QRCode from './vendor/QRCode/index.js';
import Level from './vendor/QRCode/QRErrorCorrectLevel.js';
import { isIPv4 } from 'node:net';
export function localOrigin(raw) {
  const u = new URL(raw);
  if (u.protocol !== 'http:' || !isIPv4(u.hostname) || u.username || u.password || u.pathname !== '/' || u.search || u.hash) throw Error('LAN_ORIGIN must be an http IPv4 origin');
  const [a,b] = u.hostname.split('.').map(Number);
  if (!(a===10 || a===172&&b>=16&&b<=31 || a===192&&b===168 || a===127)) throw Error('LAN_ORIGIN must use a private IPv4 address');
  return u.origin;
}
export function publicOrigin(raw) {
  const u = new URL(raw);
  if (!['http:', 'https:'].includes(u.protocol) || !u.hostname || u.username || u.password || u.pathname !== '/' || u.search || u.hash) throw Error('PUBLIC_ORIGIN must be an HTTP(S) origin without a path, credentials, query or fragment');
  return u.origin;
}
export function qrSvg(url) {
  const qr = new QRCode(-1, Level.M); qr.addData(url); qr.make();
  const n=qr.getModuleCount(), size=n+8; let path='';
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))path+=`M${x+4} ${y+4}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size*10}" height="${size*10}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="${path}" fill="black"/></svg>`;
}
