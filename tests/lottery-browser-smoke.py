import csv, os, subprocess, time, tempfile, urllib.request
from playwright.sync_api import sync_playwright, expect

base = 'http://127.0.0.1:19785'
secret = os.urandom(32).hex()
errors = []
with tempfile.TemporaryDirectory() as d:
    env = {**os.environ,'LOCAL_MODE':'1','PUBLIC_ORIGIN':'','LAN_ORIGIN':base,'HOST':'127.0.0.1','PORT':'19785','ADMIN_TOKEN':secret,'DATA_DIR':d}
    proc = subprocess.Popen(['node','server/index.js'],env=env)
    try:
        for i in range(50):
            try:
                urllib.request.urlopen(base+'/health')
                break
            except OSError:
                time.sleep(.1)
        with sync_playwright() as w:
            b=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
            def page(url,width=1280,height=800):
                p=b.new_page(viewport={'width':width,'height':height})
                p.on('pageerror',lambda e:errors.append(str(e)))
                p.set_default_timeout(7500)
                p.goto(base+url)
                return p
            a=page('/admin')
            a.on('dialog',lambda dialog:dialog.accept())
            a.fill('#secret',secret)
            a.click('#login')
            a.click('.tile.lottery')
            a.fill('#lotterySlots','4')
            for i,(name,qty) in enumerate([('双喜礼盒',2),('鲜花',3)]):
                a.click('#addGift')
                a.locator('[name=giftName]').nth(i).fill(name)
                a.locator('[name=quantity]').nth(i).fill(str(qty))
            assert a.is_disabled('#createLottery')
            a.locator('[name=quantity]').last.fill('1')
            expect(a.locator('#lotterySummary')).to_contain_text('红包 1 个')
            a.click('#createLottery')
            draw=a.get_by_role('button',name='开始抽奖')
            expect(draw).to_be_disabled()
            aid=a.locator('#links a').first.get_attribute('href').split('id=')[1]
            screen=page('/screen?id='+aid,1366,768)
            screen.wait_for_selector('#qrScreen')
            guests={}
            for name in ['小林','七月','大树','阿河']:
                p=page('/play?id='+aid,375,812)
                p.fill('#nickname',name)
                p.check('#consent')
                p.click('#joinBtn')
                expect(p.locator('#roundView')).to_contain_text('已加入抽奖')
                guests[name]=p
            path='/api/activity/'+aid+'/'
            assert p.request.post(base+path+'control/draw',data={}).status==401
            draw.click()
            expect(screen.locator('#roundView')).to_contain_text('正在抽奖')
            expect(screen.locator('.lottery-card')).to_have_count(4)
            assert screen.locator('.redPacket').count()==1
            assert screen.locator('.gift').count()==3
            for card in screen.locator('.lottery-card').all():
                name=card.locator('strong').inner_text()
                label=card.locator('span').inner_text()
                client=guests[name]
                expect(client.locator('#mine')).to_contain_text(label)
                assert client.locator('#answers').inner_text()==''
                assert client.evaluate('document.documentElement.scrollWidth<=innerWidth')
            expect(a.locator('#winners button')).to_have_count(4)
            first=a.locator('#winners tr').nth(1)
            who=first.locator('td').nth(3).inner_text()
            first.locator('button').click()
            expect(guests[who].locator('#mine')).to_contain_text('已领取')
            with a.expect_download() as dl:
                a.click('#export')
            with open(dl.value.path(),encoding='utf-8-sig') as f:
                rows=list(csv.reader(f))
                assert len(rows)==5 and rows[1][3:6]==[who,'婚礼礼品','双喜礼盒'] and rows[1][-1]=='是' and rows[4][4]=='红包',rows
            a.get_by_role('button',name='结束活动').click()
            expect(a.locator('#actions button')).to_have_count(0)
            expect(a.locator('#control')).to_be_hidden()
            expect(screen.locator('#title')).to_have_text('欢迎参加我们的婚礼')
            expect(guests[who].locator('#roundView')).to_contain_text('欢迎入场')
            expect(guests[who].locator('#mine')).to_contain_text('已领取')
            screen.reload()
            expect(screen.locator('#title')).to_have_text('欢迎参加我们的婚礼')
            expect(screen.locator('#qrScreen')).to_be_visible()
            expect(screen.locator('.lottery-card')).to_have_count(0)
            assert not errors,errors
            print('PASS: validation, screen, four participants, exact prize labels, claim, export, finish and refresh')
            b.close()
    finally:
        proc.terminate()
        proc.wait(timeout=10)
