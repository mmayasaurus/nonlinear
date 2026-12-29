"""Stage 13, Part 3: the big setup, second half, and what comes after it (set setup2).
What is new after an update, the practice project on the board and how it is put away,
the four pages of the basics with the made-up job at three moments (Chapter 3 is already
SetupChapterTry in setup_walk.py), "If something goes wrong" and "What leaves this Mac",
the generalized page before a question of the Mac's (MAC_ASKS), "How am I set up?" with
one of each state, "I have Nonlinear on another Mac already" and the other board in its
window, and a word in setup with its "i" open."""
import re
from kit import *
from accounts import MONO, QUIET, footer, title
from accounts_more import CODEX, LINK, ONE, TWO, gauge, swap
from board import chip, col
from chats import SMALL, UL, purpose, ring
from daily import CARET, DOWN, boardbody, page, strip, switch
from gets_there import CF_ADDR, pill, rad
from more import half
from needs_you import TICKS, realtick
from release import nl_icon
from rest import ONBAR, bar, under
from routing import B, INFO, card, column, far, flip, fold, info, named, told
from screens import MUT
from settings_list import _fold_row, settings_frame
from setup import box
from setup_walk import (
    SETUP_INFO,
    _rail_for_chapter,
    back_link,
    chapter_rail,
    chapter_shell,
    depth_switch,
    sec_heading,
    setup_sheet,
)
from walks import prog_pill, stuck_pill, walk_footer

# Today is Friday, December 18, 2026 (middle of December). All dates match that calendar.
SETUP_REST_INFO = {
    **SETUP_INFO,
    "Worktree": "A separate folder on this Mac where one agent works on its own branch, so two agents don’t overwrite each other’s files.",
    "Checks": "Automated tests or builds that run on your pull request at GitHub before it is merged.",
}
assert all(len(t) <= 240 for t in SETUP_REST_INFO.values()), [k for k, t in SETUP_REST_INFO.items() if len(t) > 240]

def _setup_rest_told(draw_fn):
    """Adds SETUP_REST_INFO only while this file's drawings render, keeping INFO numbering untouched elsewhere."""
    def run():
        added = [k for k in SETUP_REST_INFO if k not in INFO]
        INFO.update({k: SETUP_REST_INFO[k] for k in added})
        try:
            return draw_fn()
        finally:
            for k in added:
                del INFO[k]
    return newest(told(run))

def _agent_badge(code, size=22):
    """Neutral square badge for made-up Agent one (A1) and Agent two (A2), distinct from real crew portraits."""
    rad_px = round(size * 0.3)
    return (
        f'<span aria-hidden="true" style="flex: none; width: {size}px; height: {size}px; border-radius: {rad_px}px; '
        f'display: grid; place-items: center; background: var(--soft); --ko: var(--soft); '
        f'border: 1px solid var(--acc); color: var(--acc); font-size: 13px; font-weight: 700; line-height: 1">{code}</span>'
    )

def _basics_rail(p, current_idx, small=False):
    """Left rail for the four pages of The basics (page 3 links straight to SetupChapterTry)."""
    items = [
        ("you", "You, and how it looks", "BasicsYou.dc.html"),
        ("ai", "AI accounts", "BasicsAccounts.dc.html"),
        ("may", "What your agents may do", "SetupChapterTry.dc.html"),
        ("job", "Your first job", "BasicsJobWrite.dc.html"),
    ]
    rows = []
    for i, (cid, label, href) in enumerate(items):
        st = "done" if i < current_idx else "current" if i == current_idx else "todo"
        rows.append((cid, label, st, href))
    return chapter_rail(
        p,
        [("The basics", rows)],
        items[current_idx][0],
        foot_link=("All chapters", "SetupChapters.dc.html", "21"),
        foot_note="More chapters wait under Later once the basics are done.",
        small=small,
    )

def _useful_rail(p, current_id, small=False):
    """Left rail for Useful chapters ("If something goes wrong", "How work is done", "What leaves this Mac", "What the Mac asks")."""
    if current_id in ("wrong", "work", "leaves"):
        basics = [
            ("you", "You, and how it looks", "done", "BasicsYou.dc.html"),
            ("ai", "AI accounts", "done", "BasicsAccounts.dc.html"),
            ("may", "What your agents may do", "done", "SetupChapterTry.dc.html"),
            ("job", "Your first job", "done", "BasicsJobWrite.dc.html"),
        ]
        order = ["backups", "wrong", "tells", "github", "work", "tools", "phone", "leaves"]
        cur_pos = order.index(current_id)
        meta_rows = [
            ("backups", "Backups", "later", "SetupChapters.dc.html"),
            ("wrong", "If something goes wrong", "SetupIfWrong.dc.html"),
            ("tells", "What it tells you", "SetupChapter.dc.html"),
            ("github", "Projects and GitHub", "SetupChapterMissing.dc.html"),
            ("work", "How work is done", "SetupWordInfo.dc.html"),
            ("tools", "Tools and skills", "ToolsUpdated.dc.html"),
            ("phone", "Your phone", "WalkBefore.dc.html"),
            ("leaves", "What leaves this Mac", "SetupLeaves.dc.html"),
        ]
        useful = []
        for idx, entry in enumerate(meta_rows):
            if len(entry) == 4:
                useful.append(entry)
                continue
            cid, label, href = entry
            if cid == current_id:
                st = "current"
            elif idx < cur_pos:
                if current_id == "leaves":
                    st = "done"
                else:
                    st = "later" if cid in ("github", "phone") else "done"
            else:
                st = "todo"
            useful.append((cid, label, st, href))
        later_n = sum(1 for _, _, st, _ in useful if st == "later")
        return chapter_rail(
            p,
            [("The basics", basics), ("Useful", useful)],
            current_id,
            foot_link=("All chapters", "SetupChapters.dc.html", f"{later_n} later"),
            foot_note="Changes save right away.",
            small=small,
        )
    return _rail_for_chapter(p, current_id, small)

def _job_stepper(p, step_idx, small=False):
    """Horizontal 4-step strip across the three moments of Your first job."""
    steps_list = [
        (1, "Write and give", "BasicsJobWrite.dc.html"),
        (2, "Answer question", "BasicsJobAsk.dc.html"),
        (3, "Check and done", "BasicsJobCheck.dc.html"),
        (4, "Do the same with yours", ""),
    ]
    parts = []
    for i, (num, label, href) in enumerate(steps_list):
        done = i < step_idx
        cur = i == step_idx
        if done:
            dot = p.st("done", 16)
            txt = f"color: var(--ink); font-weight: 500"
        elif cur:
            dot = (
                f'<span aria-hidden="true" style="flex: none; width: 18px; height: 18px; border-radius: 9px; '
                f'background: var(--acc); color: var(--onacc); display: grid; place-items: center; {SMALL}; font-weight: 700">{num}</span>'
            )
            txt = "color: var(--acc); font-weight: 700"
        else:
            dot = (
                f'<span aria-hidden="true" style="flex: none; width: 18px; height: 18px; border-radius: 9px; '
                f'border: 1px solid var(--line); background: var(--card); color: var(--mut); display: grid; place-items: center; {SMALL}; font-weight: 600">{num}</span>'
            )
            txt = MUT
        tag = f'<a href="{href}"' if href and not cur else '<span'
        end_tag = '</a>' if href and not cur else '</span>'
        parts.append(
            f'{tag}{" aria-current=\"step\"" if cur else ""} style="display: inline-flex; align-items: center; gap: 7px; '
            f'{SMALL}; {txt}; white-space: nowrap">{dot}<span>{label}</span>{end_tag}'
        )
    sep = f'<span aria-hidden="true" style="display: flex; {MUT}">{p.ic("chevron", 12)}</span>'
    return (
        f'<nav aria-label="Steps of your first job" style="display: flex; align-items: center; flex-wrap: wrap; '
        f'gap: 6px {10 if small else 12}px; margin-bottom: {10 if small else 14}px; padding: {"7px 12px" if small else "9px 14px"}; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'{sep.join(parts)}</nav>'
    )

# ------------------------------------------------ 1. SetupNews: what is new after an update
def SetupNews():
    """Offered once and quietly after an update: shows only the 3 newly added settings in their chapters,
    with real controls, why each starts as it does, and flags a changed first setting."""
    p = Page()
    left = (
        f'<div style="display: flex; align-items: center; gap: 8px">{MARK}'
        f'<span style="font-size: 16px; font-weight: 700">New in Nonlinear 0.3.0</span>'
        f'{pill("3 new settings", "acc")}</div>'
    )
    right = f'<span style="{SMALL}; {MUT}">Updated December 17 · Offered once</span>'

    hero = (
        f'<div style="margin-bottom: 18px">'
        f'<h1 style="margin: 0; font-size: 25px; line-height: 1.2; font-weight: 700">What is new since your last setup</h1>'
        f'<p style="margin: 6px 0 0; font-size: 15px; line-height: 1.5; max-width: 72ch; {MUT}; text-wrap: pretty">'
        f'Nonlinear compares your settings with what 0.3.0 added and shows only what is new. Everything already works as it is.</p>'
        f'</div>'
    )

    def grp(name, first=False):
        return (
            f'<li style="padding: 6px 16px; {"" if first else "border-top: 1px solid var(--line); "}'
            f'background: var(--well); --ko: var(--well); {SMALL}; font-weight: 600; {MUT}">{name}</li>'
        )

    def setting_row(title_html, sub, ctrl, extra=""):
        ex = f'<span style="display: block; margin-top: 3px; {SMALL}; color: var(--ink); font-weight: 500">{extra}</span>' if extra else ""
        return (
            f'<li style="display: flex; align-items: center; gap: 16px; padding: 13px 16px 14px; border-top: 1px solid var(--line)">'
            f'<div style="flex: 1; min-width: 0; line-height: 1.44">'
            f'<div style="display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; font-size: 15px; font-weight: 700">{title_html}</div>'
            f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}; max-width: 62ch; text-wrap: pretty">{sub}</span>'
            f'{ex}</div>'
            f'<span style="flex: none">{ctrl}</span></li>'
        )

    rows = [
        grp("Projects and GitHub", True),
        setting_row(
            f'<span>Finished worktrees</span>{info("Worktree")}{pill("At first: I tick them", "well")}',
            "Move clean, merged worktrees to the Mac’s Trash after 24 hours, or keep ticking them yourself.",
            rad(p, "Finished worktrees", "I tick them", "I tick them", "Clear by themselves", pad=10),
        ),
        grp("What it tells you"),
        setting_row(
            f'<span>Notices at night (phone)</span>{pill("At first: Off", "well")}',
            "Quiets phone notices while you sleep, following your phone’s clock.",
            rad(p, "Notices at night", "Off", "Off", "10 PM to 7 AM", "Other…", pad=9),
        ),
        grp("How work is done"),
        setting_row(
            f'<span>Show how long an issue has waited</span>{pill("First setting changed", "acc")}',
            "Shows a quiet clock beside each issue in the list and on cards. Off before 0.3.0; now on at first for new projects.",
            f'<span style="margin-right: -6px">{flip(True, "Show how long an issue has waited")}</span>',
            "Your existing projects keep what you already set. This change counts for new projects only.",
        ),
    ]
    news_card = card(rows, "New settings in Nonlinear 0.3.0")

    note = (
        f'<div style="margin-top: 14px; display: flex; align-items: center; gap: 10px; padding: 11px 15px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well); {SMALL}; {MUT}">'
        f'{p.ic("check", 16, "color: var(--done)")}'
        f'<span style="flex: 1; min-width: 0; display: inline-flex; align-items: center; flex-wrap: wrap; gap: 5px">'
        f'<span>All 39 settings from before stay as you set them. Press</span>{kbd("⌘", "Z")}<span>to undo any single change.</span></span>'
        f'<a href="VersionNew.dc.html" style="{LINK}; {SMALL}">Full 0.3.0 notes</a></div>'
    )

    foot = walk_footer(
        f'<a href="SetupChapters.dc.html" style="{SEC}; height: 34px">Open all chapters</a>',
        "Offered once quietly after an update.",
        f'<div style="display: flex; align-items: center; gap: 8px">'
        f'<a href="FlagsBoard.dc.html" style="{SEC}; height: 34px">Leave as at first</a>'
        f'<a href="FlagsBoard.dc.html" style="{PRIM}; height: 34px; padding: 0 18px">Done</a></div>',
        wide=860,
    )
    body = setup_sheet(p, left, right, hero + news_card + note, foot, wide=860, pad="34px 36px 0")
    return page("Setup: what is new after an update", p, body)

