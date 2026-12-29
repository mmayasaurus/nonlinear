"""Stage 4, make it yours: the Appearance page with own colors, fonts and icon sets, two more themes,
calendar, table with own fields, timeline, map, a saved view with favorites, tabs, the menu bar's list,
and adding an issue from anywhere on the Mac."""
import re
from kit import *
from accounts import LINK, QUIET
from board import ISS, chip, issue_link, who
from daily import CARET, DOWN, boardbody, boardmain, dark, listbody, pick, seg, switch
from more import half
from needs_you import desktop
from rest import saved
from screens import MUT
from teams import GRIP, dot

# ------------------------------------------------ Two more themes, and one that somebody made
# The colors of Marigold ("gold") and Sea Glass ("sea") are in kit.py. "own" is Rainy Sunday, a look of somebody's own.
MORE = {
 **T_MORE,
 "own-l": "#E9DDFB #FBF7FF #FDFCFF #F4EFF9 #2B1B4A #5D5075 #DCD6E4 #D6CAE9 #744BBB #FFFFFF #F2EBFD #835B06 #2460B7 #8E44A3 #057244 #BA2B28 #744BBB",
 "own-d": "#17112B #1F1838 #2A2247 #1A1430 #F3EEFF #A59DC0 #433868 #372C5C #AC95EF #17112B #3A2F63 #BB881A #5F95CC #BA7ABE #41A26E #DE6F68 #AC95EF",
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
def screen(name, p, body, small=False, look="", mode="Light", icons="Pencil", fonts=(), extra=""):
    """One drawing. `look`: a palette of this file, for the whole window."""
    h = wrap(name, body, p, *((960, 640) if small else (1440, 900)), WINDOW, mode=mode, icons=icons, extra_css=CSS + extra)
    if look: h = h.replace('class="nl {{t}}"', f'class="nl t-{look}"')
    if fonts: h = h.replace("css2?family=Atkinson", "css2?" + "".join(f"family={f.replace(' ', '+')}:wght@400;500;600;700&amp;" for f in (FAMS if fonts is True else fonts)) + "family=Atkinson", 1)
    return h

# ------------------------------------------------ Appearance
def lookhead(p, on, look, small=False):
    """The head of Preferences, and under it the three pages of Appearance with the look that is on."""
    head = pagehead("Preferences", "look", [("general", "General", "Preferences.dc.html"), ("look", "Appearance", "LookColors.dc.html"), ("backups", "Backups", "Backups.dc.html")], saved(p))
    tab = lambda k, ic, t, to: f'<a href="{to}.dc.html" {"aria-current=\"page\"" if k == on else ""} style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 13px; border-radius: 7px; {"background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); font-weight: 600" if k == on else MUT}">{p.ic(ic, 17)}{t}</a>'
    return head + f'<div style="display: flex; align-items: center; gap: 12px; padding: 14px 26px 0"><div style="--ko: var(--well); display: flex; gap: 2px; padding: 2px; border-radius: 9px; background: var(--well)">{tab("colors", "brush", "Theme and colors", "LookColors")}{tab("fonts", "text", "Fonts", "LookFonts")}{tab("icons", "star", "Icons and rows", "LookIcons")}</div><span style="margin-left: auto; {MUT}">Your look</span><button style="{SEC}">{look}{DOWN(p, 14)}</button><button style="{SEC}">{p.ic("plus", 16)}Save as a look…</button></div>'

def tile(p, name, k, on=False, mine=False):
    return f'<button aria-pressed="{"true" if on else "false"}" style="padding: 0; border: 2px solid var(--{"acc" if on else "line"}); border-radius: 11px; overflow: hidden; background: var(--card); text-align: left"><span style="display: flex; height: 62px">{half(k + "-l")}{half(k + "-d")}</span><span style="display: flex; align-items: center; justify-content: space-between; height: 32px; padding: 0 11px; font-weight: 600; white-space: nowrap"><span style="display: flex; align-items: center; gap: 6px">{p.ic("star", 15, "color: var(--mut)") if mine else ""}{name}</span>{p.ic("check", 16, "color: var(--acc)") if on else ""}</span></button>'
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
    rows = "".join(f'<div style="display: flex; align-items: center; gap: 10px; height: 38px; padding: 0 14px; border-bottom: 1px solid var(--line)">{p.pri(pr, 15)}<span style="width: 50px; font-size: 13px; {MUT}">NON-{n}</span>{p.st(st, 17)}<span style="flex: 1; min-width: 0; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{ISS[n][2]}</span>{p.av(a, 20)}</div>' for n, st, pr, a in [(14, "progress", "urgent", "Merino"), (21, "stuck", "high", "Weld"), (12, "review", "medium", "Shetland"), (6, "merged", "high", "Romney"), (32, "done", "low", "Jacob")])
    words = "".join(f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: var({STAT[k][1]})">{p.st(k, 16)}{STAT[k][0]}</span>' for k in ("progress", "review", "merged", "done", "stuck"))
    nav = "".join(f'<span style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 9px; border-radius: 7px; {"background: var(--sel); --ko: var(--sel); font-weight: 600" if i == 0 else "font-weight: 500"}">{p.ic(ic, 17)}{t}</span>' for i, (ic, t) in enumerate([("waiting", "Waiting"), ("board", "Board"), ("docs", "Docs"), ("comment", "Chats")]))
    return f'''<section aria-label="How it looks" style="flex: 1; min-width: 0; align-self: flex-start; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; background: var(--panel)">
<div style="display: flex; gap: 3px; padding: 9px 10px; background: var(--side); --ko: var(--side)">{nav}</div>{rows}
<div style="padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 12px; background: var(--well); --ko: var(--well)"><div style="display: flex; flex-wrap: wrap; gap: 7px 11px">{words}</div>
<div style="--ko: var(--card); padding: 12px 14px 13px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); display: flex; flex-direction: column; gap: 8px"><span style="font-size: 15px; font-weight: 600">{ISS[12][2]}</span>{who(p, "Shetland", "working, 40 min")}{chip(p, "pr", "Pull request 31")}</div>
<div style="padding: 11px 14px; border-radius: 9px; background: var(--soft); line-height: 1.45"><strong>Jacob asks:</strong> keep closed issues for a day, or for a week?</div>
<div style="display: flex; align-items: center; gap: 8px"><button style="{PRIM}">{p.ic("send", 16)}Answer</button><button style="{SEC}">Later</button><span style="margin-left: auto; font-weight: 600; color: var(--acc)">Open the issue</span></div></div></section>'''

def well(k, t, color, warn=False):
    """One color to press."""
    on = k == "acc"
    warn = '<svg width="16" height="16" viewBox="0 0 24 24" role="img" aria-label="Hard to read" style="flex: none; color: #B3372F; --ko: #FFFFFF"><use href="#st-stuck"></use></svg>' if warn else ""
    return f'<button aria-pressed="{"true" if on else "false"}" style="display: flex; align-items: center; gap: 9px; height: 40px; padding: 0 10px 0 6px; border: {"2px solid var(--ink)" if on else "1px solid var(--line)"}; box-sizing: border-box; border-radius: 9px; background: var(--card); text-align: left; font-weight: 500; white-space: nowrap"><span style="flex: none; width: 26px; height: 26px; border-radius: 6px; background: {color}; box-shadow: inset 0 0 0 1px rgba(10, 14, 20, .16)"></span><span style="flex: 1">{t}</span>{warn}</button>'
TILES = [("Fleece", "fleece"), ("Black Sheep", "sheep"), ("Indigo", "indigo"), ("Madder", "madder"), ("Marigold", "gold"), ("Sea Glass", "sea"), ("Rainy Sunday", "own")]
def tiles_(p, saved_=()):
    """`saved_`: more looks of one's own, each with its star."""
    return f'<div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px">{"".join(tile(p, n, k, k == "own", k == "own") for n, k in TILES)}{"".join(tile(p, n, k, False, True) for n, k in saved_)}</div>'
def LookColors(state="good"):
    """`state`: "good", "faint" (three colors can't be read), "fixed" (after the button)."""
    p = Page(); p.st("done"); p.st("stuck")
    pal = dict(zip(KEYS, (FAINT if state == "faint" else MORE["own-l"]).split()))
    was = dict(zip(KEYS, FAINT.split()))
    least = min(contrast(pal["acc"], pal[g]) for g in ("side", "panel", "card", "well"))  # 4.5 is needed
    themes = tiles_(p)
    bad = ("acc", "prog", "done") if state == "faint" else ()
    wells = f'<div style="flex: 1; min-width: 0; display: grid; grid-template-columns: 1fr 1fr; align-content: start; gap: 8px">{"".join(well(k, t, pal[k], k in bad) for k, t in WELLS)}<button style="{QUIET}; height: 40px">{p.ic("undo", 16, "margin-right: 7px")}Back to the theme</button></div>'
    pick_ = picker(pal["acc"], "#6A00FF", *((37, 7, 72.5, f"Too pale for words: {least:.1f} to 1", False) if state == "faint" else (60, 27, 72.5, f"Easy to read: {least:.1f} to 1", True)))
    if state == "faint":
        # Always in the colors of Fleece, so that it can be read whatever somebody picked.
        pair = lambda k, t: f'<span style="display: flex; align-items: center; gap: 9px; height: 32px; padding: 0 11px; border-radius: 8px; background: {pal["side"]}; font-weight: 700; white-space: nowrap"><span style="color: {was[k]}">{t}</span><span aria-label="becomes" style="display: flex; color: #1D2226">{p.ic("chevron", 14)}</span><span style="color: {dict(zip(KEYS, MORE["own-l"].split()))[k]}">{t}</span></span>'
        note = f'<div role="alert" class="t-fleece-l" style="margin-top: 14px; padding: 13px 15px 14px; border: 1.5px solid var(--stuck); border-radius: 11px; background: var(--card); --ko: var(--card); color: var(--ink)"><div style="display: flex; align-items: center; gap: 10px"><span style="display: flex; color: var(--stuck)">{p.st("stuck", 20)}</span><p style="margin: 0; flex: 1; line-height: 1.4"><strong style="font-size: 15px">3 colors can’t be read well</strong><br>They are too pale on the sidebar and on the page.</p><button style="{QUIET}">Keep them</button><button style="{PRIM}">{p.ic("brush", 16)}Fix it for me</button></div><div style="display: flex; gap: 8px; margin: 11px 0 0 30px">{pair("acc", "Accent")}{pair("prog", "In progress")}{pair("done", "Done")}</div></div>'
    elif state == "fixed":
        note = f'<p role="status" style="margin: 14px 0 0; display: flex; align-items: center; gap: 9px; padding: 11px 14px; border-radius: 10px; background: var(--well); --ko: var(--well); line-height: 1.4"><span style="display: flex">{p.st("done", 20)}</span><span style="flex: 1"><strong>Everything can be read now.</strong> Accent, In progress and Done are a little darker, and still violet, gold and green.</span><button style="{LINK}; font-size: 14px; color: var(--ink); text-decoration: underline">Undo</button></p>'
    else:
        note = f'<p role="status" style="margin: 14px 0 0; display: flex; align-items: center; gap: 9px; font-weight: 600; color: var(--done)">{p.st("done", 18)}Everything is easy to read, on every ground.</p>'
    modes = f'<div style="display: flex; align-items: center; justify-content: space-between"><h2 style="margin: 0; font-size: 16px; font-weight: 700">Theme</h2>{seg(p, "Light", "Light", "Dark", "Like my Mac")}</div><p style="margin: 1px 0 10px; {MUT}">Every theme has a light and a dark side. A star means that you made it.</p>'
    left = f'<div style="flex: none; width: 640px"><section>{modes}{themes}</section><section style="margin-top: 22px"><h2 style="margin: 0; font-size: 16px; font-weight: 700">Your own colors</h2><p style="margin: 1px 0 10px; {MUT}">For the light side of Rainy Sunday. Its dark side has its own.</p><div style="display: flex; gap: 12px">{wells}{pick_}</div>{note}</section></div>'
    body = sidebar(p, "prefs") + main(lookhead(p, "colors", "Rainy Sunday") + f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; gap: 30px; padding: 18px 26px 0">{left}{preview(p)}</div>')
    return screen("Appearance: theme and colors", p, body, look="faint-l" if state == "faint" else "own-l")

# ------------------------------------------------ Fonts
FF_ = {"Atkinson": "'Atkinson Hyperlegible Next', sans-serif", "Inter": "Inter, sans-serif", "Lexend": "Lexend, sans-serif", "Nunito": "Nunito, sans-serif", "Literata": "Literata, Georgia, serif", "Shantell Sans": "'Shantell Sans', cursive", "JetBrains Mono": "'JetBrains Mono', monospace"}
PARTS = [("Headings", "Shantell Sans", "Claims and status", 21, 700), ("Sidebar and menus", "Nunito", "Waiting on you", 16, 600), ("Issue lists and cards", "Same", "Two agents can’t claim the same issue", 16, 500), ("Docs and messages", "Literata", "A quiet agent gives its issue back.", 17, 400), ("Buttons", "Lexend", "Start with a brief", 15, 600), ("Code and files", "JetBrains Mono", "claim NON-14", 15, 500)]
def fontlines(p, open_, small=False, over=""):
    """`open_`: the part whose font is being chosen. `over`: the list, where it hangs at its button."""
    def one(i, t, f, words, size, weight):
        fam = FF_["Atkinson" if f == "Same" else f]
        on = t == open_
        name = f'<span style="{MUT}; font-weight: 500">Same as the whole app</span>' if f == "Same" else f'<span style="font-family: {fam}; font-weight: 600">{f}</span>'
        return f'<li style="display: grid; grid-template-columns: 166px 1fr 212px; align-items: center; gap: 14px; min-height: {50 if small else 58}px{"; position: relative" if on and over else ""}; padding: 0 10px 0 16px{"; border-top: 1px solid var(--line)" if i else ""}"><span style="font-weight: 600">{t}</span><span style="min-width: 0; font-family: {fam}; font-size: {size}px; font-weight: {weight}; line-height: 1.25">{words}</span><button aria-haspopup="listbox" aria-expanded="{"true" if on else "false"}" style="display: flex; align-items: center; justify-content: space-between; height: 34px; padding: 0 9px 0 11px; border: 1px solid var(--{"acc" if on else "line"}); border-radius: 7px; background: {"var(--sel)" if on else "none"}; white-space: nowrap">{name}{DOWN(p, 14)}</button>{over if on else ""}</li>'
    look = "border: 1px solid var(--acc); background: var(--sel); --ko: var(--sel)"
    whole = f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: {12 if small else 18}px; padding: 14px 16px; border: 1px solid var(--line); border-radius: 11px; background: var(--card); --ko: var(--card)"><span style="flex: none; font-size: 34px; font-weight: 700; line-height: 1">Aa</span><span style="flex: 1; line-height: 1.4"><strong style="font-size: 16px">Whole app</strong><br><span style="{MUT}">Made to be easy to read: 0 and O, 1 and l look different.</span></span><button style="{SEC.replace("border: 1px solid var(--line); background: var(--card); --ko: var(--card)", look) if open_ == "Whole app" else SEC}">Atkinson Hyperlegible Next{DOWN(p, 14)}</button></div>'
    lines = f'<h2 style="margin: 0; font-size: 16px; font-weight: 700">Different in some parts</h2><p style="margin: 1px 0 10px; {MUT}">Leave a part alone, and it goes with the whole app.</p><ul style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 11px; background: var(--card); --ko: var(--card)">{"".join(one(i, *x) for i, x in enumerate(PARTS))}</ul><button style="{QUIET}; margin: 8px 0 0 -9px">{p.ic("undo", 16, "margin-right: 7px")}One font everywhere</button>'
    return whole + lines
BUILT = [("Literata", "Literata"), ("Atkinson Hyperlegible Next", "Atkinson"), ("Inter", "Inter"), ("Lexend", "Lexend"), ("Nunito", "Nunito"), ("Shantell Sans", "Shantell Sans")]
def fontlist(p, what, fonts=BUILT, last="", place="width: 100%"):
    """The fonts to choose from, the one that is on first. `last`: what stands before one's own."""
    opts = "".join(menuline(f'<span style="display: flex; width: 16px">{p.ic("check", 16, "color: var(--acc)") if i == 0 else ""}</span>', f'<span style="font-family: {FF_[k]}; font-size: 16px">{n}</span>', on=i == 0, extra="min-height: 33px") for i, (n, k) in enumerate(fonts))
    mine = menuline('<span style="width: 16px"></span>', '<span style="font-family: \'Snell Roundhand\', cursive; font-size: 20px; line-height: 1">Grandma’s Hand</span>', f'<span style="font-size: 13px; {MUT}">yours</span>', extra="min-height: 33px")
    return f'<div role="listbox" aria-label="Font for {what}" style="{POP}; {place}"><p style="margin: 2px 9px 7px; font-weight: 700">Font for {what}</p>{opts}<div style="margin: 6px 4px; border-top: 1px solid var(--line)"></div>{last}{mine}</div>'
def dropzone(p):
    return f'<div style="margin-top: 16px; padding: 16px 18px; border: 2px dashed var(--line); border-radius: 12px; background: var(--well); --ko: var(--well); text-align: center; line-height: 1.45"><span style="display: inline-flex; {MUT}">{p.ic("file", 26)}</span><p style="margin: 6px 0 12px"><strong style="font-size: 15px">Drop a font file here</strong><br><span style="{MUT}">TTF or OTF, up to 20 MB. Kept with your other files.</span></p><button style="{SEC}">{p.ic("plus", 16)}Add a font file…</button><p style="margin: 11px 0 0; font-size: 13px; {MUT}">Only add fonts you may use.</p></div>'
def LookFonts():
    p = Page()
    left, menu, drop = fontlines(p, "Docs and messages"), fontlist(p, "docs and messages"), dropzone(p)
    doc = f'<div style="margin-top: 16px; padding: 16px 18px 17px; border: 1px solid var(--line); border-radius: 12px; background: var(--card)"><p style="margin: 0 0 3px; font-size: 13px; {MUT}">Together it looks like this</p><h3 style="margin: 0; font-family: {FF_["Shantell Sans"]}; font-size: 22px; font-weight: 700; line-height: 1.3">How claims work</h3><p style="margin: 5px 0 11px; font-family: {FF_["Literata"]}; font-size: 15px; line-height: 1.55">An agent that goes quiet for 30 minutes gives its issue back, so nothing stays stuck with someone who has left.</p><button style="{PRIM}; font-family: {FF_["Lexend"]}">Start with a brief</button></div>'
    body = sidebar(p, "prefs").replace('<nav aria-label="Main" style="', f'<nav aria-label="Main" style="font-family: {FF_["Nunito"]}; ', 1)
    body += main(lookhead(p, "fonts", "Fleece, changed") + f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; gap: 26px; padding: 18px 26px 0"><div style="flex: 1; min-width: 0">{left}</div><div style="flex: none; width: 372px">{menu}{drop}{doc}</div></div>')
    return screen("Appearance: a font for each part", p, body, fonts=True)

# ------------------------------------------------ Three icon sets on the real sidebar
def LookIcons():
    p = Page()
    sets = [("p", "Pencil", "One thin line, as if drawn by hand", "board"), ("s", "Stamp", "Filled and bold, seen from far away", "board"), ("y", "Yarn", "Soft thread with a running stitch", "board")]
    out = []
    for k, n, t, on in sets:
        bar = re.sub(r"\{\{i\.(\w+)\}\}", rf"#{k}-\1", sidebar(p, on, True))
        bar = bar.replace("flex: 1 1 224px", "flex: 1; min-height: 0", 1).replace('aria-label="Main"', f'aria-label="The sidebar with {n} icons"', 1)
        chosen = n == "Pencil"
        out.append(f'<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; border: 2px solid var(--{"acc" if chosen else "line"}); border-radius: 13px; overflow: hidden; background: var(--side)"><button aria-pressed="{"true" if chosen else "false"}" style="display: flex; align-items: center; gap: 11px; padding: 11px 15px; border: 0; border-bottom: 1px solid var(--line); background: var(--card); --ko: var(--card); text-align: left"><span style="flex: 1; line-height: 1.35"><strong style="font-size: 16px">{n}</strong><br><span style="font-size: 13px; {MUT}">{t}</span></span>{"<span style=\"display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: var(--acc)\">" + p.ic("check", 17) + "This one</span>" if chosen else ""}</button>{bar}</section>')
    rows = f'<div style="display: flex; align-items: center; gap: 14px; padding: 13px 0 16px"><strong>Height of a row</strong>{seg(p, "Roomy", "Roomy", "Compact")}<span style="{MUT}">Compact shows about a third more issues.</span></div>'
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
ROUND = "\n.nl{font-family:Nunito,sans-serif!important}"
def LookSeaGlass(): return bothsides("Sea Glass", "sea", "Yarn", ROUND)

# ------------------------------------------------ The same issues, seen in six ways
VIEWS = [("board", "board", "Board", "FlagsBoard"), ("list", "list", "List", "FlagsList"), ("calendar", "calendar", "Calendar", "PlanCalendar"), ("table", "table", "Table", "PlanTable"), ("timeline", "timeline", "Timeline", "PlanTimeline"), ("map", "map", "Map", "PlanMap")]
def views(p, on, small=False, extra="", display=""):
    """The bar over the issues. In the smallest window only the view that is on says its name. `extra`: what only this view has to set. `display`: what is open under Display."""
    def v(k, ic, l, to):
        here = k == on
        return f'<a href="{to}.dc.html" {"aria-current=\"page\"" if here else ""} aria-label="{l}" style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 {9 if small else 10}px; border-radius: 6px; {"background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); font-weight: 600" if here else MUT}">{p.ic(ic, 16)}{l if here or not small else ""}</a>'
    b = lambda ic, l: f'<button style="display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border: 0; border-radius: 7px; background: none; {MUT}; font-weight: 500">{p.ic(ic, 16)}{l}</button>'
    six = "".join(v(*x) for x in VIEWS)  # first, because an icon is listed where it first comes up
    sieve, shown = b("filter", "Filter"), b("display", "Display")
    if display: shown = f'<span style="position: relative; display: flex">{shown.replace("<button ", "<button aria-expanded=" + chr(34) + "true" + chr(34) + " ", 1).replace(f"background: none; {MUT}; font-weight: 500", "background: var(--sel); --ko: var(--sel); font-weight: 600", 1)}{display}</span>'
    return f'<div style="display: flex; align-items: center; gap: 8px; padding: 10px 18px"><div style="--ko: var(--well); display: flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--well)">{six}</div>{extra}<div style="margin-left: auto; display: flex; gap: 2px">{sieve}{shown}</div></div>'
def seen(p, on, inner, small=False, extra="", display=""):
    return sidebar(p, "board", small) + main(projhead(p, "issues", small) + views(p, on, small, extra, display) + inner)
def turner(p, t, name):
    """A heading with a step back and a step on, and the way to today."""
    turn = lambda l, way: f'<button aria-label="{l}" style="width: 28px; height: 28px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}"><span style="display: flex; transform: rotate({way}deg)">{p.ic("chevron", 16)}</span></button>'
    return f'{turn(f"The {name} before", 180)}{turn(f"The {name} after", 0)}<h2 aria-live="polite" style="margin: 0 12px 0 4px; font-size: 17px; font-weight: 700; white-space: nowrap">{t}</h2><button style="{SEC}; height: 28px">Today</button>'
# Issues that only these drawings have
TITLES = {13: ("todo", "low", "Name an agent’s branch after its issue"), 16: ("todo", "medium", "Show who read a decision"), 25: ("backlog", "low", "A sound when something is done"), 40: ("backlog", "medium", "Your look on the phone, too"), 41: ("backlog", "medium", "Quiet hours"), 42: ("review", "medium", "Two more themes"), **ISS}
KIND = lambda n: "stuck" if n == 21 else TITLES[n][0]
NAME = lambda n: TITLES[n][2]
HAS_ = {14: "Merino", 15: "Jacob", 28: "Madder", 34: "Niddy", 21: "Weld", 12: "Shetland"}

# ------------------------------------------------ Calendar
# day of December (32 is January 1): the issues that are due on it
DUES = {1: [22], 3: [24], 7: [32], 10: [30], 14: [29], 17: [20], 21: [3], 24: [21, 23], 28: [14, 15, 12], 29: [28, 6], 30: [34, 9, 33, 37], 31: [35], 35: [36], 36: [17], 38: [13]}
# week: (first column, how many, which project, what it says)
BANDS = {2: [(1, 6, 0, "Claims and status, from December 14")], 3: [(0, 7, 0, "")], 4: [(0, 7, 0, "Claims and status, until January 3")], 5: [(0, 1, 0, ""), (1, 6, 1, "Phone app, from January 4")]}
def monthgrid(p, dues=DUES, bands=BANDS, now=26, late_on=24, aim=33, opened=0, over=""):
    """December 2026. `now`: today. `aim`: the day that something is held over. `opened`: the day whose "more" was pressed, and `over` is what it opens."""
    def one(n, high):
        """`high`: there is room for a second line."""
        st = KIND(n)
        if high: return f'<a {issue_link(n)} style="display: flex; align-items: flex-start; gap: 5px; padding: 1px 3px 1px 5px; font-size: 13px; line-height: 1.18; {MUT if st == "done" else "font-weight: 500"}"><span style="display: flex; padding-top: 1px">{p.st(st, 14)}</span><span style="min-width: 0; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden">{NAME(n)}</span></a>'
        return f'<a {issue_link(n)} style="display: flex; align-items: center; gap: 5px; height: 21px; padding: 0 5px; border-radius: 5px; font-size: 13px; {MUT if st == "done" else "font-weight: 500"}">{p.st(st, 14)}<span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{NAME(n)}</span></a>'
    aimed = '<span aria-hidden="true" style="position: absolute; z-index: 1; inset: 2px 1px 2px calc(100% / 7 * 6 + 2px); border: 2.5px solid var(--acc); border-radius: 8px"></span>'  # the day where it would land
    weeks = []
    for w in range(6):
        cells = []
        for i in range(7):
            d = w * 7 + i - 1  # December 1 is a Tuesday, so the first Sunday is November 29
            real = 30 + d if d < 1 else d if d < 32 else d - 31
            far, today, here = d < 1 or d > 31, d == now, d == aim
            ns = dues.get(d, [])
            show, more = (ns, 0) if len(ns) < 4 else (ns[:2], len(ns) - 2)
            look = "background: var(--acc); color: var(--onacc); font-weight: 700" if today else MUT if far or d < now else "font-weight: 600"
            num = f'<span style="display: grid; place-items: center; min-width: 22px; height: 22px; padding: 0 4px; box-sizing: border-box; border-radius: 11px; {look}; font-size: 13px">{"Jan " if d == 32 else ""}{real}</span>'
            late = '<span style="font-size: 13px; font-weight: 600; color: var(--prog)">2 late</span>' if d == late_on else ""
            room = '<span style="flex: none; height: 20px"></span>' if w in bands else ""
            rest = f'<button {"aria-expanded=" + chr(34) + "true" + chr(34) + " " if d == opened else ""}style="align-self: flex-start; height: 20px; margin-left: 1px; padding: 0 5px; border: 0; border-radius: 5px; background: {"var(--sel)" if d == opened else "none"}; font-size: 13px; font-weight: 600; color: var(--{"ink" if d == opened else "acc"})">{more} more</button>' if more else ""
            drop = '<span style="margin: 2px 3px 0; padding: 4px 7px; border-radius: 6px; font-size: 13px; font-weight: 600; background: var(--soft)">Due January 2</span>' if here else ""
            ground = f"background: var(--{'well' if far else 'panel'})"
            cells.append(f'<div role="gridcell" aria-label="{"January" if d > 31 else "November" if d < 1 else "December"} {real}" style="min-width: 0; box-sizing: border-box; padding: 4px 4px 0; display: flex; flex-direction: column; gap: 1px; border-top: 1px solid var(--line){"; border-left: 1px solid var(--line)" if i else ""}; {ground}"><span style="flex: none; display: flex; align-items: center; justify-content: space-between; padding-right: 3px; height: 22px">{num}{late}</span>{room}{"".join(one(n, len(ns) < 3) for n in show)}{rest}{drop}</div>')
        bars = "".join(f'<span style="position: absolute; top: 28px; left: calc(100% / 7 * {a} + {0 if a == 0 else 4}px); width: calc(100% / 7 * {n} - {0 if a + n == 7 and a == 0 else 4}px); height: 18px; box-sizing: border-box; padding: 0 8px; display: flex; align-items: center; gap: 6px; border-radius: {"0" if a == 0 else "6px"} {"0 0" if a + n == 7 else "6px 6px"} {"0" if a == 0 else "6px"}; background: color-mix(in srgb, var({PROJ[c][1]}) 16%, var(--panel)); font-size: 13px; font-weight: 600; white-space: nowrap">{wave(PROJ[c][1], 14) + t if t else ""}</span>' for a, n, c, t in bands.get(w, []))
        weeks.append(f'<div role="row" style="position: relative; flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr))">{"".join(cells)}{bars}{aimed if w == 4 and aim else ""}</div>')
    names = "".join(f'<span role="columnheader" style="padding: 0 0 6px 8px; font-size: 13px; font-weight: 500; {MUT}">{d}</span>' for d in ("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"))
    side_by = "; position: relative" if over else ""
    return f'<div role="grid" aria-label="December 2026" style="flex: 1; min-width: 0; display: flex; flex-direction: column; border-right: 1px solid var(--line){side_by}"><div role="row" style="display: grid; grid-template-columns: repeat(7, minmax(0, 1fr))">{names}</div>{"".join(weeks)}{over}</div>'
def loose(p, n, note="", gone=False):
    """An issue as a small card: in the list at the side, and while it is held."""
    return f'<a {issue_link(n)} style="display: flex; align-items: flex-start; gap: 8px; padding: 9px 10px; border: 1px {"dashed" if gone else "solid"} var(--line); border-radius: 8px; background: var(--card); --ko: var(--card); line-height: 1.3{"; opacity: .4" if gone else ""}">{p.st(KIND(n), 16)}<span style="font-weight: 500">{NAME(n)}{note}</span></a>'
def dateless(p, late_=(21, 23), rows=(19, 16, 25), n=9, gone=19):
    """The list at the side: what is late, and what has no date. `gone`: the one that is held right now."""
    late = lambda n: loose(p, n, '<br><span style="font-size: 13px; font-weight: 600; color: var(--prog)">2 days late</span>')
    head = lambda t, n: f'<h3 style="margin: 0; display: flex; justify-content: space-between; font-size: 14px; font-weight: 700">{t}<span style="font-weight: 400; {MUT}">{n}</span></h3>'
    more = f'<button style="align-self: flex-start; padding: 2px 0; border: 0; background: none; font-weight: 600; color: var(--acc)">{n - len(rows)} more</button>' if n > len(rows) else ""
    return f'<aside aria-label="Late, and without a date" style="flex: none; width: 246px; box-sizing: border-box; padding: 2px 16px 0; display: flex; flex-direction: column; gap: 8px">{head("Late", len(late_))}{"".join(map(late, late_))}<div style="height: 8px"></div>{head("Without a date", n)}<span style="display: flex; align-items: center; gap: 8px; height: 32px; box-sizing: border-box; padding: 0 9px; border: 1px solid var(--line); border-radius: 7px; {MUT}">{p.ic("search", 15)}Find one</span>{"".join(loose(p, x, gone=x == gone) for x in rows)}{more}<p style="margin: 4px 0 0; font-size: 13px; line-height: 1.6; {MUT}">Drag one onto a day, or choose it, press {kbd("D")} and say when.</p></aside>'
def calendarbar(p, t, on):
    return f'<div style="display: flex; align-items: center; gap: 2px; padding: 2px 18px 12px 12px">{turner(p, t, on.lower())}<span style="margin-left: 14px">{seg(p, on, "Month", "Week")}</span></div>'
def PlanCalendar():
    p = Page()
    grid, side = monthgrid(p), dateless(p)
    held = f'<div style="position: absolute; z-index: 2; left: 1084px; top: 741px; width: 214px; border-radius: 8px; box-shadow: 0 12px 28px rgba(10, 14, 20, .26); transform: rotate(-2deg)">{loose(p, 19).replace("var(--line)", "var(--acc)", 1)}</div>'
    bar = calendarbar(p, "December 2026", "Month")
    return screen("Calendar", p, seen(p, "calendar", bar + f'<div style="flex: 1; min-height: 0; display: flex">{grid}{side}</div>') + held)

# ------------------------------------------------ Table, with fields of one's own
HELPS = {"A lot": "--done", "Some": "--rev", "A little": "--mut"}
# status: [(issue, due, how much it helps, hours saved, show me first)]
ROWS = [("progress", [(21, "Dec 24", "A lot", 12, True), (14, "Dec 28", "A lot", 6, False), (15, "Dec 28", "", 4, True), (34, "Dec 30", "Some", 3, False), (33, "Dec 30", "A little", 2, False)]),
        ("review", [(12, "Dec 28", "Some", 5, True), (28, "Dec 29", "A lot", 8, False), (9, "Dec 30", "A little", 3, True)]),
        ("todo", [(23, "Dec 24", "Some", 2, False), (37, "Dec 30", "A little", 4, False), (35, "Dec 31", "A lot", 2, True), (36, "Jan 4", "Some", 1, True), (17, "Jan 5", "A lot", 4, False), (13, "Jan 7", "A lot", 9, True), (19, "", "Some", 3, False)])]
def tablebody(p, small=False, editing=True, groups=ROWS, late="Dec 24", picked=(), over=None):
    """`picked`: the rows that are ticked. `over`: (issue, what is open under its cell "How much it helps")."""
    cols = "34px minmax(0, 1fr) 122px 76px 112px 66px 40px" if small else "38px 68px minmax(0, 1fr) 118px 112px 80px 166px 118px 128px 36px"
    def h(t, ic="", sort=False):
        arrow = f'<span aria-label="sorted" style="display: flex; transform: rotate(90deg); color: var(--ink)">{p.ic("chevron", 13)}</span>' if sort else ""
        return f'<button role="columnheader" style="display: flex; align-items: center; gap: 6px; height: 34px; padding: 0 10px; border: 0; background: none; text-align: left; font-size: 13px; font-weight: 600; white-space: nowrap; color: var(--{"ink" if sort else "mut"})">{p.ic(ic, 14, "color: var(--acc)") if ic else ""}{t}{arrow}</button>'
    add = f'<button aria-label="Add a field" style="display: grid; place-items: center; height: 34px; border: 0; background: none">{p.ic("plus", 16)}</button>'
    heads = ["<span></span>", h("Issue"), h("Who has it"), h("Due", sort=True), h("Helps", "tag"), h("Hours"), add] if small else ["<span></span>", h("ID"), h("Issue"), h("Status"), h("Who has it"), h("Due", sort=True), h("How much it helps", "tag"), h("Hours saved", "number"), h("Show me first", "todo"), add]
    head = f'<div role="row" style="display: grid; grid-template-columns: {cols}; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line)">{"".join(heads)}</div>'
    cell = lambda inner, extra="": f'<span role="gridcell" style="min-width: 0; display: flex; align-items: center; gap: 7px; padding: 0 10px; border-left: 1px solid var(--line); {extra}">{inner}</span>'
    out = []
    for st, rows in groups:
        sums = f"{sum(r[3] for r in rows)} hours saved"
        out.append(f'<h2 style="--ko: var(--well); margin: 0; display: flex; align-items: center; gap: 9px; height: {32 if small else 35}px; padding: 0 12px; background: var(--well); border-bottom: 1px solid var(--line); font-size: 14px; font-weight: 600"><span style="display: flex; transform: rotate(90deg); {MUT}">{p.ic("chevron", 13)}</span>{p.st(st)}{STAT[st][0]}<span style="font-weight: 400; {MUT}">{len(rows)}</span><span style="margin-left: auto; font-size: 13px; font-weight: 400; {MUT}">{sums}</span></h2>')
        for n, due, helps, hours, first in rows:
            asks = over and n == over[0]
            here = editing and n == 15 or asks
            name = HAS_.get(n)
            face = f"{p.av(name, 20)}{name}" if name else f'<span style="{MUT}">Nobody yet</span>'
            opts = "".join(menuline(dot(c), x, kbd(str(i + 1)), on=i == 0) for i, (x, c) in enumerate(HELPS.items()))
            menu = f'<span role="listbox" aria-label="How much it helps" style="{POP}; position: absolute; z-index: 3; top: calc(100% + 4px); left: -1px; width: 208px; display: block">{opts}<span style="display: block; margin: 5px 4px; border-top: 1px solid var(--line)"></span>{menuline(p.ic("plus", 16, MUT), "Another choice…")}</span>' if here and not asks else over[1] if asks else ""
            pill = f'<span style="{MUT}">Pick one</span>' if here and not asks else f'<span style="display: inline-flex; align-items: center; gap: 7px; white-space: nowrap">{dot(HELPS[helps])}{helps}</span>' if helps else ""
            cells = [f'<span style="display: grid; place-items: center">{tick(p, n in picked)}</span>',
                     "" if small else cell(f"NON-{n}", f"font-size: 13px; {MUT}; border-left: 0"),
                     cell(f'<span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500">{NAME(n)}</span>', "border-left: 0" if small else ""),
                     "" if small else cell(p.st(KIND(n), 16) + STAT[KIND(n)][0], "white-space: nowrap"),
                     cell(face, "white-space: nowrap"),
                     cell(due or f'<span style="{MUT}">None</span>', "white-space: nowrap" + ("; font-weight: 600; color: var(--prog)" if due == late else "")),
                     cell(pill + menu, "position: relative; outline: 2px solid var(--acc); outline-offset: -2px; background: var(--card)" if here else ""),
                     cell(str(hours), "justify-content: flex-end; font-variant-numeric: tabular-nums"),
                     "" if small else cell(tick(p, first), "justify-content: center")]
            out.append(f'<div role="row" style="position: relative; {"z-index: 2; " if here else ""}display: grid; grid-template-columns: {cols}; height: {34 if small else 37}px; border-bottom: 1px solid var(--line){"; background: var(--soft); --ko: var(--soft)" if n in picked else ""}">{"".join(cells)}</div>')
    return f'<div role="grid" aria-label="Issues" style="flex: 1; min-height: 0; overflow: hidden">{head}{"".join(out)}</div>'
def PlanTable(small=False):
    p = Page()
    foot = "" if small else f'<p style="margin: 0; display: flex; align-items: center; gap: 20px; padding: 10px 18px; border-top: 1px solid var(--line); font-size: 13px; {MUT}"><span>{kbd("Enter")}&ensp;saves and goes down</span><span>{kbd("Tab")}&ensp;saves and goes right</span><span>{kbd("Esc")}&ensp;leaves it as it was</span><span style="margin-left: auto">15 issues</span></p>'
    return screen("Table", p, seen(p, "table", tablebody(p, small) + foot, small), small)

def FieldNew():
    p = Page()
    kinds = [("text", "Text"), ("number", "Number"), ("calendar", "Date"), ("todo", "Yes or no"), ("tag", "One choice"), ("several", "Several choices"), ("link", "Link")]
    def k(ic, t):
        on = t == "One choice"
        return f'<button aria-pressed="{"true" if on else "false"}" style="display: flex; align-items: center; gap: 9px; height: 40px; padding: 0 12px; box-sizing: border-box; border-radius: 9px; font-weight: 600; white-space: nowrap; {"border: 2px solid var(--acc); background: var(--soft); --ko: var(--soft)" if on else "border: 1px solid var(--line); background: none"}">{p.ic(ic, 18, "color: var(--acc)" if on else MUT)}{t}</button>'
    lab = lambda t: f'<p style="margin: 18px 0 7px; font-weight: 600">{t}</p>'
    ch = "".join(f'<li style="display: flex; align-items: center; gap: 11px; height: 40px; padding: 0 12px{"; border-top: 1px solid var(--line)" if i else ""}">{GRIP}<button aria-label="Color of {t}" style="display: grid; place-items: center; width: 24px; height: 24px; padding: 0; border: 1px solid var(--line); border-radius: 7px; background: none">{dot(c)}</button><span style="flex: 1; font-weight: 500">{t}</span><button aria-label="Take {t} away" style="display: flex; padding: 4px; border: 0; background: none; {MUT}">{p.ic("close", 14)}</button></li>' for i, (t, c) in enumerate(HELPS.items()))
    ch += f'<li style="border-top: 1px solid var(--line); padding: 4px 6px"><button style="{QUIET}; gap: 8px">{p.ic("plus", 16)}Another choice</button></li>'
    top_ = f'<h2 style="margin: 0; font-size: 19px; font-weight: 700">A field of your own</h2><p style="margin: 3px 0 0; line-height: 1.45; {MUT}">Every issue of Nonlinear gets it. It shows on the issue, in filters and in the table.</p>'
    name = f'<div role="textbox" aria-label="Name" style="height: 38px; box-sizing: border-box; padding: 0 12px; border: 1px solid var(--acc); border-radius: 8px; line-height: 36px; font-size: 15px; font-weight: 600">How much it helps{CARET}</div>'
    may = f'<div style="margin: 16px 0 18px; display: flex; align-items: center; justify-content: space-between; gap: 20px"><span style="line-height: 1.45"><strong>Agents may fill this in</strong><br><span style="{MUT}">Never over something you picked yourself.</span></span>{switch(True, "On")}</div>'
    end = f'<div style="display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 14px 24px; border-top: 1px solid var(--line)"><button style="{SEC}">Cancel</button><button style="{PRIM}">Add the field</button></div>'
    d = f'<div style="padding: 22px 24px 4px">{top_}{lab("What is it called?")}{name}{lab("What goes in it?")}<div style="display: flex; flex-wrap: wrap; gap: 8px">{"".join(k(*x) for x in kinds)}</div>{lab("The choices, best first")}<ul style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 9px">{ch}</ul>{may}</div>{end}'
    return screen("A field of your own", p, seen(p, "table", tablebody(p, editing=False)) + veil(dialog("A field of your own", 600, d), 96))

# ------------------------------------------------ Timeline
PX, LEFT, NOW = 11, 334, 19  # pixels for a day, the width of the names, and today. Day 0 is December 7
# project, its color, from, to, how much is done, open or folded, what it says, [(issue, from or None, to)], how many without dates
# An issue can say more: "late" (how much), "soft" (nobody planned a beginning, so it is the day somebody began), or anything beside its bar.
LINES = [("Claims and status", "--prog", 7, 27, .62, True, "Until January 3", [(21, 9, 17, {"late": "2 days late"}), (14, 14, 21), (15, 16, 21), (28, 17, 22), (34, 18, 23), (35, 22, 24), (36, None, 28, {"says": "Due January 4, nobody has begun"})], 9),
         ("Phone app", "--rev", 28, 63, 0, True, "Until February 8", [(18, 28, 38), (40, 36, 50), (41, 48, 63)], 0),
         ("Look and feel", "--merg", 21, 49, .2, True, "Until January 25", [(26, 21, 33), (42, 14, 23)], 0),
         ("GitHub", "--done", -4, 14, 1, False, "Finished on December 21", [], 0), ("Rooms", "--ask", 44, 64, 0, False, "Until February 9", [], 0)]
MONTHS = [("December 2026", 0), ("January", 25), ("February", 56)]
MONDAYS = [(0, 7), (7, 14), (14, 21), (21, 28), (28, 4), (35, 11), (42, 18), (49, 25), (63, 8), (70, 15)]
def timegrid(p, lines=LINES, px=PX, left_=LEFT, now_=NOW, day=26, months_=MONTHS, days=MONDAYS, cuts=range(7, 81, 7), wide=None, shade=()):
    """`px`: pixels for a day. `now_`: today, counted from the first day, which is number `day` of its month. `cuts`: where a thin line stands. `wide`: how many days there is room for. What begins later is named at the edge. `shade`: days on a quiet ground."""
    LEFT, PX, NOW = left_, px, now_
    x = lambda d: LEFT + d * PX
    rows = []
    row_ = lambda name, bar, pad: f'<div role="row" style="position: relative; height: 37px; box-sizing: border-box; border-bottom: 1px solid color-mix(in srgb, var(--line) 60%, transparent)">{bar}<span style="position: absolute; z-index: 2; inset: 0 auto 0 0; width: {LEFT}px; box-sizing: border-box; padding: 0 12px 0 {pad}px; display: flex; align-items: center; gap: 9px; border-right: 1px solid var(--line); background: var(--panel)">{name}</span></div>'
    beside = lambda left, t, look=MUT: f'<span style="position: absolute; z-index: 1; left: {left}px; top: 4px; display: flex; align-items: center; gap: 6px; height: 28px; padding-right: 5px; background: var(--panel); font-size: 13px; white-space: nowrap; {look}">{t}</span>'
    for name, c, a, b, part, opened, words, issues, loose in lines:
        fold_ = f'<span style="display: flex; transform: rotate({90 if opened else 0}deg); {MUT}">{p.ic("chevron", 14)}</span>{wave(c, 18)}<strong>{name}</strong>' if wide else ""
        if wide and a >= wide:
            rows.append(row_(fold_, f'<span style="position: absolute; right: 14px; top: 4px; display: flex; align-items: center; gap: 6px; height: 28px; font-size: 13px; {MUT}">{words}{p.ic("chevron", 13)}</span>', 12)); continue
        left, long = x(max(a, 0)), (min(b, wide or b) - max(a, 0)) * PX
        ends = bool(wide) and b > wide  # it goes on beyond the edge
        bar = f'<span style="position: absolute; left: {left}px; top: 8px; width: {long}px; height: 22px; box-sizing: border-box; border: 1.5px solid var({c}); border-radius: {"0 7px 7px 0" if a < 0 else "7px 0 0 7px" if ends else "7px"}; overflow: hidden; background: color-mix(in srgb, var({c}) 12%, var(--panel))"><span style="position: absolute; inset: 0 auto 0 0; width: {100 * (part * (b - a) + min(a, 0)) / (long / PX):.0f}%; background: color-mix(in srgb, var({c}) 38%, var(--panel))"></span></span>'
        said = words + (f", {part * 100:.0f}% done" if 0 < part < 1 else "")
        if "<" in words: said = f"<span>{said}</span>"  # so that all of it is one line of words
        bar += f'<span style="position: absolute; z-index: 1; left: {left + 12}px; top: 8px; height: 22px; font-size: 13px; line-height: 22px; font-weight: 600; white-space: nowrap">{said}</span>' if ends else beside(left + long + 10, said)
        rows.append(row_(f'<span style="display: flex; transform: rotate({90 if opened else 0}deg); {MUT}">{p.ic("chevron", 14)}</span>{wave(c, 18)}<strong>{name}</strong>', bar, 12))
        for n, s, e, *more in issues if opened else []:
            more = more[0] if more else {}
            st, sc, face = KIND(n), STAT[KIND(n)][1], HAS_.get(n)
            if s is None:
                mark = f'<span style="position: absolute; left: {x(e) - 6}px; top: 13px; width: 11px; height: 11px; box-sizing: border-box; border: 2px solid var({sc}); border-radius: 2px; transform: rotate(45deg); background: var(--panel)"></span>' + beside(x(e) + 15, more["says"])
            else:
                mark = f'<span style="position: absolute; left: {x(s)}px; top: 11px; width: {(e - s) * PX}px; height: 15px; box-sizing: border-box; border-radius: 5px; border: 1px {"dashed" if more.get("soft") else "solid"} var({sc}); background: color-mix(in srgb, var({sc}) {12 if more.get("soft") else 30}%, var(--panel))"></span>'
                if "late" in more: mark += f'<span style="position: absolute; left: {x(e)}px; top: 18px; width: {(NOW - e) * PX}px; border-top: 2px dashed var(--prog)"></span>' + beside(x(NOW) + 10, more["late"], "font-weight: 600; color: var(--prog)")
                else: mark += beside(x(e) + 9, (p.av(face, 18) + face if face else "Nobody yet") + (f", {more['says']}" if "says" in more else ""))
            rows.append(row_(f'{p.st(st, 16)}<span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{NAME(n)}</span>', mark, 38))
        if loose and opened: rows.append(row_(f'<span style="display: flex; {MUT}">{p.ic("calendar", 16)}</span><button style="padding: 0; border: 0; background: none; font-weight: 500; {MUT}">{loose} without dates</button>', "", 38))
    weeks = "".join(f'<span style="position: absolute; left: {x(d) + 5}px; bottom: 5px; font-size: 13px; {MUT}">{t}</span>' for d, t in days)
    months = "".join(f'<span style="position: absolute; left: {x(d) + 5}px; top: 6px; font-size: 14px; font-weight: 700">{t}</span>' for t, d in months_)
    head = f'<div style="position: relative; height: 52px; box-sizing: border-box; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line)">{months}{weeks}<span style="position: absolute; left: {x(NOW)}px; bottom: 4px; transform: translateX(-50%); padding: 0 8px; border-radius: 10px; background: var(--acc); color: var(--onacc); font-size: 13px; font-weight: 700; line-height: 20px">{day}</span></div>'
    rules = "".join(f'<span style="position: absolute; top: 0; bottom: 0; left: {x(d)}px; border-left: 1px solid color-mix(in srgb, var(--line) 60%, transparent)"></span>' for d in cuts)
    rules = "".join(f'<span style="position: absolute; top: 0; bottom: 0; left: {x(d)}px; width: {PX}px; background: var(--well)"></span>' for d in shade) + rules
    now = f'<span style="position: absolute; top: 0; bottom: 0; left: {x(NOW) - 1}px; border-left: 2px solid var(--acc)"></span>'
    return f'<div role="grid" aria-label="Timeline" style="flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden">{head}<div style="position: relative; flex: 1; min-height: 0; overflow: hidden">{rules}{now}<div style="position: relative">{"".join(rows)}</div></div></div>'
def timebar(p, t, on, hint="Drag a bar to move it, or its end to give it more time."):
    said = f'<span style="margin-left: auto; font-size: 13px; {MUT}">{hint}</span>' if hint else ""
    return f'<div style="display: flex; align-items: center; gap: 2px; padding: 2px 18px 12px 12px">{turner(p, t, on.lower())}<span style="margin-left: 14px">{seg(p, on, "Week", "Month", "Quarter")}</span>{said}</div>'
def allhead(p, sub="5 projects"):
    return f'<header style="display: flex; align-items: center; gap: 14px; min-height: 57px; box-sizing: border-box; padding: 12px 18px; border-bottom: 1px solid var(--line)"><h1 style="margin: 0; font-size: 17px; font-weight: 700">All issues</h1><span style="{MUT}">{sub}</span><button style="{PRIM}; margin-left: auto">{p.ic("plus", 16)}New issue</button></header>'
def PlanTimeline(**how):
    """`how`: another look for the whole window, as screen() takes it."""
    p = Page()
    grid, bar, top_ = timegrid(p), timebar(p, "December to February", "Month"), allhead(p)
    return screen("Timeline", p, sidebar(p, "list") + main(top_ + views(p, "timeline") + bar + grid), **how)

# ------------------------------------------------ Map of what waits for what
BW, BH = 190, 86
# issue: (left, top, kind). "chain" is on the longest chain, "else" is outside this view, "" is any other
SPOTS = {21: (28, 216, "chain"), 33: (264, 128, "chain"), 34: (500, 216, "chain"), 35: (736, 128, "chain"), 36: (972, 216, "chain"), 19: (264, 330, ""), "WEB-12": (500, 26, "else"),
         14: (28, 462, ""), 17: (264, 462, ""), 25: (500, 520, ""), 15: (28, 580, ""), 12: (736, 462, ""), 23: (972, 462, "")}
TIES = [(21, 33), (33, 34), (34, 35), (35, 36), (21, 19), (14, 17), (17, 25), (15, 25), (12, 23), ("WEB-12", 35)]
CHAIN = (21, 33, 34, 35, 36)
def mapnote(p, head, t, more="", wide=330):
    return f'<div style="{POP}; position: absolute; left: 28px; top: 22px; width: {wide}px; padding: 11px 14px 12px; box-shadow: 0 4px 14px rgba(10, 14, 20, .1)"><p style="margin: 0; display: flex; align-items: center; gap: 9px; font-size: 15px; font-weight: 700"><span style="width: 24px; height: 4px; border-radius: 2px; background: var(--acc)"></span>{head}</p><p style="margin: 4px 0 0; line-height: 1.45; {MUT}">{t}</p>{more}</div>'
FIRSTNOTE = ("Longest chain, 5 steps", "It begins with NON-21, and that one is stuck. Once it moves, 5 other issues can follow.")
ALONE = "8 more issues wait for nothing, and nothing waits for them. Draw a line from one issue to another, and it waits."
def mapbody(p, spots=SPOTS, ties_=TIES, chain=CHAIN, note=None, foot=ALONE, box_=(BW, BH), face_=None, over=""):
    """`spots`: (left, top, kind), or for an issue that these drawings don't have, also (mark, name, what stands under it). `face_`: draws one box in another way, or gives nothing. `over`: what else lies on it."""
    SPOTS, TIES, (BW, BH) = spots, ties_, box_
    def tie(a, b):
        (ax, ay, ak, *_), (bx, by, bk, *_) = SPOTS[a], SPOTS[b]
        x1, y1, x2, y2 = ax + BW, ay + BH / 2, bx - 10, by + BH / 2
        if b == 25: y2 += 14 if a == 15 else -14
        if (a, b) == ("WEB-12", 35): y2 -= 22
        m = (x1 + x2) / 2
        c, w, more = ("var(--acc)", 3.5, "") if ak == bk == "chain" else ("var(--mut)", 1.6, 'stroke-dasharray="5 5"' if ak == "else" else "")
        return f'<path d="M{x1} {y1}C{m} {y1} {m} {y2} {x2} {y2}" fill="none" style="stroke: {c}" stroke-width="{w}" {more}></path><path d="M{x2 - 1} {y2 - 6}l10 6-10 6z" style="fill: {c}"></path>'
    ties = f'<svg width="1194" height="740" viewBox="0 0 1194 740" aria-hidden="true" style="position: absolute; left: 0; top: 0">{"".join(tie(*t) for t in reversed(TIES))}</svg>'
    def box(n):
        x, y, k, *_ = SPOTS[n]
        if face_ and face_(n): return face_(n)
        place = f"position: absolute; left: {x}px; top: {y}px; width: {BW}px; height: {BH}px; box-sizing: border-box; padding: 10px 12px; border-radius: 10px; display: flex; flex-direction: column; gap: 5px"
        if k == "else": return f'<a style="{place}; border: 1.5px dashed var(--mut); background: var(--panel); --ko: var(--panel); {MUT}"><span style="display: flex; align-items: center; gap: 6px; font-size: 13px">{p.st("progress", 15)}WEB-12</span><span style="font-weight: 600; line-height: 1.25">Read the export file</span><span style="font-size: 13px; line-height: 1.2">Not in this view</span></a>'
        face = HAS_.get(n)
        return f'<a {issue_link(n)} style="{place}; --ko: var(--card); border: {"2px solid var(--acc)" if k else "1px solid var(--line)"}; background: var(--card)"><span style="display: flex; align-items: center; gap: 6px; height: 20px; font-size: 13px; {MUT}">{p.st(KIND(n), 15)}NON-{n}<span style="margin-left: auto; display: flex">{p.av(face, 20) if face else ""}</span></span><span style="font-weight: 600; line-height: 1.25">{NAME(n)}</span></a>'
    steps = "".join(f'<span aria-label="Step {i + 1}" style="position: absolute; left: {SPOTS[n][0] + BW / 2 - 11}px; top: {SPOTS[n][1] - 11}px; width: 22px; border-radius: 11px; background: var(--acc); color: var(--onacc); font-size: 13px; font-weight: 700; line-height: 22px; text-align: center">{i + 1}</span>' for i, n in enumerate(chain))
    note = note or mapnote(p, *FIRSTNOTE)
    zoom = "".join(f'<button aria-label="{l}" style="width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 6px; background: none; font-size: 18px; font-weight: 600">{t}</button>' for l, t in (("Closer", "+"), ("Further away", "−")))
    zoom = f'<div style="{POP}; position: absolute; right: 18px; bottom: 38px; padding: 3px; box-shadow: none">{zoom}</div>'
    foot = f'<p style="position: absolute; left: 28px; right: 18px; bottom: 11px; margin: 0; display: flex; justify-content: space-between; font-size: 13px; {MUT}"><span>{foot}</span><span>React Flow</span></p>'
    dots = "background-image: radial-gradient(color-mix(in srgb, var(--mut) 30%, transparent) 1px, transparent 1.2px); background-size: 22px 22px"
    return f'<div role="group" aria-label="Map: what waits for what" style="position: relative; flex: 1; min-height: 0; overflow: hidden; border-top: 1px solid var(--line); background-color: var(--well); {dots}">{ties}{"".join(box(n) for n in SPOTS)}{steps}{note}{zoom}{foot}{over}</div>'
def PlanMap():
    p = Page()
    extra = f'<span style="margin-left: 10px; display: inline-flex; align-items: center; gap: 9px; {MUT}">Longest by {seg(p, "Steps", "Steps", "Planned days")}</span>'
    return screen("Map: what waits for what", p, seen(p, "map", mapbody(p), extra=extra))

# ------------------------------------------------ A saved view, favorites with folders, tabs
def withfavorites(p, active="", on=""):
    """The sidebar with favorites. Who is on shift stands in one line, so that there is room."""
    h = sidebar(p, active).replace("flex: 1 1 236px", "flex: 0 0 236px; min-width: 0", 1)
    here = "background: var(--sel); --ko: var(--sel); font-weight: 600"
    line_ = lambda lead, t, deep, look="", right="": f'<a style="display: flex; align-items: center; gap: 10px; height: 30px; padding: 0 10px 0 {10 + deep}px; border-radius: 7px; white-space: nowrap; {look}">{lead}<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis">{t}</span>{right}</a>'
    fold = lambda way: f'<span style="display: flex; transform: rotate({way}deg); {MUT}">{p.ic("chevron", 13)}</span>'
    folder = lambda t, way, n="": line_(p.ic("folder"), t, 0, "font-weight: 500", (f'<span style="font-size: 13px; {MUT}">{n}</span>' if n else "") + fold(way))
    favs = f'<div style="display: flex; flex-direction: column; gap: 1px"><p style="margin: 0; padding: 0 4px 4px 10px; display: flex; align-items: center; justify-content: space-between; font-size: 13px; font-weight: 500; {MUT}">Favorites<button aria-label="New folder" style="display: grid; place-items: center; width: 24px; height: 22px; padding: 0; border: 0; border-radius: 6px; background: none">{p.ic("plus", 15)}</button></p>{folder("Every morning", 90)}{line_(p.ic("sun", 17, "color: var(--prog)"), "Needs me today", 18, here if on == "view" else "", f"<span style=\"font-size: 13px; {MUT}\">6</span>")}{line_(p.st("stuck", 17), NAME(21), 18)}{line_(p.ic("docs", 17, "color: var(--rev)"), "How claims work", 18)}{folder("Ideas for later", 0, "4")}</div>\n'
    a = h.index('<div style="display: flex; flex-direction: column; gap: 2px"><p style="margin: 0; padding: 0 10px 6px; font-size: 13px; font-weight: 500; color: var(--mut)">Projects')
    h = h[:a] + favs + h[a:]
    b = h.index('<div style="display: flex; flex-direction: column; gap: 2px"><p style="margin: 0; padding: 0 10px 6px; font-size: 13px; font-weight: 500; color: var(--mut)">On shift now'); e = h.index('<div style="margin-top: auto')
    crew = "".join(p.av(n, 22) for n in ("Merino", "Shetland", "Jacob", "Weld"))
    return h[:b] + f'<div style="display: flex; align-items: center; gap: 5px; padding: 0 10px; font-size: 13px; font-weight: 500; {MUT}"><span style="flex: 1">On shift now</span>{crew}</div>\n' + h[e:]
def rule_(p, ic, kind, does, what):
    """One filter that is on."""
    return f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 30px; box-sizing: border-box; padding: 0 8px 0 10px; border: 1px solid var(--line); border-radius: 7px; font-size: 13px; white-space: nowrap">{ic}<span><span style="{MUT}">{kind} {does}</span> <strong style="font-weight: 600">{what}</strong></span><span style="display: flex; {MUT}">{p.ic("close", 12)}</span></span>'
MORNING = (21, 15, 9, 6, 17, 23)
def viewpage(p, changed):
    """The page of a saved view."""
    star = f'<button aria-pressed="true" aria-label="One of your favorites" style="width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; color: var(--prog)"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><use href="#s-star"></use></svg></button>'
    p.ic("star")
    head = f'<header style="display: flex; align-items: center; gap: 9px; min-height: 57px; box-sizing: border-box; padding: 12px 18px; border-bottom: 1px solid var(--line)"><span style="display: grid; place-items: center; width: 30px; height: 30px; border-radius: 8px; background: color-mix(in srgb, var(--prog) 16%, var(--panel)); color: var(--prog)">{p.ic("sun", 19)}</span><h1 style="margin: 0; font-size: 17px; font-weight: 700">Needs me today</h1>{star}<button style="{PRIM}; margin-left: auto">{p.ic("plus", 16)}New issue</button></header>'
    rules = f'<div style="display: flex; align-items: center; gap: 8px; padding: 0 18px 12px">{rule_(p, p.ic("flag", 15), "Flag", "is", "one of 5")}{rule_(p, p.ic("calendar", 15), "Due", "is", "this week, or none") if changed else ""}<span style="margin-left: auto; font-size: 13px; {MUT}">6 issues in 1 project</span></div>'
    note = f'<div role="status" style="margin: 0 18px 12px; display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 7px 0 14px; border-radius: 9px; background: var(--soft); --ko: var(--soft)"><span style="flex: 1"><strong>You changed this view.</strong> It stays as it was until you save it.</span><button style="{QUIET}">Back to how it was</button><button style="{SEC}; height: 30px">Save as a new one…</button><button style="{PRIM}; height: 30px">Save</button></div>' if changed else ""
    return head + views(p, "list") + rules + note + listbody(p, only=MORNING, every=True)
def SavedView():
    p = Page()
    return screen("A saved view, and favorites in folders", p, withfavorites(p, on="view") + main(viewpage(p, True)))
def ViewNew():
    p = Page()
    lab = lambda t: f'<p style="margin: 18px 0 8px; font-weight: 600">{t}</p>'
    pics = "".join(f'<button aria-label="{ic}" aria-pressed="{"true" if ic == "sun" else "false"}" style="display: grid; place-items: center; width: 38px; height: 38px; box-sizing: border-box; padding: 0; border-radius: 9px; {"border: 2px solid var(--acc); background: var(--soft); --ko: var(--soft); color: var(--prog)" if ic == "sun" else "border: 1px solid var(--line); background: none"}">{p.ic(ic, 20)}</button>' for ic in ("sun", "moon", "star", "flag", "seal", "waiting", "brush", "home", "brain", "tag", "cloud"))
    cols = "".join(f'<button aria-label="{n}" aria-pressed="{"true" if c == "--prog" else "false"}" style="width: 28px; height: 28px; padding: 0; border: 0; border-radius: 14px; background: var({c}){"; box-shadow: 0 0 0 2px var(--card), 0 0 0 4px var(--acc)" if c == "--prog" else ""}"></button>' for n, c in (("Gold", "--prog"), ("Blue", "--rev"), ("Violet", "--merg"), ("Green", "--done"), ("Red", "--stuck"), ("Dark blue", "--ask"), ("Gray", "--mut")))
    keeps = "".join(f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 13px; {MUT}">{p.ic(ic, 15)}{t}</span>' for ic, t in (("list", "Shown as a list"), ("filter", "1 filter"), ("display", "Grouped by status")))
    d = f'<div style="padding: 22px 24px 20px"><h2 style="margin: 0; font-size: 19px; font-weight: 700">Save this view</h2><p style="margin: 4px 0 0; display: flex; gap: 16px">{keeps}</p>{lab("What is it called?")}<div role="textbox" aria-label="Name" style="display: flex; align-items: center; gap: 10px; height: 42px; box-sizing: border-box; padding: 0 12px; border: 1px solid var(--acc); border-radius: 8px; font-size: 16px; font-weight: 600"><span style="display: flex; color: var(--prog)">{p.ic("sun", 20)}</span><span>Needs me today{CARET}</span></div>{lab("Its picture and its color")}<div style="display: flex; gap: 7px">{pics}</div><div style="display: flex; gap: 13px; margin-top: 14px">{cols}</div><div style="margin-top: 20px; display: flex; align-items: center; justify-content: space-between"><span style="font-weight: 600">Put it in your favorites</span><button style="{SEC}">{p.ic("folder", 17)}Every morning{DOWN(p, 14)}</button></div><p style="margin: 16px 0 0; line-height: 1.45; {MUT}">Your agents can open it by its name. Tell one: “Start with <strong>Needs me today</strong>.”</p></div><div style="display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 14px 24px; border-top: 1px solid var(--line)"><button style="{SEC}">Cancel</button><button style="{PRIM}">Save the view</button></div>'
    head = f'<header style="display: flex; align-items: center; min-height: 57px; box-sizing: border-box; padding: 12px 18px; border-bottom: 1px solid var(--line)"><h1 style="margin: 0; font-size: 17px; font-weight: 700">All issues</h1><button style="{PRIM}; margin-left: auto">{p.ic("plus", 16)}New issue</button></header>'
    rules = f'<div style="display: flex; align-items: center; gap: 8px; padding: 0 18px 12px">{rule_(p, p.ic("flag", 15), "Flag", "is", "one of 5")}<button style="{QUIET}; height: 30px; gap: 6px; color: var(--acc); font-weight: 600">{p.ic("star", 16)}Save as a view</button></div>'
    return screen("Saving a view", p, sidebar(p, "list") + main(head + views(p, "list") + rules + listbody(p, only=MORNING, every=True)) + veil(dialog("Save this view", 560, d), 150))

def tabrow(p, tabs_, menu=""):
    """The row of open pages, two of them pinned. `tabs_`: (mark, name, where one is, being asked about)."""
    way = lambda l, w, off=False: f'<button aria-label="{l}" style="width: 28px; height: 30px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 7px; background: none; {MUT}{"; opacity: .4" if off else ""}"><span style="display: flex; transform: rotate({w}deg)">{p.ic("chevron", 17)}</span></button>'
    pinned = lambda ic, l, n="": f'<a role="tab" aria-label="{l}, pinned" style="flex: none; position: relative; display: flex; align-items: center; gap: 5px; height: 32px; padding: 0 10px; border-radius: 8px">{p.ic(ic, 18)}{f"<span style=\"min-width: 18px; box-sizing: border-box; padding: 0 5px; border-radius: 9px; background: var(--acc); color: var(--onacc); font-size: 13px; font-weight: 700; line-height: 18px; text-align: center\">{n}</span>" if n else ""}</a>'
    def tab(lead, t, on=False, asked=False):
        look = "background: var(--panel); --ko: var(--panel); box-shadow: 0 0 0 1px var(--line); font-weight: 600" if on else "background: var(--sel); --ko: var(--sel)" if asked else ""
        return f'<a role="tab" aria-selected="{"true" if on else "false"}" style="flex: 0 1 226px; min-width: 0; display: flex; align-items: center; gap: 8px; height: 32px; box-sizing: border-box; padding: 0 6px 0 11px; border-radius: 8px; {look}">{lead}<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{t}</span><span aria-label="Close" style="display: grid; place-items: center; width: 22px; height: 22px; {MUT}{"" if on or asked else "; opacity: 0"}">{p.ic("close", 13)}</span></a>'
    return f'<div role="tablist" aria-label="Open pages" style="--ko: var(--side); position: relative; flex: none; display: flex; align-items: center; gap: 4px; height: 46px; padding: 4px 8px 0 0">{way("Back", 180)}{way("Forward", 0, True)}<span style="width: 4px"></span>{pinned("waiting", "Waiting on you", "4")}{pinned("calendar", "Calendar")}<span style="flex: none; width: 1px; height: 20px; margin: 0 5px; background: var(--line)"></span>{"".join(tab(*t) for t in tabs_)}<button aria-label="New tab" style="flex: none; width: 32px; height: 32px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 8px; background: none; {MUT}">{p.ic("plus", 18)}</button>{menu}</div>'
def Tabs():
    p = Page()
    m = lambda ic, t, keys=(), on=False: menuline(p.ic(ic, 17), t, kbd(*keys) if keys else "", on=on)
    line_ = '<div style="margin: 5px 4px; border-top: 1px solid var(--line)"></div>'
    menu = f'<div role="menu" aria-label="NON-21" style="{POP}; position: absolute; z-index: 3; left: 424px; top: 46px; width: 316px">{m("pin", "Pin it at the left", on=True)}{m("link", "Copy its link")}{m("mac", "Open it in a window of its own")}{line_}{m("close", "Close it", ("⌘", "W"))}{m("several", "Close the others")}{line_}{m("undo", "Bring back the last one", ("⇧", "⌘", "T"))}</div>'
    for ic in ("chevron", "waiting", "calendar"): p.ic(ic)  # an icon is listed where it first comes up, and these come before the tabs
    mark = lambda ic, c: f'<span style="display: flex; color: var({c})">{p.ic(ic, 17)}</span>'
    row_ = tabrow(p, [(wave("--prog", 18), "Claims and status", True), (p.st("stuck", 17), "NON-21 " + NAME(21), False, True), (mark("docs", "--rev"), "How claims work"), (mark("sun", "--prog"), "Needs me today")], menu)
    panel = main(projhead(p, "issues") + views(p, "board") + boardbody(p)).replace("margin: 8px 8px 8px 0", "margin: 0 8px 8px 0", 1)
    return screen("Tabs, two of them pinned", p, withfavorites(p, "board") + f'<div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column">{row_}{panel}</div>')

# ------------------------------------------------ On the Mac: the menu bar's list, and a new issue from any app
def MenuBarWaiting():
    p = Page()
    def item(t, ic="", right="", on=False, off=False):
        lead = p.ic(ic, 16, "" if on else MUT) if ic else ""
        return f'<span role="menuitem" style="display: flex; align-items: center; gap: 9px; height: 27px; padding: 0 10px; border-radius: 6px; font-size: 14px; white-space: nowrap; {"background: var(--acc); color: var(--onacc); --ko: var(--acc)" if on else ""}">{lead}<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis">{t}</span><span style="{"" if on else MUT}">{right}</span></span>'
    label = lambda t: f'<span style="display: block; padding: 5px 10px 3px; font-size: 13px; font-weight: 600; {MUT}">{t}</span>'
    line_ = '<span style="display: block; margin: 6px 10px; border-top: 1px solid var(--line)"></span>'
    menu = f'<span role="menu" aria-label="Nonlinear" style="--ko: var(--card); position: absolute; z-index: 3; top: 30px; right: -40px; width: 412px; box-sizing: border-box; padding: 6px; border: 1px solid var(--line); border-radius: 11px; background: var(--card); color: var(--ink); box-shadow: 0 14px 40px rgba(10, 14, 20, .28); font-weight: 400">{label("7 agents are working")}{line_}{label("Waiting on you")}{item("NON-21: Keep trying, or hand it over?", "waiting", on=True)}{item("NON-15: Keep closed issues for a day, or a week?", "waiting")}{item("NON-9: Which of these three pencils is right?", "waiting")}{item("NON-6: Look at it, and say whether it is done", "seal")}{line_}{label("New in your inbox")}{item("NON-34: Niddy has been quiet for 2 hours", "quiet")}{item("NON-20: Finished, and it needs a check", "inbox")}{item("NON-12: Pull request 31 is open", "pr")}{item("NON-14: Merino wrote a comment", "comment")}{item("NON-3: Bobbin is checking it", "seal")}{item("And 7 more…", "more")}{line_}{item("New issue", "write", "⇧⌥⌘N")}{item("Open Nonlinear", "home")}{line_}{item("Quit Nonlinear", right="⌘Q")}</span>'
    menubar, app, dock, _ = desktop(p, menu)
    return wrap("The menu bar’s list", app + dock + menubar, p, 960, 640, WINDOW + "; background: var(--sel)", extra_css=CSS)
def found(p, n, on=False):
    """An issue in the small window. `on`: the one that the arrow keys are at."""
    has = HAS_.get(n)
    look = "; background: var(--sel); --ko: var(--sel)" if on else ""
    return f'<a style="display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 10px; border-radius: 7px{look}">{p.st(KIND(n), 17)}<span style="font-size: 13px; {MUT}">NON-{n}</span><span style="flex: 1; min-width: 0; font-weight: 500">{NAME(n)}</span>{p.av(has, 20) if has else ""}</a>'
def presses(*some, last=()):
    """What the keys do, in one line. `last`: the one at the right edge."""
    key = lambda k, t: f'<span style="display: inline-flex; align-items: center; gap: 7px">{kbd(*k)}{t}</span>'
    end = f'<span style="margin-left: auto">{key(*last)}</span>' if last else ""
    return f'<p style="margin: 0; display: flex; align-items: center; gap: 20px; padding: 11px 20px 12px; border-top: 1px solid var(--line); font-size: 13px; {MUT}">{"".join(key(*x) for x in some)}{end}</p>'
def quickprops(p):
    return f'<div style="display: flex; gap: 7px; padding: 0 20px 16px 67px">{pick(wave("--prog", 16), "Claims and status")}{pick(p.pri("medium", 15), "Medium")}{pick(p.ic("nobody", 15), "Nobody yet", False)}{pick(p.ic("tag", 15), "Label", False)}</div>'
def these(rows): return f'<div style="padding: 11px 10px 10px; border-top: 1px solid var(--line)"><p style="margin: 0 0 4px; padding: 0 10px; font-size: 13px; font-weight: 600; {MUT}">Is it one of these?</p>{rows}</div>'
def quickwindow(face, words, *parts, place="position: absolute; z-index: 2; left: 50%; top: 112px; transform: translateX(-50%); width: 640px"):
    return f'<section role="dialog" aria-label="New issue" style="--ko: var(--card); {place}; box-sizing: border-box; border: 1px solid var(--line); border-radius: 16px; background: var(--card); box-shadow: 0 24px 64px rgba(10, 14, 20, .3)"><div style="display: flex; align-items: center; gap: 13px; padding: 18px 18px 12px 20px">{face(34)}<span role="textbox" aria-label="What is it about?" style="flex: 1; font-size: 20px; font-weight: 600; line-height: 1.3">{words}</span></div>{"".join(parts)}</section>'
def QuickAdd():
    p = Page()
    menubar, app, dock, face = desktop(p)
    win = quickwindow(face, f"A card jumps when I drag it fast{CARET}", quickprops(p), these(found(p, 12) + found(p, 37)), presses((["Enter"], "Add it"), (["⌘", "Enter"], "Add and open it"), (["↓"], "Open one of these"), last=(["Esc"], "Keep it for later")))
    return wrap("A new issue, from any app", app + dock + menubar + win, p, 960, 640, WINDOW + "; background: var(--sel)", extra_css=CSS)


# name: (title on the canvas, how it is drawn, small)
Y = [
 [("LookColors", "Appearance: a theme, and your own colors", LookColors, False), ("LookFaint", "Appearance: three colors can’t be read well", lambda: LookColors("faint"), False), ("LookFixed", "Appearance: after “Fix it for me”", lambda: LookColors("fixed"), False)],
 [("LookFonts", "Appearance: a font for each part, and one of your own", LookFonts, False), ("LookIcons", "Appearance: three icon sets on the real sidebar", LookIcons, False)],
 [("LookMarigold", "A theme that is quite different: Marigold, light and dark", LookMarigold, False), ("LookSeaGlass", "Another one: Sea Glass, light and dark", LookSeaGlass, False)],
 [("PlanCalendar", "Calendar: what is due, and dragging an issue onto a day", PlanCalendar, False), ("PlanCalendarDark", "Calendar, dark", dark("PlanCalendar", "Calendar, dark"), False)],
 [("PlanTable", "Table: a cell being changed, with fields of your own", PlanTable, False), ("FieldNew", "Making a field of your own", FieldNew, False), ("PlanTableSmall", "Table, smallest window", lambda: PlanTable(True), True)],
 [("PlanTimeline", "Timeline: projects, with their issues inside", PlanTimeline, False), ("PlanTimelineSea", "Timeline in Sea Glass, dark", lambda: PlanTimeline(look="sea-d", icons="Yarn", fonts=True, extra=ROUND), False)],
 [("PlanMap", "Map: what waits for what, with the longest chain", PlanMap, False), ("PlanMapDark", "Map, dark", dark("PlanMap", "Map, dark"), False)],
 [("SavedView", "A saved view that was changed, and favorites in folders", SavedView, False), ("ViewNew", "Saving a view, with a picture and a color", ViewNew, False), ("Tabs", "Tabs, two of them pinned", Tabs, False)],
 [("MenuBarWaiting", "The menu bar’s list of what is waiting", MenuBarWaiting, True), ("QuickAdd", "A new issue, from any app on the Mac", QuickAdd, True)],
]

# ------------------------------------------------ The rest of Appearance (set views). Not approved yet
# Settings have their list at the left now, so these stand in that frame. The three pages, their names and their parts are the approved ones.
def lookframe(p, on, look, inner, small=False, menu="", over=""):
    """`menu`: the list of looks, open under its button. `over`: what else lies over the page."""
    import settings_list as sl  # it reads this file first, so it can't be read at the top
    tab = lambda k, ic, t, to: f'<a href="{to}.dc.html" {"aria-current=" + chr(34) + "page" + chr(34) if k == on else ""} style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 {10 if small else 13}px; border-radius: 7px; white-space: nowrap; {"background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); font-weight: 600" if k == on else MUT}">{p.ic(ic, 17)}{t}</a>'
    look_ = f'<span style="position: relative"><button aria-haspopup="dialog" aria-expanded="{"true" if menu else "false"}" style="{SEC}{"; background: var(--sel); --ko: var(--sel)" if menu else ""}">{look}{DOWN(p, 14)}</button>{menu}</span>'
    right = look_ if small else f'<span style="{MUT}">Your look</span>{look_}<button style="{SEC}">{p.ic("plus", 16)}Save this look…</button>'
    pad = "12px 18px 0" if small else "14px 26px 0"
    bar = f'<div style="display: flex; align-items: center; gap: 12px; padding: {pad}"><div style="--ko: var(--well); display: flex; gap: 2px; margin-right: auto; padding: 2px; border-radius: 9px; background: var(--well)">{tab("colors", "brush", "Theme and colors", "LookColors")}{tab("fonts", "text", "Fonts", "LookFonts")}{tab("icons", "star", "Icons and rows", "LookIcons")}</div>{right}</div>'
    return sl.settings_frame(p, "prefs", "appearance", "Appearance", bar + inner, right=saved(p), small=small, show_thumb=(4, 240) if small else None) + over
def section_(t, note, right="", inner=""):
    return f'<section><div style="display: flex; align-items: center; justify-content: space-between; min-height: 30px"><h2 style="margin: 0; font-size: 16px; font-weight: 700">{t}</h2>{right}</div><p style="margin: 1px 0 10px; {MUT}">{note}</p>{inner}</section>'
def owncolors(p, k, small=False, side="light"):
    """The nine colors of one side of Rainy Sunday."""
    pal = dict(zip(KEYS, MORE[k].split()))
    back = f'<button style="{QUIET}; height: 40px">{p.ic("undo", 16, "margin-right: 7px")}Back to the theme</button>'
    grid = f'<div style="flex: 1; min-width: 0; display: grid; grid-template-columns: repeat({4 if small else 2}, 1fr); align-content: start; gap: 8px">{"".join(well(x, t, pal[x]) for x, t in WELLS)}{back}</div>'
    least = min(contrast(pal["acc"], pal[g]) for g in ("side", "panel", "card", "well"))
    return grid, pal, least
FINE = lambda p: f'<p role="status" style="margin: 14px 0 0; display: flex; align-items: center; gap: 9px; font-weight: 600; color: var(--done)">{p.st("done", 18)}Everything is easy to read, on every ground.</p>'
STARS = "Every theme has a light and a dark side. A star means that you made it."
def LookDarkSide():
    """The window is light, and somebody changes the dark side. The small piece of the app at the right shows it."""
    p = Page(); p.st("done"); p.st("stuck")
    grid, pal, least = owncolors(p, "own-d")
    pick_ = picker(pal["acc"], "#4300FF", 37, 6, 71, f"Easy to read: {least:.1f} to 1", True)
    mine = section_("Your own colors", "You change the dark side of Rainy Sunday. Your window stays light.", seg(p, "Dark side", "Light side", "Dark side"), f'<div style="display: flex; gap: 12px">{grid}{pick_}</div>{FINE(p)}')
    theme_ = section_("Theme", STARS, seg(p, "Light", "Light", "Dark", "Match this Mac"), tiles_(p, [LOOKS[1][:2]]))
    show = preview(p).replace('aria-label="How it looks" style="', 'aria-label="How the dark side looks" class="t-own-d" style="color: var(--ink); ', 1)
    right = f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 9px"><p style="margin: 0; display: flex; align-items: center; gap: 8px; font-weight: 600">{p.ic("moon", 17)}This is the dark side</p><div style="display: flex">{show}</div></div>'
    inner = f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; gap: 30px; padding: 18px 26px 0"><div style="flex: none; width: 640px; display: flex; flex-direction: column; gap: 22px">{theme_}{mine}</div>{right}</div>'
    return screen("Appearance: the dark side, while the window is light", p, lookframe(p, "colors", "Rainy Sunday", inner), look="own-l")

# name, its two sides, when it was saved
LOOKS = [("Rainy Sunday", "own", "Your own colors"), ("Paper and ink", "sheep", "Literata for docs, tight rows"), ("Night shift", "indigo", "Yarn icons")]
def lookslist(p, open_="", rename="", without=()):
    """Your saved looks. `open_`: whose menu is open. `rename`: which one gets another name."""
    def one(n, k, note):
        on = n == "Rainy Sunday"
        pic = f'<span aria-hidden="true" style="flex: none; display: flex; width: 74px; height: 42px; border-radius: 7px; overflow: hidden; box-shadow: 0 0 0 1px var(--line)"><span class="t-{k}-l" style="flex: 1; display: grid; place-items: center; background: var(--panel); border-left: 9px solid var(--side); box-sizing: border-box"><span style="width: 12px; height: 12px; border-radius: 6px; background: var(--acc)"></span></span><span class="t-{k}-d" style="flex: 1; display: grid; place-items: center; background: var(--panel); border-left: 9px solid var(--side); box-sizing: border-box"><span style="width: 12px; height: 12px; border-radius: 6px; background: var(--acc)"></span></span></span>'
        if n == rename:
            field_ = f'<span role="textbox" aria-label="Another name for {n}" style="flex: 1; min-width: 0; height: 36px; box-sizing: border-box; padding: 0 11px; border: 1px solid var(--acc); border-radius: 8px; background: var(--card); line-height: 34px; font-weight: 600">Ink on paper{CARET}</span>'
            return f'<li style="display: flex; align-items: center; gap: 13px; min-height: 60px; padding: 0 9px; border-radius: 9px; background: var(--sel); --ko: var(--sel)">{pic}{field_}{kbd("Enter")}</li>'
        opened = n == open_
        act_ = f'<span role="menu" aria-label="{n}" style="{POP}; position: absolute; z-index: 5; right: 0; top: 36px; width: 214px; font-size: 14px">{menuline(p.ic("write", 17), "Change its name")}{menuline(p.ic("trash", 17), "Put it in the trash", on=True)}</span>' if opened else ""
        dots = f'<span style="position: relative; flex: none"><button aria-label="More about {n}" aria-expanded="{"true" if opened else "false"}" style="width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 7px; background: {"var(--sel); --ko: var(--sel)" if opened else "none"}; {MUT}">{p.ic("more", 18)}</button>{act_}</span>'
        tick_ = p.ic("check", 18, "color: var(--acc)") if on else ""
        return f'<li style="display: flex; align-items: center; gap: 13px; min-height: 60px; padding: 0 9px; border-radius: 9px">{pic}<button style="flex: 1; min-width: 0; padding: 0; border: 0; background: none; text-align: left; line-height: 1.35"><span style="font-weight: 600">{n}</span><br><span style="font-size: 13px; {MUT}">{note}</span></button><span style="flex: none; display: flex; width: 18px">{tick_}</span>{dots}</li>'
    rows = "".join(one(*x) for x in LOOKS if x[0] not in without)
    return f'<div role="dialog" aria-label="Your saved looks" style="{POP}; position: absolute; z-index: 4; top: 40px; right: 0; width: 392px; padding: 8px; font-size: 14px; font-weight: 400; line-height: 1.4; color: var(--ink)"><h3 style="margin: 0; padding: 4px 9px 6px; font-size: 14px; font-weight: 700">Your saved looks</h3><ul style="list-style: none; margin: 0; padding: 0">{rows}</ul><p style="margin: 6px 3px 0; padding: 10px 6px 4px; border-top: 1px solid var(--line); font-size: 13px; line-height: 1.45; {MUT}">A look keeps your colors, fonts, icons and the height of a row together.</p></div>'
def lookscolors(p, menu, over="", small=False, name="Appearance: your saved looks", dark_=False, more_=()):
    """The page with the colors, as it is while a list lies over it."""
    p.st("done"); p.st("stuck")
    grid, pal, least = owncolors(p, "own-d" if dark_ else "own-l", small)
    here, other = ("Dark", "light") if dark_ else ("Light", "dark")
    pick_ = "" if small else picker(pal["acc"], *(("#4300FF", 37, 6, 71) if dark_ else ("#6A00FF", 60, 27, 72.5)), f"Easy to read: {least:.1f} to 1", True)
    mine = section_("Your own colors", "Press a color to change it." if small else f"For the {here.lower()} side of Rainy Sunday. Its {other} side has its own.", seg(p, f"{here} side", "Light side", "Dark side"), f'<div style="display: flex; gap: 12px">{grid}{pick_}</div>{FINE(p)}')
    theme_ = section_("Theme", STARS, seg(p, here, "Light", "Dark", "Match this Mac"), tiles_(p, more_))
    if small: inner = f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; gap: 14px; padding: 12px 18px 0">{theme_}{mine}</div>'
    else: inner = f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; gap: 30px; padding: 18px 26px 0"><div style="flex: none; width: 640px; display: flex; flex-direction: column; gap: 22px">{theme_}{mine}</div>{preview(p)}</div>'
    return screen(name, p, lookframe(p, "colors", "Rainy Sunday", inner, small, menu, over), small, look="own-d" if dark_ else "own-l")
def LookSaved(dark_=False):
    p = Page()
    return lookscolors(p, lookslist(p, "Night shift"), dark_=dark_, more_=[x[:2] for x in LOOKS[1:]])
def LookRename():
    """One went to the trash just now, and another one gets a new name."""
    p = Page()
    gone = f'<div role="status" style="position: absolute; z-index: 6; left: 50%; bottom: 30px; transform: translateX(-50%); display: flex; align-items: center; gap: 12px; height: 48px; padding: 0 8px 0 16px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); --ko: var(--card); box-shadow: 0 12px 34px rgba(10, 14, 20, .24); white-space: nowrap">{p.ic("trash", 18, MUT)}<span><strong>Night shift</strong> is in the trash.</span><button style="{SEC}; margin-left: 10px">{p.ic("undo", 16)}Undo</button></div>'
    return lookscolors(p, lookslist(p, rename="Paper and ink", without=("Night shift",)), gone, name="Appearance: a look gets another name", more_=[LOOKS[1][:2]])

FF_["Atkinson Mono"] = "'Atkinson Hyperlegible Mono', monospace"
FF_["Mac"] = "system-ui, sans-serif"
def fontpage(p, title_, left, right, look="Fleece, changed", small=False):
    gap, pad = (0, "14px 18px 0") if small else (26, "18px 26px 0")
    side = f'<div style="flex: none; width: 372px">{right}</div>' if right else ""
    inner = f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; gap: {gap}px; padding: {pad}"><div style="flex: 1; min-width: 0">{left}</div>{side}</div>'
    return screen(title_, p, lookframe(p, "fonts", look, inner, small), small, fonts=(*FAMS, "Atkinson Hyperlegible Mono"))
def LookFontsCode():
    """Two fonts for code. In both, every letter is equally wide."""
    p = Page()
    menu = fontlist(p, "code and files", [("JetBrains Mono", "JetBrains Mono"), ("Atkinson Hyperlegible Mono", "Atkinson Mono")])
    why = f'<p style="margin: 14px 4px 0; line-height: 1.5; {MUT}">In these two every letter is equally wide, so lines of code stand straight below each other.</p>'
    lines = [("fn claim(issue, agent) {", ""), ("  if issue.free {", ""), ("    issue.owner = agent", ""), ("  }", ""), ("}", ""), ("// 0 O and 1 l I look different", MUT)]
    code = f'<div style="margin-top: 16px; padding: 14px 18px 17px; border: 1px solid var(--line); border-radius: 12px; background: var(--card)"><p style="margin: 0 0 8px; font-size: 13px; {MUT}">Code looks like this</p><pre style="margin: 0; font-family: {FF_["JetBrains Mono"]}; font-size: 14px; line-height: 1.65">{chr(10).join(f"<span style={chr(34)}{c}{chr(34)}>{t}</span>" if c else t for t, c in lines)}</pre></div>'
    return fontpage(p, "Appearance: a font for code", fontlines(p, "Code and files"), menu + why + code)
def LookFontsMac():
    """The font of the whole app, with the Mac's own one among them, and a file that is no font for this."""
    p = Page()
    mac = menuline('<span style="width: 16px"></span>', f'<span style="font-family: {FF_["Mac"]}; font-size: 16px">Your Mac’s own font</span>', extra="min-height: 33px")
    order = [BUILT[1], *BUILT[2:5], BUILT[0], BUILT[5]]
    menu = fontlist(p, "the whole app", order, mac)
    bad = f'<div role="alert" style="margin-top: 16px; padding: 15px 17px 17px; border: 1.5px solid var(--stuck); border-radius: 12px; background: var(--card); --ko: var(--card); line-height: 1.5"><p style="margin: 0; display: flex; gap: 11px"><span style="display: flex; padding-top: 1px">{p.st("stuck", 20)}</span><span style="min-width: 0"><strong style="font-size: 15px">Handwriting.woff2 can’t be used</strong><br>It is a font for websites. Nonlinear takes fonts that end in .ttf or .otf. The place you got it from often has one of those, too.</span></p><div style="margin: 13px 0 0 31px; display: flex; gap: 8px"><button style="{SEC}">Choose another file…</button></div></div>'
    note = f'<p style="margin: 13px 4px 0; font-size: 13px; line-height: 1.5; {MUT}">Only add fonts you may use. Nothing has changed.</p>'
    return fontpage(p, "Appearance: the font of the whole app, and a file that can’t be used", fontlines(p, "Whole app"), menu + bad + note)
def LookColorsSmall():
    p = Page()
    return lookscolors(p, "", small=True, name="Appearance: colors, smallest window", more_=[LOOKS[1][:2]])
def LookFontsSmall():
    """The list hangs at its button, and there is one button for a font file."""
    p = Page()
    menu = fontlist(p, "docs and messages", place="position: absolute; z-index: 3; right: 10px; bottom: calc(100% - 4px); width: 300px")
    left = fontlines(p, "Docs and messages", True, menu)
    one = 'One font everywhere</button>'
    left = left.replace(one, one + f'<button style="{QUIET}; margin: 8px 0 0 12px">{p.ic("plus", 16, "margin-right: 7px")}Add a font file…</button>', 1)
    return fontpage(p, "Appearance: fonts, smallest window", left, "", small=True)
Y2 = [
 [("LookSaved", "Appearance: your saved looks, and the menu of one", LookSaved, False), ("LookRename", "Appearance: one look gets another name, one is in the trash", LookRename, False), ("LookSavedDark", "Appearance: your saved looks, dark", lambda: LookSaved(True), False)],
 [("LookDarkSide", "Appearance: the dark side, while the window is light", LookDarkSide, False), ("LookColorsSmall", "Appearance: colors, smallest window", LookColorsSmall, True)],
 [("LookFontsCode", "Appearance: the two fonts for code", LookFontsCode, False), ("LookFontsMac", "Appearance: your Mac’s own font, and a file that can’t be used", LookFontsMac, False), ("LookFontsSmall", "Appearance: fonts, smallest window", LookFontsSmall, True)],
]
Y2 = [[(name, title_, newest(draw), small) for name, title_, draw, small in r] for r in Y2]
