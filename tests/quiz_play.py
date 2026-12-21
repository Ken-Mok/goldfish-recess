"""Play the offline practice quiz through the real controls on both file URLs."""
import argparse
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

from browser_smoke import button, click, fits, make_page
from touch_play import gesture, point

SEED = 52
PAGES = ("index.html", "dist/goldfish-recess.html")
QUIZZES = {"quizZh": "爆笑中文版", "quizEn": "爆笑英文版", "quizFacts": "爆笑常識版"}
QUIZ_EDITION = "id => ({quizZh:cantoneseQuiz,quizEn:englishQuiz,quizFacts:factsQuiz})[id]"
CHOICES = ('[data-bit="1"]', '[data-bit="4"]', '[data-bit="2"]')


def snapshot(page, name):
    folder = os.getenv("QUIZ_SHOTS")
    if folder:
        target = Path(folder)
        target.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=target / (name + ".png"))


def check_layout(page):
    fits(page)
    metrics = page.evaluate("""() => {
        const play = document.querySelector('.quiz-console').getBoundingClientRect();
        const elements = [...document.querySelectorAll('.quiz-card, .quiz-question, .quiz-punchline, .quiz-guide, .quiz-pad button')];
        const bounds = elements.filter(el=>el.getClientRects().length).map(el=>{
            const b=el.getBoundingClientRect();
            return b.left>=play.left && b.right<=play.right+1 && b.bottom<=play.bottom+1 &&
                b.bottom<=innerHeight+1 && el.scrollHeight<=el.clientHeight+2 && el.scrollWidth<=el.clientWidth+2;
        });
        const keys = [...document.querySelectorAll('.quiz-pad button')].map(el=>{
            const b = el.getBoundingClientRect();
            return [el.textContent,b.left,b.width,b.height];
        });
        const rects = selector => [...document.querySelectorAll(selector)].filter(el=>el.getClientRects().length)
            .map(el=>el.getBoundingClientRect());
        const tools = rects('.quiz-console .utilities button, .quiz-console .caption .pixel-icon');
        const scores = rects('.quiz-console .score, .quiz-console .timer');
        const clear = tools.every(a=>scores.every(b=>
            a.right<=b.left+1 || a.left>=b.right-1 || a.bottom<=b.top+1 || a.top>=b.bottom-1));
        return {bounds,keys,clear,font:getComputedStyle(document.querySelector('.quiz-question')).fontFamily};
    }""")
    assert all(metrics["bounds"]) and metrics["clear"], metrics
    assert [key[0] for key in metrics["keys"]] == ["A", "B", "C"], metrics
    assert [key[1] for key in metrics["keys"]] == sorted(key[1] for key in metrics["keys"]), metrics
    assert all(min(key[2:]) >= 44 for key in metrics["keys"]), metrics
    assert "Recess" in metrics["font"], metrics
    assert page.locator(".quiz-console .stick, .quiz-console .prank-key").count() == 0
    assert "你" in page.locator(".score.mine").inner_text()
    return metrics["keys"]


def bank(page, quiz):
    return page.evaluate(f"id => ({QUIZ_EDITION})(id).bank", quiz)


def check_fonts(page, quiz):
    """Chromium reports the actual glyph fonts across the entire bank."""
    rows = [" ".join([clue, *options, reveal]) for _, clue, options, _, reveal in bank(page, quiz)]
    batches = [" ".join(rows[i:i+3]) for i in range(0, len(rows), 3)]
    article = page.evaluate_handle("""() => {
        const p=document.createElement('p');
        p.id='font-proof';
        p.style.cssText='position:fixed;left:4px;top:4px;width:280px;z-index:9999;font:14px/1.3 Recess;opacity:.08;pointer-events:none';
        document.body.append(p);
        return p;
    }""")
    try:
        cdp = page.context.new_cdp_session(page)
        cdp.send("DOM.enable")
        cdp.send("CSS.enable")
        root = cdp.send("DOM.getDocument")["root"]["nodeId"]
        node_id = cdp.send("DOM.querySelector", {"nodeId": root, "selector": "#font-proof"})["nodeId"]
        for text in batches:
            assert article.evaluate("(el,text)=>{el.textContent=text;return el.offsetHeight}", text)>0
            fonts = cdp.send("CSS.getPlatformFontsForNode", {"nodeId": node_id})["fonts"]
            used = [f for f in fonts if f["glyphCount"]]
            assert used and all(f["isCustomFont"] for f in used), (text, fonts)
        print(f"{quiz}: all 100 prompts, choices and punchlines used the local font.", flush=True)
    finally:
        article.evaluate("el=>el.remove()")


