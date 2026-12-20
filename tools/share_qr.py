"""Make a public invitation card from the same pixel art as the title screen."""
import base64
import io
import os
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image
from playwright.sync_api import sync_playwright
import qrcode
import zxingcpp

ROOT = Path(__file__).resolve().parents[1]

# The four-module margin is part of the matrix. Leave every light cell white.
RENDER = """async ({matrix, host}) => {
   await document.fonts.load('16px Recess');
   const c=document.createElement('canvas');
   const school=new Scenery.Home(c);
   school.resize(306,480); school.draw(.3,true,true);
   const pen=school.p,ink='#15264c';
   const logo=document.createElement('canvas');logo.width=390;logo.height=170;
   TitleArt.frame(new Pixels.Pen(logo),0,true);
   pen.g.drawImage(logo,18,2,270,118);
   const side=matrix.length*5, x=Math.floor((306-side)/2), y=122;
   pen.round(x-6,y-6,side+12,side+17,11,ink);
   pen.round(x-4,y-4,side+8,side+11,9,'#67bcdf');
   pen.round(x-4,y-4,side+8,side+8,9,'#fff');
   for(let j=0;j<matrix.length;j++) for(let i=0;i<matrix.length;i++)
     if(matrix[j][i])pen.rect(x+5*i,y+5*j,5,5,'#091733');
   pen.round(48,339,210,34,7,ink);
   pen.round(50,341,206,27,5,'#f29239');
   pen.round(50,341,206,24,5,'#ffdf4e');
   pen.rect(54,342,198,2,'#fff9b5');
   pen.text('掃碼即玩',106,354,16,ink);
   pen.rect(155,347,1,14,'#d48833');
   pen.text('單人或連機',204,354,16,ink);
   pen.round(51,445,204,23,6,ink);
   pen.text(host,153,457,13,'#ffffff');
   return [1224,612,320,220].map(w=>{
     const canvas=document.createElement('canvas');canvas.width=w;canvas.height=Math.round(w*480/306);
     const g=canvas.getContext('2d');g.imageSmoothingEnabled=w<306;
     g.drawImage(c,0,0,w,canvas.height);
     return canvas.toDataURL();
   });

}"""


def verify(png, target):
    with Image.open(io.BytesIO(png)) as image:
        results = zxingcpp.read_barcodes(image)
        if len(results) != 1 or results[0].text != target:
            raise ValueError(f"Could not read the title URL at {image.size}")
        print("Decoded", image.size, target)


def generate(browser):
    page = browser.new_page(offline=True, reduced_motion="reduce")
    page.goto((ROOT / "index.html").as_uri())
    target = page.evaluate("Online.site")
    url = urlsplit(target)
    if not url.hostname or target != f"https://{url.hostname}/":
        raise ValueError("Use the public homepage URL without a room or mode.")

    # Version 4 plus the margin fits the 205-pixel square on the card.
    code = qrcode.QRCode(version=4, error_correction=qrcode.constants.ERROR_CORRECT_Q,
                         border=4, box_size=32)
    code.add_data(target, optimize=0)
    code.make(fit=False)
    plain = io.BytesIO()
    code.make_image().save(plain, format="PNG")
    verify(plain.getvalue(), target)

    samples = page.evaluate(RENDER, {"matrix": code.get_matrix(), "host": url.hostname})
    cards = [base64.b64decode(sample.split(",", 1)[1]) for sample in samples]
    for png in cards:
        verify(png, target)

    out = ROOT / "dist"
    out.mkdir(exist_ok=True)
    (out / "goldfish-recess-qr.png").write_bytes(cards[0])
    (out / "goldfish-recess-qr-plain.png").write_bytes(plain.getvalue())


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            generate(browser)
        finally:
            browser.close()
