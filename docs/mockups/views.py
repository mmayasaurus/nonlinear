"""Stage 4, what `yours.py` left open (set views): the table with its columns and with several rows changed at once, the week and
one whole day in the calendar, week and quarter in the timeline, a map that is too big, and all four while they are empty; snooze,
reactions, a folder of favorites, fields of one's own; and the small window from any app with its keys.
The parts are those of `yours.py`. In these drawings today is Wednesday, December 16, 2026."""
import datetime
from kit import *
from accounts import QUIET
from accounts_more import LINK
from board import ISS, issue_link
from chats import SMALL
from daily import CARET, DOWN, page, seg
from routing import B
from screens import MUT
from teams import GRIP, dot
from yours import (HAS_, HELPS, KIND, NAME, POP, TITLES, allhead, calendarbar, dateless, loose, mapbody, mapnote, monthgrid, screen,
                   seen, tablebody, timebar, timegrid, views)

TODAY = datetime.date(2026, 12, 16)
assert TODAY.strftime("%A") == "Wednesday"
TITLES.update({43: ("todo", "low", "Say how old a backup is")})
grey = lambda t: f'<span style="{SMALL}; {MUT}">{t}</span>'
line_ = '<div style="margin: 6px 4px; border-top: 1px solid var(--line)"></div>'

# ------------------------------------------------ Table: its columns, and one cell for several rows
ROWS = [("progress", [(21, "Dec 14", "A lot", 12, True), (14, "Dec 18", "Some", 6, False), (15, "Dec 18", "", 4, True), (34, "Dec 20", "Some", 3, False), (33, "Dec 20", "A little", 2, False)]),
        ("review", [(12, "Dec 18", "Some", 5, True), (28, "Dec 19", "A lot", 8, False), (9, "Dec 20", "A little", 3, True)]),
        ("todo", [(23, "Dec 14", "Some", 2, False), (37, "Dec 20", "A little", 4, False), (35, "Dec 21", "A lot", 2, True), (36, "Dec 23", "Some", 1, True), (17, "Dec 28", "A lot", 4, False), (13, "Dec 30", "A lot", 9, True), (19, "", "Some", 3, False)])]
def TableColumns():
    """Under Display: which columns the table has, and in which order."""
    p = Page()
    choose = lambda t, v: f'<div style="display: flex; align-items: center; justify-content: space-between; min-height: 38px"><span style="{MUT}">{t}</span><button style="display: inline-flex; align-items: center; gap: 7px; height: 30px; box-sizing: border-box; padding: 0 8px 0 11px; border: 1px solid var(--line); border-radius: 7px; background: none; font-weight: 600">{v}{DOWN(p)}</button></div>'
    def col_(ic, t, held=False):
        look = "background: var(--card); --ko: var(--card); border: 1px solid var(--acc); box-shadow: 0 6px 16px rgba(10, 14, 20, .18)" if held else "border: 1px solid transparent"
        lead = p.st("todo", 15) if ic == "status" else p.ic(ic, 15, MUT if ic in ("crew", "calendar") else "color: var(--acc)")
        return f'<li style="display: flex; align-items: center; gap: 10px; height: 32px; box-sizing: border-box; margin: 0 -8px; padding: 0 4px 0 7px; border-radius: 7px; {look}">{GRIP}{lead}<span style="flex: 1; font-weight: 500">{t}</span><button aria-label="Hide {t}" style="display: grid; place-items: center; width: 26px; height: 26px; padding: 0; border: 0; border-radius: 6px; background: none; {MUT}">{p.ic("close", 13)}</button></li>'
    chip_ = lambda t: f'<button style="display: inline-flex; align-items: center; gap: 5px; height: 28px; box-sizing: border-box; padding: 0 10px 0 7px; border: 1px solid var(--line); border-radius: 7px; background: none; font-size: 13px; {MUT}">{p.ic("plus", 13)}{t}</button>'
    there = [("status", "Status"), ("crew", "Who has it"), ("calendar", "Due"), ("tag", "How much it helps"), ("number", "Hours saved"), ("todo", "Show me first")]
    head = lambda t, more="": f'<p style="margin: 0; display: flex; align-items: center; justify-content: space-between; min-height: 26px; {MUT}">{t}{more}</p>'
    menu = f'''<div role="dialog" aria-label="Display" style="{POP}; position: absolute; z-index: 4; top: 36px; right: 0; width: 330px; padding: 8px 16px 13px; font-weight: 400; line-height: 1.4">{choose("Group by", "Status")}{choose("Sort by", "Due")}
<div style="margin-top: 8px; padding-top: 10px; border-top: 1px solid var(--line)">{head("Columns, after the name of the issue")}<ul style="list-style: none; margin: 2px 0 0; padding: 0">{"".join(col_(ic, t, t == "Hours saved") for ic, t in there)}</ul></div>
<div style="margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--line)">{head("Not in the table")}<div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px">{"".join(map(chip_, ("Priority", "Labels", "Starts on", "Owner", "Project", "Type", "Area", "Files")))}</div></div>
<div style="margin-top: 13px; padding-top: 11px; border-top: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between; font-size: 13px"><span style="{MUT}">Kept for this view</span><button style="padding: 0; border: 0; background: none; font-weight: 600; color: var(--acc)">Back to the usual</button></div></div>'''
    foot = f'<p style="margin: 0; display: flex; align-items: center; gap: 20px; padding: 10px 18px; border-top: 1px solid var(--line); {SMALL}; {MUT}"><span>Drag the edge of a heading to make a column wider.</span><span style="margin-left: auto">15 issues</span></p>'
    return screen("Table: choosing its columns", p, seen(p, "table", tablebody(p, editing=False, groups=ROWS, late="Dec 14") + foot, display=menu))
