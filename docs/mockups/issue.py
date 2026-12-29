"""Group E of stage 1b: the page of an issue. It takes the place of the older drawing `Issue`:
the same calm page, with what stage 1b has on it and nothing of what comes later."""
from kit import *
from board import ISS, file_link, issue_link
from daily import CARET, dark, page, plain
from needs_you import HIDDEN, NOW, OTHER, pull
from screens import H2, MUT, fchip
from teams import GRIP, dot

OTHER.update({2: "One agent for each issue", 5: "Say who has it when a claim is refused", 7: "Show a refused claim in the history"})
PART = {2: "progress", 5: "done", 7: "todo"}
TEXT = "Today an agent checks who owns an issue, then takes it. If two do that at the same moment, both think they won. Make it one step: the first agent gets the issue and the second is told who has it."

# ------------------------------------------------ Its pieces
def head(t, count="", *right):
    """The name of a part, how far it is, and what can be added to it."""
    n = f'<span style="font-size: 13px; {MUT}">{count}</span>' if count else ""
    return f'<div style="display: flex; align-items: center; gap: 10px; min-height: 28px">{H2(t)}{n}<span style="flex: 1"></span>{"".join(right)}</div>'
def add(p, t, ic="plus"):
    return f'<button style="display: inline-flex; align-items: center; gap: 6px; height: 28px; margin-right: -8px; padding: 0 8px; border: 0; border-radius: 7px; background: none; font-size: 13px; font-weight: 500; white-space: nowrap; {MUT}">{p.ic(ic, 15)}{t}</button>'
def value(inner, on=False, empty=False):
    """What a property is set to. A press opens the choices."""
    return f'<button {"aria-expanded=\"true\"" if on else ""} style="display: inline-flex; align-items: center; gap: 8px; min-height: 28px; box-sizing: border-box; margin-left: -8px; padding: 3px 8px; border: 0; border-radius: 6px; background: {"var(--sel); --ko: var(--sel)" if on else "none"}; line-height: 1.35; text-align: left; {"font-weight: 400; " + MUT if empty else "font-weight: 500"}">{inner}</button>'
def prop(name, inner, over="", wide=84):
    return f'<div style="position: relative; display: flex; align-items: center; gap: 10px; min-height: 31px"><dt style="flex: none; width: {wide}px; {MUT}">{name}</dt><dd style="margin: 0; flex: 1; min-width: 0">{inner}</dd>{over}</div>'
def isrow(p, n, lead="", who="", more=""):
    """Another issue, on one line. `more`: its menu, opened."""
    st, t = (ISS[n][0], ISS[n][2]) if n in ISS else (PART[n], OTHER[n])
    tie = f'<span style="flex: none; width: 92px; font-size: 13px; {MUT}">{lead}</span>' if lead else ""
    side = "; position: relative" if more else ""
    return f'<li style="border-top: 1px solid var(--line){side}"><a {issue_link(n)} style="display: flex; align-items: center; gap: 10px; min-height: 36px">{tie}{p.st(st)}<span style="flex: none; width: 50px; font-size: 13px; {MUT}">NON-{n}</span><span style="flex: 1; min-width: 0; font-weight: 500">{t}</span>{p.av(who, 20) if who else ""}</a>{more}</li>'
def ul(rows, more=""): return f'<ul style="list-style: none; margin: 3px 0 0; padding: 0{more}">{"".join(rows)}</ul>'
def meansline(p, done, t, note, over=""):
    return f'<li style="position: relative; display: flex; gap: 11px; padding: 7px 0 8px; border-top: 1px solid var(--line); line-height: 1.4"><span style="display: flex; padding-top: 1px">{p.st("done" if done else "todo", 20)}</span><span style="flex: 1; min-width: 0"><span style="font-weight: 600">{t}</span><br><span style="font-size: 13px; {MUT}">{note}</span></span>{over}</li>'
FILE = lambda name: f'<a {file_link(name)} style="text-decoration: underline">{name}</a>'

