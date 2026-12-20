"""Replay two independent thumbs on a phone with a fixed simulation clock."""
import os

from playwright.sync_api import sync_playwright
from browser_smoke import make_page, click, fits, stick_point


def observe_game(page):
    page.evaluate("""() => {
        const draw=Arena.Screen.prototype.draw;
        Arena.Screen.prototype.draw=function(s){window.state=s;return draw.call(this,s)};
        Math.random=()=>.222;
        window.moved=0;
        document.addEventListener('pointermove',()=>moved++,true);
    }""")


def practice(browser, game, size, file="index.html"):
    page, errors = make_page(browser, file, *size, touch=True)
    observe_game(page)
    click(page, "solo")
    click(page, "difficulty", '[data-value="0"]')
    click(page, "practice")
    click(page, "choose", f'[data-id="{game}"]')
    assert page.locator('.panel-brief kbd:visible').count() == 0, "Phone instructions still show keyboard controls"
    if game in ("shells", "balloons", "buns"):
        assert "搖桿" in page.locator(".instructions").inner_text()
    if game == "flight":
        brief = page.locator(".panel-brief").inner_text()
        assert "放手就停" not in brief and "慢慢滑落" in brief and "急降" in brief
    click(page, "launch")
    page.evaluate("advance(2300)")
    fits(page)
    assert page.locator('.pad .key-name').count() == 0
    assert page.locator('.playbar').evaluate("el=>getComputedStyle(el).position==='absolute'")
    return page, errors


def point(page, bit, finger=1):
    if bit in (1, 2) and page.locator('.stick').count():
        return stick_point(page, -1 if bit == 1 else 1, 0, finger)
    box = page.locator(f'.pad [data-bit="{bit}"]').bounding_box()
    return {"x": box["x"]+box["width"]/2, "y": box["y"]+box["height"]/2, "id": finger}


def gesture(session, kind, *contacts):
    session.send("Input.dispatchTouchEvent", {"type": "touch"+kind, "touchPoints": list(contacts)})


def slide(page, session, *contacts):
    # Browser touch moves can be coalesced. Observe delivery before advancing the game.
    page.evaluate("moved=0")
    gesture(session, "Move", *contacts)
    page.wait_for_function("() => moved>0", polling=5, timeout=2000)


def motion(page, ms=50):
    return page.evaluate("""ms=>{
        advance(ms);
        const {x,y,dir,dy}=state.players[0];
        return {x,y,dx:dir,dy};
    }""", ms)


def beach(browser, size):
    page, errors = practice(browser, "shells", size)
    session = page.context.new_cdp_session(page)
    left, right, action = point(page, 1), point(page, 2), point(page, 4, 2)
    middle = {**left, "x": (left["x"]+right["x"])/2}
    gesture(session, "Start", left, action)
    # The feedback should be ready for the next paint, even when the
    # simulation clock has not yet advanced and the thumb is still moving.
    assert active(page) == [1, 4], active(page)
    first = motion(page)
    assert first["dx"] == -1 and page.evaluate("state.players[0].cd>0")
    slide(page, session, middle, action)
    rest = motion(page)
    slide(page, session, right, action)
    assert active(page) == [2, 4], active(page)
    assert page.locator(".stick").count() == 1
    assert page.locator('.pad [data-bit="1"],.pad [data-bit="8"]').count() == 0
    last = motion(page)
    assert last["dx"] == 1
    assert first["y"] == rest["y"] == last["y"], (first, rest, last)
    assert rest["dx"] == rest["dy"] == 0
    # Overshoot the top edge while holding action, then return via a diagonal.
    box = page.locator('.stick').bounding_box()
    slide(page, session, {**middle, "y": box["y"]-10}, action)
    assert motion(page)["dy"] == -1
    slide(page, session, stick_point(page, -.6, -.8), action)
    diagonal = motion(page)
    assert abs(diagonal["dx"]+.6)<.026 and abs(diagonal["dy"]+.8)<.026, diagonal
    assert active(page) == [1, 8, 4]
    gesture(session, "End")
    assert active(page) == []
    assert not errors, errors
    page.context.close()
    print(size, "Crossed the centre with action held. No vertical drift.", flush=True)