def TableCell():
    """Three rows are ticked, and a cell of one of them gets another value."""
    p = Page()
    ask = f'<span role="dialog" aria-label="Change all 3?" style="{POP}; position: absolute; z-index: 3; top: calc(100% + 5px); left: -1px; width: 312px; display: block; padding: 13px 15px 15px; white-space: normal"><strong style="font-size: 15px">Change all 3?</strong><span style="display: block; margin: 3px 0 12px; line-height: 1.45">You picked 3 issues. They all get “A lot” here, and one Undo takes it back.</span><span style="display: flex; gap: 8px"><button style="{PRIM}">Change all 3</button><button style="{SEC}">Only NON-15</button></span></span>'
    rows = [(st, [(n, d, "A lot" if n == 15 else h, s, f) for n, d, h, s, f in rs]) for st, rs in ROWS]
    keys_ = "".join(f"<span>{kbd(k)}&ensp;{t}</span>" for k, t in (("Enter", "saves and goes down"), ("Tab", "saves and goes right"), ("Esc", "leaves it as it was")))
    foot = f'<p style="margin: 0; display: flex; align-items: center; gap: 20px; padding: 10px 18px; border-top: 1px solid var(--line); {SMALL}; {MUT}">{keys_}<span style="margin-left: auto">3 of 15 picked</span></p>'
    return screen("Table: a cell for several issues", p, seen(p, "table", tablebody(p, editing=False, groups=rows, late="Dec 14", picked=(14, 15, 34), over=(15, ask)) + foot))

