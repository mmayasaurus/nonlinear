"""Set one1: the unified page Automations, where everything that happens by itself lives in one list:
what Triage does with a new issue, issues that come back, the bell at a saved view, and lines the owner wrote.

Drawings:
- Automations (+ Dark, + Small): the team settings tab with "For: this team" and "For: all teams"
- AutomationNew (+ Dark, + Small): the box for a new line (When, only if, then), kinds to choose from, folded More options
- AutomationBack (+ Small): an issue that comes back (how often, what the new issue looks like, next one, "Skip the next one")
- AutomationBell: at a saved view, the bell menu with its two choices and the line to Automations
- AutomationDid (+ Dark): one line opened, what it did lately with issue, time, and Undo where possible
- AutomationsEmpty: nothing there yet, with three suggestions, none switched on
- AutomationRefused (+ Dark): a line that couldn't run (its label is in the trash), said at the line, with ways to mend it
- AutomationPhone (390 x 844): the same list on the phone, read and switched off or on.

Today is Wednesday, December 16, 2026, matching planning.py and planning_more.py.
"""
import datetime
from kit import *
import phone
import planning
import planning_more
import yours
from accounts import QUIET, footer, title
from accounts_more import LINK, swap
from board import ISS, issue_link
from chats import SMALL, UL
from daily import CARET, DOWN, page, pick
from issue import act
from keys import rad
from phone import BELL
from planning import FOUND, TODAY, day, side
from planning_more import STRONG, fits
from rest import saved
from routing import B, INFO, card, column, far, flip, fold, info, named, told
from screens import MUT
from teams import dot, more

assert TODAY == datetime.date(2026, 12, 16) and TODAY.strftime("%A") == "Wednesday"
NEXT_MON = datetime.date(2026, 12, 21)
SECOND_MON = datetime.date(2026, 12, 28)
THIRD_MON = datetime.date(2027, 1, 4)
assert all(d.weekday() == 0 for d in (NEXT_MON, SECOND_MON, THIRD_MON))

AUTO_INFO = {
 "Begins to fit": (
  "Runs once when a change or a new day makes an issue match this view. "
  "Another edit while it still matches won’t tell you twice."
 ),
}
assert all(len(t) <= 240 for t in AUTO_INFO.values())

def _told(draw):
    """Register this file's little i entries only while drawing it, so earlier files keep their IDs."""
    def run():
        INFO.update(AUTO_INFO)
        try: return draw()
        finally:
            for k in AUTO_INFO: del INFO[k]
    return told(run)

# ------------------------------------------------ Shared team-settings frame
TEAM_TABS = [
 ("general", "General", "TeamPlanning.dc.html"),
 ("statuses", "Statuses", "TeamStatuses.dc.html"),
 ("labels", "Labels", "TeamLabels.dc.html"),
 ("proof", "Proof", "TeamProof.dc.html"),
 ("github", "GitHub", "TeamGitHub.dc.html"),
 ("fields", "Own fields", "TeamFields.dc.html"),
 ("automations", "Automations", "Automations.dc.html"),
]

def teamhead(p, tab="automations", small=False, right=""):
    head = pagehead("Settings of Nonlinear", tab, TEAM_TABS, "" if small else right)
    if small:
        old = "gap: 18px; min-height: 56px; box-sizing: border-box; padding: 12px 18px"
        new = "gap: 10px; min-height: 50px; box-sizing: border-box; padding: 9px 14px"
        assert old in head
        head = head.replace(old, new).replace("padding: 0 11px", "padding: 0 7px; white-space: nowrap")
    return head

def autoframe(p, body, small=False, over="", right=None):
    r = saved(p) if right is None else right
    return side(p, "team", small=small) + main(teamhead(p, "automations", small, r) + body) + over

def crumb_bar(p, name, right="", small=False):
    chev = f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
    return (
        f'<div style="display: flex; align-items: center; gap: 8px; min-height: {32 if small else 36}px; '
        f'margin-bottom: {10 if small else 14}px">'
        f'<a href="Automations.dc.html" style="font-size: {16 if small else 18}px; font-weight: 500; {MUT}; white-space: nowrap">Automations</a>'
        f'{chev}<h2 style="margin: 0; font-size: {16 if small else 18}px; line-height: 1.3; font-weight: 700; '
        f'min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{name}</h2>'
        f'<span style="margin-left: auto; display: inline-flex; align-items: center; gap: 10px">{right}</span></div>'
    )

