"""Group D of stage 1b: preferences, backups, looking inside one, the bars of the copies, empty screens,
Nonlinear stopped, and the menu in the Mac's menu bar."""
from kit import *
from accounts import LINK, MONO, QUIET, because, footer, line, says, title
from board import col
from daily import CARET, DOWN, boardbody, boardmain, dark, page, seg, strip, switch
from icon import tool
from more import half
from needs_you import desktop
from screens import H2, MUT, top
from teams import form, row, write

def prefhead(tab, right=""):
    return pagehead("Preferences", tab, [("general", "General", "Preferences.dc.html"), ("look", "Appearance", "PreferencesLook.dc.html"), ("backups", "Backups", "Backups.dc.html")], right)
def column(inner, small):
    return f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: {"8px 24px 0" if small else "26px 40px 0"}"><div style="width: 780px; max-width: 100%">{inner}</div></div>'
def saved(p): return f'<span role="status" style="display: flex; align-items: center; gap: 7px; font-size: 13px; {MUT}">{p.ic("check", 15)}Everything is saved</span>'

# ------------------------------------------------ Preferences
def Preferences(small=False, mac=""):
    """`mac`: why the Mac shows no notices of Nonlinear, whatever is chosen here. "off": they are turned off in its settings. "unasked": it hasn't asked yet."""
    p = Page()
    tell = [("An agent asks me something", True), ("Somebody finished an issue", False), ("An agent is stuck", True), ("A pull request is merged", False), ("Something needs my check", True), ("Work was sent back", False), ("Nonlinear itself has trouble", True), ("An issue needs somebody", False), ("An agent passed on my answer", False)]
    on = f'<div style="display: grid; grid-template-columns: 1fr 1fr; margin-left: -6px">{"".join(switch(o, t) for t, o in tell)}</div>'.replace("white-space: nowrap", "justify-self: start; white-space: nowrap")
    non = f'<div style="display: flex; align-items: center; gap: 12px"><span style="{MONO}">~/.local/bin/non</span><span style="display: flex; align-items: center; gap: 6px; font-size: 13px; {MUT}">{p.st("done", 16)}It works</span></div><div style="display: flex; gap: 12px; margin-top: 6px"><code style="{MONO}">export PATH="$HOME/.local/bin:$PATH"</code><button style="{LINK}">Copy</button></div>'
    lines = [form("Your name", write("Fred", "300px"), small, "Your agents call you this.", first=True),
             form("Start by itself", f'<div style="margin-left: -6px">{switch(False, "When you log in to this Mac")}</div>', small, "Then your agents can use it before you open it."),
             form("The command non", non, small, "Your agents talk to Nonlinear with it. For another shell, copy the line above."),
             form("Tell me on the Mac", (mac_shows_none(p, mac) if mac else "") + on, small, "Inbox and Waiting on you show all of it in any case.")]
    return page("Preferences", p, sidebar(p, "prefs", small) + main(prefhead("general", saved(p)) + column("".join(lines), small)), small)
def mac_shows_none(p, why):
    mark, said, more, go = {"off": ("stuck", "Your Mac shows none of these.", "Notifications from Nonlinear are turned off in its settings.", "Open the Mac’s settings"),
                            "unasked": ("todo", "Your Mac doesn’t show these yet.", "It hasn’t asked you yet.", "Let my Mac ask…")}[why]
    return f'<div style="display: flex; align-items: center; gap: 11px; margin-bottom: 8px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">{p.st(mark, 18)}<p style="flex: 1; margin: 0; line-height: 1.4"><strong>{said}</strong> {more}</p><button style="{SEC}">{go}</button></div>'

