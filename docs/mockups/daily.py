"""Group A of stage 1b, every day: flags, New issue, the filter and display menus,
several issues at once, the command menu, and the question about both values."""
from kit import *
from board import ISS, card, chip, col, who
from screens import H2, MUT, W, theme as in_theme

SW, SH = 960, 640  # the smallest window

# What each issue's flags say, in the order of FLAGS. Most issues have none.
SAYS = {
 21: [("stuck", "Stuck"), ("overdue", "Overdue by 2 days"), ("yours", "Flagged by you")],
 15: [("waiting", "Waiting on you")],
 33: [("same", "Same files as NON-34")],
 34: [("quiet", "Quiet for 2 hr"), ("same", "Same files as NON-33")],
 9: [("nobody", "Nobody has it")],
 6: [("check", "Needs your check")],
 17: [("yours", "Flagged by you")],
 23: [("overdue", "Overdue by 2 days")],
 19: [("blocked", "Blocked by NON-21")],
 35: [("blocked", "Blocked by 3 issues")],
 36: [("blocked", "Blocked by NON-35")],
}
# Who has what, and for how long. "working" only where no flag says otherwise.
HAS = {14: ("Merino", "working,", "12 min"), 15: ("Jacob", "has it,", "8 min"), 21: ("Weld", "has it,", "25 min"), 33: ("Bobbin", "working,", "6 min"), 34: ("Niddy", "has it,", "3 hr"), 12: ("Shetland", "working,", "40 min"), 3: ("Madder", "", "checking it")}

# ------------------------------------------------ Flags
def why21(p):
    def line(key, t, why, more=""):
        return f'<li style="display: flex; gap: 10px; padding: 9px 0; border-top: 1px solid var(--line)"><span style="display: flex; padding-top: 1px">{flagmark(p, key, 18)}</span><span style="flex: 1; line-height: 1.4"><span style="font-weight: 600">{t}</span><br><span style="font-size: 13px; {MUT}">{why}</span></span>{more}</li>'
    off = '<button style="align-self: center; padding: 4px 0; border: 0; background: none; font-size: 13px; font-weight: 600; color: var(--acc)">Take it off</button>'
    return f"""<div role="dialog" aria-label="Why NON-21 needs a look" style="{POP}; position: absolute; z-index: 2; left: calc(100% + 10px); bottom: -44px; width: 330px; padding: 12px 14px 5px"><h3 style="margin: 0 0 9px; font-size: 14px; font-weight: 700">Why NON-21 needs a look</h3><ul style="list-style: none; margin: 0; padding: 0">
{line("stuck", "Stuck", "Weld, 25 min ago: “It stops after the first page every time.”")}{line("overdue", "Overdue by 2 days", "It was due on December 24.")}{line("yours", "Flagged by you", "You put this on it yesterday.", off)}</ul></div>"""

def fcard(p, n, small=False, opened=False):
    says = SAYS.get(n, [])
    rows = []
    if n in HAS:
        name, does, long = HAS[n]
        rows.append(who(p, name, long if small else f"{does} {long}".strip()))
    if n == 12: rows.append(chip(p, "pr", "Pull request 31"))
    if says:
        lines = "".join(f'<span style="display: flex; align-items: center; justify-content: space-between; gap: 6px">{flag(p, k, t)}{moreflags(len(says) - 2, opened) if i == 1 and len(says) > 2 else ""}</span>' for i, (k, t) in enumerate(says[:2]))
        rows.append(f'<span style="display: flex; flex-direction: column; gap: 5px">{lines}</span>')
    h = card(p, n, rows)
    if says and says[0][0] == "stuck": h = h.replace("border: 1px solid var(--line)", "border: 1px solid var(--stuck)", 1)
    return f'<div style="position: relative">{h}{why21(p)}</div>' if opened else h

def strip(p, st, n):
    """A column folded to its name. A press opens it."""
    return f"""<section aria-label="{STAT[st][0]}, {n} issues" style="flex: 0 0 44px; display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 12px 0; border-radius: 9px; background: var(--well); --ko: var(--well)">{p.st(st)}<h2 style="margin: 0; writing-mode: vertical-rl; font-size: 14px; font-weight: 600">{STAT[st][0]} <span style="color: var(--mut); font-weight: 400">{n}</span></h2></section>"""

