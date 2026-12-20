"""Verify controls and private prompts across a live four-seat room."""
import argparse
import os
from pathlib import Path

from playwright.sync_api import sync_playwright
from browser_smoke import fits, stick_point
from online_smoke import click, create_room, wait
from touch_play import gesture, point


OBSERVE = """() => {
    const announce=Sound.announce;
    Sound.announce=function(events,humans) {
        for(const e of events) if(e.type==='puff') report.puffs++;
        return announce(events,humans);
    };
    const draw=Arena.Screen.prototype.draw;
    Arena.Screen.prototype.draw=function(s){
        window.board=s;
        if(!window.report || report.id!==s.id) {
            window.report={id:s.id,seat:this.seat,secret:true,puffs:0};
        }
        if(s.id==='flight'){
            const [,pilot,,guard]=s.players;
            const speed=s.game.speed*(pilot.boostUntil>s.tick?1.55:1);
            if(guard.reaction==='block') report.blocked=true;
            if(pilot.hitUntil>s.tick && pilot.pace===speed/2) {
                report.slow=true;
                if(pilot.dir>0 && !pilot.dy && pilot.vy<0) report.climbed=true;
            }
            if(report.slow && pilot.hitUntil<=s.tick && pilot.pace===speed) report.recovered=true;
        }
        if(s.id==='shells'){
            if(s.throws.length) report.thrown=s.throws[0].to;
            if(s.players[1].hurt) report.hit=true;
            if(s.tide && !report.limit) report.limit=s.tide.limit;
            if(s.players[2].wash) report.swept=true;
            if(report.swept && !s.players[2].wash && s.players[2].y>=170) report.returned=true;
            if(s.players[3].wash) report.unsafe=true;
            const {dir,dy}=s.players[3];
            if(Math.abs(dir+.6)<.026 && Math.abs(dy-.8)<.026) report.diagonal=true;
            if(report.diagonal && !dir && !dy) report.stopped=true;
            if('nextWave' in s) report.secret=false;
        }
        if(s.id==='lights'){
            if(s.players[1].reaction==='block') report.blocked=true;
            const runner=s.players[0];
            if(s.phase==='green' && runner.dash>s.tick && (runner.dir || runner.dy)) report.sprinted=true;
            if(s.phase==='yellow' && (runner.dir || runner.dy)) {
                report.yellow=true;report.before=runner.score;
            }
            if(report.yellow && s.phase==='red' && s.fx.some(f=>f.seat===0 && f.value===-3)) {
                report.penalty=runner.score;
            }
            if('switch' in s || 'lightPlan' in s) report.secret=false;
        }
        draw.call(this,s);
    };
}"""


def check_memory(pages,start,finish):
    observer=Path(__file__).with_name("memory-view.js").read_text(encoding="utf-8")
    for page in pages:
        page.evaluate(observer)
    start("memory","黑板記憶王")
    total=0
    for index,size in enumerate([3,4,5,5,6]):
        for seat,client in enumerate(pages):
            client.wait_for_function("i=>board.index===i && board.phase==='play'",arg=index)
            assert client.evaluate("memoryProbe.safe && memoryProbe.initial"), (seat,index,"unsealed board")
            assert client.evaluate("""([i,n])=>{
                const {wire,paint,audio}=memoryProbe.sets[i];
                return wire.length===n && wire.join()===paint.join() && wire.join()===audio.join();
            }""",[index,size]),(seat,index,"screen/audio mismatch")
            if seat%2:
                # All taps arrive before the next browser repaint.
                client.evaluate("""i=>{
                    for(const bit of memoryProbe.sets[i].paint) for(const type of ['keydown','keyup']) {
                        const code=({1:'KeyA',2:'KeyD',4:'Space'})[bit];
                        document.body.dispatchEvent(new KeyboardEvent(type,{bubbles:true,cancelable:true,code}));
                    }
                }""",index)
            else:
                for bit in client.evaluate("i=>memoryProbe.sets[i].paint",index):
                    client.keyboard.press({1:"a",2:"d",4:"Space"}[bit])
                    client.wait_for_timeout(50)
        total+=size+2
        for seat,client in enumerate(pages):
            client.wait_for_function("i=>memoryProbe.sets[i]?.scores",arg=index)
            assert client.evaluate("""([i,total])=>{
                const set=memoryProbe.sets[i];
                return memoryProbe.safe && set.reveal && set.scores.every(n=>n===total);
            }""",[index,total]),(seat,index,"reveal or score mismatch")
    assert pages[1].evaluate("memoryProbe.renewed"), ("No fresh prompt",pages[1].evaluate("memoryProbe.renewals"))
    print("Four private memory rows matched the board, canvas and Web Audio through all five sets and a renewal.",flush=True)
    finish()


