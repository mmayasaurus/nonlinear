"""Group A of stage 1b, every day: flags, New issue, the filter and display menus,
several issues at once, the command menu, and the question about both values."""
from kit import *
from board import ISS, card, chip, col, issue_link, who
from screens import MUT, W, issue_inner, theme as in_theme

SW, SH = 960, 640  # the smallest window

# What each issue's flags say, in the order of FLAGS. Most issues have none.
SAYS = {
 21: [("stuck", "Stuck"), ("waiting", "Waiting on you"), ("overdue", "Overdue by 2 days"), ("yours", "Flagged by you")],
 15: [("waiting", "Waiting on you")],
 28: [("same", "Same files as NON-34")],
 34: [("quiet", "Quiet for 2 hr"), ("same", "Same files as NON-28")],
 9: [("waiting", "Waiting on you"), ("nobody", "Needs somebody")],
 6: [("check", "Needs your check")],
 17: [("yours", "Flagged by you")],
 23: [("overdue", "Overdue by 2 days")],
 19: [("blocked", "Blocked by NON-21")],
 35: [("blocked", "Blocked by 3 issues")],
 36: [("blocked", "Blocked by NON-35")],
}
# Who has what, and for how long. "working" only where no flag says otherwise.
HAS = {14: ("Merino", "working,", "12 min"), 15: ("Jacob", "has it,", "8 min"), 21: ("Weld", "has it,", "1 hr"), 28: ("Madder", "working,", "6 min"), 34: ("Niddy", "has it,", "3 hr"), 12: ("Shetland", "working,", "40 min"), 3: ("Bobbin", "", "checking it")}

# ------------------------------------------------ Flags
def why21(p):
    def line(key, t, why, more=""):
        return f'<li style="display: flex; gap: 10px; padding: 9px 0; border-top: 1px solid var(--line)"><span style="display: flex; padding-top: 1px">{flagmark(p, key, 18)}</span><span style="flex: 1; line-height: 1.4"><span style="font-weight: 600">{t}</span><br><span style="font-size: 13px; {MUT}">{why}</span></span>{more}</li>'
    off = '<button style="align-self: center; padding: 4px 0; border: 0; background: none; font-size: 13px; font-weight: 600; color: var(--acc)">Take it off</button>'
    return f"""<div role="dialog" aria-label="Why NON-21 needs a look" style="{POP}; position: absolute; z-index: 2; left: calc(100% + 10px); bottom: -44px; width: 330px; padding: 12px 14px 5px"><h3 style="margin: 0 0 9px; font-size: 14px; font-weight: 700">Why NON-21 needs a look</h3><ul style="list-style: none; margin: 0; padding: 0">
{line("stuck", "Stuck", "Weld, 25 min ago: “It stops after the first page every time.”")}{line("waiting", "Waiting on you", "Weld asks: “Keep trying, or hand it over?”")}{line("overdue", "Overdue by 2 days", "It was due on December 24.")}{line("yours", "Flagged by you", "You put this on it yesterday.", off)}</ul></div>"""

def fcard(p, n, small=False, opened=False):
    says = SAYS.get(n, [])
    rows = []
    if n in HAS:
        name, does, long = HAS[n]
        rows.append(who(p, name, long if small else f"{does} {long}".strip()))
    if n == 12: rows.append(chip(p, "pr", "Pull request 31"))
    if says:
        lines = "".join(f'<span style="display: flex; align-items: center; justify-content: space-between; gap: {2 if small else 6}px">{flag(p, k, t)}{moreflags(len(says) - 2, opened, small) if i == 1 and len(says) > 2 else ""}</span>' for i, (k, t) in enumerate(says[:2]))
        rows.append(f'<span style="display: flex; flex-direction: column; gap: 5px">{lines}</span>')
    h = card(p, n, rows)
    if says and says[0][0] == "stuck": h = h.replace("border: 1px solid var(--line)", "border: 1px solid var(--stuck)", 1)
    return f'<div style="position: relative">{h}{why21(p)}</div>' if opened else h

def strip(p, st, n):
    """A column folded to its name. A press opens it."""
    return f"""<section aria-label="{STAT[st][0]}, {n} issues" style="flex: 0 0 44px; display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 12px 0; border-radius: 9px; background: var(--well); --ko: var(--well)">{p.st(st)}<h2 style="margin: 0; writing-mode: vertical-rl; font-size: 14px; font-weight: 600">{STAT[st][0]} <span style="color: var(--mut); font-weight: 400">{n}</span></h2></section>"""

