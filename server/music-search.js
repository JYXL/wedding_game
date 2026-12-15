import { fail, normalize, str } from './store.js';
import { onlineUrl } from './music.js';
const providers={netease:{prefix:'MUSIC_NETEASE',name:'网易云音乐'},qq:{prefix:'MUSIC_QQ',name:'QQ 音乐 / 腾讯音乐'}};
const safeId=/^[A-Za-z0-9_-]{1,80}$/;
export function catalogRef(platform,id){return `catalog:${platform}:${id}`}
export function parseRef(source){const m=/^catalog:(netease|qq):([A-Za-z0-9_-]{1,80})$/.exec(String(source));return m?{platform:m[1],id:m[2]}:null}
function provider(platform){const p=Object.hasOwn(providers,platform)?providers[platform]:null;if(!p)fail(400,'请选择网易云音乐或QQ音乐');return p}
function rows(raw,p,env){
  if(!Array.isArray(raw)||raw.length>10000)fail(503,`${p.name} 曲库配置格式错误`);
  const ids=new Set();return raw.map(x=>{
    if(!x||typeof x.id!=='string'||!safeId.test(x.id)||ids.has(x.id)||typeof x.title!=='string'||!x.title.trim()||x.title.length>100||typeof x.artist!=='string'||!x.artist.trim()||x.artist.length>100)fail(503,`${p.name} 曲库条目或ID无效`);
    ids.add(x.id);let url=null;
    if(x.available!==false&&x.url){try{url=onlineUrl(x.url,env)}catch{/* metadata-only result; no playable URL */}}
    return {id:x.id,title:x.title.trim(),artist:x.artist.trim(),url};
  });
}
async function fetchRows(platform,query,env,fetcher){
  const p=provider(platform),raw=env[p.prefix+'_CATALOG'],endpoint=env[p.prefix+'_SEARCH_URL'];
  if(endpoint){
    let u;try{u=new URL(endpoint)}catch{fail(503,`${p.name} 搜索服务地址无效`)}
    if(u.protocol!=='https:'||u.username||u.password||u.hash)fail(503,`${p.name} 搜索服务必须使用 HTTPS`);
    for(const [k,v] of Object.entries(query))if(v)u.searchParams.set(k,v);
    let data;try{const key=env[p.prefix+'_SEARCH_TOKEN'];const r=await fetcher(u,{headers:{Accept:'application/json',...(key?{Authorization:'Bearer '+key}:{})},signal:AbortSignal.timeout(8000),redirect:'error'});if(!r.ok)throw Error();data=await r.json()}catch{fail(502,`${p.name} 搜索服务连接失败或授权失效，请检查启动终端配置`)}
    return rows(data?.tracks,p,env);
  }
  if(!raw)fail(503,`${p.name} 尚未配置授权曲库或搜索服务，请在 PowerShell 设置 ${p.prefix}_CATALOG 或 ${p.prefix}_SEARCH_URL 后重启`);
  let data;try{data=JSON.parse(raw.replace(/^\uFEFF/,''))}catch{fail(503,`${p.name} 曲库 JSON 格式错误`)}
  return rows(data,p,env);
}
export async function searchMusic(b,env=process.env,fetcher=fetch){
  const p=provider(b.platform),q=str(b.title,100,'歌曲名'),artist=String(b.artist||'').trim();if(artist.length>100)fail(400,'演唱者过长');if(!normalize(q))fail(400,'请输入有效歌曲名');
  const matches=(await fetchRows(b.platform,{q,artist},env,fetcher)).filter(x=>normalize(x.title).includes(normalize(q))&&(!artist||normalize(x.artist).includes(normalize(artist)))).slice(0,30);
  return {results:matches.map(({id,title,artist,url})=>({id,title,artist,available:!!url,source:catalogRef(b.platform,id)})),message:matches.length?'':`${p.name} 未找到匹配歌曲，请检查歌名、演唱者或授权曲库范围`};
}
export async function resolveCatalog(source,env=process.env,fetcher=fetch){
  const ref=parseRef(source);if(!ref)fail(400,'请先搜索并选择歌曲');const p=provider(ref.platform);
  const row=(await fetchRows(ref.platform,{id:ref.id},env,fetcher)).find(x=>x.id===ref.id);
  if(!row)fail(404,`${p.name} 未找到该歌曲，可能已下架或授权曲库已变更`);
  if(!row.url)fail(409,`${p.name} 已找到歌曲，但没有可播放的授权资源，请检查授权或终端配置`);
  return {...row,platform:ref.platform};
}