# ------------------------------------------------ Before the Mac asks whether Nonlinear may tell something
def macs_question():
    """The Mac's own question, with the pointer over it and its menu open. Only a picture of it: nothing in here can be pressed."""
    grey = lambda w: f'<span style="display: block; width: {w}; height: 8px; border-radius: 4px; background: var(--line)"></span>'
    arrow = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" style="position: absolute; right: 24px; top: 107px; z-index: 2"><path d="M5 2.5v16.2l4.3-3.9 2.7 6.2 2.9-1.3-2.7-6h5.8z" fill="var(--ink)" stroke="var(--card)" stroke-width="1.6" stroke-linejoin="round"></path></svg>'
    menu = f'<span style="position: absolute; right: 14px; top: 92px; width: 128px; box-sizing: border-box; padding: 4px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); box-shadow: 0 8px 22px rgba(10, 14, 20, .22); font-size: 13px"><span style="display: flex; align-items: center; height: 25px; padding: 0 9px; border-radius: 5px; background: var(--acc); color: var(--onacc); font-weight: 600">Allow</span><span style="display: flex; align-items: center; height: 25px; padding: 0 9px; {MUT}">Don’t Allow</span></span>'
    ask = f'<span style="display: flex; align-items: center; gap: 10px; box-sizing: border-box; padding: 10px 12px; border: 1px solid var(--line); border-radius: 15px; background: var(--card); box-shadow: 0 6px 18px rgba(10, 14, 20, .14)">{tool(32)}<span style="flex: 1; min-width: 0; font-size: 13px; line-height: 1.35"><strong style="display: block; white-space: nowrap">“Nonlinear” Notifications</strong><span style="display: flex; align-items: center; justify-content: space-between; margin-top: 3px">{grey("104px")}<span style="padding: 1px 8px; border-radius: 6px; background: var(--sel); box-shadow: 0 0 0 1.5px var(--acc); font-weight: 600">Options</span></span></span></span>'
    return f'<div role="img" aria-label="The Mac’s question at the top right of the screen, with Allow in the menu under Options" style="position: relative; flex: none; width: 292px; height: 164px; box-sizing: border-box; border: 1px solid var(--line); border-radius: 10px; background: var(--sel); overflow: hidden"><span style="display: flex; align-items: center; justify-content: flex-end; gap: 10px; height: 20px; padding: 0 10px; background: var(--panel)">{grey("22px")}{grey("40px")}</span><span style="display: block; padding: 7px 10px">{ask}</span>{menu}{arrow}</div>'
def macs_switch():
    """The page of Nonlinear in the Mac's settings. Only a picture of it, too."""
    knob = '<span style="box-sizing: border-box; width: 34px; height: 20px; border-radius: 10px; background: var(--acc); display: flex; align-items: center; justify-content: flex-end; padding: 0 3px"><span style="width: 14px; height: 14px; border-radius: 7px; background: var(--onacc)"></span></span>'
    line_ = lambda w, a=".6": f'<span style="display: flex; align-items: center; justify-content: space-between; height: 30px; padding: 0 12px; border-top: 1px solid var(--line); opacity: {a}"><span style="width: {w}; height: 8px; border-radius: 4px; background: var(--line)"></span><span style="width: 26px; height: 8px; border-radius: 4px; background: var(--line)"></span></span>'
    return f'<div role="img" aria-label="The page of Nonlinear in the Mac’s settings, with Allow notifications turned on" style="flex: none; width: 292px; height: 164px; box-sizing: border-box; padding: 11px 14px 0; border: 1px solid var(--line); border-radius: 10px; background: var(--sel); overflow: hidden"><span style="display: flex; align-items: center; gap: 8px; margin-bottom: 9px; font-size: 13px; font-weight: 600">{tool(32)}Nonlinear</span><span style="display: block; border: 1px solid var(--line); border-radius: 9px; background: var(--card); overflow: hidden"><span style="display: flex; align-items: center; justify-content: space-between; height: 38px; padding: 0 12px; font-size: 13px; font-weight: 600">Allow notifications{knob}</span>{line_("90px")}{line_("120px")}</span></div>'
