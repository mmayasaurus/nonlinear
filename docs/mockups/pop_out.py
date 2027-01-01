"""Keep something in view, or pop it out: Task 14e of stage 4 (set popout, January 1, 2027).

A tab can stay at the side of the main window while the rest changes, or leave the row and become a small
window without a sidebar. The main window, its tabs, the board, a conversation and the menus are those of
`teams_and_agents.py`; the desktop is that of `needs_you.py`; the questions are those of `waiting.py`.
"""
import daily
import planning
import teams_and_agents as ta
from chats import CHATS, SMALL, UL, chat, grid_, gridtool, has, mark, panes, said, tool
from docs_pages import TITLE as PAGE
from kit import *
from needs_you import desktop, field
from screens import MUT
from workbench_more import LOCK
from yours import views

KEPT = "Merino"
BEHIND = ".nl .behind [role=tooltip]{display:none}"  # a window in the back shows no tip that was open
HERE = "background: var(--sel); --ko: var(--sel); font-weight: 600"
RULE = '<span style="display: block; margin: 5px 4px; border-top: 1px solid var(--line)"></span>'
# The three buttons of a window on the Mac, without the colors of anybody's system.
DOTS = ('<span aria-hidden="true" style="flex: none; display: flex; gap: 7px">'
        + '<span style="width: 11px; height: 11px; border-radius: 6px; background: var(--line)"></span>' * 3 + '</span>')


# ------------------------------------------------ Kept in view
def keep_icon(size=16):
    """A window with its right part filled: what is kept in view. The icon sidepanel is that of Pin tab."""
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" '
            f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: none">'
            f'<path d="M4.3 5.2c5-.3 10.2-.3 15.4 0 .2 4.5.2 9.1 0 13.6-5.2.3-10.4.3-15.4 0-.3-4.5-.3-9.1 0-13.6z"></path>'
            f'<path d="M13.8 5.3c2-.1 3.9-.1 5.9 0 .2 4.5.2 9 0 13.4-2 .1-3.9.1-5.9 0z" fill="currentColor"></path></svg>')


def side(p, small=False):
    """The sidebar of the tab drawings, with the project open instead of the page."""
    s = ta.pinned_side(p, small).replace(f'style="{HERE}; ', 'style="', 1)
    end = s.find(">Claims and status</span></a>")
    if end > 0:
        start = s.rindex("<a ", 0, end)
        s = s[:start] + s[start:end].replace('style="', f'style="{HERE}; ', 1) + s[end:]
    return s


def board(p, small=False, narrow=False):
    head = projhead(p, "issues", True)
    if narrow:
        head = head.replace("height: 30px; padding: 0 11px", "height: 30px; padding: 0 8px").replace("gap: 8px 18px", "gap: 8px 12px", 1)
    inner = head + views(p, "board", small) + daily.boardbody(p, True)
    return (f'<section aria-label="Claims and status" style="--ko: var(--panel); flex: 1; min-width: 0; min-height: 0; '
            f'display: flex; flex-direction: column; background: var(--panel)">{inner}</section>')


def kept_sign(p):
    """The quiet sign in the head of what is kept. A press lets it go back into the row."""
    return (f'<button aria-pressed="true" title="Stop keeping in view" style="flex: none; display: inline-flex; '
            f'align-items: center; gap: 5px; height: 26px; margin-right: 2px; padding: 0 8px; border: 0; border-radius: 7px; '
            f'background: var(--well); --ko: var(--well); {SMALL}; font-weight: 600; {MUT}">{keep_icon(15)}Kept in view</button>')


def kept_chat(p):
    html = ta.claims_chat(p)
    html = html.replace(gridtool("fill", "Fill the page"), "", 1).replace(f'<span style="{MUT}">{CHATS["merino"][3]}</span>', "", 1)
    at = html.index('<span style="position: relative; display: inline-flex; align-items: center; gap: 3px">')
    return html[:at] + kept_sign(p) + html[at:]


