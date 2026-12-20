"""Exercise actual WebRTC data channels, counting message types and sizes only."""
import argparse
import os

from playwright.sync_api import sync_playwright
from browser_smoke import fits
from online_smoke import click, opening_strokes, paddle_left, track_connection, wait, wait_for_clear_water


# Do not retain SDP, candidates, room keys or message bodies in diagnostics.
MEASURE="""() => {
    const totals={wsIn:{},wsOut:{},rtc:{},bytes:0,directBytes:0};
    window.wireTotals=totals;
    const measure=(route,raw)=>{
        const key=JSON.parse(raw).type;
        totals[route][key]=(totals[route][key]||0)+1;
        totals[route==='rtc'?'directBytes':'bytes']+=new TextEncoder().encode(raw).length;
    };
    window.WebSocket=class extends WebSocket {
        constructor(...args) {
            super(...args);
            this.addEventListener('message',e=>measure('wsIn',e.data));
        }
        send(raw) {measure('wsOut',raw);return super.send(raw);}
    };
    if(typeof RTCDataChannel==='undefined') return;
    const send=RTCDataChannel.prototype.send;
    RTCDataChannel.prototype.send=function(raw) {
        window.lastGameChannel=this;
        measure('rtc',raw);
        return send.call(this,raw);
    };
}"""


def instrument(page):
    page.add_init_script("("+MEASURE+")()")


def selection(browser,url):
    host=browser.new_page(viewport={"width":360,"height":640},is_mobile=True,has_touch=True)
    other=browser.new_page(viewport={"width":740,"height":390},is_mobile=True,has_touch=True)
    try:
        instrument(host)
        host.goto(url)
        click(host,'online')
        options=host.locator('[data-act="mode-room"]')
        assert options.count()==2
        assert options.first.get_attribute('aria-pressed')=='true'
        assert 'WebRTC' in options.first.inner_text()
        assert 'Vercel' in options.last.inner_text()
        fits(host)
        options.last.tap()
        assert options.last.get_attribute('aria-pressed')=='true'
        assert host.evaluate('wireTotals.bytes')==0
        click(host,'create-room')
        wait(host,'.panel-lobby')
        code=host.locator('#code').inner_text()
        other.goto(url+'#join='+code)
        for page in [host,other]:
            wait(page,'#room-transport:has-text("Vercel")')
            wait(page,'.person.here:nth-child(2)')
            fits(page)
        assert not host.evaluate("wireTotals.wsOut.signal")
        click(other,'exit-room')
        click(host,'exit-room')
        click(host,'online')
        assert options.first.get_attribute('aria-pressed')=='true'
        print("Default WebRTC, manual Vercel room and guest mode inheritance passed.",flush=True)
    finally:
        other.context.close()
        host.context.close()


