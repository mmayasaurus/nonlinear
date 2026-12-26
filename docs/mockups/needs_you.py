"""Group B of stage 1b, what needs you: Inbox and a notice on the Mac, My issues."""
from kit import *
from board import ISS, chip
from daily import GROUPS, SAYS, dark, igroup, irow, page
from screens import H2, MUT, W, top

HIDDEN = 'style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)"'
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
    return flagmark(p, kind, size)
def news(p, kind, what, n, when, new=True, on=False):
    title = OTHER.get(n) or ISS[n][2]
    dot = '<span role="img" aria-label="New" style="flex: none; width: 8px; height: 8px; border-radius: 4px; background: var(--acc)"></span>' if new else ""
    return f"""<a href="Inbox.dc.html" {'aria-current="true"' if on else ""} style="display: flex; gap: 11px; padding: 6px 12px; border-radius: 9px; {"background: var(--sel); --ko: var(--sel)" if on else ""}"><span style="display: flex; padding-top: 1px">{newsmark(p, kind)}</span><span style="flex: 1; min-width: 0; line-height: 1.4"><span style="display: flex; justify-content: space-between; gap: 10px"><span style="font-weight: {600 if new else 500}">{what}</span><span style="flex: none; font-size: 13px; {MUT}">{when}</span></span><span style="display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 13px; {MUT}"><span>NON-{n}, {title}</span>{dot}</span></span></a>"""

def Inbox(small=False):
    p = Page()
    head = lambda t, when: f'<h2 style="margin: 0; padding: 0 12px 2px; display: flex; justify-content: space-between; align-items: baseline; font-size: 15px; font-weight: 700">{t}<span style="font-size: 13px; font-weight: 400; {MUT}">{when}</span></h2>'
    part = lambda t, rows: f'<h3 style="margin: 0; padding: 8px 12px 3px; font-size: 13px; font-weight: 500; {MUT}">{t} <span style="font-weight: 400">{len(rows)}</span></h3>' + "".join(news(p, *a, on=a[2] == 21) for a in rows)
    left = f"""<section aria-label="What happened" style="flex: 0 0 {312 if small else 404}px; box-sizing: border-box; padding: 14px 10px 0; border-right: 1px solid var(--line); overflow: hidden; display: flex; flex-direction: column; gap: 15px">
<div>{head("While you were away", "Since 11:20 AM")}{part("May need a look", LOOK)}{part("Went well", WELL)}</div>
<div>{head("Before that", "")}{"".join(news(p, *a, new=False) for a in BEFORE)}</div></section>"""
    pad = "24px 26px" if small else "34px 44px"
    right = f"""<article style="flex: 1; min-width: 0; box-sizing: border-box; padding: {pad}; display: flex; flex-direction: column; gap: 20px">
<div style="display: flex; align-items: center; gap: 14px">{p.av("Weld", 44 if small else 52)}<div style="min-width: 0"><h2 style="margin: 0; font-size: {20 if small else 25}px; line-height: 1.22; font-weight: 700">Weld is stuck</h2><a href="Issue.dc.html" style="{MUT}; text-decoration: underline">NON-21, Bring issues over from Linear</a></div></div>
<div style="max-width: 62ch"><p style="margin: 0; font-size: 15px; line-height: 1.55">“The import stops after the first page every time. I tried smaller batches and a slower pace. It stops at the same spot.”</p><p style="margin: 7px 0 0; font-size: 13px; {MUT}">Weld, at 2:22 PM</p></div>
<div style="display: flex; flex-wrap: wrap; gap: 8px 18px">{flag(p, "overdue", "Overdue by 2 days")}{flag(p, "yours")}</div>
<div style="max-width: 640px">{field(p, "help", "Write to Weld", "send", "Send")}<p style="margin: 8px 0 0; font-size: 13px; {MUT}">Weld reads it at its next step. It is kept on the issue as a comment.</p></div>
<div style="display: flex; flex-wrap: wrap; gap: 8px"><button style="{SEC}">{p.ic("mine",16)}Open NON-21</button><button style="{SEC}">{p.ic("crew",16)}Give it to somebody else</button></div></article>"""
    bar = top("Inbox", "What happened. Nothing here waits for an answer.", f'<button style="{SEC}">{p.ic("check",16)}Mark all as read</button>')
    return page("Inbox", p, sidebar(p, "inbox", small) + main(bar + f'<div style="flex: 1; min-height: 0; display: flex">{left}{right}</div>'), small)

