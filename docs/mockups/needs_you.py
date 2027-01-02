"""Group B of stage 1b, what needs you: Inbox and a notice on the Mac, My issues,
the strip with an agent's work, the history of an issue, the trash, the question
when a card is moved that an agent has, search, the list of shortcuts."""
from kit import *
from board import ISS, col, issue_link, link
from daily import CARET, SAYS, answer, boardbody, dark, fcard, irow, page, seg, strip
from screens import MUT, W, top

HIDDEN = 'style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)"'
# A box to tick that is a real one: the keyboard reaches it, and Space changes it. It looks like `tick` in kit.py.
TICKS = ".nl .tick{appearance:none;-webkit-appearance:none;box-sizing:border-box;margin:0;border:1.5px solid var(--mut);border-radius:4px;background:none}.nl .tick:checked{border-color:var(--acc);background:var(--acc)}.nl .tick:not(:checked)+svg{visibility:hidden}"
def realtick(p, on, name="", size=16):
    """The page has to have TICKS as its `extra_css`. `name`: for a screen reader, if no label is around it."""
    called = f' aria-label="{name}"' if name else ""
    return f'<span style="--ko: var(--acc); flex: none; position: relative; display: flex; color: var(--onacc)"><input class="tick" type="checkbox"{called}{" checked" if on else ""} style="width: {size}px; height: {size}px">{p.ic("check", size - 2, "position: absolute; left: 1px; top: 1px; pointer-events: none")}</span>'
def field(p, name, hint, ic, press):
    """One line to write in, with its button."""
    return f'<div style="display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)"><label for="{name}" {HIDDEN}>{hint}</label><input id="{name}" placeholder="{hint}" style="flex: 1; min-width: 0; height: 34px; border: 0; background: none"><button style="{SEC}">{p.ic(ic,16)}{press}</button></div>'

# ------------------------------------------------ Inbox
# mark, what happened, issue, when. The newest first in each part.
LOOK = [("stuck", "Weld is stuck", 21, "2:22 PM"), ("back", "Madder sent it back", 23, "1:40 PM"), ("nobody", "Nobody has it any more", 9, "1:05 PM")]
WELL = [("pr", "Pull request 29 is merged", 3, "2:31 PM"), ("pr", "Pull request 30 is merged", 31, "2:05 PM"), ("done", "Merino finished it", 29, "1:52 PM"), ("done", "Bobbin finished it", 27, "1:31 PM"), ("done", "Shetland finished it", 32, "1:20 PM"),
        ("pr", "Pull request 28 is merged", 25, "12:57 PM"), ("done", "Niddy finished it", 30, "12:38 PM"), ("done", "Madder checked it, and it is done", 24, "12:10 PM"), ("done", "Romney finished it", 22, "11:48 AM")]
BEFORE = [("pr", "Pull request 27 is merged", 6, "Yesterday")]
OTHER = {22: "Draw a mark for each priority", 24: "Keep a draft when the window closes", 25: "Show a picture that is attached", 27: "Sort the list by due date", 29: "End a claim with a handoff", 31: "Say what a good handoff needs"}
def newsmark(p, kind, size=17):
    if kind == "done": return p.st("done", size)
    if kind == "back": return p.ic("undo", size, "color: var(--prog)")
    if kind == "pr": return p.ic("pr", size, "color: var(--rev)")
    if kind == "moved": return p.ic("crew", size, "color: var(--rev)")
    return flagmark(p, kind, size)
def news(p, kind, what, n, when, new=True, on=False, said="", to="Inbox.dc.html"):
    """`said`: what stands under it if it isn't about an issue. `to`: where it leads."""
    said = said or f"NON-{n}, {OTHER.get(n) or ISS[n][2]}"
    dot = '<span role="img" aria-label="New" style="flex: none; width: 8px; height: 8px; border-radius: 4px; background: var(--acc)"></span>' if new else ""
    return f"""<a href="{to}" {'aria-current="true"' if on else ""} style="display: flex; gap: 11px; padding: 6px 12px; border-radius: 9px; {"background: var(--sel); --ko: var(--sel)" if on else ""}"><span style="display: flex; padding-top: 1px">{newsmark(p, kind)}</span><span style="flex: 1; min-width: 0; line-height: 1.4"><span style="display: flex; justify-content: space-between; gap: 10px"><span style="font-weight: {600 if new else 500}">{what}</span><span style="flex: none; font-size: 13px; {MUT}">{when}</span></span><span style="display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 13px; {MUT}"><span>{said}</span>{dot}</span></span></a>"""

def Inbox(small=False, other=None, attention=False):
    """`other(p)`: something else than Weld is opened. Gives its line, what stands beside the list. Use attention for a line worth a look."""
    p = Page()
    head = lambda t, when: f'<h2 style="margin: 0; padding: 0 12px 2px; display: flex; justify-content: space-between; align-items: baseline; font-size: 15px; font-weight: 700">{t}<span style="font-size: 13px; font-weight: 400; {MUT}">{when}</span></h2>'
    first, beside_ = other(p) if other else ("", "")
    part = lambda t, rows, first="": f'<h3 style="margin: 0; padding: 8px 12px 3px; font-size: 13px; font-weight: 500; {MUT}">{t} <span style="font-weight: 400">{len(rows) + bool(first)}</span></h3>' + first + "".join(news(p, *a, on=a[2] == 21 and not other) for a in rows)
    left = f"""<section aria-label="What happened" style="flex: 0 0 {312 if small else 404}px; box-sizing: border-box; padding: 14px 10px 0; border-right: 1px solid var(--line); overflow: hidden; display: flex; flex-direction: column; gap: 15px">
<div>{head("While you were away", "Since 11:20 AM")}{part("Worth a look" if attention else "May need a look", LOOK, first if attention else "")}{part("Went well", WELL[:-1] if other else WELL, "" if attention else first)}</div>
<div>{head("Before that", "")}{"".join(news(p, *a, new=False) for a in BEFORE)}</div></section>"""
    pad = "24px 26px" if small else "34px 44px"
    right = f"""<article style="flex: 1; min-width: 0; box-sizing: border-box; padding: {pad}; display: flex; flex-direction: column; gap: 20px">
<div style="display: flex; align-items: center; gap: 14px">{p.av("Weld", 44 if small else 52)}<div style="min-width: 0"><h2 style="margin: 0; font-size: {20 if small else 25}px; line-height: 1.22; font-weight: 700">Weld is stuck</h2><a {issue_link(21)} style="{MUT}; text-decoration: underline">NON-21, Bring issues over from Linear</a></div></div>
<div style="max-width: 62ch"><p style="margin: 0; font-size: 15px; line-height: 1.55">“The import stops after the first page every time. I tried smaller batches and a slower pace. It stops at the same spot.”</p><p style="margin: 7px 0 0; font-size: 13px; {MUT}">Weld, at 2:22 PM</p></div>
<div style="display: flex; flex-wrap: wrap; gap: 8px 18px">{flag(p, "waiting")}{flag(p, "overdue", "Overdue by 2 days")}{flag(p, "yours")}</div>
<div style="max-width: 640px">{field(p, "help", "Write to Weld", "send", "Send")}<p style="margin: 8px 0 0; font-size: 13px; {MUT}">Weld reads it at its next step. It is kept on the issue as a comment.</p></div>
<div style="display: flex; flex-wrap: wrap; gap: 8px"><button style="{SEC}">{p.ic("mine",16)}Open NON-21</button><button style="{SEC}">{p.ic("crew",16)}Give it to somebody else</button></div></article>"""
    right = beside_ or right
    bar = top("Inbox", "What happened. Nothing here waits for an answer.", f'<button style="{SEC}">{p.ic("check",16)}Mark all as read</button>')
    return page("Inbox", p, sidebar(p, "inbox", small) + main(bar + f'<div style="flex: 1; min-height: 0; display: flex">{left}{right}</div>'), small)

