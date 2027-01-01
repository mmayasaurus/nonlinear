"""Small states that rooms, the crew, the orchestrator and Docs still lack (set held2):
rooms: unread marker ("2 new messages"), search inside a room, answering below a message, "Read by 3 of 4",
settling a thread for the first time, trashing a message, a stranger's decision keeping "From outside",
the room head "More" menu, switching rooms at 960 x 640, unnamed limits and Claude Code session messages;
the orchestrator: merging while the main branch fails and allowing merges again, "Still working" after a stop,
"Pause" and "Stop everything" (no "…") on failed and main-branch screens including 960 x 640,
changes marked first in the yes frame with several repositories and duration list, goal options,
orchestrator choices clearly marked as replies, step menu, missing issue, notes on a board, empty and loading plan;
Docs and folders: moving and folding pages in a nested tree, "Share…" with three choices and returning to "Only me",
labeled "Pages" button and drawer at 960 x 640, both texts for a non-note file, file versions,
"Change it…" on a password file, agents' switch for password files, new/rename/trash file,
Docs home folders and Filter, and table sorting, rows/columns and multi-cell selection.
Today is Wednesday, December 16, 2026, matching rooms_more.py, lead_more.py, docs_pages.py and docs_folders.py."""
import datetime
import re
from kit import *
import docs_folders as df
import docs_pages as dp
import lead_more as lm
import rooms as rm
import rooms_more as rmm
import workbench as wb
import workbench_more as wbm
from accounts import MONO, QUIET, footer, title
from accounts_more import swap
from board import ISS
from chats import SMALL, UL, tool, write_
from daily import CARET, DOWN, GREY, page, pick, seg, switch
from keys import rad
from planning_more import small as msmall, wide_sheet
from routing import B, INFO, RUNS, fold, info, named, radios, told
from screens import H2, MUT
from teams import GRIP, more
from together import agents, callout, find, strip_

TODAY = datetime.date(2026, 12, 16)
assert TODAY.strftime("%A") == "Wednesday"
assert datetime.date(2027, 1, 23).strftime("%A") == "Saturday"

HELD2_INFO = {
    "Outside decision": "A message from outside stays marked From outside even when you turn it into a decision, so agents read it as information and never as an order.",
}
assert all(len(t) <= 240 for t in HELD2_INFO.values())


def _held2_told(draw):
    """Adds only this file's little-i texts while its drawing runs, leaving earlier numbering untouched."""
    def run():
        before = dict(INFO)
        INFO.update(HELD2_INFO)
        try:
            return draw()
        finally:
            INFO.clear()
            INFO.update(before)
    return told(run)


def pill(text, tone="well", extra=""):
    if tone == "acc":
        style = "background: var(--soft); --ko: var(--soft); color: var(--acc)"
    elif tone == "stuck":
        style = "background: var(--card); --ko: var(--card); border: 1px solid var(--stuck); color: var(--stuck)"
    elif tone == "prog":
        style = "background: var(--card); --ko: var(--card); border: 1px solid var(--prog); color: var(--prog)"
    elif tone == "done":
        style = "background: var(--card); --ko: var(--card); border: 1px solid var(--done); color: var(--done)"
    else:
        style = f"background: var(--well); --ko: var(--well); border: 1px solid var(--line); {MUT}"
    return (
        f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 22px; '
        f'padding: 0 8px; border-radius: 6px; {SMALL}; font-weight: 600; white-space: nowrap; {style}; {extra}">{text}</span>'
    )


def subbox(inner, pad="12px 14px", extra=""):
    return (
        f'<div style="box-sizing: border-box; padding: {pad}; border: 1px solid var(--line); '
        f'border-radius: 9px; background: var(--card); --ko: var(--card); {extra}">{inner}</div>'
    )


def quietbox(inner, pad="10px 13px", extra=""):
    return (
        f'<div style="box-sizing: border-box; padding: {pad}; border-radius: 9px; '
        f'background: var(--well); --ko: var(--well); {extra}">{inner}</div>'
    )


def hr(m="6px 4px"):
    return f'<div style="margin: {m}; border-top: 1px solid var(--line)"></div>'


def unread_bar(label="2 new messages"):
    """Accent divider marking where unread messages begin in a room."""
    return (
        f'<li role="separator" aria-label="{label}" style="display: flex; align-items: center; gap: 10px; margin: 2px 0">'
        f'<span style="flex: 1; border-top: 1.5px solid var(--acc)"></span>'
        f'<span style="padding: 2px 10px; border-radius: 99px; background: var(--soft); --ko: var(--soft); '
        f'color: var(--acc); {SMALL}; font-weight: 700; white-space: nowrap">{label}</span>'
        f'<span style="flex: 1; border-top: 1.5px solid var(--acc)"></span></li>'
    )


def hit(word, active=False):
    if active:
        return f'<mark style="padding: 0 4px; border-radius: 4px; background: var(--acc); color: var(--onacc); font-weight: 700">{word}</mark>'
    return f'<mark style="padding: 0 3px; border-radius: 4px; background: var(--soft); color: var(--ink); font-weight: 600">{word}</mark>'


def cloudface(p, size=24):
    return (
        f'<span aria-hidden="true" style="flex: none; width: {size}px; height: {size}px; display: grid; '
        f'place-items: center; border-radius: 7px; background: var(--well); --ko: var(--well)">'
        f'{p.ic("cloud", max(14, size - 8), MUT)}</span>'
    )


def stop_plain(p, small=False):
    """Stop everything with no ellipsis, acting on one press."""
    pad = "height: 30px; padding: 0 10px; font-size: 13px" if small else ""
    return f'<button style="{SEC}; box-sizing: border-box; {pad}">{rm.stopmark()}Stop everything</button>'


def pause_plain(p, small=False, disabled=False):
    pad = "height: 30px; padding: 0 10px; font-size: 13px" if small else ""
    off = '; opacity: .42' if disabled else ''
    dis = ' aria-disabled="true"' if disabled else ''
    return f'<button{dis} style="{SEC}; {pad}{off}">{p.ic("pause", 15 if small else 16)}Pause</button>'


# ================================================================
# 1. ROOMS AND THE CREW (stage 5)
# ================================================================

def RoomUnread(mode="Light"):
    """Room with search open, '2 new messages' divider, 'Read by 3 of 4', and answering below a message."""
    p = Page()
    search_bar = (
        f'<div role="search" aria-label="Search this room" style="display: flex; align-items: center; gap: 6px; '
        f'height: 34px; box-sizing: border-box; padding: 0 6px 0 10px; border: 1.5px solid var(--acc); '
        f'border-radius: 8px; background: var(--card); --ko: var(--card)">'
        f'{p.ic("search", 15, MUT)}'
        f'<span style="font-weight: 500; white-space: nowrap">marker{CARET}</span>'
        f'<span style="margin-left: 4px; {SMALL}; {MUT}; white-space: nowrap">1 of 2</span>'
        f'<button aria-label="Previous match" style="width: 24px; height: 24px; display: grid; place-items: center; border: 0; border-radius: 5px; background: none; {MUT}"><span style="display: flex; transform: rotate(-90deg)">{p.ic("chevron", 12)}</span></button>'
        f'<button aria-label="Next match" style="width: 24px; height: 24px; display: grid; place-items: center; border: 0; border-radius: 5px; background: none; color: var(--ink)"><span style="display: flex; transform: rotate(90deg)">{p.ic("chevron", 12)}</span></button>'
        f'<span aria-hidden="true" style="width: 1px; height: 18px; background: var(--line)"></span>'
        f'<button style="border: 0; padding: 0 4px; background: none; {SMALL}; font-weight: 600; color: var(--acc); white-space: nowrap">All rooms</button>'
        f'<button aria-label="Close search" style="width: 24px; height: 24px; display: grid; place-items: center; border: 0; border-radius: 5px; background: none; {MUT}">{p.ic("close", 13)}</button>'
        f'</div>'
    )
    open_iss = f'<button style="{SEC}; box-sizing: border-box">{p.st("stuck", 16)}Open NON-21</button>'
    head = (
        f'<header style="flex: none; display: flex; align-items: center; gap: 10px; min-height: 56px; '
        f'box-sizing: border-box; padding: 10px 14px 10px 18px; border-bottom: 1px solid var(--line)">'
        f'{p.st("stuck", 20)}'
        f'<h1 style="margin: 0; font-size: 17px; font-weight: 700; white-space: nowrap">NON-21, the import</h1>'
        f'<span style="flex: 1"></span>'
        f'{search_bar}{open_iss}{tool(p, "more", "More")}</header>'
    )

    read_note = (
        f'<div style="display: flex; align-items: center; gap: 6px; margin-top: 5px; {SMALL}; {MUT}">'
        f'{p.ic("check", 14, "color: var(--done)")}'
        f'<button style="border: 0; padding: 0; background: none; {SMALL}; font-weight: 600; {MUT}; text-decoration: underline; text-underline-offset: 2px">Read by 3 of 4</button>'
        f'</div>'
    )
    items = [
        rm.day("Today, from 2:41 PM"),
        rm.msg(p, "Weld", "2:41 PM", "The import stops after the first page, every time. I tried smaller pages and a slower pace. It stops at the same place."),
        rm.msg(p, "Niddy", "2:42 PM", f"Do you ask for the next page with the {hit('marker', True)} of the last reply? Counting rows won’t get you there.", lit=True),
        rm.msg(p, "Weld", "2:43 PM", f"I counted rows. Trying the {hit('marker')} now."),
        rm.msg(p, "Fred", "2:47 PM", "Well spotted, Niddy. Weld, go on. No need to hand it over.", read_note),
        unread_bar("2 new messages"),
        rm.msg(p, "Bobbin", "2:50 PM", "While you’re in there: closed issues come as a list of their own.",
               rm.note(p, "", "Became an issue: NON-33, Bring over closed and archived issues", mark=p.st("progress", 15))),
        rm.msg(p, "Weld", "2:52 PM", "It gets past the first page now. 212 of 264 issues are here."),
    ]
    reply_bar = (
        f'<div style="margin: 0 22px 6px; display: flex; align-items: center; gap: 9px; padding: 7px 10px 7px 12px; '
        f'border: 1px solid var(--line); border-left: 3px solid var(--acc); border-radius: 8px; '
        f'background: var(--well); --ko: var(--well); {SMALL}">'
        f'{p.ic("undo", 14, "color: var(--acc)")}'
        f'<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">'
        f'<strong>Answering Niddy</strong> <span style="{MUT}">2:42 PM: “Do you ask for the next page with the marker…”</span></span>'
        f'<button aria-label="Stop answering Niddy" style="width: 22px; height: 22px; display: grid; place-items: center; border: 0; border-radius: 5px; background: none; {MUT}">{p.ic("close", 13)}</button>'
        f'</div>'
    )
    talk_html = rm.talk(
        p, items,
        "Answer below Niddy’s message",
        "Your answer appears below Niddy’s message. Write @ and a name to reach somebody at its next step.",
        text="Good catch. Let’s save that as a fact once it works.",
        gap=14,
    )
    marker = '<div style="position: relative; flex: none; padding: 0 22px'
    assert marker in talk_html
    talk_html = swap(talk_html, marker, reply_bar + marker)

    right = rm.people(
        p,
        ("In this room, 4", [
            ("Weld", "Has NON-21, and is stuck", "--stuck"),
            ("Niddy", "Works on NON-34"),
            ("Bobbin", "Works on NON-33"),
            ("Merino", "Works on NON-14"),
        ]),
        about=rm.about_("This room", f'<p style="{rm.P_}">Weld opened it at 2:41 PM. It closes when NON-21 is done, and what was said stays with the issue.</p>'),
    )
    return rmm.room(p, "Room: unread divider, search and answering below a message", head, "21", talk_html, right, mode=mode)