def boardbody(p, small=False, opened=False, skip=()):
    """`skip`: issues that aren't there any more."""
    def c(st, ns):
        ns = [n for n in ns if n not in skip]
        h = col(p, st, len(ns), [fcard(p, x, small, opened and x == 21) for x in ns])
        return h if opened else h.replace("min-width: 0;", "min-width: 0; overflow: hidden;", 1)  # each column scrolls by itself
    cols = [c("todo", [17, 23, 19, 36, 35] if small else [17, 23, 19, 35, 36]), c("progress", [21, 15, 34, 14] if small else [14, 15, 34, 21]), c("review", [9, 12, 28])]
    cols.append(strip(p, "merged", 2) if small else c("merged", [6, 3]))
    cols.append(strip(p, "done", 8))
    return f'<div style="flex: 1; min-height: 0; display: flex; align-items: stretch; gap: {6 if small else 10}px; padding: 0 {10 if small else 18}px {10 if small else 18}px">{"".join(cols)}</div>'

def boardmain(p, small=False, menu=("", ""), opened=False):
    return sidebar(p, "board", small) + main(projhead(p, "issues", small) + viewbar(p, "board", menu) + boardbody(p, small, opened))

def page(title, p, body, small=False, **more):
    """`more`: whatever else `wrap` takes."""
    return wrap(title, body, p, *((SW, SH) if small else (W, 900)), WINDOW, **more)

def FlagsBoard(small=False):
    p = Page()
    return page("Flags on the board", p, boardmain(p, small, opened=not small), small)

def irow(p, n, st, when="Today", small=False, ticked=None, proj="", facts=None):
    """One issue in a list. `ticked` is None while nothing is being chosen."""
    pr, title = ISS[n][1:]
    says, most = SAYS.get(n, []), 1 if small else 2
    marks = "".join(flag(p, k, t, bool(ticked)) for k, t in says[:most]) + (moreflags(len(says) - most) if len(says) > most else "")
    if n == 12: marks = chip(p, "pr", "Pull request 31")
    if facts is not None: marks = facts
    has = HAS.get(n, ("",))[0]
    face = p.av(has, 20) if has else ""
    who_ = f'<span style="display: flex; justify-content: flex-end; width: 20px">{face}</span>' if small else f'<span style="display: flex; align-items: center; gap: 7px; width: 98px; font-size: 13px">{face}{has}</span><span style="width: 62px; text-align: right; font-size: 13px; {MUT}">{when}</span>'
    if proj and not small: who_ = f'<span style="display: inline-flex; align-items: center; gap: 6px; width: 142px; font-size: 13px; {MUT}">{wave(dict(PROJ)[proj],15)}{proj}</span>' + who_
    ground = "; background: var(--soft); --ko: var(--soft); box-shadow: inset 3px 0 0 var(--acc)" if ticked else ""
    return f"""<a {issue_link(n)} style="display: flex; align-items: center; gap: 12px; min-height: 40px; box-sizing: border-box; padding: 4px 18px; border-bottom: 1px solid var(--line){ground}">
{"" if ticked is None else tick(p, ticked)}{p.pri(pr)}<span style="width: 58px; font-size: 13px; {MUT}">NON-{n}</span>{p.st(st)}<span style="flex: 1 1 200px; min-width: 0; font-weight: 500">{title}</span><span style="display: flex; align-items: center; gap: 14px">{marks}</span>{who_}</a>"""
def igroup(p, st, n, rows):
    return f'<section><h2 style="--ko: var(--well); margin: 0; display: flex; align-items: center; gap: 9px; height: 36px; padding: 0 18px; background: var(--well); font-size: 14px; font-weight: 600">{p.st(st)}{STAT[st][0]}<span style="font-weight: 400; {MUT}">{n}</span></h2>{"".join(rows)}</section>'
GROUPS = [("stuck", [21]), ("progress", [14, 15, 34]), ("review", [9, 12, 28]), ("merged", [6, 3]), ("todo", [17, 23, 19, 35, 36])]
ELSEWHERE = {18: "Phone app", 26: "Look and feel"}  # to do as well, in other projects
def listbody(p, small=False, ticked=None, only=None, every=False):
    """`every`: the issues of all projects, each with its own."""
    out = []
    for st, ns in GROUPS:
        if every and st == "todo": ns = [*ELSEWHERE, *ns]
        ns = [n for n in ns if only is None or n in only]
        if ns: out.append(igroup(p, st, len(ns), [irow(p, n, "progress" if st == "stuck" else st, "Yesterday" if n in (6, 9) else "Today", small, None if ticked is None else n in ticked, ELSEWHERE.get(n, PROJ[0][0]) if every else "") for n in ns]))
    return f'<div style="flex: 1; min-height: 0; overflow: hidden">{"".join(out)}</div>'

