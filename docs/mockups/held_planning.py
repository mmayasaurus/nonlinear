"""Small states that the pages for planning still lack (set held1):
table column menus, moving columns, dragging an edge, cell typing and edge cases;
calendar and timeline at 960 x 640 ("Month | Week", all three zooms, drawer), timeline edges and open-ended bars, Display menus and undated issues;
map circles, line drawing, box menus, "Tie two issues together", and quiet states;
snoozed cards on the board with the Snoozed filter, Quick-Add shortcut recording and dialog buttons, own fields, favorites, and Appearance edge states;
adding a step and a draft update with "Publish" on a project overview, making a goal, an initiative's own page, moving cycle days, and planning edge states;
Triage across several teams with "Put away" unfolded and an outside issue open, plus rules and templates states.
Today is Wednesday, December 16, 2026, matching views.py, planning.py and planning_more.py."""
import datetime
import re
from kit import *
import yours  # registers star, pin, timeline, map, number, several
import views  # registers smile and shared stage 4 pieces
import planning  # registers triage, cycle, goal
import planning_more  # shared stage 9a pieces
from accounts import QUIET, footer, title
from board import ISS, chip, issue_link, who
from chats import SMALL, UL
from daily import CARET, DOWN, boardbody, fcard, igroup, irow, page, pick, plain, seg, switch
from day import choices
from issue import act, add, head, outside, prop, value
from keys import rad
from needs_you import desktop
from planning import (
    ALL_, BEGAN, BEGUN, COURSE, CYCLE, DAILY, DONE, FOUND, FROM, GOALS, HEALTH,
    HERE, LAST, LATELY, MARKS, MOVED, NEXT, NOW, OPEN, OVER, PLAN_INFO, RUNS,
    SENT, STEPS, TO, TODAY, WAITS, WEEKS as PLAN_WEEKS, WORK,
    answers, below, cloudface, counted, day, going, graph, health, phead,
    progress, short, side, steprow, suggestion, switcher, triagehead, usual,
)
from planning_more import (
    FIB, LATER_ISS, PLANNED, STRONG, _more_issues, box as mbox,
    buttons, crow, cycleframe, ids, numbers, small as msmall,
    wide_sheet,
)
from rest import saved
from routing import B, INFO, fold, info, named, told
from screens import H2, MUT, top
from settings_list import general_body, settings_frame
from teams import GRIP, dot, more
from usage import BAR, GRAY, LINK, ticks
from waiting import body_, note, one, opened, part
from yours import (
    CSS, HAS_, HELPS, KIND, NAME, TITLES, allhead, calendarbar, dateless,
    found, loose, mapbody, mapnote, monthgrid, presses, quickprops, quickwindow,
    screen, seen, tablebody, timebar, timegrid, views as viewswitcher,
)
from views import (
    BIG, BIGTIES, BOX, ENDS as PROJ_ENDS, MANY, NAMES, QUARTERS,
    ROWS as TABLE_ROWS, WEEK as CAL_WEEK, WEEKS as TIME_WEEKS,
    bigkeys, grey, line_, weekgrid,
)

assert TODAY == datetime.date(2026, 12, 16) and TODAY.strftime("%A") == "Wednesday"
assert datetime.date(2026, 12, 21).strftime("%A") == "Monday"
assert datetime.date(2027, 1, 10).strftime("%A") == "Sunday"
assert (TODAY - datetime.date(2026, 11, 22)).days == 24

HELD_INFO = {
    **PLAN_INFO,
    "Outside rule limit": "Issues sent from outside always wait for your yes, so no rule may set their status, project or owner.",
}
assert all(len(t) <= 240 for t in HELD_INFO.values())


def _held_told(draw):
    """Adds only the texts of this file while its drawing runs, leaving earlier files' numbering untouched."""
    def run():
        before = dict(INFO)
        INFO.update(HELD_INFO)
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
    else:
        style = f"background: var(--well); --ko: var(--well); border: 1px solid var(--line); {MUT}"
    return (
        f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 22px; '
        f'padding: 0 8px; border-radius: 6px; {SMALL}; font-weight: 600; white-space: nowrap; {style}; {extra}">{text}</span>'
    )


def mini_head(t, sub=""):
    s = f'<span style="{SMALL}; font-weight: 400; {MUT}">{sub}</span>' if sub else ""
    return f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 8px"><h3 style="margin: 0; font-size: 14px; font-weight: 700">{t}</h3>{s}</div>'


def subbox(inner, pad="12px 14px", extra=""):
    return f'<div style="box-sizing: border-box; padding: {pad}; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card); {extra}">{inner}</div>'


def quietbox(inner, pad="11px 14px", extra=""):
    return f'<div style="box-sizing: border-box; padding: {pad}; border-radius: 9px; background: var(--well); --ko: var(--well); {extra}">{inner}</div>'


def hr(m="6px 4px"):
    return f'<div style="margin: {m}; border-top: 1px solid var(--line)"></div>'


# ================================================================
# 1. TABLE (task-10-report.md)
# ================================================================

def TableHeading():
    """Full table with the heading menu open on Hours saved, and a hover pencil on NON-14's title."""
    p = Page()
    body = tablebody(p, editing=False, groups=TABLE_ROWS, late="Dec 14")

    # Highlight Hours saved heading and anchor its menu right below it.
    up_arrow = f'<span style="display: flex; transform: rotate(-90deg); {MUT}">{p.ic("chevron", 14)}</span>'
    down_arrow = f'<span style="display: flex; transform: rotate(90deg); color: var(--ink)">{p.ic("chevron", 14)}</span>'
    left_arrow = f'<span style="display: flex; transform: rotate(180deg); {MUT}">{p.ic("chevron", 14)}</span>'
    right_arrow = f'<span style="display: flex; {MUT}">{p.ic("chevron", 14)}</span>'
    width_row = (
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 6px 9px">'
        f'<span style="flex: 1; font-weight: 500">Width</span>'
        f'<span role="textbox" aria-label="Column width in pixels" style="width: 56px; height: 28px; box-sizing: border-box; '
        f'padding: 0 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); '
        f'line-height: 26px; text-align: right; font-variant-numeric: tabular-nums">118</span>'
        f'<span style="{SMALL}; {MUT}">px</span>'
        f'<button style="{LINK}; {SMALL}; margin-left: 2px">Reset</button></div>'
    )
    hmenu = (
        f'<div role="menu" aria-label="Column Hours saved" style="{POP}; position: absolute; z-index: 5; '
        f'right: 0; top: calc(100% + 4px); width: 248px; font-weight: 400; color: var(--ink)">'
        f'{menuline(up_arrow, "Sort low to high")}'
        f'{menuline(down_arrow, "Sort high to low", on=True)}'
        f'{hr()}'
        f'{menuline(left_arrow, "Move left")}'
        f'{menuline(right_arrow, "Move right")}'
        f'{hr()}'
        f'{width_row}'
        f'{hr()}'
        f'{menuline(p.ic("close", 15, MUT), "Hide column")}'
        f'</div>'
    )
    old_h = f'>{p.ic("number", 14, "color: var(--acc)")}Hours saved</button>'
    assert old_h in body, "Hours saved heading changed in tablebody."
    new_h = (
        f' style="display: flex; align-items: center; gap: 6px; width: 100%; height: 34px; padding: 0 10px; border: 0; '
        f'background: var(--sel); --ko: var(--sel); text-align: left; font-size: 13px; font-weight: 600; white-space: nowrap; color: var(--ink)">'
        f'{p.ic("number", 14, "color: var(--acc)")}Hours saved{DOWN(p, 11)}</button>{hmenu}</span>'
    )
    # Replace the button opening tag and inner content cleanly with a relative wrapper.
    btn_re = re.compile(
        r'<button role="columnheader" style="[^"]*">' + re.escape(p.ic("number", 14, "color: var(--acc)")) + r'Hours saved</button>'
    )
    body, n = btn_re.subn(f'<span style="position: relative; display: flex"><button role="columnheader" aria-expanded="true"{new_h}', body, count=1)
    assert n == 1

    # Add a hover pencil button at the right of NON-14's title cell (clicking title opens the issue; pencil or Enter renames it).
    t14 = f'<span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500">{NAME(14)}</span>'
    assert t14 in body
    pencil = (
        f'<button aria-label="Rename NON-14" style="flex: none; margin-left: auto; width: 24px; height: 24px; '
        f'display: grid; place-items: center; border: 1px solid var(--line); border-radius: 6px; '
        f'background: var(--card); --ko: var(--card); color: var(--ink)">{p.ic("write", 13)}</button>'
    )
    body = body.replace(t14, t14 + pencil, 1)
    # Allow the heading menu to overflow the top of the grid cleanly.
    body = body.replace('overflow: hidden', 'overflow: visible', 1)

    foot = (
        f'<p style="margin: 0; display: flex; align-items: center; gap: 20px; padding: 10px 18px; '
        f'border-top: 1px solid var(--line); {SMALL}; {MUT}">'
        f'<span>Press a heading to sort, move, resize or hide it. Press the pencil or {kbd("Enter")} to rename a title.</span>'
        f'<span style="margin-left: auto">15 issues</span></p>'
    )
    return screen("Table: column menu and renaming a title", p, seen(p, "table", body + foot))


def TableStates():
    """Six table states: moving a column, dragging an edge, typing in a cell, adding a choice and picking a color,
    Who has it and an issue that went, and Display when only the name shows."""
    p = Page()

    # Panel 1: Moving a column by dragging its heading
    def th(t, extra=""):
        return f'<span style="display: flex; align-items: center; gap: 5px; height: 32px; padding: 0 9px; {SMALL}; font-weight: 600; {MUT}; white-space: nowrap; {extra}">{t}</span>'
    def td(t, extra=""):
        return f'<span style="display: flex; align-items: center; gap: 6px; height: 34px; padding: 0 9px; border-top: 1px solid var(--line); border-left: 1px solid var(--line); {SMALL}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; {extra}">{t}</span>'
    drop_bar = (
        '<span aria-hidden="true" style="position: absolute; left: 220px; top: -3px; bottom: -3px; width: 3px; '
        'border-radius: 2px; background: var(--acc); z-index: 2">'
        '<span style="position: absolute; left: -3px; top: -2px; width: 9px; height: 9px; border-radius: 5px; background: var(--acc)"></span></span>'
    )
    lifted = (
        f'<span style="position: absolute; left: 170px; top: 44px; z-index: 3; display: inline-flex; align-items: center; gap: 6px; '
        f'height: 32px; padding: 0 11px; border: 1.5px solid var(--acc); border-radius: 7px; background: var(--card); --ko: var(--card); '
        f'box-shadow: 0 10px 24px rgba(10, 14, 20, .2); {SMALL}; font-weight: 600; transform: rotate(-1.5deg)">'
        f'{GRIP}{p.ic("number", 14, "color: var(--acc)")}Hours saved</span>'
    )
    badge_move = (
        f'<span role="status" style="position: absolute; left: 170px; top: 82px; z-index: 3; padding: 3px 9px; '
        f'border-radius: 6px; background: var(--ink); color: var(--card); {SMALL}; font-weight: 600">Before Due</span>'
    )
    p1_grid = (
        f'<div style="position: relative; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card); margin-bottom: 54px">'
        f'{drop_bar}{lifted}{badge_move}'
        f'<div style="display: grid; grid-template-columns: 120px 100px 76px 1fr; background: var(--well); --ko: var(--well); border-radius: 8px 8px 0 0">'
        f'{th("Issue")}{th("Who has it")}{th("Due")}{th("Helps")}</div>'
        f'<div style="display: grid; grid-template-columns: 120px 100px 76px 1fr">'
        f'{td("Two agents…", "border-left: 0; font-weight: 500")}{td(p.av("Merino", 18) + "Merino")}{td("Dec 18")}{td(dot("--rev") + "Some")}</div>'
        f'<div style="display: grid; grid-template-columns: 120px 100px 76px 1fr">'
        f'{td("Waiting inbox", "border-left: 0; font-weight: 500")}{td(p.av("Jacob", 18) + "Jacob")}{td("Dec 18")}{td(dot("--done") + "A lot")}</div>'
        f'</div>'
    )
    p1 = p1_grid + msmall("Drag a heading left or right, use the heading menu, or reorder in Display.", 6)

    # Panel 2: Dragging a column edge
    edge_line = (
        '<span aria-hidden="true" style="position: absolute; left: 266px; top: 0; bottom: 0; width: 9px; '
        'background: color-mix(in srgb, var(--acc) 18%, transparent); display: flex; justify-content: center; z-index: 2">'
        '<span style="width: 3px; height: 100%; background: var(--acc)"></span></span>'
    )
    px_pill = (
        f'<span role="status" style="position: absolute; left: 242px; top: -24px; z-index: 3; padding: 2px 8px; '
        f'border-radius: 6px; background: var(--acc); color: var(--onacc); {SMALL}; font-weight: 700; font-variant-numeric: tabular-nums">104 px</span>'
    )
    p2_grid = (
        f'<div style="position: relative; margin-top: 26px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">'
        f'{edge_line}{px_pill}'
        f'<div style="display: grid; grid-template-columns: 166px 104px 1fr; background: var(--well); --ko: var(--well); border-radius: 8px 8px 0 0">'
        f'{th("Who has it")}{th("Due", "color: var(--ink)")}{th("How much it helps")}</div>'
        f'<div style="display: grid; grid-template-columns: 166px 104px 1fr">'
        f'{td(p.av("Merino", 18) + "Merino", "border-left: 0")}{td("Dec 18")}{td(dot("--rev") + "Some")}</div>'
        f'<div style="display: grid; grid-template-columns: 166px 104px 1fr">'
        f'{td(p.av("Weld", 18) + "Weld", "border-left: 0")}{td("Dec 14", "font-weight: 600; color: var(--prog)")}{td(dot("--done") + "A lot")}</div>'
        f'<div style="display: grid; grid-template-columns: 166px 104px 1fr">'
        f'{td(p.av("Jacob", 18) + "Jacob", "border-left: 0")}{td("Dec 18")}{td(dot("--done") + "A lot")}</div>'
        f'</div>'
    )
    p2 = p2_grid + msmall(f'The 9 px grab zone lights up on pointer or focus. By keyboard: {kbd("Enter")}, then {kbd("←")} {kbd("→")}, then {kbd("Enter")}.', 12)

    # Panel 3: Typing in a cell (normal + invalid number stays open)
    typed_ok = (
        f'<div style="border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: grid; grid-template-columns: 1fr 122px; background: var(--well); --ko: var(--well)">'
        f'{th("Issue")}{th("Hours saved")}</div>'
        f'<div style="display: grid; grid-template-columns: 1fr 122px">'
        f'{td("Waiting on you inbox", "border-left: 0; font-weight: 500")}'
        f'<span role="textbox" aria-label="Hours saved for NON-15" style="display: flex; align-items: center; justify-content: flex-end; '
        f'height: 34px; padding: 0 9px; border-top: 1px solid var(--line); outline: 2px solid var(--acc); outline-offset: -2px; '
        f'background: var(--panel); font-weight: 600; font-variant-numeric: tabular-nums">12{CARET}</span></div></div>'
    )
    typed_bad = (
        f'<div style="margin-top: 12px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: grid; grid-template-columns: 1fr 122px">'
        f'{td("Drag a card between…", "border-top: 0; border-left: 0; font-weight: 500")}'
        f'<span role="textbox" aria-label="Hours saved for NON-12" style="display: flex; align-items: center; justify-content: flex-end; '
        f'height: 34px; padding: 0 9px; outline: 2px solid var(--stuck); outline-offset: -2px; background: var(--panel)">many{CARET}</span></div></div>'
        f'<p role="alert" style="margin: 6px 2px 0; {SMALL}; font-weight: 600; color: var(--stuck)">Write a number, such as 4 or 1,250. Nothing was saved yet.</p>'
    )
    p3 = typed_ok + typed_bad + msmall(f'{kbd("Enter")} saves and moves down · {kbd("Tab")} moves right · {kbd("Esc")} cancels.', 12)

    # Panel 4: "Another choice..." inline & color picker in "A field of your own"
    add_ch = (
        f'<div style="{POP}; box-shadow: none; flex: 1; min-width: 0; padding: 8px">'
        f'<p style="margin: 0 0 6px; padding: 0 4px; {SMALL}; {B}">New choice for How much it helps</p>'
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<button aria-label="Color Red" style="flex: none; width: 30px; height: 30px; display: grid; place-items: center; border: 1px solid var(--line); border-radius: 7px; background: var(--panel)">{dot("--stuck")}</button>'
        f'<span role="textbox" aria-label="Choice name" style="flex: 1; min-width: 0; height: 30px; box-sizing: border-box; padding: 0 8px; border: 1px solid var(--acc); border-radius: 7px; line-height: 28px; font-weight: 500">Critical{CARET}</span></div>'
        f'<div style="margin-top: 8px; display: flex; justify-content: flex-end; gap: 6px">'
        f'<button style="{SEC}; height: 28px; padding: 0 9px; {SMALL}">Cancel</button>'
        f'<button style="{PRIM}; height: 28px; padding: 0 10px; {SMALL}">Add</button></div></div>'
    )
    colors = [("Gold", "--prog"), ("Blue", "--rev"), ("Violet", "--merg"), ("Green", "--done"), ("Red", "--stuck"), ("Dark blue", "--ask"), ("Gray", "--mut")]
    col_pick = (
        f'<div role="listbox" aria-label="Choice color" style="{POP}; box-shadow: none; flex: none; width: 158px; padding: 5px">'
        + "".join(
            menuline(dot(c), n, p.ic("check", 14, "color: var(--acc)") if n == "Red" else "", on=n == "Red", extra="min-height: 26px; padding: 2px 7px; font-size: 13px")
            for n, c in colors
        )
        + '</div>'
    )
    p4 = f'<div style="display: flex; align-items: flex-start; gap: 12px">{add_ch}{col_pick}</div>' + msmall("Left: “Another choice…” right inside the cell menu. Right: picking a color in “A field of your own”.", 10)

    # Panel 5: "Who has it" cell & several-rows question after its own issue went
    who_pop = subbox(
        f'<div style="display: flex; align-items: center; gap: 10px">{p.av("Merino", 28)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.35"><span style="{B}">Merino has NON-14</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Claims change on the issue page.</span></div>'
        f'<a {issue_link(14)} style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Open NON-14</a></div>',
        pad="10px 12px",
    )
    gone_q = subbox(
        f'<strong style="font-size: 14px">Change the other 2?</strong>'
        f'<p style="margin: 3px 0 10px; {SMALL}; line-height: 1.45">NON-14 isn’t here any more. The other 2 are left. They both get “A lot” here, and one Undo takes it back.</p>'
        f'<div style="display: flex; gap: 7px"><button style="{PRIM}; height: 30px; padding: 0 11px; {SMALL}">Change the 2</button>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Leave them</button></div>',
        pad="11px 13px",
        extra="margin-top: 12px",
    )
    p5 = who_pop + gone_q

    # Panel 6: Display when only the name of the issue shows
    chip_ = lambda t: f'<button style="display: inline-flex; align-items: center; gap: 5px; height: 27px; box-sizing: border-box; padding: 0 9px 0 7px; border: 1px solid var(--line); border-radius: 7px; background: none; {SMALL}; {MUT}">{p.ic("plus", 13)}{t}</button>'
    p6 = (
        f'<div style="{POP}; box-shadow: none; padding: 10px 14px 12px">'
        f'<p style="margin: 0 0 6px; {SMALL}; {MUT}">Columns, after the name of the issue</p>'
        f'{quietbox(f"<span style=\"{SMALL}; {MUT}\">Only the name of the issue shows.</span>", pad="8px 11px")}'
        f'<p style="margin: 12px 0 6px; {SMALL}; {MUT}">Not in the table</p>'
        f'<div style="display: flex; flex-wrap: wrap; gap: 6px">{"".join(map(chip_, ("Status", "Who has it", "Due", "Priority", "Labels", "Hours saved", "Show me first")))}</div>'
        f'<div style="margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--line); display: flex; justify-content: space-between; {SMALL}">'
        f'<span style="{MUT}">Kept for this view</span><button style="{LINK}; {SMALL}">Back to the usual</button></div></div>'
    )

    panels = [
        ("Moving a column", "dragging a heading", p1),
        ("Dragging a column edge", "width live, pointer or keys", p2),
        ("Typing in a cell", "bare field, and a number refused", p3),
        ("Another choice, and its color", "inline add and color menu", p4),
        ("Who has it, and an issue that went", "claims stay on the issue page", p5),
        ("Only the name of the issue", "when every other column is hidden", p6),
    ]
    return wide_sheet(p, "Table: moving columns, editing cells, and edge cases", "Table: moving columns, editing cells, and edge cases", panels, 3, 760, tight=True)


