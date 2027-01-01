"""Stage 7, the pages of a project: writing one, the menu behind "/", the bar over chosen words, no page yet, what an agent has just changed;
a table's menu, what there is to know about a page, two texts for one paragraph, paragraphs that an agent took out, versions, checking, and a page that only you see.
The page itself is calm and wide: what else there is to know about it (who links here, its versions) stands behind "About this page"."""
import re
from kit import *
from board import ISS, issue_link
from chats import SMALL, UL
from accounts import QUIET
from accounts_more import thumb
from daily import CARET, DOWN, GREY, page, switch
from more import tree
from rest import nothing
from routing import fold, radios, told
from screens import H2, MUT
from teams import GRIP, more
from together import agents, callout, strip_

# ------------------------------------------------ The frame
def head(p, small=False, quiet=False):
    """The project's head. The shared brain is in Room now, and what was called Docs is called Pages.
    `quiet`: something else on the screen is what to press first."""
    html = projhead(p, "docs", small)
    assert not quiet or PRIM in html
    return html.replace(PRIM, SEC) if quiet else html
def places(p, on, own=""):
    """The approved list of pages, with the open one marked. `own`: a page that only the owner sees."""
    row = re.compile(r'(<a href="[^"]*") +(style="[^"]*)("[^>]*>(?:(?!</a>).)*?<span style="flex: 1; min-width: 0">' + re.escape(on) + "</span>)", re.S)
    html = tree(p, "")
    if own:
        other = re.search(r'<a [^>]*>(?:(?!</a>).)*?How Linear sends issues</span></a>', html, re.S)[0]
        label = re.search(r'<div>(<h2 [^>]*>)Mockups</h2>', html)
        html = html.replace(label[0], f'<div>{label[1]}Only me</h2>{other.replace("How Linear sends issues", own)}</div>{label[0]}', 1)
    html, n = row.subn(r'\1 aria-current="page" \2background: var(--sel); --ko: var(--sel); font-weight: 600\3', html)
    assert n == 1, on
    return html
def shell(title, p, on, art, small=False, mode="Light", side="", own=""):
    """In the smallest window the list of pages is put away, as on the page with several people in it."""
    cols = art + side if small else places(p, on, own) + art + side
    return page(title, p, sidebar(p, "docs", small) + main(head(p, small) + f'<div style="flex: 1; min-height: 0; display: flex">{cols}</div>'), small, mode=mode)
def state(p, t, c="--done", ic="seal"):
    return f'<span style="--ko: var(--panel); display: inline-flex; align-items: center; gap: 6px; {"font-weight: 600; " if c != "--mut" else ""}color: var({c})">{p.ic(ic, 18) if ic else ""}{t}</span>'
def article(p, title, how, inner, top_="", small=False, whose="Fred", here="", opened=False, lone=False, edit=""):
    """A page: its name, whose it is, how far it can be trusted, and then only the text. `how`: that state. `here`: who else is in it now.
    `opened`: what there is to know about it stands at the right.
    In the smallest window the list of pages is behind the button beside the name. `lone`: without that button."""
    about = f'<button aria-expanded="false" style="height: 30px; padding: 0 9px; border: 0; border-radius: 7px; background: none; font-weight: 500; white-space: nowrap; {MUT}">About this page</button>'
    if here: about = about.replace(">About", f">{p.av(here, 20)}About").replace('style="', 'style="display: inline-flex; align-items: center; gap: 7px; ', 1)
    if opened: about = about.replace('"false"', '"true"').replace("background: none; font-weight: 500", "background: var(--sel); --ko: var(--sel); font-weight: 600").replace(MUT, "color: var(--ink)")
    if small and opened: about = ""  # no room beside the open column, which has its own way to close
    line = f'<div style="margin: 9px 0 20px; display: flex; flex-wrap: wrap; align-items: center; gap: 7px 18px; min-height: 30px; font-size: 14px"><span style="display: inline-flex; align-items: center; gap: 7px">{p.av(whose, 22)}{"Your" if whose == "Fred" else whose + "’s"} page</span>{edit or page_edit()}{how}<span style="margin-left: auto; margin-right: -7px; display: flex; align-items: center; gap: 2px">{about}{more(p)}</span></div>'
    pages = f'<button aria-label="Show the list of pages" style="position: absolute; right: calc(100% + 8px); top: 1px; width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("list", 19)}</button>' if small and not lone else ""
    return f'<article style="flex: 999 1 480px; min-width: 0; box-sizing: border-box; padding: {"18px 20px 0 46px" if small and opened else "18px 52px 0" if small else "34px 40px 0" if opened else "34px 64px 0"}"><div style="max-width: 624px; margin: 0 auto; font-size: 16px; line-height: 1.6; text-wrap: pretty{"; position: relative" if pages else ""}">{pages}<h2 style="margin: 0; font-size: {27 if small else 32}px; line-height: 1.15; font-weight: 700">{title}</h2>{line}{top_}{inner}</div></article>'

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
    if small:  # the two groups side by side, so that all of it fits below the line
        half = lambda t, xs, wide=1: f'<section style="flex: {wide}; min-width: 0">{name(t)}{"".join(xs)}</section>'
        rows = f'<div style="display: flex; gap: 6px">{half("Write", [line(*r, on=i == 0) for i, r in enumerate(write)])}<span aria-hidden="true" style="width: 1px; margin: 3px 0; background: var(--line)"></span>{half("Put in", [line(*r) for r in put], 1.2)}</div>'
    return f'<div role="menu" aria-label="Put something in" style="{POP}; width: {624 if small else 348}px; font-size: 14px; line-height: 1.4">{rows}{rest}{keys}</div>'
