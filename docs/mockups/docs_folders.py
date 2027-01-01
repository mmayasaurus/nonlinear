"""Stage 7, folders of your Mac in Docs: adding one with its two questions, looking through it, a note, a file as text, and what Nonlinear changed there.
The folder is the one of `FolderFound` in finding.py, which has its settings."""
from kit import *
from accounts import MONO, QUIET
from chats import SMALL, UL, purpose
from daily import CARET, DOWN, page
from docs_pages import H3_, P_, answers, article, box, boxes, dark_, panel, small_, state
from routing import card, column, fold, intro, radiogroup, told
from screens import MUT
from teams import more
from together import find, strip_
from workbench import UNSAVED, across, area, filehead, savebar, sheet_, typed

NAME, PATH, NOTES = "Notes", "~/Documents/Notes", 148  # as in FolderFound
NOTE, TEXT = "Ideas for the phone", "count-words.js"
KEYS = "keys.env"
IN = "Work"  # the folder in it that is open. Not "Nonlinear", which is the program

# ------------------------------------------------ The frame
def crumbs(p, *steps, right=""):
    """Where you are in Docs. The last step is the open one."""
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 14)}</span>'
    way = step.join([f'<a href="AllDocs.dc.html" style="{MUT}">Docs</a>', *(f'<span style="{MUT}">{s}</span>' for s in steps[:-1]), f'<h1 style="margin: 0; font-size: 14px; font-weight: 600; white-space: nowrap">{steps[-1]}</h1>'])
    return f'<header style="flex: none; display: flex; align-items: center; gap: 8px; height: 52px; box-sizing: border-box; padding: 0 12px 0 18px; border-bottom: 1px solid var(--line)">{way}<span style="flex: 1"></span>{right}</header>'
CHANGED = "What Nonlinear changed here"
def acts(p, *names): return "".join(f'<button style="{SEC}; height: 30px">{n}</button>' for n in names) + more(p)
INSIDE = [("file", NOTE), ("file", "What I told the others"), ("file", "Colors"), ("table", "costs.csv"), ("text", TEXT), ("proof", "old-logo.png"), ("key", KEYS)]
def folders(p, on="", unfolded=False, others=None):
    """The folder at the left, opened step by step. `unfolded`: with what lies in the one folder. `others`: another folder than Notes."""
    def r(ic, t, d=0, turn=None):
        sel = t == on
        lead = "" if turn is None else f'<span style="flex: none; width: 13px; display: flex; {MUT}{"; transform: rotate(90deg)" if turn else ""}">{p.ic("chevron", 12)}</span>'
        return f'<a {"aria-current=\"page\" " if sel else ""}style="display: flex; align-items: center; gap: 8px; min-height: 32px; box-sizing: border-box; padding: 4px 10px 4px {10 + d * 21}px; border-radius: 7px; line-height: 1.3; {"background: var(--sel); --ko: var(--sel); font-weight: 600" if sel else ""}">{lead}{p.ic(ic)}<span style="flex: 1; min-width: 0">{t}</span></a>'
    inner = "".join(r(ic, t, 1) for ic, t in INSIDE) if unfolded else ""
    rows = r("folder", "Daily", 0, False) + r("folder", IN, 0, unfolded) + inner + r("folder", "Reading", 0, False) + r("folder", "Recipes", 0, False) + r("file", "Read me first", 0)
    if others: rows = "".join(r(ic, t, 0, False if ic == "folder" else None) for ic, t in others)
    foot = f'<div style="margin-top: auto; padding: 0 10px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start"><button {"aria-disabled=\"true\" " if others else ""}style="{SEC}{"; opacity: .42" if others else ""}">{p.ic("plus", 16)}New note</button><button style="{SEC}">{p.ic("folder", 16)}Add a folder…</button></div>'
    return f'<section aria-label="{NAME}" style="--ko: var(--panel); flex: 0 0 262px; box-sizing: border-box; padding: 14px 10px; border-right: 1px solid var(--line); display: flex; flex-direction: column; gap: 12px"><div style="padding: 0 4px">{find("Find by name", 234)}</div><div>{rows}</div>{foot}</section>'
