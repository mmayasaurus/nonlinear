"""Where work is saved: the places, a place being added, what a project saves where, one issue, where each file is right now,
and how long conversations are kept."""
from kit import *
import tools  # its texts for the little i are numbered before the ones of this file
import profiles  # and so are those of the profiles
import openrouter  # and of OpenRouter
from accounts import footer, title
from accounts_more import CODEX, LINK, ONE, TWO, gauge
from chats import SMALL, UL, ring
from daily import DOWN, page, switch
from issue import add, head, issue14, value
from profiles import prefs
from routing import B, INFO, changed, column, fold, info, radios, told
from screens import MUT
from setup import box
from teams import form, projectpage

INFO.update({  # only added at the end, because each one is numbered by its place
 "Places": "A place is where work is kept: this Mac, a folder that a cloud’s own app carries up, or a storage of your own. Everything is whole on this Mac first. Then it goes up, and then the two are compared.",
 "Not locked": "So that you can open the files there yourself. Whoever can open that place can read them. Nonlinear can’t see with whom a folder is shared.",
 "Locked": "Locked on this Mac before it leaves. Only Nonlinear can open it there.",
 "The free part": "Cloudflare R2 keeps 10 GB for free and bills what lies above that. How full it is comes from Cloudflare.",
 "Handed over": "Google Drive’s own app carries the file up, at its own pace. The Mac doesn’t say when it has arrived there. The file stays on this Mac.",
 "Save to": "Counts for what agents make for this issue. The agent is told the place, so it needn’t ask. You can also say it in words: “put it in my Drive”.",
 "Keep conversations": "Nonlinear makes a copy of its own when a conversation ends. So it stays when the program, the account or its folder is gone. You find them in Chats, and can go on from there.",
 "As each program does": "Nonlinear makes no copy then and changes nothing. Each program keeps its conversations for as long as its maker set it.",
})
assert all(len(t) <= 240 for t in INFO.values()), [k for k, t in INFO.items() if len(t) > 240]

# ------------------------------------------------ The places
MAC, DRIVE, R2, DISK = "This Mac", "Google Drive", "Cloudflare R2", "Backup disk"
MARK = {MAC: "mac", DRIVE: "cloud", R2: "cloud", DISK: "folder"}
FREE_GB, USED_GB = 10, 6.4  # what Cloudflare R2 keeps for free, and how much of it is used
BILL = f"Cloudflare can bill you above {FREE_GB} GB."
def select(p, t, lead="", sub="", label=""):
    """A choice that opens a list."""
    return f'<button aria-haspopup="listbox" {f"aria-label=\"{label}\" " if label else ""}style="{SEC}; height: 32px; padding: 0 9px 0 11px; font-weight: 500">{lead}<span>{f"<span style=\"{MUT}\">{sub}</span> " if sub else ""}{t}</span>{DOWN(p, 11)}</button>'
def lock(yes): return f'<span style="display: inline-flex; align-items: center; gap: 1px">{"Locked" if yes else "Not locked"}{info("Locked" if yes else "Not locked")}</span>'
def placelist(p):
    more = lambda n: f'<button aria-label="More about {n}" aria-haspopup="menu" style="flex: none; width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("more", 18)}</button>'
    def line(i, name, kind, keeps, right, end=""):
        return f'<li style="display: flex; align-items: center; gap: 13px; min-height: 58px; padding: 7px 10px 8px 16px; {"border-top: 1px solid var(--line)" if i else ""}"><span style="flex: none; display: flex; {MUT}">{p.ic(MARK[name], 22)}</span><span style="flex: 1; min-width: 0; line-height: 1.4"><span style="display: block"><span style="font-size: 15px; font-weight: 700">{name}</span> <span style="{MUT}">{kind}</span></span><span style="display: flex; align-items: center; gap: 5px; {SMALL}">{keeps}</span></span>{right}{end or "<span style=\"flex: none; width: 30px\"></span>"}</li>'
    size = lambda t: f'<span style="flex: none; {SMALL}; font-weight: 500">{t}</span>'
    full = f'<span style="flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 3px; {SMALL}; line-height: 1.35"><span style="display: inline-flex; align-items: center; gap: 8px">{gauge(round(USED_GB / FREE_GB * 100), "70px")}<span style="font-weight: 500">{USED_GB} of {FREE_GB} free GB used</span>{info("The free part")}</span><span>{BILL}</span></span>'
    dot = f'<span aria-hidden="true" style="{MUT}">·</span>'
    rows = [line(0, MAC, "Always there", "Everything is here first", size("2.1 GB")),
            line(1, DRIVE, "fred@example.com, in the folder Nonlinear", f"Files and documents {dot} {lock(False)}", size("0.9 GB"), more(DRIVE)),
            line(2, R2, "A storage of your own", f"Backups and conversations {dot} {lock(True)}", full, more(R2)),
            line(3, DISK, "A folder on another disk", f'<span style="font-weight: 600; color: var(--prog)">Not connected.</span> 3 backups wait on this Mac', size("48 GB"), more(DISK))]
    return f'<ul aria-label="Places" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{"".join(rows)}</ul>'
