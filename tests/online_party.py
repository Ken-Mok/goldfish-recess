"""Run a complete 18-game party in real time across four tabs and validate each award."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
from time import monotonic

from playwright.sync_api import sync_playwright

from direct_play import instrument
from online_smoke import click, create_room, expect_title, track_connection
from touch_play import gesture, point
from browser_smoke import ROOT, stick_point
from quiz_online import choose, renew, wait_question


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


def save_traffic(path, run, pages, phones, elapsed, game_count, hosts):
    assert len(pages) == 4, "Incomplete player list"
    devices = []
    for i, page in enumerate(pages):
        report = page.evaluate("trafficReport()")
        roles = {"host" if host == i else "guest" for host in hosts.values()}
        devices.append({"seat": i, "role": next(iter(roles)) if len(roles) == 1 else "mixed",
                        "controls": "touch" if i in phones else "keyboard",
                        "viewport": page.viewport_size, **report})
    order = [key for key in devices[0]["games"] if key not in ("setup", "final")]
    assert len(order) == game_count, "Incomplete game order"
    for device in devices:
        assert list(device["games"]) == ["setup", *order, "final"], "Game order mismatch"
        for game in order:
            route = ("wsIn" if run["mode"] == "server" else
                     "rtcOut" if device["seat"] == hosts[game] else "rtcIn")
            sample = device["games"][game]
            assert sample["activeSeconds"] > 0 and sample[route]["frames"] > 0 and \
                sample[route]["frameBytes"] > 0, ("Missing active frames", device["seat"], game, route)
    report = {**run, "seconds": elapsed, "players": len(devices), "order": order, "hosts": hosts, "devices": devices}
    path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


def record(page):
    return page.evaluate("JSON.parse(localStorage.getItem('goldfish-recess.v1'))")


def quiz_round(pages, phones):
    prompts = set()
    gains = [0] * 4
    for index in range(10):
        for page in pages:
            wait_question(page, index, "answer")
        prompt = pages[0].locator(".quiz-question").inner_text()
        assert prompt and prompt not in prompts
        prompts.add(prompt)
        options = pages[0].locator(".quiz-card span").all_inner_texts()
        assert len(set(options)) == 3
        picks = [(index + seat) % 3 for seat in range(4)] if index < 9 else [None] * 4
        for seat, page in enumerate(pages):
            assert page.locator(".quiz-question").inner_text() == prompt
            assert page.locator(".quiz-card span").all_inner_texts() == options
            assert not page.locator(".quiz-card.correct,.quiz-seats [data-reaction]").count()
            assert page.locator(".quiz-punchline").is_hidden()
            if picks[seat] is not None:
                choose(page, picks[seat], touch=seat in phones)
        for page in pages:
            wait_question(page, index, "reveal")
        reveal = pages[0].evaluate("testSeat.room.round.quiz.reveal")
        assert reveal["picks"] == picks
        outcomes = ("all-timeout",) if index == 9 else ("sole", "mixed")
        assert reveal["outcome"] in outcomes
        for page in pages:
            assert page.evaluate("testSeat.room.round.quiz.reveal") == reveal
            assert page.locator(".quiz-card.correct span").inner_text() == options[reveal["correct"]]
        gains = [before + change for before, change in zip(gains, reveal["gains"])]
    return gains


def assisted_rejoin(host, guest, seat):
    # Delay this real reconnect until the server's grace period has elapsed.
    guest.evaluate("""() => {
        const seat = testSeat, retry = seat.retrySeat;
        seat.retrySeat = () => { seat.retrySeat = retry; window.partyInterrupted = true; };
        seat.socket.close();
    }""")
    guest.wait_for_function("() => window.partyInterrupted")
    host.wait_for_function("seat => testSeat.room?.assisted[seat]", arg=seat, timeout=6000)
    guest.evaluate("testSeat.connect()")
    guest.wait_for_function("""seat => testSeat.seat===seat && !testSeat.deadline &&
        testSeat.socket?.readyState===WebSocket.OPEN && testSeat.room?.members[seat]==='here'""", arg=seat)


def wait(page, selector, timeout=15000):
    # The shared smoke helper can expose room text on timeout.
    page.locator(selector).first.wait_for(state="visible", timeout=timeout)


def room_host(pages, stage, *, observers=None):
    """Select the host after the instrumented views agree on stage and run."""
    observers = pages if observers is None else observers
    until = monotonic() + 15
    while True:
        views = [p.evaluate("""() => {
            const r=window.testSeat?.room;
            return r ? [r.host,r.stage,r.run] : null;
        }""") for p in observers]
        view = views[0]
        if view and view[1] == stage and all(other == view for other in views):
            assert 0 <= view[0] < len(pages)
            return pages[view[0]]
        if monotonic() >= until:
            raise AssertionError(f"Room did not agree on a host for {stage}: {views}")
        pages[0].wait_for_timeout(50)


class PartyConnections:
    """Retain only welcomes, bounded lookup misses and sanitized outcomes."""

    recovery_limit = 42

    def __init__(self, failures, clock=monotonic):
        self.clock = clock
        self.started = clock()
        self.failures = failures
        self.welcomes = [0] * 4
        self.confirmed = [False] * 4
        self.recovering = {}

    def track(self, seat, socket):
        first = True
        returning = False
        generation = 0

        def sent(raw):
            nonlocal returning
            if json.loads(raw).get("type") == "resume":
                returning = self.confirmed[seat]

        def received(raw):
            nonlocal first, generation
            packet = json.loads(raw)
            kind = packet.get("type")
            if first:
                first = False
                socket.remove_listener("framesent", sent)
                if kind == "welcome" and packet.get("seat") == seat:
                    self.welcomes[seat] += 1
                    generation = self.welcomes[seat]
                    return
                socket.remove_listener("framereceived", received)
                if returning and kind == "error" and packet.get("code") == "missing":
                    self.recovering.setdefault(seat, (self.clock(), self.welcomes[seat]))
                    print(round(self.clock() - self.started), "player", seat + 1,
                          "renewal lookup missed", flush=True)
                else:
                    self.failures.append(f"Unexpected handshake for player {seat + 1}")
            elif kind == "error":
                socket.remove_listener("framereceived", received)
                self.failures.append(f"Room handshake ended before confirmation for player {seat + 1}")
            elif kind == "room" and packet["members"][seat] == "here":
                socket.remove_listener("framereceived", received)
                self.confirmed[seat] = True
                recovery = self.recovering.get(seat)
                if recovery and generation > recovery[1]:
                    elapsed = self.clock() - recovery[0]
                    if elapsed > self.recovery_limit:
                        self.failures.append(f"Late recovery for player {seat + 1}")
                    else:
                        print("Player", seat + 1, "confirmed the same seat after",
                              round(elapsed, 2), "seconds", flush=True)
                    del self.recovering[seat]

        socket.on("framesent", sent)
        socket.on("framereceived", received)

    def check(self, *, done=False):
        assert not self.failures, self.failures[:3]
        overdue = [seat + 1 for seat, (started, _) in self.recovering.items()
                   if done or self.clock() - started > self.recovery_limit]
        assert not overdue, f"Unconfirmed seat recovery for players {overdue}"


def direct_counts(page):
    return page.evaluate("() => [wireTotals.wsOut.finish??0,wireTotals.rtc.frame??0,wireTotals.rtc.input??0]")


def party(browser, url, server=False, traffic=None, count=18):
    pages=[]
    failures=[]
    if traffic:
        run=traffic_run(browser,server)
    elapsed=monotonic()
    games=set()
    totals=[0]*4
    connections=PartyConnections(failures)
    bests=[{"shells":10000} for _ in range(4)]
    completed_quizzes=0
    assisted=False
    hosts={}
    guest_inputs=[0]*4
    phones={0:(844,390),1:(390,844),3:(740,390)}
    for index in range(4):
        width,height=phones.get(index,(882,560))
        page=browser.new_page(viewport={"width":width,"height":height},reduced_motion="reduce",
                              is_mobile=index in phones,has_touch=index in phones)
        page.set_default_timeout(20000)
        page.on("pageerror",lambda exc: failures.append(type(exc).__name__))
        page.on("console",lambda msg: failures.append("Console error") if msg.type=="error" else None)
        page.add_init_script("""if(!localStorage.getItem('goldfish-recess.v1'))
            localStorage.setItem('goldfish-recess.v1', JSON.stringify({scores:{shells:10000}}));""")
        page.on("websocket",lambda socket,i=index: connections.track(i,socket))
        instrument(page,traffic=bool(traffic))
        pages.append(page)
        if index==0:
            host=page
            expect_title(host,url.rstrip("/")+"/")
            track_connection(host)
            click(host,"online")
            create_room(host,server)
        else:
            expect_title(page,host.url,host.locator("#code").inner_text())
            track_connection(page)
            click(page,"online")
        wait(page,"#code")
        page.evaluate(OBSERVE)
    wait(host,".person.here:nth-child(4)")
    touches={i:pages[i].context.new_cdp_session(pages[i]) for i in phones}
    roster=host.evaluate("Recess.catalog.map(g=>g.id)")
    assert len(roster)==len(set(roster))==18
    picker=host.locator("#room-game")
    for width,height in ((320,480),(568,260),(390,844),(844,390)):
        host.set_viewport_size({"width":width,"height":height})
        assert picker.locator("option").evaluate_all("els=>els.map(e=>e.value)")==["3","5","9","15","18",*roster]
        picker.scroll_into_view_if_needed()
        assert picker.evaluate("""el=>{
            const r=el.getBoundingClientRect();
            return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight &&
                el===document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        }""")
    picker.select_option(roster[-1])
    wait(pages[-1],".instructions:has-text('爆笑常識版')")
    host.locator("#room-game").select_option(str(count))
    wait(pages[-1],f".instructions:has-text('{count} 關')")
    click(host,"start-room")
    for n in range(count):
        previous_wire = [direct_counts(p) for p in pages] if not server else None
        for page in pages:
            wait(page,".panel-brief")
            assert f"第 {n+1} / {count} 關" in page.locator("#dialog-title").inner_text()
            click(page,"ready-room")
        for page in pages:
            # A slow worker or a reconnect may still be delivering the shared board.
            wait(page,"#field",30000)
            page.locator("#count").wait_for(state="hidden",timeout=20000)
        host=room_host(pages,"play")
        host_seat=pages.index(host)
        title=host.locator(".caption h2").inner_text()
        game=host.evaluate("testSeat.room.game")
        assert game in roster and game not in games
        games.add(game)
        hosts[game]=host_seat
        quiz=game.startswith("quiz")
        if quiz:
            for i, page in enumerate(pages):
                assert page.locator(".score.mine span").inner_text() == f"{i+1}P 你"
                assert page.locator(".quiz-pad button").count() == 3
                assert not page.locator(".stick").count()
            quiz_scores=quiz_round(pages,phones)
            completed_quizzes+=1
        else:
            steer=host.evaluate("playing.steer")
            flight=game=="flight"
            if game=="lights":
                host.wait_for_function("() => playing.phase==='green'")
            for i,page in enumerate(pages):
                assert page.locator(".score.mine span").inner_text() == f"{i+1}P 你"
                assert page.locator(".pad").count()==page.locator(f".pad.seat-{i}").count()==1
                assert page.locator(".caption h2").inner_text()==title
                if game=="parcel":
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
            if server and not assisted and game!="shells":
                guest=3 if host_seat!=3 else 2
                assisted_rejoin(host,pages[guest],guest)
                assisted=True
        for i,page in enumerate(pages):
            wait(page,".panel-result",117000 if quiz else 90000 if game=="parcel" else 56000)
            if not quiz:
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
            if quiz:
                assert [row[0] for row in standings]==quiz_scores
            if not page.evaluate("testSeat.room.assisted[testSeat.seat]"):
                bests[i][game]=max(bests[i].get(game,-1),standings[i][0])
            assert record(page)["scores"]==bests[i]
            assert record(page)["played"]==int(n==count-1)
        if previous_wire is not None:
            for seat,page in enumerate(pages):
                finish, frames, inputs = (after-before for after,before in
                    zip(direct_counts(page),previous_wire[seat]))
                if seat==host_seat:
                    assert finish>=1 and frames>0, (n+1,seat,finish,frames)
                else:
                    assert finish==frames==0, (n+1,seat,finish,frames)
                    guest_inputs[seat]+=inputs
        if n==count-1:
            saved=record(pages[1])
            renew(pages[1])
            assert record(pages[1])==saved
        print(round(monotonic()-elapsed), n+1, title, "totals",totals,
              "sockets",connections.welcomes,flush=True)
        connections.check()
        click(room_host(pages,"result"),"next-room")
    assert len(games)==count
    if count==18:
        assert games==set(roster) and completed_quizzes==3
    if server:
        assert assisted
    for i,page in enumerate(pages):
        wait(page,".panel-final")
        shown=[int(page.locator(f".standing.seat-{j} strong").inner_text().split()[0]) for j in range(4)]
        assert shown==totals
        assert page.locator(".standing.winner").count()==totals.count(max(totals))
        can_win=not page.evaluate("testSeat.room.partyAssisted[testSeat.seat]")
        assert record(page)["won"]==int(can_win and totals[i]==max(totals))
        moving=page.evaluate("Object.values(rounds).filter(s=>s.steer).length")
        assert moving==(12 if count==18 else len(games & set(page.evaluate("Recess.catalog.filter(g=>g.steer).map(g=>g.id)"))))
    assert min(connections.welcomes)>1, connections.welcomes
    # Sum application payloads across the four clients. This excludes the
    # static site, protocol overhead and any internal Vercel operations.
    wire=[page.evaluate('wireTotals') for page in pages]
    if server:
        assert all(not t['directBytes'] and t['wsIn'].get('frame',0)>0 for t in wire)
        assert all(t['wsOut'].get('input',0)>0 for t in wire)
    else:
        assert all(not t['wsIn'].get('frame') and not t['wsOut'].get('input') for t in wire)
        assert sum(t['wsOut'].get('finish',0) for t in wire)>=count
        assert sum(t['rtc'].get('frame',0) for t in wire)>count
        assert all(guest_inputs[i]>0 for i in range(4) if list(hosts.values()).count(i)<count)
    print("Payload bytes across all players, WebSocket sent + received",sum(t['bytes'] for t in wire),
          "WebRTC sent",sum(t['directBytes'] for t in wire),flush=True)
    if traffic:
        save_traffic(traffic,run,pages,phones,monotonic()-elapsed,len(games),hosts)
    reloaded=pages[1]
    last_record=record(reloaded)
    reloaded.reload()
    wait(reloaded,".panel-final")
    assert record(reloaded)==last_record
    assert [int(reloaded.locator(f".standing.seat-{j} strong").inner_text().split()[0]) for j in range(4)]==totals
    # Reload clears this page's test-only connection handle. Verify its role
    # through the displayed control and the other three authoritative views.
    host=room_host(pages,"final",observers=[page for page in pages if page is not reloaded])
    assert reloaded.locator('[data-act="back-lobby"]').is_visible()==(reloaded is host)
    click(host,"back-lobby")
    for player in reversed(pages):
        wait(player,"#code")
        click(player,"exit-room")
    connections.check(done=True)
    print("Full party finished, four clients stayed in sync across connection renewals.")


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("url",nargs="?",default="http://127.0.0.1:46734/")
    parser.add_argument("--server",action="store_true")
    parser.add_argument("--rounds",type=int,choices=(15,18),default=18)
    parser.add_argument("--traffic",type=Path,metavar="PATH",
                        help="Write per-game and per-device payload counts and frame statistics as JSON")
    args=parser.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            party(browser,args.url,args.server,args.traffic,args.rounds)
        finally:
            browser.close()
