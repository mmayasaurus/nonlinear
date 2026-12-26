"""Group E of stage 1b, the small ones: what a review found missing in screens that are drawn already.
Nonlinear doesn't answer, searching inside a view, drafts, making a project or a team, a project that somebody works in,
the shared brain, moving an issue to another team, the link for the command `non`, a paid key in the crew list,
backups on the same disk, and two states of Usage and stats."""
from kit import *
from accounts import LINK, MONO, because, crewpage, footer, line as place, says, title
from board import ISS
from daily import CARET, DOWN, GREY, PICKED, answer, boardbody, boardmain, dark, irow, igroup, listbody, newdialog, page, pick, plain, severalbar
from issue import issue14
from needs_you import crewlist
from rest import bar, column, prefhead, ONBAR
from screens import H2, MUT, W, top
from setup import STEPS, TEAMS, box, start, teammenu
from teams import COLORS, choose, options, projectpage, form, write
import setup, usage

# ------------------------------------------------ Nonlinear doesn't answer
def NoAnswer():
    """Everything that was on the screen stays there."""
    p = Page()
    return page("Nonlinear doesn’t answer for a moment", p, under(p, boardmain(p)))

def grey(html, *which):
    """What would change something can't be pressed. What it says can still be read."""
    def one(m): return f"<button {GREY}{m[1]}\">{m[2]}</button>" if re.sub("<[^>]+>", "", m[2]).strip() in which else m[0]
    return re.sub(r'<button\s+(?:aria-expanded="true" )?style="([^"]*)">((?:(?!</?button).)*)</button>', one, html, flags=re.S)
def gonebar(p): return bar(p, "--prog", "away", "Nonlinear doesn’t answer", "You see everything as it was at 2:44 PM, but nothing can be changed. It tries again by itself.", f'<button style="{ONBAR}">Try now</button>')
def under(p, inner): return f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column">{gonebar(p)}<div style="flex: 1; min-height: 0; display: flex; overflow: hidden">{inner}</div></div>'
def NoAnswerIssue():
    """What changes something is grey. Pointed at, it says why."""
    p = Page()
    tip = '<span role="tooltip" style="position: absolute; z-index: 2; left: 0; top: 37px; padding: 5px 10px 6px; border-radius: 7px; background: var(--ink); color: var(--card); font-size: 13px; line-height: 1.35; white-space: nowrap">Not while Nonlinear doesn’t answer</span>'
    html = grey(issue14(p, ending=tip), "Add a line", "Add a sub-issue", "Add another", "Attach", "End claim", "Give it to…", "Send")
    assert html.count(GREY) == 8, f"{html.count(GREY)} buttons are grey, and 8 should be. Look at issue14 in issue.py."
    return page("One issue, while Nonlinear doesn’t answer", p, under(p, html))
def NoAnswerNew():
    """A new issue can still be begun."""
    p = Page()
    return page("New issue, while Nonlinear doesn’t answer", p, under(p, boardmain(p)) + newdialog(p, False, False, gone=True))

# ------------------------------------------------ Searching inside a view
def finding(p, bar_, typed):
    """The bar over a list, with its search open."""
    field = f'<div style="--ko: var(--card); display: flex; align-items: center; gap: 8px; width: 230px; height: 30px; box-sizing: border-box; padding: 0 4px 0 10px; border: 1px solid var(--acc); border-radius: 7px; background: var(--card)">{p.ic("search", 16, "color: var(--mut)")}<span role="searchbox" aria-label="Search in this view" style="flex: 1">{typed}{CARET}</span><button aria-label="Close the search" style="width: 24px; height: 24px; display: grid; place-items: center; border: 0; border-radius: 6px; background: none; {MUT}">{p.ic("close", 14)}</button></div>'
    mark = '<div style="margin-left: auto; display: flex; gap: 2px">'
    assert mark in bar_, "The bar over a view has no right side any more to put the search in. Look at viewbar in kit.py."
    return bar_.replace(mark, f'<div style="margin-left: auto; display: flex; align-items: center; gap: 6px">{field}', 1)