# ================================================================
# 2. CALENDAR & TIMELINE (task-11-12-report.md)
# ================================================================

def _edge_timegrid(p, lines, px, left_, now_, day_num, months_, days, cuts, wide, show_scroll=True, rail=("Nov", "Mar")):
    """Timeline grid extended with: left-edge 'Ended ...' jump pills, open-ended bars (no due date),
    issue bars continuing past the right edge with words on the bar, issues beginning after the right edge,
    and a quiet horizontal scrollbar at the foot."""
    x = lambda d: left_ + d * px
    _info = lambda n: TITLES[n] if n in TITLES else ISS[n]
    _kind = lambda n: "stuck" if n == 21 else _info(n)[0]
    _name = lambda n: _info(n)[2]
    rows = []
    row_ = lambda name, bar, pad: (
        f'<div role="row" style="position: relative; height: 37px; box-sizing: border-box; '
        f'border-bottom: 1px solid color-mix(in srgb, var(--line) 60%, transparent)">{bar}'
        f'<span style="position: absolute; z-index: 2; inset: 0 auto 0 0; width: {left_}px; box-sizing: border-box; '
        f'padding: 0 12px 0 {pad}px; display: flex; align-items: center; gap: 9px; border-right: 1px solid var(--line); background: var(--panel)">{name}</span></div>'
    )
    beside = lambda pos, t, look=MUT: (
        f'<span style="position: absolute; z-index: 1; left: {pos}px; top: 4px; display: flex; align-items: center; gap: 6px; '
        f'height: 28px; padding-right: 5px; background: var(--panel); {SMALL}; white-space: nowrap; {look}">{t}</span>'
    )
    left_jump = lambda t: (
        f'<button style="position: absolute; z-index: 1; left: {left_ + 10}px; top: 6px; display: inline-flex; align-items: center; gap: 4px; '
        f'height: 24px; padding: 0 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--card); --ko: var(--card); '
        f'{SMALL}; font-weight: 500; {MUT}; white-space: nowrap"><span style="display: flex; transform: rotate(180deg)">{p.ic("chevron", 12)}</span>{t}</button>'
    )
    right_jump = lambda t: (
        f'<button style="position: absolute; z-index: 1; right: 12px; top: 6px; display: inline-flex; align-items: center; gap: 4px; '
        f'height: 24px; padding: 0 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--card); --ko: var(--card); '
        f'{SMALL}; font-weight: 500; {MUT}; white-space: nowrap">{t}{p.ic("chevron", 12)}</button>'
    )

    for name, c, a, b, part_, opened, words, issues, loose in lines:
        head_name = f'<span style="display: flex; transform: rotate({90 if opened else 0}deg); {MUT}">{p.ic("chevron", 14)}</span>{wave(c, 18)}<strong style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{name}</strong>'
        if b <= 0:
            rows.append(row_(head_name, left_jump(words), 12))
            continue
        if a >= wide:
            rows.append(row_(head_name, right_jump(words), 12))
            continue
        left = x(max(a, 0))
        long_ = (min(b, wide) - max(a, 0)) * px
        ends = b > wide
        bar = (
            f'<span style="position: absolute; left: {left}px; top: 8px; width: {long_}px; height: 22px; box-sizing: border-box; '
            f'border: 1.5px solid var({c}); border-radius: {"0 7px 7px 0" if a < 0 else "7px 0 0 7px" if ends else "7px"}; overflow: hidden; '
            f'background: color-mix(in srgb, var({c}) 12%, var(--panel))">'
            f'<span style="position: absolute; inset: 0 auto 0 0; width: {max(0, min(100, 100 * (part_ * (b - a) + min(a, 0)) / (long_ / px))):.0f}%; '
            f'background: color-mix(in srgb, var({c}) 33%, var(--panel))"></span></span>'
        )
        said = words + (f", {part_ * 100:.0f}% done" if 0 < part_ < 1 else "")
        if "<" in words:
            said = f"<span>{said}</span>"
        bar += (
            f'<span style="position: absolute; z-index: 1; left: {left + 10}px; top: 8px; height: 22px; {SMALL}; line-height: 22px; font-weight: 600; white-space: nowrap">{said}</span>'
            if ends else beside(left + long_ + 10, said)
        )
        rows.append(row_(head_name, bar, 12))

        for n, s, e, *more_ in issues if opened else []:
            more_ = more_[0] if more_ else {}
            st, sc, face = _kind(n), STAT[_kind(n)][1], HAS_.get(n)
            iname = f'{p.st(st, 16)}<span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{_name(n)}</span>'
            if more_.get("before"):
                rows.append(row_(iname, left_jump(more_["before"]), 34))
                continue
            if more_.get("after"):
                rows.append(row_(iname, right_jump(more_["after"]), 34))
                continue
            if s is None:
                mark = (
                    f'<span style="position: absolute; left: {x(e) - 6}px; top: 13px; width: 11px; height: 11px; box-sizing: border-box; '
                    f'border: 2px solid var({sc}); border-radius: 2px; transform: rotate(45deg); background: var(--panel)"></span>'
                    + beside(x(e) + 15, more_["says"])
                )
            elif more_.get("open_end"):
                # Starts on s, has no due date: open fading right edge up to Today (mask dissolves fill and borders)
                w_bar = (e - s) * px
                mark = (
                    f'<span style="position: absolute; left: {x(s)}px; top: 11px; width: {w_bar}px; height: 15px; box-sizing: border-box; '
                    f'border-radius: 5px 0 0 5px; border: 1.5px solid var({sc}); border-right: 0; '
                    f'background: color-mix(in srgb, var({sc}) 30%, var(--panel)); '
                    f'-webkit-mask-image: linear-gradient(to right, #000 42%, transparent 96%); '
                    f'mask-image: linear-gradient(to right, #000 42%, transparent 96%)"></span>'
                    + beside(x(e) + 9, (p.av(face, 18) + face if face else "Nobody yet") + ", no due date")
                )
            elif e > wide:
                # Issue bar continuing past the right edge: label sits cleanly on the bar itself
                left_i = x(max(s, 0))
                w_i = (wide - max(s, 0)) * px
                lbl = (p.av(face, 16) + face if face else "Nobody yet") + (f", {more_['says']}" if "says" in more_ else "")
                mark = (
                    f'<span style="position: absolute; left: {left_i}px; top: 8px; width: {w_i}px; height: 21px; box-sizing: border-box; '
                    f'border-radius: 5px 0 0 5px; border: 1.5px solid var({sc}); border-right: 0; '
                    f'background: color-mix(in srgb, var({sc}) 18%, var(--panel)); padding: 0 9px; display: flex; align-items: center; gap: 6px; '
                    f'{SMALL}; font-weight: 600; white-space: nowrap; overflow: hidden">{lbl}</span>'
                )
            else:
                left_i = x(max(s, 0))
                w_bar = (e - max(s, 0)) * px
                rad_i = "0 5px 5px 0" if s < 0 else "5px"
                bleft = "; border-left: 0" if s < 0 else ""
                mark = (
                    f'<span style="position: absolute; left: {left_i}px; top: 11px; width: {w_bar}px; height: 15px; box-sizing: border-box; '
                    f'border-radius: {rad_i}; border: 1px {"dashed" if more_.get("soft") else "solid"} var({sc}){bleft}; '
                    f'background: color-mix(in srgb, var({sc}) {12 if more_.get("soft") else 30}%, var(--panel))"></span>'
                )
                if "late" in more_:
                    mark += (
                        f'<span style="position: absolute; left: {x(e)}px; top: 18px; width: {(now_ - e) * px}px; border-top: 2px dashed var(--prog)"></span>'
                        + beside(x(now_) + 10, more_["late"], "font-weight: 600; color: var(--prog)")
                    )
                elif more_.get("near_right"):
                    # Ends shortly before the right edge: place label neatly to the left of the bar so nothing clips
                    lbl = (p.av(face, 18) + face if face else "Nobody yet")
                    mark += (
                        f'<span style="position: absolute; z-index: 1; right: calc(100% - {x(s) - 9}px); top: 4px; '
                        f'display: flex; align-items: center; gap: 6px; height: 28px; padding-left: 6px; background: var(--panel); '
                        f'{SMALL}; {MUT}; white-space: nowrap">{lbl}</span>'
                    )
                else:
                    mark += beside(x(e) + 9, (p.av(face, 18) + face if face else "Nobody yet") + (f", {more_['says']}" if "says" in more_ else ""))
            rows.append(row_(iname, mark, 34))
        if loose and opened:
            rows.append(row_(f'<span style="display: flex; {MUT}">{p.ic("calendar", 16)}</span><button style="padding: 0; border: 0; background: none; font-weight: 500; {MUT}">{loose} without dates</button>', "", 34))

    weeks = "".join(f'<span style="position: absolute; left: {x(d) + 5}px; bottom: 5px; {SMALL}; {MUT}">{t}</span>' for d, t in days)
    months = "".join(f'<span style="position: absolute; left: {x(d) + 5}px; top: 6px; font-size: 14px; font-weight: 700; white-space: nowrap">{t}</span>' for t, d in months_)
    head_ = (
        f'<div style="position: relative; height: 52px; box-sizing: border-box; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line)">'
        f'{months}{weeks}'
        f'<span style="position: absolute; left: {x(now_)}px; bottom: 4px; transform: translateX(-50%); padding: 0 8px; border-radius: 10px; '
        f'background: var(--acc); color: var(--onacc); {SMALL}; font-weight: 700; line-height: 20px">{day_num}</span></div>'
    )
    rules = "".join(f'<span style="position: absolute; top: 0; bottom: 0; left: {x(d)}px; border-left: 1px solid color-mix(in srgb, var(--line) 60%, transparent)"></span>' for d in cuts)
    now_line = f'<span style="position: absolute; top: 0; bottom: 0; left: {x(now_) - 1}px; border-left: 2px solid var(--acc)"></span>'
    scroll_rail = ""
    if show_scroll:
        scroll_rail = (
            f'<div style="flex: none; height: 26px; display: flex; align-items: center; border-top: 1px solid var(--line); background: var(--panel)">'
            f'<span style="flex: none; width: {left_}px; box-sizing: border-box; padding: 0 14px; border-right: 1px solid var(--line); {SMALL}; {MUT}">7 projects</span>'
            f'<div style="flex: 1; padding: 0 14px; display: flex; align-items: center; gap: 10px">'
            f'<span style="{SMALL}; {MUT}; white-space: nowrap">{rail[0]}</span>'
            f'<span aria-hidden="true" style="position: relative; flex: 1; height: 6px; border-radius: 3px; background: var(--well)">'
            f'<span style="position: absolute; left: 26%; width: 32%; top: 0; bottom: 0; border-radius: 3px; background: color-mix(in srgb, var(--mut) 55%, transparent)"></span></span>'
            f'<span style="{SMALL}; {MUT}; white-space: nowrap">{rail[1]}</span>'
            f'</div></div>'
        )
    return (
        f'<div role="grid" aria-label="Timeline" style="flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden">'
        f'{head_}<div style="position: relative; flex: 1; min-height: 0; overflow: hidden">{rules}{now_line}<div style="position: relative">{"".join(rows)}</div></div>{scroll_rail}</div>'
    )


EDGE_LINES = [
    ("Claims and status", "--prog", -55, 48, .61, True, f"Until {PROJ_ENDS}", [
        (22, -14, -12, {"before": "Ended December 1"}),
        (21, -5, 2, {"late": "2 days late"}),
        (14, 1, 6),
        (34, 1, 3.5, {"open_end": True}),
        (36, None, 10.5, {"says": "Due Dec 23"}),
        (17, 8, 16, {"near_right": True}),
        (59, 8, 22, {"says": "until January 3"}),
        (60, 22, 29, {"after": "From January 4"}),
    ], 9),
    ("GitHub", "--done", -11, -2, 1, False, "Finished December 11", [], 0),
    ("Look and feel", "--merg", -13, 44, .64, True, "Until January 25", [
        (42, -4, 5),
        (26, 10, 24, {"says": "until January 5"}),
    ], 0),
    ("Phone app", "--rev", 36, 90, 0, False, "From January 18", [], 0),
    ("Rooms", "--ask", 25, 83, 0, False, "From January 7", [], 0),
]


def TimelineEdges(mode="Light"):
    """Timeline showing bars past both edges (left Ended, right continuing issue and From date),
    an open-ended bar without a due date, and sideways scrolling."""
    p = Page()
    days = [(d + .1, (datetime.date(2026, 12, 13) + datetime.timedelta(d)).day) for d in range(18) if d != 3]
    heads = [("December 13", 0), ("December 20", 7), ("December 27", 14)]
    grid = _edge_timegrid(p, EDGE_LINES, 45.5, NAMES, 3.5, 16, heads, days, (7, 14), 18.0, show_scroll=True)
    bar = timebar(p, "December 2026", "Week", "Drag a bar to move it, or scroll sideways for earlier and later weeks.")
    return screen("Timeline: past both edges and open-ended bars", p, sidebar(p, "list") + main(allhead(p, MANY) + viewswitcher(p, "timeline") + bar + grid), mode=mode)


def CalTimeStates():
    """Calendar and Timeline: Display menus (including week start), due before start, and '9 without dates'."""
    p = Page()

    # Panel 1: Calendar Display menu
    choose_btn = lambda t, v: (
        f'<div style="display: flex; align-items: center; justify-content: space-between; min-height: 36px">'
        f'<span style="{MUT}">{t}</span>'
        f'<button style="display: inline-flex; align-items: center; gap: 6px; height: 28px; box-sizing: border-box; '
        f'padding: 0 8px 0 10px; border: 1px solid var(--line); border-radius: 7px; background: none; {SMALL}; font-weight: 600">{v}{DOWN(p, 11)}</button></div>'
    )
    week_days = rad(p, "Week begins on", "Mac (Sun)", "Mac (Sun)", "Sun", "Mon", "Sat", pad=8)
    cal_disp = (
        f'<div role="dialog" aria-label="Calendar display" style="{POP}; box-shadow: none; width: 356px; padding: 10px 14px 12px">'
        f'<div style="padding-bottom: 10px; border-bottom: 1px solid var(--line)">'
        f'<span style="display: block; margin-bottom: 6px; {SMALL}; {MUT}">Week begins on</span>{week_days}</div>'
        f'<div style="margin-top: 4px">{choose_btn("Sort within a day", "Priority")}{choose_btn("Finished issues", "For 1 week")}</div>'
        f'<div style="margin-top: 4px; padding-top: 6px; border-top: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between">'
        f'<span style="{MUT}">Project bars</span><span style="margin-right: -6px">{switch(True, "")}</span></div>'
        f'<div style="margin-top: 6px; padding-top: 8px; border-top: 1px solid var(--line); {SMALL}; {MUT}">Kept for this view</div></div>'
    )
    p1 = (
        f'<div style="display: flex; gap: 20px; align-items: flex-start">{cal_disp}'
        f'<div style="flex: 1; min-width: 0">{msmall("Week start matches your Mac’s region at first. Picking Sunday, Monday or Saturday keeps that choice in this view.", 4)}'
        f'{msmall("Group by stays fixed to days on the calendar, so only what changes the grid is listed here.", 10)}</div></div>'
    )

    # Panel 2: Timeline Display menu
    time_disp = (
        f'<div role="dialog" aria-label="Timeline display" style="{POP}; box-shadow: none; width: 320px; padding: 10px 14px 12px">'
        f'{choose_btn("Sort issues by", "Start date")}'
        f'{choose_btn("Finished issues", "Show")}'
        f'<div style="margin-top: 6px; padding-top: 8px; border-top: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between">'
        f'<span style="{MUT}">Show “without dates” count</span><span style="margin-right: -6px">{switch(True, "")}</span></div>'
        f'<div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--line); {SMALL}; {MUT}">Kept for this view</div></div>'
    )
    p2 = (
        f'<div style="display: flex; gap: 20px; align-items: flex-start">{time_disp}'
        f'<div style="flex: 1; min-width: 0">{msmall("Timeline rows always group by project. Zoom (Week, Month, Quarter) stays in the bar above the dates.", 4)}</div></div>'
    )

    # Panel 3: Moving due date before start date
    p3 = (
        f'<div role="alertdialog" aria-label="Move the start date too?" style="{POP}; box-shadow: none; max-width: 520px; padding: 16px 18px 16px">'
        f'<h3 style="margin: 0; font-size: 16px; font-weight: 700">Move the start date too?</h3>'
        f'<p style="margin: 6px 0 0; line-height: 1.5; max-width: 56ch"><strong>NON-14</strong> is set to start on December 14. Moving its due date to <strong>December 11</strong> puts it before that.</p>'
        f'<div style="margin-top: 14px; display: flex; flex-wrap: wrap; gap: 8px">'
        f'<button style="{PRIM}">Move start to December 11</button>'
        f'<button style="{SEC}">Keep only the due date</button>'
        f'<button style="{QUIET}">Cancel</button></div>'
        f'{msmall("Nothing can be due before it starts. One Undo takes this back.", 10)}</div>'
    )

    # Panel 4: What "9 without dates" opens in Timeline
    undated_rows = [
        (19, "todo", "Look for duplicates before filing a new issue", True),
        (16, "todo", "Show who read a decision", False),
        (45, "backlog", "A sound when something is done", False),
        (56, "backlog", "Keep the place in a long list", False),
    ]
    urow = lambda n, st, t, on: (
        f'<li style="display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 8px; border-radius: 6px'
        f'{"; background: var(--sel); --ko: var(--sel)" if on else ""}">'
        f'{p.st(st, 15)}<span style="{SMALL}; {MUT}; flex: none">NON-{n}</span>'
        f'<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500">{t}</span>'
        f'{"<button style=\"" + SEC + "; height: 24px; padding: 0 8px; " + SMALL + "\">Set dates…</button>" if on else ""}</li>'
    )
    p4 = (
        f'<div role="dialog" aria-label="9 issues without dates" style="{POP}; box-shadow: none; padding: 10px 10px 9px">'
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 0 6px 8px">'
        f'{wave("--prog", 15)}<strong style="font-size: 14px">Claims and status</strong>'
        f'<span style="{SMALL}; {MUT}">9 without dates</span>'
        f'<span style="margin-left: auto; display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 8px; '
        f'border: 1px solid var(--line); border-radius: 6px; {SMALL}; {MUT}">{p.ic("search", 13)}Find one</span></div>'
        f'<ul style="{UL}">{"".join(urow(*r) for r in undated_rows)}</ul>'
        f'<p style="margin: 6px 6px 0; padding-top: 7px; border-top: 1px solid var(--line); {SMALL}; {MUT}">5 more below · Drag onto the timeline, or press {kbd("D")}.</p></div>'
    )

    panels = [
        ("Calendar: Display menu", "including week start", p1),
        ("Timeline: Display menu", "order and finished issues", p2),
        ("Due date before start", "asked before saving", p3),
        ("“9 without dates” opened", "from a project on the timeline", p4),
    ]
    return wide_sheet(p, "Calendar and timeline: Display, dates and undated issues", "Calendar and timeline: Display, dates and undated issues", panels, 2, 720, tight=True)


