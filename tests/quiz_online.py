"""Play each quiz over real WebRTC and the local server, auditing only public payloads."""
import argparse
import os
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

from browser_smoke import fits
from online_smoke import click, create_room, track_connection

GAMES = ("quizZh", "quizEn", "quizFacts")
CASES = (("webrtc", (4, 3, 2)), ("server", (2, 4, 3)))
KEYS = ("ArrowLeft", "Space", "ArrowRight")

AUDIT = """() => {
    const seen=new WeakSet();
    const audit=window.quizAudit={errors:0,ws:0,rtc:0,host:0,countdown:0,answer:0,reveal:0,votes:0,storage:0};
    const exact=(value,keys)=>value && Object.keys(value).sort().join()===keys;
    function board(packet,route) {
        if(packet.type==='input' && packet.taps) {
            audit.votes++;
            if(!Number.isInteger(packet.run) || !Number.isInteger(packet.question)) audit.errors++;
        }
        const r=packet.round;
        if(!r || !['quizZh','quizEn','quizFacts'].includes(r.id)) return;
        audit[route]++;
        if(!exact(r,'id,players,quiz,signals') || !Array.isArray(r.players) || r.players.length!==4 ||
            !r.players.every(p=>exact(p,'cpu,i,score')) || !Array.isArray(r.signals)) {
            audit.errors++;return;
        }
        const q=r.quiz;
        if((packet.type==='board' && packet.countdown>0) || packet.stage==='countdown') {
            audit.countdown++;
            if(q!==null || r.signals.length) audit.errors++;
        } else if(q?.phase==='answer') {
            audit.answer++;
            if(!exact(q,'count,index,left,options,phase,prompt,ready') || r.signals.length ||
                q.ready.length!==4 || !q.ready.every(v=>typeof v==='boolean')) audit.errors++;
        } else if(q?.phase==='reveal') {
            audit.reveal++;
            if(!exact(q,'count,index,left,options,phase,prompt,ready,reveal') ||
                !exact(q.reveal,'bonuses,correct,gains,outcome,picks,punchline,streaks') ||
                !q.reveal.bonuses.every(b=>exact(b,'base,multiplier,speed,streak')) ||
                r.signals.some(s=>!exact(s,'outcome,type') || s.type!=='quiz-reveal')) audit.errors++;
        } else audit.errors++;
    }
    window.auditHostQuiz=packet=>board(packet,'host');
    function receive(raw,route) {
        if(typeof raw==='string') board(JSON.parse(raw),route);
    }
    const save=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value) {
        if(this===localStorage && key==='goldfish-recess.v1') audit.storage++;
        return save.call(this,key,value);
    };
    window.WebSocket=class extends WebSocket {
        constructor(...args) {
            super(...args);
            this.addEventListener('message',e=>receive(e.data,'ws'));
        }
        send(raw) {receive(raw,'ws');super.send(raw);}
    };
    function watch(channel) {
        if(!seen.has(channel)) {
            seen.add(channel);
            channel.addEventListener('message',e=>receive(e.data,'rtc'));
        }
        return channel;
    }
    // Host candidates are sufficient on this machine. The browser still
    // opens real data channels, with no external STUN/TURN traffic.
    window.RTCPeerConnection=class extends RTCPeerConnection {
        constructor(config) {
            super({...config,iceServers:[]});
            this.addEventListener('datachannel',e=>watch(e.channel));
        }
        createDataChannel(...args) {return watch(super.createDataChannel(...args));}
    };
    const send=RTCDataChannel.prototype.send;
    RTCDataChannel.prototype.send=function(raw) {
        receive(raw,'rtc');
        return send.call(this,raw);
    };
}"""


def wait_for(page, selector):
    page.locator(selector).first.wait_for(state="visible")


def wait_question(page, index, phase):
    page.wait_for_function("""([index,phase]) => {
        const q=document.querySelector('.quiz-board');
        return q?.dataset.phase===phase &&
            q.querySelector('.quiz-number').textContent.startsWith('第 '+(index+1)+' /');
    }""", arg=[index,phase])


def choose(page, index, touch):
    if touch:
        page.locator(".quiz-pad button").nth(index).tap()
    else:
        page.keyboard.press(KEYS[index])


