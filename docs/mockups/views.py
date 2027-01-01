"""Stage 4, what `yours.py` left open (set views): the table with its columns and with several rows changed at once, the week and
one whole day in the calendar, week and quarter in the timeline, a map that is too big, and all four while they are empty; snooze,
reactions, a folder of favorites, fields of one's own; and the small window from any app with its keys.
The parts are those of `yours.py`. In these drawings today is Wednesday, December 16, 2026."""
import datetime
from kit import *
from accounts import settings
from board import issue_link
from chats import SMALL
from daily import CARET, DOWN, page, seg, switch
from day import choices
from issue import act, activity, facts, happened, issue14, issue17, means, merino, prop, pull, small_, subs, ties, top_, value, whole, crumb, files
from needs_you import desktop
from rest import saved
from routing import INFO, named, told
from screens import MUT
from settings_list import general_body, settings_frame
from teams import GRIP, adding, dot, more, row
from yours import HAS_, HELPS, KIND, NAME, TITLES, CSS, allhead, calendarbar, dateless, found, mapbody, mapnote, monthgrid, presses, quickprops, quickwindow, screen, seen, tablebody, tabrow, these, timebar, timegrid, viewpage, views, withfavorites

TODAY = datetime.date(2026, 12, 16)
assert TODAY.strftime("%A") == "Wednesday"
ENDS = "January 29"  # when Claims and status is to be finished. This and the other days and shares of the projects are those of the roadmap in planning.py
TITLES[45] = TITLES[25]  # the same issue with another number: 25 is taken in the Inbox
grey = lambda t: f'<span style="{SMALL}; {MUT}">{t}</span>'
line_ = '<div style="margin: 6px 4px; border-top: 1px solid var(--line)"></div>'

# ------------------------------------------------ Table: its columns, and one cell for several rows
ROWS = [("progress", [(21, "Dec 14", "A lot", 12, True), (14, "Dec 18", "Some", 6, False), (15, "Dec 18", "", 4, True), (34, "Dec 20", "Some", 3, False), (33, "Dec 20", "A little", 2, False)]),
        ("review", [(12, "Dec 18", "Some", 5, True), (28, "Dec 19", "A lot", 8, False), (9, "Dec 20", "A little", 3, True)]),
        ("todo", [(23, "Dec 14", "Some", 2, False), (13, "Dec 17", "A lot", 9, True), (37, "Dec 20", "A little", 4, False), (35, "Dec 21", "A lot", 2, True), (36, "Dec 23", "Some", 1, True), (17, "Dec 28", "A lot", 4, False), (19, "", "Some", 3, False)])]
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
WEEK = {14: [21, 23], 15: [20], 16: [3], 17: [13], 18: [14, 15, 12], 19: [28]}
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
    band = f'<span style="position: absolute; top: 7px; left: 0; right: 0; height: 24px; box-sizing: border-box; padding: 0 10px; display: flex; align-items: center; gap: 7px; background: color-mix(in srgb, var(--prog) 16%, var(--panel)); {SMALL}; font-weight: 600; white-space: nowrap">{wave("--prog", 15)}Claims and status, until {ENDS}</span>'
    grid = "display: grid; grid-template-columns: repeat(7, minmax(0, 1fr))"
    return f'<div role="grid" aria-label="December 13 to 19, 2026" style="flex: 1; min-width: 0; display: flex; flex-direction: column{"" if small else "; border-right: 1px solid var(--line)"}"><div role="row" style="{grid}">{heads}</div><div role="row" style="position: relative; flex: 1; min-height: 0; {grid}">{cols}{band}</div></div>'
def CalendarWeek(small=False, mode="Light"):
    p = Page()
    bar = calendarbar(p, "December 13 to 19", "Week")
    if small: bar = bar.replace("</span></div>", f'</span><button style="{SEC}; height: 28px; margin-left: auto; {SMALL}">11 late or without a date</button></div>') if bar.endswith("</span></div>") else bar
    side = "" if small else dateless(p, rows=(19, 16, 45), n=9, gone=0)
    return screen("Calendar: a week", p, seen(p, "calendar", bar + f'<div style="flex: 1; min-height: 0; display: flex">{weekgrid(p, small)}{side}</div>', small), small, mode=mode)