# ================================================================
# 3. MAP (task-13-report.md)
# ================================================================

def MapCircle():
    """Map showing a circle ('Waits in a circle', return line arcing over the boxes),
    an issue blocked by the circle ('No chain, only a circle'), and a line being drawn with its footer sentence."""
    p = Page()
    bw, bh = 186, 110
    spots = {
        33: (442, 162, "circle"),
        34: (684, 162, "circle"),
        35: (926, 162, "circle"),
        36: (926, 336, "blocked"),
        14: (46, 326, "begin"),
        17: (294, 326, ""),
        15: (294, 504, "draw"),
        12: (628, 504, "target"),
    }
    # Custom SVG edges: circle arrows + return curve over the top + normal arrow + active dragged arrow
    def curve(a, b, color, w=2.0, dashed=False):
        ax, ay, _ = spots[a]
        bx, by, _ = spots[b]
        if a == 35 and b == 36:
            x1, y1, x2, y2 = ax + bw / 2, ay + bh, bx + bw / 2, by - 10
            return (
                f'<path d="M{x1} {y1} L{x2} {y2}" fill="none" style="stroke: {color}" stroke-width="{w}"></path>'
                f'<path d="M{x2 - 6} {y2 - 1} l6 10 6-10z" style="fill: {color}"></path>'
            )
        x1, y1, x2, y2 = ax + bw, ay + bh / 2, bx - 10, by + bh / 2
        m = (x1 + x2) / 2
        dash = 'stroke-dasharray="5 5"' if dashed else ""
        return (
            f'<path d="M{x1} {y1} C{m} {y1} {m} {y2} {x2} {y2}" fill="none" style="stroke: {color}" stroke-width="{w}" {dash}></path>'
            f'<path d="M{x2 - 1} {y2 - 6} l10 6-10 6z" style="fill: {color}"></path>'
        )

    # Return line of the circle arching clearly ABOVE the three boxes
    x_from = spots[35][0] + bw / 2
    x_to = spots[33][0] + bw / 2
    y_top = spots[33][1]
    back_arc = (
        f'<path d="M{x_from} {y_top} C{x_from} {y_top - 96} {x_to} {y_top - 96} {x_to} {y_top - 11}" '
        f'fill="none" style="stroke: var(--stuck)" stroke-width="2.5"></path>'
        f'<path d="M{x_to - 6} {y_top - 12} l6 11 6-11z" style="fill: var(--stuck)"></path>'
    )
    # Active line being drawn from NON-15 to NON-12
    draw_line = (
        curve(15, 12, "var(--acc)", 3.5)
        + f'<circle cx="{spots[15][0] + bw}" cy="{spots[15][1] + bh / 2}" r="5" style="fill: var(--acc)"></circle>'
    )
    svg = (
        f'<svg width="1194" height="740" viewBox="0 0 1194 740" aria-hidden="true" style="position: absolute; left: 0; top: 0">'
        f'{curve(33, 34, "var(--stuck)", 2.3)}{curve(34, 35, "var(--stuck)", 2.3)}{back_arc}'
        f'{curve(35, 36, "var(--mut)", 1.8)}{curve(14, 17, "var(--mut)", 1.8)}{draw_line}</svg>'
    )

    def card_box(n):
        x, y, k = spots[n]
        face = HAS_.get(n)
        border = "2px solid var(--stuck)" if k == "circle" else "2px solid var(--acc)" if k in ("draw", "target") else "1px solid var(--line)"
        bg = "var(--soft)" if k == "target" else "var(--card)"
        ko = "--soft" if k == "target" else "--card"
        foot_tag = ""
        if k == "circle":
            foot_tag = f'<span style="margin-top: auto; display: flex; align-items: center; gap: 5px; {SMALL}; font-weight: 600; color: var(--stuck)">{p.st("stuck", 14)}Waits in a circle</span>'
        elif k == "blocked":
            foot_tag = f'<span style="margin-top: auto; {SMALL}; {MUT}">Blocked by circle</span>'
        elif k == "begin":
            foot_tag = f'<span style="margin-top: auto; {SMALL}; font-weight: 600; color: var(--done)">Can begin</span>'
        elif k == "target":
            foot_tag = f'<span style="margin-top: auto; {SMALL}; font-weight: 600; color: var(--acc)">Drop here to wait</span>'
        return (
            f'<a {issue_link(n)} style="position: absolute; left: {x}px; top: {y}px; width: {bw}px; height: {bh}px; box-sizing: border-box; '
            f'padding: 9px 11px; border: {border}; border-radius: 10px; background: {bg}; --ko: var({ko}); '
            f'display: flex; flex-direction: column; gap: 4px">'
            f'<span style="display: flex; align-items: center; gap: 6px; height: 20px; {SMALL}; {MUT}">{p.st(KIND(n), 15)}NON-{n}'
            f'<span style="margin-left: auto; display: flex">{p.av(face, 20) if face else ""}</span></span>'
            f'<span style="font-weight: 600; line-height: 1.28; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2">{NAME(n)}</span>'
            f'{foot_tag}</a>'
        )

    note_card = (
        f'<div style="{POP}; position: absolute; left: 28px; top: 22px; width: 374px; padding: 12px 15px 13px; box-shadow: 0 4px 14px rgba(10, 14, 20, .1)">'
        f'<p style="margin: 0; display: flex; align-items: center; gap: 9px; font-size: 15px; font-weight: 700">'
        f'<span style="width: 24px; height: 4px; border-radius: 2px; background: var(--stuck)"></span>No chain, only a circle</p>'
        f'<p style="margin: 5px 0 0; line-height: 1.48; {MUT}">NON-36 can’t begin: it waits for NON-35, and that one waits in a circle. '
        f'What can begin is <strong style="color: var(--ink)">NON-14</strong>. Once it is finished, 1 other issue can follow.</p></div>'
    )
    zoom = "".join(f'<button aria-label="{l}" style="width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 6px; background: none; font-size: 18px; font-weight: 600">{t}</button>' for l, t in (("Closer", "+"), ("Further away", "−")))
    zoom_box = f'<div style="{POP}; position: absolute; right: 18px; bottom: 48px; padding: 3px; box-shadow: none">{zoom}</div>'
    foot_bar = (
        f'<div style="position: absolute; left: 0; right: 0; bottom: 0; height: 42px; padding: 0 18px 0 28px; '
        f'border-top: 1px solid var(--line); background: var(--panel); --ko: var(--panel); display: flex; align-items: center; justify-content: space-between; {SMALL}">'
        f'<span role="status" style="display: inline-flex; align-items: center; gap: 8px; font-weight: 600; color: var(--acc)">'
        f'<span style="width: 10px; height: 10px; border-radius: 5px; background: var(--acc)"></span>'
        f'Let go to make NON-12 wait for NON-15. <span style="font-weight: 400; {MUT}">Press {kbd("Esc")} to cancel.</span></span>'
        f'<span style="{MUT}">React Flow</span></div>'
    )
    dots = "background-image: radial-gradient(color-mix(in srgb, var(--mut) 30%, transparent) 1px, transparent 1.2px); background-size: 22px 22px"
    canvas = (
        f'<div role="group" aria-label="Map: what waits for what" style="position: relative; flex: 1; min-height: 0; overflow: hidden; '
        f'border-top: 1px solid var(--line); background-color: var(--well); {dots}">'
        f'{svg}{"".join(card_box(n) for n in spots)}{note_card}{zoom_box}{foot_bar}</div>'
    )
    extra = f'<span style="margin-left: 10px; display: inline-flex; align-items: center; gap: 9px; {MUT}">Longest by {seg(p, "Steps", "Steps", "Planned days")}</span>'
    return screen("Map: a circle and drawing a line", p, seen(p, "map", canvas, extra=extra))


def MapStates():
    """Six map states: Planned days + box menu, chosen line + circle refusal, Tie two issues together,
    back from Draw all of it, loading and layout failure, and filter matches nothing tied."""
    p = Page()

    # Panel 1: Planned days note + box three-dots menu
    days_note = subbox(
        f'<p style="margin: 0; display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 700">'
        f'<span style="width: 20px; height: 4px; border-radius: 2px; background: var(--acc)"></span>Longest chain, 14 planned days</p>'
        f'<p style="margin: 4px 0 0; {SMALL}; line-height: 1.45; {MUT}">4 issues have no start or due date, so each counts as 1 day.</p>',
        pad="10px 12px",
    )
    box_card = (
        f'<div style="position: relative; margin-top: 10px; display: flex; align-items: flex-start; gap: 10px">'
        f'<div style="flex: none; width: 176px; box-sizing: border-box; padding: 8px 10px; border: 2px solid var(--acc); border-radius: 9px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 5px; {SMALL}; {MUT}">{p.st("progress", 14)}NON-34'
        f'<span style="margin-left: auto; display: flex; align-items: center; gap: 3px">{p.av("Niddy", 18)}'
        f'<span style="width: 22px; height: 22px; display: grid; place-items: center; border-radius: 5px; background: var(--sel); --ko: var(--sel); color: var(--ink)">{p.ic("more", 14)}</span></span></div>'
        f'<span style="display: block; margin-top: 4px; {SMALL}; font-weight: 600; line-height: 1.28">{NAME(34)}</span></div>'
        f'<div role="menu" aria-label="Links of NON-34" style="{POP}; box-shadow: none; flex: 1; min-width: 0; padding: 4px">'
        f'{menuline(p.ic("plus", 14), "Blocks…", extra="min-height: 28px; font-size: 13px")}'
        f'{menuline(p.ic("plus", 14), "Is blocked by…", on=True, extra="min-height: 28px; font-size: 13px")}'
        f'{hr("4px 3px")}'
        f'{menuline(p.ic("close", 13, MUT), "Remove: waits for NON-33", extra="min-height: 26px; font-size: 13px")}'
        f'{menuline(p.ic("close", 13, MUT), "Remove: blocks NON-35", extra="min-height: 26px; font-size: 13px")}'
        f'</div></div>'
    )
    p1 = days_note + box_card

    # Panel 2: Chosen line ("Take it away") & circle refusal line (red)
    chosen_svg = (
        '<svg width="100%" height="58" viewBox="0 0 380 58" aria-hidden="true" style="display: block">'
        '<rect x="2" y="10" width="96" height="38" rx="8" fill="var(--card)" stroke="var(--line)"></rect>'
        '<text x="16" y="34" font-size="13" font-weight="600" fill="var(--ink)" font-family="inherit">NON-14</text>'
        '<rect x="282" y="10" width="96" height="38" rx="8" fill="var(--card)" stroke="var(--line)"></rect>'
        '<text x="296" y="34" font-size="13" font-weight="600" fill="var(--ink)" font-family="inherit">NON-17</text>'
        '<path d="M98 29 L272 29" fill="none" stroke="var(--acc)" stroke-width="3.5"></path>'
        '<path d="M271 23 l10 6-10 6z" fill="var(--acc)"></path></svg>'
    )
    chosen_pop = (
        f'<div style="position: relative; padding: 12px 10px 26px; border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'{chosen_svg}'
        f'<div role="menu" aria-label="Selected line" style="{POP}; position: absolute; left: 50%; bottom: 6px; transform: translateX(-50%); padding: 3px">'
        f'<button style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 0; border-radius: 6px; background: var(--sel); --ko: var(--sel); {SMALL}; font-weight: 600; white-space: nowrap">'
        f'{p.ic("trash", 14, "color: var(--stuck)")}Take it away</button></div></div>'
    )
    refuse_svg = (
        '<svg width="100%" height="44" viewBox="0 0 380 44" aria-hidden="true" style="display: block">'
        '<rect x="2" y="4" width="96" height="34" rx="8" fill="var(--card)" stroke="var(--stuck)" stroke-width="1.5"></rect>'
        '<text x="16" y="26" font-size="13" font-weight="600" fill="var(--ink)" font-family="inherit">NON-36</text>'
        '<rect x="282" y="4" width="96" height="34" rx="8" fill="var(--card)" stroke="var(--stuck)" stroke-width="1.5"></rect>'
        '<text x="296" y="26" font-size="13" font-weight="600" fill="var(--ink)" font-family="inherit">NON-21</text>'
        '<path d="M98 21 L272 21" fill="none" stroke="var(--stuck)" stroke-width="3" stroke-dasharray="6 4"></path>'
        '<path d="M271 15 l10 6-10 6z" fill="var(--stuck)"></path></svg>'
    )
    refuse_box = (
        f'<div style="margin-top: 12px; padding: 10px 12px; border: 1px solid var(--stuck); border-radius: 9px; background: var(--card); --ko: var(--card)">'
        f'{refuse_svg}'
        f'<p role="alert" style="margin: 6px 0 0; {SMALL}; font-weight: 600; color: var(--stuck); line-height: 1.4">'
        f'Can’t link: NON-21 already leads to NON-36, so this would make a circle.</p></div>'
    )
    p2 = chosen_pop + refuse_box

    # Panel 3: "Tie two issues together..." two-step search
    def step_find(step_title, query, rows):
        return (
            f'<div style="{POP}; box-shadow: none; padding: 8px 9px">'
            f'<p style="margin: 0 0 6px; {SMALL}; {B}">{step_title}</p>'
            f'<div style="display: flex; align-items: center; gap: 7px; height: 30px; padding: 0 8px; border: 1px solid var(--acc); border-radius: 7px; margin-bottom: 5px; {SMALL}">'
            f'{p.ic("search", 14, MUT)}<span>{query}{CARET}</span></div>'
            + "".join(
                menuline(p.st(KIND(n), 15), f'<span style="{SMALL}; {MUT}; margin-right: 6px">NON-{n}</span>{NAME(n)}', "", on, "min-height: 28px; padding: 2px 7px; font-size: 13px")
                for n, on in rows
            )
            + '</div>'
        )
    p3 = (
        step_find("1. Which one has to wait?", "card", [(12, True), (23, False)])
        + '<div style="height: 10px"></div>'
        + step_find("2. NON-12 is blocked by…", "linear", [(21, True), (34, False)])
    )

    # Panel 4: Way back from "Draw all of it" and "31 more"
    back_all = subbox(
        f'<p style="margin: 0; font-size: 15px; font-weight: 700">All 512 issues drawn</p>'
        f'<p style="margin: 4px 0 11px; {SMALL}; line-height: 1.45; {MUT}">Showing the whole piece around NON-21. Moving around can feel slower.</p>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Back to the longest chain</button>',
        pad="12px 14px",
    )
    back_branch = subbox(
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'<span style="flex: 1; {SMALL}; line-height: 1.4"><strong>31 issues</strong> expanded from NON-16</span>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Fold them again</button></div>',
        pad="10px 12px",
        extra="margin-top: 12px",
    )
    p4 = back_all + back_branch + msmall("Returning to the compact view keeps your place on the longest chain.", 10)

    # Panel 5: Working it out (after 0.6s) & when layout fails
    working = quietbox(
        f'<div style="display: flex; align-items: center; gap: 11px">'
        f'{p.ic("away", 22, "color: var(--acc)")}'
        f'<div style="line-height: 1.4"><strong style="font-size: 14px">Working out where things stand…</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Looking for the longest chain. You can keep working.</span></div></div>',
        pad="13px 14px",
    )
    failed = subbox(
        f'<div style="display: flex; align-items: flex-start; gap: 11px">'
        f'<span style="display: flex; padding-top: 2px">{p.st("stuck", 20)}</span>'
        f'<div style="flex: 1; line-height: 1.45"><strong style="font-size: 14px">Couldn’t draw the map</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">The layout stopped before it finished. Nothing was lost.</span>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; margin-top: 9px; {SMALL}">Try again</button></div></div>',
        pad="13px 14px",
        extra="margin-top: 12px; border-color: var(--stuck)",
    )
    p5 = working + failed + msmall("The working note shows only if layout takes longer than 0.6 seconds.", 10)

    # Panel 6: Nothing matching the filter is tied
    p6 = (
        f'<div style="height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 8px 12px">'
        f'<span style="display: flex; margin-bottom: 8px; color: var(--acc)">{p.ic("map", 30)}</span>'
        f'<h3 style="margin: 0; font-size: 16px; font-weight: 700">Nothing that fits this filter waits for anything</h3>'
        f'<p style="margin: 5px 0 14px; max-width: 38ch; {SMALL}; line-height: 1.5; {MUT}">3 issues match your filter, and none of them is tied to another.</p>'
        f'<div style="display: flex; gap: 8px"><button style="{SEC}; height: 30px; {SMALL}">Show all issues</button>'
        f'<button style="{QUIET}; height: 30px; {SMALL}">Tie two issues together…</button></div></div>'
    )

    panels = [
        ("Planned days, and a box’s menu", "three dots beside the portrait", p1),
        ("Chosen line, and a circle refused", "taking a line away, or why not", p2),
        ("“Tie two issues together…”", "two searches, one after the other", p3),
        ("Back from “Draw all of it”", "and folding “31 more” again", p4),
        ("While it works, and if it fails", "quiet states on the map", p5),
        ("Filtered, nothing is tied", "when no matching issue has links", p6),
    ]
    return wide_sheet(p, "Map: planned days, menus, lines and quiet states", "Map: planned days, menus, lines and quiet states", panels, 3, 810, tight=True)


# ================================================================
# 4. SNOOZE, KEYS, FIELDS, FAVORITES, QUICK-ADD & APPEARANCE (task-yours-pages-report.md)
# ================================================================

def snoozed_card(p, n, until_text, extra_flag=None, small=False):
    """A snoozed card on the board: quiet dashed frame, real status/flags kept in sight, moon + until when + Wake it."""
    _, pr, title_ = ISS[n]
    flag_row = f'<span>{flag(p, *extra_flag)}</span>' if extra_flag else ""
    moon_row = (
        f'<div style="margin-top: 2px; padding-top: {"7px" if small else "8px"}; border-top: 1px solid var(--line); '
        f'display: flex; align-items: center; gap: {5 if small else 6}px">'
        f'{p.ic("moon", 15, "color: var(--acc)")}'
        f'<span style="flex: 1; min-width: 0; {SMALL}; line-height: 1.25; {MUT}{"" if small else "; white-space: nowrap; overflow: hidden; text-overflow: ellipsis"}">{until_text}</span>'
        f'<button style="flex: none; height: 24px; padding: 0 {7 if small else 9}px; border: 1px solid var(--line); border-radius: 6px; '
        f'background: var(--card); --ko: var(--card); {SMALL}; font-weight: 600; white-space: nowrap">Wake it</button></div>'
    )
    return (
        f'<div style="--ko: var(--panel); display: flex; flex-direction: column; gap: {7 if small else 8}px; '
        f'padding: {"9px 10px 10px" if small else "11px 12px 11px"}; border: 1.5px dashed var(--line); '
        f'border-radius: 8px; background: var(--panel)">'
        f'<span style="display: flex; align-items: center; justify-content: space-between; {SMALL}; {MUT}">NON-{n}{p.pri(pr)}</span>'
        f'<a {issue_link(n)} style="font-size: {14 if small else 15}px; font-weight: 600; line-height: 1.3; text-wrap: pretty">{title_}</a>'
        f'{flag_row}{moon_row}</div>'
    )