# ------------------------------------------------ 2 & 3. PracticeBoard (+ Small, + Dark) & PracticePutAway
# Twelve made-up issues in Practice (TRY-1..TRY-12): every status, a question, a check with proof,
# a stuck one, two that block each other, comments, and only Agent one / Agent two (Made up).
PRACTICE_ISS = {
    1: ("todo", "high", "Add keyboard hint to empty board"),
    2: ("todo", "medium", "Write welcome note for new projects"),
    3: ("todo", "low", "Show saved filter count on list"),
    4: ("progress", "high", "Check empty titles before saving"),
    5: ("progress", "urgent", "Import sample dates without shifting"),
    6: ("progress", "medium", "Keep scroll position after closing"),
    7: ("review", "medium", "Highlight active column on drag"),
    8: ("review", "low", "Keep draft title after Esc"),
    9: ("merged", "high", "Undo a moved card on the board"),
    10: ("done", "medium", "Pick a theme from Preferences"),
    11: ("done", "low", "Close command menu with Esc"),
    12: ("todo", "medium", "Export practice issues as Markdown"),
}
assert len(PRACTICE_ISS) == 12

def _practice_who(code, name, state, color="--mut", weight=400):
    return (
        f'<span style="display: flex; align-items: center; gap: 7px; font-size: 13px; min-width: 0">'
        f'{_agent_badge(code, 22)}<span style="font-weight: 600; white-space: nowrap">{name}</span>'
        f'<span style="color: var({color}); font-weight: {weight}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{state}</span></span>'
    )

def _practice_card(p, n, rows, stuck=False, small=False):
    _, pr, title_t = PRACTICE_ISS[n]
    edge = "border: 1px solid var(--stuck)" if stuck else "border: 1px solid var(--line)"
    pad = "8px 10px 9px" if small else "10px 12px 11px"
    gap = "6px" if small else "8px"
    return (
        f'<a role="link" tabindex="0" style="--ko: var(--card); display: flex; flex-direction: column; gap: {gap}; '
        f'padding: {pad}; {edge}; border-radius: 8px; background: var(--card)">'
        f'<span style="display: flex; align-items: center; justify-content: space-between; font-size: 13px; {MUT}">TRY-{n}{p.pri(pr)}</span>'
        f'<span style="font-size: {14 if small else 15}px; font-weight: 600; line-height: 1.28; text-wrap: pretty">{title_t}</span>'
        f'{"".join(rows)}</a>'
    )

def _practice_board_inner(p, small=False):
    """Builds Practice as a window and database of its own with its full-width top bar and 12 made-up issues."""
    side = sidebar(p, "board", small)
    if small:
        side = side.replace("flex-direction: column; gap: 14px", "flex-direction: column; gap: 6px", 1)
    side = swap(
        side,
        'font-size: 16px; font-weight: 700">Nonlinear<',
        'font-size: 16px; font-weight: 700">Practice<',
    )
    proj_pat = re.compile(r'<p style="[^"]*">Projects</p>.*?</div>', re.S)
    row_h = "26px" if small else "32px"
    prac_proj = (
        f'<p style="margin: 0; padding: 0 10px 6px; font-size: 13px; font-weight: 500; color: var(--mut)">Projects</p>'
        f'<a href="PracticeBoard.dc.html" aria-current="page" style="display: flex; align-items: center; gap: 10px; height: {row_h}; '
        f'padding: 0 10px; border-radius: 7px; background: var(--sel); --ko: var(--sel); font-weight: 600">'
        f'{wave("--acc", 18)}<span style="flex: 1">Practice</span>'
        f'<span style="{SMALL}; font-weight: 600; color: var(--acc)">Made up</span></a></div>'
    )
    side, n_rep = proj_pat.subn(prac_proj, side, count=1)
    assert n_rep == 1
    # Replace real crew in Practice's own window with made-up Agent one & Agent two
    crew_pat = re.compile(
        r'<div style="display: flex; flex-direction: column; gap: 2px"><p style="[^"]*">On shift now</p>.*?</div>\n<div style="margin-top: auto',
        re.S,
    )
    if small:
        made_crew = (
            f'<div style="display: flex; flex-direction: column; gap: 2px">'
            f'<p style="margin: 0; padding: 0 10px 6px; font-size: 13px; font-weight: 500; color: var(--mut)">Made-up agents</p>'
            f'<div style="display: flex; align-items: center; gap: 10px; height: 26px; padding: 0 10px">'
            f'{_agent_badge("A1", 22)}{_agent_badge("A2", 22)}<span style="{SMALL}; {MUT}">Off</span></div></div>\n'
            f'<div style="margin-top: auto'
        )
    else:
        made_row = lambda code, name: (
            f'<span style="display: flex; align-items: center; gap: 10px; height: {row_h}; padding: 0 10px">'
            f'{_agent_badge(code, 20)}<span style="flex: 1">{name}</span>'
            f'<span style="font-size: 13px; color: var(--mut)">Made up</span></span>'
        )
        made_crew = (
            f'<div style="display: flex; flex-direction: column; gap: 2px">'
            f'<p style="margin: 0; padding: 0 10px 6px; font-size: 13px; font-weight: 500; color: var(--mut)">Made-up agents</p>'
            f'{made_row("A1", "Agent one")}{made_row("A2", "Agent two")}</div>\n'
            f'<div style="margin-top: auto'
        )
    side, n_crew = crew_pat.subn(made_crew, side, count=1)
    assert n_crew == 1

    # Full-width top bar of Practice's own window (same hand as BarPractice and OtherMacBoard)
    bar_text = (
        "Filled with 12 made-up issues · Agents: Off"
        if small else
        "Filled with 12 made-up issues · Agents: Off · Your real board never notices."
    )
    acts = (
        f'<a href="PracticePutAway.dc.html" style="{ONBAR}">Throw it away…</a>'
        f'<button style="{ONBAR}">Close</button>'
    )
    top_bar = bar(p, "--rev", "shape", "Practice", bar_text, acts).replace(
        '<span style="flex: 1; min-width: 0">',
        '<span style="flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">',
        1,
    )

    # Project head for Practice (matching newest 5 tabs, with A1/A2 made-up badges instead of real crew)
    def tb(k, label, href):
        on = k == "issues"
        return (
            f'<a href="{href}" {"aria-current=\"page\"" if on else ""} style="display: inline-flex; align-items: center; '
            f'height: 30px; padding: 0 11px; border-radius: 7px; '
            f'{"background: var(--sel); font-weight: 600" if on else "color: var(--mut); font-weight: 500"}">{label}</a>'
        )
    tabs = [("issues", "Issues", "PracticeBoard.dc.html"), ("plan", "Plan", "PracticeBoard.dc.html"),
            ("room", "Room", "PracticeBoard.dc.html"), ("docs", "Pages", "PracticeBoard.dc.html"),
            ("settings", "Settings", "PracticeBoard.dc.html")]
    made_faces = (
        "" if small else
        f'<div aria-label="Made-up agents in Practice" style="display: flex; align-items: center; gap: 5px">'
        f'{_agent_badge("A1", 24)}{_agent_badge("A2", 24)}'
        f'<span style="{SMALL}; {MUT}; margin-left: 2px; white-space: nowrap">Made up</span></div>'
    )
    phead = (
        f'<header style="flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; '
        f'padding: {"9px 14px" if small else "11px 18px"}; border-bottom: 1px solid var(--line)">'
        f'<h1 style="margin: 0; display: inline-flex; align-items: center; gap: 8px; font-size: 17px; font-weight: 700">'
        f'<span>Practice</span>{pill("TRY", "well", "height: 22px")}</h1>'
        f'<div style="display: flex; gap: 2px">{"".join(tb(*t) for t in tabs)}</div>'
        f'<div style="margin-left: auto; display: flex; align-items: center; gap: 12px">{made_faces}'
        f'<button style="{PRIM}">{p.ic("plus", 16)}New issue</button></div></header>'
    )

    # Board columns: 4 + 3 + 2 + 1 + 2 = 12 made-up issues (TRY-1 waits on TRY-2)
    todo_cards = [
        _practice_card(p, 1, [flag(p, "blocked", "Blocked by TRY-2")], small=small),
        _practice_card(p, 2, [chip(p, "nobody", "Ready to start")], small=small),
        _practice_card(p, 3, [chip(p, "nobody", "Nobody yet")], small=small),
        _practice_card(p, 12, [chip(p, "file", "Try adding a file")], small=small),
    ]
    prog_cards = [
        _practice_card(p, 4, [_practice_who("A1", "Agent one", "Made up"), flag(p, "waiting", "Waiting on you")], small=small),
        _practice_card(p, 5, [_practice_who("A1", "Agent one", "Made up"), flag(p, "stuck", "Stuck")], stuck=True, small=small),
        _practice_card(p, 6, [_practice_who("A2", "Agent two", "Made up" if small else "Made up · 4 min")], small=small),
    ]
    rev_cards = [
        _practice_card(p, 7, [_practice_who("A2", "Agent two", "Made up"), chip(p, "comment", "2 comments")], small=small),
        _practice_card(p, 8, [_practice_who("A1", "Agent one", "Made up"), chip(p, "check", "Ready to check", "--done", 600)], small=small),
    ]
    chk_cards = [
        _practice_card(p, 9, [
            _practice_who("A1", "Agent one", "Made up"),
            flag(p, "check", "Needs your check"),
            chip(p, "proof", "Proof attached", "--merg", 600),
        ], small=small),
    ]
    def c_wrap(st, n, cs):
        h = col(p, st, n, cs).replace("min-width: 0;", "min-width: 0; overflow: hidden;", 1)
        return h.replace("gap: 8px; padding: 8px", "gap: 6px; padding: 7px", 1) if small else h
    cols = [
        c_wrap("todo", 4, todo_cards[:3] if small else todo_cards),
        c_wrap("progress", 3, prog_cards),
        c_wrap("review", 2, rev_cards),
        strip(p, "merged", 1) if small else c_wrap("merged", 1, chk_cards),
        strip(p, "done", 2),
    ]
    pad = 10 if small else 18
    board_area = f'<div style="flex: 1; min-height: 0; display: flex; align-items: stretch; gap: {6 if small else 10}px; padding: 0 {pad}px {pad}px">{"".join(cols)}</div>'
    return f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column">{top_bar}<div style="flex: 1; min-height: 0; display: flex; overflow: hidden">{side}{main(phead + viewbar(p, "board") + board_area)}</div></div>'

