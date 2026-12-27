"""Stage 4, make it yours: the Appearance page with own colors, fonts and icon sets, two more themes,
calendar, table with own fields, timeline, map, a saved view with favorites, tabs, the menu bar's list,
and adding an issue from anywhere on the Mac."""
import re
import kit
from kit import *
from accounts import LINK, QUIET, footer, title
from board import ISS, chip, issue_link, who
from daily import CARET, DOWN, SAYS, boardbody, boardmain, dark, listbody, pick, seg, switch
from more import half
from needs_you import desktop
from rest import saved
from screens import H2, MUT
from teams import GRIP, dot

# ------------------------------------------------ Two more themes, and one that somebody made
# Marigold: warm paper, plum and brass. Sea Glass: green water and coral. Both keep to every rule of check_contrast().
MORE = {
 "gold-l": "#FBE4AE #FFFAEE #FFFFFF #FFF2D6 #33200F #745842 #EFD9A8 #F6D68B #A23A90 #FFFFFF #F6E3F0 #965501 #1967AB #804CB3 #1F743B #BE2F2C #A23A90",
 "gold-d": "#1F1226 #2A1931 #37223F #24152B #FBF1E3 #BA9DB7 #523A5B #47304F #D59D01 #1F1226 #4A3536 #CD8134 #549AC9 #B97FC6 #49A46E #E2726B #D59D01",
 "sea-l": "#BFEBE0 #F4FDFA #FFFFFF #E2F7F1 #07302F #325F62 #B5DDD3 #A3DDCF #BE2148 #FFFFFF #FFE4E6 #8C5700 #2863AB #7F46B4 #13723B #BA2D1F #BE2148",
 "sea-d": "#04262B #083339 #0F4147 #062C32 #E9FBF6 #99C8C8 #1F5B61 #17545A #F78495 #04262B #4A3440 #D09F38 #61AFDA #C295E3 #41BB7F #F88876 #F78495",
 "own-l": "#E9DDFB #FBF7FF #FDFCFF #F4EFF9 #2B1B4A #5D5075 #DCD6E4 #D6CAE9 #744BBB #FFFFFF #F2EBFD #835B06 #2460B7 #8E44A3 #057244 #BA2B28 #744BBB",
}
# The same with three colors that can't be read. This one breaks the rules on purpose: it shows the warning.
FAINT = "#E9DDFB #FBF7FF #FDFCFF #F4EFF9 #2B1B4A #5D5075 #DCD6E4 #D6CAE9 #B497EE #14181C #F2EBFD #EDB23A #2460B7 #8E44A3 #7CCB9B #BA2B28 #B497EE"
def _check():
    """The rules of kit.py for the palettes here, which its own list doesn't have."""
    kept = dict(T)
    T.clear(); T.update(MORE); bad = check_contrast(); T.clear(); T.update(kept)
    assert not bad, bad
_check()
css_ = lambda k, v: f".t-{k}{{" + ";".join(f"--{a}:{b}" for a, b in zip(KEYS, v.split())) + ";--ko:var(--panel)}"
CSS = "\n".join(css_(k, v) for k, v in {**MORE, "faint-l": FAINT}.items())

