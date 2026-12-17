const {request,absolute}=require('../../utils/api');
const {DEMO_MODE}=require('../../utils/config');
const labels={LOBBY:'等待主持人开始',WAITING:'等待主持人开始',COUNTDOWN:'准备抢答',ACTIVE:'抢答进行中',LOCKED:'等待公布中奖结果',REVEALED:'本轮结果',FINISHED:'活动结束'};
const results={WINNER:'恭喜！抢答成功，请等待主持人发放婚礼礼品',ALREADY_WON:'本题已中奖，请等待下一题',WRONG:'❌ 答案错误！请重新输入，再试一次',CORRECT:'答对了！请等待主持人结束本轮。',CLOSED:'本轮已经结束',ATTEMPT_LIMIT:'本轮答题次数已用完',RATE_LIMIT:'提交太快，请稍后重试',WIN_LIMIT:'你已经达到本场中奖上限'};
const unique=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2);
Page({
  data:{aid:'',demo:DEMO_MODE,joined:false,nickname:'',consent:false,message:'',messageError:false,busy:false,answer:'',selected:'',state:null,phaseLabel:'',countdown:0,roster:[],round:null,mine:[],winners:[],canAnswer:false},
  onLoad(options){let aid=options.id||'';if(options.scene){try{aid=decodeURIComponent(options.scene)}catch{aid=''}}if(/^[a-f0-9]{16}$/.test(aid))this.setData({aid});this.token='';this.active=false;this.polling=false;this.pending=null;this.roundId='';this.moneyQueue=0;this.moneyPending=null;this.moneyBusy=false;this.moneyGesture=null;this.moneyEpoch=0;this.cashAudio=wx.createInnerAudioContext();this.cashAudio.src='/assets/cash.mp3';this.cashAudio.volume=0.72;this.cashAudio.obeyMuteSwitch=true;},
  onShow(){this.active=true;if(this.data.joined)this.poll();clearInterval(this.moneyTimer);this.moneyTimer=setInterval(()=>this.flushMoney(),400);clearInterval(this.cueTimer);this.cueTimer=setInterval(()=>this.updateMoneyClock(),50)},
  onHide(){this.active=false;clearTimeout(this.timer);clearInterval(this.moneyTimer);clearInterval(this.cueTimer);this.cashAudio?.stop();this.moneyGesture=null},onUnload(){this.active=false;clearTimeout(this.timer);clearInterval(this.moneyTimer);clearInterval(this.cueTimer);this.cashAudio?.destroy()},
  editActivity(e){this.setData({aid:e.detail.value.trim()})},editNickname(e){this.setData({nickname:e.detail.value})},changeConsent(e){this.setData({consent:e.detail.value.includes('yes')})},
  async join(){if(this.data.busy)return;const {aid,nickname,consent}=this.data;if(!/^[a-f0-9]{16}$/.test(aid)||!nickname.trim()||!consent){this.setData({message:'请填写活动 ID、昵称并同意资料展示规则',messageError:true});return}this.setData({busy:true,message:'',messageError:false});try{
    const data={nickname,consent};if(DEMO_MODE){let demoId=wx.getStorageSync('demoId');if(!demoId){demoId=unique();wx.setStorageSync('demoId',demoId)}data.demoId=demoId}else{const login=await new Promise((resolve,reject)=>wx.login({success:resolve,fail:reject}));data.code=login.code;}
    const v=await request(`/api/activity/${aid}/join`,'POST',data);this.token=v.token;this.setData({joined:true,message:'入场成功',messageError:false});this.poll();
  }catch(e){this.setData({message:e.message||e.errMsg||'入场失败',messageError:true})}finally{this.setData({busy:false})}},
  async poll(){if(!this.active||!this.token||this.polling)return;this.polling=true;clearTimeout(this.timer);try{const s=await request(`/api/activity/${this.data.aid}/state`,'GET',undefined,this.token);wx.setNavigationBarTitle({title:s.name});if(s.mode==='money'&&s.moneyAudio?.enabled===false)this.cashAudio?.stop();const r=s.round;const changed=(r?.id||'')!==this.roundId||s.id!==this.data.state?.id;this.roundId=r?.id||'';if(changed){this.pending=null;this.moneyQueue=0;this.moneyPending=null;this.moneyGesture=null;this.moneyEpoch++;}if(s.mode==='money'&&s.phase!=='ACTIVE'){this.moneyQueue=0;this.moneyPending=null;this.moneyGesture=null;this.moneyEpoch++;}const localNow=Date.now();this.moneyExpiry=localNow+Math.max(0,(r?.deadline||s.now)-s.now);this.moneyBegins=localNow+Math.max(0,(r?.start||s.now)-s.now);const roster=[];const round=r?{...r,image:absolute(r.image),answerText:r.answers?.join(' / ')||''}:null;const winners=(r?.winners||[]).map(w=>({...w,avatar:absolute(w.avatar),elapsed:(w.elapsedMs/1000).toFixed(3)}));const countdown=Math.max(0,Math.ceil((((s.phase==='COUNTDOWN'?r?.start:r?.deadline)||s.now)-s.now)/1000));this.setData({state:s,phaseLabel:labels[s.phase],round,winners,roster,mine:s.mine,countdown:Math.ceil(countdown),moneyCue:countdown>3?'READY':String(countdown||'GO!'),canAnswer:s.mode!=='money'&&s.phase==='ACTIVE'&&(!s.rules.maxAttempts||s.attempts<s.rules.maxAttempts)&&!s.myRank&&(!s.rules.maxWins||s.mine.length<s.rules.maxWins),...(changed?{selected:'',answer:'',message:'',messageError:false}:{})});
  }catch(e){if(e.status===401){this.token='';this.setData({joined:false,message:'登录已失效，请重新入场'})}else this.setData({message:'网络异常，正在重连：'+e.message})}finally{this.polling=false;if(this.active&&this.token)this.timer=setTimeout(()=>this.poll(),600+Math.random()*300)}},
  updateMoneyClock(){const s=this.data.state;if(s?.mode!=='money')return;if(s.phase==='COUNTDOWN'){const left=this.moneyBegins-Date.now(),cue=left>3000?'READY':left>0?String(Math.ceil(left/1000)):'GO!';if(cue!==this.data.moneyCue)this.setData({moneyCue:cue})}else if(s.phase==='ACTIVE'){const n=Math.max(0,Math.ceil((this.moneyExpiry-Date.now())/1000));if(n!==this.data.countdown)this.setData({countdown:n})}},
  moneyStart(e){if(this.data.state?.mode!=='money'||this.data.state?.phase!=='ACTIVE'||Date.now()>=this.moneyExpiry||this.moneyGesture||e.touches.length!==1)return;const t=e.touches[0];this.moneyGesture={id:t.identifier,x:t.clientX,y:t.clientY};},
  onResize(){this.moneyGesture=null},
  moneyMove(){},
  moneyCancel(){this.moneyGesture=null;},
  moneyEnd(e){
    const g=this.moneyGesture;
    if(!g||Date.now()>=this.moneyExpiry||this.data.state?.phase!=='ACTIVE')return;
    const t=e.changedTouches.find(t=>t.identifier===g.id);
    if(!t)return;
    this.moneyGesture=null;
    const dy=g.y-t.clientY;
    if(dy<25||Math.abs(g.x-t.clientX)>Math.max(80,dy*1.5)||this.moneyQueue>=40)return;
    this.moneyQueue++;
    if(this.data.state.moneyAudio?.enabled!==false)try{this.cashAudio.stop();this.cashAudio.play()}catch{}
    this.animate?.('.money-note',[
      {translateY:-6,opacity:1},
      {translateY:-14,opacity:.45},
      {translateY:0,opacity:1}
    ],150);
  },
  async flushMoney(){const s=this.data.state;if(!this.active||!this.token||this.moneyBusy||s?.mode!=='money'||s.phase!=='ACTIVE'||Date.now()>=this.moneyExpiry||(!this.moneyQueue&&!this.moneyPending))return;const epoch=this.moneyEpoch;if(!this.moneyPending){const count=Math.min(20,this.moneyQueue);this.moneyQueue-=count;this.moneyPending={roundId:s.round.id,requestId:unique(),count}}this.moneyBusy=true;try{const v=await request(`/api/activity/${this.data.aid}/swipe`,'POST',this.moneyPending,this.token);if(epoch!==this.moneyEpoch)return;this.moneyPending=null;if(v.result==='CLOSED'){this.moneyQueue=0;return}this.setData({'round.myScore':Math.max(this.data.round?.myScore||0,v.score),'message':v.accepted===0?'滑动过快，请稍候':'','messageError':v.accepted===0});}catch(e){if(epoch===this.moneyEpoch)this.setData({message:'计分同步中，请保持网络连接',messageError:true})}finally{this.moneyBusy=false}},
  select(e){this.setData({selected:e.currentTarget.dataset.option})},typeAnswer(e){this.setData({answer:e.detail.value})},
  async submit(){if(this.data.busy||!this.data.canAnswer)return;const {round,selected,answer,aid}=this.data;const value=round.options.length?selected:answer.trim();if(!value){this.setData({message:'请先选择或填写答案',messageError:true});return}if(!this.pending||this.pending.answer!==value||this.pending.roundId!==round.id)this.pending={roundId:round.id,requestId:unique(),answer:value};this.setData({busy:true});try{const v=await request(`/api/activity/${aid}/answer`,'POST',this.pending,this.token);this.pending=null;if(this.roundId!==round.id)return;this.setData({message:v.result==='WINNER'?`恭喜！本题第 ${v.rank} 名，获得婚礼礼品，下一题仍可抢答`:results[v.result]||v.result,messageError:!['WINNER','ALREADY_WON','CORRECT'].includes(v.result),...(v.result==='WRONG'?{answer:'',selected:''}:{})});if(v.result==='WINNER')wx.vibrateShort({type:'medium',fail:()=>{}});clearTimeout(this.timer);await this.poll()}catch(e){this.setData({message:'提交失败，可重试同一答案：'+e.message,messageError:true})}finally{this.setData({busy:false})}},
  leave(){this.moneyEpoch++;this.moneyQueue=0;this.moneyPending=null;this.token='';clearTimeout(this.timer);this.setData({joined:false,message:'已退出，可重新扫码入场',state:null,canAnswer:false})}
});