def PracticeBoard(small=False, mode="Light"):
    p = Page()
    return page("Practice on the board", p, _practice_board_inner(p, small), small, mode=mode)

def PracticePutAway():
    """Throwing Practice away: names issues the owner wrote there first with Move to a real team,
    notes no real agent works in it, and moves Practice’s folder to the Mac’s Trash."""
    p = Page()
    bg = _practice_board_inner(p, False)

    def own_row(first, num, title_t, when):
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        return (
            f'<li style="display: flex; align-items: center; gap: 11px; padding: 9px 14px{top_b}">'
            f'{realtick(p, True, f"Move {num} to a real team", 16)}'
            f'<span style="{SMALL}; {MUT}; white-space: nowrap">{num}</span>'
            f'<span style="flex: 1; min-width: 0; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title_t}</span>'
            f'<span style="{SMALL}; {MUT}; white-space: nowrap">{when}</span></li>'
        )
    dest_bar = (
        f'<li style="display: flex; align-items: center; gap: 10px; padding: 9px 14px; border-top: 1px solid var(--line); '
        f'background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="{B}">Move them to a real team</span>'
        f'<button aria-haspopup="listbox" style="{SEC}; height: 28px; padding: 0 9px 0 11px; {SMALL}; font-weight: 600">'
        f'NON · Nonlinear{DOWN(p, 11)}</button>'
        f'<span style="flex: 1"></span>'
        f'<span style="{MUT}">Unticked go to the Mac’s Trash with Practice.</span></li>'
    )
    own_sec = (
        f'<div>'
        f'<p style="margin: 0 0 7px; font-size: 14px; font-weight: 700">Issues you wrote here (2)</p>'
        + card([
            own_row(True, "TRY-13", "Try keyboard shortcuts on the board", "Written today"),
            own_row(False, "TRY-14", "Notes from my first setup", "Written today"),
            dest_bar,
        ], "Issues you wrote in Practice")
        + '</div>'
    )

    def fact_row(ic, strong_t, rest_t):
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 11px; line-height: 1.46">'
            f'<span style="display: flex; padding-top: 2px; {MUT}">{p.ic(ic, 17)}</span>'
            f'<span style="{SMALL}"><strong>{strong_t}</strong> {rest_t}</span></li>'
        )
    facts = (
        f'<ul style="{UL}; display: flex; flex-direction: column; gap: 8px; padding: 11px 14px; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'{fact_row("trash", "Practice’s folder goes to your Mac’s Trash.", "You can rescue it from there until you empty the Mac’s Trash. Your real board is untouched.")}'
        f'{fact_row("crew", "No real agent works in Practice.", "Agents may work in it, too is Off. Made-up Agent one and Agent two stop with it.")}'
        f'{fact_row("plus", "Open or fill Practice again any time", "under Preferences, General (made-up issues or a copy from Linear).")}'
        f'</ul>'
    )

    body = f'<div style="padding: 15px 20px 18px; display: flex; flex-direction: column; gap: 15px">{own_sec}{facts}</div>'
    d = dialog(
        "Throw Practice away?",
        620,
        title("Throw Practice away?", "Practice’s database folder goes to your Mac’s Trash. Keep anything you wrote yourself below.")
        + body
        + footer("Moves 2 issues to NON and sends Practice to Trash.", "Cancel", f'<button style="{PRIM}">Move 2 and throw it away</button>'),
    )
    return page("Throwing Practice away", p, bg + veil(d, 134), extra_css=TICKS)

# ------------------------------------------------ 4. BasicsYou: The basics, 1 of 4
def BasicsYou():
    """The basics, page 1 of 4: You, and how it looks. Optional name (without one, agents call you 'the owner'),
    plus Light or dark and picking a theme with a small live board preview."""
    p = Page()
    rail = _basics_rail(p, 0)

    top_row = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 16px">'
        f'<div style="min-width: 0">'
        f'<p style="margin: 0 0 3px; {SMALL}; font-weight: 600; {MUT}">Chapter 1 of 4 · The basics</p>'
        f'<h1 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">You, and how it looks</h1>'
        f'<p style="margin: 5px 0 0; font-size: 15px; line-height: 1.48; max-width: 66ch; {MUT}; text-wrap: pretty">'
        f'Tell your agents what to call you, or leave it empty. Pick a look if you like.</p>'
        f'</div>'
        f'{depth_switch(p, "Basics")}'
        f'</div>'
    )

    name_card = card([
        f'<li style="padding: 15px 18px 16px">'
        f'<div style="display: flex; align-items: flex-end; gap: 12px; flex-wrap: wrap">'
        f'<div style="flex: 0 0 320px; max-width: 100%">{box("you-name", "What should your agents call you?", "Fred", typing=True)}</div>'
        f'<button style="{SEC}; height: 40px">Leave empty</button>'
        f'</div>'
        f'<p style="margin: 8px 0 0; {SMALL}; line-height: 1.45; {MUT}">'
        f'Optional. Without a name, agents call you “the owner”. Saved under Preferences, Your profile.</p></li>'
    ], "Your name")

    # Theme picker + live mini-board preview
    names = [("Fleece", "fleece"), ("Black Sheep", "sheep"), ("Indigo", "indigo"), ("Madder", "madder")]
    tiles = "".join(
        f'<button aria-pressed="{"true" if k == "fleece" else "false"}" '
        f'style="padding: 0; border: 2px solid var(--{"acc" if k == "fleece" else "line"}); border-radius: 10px; '
        f'overflow: hidden; background: var(--card); text-align: left">'
        f'<span style="display: flex; height: 48px">{half(k + "-l")}{half(k + "-d")}</span>'
        f'<span style="display: flex; align-items: center; justify-content: space-between; height: 30px; padding: 0 9px; '
        f'{SMALL}; font-weight: 600; white-space: nowrap">'
        f'{n}{p.ic("check", 14, "color: var(--acc)") if k == "fleece" else ""}</span></button>'
        for n, k in names
    )

    # Small live preview of the real board wearing the theme tokens (real sample cards, no filler)
    def mini_card(num, title_t, status_t, col_var):
        return (
            f'<div style="display: flex; flex-direction: column; gap: 3px; padding: 7px 9px; border: 1px solid var(--line); '
            f'border-radius: 6px; background: var(--card); --ko: var(--card); line-height: 1.32">'
            f'<span style="{SMALL}; {MUT}">{num}</span>'
            f'<span style="{SMALL}; font-weight: 600; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title_t}</span>'
            f'<span style="{SMALL}; font-weight: 600; color: var({col_var})">{status_t}</span></div>'
        )
    mini_cols = "".join(
        f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; padding: 7px; border-radius: 7px; background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; align-items: center; gap: 6px; {SMALL}; font-weight: 600">{p.st(st, 14)}<span>{cname}</span></span>'
        f'{mini_card(num, title_t, st_t, cv)}</div>'
        for st, cname, num, title_t, st_t, cv in [
            ("todo", "To do", "TRY-1", "Add keyboard hint", "Blocked by TRY-2", "--mut"),
            ("progress", "In progress", "TRY-4", "Check empty titles", "Waiting on you", "--ask"),
            ("done", "Done", "TRY-10", "Pick a theme", "Finished", "--done"),
        ]
    )
    preview = (
        f'<div aria-label="Live preview of the board in Fleece" style="margin-top: 14px; padding: 10px 12px 12px; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--side); --ko: var(--side)">'
        f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px; {SMALL}; {MUT}">'
        f'{MARK.replace("width=" + chr(34) + "24" + chr(34) + " height=" + chr(34) + "24" + chr(34), "width=" + chr(34) + "16" + chr(34) + " height=" + chr(34) + "16" + chr(34))}'
        f'<strong style="color: var(--ink)">Board preview</strong><span>· Fleece, match this Mac</span></div>'
        f'<div style="display: flex; gap: 8px; padding: 8px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel)">'
        f'{mini_cols}</div></div>'
    )

    look_card = (
        f'<div style="margin-top: 14px">'
        + card([
            f'<li style="padding: 13px 18px; display: flex; align-items: center; gap: 12px">'
            f'<span style="flex: 1; font-size: 15px; font-weight: 700">Light or dark</span>'
            f'{rad(p, "Light or dark", "Match this Mac", "Light", "Dark", "Match this Mac", pad=10)}</li>',
            f'<li style="padding: 14px 18px 16px; border-top: 1px solid var(--line)">'
            f'<div style="display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 9px">'
            f'<span style="font-size: 15px; font-weight: 700">Theme</span>'
            f'<span style="{SMALL}; {MUT}">Pick one to see your board change.</span></div>'
            f'<div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px">{tiles}</div>'
            f'{preview}</li>',
            f'<li style="padding: 9px 18px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; {MUT}">'
            f'Fonts, own colors and icon sets wait in Useful, or under Preferences, Appearance.</li>',
        ], "How Nonlinear looks")
        + '</div>'
    )

    foot = walk_footer(
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<a href="SetupChapters.dc.html" style="{SEC}; height: 34px">Later</a>'
        f'<a href="SetupBegin.dc.html" style="{QUIET}; height: 34px">Back</a></div>',
        "Nothing here is required.",
        f'<a href="BasicsAccounts.dc.html" style="{PRIM}; height: 36px; padding: 0 18px">Next: AI accounts</a>',
        wide=800,
    )
    body = chapter_shell(rail, top_row + name_card + look_card, foot, wide=800, pad="24px 36px 0")
    return page("The basics, 1 of 4: You, and how it looks", p, body)