def kept_tab(p):
    face, _ = ta.chat_tab(p, KEPT, f"{KEPT} needs you")
    return (f'<span style="flex: 1"></span><a role="tab" aria-selected="true" tabindex="-1" aria-label="{KEPT} needs you, kept in view" '
            f'style="flex: none; display: flex; align-items: center; gap: 8px; height: 32px; box-sizing: border-box; padding: 0 10px; '
            f'border-radius: 8px; background: var(--panel); --ko: var(--panel); box-shadow: 0 0 0 1px var(--line); font-weight: 600">'
            f'{face}{KEPT}<span title="Kept in view" style="display: flex; {MUT}">{keep_icon(15)}</span></a>')


def after_new_tab(html, more):
    at = html.index("</button>", html.index('aria-label="New tab"')) + len("</button>")
    return html[:at] + more + html[at:]


def edge_button(p):
    """In the smallest window only the board fits. The face at the edge brings the conversation up over it."""
    face, _ = ta.chat_tab(p, KEPT, f"{KEPT} needs you")
    face = face.replace(p.av(KEPT, 20), p.av(KEPT, 28))
    return (f'<button aria-label="Show {KEPT}" title="Show {KEPT}" style="--ko: var(--card); position: absolute; z-index: 2; right: 8px; '
            f'top: 70%; width: 50px; height: 60px; display: grid; place-items: center; padding: 0; '
            f'border: 1px solid var(--line); border-right: 0; border-radius: 10px 0 0 10px; background: var(--card); '
            f'box-shadow: -6px 0 18px rgba(10, 14, 20, .12)">{face}</button>')


def tab_list(p, with_chat=False, asked=False, small=False):
    doc = p.ic("docs", 17, "color: var(--rev)")
    tabs = [(wave("--prog", 18), "Claims and status", True)]
    if with_chat:
        face, name = ta.chat_tab(p, KEPT, f"{KEPT} needs you")
        tabs.append((face, name, False, asked))
    tabs += [(doc, PAGE), (p.ic("rooms", 17), "Everyone")]
    if not small:
        tabs.append((p.ic("mock", 17, "color: var(--merg)"), "Night shift at a glance"))
    return tabs


def put_away(p):
    """The conversation goes back to the button at the edge."""
    arrow = p.ic("chevron", 16)
    return (f'<button aria-label="Put it away" title="Put it away" style="flex: none; width: 28px; height: 28px; display: grid; '
            f'place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{arrow}</button>')


def over_board(p):
    """In the smallest window the kept conversation lies over the right part of the board."""
    html = ta.claims_chat(p, True).replace(tool(p, "close", "Close this half"), put_away(p), 1)
    at = html.index('<span style="position: relative; display: inline-flex; align-items: center; gap: 3px">')
    html = html[:at] + kept_sign(p) + html[at:]
    return (f'<div style="position: absolute; z-index: 2; right: 8px; top: 46px; bottom: 8px; width: 450px; display: flex; '
            f'border: 1px solid var(--line); border-radius: 10px; overflow: hidden; background: var(--panel); --ko: var(--panel); '
            f'box-shadow: -14px 0 36px rgba(10, 14, 20, .2)">{html}</div>')


def KeepInViewOpen(mode="Light"):
    p = Page()
    html = ta.window("The kept conversation over the board", p, side(p, True), tab_list(p, small=True),
                     board(p, True, True), True, mode, over=over_board(p))
    return html.replace("flex: 0 0 184px", "flex: 0 0 206px", 1)


def KeepInView(small=False, mode="Light"):
    p = Page()
    if small:
        html = ta.window("The board, and a conversation kept at the edge", p, side(p, True), tab_list(p, small=True),
                         board(p, True, True), True, mode, over=edge_button(p))
        return html.replace("flex: 0 0 184px", "flex: 0 0 206px", 1)
    body = panes(board(p, narrow=True), kept_chat(p), a=62)
    html = ta.window("A conversation kept in view beside a board", p, side(p), tab_list(p), body, mode=mode)
    return after_new_tab(html, kept_tab(p))


