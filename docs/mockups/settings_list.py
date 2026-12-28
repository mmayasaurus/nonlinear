"""Preferences and Crew and accounts with a grouped left list (set settings):
SettingsGeneral (+ Dark, + Small), SettingsNotices, SettingsAppearance,
SettingsSeeWhat (+ Small), CrewList (+ Small), CrewAccounts (+ Dark),
CrewRules, SettingsFind, SettingsBeside, and SettingsToday."""
from kit import *
import tools  # its texts for the little i are numbered before the ones of this file
import profiles  # and so are those of the profiles
import openrouter  # and of OpenRouter
import places  # and of Places
import finding  # and of Finding
import practice  # and of Practice
import keys  # and of API keys
import companies  # and of more AI companies
import gets_there  # and of Where it runs
import careful  # and of Careful first choices
import own_models  # and of Your own models
import bring_in  # and of Bringing in old conversations
import walks  # and of Guided ways
import release  # and of Release
import github_fixes  # and of Stage 3 fixes
import tools_more  # and of Tools and skills second set
import yours  # registers the star icon in kit.I
from accounts import QUIET
from accounts_more import CODEX, GEMINI, GLM, LINK, ONE, TWO, gauge, on, thumb
from chats import SMALL, UL
from daily import CARET, page, switch
from easy import FOLDED as EASY_FOLDED, TELL as EASY_TELL, notice as easy_notice, two as easy_two
from keys import NUM, rad
from more import half
from profiles import SHARED, pic
from rest import saved
from rooms import LEAD, stopmark
from routing import B, INFO, RULES, card, column, far, flip, fold, info, intro, sure, told, wishbox
from screens import MUT
from teams import adding, form, write
from together import find

# Today is in the middle of December (December 18, 2026). All dates match that calendar.
SETTINGS_INFO = {
 "An agent asks a question": "An agent can’t go on without your answer.",
 "An issue needs your check": "Work is ready, and you wanted to look at it yourself.",
}
assert all(len(t) <= 240 for t in SETTINGS_INFO.values()), [k for k, t in SETTINGS_INFO.items() if len(t) > 240]

def _settings_told(draw_fn):
    def run():
        INFO.update(SETTINGS_INFO)
        return draw_fn()
    return told(run)

# ------------------------------------------------ Left lists for Preferences and Crew and accounts
PREF_GROUPS = [
 ("You", [
  ("profile", "Your profile", "ProfileMine.dc.html"),
  ("appearance", "Appearance", "SettingsAppearance.dc.html"),
  ("notices", "Notices", "SettingsNotices.dc.html"),
 ]),
 ("This Mac", [
  ("general", "General", "SettingsGeneral.dc.html"),
  ("backups", "Backups", "Backups.dc.html"),
  ("saved", "Where work is saved", "Places.dc.html"),
  ("finding", "Finding", "FindingReady.dc.html"),
  ("versions", "New versions", "VersionNew.dc.html"),
 ]),
 ("Phones and people", [
  ("phones", "Phones", "Phones.dc.html"),
  ("getsthere", "How it gets there", "HowItGets.dc.html"),
  ("people", "People", "PeopleList.dc.html"),
  ("seewhat", "Who can see what", "SettingsSeeWhat.dc.html"),
 ]),
]

CREW_GROUPS = [
 ("Crew", [
  ("who", "Who is there", "CrewList.dc.html"),
  ("does", "Who does what", "Jobs.dc.html"),
  ("ways", "Ways of working", "Ways.dc.html"),
  ("rules", "Rules", "CrewRules.dc.html"),
 ]),
 ("Accounts", [
  ("accounts", "AI accounts", "CrewAccounts.dc.html"),
  ("keys", "API keys", "Keys.dc.html"),
  ("own", "Your own models", "OwnModels.dc.html"),
 ]),
 ("Tools", [
  ("tools", "Tools and skills", "ToolsUpdated.dc.html"),
  ("worktrees", "Worktrees", "WorktreesAuto.dc.html"),
 ]),
]

TODAY_GROUPS = [
 ("Preferences", [
  ("general", "General", "SettingsToday.dc.html"),
  ("appearance", "Appearance", "PreferencesLook.dc.html"),
  ("backups", "Backups", "Backups.dc.html"),
 ]),
 ("Crew and accounts", [
  ("crew", "Crew", "CrewWork.dc.html"),
  ("accounts", "AI accounts", "Accounts.dc.html"),
  ("hooks", "Hooks", "Hooks.dc.html"),
 ]),
]

assert sum(len(xs) for _, xs in PREF_GROUPS) == 12
assert sum(len(xs) for _, xs in CREW_GROUPS) == 9
assert sum(len(xs) for _, xs in TODAY_GROUPS) == 6

LIVE_AGENTS = [
 ("Merino", "Working", "--mut", False),
 ("Shetland", "Working", "--mut", False),
 ("Jacob", "Waiting on you", "--ask", True),
 ("Weld", "Stuck", "--stuck", True),
]

def _back_chevron(p, size=14):
    return f'<span style="display: flex; transform: rotate(180deg); {MUT}">{p.ic("chevron", size)}</span>'

def _find_box(p, query="", small=False):
    h = 30 if small else 32
    if query:
        border = "border: 1.5px solid var(--acc)"
        inside = f'<span style="flex: 1; min-width: 0; font-size: 14px; color: var(--ink)">{query}{CARET}</span>'
        clear = f'<button aria-label="Clear search" style="flex: none; width: 22px; height: 22px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 5px; background: none; {MUT}">{p.ic("close", 13)}</button>'
    else:
        border = "border: 1px solid var(--line)"
        inside = f'<span style="flex: 1; min-width: 0; font-size: 13px; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">Find a setting</span>'
        clear = ""
    return (
        f'<div role="searchbox" aria-label="Find a setting" style="flex: none; display: flex; align-items: center; gap: 7px; '
        f'height: {h}px; box-sizing: border-box; padding: 0 7px 0 9px; {border}; border-radius: 7px; '
        f'background: var(--card); --ko: var(--card)">'
        f'{p.ic("search", 15, MUT)}{inside}{clear}</div>'
    )

