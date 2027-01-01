"""Group C of stage 1b, setting up: a team's settings, a project's settings, linking GitHub."""
from kit import *
from accounts import QUIET, because, footer, line, says, settings, title
from daily import CARET, DOWN, boardbody, dark, page, pick, seg, switch
from screens import MUT

GRIP = '<svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true" style="flex: none; color: var(--mut); opacity: .7"><g fill="currentColor">' + "".join(f'<circle cx="{x}" cy="{y}" r="1.3"></circle>' for x in (2, 8) for y in (3, 8, 13)) + "</g></svg>"
def dot(c): return f'<span aria-hidden="true" style="flex: none; width: 11px; height: 11px; border-radius: 6px; background: var({c})"></span>'
def more(p, on=False): return f'<button aria-label="More" style="width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 7px; background: {"var(--sel); --ko: var(--sel)" if on else "none"}; {MUT}">{p.ic("more", 18)}</button>'
def teampage(p, tab, body, small=False):
    tabs = [("general", "General", "TeamGeneral.dc.html"), ("statuses", "Statuses", "TeamStatuses.dc.html"), ("labels", "Labels", "TeamLabels.dc.html"), ("proof", "Proof", "TeamProof.dc.html"), ("github", "GitHub", "TeamGitHub.dc.html")]
    return sidebar(p, "team", small) + main(pagehead("Settings of Nonlinear", tab, tabs) + body)
def row(inner, high=46, first=False, extra=""):
    return f'<li style="position: relative; display: flex; align-items: center; gap: 12px; min-height: {high}px; box-sizing: border-box; padding: 0 14px{"" if first else "; border-top: 1px solid var(--line)"}; {extra}">{inner}</li>'
def adding(p, *names):
    """The last line of a list: what can be added to it."""
    return f'<li style="display: flex; gap: 4px; padding: 6px 8px; border-top: 1px solid var(--line)">{"".join(f"<button style=\"{QUIET}; gap: 7px; color: var(--ink)\">{p.ic("plus", 16)}{n}</button>" for n in names)}</li>'

# ------------------------------------------------ Statuses
def statuspage(p, small=False):
    m = lambda ic: p.ic(ic, 18, "color: var(--mut)")
    # mark, name, what it means, issues, how it is shown: True, False, or None if it can't be hidden
    rows = [(m("away"), "Triage", "New, and you haven’t looked yet", 0, False), (p.st("backlog"), "Backlog", "Not now, maybe later", 2, True), (p.st("todo"), "To do", "Ready for somebody to claim", 7, None),
            (p.st("progress"), "In progress", "Somebody has claimed it", 4, None), (p.st("review"), "In review", "Its pull request is open", 3, True), (p.st("merged"), "Needs a check", "Finished, and somebody has to look at it", 3, None),
            (p.st("done"), "Done", "Finished and checked", 41, None), (m("blocked"), "Canceled", "It won’t be done", 3, True), (m("same"), "Duplicate", "Another issue is about the same thing", 2, True)]
    def one(i, mark, name, means, n, shown):
        called = f'<span style="box-sizing: border-box; display: block; width: 128px; margin-left: -9px; padding: 4px 8px; border: 1px solid var(--acc); border-radius: 7px; font-weight: 600">Someday{CARET}</span>' if name == "Backlog" else f'<span style="font-weight: 600{"; " + MUT if shown is False else ""}">{name}</span>'
        right = f'<span style="padding-right: 6px; font-size: 13px; {MUT}">Always shown</span>' if shown is None else switch(shown, "Shown" if shown else "Hidden").replace("gap: 8px; height: 32px", "gap: 8px; width: 100px; height: 32px")
        return row(f'{GRIP}{mark}<span style="flex: none; width: 128px">{called}</span><span style="flex: 1; min-width: 0; {MUT}">{means}</span><span style="width: 66px; font-size: 13px; text-align: right; {MUT}">{f"{n} issues" if n else ""}</span><span style="flex: none; width: 112px; display: flex; justify-content: flex-end">{right}</span>', 42 if small else 47, i == 0)
    body = settings("An issue moves through these from top to bottom. Give them any name and any order you like: what happens in each one stays the same.", [one(i, *r) for i, r in enumerate(rows)] + [adding(p, "Add a status")],
        "To do, In progress, Needs a check and Done are always shown. Without them an issue would have nowhere to go.", small)
    return teampage(p, "statuses", body, small)
def TeamStatuses(small=False):
    p = Page()
    return page("A team’s statuses", p, statuspage(p, small), small)