def active(page):
    # Read the visible handle instead of peeking into the input hub.
    return page.evaluate("""()=>{
        const axes=[],base=document.querySelector('.stick');
        if(base) {
            const b=base.getBoundingClientRect(),k=base.querySelector('.stick-cap').getBoundingClientRect();
            const x=k.left+k.width/2-b.left-b.width/2, y=k.top+k.height/2-b.top-b.height/2;
            if(Math.abs(x)>1) axes.push(x<0?1:2);
            if(Math.abs(y)>1) axes.push(y<0?8:16);
        }
        return axes.concat([...document.querySelectorAll('.pad-key.held')].map(k=>Number(k.dataset.bit)));
    }""")


def rotation(browser):
    page, errors = practice(browser, "balloons", (390, 844))
    session = page.context.new_cdp_session(page)
    gesture(session, "Start", point(page, 1), point(page, 4, 2))
    assert motion(page)["dx"] == -1
    page.evaluate("addEventListener('resize',()=>window.turned=true,{once:true})")
    page.set_viewport_size({"width":844, "height":390})
    page.wait_for_function("()=>window.turned", polling=5, timeout=2000)
    assert active(page) == [], active(page)
    assert motion(page)["dx"] == 0
    gesture(session, "End")
    gesture(session, "Start", point(page, 2), point(page, 4, 2))
    assert active(page) == [2, 4]
    assert motion(page)["dx"] == 1
    gesture(session, "End")
    assert not errors, errors
    page.context.close()
    print("Rotating the phone released both old contacts and the new pad worked.", flush=True)


def move_and_fire(browser, size):
    page, errors = practice(browser, "balloons", size)
    session = page.context.new_cdp_session(page)
    left, right = point(page, 1), point(page, 2)
    fire, trick = point(page, 4, 2), point(page, 32, 2)
    gesture(session, "Start", left, fire)
    assert motion(page)["dx"] == -1
    assert active(page) == [1, 4]
    first_x = page.evaluate("state.shots.find(o=>o.i===0).x")
    # A drifting firing thumb must not spend the trick or stop auto-fire.
    slide(page, session, left, trick)
    motion(page, 320)
    assert active(page) == [1, 4], active(page)
    # The first shot may already have popped a balloon. Check a new shot
    # from further left instead of counting how many are still in flight.
    assert page.evaluate("x=>state.shots.some(o=>o.i===0 && o.x<x)", first_x)
    slide(page, session, right, trick)
    assert motion(page)["dx"] == 1
    assert active(page) == [2, 4]
    top = page.locator('.stick').bounding_box()["y"]
    slide(page, session, {**left, "y": top-10}, trick)
    turn = motion(page)
    assert turn["dx"] < 0 and turn["dy"] < 0
    assert active(page) == [1, 8, 4]
    page.evaluate("""() => {
        window.cancelledTouches=0;
        document.addEventListener("pointercancel", () => cancelledTouches++, true);
    }""")
    gesture(session, "Cancel")
    page.wait_for_function("() => cancelledTouches===2", polling=5, timeout=2000)
    assert active(page) == [], active(page)
    assert motion(page)["dx"] == 0
    assert active(page) == []
    assert not errors, errors
    page.context.close()
    print(size, "Moved, fired, reversed and cancelled without hitting Trick.", flush=True)


def cadence(browser):
    page, errors = practice(browser, "shells", (844, 390))
    page.keyboard.down("d")
    for hz in (120, 60, 30):
        counts = page.evaluate("""hz=>{
            const draw=Arena.Screen.prototype.draw, paints=[];
            const start=state.tick;
            Arena.Screen.prototype.draw=function(s) {
                paints.push(s.tick);
                return draw.call(this,s);
            };
            for(let i=0;i<hz;i++) advance(1000/hz);
            Arena.Screen.prototype.draw=draw;
            return [state.tick-start,paints.length,new Set(paints).size];
        }""", hz)
        assert counts == [60, min(hz, 60), min(hz, 60)], (hz, counts)
    page.keyboard.up("d")
    assert not errors, errors
    page.context.close()
    print("Consistent play speed at 30, 60 and 120 Hz. No duplicate paints.", flush=True)


def observe_badges(page):
    """Record the actual text painted on the game canvas, including intermediate motion frames."""
    page.evaluate("""() => {
        const prototype=CanvasRenderingContext2D.prototype;
        const fill=prototype.fillText;
        window.badges=[];
        prototype.fillText=function(label,x,y,...rest){
            if(this.canvas.id==='field' && label==='你') badges.push({x,y});
            return fill.call(this,label,x,y,...rest);
        };
    }""")