def forall(p):
    """What goes where, for all projects: one line, one right, and the rest folded."""
    row = lambda inner, first=False: f'<li style="display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 12px 0 16px; {"" if first else "border-top: 1px solid var(--line)"}">{inner}</li>'
    files = row(f'<span style="flex: 1; {B}">Files that agents make</span>{select(p, MAC, p.ic("mac", 15, MUT), label="Files that agents make: " + MAC)}', True)
    may = row(f'<span style="flex: 1; {B}">Agents may add places, and take things away there</span>{switch(False, "No")}')
    backups_row = row(f'<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="display: block; {B}">Backups</span><span style="display: block; {SMALL}; {MUT}">Backups have a page of their own.</span></span><a href="Backups.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Open Backups</a>')
    more = f'<li style="border-top: 1px solid var(--line)">{fold(p, "More options", "5", "By kind of work, and what leaves this Mac. You don’t need these.")}</li>'
    return f'<ul aria-label="For all projects" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{files}{may}{backups_row}{more}</ul>'
def places(p, over=""):
    h = lambda t, more="", top=0: f'<div style="display: flex; align-items: center; gap: 2px; min-height: 32px; margin: {top}px 0 8px"><h2 style="margin: 0; font-size: 15px; font-weight: 700">{t}</h2>{more}</div>'
    top = h("Where your work is saved", info("Places") + f'<span style="flex: 1"></span><a href="AddPlace.dc.html" style="{SEC}">{p.ic("plus", 16)}Add a place</a>')
    return prefs(p, "places", column(top + placelist(p) + h("For all projects", top=16) + forall(p), pad=20, wide=820)) + over
def Places(mode="Light"):
    """Every place in one list, "This Mac" first. What a company can bill stands in sight, and so does what agents may do there."""
    p = Page()
    return page("Places", p, places(p), mode=mode)

