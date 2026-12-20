"""Measure every quiz card in Chromium and capture controlled reveal states."""
import argparse
import json
import os

from playwright.sync_api import sync_playwright

from browser_smoke import click, make_page
from quiz_play import PAGES, QUIZZES, check_fonts, check_layout, enter, snapshot

SIZES = ((320, 480), (568, 260), (568, 320), (640, 360), (667, 375))

# Render controlled public states through the same board used in practice.
SWEEP = """quiz => {
    const edition=quiz==='quizEn'?englishQuiz:cantoneseQuiz;
    const root=document.querySelector('.quiz-board');
    const renderer=quizBoard(root,document.querySelector('#time'),edition);
    const board=document.querySelector('.quiz-console');
    const buttons=[...document.querySelectorAll('.quiz-pad button')];
    const prompt=root.querySelector('.quiz-question');
    const punchline=root.querySelector('.quiz-punchline');
    const cards=[...root.querySelectorAll('.quiz-card span')];
    const seats=[...root.querySelectorAll('.quiz-seats > div')];
    const guide=document.querySelector('.quiz-guide');
    const tools=[board.querySelector('#game-sound'),board.querySelector('#pause')];
    const labels=board.querySelectorAll(
        '.quiz-number, .quiz-card b, .quiz-seats :is(b,span), .quiz-guide, .score :is(span,strong), #time');
    const faces=root.querySelectorAll('.quiz-face');
    const faults=[];
    const maxima={clueLines:0,revealLines:0,optionLines:0};
    let longest,longestOption;
    const within=(outer,r)=>r.left>=outer.left-1 && r.top>=outer.top-1 &&
        r.right<=outer.right+1 && r.bottom<=outer.bottom+1;
    const report=(id,what,detail)=>{if(faults.length<12) faults.push({id,what,detail});};
    const range=document.createRange();
    const textRows=el=>{
        range.selectNodeContents(el);
        return [...range.getClientRects()].filter(r=>r.width>0 && r.height>0);
    };
    const measure=(el,container,id,what,rows)=>{
        const lines=new Set(rows.map(r=>Math.round(r.top))).size;
        const rect=el.getBoundingClientRect();
        if(edition.lang==='en') for(const word of el.textContent.matchAll(/[A-Za-z]+(?:[-'][A-Za-z]+)*/g)) {
            range.setStart(el.firstChild,word.index);
            range.setEnd(el.firstChild,word.index+word[0].length);
            const tokenLines=new Set([...range.getClientRects()].map(r=>Math.round(r.top)));
            if(tokenLines.size!==1) report(id,'split English word',word[0]);
        }
        if(!el.textContent || !lines || lines>2 ||
            !getComputedStyle(el).fontFamily.includes('Recess') ||
            el.scrollWidth>el.clientWidth+1 ||
            rows.some(r=>!within(rect,r) || !within(container,r))) report(id,what,{lines,text:el.textContent});
        return {lines,width:rows.reduce((total,r)=>total+r.width,0)};
    };
    const check=(id,reveal)=>{
        const outer=board.getBoundingClientRect();
        const field=root.getBoundingClientRect();
        const screen={left:0,top:0,right:innerWidth,bottom:innerHeight};
        const targets=buttons.map(b=>b.getBoundingClientRect());
        // The console is centred, so the utility rectangles can move when a
        // prompt wraps or the reveal adds a row. Measure them in each state.
        const utilities=tools.filter(tool=>tool?.checkVisibility({visibilityProperty:true,opacityProperty:true}))
            .map(tool=>({tool,rect:tool.getBoundingClientRect()}));
        const overlap=(rows,what,el)=>{
            for(const {tool,rect:b} of utilities) {
                if(rows.some(r=>Math.min(r.right,b.right)-Math.max(r.left,b.left)>.5 &&
                    Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top)>.5))
                    report(id,'utility overlap',{control:tool.id,phase:reveal?'reveal':'answer',content:what,text:el.textContent});
            }
        };
        const measureText=(el,container,what)=>{
            const rows=textRows(el);
            overlap(rows,what,el);
            return measure(el,container,id,what,rows);
        };
        for(const el of labels) overlap(textRows(el),el.className || el.tagName.toLowerCase(),el);
        if(reveal) for(const face of faces) overlap([...face.getClientRects()],'reaction face',face);
        if(utilities.length!==tools.length || utilities.some(({tool,rect:r})=>
            r.width<44 || r.height<44 || !within(outer,r) ||
            !tool.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))))
            report(id,'quiz utilities must be visible and reachable at 44 × 44');
        if(!within(screen,outer) || !within(outer,field) ||
            !within(outer,guide.getBoundingClientRect()) ||
            targets.some((r,i)=>r.width<44 || r.height<44 || !within(outer,r) ||
                !buttons[i].contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))) ||
            targets.some((r,i)=>i && r.left<targets[i-1].right-1)) report(id,'board or controls',{height:outer.height});
        const clue=measureText(prompt,field,'clue');
        maxima.clueLines=Math.max(maxima.clueLines,clue.lines);
        for(const option of cards) {
            const size=measureText(option,option.closest('.quiz-card').getBoundingClientRect(),'card');
            maxima.optionLines=Math.max(maxima.optionLines,size.lines);
            if(!longestOption || size.width>longestOption.width)
                longestOption={id,text:option.textContent,width:size.width};
        }
        if(!reveal) return clue;
        const line=measureText(punchline,field,'punchline');
        maxima.revealLines=Math.max(maxima.revealLines,line.lines);
        if(seats.some(seat=>seat.scrollWidth>seat.clientWidth+1 ||
             !within(field,seat.getBoundingClientRect()) ||
             !within(seat.getBoundingClientRect(),seat.querySelector('.quiz-face').getBoundingClientRect())))
            report(id,'reactions');
        return clue;
    };
    for(const [id,text,options,key,joke] of edition.bank) {
        for(let offset=0;offset<3;offset++) {
            const order=[0,1,2].map(i=>(i+offset)%3);
            const right=order.indexOf(key);
            const wrong=(right+1)%3;
            const state={id,index:offset===2?9:0,count:10,prompt:text,options:order.map(i=>options[i]),
                phase:'answer',left:480,ready:[true,true,false,true]};
            renderer.draw(state);
            if(root.hasAttribute('data-outcome') || root.querySelector('[data-reaction], .quiz-card.correct') ||
                !punchline.hidden || punchline.textContent) report(id,'answer leaked');
            const clue=check(id,false);
            if(!longest || clue.width>longest.width) longest={id,width:clue.width};
            renderer.draw({...state,phase:'reveal',reveal:{correct:right,punchline:joke,
                outcome:'sole',picks:[right,wrong,null,wrong],gains:[150,0,0,0]}});
            if(cards[right].parentNode.classList.contains('correct')===false ||
                seats.map(e=>e.dataset.reaction).join()!=='correct,puzzled,timeout,puzzled')
                report(id,'incorrect reaction');
            check(id,true);
        }
    }
    return {faults,maxima,longest,longestOption,entries:edition.bank.length};
}"""