# ------------------------------------------------ Labels
# group, only one of these, [(name, color, issues)]
LABELS = [("Part of the app", True, [("Database", "--rev", 9), ("Screens", "--merg", 14), ("Import", "--prog", 7)]), ("Size", True, [("Small", "--done", 12), ("Big", "--stuck", 5)]), ("In no group", None, [("I want to see it", "--ask", 4), ("Good to start with", "--done", 3), ("Old idea", "--mut", 11)])]
def labelpage(p, opened=False):
    out = []
    for g, one, labels in LABELS:
        only = "" if one is None else switch(one, "Only one of these on an issue").replace("font-weight: 500", "font-weight: 400; font-size: 13px")
        out.append(row(f'<span style="flex: 1; font-size: 13px; font-weight: 600; {MUT}">{g}</span>{only}{more(p) if one is not None else ""}', 38, not out, "background: var(--well); --ko: var(--well)"))
        for t, c, n in labels:
            here = opened and t == "Old idea"
            note = f'<span style="font-size: 13px; {MUT}">Only you can say that such an issue is done</span>' if t == "I want to see it" else ""
            menu = f'<div role="menu" aria-label="Old idea" style="{POP}; position: absolute; z-index: 2; right: 12px; bottom: calc(100% + 2px); width: 248px">{menuline(p.ic("write", 17), "Change its name")}{menuline(p.ic("brush", 17), "Change its color")}{menuline(p.ic("folder", 17), "Move it to a group", p.ic("chevron", 14, MUT))}{menuline(p.ic("same", 17), "Join it with another label…", on=True)}<div style="margin: 6px 3px; border-top: 1px solid var(--line)"></div>{menuline(p.ic("trash", 17), "Put it in the trash")}</div>' if here else ""
            out.append(row(f'{dot(c)}<span style="font-weight: 600">{t}</span><span style="flex: 1">{note}</span><a href="FlagsList.dc.html" style="font-size: 13px; {MUT}">{n} issues</a>{more(p, here)}{menu}', 42))
    body = settings("Labels sort your issues any way you like. In a group you can allow only one label on each issue.", out + [adding(p, "Add a label", "Add a group")], "Joining two labels keeps every issue: those of the first get the second.", False).replace("background: var(--card); --ko: var(--card); overflow: hidden", "background: var(--card); --ko: var(--card)")
    return teampage(p, "labels", body)
def TeamLabels():
    p = Page()
    return page("A team’s labels", p, labelpage(p, True))

# ------------------------------------------------ How much proof
def TeamProof(small=False):
    p = Page()
    ways = [("check", "Checks", "Done as soon as its pull request is merged, if every line of “Done means” is shown to work."), ("crew", "Another agent", "Somebody looks who didn’t work on it, if possible with another AI."), ("person", "You", "Only you can say that it is done.")]
    three = f'<div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: {16 if small else 24}px; margin-bottom: {12 if small else 22}px">{"".join(f"<div><h2 style=\"margin: 0; display: flex; align-items: center; gap: 8px; font-size: {14 if small else 15}px; font-weight: 700\">{p.ic(ic, 18, "color: var(--acc)")}{t}</h2><p style=\"margin: 3px 0 0; line-height: 1.42; {MUT}\">{d}</p></div>" for ic, t, d in ways)}</div>'
    kinds = [("Docs", "Texts and guides", "Checks"), ("Chores", "Tidying up, updates", "Checks"), ("Bugs", "Something is broken", "Another agent"), ("Features", "Something new", "Another agent"), ("Everything else", "", "Another agent")]
    high = 38 if small else 48
    def three_ways(on):
        out = seg(p, on, "Checks", "Another agent", "You")
        for name, wide in (("Checks", 70), ("Another agent", 118), ("You", 52)): out = out.replace(f'">{name}</button>', f'; box-sizing: border-box; width: {wide}px; padding: 0; white-space: nowrap">{name}</button>')
        return out
    rows = [row(f'<span style="flex: none; width: 130px; font-weight: 600">{t}</span><span style="flex: 1; {MUT}">{d}</span>{three_ways(on)}', high, i == 0) for i, (t, d, on) in enumerate(kinds)]
    rows.append(row(f'<span style="flex: 1">With the label <strong>I want to see it</strong></span><span style="padding-right: 10px; font-size: 13px; {MUT}">Always you</span>', high))
    who_seg = seg(p, "Another kind of model", "Another kind of model", "Any other agent", "Only me", "Nobody").replace("padding: 0 11px", f"padding: 0 {8 if small else 10}px; white-space: nowrap")
    from agent_choices import choice
    who_sub = "At “Another agent” and pull requests."
    each = (
        f'<div style="margin: {10 if small else 18}px 0 0; color: var(--ink); font-size: 14px">'
        f'<div style="display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; margin-bottom: {6 if small else 8}px">'
        f'<span><strong>Who checks an agent’s work</strong> <span style="font-size: 13px; {MUT}">· {who_sub}</span></span>'
        f'<a href="WhoChecks.dc.html" style="font-size: 13px; font-weight: 600; color: var(--acc); text-decoration: underline; text-underline-offset: 3px; white-space: nowrap">Per project, type or pull requests…</a></div>'
        f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{who_seg}{choice(p, "Whoever is free", work=True)}</div>'
        f'<div style="margin-top: {10 if small else 14}px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<button aria-expanded="false" style="display: flex; align-items: center; gap: 10px; width: 100%; min-height: {36 if small else 42}px; padding: 0 14px; border: 0; background: none; text-align: left">'
        f'{p.ic("chevron", 13, MUT)}<strong style="font-size: 14px">More options</strong>'
        f'<span style="font-size: 13px; {MUT}">Before a card moves (Required before moving and Branch checks).</span></button></div>'
        f'</div>'
    )
    body = settings("Who has to look before an issue is done?", rows, each, small).replace('<ul style="list-style: none; margin: 0; padding: 0; border: 1px', three + '<ul style="list-style: none; margin: 0; padding: 0; border: 1px', 1)
    if small:
        body = body.replace("padding: 18px 24px 0", "padding: 10px 24px 0", 1)
    return page("How much proof a team wants", p, teampage(p, "proof", body, small), small)