# ------------------------------------------------ The unified list of automations
# (key, icon, plain-words sentence, small-window short sentence, meta line, on, href)
ITEMS = [
 (
  "github",
  "cloud",
  f"When an issue comes in from {STRONG('GitHub')}, give it to {STRONG('Triage')}.",
  f"When an issue comes in from {STRONG('GitHub')}, give it to {STRONG('Triage')}.",
  "From GitHub · Last ran yesterday at 4:18 PM · 6 times this month",
  True,
  "AutomationDid.dc.html",
 ),
 (
  "triage",
  "triage",
  f"When an issue enters {STRONG('Triage')} with “import”, add label {STRONG('Import')} and priority {STRONG('High')}.",
  f"When an issue enters {STRONG('Triage')} with “import”, add {STRONG('Import')} and {STRONG('High')}.",
  "Triage · Last ran 12 minutes ago · 9 times this month",
  True,
  "AutomationDid.dc.html",
 ),
 (
  "monday",
  "undo",
  f"Every {STRONG('Monday at 8:00 AM')}, make {STRONG('Bring the libraries up to date')}.",
  f"Every {STRONG('Monday at 8:00 AM')}, make {STRONG('Bring the libraries up to date')}.",
  "Comes back · Madder, then Merino · Last made December 14 · Next on December 21",
  True,
  "AutomationBack.dc.html",
 ),
 (
  "bell_fit",
  "bell",
  f"In {STRONG('Needs me today')}, tell me when one {STRONG('begins to fit')}.",
  f"In {STRONG('Needs me today')}, tell me when one {STRONG('begins to fit')}.",
  "Saved view bell · Last told you today at 1:42 PM · On this Mac",
  True,
  "AutomationBell.dc.html",
 ),
 (
  "bell_done",
  "bell",
  f"In {STRONG('Needs me today')}, tell me when one {STRONG('is finished')}.",
  f"In {STRONG('Needs me today')}, tell me when one {STRONG('is finished')}.",
  "Saved view bell · Never ran yet · Switched off",
  False,
  "AutomationBell.dc.html",
 ),
 (
  "own",
  "flag",
  f"When a check is {STRONG('sent back twice')}, tell me and add label {STRONG('I want to see it')}.",
  f"When a check is {STRONG('sent back twice')}, tell me and add {STRONG('I want to see it')}.",
  "Yours · Last ran December 12 · 2 times this month",
  True,
  "AutomationDid.dc.html",
 ),
]

def _kind_icon(p, ic, on=True, stuck=False):
    if stuck:
        return p.st("stuck", 18)
    col = "color: var(--mut)" if not on else "color: var(--acc)" if ic in ("bell", "undo") else MUT
    if ic == "bell":
        return f'<span style="display: flex; {col}">{BELL(17)}</span>'
    return p.ic(ic, 17, col)

def _toolbar(p, scope="For: this team", small=False, show_new=True, kind_filter=True):
    sw = rad(p, "Scope", scope, "For: this team", "For: all teams", pad=10 if small else 12)
    filt = (
        f'<button aria-haspopup="menu" style="{SEC}; height: {28 if small else 30}px; padding: 0 9px 0 11px; '
        f'{SMALL}; font-weight: 500">All kinds{DOWN(p, 11)}</button>'
        if kind_filter and not small else ""
    )
    add_btn = (
        f'<a href="AutomationNew.dc.html" style="{PRIM}; height: {30 if small else 32}px; '
        f'padding: 0 {10 if small else 12}px; {SMALL if small else ""}">{p.ic("plus", 15)}New automation</a>'
        if show_new else ""
    )
    return (
        f'<div style="display: flex; align-items: center; gap: 10px; margin-bottom: {10 if small else 14}px">'
        f'{sw}{filt}<span style="flex: 1"></span><a href="LongJobs.dc.html" style="{LINK}">Long jobs</a>{add_btn}</div>'
    )

def _auto_row(p, item, first=False, small=False, refused_box=""):
    key, ic, text, short_text, meta, on, href = item
    is_stuck = bool(refused_box)
    row_on = False if is_stuck else on
    sentence = short_text if small else text
    pad = "9px 10px 10px 13px" if small else "12px 12px 13px 16px"
    tone = "" if row_on or is_stuck else f"; {MUT}"
    meta_html = (
        f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}; white-space: nowrap; '
        f'overflow: hidden; text-overflow: ellipsis">{meta}</span>'
        if not is_stuck else ""
    )
    open_link = (
        f'<a href="{href}" style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="display: block; font-size: {14 if small else 15}px; max-width: 72ch{tone}">{sentence}</span>'
        f'{meta_html}</a>'
    )
    ctrl = (
        f'<span style="flex: none; display: inline-flex; align-items: center; '
        f'margin-top: {-3 if small else -2}px; margin-right: -4px">'
        f'{flip(row_on, f"Switch {key}")}</span>'
    )
    return (
        f'<li style="padding: {pad}{"" if first else "; border-top: 1px solid var(--line)"}">'
        f'<div style="display: flex; align-items: flex-start; gap: {10 if small else 13}px">'
        f'<span style="flex: none; display: flex; padding-top: {2 if small else 3}px">{_kind_icon(p, ic, row_on, is_stuck)}</span>'
        f'{open_link}{ctrl}</div>{refused_box}</li>'
    )

def _automations_body(p, small=False, refused=False):
    intro_ = (
        f'<p style="margin: 0 0 {10 if small else 15}px; max-width: 68ch; font-size: {14 if small else 15}px; '
        f'line-height: 1.48; text-wrap: pretty">'
        f'Everything that happens by itself in Nonlinear. Nothing here asks an AI.</p>'
    )
    if refused:
        triage_item = ITEMS[1]
        others = [x for x in ITEMS if x[0] != "triage"]
        mend = (
            f'<div role="status" style="margin: 10px 0 2px 30px; padding: 12px 15px 13px; '
            f'border: 1px solid var(--stuck); border-radius: 9px; background: var(--card); --ko: var(--card)">'
            f'<p style="margin: 0; font-size: 14px; {B}; color: var(--stuck)">'
            f'Couldn’t run 12 minutes ago: the label “Import” is in the trash</p>'
            f'<p style="margin: 5px 0 11px; max-width: 64ch; line-height: 1.5; text-wrap: pretty">'
            f'It tried to label NON-53, left NON-53 as Weld filed it, and paused itself so nothing fails quietly. '
            f'Nothing else was held up.</p>'
            f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">'
            f'{act("Choose another label…")}'
            f'{act("Put “Import” back from trash")}'
            f'<button style="{QUIET}; height: 30px; padding: 0 9px; {SMALL}">Remove this line</button></div>'
            f'<p style="margin: 9px 0 0; {SMALL}; {MUT}">Once the label is back or changed, you can switch this line on again.</p>'
            f'</div>'
        )
        rows = [_auto_row(p, triage_item, first=True, small=small, refused_box=mend)]
        rows += [_auto_row(p, it, first=False, small=small) for it in others]
    else:
        rows = [_auto_row(p, it, first=(i == 0), small=small) for i, it in enumerate(ITEMS)]
    foot = (
        f'<p style="margin: {9 if small else 12}px 2px {2 if small else 4}px; max-width: 72ch; {SMALL}; '
        f'line-height: 1.48; {MUT}; text-wrap: pretty">'
        f'Every change names its automation in the history and can be undone. What comes from somebody outside always waits in Triage.</p>'
    )
    more_ = fold(
        p, "More options", 3,
        "How often a line may run (10 an hour per issue, 3 steps, 200 a minute). You don’t need these.",
        pad=0,
    )
    if small:
        more_ = more_.replace("min-height: 43px", "min-height: 36px")
    inner = intro_ + _toolbar(p, small=small) + card(rows, "Automations") + foot + more_
    col = column(inner, small, wide=860, pad=18)
    if small:
        col = col.replace("padding: 16px 24px 0", "padding: 12px 18px 0")
    return col