def ViewSearch(small=False):
    p = Page()
    hit = lambda t: t.replace("Linear", '<span style="font-weight: 700; text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; text-decoration-color: var(--acc)">Linear</span>')
    found = hit(listbody(p, small, only=(21, 34)))
    note = f'<p role="status" style="margin: 0; padding: 0 18px 10px; font-size: 13px; {MUT}">2 of 14 issues have “linear” in them. <a href="Search.dc.html" style="{LINK}">Search everything</a></p>'
    return page("Searching inside a view", p, sidebar(p, "board", small) + main(projhead(p, "issues", small) + finding(p, viewbar(p, "list"), "linear") + note + found), small)

# ------------------------------------------------ All issues, with its menu
def AllMenu():
    """The way to the trash and to the history of everything."""
    p = Page()
    menu = f'<span role="menu" aria-label="All issues" style="{POP}; display: block; position: absolute; z-index: 2; right: 0; top: 38px; width: 190px">{menuline(p.ic("away", 17), "History")}{menuline(p.ic("trash", 17), "Trash", on=True)}</span>'
    more = f'<span style="position: relative"><button aria-label="More" aria-expanded="true" style="width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 7px; background: var(--sel); --ko: var(--sel)">{p.ic("more")}</button>{menu}</span>'
    return page("All issues, with its menu", p, sidebar(p, "list") + main(top("All issues", "", f'<button style="{PRIM}">{p.ic("plus", 16)}New issue</button>{more}') + viewbar(p, "list") + listbody(p)))

# ------------------------------------------------ Drafts
def Drafts():
    """What was written and not yet filed. It opens from New issue."""
    p = Page()
    def one(t, note, on=False):
        look = "background: var(--sel); --ko: var(--sel)" if on else ""
        return f'<li style="display: flex; align-items: center; gap: 8px; padding: 6px 6px 7px 10px; border-radius: 7px; {look}"><button style="flex: 1; min-width: 0; padding: 0; border: 0; background: none; text-align: left; line-height: 1.4"><span style="font-weight: 600">{t}</span><br><span style="font-size: 13px; {MUT}">{note}</span></button><button aria-label="Throw this draft away" style="flex: none; width: 28px; height: 28px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("trash", 16)}</button></li>'
    menu = f'<div role="dialog" aria-label="Drafts" style="{POP}; position: absolute; z-index: 2; right: 0; top: 34px; width: 372px; font-size: 14px; line-height: 1.4; color: var(--ink)"><h3 style="margin: 0; padding: 4px 10px 6px; font-size: 13px; font-weight: 500; {MUT}">Kept for later</h3><ul style="list-style: none; margin: 0; padding: 0">{one("Drag a card between columns with the keyboard", "This one, saved just now", True)}{one("Show the night shift on the calendar", "Yesterday, in Look and feel")}{one("No title yet", "Tuesday: “The board could remember which columns…”")}{one("Your text for NON-14", "4 min ago, when Merino’s was kept")}</ul></div>'
    d = newdialog(p, False, False)
    old = f'<span style="margin-left: auto; padding-right: 4px; font-size: 13px; {MUT}">Draft saved</span>'
    assert old in d, "New issue doesn’t say “Draft saved” any more, so there is no place for the drafts. Look at newdialog in daily.py."
    d = d.replace(old, f'<span style="position: relative; margin-left: auto"><button aria-expanded="true" style="--ko: var(--sel); display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 9px; border: 0; border-radius: 7px; background: var(--sel); font-size: 13px; font-weight: 600">4 drafts<span style="display: flex; transform: rotate(90deg); {MUT}">{p.ic("chevron", 13)}</span></button>{menu}</span>', 1)
    return page("Drafts", p, boardmain(p) + d)

# ------------------------------------------------ Making a project, making a team
def labelled(t, inner, hint=""):
    h = f'<p style="margin: 6px 0 0; font-size: 13px; line-height: 1.4; {MUT}">{hint}</p>' if hint else ""
    return f'<div><span style="display: block; margin-bottom: 6px; font-weight: 600">{t}</span>{inner}{h}</div>'
def plus_at_projects(p, side):
    """The button beside the word Projects in the sidebar."""
    mark = ">Projects</p>"
    assert mark in side, "The sidebar has no heading “Projects” any more. Look at sidebar in kit.py."
    return side.replace(mark, f'><span style="display: flex; align-items: center; justify-content: space-between">Projects<button aria-label="Make a project" aria-expanded="true" style="--ko: var(--sel); width: 24px; height: 22px; margin: -3px -4px -3px 0; display: grid; place-items: center; border: 0; border-radius: 6px; background: var(--sel); color: var(--ink)">{p.ic("plus", 15)}</button></span></p>', 1)