def follow_my_seat(browser):
    page, errors = practice(browser, "shells", (390, 844))
    observe_badges(page)
    assert page.locator(".score.mine span").all_inner_texts() == ["1P 你"], "Missing personal score"
    page.evaluate("advance(34)")
    session = page.context.new_cdp_session(page)
    gesture(session, "Start", point(page, 2))
    page.evaluate("advance(280)")
    gesture(session, "End")
    markers = page.evaluate("badges")
    assert markers and markers[-1]["x"] > markers[0]["x"] + 23, markers
    assert not errors, errors
    page.context.close()
    print("My score is marked and my beach label follows me.", flush=True)


def crowded_beach(browser):
    """When feet overlap the person holding this phone should still see their own face."""
    page, errors = practice(browser, "shells", (390,844))
    observe_badges(page)
    for seat in range(4):
        alone, crowd = page.evaluate("""seat=>{
            const s=Recess.create('shells',{humans:4,seed:17});
            const field=document.getElementById('field');
            const screen=new Arena.Screen(field,s,[0,1,2,3],seat);
            const me=s.players[seat];
            function draw() {
                badges.length=0;
                screen.draw(s);
                const face=field.getContext('2d').getImageData(me.x-5,me.y-18,10,10);
                return {face:Array.from(face.data),label:badges};
            }
            const alone=draw();
            for(const q of s.players) q.x=me.x;
            return [alone,draw()];
        }""",seat)
        assert alone["label"] and alone["label"]==crowd["label"], (seat,crowd["label"])
        assert alone["face"]==crowd["face"], (seat,"another player covers my face")
    assert not errors,errors
    page.context.close()
    print("All four personal beach views keep their character visible in a crowd.",flush=True)


def balloon_sight(browser):
    """Each phone has one moving label below its gun, even at a shared aim point."""
    page, errors = practice(browser, "balloons", (390, 844))
    observe_badges(page)
    for seat in range(4):
        samples = page.evaluate("""seat=>{
            const s=Recess.create('balloons',{humans:4,seed:17});
            const field=document.getElementById('field');
            const screen=new Arena.Screen(field,s,[0,1,2,3],seat);
            const context=field.getContext('2d');
            return [[16,116],[192,151],[368,195]].map(([x,y])=>{
                Object.assign(s.players[seat],{x,y});
                screen.draw(s);
                const gun=()=>Array.from(context.getImageData(x-2,y-14,5,8).data);
                const alone=gun();
                for(const q of s.players) Object.assign(q,{x,y});
                badges.length=0;
                screen.draw(s);
                const gold=Array.from(context.getImageData(x,y-11,1,1).data);
                return {x,y,labels:badges.slice(),gold,clear:gun().every((v,i)=>v===alone[i])};
            });
        }""", seat)
        for sample in samples:
            assert len(sample["labels"]) == 1, (seat, sample)
            label = sample["labels"][0]
            # The chip starts ten pixels above its text. Its top edge
            # must be below the moving gun, even at the far edge.
            assert label["x"] == sample["x"] and label["y"]-10 > sample["y"], (seat, sample)
            assert sample["gold"] == [255, 221, 65, 255], (seat, "missing gold barrel")
            assert sample["clear"], (seat, "another shooter hides my muzzle")
    assert not errors, errors
    page.context.close()
    print("All four phones keep one label under the gun when aim points overlap.", flush=True)


def defend_my_seat(browser):
    page, errors = make_page(browser, "index.html", 320, 568, touch=True)
    click(page,"solo")
    click(page,"difficulty",'[data-value="2"]')
    click(page,"practice")
    click(page,"choose",'[data-id="lights"]')
    # Classmate 1 gets an attack after the other targets have been claimed.
    observe_game(page)
    page.evaluate("Math.random=()=>6/4294967296")
    click(page,"launch")
    page.evaluate("advance(2300);for(let i=0;i<80 && !state.players[0].incoming;i++) advance(100)")
    assert page.evaluate("!!state.players[0].incoming")
    response=page.locator(".prank-key")
    assert response.inner_text()=="擋"
    assert "擋" in page.locator(".phone-guide").inner_text()
    assert page.locator(".score.mine span").inner_text()=="1P 你"
    response.tap()
    page.evaluate("advance(67)")
    assert page.locator(".score.mine").get_attribute("data-alert")=="block"
    assert page.locator(".score.mine span").inner_text()=="1P 你"
    assert not errors,errors
    page.context.close()
    print("My score keeps its label while I see a warning and block.",flush=True)