# Use the game engine to resolve these rather than assigning CSS classes
# in the fixture. The UI shares this renderer with the playable quiz.
REACTION = """([quiz,id,kind]) => {
    const edition=quiz==='quizEn'?englishQuiz:cantoneseQuiz;
    const s=Recess.create(quiz,{humans:4,seed:52});
    const [,prompt,options,correct,punchline]=edition.bank.find(card=>card[0]===id);
    const right=[1,4,2][correct],wrong=[1,4,2][(correct+1)%3];
    s.deck[0]={id,prompt,options,correct,punchline};
    const root=document.querySelector('.quiz-board');
    const render=quizBoard(root,document.querySelector('#time'),edition);
    const picks={
        long:[],sole:[right,wrong,wrong,wrong],
        'all-wrong':[wrong,wrong,wrong,wrong],'all-timeout':[0,0,0,0],
        partial:[wrong,0,wrong,0],mixed:[right,wrong,0,right]
    }[kind];
    if(kind!=='long') {
        Recess.step(s,picks.map(pressed=>({pressed})));
        while(s.phase!=='reveal') Recess.step(s);
    }
    const view=Recess.quizView(s);
    render.draw(view);
    return {
        outcome:root.dataset.outcome,
        faces:[...root.querySelectorAll('[data-reaction]')].map(e=>e.dataset.reaction),
        guide:document.querySelector('.quiz-guide').textContent,
        reveal:root.querySelector('.quiz-punchline').textContent
    };
}"""