def ProjectNew():
    p = Page()
    marks = "".join(f'<button aria-label="{name}" title="{name}" aria-pressed="{"true" if name == "Moss" else "false"}" style="width: 34px; height: 34px; display: grid; place-items: center; border: 2px solid {"var(--acc)" if name == "Moss" else "transparent"}; border-radius: 9px; background: none">{wave(c, 22)}</button>' for c, name in COLORS)
    lead = f'<button style="display: inline-flex; align-items: center; gap: 9px; height: 36px; padding: 0 12px 0 8px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); font-weight: 600">{p.av("Shetland", 22)}Shetland{DOWN(p, 14)}</button>'
    body = f'<div style="padding: 16px 20px 20px; display: flex; flex-direction: column; gap: 18px">{box("pname", "Name", "Night shift", typing=True)}{box("goal", "What it is for", "Agents work through the night, and in the morning I see what they did.", "Every agent reads this before it starts.")}<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px">{labelled("Mark", f"<div style=\"display: flex; align-items: center; gap: 2px; margin-left: -6px\">{marks}</div>")}{labelled("Who leads it", lead, "You can leave this empty.")}</div></div>'
    d = dialog("Make a project", 560, title("Make a project") + body + footer("Everything else is in its settings.", "Cancel", f'<button style="{PRIM}">Make it</button>'))
    return page("Making a project", p, plus_at_projects(p, boardmain(p)) + veil(d, 170))
def TeamNew():
    p = Page()
    body = f'<div style="padding: 16px 20px 20px; display: flex; flex-direction: column; gap: 18px">{box("tname", "What is it called?", "Garden", wide="300px")}{box("pre", "What do its issues begin with?", "GAR", "The first one will be called GAR-1. It takes 1 to 7 letters or digits, and starts with a letter. It can’t be changed later.", wide="300px", typing=True)}</div>'
    d = dialog("Add a team", 520, title("Add a team", "A team has its own projects, statuses and labels.") + body + footer("", "Cancel", f'<button style="{PRIM}">Add Garden</button>'))
    return page("Adding a team", p, sidebar(p, "board") + main(projhead(p, "issues") + viewbar(p, "board") + boardbody(p)) + veil(d, 190))
def ProjectHeld():
    """It can't go to the trash while somebody works in it."""
    p = Page()
    who = [("Merino", 14), ("Jacob", 15), ("Weld", 21), ("Niddy", 34), ("Shetland", 12), ("Madder", 28), ("Bobbin", 3)]
    rows = "".join(f'<li style="display: flex; align-items: center; gap: 10px; min-height: 36px{"; border-top: 1px solid var(--line)" if i else ""}">{p.av(a, 24)}<span style="flex: none; width: 74px; font-weight: 600">{a}</span><a href="IssuePage.dc.html" style="flex: 1; min-width: 0"><span style="font-size: 13px; {MUT}">NON-{n}</span> {ISS[n][2]}</a></li>' for i, (a, n) in enumerate(who))
    d = dialog("Claims and status can’t go to the trash now", 560, title("Claims and status can’t go to the trash now", "Seven agents are working in it. Wait until they are done, or end their claims first.") + f'<div style="padding: 14px 20px 18px"><ul style="list-style: none; margin: 0; padding: 0 13px; border: 1px solid var(--line); border-radius: 9px">{rows}</ul></div>' + footer("Nothing was changed.", "", f'<button style="{PRIM}">All right</button>'))
    return page("A project that somebody works in", p, boardmain(p) + veil(d, 170))