def renew(page):
    page.evaluate("""() => {
        window.oldQuizSocket=testSeat.socket;
        testSeat.connect(true);
    }""")
    page.wait_for_function("""() => !testSeat.pending && testSeat.socket!==oldQuizSocket &&
        testSeat.socket?.readyState===WebSocket.OPEN && !testSeat.deadline""",timeout=6500)


def party(browser, url, mode, game, count, evidence=None):
    pages=[]
    errors=[]
    title={"quizZh":"爆笑中文版","quizEn":"爆笑英文版","quizFacts":"爆笑常識版"}[game]
    try:
        for i in range(count):
            size=(390,844) if i%2==0 else (568,320)
            page=browser.new_page(viewport={"width":size[0],"height":size[1]},
                                  is_mobile=True,has_touch=True,reduced_motion="reduce")
            pages.append(page)
            page.set_default_timeout(18000)
            page.on("pageerror",lambda exc:errors.append(type(exc).__name__))
            page.route("**/*",lambda route: route.continue_() if urlsplit(route.request.url).hostname=="127.0.0.1" else route.abort())
            page.add_init_script(f"({AUDIT})()")
            if i==0:
                page.goto(url)
                track_connection(page)
                page.evaluate("""() => {
                    const show=DirectPlay.prototype.display;
                    DirectPlay.prototype.display=function(packet){
                        if(this.seat===this.info.host) auditHostQuiz(packet);
                        return show.call(this,packet);
                    };
                }""")
                click(page,"online")
                create_room(page,mode=="server")
                wait_for(page,"#code")
                code=page.locator("#code").inner_text()
            else:
                page.goto(url+"#room="+code)
                track_connection(page)
                click(page,"online")
                wait_for(page,"#code")
        host=pages[0]
        for page in pages:
            wait_for(page,f".person.here:nth-child({count})")
        assert host.locator('#room-game option').count()==23
        host.locator("#room-game").select_option(game)
        for page in pages[1:]:
            wait_for(page,f".instructions:has-text('{title}')")
            assert page.locator("#room-game").count()==0
        # Match visible text against the public static question bank. The
        # running host's deck, timing data and private keys stay unread.
        key=host.evaluate("""game=>Object.fromEntries(
            ({quizZh:cantoneseQuiz,quizEn:englishQuiz,quizFacts:factsQuiz})[game].bank
            .map(([,prompt,options,correct])=>[prompt,options[correct]]))""",game)
        assert len(key)==100
        click(host,"start-room")
        for i,page in enumerate(pages):
            wait_for(page,".panel-brief")
            hand=page.locator('[data-act="hand"]')
            if i%2:
                hand.tap()
            assert hand.get_attribute("aria-pressed")==("true" if i%2 else "false")
            fits(page)
        for page in pages:
            click(page,"ready-room")
        for i,page in enumerate(pages):
            wait_for(page,".quiz-board[data-phase=countdown]")
            assert page.locator(".quiz-question").inner_text()==""
            assert page.locator(".quiz-card span").all_inner_texts()==["","",""]
            assert page.locator(".quiz-seats > div").nth(i).locator("b").inner_text()=="你"
            assert "你" in page.locator(f".score.seat-{i}.mine").inner_text()

        prompts=set()
        outcomes=set()
        totals=[0]*4
        for index in range(10):
            for page in pages:
                wait_question(page,index,"answer")
            prompt=host.locator(".quiz-question").inner_text()
            opts=host.locator(".quiz-card span").all_inner_texts()
            assert prompt not in prompts and len(set(opts))==3
            prompts.add(prompt)
            right=opts.index(key[prompt])
            for page in pages:
                assert page.locator(".quiz-question").inner_text()==prompt
                assert page.locator(".quiz-card span").all_inner_texts()==opts
                assert page.locator(".quiz-card.correct,.quiz-seats [data-reaction]").count()==0
                assert not page.locator(".quiz-punchline").is_visible()
                assert [int(n) for n in page.locator(".score strong").all_inner_texts()]==totals
                assert page.locator(".quiz-pad button").all_inner_texts()==["A","B","C"]
            fits(pages[index%count])
            # Four-human rooms force a spotlight, a miss by everyone and a
            # full timeout. Other rooms leave computer decisions untouched.
            wrong=(right+1)%3
            picks=[right]*count
            if count==4:
                if index==0: picks=[right,wrong,wrong,wrong]
                if index==1: picks=[wrong]*4
                if index==2: picks=[None]*4
            for i,pick in enumerate(picks):
                if pick is not None:
                    choose(pages[i],pick,touch=i%2==1)
                    if i==0 and index==0:
                        wait_for(host,'.quiz-guide:has-text("揀咗喇")')
                        assert host.locator(".quiz-card.correct").count()==0
            for page in pages:
                wait_question(page,index,"reveal")
            views=[page.evaluate("testSeat.room.round.quiz.reveal") for page in pages]
            answer=views[0]
            assert all(view==answer for view in views)
            assert answer["correct"]==right and answer["picks"][:count]==picks
            outcomes.add(answer["outcome"])
            if count==4 and index<3:
                assert answer["outcome"]==("sole","all-wrong","all-timeout")[index]
            totals=[n+gain for n,gain in zip(totals,answer["gains"])]
            for i,page in enumerate(pages):
                assert page.locator(".quiz-card.correct span").inner_text()==opts[right]
                assert page.locator(".quiz-punchline").inner_text()==answer["punchline"]
                local=page.locator(".quiz-seats > div").nth(i)
                reaction="timeout" if picks[i] is None else "correct" if picks[i]==right else "puzzled"
                assert local.get_attribute("data-reaction")==reaction
                assert [int(n) for n in page.locator(".score strong").all_inner_texts()]==totals
            if index==0:
                renew(pages[1])
                wait_question(pages[1],index,"reveal")
            if evidence and index<3 and count==4:
                pages[1].screenshot(path=os.path.join(evidence,f"{mode}-{game}-{answer['outcome']}.png"))

        for i,page in enumerate(pages):
            wait_for(page,".panel-result")
            assert page.locator(".quiz-card.correct,.quiz-seats [data-reaction]").count()==0
            assert not page.locator(".quiz-punchline").text_content()
            fits(page)
            assert page.evaluate("testSeat.room.scores")==totals
            assert page.evaluate("testSeat.room.assisted.slice(0, testSeat.room.members.filter(m=>m==='here').length)")==[False]*count
            result=page.locator(f".standing.seat-{i} strong").inner_text()
            assert result==f"{totals[i]} 分"
            book=page.evaluate("JSON.parse(localStorage.getItem('goldfish-recess.v1'))")
            assert book["scores"]=={game:totals[i]} and book["played"]==1
            assert page.evaluate("""() => {
                const n=quizAudit.storage;
                testSeat.deliver(testSeat.room);
                return quizAudit.storage===n &&
                    !location.href.includes(testSeat.token) && !location.href.includes(testSeat.handoffKey);
            }""")
            summary=page.evaluate("quizAudit")
            assert not summary["errors"] and all(summary[k]>0 for k in ("countdown","answer","reveal"))
            if mode=="webrtc":
                assert summary["rtc"]>0 and not summary["ws"]
                if i==0: assert summary["host"]>0
            else:
                assert summary["ws"]>0 and not summary["rtc"] and not summary["host"]
        click(host,"next-room")
        for page in pages:
            wait_for(page,".panel-final")
            assert page.evaluate("testSeat.room.stars")==host.evaluate("testSeat.room.stars")
        assert len(prompts)==10 and not errors
        print(mode,game,f"{count} seats completed ten questions, refreshed a socket and saved one result.",sorted(outcomes),flush=True)
    finally:
        for page in reversed(pages):
            page.context.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url",nargs="?",default="http://127.0.0.1:46734/")
    parser.add_argument("--mode",choices=("webrtc","server"))
    parser.add_argument("--game",choices=GAMES)
    args=parser.parse_args()
    if urlsplit(args.url).hostname!="127.0.0.1":
        parser.error("the quiz test requires a 127.0.0.1 loopback server")
    evidence=os.environ.get("QUIZ_ONLINE_SHOTS")
    if evidence:
        os.makedirs(evidence,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            for mode,counts in CASES:
                for game,count in zip(GAMES,counts):
                    if (not args.mode or args.mode==mode) and (not args.game or args.game==game):
                        party(browser,args.url.rstrip("/")+"/",mode,game,count,evidence)
        finally:
            browser.close()