def PageSlash(small=False, mode="Light"):
    p = Page()
    text = P_("An agent is quiet when nothing of it reaches Nonlinear: no note, no command, no changed file. After 30 minutes its claim ends.") + P_("These don’t count as quiet:", "margin-bottom: 8px")
    if small: text = P_("An agent is quiet when nothing of it reaches Nonlinear. After 30 minutes its claim ends.", "margin-bottom: 10px")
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
    return shell("What an agent has just changed", p, TITLE, article(p, TITLE, state(p, "Changed since it was checked", "--prog", "away"), text, did + key, small, edit=page_edit("Shetland", 40, "1 min ago")), small, mode)

# ------------------------------------------------ 6. A table's menu
def PageTable(small=False, mode="Light"):
    """One menu for the cell that you are in: its row at the left, its column at the right."""
    p = Page()
    at, high = 3, 38
    top_ = 1 + at * high
    grip = "position: absolute; box-sizing: border-box; display: grid; place-items: center; border: 1px solid var(--line); border-radius: 6px; background: var(--card); --ko: var(--card)"
    row = f'<span aria-hidden="true" style="{grip}; left: -9px; top: {top_ + 7}px; width: 18px; height: 24px">{GRIP}</span>'
    col_ = f'<span aria-hidden="true" style="{grip}; left: 71%; top: -9px; width: 24px; height: 18px"><span style="display: flex; transform: rotate(90deg)">{GRIP}</span></span>'
    cell = f'<span aria-hidden="true" style="position: absolute; left: 42%; right: 0; top: {top_}px; height: {high}px; box-sizing: border-box; border: 2px solid var(--acc); border-radius: 0 0 9px 0"></span>'
    line = lambda t, off=False, on=False: menuline("", t, on=on).replace("gap: 10px", "gap: 0").replace('style="', GREY if off else 'style="', 1)
    rule = '<div style="margin: 5px 3px; border-top: 1px solid var(--line)"></div>'
    part = lambda name, lines: f'<section style="flex: 1"><h3 style="margin: 0; padding: 5px 9px 4px; {SMALL}; font-weight: 500; {MUT}">{name}</h3>{"".join(lines)}</section>'
    menu = f'<div role="menu" aria-label="This table" style="{POP}; position: absolute; z-index: 2; left: 296px; top: calc(100% + 9px); width: 368px; display: flex; gap: 6px; font-size: 14px; line-height: 1.4">'
    menu += part("This row", [line("Put one above"), line("Put one below", on=True), line("Move it up"), line("Move it down", True), rule, line("Take it away")]) + '<span aria-hidden="true" style="width: 1px; margin: 3px 0; background: var(--line)"></span>'
    menu += part("This column", [line("Put one at the left"), line("Put one at the right"), line("Move it left"), line("Move it right", True), rule, line("Take it away")]) + "</div>"
    text = P_(FIRST + "is told who has it.") + callout(p) + H3_("When it ends") + f'<div style="position: relative">{grid(ENDS)}{row}{col_}{cell}{menu}</div>' + H3_("Still to decide") + boxes(box(p, LONG, True), box(p, NOTES, True), box(p, SLEEP))
    return shell("The menu of a table", p, TITLE, article(p, TITLE, state(p, CHECKED), text, small=small), small, mode)

