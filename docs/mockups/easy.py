"""Easy first, on the approved page Preferences: what most people set is in sight, and each section folds the rest under its own line."""
from kit import *
from accounts import MONO
from chats import SMALL
from daily import CARET, boardmain, page, switch
from rest import column, prefhead, saved
from routing import B, changed, fold, info, told
from screens import MUT
from teams import form, write

# ------------------------------------------------ What is in sight, and what is folded
# The nine notices of the approved page, in its order: name, how it is at first, in sight
TELL = [("An agent asks me something", True, True), ("Somebody finished an issue", False, False), ("An agent is stuck", True, True), ("A pull request is merged", False, False), ("Something needs my check", True, True),
        ("Work was sent back", False, False), ("Nonlinear itself has trouble", True, False), ("An issue needs somebody", False, False), ("An agent passed on my answer", False, False)]
SEEN = ["Your name", "Start by itself"] + [t for t, _, sight in TELL if sight]
FOLDED = {"This Mac": ["Where the command non is"], "Tell me on the Mac": [t for t, _, sight in TELL if not sight]}
assert len(SEEN) == 5 and sum(map(len, FOLDED.values())) == 7, "Five settings are in sight on this page, and seven are folded."
FLIPPED = ("A pull request is merged", "Nonlinear itself has trouble")  # what somebody has changed in the drawing with "2 changed"
assert set(FLIPPED) <= set(FOLDED["Tell me on the Mac"])

def notice(t, on, open_=""): return f'<span style="display: flex; align-items: center">{switch(on, t)}{info(t, open_)}</span>'
def two(items): return f'<div style="display: grid; grid-template-columns: 1fr 1fr; margin-left: -6px">{"".join(items)}</div>'
def body(p, small=False, open_=False, flipped=()):
    """`open_`: both folded lines are open. `flipped`: the notices that aren't as they were at first."""
    now = lambda t, first: first != (t in flipped)
    rest = [(t, now(t, first)) for t, first, sight in TELL if not sight]
    on = [t for t, is_on in rest if is_on]
    differ = sum(t in flipped for t, _ in rest)
    # A setting that is on never hides: the line names it.
    says_ = (f"On: {', '.join(on)}. " if on else "") + "You don’t need these."
    line = fold(p, "More options", len(rest), says_, changed(differ) if differ else "", open_, pad=0)
    more = f'<div style="margin-top: 2px">{two([notice(t, is_on, "left: -4px; top: 30px" if t == "An issue needs somebody" else "") for t, is_on in rest])}</div>' if open_ else ""
    tell = two([notice(t, first) for t, first, sight in TELL if sight]) + f'<p style="margin: 5px 0 2px; {SMALL}; line-height: 1.4; {MUT}">Inbox and Waiting on you show all of it in any case.</p>' + line + more
    non = f'<div style="padding: 2px 0 4px 23px"><p style="margin: 0 0 6px; {B}">The command non</p><div style="display: flex; align-items: center; gap: 12px"><span style="{MONO}">~/.local/bin/non</span><span style="display: flex; align-items: center; gap: 6px; {SMALL}; {MUT}">{p.st("done", 16)}It works</span><button style="{SEC}; margin-left: auto">Put it somewhere else…</button></div><p style="margin: 5px 0 0; {SMALL}; line-height: 1.4; {MUT}">Your agents talk to Nonlinear with it.</p></div>' if open_ else ""
    mac = f'<div style="margin-left: -6px">{switch(False, "Start by itself when you log in")}</div><p style="margin: 5px 0 2px; {SMALL}; line-height: 1.4; {MUT}">Then your agents can use it before you open it.</p>' + fold(p, "More options", len(FOLDED["This Mac"]), "Where the command non is. You don’t need this.", open_=open_, pad=0) + non
    lines = [form("Your name", write("Fred", "300px"), small, "Your agents call you this.", first=True), form("This Mac", mac, small, top_=True), form("Tell me on the Mac", tell, small, top_=True)]
    return sidebar(p, "prefs", small) + main(prefhead("general", saved(p)) + column("".join(lines), small))
def PreferencesEasy(small=False, open_=False, flipped=(), mode="Light"):
    p = Page()
    name = "Preferences, with what is folded open" if open_ else "Preferences, with 2 changed in what is folded" if flipped else "Preferences, easy first"
    return page(name, p, body(p, small, open_, flipped), small, mode=mode)

# ------------------------------------------------ The command menu finds what is folded
def CommandSetting():
    """Whoever types a word of a folded setting finds it. Enter opens its page, with the line open and the setting marked."""
    p = Page()
    found = FLIPPED[0]
    word = "merged"
    assert word in found
    hit = f'<span style="font-weight: 700; text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; text-decoration-color: var(--acc)">{word}</span>'
    line = lambda lead, t, right="", on=False: menuline(f'<span style="width: 20px; display: flex; justify-content: center">{lead}</span>', t, right, on)
    group = lambda t, lines: f'<section style="padding: 0 6px 6px"><h3 style="margin: 0; padding: 8px 9px 5px; {SMALL}; font-weight: 500; {MUT}">{t}</h3>{"".join(lines)}</section>'
    where = f'<span style="display: flex; align-items: center; gap: 12px; {SMALL}"><span style="{MUT}">Preferences, under More options</span><span style="{B}">Off</span></span>'
    groups = group("Settings", [line(p.ic("display", 17), f'Tell me on the Mac: {found.replace(word, hit)}', where, True)])
    groups += group("Not there?", [line(p.ic("search", 17), f"Search everything for “{word}”", f'<span style="{SMALL}; {MUT}">Comments, files, shared brain</span>'), line(p.ic("write", 17), f"New issue called “{word}”")])
    foot = lambda k, t: f'<span style="display: inline-flex; align-items: center; gap: 7px">{kbd(*k)}{t}</span>'
    menu = dialog("Command menu", 620, f'''<div style="display: flex; align-items: center; gap: 11px; height: 54px; padding: 0 14px 0 17px; border-bottom: 1px solid var(--line); font-size: 17px">{p.ic("search", 19, MUT)}<span style="flex: 1">{word}{CARET}</span>{kbd("Esc")}</div>
<div>{groups}</div>
<div style="display: flex; gap: 20px; padding: 9px 15px; border-top: 1px solid var(--line); {SMALL}; {MUT}">{foot("↑↓", "Choose")}{foot(["Enter"], "Open it where it is set")}<span style="margin-left: auto">{foot("?", "All shortcuts")}</span></div>''')
    return page("The command menu finds a folded setting", p, boardmain(p) + veil(menu, 104))

# name: (title on the canvas, how it is drawn, small)
V = [[("PreferencesEasy", "Preferences, easy first", PreferencesEasy, False), ("PreferencesEasyOpen", "Preferences, with what is folded open", lambda: PreferencesEasy(open_=True), False), ("PreferencesEasyChanged", "Preferences, with 2 changed in what is folded", lambda: PreferencesEasy(flipped=FLIPPED), False),
      ("CommandSetting", "The command menu finds a folded setting", CommandSetting, False), ("PreferencesEasyDark", "Preferences, easy first, dark", lambda: PreferencesEasy(mode="Dark"), False), ("PreferencesEasySmall", "Preferences, easy first, small window", lambda: PreferencesEasy(True), True)]]
# Every drawing here goes through `told`, which gives the little i what it needs to stay closed until somebody asks.
V = [[(name, title_, told(draw), small) for name, title_, draw, small in row] for row in V]