# ------------------------------------------------ The menu of a tab
def PopOutMenu():
    p = Page()
    items = [(p.ic("plus", 17), "Open in new tab"), (p.ic("pin", 17), "Unpin from sidebar"), (p.ic("link", 17), "Copy link"), None,
             (p.ic("sidepanel", 17), "Pin tab"), (keep_icon(17), "Keep in view"), (grid_("float", 17), "Pop out"),
             (p.ic("mac", 17), "Open in new window"), None,
             (p.ic("close", 17), "Close tab", kbd("⌘", "W")), (p.ic("list", 17), "Close other tabs"), None,
             (p.ic("undo", 17), "Reopen closed tab", kbd("⇧", "⌘", "T"))]
    menu = ta.popup(items, "left: 296px; top: 42px", 280, selected=6).replace('role="menu"', f'role="menu" aria-label="{KEPT}"', 1)
    return ta.window("The menu of a tab", p, side(p), tab_list(p, True, True), board(p), menu=menu)


# ------------------------------------------------ Small windows on the desktop
def inside(draw):
    """What the window of another drawing holds, without the page around it, and its Page."""
    caught = {}

    def catch(title, body, page_, w, h, root_style, **more):
        caught.update(body=body, page=page_, w=w, h=h, css=more.get("extra_css", ""))
        return ""
    real, daily.wrap = daily.wrap, catch
    try:
        draw()
    finally:
        daily.wrap = real
    return caught


def main_window(p, draw, place):
    """Nonlinear's main window, as another drawing shows it, standing somewhere on the desktop."""
    got = inside(draw)
    q = got["page"]
    for mine, theirs in ((p.icons, q.icons), (p.stats, q.stats), (p.avs, q.avs), (p.pris, q.pris)):
        for x in theirs:
            p._add(mine, x)
    return (f'<div class="behind" aria-label="Nonlinear, main window" style="--ko: var(--side); position: absolute; {place}; width: {got["w"]}px; '
            f'display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; '
            f'background: var(--side); box-shadow: 0 18px 50px rgba(10, 14, 20, .22)">'
            f'<div style="flex: none; display: flex; align-items: center; height: 26px; padding: 0 14px">{DOTS}</div>'
            f'<div style="position: relative; height: {got["h"]}px; overflow: hidden; display: flex">{got["body"]}</div></div>'), got["css"] + BEHIND


def small_window(label, head, body, w, h, place):
    return (f'<section aria-label="{label}" style="--ko: var(--panel); position: absolute; z-index: 2; {place}; width: {w}px; '
            f'height: {h}px; box-sizing: border-box; display: flex; flex-direction: column; border: 1px solid var(--line); '
            f'border-radius: 12px; overflow: hidden; background: var(--panel); box-shadow: 0 24px 64px rgba(10, 14, 20, .34)">'
            f'{head}{body}</section>')


def window_head(p, title, back, menu=""):
    """`back`: the button that moves the tab back into the main window. `menu`: what is open under More."""
    more = tool(p, "more", "More", bool(menu)).replace("<button ", f'<button aria-haspopup="menu" aria-expanded="{"true" if menu else "false"}" ', 1)
    return (f'<header style="position: relative; flex: none; display: flex; align-items: center; gap: 10px; height: 44px; '
            f'box-sizing: border-box; padding: 0 8px 0 14px; border-bottom: 1px solid var(--line); background: var(--side); --ko: var(--side)">'
            f'{DOTS}<h1 style="flex: 1; min-width: 0; margin: 0 0 0 4px; font-size: 14px; font-weight: 700; white-space: nowrap">{title}</h1>'
            f'{back}{more}{menu}</header>')