def recovery(browser,url):
    # Simulate one rejected offer and a third player without the browser API.
    host=browser.new_page(viewport={"width":360,"height":640},is_mobile=True,has_touch=True)
    guest=browser.new_page(viewport={"width":740,"height":390},is_mobile=True,has_touch=True)
    other=browser.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
    pages=[host,guest,other]
    try:
        for page in pages:
            instrument(page)
            page.set_default_timeout(12000)
        host.add_init_script("""{
            const original=RTCPeerConnection.prototype.createOffer;
            RTCPeerConnection.prototype.createOffer=function() {
                RTCPeerConnection.prototype.createOffer=original;
                return Promise.reject(new Error("Simulated negotiation failure"));
            };
        }""")
        other.add_init_script("Object.defineProperty(window,'RTCPeerConnection',{value:undefined})")
        host.goto(url)
        click(host,'online')
        click(host,'create-room')
        wait(host,'#code')
        code=host.locator('#code').inner_text()
        host.evaluate("""() => {
            window.invitation=document.querySelector('.qr-symbol');
            window.settingsPicker=document.querySelector('#room-game');
        }""")
        guest.goto(url+'#join='+code)
        wait(host,'[data-act="retry-direct"]',6000)
        assert host.evaluate('invitation.isConnected && settingsPicker.isConnected')
        assert host.locator('[data-act="start-room"]').is_disabled()
        wait(guest,'#room-note:has-text("直連唔到")')
        for page in [host,guest]:
            assert 'WebRTC' in page.locator('#room-transport').inner_text()
            fits(page)
        click(host,'retry-direct')
        wait(host,'[data-act="start-room"]:enabled')
        assert host.evaluate('invitation.isConnected && settingsPicker.isConnected')
        other.goto(url)
        click(other,'online')
        assert other.locator('[data-value="webrtc"]').is_disabled()
        assert other.locator('[data-value="server"]').get_attribute("aria-pressed")=='true'
        assert '唔支援' in other.locator('#mode-hint').inner_text()
        other.locator('#room-code').fill(code)
        click(other,'join-room')
        wait(host,'#room-note:has-text("唔支援")',6000)
        wait(other,'#room-note:has-text("房主")')
        assert host.locator('[data-act="start-room"]').is_disabled()
        assert other.locator('[data-act="use-server"]').count()==0
        for page in pages:
            fits(page)
        click(host,'use-server')
        for page in pages:
            wait(page,'#room-transport:has-text("Vercel")')
            assert page.locator('#code').inner_text()==code
            assert page.locator('.person.here').count()==3
        assert host.evaluate('invitation.isConnected && settingsPicker.isConnected')
        host.locator('#room-game').select_option('dragon')
        wait(other,'.instructions:has-text("龍舟爭霸")')
        click(host,'start-room')
        for page in pages:
            wait(page,'.panel-brief')
            click(page,'ready-room')
        for page in pages:
            wait(page,'#field')
            page.locator('#count').wait_for(state='hidden')
        paddle_left(other)
        for page in pages:
            page.wait_for_function("() => document.querySelectorAll('.score strong')[2].textContent==='1'")
            assert page.evaluate("wireTotals.wsIn.frame>0 && !wireTotals.rtc.frame")
        assert other.evaluate('wireTotals.wsOut.input>0')
        print("Retry, unsupported guest and explicit Vercel switch kept the code, seats and game controls.",flush=True)
    finally:
        for page in reversed(pages):
            page.context.close()