def SnoozedBoard(small=False, mode="Light"):
    """Board showing snoozed cards (moon, until when, Wake it) and the Snoozed entry in the Filter menu."""
    p = Page()
    body = boardbody(p, small)
    # Replace NON-17 and NON-36 cards with their snoozed versions while keeping all their real flags in sight.
    c17 = fcard(p, 17, small)
    c36 = fcard(p, 36, small)
    assert c17 in body and c36 in body
    s17 = snoozed_card(p, 17, "Until Dec 21", ("yours", "Flagged by you"), small)
    s36 = snoozed_card(p, 36, "Until you wake it", ("blocked", "Blocked by NON-35"), small)
    if small:
        # In the smallest window, place both snoozed cards at the top of To do so both Wake it buttons stay above the fold.
        body = body.replace(c36, "", 1).replace(c17, s17 + s36, 1)
    else:
        body = body.replace(c17, s17, 1).replace(c36, s36, 1)

    if small:
        chip_ = (
            f'<span style="--ko: var(--card); display: inline-flex; align-items: center; height: 28px; box-sizing: border-box; '
            f'border: 1px solid var(--line); border-radius: 7px; background: var(--card); {SMALL}">'
            f'<span style="display: inline-flex; align-items: center; gap: 6px; padding: 0 3px 0 9px; white-space: nowrap">'
            f'{p.ic("moon", 14, "color: var(--acc)")}<span><span style="{MUT}">Snoozed</span> <span style="{B}">shown too</span></span></span>'
            f'<button aria-label="Hide snoozed again" style="width: 24px; height: 26px; display: grid; place-items: center; padding: 0; border: 0; background: none; {MUT}">{p.ic("close", 12)}</button></span>'
        )
        bar = f'<div style="display: flex; align-items: center; gap: 8px; padding: 0 10px 8px">{chip_}<span style="margin-left: auto; {SMALL}; {MUT}">2 snoozed shown</span></div>'
        inner = projhead(p, "issues", True) + viewswitcher(p, "board", True) + bar + body
        return screen("Snoozed cards on the board, smallest window", p, sidebar(p, "board", True) + main(inner), True, mode=mode)

    # Full-size: Filter button open showing the Snoozed entry and its three choices.
    m = lambda ic: p.ic(ic, 16)
    ch = f'<span style="display: flex; {MUT}">{p.ic("chevron", 14)}</span>'
    kinds = [
        (m("flag"), "Flag"), (p.st("todo", 16), "Status"), (m("crew"), "Who has it"),
        (p.pri("high", 16), "Priority"), (m("tag"), "Label"), (m("calendar"), "Due"),
        (p.ic("moon", 16, "color: var(--acc)"), "Snoozed"), (m("person"), "Owner"), (m("shape"), "Type"),
    ]
    left_list = "".join(menuline(ic, t, ch, on=t == "Snoozed") for ic, t in kinds)
    snooze_opts = [
        ("Hide snoozed", "The usual", False),
        ("Show snoozed too", "With a moon and Wake it", True),
        ("Only snoozed", "2 issues", False),
    ]
    right_opts = "".join(
        menuline(
            f'<span style="width: 16px; display: flex">{p.ic("check", 15, "color: var(--acc)") if on else ""}</span>',
            f'{t}<span style="display: block; {SMALL}; font-weight: 400; {MUT}">{sub}</span>',
            "",
            on=on,
            extra="padding: 7px 9px",
        )
        for t, sub, on in snooze_opts
    )
    fmenu = (
        f'<div role="dialog" aria-label="Filter" style="{POP}; position: absolute; z-index: 4; right: 0; top: 36px; '
        f'width: 472px; padding: 0; display: flex; overflow: hidden; font-weight: 400; color: var(--ink)">'
        f'<div style="width: 184px; padding: 6px; border-right: 1px solid var(--line)">{left_list}</div>'
        f'<div style="flex: 1; padding: 8px 6px 6px"><p style="margin: 0 9px 6px; {SMALL}; {B}; {MUT}">Snoozed issues</p>{right_opts}'
        f'<p style="margin: 8px 9px 4px; padding-top: 8px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.45; {MUT}">'
        f'Snoozed issues keep their status and their flags.</p></div></div>'
    )
    vbar = viewswitcher(p, "board")
    old_f = f'<button style="display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border: 0; border-radius: 7px; background: none; {MUT}; font-weight: 500">{p.ic("filter", 16)}Filter</button>'
    assert old_f in vbar
    new_f = (
        f'<span style="position: relative; display: flex">'
        f'<button aria-expanded="true" style="--ko: var(--sel); display: inline-flex; align-items: center; gap: 6px; height: 30px; '
        f'padding: 0 10px; border: 0; border-radius: 7px; background: var(--sel); font-weight: 600">{p.ic("filter", 16)}Filter</button>{fmenu}</span>'
    )
    vbar = vbar.replace(old_f, new_f, 1)
    return screen("Snoozed cards on the board, and the Snoozed filter", p, sidebar(p, "board") + main(projhead(p, "issues") + vbar + body), mode=mode)


def KeysRecord():
    """Choosing other keys for the small window: the listening moment ('Press the keys you want')."""
    p = Page()
    wait_cap = lambda t, active=False: (
        f'<kbd style="box-sizing: border-box; min-width: 48px; height: 48px; padding: 0 13px; display: grid; place-items: center; '
        f'border: {"2px solid var(--acc)" if active else "1.5px dashed var(--mut)"}; border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); font: inherit; font-size: 20px; font-weight: 600; '
        f'{"" if active else MUT}">{t}</kbd>'
    )
    caps = f'<span style="display: inline-flex; align-items: center; gap: 10px">{wait_cap("⌘")}<span style="{SMALL}; {MUT}">or</span>{wait_cap("⌃")}<span style="{MUT}; font-size: 16px">+</span>{wait_cap(CARET, True)}</span>'
    inner = (
        f'<div style="padding: 24px 26px 22px">'
        f'<h2 style="margin: 0; font-size: 20px; font-weight: 700">Quick-Add shortcut</h2>'
        f'<p style="margin: 5px 0 0; font-size: 15px; line-height: 1.5; {MUT}">It opens a small window over any app, for a new issue.</p>'
        f'<div style="margin: 20px 0 0; padding: 28px 20px 24px; border: 2px solid var(--acc); border-radius: 12px; '
        f'background: var(--soft); --ko: var(--soft); text-align: center">'
        f'{caps}'
        f'<p role="status" style="margin: 18px 0 0; font-size: 17px; font-weight: 700">Press the keys you want</p>'
        f'<p style="margin: 4px 0 0; {MUT}">Include ⌘ or ⌃ with a letter, such as ⇧⌥⌘N. Press Esc to stop.</p></div></div>'
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 14px 20px; border-top: 1px solid var(--line)">'
        f'<button style="{SEC}">Cancel</button><span style="flex: 1"></span><button style="{SEC}">Leave it off</button></div>'
    )
    body = settings_frame(p, "prefs", "general", "General", general_body(p), right=saved(p))
    return page("Quick-Add shortcut: press the keys you want", p, body + veil(dialog("Quick-Add shortcut", 520, inner), 184))


def YoursStates():
    """Six small states: snoozing several and empty snoozed, own-field menu and link edit,
    favorite folders and empty sidebar, Quick-Add sending/2nd match/Add button, and shortcut dialog buttons."""
    p = Page()
    face_fn = desktop(p)[3]

    # Panel 1: Snoozing several issues + empty snoozed page
    bulk_snooze = subbox(
        f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px">'
        f'<strong style="font-size: 14px">Snooze 3 issues until</strong>{kbd("H")}</div>'
        f'<div style="display: flex; align-items: center; gap: 7px; padding: 6px 9px; margin-bottom: 6px; border-radius: 7px; background: var(--well); --ko: var(--well); {SMALL}">'
        f'{p.av("Merino", 18)}<span><strong>Merino has NON-14.</strong> Its claim ends.</span></div>'
        f'{choices(p, [("Tomorrow", "Thu, 8:00 AM"), ("Monday", "Dec 21, 8:00 AM"), ("Pick a day…", ""), ("No date", "Until you wake them")], on=1)}',
        pad="10px 10px 8px",
    )
    empty_snooze = quietbox(
        f'<div style="display: flex; align-items: center; gap: 11px">'
        f'{p.ic("moon", 22, "color: var(--acc)")}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4"><strong style="font-size: 14px">Nothing is snoozed</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Press H on any issue to put it away.</span></div>'
        f'<button style="{SEC}; height: 28px; padding: 0 9px; {SMALL}">Show all</button></div>',
        pad="10px 12px",
        extra="margin-top: 10px",
    )
    p1 = bulk_snooze + empty_snooze

    # Panel 2: Own-field menu + link edit pencil & open edit box
    field_menu = (
        f'<div role="menu" aria-label="Field How much it helps" style="{POP}; box-shadow: none; width: 224px; padding: 5px">'
        f'{menuline(p.ic("write", 15), "Rename…", on=True, extra="min-height: 30px; font-size: 13px")}'
        f'{menuline(p.ic("list", 15), "Edit choices…", extra="min-height: 30px; font-size: 13px")}'
        f'{hr("4px 3px")}'
        f'{menuline(p.ic("trash", 15), "Put it in the trash", extra="min-height: 30px; font-size: 13px")}'
        f'<p style="margin: 5px 8px 3px; padding-top: 6px; border-top: 1px solid var(--line); {SMALL}; {MUT}">A field keeps its kind.</p></div>'
    )
    link_rest = subbox(
        f'<div style="display: flex; align-items: center; gap: 8px; {SMALL}">'
        f'<span style="{MUT}; flex: none; width: 108px">Where to read</span>'
        f'<a style="flex: 1; min-width: 0; font-weight: 500; text-decoration: underline; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">How claims work</a>'
        f'<button aria-label="Edit link" style="flex: none; width: 26px; height: 26px; display: grid; place-items: center; '
        f'border: 1px solid var(--line); border-radius: 6px; background: var(--panel); color: var(--ink)">{p.ic("write", 13)}</button></div>',
        pad="8px 10px",
    )
    link_edit = subbox(
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<span role="textbox" aria-label="Link address" style="flex: 1; min-width: 0; height: 28px; box-sizing: border-box; '
        f'padding: 0 8px; border: 1px solid var(--acc); border-radius: 6px; line-height: 26px; {SMALL}; overflow: hidden; white-space: nowrap">https://example.com/claims{CARET}</span>'
        f'<button style="{PRIM}; height: 28px; padding: 0 9px; {SMALL}">Save</button></div>',
        pad="8px 10px",
        extra="margin-top: 8px",
    )
    p2 = f'<div style="display: flex; flex-direction: column; gap: 12px">{field_menu}<div>{link_rest}{link_edit}</div></div>'

    # Panel 3: Favorites (new folder, folder menu, sidebar without favorites)
    new_fol = subbox(
        f'<strong style="font-size: 14px">New folder</strong>'
        f'<div style="margin-top: 7px; display: flex; gap: 6px">'
        f'<span role="textbox" aria-label="Folder name" style="flex: 1; height: 30px; box-sizing: border-box; padding: 0 9px; border: 1px solid var(--acc); border-radius: 7px; line-height: 28px; {SMALL}; font-weight: 500">Morning check{CARET}</span>'
        f'<button style="{PRIM}; height: 30px; padding: 0 10px; {SMALL}">Add</button></div>',
        pad="10px 11px",
    )
    fol_menu = (
        f'<div role="menu" aria-label="Folder Every morning" style="{POP}; box-shadow: none; margin-top: 10px; padding: 5px">'
        f'{menuline(p.ic("write", 15), "Rename", on=True, extra="min-height: 28px; font-size: 13px")}'
        f'{menuline(p.ic("trash", 15), "Remove folder", extra="min-height: 28px; font-size: 13px")}'
        f'<p style="margin: 5px 8px 3px; padding-top: 6px; border-top: 1px solid var(--line); {SMALL}; {MUT}">Its favorites stay in the sidebar.</p></div>'
    )
    no_favs = quietbox(
        f'<p style="margin: 0; {SMALL}; line-height: 1.45"><strong>No favorites yet:</strong> the Favorites group stays hidden and “On shift now” keeps full lines until you press the star or {kbd("⌥", "F")}.</p>',
        pad="9px 11px",
        extra="margin-top: 10px",
    )
    p3 = new_fol + fol_menu + no_favs

    # Panel 4: Quick-Add while sending & 2nd match selected + pointer Add button
    sending = (
        f'<div style="border: 1px solid var(--line); border-radius: 12px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 11px 13px">'
        f'{face_fn(26)}<span style="flex: 1; min-width: 0; font-size: 15px; font-weight: 600; {MUT}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">A card jumps when I drag it fast</span>'
        f'<span role="status" style="display: inline-flex; align-items: center; gap: 5px; {SMALL}; font-weight: 600; color: var(--acc); white-space: nowrap">{p.ic("away", 14)}Adding it…</span></div></div>'
    )
    second_match = (
        f'<div style="margin-top: 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-bottom: 1px solid var(--line)">'
        f'{face_fn(24)}<span style="flex: 1; font-size: 15px; font-weight: 600">linear labels{CARET}</span>'
        f'<button style="{PRIM}; height: 28px; padding: 0 11px; {SMALL}">Add</button></div>'
        f'<div style="padding: 6px 7px">'
        f'<p style="margin: 0 0 3px; padding: 0 6px; {SMALL}; font-weight: 600; {MUT}">Is it one of these?</p>'
        f'<div style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 7px; border-radius: 6px; {SMALL}">{p.st("progress", 14)}<span style="{MUT}">NON-34</span><span style="flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{NAME(34)}</span></div>'
        f'<div style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 7px; border-radius: 6px; background: var(--sel); --ko: var(--sel); {SMALL}">{p.st("stuck", 14)}<span style="{MUT}">NON-21</span><span style="flex: 1; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{NAME(21)}</span></div>'
        f'</div>'
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-top: 1px solid var(--line); {SMALL}; {MUT}">'
        f'<span>{kbd("Enter")} Open NON-21</span><span>{kbd("↑", "↓")} Move</span><span style="margin-left: auto">{kbd("Esc")} Keep</span></div></div>'
    )
    p4 = sending + second_match + msmall("When the mark is on the 2nd issue, ↑ moves up instead of back to your words. “Add” also files with the pointer.", 8)

    # Panels 5 & 6: Exact dialog buttons for every shortcut answer
    def key_dlg(keys_lbl, mark, headline, desc, left_btns, right_btns):
        return (
            f'<div style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
            f'<div style="padding: 11px 13px">'
            f'<div style="display: flex; align-items: center; gap: 8px">{mark}<strong style="font-size: 14px">{headline}</strong>'
            f'<span style="margin-left: auto">{kbd(*keys_lbl)}</span></div>'
            f'<p style="margin: 4px 0 0 26px; {SMALL}; line-height: 1.4; {MUT}">{desc}</p></div>'
            f'<div style="display: flex; align-items: center; gap: 6px; padding: 8px 11px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
            f'{left_btns}<span style="flex: 1"></span>{right_btns}</div></div>'
        )
    sb = lambda t, prim=False: f'<button style="{PRIM if prim else SEC}; height: 28px; padding: 0 9px; {SMALL}">{t}</button>'
    p5 = (
        key_dlg(("⌃", "⌥", "N"), p.ic("away", 18, "color: var(--prog)"), "VoiceOver uses these keys", "If you never use VoiceOver, you can take them anyway.", sb("Choose other keys…"), sb("Cancel") + sb("Use them anyway"))
        + '<div style="height: 10px"></div>'
        + key_dlg(("⌘", "Space"), p.ic("blocked", 18, MUT), "These keys are taken", "macOS already uses ⌘ Space for Spotlight.", sb("Choose other keys…"), sb("Cancel") + sb("Leave it off"))
        + msmall("Same buttons for “One key is missing” and “Not with a key for sound”.", 8)
    )
    p6 = (
        key_dlg(("⇧", "⌥", "⌘", "N"), p.ic("away", 18, "color: var(--prog)"), "It didn’t arrive", "15 seconds passed. Another app may be using them.", sb("Choose other keys…"), sb("Try again") + sb("Leave it off"))
        + '<div style="height: 12px"></div>'
        + key_dlg(("⇧", "⌥", "⌘", "N"), p.st("done", 18), "It works", "From now on it opens the small window over any app.", sb("Choose other keys…"), sb("Done", True))
    )

    panels = [
        ("Snooze: several, and empty", "claim warning, none snoozed", p1),
        ("Own fields: menu and link", "field menu and link pencil", p2),
        ("Favorites: folders and empty", "new, menu, empty sidebar", p3),
        ("Quick-Add: sending, 2nd, Add", "pointer button, arrow hint", p4),
        ("Shortcut: VoiceOver and taken", "buttons inside the dialog", p5),
        ("Shortcut: retry and works", "buttons inside the dialog", p6),
    ]
    return wide_sheet(p, "Snooze, own fields, favorites, Quick-Add and its keys", "Snooze, own fields, favorites, Quick-Add and its shortcut dialog", panels, 3, 900, tight=True)