# ------------------------------------------------ 7. About this page, while an agent reads it
def part_(name, inner, first=False, gap=9):
    return f'<section style="display: flex; flex-direction: column; gap: {gap}px{"" if first else "; padding-top: 18px; border-top: 1px solid var(--line)"}">{H2(name)}{inner}</section>'
def about(p, small=False):
    """What there is to know about a page. It opens with a press and stays open until the next one."""
    note = lambda t: f'<span style="{SMALL}; {MUT}">{t}</span>'
    here = f'<span style="display: flex; align-items: center; gap: 9px">{p.av("Merino", 26)}<span style="line-height: 1.3"><strong>Merino</strong><br>{note("Reading for NON-14")}</span></span>'
    turn = f'<span style="display: flex; transform: rotate(90deg); {MUT}">{p.ic("chevron", 12)}</span>'
    fact = lambda t, v, press=True: f'<div style="display: flex; align-items: center; min-height: 30px"><span style="flex: 1; {MUT}">{t}</span>' + (f'<button aria-haspopup="menu" style="display: inline-flex; align-items: center; gap: 6px; height: 28px; margin-right: -6px; padding: 0 6px; border: 0; border-radius: 6px; background: none; font-weight: 500">{v}{turn}</button>' if press else f'<span style="font-weight: 500">{v}</span>') + "</div>"
    facts = f'<div>{fact("Looked after by", p.av("Fred", 20) + "You")}{fact("Checked", "Today, 11:20 AM", False)}{fact("Good until", "January 23")}</div>'
    share_row = f'<div style="display: flex; align-items: center; min-height: 30px; margin-top: 2px"><span style="flex: 1; {MUT}">Your agents</span><a href="PageShare.dc.html" style="display: inline-flex; align-items: center; gap: 5px; font-weight: 600; color: var(--acc)">Can write · Share…</a></div><p style="margin: 2px 0 0; line-height: 1.4">{note("Change what your agents or other people can do under “Share…”.")}</p>'
    back = lambda ic, t, href="Docs.dc.html": f'<a href="{href}" style="display: flex; gap: 9px; line-height: 1.4">{ic}<span>{t}</span></a>'
    links = back(p.ic("file"), "Writing a good brief") + back(p.st("progress"), f"NON-14, {ISS[14][2]}", "IssuePage.dc.html") + back(p.ic("rooms"), "Everyone, on Monday", "Rooms.dc.html")
    versions = "".join(f'<li style="line-height: 1.4">{t}<br>{note(when)}</li>' for t, when in [("Merino edited the page", "Today, 2:35 PM"), ("You checked it", "Today, 11:20 AM"), ("Merino added the 30 minutes", "Yesterday")])
    away = f'<button aria-label="Close this column" style="position: absolute; right: 14px; top: 18px; width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close", 17)}</button>' if small else ""
    versions = f'<ul style="{UL}; display: flex; flex-direction: column; gap: 9px">{versions}</ul><button style="{SEC}; align-self: flex-start">{p.ic("undo", 16)}See all</button>'
    return f'<aside aria-label="About this page" style="--ko: var(--panel); {"position: relative; overflow: hidden; " if small else ""}flex: 0 0 256px; box-sizing: border-box; padding: 24px 18px; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 20px">{part_("Here now", here, True).replace("</h2>", "</h2>" + away, 1)}{part_("This page", facts + share_row, gap=6)}{part_("Pages that link here", links)}{part_("Versions", versions)}{thumb(6, 420).replace("right: 12px", "right: 4px") if small else ""}</aside>'
def PageAbout(small=False, mode="Light"):
    p = Page()
    last = P_(f"What is still missing: {issue(p, 17)}", "margin-bottom: 12px")
    return shell("About this page, while an agent reads it", p, TITLE, article(p, TITLE, state(p, CHECKED), whole(p, last).replace("height: 38px; padding: 0 14px", "height: 38px; padding: 7px 14px" if small else "height: 38px; padding: 0 14px"), small=small, here="Merino", opened=True), small, mode, about(p, small))