FULL = [14, 15, 12, 28, 34, 33, 9, 6, 37, 35, 36, 17, 13, 19]  # what is due on December 18
def CalendarDay():
    """A day with more than fits. "12 more" opens all of it."""
    p = Page()
    dues = {1: [22], 3: [24], 7: [32], 10: [30], 11: [29], 14: [21, 23], 15: [20], 16: [3], 18: FULL}
    bands = {0: [(0, 7, 0, "Claims and status")], 1: [(0, 7, 0, "")], 2: [(0, 7, 0, "")], 3: [(0, 7, 0, "")], 4: [(0, 7, 0, f"Claims and status, until {ENDS}")], 5: [(0, 7, 0, "")]}
    def row_(i, n):
        face = HAS_.get(n)
        return f'<a {issue_link(n)} style="display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 9px; border-radius: 7px{"; background: var(--sel); --ko: var(--sel)" if i == 0 else ""}">{p.st(KIND(n), 16)}<span style="flex: 1; min-width: 0; font-weight: 500; white-space: nowrap">{NAME(n)}</span>{p.av(face, 20) if face else ""}</a>'
    over = f'<div role="dialog" aria-label="Friday, December 18" style="{POP}; position: absolute; z-index: 3; right: calc(100% / 7 * 2 + 8px); top: 112px; width: 386px; padding: 7px"><div style="display: flex; align-items: center; gap: 10px; padding: 5px 4px 9px 9px"><h3 style="margin: 0; font-size: 15px; font-weight: 700">Friday, December 18</h3><span style="flex: 1; {MUT}">{len(FULL)} issues</span><button aria-label="Close" style="display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close", 14)}</button></div>{"".join(row_(i, n) for i, n in enumerate(FULL))}</div>'
    grid = monthgrid(p, dues, bands, now=TODAY.day, late_on=14, aim=None, opened=18, over=over)
    return screen("Calendar: a whole day", p, seen(p, "calendar", calendarbar(p, "December 2026", "Month") + f'<div style="flex: 1; min-height: 0; display: flex">{grid}{dateless(p, rows=(16, 45), n=2, gone=0)}</div>'))

# ------------------------------------------------ Timeline: week and quarter
# As LINES in yours.py. Day 0 is Sunday, December 6 in the week, and December 1 in the quarter. A bar ends at the end of its last day.
WEEKS = [("Claims and status", "--prog", -48, 55, .61, True, f"Until {ENDS}", [(21, 2, 9, {"late": "2 days late"}), (14, 5, 13), (15, 7, 13), (12, 8, 13, {"soft": True, "says": "began December 14"}), (28, 9, 14), (34, 9, 15), (35, 13, 16), (36, None, 17.5, {"says": "Due December 23, nobody has begun"})], 9),
         ("Phone app", "--rev", 43, 97, 0, False, "Until March 12", [], 0),
         ("Look and feel", "--merg", -6, 51, .64, True, "Until January 25", [(42, 3, 12), (26, 15, 23)], 0),
         ("GitHub", "--done", -4, 6, 1, False, "Finished on December 11", [], 0), ("Rooms", "--ask", 32, 90, 0, False, "From January 7", [], 0),
         ("Canvas", "--merg", 85, 146, 0, False, "From March 1", [], 0), ("Workbench", "--prog", 130, 225, 0, False, "From April 15", [], 0)]
NAMES = 375  # as wide as the longest title
MANY = f"{len(WEEKS)} projects"  # two of them belong to no goal of the roadmap
def TimelineWeek(mode="Light"):
    p = Page()
    days = [(d + .1, (datetime.date(2026, 12, 6) + datetime.timedelta(d)).day) for d in range(25) if d != 10]
    heads = [("December 6", 0), ("December 13", 7), ("December 20", 14), ("December 27", 21)]
    grid = timegrid(p, WEEKS, 32, NAMES, now_=10.5, day=16, months_=heads, days=days, cuts=(7, 14, 21), wide=25.6)
    return screen("Timeline: weeks", p, sidebar(p, "list") + main(allhead(p, MANY) + views(p, "timeline") + timebar(p, "December 2026", "Week") + grid), mode=mode)
QUARTERS = [("Claims and status", "--prog", -43, 60, .61, False, f'<span style="font-weight: 600; color: var(--prog)">2 issues are late</span>, until {ENDS}', [], 0),
            ("Phone app", "--rev", 48, 102, 0, True, "Until March 12", [(18, 48, 67), (40, 60, 86), (41, None, 101.5, {"says": "Due March 12, nobody has begun"})], 6),
            ("Look and feel", "--merg", -1, 56, .64, True, "Until January 25", [(42, 8, 17), (26, 20, 32)], 0),
            ("GitHub", "--done", -4, 11, 1, False, "Finished on December 11", [], 0), ("Rooms", "--ask", 37, 102, 0, False, "Until March 12", [], 0),
            ("Canvas", "--merg", 90, 151, 0, False, "Until April 30", [], 0), ("Workbench", "--prog", 135, 230, 0, False, "Until July 18", [], 0)]
def TimelineQuarter():
    p = Page()
    heads = [("December 2026", 0), ("January", 31), ("February", 62), ("March", 90), ("April", 121), ("May", 151), ("June", 182)]
    grid = timegrid(p, QUARTERS, 4, NAMES, now_=15.5, day=16, months_=heads, days=[], cuts=(31, 62, 90, 121, 151, 182), wide=204.75)
    return screen("Timeline: a quarter and more", p, sidebar(p, "list") + main(allhead(p, MANY) + views(p, "timeline") + timebar(p, "December to June", "Quarter") + grid))