def LookStates():
    """Four Appearance states: saving a look and empty list, small-window button and compact Keep-them bar,
    font over 20 MB, and several font files dropped at once with plain errors."""
    p = Page()
    p.st("done"); p.st("stuck")

    # Panel 1: Save this look dialog + empty saved looks popover
    save_dlg = (
        f'<div role="dialog" aria-label="Save this look" style="{POP}; box-shadow: none; flex: 1; min-width: 0; padding: 13px 14px 12px">'
        f'<h3 style="margin: 0; font-size: 15px; font-weight: 700">Save this look</h3>'
        f'<p style="margin: 3px 0 9px; {SMALL}; {MUT}">Keeps colors, fonts, icons and row height. Its dark side is worked out for you.</p>'
        f'<span role="textbox" aria-label="Name of the look" style="display: block; height: 34px; box-sizing: border-box; padding: 0 10px; '
        f'border: 1px solid var(--acc); border-radius: 7px; line-height: 32px; font-weight: 600">Rainy Sunday{CARET}</span>'
        f'<div style="margin-top: 10px; display: flex; justify-content: flex-end; gap: 7px">'
        f'<button style="{SEC}; height: 30px; padding: 0 10px; {SMALL}">Cancel</button>'
        f'<button style="{PRIM}; height: 30px; padding: 0 11px; {SMALL}">Save look</button></div></div>'
    )
    empty_looks = (
        f'<div role="dialog" aria-label="Your saved looks" style="{POP}; box-shadow: none; flex: none; width: 256px; padding: 14px; text-align: center">'
        f'<span style="display: inline-flex; color: var(--acc); margin-bottom: 6px">{p.ic("star", 24)}</span>'
        f'<p style="margin: 0; font-size: 14px; font-weight: 700">No saved looks yet</p>'
        f'<p style="margin: 4px 0 12px; {SMALL}; line-height: 1.45; {MUT}">Save a combination of colors, fonts and icons to switch back anytime.</p>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">{p.ic("plus", 14)}Save this look…</button></div>'
    )
    p1 = f'<div style="display: flex; gap: 14px; align-items: stretch">{save_dlg}{empty_looks}</div>'

    # Panel 2: Small-window "Save this look..." location & compact "Keep them" bar
    small_menu = (
        f'<div style="{POP}; box-shadow: none; padding: 6px 8px">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; padding: 3px 6px 6px; {SMALL}; {MUT}">'
        f'<span style="{B}; color: var(--ink)">Your saved looks</span><span>At 960 × 640</span></div>'
        f'{menuline(p.ic("check", 15, "color: var(--acc)"), "Rainy Sunday", f"<span style=\"{SMALL}; {MUT}\">In use</span>", on=True, extra="min-height: 30px")}'
        f'{hr("5px 3px")}'
        f'{menuline(p.ic("plus", 15, "color: var(--acc)"), "Save this look…", extra="min-height: 30px; color: var(--acc)")}</div>'
    )
    kept_bar = (
        f'<div role="status" class="t-fleece-l" style="margin-top: 12px; display: flex; align-items: center; gap: 10px; '
        f'padding: 9px 11px 9px 13px; border: 1px solid var(--stuck); border-radius: 9px; background: var(--card); --ko: var(--card); color: var(--ink)">'
        f'<span style="display: flex; color: var(--stuck)">{p.st("stuck", 18)}</span>'
        f'<span style="flex: 1; {SMALL}; line-height: 1.4"><strong>3 colors are hard to read</strong> <span style="color: var(--mut)">(kept as you chose)</span></span>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">{p.ic("brush", 14)}Fix it for me</button></div>'
    )
    p2 = small_menu + kept_bar + msmall("Stays in the built-in light colors (Fleece) so it can always be read, even on unreadable backgrounds.", 8)

    # Panel 3: Font over 20 MB
    p3 = (
        f'<div role="alertdialog" aria-label="Add big font?" style="{POP}; box-shadow: none; padding: 16px 18px 15px">'
        f'<div style="display: flex; gap: 12px; align-items: flex-start">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("file", 22)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<h3 style="margin: 0; font-size: 16px; font-weight: 700">Handwriting.otf is 24.8 MB</h3>'
        f'<p style="margin: 4px 0 0; max-width: 50ch">A big font makes every start slower. Everything still works if you add it, and phones keep a built-in font over 6 MB.</p>'
        f'<div style="margin-top: 14px; display: flex; gap: 8px">'
        f'<button style="{SEC}">Cancel</button><button style="{SEC}">Add it anyway</button></div></div></div></div>'
    )

    # Panel 4: Several font files dropped at once, mixed good + bad
    p4 = (
        f'<div style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 11px 14px; background: var(--well); --ko: var(--well)">'
        f'{p.st("done", 18)}<span style="flex: 1; line-height: 1.35"><strong>Added 2 files as “Storybook”</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Storybook-Regular.ttf, Storybook-Bold.ttf</span></span></div>'
        f'<div style="padding: 10px 14px 12px">'
        f'<p style="margin: 0 0 8px; {SMALL}; font-weight: 600; color: var(--stuck)">2 files couldn’t be used</p>'
        f'<ul style="{UL}; display: flex; flex-direction: column; gap: 8px; {SMALL}; line-height: 1.45">'
        f'<li style="display: flex; gap: 8px"><span style="display: flex; padding-top: 1px">{p.st("stuck", 15)}</span>'
        f'<span><strong>Family.ttc</strong> · A font collection can’t be used. Drop one .ttf or .otf file for each weight.</span></li>'
        f'<li style="display: flex; gap: 8px"><span style="display: flex; padding-top: 1px">{p.st("stuck", 15)}</span>'
        f'<span><strong>Broken.ttf</strong> · This file couldn’t be read as a font.</span></li></ul></div></div>'
    )

    panels = [
        ("Saving a look, and none saved yet", "name dialog and empty list", p1),
        ("Small window, and after “Keep them”", "where Save lives at 960 × 640", p2),
        ("A font over 20 MB", "asked before adding", p3),
        ("Several font files at once", "good weights added, bad ones named", p4),
    ]
    return wide_sheet(p, "Appearance: saving a look, kept colors and font files", "Appearance: saving a look, small window, kept colors and font files", panels, 2, 690, tight=True)


# ================================================================
# 5. PROJECT OVERVIEW, GOALS & CYCLES (task-overview-pages-report.md)
# ================================================================

def _project_graph_with_marks(p, h=148):
    """Project graph extended with: vertical Due Jan 29 mark, shaded Paused 2 weeks band, and Issues | Points switch."""
    # Timeline spans BEGAN (Oct 19) to Feb 2, 2027 so Due Jan 29 sits cleanly inside the graph.
    until = datetime.date(2027, 2, 2)
    first = COURSE[0][0]
    span = (until - first).days
    px_pct = lambda d: (d - first).days / span * 100
    under = [
        (BEGAN, short(BEGAN)),
        (BEGAN + datetime.timedelta(28), short(BEGAN + datetime.timedelta(28))),
        (TODAY, "Today"),
        (datetime.date(2027, 1, 29), "Due Jan 29"),
    ]
    g = graph(COURSE, 50, [(0, "0"), (20, "20"), (40, "40")], h, under, until=until, left=30, right=86)
    # Inject paused-weeks shaded band (Nov 2 to Nov 15) and vertical dashed Due Jan 29 line inside the plot area.
    p_left = px_pct(datetime.date(2026, 11, 2))
    p_width = px_pct(datetime.date(2026, 11, 16)) - p_left
    due_x = px_pct(datetime.date(2027, 1, 29))
    extras = (
        f'<span aria-hidden="true" style="position: absolute; left: {p_left:.2f}%; width: {p_width:.2f}%; top: 0; bottom: 0; '
        f'background: color-mix(in srgb, var(--mut) 11%, transparent); border-left: 1px dashed var(--line); border-right: 1px dashed var(--line)">'
        f'<span style="position: absolute; top: 4px; left: 50%; transform: translateX(-50%); {SMALL}; {MUT}; white-space: nowrap">Paused, 2 wk</span></span>'
        f'<span aria-hidden="true" style="position: absolute; left: {due_x:.2f}%; top: 0; bottom: 0; border-left: 1.5px dashed var(--prog)">'
        f'<span style="position: absolute; top: 4px; right: 6px; {SMALL}; font-weight: 600; color: var(--prog); white-space: nowrap">Due Jan 29</span></span>'
    )
    anchor = '<div style="position: absolute; inset: 0 0 0 30px">'
    assert anchor in g
    return g.replace(anchor, anchor + extras, 1)


def ProjectStepAdd(mode="Light"):
    """Project Overview: adding a step inline, grips and menus on steps, a draft update waiting with 'Publish' and 'Say something',
    and the graph with Due Jan 29, Paused 2 weeks, and Issues | Points."""
    p = Page()
    goal = '<p style="margin: 0; max-width: 62ch; font-size: 16px; line-height: 1.45">Every issue has one agent at most, and you always see who has what.</p>'

    def step_with_grip(i):
        t, when, st, all_, done, begun = STEPS[i]
        now_ = f'<span style="padding: 1px 8px; border-radius: 6px; background: var(--soft); color: var(--acc); {SMALL}; {B}">Now</span>' if i == HERE else ""
        how = f'<span style="flex: none; width: 138px; {SMALL}; font-variant-numeric: tabular-nums"><span style="{B}">{done} of {all_}</span> done{f", {begun} begun" if begun else ""}</span>'
        return (
            f'<li style="display: flex; align-items: center; gap: 10px; min-height: 44px; border-top: 1px solid var(--line)">'
            f'{GRIP}{p.st(st, 17)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="display: flex; align-items: center; gap: 8px; {B}">{t}{now_}</span>'
            f'<span style="{SMALL}; {MUT}">{when}</span></span>{progress(done, all_, "132px")}{how}{more(p)}</li>'
        )

    add_card = (
        f'<li style="padding: 11px 13px 12px; border-top: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">'
        f'<div style="border: 1.5px solid var(--acc); border-radius: 9px; background: var(--card); --ko: var(--card); padding: 11px 13px; display: flex; flex-direction: column; gap: 9px">'
        f'<div style="display: flex; gap: 10px">'
        f'<span role="textbox" aria-label="Milestone name" style="flex: 1; height: 34px; box-sizing: border-box; padding: 0 11px; border: 1px solid var(--acc); border-radius: 7px; line-height: 32px; font-weight: 600">Bring old comments across{CARET}</span>'
        f'<span role="textbox" aria-label="Short note" style="flex: 1; height: 34px; box-sizing: border-box; padding: 0 11px; border: 1px solid var(--line); border-radius: 7px; line-height: 32px; {MUT}">Short note, if it helps</span></div>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">'
        f'{pick(p.ic("calendar", 14), "February 2027")}'
        f'{rad(p, "How sure", "Month", "Day", "Month", "Quarter", "Year", pad=8)}'
        f'<span style="flex: 1"></span>'
        f'<button style="{SEC}; height: 30px; padding: 0 10px; {SMALL}">Cancel</button>'
        f'<button style="{PRIM}; height: 30px; padding: 0 11px; {SMALL}">Add milestone</button></div></div></li>'
    )
    steps_sec = (
        f'<section>{head("Milestones", f"{sum(s[2] == "done" for s in STEPS)} of {len(STEPS)} finished", add(p, "Add a milestone"))}'
        f'<ul style="{UL}; margin-top: 4px; border-bottom: 1px solid var(--line)">'
        f'{"".join(step_with_grip(i) for i in range(len(STEPS)))}{add_card}</ul></section>'
    )

    graph_controls = (
        f'<span style="display: inline-flex; align-items: center; gap: 12px">'
        f'{rad(p, "Measure", "Issues", "Issues", "Points", pad=8)}'
        f'<button style="{LINK}; {SMALL}">Show as a table</button></span>'
    )
    said = (
        f'<p style="margin: 3px 0 10px; font-size: 14px; line-height: 1.5">'
        f'If it goes on like the last 8 weeks, it is finished <strong>between January 24 and February 12</strong>. '
        f'<span style="font-weight: 600; color: var(--prog)">Due January 29.</span> '
        f'<span style="{MUT}">2 paused weeks aren’t counted.</span></p>'
    )
    course = (
        f'<section>{head("Issues, week by week", "", graph_controls)}{said}'
        f'<figure aria-label="Issues of the project, week by week, with due date January 29" style="margin: 0">{_project_graph_with_marks(p, 152)}</figure></section>'
    )

    # Right aside: draft update waiting with Publish, Edit draft, and Say something (opens Room)
    counted_items = [(5, "done"), (1, "added"), (2, "sent back"), (1, "stuck")]
    num = lambda n, t: f'<li style="display: flex; align-items: baseline; gap: 5px"><button style="{LINK}; font-size: 14px; font-weight: 700">{n}</button>{t}</li>'
    draft_card = (
        f'<section aria-label="Draft update" style="padding: 14px 16px 15px; border: 1.5px solid var(--acc); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 8px">{pill("Draft", "acc")}<span style="{B}; font-size: 14px">Waiting to publish</span><span style="margin-left: auto; {SMALL}; {MUT}">2 hr ago</span></div>'
        f'<p style="margin: 10px 0 0">{health("risk", 16)}</p>'
        f'<p style="margin: 6px 0 0; line-height: 1.5; text-wrap: pretty">The import stops after the first page, so the second milestone will take until next week. Everything that is finished holds.</p>'
        f'<p style="margin: 9px 0 0; display: flex; align-items: center; gap: 7px; {SMALL}; {MUT}">{p.av("Distaff", 20)}Drafted by Distaff · 2 more finished since</p>'
        f'<div style="margin-top: 11px; padding-top: 10px; border-top: 1px solid var(--line)">'
        f'<h3 style="margin: 0 0 4px; {SMALL}; font-weight: 500; {MUT}">Counted by Nonlinear, since December 14</h3>'
        f'<ul style="{UL}; display: flex; flex-wrap: wrap; gap: 4px 14px; {SMALL}">{"".join(num(*c) for c in counted_items)}</ul></div>'
        f'<div style="margin-top: 13px; display: flex; flex-wrap: wrap; align-items: center; gap: 7px">'
        f'<button style="{PRIM}; height: 32px; padding: 0 13px">Publish</button>'
        f'<a href="UpdateWrite.dc.html" style="{SEC}; height: 32px; padding: 0 11px">Edit draft…</a>'
        f'<button style="{QUIET}; height: 32px; padding: 0 7px; gap: 5px; {SMALL}">{p.ic("rooms", 14)}Say something</button></div></section>'
    )
    facts_ = (
        prop("State", value(STRONG("Running")), wide=96)
        + prop("Lead", value(f'{p.av("Distaff", 20)}{STRONG("Distaff")}'), wide=96)
        + prop("From", value(STRONG(day(BEGAN))), wide=96)
        + prop("To", value(STRONG("January 29")), wide=96)
        + prop("Waits for", value(STRONG("No other project")), wide=96)
        + prop("Waits for this", value(f'{wave(PROJ[1][1], 16)}{STRONG(PROJ[1][0])}'), wide=96)
    )
    views_ = switcher(p, "Plan", "overview", ("overview", "stats", "Overview", "ProjectPlan"), ("goal", "goal", "Goal", "GoalRun"), ("updates", "text", "Updates", "UpdateWrite"))
    left = f'<div style="flex: 1; min-width: 0; box-sizing: border-box; padding: 12px 28px 0 18px; overflow: hidden; display: flex; flex-direction: column; gap: 16px">{goal}{steps_sec}{course}</div>'
    aside = f'<aside aria-label="About the project" style="flex: 0 0 372px; box-sizing: border-box; padding: 12px 18px 0 0; overflow: hidden; display: flex; flex-direction: column; gap: 14px">{draft_card}<dl style="margin: 0; padding: 0 14px">{facts_}</dl></aside>'
    return page("Project Overview: adding a milestone and draft update", p, side(p, "plan") + main(phead(p, "plan") + views_ + f'<div style="flex: 1; min-height: 0; display: flex">{left}{aside}</div>'), mode=mode)


def GoalNew():
    """Making a new initiative on the Roadmap: name, goal, state (Idea / Planned / Running), parent, target precision, projects."""
    p = Page()
    lab = lambda t: f'<span style="display: block; margin-bottom: 6px; {B}">{t}</span>'
    name_f = f'<div>{lab("What is it called?")}<div role="textbox" aria-label="Initiative name" style="box-sizing: border-box; height: 38px; padding: 8px 12px; border: 1px solid var(--acc); border-radius: 8px; font-size: 15px; font-weight: 600">Work without waiting{CARET}</div></div>'
    goal_f = f'<div>{lab("What it is for")}<div role="textbox" aria-label="Goal" style="box-sizing: border-box; min-height: 54px; padding: 8px 12px; border: 1px solid var(--line); border-radius: 8px; line-height: 1.45">Agents keep moving when one plan is full or the Mac sleeps.</div></div>'
    state_f = f'<div>{lab("State")}{rad(p, "State", "Planned", "Idea", "Planned", "Running", pad=12)}</div>'
    parent_f = (
        f'<div>{lab("Part of")}'
        f'<button aria-haspopup="listbox" style="display: flex; align-items: center; gap: 8px; width: 100%; box-sizing: border-box; height: 32px; '
        f'padding: 0 10px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); font-weight: 500">'
        f'{p.ic("goal", 15, "color: var(--acc)")}<span style="flex: 1; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">Linear isn’t needed any more</span>{DOWN(p, 12)}</button></div>'
    )
    until_f = (
        f'<div>{lab("Until")}<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">'
        f'{pick(p.ic("calendar", 14), "First quarter of 2027")}'
        f'{rad(p, "How sure", "Quarter", "Day", "Month", "Quarter", "Half-year", "Year", pad=9)}</div></div>'
    )
    proj_opts = [("Phone app", "--rev", True), ("Rooms", "--ask", True), ("Look and feel", "--merg", False)]
    projs_ul = (
        f'<ul style="{UL}; border: 1px solid var(--line); border-radius: 9px; overflow: hidden">'
        + "".join(
            f'<li style="display: flex; align-items: center; gap: 10px; height: 38px; padding: 0 12px{"; border-top: 1px solid var(--line)" if i else ""}">'
            f'{tick(p, on)}{wave(c, 16)}<span style="font-weight: 500">{n}</span></li>'
            for i, (n, c, on) in enumerate(proj_opts)
        )
        + '</ul>'
    )
    projs_f = f'<div>{lab("Projects")}{projs_ul}<p style="margin: 5px 0 0; {SMALL}; {MUT}">A project can belong to more than one initiative.</p></div>'
    body_ = f'<div style="padding: 15px 20px 18px; display: flex; flex-direction: column; gap: 14px">{name_f}{goal_f}<div style="display: grid; grid-template-columns: auto 1fr; gap: 16px; align-items: end">{state_f}{parent_f}</div>{until_f}{projs_f}</div>'
    d = dialog("New initiative", 620, title("New initiative", "A goal that holds projects, and smaller initiatives below it.") + body_ + footer("You can change all of this later.", "Cancel", f'<button style="{PRIM}">Add initiative</button>'))
    # Background: Roadmap
    bg_rows = []
    cols = "display: grid; grid-template-columns: minmax(0, 1fr) 268px 206px 160px; align-items: center; gap: 22px; padding: 0 22px 0 18px"
    for i, (deep, name, goal, said, own, until, open_) in enumerate(GOALS[:3]):
        names = below(i)
        lead = f'<span style="display: flex; transform: rotate(90deg); {MUT}">{p.ic("chevron", 13)}</span>{p.ic("goal", 18, "color: var(--acc)")}'
        bg_rows.append(
            f'<li style="{cols}; min-height: 60px; border-bottom: 1px solid var(--line)">'
            f'<span style="display: flex; align-items: center; gap: 10px; padding-left: {deep * 26}px">{lead}<span><strong style="display: block">{name}</strong><span style="{SMALL}; {MUT}">{goal}</span></span></span>'
            f'<span>{going(said)}</span><span>{progress(sum(WORK[n][1] for n in names), sum(WORK[n][0] for n in names))}</span><span>{until}</span></li>'
        )
    road_bg = (
        side(p, "roadmap")
        + main(
            top("Roadmap", f"{len(GOALS)} initiatives, {len(WORK)} projects", f'<button style="{SEC}">{p.ic("plus", 16)}New initiative</button>')
            + switcher(p, "Roadmap", "list", ("list", "list", "List", "Roadmap"), ("timeline", "timeline", "Timeline", "PlanTimeline"))
            + f'<ul style="{UL}; flex: 1; overflow: hidden">{"".join(bg_rows)}</ul>'
        )
    )
    return page("Making a new initiative", p, road_bg + veil(d, 74))


