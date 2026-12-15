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
export function installMoney({box,send,requestId,feedback}){
  const cash=createSound(['cash']);
  let current=null,queue=0,inflight=null,busy=false,view=null,score=0,expires=0,gesture=null,epoch=0,soundEnabled=true;
  function clear(){cash.stop();epoch++;current=null;queue=0;inflight=null;view=null;gesture=null;score=0;box.replaceChildren()}
  function paint(){if(view){view.score.textContent=amount(score,view.state);view.status.textContent=`已确认 ${score} 张${queue||inflight?' · 正在同步…':''}`;view.rank.textContent=view.state.round.myPosition?'当前第 '+view.state.round.myPosition+' 名':'努力冲榜！'}}
  function active(){return current&&performance.now()<expires}
  function make(s){box.replaceChildren();const wrap=element('div','','money-play');const scoreNode=element('div','','money-score'),rank=element('p','','muted'),status=element('p','','muted');const pad=element('div','','money-pad');pad.setAttribute('aria-label','手指向上滑动钞票');const note=element('div','','money-note');note.append(element('span','YU & LAO'),element('strong',String(s.rules.denomination)),element('span','婚礼喜币 · 非货币'));pad.append(note,element('div','↑ 快速向上滑动 ↑','money-arrow'));wrap.append(scoreNode,rank,pad,status);box.append(wrap);view={state:s,score:scoreNode,status,rank,note};
    pad.addEventListener('pointerdown',e=>{if(!active()||gesture)return;if(soundEnabled)void cash.unlock();e.preventDefault();gesture={id:e.pointerId,x:e.clientX,y:e.clientY};pad.setPointerCapture(e.pointerId)});
    pad.addEventListener('pointerup',e=>{if(!gesture||gesture.id!==e.pointerId)return;const g=gesture;gesture=null;if(!active()||g.y-e.clientY<25||Math.abs(g.x-e.clientX)>Math.max(80,(g.y-e.clientY)*1.5))return;if(queue>=40)return;queue++;if(soundEnabled)cash.play('cash');note.classList.remove('money-fly');void note.offsetWidth;note.classList.add('money-fly');paint()});
    pad.addEventListener('pointercancel',()=>{gesture=null});pad.addEventListener('lostpointercapture',()=>{gesture=null});paint();
  }
  async function flush(){if(busy||!active()||(!queue&&!inflight))return;const rev=epoch;if(!inflight){const count=Math.min(20,queue);queue-=count;inflight={roundId:current,requestId:requestId(),count}}const batch=inflight;busy=true;try{const v=await send(batch);if(rev!==epoch)return;if(v.result==='CLOSED'){clear();return}score=Math.max(score,v.score);inflight=null;paint();if(v.accepted<batch.count&&!v.replayed)feedback('滑动过快，部分钞票未计入',true)}catch(e){if(rev===epoch)feedback('计分同步中，请保持网络连接',true)}finally{busy=false}}
  const timer=setInterval(flush,400);
  return {update(s){soundEnabled=s.moneyAudio?.enabled!==false;if(soundEnabled)cash.prepare();else cash.stop();const r=s.round;if(s.phase!=='ACTIVE'||!r){if(current)clear();else if(box.children.length)box.replaceChildren();return}if(current!==r.id){clear();feedback();current=r.id;score=r.myScore||0;make(s)}view.state=s;expires=performance.now()+Math.max(0,r.deadline-s.now);score=Math.max(score,r.myScore||0);paint()},clear,destroy(){clearInterval(timer);clear()}};
}
