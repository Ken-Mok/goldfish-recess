"""Measure delivery to four browsers and key-to-canvas latency for the two chalkboard games."""
import argparse
import json
from math import ceil
import os

from playwright.sync_api import sync_playwright
from direct_play import instrument
from online_smoke import click, create_room, wait

# Use only the row and arithmetic visible on this device. Measure on one
# clock from keydown through the first draw that acknowledges the choice.
OBSERVER = """() => {
    const draw=Arena.Screen.prototype.draw, announce=Sound.announce;
    const number=term=>{
        const [a,op,b]=term.split(' ');
        return op==='+'?Number(a)+Number(b):Number(a)-Number(b);
    };
    const tap=bit=>{
        const code=({1:'KeyA',2:'KeyD',4:'Space'})[bit];
        for(const type of ['keydown','keyup'])
            document.body.dispatchEvent(new KeyboardEvent(type,{bubbles:true,cancelable:true,code}));
    };
    window.samples={};
    let current,index,row,next,pending;
    Arena.Screen.prototype.draw=function(s){
        draw.call(this,s);
        const now=performance.now(), math=s.id==='math';
        if(!samples[s.id]){
            current=samples[s.id]={ms:[],note:0,entry:0,bonus:0,reveals:0,safe:true};
            index=-1;
        }
        if(s.index!==index){
            index=s.index;row=[];next=0;pending=null;
        }
        const p=s.players[this.seat];
        if(s.phase!=='reveal'){
            if(math ? ('answer' in s || typeof p.answer!=='boolean') :
                ('patterns' in s || s.players.some(q=>q.answers.some(Boolean)))) current.safe=false;
        } else current.reveals=Math.max(current.reveals,index+1);
        if(!math && s.phase==='show' && s.display>=0) row[s.display]=s.sequence[s.display];
        const n=math?Number(!!p.answer):p.answers.length;
        if(pending && n>pending.before) {
            current.ms.push(now-pending.at);
            pending=null;
        }
        if(!s.tick || s.phase!=='play' || pending || n>=(math?1:s.sequence.length)) return;
        if(!next) next=now+250;
        if(now<next) return;
        let bit=row[n];
        if(math){
            const [a,b]=s.question.map(number);
            bit=a===b?4:a>b?1:2;
        }
        pending={before:n,at:performance.now()};
        tap(bit);
        next=now+180;
    };
    Sound.announce=function(events,humans){
        for(const event of events) if(current && ['note','entry','bonus'].includes(event.type))
            current[event.type]++;
        return announce(events,humans);
    };
}"""


def summary(times):
    values=sorted(times)
    return dict(samples=len(values),p50=round(values[ceil(.5*len(values))-1],1),
                p95=round(values[ceil(.95*len(values))-1],1))


def measure(browser,url,server):
    pages=[]
    failures=[]
    try:
        for i in range(4):
            page=browser.new_page(viewport=dict(width=844,height=390),is_mobile=True,
                                  has_touch=True,reduced_motion="reduce")
            pages.append(page)
            page.on("pageerror",lambda error:failures.append(type(error).__name__))
            instrument(page,traffic=True)
            page.goto(url if not i else url+"#join="+code)
            if i==0:
                host=page
                click(host,"online")
                create_room(host,server)
            wait(page,"#code")
            code=page.locator("#code").inner_text()
            page.evaluate(OBSERVER)
        wait(host,".person.here:nth-child(4)")
        for game,score,sets,count in (("memory",33,5,23),("math",20,10,10)):
            host.locator("#room-game").select_option(game)
            click(host,"start-room")
            for page in pages:
                click(page,"ready-room")
            for page in pages:
                wait(page,"#field")
            for page in pages:
                page.locator(".panel-result").wait_for(timeout=60000)
                assert page.locator(".standing strong").all_text_contents()==[f"{score} 分"]*4
            reports=[p.evaluate("g=>samples[g]",game) for p in pages]
            for i,s in enumerate(reports):
                assert s['safe'] and len(s["ms"])==count and s['reveals']==sets,(game,i,"boards")
                assert s['bonus']==sets and s['note']==s['entry']==(0 if game=="math" else count),(game,i,"cues")
            assert not failures,failures
            traffic=[p.evaluate("g=>trafficReport().games[g]",game) for p in pages]
            routes=[device["wsIn"] for device in traffic] if server else [traffic[0]["rtcOut"]]
            total=sum(r["frameBytes"] for r in routes)
            frames=sum(r["frames"] for r in routes)
            if not server:
                assert total==sum(device["rtcIn"]["frameBytes"] for device in traffic[1:])
            print(json.dumps(dict(game=game,mode="server" if server else "direct",version=browser.version,
                frameBytes=total,frames=frames,seconds=round(traffic[0]["activeSeconds"],2),
                host=summary(reports[0]['ms']),guests=summary([t for s in reports[1:] for t in s['ms']]))),flush=True)
            click(host,"next-room")
            click(host,"back-lobby")
            for page in pages:
                wait(page,"#code")
    finally:
        for page in pages:
            page.context.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("url",nargs="?",default="http://127.0.0.1:46734/")
    parser.add_argument("--server",action="store_true")
    args=parser.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            measure(browser,args.url.rstrip("/")+"/",args.server)
        finally:
            browser.close()