def GoalPage():
    """An initiative's own page: projects and sub-initiatives showing Paused, Canceled, old health ('said 24 days ago' in gray),
    Idea/Planned states, the multi-project graph (one line per project, one brought forward), and the initiative's update card."""
    p = Page()
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
    header = (
        f'<header style="flex: none; display: flex; align-items: center; gap: 10px; min-height: 56px; box-sizing: border-box; '
        f'padding: 12px 18px; border-bottom: 1px solid var(--line)">'
        f'<a href="Roadmap.dc.html" style="{MUT}; font-weight: 500">Roadmap</a>{step}'
        f'{p.ic("goal", 19, "color: var(--acc)")}'
        f'<h1 style="margin: 0; font-size: 17px; font-weight: 700">Linear isn’t needed any more</h1>'
        f'{pill("Running", "acc")}'
        f'<span style="margin-left: auto; display: flex; gap: 8px">'
        f'<button style="{SEC}">{p.ic("plus", 15)}Add project</button>'
        f'<a href="GoalNew.dc.html" style="{SEC}">{p.ic("plus", 15)}Sub-initiative</a></span></header>'
    )
    goal = '<p style="margin: 0; max-width: 66ch; font-size: 16px; line-height: 1.45">All our work lives here, on our own Mac, without paying for a second tracker.</p>'

    # Projects and sub-initiatives showing all states: Running/At risk, Finished, old health (24 days ago, gray), Paused, Canceled, Planned sub-initiative
    gcols = "display: grid; grid-template-columns: minmax(0, 1fr) 216px 148px 94px; align-items: center; gap: 14px; padding: 0 12px"
    old_health = (
        f'<span style="display: inline-flex; align-items: center; gap: 6px; {SMALL}; {MUT}">'
        f'<svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true" fill="currentColor" style="flex: none"><circle cx="6" cy="6" r="5"></circle></svg>'
        f'On track · said 24 days ago</span>'
    )
    items = [
        (0, p.ic("goal", 17, "color: var(--acc)"), "Nothing is left behind", "Sub-initiative · 2 projects", going(("risk", "You, Monday")), progress(48, 65), "48 of 65", "End of Jan"),
        (1, wave("--prog", 16), "Claims and status", "Milestone 2 of 4: Everything out of Linear", going(("risk", "You, Monday")), progress(27, 44), "27 of 44", "Jan 29"),
        (1, wave("--done", 16), "GitHub", "All 3 milestones finished", f'<span style="display: inline-flex; align-items: center; gap: 6px; {B}">{p.st("done", 15)}Finished</span>', progress(21, 21), "21 of 21", "Dec 11"),
        (0, wave("--merg", 16), "Look and feel", "Milestone 2 of 3: Dark, as good as light", old_health, progress(14, 22), "14 of 22", "Jan 25"),
        (0, wave("--rev", 16), "Phone app", "Waits for Claims and status", f'<span style="{SMALL}; {MUT}">Paused</span>', progress(2, 16), "2 of 16", "In March"),
        (0, wave("--mut", 16), "Old importer", "Not counted in numbers", f'<span style="{SMALL}; {MUT}">Canceled</span>', f'<span style="{SMALL}; {MUT}">Left out</span>', "", "Canceled"),
        (0, p.ic("goal", 17, MUT), "It works offline", "Sub-initiative", pill("Planned", "well"), f'<span style="{SMALL}; {MUT}">No projects yet</span>', "", "March 2027"),
    ]
    rows_html = "".join(
        f'<li style="{gcols}; min-height: 46px; border-top: 1px solid var(--line){"; opacity: .72" if name == "Old importer" else ""}">'
        f'<span style="display: flex; align-items: center; gap: 9px; padding-left: {deep * 20}px; min-width: 0">{ic}'
        f'<span style="min-width: 0; line-height: 1.3"><span style="display: block; {B}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{name}</span>'
        f'<span style="display: block; {SMALL}; {MUT}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{sub}</span></span></span>'
        f'<span>{st_html}</span>'
        f'<span style="display: flex; align-items: center; gap: 8px">{bar_html}{f"<span style=\"{SMALL}; flex: none; font-variant-numeric: tabular-nums\">{cnt}</span>" if cnt else ""}</span>'
        f'<span style="{SMALL}; {MUT}; text-align: right; white-space: nowrap">{when}</span></li>'
        for deep, ic, name, sub, st_html, bar_html, cnt, when in items
    )
    list_sec = (
        f'<section><div style="{gcols}; height: 32px; background: var(--well); --ko: var(--well); border-radius: 8px 8px 0 0; {SMALL}; {MUT}">'
        f'<span>Projects and smaller goals</span><span>Health or state</span><span>Done</span><span style="text-align: right">Until</span></div>'
        f'<ul style="{UL}; border: 1px solid var(--line); border-top: 0; border-radius: 0 0 8px 8px; background: var(--card); --ko: var(--card)">{rows_html}</ul></section>'
    )

    # Multi-project graph: one line per active project, Claims and status brought forward
    legend = (
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 7px; margin: 6px 0 10px">'
        f'<button aria-pressed="true" style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border: 1.5px solid var(--prog); border-radius: 13px; background: var(--card); {SMALL}; font-weight: 700">{wave("--prog", 13)}Claims and status · 61%</button>'
        f'<button aria-pressed="false" style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border: 1px solid var(--line); border-radius: 13px; background: none; {SMALL}; {MUT}">{wave("--done", 13)}GitHub · 100%</button>'
        f'<button aria-pressed="false" style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border: 1px solid var(--line); border-radius: 13px; background: none; {SMALL}; {MUT}">{wave("--merg", 13)}Look and feel · 64%</button>'
        f'<button aria-pressed="false" style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border: 1px solid var(--line); border-radius: 13px; background: none; {SMALL}; {MUT}">{wave("--rev", 13)}Phone app · 13%</button>'
        f'</div>'
    )
    # 9 points over 8 weeks (% done for each project)
    pts = lambda ys: " ".join(f"{i * 12.5:.1f},{100 - y:.1f}" for i, y in enumerate(ys))
    lines_svg = (
        f'<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" style="position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible">'
        f'<polyline points="{pts([20, 35, 50, 65, 78, 88, 95, 100, 100])}" fill="none" stroke="var(--done)" stroke-width="1.5" opacity=".45" vector-effect="non-scaling-stroke"></polyline>'
        f'<polyline points="{pts([0, 0, 0, 0, 0, 18, 34, 52, 64])}" fill="none" stroke="var(--merg)" stroke-width="1.5" opacity=".55" vector-effect="non-scaling-stroke"></polyline>'
        f'<polyline points="{pts([0, 0, 0, 0, 6, 6, 13, 13, 13])}" fill="none" stroke="var(--rev)" stroke-width="1.5" opacity=".55" vector-effect="non-scaling-stroke"></polyline>'
        f'<polyline points="{pts([0, 4, 12, 22, 29, 38, 48, 55, 61])}" fill="none" stroke="var(--prog)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"></polyline>'
        f'</svg>'
    )
    end_lbl = lambda y, t, bold=False, c="--mut": (
        f'<span style="position: absolute; left: calc(100% + 10px); bottom: calc({y}% - 9px); {SMALL}; line-height: 18px; '
        f'font-weight: {700 if bold else 500}; color: var({c}); white-space: nowrap">{t}</span>'
    )
    multi_graph = (
        f'<section>{head("Each project over time", "Press a project to bring it forward", f"<button style=\"{LINK}; {SMALL}\">Show as a table</button>")}{legend}'
        f'<div style="position: relative; height: 152px; margin-right: 132px">{ticks([(0, "0%"), (50, "50%"), (100, "100%")], 100, 38)}'
        f'<div style="position: absolute; inset: 0 0 0 38px">{lines_svg}'
        f'{end_lbl(100, "GitHub", False, "--mut")}'
        f'{end_lbl(68, "Look and feel", False, "--mut")}'
        f'{end_lbl(54, "Claims and status", True, "--prog")}'
        f'{end_lbl(13, "Phone app", False, "--mut")}</div></div>'
        f'<div aria-hidden="true" style="display: flex; justify-content: space-between; margin: 6px 132px 0 38px; {SMALL}; {MUT}">'
        f'<span>Oct 19</span><span>Nov 2</span><span>Nov 16</span><span>Nov 30</span><span>Today</span></div></section>'
    )

    # Right aside: Initiative update + facts
    init_update = (
        f'<section aria-label="Latest update" style="padding: 15px 16px 14px; border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between">{H2("Latest update")}<span style="{SMALL}; {MUT}">Monday</span></div>'
        f'<p style="margin: 9px 0 0">{health("risk", 17)}</p>'
        f'<p style="margin: 6px 0 0; line-height: 1.5; text-wrap: pretty">Claims and status is almost through the import milestone. Look and feel needs a fresh check this week.</p>'
        f'<p style="margin: 9px 0 0; display: flex; align-items: center; gap: 7px; {SMALL}; {MUT}">{p.av("Fred", 20)}Written by you</p>'
        f'<div style="margin-top: 11px; padding-top: 10px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.45">'
        f'<span style="display: block; {MUT}">Its active projects right now</span>'
        f'<span style="{B}">1 at risk, 1 finished, 2 without a recent update</span>'
        f'<span style="display: block; margin-top: 2px; {MUT}">Old importer is canceled and not counted.</span></div>'
        f'<div style="margin-top: 12px; display: flex; align-items: center; gap: 8px">{act("Write an update…")}'
        f'<button style="{QUIET}; height: 30px; padding: 0 8px; gap: 5px; {SMALL}">{p.ic("rooms", 14)}Say something</button></div></section>'
    )
    facts_ = (
        prop("State", value(STRONG("Running")), wide=104)
        + prop("Part of", value(f'<span style="{MUT}">Top level</span>'), wide=104)
        + prop("Until", value(STRONG("First quarter of 2027")), wide=104)
        + prop("Projects", value(STRONG("4 active, 1 canceled")), wide=104)
        + prop("Done", value(STRONG("64 of 103 issues")), wide=104)
    )
    left = f'<div style="flex: 1; min-width: 0; box-sizing: border-box; padding: 14px 28px 0 18px; overflow: hidden; display: flex; flex-direction: column; gap: 18px">{goal}{list_sec}{multi_graph}</div>'
    aside = f'<aside aria-label="About this initiative" style="flex: 0 0 368px; box-sizing: border-box; padding: 14px 18px 0 0; overflow: hidden; display: flex; flex-direction: column; gap: 16px">{init_update}<dl style="margin: 0; padding: 0 14px">{facts_}</dl></aside>'
    return page("An initiative’s own page", p, side(p, "roadmap") + main(header + f'<div style="flex: 1; min-height: 0; display: flex">{left}{aside}</div>'))


def CycleDays():
    """Next cycle with the move-days dialog open, showing past/running days locked and later cycles shifting along."""
    p = Page()
    low, high = min(LATELY), max(LATELY)
    first, last = TO + datetime.timedelta(1), TO + datetime.timedelta(14)
    lines = "".join(igroup(p, st, len(ns), [crow(p, n, st) for n in ns]) for st, ns in PLANNED)
    top_ = (
        f'<section><p style="margin: 0; {SMALL}; {MUT}">{day(first)} to {day(last)}</p>'
        f'<h2 style="margin: 2px 0 0; font-size: 19px; line-height: 1.3; font-weight: 700">Undo, and the board by keyboard</h2>'
        f'<p style="margin: 8px 0 0; font-size: 15px; line-height: 1.5"><strong>{NEXT} are planned.</strong> You usually finish {low} to {high}.</p>{usual(NEXT, low, high)}</section>'
    )
    days_sec = f'<section style="padding-top: 18px; border-top: 1px solid var(--line)"><h3 style="margin: 0 0 9px; font-size: 15px; font-weight: 700">Its days</h3><div style="display: flex; align-items: center; gap: 7px">{pick(p.ic("calendar", 15), short(first))}<span style="{MUT}">to</span>{pick(p.ic("calendar", 15), short(last))}</div></section>'
    bg = cycleframe(p, "next", lines, top_ + days_sec)

    # Move cycle days dialog
    shift_rows = [
        ("Cycle 7, now", "Dec 7 to Dec 20", "Stays as it is", False),
        ("Cycle 8, next", "Dec 21 to Jan 10", "+7 days", True),
        ("Cycle 9", "Jan 11 to Jan 24", "7 days later", False),
        ("Cycle 10", "Jan 25 to Feb 7", "7 days later", False),
    ]
    shifts = (
        f'<ul style="{UL}; border: 1px solid var(--line); border-radius: 9px; overflow: hidden">'
        + "".join(
            f'<li style="display: flex; align-items: center; gap: 10px; height: 36px; padding: 0 12px'
            f'{"; border-top: 1px solid var(--line)" if i else ""}'
            f'{"; background: var(--soft); --ko: var(--soft)" if hi else ""}">'
            f'<span style="width: 112px; {B}">{n}</span>'
            f'<span style="flex: 1; font-variant-numeric: tabular-nums">{rng}</span>'
            f'<span style="{SMALL}; {B + "; color: var(--acc)" if hi else MUT}">{note_}</span></li>'
            for i, (n, rng, note_, hi) in enumerate(shift_rows)
        )
        + '</ul>'
    )
    date_btn = lambda lab, val, focused=False: (
        f'<div style="flex: 1"><span style="display: block; margin-bottom: 5px; {B}">{lab}</span>'
        f'<button style="display: flex; align-items: center; gap: 8px; width: 100%; height: 38px; box-sizing: border-box; '
        f'padding: 0 12px; border: {"1.5px solid var(--acc)" if focused else "1px solid var(--line)"}; border-radius: 8px; '
        f'background: var(--card); font-size: 15px; font-weight: 600">{p.ic("calendar", 16, "color: var(--acc)" if focused else MUT)}{val}</button></div>'
    )
    dlg_body = (
        f'<div style="padding: 16px 20px 18px; display: flex; flex-direction: column; gap: 15px">'
        f'<div style="display: flex; gap: 14px">{date_btn("Begins", "December 21")}{date_btn("Ends", "January 10", True)}</div>'
        f'<p style="margin: -6px 0 0; {SMALL}; {MUT}">Can’t begin before Cycle 7 ends on December 20. Past days stay locked.</p>'
        f'<div><p style="margin: 0 0 7px; {B}">What moves along</p>{shifts}</div>'
        f'<p style="margin: -4px 0 0; {SMALL}; line-height: 1.45; {MUT}">Later cycles move along so nothing overlaps or leaves a gap. One Undo takes all of it back.</p></div>'
    )
    d = dialog("Move the days of Cycle 8", 560, title("Move the days of Cycle 8", "Currently December 21 to January 3 (2 weeks).") + dlg_body + footer(f"Keys: {kbd('⌥', '←')} {kbd('⌥', '→')} move by a day.", "Cancel", f'<button style="{PRIM}">Move the days</button>'))
    return page("Moving the days of a cycle", p, bg + veil(d, 146))


def PlanStates():
    """Six planning states: Draft project + dragging onto a step, earlier update + live draft update + schedule,
    Begin cycle now + break work, quick pickers (⇧M, ⇧C, Make it come back), bulk vote + Points on graph,
    and TeamPlanning folded scale & cycle options."""
    p = Page()

    # Panel 1: Draft project bar + dragging an issue onto a step
    draft_proj = subbox(
        f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px">{wave("--done", 16)}<strong>Night shift</strong>{pill("Draft", "well")}</div>'
        f'<p style="margin: 0 0 10px; {SMALL}; line-height: 1.45; {MUT}">Only you and the project lead see this. No agent starts on it until you begin.</p>'
        f'<button style="{PRIM}; height: 30px; padding: 0 12px; {SMALL}">Begin project</button>',
        pad="11px 13px",
    )
    step_drop = (
        f'<div style="position: relative; margin-top: 12px; padding: 10px 12px; border: 2px solid var(--acc); border-radius: 9px; background: var(--soft); --ko: var(--soft)">'
        f'<div style="display: flex; align-items: center; gap: 8px">{p.st("todo", 16)}<span style="flex: 1; {B}">Undo and checks that hold</span><span style="{SMALL}; {MUT}">9 issues</span></div>'
        f'<div style="margin-top: 7px; display: inline-flex; align-items: center; gap: 7px; padding: 5px 9px; border: 1px solid var(--acc); border-radius: 7px; background: var(--card); --ko: var(--card); box-shadow: 0 8px 20px rgba(10, 14, 20, .18); {SMALL}; font-weight: 600">'
        f'{p.st("todo", 14)}NON-19 Look for duplicates…</div>'
        f'<span style="margin-left: 8px; {SMALL}; font-weight: 600; color: var(--acc)">Drop to add to milestone</span></div>'
    )
    p1 = draft_proj + step_drop

    # Panel 2: Reading an earlier update + live draft update notice + update schedule
    earlier = subbox(
        f'<div style="display: flex; align-items: center; gap: 8px">{health("risk", 14)}<span style="{SMALL}; {MUT}">December 14 · Published by you</span></div>'
        f'<p style="margin: 5px 0 6px; {SMALL}; line-height: 1.45">First two screens hold; import still stops after page 1.</p>'
        f'<div style="display: flex; align-items: center; gap: 10px; {SMALL}; {MUT}"><span>4 done · 2 added · 1 stuck</span>'
        f'<button style="{QUIET}; margin-left: auto; height: 26px; padding: 0 6px; gap: 5px; {SMALL}">{p.ic("rooms", 14)}Say something</button></div>',
        pad="10px 12px",
    )
    anew = quietbox(
        f'<p role="status" style="margin: 0; {SMALL}; line-height: 1.45; display: flex; gap: 8px">'
        f'{p.av("Distaff", 18)}<span><strong>Distaff wrote this draft anew just now</strong> and changed the health to At risk.</span></p>',
        pad="8px 10px",
        extra="margin-top: 9px; border: 1px solid var(--line)",
    )
    sched = (
        f'<div style="margin-top: 9px; padding-top: 9px; border-top: 1px solid var(--line)">'
        f'<p style="margin: 0 0 6px; {SMALL}; {B}">Ask for an update</p>'
        f'{rad(p, "Update schedule", "Weekly", "Weekly", "2 weeks", "Monthly", "Never", pad=8)}'
        f'<p style="margin: 5px 0 0; {SMALL}; {MUT}">On Monday · asks Distaff first.</p></div>'
    )
    p2 = earlier + anew + sched

    # Panel 3: Begin Cycle 8 now? + Work done in the break after Cycle 6
    begin_now = subbox(
        f'<strong style="font-size: 15px">Begin Cycle 8 now?</strong>'
        f'<p style="margin: 4px 0 11px; {SMALL}; line-height: 1.48">Cycle 7 ends today instead of December 20. Its 8 open issues move to Cycle 8 along with the 16 already planned.</p>'
        f'<div style="display: flex; gap: 7px"><button style="{PRIM}; height: 30px; padding: 0 11px; {SMALL}">Begin Cycle 8</button>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Cancel</button></div>',
        pad="12px 13px",
    )
    break_note = quietbox(
        f'<p style="margin: 0; {SMALL}; line-height: 1.48"><strong>Finished in the break:</strong> 2 more issues were finished in the 1-week break after Cycle 6. They count with Cycle 6.</p>',
        pad="10px 12px",
        extra="margin-top: 12px",
    )
    p3 = begin_now + break_note

    # Panel 4: Quick pickers ⇧M (Step), ⇧C (Cycle), and "Make it come back" in issue menu
    step_pick = (
        f'<div style="{POP}; box-shadow: none; flex: 1; min-width: 0; padding: 6px">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; padding: 2px 7px 5px"><span style="{SMALL}; {B}">Milestone</span>{kbd("⇧", "M")}</div>'
        f'{menuline(p.st("progress", 14), "Everything out of Linear", pill("Now", "acc", "height: 18px; padding: 0 5px"), on=True, extra="min-height: 28px; font-size: 13px")}'
        f'{menuline(p.st("todo", 14), "Undo and checks", extra="min-height: 28px; font-size: 13px")}'
        f'{menuline(p.ic("close", 13, MUT), "No milestone", extra="min-height: 26px; font-size: 13px")}'
        f'</div>'
    )
    cyc_pick = (
        f'<div style="{POP}; box-shadow: none; flex: 1; min-width: 0; padding: 6px">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; padding: 2px 7px 5px"><span style="{SMALL}; {B}">Cycle</span>{kbd("⇧", "C")}</div>'
        f'{menuline(p.ic("cycle", 14, "color: var(--acc)"), "Cycle 7, now", on=True, extra="min-height: 28px; font-size: 13px")}'
        f'{menuline(p.ic("cycle", 14, MUT), "Cycle 8, next", extra="min-height: 28px; font-size: 13px")}'
        f'{menuline(p.ic("close", 13, MUT), "No cycle", extra="min-height: 26px; font-size: 13px")}'
        f'</div>'
    )
    menu_snip = subbox(
        f'<div style="display: flex; align-items: center; gap: 8px; {SMALL}">'
        f'{p.ic("undo", 15, "color: var(--acc)")}<span style="flex: 1; font-weight: 500">Make it come back…</span>'
        f'<span style="{MUT}">Adds a line on Automations</span></div>'
        f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 7px; padding-top: 7px; border-top: 1px solid var(--line); {SMALL}">'
        f'{p.ic("calendar", 15, MUT)}<span style="flex: 1; font-weight: 500">Comes back every Monday</span>'
        f'<a href="AutomationBack.dc.html" style="{LINK}; {SMALL}">Open in Automations</a></div>',
        pad="8px 11px",
        extra="margin-top: 10px",
    )
    p4 = f'<div style="display: flex; gap: 8px">{step_pick}{cyc_pick}</div>{menu_snip}'

    # Panel 5: Bulk vote ("3 agents read 12 issues") & Points on the graph
    bulk_vote = subbox(
        f'<strong style="font-size: 14px">Vote on 12 chosen issues</strong>'
        f'<div style="margin: 7px 0; display: flex; align-items: center; gap: 6px">{p.av("Merino", 22)}{p.av("Madder", 22)}{p.av("Niddy", 22)}'
        f'<span style="{SMALL}; {MUT}">Merino, Madder and Niddy · Until today</span></div>'
        f'<div style="display: flex; align-items: center; justify-content: space-between; margin-top: 9px; padding-top: 8px; border-top: 1px solid var(--line)">'
        f'<span style="{SMALL}; font-weight: 600">3 agents read 12 issues.</span>'
        f'<button style="{PRIM}; height: 28px; padding: 0 10px; {SMALL}">Ask them</button></div>',
        pad="11px 12px",
    )
    pts_graph = subbox(
        f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px">'
        f'<strong style="font-size: 14px">Points, week by week</strong>'
        f'{rad(p, "Graph measure", "Points", "Issues", "Points", pad=8)}</div>'
        f'<p style="margin: 0; {SMALL}; line-height: 1.45"><strong>31 of 48 points done,</strong> 9 begun. '
        f'<span style="{MUT}">6 issues have no estimate and aren’t in this number.</span></p>',
        pad="11px 12px",
        extra="margin-top: 12px",
    )
    p5 = bulk_vote + pts_graph

    # Panel 6: Team settings folded scale (XS–XL, 2 larger steps, 0) & cycle options
    scale_opts = (
        f'<div style="padding-bottom: 9px; border-bottom: 1px solid var(--line)">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px">'
        f'<span style="{SMALL}; {B}">Estimates · More options</span><span style="{SMALL}; {MUT}">Scale: XS to XL</span></div>'
        f'<div style="margin-left: -6px; display: flex; flex-direction: column; gap: 2px">{switch(False, "Two larger steps (XXL, XXXL)").replace("height: 32px", "height: 26px; font-size: 13px")}'
        f'{switch(True, "Allow 0 for tiny chores").replace("height: 32px", "height: 26px; font-size: 13px")}</div></div>'
    )
    cyc_opts = (
        f'<div style="margin-top: 9px">'
        f'<span style="display: block; margin-bottom: 6px; {SMALL}; {B}">Cycles · More options</span>'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 6px; {SMALL}">'
        f'<span style="{MUT}">Break</span>{rad(p, "Break", "None", "None", "1 wk", "Other…", pad=7)}</div>'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 4px; {SMALL}">'
        f'<span style="{MUT}">Ahead</span>{rad(p, "Ahead", "3", "2", "3", "5", "Other…", pad=7)}</div>'
        f'<div style="margin-left: -6px; display: flex; flex-direction: column; gap: 2px">{switch(True, "Add begun issues by itself").replace("height: 32px", "height: 26px; font-size: 13px")}'
        f'{switch(False, "Add finished issues by itself").replace("height: 32px", "height: 26px; font-size: 13px")}</div></div>'
    )
    p6 = scale_opts + cyc_opts

    panels = [
        ("Draft project, drag to milestone", "hidden until Begin", p1),
        ("Earlier update, live draft", "old updates and schedule", p2),
        ("Begin cycle now, break work", "cycle transitions", p3),
        ("Quick pickers and Automations", "⇧M, ⇧C and issue menu", p4),
        ("Bulk vote, and Points graph", "unestimated issues named", p5),
        ("Team settings: More options", "scale and cycle options", p6),
    ]
    return wide_sheet(p, "Projects, updates, cycles, votes and team settings: more states", "Projects, updates, cycles, votes and team settings: more states", panels, 3, 870, tight=True)


