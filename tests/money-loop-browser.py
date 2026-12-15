"""Optional offline Chromium Web Audio boundary check; no network or audible playback."""
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
module = (root / 'web/money-audio.js').read_text(encoding='utf-8')
with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True, **({'executable_path': '/usr/bin/chromium', 'args': ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required']} if Path('/usr/bin/chromium').exists() else {}))
    try:
        page = browser.new_page()
        result = page.evaluate('''async (code) => {
          const url = URL.createObjectURL(new Blob([code], {type: 'text/javascript'}));
          try {
            const {backgroundLoop, startBackgroundSource} = await import(url);
            const rate=8000, context=new OfflineAudioContext(1, rate*70, rate);
            const buffer=context.createBuffer(1, rate*37, rate);
            const data=buffer.getChannelData(0);
            data.fill(-0.5,0,rate*5); data.fill(0.25,rate*5,rate*36); data.fill(0.75,rate*36);
            const source=context.createBufferSource();source.buffer=buffer;source.connect(context.destination);
            startBackgroundSource(source,backgroundLoop(buffer.duration,5));
            const rendered=(await context.startRendering()).getChannelData(0);
            const samples=[0,1,30,31.5,32.5,63.5,64.5,69].map(t=>rendered[Math.floor(t*rate)]);
            const expected=[.25,.25,.25,.75,.25,.75,.25,.25];
            if(samples.some((v,i)=>Math.abs(v-expected[i])>0.01)||rendered.some(v=>v<0))throw new Error(JSON.stringify(samples));
            return {samples, loopStart:source.loopStart,loopEnd:source.loopEnd};
          } finally { URL.revokeObjectURL(url); }
        }''', module)
        print('PASS: Chromium OfflineAudioContext loop excludes first five seconds:', result)
        admin_module = (root / 'web/money-bgm-admin.js').read_text(encoding='utf-8')
        preview = page.evaluate('''async (code) => {
          const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
          const {installPreviewLoop}=await import(url);
          const rate=8000, frames=rate*2, bytes=new ArrayBuffer(44+frames*2), d=new DataView(bytes);
          const text=(offset,value)=>[...value].forEach((ch,i)=>d.setUint8(offset+i,ch.charCodeAt(0)));
          text(0,'RIFF');d.setUint32(4,36+frames*2,true);text(8,'WAVE');text(12,'fmt ');
          d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,rate,true);d.setUint32(28,rate*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);text(36,'data');d.setUint32(40,frames*2,true);
          const audio=new Audio(), media=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
          audio.muted=true;audio.src=media;
          try {
            await new Promise((resolve,reject)=>{audio.onloadedmetadata=resolve;audio.onerror=reject;});
            const positions=[];
            const loop=installPreviewLoop(audio,()=>0.5);
            loop.seek();audio.playbackRate=4;
            await new Promise((resolve,reject)=>{
              const timer=setTimeout(()=>reject(new Error('preview loop timeout')),8000);
              audio.addEventListener('ended',()=>{positions.push(audio.currentTime);if(positions.length===3){clearTimeout(timer);audio.pause();resolve();}});
              audio.play().catch(reject);
            });
            if(positions.some(x=>Math.abs(x-.5)>.02))throw new Error(JSON.stringify(positions));
            return positions;
          }finally{audio.pause();audio.removeAttribute('src');audio.load();URL.revokeObjectURL(media);URL.revokeObjectURL(url)}
        }''', admin_module)
        print('PASS: Chromium HTMLAudioElement preview restarts at selected position:', preview)
    finally:
        browser.close()
