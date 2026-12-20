"""Check actual guest touch timing and channel choice against a running room."""
import argparse
import os
from playwright.sync_api import sync_playwright
from direct_play import instrument
from online_smoke import click, create_room, wait
from browser_smoke import fits
from touch_play import point, gesture, slide


def play(browser, url, server):
    pages = []
    errors = []
    try:
        for seat in range(2):
            page = browser.new_page(viewport={"width":844, "height":390}, is_mobile=True,
                                    has_touch=True, reduced_motion="reduce")
            pages.append(page)
            page.set_default_timeout(10000)
            page.on("pageerror", lambda e: errors.append(str(e)))
            instrument(page)
            if not seat:
                host = page
                page.goto(url)
                click(host, "online")
                create_room(host, server)
            else:
                guest = page
                guest.goto(url+"#join="+host.locator("#code").inner_text())
                wait(guest, "#code")
            page.evaluate("""() => {
                const draw=Arena.Screen.prototype.draw;
                window.turns=new Set();
                window.fired=false;
                window.moved=0;
                window.between=false;
                let prior;
                Arena.Screen.prototype.draw=function(s) {
                    const player=s.players[1];
                    turns.add(player.dir);
                    if(prior?.tick===s.tick && prior.x!==player.x) between=true;
                    prior={tick:s.tick,x:player.x};
                    if(s.shots.some(o=>o.i===1)) fired=true;
                    return draw.call(this,s);
                };
            }""")
        host.locator("#room-game").select_option("balloons")
        click(host, "start-room")
        for page in pages:
            wait(page, ".panel-brief")
        guest.set_viewport_size({"width":568,"height":260})
        fits(guest)
        guest.get_by_role("button", name="手掣調位").tap()
        guest.set_viewport_size({"width":844,"height":390})
        # A friend's Ready message can arrive between touch down and up.
        # The live count must update without replacing our finger's target.
        session = guest.context.new_cdp_session(guest)
        ready = guest.locator('[data-act="ready-room"]:enabled').element_handle()
        box = ready.bounding_box()
        gesture(session, "Start", {"id":1, "x":box["x"]+box["width"]/2, "y":box["y"]+box["height"]/2})
        click(host, "ready-room")
        wait(guest, '.ready-line:has-text("1 / 2")')
        assert ready.evaluate("button=>button.isConnected"), "A friend's Ready replaced the pressed button"
        gesture(session, "End")
        for page in pages:
            wait(page, "#field")
            page.locator("#count").wait_for(state="hidden")
            fits(page)

        # Read only channel counters, never message contents. The first
        # command must already be on its way when the pointer event bubbles.
        guest.evaluate("""() => {
            window.events=[];
            for(const type of ['pointerdown','pointermove','pointerup']) {
                let rtc,ws;
                document.addEventListener(type,()=>{
                    rtc=wireTotals.rtc.input||0;
                    ws=wireTotals.wsOut.input||0;
                },true);
                document.addEventListener(type,()=>{
                    if(type==='pointermove') moved++;
                    events.push([(wireTotals.rtc.input||0)-rtc,(wireTotals.wsOut.input||0)-ws]);
                });
            }
        }""")
        left, right, fire = point(guest, 1), point(guest, 2), point(guest, 4, 2)
        assert fire["x"] < left["x"] < right["x"], "Guest lost their chosen hand"
        assert point(host, 2)["x"] < point(host, 4)["x"], "Guest changed the host's pad"
        assert guest.locator(".score.mine span").inner_text()=="2P 你"
        assert host.locator(".score.mine span").inner_text()=="1P 你"
        gesture(session, "Start", left, fire)
        counts = guest.evaluate("events")
        sent = [0, 1] if server else [1, 0]
        assert counts == [sent, sent], counts
        for page in pages:
            page.wait_for_function("() => turns.has(-1) && fired")
        slide(guest, session, {**left, "x": left["x"]-4}, fire)
        assert guest.evaluate("events.at(-1)") == [0, 0]
        slide(guest, session, right, fire)
        assert guest.evaluate("events.at(-1)") == sent
        for page in pages:
            page.wait_for_function("() => turns.has(1)")
        guest.wait_for_function("() => between", timeout=2300)
        gesture(session, "End")
        assert guest.evaluate("events.slice(-2)") == [sent, sent]
        assert not errors, errors
        print("Vercel" if server else "WebRTC", "Overlapping Ready taps worked. Input sent on touch, turn and release. No duplicate on drift.", flush=True)
    finally:
        for page in reversed(pages):
            page.context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:46734/")
    args = parser.parse_args()
    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        for server in (False, True):
            play(browser, args.url.rstrip("/")+"/", server)
        browser.close()