# ------------------------------------------------ Calendar: the week, and a whole day
WEEK = {14: [21, 23], 15: [20], 16: [3, 13], 17: [28], 18: [14, 15, 12], 19: []}
def weekgrid(p, small=False):
    """December 13 to 19. There is room for the whole title and for who has it."""
    def one(n, d):
        st, face = KIND(n), HAS_.get(n)
        late = d < TODAY.day and st not in ("done", "merged")
        who_ = f'<span style="display: flex; align-items: center; gap: 6px; {SMALL}; {MUT}">{p.av(face, 18)}{"" if small else face}</span>' if face else ""
        note = f'<span style="{SMALL}; font-weight: 600; color: var(--prog)">{TODAY.day - d} days late</span>' if late else ""
        gap, pad = ("4px", "6px 6px 7px") if small else ("6px", "8px 9px 9px")
        return f'<a {issue_link(n)} style="--ko: var(--card); display: flex; flex-direction: column; gap: {gap}; padding: {pad}; border: 1px solid var(--line); border-radius: 8px; background: var(--card)"><span style="display: flex; align-items: center; justify-content: space-between; {SMALL}; {MUT}">{p.st(st, 15)}{"" if small else f"NON-{n}"}</span><span style="{SMALL if small else ""}; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere">{NAME(n)}</span>{note}{who_}</a>'
    heads, cols = "", ""
    for i in range(7):
        d = 13 + i
        name = datetime.date(2026, 12, d).strftime("%a" if small else "%A")
        num = f'<span style="display: grid; place-items: center; min-width: 26px; height: 24px; border-radius: 12px; {"background: var(--acc); color: var(--onacc); font-weight: 700" if d == TODAY.day else "font-weight: 600; " + (MUT if d < TODAY.day else "")}">{d}</span>'
        edge = "; border-left: 1px solid var(--line)" if i else ""
        heads += f'<span role="columnheader" style="display: flex; align-items: center; gap: 5px; padding: 0 {4 if small else 8}px 7px {4 if small else 7}px; {SMALL}">{num}<span style="{"font-weight: 600" if d == TODAY.day else MUT}">{name}</span></span>'
        cols += f'<div role="gridcell" aria-label="December {d}" style="min-width: 0; box-sizing: border-box; padding: {39 if not small else 34}px {5 if small else 7}px 0; display: flex; flex-direction: column; gap: {5 if small else 7}px; border-top: 1px solid var(--line){edge}{"; background: var(--well)" if d == TODAY.day else ""}">{"".join(one(n, d) for n in WEEK.get(d, []))}</div>'
    band = f'<span style="position: absolute; top: 7px; left: 0; right: 0; height: 24px; box-sizing: border-box; padding: 0 10px; display: flex; align-items: center; gap: 7px; background: color-mix(in srgb, var(--prog) 16%, var(--panel)); {SMALL}; font-weight: 600; white-space: nowrap">{wave("--prog", 15)}Claims and status, until December 24</span>'
    grid = "display: grid; grid-template-columns: repeat(7, minmax(0, 1fr))"
    return f'<div role="grid" aria-label="December 13 to 19, 2026" style="flex: 1; min-width: 0; display: flex; flex-direction: column{"" if small else "; border-right: 1px solid var(--line)"}"><div role="row" style="{grid}">{heads}</div><div role="row" style="position: relative; flex: 1; min-height: 0; {grid}">{cols}{band}</div></div>'
def CalendarWeek(small=False, mode="Light"):
    p = Page()
    bar = calendarbar(p, "December 13 to 19", "Week")
    if small: bar = bar.replace("</span></div>", f'</span><button style="{SEC}; height: 28px; margin-left: auto; {SMALL}">11 late or without a date</button></div>') if bar.endswith("</span></div>") else bar
    side = "" if small else dateless(p, rows=(19, 16, 25), n=9, gone=0)
    return screen("Calendar: a week", p, seen(p, "calendar", bar + f'<div style="flex: 1; min-height: 0; display: flex">{weekgrid(p, small)}{side}</div>', small), small, mode=mode)

FULL = [14, 15, 12, 28, 34, 33, 9, 6, 37, 35, 36, 17, 13, 19]  # what is due on December 18
def CalendarDay():
    """A day with more than fits. "12 more" opens all of it."""
    p = Page()
    dues = {1: [22], 3: [24], 7: [32], 10: [30], 11: [29], 14: [21, 23], 15: [20], 16: [3], 18: FULL}
    bands = {0: [(5, 2, 0, "Claims and status")], 1: [(0, 7, 0, "")], 2: [(0, 7, 0, "")], 3: [(0, 5, 0, "Claims and status, until December 24")], 4: [(1, 6, 1, "Phone app, from December 28")], 5: [(0, 7, 1, "")]}
    def row_(i, n):
        face = HAS_.get(n)
        return f'<a {issue_link(n)} style="display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 9px; border-radius: 7px{"; background: var(--sel); --ko: var(--sel)" if i == 0 else ""}">{p.st(KIND(n), 16)}<span style="flex: 1; min-width: 0; font-weight: 500; white-space: nowrap">{NAME(n)}</span>{p.av(face, 20) if face else ""}</a>'
    over = f'<div role="dialog" aria-label="Friday, December 18" style="{POP}; position: absolute; z-index: 3; right: calc(100% / 7 * 2 + 8px); top: 112px; width: 386px; padding: 7px"><div style="display: flex; align-items: center; gap: 10px; padding: 5px 4px 9px 9px"><h3 style="margin: 0; font-size: 15px; font-weight: 700">Friday, December 18</h3><span style="flex: 1; {MUT}">{len(FULL)} issues</span><button aria-label="Close" style="display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close", 14)}</button></div>{"".join(row_(i, n) for i, n in enumerate(FULL))}</div>'
    grid = monthgrid(p, dues, bands, now=TODAY.day, late_on=14, aim=None, opened=18, over=over)
    return screen("Calendar: a whole day", p, seen(p, "calendar", calendarbar(p, "December 2026", "Month") + f'<div style="flex: 1; min-height: 0; display: flex">{grid}{dateless(p, rows=(16, 25), n=2, gone=0)}</div>'))