def enter(page, left_hand, quiz):
    page.evaluate(f"Math.random=()=>{SEED}/4294967296")
    click(page, "solo")
    click(page, "practice")
    tiles = page.locator(".tile").evaluate_all("els=>els.map(e=>e.dataset.id)")
    catalog = page.evaluate("Recess.catalog.map(g=>g.id)")
    assert tiles == catalog and len(catalog) == 18 and catalog[-3:] == list(QUIZZES)
    click(page, "choose", f'[data-id="{quiz}"]')
    assert page.locator(".brief-rules").inner_text().startswith("共 10 題")
    assert QUIZZES[quiz] in page.locator(".panel-brief").inner_text()
    if quiz == "quizEn":
        assert "英文題目，用廣東話解畫。" in page.locator(".brief-rules").inner_text()
        if not button(page, "hand").count():
            assert "鍵盤：A／←、空白、D／→　手掣：←、A 掣、→" in page.locator(".panel-brief").inner_text()
    hand = button(page, "hand")
    if left_hand:
        hand.tap()
        assert hand.get_attribute("aria-pressed") == "true"
    fits(page)
    click(page, "launch")
    assert page.locator(".quiz-board").get_attribute("data-phase") == "countdown"
    assert page.locator(".quiz-question").inner_text() == ""
    page.evaluate("advance(2310)")
    assert page.locator(".quiz-board").get_attribute("data-phase") == "answer"
    assert page.locator(".quiz-question").inner_text()
    if quiz == "quizEn":
        assert page.locator(".quiz-console").get_attribute("data-theme") == "airmail"
        assert page.locator(".quiz-question").get_attribute("lang") == "en"
        assert page.locator(".quiz-card span[lang=en]").count() == 3
    if quiz == "quizFacts":
        assert page.locator(".quiz-console").get_attribute("data-theme") == "lab"
    return page.evaluate("""([quiz,seed])=>{
        const s=Recess.create(quiz,{humans:4,seed});
        for(let i=0;i<480;i++) Recess.step(s);
        return Recess.quizView(s);
    }""", [quiz, SEED])


def replay(page, touch, quiz, controller):
    page.evaluate("Math.random=()=>71/4294967296")
    score, prompts = play_quiz(page, quiz, touch, controller)
    assert page.locator("#dialog-title").inner_text() == "練習成績"
    return score, prompts


def play_quiz(page, quiz, touch=False, controller="keyboard"):
    # The test answer sheet is independent of the runtime reveal. Select
    # a displayed card by its text and verify the actual reveal and result.
    answer_key = {prompt: options[key] for _, prompt, options, key, _ in bank(page, quiz)}
    click(page, "launch")
    assert page.locator("#score-0").inner_text() == "0"
    page.evaluate("advance(2310)")
    prompts = []
    for turn in range(10):
        prompt = page.locator(".quiz-question").inner_text()
        assert prompt not in prompts, (turn, prompt, prompts)
        prompts.append(prompt)
        assert page.locator(".quiz-number").inner_text().startswith(f"第 {turn+1} / 10")
        assert page.locator("[data-reaction], .quiz-card.correct").count() == 0
        options = page.locator(".quiz-card span").all_inner_texts()
        choice = options.index(answer_key[prompt])
        if touch:
            page.locator(".quiz-pad "+CHOICES[choice]).tap()
        elif controller == "gamepad":
            page.evaluate("key=>{pads=[choosePad(key)];advance(17);pads=[choosePad()];advance(17)}", [14, 0, 15][choice])
        else:
            page.keyboard.press(["ArrowLeft", "Space", "ArrowRight"][choice])
        page.evaluate("advance(17)")
        local = page.locator(".quiz-seats div").first
        assert local.locator("span").inner_text() == "已揀"
        assert page.locator("[data-reaction], .quiz-card.correct").count() == 0
        for _ in range(44):
            if page.evaluate("advance(200);!!document.querySelector('.quiz-board[data-phase=reveal]')"):
                break
        assert page.locator(".quiz-card.correct span").inner_text() == answer_key[prompt]
        assert local.get_attribute("data-reaction") == "correct"
        for _ in range(20):
            if page.evaluate("""() => {
                advance(200);
                return !!document.querySelector('#shade:not([hidden]) .panel-result, .quiz-board[data-phase=answer]');
            }"""):
                break
    assert page.locator(".panel-result").is_visible()
    return int(page.locator(".standing.seat-0 strong").inner_text().split()[0]), prompts