def telling(p, head, text, picture, steps, foot, no, yes):
    n = lambda i, t: f'<li style="display: flex; gap: 10px"><span style="flex: none; width: 21px; height: 21px; box-sizing: border-box; border: 1px solid var(--line); border-radius: 11px; font-size: 13px; line-height: 19px; font-weight: 600; text-align: center">{i}</span><span style="line-height: 1.45">{t}</span></li>'
    todo = "".join(n(i + 1, t) for i, t in enumerate(steps))
    return dialog(head, 640, f'<div style="padding: 22px 20px 20px"><h2 style="margin: 0; font-size: 21px; line-height: 1.25; font-weight: 700">{head}</h2><p style="margin: 8px 0 18px; font-size: 15px; line-height: 1.5">{text}</p><div style="display: flex; gap: 22px">{picture}<ol style="list-style: none; flex: 1; min-width: 0; margin: 2px 0 0; padding: 0; display: flex; flex-direction: column; gap: 9px">{todo}</ol></div></div>' + footer(foot, no, f'<button style="{PRIM}">{yes}</button>'))
def TellMe(small=False):
    """The first time that something worth it happened while nobody looked at the window."""
    p = Page()
    d = telling(p, "Should your Mac tell you when an agent needs you?", "Weld got stuck at 2:22 PM, and you weren’t looking at Nonlinear. Your Mac can show you something like that right away.",
        macs_question(), ["Your Mac asks next, at the top right of the screen.", "Hold the mouse over its question, and choose <strong>Allow</strong> under <strong>Options</strong>.", "If you click the question itself, your Mac opens its settings. Turn the switch on there."],
        "What it tells you is up to you, in Preferences.", "Not now", "Yes, let my Mac ask")
    return page("Before the Mac asks", p, boardmain(p, small) + veil(d, 70 if small else 190), small)
def TellMeOff():
    """The Mac took it for a no. This goes away by itself as soon as the switch is on."""
    p = Page()
    d = telling(p, "Your Mac doesn’t show them yet", "It took that for a no. That happens easily, and you can change it at any time.",
        macs_switch(), ["Open the Mac’s settings. They open at the page of Nonlinear.", "Turn on <strong>Allow notifications</strong>.", "Come back. Nonlinear notices it by itself."],
        "You find this in Preferences, too.", "Leave it off", "Open the Mac’s settings")
    return page("The Mac took it for a no", p, boardmain(p) + veil(d, 190))

def PreferencesLook():
    p = Page()
    names = [("Fleece", "fleece"), ("Black Sheep", "sheep"), ("Indigo", "indigo"), ("Madder", "madder")]
    tiles = "".join(f'<button aria-pressed="{"true" if k == "fleece" else "false"}" style="padding: 0; border: 2px solid var(--{"acc" if k == "fleece" else "line"}); border-radius: 11px; overflow: hidden; background: var(--card); text-align: left"><span style="display: flex; height: 70px">{half(k + "-l")}{half(k + "-d")}</span><span style="display: flex; align-items: center; justify-content: space-between; height: 36px; padding: 0 11px; font-weight: 600">{n}{p.ic("check", 16, "color: var(--acc)") if k == "fleece" else ""}</span></button>' for n, k in names)
    font = f'<button style="display: flex; align-items: center; justify-content: space-between; width: 300px; height: 34px; padding: 0 11px; border: 1px solid var(--line); border-radius: 7px; background: var(--card)">Atkinson Hyperlegible Next{DOWN(p, 15)}</button>'
    lines = [form("Theme", f'<div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 11px">{tiles}</div>', False, "Every theme has a light and a dark side.", first=True),
             form("Light or dark", seg(p, "Like my Mac", "Light", "Dark", "Like my Mac"), False), form("Font", font, False, "This one was made to be easy to read."), form("Height of a row", seg(p, "Roomy", "Roomy", "Compact"), False)]
    return page("Preferences: how it looks", p, sidebar(p, "prefs") + main(prefhead("look", saved(p)) + column("".join(lines), False)))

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
        places = [line(p.st("done"), "On this Mac", says("78 backups, 2.1 GB. The oldest is from October 31."), right=finder, first=True),
                  line(p.st("done"), "In iCloud Drive", says("The last copy is from today at 2:10 PM."), right=f'<button style="{QUIET}">Choose another…</button>')]
    look = lambda t, first=False: row(f'{p.ic("away", 17, MUT)}<span style="flex: 1; font-weight: 500">{t}</span><a href="LookInside.dc.html" style="{QUIET}; color: var(--acc); font-weight: 600">Preview backup</a>', 38, first)
    more_ = lambda t: row(f'<button style="{QUIET}; margin-left: -9px; gap: 7px">{p.ic("plus", 16)}{t}</button>', 38)
    part = lambda t, first=False: row(f'<span style="font-size: 13px; font-weight: 600; {MUT}">{t}</span>', 32, first, "background: var(--well)")
    times = [part("Every hour", True)] + [look(t) for t in ((["Today, 1:10 PM"] if trouble else ["Today, 2:10 PM", "Today, 1:10 PM"]) + ["Today, 12:10 PM"])] + [more_("45 more from today, Friday and Thursday"), part("Every day"), look("Wednesday, December 23"), more_("27 more days"), part("Every month"), look("November 25"), look("October 31")]
    back = f'<div style="margin: {16 if small else 26}px 0 10px">{H2("Go back to an earlier time")}<p style="margin: 1px 0 0; {MUT}">Preview the backup first. Nothing changes until you say so.</p></div>'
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
    return bar(p, "--merg", "away", "Backup from today, 1:10 PM", "You can look, but change nothing." if small else "You can look at everything in it, and change nothing.", f'<button style="{ONBAR}">Restore this backup…</button><button style="{ONBAR}">Close</button>')