def TimelineSmall():
    """The month in the smallest window. The names keep their room, and there are fewer days."""
    p = Page()
    issues = [(21, 2, 9, {"late": "2 days late"}), (14, 5, 13), (15, 7, 13), (12, 8, 13, {"soft": True, "says": "began December 14"}), (28, 9, 14), (36, None, 17.5, {"says": "Due December 23"})]
    lines = [(*WEEKS[0][:6], "Until Jan 29", issues, 9)] + [(*l[:5], False, *l[6:]) for l in WEEKS[1:4]]
    grid = timegrid(p, lines, 11, 334, 10.5, 16, [("December 2026", 0), ("January", 26)], [(0, 6), (7, 13), (14, 20), (21, 27), (28, 3)], (7, 14, 21, 28), 35.7)
    return screen("Timeline, smallest window", p, sidebar(p, "list", True) + main(allhead(p, MANY) + views(p, "timeline", True) + timebar(p, "December 2026", "Month", "") + grid), True)

# ------------------------------------------------ Map: a piece that is too big
BOX = (176, 98)
BIG = {21: (28, 262, "chain"), 33: (244, 190, "chain"), 34: (460, 262, "chain"), 35: (676, 190, "chain"), 36: (892, 262, "chain"), "on": (1106, 294, "chain"),
       "WEB-12": (460, 62, ""), 23: (892, 118, ""), 19: (244, 334, ""), 17: (244, 478, ""), 16: (460, 406, ""), 45: (460, 550, ""), 28: (676, 372, ""), 12: (892, 420, "")}
BIGTIES = [(21, 33), (33, 34), (34, 35), (35, 36), (36, "on"), (21, 19), (21, 17), (19, 16), (17, 45), (34, 28), (28, 12), (35, 23), ("WEB-12", 35)]
HIDDEN_ = {16: 31, 45: 8, 12: 46, 23: 9}  # how many more hang on these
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
    return screen("Map: a piece that is too big", p, sidebar(p, "list") + main(allhead(p, MANY) + views(p, "map", extra=extra) + bigmap(p)), mode=mode)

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

# ------------------------------------------------ Snooze: an issue is out of sight until a day, or until something happens on it
BACK = "Monday, December 21"
def Snooze(mode="Light"):
    """Until when. It opens from the menu of the issue, or with H."""
    p = Page()
    rows = [("Later today", "5:00 PM"), ("Tomorrow", "Thu, 8:00 AM"), ("Monday", "Dec 21, 8:00 AM"), ("Pick a day…", "")]
    pop = f'''<div role="dialog" aria-label="Snooze NON-17" style="{POP}; position: absolute; z-index: 4; right: 0; top: 36px; width: 322px; padding: 7px; font-size: 14px; line-height: 1.4"><div style="display: flex; align-items: center; justify-content: space-between; padding: 5px 7px 8px 9px"><h3 style="margin: 0; font-size: 15px; font-weight: 700">Snooze NON-17 until</h3>{kbd("H")}</div>{choices(p, rows, on=2)}{line_}{choices(p, [("No date", "Until you wake it")])}
<p style="margin: 7px 3px 0; padding: 10px 6px 5px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.5; {MUT}">If something happens on it, it comes back early, and your Inbox says why.</p></div>'''
    return page("Snoozing an issue", p, issue17(p, over=pop), mode=mode)
def SnoozeSmall():
    """An agent has the issue, so it asks first."""
    p = Page()
    ask = f'<div role="alertdialog" aria-label="Snooze NON-14 until Monday?" style="{POP}; position: absolute; z-index: 4; right: 0; top: 36px; width: 344px; padding: 15px 17px 17px; font-size: 14px"><h3 style="margin: 0; font-size: 16px; line-height: 1.3; font-weight: 700">Snooze NON-14 until Monday?</h3><p style="margin: 9px 0 0; display: flex; gap: 10px; line-height: 1.5">{p.av("Merino", 22)}<span><strong>Merino has it.</strong> Its claim ends, and what it found out stays with the issue. Merino is told at its next step.</span></p><div style="margin-top: 14px; display: flex; gap: 8px"><button style="{PRIM}">End the claim and snooze</button><button style="{SEC}">Leave it</button></div></div>'
    return page("Snoozing an issue that an agent has", p, issue14(p, True, menu=ask, when="December 18"), True)
def moonbar(p):
    return f'<div role="status" style="margin: 4px 0 6px; max-width: 720px; box-sizing: border-box; display: flex; align-items: center; gap: 13px; padding: 11px 11px 11px 15px; border-radius: 10px; background: var(--well); --ko: var(--well)"><span style="display: flex; color: var(--acc)">{p.ic("moon", 21)}</span><p style="margin: 0; flex: 1; min-width: 0; line-height: 1.45"><strong style="font-size: 15px">Snoozed until {BACK}</strong><br><span style="{MUT}">It comes back at 8:00 AM, or as soon as something happens on it.</span></p><button style="{SEC}">Change…</button><button style="{PRIM}">Wake it</button></div>'
