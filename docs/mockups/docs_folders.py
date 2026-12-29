"""Stage 7, folders of your Mac in Docs: adding one with its two questions, looking through it, a note, a file as text, and what Nonlinear changed there.
The folder is the one of `FolderFound` in finding.py, which has its settings."""
from kit import *
from accounts import MONO, QUIET
from chats import SMALL, UL, purpose
from daily import CARET, page
from docs_pages import H3_, P_, article, box, boxes, state
from routing import card, column, fold, intro, radiogroup, told
from screens import MUT
from teams import more
from together import find
from workbench import UNSAVED, across, area, filehead, savebar, sheet_, typed

NAME, PATH, NOTES = "Notes", "~/Documents/Notes", 148  # as in FolderFound
NOTE, TEXT = "Ideas for the phone", "count-words.js"
IN = "Work"  # the folder in it that is open. Not "Nonlinear", which is the program

# ------------------------------------------------ The frame
def crumbs(p, *steps, right=""):
    """Where you are in Docs. The last step is the open one."""
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 14)}</span>'
    way = step.join([f'<a href="AllDocs.dc.html" style="{MUT}">Docs</a>', *(f'<span style="{MUT}">{s}</span>' for s in steps[:-1]), f'<h1 style="margin: 0; font-size: 14px; font-weight: 600; white-space: nowrap">{steps[-1]}</h1>'])
    return f'<header style="flex: none; display: flex; align-items: center; gap: 8px; height: 52px; box-sizing: border-box; padding: 0 12px 0 18px; border-bottom: 1px solid var(--line)">{way}<span style="flex: 1"></span>{right}</header>'
CHANGED = "What Nonlinear changed here"
def acts(p, *names): return "".join(f'<button style="{SEC}; height: 30px">{n}</button>' for n in names) + more(p)
INSIDE = [("file", NOTE), ("file", "What I told the others"), ("file", "Colors"), ("table", "costs.csv"), ("text", TEXT), ("proof", "old-logo.png"), ("key", "keys.env")]
def folders(p, on="", unfolded=False):
    """The folder at the left, opened step by step. `unfolded`: with what lies in the one folder."""
    def r(ic, t, d=0, turn=None):
        sel = t == on
        lead = "" if turn is None else f'<span style="flex: none; width: 13px; display: flex; {MUT}{"; transform: rotate(90deg)" if turn else ""}">{p.ic("chevron", 12)}</span>'
        return f'<a {"aria-current=\"page\" " if sel else ""}style="display: flex; align-items: center; gap: 8px; min-height: 32px; box-sizing: border-box; padding: 4px 10px 4px {10 + d * 21}px; border-radius: 7px; line-height: 1.3; {"background: var(--sel); --ko: var(--sel); font-weight: 600" if sel else ""}">{lead}{p.ic(ic)}<span style="flex: 1; min-width: 0">{t}</span></a>'
    inner = "".join(r(ic, t, 1) for ic, t in INSIDE) if unfolded else ""
    rows = r("folder", "Daily", 0, False) + r("folder", IN, 0, unfolded) + inner + r("folder", "Reading", 0, False) + r("folder", "Recipes", 0, False) + r("file", "Read me first", 0)
    foot = f'<div style="margin-top: auto; padding: 0 10px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start"><button style="{SEC}">{p.ic("plus", 16)}New note</button><button style="{SEC}">{p.ic("folder", 16)}Add a folder…</button></div>'
    return f'<section aria-label="{NAME}" style="--ko: var(--panel); flex: 0 0 262px; box-sizing: border-box; padding: 14px 10px; border-right: 1px solid var(--line); display: flex; flex-direction: column; gap: 12px"><div style="padding: 0 4px">{find("Find by name", 234)}</div><div>{rows}</div>{foot}</section>'
def frame(title, p, head, body, small=False, mode="Light"): return page(title, p, sidebar(p, "alldocs", small) + main(head + body), small, mode=mode)

# ------------------------------------------------ 1. Adding one: two questions, and "no" is chosen for both
def titled(p, name, sub, right=""):
    return f'<div style="display: flex; align-items: center; gap: 14px; margin-bottom: 24px"><span style="width: 44px; height: 44px; display: grid; place-items: center; border-radius: 11px; background: var(--soft); color: var(--acc)">{p.ic("folder", 24)}</span><div style="flex: 1; min-width: 0; line-height: 1.35"><h2 style="margin: 0; font-size: 21px; font-weight: 700">{name}</h2>{sub}</div>{right}</div>'
