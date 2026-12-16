const $=id=>document.getElementById(id);
export const prizeLabel=w=>w.kind==='gift'?'婚礼礼品 · '+w.prize:w.prize;

export function installLottery(create){
  const form=$('lotteryForm'),rows=$('giftRows'),summary=$('lotterySummary');
  const submit=$('createLottery');
  let busy=false;
  function read(){
    const capacity=+$('lotteryCapacity').value,slots=+$('lotterySlots').value;
    const gifts=[...rows.children].map(row=>({
      name:row.querySelector('[name=giftName]').value.trim(),
      quantity:+row.querySelector('[name=quantity]').value
    }));
    const total=gifts.reduce((sum,g)=>sum+g.quantity,0);
    let error='';
    if(!Number.isInteger(capacity)||capacity<1||capacity>500)error='人数上限须为 1–500 的整数';
    else if(!Number.isInteger(slots)||slots<1||slots>capacity)error='抽奖名额须为正整数且不能超过人数上限';
    else if(gifts.some(g=>!Number.isInteger(g.quantity)||g.quantity<1))error='礼品份数须为正整数';
    else if(total>slots)error='婚礼礼品超出抽奖名额 '+(total-slots)+' 份，请调整数量';
    summary.textContent=error||`共 ${slots} 个名额　·　婚礼礼品 ${total} 份　·　红包 ${slots-total} 个`;
    summary.className=error?'err':'lottery-summary';
    submit.disabled=busy||!!error;
    return {mode:'lottery',capacity,slots,gifts};
  }
  $('addGift').onclick=()=>{
    const row=$('giftTemplate').content.firstElementChild.cloneNode(true);
    row.querySelector('button').onclick=()=>{row.remove();read()};
    rows.append(row);
    row.querySelector('input').focus();
    read();
  };
  form.oninput=()=>{$('lotteryError').textContent='';read()};
  form.onsubmit=async event=>{
    event.preventDefault();
    const config=read();
    if(submit.disabled)return;
    if(config.gifts.some(g=>!g.name)){
      $('lotteryError').textContent='请填写礼品名称或移除空行';
      return;
    }
    submit.disabled=busy=true;
    $('lotteryError').textContent='';
    try{
      await create(config);
      $('lotterySetup').open=false;
      $('control').scrollIntoView();
    }catch(e){$('lotteryError').textContent=e.message}
    finally{busy=false;read()}
  };
  read();
}

function card(el,name,award){
  const item=el('div','','lottery-card '+award.kind);
  item.append(el('strong',name),el('span',prizeLabel(award)));
  return item;
}

export function renderLottery(s,admin,el){
  const panel=$('roundView'),play=document.body.dataset.page==='play';
  const {winnersPerRound:slots,capacity,gifts,redPackets}=s.rules;
  $('stats').textContent=(admin?`${s.count}/${capacity} 人已入场 · `:'')+`抽奖名额 ${slots} 人`;
  const winners=s.round?.winners||[];
  const pageSize=8,pages=Math.ceil(winners.length/pageSize);
  const page=pages>1?Math.floor((s.now-s.round.start)/6000)%pages:0;
  const seconds=s.phase==='COUNTDOWN'?Math.ceil((s.round.start-s.now)/1000):0;
  const key=[s.id,s.phase,seconds,page,s.nickname].join('/');
  // Keep cards in place across polls and animate only when a page changes.
  if(panel.dataset.lottery===key)return;
  panel.dataset.lottery=key;
  panel.replaceChildren();
  if(s.phase==='LOBBY'){
    panel.append(el('h2',play?`${s.nickname}，已加入抽奖`:'等待开奖'),
      el('p',play?'无需操作，请等待主持人开奖':'每人一次中奖机会','muted'));
    if(admin){
      const prizes=gifts.map(g=>g.name+' × '+g.quantity);
      prizes.push('红包 × '+redPackets);
      panel.append(el('p',prizes.join('　·　'),'lottery-summary'));
    }
  }else if(s.phase==='COUNTDOWN'){
    panel.append(el('h2','正在抽奖'),el('div',String(seconds),'big'));
  }else if(!s.round){
    panel.append(el('h2','活动已结束，本场未开奖'));
  }else if(play){
    panel.append(el('h2',s.mine.length?'恭喜中奖！':'感谢参与！'));
    if(s.mine.length)panel.append(card(el,s.nickname,s.mine[0]));
    else panel.append(el('p','本次未中奖，祝你好运！','muted'));
  }else{
    panel.append(el('h2','恭喜中奖'+(pages>1?`　${page+1} / ${pages}`:'')));
    const grid=el('div','','lottery-grid');
    for(const w of winners.slice(page*pageSize,(page+1)*pageSize))grid.append(card(el,w.nickname,w));
    panel.append(grid);
  }
}
