"""Group E of stage 1b: the page of an issue when it needs something from you: one that is stuck, with an open question,
and one that waits for your check. And two small things on every page: ticking a line of "Done means", tying it to another issue."""
from kit import *
from board import ISS
from daily import CARET, dark, page, plain
from issue import PART, act, activity, add, crumb, day_, has, head, isrow, issue14, meansline, outside, prop, said, small_, top_, ul, value, well, whole
from needs_you import OTHER, field, pull
from screens import MUT, fchip
from teams import dot
from waiting import SAID6, body_, choice, lines6, note, only, shot, verdict

def issuepage(p, small, n, left, right, foot=""):
    return sidebar(p, "board", small) + main(whole(p, crumb(p, n), left, right, small, foot=foot))
def facts(p, small, *rows):
    """What it is set to: a name and its value, one below the other."""
    project = ("Project", "Claims and status" if small else wave("--prog", 17) + "Claims and status")
    lines = "".join(prop(k, v if v.startswith("<span") and k == "Time spent" else value(v, empty=v in ("None", "Nobody", "No date")), "", 72 if small else 84) for k, v in (project if r == "project" else r for r in rows))
    return f'<dl style="margin: 0; display: flex; flex-direction: column; {"font-size: 13px" if small else ""}">{lines}</dl>'
spent = lambda t: ("Time spent", f'<span style="font-weight: 500">{t}</span>')

# ------------------------------------------------ Stuck, with an open question
def asking(p, small):
    """The question, as under Waiting on you. It can be answered right here."""
    ways = f'<div style="display: grid; grid-template-columns: {"1fr" if small else "1fr 1fr"}; gap: 9px">{choice("Keep trying", "Ask for the next page by its marker, for half an hour.", "Weld")}{choice("Hand it over", "It goes back to To do, with what Weld found out.")}</div>'
    who = f'<div style="display: flex; align-items: center; gap: 11px">{p.av("Weld", 32)}<p style="margin: 0; line-height: 1.35"><strong>Weld is asking</strong><br><span style="font-size: 13px; {MUT}">25 min ago</span></p></div>'
    return f'<section aria-label="Weld is asking" style="flex: none; box-sizing: border-box; max-width: 760px; padding: {"14px 15px" if small else "16px 18px"}; border-radius: 10px; background: var(--well); --ko: var(--well); display: flex; flex-direction: column; gap: 12px">{who}<h2 style="margin: 0; font-size: {17 if small else 19}px; line-height: 1.3; font-weight: 700">The import failed three times. Keep trying, or hand it over?</h2>{body_("“I asked for the second page three times and got the first one again. I think Linear wants the marker of the last issue, not a page number.”")}{ways}{field(p, "own21", "Or say it your way", "send", "Answer")}{note("Weld hears it at its next step. Your answer is also kept with the decisions of this project.")}</section>'
def why(p):
    """Why it needs a look, and what you can do about each."""
    press = lambda t: f'<button style="flex: none; align-self: center; padding: 4px 0; border: 0; background: none; font-size: 13px; font-weight: 600; color: var(--acc)">{t}</button>'
    def line(key, t, because, more=""):
        return f'<li style="display: flex; gap: 11px; padding: 7px 0 8px; border-top: 1px solid var(--line); line-height: 1.4"><span style="display: flex; padding-top: 1px">{flagmark(p, key, 20)}</span><span style="flex: 1; min-width: 0"><span style="font-weight: 600">{t}</span><br><span style="font-size: 13px; {MUT}">{because}</span></span>{more}</li>'
    return f'<section>{ul([line("stuck", "Stuck", "Weld, 25 min ago: “It stops after the first page every time.”", press("It isn’t stuck any more")), line("overdue", "Overdue by 2 days", "It was due on December 24."), line("yours", "Flagged by you", "You put this on it yesterday.", press("Take it off"))])}</section>'
