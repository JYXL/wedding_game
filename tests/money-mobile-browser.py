"""Run the real player offline with a fixed round and Chromium touch input."""
from pathlib import Path
from playwright.sync_api import sync_playwright

web = Path(__file__).resolve().parents[1] / 'web'
round_state = dict(id='one', start=0, deadline=45000, myScore=0)
state = dict(mode='money', name='数钞票', number=1, total=3, id='test', phase='ACTIVE',
             rules=dict(denomination=10000), mine=[], now=1000, round=round_state,
             moneyAudio=dict(enabled=False))


def respond(route):
    path = route.request.url.split('?')[0].split('/')[-1]
    if path == 'state':
        route.fulfill(json=state)
    elif path == 'swipe':
        batch = route.request.post_data_json
        assert batch['roundId'] == round_state['id']
        round_state['myScore'] += batch['count']
        route.fulfill(json=dict(result='OK', score=round_state['myScore'], accepted=batch['count']))
    else:
        route.fulfill(path=web / path)


def check_layout(page):
    page.evaluate("""() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const pad = rect('.money-pad'), note = rect('.money-note'), arrow = rect('.money-arrow');
      if (pad.top < 0 || pad.bottom > innerHeight || pad.left < 0 || pad.right > innerWidth ||
          note.left < pad.left || note.right > pad.right || note.top < pad.top ||
          note.bottom + 15 > arrow.top || arrow.bottom > pad.bottom ||
          Math.abs(note.width / note.height - 1.6) > .01)
        throw Error(JSON.stringify({pad, note, arrow}));
      for (const child of document.querySelector('.money-note').children) {
        const r = child.getBoundingClientRect();
        if(r.top < note.top || r.bottom > note.bottom || r.left < note.left || r.right > note.right)
          throw Error('Bill text outside note');
      }
    }""")


def run(browser):
    page = browser.new_page(is_mobile=True, has_touch=True, viewport=dict(width=390, height=844))
    page.add_init_script("localStorage.setItem('wg-token-test','guest')")
    page.route('**/*', respond)
    page.goto('http://localhost/play.html?id=test')
    pad = page.locator('.money-pad')
    pad.wait_for(timeout=3000)
    cdp = page.context.new_cdp_session(page)

    def touch(event, *points):
        cdp.send('Input.dispatchTouchEvent', dict(type=event, touchPoints=list(points)))

    def drag(up, dx=0):
        area = pad.bounding_box()
        x, y = area['x'] + area['width'] / 2, area['y'] + area['height'] * .65
        touch('touchStart', dict(x=x, y=y))
        touch('touchMove', dict(x=x+dx, y=y-up))

    for w, h in [(320, 568), (568, 320), (640, 260), (375, 480), (390, 844),
                 (844, 390), (430, 932), (932, 430)]:
        page.set_viewport_size(dict(width=w, height=h))
        page.evaluate('() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
        check_layout(page)
        drag(100)
        page.wait_for_function("""() => document.querySelector('.money-note').getBoundingClientRect().top
            < document.querySelector('.money-next').getBoundingClientRect().top""", timeout=1500)
        check_layout(page)
        touch('touchCancel')

    for dy, dx in [(0, 0), (15, 0), (-45, 0), (35, 105)]:
        drag(dy, dx)
        touch('touchEnd')
    drag(80)
    page.set_viewport_size(dict(width=390, height=844))
    page.wait_for_timeout(150)
    touch('touchEnd')
    page.wait_for_timeout(450)
    assert round_state['myScore'] == 0
    for _ in range(10):
        drag(85)
        touch('touchEnd')
    page.wait_for_function("document.querySelector('.money-status').textContent === '已确认 10 张'", timeout=2500)
    assert page.evaluate('scrollY') == 0
    page.emulate_media(reduced_motion='reduce')
    drag(85)
    touch('touchEnd')
    assert page.locator('.money-note').evaluate('n => !n.getAnimations().length && !n.style.transform')
    page.wait_for_function("document.querySelector('.money-status').textContent === '已确认 11 张'", timeout=2500)
    print('PASS: bill bounds, touch tracking, cancellation, rotation, rapid swipes and reduced motion')


with sync_playwright() as pw:
    executable = '/usr/bin/chromium'
    browser = pw.chromium.launch(headless=True, executable_path=executable if Path(executable).exists() else None)
    try:
        run(browser)
    finally:
        browser.close()