def FlagsList(small=False):
    p = Page()
    return page("Flags in a list", p, sidebar(p, "board", small) + main(projhead(p, "issues", small) + viewbar(p, "list") + listbody(p, small)), small)

# ------------------------------------------------ New issue
CARET = '<span aria-hidden="true" style="display: inline-block; width: 2px; height: 1.1em; margin-left: 1px; vertical-align: -.18em; background: var(--acc)"></span>'
def pick(lead, t, on=True):
    """A property to choose. Muted until something is chosen."""
    return f'<button style="display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 10px; border: 1px solid var(--line); border-radius: 7px; background: none; font-size: 13px; font-weight: {600 if on else 500}; white-space: nowrap; color: var({"--ink" if on else "--mut"})">{lead}{t}</button>'
def plain(p, ic, t): return f'<button style="display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 9px; border: 0; border-radius: 7px; background: none; color: var(--mut); font-weight: 500; white-space: nowrap">{p.ic(ic,16)}{t}</button>'
def switch(on, t):
    look = "background: var(--acc); border-color: var(--acc)" if on else "background: none; border-color: var(--mut)"
    knob = "margin-left: 13px; background: var(--onacc)" if on else "margin-left: 2px; background: var(--mut)"
    return f'<button role="switch" aria-checked="{"true" if on else "false"}" style="display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 6px; border: 0; background: none; font-weight: 500; white-space: nowrap"><span style="box-sizing: border-box; width: 30px; height: 18px; border: 1.5px solid; border-radius: 9px; display: flex; align-items: center; {look}"><span style="width: 11px; height: 11px; border-radius: 6px; {knob}"></span></span>{t}</button>'

GREY = 'aria-disabled="true" style="opacity: .42; '
def newdialog(p, small, again, gone=False):
    """`again`: the one before was filed, and "Create another" is on. `gone`: Nonlinear doesn't answer."""
    x = 20
    icon = lambda ic, l: f'<button aria-label="{l}" style="width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic(ic,16)}</button>'
    kept = f'<span role="status" style="display: flex; align-items: center; gap: 6px">{p.ic("away", 15)}Kept only in this window until Nonlinear answers</span>' if gone else "Draft saved"
    top_ = f'''<div style="display: flex; align-items: center; padding: 12px 12px 0 {x}px"><h2 style="margin: 0; font-size: 14px; font-weight: 500; {MUT}">New issue in</h2><button style="display: inline-flex; align-items: center; gap: 6px; height: 28px; margin-left: 1px; padding: 0 5px; border: 0; border-radius: 7px; background: none; font-weight: 600">Nonlinear<span style="display: flex; transform: rotate(90deg); {MUT}">{p.ic("chevron",13)}</span></button><span style="margin-left: auto; padding-right: 4px; font-size: 13px; {MUT}">{"" if again else kept}</span>{icon("close","Close, and keep the draft")}</div>'''
    filed = f'''<p role="status" style="margin: 10px {x}px 0; display: flex; align-items: center; gap: 9px; padding: 9px 13px; border-radius: 9px; background: var(--well); --ko: var(--well)">{p.st("done")}<span style="flex: 1"><strong>NON-37 is filed,</strong> and nobody has it yet.</span><button style="padding: 0; border: 0; background: none; font-weight: 600; color: var(--acc)">Open it</button></p>'''
    same = f'''<div role="status" style="margin: 0 {x}px 13px; padding: 10px 13px 11px; border-radius: 9px; background: var(--soft); --ko: var(--soft)"><p style="margin: 0; display: flex; align-items: center; gap: 8px; font-weight: 600">{p.ic("same",18,"color: var(--acc)")}This looks like it is filed already</p>
<a {issue_link(12)} style="--ko: var(--card); margin: 8px 0; display: flex; align-items: center; gap: 10px; min-height: 38px; box-sizing: border-box; padding: 5px 11px; border: 1px solid var(--line); border-radius: 8px; background: var(--card)">{p.st("review")}<span style="font-size: 13px; {MUT}">NON-12</span><span style="flex: 1; min-width: 0; font-weight: 600">{ISS[12][2]}</span><span style="display: flex; align-items: center; gap: 7px; padding-right: 8px; font-size: 13px; {MUT}">{p.av("Shetland",20)}Shetland has it</span><span style="font-weight: 600; color: var(--acc)">Open it</span></a>
<p style="margin: 0; font-size: 13px; {MUT}">If yours is different work, just carry on.</p></div>'''
    title = f'<span style="color: var(--mut)">{CARET}<span style="margin-left: 2px">What needs doing?</span></span>' if again else f"Drag a card between columns with the keyboard{CARET}"
    text = f'<span style="{MUT}">Say more, if it helps</span>' if again else "Dragging needs a mouse. Let me pick a card up with the space bar and move it with the arrow keys."
    line = lambda t: f'<li style="display: flex; align-items: center; gap: 9px; min-height: 28px">{p.st("todo",16)}<span>{t}</span></li>'
    means = "" if again else line("A card moves with the keys alone") + line("VoiceOver says where the card is now")
    done = f'''<div style="padding: 0 {x}px"><h3 style="margin: 0; font-size: 14px; font-weight: 700">Done means</h3><ul style="list-style: none; margin: 3px 0 0; padding: 0">{means}<li><button style="display: flex; align-items: center; gap: 9px; min-height: 28px; padding: 0; border: 0; background: none; {MUT}">{p.ic("plus",16)}{"Add what has to be so for it to be done" if again else "Add a line"}</button></li></ul></div>'''
    m = lambda ic: p.ic(ic, 15)
    props = f'''<div style="display: flex; flex-wrap: wrap; gap: 7px; padding: 15px {x}px 16px">{pick(wave(PROJ[0][1],15),"Claims and status")}{pick(p.st("todo",15),"To do")}{pick(p.pri("medium",14),"Medium")}{pick(m("tag"),"Label",False)}{pick(m("person"),"Owner",False)}{pick(m("calendar"),"Due",False)}{pick(m("more"),"More",False)}</div>'''
    foot = f'''<div style="display: flex; align-items: center; gap: 4px; padding: 11px {x - 6}px 11px {x - 9}px; border-top: 1px solid var(--line)">{plain(p,"clip","Attach")}{plain(p,"text","Preview")}<span style="margin-left: auto; padding-right: 8px">{switch(again,"Create another")}</span><button style="{PRIM}">Create issue<span style="padding-left: 3px; font-size: 13px; font-weight: 500">⌘ Enter</span></button></div>'''
    if gone: foot = foot.replace(f'<button style="{PRIM}', f"<button {GREY}{PRIM}").replace('<button style="', f"<button {GREY}", 1)
    body = f'''<div style="padding: 9px {x}px {5 if again else 11}px; font-size: 21px; line-height: 1.25; font-weight: 700">{title}</div>{"" if again or gone else same}<div style="padding: 0 {x}px {30 if again else 18}px; font-size: 15px; line-height: 1.5">{text}</div>'''
    return veil(dialog("New issue", 720, top_ + (filed if again else "") + body + done + props + foot), 34 if small else 116)