# ------------------------------------------------ The shared brain
def brain(p, small=False, opened=False):
    """`opened`: the menu of a decision."""
    dots = lambda on=False: f'<button aria-label="More" {"aria-expanded=\"true\"" if on else ""} style="flex: none; width: 26px; height: 24px; display: grid; place-items: center; border: 0; border-radius: 6px; background: {"var(--sel); --ko: var(--sel)" if on else "none"}; {MUT}">{p.ic("more", 17)}</button>'
    def state(t, c="--mut", ic="check"): return f'<span style="display: flex; align-items: center; gap: 5px; margin-top: 3px; font-size: 13px; color: var({c}){"; font-weight: 600" if c != "--mut" else ""}">{p.ic(ic, 15)}{t}</span>'
    checked = lambda t: state(f"Checked by you, {t}")
    again = lambda t, late=False: state(f"Due for a new check {t}" if late else f"Check again by {t}", "--prog" if late else "--mut", "calendar")
    m = lambda ic: p.ic(ic, 17)
    menu = f'<div role="menu" aria-label="A decision" style="{POP}; position: absolute; z-index: 2; right: 0; top: 36px; width: 252px">{menuline(m("write"), "Change its words")}{menuline(m("check"), "I checked it: still right")}{menuline(m("calendar"), "Check it again by…", on=True)}{menuline(m("waiting"), "Show the question")}<div style="margin: 6px 3px; border-top: 1px solid var(--line)"></div>{menuline(m("trash"), "Put it in the trash")}</div>'
    def item(t, by, more="", face="", on=False):
        lead = p.av(face, 28) if face else ""
        by = re.sub(r"(?<=\d) (?=min|hr|ago)|(?<=min) (?=ago)|(?<=hr) (?=ago)|(?<=December) ", "&nbsp;", by)
        return f'<li style="position: relative; display: flex; gap: 11px; padding: 11px 0; border-top: 1px solid var(--line)">{lead}<div style="flex: 1; min-width: 0; line-height: 1.42"><span style="{"font-weight: 600" if not face else ""}">{t}</span><br><span style="font-size: 13px; {MUT}">{by}</span>{more}</div>{dots(on)}{menu if on else ""}</li>'
    asked = '<a href="WaitingAsk.dc.html" style="text-decoration: underline">asked by Merino</a>'
    rules = "".join(item(*r) for r in [("Claim before you code. If somebody has it, take something else.", "You, December 14. Used by Merino, 12 min ago"), ("Merged isn’t done. Show that it works, or say what you couldn’t try.", "You, December 14. Used by Bobbin, just now")])
    decisions = [("A claim ends after 30 quiet minutes", "You, today. Used by Shetland, 40 min ago"), ("Undo covers one agent at a time, never everyone", f"You, yesterday, {asked}. Not used yet", "", "", opened), ("Nonlinear stays on the Mac and the phone for now", "You, Monday. Used by Distaff, 1 hr ago", again("January 15"))]
    learned = [("Linear sends issues one page at a time. Use the marker, not a row count.", "Niddy, from NON-21. Used by Weld, 4 min ago", checked("today"), "Niddy"), ("Let the database refuse the second claim. Checking twice still fails.", "Distaff, from NON-14. Used by Merino, 12 min ago", "", "Distaff"),
               ("GitHub answers 5,000 requests an hour, and then none until the next hour.", "Weld, from NON-23. Used by Bobbin, December 9", again("since yesterday", True), "Weld")]
    col_ = lambda t, sub, inner, right="": f'<section style="min-width: 0"><div style="display: flex; align-items: center; min-height: 28px">{H2(t, "font-size: 17px")}<span style="flex: 1"></span>{right}</div><p style="margin: 2px 0 8px; {MUT}">{sub}</p>{inner}</section>'
    ul = lambda rows: f'<ul style="list-style: none; margin: 0; padding: 0">{rows}</ul>'
    add = lambda t: f'<button style="display: inline-flex; align-items: center; gap: 6px; height: 28px; margin-right: -6px; padding: 0 7px; border: 0; border-radius: 7px; background: none; font-size: 13px; font-weight: 500; {MUT}">{p.ic("plus", 15)}{t}</button>'
    text = f'<div style="padding: 13px 16px 14px; border-radius: 10px; background: var(--well); font-size: 15px; line-height: 1.55">No two agents ever do the same work, and Fred can always see who has what. Write in plain English. If you need a technical word, explain it.</div><p style="margin: 7px 0 14px; font-size: 13px; {MUT}">Press the text to change it. The next brief has the new words.</p>'
    one = col_("How to work here", "Every agent reads this before it starts.", text + f'<div style="display: flex; align-items: center; margin-bottom: 4px">{H2("Rules")}<span style="flex: 1"></span>{add("Add a rule")}</div>' + ul(rules))
    two = col_("Decisions", "Settled, so that nobody asks again.", ul("".join(item(*d) for d in decisions)), add("Add one"))
    three = col_("What agents have learned", "Written by one, used by all.", ul("".join(item(*l) for l in learned)))
    grid = "grid-template-columns: 1fr 1fr; gap: 20px 30px; padding: 16px 22px" if small else "grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 38px; padding: 26px 30px"
    return sidebar(p, "brain", small) + main(projhead(p, "brain", small) + f'<div style="flex: 1; min-height: 0; overflow: hidden; display: grid; {grid}; align-content: start">{one}{two}{three}</div>')