# ------------------------------------------------ 5. BasicsAccounts: The basics, 2 of 4
def BasicsAccounts():
    """The basics, page 2 of 4: AI accounts (one, or none). Shows what was found on this Mac,
    no company rule shown when careful choice stands, and Continue without an AI account (3 pages total)."""
    p = Page()
    rail = _basics_rail(p, 1)

    top_row = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 16px">'
        f'<div style="min-width: 0">'
        f'<p style="margin: 0 0 3px; {SMALL}; font-weight: 600; {MUT}">Chapter 2 of 4 · The basics</p>'
        f'<h1 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">AI accounts</h1>'
        f'<p style="margin: 5px 0 0; font-size: 15px; line-height: 1.48; max-width: 68ch; {MUT}; text-wrap: pretty">'
        f'Connect one AI account so agents can work for you, or continue with none. Nonlinear never sees your password.</p>'
        f'</div>'
        f'{depth_switch(p, "Basics")}'
        f'</div>'
    )

    def acct_row(first, mark, name, sub, right_html, extra=""):
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        ex = f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">{extra}</span>' if extra else ""
        return (
            f'<li style="display: flex; align-items: center; gap: 13px; padding: 13px 16px 14px{top_b}">'
            f'<span style="display: flex; flex: none">{mark}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<strong style="font-size: 15px">{name}</strong> '
            f'<span style="{SMALL}; {MUT}">· {sub}</span>{ex}</div>'
            f'{right_html}</li>'
        )

    claude_right = (
        f'<span style="display: inline-flex; align-items: center; gap: 10px; flex: none">'
        f'{gauge(62, "54px")}<span style="{SMALL}; {MUT}; font-variant-numeric: tabular-nums">62% of week</span>'
        f'{pill(p.ic("check", 13) + "Ready", "done")}</span>'
    )
    add_row = (
        f'<li style="border-top: 1px solid var(--line)">'
        f'<a href="AddCompany.dc.html" style="display: flex; align-items: center; gap: 11px; padding: 12px 16px; '
        f'font-weight: 600; color: var(--acc)">'
        f'{p.ic("plus", 17)}<span style="flex: 1">Add another AI company, API key or local model…</span>'
        f'<span style="{SMALL}; font-weight: 400; {MUT}">Claude, OpenAI, Gemini, GLM, Kimi, OpenRouter and more</span>'
        f'{far(p)}</a></li>'
    )
    accts_card = card([
        acct_row(True, p.st("done", 20), ONE, "Signed in with a plan", claude_right,
                 "Found on this Mac. Only uses your existing plan, never paid API keys."),
        acct_row(False, p.st("todo", 20), CODEX, "Installed on this Mac, not signed in yet",
                 f'<button style="{SEC}; height: 32px">Sign in…</button>',
                 "Opens OpenAI’s own sign-in in Codex."),
        add_row,
    ], "AI accounts found on this Mac")

    no_ai_card = (
        f'<section aria-label="Continue without an AI account" style="margin-top: 16px; padding: 15px 18px 16px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well); '
        f'display: flex; align-items: center; gap: 16px">'
        f'<span style="display: flex; {MUT}">{p.ic("person", 22)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.46">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">Continue without an AI account</h2>'
        f'<p style="margin: 3px 0 0; {SMALL}; {MUT}; max-width: 64ch; text-wrap: pretty">'
        f'Nonlinear works as an issue tracker on its own. Without an AI account, setup skips “What your agents may do” and finishes in three pages.</p>'
        f'</div>'
        f'<a href="BasicsJobWrite.dc.html" style="{SEC}; flex: none; height: 34px">Skip AI for now</a>'
        f'</section>'
    )

    plan_note = (
        f'<p style="margin: 13px 2px 0; {SMALL}; line-height: 1.5; {MUT}; max-width: 76ch">'
        f'Paid API keys, multiple accounts and models on this Mac are always optional and wait under Crew and accounts. '
        f'Nothing that costs extra turns on by itself.</p>'
    )

    foot = walk_footer(
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<a href="SetupChapters.dc.html" style="{SEC}; height: 34px">Later</a>'
        f'<a href="BasicsYou.dc.html" style="{QUIET}; height: 34px">Back</a></div>',
        "1 account ready on this Mac.",
        f'<a href="SetupChapterTry.dc.html" style="{PRIM}; height: 36px; padding: 0 18px">Next: What your agents may do</a>',
        wide=800,
    )
    body = chapter_shell(rail, top_row + accts_card + no_ai_card + plan_note, foot, wide=800, pad="26px 36px 0")
    return page("The basics, 2 of 4: AI accounts", p, body)

# ------------------------------------------------ 6, 7, 8. BasicsJobWrite, BasicsJobAsk, BasicsJobCheck (+ Dark)
def BasicsJobWrite():
    """The basics, page 4 of 4 (Your first job), moment 1 of 3: write an issue, say what Done means,
    and give it to made-up Agent one on Practice."""
    p = Page()
    rail = _basics_rail(p, 3)

    top_row = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 12px">'
        f'<div style="min-width: 0">'
        f'<p style="margin: 0 0 3px; {SMALL}; font-weight: 600; {MUT}">Chapter 4 of 4 · The basics</p>'
        f'<h1 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">Your first job, start to finish</h1>'
        f'<p style="margin: 5px 0 0; font-size: 15px; line-height: 1.46; max-width: 68ch; {MUT}; text-wrap: pretty">'
        f'Try one full issue in Practice with made-up Agent one. Practice has its own window and database; nothing uses your AI plans.</p>'
        f'</div>'
        f'{depth_switch(p, "Basics")}'
        f'</div>'
    )

    stepper = _job_stepper(p, 0)

    # Real compact New issue composer in Practice (TRY-13)
    comp_head = (
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 11px 16px; '
        f'border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<span style="{SMALL}; {MUT}">New issue in</span>'
        f'<span style="display: inline-flex; align-items: center; gap: 1px; font-size: 14px; font-weight: 700">'
        f'Practice{info("Practice")}</span>'
        f'{pill("TRY-13 · Made up", "acc", "height: 22px")}'
        f'<span style="flex: 1"></span>'
        f'<a href="PracticeBoard.dc.html" style="{LINK}; {SMALL}">Open Practice window</a></div>'
    )
    means = lambda t: (
        f'<li style="display: flex; align-items: center; gap: 9px; min-height: 28px; font-size: 14px">'
        f'{p.st("todo", 16)}<span>{t}</span></li>'
    )
    comp_body = (
        f'<div style="padding: 15px 18px 16px">'
        f'<div role="textbox" aria-label="Issue title" style="font-size: 19px; font-weight: 700; line-height: 1.3">'
        f'Show a quiet note when a backup finishes{CARET}</div>'
        f'<p style="margin: 8px 0 15px; font-size: 15px; line-height: 1.5; max-width: 66ch; color: var(--ink)">'
        f'Add one line under Backups that says when the last backup finished, so I don’t have to wonder.</p>'
        f'<h2 style="margin: 0 0 4px; font-size: 14px; font-weight: 700">Done means</h2>'
        f'<ul style="{UL}">'
        f'{means("Shows the time of the last backup in plain words")}'
        f'{means("Stays quiet when everything worked")}'
        f'<li><button style="display: flex; align-items: center; gap: 9px; min-height: 28px; padding: 0; border: 0; background: none; {MUT}">'
        f'{p.ic("plus", 15)}Add a line</button></li>'
        f'</ul></div>'
    )
    comp_foot = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 12px 18px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'{_agent_badge("A1", 24)}'
        f'<span style="font-size: 14px"><strong>Agent one</strong> <span style="{SMALL}; {MUT}">(Made up) · Priority: Medium</span></span>'
        f'<span style="flex: 1"></span>'
        f'<a href="BasicsJobAsk.dc.html" style="{PRIM}; height: 34px; padding: 0 16px">Give to Agent one</a>'
        f'</div>'
    )
    composer = (
        f'<section aria-label="Write a made-up issue" style="border: 1.5px solid var(--acc); border-radius: 11px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden">{comp_head}{comp_body}{comp_foot}</section>'
    )

    no_ai_line = (
        f'<p style="margin: 12px 2px 0; display: flex; align-items: center; gap: 10px; {SMALL}; {MUT}">'
        f'<span>Working without an AI account?</span>'
        f'<button style="{LINK}; {SMALL}">Do this job yourself instead</button></p>'
    )

    foot = walk_footer(
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<a href="SetupChapters.dc.html" style="{SEC}; height: 34px">Later</a>'
        f'<a href="SetupChapterTry.dc.html" style="{QUIET}; height: 34px">Back</a></div>',
        "Moment 1 of 3 · Runs in Practice, in a window and database of its own.",
        f'<a href="SetupEnd.dc.html" style="{SEC}; height: 34px">Skip to finish</a>',
        wide=820,
    )
    body = chapter_shell(rail, top_row + stepper + composer + no_ai_line, foot, wide=820, pad="24px 36px 0")
    return page("Your first job, 1 of 3: write and give to Agent one", p, body)

def BasicsJobAsk():
    """The basics, page 4 of 4 (Your first job), moment 2 of 3: watch Agent one work and answer its question.
    Answers are light (never filled buttons)."""
    p = Page()
    rail = _basics_rail(p, 3)

    top_row = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 12px">'
        f'<div style="min-width: 0">'
        f'<p style="margin: 0 0 3px; {SMALL}; font-weight: 600; {MUT}">Chapter 4 of 4 · The basics</p>'
        f'<h1 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">Your first job, start to finish</h1>'
        f'<p style="margin: 5px 0 0; font-size: 15px; line-height: 1.46; max-width: 68ch; {MUT}; text-wrap: pretty">'
        f'Agent one started TRY-13 and paused to ask a question. Questions like this wait for you under Waiting on you.</p>'
        f'</div>'
        f'{depth_switch(p, "Basics")}'
        f'</div>'
    )

    stepper = _job_stepper(p, 1)

    live_strip = (
        f'<div role="status" style="display: flex; align-items: center; gap: 10px; margin-bottom: 12px; '
        f'padding: 9px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'{_agent_badge("A1", 24)}'
        f'<span style="font-size: 14px"><strong>Agent one</strong></span>'
        f'{pill("Made up · Waiting on you", "acc", "height: 22px")}'
        f'<span style="flex: 1; min-width: 0; {SMALL}; {MUT}">TRY-13 · Nothing really runs</span>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Stop Agent one</button></div>'
    )

    def ans_choice(t, desc, pick_label=""):
        tag = f'<span style="{SMALL}; font-weight: 600; color: var(--acc); white-space: nowrap">{pick_label}</span>' if pick_label else ""
        return (
            f'<a href="BasicsJobCheck.dc.html" style="display: flex; flex-direction: column; gap: 3px; '
            f'padding: 13px 15px; border: 1px solid var(--line); border-radius: 9px; '
            f'background: var(--card); --ko: var(--card); text-align: left">'
            f'<span style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px">'
            f'<span style="font-size: 15px; font-weight: 700">{t}</span>{tag}</span>'
            f'<span style="{SMALL}; {MUT}">{desc}</span></a>'
        )

    own_box = (
        f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 2px">'
        f'<div role="textbox" aria-label="Or say it your way" style="flex: 1; min-width: 0; height: 36px; box-sizing: border-box; '
        f'padding: 7px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); {MUT}">Or say it your way…</div>'
        f'<a href="BasicsJobCheck.dc.html" style="{SEC}; height: 36px; padding: 0 14px">{p.ic("send", 15)}Answer</a></div>'
    )

    ask_card = (
        f'<section aria-label="Question from Agent one" style="padding: 18px 20px 18px; '
        f'border: 1.5px solid var(--acc); border-radius: 11px; background: var(--card); --ko: var(--card)">'
        f'<p style="margin: 0 0 4px; {SMALL}; {MUT}">Agent one is asking · TRY-13, Show a quiet note when a backup finishes</p>'
        f'<h2 style="margin: 0 0 8px; font-size: 19px; line-height: 1.28; font-weight: 700; max-width: 58ch">'
        f'Should the time update while the window is open, or only when you open Backups?</h2>'
        f'<p style="margin: 0 0 14px; font-size: 14px; line-height: 1.5; max-width: 66ch; {MUT}; text-wrap: pretty">'
        f'“Updating when you open Backups keeps the page still while you read it. Updating live changes ‘2 minutes ago’ as time passes.”</p>'
        f'<div style="display: flex; flex-direction: column; gap: 8px">'
        f'{ans_choice("Update when I open Backups", "Keeps the page still while you read it.", "Agent one’s pick")}'
        f'{ans_choice("Update live every minute", "Always shows the exact minutes ago.")}'
        f'{own_box}</div>'
        f'<p style="margin: 11px 0 0; {SMALL}; {MUT}">Your answer goes straight to Agent one and stays on TRY-13. No answer is picked for you.</p>'
        f'</section>'
    )

    foot = walk_footer(
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<a href="SetupChapters.dc.html" style="{SEC}; height: 34px">Later</a>'
        f'<a href="BasicsJobWrite.dc.html" style="{QUIET}; height: 34px">Back</a></div>',
        "Moment 2 of 3 · Pick either answer to see Agent one finish TRY-13.",
        f'<a href="SetupEnd.dc.html" style="{SEC}; height: 34px">Skip to finish</a>',
        wide=820,
    )
    body = chapter_shell(rail, top_row + stepper + live_strip + ask_card, foot, wide=820, pad="24px 36px 0")
    return page("Your first job, 2 of 3: answer Agent one’s question", p, body)