I.update({
 "star": dict(body=["M12.1 3.9c.9 1.6 1.700 3.300 2.500 5 1.900.2 3.700.500 5.600.9-1.300 1.300-2.700 2.600-4.100 3.900.3 1.800.6 3.700.8 5.500-1.600-.8-3.300-1.700-4.900-2.600-1.600.9-3.200 1.800-4.900 2.500.3-1.800.6-3.600 1-5.400-1.400-1.300-2.700-2.600-4-4 1.800-.3 3.700-.6 5.500-.8.8-1.700 1.600-3.400 2.500-5z"]),
 "pin": dict(body=["M8.700 4.300c2.200-.2 4.400-.2 6.600 0-.3 2-.3 3.900 0 5.800 1.400.9 2.300 2.100 2.500 3.700-3.900.3-7.700.3-11.600 0 .2-1.600 1.100-2.800 2.500-3.700.3-1.900.3-3.800 0-5.800z"], line=["M12 14.300c.1 2 .1 4 0 6"]),
 "timeline": dict(line=["M4.200 6.500c2.900-.2 5.700-.2 8.600 0", "M8.700 12.100c3.500-.2 7.100-.2 10.600 0", "M5.700 17.600c2.500-.2 5.100-.2 7.600 0"]),
 "map": dict(body=["M6 4.200c1.300 0 2.300 1 2.300 2.300s-1 2.300-2.300 2.300-2.300-1-2.300-2.300 1-2.300 2.300-2.300z", "M6 15.200c1.300 0 2.300 1 2.300 2.300s-1 2.300-2.300 2.300-2.300-1-2.300-2.300 1-2.300 2.300-2.300z", "M18 9.700c1.300 0 2.300 1 2.300 2.300s-1 2.300-2.300 2.300-2.300-1-2.300-2.300 1-2.300 2.300-2.300z"], line=["M8.700 7.500c2.300.9 4.600 2 6.800 3.200", "M8.700 16.500c2.300-1 4.600-2.100 6.800-3.300"]),
 "number": dict(line=["M9.300 4.800c-.6 4.800-1.100 9.600-1.400 14.400", "M16 4.800c-.5 4.800-.9 9.600-1.300 14.400", "M5.200 9.200c4.700-.2 9.300-.2 14 0", "M4.600 14.900c4.700-.2 9.300-.2 14 0"]),
 "several": dict(body=["M4.700 5c1.700-.2 3.300-.2 5 0 .2 1.700.2 3.300 0 5-1.700.2-3.300.2-5 0-.2-1.700-.2-3.300 0-5z", "M4.700 14c1.700-.2 3.300-.2 5 0 .2 1.700.2 3.300 0 5-1.700.2-3.300.2-5 0-.2-1.700-.2-3.300 0-5z"], line=["M13.200 7.600c2.200-.1 4.300-.1 6.500 0", "M13.200 16.600c2.200-.1 4.300-.1 6.500 0"]),
})

FAMS = ["Inter", "Lexend", "Nunito", "Literata", "Shantell Sans", "JetBrains Mono"]
def screen(name, p, body, small=False, look="", mode="Light", icons="Pencil", fonts=False, extra=""):
    """One drawing. `look`: a palette of this file, for the whole window."""
    h = wrap(name, body, p, *((960, 640) if small else (1440, 900)), WINDOW, mode=mode, icons=icons, extra_css=CSS + extra)
    if look: h = h.replace('class="nl {{t}}"', f'class="nl t-{look}"')
    if fonts: h = h.replace("css2?family=Atkinson", "css2?" + "".join(f"family={f.replace(' ', '+')}:wght@400;500;600;700&amp;" for f in FAMS) + "family=Atkinson", 1)
    return h

# ------------------------------------------------ Appearance
def lookhead(p, on, look, small=False):
    """The head of Preferences, and under it the three pages of Appearance with the look that is on."""
    head = pagehead("Preferences", "look", [("general", "General", "Preferences.dc.html"), ("look", "Appearance", "LookColors.dc.html"), ("backups", "Backups", "Backups.dc.html")], saved(p))
    tab = lambda k, ic, t, to: f'<a href="{to}.dc.html" {"aria-current=\"page\"" if k == on else ""} style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 13px; border-radius: 7px; {"background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); font-weight: 600" if k == on else MUT}">{p.ic(ic, 17)}{t}</a>'
    return head + f'<div style="display: flex; align-items: center; gap: 12px; padding: 14px 26px 0"><div style="--ko: var(--well); display: flex; gap: 2px; padding: 2px; border-radius: 9px; background: var(--well)">{tab("colors", "brush", "Theme and colors", "LookColors")}{tab("fonts", "text", "Fonts", "LookFonts")}{tab("icons", "star", "Icons and rows", "LookIcons")}</div><span style="margin-left: auto; {MUT}">Your look</span><button style="{SEC}">{look}{DOWN(p, 14)}</button><button style="{SEC}">{p.ic("plus", 16)}Save as a look…</button></div>'

def tile(p, name, k, on=False, mine=False):
    d = k + "-d" if k + "-d" in {**T, **MORE} else "indigo-d"
    return f'<button aria-pressed="{"true" if on else "false"}" style="padding: 0; border: 2px solid var(--{"acc" if on else "line"}); border-radius: 11px; overflow: hidden; background: var(--card); text-align: left"><span style="display: flex; height: 62px">{half(k + "-l")}{half(d)}</span><span style="display: flex; align-items: center; justify-content: space-between; height: 32px; padding: 0 11px; font-weight: 600; white-space: nowrap">{name}{p.ic("check", 16, "color: var(--acc)") if on else p.ic("star", 15, "color: var(--mut)") if mine else ""}</span></button>'