# ------------------------------------------------ Adding one
def AddPlace():
    """The kinds in one list, with what was found on this Mac first. Who can read the folder is said where it is chosen."""
    p = Page()
    def way(on, ic, name, sub, first=False):
        return f'<div role="radio" aria-checked="{"true" if on else "false"}" tabindex="{0 if on else -1}" style="display: flex; align-items: center; gap: 10px; min-height: 35px; padding: 0 12px; {"" if first else "border-top: 1px solid var(--line); "}{"background: var(--soft); --ko: var(--soft)" if on else ""}">{ring(on).replace("margin-top: 1px; ", "")}<span style="flex: none; display: flex; {MUT}">{p.ic(ic, 17)}</span><span style="flex: none; font-weight: {700 if on else 600}">{name}</span><span style="flex: 1; min-width: 0; {SMALL}; {"" if on else MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{sub}</span></div>'
    part = lambda t, top=0: f'<span style="display: block; margin: {top}px 0 6px; {SMALL}; font-weight: 500; {MUT}">{t}</span>'
    boxed = lambda rows: f'<div style="border: 1px solid var(--line); border-radius: 9px; overflow: hidden">{rows}</div>'
    found = boxed(way(True, "cloud", DRIVE, "fred@example.com", True) + way(False, "cloud", "iCloud Drive", "") + way(False, "cloud", "Dropbox", "Nobody is signed in to its app"))
    other = boxed(way(False, "folder", "A folder", "On this Mac, on another disk or on a NAS", True) + way(False, "key", "A storage of your own", f"Its address and a key. Cloudflare R2 has {FREE_GB} GB free")
                  + way(False, "link", "Nextcloud", "And others that speak WebDAV") + way(False, "pr", "GitHub", "A repository of yours") + way(False, "docs", "Google Docs, Notion and the like", "By a tool that you connected"))
    kinds = f'<div role="radiogroup" aria-label="Which place">{part("Found on this Mac")}{found}{part("Or", 12)}{other}</div>'
    folder = f'<div><span style="display: block; margin-bottom: 6px; font-weight: 600">Folder for your files</span><div style="display: flex; gap: 8px"><div role="textbox" aria-label="Folder for your files" style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; box-sizing: border-box; height: 40px; padding: 0 13px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card); font-size: 15px">{p.ic("folder", 17, MUT)}<span>{DRIVE}</span><span style="display: flex; {MUT}">{p.ic("chevron", 12)}</span><span>Nonlinear</span></div><button style="{SEC}; height: 40px">Choose…</button></div></div>'
    said = f'<p style="margin: -6px 0 0; display: flex; align-items: center; gap: 1px; line-height: 1.45">Whoever can open this folder can read them.{info("Not locked")}</p>'
    body = f'<div style="padding: 13px 20px 17px; display: flex; flex-direction: column; gap: 14px">{kinds}<div style="display: grid; grid-template-columns: 200px 1fr; gap: 14px">{box("place", "Its name here", DRIVE)}{folder}</div>{said}</div>'
    d = dialog("Add a place", 620, title("Add a place") + body + footer("Nothing to sign in to. Nonlinear tries it with one small file.", "Cancel", f'<button style="{PRIM}">Add this place</button>'))
    return page("Adding a place", p, places(p, veil(d, 22)))

# ------------------------------------------------ What a project saves where
KINDS = [("Documents", (DRIVE, ""), ""), ("Attachments", (MAC, "As for all projects:"), ""), ("Conversations", (MAC, "As for all projects:"), R2)]
def saves(p):
    """The line of a project's settings: one choice in sight, and each kind of work by itself under "More options"."""
    also = lambda kind, at: f'<button aria-haspopup="listbox" aria-label="{kind}: also a copy in {at or "…"}" style="border: 0; padding: 0 4px; height: 32px; background: none; {SMALL}; font-weight: {500 if at else 400}; white-space: nowrap; {"" if at else MUT}">Also a copy in {at or "…"}</button>'
    def kind(name, at, copy):
        place, lead = at
        return f'<li style="display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 0 0 0 23px"><span style="flex: none; width: 108px; font-weight: 500">{name}</span>{select(p, place, p.ic(MARK[place], 15, MUT), lead, f"{name}: {lead} {place}".replace("  ", " "))}<span style="flex: 1"></span>{also(name, copy)}</li>'
    first = f'<div style="display: flex; align-items: center; gap: 10px; min-height: 34px"><span style="flex: none; font-weight: 500">Files that agents make</span>{select(p, MAC, p.ic("mac", 15, MUT), label="Files that agents make: " + MAC)}<span style="flex: 1"></span>{also("Files that agents make", "")}</div>'
    more = fold(p, "More options", str(len(KINDS)), "By kind of work. You don’t need these.", changed(2), True, 0)
    return form("Where work is saved", f'{first}<div style="margin-top: 4px">{more}<ul aria-label="By kind of work" style="{UL}; padding-bottom: 2px">{"".join(kind(*k) for k in KINDS)}</ul></div>', False, top_=True)
