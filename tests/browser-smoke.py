import os, subprocess, time, json, urllib.request, tempfile, io, wave
from playwright.sync_api import sync_playwright
base='http://127.0.0.1:19782'; secret='a'*64
with tempfile.TemporaryDirectory() as d:
 p=subprocess.Popen(['node','server/index.js'],env={**os.environ,'LOCAL_MODE':'1','PUBLIC_ORIGIN':'','LAN_ORIGIN':base,'HOST':'127.0.0.1','PORT':'19782','ADMIN_TOKEN':secret,'DATA_DIR':d},stdout=subprocess.DEVNULL)
 def req(path, data=None, token=secret):
  return json.load(urllib.request.urlopen(urllib.request.Request(base+path, data=json.dumps(data).encode() if data is not None else None,headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'})))
 try:
  for i in range(40):
   try: req('/health');break
   except Exception: time.sleep(.1)
  with sync_playwright() as w:
   b=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
   a=b.new_page(); a.goto(base+'/admin',timeout=7000);a.locator('#secret').fill(secret);a.locator('#login').click();a.locator('#manage').wait_for();aid=a.locator('#links a').first.get_attribute('href').split('id=')[1];path='/api/activity/'+aid+'/'
   a.context.add_init_script('''window.bells=0;
     const start=OscillatorNode.prototype.start;
     OscillatorNode.prototype.start=function(...args){window.bells++;return start.apply(this,args)}''')
   with a.expect_popup() as popup:
    a.get_by_text('打开现场大屏').click()
   s=popup.value
   s.locator('#qrScreen').wait_for()
   assert '/play?id=' not in s.locator('body').inner_text()
   qr=s.locator('#qrScreen').get_attribute('src')
   s.locator('#title').click()
   a.click('#welcomeToggle')
   a.fill('#groom','小宇')
   a.fill('#bride','小雅')
   a.fill('#weddingDate','2028-02-29')
   a.fill('#greeting','很高兴见到你')
   a.set_input_files('#weddingPhoto',{'name':'photo.png','mimeType':'image/png','buffer':s.screenshot()})
   a.locator('#welcomePreview.with-photo').wait_for()
   a.click('#welcomeSave')
   s.locator('#screenHeading.with-photo').wait_for()
   s.get_by_text('很高兴见到你').wait_for()
   assert s.locator('#title').text_content()=='小宇&小雅'
   assert s.locator('#stats').text_content().split('  ·  ')==['2028','02','29']
   assert s.locator('#qrScreen').get_attribute('src')==qr
   a.reload()
   a.click('#welcomeToggle')
   a.locator('#welcomePreview.with-photo').wait_for()
   assert a.input_value('#groom')=='小宇'
   a.click('#removePhoto')
   for field in ['groom','bride','weddingDate','greeting']:
    a.fill('#'+field,'')
   a.click('#welcomeSave')
   s.get_by_text('今天，和我们一起庆祝').wait_for()
   assert not s.locator('#screenHeading .portrait').is_visible()
   a.click('#welcomeClose')
   print('PASS: wedding profile preview, photo, QR, reload and removal')
   players=[]
   for n in range(4):
    x=b.new_page(viewport={'width':390,'height':844});x.goto(base+'/play?id='+aid);x.locator('#nickname').fill('guest'+str(n));x.locator('#consent').check();x.locator('#joinBtn').click();x.locator('#game').wait_for();players.append(x)
   duplicate=b.new_page();duplicate.goto(base+'/play?id='+aid);duplicate.locator('#nickname').fill('guest0');duplicate.locator('#consent').check();duplicate.locator('#joinBtn').click();duplicate.get_by_text('该昵称已被使用，请更换昵称后再加入').wait_for()
   players[0].get_by_text('guest0，欢迎入场！').wait_for()
   assert a.locator('input[id$="Capacity"], #capacity').count()==0
   a.locator('.tile.emoji').click()
   assert a.input_value('#questionCount')=='5'
   a.fill('#questionCount','2');a.locator('#create').click()
   a.get_by_text('随机2题',exact=False).wait_for()
   a.get_by_text('4/300 人已入场',exact=False).wait_for();a.get_by_role('button',name='加载下一题').click();a.get_by_role('button',name='开始抢答').click()
   correct=req(path+'state')['round']['answers'][0];x=players[0];x.locator('#typed').wait_for();x.locator('#typed').fill('错误');x.get_by_role('button',name='⚡ 立即抢答').click();x.get_by_text('❌ 答案错误！请重新输入，再试一次。').wait_for();assert x.locator('#typed').input_value()=='';time.sleep(.5)
   s.get_by_text('抢答进行中',exact=True).wait_for()
   assert '正确答案' not in s.locator('#roundView').inner_text()
   for x in players:
    x.locator('#typed').fill(correct);x.get_by_role('button',name='⚡ 立即抢答').click();x.locator('#answerFeedback').wait_for()
   assert req(path+'state')['phase']=='ACTIVE';a.get_by_role('button',name='结束本轮').click();s.get_by_text('正确答案：'+correct).wait_for();assert s.locator('.podium-item').count()==3
   for x in [s,*players]:
    text=x.locator('body').inner_text();assert '人已入场' not in text and '剩余' not in text and 'YU & LAO WEDDING GAMES' in text
   print('PASS: Chromium admin / 4 mobile viewport clients / duplicate / wrong clears / manual stop / screen 3 winners')
   a.on('dialog',lambda dialog:dialog.accept())
   def finish_game():
    a.get_by_role('button',name='结束活动').click()
    a.locator('#control').wait_for(state='hidden')
    s.get_by_text('今天，和我们一起庆祝').wait_for()
    players[0].get_by_text('guest0，欢迎入场！').wait_for()
    assert '婚礼礼品' in players[0].locator('#mine').inner_text()
    assert s.locator('#qrScreen').get_attribute('src')==qr
   finish_game()
   # Feed the host a local fixture so switching modes has no network dependency.
   audio=io.BytesIO()
   with wave.open(audio,'wb') as out:
    out.setparams((1,2,8000,0,'NONE','NONE'));out.writeframes(bytes(8000*2*12))
   upload=a.request.post(base+'/api/admin/music/upload?name=demo.wav',data=audio.getvalue())
   for i in range(3):
    req('/api/admin/songs',dict(title='测试歌曲'+str(i),artist='歌手',kind='local',platform='local',source=upload.json()['source'],durationMs=12000,confirmed=True))
   a.click('.tile.music')
   assert a.input_value('#songCount')=='3'
   a.fill('#songCount','1');a.click('#createMusic')
   a.get_by_text('随机1首',exact=False).wait_for()
   players[0].get_by_text('听歌识曲',exact=True).wait_for()
   a.get_by_role('button',name='加载下一题').click()
   a.get_by_text('歌曲已就绪',exact=False).wait_for()
   a.get_by_role('button',name='开始抢答').click()
   players[3].get_by_placeholder('输入歌曲名称').wait_for()
   a.get_by_role('button',name='结束本轮').click()
   a.get_by_text('本轮无人中奖').wait_for()
   finish_game()
   a.click('.tile.money');a.click('#createMoney')
   players[3].get_by_text('向上滑动钞票',exact=False).wait_for()
   assert s.locator('#qrScreen').get_attribute('src')==qr
   finish_game()
   a.click('.tile.lottery');a.fill('#lotterySlots','1');a.click('#createLottery')
   a.get_by_text('可抽 1 人',exact=False).wait_for()
   players[0].get_by_text('本场已获奖',exact=False).wait_for()
   players[3].get_by_text('已加入抽奖',exact=False).wait_for()
   a.get_by_role('button',name='开始抽奖').click()
   s.bring_to_front()
   s.locator('.lottery-card').wait_for()
   assert s.locator('.lottery-card strong').inner_text()=='guest3'
   s.wait_for_function('window.bells>0')
   bells=s.evaluate('window.bells')
   assert s.locator('#qrScreen').get_attribute('src')==qr
   assert s.locator('#qrScreen').evaluate('e=>e.getBoundingClientRect().top<100 && e.getBoundingClientRect().right>innerWidth-100')
   players[3].reload()
   players[3].locator('#mine').get_by_text('红包',exact=False).wait_for()
   s.wait_for_timeout(1500)
   assert s.evaluate('window.bells')==bells
   a.click('.tile.lottery');a.click('#createLottery')
   a.get_by_text('可抽 0 人',exact=False).wait_for()
   assert a.get_by_role('button',name='开始抽奖').is_disabled()
   print('PASS: same QR and guest sessions, winner exclusion, single chime, refresh, empty pool')
   b.close()
 finally:
  p.terminate();p.wait(timeout=10)