def layouts(browser, file, size, left, name, quiz):
    page, errors = make_page(browser, file, *size, touch=True)
    try:
        enter(page, left, quiz)
        check_layout(page)
        check_fonts(page, quiz)
        metrics = page.evaluate(SWEEP, quiz)
        print(name, json.dumps(metrics), flush=True)
        assert metrics["entries"] == 100 and not metrics["faults"], metrics
        if left:
            expected = {
                "long": (None, [], "揀 A、B 或 C"),
                "sole": ("sole", ["correct", "puzzled", "puzzled", "puzzled"], "得一位答啱"),
                "all-wrong": ("all-wrong", ["puzzled"]*4, "全班估錯"),
                "all-timeout": ("all-timeout", ["timeout"]*4, "四張白卷"),
                "partial": ("mixed", ["puzzled", "timeout", "puzzled", "timeout"], "啱嘅係"),
                "mixed": ("mixed", ["correct", "puzzled", "timeout", "correct"], "啱嘅係"),
            }
            for kind, (outcome, faces, cue) in expected.items():
                shown = page.evaluate(REACTION, [quiz, metrics["longest"]["id"], kind])
                assert (shown.get("outcome"), shown["faces"]) == (outcome, faces), (kind, shown)
                assert cue in shown["guide"], (kind, shown)
                assert bool(shown["reveal"]) == (kind != "long")
                check_layout(page)
                snapshot(page, f"{name}-{kind}")
            if quiz == "quizEn":
                page.evaluate(REACTION, [quiz, metrics["longestOption"]["id"], "sole"])
                check_layout(page)
                snapshot(page, f"{name}-longest-option")
            cleared = page.evaluate(REACTION, [quiz, metrics["longest"]["id"], "long"])
            assert not cleared["faces"] and cleared.get("outcome") is None and not cleared["reveal"]
        assert not errors, errors
    finally:
        page.context.close()


def reveal_sound(browser, quiz):
    page, errors = make_page(browser, PAGES[1], 960, 640)
    try:
        page.evaluate("""() => {
            const announce=Sound.announce,create=AudioContext.prototype.createOscillator;
            let notes=0,collect=false;
            window.quizCues=[];
            AudioContext.prototype.createOscillator=function(){
                if(collect) notes++;
                return create.call(this);
            };
            Sound.announce=(events,humans)=>{
                const cue=events.find(e=>e.type==='quiz-reveal');
                if(!cue) return announce(events,humans);
                collect=true;notes=0;
                try {announce(events,humans);}
                finally {collect=false;quizCues.push({outcome:cue.outcome,notes});}
            };
        }""")
        enter(page, False, quiz)
        page.wait_for_function("Sound.active()")
        assert page.evaluate("quizCues") == []
        page.evaluate("advance(8000)")
        first = page.evaluate("quizCues")
        assert len(first) == 1 and first[0]["notes"] > 0, first
        click(page, "sound")
        page.evaluate("advance(11500)")
        cues = page.evaluate("quizCues")
        assert len(cues) == 2 and cues[1]["notes"] == 0, cues
        assert not errors, errors
        print("One reveal cue per question. Muting scheduled no reveal oscillators.", flush=True)
    finally:
        page.context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--quiz", choices=QUIZZES, default="quizZh")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            for revision, file in zip(("source", "standalone"), PAGES):
                for width, height in SIZES:
                    for left in (False, True):
                        name = f"{args.quiz}-{revision}-{width}x{height}-{'left' if left else 'right'}"
                        layouts(browser, file, (width, height), left, name, args.quiz)
            reveal_sound(browser, args.quiz)
        finally:
            browser.close()