def parts(p, small, left, right): return across("" if small else left, right)  # in the smallest window the way at the top leads back to the list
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
    write = radiogroup("Nonlinear’s access to this folder", purpose(True, "Read only", "You read your notes here. No file is changed, and Nonlinear keeps no copy."), purpose(False, "Read and write", "Before a file is changed, Nonlinear keeps it as it was. You can always put it back."), side=True)
    see = radiogroup("May agents see it?", purpose(True, "No", "For an agent, this folder isn’t there."), purpose(False, "They can read it", "What an agent reads goes to the company behind it."), off(purpose(False, "They can read and write", "First let Nonlinear write here.")), side=True).replace("1fr 1fr", "1fr 1fr 1fr")
    go = f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 20px"><button style="{PRIM}">Add this folder</button><button style="{QUIET}">Cancel</button><span style="flex: 1; text-align: right; {SMALL}; {MUT}">You can change all of this later.</span></div>'
    rest = f'<div style="margin-top: 18px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{fold(p, "More options", 2, "Which project it belongs to, and hidden files. You don’t need these.")}</div>'
    body = column(top_ + f'<section style="margin-bottom: 22px">{ask("Nonlinear’s access to this folder")}{write}</section><section>{ask("May agents see it?")}{see}</section>' + rest + go, small, 780)
    return frame("Adding a folder", p, crumbs(p, "Folders", "Add a folder"), body, small, mode)

# ------------------------------------------------ 2. Looking through it
def DocsFolder(small=False, mode="Light"):
    p = Page()
    cols = "display: grid; grid-template-columns: minmax(0, 1fr) 210px 150px; align-items: center; gap: 16px; padding: 0 16px"
    head_ = f'<li style="{cols}; min-height: 34px; background: var(--well); --ko: var(--well); {SMALL}; font-weight: 600"><span>Name</span><span>What it is</span><span>Last change</span></li>'
    def r(ic, name, what, when, press=""):
        return f'<li style="{cols}; min-height: 46px; border-top: 1px solid var(--line)"><a style="display: flex; align-items: center; gap: 11px; min-width: 0; font-weight: 600">{p.ic(ic, 20)}{name}{press}</a><span style="{MUT}">{what}</span><span style="{MUT}">{when}</span></li>'
    rows = [head_, r("file", NOTE, "Note", "Today, 2:51 PM"), r("file", "What I told the others", "Note", "Yesterday"), r("file", "Colors", "Note", "December 12"), r("table", "costs.csv", "Table, 14 rows", "Today, 11:02 AM"),
            r("text", TEXT, "Text", "November 30"), r("proof", "old-logo.png", "Picture", "November 2"), r("key", KEYS, "May hold passwords", "October 19", f'<button style="margin-left: 8px; padding: 0; border: 0; background: none; font-weight: 600; color: var(--acc)">Show it anyway</button>')]
    who = f'<p style="display: flex; align-items: center; gap: 9px; margin: 0 0 14px; line-height: 1.45"><span style="flex: 1"><strong>Nonlinear can write here.</strong> Agents don’t see this folder.</span><a href="FolderFound.dc.html" style="font-weight: 600; color: var(--acc)">Settings of this folder</a></p>'
    foot = f'<p style="margin: 10px 2px 0; {SMALL}; line-height: 1.5; {MUT}">At first, only the name of a file that may hold passwords is shown. Agents don’t see it at all, unless you let them.</p>'
    title_ = '<h2 style="margin: 0 0 6px; font-size: 21px; line-height: 1.3; font-weight: 700">' + IN + "</h2>"
    body = parts(p, small, folders(p, IN), column(title_ + who + card(rows, IN) + foot, small, 820))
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
    art = article(p, NOTE, state(p, "Saved in the file", "--mut", "check"), text, small=small, edit=page_edit("you")).replace("Your page", "Your note").replace("About this page", "About this note")
    foot = savebar(p, f'<span>This is the file <strong style="color: var(--ink)">{NOTE}.md</strong>. It is saved 2 seconds after you stop.</span>', "" if small else "Obsidian and other programs see each change, and Nonlinear sees theirs.")
    return frame("A note in a folder", p, crumbs(p, "Folders", NAME, IN, NOTE, right=acts(p, "Show in Finder")), parts(p, small, folders(p, NOTE, True), area(f'<div style="flex: 1; min-height: 0; display: flex; overflow: hidden">{art}</div>', foot)), small, mode)