def BrainPage(small=False, opened=False):
    p = Page()
    return page("The shared brain", p, brain(p, small, opened), small)

# ------------------------------------------------ Moving issues to another team
def MoveTeam():
    p = Page()
    badge = lambda t: f'<span style="flex: none; width: 42px; box-sizing: border-box; padding: 2px 0; border: 1px solid var(--line); border-radius: 6px; background: var(--well); font-size: 13px; line-height: 18px; font-weight: 700; text-align: center">{t}</span>'
    teams = options(choose(badge(pre), name, f"{n} open", pre == "WEB", i == 0) for i, (pre, name, n, _) in enumerate(TEAMS[1:]))
    li = lambda ic, t: f'<li style="display: flex; gap: 10px; padding: 5px 0; line-height: 1.45"><span style="display: flex; padding-top: 1px">{p.ic(ic, 17, "color: var(--mut)")}</span><span>{t}</span></li>'
    what = f'<ul style="list-style: none; margin: 14px 0 0; padding: 0">{li("link", "It gets a new number there. NON-23 still leads to it, also in branches and pull requests.")}{li("folder", "It leaves the project Claims and status, which stays in Nonlinear.")}{li("tag", "Website has no label “Screens”, so it comes off.")}</ul>'
    d = dialog("Move NON-23 to another team", 500, title("Move NON-23 to another team", ISS[23][2]) + f'<div style="padding: 14px 20px 16px">{teams}{what}</div>' + footer("", "Cancel", f'<button style="{PRIM}">Move it to Website</button>'))
    return page("Moving an issue to another team", p, boardmain(p) + veil(d, 190))
def MoveTeamDone():
    """Afterwards: the new number, and what stayed behind."""
    p = Page()
    toast = f'<div role="status" style="position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); display: flex; align-items: center; gap: 11px; padding: 9px 9px 9px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); box-shadow: 0 12px 34px rgba(10, 14, 20, .22); line-height: 1.4; white-space: nowrap">{p.st("done", 20)}<span><strong>NON-23 is WEB-31 now, in Website.</strong><br><span style="font-size: 13px; {MUT}">Its label “Screens” and its project stayed behind.</span></span><a href="IssuePage.dc.html" style="{SEC}; box-sizing: border-box; height: 30px; margin-left: 10px; padding: 0 11px">Open it</a></div>'
    b = boardbody(p, skip=(23,))
    return page("An issue that was moved to another team", p, sidebar(p, "board") + main(projhead(p, "issues") + viewbar(p, "board") + f'<div style="flex: 1; min-height: 0; position: relative; display: flex; flex-direction: column">{b}{toast}</div>'))
def SeveralMore():
    """The smallest window: what else can be done with several issues at once."""
    p = Page()
    b = severalbar(p, True)
    menu = f'<span role="menu" aria-label="More for 3 issues" style="{POP}; position: absolute; right: -6px; bottom: calc(100% + 12px); width: 262px">{menuline(p.ic("folder", 17), "Move them to another team…", on=True)}{menuline(p.ic("flag", 17), "Put your flag on them")}{menuline(p.ic("docs", 17), "Copy as Markdown")}</span>'
    more = f'<span style="position: relative"><button aria-label="More" aria-expanded="true" style="--ko: var(--sel); width: 34px; height: 34px; display: grid; place-items: center; border: 0; border-radius: 7px; background: var(--sel)">{p.ic("more", 17)}</button>{menu}</span>'
    mark = '<button aria-label="Select none"'
    assert mark in b, "The bar for several issues has no button to select none. Look at severalbar in daily.py."
    over = f'<div style="flex: 1; min-height: 0; position: relative; display: flex; flex-direction: column">{listbody(p, True, ticked=PICKED)}{b.replace(mark, more + mark, 1)}</div>'
    return page("Several issues: moving them to another team", p, sidebar(p, "board", True) + main(projhead(p, "issues", True) + viewbar(p, "list") + over), True)