# ------------------------------------------------ A notice on the Mac
def desktop(p, menu=""):
    """The Mac while another app is in front: the menu bar, that app and the Dock. `menu`: what is open under our mark in the menu bar."""
    line = lambda w, h=9: f'<span style="display: block; width: {w}; height: {h}px; border-radius: 5px; background: var(--line)"></span>'
    face = lambda s: f'<span style="flex: none; width: {s}px; height: {s}px; display: grid; place-items: center; border-radius: {round(s * .24)}px; background: var(--acc)"><svg width="{round(s * .74)}" height="{round(s * .74)}" viewBox="0 0 24 24" aria-hidden="true" style="color: var(--onacc)"><path d="M2.5 15.5c2.7-9.3 5.9-10.3 7.9-4.6 1.9 5.7 4.9 7.3 7.2 1.3.7-1.9 1.9-3.6 3.9-4.7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"></path></svg></span>'
    menubar = f'<div style="position: absolute; inset: 0 0 auto; height: 28px; box-sizing: border-box; padding: 0 14px; display: flex; align-items: center; gap: 18px; background: var(--panel); font-size: 13px"><strong>Another app</strong><span style="{MUT}">File</span><span style="{MUT}">Edit</span><span style="{MUT}">View</span><span style="margin-left: auto; display: flex; align-items: center; gap: 5px; font-weight: 600{"; position: relative; align-self: stretch; padding: 0 8px; background: var(--acc); color: var(--onacc)" if menu else ""}">{MARK.replace("width=\"24\" height=\"24\"", "width=\"18\" height=\"18\"").replace("--acc", "--onacc" if menu else "--ink")}4{menu}</span><span>2:22 PM</span></div>'
    dots = "".join('<span style="width: 11px; height: 11px; border-radius: 6px; background: var(--line)"></span>' for _ in range(3))
    app = f'<div aria-hidden="true" style="position: absolute; left: 56px; top: 66px; width: 640px; height: 440px; box-sizing: border-box; padding: 14px 16px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); display: flex; flex-direction: column; gap: 15px"><span style="display: flex; gap: 7px; margin-bottom: 14px">{dots}</span>{line("46%",16)}{line("88%")}{line("82%")}{line("90%")}{line("38%")}<span></span>{line("84%")}{line("91%")}{line("60%")}</div>'
    blank = "".join('<span style="width: 46px; height: 46px; border-radius: 11px; background: var(--line)"></span>' for _ in range(3))
    dock = f'<div aria-label="Dock" style="position: absolute; left: 50%; bottom: 12px; transform: translateX(-50%); padding: 8px; border: 1px solid var(--line); border-radius: 18px; background: var(--panel); display: flex; gap: 9px">{blank}<span style="position: relative">{face(46)}<span style="position: absolute; top: -7px; right: -7px; min-width: 22px; box-sizing: border-box; padding: 0 6px; border-radius: 11px; background: var(--stuck); color: var(--panel); font-size: 13px; line-height: 22px; font-weight: 700; text-align: center">4</span></span>{blank}</div>'
    return menubar, app, dock, face
def mac_notice(face, title, detail):
    return f'<div role="alert" style="position: absolute; right: 16px; top: 44px; width: 356px; box-sizing: border-box; padding: 13px 14px; border: 1px solid var(--line); border-radius: 18px; background: var(--card); box-shadow: 0 14px 40px rgba(10, 14, 20, .26); display: flex; align-items: center; gap: 12px">{face(40)}<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="display: flex; justify-content: space-between; gap: 10px"><strong>{title}</strong><span style="font-size: 13px; {MUT}">now</span></span><span>{detail}</span></span></div>'

def Notice():
    p = Page()
    menubar, app, dock, face = desktop(p)
    note = mac_notice(face, "Weld is stuck", "NON-21, Bring issues over from Linear")
    return wrap("A notice on the Mac", menubar + app + note + dock, p, 960, 640, WINDOW + "; background: var(--sel)")

# ------------------------------------------------ My issues
MINE = [("person", "You own", [(18, "Phone app"), (26, "Look and feel")]), ("flag", "Flagged by you", [(21, "Claims and status"), (17, "Claims and status")]),
        ("write", "Filed by you", [(37, "Claims and status"), (23, "Claims and status"), (12, "Claims and status"), (9, "Claims and status")]), ("done", "Done in the last 2 weeks", [(30, "Claims and status"), (32, "Claims and status")])]
