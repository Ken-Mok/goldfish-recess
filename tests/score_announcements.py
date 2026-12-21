"""Check the score live region through keyboard play and independent room guests."""
import argparse
from contextlib import contextmanager
import os
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

from browser_smoke import button, make_page
from online_smoke import track_connection


STATUS = "#score-announcer"
ANNOUNCEMENTS = """() => {
    const region=document.querySelector('#score-announcer');
    window.scoreMessages=[];
    new MutationObserver(()=>{
        if(region.textContent) scoreMessages.push(region.textContent);
    }).observe(region,{childList:true,characterData:true,subtree:true});
}"""
BOARD = """() => {
    const draw=Arena.Screen.prototype.draw;
    Arena.Screen.prototype.draw=function(board) {
        window.scoreBoard=board;
        return draw.call(this,board);
    };
}"""
KEYS = {1: "a", 4: "Space", 2: "d"}


def keyboard_click(page, name, attr=""):
    button(page, name, attr).focus()
    page.keyboard.press("Enter")


def live(page):
    return page.locator(STATUS).text_content()


def messages(page):
    return page.evaluate("scoreMessages")


def check_ax(page, expected):
    cdp = page.context.new_cdp_session(page)
    root = cdp.send("DOM.getDocument")["root"]["nodeId"]
    node_id = cdp.send("DOM.querySelector", {"nodeId": root, "selector": STATUS})["nodeId"]
    nodes = cdp.send("Accessibility.getPartialAXTree", {"nodeId": node_id})["nodes"]
    status = next(node for node in nodes if node["role"]["value"] == "status")
    props = {p["name"]: p["value"]["value"] for p in status["properties"]}
    assert not status["ignored"] and props["live"] == "polite" and props["atomic"] is True
    assert any(node.get("name", {}).get("value") == expected for node in nodes), nodes
    cdp.detach()


def practice(browser, game, file):
    page, errors = make_page(browser, file, 1024, 740)
    page.evaluate(ANNOUNCEMENTS)
    page.evaluate(BOARD)
    page.evaluate("Math.random=()=>.222")
    for action in ("solo", "practice"):
        keyboard_click(page, action)
    keyboard_click(page, "choose", f'[data-id="{game}"]')
    keyboard_click(page, "launch")
    assert live(page) == "" and not messages(page)
    assert page.locator("#announcer").text_content().startswith(page.locator(".caption h2").text_content())
    return page, errors


def math_key(page, board):
    values = page.evaluate("""source => {
        const state=source==='local'?scoreBoard:testSeat.room.round;
        return state.question.map(term=>{
            const [a,op,b]=term.split(' ');
            return op==='+'?Number(a)+Number(b):Number(a)-Number(b);
        });
    }""", board)
    return KEYS[1 if values[0] > values[1] else 2 if values[0] < values[1] else 4]


def offline_math(browser, file):
    page, errors = practice(browser, "math", file)
    try:
        page.evaluate("advance(2300)")
        page.keyboard.press(math_key(page, "local"))
        page.evaluate("advance(2200)")
        assert page.evaluate("scoreBoard.phase==='play'") and not messages(page)
        page.evaluate("advance(930)")
        assert page.evaluate("scoreBoard.phase==='reveal' && scoreBoard.players[0].score===2")
        assert live(page) == "加 2 分，而家 2 分。"
        check_ax(page, live(page))
        assert not errors, errors
        print("Offline keyboard maths waited for reveal. The AX tree exposed one polite atomic score.", flush=True)
    finally:
        page.context.close()