def BasicsJobCheck(mode="Light"):
    """The basics, page 4 of 4 (Your first job), moment 3 of 3: check Agent one's finished work & accept,
    then "Do the same with yours" (first team, first agent, plan usage, non and its hook)."""
    p = Page()
    rail = _basics_rail(p, 3)

    top_row = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 10px">'
        f'<div style="min-width: 0">'
        f'<p style="margin: 0 0 3px; {SMALL}; font-weight: 600; {MUT}">Chapter 4 of 4 · The basics</p>'
        f'<h1 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">Your first job, start to finish</h1>'
        f'<p style="margin: 4px 0 0; font-size: 14px; line-height: 1.46; max-width: 68ch; {MUT}; text-wrap: pretty">'
        f'Agent one finished TRY-13 and attached proof for every line of “Done means”. Check it, then start with your own team.</p>'
        f'</div>'
        f'{depth_switch(p, "Basics")}'
        f'</div>'
    )

    stepper = _job_stepper(p, 2)

    # Card 1: Real WaitingCheck hand on made-up TRY-13
    chk_head = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 11px 16px; '
        f'border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">'
        f'{_agent_badge("A1", 26)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.32">'
        f'<strong style="font-size: 15px">Agent one finished TRY-13</strong> '
        f'<span style="{SMALL}; {MUT}">· Show a quiet note when a backup finishes</span></div>'
        f'{pill("Made up · Needs your check", "acc", "height: 22px")}</div>'
    )
    def proof_line(first, line_t, proof_t):
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 10px; padding: 9px 16px{top_b}; line-height: 1.4">'
            f'<span style="display: flex; padding-top: 2px">{p.st("done", 17)}</span>'
            f'<div style="flex: 1; min-width: 0"><strong style="font-size: 14px">{line_t}</strong>'
            f'<span style="display: block; {SMALL}; {MUT}">{proof_t}</span></div></li>'
        )
    chk_foot = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px 16px; border-top: 1px solid var(--line); '
        f'background: var(--well); --ko: var(--well)">'
        f'<span style="display: inline-flex; align-items: center; gap: 6px; {SMALL}; font-weight: 600">'
        f'{p.ic("proof", 16, "color: var(--acc)")}backups-quiet.png <span style="{MUT}; font-weight: 400">(Made up)</span></span>'
        f'<span style="flex: 1"></span>'
        f'<button style="{SEC}; height: 32px">{p.ic("undo", 15)}Send back…</button>'
        f'<button style="{PRIM}; height: 32px; padding: 0 16px">{p.ic("check", 15)}Accept</button></div>'
    )
    check_card = (
        f'<section aria-label="Check TRY-13" style="border: 1.5px solid var(--acc); border-radius: 11px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{chk_head}<ul style="{UL}">'
        f'{proof_line(True, "Shows the time of the last backup in plain words", "Shown by Agent one (Made up): “Last backup: today at 2:10 PM”")}'
        f'{proof_line(False, "Stays quiet when everything worked", "Shown by Agent one (Made up): no notice banner unless a backup fails")}'
        f'</ul>{chk_foot}</section>'
    )

    # Card 2: Do the same with yours (team, first agent + plan usage, non + hook)
    yours_head = sec_heading("Next: Do the same with yours", f'<span style="{SMALL}; {MUT}">Your real board</span>', top=14)
    def yrow(first, label, body_html, right_html):
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        return (
            f'<li style="display: flex; align-items: center; gap: 12px; padding: 10px 14px 10px 16px{top_b}">'
            f'<span style="flex: 0 0 156px; display: inline-flex; align-items: center; gap: 2px; {SMALL}; font-weight: 600; {MUT}; white-space: nowrap">{label}</span>'
            f'<div style="flex: 1; min-width: 0; font-size: 14px; line-height: 1.38">{body_html}</div>'
            f'{right_html}</li>'
        )
    btn_y = "min-width: 78px; box-sizing: border-box; justify-content: center"
    yours_card = card([
        yrow(True, "Your first team",
             f'<strong>Nonlinear</strong> <span style="{SMALL}; {MUT}">· Issues start with NON-1</span>',
             f'<button style="{SEC}; {btn_y}; height: 28px; padding: 0 10px; {SMALL}">Rename</button>'),
        yrow(False, "Your first agent",
             f'<span style="display: inline-flex; align-items: center; gap: 8px">{p.av("Merino", 24)}'
             f'<strong>Merino</strong> <span style="{SMALL}; {MUT}">on {ONE}</span>'
             f'{gauge(62, "48px")}<span style="{SMALL}; {MUT}; font-variant-numeric: tabular-nums">62% of week</span></span>',
             f'<button style="{SEC}; {btn_y}; height: 28px; padding: 0 10px; {SMALL}">Change</button>'),
        yrow(False, f'Command and hook{info("Hook")}',
             f'<label style="display: inline-flex; align-items: center; gap: 8px; cursor: pointer">'
             f'{realtick(p, True, "Link non and add Claude Code hooks", 16)}'
             f'<span>Link <code style="{MONO}">~/.local/bin/non</code> and add Nonlinear’s 4 hook lines to Claude Code</span></label>',
             f'<a href="HooksAdd.dc.html" style="{LINK}; {SMALL}; min-width: 78px; text-align: center">See 4 lines</a>'),
    ], "Do the same with yours")

    foot = walk_footer(
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<a href="SetupChapters.dc.html" style="{SEC}; height: 34px">Later</a>'
        f'<a href="BasicsJobAsk.dc.html" style="{QUIET}; height: 34px">Back</a></div>',
        "Moment 3 of 3 · Everything else waits under Later.",
        f'<a href="SetupEnd.dc.html" style="{SEC}; height: 34px; padding: 0 16px">Start my real team</a>',
        wide=820,
    )
    body = chapter_shell(rail, top_row + stepper + check_card + yours_head + yours_card, foot, wide=820, pad="20px 36px 0")
    return page("Your first job, 3 of 3: check, accept and start yours", p, body, mode=mode, extra_css=TICKS)

# ------------------------------------------------ 9. SetupIfWrong: "If something goes wrong"
def SetupIfWrong():
    """Chapter 'If something goes wrong': try all 5 safety nets for real on Practice, naming real working
    agents left untouched by Stop all, and opening a separate Test copy window for backup restore."""
    p = Page()
    rail = _useful_rail(p, "wrong")

    top_row = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 14px">'
        f'<div style="min-width: 0">'
        f'<p style="margin: 0 0 3px; {SMALL}; font-weight: 600; {MUT}">Chapter 6 of 12 · Useful</p>'
        f'<h1 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">If something goes wrong</h1>'
        f'<p style="margin: 5px 0 0; font-size: 15px; line-height: 1.48; max-width: 68ch; {MUT}; text-wrap: pretty">'
        f'Try each safety net for real in Practice. Practice has its own window and database, so your real board and working agents are never touched.</p>'
        f'</div>'
        f'{depth_switch(p, "Useful")}'
        f'</div>'
    )

    seal_bar = (
        f'<div style="display: flex; align-items: center; gap: 11px; margin-bottom: 14px; padding: 11px 15px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well); {SMALL}">'
        f'{p.ic("seal", 18, "color: var(--done)")}'
        f'<span style="flex: 1; line-height: 1.42"><strong>Nothing is deleted for good until you empty Trash.</strong> '
        f'Every change can be undone, and backups run every hour.</span>'
        f'{pill("2 of 5 tried", "done", "height: 22px")}</div>'
    )

    def net_row(first, mark, title_html, desc, right_html, active=False):
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        bg = "; background: var(--soft); --ko: var(--soft)" if active else ""
        return (
            f'<li style="display: flex; align-items: center; gap: 13px; padding: 13px 16px 14px{top_b}{bg}">'
            f'<span style="display: flex; flex: none">{mark}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
            f'<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 15px; font-weight: 700">{title_html}</div>'
            f'<span style="display: block; margin-top: 2px; {SMALL}; {"color: var(--ink)" if active else MUT}; max-width: 64ch; text-wrap: pretty">{desc}</span>'
            f'</div>'
            f'<span style="flex: none">{right_html}</span></li>'
        )

    act_net = "min-width: 136px; box-sizing: border-box; justify-content: center"
    nets_card = card([
        net_row(
            True, p.st("done", 19),
            f'<span>Undo a change</span>{kbd("⌘", "Z")}',
            "Tried on TRY-7: restored its status from Done back to In progress.",
            f'<button style="{QUIET}; {act_net}; height: 30px; {SMALL}">Try again</button>',
        ),
        net_row(
            False, p.st("done", 19),
            '<span>Stop one agent</span>',
            "Tried on Agent one (Made up): ended its claim on TRY-4 and kept all its notes.",
            f'<button style="{QUIET}; {act_net}; height: 30px; {SMALL}">Try again</button>',
        ),
        net_row(
            False, p.st("progress", 19),
            f'<span>Stop all of them</span>{pill("Practice", "acc", "height: 22px")}',
            "Stops Agent one and Agent two in Practice. Your real agents working right now (Merino, Shetland, Madder) are named and left untouched.",
            f'<button style="{PRIM}; {act_net}; height: 32px; padding: 0 14px">Try Stop all</button>',
            active=True,
        ),
        net_row(
            False, p.st("todo", 19),
            '<span>Get something out of the trash</span>',
            "Move TRY-9 into Trash in Practice and restore it with all its comments and files intact.",
            f'<button style="{SEC}; {act_net}; height: 32px; padding: 0 13px">Try Trash</button>',
        ),
        net_row(
            False, p.st("todo", 19),
            '<span>Go back to a backup</span>',
            "Uses Practice’s own backups in its window, so you can restore for real without touching your real board.",
            f'<a href="PracticeBoard.dc.html" style="{SEC}; {act_net}; height: 32px; padding: 0 13px">Open in Practice…</a>',
        ),
    ], "Five safety nets to try in Practice")

    note = (
        f'<p style="margin: 12px 2px 0; {SMALL}; line-height: 1.48; {MUT}">'
        f'Everything above runs inside Practice’s own window and database, so nothing on your real board changes.</p>'
    )

    foot = walk_footer(
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<a href="SetupChapters.dc.html" style="{SEC}; height: 34px">Later</a>'
        f'<a href="BasicsJobCheck.dc.html" style="{QUIET}; height: 34px">Back</a></div>',
        "Every press here is reversible.",
        f'<a href="SetupChapter.dc.html" style="{SEC}; height: 34px; padding: 0 16px">Next: What it tells you</a>',
        wide=820,
    )
    body = chapter_shell(rail, top_row + seal_bar + nets_card + note, foot, wide=820, pad="24px 36px 0")
    return page("Setup chapter: If something goes wrong", p, body)