def IssueStuck(small=False):
    p = Page()
    text = "Fetch every issue from Linear and file it here, with its comments, labels and people. Nothing in Linear is changed."
    h1 = f'<h1 style="margin: 0; font-size: {22 if small else 26}px; line-height: 1.2; font-weight: 700; text-wrap: balance">{ISS[21][2]}</h1>'
    means = [meansline(p, False, t, "Not shown yet") for t in ("Every issue in Linear is here, with its comments", "Running it twice adds nothing twice", "What couldn’t come over is listed")]
    files = f'<div style="margin-top: 5px; display: flex; flex-wrap: wrap; gap: 9px">{fchip(p, "file", "import-log.txt", "Weld, 4 min ago")}{fchip(p, "film", "stops-after-page-1.mov", "Weld, 30 min ago")}{fchip(p, "table", "marker-test.csv", "Version 2, Weld, 11 min ago")}</div>'
    open_ = well('<p style="margin: 0"><strong>The import failed three times. Keep trying, or hand it over?</strong></p><p style="margin: 5px 0 0; color: var(--ask); font-weight: 600">Not answered yet</p>')
    happened = [day_("Yesterday"), small_(p, "Fred", "You filed it, and put your flag on it", "3:05 PM"), day_("Today"), small_(p, "Weld", "Weld claimed it", "1:47 PM"), said(p, "Weld", "Weld", "2:17 PM", "It fetched 25 issues and stopped. The film shows it."), small_(p, "Weld", "Weld said that it is stuck", "2:22 PM"), said(p, "Weld", "Weld asked you", "2:22 PM", open_)]
    left = [h1, asking(p, small), why(p), body_(text), f'<section>{head("Done means", "0 of 3 shown to work", add(p, "Add a line"))}{ul(means)}</section>',
            f'<section>{head("Other issues", "", add(p, "Add another"))}{ul([isrow(p, 19, "Blocks"), isrow(p, 35, "Blocks"), isrow(p, 34, "Has to do with", "Niddy")])}</section>', f'<section>{head("Files", "", add(p, "Attach", "clip"))}{files}</section>', activity(p, happened)]
    card = has(p, small, p.av("Weld", 38 if small else 44), "Weld has this", "For 1 hr,<br>heard from 2 min ago", "If Weld goes quiet for 30 minutes, the claim ends by itself and its notes stay here.", act("End claim"), act("Give it to…"))
    due = f'{p.ic("calendar", 16, "color: var(--prog)")}<span style="color: var(--prog); font-weight: 600">December 24</span>'
    right = [card, facts(p, small, ("Status", p.st("progress") + "In progress"), ("Priority", p.pri("high") + "High"), ("Owner", p.av("Distaff", 20) + "Distaff"), ("Labels", dot("--prog") + "Import"), ("Due", due), ("Type", "Feature"), ("Area", "Import"), "project", ("Checked by", "Another agent"), ("It changes", "import.rs, linear.rs"), spent("1 hr"))]
    return page("One issue, stuck, with an open question", p, issuepage(p, small, 21, left, right), small)