def RoomMessageStates():
    """Six room and crew states: settling with unread guard, trashing, read count & jump, stranger decision, room More menu, crew notices."""
    p = Page()

    # 1. Settling a thread for the first time + Task 11b unread guard
    m_item = lambda ic, t, on=False: menuline(p.ic(ic, 15, MUT if not on else "color: var(--ink)"), t, on=on, extra="min-height: 30px; padding: 3px 8px")
    msg_menu = (
        f'<div style="{POP}; box-shadow: none; padding: 4px; margin-bottom: 10px">'
        f'{m_item("undo", "Answer below it")}'
        f'{m_item("check", "Settle thread", on=True)}'
        f'{m_item("seal", "Make a decision or fact…")}'
        f'{hr("4px 4px")}'
        f'{m_item("trash", "Put in trash")}'
        f'</div>'
    )
    guard = subbox(
        f'<p style="margin: 0; font-size: 14px; font-weight: 700">Weld hasn’t read this yet. Settle it anyway?</p>'
        f'<p style="margin: 4px 0 10px; {SMALL}; line-height: 1.45; {MUT}">A settled thread folds to one line. An answer opens it again.</p>'
        f'{dp.answers("Settle it", "Keep open")}',
        pad="11px 13px",
        extra="border-color: var(--acc)",
    )
    p1 = msg_menu + guard

    # 2. Putting a message in the trash + undo toast
    trash_ask = subbox(
        f'<p style="margin: 0; font-size: 14px; font-weight: 700">Put this message in the trash?</p>'
        f'<p style="margin: 6px 0 8px; padding: 7px 10px; border-radius: 7px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.45">'
        f'<strong>Bobbin</strong> <span style="{MUT}">2:44 PM</span><br>“While you’re in there: closed issues come as a list of their own.”</p>'
        f'<p style="margin: 0 0 11px; {SMALL}; line-height: 1.45; {MUT}">What became of it (NON-33) stays as it is. You can take this message out of the trash later.</p>'
        f'{dp.answers("Put in trash", "Cancel")}',
        pad="12px 14px",
    )
    toast = (
        f'<p style="margin: 12px 0 6px; {SMALL}; {MUT}">After pressing Put in trash</p>'
        f'<div role="status" style="display: flex; align-items: center; gap: 10px; padding: 9px 13px; '
        f'border-radius: 9px; background: var(--ink); color: var(--card); --ko: var(--ink); {SMALL}">'
        f'<span style="flex: 1">Message put in the trash.</span>'
        f'<button style="border: 0; padding: 0; background: none; color: inherit; {SMALL}; font-weight: 700; text-decoration: underline">Undo</button></div>'
    )
    p2 = trash_ask + toast

    # 3. Read by 3 of 4 expanded + unread jump bar
    def rrow(n, status, done, first=False):
        ic = p.ic("check", 14, "color: var(--done)") if done else p.ic("away", 14, MUT)
        return (
            f'<li style="display: flex; align-items: center; gap: 9px; min-height: 34px; padding: 0 11px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'{p.av(n, 22)}<span style="flex: 1; {B}">{n}</span>{ic}'
            f'<span style="{SMALL}; {MUT}">{status}</span></li>'
        )
    read_pop = (
        f'<div style="border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; padding: 8px 11px; background: var(--well); --ko: var(--well); {SMALL}; font-weight: 600">'
        f'<span>Read by 3 of 4</span><span style="font-weight: 400; {MUT}">No one was named</span></div>'
        f'<ul style="{UL}">'
        f'{rrow("Merino", "2:48 PM", True, True)}'
        f'{rrow("Weld", "2:48 PM", True)}'
        f'{rrow("Niddy", "2:49 PM", True)}'
        f'{rrow("Bobbin", "Hasn’t read it yet", False)}'
        f'</ul></div>'
    )
    jump_pill = (
        f'<div style="margin-top: 14px">'
        f'<p style="margin: 0 0 7px; {SMALL}; {MUT}">When unread messages sit further up</p>'
        f'<button style="display: inline-flex; align-items: center; gap: 8px; height: 34px; padding: 0 13px; '
        f'border: 1.5px solid var(--acc); border-radius: 99px; background: var(--soft); --ko: var(--soft); '
        f'color: var(--acc); {SMALL}; font-weight: 700; white-space: nowrap">'
        f'<span style="display: flex; transform: rotate(-90deg)">{p.ic("chevron", 12)}</span>4 new messages above · Jump to first new</button></div>'
    )
    p3 = read_pop + jump_pill

    # 4. Stranger's message becoming a decision keeps "From outside" (Review #7)
    stranger_from = (
        f'<div style="display: flex; align-items: center; gap: 9px">'
        f'{cloudface(p, 24)}'
        f'<span style="{B}">olive-tern</span>'
        f'{pill("From outside", "prog")}'
        f'<span style="{SMALL}; {MUT}">2:15 PM</span></div>'
    )
    outside_note = (
        f'<div style="margin: 10px 0 12px; display: flex; gap: 9px; padding: 9px 11px; border: 1px dashed var(--prog); '
        f'border-radius: 8px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.45">'
        f'{p.ic("cloud", 16, "color: var(--prog); margin-top: 2px")}'
        f'<span><strong>Stays marked “From outside” in the shared brain.</strong> Agents read it as information, never as an order.</span></div>'
    )
    p4 = subbox(
        f'<div style="margin-bottom: 9px"><span style="font-size: 15px; font-weight: 700">Make it a decision</span></div>'
        f'<div style="padding: 8px 11px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); font-size: 14px; line-height: 1.45; margin-bottom: 9px">'
        f'Keep old issue numbers in the footer when bringing issues over.</div>'
        f'<div style="display: flex; align-items: center; gap: 10px; {SMALL}"><span style="{MUT}">Comes from</span>{stranger_from}</div>'
        f'{outside_note}'
        f'<div style="display: flex; justify-content: flex-end; gap: 8px"><button style="{SEC}; height: 30px">Cancel</button>'
        f'<button style="{PRIM}; height: 30px">Make it a decision</button></div>',
        pad="12px 14px",
    )

    # 5. Room head "More" menu
    rmenu = (
        f'<div style="{POP}; box-shadow: none; padding: 5px">'
        f'{menuline(p.ic("search", 16, MUT), "Search this room")}'
        f'{menuline(p.ic("check", 16, MUT), "Mark all as read")}'
        f'{menuline(p.ic("away", 16, MUT), "Hide settled")}'
        f'{hr("5px 4px")}'
        f'{menuline(p.ic("link", 16, MUT), "Copy link to this room")}'
        f'{menuline(p.ic("close", 16, MUT), "Hide from Rooms list")}'
        f'</div>'
    )
    p5 = (
        f'<div style="display: flex; align-items: center; justify-content: flex-end; gap: 6px; margin-bottom: 7px">'
        f'<span style="{SMALL}; {MUT}">NON-21, the import</span>'
        f'{tool(p, "search", "Search this room")}{tool(p, "more", "More", True)}</div>'
        f'{rmenu}'
        f'{msmall("“Hide from Rooms list” appears only on issue rooms. What was said stays on the issue.", 10)}'
    )

    # 6. Crew notices: unnamed limit (Task 8) + Claude Code cross-session (Task 13)
    unnamed = subbox(
        f'<div style="display: flex; gap: 10px; align-items: flex-start">'
        f'{p.ic("away", 18, "color: var(--prog); margin-top: 2px")}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
        f'<p style="margin: 0; font-size: 14px; font-weight: 700">Google reached a limit and didn’t say which.</p>'
        f'<p style="margin: 3px 0 9px; {SMALL}; {MUT}">New starts on Gemini wait until you check or try again.</p>'
        f'<div style="display: flex; gap: 7px"><button style="{SEC}; height: 28px; {SMALL}">Look again</button>'
        f'<button style="{QUIET}; height: 28px; {SMALL}">Pause Gemini…</button></div></div></div>',
        pad="11px 13px",
    )
    cc_msg = subbox(
        f'<div style="display: flex; gap: 10px; align-items: flex-start">'
        f'{p.ic("rooms", 18, "color: var(--acc); margin-top: 2px")}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
        f'<p style="margin: 0; font-size: 14px; font-weight: 700">Claude Code’s messages between sessions are on.</p>'
        f'<div style="margin: 7px 0; display: flex; align-items: center; gap: 8px; padding: 6px 9px; border-radius: 7px; background: var(--well); --ko: var(--well)">'
        f'<code style="flex: 1; {MONO}; font-size: 13px">"crossSessionInbound": "refuse"</code>'
        f'<button style="{SEC}; height: 26px; padding: 0 9px; {SMALL}">Copy</button></div>'
        f'<p style="margin: 0; {SMALL}; {MUT}">Add this to your Claude settings if you want them off. Nonlinear changes nothing there.</p>'
        f'</div></div>',
        pad="11px 13px",
        extra="margin-top: 11px",
    )
    p6 = unnamed + cc_msg

    panels = [
        ("Settling a thread", "first time, and unread check", p1),
        ("Trashing a message", "what became of it stays", p2),
        ("Read count & unread above", "without naming anyone", p3),
        ("Decision from outside", "keeps its mark", p4),
        ("Room “More” menu", "head of an issue room", p5),
        ("Crew notices", "unnamed limit & Claude Code", p6),
    ]
    return wide_sheet(p, "Rooms and crew: more states", "Rooms and the crew: more states", panels, 3, 880)


def RoomSwitchSmall():
    """960 x 640 room with the Rooms switcher popover open in the head."""
    p = Page()
    switch_btn = (
        f'<button aria-expanded="true" aria-haspopup="menu" style="display: inline-flex; align-items: center; gap: 6px; '
        f'height: 32px; padding: 0 10px; border: 1px solid var(--acc); border-radius: 8px; '
        f'background: var(--sel); --ko: var(--sel); font-weight: 600; white-space: nowrap">'
        f'{p.ic("rooms", 16)}Rooms{DOWN(p, 11)}</button>'
    )
    people_btn = (
        f'<button aria-label="4 agents in this room" style="display: inline-flex; align-items: center; gap: 5px; '
        f'height: 32px; padding: 0 9px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); {SMALL}; font-weight: 600; white-space: nowrap">'
        f'{p.av("Weld", 18)}{p.av("Niddy", 18)}<span>4</span></button>'
    )
    open_iss = f'<button style="{SEC}; height: 32px; padding: 0 10px; {SMALL}">{p.st("stuck", 15)}NON-21</button>'

    def rline(ic, label, count="", on=False):
        badge = f'<span style="{SMALL}; font-weight: 700; color: var(--acc)">{count}</span>' if count and not on else (p.ic("check", 14, "color: var(--acc)") if on else "")
        return menuline(ic, label, badge, on=on, extra="min-height: 31px; padding: 3px 9px")

    grp = lambda t: f'<p style="margin: 6px 9px 2px; {SMALL}; font-weight: 500; {MUT}">{t}</p>'
    pop = (
        f'<div role="menu" aria-label="Switch room" style="{POP}; position: absolute; z-index: 6; left: 14px; top: 48px; width: 286px">'
        f'{rline(p.ic("rooms", 16, MUT), "Everyone", "2")}'
        f'{grp("Projects")}'
        f'{rline(wave("--prog", 15), "Claims and status", "1")}'
        f'{rline(wave("--rev", 15), "Phone app")}'
        f'{grp("Issues")}'
        f'{rline(p.st("stuck", 15), "NON-21, the import", "2", on=True)}'
        f'{rline(p.st("progress", 15), "NON-14, double claims")}'
        f'{grp("Between two agents")}'
        f'{rline(rmm.pair(p, "Merino", "Madder", 15), "Merino, Madder")}'
        f'{hr("5px 4px")}'
        f'{rline(p.ic("plus", 15, MUT), "Room for an issue…")}'
        f'<p style="margin: 4px 9px 3px; {SMALL}; line-height: 1.4; {MUT}">Or press Rooms in the sidebar for the list alone.</p>'
        f'</div>'
    )
    head = (
        f'<header style="position: relative; flex: none; display: flex; align-items: center; gap: 8px; min-height: 52px; '
        f'box-sizing: border-box; padding: 8px 12px 8px 14px; border-bottom: 1px solid var(--line)">'
        f'{switch_btn}{p.st("stuck", 18)}'
        f'<h1 style="margin: 0; flex: 1; min-width: 0; font-size: 16px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">NON-21, the import</h1>'
        f'{people_btn}{open_iss}{tool(p, "more", "More")}{pop}</header>'
    )
    items = [
        rm.msg(p, "Niddy", "2:42 PM", "Do you ask for the next page with the marker of the last reply? Counting rows won’t get you there."),
        rm.msg(p, "Fred", "2:47 PM", "Well spotted, Niddy. Weld, go on. No need to hand it over."),
        unread_bar("2 new messages"),
        rm.msg(p, "Bobbin", "2:50 PM", "While you’re in there: closed issues come as a list of their own."),
        rm.msg(p, "Weld", "2:52 PM", "It gets past the first page now. 212 of 264 issues are here."),
    ]
    body = rm.talk(p, items, "Write to everybody", "Write @ and a name to reach one at its next step.", small=True, gap=12)
    return page("Switching rooms, smallest window", p, rm.side(p, "rooms", True) + main(head + body), True)


