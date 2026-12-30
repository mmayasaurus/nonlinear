"""The guide (set guide): a quiet "?" on every screen with a panel beside it,
and the whole guide as a book in Docs.

Screens:
- GuideBoard (+ Dark, + Small): the board with "?" pressed and the panel at the right
  (beside the board on 1440 x 900, lying over the board on 960 x 640)
- GuideBoardClosed: the same board with the panel closed, showing how quiet "?" is
- GuideArticle (+ Dark, + Small): "Put an issue away for later" opened in the panel
- GuideSearch: typed "sprint" in the panel search; Cycles comes first, and why
- GuideNothing: nothing found for "time tracking", what one can do then, and Ask
- GuideAsk: a question asked and answered from two named articles, with upfront plan note
- GuideSettings: the guide panel beside Preferences, General (grouped left list)
- GuideBook (+ Dark): Docs with "How Nonlinear works" first in the list, table of contents,
  one article open, "Copy to my pages", and how it is hidden
- GuideKeys: the list of shortcuts with the way to the guide
- GuidePalette: Command-K with "From the guide" as the last group
- GuideNew: after an update, "What is new" in Preferences, New versions, with ways to articles
- GuidePhone (390 x 844): the guide under the phone's settings ("This phone")
- GuidePhoneArticle (390 x 844): one article opened on the phone

Second set (set guide2):
- GuideFirstStart: the first start with the quiet "?" at the top right of its card
- GuideDialog (+ Dark, + Small): New issue as a dialog with "?" beside close, and the panel above the veil
- GuideIssue (+ Dark, + Small): NON-14 with its full-width head and right side beside the panel (and lying over at 960 x 640)
- GuideAll: "All articles" in the panel, chapters in order and folded, current chapter open and article marked, unwritten chapters absent
- GuidePartA: the panel as in Part A beside Trash, without "Show me" and without "Ask"
- GuideAway: the panel working while the bar says Nonlinear doesn't answer, with one quiet line
- GuideHelpMenu (+ Dark): the Mac's menu bar with Help open, Mac's search field on top, and "Open the guide" with its key
"""
import re
from kit import *
import settings_list  # imports the earlier modules so INFO numbering stays untouched
from accounts import QUIET
from accounts_more import LINK, swap, thumb
from board import ISS, col, issue_link
from chats import SMALL, UL
from daily import CARET, GREY, SAYS, boardbody, fcard, newdialog, page, strip
from gets_there import extlink, pill, rad
from issue import TEXT as ISSUE_TEXT, activity, crumb as issue_crumb, facts, files as issue_files, happened, means, merino, subs, ties, top_ as issue_top, whole as issue_whole
from needs_you import KEYLIST, pull, thrown
from phone import PAD, ROUND, back as phone_back, flip as phone_flip, goes_on, h2 as phone_h2, screen as phone_screen, small as phone_small, to as phone_to
from release import CUR_VER, NEW_DATE, NEW_VER, nl_icon, now_bar
from routing import B, card, column, far, flip, fold, modelbutton, told
from screens import MUT
from settings_list import general_body, page_bar, settings_side
from setup import STEPS as START_STEPS, box as start_box
from small_ones import gonebar, grey
from rest import saved
from together import find

# Today is in the middle of December (Friday, December 18, 2026). All dates match that calendar.
# Register a hand-drawn circle-question icon matching kit.I ("away" ring + "waiting" mark).
I.update({
 "help": dict(
  body=["M12.300 3.900c4.700-.1 8.100 3.600 8 8.200-.1 4.700-3.700 8.200-8.300 8.100-4.600-.1-8.100-3.500-8-8.200.1-4.600 3.600-8 8.300-8.100z"],
  det=["M9.700 9.400c.4-2 4.600-2 4.600.3 0 1.600-2.300 1.800-2.300 3.400", "M12 16.100v.1"],
 ),
})

PANEL_W = 384
PANEL_SMALL_W = 372
NUM = "font-variant-numeric: tabular-nums"
MARKED = "font-weight: 700; color: var(--ink); text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; text-decoration-color: var(--acc)"

# ------------------------------------------------ Quiet "?" button and shared chrome
def help_btn(p, pressed=False, href=""):
    """The quiet '?' button at the right end of the top bar on every screen.
    No badge, no dot, no label. Only gains a subtle selection ground while open."""
    to = href or ("GuideBoardClosed.dc.html" if pressed else "GuideBoard.dc.html")
    if pressed:
        look = "background: var(--sel); --ko: var(--sel); color: var(--ink)"
        label = "Close guide (⌘?)"
    else:
        look = f"background: none; {MUT}"
        label = "Open guide for this screen (⌘?)"
    return (
        f'<a href="{to}" aria-label="{label}" aria-expanded="{"true" if pressed else "false"}" title="{label}" '
        f'style="flex: none; width: 32px; height: 32px; display: grid; place-items: center; '
        f'border: 0; border-radius: 7px; {look}">{p.ic("help", 19)}</a>'
    )

def board_head(p, guide_open=False, small=False):
    """Project header (newest tabs: Issues, Plan, Room, Pages, Settings) with the quiet '?' at the right end."""
    h = projhead(p, "issues", small)
    btn = f'<button style="{PRIM}">{p.ic("plus", 16)}New issue</button>'
    h = swap(h, btn, btn + help_btn(p, pressed=guide_open))
    if small:
        h = (
            h.replace("gap: 8px 18px; padding: 12px 18px", "gap: 8px 10px; padding: 10px 14px")
             .replace("padding: 0 11px", "padding: 0 8px; white-space: nowrap")
             .replace("gap: 12px", "gap: 8px")
        )
    else:
        h = h.replace("gap: 12px", "gap: 10px")
    return h

def board_columns(p, narrow=False, small=False):
    """The board columns. When the guide panel stands beside it, three columns stay open and
    Needs a check + Done fold neatly, as in BoardWork."""
    if not narrow:
        return boardbody(p, small=small)
    c = lambda st, ns: col(p, st, len(ns), [fcard(p, n, True) for n in ns]).replace("min-width: 0;", "min-width: 0; overflow: hidden;", 1)
    cols = (
        c("todo", [17, 23, 19, 35, 36])
        + c("progress", [14, 15, 34, 21])
        + c("review", [9, 12, 28])
        + strip(p, "merged", 2)
        + strip(p, "done", 8)
    )
    return f'<div style="flex: 1; min-height: 0; display: flex; align-items: stretch; gap: 8px; padding: 0 14px 14px 16px">{cols}</div>'

def board_with_panel(p, panel_html, small=False):
    """The board with the guide panel beside it (1440) or lying over it as a right drawer (960)."""
    head = board_head(p, guide_open=True, small=small)
    vbar = viewbar(p, "board")
    if small:
        vbar = vbar.replace("padding: 10px 18px", "padding: 8px 14px")
    else:
        vbar = vbar.replace("padding: 10px 18px", "padding: 10px 16px")
    left_board = (
        f'<div style="flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column">'
        f'{vbar}{board_columns(p, narrow=not small, small=small)}</div>'
    )
    if small:
        scrim = '<div aria-hidden="true" style="position: absolute; inset: 0; z-index: 3; background: rgba(10, 14, 20, .16)"></div>'
        area = f'<div style="flex: 1; min-height: 0; position: relative; display: flex">{left_board}{scrim}{panel_html}</div>'
    else:
        area = f'<div style="flex: 1; min-height: 0; display: flex">{left_board}{panel_html}</div>'
    return sidebar(p, "board", small) + main(head + area)

# ------------------------------------------------ Guide panel shared parts
def panel_top(p, query="", close_href="GuideBoardClosed.dc.html", overlay=False):
    """Top bar inside the guide panel: search box, link to Docs book, and close button."""
    if query:
        border = "border: 1.5px solid var(--acc)"
        inside = f'<span style="flex: 1; min-width: 0; font-size: 14px; color: var(--ink); white-space: nowrap; overflow: hidden">{query}{CARET}</span>'
        clear = (
            f'<a href="GuideBoard.dc.html" aria-label="Clear search" '
            f'style="flex: none; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 5px; {MUT}">'
            f'{p.ic("close", 13)}</a>'
        )
    else:
        border = "border: 1px solid var(--line)"
        inside = f'<span style="flex: 1; min-width: 0; font-size: 14px; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">Search the guide</span>'
        clear = ""
    search_box = (
        f'<div role="searchbox" aria-label="Search the guide" '
        f'style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 7px; height: {32 if overlay else 34}px; '
        f'box-sizing: border-box; padding: 0 7px 0 10px; {border}; border-radius: 8px; background: var(--card); --ko: var(--card)">'
        f'{p.ic("search", 15, MUT)}{inside}{clear}</div>'
    )
    docs_btn = (
        f'<a href="GuideBook.dc.html" aria-label="Open full guide in Docs" title="Open in Docs" '
        f'style="flex: none; width: 30px; height: 30px; display: grid; place-items: center; border-radius: 7px; {MUT}">'
        f'{p.ic("docs", 16)}</a>'
    )
    close_btn = (
        f'<a href="{close_href}" aria-label="Close guide" title="Close guide" '
        f'style="flex: none; width: 30px; height: 30px; display: grid; place-items: center; border-radius: 7px; {MUT}">'
        f'{p.ic("close", 15)}</a>'
    )
    pad = "8px 8px 8px 12px" if overlay else "9px 10px 9px 14px"
    return (
        f'<div style="flex: none; display: flex; align-items: center; gap: 4px; padding: {pad}; '
        f'border-bottom: 1px solid var(--line)">{search_box}{docs_btn}{close_btn}</div>'
    )

def ask_footer(p, small=False):
    """Quiet, small Ask box pinned to the bottom of the guide panel.
    Clearly states beforehand that asking uses the plan, and only on a press."""
    pad = "8px 12px 9px" if small else "10px 14px 11px"
    return (
        f'<div style="flex: none; padding: {pad}; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<div style="display: flex; align-items: center; gap: 7px">'
        f'<div role="textbox" aria-label="Ask the guide" '
        f'style="flex: 1; min-width: 0; height: 30px; box-sizing: border-box; padding: 0 10px; '
        f'display: flex; align-items: center; border: 1px solid var(--line); border-radius: 7px; '
        f'background: var(--card); --ko: var(--card); {SMALL}; {MUT}">Ask the guide…</div>'
        f'<a href="GuideAsk.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Ask</a>'
        f'</div>'
        f'<p style="margin: 5px 1px 0; {SMALL}; line-height: 1.35; {MUT}">Uses your plan (Haiku 5.5) only when you press Ask.</p>'
        f'</div>'
    )

def guide_panel(p, body_html, query="", footer_html=None, overlay=False, close_href="GuideBoardClosed.dc.html", scroll_thumb=None):
    """The guide panel: beside the screen on 1440 x 900, or lying over the right side on 960 x 640."""
    foot = ask_footer(p, overlay) if footer_html is None else footer_html
    sb = (
        f'<span aria-hidden="true" style="position: absolute; right: 3px; top: {scroll_thumb[0]}px; width: 4px; '
        f'height: {scroll_thumb[1]}px; border-radius: 2px; background: color-mix(in srgb, var(--mut) 40%, transparent)"></span>'
        if scroll_thumb else ""
    )
    mid = (
        f'<div style="position: relative; flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column">'
        f'{body_html}{sb}</div>'
    )
    if overlay:
        wrap_style = (
            f"position: absolute; top: 0; right: 0; bottom: 0; z-index: 4; width: {PANEL_SMALL_W}px; "
            f"box-sizing: border-box; border-left: 1px solid var(--line); background: var(--card); --ko: var(--card); "
            f"box-shadow: -12px 0 36px rgba(10, 14, 20, .20); display: flex; flex-direction: column"
        )
    else:
        wrap_style = (
            f"flex: 0 0 {PANEL_W}px; width: {PANEL_W}px; min-height: 0; box-sizing: border-box; "
            f"border-left: 1px solid var(--line); background: var(--panel); --ko: var(--panel); "
            f"display: flex; flex-direction: column"
        )
    return f'<aside aria-label="Guide" style="{wrap_style}">{panel_top(p, query, close_href, overlay)}{mid}{foot}</aside>'

def sec_label(text, top=14):
    return f'<h3 style="margin: {top}px 0 6px; {SMALL}; font-weight: 600; {MUT}">{text}</h3>'

def action_list(p, items, tight=False):
    """Expandable / clickable 'What you can do here' lines inside a calm card."""
    pad = "5px 10px 5px 12px" if tight else "7px 11px 7px 13px"
    rows = []
    for i, (label, href) in enumerate(items):
        attr = f'href="{href}"' if href else 'role="button" tabindex="0"'
        rows.append(
            f'<li style="{"" if i == 0 else "border-top: 1px solid var(--line)"}">'
            f'<a {attr} style="display: flex; align-items: center; gap: 8px; padding: {pad}; '
            f'font-size: 14px; font-weight: 500; line-height: 1.35">'
            f'<span style="flex: 1; min-width: 0">{label}</span>{far(p)}</a></li>'
        )
    return card(rows, "What you can do here")

def key_rows(p, items, tight=False):
    """Keys that count on this screen."""
    rows = []
    for label, keys, href in items:
        inner = (
            f'<span style="flex: 1; min-width: 0; {SMALL if tight else ""}; color: var(--ink)">{label}</span>'
            f'{kbd(*keys)}'
        )
        h = 25 if tight else 26
        if href:
            rows.append(
                f'<li><a href="{href}" style="display: flex; align-items: center; justify-content: space-between; '
                f'gap: 10px; min-height: {h}px">{inner}</a></li>'
            )
        else:
            rows.append(
                f'<li style="display: flex; align-items: center; justify-content: space-between; '
                f'gap: 10px; min-height: {h}px">{inner}</li>'
            )
    return f'<ul style="{UL}">{"".join(rows)}</ul>'

