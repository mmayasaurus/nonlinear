"""Group D of stage 1b: preferences, backups, looking inside one, and the bars of the copies."""
from kit import *
from accounts import MONO, QUIET, because, footer, line, says, title
from daily import DOWN, boardbody, dark, page, seg, switch
from more import half
from screens import H2, MUT
from teams import form, row, write

def prefhead(tab, right=""):
    return pagehead("Preferences", tab, [("general", "General", "Preferences.dc.html"), ("look", "Appearance", "PreferencesLook.dc.html"), ("backups", "Backups", "Backups.dc.html")], right)
def column(inner, small):
    return f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: {"8px 24px 0" if small else "26px 40px 0"}"><div style="width: 780px; max-width: 100%">{inner}</div></div>'
def saved(p): return f'<span role="status" style="display: flex; align-items: center; gap: 7px; font-size: 13px; {MUT}">{p.ic("check", 15)}Everything is saved</span>'

# ------------------------------------------------ Preferences
def Preferences(small=False):
    p = Page()
    tell = [("An agent asks me something", True), ("Somebody finished an issue", False), ("An agent is stuck", True), ("A pull request is merged", False), ("Something needs my check", True), ("Work was sent back", False), ("Nonlinear itself has trouble", True), ("Nobody has an issue any more", False)]
    on = f'<div style="display: grid; grid-template-columns: 1fr 1fr; margin-left: -6px">{"".join(switch(o, t) for t, o in tell)}</div>'.replace("white-space: nowrap", "justify-self: start; white-space: nowrap")
    non = f'<div style="display: flex; align-items: center; gap: 12px"><span style="{MONO}">~/.local/bin/non</span><span style="display: flex; align-items: center; gap: 6px; font-size: 13px; {MUT}">{p.st("done", 16)}It works</span><button style="{SEC}; margin-left: auto">Put it somewhere else…</button></div>'
    lines = [form("Your name", write("Fred", "300px"), small, "Your agents call you this.", first=True),
             form("Start by itself", f'<div style="margin-left: -6px">{switch(False, "When this Mac starts")}</div>', small, "It then waits in the menu bar and opens no window."),
             form("The command non", non, small, "Your agents talk to Nonlinear with it."),
             form("Tell me on the Mac", on, small, "The Inbox shows all of it in any case.")]
    return page("Preferences", p, sidebar(p, "prefs", small) + main(prefhead("general", saved(p)) + column("".join(lines), small)), small)
def PreferencesLook():
    p = Page()
    names = [("Fleece", "fleece"), ("Black Sheep", "sheep"), ("Indigo", "indigo"), ("Madder", "madder")]
    tiles = "".join(f'<button aria-pressed="{"true" if k == "fleece" else "false"}" style="padding: 0; border: 2px solid var(--{"acc" if k == "fleece" else "line"}); border-radius: 11px; overflow: hidden; background: var(--card); text-align: left"><span style="display: flex; height: 70px">{half(k + "-l")}{half(k + "-d")}</span><span style="display: flex; align-items: center; justify-content: space-between; height: 36px; padding: 0 11px; font-weight: 600">{n}{p.ic("check", 16, "color: var(--acc)") if k == "fleece" else ""}</span></button>' for n, k in names)
    font = f'<button style="display: flex; align-items: center; justify-content: space-between; width: 300px; height: 34px; padding: 0 11px; border: 1px solid var(--line); border-radius: 7px; background: var(--card)">Atkinson Hyperlegible Next{DOWN(p, 15)}</button>'
    lines = [form("Theme", f'<div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 11px">{tiles}</div>', False, "Every theme has a light and a dark side.", first=True),
             form("Light or dark", seg(p, "Like my Mac", "Light", "Dark", "Like my Mac"), False), form("Font", font, False, "This one was made to be easy to read."), form("Height of a row", seg(p, "Roomy", "Roomy", "Compact"), False)]
    return page("Preferences: how it looks", p, sidebar(p, "look") + main(prefhead("look", saved(p)) + column("".join(lines), False)))

