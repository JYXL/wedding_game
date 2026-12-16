"""Optional real Chromium smoke test; requires Python playwright + Chromium."""
import json, os, subprocess, tempfile, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
port=19786
base=f'http://127.0.0.1:{port}'
secret='money-browser-test-'*3
with tempfile.TemporaryDirectory() as d:
    env={**os.environ,'PUBLIC_ORIGIN':'','LOCAL_MODE':'1','LAN_ORIGIN':base,'HOST':'127.0.0.1','PORT':str(port),'ADMIN_TOKEN':secret,'DATA_DIR':d,'MUSIC_DIR':str(Path(d)/'music')}
    p=subprocess.Popen(['node','server/index.js'],cwd=root,env=env)
    try:
        for _ in range(100):
            try:
                urllib.request.urlopen(base+'/health',timeout=1).close();break
            except OSError:time.sleep(.1)
        else: raise RuntimeError('server unavailable')
        with sync_playwright() as pw:
            browser=pw.chromium.launch(headless=True,**({'executable_path':'/usr/bin/chromium','args':['--no-sandbox','--disable-dev-shm-usage']} if Path('/usr/bin/chromium').exists() else {}))
            admin=browser.new_page();admin.goto(base+'/admin',timeout=8000)
            admin.locator('#secret').fill(secret);admin.locator('#login').click();admin.locator('#manage').wait_for(state='visible')
            admin.locator('.tile.money').click();assert admin.locator('#moneySeconds').input_value()=='45';assert admin.locator('#moneyRounds').input_value()=='3';admin.locator('#moneySeconds').fill('10');admin.locator('#createMoney').click();admin.locator('#control').wait_for(state='visible');aid=admin.locator('#links a').first.get_attribute('href').split('id=')[1]
            screen=browser.new_page();screen.goto(base+'/screen?id='+aid);screen.locator('#title').wait_for(state='visible')
            assert screen.locator('#moneySound, #moneyUnlock').count()==0
            screen.locator('#title').click()
            admin.locator('.tile.money').click()
            toggle=admin.locator('#moneyBgmLiveToggle');assert toggle.get_attribute('aria-pressed')=='true';toggle.click();admin.get_by_text('数钞票游戏声音：关闭（点击开启）',exact=True).wait_for();toggle.click();admin.get_by_text('数钞票游戏声音：开启（点击关闭）',exact=True).wait_for()
            player=browser.new_page(viewport={'width':390,'height':844});player.goto(base+'/play?id='+aid);player.locator('#nickname').fill('smoke guest');player.locator('#consent').check();player.locator('#joinBtn').click();player.locator('#game').wait_for(state='visible')
            admin.get_by_text('加载下一轮',exact=True).click();admin.get_by_text('开始数钞票',exact=True).click();player.locator('.money-countdown').wait_for(state='visible',timeout=4000);pad=player.locator('.money-pad');pad.wait_for(state='visible',timeout=8000);assert abs(pad.bounding_box()['height']/player.evaluate('window.innerHeight')-.6)<.04
            for _ in range(5):
                b=pad.bounding_box();x=b['x']+b['width']/2;y=b['y']+b['height']*.75
                player.mouse.move(x,y);player.mouse.down();player.mouse.move(x,y-85,steps=5);player.mouse.up();player.wait_for_timeout(180)
            player.wait_for_function("document.querySelector('.money-score') && document.querySelector('.money-score').textContent !== '0 喜币'",timeout=5000)
            screen.locator('.money-leader').first.wait_for(state='visible',timeout=5000)
            admin.get_by_text('结束本轮',exact=True).click();player.get_by_text('我的成绩：',exact=False).wait_for(timeout=5000);screen.get_by_text('smoke guest',exact=True).first.wait_for(timeout=5000)
            print('PASS: browser admin, player pointer gesture, leaderboard and settlement')
            browser.close()
    finally:
        p.terminate();p.wait(timeout=10)