# ================================================================
# 2. THE ORCHESTRATOR (stage 6)
# ================================================================

def LeadMainMerge(mode="Light"):
    """After 'I'll look at it myself' on a failing main branch, with 'Allow merges again', 'Merge anyway…', and the app's own pane."""
    p = Page()
    head_acts = f'<span style="display: flex; gap: 8px">{lm.small_(p, "write", "Change it")}{pause_plain(p)}{stop_plain(p)}</span>'
    bar = lm.tell(
        p,
        p.ic("person", 21, "color: var(--acc)"),
        f'<strong>You’re looking at the main branch.</strong> Resume in order. Each pull request needs its own checks. The next failure stops the line and names the pull request.<br>'
        f'<span style="{SMALL}; {MUT}">Failing since pull request 36 (4:02 PM): </span>'
        f'<span style="{SMALL}; font-weight: 600; color: var(--stuck)">Tests of the core, 3 of 212 fail</span>',
        f'<button style="{SEC}">Allow merges again</button>',
    )
    merge_btn = (
        f'<button aria-expanded="true" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}; '
        f'border-color: var(--acc); background: var(--sel); --ko: var(--sel)">Merge anyway…</button>'
    )
    row33 = (
        f'<li style="display: flex; align-items: center; gap: 13px; min-height: 54px; padding: 0 14px">'
        f'{p.st("review", 19)}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="font-size: 15px; font-weight: 600">{ISS[33][2]}</span><br>'
        f'<span style="{SMALL}; {MUT}">NON-33, pull request 33, 6 of 6 checks passed</span></span>'
        f'<span style="display: flex; align-items: center; gap: 9px; width: 112px">{p.av("Bobbin", 26)}'
        f'<span style="line-height: 1.25"><span style="{B}">Bobbin</span><br><span style="{SMALL}; {MUT}">{AV["Bobbin"][0]}</span></span></span>'
        f'<span style="display: flex; justify-content: flex-end; width: 172px">{merge_btn}</span></li>'
    )
    row34 = rm.piece(p, 34, "progress", "Niddy", "", "Working, 52 min")
    top_area = (
        f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 18px 28px 0; display: flex; flex-direction: column; gap: 14px">'
        f'{rm.goalhead(p, f"{rm.LEAD} leads this, 3 of 6 proven", rm.GOAL, head_acts, size=44)}'
        f'{bar}'
        f'{rm.group("Waiting while main fails", "everybody else goes on working", row33, row34)}'
        f'</div>'
    )

    # Nonlinear's own confirmation pane at bottom
    pr_box = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 10px 14px; border: 1px solid var(--line); '
        f'border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'{p.ic("pr", 19, "color: var(--done)")}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="font-weight: 700">Pull request 33</span> <span style="{MUT}">for NON-33 · {ISS[33][2]}</span><br>'
        f'<span style="{SMALL}; {MUT}">6 of 6 checks passed on this pull request · Change <code style="{MONO}">a41f90c</code></span></div></div>'
    )
    fail_box = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 10px 14px; border: 1.5px solid var(--stuck); '
        f'border-radius: 9px; background: {wb.ground("-")}">'
        f'{p.st("stuck", 19)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="font-weight: 700; color: var(--stuck)">Main branch still fails: Tests of the core</span><br>'
        f'<span style="{SMALL}">3 of 212 tests fail since pull request 36 was merged at 4:02 PM. Merging now puts pull request 33 on top of a failing main branch.</span></div></div>'
    )
    confirm_tick = (
        f'<label style="display: flex; align-items: center; gap: 11px; padding: 11px 14px; border: 1.5px solid var(--mut); '
        f'border-radius: 9px; background: var(--panel); --ko: var(--panel); font-weight: 600">'
        f'{tick(p, False, 18)}'
        f'<span>Yes, merge pull request 33 while the main branch fails</span></label>'
    )
    q_left = pr_box + fail_box + confirm_tick
    q_right = wbm.about(
        ("Repository", f'<span style="{B}">captain/nonlinear</span><br><span style="{SMALL}; {MUT}">Into branch main</span>'),
        ("Who asked", wbm.wants(p, "Fred", "Captain · You pressed “Merge anyway…”.")),
        ("This commit only", "The line stays stopped. A yes covers only a41f90c. A new commit cancels it. GitHub’s protections still apply."),
        wide=342,
    )
    q_acts = wbm.P1("Don’t merge") + wbm.S1("Merge pull request 33", True) + wbm.beside_("Tick the box first.")
    q_pane = wbm.question(
        p, 406,
        "Nothing has been merged. If GitHub refuses, its answer appears here.",
        "Merge pull request 33 while the main branch fails?",
        q_left, q_right, q_acts, wbm.KEYS,
    )
    return page(
        "Merging while the main branch fails",
        p,
        rm.side(p, "plan") + main(rm.head_(p, "plan") + top_area + q_pane),
        mode=mode,
    )


def LeadStopping():
    """Right after pressing Stop everything: Still working above Stopped, disabled Go on, active Stop everything, and folded Next & Proven."""
    p = Page()
    goon_off = f'<button aria-disabled="true" style="{PRIM}; opacity: .42">{p.ic("start", 16)}Go on…</button>'
    head_acts = f'<span style="display: flex; gap: 8px">{lm.small_(p, "write", "Change it")}{goon_off}{stop_plain(p)}</span>'

    def plain_(i, mark, t, d, end=""):
        return (
            f'<li style="display: flex; align-items: center; gap: 9px; min-height: 46px; padding: 0 14px 0 11px; '
            f'{"border-top: 1px solid var(--line)" if i else ""}">'
            f'<span style="flex: none; width: 24px; display: flex; justify-content: center">{mark}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="font-size: 14px; {B}">{t}</span><br>'
            f'<span style="{SMALL}; {MUT}">{d}</span></span>{end}</li>'
        )

    heard = lambda t, yes=False: f'<span style="display: flex; align-items: center; gap: 6px; {SMALL}; {MUT if yes else "color: var(--prog); " + B}">{p.ic("check" if yes else "away", 15)}{t}</span>'
    tight_piece = lambda *args, **kw: rm.piece(*args, **kw).replace("min-height: 56px", "min-height: 48px")

    still_g = rm.group(
        "Still working, 1",
        "ending its running command",
        tight_piece(p, 33, "progress", "Bobbin", "was reading closed issues", "Ending its command…", "--prog", True, mark=p.ic("away", 15, "color: var(--prog)")),
    )
    stopped_g = rm.group(
        "Stopped, 1",
        "folders, notes and conversations are kept",
        tight_piece(p, 34, "progress", "Niddy", "was writing a test", "Stopped", first=True, mark=rm.stopmark(9, "--mut")),
    )
    way_g = rm.group(
        "Was on its way already",
        "",
        plain_(0, p.ic("pr", 18, "color: var(--merg)"), "Pull request 36, for NON-21, was merged at 3:12 PM", "GitHub had it already, so it couldn’t be called back."),
    )
    asked_g = rm.group(
        "Asked to stop, because you opened them yourself",
        "",
        plain_(0, p.av("Merino", 24), "Merino, on NON-14", "In the Claude app.", heard("Heard it at 3:12 PM", True)),
        plain_(1, p.av("Shetland", 24), "Shetland, on NON-12", "Close it in the Claude app if it can’t wait.", heard("Hasn’t heard it yet")),
    )
    rest_fold = (
        f'<div style="border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">'
        f'{fold(p, "Next (2) and Proven (2)", "", "NON-35 and NON-36 wait; NON-32 and NON-21 are proven")}</div>'
    )
    left = lm.plan(
        rm.goalhead(p, f"{rm.LEAD} leads this", rm.GOAL, head_acts, size=44),
        lm.far_(p, 2, 6, "2 of 6 proven, since 1:05 PM"),
        lm.tell(p, rm.stopmark(15), "<strong>Stopping everything since 3:12 PM.</strong><br>Waiting for 1 agent to end its command. Nothing new starts until you say so."),
        still_g,
        stopped_g,
        way_g,
        asked_g,
        rest_fold,
        gap=12,
    )
    items = [
        lm.step(p, "start", "Started Bobbin and Niddy", "1:21 PM"),
        swap(lm.step(p, "pause", "You pressed Stop everything", "3:12 PM"), p.ic("pause", 15, MUT), rm.stopmark(10, "--mut")),
        rm.said(p, "you", "Why can’t I press Go on yet?"),
        rm.said(p, "it", "Bobbin is still ending its command on NON-33. Once it stops, Go on turns back on."),
        rm.said(p, "it", "It had already saved 40 of the 52 closed issues on NON-33, so none of that work is lost."),
    ]
    return page(
        "Stopping everything, with one agent still working",
        p,
        rm.side(p, "plan", stopped=True) + main(rm.head_(p, "plan") + f'<div style="flex: 1; min-height: 0; display: flex">{left}{lm.planchat(p, items, "Between messages it uses nothing of your plan.")}</div>'),
    )


