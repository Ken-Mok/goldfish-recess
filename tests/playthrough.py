"""Score in all 15 practice rounds and try the beach on a touch screen.

The driver only uses cues shown on the board. In particular, it remembers
displayed symbols and computes the two sums from their printed expressions.
"""
import argparse
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_smoke import make_page, mute, click, fits, stick_point


def playthrough(browser, shots=None, bundle=False):
    file="dist/goldfish-recess.html" if bundle else "index.html"
    page,errors=make_page(browser,file,390,844,touch=True)
    mute(page)
    page.add_script_tag(content=Path(__file__).with_name("player.js").read_text())
    page.evaluate("""() => {
        const draw=Arena.Screen.prototype.draw;
        Arena.Screen.prototype.draw=function(s){window.board=s;draw.call(this,s)};
        Math.random=()=>.222;
        window.actFor=ms=>{
          if(!board.tick){window.player=playerPolicy(Recess);window.down=0;}
          const event=(code,active)=>document.body.dispatchEvent(new KeyboardEvent(
            active?'keydown':'keyup',{code,bubbles:true,cancelable:true}));
          const key={1:'KeyA',2:'KeyD',4:'Space',8:'KeyW',16:'KeyS',32:board.game.steer?'KeyE':'KeyS'};
          const bits=Controls.layout(board.game.keys);
          while(!board.done && ms>0) {
            const {held,pressed}=player(board);
            for(const bit of bits) {
              if(!(board.game.keys&bit)) continue;
              if((down&bit) && (!(held&bit) || (pressed&bit))) event(key[bit],false);
              if((pressed&bit) || ((held&bit) && !(down&bit))) event(key[bit],true);
            }
            down=held|pressed;
            advance(100);
            ms-=100;
          }
          if(board.done)for(const bit of bits)if(down&bit)event(key[bit],false);
        };
    }""")
    click(page,"solo")
    click(page,"practice")
    games=page.evaluate("Recess.catalog.map(g=>g.id)")
    assert len(games)==15
    if shots:
        shots.mkdir(exist_ok=True, parents=True)
    for g in games:
        click(page,"choose",f'[data-id="{g}"]')
        fits(page)
        assert page.locator(".panel-brief kbd:visible").count()==0,g
        click(page,"launch")
        page.evaluate("advance(2300);actFor(3200)")
        fits(page)
        assert page.locator(".overlay .pad").count()==1,g
        assert page.locator(".pad .key-name").count()==0,g
        assert page.locator(".stick").count()==int(g not in ("math","memory","music")),g
        if shots:
            page.screenshot(path=shots/f"{g}-play.png")
        # Return to the browser regularly so it can present frames and release
        # canvas buffers while we fast-forward a whole round.
        for _ in range(60):
            if page.evaluate("() => { actFor(1500); return board.done; }"):
                break
        assert page.evaluate("board.done"), g
        assert not errors,errors[:3]
        scores=page.evaluate("board.players.map(p=>p.score)")
        print(g,scores,flush=True)
        assert scores[0]>0,g
        assert page.locator(".panel-result").is_visible()
        if g=="memory":
            assert scores[0]==33
        if g=="math":
            assert scores[0]>=8
        click(page,"pick")
    assert not errors,errors
    page.context.close()


def beach_touch(browser):
    """Use ordinary taps on both engines, without a Chromium-only protocol."""
    page,errors=make_page(browser,"dist/goldfish-recess.html",390,844,touch=True)
    try:
        page.evaluate("""() => {
            const draw=Arena.Screen.prototype.draw;
            Arena.Screen.prototype.draw=function(s){window.board=s;draw.call(this,s)};
            Math.random=()=>.222;
        }""")
        click(page,"solo")
        click(page,"difficulty",'[data-value="0"]')
        click(page,"practice")
        click(page,"choose",'[data-id="shells"]')
        fits(page)
        click(page,"launch")
        page.evaluate("advance(2400)")
        fits(page)
        for key,axis,sign in [(8,"y",-1),(16,"y",1),(1,"x",-1),(2,"x",1)]:
            before=page.evaluate("board.players[0]."+axis)
            point=stick_point(page,sign if axis=="x" else 0,sign if axis=="y" else 0)
            page.touchscreen.tap(point["x"],point["y"])
            page.evaluate("advance(40)")
            after=page.evaluate("board.players[0]."+axis)
            assert (after-before)*sign>0,(key,before,after)

        page.keyboard.down("w")
        page.keyboard.down("d")
        page.evaluate("advance(520)")
        page.keyboard.up("w")
        page.keyboard.up("d")
        assert page.locator(".action-key .symbol").inner_text()=="掟"
        page.locator(".action-key").tap(timeout=3700)
        page.evaluate("advance(90)")
        assert page.evaluate("board.throws.length===1")
        page.keyboard.down("w")
        page.evaluate("advance(550)")
        page.keyboard.up("w")
        page.evaluate("for(let i=0;i<100 && !board.tide;i++) advance(50);advance(2100)")
        assert page.evaluate("!!board.players[0].wash")
        page.evaluate("advance(2450)")
        assert page.evaluate("!board.players[0].wash && board.players[0].y>165")
        assert not errors,errors
        print("Offline joystick, diagonal movement, throw and return to shore passed.")
    finally:
        page.context.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--webkit",action="store_true")
    parser.add_argument("--bundle",action="store_true",help="Play all rounds from the standalone build")
    args=parser.parse_args()
    with sync_playwright() as pw:
        if args.webkit:
            browser=pw.webkit.launch(executable_path=os.getenv("WEBKIT_PATH"))
        else:
            browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            path=os.environ.get("PLAY_SHOTS")
            playthrough(browser,Path(path) if path else None,args.bundle)
            beach_touch(browser)
        finally:
            browser.close()