def play(browser,url,server=False,memory_only=False):
    pages,errors=[],[]
    try:
        for i in range(4):
            touch=i in (1,3)
            page=browser.new_page(viewport={"width":390,"height":844} if touch else {"width":912,"height":650},
                                  is_mobile=touch,has_touch=touch,reduced_motion="reduce")
            pages.append(page)
            page.on("pageerror",lambda e:errors.append(str(e)))
            page.set_default_timeout(15000)
            if i==0:
                host=page
                page.goto(url)
                click(page,"online")
                create_room(page,server)
            else:
                page.goto(url+'#join='+code)
            wait(page,"#code")
            code=page.locator("#code").inner_text()
            page.evaluate(OBSERVE)
        second,third,fourth=pages[1:]
        wait(host,".person.here:nth-child(4)")

        def start(game,title):
            host.locator('#room-game').select_option(game)
            wait(fourth,f'.instructions:has-text("{title}")')
            click(host,"start-room")
            for client in pages:
                wait(client,".panel-brief")
                fits(client)
                click(client,"ready-room")
            for client in pages:
                wait(client,"#field")
                client.locator("#count").wait_for(state="hidden")
                fits(client)

        def finish():
            rows=[]
            for i,client in enumerate(pages):
                wait(client,".panel-result",45000)
                row=client.locator(".standing strong").all_inner_texts()
                if not rows:
                    rows=row
                assert rows==row and len(row)==4
                assert client.evaluate("report.seat")==i
                assert client.evaluate("report.secret")
            click(host,"next-room")
            wait(host,".panel-final")
            click(host,"back-lobby")
            for client in pages:
                wait(client,"#code")
            assert not errors,errors

        if memory_only:
            check_memory(pages,start,finish)
            for client in reversed(pages):
                click(client,"exit-room")
            return

        start("flight","紙飛機穿雲")
        third.keyboard.down("ArrowUp")
        host.wait_for_function("() => board.players.every(p=>p.y===board.game.bounds[3])")
        third.keyboard.up("ArrowUp")
        assert host.evaluate("board.players.every(p=>p.score===0)")
        assert second.locator(".stick.dive").count()==1
        # All scores are zero. The two attacks go to the next seats in turn.
        host.keyboard.press("e")
        third.keyboard.press("e")
        fourth.locator('.prank-key[data-state="defend"]').tap(timeout=3000)
        second.wait_for_function("() => report.slow")
        assert "慢一半" in second.locator(".play-hint").inner_text()
        assert second.locator(".action-key").get_attribute("data-tone")!="wait"
        session=second.context.new_cdp_session(second)
        gesture(session,"Start",stick_point(second,.8,-.6),point(second,4,2))
        host.wait_for_function("() => report.climbed",timeout=3000)
        second.wait_for_function("() => report.recovered")
        gesture(session,"End")
        for client in pages:
            client.wait_for_function("() => report.recovered && report.blocked && report.climbed")
            assert client.evaluate("report.puffs")==3
        print("Four screens saw a block, a slower pilot climbing while steering, three puffs and recovery.",flush=True)
        finish()

        start("shells","搶灘執貝殼")
        host.keyboard.down("w")
        host.keyboard.down("d")
        host.wait_for_function("() => board.players[0].hasBall",timeout=3500)
        host.keyboard.up("w")
        host.keyboard.up("d")
        host.keyboard.press("Space")
        third.keyboard.down("ArrowUp")
        cdp=fourth.context.new_cdp_session(fourth)
        cdp.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[stick_point(fourth,-.6,.8)]})
        fourth.wait_for_function("() => board.players[3].y>184 && board.players[2].y<88")
        third.keyboard.up("ArrowUp")
        cdp.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
        for client in pages:
            client.wait_for_function("() => report.returned")
            assert client.evaluate("report.diagonal && report.stopped"), "Guest joystick angle or release missing"
            assert client.evaluate("report.thrown===1 && report.hit && !report.unsafe")
        assert len({client.evaluate("report.limit") for client in pages})==1
        print("All four screens saw the joystick angle, stop, ball hit, tide and return.",flush=True)
        finish()

        start("lights","紅綠燈衝刺")
        host.keyboard.press("e")
        second.locator('.prank-key[data-state="defend"]').tap(timeout=2500)
        host.wait_for_function("() => report.blocked")
        host.wait_for_function("() => board.phase==='green'")
        # Aim at visible coins. Keep steering through yellow into the next red.
        held=set()
        for attempt in range(20):
            keys=host.evaluate("""() => {
                if(board.phase!=='green') return null;
                const p=board.players[0];
                const rank=o=>Math.hypot(o.x-p.x,o.y-p.y);
                const coin=board.objects.slice().sort((a,b)=>rank(a)-rank(b))[0];
                if(!coin) return ['d'];
                const dx=coin.x-p.x,dy=coin.y-p.y;
                return [Math.abs(dx)>7 && (dx<0?'a':'d'),Math.abs(dy)>7 && (dy<0?'w':'s')].filter(Boolean);
            }""")
            if keys is None:
                break
            for key in held-set(keys):
                host.keyboard.up(key)
            for key in set(keys)-held:
                host.keyboard.down(key)
            held=set(keys)
            if not attempt:
                host.keyboard.press("Space")
            host.wait_for_timeout(80)
        for key in held:
            host.keyboard.up(key)
        host.wait_for_function("() => board.phase==='yellow'")
        last="a" if host.evaluate("board.players[0].x>192") else "d"
        host.keyboard.down(last)
        host.wait_for_function("() => report.penalty!==undefined")
        host.keyboard.up(last)
        for client in pages:
            client.wait_for_function("() => report.blocked && report.sprinted && report.yellow && report.penalty!==undefined")
            assert client.evaluate("report.penalty===Math.max(0,report.before-3)"), client.evaluate("report")
        print("A guest blocked by touch. Four screens agreed on a sprint, a yellow run and a red penalty.",flush=True)
        finish()

        check_memory(pages,start,finish)
        for client in reversed(pages):
            click(client,"exit-room")
    finally:
        for client in pages:
            client.context.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("url",nargs="?",default="http://127.0.0.1:46734/")
    parser.add_argument("--server",action="store_true")
    parser.add_argument("--memory-only",action="store_true")
    args=parser.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            play(browser,args.url.rstrip("/")+"/",args.server,args.memory_only)
        finally:
            browser.close()
