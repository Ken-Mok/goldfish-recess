"""Opt-in JSON copy measurements in offline, throttled Chromium."""
import argparse
import json
import math
import os
from pathlib import Path
import re

from playwright.sync_api import Error, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
VIEWPORT = {"width": 844, "height": 390}


def candidate_source():
    source = (ROOT / "src/direct.js").read_text()
    changes = {
        "class DirectPlay {": "class AlternativeDirectPlay {",
        "JSON.parse(JSON.stringify(view))": "DirectFrameProfile.copy(view)",
        "const local=JSON.parse(encode(this.seat));": """const {optional,...publicPacket}=packet;
    const local=packet.type==='frame'?DirectFrameProfile.copy({...publicPacket,
      round:RoundSync.frame(this.match.round,packet.round.signals,this.seat)}):JSON.parse(encode(this.seat));"""
    }
    for old, new in changes.items():
        assert source.count(old) == 1, old
        source = source.replace(old, new)
    return source


def load(browser, rate, compare=False):
    page = browser.new_page(viewport=VIEWPORT, is_mobile=True, has_touch=True, offline=True)
    cdp = page.context.new_cdp_session(page)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": rate})
    sources = re.findall(r'<script src="([^"]+)">', (ROOT / "index.html").read_text())
    for source in sources[:sources.index("src/app.js")]:
        page.add_script_tag(path=ROOT / source)
    page.add_script_tag(path=Path(__file__).with_suffix(".js"))
    if compare:
        page.add_script_tag(content=candidate_source())
    return page


def summary(values):
    values = sorted(values)
    return {name: round(values[math.ceil(q * len(values)) - 1], 3)
            for name, q in (("p50", .5), ("p95", .95), ("p99", .99))} | {"max": round(values[-1], 3)}


def publish(page, allocate=False, alternative=False):
    result = page.evaluate("config => DirectFrameProfile.profile(config)",
                           {"allocate": allocate, "alternative": alternative})
    report = {"maxProjectiles": result["maxProjectiles"]}
    for path, rows in result["rows"].items():
        fields = ("stringUnits", "containers") if allocate else ("stringifyMs", "parseMs", "stepMs")
        if alternative:
            fields += ("cloneMs",)
        stats = {key: summary([r[key] for r in rows]) for key in sorted(fields)}
        if not allocate:
            copies = [r["stringifyMs"] + r["parseMs"] + r["cloneMs"] for r in rows]
            stats["copyMs"] = summary(copies) | {"mean": round(sum(copies) / len(copies), 3)}
        report[path] = {"samples": len(rows), **stats}
    return report


def verify(browser, rate, compare):
    for tick in (1, 2):
        page = load(browser, rate)
        try:
            page.evaluate("aliasProbe => DirectFrameProfile.verify({aliasProbe})", tick)
        except Error as error:
            assert f"Private state changed after display at balloons tick {tick}" in str(error), error
        else:
            raise AssertionError("The isolation check missed an intentionally shared array")
        finally:
            page.context.close()
    page = load(browser, rate, compare)
    try:
        return page.evaluate("alternative => DirectFrameProfile.verify({alternative})", compare)
    finally:
        page.context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--runs", type=int, choices=range(1, 6), default=3)
    parser.add_argument("--rate", type=int, choices=range(1, 9), default=6)
    parser.add_argument("--compare", action="store_true", help="Also run a JSON-compatible deep-copy prototype")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            print(json.dumps({"chromium": browser.version, "cpuThrottle": args.rate, "viewport": VIEWPORT}), flush=True)
            print(json.dumps({"replay": verify(browser, args.rate, False), "detectedAliasAtTicks": [1, 2]}), flush=True)
            if args.compare:
                print(json.dumps({"candidateReplay": verify(browser, args.rate, True)}), flush=True)
            for i in range(args.runs):
                variants = ("json", "candidate") if args.compare else ("json",)
                for variant in reversed(variants) if i % 2 else variants:
                    alternative = variant == "candidate"
                    page = load(browser, args.rate, alternative)
                    try:
                        print(json.dumps({"run": i + 1, "variant": variant, **publish(page, alternative=alternative)}),
                              flush=True)
                    finally:
                        page.context.close()
            page = load(browser, args.rate)
            try:
                print(json.dumps({"allocationProxies": publish(page, allocate=True)}), flush=True)
            finally:
                page.context.close()
        finally:
            browser.close()