def show_me_card(p, heading, sub, href="WalkBefore.dc.html", tight=False):
    """Guided walk entry inside the panel, matching walks.py (no unmeasured duration)."""
    pad = "7px 10px 8px" if tight else "10px 12px 11px"
    return (
        f'<section aria-label="Show me" style="margin-top: {7 if tight else 12}px; padding: {pad}; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'<div style="display: flex; align-items: center; gap: 7px">'
        f'<span style="flex: none; width: 22px; height: 22px; border-radius: 6px; background: var(--soft); '
        f'display: grid; place-items: center; color: var(--acc)">{p.ic("start", 12)}</span>'
        f'<span style="flex: 1; {SMALL}; font-weight: 600; color: var(--acc)">Show me</span>'
        f'<a href="{href}" style="{SEC}; flex: none; height: 26px; padding: 0 10px; {SMALL}">Start</a>'
        f'</div>'
        f'<span style="display: block; margin-top: {3 if tight else 4}px; font-size: 14px; font-weight: 700; line-height: 1.32">{heading}</span>'
        f'<span style="display: block; margin-top: 1px; {SMALL}; line-height: 1.36; {MUT}; text-wrap: pretty">{sub}</span>'
        f'</section>'
    )

def related_list(p, items):
    rows = []
    for label, href in items:
        attr = f'href="{href}"' if href else 'role="link" tabindex="0"'
        rows.append(
            f'<li><a {attr} style="display: flex; align-items: center; gap: 8px; min-height: 25px; '
            f'font-size: 14px; color: var(--acc); font-weight: 500">'
            f'{p.ic("docs", 15, MUT)}<span style="flex: 1; min-width: 0">{label}</span></a></li>'
        )
    return f'<ul style="{UL}; display: flex; flex-direction: column; gap: 1px">{"".join(rows)}</ul>'

def numbered_steps(items, tight=False):
    """Numbered step list in the same hand as tools.py."""
    gap = "5px" if tight else "7px"
    rows = []
    for i, text in enumerate(items, 1):
        rows.append(
            f'<li style="display: flex; align-items: flex-start; gap: 9px; line-height: {1.4 if tight else 1.45}">'
            f'<span aria-hidden="true" style="flex: none; width: 20px; height: 20px; margin-top: 1px; '
            f'display: grid; place-items: center; border-radius: 10px; background: var(--soft); '
            f'color: var(--acc); {SMALL}; font-weight: 700">{i}</span>'
            f'<span style="flex: 1; min-width: 0; font-size: {13.5 if tight else 14}px; text-wrap: pretty">{text}</span></li>'
        )
    return f'<ol style="{UL}; display: flex; flex-direction: column; gap: {gap}">{"".join(rows)}</ol>'

def back_row(p, label, href="GuideBoard.dc.html", right="", tight=False):
    return (
        f'<div style="flex: none; display: flex; align-items: center; justify-content: space-between; gap: 8px; '
        f'padding: {"6px 14px" if tight else "8px 14px"}; border-bottom: 1px solid var(--line); {SMALL}">'
        f'<a href="{href}" style="display: inline-flex; align-items: center; gap: 5px; font-weight: 600; color: var(--acc)">'
        f'<span style="display: flex; transform: rotate(180deg)">{p.ic("chevron", 12)}</span>{label}</a>'
        f'{right}</div>'
    )

# ------------------------------------------------ 1. GuideBoard (+ Dark, + Small)
BOARD_DO = [
 ("Move a card that an agent has", ""),
 ("Put an issue away for later", "GuideArticle.dc.html"),
 ("Filter cards or change what shows", ""),
 ("Select several issues at once", ""),
 ("Read the flags on a card", ""),
]
BOARD_KEYS = [
 ("New issue", ["C"], ""),
 ("Look at a card without opening it", ["Space"], ""),
 ("Move a card", ["⌥", "←", "→"], ""),
 ("All shortcuts", ["?"], "GuideKeys.dc.html"),
]
BOARD_RELATED = [
 ("Claims: one agent at a time", "GuideBook.dc.html"),
 ("Waiting on you and Inbox", ""),
 ("List, Calendar and Table views", ""),
]

def board_panel_body(p, small=False):
    pad = "8px 13px 8px" if small else "13px 16px 12px"
    intro_text = (
        "See every issue by status, from To do to Done. Drag a card to move it, or open it for notes."
        if small else
        "See every issue by its status, from To do to Done. Drag a card to move it, or open it for notes and proof."
    )
    head = (
        f'<span style="display: block; {SMALL}; {MUT}">On this screen</span>'
        f'<h2 style="margin: {1 if small else 2}px 0 {3 if small else 4}px; font-size: {17.5 if small else 19}px; line-height: 1.22; font-weight: 700">The board</h2>'
        f'<p style="margin: 0; font-size: {13.5 if small else 14}px; line-height: {1.4 if small else 1.45}; text-wrap: pretty">'
        f'{intro_text}</p>'
    )
    do_sec = sec_label("What you can do here", 7 if small else 11).replace("margin: 7px 0 6px", "margin: 7px 0 4px") + action_list(p, BOARD_DO, tight=small)
    if small:
        # Compact two-column grid keeps all 4 shortcuts visible in 960 x 640 with zero clipping.
        cell = lambda lbl, ks, href="": (
            f'<{"a href=\"" + href + "\"" if href else "div"} style="display: flex; align-items: center; justify-content: space-between; '
            f'gap: 6px; min-height: 23px; {SMALL}"><span>{lbl}</span>{kbd(*ks)}</{"a" if href else "div"}>'
        )
        keys_sec = (
            sec_label("Keys here", 7).replace("margin: 7px 0 6px", "margin: 7px 0 4px")
            + f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 2px 14px">'
            + cell("New issue", ["C"])
            + cell("Shortcuts", ["?"], "GuideKeys.dc.html")
            + cell("Look at it", ["Space"])
            + cell("Move", ["⌥", "←", "→"])
            + '</div>'
        )
    else:
        keys_sec = sec_label("Keys here", 11) + key_rows(p, BOARD_KEYS)
    show = show_me_card(
        p,
        "Move a card and undo it",
        "Try it in Practice. Opens its own window and touches no real work.",
        href="PracticeBoard.dc.html",
        tight=small,
    )
    rel = "" if small else sec_label("Related", 11) + related_list(p, BOARD_RELATED)
    return f'<div style="padding: {pad}">{head}{do_sec}{keys_sec}{show}{rel}</div>'

def GuideBoard(small=False, mode="Light"):
    """The board with '?' pressed and the guide panel open beside it (or lying over it when small)."""
    p = Page()
    panel_h = guide_panel(
        p,
        board_panel_body(p, small=small),
        overlay=small,
        scroll_thumb=(10, 290) if small else None,
    )
    return page(
        "The board, with the guide panel open",
        p,
        board_with_panel(p, panel_h, small=small),
        small,
        mode=mode,
    )

# ------------------------------------------------ 2. GuideBoardClosed
def GuideBoardClosed():
    """The same board with the guide panel closed, showing how quiet the '?' button is."""
    p = Page()
    inner = board_head(p, guide_open=False) + viewbar(p, "board") + board_columns(p, narrow=False)
    return page("The board, with the quiet ? closed", p, sidebar(p, "board") + main(inner))

# ------------------------------------------------ 3. GuideArticle (+ Dark, + Small)
def snooze_schematic(p, small=False):
    """Small theme-token schematic of Snooze on an issue, matching walks.py's schematic style."""
    pad_y = "3px" if small else "5px"
    def row(label, right, on=False, first=False):
        bg = "background: var(--soft); --ko: var(--soft); font-weight: 600" if on else ""
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        mark = p.ic("check", 13, "color: var(--acc)") if on else '<span style="width: 13px; flex: none"></span>'
        return (
            f'<div style="display: flex; align-items: center; gap: 7px; padding: {pad_y} 9px{top_b}; {bg}; {SMALL}">'
            f'{mark}<span style="flex: 1">{label}</span><span style="{MUT}">{right}</span></div>'
        )
    inner_rows = (
        row("Monday", "Dec 21, 8:00 AM", True, True) + row("No date", "Until you wake it")
        if small else
        row("Later today", "5:00 PM", False, True) + row("Monday", "Dec 21, 8:00 AM", True) + row("No date", "Until you wake it")
    )
    return (
        f'<figure aria-label="Snooze menu on an issue" style="margin: {7 if small else 12}px 0 0; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 7px; padding: {4 if small else 6}px 10px; '
        f'border-bottom: 1px solid var(--line); {SMALL}">'
        f'{p.ic("moon", 14, "color: var(--acc)")}<strong style="flex: 1">Snooze NON-17 until</strong>{kbd("H")}</div>'
        f'<div style="margin: {5 if small else 8}px {8 if small else 10}px; border: 1px solid var(--line); '
        f'border-radius: 7px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{inner_rows}</div>'
        f'<div style="display: flex; align-items: center; gap: 7px; padding: {4 if small else 6}px 10px; '
        f'border-top: 1px solid var(--line); {SMALL}">'
        f'<span style="flex: 1; {MUT}">Snoozed until Monday, Dec 21</span>'
        f'<span style="padding: 1px 8px; border-radius: 5px; background: var(--acc); color: var(--onacc); font-weight: 600">Wake it</span>'
        f'</div></figure>'
    )

def GuideArticle(small=False, mode="Light"):
    """One article opened in the panel: Put an issue away for later."""
    p = Page()
    in_docs = f'<a href="GuideBook.dc.html" style="{MUT}; font-weight: 500">Read in Docs</a>'
    top_back = back_row(p, "The board", "GuideBoard.dc.html", in_docs, tight=small)
    intro_text = (
        "Snoozing hides an issue until a day you pick. Its status stays what it was."
        if small else
        "Snoozing hides an issue from your board and list until a day you pick, or until you wake it. Its status stays what it was."
    )
    intro_p = (
        f'<h2 style="margin: 0 0 3px; font-size: {17.5 if small else 19}px; line-height: 1.24; font-weight: 700">'
        f'Put an issue away for later</h2>'
        f'<p style="margin: 0; font-size: {13.5 if small else 14}px; line-height: {1.4 if small else 1.45}; text-wrap: pretty">'
        f'{intro_text}</p>'
    )
    h_key = f'<span style="margin: 0 1px">{kbd("H")}</span>'
    step1 = (
        f'Press {h_key} on an issue, or pick <strong>Snooze</strong> in <strong>More</strong>.'
        if small else
        f'Open an issue and press {h_key}, or pick <strong>Snooze</strong> from <strong>More</strong>.'
    )
    steps_list = numbered_steps([
        step1,
        'Pick <strong>Later today</strong>, <strong>Tomorrow</strong>, <strong>Monday</strong>, <strong>Pick a day…</strong>, or <strong>No date</strong>.',
        'To bring it back early, open it and press <strong>Wake it</strong>.',
    ], tight=small)
    steps_h = (f'<div style="margin-top: 6px">{steps_list}</div>') if small else (sec_label("Steps", 11) + steps_list)
    pic = snooze_schematic(p, small=small)
    good_items = [
        "<strong>If an agent has it,</strong> Nonlinear asks before ending its claim. Its notes stay.",
        "<strong>A new comment wakes it early,</strong> and Inbox says why." if small else "<strong>Any new comment or change wakes it early,</strong> and Inbox says why.",
    ]
    if not small:
        good_items.append("<strong>No agent is offered a snoozed issue</strong> until it wakes up.")
    bullets = "".join(
        f'<li style="padding: 1px 0; font-size: {13 if small else 13.5}px; line-height: {1.38 if small else 1.42}; text-wrap: pretty">{t}</li>'
        for t in good_items
    )
    good = (
        f'<section aria-label="Good to know" style="margin-top: {7 if small else 12}px; padding: {"7px 10px 7px 11px" if small else "10px 13px 10px 14px"}; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<h3 style="margin: 0 0 3px; {SMALL}; font-weight: 700">Good to know</h3>'
        f'<ul style="margin: 0; padding: 0 0 0 17px">{bullets}</ul></section>'
    )
    pad = "7px 14px 8px" if small else "13px 16px 12px"
    content = top_back + f'<div style="padding: {pad}">{intro_p}{steps_h}{pic}{good}</div>'
    panel_h = guide_panel(
        p,
        content,
        overlay=small,
        scroll_thumb=(36, 220) if small else None,
    )
    return page(
        "Guide article: Put an issue away for later",
        p,
        board_with_panel(p, panel_h, small=small),
        small,
        mode=mode,
    )

# ------------------------------------------------ 4. GuideSearch
SEARCH_HITS = [
 ("Cycles", "Called “sprint” in other apps",
  "A short stretch of work with a start and an end, usually two weeks. Unfinished issues move on to the next cycle.",
  "Planning", True, ""),
 ("Turn on cycles for a team", "Matches “sprint” (cycles)",
  "Set how long each cycle lasts, which day it begins on, and whether the next cycle starts by itself.",
  "Team settings", False, ""),
 ("Estimate how big an issue is", "Used with cycles (“sprint”)",
  "Give issues a relative size to see how much fits into a cycle, without guessing hours.",
  "Planning", False, ""),
]