def MyIssues(small=False):
    p = Page()
    out = []
    for ic, name, rows in MINE:
        lead = p.st("done") if ic == "done" else p.ic(ic, 17)
        out.append(f'<section><h2 style="--ko: var(--well); margin: 0; display: flex; align-items: center; gap: 9px; height: 36px; padding: 0 18px; background: var(--well); font-size: 14px; font-weight: 600">{lead}{name}<span style="font-weight: 400; {MUT}">{len(rows)}</span></h2>{"".join(irow(p, n, ISS[n][0], "Yesterday" if n in (9, 26) else "Today", small, proj=pr) for n, pr in rows)}</section>')
    new = f'<button style="{PRIM}">{p.ic("plus",16)}New issue</button>'
    body = f'<div style="flex: 1; min-height: 0; overflow: hidden">{"".join(out)}</div>'
    return page("My issues", p, sidebar(p, "my", small) + main(top("My issues", "What you own, flagged or filed", new) + viewbar(p, "list") + body), small)

# ------------------------------------------------ The strip with an agent's work
STRIP = 320  # it has to do its work this narrow, because later it stands beside every chat
# For each agent: its state, questions that wait for the owner, and its issues in four parts.
# An issue: number, for how long or what became of it, lines of "Done means" met, its pull request.
# A pull request: number, state, then what is to be said about it as (icon, words, color).
WORK = {
 "Merino": dict(state=("Working,", "heard from 20 sec ago"), asks=0,
   has=[(14, "for 12 min", (2, 3), (33, "Draft", [("check", "5 of 6 checks passed, 1 is running", "--mut"), ("comment", "1 comment to answer", "--prog")]))],
   owns=[(35, "", None, None)],
   lately=[(29, "done at 1:52 PM", None, (26, "Merged", [])), (6, "finished yesterday", None, (27, "Merged", []))]),
 "Weld": dict(state=("Stuck,", "heard from 2 min ago"), asks=1, tone="--stuck",
   has=[(21, "for 1 hr", (0, 3), None)], owns=[], lately=[(8, "finished yesterday", None, (25, "Merged", []))]),
 "Madder": dict(state=("Working,", "heard from 1 min ago"), asks=0,
   has=[(28, "for 6 min", (1, 2), (32, "Open", [("close", "1 of 6 checks failed", "--stuck"), ("comment", "2 comments to answer", "--prog")]))],
   checks=[(20, "for 18 min, made by Merino", None, None)], owns=[],
   lately=[(24, "checked it at 12:10 PM", None, None)]),
 "Romney": dict(state=("Not on shift", "since 12:35 PM"), asks=1, has=[], owns=[],
   lately=[(9, "let go at 1:05 PM", None, (24, "Open", [("comment", "2 comments to answer", "--prog")])), (22, "done at 11:48 AM", None, None)]),
}
OTHER[8] = "Show when an agent was last heard from"
def meter(met, of):
    bits = "".join(f'<span style="width: 20px; height: 5px; border-radius: 3px; background: var({"--done" if i < met else "--line"})"></span>' for i in range(of))
    return f'<span style="display: flex; align-items: center; gap: 8px; font-size: 13px; {MUT}"><span aria-hidden="true" style="display: flex; gap: 3px">{bits}</span>{met} of {of} shown to work</span>'
def pull(p, n, state, says):
    c = {"Merged": "--done", "Open": "--rev"}.get(state, "--mut")  # a draft leaves its issue in progress
    lines = "".join(f'<span style="display: flex; align-items: center; gap: 7px; font-size: 13px; color: var({c_}); font-weight: {500 if c_ == "--mut" else 600}">{p.ic(ic, 15)}{t}</span>' for ic, t, c_ in says)
    return f'<a style="display: flex; flex-direction: column; gap: 5px; margin-top: 3px; padding: 7px 10px 8px; border: 1px solid var(--line); border-radius: 8px"><span style="display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 600">{p.ic("pr", 15, f"color: var({c})")}<span style="flex: 1">Pull request {n}</span><span style="font-weight: 500; {MUT}">{state}</span></span>{lines}</a>'
def workline(p, n, note, met, pr, brief=False):
    """One issue in the strip. `brief`: only what became of it."""
    st, title = (ISS[n][0], ISS[n][2]) if n in ISS else ("done", OTHER[n])
    said = "" if brief and n != 9 and n != 6 else "".join(f'<span style="display: flex">{flag(p, k, t)}</span>' for k, t in SAYS.get(n, []))
    small_pr = pr and brief and not pr[2]
    line2 = ", ".join(x for x in (f"NON-{n}", note) if x)
    merged = f'<span style="display: flex; align-items: center; gap: 6px; font-size: 13px; {MUT}">{p.ic("pr", 15)}Pull request {pr[0]} is {pr[1].lower()}</span>' if small_pr else ""
    return f"""<li style="display: flex; gap: 10px; padding: 9px 0; border-top: 1px solid var(--line)"><span style="display: flex; padding-top: 1px">{p.st(st)}</span><div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px"><a {issue_link(n)} style="line-height: 1.35"><span style="font-weight: {500 if brief else 600}">{title}</span><br><span style="font-size: 13px; {MUT}">{line2}</span></a>{said}{merged}{meter(*met) if met else ""}{pull(p, *pr) if pr and not small_pr else ""}</div></li>"""
def work(p, who, close=True, wide=STRIP):
    """What an agent has, checks and owns, with its pull requests. Live."""
    w = WORK[who]
    part = lambda t, rows, brief=False: f'<section><h3 style="margin: 0 0 7px; font-size: 13px; font-weight: 500; {MUT}">{t}</h3><ul style="list-style: none; margin: 0; padding: 0">{"".join(workline(p, *r, brief=brief) for r in rows)}</ul></section>' if rows else ""
    does, heard = w["state"]
    x = f'<button aria-label="Close" style="align-self: flex-start; width: 28px; height: 28px; margin: -3px -7px 0 0; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close",15)}</button>' if close else ""
    asks = f'<a href="WaitingAsk.dc.html" style="display: flex; align-items: center; gap: 7px; padding: 9px 11px; border-radius: 9px; background: var(--soft); --ko: var(--soft); font-weight: 600">{p.ic("waiting",17,"color: var(--ask)")}<span style="flex: 1">{who} asks you something</span><span style="color: var(--acc)">Answer</span></a>' if w["asks"] else ""
    nothing = f'<p style="margin: 0; padding: 14px; border-radius: 9px; background: var(--well); line-height: 1.45"><strong>{who} has nothing now.</strong><br><span style="{MUT}">It can take one when it is back. Until then you can make it the owner of one.</span></p>' if not (w["has"] or w.get("checks") or w["owns"]) else ""
    return f"""<aside aria-label="What {who} is working on" style="--ko: var(--panel); flex: 0 0 {wide}px; width: {wide}px; box-sizing: border-box; padding: 16px 16px 18px; overflow: hidden; display: flex; flex-direction: column; gap: 17px">
<div style="display: flex; align-items: center; gap: 12px">{p.av(who, 40)}<div style="flex: 1; min-width: 0; line-height: 1.35"><h2 style="margin: 0; font-size: 16px; font-weight: 700">{who} <span style="font-size: 13px; font-weight: 400; {MUT}">{AV[who][0]}</span></h2><span style="font-size: 13px; {MUT}"><span style="{f"font-weight: 600; color: var({w['tone']})" if "tone" in w else ""}">{does}</span> {heard}</span></div>{x}</div>
{asks}{nothing}{part("Has now", w["has"])}{part("Is checking", w.get("checks", []))}{part("Also owns", w["owns"])}{part("In the last day", w["lately"], True)}</aside>"""
def beside(html, strip_):
    """A screen with the strip at its right edge."""
    return f'<div style="flex: 1; min-height: 0; display: flex">{html}<div style="flex: none; display: flex; border-left: 1px solid var(--line)">{strip_}</div></div>'

