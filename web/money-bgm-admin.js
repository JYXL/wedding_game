// Use a timer near the boundary since HTML media timeupdate can be 250 ms apart.
// The live screen uses sample-accurate Web Audio loop points instead.
export function installPreviewLoop(preview,getStart,onError=()=>{},getEnd=()=>null){
  preview.loop=false;
  let autoEnd=Infinity,timer;
  function range(){
    const start=Number(getStart()),end=getEnd()??(autoEnd>start?Math.min(autoEnd,preview.duration):preview.duration);
    if(!Number.isFinite(start)||start<0||!Number.isFinite(preview.duration)||
       !Number.isFinite(end)||start>=end||end>preview.duration)return null;
    return {start,end};
  }
  function seek(){
    const segment=range();
    if(!segment)return false;
    preview.currentTime=segment.start;
    return true;
  }
  function cancel(){clearTimeout(timer)}
  function check(){
    cancel();
    const segment=range();
    if(!segment||preview.paused||preview.seeking||preview.ended)return;
    if(preview.currentTime<segment.start-.01||preview.currentTime>=segment.end){
      preview.currentTime=segment.start;
      return;
    }
    if(segment.end<preview.duration&&preview.playbackRate>0){
      const delay=(segment.end-preview.currentTime)*1000/preview.playbackRate;
      timer=setTimeout(check,Math.max(10,delay));
    }
  }
  function clamp(){
    const segment=range();
    if(segment&&(preview.currentTime<segment.start-.01||preview.currentTime>=segment.end))seek();
  }
  preview.addEventListener('play',clamp);
  preview.addEventListener('seeking',clamp);
  for(const event of ['playing','timeupdate','seeked','ratechange'])preview.addEventListener(event,check);
  for(const event of ['pause','emptied'])preview.addEventListener(event,cancel);
  preview.addEventListener('ended',()=>{
    cancel();
    if(!seek())return;
    try{Promise.resolve(preview.play()).catch(onError)}catch(e){onError(e)}
  });
  return {seek,setEnd(seconds){autoEnd=seconds;check()}};
}