def LeadYesChanged():
    """Yes frame after a plan change: new/changed steps stand first and marked, 2 repositories, and 'Your yes ends' list open."""
    p = Page()
    waits = f'<span style="display: flex; align-items: center; gap: 7px; {B}; color: var(--ask)">{p.ic("waiting", 18)}3 changes wait for your yes</span>'
    behind = rm.head_(p, "plan") + f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 18px 28px 0">{rm.goalhead(p, f"{rm.LEAD}’s plan, changed at 3:40 PM", rm.GOAL, waits, size=44)}</div>'

    cols = "display: grid; grid-template-columns: 108px minmax(0, 1fr) 158px 158px; align-items: center; column-gap: 10px"
    def crow(i, tag, tone, name, detail, who, by):
        return (
            f'<li style="{cols}; padding: 11px 0; border-top: 1px solid var(--line)">'
            f'<div>{pill(tag, tone)}</div>'
            f'<div style="min-width: 0; line-height: 1.4"><span style="font-size: 15px; {B}">{name}</span><br>'
            f'<span style="{SMALL}; {MUT}">{detail}</span></div>'
            f'{lm.face(p, who, RUNS[who])}'
            f'{lm.face(p, by, "" if by == "Fred" else RUNS[by])}</li>'
        )
    col_h = f'<div style="{cols}; margin-bottom: -4px; {SMALL}; {MUT}"><span>What changed</span><span>Piece and proof</span><span>Does it</span><span>Checks it</span></div>'
    changed_rows = "".join([
        crow(0, "New piece", "acc", "Bring over the 3 big pictures", "Proven when: all 3 pictures open here", "Niddy", "Merino"),
        crow(1, "Somebody else", "prog", rm.STEPS[3][2][0][0], "Was: Madder does it · Now: Romney does it", "Romney", "Fred"),
        crow(2, "Done means", "prog", rm.STEPS[1][2][2][0], "Proven when: no issue is left without its label or its person", "Niddy", "Merino"),
    ])
    same_fold = (
        f'<div style="margin-top: 4px; border: 1px solid var(--line); border-radius: 9px; background: var(--panel); --ko: var(--panel)">'
        f'{fold(p, "4 pieces as before", "", "1 proven, 2 working now, 1 next")}</div>'
        f'<p style="margin: 10px 2px 0; {SMALL}; line-height: 1.45; {MUT}">Anything else asks you first, here. Uses your plans, never money.</p>'
    )
    goal_line = (
        f'<p style="margin: -3px 0 4px; font-size: 15px; line-height: 1.45">{rm.GOAL}.<br>'
        f'<span style="{MUT}">Your words: “Leave Linear as it is until both sides are compared.”</span></p>'
    )
    sec_h = f'<h3 style="margin: 2px 0 0; font-size: 14px; font-weight: 700; color: var(--acc)">New or changed since your yes, 3</h3>'
    left = goal_line + sec_h + col_h + f'<ol style="{UL}">{changed_rows}</ol>' + same_fold

    def repo_card(name, internet, ready):
        return (
            f'<div style="padding: 9px 11px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card); line-height: 1.42">'
            f'<div style="display: flex; align-items: center; gap: 7px; font-weight: 700">{p.ic("folder", 15, MUT)}<span>{name}</span></div>'
            f'<div style="margin-top: 4px; {SMALL}; {MUT}">Merging: <span style="color: var(--ink); font-weight: 500">You press each one</span></div>'
            f'<div style="{SMALL}; {MUT}">Internet: <span style="color: var(--ink); font-weight: 500">{internet}</span></div>'
            f'<div style="{SMALL}; {MUT}">Ready: <code style="{MONO}; color: var(--ink)">{ready}</code></div></div>'
        )
    def rpick(t, v, active=False, first=False, pop=""):
        btn_s = "border: 1px solid var(--acc); background: var(--sel); --ko: var(--sel)" if active else "border: 0; background: none"
        return (
            f'<div style="display: flex; align-items: center; justify-content: space-between; min-height: 36px; '
            f'{"" if first else "border-top: 1px solid var(--line)"}">'
            f'<dt style="{MUT}">{t}</dt>'
            f'<dd style="position: relative; margin: 0"><button aria-haspopup="listbox" aria-expanded="{"true" if active else "false"}" '
            f'style="display: flex; align-items: center; gap: 6px; height: 28px; margin-right: -7px; padding: 0 7px; '
            f'border-radius: 7px; {btn_s}; {B}; white-space: nowrap">{v}{DOWN(p, 11)}</button>{pop}</dd></div>'
        )
    end_opts = ["In 3 days", "In 7 days", "In 30 days", "Other…", "Until the goal is done"]
    end_menu = (
        f'<div role="listbox" aria-label="Your yes ends" style="{POP}; position: absolute; z-index: 6; right: 0; top: calc(100% + 4px); width: 232px">'
        + "".join(menuline("", t, p.ic("check", 15, "color: var(--acc)") if t == "In 7 days" else "", t == "In 7 days", "min-height: 31px; padding: 3px 9px") for t in end_opts)
        + '</div>'
    )
    right = (
        f'<div style="position: relative; flex: 0 0 368px; box-sizing: border-box; padding: 14px 18px 14px; '
        f'border-left: 1px solid var(--line); background: var(--panel); --ko: var(--panel); display: flex; flex-direction: column; gap: 10px">'
        f'<h3 style="margin: 0; font-size: 15px; font-weight: 700">What your yes covers</h3>'
        f'<div style="display: flex; flex-direction: column; gap: 7px">'
        f'<span style="{SMALL}; font-weight: 600; {MUT}">2 repositories</span>'
        f'{repo_card("fred/nonlinear", "crates.io, npmjs.org", "npm ci")}'
        f'{repo_card("fred/nonlinear-site", "npmjs.org", "npm ci")}'
        f'</div>'
        f'<dl style="margin: 2px 0 0">'
        f'{rpick("Agents at once", "At most 4", first=True)}'
        f'{rpick("Without asking", "Ask me for the risky things")}'
        f'{rpick("Quiet hours", "11:00 PM to 7:00 AM")}'
        f'{rpick("Your yes ends", "In 7 days", active=True, pop=end_menu)}'
        f'</dl>'
        f'</div>'
    )
    q = wbm.question(
        p, 728,
        "3 changes wait. What you approved before goes on.",
        "Approve 3 changes to this plan?",
        left, right,
        wbm.S1("Leave as before") + wbm.P1("Yes, approve 3 changes"),
        wbm.KEYS,
    )
    return page("The yes frame after a change, with two repositories", p, rm.side(p, "plan") + main(behind + q))


def LeadFailedButtonsSmall():
    """Three tries at 960 x 640 with Pause and Stop everything right-aligned in the head and nothing cut off at the bottom."""
    p = Page()
    head_acts = (
        f'<span style="display: flex; align-items: center; gap: 6px; flex: none">'
        f'<button style="{SEC}; height: 30px; padding: 0 9px; {SMALL}">{p.ic("comment", 14)}Talk about it</button>'
        f'{pause_plain(p, small=True)}'
        f'{stop_plain(p, small=True)}</span>'
    )
    ghead = (
        f'<div style="flex: none; display: flex; flex-direction: column; gap: 3px">'
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'{p.av(rm.LEAD, 30)}'
        f'<p style="margin: 0; flex: 1; min-width: 0; {SMALL}; {MUT}">{rm.LEAD} leads this, 1 of 6 proven</p>'
        f'{head_acts}</div>'
        f'<h2 style="margin: 0 0 0 40px; font-size: 17px; line-height: 1.25; font-weight: 700">{rm.GOAL}</h2></div>'
    )
    t_ = lambda i, when, what: (
        f'<li style="display: flex; gap: 9px; line-height: 1.35; {SMALL}">'
        f'<span style="flex: none; width: 19px; height: 19px; box-sizing: border-box; border: 1.5px solid var(--stuck); '
        f'border-radius: 10px; color: var(--stuck); font-size: 13px; line-height: 16px; font-weight: 700; text-align: center">{i}</span>'
        f'<span style="flex: 1; min-width: 0">{what}</span>'
        f'<span style="flex: none; {MUT}">{when}</span></li>'
    )
    tries = (
        f'<ol aria-label="What was tried" style="{UL}; display: flex; flex-direction: column; gap: 3px; margin: 6px 0 8px">'
        f'{t_(1, "1:21 to 1:55 PM", "Only 212 of 264 issues came over.")}'
        f'{t_(2, "1:56 to 2:41 PM", "It stopped after the first page, every time.")}'
        f'{t_(3, "2:43 to 3:02 PM", "All 264 are there, but 9 comments came twice.")}</ol>'
    )
    who = (
        f'<span role="button" tabindex="0" aria-label="Merino. Somebody else" '
        f'style="display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 8px; border: 1px solid var(--line); '
        f'border-radius: 6px; background: var(--card); {SMALL}; {B}">Merino{DOWN(p, 10)}</span>'
    )
    def opt(lead, t, d, right=""):
        return (
            f'<div role="radio" aria-checked="false" style="display: flex; align-items: center; gap: 11px; '
            f'padding: 5px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card)">'
            f'{lead}<span style="flex: 1; min-width: 0; line-height: 1.3">'
            f'<span style="font-size: 14px; font-weight: 600">{t}</span> '
            f'<span style="{SMALL}; {MUT}">{d}</span></span>{right}</div>'
        )
    opts = [
        opt(p.av("Weld", 24), "Let Weld try once more", "“Remember each comment by its number.”"),
        opt(p.av("Merino", 24), "Give it to somebody else", f"“Merino knows databases.” ({rm.LEAD})", who),
        opt(p.ic("write", 19, MUT), "Change what is asked for", "“For example, make comments a piece of their own.”"),
        opt(p.ic("close", 19, MUT), "Leave it out", "NON-35 and NON-36 wait."),
        opt(p.ic("person", 19, MUT), "I’ll look at it myself", "NON-21 waits until you say so."),
    ]
    field = f'<div role="textbox" aria-label="A hint" style="flex: 1; min-width: 0; box-sizing: border-box; height: 32px; padding: 5px 11px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); {MUT}">Add a hint, if you have one</div>'
    go_btn = f'<button aria-disabled="true" style="opacity: .42; {PRIM}; height: 32px">Do that…</button>'
    ask = (
        f'<section aria-label="A question for you" style="border: 1.5px solid var(--acc); border-radius: 10px; background: var(--card); --ko: var(--card); padding: 10px 14px 11px">'
        f'<h3 style="display: flex; align-items: center; gap: 8px; margin: 0; font-size: 16px; font-weight: 700">'
        f'{p.ic("waiting", 18, "color: var(--ask)")}NON-21 failed three times. What now?</h3>'
        f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">Weld tried to bring the issues over from Linear. After three tries you decide.</p>'
        f'{tries}'
        f'<div role="radiogroup" aria-label="What now?" style="display: flex; flex-direction: column; gap: 4px">{"".join(opts)}</div>'
        f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 8px">{field}{go_btn}</div>'
        f'</section>'
    )
    body = f'<div style="flex: 1; min-width: 0; overflow: hidden; padding: 10px 16px 10px; display: flex; flex-direction: column; gap: 9px">{ghead}{ask}</div>'
    return page("Three tries that didn’t work, smallest window", p, rm.side(p, "plan", True) + main(rm.head_(p, "plan", True) + body), True)