def front_menu(p, chosen="Nonlinear", at="All apps"):
    label = f'<span aria-hidden="true" style="display: block; padding: 5px 9px 3px; {SMALL}; font-weight: 600; {MUT}">Stay in front of</span>'

    def choice(t):
        lead = p.ic("check", 16) if t == chosen else '<span style="flex: none; width: 16px"></span>'
        return menuline(lead, t, on=t == at).replace(
            "<button ", f'<button role="menuitemradio" aria-checked="{"true" if t == chosen else "false"}" ', 1)
    group = f'<span role="group" aria-label="Stay in front of">{label}{"".join(choice(t) for t in ("Nonlinear", "All apps", "Nothing"))}</span>'
    close = menuline(p.ic("close", 16), "Close window", kbd("⌘", "W")).replace("<button ", '<button role="menuitem" ', 1)
    return (f'<span role="menu" aria-label="More" style="{POP}; position: absolute; z-index: 4; right: 6px; top: 40px; width: 232px; '
            f'font-size: 14px; line-height: 1.4; color: var(--ink)">{group}{RULE}{close}</span>')


def desk(p, front):
    menubar, app, dock, _ = desktop(p)
    if front == "Nonlinear":
        menubar = menubar.replace("<strong>Another app</strong>", "<strong>Nonlinear</strong>").replace(
            ">View</span>", f'>View</span><span style="{MUT}">Window</span>', 1)
    return menubar, app, dock


def chatrow(p, key, words, when, on=False, state=""):
    _, name, *_ = CHATS[key]
    says = {"": "", "asks": f'<span role="img" aria-label="Asks you something" style="display: flex; color: var(--ask)">{p.ic("waiting", 15)}</span>',
            "writes": '<span role="img" aria-label="Writing" style="width: 8px; height: 8px; border-radius: 4px; background: var(--prog)"></span>'}[state]
    look = "background: var(--sel); --ko: var(--sel)" if on else ""
    return (f'<li><a aria-current="{"true" if on else "false"}" style="display: flex; gap: 10px; padding: 6px 10px; border-radius: 8px; {look}">'
            f'<span style="flex: none; width: 22px; display: flex; justify-content: center; padding-top: 1px">{mark(p, key, 17)}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.38"><span style="display: flex; align-items: center; gap: 7px">'
            f'<strong style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{name}</strong>{says}'
            f'<span style="margin-left: auto; flex: none; {SMALL}; {MUT}">{when}</span></span>'
            f'<span style="display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; {SMALL}; {MUT}">{words}</span>'
            f'</span></a></li>')


def chats_window(p):
    rows = [chatrow(p, "merino", "Should those 30 minutes include time when the Mac is asleep?", "Now", True, "asks"),
            chatrow(p, "weld", "The import failed three times. Keep trying, or hand it over?", "25 min", state="asks"),
            chatrow(p, "wool", "Moss Hour, Wet Slate, Pine Smoke, Bottle Glass…", "2 min", state="writes"),
            chatrow(p, "second", "Then its claim should run out by itself.", "Yesterday")]
    listed = f'<ul aria-label="Conversations" style="{UL}; flex: none; padding: 6px 6px 7px; border-bottom: 1px solid var(--line)">{"".join(rows)}</ul>'
    items = [said(p, "you", "What if the first agent stops answering?"),
             said(p, "it", "After 30 quiet minutes, the claim ends. The notes stay."),
             said(p, "it", "Should those 30 minutes include time when the Mac is asleep?")]
    talk = chat(p, "merino", items, "Works in Claims and status.", has(p, 14, "33", "5 of 6"), small=True)
    talk = talk.replace(tool(p, "close", "Put away, it stays in the tabs"), "", 1).replace("cursor: grab", "cursor: default", 1)
    back = f'<button style="{SEC}; height: 28px; padding: 0 10px; font-weight: 500">{grid_("beside", 15)}Move back to main window</button>'
    head = window_head(p, "Chats", back, front_menu(p))
    return small_window("Chats", head, listed + talk, 420, 640, "left: 990px; top: 64px")


def PopOutChats(mode="Light"):
    p = Page()
    menubar, app, dock = desk(p, "Nonlinear")
    behind, css = main_window(p, ROADMAP, "left: 120px; top: 92px")
    body = app + behind + chats_window(p) + dock + menubar
    return wrap("Chats in a small window of its own", body, p, 1440, 900, WINDOW + "; background: var(--sel)", mode=mode, extra_css=css)