def open_in_button(p, has_issue=False):
    """The one Open in… menu: file apps first, then the second group with AI apps (gray with reason when no issue)."""
    btn = (
        f'<button aria-haspopup="menu" aria-expanded="true" style="{SEC}; height: 30px; '
        f'border-color: var(--acc); background: var(--sel); --ko: var(--sel)">Open in…{DOWN(p, 11)}</button>'
    )
    grp = lambda t, sub="": (
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 8px; '
        f'padding: 3px 9px 2px; {SMALL}; font-weight: 600; {MUT}">'
        f'<span>{t}</span>{f"<span style=\"font-weight: 400\">{sub}</span>" if sub else ""}</div>'
    )
    row = lambda ic, label, right="", on=False, off=False: (
        f'<div role="menuitem"{" aria-disabled=\"true\"" if off else ""} style="display: flex; align-items: center; gap: 8px; '
        f'height: 25px; padding: 0 9px; border-radius: 6px; font-size: 13px; '
        f'{"background: var(--sel); --ko: var(--sel); font-weight: 600" if on else MUT if off else "font-weight: 500"}">'
        f'{p.ic(ic, 15, MUT if off else "")}<span style="flex: 1; white-space: nowrap">{label}</span>'
        f'{f"<span style=\"{SMALL}; {MUT}; white-space: nowrap\">{right}</span>" if right else ""}</div>'
    )
    rule = '<div style="margin: 4px 7px; border-top: 1px solid var(--line)"></div>'
    reason = "" if has_issue else "No issue here"
    off = not has_issue
    menu = (
        f'<div role="menu" aria-label="Open in" style="{POP}; position: absolute; z-index: 4; right: 0; top: 34px; '
        f'width: 266px; padding: 5px; text-align: left">'
        f'{grp("Apps for files")}'
        f'{row("text", "Visual Studio Code", kbd("⌥", "⌘", "."), on=True)}'
        f'{row("file", "Terminal")}'
        f'{row("folder", "Finder")}'
        f'{rule}'
        f'{grp("AI apps", reason)}'
        f'{row("cloud", "Claude Code", "Needs an issue" if off else "", off=off)}'
        f'{row("cloud", "Codex", "Needs an issue" if off else "", off=off)}'
        f'{row("cloud", "Cursor", "Needs an issue" if off else "", off=off)}'
        f'{rule}'
        f'{row("same", "Copy for an agent", "Needs an issue" if off else "", off=off)}'
        f'</div>'
    )
    return f'<span style="position: relative; display: inline-flex">{btn}{menu}</span>'

# ------------------------------------------------ 4. A file as text
CODE = [(1, " ", "// How many words does each note have?"), (2, " ", 'import { readdir, readFile } from "node:fs/promises"'), (3, " ", ""), (4, " ", 'const folder = "Daily"'), (5, "you", "const least = 200"), (6, " ", ""),
        (7, " ", "for (const name of await readdir(folder)) {"), (8, " ", '  const text = await readFile(folder + "/" + name, "utf8")'), (9, " ", '  const words = text.split(" ").length'), (10, "you", "  if (words >= least) {"), (11, "you", "    console.log(name, words)"), (12, "you", "  }"), (13, " ", "}")]