# ------------------------------------------------ 10. SetupLeaves: "What leaves this Mac"
def SetupLeaves():
    """Chapter 'What leaves this Mac', built from LEAVES: first line says nothing goes to the makers,
    what stays on this Mac, active-only list with what/when/address/switch-off, and folded inactive rows."""
    p = Page()
    rail = _useful_rail(p, "leaves")

    top_row = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 14px">'
        f'<div style="min-width: 0">'
        f'<p style="margin: 0 0 3px; {SMALL}; font-weight: 600; {MUT}">Chapter 12 of 12 · Useful</p>'
        f'<h1 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">What leaves this Mac</h1>'
        f'<p style="margin: 5px 0 0; font-size: 15px; line-height: 1.48; max-width: 68ch; {MUT}; text-wrap: pretty">'
        f'What goes to which company right now, what stays here, and where to switch each one off.</p>'
        f'</div>'
        f'{depth_switch(p, "Useful")}'
        f'</div>'
    )

    # First line from Task 6: nothing goes to the people who make Nonlinear
    makers_banner = (
        f'<section aria-label="Nothing goes to the makers of Nonlinear" style="display: flex; align-items: flex-start; gap: 13px; '
        f'padding: 13px 16px 14px; border: 1.5px solid var(--acc); border-radius: 10px; background: var(--soft); --ko: var(--soft)">'
        f'<span style="display: flex; padding-top: 2px; color: var(--done)">{p.ic("seal", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.46">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">Nothing goes to the people who make Nonlinear.</h2>'
        f'<p style="margin: 2px 0 0; {SMALL}; color: var(--ink); max-width: 70ch; text-wrap: pretty">'
        f'There is no server of ours, no user tracking, and no report sent by itself. '
        f'Your issues, drafts, local backups, Keychain keys and local models stay on this Mac.</p>'
        f'</div></section>'
    )

    # Active-only LEAVES table
    grid_cols = "164px minmax(0, 1fr) 204px 104px"
    hdr_row = (
        f'<li style="display: grid; grid-template-columns: {grid_cols}; gap: 12px; align-items: center; '
        f'padding: 7px 16px; background: var(--well); --ko: var(--well); {SMALL}; font-weight: 600; {MUT}">'
        f'<span>To whom</span><span>What goes, and when</span><span>Address</span><span style="text-align: right">Switch off</span></li>'
    )

    def leave_row(ic, to_name, to_sub, what_t, when_t, addr, ctrl_html):
        return (
            f'<li style="display: grid; grid-template-columns: {grid_cols}; gap: 12px; align-items: center; '
            f'padding: 11px 16px 12px; border-top: 1px solid var(--line)">'
            f'<div style="display: flex; align-items: flex-start; gap: 9px; min-width: 0">'
            f'<span style="display: flex; padding-top: 2px; {MUT}">{p.ic(ic, 17)}</span>'
            f'<div style="min-width: 0; line-height: 1.35"><strong style="display: block; font-size: 14px">{to_name}</strong>'
            f'<span style="display: block; {SMALL}; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{to_sub}</span></div></div>'
            f'<div style="min-width: 0; line-height: 1.38"><span style="display: block; font-size: 14px">{what_t}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{when_t}</span></div>'
            f'<span style="{MONO}; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{addr}</span>'
            f'<div style="display: flex; justify-content: flex-end">{ctrl_html}</div></li>'
        )

    leaves_sec = sec_heading("Active right now", f'<span style="{SMALL}; {MUT}">4 active · Updates at once if switched off</span>', top=14) + card([
        hdr_row,
        leave_row("cloud", "Anthropic", ONE,
                  "Messages and project files", "When a Claude agent works", "api.anthropic.com",
                  f'<a href="CrewAccounts.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Accounts…</a>'),
        leave_row("cloud", "OpenAI", CODEX,
                  "Messages and project files", "When a Codex agent works", "api.openai.com",
                  f'<a href="CrewAccounts.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Accounts…</a>'),
        leave_row("pr", "GitHub", "fred/nonlinear",
                  "Pull requests and checks via gh", "When you open or sync", "api.github.com",
                  f'<span style="margin-right: -6px">{flip(True, "Sync with GitHub")}</span>'),
        leave_row("link", "Cloudflare", "Your account",
                  "Sealed bundles for phones (locked here first)", "While phone sync is on", CF_ADDR,
                  f'<span style="margin-right: -6px">{flip(True, "Sync through Cloudflare")}</span>'),
    ], "What leaves this Mac right now")

    off_card = (
        f'<div style="margin-top: 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{_fold_row(p, "Turned off right now", 3, "Look for new versions (github.com), Google Drive, Database copy. Nothing goes to them.", pad=16)}</div>'
    )

    see_link = (
        f'<p style="margin: 11px 2px 0; {SMALL}; line-height: 1.48; {MUT}">'
        f'See this again any time under <a href="SettingsSeeWhat.dc.html" style="{LINK}; {SMALL}">Preferences, Who can see what</a>.</p>'
    )

    foot = walk_footer(
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<a href="SetupChapters.dc.html" style="{SEC}; height: 34px">Later</a>'
        f'<a href="SetupWordInfo.dc.html" style="{QUIET}; height: 34px">Back</a></div>',
        "Every address Nonlinear can ever reach has a row here.",
        f'<a href="SetupEnd.dc.html" style="{PRIM}; height: 36px; padding: 0 18px">Finish setup</a>',
        wide=840,
    )
    body = chapter_shell(rail, top_row + makers_banner + leaves_sec + off_card + see_link, foot, wide=840, pad="22px 36px 0")
    return page("Setup chapter: What leaves this Mac", p, body)

# ------------------------------------------------ 11. SetupMacAsks: generalized page before a question of the Mac's
def _mac_folder_prompt():
    """Schematic of the Mac's own Folders permission prompt, drawn with theme tokens and the approved app icon."""
    return (
        f'<figure aria-label="The Mac’s permission dialog asking to access your Documents folder" '
        f'style="margin: 0; flex: 0 0 256px; box-sizing: border-box; padding: 18px 16px 16px; '
        f'border: 1px solid var(--line); border-radius: 12px; background: var(--well); --ko: var(--well); '
        f'display: flex; flex-direction: column; align-items: center; text-align: center; gap: 10px">'
        f'{nl_icon(48)}'
        f'<strong style="font-size: 14px; line-height: 1.35; color: var(--ink)">'
        f'“Nonlinear” would like to access files in your Documents folder.</strong>'
        f'<span style="{SMALL}; line-height: 1.4; {MUT}">Nonlinear uses this to read and save notes in the folder you linked in Docs.</span>'
        f'<div style="width: 100%; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 4px">'
        f'<span style="display: flex; align-items: center; justify-content: center; height: 30px; border-radius: 7px; '
        f'border: 1px solid var(--line); background: var(--card); {SMALL}; font-weight: 600; color: var(--ink)">Don’t Allow</span>'
        f'<span style="display: flex; align-items: center; justify-content: center; height: 30px; border-radius: 7px; '
        f'background: var(--acc); color: var(--onacc); {SMALL}; font-weight: 600">Allow</span>'
        f'</div></figure>'
    )

def SetupMacAsks():
    """Generalized page before a question of the Mac's (TellMe from MAC_ASKS): shown for Folders
    over the 'What the Mac asks' chapter list (Notices, Folders, Home network, Keychain, Start at login)."""
    p = Page()

    # Background: the 'What the Mac asks' chapter page listing all 5 MAC_ASKS rows
    rail = chapter_rail(
        p,
        [
            ("The basics", [
                ("you", "You, and how it looks", "done", "BasicsYou.dc.html"),
                ("ai", "AI accounts", "done", "BasicsAccounts.dc.html"),
                ("may", "What your agents may do", "done", "SetupChapterTry.dc.html"),
                ("job", "Your first job", "done", "BasicsJobWrite.dc.html"),
            ]),
            ("Useful", [
                ("backups", "Backups", "later", "SetupChapters.dc.html"),
                ("wrong", "If something goes wrong", "done", "SetupIfWrong.dc.html"),
                ("tells", "What it tells you", "done", "SetupChapter.dc.html"),
                ("macasks", "What the Mac asks", "current", "SetupMacAsks.dc.html"),
                ("github", "Projects and GitHub", "todo", "SetupChapterMissing.dc.html"),
                ("work", "How work is done", "todo", "SetupWordInfo.dc.html"),
                ("leaves", "What leaves this Mac", "todo", "SetupLeaves.dc.html"),
            ]),
        ],
        "macasks",
        foot_link=("All chapters", "SetupChapters.dc.html", "1 later"),
        foot_note="Changes save right away.",
    )
    bg_rows = [
        ("Notices", "Allowed", "Shows alerts when an agent asks a question, gets stuck or needs a check."),
        ("Folders", "Not asked yet", "Reads and saves files in folders you link in Docs."),
        ("Home network", "Not asked yet", "Reaches computers with local models on your home Wi-Fi."),
        ("Keychain", "Allowed", "Keeps your door keys and API keys locked in the Mac’s safe."),
        ("Start at login", "Off", "Starts Nonlinear when you log in so agents can reach it right away."),
    ]
    bg_list = card([
        f'<li style="display: flex; align-items: center; gap: 12px; padding: 12px 16px{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
        f'{p.st("done" if st == "Allowed" else "todo", 18)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4"><strong>{name}</strong> '
        f'<span style="{SMALL}; {MUT}">· {why}</span></div>'
        f'{pill(st, "done" if st == "Allowed" else "well", "height: 22px")}</li>'
        for i, (name, st, why) in enumerate(bg_rows)
    ], "What the Mac asks")
    bg_top = (
        f'<div style="margin-bottom: 16px">'
        f'<p style="margin: 0 0 3px; {SMALL}; font-weight: 600; {MUT}">What the Mac asks</p>'
        f'<h1 style="margin: 0; font-size: 24px; font-weight: 700">Permissions your Mac may ask for</h1>'
        f'<p style="margin: 5px 0 0; font-size: 15px; {MUT}">Before any system question appears, Nonlinear explains why and what happens if you say no.</p></div>'
    )
    bg = chapter_shell(
        rail, bg_top + bg_list,
        walk_footer(f'<button style="{SEC}; height: 34px">Later</button>', "", f'<button style="{PRIM}; height: 34px">Next</button>', wide=800),
        wide=800, pad="26px 36px 0",
    )

    # Foreground: generalized TellMe dialog driven by one MAC_ASKS row (Folders)
    chev = f'<span style="display: flex; {MUT}">{p.ic("chevron", 11)}</span>'
    dlg_head = (
        f'<div style="padding: 18px 18px 0 22px; display: flex; align-items: flex-start; gap: 12px">'
        f'<div style="flex: 1; min-width: 0">'
        f'<p style="margin: 0 0 4px; display: flex; align-items: center; gap: 6px; {SMALL}; {MUT}">'
        f'<span>What the Mac asks</span>{chev}<span style="color: var(--ink); font-weight: 600">Folders</span></p>'
        f'<h2 style="margin: 0; font-size: 20px; line-height: 1.25; font-weight: 700">Let Nonlinear read files in your Documents folder?</h2>'
        f'<p style="margin: 5px 0 0; font-size: 14px; line-height: 1.48; {MUT}; max-width: 60ch">'
        f'You asked to link <code style="{MONO}; color: var(--ink)">~/Documents/project-notes</code> in Docs. Your Mac will ask your permission next.</p>'
        f'</div>'
        f'<button aria-label="Close" style="flex: none; width: 28px; height: 28px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close", 15)}</button>'
        f'</div>'
    )

    right_notes = (
        f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 12px; font-size: 14px; line-height: 1.48">'
        f'<div><strong style="display: block; margin-bottom: 2px">Why Nonlinear asks</strong>'
        f'<span style="{MUT}">Only so Nonlinear can read and save notes inside the folder you picked. Nothing else in Documents is opened without you.</span></div>'
        f'<div><strong style="display: block; margin-bottom: 2px">What happens if you say Don’t Allow</strong>'
        f'<span style="{MUT}">That folder stays unreadable in Docs. Everything else in Nonlinear works as usual.</span></div>'
        f'<div><strong style="display: block; margin-bottom: 2px">If you change your mind later</strong>'
        f'<span style="{MUT}">Open <strong>System Settings, Privacy &amp; Security, Files &amp; Folders</strong> and turn on Documents Folder for Nonlinear.</span></div>'
        f'</div>'
    )

    if_before = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 10px 14px; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="flex: 1; min-width: 0; line-height: 1.4"><strong>Pressed Don’t Allow before?</strong> '
        f'<span style="{MUT}">Your Mac won’t ask a second time. Turn it on in System Settings and come back.</span></span>'
        f'<button style="{SEC}; flex: none; height: 28px; padding: 0 10px; {SMALL}">Open System Settings</button></div>'
    )

    dlg_body = (
        f'<div style="padding: 16px 22px 18px; display: flex; flex-direction: column; gap: 15px">'
        f'<div style="display: flex; align-items: flex-start; gap: 20px">{_mac_folder_prompt()}{right_notes}</div>'
        f'{if_before}</div>'
    )
    dlg = dialog(
        "Let Nonlinear read files in your Documents folder?",
        672,
        dlg_head + dlg_body + footer(
            "Same step before every Mac permission. You can say Not now.",
            "Not now",
            f'<button style="{PRIM}">Yes, let my Mac ask</button>',
        ),
    )
    return page("Before a question of the Mac’s", p, bg + veil(dlg, 142))