# ------------------------------------------------ 1. Automations (+ Dark, + Small)
def Automations(small=False, mode="Light"):
    p = Page()
    return page("Automations", p, autoframe(p, _automations_body(p, small), small), small, mode=mode)

# ------------------------------------------------ 2. AutomationNew (+ Dark, + Small)
WHEN_KINDS = [
 ("triage", "Enters Triage"),
 ("cloud", "Comes from GitHub"),
 ("list", "Status changes"),
 ("flag", "Check is sent back"),
 ("undo", "On a schedule"),
 ("bell", "Fits a saved view"),
 ("pr", "Pull request merges"),
 ("more", "More…"),
]

def AutomationNew(small=False, mode="Light"):
    """The box for a new line: When (with kinds to choose from in plain words), Only if, Then, preview + 30-day trial, folded More options."""
    p = Page()
    m = lambda ic: p.ic(ic, 14)
    plus = f'<button style="{QUIET}; height: {28 if small else 32}px; gap: 5px; {SMALL}">{p.ic("plus", 14)}Add</button>'

    def kind_btn(ic, label):
        on = label == "Check is sent back"
        look = (
            "border: 1.5px solid var(--acc); background: var(--soft); --ko: var(--soft); font-weight: 600"
            if on else
            "border: 1px solid var(--line); background: var(--card); --ko: var(--card); font-weight: 500"
        )
        ic_html = (
            f'<span style="display: flex; color: var({"--acc" if on else "--mut"})">{BELL(14)}</span>'
            if ic == "bell" else
            p.ic(ic, 14, "color: var(--acc)" if on else MUT)
        )
        h = 28 if small else 32
        return (
            f'<button role="radio" aria-checked="{"true" if on else "false"}" '
            f'style="display: inline-flex; align-items: center; gap: 6px; height: {h}px; box-sizing: border-box; '
            f'padding: 0 {8 if small else 10}px; {look}; border-radius: 7px; {SMALL}; white-space: nowrap">'
            f'{ic_html}{label}</button>'
        )

    kinds_grid = (
        f'<div role="radiogroup" aria-label="When should this run?" '
        f'style="display: flex; flex-wrap: wrap; gap: {5 if small else 7}px">'
        f'{"".join(kind_btn(*k) for k in WHEN_KINDS)}</div>'
    )
    times_pick = (
        f'<div style="display: flex; align-items: center; gap: 8px; margin-top: {6 if small else 8}px; {SMALL}">'
        f'<span style="{MUT}">After it is sent back</span>'
        f'{rad(p, "How many times", "2", "1", "2", "3", "Other…", pad=9 if small else 11)}'
        f'<span style="{MUT}">times</span></div>'
    )

    def sec_row(lbl, inner, sub="", top_pad=False):
        lw = 64 if small else 76
        sub_h = f'<p style="margin: {3 if small else 5}px 0 0; {SMALL}; {MUT}">{sub}</p>' if sub else ""
        return (
            f'<div style="display: flex; align-items: flex-start; gap: {10 if small else 14}px">'
            f'<span style="flex: none; width: {lw}px; font-size: {14 if small else 15}px; font-weight: 700; '
            f'line-height: {28 if small else 32}px; white-space: nowrap">{lbl}</span>'
            f'<div style="flex: 1; min-width: 0">{inner}{sub_h}</div></div>'
        )

    chip_h = lambda html: html.replace("height: 32px", "height: 28px").replace("height: 30px", "height: 26px") if small else html
    only_if = sec_row(
        "Only if",
        f'<div style="display: flex; flex-wrap: wrap; gap: {5 if small else 7}px">'
        f'{chip_h(fits(p, m("shape"), "Type", "is", "Bug"))}'
        f'{chip_h(fits(p, wave("--prog", 14), "Project", "is", "Claims and status"))}'
        f'{plus}</div>',
        "" if small else "Leave empty to run on every issue in Nonlinear.",
    )
    tell_chip = (
        f'<span style="--ko: var(--card); display: inline-flex; align-items: center; height: {28 if small else 32}px; '
        f'box-sizing: border-box; border: 1px solid var(--line); border-radius: 7px; background: var(--card)">'
        f'<button style="display: inline-flex; align-items: center; gap: 7px; height: {26 if small else 30}px; '
        f'padding: 0 3px 0 10px; border: 0; background: none; white-space: nowrap">'
        f'<span style="display: flex; color: var(--acc)">{BELL(14)}</span><span style="{B}">Tell me</span></button>'
        f'<button aria-label="Take Tell me away" style="width: 27px; height: {26 if small else 30}px; display: grid; '
        f'place-items: center; padding: 0; border: 0; background: none; {MUT}">{p.ic("close", 13)}</button></span>'
    )
    then_ = sec_row(
        "Then",
        f'<div style="display: flex; flex-wrap: wrap; gap: {5 if small else 7}px">'
        f'{tell_chip}'
        f'{chip_h(fits(p, dot("--ask"), "Add", "label", "I want to see it"))}'
        f'{plus}</div>',
    )
    trial = (
        f'<section style="padding: {8 if small else 11}px {12 if small else 14}px; border-radius: 9px; '
        f'background: var(--well); --ko: var(--well); line-height: 1.45">'
        f'<p style="margin: 0; font-size: {13 if small else 14}px">'
        f'“When a check is sent back twice on a {STRONG("Bug")} in {STRONG("Claims and status")}, '
        f'tell me and add label {STRONG("I want to see it")}.”</p>'
        f'<p style="margin: {3 if small else 5}px 0 0; display: flex; align-items: center; gap: 10px; {SMALL}; {MUT}">'
        f'<span>Tried on the last 30 days: this would have run on {STRONG("3 issues")}.</span>'
        f'<button style="{LINK}; {SMALL}">See which 3</button></p></section>'
    )
    folded = (
        f'<div style="border-top: 1px solid var(--line)">'
        f'{fold(p, "More options", 3, "How often it may run (10 an hour, 3 steps), and turning on without trying.", pad=0).replace("min-height: 43px", f"min-height: {34 if small else 38}px")}'
        f'</div>'
    )
    scope_btn = (
        f'<button aria-haspopup="listbox" style="{SEC}; height: {28 if small else 30}px; padding: 0 9px 0 10px; {SMALL}">'
        f'<span style="{MUT}; font-weight: 400">For:</span>this team{DOWN(p, 11)}</button>'
    )
    head = (
        f'<div style="padding: {13 if small else 18}px {14 if small else 18}px 0 {18 if small else 20}px; '
        f'display: flex; align-items: center; gap: 10px">'
        f'<h2 style="margin: 0; font-size: {17 if small else 19}px; font-weight: 700">New automation</h2>'
        f'<span style="margin-left: auto; display: inline-flex; align-items: center; gap: 8px">{scope_btn}'
        f'<button aria-label="Close" style="width: 28px; height: 28px; display: grid; place-items: center; '
        f'border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close", 15)}</button></span></div>'
    )
    body = (
        f'<div style="padding: {11 if small else 16}px {18 if small else 20}px {10 if small else 14}px; '
        f'display: flex; flex-direction: column; gap: {11 if small else 15}px">'
        f'{sec_row("When", kinds_grid + times_pick)}{only_if}{then_}{trial}{folded}</div>'
    )
    foot = footer(
        "Counts for what happens from now on.",
        "Cancel",
        f'<button style="{PRIM}">Save and switch on</button>',
    )
    if small:
        foot = foot.replace("padding: 13px 20px", "padding: 10px 18px")
    d = dialog("New automation", 690 if small else 730, head + body + foot)
    return page("New automation", p, autoframe(p, _automations_body(p, small), small, veil(d, 48 if small else 92)), small, mode=mode)