# ------------------------------------------------ Waiting on you in front of another app
def editor():
    """A text editor of nobody in particular, in front."""
    bar = lambda w: f'<span style="display: block; width: {w}; height: 9px; border-radius: 5px; background: var(--line)"></span>'
    caret = '<span style="display: inline-block; width: 2px; height: 16px; background: var(--ink)"></span>'
    text = "".join(bar(w) for w in ("72%", "88%", "64%", "0", "81%", "90%", "77%", "46%", "0", "85%", "58%"))
    return (f'<div aria-hidden="true" style="--ko: var(--card); position: absolute; left: 330px; top: 150px; width: 720px; height: 560px; '
            f'box-sizing: border-box; display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: 12px; '
            f'overflow: hidden; background: var(--card); box-shadow: 0 18px 50px rgba(10, 14, 20, .24)">'
            f'<div style="flex: none; display: flex; align-items: center; height: 38px; padding: 0 14px; border-bottom: 1px solid var(--line); '
            f'background: var(--panel)">{DOTS}<span style="flex: 1; text-align: center; margin-right: 47px; font-size: 13px; font-weight: 600; {MUT}">Untitled</span></div>'
            f'<div style="padding: 28px 40px; display: flex; flex-direction: column; gap: 14px">{text}<span style="display: flex; align-items: center; gap: 4px">{bar("34%")}{caret}</span></div></div>')


def question(p, who, n, when, t, answer):
    return (f'<li style="padding: 9px 14px 11px; border-bottom: 1px solid var(--line)">'
            f'<div style="display: flex; align-items: center; gap: 8px; {SMALL}; {MUT}">{p.av(who, 20)}<span>{who}, NON-{n}</span>'
            f'<span style="margin-left: auto">{when}</span></div>'
            f'<p style="margin: 4px 0 8px; font-weight: 600; line-height: 1.35; text-wrap: pretty">{t}</p>{answer}</li>')


def waiting_window(p):
    small = f"{SMALL}; height: 28px; padding: 0 10px"
    pick = (f'<div style="display: flex; gap: 6px"><button style="{SEC}; {small}">Keep them for a day</button>'
            f'<button style="{SEC}; {small}">Remove them right away</button></div>')
    words = field(p, "weld-answer", "Or say it your way", "send", "Answer").replace(
        'placeholder=', 'value="Hand it over to Merino" placeholder=', 1).replace("height: 34px", "height: 22px", 1).replace(
        "padding: 6px 6px 6px 14px", "padding: 3px 3px 3px 11px", 1).replace(f'<button style="{SEC}"', f'<button style="{SEC}; {small}"', 1)
    pane = f'<button style="{SEC}; {small}">{LOCK(15)}Answer in Nonlinear</button>'
    rows = [question(p, "Jacob", 15, "8 min", "Should answered questions stay in the inbox for a day?", pick),
            question(p, "Weld", 21, "25 min", "The import failed three times. Keep trying, or hand it over?", words),
            question(p, "Shetland", 12, "2 min", "May I run a command that sends files out?", pane),
            question(p, "Romney", 9, "1 hr", "Which pencil line do you like: thin or medium?", "")]  # goes on below the edge
    count = '<span style="margin-left: 7px; padding: 1px 7px; border-radius: 10px; background: var(--acc); color: var(--onacc); font-size: 13px">4</span>'
    head = window_head(p, f"Waiting on you{count}", gridtool("beside", "Move back to main window"))
    body = f'<ul aria-label="Questions" style="{UL}; flex: 1; min-height: 0; overflow: hidden">{"".join(rows)}</ul>'
    return small_window("Waiting on you", head, body, 360, 420, "left: 1000px; top: 96px")