export function installMoneyBgmAdmin({api,documentRef=document}){
  const $=id=>documentRef.getElementById(id);
  const panel=$('moneyBgmAdmin'),file=$('moneyBgmFile'),preview=$('moneyBgmPreview');
  const status=$('moneyBgmNotice'),toggle=$('moneyBgmLiveToggle'),save=$('moneyBgmSave');
  const start=$('moneyBgmStart'),end=$('moneyBgmEnd'),saveRange=$('moneyBgmStartSave');
  const listen=$('moneyBgmListen'),summary=$('moneyBgmRange');
  let config=null,blob=null,selected=null,busy=false;
  const startValue=()=>start.valueAsNumber;
  const endValue=()=>end.validity.badInput?NaN:end.value===''?null:end.valueAsNumber;
  const {seek,setEnd}=installPreviewLoop(preview,startValue,
    ()=>message('循环试听失败，请重新点击播放。',true),endValue);

  function message(text,error=false){
    status.textContent=text;status.className='message '+(error?'err':'ok');
  }
  function render(c,refreshRange=true){
    config=c;
    toggle.textContent=c.enabled?'数钞票游戏声音：开启（点击关闭）':'数钞票游戏声音：关闭（点击开启）';
    toggle.setAttribute('aria-pressed',String(c.enabled));
    const until=c.endSeconds==null?'自动结束':c.endSeconds+' 秒';
    $('moneyBgmCurrent').textContent='当前音乐：'+c.name+' · '+c.startSeconds+' 秒至'+until+
      (c.duration?' / 总时长 '+c.duration.toFixed(1)+' 秒':'');
    if(refreshRange){start.value=c.startSeconds;end.value=c.endSeconds??''}
  }
  function rangeError(){
    const from=startValue(),to=endValue();
    const duration=Number.isFinite(preview.duration)?preview.duration:config?.duration??1800;
    if(!Number.isFinite(from)||from<0||from>=duration)return '起始秒数须大于等于 0 且小于音乐时长';
    if(to!==null&&(!Number.isFinite(to)||to<=from||to>duration))
      return '结束秒数须大于起始秒数且不能超过音乐时长';
    return '';
  }
  function controls(){
    const error=rangeError(),to=endValue();
    summary.className=error?'err':'muted';
    summary.textContent=error||(to===null?'自动跳过片尾静音，回到第 '+startValue()+' 秒':
      '每 '+Number((to-startValue()).toFixed(3))+' 秒循环一次');
    toggle.disabled=busy||!config;
    save.disabled=busy||!selected||!Number.isFinite(preview.duration)||preview.duration<1||preview.duration>1800||!!error;
    saveRange.disabled=busy||!!selected||!config||!!error;
    file.disabled=start.disabled=end.disabled=$('moneyBgmReset').disabled=busy;
    listen.disabled=busy||!config||!!error;
  }
  function clear(){
    preview.pause();setEnd(Infinity);preview.removeAttribute('src');preview.load();
    if(blob)URL.revokeObjectURL(blob);
    blob=null;selected=null;file.value='';controls();
  }
  async function run(fn){
    if(busy)return;
    busy=true;controls();
    try{await fn()}catch(e){message(e.message,true)}finally{busy=false;controls()}
  }
  async function load(){
    panel.classList.remove('hidden');
    await run(async()=>render(await api('/api/admin/money-bgm')));
  }
  toggle.onclick=()=>run(async()=>{
    try{
      render(await api('/api/admin/money-bgm','POST',{enabled:!config.enabled}),false);
      $('moneySoundNotice').textContent=config.enabled?'游戏声音已开启':'游戏声音已关闭';
    }catch(e){$('moneySoundNotice').textContent=e.message;throw e}
  });
  file.onchange=()=>{
    const chosen=file.files[0];clear();
    if(config)render(config);
    controls();
    if(!chosen)return;
    if(!/\.(mp3|wav|m4a|ogg|flac|aac|webm)$/i.test(chosen.name)||chosen.size>16*1024*1024||!chosen.size)
      return message('请选择支持的音频文件，最大16 MiB',true);
    selected=chosen;start.value='0';end.value='';
    loadPreview(chosen);message('已选择：'+chosen.name+'，请设置循环区间并试听。');controls();
  };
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
    blob=URL.createObjectURL(file);preview.src=blob;preview.load();
    void inspectTail(file,blob);
  }
  start.oninput=end.oninput=()=>{
    controls();message('');
    if(preview.src&&!seek())preview.pause();
  };
  preview.onloadedmetadata=()=>{
    seek();controls();
    if(selected)message('已加载：'+selected.name+' · '+preview.duration.toFixed(1)+' 秒，请试听后保存。');
  };
  preview.onerror=()=>{save.disabled=true;message('音频无法加载，请检查文件格式或使用 MP3。',true)};
  save.onclick=()=>run(async()=>{
    if(!selected||rangeError())return;
    const params=new URLSearchParams({name:selected.name,duration:String(preview.duration),startSeconds:start.value});
    if(endValue()!==null)params.set('endSeconds',end.value);
    const r=await fetch('/api/admin/money-bgm/upload?'+params,{
      method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream'},body:selected
    });
    const data=await r.json();
    if(!r.ok)throw Error(data.error||'导入失败');
    render(data);clear();message('背景音乐及循环区间保存成功。');
  });
  saveRange.onclick=()=>run(async()=>{
    render(await api('/api/admin/money-bgm','POST',{startSeconds:startValue(),endSeconds:endValue()}));
    message('循环区间已保存');
  });
  listen.onclick=()=>run(async()=>{
    if(selected){seek();await preview.play();return}
    clear();
    const response=await fetch('/audio/money-bgm.mp3?v='+encodeURIComponent(config.revision),{credentials:'same-origin'});
    if(!response.ok)throw Error('背景音乐加载失败，请重新登录或检查音频文件');
    loadPreview(await response.blob());
    await preview.play();message('正在试听当前背景音乐。');
  });
  $('moneyBgmReset').onclick=()=>run(async()=>{
    render(await api('/api/admin/money-bgm','DELETE'));clear();message('已恢复启动配置或默认婚礼音乐。');
  });
  return {load,update(s){
    if(!busy&&config&&s.moneyAudio&&config.enabled!==s.moneyAudio.enabled)
      render({...config,enabled:s.moneyAudio.enabled},false);
  }};
}