# ------------------------------------------------ 3. AutomationBack (+ Small)
def AutomationBack(small=False):
    """An issue that comes back, opened on Automations: next one + Skip the next one, how often, and what the new issue looks like."""
    p = Page()
    drop = lambda t, lead="": (
        f'<button aria-haspopup="menu" style="display: inline-flex; align-items: center; gap: 6px; '
        f'height: {28 if small else 32}px; padding: 0 9px 0 11px; border: 1px solid var(--line); '
        f'border-radius: 7px; background: var(--card); --ko: var(--card); {B}; white-space: nowrap">'
        f'{lead}{t}{DOWN(p, 11)}</button>'
    )
    # 1. Next one card — focal point with "Skip the next one"
    next_sub = (
        f"Then {day(SECOND_MON)} and {day(THIRD_MON)}. Madder next, then Merino."
        if small else
        f"Then {day(SECOND_MON)} and {day(THIRD_MON)}. Madder takes the next one, then Merino."
    )
    next_card = (
        f'<section aria-label="Next issue" style="display: flex; align-items: center; gap: {11 if small else 16}px; '
        f'padding: {8 if small else 14}px {12 if small else 16}px; border: 1px solid var(--acc); border-radius: 10px; '
        f'background: var(--soft); --ko: var(--soft); margin-bottom: {8 if small else 16}px">'
        f'<span style="flex: none; display: flex; color: var(--acc)">{p.ic("calendar", 20 if small else 22)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<p style="margin: 0; font-size: {14 if small else 15}px; font-weight: 700">'
        f'Next one: Monday, {day(NEXT_MON)} at 8:00 AM</p>'
        f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">{next_sub}</p></div>'
        f'<div style="flex: none; display: flex; align-items: center; gap: 7px">'
        f'<button style="{SEC}; height: {28 if small else 32}px; padding: 0 {10 if small else 12}px; {SMALL if small else ""}">Skip the next one</button>'
        f'{"" if small else f"<button style=\"{SEC}; height: 32px; padding: 0 12px\">Make one now</button>"}'
        f'</div></section>'
    )

    # 2. How often card
    days = "".join(
        f'<button aria-pressed="{"true" if d == "Mo" else "false"}" '
        f'style="width: {28 if small else 34}px; height: {28 if small else 32}px; padding: 0; '
        f'border: {"2px solid var(--acc)" if d == "Mo" else "1px solid var(--line)"}; border-radius: 7px; '
        f'background: {"var(--soft)" if d == "Mo" else "var(--card)"}; {SMALL if small else ""}; '
        f'font-weight: {700 if d == "Mo" else 500}">{d}</button>'
        for d in ("Su", "Mo", "Tu", "We", "Th", "Fr", "Sa")
    )
    def hrow(lbl, inner, first=False, top_=False):
        pad = "6px 12px" if small else "11px 16px"
        al = "flex-start" if top_ else "center"
        lpad = "padding-top: 4px; " if top_ else ""
        return (
            f'<li style="display: flex; align-items: {al}; gap: {10 if small else 16}px; padding: {pad}'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="flex: none; width: {98 if small else 124}px; {lpad}{B}; white-space: nowrap">{lbl}</span>'
            f'<div style="flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: {6 if small else 8}px">'
            f'{inner}</div></li>'
        )
    faces = "".join(
        f'<span style="display: inline-flex; align-items: center; gap: 6px; height: {26 if small else 30}px; '
        f'padding: 0 9px 0 5px; border: 1px solid var(--line); border-radius: 7px; {SMALL}; {B}">'
        f'{p.av(n, 18)}{n}</span>'
        for n in ("Madder", "Merino")
    )
    r_when = hrow("Every", drop("week") + days + f'<span style="{MUT}; margin-left: 2px">at</span>' + drop("8:00 AM"), first=True)
    r_due = hrow("Due", rad(p, "Due", "5 days", "3 days", "5 days", "1 week", "Other…", "Never", pad=8 if small else 10))
    add_turn = f'<button style="{QUIET}; height: {26 if small else 28}px; padding: 0 6px; gap: 4px; {SMALL}">{p.ic("plus", 14)}Add</button>'
    who_rad = rad(p, "Who gets it", "One after the other", "Whoever is free", "Always the same", "One after the other", pad=8 if small else 10)
    if small:
        who_inner = (
            f'<div style="display: flex; flex-direction: column; gap: 5px; width: 100%">'
            f'<div>{who_rad}</div>'
            f'<div style="display: flex; align-items: center; gap: 6px">{faces}{add_turn}</div></div>'
        )
        r_who = hrow("Who gets it", who_inner, top_=True)
    else:
        r_who = hrow("Who gets it", who_rad + faces + add_turn)
    r_open = hrow(
        "If still open",
        rad(p, "If the last one is still open", "Wait until it is done", "Wait until it is done", "Make a new one anyway", pad=8 if small else 10),
    )
    how_often = (
        f'<section style="margin-bottom: {8 if small else 16}px">'
        f'<h3 style="margin: 0 0 {4 if small else 7}px; font-size: {14 if small else 15}px; font-weight: 700">How often</h3>'
        f'{card([r_when, r_due, r_who, r_open], "How often")}</section>'
    )

    # 3. What the new issue looks like
    chip_sm = lambda h: h.replace("height: 30px", "height: 26px").replace("height: 32px", "height: 26px") if small else h
    meta_chips = (
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: {5 if small else 8}px">'
        f'{chip_sm(pick(p.ic("shape", 14), "Chore"))}'
        f'{chip_sm(pick(p.pri("medium", 13), "Medium"))}'
        f'{chip_sm(pick(wave("--prog", 14), "Claims and status"))}'
        f'{chip_sm(pick(dot("--done"), "Small"))}</div>'
    )
    dm_line = lambda t: (
        f'<li style="display: flex; align-items: center; gap: 8px; min-height: {20 if small else 27}px; '
        f'font-size: {13 if small else 14}px">{p.st("todo", 14 if small else 15)}<span>{t}</span></li>'
    )
    desc_h = (
        "" if small else
        f'<p style="margin: 3px 0 0; max-width: 68ch; {MUT}">'
        f'Check Cargo and npm for updates, run the full test suite, and note any breaking change.</p>'
    )
    preview = (
        f'<section style="margin-bottom: {4 if small else 12}px">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: {4 if small else 7}px">'
        f'<h3 style="margin: 0; font-size: {14 if small else 15}px; font-weight: 700">What the new issue looks like</h3>'
        f'<button style="{SEC}; height: {26 if small else 30}px; padding: 0 10px; {SMALL}">{p.ic("write", 14)}Edit template…</button></div>'
        f'<div style="padding: {8 if small else 15}px {12 if small else 18}px; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<p style="margin: 0; font-size: {14 if small else 17}px; font-weight: 700">Bring the libraries up to date</p>'
        f'{desc_h}{meta_chips}'
        f'<div style="margin-top: {6 if small else 12}px; padding-top: {5 if small else 11}px; border-top: 1px solid var(--line)">'
        f'<p style="margin: 0 0 2px; {SMALL}; {B}; {MUT}">Done means</p>'
        f'<ul style="{UL}">'
        f'{dm_line("Cargo and npm packages are checked for updates")}'
        f'{dm_line("All tests pass after updating")}'
        f'</ul></div></div></section>'
    )
    more_ = fold(
        p, "More options", 2,
        "First day (November 2), and missed days if this Mac was asleep. You don’t need these.",
        pad=0,
    )
    if small:
        more_ = more_.replace("min-height: 43px", "min-height: 30px")

    top_ctrl = f'{flip(True, "Bring the libraries up to date")}{more(p)}'
    head = crumb_bar(p, "Bring the libraries up to date", top_ctrl, small)
    if small:
        head = head.replace("margin-bottom: 10px", "margin-bottom: 6px").replace("min-height: 32px", "min-height: 28px")
    col = column(head + next_card + how_often + preview + more_, small, wide=860, pad=18)
    if small:
        col = col.replace("padding: 16px 24px 0", "padding: 8px 18px 0")
    return page("An issue that comes back", p, autoframe(p, col, small), small)

