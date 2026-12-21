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


def stick_point(page, x, y, finger=1):
    box = page.locator('.stick').bounding_box(timeout=3000)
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
    centre=stick_point(page,0,0)
    end=stick_point(page,.8,.6)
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


def run_party(browser, file, count=18):
    page, errors = make_page(browser, file, 1280, 800)
    fits(page)
    mute(page)
    assert page.locator("#sound").get_attribute("aria-label") == "開聲"
    assert page.locator("#main-menu button").all_inner_texts()==["一個人玩","連機對戰"]
    assert not page.locator('#party,[data-act="party"],[data-act="humans"]').count()
    for selector in ('meta[name="description"]','meta[property="og:description"]'):
        description=page.locator(selector).get_attribute("content")
        assert "十八款" in description and "同機" not in description
    click(page, "help")
    assert "同機" not in page.locator("#dialog").inner_text()
    assert page.locator(".key-list>div").count()==1
    assert page.locator(".key-list kbd").all_inner_texts()==["W A S D","空白","E"]
    page.keyboard.press("Escape")
    page.keyboard.press("ArrowUp")
    page.keyboard.press("Enter")
    assert page.locator("#dialog-title").inner_text()=="連機對戰"
    page.keyboard.press("Escape")
    page.keyboard.press("Enter")
    assert page.locator("#dialog-title").inner_text()=="一個人玩"
    assert page.locator('[data-act="difficulty"]').count()==3
    assert not page.locator('[data-act="humans"]').count()
    page.evaluate("""() => {
        const draw=Arena.Screen.prototype.draw;
        Arena.Screen.prototype.draw=function(s){window.board=s;return draw.call(this,s)};
    }""")
    page.locator('.person').nth(2).focus()
    page.keyboard.press("Enter")
    assert page.locator(".person").first.inner_text().endswith("波仔")
    assert page.locator('.person[aria-pressed="true"]:focus').count()==1
    assert page.locator('[data-act="count"]').evaluate_all("els=>els.map(e=>+e.dataset.value)")==[3,5,9,15,18]
    page.evaluate("Math.random=()=>4/4294967296")
    click(page, "count",f'[data-value="{count}"]')
    click(page, "begin")
    roster = page.evaluate("Recess.catalog.map(({id,title,quiz,seconds})=>({id,title,quiz,seconds}))")
    by_title = {g["title"]: g for g in roster}
    games = set()
    bests = {}
    stars = [0]*4
    for n in range(count):
        assert page.locator("#dialog-title").inner_text() == f"第 {n+1} / {count} 關"
        fits(page)
        game = by_title[page.locator(".intro-heading h3").inner_text()]
        game_id = game["id"]
        assert game_id not in games
        games.add(game_id)
        page.keyboard.press("Enter")
        fits(page)
        assert page.locator(".score").count()==4
        if game.get("quiz"):
            assert page.locator(".quiz-pad button").count()==3
            assert page.locator(".score.mine span").inner_text()=="1P 你"
            assert page.locator(".quiz-question").inner_text()==""
        else:
            assert page.locator(".pad").count()==1
            assert page.evaluate("board.players.map(p=>p.cpu)")==[False,True,True,True]
        if n == 0:
            page.keyboard.press("Escape")
            assert page.locator("#dialog-title").inner_text() == "暫停中"
            page.evaluate("advance(5000)")
            click(page, "resume")
            assert page.locator("#count").inner_text() == "3"
        page.evaluate("advance(2800)")
        keys = ["Space"] if game.get("quiz") else ["a", "ArrowUp", "Space"]
        for code in keys:
            page.keyboard.down(code)
        page.evaluate("advance(200)")
        for code in keys:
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
        # Use the actual game length as a bound. The quiz alone can take 112 s.
        limit = 112 if game.get("quiz") else 90 if game_id=="parcel" else 55
        for _ in range((limit*2+2)//3):
            if page.evaluate("advance(1500);!!document.querySelector('.panel-result')"):
                break
        assert page.locator(".panel-result").is_visible(), game_id
        scores=[int(page.locator(f".standing.seat-{i} strong").inner_text().split()[0]) for i in range(4)]
        bests[game_id]=scores[0]
        stars=[total+4-sum(other>score for other in scores) for total,score in zip(stars,scores)]
        for i,total in enumerate(stars):
            assert page.locator(f".standing.seat-{i} .prize small").inner_text()==f"共 {total} 粒"
        fits(page)
        click(page, "next" if n<count-1 else "final")
    assert len(games)==count
    if count==18:
        assert games=={g["id"] for g in roster}
    for i,total in enumerate(stars):
        assert page.locator(f".standing.seat-{i} strong").inner_text()==f"{total} 粒星"
    assert page.locator(".standing.winner").count()==stars.count(max(stars))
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
    for game in roster:
        game_id=game["id"]
        expected=f"{bests[game_id]} 分" if game_id in bests else "未有紀錄"
        assert page.locator(f'.tile[data-id="{game_id}"] small').inner_text()==expected
    assert not errors, errors
    page.close()
    print(file, f"completed {count} keyboard rounds with matching points, stars and reloaded records", flush=True)


def tied_ceremony(browser):
    page, errors=make_page(browser,"index.html",390,844,touch=True)
    try:
        # This three-round draw contains the three quizzes. Idle controls
        # let two computer classmates earn equal overall stars.
        page.evaluate("Math.random=()=>38704/4294967296")
        click(page,"solo")
        click(page,"begin")
        for index in range(3):
            click(page,"launch")
            page.evaluate("advance(2310)")
            for _ in range(75):
                if page.evaluate("advance(1500);!!document.querySelector('.panel-result')"):
                    break
            assert page.locator(".panel-result").is_visible()
            click(page,"next" if index<2 else "final")
        assert page.locator(".champ").get_by_text("並列冠軍！").is_visible()
        assert page.locator(".standing.winner strong").all_inner_texts()==["12 粒星","12 粒星"]
        assert page.locator(".standing.seat-0 strong").inner_text()=="3 粒星"
        assert page.evaluate("JSON.parse(localStorage.getItem('goldfish-recess.v1')).won")==0
        fits(page)
        assert not errors, errors
        print("Three-round quiz party showed both joint champions with twelve stars.",flush=True)
    finally:
        page.context.close()


def catalogue_layout(browser, file):
    for width, height in ((320,480),(568,260),(844,390),(1280,800)):
        page, errors = make_page(browser,file,width,height,touch=width<900)
        try:
            page.evaluate("""() => {
                const scores=Object.fromEntries(Recess.catalog.map(({id},i)=>[id,100+i]));
                localStorage.setItem('goldfish-recess.v1',JSON.stringify({scores,played:2,won:1}));
            }""")
            page.reload()
            page.evaluate("advance(20)")
            roster=page.evaluate("Recess.catalog.map(g=>g.id)")
            panel=page.locator("#dialog")
            click(page,"records")
            assert page.locator(".tile").evaluate_all("els=>els.map(e=>e.dataset.id)")==roster
            assert page.locator(".tile small").all_inner_texts()==[f"{100+i} 分" for i in range(18)]
            assert not page.locator("button.tile,.tile[tabindex]").count()
            assert page.locator(".book-totals b").all_inner_texts()==["2","1"]
            if panel.evaluate("p=>p.scrollHeight>p.clientHeight+1"):
                page.keyboard.press("ArrowDown")
                assert panel.evaluate("p=>p.scrollTop>0")
                press_gamepad(page,12)
                assert panel.evaluate("p=>p.scrollTop===0")
                rect=panel.bounding_box()
                page.mouse.move(rect["x"]+rect["width"]/2,rect["y"]+rect["height"]/2)
                page.mouse.wheel(0,rect["height"]*2)
                page.wait_for_function("document.querySelector('#dialog').scrollTop>0", polling=50, timeout=2500)
            bottom=page.locator(".tile").last
            bottom.scroll_into_view_if_needed()
            assert bottom.evaluate("""tile=>{
                const t=tile.getBoundingClientRect(),p=tile.closest('#dialog').getBoundingClientRect();
                return t.top>=p.top && t.bottom<=p.bottom;
            }""")
            assert_tile_text(page)
            assert_catalogue_font(page,".tile:last-child small")
            click(page,"home")
            click(page,"solo")
            click(page,"practice")
            tiles=page.locator("button.tile")
            assert tiles.evaluate_all("els=>els.map(e=>e.dataset.id)")==roster
            assert_tile_text(page)
            assert_catalogue_font(page,".tile:first-child span")
            columns=page.locator(".games-grid").evaluate("el=>getComputedStyle(el).gridTemplateColumns.split(' ').length")
            tiles.first.focus()
            for game in roster:
                assert page.locator(".tile:focus").get_attribute("data-id")==game
                page.keyboard.press("ArrowRight")
            assert page.locator("[data-act='setup']:focus").count()==1
            page.keyboard.press("ArrowRight")
            assert page.locator(".tile:focus").get_attribute("data-id")==roster[0]
            for game in roster:
                assert page.locator(".tile:focus").get_attribute("data-id")==game
                press_gamepad(page,15)
            assert page.locator("[data-act='setup']:focus").count()==1
            tiles.last.focus()
            press_gamepad(page,13)
            assert page.locator(".tile:focus").get_attribute("data-id")==roster[17%columns]
            press_gamepad(page,12)
            assert page.locator(".tile:focus").get_attribute("data-id")==roster[-1]
            press_gamepad(page,0)
            assert page.locator(".intro-heading h3").inner_text()=="爆笑常識版"
            fits(page)
            assert not errors, errors
            print(file,width,height,"18 tiles and saved records fit. Tested native scrolling and keyboard/pad wrap.",flush=True)
        finally:
            page.context.close()


def assert_catalogue_font(page, selector):
    cdp=page.context.new_cdp_session(page)
    cdp.send("DOM.enable")
    cdp.send("CSS.enable")
    root=cdp.send("DOM.getDocument")["root"]["nodeId"]
    node=cdp.send("DOM.querySelector", {"nodeId":root,"selector":selector})["nodeId"]
    fonts=cdp.send("CSS.getPlatformFontsForNode", {"nodeId":node})["fonts"]
    assert fonts and all(font["isCustomFont"] for font in fonts if font["glyphCount"])
    cdp.detach()


def assert_tile_text(page):
    assert page.locator(".tile").evaluate_all("""tiles=>tiles.every(tile=>{
        const edge=tile.getBoundingClientRect();
        return tile.scrollWidth<=tile.clientWidth+1 && [...tile.querySelectorAll('span,small')].every(el=>{
            const range=document.createRange();range.selectNodeContents(el);
            return getComputedStyle(el).fontFamily.includes('Recess') &&
                [...range.getClientRects()].every(r=>r.width>0 && r.left>=edge.left-1 && r.right<=edge.right+1 &&
                    r.top>=edge.top-1 && r.bottom<=edge.bottom+1);
        });
    })""")


def run_practice(browser, file, size=(390,844)):
    page, errors=make_page(browser,file,*size,touch=True)
    mute(page)
    click(page, "solo")
    page.evaluate("""() => {
        const draw=Arena.Screen.prototype.draw;
        Arena.Screen.prototype.draw=function(s){window.board=s;return draw.call(this,s)};
    }""")
    fits(page)
    click(page, "practice")
    assert_tile_text(page)
    click(page, "choose",'[data-id="shells"]')
    fits(page)
    click(page, "launch")
    page.evaluate("advance(2300)")
    fits(page)
    cdp=page.context.new_cdp_session(page)
    assert page.locator(".pad").count()==page.locator(".stick").count()==1
    points=[stick_point(page,-1,0,1),stick_point(page,1,0,2)]
    cdp.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":points})
    page.evaluate("advance(420)")
    assert page.locator(".stick.tilted").count()==1
    assert page.evaluate("board.players[0].dir")<0
    cdp.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
    page.evaluate("advance(140)")
    assert page.locator(".stick.tilted").count()==0
    # A computer's bigger score must never become this device's record.
    page.evaluate("board.players[1].score=500")
    page.evaluate("advance(41000)")
    assert page.locator("#dialog-title").inner_text()=="練習成績"
    own=page.evaluate("board.players[0].score")
    assert own<page.evaluate("board.players[1].score")
    fits(page)
    click(page,"launch")
    page.evaluate("advance(3000); window.dispatchEvent(new Event('blur'))")
    click(page,"leave")
    click(page,"home")
    click(page,"records")
    assert page.locator(".book-totals b").first.inner_text()=="0"
    assert int(page.locator(".tile small").first.inner_text().split()[0])==own
    assert not errors, errors
    page.close()
    print(file, size, "one touch controller, personal record, replay, blur and exit")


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
    buttons=[stick_point(page,.7071,-.7071)]
    cdp.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":buttons})
    page.evaluate("advance(540)")
    assert page.evaluate("state.players[0].hasBall")
    assert page.locator(".action-key .symbol").inner_text()=="掟"
    cdp.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
    page.locator(".action-key").tap()
    page.evaluate("advance(100)")
    assert page.evaluate("state.throws.length===1 && !state.players[0].hasBall")
    # One thumb can steer on a diagonal and slide to the other direction.
    point=stick_point(page,-.6,.8)
    cdp.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[point]})
    page.evaluate("advance(35)")
    assert page.evaluate("Math.abs(state.players[0].dir+.6)<.026 && Math.abs(state.players[0].dy-.8)<.026")
    point=stick_point(page,-.6,-.8)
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
    click(page, "solo")
    click(page, "practice")
    click(page, "choose", '[data-id="flight"]')
    assert "↑" not in page.locator(".panel-brief").inner_text()
    assert page.locator(".key-list>div").count()==1
    click(page, "launch")
    page.evaluate("advance(2300)")
    fits(page)
    assert page.locator('[data-bit="8"]').count()==0
    assert page.locator('[data-bit="16"]').count()==1
    page.locator('.seat-0 [data-bit="16"]').hover()
    page.mouse.down()
    page.evaluate("advance(100)")
    assert page.evaluate("board.players[0].dy===1")
    page.mouse.up()
    for key in ("u","h","j","ArrowUp"):
        page.keyboard.down(key)
    page.evaluate("""window.pads=[{axes:[0,0],buttons:[]},{axes:[1,0],buttons:[{pressed:true}]}];
        advance(100)""")
    assert page.evaluate("board.players[0].dy===0 && !board.players[0].dir && board.players[0].vy>0")
    assert not page.locator(".pad-key.held").count()
    page.keyboard.down("d")
    page.keyboard.down("Space")
    page.evaluate("advance(100)")
    assert page.evaluate("board.players[0].dir===1 && board.players[0].vy<0")
    assert not errors,errors
    page.context.close()
    print("One pilot can steer, dive and flap. Extra keyboard layouts and gamepads have no effect.")