def LookInside(small=False):
    p = Page()
    return page("Looking inside a backup", p, under(p, lookbar(p, small), small, True), small)
def GoBack():
    p = Page()
    li = lambda ic, t: f'<li style="display: flex; gap: 11px; padding: 6px 0; line-height: 1.45"><span style="display: flex; padding-top: 2px">{p.ic(ic, 18, "color: var(--mut)")}</span><span>{t}</span></li>'
    d = dialog("Go back to today, 1:10 PM?", 520, title("Go back to today, 1:10 PM?") + f'<ul style="list-style: none; margin: 0; padding: 10px 20px 14px">{li("undo", "<strong>What happened since then isn’t in it:</strong> 2 new issues, 9 comments and 31 other changes.")}{li("check", "<strong>You can come back.</strong> Nonlinear first makes a backup of how it is now.")}{li("folder", "The folder with everything as it is now is kept too, as “Nonlinear before December 26”.")}{li("crew", "<strong>7 agents are working now.</strong> Their claims end, and Nonlinear tells them why.")}</ul>' + footer("Nonlinear then starts again.", "Cancel", f'<button style="{PRIM}">Go back to 1:10 PM</button>'))
    return page("Going back to a backup", p, under(p, lookbar(p), still=True) + veil(d, 190))
def BarTest():
    p = Page()
    return page("The bar of a test copy", p, under(p, bar(p, "--prog", "shape", "Test copy", "Nothing in here is real. Try anything you like.")))
def BarPractice():
    p = Page()
    return page("The bar of Practice", p, under(p, bar(p, "--rev", "cloud", "Practice", "Filled with Website from Linear, today, 2:48 PM · Agents: Off · Your real board never notices.", f'<a href="PracticeAway.dc.html" style="{ONBAR}">Throw it away…</a><button style="{ONBAR}">Close</button>')))

# ------------------------------------------------ Empty screens
def nothing(p, ic, head, text, go, small, after=""):
    """One quiet message in the middle of an empty screen."""
    return f'<div style="flex: 1; display: flex; justify-content: center; padding: {"84px 40px 0" if small else "150px 40px 0"}"><div style="width: 460px; max-width: 100%"><span style="display: flex; margin: 0 0 12px -3px">{ic}</span><h2 style="margin: 0; font-size: 22px; line-height: 1.25; font-weight: 700">{head}</h2><p style="margin: 8px 0 20px; font-size: 15px; line-height: 1.55; text-wrap: pretty">{text}</p><div style="display: flex; align-items: center; gap: 8px">{go}</div>{after}</div></div>'