def Snoozed():
    """How it looks while it is put away. Its status is what it was."""
    p = Page()
    until = prop("Snoozed", value(p.ic("moon", 16) + "Until December 21"))
    body = issue17(p, bar=moonbar(p), talk=[small_(p, "Fred", f"You snoozed it until {BACK}", "2:20 PM")], more=[until], says=("No agent is offered it now", "From Monday on, agents find it again when they ask what they could do."))
    return page("An issue that is snoozed", p, body)
ASLEEP = [("todo", [(17, "Until Monday, December 21"), (36, "Until Wednesday, December 23"), (13, "Until you wake it"), (16, "Until you wake it")]), ("backlog", [(45, "Until Monday, January 4")])]
def SnoozedList():
    """A filter shows them, also only them."""
    p = Page()
    def one(n, until, here):
        wake = f'<button style="{SEC}; height: 28px; padding: 0 11px; {SMALL}">Wake it</button>'
        return f'<a {issue_link(n)} style="display: flex; align-items: center; gap: 12px; min-height: 44px; box-sizing: border-box; padding: 4px 18px; border-bottom: 1px solid var(--line){"; background: var(--well); --ko: var(--well)" if here else ""}">{p.pri(TITLES[n][1])}<span style="width: 58px; {SMALL}; {MUT}">NON-{n}</span>{p.st(KIND(n))}<span style="flex: 1; min-width: 0; font-weight: 500">{NAME(n)}</span><span style="display: flex; align-items: center; gap: 7px; width: 232px; {SMALL}; {MUT}">{p.ic("moon", 15)}{until}</span>{wake}</a>'
    group_ = lambda st, rows, first: f'<section><h2 style="--ko: var(--well); margin: 0; display: flex; align-items: center; gap: 9px; height: 36px; padding: 0 18px; background: var(--well); font-size: 14px; font-weight: 600">{p.st(st)}{STAT[st][0]}<span style="font-weight: 400; {MUT}">{len(rows)}</span></h2>{"".join(one(n, u, first and i == 1) for i, (n, u) in enumerate(rows))}</section>'
    chip_ = f'<span style="--ko: var(--card); display: inline-flex; align-items: center; height: 30px; box-sizing: border-box; border: 1px solid var(--line); border-radius: 7px; background: var(--card); {SMALL}"><span style="display: inline-flex; align-items: center; gap: 6px; padding: 0 3px 0 9px; white-space: nowrap">{p.ic("moon", 15)}<span><span style="{MUT}">Show</span> <span style="font-weight: 600">only what is snoozed</span></span></span><button aria-label="Take this filter off" style="width: 26px; height: 28px; display: grid; place-items: center; padding: 0; border: 0; background: none; {MUT}">{p.ic("close", 13)}</button></span>'
    bar = f'<div style="display: flex; align-items: center; gap: 8px; padding: 0 18px 11px">{chip_}<button style="height: 30px; padding: 0 6px; border: 0; background: none; {SMALL}; font-weight: 600; color: var(--acc)">Show all</button><span style="margin-left: auto; {SMALL}; {MUT}">5 of 23 issues</span></div>'
    body = "".join(group_(st, rows, i == 0) for i, (st, rows) in enumerate(ASLEEP))
    return screen("Issues that are snoozed", p, seen(p, "list", bar + f'<div style="flex: 1; min-height: 0; overflow: hidden">{body}</div>'))

# ------------------------------------------------ Reactions
I.update({"smile": dict(body=["M12.300 3.900c4.700-.1 8.100 3.600 8 8.200-.1 4.700-3.700 8.200-8.300 8.100-4.600-.1-8.100-3.500-8-8.200.1-4.600 3.600-8 8.300-8.100z"], det=["M8.900 9.700l.1.300", "M15.200 9.600l.1.300", "M8.200 13.900c1.900 2.600 5.700 2.700 7.700.1"])})
NEAR = ["👍", "❤️", "🎉", "😄", "👀", "🙏"]  # one press away
NAMED_ = ["Thumbs up", "Red heart", "Party popper", "Smiling face", "Eyes", "Folded hands"]
def reacted(p, *marks, opened=""):
    """What you put under a comment. A press on one takes it back. Only the owner reacts, so there is no number."""
    pill = lambda e: f'<button aria-pressed="true" aria-label="{NAMED_[NEAR.index(e)] if e in NEAR else e}, take it back" style="display: grid; place-items: center; width: 40px; height: 28px; padding: 0; border: 1px solid var(--acc); border-radius: 14px; background: var(--soft); font-size: 15px; line-height: 1">{e}</button>'
    look = "background: var(--sel); --ko: var(--sel)" if opened else "background: none"
    plus = f'<span style="position: relative"><button aria-label="Add a reaction" {"aria-expanded=" + chr(34) + "true" + chr(34) if opened else ""} style="display: grid; place-items: center; width: 40px; height: 28px; padding: 0; border: 1px solid var(--line); border-radius: 14px; {look}; {MUT}">{p.ic("smile", 17)}</button>{opened}</span>'
    return f'<div style="display: flex; gap: 6px; margin-top: 9px">{"".join(map(pill, marks))}{plus}</div>'