def NewIssue(small=False, again=False):
    p = Page()
    return page("New issue", p, boardmain(p, small) + newdialog(p, small, again), small)

# ------------------------------------------------ Filter and Display
DOWN = lambda p, size=13: f'<span style="display: flex; transform: rotate(90deg); {MUT}">{p.ic("chevron", size)}</span>'
def seg(p, on, *names):
    return '<span style="display: inline-flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--well)">' + "".join(f'<button aria-pressed="{"true" if n == on else "false"}" style="height: 26px; padding: 0 11px; border: 0; border-radius: 6px; font-size: 13px; {"background: var(--card); box-shadow: 0 0 0 1px var(--line); font-weight: 600" if n == on else "background: none; " + MUT}">{n}</button>' for n in names) + "</span>"
CHOSEN = ("stuck", "waiting", "check")
def filtermenu(p):
    ch = f'<span style="display: flex; {MUT}">{p.ic("chevron",14)}</span>'
    m = lambda ic: p.ic(ic, 16)
    kinds = [(m("flag"), "Flag"), (p.st("todo",16), "Status"), (m("crew"), "Who has it"), (p.pri("high",16), "Priority"), (m("tag"), "Label"), (m("calendar"), "Due"), (m("person"), "Owner"), (m("shape"), "Type"), (m("folder"), "Area")]
    lines = "".join(menuline(ic, t, ch, on=t == "Flag") for ic, t in kinds)
    count = {k: sum(any(f == k for f, _ in v) for v in SAYS.values()) for k in FLAGS}
    flags_ = "".join(menuline(tick(p, k in CHOSEN) + flagmark(p, k, 17), FLAGS[k][2], f'<span style="font-size: 13px; {MUT}">{count[k]}</span>', on=k == "check") for k in FLAGS)
    none = menuline(tick(p, False) + '<span style="width: 17px"></span>', "No flag", f'<span style="font-size: 13px; {MUT}">{sum(1 for _, ns in GROUPS for n in ns if n not in SAYS)}</span>')
    sub_ = f'''<div role="dialog" aria-label="Flag" style="{POP}; position: absolute; top: -1px; right: calc(100% + 6px); width: 246px"><div style="display: flex; align-items: center; justify-content: space-between; padding: 3px 4px 8px 9px"><span style="font-weight: 700">Flag</span>{seg(p,"is","is","is not")}</div>{flags_}<div style="margin: 5px 9px; border-top: 1px solid var(--line)"></div>{none}</div>'''
    find = f'''<div style="display: flex; align-items: center; gap: 10px; height: 34px; margin-bottom: 5px; padding: 0 9px; border-bottom: 1px solid var(--line); {MUT}">{p.ic("search",16)}<span>Filter by</span></div>'''
    return f'''<div role="menu" aria-label="Filter" style="{POP}; position: absolute; z-index: 2; top: 36px; right: 0; width: 208px">{find}{lines}{sub_}</div>'''