def _quiet_strip(p, small=False):
    """Quiet awareness strip at the bottom of the settings sidebar: Waiting on you count and the four live agents."""
    wait_h = 26 if small else 28
    ag_h = 22 if small else 24
    av_sz = 17 if small else 18
    badge = (
        '<span style="min-width: 20px; box-sizing: border-box; padding: 1px 6px; border-radius: 10px; '
        'background: var(--acc); color: var(--onacc); font-size: 13px; font-weight: 700; text-align: center">4</span>'
    )
    waiting = (
        f'<a href="WaitingAsk.dc.html" style="display: flex; align-items: center; gap: 8px; height: {wait_h}px; '
        f'padding: 0 8px; border-radius: 7px; font-size: 13px; font-weight: 600">'
        f'{p.ic("waiting", 16)}<span style="flex: 1; min-width: 0; white-space: nowrap">Waiting on you</span>{badge}</a>'
    )
    agents = "".join(
        f'<a href="CrewWork.dc.html" style="display: flex; align-items: center; gap: 8px; height: {ag_h}px; '
        f'padding: 0 8px; border-radius: 6px; font-size: 13px">'
        f'{p.av(name, av_sz)}<span style="flex: 1; min-width: 0; font-weight: 500; white-space: nowrap">{name}</span>'
        f'<span style="flex: none; font-size: 13px; color: var({col}); {"font-weight: 600" if loud else ""}; white-space: nowrap">{state}</span></a>'
        for name, state, col, loud in LIVE_AGENTS
    )
    return (
        f'<div aria-label="Waiting on you and agents on shift" style="flex: none; margin-top: auto; '
        f'padding-top: {6 if small else 8}px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: {2 if small else 3}px">'
        f'{waiting}<div style="display: flex; flex-direction: column; gap: 1px">{agents}</div></div>'
    )

def _group_list_html(p, groups, active, cross=None, small=False, dimmed=False):
    """Text-only rows (no icons that say nothing), grouped under small gray headings, with optional cross-link below a thin line."""
    row_h = 27 if small else 30
    grp_gap = 10 if small else 12
    lab_style = f"margin: 0; padding: 0 10px {3 if small else 4}px; font-size: 13px; font-weight: 500; line-height: 18px; {MUT}"
    parts = []
    for title_, items in groups:
        rows_h = "".join(
            f'<a href="{href}" {"aria-current=\"page\"" if key == active else ""} '
            f'style="display: flex; align-items: center; height: {row_h}px; padding: 0 10px; border-radius: 7px; '
            f'font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; '
            f'{"background: var(--sel); --ko: var(--sel); font-weight: 600" if key == active else "font-weight: 500"}">{label}</a>'
            for key, label, href in items
        )
        parts.append(f'<div style="display: flex; flex-direction: column; gap: 1px"><p style="{lab_style}">{title_}</p>{rows_h}</div>')
    cross_h = ""
    if cross:
        c_ic, c_label, c_href = cross
        cross_h = (
            f'<div style="margin-top: {2 if small else 4}px; padding-top: {8 if small else 10}px; border-top: 1px solid var(--line)">'
            f'<a href="{c_href}" style="display: flex; align-items: center; gap: 8px; height: {row_h + 2}px; padding: 0 10px; '
            f'border-radius: 7px; font-size: 14px; font-weight: 500; white-space: nowrap">'
            f'{p.ic(c_ic, 16, MUT)}<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis">{c_label}</span>'
            f'{far(p)}</a></div>'
        )
    dim = "opacity: .42; " if dimmed else ""
    return f'<div style="{dim}display: flex; flex-direction: column; gap: {grp_gap}px">{"".join(parts)}{cross_h}</div>'

def settings_side(p, area, active, small=False, query="", hits_html="", scroll_up=0, show_thumb=None):
    """Settings left list taking the place of the main sidebar.
    `area`: 'prefs', 'crew', or 'today'. `show_thumb`: optional (top_px, height_px) scrollbar inside the list area."""
    w = 224 if small else 236
    pad = "10px 9px 8px" if small else "12px 10px 10px"
    if area == "prefs":
        area_title = "Preferences"
        groups = PREF_GROUPS
        cross = ("crew", "Crew and accounts", "CrewList.dc.html")
    elif area == "crew":
        area_title = "Crew and accounts"
        groups = CREW_GROUPS
        cross = ("display", "Preferences", "SettingsGeneral.dc.html")
    else:
        area_title = ""
        groups = TODAY_GROUPS
        cross = None

    back = (
        f'<a href="FlagsBoard.dc.html" style="display: inline-flex; align-items: center; gap: 6px; height: {24 if small else 26}px; '
        f'padding: 0 8px 0 4px; border-radius: 6px; font-size: 13px; font-weight: 500; {MUT}; align-self: flex-start">'
        f'{_back_chevron(p, 13)}<span>Back to app</span></a>'
    )
    heading = (
        f'<div style="padding: {1 if small else 2}px 10px 0; font-size: {15 if small else 16}px; font-weight: 700; line-height: 1.25">{area_title}</div>'
        if area_title else ""
    )
    top_fixed = (
        f'<div style="flex: none; display: flex; flex-direction: column; gap: {6 if small else 8}px; margin-bottom: {10 if small else 14}px">'
        f'{back}{heading}{_find_box(p, query, small)}</div>'
    )

    list_inner = _group_list_html(p, groups, active if not hits_html else "", cross, small, dimmed=bool(hits_html))
    if hits_html:
        mid_content = (
            f'{hits_html}'
            f'<div style="margin: 10px 10px 10px; border-top: 1px solid var(--line)"></div>'
            f'{list_inner}'
        )
    else:
        mid_content = list_inner

    shift = f"margin-top: -{scroll_up}px; " if scroll_up else ""
    sb = (
        f'<span aria-hidden="true" style="position: absolute; right: 1px; top: {show_thumb[0]}px; width: 4px; height: {show_thumb[1]}px; '
        f'border-radius: 2px; background: color-mix(in srgb, var(--mut) 42%, transparent)"></span>'
        if show_thumb else ""
    )
    bot_fade = (
        '<span aria-hidden="true" style="position: absolute; left: 0; right: 8px; bottom: 0; height: 18px; pointer-events: none; '
        'background: linear-gradient(to top, var(--side) 55%, transparent)"></span>'
        if show_thumb and not scroll_up else ""
    )
    mid_scroll = (
        f'<div style="position: relative; flex: 1 1 0; min-height: 0; overflow: hidden; padding-bottom: 6px">'
        f'<div style="{shift}padding-right: {7 if show_thumb else 0}px">{mid_content}</div>{bot_fade}{sb}</div>'
    )
    return (
        f'<nav aria-label="{area_title or "Settings"}" style="--ko: var(--side); flex: 0 0 {w}px; width: {w}px; '
        f'box-sizing: border-box; padding: {pad}; display: flex; flex-direction: column; min-height: 0; overflow: hidden">'
        f'{top_fixed}{mid_scroll}{_quiet_strip(p, small)}</nav>'
    )

def page_bar(title_t, right="", small=False):
    """Calm header at the top of the settings page inside <main>."""
    h = 46 if small else 54
    pad = "8px 18px" if small else "10px 24px"
    return (
        f'<header style="flex: none; display: flex; align-items: center; gap: 12px; min-height: {h}px; '
        f'box-sizing: border-box; padding: {pad}; border-bottom: 1px solid var(--line)">'
        f'<h1 style="margin: 0; font-size: {16 if small else 17}px; font-weight: 700; white-space: nowrap">{title_t}</h1>'
        f'<div style="margin-left: auto; display: flex; align-items: center; gap: 8px">{right}</div></header>'
    )