def DocsFolderAdd(small=False, mode="Light"):
    p = Page()
    quiet = lambda t: f'<span style="{SMALL}; {MUT}">{t}</span>'
    top_ = titled(p, NAME, f'<span style="{MONO}; {MUT}">{PATH}</span>{quiet(f" · {NOTES} notes")}', f'<button style="{SEC}">Choose another…</button>')
    ask = lambda t: f'<h3 style="margin: 0 0 9px; font-size: 16px; font-weight: 700">{t}</h3>'
    off = lambda html: html.replace('<div style="', f'<div aria-disabled="true" style="{MUT}; ', 1)
    write = radiogroup("May Nonlinear write here?", purpose(True, "Only look", "You read your notes here. No file is changed, and Nonlinear keeps no copy."), purpose(False, "Read and write", "Before a file is changed, Nonlinear keeps it as it was. You can always put it back."), side=True)
    see = radiogroup("May agents see it?", purpose(True, "No", "For an agent, this folder isn’t there."), purpose(False, "They can read it", "What an agent reads goes to the company behind it."), off(purpose(False, "They can read and write", "First let Nonlinear write here.")), side=True).replace("1fr 1fr", "1fr 1fr 1fr")
    go = f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><button style="{PRIM}">Add this folder</button><button style="{QUIET}">Cancel</button><span style="flex: 1; text-align: right; {SMALL}; {MUT}">You can change all of this later.</span></div>'
    rest = f'<div style="margin-top: 18px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{fold(p, "More options", 2, "Which project it belongs to, and hidden files. You don’t need these.")}</div>'
    body = column(top_ + f'<section style="margin-bottom: 22px">{ask("May Nonlinear write here?")}{write}</section><section>{ask("May agents see it?")}{see}</section>' + rest + go, small, 780)
    return frame("Adding a folder", p, crumbs(p, "Folders", "Add a folder"), body, small, mode)

# ------------------------------------------------ 2. Looking through it
def DocsFolder(small=False, mode="Light"):
    p = Page()
    cols = "display: grid; grid-template-columns: minmax(0, 1fr) 210px 150px; align-items: center; gap: 16px; padding: 0 16px"
    head_ = f'<li style="{cols}; min-height: 34px; background: var(--well); --ko: var(--well); {SMALL}; font-weight: 600"><span>Name</span><span>What it is</span><span>Last change</span></li>'
    def r(ic, name, what, when):
        return f'<li style="{cols}; min-height: 46px; border-top: 1px solid var(--line)"><a style="display: flex; align-items: center; gap: 11px; min-width: 0; font-weight: 600">{p.ic(ic, 20)}{name}</a><span style="{MUT}">{what}</span><span style="{MUT}">{when}</span></li>'
    rows = [head_, r("file", NOTE, "Note", "Today, 2:51 PM"), r("file", "What I told the others", "Note", "Yesterday"), r("file", "Colors", "Note", "December 12"), r("table", "costs.csv", "Table, 14 rows", "Today, 11:02 AM"),
            r("text", TEXT, "Text", "November 30"), r("proof", "old-logo.png", "Picture", "November 2"), r("key", "keys.env", "May hold passwords", "October 19")]
    who = f'<p style="display: flex; align-items: center; gap: 9px; margin: 0 0 14px; line-height: 1.45"><span style="flex: 1"><strong>Nonlinear can write here.</strong> Agents don’t see this folder.</span><a href="FolderFound.dc.html" style="font-weight: 600; color: var(--acc)">Settings of this folder</a></p>'
    foot = f'<p style="margin: 10px 2px 0; {SMALL}; line-height: 1.5; {MUT}">Of a file that may hold passwords, you see only the name.</p>'
    title_ = '<h2 style="margin: 0 0 6px; font-size: 21px; line-height: 1.3; font-weight: 700">' + IN + "</h2>"
    body = across(folders(p, IN), column(title_ + who + card(rows, IN) + foot, small, 820))
    return frame("Looking through a folder", p, crumbs(p, "Folders", NAME, IN, right=acts(p, CHANGED, "Show in Finder")), body, small, mode)

# ------------------------------------------------ 3. A note
def DocsFolderNote(small=False, mode="Light"):
    """The page editor, on a file."""
    p = Page()
    fact = lambda k, v: f'<div style="display: flex; min-height: 26px; align-items: center"><span style="flex: none; width: 92px; {MUT}">{k}</span>{v}</div>'
    facts = f'<div aria-label="Properties" style="margin: 0 0 18px; padding: 7px 16px; border: 1px solid var(--line); border-radius: 9px; font-size: 14px">{fact("tags", "phone, ideas")}{fact("created", "November 30")}</div>'
    link = '<span style="font-weight: 500; color: var(--acc); text-decoration: underline; text-underline-offset: 3px">Colors</span>'
    text = facts + P_("What I want to do from the couch, without opening the Mac.") + H3_("First") + boxes(box(p, "Answer a question of an agent", True), box(p, "See who is stuck", True), box(p, "Write down an idea by talking"))
    text += H3_("Later") + P_(f"It should look like the Mac, see {link}. The list of issues can stay short: only what waits on me.") + P_(f"On the locked screen it says who asks, and never what.{CARET}")
    art = article(p, NOTE, state(p, "Saved in the file", "--mut", "check"), text, small=small).replace("Your page", "Your note").replace("About this page", "About this note")
    foot = savebar(p, f'<span>This is the file <strong style="color: var(--ink)">{NOTE}.md</strong>. It is saved 2 seconds after you stop.</span>', "Obsidian and other programs see each change, and Nonlinear sees theirs.")
    return frame("A note in a folder", p, crumbs(p, "Folders", NAME, IN, NOTE, right=acts(p, "Show in Finder")), across(folders(p, NOTE, True), area(f'<div style="flex: 1; min-height: 0; display: flex; overflow: hidden">{art}</div>', foot)), small, mode)