def filterbar(p, small, found, of):
    def c(ic, kind, does, what): return f'<span style="--ko: var(--card); display: inline-flex; align-items: center; height: 30px; box-sizing: border-box; border: 1px solid var(--line); border-radius: 7px; background: var(--card)"><button style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 3px 0 9px; border: 0; background: none; font-size: 13px; white-space: nowrap">{ic}<span><span style="{MUT}">{kind} {does}</span> <span style="font-weight: 600">{what}</span></span></button><button aria-label="Take this filter off" style="width: 26px; height: 28px; display: grid; place-items: center; padding: 0; border: 0; background: none; {MUT}">{p.ic("close",13)}</button></span>'
    return f'''<div style="display: flex; align-items: center; gap: 8px; padding: 0 18px 11px">{c(p.ic("flag",15),"Flag","is","one of 3" if small else "Stuck, Waiting on you or Needs your check")}{c(p.pri("high",14),"Priority","is not","Low")}<button style="height: 30px; padding: 0 6px; border: 0; background: none; font-size: 13px; font-weight: 600; color: var(--acc)">Show all</button><span style="margin-left: auto; font-size: 13px; {MUT}">{found} of {of} issues</span></div>'''
def Filter(small=False):
    p = Page()
    of = sum(len(ns) for _, ns in GROUPS)
    return page("Filter", p, sidebar(p, "board", small) + main(projhead(p, "issues", small) + viewbar(p, "list", ("filter", filtermenu(p))) + filterbar(p, small, 3, of) + listbody(p, small, only=(21, 15, 6))), small)

def displaymenu(p, small):
    """`small` shows the list with "Group by" opened."""
    def choose(t, v, on=False, inner=""):
        look = "background: var(--sel); border-color: var(--sel)" if on else "background: none; border-color: var(--line)"
        return f'<div style="position: relative; display: flex; align-items: center; justify-content: space-between; min-height: 38px"><span style="{MUT}">{t}</span><button style="display: inline-flex; align-items: center; gap: 7px; height: 30px; box-sizing: border-box; padding: 0 8px 0 11px; border: 1px solid; border-radius: 7px; font-weight: 600; {look}">{v}{DOWN(p)}</button>{inner}</div>'
    def show(t, on):
        look = "border: 1px solid var(--soft); background: var(--soft); font-weight: 600" if on else f"border: 1px solid var(--line); background: none; {MUT}"
        return f'<button aria-pressed="{"true" if on else "false"}" style="display: inline-flex; align-items: center; gap: 5px; height: 28px; box-sizing: border-box; padding: 0 {10 if not on else 11}px 0 {10 if not on else 8}px; border-radius: 7px; font-size: 13px; {look}">{p.ic("check",14,"color: var(--acc)") if on else ""}{t}</button>'
    group = "".join(menuline("", t, p.ic("check",16,"color: var(--acc)") if t == "Status" else "", on=t == "Status") for t in ["Status", "Who has it", "Priority", "Label", "Area", "The issue it is a part of", "Nothing"])
    opened = f'<div role="menu" aria-label="Group by" style="{POP}; position: absolute; z-index: 1; top: 0; right: calc(100% + 21px); width: 214px">{group}</div>' if small else ""
    on = [("Number", 1), ("Priority", 1), ("Who has it", 1), ("Labels", 0), ("Due", 0), ("Done means", 0), ("Files", 0), ("Comments", 0)]
    return f'''<div role="dialog" aria-label="Display" style="{POP}; position: absolute; z-index: 2; top: 36px; right: 0; width: 312px; padding: 8px 14px 12px">
{choose("Group by","Status",small,opened)}{choose("Sort by","By hand")}{choose("Finished issues","Last 2 weeks")}
<div style="margin-top: 8px; padding-top: 12px; border-top: 1px solid var(--line)"><p style="margin: 0 0 8px; {MUT}">Show on each {"row" if small else "card"}</p><div style="display: flex; flex-wrap: wrap; gap: 6px">{"".join(show(t, o) for t, o in on)}</div><p style="margin: 10px 0 0; font-size: 13px; {MUT}">Flags always show.</p></div>
<div style="margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between; font-size: 13px"><span style="{MUT}">Kept for this project</span><button style="padding: 0; border: 0; background: none; font-weight: 600; color: var(--acc)">Back to the usual</button></div></div>'''
def Display(small=False):
    p = Page()
    menu = ("display", displaymenu(p, small))
    if small: return page("Display", p, sidebar(p, "board", True) + main(projhead(p, "issues", True) + viewbar(p, "list", menu) + listbody(p, True)), True)
    return page("Display", p, boardmain(p, menu=menu))

