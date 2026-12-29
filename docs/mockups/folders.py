"""A name that stands in a file of a folder (set folders1). Such a file can come along with somebody else's
project, so the owner is asked once for each new folder and name: under "Waiting on you", with two answers.
What was answered stands in Crew and accounts, Who is there, Names in folders. And the notice on the Mac."""
import re
from kit import *
import settings_list  # it brings the texts for the little i along, in their order
from accounts import MONO
from board import link
from chats import SMALL, UL
from daily import page
from keys import rad
from needs_you import desktop
from rest import saved
from rooms import stopmark
from routing import B, INFO, flip, column, info, intro, named, told
from screens import MUT, top
from settings_list import crew_who_body, settings_frame
from waiting import body_, choice, note, one, opened, ours, part, waits

# ------------------------------------------------ What all of these drawings say
FOLDER_INFO = {
 "Ask once for each new folder": "Somebody else’s project can bring a file along that names one of your agents. So you are asked before that name counts. Turned off, it counts at once. Where you said No, it stays No.",
 "Every worktree": "A worktree is one more folder with the files of the same project. Git makes it, so that two agents can work side by side. With the same name in its file, your answer counts there too.",
}
assert all(len(t) <= 240 for t in FOLDER_INFO.values()), [k for k, t in FOLDER_INFO.items() if len(t) > 240]
def _told(draw):
    """The texts are there only while a drawing of this file is made. An i is numbered by its place, and the other drawings keep theirs."""
    def run():
        INFO.update(FOLDER_INFO)
        try: return draw()
        finally:
            for t in FOLDER_INFO: del INFO[t]
    return told(run)

# name in the file, the whole path, whether git keeps it, what was answered (None: not yet), when it was asked, when it was answered.
# As the server gives it. Nobody of these is on shift where it is asked: whoever is, is never asked about.
OWN = ("Bobbin", "/Users/fred/Documents/Projects for others/2026/Winter catalogue/shop-website/.worktrees/new-front-page", True)
SENT = ("Madder", "/Users/fred/Downloads/label-printer", False)
LISTED = [("Niddy", "/Users/fred/Code/garden-planner", True, None, "2 min ago"), (*OWN, True, "today at 2:24 PM"), (*SENT, False, "today at 2:25 PM"),
          ("Romney", "/Users/fred/Code/recipe-box", True, True, "December 14"), ("Madder", "/Users/fred/Desktop/from-the-workshop/exercise-3", False, False, "December 9")]
YES, NO = "Yes, that is them", "No"
ASKED = "Is this one of your agents?"

def path(t):
    """The whole path on a line of its own. It is never cut. It breaks behind a slash, and inside of a name only if that is longer than the line."""
    names = re.findall(r"[^/]*/|[^/]+$", t)
    return f'<span style="display: block; {MONO}; line-height: 1.5; overflow-wrap: anywhere">{"".join(f"<span style=\"display: inline-block; max-width: 100%; white-space: pre-wrap\">{n}</span>" for n in names)}</span>'
def goes_for(git): return named("This folder, and every worktree of its project", "Every worktree") if git else "This folder only"
def facts(folder, small=False):
    """The name and the folder, as they were found: each on its own, never inside of a sentence."""
    name, where, git = folder[:3]
    line = lambda k, v, first=False: f'<div{"" if first else f" style=\"margin-top: {4 if small else 10}px\""}><dt style="{SMALL}; {MUT}">{k}</dt><dd style="margin: 0">{v}</dd></div>'
    return (f'<dl style="flex: none; margin: 0; max-width: 640px; box-sizing: border-box; padding: {"7px 14px 9px" if small else "13px 18px 15px"}; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
            f'{line("Name in the file", f"<span style=\"font-size: 15px; font-weight: 700\">{name}</span>", True)}{line("Folder", path(where))}{line("Your answer counts for", goes_for(git))}</dl>')

