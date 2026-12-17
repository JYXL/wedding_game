import {installWelcome,renderHeading} from './welcome.js';
import {installLotterySound,installLottery,renderLottery,prizeLabel} from './lottery.js';
import {installMoneyPresentation} from './money-audio.js';
import {moneyPanel,installMoney} from './money.js';
import {installMusic} from './music-admin.js';
import {installMoneyBgmAdmin} from './money-bgm-admin.js';
const $=id=>document.getElementById(id);
const el=(tag,text='',cls='')=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e};
const btn=(label,fn,cls='')=>{const b=el('button',label,cls);b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){notice(e.message,true)}finally{b.disabled=false}};return b};
const show=(id,visible=true)=>$(id)?.classList.toggle('hidden',!visible);
function notice(msg='',err=false){const n=$('notice');if(n){n.textContent=msg;n.className='message '+(err?'err':'ok')}}
let aid=new URLSearchParams(location.search).get('id')||'', auth='', state=null, demo=false,local=false,lanOrigin='';
const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
const path=(suffix='state')=>`/api/activity/${aid}/${suffix}`;
// A screen opened by the host must poll public state, never the host's answers.
async function api(url,method='GET',data,token=auth){const r=await fetch(url,{method,credentials:page==='admin'?'same-origin':'omit',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined,cache:'no-store',signal:AbortSignal.timeout(url==='/api/admin/welcome'?180000:10000)});const v=await r.json();if(!r.ok)throw Object.assign(new Error(v.error||'请求失败'),{status:r.status});return v}