def offline_lights(browser, file):
    page, errors = practice(browser, "lights", file)
    try:
        page.evaluate("advance(3500)")
        assert page.evaluate("scoreBoard.phase==='green'")
        # Put ordinary game pickups on a short, deterministic keyboard path.
        page.keyboard.down("d")
        page.keyboard.press("Space")
        for gold in (True, False, False):
            page.evaluate("""gold => {
                const p=scoreBoard.players[0];
                scoreBoard.objects=[{x:p.x+12,y:p.y,gold}];
                advance(70);
            }""", gold)
        page.keyboard.up("d")
        assert page.locator("#score-0").text_content() == "5"
        assert not messages(page)
        page.evaluate("advance(850)")
        gain = "加 5 分，而家 5 分。"
        assert messages(page) == [gain]
        page.evaluate("""() => {
            while(scoreBoard.phase!=='red') advance(17);
        }""")
        page.keyboard.press("Space")
        page.evaluate("advance(34)")
        page.keyboard.press("Space")
        page.evaluate("advance(34)")
        assert page.locator("#score-0").text_content() == "0"
        assert messages(page) == [gain]
        page.evaluate("""() => {
            while(scoreBoard.phase!=='green') advance(17);
            advance(700);
        }""")
        loss = "扣 5 分，而家 0 分。"
        assert messages(page) == [gain, loss]
        page.evaluate("""() => {
            const p=scoreBoard.players[0];
            scoreBoard.objects=[{x:p.x,y:p.y,gold:false}];
            advance(34);
        }""")
        assert page.locator("#score-0").text_content() == "1"
        page.keyboard.press("Escape")
        page.evaluate("advance(3000)")
        assert live(page) == "" and messages(page) == [gain, loss]
        page.keyboard.press("Escape")
        page.evaluate("advance(1100)")
        assert live(page) == "" and messages(page) == [gain, loss]
        page.evaluate("advance(32000)")
        assert page.locator(".panel-result").is_visible() and live(page) == ""
        assert "完成" in page.locator("#announcer").text_content()
        keyboard_click(page, "launch")
        assert live(page) == "" and page.locator("#score-0").text_content() == "0"
        assert not errors, errors
        print("Offline keys collected and lost five points in batches. Red, pause, results and replay stayed clear.", flush=True)
    finally:
        page.context.close()


@contextmanager
def room(browser, url, server, game):
    pages = [browser.new_page(viewport={"width": 1024, "height": 740}, reduced_motion="reduce") for _ in range(2)]
    host, guest = pages
    errors = []
    try:
        for page in pages:
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(url) else route.abort())
            page.add_init_script("""{
                const RTC=RTCPeerConnection;
                window.RTCPeerConnection=class extends RTC {
                    constructor(config) {super({...config,iceServers:[]});}
                };
            }""")
            page.goto(url)
            track_connection(page)
            page.evaluate(ANNOUNCEMENTS)
            keyboard_click(page, "online")
        if server:
            host.locator('[data-act="mode-room"][data-value="server"]').click()
        keyboard_click(host, "create-room")
        guest.locator("#room-code").fill(host.locator("#code").inner_text())
        guest.keyboard.press("Enter")
        host.locator('[data-act="start-room"]:enabled').wait_for()
        host.locator("#room-game").select_option(game)
        keyboard_click(host, "start-room")
        for page in (guest, host):
            keyboard_click(page, "ready-room")
        for seat, page in enumerate(pages):
            page.wait_for_function("() => testSeat.room?.stage==='play'")
            assert page.evaluate("testSeat.seat") == seat
            assert page.evaluate("testSeat.mode") == ("server" if server else "webrtc")
            assert not messages(page)
        yield host, guest
        assert not errors, errors
    finally:
        for page in reversed(pages):
            page.context.close()


