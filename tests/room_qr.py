"""Decode the actual lobby QR and check the audio signal on both devices."""
import argparse
import io
import os
from urllib.parse import urlsplit

from PIL import Image
from playwright.sync_api import sync_playwright
import zxingcpp

from browser_smoke import fits
from online_smoke import click, expect_title, wait


# Tap the game's final gain node without replacing its real audio output.
METER = """
const NativeContext=window.AudioContext || window.webkitAudioContext;
window.AudioContext=class extends NativeContext {
  constructor(...args) {
    super(...args);
    const meter=this.createAnalyser();
    meter.fftSize=4096;
    window.audioProbe={ctx:this,meter};
    const create=this.createGain.bind(this);
    this.createGain=()=>{
      const node=create(),connect=node.connect.bind(node);
      node.connect=(dest,...args)=>{
        if(dest===this.destination) connect(meter);
        return connect(dest,...args);
      };
      return node;
    };
  }
};
window.measurePeak=async ms=>{
  const {meter}=window.audioProbe;
  const data=new Float32Array(meter.fftSize);
  let peak=0;
  const end=Date.now()+ms;
  do {
    meter.getFloatTimeDomainData(data);
    for(const n of data) peak=Math.max(peak,Math.abs(n));
    await new Promise(r=>setTimeout(r,25));
  } while(Date.now()<end);
  return peak;
};
"""


def read_qr(page, target):
    symbol=page.locator(".qr-symbol")
    with Image.open(io.BytesIO(symbol.screenshot())) as image:
        results=zxingcpp.read_barcodes(image)
        # Match the whole URL so private seat credentials cannot slip through.
        assert len(results)==1 and results[0].text==target, image.size
        return image.width


def audible(page, control):
    wait(page,control+'[aria-label="靜音"]',4000)
    assert page.evaluate("audioProbe.ctx.state")=="running"
    assert page.evaluate("measurePeak(850)")>.012


def sound_controls(browser, url):
    page=browser.new_page(viewport={"width":390,"height":844},has_touch=True,is_mobile=True)
    page.add_init_script(METER)
    expect_title(page,url)
    page.locator('[data-act="solo"]').tap()
    audible(page,"#panel-sound")
    page.locator("#panel-sound").tap()
    page.reload()
    page.locator('[data-act="online"]').tap()
    wait(page,'#panel-sound[aria-label="開聲"]')
    assert not page.evaluate("!!window.audioProbe")
    # A blocked start must leave the control available for another attempt.
    page.evaluate("""() => {
        window.WorkingContext=window.AudioContext;
        window.AudioContext=class {constructor(){throw new Error('Blocked')}};
    }""")
    page.locator("#panel-sound").tap()
    wait(page,"#audio-note:has-text('未開到聲')",4000)
    assert page.locator("#panel-sound").get_attribute("aria-label")=="開聲"
    page.evaluate("() => {window.AudioContext=window.WorkingContext}")
    page.locator("#panel-sound").tap()
    audible(page,"#panel-sound")
    assert page.locator("#audio-note").is_hidden()
    page.context.close()
    print("Normal first touch, persisted mute and recovery from a blocked start passed.")


def exercise(browser, url):
    errors=[]
    def screen(w,h):
        page=browser.new_page(viewport={"width":w,"height":h},has_touch=True,
                              is_mobile=True,reduced_motion="reduce")
        page.set_default_timeout(11000)
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.add_init_script(METER)
        return page

    host=screen(390,844)
    guest=screen(360,640)
    other=screen(740,390)
    expect_title(host,url)
    host.locator('#sound[aria-label="開聲"]').tap()
    audible(host,"#sound")
    click(host,"online")
    click(host,"create-room")
    wait(host,".panel-lobby")
    fits(host)
    code=host.locator("#code").inner_text()
    scan=url+"#join="+code
    small=read_qr(host,scan)
    host.locator('[data-act="show-qr"]').tap()
    wait(host,"#qr-count")
    assert read_qr(host,scan)>small
    fits(host)
    assert "1 / 4" in host.locator("#qr-count").inner_text()
    audible(host,"#panel-sound")

    # The guest makes no tap before reaching this particular lobby.
    guest.goto(scan)
    wait(guest,".panel-lobby")
    guest.evaluate("window.originalQR=document.querySelector('.qr-symbol')")
    assert guest.url==url+"#room="+code
    assert guest.locator("#code").inner_text()==code
    assert not guest.locator("#room-code").count()
    fits(guest)
    wait(host,"#qr-count:has-text('2 / 4')")
    read_qr(host,scan)
    read_qr(guest,scan)
    assert not guest.evaluate("!!window.audioProbe")
    speaker=guest.locator("#panel-sound")
    assert speaker.get_attribute("aria-label")=="開聲"
    speaker.tap()
    audible(guest,"#panel-sound")
    speaker.tap()
    guest.wait_for_timeout(260)
    assert guest.evaluate("measurePeak(400)")<.0001
    assert speaker.get_attribute("aria-label")=="開聲"
    speaker.tap()
    audible(guest,"#panel-sound")
    guest.evaluate("audioProbe.ctx.suspend()")
    wait(guest,'#panel-sound[aria-label="開聲"]')
    guest.evaluate("window.dispatchEvent(new Event('focus'))")
    audible(guest,"#panel-sound")
    print("Both QR sizes decoded. Direct entry, live count, first tap, mute and audio recovery passed.")

    host.keyboard.press("Escape")
    wait(host,"#room-game")
    host.locator("#room-game").select_option("dragon")
    wait(guest,".instructions:has-text('龍舟爭霸')")
    host.locator("#room-level").select_option("2")
    wait(guest,".instructions:has-text('電腦 高手')")
    assert guest.evaluate("originalQR.isConnected")
    guest.locator('[data-act="show-qr"]').tap()
    wait(guest,"#qr-count")
    read_qr(host,scan)
    click(host,"start-room")
    for player in [host,guest]:
        wait(player,".panel-brief")
        click(player,"ready-room")
    wait(guest,"#field")
    guest.locator("#count").wait_for(state="hidden")
    audible(guest,"#game-sound")
    other.goto(scan)
    wait(other,"#room-note.notice")
    assert "開咗場" in other.locator("#room-note").inner_text()
    assert other.url==url
    for page in (guest,host):
        click(page,"pause")
        click(page,"home")
    expect_title(other,url+"#join=INVALID")
    assert other.url==url
    other.goto(scan)
    wait(other,"#room-note.notice")
    assert "搵唔到" in other.locator("#room-note").inner_text()
    assert other.url==url
    assert not errors,errors
    for page in (other,guest,host):
        page.context.close()
    print("A match superseded the enlarged QR. Gameplay audio, active, invalid and expired room checks passed.")


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("url",nargs="?",default="http://127.0.0.1:46734/")
    parser.add_argument("--webkit", action="store_true")
    args=parser.parse_args()
    url=urlsplit(args.url)
    assert url.scheme in ("http","https") and not url.username and url.path in ("","/")
    with sync_playwright() as pw:
        if args.webkit:
            browser=pw.webkit.launch(executable_path=os.getenv("WEBKIT_PATH"))
        else:
            browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"),
                                       args=["--autoplay-policy=user-gesture-required"])
        try:
            root=f"{url.scheme}://{url.netloc}/"
            sound_controls(browser,root)
            exercise(browser,root)
        finally:
            browser.close()