def ProjectSaves():
    """A project's settings, scrolled down to where its work is saved."""
    p = Page()
    return page("Where a project’s work is saved", p, projectpage(p, saves=saves(p), start=3))

# ------------------------------------------------ One issue
def IssueSaveTo():
    """"Save to" in the side of an issue, with its choices open. The first one is what the project does."""
    p = Page()
    one = lambda name, right="", on=False, ticked=False, gone=False: menuline(f'<span style="flex: none; width: 16px; display: flex; color: var(--acc)">{p.ic("check", 15) if ticked else ""}</span><span style="flex: none; display: flex; {MUT}">{p.ic(MARK.get(name, "mac"), 16)}</span>', name, f'<span style="{SMALL}; {MUT}; white-space: nowrap">{right}</span>' if right else "", on, "opacity: .55" if gone else "")
    rule = '<div role="separator" style="height: 1px; margin: 5px 3px; background: var(--line)"></div>'
    quiet = lambda t: menuline('<span style="flex: none; width: 16px"></span>', t)
    top = f'<div style="display: flex; align-items: center; gap: 1px; padding: 4px 9px 6px; {SMALL}; {MUT}">What agents make for this issue goes to{info("Save to")}</div>'
    menu = f'<div role="dialog" aria-label="Save to" style="{POP}; position: absolute; z-index: 3; right: -4px; top: 32px; width: 292px; font-size: 14px; font-weight: 400; color: var(--ink)">{top}{one("As the project does", MAC, ticked=True)}{one(MAC)}{one(DRIVE, on=True)}{one(R2, "locked")}{one(DISK, "not connected", gone=True)}{rule}{quiet("Also a copy in …")}{quiet("Add a place…")}</div>'
    save = (value(p.ic("mac", 16) + MAC, True), menu)
    return page("Where one issue saves", p, issue14(p, save=save))

# ------------------------------------------------ Where each file is right now
def FileWhere():
    """The files of an issue. Each has one quiet line that says where it is, in one of its five states."""
    p = Page()
    act = lambda t: f'<button style="{LINK}; {SMALL}">{t}</button>'
    FINDER, THERE = "Show in Finder", "Open there"
    def where(state):
        if state == "mac": return f'<span style="display: flex; {MUT}">{p.ic("mac", 15)}</span><span style="{MUT}">On this Mac</span>'
        if state == "up": return f'<span style="display: flex; {MUT}">{p.ic("cloud", 15)}</span><span style="{MUT}">Going up to {DRIVE}</span>{gauge(42, "56px")}'
        if state == "handed": return f'<span style="display: flex; {MUT}">{p.ic("cloud", 15)}</span><span style="display: inline-flex; align-items: center; gap: 1px; {MUT}">Handed to {DRIVE}{info("Handed over")}</span>'
        if state == "there": return f'<span style="display: flex; color: var(--done)">{p.ic("check", 15)}</span><span style="{MUT}">In {DRIVE}</span>'
        return f'<span style="display: flex; color: var(--stuck)">{p.ic("cloud", 15)}</span><span style="font-weight: 600; color: var(--stuck)">Couldn’t go up: {DRIVE} is full</span>'
    def one(i, ic, name, note, state, *acts):
        return f'<li style="display: flex; gap: 11px; padding: 8px 14px 8px 11px; {"border-top: 1px solid var(--line)" if i else ""}"><span style="flex: none; display: flex; padding-top: 2px; color: var(--acc)">{p.ic(ic, 22)}</span><div style="flex: 1; min-width: 0; line-height: 1.35"><div><span style="font-weight: 600">{name}</span> <span style="{SMALL}; {MUT}">{note}</span></div><div role="status" style="display: flex; align-items: center; gap: 6px; min-height: 22px; {SMALL}">{where(state)}<span style="flex: 1"></span>{"".join(act(a) for a in acts)}</div></div></li>'
    rows = [("proof", "who-has-it.png", "Version 2, You, 1 hr ago", "mac", FINDER), ("film", "app-closes-mid-claim.mov", "Merino, 6 min ago", "up", FINDER), ("text", "claim-notes.md", "Merino, 9 min ago", "handed", FINDER, THERE),
            ("table", "claim-test.csv", "Version 2, Merino, 9 min ago", "there", FINDER, THERE), ("file", "all-claims.json", "Merino, 14 min ago", "full", FINDER, "Try again")]
    files = f'<section>{head("Files", "5", add(p, "Attach", "clip"))}<ul style="{UL}; margin-top: 6px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card); overflow: hidden">{"".join(one(i, *r).replace("gap: 6px; min-height: 22px", "gap: 6px; min-height: 22px; column-gap: 12px") for i, r in enumerate(rows))}</ul></section>'
    return page("Where each file is", p, issue14(p, has_files=files, start=4))

