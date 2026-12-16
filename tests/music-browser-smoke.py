"""Exercise local previews with a broken network, then retry a failed upload."""
import io, os, subprocess, tempfile, time, urllib.request, wave
from playwright.sync_api import sync_playwright, expect

base = 'http://127.0.0.1:19787'
secret = os.urandom(32).hex()
audio = io.BytesIO()
with wave.open(audio, 'wb') as out:
    out.setparams((1, 2, 8000, 0, 'NONE', 'NONE'))
    out.writeframes(bytes(8000 * 2 * 12))

with tempfile.TemporaryDirectory() as d:
    env = {**os.environ, 'LOCAL_MODE':'1', 'PUBLIC_ORIGIN':'', 'LAN_ORIGIN':base,
           'HOST':'127.0.0.1', 'PORT':'19787', 'ADMIN_TOKEN':secret, 'DATA_DIR':d, 'MUSIC_DIR':d+'/music'}
    proc = subprocess.Popen(['node','server/index.js'], env=env)
    try:
        for i in range(50):
            try:
                urllib.request.urlopen(base+'/health').close()
                break
            except OSError:
                time.sleep(.1)
        with sync_playwright() as w:
            browser = w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
            page = browser.new_page()
            page.goto(base+'/admin')
            page.fill('#secret',secret)
            page.click('#login')
            page.click('.tile.music')
            uploads = []
            def blocked(route):
                uploads.append(route.request.url)
                route.abort()
            page.route('**/api/admin/music/**', blocked)
            page.set_input_files('#songFile', {'name':'婚礼 试听.wav', 'mimeType':'audio/wav', 'buffer':audio.getvalue()})
            page.fill('#songTitle','测试歌曲')
            page.fill('#songArtist','歌手')
            page.click('#previewSong')
            expect(page.locator('#musicNotice')).to_contain_text('点击播放器')
            assert uploads == [], uploads
            assert page.eval_on_selector('#previewAudio', "e=>e.src.startsWith('blob:') && e.duration===12")
            page.eval_on_selector('#previewAudio', 'e=>e.play()')
            page.check('#confirmed')
            page.click('#saveSong')
            expect(page.locator('#musicNotice')).to_contain_text('重试')
            assert len(uploads)==1 and '/upload?' in uploads[0]
            page.unroute('**/api/admin/music/**')
            page.click('#saveSong')
            expect(page.locator('#musicCount')).to_contain_text('已录入 1 首')
            page.reload()
            page.click('.tile.music')
            page.get_by_text('试听此曲',exact=True).click()
            expect(page.locator('#musicNotice')).to_contain_text('资源已加载')
            assert page.eval_on_selector('#previewAudio', 'e=>e.duration===12')
            print('PASS: network-free preview, failed upload retry and saved song playback')
            browser.close()
    finally:
        proc.terminate()
        proc.wait(timeout=10)