def DocsFolderText(small=False, mode="Light"):
    p = Page()
    right = f'<button style="{QUIET}; height: 30px; {SMALL}">{p.ic("undo", 15)}&nbsp; Undo</button>{open_in_button(p)}<button style="{PRIM}; height: 30px">Save <span style="font-weight: 500">⌘S</span></button>'
    unsaved = f'<span style="display: inline-flex; align-items: center; gap: 7px">{UNSAVED}Not saved yet</span>'
    body = area(filehead(p, TEXT, right=right, about=unsaved), sheet_(typed(CODE, {}, 11, CARET)), savebar(p, f'{p.ic("check", 15)}What you write is kept as a draft, even if the Mac loses power.', "Notes save by themselves. Other files wait for ⌘S."))
    return frame("A file as text", p, crumbs(p, "Folders", NAME, IN, TEXT, right=acts(p, "Show in Finder")), parts(p, small, folders(p, TEXT, True), body), small, mode)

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
    body = parts(p, small, folders(p), column(title_ + intro("Before each change, Nonlinear kept the file as it was.", small) + days + go, small, 720))
    return frame("What Nonlinear changed in a folder", p, crumbs(p, "Folders", NAME, CHANGED, right=acts(p, "Show in Finder")), body, small, mode)

# ------------------------------------------------ 6. A file that may hold passwords: hidden at first, and the owner's own
SHEET = (760, 322)
def DocsFolderKeys(mode="Light"):
    p = Page()
    line = lambda ic, t: f'<li style="display: flex; align-items: center; gap: 10px; min-height: 28px"><span style="display: flex; {MUT}">{p.ic(ic, 17)}</span>{t}</li>'
    does = f'<ul style="{UL}; margin: 7px 0 15px">{line("check", "It opens here, until you close it.")}{line("close", "Nothing of it goes into search, into the history or to an agent.")}</ul>'
    ask = f'<div style="padding: 15px 18px 17px"><h3 style="margin: 0; font-size: 15px; font-weight: 700">{KEYS} may hold passwords. Show it?</h3>{does}{answers("Show it anyway", "Show in Finder", "Leave it closed")}</div>'
    title_ = f'<h2 style="display: flex; align-items: center; gap: 11px; margin: 0 0 16px; font-size: 21px; line-height: 1.3; font-weight: 700">{p.ic("key", 22)}{KEYS}</h2>'
    body = crumbs(p, "Folders", NAME, IN, KEYS) + f'<div style="padding: 24px 52px 0">{title_}{panel(ask, "Show this file?")}</div>'
    return wrap("A file that may hold passwords", body, p, *SHEET, "box-sizing: border-box; height: 100vh; overflow: hidden; background: var(--panel)", mode=mode)

# ------------------------------------------------ 7. A table
COSTS = [("Internet", "45", "Each month", "2021", ""), ("Phone", "20", "Each month", "2023", "With the tablet"), ("Music", "11", "Each month", "2019", "Shared with two others"), ("Cloud storage", "3", "Each month", "2022", ""), ("Coffee", "28", "Each month", "2020", "More in winter"),
         ("Backup disk", "89", "Once", "2025", "In the drawer"), ("Desk chair", "210", "Once", "2023", ""), ("Desk lamp", "34", "Once", "2024", ""), ("Headphones", "129", "Once", "2024", "One ear is quiet"), ("Keyboard", "75", "Once", "2025", ""),
         ("Bike repair", "62", "Once", "2025", ""), ("Printer ink", "38", "Each year", "2022", "Refill it next time"), ("Web address", "12", "Each year", "2024", ""), ("Library card", "15", "Each year", "2018", "")]