# ------------------------------------------------ It needs your check
def IssueCheck(small=False):
    p = Page()
    text = "Every change that an agent makes can be taken back, one at a time, from the history of the issue."
    done = f'<section style="flex: none; max-width: 720px"><p style="margin: 0 0 3px; font-size: 13px; {MUT}">What Merino said when it finished, yesterday</p>{body_(SAID6)}</section>'
    h = 96 if small else 150
    files = f'<div style="margin-top: 7px; max-width: 720px; display: flex; gap: 12px">{shot(p, "undo-on-the-board.mov", True, h)}{shot(p, "both-values.png", False, h)}</div>'
    pr = f'<span style="width: 22px; display: flex; justify-content: center">{p.ic("pr", 18, "color: var(--mut)")}</span>'
    asked = well(f'<p style="margin: 0"><strong>OK to remove 3 finished worktrees?</strong></p><p style="margin: 5px 0 0; display: flex; align-items: center; gap: 8px">{p.av("Fred", 20)}<span>“Yes, remove them.”</span><span style="font-size: 13px; {MUT}">As Merino tells it</span></p>')
    happened = [day_("Yesterday"), small_(p, "Merino", "Merino claimed it", "1:20 PM"), small_(p, "Merino", "Merino finished it, and it needs your check", "4:25 PM"), small_(p, "", f'<span style="display: flex; flex-wrap: wrap; align-items: center; gap: 2px 10px">Pull request 27 was merged{outside(p)}</span>', "4:32 PM", pr), day_("Today"), said(p, "Merino", "Merino passed on an answer of yours", "2:27 PM", asked)]
    left = [top_(p, small, 6, only(p), text, part=False), done, f'<section>{head("Done means", "3 of 3 shown to work", add(p, "Add a line"))}{ul(lines6(p))}</section>', f'<section style="flex: none">{head("Files", "", add(p, "Attach", "clip"))}{files}</section>', activity(p, happened)]
    card = has(p, small, p.av("Merino", 38 if small else 44), "Merino did this", "It waits for you<br>since yesterday", "Nobody has it now. If you send it back, it goes to To do with your words, for whoever takes it next.")
    right = [card, facts(p, small, ("Status", p.st("merged") + "Needs a check"), ("Priority", p.pri("high") + "High"), ("Owner", p.av("Merino", 20) + "Merino"), ("Labels", dot("--ask") + "I want to see it"), ("Due", "No date"), ("Type", "Feature"), ("Area", "History"), "project", ("Checked by", "You"), ("It changes", "undo.rs, history.rs"), spent("3 hr 5 min")), f'<section>{pull(p, 27, "Merged", [])}</section>']
    return page("One issue that needs your check", p, issuepage(p, small, 6, left, right, verdict(p, small)), small)

# ------------------------------------------------ Ticking a line, tying it to another issue
def IssueTick():
    """You show yourself that a line is so, with words, with a file, or without either."""
    p = Page()
    quiet = f'{BTN}; border: 0; background: none; {MUT}'
    ask = f'<div role="dialog" aria-label="What shows that it works?" style="{POP}; position: absolute; z-index: 2; left: 31px; top: calc(100% - 4px); width: 520px; padding: 13px 16px 15px"><h3 style="margin: 0 0 9px; font-size: 15px; font-weight: 700">What shows that it works?</h3><div style="border: 1px solid var(--acc); border-radius: 9px"><div role="textbox" aria-label="What you saw" style="min-height: 44px; padding: 9px 12px 4px; font-size: 15px; line-height: 1.5">I ran it twice. One agent got it each time, 199 were refused.{CARET}</div><div style="padding: 0 4px 4px 3px">{plain(p, "clip", "Attach a file")}</div></div><div style="margin-top: 12px; display: flex; gap: 8px"><button style="{PRIM}">Tick it</button><button style="{SEC}">Tick it without proof</button><button style="{quiet}">Cancel</button></div></div>'
    return page("One issue, ticking a line yourself", p, issue14(p, tick_=ask))