# ------------------------------------------------ Several issues at once
PICKED = (14, 17, 23)
def severalbar(p, small, asking=False):
    key = lambda k: "" if small else kbd(k)
    b = lambda ic, t, k="", on=False, over="": f'<span style="position: relative"><button {"aria-expanded=\"true\"" if on else ""} style="--ko: var(--{"sel" if on else "card"}); display: inline-flex; align-items: center; gap: 7px; height: 34px; padding: 0 {8 if small else 10}px; border: 0; border-radius: 7px; background: {"var(--sel)" if on else "none"}; font-weight: 600; white-space: nowrap">{ic}{t}{k}</button>{over}</span>'
    m = lambda ic: p.ic(ic, 16)
    rule = '<span style="width: 1px; height: 22px; margin: 0 4px; background: var(--line)"></span>'
    ask = f'''<div role="alertdialog" aria-label="Put 3 issues in the trash?" style="{POP}; position: absolute; right: -44px; bottom: calc(100% + 16px); width: 348px; padding: 16px 18px"><h3 style="margin: 0; font-size: 16px; font-weight: 700">Put 3 issues in the trash?</h3>
<p style="margin: 9px 0 0; display: flex; gap: 10px; line-height: 1.45">{p.av("Merino",22)}<span><strong>Merino has NON-14.</strong> Its claim ends, and Merino is told at its next step.</span></p><p style="margin: 8px 0 14px; {MUT}">You can take them out of the trash again.</p><div style="display: flex; gap: 8px"><button style="{PRIM}">Put in the trash</button><button style="{SEC}">Keep them</button></div></div>''' if asking else ""
    note = f'<p style="margin: 0; display: flex; align-items: center; gap: 8px; padding: 9px 14px 8px; border-bottom: 1px solid var(--line); font-size: 13px">{p.av("Merino",20)}<span><strong>Merino has NON-14.</strong> <span style="{MUT}">You’re asked before its claim ends.</span></span></p>' if not asking else ""
    return f'''<div style="position: absolute; left: 0; right: 0; bottom: 18px; display: flex; justify-content: center"><div role="toolbar" aria-label="3 issues selected" style="--ko: var(--card); border: 1px solid var(--line); border-radius: 12px; background: var(--card); box-shadow: 0 12px 34px rgba(10, 14, 20, .22)">{note}<div style="display: flex; align-items: center; gap: 1px; padding: 6px"><span style="padding: 0 {6 if small else 10}px 0 9px; font-weight: 700; white-space: nowrap">3 selected</span>{rule}{b(p.st("progress",16),"Status",key("S"))}{b(p.pri("high",15),"Priority",key("P"))}{b(m("tag"),"Label",key("L"))}{b(wave("--mut",16),"Project")}{b(m("person"),"Owner",key("A"))}{rule}{b(m("trash"),"Trash",on=asking,over=ask)}<button aria-label="Select none" style="display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 8px; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close",15)}{key("Esc")}</button></div></div></div>'''
def Several(small=False):
    p = Page()
    over = f'<div style="flex: 1; min-height: 0; position: relative; display: flex; flex-direction: column">{listbody(p, small, ticked=PICKED)}{severalbar(p, small, asking=small)}</div>'
    return page("Several issues at once", p, sidebar(p, "board", small) + main(projhead(p, "issues", small) + viewbar(p, "list") + over), small)

def issuepage(p):
    """The approved page of an issue, as what lies under a small window."""
    return issue_inner(p).replace("height: 48px;", "flex: none; height: 48px;", 1)

