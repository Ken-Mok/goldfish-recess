"""Play a real four-client match over HTTP or HTTPS without a simulated clock."""
import argparse
import os
import re
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

from browser_smoke import fits
from touch_play import observe_badges, point


def click(page, name):
    page.locator(f'button[data-act="{name}"]:visible').first.click()


def paddle_left(page):
    touch=point(page,1)
    page.touchscreen.tap(round(touch["x"]),round(touch["y"]))


def wait_for_clear_water(host, seat):
    """Isolate a one-point stroke from rock stuns and five-point currents."""
    host.wait_for_function("""i => {
        const board=window.riverBoard || window.testSeat?.room?.round, p=board?.players[i];
        if (!p || p.hurt) return false;
        // Leave space for input latency and the short coasting window.
        // A ripple that is still forming after that window is harmless.
        return !board.objects.some(o => Math.abs(o.y-p.y)<26 &&
            o.x>p.x-33 && o.x<p.x+110 && !(o.forms>board.tick+33));
    }""", arg=seat, timeout=15000)


def opening_strokes(players):
    host=players[0]
    for i,player in enumerate(players):
        wait_for_clear_water(host,i)
        if i%2:
            paddle_left(player)
        else:
            player.keyboard.press("ArrowLeft" if i else "a")
    for player in players:
        try:
            player.wait_for_function("""() => {
                const scores=[...document.querySelectorAll('.score strong')];
                return scores.length===4 && scores.every(n=>n.textContent==='1');
            }""")
        except Exception:
            print("Scores after the opening strokes",[
                p.locator(".score strong").all_text_contents() for p in players],flush=True)
            raise


def wait(page, selector, timeout=15000):
    try:
        page.locator(selector).first.wait_for(state="visible", timeout=timeout)
    except Exception:
        print("Expected", selector, "on", page.url, page.locator("body").inner_text()[:320])
        raise


def expect_title(page, url, code=None):
    """Generic links and invitations must not open a socket on arrival."""
    sockets=[]
    page.on("websocket",lambda ws:sockets.append(ws.url))
    page.goto(url)
    check_title(page,code)
    assert not sockets
    return sockets


def check_title(page, code=None):
    wait(page,'#main-menu [data-act="solo"]')
    assert page.locator("#title-art").is_visible()
    assert page.locator("#main-menu button").count()==2
    assert not page.locator('#party,[data-act="party"],[data-act="humans"]').count()
    assert page.locator('#main-menu [data-act="solo"]').inner_text()=="一個人玩"
    online=page.locator('#main-menu [data-act="online"]')
    assert online.inner_text().startswith("連機對戰")
    if code:
        assert code in online.inner_text()
    else:
        assert online.inner_text()=="連機對戰"
    assert not page.locator("#room-code").count()
    assert page.locator("#shade").is_hidden()
    fits(page)


def track_connection(page):
    # Test-only handle. Keep both private keys entirely inside the browser.
    page.evaluate("""() => {
        const connect = Online.Connection.prototype.connect;
        Online.Connection.prototype.connect = function (...args) {
            window.testSeat = this;
            return connect.apply(this, args);
        };
    }""")


def drop_first_welcome(page):
    """Lose the new socket just as it takes the original connection's place."""
    page.evaluate("""() => {
        const seat = window.testSeat;
        window.firstSocket = seat.socket;
        seat.connect(true);
        const replacement = seat.pending;
        replacement.addEventListener('message', event => {
            if (JSON.parse(event.data).type !== 'welcome') return;
            event.stopImmediatePropagation();
            window.lostWelcome = true;
            replacement.close();
        }, {once:true, capture:true});
    }""")
    page.wait_for_function("""() => {
        const seat = window.testSeat;
        return window.lostWelcome && seat.socket !== window.firstSocket &&
            seat.socket?.readyState === WebSocket.OPEN && !seat.deadline &&
            seat.room?.stage === 'brief' && seat.room.ready[seat.seat] &&
            seat.room.members.every(member => member === 'here') && !seat.pending;
    }""", timeout=18000)
    assert page.evaluate("""() => {
        const seat = window.testSeat;
        return seat.seat === 1 && !!seat.handoffKey &&
            !JSON.stringify(sessionStorage).includes(seat.handoffKey) &&
            !location.href.includes(seat.token) && !location.href.includes(seat.handoffKey);
    }""")


def miss_once_during_resume(page):
    """A single worker cannot find the room while the others are still playing."""
    page.evaluate("""() => {
        const seat=window.testSeat,connect=seat.connect;
        seat.connect=function(...args) {
            this.connect=connect;
            connect.apply(this,args);
            this.socket.addEventListener('open',event=>{
                event.stopImmediatePropagation();
                window.transientRoomMiss=true;
                this.socket.dispatchEvent(new MessageEvent('message',{
                    data:JSON.stringify({type:'error',code:'missing'})
                }));
            },{capture:true,once:true});
        };
        seat.socket.close();
    }""")
    page.wait_for_function("""() => {
        const seat = window.testSeat;
        return window.transientRoomMiss && seat.seat===1 &&
            seat.socket?.readyState===WebSocket.OPEN && !seat.deadline &&
            seat.room?.stage==='brief' && seat.room.ready[seat.seat] &&
            seat.room.members.every(member=>member==='here');
    }""",timeout=14000)