# ------------------------------------------------ 4. AutomationBell
def AutomationBell():
    """At the saved view 'Needs me today', the bell's small menu with its two choices and the line that leads to Automations."""
    p = Page()
    sb = yours.withfavorites(p, on="view").replace("gap: 20px", "gap: 14px", 1)
    vp = yours.viewpage(p, False)

    # Bell menu hanging right under the bell button in the saved view header
    def bell_choice(label, on, tip="", first=False):
        name_h = f'{label}{info(tip)}' if tip else label
        return (
            f'<div style="display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 4px 10px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="flex: 1; min-width: 0; font-size: 14px; font-weight: 500">{name_h}</span>'
            f'<span style="flex: none; margin-right: -4px">{flip(on, label)}</span></div>'
        )
    where_row = (
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; '
        f'padding: 9px 10px; border-top: 1px solid var(--line)">'
        f'<span style="{SMALL}; {MUT}">Where</span>'
        f'{rad(p, "Where to tell you", "On this Mac", "On this Mac", "Also on phone", pad=9)}</div>'
    )
    to_auto = (
        f'<a href="Automations.dc.html" style="display: flex; align-items: center; gap: 10px; '
        f'padding: 9px 10px 10px; border-top: 1px solid var(--line); border-radius: 0 0 8px 8px; '
        f'background: var(--well); --ko: var(--well)">'
        f'{p.ic("filter", 16, "color: var(--acc)")}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.35">'
        f'<span style="display: block; font-size: 14px; {B}">Open in Automations</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Change both there, or make them do more.</span></span>'
        f'{far(p)}</a>'
    )
    menu = (
        f'<div role="dialog" aria-label="Notices for Needs me today" '
        f'style="{POP}; position: absolute; z-index: 5; left: 0; top: calc(100% + 6px); width: 372px; '
        f'padding: 0; overflow: visible; box-shadow: 0 14px 36px rgba(10, 14, 20, .20)">'
        f'<div style="padding: 11px 12px 9px; border-bottom: 1px solid var(--line)">'
        f'<p style="margin: 0; font-size: 14px; font-weight: 700">Needs me today</p>'
        f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">Notices land in your Inbox, under The rest.</p></div>'
        f'<div style="padding: 2px 2px 0">'
        f'{bell_choice("Tell me when one begins to fit", True, "Begins to fit", first=True)}'
        f'{bell_choice("Tell me when one is finished", False)}'
        f'</div>{where_row}{to_auto}</div>'
    )
    bell_btn = (
        f'<span style="position: relative; display: inline-flex">'
        f'<button aria-label="Notices for this view" aria-haspopup="dialog" aria-expanded="true" '
        f'style="position: relative; width: 32px; height: 32px; display: grid; place-items: center; '
        f'border: 0; border-radius: 7px; background: var(--sel); --ko: var(--sel); color: var(--acc)">'
        f'{BELL(18)}'
        f'<span aria-hidden="true" style="position: absolute; top: 6px; right: 6px; width: 6px; height: 6px; '
        f'border-radius: 3px; background: var(--acc)"></span></button>{menu}</span>'
    )
    anchor = f'<button style="{PRIM}; margin-left: auto">'
    assert vp.count(anchor) == 1
    vp = vp.replace(anchor, bell_btn + anchor, 1)
    return page("Saved view: the bell menu leading to Automations", p, sb + main(vp))

