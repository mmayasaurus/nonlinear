"""The board screen (Main)."""
from kit import *

ISS = {
 17: ("todo", "high", "Claims expire when an agent goes quiet"),
 23: ("todo", "medium", "Show pull request checks on the card"),
 19: ("todo", "medium", "Look for duplicates before filing a new issue"),
 14: ("progress", "urgent", "Two agents can’t claim the same issue"),
 15: ("progress", "high", "Waiting on you inbox"),
 21: ("progress", "high", "Bring issues over from Linear"),
 33: ("progress", "medium", "Bring over closed and archived issues"),
 34: ("progress", "medium", "Match Linear’s labels and people to ours"),
 35: ("todo", "high", "Compare both sides and list anything missing"),
 36: ("todo", "medium", "Review the whole import"),
 12: ("review", "medium", "Drag a card between columns"),
 28: ("review", "medium", "Work without the internet, catch up later"),
 18: ("todo", "high", "Answer a question from the lock screen"),
 26: ("todo", "medium", "A calendar that shows due dates and night shifts"),
 20: ("merged", "medium", "Say why a claim ended"),
 22: ("done", "low", "Draw a mark for each priority"),
 24: ("done", "medium", "Keep a draft when the window closes"),
 29: ("done", "high", "End a claim with a handoff"),
 30: ("done", "medium", "Keep a claim while files change"),
 32: ("done", "high", "Save a full copy of Linear first"),
 37: ("todo", "medium", "Drag a card between columns with the keyboard"),
 9: ("review", "low", "Draw the pencil icon set"),
 6: ("merged", "high", "Undo anything an agent did"),
 3: ("merged", "urgent", "Copy the database off the Mac every night"),
}

def link(drawing):
    """The address of a drawing. Without one it stays an <a> that leads nowhere, and looks the same."""
    return f'href="{drawing}.dc.html"' if drawing else ""
def issue_link(n):
    """To the drawing of this issue. Most have none."""
    return link({14: "IssuePage", 21: "IssueStuck", 6: "IssueCheck", 17: "IssueFree"}.get(n))
def file_link(name):
    """To the drawing of this file. Many have none."""
    return link({"claim-test.csv": "FileText", "app-closes-mid-claim.mov": "FileFilm", "who-has-it.png": "FilePicture", "How claims work.pdf": "FilePdf", "claims-report.html": "FileHtml", "old-board.zip": "FileOther",
                 "import-log.txt": "FileLong", "stops-after-page-1.mov": "FilmOdd", "whole-morning.mov": "FilmBig", "idea-for-the-inbox.m4a": "FileSound"}.get(name))

def chip(p, ic, text, color="--mut", weight=500):
    return f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: 13px; font-weight: {weight}; color: var({color})">{p.ic(ic,15)}{text}</span>'

def who(p, name, state, color="--mut", weight=400):
    return f'<span style="display: flex; align-items: center; gap: 7px; font-size: 13px; min-width: 0">{p.av(name,22)}<span style="font-weight: 600">{name}</span><span style="color: var({color}); font-weight: {weight}; white-space: nowrap">{state}</span></span>'

def card(p, n, rows, hot=False):
    st, pr, title = ISS[n]
    body = "".join(rows)
    ring = "border: 1px solid var(--acc)" if hot else "border: 1px solid var(--line)"
    return f"""<a {issue_link(n)} style="--ko: var(--card); display: flex; flex-direction: column; gap: 9px; padding: 11px 12px 12px; {ring}; border-radius: 8px; background: var(--card)">
<span style="display: flex; align-items: center; justify-content: space-between; font-size: 13px; color: var(--mut)">NON-{n}{p.pri(pr)}</span>
<span style="font-size: 15px; font-weight: 600; line-height: 1.3; text-wrap: pretty">{title}</span>{body}</a>"""

def col(p, st, n, cards):
    return f"""<section style="flex: 1 1 250px; min-width: 0; display: flex; flex-direction: column; gap: 8px; padding: 8px; border-radius: 9px; background: var(--well)">
<h2 style="--ko: var(--well); margin: 0; padding: 4px 4px 4px; display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600">{p.st(st)}{STAT[st][0]}<span style="color: var(--mut); font-weight: 400">{n}</span></h2>{"".join(cards)}</section>"""

def build(theme="Fleece", icons="Pencil"):
    p = Page()
    start = f'<span style="display: inline-flex; align-self: flex-start; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 6px; background: var(--soft); --ko: var(--soft); color: var(--acc); font-size: 13px; font-weight: 600">{p.ic("start",14)}Start with a brief</span>'
    cols = [
      col(p, "todo", 5, [card(p,17,[start], hot=True), card(p,23,[chip(p,"pr","GitHub")]), card(p,19,[chip(p,"blocked","Waits for NON-21")]), card(p,35,[chip(p,"blocked","Waits for 3 issues")]), card(p,36,[chip(p,"blocked","Waits for NON-35")])]),
      col(p, "progress", 5, [
        card(p,14,[who(p,"Merino","working, 12 min")]),
        card(p,15,[who(p,"Jacob","waiting on you","--ask",600)]),
        card(p,21,[who(p,"Weld","stuck, failed 3 times","--stuck",600)]),
        card(p,33,[who(p,"Bobbin","working, 6 min")]),
        card(p,34,[who(p,"Niddy","working, 14 min")])]),
      col(p, "review", 2, [
        card(p,12,[who(p,"Shetland","reviewed by Madder"), chip(p,"check","Clean, ready to merge","--done",600)]),
        card(p,9,[who(p,"Romney","working, 4 min"), chip(p,"comment","2 comments to answer","--prog",600)])]),
      col(p, "merged", 2, [
        card(p,6,[chip(p,"proof","Show an undo on a real board","--merg",600)]),
        card(p,3,[chip(p,"proof","Show a restored copy","--merg",600)])]),
    ]
    done = f"""<section aria-label="Done, 8 issues" style="flex: 0 0 44px; display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 12px 0; border-radius: 9px; background: var(--well); --ko: var(--well)">{p.st("done")}<h2 style="margin: 0; writing-mode: vertical-rl; font-size: 14px; font-weight: 600">Done <span style="color: var(--mut); font-weight: 400">8</span></h2></section>"""
    inner = projhead(p,"issues") + viewbar(p,"board") + f'<div style="flex: 1; display: flex; flex-wrap: wrap; align-items: stretch; gap: 10px; padding: 0 18px 18px">{"".join(cols)}{done}</div>'
    body = sidebar(p,"board") + main(inner)
    return wrap("Board", body, p, 1440, 900, APP, theme, icons)