def race_marker(browser):
    for game in ("lights","dragon"):
        page, errors = practice(browser,game,(390,844))
        observe_badges(page)
        if game=="lights":
            page.evaluate("advance(1130)")
        page.evaluate("advance(40)")
        session=page.context.new_cdp_session(page)
        gesture(session,"Start",stick_point(page,.8,-.6))
        motion(page,295)
        gesture(session,"End")
        first,last=page.evaluate("[badges[0],badges.at(-1)]")
        assert last["x"]-first["x"]>19 and last["y"]<first["y"]-10, (game,first,last)
        assert not errors,errors
        page.context.close()
    print("The personal marker travels with the runner and boat.",flush=True)


def direction_prompts(browser):
    page, errors = make_page(browser, "index.html", 390, 844, touch=True)
    observe_game(page)
    click(page,"solo")
    click(page,"practice")
    # Start with the bomb, before the first possible explosion.
    page.evaluate("Math.random=()=>7/4294967296")
    click(page,"choose",'[data-id="parcel"]')
    click(page,"launch")
    page.evaluate("advance(2350)")
    assert page.evaluate("state.owner===0")
    action=page.locator(".action-key")
    arrows=page.locator(".choice [data-slot]")

    assert "傳彈" in action.inner_text() and not arrows.count()
    assert page.locator(".stick.free").count()==1
    observe_badges(page)
    session=page.context.new_cdp_session(page)
    gesture(session,"Start",stick_point(page,.8,.6,1),point(page,4,2))
    page.evaluate("for(let i=0;i<30 && state.recipient<0;i++) advance(50)")
    assert page.evaluate("state.recipient===1"), "Chase before passing"
    assert page.evaluate("badges.at(-1).x>badges[0].x+20 && badges.at(-1).y>badges[0].y+15")
    gesture(session,"End")
    page.evaluate("advance(420)")
    assert "開盾" in action.inner_text()
    assert page.locator("#score-0").inner_text()=="1"
    page.evaluate("advance(65000)")
    click(page,"pick")
    click(page,"choose",'[data-id="dragon"]')
    click(page,"launch")
    page.evaluate("advance(2350)")
    assert not arrows.count() and page.locator(".stick.free").count()==1
    gesture(session,"Start",point(page,1))
    motion(page,133)
    for side in (2,1,2):
        slide(page,session,point(page,side))
        motion(page,133)
    gesture(session,"End")
    assert page.locator("#score-0").inner_text()=="2"
    assert not errors,errors
    page.context.close()
    print("The joystick pursues a rival and switches the side of a paddle.",flush=True)


def phone_instructions(browser):
    page, errors = make_page(browser, "index.html", 568, 320, touch=True)
    sizes = ((320, 480), (568, 260))
    for width, height in sizes:
        page.set_viewport_size({"width": width, "height": height})
        click(page, "help")
        fits(page)
        assert page.locator("#dialog").evaluate("el => el.scrollHeight <= el.clientHeight+1"), (width, height)
        click(page, "home")
    page.set_viewport_size({"width": 568, "height": 320})
    click(page, "solo")
    click(page, "practice")
    labels = dict(shells="吹泡泡", buns="掟批", lights="衝刺", balloons="發射",
                  treasure="開箱", hurdles="跳起", flight="飛高", fishing="拋竿",
                  dragon="擋浪", parcel="開盾", hoops="儲力", orders="魚蛋",
                  memory="到你喇", math="箭嘴", music="星星",
                  quizZh="A、B 或 C", quizEn="A、B 或 C", quizFacts="A、B 或 C")
    assert set(labels) == set(page.locator('[data-act="choose"]').evaluate_all("els=>els.map(e=>e.dataset.id)"))
    for game, label in labels.items():
        click(page, "choose", f'[data-id="{game}"]')
        rules=page.locator(".brief-rules").inner_text()
        assert label in rules and all(key not in rules for key in ("★","星掣","動作掣")), (game,rules)
        for width, height in sizes:
            page.set_viewport_size({"width": width, "height": height})
            fits(page)
            assert page.locator('[data-act="launch"]:visible').bounding_box()["height"]>=42
            assert page.locator(".brief-rules").evaluate("""rules => {
                const box = rules.getBoundingClientRect(), panel = rules.closest('#dialog').getBoundingClientRect();
                return box.top >= panel.top && box.bottom <= panel.bottom &&
                    rules.scrollWidth <= rules.clientWidth+1 && rules.scrollHeight <= rules.clientHeight+1;
            }"""), (game, width, height, rules)
        page.set_viewport_size({"width":568,"height":320})
        click(page,"launch")
        page.evaluate("advance(2350)")
        click(page,"pause")
        assert page.locator(".panel-paused .copy").inner_text()==rules, game
        click(page,"resume")
        # Let WebKit release canvas buffers between bursts of virtual time.
        for _ in range(76 if game.startswith("quiz") else 44):
            if page.evaluate("() => { advance(1500); return !!document.querySelector('.panel-result'); }"):
                break
        assert page.locator(".panel-result").is_visible(), (game, errors)
        click(page,"pick")
    assert not errors, errors
    page.context.close()
    print("Phone briefs and pause text name the actual buttons.",flush=True)


