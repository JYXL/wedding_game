// Only the authenticated host loads audio; guests never receive its URL.
export function installMusic({api,notice,refresh,startGame,el,btn}){
  const $=id=>document.getElementById(id);
  const form=$('musicForm'),preview=$('previewAudio'),live=$('liveAudio');
  let previewObject='',liveObject='',confirmed=null,loadedKey='',loading=null,playback=null,starting=false,revision=0,previewRevision=0,failedKey='',failedAt=0,lastProgress=0;
  const platforms={local:'本地文件',netease:'网易云音乐',qq:'QQ 音乐 / 腾讯音乐',other:'历史资源'};
  let selected=null,localFile=null,uploadedSource='',searchRevision=0,saving=false;
  form.onsubmit=e=>e.preventDefault();
  const tell=(m,err=false)=>{$('musicNotice').textContent=m;$('musicNotice').className='message '+(err?'err':'ok')};
  function clearPreview(){previewRevision++;confirmed=null;preview.pause();preview.removeAttribute('src');preview.load();if(previewObject)URL.revokeObjectURL(previewObject);previewObject='';$('saveSong').disabled=true;$('confirmed').checked=false}
  function clearLive(){revision++;loadedKey='';loading=null;playback=null;live.pause();live.removeAttribute('src');live.load();if(liveObject)URL.revokeObjectURL(liveObject);liveObject=''}
  function read(){const platform=$('songPlatform').value;return {title:$('songTitle').value.trim(),artist:$('songArtist').value.trim(),platform,kind:platform==='local'?'local':'url',source:platform==='local'?'':selected?.source||''}}
  function syncPlatform(){const isLocal=$('songPlatform').value==='local';$('localSource').classList.toggle('hidden',!isLocal);$('onlineSource').classList.toggle('hidden',isLocal)}
  function invalidate(){searchRevision++;selected=null;$('searchResults').replaceChildren();clearPreview()}
  syncPlatform();
  function transferMessage(e){
    if(e.name==='TimeoutError'||e.name==='AbortError')return '音频传输超时，请检查网络后重试';
    if(e instanceof TypeError)return '无法连接服务器，请检查网络后重试';
    return e.message;
  }
  async function transfer(url,options={}){
    const r=await fetch(url,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(180000),...options});
    if(!r.ok){
      const data=await r.json().catch(()=>null);
      throw Error(data?.error||('音频传输失败（'+r.status+'），请重试'));
    }
    return r;
  }
  function localUrl(blob){
    const object=URL.createObjectURL(blob);
    return {url:object,object};
  }
  async function sourceUrl(info){
    if(!info.local)return {url:info.url,object:''};
    try{return localUrl(await (await transfer(info.url)).blob())}
    catch(e){throw Error(transferMessage(e))}
  }
  async function upload(file){
    const r=await transfer('/api/admin/music/upload?name='+encodeURIComponent(file.name),{
      method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file
    });
    const data=await r.json();
    if(!data.source)throw Error('服务器未返回音频文件，请重试');
    return data.source;
  }
  async function mediaReady(audio,url){audio.src=url;audio.loop=false;audio.preload='auto';await new Promise((resolve,reject)=>{let timer;const done=e=>{clearTimeout(timer);audio.removeEventListener('loadedmetadata',ok);audio.removeEventListener('error',bad);e?reject(e):resolve()};const ok=()=>done();const bad=()=>done(Error('音频无法解码或链接不可用'));audio.addEventListener('loadedmetadata',ok,{once:true});audio.addEventListener('error',bad,{once:true});timer=setTimeout(()=>done(Error('音频加载超时，请检查资源')),20000);audio.load()});if(!Number.isFinite(audio.duration)||audio.duration<1||audio.duration>1800)throw Error('需要1秒至30分钟的有限时长音频，不支持直播流')}
  async function resolveSource(song){return api('/api/admin/music/resolve','POST',{kind:song.kind,source:song.source})}
  async function loadLibrary(){const songs=await api('/api/admin/songs');$('songList').replaceChildren();for(const song of songs){const row=el('div','','question-editor');row.append(el('strong',song.title+' — '+song.artist),el('p',platforms[song.platform]+' · '+Math.round(song.durationMs/1000)+' 秒'));row.append(btn('试听此曲',async()=>{if(playback||starting)throw Error('正在进行游戏，不能试听');clearPreview();const rev=previewRevision;const info=await sourceUrl(await resolveSource(song));if(rev!==previewRevision){if(info.object)URL.revokeObjectURL(info.object);return}previewObject=info.object;await mediaReady(preview,info.url);if(rev!==previewRevision)return;tell('资源已加载，请点击试听播放器播放。');}),btn('删除曲目',async()=>{if(confirm('从曲库移除？已创建活动的曲目快照不会修改。')){await api('/api/admin/songs/'+song.id,'DELETE');await loadLibrary()}},'danger'));$('songList').append(row)}$('musicCount').textContent=`曲库已录入 ${songs.length} 首`;}
  for(const id of ['songTitle','songArtist'])$(id).addEventListener('input',invalidate);
  $('songPlatform').onchange=()=>{invalidate();localFile=null;uploadedSource='';$('songFile').value='';syncPlatform();tell('请选择或搜索歌曲')};
  $('searchSong').onclick=async()=>{try{if(playback||starting)throw Error('正在游戏，不能搜索歌曲');invalidate();const rev=searchRevision,song=read();if(song.platform==='local'||!song.title)throw Error('请输入歌曲名，演唱者可用于缩小搜索范围');tell('正在搜索…');const data=await api('/api/admin/music/search','POST',{platform:song.platform,title:song.title,artist:song.artist});if(rev!==searchRevision)return;for(const track of data.results){const row=el('div','','question-editor');row.append(el('strong',track.title+' — '+track.artist),el('p',track.available?'已配置授权音频，仍需试听确认':'无可播放的授权音频','muted'));const choose=btn('选择此曲',async()=>{clearPreview();selected=track;$('songTitle').value=track.title;$('songArtist').value=track.artist;for(const b of $('searchResults').querySelectorAll('button'))b.classList.remove('selected');choose.classList.add('selected');tell('已选择 '+track.title+'，请加载试听并确认。')});choose.disabled=!track.available;row.append(choose);$('searchResults').append(row)}tell(data.message||`找到 ${data.results.length} 首歌曲，请选择可播放的结果。`,!data.results.length||!data.results.some(x=>x.available));if(data.results.length&&!data.results.some(x=>x.available))tell('找到歌曲，但没有可播放的授权资源，请检查终端配置或改用本地文件。',true)}catch(e){tell(e.message,true)}};
  $('songFile').onchange=()=>{
    invalidate();localFile=null;uploadedSource='';
    const f=$('songFile').files[0];
    if(!f||$('songPlatform').value!=='local')return tell('请选择本地文件');
    if(!/\.(mp3|wav|m4a|aac|ogg|flac|webm)$/i.test(f.name)||!f.size||f.size>32*1024*1024)
      return tell('请选择支持的非空音频文件，最大 32 MiB',true);
    localFile=f;
    tell('已选择 '+f.name+'，可直接试听，点击「录入歌曲」后上传。');
  };
  $('previewSong').onclick=async()=>{
    if(playback||starting)return tell('正在游戏，不能试听',true);
    clearPreview();
    const rev=previewRevision,song=read(),file=song.kind==='local'?localFile:null;
    try{
      if(!song.title||!song.artist||!(file||song.source))
        throw Error(song.kind==='local'?'请填写歌曲名、演唱者并选择本地文件':'请先搜索并选择可播放的歌曲');
      // Preview the original file, even offline. Only saved songs need a server resource.
      const info=file?localUrl(file):await sourceUrl(await resolveSource(song));
      if(rev!==previewRevision){if(info.object)URL.revokeObjectURL(info.object);return}
      previewObject=info.object;
      await mediaReady(preview,info.url);
      if(rev!==previewRevision)return;
      confirmed={song,file,durationMs:Math.ceil(preview.duration*1000),played:false};
      tell('已加载，请点击播放器试听，核对歌曲和完整时长。');
    }catch(e){if(rev===previewRevision)tell(transferMessage(e),true)}
  };
  function syncSave(){
    $('saveSong').disabled=saving||!confirmed?.played||!$('confirmed').checked;
  }
  preview.addEventListener('playing',()=>{if(confirmed){confirmed.played=true;syncSave()}});
  preview.addEventListener('error',()=>{confirmed=null;syncSave();tell('试听失败，请检查音频格式或资源链接',true)});
  $('confirmed').onchange=syncSave;
  $('saveSong').onclick=async()=>{
    if(saving)return;
    const item=confirmed,rev=previewRevision;
    if(!item?.played||!$('confirmed').checked||JSON.stringify(read())!==JSON.stringify(item.song))
      return tell('请重新试听并确认当前资源',true);
    saving=true;syncSave();
    try{
      const song={...item.song};
      if(item.file){
        if(!uploadedSource){
          tell('正在上传 '+item.file.name+'，请稍候…');
          const source=await upload(item.file);
          if(rev!==previewRevision||confirmed!==item)return;
          uploadedSource=source;
        }
        song.source=uploadedSource;
      }
      await api('/api/admin/songs','POST',{...song,durationMs:item.durationMs,confirmed:true});
      if(rev===previewRevision){
        invalidate();localFile=null;uploadedSource='';form.reset();syncPlatform();tell('歌曲已录入曲库');
      }
      await loadLibrary();
    }catch(e){if(rev===previewRevision)tell(transferMessage(e),true)}
    finally{saving=false;syncSave()}
  };
  $('createMusic').onclick=async()=>{
    if(!$('songCount').reportValidity())return;
    try{await startGame({mode:'music',songCount:+$('songCount').value})}
    catch(e){tell(e.message,true);$('musicNotice').scrollIntoView({block:'center'})}
  };
  async function prepare(s){const key=s.id+'/'+s.round.id;if(key===loadedKey)return;if(key===failedKey&&Date.now()-failedAt<10000)return;if(loading?.key===key)return loading.promise;clearLive();const rev=revision;const promise=(async()=>{try{$('musicStatus').textContent='正在预加载歌曲…';const data=await api(`/api/activity/${s.id}/music`);const info=await sourceUrl(data);if(rev!==revision){if(info.object)URL.revokeObjectURL(info.object);return}liveObject=info.object;await mediaReady(live,info.url);if(rev!==revision)return;if(Math.abs(live.duration*1000-s.round.music.durationMs)>1500)throw Error('当前资源时长与曲库记录不一致，请重新试听录入');loadedKey=key;$('musicStatus').textContent='歌曲已就绪，点击开始后从头播放一次。'}catch(e){if(rev===revision){failedKey=key;failedAt=Date.now();$('musicStatus').textContent='音频未就绪（10秒后重试）：'+e.message}}finally{if(rev===revision)loading=null}})();loading={key,promise};return promise}
  async function end(reason){const p=playback;if(!p)return;playback=null;live.pause();try{await api(`/api/activity/${p.aid}/control/music-ended`,'POST',{roundId:p.rid});$('musicStatus').textContent=reason;await refresh()}catch(e){notice('播放结束通知失败：'+e.message+'；请主持人手动结束本轮。',true)}}
  live.addEventListener('ended',()=>end('歌曲播放完毕'));
  live.addEventListener('error',()=>{if(playback)end('播放异常，已结束本轮')});
  live.addEventListener('playing',()=>{$('musicStatus').textContent='正在播放（不循环）'});
  live.addEventListener('waiting',()=>{if(playback)$('musicStatus').textContent='正在缓冲；若长时间无法恢复，请结束本轮。'});
  // Native controls are not exposed for the live player, to prevent seeking/replay.
  async function start(s){if(starting||playback)throw Error('当前歌曲正在启动或播放');if(loadedKey!==s.id+'/'+s.round.id)throw Error('歌曲尚未就绪，请等待预加载或检查资源');starting=true;clearPreview();try{live.currentTime=0;await live.play();await api(`/api/activity/${s.id}/control/start`,'POST',{roundId:s.round.id,durationMs:Math.ceil(live.duration*1000)});playback={aid:s.id,rid:s.round.id};lastProgress=0;if(live.ended)await end('歌曲播放完毕');else if(live.error)await end('播放异常，已结束本轮');}catch(e){live.pause();throw e}finally{starting=false}}
  function update(s){const music=s.mode==='music';$('musicLive').classList.toggle('hidden',!music);if(starting)return;if(!music||!s.round||!['WAITING','ACTIVE'].includes(s.phase)){if(loadedKey||loading||playback)clearLive();$('musicProgress').textContent='';if(music)$('musicStatus').textContent=s.phase==='REVEALED'?'本轮已结束，音乐已停止。':'等待主持人加载歌曲';return}if(s.phase==='WAITING'){prepare(s);return}if(playback?.aid===s.id&&playback.rid===s.round.id){$('musicProgress').textContent=`已播放 ${Math.floor(live.currentTime)} / ${Math.ceil(live.duration)} 秒`;if(Date.now()-lastProgress>=3000){lastProgress=Date.now();const p=playback;api(`/api/activity/${p.aid}/control/music-progress`,'POST',{roundId:p.rid,positionMs:Math.round(live.currentTime*1000)}).catch(e=>{if(playback===p)$('musicStatus').textContent='播放同步异常：'+e.message})}return}if(loadedKey||loading)clearLive();$('musicStatus').textContent='本轮已经开始，不会自动重播。若主持端已刷新或关闭，请手动结束。';}
  function reset(){if(playback||starting)throw Error('请先结束当前歌曲再切换活动');clearPreview();clearLive()}
  return {loadLibrary,update,start,reset,stop(){if(playback){playback=null;live.pause()}},};
}
