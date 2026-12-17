// Voice and cash assets are bundled; BGM can be a host-configured local clip.
export const MONEY_CUES = ['READY','3','2','1','GO'];
const files={GO:'go',READY:'ready','3':'three','2':'two','1':'one',cash:'cash',bgm:'money-bgm'};
export function moneyCue(start,now){const left=start-now;return left<=0?'':left>3000?'READY':String(Math.ceil(left/1000))}
export function createMoneyClock(clock=()=>performance.now()){
  let snapshot=null,anchor=0,base=0;
  return {update(s){if(s?.mode!=='money'||!s.round){snapshot=null;return}const at=clock();const same=snapshot?.round.id===s.round.id;const estimated=same?base+Math.max(0,at-anchor):s.now;anchor=at;base=Math.max(s.now,estimated);snapshot=s;},read(){if(!snapshot)return null;const {phase,round}=snapshot,now=base+Math.max(0,clock()-anchor);return {phase,id:round.id,cue:phase==='COUNTDOWN'?moneyCue(round.start,now):'',remaining:phase==='ACTIVE'?Math.max(0,round.deadline-now):0,now,start:round.start}}};
}
// Scan once after decoding. A quiet passage inside the track must stay intact.
// Ignore a tail only if every channel stays below -60 dB for at least 250 ms.
export function audibleEnd(buffer){
  const {duration,length,sampleRate,numberOfChannels}=buffer;
  let last=-1;
  for(let channel=0;channel<numberOfChannels;channel++){
    const samples=buffer.getChannelData(channel);
    let i=length-1;
    while(i>last&&Math.abs(samples[i])<.001)i--;
    last=i;
    if(length-1-last<sampleRate*.25)return duration;
  }
  return last<0?duration:(last+1)/sampleRate;
}