def settings_frame(p, area, active, title_t, body, right="", small=False, query="", hits_html="", scroll_up=0, show_thumb=None, main_thumb=None):
    side = settings_side(p, area, active, small, query, hits_html, scroll_up, show_thumb)
    bar = page_bar(title_t, right, small)
    t_h = thumb(*main_thumb) if main_thumb else ""
    return side + main(bar + body) + t_h

# ------------------------------------------------ 1. SettingsGeneral (+ Dark, + Small)
def _fold_row(p, name, n, says_, pad=16, small=False):
    """Wraps routing.fold with vertical padding so two-line descriptions stay airy."""
    h = fold(p, name, n, says_, pad=pad)
    vpad = 7 if small else 9
    h = h.replace(f"padding: 0 {pad}px", f"padding: {vpad}px {pad}px")
    if small:
        h = h.replace("min-height: 43px", "min-height: 36px")
    return h

def general_body(p, small=False, wide=None):
    """Section 1.4: exact in-sight items + one folded line More options."""
    pad_r = "9px 14px 10px" if small else "12px 16px 13px"
    gap_r = "10px" if small else "14px"
    def row(label, sub, right, first=False, lead="", bottom=""):
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        sub_h = f'<span style="display: block; margin-top: 1px; {SMALL}; line-height: 1.42; {MUT}; max-width: 64ch; text-wrap: pretty">{sub}</span>' if sub else ""
        return (
            f'<li style="padding: {pad_r}{top_b}">'
            f'<div style="display: flex; align-items: center; gap: {gap_r}">'
            f'{lead}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<span style="display: block; font-size: {14 if small else 15}px; font-weight: 700">{label}</span>{sub_h}</span>'
            f'{f"<span style=\"flex: none; display: flex; align-items: center; gap: 8px\">{right}</span>" if right else ""}'
            f'</div>{bottom}</li>'
        )

    r_login = row(
        "Start Nonlinear when this Mac starts",
        "Then your agents can use it before you open it.",
        f'<span style="margin-right: -6px">{flip(False, "Start Nonlinear when this Mac starts")}</span>',
        first=True,
    )
    shortcut_ctrl = (
        f'{kbd("⇧", "⌥", "⌘", "N")}'
        f'<button style="{SEC}; height: {28 if small else 30}px; padding: 0 10px; {SMALL}">Change…</button>'
        f'<button style="{QUIET}; height: {28 if small else 30}px; padding: 0 7px; {SMALL}">None</button>'
    )
    r_quick = row(
        "Quick-Add shortcut",
        "Opens a new issue from any app on this Mac.",
        shortcut_ctrl,
    )
    r_practice = row(
        "Bring a practice copy from Linear",
        "Copy chosen Linear teams into a separate practice board. Nothing in Linear changes.",
        f'<a href="PracticeKey.dc.html" style="{SEC}; height: {28 if small else 30}px; padding: 0 11px; {SMALL}">Start a practice copy…</a>',
    )
    r_style = row(
        "Settings pages",
        "Short pages fold options you rarely need under More options.",
        rad(p, "Settings pages", "Keep them short", "Keep them short", "Show everything in sight", pad=8 if small else 10),
    )
    setup_btns = (
        f'<div style="display: flex; flex-wrap: wrap; gap: {6 if small else 8}px; margin-top: {7 if small else 9}px">'
        f'<button style="{SEC}; height: {28 if small else 30}px; padding: 0 10px; {SMALL}">How am I set up?</button>'
        f'<button style="{SEC}; height: {28 if small else 30}px; padding: 0 10px; {SMALL}">Go through the setup again</button>'
        f'<button style="{SEC}; height: {28 if small else 30}px; padding: 0 10px; {SMALL}">Save my setup as an example</button>'
        f'</div>'
    )
    r_setup = row(
        "Setup",
        "Check what works on this Mac, run the setup again, or save a clean example.",
        "",
        bottom=setup_btns,
    )
    r_private = row(
        "Never send these",
        "Words kept off GitHub and outside services. 12 words in your list.",
        f'<button style="{SEC}; height: {28 if small else 30}px; padding: 0 11px; {SMALL}">Edit list…</button>',
    )

    more_says = (
        "Time zone, the command non, pictures and videos, recordings and mail, trouble and uninstall."
    )
    more_card = (
        f'<div style="margin-top: {9 if small else 12}px; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card)">'
        f'{_fold_row(p, "More options", 5, more_says, pad=14 if small else 16, small=small)}</div>'
    )
    col_w = wide or (684 if small else 820)
    col_pad = 10 if small else 22
    out = column(card([r_login, r_quick, r_practice, r_style, r_setup, r_private], "General settings") + more_card, small, wide=col_w, pad=col_pad)
    if small:
        out = out.replace("padding: 16px 24px 0", "padding: 10px 18px 0")
    return out

def SettingsGeneral(small=False, mode="Light"):
    p = Page()
    body = settings_frame(
        p, "prefs", "general", "General",
        general_body(p, small),
        right=saved(p),
        small=small,
        show_thumb=(4, 240) if small else None,
    )
    return page("Preferences: General", p, body, small, mode=mode)

# ------------------------------------------------ 2. SettingsNotices
def SettingsNotices():
    """Section 1.3: Notices on this Mac, with the off bar in sight, 3 main switches, 6 quieter folded, and link to Phones."""
    p = Page()
    off_bar = (
        f'<section role="status" style="display: flex; align-items: center; gap: 14px; margin-bottom: 18px; '
        f'padding: 13px 16px 14px; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; align-self: flex-start; padding-top: 2px; {MUT}">{p.ic("mac", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">Notices on this Mac are turned off</h2>'
        f'<p style="margin: 2px 0 0; {SMALL}; {MUT}; max-width: 62ch; text-wrap: pretty">'
        f'Your Mac won’t show any of these until you turn on Allow notifications in System Settings.</p>'
        f'</div>'
        f'<button style="{SEC}; flex: none">Open System Settings…</button>'
        f'</section>'
    )
    lead = intro("Choose what this Mac tells you when Nonlinear isn’t in front. Inbox and Waiting on you show all of it in any case.").replace("margin: 0 0 18px", "margin: 0 0 14px")

    main_notices = [
        ("An agent asks a question", True),
        ("An issue needs your check", True),
        ("An agent is stuck", True),
    ]
    rows = [
        f'<li style="display: flex; align-items: center; gap: 12px; min-height: 50px; padding: 0 14px 0 16px'
        f'{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
        f'<span style="flex: 1; min-width: 0; display: inline-flex; align-items: center; gap: 2px; font-size: 15px; {B}">'
        f'{name}{info(name)}</span>'
        f'<span style="flex: none; margin-right: -6px">{flip(on_, name)}</span></li>'
        for i, (name, on_) in enumerate(main_notices)
    ]
    quieter_says = "A check failed, a run was cut off, a plan is nearly full, a pull request was merged, a goal finished, target near or missed."
    rows.append(
        f'<li style="border-top: 1px solid var(--line)">'
        f'{_fold_row(p, "More options", 6, quieter_says, pad=16)}</li>'
    )
    mac_card = card(rows, "Mac notices")

    phones_link = (
        f'<div style="margin-top: 16px; display: flex; align-items: center; gap: 12px; padding: 12px 14px 12px 16px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'<span style="flex: 1; min-width: 0; line-height: 1.45">'
        f'Phone notices and “Notices at night” live under <strong>Phones</strong>.</span>'
        f'<a href="Phones.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Open Phones</a></div>'
    )

    body = settings_frame(
        p, "prefs", "notices", "Notices",
        column(off_bar + lead + mac_card + phones_link, wide=800, pad=24),
        right=saved(p),
    )
    return page("Preferences: Notices", p, body)