def BoardEmpty(small=False):
    """Each column says what will stand in it."""
    p = Page()
    first = f'<div style="padding: 14px 14px 15px; border: 1px dashed var(--mut); border-radius: 8px"><h3 style="margin: 0; font-size: 15px; font-weight: 700">Nothing here yet</h3><p style="margin: 4px 0 13px; line-height: 1.45; text-wrap: pretty">Write down one thing that needs doing. You or an agent can pick it up.</p><span style="display: flex; align-items: center; gap: 10px"><button style="{PRIM}">New issue</button><span style="display: flex; align-items: center; gap: 6px; font-size: 13px; {MUT}">or {kbd("C")}</span></span></div>'
    say = lambda t: f'<p style="margin: 0; padding: 4px 6px; line-height: 1.45; {MUT}">{t}</p>'
    c = lambda st, inner: col(p, st, 0, [inner])
    cols = c("todo", first) + c("progress", say("Somebody has claimed it, so nobody else does the same work.")) + c("review", say("Its pull request is open."))
    cols += strip(p, "merged", 0) if small else c("merged", say("It is finished, and somebody has to look at it."))
    cols += strip(p, "done", 0)
    pad = 10 if small else 18
    head = top("All issues", "", f'<button style="{SEC}">{p.ic("plus", 16)}New issue</button><button aria-label="More" style="width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none">{p.ic("more")}</button>')
    return page("An empty board", p, sidebar(p, "list", small, bare=True) + main(head + viewbar(p, "board") + f'<div style="flex: 1; min-height: 0; display: flex; align-items: stretch; gap: {6 if small else 10}px; padding: 0 {pad}px {pad}px">{cols}</div>'), small)
def InboxEmpty():
    p = Page()
    go = f'<a href="WaitingAsk.dc.html" style="{SEC}">Go to Waiting on you</a>'
    return page("An empty Inbox", p, sidebar(p, "inbox", bare=True) + main(top("Inbox", "What happened. Nothing here waits for an answer.") + nothing(p, p.ic("inbox", 34, "color: var(--acc)"), "Nothing has happened yet", "When an agent finishes something, gets stuck or hands it back, you read it here. What needs an answer from you stands under Waiting on you.", go, False)))
def WaitingEmpty():
    p = Page()
    return page("Nothing waits for you", p, sidebar(p, "waiting", bare=True) + main(top("Waiting on you") + nothing(p, p.ic("check", 34, "color: var(--done)"), "Nothing waits for you", "When an agent has a question, or something needs your check, it stands here, and your Mac tells you.", f'<a href="FlagsBoard.dc.html" style="{SEC}">Go to the board</a>', False)))
def SearchEmpty(small=False):
    p = Page()
    bar_ = f'<header style="flex: none; display: flex; align-items: center; gap: 12px; height: 56px; box-sizing: border-box; padding: 0 14px 0 18px; border-bottom: 1px solid var(--line); font-size: 17px">{p.ic("search", 19, "color: var(--mut)")}<h1 style="margin: 0; flex: 1; font-size: 17px; font-weight: 500">markr{CARET}</h1>{kbd("Esc")}</header>'
    go = f'<button style="{SEC}">{p.ic("write", 16)}New issue called “markr”</button>'
    return page("Search finds nothing", p, sidebar(p, "search", small) + main(bar_ + nothing(p, p.ic("search", 34, "color: var(--acc)"), "Nothing found for “markr”", "Check how it is spelled, or try one word less. Search looks in issues, comments, the names of files and the shared brain. It doesn’t look inside files or in the trash.", go, small)), small)