def exercise(browser, file, touch, quiz, left_hand=False, name="", controller="keyboard"):
    size = (320, 480) if touch else (960, 640)
    page, errors = make_page(browser, file, *size, touch=touch)
    try:
        original_bests = {"quizZh": 75, "quizEn": 40, "quizFacts": 31, "lights": 23}
        page.evaluate("""scores => localStorage.setItem('goldfish-recess.v1',
            JSON.stringify({scores,played:0,won:0}))""", original_bests)
        page.reload()
        page.evaluate("advance(16)")
        click(page, "records")
        for game, best in original_bests.items():
            assert page.locator(f'[data-id="{game}"] small').inner_text() == f"{best} 分"
        click(page, "home")
        target = enter(page, left_hand, quiz)
        correct = target["reveal"]["correct"]
        wrong = (correct + 1) % 3
        snapshot(page, name+"-question")
        keys = check_layout(page)
        if touch:
            page.set_viewport_size({"width": 568, "height": 320 if quiz == "quizEn" else 260})
            page.evaluate("advance(16)")
            check_layout(page)
            snapshot(page, name+"-landscape")
            if not left_hand:
                page.set_viewport_size({"width": 320, "height": 480})
                page.evaluate("advance(16)")
        else:
            check_fonts(page, quiz)
        assert page.locator(".quiz-question").inner_text() == target["prompt"]
        assert page.locator(".quiz-card span").all_inner_texts() == target["options"]
        assert page.locator(".quiz-card.correct").count() == 0
        assert page.locator(".quiz-punchline").inner_text() == ""
        before = page.locator("#time").inner_text()
        click(page, "pause")
        page.evaluate("advance(2500)")
        assert page.locator("#time").inner_text() == before
        assert page.locator("#dialog-title").inner_text() == "暫停中"
        snapshot(page, name+"-pause")
        click(page, "resume")

        if not touch:
            # A second controller is ignored. A simultaneous first-pad
            # left/right sample is ambiguous and must not lock a choice.
            page.evaluate("""() => {
                window.choosePad = (...down) => ({connected:true,axes:[0,0],
                    buttons:Array.from({length:17},(_,i)=>({pressed:down.includes(i)}))});
                pads=[choosePad(),choosePad(0)];advance(17);
                pads=[choosePad(14,15),choosePad(0)];advance(17);
                pads=[choosePad(),choosePad(0)];advance(17);
                pads=[];
            }""")
            assert page.locator(".quiz-seats span").first.inner_text() == "未揀"
            if controller == "gamepad":
                pad_key = [14, 0, 15][correct]
                page.keyboard.press("Escape")
                # Sample the held pad after Resume so A can still confirm
                # menus, and the held answer is ignored in play.
                page.evaluate("key=>{pads=[choosePad(key)]}", pad_key)
                click(page, "resume")
                page.evaluate("advance(34)")
                assert page.locator(".quiz-seats span").first.inner_text() == "未揀"
                page.evaluate("pads=[choosePad()];advance(17)")
                page.evaluate("key=>{pads=[choosePad(key)];advance(17);pads=[]}", pad_key)
            else:
                keyboard = ["ArrowLeft", "Space", "ArrowRight"]
                page.keyboard.down(keyboard[correct])
                page.keyboard.down(keyboard[wrong])
                page.keyboard.up(keyboard[wrong])
                page.keyboard.up(keyboard[correct])
        elif left_hand:
            session = page.context.new_cdp_session(page)
            correct_contact = point(page, [1, 4, 2][correct])
            wrong_contact = point(page, [1, 4, 2][wrong], 2)
            gesture(session, "Start", correct_contact)
            gesture(session, "Start", correct_contact, wrong_contact)
            gesture(session, "End")
        else:
            for i in (correct, wrong):
                page.locator(".quiz-pad "+CHOICES[i]).tap()
        page.evaluate("advance(17)")
        assert page.locator(".quiz-seats span").first.inner_text() == "已揀"
        assert page.locator("#score-0").inner_text() == "0"
        assert page.locator(".quiz-card.correct").count() == 0
        assert page.locator("#score-announcer").inner_text() == ""
        snapshot(page, name+"-locked")
        for _ in range(60):
            if page.evaluate("advance(100);document.querySelector('.quiz-board').dataset.phase==='reveal'"):
                break
        assert page.locator(".quiz-card.correct span").inner_text() == target["options"][correct]
        assert page.locator(".quiz-punchline").inner_text() == target["reveal"]["punchline"]
        assert page.locator(".quiz-seats span").first.inner_text() == "ABC"[correct] + "　+150"
        check_layout(page)
        snapshot(page, name+"-reveal")
        page.evaluate("advance(900)")
        assert page.locator("#score-announcer").inner_text() == "加 150 分，而家 150 分。"
        # A reveal tap must disappear even if the next draw crosses into a new question.
        if touch:
            page.locator(".quiz-pad "+CHOICES[wrong]).tap()
        else:
            page.keyboard.press(["ArrowLeft", "Space", "ArrowRight"][wrong])
        for _ in range(45):
            page.evaluate("advance(100)")
            if "第 2 /" in page.locator(".quiz-number").inner_text():
                break
        assert page.locator(".quiz-seats span").first.inner_text() == "未揀"
        if not touch:
            # Enter activates a focused answer as a regular button.
            second_wrong = page.evaluate("""([quiz,seed])=>{
                const s=Recess.create(quiz,{humans:4,seed});
                for(let i=0;i<1152;i++) Recess.step(s);
                return (Recess.quizView(s).reveal.correct+1)%3;
            }""", [quiz, SEED])
            page.locator(".quiz-pad "+CHOICES[second_wrong]).focus()
            page.keyboard.press("Enter")
            page.evaluate("advance(17)")
            assert page.locator(".quiz-seats span").first.inner_text() == "已揀"
        layouts = set()
        phone_facts = touch and quiz == "quizFacts"
        if phone_facts:
            # Question two is open. Lock a visible distractor and leave the
            # third question unanswered to exercise both real reveal states.
            answer_key = {prompt: options[key] for _, prompt, options, key, _ in bank(page, quiz)}
            question = page.locator(".quiz-question").inner_text()
            options = page.locator(".quiz-card span").all_inner_texts()
            wrong_choice = (options.index(answer_key[question])+1) % 3
            page.locator(".quiz-pad "+CHOICES[wrong_choice]).tap()
            page.evaluate("advance(17)")
            assert page.locator(".quiz-seats span").first.inner_text() == "已揀"
            assert page.locator(".quiz-card.correct").count() == 0
        phone_reveals = set()
        for _ in range(100):
            if page.evaluate("advance(1300);!!document.querySelector('.panel-result')"):
                break
            state = (page.locator(".quiz-number").inner_text(),
                     page.locator(".quiz-board").get_attribute("data-phase"))
            if state not in layouts:
                check_layout(page)
                layouts.add(state)
                if phone_facts and state[1] == "reveal":
                    for number, reaction, status in (
                        (2, "puzzled", "ABC"[wrong_choice]+"　+0"), (3, "timeout", "未答　+0")
                    ):
                        if state[0].startswith(f"第 {number} /"):
                            local = page.locator(".quiz-seats > div").first
                            assert local.get_attribute("data-reaction") == reaction
                            assert local.locator("span").inner_text() == status
                            assert page.locator(".quiz-punchline").is_visible()
                            phone_reveals.add(reaction)
                            snapshot(page, f"{name}-{reaction}")
        if phone_facts:
            assert phone_reveals == {"puzzled", "timeout"}, phone_reveals
            print(f"{file}: Facts phone correct, wrong and timeout reveals passed.", flush=True)
        assert len(layouts) == 18, layouts
        assert page.locator("#dialog-title").inner_text() == "練習成績"
        fits(page)
        dialog_height = page.locator("#dialog").evaluate("el=>[el.scrollHeight,el.clientHeight]")
        assert dialog_height[0] <= dialog_height[1]+1, dialog_height
        assert page.evaluate("id=>JSON.parse(localStorage.getItem('goldfish-recess.v1')).scores[id]", quiz) == 150
        assert page.evaluate("JSON.parse(localStorage.getItem('goldfish-recess.v1')).played") == 0
        snapshot(page, name+"-final")
        score, replay_prompts = replay(page, touch, quiz, controller)
        assert replay_prompts[0] != target["prompt"]
        assert score > 150
        page.reload()
        page.evaluate("advance(16)")
        click(page, "records")
        for game, best in {**original_bests, quiz: score}.items():
            assert page.locator(f'[data-id="{game}"] small').inner_text() == f"{best} 分"
        assert page.locator(".book-totals b").all_inner_texts() == ["0", "0"]
        assert not errors, errors
        return [target["id"], target["prompt"], target["options"], keys, score, replay_prompts]
    finally:
        page.context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--quiz", choices=QUIZZES, default="quizZh")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            keyboard = [exercise(browser, file, False, args.quiz, name=f"{args.quiz}-keyboard-{i}",
                                 controller="gamepad" if i else "keyboard") for i, file in enumerate(PAGES)]
            assert keyboard[0] == keyboard[1]
            touch = [exercise(browser, file, True, args.quiz, i == 1, name=f"{args.quiz}-touch-{i}") for i, file in enumerate(PAGES)]
            assert touch[0] == touch[1]
            print(f"{args.quiz}: source and standalone agree. Keyboard, simulated gamepad, touch, pause, replay and records passed.")
        finally:
            browser.close()