# ------------------------------------------------ 8. Two texts for one paragraph
def panel(inner, label): return f'<section aria-label="{label}" style="--ko: var(--card); margin: 0 0 20px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); overflow: hidden; font-size: 14px; line-height: 1.45">{inner}</section>'
def bullets(*lines): return f'<ul style="margin: 0 0 16px; padding: 0 0 0 21px">{"".join(f"<li style=\"padding: 2px 0 2px 4px\">{t}</li>" for t in lines)}</ul>'
def PageBoth(small=False, mode="Light"):
    """Yours is in the page. The other one lies beside it until you have looked."""
    p = Page()
    one = lambda who, name, sub, t, edge="": f'<div style="flex: 1; min-width: 0; padding: 14px 18px 17px{edge}"><div style="display: flex; align-items: center; gap: 9px; margin-bottom: 9px">{p.av(who, 26)}<span style="line-height: 1.3"><strong>{name}</strong><br><span style="{SMALL}; {MUT}">{sub}</span></span></div><p style="margin: 0; font-size: 16px; line-height: 1.6">{t}</p></div>'
    two = f'<div style="display: flex">{one("Fred", "You", "This is on the page", f"A claim ends after {agents("45")} quiet minutes.")}{one("Shetland", "Shetland", "Wrote this meanwhile, 2 min ago", f"A claim ends after 30 quiet minutes. {agents("A file that changes counts, too.").replace("padding", "display: inline-block; line-height: 1.45; padding", 1)}", "; border-left: 1px solid var(--line)")}</div>'
    foot = f'<div style="display: flex; align-items: center; gap: 8px; padding: 10px 12px 10px 18px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)"><span style="flex: 1">What about Shetland’s?</span><button style="{SEC}">Take it</button><button style="{SEC}">Keep both</button><button style="{SEC}">Leave it</button></div>'
    head_ = '<h3 style="margin: 0; padding: 11px 18px; border-bottom: 1px solid var(--line); font-size: 15px; font-weight: 700">You both changed this paragraph</h3>'
    text = P_(FIRST + "is told who has it.") + panel(head_ + two + foot, "You both changed this paragraph") + H3_("When it ends") + grid(ENDS[:3]) + H3_("Still to decide") + boxes(box(p, NOTES, True), box(p, SLEEP))
    return shell("You both changed this", p, TITLE, article(p, TITLE, state(p, CHECKED), text, small=small, here="Shetland", edit=page_edit("you")), small, mode)

# ------------------------------------------------ 9. Paragraphs that an agent took out
def PageLeftOut(small=False, mode="Light"):
    p = Page()
    did = strip_(p, p.av("Niddy", 22), "<strong>Niddy took out 2 paragraphs</strong>, a minute ago.", "Put them back", "Leave them out").replace("margin: 0 0 16px", "margin: 0 0 18px")
    mine = ["When I’m at lunch, nothing should end. Ask me first, and wait until I’m back.", "The night counts, too. If an agent stops at 2 AM, its issue is free again at 2:30."]
    out = f'<div style="margin: 0 0 20px; padding: 12px 18px 15px; border: 1.5px dashed var(--mut); border-radius: 9px"><p style="margin: 0 0 7px; {SMALL}; font-weight: 600">You wrote this. It isn’t on the page any more.</p>{P_(mine[0], f"margin-bottom: 10px; {MUT}")}{P_(mine[1], f"margin-bottom: 0; {MUT}")}</div>'
    text = P_("An agent is quiet when nothing of it reaches Nonlinear: no note, no command, no changed file. After 30 minutes its claim ends.") + out + H3_("What doesn’t count as quiet") + bullets("It writes a note on the issue", "It runs a command", "A file in its worktree changes")
    text += H3_("What happens then") + P_("The claim ends and the notes stay. Then somebody else can take the issue.")
    return shell("An agent took out what you wrote", p, INSIDE, article(p, INSIDE, state(p, "Not checked yet", "--mut", ""), text, did, small, edit=page_edit("Niddy", 40, "1 min ago")), small, mode)

# ------------------------------------------------ 10. Versions, two side by side
VERSIONS = [("Shetland", "Now", "Shetland changed 3 places at 2:40 PM"), ("Fred", "Today, 11:20 AM", "You checked it"), ("Niddy", "Today, 9:05 AM", "Niddy left out 2 paragraphs, so this one wasn’t taken"),
            ("Merino", "Yesterday, 4:12 PM", "Merino added the 30 minutes"), ("Fred", "December 12", "You began this page")]