# ------------------------------------------------ 5. AutomationDid (+ Dark)
# (day_group, [(issue_num, status_key, issue_title, what_it_did, time_str, undo_state)])
# undo_state: "undo" | "taken" | "none" | "emptied"
DID_GROUPS = [
 (
  "Today",
  [
   (53, "todo", FOUND[0][3], "Added Import · Priority set to High", "2:35 PM", "undo"),
   (49, "todo", FOUND[4][3], "Added Import · Priority set to High", "11:14 AM", "undo"),
  ],
 ),
 (
  "Earlier",
  [
   (36, "todo", ISS[36][2], "Added Import · Priority set to High", "Dec 15, 4:08 PM", "undo"),
   (34, "progress", ISS[34][2], "Added Import · Priority set to High", "Dec 14, 1:52 PM", "taken"),
   (33, "progress", ISS[33][2], "Already had Import and High", "Dec 12, 3:10 PM", "none"),
   (41, "none", "Emptied from the trash", "Added Import · Priority set to High", "Dec 10, 9:05 AM", "emptied"),
  ],
 ),
]

def AutomationDid(mode="Light"):
    """One automation opened: what it did lately, each with its issue and its time, and Undo where possible."""
    p = Page()
    summary = (
        f'<section style="display: flex; align-items: center; gap: 16px; padding: 13px 16px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well); margin-bottom: 20px">'
        f'<span style="flex: none; display: flex; color: var(--acc)">{p.ic("triage", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
        f'<p style="margin: 0; font-size: 15px">'
        f'When an issue enters {STRONG("Triage")} with “import”, add label {STRONG("Import")} and priority {STRONG("High")}.</p>'
        f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">Ran 9 times this month · 2 times today · Last ran 12 minutes ago</p></div>'
        f'<button style="{SEC}; flex: none">{p.ic("undo", 15)}Take back today’s 2</button></section>'
    )

    def did_row(n, st, title_, did, when, state, first=False):
        mark = p.ic("trash", 16, MUT) if st == "none" else p.st(st, 17)
        if state == "undo":
            right = f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">{p.ic("undo", 14)}Undo</button>'
        elif state == "taken":
            right = f'<span style="{SMALL}; {MUT}">Taken back</span>'
        elif state == "none":
            right = f'<span style="{SMALL}; {MUT}">Nothing changed</span>'
        else:
            right = f'<span style="{SMALL}; {MUT}">Can’t undo</span>'
        id_html = f'<span style="flex: none; width: 58px; {SMALL}; font-weight: 600; {MUT}">NON-{n}</span>'
        t_style = MUT if state == "emptied" else B
        return (
            f'<li style="display: flex; align-items: center; gap: 12px; min-height: 54px; padding: 8px 14px 9px 16px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="flex: none; display: flex">{mark}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<div style="display: flex; align-items: baseline; gap: 8px">'
            f'{id_html}<span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; {t_style}">{title_}</span></div>'
            f'<span style="display: block; padding-left: 66px; {SMALL}; {MUT}">{did}</span></div>'
            f'<span style="flex: none; width: 118px; text-align: right; {SMALL}; {MUT}; white-space: nowrap">{when}</span>'
            f'<span style="flex: none; width: 118px; display: flex; justify-content: flex-end">{right}</span></li>'
        )

    groups_html = ""
    for g_name, rows in DID_GROUPS:
        items = [did_row(*r, first=(i == 0)) for i, r in enumerate(rows)]
        groups_html += (
            f'<section style="margin-bottom: 18px">'
            f'<h3 style="margin: 0 0 7px; font-size: 14px; font-weight: 700; {MUT}">{g_name}</h3>'
            f'{card(items, f"What Import work did: {g_name}")}</section>'
        )

    foot = (
        f'<p style="margin: 0 2px; max-width: 72ch; {SMALL}; line-height: 1.5; {MUT}; text-wrap: pretty">'
        f'Each undo puts the issue back as it was before this line ran. Notices that went out and issues emptied from the trash can’t be undone.</p>'
    )
    top_ctrl = f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Edit…</button>{flip(True, "Import work")}'
    head = crumb_bar(p, "Import work", top_ctrl)
    col = column(head + summary + groups_html + foot, wide=860, pad=18)
    return page("One automation opened: what it did lately", p, autoframe(p, col), mode=mode)