def Reactions():
    """Six are one press away. All others are found by their name."""
    p = Page()
    quick = "".join(f'<button aria-label="{t}" style="display: grid; place-items: center; height: 42px; padding: 0; border: 0; border-radius: 9px; background: none; font-size: 24px; line-height: 1">{e}</button>' for e, t in zip(NEAR, NAMED_))
    one = lambda e, t, on=False: menuline(f'<span style="width: 26px; font-size: 21px; line-height: 1; text-align: center">{e}</span>', t, kbd("Enter") if on else "", on=on, extra="min-height: 36px")
    pop = f'<div role="dialog" aria-label="Add a reaction" style="{POP}; position: absolute; z-index: 3; left: 0; bottom: calc(100% + 7px); width: 316px; padding: 8px; font-size: 14px; color: var(--ink)"><div style="display: grid; grid-template-columns: repeat(6, 1fr)">{quick}</div><div style="display: flex; align-items: center; gap: 9px; height: 36px; margin: 7px 0 6px; padding: 0 10px; border: 1px solid var(--acc); border-radius: 8px">{p.ic("search", 16, MUT)}<span role="textbox" aria-label="Find another one by its name">sheep{CARET}</span></div>{one("🐑", "Ewe", True)}{one("🐏", "Ram")}<p style="margin: 7px 3px 0; padding: 9px 6px 3px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.45; {MUT}">A reaction is only a sign. It answers no question and accepts no work.</p></div>'
    items = happened(p)
    def under(who_, words, what):
        at = [i for i, x in enumerate(items) if words in x]
        assert len(at) == 1 and items[at[0]].endswith("</div></div></li>"), f"Look for the comment of {who_} in happened() of issue.py."
        items[at[0]] = items[at[0]][:-len("</div></li>")] + what + "</div></li>"
    under("Distaff", "Distaff let it go, and left a handoff", reacted(p, "🙏"))
    under("Merino", "The app can close halfway now", reacted(p, "🎉", opened=pop))
    left = [top_(p, False, 14), means(p, False), subs(p), ties(p), files(p), activity(p, items)]
    right = [merino(p, False), facts(p, False, when="December 18"), f'<section>{pull(p, 33, "Draft", [])}</section>']
    return page("Reactions", p, sidebar(p, "board") + main(whole(p, crumb(p, 14, NAME(14)), left, right, False, True)))

# ------------------------------------------------ A favorite goes into a folder
def FavoriteFolder():
    """A page is dragged from one folder of favorites into another one. The page beside it is a saved view as it was saved."""
    p = Page()
    side = withfavorites(p, on="view")
    a = side.index("How claims work"); a = side.rindex("<a ", 0, a); gone = side[a:side.index("</a>", a)]
    side = side.replace(gone, gone.replace('style="', 'style="opacity: .4; ', 1), 1)
    b = side.index("Ideas for later"); b = side.rindex("<a ", 0, b); into = side[b:side.index("</a>", b)]
    side = side.replace(into, into.replace('style="', 'style="background: var(--soft); --ko: var(--soft); box-shadow: inset 0 0 0 2px var(--acc); ', 1), 1)
    held = f'<div style="position: absolute; z-index: 3; left: 88px; top: 462px; display: flex; align-items: center; gap: 9px; height: 34px; padding: 0 13px 0 10px; border: 1px solid var(--acc); border-radius: 8px; background: var(--card); --ko: var(--card); box-shadow: 0 12px 28px rgba(10, 14, 20, .26); font-weight: 500; transform: rotate(-2deg)">{p.ic("docs", 17, "color: var(--rev)")}How claims work</div>'
    note = f'<div role="status" style="position: absolute; z-index: 3; left: 88px; top: 506px; padding: 6px 11px; border-radius: 7px; background: var(--ink); color: var(--card); {SMALL}; font-weight: 600">Into “Ideas for later”</div>'
    return screen("Pinned, moving an item to another folder", p, side + main(viewpage(p, False)) + held + note)

# ------------------------------------------------ Fields of one's own
# icon, name, kind, what it can be, on how many issues, agents may fill it in
FIELDS = [("tag", "How much it helps", "One choice", "A lot, Some, A little", 14, True), ("number", "Hours saved", "Number", "", 15, True), ("todo", "Show me first", "Yes or no", "", 7, False),
          ("link", "Where to read more", "Link", "", 4, True), ("text", "Who asked for it", "Text", "", 3, False)]