# ------------------------------------------------ Backups
def backups(p, small=False, trouble=False):
    said = "The last backup didn’t work." if trouble else "Backups are working."
    when = "Your earlier ones are still there." if trouble else "The last one is from today at 2:10 PM."
    top_ = f'<div style="display: flex; align-items: center; gap: 12px; min-height: 36px; margin: {6 if small else 8}px 0 {12 if small else 16}px">{p.st("stuck" if trouble else "done", 22)}<p style="flex: 1; margin: 0; font-size: 16px; line-height: 1.4"><strong>{said}</strong> {when}</p><button style="{PRIM if trouble else SEC}">{"Try again" if trouble else "Back up now"}</button></div>'
    card = lambda rows: f'<ul style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{"".join(rows)}</ul>'
    finder = f'<button style="{QUIET}">Show in Finder</button>'
    if trouble:
        places = [line(p.st("stuck"), "On this Mac", says("No new backup since 1:10 PM", "--stuck"), because("Free up some space on the disk, and check that you’re allowed to change the folder “backups” in Nonlinear’s data folder and what is in it."), finder, first=True),
                  line(p.st("todo"), "On the disk “Old photos”", says("It can’t be reached", "--prog"), because("Connect the disk it’s on, or choose another folder. The last copy there is from Thursday."), f'<button style="{SEC}">Choose…</button>')]
    else:
        places = [line(p.st("done"), "On this Mac", says("55 backups, 2.1 GB. The oldest is from October 31."), right=finder, first=True),
                  line(p.st("done"), "In iCloud Drive", says("The last copy is from today at 2:10 PM."), right=f'<button style="{QUIET}">Choose another…</button>')]
    look = lambda t, first=False: row(f'{p.ic("away", 17, MUT)}<span style="flex: 1; font-weight: 500">{t}</span><button style="{QUIET}; color: var(--acc); font-weight: 600">Look inside</button>', 38, first)
    more_ = lambda t: row(f'<button style="{QUIET}; margin-left: -9px; gap: 7px">{p.ic("plus", 16)}{t}</button>', 38)
    part = lambda t, first=False: row(f'<span style="font-size: 13px; font-weight: 600; {MUT}">{t}</span>', 32, first, "background: var(--well)")
    times = [part("Every hour", True)] + [look(t) for t in ((["Today, 1:10 PM"] if trouble else ["Today, 2:10 PM", "Today, 1:10 PM"]) + ["Today, 12:10 PM"])] + [more_("45 more from today, Friday and Thursday"), part("Every day"), look("Wednesday, December 23"), more_("4 more days"), part("Every month"), look("November 30"), look("October 31")]
    back = f'<div style="margin: {16 if small else 26}px 0 10px">{H2("Go back to an earlier time")}<p style="margin: 1px 0 0; {MUT}">Look inside first. Nothing changes until you say so.</p></div>'
    return sidebar(p, "prefs", small) + main(prefhead("backups") + column(top_ + card(places) + back + card(times), small))
def Backups(small=False, trouble=False):
    p = Page()
    return page("Backups", p, backups(p, small, trouble), small)

# ------------------------------------------------ The bars of the copies
def under(p, bar, small=False, still=False):
    """The window of a copy: its bar over everything. `still`: nothing in it can be changed."""
    head = projhead(p, "issues", small)
    side = sidebar(p, "board", small)
    if small: side = side.replace("flex-direction: column; gap: 14px", "flex-direction: column; gap: 6px", 1)  # the bar takes room from the sidebar
    if still:
        i = head.index(f'<button style="{PRIM}">'); head = head[:i] + head[head.index("</button>", i) + 9:]
        i = side.index('<button aria-label="New issue"'); side = side[:i] + side[side.index("</button>", i) + 9:]
    return f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column">{bar}<div style="flex: 1; min-height: 0; display: flex; overflow: hidden">{side}{main(head + viewbar(p, "board") + boardbody(p, small))}</div></div>'