# ------------------------------------------------ How long conversations are kept
KEEP = ["For good", "1 year", "90 days", "30 days", "… days", "As each program does"]
KEPT = [(ONE, "", "0.9 GB"), (TWO, "As Claude Code does", ""), (CODEX, "", "0.3 GB")]  # at one account the choice names its program
SINCE = "1.2 GB since March, on this Mac"
def KeepConversations():
    """One setting for all accounts, "For good" at first, and one line at each account. What a program does is said where somebody picks that."""
    p = Page()
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
    way = f'<div style="display: flex; align-items: center; gap: 9px; margin-bottom: 16px"><a href="Accounts.dc.html" style="{MUT}">AI accounts</a>{step}<h2 style="margin: 0; font-size: 17px; font-weight: 700">Conversations</h2></div>'
    keep = f'<li style="padding: 13px 16px 13px"><div style="display: flex; align-items: center; gap: 12px"><span style="flex: 1; min-width: 0; display: inline-flex; align-items: center; gap: 1px; font-size: 15px; font-weight: 700">Keep conversations{info("Keep conversations")}</span>{radios(p, "Keep conversations", KEEP[0], *KEEP)}</div><p style="margin: 5px 0 0; {SMALL}; {MUT}">{SINCE}</p></li>'
    more = f'<li style="border-top: 1px solid var(--line)">{fold(p, "More options", "4", "Where they are kept, and taking old ones away. You don’t need these.")}</li>'
    all_ = f'<ul aria-label="For all accounts" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{keep}{more}</ul>'
    def one(i, name, own, size):
        if own: says = f'<span style="display: inline-flex; align-items: center; gap: 1px">Conversations: as Claude Code does{info("As each program does")}</span><span style="display: block; color: var(--ink)">Claude Code takes them away after 30 days.</span>'
        else: says = f"Conversations: kept for good, {size}"
        pick = select(p, own or KEEP[0], sub="" if own else "As for all accounts:", label=f"{name}: {own or 'As for all accounts: ' + KEEP[0]}")
        return f'<li style="display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 7px 12px 8px 16px; {"border-top: 1px solid var(--line)" if i else ""}"><span style="flex: 1; min-width: 0; line-height: 1.4"><span style="display: block; font-size: 15px; font-weight: 700">{name}</span><span style="display: block; {SMALL}; {MUT}">{says}</span></span>{pick}</li>'
    each = f'<h2 style="margin: 20px 0 8px; font-size: 15px; font-weight: 700">At each account</h2><ul aria-label="At each account" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{"".join(one(i, *k) for i, k in enumerate(KEPT))}</ul>'
    return page("How long conversations are kept", p, openrouter.frame(p, column(way + all_ + each, wide=820, pad=20)))

# name: (title on the canvas, how it is drawn, small)
PL = [[("Places", "Places", Places, False), ("PlacesDark", "Places, dark", lambda: Places("Dark"), False), ("AddPlace", "Adding a place", AddPlace, False), ("ProjectSaves", "Where a project’s work is saved", ProjectSaves, False)],
      [("IssueSaveTo", "Where one issue saves", IssueSaveTo, False), ("FileWhere", "Where each file is", FileWhere, False), ("KeepConversations", "How long conversations are kept", KeepConversations, False)]]
PL = [[(name, title_, told(draw), small) for name, title_, draw, small in row] for row in PL]