assert len(COSTS) == 14, "The folder says 14 rows."
def DocsFolderGrid(small=False, mode="Light"):
    p = Page()
    at, cell_ = 4, 1  # the cell that is being written in
    td = "box-sizing: border-box; height: 34px; padding: 0 12px; border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); text-align: left; white-space: nowrap"
    n = f"{td}; width: 44px; padding: 0 9px 0 0; text-align: right; background: var(--well); --ko: var(--well); font-weight: 400; {SMALL}; {MUT}"
    head_ = f'<tr><th style="{n}"></th>' + "".join(f'<th scope="col" style="{td}; background: var(--well); --ko: var(--well); font-weight: 600">{t}</th>' for t in ("What", "How much", "How often", "Since", "Note")) + "</tr>"
    def one(i, j, t):
        if (i, j) != (at, cell_): return f'<td style="{td}">{t}</td>'
        return f'<td style="{td}; padding: 0"><span role="textbox" aria-label="How much, Coffee" style="display: flex; align-items: center; height: 33px; box-sizing: border-box; padding: 0 10px; border: 2px solid var(--acc); background: var(--card)">{t}{CARET}</span></td>'
    rows = "".join(f'<tr><th scope="row" style="{n}{"; box-shadow: inset 4px 0 0 var(--acc)" if i == at else ""}">{i + 1}</th>{"".join(one(i, j, t) for j, t in enumerate(r))}</tr>' for i, r in enumerate(COSTS))
    table = f'<div style="flex: 1; min-height: 0; overflow: hidden; background: var(--card); --ko: var(--card)"><table style="width: 100%; border-collapse: separate; border-spacing: 0; table-layout: fixed"><colgroup><col style="width: 44px"><col style="width: 24%"><col style="width: 15%"><col style="width: 17%"><col style="width: 11%"><col></colgroup>{head_}{rows}</table></div>'
    right = f'<button style="{QUIET}; height: 30px; {SMALL}">{p.ic("undo", 15)}&nbsp; Undo</button>{open_in_button(p)}<button style="{PRIM}; height: 30px">Save <span style="font-weight: 500">⌘S</span></button>'
    unsaved = f'<span style="display: inline-flex; align-items: center; gap: 7px">{UNSAVED}Not saved yet</span>'
    body = area(filehead(p, "costs.csv", right=right, about=unsaved), table, savebar(p, "A row that you don’t touch stays as it was, letter by letter.", "It holds text, and never works anything out."))
    return frame("A table", p, crumbs(p, "Folders", NAME, IN, "costs.csv", right=acts(p, "Show in Finder")), parts(p, small, folders(p, "costs.csv", True), body), small, mode)

# ------------------------------------------------ 8. Another program changed it, and took out what was written here
def DocsFolderOutside(small=False, mode="Light"):
    p = Page()
    did = strip_(p, p.ic("same", 20, "color: var(--acc)"), "<strong>Another program took out 2 of your lines</strong>, just now.", "Put them back", "Leave them out")
    out = f'<div style="margin: 0 0 18px; padding: 11px 18px 13px; border: 1.5px dashed var(--mut); border-radius: 9px"><p style="margin: 0 0 6px; {SMALL}; font-weight: 600">You wrote this here 4 minutes ago. It isn’t in the file any more.</p>{P_("On the locked screen it says who asks, and never what.", f"margin-bottom: 6px; {MUT}")}{P_("One press answers, and the phone can stay locked.", f"margin-bottom: 0; {MUT}")}</div>'
    text = P_("What I want to do from the couch, without opening the Mac.") + H3_("First") + boxes(box(p, "Answer a question of an agent", True), box(p, "See who is stuck", True), box(p, "Write down an idea by talking"))
    text += H3_("Later") + P_("It should look like the Mac. The list can stay short: only what waits on me.") + out
    art = article(p, NOTE, state(p, "Saved in the file", "--mut", "check"), text, did, small, edit=page_edit(None, when="December 18")).replace("Your page", "Your note").replace("About this page", "About this note")
    foot = savebar(p, f'<span>This is the file <strong style="color: var(--ink)">{NOTE}.md</strong>.</span>', "It can happen when a note is open in two programs.")
    return frame("Another program changed a note", p, crumbs(p, "Folders", NAME, IN, NOTE, right=acts(p, "Show in Finder")), parts(p, small, folders(p, NOTE, True), area(f'<div style="flex: 1; min-height: 0; display: flex; overflow: hidden">{art}</div>', foot)), small, mode)

