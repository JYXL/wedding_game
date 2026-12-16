// Native HTML audio loops from zero by default. Restart explicitly at the selected
// position so the preview has exactly the same loop interval as the game.
export function installPreviewLoop(preview,getStart,onError=()=>{}){
  preview.loop=false;
  let end=Infinity;
  function setEnd(seconds){end=seconds}
  preview.addEventListener('timeupdate',()=>{
    if(preview.paused||preview.seeking||preview.currentTime<end)return;
    const start=startPosition();
    if(start!==null&&start<end)preview.currentTime=start;
  });
  function startPosition(){const n=Number(getStart());return Number.isFinite(n)&&n>=0&&Number.isFinite(preview.duration)&&n<preview.duration?n:null;}
  function seek(){const n=startPosition();if(n!==null)preview.currentTime=n;return n!==null;}
  function clamp(){const n=startPosition();if(n!==null&&preview.currentTime<n-0.01)preview.currentTime=n;}
  preview.addEventListener('play',clamp);
  preview.addEventListener('seeking',clamp);
  preview.addEventListener('ended',()=>{
    if(!seek())return;
    try{Promise.resolve(preview.play()).catch(onError)}catch(e){onError(e)}
  });
  return {seek,setEnd};
}
export function installMoneyBgmAdmin({api,getAuth,documentRef=document}){
 const $=id=>documentRef.getElementById(id),panel=$('moneyBgmAdmin'),file=$('moneyBgmFile'),preview=$('moneyBgmPreview'),status=$('moneyBgmNotice'),toggle=$('moneyBgmLiveToggle'),save=$('moneyBgmSave'),start=$('moneyBgmStart'),saveStart=$('moneyBgmStartSave');let config=null,blob=null,selected=null,busy=false;
 function message(text,error=false){status.textContent=text;status.className='message '+(error?'err':'ok')}
 function render(c,refreshStart=true){config=c;toggle.textContent=c.enabled?'数钞票游戏声音：开启（点击关闭）':'数钞票游戏声音：关闭（点击开启）';toggle.setAttribute('aria-pressed',String(c.enabled));$('moneyBgmCurrent').textContent='当前音乐：'+c.name+' · 从 '+c.startSeconds+' 秒开始'+(c.duration?' / 总时长 '+c.duration.toFixed(1)+' 秒':'');if(refreshStart)start.value=String(c.startSeconds);}
 function validStart(duration){const n=Number(start.value);return start.value.trim()!==''&&Number.isFinite(n)&&n>=0&&n<1800&&(!Number.isFinite(duration)||n<duration)}
 function controls(){toggle.disabled=busy||!config;save.disabled=busy||!selected||!Number.isFinite(preview.duration)||preview.duration<1||preview.duration>1800||!validStart(preview.duration);saveStart.disabled=busy||!!selected||!config||!validStart(config.duration);file.disabled=busy;start.disabled=busy;$('moneyBgmReset').disabled=busy;$('moneyBgmListen').disabled=busy||!config}
 function clear(){setEnd(Infinity);preview.pause();preview.removeAttribute('src');preview.load();if(blob)URL.revokeObjectURL(blob);blob=null;selected=null;file.value='';controls()}
 async function run(fn){if(busy)return;busy=true;controls();try{await fn()}catch(e){message(e.message,true)}finally{busy=false;controls()}}
 async function load(){panel.classList.remove('hidden');await run(async()=>render(await api('/api/admin/money-bgm')))}
 toggle.onclick=()=>run(async()=>{try{render(await api('/api/admin/money-bgm','POST',{enabled:!config.enabled}),false);$('moneySoundNotice').textContent=config.enabled?'游戏声音已开启':'游戏声音已关闭'}catch(e){$('moneySoundNotice').textContent=e.message;throw e}});
 file.onchange=()=>{const chosen=file.files[0];clear();if(!chosen){start.value=String(config?.startSeconds??0);return}if(!/\.(mp3|wav|m4a|ogg|flac|aac|webm)$/i.test(chosen.name)||chosen.size>16*1024*1024||!chosen.size)return message('请选择支持的音频文件，最大16 MiB',true);selected=chosen;start.value='0';loadPreview(chosen);message('已选择：'+chosen.name+'，请设置起播位置并试听。');controls()};
 const {seek,setEnd}=installPreviewLoop(preview,()=>start.value.trim()===''?NaN:Number(start.value),()=>message('循环试听失败，请重新点击播放。',true));
 async function inspectTail(file,url){
   try{
     const {audibleEnd}=await import('./money-audio.js');
     const ctx=new OfflineAudioContext(1,1,16000);
     const decoded=await ctx.decodeAudioData(await file.arrayBuffer());
     if(url===blob)setEnd(audibleEnd(decoded));
   }catch{
     // Keep native end-of-track looping if this browser can only decode via <audio>.
   }
 }
 function loadPreview(file){
   blob=URL.createObjectURL(file);
   preview.src=blob;preview.load();
   void inspectTail(file,blob);
 }
 start.oninput=()=>{controls();if(preview.src)seek()};
 preview.onloadedmetadata=()=>{seek();controls();if(selected)message('已加载：'+selected.name+' · '+preview.duration.toFixed(1)+' 秒，请试听后保存。')};
 preview.onerror=()=>{save.disabled=true;message('音频无法加载，请检查文件格式或使用 MP3。',true)};
 save.onclick=()=>run(async()=>{if(!selected||!validStart(preview.duration))return;const r=await fetch('/api/admin/money-bgm/upload?'+new URLSearchParams({name:selected.name,duration:String(preview.duration),startSeconds:start.value}),{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream'},body:selected});const data=await r.json();if(!r.ok)throw Error(data.error||'导入失败');render(data);clear();message('背景音乐及起播位置保存成功。')});
 saveStart.onclick=()=>run(async()=>{render(await api('/api/admin/money-bgm','POST',{startSeconds:Number(start.value)}));message('起播位置已保存')});
 $('moneyBgmListen').onclick=()=>run(async()=>{const desired=start.value;clear();start.value=desired;
   const response=await fetch('/audio/money-bgm.mp3?v='+encodeURIComponent(config.revision),{credentials:'same-origin'});
   if(!response.ok)throw Error('背景音乐加载失败，请重新登录或检查音频文件');
   loadPreview(await response.blob());
   await preview.play();message('正在试听当前背景音乐。')});
 $('moneyBgmReset').onclick=()=>run(async()=>{render(await api('/api/admin/money-bgm','DELETE'));clear();message('已恢复启动配置或默认婚礼音乐。')});
 return {load,update(s){if(!busy&&config&&s.moneyAudio&&config.enabled!==s.moneyAudio.enabled)render({...config,enabled:s.moneyAudio.enabled},false)}};
}