# ------------------------------------------------ 3. SettingsAppearance
def SettingsAppearance():
    """Section 1.2: the approved PreferencesLook from rest.py and easy.py's fold, moved into the new frame."""
    p = Page()
    names = [
        ("Fleece", "fleece"),
        ("Black Sheep", "sheep"),
        ("Indigo", "indigo"),
        ("Madder", "madder"),
        ("Marigold", "gold"),
        ("Sea Glass", "sea"),
    ]
    tiles = "".join(
        f'<button aria-pressed="{"true" if k == "fleece" else "false"}" '
        f'style="padding: 0; border: 2px solid var(--{"acc" if k == "fleece" else "line"}); border-radius: 11px; '
        f'overflow: hidden; background: var(--card); text-align: left">'
        f'<span style="display: flex; height: 60px">{half(k + "-l")}{half(k + "-d")}</span>'
        f'<span style="display: flex; align-items: center; justify-content: space-between; height: 32px; padding: 0 11px; font-weight: 600; white-space: nowrap">'
        f'{n}{p.ic("check", 16, "color: var(--acc)") if k == "fleece" else ""}</span></button>'
        for n, k in names
    )
    def pick_card(ic, label, val, href):
        return (
            f'<a href="{href}" style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; '
            f'padding: 9px 12px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">'
            f'{p.ic(ic, 17, MUT)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.3">'
            f'<span style="display: block; font-size: 14px; font-weight: 600">{label}</span>'
            f'<span style="display: block; {SMALL}; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{val}</span>'
            f'</span>{far(p)}</a>'
        )
    customize = (
        f'<div style="display: flex; gap: 10px">'
        f'{pick_card("brush", "Colors", "Fleece", "LookColors.dc.html")}'
        f'{pick_card("text", "Fonts", "Atkinson", "LookFonts.dc.html")}'
        f'{pick_card("star", "Icons", "Pencil", "LookIcons.dc.html")}'
        f'</div>'
        f'<div style="margin-top: 10px; display: flex; align-items: center; gap: 10px">'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">{p.ic("plus", 15)}Save this look…</button>'
        f'<span style="{SMALL}; {MUT}">Keep these colors, fonts and icons as a look of your own.</span></div>'
    )
    lines = [
        form("Light or dark", rad(p, "Light or dark", "Match this Mac", "Light", "Dark", "Match this Mac"), False, first=True),
        form("Theme", f'<div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px">{tiles}</div>', False, "Every theme has a light and a dark side."),
        form("Make it yours", customize, False, top_=True),
        form("Text size", rad(p, "Text size", "Usual", "Smaller", "Usual", "Larger"), False),
        form("Row height", rad(p, "Row height", "Roomy", "Roomy", "Tight"), False, "Tight shows about a third more issues."),
    ]
    more = (
        f'<div style="margin-top: 6px; border-top: 1px solid var(--line)">'
        f'{fold(p, "More options", 1, "Show in the menu bar (count only).", pad=0)}</div>'
    )
    body = settings_frame(
        p, "prefs", "appearance", "Appearance",
        column("".join(lines) + more, wide=800, pad=22),
        right=saved(p),
    )
    theme_css = "\n".join(yours.css_(k, yours.MORE[k]) for k in ("gold-l", "gold-d", "sea-l", "sea-d"))
    return page("Preferences: Appearance", p, body, extra_css=theme_css)