# ------------------------------------------------ Films and sound: they play where they stand
SIGN = {"play": '<path d="M8 5.200v13.600L19 12z" fill="currentColor"></path>', "pause": '<path d="M8.500 5.500v13M15.500 5.500v13" stroke="currentColor" stroke-width="3.200" stroke-linecap="round"></path>',
        "sound": '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"></path><path d="M15 9c1.600 1.800 1.600 4.200 0 6M17.500 6.500c3 3.200 3 7.800 0 11" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"></path>',
        "full": '<path d="M14 5h5v5M10 19H5v-5M19 5l-5.500 5.500M5 19l5.500-5.500" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round"></path>'}
def sign(n, size=20): return f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" aria-hidden="true" style="flex: none">{SIGN[n]}</svg>'
def controls(now, long, part, playing=False, full=True):
    """The web view brings these itself. Here they only show where they are."""
    b = lambda n, t: f'<button aria-label="{t}" style="flex: none; width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none">{sign(n)}</button>'
    at = f'<span role="slider" aria-label="Where in it" aria-valuenow="{part}" aria-valuemin="0" aria-valuemax="100" aria-valuetext="{now} of {long}" style="position: relative; flex: 1; height: 5px; border-radius: 3px; background: var(--sel)"><span style="position: absolute; left: 0; top: 0; bottom: 0; width: {part}%; border-radius: 3px; background: var(--acc)"></span><span style="position: absolute; left: calc({part}% - 7px); top: -5px; width: 15px; height: 15px; border-radius: 50%; background: var(--acc)"></span></span>'
    num = lambda t: f'<span style="flex: none; font-size: 13px; font-variant-numeric: tabular-nums">{t}</span>'
    return f'<div style="display: flex; align-items: center; gap: 9px; height: 42px; box-sizing: border-box; padding: 0 7px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); box-shadow: 0 2px 10px rgba(10, 14, 20, .16)">{b("pause", "Pause") if playing else b("play", "Play")}{num(now)}{at}{num(long)}{b("sound", "Sound")}{b("full", "Full size") if full else ""}</div>'
def scene(busy=False):
    """A picture out of the film: the app, with NON-14 in it. At first nobody has it. `busy`: the moment before the app closes."""
    bar = lambda x, y, w, c="--line", h=9: f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{h / 2}" fill="var({c})"></rect>'
    left = "".join(bar(34, y, w) for y, w in ((66, 92), (92, 74), (118, 84), (162, 98), (188, 70), (214, 88)))
    text = bar(196, 128, 372) + bar(196, 148, 340) + bar(196, 168, 214)
    note = f'<g><rect x="196" y="208" width="404" height="76" rx="12" fill="var(--well)"></rect><g transform="translate(212 224) scale(1.38)"><rect width="32" height="32" rx="9.600" fill="{AV["Merino"][1]}"></rect>{AV["Merino"][2]}</g><text x="270" y="243" font-size="18" font-weight="700">Merino is claiming it</text><text x="270" y="265" font-size="15" style="fill: var(--mut)">One moment</text></g>' if busy else bar(196, 220, 356) + bar(196, 240, 388) + bar(196, 260, 176)
    return f'<svg width="100%" height="100%" viewBox="0 0 640 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true" style="display: block"><rect width="640" height="400" fill="var(--sel)"></rect><rect x="16" y="16" width="608" height="368" rx="12" fill="var(--card)"></rect><path d="M156 16v368" stroke="var(--line)" stroke-width="1.500"></path><circle cx="38" cy="38" r="5.500" fill="var(--line)"></circle><circle cx="56" cy="38" r="5.500" fill="var(--line)"></circle><circle cx="74" cy="38" r="5.500" fill="var(--line)"></circle>{left}<g font-family="inherit" fill="currentColor"><text x="196" y="62" font-size="15" style="fill: var(--mut)">NON-14</text><text x="196" y="96" font-size="21" font-weight="700">{ISS[14][2]}</text>{note}</g>{text}{bar(196, 318, 300)}{bar(196, 338, 232)}</svg>'