# ------------------------------------------------ 4. A file as text
CODE = [(1, " ", "// How many words does each note have?"), (2, " ", 'import { readdir, readFile } from "node:fs/promises"'), (3, " ", ""), (4, " ", 'const folder = "Daily"'), (5, "you", "const least = 200"), (6, " ", ""),
        (7, " ", "for (const name of await readdir(folder)) {"), (8, " ", '  const text = await readFile(folder + "/" + name, "utf8")'), (9, " ", '  const words = text.split(" ").length'), (10, "you", "  if (words >= least) {"), (11, "you", "    console.log(name, words)"), (12, "you", "  }"), (13, " ", "}")]
def DocsFolderText(small=False, mode="Light"):
    p = Page()
    right = f'<button style="{QUIET}; height: 30px; {SMALL}">{p.ic("undo", 15)}&nbsp; Undo</button><button style="{SEC}; height: 30px">Open in…</button><button style="{PRIM}; height: 30px">Save <span style="font-weight: 500">⌘S</span></button>'
    unsaved = f'<span style="display: inline-flex; align-items: center; gap: 7px">{UNSAVED}Not saved yet</span>'
    body = area(filehead(p, TEXT, right=right, about=unsaved), sheet_(typed(CODE, {}, 11, CARET)), savebar(p, f'{p.ic("check", 15)}What you write is kept as a draft, even if the Mac loses power.', "Notes save by themselves. Other files wait for ⌘S."))
    return frame("A file as text", p, crumbs(p, "Folders", NAME, IN, TEXT, right=acts(p, "Show in Finder")), across(folders(p, TEXT, True), body), small, mode)

# ------------------------------------------------ 5. What Nonlinear changed there, and the way back
WAY = [("Today", [(True, "file", NOTE, "You added 2 lines", "2:51 PM"), (False, "table", "costs.csv", "You changed 1 row", "11:02 AM"), (True, "file", "Colors", "You gave it this name. It was “Colours”", "10:40 AM")]),
       ("Yesterday", [(False, "file", "Old list", "You put it in the Mac’s trash", "6:15 PM"), (False, "file", "What I told the others", "You ticked 3 boxes", "5:02 PM")])]
def DocsFolderBack(small=False, mode="Light"):
    p = Page()
    def r(on, ic, name, did, when, first):
        look = "background: var(--soft); --ko: var(--soft)" if on else ""
        return f'<li style="display: flex; align-items: center; gap: 13px; min-height: 56px; padding: 0 16px{"" if first else "; border-top: 1px solid var(--line)"}; {look}">{tick(p, on, 17)}{p.ic(ic, 20)}<span style="flex: 1; min-width: 0; line-height: 1.35"><strong>{name}</strong><br><span style="{SMALL}; {MUT}">{did}</span></span><span style="width: 74px; {SMALL}; {MUT}">{when}</span><button style="border: 0; padding: 0; background: none; font-weight: 600; color: var(--acc)">Look</button></li>'
    days = "".join(f'<section style="margin-bottom: 20px"><h3 style="margin: 0 0 7px; {SMALL}; font-weight: 600; {MUT}">{day}</h3>{card([r(*x, i == 0) for i, x in enumerate(xs)], day)}</section>' for day, xs in WAY)
    n = sum(on for _, xs in WAY for on, *_ in xs)
    title_ = f'<h2 style="margin: 0 0 6px; font-size: 21px; line-height: 1.3; font-weight: 700">{CHANGED}</h2>'
    go = f'<div style="display: flex; align-items: center; gap: 12px"><button style="{PRIM}">{p.ic("undo", 16)}Put {n} back as they were</button><span style="{MUT}">Putting one back is on this list, too, so you can undo it.</span></div>'
    body = across(folders(p), column(title_ + intro("Before each change, Nonlinear kept the file as it was.", small) + days + go, small, 720))
    return frame("What Nonlinear changed in a folder", p, crumbs(p, "Folders", NAME, CHANGED, right=acts(p, "Show in Finder")), body, small, mode)

# name: (title on the canvas, how it is drawn, small)
DF = [
 [("DocsFolderAdd", "Adding a folder", DocsFolderAdd, False), ("DocsFolder", "Looking through a folder", DocsFolder, False), ("DocsFolderNote", "A note in a folder", DocsFolderNote, False)],
 [("DocsFolderText", "A file as text", DocsFolderText, False), ("DocsFolderBack", "What Nonlinear changed in a folder", DocsFolderBack, False)],
]
DF = [[(name, title_, told(draw), small) for name, title_, draw, small in row] for row in DF]