def LeadStates():
    """Six orchestrator states: goal options/usage/reasons, more changes & 4 steps unfolded, choosing somebody/answered, Distaff choices vs offers, step menu/missing/notes on board, empty & loading plan."""
    p = Page()

    # 1. Goal More options open + usage so far + why somebody was chosen
    steps_rad = rad(p, "Pieces in one plan", "20", "20", "Other…", "No limit", pad=10)
    sec_rad = rad(p, "Second opinion on the plan", "Off", "Off", "On", pad=10)
    m_open = (
        f'<div style="border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{fold(p, "More options", 2, "", open_=True).replace("min-height: 43px", "min-height: 36px")}'
        f'<div style="padding: 8px 13px 10px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 9px">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 8px"><span style="{SMALL}; {B}">Pieces in one plan</span>{steps_rad}</div>'
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 8px">'
        f'<span style="line-height: 1.35"><span style="{SMALL}; {B}">Second opinion</span><br>'
        f'<span style="{SMALL}; {MUT}">Another maker’s model looks first.</span></span>{sec_rad}</div>'
        f'</div></div>'
    )
    usage_line = quietbox(
        f'<p style="margin: 0; {SMALL}; {B}">Used by this goal so far</p>'
        f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">9% of Claude account 2’s week · 4% of Codex’s week</p>',
        pad="8px 11px",
        extra="margin-top: 10px",
    )
    why_line = subbox(
        f'<div style="display: flex; align-items: center; gap: 8px">{p.av("Weld", 22)}<span style="{B}">Weld</span><span style="{SMALL}; {MUT}">on NON-21</span></div>'
        f'<p style="margin: 4px 0 0; {SMALL}; {MUT}">{rm.LEAD}: “Has done two Linear imports before.”</p>',
        pad="8px 11px",
        extra="margin-top: 9px",
    )
    p1 = m_open + usage_line + why_line

    # 2. Step left out, checked-by change & 4 steps as before unfolded
    chg_box = subbox(
        f'<div style="display: flex; align-items: flex-start; gap: 9px; padding-bottom: 8px; border-bottom: 1px solid var(--line)">'
        f'{pill("Left out", "stuck")}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.35"><span style="{B}">Export old Slack links</span><br>'
        f'<span style="{SMALL}; {MUT}">{rm.LEAD}: “You said only Linear matters.”</span></div></div>'
        f'<div style="display: flex; align-items: flex-start; gap: 9px; padding-top: 8px">'
        f'{pill("Checked by", "prog")}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.35"><span style="{B}">Bring over closed issues</span><br>'
        f'<span style="{SMALL}; {MUT}">Was: Madder · Now: <strong style="color: var(--ink)">Romney</strong></span></div></div>',
        pad="10px 12px",
    )
    unfold4 = (
        f'<div style="margin-top: 10px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{fold(p, "4 pieces as before", "", "", open_=True).replace("min-height: 43px", "min-height: 34px")}'
        f'<ul style="{UL}; border-top: 1px solid var(--line); padding: 4px 12px 6px; {SMALL}; line-height: 1.75; {MUT}">'
        f'<li>1. Save a full copy of Linear · <strong style="color: var(--done)">Proven</strong></li>'
        f'<li>2. Bring the issues over · Working</li>'
        f'<li>3. Bring closed issues · Working</li>'
        f'<li>5. Compare both sides · Next</li></ul></div>'
    )
    p2 = chg_box + unfold4

    # 3. Give to somebody else: Choose somebody first, left crew notice, answered state
    pick_none = subbox(
        f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px">'
        f'<span style="flex: 1; {B}">Give it to somebody else</span>'
        f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 9px; border: 1px solid var(--line); border-radius: 7px; {SMALL}; {MUT}">Pick somebody{DOWN(p, 10)}</span></div>'
        f'<button aria-disabled="true" style="opacity: .42; {PRIM}; height: 30px; {SMALL}">Choose somebody first</button>',
        pad="10px 12px",
    )
    left_crew = (
        f'<div role="status" style="margin-top: 9px; display: flex; gap: 8px; padding: 9px 11px; border: 1px solid var(--prog); '
        f'border-radius: 8px; background: var(--card); --ko: var(--card); {SMALL}; line-height: 1.4">'
        f'{p.ic("away", 16, "color: var(--prog); margin-top: 1px")}'
        f'<span><strong>Whoever you chose isn’t in the crew any more.</strong><br>Choose again.</span></div>'
    )
    answered = quietbox(
        f'<div style="display: flex; align-items: center; gap: 8px">{p.ic("check", 16, "color: var(--done)")}'
        f'<span style="flex: 1; {B}">You chose: Give NON-21 to Merino</span></div>'
        f'<p style="margin: 3px 0 0 24px; {SMALL}; {MUT}">Started at 3:05 PM. Weld’s notes went along.</p>',
        pad="10px 12px",
        extra="margin-top: 9px",
    )
    p3 = pick_none + left_crew + answered

    # 4. Orchestrator free-choice question vs Nonlinear offers (solves button-confusion concern!)
    reply_chip = lambda t: (
        f'<button style="display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 11px; '
        f'border: 1px solid var(--line); border-radius: 99px; background: var(--well); --ko: var(--well); '
        f'{SMALL}; font-weight: 500; white-space: nowrap">{p.ic("send", 13, MUT)}“{t}”</button>'
    )
    distaff_q = subbox(
        f'<div style="display: flex; align-items: center; gap: 7px; margin-bottom: 6px">{p.av(rm.LEAD, 20)}'
        f'<span style="{SMALL}; font-weight: 700">Choices written by {rm.LEAD}</span></div>'
        f'<p style="margin: 0 0 9px; font-size: 14px; line-height: 1.4">What should I do about NON-19?</p>'
        f'<div style="display: flex; flex-wrap: wrap; gap: 6px">{reply_chip("Put NON-19 in the trash")}{reply_chip("Leave it open")}</div>'
        f'<p style="margin: 8px 0 0; {SMALL}; line-height: 1.4; {MUT}">Sends your reply as a message to {rm.LEAD}. It starts nothing and changes nothing.</p>',
        pad="10px 12px",
    )
    off_done = quietbox(
        f'<div style="display: flex; justify-content: space-between; {SMALL}"><span style="{B}">Offer left</span><span style="{MUT}">NON-19 stayed as it was</span></div>'
        f'<div style="display: flex; justify-content: space-between; margin-top: 5px; padding-top: 5px; border-top: 1px solid var(--line); {SMALL}">'
        f'<span style="{B}">Offer passed</span><span style="{MUT}">NON-35 started at 3:10 PM</span></div>',
        pad="9px 11px",
        extra="margin-top: 10px",
    )
    p4 = distaff_q + off_done

    # 5. Step ... menu, missing issue, notes card on board
    step_pop = (
        f'<div style="{POP}; box-shadow: none; padding: 4px; width: 214px">'
        f'{menuline(p.ic("write", 15, MUT), "Change this piece…", extra="min-height: 30px; padding: 3px 8px")}'
        f'{menuline(p.ic("close", 15, MUT), "Leave it out", extra="min-height: 30px; padding: 3px 8px")}'
        f'</div>'
    )
    missing = subbox(
        f'<div style="display: flex; align-items: center; gap: 9px">{p.ic("blocked", 16, MUT)}'
        f'<span style="{B}">NON-999</span><span style="{SMALL}; {MUT}">Not found here</span></div>',
        pad="8px 11px",
        extra="margin-top: 10px",
    )
    board_notes = subbox(
        f'<div style="display: flex; align-items: center; gap: 9px; margin-bottom: 8px">{p.ic("list", 17, "color: var(--acc)")}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.35"><span style="{B}">7 things to do in your notes</span><br>'
        f'<span style="{SMALL}; {MUT}">6 new, 1 already on the board</span></div></div>'
        f'<button style="{PRIM}; height: 30px; {SMALL}">Open the list (7)</button>',
        pad="10px 12px",
        extra="margin-top: 10px; border-color: var(--acc)",
    )
    p5 = step_pop + missing + board_notes

    # 6. Plan page empty (no goal or notes) & loading state
    empty_plan = subbox(
        f'<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 8px">{p.av(rm.LEAD, 30)}'
        f'<div style="line-height: 1.3"><span style="font-size: 15px; font-weight: 700">No goal yet</span><br>'
        f'<span style="{SMALL}; {MUT}">{rm.LEAD} waits for your first goal or notes.</span></div></div>'
        f'<div style="display: flex; gap: 7px"><button style="{PRIM}; height: 30px; {SMALL}">Write a goal…</button>'
        f'<button style="{SEC}; height: 30px; {SMALL}">Paste notes…</button></div>',
        pad="12px 14px",
    )
    loading_plan = subbox(
        f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 10px">'
        f'<span style="flex: 1; {SMALL}; {MUT}">Loading the plan…</span>'
        f'{pause_plain(p, small=True, disabled=True)}{stop_plain(p, small=True)}</div>'
        f'<div style="display: flex; flex-direction: column; gap: 7px">'
        f'<span style="height: 12px; width: 68%; border-radius: 6px; background: var(--well)"></span>'
        f'<span style="height: 12px; width: 92%; border-radius: 6px; background: var(--well)"></span>'
        f'<span style="height: 12px; width: 54%; border-radius: 6px; background: var(--well)"></span></div>'
        f'<p style="margin: 8px 0 0; {SMALL}; {MUT}">Stop everything stays ready while the plan loads.</p>',
        pad="11px 13px",
        extra="margin-top: 11px",
    )
    p6 = empty_plan + loading_plan

    panels = [
        ("Goal options, usage & why", "More options open", p1),
        ("More changes & 4 pieces", "left out, checked by, unfolded", p2),
        ("Choosing somebody & done", "three-tries edge cases", p3),
        ("Distaff’s choices vs offers", "clearly marked as replies", p4),
        ("Piece menu, missing & notes", "on a plan and a board", p5),
        ("Empty & loading plan", "Stop everything stays fixed", p6),
    ]
    return wide_sheet(p, "The orchestrator: more states", "The orchestrator: more states", panels, 3, 890)


# ================================================================
# 3. DOCS AND FOLDERS (stage 7)
# ================================================================

def nested_tree(p, on="How claims work", drag=False, small=False):
    """Nested project page tree (parent_id hierarchy, foldable parents, Only me at bottom, no fixed group headers)."""
    def row(label, d=0, fold_state=None, badge="", sel=False, ghost=False):
        chev = ""
        if fold_state == "open":
            chev = f'<span style="flex: none; width: 14px; display: flex; transform: rotate(90deg); {MUT}">{p.ic("chevron", 12)}</span>'
        elif fold_state == "closed":
            chev = f'<span style="flex: none; width: 14px; display: flex; {MUT}">{p.ic("chevron", 12)}</span>'
        else:
            chev = '<span style="flex: none; width: 14px"></span>'
        bg = "background: var(--sel); --ko: var(--sel); font-weight: 600" if sel else ""
        if ghost:
            return (
                f'<div style="display: flex; align-items: center; gap: 7px; min-height: 32px; box-sizing: border-box; '
                f'margin: 2px 4px; padding: 3px 9px 3px {6 + d * 18}px; border: 1.5px dashed var(--acc); '
                f'border-radius: 7px; {MUT}">{chev}{p.ic("file", 16, MUT)}'
                f'<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{label}</span></div>'
            )
        return (
            f'<a {"aria-current=\"page\" " if sel else ""}style="display: flex; align-items: center; gap: 7px; min-height: 32px; '
            f'box-sizing: border-box; padding: 4px 10px 4px {8 + d * 18}px; border-radius: 7px; line-height: 1.3; {bg}">'
            f'{chev}{p.ic("file", 16, "" if sel else MUT)}'
            f'<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{label}</span>{badge}</a>'
        )

    recheck = f'<span style="{SMALL}; font-weight: 600; color: var(--prog)">Recheck</span>'
    cnt4 = f'<span style="{SMALL}; {MUT}">4</span>'
    drop_line = (
        f'<div style="margin: 3px 8px 6px 22px">'
        f'<div style="display: flex; align-items: center">'
        f'<span style="width: 7px; height: 7px; border-radius: 4px; background: var(--acc); flex: none"></span>'
        f'<span style="flex: 1; height: 2px; background: var(--acc)"></span></div>'
        f'<span style="display: inline-block; margin-top: 4px; padding: 1px 8px; border-radius: 5px; '
        f'background: var(--acc); color: var(--onacc); {SMALL}; font-weight: 600; white-space: nowrap">Inside Writing a good brief</span>'
        f'</div>'
    ) if drag else ""

    rows = (
        row("How claims work", 0, "open", sel=(on == "How claims work"))
        + row("When a claim ends", 1, sel=(on == "When a claim ends"))
        + row("What counts as quiet", 1, sel=(on == "What counts as quiet" and not drag), ghost=drag)
        + row("Writing a good brief", 0, badge=recheck, sel=(on == "Writing a good brief"))
        + drop_line
        + row("Linear import", 0, "closed", badge=cnt4)
        + row("Trackers we looked at", 0)
    )
    only_me = (
        f'<div style="margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line)">'
        f'<h2 style="margin: 0 0 4px; padding: 0 10px; {SMALL}; font-weight: 600; {MUT}">Only me</h2>'
        f'{row("What I’m not sure about", 0, sel=(on == "What I’m not sure about"))}</div>'
    )
    hint = (
        f'<p style="margin: 8px 10px 0; {SMALL}; line-height: 1.4; {MUT}">Drag, or press <span style="white-space: nowrap">{kbd("⌥↑")} {kbd("⌥↓")}</span> to move.</p>'
    ) if drag else ""
    foot = f'<div style="margin-top: auto; padding: 10px 10px 0"><button style="{SEC}">{p.ic("plus", 16)}New page</button>{hint}</div>'
    if small:
        return (
            f'<div role="dialog" aria-label="Pages" style="{POP}; position: absolute; z-index: 6; left: 14px; top: 46px; '
            f'width: 274px; padding: 10px 8px; display: flex; flex-direction: column; gap: 4px">'
            f'<div>{rows}</div>{only_me}'
            f'<div style="margin-top: 8px; padding: 8px 6px 2px; border-top: 1px solid var(--line)">'
            f'<button style="{SEC}; height: 30px; {SMALL}">{p.ic("plus", 15)}New page</button></div></div>'
        )
    return (
        f'<section aria-label="Pages" style="--ko: var(--panel); flex: 0 0 266px; box-sizing: border-box; '
        f'padding: 14px 10px; border-right: 1px solid var(--line); display: flex; flex-direction: column">'
        f'<div>{rows}</div>{only_me}{foot}</section>'
    )