def GuideSearch():
    """Typed 'sprint' in the guide panel: Cycles comes first, and says why."""
    p = Page()
    bar = (
        f'<div style="display: flex; align-items: center; justify-content: space-between; '
        f'padding: 9px 16px 8px; border-bottom: 1px solid var(--line); {SMALL}">'
        f'<span style="{MUT}">3 articles for <strong style="color: var(--ink)">“sprint”</strong></span>'
        f'<a href="GuideBoard.dc.html" style="font-weight: 600; color: var(--acc)">Clear</a></div>'
    )
    rows = []
    for i, (title_t, why_t, snippet, section_t, top_hit, href) in enumerate(SEARCH_HITS):
        bg = "background: var(--soft); --ko: var(--soft); box-shadow: inset 3px 0 0 var(--acc)" if top_hit else ""
        why_c = "color: var(--acc); font-weight: 600" if top_hit else f"{MUT}; font-weight: 500"
        attr = f'href="{href}"' if href else 'role="link" tabindex="0"'
        rows.append(
            f'<li style="{"" if i == 0 else "border-top: 1px solid var(--line); "}{bg}">'
            f'<a {attr} style="display: block; padding: 12px 16px 13px; line-height: 1.45">'
            f'<span style="display: flex; align-items: center; justify-content: space-between; gap: 8px">'
            f'<span style="font-size: 15px; font-weight: 700">{title_t}</span>{far(p)}</span>'
            f'<span style="display: block; margin-top: 2px; {SMALL}; {why_c}">{why_t}</span>'
            f'<span style="display: block; margin-top: 4px; font-size: 13.5px; color: var(--ink); text-wrap: pretty">{snippet}</span>'
            f'<span style="display: block; margin-top: 5px; {SMALL}; {MUT}">{section_t}</span>'
            f'</a></li>'
        )
    hits_ul = f'<ul aria-label="Guide search results" style="{UL}; border-bottom: 1px solid var(--line)">{"".join(rows)}</ul>'
    own_work = (
        f'<div style="margin: 14px 16px 0; padding: 11px 13px; border: 1px solid var(--line); '
        f'border-radius: 9px; background: var(--well); --ko: var(--well); line-height: 1.45">'
        f'<span style="display: block; {SMALL}; {MUT}">Looking for your own issues or pages?</span>'
        f'<a href="Search.dc.html" style="display: inline-flex; align-items: center; gap: 7px; margin-top: 4px; '
        f'font-size: 14px; font-weight: 600; color: var(--acc)">Search everything for “sprint” {kbd("/")}</a></div>'
    )
    panel_h = guide_panel(p, bar + hits_ul + own_work, query="sprint")
    return page("Guide search: sprint finds Cycles", p, board_with_panel(p, panel_h))

# ------------------------------------------------ 5. GuideNothing
def GuideNothing():
    """Nothing found in the guide: what one can do then, and Ask with upfront plan notice."""
    p = Page()
    q = "time tracking"
    empty_top = (
        f'<div style="padding: 20px 16px 14px">'
        f'<span style="display: flex; margin-bottom: 9px; color: var(--acc)">{p.ic("search", 26)}</span>'
        f'<h2 style="margin: 0 0 5px; font-size: 18px; line-height: 1.28; font-weight: 700">'
        f'Nothing in the guide matches “{q}”</h2>'
        f'<p style="margin: 0; font-size: 14px; line-height: 1.5; {MUT}; text-wrap: pretty">'
        f'No article mentions those words. Here is what you can try instead.</p>'
        f'</div>'
    )
    def opt_row(first, ic, head_t, sub_t, href=""):
        attr = f'href="{href}"' if href else 'role="button" tabindex="0"'
        return (
            f'<li style="{"" if first else "border-top: 1px solid var(--line)"}">'
            f'<a {attr} style="display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px 11px">'
            f'<span style="display: flex; padding-top: 2px; {MUT}">{p.ic(ic, 17)}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<span style="display: block; font-size: 14px; font-weight: 600">{head_t}</span>'
            f'<span style="display: block; margin-top: 1px; {SMALL}; {MUT}; text-wrap: pretty">{sub_t}</span>'
            f'</span><span style="align-self: center">{far(p)}</span></a></li>'
        )
    options = card([
        opt_row(True, "search", "Try another word",
                "Use a shorter word, or the word another app uses (for example, “sprint” or “ticket”)."),
        opt_row(False, "docs", "Browse “How Nonlinear works” in Docs",
                "Read all 20 articles by topic.", "GuideBook.dc.html"),
        opt_row(False, "board", "Back to The board",
                "Return to the guide for the screen that is open.", "GuideBoard.dc.html"),
    ], "What you can do")

    ask_card = (
        f'<section aria-label="Ask about time tracking" style="margin-top: 14px; padding: 13px 14px 14px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'<h3 style="margin: 0 0 4px; font-size: 15px; font-weight: 700">Ask about “{q}”</h3>'
        f'<p style="margin: 0; {SMALL}; line-height: 1.48; {MUT}; text-wrap: pretty">'
        f'Ask a quick model to check the guide and answer in plain words. Presses nothing and changes nothing.</p>'
        f'<p style="margin: 8px 0 11px; {SMALL}; line-height: 1.42; color: var(--ink); font-weight: 500">'
        f'Uses your Claude, account 2 plan only when you press Ask.</p>'
        f'<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">'
        f'<a href="GuideAsk.dc.html" style="{SEC}; height: 30px; padding: 0 14px; {SMALL}">Ask</a>'
        f'{modelbutton(p, "Haiku 5.5", "Low")}'
        f'</div></section>'
    )
    body = empty_top + f'<div style="padding: 0 16px 16px">{options}{ask_card}</div>'
    panel_h = guide_panel(p, body, query=q, footer_html="")
    return page("Guide search: nothing found", p, board_with_panel(p, panel_h))

# ------------------------------------------------ 6. GuideAsk
def GuideAsk():
    """A question asked and answered from two named articles, with upfront note that Ask uses the plan."""
    p = Page()
    top_back = back_row(
        p,
        "The board",
        "GuideBoard.dc.html",
        f'<a href="GuideBoard.dc.html" style="{MUT}; font-weight: 500">Clear</a>',
    )
    q_bubble = (
        f'<div style="align-self: flex-end; max-width: 92%; padding: 9px 12px 10px; '
        f'border-radius: 11px 11px 4px 11px; background: var(--soft); --ko: var(--soft); '
        f'font-size: 14px; line-height: 1.48">'
        f'If I snooze an issue that an agent has, do I lose what it found out?</div>'
    )
    answer_txt = (
        f'<div style="font-size: 14px; line-height: 1.54; color: var(--ink); text-wrap: pretty">'
        f'<p style="margin: 0">No. When you snooze an issue that an agent has, Nonlinear asks you first before ending its claim.</p>'
        f'<p style="margin: 9px 0 0">If you go ahead, the claim ends and the agent is told at its next step. '
        f'Every note, comment, and saved file stays on the issue for whoever picks it up once it wakes.</p>'
        f'</div>'
    )
    def src_row(first, title_t, sec_t, href):
        return (
            f'<li style="{"" if first else "border-top: 1px solid var(--line)"}">'
            f'<a href="{href}" style="display: flex; align-items: center; gap: 9px; padding: 9px 11px 9px 12px">'
            f'{p.ic("docs", 16, "color: var(--acc)")}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35">'
            f'<span style="display: block; font-size: 14px; font-weight: 600">{title_t}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{sec_t}</span>'
            f'</span>{far(p)}</a></li>'
        )
    sources = (
        f'<div>'
        f'<p style="margin: 0 0 6px; {SMALL}; font-weight: 600; {MUT}">Answered from 2 guide articles</p>'
        + card([
            src_row(True, "Put an issue away for later", "Good to know", "GuideArticle.dc.html"),
            src_row(False, "Claims: one agent at a time", "When a claim ends early", "GuideBook.dc.html"),
        ], "Articles used for this answer")
        + '</div>'
    )
    safe_note = (
        f'<p style="margin: 0; display: flex; align-items: flex-start; gap: 7px; {SMALL}; line-height: 1.45; {MUT}">'
        f'{p.ic("seal", 15, "margin-top: 1px; color: var(--done)")}'
        f'<span>Written by a model. The article counts. Can’t change issues or press buttons.</span></p>'
    )
    try_practice = (
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; '
        f'padding: 9px 12px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<span style="{SMALL}; line-height: 1.38"><strong>Want to try snoozing safely?</strong><br>'
        f'<span style="{MUT}">Try it in Practice without touching real work.</span></span>'
        f'<a href="PracticeBoard.dc.html" style="{SEC}; flex: none; height: 28px; padding: 0 10px; {SMALL}">Open Practice</a></div>'
    )
    thread = (
        f'<div style="padding: 15px 16px 14px; display: flex; flex-direction: column; gap: 12px">'
        f'{q_bubble}{answer_txt}{sources}{try_practice}{safe_note}</div>'
    )
    ask_composer = (
        f'<div style="flex: none; padding: 10px 14px 12px; border-top: 1px solid var(--line); '
        f'background: var(--well); --ko: var(--well)">'
        f'<div style="display: flex; align-items: center; gap: 7px">'
        f'<div role="textbox" aria-label="Ask another question" '
        f'style="flex: 1; min-width: 0; height: 32px; box-sizing: border-box; padding: 0 10px; '
        f'display: flex; align-items: center; border: 1px solid var(--line); border-radius: 7px; '
        f'background: var(--card); --ko: var(--card); font-size: 14px; {MUT}">Ask another question…</div>'
        f'<button style="{SEC}; height: 32px; padding: 0 12px; {SMALL}">Ask</button>'
        f'</div>'
        f'<div style="margin-top: 8px; display: flex; align-items: center; gap: 8px">'
        f'{modelbutton(p, "Haiku 5.5", "Low")}'
        f'<span style="{SMALL}; {MUT}">Claude, account 2</span>'
        f'</div>'
        f'<p style="margin: 5px 1px 0; {SMALL}; line-height: 1.38; color: var(--ink)">'
        f'Uses your plan only when you press Ask.</p>'
        f'</div>'
    )
    panel_h = guide_panel(p, top_back + thread, footer_html=ask_composer)
    return page("Guide: asking a question", p, board_with_panel(p, panel_h))

# ------------------------------------------------ 7. GuideSettings
SETTINGS_DO = [
 ("Keep pages short, or show everything", ""),
 ("Set the Quick-Add shortcut", ""),
 ("Open or fill Practice", "PracticeBoard.dc.html"),
 ("Keep words off GitHub and outside services", ""),
]
SETTINGS_KEYS = [
 ("Open Preferences", ["⌘", ","], ""),
 ("Find any setting, even folded ones", ["⌘", "K"], "GuidePalette.dc.html"),
 ("Open or close the guide", ["⌘", "?"], ""),
]
SETTINGS_RELATED = [
 ("What the little “i” beside settings means", ""),
 ("What leaves this Mac", ""),
 ("Backups and going back", ""),
]

def GuideSettings():
    """The guide panel beside Preferences, General (in the approved grouped left-list frame)."""
    p = Page()
    side = settings_side(p, "prefs", "general")
    bar = page_bar("General", saved(p) + help_btn(p, pressed=True, href="SettingsGeneral.dc.html"))
    left = general_body(p, small=False, wide=760).replace("padding: 22px 40px 0", "padding: 20px 24px 0")
    head = (
        f'<span style="display: block; {SMALL}; {MUT}">On this screen</span>'
        f'<h2 style="margin: 2px 0 5px; font-size: 19px; line-height: 1.25; font-weight: 700">Preferences, General</h2>'
        f'<p style="margin: 0; font-size: 14px; line-height: 1.48; text-wrap: pretty">'
        f'Choose how Nonlinear starts and behaves on this Mac. '
        f'Most settings pages show five common choices and fold the rest under More options.</p>'
    )
    body = (
        f'<div style="padding: 15px 16px 12px">'
        f'{head}'
        f'{sec_label("What you can do here", 14)}{action_list(p, SETTINGS_DO)}'
        f'{sec_label("Keys here", 14)}{key_rows(p, SETTINGS_KEYS)}'
        f'{show_me_card(p, "Check how this Mac is set up", "Review what works, what is half done, and what is off.")}'
        f'{sec_label("Related", 14)}{related_list(p, SETTINGS_RELATED)}'
        f'</div>'
    )
    panel_h = guide_panel(p, body, close_href="SettingsGeneral.dc.html")
    content = f'<div style="flex: 1; min-height: 0; display: flex">{left}{panel_h}</div>'
    return page("Preferences, General, with the guide panel open", p, side + main(bar + content))

# ------------------------------------------------ 8. GuideBook (+ Dark)
TOC_GROUPS = [
 ("Getting started", 2, False, []),
 ("Issues and the board", 5, True, [
  ("The board", "GuideBoard.dc.html", False),
  ("Claims: one agent at a time", "", True),
  ("Put an issue away for later", "GuideArticle.dc.html", False),
  ("Flags and checks", "", False),
  ("Waiting on you and Inbox", "", False),
 ]),
 ("Working with agents", 4, False, []),
 ("Pages and Docs", 3, False, []),
 ("Preferences and backups", 4, False, []),
 ("Shortcuts and search", 2, False, []),
]
BOOK_COUNT = sum(n for _, n, _, _ in TOC_GROUPS)
assert BOOK_COUNT == 20