// Web Audio loop points are absolute positions in the original decoded buffer.
// Never silently fall back to the excluded intro if a stale start is invalid.
export function backgroundLoop(duration,start,elapsed=0){
  if(!Number.isFinite(duration)||!Number.isFinite(start)||start<0||start>=duration)return null;
  const length=duration-start;
  return {loopStart:start,loopEnd:duration,offset:start+Math.max(0,Number.isFinite(elapsed)?elapsed:0)%length};
}
export function startBackgroundSource(source,segment){
  source.loop=true;
  source.loopStart=segment.loopStart;
  source.loopEnd=segment.loopEnd;
  source.start(0,segment.offset);
}
export function createSound(keys,volume=1){
  let ctx=null,loading=null,buffers={},bgm=null,version='',generation=0,backgroundStart=0,backgroundEnd=null,autoEnd=0;const sources=new Set();
  function prepare(){
    if(loading)return loading;
    try{
      const C=globalThis.AudioContext||globalThis.webkitAudioContext;
      if(!C)throw Error('Web Audio unsupported');
      if(!ctx)ctx=new C();
      const g=generation;
      loading=Promise.all(keys.filter(k=>!buffers[k]).map(async k=>{
        const url='/audio/'+files[k]+(k==='GO'?'.wav':'.mp3')+(k==='bgm'?'?v='+encodeURIComponent(version):'');
        const r=await fetch(url);
        if(!r.ok)throw Error('audio asset unavailable');
        const decoded=await ctx.decodeAudioData(await r.arrayBuffer());
        if(g!==generation)return;
        if(k==='bgm')autoEnd=audibleEnd(decoded);
        buffers[k]=decoded;
      })).then(()=>g===generation).catch(()=>{if(g===generation)loading=null;return false});
      return loading;
    }catch{return Promise.resolve(false)}
  }
  async function unlock(){const ready=prepare();try{if(ctx?.state!=='running')await ctx?.resume();return await ready&&ctx?.state==='running'}catch{return false}}
  function play(k,loop=false,offset=0){
    if(ctx?.state!=='running'||!buffers[k])return null;
    const buffer=buffers[k];
    // Explicit endpoints override silence trimming. The decoded file may be
    // a few frames shorter than the duration reported by the media element.
    const fallback=k==='bgm'&&autoEnd>backgroundStart?autoEnd:buffer.duration;
    const end=backgroundEnd===null?fallback:Math.min(backgroundEnd,buffer.duration);
    const segment=loop?backgroundLoop(end,backgroundStart,offset):null;
    if(loop&&!segment)return null;
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buffer;
    gain.gain.value=volume*(k==='bgm'?.65:k==='cash'?.72:1);
    source.connect(gain);gain.connect(ctx.destination);
    sources.add(source);
    source.onended=()=>{sources.delete(source);if(bgm===source)bgm=null;source.disconnect();gain.disconnect()};
    if(loop)startBackgroundSource(source,segment);
    else source.start(0,0);
    return source;
  }
  function stopBackground(){const source=bgm;bgm=null;if(source){try{source.stop()}catch{}}}
  function stop(){for(const source of sources){try{source.stop()}catch{}}sources.clear();bgm=null}
  function setBackgroundVersion(v){if(version===v)return;version=v;generation++;stopBackground();delete buffers.bgm;loading=null;if(ctx)void prepare()}
  return {
    prepare,unlock,play,stop,stopBackground,setBackgroundVersion,
    setBackgroundStart(v){
      const next=Number.isFinite(v)&&v>=0?v:0;
      if(backgroundStart!==next){backgroundStart=next;stopBackground()}
    },
    setBackgroundEnd(v){
      const next=Number.isFinite(v)?v:null;
      if(backgroundEnd!==next){backgroundEnd=next;stopBackground()}
    },
    background(offset=0){if(!bgm)bgm=play('bgm',true,offset)},
    get ready(){return ctx?.state==='running'&&keys.every(k=>buffers[k])}
  };
}
// The server owns phase transitions. The local clock only interpolates visual/audio timing.
export function installMoneyPresentation({screen=false,hint=null,clock=createMoneyClock(),sound=screen?createSound([...MONEY_CUES,'bgm']):null,documentRef=globalThis.document,autoTick=true}={}){
  let enabled=true,unlocked=false,attempt=0,played='',lastRound='',lastPhase='',goRound='',isMoney=false,autoAttempted=false;
  function label(){hint?.classList.toggle('hidden',!isMoney||!enabled||unlocked)}
  async function tryUnlock(){const n=++attempt;try{const ok=await sound.unlock();if(n!==attempt||!enabled||!isMoney)return;unlocked=!!ok;label();if(unlocked)tick()}catch{if(n===attempt){unlocked=false;label()}}}
  function tick(){const t=clock.read();if(!t){sound?.stop();return}const node=documentRef?.querySelector('[data-money-countdown]');if(node&&t.phase==='COUNTDOWN')node.textContent=t.cue||'GO!';const timer=documentRef?.querySelector('[data-money-clock]');if(timer&&t.phase==='ACTIVE'){
      const label=Math.ceil(t.remaining/1000)+' 秒';
      if(timer.textContent!==label)timer.textContent=label;
    }
    if(!screen||!enabled||!unlocked||documentRef?.hidden)return;
    const same=t.id===lastRound,fromCountdown=same&&lastPhase==='COUNTDOWN';
    const active=t.phase==='ACTIVE'&&t.remaining>0;
    if(!same||t.phase!==lastPhase){
      // The local clock can hit zero before the ACTIVE poll. Let GO finish.
      if(!(fromCountdown&&active&&goRound===t.id))sound.stop();
      lastRound=t.id;lastPhase=t.phase;played='';
    }
    if(t.phase==='COUNTDOWN'&&t.cue){
      if(played!==t.cue){sound.stop();if(sound.play(t.cue))played=t.cue}
      return;
    }
    if(t.phase!=='COUNTDOWN'&&!active){sound.stop();return}
    // Don't replay the cue on a mid-round refresh or after a suspended tab.
    if(goRound!==t.id&&t.now>=t.start&&t.now-t.start<1200&&(fromCountdown||t.phase==='COUNTDOWN')){
      sound.stop();
      if(sound.play('GO'))goRound=t.id;
    }
    if(active)sound.background(0);
  }
  function gesture(){if(screen&&isMoney&&enabled&&!unlocked)void tryUnlock()}
  function update(s){clock.update(s);isMoney=s.mode==='money';if(screen&&isMoney){const next=s.moneyAudio?.enabled!==false;if(enabled!==next){enabled=next;++attempt;if(!enabled){sound.stop();played='';autoAttempted=false;}}if(s.moneyAudio?.revision)sound.setBackgroundVersion?.(s.moneyAudio.revision);sound.setBackgroundStart?.(s.moneyAudio?.startSeconds??0);sound.setBackgroundEnd?.(s.moneyAudio?.endSeconds??null);if(enabled&&!unlocked&&!autoAttempted){autoAttempted=true;void tryUnlock()}}else if(screen){++attempt;autoAttempted=false;sound.stop();lastRound='';lastPhase='';played=''}label();tick()}
  const timer=autoTick?setInterval(tick,50):null;
  function hidden(){if(documentRef?.hidden)sound?.stop();else tick()}
  if(autoTick){documentRef?.addEventListener('visibilitychange',hidden);globalThis.addEventListener?.('pagehide',()=>sound?.stop())}
  if(screen){documentRef?.addEventListener?.('click',gesture,true);documentRef?.addEventListener?.('keydown',gesture,true)}
  return {update,tick,destroy(){++attempt;enabled=false;if(timer!==null)clearInterval(timer);sound?.stop();documentRef?.removeEventListener?.('visibilitychange',hidden);documentRef?.removeEventListener?.('click',gesture,true);documentRef?.removeEventListener?.('keydown',gesture,true)}};
}