# ------------------------------------------------ 6. AutomationsEmpty
SUGGESTIONS = [
 (
  "cloud",
  f"When an issue comes in from {STRONG('GitHub')}, give it to {STRONG('Triage')}.",
  "From GitHub · Keeps new outside issues out of To do until you look.",
  "Try on past 30 days",
 ),
 (
  "flag",
  f"When a check is {STRONG('sent back twice')}, tell me.",
  "Yours · Brings an issue that keeps bouncing back to your Inbox.",
  "Try on past 30 days",
 ),
 (
  "undo",
  f"Every {STRONG('Monday at 8:00 AM')}, make an issue to {STRONG('bring libraries up to date')}.",
  "Comes back · Never makes a second one while the last is still open.",
  "See next 3 Mondays",
 ),
]

def AutomationsEmpty():
    """Nothing there yet, with three suggestions, none switched on."""
    p = Page()
    empty_head = (
        f'<div style="margin: 6px 0 22px">'
        f'<span style="display: inline-flex; width: 42px; height: 42px; border-radius: 11px; '
        f'background: var(--well); --ko: var(--well); align-items: center; justify-content: center; '
        f'color: var(--acc); margin-bottom: 10px">{p.ic("filter", 22)}</span>'
        f'<h2 style="margin: 0; font-size: 20px; line-height: 1.25; font-weight: 700">Nothing happens by itself yet</h2>'
        f'<p style="margin: 6px 0 0; max-width: 64ch; font-size: 15px; line-height: 1.5; {MUT}; text-wrap: pretty">'
        f'Automations sort Triage, make recurring issues, and tell you when something fits a saved view. '
        f'Nothing runs until you switch it on.</p></div>'
    )

    def sug_row(i, ic, sentence, sub, try_label):
        return (
            f'<li style="display: flex; align-items: center; gap: 13px; padding: 14px 12px 14px 16px'
            f'{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
            f'<span style="flex: none; display: flex; {MUT}">{p.ic(ic, 18)}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
            f'<span style="display: block; font-size: 15px">{sentence}</span>'
            f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">{sub}</span></div>'
            f'<button style="{QUIET}; height: 28px; padding: 0 9px; {SMALL}">{try_label}</button>'
            f'<span style="flex: none; margin-right: -4px">{flip(False, f"Suggestion {i + 1}")}</span></li>'
        )

    sec = (
        f'<section style="margin-bottom: 20px">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 8px">'
        f'<h3 style="margin: 0; font-size: 15px; font-weight: 700">Three to start with</h3>'
        f'<span style="{SMALL}; {MUT}">None switched on</span></div>'
        f'{card([sug_row(i, *s) for i, s in enumerate(SUGGESTIONS)], "Suggested automations")}</section>'
    )
    own_bar = (
        f'<div style="display: flex; align-items: center; gap: 14px">'
        f'<a href="AutomationNew.dc.html" style="{PRIM}">{p.ic("plus", 16)}Write your own automation</a>'
        f'<span style="{SMALL}; {MUT}">You can also turn on saved-view notices from the bell on any view.</span></div>'
    )
    foot = (
        f'<p style="margin: 22px 2px 0; max-width: 68ch; {SMALL}; line-height: 1.5; {MUT}; text-wrap: pretty">'
        f'Before a rule switches on, Nonlinear shows what it would have done in the last 30 days. '
        f'Nothing here asks an AI or empties the trash.</p>'
    )
    col = column(_toolbar(p, show_new=False, kind_filter=False) + empty_head + sec + own_bar + foot, wide=820, pad=18)
    return page("Automations: nothing there yet", p, autoframe(p, col))