# ------------------------------------------------ 12. HowSetUp (+ Small, + Dark): "How am I set up?"
def HowSetUp(small=False, mode="Light"):
    """'How am I set up?' in the Preferences settings_list frame, showing one of EVERY state in the
    decided order: Trouble -> Can't tell -> Half done -> Works -> Not there, each with looked-at time
    and one button, plus folded Check by itself (with Other… and Only when I press)."""
    p = Page()

    lead = (
        f'<p style="margin: 0 0 {5 if small else 12}px; font-size: {13 if small else 14}px; line-height: 1.4; {MUT}; max-width: 72ch">'
        f'Every account, folder and connection on this Mac. Looking changes nothing and uses no AI plan.</p>'
    )

    row_py = "4px 10px 5px 11px" if small else "10px 14px 10px 16px"
    act_w = "min-width: 96px; box-sizing: border-box; justify-content: center"

    def conn_row(first, mark, name, kind_t, state_pill, sub, right_html, highlight=False):
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        bg = "; background: var(--soft); --ko: var(--soft)" if highlight else ""
        kind_h = f' <span style="{SMALL}; font-weight: 400; {MUT}">{kind_t}</span>' if kind_t and not small else ""
        return (
            f'<li style="display: flex; align-items: center; gap: {8 if small else 12}px; padding: {row_py}{top_b}{bg}">'
            f'<span style="display: flex; flex: none">{mark}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: {1.26 if small else 1.34}">'
            f'<div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap">'
            f'<strong style="font-size: {13 if small else 14}px">{name}</strong>{kind_h}{state_pill}</div>'
            f'<span style="display: block; {SMALL}; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{sub}</span>'
            f'</div>'
            f'<div style="flex: none; display: flex; align-items: center; gap: 6px">{right_html}</div></li>'
        )

    btn_h = "height: 24px; padding: 0 9px" if small else "height: 28px; padding: 0 11px"
    pill_h = "height: 20px" if small else "height: 22px"
    again_q = "" if small else f'<button style="{QUIET}; height: 28px; padding: 0 8px; {SMALL}">Look again</button>'
    open_q = "" if small else f'<a href="OwnModels.dc.html" style="{QUIET}; height: 28px; padding: 0 8px; {SMALL}">Open</a>'

    sec_h = lambda t, n, first=False: (
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; '
        f'margin: {0 if first else (5 if small else 12)}px 0 {3 if small else 5}px">'
        f'<h2 style="margin: 0; font-size: {13 if small else 14}px; font-weight: 700">{t}</h2>'
        f'<span style="{SMALL}; {MUT}">{n}</span></div>'
    )

    # 1. Trouble + Can't tell stand FIRST
    trouble_sec = sec_h("Needs attention", "2", first=True) + card([
        conn_row(
            True, p.st("stuck", 17 if small else 18), TWO, "AI account",
            stuck_pill("Trouble").replace("height: 24px", pill_h),
            "Signed out on this Mac · Step 1 of Claude sign-in · Looked 20 sec ago",
            f'{again_q}<a href="WalkFailed.dc.html" style="{PRIM}; {act_w}; {btn_h}; {SMALL}">Fix step 1…</a>',
        ),
        conn_row(
            False, p.ic("away", 17 if small else 18, "color: var(--prog)"), "gpu-box", "Your own models",
            prog_pill("Can’t tell").replace("height: 24px", pill_h),
            "No answer in 5 sec. It last worked today at 2:05 PM · Looked 20 sec ago",
            f'{open_q}<button style="{SEC}; {act_w}; {btn_h}; {SMALL}">Look again</button>',
        ),
    ], "Connections needing attention")

    # 2. Half done
    half_sec = sec_h("Half done", "1") + card([
        conn_row(
            True, p.st("progress", 17 if small else 18), "Your Cloudflare account", "How it gets there",
            pill("Half done", "acc", pill_h),
            "Stopped at step 4 of 6: Put the small program up · Looked 20 sec ago",
            f'<a href="WalkStep.dc.html" style="{SEC}; {act_w}; {btn_h}; {SMALL}">Go on</a>',
        ),
    ], "Half-done connections")

    # 3. Works (all 3 rows shown in both sizes: two Claude accounts separately + GitHub + Second backup folder)
    works_rows = [
        conn_row(
            True, p.st("done", 17 if small else 18), ONE, "AI account",
            pill("Works", "done", pill_h),
            "Signed in with a plan, 62% of week used · Looked 20 sec ago",
            f'{again_q}<a href="CrewAccounts.dc.html" style="{SEC}; {act_w}; {btn_h}; {SMALL}">Open</a>',
        ),
        conn_row(
            False, p.st("done", 17 if small else 18), "GitHub, fred/nonlinear", "Repository",
            pill("Works", "done", pill_h),
            "Read pull requests via gh · Looked 20 sec ago",
            f'{again_q}<a href="RepoSyncFull.dc.html" style="{SEC}; {act_w}; {btn_h}; {SMALL}">Open</a>',
        ),
        conn_row(
            False, p.st("done", 17 if small else 18), "Second backup folder", "iCloud Drive",
            pill("Works", "done", pill_h),
            "Last copy today at 2:10 PM · Looked 20 sec ago",
            f'{again_q}<a href="Backups.dc.html" style="{SEC}; {act_w}; {btn_h}; {SMALL}">Open</a>',
        ),
    ]
    works_sec = sec_h("Works", "3") + card(works_rows, "Working connections")

    # 4. Not set up yet (both rows shown in both sizes)
    not_rows = [
        conn_row(
            True, p.st("todo", 17 if small else 18), "Your phone", "iPhone",
            pill("Not set up", "well", pill_h),
            "Pair an iPhone to answer questions and check work away from this Mac.",
            f'<a href="WalkBefore.dc.html" style="{SEC}; {act_w}; {btn_h}; {SMALL}">Set up…</a>',
        ),
        conn_row(
            False, p.st("todo", 17 if small else 18), "Models on this Mac", "Local engine",
            pill("Not set up", "well", pill_h),
            "Run models on this Mac without internet.",
            f'<a href="OwnModelsEmpty.dc.html" style="{SEC}; {act_w}; {btn_h}; {SMALL}">Set up…</a>',
        ),
    ]
    not_sec = sec_h("Not set up yet", "2") + card(not_rows, "Connections not set up")

    # Folded connections.look setting (Each hour, Each day, Each week, Other…, Only when I press)
    more_says = (
        "Check by itself: Each day (Each hour, Each week, Other…, Only when I press)."
        if not small else
        "Check by itself: Each day, Other…, or Only when I press."
    )
    fold_h = _fold_row(p, "More options", 1, more_says, pad=11 if small else 16, small=small)
    if small:
        fold_h = fold_h.replace("min-height: 36px", "min-height: 32px").replace("padding: 7px 11px", "padding: 5px 11px")
    more_card = (
        f'<div style="margin-top: {6 if small else 11}px; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card)">{fold_h}</div>'
    )

    inner = column(
        lead + trouble_sec + half_sec + works_sec + not_sec + more_card,
        small,
        wide=692 if small else 860,
        pad=14,
    )
    if small:
        inner = inner.replace("padding: 16px 24px 0", "padding: 6px 16px 0")

    right_top = (
        f'{"" if small else f"<span style=\"{SMALL}; {MUT}; white-space: nowrap\">Looked today at 2:47 PM</span>"}'
        f'<button style="{SEC}; height: {28 if small else 30}px; padding: 0 11px; {SMALL}">Look again</button>'
    )
    chev = f'<span style="display: inline-flex; {MUT}">{p.ic("chevron", 12)}</span>'
    bar_title = (
        f'<span style="display: inline-flex; align-items: center; gap: 7px">'
        f'<a href="SettingsGeneral.dc.html" style="{MUT}; font-weight: 500">General</a>{chev}<span>How am I set up?</span></span>'
    )
    body = settings_frame(
        p, "prefs", "general", bar_title,
        inner,
        right=right_top,
        small=small,
        show_thumb=(4, 240) if small else None,
    )
    return page("Preferences: How am I set up?", p, body, small, mode=mode)