# ------------------------------------------------ 4. SettingsSeeWhat (+ Small)
def seewhat_body(p, small=False):
    """Section 1.12: one honest list of everything that leaves this Mac or lets somebody in, from four parts."""
    few = lambda names: f'<span style="display: inline-flex; align-items: center; gap: 3px; flex: none">{"".join(pic(p, n, 20) for n in names)}</span>'
    pad_y = 5 if small else 5
    min_h = 38 if small else 40

    def row(i, lead, title_t, sub, right_meta, action_label, href="", extra_tag=""):
        tag_h = f' <span style="{MUT}; font-weight: 400">{extra_tag}</span>' if extra_tag else ""
        sub_h = f'<span style="display: block; {SMALL}; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{sub}</span>' if sub else ""
        act = (
            f'<a href="{href}" style="flex: none; {SMALL}; font-weight: 600; color: var(--acc); white-space: nowrap">{action_label}</a>'
            if href else
            f'<button aria-label="{action_label}: {title_t}" style="flex: none; border: 0; padding: 0; background: none; {SMALL}; font-weight: 600; color: var(--acc); white-space: nowrap">{action_label}</button>'
        )
        return (
            f'<li style="display: flex; align-items: center; gap: {10 if small else 11}px; min-height: {min_h}px; '
            f'padding: {pad_y}px {12 if small else 14}px {pad_y}px {12 if small else 15}px'
            f'{"; border-top: 1px solid var(--line)" if i else ""}">'
            f'{lead}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.28">'
            f'<span style="display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis"><span style="{B}">{title_t}</span>{tag_h}</span>'
            f'{sub_h}</span>'
            f'{right_meta}{act}</li>'
        )

    said = lambda t: f'<span style="flex: none; {SMALL}; white-space: nowrap">{t}</span>'
    muted_s = lambda t: f'<span style="flex: none; {SMALL}; {MUT}; white-space: nowrap">{t}</span>'

    # Top intro + filter + "See yourself as somebody else…"
    top_intro = (
        f'<p style="margin: 0 0 {7 if small else 9}px; font-size: 14px; line-height: 1.4; max-width: 72ch">'
        f'Everything that leaves this Mac or lets somebody in, in one honest list.</p>'
    )
    find_w = 178 if small else 256
    toolbar = (
        f'<div style="display: flex; align-items: center; gap: {8 if small else 10}px; margin-bottom: {9 if small else 11}px">'
        f'{rad(p, "In which order", "By thing", "By thing", "By person", pad=8 if small else 10)}'
        f'{find("Find a thing or person", find_w)}'
        f'<span style="flex: 1"></span>'
        f'<a href="SeeAsThey.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">See yourself as somebody else…</a>'
        f'</div>'
    )

    sec_h = lambda t, first=False: f'<h2 style="margin: {0 if first else (9 if small else 11)}px 0 {4 if small else 5}px; font-size: 14px; font-weight: 700">{t}</h2>'

    # Part 1: Shared with people (4 calm rows)
    p1 = sec_h("Shared with people", True) + card([
        row(0, p.av("Fred", 20), "Your profile", "Picture, name, username, about and 3 more parts", said(f"{SHARED} people"), "Change", "ProfileMine.dc.html"),
        row(1, wave("--prog", 19), "Claims and status, Phone app", "2 projects and their rooms", ("" if small else few(["Nora", "Tomas", "Emeka"])) + said("3 people"), "Change"),
        row(2, p.ic("docs", 18, MUT), "3 pages, 1 canvas, 4 files", "Shared one by one", ("" if small else few(["Ines", "Ravi", "Luca"])) + said("3 people"), "Change"),
        row(3, p.av("Merino", 20), "Merino", "Name, face, and what it does (and Jacob in one room)", said(f"{SHARED} people"), "Change", extra_tag="Claude"),
    ], "Shared with people")

    # Part 2: Places, database copy, lent models, carrier
    p2 = sec_h("Places and how it gets there") + card([
        row(0, p.ic("cloud", 18, MUT), "Google Drive", "fred@example.com · Files and documents · Not locked", said("0.9 GB"), "Open", "Places.dc.html"),
        row(1, p.ic("cloud", 18, MUT), "Cloudflare R2", "Backups and conversations · Locked on this Mac", said("6.4 GB"), "Open", "Places.dc.html"),
        row(2, p.ic("link", 18, MUT), "Your Cloudflare account", "Locked messages to 2 phones and 8 people", said("In use"), "Open", "HowItGetsUse.dc.html"),
        row(3, p.ic("mac", 18, MUT), "Database copy and lent models", "Copy in your database is off · No models lent out", muted_s("None"), "Open", "Places.dc.html"),
    ], "Places and how it gets there")

    # Part 3: Other apps and mail (Connections)
    p3 = sec_h("Other apps and mail") + card([
        row(0, p.ic("send", 18, MUT), "Incoming mail", "issues@mail.example · New mail goes to Triage", said("On"), "Change"),
        row(1, p.ic("rooms", 18, MUT), "Slack, #nonlinear", "Posts when an issue needs a check or gets stuck", said("On"), "Change"),
        row(2, p.ic("key", 18, MUT), "Webhooks, Send a copy and app keys", "", muted_s("None set up"), "Manage…"),
    ], "Other apps and mail")

    # Part 4: Who can get in & The log (under More options until org sign-in is on)
    p4 = (
        f'<div style="margin-top: {9 if small else 10}px; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card)">'
        f'{_fold_row(p, "More options", 2, "Who can get in (this Mac only, no company sign-in) and the access log.", pad=14 if small else 16, small=True)}</div>'
    )
    foot = (
        f'<p style="margin: 7px 2px 0; {SMALL}; line-height: 1.4; {MUT}">'
        f'What stays on this Mac for you alone isn’t in this list. A private repository is seen by nobody here until you tick it.</p>'
    )
    out = column(top_intro + toolbar + p1 + p2 + p3 + p4 + foot, small, wide=692 if small else 860, pad=13)
    if small:
        out = out.replace("padding: 16px 24px 0", "padding: 10px 16px 0")
    return out

def SettingsSeeWhat(small=False):
    p = Page()
    body = settings_frame(
        p, "prefs", "seewhat", "Who can see what",
        seewhat_body(p, small),
        small=small,
        scroll_up=115 if small else 0,
        show_thumb=(144, 224) if small else None,
        main_thumb=(66, 260) if small else None,
    )
    return page("Preferences: Who can see what", p, body, small)