def boardbody(p, small=False, opened=False):
    def c(st, ns):
        h = col(p, st, len(ns), [fcard(p, x, small, opened and x == 21) for x in ns])
        return h if opened else h.replace("min-width: 0;", "min-width: 0; overflow: hidden;", 1)  # each column scrolls by itself
    cols = [c("todo", [17, 23, 19, 36, 35] if small else [17, 23, 19, 35, 36]), c("progress", [21, 15, 34, 14] if small else [14, 15, 34, 21]), c("review", [9, 12, 33])]
    cols.append(strip(p, "merged", 2) if small else c("merged", [6, 3]))
    cols.append(strip(p, "done", 8))
    return f'<div style="flex: 1; min-height: 0; display: flex; align-items: stretch; gap: {6 if small else 10}px; padding: 0 {10 if small else 18}px {10 if small else 18}px">{"".join(cols)}</div>'

def boardmain(p, small=False, menu=("", ""), opened=False):
    return sidebar(p, "board", small) + main(projhead(p, "issues", small) + viewbar(p, "board", menu) + boardbody(p, small, opened))

def page(title, p, body, small=False):
    return wrap(title, body, p, *((SW, SH) if small else (W, 900)), WINDOW)

def FlagsBoard(small=False):
    p = Page()
    return page("Flags on the board", p, boardmain(p, small, opened=not small), small)

def irow(p, n, st, when="Today", small=False, ticked=None):
    """One issue in a list. `ticked` is None while nothing is being chosen."""
    pr, title = ISS[n][1:]
    says, most = SAYS.get(n, []), 1 if small else 2
    marks = "".join(flag(p, k, t, bool(ticked)) for k, t in says[:most]) + (moreflags(len(says) - most) if len(says) > most else "")
    if n == 12: marks = chip(p, "pr", "Pull request 31")
    has = HAS.get(n, ("",))[0]
    face = p.av(has, 20) if has else ""
    who_ = f'<span style="display: flex; justify-content: flex-end; width: 20px">{face}</span>' if small else f'<span style="display: flex; align-items: center; gap: 7px; width: 98px; font-size: 13px">{face}{has}</span><span style="width: 62px; text-align: right; font-size: 13px; {MUT}">{when}</span>'
    ground = "; background: var(--soft); --ko: var(--soft); box-shadow: inset 3px 0 0 var(--acc)" if ticked else ""
    return f"""<a href="Issue.dc.html" style="display: flex; align-items: center; gap: 12px; min-height: 40px; box-sizing: border-box; padding: 4px 18px; border-bottom: 1px solid var(--line){ground}">
{"" if ticked is None else tick(p, ticked)}{p.pri(pr)}<span style="width: 58px; font-size: 13px; {MUT}">NON-{n}</span>{p.st(st)}<span style="flex: 1 1 200px; min-width: 0; font-weight: 500">{title}</span><span style="display: flex; align-items: center; gap: 14px">{marks}</span>{who_}</a>"""
def igroup(p, st, n, rows):
    return f'<section><h2 style="--ko: var(--well); margin: 0; display: flex; align-items: center; gap: 9px; height: 36px; padding: 0 18px; background: var(--well); font-size: 14px; font-weight: 600">{p.st(st)}{STAT[st][0]}<span style="font-weight: 400; {MUT}">{n}</span></h2>{"".join(rows)}</section>'
GROUPS = [("stuck", [21]), ("progress", [14, 15, 34]), ("review", [9, 12, 33]), ("merged", [6, 3]), ("todo", [17, 23, 19, 35, 36])]
def listbody(p, small=False, ticked=None, only=None):
    out = []
    for st, ns in GROUPS:
        ns = [n for n in ns if only is None or n in only]
        if ns: out.append(igroup(p, st, len(ns), [irow(p, n, "progress" if st == "stuck" else st, "Yesterday" if n in (6, 9) else "Today", small, None if ticked is None else n in ticked) for n in ns]))
    return f'<div style="flex: 1; min-height: 0; overflow: hidden">{"".join(out)}</div>'

def FlagsList(small=False):
    p = Page()
    return page("Flags in a list", p, sidebar(p, "board", small) + main(projhead(p, "issues", small) + viewbar(p, "list") + listbody(p, small)), small)

# ------------------------------------------------ What the canvas shows
def dark(name, title):
    """The same screen in Fleece dark."""
    return lambda: in_theme("Fleece", "Pencil", "Dark")().replace('name="Main"', f'name="{name}"').replace("Board in Fleece, dark", title)

# name: (title on the canvas, how it is drawn, small, can be used)
A = [
 [("FlagsBoard", "Flags on the board", FlagsBoard, False), ("FlagsList", "Flags in a list", FlagsList, False),
  ("FlagsBoardDark", "Flags on the board, dark", dark("FlagsBoard", "Flags on the board, dark"), False),
  ("FlagsBoardSmall", "Flags on the board, smallest window", lambda: FlagsBoard(True), True), ("FlagsListSmall", "Flags in a list, smallest window", lambda: FlagsList(True), True)],
]
ALL = {n: f for r in A for n, _, f, _ in r}
