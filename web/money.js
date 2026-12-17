import {moneyCue,createSound} from './money-audio.js';
const element=(tag,text='',cls='')=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
const amount=(n,s)=>`${(n*s.rules.denomination).toLocaleString()} 喜币`;
function stack(score,max){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 100 108');svg.setAttribute('class','money-stack');svg.setAttribute('aria-hidden','true');const levels=Math.max(1,Math.ceil(score/max*12));for(let j=0;j<levels;j++){const y=88-j*6;const rect=document.createElementNS(svg.namespaceURI,'rect');for(const [k,v] of Object.entries({x:10,y,width:80,height:14,rx:2,fill:j%2?'#a64956':'#813047',stroke:'#e8c278','stroke-width':1.2}))rect.setAttribute(k,String(v));svg.append(rect);const band=document.createElementNS(svg.namespaceURI,'rect');for(const [k,v] of Object.entries({x:44,y,width:12,height:14,fill:'#e8c278'}))band.setAttribute(k,String(v));svg.append(band)}return svg;}
export function moneyPanel(panel,s,player=false){
  const r=s.round;if(!r)return;
  if(s.phase==='COUNTDOWN'){const cue=element('div',moneyCue(r.start,s.now)||'GO!','money-countdown');cue.dataset.moneyCountdown='';panel.append(cue,element('p','准备好，听到开始后快速上滑！','muted'));return;}
  if(s.phase==='ACTIVE'){
    if(!player)panel.append(element('h2','财源滚滚 · 快速向上滑动钞票'));
    const timer=element('div',`${Math.max(0,Math.ceil((r.deadline-s.now)/1000))} 秒`,'money-clock');timer.dataset.moneyClock='';panel.append(timer);
    if(!player){const list=element('div','','money-leaders');const max=r.leaderboard[0]?.score||1;for(const w of r.leaderboard){const row=element('div','','money-leader');row.append(element('span',`${w.rank}. ${w.nickname}`),stack(w.score,max),element('span',amount(w.score,s)));list.append(row)}if(!r.leaderboard.length)list.append(element('p','等待第一张钞票…','muted'));panel.append(list)}
  }else if(s.phase==='REVEALED'||s.phase==='FINISHED'){
    panel.append(element('h2','数钞票成绩揭晓'));
    const podium=element('div','','podium');for(const w of r.winners||[]){const item=element('div','','podium-item');item.append(element('div',['🥇','🥈','🥉'][w.rank-1]+' 第 '+w.rank+' 名','tag'),element('div',w.nickname,'winner'),element('p',amount(w.score,s)),element('p','婚礼礼品'));podium.append(item)}panel.append(podium);if(!r.winners?.length)panel.append(element('p','本轮无人中奖'));
    if(player)panel.append(element('p',`我的成绩：${amount(r.myScore||0,s)} · ${r.myPosition?'第 '+r.myPosition+' 名':'未上榜'}`));
  }else panel.append(element('h2','准备数钞票！'),element('p','向上滑动，每张 '+s.rules.denomination+' 喜币 · 前三名获婚礼礼品'));
}
// Keep the next bill in place so fast swipes never have to wait for an animation.
function bindSwipe(pad, note, start, commit){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const landscape=matchMedia('(orientation: landscape)');
  let gesture=null,frame=0,animation=null;
  const translate=lift=>'translate3d(0,-'+lift+'%,0)';

  function reset(){
    cancelAnimationFrame(frame);
    frame=0;
    gesture=null;
    animation?.cancel();
    animation=null;
    note.style.transform='';
  }
  function finish(e){
    if(!gesture||gesture.id!==e.pointerId)return;
    const dy=gesture.y-e.clientY,dx=Math.abs(gesture.x-e.clientX);
    const from=note.style.transform||translate(0);
    reset();
    const counted=e.type==='pointerup'&&dy>=25&&dx<=Math.max(80,dy*1.5)&&commit();
    if(reduced.matches||!note.animate)return;
    animation=note.animate([
      {transform:from,opacity:1},
      {transform:counted?translate(16):translate(0),opacity:counted?0:1}
    ],{duration:counted?160:110,easing:'ease-out'});
  }
  pad.addEventListener('pointerdown',e=>{
    if(gesture||!e.isPrimary||e.button!==0||!start())return;
    e.preventDefault();
    reset();
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,lift:0};
    pad.setPointerCapture(e.pointerId);
  });
  pad.addEventListener('pointermove',e=>{
    if(!gesture||gesture.id!==e.pointerId||reduced.matches)return;
    gesture.lift=Math.min(12,Math.max(0,gesture.y-e.clientY)/6);
    if(!frame)frame=requestAnimationFrame(()=>{
      frame=0;
      note.style.transform=translate(gesture.lift);
    });
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])pad.addEventListener(type,finish);
  // Coordinates from before a rotation must never count as a swipe.
  landscape.addEventListener('change',reset);
  return ()=>{
    landscape.removeEventListener('change',reset);
    reset();
  };
}
export function installMoney({box,send,requestId,feedback}){
  const cash=createSound(['cash']);
  let current=null,queue=0,inflight=null,busy=false,view=null,score=0,expires=0,epoch=0,soundEnabled=true;
  function clear(){cash.stop();epoch++;current=null;queue=0;inflight=null;view?.dispose();view=null;score=0;box.replaceChildren()}
  function paint(){
    if(!view)return;
    const {state,rank,status}=view;
    const position=state.round.myPosition;
    const total=amount(score,state);
    const sync='已确认 '+score+' 张'+(queue||inflight?' · 正在同步…':'');
    const place=position?'当前第 '+position+' 名':'努力冲榜！';
    if(view.score.textContent!==total)view.score.textContent=total;
    if(status.textContent!==sync)status.textContent=sync;
    if(rank.textContent!==place)rank.textContent=place;
  }
  function active(){return current&&performance.now()<expires}
  function make(s){
    const wrap=element('div','','money-play');
    const scoreNode=element('div','','money-score'),rank=element('p','','muted'),status=element('p','','muted money-status');
    const pad=element('div','','money-pad');
    pad.setAttribute('aria-label','手指向上滑动钞票');
    const note=element('div','','money-note');
    note.append(element('span','YU & LAO'),element('strong',String(s.rules.denomination)),element('span','婚礼喜币 · 非货币'));
    const next=note.cloneNode(true);
    next.className='money-next';
    next.setAttribute('aria-hidden','true');
    pad.append(next,note,element('div','↑ 快速向上滑动 ↑','money-arrow'));
    wrap.append(scoreNode,rank,pad,status);
    box.replaceChildren(wrap);
    const dispose=bindSwipe(pad,note,()=>{
      if(!active())return false;
      if(soundEnabled&&!cash.ready)void cash.unlock();
      return true;
    },()=>{
      if(!active()||queue>=40)return false;
      queue++;
      if(soundEnabled)cash.play('cash');
      if(queue===1&&!inflight)paint();
      return true;
    });
    view={state:s,score:scoreNode,status,rank,dispose};
    window.scrollTo(0,0);
  }
  async function flush(){if(busy||!active()||(!queue&&!inflight))return;const rev=epoch;if(!inflight){const count=Math.min(20,queue);queue-=count;inflight={roundId:current,requestId:requestId(),count}}const batch=inflight;busy=true;try{const v=await send(batch);if(rev!==epoch)return;if(v.result==='CLOSED'){clear();return}score=Math.max(score,v.score);inflight=null;paint();if(v.accepted<batch.count&&!v.replayed)feedback('滑动过快，部分钞票未计入',true)}catch(e){if(rev===epoch)feedback('计分同步中，请保持网络连接',true)}finally{busy=false}}
  const timer=setInterval(flush,400);
  return {update(s){soundEnabled=s.moneyAudio?.enabled!==false;if(soundEnabled)cash.prepare();else cash.stop();const r=s.round;if(s.phase!=='ACTIVE'||!r){if(current)clear();else if(box.children.length)box.replaceChildren();return}if(current!==r.id){clear();feedback();current=r.id;score=r.myScore||0;make(s)}view.state=s;expires=performance.now()+Math.max(0,r.deadline-s.now);score=Math.max(score,r.myScore||0);paint()},clear,destroy(){clearInterval(timer);clear()}};
}
