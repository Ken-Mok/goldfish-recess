"""Run the offline game in Chromium with Playwright and a controllable animation clock."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CLOCK = """
(() => {
  let now = 0, queued = [];
  window.requestAnimationFrame = fn => queued.push(fn);
  Object.defineProperty(performance, 'now', {value: () => now});
  window.advance = ms => {
    do {
      const step = Math.min(100, ms);
      now += step;
      ms -= step;
      const tick = queued;
      queued = [];
      for (const fn of tick) fn(now);
    } while (ms > 0);
  };
  window.pads = [];
  Object.defineProperty(navigator, 'getGamepads', {value: () => window.pads});
})();
"""


def make_page(browser, file, width, height, touch=False):
    page = browser.new_page(
        viewport={"width": width, "height": height},
        has_touch=touch, is_mobile=touch, offline=True, reduced_motion="reduce"
    )
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("requestfailed", lambda req: errors.append(req.url[:100]))
    page.on("request", lambda req: errors.append(req.url) if req.url.startswith("http") else None)
    page.add_init_script(CLOCK)
    page.goto((ROOT / file).as_uri())
    page.evaluate("document.fonts.ready")
    page.evaluate("advance(16)")
    assert page.evaluate('document.fonts.check("18px Recess")')
    assert not errors, errors
    return page, errors


def button(page, name, attr=""):
    return page.locator(f'[data-act="{name}"]{attr}:visible').first


def click(page, name, attr=""):
    button(page, name, attr).click(timeout=2500)


def mute(page):
    # The first tap intentionally starts the audio, before a second tap mutes.
    assert page.locator("#sound").get_attribute("aria-label")=="開聲"
    click(page,"sound")
    page.locator('#sound[aria-label="靜音"]').wait_for(timeout=3000)
    click(page,"sound")
    assert page.locator("#sound").get_attribute("aria-label")=="開聲"


def fits(page):
    """Visible controls must be inside the game, even in a letterboxed mobile view."""
    overflow = page.evaluate("""() => {
        const rect = document.querySelector('#arcade').getBoundingClientRect();
        return [...document.querySelectorAll('button, #field')].filter(el=>{
          if(!el.getClientRects().length || el.closest('[inert]')) return false;
          const b=el.getBoundingClientRect();
          const clip = el.closest('.pad,.field') ? el.closest('.console').getBoundingClientRect() : rect;
          const top = document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
          return b.top < clip.top-1 || b.bottom>clip.bottom+1 ||
            b.left < clip.left-1 || b.right>clip.right+1 ||
            (el.matches('button') && !el.contains(top));
        }).map(el=>el.outerHTML.slice(0,110));
    }""")
    assert not overflow, overflow


def press_gamepad(page, n):
    page.evaluate("""n=>{
      const pad={axes:[0,0],buttons:Array.from({length:16},()=>({pressed:false}))};
      window.pads=[pad];
      pad.buttons[n].pressed=true;
      advance(17);
      pad.buttons[n].pressed=false;
      advance(17);
    }""",n)


def stick_point(page, seat, x, y, finger=1):
    box = page.locator(f'.stick[data-seat="{seat}"]').bounding_box(timeout=3000)
    return {"x": box["x"]+box["width"]*(.5+.4*x), "y": box["y"]+box["height"]*(.5+.4*y), "id": finger}


def solo_lights_stick(browser, file):
    """A fine primary pointer must still get a draggable stick in the solo race."""
    page, errors = make_page(browser, file, 1024, 768)
    page.evaluate("""() => {
        const draw=Arena.Screen.prototype.draw;
        Arena.Screen.prototype.draw=function(s){window.board=s;draw.call(this,s)};
        Math.random=()=>.222;
    }""")
    click(page,"solo")
    click(page,"practice")
    click(page,"choose",'[data-id="lights"]')
    rule=page.locator(".brief-rules").inner_text()
    assert "搖桿" in rule and "金幣 1 分" in rule and "大金幣 3 分" in rule
    click(page,"launch")
    page.evaluate("advance(3800)")
    fits(page)
    assert page.locator(".pad").count()==page.locator(".stick.free").count()==1
    assert page.locator(".score.mine span").inner_text()=="1P 你"
    assert sorted(page.locator(".pad [data-bit]").evaluate_all("els=>els.map(el=>+el.dataset.bit)"))==[4,32]
    assert page.evaluate("board.phase==='green'")
    centre=stick_point(page,0,0,0)
    end=stick_point(page,0,.8,.6)
    page.mouse.move(centre["x"],centre["y"])
    page.mouse.down()
    page.mouse.move(end["x"],end["y"])
    page.keyboard.down("Space")
    page.evaluate("advance(100)")
    assert page.evaluate("""() => {
        const p=board.players[0];
        return p.dash>board.tick && Math.abs(p.dir-.8)<.03 && Math.abs(p.dy-.6)<.03;
    }""")
    page.mouse.up()
    page.keyboard.up("Space")
    page.evaluate("advance(60)")
    assert page.evaluate("!board.players[0].dir && !board.players[0].dy")
    assert not page.locator(".stick.tilted,.pad-key.held").count()
    assert not errors, errors
    page.context.close()
    print(file, "Solo traffic lights use one joystick with mouse drag, sprint and release")


def run_party(browser, file):
    page, errors = make_page(browser, file, 1280, 800)
    fits(page)
    mute(page)
    assert page.locator("#sound").get_attribute("aria-label") == "開聲"
    click(page, "help")
    page.keyboard.press("Escape")
    page.keyboard.press("ArrowUp")
    page.keyboard.press("Enter")
    assert page.locator("#dialog-title").inner_text()=="同機多人"
    click(page, "humans",'[data-value="4"]')
    assert not page.locator('[data-act="difficulty"]').count()
    click(page, "swap",'[data-value="2"]')
    assert page.locator(".person").first.inner_text().endswith("波仔")
    click(page, "count",'[data-value="15"]')
    click(page, "begin")
    games = set()
    for n in range(15):
        assert f"第 {n+1} / 15 關" in page.locator("#dialog-title").inner_text()
        fits(page)
        games.add(page.locator(".intro-heading h3").inner_text())
        page.keyboard.press("Enter")
        fits(page)
        if n == 0:
            page.keyboard.press("Escape")
            assert page.locator("#dialog-title").inner_text() == "暫停中"
            page.evaluate("advance(5000)")
            click(page, "resume")
            assert page.locator("#count").inner_text() == "3"
        page.evaluate("advance(2800)")
        for code in ["a", "l", "ArrowUp", "w", "t"]:
            page.keyboard.down(code)
        page.evaluate("advance(200)")
        for code in ["a", "l", "ArrowUp", "w", "t"]:
            page.keyboard.up(code)
        remaining = page.locator("#time").inner_text()
        if page.locator(".timer.bombs").count():
            assert remaining=="1/8"
            assert page.locator(".timer span").inner_text()=="炸彈"
        page.keyboard.press("p")
        page.evaluate("advance(3300)")
        assert page.locator("#time").inner_text() == remaining
        click(page, "leave")
        click(page, "cancel-leave")
        page.keyboard.press("Escape")
        page.evaluate("advance(90000)" if remaining=="1/8" else "advance(55000)")
        assert page.locator(".standing").count() == 4
        fits(page)
        click(page, "next" if n<14 else "final")
    assert len(games)==15
    assert page.locator("#dialog-title").inner_text() == "派對頒獎禮"
    assert page.locator(".winner").count() > 0
    fits(page)
    click(page, "home")
    click(page, "solo")
    assert page.locator(".tag").all_inner_texts()==["1P","電腦","電腦","電腦"]
    click(page,"begin")
    click(page,"launch")
    page.evaluate("advance(2500)")
    assert page.locator(".pad").count()==1
    page.reload()
    page.evaluate("advance(16)")
    assert page.locator("#sound").get_attribute("aria-label") == "開聲"
    click(page, "records")
    assert page.locator(".book-totals b").first.inner_text() == "1"
    assert page.locator(".tile small").count() == 15
    assert all("分" in score for score in page.locator(".tile small").all_inner_texts())
    assert not errors, errors
    page.close()
    print(file, "completed a fifteen-round keyboard party, pause, award and reload")


def run_practice(browser, file, size=(390,844)):
    page, errors=make_page(browser,file,*size,touch=True)
    mute(page)
    page.locator('[data-act="party"]').tap()
    click(page, "humans",'[data-value="4"]')
    fits(page)
    click(page, "practice")
    fits(page)
    click(page, "choose",'[data-id="shells"]')
    fits(page)
    click(page, "launch")
    page.evaluate("advance(2300)")
    fits(page)
    cdp=page.context.new_cdp_session(page)
    points=[stick_point(page,i,-1 if i==0 else 1,0,i+1) for i in range(4)]
    cdp.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":points})
    page.evaluate("advance(420)")
    assert page.locator(".stick.tilted").count()==4
    cdp.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
    page.evaluate("advance(140)")
    assert page.locator(".stick.tilted").count()==0
    scores=[int(n) for n in page.locator(".score strong").all_inner_texts()]
    assert min(scores)>=1, scores
    page.evaluate("advance(41000)")
    assert page.locator("#dialog-title").inner_text()=="練習成績"
    fits(page)
    click(page,"launch")
    page.evaluate("advance(3000); window.dispatchEvent(new Event('blur'))")
    click(page,"leave")
    click(page,"home")
    click(page,"records")
    assert page.locator(".book-totals b").first.inner_text()=="0"
    assert int(page.locator(".tile small").first.inner_text().split()[0])>=max(scores)
    assert not errors, errors
    page.close()
    print(file, size, "four simultaneous touch inputs, replay, blur and exit")


def run_solo(browser, file):
    page, errors=make_page(browser,file,1024,768)
    mute(page)
    assert page.locator("#main-menu button").all_inner_texts()==["一個人玩","連機對戰"]
    press_gamepad(page,0)
    assert page.locator("#dialog-title").inner_text()=="一個人玩"
    assert page.locator(".tag").all_inner_texts()==["1P","電腦","電腦","電腦"]
    assert not page.locator('[data-act="humans"]').count()
    press_gamepad(page,1)
    press_gamepad(page,13)
    press_gamepad(page,0)
    assert page.locator("#dialog-title").inner_text()=="連機對戰"
    assert button(page,"visit-site").is_visible()
    press_gamepad(page,1)
    press_gamepad(page,0)
    press_gamepad(page,13)
    press_gamepad(page,0)
    assert page.locator("#dialog-title").inner_text()=="揀小遊戲"
    click(page,"choose",'[data-id="balloons"]')
    click(page,"launch")
    page.evaluate("advance(2400)")
    page.keyboard.down("ArrowRight")
    page.keyboard.down("Space")
    page.evaluate("advance(1800)")
    assert page.locator(".pad-key.held").count()==2
    page.keyboard.up("ArrowRight")
    page.keyboard.up("Space")
    press_gamepad(page,9)
    assert page.locator("#dialog-title").inner_text()=="暫停中"
    press_gamepad(page,0)
    page.evaluate("advance(41000)")
    click(page,"pick")
    click(page,"choose",'[data-id="math"]')
    click(page,"launch")
    page.evaluate("advance(41000)")
    click(page,"home")
    assert not errors, errors
    page.close()
    print(file, "solo keyboard shortcuts, practice selection and simulated gamepad")


def beach_controls(browser):
    page,errors=make_page(browser,"index.html",390,844,touch=True)
    mute(page)
    page.evaluate("""() => {
        const draw=Arena.Screen.prototype.draw;
        Arena.Screen.prototype.draw=function(s){window.state=s;return draw.call(this,s)};
        Math.random=()=>.222;
    }""")
    click(page,"solo")
    # Keep the loose ball available while the driver checks the other axes.
    click(page,"difficulty",'[data-value="0"]')
    click(page,"practice")
    click(page,"choose",'[data-id="shells"]')
    fits(page)
    click(page,"launch")
    page.evaluate("advance(2300)")
    fits(page)
    assert page.locator(".pad-key").count()==1
    assert page.locator(".stick.free").count()==1
    assert "吹泡泡" in page.locator(".play-hint").inner_text()
    y=page.evaluate("state.players[0].y")
    page.keyboard.down("ArrowUp")
    page.evaluate("advance(330)")
    page.keyboard.up("ArrowUp")
    assert page.evaluate("state.players[0].y")<y-30
    assert page.evaluate("state.players[0].cd") == 0
    page.evaluate("window.pads=[{axes:[0,1],buttons:[]}];advance(400);window.pads=[];advance(20)")
    assert page.evaluate("state.players[0].y")>y
    cdp=page.context.new_cdp_session(page)
    buttons=[stick_point(page,0,.7071,-.7071)]
    cdp.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":buttons})
    page.evaluate("advance(540)")
    assert page.evaluate("state.players[0].hasBall")
    assert page.locator(".action-key .symbol").inner_text()=="掟"
    cdp.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
    page.locator(".action-key").tap()
    page.evaluate("advance(100)")
    assert page.evaluate("state.throws.length===1 && !state.players[0].hasBall")
    # One thumb can steer on a diagonal and slide to the other direction.
    point=stick_point(page,0,-.6,.8)
    cdp.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[point]})
    page.evaluate("advance(35)")
    assert page.evaluate("Math.abs(state.players[0].dir+.6)<.026 && Math.abs(state.players[0].dy-.8)<.026")
    point=stick_point(page,0,-.6,-.8)
    page.evaluate("document.addEventListener('pointermove',()=>window.moved=true,{once:true})")
    cdp.send("Input.dispatchTouchEvent",{"type":"touchMove","touchPoints":[point]})
    page.wait_for_function("()=>window.moved",polling=5,timeout=2000)
    page.evaluate("advance(35)")
    assert page.evaluate("Math.abs(state.players[0].dir+.6)<.026 && Math.abs(state.players[0].dy+.8)<.026")
    cdp.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
    assert not errors,errors
    page.context.close()
    print("Beach keyboard, vertical gamepad axis, diagonal touch, pickup and throw")


def flight_controls(browser):
    page, errors = make_page(browser, "index.html", 1152, 768)
    page.evaluate("""() => {
        const draw=Arena.Screen.prototype.draw;
        Arena.Screen.prototype.draw=function(s){window.board=s;return draw.call(this,s)};
    }""")
    click(page, "party")
    click(page, "humans", '[data-value="4"]')
    click(page, "practice")
    click(page, "choose", '[data-id="flight"]')
    assert "↑" not in page.locator(".panel-brief").inner_text()
    click(page, "launch")
    page.evaluate("advance(2300)")
    fits(page)
    assert page.locator('[data-bit="8"]').count() == 0
    assert page.locator('[data-bit="16"]').count() == 4
    page.locator('.seat-0 [data-bit="16"]').hover()
    page.mouse.down()
    page.keyboard.down("u")
    page.keyboard.down("ArrowUp")
    page.keyboard.down("h")
    page.evaluate("advance(100)")
    assert page.evaluate("""() => {
        const [a,b,c,d] = board.players;
        return a.dy === 1 && b.vy < 0 && c.vy > 0 && d.dir === 1;
    }""")
    page.mouse.up()
    page.evaluate("advance(100)")
    assert page.evaluate("board.players[0].dy === 0")
    assert not errors, errors
    page.context.close()
    print("Four pilots can dive, flap and fly forward independently. Up has no effect.")


def sealed_choices(browser):
    results=[]
    for key in ["a","d"]:
        page,errors=make_page(browser,"index.html",740,390,touch=True)
        mute(page)
        click(page,"party")
        click(page,"humans",'[data-value="4"]')
        click(page,"practice")
        click(page,"choose",'[data-id="memory"]')
        page.evaluate("Math.random=()=>.222")
        click(page,"launch")
        page.evaluate("advance(4700)")
        field="document.getElementById('field').toDataURL()"
        before=page.evaluate(field)
        page.keyboard.down(key)
        page.evaluate("advance(90)")
        draft=page.evaluate(field)
        keys=page.locator(".pad-key.held").count()
        page.keyboard.up(key)
        page.evaluate("advance(3100)")
        reveal=page.evaluate(field)
        results.append((before,draft,reveal,keys))
        assert not errors,errors
        page.context.close()
    left,right=results
    assert left[0]==right[0], "Seeded boards should start identically"
    assert left[1]==right[1], "The answer is visible before the reveal"
    assert left[3]==right[3]==0, "A key highlight reveals a shared answer"
    assert left[2]!=right[2], "The answers should become visible at the reveal"
    print("Shared memory choices look identical until the reveal.")


def prank_controls(browser):
    page,errors=make_page(browser,"index.html",390,844,touch=True)
    mute(page)
    page.evaluate("""() => {
        const draw=Arena.Screen.prototype.draw;
        Arena.Screen.prototype.draw=function(s){window.board=s;draw.call(this,s)};
    }""")
    click(page,"party")
    click(page,"humans",'[data-value="4"]')
    click(page,"practice")
    games=page.evaluate("Recess.catalog.filter(g=>g.prank).map(g=>g.id)")
    assert len(games)==12
    for i,game in enumerate(games):
        click(page,"choose",f'[data-id="{game}"]')
        fits(page)
        click(page,"launch")
        page.evaluate("advance(2400);while(board.phase==='show') advance(50)")
        fits(page)
        assert page.locator(".prank-key").count()==4
        if i%3==0:
            press_gamepad(page,1)
        elif i%3==1:
            page.keyboard.press("e" if page.evaluate("!!board.game.steer") else "s")
        else:
            page.locator(".seat-0 .prank-key").tap()
        page.evaluate("advance(100)")
        assert page.evaluate("board.players[1].incoming?.from")==0,game
        shield=page.locator(".seat-1 .prank-key")
        assert shield.get_attribute("data-state")=="defend",game
        assert "擋" in page.locator("#tag-1").inner_text()
        shield.tap()
        page.evaluate("advance(120)")
        assert page.evaluate("board.players[1].reaction")=="block",game
        assert page.locator(".seat-0 .prank-key").get_attribute("data-state")=="charging"
        page.evaluate("advance(100000)")
        click(page,"pick")
    assert not errors,errors
    page.context.close()
    print("All 12 dedicated prank buttons, visible warnings and touch blocks passed")


def run_tricks(browser):
    for game in ["dragon","buns"]:
        page,errors=make_page(browser,"dist/goldfish-recess.html",360,640,touch=True)
        page.evaluate("""() => {
            // Repeat the same set of targets and obstacles.
            Math.random=()=>9/4294967296;
            const draw=Arena.Screen.prototype.draw;
            Arena.Screen.prototype.draw=function(s){window.board=s;draw.call(this,s);};
        }""")
        click(page,"party")
        click(page,"humans",'[data-value="4"]')
        click(page,"practice")
        click(page,"choose",f'[data-id="{game}"]')
        click(page,"launch")
        page.evaluate("advance(2460)")
        fits(page)
        page.locator('.pad.seat-0 .action-key').tap()
        page.evaluate("advance(120)")
        assert page.locator('.pad.seat-0 .action-key').get_attribute("data-state")=="charging"
        assert page.evaluate("board.players[1].incoming.from")==0
        if game=="dragon":
            button=page.locator('.pad.seat-1 .action-key')
            assert button.get_attribute("data-state")=="defend"
            button.tap()
        else:
            page.keyboard.down("l")
        page.evaluate("advance(920)")
        page.keyboard.up("l")
        result=page.evaluate("board.players[1].reaction")
        assert result==("block" if game=="dragon" else "dodge"),result
        page.evaluate("advance(3800)")
        action=page.locator('.pad.seat-0 .action-key')
        assert page.evaluate("board.tick >= board.players[0].readyAt")
        if game=="buns":
            # Drop a bomb on the player after the cooldown has expired.
            page.evaluate("""() => {
                const {x,y}=board.players[0];
                board.objects.push({type:'bomb',x,y,start:board.tick,land:board.tick+1});
                advance(40);
            }""")
            assert page.evaluate("board.players[0].hurt>0")
            assert action.get_attribute("data-state")=="stun"
        page.evaluate("for(let i=0;i<40 && board.players[0].hurt;i++) advance(50)")
        assert action.get_attribute("data-state")=="ready"
        assert not errors,errors
        page.context.close()
    print("Touch attacks, wave defence, stepping clear of pies and recharging passed.")


if __name__=="__main__":
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            solo_lights_stick(browser,"index.html")
            run_party(browser,"index.html")
            run_party(browser,"dist/goldfish-recess.html")
            run_practice(browser,"dist/goldfish-recess.html")
            run_practice(browser,"index.html",(740,390))
            run_solo(browser,"dist/goldfish-recess.html")
            run_tricks(browser)
            prank_controls(browser)
            beach_controls(browser)
            flight_controls(browser)
            sealed_choices(browser)
        finally:
            browser.close()