# ------------------------------------------------ GitHub
FOOT = "An issue is found by its ID, such as NON-21: in the name of the branch, in the title, or after “Fixes” in the text."
def github(p, small=False):
    ok = lambda n, seen, first=False: line(p.st("done"), n, says(f"Looked {seen}"), right=f'<button style="{QUIET}">Unlink</button>', first=first)
    rows = [ok("fred/nonlinear", "20 seconds ago", True), ok("fred/nonlinear-site", "40 seconds ago"),
            line(p.st("todo"), "fred/nonlinear-old", says("GitHub doesn’t know it any more", "--prog"), because("It may have a new name, or it was deleted. Your issues stay as they are."), f'<button style="{SEC}">Choose again…</button>'), adding(p, "Add a repository")]
    return teampage(p, "github", settings("Nonlinear looks at these once a minute and moves your issues along. An open pull request means In review. A merged one means Done, or Needs a check.", rows, FOOT, small), small)
def TeamGitHub():
    p = Page()
    return page("GitHub: the repositories of a team", p, github(p))
def GitHubAdd():
    p = Page()
    repos = [("fred/nonlinear", "Changed today", True, True), ("fred/nonlinear-site", "Changed yesterday", True, True), ("fred/nonlinear-pictures", "Changed on December 20", True, False), ("fred/recipes", "Changed on November 3", False, False), ("fred/old-blog", "Changed in 2024", False, False)]
    lines = "".join(f'<li style="display: flex; align-items: center; gap: 12px; min-height: 42px{"; border-top: 1px solid var(--line)" if i else ""}">{tick(p, on)}<span style="flex: 1; font-weight: 600">{n}</span><span style="font-size: 13px; {MUT}">{"Linked already" if had else when}</span></li>' for i, (n, when, on, had) in enumerate(repos))
    find = f'<div style="display: flex; align-items: center; gap: 9px; height: 38px; box-sizing: border-box; padding: 0 12px; margin-bottom: 10px; border: 1px solid var(--line); border-radius: 8px; {MUT}">{p.ic("search", 17)}Find one of your 23 repositories</div>'
    d = dialog("Which repositories belong to Nonlinear?", 560, title("Which repositories belong to Nonlinear?") + f'<div style="padding: 14px 20px 16px">{find}<ul style="list-style: none; margin: 0; padding: 0 13px; border: 1px solid var(--line); border-radius: 9px">{lines}</ul></div>' + footer("Pull requests that are closed already don’t count.", "Cancel", f'<button style="{PRIM}">Link 1 more</button>'))
    return page("GitHub: choosing repositories", p, github(p) + veil(d, 140))