# ------------------------------------------------ Timeline: week and quarter
# As LINES in yours.py. Day 0 is Sunday, December 6 in the week, and December 1 in the quarter. A bar ends at the end of its last day.
WEEKS = [("Claims and status", "--prog", -2, 19, .62, True, "Until December 24", [(21, 2, 9, {"late": "2 days late"}), (14, 5, 13), (15, 7, 13), (12, 8, 13, {"soft": True, "says": "began December 14"}), (28, 9, 14), (34, 9, 15), (35, 13, 16), (36, None, 17.5, {"says": "Due December 23, nobody has begun"})], 9),
         ("Phone app", "--rev", 21, 55, 0, False, "Until January 29", [], 0),
         ("Look and feel", "--merg", 12, 41, .2, True, "Until January 15", [(42, 3, 12), (26, 15, 23)], 0),
         ("GitHub", "--done", -4, 6, 1, False, "Finished on December 11", [], 0), ("Rooms", "--ask", 32, 90, 0, False, "From January 7", [], 0)]
NAMES = 375  # as wide as the longest title
def TimelineWeek(mode="Light"):
    p = Page()
    days = [(d + .1, (datetime.date(2026, 12, 6) + datetime.timedelta(d)).day) for d in range(25) if d != 10]
    heads = [("December 6", 0), ("December 13", 7), ("December 20", 14), ("December 27", 21)]
    grid = timegrid(p, WEEKS, 32, NAMES, now_=10.5, day=16, months_=heads, days=days, cuts=(7, 14, 21), wide=25.6)
    return screen("Timeline: weeks", p, sidebar(p, "list") + main(allhead(p) + views(p, "timeline") + timebar(p, "December 2026", "Week") + grid), mode=mode)
QUARTERS = [("Claims and status", "--prog", 3, 24, .62, False, '<span style="font-weight: 600; color: var(--prog)">1 issue is late</span>, until December 24', [], 0),
            ("Phone app", "--rev", 27, 60, 0, True, "Until January 29", [(18, 27, 38), (40, 35, 49), (41, None, 59.5, {"says": "Due January 29, nobody has begun"})], 6),
            ("Look and feel", "--merg", 17, 46, .2, True, "Until January 15", [(42, 8, 17), (26, 20, 32)], 0),
            ("GitHub", "--done", -4, 11, 1, False, "Finished on December 11", [], 0), ("Rooms", "--ask", 37, 102, 0, False, "Until March 12", [], 0),
            ("Canvas", "--merg", 90, 151, 0, False, "Until April 30", [], 0), ("Workbench", "--prog", 135, 230, 0, False, "Until July 18", [], 0)]
def TimelineQuarter():
    p = Page()
    heads = [("December 2026", 0), ("January", 31), ("February", 62), ("March", 90), ("April", 121), ("May", 151), ("June", 182)]
    grid = timegrid(p, QUARTERS, 4, NAMES, now_=15.5, day=16, months_=heads, days=[], cuts=(31, 62, 90, 121, 151, 182), wide=204.75)
    return screen("Timeline: a quarter and more", p, sidebar(p, "list") + main(allhead(p, "7 projects") + views(p, "timeline") + timebar(p, "December to June", "Quarter") + grid))