# ------------------------------------------------ The command menu
def command(p, small, find=False):
    """Nothing typed: everything that this screen can do. `find`: something typed."""
    def line(lead, t, keys=(), on=False, right=""):
        return menuline(f'<span style="width: 20px; display: flex; justify-content: center">{lead}</span>', t, kbd(*keys) if keys else right, on)
    def group(t, lines): return f'<section style="padding: 0 6px 6px"><h3 style="margin: 0; padding: 8px 9px 5px; font-size: 13px; font-weight: 500; {MUT}">{t}</h3>{"".join(lines)}</section>'
    m = lambda ic: p.ic(ic, 17)
    if find:
        hit = '<span style="font-weight: 700; text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; text-decoration-color: var(--acc)">Linear</span>'
        issue = lambda n, t, a, k, word, on=False: line(p.st("progress",17), f'<span style="display: inline-block; width: 57px; font-size: 13px; {MUT}">NON-{n}</span>{t}', on=on, right=f'{flag(p, k, word, on)}{p.av(a,20)}')
        what = f'<span style="flex: 1">linear{CARET}</span>'
        groups = group("Issues", [issue(21, f"Bring issues over from {hit}", "Weld", "stuck", "Stuck", True), issue(34, f"Match {hit}’s labels and people to ours", "Niddy", "quiet", "Quiet for 2 hr")])
        groups += group("Not there?", [line(m("search"), "Search everything for “linear”", right=f'<span style="font-size: 13px; {MUT}">Comments, files, shared brain</span>'), line(m("write"), "New issue called “linear”")])
    else:
        what = f'<span style="flex: 1; {MUT}">{CARET}<span style="margin-left: 2px">Find an issue, or say what to do</span></span>'
        groups = group(f'<span style="display: flex; align-items: center; gap: 7px">{p.st("progress",15)}<span>NON-14, Two agents can’t claim the same issue</span></span>', [
          line(p.st("progress",17), "Change the status", "S", True), line(p.pri("high",16), "Change the priority", "P"), line(m("tag"), "Add a label", "L"), line(m("person"), "Change the owner", "A"),
          line(p.av("Merino",18), "End Merino’s claim"), line(m("flag"), "Put your flag on it"), line(m("away"), "Show the history"), line(m("docs"), "Copy as Markdown"), line(m("trash"), "Put it in the trash")])
        groups += group("Anywhere", [line(m("write"), "New issue", "C"), line(m("search"), "Search everything", "/"), line(m("undo"), "Undo the last change", "⌘Z")])
        if not small: groups += group("Go to", [line(m("waiting"), "Waiting on you", "GW"), line(m("inbox"), "Inbox", "GI"), line(m("person"), "My issues", "GM"), line(m("trash"), "Trash")])
    bar = f'<span aria-hidden="true" style="position: absolute; top: 6px; right: 3px; width: 5px; height: {"72%" if small else "88%"}; border-radius: 3px; background: var(--line)"></span>' if not find else ""
    foot = lambda k, t: f'<span style="display: inline-flex; align-items: center; gap: 7px">{kbd(*k)}{t}</span>'
    return veil(dialog("Command menu", 620, f'''<div style="display: flex; align-items: center; gap: 11px; height: 54px; padding: 0 14px 0 17px; border-bottom: 1px solid var(--line); font-size: 17px">{p.ic("search",19,"color: var(--mut)")}{what}{kbd("Esc")}</div>
<div style="position: relative">{groups}{bar}</div>
<div style="display: flex; gap: 20px; padding: 9px 15px; border-top: 1px solid var(--line); font-size: 13px; {MUT}">{foot("↑↓","Choose")}{foot(["Enter"],"Do it")}<span style="margin-left: auto">{foot("?","All shortcuts")}</span></div>'''), 34 if small else 104)
def Command(small=False, find=False):
    p = Page()
    under = boardmain(p, small) if find else sidebar(p, "board", small) + main(issuepage(p))
    return page("The command menu", p, under + command(p, small, find), small)

# ------------------------------------------------ Both values
def Both(small=False):
    """A long text that two changed at the same time."""
    p = Page()
    new = lambda t: f'<mark style="background: var(--soft); color: inherit; text-decoration: underline; text-decoration-color: var(--acc); text-decoration-thickness: 2px; text-underline-offset: 3px">{t}</mark>'
    same = "Today an agent checks who owns an issue, then takes it. If two do that at the same moment, both think they won. Make it one step: the first agent gets the issue and the second is told who has it. "
    def side(a, t, when, text, press):
        return f'''<section style="flex: 1; min-width: 0; box-sizing: border-box; padding: 14px 16px 16px; border: 1px solid var(--line); border-radius: 10px; display: flex; flex-direction: column; gap: 11px"><h3 style="margin: 0; display: flex; align-items: center; gap: 11px; font-size: 15px; line-height: 1.3; font-weight: 700">{p.av(a,32)}<span>{t}<br><span style="font-size: 13px; font-weight: 400; {MUT}">{when}</span></span></h3><p style="margin: 0; flex: 1; font-size: 15px; line-height: 1.55">{text}</p><button style="{SEC}; justify-content: center; height: 36px">{press}</button></section>'''
    d = dialog("Merino changed the description while you were writing", 860, f'''<div style="padding: 22px 24px 18px"><h2 style="margin: 0; font-size: 20px; line-height: 1.25; font-weight: 700">Merino changed the description while you were writing</h2><p style="margin: 6px 0 17px; {MUT}">Both are safe. Pick the one that stays. What was there is kept in the history, and yours is kept as a draft. What differs is underlined.</p>
<div style="display: flex; gap: 14px">{side("Merino","There now","Merino, 1 minute ago", same + new("The database decides who was first, so it also holds when the app closes halfway."), "Keep what’s there")}{side("Fred","Yours","Not saved yet", same + new("Also tell the second one what else is free, so that it doesn’t stand still."), "Use mine")}</div>
<div style="margin-top: 13px; display: flex; justify-content: center">{plain(p,"write","Put both in, and I’ll tidy it up")}</div></div>''')
    return page("Both values, a long text", p, sidebar(p, "board", small) + main(issuepage(p)) + veil(d, 60 if small else 170), small)