def book_nav(p):
    """Left list in Docs with 'How Nonlinear works' first, its table of contents, then project wikis and folders."""
    def grp_row(name, count, opened, articles):
        turn = "; transform: rotate(90deg)" if opened else ""
        head = (
            f'<button aria-expanded="{"true" if opened else "false"}" '
            f'style="display: flex; align-items: center; gap: 6px; width: 100%; min-height: 29px; '
            f'padding: 3px 8px; border: 0; border-radius: 6px; background: none; text-align: left; '
            f'font-size: 14px; font-weight: {600 if opened else 500}">'
            f'<span style="flex: none; display: flex; {MUT}{turn}">{p.ic("chevron", 11)}</span>'
            f'<span style="flex: 1; min-width: 0">{name}</span>'
            f'<span style="{SMALL}; font-weight: 400; {MUT}">{count}</span></button>'
        )
        sub = ""
        if opened:
            sub_rows = []
            for label, href, active in articles:
                attr = f'href="{href}"' if href else 'role="link" tabindex="0"'
                sel = "background: var(--sel); --ko: var(--sel); font-weight: 600; color: var(--ink)" if active else "font-weight: 400"
                sub_rows.append(
                    f'<a {attr} {"aria-current=\"page\"" if active else ""} '
                    f'style="display: flex; align-items: center; min-height: 28px; padding: 3px 9px 3px 26px; '
                    f'border-radius: 6px; font-size: 13.5px; line-height: 1.3; {sel}">{label}</a>'
                )
            sub = f'<div style="display: flex; flex-direction: column; gap: 1px; margin: 1px 0 3px">{"".join(sub_rows)}</div>'
        return head + sub

    book_head = (
        f'<div style="display: flex; align-items: center; gap: 7px; padding: 4px 8px 6px">'
        f'{p.ic("help", 17, "color: var(--acc)")}'
        f'<span style="flex: 1; font-size: 14px; font-weight: 700">How Nonlinear works</span>'
        f'<span style="{SMALL}; {MUT}">{BOOK_COUNT}</span></div>'
    )
    toc = "".join(grp_row(*g) for g in TOC_GROUPS)

    lab = lambda t: f'<h2 style="margin: 0; padding: 0 8px 4px; {SMALL}; font-weight: 500; {MUT}">{t}</h2>'
    wiki_rows = "".join(
        f'<a href="PageWrite.dc.html" style="display: flex; align-items: center; gap: 8px; min-height: 29px; '
        f'padding: 3px 8px; border-radius: 6px; font-size: 14px">'
        f'{wave(c, 15)}<span style="flex: 1; min-width: 0">{name}</span>'
        f'<span style="{SMALL}; {MUT}">{cnt}</span></a>'
        for (name, c), cnt in zip(PROJ, (5, 2, 3, 2))
    )
    folder_row = (
        f'<a href="DocsFolder.dc.html" style="display: flex; align-items: center; gap: 8px; min-height: 29px; '
        f'padding: 3px 8px; border-radius: 6px; font-size: 14px">'
        f'{p.ic("folder", 16, MUT)}<span style="flex: 1; min-width: 0">Notes</span>'
        f'<span style="{SMALL}; {MUT}">148</span></a>'
    )
    return (
        f'<nav aria-label="Docs and guide" style="--ko: var(--panel); flex: 0 0 268px; width: 268px; '
        f'box-sizing: border-box; padding: 14px 10px 12px; border-right: 1px solid var(--line); '
        f'display: flex; flex-direction: column; gap: 12px; overflow: hidden">'
        f'<div style="padding: 0 2px">{find("Find in Docs", 242)}</div>'
        f'<div>{book_head}{toc}</div>'
        f'<div style="border-top: 1px solid var(--line); padding-top: 12px">{lab("Project wikis")}{wiki_rows}</div>'
        f'<div>{lab("Folders")}{folder_row}</div>'
        f'</nav>'
    )

def GuideBook(mode="Light"):
    """Docs with 'How Nonlinear works' first in the list, its table of contents, one article open,
    'Copy to my pages', and how it is hidden."""
    p = Page()
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
    head = (
        f'<header style="flex: none; display: flex; align-items: center; gap: 8px; height: 52px; '
        f'box-sizing: border-box; padding: 0 12px 0 18px; border-bottom: 1px solid var(--line)">'
        f'<a href="AllDocs.dc.html" style="{MUT}">Docs</a>{step}'
        f'<span style="{MUT}">How Nonlinear works</span>{step}'
        f'<h1 style="margin: 0; font-size: 14px; font-weight: 600; white-space: nowrap">Claims: one agent at a time</h1>'
        f'<span style="flex: 1"></span>'
        f'<button style="{SEC}; height: 30px; {SMALL}">{p.ic("docs", 15, MUT)}Copy to my pages</button>'
        f'{help_btn(p, pressed=False, href="GuideBoard.dc.html")}'
        f'</header>'
    )
    meta = (
        f'<div style="margin: 8px 0 16px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; '
        f'font-size: 14px; {MUT}">'
        f'<span style="display: inline-flex; align-items: center; gap: 6px; color: var(--ink); font-weight: 500">'
        f'{p.ic("help", 16, "color: var(--acc)")}How Nonlinear works</span>'
        f'<span aria-hidden="true">·</span><span>Issues and the board</span>'
        f'<span aria-hidden="true">·</span><span>Nonlinear {NEW_VER}</span>'
        f'<span aria-hidden="true">·</span><span>Read-only</span>'
        f'</div>'
    )
    readonly_bar = (
        f'<section aria-label="About this guide book" style="margin: 0 0 22px; display: flex; align-items: center; '
        f'gap: 14px; padding: 11px 13px 12px 15px; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--well); --ko: var(--well)">'
        f'<div style="flex: 1; min-width: 0; font-size: 13.5px; line-height: 1.48; text-wrap: pretty">'
        f'<strong>Comes with Nonlinear and can’t be edited here.</strong> '
        f'<span style="{MUT}">Not in your backups, your page count, or what agents get before their work. '
        f'Hiding it from Docs leaves “?” on every screen.</span>'
        f'</div>'
        f'<button style="{SEC}; flex: none; height: 30px; padding: 0 11px; {SMALL}">Hide from Docs</button>'
        f'</section>'
    )
    h3 = lambda t: f'<h3 style="margin: 22px 0 8px; font-size: 19px; line-height: 1.3; font-weight: 700">{t}</h3>'
    p_ = lambda t: f'<p style="margin: 0 0 14px; font-size: 15.5px; line-height: 1.6; text-wrap: pretty">{t}</p>'
    bullets = "".join(
        f'<li style="padding: 3px 0; font-size: 15.5px; line-height: 1.56; text-wrap: pretty">{t}</li>'
        for t in [
            "<strong>The agent hands it over:</strong> its notes stay on the issue so the next agent starts where it left off.",
            "<strong>30 quiet minutes pass:</strong> if nothing reaches Nonlinear from the agent, the claim ends and the notes stay.",
            "<strong>You drag the card back to To do, or snooze it:</strong> Nonlinear asks first before ending the claim.",
        ]
    )
    article_body = (
        f'<article style="flex: 1; min-width: 0; overflow: hidden; box-sizing: border-box; padding: 28px 54px 0">'
        f'<div style="max-width: 636px; margin: 0 auto">'
        f'<h2 style="margin: 0; font-size: 30px; line-height: 1.18; font-weight: 700">Claims: one agent at a time</h2>'
        f'{meta}{readonly_bar}'
        f'{p_("A claim means one agent is working on an issue so no other agent starts the same job at the same time. The first agent to ask gets the claim, and any other agent is told who has it.")}'
        f'{h3("How a claim works")}'
        f'{numbered_steps(["Start an agent on a project, or hand it an issue. The agent claims one issue before it changes any file.", "While it works, its face appears on the card and in the sidebar under <strong>On shift now</strong>.", "When it finishes, the issue moves to <strong>In review</strong> or <strong>Needs a check</strong>, and the claim ends."]).replace("font-size: 14px", "font-size: 15.5px")}'
        f'{h3("When a claim ends early")}'
        f'<ul style="margin: 0 0 14px; padding: 0 0 0 21px">{bullets}</ul>'
        f'{h3("Good to know")}'
        f'{p_("Ending a claim never deletes an agent’s notes, comments, or saved files. You can change the 30-minute quiet limit in a team’s settings, or turn it off with “Never”.")}'
        f'</div></article>'
    )
    body = f'<div style="flex: 1; min-height: 0; display: flex">{book_nav(p)}{article_body}</div>'
    return page("Docs: How Nonlinear works", p, sidebar(p, "alldocs") + main(head + body), mode=mode)

# ------------------------------------------------ 9. GuideKeys
def GuideKeys():
    """The list of shortcuts (Shortcuts from needs_you.py) with Command-? and a clear way to the guide."""
    p = Page()
    left_groups = [
        ("Anywhere", [
            ("Do something, or find an issue", ["⌘", "K"]),
            ("New issue", ["C"]),
            ("Search everything", ["/"]),
            ("Undo the last change", ["⌘", "Z"]),
            ("Show this list", ["?"]),
            ("Open the guide for this screen", ["⌘", "?"]),
            ("Close, or go back", ["Esc"]),
        ]),
        KEYLIST[0][1],
    ]
    right_groups = [
        KEYLIST[1][0],
        ("On an issue, or on those you selected", [
            *KEYLIST[1][1][1][:-1],
            ("Snooze for later", ["H"]),
            KEYLIST[1][1][1][-1],
        ]),
    ]
    line = lambda t, keys, accent=False: (
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 14px; min-height: 31px">'
        f'<dt style="{"font-weight: 600" if accent else ""}">{t}</dt>'
        f'<dd style="margin: 0; display: flex">{kbd(*keys)}</dd></div>'
    )
    grp = lambda t, rows: (
        f'<section><h3 style="margin: 0 0 5px; padding-bottom: 6px; border-bottom: 1px solid var(--line); '
        f'font-size: 14px; font-weight: 700">{t}</h3>'
        f'<dl style="margin: 0">{"".join(line(lbl, ks, lbl.startswith("Open the guide")) for lbl, ks in rows)}</dl></section>'
    )
    cols = "".join(
        f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 20px">'
        f'{"".join(grp(*g) for g in col_groups)}</div>'
        for col_groups in (left_groups, right_groups)
    )
    close_b = (
        f'<a href="GuideBoardClosed.dc.html" aria-label="Close" '
        f'style="width: 30px; height: 30px; display: grid; place-items: center; border-radius: 7px; {MUT}">'
        f'{p.ic("close", 16)}</a>'
    )
    guide_foot = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 13px 26px; '
        f'border-top: 1px solid var(--line); border-radius: 0 0 12px 12px; background: var(--well); --ko: var(--well)">'
        f'{p.ic("help", 20, "color: var(--acc)")}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<strong style="font-size: 14px">Looking for how something works?</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Open the guide for this screen, or browse every article in Docs.</span>'
        f'</div>'
        f'<a href="GuideBook.dc.html" style="{QUIET}; height: 32px; {SMALL}">Read in Docs</a>'
        f'<a href="GuideBoard.dc.html" style="{SEC}; height: 32px; {SMALL}">Open the guide {kbd("⌘", "?")}</a>'
        f'</div>'
    )
    d = dialog(
        "Shortcuts",
        760,
        f'<div style="padding: 20px 26px 22px">'
        f'<div style="display: flex; align-items: center; margin-right: -8px">'
        f'<h2 style="margin: 0; font-size: 20px; font-weight: 700">Shortcuts</h2>'
        f'<span style="flex: 1; padding-left: 13px; {MUT}">Single keys do nothing while you type.</span>'
        f'{close_b}</div>'
        f'<div style="margin-top: 18px; display: flex; gap: 36px">{cols}</div>'
        f'</div>{guide_foot}',
    )
    bg = sidebar(p, "board") + main(board_head(p, guide_open=False) + viewbar(p, "board") + board_columns(p, narrow=False))
    return page("Shortcuts, with the way to the guide", p, bg + veil(d, 118))

# ------------------------------------------------ 10. GuidePalette
def GuidePalette():
    """Command-K with 'From the guide' as the last group."""
    p = Page()
    hi = lambda t: re.sub(r"([Cc]laims?)", rf'<span style="{MARKED}">\1</span>', t)
    def line(lead, text, right="", on=False, href=""):
        row = menuline(f'<span style="width: 20px; display: flex; justify-content: center">{lead}</span>', text, right, on)
        if href:
            row = row.replace("<button ", f'<a href="{href}" ').replace("</button>", "</a>")
        return row
    def group(name, lines, right=""):
        r_h = f'<span style="font-weight: 400">{right}</span>' if right else ""
        return (
            f'<section style="padding: 0 6px 6px">'
            f'<h3 style="margin: 0; display: flex; align-items: center; justify-content: space-between; '
            f'padding: 8px 9px 5px; {SMALL}; font-weight: 500; {MUT}"><span>{name}</span>{r_h}</h3>'
            f'{"".join(lines)}</section>'
        )
    issues = group("Issues", [
        line(p.st("progress", 17),
             f'<span style="display: inline-block; width: 57px; {SMALL}; {MUT}">NON-14</span>{hi(ISS[14][2])}',
             p.av("Merino", 20), on=True, href="IssuePage.dc.html"),
        line(p.st("todo", 17),
             f'<span style="display: inline-block; width: 57px; {SMALL}; {MUT}">NON-17</span>{hi(ISS[17][2])}',
             flag(p, "yours", "Flagged by you"), href="IssueFree.dc.html"),
    ])
    actions = group("Actions", [
        line(p.av("Merino", 18), f"End Merino’s {hi('claim')} on NON-14",
             f'<span style="{SMALL}; {MUT}">Claims and status</span>'),
    ])
    pages_g = group("Pages", [
        line(p.ic("file", 17, MUT), f"How {hi('claims')} work",
             f'<span style="{SMALL}; {MUT}">Claims and status · Your page</span>', href="PageWrite.dc.html"),
    ])
    guide_g = group("From the guide", [
        line(p.ic("help", 17, "color: var(--acc)"), f"{hi('Claims')}: one agent at a time",
             f'<span style="{SMALL}; {MUT}">How claims start, end, and hand off</span>', href="GuideBook.dc.html"),
        line(p.ic("help", 17, "color: var(--acc)"), "Move a card that an agent has",
             f'<span style="{SMALL}; {MUT}">What happens when you drag a claimed card</span>', href="GuideBoard.dc.html"),
    ], "Opens in guide")
    foot = lambda k, t: f'<span style="display: inline-flex; align-items: center; gap: 7px">{kbd(*k)}{t}</span>'
    menu = dialog(
        "Command menu",
        650,
        f'<div style="display: flex; align-items: center; gap: 11px; height: 54px; padding: 0 14px 0 17px; '
        f'border-bottom: 1px solid var(--line); font-size: 17px">'
        f'{p.ic("search", 19, MUT)}<span style="flex: 1">claim{CARET}</span>{kbd("Esc")}</div>'
        f'<div>{issues}{actions}{pages_g}'
        f'<div style="margin: 2px 12px 0; border-top: 1px solid var(--line)"></div>{guide_g}</div>'
        f'<div style="display: flex; gap: 18px; padding: 9px 15px; border-top: 1px solid var(--line); {SMALL}; {MUT}">'
        f'{foot("↑↓", "Choose")}{foot(["Enter"], "Open")}'
        f'<span style="margin-left: auto; display: inline-flex; gap: 16px">{foot("?", "All shortcuts")}{foot(["⌘", "?"], "Guide")}</span>'
        f'</div>',
    )
    bg = sidebar(p, "board") + main(board_head(p, guide_open=False) + viewbar(p, "board") + board_columns(p, narrow=False))
    return page("Command menu: From the guide as the last group", p, bg + veil(menu, 104))

