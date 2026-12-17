const $=id=>document.getElementById(id);
const names=w=>[w.groom,w.bride].filter(Boolean);
const dateText=w=>w.date?.replaceAll('-','  ·  ')||'';
const photoUrl=(id,w)=>w.photoVersion?'/api/admin/welcome-photo?'+new URLSearchParams({id,v:w.photoVersion}):'';

// The editor and the screen share the same layout and fallback text.
function invitation(frame,w,url){
  const photo=frame.querySelector('.portrait');
  if((photo.getAttribute('src')||'')!==url){
    photo.hidden=true;
    frame.classList.remove('with-photo');
    if(url){
      photo.onload=()=>{photo.hidden=false;frame.classList.add('with-photo')};
      photo.src=url;
    }else{
      photo.onload=null;
      photo.removeAttribute('src');
    }
  }
  frame.querySelector('.calligraphy').textContent='Our Wedding';
  const title=frame.querySelector('.couple'),pair=names(w);
  title.replaceChildren();
  for(const name of pair){
    if(title.children.length){
      const amp=document.createElement('i');
      amp.textContent='&';
      title.append(amp);
    }
    const part=document.createElement('span');
    part.textContent=name;
    title.append(part);
  }
  if(!pair.length)title.textContent='欢迎参加我们的婚礼';
  const size=pair.join('').length;
  frame.dataset.length=size>22?'long':size>12?'medium':'short';
  frame.querySelector('.day').textContent=dateText(w);
  const message=frame.querySelector('.salute');
  message.hidden=false;
  message.textContent=w.greeting||'今天，和我们一起庆祝';
  frame.classList.toggle('long-message',message.textContent.length>46);
}

export function renderHeading(s){
  const w=s.welcome||{},couple=names(w).join(' & ');
  const brand=(couple||'YU & LAO')+' WEDDING GAMES';
  document.title=s.name+' · '+brand;
  const frame=$('screenHeading'),welcome=s.mode==='welcome';
  if(frame){
    document.body.classList.toggle('welcoming',welcome);
    frame.classList.toggle('invitation',welcome);
    if(welcome){
      const key=JSON.stringify([s.id,w]);
      if(frame.dataset.welcome!==key){
        invitation(frame,w,photoUrl(s.id,w));
        frame.dataset.welcome=key;
      }
      return;
    }
    delete frame.dataset.welcome;
    frame.querySelector('.salute').hidden=true;
  }
  const tag=document.querySelector('.brand .tag, #playTag');
  if(tag)tag.textContent=brand;
  $('title').textContent=s.name;
  if($('joinWelcome')){
    const line=[dateText(w),w.greeting].filter(Boolean).join('\n');
    $('joinWelcome').textContent=line;
    $('joinWelcome').classList.toggle('hidden',!welcome||!line);
  }
}

async function preparePhoto(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('请选择 JPG、PNG 或 WebP 照片');
  if(file.size>20*1024*1024)throw Error('请选择不超过 20 MiB 的照片');
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();
    image.src=url;
    try{await image.decode()}catch{throw Error('无法读取这张照片，请重新选择')}
    const scale=Math.min(1,2560/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    for(const quality of [.91,.82,.7]){
      const data=canvas.toDataURL('image/jpeg',quality);
      if(data.startsWith('data:image/jpeg;base64,')&&data.length<4*1024*1024*4/3)return data;
    }
    throw Error('压缩后仍超过 4 MiB，请选用分辨率稍低的照片');
  }finally{URL.revokeObjectURL(url)}
}

export function installWelcome(api){
  const form=$('welcomeForm'),file=$('weddingPhoto'),toggle=$('welcomeToggle');
  const fields={groom:$('groom'),bride:$('bride'),date:$('weddingDate'),greeting:$('greeting')};
  let id,saved={},photo,revision=0,reading=false,busy=false;
  const values=()=>Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.value.trim()]));
  function message(text,error=false){
    $('welcomeMessage').textContent=text;
    $('welcomeMessage').classList.toggle('error',error);
  }
  function preview(){
    const url=photo===undefined?photoUrl(id,saved):photo||'';
    invitation($('welcomePreview'),values(),url);
    $('removePhoto').classList.toggle('hidden',!url&&!reading);
    $('welcomeSave').disabled=reading||busy;
  }
  function reset(){
    ++revision;
    photo=undefined;
    reading=false;
    file.value='';
    for(const [key,input] of Object.entries(fields))input.value=saved[key]||'';
    message('');
    preview();
  }
  function show(open){
    toggle.setAttribute('aria-expanded',String(open));
    $('welcomeSetup').classList.toggle('hidden',!open);
    if(open)$('welcomeSetup').scrollIntoView({block:'nearest'});
  }
  toggle.onclick=()=>show(toggle.getAttribute('aria-expanded')!=='true');
  $('welcomeClose').onclick=()=>show(false);
  $('welcomeUndo').onclick=reset;
  for(const input of Object.values(fields))input.oninput=()=>{if(!reading)message('');preview()};
  $('removePhoto').onclick=()=>{
    ++revision;
    reading=false;
    file.value='';
    photo=null;
    message('保存后将恢复默认背景。');
    preview();
  };
  file.onchange=async()=>{
    const selected=file.files[0];
    if(!selected)return;
    const task=++revision;
    reading=true;
    message('正在处理照片…');
    preview();
    try{
      const jpeg=await preparePhoto(selected);
      if(task!==revision)return;
      photo=jpeg;
      message('照片已就绪，保存后生效。');
    }catch(e){
      if(task===revision){file.value='';message(e.message,true)}
    }finally{
      if(task===revision){reading=false;preview()}
    }
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    if(busy||reading)return;
    const task=++revision;
    busy=true;
    for(const el of form.elements)el.disabled=true;
    message('正在保存…');
    try{
      const result=await api('/api/admin/welcome','POST',{id,...values(),photo});
      if(task!==revision)return;
      saved=result;
      reset();
      message('已保存，欢迎页会自动更新。');
    }catch(e){
      if(task===revision)message(e.message,true);
    }finally{
      busy=false;
      for(const el of form.elements)el.disabled=false;
      preview();
    }
  };
  return {load(entry,settings){id=entry;saved=settings||{};show(false);reset()}};
}
