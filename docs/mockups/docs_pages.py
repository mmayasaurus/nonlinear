"""Stage 7, the pages of a project: writing one, the menu behind "/", the bar over chosen words, no page yet, and what an agent has just changed.
The page itself is calm and wide: what else there is to know about it (who links here, its versions) stands behind "About this page"."""
import re
from kit import *
from board import ISS, issue_link
from chats import SMALL, UL
from daily import CARET, page
from more import tree
from rest import nothing
from routing import fold, told
from screens import MUT
from teams import GRIP, more
from together import agents, callout, strip_

# ------------------------------------------------ The frame
def head(p, small=False, quiet=False):
    """The project's head with its newer tabs, as in "One page, several plans": the shared brain is in Room, and what was called Docs is called Pages.
    `quiet`: something else on the screen is what to press first."""
    html = projhead(p, "docs", small)
    old = re.search(r'<div style="display: flex; gap: 2px">(.*?)</div>', html, re.S)
    tab = {re.sub("<[^>]+>", "", a): a for a in re.findall(r"<a .*?</a>", old[1], re.S)}
    tab["Pages"] = tab["Docs"].replace(">Docs<", ">Pages<")
    tab["Settings"] = tab["Room"].replace(">Room<", ">Settings<").replace("Rooms.dc.html", "ProjectSettings.dc.html")
    html = html.replace(old[1], "".join(tab[n] for n in ["Issues", "Plan", "Room", "Pages", "Settings"]))
    assert not quiet or PRIM in html
    return html.replace(PRIM, SEC) if quiet else html
def places(p, on):
    """The approved list of pages, with the open one marked."""
    row = re.compile(r'(<a href="[^"]*") +(style="[^"]*)("[^>]*>(?:(?!</a>).)*?<span style="flex: 1; min-width: 0">' + re.escape(on) + "</span>)", re.S)
    html, n = row.subn(r'\1 aria-current="page" \2background: var(--sel); --ko: var(--sel); font-weight: 600\3', tree(p, ""))
    assert n == 1, on
    return html
def shell(title, p, on, art, small=False, mode="Light"):
    """In the smallest window the list of pages is put away, as on the page with several people in it."""
    cols = art if small else places(p, on) + art
    return page(title, p, sidebar(p, "docs", small) + main(head(p, small) + f'<div style="flex: 1; min-height: 0; display: flex">{cols}</div>'), small, mode=mode)
def state(p, t, c="--done", ic="seal"):
    return f'<span style="--ko: var(--panel); display: inline-flex; align-items: center; gap: 6px; {"font-weight: 600; " if c != "--mut" else ""}color: var({c})">{p.ic(ic, 18) if ic else ""}{t}</span>'
def article(p, title, how, inner, top_="", small=False):
    """A page: its name, whose it is, how far it can be trusted, and then only the text. `how`: that state."""
    about = f'<button aria-expanded="false" style="height: 30px; padding: 0 9px; border: 0; border-radius: 7px; background: none; font-weight: 500; white-space: nowrap; {MUT}">About this page</button>'
    line = f'<div style="margin: 9px 0 20px; display: flex; flex-wrap: wrap; align-items: center; gap: 7px 18px; min-height: 30px; font-size: 14px"><span style="display: inline-flex; align-items: center; gap: 7px">{p.av("Fred", 22)}Your page</span>{how}<span style="margin-left: auto; margin-right: -7px; display: flex; align-items: center; gap: 2px">{about}{more(p)}</span></div>'
    return f'<article style="flex: 999 1 480px; min-width: 0; box-sizing: border-box; padding: {"18px 52px 0" if small else "34px 64px 0"}"><div style="max-width: 624px; margin: 0 auto; font-size: 16px; line-height: 1.6; text-wrap: pretty"><h2 style="margin: 0; font-size: {27 if small else 32}px; line-height: 1.15; font-weight: 700">{title}</h2>{line}{top_}{inner}</div></article>'