# ------------------------------------------------ 11. GuideNew
UPDATE_ITEMS = [
 ("Snooze an issue until later",
  "Hide an issue until a day you pick, or until something happens on it.",
  "Put an issue away for later", "GuideArticle.dc.html"),
 ("A guide on every screen",
  "Press “?” or ⌘? to read about the screen you are on. Also in Docs.",
  "How Nonlinear works", "GuideBook.dc.html"),
 ("Clearer handoffs when an agent pauses",
  "The strip beside a chat shows how far an agent got before pausing.",
  "Claims: one agent at a time", "GuideBook.dc.html"),
]

def GuideNew():
    """After an update: What moved, What is new with guide links, and new or changed settings right here
    under Preferences, New versions (nothing opens by itself)."""
    p = Page()
    side = settings_side(p, "prefs", "versions")
    right_top = f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Look now</button>{help_btn(p, pressed=False)}'
    bar = page_bar("New versions", right_top)

    status = now_bar(
        p,
        p.st("done", 18),
        f"Nonlinear {NEW_VER}.",
        f"Updated today at 9:12 AM from {CUR_VER}. This is the newest.",
        f'<a href="VersionOlder.dc.html" style="{LINK}; {SMALL}">Go back to {CUR_VER}…</a>',
    )
    hero_head = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 18px; '
        f'border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">'
        f'{nl_icon(34)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.35">'
        f'<h2 style="margin: 0; font-size: 16px; font-weight: 700">What is new in Nonlinear {NEW_VER}</h2>'
        f'<span style="display: block; {SMALL}; {MUT}; {NUM}">{NEW_DATE} · 2 moved · 3 new · 3 settings · Built-in guide updated</span>'
        f'</div>'
        f'<a href="GuideBook.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">{p.ic("help", 15, "color: var(--acc)")}Open guide in Docs</a>'
        f'</div>'
    )
    sec_bar = lambda t, right="": (
        f'<div style="display: flex; align-items: center; justify-content: space-between; padding: 6px 18px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; font-weight: 600; {MUT}">'
        f'<span>{t}</span><span>{right}</span></div>'
    )
    moved_row = lambda text_h, link_t, href, first=False: (
        f'<li style="display: flex; align-items: center; gap: 12px; padding: 7px 18px'
        f'{"" if first else "; border-top: 1px solid var(--line)"}; font-size: 14px">'
        f'<span style="flex: 1; min-width: 0">{text_h}</span>'
        f'<a href="{href}" style="{LINK}; {SMALL}; white-space: nowrap">{link_t}</a></li>'
    )
    moved_sec = (
        sec_bar("What moved", "Your settings came along").replace("border-top: 1px solid var(--line); ", "")
        + f'<ul aria-label="What moved" style="{UL}">'
        + moved_row('<strong>Your name</strong> moved from General to <strong>Your profile</strong>.', "Open Your profile", "ProfileMine.dc.html", True)
        + moved_row('<strong>Quiet hours</strong> for phones is now <strong>Notices at night</strong> under Phones (off at first).', "Open Phones", "PhonesNow.dc.html")
        + '</ul>'
    )
    def item_row(i, title_t, desc_t, art_label, href):
        attr = f'href="{href}"' if href else 'role="link" tabindex="0"'
        return (
            f'<li style="display: flex; align-items: center; gap: 14px; padding: 8px 16px 8px 18px'
            f'{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<strong style="display: block; font-size: 14px">{title_t}</strong>'
            f'<span style="display: block; {SMALL}; {MUT}; max-width: 60ch">{desc_t}</span>'
            f'</span>'
            f'<a {attr} style="flex: none; display: inline-flex; align-items: center; gap: 5px; {SMALL}; '
            f'font-weight: 600; color: var(--acc); white-space: nowrap">'
            f'{p.ic("docs", 14, "color: var(--acc)")}{art_label}{far(p)}</a>'
            f'</li>'
        )
    new_sec = (
        sec_bar("What is new", "Read in the guide")
        + f'<ul aria-label="What is new in {NEW_VER}" style="{UL}">{"".join(item_row(i, *x) for i, x in enumerate(UPDATE_ITEMS))}</ul>'
    )
    def set_ctrl_row(title_html, sub, ctrl, first=False):
        return (
            f'<li style="display: flex; align-items: center; gap: 14px; padding: 9px 16px 9px 18px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<div style="flex: 1; min-width: 0; line-height: 1.36">'
            f'<div style="display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 14px; font-weight: 700">{title_html}</div>'
            f'<span style="display: block; margin-top: 1px; {SMALL}; {MUT}; max-width: 58ch">{sub}</span>'
            f'</div><span style="flex: none">{ctrl}</span></li>'
        )
    new_settings_sec = (
        sec_bar("New and changed settings", "Set them here, or leave as at first")
        + f'<ul aria-label="New and changed settings" style="{UL}">'
        + set_ctrl_row(
            f'<span>Finished worktrees</span>{pill("At first: I tick them", "well")}',
            "Move clean, merged worktrees to the Mac’s Trash after 24 hours, or keep ticking them yourself.",
            rad(p, "Finished worktrees", "I tick them", "I tick them", "Clear by themselves", pad=9),
            True,
        )
        + set_ctrl_row(
            f'<span>Notices at night (phone)</span>{pill("At first: Off", "well")}',
            "Quiets phone notices while you sleep, following your phone’s clock.",
            rad(p, "Notices at night", "Off", "Off", "10 PM to 7 AM", "Other…", pad=8),
        )
        + set_ctrl_row(
            f'<span>Show how long an issue has waited</span>{pill("First setting changed", "acc")}',
            "Now on at first for new projects only. Existing projects keep what you set.",
            f'<span style="margin-right: -6px">{flip(True, "Show how long an issue has waited")}</span>',
        )
        + '</ul>'
    )
    hero_foot = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 9px 18px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="flex: 1; min-width: 0; {MUT}">Nothing opens by itself after an update. All 39 earlier settings stay as you set them.</span>'
        f'{extlink(p, "Full notes on GitHub")}'
        f'</div>'
    )
    hero_card = (
        f'<section aria-label="What is new" style="border: 1.5px solid var(--acc); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden">{hero_head}{moved_sec}{new_sec}{new_settings_sec}{hero_foot}</section>'
    )

    settings_summary = (
        f'<div style="margin-top: 10px; display: flex; align-items: center; gap: 14px; padding: 9px 14px 9px 16px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<span style="flex: 1; min-width: 0; {SMALL}"><strong style="font-size: 14px">Look for new versions:</strong> '
        f'Never by itself <span style="{MUT}">· Checked with Nonlinear’s update key from GitHub.</span></span>'
        f'<a href="VersionSettings.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Version settings…</a></div>'
    )
    body = column(status + hero_card + settings_summary, wide=860, pad=14)
    return page("After an update: What moved, what is new, and new settings", p, side + main(bar + body))

# ------------------------------------------------ 12. GuidePhone & GuidePhoneArticle (390 x 844)
PHONE_SIZE = (390, 844)

def GuidePhone():
    """The phone's settings ('This phone') with the Guide row cleanly placed under This phone."""
    p = Page()
    box = lambda t, inner: (
        f'<section>{f"<h2 style=\"margin: 0 0 5px 16px; font-size: 15px; font-weight: 600; {MUT}\">{t}</h2>" if t else ""}'
        f'<div style="padding: 2px 16px; border: 1px solid var(--line); border-radius: 16px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden">{inner}</div></section>'
    )
    more_row = lambda t, now, first=False: (
        f'<button style="display: flex; align-items: center; gap: 8px; width: 100%; min-height: 46px; '
        f'padding: 0; border: 0; {"" if first else "border-top: 1px solid var(--line); "}'
        f'background: none; text-align: left; font-size: 17px; font-weight: 500">'
        f'<span style="flex: 1">{t}</span><span style="font-size: 16px; font-weight: 400; {MUT}">{now}</span>'
        f'{p.ic("chevron", 18, "color: var(--mut)")}</button>'
    )
    guide_row = (
        f'<a {phone_to("GuidePhoneArticle")} style="display: flex; align-items: center; gap: 8px; '
        f'margin: 0 -16px -2px; padding: 0 16px; min-height: 48px; border-top: 1px solid var(--line); '
        f'background: var(--soft); --ko: var(--soft); font-size: 17px; font-weight: 600">'
        f'<span style="flex: 1">Guide</span>'
        f'<span style="font-size: 15px; font-weight: 500; color: var(--acc)">How Nonlinear works</span>'
        f'{p.ic("chevron", 18, "color: var(--acc)")}</a>'
    )
    me = (
        f'<div style="display: flex; align-items: center; gap: 13px; padding: 9px 0">'
        f'<span style="display: flex">{p.av("Fred", 42)}</span>'
        f'<span style="flex: 1; line-height: 1.32"><strong style="font-size: 17px">Fred’s iPhone</strong><br>'
        f'<span style="font-size: 15px; {MUT}">Your Mac was here 4 seconds ago</span></span>'
        f'{p.st("done", 22)}</div>'
    )
    fl = lambda on, t, hint="", first=False: phone_flip(on, t, hint, first).replace("min-height: 50px", "min-height: 46px")
    tell = (
        fl(True, "An agent asks me something", first=True)
        + fl(True, "An agent is stuck")
        + fl(True, "Something needs my check")
        + fl(True, "Nonlinear itself has trouble")
        + more_row("Everything else", "5, all off")
    )
    quiet = fl(False, "Notices at night", "Off at first. Quiet from 10 PM to 7 AM when on.", True)
    this_phone = more_row("Looks", "Like on my Mac", True) + more_row("Kept on this phone", "3.1 MB") + guide_row
    body = (
        phone_back(p, "Back")
        + f'<h1 style="flex: none; margin: 0; padding: 0 {PAD}px 8px; font-size: 29px; line-height: 1.15; font-weight: 700">This phone</h1>'
        + goes_on(
            f'<div style="display: flex; flex-direction: column; gap: 12px">'
            f'<div style="padding: 0 16px; border-radius: 16px; background: var(--well); --ko: var(--well)">{me}</div>'
            f'{box("Tell me on this phone", tell)}'
            f'{box("", quiet)}'
            f'{box("This phone", this_phone)}'
            f'{phone_small("To take Nonlinear off this phone, cancel it on your Mac: Preferences, Phones.", "padding: 0 16px")}'
            f'</div>',
            "0 16px",
        )
    )
    return phone_screen("the guide under settings", p, body)

def GuidePhoneArticle():
    """One article opened on the phone, reachable under This phone > Guide."""
    p = Page()
    search_b = f'<button aria-label="Search the guide" style="{ROUND}; color: var(--acc)">{p.ic("search", 23)}</button>'
    kicker = (
        f'<p style="margin: 0 0 4px; display: flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 600; color: var(--acc)">'
        f'{p.ic("help", 16)}How Nonlinear works</p>'
    )
    title_h = phone_h2("Answer an agent from your phone", "font-size: 24px; line-height: 1.18")
    intro_p = (
        f'<p style="margin: 7px 0 0; font-size: 15.5px; line-height: 1.45">'
        f'When an agent needs a choice from you, it waits under Waiting. You can answer with one tap, even without internet.</p>'
    )
    def pstep(i, text):
        return (
            f'<li style="display: flex; gap: 11px; align-items: flex-start">'
            f'<span style="flex: none; width: 24px; height: 24px; margin-top: 1px; border-radius: 12px; '
            f'background: var(--soft); color: var(--acc); font-size: 14px; font-weight: 700; '
            f'line-height: 24px; text-align: center">{i}</span>'
            f'<span style="flex: 1; font-size: 15.5px; line-height: 1.4">{text}</span></li>'
        )
    steps_sec = (
        f'<section style="margin-top: 14px">'
        f'<h3 style="margin: 0 0 8px; font-size: 16px; font-weight: 700">Steps</h3>'
        f'<ol style="{UL}; display: flex; flex-direction: column; gap: 9px">'
        f'{pstep(1, "Open <strong>Waiting</strong> at the bottom and tap one.")}'
        f'{pstep(2, "Read what the agent asks and its pick.")}'
        f'{pstep(3, "Tap an answer, or write your own below.")}'
        f'</ol></section>'
    )
    good_items = [
        "<strong>Five seconds to take back.</strong> After you tap, <strong>Take back</strong> stays on top for 5 seconds before the answer goes out.",
        "<strong>Works without internet.</strong> Your answer waits on this phone and sends once you are back online.",
        "<strong>Private on the locked screen.</strong> Notices name the agent and why, never words from your issues.",
    ]
    good_card = (
        f'<section aria-label="Good to know" style="margin-top: 15px; padding: 12px 15px 13px; '
        f'border-radius: 15px; background: var(--well); --ko: var(--well)">'
        f'<h3 style="margin: 0 0 7px; font-size: 15.5px; font-weight: 700">Good to know</h3>'
        f'<ul style="margin: 0; padding: 0 0 0 18px; display: flex; flex-direction: column; gap: 6px">'
        + "".join(f'<li style="font-size: 14.5px; line-height: 1.42">{t}</li>' for t in good_items)
        + '</ul></section>'
    )
    rel = (
        f'<div style="margin-top: 12px; border-top: 1px solid var(--line); padding-top: 2px">'
        f'<a {phone_to("PhoneAsleep")} style="display: flex; align-items: center; gap: 10px; min-height: 44px; '
        f'font-size: 16px; font-weight: 600; color: var(--acc)">'
        f'{p.ic("docs", 18, MUT)}<span style="flex: 1">When your Mac is asleep</span>'
        f'{p.ic("chevron", 17, MUT)}</a></div>'
    )
    offline = phone_small("Kept on this phone. Works without internet.", "margin-top: 2px; font-size: 14px")
    body = phone_back(p, "Guide", search_b, "GuidePhone") + goes_on(
        kicker + title_h + intro_p + steps_sec + good_card + rel + offline,
        f"2px {PAD}px 0",
    )
    return phone_screen("one guide article", p, body)