def create_room(host, server=False):
    direct=host.locator('[data-act="mode-room"][data-value="webrtc"]')
    assert direct.get_attribute('aria-pressed')=='true'
    if server:
        option=host.locator('[data-act="mode-room"][data-value="server"]')
        option.press('Enter')
        assert option.get_attribute('aria-pressed')=='true'
    click(host,"create-room")
    wait(host,'#room-transport:has-text("Vercel")' if server else '#room-transport:has-text("WebRTC")')


def match(browser, url, shots, server=False):
    issues = []
    pages = []
    def snapshot(page, name):
        if shots:
            page.wait_for_timeout(210)
            page.screenshot(path=str(Path(shots) / (name + ".png")))

    def new_page(width=1280, height=800, mobile=False):
        page = browser.new_page(viewport={"width":width,"height":height}, has_touch=mobile,
                                is_mobile=mobile, reduced_motion="reduce")
        page.set_default_timeout(9000)
        page.on("pageerror", lambda exc: issues.append(str(exc)))
        page.on("console", lambda msg: issues.append(msg.text[:240]) if msg.type=="error" else None)
        page.on("requestfailed", lambda r: issues.append(r.url[:150]))
        pages.append(page)
        return page

    try:
        host = new_page()
        host_sockets=expect_title(host,url)
        track_connection(host)
        snapshot(host,"home")
        click(host,"solo")
        assert host.locator(".tag").all_inner_texts()==["1P","電腦","電腦","電腦"]
        click(host,"home")
        click(host,"online")
        wait(host,"#room-code")
        host.keyboard.press("Escape")
        check_title(host)
        assert not host_sockets
        click(host,"online")
        create_room(host,server)
        wait(host,"#code")
        code = host.locator("#code").inner_text()
        assert re.fullmatch("[A-HJ-NP-Z2-9]{6}",code)
        assert host.locator('[data-act="start-room"]').is_disabled()
        invite = url + "#room=" + code
        assert host.url == invite
        host.context.grant_permissions(["clipboard-read","clipboard-write"], origin=url.rstrip("/"))
        click(host,"copy-room")
        host.wait_for_function("async url => await navigator.clipboard.readText() === url",arg=invite)
        snapshot(host,"online-host")
        second = new_page(390,844,True)
        invitation_sockets=expect_title(second,invite,code)
        snapshot(second,"home-invitation")
        click(second,"solo")
        click(second,"home")
        check_title(second,code)
        assert not invitation_sockets
        track_connection(second)
        second.locator('button[data-act="online"]').tap()
        wait(second,"#code")
        fits(second)
        snapshot(second,"online-guest")
        third = new_page(740,390,True)
        old_sockets=expect_title(third,url+"#online")
        assert third.url==url
        third.keyboard.press("ArrowDown")
        third.keyboard.press("Enter")
        wait(third,"#room-code")
        assert not old_sockets
        third.locator("#room-code").fill(code.lower())
        third.keyboard.press("Enter")
        wait(third,"#code")
        fourth = new_page(360,640,True)
        scan=url+"#join="+code
        fourth.goto(scan)
        wait(fourth,"#code")
        players = pages.copy()
        for player in players:
            wait(player,".person.here:nth-child(4)")
            assert player.locator("#code").inner_text() == code
            fits(player)
        snapshot(fourth,"online-full")
        extra = new_page(412,915,True)
        extra.goto(scan)
        wait(extra,"#room-note.notice")
        assert "四位" in extra.locator("#room-note").inner_text()
        click(extra,"home")
        check_title(extra)
        assert extra.url==url
        extra.close()
        print("Four independent seats via invitation, code and scan. Fifth player turned away.", flush=True)
        host.locator("#room-game").select_option("dragon")
        wait(second, ".instructions:has-text('龍舟爭霸')")
        click(host,"start-room")
        for player in players:
            wait(player,".panel-brief")
            fits(player)
        snapshot(third,"online-brief")
        click(second,"ready-room")
        wait(host,".ready-line:has-text('1 / 4')")
        drop_first_welcome(second)
        wait(host,".ready-line:has-text('1 / 4')")
        print("A lost handoff welcome recovered the same seat and Ready choice.",flush=True)
        miss_once_during_resume(second)
        wait(host,".ready-line:has-text('1 / 4')")
        print("A transient room lookup miss retained the seat and Ready choice.",flush=True)
        for phone in (second,third,fourth):
            observe_badges(phone)
            phone.evaluate("""() => {
                const draw=Arena.Screen.prototype.draw;
                window.marked=0;
                window.markerError=false;
                Arena.Screen.prototype.draw=function(s) {
                    const seat=s.players[this.seat];
                    draw.call(this,s);
                    const badge=badges.at(-1);
                    if(!badge || Math.abs(badge.x-seat.x)>1 || Math.abs(badge.y-seat.y-11)>1)
                        markerError=true;
                    marked++;
                };
            }""")
        for player in (host,third):
            click(player,"ready-room")
        wait(host,".ready-line:has-text('3 / 4')")
        assert host.locator("#field").count()==0
        click(fourth,"ready-room")
        for player in players:
            wait(player,"#field")
            player.wait_for_selector("#count", state="hidden")
        opening_strokes(players)
        # Splash while the boats are still together, before inspecting each
        # layout. A rock can stun the host during a slow series of screenshots.
        wait(host,'.action-key[data-state="ready"]')
        host.keyboard.press("Space")
        second.locator('.action-key[data-state="defend"]').tap(timeout=3000)
        second.wait_for_function("() => testSeat.room.round.players[1].reaction==='block'",timeout=3500)
        assert second.evaluate("testSeat.room.round.players[1].chain")==1
        wait(host,'.action-key[data-state="charging"]')
        print("A keyboard wave reached the next tied seat and a touch block preserved the combo.",flush=True)
        for i,player in enumerate(players):
            assert player.locator(".pad>span").inner_text() == f"{i+1}P"
            assert player.locator(".score.mine span").inner_text() == f"{i+1}P 你"
            if i:
                assert player.evaluate("marked>0 && !markerError"), (i,"wrong boat marker")
                # Stun and splash warnings briefly replace the normal hint.
                wait(player,'.phone-guide:has-text("綠色")',timeout=4500)
                assert player.locator(".stick.free").count()==1
            fits(player)
        print("All three guest phones marked their own boat and score.",flush=True)
        snapshot(fourth,"online-game")
        click(third,"pause")
        wait(third,".panel-onlineLeave")
        click(third,"stay-room")
        second.reload()
        wait(second,"#field")
        assert second.locator(".score.mine span").inner_text() == "2P 你"
        for seat in (1,3):
            wait_for_clear_water(host,seat)
            players[seat].keyboard.press("d")
        host.wait_for_function("() => document.querySelector('#score-1').textContent==='2' && document.querySelector('#score-3').textContent==='2'")
        print("Four inputs reached every screen. Seat 2 resumed by refreshing mid-round.", flush=True)
        for player in players:
            wait(player,".panel-result",timeout=34000)
            scores=player.locator(".standing strong").all_inner_texts()
            assert scores==["2 分","2 分","1 分","1 分"],scores
            assert player.locator(".standing .prize small").all_inner_texts()==["共 4 粒","共 4 粒","共 2 粒","共 2 粒"]
            fits(player)
        snapshot(host,"online-result")
        # Pause delivery of a real replacement welcome while the server
        # retires the original host socket. Click only once in that window.
        host.evaluate("""() => {
            const seat=testSeat;
            seat.connect(true);
            const socket=seat.pending,receive=socket.onmessage,queued=[];
            let hold=true;
            window.resumeNextSocket=()=>{
                hold=false;
                for(const event of queued.splice(0)) socket.onmessage(event);
            };
            socket.onmessage=event=>{
                if(hold) {
                    queued.push(event);
                    if(JSON.parse(event.data).type==='welcome') window.nextWelcomeHeld=true;
                    return;
                }
                const packet=JSON.parse(event.data);
                if(packet.type==='room' && packet.stage==='final' && !window.nextReplyLost)
                    window.nextReplyLost=true;
                else receive(event);
            };
        }""")
        host.wait_for_function("() => window.nextWelcomeHeld && testSeat.socket.readyState===WebSocket.CLOSED",
                               timeout=6000)
        click(host,"next-room")
        host.evaluate("resumeNextSocket()")
        host.wait_for_function("() => window.nextReplyLost && testSeat.room?.stage==='final'")
        for player in players:
            wait(player,".panel-final")
            assert player.locator(".winner").count()==2
            fits(player)
        click(host,"back-lobby")
        for player in players:
            wait(player,"#code")
            assert player.locator("#code").inner_text()==code
        click(host,"exit-room")
        wait(second,"#room-game")
        for player in (fourth,third,second):
            click(player,"exit-room")
        for player in players:
            check_title(player)
            assert player.url==url
        print("Four matching scoreboards, tied medals, replay and host transfer passed.",flush=True)
    finally:
        for page in pages:
            if not page.is_closed():
                page.context.close()
        if issues:
            print("Browser errors",issues[:8])
    assert not issues, issues


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("url",nargs="?",default="http://127.0.0.1:46734/")
    parser.add_argument("--shots")
    parser.add_argument("--server",action="store_true")
    args=parser.parse_args()
    url=urlsplit(args.url)
    assert url.scheme in ("http","https") and not url.username and url.path in ("","/")
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            match(browser,f"{url.scheme}://{url.netloc}/",args.shots,args.server)
        finally:
            browser.close()