def still(p, name, long, picture, high, wide="100%"):
    """A film among other things: its first picture, a button to play it right there, its name."""
    go = f'<button aria-label="Play {name}, {long}" style="position: absolute; inset: 0; display: grid; place-items: center; padding: 0; border: 0; background: none"><span style="width: 46px; height: 46px; display: grid; place-items: center; border-radius: 50%; background: var(--ink); color: var(--card)">{sign("play", 25)}</span></button>'
    time = f'<span aria-hidden="true" style="position: absolute; right: 8px; bottom: 8px; padding: 0 7px; border-radius: 5px; background: var(--card); font-size: 13px; line-height: 20px; font-variant-numeric: tabular-nums">{long}</span>'
    return f'<div style="width: {wide}; box-sizing: border-box; min-width: 0; border: 1px solid var(--line); border-radius: 9px; overflow: hidden; background: var(--card); --ko: var(--card)"><div style="position: relative; height: {high}px; overflow: hidden; background: var(--well)">{picture}{go}{time}</div><a {file_link(name)} style="display: flex; align-items: center; gap: 8px; padding: 7px 12px; border-top: 1px solid var(--line); font-size: 14px; line-height: 1.4; font-weight: 600">{p.ic("film", 18, "color: var(--acc)")}{name}</a></div>'

# ------------------------------------------------ What happened, the newest at the end
def small_(p, who, t, when, lead=""):
    return f'<li style="display: flex; align-items: center; gap: 10px; min-height: 24px">{lead or p.av(who, 22)}<span style="flex: 1; min-width: 0">{t}</span><span style="font-size: 13px; {MUT}">{when}</span></li>'
def said(p, who, name, when, inner, more=""):
    return f'<li style="display: flex; gap: 10px">{p.av(who, 22)}<div style="flex: 1; min-width: 0; margin-top: -1px"><div style="display: flex; align-items: center; gap: 8px; min-height: 24px"><span style="font-weight: 700">{name}</span><span style="flex: 1; font-size: 13px; {MUT}">{when}</span>{more}</div><div style="max-width: 68ch; font-size: 15px; line-height: 1.5">{inner}</div></div></li>'
def well(inner): return f'<div style="margin-top: 5px; padding: 11px 14px 12px; border-radius: 9px; background: var(--well); --ko: var(--well); font-size: 14px; line-height: 1.5">{inner}</div>'
def outside(p): return f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: 13px; {MUT}">{p.ic("cloud", 15)}From outside</span>'
def day_(t): return f'<li style="font-size: 13px; font-weight: 500; {MUT}">{t}</li>'
def comment(p):
    return f'<div style="margin-top: 15px; display: flex; align-items: center; gap: 4px; padding: 6px 6px 6px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)"><label for="cm" {HIDDEN}>Comment</label><input id="cm" placeholder="Leave a comment" style="flex: 1; min-width: 0; height: 32px; border: 0; background: none">{plain(p, "clip", "Attach")}<button style="{SEC}">{p.ic("send", 16)}Send</button></div>'