# ------------------------------------------------ Export rows for build.py (set guide)
GD = [
 [("GuideBoard", "The board, with the guide panel open", GuideBoard, False),
  ("GuideBoardClosed", "The board, with the quiet ? closed", GuideBoardClosed, False),
  ("GuideArticle", "Guide article: Put an issue away for later", GuideArticle, False),
  ("GuideSearch", "Guide search: sprint finds Cycles", GuideSearch, False),
  ("GuideNothing", "Guide search: nothing found", GuideNothing, False),
  ("GuideAsk", "Guide: asking a question", GuideAsk, False)],
 [("GuideSettings", "Preferences, General, with the guide panel open", GuideSettings, False),
  ("GuideBook", "Docs: How Nonlinear works", GuideBook, False),
  ("GuideKeys", "Shortcuts, with the way to the guide", GuideKeys, False),
  ("GuidePalette", "Command menu: From the guide as the last group", GuidePalette, False),
  ("GuideNew", "After an update: What is new with ways to articles", GuideNew, False)],
 [("GuideBoardSmall", "The board with guide drawer, small window", lambda: GuideBoard(True), True),
  ("GuideArticleSmall", "Guide article drawer, small window", lambda: GuideArticle(True), True),
  ("GuideBoardDark", "The board with the guide panel, dark", lambda: GuideBoard(mode="Dark"), False),
  ("GuideArticleDark", "Guide article: Put an issue away for later, dark", lambda: GuideArticle(mode="Dark"), False),
  ("GuideBookDark", "Docs: How Nonlinear works, dark", lambda: GuideBook(mode="Dark"), False)],
]
GDP = [
 [("GuidePhone", "Phone: the guide under settings", GuidePhone, PHONE_SIZE),
  ("GuidePhoneArticle", "Phone: one guide article", GuidePhoneArticle, PHONE_SIZE)],
]
GD = [[(name, title_, told(newest(draw)), small) for name, title_, draw, small in row] for row in GD]
GDP = [[(name, title_, told(newest(draw)), small) for name, title_, draw, small in row] for row in GDP]

# ================================================ Second set (set guide2)
# Matches the built implementation in web/src/screens/guide/panel.tsx,
# web/src/screens/guide/guide.css, web/src/screens/shell/shell.css (.screen-frame),
# web/src/parts/guide-button.tsx, and web/guide/articles/{trash,bring-back,claims}.md.

def part_a_top(p, query="", close_href="GuideBoardClosed.dc.html", overlay=False, all_open=False):
    """Top bar inside the Part A guide panel: search box, All articles button, and close button."""
    border = "border: 1.5px solid var(--acc)" if query else "border: 1px solid var(--line)"
    if query:
        inside = f'<span style="flex: 1; min-width: 0; font-size: 14px; color: var(--ink); white-space: nowrap; overflow: hidden">{query}{CARET}</span>'
        clear = (
            f'<a href="GuidePartA.dc.html" aria-label="Clear search" '
            f'style="flex: none; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 5px; {MUT}">'
            f'{p.ic("close", 13)}</a>'
        )
    else:
        inside = f'<span style="flex: 1; min-width: 0; font-size: 14px; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">Search the guide</span>'
        clear = ""
    search_box = (
        f'<div role="searchbox" aria-label="Search the guide" '
        f'style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 7px; height: {32 if overlay else 34}px; '
        f'box-sizing: border-box; padding: 0 7px 0 10px; {border}; border-radius: 8px; background: var(--card); --ko: var(--card)">'
        f'{p.ic("search", 15, MUT)}{inside}{clear}</div>'
    )
    all_look = "background: var(--sel); --ko: var(--sel); color: var(--ink)" if all_open else MUT
    all_btn = (
        f'<a href="GuideAll.dc.html" aria-label="All articles" title="All articles" '
        f'{"aria-current=\"page\" " if all_open else ""}'
        f'style="flex: none; width: 30px; height: 30px; display: grid; place-items: center; border-radius: 7px; {all_look}">'
        f'{p.ic("docs", 16)}</a>'
    )
    close_btn = (
        f'<a href="{close_href}" aria-label="Close guide" title="Close guide" '
        f'style="flex: none; width: 30px; height: 30px; display: grid; place-items: center; border-radius: 7px; {MUT}">'
        f'{p.ic("close", 15)}</a>'
    )
    pad = "8px 8px 8px 12px" if overlay else "9px 10px 9px 14px"
    return (
        f'<div style="flex: none; display: flex; align-items: center; gap: 4px; padding: {pad}; '
        f'border-bottom: 1px solid var(--line)">{search_box}{all_btn}{close_btn}</div>'
    )

def part_a_panel(p, body_html, query="", footer_html="", overlay=False, floating=False, top_px=173,
                 close_href="GuideBoardClosed.dc.html", all_open=False, scroll_thumb=None):
    """The real built Part A guide panel (beside at 384 px, overlay at 372 px, or floating above a dialog)."""
    sb = (
        f'<span aria-hidden="true" style="position: absolute; right: 3px; top: {scroll_thumb[0]}px; width: 4px; '
        f'height: {scroll_thumb[1]}px; border-radius: 2px; background: color-mix(in srgb, var(--mut) 40%, transparent)"></span>'
        if scroll_thumb else ""
    )
    mid = (
        f'<div style="position: relative; flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column">'
        f'{body_html}{sb}</div>'
    )
    if floating:
        wrap_style = (
            f"position: absolute; top: {top_px}px; right: 8px; bottom: 8px; z-index: 6; width: {PANEL_SMALL_W}px; "
            f"box-sizing: border-box; border: 1px solid var(--line); border-radius: 10px; "
            f"background: var(--card); --ko: var(--card); box-shadow: 0 24px 64px rgba(10, 14, 20, .3); "
            f"display: flex; flex-direction: column; overflow: hidden"
        )
    elif overlay:
        wrap_style = (
            f"position: absolute; top: 0; right: 0; bottom: 0; z-index: 4; width: {PANEL_SMALL_W}px; "
            f"box-sizing: border-box; border-left: 1px solid var(--line); background: var(--card); --ko: var(--card); "
            f"box-shadow: -12px 0 36px rgba(10, 14, 20, .20); display: flex; flex-direction: column"
        )
    else:
        wrap_style = (
            f"flex: 0 0 {PANEL_W}px; width: {PANEL_W}px; min-height: 0; box-sizing: border-box; "
            f"border-left: 1px solid var(--line); background: var(--panel); --ko: var(--panel); "
            f"display: flex; flex-direction: column"
        )
    return (
        f'<aside aria-label="Guide" style="{wrap_style}">'
        f'{part_a_top(p, query=query, close_href=close_href, overlay=overlay or floating, all_open=all_open)}'
        f'{mid}{footer_html}</aside>'
    )

def good_box(items, tight=False):
    """'Good to know' card matching guide.css (h3[data-good] + ul)."""
    bullets = "".join(
        f'<li style="padding: {1 if tight else 2}px 0; font-size: {13 if tight else 13.5}px; '
        f'line-height: {1.38 if tight else 1.44}; text-wrap: pretty">{t}</li>'
        for t in items
    )
    pad = "8px 11px 8px 12px" if tight else "10px 13px 10px 14px"
    return (
        f'<section aria-label="Good to know" style="margin-top: {8 if tight else 12}px; padding: {pad}; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<h3 style="margin: 0 0 3px; {SMALL}; font-weight: 700; color: var(--ink)">Good to know</h3>'
        f'<ul style="margin: 0; padding: 0 0 0 17px">{bullets}</ul></section>'
    )

def help_sign(p, pressed=False, href="", extra=""):
    """The quiet '?' button matching web/src/parts/guide-button.tsx (32 x 32, 19 px icon)."""
    to = href or ("GuideBoardClosed.dc.html" if pressed else "GuidePartA.dc.html")
    look = "background: var(--sel); --ko: var(--sel); color: var(--ink)" if pressed else f"background: none; {MUT}"
    label = "Close guide" if pressed else "Open guide for this screen"
    return (
        f'<a href="{to}" aria-label="{label}" aria-expanded="{"true" if pressed else "false"}" title="{label}" '
        f'style="flex: none; width: 32px; height: 32px; display: grid; place-items: center; '
        f'border: 0; border-radius: 7px; {look}{"; " + extra if extra else ""}">{p.ic("help", 19)}</a>'
    )

# ------------------------------------------------ 1. GuideFirstStart
def GuideFirstStart():
    """The first start with the quiet '?' at the top right of its card (18 px from both edges),
    matching web/src/screens/shell/shell.css (:has(> .start)) because this page has no head."""
    p = Page()
    def step(i, label):
        st = "progress" if i == 0 else "todo"
        cur = ' aria-current="step"' if i == 0 else ""
        look = "background: var(--sel); --ko: var(--sel); font-weight: 600" if i == 0 else MUT
        return (
            f'<li{cur} style="display: flex; align-items: center; gap: 11px; min-height: 36px; '
            f'padding: 0 10px; border-radius: 7px; {look}">{p.st(st)}<span>{label}</span></li>'
        )
    left = (
        f'<nav aria-label="Setting up" style="--ko: var(--side); flex: 0 0 236px; box-sizing: border-box; '
        f'padding: 14px 10px; display: flex; flex-direction: column; gap: 24px">'
        f'<div style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 10px">'
        f'{MARK}<span style="font-size: 16px; font-weight: 700">Nonlinear</span></div>'
        f'<ol style="{UL}; display: flex; flex-direction: column; gap: 2px">'
        f'{"".join(step(i, t) for i, t in enumerate(START_STEPS))}</ol>'
        f'<p style="margin: auto 10px 4px; {SMALL}; {MUT}">You can change all of this later.</p>'
        f'</nav>'
    )
    sign = help_sign(p, pressed=False, href="GuidePartA.dc.html", extra="position: absolute; top: 18px; right: 18px; z-index: 2")
    mid = (
        f'<div style="flex: 1; display: flex; justify-content: center; padding: 118px 40px 0">'
        f'<div style="width: 520px; max-width: 100%">'
        f'<h1 style="margin: 0; font-size: 28px; line-height: 1.2; font-weight: 700">Welcome to Nonlinear</h1>'
        f'<p style="margin: 11px 0 26px; font-size: 16px; line-height: 1.55; text-wrap: pretty">'
        f'It keeps track of what you and your agents are working on, so that no two of them do the same work. '
        f'It costs nothing, and everything stays on this Mac unless you say otherwise.</p>'
        f'{start_box("you", "What should your agents call you?", "Fred", wide="300px", typing=True)}'
        f'<div style="margin-top: 28px; display: flex; align-items: center; gap: 8px">'
        f'<button style="{PRIM}; height: 38px; padding: 0 18px; font-size: 15px">Continue</button>'
        f'</div></div></div>'
    )
    card_main = main(sign + mid).replace("flex: 999 1 560px", "position: relative; flex: 1", 1)
    return page("First start, with the quiet ? at its card", p, left + card_main)

# ------------------------------------------------ 2. GuideDialog (+ Dark, + Small)
NEW_ISSUE_DO = [
 ("Write an issue so that an agent can take it", ""),
 ("Add lines to “Done means”", ""),
 ("Go back to a saved draft", "Drafts.dc.html"),
]
NEW_ISSUE_KEYS = [
 ("Create issue", ["⌘", "Enter"], ""),
 ("Close and keep draft", ["Esc"], ""),
]
NEW_ISSUE_GOOD = [
 "Similar open issues show up as you type a title, so the same work isn’t filed twice.",
 "Turn on <strong>Create another</strong> to file several issues in a row without closing this box.",
 "While Nonlinear doesn’t answer, your draft stays in this window until it is back.",
]
NEW_ISSUE_RELATED = [
 ("Drafts", "Drafts.dc.html"),
 ("Claims: one agent at a time", "GuideBook.dc.html"),
]

