import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,rmSync,statSync} from 'node:fs';
import {resolve,basename,extname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {fail} from './store.js';
export const MAX_BGM=16*1024*1024;
const types={'.mp3':'audio/mpeg','.wav':'audio/wav','.m4a':'audio/mp4','.ogg':'audio/ogg','.flac':'audio/flac','.aac':'audio/aac','.webm':'audio/webm'};
function validAudio(data,ext){
 if(ext==='.mp3')return data.length>=4&&(data.subarray(0,3).toString()==='ID3'||(data[0]===255&&(data[1]&224)===224));
 if(ext==='.wav')return data.length>=12&&data.subarray(0,4).toString()==='RIFF'&&data.subarray(8,12).toString()==='WAVE';
 if(ext==='.m4a')return data.length>=12&&data.subarray(4,8).toString()==='ftyp';
 if(ext==='.ogg')return data.subarray(0,4).toString()==='OggS';
 if(ext==='.flac')return data.subarray(0,4).toString()==='fLaC';
 if(ext==='.aac')return data.length>=4&&data[0]===255&&(data[1]&246)===240;
 if(ext==='.webm')return data.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]));
 return false;
}
export class MoneyBgm {
 constructor(dir,custom,fallback,builtinDuration=37.13){this.dir=resolve(dir,'money-bgm');mkdirSync(this.dir,{recursive:true});this.meta=resolve(this.dir,'settings.json');this.custom=custom;this.fallback=fallback;this.builtinDuration=builtinDuration;this.config=existsSync(this.meta)?JSON.parse(readFileSync(this.meta,'utf8')):{enabled:true,upload:null};this.revision=randomUUID();}
 info(){return {enabled:this.config.enabled!==false,revision:this.revision,source:this.config.upload?'upload':this.custom?'configured':'builtin',name:this.config.upload?.name||(this.custom?basename(this.custom):'婚礼背景音乐'),duration:this.config.upload?.duration??(this.custom?null:this.builtinDuration),startSeconds:this.config.startSeconds??0,endSeconds:this.config.endSeconds??null};}
 publicInfo(){const {enabled,revision,startSeconds,endSeconds}=this.info();return {enabled,revision,startSeconds,endSeconds};}
 file(){const u=this.config.upload;if(u){if(!/^[a-f0-9-]{36}\.(mp3|wav|m4a|ogg|flac|aac|webm)$/.test(u.file))fail(500,'背景音乐配置无效');const file=resolve(this.dir,u.file);if(!existsSync(file))fail(404,'背景音乐文件不存在，请重新导入');return {file,type:types[extname(file)],custom:true};}return {file:this.custom||this.fallback,type:'audio/mpeg',custom:true};}
 commit(next){const temp=this.meta+'.'+randomUUID()+'.tmp';try{writeFileSync(temp,JSON.stringify(next),{flag:'wx'});renameSync(temp,this.meta);this.config=next;}finally{rmSync(temp,{force:true});}}
 validateStart(start,duration){if(typeof start!=='number'||!Number.isFinite(start)||start<0||start>=1800||(duration!=null&&start>=duration))fail(400,'起播秒数必须大于等于0且小于音频时长');return start;}
 validateRange(start,end,duration){
   this.validateStart(start,duration);
   if(end!==null&&(!Number.isFinite(end)||end<=start||end>(duration??1800)))
     fail(400,'结束秒数须大于起始秒数且不能超过音乐时长');
 }
 settings(b){
   const next={...this.config};
   if('enabled' in b){
     if(typeof b.enabled!=='boolean')fail(400,'音乐开关必须为布尔值');
     next.enabled=b.enabled;
   }
   if('startSeconds' in b||'endSeconds' in b){
     const current=this.info();
     const start='startSeconds' in b?b.startSeconds:current.startSeconds;
     const end='endSeconds' in b?b.endSeconds:current.endSeconds;
     this.validateRange(start,end,current.duration);
     next.startSeconds=start;
     next.endSeconds=end;
   }else if(!('enabled' in b))fail(400,'无有效声音设置');
   this.commit(next);
   return this.info();
 }
 toggle(enabled){return this.settings({enabled});}
 upload(name,duration,data,startSeconds=0,endSeconds=null){const ext=extname(name).toLowerCase();if(typeof name!=='string'||name!==basename(name)||/[\\/:\x00-\x1f]/.test(name)||name.length>200||!types[ext]||data.length>MAX_BGM||!validAudio(data,ext))fail(400,'不支持的音频格式或文件无效（最大16 MiB）');if(!Number.isFinite(duration)||duration<1||duration>1800)fail(400,'请先试听可解码的音频（1秒至30分钟）');this.validateRange(startSeconds,endSeconds,duration);const previous=this.config.upload;const file=randomUUID()+ext;writeFileSync(resolve(this.dir,file),data,{flag:'wx'});try{this.commit({...this.config,upload:{file,name,duration},startSeconds,endSeconds})}catch(e){rmSync(resolve(this.dir,file),{force:true});throw e}this.revision=randomUUID();if(previous)rmSync(resolve(this.dir,basename(previous.file)),{force:true});return this.info();}
 reset(){const previous=this.config.upload;this.commit({...this.config,upload:null,startSeconds:0,endSeconds:null});this.revision=randomUUID();if(previous)rmSync(resolve(this.dir,basename(previous.file)),{force:true});return this.info();}
}