NOW = [("Distaff", "Planning, leading others", "Leading the move from Linear", "--ink", "Claude, account 2", "1 min ago"), ("Merino", "Tricky logic, databases", "Working on NON-14", "--ink", "Claude, account 1", "20 sec ago"),
       ("Shetland", "Screens and motion", "Working on NON-12", "--ink", "Claude, account 2", "1 min ago"), ("Jacob", "Planning, writing", "Waiting on you", "--ask", "Claude, account 1", "8 min ago"),
       ("Weld", "Imports, data clean-up", "Stuck on NON-21", "--stuck", "Codex", "2 min ago"), ("Madder", "Reviewing others’ work", "Working on NON-28", "--ink", "Codex", "1 min ago"),
       ("Niddy", "Research, long documents", "Quiet on NON-34", "--prog", "Gemini, in Antigravity", "Just now"), ("Bobbin", "Small, clear jobs", "Checking NON-3", "--ink", "GLM", "Just now"), ("Romney", "Drawing, icons", "Not on shift", "--mut", "Claude, account 2", "12:35 PM")]
def crewlist(p, small, on, ticked=None):
    """`ticked`: who is chosen for something. None while nobody is being chosen. Then each line is a box with the tick and, beside it, the link."""
    picked = ticked or ()
    face = lambda n, more="": f'<span style="display: flex; align-items: center; gap: 12px; min-width: 0">{p.av(n, 38)}<span style="line-height: 1.35; min-width: 0"><span style="font-size: 15px; font-weight: 700">{n}</span><br><span style="font-size: 13px; {MUT}">{more or AV[n][0]}</span></span></span>'
    out = []
    for n, good, now, c, runs, heard in NOW:
        look = "background: var(--sel); --ko: var(--sel)" if n == on else "background: var(--soft); --ko: var(--soft)" if n in picked else ""
        tinted = n == on or n in picked
        state = f'<span style="font-weight: 600; color: var({"--ink" if tinted and c != "--mut" else c})">{now}</span>'
        told = f'<span style="color: var({"--ink" if tinted else c}); font-weight: 600">{now}</span>' if c not in ("--ink", "--mut") else now
        cells = f'{face(n, told)}<span style="font-size: 13px; text-align: right; {MUT}">{heard}</span>' if small else f'{face(n)}<span>{good}</span>{state}<span>{runs}</span><span style="{MUT}">{heard}</span>'
        if ticked is not None:
            # The columns stay under their names: the first one gives up the 28 pixels of the tick.
            cols = "minmax(0, 1fr) auto" if small else "calc(19% - 22.68px) calc(24% + 6.72px) calc(22% + 6.16px) calc(20% + 5.6px) calc(15% + 4.2px)"
            out.append(f'<div style="display: flex; align-items: center; gap: 12px; padding: 0 {12 if small else 14}px; border-radius: 9px; {look}">{realtick(p, n in picked, f"Select {n}")}<a href="CrewWork.dc.html" style="flex: 1; min-width: 0; display: grid; grid-template-columns: {cols}; align-items: center; min-height: 58px; border-radius: 7px">{cells}</a></div>')
            continue
        out.append(f'<a href="CrewWork.dc.html" {"aria-current=&quot;true&quot;".replace("&quot;", chr(34)) if n == on else ""} style="display: grid; grid-template-columns: {"minmax(0, 1fr) auto" if small else "19% 24% 22% 20% 15%"}; align-items: center; min-height: 58px; padding: 0 {12 if small else 14}px; border-radius: 9px; {look}">{cells}</a>')
    head = "" if small else f'<div style="display: grid; grid-template-columns: 19% 24% 22% 20% 15%; padding: 0 14px 8px; font-size: 13px; {MUT}">' + "".join(f"<span>{t}</span>" for t in ["Agent", "Good at", "Right now", "Runs on", "Last heard from"]) + "</div>"
    return f'<section aria-label="Crew" style="flex: 1; min-width: 0; box-sizing: border-box; padding: {"12px 10px" if small else "20px 14px"}; overflow: hidden">{head}{"".join(out)}</section>'
def CrewWork(small=False):
    p = Page()
    who = "Weld" if small else "Merino"
    bar = crewhead("crew", f'<button style="{PRIM}">{p.ic("plus",16)}Add an agent</button>')
    return page("What an agent is working on", p, sidebar(p, "crew", small) + main(bar + beside(crewlist(p, small, who), work(p, who))), small)

def BoardWork():
    """Opened from a portrait on the board. The columns make room for it."""
    p = Page()
    c = lambda st, ns: col(p, st, len(ns), [fcard(p, n, True) for n in ns]).replace("min-width: 0;", "min-width: 0; overflow: hidden;", 1)
    ring = 'border-radius: 7px; background: ' + AV["Madder"][1]
    review = c("review", [9, 12, 28])
    assert review.count(ring) == 1, "Madder’s portrait has to be in the column In review exactly once, or the ring goes around the wrong one. Look at HAS in daily.py, and at how Page.av in kit.py writes a portrait."
    review = review.replace(ring, ring + "; outline: 2px solid var(--acc); outline-offset: 2px")
    cols = c("todo", [17, 23, 19, 35, 36]) + c("progress", [14, 15, 34, 21]) + review + strip(p, "merged", 2) + strip(p, "done", 8)
    board = f'<div style="flex: 1; min-width: 0; display: flex; align-items: stretch; gap: 10px; padding: 0 14px 18px 18px">{cols}</div>'
    return page("What an agent is working on, from the board", p, sidebar(p, "board") + main(projhead(p, "issues") + viewbar(p, "board") + beside(board, work(p, "Madder"))))