const phases={LOBBY:'等待入场',WAITING:'等待主持人开始',COUNTDOWN:'准备抢答',ACTIVE:'抢答进行中',LOCKED:'本轮已结束，等待公布',REVEALED:'本轮结果',FINISHED:'活动结束'};
function renderCommon(s,admin=false){document.body.classList.toggle('money-active',s.mode==='money'&&s.phase==='ACTIVE');renderHeading(s);
  if(s.mode==='lottery')return renderLottery(s,admin,el);
  delete $('roundView').dataset.lottery;
  if(s.mode==='welcome'){
    if(page==='screen')return;
    $('stats').textContent='一次扫码 · 全场参与';
    $('roundView').replaceChildren(el('div','♡','welcome-heart'),el('h2',s.nickname?s.nickname+'，欢迎入场！':'今天，和我们一起庆祝'),
      el('p',s.nickname?'请保持此页面打开，游戏开始时将自动切换。':'扫描右上角二维码，加入婚礼互动。','muted'));
    return;
  }
  $('stats').textContent=(admin?`${s.count}/${s.rules.capacity} 人已入场 · `:'')+`第 ${s.number}/${s.total} ${s.mode==='money'?'轮':s.mode==='music'?'首':'题'}`;const panel=$('roundView');panel.replaceChildren(el('div',(s.mode==='money'&&s.phase==='ACTIVE'?'数钞票进行中':s.mode==='money'&&s.phase==='COUNTDOWN'?'准备开始':phases[s.phase]||s.phase),'tag'));const r=s.round;
  if(s.phase==='FINISHED'&&s.mode!=='money'){panel.append(el('div','感谢参与！','big'));return}
  if(!r||(!admin&&s.phase==='WAITING')){panel.append(el('h2','准备好了吗？'),el('p',s.mode==='money'?'向上滑动钞票 · 等待主持人开始':'请等待主持人开始抢答','muted'));return}
  if(s.phase==='COUNTDOWN'&&s.mode!=='money')panel.append(el('div',String(Math.max(0,Math.ceil((r.start-s.now)/1000))),'big'));
  if(s.mode==='money'){moneyPanel(panel,s,document.body.dataset.page==='play');return}
  if(r.prompt){panel.append(el('h2',r.prompt));if(r.emoji)panel.append(el('div',r.emoji,'emoji'));if(r.image){if(admin&&['WAITING','COUNTDOWN'].includes(s.phase))panel.append(el('p','图片题：开始后显示图片','muted'));else{const image=el('img');image.src=r.image;image.className='questionImage';panel.append(image)}}if(admin&&r.options?.length)panel.append(el('p',r.options.join(' / ')))}
  if(r.prize)panel.append(el('p','🎁 婚礼礼品','muted'));
  if(r.music?.artist)panel.append(el('p','演唱者：'+r.music.artist,'muted'));
  if(r.answers)panel.append(el('p','正确答案：'+r.answers.join(' / '),'ok'));
  if(r.winners?.length){const row=el('div','','podium');for(const w of r.winners){const item=el('div','','podium-item');item.append(el('div',['🥇','🥈','🥉'][w.rank-1]+' 第 '+w.rank+' 名','tag'),el('div',w.nickname,'winner'),el('p',`${(w.elapsedMs/1000).toFixed(3)} 秒`));row.append(item)}panel.append(row)}else if(s.phase==='REVEALED')panel.append(el('h2','本轮无人中奖'));
}
function loop(fn,interval=700){let stopped=false;async function tick(){if(stopped)return;try{await fn()}catch(e){notice(e.message,true)}finally{if(!stopped)setTimeout(tick,interval+Math.random()*250)}}tick();return()=>{stopped=true}}
function csv(rows){const cell=v=>'"'+String(v??'').replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"';return '\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')}
function download(data,name,type){const url=URL.createObjectURL(new Blob([data],{type}));const a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function fileData(file){return new Promise((resolve,reject)=>{const fr=new FileReader();fr.onload=()=>resolve(fr.result);fr.onerror=reject;fr.readAsDataURL(file)})}
async function admin(){let stop=()=>{},qrBlob=null,lastRecords=[],lastKey='',lastState=null;const welcome=installWelcome(api);const editors=$('editors');const moneyBgmAdmin=installMoneyBgmAdmin({api});const music=installMusic({api,notice,refresh,startGame,el,btn});
  function editor(q={}){const box=el('div','','question-editor');const fields={};for(const [key,label,val] of [['prompt','题干',q.prompt||'看表情猜成语'],['emoji','表情（也可使用图片）',q.emoji||''],['answers','正确答案/同义词，每行一个',(q.answers||[]).join('\n')]]){box.append(el('label',label));const x=el(['options','answers'].includes(key)?'textarea':'input');x.value=val;if(x.tagName==='TEXTAREA')x.rows=3;box.append(x);fields[key]=x}const file=el('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';box.append(el('label','图片（可选，≤800 KB）'),file,btn('移除此题',()=>box.remove(),'danger'));box.read=async()=>{const lines=s=>s.split('\n').map(x=>x.trim()).filter(Boolean);const v={prompt:fields.prompt.value,emoji:fields.emoji.value,options:[],answers:lines(fields.answers.value),prize:'婚礼礼品'};if(file.files[0]){if(file.files[0].size>800000)throw Error('图片超过 800 KB');v.image=await fileData(file.files[0])}return v};editors.append(box)}
  let live=null,switching=false;
  const tiles=[...document.querySelectorAll('.tile')];
  function drawSettings(mode,id,button,unit,label){
    const input=$(id),tile=document.querySelector('.tile.'+mode+' small');
    function sync(){
      const count=input.validity.valid?input.value:'—';
      $(button).textContent='随机抽取'+count+unit+'并创建活动';
      const current=live?.mode===mode?live.total:count;
      tile.textContent=label+' · '+current+' '+unit;
    }
    input.oninput=sync;
    return sync;
  }
  const syncQuestions=drawSettings('emoji','questionCount','create','题','看图猜成语');
  const syncSongs=drawSettings('music','songCount','createMusic','首','听旋律猜歌名');
  new MutationObserver(()=>{
    $('questionCount').max=String(editors.children.length);
    $('questionPool').textContent='题库共 '+editors.children.length+' 道题';
    syncQuestions();
  }).observe(editors,{childList:true});
  function selectMode(mode){
    if(mode!=='money')$('moneyBgmPreview').pause();
    if(mode!=='music')$('previewAudio').pause();
    for(const tile of tiles){
      const selected=mode===tile.dataset.mode;
      tile.setAttribute('aria-expanded',String(selected));
      show(tile.getAttribute('aria-controls'),selected);
    }
    if(mode)$(mode+'Setup').scrollIntoView({block:'nearest'});
  }
  for(const tile of tiles)tile.onclick=()=>selectMode(tile.getAttribute('aria-expanded')==='true'?null:tile.dataset.mode);
  for(const close of document.querySelectorAll('.closeSetup'))close.onclick=()=>selectMode(null);
  const activityPath=(id,action)=>`/api/activity/${id}/${action}`;
  const startError=e=>{
    notice(e.message,true);
    $('notice').scrollIntoView({block:'center'});
  };
  async function startGame(config){
    if(!live||switching)throw Error('正在同步现场，请稍候');
    if(['COUNTDOWN','ACTIVE','LOCKED'].includes(live.phase))throw Error('请先结束并公布当前轮次，再切换游戏');
    if(live.mode!=='welcome'&&live.phase!=='FINISHED'&&!confirm(`结束当前「${live.name}」并切换游戏？入场码和中奖记录将保留。`))return false;
    switching=true;
    try{
      music.reset();
      const v=await api('/api/admin/activities','POST',{...config,weddingId:aid,previousId:live.id});
      selectMode(null);
      await refresh();
      notice(v.name+'已就绪，宾客端和大屏将自动切换');
      $('control').scrollIntoView({block:'nearest'});
      return true;
    }finally{switching=false}
  }
  async function loadRecords(){
    const current=aid;
    const records=await api(path('winners'));
    if(current!==aid)return;
    lastRecords=records;
    const t=el('table'),tr=el('tr');
    const columns=['游戏','轮次','名次','昵称','奖品','用时 / 张数','领奖'];
    columns.forEach(v=>tr.append(el('th',v)));
    t.append(tr);
    for(const w of records){
      const row=el('tr');
      const cells=[w.gameName,w.number??'—',w.rank??'—',w.nickname,prizeLabel(w),
        w.kind?'—':w.score!=null?w.score+' 张':(w.elapsedMs/1000).toFixed(3)+'s'];
      cells.forEach(v=>row.append(el('td',String(v))));
      const td=el('td');
      td.append(w.claimed?el('span','已领取','ok'):btn('确认领取',async()=>{
        if(current!==aid)return;
        await api(activityPath(w.gameId,'control/claim'),'POST',{awardId:w.awardId});
        await loadRecords();
      }));
      row.append(td);t.append(row);
    }
    $('winners').replaceChildren(records.length?t:el('p','获奖后，宾客昵称和奖品将显示在这里。','muted'));
    $('export').disabled=!records.length;
  }
  function actions(s){
    const lottery=s.mode==='lottery';
    const short=lottery&&s.eligible<s.rules.winnersPerRound;
    const k=[s.id,s.phase,s.number,short].join('-');
    if(lastKey===k)return;
    lastKey=k;
    if(s.mode==='welcome')return $('actions').replaceChildren();
    const labels={draw:'开始抽奖',next:s.mode==='money'?'加载下一轮':'加载下一题',start:s.mode==='money'?'开始数钞票':'开始抢答',stop:'结束本轮',reveal:'公布结果',finish:'结束活动'};
    const allowed=[];
    if(lottery){
      if(s.phase==='LOBBY')allowed.push('draw');
    }else{
      if(['LOBBY','REVEALED'].includes(s.phase)&&s.number<s.total)allowed.push('next');
      if(s.phase==='WAITING')allowed.push('start');
      if(['COUNTDOWN','ACTIVE'].includes(s.phase))allowed.push('stop');
      if(s.phase==='LOCKED')allowed.push('reveal');
    }
    if(['LOBBY','WAITING','REVEALED'].includes(s.phase))allowed.push('finish');
    $('actions').replaceChildren(...allowed.map(a=>{
      const button=btn(labels[a],async()=>{
        if(s.id!==live?.id)return;
        if(a==='finish'&&!confirm('结束活动并返回欢迎页？入场码和中奖记录将保留。'))return;
        if(a==='draw'&&!confirm(`确定抽出 ${s.rules.winnersPerRound} 人？本轮不含已获奖宾客，开奖后不能重抽。`))return;
        if(a==='start'&&s.mode==='music')await music.start(s);
        else {await api(activityPath(s.id,'control/'+a),'POST',{});if(a==='stop')music.stop()}
        await refresh();
      },['finish','stop'].includes(a)?'danger':'');
      button.disabled=a==='draw'&&short;
      return button;
    }));
  }
  let revision=0;
  async function refresh(){
    const current=aid,seq=++revision;
    const s=await api(path());
    if(current!==aid||seq!==revision)return;
    if(s.mode==='welcome'&&live&&live.mode!=='welcome'){
      selectMode(null);notice();window.scrollTo(0,0);
    }
    const changed=live?.id!==s.id;
    live=s;show('control',s.mode!=='welcome');
    if(changed){syncQuestions();syncSongs()}
    const lottery=s.mode==='lottery';
    $('attendance').textContent=`${s.count} 人已入场`;
    for(const tile of tiles){
      const active=tile.dataset.mode===s.mode&&s.phase!=='FINISHED';
      tile.classList.toggle('on-air',active);
      tile.querySelector('span').textContent=active?'● 当前游戏':'进入设置 ›';
    }
    renderCommon(s,true);
    music.update(s);moneyBgmAdmin.update(s);
    if(s.mode==='welcome'){
      $('ruleHint').textContent='';
    }else if(lottery){
      const missing=s.rules.winnersPerRound-s.eligible;
      $('ruleHint').textContent=s.phase==='LOBBY'?
        `已排除 ${s.count-s.eligible} 位获奖宾客 · 可抽 ${s.eligible} 人`+(missing>0?` · 还差 ${missing} 人`:''):
        (s.round?'本轮名单已锁定，下一轮会自动排除所有已中奖宾客。':'本轮已结束。');
    }else{
      $('ruleHint').textContent=s.mode==='money'?`每轮 ${s.rules.seconds} 秒 · ${s.rules.denomination} 喜币/张 · 前三名获奖 · 可提前结束。`:s.mode==='music'?`随机${s.total}首 · 单次播放 · 前三名、主持人结束或歌曲播完即结束。`:`开题准备3秒 · 随机${s.total}题 · 不限时 · 主持人结束本轮。`;
    }
    actions(s);
    const key=s.id+'-'+s.phase+'-'+s.number+'-'+(lottery?'':(s.round?.winners||[]).map(w=>w.awardId).join(','));
    if(lastState!==key){await loadRecords();if(current===aid)lastState=key}
  }
  installLottery(startGame);
  async function openWedding(entry){
    stop();
    aid=entry.id;
    live=null;lastKey='';lastState=null;
    if(qrBlob)URL.revokeObjectURL(qrBlob);
    qrBlob=null;show('qrPanel',false);$('qrDownload').disabled=true;
    const links=$('links');
    links.replaceChildren();
    for(const [p,label] of [['/screen','打开现场大屏'],...(demo?[['/play','手机参与端']]:[])]){
      const a=el('a',label,p==='/screen'?'button':'button secondary');
      a.href=(local&&p==='/play'?lanOrigin:'')+p+'?id='+aid;
      a.target='_blank';a.rel='noopener';links.append(a);
    }
    await refresh();
    welcome.load(aid,live.welcome);
    show('records');
    stop=loop(refresh,750);
    if(!local)await loadQR(false);
  }
  async function activateAdmin(){
    auth='';
    await api('/api/admin/session','GET',undefined,'');
    const h=await api('/health','GET',undefined,'');demo=h.demo;local=h.local;lanOrigin=h.lanOrigin;
    await openWedding(await api('/api/admin/wedding','POST',{}));
    $('qr').textContent=local?'查看入场码':'查看小程序码';$('qrDownload').textContent=local?'保存入场码':'保存小程序码';
    show('loginSection',false);show('manage');if(local)notice();
    await music.loadLibrary();await moneyBgmAdmin.load();
    if(!editors.children.length){for(const q of await api('/api/admin/sample'))editor(q)}
  }
  $('login').onclick=async()=>{try{
    const supplied=$('secret').value;
    await api('/api/admin/session/login','POST',{token:supplied},'');
    $('secret').value='';
    await activateAdmin();
  }catch(e){auth='';notice(e.message,true)}};
  $('logout').onclick=async()=>{try{await api('/api/admin/session','DELETE',undefined,'')}catch{}stop();auth='';aid='';show('control',false);show('records',false);show('manage',false);show('loginSection',true);$('secret').value='';notice('已退出管理员登录')};
  try{await activateAdmin()}catch{auth='';show('loginSection',true)}
  $('clearWedding').onclick=async()=>{
    if(!confirm('将永久清除本场欢迎页设置、婚纱照、宾客、游戏和中奖记录，并更换入场码。请确认已导出所需记录。继续吗？'))return;
    try{
      music.reset();
      await openWedding(await api('/api/admin/wedding','DELETE',{id:aid}));
      selectMode(null);notice('已更新入场码，请重新打开大屏');
    }catch(e){startError(e)}
  };
  $('sample').onclick=async()=>{try{editors.replaceChildren();for(const q of await api('/api/admin/sample'))editor(q)}catch(e){notice(e.message,true)}};$('addq').onclick=()=>editor();
  $('create').onclick=async()=>{
    try{
      if(!$('questionCount').reportValidity())return;
      const questions=await Promise.all([...editors.children].map(x=>x.read()));
      await startGame({questionCount:+$('questionCount').value,wedding:true,autoReveal:$('auto').checked,questions});
    }catch(e){startError(e)}
  };
  $('createMoney').onclick=()=>startGame({mode:'money',seconds:+$('moneySeconds').value,
    rounds:+$('moneyRounds').value,denomination:+$('moneyDenomination').value}).catch(startError);
  async function loadQR(display){
    try{
      const current=aid;
      const r=await fetch(path('qr'),{credentials:'same-origin',cache:'no-store'});
      if(!r.ok)throw Error((await r.json()).error);
      const blob=await r.blob();
      if(current!==aid)return;
      if(qrBlob)URL.revokeObjectURL(qrBlob);
      qrBlob=URL.createObjectURL(blob);$('qrImage').src=qrBlob;
      show('qrPanel',display);$('qrDownload').disabled=false;
    }catch(e){notice(e.message,true)}
  }
  $('qr').onclick=()=>qrBlob?show('qrPanel',$('qrPanel').classList.contains('hidden')):loadQR(true);
  $('qrDownload').onclick=()=>{if(qrBlob){const a=el('a');a.href=qrBlob;a.download=local?`lan-${aid}.svg`:`wechat-${aid}.png`;a.click()}};
  $('export').onclick=async()=>{
    try{
      const current=aid;
      await loadRecords();
      if(current!==aid)return;
      const rows=[['游戏','轮次','名次','昵称','奖品类型','奖品','用时毫秒','钞票张数','已领取'],
        ...lastRecords.map(w=>[w.gameName,w.number,w.rank,w.nickname,w.kind==='redPacket'?'红包':'婚礼礼品',w.prize,w.elapsedMs,w.score,w.claimed?'是':'否'])];
      download(csv(rows),`winners-${aid}.csv`,'text/csv;charset=utf-8');
    }catch(e){notice(e.message,true)}
  };
}
async function screen(){
  if(!aid)return notice('缺少活动 ID',true);
  const presentation=installMoneyPresentation({screen:true,hint:$('moneyAudioHint')});
  const lotterySound=installLotterySound($('lotteryAudioHint'));
  $('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
  const h=await api('/health');
  if(h.local){
    $('qrHint').textContent=h.public?'扫码入场':'连现场 Wi-Fi 扫码';
  }
  let qrReady=false,lastQr=0,loginRequired=false;
  loop(async()=>{
    const s=await api(path());
    renderCommon(s);
    presentation.update(s);
    lotterySound.update(s);
    if(!qrReady&&Date.now()-lastQr>4000){
      lastQr=Date.now();
      const r=await fetch(path('qr-public'),{credentials:'same-origin'});
      loginRequired=r.status===401||r.status===403;
      if(r.ok){
        $('qrScreen').src=URL.createObjectURL(await r.blob());
        qrReady=true;
      }
    }
    show('qrBox',qrReady);
    if(loginRequired)notice('请在同一浏览器重新登录主持人后台，再打开现场大屏',true);
    else notice();
  },650);
}
async function play(){
  if(!aid)return notice('缺少活动 ID',true);
  let roundId='',selected='',pending=null,busy=false,answerBox=$('answers');
  const key='wg-id-'+aid,tokenKey='wg-token-'+aid;
  let demoId=localStorage.getItem(key)||randomId();localStorage.setItem(key,demoId);
  function feedback(msg='',err=false){const n=$('answerFeedback');n.textContent=msg;n.className='answer-feedback '+(err?'wrong-answer':'correct-answer');show('answerFeedback',!!msg)}
  const presentation=installMoneyPresentation();
  const money=installMoney({box:answerBox,send:b=>api(path('swipe'),'POST',b),requestId:randomId,feedback});
  async function submit(){
    if(busy||!state||state.phase!=='ACTIVE'||state.myRank)return;
    const rid=state.round.id,input=$('typed'),answer=state.round.options.length?selected:input?.value.trim();
    if(!answer)return feedback('请先填写答案',true);
    busy=true;if(input)input.readOnly=true;feedback();
    try{
      if(!pending||pending.answer!==answer||pending.roundId!==rid)pending={roundId:rid,answer,requestId:randomId()};
      const v=await api(path('answer'),'POST',pending);pending=null;
      if(state?.round?.id!==rid)return;
      if(v.result==='WRONG'){if(input&&input.isConnected){input.value='';input.readOnly=false;input.focus()}selected='';for(const b of answerBox.querySelectorAll('.option'))b.classList.remove('selected');feedback('❌ 答案错误！请重新输入，再试一次。',true)}
      else {const messages={WINNER:`🎉 恭喜！本题第 ${v.rank} 名，获得婚礼礼品`,ALREADY_WON:'本题已获得婚礼礼品，请等待下一题',CORRECT:'答对了！请等待主持人结束本轮。',CLOSED:'本轮已结束',ATTEMPT_LIMIT:'本题答题次数已用完',RATE_LIMIT:'提交太快，请稍后再试',WIN_LIMIT:'已达到中奖次数上限'};feedback(messages[v.result]||v.result,!['WINNER','ALREADY_WON','CORRECT'].includes(v.result))}
      await tick();
    }catch(e){feedback(e.message+'（可重试同一答案）',true)}finally{busy=false;if(input)input.readOnly=false}
  }
  function renderAnswers(s){
    if(s.mode==='money'){money.update(s);return}
    const r=s.round,nextId=r?.id||'';
    if(roundId!==nextId){roundId=nextId;selected='';pending=null;answerBox.dataset.mode='';answerBox.replaceChildren();feedback()}
    if(s.phase!=='ACTIVE'||!r){answerBox.replaceChildren();return}
    if(s.myRank){if(answerBox.dataset.mode!=='winner'){answerBox.replaceChildren(el('p',`🎉 本题第 ${s.myRank} 名！下一题还可继续抢答。`,'ok'));answerBox.dataset.mode='winner'}return}
    if(s.rules.maxAttempts>0&&s.attempts>=s.rules.maxAttempts){answerBox.replaceChildren(el('p','本题答题次数已用完','muted'));return}
    if(answerBox.querySelector('button'))return;
    answerBox.dataset.mode='answer';answerBox.replaceChildren();
    if(r.options.length){for(const op of r.options){const b=el('button',op,'option');b.onclick=()=>{selected=op;for(const child of answerBox.querySelectorAll('.option'))child.classList.toggle('selected',child===b)};answerBox.append(b)}}
    else{const i=el('input');i.id='typed';i.placeholder=s.mode==='music'?'输入歌曲名称':'输入四字成语';i.maxLength=100;i.autocomplete='off';i.enterKeyHint='send';i.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();submit()}});answerBox.append(i)}
    answerBox.append(btn('⚡ 立即抢答',submit));
  }
  let revision=0,applied=0;
  async function tick(){
    const seq=++revision,s=await api(path());
    if(seq<applied)return;
    applied=seq;
    if(state?.id!==s.id){
      money.clear();feedback();window.scrollTo(0,0);
      roundId='';selected='';pending=null;answerBox.dataset.mode='';
    }
    notice();state=s;renderCommon(s);presentation.update(s);renderAnswers(s);
    $('mineTitle').textContent='我的奖品';
    if(s.history){
      $('mine').replaceChildren(...(s.history.length?s.history.map(w=>
        el('p',`${w.name}${w.rank?' · 第 '+w.number+' 轮 · 第 '+w.rank+' 名':''} · ${prizeLabel(w)} · ${w.claimed?'已领取':'待领取'}`,'ok')):[el('p','暂无奖品','muted')]));
      return;
    }
    if(s.mode==='lottery'){
      const prize=s.mine[0];
      $('mine').replaceChildren(prize?
        el('p',prizeLabel(prize)+' · '+(prize.claimed?'已领取':'待领取'),'ok'):
        el('p',s.phase==='LOBBY'||s.phase==='COUNTDOWN'?'等待开奖':'暂无奖品','muted'));
      return;
    }
    $('mine').replaceChildren(...(s.mine.length?s.mine.map(w=>el('p',`第 ${w.number} ${s.mode==='money'?'轮':s.mode==='music'?'首':'题'} · 第 ${w.rank} 名 · 婚礼礼品 · ${w.claimed?'已领取':'待领取'}`,'ok')):[el('p','暂无奖品','muted')]))}
  $('joinBtn').onclick=async()=>{const b=$('joinBtn');if(b.disabled)return;b.disabled=true;try{const v=await api(path('join'),'POST',{demoId,nickname:$('nickname').value,consent:$('consent').checked},'');auth=v.token;localStorage.setItem(tokenKey,auth);show('join',false);show('game');notice('入场成功');loop(tick,600)}catch(e){notice(e.message,true);if(e.status===409)$('nickname').focus()}finally{b.disabled=false}};
  const saved=localStorage.getItem(tokenKey);
  if(saved){
    auth=saved;
    show('join',false);show('game');
    const stop=loop(async()=>{
      try{await tick()}
      catch(e){
        // Keep the admission token across temporary network failures.
        if(e.status!==401)throw e;
        stop();localStorage.removeItem(tokenKey);auth='';
        show('game',false);show('join');notice('请重新入场',true);
      }
    },600);
    return;
  }
  try{
    const initial=await api(path(),'GET',undefined,'');
    renderHeading(initial);
  }catch(e){notice(e.message,true)}
}
const page=document.body.dataset.page;if(page==='admin')admin();else if(page==='screen')screen();else if(page==='play')play();