def versionlist(p, on):
    def one(i, v):
        who, when, what = v
        look = "background: var(--sel); --ko: var(--sel)" if i == on else "background: none"
        return f'<li><button {"aria-current=\"true\" " if i == on else ""}style="display: flex; align-items: flex-start; gap: 10px; width: 100%; box-sizing: border-box; padding: 9px 10px 10px; border: 0; border-radius: 7px; text-align: left; line-height: 1.4; {look}">{p.av(who, 24)}<span style="flex: 1; min-width: 0"><span style="font-weight: 600">{when}</span><br><span style="{SMALL}; {MUT}">{what}</span></span></button></li>'
    back = f'<a href="Docs.dc.html" style="display: inline-flex; align-items: center; gap: 8px; height: 30px; padding: 0 10px; font-weight: 500; {MUT}"><span style="display: flex; transform: rotate(180deg)">{p.ic("chevron", 13)}</span>{TITLE}</a>'
    return f'<section aria-label="Versions" style="--ko: var(--panel); flex: 0 0 262px; box-sizing: border-box; padding: 14px 10px; border-right: 1px solid var(--line)">{back}<h2 style="margin: 10px 0 8px; padding: 0 10px; font-size: 15px; font-weight: 700">Versions</h2><ul style="{UL}; display: flex; flex-direction: column; gap: 2px">{"".join(one(i, v) for i, v in enumerate(VERSIONS))}</ul></section>'
def PageVersions(small=False, mode="Light"):
    """The older one at the left, the page as it is now at the right. The same piece stands at the same height."""
    p = Page()
    tight = lambda t: t.replace("height: 38px; padding: 0 14px", "height: 36px; padding: 6px 11px").replace("font-size: 15px; line-height: 1.4", "font-size: 14px; line-height: 1.35").replace("width: 42%", "width: 41%")
    h = lambda t: f'<h3 style="margin: 8px 0 0; font-size: 17px; line-height: 1.3; font-weight: 700">{t}</h3>'
    para = lambda t: f'<p style="margin: 0">{t}</p>'
    pair = [(para(f"{FIRST}{gone('has to wait')}."), para(f"{FIRST}{agents('is told who has it')}."), 19),
            (callout(p).replace("margin: 0 0 6px", "margin: 0"),) * 2 + (False,), (h("When it ends"),) * 2 + (False,),
            (tight(grid(ENDS)), tight(grid(ENDS[:3] + [STAYS] + ENDS[3:], new=(3,))), 162 if small else 124), (h("Still to decide"),) * 2 + (False,),
            (boxes(box(p, LONG, True), box(p, NOTES, True)).replace("margin: 0 0 16px", "margin: 0"), boxes(box(p, LONG, True), box(p, NOTES, True), box(p, agents(SLEEP))).replace("margin: 0 0 16px", "margin: 0"), 78)]
    left_, right_ = ("padding: 0 14px 0 18px", "padding: 0 14px 0 34px; border-left: 1px solid var(--line)") if small else ("padding: 0 22px 0 26px", "padding: 0 22px 0 38px; border-left: 1px solid var(--line)")
    def lead(name, sub, go): return f'<div style="display: flex; align-items: center; gap: 12px; min-height: 62px"><span style="flex: 1; min-width: 0; line-height: 1.35"><strong style="font-size: 15px{"; display: inline-flex; align-items: center; gap: 6px" if small else ""}">{name}{DOWN(p, 12) if small and go else ""}</strong><br><span style="{SMALL}; {MUT}">{sub}</span></span>{go}</div>'
    cells = f'<div style="{left_}">{lead("Today, 11:20 AM", "You checked it", f"<button style=\"{PRIM}\">{p.ic("undo", 16)}Put this one back</button>")}</div><div style="{right_}">{lead("Now", "With what Shetland changed", "")}</div>'
    cells = cells.replace("padding: 0 14px" if small else "padding: 0 22px", "border-bottom: 1px solid var(--line); padding: 0 14px" if small else "border-bottom: 1px solid var(--line); padding: 0 22px")
    for i, (a, b, new) in enumerate(pair):
        f = f'<span title="Shetland wrote this" style="position: absolute; left: {8 if small else 10}px; top: {new}px; display: flex">{p.av("Shetland", 20)}</span>' if new else ""
        up = "18px" if i == 0 else "8px"
        cells += f'<div style="{left_}; padding-top: {up}; padding-bottom: 8px">{a}</div><div style="position: relative; {right_}; padding-top: {up}; padding-bottom: 8px">{f}{b}</div>'
    foot = f'<p style="margin: 0; padding: 12px 26px 14px; border-top: 1px solid var(--line); {SMALL}; {MUT}">{agents("Marked")} is new. {gone("Crossed out")} is gone. Putting one back makes a new version, so what is there now stays in the list.</p>'
    body = f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column"><div style="flex: 1; min-height: 0; {"overflow: hidden; " if small else ""}display: grid; grid-template-columns: calc(50% - 6.5px) calc(50% + 6.5px); grid-template-rows: repeat({len(pair)}, auto) 1fr; font-size: 15px; line-height: 1.55; text-wrap: pretty">{cells}</div>{foot}</div>'
    return page("Two versions side by side", p, sidebar(p, "docs", small) + main(head(p, small, quiet=True) + f'<div style="flex: 1; min-height: 0; display: flex">{"" if small else versionlist(p, 1)}{body}</div>'), small, mode=mode)