def match_prompts(browser):
    """Read the physical keys from left to right, just like the choices on screen."""
    page, errors = make_page(browser, "index.html", 390, 844, touch=True)
    observe_badges(page)
    click(page, "solo")
    click(page, "practice")
    for game in ("math", "music", "memory"):
        click(page, "choose", f'[data-id="{game}"]')
        click(page, "launch")
        page.evaluate("badges.length=0;advance(2400)")
        assert page.evaluate("badges.length>0"), game
        assert page.locator(".pad").count()==1,game
        for width,height in ((390,844),(320,480),(844,390),(568,320),(640,280),(844,310)):
            page.set_viewport_size({"width":width,"height":height})
            fits(page)
            left, middle, right = [point(page, key)["x"] for key in (1, 4, 2)]
            assert left < middle < right, (game, width, left, middle, right)
            assert page.locator(".pad-key").evaluate_all("""keys=>keys.every(key=>{
                const {width,height}=key.getBoundingClientRect();
                return Math.min(width,height)>=44;
            })"""), (game, width, "tiny answer or trick target")
            end_key=page.locator('.pad [data-bit="2"]').bounding_box()
            trick=page.locator(".prank-key").bounding_box()
            assert trick["y"]+trick["height"]+6<=end_key["y"], (game,width,"trick too close to answer")
        page.evaluate("advance(65000)")
        click(page, "pick")
    assert not errors, errors
    page.context.close()
    print("Touch keys follow each prompt in both orientations.", flush=True)


def press_rims(browser):
    """The dark edge the player can see belongs to that button too."""
    page, errors = practice(browser, "balloons", (320,480))
    session = page.context.new_cdp_session(page)
    for width,height in ((320,480),(568,320),(390,844),(844,390)):
        page.set_viewport_size({"width":width,"height":height})
        for bit in (4,32):
            key=page.locator(f'.pad-key[data-bit="{bit}"]')
            key_box=key.bounding_box()
            edge=point(page,bit,2)
            edge["y"]+=key_box["height"]/2+2
            assert key.evaluate("(el,p)=>el.contains(document.elementFromPoint(p.x,p.y))",edge), (width,bit)
            gesture(session,"Start",point(page,1),edge)
            assert active(page)==[1,bit], (width,bit,active(page))
            slide(page,session,point(page,2),edge)
            assert active(page)==[2,bit]
            gesture(session,"End")
            assert not active(page)
    assert not errors, errors
    page.context.close()
    print("Button rims accept a thumb while the other thumb turns.",flush=True)