# ------------------------------------------------ 5. CrewList (+ Small)
def crew_who_body(p, small=False):
    """Section 2.1: Who is there — agents grouped by shift, with live spend on API keys, and folded talk-between-agents."""
    pad_x = "12px" if small else "14px"
    row_h = 44 if small else 46
    if small:
        cols = "display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.85fr) 132px; align-items: center; gap: 10px"
    else:
        cols = "display: grid; grid-template-columns: 196px minmax(0, 1.15fr) 210px 152px; align-items: center; gap: 12px"

    def agent_row(first, name, state_html, runs_html, when_html, c=""):
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        st_col = f"color: var({c}); {B}" if c else ""
        if small:
            return (
                f'<li style="{cols}; min-height: {row_h}px; padding: 4px {pad_x}{top_b}">'
                f'<span style="display: flex; align-items: center; gap: 9px; min-width: 0">{p.av(name, 28)}'
                f'<span style="min-width: 0; line-height: 1.3"><span style="display: block; font-size: 14px; font-weight: 700">{name}</span>'
                f'<span style="display: block; {SMALL}; {st_col or MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{state_html}</span></span></span>'
                f'<span style="{SMALL}; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{runs_html}</span>'
                f'<span style="{SMALL}; {MUT}; text-align: right; white-space: nowrap">{when_html}</span></li>'
            )
        return (
            f'<li style="{cols}; min-height: {row_h}px; padding: 4px {pad_x}{top_b}">'
            f'<span style="display: flex; align-items: center; gap: 11px; min-width: 0">{p.av(name, 30)}'
            f'<span style="min-width: 0; line-height: 1.3"><span style="font-size: 15px; font-weight: 700">{name}</span> '
            f'<span style="{SMALL}; {MUT}">{AV[name][0]}</span></span></span>'
            f'<span style="{st_col}; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{state_html}</span>'
            f'<span style="min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{runs_html}</span>'
            f'<span style="{SMALL}; {MUT}; text-align: right; white-space: nowrap">{when_html}</span></li>'
        )

    def grp(mark, title_t, sub, rows, first=False):
        sub_h = f' <span style="font-weight: 400; {SMALL}; {MUT}">{sub}</span>' if sub and not small else ""
        head = (
            f'<h2 style="display: flex; align-items: center; gap: 7px; margin: {0 if first else (10 if small else 14)}px 0 {5 if small else 6}px; '
            f'font-size: 14px; font-weight: 700">{mark}<span>{title_t}</span>{sub_h}</h2>'
        )
        return head + card(rows, title_t)

    # Live spend beside Madder on OpenAI, work API key (money always in sight)
    madder_runs = f'OpenAI, work <span style="{SMALL}; {B}; {NUM}">· $1.85</span>'
    col_hdr = (
        "" if small else
        f'<div style="{cols}; padding: 0 15px 6px; {SMALL}; {MUT}">'
        f'<span>Agent</span><span>Right now</span><span>Runs on</span><span style="text-align: right">Last heard from</span></div>'
    )

    on_shift = grp(
        p.ic("sun", 16, "color: var(--prog)"), "On shift, 6", "",
        [
            agent_row(True, LEAD, "Leads the move from Linear", TWO, "1 min ago"),
            agent_row(False, "Merino", "Working on NON-14", ONE, "20 sec ago"),
            agent_row(False, "Shetland", "Working on NON-12", TWO, "1 min ago"),
            agent_row(False, "Madder", "Checking NON-28", madder_runs, "1 min ago"),
            agent_row(False, "Weld", "Stuck on NON-21", CODEX, "2 min ago", "--stuck"),
            agent_row(False, "Jacob", "Waiting on you", ONE, "8 min ago", "--ask"),
        ],
        first=True,
    )
    resting = grp(
        p.ic("away", 16, MUT), "Resting, 1", "Its 5 hours are used up. It keeps its issue and comes back by itself.",
        [agent_row(True, "Bobbin", "Has NON-33, half done", GLM, "<strong>Back at 4:10 PM</strong>")],
    )
    out_of_plan = grp(
        p.ic("blocked", 16, "color: var(--stuck)"), "Out of plan, 1", "The week is used up.",
        [agent_row(True, "Niddy", f'Had NON-34 <button style="{LINK}; margin-left: 6px; {SMALL}">Give it to…</button>', GEMINI, "<strong>Tuesday, 7:00 PM</strong>")],
    )
    not_on = grp(
        p.ic("moon", 16, MUT), "Not on shift, 1", "",
        [agent_row(True, "Romney", "Nothing to do", TWO, "Since 12:35 PM")],
    )
    more = (
        f'<div style="margin-top: {10 if small else 14}px; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card)">'
        f'{_fold_row(p, "More options", 2, "Talk between agents in rooms (On) and turn limit (No limit).", pad=14 if small else 16, small=small)}</div>'
    )
    out = column(col_hdr + on_shift + resting + out_of_plan + not_on + more, small, wide=692 if small else 880, pad=16)
    if small:
        out = out.replace("padding: 16px 24px 0", "padding: 10px 16px 0")
    return out

def CrewList(small=False):
    p = Page()
    btn_h = "height: 28px; padding: 0 10px; font-size: 13px" if small else ""
    acts = (
        f'<button style="{SEC}; {btn_h}">{p.ic("pause", 15)}Pause all</button>'
        f'<a href="StopAll.dc.html" style="{SEC}; box-sizing: border-box; {btn_h}">{stopmark()}Stop everything</a>'
        f'<a href="AgentAdd.dc.html" style="{PRIM}; {btn_h}">{p.ic("plus", 15)}Add an agent</a>'
    )
    body = settings_frame(
        p, "crew", "who", "Who is there",
        crew_who_body(p, small),
        right=acts,
        small=small,
        main_thumb=(66, 260) if small else None,
    )
    return page("Crew and accounts: Who is there", p, body, small)

# ------------------------------------------------ 6. CrewAccounts (+ Dark)
def CrewAccounts(mode="Light"):
    """Section 2.5: AI accounts in the new frame, with the Hooks summary card and folded More options."""
    p = Page()
    face = lambda *names: "".join(p.av(n, 24) for n in names)
    more_b = lambda name: (
        f'<button aria-label="More about {name}" aria-haspopup="menu" '
        f'style="flex: none; width: 30px; height: 30px; display: grid; place-items: center; border: 0; '
        f'border-radius: 7px; background: none; {MUT}">{p.ic("more", 17)}</button>'
    )
    def acct_row(mark, name, state_html, sub="", faces="", pct=None, first=False, href=""):
        sub_h = f'<span style="display: block; margin-top: 1px; {SMALL}; line-height: 1.38; {MUT}; text-wrap: pretty">{sub}</span>' if sub else ""
        # Fixed-width faces column so every gauge and percentage aligns straight down.
        faces_h = f'<span style="display: flex; align-items: center; justify-content: flex-end; gap: 4px; flex: none; width: 82px">{faces}</span>'
        bar_h = (
            f'<span style="display: flex; align-items: center; gap: 8px; flex: none; width: 100px; justify-content: flex-end">'
            f'{gauge(pct, "52px")}<span style="{SMALL}; {B if pct >= 90 else MUT}; {NUM}; width: 38px; text-align: right">{pct}%</span></span>'
            if pct is not None else
            '<span style="flex: none; width: 100px"></span>'
        )
        tag = f'<a href="{href}"' if href else '<div'
        close_tag = '</a>' if href else '</div>'
        return (
            f'<li style="display: flex; align-items: center; gap: 8px; padding-right: 10px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'{tag} style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 8px 4px 9px 16px">'
            f'<span style="display: flex; align-self: flex-start; padding-top: 2px">{mark}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35">'
            f'<span style="display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 10px">'
            f'<span style="font-size: 15px; font-weight: 700">{name}</span>'
            f'<span style="{SMALL}">{state_html}</span></span>{sub_h}</span>'
            f'{bar_h}{faces_h}{close_tag}{more_b(name)}</li>'
        )

    ok = f'<span style="{MUT}">Signed in with a plan</span>'
    rows = [
        acct_row(p.st("done", 18), ONE, ok, faces=face(*on(ONE)), pct=62, first=True, href="SignsInForYou.dc.html"),
        acct_row(p.st("done", 18), TWO, ok, faces=face(*on(TWO)), pct=33),
        acct_row(p.ic("away", 18, "color: var(--stuck)"), CODEX, f'<span style="font-weight: 600; color: var(--stuck)">Nearly used up</span> <span style="{MUT}">· Full again January 9</span>', faces=face("Weld"), pct=91),
        acct_row(p.st("done", 18), "ChatGPT", f'<span style="{MUT}">Signed in with ChatGPT · Included in your plan</span>',
                 "If you let apps use credits in ChatGPT, this can go on with them when your plan is used up.", href="ChatGptAccount.dc.html"),
        acct_row(p.ic("blocked", 18, "color: var(--stuck)"), GEMINI, f'<span style="font-weight: 600; color: var(--stuck)">Out of plan</span> <span style="{MUT}">· Full again Tuesday, 7:00 PM</span>', faces=face("Niddy"), pct=100),
        acct_row(p.ic("key", 18, MUT), GLM, f'<span style="{MUT}">Uses the key of your GLM plan · Resting until 4:10 PM</span>',
                 "If you bought a Credits Pack, Z.ai uses it when your plan is used up.", faces=face("Bobbin")),
        acct_row(p.st("done", 18), "Kimi", f'<span style="{MUT}">Signed in on December 15, as far as Nonlinear knows</span>',
                 "Leave Extra Usage off in your Kimi settings, or Kimi goes on with paid balance when your plan is used up.", href="AccountChoices.dc.html"),
        acct_row(p.ic("away", 18, "color: var(--prog)"), "Grok", f'<span style="{B}">Not known</span> <span style="{MUT}">·</span> <span style="{B}; color: var(--prog)">Not tried yet. It may not work.</span>',
                 "Grok uses credit that you bought once your week is used up. Leave Auto Top-up off."),
    ]
    lead = (
        f'<p style="margin: 0 0 10px; font-size: 14px; line-height: 1.45; max-width: 72ch">'
        f'Your agents run on these. You sign in with each program itself. Nonlinear never sees your password.</p>'
    )
    foot = (
        f'<p style="margin: 8px 2px 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; {SMALL}; {MUT}">'
        f'<span>Asked a moment ago.</span><button style="{LINK}; {SMALL}">Ask again</button>'
        f'<span>· Only checks accounts whose program can answer.</span></p>'
    )
    hooks_card = (
        f'<section aria-label="Hooks" style="margin-top: 14px; display: flex; align-items: center; gap: 13px; '
        f'padding: 12px 14px 13px 16px; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card)">'
        f'<span style="display: flex; align-self: flex-start; padding-top: 2px; color: var(--acc)">{p.ic("link", 19)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
        f'<div style="display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 9px">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">Hooks</h2>'
        f'<span style="font-size: 14px; font-weight: 500">3 of 6 programs send signs</span></div>'
        f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">Claude Code, Codex in the app and Kimi Code send signs.</p>'
        f'</div>'
        f'<a href="HooksMany.dc.html" style="{SEC}; flex: none">Manage hooks…</a>'
        f'</section>'
    )
    more_card = (
        f'<div style="margin-top: 11px; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card)">'
        f'{_fold_row(p, "More options", 3, "Quiet hours (off), moving between accounts (suggest it), conversations (for good).", pad=16)}</div>'
    )
    add_btn = f'<a href="AddCompany.dc.html" style="{SEC}">{p.ic("plus", 16)}Add an account</a>'
    body = settings_frame(
        p, "crew", "accounts", "AI accounts",
        column(lead + card(rows, "AI accounts") + foot + hooks_card + more_card, wide=860, pad=16),
        right=add_btn,
    )
    return page("Crew and accounts: AI accounts", p, body, mode=mode)