# ------------------------------------------------ What stands on a page
P_ = lambda t, extra="": f'<p style="margin: 0 0 16px; {extra}">{t}</p>'
H3_ = lambda t: f'<h3 style="margin: 24px 0 9px; font-size: 20px; line-height: 1.3; font-weight: 700">{t}</h3>'
gone = lambda t: f'<del style="{MUT}">{t}</del>'
def issue(p, n):
    """A link to an issue: its status, its ID and its name, as they are now."""
    st, _, name = ISS[n]
    return f'<a {issue_link(n)} style="font-weight: 500; white-space: nowrap"><span style="display: inline-flex; vertical-align: -3px; margin-right: 5px">{p.st(st, 17)}</span><span style="{MUT}">NON-{n}</span> {name}</a>'
def grid(rows, new=()):
    """A table. `new`: the rows that somebody has just added."""
    cell = lambda t, first, i: f'<{"th scope=\"col\"" if i == 0 else "td"} style="box-sizing: border-box; height: 38px; padding: 0 14px; {"" if first else "border-left: 1px solid var(--line); "}{"" if i == 0 else "border-top: 1px solid var(--line); "}text-align: left; font-weight: {600 if i == 0 else 400}">{agents(t) if i in new else t}</{"th" if i == 0 else "td"}>'
    body = "".join(f'<tr{" style=\"background: var(--well); --ko: var(--well)\"" if i == 0 else ""}>{cell(a, True, i)}{cell(b, False, i)}</tr>' for i, (a, b) in enumerate(rows))
    return f'<div style="border: 1px solid var(--line); border-radius: 9px; overflow: hidden"><table style="width: 100%; border-collapse: separate; border-spacing: 0; font-size: 15px; line-height: 1.4"><colgroup><col style="width: 42%"><col></colgroup>{body}</table></div>'
def box(p, t, on=False): return f'<li style="display: flex; align-items: center; gap: 11px; min-height: 32px">{tick(p, on, 17)}<span>{t}</span></li>'
def boxes(*lines): return f'<ul style="{UL}; margin: 0 0 16px">{"".join(lines)}</ul>'
def handle(p):
    """Beside the piece that the mouse or the cursor is at: put something under it, or take hold of it."""
    b = "width: 22px; height: 26px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 6px; background: none"
    return f'<span style="position: absolute; right: calc(100% + 8px); top: 0; display: flex; {MUT}"><button aria-label="Put something under this" style="{b}">{p.ic("plus", 17)}</button><button aria-label="Move this, or change what it is" style="{b}">{GRIP}</button></span>'
def empty(p, hint, typed=""):
    """The line you are at, with nothing in it yet."""
    return f'<div style="position: relative; margin: 0 0 7px; line-height: 26px">{handle(p)}{typed}{CARET}<span style="margin-left: 7px; {MUT}">{hint}</span></div>'

TITLE, INSIDE = "How claims work", "What counts as quiet"
FIRST = "A claim means one agent is on an issue and nobody else should touch it. The first agent to ask gets it. Anyone after that "
ENDS = [("When", "Then"), ("The work is finished", "The issue goes to review"), ("The agent hands it over", "The next one reads its handoff first"), ("30 quiet minutes pass", "The claim ends, and the notes stay")]
STAYS = ("Its files still change", "It doesn’t end yet")
LONG, NOTES, SLEEP = "30 minutes, and not an hour", "The notes stay when a claim ends", "What happens while the Mac sleeps"  # what was still to decide
CHECKED = "Checked, good until January 23"
def whole(p, last):
    return P_(FIRST + "is told who has it.") + callout(p) + H3_("When it ends") + grid(ENDS) + H3_("Still to decide") + boxes(box(p, LONG, True), box(p, NOTES, True), box(p, SLEEP)) + last

# ------------------------------------------------ 1. A page that you write
def PageWrite(small=False, mode="Light"):
    p = Page()
    last = P_(f"What is still missing: {issue(p, 17)}", "margin-bottom: 12px") + empty(p, "Write here, or press / for a list, a table or a picture")
    return shell("A page that you write", p, TITLE, article(p, TITLE, state(p, CHECKED), whole(p, last), small=small), small, mode)

