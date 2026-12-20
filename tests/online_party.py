"""Run all fifteen games in real time across four tabs and validate each award."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
from time import monotonic

from playwright.sync_api import sync_playwright

from direct_play import instrument
from online_smoke import click, create_room, wait, expect_title
from touch_play import gesture, point
from browser_smoke import ROOT, stick_point


# Count movement seen on the four actual canvases, including remote seats.
# Retain no credentials, peer descriptions or unpublished game data.
OBSERVE = """() => {
    const draw=Arena.Screen.prototype.draw;
    window.rounds={};
    Arena.Screen.prototype.draw=function(s) {
        const field=rounds[s.id]??={steer:!!s.game.steer,positions:s.players.map(p=>[p.x,p.y]),
            moved:[false,false,false,false],safe:true};
        if(['decoys','lightPlan','biteAt','phaseTick','fuse','nextWave','menu','targets'].some(k=>k in s))
            field.safe=false;
        if(s.id==='memory' && s.phase!=='reveal') {
            const visible=s.phase==='show'?s.display:-1;
            if('patterns' in s || s.sequence.some((x,i)=>i!==visible && x!==0) ||
               s.players.some(p=>p.answers.some(Boolean))) field.safe=false;
        }
        field.phase=s.phase;
        for(const p of s.players) {
            if(s.id==='hoops' && (p.hasBall!==Number.isFinite(p.target) ||
               ('lastTarget' in p && (p.i!==this.seat || !p.cd)))) field.safe=false;
            if(s.id==='orders' && p.order.some((item,j)=>j<p.cursor ? item!==0 : !item)) field.safe=false;
            const [x,y]=field.positions[p.i];
            if(p.dir && p.dy && Math.abs(x-p.x)>2 && Math.abs(y-p.y)>2) field.moved[p.i]=true;
        }
        window.playing=field;
        return draw.call(this,s);
    };
}"""


def traffic_run(browser, server):
    """Identify the local build without persisting room links or credentials."""
    try:
        revision = subprocess.check_output(["git", "rev-parse", "--verify", "HEAD"], cwd=ROOT,
                                           text=True, stderr=subprocess.DEVNULL).strip()
    except (OSError, subprocess.CalledProcessError):
        revision = None  # Extracted source archive
    build = ROOT / "dist/goldfish-recess.html"
    return {
        "mode": "server" if server else "webrtc",
        "revision": revision,
        "buildSha256": sha256(build.read_bytes()).hexdigest() if build.exists() else None,
        "browser": browser.browser_type.name + " " + browser.version,
        "inputs": ("Hold action with a diagonal or a choice across a 720 ms group wait, then tap. "
                   "Traffic Lights waits for green. See tests/online_party.py for the exact sequence."),
    }


def save_traffic(path, run, pages, phones, elapsed, game_count):
    assert len(pages) == 4, "Incomplete player list"
    devices = []
    for i, page in enumerate(pages):
        report = page.evaluate("trafficReport()")
        devices.append({"seat": i, "role": "host" if i == 0 else "guest",
                        "controls": "touch" if i in phones else "keyboard",
                        "viewport": page.viewport_size, **report})
    order = [key for key in devices[0]["games"] if key not in ("setup", "final")]
    assert len(order) == game_count, "Incomplete game order"
    for device in devices:
        assert list(device["games"]) == ["setup", *order, "final"], "Game order mismatch"
        # The WebRTC host renders locally and sends a copy to each guest.
        route = "rtcOut" if device["role"] == "host" else "rtcIn"
        if run["mode"] == "server":
            route = "wsIn"
        for game in order:
            sample = device["games"][game]
            assert sample["activeSeconds"] > 0 and sample[route]["frames"] > 0 and \
                sample[route]["frameBytes"] > 0, ("Missing active frames", device["seat"], game, route)
    report = {**run, "seconds": elapsed, "players": len(devices), "order": order, "devices": devices}
    path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


def party(browser, url, server=False, traffic=None):
    pages=[]
    failures=[]
    if traffic:
        run=traffic_run(browser,server)
    elapsed=monotonic()
    games=set()
    totals=[0]*4
    connections=[0]*4
    def track(index, socket):
        # Count a replacement only when the server confirms the same seat.
        # Record no message bodies, room credentials or private keys.
        def first_packet(data):
            packet=json.loads(data)
            if packet.get("type")=="welcome" and packet.get("seat")==index:
                connections[index]+=1
            else:
                print(round(monotonic()-elapsed),"player",index+1,"handshake",packet.get("type"),
                      packet.get("code") if packet.get("type")=="error" else "",flush=True)
                failures.append(f"Unexpected handshake for player {index+1}")
        socket.once("framereceived",first_packet)
    phones={0:(844,390),1:(390,844),3:(740,390)}
    for index in range(4):
        width,height=phones.get(index,(882,560))
        page=browser.new_page(viewport={"width":width,"height":height},reduced_motion="reduce",
                              is_mobile=index in phones,has_touch=index in phones)
        page.set_default_timeout(20000)
        page.on("pageerror",lambda exc: failures.append(str(exc)))
        page.on("console",lambda msg: failures.append(msg.text[:180]) if msg.type=="error" else None)
        page.on("websocket",lambda socket,i=index: track(i,socket))
        instrument(page,traffic=bool(traffic))
        pages.append(page)
        if index==0:
            host=page
            expect_title(host,url.rstrip("/")+"/")
            click(host,"online")
            create_room(host,server)
        else:
            expect_title(page,host.url,host.locator("#code").inner_text())
            click(page,"online")
        wait(page,"#code")
        page.evaluate(OBSERVE)
    wait(host,".person.here:nth-child(4)")
    touches={i:pages[i].context.new_cdp_session(pages[i]) for i in phones}
    host.locator("#room-game").select_option("15")
    wait(pages[-1],".instructions:has-text('15 關')")
    click(host,"start-room")
    for n in range(15):
        for page in pages:
            wait(page,".panel-brief")
            assert f"第 {n+1} / 15 關" in page.locator("#dialog-title").inner_text()
            click(page,"ready-room")
        for page in pages:
            # A slow worker or a reconnect may still be delivering the shared board.
            wait(page,"#field",30000)
            page.locator("#count").wait_for(state="hidden",timeout=20000)
        title=host.locator(".caption h2").inner_text()
        assert title not in games
        games.add(title)
        steer=host.evaluate("playing.steer")
        flight=title=="紙飛機穿雲"
        if title=="紅綠燈衝刺":
            host.wait_for_function("() => playing.phase==='green'")
        for i,page in enumerate(pages):
            assert page.locator(".score.mine span").inner_text() == f"{i+1}P 你"
            assert page.locator(".pad").count()==page.locator(f".pad.seat-{i}").count()==1
            assert page.locator(".caption h2").inner_text()==title
            if title=="炸彈傳傳傳":
                assert page.locator(".timer.bombs span").inner_text()=="炸彈"
                assert page.locator("#time").inner_text().endswith("/8")
            if i in phones:
                assert page.locator(".overlay .pad").count()==1
                assert page.locator(".key-name").count()==0
                fingers=[point(page,4,2)]
                if steer:
                    assert page.locator('.stick.dive' if flight else '.stick.free').count()==1
                    x,y=page.evaluate("i=>playing.positions[i]",i)
                    fingers.append(stick_point(page,.8 if x<192 else -.8,.6 if flight or y<132 else -.6))
                else:
                    fingers.append(point(page,1))
                gesture(touches[i],"Start",*fingers)
            else:
                if steer:
                    x,y=page.evaluate("i=>playing.positions[i]",i)
                    axes=("d" if x<192 else "a", "s" if flight or y<132 else "w")
                    for key in axes:
                        page.keyboard.down(key)
                else:
                    page.keyboard.press("d")
                page.keyboard.down("Space")
        host.wait_for_timeout(720)
        for i,page in enumerate(pages):
            if i in phones:
                gesture(touches[i],"End")
                bit=2 if page.locator('.stick,[data-bit="2"]').count() else 4
                key=point(page,bit)
                page.touchscreen.tap(key["x"],key["y"])
                assert not page.locator(".tilted,.pad-key.held").count()
            else:
                page.keyboard.up("Space")
                if steer:
                    for key in axes:
                        page.keyboard.up(key)
                page.keyboard.press("ArrowRight")
        for i,page in enumerate(pages):
            wait(page,".panel-result",90000 if title=="炸彈傳傳傳" else 56000)
            status=page.evaluate("playing")
            assert status["safe"] and (not steer or all(status["moved"])), (i,title,status)
            standings=page.evaluate("""()=>Array.from({length:4},(_,i)=>{
              const row=document.querySelector('.standing.seat-'+i)
              return ['strong','.prize small'].map(k=>parseInt(row.querySelector(k).textContent.match(/[0-9]+/)[0]))
            })""")
            if i==0:
                expected=standings
                for j,(score,stars) in enumerate(expected):
                    totals[j]+=4-sum(other>score for other,_ in expected)
                    assert stars==totals[j],(j,standings,totals)
            else:
                assert standings==expected
        print(round(monotonic()-elapsed), n+1, title, "totals",totals,"sockets",connections,flush=True)
        assert not failures,failures[:3]
        click(host,"next-room")
    for page in pages:
        wait(page,".panel-final")
        assert page.evaluate('JSON.parse(localStorage.getItem("goldfish-recess.v1")).played')==1
        assert page.evaluate("Object.values(rounds).filter(s=>s.steer).length===12")
    assert min(connections)>1, connections
    # Sum application payloads across the four clients. This excludes the
    # static site, protocol overhead and any internal Vercel operations.
    totals=[page.evaluate('wireTotals') for page in pages]
    if server:
        assert all(not t['directBytes'] and t['wsIn'].get('frame',0)>0 for t in totals)
        assert all(t['wsOut'].get('input',0)>0 for t in totals)
    else:
        assert all(not t['wsIn'].get('frame') and not t['wsOut'].get('input') for t in totals)
        assert totals[0]['wsOut'].get('finish',0)>=15
        assert totals[0]['rtc'].get('frame',0)>15
        assert all(t['rtc'].get('input',0)>0 for t in totals[1:])
    print("Payload bytes across all players, WebSocket sent + received",sum(t['bytes'] for t in totals),
          "WebRTC sent",sum(t['directBytes'] for t in totals),flush=True)
    if traffic:
        save_traffic(traffic,run,pages,phones,monotonic()-elapsed,len(games))
    click(host,"back-lobby")
    for player in reversed(pages):
        wait(player,"#code")
        click(player,"exit-room")
    assert not failures,failures
    print("Full party finished, four clients stayed in sync across connection renewals.")


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("url",nargs="?",default="http://127.0.0.1:46734/")
    parser.add_argument("--server",action="store_true")
    parser.add_argument("--traffic",type=Path,metavar="PATH",
                        help="Write per-game and per-device payload counts and frame statistics as JSON")
    args=parser.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            party(browser,args.url,args.server,args.traffic)
        finally:
            browser.close()