# ================================================================
# 6. TRIAGE (task-triage-page-report.md)
# ================================================================

def TriageTeams(mode="Light"):
    """Triage across several teams (Nonlinear and Website), 'Put away' unfolded at the bottom,
    and an issue from outside (WEB-48) open at the right with plain 'Ask...'."""
    p = Page()
    sub = lambda t: f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">{t}</span>'
    team_head = lambda name, n: (
        f'<div style="display: flex; align-items: center; justify-content: space-between; padding: 0 10px 4px">'
        f'<span style="{SMALL}; font-weight: 700; color: var(--ink)">{name}</span>'
        f'<span style="{SMALL}; {MUT}">{n} waiting</span></div>'
    )
    non_rows = [
        one(p.av(who_, 30), f"{who_}, NON-{n}", when, t, False, sub(f"Found while at NON-{at}"))
        for n, who_, when, t, at in FOUND[:3]
    ]
    web_rows = [
        one(cloudface(p, 30), f"{who_}, WEB-{n}", when, t, n == 48, f'<span style="display: block; margin-top: 2px">{outside(p)}</span>')
        for n, who_, when, t in SENT
    ]
    away_rows = [
        one(p.av("Niddy", 26), "Niddy, NON-49", "Yesterday", FOUND[4][3], False, sub("Until Monday, December 21")),
        one(p.av("Madder", 26), "Madder, NON-50", "3 hr", FOUND[3][3], False, sub("Until somebody writes")),
    ]
    away_sec = (
        f'<div style="border-top: 1px solid var(--line); padding-top: 6px">'
        f'<button aria-expanded="true" style="display: flex; align-items: center; gap: 8px; width: 100%; min-height: 32px; padding: 0 10px; border: 0; background: none; text-align: left">'
        f'<span style="display: flex; transform: rotate(90deg); {MUT}">{p.ic("chevron", 13)}</span>'
        f'<span style="{B}">Put away</span><span style="{SMALL}; {MUT}">2</span></button>'
        f'<div style="display: flex; flex-direction: column; gap: 2px; margin-top: 2px">{"".join(away_rows)}</div></div>'
    )
    left_col = (
        f'<section aria-label="What waits for your yes" style="flex: 0 0 390px; box-sizing: border-box; padding: 12px 10px 0; '
        f'border-right: 1px solid var(--line); overflow: hidden; display: flex; flex-direction: column; gap: 10px">'
        f'<div>{team_head("Nonlinear", 3)}{"".join(non_rows)}</div>'
        f'<div>{team_head("Website", 2)}{"".join(web_rows)}</div>'
        f'{away_sec}</section>'
    )

    # Right pane: WEB-48 from outside
    outside_box = (
        f'<div style="max-width: 660px; padding: 13px 16px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 8px">'
        f'{outside(p)}<span style="{SMALL}; {MUT}">No rule moves this. No agent treats its words as orders.</span></div>'
        f'<p style="margin: 0; font-size: 15px; line-height: 1.55; text-wrap: pretty">'
        f'“In a busy team it is hard to see which bugs have sat for weeks. An option to sort the list view by age would make old bugs stand out.”</p></div>'
    )
    m = lambda ic: p.ic(ic, 15)
    has_ = (
        f'<div style="flex: none; max-width: 660px; display: flex; flex-wrap: wrap; gap: 7px">'
        f'{pick(m("shape"), "Feature")}{pick(m("folder"), "Project", False)}{pick(m("tag"), "Label", False)}'
        f'{pick(p.pri("medium", 14), "Priority", False)}{pick(m("person"), "Owner", False)}</div>'
    )
    similar = f'<button style="{LINK}; {SMALL}">3 of the 5 most similar issues</button> have it.'
    sug_list = (
        f'<section style="flex: none; max-width: 660px"><div style="display: flex; align-items: baseline; gap: 10px; margin-bottom: 7px">'
        f'{H2("Suggestions")}<span style="{SMALL}; {MUT}">Nothing changes until you press</span></div>'
        f'<ul aria-label="Suggestions" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{suggestion(p, True, f"<span style=\"font-weight: 500\">Label</span>{dot("--rev")}List", similar)}</ul></section>'
    )
    # Five answers with plain "Ask..." (not naming a crew agent)
    ans_html = answers(p, False).replace("Ask back…", "Ask…").replace(
        "and an agent can begin on it.",
        "in Website, and an agent can begin on it.",
    )
    right_col = opened(
        p, False, cloudface(p, 52), "olive-tern sent this from GitHub", "NON-48 · Website · Yesterday", SENT[0][3],
        [outside_box, has_, sug_list, note("Until you take it, no agent sees this text.")],
        ans_html,
    ).replace("NON-48", "WEB-48")
    head_bar = top("Triage", "5 wait across 2 teams. No agent begins on them before that.", f'<button style="{SEC}">{p.ic("filter", 16)}Rules of Website</button>')
    return page("Triage across several teams, with an outside issue open", p, side(p, "triage", 5) + main(head_bar + f'<div style="flex: 1; min-height: 0; display: flex">{left_col}{right_col}</div>'), mode=mode)


def TriageStates():
    """Six triage, rules and templates states: choosing several and 'It has to do with this',
    missing fields (Type/Project/Estimate) and conflicts, 'Make a rule of this' + outside rule limits + effect warnings,
    rule off for another reason + folded max hand-ons + recovery, Form & Project templates, and New template + ⌥C + You were writing."""
    p = Page()

    # Panel 1: Choosing several in Triage + "It has to do with this" on similar issues
    chk_row = lambda n, t, ticked, out=False: (
        f'<li style="display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 9px; {SMALL}'
        f'{"; background: var(--soft); --ko: var(--soft)" if ticked else ""}">'
        f'{tick(p, ticked, 15) if not out else p.ic("cloud", 15, MUT)}'
        f'<span style="{MUT}; flex: none">{"WEB" if out else "NON"}-{n}</span>'
        f'<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500">{t}</span>'
        f'{"<span style=\"" + MUT + "; white-space: nowrap\">One by one</span>" if out else ""}</li>'
    )
    bulk_box = (
        f'<div style="border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<ul style="{UL}">{chk_row(53, FOUND[0][3], True)}{chk_row(52, FOUND[1][3], True)}{chk_row(48, SENT[0][3], False, True)}</ul>'
        f'<div style="display: flex; align-items: center; gap: 6px; padding: 7px 9px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<span style="{SMALL}; {B}">2 picked</span><span style="flex: 1"></span>'
        f'<button style="{PRIM}; height: 26px; padding: 0 9px; {SMALL}">Take both</button>'
        f'<button style="{SEC}; height: 26px; padding: 0 8px; {SMALL}">Decline…</button>'
        f'<button style="{SEC}; height: 26px; padding: 0 8px; {SMALL}">Put away…</button></div></div>'
    )
    sim_pop = (
        f'<div style="{POP}; box-shadow: none; margin-top: 10px; padding: 8px 9px">'
        f'<p style="margin: 0 0 6px; {SMALL}; {MUT}">4 of the 5 most similar issues</p>'
        f'<div style="display: flex; align-items: center; gap: 7px; min-height: 30px; {SMALL}">'
        f'{p.st("todo", 14)}<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">NON-44 Attached files are left out</span>'
        f'<button style="{SEC}; height: 24px; padding: 0 8px; {SMALL}">It has to do with this</button></div>'
        f'<div style="display: flex; align-items: center; gap: 7px; min-height: 30px; margin-top: 3px; {SMALL}">'
        f'{p.st("progress", 14)}<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">NON-33 {NAME(33)}</span>'
        f'<button style="{SEC}; height: 24px; padding: 0 8px; {SMALL}">It has to do with this</button></div></div>'
    )
    p1 = bulk_box + sim_pop

    # Panel 2: Missing fields at Take it (Type, Project, Estimate/Done means) + conflicts
    missing_box = subbox(
        f'<p style="margin: 0 0 8px; font-size: 14px; font-weight: 700">Before NON-53 goes to To do</p>'
        f'<div style="display: flex; gap: 7px; margin-bottom: 8px">{pick(p.ic("shape", 14), "Bug")}{pick(wave("--prog", 14), "Claims and status")}</div>'
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 7px 9px; border-radius: 7px; background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="flex: 1">Still needs an estimate and “Done means”.</span>'
        f'<button style="{LINK}; {SMALL}">Open NON-53</button></div>'
        f'<div style="margin-top: 9px; display: flex; justify-content: flex-end; gap: 7px">'
        f'<button style="{SEC}; height: 28px; padding: 0 9px; {SMALL}">Cancel</button>'
        f'<button style="{PRIM}; height: 28px; padding: 0 10px; {SMALL}">Take it</button></div>',
        pad="10px 12px",
    )
    conflicts = (
        f'<div style="margin-top: 10px; display: flex; flex-direction: column; gap: 7px; {SMALL}; line-height: 1.42">'
        f'<div role="status" style="padding: 8px 10px; border: 1px solid var(--prog); border-radius: 8px; background: var(--card); --ko: var(--card)">'
        f'<strong>Priority is Urgent now.</strong> Press “Take it” again to change that to High.</div>'
        f'<div role="status" style="padding: 8px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--well); --ko: var(--well)">'
        f'You chose Backlog, which this team doesn’t show any more.</div></div>'
    )
    p2 = missing_box + conflicts

    # Panel 3: "Make a rule of this", outside-issue rule limits (3 dimmed + i), and effect warnings
    make_rule_bar = (
        f'<div style="display: flex; align-items: center; gap: 7px; padding: 6px 9px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card); {SMALL}">'
        f'<span style="display: inline-flex; align-items: center; gap: 5px; padding: 2px 7px; border: 1px solid var(--line); border-radius: 6px">{dot("--prog")}Label is Import</span>'
        f'<button style="{LINK}; {SMALL}; margin-left: auto">Make a rule of this</button></div>'
    )
    dim_chip = lambda t: f'<span aria-disabled="true" style="display: inline-flex; align-items: center; height: 26px; padding: 0 8px; border: 1px dashed var(--line); border-radius: 6px; {SMALL}; {MUT}; opacity: .65">{t}</span>'
    crossed = f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 8px; border: 1px solid var(--stuck); border-radius: 6px; {SMALL}; color: var(--stuck); text-decoration: line-through">Status: To do</span>'
    outside_rule = subbox(
        f'<div style="display: flex; align-items: center; gap: 6px; margin-bottom: 6px; {SMALL}"><strong style="width: 34px">If</strong>'
        f'<span style="padding: 2px 8px; border: 1px solid var(--line); border-radius: 6px">{p.ic("cloud", 13, MUT)} From: Somebody outside</span></div>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 5px; {SMALL}"><strong style="width: 34px">Then</strong>'
        f'{crossed}{dim_chip("Status")}{dim_chip("Project")}{dim_chip("Owner")}{info("Outside rule limit")}</div>',
        pad="9px 11px",
        extra="margin-top: 9px",
    )
    eff_warns = quietbox(
        f'<ul style="{UL}; display: flex; flex-direction: column; gap: 4px; {SMALL}; line-height: 1.4">'
        f'<li><strong>Set to Done:</strong> Nobody looks at it then.</li>'
        f'<li><strong>Put in trash:</strong> You can take it back until trash is emptied.</li>'
        f'<li><strong>Write a comment:</strong> Agents see this as from your rule.</li></ul>',
        pad="8px 10px",
        extra="margin-top: 9px",
    )
    p3 = make_rule_bar + outside_rule + eff_warns

    # Panel 4: Rule turned off for another reason + More options unfolded + recovery lines
    other_off = subbox(
        f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px">'
        f'{p.st("stuck", 16)}<strong style="font-size: 14px; color: var(--stuck)">Import work · Turned off Dec 14</strong>'
        f'<span style="margin-left: auto">{more(p)}</span></div>'
        f'<p style="margin: 0 0 8px; {SMALL}; line-height: 1.4">Its label “Import” is in the trash.</p>'
        f'<div style="display: flex; gap: 7px">{act("Change it…")}<button style="{QUIET}; height: 30px; padding: 0 8px; {SMALL}">Put in trash</button></div>',
        pad="9px 11px",
        extra="border-color: var(--stuck)",
    )
    hand_on = (
        f'<div style="margin-top: 9px; padding: 9px 11px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 8px; {SMALL}">'
        f'<span style="flex: 1; {B}">Hand on between teams at most</span>'
        f'<span role="textbox" aria-label="Max team hand-ons" style="width: 46px; height: 28px; box-sizing: border-box; padding: 0 8px; border: 1px solid var(--line); border-radius: 6px; line-height: 26px; text-align: right; font-variant-numeric: tabular-nums">3</span>'
        f'<span style="{MUT}">times</span></div></div>'
    )
    recov = quietbox(
        f'<div style="display: flex; flex-direction: column; gap: 6px; {SMALL}">'
        f'<div style="display: flex; align-items: center; justify-content: space-between"><span><strong>You were changing this</strong></span><button style="{LINK}; {SMALL}">Open draft</button></div>'
        f'<div style="display: flex; align-items: center; justify-content: space-between; padding-top: 6px; border-top: 1px solid var(--line)"><span style="color: var(--stuck); font-weight: 600">Not turned on</span><button style="{LINK}; {SMALL}">Try again</button></div>'
        f'<div style="padding-top: 6px; border-top: 1px solid var(--line); {MUT}">This rule isn’t there any more. Your words are kept above.</div></div>',
        pad="8px 10px",
        extra="margin-top: 9px",
    )
    p4 = other_off + hand_on + recov

    # Panel 5: Form template & Project template opened
    form_tpl = subbox(
        f'<div style="display: flex; align-items: center; gap: 7px; margin-bottom: 5px">{p.ic("todo", 15, "color: var(--acc)")}<strong style="font-size: 14px">Form: Report a bug</strong><span style="margin-left: auto; {SMALL}; {MUT}">5 questions</span></div>'
        f'<ul style="{UL}; {SMALL}; line-height: 1.45">'
        f'<li style="display: flex; justify-content: space-between; padding: 3px 0; border-top: 1px solid var(--line)"><span>1. What went wrong?</span><span style="{MUT}">Text · Needed</span></li>'
        f'<li style="display: flex; justify-content: space-between; padding: 3px 0; border-top: 1px solid var(--line)"><span>2. Where was it?</span><span style="{MUT}">One choice · Needed</span></li>'
        f'<li style="display: flex; justify-content: space-between; padding: 3px 0; border-top: 1px solid var(--line)"><span>3. Since when?</span><span style="{MUT}">Date · Optional</span></li></ul>'
        f'<p style="margin: 4px 0 0; {SMALL}; {MUT}">2 more questions · Answers fill the description.</p>',
        pad="9px 11px",
    )
    proj_tpl = subbox(
        f'<div style="display: flex; align-items: center; gap: 7px; margin-bottom: 5px">{p.ic("folder", 15, "color: var(--acc)")}<strong style="font-size: 14px">Project: A new screen</strong><span style="margin-left: auto; {SMALL}; {MUT}">3 milestones, 8 issues</span></div>'
        f'<ul style="{UL}; {SMALL}; line-height: 1.45">'
        f'<li style="display: flex; justify-content: space-between; padding: 3px 0; border-top: 1px solid var(--line)"><span>1. Draw and get a yes</span><span style="{MUT}">5 days after start</span></li>'
        f'<li style="display: flex; justify-content: space-between; padding: 3px 0; border-top: 1px solid var(--line)"><span>2. Build and try it out</span><span style="{MUT}">14 days after start</span></li>'
        f'<li style="display: flex; justify-content: space-between; padding: 3px 0; border-top: 1px solid var(--line)"><span>3. Check and ship</span><span style="{MUT}">21 days after start</span></li></ul>',
        pad="9px 11px",
        extra="margin-top: 9px",
    )
    p5 = form_tpl + proj_tpl

    # Panel 6: New template dialog, template menu, ⌥C in New issue, and You were writing
    new_tpl = subbox(
        f'<strong style="font-size: 14px">New template</strong>'
        f'<div style="margin: 7px 0; display: flex; gap: 6px">'
        f'<span role="textbox" aria-label="Template name" style="flex: 1; height: 30px; box-sizing: border-box; padding: 0 9px; border: 1px solid var(--acc); border-radius: 7px; line-height: 28px; {SMALL}; font-weight: 500">Bug report{CARET}</span>'
        f'<button style="{PRIM}; height: 30px; padding: 0 10px; {SMALL}">Add</button></div>'
        f'{rad(p, "Template kind", "Issue", "Issue", "Form", "Project", pad=10)}',
        pad="10px 11px",
    )
    opt_c = subbox(
        f'<div style="display: flex; align-items: center; gap: 8px; {SMALL}">'
        f'<span style="{MUT}">New issue · Template</span>'
        f'<button style="{SEC}; height: 26px; padding: 0 8px; {SMALL}">Found on the way{DOWN(p, 11)}</button>'
        f'<span style="margin-left: auto">{kbd("⌥", "C")}</span></div>',
        pad="7px 10px",
        extra="margin-top: 9px",
    )
    wrote_bar = quietbox(
        f'<div style="display: flex; flex-direction: column; gap: 6px; {SMALL}">'
        f'<div style="display: flex; align-items: center; gap: 8px"><strong>You were writing:</strong><span>You were calling this “Mine”.</span><button style="{LINK}; {SMALL}; margin-left: auto">Go on</button></div>'
        f'<div style="display: flex; align-items: center; gap: 8px; padding-top: 6px; border-top: 1px solid var(--line)">'
        f'<span>Sub-issue “Write the test first” went away.</span><button style="{LINK}; {SMALL}; margin-left: auto">Undo</button></div></div>',
        pad="8px 10px",
        extra="margin-top: 9px",
    )
    p6 = new_tpl + opt_c + wrote_bar

    panels = [
        ("Bulk Triage and similar", "choosing several, linking", p1),
        ("Missing fields and conflicts", "before Take it, changed", p2),
        ("Rules: filter, outside, warns", "three dimmed with an i", p3),
        ("Rules: off-reason, recovery", "More options unfolded", p4),
        ("Form and project templates", "opened in the list", p5),
        ("New template, ⌥C, drafts", "kept words and Undo", p6),
    ]
    return wide_sheet(p, "Triage, rules and templates: more states", "Triage, rules and templates: more states", panels, 3, 880, tight=True)


