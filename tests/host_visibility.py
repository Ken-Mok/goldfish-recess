"""Exercise host visibility in two real tabs with synthetic mobile visibility events."""
import argparse
import os

from playwright.sync_api import sync_playwright

from browser_smoke import make_page
from direct_play import instrument
from online_smoke import click, create_room, track_connection


def hide(page, hidden):
    page.evaluate("""hidden => {
        Object.defineProperties(document, {
            hidden: {configurable:true, value:hidden},
            visibilityState: {configurable:true, value:hidden ? 'hidden' : 'visible'}
        });
        document.dispatchEvent(new Event('visibilitychange'));
    }""", hidden)


def solo(browser):
    page, errors = make_page(browser, "dist/goldfish-recess.html", 390, 844, touch=True)
    try:
        click(page, "solo")
        click(page, "practice")
        page.locator('[data-act="choose"][data-id="dragon"]').tap()
        click(page, "launch")
        page.evaluate("advance(2800)")
        before = page.locator("#time").inner_text()
        hide(page, True)
        page.locator(".panel-paused").wait_for()
        hide(page, False)
        page.evaluate("advance(4000)")
        assert page.locator("#time").text_content() == before
        assert page.locator(".panel-paused").is_visible()
        click(page, "resume")
        page.evaluate("advance(2500)")
        assert int(page.locator("#time").inner_text()) < int(before)
        assert not errors, errors
    finally:
        page.context.close()


def open_pair(browsers, url, server, game="dragon", init=None):
    pages = []
    for index, browser in enumerate(browsers):
        page = browser.new_page(viewport={"width": 740, "height": 360}, has_touch=True,
                                is_mobile=True, reduced_motion="reduce")
        pages.append(page)
        page.set_default_timeout(12000)
        page.add_init_script("localStorage.setItem('goldfish-recess.v1', JSON.stringify({audio:false}))")
        if init:
            page.add_init_script(init)
        instrument(page)
        page.goto(url)
        track_connection(page)
        click(page, "online")
        if index:
            page.locator("#room-code").fill(pages[0].locator("#code").inner_text())
            click(page, "join-room")
        else:
            create_room(page, server)
        page.locator("#code").wait_for()
    host, guest = pages
    host.locator("#room-game").select_option(game)
    host.locator('[data-act="start-room"]:enabled').wait_for()
    click(host, "start-room")
    for page in pages:
        click(page, "ready-room")
    for page in pages:
        page.locator("#field").wait_for()
        page.wait_for_function("() => testSeat.room.stage==='play' && testSeat.room.round.tick>1")
    return host, guest


def visibility(browsers, url, server):
    host, guest = open_pair(browsers, url, server)
    try:
        # A hidden guest does not stop the shared clock.
        guest.keyboard.down("s")
        host.wait_for_function("() => testSeat.room.round.players[1].dy>0")
        hide(guest, True)
        tick = host.evaluate("testSeat.room.round.tick")
        host.wait_for_function("t => testSeat.room.round.tick>t+12", arg=tick)
        assert host.locator("#host-status").is_hidden()
        assert host.evaluate("testSeat.room.round.players[1].dy") == 0
        guest.keyboard.up("s")
        hide(guest, False)
        guest.wait_for_function("t => testSeat.room.round.tick>t", arg=tick)
        if server:
            hide(host, True)
            tick = guest.evaluate("testSeat.room.round.tick")
            guest.wait_for_function("t => testSeat.room.round.tick>t+18", arg=tick)
            assert guest.locator("#host-status").is_hidden()
            hide(host, False)
            print("The server clock kept running with either tab hidden.", flush=True)
            return

        run = host.evaluate("testSeat.room.run")
        guest.keyboard.down("a")
        host.wait_for_function("() => testSeat.room.round.players[1].dir<0")
        hide(host, True)
        paused = host.evaluate("testSeat.room.round.tick")
        host.wait_for_timeout(350)
        assert host.evaluate("testSeat.room.round.tick") == paused, "The hidden host kept playing"
        status = guest.locator("#host-status")
        status.wait_for()
        assert "暫停" in status.inner_text()
        assert guest.evaluate("testSeat.room.round.tick") == paused
        guest.keyboard.up("a")
        guest.keyboard.press("d")
        # Signalling renewal and a fresh data channel must both recover the pause.
        host.evaluate("testSeat.connect(true)")
        host.wait_for_function("() => wireTotals.wsIn.welcome>=2 && !testSeat.pending")
        guest.evaluate("lastGameChannel.close()")
        guest.wait_for_function("() => wireTotals.rtc.hello>=2 && lastGameChannel.readyState==='open'")
        status.wait_for()
        assert "暫停" in status.inner_text()
        assert guest.evaluate("testSeat.room.round.tick") == paused
        hide(host, False)
        for page in (host, guest):
            page.locator("#host-status").wait_for(state="hidden")
            page.wait_for_function("t => testSeat.room.round.tick>t+5", arg=paused)
            assert page.locator("#count").is_hidden()
            assert page.evaluate("testSeat.room.run") == run
            assert page.evaluate("testSeat.room.round.players[1].dir") == 0
        guest.keyboard.down("d")
        host.wait_for_function("() => testSeat.room.round.players[1].dir>0")
        guest.keyboard.up("d")
        # Suppress packets altogether. A guest cannot infer a pause from silence.
        host.evaluate("""() => {
            const send=RTCDataChannel.prototype.send;
            RTCDataChannel.prototype.send=function() {};
            window.restoreSending=()=>{RTCDataChannel.prototype.send=send;};
        }""")
        status.wait_for()
        assert "等緊" in status.inner_text() and "暫停" not in status.inner_text()
        host.evaluate("restoreSending()")
        status.wait_for(state="hidden")
        # A missing resume notification must not strand a guest on a paused board.
        hide(host, True)
        status.wait_for()
        host.evaluate("""() => {
            const send=RTCDataChannel.prototype.send;
            RTCDataChannel.prototype.send=function(raw) {
                if(JSON.parse(raw).type==='board') {
                    RTCDataChannel.prototype.send=send;
                    window.droppedResume=true;
                    return;
                }
                return send.call(this,raw);
            };
        }""")
        hide(host, False)
        assert host.evaluate("window.droppedResume")
        status.wait_for(state="hidden")
        guest.keyboard.down("w")
        host.wait_for_function("() => testSeat.room.round.players[1].dy<0")
        guest.keyboard.up("w")
        print(browsers[0].browser_type.name, "host pause, guest, reconnect, resume and lost updates passed.",
              flush=True)
    finally:
        guest.context.close()
        host.context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:46734/")
    parser.add_argument("--mixed", action="store_true")
    args = parser.parse_args()
    with sync_playwright() as pw:
        chromium = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        webkit = pw.webkit.launch(executable_path=os.getenv("WEBKIT_PATH")) if args.mixed else chromium
        try:
            url = args.url.rstrip("/") + "/"
            solo(chromium)
            visibility([chromium, webkit], url, False)
            if args.mixed:
                visibility([webkit, chromium], url, False)
            visibility([chromium, webkit], url, True)
        finally:
            if args.mixed:
                webkit.close()
            chromium.close()