def dialog_panel_body(p, small=False):
    pad = "8px 13px 10px" if small else "10px 13px 12px"
    head = (
        f'<span style="display: block; {SMALL}; {MUT}">On this screen</span>'
        f'<h2 style="margin: 2px 0 4px; font-size: 17.5px; line-height: 1.24; font-weight: 700">New issue</h2>'
        f'<p style="margin: 0; font-size: 13.5px; line-height: 1.42; text-wrap: pretty">'
        f'Write down one piece of work for yourself or an agent. Everything you type is saved as a draft '
        f'until you press <strong>Create issue</strong>, even if you close this box.</p>'
    )
    do_sec = sec_label("What you can do here", 9 if small else 11).replace("margin: 9px 0 6px", "margin: 9px 0 4px") + action_list(p, NEW_ISSUE_DO, tight=True)
    keys_sec = sec_label("Keys here", 9 if small else 11).replace("margin: 9px 0 6px", "margin: 9px 0 4px") + key_rows(p, NEW_ISSUE_KEYS, tight=True)
    good = good_box(NEW_ISSUE_GOOD[:2] if small else NEW_ISSUE_GOOD, tight=True)
    rel = "" if small else sec_label("Related", 11) + related_list(p, NEW_ISSUE_RELATED)
    return f'<div style="padding: {pad}">{head}{do_sec}{keys_sec}{good}{rel}</div>'

def GuideDialog(small=False, mode="Light"):
    """New issue as a dialog with '?' in its own head beside the close button, and the guide panel
    above the veil. When the window has room, the dialog moves left so 16 px of the shade stay
    between it and the guide; in a small window with no room, the guide lies over the dialog
    below its top buttons (top: calc(13vh + 56px))."""
    p = Page()
    bg = sidebar(p, "board", small) + main(
        board_head(p, guide_open=False, small=small) + viewbar(p, "board") + board_columns(p, small=small)
    )
    d = newdialog(p, small, False)
    # Focus is in the guide while it is open, so the dialog title has no blinking typing caret.
    d = swap(d, CARET, "")
    # Match dialog.css: 13vh from top (117 px at 900, 83 px at 640).
    if small:
        # Omit the duplicate-suggestion card in 960 x 640 so the whole dialog fits cleanly below 13vh (83 px).
        d = re.sub(r'<div role="status" style="margin: 0 20px 13px.*?</div>', "", d, count=1, flags=re.S)
        d = swap(d, "padding: 34px 24px 24px", "padding: 83px 24px 24px")
    else:
        # Move the 720 px dialog left so 16 px of shade stay between it and the 372 px guide at right: 8 px
        # (8 + 372 + 16 = 396 px from the right edge; dialog sits at x = 324..1044, guide at x = 1060..1432).
        d = swap(
            d,
            "padding: 116px 24px 24px; display: flex; justify-content: center",
            "padding: 117px 396px 24px 24px; display: flex; justify-content: flex-end",
        )
    # Place '?' directly left of close (gap 4 px), matching dialog.tsx (.dialog-close) and shell.css.
    close_mark = f'<button aria-label="Close, and keep the draft" style="width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close",16)}</button>'
    close_pair = (
        f'<span style="display: inline-flex; align-items: center; gap: 4px; margin-left: 6px">'
        f'{help_sign(p, pressed=True, href="NewIssue.dc.html")}'
        f'{close_mark.replace("width: 30px; height: 30px", "width: 32px; height: 32px")}'
        f'</span>'
    )
    d = swap(d, close_mark, close_pair)
    # Align footer right padding with body padding (20 px) so Create issue lines up with the box above it.
    d = d.replace("padding: 11px 14px 11px 11px", "padding: 11px 20px 11px 11px", 1)
    # At 1440 x 900 the guide aligns with the dialog's top edge (117 px) across the 16 px shade gap;
    # at 960 x 640 it lies over the dialog at 139 px (13vh + 56 px) so both ? and close stay uncovered.
    top_px = 139 if small else 117
    panel_h = part_a_panel(
        p,
        dialog_panel_body(p, small=small),
        floating=True,
        top_px=top_px,
        close_href="NewIssue.dc.html",
        scroll_thumb=(12, 240) if small else None,
    )
    return page("New issue dialog, with the guide panel above the veil", p, bg + d + panel_h, small, mode=mode)

# ------------------------------------------------ 3. GuideIssue (+ Dark, + Small)
ISSUE_DO = [
 ("Change an issue where it stands", "IssueWrite.dc.html"),
 ("Tick a line of “Done means”", "IssueTick.dc.html"),
 ("Give an issue to an agent, or end its claim", "IssueGive.dc.html"),
 ("Tie two issues together", "IssueTie.dc.html"),
]
ISSUE_KEYS = [
 ("Status", ["S"], ""),
 ("Priority", ["P"], ""),
 ("Label", ["L"], ""),
 ("Owner", ["A"], ""),
 ("Send comment", ["⌘", "Enter"], ""),
]
ISSUE_GOOD = [
 "Edits save when you leave a field. If an agent edits the same text while you write, Nonlinear keeps both and lets you pick.",
]
ISSUE_RELATED = [
 ("Claims: one agent at a time", "GuideBook.dc.html"),
 ("History of an issue", "History.dc.html"),
 ("Files and proof", "FilePicture.dc.html"),
]

def issue_panel_body(p, small=False):
    pad = "7px 13px 10px" if small else "13px 16px 14px"
    intro_t = (
        "Everything about one piece of work lives here: description, “Done means”, files, who has it, and activity."
        if small else
        "Everything about one piece of work lives here: its description, what “Done means”, files, who has it, "
        "and its full activity. Press any field on the page or in the right column to change it where it stands."
    )
    head = (
        f'<span style="display: block; {SMALL}; {MUT}">On this screen</span>'
        f'<h2 style="margin: {1 if small else 2}px 0 {2 if small else 4}px; font-size: {17.5 if small else 19}px; line-height: 1.22; font-weight: 700">An issue</h2>'
        f'<p style="margin: 0; font-size: {13.5 if small else 14}px; line-height: {1.38 if small else 1.45}; text-wrap: pretty">'
        f'{intro_t}</p>'
    )
    acts = action_list(p, ISSUE_DO, tight=small)
    if small:
        acts = acts.replace("padding: 5px 10px 5px 12px", "padding: 4px 10px 4px 12px")
    do_sec = sec_label("What you can do here", 6 if small else 12).replace("margin: 6px 0 6px", "margin: 6px 0 3px") + acts
    if small:
        cell = lambda lbl, ks: (
            f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 22px; {SMALL}">'
            f'<span>{lbl}</span>{kbd(*ks)}</div>'
        )
        keys_sec = (
            sec_label("Keys here", 6).replace("margin: 6px 0 6px", "margin: 6px 0 3px")
            + '<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 2px 14px">'
            + cell("Status", ["S"]) + cell("Priority", ["P"])
            + cell("Label", ["L"]) + cell("Owner", ["A"])
            + cell("Send", ["⌘", "Enter"])
            + '</div>'
        )
        good_items = ["Edits save when you leave a field. If an agent edits the same text, Nonlinear keeps both."]
        good = good_box(good_items, tight=True).replace("margin-top: 8px; padding: 8px 11px 8px 12px", "margin-top: 6px; padding: 6px 10px 6px 11px")
        rel_list = related_list(p, ISSUE_RELATED).replace("min-height: 25px", "min-height: 23px")
        rel = sec_label("Related", 6).replace("margin: 6px 0 6px", "margin: 6px 0 3px") + rel_list
    else:
        keys_sec = sec_label("Keys here", 12) + key_rows(p, ISSUE_KEYS)
        good = good_box(ISSUE_GOOD, tight=False)
        rel = sec_label("Related", 12) + related_list(p, ISSUE_RELATED)
    return f'<div style="padding: {pad}">{head}{do_sec}{keys_sec}{good}{rel}</div>'

def GuideIssue(small=False, mode="Light"):
    """NON-14 with its head spanning over the panel's column and its right side making room
    (@container issue <= 900 px). At 960 x 640, the panel lies over the page instead."""
    p = Page()
    edge = 14 if small else 18
    # Full-width issue head spanning across both the issue body and the guide column (shell.css).
    head_h = issue_crumb(p, 14)
    head_h = swap(head_h, "padding: 0 10px 0 18px", f"padding: 0 {edge}px 0 {edge}px")
    head_h = swap(
        head_h,
        '<span style="position: relative; margin-left: auto">',
        '<span style="position: relative; margin-left: auto; display: flex; align-items: center; gap: 10px">',
    )
    head_h = swap(
        head_h,
        "</span></header>",
        f'{help_sign(p, pressed=True, href="IssuePage.dc.html")}</span></header>',
    )
    # Build the issue body using its <= 900 px container layout (small=True in issue.py),
    # which leaves ~572 px for the article and 238 px for the right side at 1440 x 900.
    left_parts = [issue_top(p, True, 14, text=ISSUE_TEXT), means(p, True), subs(p), ties(p), issue_files(p), activity(p, happened(p))]
    right_parts = [merino(p, True), facts(p, True), f'<section>{pull(p, 33, "Draft", [])}</section>']
    issue_col = swap(
        issue_whole(p, "", left_parts, right_parts, True),
        '<div style="flex: 1; min-height: 0; display: flex">',
        '<div style="flex: 1; min-width: 0; min-height: 0; display: flex">',
    )
    panel_h = part_a_panel(
        p,
        issue_panel_body(p, small=small),
        overlay=small,
        close_href="IssuePage.dc.html",
    )
    if small:
        scrim = '<div aria-hidden="true" style="position: absolute; inset: 0; z-index: 3; background: rgba(10, 14, 20, .18)"></div>'
        below = f'<div style="flex: 1; min-height: 0; position: relative; display: flex">{issue_col}{scrim}{panel_h}</div>'
    else:
        below = f'<div style="flex: 1; min-height: 0; display: flex">{issue_col}{panel_h}</div>'
    title_t = "An issue, with the guide drawer in the smallest window" if small else "An issue, with its head and right side beside the guide panel"
    return page(title_t, p, sidebar(p, "board", small) + main(head_h + below), small, mode=mode)

# ------------------------------------------------ 4. GuideAll
# Chapters in exact order of web/src/guide/chapters.ts.
# "Pages and Docs" is omitted because nobody has written articles for it yet in Part A.
ALL_CHAPTERS = [
 ("Getting started", 2, False, []),
 ("Issues and the board", 10, True, [
  ("The board", "GuideBoard.dc.html", True),
  ("An issue", "GuideIssue.dc.html", False),
  ("Waiting on you", "WaitingAsk.dc.html", False),
  ("Inbox", "Inbox.dc.html", False),
  ("My issues", "MyIssues.dc.html", False),
  ("New issue", "GuideDialog.dc.html", False),
  ("History", "History.dc.html", False),
  ("Trash", "GuidePartA.dc.html", False),
  ("Bring something back from the trash", "GuidePartA.dc.html", False),
  ("Claims: one agent at a time", "GuideBook.dc.html", False),
 ]),
 ("Working with agents", 5, False, []),
 ("Preferences and backups", 4, False, []),
 ("Shortcuts and search", 3, False, []),
]

def GuideAll():
    """'All articles' in the panel: chapters in order, folded, with the chapter of this screen
    open and its article marked. Chapters nobody has written yet ('Pages and Docs') aren't listed."""
    p = Page()
    top_back = back_row(p, "The board", "GuideBoard.dc.html")
    def chapter_card(name, count, opened, items):
        turn = "; transform: rotate(90deg)" if opened else ""
        head_btn = (
            f'<button aria-expanded="{"true" if opened else "false"}" '
            f'style="display: flex; align-items: center; gap: 8px; width: 100%; min-height: 40px; '
            f'padding: 6px 12px; border: 0; background: none; text-align: left; font-size: 14px; '
            f'font-weight: {700 if opened else 600}">'
            f'<span style="flex: none; display: flex; {MUT}{turn}">{p.ic("chevron", 12)}</span>'
            f'<span style="flex: 1; min-width: 0">{name}</span>'
            f'<span style="{SMALL}; font-weight: 400; {MUT}; {NUM}">{count}</span></button>'
        )
        rows_h = ""
        if opened:
            lis = []
            for label, href, current in items:
                attr = f'href="{href}"' if href else 'role="link" tabindex="0"'
                cur_a = ' aria-current="page"' if current else ""
                row_look = (
                    "background: var(--soft); --ko: var(--soft); box-shadow: inset 3px 0 0 var(--acc); font-weight: 600"
                    if current else "font-weight: 400"
                )
                right_tag = f'<span style="flex: none; {SMALL}; font-weight: 600; color: var(--acc); white-space: nowrap">This screen</span>' if current else far(p)
                lis.append(
                    f'<li style="border-top: 1px solid var(--line); {row_look}">'
                    f'<a {attr}{cur_a} style="display: flex; align-items: center; gap: 8px; min-height: 31px; '
                    f'padding: 4px 11px 4px 30px; font-size: 14px; line-height: 1.32">'
                    f'<span style="flex: 1; min-width: 0">{label}</span>{right_tag}</a></li>'
                )
            rows_h = f'<ul style="{UL}">{"".join(lis)}</ul>'
        return (
            f'<section aria-label="{name}" style="border: 1px solid var(--line); border-radius: 9px; '
            f'background: var(--card); --ko: var(--card); overflow: hidden">{head_btn}{rows_h}</section>'
        )
    chapters_html = "".join(chapter_card(*c) for c in ALL_CHAPTERS)
    body = (
        top_back
        + f'<div style="padding: 13px 16px 14px">'
        f'<h2 style="margin: 0 0 9px; font-size: 19px; line-height: 1.22; font-weight: 700">All articles</h2>'
        f'<div style="display: flex; flex-direction: column; gap: 6px">{chapters_html}</div>'
        f'</div>'
    )
    panel_h = part_a_panel(p, body, all_open=True, close_href="GuideBoardClosed.dc.html")
    return page("Guide: all articles, by chapter", p, board_with_panel(p, panel_h))