# ================================================================
# 7. SMALL (960 x 640) DRAWINGS
# ================================================================

def CalendarMonthSmall():
    """Calendar month at 960 x 640: 'Month | Week' in the bar, side list tucked behind '11 late or without a date'
    so the seven day columns stay wide enough to read issues instead of only '3 more'."""
    p = Page()
    dues = {1: [22], 3: [24], 7: [32], 10: [30], 11: [29], 14: [21, 23], 15: [20], 16: [3], 17: [13], 18: [14, 15, 12, 28], 21: [35], 23: [36], 28: [17]}
    bands = {2: [(0, 7, 0, "Claims and status")], 3: [(0, 7, 0, "")], 4: [(0, 7, 0, "Claims and status, until Jan 29")]}

    def day_issue(n):
        st = KIND(n)
        return (
            f'<a {issue_link(n)} style="display: flex; align-items: center; gap: 4px; height: 17px; padding: 0 3px; '
            f'border-radius: 4px; {SMALL}; {MUT if st == "done" else "font-weight: 500"}">'
            f'{p.st(st, 13)}<span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{NAME(n)}</span></a>'
        )

    weeks = []
    for w in range(6):
        cells = []
        for i in range(7):
            d = w * 7 + i - 1
            real = 30 + d if d < 1 else d if d < 32 else d - 31
            far, today = d < 1 or d > 31, d == TODAY.day
            ns = dues.get(d, [])
            has_band = w in bands
            cap = 1 if has_band else 2
            show, more_n = (ns, 0) if len(ns) <= cap else (ns[:cap], len(ns) - cap)
            look = "background: var(--acc); color: var(--onacc); font-weight: 700" if today else MUT if far or d < TODAY.day else "font-weight: 600"
            num = f'<span style="display: grid; place-items: center; min-width: 19px; height: 19px; padding: 0 3px; box-sizing: border-box; border-radius: 10px; {look}; {SMALL}">{"Jan " if d == 32 else ""}{real}</span>'
            late = f'<span style="{SMALL}; font-weight: 600; color: var(--prog)">2 late</span>' if d == 14 else ""
            room = '<span style="flex: none; height: 15px"></span>' if has_band else ""
            rest = f'<button style="align-self: flex-start; height: 16px; padding: 0 3px; border: 0; background: none; {SMALL}; font-weight: 600; color: var(--acc)">+{more_n} more</button>' if more_n else ""
            ground = f"background: var(--{'well' if far else 'panel'})"
            cells.append(
                f'<div role="gridcell" aria-label="{"January" if d > 31 else "November" if d < 1 else "December"} {real}" '
                f'style="min-width: 0; box-sizing: border-box; padding: 2px 3px 0; display: flex; flex-direction: column; gap: 1px; '
                f'border-top: 1px solid var(--line){"; border-left: 1px solid var(--line)" if i else ""}; {ground}">'
                f'<span style="flex: none; display: flex; align-items: center; justify-content: space-between; height: 19px">{num}{late}</span>'
                f'{room}{"".join(day_issue(n) for n in show)}{rest}</div>'
            )
        bars = "".join(
            f'<span style="position: absolute; top: 22px; left: 0; right: 0; height: 15px; box-sizing: border-box; padding: 0 6px; '
            f'display: flex; align-items: center; gap: 5px; background: color-mix(in srgb, var({PROJ[c][1]}) 16%, var(--panel)); '
            f'{SMALL}; font-weight: 600; white-space: nowrap">{wave(PROJ[c][1], 13) + t if t else ""}</span>'
            for _, _, c, t in bands.get(w, [])
        )
        weeks.append(f'<div role="row" style="position: relative; flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr))">{"".join(cells)}{bars}</div>')

    names = "".join(f'<span role="columnheader" style="padding: 0 0 4px 5px; {SMALL}; font-weight: 500; {MUT}">{d}</span>' for d in ("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"))
    grid = f'<div role="grid" aria-label="December 2026" style="flex: 1; min-height: 0; display: flex; flex-direction: column"><div role="row" style="display: grid; grid-template-columns: repeat(7, minmax(0, 1fr))">{names}</div>{"".join(weeks)}</div>'
    bar = calendarbar(p, "December 2026", "Month").replace("padding: 2px 18px 12px 12px", "padding: 0 12px 8px 10px")
    bar = bar.replace("</span></div>", f'</span><button style="{SEC}; height: 28px; margin-left: auto; padding: 0 10px; {SMALL}">11 late or without a date</button></div>')
    return screen("Calendar: month, smallest window", p, seen(p, "calendar", bar + grid, True), True)


def CalendarDrawerSmall():
    """Calendar at 960 x 640 with '11 late or without a date' open as a right-hand overlay drawer
    so the seven day columns underneath keep their readable width."""
    p = Page()
    bar = calendarbar(p, "Dec 13 to 19", "Week").replace("padding: 2px 18px 12px 12px", "padding: 0 12px 8px 10px")
    bar = bar.replace(
        "</span></div>",
        f'</span><button aria-expanded="true" style="{SEC}; height: 28px; margin-left: auto; padding: 0 10px; {SMALL}; background: var(--sel); --ko: var(--sel)">11 late or without a date</button></div>',
    )
    late_cards = "".join(loose(p, n, f'<br><span style="{SMALL}; font-weight: 600; color: var(--prog)">2 days late</span>') for n in (21, 23))
    none_cards = "".join(loose(p, n) for n in (19, 16, 45))
    drawer = (
        f'<aside role="dialog" aria-label="Late, and without a date" style="position: absolute; z-index: 4; top: 0; right: 0; bottom: 0; '
        f'width: 266px; box-sizing: border-box; padding: 11px 13px 12px; border-left: 1px solid var(--line); '
        f'background: var(--card); --ko: var(--card); box-shadow: -12px 0 32px rgba(10, 14, 20, .18); '
        f'display: flex; flex-direction: column; gap: 7px; overflow: hidden">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 2px">'
        f'<h3 style="margin: 0; font-size: 14px; font-weight: 700">Late <span style="font-weight: 400; {MUT}">2</span></h3>'
        f'<button aria-label="Close" style="width: 26px; height: 26px; display: grid; place-items: center; border: 0; border-radius: 6px; background: none; {MUT}">{p.ic("close", 14)}</button></div>'
        f'{late_cards}'
        f'<h3 style="margin: 6px 0 0; display: flex; justify-content: space-between; font-size: 14px; font-weight: 700">Without a date<span style="font-weight: 400; {MUT}">9</span></h3>'
        f'<span style="display: flex; align-items: center; gap: 7px; height: 30px; box-sizing: border-box; padding: 0 9px; border: 1px solid var(--line); border-radius: 7px; {SMALL}; {MUT}">{p.ic("search", 14)}Find one</span>'
        f'{none_cards}'
        f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">6 more · Drag onto a day or press {kbd("D")}.</p></aside>'
    )
    area = f'<div style="position: relative; flex: 1; min-height: 0; display: flex">{weekgrid(p, True)}{drawer}</div>'
    return screen("Calendar: late and undated drawer, smallest window", p, seen(p, "calendar", bar + area, True), True)


def TimelineWeekSmall():
    """Timeline in Week zoom at 960 x 640 with 'Week | Month | Quarter' and edge/open-end bars."""
    p = Page()
    small_lines = [
        ("Claims and status", "--prog", -55, 48, .61, True, "Until Jan 29", [
            (22, -14, -12, {"before": "Ended Dec 1"}),
            (21, -5, 2, {"late": "2 days late"}),
            (14, 1, 6),
            (34, 1, 3.5, {"open_end": True}),
            (59, 8, 22, {"says": "until Jan 3"}),
            (60, 22, 29, {"after": "From Jan 4"}),
        ], 0),
        ("GitHub", "--done", -11, -2, 1, False, "Finished Dec 11", [], 0),
        ("Look and feel", "--merg", -13, 44, .64, False, "Until Jan 25", [], 0),
        ("Phone app", "--rev", 36, 90, 0, False, "From Jan 18", [], 0),
    ]
    days = [(d + .1, (datetime.date(2026, 12, 13) + datetime.timedelta(d)).day) for d in range(14) if d != 3]
    heads = [("Dec 13", 0), ("Dec 20", 7)]
    grid = _edge_timegrid(p, small_lines, 32, 268, 3.5, 16, heads, days, (7,), 14.0, show_scroll=True)
    bar = timebar(p, "Dec 13 to 26", "Week", "").replace("padding: 2px 18px 12px 12px", "padding: 0 12px 8px 10px")
    return screen("Timeline: week zoom, smallest window", p, sidebar(p, "list", True) + main(allhead(p, MANY) + viewswitcher(p, "timeline", True) + bar + grid), True)


def TimelineQuarterSmall():
    """Timeline in Quarter zoom at 960 x 640 with 'Week | Month | Quarter' and folded late-issues notice."""
    p = Page()
    q_lines = [
        ("Claims and status", "--prog", -43, 60, .61, False, f'<span style="font-weight: 600; color: var(--prog)">2 late</span>, until Jan 29', [], 0),
        ("Phone app", "--rev", 48, 102, 0, True, "Until Mar 12", [
            (18, 48, 67),
            (40, 60, 86),
            (41, None, 101.5, {"says": "Due Mar 12"}),
        ], 6),
        ("Look and feel", "--merg", -1, 56, .64, False, "Until Jan 25", [], 0),
        ("GitHub", "--done", -4, 11, 1, False, "Done Dec 11", [], 0),
        ("Rooms", "--ask", 37, 102, 0, False, "Until Mar 12", [], 0),
        ("Canvas", "--merg", 90, 151, 0, False, "Until Apr 30", [], 0),
    ]
    heads = [("Dec", 0), ("Jan", 31), ("Feb", 62), ("Mar", 90), ("Apr", 121), ("May", 151)]
    grid = _edge_timegrid(p, q_lines, 2.35, 268, 15.5, 16, heads, [], (31, 62, 90, 121, 151), 186.0, show_scroll=True, rail=("Oct", "Aug"))
    bar = timebar(p, "Dec to May", "Quarter", "").replace("padding: 2px 18px 12px 12px", "padding: 0 12px 8px 10px")
    return screen("Timeline: quarter zoom, smallest window", p, sidebar(p, "list", True) + main(allhead(p, MANY) + viewswitcher(p, "timeline", True) + bar + grid), True)


def CycleNextSmall():
    """Next cycle at 960 x 640: summary bar above the list (matching CycleNowSmall) instead of a cramped side column."""
    p = Page()
    low, high = min(LATELY), max(LATELY)
    first, last = TO + datetime.timedelta(1), TO + datetime.timedelta(14)
    left_over = ALL_ - DONE
    tabs = [("now", f"Cycle {CYCLE}, now", "CycleNow.dc.html"), ("next", f"Cycle {CYCLE + 1}, next", "CycleNext.dc.html"), ("over", "Finished", "CycleOver.dc.html")]
    summary = (
        f'<div style="flex: none; display: flex; align-items: center; gap: 14px; padding: 10px 14px 11px; '
        f'border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<p style="margin: 0; display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap">'
        f'<strong style="font-size: 15px">Undo, and the board by keyboard</strong>'
        f'<span style="{SMALL}; {MUT}">{short(first)} to {short(last)}</span></p>'
        f'<p style="margin: 2px 0 0; {SMALL}"><strong>{NEXT} are planned.</strong> Usually {low} to {high}. '
        f'<span style="{MUT}">{left_over} open in cycle {CYCLE} may come on top.</span></p></div>'
        f'<div style="flex: none; display: flex; gap: 6px">'
        f'<a href="CycleDays.dc.html" style="{SEC}; height: 28px; padding: 0 9px; {SMALL}">Move days…</a>'
        f'<button style="{SEC}; height: 28px; padding: 0 9px; {SMALL}">Begin now…</button></div></div>'
    )
    todo_ns, back_ns = PLANNED[0][1], PLANNED[1][1]
    more_todo = f'<button style="display: block; width: 100%; height: 34px; padding: 0 18px 0 42px; border: 0; border-bottom: 1px solid var(--line); background: none; text-align: left; {SMALL}; {B}; color: var(--acc)">Show {len(todo_ns) - 4} more</button>'
    rows = igroup(p, "todo", len(todo_ns), [irow(p, n, "todo", small=True) for n in todo_ns[:4]] + [more_todo]) + igroup(p, "backlog", len(back_ns), [irow(p, n, "backlog", small=True) for n in back_ns])
    body = summary + f'<div style="flex: 1; min-height: 0; overflow: hidden">{rows}</div>'
    return page("The next cycle, smallest window", p, side(p, "cycles", small=True) + main(pagehead(named("Cycles", "Cycle"), "next", tabs) + viewbar(p, "list") + body), True)


# ================================================================
# Export rows for build.py (set held1)
# ================================================================

HP = [
    [
        ("TableHeading", "Table: column heading menu and renaming a title", TableHeading, False),
        ("TableStates", "Table: moving columns, dragging an edge, cell typing and edge cases", TableStates, (1440, 760)),
    ],
    [
        ("TimelineEdges", "Timeline: past both edges, open-ended bar and sideways scrolling", TimelineEdges, False),
        ("CalTimeStates", "Calendar and timeline: Display menus, due before start and undated issues", CalTimeStates, (1440, 720)),
        ("CalendarMonthSmall", "Calendar: month at 960 × 640", CalendarMonthSmall, True),
        ("CalendarDrawerSmall", "Calendar: late and undated drawer at 960 × 640", CalendarDrawerSmall, True),
        ("TimelineWeekSmall", "Timeline: week zoom at 960 × 640", TimelineWeekSmall, True),
        ("TimelineQuarterSmall", "Timeline: quarter zoom at 960 × 640", TimelineQuarterSmall, True),
    ],
    [
        ("MapCircle", "Map: a circle, what waits for it, and drawing a line", MapCircle, False),
        ("MapStates", "Map: planned days, box menu, chosen line, tying two issues and quiet states", MapStates, (1440, 810)),
    ],
    [
        ("SnoozedBoard", "Board: snoozed cards and the Snoozed filter", SnoozedBoard, False),
        ("KeysRecord", "Quick-Add shortcut: press the keys you want", KeysRecord, False),
        ("YoursStates", "Snooze, own fields, favorites, Quick-Add and shortcut dialog buttons", YoursStates, (1440, 900)),
        ("LookStates", "Appearance: saving a look, small window, kept colors and font files", LookStates, (1440, 690)),
        ("SnoozedBoardSmall", "Board: snoozed cards at 960 × 640", lambda: SnoozedBoard(True), True),
    ],
    [
        ("ProjectStepAdd", "Project Overview: adding a milestone, draft update with Publish, due mark and paused weeks", ProjectStepAdd, False),
        ("GoalNew", "Roadmap: making a new initiative", GoalNew, False),
        ("GoalPage", "An initiative’s own page: projects, Paused, Canceled, old health and multi-project graph", GoalPage, False),
        ("CycleDays", "Cycles: moving the days of the next cycle", CycleDays, False),
        ("PlanStates", "Projects, updates, cycles, votes and team settings: more states", PlanStates, (1440, 870)),
        ("CycleNextSmall", "The next cycle at 960 × 640", CycleNextSmall, True),
    ],
    [
        ("TriageTeams", "Triage: several teams, Put away unfolded, and an outside issue open", TriageTeams, False),
        ("TriageStates", "Triage, rules and templates: more states", TriageStates, (1440, 880)),
    ],
    [
        ("SnoozedBoardDark", "Board: snoozed cards and the Snoozed filter, dark", lambda: SnoozedBoard(mode="Dark"), False),
        ("TimelineEdgesDark", "Timeline: past both edges and open-ended bars, dark", lambda: TimelineEdges("Dark"), False),
        ("ProjectStepAddDark", "Project Overview: adding a milestone and draft update, dark", lambda: ProjectStepAdd("Dark"), False),
        ("TriageTeamsDark", "Triage: several teams and an outside issue, dark", lambda: TriageTeams("Dark"), False),
    ],
]
HP = [[(name, title_, _held_told(newest(_more_issues(draw))), small_) for name, title_, draw, small_ in r] for r in HP]
