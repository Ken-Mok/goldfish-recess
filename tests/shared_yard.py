"""Check shared fields from all phone seats, including overlapping positions."""
import argparse
import os
from playwright.sync_api import sync_playwright
from touch_play import practice, observe_badges, point, gesture, slide, active, motion
from browser_smoke import fits, stick_point

GAMES = ("parcel", "buns", "hoops", "orders", "lights", "treasure", "balloons", "hurdles", "flight", "dragon", "fishing")


def play(browser, game, webkit=False):
    page, errors = practice(browser, game, (390, 844))
    observe_badges(page)
    assert page.locator(".stick.free").count() == 1, game
    assert page.locator(".action-key").count() == 1, game
    if not webkit:
        session = page.context.new_cdp_session(page)
        if game=="lights":
            page.evaluate("while(state.phase!=='green') advance(34)")
        before=motion(page,0)
        action=point(page,4,2)
        gesture(session, "Start", stick_point(page, 0, .8, .6, 1), action)
        assert active(page) == [2, 16, 4], (game, active(page))
        after=motion(page,100)
        if game=="flight":
            # Flapping beats downward steering for a moment. The same thumb
            # must regain height control without lifting either contact.
            assert after["x"]>before["x"]+4 and after["y"]<before["y"]-3, (game,before,after)
            assert after["dy"]>0
            after=motion(page,400)
        assert after["x"]>before["x"]+4 and after["y"]>before["y"]+3, (game,before,after)
        slide(page,session,stick_point(page,0,-.8,-.6,1),action)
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
            const screen=new Arena.Screen(canvas,round,[0,1,2,3],seat,seat);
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