# ------------------------------------------------ 2. The menu behind "/"
def slash(p, small=False):
    """What can be put in. Letters after the / narrow it, also to what is folded."""
    icon = lambda n: f'<span style="width: 20px; display: flex; justify-content: center">{p.st("todo", 19) if n == "issue" else p.ic(n, 20)}</span>'
    line = lambda ic, t, d="", on=False: menuline(icon(ic), t, f'<span style="{SMALL}; {MUT}">{d}</span>' if d else "", on)
    name = lambda t: f'<h3 style="margin: 0; padding: 7px 9px 4px; {SMALL}; font-weight: 500; {MUT}">{t}</h3>'
    write = [("text", "Heading", "big, middle or small"), ("list", "List", ""), ("todo", "Boxes to tick", ""), ("table", "Table", ""), ("mine", "Callout", "a box that stands out")]
    put = [("proof", "Picture or file", ""), ("docs", "Link to a page", ""), ("issue", "Link to an issue", ""), ("board", "Issues from the board", "always up to date")]
    rows = name("Write") + "".join(line(*r, on=i == 0) for i, r in enumerate(write)) + name("Put in") + "".join(line(*r) for r in put)
    rest = f'<div style="margin: 5px -6px 0; border-top: 1px solid var(--line)">{fold(p, "More", "7", "Quote, code, numbered list…", pad=19).replace("min-height: 43px", "min-height: 38px").replace("gap: 10px", "gap: 13px", 1)}</div>'
    key = lambda k, t: f'<span style="display: inline-flex; align-items: center; gap: 6px">{kbd(*k)}{t}</span>'
    keys = f'<div style="margin: 0 -6px -6px; padding: 8px 15px 9px; border-top: 1px solid var(--line); display: flex; gap: 18px; {SMALL}; {MUT}">{key("↑↓", "Choose")}{key(["Enter"], "Put it in")}{key(["Esc"], "Close")}</div>'
    return f'<div role="menu" aria-label="Put something in" style="{POP}; width: 348px; font-size: 14px; line-height: 1.4">{rows}{rest}{keys}</div>'
def PageSlash(small=False, mode="Light"):
    p = Page()
    text = P_("An agent is quiet when nothing of it reaches Nonlinear: no note, no command, no changed file. After 30 minutes its claim ends.") + P_("These don’t count as quiet:", "margin-bottom: 8px")
    return shell("The menu behind /", p, INSIDE, article(p, INSIDE, state(p, "Not checked yet", "--mut", ""), text + empty(p, "Type a word, such as table", "/") + slash(p, small), small=small), small, mode)

# ------------------------------------------------ 3. The bar over chosen words
def bar(p):
    """What can be done with the chosen words. Everything here has a form in Markdown."""
    b = lambda name, t, extra="": f'<button aria-label="{name}" title="{name}" style="min-width: 32px; height: 32px; box-sizing: border-box; padding: 0 8px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: 0; border-radius: 6px; background: none; font-size: 15px; line-height: 1; white-space: nowrap; {extra}">{t}</button>'
    rule = '<span aria-hidden="true" style="width: 1px; height: 20px; margin: 0 4px; background: var(--line)"></span>'
    inner = b("What this is", f'Text<span style="display: flex; transform: rotate(90deg); {MUT}">{p.ic("chevron", 12)}</span>', "font-size: 14px; font-weight: 500") + rule
    inner += b("Bold", "B", "font-weight: 700") + b("Italic", "<em>I</em>", "font-weight: 500") + b("Crossed out", "<s>S</s>", "font-weight: 500") + b("Highlight", '<span style="padding: 2px 5px 3px; border-radius: 3px; background: linear-gradient(transparent 58%, color-mix(in srgb, var(--acc) 32%, transparent) 58%)">A</span>', "font-weight: 500") + b("Code", "&lt;/&gt;", "font-weight: 500; font-size: 14px")
    inner += rule + b("Link", f'{p.ic("link", 17)}Link', "font-size: 14px; font-weight: 500")
    return f'<span role="toolbar" aria-label="The chosen words" style="{POP}; position: absolute; z-index: 2; left: 50%; bottom: calc(100% + 7px); transform: translateX(-50%); padding: 4px; display: flex; align-items: center; font-weight: 400">{inner}</span>'