# ------------------------------------------------ 13. SetupAnotherMac: "I have Nonlinear on another Mac already"
def SetupAnotherMac():
    """Two ways on one page: bring the setup over as a file (issues stay there, no keys)
    or connect to the other Mac's board (paired like a phone, rights setting in sight)."""
    p = Page()
    left = (
        f'{back_link(p, "Back to start", "SetupBegin.dc.html")}'
        f'<span style="{MUT}" aria-hidden="true">·</span>'
        f'<span style="font-size: 15px; font-weight: 700">Another Mac</span>'
    )
    right = f'<span style="{SMALL}; {MUT}">Two ways</span>'

    hero = (
        f'<div style="margin-bottom: 18px">'
        f'<h1 style="margin: 0; font-size: 25px; line-height: 1.2; font-weight: 700">I have Nonlinear on another Mac already</h1>'
        f'<p style="margin: 6px 0 0; font-size: 15px; line-height: 1.5; max-width: 72ch; {MUT}; text-wrap: pretty">'
        f'Bring your setup over as a file, or open your other Mac’s board here in a window of its own.</p>'
        f'</div>'
    )

    # Way 1: Bring the setup over as a file
    way1 = (
        f'<section aria-label="Bring the setup over as a file" style="padding: 16px 20px 17px; '
        f'border: 1px solid var(--line); border-radius: 11px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 11px">'
        f'<span style="display: flex; {MUT}">{p.ic("file", 20)}</span>'
        f'<h2 style="margin: 0; font-size: 16px; font-weight: 700">Bring the setup over as a file</h2>'
        f'{pill("Issues stay on the other Mac", "well", "height: 22px")}'
        f'<span style="flex: 1"></span>'
        f'<a href="SetupFile.dc.html" style="{SEC}; height: 32px; padding: 0 13px">Open a setup file…</a></div>'
        f'<p style="margin: 8px 0 0 31px; font-size: 14px; line-height: 1.5; max-width: 70ch; text-wrap: pretty">'
        f'On your other Mac, open <strong>Preferences, General, Save my setup as an example</strong> and tick '
        f'<strong>“It is for another Mac of mine”</strong>. Bring the <code style="{MONO}">.nonlinear-setup</code> file here by AirDrop or a folder.</p>'
        f'<p style="margin: 5px 0 0 31px; {SMALL}; line-height: 1.46; {MUT}; max-width: 70ch">'
        f'Brings settings, ways of working and instructions. Keys and sign-ins never go into a file; Nonlinear will list which accounts to sign in to here.</p>'
        f'</section>'
    )

    # Way 2: Connect to the other Mac's board (featured)
    first_tag = f'<span style="margin-left: 7px; {SMALL}; font-weight: 500; {MUT}">At first</span>'
    rights_box = (
        f'<div style="margin: 12px 0 0 31px; padding: 12px 14px; border: 1px solid var(--line); border-radius: 9px; '
        f'background: var(--well); --ko: var(--well)">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 8px">'
        f'<strong style="font-size: 14px">What this Mac may do there</strong>'
        f'<span style="{SMALL}; {MUT}">You pick this on the Mac with the board while pairing</span></div>'
        f'<div role="radiogroup" aria-label="What this Mac may do on the other board" style="display: flex; flex-direction: column; gap: 7px">'
        + purpose(True, f"What a phone may{first_tag}",
                  "Read your board, answer agent questions, check finished work and file issues.")
        + purpose(False, "Everything that I can do here",
                  "Whoever has that Mac unlocked can then empty the trash and add accounts here.")
        + '</div></div>'
    )
    way2 = (
        f'<section aria-label="Connect to the other Mac’s board" style="margin-top: 14px; padding: 16px 20px 18px; '
        f'border: 1.5px solid var(--acc); border-radius: 11px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 11px">'
        f'<span style="display: flex; color: var(--acc)">{p.ic("mac", 20)}</span>'
        f'<h2 style="margin: 0; font-size: 16px; font-weight: 700">Connect to your other Mac’s board</h2>'
        f'{pill("Board stays on the other Mac", "acc", "height: 22px")}'
        f'<span style="flex: 1"></span>'
        f'<a href="OtherMacBoard.dc.html" style="{PRIM}; height: 34px; padding: 0 15px">Connect to another Mac…</a></div>'
        f'<p style="margin: 8px 0 0 31px; font-size: 14px; line-height: 1.5; max-width: 70ch; text-wrap: pretty">'
        f'Opens the other Mac’s board in a window of its own, paired like a phone with a one-time text and the same 6 digits on both Macs. '
        f'Uses the same online way as a phone and appears in its Phones list as another Mac.</p>'
        f'{rights_box}'
        f'<ul style="{UL}; margin: 11px 0 0 31px; display: flex; flex-direction: column; gap: 4px; {SMALL}; {MUT}">'
        f'<li><strong style="color: var(--ink)">Agents on this Mac</strong> still work with this Mac’s own board, not the other Mac’s.</li>'
        f'<li><strong style="color: var(--ink)">Taking this Mac off</strong> stops new updates at once; what is already here clears the next time this Mac hears of it.</li>'
        f'</ul></section>'
    )

    foot = walk_footer(
        f'<a href="SetupBegin.dc.html" style="{SEC}; height: 34px">Back</a>',
        "To move a whole board to a new Mac instead, restore from a backup.",
        f'<a href="Backups.dc.html" style="{SEC}; height: 34px">Restore a backup…</a>',
        wide=840,
    )
    body = setup_sheet(p, left, right, hero + way1 + way2, foot, wide=840, pad="26px 36px 0")
    return page("Setup: I have Nonlinear on another Mac already", p, body)

# ------------------------------------------------ 14. OtherMacBoard (+ Small): the other board in its window
def OtherMacBoard(small=False):
    """The other Mac's board in its own window, with a clear full-width top bar naming the other Mac
    so it never mixes with this Mac's own board, showing phone rights and local-agent fact."""
    p = Page()
    bar_text = (
        "Connected board · Phone rights · Local agents stay on this Mac."
        if small else
        "Connected board · Phone rights · Synced 12 sec ago · Agents on this Mac still use your local board."
    )
    acts = (
        f'<a href="FlagsBoard.dc.html" style="{ONBAR}">{"Local board" if small else "Open this Mac’s board"}</a>'
        f'<button style="{ONBAR}">Disconnect…</button>'
    )
    top_bar = bar(p, "--rev", "mac", "Studio Mac", bar_text, acts).replace(
        '<span style="flex: 1; min-width: 0">',
        '<span style="flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">',
        1,
    )
    return page("Connected board of another Mac", p, under(p, top_bar, small), small)

# ------------------------------------------------ 15. SetupWordInfo: a word with its "i" open
def SetupWordInfo():
    """Setup chapter 'How work is done' with domain words marked with 'i' ONLY at their first appearance
    on the page, and 'Pull request' shown with its 'i' open cleanly over open space."""
    p = Page()
    rail = _useful_rail(p, "work")
    first_tag = f'<span style="margin-left: 7px; {SMALL}; font-weight: 500; {MUT}">At first</span>'

    # First appearances on the page: "Issue" and "Repository" each get their "i" ONCE here and nowhere below.
    top_row = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 14px">'
        f'<div style="min-width: 0">'
        f'<p style="margin: 0 0 3px; {SMALL}; font-weight: 600; {MUT}">Chapter 9 of 12 · Useful</p>'
        f'<h1 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">How work is done</h1>'
        f'<p style="margin: 5px 0 0; font-size: 15px; line-height: 1.5; max-width: 68ch; {MUT}; text-wrap: pretty">'
        f'Choose who checks each finished issue{info("Issue")} and how each repository{info("Repository")} merges work.</p>'
        f'</div>'
        f'{depth_switch(p, "Useful")}'
        f'</div>'
    )

    # First appearance of "Pull request" on the page: its "i" opens cleanly to the right over open space.
    pr_sec_head = (
        f'<div style="display: flex; align-items: center; gap: 2px; margin: 22px 0 24px">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">Pull requests</h2>'
        f'{info("Pull request", "left: 30px; top: -18px")}</div>'
    )

    # Subsequent mentions of "issue", "pull request" and "repository" have NO "i" (first place only).
    row_proof = (
        f'<li style="padding: 12px 16px 13px">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px">'
        f'<strong style="font-size: 15px">Who checks an agent’s work</strong>'
        f'<span style="{SMALL}; {MUT}">Finished issues and pull requests (can differ under Proof)</span></div>'
        f'<div style="margin-top: 8px">{rad(p, "Who checks an agent’s work", "Another kind of model", "Another kind of model", "Any other agent", "Only me", "Nobody", pad=10)}</div></li>'
    )
    row_pr = (
        f'<li style="display: flex; align-items: center; gap: 14px; padding: 13px 16px 14px; border-top: 1px solid var(--line)">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<strong style="font-size: 15px">Before a pull request is merged</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Applies to every repository linked to this team.</span></div>'
        f'{rad(p, "Before a pull request is merged", "Checks and review", "Checks and review", "After my yes", "Only me", pad=9)}</li>'
    )
    card1 = pr_sec_head + card([row_proof, row_pr], "Checks and merging")

    def way_opt(on, name_html, summary):
        border = "border: 1.5px solid var(--acc)" if on else "border: 1px solid var(--line)"
        bg = "background: var(--soft); --ko: var(--soft)" if on else "background: var(--card); --ko: var(--card)"
        return (
            f'<div role="radio" aria-checked="{"true" if on else "false"}" tabindex="{0 if on else -1}" '
            f'style="display: flex; align-items: flex-start; gap: 11px; padding: 12px 15px; {border}; border-radius: 10px; {bg}">'
            f'{ring(on)}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
            f'<strong style="font-size: 15px">{name_html}</strong>'
            f'<span style="display: block; margin-top: 2px; {SMALL}; {"color: var(--ink)" if on else MUT}">{summary}</span>'
            f'</div></div>'
        )
    # First appearance of "Way of working" -> gets its "i" once here.
    ways_sec = (
        f'<section style="margin-top: 22px">'
        f'<h2 style="margin: 0 0 8px; display: inline-flex; align-items: center; gap: 2px; font-size: 15px; font-weight: 700">'
        f'<span>Way of working</span>{info("Way of working")}<span>for new issues</span></h2>'
        f'<div role="radiogroup" aria-label="Way of working for new issues" style="display: flex; flex-direction: column; gap: 8px">'
        f'{way_opt(False, "Quick", "Build, run your commands, open a pull request, and merge.")}'
        f'{way_opt(True, f"Usual{first_tag}", "Adds one adversarial review and a check that it works before merging the pull request.")}'
        f'{way_opt(False, "Careful", "Plans first, runs three adversarial reviews and a second opinion before merging.")}'
        f'</div></section>'
    )

    more_card = (
        f'<div style="margin-top: 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{_fold_row(p, "More options", 3, "Rules for everybody, agent instructions, and What should be different?", pad=16)}</div>'
    )

    foot = walk_footer(
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<a href="SetupChapters.dc.html" style="{SEC}; height: 34px">Later</a>'
        f'<a href="SetupChapterMissing.dc.html" style="{QUIET}; height: 34px">Back</a></div>',
        "Each term has its “i” once, at its first place on the page.",
        f'<a href="ToolsUpdated.dc.html" style="{PRIM}; height: 36px; padding: 0 18px">Next: Tools and skills</a>',
        wide=820,
    )
    body = chapter_shell(rail, top_row + card1 + ways_sec + more_card, foot, wide=820, pad="24px 36px 0")
    return page("Setup: a word with its little i open", p, body)

# ------------------------------------------------ Canvas rows (21 artboards)
SR = [
    [
        ("SetupNews", "Setup: what is new after an update", SetupNews, False),
        ("PracticeBoard", "Practice on the board", PracticeBoard, False),
        ("PracticePutAway", "Throwing Practice away", PracticePutAway, False),
        ("PracticeBoardSmall", "Practice on the board, small window", lambda: PracticeBoard(True), True),
        ("PracticeBoardDark", "Practice on the board, dark", lambda: PracticeBoard(mode="Dark"), False),
    ],
    [
        ("BasicsYou", "The basics, 1 of 4: You, and how it looks", BasicsYou, False),
        ("BasicsAccounts", "The basics, 2 of 4: AI accounts", BasicsAccounts, False),
        ("BasicsJobWrite", "Your first job, 1 of 3: write and give to Agent one", BasicsJobWrite, False),
        ("BasicsJobAsk", "Your first job, 2 of 3: answer Agent one’s question", BasicsJobAsk, False),
        ("BasicsJobCheck", "Your first job, 3 of 3: check, accept and start yours", BasicsJobCheck, False),
        ("BasicsJobCheckDark", "Your first job, 3 of 3, dark", lambda: BasicsJobCheck(mode="Dark"), False),
    ],
    [
        ("SetupIfWrong", "Setup chapter: If something goes wrong", SetupIfWrong, False),
        ("SetupLeaves", "Setup chapter: What leaves this Mac", SetupLeaves, False),
        ("SetupMacAsks", "Before a question of the Mac’s", SetupMacAsks, False),
        ("SetupWordInfo", "Setup: a word with its little i open", SetupWordInfo, False),
    ],
    [
        ("HowSetUp", "Preferences: How am I set up?", HowSetUp, False),
        ("HowSetUpSmall", "Preferences: How am I set up?, small window", lambda: HowSetUp(True), True),
        ("HowSetUpDark", "Preferences: How am I set up?, dark", lambda: HowSetUp(mode="Dark"), False),
        ("SetupAnotherMac", "Setup: I have Nonlinear on another Mac already", SetupAnotherMac, False),
        ("OtherMacBoard", "Connected board of another Mac", OtherMacBoard, False),
        ("OtherMacBoardSmall", "Connected board of another Mac, small window", lambda: OtherMacBoard(True), True),
    ],
]

SR = [[(name, title_, _setup_rest_told(draw), small) for name, title_, draw, small in row] for row in SR]