def TeamFields():
    p = Page()
    tabs = [("general", "General", "TeamGeneral.dc.html"), ("statuses", "Statuses", "TeamStatuses.dc.html"), ("labels", "Labels", "TeamLabels.dc.html"), ("proof", "Proof", "TeamProof.dc.html"), ("github", "GitHub", "TeamGitHub.dc.html"), ("fields", "Own fields", "TeamFields.dc.html")]
    def one(i, ic, t, kind, of, n, may):
        flip_ = switch(may, "").replace('role="switch"', f'role="switch" aria-label="Agents may fill in {t}"', 1)
        what = kind + (f": {of}" if of else "")
        return row(f'{GRIP}{p.ic(ic, 18, "color: var(--acc)")}<span style="flex: 1; min-width: 0; line-height: 1.4"><span style="font-weight: 600">{t}</span><br><span style="{SMALL}; {MUT}">{what}</span></span><a href="FlagsList.dc.html" style="width: 76px; {SMALL}; text-align: right; {MUT}">{n} issues</a><span style="width: 128px; display: flex; justify-content: center">{flip_}</span>{more(p)}', 58, i == 0)
    head = f'<div style="display: flex; justify-content: flex-end; padding: 0 57px 6px 0; {SMALL}; {MUT}"><span style="width: 128px; text-align: center">Agents may fill it in</span></div>'
    body = settings("Fields that you add yourself.<br>Every issue of Nonlinear gets them, and they show in filters and in the table.", [one(i, *x) for i, x in enumerate(FIELDS)] + [adding(p, "Add a field")], "An agent never writes over something that you filled in.<br>A field keeps its kind: if you want another kind, add a new field.", False)
    body = body.replace('<ul style="list-style: none; margin: 0; padding: 0; border: 1px', head + '<ul style="list-style: none; margin: 0; padding: 0; border: 1px', 1)
    return page("A team’s own fields", p, sidebar(p, "team") + main(pagehead("Settings of Nonlinear", "fields", tabs) + body))
def IssueFields(mode="Light"):
    """On the issue they stand by themselves, below what every issue has."""
    p = Page()
    opts = "".join(menuline(dot(c), t, kbd(str(i + 1)), on=i == 0) for i, (t, c) in enumerate(HELPS.items()))
    pop = f'<div role="listbox" aria-label="How much it helps" style="{POP}; position: absolute; z-index: 3; right: calc(100% + 12px); top: 0; width: 230px"><p style="margin: 0; padding: 4px 9px 7px; font-weight: 700">How much it helps</p>{opts}{line_}{menuline(p.ic("close", 14, MUT), "Leave it empty")}</div>'
    by = f'<span style="display: inline-flex; align-items: center; gap: 6px; margin-left: 4px; {SMALL}; font-weight: 400; {MUT}">{p.av("Shetland", 18)}by Shetland</span>'
    q = lambda t, v, over="": prop(t, v, over, 126)
    empty = lambda t: value(t, empty=True)
    rows = [q("How much it helps", value("Pick one", True, True), pop), q("Hours saved", value("4" + by)), q("Show me first", f'<span style="display: flex; align-items: center; min-height: 28px">{tick(p, True)}</span>'), q("Where to read more", value('<span style="text-decoration: underline">How claims work</span>')), q("Who asked for it", empty("Empty"))]
    own = f'<section style="padding: 15px 0 12px; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line)"><h2 style="margin: 0 0 5px; font-size: 14px; font-weight: 700">Own fields</h2><dl style="margin: 0">{"".join(rows)}</dl></section>'
    starts = prop("Starts on", value(p.ic("calendar", 16) + "December 21"))
    return page("An issue with fields of your own", p, issue17(p, more=[starts], below=own), mode=mode)

# ------------------------------------------------ Tabs in the smallest window
def TabsSmall():
    from daily import boardbody
    p = Page()
    mark = f'<span style="display: flex; color: var(--rev)">{p.ic("docs", 17)}</span>'
    tabs_ = tabrow(p, [(wave("--prog", 18), "Claims and status", True), (mark, "How claims work")])
    panel = main(projhead(p, "issues", True) + views(p, "board", True) + boardbody(p, True)).replace("margin: 8px 8px 8px 0", "margin: 0 8px 8px 0", 1)
    return screen("Tabs, smallest window", p, sidebar(p, "board", True) + f'<div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column">{tabs_}{panel}</div>', True)

# ------------------------------------------------ From any app: the small window, and its keys
QUICK = ("⇧", "⌥", "⌘", "N")
def sheet(p, title_, cards, cols, rows, mode="Light", ground="var(--side)"):
    head = f'<h1 style="margin: 0; font-size: 22px; line-height: 1.2; font-weight: 700">{title_}</h1>'
    grid = f'<div style="flex: 1; min-height: 0; display: grid; grid-template-columns: repeat({cols}, minmax(0, 1fr)); {rows}; gap: 30px 32px">{"".join(cards)}</div>'
    return wrap(title_, f'<main style="flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 26px">{head}{grid}</main>', p, 1440, 900, f"box-sizing: border-box; height: 100vh; overflow: hidden; padding: 34px 44px; display: flex; flex-direction: column; background: {ground}", mode=mode, extra_css=CSS)