def happened(p, menu=False):
    """NON-14 from the beginning. `menu`: what can be done with a comment of your own."""
    dl = lambda *rows: '<dl style="margin: 0; display: grid; grid-template-columns: 52px minmax(0, 1fr); gap: 4px 12px">' + "".join(f'<dt style="{MUT}">{a}</dt><dd style="margin: 0">{b}</dd>' for a, b in rows) + "</dl>"
    note = well(dl(("Tried", "Checking twice before claiming. Still let two through when both were fast."), ("Works", "Letting the database refuse the second claim."), ("Next", "Build that into the claim, then try 200 at once.")))
    asked = well(f'<p style="margin: 0"><strong>May a refused agent see who has the issue?</strong></p><p style="margin: 5px 0 0; display: flex; align-items: center; gap: 8px">{p.av("Fred", 20)}<span>Yes, always by name.</span><span style="font-size: 13px; {MUT}">You, 12:58 PM</span></p>')
    dots = f'<button aria-label="More about your comment" {"aria-expanded=\"true\"" if menu else ""} style="width: 28px; height: 24px; display: grid; place-items: center; border: 0; border-radius: 6px; background: {"var(--sel); --ko: var(--sel)" if menu else "none"}; {MUT}">{p.ic("more", 17)}</button>'
    if menu: dots = f'<span style="position: relative; display: flex">{dots}<span role="menu" aria-label="Your comment" style="{POP}; position: absolute; z-index: 2; right: 0; bottom: 29px; width: 190px">{menuline(p.ic("write", 17), "Edit it", on=True)}{menuline(p.ic("trash", 17), "Put it in the trash")}</span></span>'
    film = f'<div style="margin-top: 7px">{still(p, "app-closes-mid-claim.mov", "0:14", scene(), 142, "264px")}</div>'
    pr = f'<span style="width: 22px; display: flex; justify-content: center">{p.ic("pr", 18, "color: var(--mut)")}</span>'
    return [day_("Yesterday"), small_(p, "Fred", "You filed it", "4:10 PM"),
            day_("Today"), small_(p, "Distaff", "Distaff claimed it", "12:48 PM"), said(p, "Distaff", "Distaff asked you", "12:51 PM", asked),
            said(p, "Distaff", "Distaff let it go, and left a handoff", "1:05 PM", note), small_(p, "Fred", "You changed the priority from High to Urgent", "1:47 PM"),
            small_(p, "Merino", "Merino claimed it", "2:35 PM"), small_(p, "Merino", "Merino added the label “Database”", "2:36 PM"), small_(p, "", f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 2px 10px">Pull request 33 is there, as a draft: “Let the database refuse the second claim”{outside(p)}</span>', "2:37 PM", pr),
            said(p, "Merino", "Merino", "2:38 PM", "The app can close halfway now, and the claim is still there. I filmed it." + film), small_(p, "Merino", "Merino added a sentence to the description", "2:41 PM"),
            said(p, "Fred", "You", "2:44 PM", "Good. Show me the 200 at once before you finish.", dots)]
def activity(p, items):
    link = f'<a href="History.dc.html" style="display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 500; {MUT}">{p.ic("away", 15)}Show the history</a>'
    return f'<section>{head("Activity", "", link)}<ol style="list-style: none; margin: 7px 0 0; padding: 0; display: flex; flex-direction: column; gap: 10px">{"".join(items)}</ol>{comment(p)}</section>'

# ------------------------------------------------ The page
def crumb(p, n, t="", over=""):
    """`t`: its title, once the page is scrolled down."""
    step = f'<span style="{MUT}; display: flex">{p.ic("chevron",14)}</span>'
    name = f'<span style="min-width: 0; font-weight: 600">{t}</span>' if t else ""
    more = f'<button aria-label="More" {"aria-expanded=\"true\"" if over else ""} style="width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 7px; background: {"var(--sel); --ko: var(--sel)" if over else "none"}">{p.ic("more")}</button>'
    return f'<header style="flex: none; display: flex; align-items: center; gap: 8px; height: 48px; box-sizing: border-box; padding: 0 10px 0 18px; border-bottom: 1px solid var(--line)"><a href="FlagsBoard.dc.html" style="{MUT}">Claims and status</a>{step}<span style="{MUT if t else "font-weight: 600"}">NON-{n}</span>{name}<span style="position: relative; margin-left: auto">{more}{over}</span></header>'
def whole(p, crumb_, left, right, small, end=False, foot=""):
    """`end`: scrolled down to the last line. `foot`: what stays at the bottom, whatever is scrolled."""
    pad = "20px 24px 22px" if small else "26px 40px 30px"
    article = f'<article style="flex: 1; min-width: 0; box-sizing: border-box; padding: {pad}; overflow: hidden; display: flex; flex-direction: column; {"justify-content: flex-end; " if end else ""}gap: {18 if small else 20}px">{"".join(x.replace("<section", "<section style=\"flex: none\"", 1) if x.startswith("<section>") else x for x in left)}</article>'
    if foot: article = f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column">{article.replace("flex: 1; min-width: 0;", "flex: 1; min-height: 0;", 1)}<div style="flex: none; box-sizing: border-box; padding: {"12px 24px 14px" if small else "15px 40px 20px"}; border-top: 1px solid var(--line)"><div style="max-width: 720px">{foot}</div></div></div>'
    aside = f'<aside aria-label="About it" style="--ko: var(--panel); flex: 0 0 {238 if small else 300}px; box-sizing: border-box; padding: {"16px 14px" if small else "22px 20px"}; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: {15 if small else 20}px">{"".join(right)}</aside>'
    return crumb_ + f'<div style="flex: 1; min-height: 0; display: flex">{article}{aside}</div>'
def has(p, small, face, who, how, foot, *acts):
    """Who has it, and what you can do about that."""
    does = f'<div style="position: relative; margin: 12px 0 10px; display: flex; flex-wrap: wrap; gap: 7px">{"".join(acts)}</div>' if acts else '<div style="height: 10px"></div>'
    return f'<section style="padding: {12 if small else 14}px; border-radius: 9px; background: var(--well); --ko: var(--well)"><div style="display: flex; align-items: center; gap: {10 if small else 12}px">{face}<div style="min-width: 0; line-height: 1.35"><h2 style="margin: 0; font-size: 15px; font-weight: 700">{who}</h2><span style="font-size: 13px; {MUT}">{how}</span></div></div>{does}<p style="margin: 0; font-size: 13px; line-height: 1.45; {MUT}">{foot}</p></section>'
def act(t, on=False): return f'<button {"aria-expanded=\"true\"" if on else ""} style="{SEC}; height: 30px; padding: 0 10px{"; background: var(--sel)" if on else ""}">{t}</button>'
def top_(p, small, n, flags="", text=TEXT, field=False, part=True, more=""):
    """What it belongs to, its title, why it needs a look, what it is about. `field`: while you write in the text. `part`: it belongs to another issue, and `more` is the menu of that."""
    size = 22 if small else 26
    body = f'<p style="margin: 0; max-width: 68ch; font-size: 15px; line-height: 1.55">{text}</p>'
    if field:
        body = f'<div style="max-width: 720px; margin: -2px -15px 0; border: 1px solid var(--acc); border-radius: 9px; background: var(--card); --ko: var(--card)"><div role="textbox" aria-label="Description" style="padding: 10px 14px 12px; font-size: 15px; line-height: 1.55">{text}</div><div style="display: flex; align-items: center; gap: 4px; padding: 5px 6px 5px 14px; border-top: 1px solid var(--line); font-size: 13px"><span style="flex: 1; {MUT}">It is saved when you leave this field.</span>{plain(p, "clip", "Attach")}{plain(p, "text", "Preview")}</div></div>'
    of = f'<a style="display: flex; align-items: center; gap: 7px; font-size: 13px; {MUT}">Belongs to {p.st("progress", 15)}<span style="text-decoration: underline">NON-2, {OTHER[2]}</span></a>' if part else ""
    if more: of = f'<div style="display: flex; align-items: center; gap: 6px">{of}{more}</div>'
    return f'<section style="flex: none; display: flex; flex-direction: column; gap: 8px">{of}<h1 style="margin: 0; font-size: {size}px; line-height: 1.2; font-weight: 700; text-wrap: balance">{ISS[n][2]}</h1>{flags}{body}</section>'
def means(p, small, line="", over=""):
    """`line`: what stands in place of the second line. `over`: what opens at the third one."""
    rows = [meansline(p, True, "The second agent is refused, with the owner’s name", f'Shown by Merino, 9 min ago, with {FILE("claim-test.csv")}'),
            line or meansline(p, True, "A claim is saved even if the app closes mid-way", f'Shown by Merino, 6 min ago, with {FILE("app-closes-mid-claim.mov")}'),
            meansline(p, False, "200 claims at once give exactly one owner each", "Not shown yet", over)]
    return f'<section>{head("Done means", "2 of 3 shown to work" if small else "2 of 3 shown to work. Then another agent checks it.", add(p, "Add a line"))}{ul(rows)}</section>'
def subs(p): return f'<section>{head("Sub-issues", "1 of 2 done", add(p, "Add a sub-issue"))}{ul([isrow(p, 5, who="Merino"), isrow(p, 7)])}</section>'
def ties(p, over="", more=""):
    """`over`: what opens at "Add another". `more`: the menu of the second one."""
    another = f'<span style="position: relative">{add(p, "Add another")}{over}</span>' if over else add(p, "Add another")
    return f'<section>{head("Other issues", "", another)}{ul([isrow(p, 35, "Blocks"), isrow(p, 30, "Has to do with", more=more)])}</section>'
def files(p):
    f = lambda ic, name, note: fchip(p, ic, name, note)
    return f'<section>{head("Files", "", add(p, "Attach", "clip"))}<div style="margin-top: 5px; display: flex; flex-wrap: wrap; gap: 9px">{f("table", "claim-test.csv", "Version 2, Merino, 9 min ago")}{f("film", "app-closes-mid-claim.mov", "Merino, 6 min ago")}{f("proof", "who-has-it.png", "Version 2, You, 1 hr ago")}</div></section>'
def merino(p, small, end="", give=""):
    face = p.av("Merino", 38 if small else 44)
    acts = [act("End claim", bool(end)), act("Give it to…", bool(give)), end or give]
    return has(p, small, face, "Merino has this", "For 12 min,<br>heard from 20 sec ago", "If Merino goes quiet for 30 minutes, the claim ends by itself and its notes stay here.", *acts)
def facts(p, small, over="", due="", when="December 28", save=None):
    """What it is set to. `over`: the choices for its labels, opened. `due`: the same for the day it is due, and `when` is that day. `save`: where its work is saved, and the choices for that."""
    w = 72 if small else 84
    q = lambda k, v, o="": prop(k, v, o, w)
    wide = lambda t: value(t)
    rows = [q("Status", value(p.st("progress") + "In progress")), q("Priority", value(p.pri("urgent") + "Urgent")), q("Owner", value(p.av("Distaff", 20) + "Distaff")),
            q("Labels", value(dot("--rev") + "Database", bool(over)), over), q("Due", value(p.ic("calendar", 16) + when if when else "No date", bool(due), not when), due), q("Type", wide("Bug")), q("Area", wide("Claims")),
            q("Project", value(wave("--prog", 17) + "Claims and status") if not small else wide("Claims and status")), q("Checked by", wide("Another agent")), q("It changes", wide("claims.rs, store.rs")),
            q("Time spent", '<span style="font-weight: 500">29 min</span>')]
    if save: rows.insert(8, q("Save to", *save))
    return f'<dl style="margin: 0; display: flex; flex-direction: column; {"font-size: 13px" if small else ""}">{"".join(rows)}</dl>'
def issue14(p, small=False, end=False, over="", menu="", text=TEXT, field=False, line="", giving="", ending="", own=False, has_files="", start=0, tick_="", tie="", away="", leave="", due="", when="December 28", save=None):
    """`start`: how many of its parts are out of sight above."""
    left = [top_(p, small, 14, text=text, field=field, more=leave), means(p, small, line, tick_), subs(p), ties(p, tie, away), has_files or files(p), activity(p, happened(p, own))][start:]
    right = [merino(p, small, ending, giving), facts(p, small, over, due, when, save), f'<section>{pull(p, 33, "Draft", [])}</section>']
    return sidebar(p, "board", small) + main(whole(p, crumb(p, 14, ISS[14][2] if end or start else "", menu), left, right, small, end))

def IssuePage(small=False, end=False):
    p = Page()
    return page("One issue", p, issue14(p, small, end, own=end and not small), small)

# ------------------------------------------------ Changing it where it stands
def IssueWrite():
    """The text while you write in it."""
    p = Page()
    return page("One issue, while you write in it", p, issue14(p, text=TEXT + f" The database decides who was first.{CARET}", field=True))
def IssueLine():
    """A line of "Done means" that was shown to work gets other words."""
    p = Page()
    ask = f'<div role="dialog" aria-label="Does it still count?" style="{POP}; position: absolute; z-index: 2; left: 31px; top: calc(100% - 4px); width: 470px; padding: 13px 16px 15px"><h3 style="margin: 0; font-size: 15px; font-weight: 700">Does what Merino showed still count?</h3><p style="margin: 4px 0 13px; line-height: 1.45">It was shown for “A claim is saved even if the app closes mid-way”.</p><div style="display: flex; gap: 8px"><button style="{SEC}">Yes, it still counts</button><button style="{SEC}">No, show it again</button><button style="{BTN}; border: 0; background: none; {MUT}">Cancel</button></div></div>'
    line = f'<li style="position: relative; display: flex; gap: 11px; padding: 7px 0 8px; border-top: 1px solid var(--line); line-height: 1.4"><span title="Move this line" style="position: absolute; left: -19px; top: 9px; display: flex">{GRIP}</span><span style="display: flex; padding-top: 1px">{p.st("done", 20)}</span><span style="flex: 1; min-width: 0"><span role="textbox" aria-label="A line of Done means" style="display: block; max-width: 520px; margin: -4px 0 0 -10px; padding: 3px 9px; border: 1px solid var(--acc); border-radius: 7px; background: var(--card); font-weight: 600">A claim is saved even if the Mac loses power{CARET}</span></span>{ask}</li>'
    return page("One issue, a line gets other words", p, issue14(p, line=line))
def IssuePick():
    """One property while you choose. Only what is there can be chosen."""
    p = Page()
    typed = f'<div style="display: flex; align-items: center; gap: 9px; height: 34px; margin-bottom: 5px; padding: 0 9px; border-bottom: 1px solid var(--line)">{p.ic("search", 16, "color: var(--mut)")}<span>a{CARET}</span></div>'
    ls = [("Database", "--rev", True), ("Small", "--done", False), ("I want to see it", "--ask", False), ("Good to start with", "--done", False), ("Old idea", "--mut", False)]
    lines = "".join(menuline(tick(p, on) + dot(c), t, on=t == "Small") for t, c, on in ls)
    foot = f'<p style="margin: 6px 3px 0; padding: 8px 6px 3px; border-top: 1px solid var(--line); font-size: 13px; line-height: 1.4; {MUT}">New labels are made in the <a href="TeamLabels.dc.html" style="text-decoration: underline">settings of the team</a>.</p>'
    return page("One issue, choosing its labels", p, issue14(p, over=f'<div role="dialog" aria-label="Labels" style="{POP}; position: absolute; z-index: 2; right: calc(100% - 76px); top: 0; width: 262px">{typed}{lines}{foot}</div>'))
def IssueMenu():
    p = Page()
    rule = '<div style="margin: 6px 3px; border-top: 1px solid var(--line)"></div>'
    m = lambda ic: p.ic(ic, 17)
    menu = f'<div role="menu" aria-label="NON-14" style="{POP}; position: absolute; z-index: 4; right: 0; top: 36px; width: 262px">{menuline(m("flag"), "Put your flag on it")}{menuline(m("away"), "Show the history")}{menuline(m("folder"), "Move it to another team…")}{rule}{menuline(m("docs"), "Copy as Markdown", on=True)}{menuline(m("pr"), "Copy a name for its branch")}{rule}{menuline(m("trash"), "Put it in the trash")}</div>'
    return page("The menu of an issue", p, issue14(p, menu=menu))

# ------------------------------------------------ Ending a claim, giving it to somebody
def IssueEnd():
    """The smallest window, with the question before a claim ends."""
    p = Page()
    ask = f'<div role="alertdialog" aria-label="End Merino’s claim?" style="{POP}; position: absolute; z-index: 2; right: -12px; top: 38px; width: 300px; padding: 14px 16px 16px"><h3 style="margin: 0; font-size: 16px; line-height: 1.3; font-weight: 700">End Merino’s claim?</h3><p style="margin: 6px 0 13px; line-height: 1.5">The issue goes back to To do, and what Merino found out stays with it. Merino is told at its next step.</p><div style="display: flex; gap: 8px"><button style="{PRIM}">End the claim</button><button style="{SEC}">Leave it</button></div></div>'
    return page("Ending a claim", p, issue14(p, True, ending=ask), True)
def crewpick(p, n):
    """Who could have it. Only somebody on shift can."""
    rows = []
    for name, _, now, c, _, _ in NOW:
        off = now == "Not on shift"
        rows.append(menuline(f'<span style="display: flex{"; opacity: .55; filter: grayscale(1)" if off else ""}">{p.av(name, 24)}</span>', f'<span style="{MUT if off else ""}">{name}</span>', f'<span style="font-size: 13px; {MUT}">{now}</span>', on=name == "Shetland", extra="min-height: 36px"))
    foot = f'<p style="margin: 6px 3px 0; padding: 8px 6px 3px; border-top: 1px solid var(--line); font-size: 13px; line-height: 1.4; {MUT}">It then has NON-{n} beside what it has already. Whoever isn’t on shift can’t be given anything.</p>'
    return f'<div role="menu" aria-label="Give NON-{n} to" style="{POP}; position: absolute; z-index: 2; right: -14px; top: 36px; width: 330px"><h3 style="margin: 0; padding: 5px 9px 8px; font-size: 13px; font-weight: 500; {MUT}">Give NON-{n} to</h3>{"".join(rows)}{foot}</div>'

# ------------------------------------------------ An issue that nobody has
def issue17(p, small=False, give=False, over="", bar="", talk=(), more=(), says=(), below=""):
    """The issue that nobody has. `over`: its menu, or what hangs in its place. `bar`: what stands under its title. `talk`: what happened since. `more`: more of what it is set to, after "Project". `says`: other words about who can claim it. `below`: a part of its own right after that."""
    flags = f'<div style="display: flex; align-items: center; gap: 12px">{flag(p, "yours")}<button style="padding: 0; border: 0; background: none; font-size: 13px; font-weight: 600; color: var(--acc)">Take it off</button></div>'
    text = "If an agent says nothing for 30 minutes, its claim ends and the issue is free again. What it wrote down stays with the issue, so that the next one doesn’t start from nothing."
    quiet = lambda t: f'<p style="margin: 2px 0 0; line-height: 1.5; {MUT}">{t}</p>'
    left = [top_(p, small, 17, flags + bar, text), f'<section>{head("Done means", "", add(p, "Add a line"))}{quiet("Nothing is written yet. Say what has to be so for it to be done. Whoever does it then shows that each line works.")}</section>',
            f'<section>{head("Files", "", add(p, "Attach", "clip"))}{quiet("None yet. Drop or paste them anywhere on this page.")}</section>',
            f'<section style="display: flex; gap: 14px; margin-left: -8px">{add(p, "Add a sub-issue")}{add(p, "Tie it to another issue")}</section>',
            activity(p, [day_("Yesterday"), small_(p, "Fred", "You filed it", "3:20 PM"), day_("Today"), small_(p, "Fred", "You put your flag on it", "9:10 AM"), said(p, "Shetland", "Shetland", "11:32 AM", "The 30 minutes stand in one place in the code now, so this should be a small change."), *talk])]
    face = f'<span style="width: 44px; height: 44px; display: grid; place-items: center; border-radius: 13px; background: var(--panel); --ko: var(--panel)">{p.ic("nobody", 26, MUT)}</span>'
    card = has(p, small, face, "Nobody has it", *(says or ("An agent can claim it", "Agents find it when they ask what they could do. Only one of them can have it.")), act("Give it to…", give), crewpick(p, 17) if give else "")
    none = lambda t: value(t, empty=True)
    rows = [prop("Status", value(p.st("todo") + "To do")), prop("Priority", value(p.pri("high") + "High")), prop("Owner", none("Nobody")), prop("Labels", none("None")), prop("Due", none("No date")), prop("Type", value("Feature")), prop("Area", value("Claims")),
            prop("Project", value(wave("--prog", 17) + "Claims and status")), *more, prop("Checked by", value("Another agent")), prop("It changes", none("No files named"))]
    body = whole(p, crumb(p, 17, over=over), left, [card, *([f'<dl style="margin: 0">{"".join(rows[:-2])}</dl>', below, f'<dl style="margin: 0">{"".join(rows[-2:])}</dl>'] if below else [f'<dl style="margin: 0">{"".join(rows)}</dl>'])], small)
    return sidebar(p, "board", small) + main(body)
def IssueFree(give=False, small=False):
    p = Page()
    return page("An issue that nobody has", p, issue17(p, small, give), small)

# name: (title on the canvas, how it is drawn, small)
E = [
 [("IssuePage", "One issue, as stage 1b has it", IssuePage, False), ("IssuePageDown", "One issue, scrolled down to what happened", lambda: IssuePage(end=True), False), ("IssuePageDark", "One issue, dark", dark("IssuePage", "One issue, dark"), False),
  ("IssuePageSmall", "One issue, smallest window", lambda: IssuePage(True), True), ("IssuePageSmallDown", "One issue, smallest window, scrolled down", lambda: IssuePage(True, True), True)],
 [("IssueWrite", "Changing the text where it stands", IssueWrite, False), ("IssueLine", "A line that was shown to work gets other words", IssueLine, False), ("IssuePick", "Choosing labels", IssuePick, False), ("IssueMenu", "The menu of an issue", IssueMenu, False)],
 [("IssueFree", "An issue that nobody has", IssueFree, False), ("IssueGive", "Giving it to somebody", lambda: IssueFree(True), False), ("IssueFreeDark", "An issue that nobody has, dark", dark("IssueFree", "An issue that nobody has, dark"), False), ("IssueEnd", "Ending a claim, smallest window", IssueEnd, True)],
]