def release_meter(browser):
    page, errors = practice(browser, "hoops", (390,844))
    action = page.locator(".action-key")
    assert "偷波" in action.inner_text(), action.inner_text()
    meter = page.locator(".power-track")
    goal = page.locator(".power-centre")
    assert goal.is_hidden() and page.locator(".power-pin").is_hidden(), "Exposed the next shot too early"
    assert not page.get_by_role("meter").count()
    for width,height in ((390,844),(320,440),(480,320),(568,260),(736,530),(844,390),(568,320)):
        page.set_viewport_size({"width":width,"height":height})
        assert meter.is_visible() and meter.bounding_box()["width"] > width*.35
        field=page.locator("#field").bounding_box()
        rank=page.locator(".phone-guide .place").bounding_box()
        assert rank["y"] >= field["y"]+field["height"]-1, (width,rank)
        assert meter.bounding_box()["width"] >= field["width"]*.86, (width, meter.bounding_box())
        assert meter.bounding_box()["y"] >= field["y"]+field["height"]
        fits(page)
    before=meter.bounding_box()
    session = page.context.new_cdp_session(page)
    gesture(session,"Start",stick_point(page,.95,-.3,1))
    page.evaluate("advance(300)")
    gesture(session,"End")
    assert "撳實" in action.inner_text(), action.inner_text()
    assert goal.is_visible() and page.get_by_role("meter").is_visible()
    aim = goal.bounding_box()
    gesture(session,"Start",point(page,4))
    # The visible yellow centre is the best release point.
    page.evaluate("""() => {
        for(let i=0;i<80;i++){
            const x=selector=>document.querySelector(selector).getBoundingClientRect().x;
            if(x('.power-pin')>=x('.power-centre')) break;
            advance(17);
        }
    }""")
    assert "放手" in action.inner_text(), action.inner_text()
    assert meter.bounding_box()==before
    gesture(session,"End")
    page.evaluate("advance(50)")
    assert page.locator("#score-0").inner_text()=="3"
    assert "入波" in action.inner_text()
    assert goal.bounding_box() == aim, "Cooldown must show the shot just taken"
    assert meter.bounding_box()==before, "A rank change moved the shooting meter"
    page.evaluate("advance(820)")
    assert "偷波" in action.inner_text()
    assert goal.is_hidden() and not page.get_by_role("meter").count()
    assert not errors, errors
    page.context.close()
    print("Aiming from the phone meter and releasing in the yellow centre earned three points.", flush=True)


def signal_buttons(browser):
    page, errors = practice(browser, "lights", (390,844))
    key = page.locator(".action-key")
    assert "停手" in key.inner_text(), key.inner_text()
    centre = point(page,4)
    session=page.context.new_cdp_session(page)
    page.evaluate("while(state.phase!=='green') advance(34)")
    assert "衝刺" in key.inner_text()
    gesture(session,"Start",point(page,2),point(page,4,2))
    before=motion(page,0)
    after=motion(page,110)
    assert after["x"]>before["x"]+17, (before,after)
    gesture(session,"End")
    page.evaluate("while(state.phase!=='yellow') advance(34)")
    assert "仲衝得" in key.inner_text() and point(page,4)==centre
    # Guarantee a visible three-point pickup on this path, irrespective of bots.
    page.evaluate("""() => {
        const {x,y}=state.players[0];
        state.objects.unshift({x:x+12,y,gold:true});
    }""")
    gesture(session,"Start",point(page,2))
    assert motion(page,120)["x"]>after["x"]+10
    score=page.evaluate("""() => {
        while(state.phase!=='red') advance(17);
        const a=state.players[0].score;
        advance(140);
        return [a,state.players[0].score,state.players[0].hurt];
    }""")
    gesture(session,"End")
    assert "停手" in key.inner_text() and point(page,4)==centre
    assert score[0]==score[1] and score[2]>0, score
    assert page.evaluate("state.fx.some(f=>f.seat===0 && f.value===-3)")
    assert not errors, errors
    page.context.close()
    print("Green sprint and yellow steering continue until red costs three points once.", flush=True)


def swap_hands(browser):
    page, errors = make_page(browser,"index.html",390,844,touch=True)
    click(page,"solo")
    click(page,"practice")
    click(page,"choose",'[data-id="shells"]')
    toggle=page.get_by_role("button",name="手掣調位")
    assert toggle.count()==1 and toggle.get_attribute("aria-pressed")=="false"
    toggle.tap()
    assert toggle.get_attribute("aria-pressed")=="true"
    # Persist a personal control preference, including across a page reload.
    page.reload()
    page.evaluate("advance(17)")
    click(page,"solo")
    click(page,"practice")
    session=page.context.new_cdp_session(page)
    observe_game(page)
    for game in ("shells","balloons","lights","dragon","orders"):
        click(page,"choose",f'[data-id="{game}"]')
        assert toggle.get_attribute("aria-pressed")=="true"
        click(page,"launch")
        page.evaluate("advance(2400)")
        for w,h in ((390,844),(568,320),(844,390)):
            page.set_viewport_size({"width":w,"height":h})
            fits(page)
            assert point(page,4)["x"] < point(page,1)["x"] < point(page,2)["x"]
            if page.locator(".prank-key").count():
                assert point(page,32)["x"] < point(page,1)["x"]
        if game in ("shells","balloons"):
            a=point(page,4,2)
            gesture(session,"Start",point(page,2),a)
            assert motion(page)["dx"]==1 and active(page)==[2,4]
            slide(page,session,point(page,1),a)
            assert motion(page)["dx"]==-1 and active(page)==[1,4]
            gesture(session,"End")
            assert active(page)==[]
        if game=="dragon":
            gesture(session,"Start",point(page,1))
            page.evaluate("advance(120)")
            slide(page,session,point(page,2))
            page.evaluate("advance(100)")
            gesture(session,"End")
            assert page.locator("#score-0").inner_text()=="2"
        page.evaluate("advance(65000)")
        click(page,"pick")
    assert not errors, errors
    page.context.close()
    print("Swapping hands persists and leaves physical left, right and separate touches intact.",flush=True)


