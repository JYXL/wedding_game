import { mkdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { resolve, dirname, basename, extname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fail, str, normalize } from './store.js';
export const MAX_AUDIO = 32*1024*1024;
const types={'.mp3':'audio/mpeg','.wav':'audio/wav','.m4a':'audio/mp4','.aac':'audio/aac','.ogg':'audio/ogg','.flac':'audio/flac','.webm':'audio/webm'};
export function musicRoot(dir){mkdirSync(dir,{recursive:true});return realpathSync(dir)}
export function localAudio(root,name){
  if(typeof name!=='string'||name!==basename(name)||/[\\/:\x00-\x1f]/.test(name)||!types[extname(name).toLowerCase()])fail(400,'请选择支持的音频文件');
  let file,stat;try{file=realpathSync(resolve(root,name));stat=statSync(file)}catch{fail(404,'本地音频文件不存在')}
  if(dirname(file)!==root||!stat.isFile()||stat.size<1||stat.size>MAX_AUDIO)fail(400,'音频文件无效或超过32 MiB');
  return {file,type:types[extname(name).toLowerCase()],size:stat.size};
}
export function saveAudio(root,name,data){
  const ext=extname(String(name)).toLowerCase();if(!types[ext]||!data.length||data.length>MAX_AUDIO)fail(400,'音频文件格式或大小无效');
  const file=randomBytes(16).toString('hex')+ext;writeFileSync(resolve(root,file),data,{flag:'wx'});return file;
}
export function onlineUrl(source,env=process.env){
  const v=String(source||'');const value=/^MUSIC_URL_[A-Z0-9_]{1,48}$/.test(v)?env[v]:v;
  let u;try{u=new URL(value)}catch{fail(400,'请填写合法 HTTPS 音频直链或已配置 MUSIC_URL_* 环境变量')}
  if(u.protocol!=='https:'||u.username||u.password||u.hash)fail(400,'仅支持不含账号密码的 HTTPS 音频地址');return u.href;
}
export function validateSong(b,root){
  const title=str(b.title,100,'歌曲名称'),artist=str(b.artist,100,'演唱者'),platform=str(b.platform,40,'资源平台');
  if(!['local','netease','qq'].includes(platform))fail(400,'资源平台无效');
  const source=str(b.source,4096,'音频资源');const kind=b.kind;if(platform==='local'&&kind==='local')localAudio(root,source);else if(platform!=='local'&&kind==='url'&&new RegExp('^catalog:'+platform+':[A-Za-z0-9_-]{1,80}$').test(source)){}else fail(400,'请上传本地文件或搜索并选择授权歌曲');
  if(b.confirmed!==true||!Number.isFinite(b.durationMs)||b.durationMs<1000||b.durationMs>1800000)fail(400,'请试听完整可用的音频，确认歌曲长度及使用授权（1秒至30分钟）');
  if(!normalize(title))fail(400,'答案不能为空');
  return {title,artist,platform,kind,source,durationMs:Math.ceil(b.durationMs),answers:[title]};
}