def TimelineSmall():
    """The month in the smallest window. The names keep their room, and there are fewer days."""
    p = Page()
    issues = [(21, 2, 9, {"late": "2 days late"}), (14, 5, 13), (15, 7, 13), (12, 8, 13, {"soft": True, "says": "began December 14"}), (28, 9, 14), (36, None, 17.5, {"says": "Due December 23"})]
    lines = [(*WEEKS[0][:6], "Until Dec 24", issues, 11)] + [(*l[:5], False, *l[6:]) for l in WEEKS[1:4]]
    grid = timegrid(p, lines, 11, 334, 10.5, 16, [("December 2026", 0), ("January", 26)], [(0, 6), (7, 13), (14, 20), (21, 27), (28, 3)], (7, 14, 21, 28), 35.7)
    return screen("Timeline, smallest window", p, sidebar(p, "list", True) + main(allhead(p) + views(p, "timeline", True) + timebar(p, "December 2026", "Month", "") + grid), True)

# ------------------------------------------------ Map: a piece that is too big
BOX = (176, 98)
BIG = {21: (28, 262, "chain"), 33: (244, 190, "chain"), 34: (460, 262, "chain"), 35: (676, 190, "chain"), 36: (892, 262, "chain"), "on": (1106, 294, "chain"),
       "WEB-12": (460, 62, ""), 23: (892, 118, ""), 19: (244, 334, ""), 17: (244, 478, ""), 16: (460, 406, ""), 25: (460, 550, ""), 28: (676, 372, ""), 12: (892, 420, "")}
BIGTIES = [(21, 33), (33, 34), (34, 35), (35, 36), (36, "on"), (21, 19), (21, 17), (19, 16), (17, 25), (34, 28), (28, 12), (35, 23), ("WEB-12", 35)]
HIDDEN_ = {16: 31, 25: 8, 12: 46, 23: 9}  # how many more hang on these
def onward(at, n):
    """The chain goes on where there is no room."""
    return f'<button style="position: absolute; left: {at[0]}px; top: {at[1] + 34}px; height: 30px; box-sizing: border-box; padding: 0 10px; border: 2px solid var(--acc); border-radius: 15px; background: var(--card); {SMALL}; font-weight: 700; white-space: nowrap">{n} more</button>'
def bigmap(p):
    w, h = BOX
    def face_(n):
        x, y, k = BIG[n]
        if n == "on": return onward((x, y), 6)
        if n == "WEB-12": return f'<a style="position: absolute; left: {x}px; top: {y}px; width: {w}px; height: {h}px; box-sizing: border-box; padding: 10px 12px; border: 1px solid var(--mut); border-radius: 10px; background: var(--card); --ko: var(--card); display: flex; flex-direction: column; gap: 5px"><span style="display: flex; align-items: center; gap: 6px; {SMALL}; {MUT}">{p.st("progress", 15)}WEB-12</span><span style="font-weight: 600; line-height: 1.25">Read the export file</span><span style="margin-top: auto; display: flex; align-items: center; gap: 5px; {SMALL}; {MUT}">{p.ic("folder", 14)}Team Website</span></a>'
        return ""
    more = "".join(f'<button aria-label="Draw the {c} that hang on NON-{n}" style="position: absolute; left: {BIG[n][0] + w - 84}px; top: {BIG[n][1] + h - 13}px; width: 72px; height: 26px; box-sizing: border-box; padding: 0; border: 1px solid var(--line); border-radius: 13px; background: var(--card); {SMALL}; font-weight: 600; color: var(--acc)">{c} more</button>' for n, c in HIDDEN_.items())
    acts = f'<div style="display: flex; align-items: center; gap: 11px; margin-top: 11px"><button style="{SEC}">Draw all of it</button>{grey("This can get slow.")}</div>'
    note = mapnote(p, "Longest chain, 11 steps", "512 issues hang together here. You see the longest chain, and two steps around it.", acts, 372)
    return mapbody(p, BIG, BIGTIES, (21, 33, 34, 35, 36), note, "96 more issues wait for nothing, and nothing waits for them.", BOX, face_, more)
def MapBig(mode="Light"):
    p = Page()
    extra = f'<span style="margin-left: 10px; display: inline-flex; align-items: center; gap: 9px; {MUT}">Longest by {seg(p, "Steps", "Steps", "Planned days")}</span>'
    return screen("Map: a piece that is too big", p, sidebar(p, "list") + main(allhead(p) + views(p, "map", extra=extra) + bigmap(p)), mode=mode)