WELLS = [("acc", "Accent"), ("panel", "Background"), ("side", "Sidebar"), ("ink", "Text"), ("prog", "In progress"), ("rev", "In review"), ("merg", "Needs a check"), ("done", "Done"), ("stuck", "Stuck")]
def picker(hexa, hue, x, y, slide, word, good):
    """An area, a slider and a field for the number: React Aria's ColorPicker."""
    mark = f'<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" style="flex: none"><use href="#st-{"done" if good else "stuck"}"></use></svg>'
    ring = "box-sizing: border-box; position: absolute; width: 18px; height: 18px; margin: -9px 0 0 -9px; border: 3px solid #FFFFFF; border-radius: 9px; box-shadow: 0 0 0 1px rgba(10, 14, 20, .5)"
    return f'''<div role="group" aria-label="Pick a color for Accent" style="--ko: var(--card); flex: none; width: 262px; box-sizing: border-box; padding: 12px; border: 1px solid var(--line); border-radius: 11px; background: var(--card); display: flex; flex-direction: column; gap: 11px">
<div role="slider" aria-label="Strength and lightness" aria-valuetext="{hexa}" tabindex="0" style="position: relative; height: 104px; border-radius: 8px; background: linear-gradient(to top, #000000, rgba(0,0,0,0)), linear-gradient(to right, #FFFFFF, {hue})"><span style="{ring}; left: {x}%; top: {y}%; background: {hexa}"></span></div>
<div role="slider" aria-label="Color" aria-valuetext="{hexa}" tabindex="0" style="position: relative; height: 12px; border-radius: 6px; background: linear-gradient(to right, #F00, #FF0, #0F0, #0FF, #00F, #F0F, #F00)"><span style="{ring}; left: {slide}%; top: 50%; background: {hue}"></span></div>
<div style="display: flex; align-items: center; gap: 9px"><span style="flex: none; width: 32px; height: 32px; border-radius: 7px; background: {hexa}; box-shadow: inset 0 0 0 1px rgba(10, 14, 20, .15)"></span><span role="textbox" aria-label="The number of the color" style="flex: 1; height: 32px; box-sizing: border-box; padding: 0 10px; border: 1px solid var(--line); border-radius: 7px; line-height: 30px; font-family: ui-monospace, Menlo, monospace; font-size: 13px">{hexa.lower()}</span></div>
<p style="margin: 0; display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 600"><span style="display: flex; color: {"var(--done)" if good else "#B3372F"}">{mark}</span>{word}</p></div>'''