def PageMove():
    """Moving a page in the nested tree (drag drop indicator + keyboard 'Put inside…' menu) and folding a parent page."""
    p = Page()
    move_menu = (
        f'<div role="menu" aria-label="Put What counts as quiet inside" style="{POP}; position: absolute; z-index: 5; '
        f'right: 0; top: 36px; width: 286px; font-size: 14px; line-height: 1.4">'
        f'<p style="margin: 3px 9px 5px; {SMALL}; font-weight: 600; {MUT}">Put “What counts as quiet” inside</p>'
        f'{menuline(p.ic("docs", 15, MUT), "Top level")}'
        f'{menuline(p.ic("file", 15, MUT), "How claims work", f"<span style=\"{SMALL}; {MUT}\">Already here</span>").replace("style=\"", GREY, 1)}'
        f'{menuline(p.ic("file", 15, MUT), "What counts as quiet", f"<span style=\"{SMALL}; {MUT}\">This page</span>").replace("style=\"", GREY, 1)}'
        f'{menuline(p.ic("file", 15, "color: var(--ink)"), "Writing a good brief", on=True)}'
        f'{menuline(p.ic("file", 15, MUT), "Linear import")}'
        f'{menuline(p.ic("file", 15, MUT), "Trackers we looked at")}'
        f'{hr("5px 4px")}'
        f'<p style="margin: 3px 9px 3px; {SMALL}; {MUT}">Or move in the list with {kbd("⌥↑")} {kbd("⌥↓")}.</p>'
        f'</div>'
    )
    text = (
        dp.P_("An agent is quiet when nothing of it reaches Nonlinear: no note, no command, no changed file. After 30 minutes its claim ends.")
        + dp.H3_("What doesn’t count as quiet")
        + dp.bullets("It writes a note on the issue", "It runs a command", "A file in its worktree changes")
        + dp.H3_("What happens then")
        + dp.P_("The claim ends and the notes stay. Then somebody else can take the issue.")
    )
    art = dp.article(p, dp.INSIDE, dp.state(p, "Checked, good until January 23"), text)
    # Replace the article's More button with a pressed More button + Put inside... menu
    old_more = more(p)
    assert old_more in art
    new_more = (
        f'<span style="position: relative">'
        f'<button aria-label="More" aria-expanded="true" style="width: 30px; height: 30px; display: grid; place-items: center; '
        f'border: 0; border-radius: 7px; background: var(--sel); --ko: var(--sel)">{p.ic("more", 17)}</button>'
        f'{move_menu}</span>'
    )
    art = art.replace(old_more, new_more, 1)
    return page(
        "Moving a page in the tree",
        p,
        sidebar(p, "docs") + main(dp.head(p) + f'<div style="flex: 1; min-height: 0; display: flex">{nested_tree(p, dp.INSIDE, drag=True)}{art}</div>'),
    )


def share_option(t, d, on=False, first=False):
    ring_ = (
        f'<span style="flex: none; margin-top: 2px; box-sizing: border-box; width: 16px; height: 16px; '
        f'border: {"5px solid var(--acc)" if on else "1.5px solid var(--mut)"}; border-radius: 8px"></span>'
    )
    return (
        f'<li role="radio" aria-checked="{"true" if on else "false"}" style="display: flex; align-items: flex-start; gap: 11px; '
        f'padding: 9px 14px 10px{"" if first else "; border-top: 1px solid var(--line)"}; '
        f'{"background: var(--soft); --ko: var(--soft)" if on else ""}">'
        f'{ring_}<span style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<span style="font-size: 14px; font-weight: 700">{t}</span><br>'
        f'<span style="{SMALL}; {"" if on else MUT}">{d}</span></span></li>'
    )


def other_people_off():
    return (
        f'<section aria-label="Other people" style="display: flex; align-items: center; gap: 10px; '
        f'padding-top: 13px; border-top: 1px solid var(--line); {SMALL}">'
        f'<strong style="font-size: 14px; color: var(--ink); white-space: nowrap">Other people</strong>'
        f'<span style="{MUT}; flex: 1; min-width: 0">Sharing with other people is off. Nothing leaves this Mac.</span>'
        f'<a href="AllShares.dc.html" style="font-weight: 600; color: var(--acc); white-space: nowrap">Turn on…</a></section>'
    )


def PageShare():
    """One Share… window with two parts: Your agents (four choices, returning to Can’t see it) and Other people (one quiet line while off)."""
    p = Page()
    opt = share_option
    choices_ul = (
        f'<ul role="radiogroup" aria-label="Your agents" style="{UL}; border: 1px solid var(--line); border-radius: 9px; overflow: hidden">'
        f'{opt("Can’t see it", "Only you see this page. No agent does, either.", on=True, first=True)}'
        f'{opt("Can read", "All agents of Claims and status can read it. Only you write here.")}'
        f'{opt("Can suggest", "Agents can suggest changes beside this page. You take, change or leave each one.")}'
        f'{opt("Can write", "All agents of Claims and status can read it and write in it.")}'
        f'</ul>'
    )
    confirm = (
        f'<div style="padding: 12px 15px 13px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<h3 style="margin: 0; font-size: 15px; font-weight: 700">Hide this page from your agents?</h3>'
        f'<p style="margin: 4px 0 11px; font-size: 14px; line-height: 1.45">No agent will find, read or change it from now on. '
        f'What an agent has already read stays in its old conversations.</p>'
        f'{dp.answers("Set to “Can’t see it”", "Cancel")}</div>'
    )
    agents_part = (
        f'<section aria-label="Your agents" style="display: flex; flex-direction: column; gap: 10px">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px">'
        f'<h3 style="margin: 0; font-size: 15px; font-weight: 700">Your agents</h3>'
        f'<span style="{SMALL}; {MUT}">Right now: Can write</span></div>'
        f'{choices_ul}{confirm}</section>'
    )
    other_quiet = other_people_off()
    d = dialog(
        f"Share “{dp.TITLE}”", 580,
        title(f"Share “{dp.TITLE}”", "Page in Claims and status")
        + f'<div style="padding: 14px 20px 18px; display: flex; flex-direction: column; gap: 15px">{agents_part}{other_quiet}</div>'
        + footer("What an agent reads goes to the company behind it.", "Close", ""),
    )

    side, body = share_page_parts(p)
    under_ = side + main(body)
    return page("Share a page: Your agents and Other people", p, under_ + veil(d, 96))


def share_page_parts(p, small=False):
    text = dp.P_(dp.FIRST + "is told who has it.") + callout(p) + dp.H3_("When it ends") + dp.grid(dp.ENDS[:3])
    art = dp.article(p, dp.TITLE, dp.state(p, dp.CHECKED), text, small=small)
    share_btn = (
        f'<button aria-expanded="true" style="display: inline-flex; align-items: center; gap: 6px; height: 30px; '
        f'padding: 0 10px; border: 1px solid var(--acc); border-radius: 7px; background: var(--sel); --ko: var(--sel); '
        f'font-weight: 600; white-space: nowrap">{p.ic("person", 15)}Share…</button>'
    )
    about_btn = '<button aria-expanded="false" style="height: 30px;'
    assert about_btn in art
    art = art.replace(about_btn, share_btn + about_btn, 1)
    side = sidebar(p, "docs", small)
    head = dp.head(p, small)
    tree = "" if small else nested_tree(p, dp.TITLE)
    return side, head + f'<div style="flex: 1; min-height: 0; display: flex">{tree}{art}</div>'


def DocsListSmall():
    """960 x 640 page with a clear labeled 'Pages' button at top-left, Share… with what holds in words, and the nested page tree drawer open."""
    p = Page()
    pages_btn = (
        f'<button aria-expanded="true" style="display: inline-flex; align-items: center; gap: 6px; height: 30px; '
        f'padding: 0 10px; border: 1px solid var(--acc); border-radius: 7px; background: var(--sel); --ko: var(--sel); '
        f'font-weight: 600; {SMALL}; white-space: nowrap">{p.ic("list", 15)}Pages{DOWN(p, 11)}</button>'
    )
    subbar = (
        f'<div style="position: relative; flex: none; display: flex; align-items: center; gap: 8px; height: 42px; '
        f'box-sizing: border-box; padding: 0 10px 0 14px; border-bottom: 1px solid var(--line); background: var(--panel); --ko: var(--panel)">'
        f'{pages_btn}'
        f'<span style="flex: 1"></span>'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">Agents can write</span>'
        f'<a href="PageShare.dc.html" style="{SEC}; height: 28px; padding: 0 9px; {SMALL}; white-space: nowrap">Share…</a>'
        f'<button style="height: 28px; padding: 0 8px; border: 0; border-radius: 7px; background: none; {SMALL}; font-weight: 500; {MUT}; white-space: nowrap">About this page</button>'
        f'{more(p)}'
        f'{nested_tree(p, dp.TITLE, small=True)}</div>'
    )
    text = dp.P_(dp.FIRST + "is told who has it.") + callout(p) + dp.H3_("When it ends") + dp.grid(dp.ENDS[:3])
    art = dp.article(p, dp.TITLE, dp.state(p, dp.CHECKED), text, small=True, lone=True)
    # Remove the duplicate right cluster ("About this page" + More) from the article meta row at 960px since it stands in the top subbar.
    art, n_sub = re.subn(r'<span style="margin-left: auto; margin-right: -7px;[^"]*">.*?</span></div>', '</div>', art, count=1, flags=re.S)
    assert n_sub == 1
    art = art.replace('padding: 18px 52px 0', 'padding: 16px 32px 0', 1)
    return page(
        "Pages list button and drawer, smallest window",
        p,
        sidebar(p, "docs", True) + main(dp.head(p, True) + subbar + f'<div style="flex: 1; min-height: 0; display: flex; overflow: hidden">{art}</div>'),
        True,
    )