TIES = [("Blocks", "The other one has to wait for this one."), ("Is blocked by", "This one has to wait for the other one."), ("Belongs to", "It is a part of the other one, as a sub-issue."), ("Is the same as", "One of the two is enough."), ("Has to do with", "Whoever works on one should know the other.")]
def IssueTie(find=False):
    """First how the two belong together, then `find`: which one it is."""
    p = Page()
    if not find:
        line = lambda t, d, on: f'<button role="menuitem" style="display: block; width: 100%; padding: 6px 10px 7px; border: 0; border-radius: 7px; background: {"var(--sel); --ko: var(--sel)" if on else "none"}; text-align: left; line-height: 1.4"><span style="font-weight: 600">{t}</span><br><span style="font-size: 13px; {MUT}">{d}</span></button>'
        inner = f'<h3 style="margin: 0; padding: 5px 10px 6px; font-size: 13px; font-weight: 500; {MUT}">NON-14…</h3>{"".join(line(t, d, t == "Has to do with") for t, d in TIES)}'
        pop = f'<span role="menu" aria-label="How NON-14 belongs to another issue" style="{POP}; display: block; position: absolute; z-index: 2; right: -8px; top: 32px; width: 330px; white-space: normal">{inner}</span>'
    else:
        mark = lambda t: re.sub("([Cc]laim)", r'<span style="font-weight: 700; text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; text-decoration-color: var(--acc)">\1</span>', t)
        def line(n, on=False, there=False, note=""):
            st, t = (ISS[n][0], ISS[n][2]) if n in ISS else (PART[n], OTHER[n])
            right = f'<span style="flex: none; font-size: 13px; {MUT}">{"Tied already" if there else note}</span>'
            return f'<button role="option" {"aria-disabled=\"true\"" if there else ""} style="display: flex; align-items: center; gap: 10px; width: 100%; min-height: 36px; padding: 0 10px; border: 0; border-radius: 7px; background: {"var(--sel); --ko: var(--sel)" if on else "none"}; text-align: left">{p.st(st, 17)}<span style="flex: none; width: 50px; font-size: 13px; {MUT}">NON-{n}</span><span style="flex: 1; min-width: 0; {MUT if there else ""}">{mark(t)}</span>{right}</button>'
        back = f'<button aria-label="Back" style="width: 26px; height: 26px; display: grid; place-items: center; border: 0; border-radius: 6px; background: none; {MUT}"><span style="display: flex; transform: rotate(180deg)">{p.ic("chevron", 14)}</span></button>'
        typed = f'<div style="display: flex; align-items: center; gap: 9px; height: 36px; margin: 4px 0 5px; padding: 0 10px; border-bottom: 1px solid var(--line)">{p.ic("search", 16, "color: var(--mut)")}<span role="searchbox" aria-label="Number or words" style="flex: 1">claim{CARET}</span><span style="font-size: 13px; {MUT}">Number or words</span></div>'
        inner = f'<h3 style="margin: 0; display: flex; align-items: center; gap: 4px; font-size: 14px; font-weight: 600">{back}NON-14 has to do with…</h3>{typed}{line(17, True)}{line(20)}{line(29)}{line(5, note="A sub-issue of it")}{line(7, note="A sub-issue of it")}{line(30, there=True)}'
        pop = f'<span role="dialog" aria-label="NON-14 has to do with" style="{POP}; display: block; position: absolute; z-index: 2; right: -8px; top: 32px; width: 470px; white-space: normal">{inner}</span>'
    return page("One issue, tying it to another one", p, issue14(p, tie=pop, start=1))
def IssueUntie(parent=False):
    """The smallest window: a tie is taken away in its menu. `parent`: the issue that this one belongs to."""
    p = Page()
    where = "position: relative; z-index: 2; margin: -3px 0" if parent else "position: absolute; z-index: 2; right: 0; top: 5px"
    menu = f'<span style="{where}"><button aria-label="More" aria-expanded="true" style="width: 28px; height: 26px; display: grid; place-items: center; border: 0; border-radius: 6px; background: var(--sel); --ko: var(--sel)">{p.ic("more", 17)}</button><span role="menu" aria-label="NON-{2 if parent else 30}" style="{POP}; display: block; position: absolute; right: 0; top: 30px; width: 190px; font-size: 14px; color: var(--ink)">{menuline(p.ic("close", 16), "Take it away", on=True)}</span></span>'
    return page("One issue, a tie is taken away", p, issue14(p, True, leave=menu) if parent else issue14(p, True, start=2, away=menu), True)

# name: (title on the canvas, how it is drawn, small)
E = [
 [("IssueStuck", "One issue, stuck, with an open question", IssueStuck, False), ("IssueCheck", "One issue that needs your check", IssueCheck, False), ("IssueStuckDark", "One issue, stuck, dark", dark("IssueStuck", "One issue, stuck, dark"), False), ("IssueCheckDark", "One issue that needs your check, dark", dark("IssueCheck", "One issue that needs your check, dark"), False),
  ("IssueStuckSmall", "One issue, stuck, smallest window", lambda: IssueStuck(True), True), ("IssueCheckSmall", "One issue that needs your check, smallest window", lambda: IssueCheck(True), True)],
 [("IssueTick", "Ticking a line yourself", IssueTick, False), ("IssueTie", "Tying it to another issue: how", IssueTie, False), ("IssueTieFind", "Tying it to another issue: which one", lambda: IssueTie(True), False), ("IssueUntie", "A tie is taken away, smallest window", IssueUntie, True), ("IssueUntieParent", "What it belongs to is taken away, smallest window", lambda: IssueUntie(True), True)],
]