# ------------------------------------------------ 5. GuidePartA
# Exact words from web/guide/articles/trash.md and keys from web/src/keys.ts + Task 5.
TRASH_DO = [
 ("Bring something back from the trash", "GuideArticle.dc.html"),
]
TRASH_KEYS = [
 ("Do something, or find an issue", ["⌘", "K"], "GuidePalette.dc.html"),
 ("Undo the last change", ["⌘", "Z"], ""),
 ("Open the guide for this screen", ["⌘", "?"], ""),
 ("All shortcuts", ["?"], "GuideKeys.dc.html"),
]
TRASH_GOOD = [
 "<strong>Empty the trash</strong> opens a list. Nothing is ticked at first.",
 "Tick only what you want to remove for good. Check what goes with it before you type <strong>remove</strong> and confirm.",
 "<strong>You can’t undo this.</strong> A backup is a saved copy of your work. An earlier backup may still have what you removed.",
]
TRASH_RELATED = [
 ("Claims: one agent at a time", "GuideBook.dc.html"),
]

def GuidePartA():
    """The panel as it is in Part A beside Trash, without 'Show me' and without 'Ask':
    search, the article from web/guide/articles/trash.md, What you can do here, Keys here,
    Good to know, and Related."""
    p = Page()
    # Trash screen head spanning across the panel column (matching trash.css + shell.css).
    head_h = (
        f'<header style="flex: none; display: flex; align-items: center; gap: 14px; min-height: 56px; '
        f'box-sizing: border-box; padding: 11px 18px; border-bottom: 1px solid var(--line)">'
        f'<h1 style="margin: 0; font-size: 17px; font-weight: 700">Trash</h1>'
        f'<p style="margin: 0; {MUT}">Nothing here is gone. It stays until you empty it.</p>'
        f'<div style="margin-left: auto; display: flex; align-items: center; gap: 10px">'
        f'<button style="{SEC}">{p.ic("trash", 16)}Empty the trash</button>'
        f'{help_sign(p, pressed=True, href="Trash.dc.html")}'
        f'</div></header>'
    )
    # Keep all dates cleanly before Friday, December 18, 2026.
    date_fix = {"December 19": "December 12", "December 17": "December 10"}
    rows = "".join(
        f'<li style="display: flex; align-items: center; gap: 13px; min-height: 58px; box-sizing: border-box; '
        f'padding: 8px 18px; border-bottom: 1px solid var(--line)">{ic}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="font-weight: 600">{t}</span><br>'
        f'<span style="{SMALL}; {MUT}">{holds}</span></span>'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">You, '
        f'{when[0].lower() + when[1:] if when[:2] in ("To", "Ye") else date_fix.get(when, when)}</span>'
        f'<button style="{SEC}; height: 30px">{p.ic("undo", 15)}Put back</button></li>'
        for ic, t, holds, when in thrown(p)
    )
    trash_list = f'<ul aria-label="What is in the trash" style="flex: 1; min-width: 0; list-style: none; margin: 0; padding: 0; overflow: hidden">{rows}</ul>'
    bring_link = '<a href="GuideArticle.dc.html" style="color: var(--acc); font-weight: 500; text-decoration: underline; text-underline-offset: 3px">bring something back</a>'
    panel_body = (
        f'<div style="padding: 13px 16px 14px">'
        f'<span style="display: block; {SMALL}; {MUT}">On this screen</span>'
        f'<h2 style="margin: 2px 0 4px; font-size: 19px; line-height: 1.22; font-weight: 700">Trash</h2>'
        f'<p style="margin: 0; font-size: 14px; line-height: 1.45; text-wrap: pretty">'
        f'The trash holds things you’ve taken out of your work. The newest ones come first. '
        f'You can {bring_link} while it’s here.</p>'
        f'{sec_label("What you can do here", 12)}{action_list(p, TRASH_DO)}'
        f'{sec_label("Keys here", 12)}{key_rows(p, TRASH_KEYS)}'
        f'{good_box(TRASH_GOOD)}'
        f'{sec_label("Related", 12)}{related_list(p, TRASH_RELATED)}'
        f'</div>'
    )
    panel_h = part_a_panel(p, panel_body, close_href="Trash.dc.html")
    body = f'<div style="flex: 1; min-height: 0; display: flex">{trash_list}{panel_h}</div>'
    return page("Guide panel in Part A, beside Trash", p, sidebar(p, "trash") + main(head_h + body))

# ------------------------------------------------ 6. GuideAway
AWAY_WORKS = [
 "Read issues, comments, and files that are already on screen.",
 "Start a new issue or keep writing one. Your draft stays in this window until Nonlinear answers.",
 "Read and search this guide. Nothing here asks the server.",
]
AWAY_GOOD = [
 "Nonlinear tries again by itself every few seconds. Press <strong>Try now</strong> in the bar to check at once.",
 "If it stays away, check that the disk holding your data folder is still connected.",
]
AWAY_RELATED = [
 ("Drafts", "Drafts.dc.html"),
 ("Backups and going back", "Backups.dc.html"),
]

def GuideAway():
    """The panel while the bar says Nonlinear doesn't answer: changing buttons on the board
    turn gray, while '?' and the guide keep working because the guide is part of this window."""
    p = Page()
    side = sidebar(p, "board")
    # Grey out New issue in the sidebar because nothing can be created right now.
    side = side.replace(
        '<button aria-label="New issue" style="',
        '<button aria-label="New issue" aria-disabled="true" style="opacity: .42; ',
        1,
    )
    # Grey out New issue in the board head while keeping the pressed '?' full contrast (AllOff).
    head = grey(board_head(p, guide_open=True), "New issue")
    vbar = viewbar(p, "board").replace("padding: 10px 18px", "padding: 10px 16px")
    left_board = (
        f'<div style="flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column">'
        f'{vbar}{board_columns(p, narrow=True)}</div>'
    )
    works_ul = (
        f'<ul style="margin: 0; padding: 0 0 0 18px; display: flex; flex-direction: column; gap: 6px">'
        + "".join(f'<li style="font-size: 14px; line-height: 1.44; text-wrap: pretty">{t}</li>' for t in AWAY_WORKS)
        + '</ul>'
    )
    panel_body = (
        back_row(p, "The board", "GuideBoard.dc.html")
        + f'<div style="padding: 13px 16px 14px">'
        f'<h2 style="margin: 0 0 5px; font-size: 19px; line-height: 1.24; font-weight: 700">When Nonlinear doesn’t answer</h2>'
        f'<p style="margin: 0; font-size: 14px; line-height: 1.45; text-wrap: pretty">'
        f'Everything you were looking at stays on the screen, and nothing is lost. '
        f'Buttons that would change your work turn gray until Nonlinear is back.</p>'
        f'{sec_label("What still works", 12)}{works_ul}'
        f'{good_box(AWAY_GOOD)}'
        f'{sec_label("Related", 12)}{related_list(p, AWAY_RELATED)}'
        f'</div>'
    )
    quiet_foot = (
        f'<div role="note" style="flex: none; padding: 9px 16px; border-top: 1px solid var(--line); '
        f'background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.4; {MUT}">'
        f'The guide is part of this window, so it still works.</div>'
    )
    panel_h = part_a_panel(p, panel_body, footer_html=quiet_foot, close_href="NoAnswer.dc.html")
    area = f'<div style="flex: 1; min-height: 0; display: flex">{left_board}{panel_h}</div>'
    inner = side + main(head + area)
    whole_win = (
        f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column">'
        f'{gonebar(p)}<div style="flex: 1; min-height: 0; display: flex; overflow: hidden">{inner}</div></div>'
    )
    return page("Guide working while Nonlinear doesn’t answer", p, whole_win)

# ------------------------------------------------ 7. GuideHelpMenu (+ Dark)
def GuideHelpMenu(mode="Light"):
    """The Mac's own menu bar with Help open over Nonlinear's window:
    the Mac's search field on top, and below it 'Open the guide' with its key."""
    p = Page()
    # Help menu dropdown matching rest.py MenuBar and crates/app/src/menu.rs + Task 5.
    mac_search = (
        f'<span role="searchbox" aria-label="Search" '
        f'style="display: flex; align-items: center; gap: 7px; height: 28px; box-sizing: border-box; '
        f'padding: 0 9px; border: 1px solid var(--line); border-radius: 6px; '
        f'background: var(--well); --ko: var(--well); font-size: 13px">'
        f'{p.ic("search", 14, MUT)}<span style="{MUT}">Search</span></span>'
    )
    rule = '<span style="display: block; margin: 6px 4px; border-top: 1px solid var(--line)"></span>'
    open_entry = (
        f'<a href="GuideBoard.dc.html" role="menuitem" '
        f'style="display: flex; align-items: center; justify-content: space-between; gap: 14px; '
        f'height: 28px; padding: 0 10px; border-radius: 6px; '
        f'background: var(--acc); color: var(--onacc); --ko: var(--acc); font-size: 14px; font-weight: 500; white-space: nowrap">'
        f'<span>Open the guide</span><span style="{SMALL}; letter-spacing: .04em">⌘?</span></a>'
    )
    help_menu = (
        f'<span role="menu" aria-label="Help" '
        f'style="display: block; position: absolute; z-index: 8; top: 29px; left: 0; width: 268px; box-sizing: border-box; '
        f'padding: 6px; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); color: var(--ink); '
        f'box-shadow: 0 12px 34px rgba(10, 14, 20, .24); font-weight: 400">'
        f'{mac_search}{rule}{open_entry}</span>'
    )
    help_item = (
        f'<span style="position: relative; align-self: stretch; display: flex; align-items: center; '
        f'padding: 0 9px; margin: 0 -9px; background: var(--acc); color: var(--onacc); --ko: var(--acc); font-weight: 600">'
        f'Help{help_menu}</span>'
    )
    tray_mark = MARK.replace('width="24" height="24"', 'width="18" height="18"').replace("--acc", "--ink")
    menubar = (
        f'<div style="position: absolute; inset: 0 0 auto; z-index: 6; height: 28px; box-sizing: border-box; '
        f'padding: 0 14px; display: flex; align-items: center; gap: 18px; '
        f'background: var(--panel); --ko: var(--panel); border-bottom: 1px solid var(--line); {SMALL}">'
        f'<strong>Nonlinear</strong>'
        f'<span style="{MUT}">File</span>'
        f'<span style="{MUT}">Edit</span>'
        f'<span style="{MUT}">View</span>'
        f'<span style="{MUT}">Window</span>'
        f'{help_item}'
        f'<span style="margin-left: auto; display: flex; align-items: center; gap: 5px; font-weight: 600">{tray_mark}4</span>'
        f'<span style="{NUM}">Fri Dec 18 &nbsp; 2:47 PM</span>'
        f'</div>'
    )
    # Nonlinear's window in front on the Mac desktop, with its quiet '?' closed at the top right.
    dots = "".join('<span style="width: 11px; height: 11px; border-radius: 6px; background: var(--line)"></span>' for _ in range(3))
    traffic = f'<div aria-hidden="true" style="display: flex; gap: 7px; padding: 2px 10px 4px">{dots}</div>'
    side = (
        sidebar(p, "board", small=True)
        .replace("flex: 1 1 224px;", "flex: 0 0 216px; width: 216px;", 1)
        .replace("padding: 14px 10px; display: flex; flex-direction: column; gap: 7px",
                 "padding: 10px 10px; display: flex; flex-direction: column; gap: 5px", 1)
        .replace("height: 26px;", "height: 24px;")
    )
    side = swap(side, '<div style="display: flex; align-items: center; gap: 4px; padding: 0 4px 0 10px">',
                traffic + '<div style="display: flex; align-items: center; gap: 4px; padding: 0 4px 0 10px">')
    vbar = viewbar(p, "board").replace("padding: 10px 18px", "padding: 8px 14px")
    win_inner = side + main(board_head(p, guide_open=False, small=True) + vbar + board_columns(p, small=True))
    app_win = (
        f'<div aria-label="Nonlinear window" style="position: absolute; inset: 38px 18px 14px; z-index: 1; '
        f'display: flex; border: 1px solid var(--line); border-radius: 12px; background: var(--side); --ko: var(--side); '
        f'box-shadow: 0 18px 50px rgba(10, 14, 20, .20); overflow: hidden">{win_inner}</div>'
    )
    return wrap("The Mac’s Help menu, with Open the guide", app_win + menubar, p, 960, 640, WINDOW + "; background: var(--sel)", mode=mode)

# ------------------------------------------------ Export rows for build.py (set guide2)
GD2 = [
 [("GuideFirstStart", "First start, with the quiet ? at its card", GuideFirstStart, False),
  ("GuideDialog", "New issue dialog, with ? and the guide panel above the veil", GuideDialog, False),
  ("GuideIssue", "An issue, with its head and right side beside the guide panel", GuideIssue, False),
  ("GuideAll", "Guide: all articles, by chapter", GuideAll, False),
  ("GuidePartA", "Guide panel in Part A, beside Trash", GuidePartA, False),
  ("GuideAway", "Guide working while Nonlinear doesn’t answer", GuideAway, False),
  ("GuideHelpMenu", "The Mac’s Help menu, with Open the guide", GuideHelpMenu, True)],
 [("GuideDialogSmall", "New issue dialog with guide panel, smallest window", lambda: GuideDialog(True), True),
  ("GuideIssueSmall", "An issue with guide drawer, smallest window", lambda: GuideIssue(True), True),
  ("GuideDialogDark", "New issue dialog, with the guide panel, dark", lambda: GuideDialog(mode="Dark"), False),
  ("GuideIssueDark", "An issue beside the guide panel, dark", lambda: GuideIssue(mode="Dark"), False),
  ("GuideHelpMenuDark", "The Mac’s Help menu, dark", lambda: GuideHelpMenu(mode="Dark"), True)],
]
GD2 = [[(name, title_, told(newest(draw)), small) for name, title_, draw, small in row] for row in GD2]