# ------------------------------------------------ Nonlinear stopped
def alone(p, head, text, steps, go, foot, small):
    """The window when nothing else can be shown."""
    n = lambda i, t: f'<li style="display: flex; gap: 11px"><span style="flex: none; width: 22px; height: 22px; box-sizing: border-box; border: 1px solid var(--line); border-radius: 11px; font-size: 13px; line-height: 20px; font-weight: 600; text-align: center">{i}</span><span style="line-height: 22px">{t}</span></li>'
    todo = f'<ol style="list-style: none; margin: 20px 0 0; padding: 0; display: flex; flex-direction: column; gap: 8px; font-size: 15px">{"".join(n(i + 1, t) for i, t in enumerate(steps))}</ol>' if steps else ""
    return main(f'<div style="flex: 1; display: flex; justify-content: center; padding: {"64px 40px 0" if small else "150px 40px 0"}"><div style="width: 520px; max-width: 100%"><span style="display: flex; margin: 0 0 16px -4px">{MARK.replace(chr(34) + "24" + chr(34), chr(34) + "40" + chr(34))}</span><h1 style="margin: 0; font-size: 26px; line-height: 1.2; font-weight: 700">{head}</h1><p style="margin: 10px 0 0; font-size: 16px; line-height: 1.55; text-wrap: pretty">{text}</p>{todo}<div style="margin-top: 24px; display: flex; align-items: center; gap: 8px">{go}</div><p style="margin: 26px 0 0; padding-top: 14px; border-top: 1px solid var(--line); font-size: 13px; line-height: 1.5; {MUT}">{foot}</p></div></div>').replace("margin: 8px 8px 8px 0", "margin: 8px").replace("flex: 999 1 560px", "flex: 1")
def Stopped():
    p = Page()
    return page("Nonlinear stopped", p, alone(p, "Nonlinear has stopped", "It can’t reach its folder any more. The folder is on the disk “Work”, and that disk isn’t there. Everything up to 2:44 PM is saved on it.",
        ["Connect the disk “Work”.", "Press Try again."], f'<button style="{PRIM}">Try again</button><button style="{SEC}">Quit</button>', f'Your agents can carry on with their work. They just can’t tell Nonlinear about it until it runs again.<br>Is the disk broken? <button style="{LINK}">Go back to a backup…</button>', False))
def StoppedMissing():
    p = Page()
    return page("Nonlinear can’t start: the database is missing", p, alone(p, "Your issues aren’t where they were", "Nonlinear’s folder has 214 files and 78 backups, but the database with your issues is missing. Nonlinear has changed nothing.", [],
        f'<button style="{PRIM}">Preview the newest backup</button><button style="{SEC}">Show the folder in the Finder</button>', f'The newest backup is from today at 2:10 PM. If you moved the database yourself, put it back and <button style="{LINK}">try again</button>.', True), True)

# ------------------------------------------------ The menu in the Mac's menu bar
def MenuBar():
    p = Page()
    item = lambda t, right="", on=False, off=False: f'<span role="menuitem" style="display: flex; align-items: center; justify-content: space-between; height: 24px; padding: 0 10px; border-radius: 5px; {"background: var(--acc); color: var(--onacc)" if on else MUT if off else ""}">{t}<span style="{"" if on else MUT}">{right}</span></span>'
    rule = '<span style="display: block; margin: 5px 10px; border-top: 1px solid var(--line)"></span>'
    menu = f'<span role="menu" aria-label="Nonlinear" style="position: absolute; z-index: 3; top: 29px; right: 0; width: 230px; box-sizing: border-box; padding: 5px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); color: var(--ink); box-shadow: 0 10px 30px rgba(10, 14, 20, .24); font-weight: 400">{item("7 agents are working", off=True)}{rule}{item("Waiting on you", "4", on=True)}{item("New issue")}{item("Open Nonlinear")}{rule}{item("Quit Nonlinear", "⌘Q")}</span>'
    menubar, app, dock, _ = desktop(p, menu)
    return wrap("The menu in the menu bar", app + dock + menubar, p, 960, 640, WINDOW + "; background: var(--sel)")