def answer(ic, t, d): return f'<button style="display: flex; align-items: center; gap: 14px; width: 100%; box-sizing: border-box; padding: 13px 16px; text-align: left; border: 1px solid var(--line); border-radius: 9px; background: none">{ic}<span><span style="font-size: 15px; font-weight: 700">{t}</span><br><span style="{MUT}">{d}</span></span></button>'
def BothShort():
    """One short value: each answer is a button."""
    p = Page()
    under = issuepage(p).replace(p.pri("urgent") + "Urgent", p.pri("high") + "High")
    d = dialog("Merino changed the priority just before you", 460, f'''<div style="padding: 22px 24px 24px"><h2 style="margin: 0; font-size: 20px; line-height: 1.25; font-weight: 700">Merino changed the priority just before you</h2><p style="margin: 6px 0 16px; {MUT}">It was Urgent when you opened the menu.</p>
<div style="display: flex; flex-direction: column; gap: 9px">{answer(p.pri("high",20),"Keep High","Merino set it 1 minute ago.")}{answer(p.pri("medium",20),"Change it to Medium","That’s what you picked just now.")}</div></div>''')
    return page("Both values, a short one", p, sidebar(p, "board") + main(under) + veil(d, 210))

# ------------------------------------------------ What the canvas shows
def dark(name, title):
    """The same screen in Fleece dark."""
    return lambda: in_theme("Fleece", "Pencil", "Dark")().replace('name="Main"', f'name="{name}"').replace("Board in Fleece, dark", title)

# name: (title on the canvas, how it is drawn, small, can be used)
A = [
 [("FlagsBoard", "Flags on the board", FlagsBoard, False), ("FlagsList", "Flags in a list", FlagsList, False),
  ("FlagsBoardDark", "Flags on the board, dark", dark("FlagsBoard", "Flags on the board, dark"), False),
  ("FlagsBoardSmall", "Flags on the board, smallest window", lambda: FlagsBoard(True), True), ("FlagsListSmall", "Flags in a list, smallest window", lambda: FlagsList(True), True)],
 [("NewIssue", "New issue, with one that looks the same", NewIssue, False), ("NewIssueNext", "New issue, after the first of several", lambda: NewIssue(again=True), False),
  ("NewIssueDark", "New issue, dark", dark("NewIssue", "New issue, dark"), False), ("NewIssueSmall", "New issue, smallest window", lambda: NewIssue(True), True)],
 [("Filter", "Filter, with Flag open", Filter, False), ("FilterDark", "Filter, dark", dark("Filter", "Filter, dark"), False), ("FilterSmall", "Filter, smallest window", lambda: Filter(True), True)],
 [("Display", "Display", Display, False), ("DisplaySmall", "Display, with Group by open, smallest window", lambda: Display(True), True)],
 [("Several", "Several issues at once", Several, False), ("SeveralDark", "Several issues at once, dark", dark("Several", "Several issues at once, dark"), False), ("SeveralSmall", "Several issues at once, with the question before the trash, smallest window", lambda: Several(True), True)],
 [("Command", "The command menu, on an issue", Command, False), ("CommandFind", "The command menu, with something typed", lambda: Command(find=True), False),
  ("CommandDark", "The command menu, dark", dark("Command", "The command menu, dark"), False), ("CommandSmall", "The command menu, smallest window", lambda: Command(True), True)],
 [("Both", "Both values, a long text", Both, False), ("BothShort", "Both values, a short one", BothShort, False),
  ("BothDark", "Both values, dark", dark("Both", "Both values, dark"), False), ("BothSmall", "Both values, smallest window", lambda: Both(True), True)],
]
ALL = {n: f for r in A for n, _, f, _ in r}