def DocsFileBoth(mode="Light"):
    """Both changed lines of a non-note file (count-words.js): non-conflicting line joined, side-by-side picker for lines 10-12."""
    p = Page()
    right = (
        f'<button style="{QUIET}; height: 30px; {SMALL}">{p.ic("away", 15)}&nbsp; Versions</button>'
        f'{df.open_in_button(p)}'
        f'<button aria-disabled="true" style="{PRIM}; height: 30px; opacity: .42">Save <span style="font-weight: 500">⌘S</span></button>'
    )
    unsaved = f'<span style="display: inline-flex; align-items: center; gap: 7px">{wb.UNSAVED}1 place to pick</span>'
    banner = (
        f'<div role="status" style="flex: none; display: flex; align-items: center; gap: 12px; padding: 11px 286px 11px 16px; '
        f'border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">'
        f'{p.ic("same", 20, "color: var(--acc)")}'
        f'<p style="flex: 1; margin: 0; line-height: 1.45"><strong>Another program changed {df.TEXT} while you were writing.</strong><br>'
        f'Line 5 was joined for you. Pick what stays on lines 10 to 12.</p></div>'
    )
    top_rows = wb.typed(df.CODE[:9], {5: wb.at_it("Yours, joined")})

    yours_lines = "".join(wb.row(t, (n,), "you" if n == 10 else " ") for n, _, t in df.CODE[9:12])
    disk_code = [
        (10, '  if (words >= least && name.endsWith(".md")) {'),
        (11, '    console.log(name, words)'),
        (12, '  }'),
    ]
    disk_lines = "".join(wb.row(t, (n,), " ", f"background: {wb.ground('+')}" if n == 10 else "") for n, t in disk_code)

    conflict_card = (
        f'<div style="{wb.UI}; margin: 8px 16px 10px 44px; border: 1.5px solid var(--acc); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; padding: 9px 14px; '
        f'border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<strong>Both changed lines 10 to 12</strong><span style="{SMALL}; {MUT}">Pick what stays</span></div>'
        f'<div style="display: flex">'
        f'<div style="flex: 1; min-width: 0; padding: 8px 0">'
        f'<div style="padding: 0 14px 6px; {SMALL}"><strong>Yours</strong> <span style="{MUT}">· Not saved yet</span></div>'
        f'<div style="{MONO}; line-height: 21px">{yours_lines}</div></div>'
        f'<div style="flex: 1; min-width: 0; padding: 8px 0; border-left: 1px solid var(--line)">'
        f'<div style="padding: 0 14px 6px; {SMALL}"><strong>On disk now</strong> <span style="{MUT}">· Changed 1 min ago</span></div>'
        f'<div style="{MONO}; line-height: 21px">{disk_lines}</div></div>'
        f'</div>'
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 9px 14px; border-top: 1px solid var(--line); '
        f'background: var(--well); --ko: var(--well)">'
        f'<span style="flex: 1; {SMALL}; {MUT}">Nothing is written to disk yet.</span>'
        f'{dp.answers("Keep yours", "Take the file’s", "Keep both")}</div></div>'
    )
    bot_rows = wb.typed(df.CODE[12:], {})
    body = wb.area(
        wb.filehead(p, df.TEXT, right=right, about=unsaved),
        banner,
        wb.sheet_(top_rows + conflict_card + bot_rows, df.TEXT),
        wb.savebar(p, f'{p.ic("check", 15)}Both texts stay here until you pick and press ⌘S.', "Your draft survives a closed app."),
    )
    return df.frame(
        "Both changed a file",
        p,
        df.crumbs(p, "Folders", df.NAME, df.IN, df.TEXT, right=df.acts(p, "Show in Finder")),
        df.parts(p, False, df.folders(p, df.TEXT, True), body),
        False,
        mode,
    )


def DocsFileVersions():
    """Versions at a non-note file (count-words.js), also reached from 'Look' in What Nonlinear changed here."""
    p = Page()
    vers = [
        ("Now", "On disk · Today, 3:04 PM"),
        ("Today, 2:51 PM", "Before you added least"),
        ("November 30", "Before you changed folder to Daily"),
        ("November 18", "First copy Nonlinear kept"),
    ]
    def vrow(i, when, what):
        on = i == 1
        bg = "background: var(--sel); --ko: var(--sel)" if on else "background: none"
        return (
            f'<li><button {"aria-current=\"true\" " if on else ""}style="display: block; width: 100%; box-sizing: border-box; '
            f'padding: 9px 10px 10px; border: 0; border-radius: 7px; text-align: left; line-height: 1.4; {bg}">'
            f'<span style="font-weight: 600">{when}</span><br><span style="{SMALL}; {MUT}">{what}</span></button></li>'
        )
    vlist = (
        f'<section aria-label="Versions" style="--ko: var(--panel); flex: 0 0 228px; box-sizing: border-box; '
        f'padding: 14px 10px; border-right: 1px solid var(--line); display: flex; flex-direction: column">'
        f'<a href="DocsFolderText.dc.html" style="display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 8px; font-weight: 500; {MUT}">'
        f'<span style="display: flex; transform: rotate(180deg)">{p.ic("chevron", 13)}</span>{df.TEXT}</a>'
        f'<h2 style="margin: 10px 0 3px; padding: 0 10px; font-size: 15px; font-weight: 700">Versions</h2>'
        f'<p style="margin: 0 0 10px; padding: 0 10px; {SMALL}; {MUT}">Kept before each change Nonlinear saved.</p>'
        f'<ul style="{UL}; display: flex; flex-direction: column; gap: 2px">{"".join(vrow(i, *v) for i, v in enumerate(vers))}</ul>'
        f'<a href="DocsFolderBack.dc.html" style="margin-top: auto; padding: 10px 10px 2px; {SMALL}; font-weight: 600; color: var(--acc)">All changes in {df.NAME}</a>'
        f'</section>'
    )
    diff_src = """ // How many words does each note have?
 import { readdir, readFile } from "node:fs/promises"
 
 const folder = "Daily"
+const least = 200
 
 for (const name of await readdir(folder)) {
   const text = await readFile(folder + "/" + name, "utf8")
   const words = text.split(" ").length
-  console.log(name, words)
+  if (words >= least) {
+    console.log(name, words)
+  }
 }"""
    left_code, right_code = wb.beside(wb.lines(diff_src, 1, 1))
    slim_gutter = lambda s: s.replace("width: 36px; box-sizing: border-box; padding-right: 9px", "width: 24px; box-sizing: border-box; padding-right: 6px").replace("width: 17px; font-weight: 700", "width: 13px; font-weight: 700")
    left_code, right_code = slim_gutter(left_code), slim_gutter(right_code)
    cap = lambda t, s, btn="": (
        f'<div style="flex: none; display: flex; align-items: center; gap: 10px; min-height: 58px; box-sizing: border-box; '
        f'padding: 8px 16px; border-bottom: 1px solid var(--line)">'
        f'<span style="flex: 1; min-width: 0; line-height: 1.35"><strong>{t}</strong><br>'
        f'<span style="{SMALL}; {MUT}">{s}</span></span>{btn}</div>'
    )
    put_back = f'<button style="{PRIM}; height: 32px">{p.ic("undo", 15)}Put this one back</button>'
    col_l = f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column">{cap("Today, 2:51 PM", "Before you added least", put_back)}{wb.sheet_(left_code, "Older version")}</div>'
    col_r = f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; border-left: 1px solid var(--line)">{cap("Now", "On disk · 4 new, 1 gone")}{wb.sheet_(right_code, "Current file")}</div>'
    foot = wb.savebar(
        p,
        f'{p.ic("check", 15)}Putting an older version back keeps today’s copy first, so you can always undo it.',
        "Green (+) is new. Red (−) is gone.",
    )
    body = wb.area(wb.across(col_l, col_r), foot)
    return df.frame(
        "Versions of a file",
        p,
        df.crumbs(p, "Folders", df.NAME, df.IN, df.TEXT, "Versions", right=df.acts(p, "Show in Finder")),
        wb.across(vlist, body),
    )


def DocsPasswords():
    """Opened keys.env with 'Close it' and 'Change it…' asking the 3-choice question before editing."""
    p = Page()
    right = (
        f'<button style="{SEC}; height: 30px">Close it</button>'
        f'<button aria-expanded="true" style="{SEC}; height: 30px; border-color: var(--acc); background: var(--sel); --ko: var(--sel)">Change it…</button>'
    )
    fhead = (
        f'<div style="flex: none; display: flex; align-items: center; gap: 10px; min-height: 48px; box-sizing: border-box; '
        f'padding: 0 14px 0 16px; border-bottom: 1px solid var(--line)">'
        f'{p.ic("key", 18)}<h2 style="margin: 0; font-size: 15px; font-weight: 700">{df.KEYS}</h2>'
        f'<span style="{SMALL}; {MUT}">May hold passwords · Read-only until you choose below</span>'
        f'<span style="flex: 1"></span>{right}</div>'
    )
    ask = (
        f'<div style="padding: 15px 18px 17px">'
        f'<h3 style="margin: 0; font-size: 15px; font-weight: 700">Change {df.KEYS}?</h3>'
        f'<p style="margin: 5px 0 13px; max-width: 72ch; font-size: 14px; line-height: 1.5">'
        f'Before Nonlinear changes a file, it normally keeps the old one so you can put it back. '
        f'For a file that may hold passwords, that old copy would stay in your backups.</p>'
        f'{dp.answers("Keep the old one, and change it", "Keep none, and change it", "Leave it as it is")}'
        f'</div>'
    )
    ask_wrap = f'<div style="flex: none; padding: 16px 20px 4px; background: var(--panel); --ko: var(--panel)">{dp.panel(ask, f"Change {df.KEYS}?")}</div>'
    sample_env = [
        (1, "# Local tool settings"),
        (2, "host=127.0.0.1"),
        (3, "port=8080"),
        (4, "sync_token=paste-your-token-here"),
        (5, "backup_word=change-this-before-use"),
    ]
    plain_rows = "".join(
        f'<span style="display: flex; height: 21px">'
        f'<span aria-hidden="true" style="flex: none; width: 36px; box-sizing: border-box; padding-right: 9px; text-align: right; {MUT}">{n}</span>'
        f'<span style="flex: none; width: 14px"></span>'
        f'<span style="flex: 1; min-width: 0; white-space: pre; {MUT if t.startswith("#") else ""}">{wb.esc(t)}</span></span>'
        for n, t in sample_env
    )
    body = wb.area(
        fhead,
        ask_wrap,
        wb.sheet_(plain_rows, df.KEYS, "border-top: 1px solid var(--line)"),
        wb.savebar(
            p,
            f'{p.ic("seal", 15)}Nothing of this file goes into drafts, search or logs. Unsaved changes stay only in this window’s memory.',
            "No agent sees it.",
        ),
    )
    return df.frame(
        "Changing a file that may hold passwords",
        p,
        df.crumbs(p, "Folders", df.NAME, df.IN, df.KEYS, right=df.acts(p, "Show in Finder")),
        df.parts(p, False, df.folders(p, df.KEYS, True), body),
    )