def QuickStates(mode="Light"):
    p = Page()
    face = desktop(p)[3]
    win = lambda words_, *parts: quickwindow(face, words_, *parts, place="width: 640px")
    empty = win(f'{CARET}<span style="margin-left: 3px; {MUT}; font-weight: 500">What is it about?</span>', quickprops(p), presses((["Esc"], "Close it"), last=(QUICK, "Opens and closes it")))
    look = win(f"linear labels{CARET}", quickprops(p), these(found(p, 34, True) + found(p, 21)), presses((["Enter"], "Open NON-34"), (["↑"], "Back to your words"), last=(["Esc"], "Keep it for later")))
    done = win('NON-65 is added', f'<p style="margin: -6px 0 0; padding: 0 20px 20px 67px; font-size: 15px; line-height: 1.5; {MUT}">A card jumps when I drag it fast. Nobody has it yet.</p>').replace(face(34), f'<span style="flex: none; width: 34px; display: grid; place-items: center">{p.st("done", 30)}</span>', 1)
    kept = f'<div role="alert" style="margin: 0 14px 14px; padding: 12px 12px 13px 15px; border-radius: 10px; background: var(--soft); --ko: var(--soft); display: flex; align-items: center; gap: 12px"><span style="display: flex; align-self: flex-start; padding-top: 1px; color: var(--stuck)">{p.st("stuck", 20)}</span><p style="margin: 0; flex: 1; line-height: 1.45"><strong>This isn’t saved yet.</strong><br>The disk of this Mac is full. Your words stay here.</p><button style="{SEC}">Copy it</button><button style="{PRIM}">Try again</button></div>'
    failed = win("A card jumps when I drag it fast", quickprops(p), kept)
    card = lambda t, note, w: f'<section style="min-width: 0; display: flex; flex-direction: column; gap: 13px"><p style="margin: 0; line-height: 1.45"><strong style="font-size: 16px">{t}</strong><br><span style="{MUT}">{note}</span></p>{w}</section>'
    return sheet(p, "The small window, from any app", [card("Just opened", "It is over whatever you are doing, and you can type at once.", empty), card("Finding an old one", "Type a few words. An arrow key goes to what was found.", look),
        card("Added", "You see this for a moment. Then it closes, and you are back where you were.", done), card("It couldn’t be saved", "Nothing that you typed is lost.", failed)], 2, "grid-template-rows: 1fr 1fr", mode, "var(--sel)")

def bigkeys(*keys): return '<span style="display: inline-flex; gap: 8px">' + "".join(f'<kbd style="box-sizing: border-box; min-width: 46px; height: 46px; padding: 0 12px; display: grid; place-items: center; border: 1px solid var(--line); border-bottom-width: 3px; border-radius: 10px; background: var(--card); font: inherit; font-size: 21px; font-weight: 600">{k}</kbd>' for k in keys) + "</span>"
def KeysChoose():
    """After the keys were picked, they have to arrive once."""
    p = Page()
    inner = f'''<div style="padding: 24px 26px 22px"><h2 style="margin: 0; font-size: 20px; font-weight: 700">Quick-Add shortcut</h2><p style="margin: 5px 0 0; font-size: 15px; line-height: 1.5; {MUT}">It opens a small window over any app, for a new issue.</p>
<div style="margin: 20px 0 0; padding: 26px 20px 24px; border-radius: 12px; background: var(--well); --ko: var(--well); text-align: center">{bigkeys(*QUICK)}<p role="status" style="margin: 17px 0 0; font-size: 17px; font-weight: 700">Now press it once</p><p style="margin: 3px 0 0; {MUT}">So you know that it arrives. Another app could be using it.</p></div></div>
<div style="display: flex; align-items: center; gap: 8px; padding: 14px 20px; border-top: 1px solid var(--line)"><button style="{SEC}">Choose other keys…</button><span style="flex: 1"></span><button style="{SEC}">Cancel</button><button style="{SEC}">Leave it off</button></div>'''
    body = settings_frame(p, "prefs", "general", "General", general_body(p), right=saved(p))
    return page("Choosing the keys for a new issue", p, body + veil(dialog("Quick-Add shortcut", 520, inner), 190))
KEYS_INFO = {"VoiceOver": "The part of the Mac that reads out loud what is on the screen, for people who can’t see it well. You turn it on in the Mac’s own settings."}
assert all(len(t) <= 240 for t in KEYS_INFO.values())
def _told(draw):
    """The text is there only while the drawing is made. An i is numbered by its place, and the other drawings keep theirs."""
    def run():
        INFO.update(KEYS_INFO)
        try: return draw()
        finally:
            for t in KEYS_INFO: del INFO[t]
    return told(run)