# ------------------------------------------------ 11. A page that needs a fresh look
BRIEF = "Writing a good brief"
FRESH = lambda p: state(p, "Needs a fresh look", "--prog", "away")
def answers(*names):
    """The answers to a question, side by side. None is filled, so nobody presses one without reading."""
    return f'<div style="display: flex; gap: 8px">{"".join(f"<button style=\"{SEC}\">{n}</button>" for n in names)}</div>'
def PageCheck(small=False, mode="Light"):
    p = Page()
    ask = f'<div style="padding: 15px 18px 17px"><h3 style="margin: 0; font-size: 15px; font-weight: 700">Is this page still right?</h3><p style="margin: 3px 0 14px">It was good until December 3. Nobody has checked it since.</p>'
    label = lambda t: f'<span style="flex: none; width: 104px; font-weight: 600">{t}</span>'
    ask += f'<div style="display: flex; align-items: center; margin-bottom: 9px">{label("Good for")}{radios(p, "Good for", "1 month", "1 month", "3 months", "Until a day…", "For good")}<span style="margin-left: 12px; {MUT}">until January 16</span></div>'
    ask += f'<div style="display: flex; align-items: center; margin-bottom: 15px">{label("How you know")}<span role="textbox" aria-label="How you know" style="flex: 1; box-sizing: border-box; height: 32px; padding: 0 11px; border: 1px solid var(--line); border-radius: 7px; background: var(--panel); line-height: 30px; {MUT}">You can leave this empty</span></div>'
    ask += answers("Yes, it is still right", "No, it needs work…", "Not now") + "</div>"
    text = P_("A brief is what an agent reads before it begins. It says what is wanted, and how somebody can tell that it is done.") + H3_("What belongs in it")
    text += bullets("One sentence on what is wanted", "“Done means”, with lines that can be shown to work", "What was tried before, and why it didn’t work", "The pages that help, at most 5") + H3_("What doesn’t") + P_("How to do it. The agent finds its own way, and asks if it can’t.")
    return shell("A page that needs a fresh look", p, BRIEF, article(p, BRIEF, FRESH(p), text, panel(ask, "Is this page still right?"), small, whose="Distaff"), small, mode)
WRONG = (760, 344)
def PageWrong(mode="Light"):
    """The second answer, opened: a small sheet with only the top of the page."""
    p = Page()
    line = f'<div role="textbox" aria-label="What is wrong with it?" style="margin: 9px 0 11px; padding: 8px 12px 10px; min-height: 48px; border: 1.5px solid var(--acc); border-radius: 8px; background: var(--panel); font-size: 15px; line-height: 1.5">The pages that fit are missing. A brief names them now, too.{CARET}</div>'
    ask = f'<div style="padding: 15px 18px 17px"><h3 style="margin: 0; font-size: 15px; font-weight: 700">What is wrong with it?</h3>{line}<p style="margin: 0 0 14px; {MUT}">The page keeps “Needs a fresh look”, and your words stand beside it.</p>{answers("Make an issue of it…", "Only keep my words", "Back")}</div>'
    return wrap("A page that needs work", article(p, BRIEF, FRESH(p), "", panel(ask, "What is wrong with it?"), True, whose="Distaff", lone=True), p, *WRONG, "box-sizing: border-box; height: 100vh; overflow: hidden; display: flex; background: var(--panel)", mode=mode)