def PageChosen(small=False, mode="Light"):
    p = Page()
    chosen = f'<span style="position: relative; display: inline-block; background: color-mix(in srgb, var(--acc) 24%, transparent); border-radius: 2px">Distaff decides{bar(p)}</span>'
    return shell("The bar over chosen words", p, TITLE, article(p, TITLE, state(p, CHECKED), whole(p, P_(f"If two agents want the same thing, they settle it in the room. {chosen} if they can’t.")), small=small), small, mode)

# ------------------------------------------------ 4. No page yet
def PagesEmpty(small=False, mode="Light"):
    p = Page()
    go = f'<button style="{PRIM}">{p.ic("plus", 16)}New page</button>'
    after = f'<p style="margin: 26px 0 0; padding-top: 14px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.5; {MUT}">Your agents can read pages and write in them.<br>If a page is only for you, no agent sees it.</p>'
    text = "Write down what should last: how something works, what you decided, what you found out. A page can have lists, tables and pictures, and other pages inside it."
    return page("No page yet", p, sidebar(p, "docs", small) + main(head(p, small, quiet=True) + nothing(p, p.ic("docs", 34, "color: var(--acc)"), "No pages yet", text, go, small, after)), small, mode=mode)

# ------------------------------------------------ 5. What an agent has just changed
def place(n, inner, top_=0, high="100%", extra=""):
    """One of the places: a line at the left, and its number."""
    m = f'<span aria-label="Place {n}" style="position: absolute; left: -18px; top: {top_}px; height: {high}; width: 3px; border-radius: 2px; background: var(--acc)"></span><span aria-hidden="true" style="position: absolute; left: -46px; top: {top_ + 3}px; width: 20px; height: 20px; box-sizing: border-box; border-radius: 10px; background: var(--soft); color: var(--acc); {SMALL}; font-weight: 700; line-height: 20px; text-align: center">{n}</span>'
    return f'<div style="position: relative; {extra}">{m}{inner}</div>'
def PageChanged(small=False, mode="Light"):
    p = Page()
    did = strip_(p, p.av("Shetland", 22), "<strong>Shetland changed 3 places</strong>, a minute ago.", "Hide the marks", "Take them back").replace("margin: 0 0 16px", "margin: 0 0 8px")
    key = f'<p style="margin: 0 0 18px 14px; {SMALL}; {MUT}">{agents("Marked")} is new. {gone("Crossed out")} is gone.</p>'
    rows = ENDS[:3] + [STAYS] + ENDS[3:]
    text = place(1, P_(f"{FIRST}{gone('has to wait')} {agents('is told who has it')}.", "margin: 0"), extra="margin: 0 0 16px") + callout(p) + H3_("When it ends")
    text += place(2, grid(rows, new=(3,)), 1 + 38 * 3 + 4, "30px") + H3_("Still to decide")
    text += boxes(box(p, LONG, True), box(p, NOTES, True)).replace("margin: 0 0 16px", "margin: 0") + place(3, boxes(box(p, agents(SLEEP))), 3, "26px")
    return shell("What an agent has just changed", p, TITLE, article(p, TITLE, state(p, "Changed since it was checked", "--prog", "away"), text, did + key, small), small, mode)

# name: (title on the canvas, how it is drawn, small)
DP = [
 [("PageWrite", "A page that you write", PageWrite, False), ("PageSlash", "The menu behind /", PageSlash, False), ("PageChosen", "The bar over chosen words", PageChosen, False)],
 [("PagesEmpty", "No page yet", PagesEmpty, False), ("PageChanged", "What an agent has just changed", PageChanged, False)],
]
DP = [[(name, title_, told(draw), small) for name, title_, draw, small in row] for row in DP]