def all_buttons(browser):
    # Drive every round with actual touch contacts. Observe the command
    # passed to the simulation, regardless of a game's current timing cue.
    page, errors = make_page(browser, "index.html", 390, 844, touch=True)
    observe_badges(page)
    page.evaluate("""() => {
        const step=Recess.step;
        Math.random=()=>.222;
        window.commands=[];
        Recess.step=(s,commands)=>{
            if(commands.length!==1 || s.players.filter(p=>!p.cpu).length!==1)
                throw Error('Expected one local player and one command');
            window.commands.push(commands[0]);
            return step(s,commands);
        };
    }""")
    click(page, "solo")
    click(page, "practice")
    games = page.evaluate("Recess.catalog.filter(g=>!g.quiz).map(g=>[g.id,g.keys,g.steer||0])")
    first_cue = dict(shells="吹泡泡", buns="接包", lights="紅燈", hurdles="跳", balloons="撳實",
                     flight="飛高", memory="記住", math="相等", music="白圈", parcel="炸彈",
                     treasure="開箱", fishing="拋竿", dragon="綠色", hoops="執波", orders="跟單")
    assert len(games) == len(first_cue) == 15
    session = page.context.new_cdp_session(page)
    for game, keys, steer in games:
        click(page, "choose", f'[data-id="{game}"]')
        page.evaluate("badges.length=0")
        click(page, "launch")
        page.evaluate("advance(2400)")
        assert page.evaluate("badges.length>0"), game
        assert page.locator(".pad").count()==1,game
        hint = page.locator(".play-hint")
        assert hint.is_visible() and first_cue[game] in hint.inner_text(), (game, hint.inner_text())
        assert "第" in hint.inner_text() and "名" in hint.inner_text(), (game, "missing place")
        assert page.locator(".score.mine span").inner_text()=="1P 你"
        buttons = page.eval_on_selector_all(".overlay [data-bit]", "els=>els.map(e=>Number(e.dataset.bit))")
        assert sorted(buttons) == [bit for bit in (1,2,4,32) if (keys & ~steer) & bit], game
        for bit in buttons:
            target = point(page, bit)
            page.evaluate("commands.length=0")
            gesture(session, "Start", target)
            assert active(page) == [bit], (game, bit)
            gesture(session, "End")
            assert active(page) == []
            presses = page.evaluate("advance(60);commands.map(c=>c.pressed).filter(Boolean)")
            assert presses == [bit], (game, bit, presses)
        page.evaluate("commands.length=0;advance(65000)")
        click(page, "pick")
    assert not errors, errors
    page.context.close()
    print("Every visible action and choice sent one tap across all 15 original overlays.", flush=True)


def saved_settings(browser):
    page, errors = make_page(browser, "index.html", 390, 844, touch=True)
    page.evaluate("""localStorage.setItem('goldfish-recess.v1', JSON.stringify({
        humans:4,played:3,won:2,scores:{flight:19},audio:false,leftHand:true
    }))""")
    page.reload()
    page.evaluate("advance(16)")
    assert not page.locator('#party,[data-act="party"]').count()
    assert "同機" not in page.locator("#menu-help").inner_text()
    assert page.evaluate("JSON.parse(localStorage.getItem('goldfish-recess.v1')).scores.flight")==19
    assert page.locator("#sound").get_attribute("aria-label")=="開聲"
    click(page, "solo")
    assert not page.locator('[data-act="humans"]').count()
    click(page, "practice")
    click(page, "choose", '[data-id="flight"]')
    click(page, "launch")
    for width, height in ((844, 390), (568, 320), (390, 844)):
        page.set_viewport_size({"width": width, "height": height})
        page.evaluate("advance(40)")
        fits(page)
        assert page.locator(".personal.left-hand .pad").count()==1
        assert page.locator(".score").count()==4
        assert page.locator(".score.mine").count()==1
    assert not errors, errors
    page.context.close()
    print("Existing records and hand preference survive with one solo controller.", flush=True)