def MapSmall():
    """The usual map in the smallest window: the first three steps, and how many come after them."""
    p = Page()
    spots = {21: (24, 190, "chain"), 33: (248, 118, "chain"), 34: (472, 190, "chain"), 19: (248, 242, ""), 14: (24, 326, ""), 17: (248, 366, "")}
    more = f'<button style="position: absolute; left: 576px; top: 273px; height: 26px; box-sizing: border-box; padding: 0 12px; border: 2px solid var(--acc); border-radius: 13px; background: var(--card); {SMALL}; font-weight: 700; white-space: nowrap">2 more</button>'
    note = mapnote(p, "Longest chain, 5 steps", "It begins with NON-21, and that one is stuck.").replace("top: 22px", "top: 16px")
    body = mapbody(p, spots, [(21, 33), (33, 34), (21, 19), (14, 17)], (21, 33, 34), note, "8 more issues wait for nothing, and nothing waits for them.", (190, 94), None, more)
    return screen("Map, smallest window", p, seen(p, "map", body, True), True)

# ------------------------------------------------ All four while they are empty
def ViewsEmpty():
    p = Page()
    say_ = {"table": ("No issues here yet", "Write down one thing that needs doing. You or an agent can pick it up.", f'<button style="{PRIM}">{p.ic("plus", 16)}New issue</button>'),
            "calendar": ("Nothing has a date yet", "5 issues have no date. Give one of them a day, and it stands here.", f'<button style="{SEC}">Show the 5 without a date</button>'),
            "timeline": ("Nothing to draw yet", "A bar goes from the day something begins to the day it is due. Give a project or an issue its dates.", f'<button style="{SEC}">Give a project its dates…</button>'),
            "map": ("Nothing waits for anything", "Sometimes one issue can only begin after another. Tie the two together, and a line shows it here.", f'<button style="{SEC}">Tie two issues together…</button>')}
    def one(k):
        head, t, act = say_[k]
        return f'<section aria-label="{k.capitalize()}, empty" style="min-width: 0; border: 1px solid var(--line); border-radius: 10px; background: var(--panel); --ko: var(--panel); display: flex; flex-direction: column">{views(p, k, True)}<div style="flex: 1; border-top: 1px solid var(--line); display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding-bottom: 14px"><span style="display: flex; margin-bottom: 9px; color: var(--acc)">{p.ic(k, 34)}</span><h2 style="margin: 0; font-size: 18px; font-weight: 700">{head}</h2><p style="margin: 5px 0 17px; max-width: 44ch; font-size: 15px; line-height: 1.5; {MUT}; text-wrap: balance">{t}</p>{act}</div></section>'
    head = '<h1 style="margin: 0; font-size: 22px; line-height: 1.2; font-weight: 700">Table, calendar, timeline and map while they are empty</h1>'
    return wrap("The four views while they are empty", f'<main style="flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 20px">{head}<div style="flex: 1; min-height: 0; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; gap: 22px">{"".join(map(one, say_))}</div></main>', p, 1440, 900,
                "box-sizing: border-box; height: 100vh; overflow: hidden; padding: 28px 32px; display: flex; flex-direction: column")

# name: (title on the canvas, how it is drawn, small)
VW = [
 [("TableColumns", "Table: choosing its columns", TableColumns, False), ("TableCell", "Table: one cell for several issues", TableCell, False)],
 [("CalendarWeek", "Calendar: a week", CalendarWeek, False), ("CalendarDay", "Calendar: “12 more” opened to the whole day", CalendarDay, False), ("CalendarWeekDark", "Calendar: a week, dark", lambda: CalendarWeek(mode="Dark"), False), ("CalendarWeekSmall", "Calendar: a week, smallest window", lambda: CalendarWeek(True), True)],
 [("TimelineWeek", "Timeline: weeks", TimelineWeek, False), ("TimelineQuarter", "Timeline: a quarter and more", TimelineQuarter, False), ("TimelineWeekDark", "Timeline: weeks, dark", lambda: TimelineWeek("Dark"), False), ("TimelineSmall", "Timeline, smallest window", TimelineSmall, True)],
 [("MapBig", "Map: a piece that is too big, and an issue of another team", MapBig, False), ("MapBigDark", "Map: a piece that is too big, dark", lambda: MapBig("Dark"), False), ("MapSmall", "Map, smallest window", MapSmall, True)],
 [("ViewsEmpty", "Table, calendar, timeline and map while they are empty", ViewsEmpty, False)],
]