def notyet(p, head, text, go, foot, small):
    """One calm page while something is missing."""
    inner = f'<div style="flex: 1; display: flex; justify-content: center; padding: {"70px 40px 0" if small else "130px 40px 0"}"><div style="width: 480px; max-width: 100%"><span style="display: flex; margin-bottom: 14px">{p.ic("pr", 34, "color: var(--acc)")}</span><h2 style="margin: 0; font-size: 22px; line-height: 1.25; font-weight: 700">{head}</h2><p style="margin: 9px 0 22px; font-size: 15px; line-height: 1.55; text-wrap: pretty">{text}</p><div style="display: flex; align-items: center; gap: 8px">{go}</div><p style="margin: 18px 0 0; font-size: 13px; line-height: 1.5; {MUT}">{foot}</p></div></div>'
    return teampage(p, "github", inner, small)
def GitHubSignIn():
    p = Page()
    return page("GitHub: not signed in", p, notyet(p, "Sign in to GitHub first", "Nonlinear asks GitHub through GitHub’s own program, <strong>gh</strong>. It is on this Mac, but nobody is signed in to it.", f'<button style="{PRIM}">Sign in…</button>', "The sign-in is GitHub’s own and opens in Terminal. Nonlinear never sees your password. This page changes by itself when you are done.", False))
def GitHubMissing():
    p = Page()
    return page("GitHub: its program is missing", p, notyet(p, "GitHub’s program is missing", "Nonlinear asks GitHub through GitHub’s own program, <strong>gh</strong>. It isn’t on this Mac yet. It is free.", f'<button style="{PRIM}">Open cli.github.com</button><button style="{SEC}">Look again</button>', "Install it from there, and then come back here.", True), True)

# ------------------------------------------------ A project's settings
COLORS = [("--prog", "Ochre"), ("--rev", "Sky"), ("--merg", "Plum"), ("--done", "Moss"), ("--stuck", "Rust"), ("--mut", "Stone")]  # not the accent: it is another color in each theme
def form(name, inner, small, hint="", first=False, top_=False):
    """One line of a form: what it is at the left, what it is set to at the right."""
    h = f'<p style="margin: 5px 0 0; font-size: 13px; line-height: 1.4; {MUT}">{hint}</p>' if hint else ""
    return f'<div style="display: flex; align-items: {"flex-start" if hint or top_ else "center"}; gap: 20px; padding: {9 if small else 13}px 0{"" if first else "; border-top: 1px solid var(--line)"}"><span style="flex: none; width: 150px; {"padding-top: 6px; " if hint or top_ else ""}font-weight: 600">{name}</span><div style="flex: 1; min-width: 0">{inner}{h}</div></div>'
def write(value, wide="100%", gone=False):
    return f'<span style="box-sizing: border-box; display: block; width: {wide}; max-width: 100%; padding: 6px 11px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); line-height: 20px{"; " + MUT if gone else ""}">{value}</span>'