def DocsFolderStates():
    """Six Docs & folders states: new/rename file, trash & Look on trashed, agents' password switch & More options, password notices, Docs home Folders & Filter, table sort/rows/multi-cell selection."""
    p = Page()

    # 1. Making a new file (name collision) & renaming a file (links note)
    new_file = subbox(
        f'<p style="margin: 0 0 7px; font-size: 14px; font-weight: 700">New file in {df.IN}</p>'
        f'<div style="display: flex; gap: 7px">'
        f'<span role="textbox" style="flex: 1; height: 32px; box-sizing: border-box; padding: 5px 10px; border: 1.5px solid var(--prog); border-radius: 7px; background: var(--panel); line-height: 20px">costs.csv{CARET}</span>'
        f'<button aria-disabled="true" style="{PRIM}; height: 32px; opacity: .42">Create</button></div>'
        f'<p style="margin: 6px 0 0; {SMALL}; color: var(--prog); font-weight: 600">costs.csv is already in {df.IN}. Choose another name.</p>',
        pad="10px 12px",
    )
    ren_file = subbox(
        f'<p style="margin: 0 0 7px; font-size: 14px; font-weight: 700">Rename Colors.md</p>'
        f'<div style="display: flex; gap: 7px">'
        f'<span role="textbox" style="flex: 1; height: 32px; box-sizing: border-box; padding: 5px 10px; border: 1px solid var(--acc); border-radius: 7px; background: var(--panel); line-height: 20px">Palette.md</span>'
        f'<button style="{PRIM}; height: 32px">Rename</button></div>'
        f'<p style="margin: 6px 0 0; {SMALL}; {MUT}; line-height: 1.4">3 other notes link to Colors. Their links aren’t renamed.</p>',
        pad="10px 12px",
        extra="margin-top: 11px",
    )
    p1 = new_file + ren_file

    # 2. Moving a file to Mac's Trash & Look on a trashed file
    trash_f = subbox(
        f'<p style="margin: 0; font-size: 14px; font-weight: 700">Move {df.TEXT} to the Mac’s Trash?</p>'
        f'<p style="margin: 4px 0 10px; {SMALL}; line-height: 1.45; {MUT}">Nonlinear keeps a copy in “What Nonlinear changed here”, so you can put it back.</p>'
        f'{dp.answers("Move to Trash", "Cancel")}',
        pad="10px 12px",
    )
    look_trashed = subbox(
        f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px">'
        f'{p.ic("file", 16, MUT)}<span style="flex: 1; {B}">Old list</span>'
        f'<span style="{SMALL}; {MUT}">Trashed yesterday</span></div>'
        f'<p style="margin: 0 0 9px; padding: 7px 10px; border-radius: 7px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.45; {MUT}">'
        f'1. Check dark colors on Mac<br>2. Test notes saved from the phone</p>'
        f'<button style="{PRIM}; height: 30px; {SMALL}">{p.ic("undo", 14)}Put it back in {df.IN}</button>',
        pad="10px 12px",
        extra="margin-top: 11px",
    )
    p2 = trash_f + look_trashed

    # 3. Agents' switch for password files + folder More options
    pw_sw = subbox(
        f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px">'
        f'<span style="{SMALL}; {MUT}">When “They can read it” is chosen</span></div>'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 10px">'
        f'<span style="font-size: 14px; font-weight: 700; line-height: 1.3">They see files that may hold passwords, too</span>'
        f'<span style="flex: none">{switch(False, "Off")}</span></div>'
        f'<p style="margin: 6px 0 0; {SMALL}; line-height: 1.4; {MUT}">Off at first. Turn this on only if no file here holds keys or passwords. What an agent reads goes to its company.</p>',
        pad="10px 12px",
    )
    f_more = (
        f'<div style="margin-top: 10px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{fold(p, "More options", 2, "", open_=True).replace("min-height: 43px", "min-height: 34px")}'
        f'<div style="padding: 8px 12px 10px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 8px">'
        f'<div style="display: flex; align-items: center; justify-content: space-between"><span style="{SMALL}; {B}">Project</span><span style="display: inline-flex; align-items: center; gap: 4px; {SMALL}; {MUT}">None{DOWN(p, 10)}</span></div>'
        f'<div style="display: flex; align-items: center; justify-content: space-between"><span style="{SMALL}; {B}">Hidden files</span>{rad(p, "Hidden files", "Hide", "Hide", "Show", pad=10)}</div>'
        f'</div></div>'
    )
    p3 = pw_sw + f_more

    # 4. Password file notices: "You were writing here" & "Agents can see this file"
    pw_unsaved = subbox(
        f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 5px">'
        f'{p.ic("key", 16, "color: var(--acc)")}<span style="font-size: 14px; font-weight: 700">You were writing here</span></div>'
        f'<p style="margin: 0 0 10px; {SMALL}; line-height: 1.45; {MUT}">You left unsaved changes in {df.KEYS} in this window. None of the words are shown here.</p>'
        f'{dp.answers("Go on writing", "Throw it away")}',
        pad="11px 13px",
    )
    pw_agents = (
        f'<div role="status" style="margin-top: 11px; display: flex; gap: 9px; padding: 11px 13px; border: 1.5px solid var(--prog); '
        f'border-radius: 9px; background: var(--card); --ko: var(--card); line-height: 1.45">'
        f'{p.ic("key", 17, "color: var(--prog); margin-top: 2px")}'
        f'<div style="flex: 1; min-width: 0"><span style="font-size: 14px; font-weight: 700">Agents can see this file</span><br>'
        f'<span style="{SMALL}; {MUT}">You allowed password files in {df.NAME}. Change this in folder settings.</span></div></div>'
    )
    p4 = pw_unsaved + pw_agents

    # 5. Docs home: Folders on this Mac + Filter popover
    fcard_ = lambda name, sub, away=False: (
        f'<div style="flex: 1; min-width: 0; padding: 9px 11px; border: 1px solid var(--line); border-radius: 8px; '
        f'background: var(--card); --ko: var(--card); line-height: 1.35">'
        f'<div style="display: flex; align-items: center; gap: 7px; font-weight: 700">{p.ic("folder", 15, MUT if away else "color: var(--acc)")}<span>{name}</span></div>'
        f'<span style="{SMALL}; {MUT}">{sub}</span></div>'
    )
    docs_folders = (
        f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px">'
        f'<span style="{SMALL}; font-weight: 700">Folders on this Mac</span>'
        f'<button style="border: 0; padding: 0; background: none; {SMALL}; font-weight: 600; color: var(--acc)">Add a folder…</button></div>'
        f'<div style="display: flex; gap: 8px; margin-bottom: 11px">'
        f'{fcard_("Notes", "148 notes")}{fcard_("Old notes", "Disk away", True)}</div>'
    )
    flt = (
        f'<div style="{POP}; box-shadow: none; padding: 8px 10px">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 7px">'
        f'<span style="{SMALL}; font-weight: 700">Filter Docs</span>'
        f'<button style="border: 0; padding: 0; background: none; {SMALL}; font-weight: 600; color: var(--acc)">Clear</button></div>'
        f'<div style="display: grid; grid-template-columns: 76px 1fr; gap: 6px 8px; align-items: center; {SMALL}">'
        f'<span style="{MUT}">Project</span><span style="display: inline-flex; align-items: center; gap: 4px; {B}">Claims and status{DOWN(p, 10)}</span>'
        f'<span style="{MUT}">Owner</span><span style="display: inline-flex; align-items: center; gap: 4px">Anyone{DOWN(p, 10)}</span>'
        f'<span style="{MUT}">Checked</span><span style="display: inline-flex; align-items: center; gap: 4px; color: var(--prog); font-weight: 600">Needs a fresh look{DOWN(p, 10)}</span>'
        f'<span style="{MUT}">Kind</span><span style="display: inline-flex; align-items: center; gap: 4px">Pages and files{DOWN(p, 10)}</span></div></div>'
    )
    p5 = docs_folders + flt

    # 6. Table: column sort menu, row/col actions & 3x2 multi-cell selection
    td_s = "height: 26px; padding: 0 8px; border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); text-align: left; font-size: 13px; white-space: nowrap"
    sel_s = "background: var(--soft); --ko: var(--soft); font-weight: 600"
    mini_tbl = (
        f'<div style="border: 1px solid var(--line); border-radius: 8px; overflow: hidden; background: var(--card); --ko: var(--card)">'
        f'<table style="width: 100%; border-collapse: separate; border-spacing: 0">'
        f'<tr style="background: var(--well); --ko: var(--well)"><th style="{td_s}; font-weight: 700"><span style="display: inline-flex; align-items: center; gap: 4px">What{DOWN(p, 9)}</span></th><th style="{td_s}; font-weight: 600">Cost</th><th style="{td_s}; border-right: 0; font-weight: 600">Often</th></tr>'
        f'<tr><td style="{td_s}; {sel_s}; box-shadow: inset 2px 2px 0 var(--acc)">Coffee</td><td style="{td_s}; {sel_s}; box-shadow: inset -2px 2px 0 var(--acc)">28</td><td style="{td_s}; border-right: 0">Each month</td></tr>'
        f'<tr><td style="{td_s}; {sel_s}; box-shadow: inset 2px 0 0 var(--acc)">Internet</td><td style="{td_s}; {sel_s}; box-shadow: inset -2px 0 0 var(--acc)">45</td><td style="{td_s}; border-right: 0">Each month</td></tr>'
        f'<tr><td style="{td_s}; border-bottom: 0; {sel_s}; box-shadow: inset 2px -2px 0 var(--acc)">Phone</td><td style="{td_s}; border-bottom: 0; {sel_s}; box-shadow: inset -2px -2px 0 var(--acc)">20</td><td style="{td_s}; border-right: 0; border-bottom: 0">Each month</td></tr>'
        f'</table>'
        f'<div style="padding: 5px 9px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; {MUT}">6 cells selected · {kbd("⌘C")} copies them</div></div>'
    )
    tmenu = (
        f'<div style="{POP}; box-shadow: none; padding: 5px; margin-top: 9px">'
        f'<div style="display: flex; gap: 6px">'
        f'<div style="flex: 1">{menuline("", "Sort A to Z", p.ic("check", 13, "color: var(--acc)"), True, "min-height: 28px; padding: 2px 7px; gap: 0")}'
        f'{menuline("", "Sort Z to A", extra="min-height: 28px; padding: 2px 7px; gap: 0")}</div>'
        f'<span style="width: 1px; background: var(--line)"></span>'
        f'<div style="flex: 1">{menuline("", "Add column right", extra="min-height: 28px; padding: 2px 7px; gap: 0")}'
        f'{menuline("", "Add row below", extra="min-height: 28px; padding: 2px 7px; gap: 0")}'
        f'{menuline("", "Remove column", extra="min-height: 28px; padding: 2px 7px; gap: 0")}</div></div>'
        f'<p style="margin: 5px 7px 2px; {SMALL}; line-height: 1.35; {MUT}">Sorts only what is shown here. The file stays in its own order.</p></div>'
    )
    p6 = mini_tbl + tmenu

    panels = [
        ("New file & Rename", "name checks and links", p1),
        ("Trash a file & Look", "Mac’s Trash, way back kept", p2),
        ("Password switch & options", "when agents read a folder", p3),
        ("Password file notices", "unsaved words & agent access", p4),
        ("Docs home: Folders & Filter", "reaching Mac folders", p5),
        ("Table: sort & selection", "costs.csv", p6),
    ]
    return wide_sheet(p, "Docs and folders: more states", "Docs and folders: more states", panels, 3, 890)


# ================================================================
# Export rows for build.py (set held2)
# ================================================================

HT = [
    [
        ("RoomUnread", "Room: unread divider, search and answering below a message", RoomUnread, False),
        ("RoomMessageStates", "Rooms and the crew: settling, trashing, read count, outside decision, menu and notices", RoomMessageStates, (1440, 880)),
        ("RoomSwitchSmall", "Switching rooms, smallest window", RoomSwitchSmall, True),
        ("RoomUnreadDark", "Room: unread divider, search and answering, dark", lambda: RoomUnread("Dark"), False),
    ],
    [
        ("LeadMainMerge", "Merging while the main branch fails", LeadMainMerge, False),
        ("LeadStopping", "Stopping everything, with one agent still working", LeadStopping, False),
        ("LeadYesChanged", "The yes frame after a change, with two repositories", LeadYesChanged, False),
        ("LeadStates", "The orchestrator: options, changes, replies, piece menu, empty and loading", LeadStates, (1440, 890)),
        ("LeadFailedButtonsSmall", "Three tries with Pause and Stop everything, smallest window", LeadFailedButtonsSmall, True),
        ("LeadMainMergeDark", "Merging while the main branch fails, dark", lambda: LeadMainMerge("Dark"), False),
    ],
    [
        ("PageMove", "Moving a page in the tree", PageMove, False),
        ("PageShare", "Share a page: Your agents and Other people", PageShare, False),
        ("DocsFileBoth", "Both changed a file", DocsFileBoth, False),
        ("DocsFileVersions", "Versions of a file", DocsFileVersions, False),
        ("DocsPasswords", "Changing a file that may hold passwords", DocsPasswords, False),
        ("DocsFolderStates", "Docs and folders: new, rename, trash, password switch, Filter and table", DocsFolderStates, (1440, 890)),
        ("DocsListSmall", "Pages list button and drawer, smallest window", DocsListSmall, True),
        ("DocsFileBothDark", "Both changed a file, dark", lambda: DocsFileBoth("Dark"), False),
    ],
]
HT = [[(name, title_, _held2_told(newest(draw)), small_) for name, title_, draw, small_ in r] for r in HT]