def incoming(page):
    # Put the local player under an attack without needing another person on this device.
    page.evaluate("""() => {
        const [target,source]=board.players;
        target.incoming={from:1,origin:source.x,originY:source.y,aim:target.x,aimY:target.y,start:board.tick};
        advance(35);
    }""")


def prank_controls(browser):
    page,errors=make_page(browser,"index.html",390,844,touch=True)
    mute(page)
    page.evaluate("""() => {
        const draw=Arena.Screen.prototype.draw;
        Arena.Screen.prototype.draw=function(s){window.board=s;draw.call(this,s)};
    }""")
    click(page,"solo")
    click(page,"difficulty",'[data-value="0"]')
    click(page,"practice")
    games=page.evaluate("Recess.catalog.filter(g=>g.prank).map(g=>g.id)")
    assert len(games)==12
    for i,game in enumerate(games):
        click(page,"choose",f'[data-id="{game}"]')
        fits(page)
        click(page,"launch")
        page.evaluate("advance(2400);while(board.phase==='show') advance(50)")
        fits(page)
        assert page.locator(".prank-key").count()==1
        if i%3==0:
            press_gamepad(page,1)
        elif i%3==1:
            page.keyboard.press("e" if page.evaluate("!!board.game.steer") else "s")
        else:
            page.locator(".seat-0 .prank-key").tap()
        page.evaluate("advance(100)")
        assert page.evaluate("board.players.some(p=>p.cpu && p.incoming?.from===0)"),game
        incoming(page)
        shield=page.locator(".prank-key")
        assert shield.get_attribute("data-state")=="defend",game
        assert "擋" in shield.inner_text()
        shield.tap()
        page.evaluate("advance(120)")
        assert page.evaluate("board.players[0].reaction")=="block",game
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
        click(page,"solo")
        click(page,"difficulty",'[data-value="0"]')
        click(page,"practice")
        click(page,"choose",f'[data-id="{game}"]')
        click(page,"launch")
        page.evaluate("advance(2460)")
        fits(page)
        page.locator('.pad.seat-0 .action-key').tap()
        page.evaluate("advance(120)")
        assert page.locator('.pad.seat-0 .action-key').get_attribute("data-state")=="charging"
        assert page.evaluate("board.players.some(p=>p.cpu && p.incoming?.from===0)")
        incoming(page)
        if game=="dragon":
            button=page.locator('.pad.seat-0 .action-key')
            assert button.get_attribute("data-state")=="defend"
            button.tap()
        else:
            page.keyboard.down("d")
        page.evaluate("advance(920)")
        page.keyboard.up("d")
        result=page.evaluate("board.players[0].reaction")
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
            solo_lights_stick(browser,"dist/goldfish-recess.html")
            run_party(browser,"index.html")
            run_party(browser,"dist/goldfish-recess.html")
            run_party(browser,"index.html",15)
            tied_ceremony(browser)
            catalogue_layout(browser,"index.html")
            catalogue_layout(browser,"dist/goldfish-recess.html")
            run_practice(browser,"dist/goldfish-recess.html")
            run_practice(browser,"index.html",(740,390))
            run_solo(browser,"dist/goldfish-recess.html")
            run_tricks(browser)
            prank_controls(browser)
            beach_controls(browser)
            flight_controls(browser)
        finally:
            browser.close()