# ------------------------------------------------ The first start: the link for the command
def StartNon():
    """The last step, with the offer to put the command where agents find it."""
    offer = lambda p: f'<label style="display: flex; gap: 11px; margin-top: 22px; padding: 12px 15px 13px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)"><span style="display: flex; padding-top: 2px">{tick(p, True)}</span><span style="line-height: 1.45"><span style="font-weight: 600">Let your agents find Nonlinear</span><br><span style="{MUT}">They talk to it with the command <strong>non</strong>. This puts a link to it at</span> <span style="{MONO}">~/.local/bin/non</span><span style="{MUT}">, and changes nothing else.</span></span></label>'
    return setup.StartAgent(offer)

# ------------------------------------------------ A paid key in the crew list
def CrewPaid():
    p = Page()
    rows = crewlist(p, False, "")
    warn = f'<span style="display: flex; align-items: center; gap: 6px; font-weight: 600; color: var(--stuck)">{p.ic("key", 17)}Codex, on a paid key</span>'
    assert rows.count("<span>Codex</span>") == 2, "Weld and Madder have to run on Codex for this drawing. Look at NOW in needs_you.py."
    top_ = f'<div role="status" style="flex: none; display: flex; align-items: center; gap: 10px; min-height: 46px; box-sizing: border-box; padding: 7px 18px 7px 28px; border-bottom: 1px solid var(--line)">{p.ic("key", 19, "color: var(--stuck)")}<span style="flex: 1"><strong>Weld and Madder run on a paid key.</strong> Each request costs money, and your plan isn’t used.</span><a href="Accounts.dc.html" style="{SEC}; box-sizing: border-box">Sign in with your plan</a></div>'
    bar_ = crewhead("crew", f'<button style="{PRIM}">{p.ic("plus", 16)}Add an agent</button>')
    return page("Agents on a paid key", p, sidebar(p, "crew") + main(bar_ + top_ + rows.replace("<span>Codex</span>", warn)))

# ------------------------------------------------ Backups: the same disk, and something left over
def BackupsSame():
    p = Page()
    quiet = f'display: inline-flex; align-items: center; height: 32px; padding: 0 9px; border: 0; border-radius: 7px; background: none; font-weight: 500; white-space: nowrap; {MUT}'
    top_ = f'<div style="display: flex; align-items: center; gap: 12px; min-height: 36px; margin: 8px 0 16px">{p.st("done", 22)}<p style="flex: 1; margin: 0; font-size: 16px; line-height: 1.4"><strong>Backups are working.</strong> But both places are on the same disk.</p><button style="{SEC}">Back up now</button></div>'
    card = lambda rows: f'<ul style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{"".join(rows)}</ul>'
    places = [place(p.st("done"), "On this Mac", says("78 backups, 2.1 GB. The oldest is from October 31."), right=f'<button style="{quiet}">Show in Finder</button>', first=True),
              place(p.st("progress"), "In the folder “Copies”", says("It is on the same disk", "--prog"), because("If this disk breaks, both are gone. Choose a folder on another disk, or one that is copied to the internet by itself."), f'<button style="{SEC}">Choose…</button>')]
    left = card([place(p.ic("folder", 20, MUT), "Something is left over", says("1.9 GB"), because("Nonlinear was cut off on December 20 while it put a backup back. What it had begun is of no use any more. You lose nothing if you take it away."), f'<button style="{SEC}">Take it away</button>', first=True)])
    return page("Backups: the same disk, and something left over", p, sidebar(p, "prefs") + main(prefhead("backups") + column(top_ + card(places) + f'<div style="height: 26px"></div>' + left, False)))