def online_math(browser, url, server):
    with room(browser, url, server, "math") as (host, guest):
        host.keyboard.press(math_key(host, "remote"))
        host.wait_for_function("() => testSeat.room.round.players[0].answer===true")
        assert not messages(host) and not messages(guest)
        host.wait_for_function("() => scoreMessages.length===1")
        assert messages(host) == ["加 2 分，而家 2 分。"]
        assert not messages(guest)
        guest.wait_for_function("() => testSeat.room.round.index===1 && testSeat.room.round.phase==='play'")
        guest.keyboard.press(math_key(guest, "remote"))
        guest.wait_for_function("() => testSeat.room.round.players[1].answer===true")
        assert not messages(guest)
        guest.wait_for_function("() => testSeat.room.round.index===1 && testSeat.room.round.phase==='reveal'")
        assert guest.evaluate("testSeat.room.round.players[1].score") == 2
        # A same-run socket handoff must keep the batch and its original seat.
        guest.evaluate("""() => {
            window.beforeRenew=testSeat.socket;
            testSeat.connect(true);
        }""")
        guest.wait_for_function("() => testSeat.socket!==beforeRenew && !testSeat.pending && scoreMessages.length===1")
        assert messages(host) == messages(guest) == ["加 2 分，而家 2 分。"]
        check_ax(guest, live(guest))
        guest.keyboard.press("Escape")
        guest.locator(".panel-onlineLeave").wait_for()
        assert live(guest) == ""
        keyboard_click(guest, "stay-room")
        assert not live(guest) and messages(guest) == ["加 2 分，而家 2 分。"]
        print("Live maths kept the guest's score batch through socket renewal and cleared it on leave.", flush=True)
        if server:
            guest.wait_for_function("() => testSeat.room.round.index===2 && testSeat.room.round.phase==='play'")
            guest.keyboard.press(math_key(guest, "remote"))
            guest.wait_for_function("() => testSeat.room.round.index===2 && testSeat.room.round.phase==='reveal'")
            assert guest.evaluate("testSeat.room.round.players[1].score") == 4
            guest.evaluate("""() => {
                window.resumeSeat=testSeat.retrySeat.bind(testSeat);
                testSeat.retrySeat=()=>{};
                testSeat.socket.close();
            }""")
            guest.wait_for_function("() => testSeat.room===null")
            # Hold the real disconnection longer than the batching window.
            guest.wait_for_timeout(1050)
            assert not live(guest) and messages(guest) == ["加 2 分，而家 2 分。"], messages(guest)
            guest.evaluate("resumeSeat()")
            guest.wait_for_function("() => testSeat.room?.stage==='play'")
            assert not live(guest) and messages(guest) == ["加 2 分，而家 2 分。"]
            print("A disconnected server guest discarded its queued score and did not replay it on rejoin.", flush=True)



def online_memory(browser, url, server):
    with room(browser, url, server, "memory") as (host, guest):
        prompts = []
        for i in range(3):
            for page in (host, guest):
                page.wait_for_function("""index => {
                    const r=testSeat.room.round;
                    return r.phase==='show' && r.index===0 && r.display===index;
                }""", arg=i)
                assert page.evaluate("""() => {
                    const r=testSeat.room.round;
                    return !('patterns' in r) && r.sequence.filter(Boolean).length===1;
                }""")
                assert live(page) == "" and not messages(page)
            prompts.append(guest.evaluate("testSeat.room.round.sequence[testSeat.room.round.display]"))
        guest.wait_for_function("() => testSeat.room.round.phase==='play'")
        for index, bit in enumerate(prompts, 1):
            guest.keyboard.press(KEYS[bit])
            guest.wait_for_function("n => testSeat.room.round.players[1].answers.length===n", arg=index)
        for page in (host, guest):
            assert page.evaluate("testSeat.room.round.players[1].answers.every(n=>n===0)")
            assert live(page) == "" and not messages(page)
        guest.wait_for_function("() => scoreMessages.length===1")
        assert messages(guest) == ["加 5 分，而家 5 分。"]
        assert not messages(host)
        print("Live memory kept prompts and sealed taps out of both score regions and announced only the guest's reveal score.", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--file", default="index.html")
    parser.add_argument("--url", help="Run the real-room checks against a loopback server")
    parser.add_argument("--server", action="store_true", help="Use server rooms for the real-room checks")
    args = parser.parse_args()
    if args.url:
        location = urlsplit(args.url)
        if location.scheme != "http" or location.hostname != "127.0.0.1" or location.path not in ("", "/"):
            parser.error("--url must be the root of an HTTP loopback server at 127.0.0.1")
        url = args.url.rstrip("/") + "/"
    elif args.server:
        parser.error("--server requires --url")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),
                                     args=["--disable-features=WebRtcHideLocalIpsWithMdns"] if args.url else [])
        try:
            if args.url:
                online_math(browser, url, args.server)
                online_memory(browser, url, args.server)
            else:
                offline_math(browser, args.file)
                offline_lights(browser, args.file)
        finally:
            browser.close()