def KeysAnswers():
    """What it can say to the keys that somebody presses."""
    p = Page()
    def card(keys_, mark, head, t, *acts):
        return f'<li style="flex: 1; display: flex; align-items: center; gap: 22px; padding: 0 28px{"; border-top: 1px solid var(--line)" if head != "It works" else ""}"><span style="flex: none; width: 240px">{bigkeys(*keys_)}</span><div style="flex: 1; min-width: 0"><h2 style="margin: 0; display: flex; align-items: center; gap: 9px; font-size: 17px; font-weight: 700">{mark}{head}</h2><p style="margin: 3px 0 0 29px; max-width: 52ch; font-size: 15px; line-height: 1.5; text-wrap: pretty">{t}</p></div><div style="flex: none; display: flex; gap: 8px">{"".join(acts)}</div></li>'
    b = lambda t, first=False: f'<button style="{PRIM if first else SEC}">{t}</button>'
    no, hm = p.ic("blocked", 20, MUT), p.ic("away", 20, "color: var(--prog)")
    cards = [card(QUICK, p.st("done", 20), "It works", "From now on it opens the small window, whichever app is in front.", b("Done", True)),
             card(QUICK, hm, "It didn’t arrive", "15 seconds are over. Another app may be using these keys.", b("Try again"), b("Choose other keys…")),
             card(("⌘", "Space"), no, "These keys are taken", "The Mac or another app has them already.", b("Choose other keys…")),
             card(("⌃", "⌥", "N"), hm, named("VoiceOver uses these keys", "VoiceOver"), "If you never use VoiceOver, you can take them all the same.", b("Choose other keys…"), b("Use them anyway")),
             card(("⇧", "N"), no, "One key is missing", "Add ⌘ or ⌃. Without one of them you could no longer type this letter.", b("Choose other keys…")),
             card(("⏯",), no, "Not with a key for sound", "To listen for it, Nonlinear would need a strong permission of the Mac. It never asks for that.", b("Choose other keys…"))]
    rows = f'<ul style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 12px; background: var(--card); --ko: var(--card); display: flex; flex-direction: column">{"".join(cards)}</ul>'
    return sheet(p, "What Nonlinear says to the keys you press", [rows], 1, "grid-template-rows: 1fr")

# name: (title on the canvas, how it is drawn, small)
VW = [
 [("TableColumns", "Table: choosing its columns", TableColumns, False), ("TableCell", "Table: one cell for several issues", TableCell, False)],
 [("CalendarWeek", "Calendar: a week", CalendarWeek, False), ("CalendarDay", "Calendar: “12 more” opened to the whole day", CalendarDay, False), ("CalendarWeekDark", "Calendar: a week, dark", lambda: CalendarWeek(mode="Dark"), False), ("CalendarWeekSmall", "Calendar: a week, smallest window", lambda: CalendarWeek(True), True)],
 [("TimelineWeek", "Timeline: weeks", TimelineWeek, False), ("TimelineQuarter", "Timeline: a quarter and more", TimelineQuarter, False), ("TimelineWeekDark", "Timeline: weeks, dark", lambda: TimelineWeek("Dark"), False), ("TimelineSmall", "Timeline, smallest window", TimelineSmall, True)],
 [("MapBig", "Map: a piece that is too big, and an issue of another team", MapBig, False), ("MapBigDark", "Map: a piece that is too big, dark", lambda: MapBig("Dark"), False), ("MapSmall", "Map, smallest window", MapSmall, True)],
 [("ViewsEmpty", "Table, calendar, timeline and map while they are empty", ViewsEmpty, False)],
 [("Snooze", "Snoozing an issue: until when", Snooze, False), ("Snoozed", "An issue that is snoozed", Snoozed, False), ("SnoozedList", "All that is snoozed", SnoozedList, False), ("SnoozeDark", "Snoozing an issue, dark", lambda: Snooze("Dark"), False), ("SnoozeSmall", "Snoozing an issue that an agent has, smallest window", SnoozeSmall, True)],
 [("Reactions", "Reactions: six at once, all others by name", Reactions, False), ("FavoriteFolder", "Pinned, moving an item to another folder", FavoriteFolder, False), ("TabsSmall", "Tabs, two of them pinned, smallest window", TabsSmall, True)],
 [("TeamFields", "A team’s own fields", TeamFields, False), ("IssueFields", "Own fields on an issue", IssueFields, False), ("IssueFieldsDark", "Own fields on an issue, dark", lambda: IssueFields("Dark"), False)],
 [("QuickStates", "The small window from any app: empty, finding, added, not saved", QuickStates, False), ("KeysChoose", "Choosing the keys for the small window", KeysChoose, False), ("KeysAnswers", "What it says to the keys", _told(KeysAnswers), False), ("QuickStatesDark", "The small window from any app, dark", lambda: QuickStates("Dark"), False)],
]
VW = [[(name, title_, newest(draw), small) for name, title_, draw, small in r] for r in VW]