def PopOutWaiting():
    p = Page()
    menubar, app, dock = desk(p, "Another app")
    behind, css = main_window(p, ROADMAP, "left: 120px; top: 92px")
    body = app + behind + editor() + waiting_window(p) + dock + menubar
    return wrap("Waiting on you in front of another app", body, p, 1440, 900, WINDOW + "; background: var(--sel)", extra_css=css)



# ------------------------------------------------ Preferences > General: what opens, and the saved layouts
def LayoutsSet():
    import settings_list as sl
    from daily import DOWN
    from rest import saved
    p = Page()
    button = lambda t, extra="": f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}{extra}">{t}</button>'
    more = lambda name, menu="": (
        f'<span style="position: relative; display: flex">'
        + tool(p, "more", f"More for {name}", bool(menu)).replace(
            "<button ", f'<button aria-haspopup="menu" aria-expanded="{"true" if menu else "false"}" ', 1) + f'{menu}</span>')
    menu = ta.popup([(p.ic("write", 17), "Rename…"), (p.ic("trash", 17), "Delete")], "right: 34px; top: -4px", 170).replace(
        'role="menu"', 'role="menu" aria-label="Reviews"', 1)

    def layout(name, menu_="", first=False):
        return (f'<li style="display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 8px 0 12px'
                f'{"" if first else "; border-top: 1px solid var(--line)"}"><span style="display: flex; {MUT}">{grid_("beside", 17)}</span>'
                f'<span style="flex: 1; min-width: 0; font-weight: 600">{name}</span>{button("Open")}{more(name, menu_)}</li>')
    layouts = (f'<ul aria-label="Saved layouts" style="{UL}; margin-top: 12px; border: 1px solid var(--line); border-radius: 9px; '
               f'background: var(--panel); --ko: var(--panel)">{layout("Morning", first=True)}{layout("Reviews", menu)}</ul>'
               f'<p style="margin: 9px 2px 0; {SMALL}; {MUT}">Arrange your tabs, then choose Save this layout…</p>')
    pick = (f'<button aria-haspopup="listbox" aria-label="When Nonlinear opens: As I left it" style="{SEC}; height: 30px; '
            f'padding: 0 9px 0 11px; {SMALL}">As I left it{DOWN(p, 12)}</button>')
    opens = (f'<li style="padding: 12px 16px 14px; border-top: 1px solid var(--line)"><div style="display: flex; align-items: center; gap: 14px">'
             f'<span style="flex: 1; min-width: 0; font-size: 15px; font-weight: 700">When Nonlinear opens</span>{pick}</div>{layouts}</li>')
    body = sl.general_body(p)
    first = body.index("</li>") + len("</li>")
    body = body[:first] + opens + body[first:]
    frame = sl.settings_frame(p, "prefs", "general", "General", body, right=saved(p))
    return daily.page("Preferences: General, with the saved layouts", p, frame)

ROADMAP = next(draw for row in planning.PN for name, _, draw, _ in row if name == "RoadmapSmall")
popout = [
    [("KeepInView", "A conversation kept in view beside a board", KeepInView, False),
     ("KeepInViewSmall", "Kept in view, smallest window: a button at the edge", lambda: KeepInView(True), True),
     ("KeepInViewOpen", "Kept in view, smallest window: the conversation brought up", KeepInViewOpen, True)],
    [("PopOutMenu", "Keep in view and Pop out in the menu of a tab", PopOutMenu, False)],
    [("PopOutChats", "Chats in a small window in front of Nonlinear", PopOutChats, False),
     ("PopOutDark", "Chats in a small window, dark", lambda: PopOutChats("Dark"), False)],
    [("PopOutWaiting", "Waiting on you in front of another app", PopOutWaiting, False)],
    [("LayoutsSet", "Preferences > General: what opens, and the saved layouts", LayoutsSet, False)],
]
popout = [[(name, title, newest(draw), small) for name, title, draw, small in row] for row in popout]
import settings_list  # noqa: E402  its texts for the little i are there only while one of its pages is drawn
popout[-1] = [(name, title, settings_list._settings_told(draw), small) for name, title, draw, small in popout[-1]]
