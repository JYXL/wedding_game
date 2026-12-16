import os, subprocess, time, json, urllib.request, tempfile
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
   a=b.new_page(); a.goto(base+'/admin',timeout=7000);a.locator('#secret').fill(secret);a.locator('#login').click();a.locator('#manage').wait_for();a.locator('summary').first.click();a.locator('#create').click();a.locator('#control').wait_for();aid=a.locator('#activities').input_value();path='/api/activity/'+aid+'/'
   with a.expect_popup() as popup:
    a.get_by_text('打开现场大屏').click()
   s=popup.value
   s.locator('#qrScreen').wait_for()
   players=[]
   for n in range(4):
    x=b.new_page(viewport={'width':390,'height':844});x.goto(base+'/play?id='+aid);x.locator('#nickname').fill('guest'+str(n));x.locator('#consent').check();x.locator('#joinBtn').click();x.locator('#game').wait_for();players.append(x)
   duplicate=b.new_page();duplicate.goto(base+'/play?id='+aid);duplicate.locator('#nickname').fill('guest0');duplicate.locator('#consent').check();duplicate.locator('#joinBtn').click();duplicate.get_by_text('该昵称已被使用，请更换昵称后再加入').wait_for()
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
   b.close()
 finally:
  p.terminate();p.wait(timeout=10)
