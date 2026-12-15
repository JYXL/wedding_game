"""Build original offline sound assets. Optional build tools: numpy, espeak, ffmpeg."""
from pathlib import Path
import numpy as np, subprocess, tempfile, wave, shutil
ROOT=Path(__file__).resolve().parents[1]; OUT=ROOT/'web/audio'; OUT.mkdir(exist_ok=True)
SR=22050; rng=np.random.default_rng(71)
def encode(name, samples):
    with tempfile.TemporaryDirectory() as d:
        f=Path(d)/'in.wav'
        with wave.open(str(f),'wb') as w:
            w.setparams((1,2,SR,0,'NONE','not compressed')); w.writeframes((np.clip(samples,-1,1)*32767).astype('<i2').tobytes())
        subprocess.run(['ffmpeg','-loglevel','error','-y','-i',str(f),'-codec:a','libmp3lame','-q:a','4',str(OUT/f'{name}.mp3')],check=True)
# English spoken cues, not music samples. Fixed timing, no OS speech dependency at runtime.
for cue, word in [('ready','Ready'),('three','Three'),('two','Two'),('one','One')]:
    with tempfile.TemporaryDirectory() as d:
        f=Path(d)/'voice.wav'; subprocess.run(['espeak','-v','en-us','-s','175','-p','47','-a','105','-w',str(f),word],check=True)
        subprocess.run(['ffmpeg','-loglevel','error','-y','-i',str(f),'-af','atrim=duration=0.82,afade=t=out:st=0.76:d=0.06','-codec:a','libmp3lame','-q:a','4',str(OUT/f'{cue}.mp3')],check=True)
# Original short paper flick: shaped filtered noise with two crisp attacks.
t=np.arange(int(SR*.16))/SR; noise=rng.standard_normal(len(t)); high=np.diff(noise,prepend=0); envelope=np.exp(-t*30)*(1-np.exp(-t*220)); cash=.21*high*envelope + .10*np.sin(2*np.pi*740*t)*np.exp(-t*65); encode('cash',cash)
# Original 8-bar instrumental ostinato (144 BPM), percussion and synth pulse.
beat=60/144; length=32*beat; bg=np.zeros(round(length*SR))
def add(start,x):
    k=round(start*SR); n=min(len(x),len(bg)-k)
    if n>0:bg[k:k+n]+=x[:n]
def tone(freq,dur,amp):
    t=np.arange(round(dur*SR))/SR; env=(1-np.exp(-t*100))*np.exp(-t*7)*np.minimum(1,(dur-t)/.025); return amp*(np.sin(2*np.pi*freq*t)+.25*np.sin(4*np.pi*freq*t))*env
bass=[55,55,65.406,49]; motif=[220,261.626,329.628,261.626,246.942,293.665,349.228,293.665]
for i in range(32):
    t=np.arange(round(.20*SR))/SR; add(i*beat,.29*np.sin(2*np.pi*(48*t+34*(1-np.exp(-t*28))/28))*np.exp(-t*22)); add(i*beat,tone(bass[(i//8)%4],beat*.92,.19))
    for j in range(2):
        t=np.arange(round(.085*SR))/SR; n=rng.standard_normal(len(t)); add((i+j/2)*beat,.045*np.diff(n,prepend=0)*np.exp(-t*65)); add((i+j/2)*beat,tone(motif[(i*2+j)%len(motif)]*(1 if i<24 else 2),beat*.46,.09))
    if i%2==1:
        t=np.arange(round(.14*SR))/SR; add(i*beat,.085*rng.standard_normal(len(t))*np.exp(-t*35))
# Tiny seam fade; loop uses decoded buffer, no network while playing.
n=int(.012*SR); bg[:n]*=np.linspace(0,1,n); bg[-n:]*=np.linspace(1,0,n); encode('rush',bg)
shutil.copyfile(OUT/'cash.mp3',ROOT/'miniprogram/assets/cash.mp3')