def bar(p, color, ic, name, text, actions=""):
    return f'<div role="status" style="--ko: var({color}); display: flex; align-items: center; gap: 10px; height: 42px; box-sizing: border-box; padding: 0 9px 0 18px; background: var({color}); color: var(--panel)">{p.ic(ic, 18)}<strong style="white-space: nowrap">{name}</strong><span style="flex: 1; min-width: 0">{text}</span>{actions}</div>'
ONBAR = BTN + "; height: 28px; border: 1px solid currentColor; background: none; color: inherit"
def lookbar(p, small=False):
    return bar(p, "--merg", "away", "Backup from today, 1:10 PM", "You can look, but change nothing." if small else "You can look at everything in it, and change nothing.", f'<button style="{ONBAR}">{"Go back to it…" if small else "Go back to this backup…"}</button><button style="{ONBAR}">Close</button>')
def LookInside(small=False):
    p = Page()
    return page("Looking inside a backup", p, under(p, lookbar(p, small), small, True), small)
def GoBack():
    p = Page()
    li = lambda ic, t: f'<li style="display: flex; gap: 11px; padding: 6px 0; line-height: 1.45"><span style="display: flex; padding-top: 2px">{p.ic(ic, 18, "color: var(--mut)")}</span><span>{t}</span></li>'
    d = dialog("Go back to today, 1:10 PM?", 520, title("Go back to today, 1:10 PM?") + f'<ul style="list-style: none; margin: 0; padding: 10px 20px 14px">{li("undo", "<strong>What happened since then isn’t in it:</strong> 2 new issues, 9 comments and 31 other changes.")}{li("check", "<strong>You can come back.</strong> Nonlinear first makes a backup of how it is now.")}{li("folder", "The folder with everything as it is now is kept too, as “Nonlinear before December 26”.")}{li("crew", "6 agents are working now. Best tell them to stop first.")}</ul>' + footer("Nonlinear then starts again.", "Cancel", f'<button style="{PRIM}">Go back to 1:10 PM</button>'))
    return page("Going back to a backup", p, under(p, lookbar(p), still=True) + veil(d, 190))
def BarTest():
    p = Page()
    return page("The bar of a test copy", p, under(p, bar(p, "--prog", "shape", "Test copy", "Nothing in here is real. Try anything you like.")))
def BarPractice():
    p = Page()
    return page("The bar of the practice copy", p, under(p, bar(p, "--rev", "cloud", "Practice copy of Linear, from today, 9:30 AM", "Try anything you like. Linear and your real board never notice, and agents can only look.", f'<button style="{ONBAR}">Close</button>')))

# name: (title on the canvas, how it is drawn, small)
D = [
 [("Preferences", "Preferences", Preferences, False), ("PreferencesLook", "Preferences: how it looks", PreferencesLook, False), ("PreferencesLookDark", "Preferences: how it looks, dark", dark("PreferencesLook", "Preferences: how it looks, dark"), False), ("PreferencesSmall", "Preferences, smallest window", lambda: Preferences(True), True)],
 [("Backups", "Backups", Backups, False), ("BackupsTrouble", "Backups: the last one didn’t work", lambda: Backups(trouble=True), False), ("LookInside", "Looking inside a backup", LookInside, False), ("GoBack", "Going back to a backup", GoBack, False), ("LookInsideDark", "Looking inside a backup, dark", dark("LookInside", "Looking inside a backup, dark"), False),
  ("BackupsSmall", "Backups, smallest window", lambda: Backups(True), True), ("LookInsideSmall", "Looking inside a backup, smallest window", lambda: LookInside(True), True)],
 [("BarTest", "The bar of a test copy", BarTest, False), ("BarPractice", "The bar of the practice copy", BarPractice, False)],
]