def Quit():
    p = Page()
    menubar, app, dock, face = desktop(p)
    ask = f'<div role="alertdialog" aria-label="Quit Nonlinear?" style="position: absolute; left: 50%; top: 170px; transform: translateX(-50%); width: 400px; box-sizing: border-box; padding: 22px 22px 20px; border: 1px solid var(--line); border-radius: 14px; background: var(--card); --ko: var(--card); box-shadow: 0 24px 64px rgba(10, 14, 20, .32); display: flex; gap: 16px">{face(48)}<div style="flex: 1"><h2 style="margin: 0; font-size: 17px; font-weight: 700">Quit Nonlinear?</h2><p style="margin: 6px 0 17px; line-height: 1.5">7 agents are working. They can go on, but Nonlinear can’t answer them until you open it again.</p><div style="display: flex; justify-content: flex-end; gap: 8px"><button style="{SEC}">Quit</button><button style="{PRIM}">Keep it open</button></div></div></div>'
    return wrap("Quit Nonlinear?", app + dock + menubar + ask, p, 960, 640, WINDOW + "; background: var(--sel)")

# name: (title on the canvas, how it is drawn, small)
D = [
 [("Preferences", "Preferences", Preferences, False), ("PreferencesLook", "Preferences: how it looks", PreferencesLook, False), ("PreferencesLookDark", "Preferences: how it looks, dark", dark("PreferencesLook", "Preferences: how it looks, dark"), False), ("PreferencesSmall", "Preferences, smallest window", lambda: Preferences(True), True)],
 [("TellMe", "Before the Mac asks whether Nonlinear may tell you something", TellMe, False), ("TellMeOff", "The Mac took it for a no", TellMeOff, False), ("PreferencesUnasked", "Preferences, after “Not now”: the Mac hasn’t asked yet", lambda: Preferences(mac="unasked"), False), ("PreferencesOff", "Preferences, while notices are turned off in the Mac’s settings", lambda: Preferences(mac="off"), False), ("TellMeDark", "Before the Mac asks, dark", dark("TellMe", "Before the Mac asks, dark"), False), ("TellMeSmall", "Before the Mac asks, smallest window", lambda: TellMe(True), True)],
 [("Backups", "Backups", Backups, False), ("BackupsTrouble", "Backups: the last one didn’t work", lambda: Backups(trouble=True), False), ("LookInside", "Looking inside a backup", LookInside, False), ("GoBack", "Going back to a backup", GoBack, False), ("LookInsideDark", "Looking inside a backup, dark", dark("LookInside", "Looking inside a backup, dark"), False),
  ("BackupsSmall", "Backups, smallest window", lambda: Backups(True), True), ("LookInsideSmall", "Looking inside a backup, smallest window", lambda: LookInside(True), True)],
 [("BarTest", "The bar of a test copy", BarTest, False), ("BarPractice", "The bar of Practice", BarPractice, False)],
 [("BoardEmpty", "An empty board, on the first day", BoardEmpty, False), ("InboxEmpty", "An empty Inbox", InboxEmpty, False), ("WaitingEmpty", "Nothing waits for you", WaitingEmpty, False), ("SearchEmpty", "Search finds nothing", SearchEmpty, False), ("BoardEmptyDark", "An empty board, dark", dark("BoardEmpty", "An empty board, dark"), False),
  ("BoardEmptySmall", "An empty board, smallest window", lambda: BoardEmpty(True), True), ("SearchEmptySmall", "Search finds nothing, smallest window", lambda: SearchEmpty(True), True)],
 [("Stopped", "Nonlinear stopped, and what to do", Stopped, False), ("StoppedDark", "Nonlinear stopped, dark", dark("Stopped", "Nonlinear stopped, dark"), False), ("StoppedMissing", "Nonlinear can’t start: its database is missing, smallest window", StoppedMissing, True)],
 [("MenuBar", "The menu in the Mac’s menu bar", MenuBar, True), ("Quit", "Quitting while agents work", Quit, True)],
]