def ChatWork():
    """Later, in stage 5: the same strip beside a chat with an agent."""
    p = Page()
    lab = f"margin: 0; padding: 0 10px 5px; font-size: 13px; font-weight: 500; {MUT}"
    r = lambda ic, t, on=False: f'<a href="RoomAll.dc.html" style="display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 0 10px; border-radius: 7px; {"background: var(--sel); --ko: var(--sel); font-weight: 600" if on else ""}">{ic}<span style="flex: 1">{t}</span></a>'
    left = f"""<section aria-label="Rooms" style="--ko: var(--panel); flex: 0 0 216px; box-sizing: border-box; padding: 14px 10px; border-right: 1px solid var(--line); display: flex; flex-direction: column; gap: 18px"><div><h2 style="{lab}">Rooms</h2>{r(p.ic("rooms"),"Everyone")}{r(p.ic("folder"),"Claims and status")}{r(p.st("stuck"),"NON-21, the import")}</div><div><h2 style="{lab}">One to one</h2>{r(p.av("Merino",22),"Merino",True)}{r(p.av("Weld",22),"Weld")}{r(p.av("Madder",22),"Madder")}</div></section>"""
    said = [("Fred", "2:40 PM", "How far are you with the double claims?"), ("Merino", "2:41 PM", "Two of the three things are shown to work. The last one is running now: 200 claims at once."),
            ("Fred", "2:43 PM", "And if that fails?"), ("Merino", "2:44 PM", "Then I write down what I saw before I change anything. You’ll find it on NON-14."), ("Merino", "2:46 PM", "There is one comment on the pull request that I still have to answer. I’ll do that while the test runs.")]
    msgs = "".join(f'<li style="display: flex; gap: 13px">{p.av(n,36)}<div style="flex: 1; min-width: 0"><div style="display: flex; align-items: baseline; gap: 8px"><span style="font-weight: 700">{"You" if n == "Fred" else n}</span><span style="font-size: 13px; {MUT}">{t}</span></div><p style="margin: 2px 0 0; max-width: 60ch; font-size: 15px; line-height: 1.5">{m}</p></div></li>' for n, t, m in said)
    mid = f"""<section aria-label="Chat with Merino" style="flex: 1; min-width: 0; display: flex; flex-direction: column"><ol style="flex: 1; list-style: none; margin: 0; padding: 22px 26px 16px; display: flex; flex-direction: column; justify-content: flex-end; gap: 19px">{msgs}</ol><div style="padding: 0 26px 22px">{field(p, "chat", "Message Merino", "send", "Send")}</div></section>"""
    return page("Later: the strip beside a chat", p, sidebar(p, "rooms") + main(top("Merino", "One to one") + beside(left + mid, work(p, "Merino", close=False))))

def WorkStates():
    """The strip by itself, 320 wide, for four agents."""
    p = Page()
    one = lambda n: f'<div style="border: 1px solid var(--line); border-radius: 10px; background: var(--panel); overflow: hidden">{work(p, n)}</div>'
    return wrap("The strip, 320 wide", "".join(one(n) for n in WORK), p, W, 760, "box-sizing: border-box; min-height: 100vh; padding: 26px; display: flex; justify-content: center; align-items: flex-start; gap: 18px")

# ------------------------------------------------ The history of an issue, with Undo
def past(p, state):
    """Newest first: who, when, what they did, before, after, whether it can be undone, more."""
    pr = lambda n: f'{p.pri(n.lower(), 15)}{n}'
    new = lambda t: f'<ins style="background: var(--soft); text-decoration: underline; text-decoration-color: var(--acc); text-decoration-thickness: 2px; text-underline-offset: 3px">{t}</ins>'
    text = "…Make it one step: the first agent gets the issue and the second is told who has it. " + new("The database decides who was first, so it also holds when the app closes halfway.")
    label = lambda t: f'{p.ic("tag", 15)}{t}'
    today = [("Fred", "2:50 PM", "You changed the priority", pr("High"), pr("Medium"), True, ""), ("Merino", "2:46 PM", "Merino changed the priority", pr("Urgent"), pr("High"), True, ""),
             ("Merino", "2:41 PM", "Merino changed the description", "", "1 sentence added", True, text), ("Merino", "2:38 PM", "Merino showed that this works", "", "A claim is saved even if the app closes mid-way", False, ""),
             ("Merino", "2:36 PM", "Merino added a label", "", label("Database"), "back" if state == "undone" else True, ""), ("Merino", "2:35 PM", "Merino claimed it", "", "", False, ""),
             ("Fred", "1:47 PM", "You changed the priority", pr("High"), pr("Urgent"), True, ""), ("Distaff", "1:05 PM", "Distaff let it go", "", f'{p.st("todo", 16)}To do', False, ""), ("Distaff", "12:48 PM", "Distaff claimed it", "", "", False, "")]
    if state == "undone": today = [("Fred", "Just now", "You took back Merino’s label", label("Database"), "No label", True, "")] + today
    return [("Today", today), ("Yesterday", [("Fred", "4:10 PM", "You filed it", "", "", False, "")])]
