"""Check shared fields from all phone seats, including overlapping positions."""
import argparse
import os
from playwright.sync_api import sync_playwright
from touch_play import practice, observe_badges, point, gesture, slide, active, motion
from browser_smoke import fits, stick_point

GAMES = ("parcel", "buns", "hoops", "orders", "lights", "treasure", "balloons", "hurdles", "flight", "dragon", "fishing")


def public_board(page, game):
    """Removing private fields must preserve the canvas and the viewer's phone cues."""
    page.evaluate("""game => {
        const s=Recess.create(game,{humans:4,seed:874});
        if(game==='orders') {
            s.players[1].cursor=1;
            s.players[2].cursor=s.players[2].order.length;
        } else {
            Object.assign(s.players[0],{hasBall:true,charge:.37});
            Object.assign(s.players[1],{hasBall:true,charge:.64,hitUntil:60});
            Object.assign(s.players[2],{cd:.5,power:.62,lastTarget:.6,made:3,narrow:true});
            s.balls=[];
        }
        const root=document.querySelector('#match'),canvas=root.querySelector('#field');
        for(let seat=0;seat<4;seat++) {
            const screen=new Arena.Screen(canvas,s,[0,1,2,3],seat);
            const guide=Phone.attach(root,seat,false);
            const paint=round=>{
                screen.draw(round);
                guide(round);
                return [canvas.toDataURL(),root.querySelector('.phone-guide').innerText,
                    root.querySelector('.action-key').innerText,
                    root.querySelector('.power-track')?.style.cssText];
            };
            const reference=paint(s);
            const view=JSON.parse(JSON.stringify(RoundSync.frame(s,[],seat)));
            view.game=s.game;
            const actual=paint(view);
            if(actual.some((value,i)=>value!==reference[i])) throw Error(game+' visible state changed for '+seat);
            if(game==='orders') {
                const text=seat===2?'交餐':seat===1?'1 / 2':'0 / 2';
                if(!actual[1].includes(text)) throw Error('Ticket progress missing for '+seat);
            } else if(seat===2 && !actual[2].includes('入波')) throw Error('Missing last shot feedback');
        }
    }""", game)


def fly(page, webkit):
    assert page.locator(".stick.dive").count() == 1
    assert "急降" in page.locator(".stick").get_attribute("aria-label")
    assert not page.locator('[data-bit="8"]').count()
    start = motion(page, 0)
    page.keyboard.down("ArrowUp")
    coast = motion(page, 200)
    page.keyboard.up("ArrowUp")
    assert coast["x"] == start["x"] and coast["y"] > start["y"] + 5
    page.evaluate("window.pads=[{axes:[1,-1],buttons:[]}]")
    forward = motion(page, 160)
    assert forward["x"] > coast["x"] + 10 and forward["y"] > coast["y"]
    page.evaluate("window.pads=[]")
    page.locator(".action-key").tap()
    assert motion(page, 200)["y"] < forward["y"] - 20
    if webkit:
        return
    session = page.context.new_cdp_session(page)
    gesture(session, "Start", stick_point(page, 0, -1))
    assert not active(page)
    before = motion(page, 700)
    slide(page, session, stick_point(page, -.8, -.6))
    assert active(page) == [1]
    back = motion(page, 100)
    assert back["x"] < before["x"] - 5 and back["y"] > before["y"]
    slide(page, session, stick_point(page, .8, .6))
    assert active(page) == [2, 16]
    dive = motion(page, 100)
    assert dive["x"] > back["x"] + 5 and dive["y"] > back["y"] + 10
    gesture(session, "End")
    cruise = motion(page, 100)
    assert 0 < cruise["y"] - dive["y"] < 9
    gesture(session, "Start", stick_point(page, 1, 0), point(page, 4, 2))
    assert active(page) == [2, 4]
    raised = motion(page, 250)
    assert raised["x"] > cruise["x"] + 15 and raised["y"] < cruise["y"] - 20
    assert motion(page, 1150)["y"] > cruise["y"], "holding should not keep lifting"
    gesture(session, "End")
    assert not active(page)


def play(browser, game, webkit=False):
    page, errors = practice(browser, game, (390, 844))
    observe_badges(page)
    assert page.locator(".action-key").count() == 1, game
    if game == "flight":
        fly(page, webkit)
    else:
        assert page.locator(".stick.free").count() == 1, game
    if not webkit and game != "flight":
        session = page.context.new_cdp_session(page)
        if game=="lights":
            page.evaluate("while(state.phase!=='green') advance(34)")
        before=motion(page,0)
        action=point(page,4,2)
        gesture(session, "Start", stick_point(page, .8, .6, 1), action)
        assert active(page) == [2, 16, 4], (game, active(page))
        after=motion(page,100)
        assert after["x"]>before["x"]+4 and after["y"]>before["y"]+3, (game,before,after)
        slide(page,session,stick_point(page,-.8,-.6,1),action)
        assert active(page)==[1,8,4], (game,active(page))
        turned=motion(page,83)
        assert turned["x"]<after["x"]-3 and turned["y"]<after["y"]-2, (game,after,turned)
        gesture(session, "End")
        assert not active(page)
    for width, height in ((390, 844), (844, 390), (320, 568), (568, 320)):
        page.set_viewport_size({"width": width, "height": height})
        page.evaluate("advance(40)")
        fits(page)
        assert page.locator(".score.mine span").inner_text()=="1P 你"
    # Put four people at one point, then move every one of them across
    # the centre and diagonally. Use real canvas labels, not CSS selectors.
    for seat in range(4):
        frames = page.evaluate("""([game,seat])=>{
            const round=Recess.create(game,{humans:4,seed:84});
            const canvas=document.getElementById('field');
            const screen=new Arena.Screen(canvas,round,[0,1,2,3],seat);
            const [x0,y0,x1,y1]=round.game.bounds;
            const middle=round.game.pond?.[3]??(y0+y1)/2;
            return [[x0,y0],[192,middle],[x1,y1]].map(([x,y])=>{
                for(const p of round.players) {p.x=x;p.y=y}
                badges.length=0;
                screen.draw(round);
                return {labels:badges.slice(),x,y};
            })
        }""", [game,seat])
        for f in frames:
            assert len(f["labels"])==1, (game,seat,f)
            marker=f["labels"][0]
            assert abs(marker["x"]-f["x"]) <= 1 and abs(marker["y"]-f["y"]) <= 22, (game,seat,f)
    if game in ("hoops", "orders"):
        public_board(page, game)
    assert not errors, errors
    page.context.close()
    print(game, "All seats tracked across both phone orientations.", flush=True)


if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("games",nargs="*")
    parser.add_argument("--webkit",action="store_true")
    args=parser.parse_args()
    with sync_playwright() as driver:
        browser=(driver.webkit if args.webkit else driver.chromium).launch(
            executable_path=os.getenv("WEBKIT_PATH" if args.webkit else "CHROMIUM_PATH"))
        for game in args.games or GAMES:
            play(browser, game, args.webkit)
        browser.close()
