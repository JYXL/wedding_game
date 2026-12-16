"""Optional offline Chromium Web Audio boundary check; no network or audible playback."""
import base64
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
        bounded = page.evaluate('''async code => {
          const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
          try {
            const {createSound}=await import(url);
            const rate=8000,ctx=new OfflineAudioContext(1,rate*10,rate);
            const buffer=ctx.createBuffer(1,rate*12,rate);
            const samples=buffer.getChannelData(0);
            samples.fill(-.5);
            samples.fill(.25,5*rate,6*rate);
            samples.fill(.75,6*rate,7.5*rate);
            const original=window.AudioContext,fetch=window.fetch;
            try {
              window.AudioContext=class {
                state='running';destination=ctx.destination;
                createGain(){return ctx.createGain()}
                createBufferSource(){return ctx.createBufferSource()}
                async decodeAudioData(){return buffer}
              };
              window.fetch=async()=>new Response('');
              const sound=createSound(['bgm']);
              sound.setBackgroundStart(5);
              sound.setBackgroundEnd(7.5);
              await sound.unlock();
              sound.background();
              const output=(await ctx.startRendering()).getChannelData(0);
              if(output.some((sample,i)=>Math.abs(sample-(i%(rate*2.5)<rate ? .25 : .75)*.65)>.001))
                throw Error('Samples outside selected [5, 7.5) interval');
              return output.length/(rate*2.5);
            } finally {window.AudioContext=original;window.fetch=fetch}
          } finally {URL.revokeObjectURL(url)}
        }''',module)
        print('PASS: four sample-checked loops of [5, 7.5):',bounded)
        # The bundled MP3 has about three seconds of encoded silence after the music.
        music = base64.b64encode((root/'web/audio/wedding-bgm.mp3').read_bytes()).decode()
        levels = page.evaluate('''async ([code,mp3]) => {
          const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
          try {
            const {createSound}=await import(url);
            const context=new OfflineAudioContext(1,44100*75,44100);
            const bytes=Uint8Array.from(atob(mp3),c=>c.charCodeAt(0));
            const original=window.AudioContext,fetch=window.fetch;
            try {
              // Drive the real sound player with a deterministic render clock.
              window.AudioContext=class {
                state='running';destination=context.destination;
                createGain(){return context.createGain()}
                createBufferSource(){return context.createBufferSource()}
                decodeAudioData(data){return context.decodeAudioData(data)}
              };
              window.fetch=async()=>new Response(bytes);
              const sound=createSound(['bgm']);
              sound.setBackgroundStart(5);
              if(!await sound.unlock())throw Error('music unavailable');
              sound.background();
              const data=(await context.startRendering()).getChannelData(0);
              const levels=[0,30,31,59,60,61,72].map(t=>{
                const part=data.subarray(44100*t,44100*(t+.5));
                return Math.sqrt(part.reduce((sum,v)=>sum+v*v,0)/part.length);
              });
              if(levels.some(level=>level<.001))throw Error('Silent loop: '+JSON.stringify(levels));
              return levels;
            } finally {window.AudioContext=original;window.fetch=fetch}
          } finally {URL.revokeObjectURL(url)}
        }''', [module,music])
        print('PASS: bundled MP3 audible across two loops:', [round(v,3) for v in levels])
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