def History(small=False, state=""):
    p = Page()
    def change(a, b):
        if not b: return ""
        v = lambda t, more: f'<span style="display: inline-flex; align-items: center; gap: 6px; {more}">{t}</span>'
        return (v(a, MUT) + f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>' if a else "") + v(b, "font-weight: 600" if a else "")
    def line(who, when, what, a, b, can, more):
        last = f'<button style="{SEC}; height: 28px; padding: 0 10px; font-size: 13px">{p.ic("undo", 14)}Undo</button>' if can is True else f'<span style="font-size: 13px; {MUT}">Taken back</span>' if can else ""
        full = f'<p style="grid-column: 2 / -1; margin: 0; max-width: 74ch; padding: 10px 14px; border-radius: 8px; background: var(--well); line-height: 1.55">{more}</p>' if more else ""
        put = "grid-column: 2; grid-row: 2; " if small and b else ""
        cols = "26px minmax(0, 1fr) 64px 82px" if small else "26px minmax(0, 300px) minmax(0, 1fr) 70px 82px"
        return f'<li style="display: grid; grid-template-columns: {cols}; align-items: center; gap: {"2px 12px" if small and not more else "8px 12px"}; padding: {8 if small else 9}px 0; border-top: 1px solid var(--line)">{p.av(who, 26)}<span style="font-weight: 500">{what}</span><span style="{put}display: flex; flex-wrap: wrap; align-items: center; gap: 8px; {"font-size: 13px" if small else ""}">{change(a, b)}</span><span style="{"grid-column: 3; grid-row: 1; " if small else ""}font-size: 13px; text-align: right; {MUT}">{when}</span><span style="{"grid-column: 4; grid-row: 1; " if small else ""}display: flex; justify-content: flex-end">{last}</span>{full}</li>'
    days = "".join(f'<section><h2 style="margin: 0 0 7px; font-size: 15px; font-weight: 700">{d}</h2><ul style="list-style: none; margin: 0; padding: 0">{"".join(line(*x) for x in rows)}</ul></section>' for d, rows in past(p, state))
    step = f'<span style="{MUT}; display: flex">{p.ic("chevron",14)}</span>'
    crumb = f'<header style="flex: none; display: flex; align-items: center; gap: 8px; height: 56px; box-sizing: border-box; padding: 0 18px; border-bottom: 1px solid var(--line)"><a href="FlagsBoard.dc.html" style="{MUT}">Claims and status</a>{step}<a href="IssuePage.dc.html" style="{MUT}">NON-14</a>{step}<h1 style="margin: 0; font-size: 14px; font-weight: 600">History</h1><span style="margin-left: auto">{seg(p, "Everyone", "Everyone", "Agents", "You")}</span></header>'
    note = f'<p style="margin: 0; font-size: 13px; {MUT}">Claims, answers, checks and what was shown to work can’t be undone, because an agent went on from there.</p>'
    toast = f'<div role="status" style="position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); box-shadow: 0 12px 34px rgba(10, 14, 20, .22); white-space: nowrap">{p.st("done")}<span>The label “Database” is off again.</span><button style="{SEC}; height: 28px; padding: 0 10px; font-size: 13px">{p.ic("undo", 14)}Undo that</button></div>' if state == "undone" else ""
    body = f'<div style="flex: 1; min-height: 0; position: relative; overflow: hidden"><div style="max-width: 1010px; box-sizing: border-box; padding: {"18px 22px" if small else "24px 34px"}; display: flex; flex-direction: column; gap: 20px">{days}{note}</div>{toast}</div>'
    over = ""
    if state == "changed":
        over = veil(dialog("The priority has changed since then", 460, f'''<div style="padding: 22px 24px 24px"><h2 style="margin: 0; font-size: 20px; line-height: 1.25; font-weight: 700">The priority has changed since then</h2><p style="margin: 6px 0 16px; {MUT}">You set it to Medium at 2:50 PM, after Merino’s change.</p>
<div style="display: flex; flex-direction: column; gap: 9px">{answer(p.pri("medium",20),"Keep Medium","It stays as it is now.")}{answer(p.pri("urgent",20),"Put back Urgent","What it was before Merino changed it.")}</div></div>'''), 190)
    return page("The history of an issue", p, sidebar(p, "board", small) + main(crumb + body) + over, small)

# ------------------------------------------------ The trash, and emptying it
def thrown(p):
    """mark, what it is called, what it holds or where it was, when"""
    m = lambda ic: p.ic(ic, 18, "color: var(--mut)")
    return [(p.st("todo"), "NON-16, Try a second layout for the board", "Issue with 2 files and 14 comments", "Today at 1:12 PM"), (m("table"), "old-claim-test.csv", "File on NON-14, 3 versions", "Today at 11:02 AM"),
            (m("comment"), "“Never mind, I found it.”", "Comment on NON-21", "Yesterday"), (m("tag"), "Maybe later", "Label on 6 issues", "Tuesday"),
            (wave("--mut", 18), "Browser version", "Project with 4 issues", "December 19"), (m("brain"), "The build needs last year’s tools", "Learned by Weld, in the shared brain", "December 17")]
def trash_screen(p, small):
    rows = "".join(f'<li style="display: flex; align-items: center; gap: 13px; min-height: 58px; box-sizing: border-box; padding: 8px 18px; border-bottom: 1px solid var(--line)">{ic}<span style="flex: 1; min-width: 0; line-height: 1.4"><span style="font-weight: 600">{t}</span><br><span style="font-size: 13px; {MUT}">{holds}</span></span><span style="font-size: 13px; {MUT}">You, {when[0].lower() + when[1:] if when[:2] in ("To", "Ye") else when}</span><button style="{SEC}; height: 30px">{p.ic("undo",15)}Put back</button></li>' for ic, t, holds, when in thrown(p))
    bar = top("Trash", "Nothing here is gone. It stays until you empty it.", f'<button style="{SEC}">{p.ic("trash",16)}Empty the trash</button>')
    return sidebar(p, "trash", small) + main(bar + f'<ul style="flex: 1; list-style: none; margin: 0; padding: 0; overflow: hidden">{rows}</ul>')
def Trash(small=False):
    p = Page()
    return page("The trash", p, trash_screen(p, small), small)
def TrashEmpty(small=False):
    """Everything is listed, and nothing is ticked at first. `small`: nothing typed yet, so the button can't be pressed."""
    p = Page()
    keep = 1
    line = lambda i, ic, t, holds: f'<li style="display: flex; align-items: center; gap: 11px; min-height: {36 if small else 40}px; {"" if i != keep else MUT}">{tick(p, i != keep)}{ic}<span style="flex: 1; min-width: 0; font-weight: 500">{t}</span><span style="font-size: 13px; {MUT}">{"Stays in the trash" if i == keep else holds}</span></li>'
    items = "".join(line(i, ic, t, holds) for i, (ic, t, holds, _) in enumerate(thrown(p)))
    n = 5
    typed = f'<span style="{MUT}">{CARET}</span>' if small else f"remove{CARET}"
    go = f'<button aria-disabled="true" style="{BTN}; border: 0; background: var(--sel); {MUT}">Remove {n} things for good</button>' if small else f'<button style="{BTN}; border: 0; background: var(--stuck); color: var(--panel)">Remove {n} things for good</button>'
    d = dialog("Remove these for good?", 640, f'''<div style="padding: {"18px 22px 18px" if small else "22px 24px 22px"}"><h2 style="margin: 0; font-size: 20px; line-height: 1.25; font-weight: 700">Remove these for good?</h2><p style="margin: 5px 0 {8 if small else 12}px; display: flex; justify-content: space-between; {MUT}"><span>Tick what should go. Everything else stays in the trash.</span><button style="padding: 0; border: 0; background: none; font-weight: 600; color: var(--acc)">Tick all</button></p>
<ul style="list-style: none; margin: 0; padding: 4px 13px; border: 1px solid var(--line); border-radius: 9px">{items}</ul>
<p style="margin: {11 if small else 15}px 0 0; line-height: 1.5"><strong>This can’t be undone.</strong> The history still says who did what and when, but the words are gone. Backups made up to now still have them, the last one until December 2027.</p>
<div style="margin-top: {12 if small else 17}px; display: flex; align-items: center; gap: 10px"><label for="sure" style="white-space: nowrap">Type <strong>remove</strong> to go on</label><span id="sure" style="flex: 1; min-width: 0; height: 32px; box-sizing: border-box; padding: 5px 11px; border: 1px solid var(--{"line" if small else "acc"}); border-radius: 7px">{typed}</span><button style="{SEC}">Cancel</button>{go}</div></div>''')
    return page("Emptying the trash", p, trash_screen(p, small) + veil(d, 24 if small else 130), small)

# ------------------------------------------------ Moving a card that an agent has
def Held(small=False):
    p = Page()
    wide = 300 if small else 336
    ask = f"""<div role="alertdialog" aria-label="Merino has this" style="{POP}; position: absolute; z-index: 2; left: 0; top: calc(100% + 9px); width: {wide}px; padding: 15px 16px 16px"><div style="display: flex; align-items: center; gap: 12px">{p.av("Merino", 34)}<h3 style="margin: 0; font-size: 16px; line-height: 1.3; font-weight: 700">Merino has this<br><span style="font-size: 13px; font-weight: 400; {MUT}">For 12 min, heard from 20 sec ago</span></h3></div>
<p style="margin: 11px 0 14px; line-height: 1.5">In To do nobody works on it, so Merino’s claim ends. What Merino found out stays with the issue.</p><div style="display: flex; flex-wrap: wrap; gap: 8px"><button style="{PRIM}">Move it, end the claim</button><button style="{SEC}">Leave it</button></div></div>"""
    lifted = fcard(p, 14, small).replace("border: 1px solid var(--line)", "border: 1px solid var(--acc); box-shadow: 0 10px 26px rgba(10, 14, 20, .2)", 1)
    moved = f'<div style="position: relative">{lifted}{ask}</div>'
    gap = f'<div aria-label="NON-14 was here" style="flex: none; height: {118 if small else 120}px; border: 2px dashed var(--line); border-radius: 8px"></div>'
    c = lambda st, n, first, ns: col(p, st, n, first + [fcard(p, x, small) for x in ns])
    cut = lambda h: h.replace("min-width: 0;", "min-width: 0; overflow: hidden;", 1)
    cols = c("todo", 5, [moved], [17, 23] if small else [17, 23, 19, 35]) + cut(c("progress", 4, [gap], [15, 34, 21])) + cut(c("review", 3, [], [9, 12, 28])) + (strip(p, "merged", 2) if small else c("merged", 2, [], [6, 3])) + strip(p, "done", 8)
    pad = 10 if small else 18
    board = f'<div style="flex: 1; min-height: 0; display: flex; align-items: stretch; gap: {6 if small else 10}px; padding: 0 {pad}px {pad}px">{cols}</div>'
    return page("Moving a card that an agent has", p, sidebar(p, "board", small) + main(projhead(p, "issues", small) + viewbar(p, "board") + board), small)

# ------------------------------------------------ Search
def Search(small=False):
    p = Page()
    hit = lambda t: t.replace("[", '<span style="font-weight: 700; color: var(--ink); text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; text-decoration-color: var(--acc)">').replace("]", "</span>")
    m = lambda ic: p.ic(ic, 18, "color: var(--mut)")
    def row(lead, t, found, who, when, extra="", to=""):
        n = re.search(r"NON-(\d+)", t)
        to = link(to) or (issue_link(int(n[1])) if n else "")
        face = f'{p.av(who, 20)}{"" if small else who}' if who else ""
        return f'<li><a {to} style="display: flex; align-items: center; gap: 13px; min-height: {53 if small else 58}px; box-sizing: border-box; padding: {5 if small else 8}px 18px; border-bottom: 1px solid var(--line)"><span style="align-self: flex-start; display: flex; padding-top: 2px">{lead}</span><span style="flex: 1; min-width: 0; line-height: 1.4"><span style="font-weight: 600">{hit(t)}</span><br><span style="font-size: 13px; {MUT}">{hit(found)}</span></span>{extra}<span style="display: flex; align-items: center; {"justify-content: flex-end; " if small else ""}gap: 7px; width: {20 if small else 98}px; font-size: 13px">{face}</span><span style="width: 66px; text-align: right; font-size: 13px; {MUT}">{when}</span></a></li>'
    def group(t, rows): return f'<section><h2 style="margin: 0; display: flex; align-items: center; gap: 9px; height: {31 if small else 34}px; padding: 0 18px; background: var(--well); font-size: 14px; font-weight: 600">{t}<span style="font-weight: 400; {MUT}">{len(rows)}</span></h2><ul style="list-style: none; margin: 0; padding: 0">{"".join(rows)}</ul></section>'
    issues = [row(p.st("progress"), "NON-21, Bring issues over from Linear", "Description: …ask for the next page with the [marker] from the last reply…", "Weld", "2:22 PM", flag(p, "stuck")),
              row(p.st("todo"), "NON-35, Compare both sides and list anything missing", "Done means: every [marker] is followed to the last page", "", "Today"),
              row(p.st("done"), "NON-32, Save a full copy of Linear first", "How it was resolved: …kept the [marker] of each page, so that it can go on…", "Shetland", "1:20 PM")]
    comments = [row(m("comment"), "Weld on NON-21", "I was counting rows. Trying the [marker] now.", "Weld", "2:43 PM"), row(m("comment"), "Niddy on NON-21", "Are you asking for the next page with the [marker] from the last reply?", "Niddy", "2:42 PM")]
    files = [row(m("table"), "[marker]-test.csv", "File on NON-21, 2 versions", "Weld", "2:36 PM")]
    brain = [row(m("brain"), "Linear sends issues one page at a time. Use the [marker], not a row count.", "Learned by Niddy, used by Weld", "Niddy", "2:46 PM", to="BrainPage")]
    tab = lambda t, n, on=False: f'<button aria-pressed="{"true" if on else "false"}" style="height: 30px; padding: 0 11px; border: 0; border-radius: 7px; white-space: nowrap; {"background: var(--sel); font-weight: 600" if on else "background: none; font-weight: 500; " + MUT}">{t} <span style="font-weight: 400">{n}</span></button>'
    bar = f'<header style="flex: none; display: flex; align-items: center; gap: 12px; height: 56px; box-sizing: border-box; padding: 0 14px 0 18px; border-bottom: 1px solid var(--line); font-size: 17px">{p.ic("search", 19, "color: var(--mut)")}<h1 style="margin: 0; flex: 1; font-size: 17px; font-weight: 500">marker{CARET}</h1>{kbd("Esc")}</header>'
    tabs = f'<div style="display: flex; align-items: center; gap: 2px; padding: 10px 14px">{tab("Everything", 7, True)}{tab("Issues", 3)}{tab("Comments", 2)}{tab("Files", 1)}{tab("Shared brain", 1)}</div>'
    body = f'<div style="flex: 1; min-height: 0; overflow: hidden">{group("Issues", issues)}{group("Comments", comments)}{group("Files", files)}{group("Shared brain", brain)}</div>'
    return page("Search", p, sidebar(p, "search", small) + main(bar + tabs + body), small)

# ------------------------------------------------ The list of shortcuts
KEYLIST = [
 [("Anywhere", [("Do something, or find an issue", ["⌘", "K"]), ("New issue", ["C"]), ("Search everything", ["/"]), ("Undo the last change", ["⌘", "Z"]), ("Show this list", ["?"]), ("Close, or go back", ["Esc"])]),
  ("Go to: press G, then", [("Waiting on you", ["W"]), ("Inbox", ["I"]), ("My issues", ["M"]), ("All issues", ["A"]), ("Crew and accounts", ["C"])])],
 [("In a list and on the board", [("Up and down", ["↑", "↓", "K", "J"]), ("Open it", ["Enter"]), ("Select it", ["X"]), ("Select all", ["⌘", "A"]), ("Pick a card up, and put it down", ["Space"]), ("Move the card you picked up", ["←", "↑", "↓", "→"])]),
  ("On an issue, or on those you selected", [("Status", ["S"]), ("Priority", ["P"]), ("Label", ["L"]), ("Owner", ["A"]), ("Send, or create", ["⌘", "Enter"])])],
]
def Shortcuts(small=False):
    p = Page()
    line = lambda t, keys: f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 14px; min-height: {29 if small else 32}px"><dt>{t}</dt><dd style="margin: 0; display: flex">{kbd(*keys)}</dd></div>'
    group = lambda t, rows: f'<section><h3 style="margin: 0 0 5px; padding-bottom: 6px; border-bottom: 1px solid var(--line); font-size: 14px; font-weight: 700">{t}</h3><dl style="margin: 0">{"".join(line(*r) for r in rows)}</dl></section>'
    cols = "".join(f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: {16 if small else 22}px">{"".join(group(*g) for g in c)}</div>' for c in KEYLIST)
    close = f'<button aria-label="Close" style="width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close", 16)}</button>'
    d = dialog("Shortcuts", 760, f'<div style="padding: {"15px 24px 20px" if small else "20px 26px 26px"}"><div style="display: flex; align-items: center; margin-right: -8px"><h2 style="margin: 0; font-size: 20px; font-weight: 700">Shortcuts</h2><span style="flex: 1; padding-left: 13px; {MUT}">Single keys do nothing while you type.</span>{close}</div><div style="margin-top: {12 if small else 18}px; display: flex; gap: 36px">{cols}</div></div>')
    return page("Shortcuts", p, sidebar(p, "board", small) + main(projhead(p, "issues", small) + viewbar(p, "board") + boardbody(p, small)) + veil(d, 28 if small else 150), small)

# name: (title on the canvas, how it is drawn, small)
B = [
 [("Inbox", "Inbox, with what happened while you were away", Inbox, False), ("InboxDark", "Inbox, dark", dark("Inbox", "Inbox, dark"), False), ("InboxSmall", "Inbox, smallest window", lambda: Inbox(True), True), ("Notice", "A notice on the Mac", Notice, True)],
 [("MyIssues", "My issues", MyIssues, False), ("MyIssuesSmall", "My issues, smallest window", lambda: MyIssues(True), True)],
 [("CrewWork", "What an agent is working on, from the crew list", CrewWork, False), ("BoardWork", "What an agent is working on, from a portrait on the board", BoardWork, False), ("WorkStates", "The strip, 320 wide, for four agents", WorkStates, False),
  ("ChatWork", "Later, in stage 5: the strip beside a chat", ChatWork, False), ("CrewWorkDark", "What an agent is working on, dark", dark("CrewWork", "What an agent is working on, dark"), False), ("CrewWorkSmall", "What an agent is working on, smallest window", lambda: CrewWork(True), True)],
 [("History", "The history of an issue, with Undo", History, False), ("HistoryChanged", "Undo, when it has changed since", lambda: History(state="changed"), False), ("HistorySmall", "The history after an undo, smallest window", lambda: History(True, "undone"), True)],
 [("Trash", "The trash", Trash, False), ("TrashEmpty", "Emptying the trash", TrashEmpty, False), ("TrashEmptyDark", "Emptying the trash, dark", dark("TrashEmpty", "Emptying the trash, dark"), False), ("TrashEmptySmall", "Emptying the trash, nothing typed yet, smallest window", lambda: TrashEmpty(True), True)],
 [("Held", "Moving a card that an agent has", Held, False), ("HeldSmall", "Moving a card that an agent has, smallest window", lambda: Held(True), True)],
 [("Search", "Search", Search, False), ("SearchSmall", "Search, smallest window", lambda: Search(True), True)],
 [("Shortcuts", "The list of shortcuts", Shortcuts, False), ("ShortcutsSmall", "The list of shortcuts, smallest window", lambda: Shortcuts(True), True)],
]