def preview(p, note=""):
    """A small piece of the app, so that a change shows at once."""
    rows = "".join(f'<div style="display: flex; align-items: center; gap: 10px; height: 38px; padding: 0 14px; border-bottom: 1px solid var(--line)">{p.pri(pr, 15)}<span style="font-size: 13px; {MUT}">NON-{n}</span>{p.st(st, 17)}<span style="flex: 1; min-width: 0; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{ISS[n][2]}</span>{p.av(a, 20)}</div>' for n, st, pr, a in [(14, "progress", "urgent", "Merino"), (21, "stuck", "high", "Weld"), (12, "review", "medium", "Shetland"), (6, "merged", "high", "Romney"), (32, "done", "low", "Jacob")])
    words = "".join(f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: var({STAT[k][1]})">{p.st(k, 16)}{STAT[k][0]}</span>' for k in ("progress", "review", "merged", "done", "stuck"))
    nav = "".join(f'<span style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 9px; border-radius: 7px; {"background: var(--sel); --ko: var(--sel); font-weight: 600" if i == 0 else "font-weight: 500"}">{p.ic(ic, 17)}{t}</span>' for i, (ic, t) in enumerate([("waiting", "Waiting"), ("board", "Board"), ("docs", "Docs"), ("comment", "Chats")]))
    return f'''<section aria-label="How it looks" style="flex: 1; min-width: 0; align-self: flex-start; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; background: var(--panel)">
<div style="display: flex; gap: 3px; padding: 9px 10px; background: var(--side); --ko: var(--side)">{nav}</div>{rows}
<div style="padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 12px; background: var(--well); --ko: var(--well)"><div style="display: flex; flex-wrap: wrap; gap: 7px 16px">{words}</div>
<div style="--ko: var(--card); padding: 12px 14px 13px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); display: flex; flex-direction: column; gap: 8px"><span style="font-size: 15px; font-weight: 600">{ISS[12][2]}</span>{who(p, "Shetland", "working, 40 min")}{chip(p, "pr", "Pull request 31")}</div>
<div style="padding: 11px 14px; border-radius: 9px; background: var(--soft); line-height: 1.45"><strong>Jacob asks:</strong> keep closed issues for a day, or for a week?</div>
<div style="display: flex; align-items: center; gap: 8px"><button style="{PRIM}">{p.ic("send", 16)}Answer</button><button style="{SEC}">Later</button><span style="margin-left: auto; font-weight: 600; color: var(--acc)">Open the issue</span></div></div></section>'''

def LookColors(state="good"):
    """`state`: "good", "faint" (three colors can't be read), "fixed" (after the button)."""
    p = Page(); p.st("done"); p.st("stuck")
    pal = dict(zip(KEYS, (FAINT if state == "faint" else MORE["own-l"]).split()))
    was = dict(zip(KEYS, FAINT.split()))
    tiles = [("Fleece", "fleece"), ("Black Sheep", "sheep"), ("Indigo", "indigo"), ("Madder", "madder"), ("Marigold", "gold"), ("Sea Glass", "sea"), ("Rainy Sunday", "own")]
    new = f'<button style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; border: 2px dashed var(--line); border-radius: 11px; background: none; font-weight: 600; {MUT}">{p.ic("plus")}From these colors</button>'
    themes = f'<div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px">{"".join(tile(p, n, k, k == "own", k == "own") for n, k in tiles)}{new}</div>'
    bad = ("acc", "prog", "done") if state == "faint" else ()
    def well(k, t):
        on = k == "acc"
        warn = '<svg width="16" height="16" viewBox="0 0 24 24" role="img" aria-label="Hard to read" style="flex: none; color: #B3372F; --ko: #FFFFFF"><use href="#st-stuck"></use></svg>' if k in bad else ""
        return f'<button aria-pressed="{"true" if on else "false"}" style="display: flex; align-items: center; gap: 9px; height: 40px; padding: 0 10px 0 6px; border: {"2px solid var(--ink)" if on else "1px solid var(--line)"}; box-sizing: border-box; border-radius: 9px; background: var(--card); text-align: left; font-weight: 500; white-space: nowrap"><span style="flex: none; width: 26px; height: 26px; border-radius: 6px; background: {pal[k]}; box-shadow: inset 0 0 0 1px rgba(10, 14, 20, .16)"></span><span style="flex: 1">{t}</span>{warn}</button>'
    wells = f'<div style="flex: 1; min-width: 0; display: grid; grid-template-columns: 1fr 1fr; align-content: start; gap: 8px">{"".join(well(*w) for w in WELLS)}<button style="{QUIET}; height: 40px">{p.ic("undo", 16, "margin-right: 7px")}Back to the theme</button></div>'
    pick_ = picker(pal["acc"], "#6A00FF", *((37, 7, 72.5, "Too pale for words: 1.9 to 1", False) if state == "faint" else (60, 27, 72.5, "Easy to read: 5.0 to 1", True)))
    if state == "faint":
        # Always in the colors of Fleece, so that it can be read whatever somebody picked.
        pair = lambda k, t: f'<span style="display: flex; align-items: center; gap: 9px; height: 32px; padding: 0 11px; border-radius: 8px; background: {pal["side"]}; font-weight: 700; white-space: nowrap"><span style="color: {was[k]}">{t}</span><span aria-label="becomes" style="display: flex; color: #1D2226">{p.ic("chevron", 14)}</span><span style="color: {dict(zip(KEYS, MORE["own-l"].split()))[k]}">{t}</span></span>'
        note = f'<div role="alert" class="t-fleece-l" style="margin-top: 14px; padding: 13px 15px 14px; border: 1.5px solid var(--stuck); border-radius: 11px; background: var(--card); --ko: var(--card); color: var(--ink)"><div style="display: flex; align-items: center; gap: 10px"><span style="display: flex; color: var(--stuck)">{p.st("stuck", 20)}</span><p style="margin: 0; flex: 1; line-height: 1.4"><strong style="font-size: 15px">3 colors can’t be read well</strong><br>They are too pale on the sidebar and on the page.</p><button style="{QUIET}">Keep them</button><button style="{PRIM}">{p.ic("brush", 16)}Fix it for me</button></div><div style="display: flex; gap: 8px; margin: 11px 0 0 30px">{pair("acc", "Accent")}{pair("prog", "In progress")}{pair("done", "Done")}</div></div>'
    elif state == "fixed":
        note = f'<p role="status" style="margin: 14px 0 0; display: flex; align-items: center; gap: 9px; padding: 11px 14px; border-radius: 10px; background: var(--well); --ko: var(--well); line-height: 1.4"><span style="display: flex">{p.st("done", 20)}</span><span style="flex: 1"><strong>Everything can be read now.</strong> Accent, In progress and Done are a little darker, and still violet, gold and green.</span><button style="{LINK}; font-size: 14px; color: var(--ink); text-decoration: underline">Undo</button></p>'
    else:
        note = f'<p role="status" style="margin: 14px 0 0; display: flex; align-items: center; gap: 9px; font-weight: 600; color: var(--done)">{p.st("done", 18)}Everything is easy to read, on every ground.</p>'
    modes = f'<div style="display: flex; align-items: center; justify-content: space-between"><h2 style="margin: 0; font-size: 16px; font-weight: 700">Theme</h2>{seg(p, "Light", "Light", "Dark", "Like my Mac")}</div><p style="margin: 1px 0 10px; {MUT}">Every theme has a light and a dark side. The ones with a star are yours.</p>'
    left = f'<div style="flex: none; width: 640px"><section>{modes}{themes}</section><section style="margin-top: 22px"><h2 style="margin: 0; font-size: 16px; font-weight: 700">Your own colors</h2><p style="margin: 1px 0 10px; {MUT}">For the light side of Rainy Sunday. Its dark side has its own.</p><div style="display: flex; gap: 12px">{wells}{pick_}</div>{note}</section></div>'
    body = sidebar(p, "prefs") + main(lookhead(p, "colors", "Rainy Sunday") + f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; gap: 30px; padding: 18px 26px 0">{left}{preview(p)}</div>')
    return screen("Appearance: theme and colors", p, body, look="faint-l" if state == "faint" else "own-l")

# ------------------------------------------------ Fonts
FF_ = {"Atkinson": "'Atkinson Hyperlegible Next', sans-serif", "Inter": "Inter, sans-serif", "Lexend": "Lexend, sans-serif", "Nunito": "Nunito, sans-serif", "Literata": "Literata, Georgia, serif", "Shantell Sans": "'Shantell Sans', cursive", "JetBrains Mono": "'JetBrains Mono', monospace"}
def LookFonts():
    p = Page()
    parts = [("Headings", "Shantell Sans", "Claims and status", 21, 700), ("Sidebar and menus", "Nunito", "Waiting on you", 16, 600), ("Issue lists and cards", "Same", "Two agents can’t claim the same issue", 16, 500), ("Docs and messages", "Literata", "An agent that goes quiet gives its issue back.", 17, 400), ("Buttons", "Lexend", "Start with a brief", 15, 600), ("Code and files", "JetBrains Mono", "claim NON-14", 15, 500)]
    def one(i, t, f, words, size, weight):
        fam = FF_["Atkinson" if f == "Same" else f]
        on = t == "Docs and messages"
        name = f'<span style="{MUT}; font-weight: 500">Same as the whole app</span>' if f == "Same" else f'<span style="font-family: {fam}; font-weight: 600">{f}</span>'
        return f'<li style="display: grid; grid-template-columns: 166px 1fr 212px; align-items: center; gap: 14px; min-height: 58px; padding: 0 10px 0 16px{"; border-top: 1px solid var(--line)" if i else ""}"><span style="font-weight: 600">{t}</span><span style="min-width: 0; font-family: {fam}; font-size: {size}px; font-weight: {weight}; line-height: 1.25">{words}</span><button aria-haspopup="listbox" aria-expanded="{"true" if on else "false"}" style="display: flex; align-items: center; justify-content: space-between; height: 34px; padding: 0 9px 0 11px; border: 1px solid var(--{"acc" if on else "line"}); border-radius: 7px; background: {"var(--sel)" if on else "none"}; white-space: nowrap">{name}{DOWN(p, 14)}</button></li>'
    whole = f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 18px; padding: 14px 16px; border: 1px solid var(--line); border-radius: 11px; background: var(--card); --ko: var(--card)"><span style="flex: none; font-size: 34px; font-weight: 700; line-height: 1">Aa</span><span style="flex: 1; line-height: 1.4"><strong style="font-size: 16px">Whole app</strong><br><span style="{MUT}">Made to be easy to read: 0 and O, 1 and l look different.</span></span><button style="{SEC}">Atkinson Hyperlegible Next{DOWN(p, 14)}</button></div>'
    lines = f'<h2 style="margin: 0; font-size: 16px; font-weight: 700">Different in some parts</h2><p style="margin: 1px 0 10px; {MUT}">Leave a part alone, and it goes with the whole app.</p><ul style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 11px; background: var(--card); --ko: var(--card)">{"".join(one(i, *x) for i, x in enumerate(parts))}</ul><button style="{QUIET}; margin: 8px 0 0 -9px">{p.ic("undo", 16, "margin-right: 7px")}One font everywhere</button>'
    fonts = [("Literata", "Literata"), ("Atkinson Hyperlegible Next", "Atkinson"), ("Inter", "Inter"), ("Lexend", "Lexend"), ("Nunito", "Nunito"), ("Shantell Sans", "Shantell Sans")]
    opts = "".join(menuline(f'<span style="display: flex; width: 16px">{p.ic("check", 16, "color: var(--acc)") if i == 0 else ""}</span>', f'<span style="font-family: {FF_[k]}; font-size: 16px">{n}</span>', on=i == 0, extra="min-height: 36px") for i, (n, k) in enumerate(fonts))
    mine = menuline('<span style="width: 16px"></span>', '<span style="font-family: \'Snell Roundhand\', cursive; font-size: 20px; line-height: 1">Grandma’s Hand</span>', f'<span style="font-size: 13px; {MUT}">yours</span>', extra="min-height: 36px")
    menu = f'<div role="listbox" aria-label="Font for docs and messages" style="{POP}; width: 100%">{opts}<div style="margin: 6px 4px; border-top: 1px solid var(--line)"></div>{mine}</div>'
    drop = f'<div style="margin-top: 16px; padding: 20px 18px; border: 2px dashed var(--line); border-radius: 12px; background: var(--well); --ko: var(--well); text-align: center; line-height: 1.45"><span style="display: inline-flex; {MUT}">{p.ic("file", 26)}</span><p style="margin: 6px 0 12px"><strong style="font-size: 15px">Drop a font file here</strong><br><span style="{MUT}">TTF or OTF, up to 20 MB. It stays on this Mac.</span></p><button style="{SEC}">{p.ic("plus", 16)}Add a font file…</button><p style="margin: 11px 0 0; font-size: 13px; {MUT}">Only add fonts you may use.</p></div>'
    doc = f'<div style="margin-top: 16px; padding: 16px 18px 17px; border: 1px solid var(--line); border-radius: 12px; background: var(--card)"><p style="margin: 0 0 3px; font-size: 13px; {MUT}">Together it looks like this</p><h3 style="margin: 0; font-family: {FF_["Shantell Sans"]}; font-size: 22px; font-weight: 700; line-height: 1.3">How claims work</h3><p style="margin: 5px 0 11px; font-family: {FF_["Literata"]}; font-size: 15px; line-height: 1.55">An agent that goes quiet for 30 minutes gives its issue back, so nothing stays stuck with someone who has left.</p><button style="{PRIM}; font-family: {FF_["Lexend"]}">Start with a brief</button></div>'
    body = sidebar(p, "prefs").replace('<nav aria-label="Main" style="', f'<nav aria-label="Main" style="font-family: {FF_["Nunito"]}; ', 1)
    body += main(lookhead(p, "fonts", "Fleece, changed") + f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; gap: 26px; padding: 18px 26px 0"><div style="flex: 1; min-width: 0">{whole}{lines}</div><div style="flex: none; width: 372px">{menu}{drop}{doc}</div></div>')
    return screen("Appearance: a font for each part", p, body, fonts=True)

# ------------------------------------------------ Three icon sets on the real sidebar
def LookIcons():
    p = Page()
    sets = [("p", "Pencil", "One thin line, as if drawn by hand", "board"), ("s", "Stamp", "Filled and bold, seen from far away", "board"), ("y", "Yarn", "Soft thread with a running stitch", "board")]
    out = []
    for k, n, t, on in sets:
        bar = re.sub(r"\{\{i\.(\w+)\}\}", rf"#{k}-\1", sidebar(p, on))
        bar = bar.replace("flex: 1 1 236px", "flex: 1; min-height: 0", 1).replace('aria-label="Main"', f'aria-label="The sidebar with {n} icons"', 1)
        chosen = n == "Pencil"
        out.append(f'<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; border: 2px solid var(--{"acc" if chosen else "line"}); border-radius: 13px; overflow: hidden; background: var(--side)"><button aria-pressed="{"true" if chosen else "false"}" style="display: flex; align-items: center; gap: 11px; padding: 11px 15px; border: 0; border-bottom: 1px solid var(--line); background: var(--card); --ko: var(--card); text-align: left"><span style="flex: 1; line-height: 1.35"><strong style="font-size: 16px">{n}</strong><br><span style="font-size: 13px; {MUT}">{t}</span></span>{"<span style=\"display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: var(--acc)\">" + p.ic("check", 17) + "This one</span>" if chosen else ""}</button>{bar}</section>')
    rows = f'<div style="display: flex; align-items: center; gap: 14px; padding: 13px 0 16px"><strong>Height of a row</strong>{seg(p, "Roomy", "Roomy", "Compact")}<span style="{MUT}">Roomy has 40 pixels, Compact 30.</span></div>'
    body = sidebar(p, "prefs") + main(lookhead(p, "icons", "Fleece") + f'<div style="flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 18px 26px 0"><div style="flex: 1; min-height: 0; display: flex; gap: 16px">{"".join(out)}</div>{rows}</div>')
    return screen("Appearance: three icon sets", p, body)

# ------------------------------------------------ The two new themes, each with its dark side
def bothsides(name, k, icons, fonts):
    """The board, light at the left and dark at the right of a slanted cut."""
    p = Page()
    one = boardmain(p)
    ic = SETS[icons]
    side = lambda s, clip: f'<div class="t-{k}-{s}" style="position: absolute; inset: 0; display: flex; background: var(--side); color: var(--ink); clip-path: polygon({clip})">{one}</div>'
    sign = lambda s, t, i, place: f'<span class="t-{k}-{s}" style="position: absolute; z-index: 2; {place}; bottom: 24px; display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 15px; border: 1px solid var(--line); border-radius: 19px; background: var(--card); --ko: var(--card); color: var(--ink); font-size: 15px; font-weight: 700; box-shadow: 0 8px 22px rgba(10, 14, 20, .2)">{p.ic(i)}{name}, {t}</span>'
    body = side("l", "0 0, 60% 0, 46% 100%, 0 100%") + side("d", "60% 0, 100% 0, 100% 100%, 46% 100%") + sign("l", "light", "sun", "left: 296px") + sign("d", "dark", "moon", "right: 88px")
    return screen(f"The theme {name}, light and dark", p, re.sub(r"\{\{i\.(\w+)\}\}", rf"#{ic}-\1", body), look=k + "-l", icons=icons, fonts=True, extra=fonts)
def LookMarigold(): return bothsides("Marigold", "gold", "Stamp", "\n.nl h1,.nl h1 button,.nl nav>div:first-child button,.nl main a>span:nth-child(2){font-family:Literata,Georgia,serif!important}")
def LookSeaGlass(): return bothsides("Sea Glass", "sea", "Yarn", "\n.nl{font-family:Nunito,sans-serif!important}")

#NEXT

# name: (title on the canvas, how it is drawn, small)
Y = [
 [("LookColors", "Appearance: a theme, and your own colors", LookColors, False), ("LookFaint", "Appearance: three colors can’t be read well", lambda: LookColors("faint"), False), ("LookFixed", "Appearance: after “Fix it for me”", lambda: LookColors("fixed"), False)],
 [("LookFonts", "Appearance: a font for each part, and one of your own", LookFonts, False), ("LookIcons", "Appearance: three icon sets on the real sidebar", LookIcons, False)],
 [("LookMarigold", "A theme that is quite different: Marigold, light and dark", LookMarigold, False), ("LookSeaGlass", "Another one: Sea Glass, light and dark", LookSeaGlass, False)],
]