def projectpage(p, small=False, over="", end="", saves="", start=0):
    """`over`: what is open at the end of "From, to". `end`: the day it ends, once there is one. `saves`: the line that says where its work is saved. `start`: how many lines are out of sight above."""
    def until():
        button = pick(p.ic("calendar", 15), end or "No end yet", bool(end))
        return button if not over else f'<span style="position: relative">{button.replace("<button ", "<button aria-expanded=" + chr(34) + "true" + chr(34) + " ", 1).replace("background: none", "background: var(--sel); --ko: var(--sel)", 1)}{over}</span>'
    ways = "".join(f'<button aria-label="{name}" title="{name}" aria-pressed="{"true" if c == "--merg" else "false"}" style="width: 34px; height: 34px; display: grid; place-items: center; border: 2px solid {"var(--acc)" if c == "--merg" else "transparent"}; border-radius: 9px; background: none">{wave(c, 22)}</button>' for c, name in COLORS)
    from agent_choices import choice
    lead = choice(p, "Romney", work=True, target="AgentsPickOne")
    lines = [form("Name", write("Look and feel", "300px"), small, first=True), form("What it is for", write("Nonlinear is pleasant to look at all day, in light and in dark."), small),
             form("Mark", f'<div style="display: flex; align-items: center; gap: 3px; margin-left: -6px">{ways}<span style="padding-left: 8px; {MUT}">Plum</span></div>', small), form("State", seg(p, "Started", "Planned", "Started", "Paused", "Completed", "Canceled"), small),
             form("Priority, labels", f'<div style="display: flex; gap: 7px">{pick(p.pri("medium", 14), "Medium")}{pick(dot("--merg"), "Screens")}{pick(p.ic("plus", 14), "Label", False)}</div>', small),
             form("From, to", f'<div style="display: flex; align-items: center; gap: 7px">{pick(p.ic("calendar", 15), "December 1")}{until()}</div>', small),
             form("Who leads it", f'<div style="display: flex; align-items: center; gap: 10px"><span style="flex: none">{lead}</span><span style="{MUT}; white-space: nowrap">called here</span>{write("Romney", "190px", True)}</div>', small, "It can have a name that is used only in this project. If this is empty, it keeps its own."),
             form("Trash", f'<button style="{SEC}">{p.ic("trash", 16)}Put this project in the trash…</button>', small)]
    lines.insert(-1, form("Imported chats", f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px"><span>Agents in this project can search 12 of 40.</span><a href="ProjectImportedChats.dc.html" style="{SEC}">Choose…</a></div>', small))
    if saves: lines.insert(-1, saves)
    lines = lines[start:]
    head = pagehead("Settings of Look and feel", "", [], f'<span role="status" style="display: flex; align-items: center; gap: 7px; font-size: 13px; {MUT}">{p.ic("check", 15)}Everything is saved</span>')
    return sidebar(p, "Look and feel", small) + main(head + f'<div style="flex: 1; min-height: 0; overflow: auto; display: flex; justify-content: center; padding: {"8px 24px 0" if small else "26px 40px 0"}"><div style="width: 780px; max-width: 100%">{"".join(lines)}</div></div>')
def ProjectSettings(small=False):
    p = Page()
    return page("A project’s settings", p, projectpage(p, small), small)
def ProjectTrash():
    p = Page()
    has = lambda ic, n, t: f'<li style="display: flex; align-items: center; gap: 11px; min-height: 36px">{p.ic(ic, 18, "color: var(--mut)")}<span><strong>{n}</strong> {t}</span></li>'
    inside = f'<ul style="list-style: none; margin: 14px 0 0; padding: 5px 15px; border-radius: 9px; background: var(--well); --ko: var(--well)">{has("mine", 14, "issues: 1 open, 13 finished")}{has("file", 9, "files on them")}{has("brain", 6, "decisions, and things that agents learned")}</ul>'
    d = dialog("Put Look and feel in the trash?", 500, title("Put Look and feel in the trash?", "This goes with it:") + f'<div style="padding: 0 20px 18px">{inside}<p style="margin: 14px 0 0; line-height: 1.5">Nobody is working on it now. You can put all of it back at any time, until you empty the trash.</p></div>' + footer("", "Cancel", f'<button style="{PRIM}">Put it in the trash</button>'))
    return page("Putting a project in the trash", p, projectpage(p) + veil(d, 200))

# ------------------------------------------------ The small ones
def TeamGeneral():
    p = Page()
    pre = f'<span style="display: inline-block; padding: 5px 11px; border-radius: 7px; background: var(--well); font-weight: 700">NON</span>'
    lines = [form("Name", write("Nonlinear", "300px"), False, first=True), form("Its issues begin with", pre, False, "This can’t be changed: issues, branches and pull requests already have these letters in their names."),
             form("Trash", f'<button style="{SEC}">{p.ic("trash", 16)}Put this team in the trash…</button>', False, "Its projects, issues and files go with it. You can put it back.")]
    return page("A team’s name", p, teampage(p, "general", f'<div style="flex: 1; display: flex; justify-content: center; padding: 26px 40px 0"><div style="width: 780px; max-width: 100%">{"".join(lines)}</div></div>'))
def choose(lead, t, note, on, first=False):
    """One of several, on one line."""
    ring = f'<span role="radio" aria-checked="{"true" if on else "false"}" style="flex: none; box-sizing: border-box; width: 16px; height: 16px; border: {"5px solid var(--acc)" if on else "1.5px solid var(--mut)"}; border-radius: 8px"></span>'
    return f'<li style="display: flex; align-items: center; gap: 11px; min-height: 36px; padding: 0 13px{"" if first else "; border-top: 1px solid var(--line)"}{"; background: var(--soft); --ko: var(--soft)" if on else ""}">{ring}{lead}<span style="font-weight: 600">{t}</span><span style="flex: 1; font-size: 13px; text-align: right; {MUT}">{note}</span></li>'
def options(rows): return f'<ul style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 9px; overflow: hidden">{"".join(rows)}</ul>'
def StatusAdd():
    p = Page()
    kinds = [(p.st("backlog"), "Someday", "Not now, maybe later"), (p.st("todo"), "To do", "Ready for somebody to claim"), (p.st("progress"), "In progress", "Somebody has claimed it"), (p.st("review"), "In review", "Its pull request is open"), (p.st("merged"), "Needs a check", "Somebody has to look at it"), (p.st("done"), "Done", "Finished and checked"), (p.ic("blocked", 18, "color: var(--mut)"), "Canceled", "It won’t be done")]
    name = f'<label for="status" style="display: block; margin-bottom: 6px; font-weight: 600">Name</label><div id="status" style="box-sizing: border-box; height: 40px; padding: 9px 13px; border: 1px solid var(--acc); border-radius: 8px; font-size: 15px; line-height: 20px">Trying it out{CARET}</div>'
    d = dialog("Add a status", 500, title("Add a status") + f'<div style="padding: 14px 20px 18px">{name}<p style="margin: 16px 0 6px; font-weight: 600">It works like</p>{options(choose(*x, x[1] == "In review", i == 0) for i, x in enumerate(kinds))}</div>' + footer("It gets the same mark, and stands right after it.", "Cancel", f'<button style="{PRIM}">Add it</button>'))
    return page("Adding a status", p, statuspage(p) + veil(d, 130))
def LabelJoin():
    p = Page()
    others = [(dot(c), t, f"{n} issues") for _, _, ls in LABELS for t, c, n in ls if t != "Old idea"]
    d = dialog("Join Old idea with another label", 480, title("Join Old idea with another label", "All 11 issues of Old idea get the other label. Then Old idea is gone.") + f'<div style="padding: 14px 20px 18px">{options(choose(*x, x[1] == "Good to start with", i == 0) for i, x in enumerate(others))}<p style="margin: 14px 0 0; line-height: 1.5">13 issues will then have <strong>Good to start with</strong>, because one has both already.</p></div>' + footer("You can undo this.", "Cancel", f'<button style="{PRIM}">Join them</button>'))
    return page("Joining two labels", p, labelpage(p) + veil(d, 130))
def ProjectMenu():
    p = Page()
    def item(icon, words, to, on=False):
        return menuline(p.ic(icon, 17), words, on=on).replace("<button ", f'<a role="menuitem" href="{to}.dc.html" ').replace("</button>", "</a>")
    menu = f'<div role="menu" aria-label="Claims and status" style="{POP}; position: absolute; z-index: 4; top: 36px; left: -7px; width: 250px; font-size: 14px; line-height: 1.4">{item("display", "Settings of this project", "ProjectSettings", True)}{item("seal", "Rules", "RulePage")}<div style="margin: 6px 3px; border-top: 1px solid var(--line)"></div>{item("trash", "Put it in the trash…", "ProjectTrash")}</div>'
    return page("The menu at a project’s name", p, sidebar(p, "board") + main(projhead(p, "issues", menu=menu) + viewbar(p, "board") + boardbody(p)))

# name: (title on the canvas, how it is drawn, small)
C = [
 [("TeamGeneral", "A team’s name", TeamGeneral, False), ("TeamStatuses", "A team’s statuses", TeamStatuses, False), ("StatusAdd", "Adding a status", StatusAdd, False), ("TeamLabels", "A team’s labels", TeamLabels, False), ("LabelJoin", "Joining two labels", LabelJoin, False), ("TeamProof", "How much proof a team wants", TeamProof, False), ("TeamLabelsDark", "A team’s labels, dark", dark("TeamLabels", "A team’s labels, dark"), False),
  ("TeamStatusesSmall", "A team’s statuses, smallest window", lambda: TeamStatuses(True), True), ("TeamProofSmall", "How much proof, smallest window", lambda: TeamProof(True), True)],
 [("ProjectMenu", "The menu at a project’s name", ProjectMenu, False), ("ProjectSettings", "A project’s settings", ProjectSettings, False), ("ProjectTrash", "Putting a project in the trash", ProjectTrash, False), ("ProjectSettingsDark", "A project’s settings, dark", dark("ProjectSettings", "A project’s settings, dark"), False), ("ProjectSettingsSmall", "A project’s settings, smallest window", lambda: ProjectSettings(True), True)],
 [("TeamGitHub", "GitHub: the repositories of a team", TeamGitHub, False), ("GitHubAdd", "GitHub: choosing repositories", GitHubAdd, False), ("GitHubSignIn", "GitHub: not signed in", GitHubSignIn, False), ("GitHubMissing", "GitHub: its program is missing, smallest window", GitHubMissing, True)],
]