# ------------------------------------------------ 7. AutomationRefused (+ Dark)
def AutomationRefused(mode="Light"):
    """A line that couldn't do its work (its label is in the trash), said right at the line, with the way to mend it."""
    p = Page()
    return page("Automations: a line that couldn’t run", p, autoframe(p, _automations_body(p, refused=True)), mode=mode)

# ------------------------------------------------ 8. AutomationPhone (390 x 844)
PHONE_ITEMS = [
 ("When an issue comes in from GitHub, give it to Triage.", "Last ran yesterday, 4:18 PM", True),
 ("When an issue enters Triage with “import”, add Import and High.", "Last ran 12 minutes ago", True),
 ("Every Monday at 8:00 AM, make Bring the libraries up to date.", "Next on December 21", True),
 ("In Needs me today, tell me when one begins to fit.", "Last told you today, 1:42 PM", True),
 ("In Needs me today, tell me when one is finished.", "Switched off", False),
 ("When a check is sent back twice, tell me and add I want to see it.", "Last ran December 12", True),
]

def AutomationPhone():
    """The same list on the phone (390 x 844): read, and switched off or on."""
    p = Page()
    def seg_btn(label, on):
        look = (
            "background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); font-weight: 600"
            if on else f"background: none; {MUT}; font-weight: 500"
        )
        return (
            f'<button role="radio" aria-checked="{"true" if on else "false"}" '
            f'style="flex: 1; height: 32px; border: 0; border-radius: 8px; font-size: 14px; {look}">{label}</button>'
        )
    scope = (
        f'<div role="radiogroup" aria-label="Scope" style="display: flex; gap: 3px; padding: 3px; '
        f'border-radius: 10px; background: var(--well); --ko: var(--well); margin-bottom: 12px">'
        f'{seg_btn("For: this team", True)}{seg_btn("For: all teams", False)}</div>'
    )
    def phone_row(i, sentence, meta, on):
        look = "background: var(--acc)" if on else "background: var(--mut)"
        knob = f'<span style="width: 26px; height: 26px; border-radius: 13px; background: var(--panel); margin-left: {23 if on else 2}px"></span>'
        tone = "" if on else f"; {MUT}"
        return (
            f'<button role="switch" aria-checked="{"true" if on else "false"}" '
            f'style="display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px 0; border: 0; '
            f'{"" if i == 0 else "border-top: 1px solid var(--line); "}background: none; text-align: left">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.32">'
            f'<span style="display: block; font-size: 15px; font-weight: 500{tone}">{sentence}</span>'
            f'<span style="display: block; margin-top: 2px; font-size: 13px; {MUT}">{meta}</span></span>'
            f'<span style="flex: none; width: 51px; height: 30px; border-radius: 15px; display: flex; align-items: center; {look}">{knob}</span>'
            f'</button>'
        )
    box_ = (
        f'<div style="padding: 2px 14px; border: 1px solid var(--line); border-radius: 16px; '
        f'background: var(--card); --ko: var(--card)">'
        f'{"".join(phone_row(i, *r) for i, r in enumerate(PHONE_ITEMS))}</div>'
    )
    note = phone.small(
        "Read and switch automations on or off here. To add or change one, open Automations on your Mac.",
        "padding: 10px 6px 0; font-size: 14px",
    )
    body = (
        phone.back(p, "Nonlinear", "", "PhoneSettings")
        + f'<h1 style="flex: none; margin: 0; padding: 2px {phone.PAD}px 10px; font-size: 29px; line-height: 1.15; font-weight: 700">Automations</h1>'
        + phone.goes_on(scope + box_ + note, "0 16px")
    )
    return phone.screen("automations", p, body)

# ------------------------------------------------ Export rows for build.py (set one1)
AU = [
 [
  ("Automations", "Automations: one list for all that happens by itself", Automations, False),
  ("AutomationNew", "Automations: adding a new line", AutomationNew, False),
  ("AutomationBack", "Automations: an issue that comes back", AutomationBack, False),
  ("AutomationBell", "Saved view: the bell menu leading to Automations", AutomationBell, False),
  ("AutomationDid", "Automations: one line opened, what it did lately", AutomationDid, False),
  ("AutomationsEmpty", "Automations: nothing there yet, with three suggestions", AutomationsEmpty, False),
  ("AutomationRefused", "Automations: a line that couldn’t run", AutomationRefused, False),
 ],
 [
  ("AutomationsSmall", "Automations, smallest window", lambda: Automations(True), True),
  ("AutomationNewSmall", "Automations: adding a new line, smallest window", lambda: AutomationNew(True), True),
  ("AutomationBackSmall", "Automations: an issue that comes back, smallest window", lambda: AutomationBack(True), True),
 ],
 [
  ("AutomationsDark", "Automations, dark", lambda: Automations(mode="Dark"), False),
  ("AutomationNewDark", "Automations: adding a new line, dark", lambda: AutomationNew(mode="Dark"), False),
  ("AutomationRefusedDark", "Automations: a line that couldn’t run, dark", lambda: AutomationRefused(mode="Dark"), False),
  ("AutomationDidDark", "Automations: what it did lately, dark", lambda: AutomationDid(mode="Dark"), False),
 ],
 [
  ("AutomationPhone", "Phone: automations", AutomationPhone, phone.SIZE),
 ],
]
AU = [[(name, title_, _told(newest(draw)), small) for name, title_, draw, small in r] for r in AU]