# ------------------------------------------------ A notice on the Mac
def Notice():
    """The Mac while another app is in front: the notice, the menu bar and the Dock."""
    p = Page()
    line = lambda w, h=9: f'<span style="display: block; width: {w}; height: {h}px; border-radius: 5px; background: var(--line)"></span>'
    face = lambda s: f'<span style="flex: none; width: {s}px; height: {s}px; display: grid; place-items: center; border-radius: {round(s * .24)}px; background: var(--acc)"><svg width="{round(s * .74)}" height="{round(s * .74)}" viewBox="0 0 24 24" aria-hidden="true" style="color: var(--onacc)"><path d="M2.5 15.5c2.7-9.3 5.9-10.3 7.9-4.6 1.9 5.7 4.9 7.3 7.2 1.3.7-1.9 1.9-3.6 3.9-4.7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"></path></svg></span>'
    menubar = f'<div style="position: absolute; inset: 0 0 auto; height: 28px; box-sizing: border-box; padding: 0 14px; display: flex; align-items: center; gap: 18px; background: var(--panel); font-size: 13px"><strong>Another app</strong><span style="{MUT}">File</span><span style="{MUT}">Edit</span><span style="{MUT}">View</span><span style="margin-left: auto; display: flex; align-items: center; gap: 5px; font-weight: 600">{MARK.replace("width=\"24\" height=\"24\"", "width=\"18\" height=\"18\"").replace("--acc", "--ink")}4</span><span>2:22 PM</span></div>'
    dots = "".join('<span style="width: 11px; height: 11px; border-radius: 6px; background: var(--line)"></span>' for _ in range(3))
    app = f'<div aria-hidden="true" style="position: absolute; left: 56px; top: 66px; width: 640px; height: 440px; box-sizing: border-box; padding: 14px 16px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); display: flex; flex-direction: column; gap: 15px"><span style="display: flex; gap: 7px; margin-bottom: 14px">{dots}</span>{line("46%",16)}{line("88%")}{line("82%")}{line("90%")}{line("38%")}<span></span>{line("84%")}{line("91%")}{line("60%")}</div>'
    note = f'<div role="alert" style="position: absolute; right: 16px; top: 44px; width: 356px; box-sizing: border-box; padding: 13px 14px; border: 1px solid var(--line); border-radius: 18px; background: var(--card); box-shadow: 0 14px 40px rgba(10, 14, 20, .26); display: flex; align-items: center; gap: 12px">{face(40)}<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="display: flex; justify-content: space-between; gap: 10px"><strong>Weld is stuck</strong><span style="font-size: 13px; {MUT}">now</span></span><span>NON-21, Bring issues over from Linear</span></span></div>'
    blank = "".join('<span style="width: 46px; height: 46px; border-radius: 11px; background: var(--line)"></span>' for _ in range(3))
    dock = f'<div aria-label="Dock" style="position: absolute; left: 50%; bottom: 12px; transform: translateX(-50%); padding: 8px; border: 1px solid var(--line); border-radius: 18px; background: var(--panel); display: flex; gap: 9px">{blank}<span style="position: relative">{face(46)}<span style="position: absolute; top: -7px; right: -7px; min-width: 22px; box-sizing: border-box; padding: 0 6px; border-radius: 11px; background: var(--stuck); color: var(--panel); font-size: 13px; line-height: 22px; font-weight: 700; text-align: center">4</span></span>{blank}</div>'
    return wrap("A notice on the Mac", menubar + app + note + dock, p, 960, 640, WINDOW + "; background: var(--sel)")

# ------------------------------------------------ My issues
MINE = [("person", "You own", [(18, "Phone app"), (26, "Look and feel")]), ("flag", "Flagged by you", [(21, "Claims and status"), (17, "Claims and status")]),
        ("write", "Filed by you", [(37, "Claims and status"), (23, "GitHub"), (12, "Claims and status"), (9, "Look and feel")]), ("done", "Done in the last 2 weeks", [(30, "Claims and status"), (32, "Claims and status")])]
def MyIssues(small=False):
    p = Page()
    out = []
    for ic, name, rows in MINE:
        lead = p.st("done") if ic == "done" else p.ic(ic, 17)
        out.append(f'<section><h2 style="--ko: var(--well); margin: 0; display: flex; align-items: center; gap: 9px; height: 36px; padding: 0 18px; background: var(--well); font-size: 14px; font-weight: 600">{lead}{name}<span style="font-weight: 400; {MUT}">{len(rows)}</span></h2>{"".join(irow(p, n, ISS[n][0], "Yesterday" if n in (9, 26) else "Today", small, proj=pr) for n, pr in rows)}</section>')
    new = f'<button style="{PRIM}">{p.ic("plus",16)}New issue</button>'
    body = f'<div style="flex: 1; min-height: 0; overflow: hidden">{"".join(out)}</div>'
    return page("My issues", p, sidebar(p, "my", small) + main(top("My issues", "What you own, flagged or filed", new) + viewbar(p, "list") + body), small)

# name: (title on the canvas, how it is drawn, small)
B = [
 [("Inbox", "Inbox, with what happened while you were away", Inbox, False), ("InboxDark", "Inbox, dark", dark("Inbox", "Inbox, dark"), False), ("InboxSmall", "Inbox, smallest window", lambda: Inbox(True), True), ("Notice", "A notice on the Mac", Notice, True)],
 [("MyIssues", "My issues", MyIssues, False), ("MyIssuesSmall", "My issues, smallest window", lambda: MyIssues(True), True)],
]