# ------------------------------------------------ Usage: an answer nobody knows, and the table
def usagepage(p, plans_, spent_, name): return usage.screen(p, "plans", plans_ + spent_, False, name)
def UsageOdd():
    p = Page()
    html = usage.plans(p, False)
    first = html.index("<div", html.index("</div>", html.index("Claude, account 1")))
    end = html.index("</li>", first)
    say = f'<p style="margin: 0; display: flex; align-items: center; gap: 7px; min-height: 22px; font-weight: 600; color: var(--prog)">{p.ic("away", 17)}Claude answered in a way Nonlinear doesn’t know yet</p>'
    more = f'<p style="margin: 0; line-height: 22px">So there is no number here, instead of a wrong one. In Claude itself, <span style="{MONO}">/usage</span> shows it.</p><p style="margin: 0; line-height: 22px; {MUT}">At 1:50 PM it was: this week 62% used, 5 hours 35% used</p>'
    html = html[:first] + f'<div style="flex: 1; min-width: 0">{say}{more}</div>' + html[end:]
    old = "The others have room."
    assert old in html, "The sentence at the top of the plans has changed. Look at plans in usage.py."
    return usagepage(p, html.replace(old, "Of Claude, account 1 nothing is known now."), usage.spent(p, False), "Usage and stats: an answer that nobody knows")
def UsageTable():
    """The numbers of the chart, one line for each day."""
    p = Page()
    total = sum(a[2] + a[3] for a in usage.AGENTS)
    vals = [round(s * total / sum(usage.SHAPE)) for s in usage.SHAPE]
    rows = [(f'<span style="white-space: nowrap">{usage.day(i, True)}{", today" if i == usage.DAYS - 1 else ""}</span>', usage.big(vals[i])) for i in reversed(range(usage.DAYS))]
    tab = usage.table([("Day", "auto", 0), ("Read and written", "130px", 1)], rows, 26)
    html = usage.spent(p, False)
    i = html.index("<figure"); j = html.index("</figure>") + 9
    fig = f'<div><div style="display: flex; align-items: center; justify-content: space-between; height: 30px; margin-bottom: 8px; font-size: 13px"><span style="font-weight: 600">Read and written, each day</span><button style="{usage.LINK}">Show as a chart</button></div><div tabindex="0" aria-label="Read and written, each day" style="position: relative; height: 230px; overflow: hidden">{tab}<span aria-hidden="true" style="position: absolute; right: -9px; top: 26px; width: 5px; height: 58px; border-radius: 3px; background: var(--line)"></span></div></div>'
    return usagepage(p, usage.plans(p, False), html[:i] + fig + html[j:], "Usage and stats: the numbers as a table")

# name: (title on the canvas, how it is drawn, small)
E = [
 [("NoAnswer", "Nonlinear doesn’t answer for a moment", NoAnswer, False), ("NoAnswerIssue", "Nonlinear doesn’t answer: what changes something is grey", NoAnswerIssue, False), ("NoAnswerNew", "Nonlinear doesn’t answer: a new issue can be begun", NoAnswerNew, False), ("NoAnswerDark", "Nonlinear doesn’t answer, dark", dark("NoAnswer", "Nonlinear doesn’t answer, dark"), False)],
 [("ViewSearch", "Searching inside a view", ViewSearch, False), ("Drafts", "Drafts, opened from New issue", Drafts, False), ("AllMenu", "All issues, with its menu", AllMenu, False), ("ViewSearchSmall", "Searching inside a view, smallest window", lambda: ViewSearch(True), True)],
 [("ProjectNew", "Making a project", ProjectNew, False), ("TeamNew", "Adding a team", TeamNew, False), ("ProjectHeld", "A project that somebody works in can’t go to the trash", ProjectHeld, False)],
 [("BrainPage", "The shared brain", BrainPage, False), ("BrainMenu", "The menu of a decision", lambda: BrainPage(opened=True), False), ("BrainPageDark", "The shared brain, dark", dark("BrainPage", "The shared brain, dark"), False), ("BrainPageSmall", "The shared brain, smallest window", lambda: BrainPage(True), True)],
 [("MoveTeam", "Moving an issue to another team", MoveTeam, False), ("MoveTeamDone", "It was moved, and what stayed behind", MoveTeamDone, False), ("SeveralMore", "Moving several, smallest window", SeveralMore, True)],
 [("StartNon", "First start, 4, with the link for the command", StartNon, False), ("CrewPaid", "Agents on a paid key, in the crew list", CrewPaid, False), ("BackupsSame", "Backups: the same disk, and something left over", BackupsSame, False)],
 [("UsageOdd", "Usage and stats: an answer that nobody knows yet", UsageOdd, False), ("UsageTable", "Usage and stats: the numbers as a table", UsageTable, False)],
]