def direct_match(browsers,url):
    pages=[]
    errors=[]
    mixed=len(set(browsers))>1
    # Use compact phone and laptop viewports for the two-engine run.
    phone,desktop=((360,640),(680,480)) if mixed else ((390,844),(986,707))
    try:
        for i,browser in enumerate(browsers):
            touch=i%2==1
            width,height=phone if touch else desktop
            page=browser.new_page(viewport={"width":width,"height":height},
                                  is_mobile=touch,has_touch=touch,reduced_motion="reduce")
            page.on("pageerror",lambda exc:errors.append(str(exc)))
            page.set_default_timeout(12000)
            pages.append(page)
            if mixed:
                # Exercise data-only play with sound disabled on all devices.
                # The separate QR suite checks actual audio playback.
                page.set_default_navigation_timeout(45000)
                page.add_init_script("""localStorage.setItem('goldfish-recess.v1',
                    JSON.stringify({audio:false}))""")
            instrument(page)
        # Also exercise an invitation opened with the title already loaded.
        # The room is created only after WebKit has finished its cold start.
        if mixed and browsers[1].browser_type.name=='webkit':
            pages[1].goto(url)
            wait(pages[1],'[data-act="online"]')
        for i,page in enumerate(pages):
            if i==0:
                host=page
                host.goto(url)
                track_connection(host)
                click(host,'online')
                click(host,'create-room')
                wait(host,'#code')
                code=host.locator('#code').inner_text()
            else:
                page.goto(url+'#join='+code)
                wait(page,'#code')
            assert not errors,errors
        for page in pages:
            wait(page,'.person.here:nth-child(4)')
            wait(page,'#room-transport:has-text("WebRTC")')
            fits(page)
        host.wait_for_function("() => wireTotals.rtc.board || wireTotals.wsOut.signal>=3",timeout=6000)
        host.locator('#room-game').select_option('dragon')
        wait(pages[3],'.instructions:has-text("龍舟爭霸")')
        click(host,'start-room')
        for page in pages:
            wait(page,'.panel-brief')
            click(page,'ready-room')
        for i,page in enumerate(pages):
            wait(page,'#field')
            page.locator('#count').wait_for(state="hidden")
            assert page.locator('.score.mine span').inner_text()==f"{i+1}P 你"
        opening_strokes(pages)
        for i,page in enumerate(pages):
            usage=page.evaluate('wireTotals')
            assert not usage['wsIn'].get('frame') and not usage['wsOut'].get('input'),usage
            assert usage['rtc'].get('input' if i else 'frame',0)>0,usage
        assert not errors,errors
        print("Three real channels carried the four seats' live game. No WebSocket input or frames.",flush=True)
        # A routine replacement of the coordinator socket must leave the
        # match and its three live channels intact, even during a round.
        host.evaluate("""() => {
            window.firstSocket=testSeat.socket;
            window.firstMatch=testSeat.direct.match;
            window.firstChannel=lastGameChannel;
            testSeat.connect(true);
        }""")
        host.wait_for_function("""() => testSeat.socket!==firstSocket && !testSeat.pending &&
            testSeat.socket?.readyState===WebSocket.OPEN && !testSeat.deadline &&
            testSeat.room?.stage==='play'""")
        assert host.evaluate("firstMatch===testSeat.direct.match && firstChannel.readyState==='open'")
        assert all(page.evaluate('wireTotals.rtc.hello===1') for page in pages[1:])
        print("The host renewed its signaling socket mid-game with no restart or channel change.",flush=True)
        host.evaluate("testSeat.socket.close()")
        host.wait_for_function("() => wireTotals.wsIn.welcome>=3 && testSeat.room?.stage==='play'")
        assert host.evaluate("firstMatch===testSeat.direct.match && firstChannel.readyState==='open'")
        assert all(page.evaluate('wireTotals.rtc.hello===1') for page in pages[1:])
        print("An unexpected signaling drop kept the same simulation and live channels.",flush=True)
        # Interrupt one channel without touching its signaling socket.
        guest=pages[2]
        guest.evaluate("lastGameChannel.close()")
        guest.wait_for_function("() => wireTotals.rtc.hello===2 && lastGameChannel.readyState==='open'")
        wait(guest,'#field')
        wait_for_clear_water(host,2)
        guest.keyboard.press('d')
        for page in pages:
            page.wait_for_function("() => Number(document.querySelector('#score-2')?.textContent)>=2",timeout=4000)
            assert page.evaluate("!wireTotals.wsIn.frame && !wireTotals.wsOut.input")
        click(host,'pause')
        wait(host,'.panel-onlineLeave:has-text("重新開始")')
        click(host,'home')
        host.close()
        print("The original host has left. Checking the remaining three seats.",flush=True)
        pages[1].evaluate("""() => {
            const draw=Arena.Screen.prototype.draw;
            Arena.Screen.prototype.draw=function(board) {
                window.riverBoard=board;
                return draw.call(this,board);
            };
        }""")
        for page in pages[1:]:
            wait(page,'.panel-brief .ready-line:has-text("重玩")')
            wait(page,'[data-act="ready-room"]:enabled')
            fits(page)
            click(page,'ready-room')
        for i,page in enumerate(pages[1:]):
            wait(page,'#field')
            page.locator('#count').wait_for(state='hidden')
            assert page.locator('.score.mine span').inner_text()==f"{i+2}P 你"
            assert page.locator('.caption h2').inner_text()=='龍舟爭霸'
            assert page.locator('#score-2').inner_text()=='0'
        wait_for_clear_water(pages[1],2)
        guest.keyboard.press('a')
        for page in pages[1:]:
            page.wait_for_function("() => document.querySelector('#score-2').textContent==='1'")
        assert pages[1].evaluate('wireTotals.rtc.frame>0')
        assert not errors,errors
        print("A dropped channel recovered. A new host replayed just the interrupted game in the same seats.",flush=True)
    finally:
        for page in reversed(pages):
            page.context.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("url",nargs="?",default="http://127.0.0.1:46734/")
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument("--webkit",action="store_true")
    mode.add_argument("--mixed",action="store_true",help="Alternate WebKit and Chromium as the host")
    args=parser.parse_args()
    url=args.url.rstrip('/')+'/'
    with sync_playwright() as pw:
        if args.mixed:
            # Start each host configuration with fresh browser processes. This
            # also releases the previous four tabs' media and canvas buffers.
            for seat in (0,1):
                chromium=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
                webkit=pw.webkit.launch(executable_path=os.getenv('WEBKIT_PATH'))
                try:
                    print(f"WebKit player {seat+1}, three Chromium players.",flush=True)
                    direct_match([webkit if i==seat else chromium for i in range(4)],url)
                finally:
                    webkit.close()
                    chromium.close()
            raise SystemExit(0)
        browser=(pw.webkit.launch(executable_path=os.getenv('WEBKIT_PATH')) if args.webkit
                 else pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH')))
        try:
            selection(browser,url)
            recovery(browser,url)
            direct_match([browser]*4,url)
        finally:
            browser.close()