# ------------------------------------------------ 9. The disk is away
def DocsFolderAway(small=False, mode="Light"):
    p = Page()
    cols = "display: grid; grid-template-columns: minmax(0, 1fr) 210px 150px; align-items: center; gap: 16px; padding: 0 16px"
    head_ = f'<li style="{cols}; min-height: 34px; background: var(--well); --ko: var(--well); {SMALL}; font-weight: 600"><span>Name</span><span>What it is</span><span>Last change</span></li>'
    r = lambda ic, name, what, when: f'<li style="{cols}; min-height: 46px; border-top: 1px solid var(--line)"><a style="display: flex; align-items: center; gap: 11px; min-width: 0; font-weight: 600">{p.ic(ic, 20)}{name}</a><span style="{MUT}">{what}</span><span style="{MUT}">{when}</span></li>'
    rows = [head_, r("folder", "Before 2024", "Folder, 38 inside", "March 2"), r("file", "How we chose the name", "Note", "April 18"), r("file", "First sketches", "Note", "April 11"), r("file", "What went wrong in spring", "Note", "May 30")]
    note = strip_(p, p.ic("folder", 20, MUT), "<strong>The disk “Blue disk” isn’t here.</strong> You see the notes as they were on December 14.", "Look again", c="--well")
    foot = f'<p style="margin: 10px 2px 0; {SMALL}; line-height: 1.5; {MUT}">You can read them, but not change them. It goes on by itself when the disk is back.</p>'
    title_ = '<h2 style="margin: 0 0 12px; font-size: 21px; line-height: 1.3; font-weight: 700">Old notes</h2>'
    left = folders(p, others=[("folder", "Before 2024"), ("file", "How we chose the name"), ("file", "First sketches"), ("file", "What went wrong in spring")])
    return frame("The disk of a folder is away", p, crumbs(p, "Folders", "Old notes", right=acts(p, CHANGED)), parts(p, small, left, column(title_ + note + card(rows, "Old notes") + foot, small, 820)), small, mode)

# name: (title on the canvas, how it is drawn, small)
DF = [
 [("DocsFolderAdd", "Adding a folder", DocsFolderAdd, False), ("DocsFolder", "Looking through a folder", DocsFolder, False), ("DocsFolderKeys", "A file that may hold passwords", DocsFolderKeys, SHEET), ("DocsFolderNote", "A note in a folder", DocsFolderNote, False)],
 [("DocsFolderText", "A file as text", DocsFolderText, False), ("DocsFolderBack", "What Nonlinear changed in a folder", DocsFolderBack, False)],
 [("DocsFolderGrid", "A table", DocsFolderGrid, False), ("DocsFolderOutside", "Another program changed a note", DocsFolderOutside, False), ("DocsFolderAway", "The disk of a folder is away", DocsFolderAway, False)],
 [("DocsFolderAddSmall", "Adding a folder, small window", small_(DocsFolderAdd), True), ("DocsFolderSmall", "Looking through a folder, small window", small_(DocsFolder), True), ("DocsFolderAddDark", "Adding a folder, dark", dark_(DocsFolderAdd), False), ("DocsFolderTextDark", "A file as text, dark", dark_(DocsFolderText), False)],
]
DF = [[(name, title_, told(newest(draw)), small) for name, title_, draw, small in row] for row in DF]