# ------------------------------------------------ 7. CrewRules
def CrewRules():
    """Section 2.4: Rules with top switch Rules | Instructions, Wish box, What protects you in sight, Your rules, and folded numbers."""
    p = Page()
    top_switch = (
        f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 10px">'
        f'{rad(p, "Rules or instructions", "Rules", "Rules", "Instructions")}</div>'
    )
    wish = (
        wishbox(p, "", "Ask me before you add a package")
        .replace("margin-bottom: 22px", "margin-bottom: 14px")
        .replace("min-height: 42px", "min-height: 38px")
    )

    # What protects you — rights, ALWAYS in sight, never folded
    def prot_row(first, label, sub, right):
        return (
            f'<li style="display: flex; align-items: center; gap: 14px; min-height: 44px; padding: 6px 14px 6px 16px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35">'
            f'<span style="display: block; font-size: 14px; font-weight: 700">{label}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></span>'
            f'<span style="flex: none">{right}</span></li>'
        )
    prot_rows = [
        prot_row(True, "Somebody else reviews", "Whoever built the work doesn’t review it or accept their own proof.", f'<span style="margin-right: -6px">{flip(True, "Somebody else reviews")}</span>'),
        prot_row(False, "No force on GitHub", "Nothing on GitHub is overwritten by force, so saved work isn’t wiped out.", f'<span style="margin-right: -6px">{flip(True, "No force on GitHub")}</span>'),
        prot_row(False, "Also for agents I open myself", "Agents you start in Terminal or another app follow these same rules.", f'<span style="margin-right: -6px">{flip(True, "Also for agents I open myself")}</span>'),
        prot_row(False, "Automatic reviews", "Pull requests of agents you opened start a review by themselves.", f'<a href="RepoSyncFull.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Per repository…</a>'),
        f'<li style="display: flex; align-items: center; gap: 14px; min-height: 34px; padding: 0 16px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="{MUT}">Also protects your work:</span>'
        f'<a href="TeamProofChecks.dc.html" style="{LINK}; {SMALL}">Proof</a>'
        f'<span aria-hidden="true" style="{MUT}">·</span>'
        f'<a href="ProjectSettings.dc.html" style="{LINK}; {SMALL}">What agents may change</a></li>',
    ]
    prot_head = (
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 0 0 6px">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700; display: inline-flex; align-items: center; gap: 7px">'
        f'{p.ic("seal", 17, "color: var(--done)")}What protects you</h2>'
        f'<span style="{SMALL}; {MUT}">Nothing here is locked. You can change any of these.</span></div>'
    )
    prot_sec = prot_head + card(prot_rows, "What protects you")

    # Your rules
    dots = lambda t: (
        f'<button aria-label="More about “{t}”" style="flex: none; width: 28px; height: 28px; margin-right: -6px; '
        f'display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("more", 17)}</button>'
    )
    rule_rows = [
        f'<li style="display: flex; align-items: center; gap: 12px; min-height: 38px; padding: 0 14px 0 16px'
        f'{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
        f'<span style="flex: 1; min-width: 0; font-weight: 500">{t}</span>{sure(p, yes)}{dots(t)}</li>'
        for i, (t, yes) in enumerate(RULES)
    ] + [adding(p, "New rule…")]
    rules_sec = (
        f'<h2 style="margin: 15px 0 6px; font-size: 15px; font-weight: 700">Your rules</h2>'
        + card(rule_rows, "Your rules")
        + f'<p style="margin: 6px 2px 0; {SMALL}; line-height: 1.42; {MUT}">What Nonlinear makes sure of is checked before the work goes on. What agents are told, they mostly follow, but nobody can promise it.</p>'
    )

    # Folded numbers behind rules (none of them about Quiet hours)
    nums_card = (
        f'<div style="margin-top: 10px; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card)">'
        f'{_fold_row(p, "More options", 5, "Review rounds (3), daily cap (10), goal share (80%), rest at 95%, hanging (10 min).", pad=16, small=True)}</div>'
    )

    body = settings_frame(
        p, "crew", "rules", "Rules",
        column(top_switch + wish + prot_sec + rules_sec + nums_card, wide=820, pad=14),
        right=saved(p),
    )
    return page("Crew and accounts: Rules", p, body)