# ------------------------------------------------ The question
def row(p, folder, when, on=False, over=False):
    """How it stands in the list: which name and which folder, beside each other."""
    name, where = folder[:2]
    which = f'<span style="display: flex; align-items: center; gap: 12px; margin-top: 2px; {SMALL}; {MUT}"><span style="flex: none">{name}</span><span style="min-width: 0; display: flex; align-items: center; gap: 5px">{p.ic("folder", 14)}<span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{where.rsplit("/", 1)[1]}</span></span></span>'
    return one(ours(32), "Nonlinear", when, ASKED, on, which + (f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">You: “{over}”</span>' if over else ""), bool(over), link("FolderAnswered" if over else "FolderAsk" if folder == OWN else "FolderAskTwo"))
def frame(p, new, right, small=False, on=""):
    """The page "Waiting on you". `new`: (place, line) of each question about a folder, among those to answer."""
    listed = waits(p, on, small)
    before, rest = listed.split('To answer <span style="font-weight: 400">3</span></h2>')
    lines, after = rest.split("</section>", 1)
    lines = re.findall(r"<a .*?</a>", lines, re.S)
    for at, line in new: lines.insert(at, line)
    n = 4 + len(new)
    side = sidebar(p, "waiting", small).replace('text-align: center">4</span>', f'text-align: center">{n}</span>', 1)
    return side + main(top("Waiting on you", f"{n} things, the oldest since yesterday") + f'<div style="flex: 1; min-height: 0; display: flex">{before}To answer <span style="font-weight: 400">{len(lines)}</span></h2>{"".join(lines)}</section>{after}{right}</div>')
def meanwhile(p, small=False):
    """What the agent there can do until then, and what it can't."""
    line = lambda ic, c, t: f'<li style="display: flex; gap: 8px; margin-top: 3px"><span style="display: flex; padding-top: 1px; color: var({c})">{p.ic(ic, 17)}</span><span>{t}</span></li>'
    return f'<section style="flex: none; max-width: 640px; {SMALL}; line-height: 1.5"><h3 style="margin: 0; font-size: 13px; font-weight: 700">Until you answer</h3><ul style="{UL}">{line("check", "--done", "The agent can look at everything in Nonlinear.")}{line("blocked", "--mut", "It can’t claim an issue or change anything in Nonlinear.")}</ul></section>'
WHY = "An agent has started in a new folder, and a file there says who it is. Such a file can come along with somebody else’s project. So Nonlinear asks you once."
def asking(p, folder, small=False):
    ways = f'<div style="flex: none; max-width: 640px; display: flex; flex-direction: column; gap: {8 if small else 9}px">{choice(YES, "The agent goes on under this name by itself.")}{choice(NO, "Nobody works under this name in this folder.")}</div>'
    if small: ways = ways.replace("flex-direction: column; gap: 8px", "gap: 8px").replace('<button style="', '<button style="flex: 1; min-width: 0; ').replace("padding: 14px 16px", "padding: 8px 13px 9px")  # beside each other, so that both are in sight below a long path
    last = "" if small else note("You can change your answer at any time, under Crew and accounts.")
    return opened(p, small, ours(44 if small else 52), "Nonlinear asks you something", "", ASKED, [body_(WHY), facts(folder, small), ways, meanwhile(p, small), last])
def FolderAsk(small=False, mode="Light"):
    p = Page()
    return page("Waiting on you: a name in a new folder", p, frame(p, [(0, row(p, OWN, "2 min", True))], asking(p, OWN, small), small), small, mode=mode)
def FolderAskTwo():
    """Two of them among the others. The one that is open has no git, so nothing is said about worktrees."""
    p = Page()
    return page("Waiting on you: two names in new folders", p, frame(p, [(0, row(p, OWN, "2 min")), (2, row(p, SENT, "19 min", True))], asking(p, SENT)))

# ------------------------------------------------ After the answer
def answered(p, folder, answer, when, means):
    """What stands there once it is answered. It looks like every question that is over, and "Answer it again" shows the two answers once more."""
    quote = f'<div style="flex: none; max-width: 640px; box-sizing: border-box; padding: 14px 18px 15px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)"><p style="margin: 0; {SMALL}; {MUT}">You answered {when}</p><p style="margin: 4px 0 0; font-size: 17px; line-height: 1.45; font-weight: 600">“{answer}”</p></div>'
    acts = f'<div style="flex: none; display: flex; flex-wrap: wrap; gap: 8px"><button style="{SEC}">Answer it again</button><a href="FolderSettings.dc.html" style="{SEC}; box-sizing: border-box">{p.ic("folder", 16)}All folders</a></div>'
    return opened(p, False, ours(52), "Nonlinear asked you this", "", ASKED, [body_(means), quote, facts(folder), acts, note("You can change your answer here at any time. All folders and what you said are under Crew and accounts, Who is there.")])
def FolderAnswered(mode="Light"):
    """After a yes and after a no, side by side."""
    p = Page()
    def side(head, folder, answer, when, means):
        line = row(p, folder, when.split("at ")[1], over=answer)
        return (f'<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px"><h2 style="margin: 0; padding: 0 2px; font-size: 16px; font-weight: 700">{head}</h2>'
                f'<div style="flex: 1; border: 1px solid var(--line); border-radius: 10px; background: var(--panel); --ko: var(--panel); overflow: hidden; display: flex; flex-direction: column"><div style="flex: none; padding: 12px 32px 10px; border-bottom: 1px solid var(--line)">{part("Over", [line], False)}</div>{answered(p, folder, answer, when, means)}</div></section>')
    yes = side("After “Yes, that is them”", OWN, YES, "today at 2:24 PM", "The agent there goes on under this name by itself. You don’t have to do anything.")
    no = side("After “No”", SENT, NO, "today at 2:25 PM", "Nobody works under this name in this folder. The agent there can still look at everything in Nonlinear.")
    head = '<h1 style="margin: 0; font-size: 22px; line-height: 1.2; font-weight: 700">Waiting on you: what it says after your answer</h1>'
    return wrap("Waiting on you: a name in a folder, answered", f'<main style="flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 20px">{head}<div style="flex: 1; min-height: 0; display: flex; gap: 24px">{yes}{no}</div></main>', p, 1440, 900,
                "box-sizing: border-box; height: 100vh; overflow: hidden; padding: 28px 32px; display: flex; flex-direction: column", mode=mode)

# ------------------------------------------------ In the settings
def folderpage(p, inner, small):
    """Names in folders, one step behind "Who is there"."""
    way = f'<a href="FolderWay.dc.html" style="font-size: {16 if small else 17}px; {MUT}; white-space: nowrap">Who is there</a><span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span><h1 '
    html = settings_frame(p, "crew", "who", "Names in folders", column(inner, small, wide=692 if small else 820, pad=22), right=saved(p), small=small)
    return html.replace("<h1 ", way, 1)
def fifth(html):
    """One of the folders waits, so one thing more waits for you."""
    return html.replace('text-align: center">4</span>', 'text-align: center">5</span>', 1)
def asks_once(open_=""):
    name = "Ask once for each new folder"
    return f'<div style="display: flex; align-items: center; gap: 12px; min-height: 50px; padding: 0 14px 0 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)"><span style="flex: 1; min-width: 0; font-size: 15px; {B}">{named(name, open_=open_)}</span><span style="flex: none; margin-right: -6px">{flip(True, name)}</span></div>'
def listed(p, folder, first, small):
    """One folder with its answer. The switch at the right is the way to the other answer, and one press is enough."""
    name, where, git, counts, when = folder
    said = f'Asked {when} · <a href="FolderAsk.dc.html" style="{B}; color: var(--ask)">Waiting on you</a>' if counts is None else f"You answered {when}"
    too = "And every worktree of its project · " if git else ""
    return (f'<li style="display: flex; align-items: flex-start; gap: {11 if small else 13}px; padding: {"8px 12px 9px" if small else "11px 14px 12px 16px"}{"" if first else "; border-top: 1px solid var(--line)"}">{p.av(name, 28 if small else 30)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.4"><span style="display: block; font-size: 15px; font-weight: 700">{name}</span>{path(where)}<span style="display: block; margin-top: 1px; {SMALL}; {MUT}">{too}{said}</span></span>'
            f'<span style="flex: none; align-self: center">{rad(p, f"Is that {name}, in {where}?", {True: "Yes", False: "No", None: ""}[counts], "Yes", "No", pad=13)}</span></li>')
SAYS = "A file in a folder can name one of your agents. You decide in which folders that name counts."
def FolderSettings(small=False, mode="Light"):
    p = Page()
    head = f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: {14 if small else 22}px 0 {5 if small else 7}px; padding-right: {12 if small else 14}px"><h2 style="margin: 0; font-size: 15px; font-weight: 700">Folders</h2><span style="{SMALL}; {MUT}">Is that them?</span></div>'
    rows = f'<ul aria-label="Folders" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{"".join(listed(p, f, i == 0, small) for i, f in enumerate(LISTED))}</ul>'
    return page("Crew and accounts: names in folders", p, fifth(folderpage(p, intro(SAYS, small) + asks_once() + head + rows, small)), small, mode=mode)
def FolderSettingsEmpty():
    """Nothing asked yet. The little i is open here, so that one sees what it says."""
    p = Page()
    none = f'<section style="margin-top: 150px; text-align: center"><span style="display: flex; justify-content: center; margin-bottom: 8px">{p.ic("folder", 34, "color: var(--acc)")}</span><h2 style="margin: 0; font-size: 17px; font-weight: 700">No folders yet</h2><p style="margin: 5px auto 0; max-width: 46ch; line-height: 1.5; {MUT}; text-wrap: pretty">When Nonlinear asks you about a folder, it stands here with your answer. You can change it here later.</p></section>'
    return page("Crew and accounts: names in folders, none yet", p, folderpage(p, intro(SAYS) + asks_once("left: 0; top: 28px") + none, False))
def FolderWay():
    """Where one finds it: a card on "Who is there", like the one for the hooks on "AI accounts"."""
    p = Page()
    acts = f'<button style="{SEC}">{p.ic("pause", 15)}Pause all</button><a href="StopAll.dc.html" style="{SEC}; box-sizing: border-box">{stopmark()}Stop everything</a><a href="AgentAdd.dc.html" style="{PRIM}">{p.ic("plus", 15)}Add an agent</a>'
    way = (f'<section aria-label="Names in folders" style="margin-top: 14px; display: flex; align-items: center; gap: 12px; padding: 9px 14px 9px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
           f'<span style="display: flex; color: var(--acc)">{p.ic("folder", 19)}</span><h2 style="margin: 0; font-size: 15px; font-weight: 700">Names in folders</h2><span style="flex: 1; min-width: 0">Asks once for each new folder · {len(LISTED)} folders, 1 waits for you</span><a href="FolderSettings.dc.html" style="{SEC}; flex: none">Manage folders…</a></section>')
    before, more, after = crew_who_body(p).rpartition('<div style="margin-top: 14px; border: 1px solid var(--line)')
    assert more, "Who is there has changed: look where its card for the folders goes."
    return page("Crew and accounts: Who is there, with the way to the folders", p, fifth(settings_frame(p, "crew", "who", "Who is there", before + way + more + after, right=acts)))

# ------------------------------------------------ The notice on the Mac
def FolderNotice():
    """It can stand on a locked screen. So it names neither the folder nor the name."""
    p = Page()
    menubar, app, dock, face = desktop(p)
    five = lambda html: html.replace(">4</span>", ">5</span>").replace("</svg>4</span>", "</svg>5</span>")
    said = f'<div role="alert" style="position: absolute; right: 16px; top: 44px; width: 356px; box-sizing: border-box; padding: 13px 14px; border: 1px solid var(--line); border-radius: 18px; background: var(--card); box-shadow: 0 14px 40px rgba(10, 14, 20, .26); display: flex; align-items: center; gap: 12px">{face(40)}<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="display: flex; justify-content: space-between; gap: 10px"><strong>Nonlinear asks you something</strong><span style="{SMALL}; {MUT}">now</span></span><span>An agent has started in a new folder.</span></span></div>'
    return wrap("A notice on the Mac: a new folder", five(menubar) + app + said + five(dock), p, 960, 640, WINDOW + "; background: var(--sel)")

# name: (title on the canvas, how it is drawn, small)
FO = [
 [("FolderAsk", "Waiting on you: a name in a new folder", FolderAsk, False), ("FolderAskTwo", "Waiting on you: two of them among other questions", FolderAskTwo, False), ("FolderAnswered", "Waiting on you: after a yes, and after a no", FolderAnswered, False),
  ("FolderAskDark", "Waiting on you: a name in a new folder, dark", lambda: FolderAsk(mode="Dark"), False), ("FolderAskSmall", "Waiting on you: a name in a new folder, smallest window", lambda: FolderAsk(True), True)],
 [("FolderSettings", "Crew and accounts: names in folders", FolderSettings, False), ("FolderSettingsEmpty", "Names in folders: none yet, with the little i open", FolderSettingsEmpty, False), ("FolderWay", "Who is there: the way to the folders", FolderWay, False),
  ("FolderSettingsSmall", "Crew and accounts: names in folders, smallest window", lambda: FolderSettings(True), True), ("FolderNotice", "A notice on the Mac: a new folder", FolderNotice, True)],
]
FO = [[(name, title_, _told(draw), small) for name, title_, draw, small in r] for r in FO]