def reach(browser):
    for game in ("shells", "balloons", "dragon", "lights"):
        page, errors = practice(browser, game, (844, 390))
        for width, height in ((844, 390), (740, 390), (667, 375), (568, 320),
                              (480, 320), (533, 320), (600, 448), (736, 530), (1024, 768),
                              (320, 480), (320, 568), (390, 844), (430, 932)):
            page.set_viewport_size({"width": width, "height": height})
            page.evaluate("advance(17)")
            fits(page)
            area = page.locator("#field").bounding_box()
            assert page.evaluate("""() => {
                const bar=document.querySelector('.score-strip').getBoundingClientRect();
                for(const el of document.querySelectorAll('.match-tools .utility')) {
                    const rect=el.getBoundingClientRect();
                    if(rect.bottom>bar.top && rect.top<bar.bottom && rect.left<bar.right && rect.right>bar.left)
                        return false;
                }
                return [...document.querySelectorAll('.score-strip span,.score-strip strong')].every(el=>{
                    const r=el.getBoundingClientRect(), box=el.closest('.score,.timer').getBoundingClientRect();
                    return r.top>=bar.top-1 && r.bottom<=bar.bottom+1 &&
                           r.left>=box.left-1 && r.right<=box.right+1;
                });
            }"""), (game, width, "clock or player details outside the scoreboard")
            assert page.locator('.stick.free').count() == 1
            keys = page.eval_on_selector_all(".pad-key,.stick", """els=>els.map(el=>{
                const {x,y,width,height}=el.getBoundingClientRect();
                return {x,y,width,height,bit:Number(el.dataset.bit||0)};
            })""")
            assert page.evaluate("""() => {
                const circle=el=>{
                    const r=el.getBoundingClientRect();
                    return {x:r.left+r.width/2,y:r.top+r.height/2,r:r.width/2};
                };
                const keys=[...document.querySelectorAll('.pad-key,.stick')].map(circle);
                return keys.every((a,i)=>keys.slice(i+1).every(b=>
                    Math.hypot(a.x-b.x,a.y-b.y)>=a.r+b.r+6));
            }"""), (game, width, "touch targets too close", keys)
            if game == "shells" and height > width:
                # Keep both directions within a short left-thumb sweep.
                assert point(page, 2)["x"]-point(page, 1)["x"] <= .36*width
                assert point(page, 4)["x"] >= .75*width
            if game == "lights":
                assert point(page, 1)["x"] < min(point(page, 32)["x"], point(page, 4)["x"])
            for k in keys:
                detail = (game, width, height, k)
                assert k["width"] >= 40 and k["height"] >= 44, detail
                assert abs(k["width"]-k["height"]) < 1, detail
                if k["bit"] == 0:
                    assert k["width"] >= 96, detail
                if width > height:
                    if k["bit"] == 4:
                        name = dict(shells="吹泡泡", balloons="發射", dragon="潑水", lights="停手")
                        assert name[game] in page.locator('.action-key').inner_text()
                    if k["bit"] in (0, 1, 2, 8, 16):
                        assert k["x"]+k["width"] <= area["x"], detail
                    else:
                        assert k["x"] >= area["x"]+area["width"], detail
                else:
                    assert k["y"] >= area["y"]+area["height"], detail
        assert not errors, errors
        page.context.close()
        print(game, "Phone controls stay in reach and outside the playfield.", flush=True)


if __name__ == "__main__":
    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        cadence(browser)
        follow_my_seat(browser)
        crowded_beach(browser)
        balloon_sight(browser)
        defend_my_seat(browser)
        race_marker(browser)
        direction_prompts(browser)
        phone_instructions(browser)
        match_prompts(browser)
        press_rims(browser)
        release_meter(browser)
        signal_buttons(browser)
        swap_hands(browser)
        rotation(browser)
        reach(browser)
        saved_settings(browser)
        all_buttons(browser)
        for size in ((390, 844), (844, 390)):
            beach(browser, size)
            move_and_fire(browser, size)
        browser.close()
