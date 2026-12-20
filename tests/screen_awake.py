"""Check visible WebRTC hosting with simulated and real browser wake requests."""
import argparse
import os
from playwright.sync_api import sync_playwright
from host_visibility import hide, open_pair
from online_smoke import click

PROBE = """
(() => {
    const native = navigator.wakeLock;
    const log = window.wake = {mode:MODE, supported:!!native?.request, calls:[], granted:0, active:0, denied:0, errors:0};
    window.addEventListener('unhandledrejection', () => log.errors++);
    window.addEventListener('error', () => log.errors++);
    const missing = log.mode==='missing' || (log.mode==='native' && !log.supported);
    Object.defineProperty(navigator, 'wakeLock', {value:missing ? undefined : {async request(type) {
        const direct=window.testSeat?.direct;
        log.calls.push([type,document.visibilityState,direct?.match?.stage]);
        let sentinel;
        try {
            if(log.mode==='deny') throw new DOMException('Unavailable','NotAllowedError');
            if(log.mode==='pending') await new Promise(resolve=>{log.resolve=resolve;});
            if(log.mode==='native') sentinel=await native.request(type);
            else {
                sentinel=Object.assign(new EventTarget(),{released:false,async release(){
                    if(this.released) return;
                    this.released=true;
                    this.dispatchEvent(new Event('release'));
                }});
                log.revoke=()=>sentinel.release();
            }
        } catch(e) { log.denied++; throw e; }
        log.granted++;
        if(!sentinel.released) {
            log.active++;
            sentinel.addEventListener('release',()=>log.active--,{once:true});
        }
        return sentinel;
    }}});
})();
"""


def exercise(browsers,url,mode,server=False):
    script=PROBE.replace("MODE",repr(mode))
    host,guest=open_pair(browsers,url,server,init=script)
    try:
        engine=browsers[0].browser_type.name
        assert guest.evaluate("wake.calls.length===0")
        if server or mode=="missing":
            hide(host,True)
            hide(host,False)
            assert host.evaluate("wake.calls.length===0")
        elif mode=="native":
            host.wait_for_function("!wake.supported || wake.denied || wake.granted")
            native=host.evaluate("wake.supported ? (wake.granted ? 'granted':'denied'):'unavailable'")
            print(engine,browsers[0].version,"native mobile viewport",native,flush=True)
            host.locator(".panel-result").wait_for(timeout=35000)
            host.wait_for_function("wake.active===0")
        else:
            assert host.evaluate("wake.calls")==[["screen","visible","countdown"]]
            assert host.evaluate("wake.active===1")
            hide(host,True)
            host.wait_for_function("wake.active===0")
            hide(host,False)
            host.wait_for_function("wake.active===1 && wake.calls.length===2")
            assert host.evaluate("wake.calls[1]")==["screen","visible","play"]
            host.evaluate("wake.revoke()")
            host.wait_for_timeout(250)
            assert host.evaluate("wake.active===0 && wake.calls.length===2")
            for outcome in ("deny","pending"):
                hide(host,True)
                host.evaluate("mode=>wake.mode=mode",outcome)
                hide(host,False)
                tick=host.evaluate("testSeat.room.round.tick")
                guest.wait_for_function("t=>testSeat.room.round.tick>t+8",arg=tick)
            assert host.evaluate("wake.denied===1 && wake.calls.length===4 && !!wake.resolve")
            click(host,"pause")
            click(host,"home")
            host.locator('#main-menu [data-act="solo"]').wait_for()
            host.evaluate("wake.resolve()")
            host.wait_for_function("wake.granted===3 && wake.active===0")
        for page in (host,guest):
            assert page.evaluate("wake.errors===0 && wake.active===0")
        assert guest.evaluate("wake.calls.length===0")
        print(engine,"server" if server else "direct",mode,"host and guest passed.",flush=True)
    finally:
        guest.context.close()
        host.context.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("url",nargs="?",default="http://127.0.0.1:46734/")
    parser.add_argument("--mixed",action="store_true")
    args=parser.parse_args()
    with sync_playwright() as pw:
        chromium=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        webkit=pw.webkit.launch(executable_path=os.getenv("WEBKIT_PATH")) if args.mixed else chromium
        try:
            url=args.url.rstrip("/")+"/"
            for host,guest in [(chromium,webkit)]+([(webkit,chromium)] if args.mixed else []):
                exercise([host,guest],url,"grant")
                exercise([host,guest],url,"missing")
                exercise([host,guest],url,"native")
            exercise([chromium,webkit],url,"grant",server=True)
        finally:
            if args.mixed:
                webkit.close()
            chromium.close()