# ------------------------------------------------ 12. A page that only you see
UNSURE = "What I’m not sure about"
def PagePrivate(small=False, mode="Light"):
    """A page that only you see: Share… opens the two-part window (Your agents, and Other people)."""
    p = Page()
    line = f'<div style="display: flex; align-items: center; gap: 10px; padding: 9px 8px 9px 18px; background: var(--well); --ko: var(--well)">{p.ic("person", 18)}<span style="flex: 1"><strong>Only you see this page.</strong> No agent does, either.</span><a href="PageShare.dc.html" aria-expanded="true" style="{SEC}; height: 30px; background: var(--sel); --ko: var(--sel)">Share…</a></div>'
    agents_row = f'<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px"><span style="font-size: 15px; font-weight: 700">Your agents</span>{radios(p, "Your agents", "Can’t see it", "Can’t see it", "Can read", "Can suggest", "Can write")}</div>'
    other_line = f'<div style="margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--line); display: flex; align-items: center; gap: 8px; {SMALL}"><strong style="color: var(--ink)">Other people</strong><span style="{MUT}">Sharing with other people is off.</span><a href="AllShares.dc.html" style="margin-left: auto; font-weight: 600; color: var(--acc); white-space: nowrap">Turn on…</a></div>'
    ask = f'<div style="padding: 14px 18px 14px; border-top: 1px solid var(--line)">{agents_row}<p style="margin: 8px 0 0; {SMALL}; {MUT}">All agents of this project follow this choice. What an agent reads goes to the company behind it.</p>{other_line}</div>'
    text = P_("Things that I want to think about before I ask anybody.") + H3_("About the agents") + bullets("Is 30 minutes too short? I often leave for longer than that.", "Do I need two Claude accounts, or is one enough?", "Which of them should check the work of the others?")
    text += H3_("About Nonlinear") + bullets("Would anybody else want to use it?", f"Who could try it first?{CARET}")
    return shell("A page that only you see", p, UNSURE, article(p, UNSURE, state(p, "Can’t see it", "--ink", "person"), text, panel(line + ask, "Share this page"), small, edit=page_edit("you")), small, mode, own=UNSURE)

# name: (title on the canvas, how it is drawn, small)
DP = [
 [("PageWrite", "A page that you write", PageWrite, False), ("PageSlash", "The menu behind /", PageSlash, False), ("PageChosen", "The bar over chosen words", PageChosen, False)],
 [("PagesEmpty", "No page yet", PagesEmpty, False), ("PageChanged", "What an agent has just changed", PageChanged, False)],
 [("PageTable", "The menu of a table", PageTable, False), ("PageAbout", "About this page, while an agent reads it", PageAbout, False), ("PageBoth", "You both changed this paragraph", PageBoth, False), ("PageLeftOut", "An agent took out what you wrote", PageLeftOut, False)],
 [("PageVersions", "Two versions side by side", PageVersions, False), ("PageCheck", "A page that needs a fresh look", PageCheck, False), ("PageWrong", "A page that needs work", PageWrong, WRONG), ("PagePrivate", "A page that only you see", PagePrivate, False)],
]
def small_(draw): return lambda: draw(True)
def dark_(draw): return lambda: draw(mode="Dark")
DP += [[(name + "Small", title_ + ", small window", small_(draw), True) for name, title_, draw in [("PageWrite", "A page that you write", PageWrite), ("PageSlash", "The menu behind /", PageSlash), ("PageAbout", "About this page", PageAbout), ("PageBoth", "You both changed this paragraph", PageBoth), ("PageVersions", "Two versions side by side", PageVersions)]],
       [(name + "Dark", title_ + ", dark", dark_(draw), False) for name, title_, draw in [("PageWrite", "A page that you write", PageWrite), ("PageSlash", "The menu behind /", PageSlash), ("PageChanged", "What an agent has just changed", PageChanged), ("PageBoth", "You both changed this paragraph", PageBoth), ("PageVersions", "Two versions side by side", PageVersions)]]]
DP = [[(name, title_, told(newest(draw)), small) for name, title_, draw, small in row] for row in DP]