# ------------------------------------------------ 8. SettingsFind
def SettingsFind():
    """Somebody typed 'night' into Find a setting: three hits with their way, first marked, list below grayed."""
    p = Page()
    mark_w = '<span style="font-weight: 700; text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 2px; text-decoration-color: var(--acc)">night</span>'
    mark_sub = '<span style="font-weight: 600; color: var(--ink); text-decoration: underline; text-decoration-thickness: 1.5px; text-underline-offset: 2px; text-decoration-color: var(--acc)">night</span>'
    hits = [
        (f"Notices at {mark_w}", "Phones, Notices at night", "PhonesQuiet.dc.html", True),
        ("Urgent still comes through", f"Phones, Notices at {mark_sub}", "PhonesQuiet.dc.html", False),
        ("Quiet hours", "AI accounts, More options", "QuietHours.dc.html", False),
    ]
    hit_rows = "".join(
        f'<a href="{href}" {"aria-current=\"true\"" if on_ else ""} '
        f'style="display: flex; flex-direction: column; gap: 1px; padding: 6px 10px; border-radius: 7px; '
        f'{"background: var(--sel); --ko: var(--sel)" if on_ else ""}">'
        f'<span style="font-size: 14px; font-weight: {600 if on_ else 500}; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{label}</span>'
        f'<span style="font-size: 13px; {MUT}; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{way}</span></a>'
        for label, way, href, on_ in hits
    )
    hits_block = (
        f'<div aria-label="Search results" style="display: flex; flex-direction: column; gap: 2px">'
        f'<p style="margin: 0; padding: 0 10px 3px; font-size: 13px; font-weight: 500; {MUT}">3 found</p>'
        f'{hit_rows}</div>'
    )
    body = settings_frame(
        p, "prefs", "general", "General",
        general_body(p),
        right=saved(p),
        query="night",
        hits_html=hits_block,
    )
    return page("Finding a setting: night", p, body)

# ------------------------------------------------ 9. SettingsBeside
def SettingsBeside():
    """Comparison: SettingsGeneral once more with the settings list standing beside the sidebar as a second column."""
    p = Page()
    second_col = (
        f'<nav aria-label="Preferences" style="--ko: var(--well); flex: 0 0 218px; width: 218px; box-sizing: border-box; '
        f'padding: 14px 10px; border-right: 1px solid var(--line); background: var(--well); '
        f'display: flex; flex-direction: column; gap: 12px; min-height: 0; overflow: hidden">'
        f'<div style="display: flex; flex-direction: column; gap: 8px">'
        f'<div style="padding: 0 10px; font-size: 16px; font-weight: 700; line-height: 1.25">Preferences</div>'
        f'{_find_box(p)}</div>'
        f'<div style="flex: 1; min-height: 0; overflow: hidden">'
        f'{_group_list_html(p, PREF_GROUPS, "general", ("crew", "Crew and accounts", "CrewList.dc.html"))}'
        f'</div></nav>'
    )
    right_pane = (
        f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column">'
        f'{page_bar("General", saved(p))}'
        f'{general_body(p, wide=760)}</div>'
    )
    inner = f'<div style="flex: 1; min-height: 0; display: flex">{second_col}{right_pane}</div>'
    return page("Preferences beside the sidebar (comparison)", p, sidebar(p, "prefs") + main(inner))

# ------------------------------------------------ 10. SettingsToday
def SettingsToday():
    """First day, when only stage 1 is built: six short rows (Preferences 3, Crew and accounts 3) and Stage 1b's General page."""
    p = Page()
    rest = [(t, first) for t, first, sight in EASY_TELL if not sight]
    on_names = [t for t, is_on in rest if is_on]
    says_ = f"On: {', '.join(on_names)}." if on_names else ""
    tell_fold = fold(p, "More options", len(rest), says_, "", False, pad=0)
    tell = (
        easy_two([easy_notice(t, first) for t, first, sight in EASY_TELL if sight])
        + f'<p style="margin: 5px 0 2px; {SMALL}; line-height: 1.4; {MUT}">Inbox and Waiting on you show all of it in any case.</p>'
        + tell_fold
    )
    mac = (
        f'<div style="margin-left: -6px">{switch(False, "Start by itself when you log in")}</div>'
        f'<p style="margin: 5px 0 2px; {SMALL}; line-height: 1.4; {MUT}">Then your agents can use it before you open it.</p>'
        + fold(p, "More options", len(EASY_FOLDED["This Mac"]), "Where the command non is.", open_=False, pad=0)
    )
    lines = [
        form("Your name", write("Fred", "300px"), False, "Your agents call you this.", first=True),
        form("This Mac", mac, False, top_=True),
        form("Tell me on the Mac", tell, False, top_=True),
    ]
    body = settings_frame(
        p, "today", "general", "General",
        column("".join(lines), wide=780, pad=26),
        right=saved(p),
    )
    return page("Settings on the first day (stage 1)", p, body)

# ------------------------------------------------ Export rows for build.py (set settings)
SL = [
 [("SettingsGeneral", "Preferences: General (with left list)", SettingsGeneral, False),
  ("SettingsGeneralDark", "Preferences: General, dark", lambda: SettingsGeneral(mode="Dark"), False),
  ("SettingsGeneralSmall", "Preferences: General, small window", lambda: SettingsGeneral(True), True),
  ("SettingsNotices", "Preferences: Notices", SettingsNotices, False),
  ("SettingsAppearance", "Preferences: Appearance", SettingsAppearance, False)],
 [("SettingsSeeWhat", "Preferences: Who can see what", SettingsSeeWhat, False),
  ("SettingsSeeWhatSmall", "Preferences: Who can see what, small window", lambda: SettingsSeeWhat(True), True),
  ("CrewList", "Crew and accounts: Who is there (with left list)", CrewList, False),
  ("CrewListSmall", "Crew and accounts: Who is there, small window", lambda: CrewList(True), True)],
 [("CrewAccounts", "Crew and accounts: AI accounts (with Hooks card)", CrewAccounts, False),
  ("CrewAccountsDark", "Crew and accounts: AI accounts, dark", lambda: CrewAccounts("Dark"), False),
  ("CrewRules", "Crew and accounts: Rules (with Rules | Instructions and What protects you)", CrewRules, False),
  ("SettingsFind", "Finding a setting: night", SettingsFind, False),
  ("SettingsBeside", "Preferences beside the sidebar (comparison)", SettingsBeside, False),
  ("SettingsToday", "Settings on the first day (stage 1)", SettingsToday, False)],
]
SL = [[(name, title_, _settings_told(draw), small) for name, title_, draw, small in row] for row in SL]
