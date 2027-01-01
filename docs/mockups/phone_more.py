"""Stage 2 and Stage 9h (Task 21): the phone screens that are missing or no longer match
today's plans (set phone2).

Approved older drawings in phone.py stay as they are; updated screens end in Now:
- Mac (1440 x 900): PhonesNow (+ Dark, + Small 960 x 640), PhoneLevelPane,
  PhonesCancelNow, PhonesReplace, PhonesNoKey, PhonesFilesWrong (+ Dark),
  MailWaits, ProjectBell.
- Phone (390 x 844, 3-phone flows at 1440 x 900, and 320 x 568 small screens):
  PhoneListNow, PhoneSettingsNow, PhonePairTrouble, PhoneCopyLimits,
  PhoneChat (+ Dark), PhoneChatWays, plus PhoneWaitsSmall, PhoneInboxSmall,
  PhoneListSmall, PhoneIssueSmall (completing all six 320 x 568 phone screens).

Today is Friday, December 18, 2026 across this set.
"""
from kit import *
import tools  # register INFO texts in module order before phone_more
import profiles
import openrouter
import places
import finding
import practice
import keys
import companies
import gets_there
import careful
import own_models
import bring_in
import walks
import release
import github_fixes
import tools_more
import settings_list
import phone
from accounts import MONO, QUIET, footer, title
from accounts_more import LINK, gauge, swap
from board import ISS, issue_link
from chats import SMALL, UL, ring
from daily import DOWN, boardbody, page, switch
from gets_there import CF_ADDR, extlink, pill, rad
from keys import NUM
from needs_you import BEFORE, LOOK, OTHER, news, newsmark
from phone import (
    BELL, BIG, OTHER_, PAD, Q15, Q21, ROUND, SIZE, TEXT_, TINY, YES,
    at, back, doing, finding as phone_finding, flip as phone_flip, goes_on,
    group as phone_group, h2, head as phone_head, home as phone_home,
    inboxrow, issue as phone_issue_body, issuebar, issuerow, low, part,
    phonepic, pill as phone_pill, small as phone_small, status as phone_status,
    tabs as phone_tabs, to, waitrow, words,
)
from release import nl_icon
from routing import B, INFO, card, column, far, flip, fold, info, intro, told
from screens import MUT, PH, top
from settings_list import settings_frame
from tools_more import PANE_KEYS, RED_PRIM, pane_dialog

# Today is Friday, December 18, 2026.
PHONE2_INFO = {
    "Notices say": "What stands on your iPhone while it is locked. At first it says who and what kind of thing, never a word of an issue.",
    "Fingerprint": "A short check sum of the phone app’s files and headers. If anything changes online, the two don’t match.",
}
assert all(len(t) <= 240 for t in PHONE2_INFO.values()), [k for k, t in PHONE2_INFO.items() if len(t) > 240]

def _phone2_told(draw_fn):
    def run():
        INFO.update(PHONE2_INFO)
        return draw_fn()
    return told(run)

# ------------------------------------------------ Shared constants and small helpers
LEVELS = [
    (
        "Answer and comment",
        "Answer questions, write comments, and stop an agent.",
        "Whoever has your unlocked phone, or gets into the account that your phone’s app comes from, can speak to your agents as you.",
    ),
    (
        "The daily work",
        "Answer, comment, create and edit issues, accept checks, end claims, and move to trash.",
        "Whoever has your unlocked phone, or gets into the account that your phone’s app comes from, can speak to your agents as you.",
    ),
    (
        "Also allow and start agents",
        "All of the daily work, plus approve agent requests, say yes to plans, write in chats, and start agents.",
        "Whoever has your unlocked phone, or gets into the account that your phone’s app comes from, can speak to your agents as you. They can start programs on this Mac.",
    ),
    (
        "Everything I can do on the Mac",
        "Also the trash, crew, accounts, hooks, backups, folders and other phones. What this Mac asks in a window of its own still stays on this Mac.",
        "Whoever has your unlocked phone, or gets into the account that your phone’s app comes from, can speak to your agents as you. They can start programs on this Mac.",
    ),
]
LEVEL_NAMES = [x[0] for x in LEVELS]
HONEST_BASE = LEVELS[1][2]

def _fold_row(p, name, n, says_, pad=16, small=False):
    h = fold(p, name, n, says_, pad=pad)
    vpad = 6 if small else 8
    h = h.replace(f"padding: 0 {pad}px", f"padding: {vpad}px {pad}px")
    if small:
        h = h.replace("min-height: 43px", "min-height: 36px")
    return h

def _time_btn(p, t, small=False):
    h = 28 if small else 30
    return (
        f'<button aria-haspopup="menu" style="{SEC}; height: {h}px; padding: 0 9px 0 10px; '
        f'{SMALL}; font-weight: 500">{t}{DOWN(p, 11)}</button>'
    )

def _stuck_pill(text):
    return (
        f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px; '
        f'border-radius: 12px; {SMALL}; font-weight: 600; white-space: nowrap; '
        f'background: var(--card); --ko: var(--card); border: 1px solid var(--stuck); color: var(--stuck)">{text}</span>'
    )

def _prog_pill(text):
    return (
        f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px; '
        f'border-radius: 12px; {SMALL}; font-weight: 600; white-space: nowrap; '
        f'background: var(--card); --ko: var(--card); border: 1px solid var(--prog); color: var(--prog)">{text}</span>'
    )

def _level_radios(p, active_name, small=False):
    """Four permission levels in sight. On 1440 x 900 one calm segmented row; on 960 x 640 a clean 2 x 2 grid."""
    if not small:
        return rad(p, "What this phone may do", active_name, *LEVEL_NAMES, pad=8).replace(
            'style="display: inline-flex;', 'style="align-self: flex-start; display: inline-flex;', 1
        )
    cells = []
    for name in LEVEL_NAMES:
        on = name == active_name
        style = (
            "background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); font-weight: 600; color: var(--ink)"
            if on else f"background: none; font-weight: 500; {MUT}"
        )
        cells.append(
            f'<button role="radio" aria-checked="{"true" if on else "false"}" '
            f'style="height: 26px; padding: 0 9px; border: 0; border-radius: 6px; font-size: 13px; '
            f'text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; {style}">{name}</button>'
        )
    return (
        f'<div role="radiogroup" aria-label="What this phone may do" '
        f'style="--ko: var(--well); display: grid; grid-template-columns: 1fr 1fr; gap: 3px; '
        f'padding: 3px; border-radius: 8px; background: var(--well)">{"".join(cells)}</div>'
    )

def _phones_strip(title_t, p, items, mode="Light"):
    """Three full-size 390 x 844 iPhone screens side by side on one 1440 x 900 artboard,
    each with a crisp caption above it and exact 1:1 thumb sizes inside."""
    cols = []
    for caption, body_html, time_, net, ink, homeink in items:
        shell = (
            f'<div style="width: 390px; height: 844px; flex: none; box-sizing: border-box; position: relative; '
            f'display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--line); '
            f'border-radius: 34px; background: var(--panel); --ko: var(--panel); font-size: 16px; '
            f'box-shadow: 0 12px 32px rgba(10, 14, 20, .10)">'
            f'{phone_status(time_, net, ink)}{body_html}{phone_home(homeink)}</div>'
        )
        cols.append(
            f'<section aria-label="{caption}" style="width: 390px; flex: none; display: flex; flex-direction: column; gap: 8px">'
            f'<h2 style="margin: 0; padding-left: 6px; font-size: 15px; line-height: 22px; font-weight: 700; '
            f'white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{caption}</h2>'
            f'{shell}</section>'
        )
    inner = (
        f'<div style="flex: 1; min-height: 0; display: flex; justify-content: center; align-items: flex-start; '
        f'gap: 44px; padding: 12px 48px 14px; box-sizing: border-box">{"".join(cols)}</div>'
    )
    return wrap(
        title_t,
        inner,
        p,
        1440,
        900,
        "box-sizing: border-box; width: 1440px; height: 900px; overflow: hidden; display: flex",
        mode=mode,
    )

# ------------------------------------------------ 1. PhonesNow (+ Dark, + Small 960 x 640)
def phones_now_body(p, small=False):
    pad_r = "6px 14px 7px" if small else "12px 16px 13px"
    if small:
        intro_h = (
            '<p style="margin: 0 0 6px; font-size: 13px; line-height: 1.4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">'
            'A locked copy of your work goes through the internet. Only your phone and this Mac can open it.</p>'
        )
    else:
        intro_h = (
            '<p style="margin: 0 0 12px; font-size: 15px; line-height: 1.48; max-width: 64ch; text-wrap: balance">'
            'Your phone gets a locked copy of your work through the internet. Only that phone and this Mac can open it.</p>'
        )

    # Phone 1: Fred's iPhone (all 4 levels in sight + honest sentence)
    cancel_btn = f'<a href="PhonesCancelNow.dc.html" style="{SEC}; height: {28 if small else 30}px; padding: 0 10px; {SMALL}; color: var(--stuck)">Cancel this phone…</a>'
    phone1 = (
        f'<li style="padding: {pad_r}">'
        f'<div style="display: flex; align-items: center; gap: 12px">'
        f'{phonepic(p)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.35">'
        f'<div style="display: flex; align-items: center; flex-wrap: wrap; gap: 2px 10px">'
        f'<span style="font-size: {14 if small else 15}px; font-weight: 700">Fred’s iPhone</span>'
        f'<span style="display: inline-flex; align-items: center; gap: 5px; {SMALL}">{p.st("done", 15)}Here now</span>'
        f'<span style="{SMALL}; {MUT}">· Paired December 11</span></div></div>'
        f'{cancel_btn}</div>'
        f'<div style="margin: {6 if small else 10}px 0 0 {0 if small else 38}px; display: flex; flex-direction: column; gap: {4 if small else 6}px">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 10px">'
        f'<span style="{SMALL}; {B}">What this phone may do</span>'
        f'<a href="PhoneLevelPane.dc.html" style="{LINK}; {SMALL}">Change in Mac window…</a></div>'
        f'{_level_radios(p, "The daily work", small)}'
        f'<p style="margin: 0; {SMALL}; line-height: 1.42; max-width: 74ch; color: var(--ink); text-wrap: pretty">'
        f'{HONEST_BASE}</p></div></li>'
    )

    # Phone 2: Fred's old iPhone (compact in-sight level + Change...)
    phone2 = (
        f'<li style="padding: {pad_r}; border-top: 1px solid var(--line)">'
        f'<div style="display: flex; align-items: center; gap: 12px">'
        f'{phonepic(p)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<div style="display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 10px">'
        f'<span style="font-size: {14 if small else 15}px; font-weight: 700">Fred’s old iPhone</span>'
        f'<span style="{SMALL}; {MUT}">Last here December 15 at 6:40 PM · Paired December 4</span></div>'
        f'<div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; margin-top: 2px; {SMALL}">'
        f'<span>May do: <strong>Answer and comment</strong></span>'
        f'<a href="PhoneLevelPane.dc.html" style="{LINK}; {SMALL}">Change…</a></div></div>'
        f'{cancel_btn}</div></li>'
    )
    phones_card = card([phone1, phone2], "Paired phones")

    # Settings card: Notices at night, What goes along, Today's free allowance, folded More options
    def set_row(label, sub, right_html, first=False, bottom_html=""):
        sep = "" if first else "; border-top: 1px solid var(--line)"
        sub_h = f'<span style="display: block; margin-top: 2px; {SMALL}; line-height: 1.42; {MUT}; max-width: 64ch; text-wrap: pretty">{sub}</span>' if sub else ""
        return (
            f'<li style="padding: {pad_r}{sep}">'
            f'<div style="display: flex; align-items: center; flex-wrap: wrap; gap: 6px 14px">'
            f'<div style="flex: 1; min-width: {180 if small else 210}px; line-height: 1.36">'
            f'<span style="display: block; font-size: {14 if small else 15}px; font-weight: 700">{label}</span>{sub_h}</div>'
            f'<div style="flex: none; display: flex; align-items: center; gap: 7px">{right_html}</div>'
            f'</div>{bottom_html}</li>'
        )

    night_ctrl = (
        f'<span style="margin-left: -4px">{flip(False, "Notices at night")}</span>'
        f'<span style="{SMALL}; {MUT}">Off</span>'
        f'<span aria-hidden="true" style="{SMALL}; {MUT}">·</span>'
        f'<span style="{SMALL}; {MUT}">Quiet</span>{_time_btn(p, "10:00 PM", small)}'
        f'<span style="{SMALL}; {MUT}">to</span>{_time_btn(p, "7:00 AM", small)}'
    )
    r_night = set_row(
        "Notices at night",
        "Off at first. Pairing offers it. By each phone’s clock; at 7:00 AM one line says how many wait. This Mac has its own Focus."
        if not small else "Off at first. Pairing offers it. By each phone’s clock.",
        night_ctrl,
        first=True,
    )
    r_goes = set_row(
        "What goes along",
        "All open work lets you judge a question on the phone. Only titles leaves less on a lost one."
        if not small else "All open work to judge questions, or only titles.",
        rad(p, "What goes along", "All open work", "All open work", "Questions and titles only", pad=8 if small else 10),
    )
    allow_ctrl = (
        f'{gauge(13, "96px" if small else "132px")}'
        f'<span style="{SMALL}; {NUM}; white-space: nowrap"><strong>13%</strong> · resets 7:00 PM</span>'
        f'<a href="HowItGetsUse.dc.html" style="{LINK}; {SMALL}; margin-left: 4px">How it gets there</a>'
    )
    r_allow = set_row(
        "Today’s free allowance",
        "Costs nothing. If used up, phones wait until 7:00 PM and nothing is lost."
        if not small else "Costs nothing. If used up, phones wait until 7:00 PM.",
        allow_ctrl,
    )
    more_says = (
        "Notices say (who and what), how much goes along, notices while using Mac, at most 5 a minute, how late a notice comes, old mail after 30 days, shared projects."
        if not small else "Notices say, how much goes along, on Mac, 5 a minute, how late, 30 days, shared."
    )
    r_more = f'<li style="border-top: 1px solid var(--line)">{_fold_row(p, "More options", 7, more_says, pad=14 if small else 16, small=small)}</li>'
    settings_card = f'<div id="notices" style="margin-top: {7 if small else 13}px">{card([r_night, r_goes, r_allow, r_more], "Phone settings")}</div>'

    # Bottom card: Away from this Mac + Switch phones off
    if small:
        bottom = (
            f'<div style="margin-top: 7px; display: flex; align-items: center; gap: 12px; padding: 7px 14px; '
            f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
            f'<p style="margin: 0; flex: 1; min-width: 0; {SMALL}; line-height: 1.38; {MUT}">'
            f'<strong style="color: var(--ink)">Away from this Mac:</strong> delete the program at Cloudflare from any computer.</p>'
            f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Switch it all off…</button></div>'
        )
    else:
        r_away = (
            f'<li style="display: flex; align-items: center; gap: 14px; padding: 10px 16px 11px">'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<span style="{B}">Away from this Mac</span>'
            f'<span style="display: block; {SMALL}; {MUT}">You can’t cancel a phone from afar. Sign in at Cloudflare from any computer and delete the program there.</span></div>'
            f'{extlink(p, "Open Cloudflare")}</li>'
        )
        r_off = (
            f'<li style="display: flex; align-items: center; gap: 14px; padding: 10px 16px 11px; border-top: 1px solid var(--line)">'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<span style="{B}">Switch phones off</span>'
            f'<span style="display: block; {SMALL}; {MUT}">Cancels every phone and empties the online copy. Nonlinear on this Mac goes on as it is.</span></div>'
            f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Switch it all off…</button></li>'
        )
        bottom = f'<div style="margin-top: 13px">{card([r_away, r_off], "When you are away or want to stop")}</div>'

    wide = 690 if small else 840
    out = column(intro_h + phones_card + settings_card + bottom, small, wide=wide, pad=18)
    if small:
        out = out.replace("padding: 16px 24px 0", "padding: 10px 16px 0")
    return out

def phones_now_frame(p, small=False, over=""):
    add_btn = f'<a href="PhonesAdd.dc.html" style="{PRIM}; {"height: 28px; padding: 0 10px; font-size: 13px" if small else ""}">{p.ic("plus", 15)}Add a phone</a>'
    return settings_frame(
        p, "prefs", "phones", "Phones",
        phones_now_body(p, small),
        right=add_btn,
        small=small,
        scroll_up=78 if small else 0,
        show_thumb=(108, 280) if small else None,
    ) + over

def PhonesNow(small=False, mode="Light"):
    p = Page()
    return page("Preferences: Phones", p, phones_now_frame(p, small), small, mode=mode)

# ------------------------------------------------ 2. PhoneLevelPane (Mac confirmation window)
def PhoneLevelPane():
    """Choosing what a phone may do in the Mac's own confirmation window, with the honest sentence at each level."""
    p = Page()
    picked = 2  # "Also allow and start agents"
    rows = []
    for idx, (name, desc, warn) in enumerate(LEVELS):
        on = idx == picked
        cur_badge = f' {pill("Current", "well", "height: 20px; padding: 0 7px")}' if idx == 1 else ""
        box_style = (
            "border: 1.5px solid var(--acc); background: var(--soft); --ko: var(--soft)"
            if on else "border: 1px solid var(--line); background: var(--card); --ko: var(--card)"
        )
        warn_body = (
            warn.replace("They can start programs on this Mac.", "<strong>They can start programs on this Mac.</strong>")
            if idx >= 2 else warn
        )
        warn_html = (
            f'<p style="margin: 6px 0 0; {SMALL}; line-height: 1.45; color: var(--ink); text-wrap: pretty">'
            f'{warn_body}</p>'
            if on else
            f'<p style="margin: 4px 0 0; {SMALL}; line-height: 1.42; {MUT}; text-wrap: pretty">'
            f'{"Can also start programs on this Mac." if idx >= 2 else "Can speak to your agents as you."}</p>'
        )
        rows.append(
            f'<div role="radio" aria-checked="{"true" if on else "false"}" tabindex="{0 if on else -1}" '
            f'style="display: flex; align-items: flex-start; gap: 11px; padding: 11px 14px 12px; border-radius: 9px; {box_style}">'
            f'{ring(on)}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">'
            f'<span style="font-size: 15px; font-weight: 700">{name}</span>{cur_badge}</div>'
            f'<p style="margin: 2px 0 0; {SMALL}; line-height: 1.44; {"color: var(--ink)" if on else MUT}; text-wrap: pretty">{desc}</p>'
            f'{warn_html}</div></div>'
        )
    body = (
        f'<div style="padding: 16px 20px 18px; display: flex; flex-direction: column; gap: 12px">'
        f'<div><h2 style="margin: 0; font-size: 19px; line-height: 1.25; font-weight: 700">Change what Fred’s iPhone may do?</h2>'
        f'<p style="margin: 3px 0 0; {SMALL}; {MUT}">Paired December 11 · Currently “The daily work” · Stored in this Mac’s Keychain</p></div>'
        f'<div role="radiogroup" aria-label="What Fred’s iPhone may do" style="display: flex; flex-direction: column; gap: 9px">{"".join(rows)}</div>'
        f'</div>'
    )
    foot = (
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 12px 18px; '
        f'border-top: 1px solid var(--line); background: var(--side); --ko: var(--side)">'
        f'<span style="flex: 1; display: flex; align-items: center; gap: 6px; {SMALL}; {MUT}">{PANE_KEYS}</span>'
        f'<a href="PhonesNow.dc.html" style="{SEC}; height: 34px">Keep “The daily work”</a>'
        f'<button style="{PRIM}; height: 34px">Allow on Fred’s iPhone</button></div>'
    )
    d = pane_dialog(p, "Change what Fred’s iPhone may do", 660, body + foot)
    return page("Mac confirmation: what a phone may do", p, phones_now_frame(p, False, veil(d, 74)))

# ------------------------------------------------ 3. PhonesCancelNow
def PhonesCancelNow():
    """Updated cancel dialog: lists what came from that phone (agents first, then undoable changes) and the 30-day rule."""
    p = Page()
    def did_row(first, num, desc, when, undoable=False):
        sep = "" if first else "; border-top: 1px solid var(--line)"
        right = (
            f'<span style="flex: none; width: 82px; display: flex; justify-content: flex-end">'
            f'<button style="{SEC}; height: 26px; padding: 0 9px; {SMALL}">{p.ic("undo", 14)}Undo</button></span>'
            if undoable else
            f'<span style="flex: none; width: 82px; text-align: right; {SMALL}; {MUT}; white-space: nowrap">Can’t undo</span>'
        )
        return (
            f'<li style="display: flex; align-items: center; gap: 10px; min-height: 38px; padding: 5px 12px{sep}">'
            f'<span style="flex: none; width: 52px; {SMALL}; {MUT}">NON-{num}</span>'
            f'<span style="flex: 1; min-width: 0; font-size: 14px; line-height: 1.35">{desc}</span>'
            f'<span style="flex: none; {SMALL}; {MUT}; {NUM}; white-space: nowrap">{when}</span>'
            f'{right}</li>'
        )

    came_from = (
        f'<div style="display: flex; flex-direction: column; gap: 9px">'
        f'<div><h3 style="margin: 0 0 5px; {SMALL}; font-weight: 700; color: var(--stuck)">Went to your agents (can’t be taken back)</h3>'
        + card([did_row(True, 12, "Comment to Shetland: “Keep the old drag handle for now”", "Dec 15, 6:31 PM", False)], "Went to agents")
        + '</div>'
        f'<div><h3 style="margin: 0 0 5px; {SMALL}; font-weight: 700">Other changes from this phone</h3>'
        + card([
            did_row(True, 14, "Changed priority from Urgent to High", "Dec 15, 6:38 PM", True),
            did_row(False, 23, "Moved from Backlog to To do", "Dec 15, 6:40 PM", True),
        ], "Other changes")
        + '</div></div>'
    )

    def bullet(ic, text, first=False):
        sep = "" if first else "; border-top: 1px solid var(--line)"
        return f'<li style="display: flex; gap: 11px; padding: 8px 0{sep}; font-size: 14px; line-height: 1.48">{ic}<span style="text-wrap: pretty">{text}</span></li>'

    happens = (
        f'<ul style="{UL}; margin-top: 2px">'
        f'{bullet(p.st("done", 18), "<strong>Right away:</strong> it gets nothing new, and nothing it sends counts, even if this Mac has no internet now.", True)}'
        f'{bullet(p.ic("cloud", 18, MUT), "<strong>When Nonlinear is opened on it with internet:</strong> it clears itself.")}'
        f'{bullet(p.ic("away", 18, MUT), "<strong>Until then:</strong> it keeps its copy from December 15, or until opened after 30 days without this Mac (unsent items stay). A thief can get around both, so erase it with Apple’s Find My.")}'
        f'</ul>'
    )
    inner = (
        title("Cancel Fred’s old iPhone?", "Do this at once if it is lost or stolen. Last here December 15 at 6:40 PM.")
        + f'<div style="padding: 13px 20px 14px; display: flex; flex-direction: column; gap: 13px">{came_from}{happens}</div>'
        + footer("To use it again, you pair it again.", "Keep it", f'<button style="{RED_PRIM}">Cancel this phone</button>')
    )
    return page("Preferences: canceling a phone", p, phones_now_frame(p, False, veil(dialog("Cancel Fred’s old iPhone?", 640, inner), 104)))

# ------------------------------------------------ 4. PhonesReplace
def PhonesReplace():
    """Right after pairing a phone: asks whether it replaces an older phone in the list."""
    p = Page()
    def choice_card(on, head_t, body_t):
        look = "border: 1.5px solid var(--acc); background: var(--soft); --ko: var(--soft)" if on else "border: 1px solid var(--line); background: var(--card); --ko: var(--card)"
        return (
            f'<div role="radio" aria-checked="{"true" if on else "false"}" tabindex="{0 if on else -1}" '
            f'style="display: flex; align-items: flex-start; gap: 11px; padding: 12px 15px 13px; border-radius: 9px; {look}">'
            f'{ring(on)}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
            f'<span style="display: block; font-size: 15px; font-weight: 700">{head_t}</span>'
            f'<span style="display: block; margin-top: 2px; {SMALL}; {"color: var(--ink)" if on else MUT}; text-wrap: pretty">{body_t}</span>'
            f'</div></div>'
        )
    old_box = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 11px 14px; border: 1px solid var(--line); '
        f'border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'{phonepic(p)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<strong style="font-size: 15px">Fred’s old iPhone</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Last here December 15 at 6:40 PM · Paired December 4 · Answer and comment</span>'
        f'</div></div>'
    )
    choices = (
        f'<div role="radiogroup" aria-label="Replace old phone" style="display: flex; flex-direction: column; gap: 9px">'
        f'{choice_card(True, "Yes, this is in the place of Fred’s old iPhone", "Cancels Fred’s old iPhone right now, removes its keys from this Mac, and closes its online box.")}'
        f'{choice_card(False, "No, keep both phones", "Both phones stay paired. Each gets its own copy and uses a share of today’s free allowance.")}'
        f'</div>'
    )
    body = f'<div style="padding: 15px 20px 18px; display: flex; flex-direction: column; gap: 14px">{old_box}{choices}</div>'
    d = dialog(
        "Is this in the place of Fred’s old iPhone?",
        590,
        title("Is this in the place of Fred’s old iPhone?", "Your newly paired iPhone is ready. If you paired the same phone again, replace the old line so it doesn’t stay valid.")
        + body
        + footer("You can cancel either phone later in Phones.", "Keep both", f'<button style="{PRIM}">Replace old phone</button>'),
    )
    return page("Preferences: replacing an older phone", p, phones_now_frame(p, False, veil(d, 178)))

# ------------------------------------------------ 5. PhonesNoKey (Mac: two key-recovery states side by side)
def PhonesNoKey():
    """Two Mac recovery states side by side: copied to another Mac ('Set it up on this Mac')
    and missing key in this Mac's Keychain ('Pair it again, or take it out of the list')."""
    p = Page()

    def state_panel(tag, heading, sub, banner_ic, banner_col, banner_title, banner_text, list_html, foot_html):
        banner = (
            f'<div role="status" style="display: flex; align-items: flex-start; gap: 11px; padding: 13px 15px 14px; '
            f'border: 1.5px solid var({banner_col}); border-radius: 10px; background: var(--well); --ko: var(--well)">'
            f'<span style="display: flex; padding-top: 1px">{banner_ic}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.46">'
            f'<strong style="display: block; font-size: 15px">{banner_title}</strong>'
            f'<p style="margin: 4px 0 0; {SMALL}; color: var(--ink); text-wrap: pretty">{banner_text}</p>'
            f'</div></div>'
        )
        return (
            f'<section aria-label="{heading}" style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px">'
            f'<div style="padding: 0 2px"><span style="{SMALL}; font-weight: 600; {MUT}">{tag}</span>'
            f'<h2 style="margin: 2px 0 0; font-size: 17px; font-weight: 700">{heading}</h2>'
            f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">{sub}</p></div>'
            f'<div style="flex: 1; min-height: 0; box-sizing: border-box; padding: 20px 22px 22px; '
            f'border: 1px solid var(--line); border-radius: 12px; background: var(--panel); --ko: var(--panel); '
            f'display: flex; flex-direction: column; gap: 16px">'
            f'<div style="display: flex; align-items: center; gap: 10px; padding-bottom: 12px; border-bottom: 1px solid var(--line)">'
            f'{phonepic(p, "--acc")}<strong style="font-size: 16px">Preferences · Phones</strong></div>'
            f'{banner}{list_html}<div style="margin-top: auto; padding-top: 8px">{foot_html}</div></div></section>'
        )

    # Left: Another Mac
    def other_row(name, sub_t, first=False):
        sep = "" if first else "; border-top: 1px solid var(--line)"
        return (
            f'<li style="display: flex; align-items: center; gap: 12px; padding: 11px 14px{sep}">'
            f'{phonepic(p)}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<strong style="font-size: 15px">{name}</strong>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub_t}</span></div>'
            f'<span style="{SMALL}; {MUT}; white-space: nowrap">Other Mac</span></li>'
        )
    left_list = (
        card([
            other_row("Fred’s iPhone", "Paired on the other Mac · December 11", True),
            other_row("Fred’s old iPhone", "Paired on the other Mac · December 4"),
        ], "Phones from another Mac")
        + f'<div style="padding: 12px 15px; border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.5; {MUT}">'
          f'<strong style="color: var(--ink)">What happens when you set it up here:</strong><br>'
          f'1. Puts a new door key for this Mac at Cloudflare.<br>'
          f'2. The other Mac stops and says so, so there are never two homes.<br>'
          f'3. You pair each phone again once. Waiting changes on your phones stay safe.</div>'
    )
    left_foot = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding-top: 14px; border-top: 1px solid var(--line)">'
        f'<button style="{PRIM}; height: 34px; padding: 0 15px">Set it up on this Mac…</button>'
        f'<button style="{SEC}; height: 34px">Leave phones off here</button></div>'
    )
    left_panel = state_panel(
        "Case 1 · Copied to a new computer",
        "Your phones belong to another Mac",
        "Nonlinear never uses keys copied from another computer.",
        p.ic("mac", 20, "color: var(--prog)"), "--prog",
        "Your phones belong to another Mac",
        "Set it up on this Mac, and the other one stops. Nothing leaves this Mac until you do.",
        left_list, left_foot,
    )

    # Right: No key in Keychain (not canceled!)
    def nokey_row(name, sub_t, first=False):
        sep = "" if first else "; border-top: 1px solid var(--line)"
        pair_style = PRIM if first else SEC
        return (
            f'<li style="display: flex; align-items: center; gap: 11px; padding: 11px 14px{sep}">'
            f'{phonepic(p, "--prog")}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<strong style="font-size: 15px">{name}</strong>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub_t}</span>'
            f'<span style="display: block; {SMALL}; font-weight: 600; color: var(--prog)">This Mac has no key for this phone</span></div>'
            f'<div style="display: flex; align-items: center; gap: 7px; flex: none">'
            f'<a href="PhonesAdd.dc.html" style="{pair_style}; height: 30px; padding: 0 11px; {SMALL}">Pair it again…</a>'
            f'<button style="{SEC}; height: 30px; padding: 0 10px; {SMALL}">Take out of list</button></div></li>'
        )
    right_list = (
        card([
            nokey_row("Fred’s iPhone", "Paired December 11 · The daily work", True),
            nokey_row("Fred’s old iPhone", "Paired December 4 · Answer and comment"),
        ], "Phones without a key")
        + f'<div style="padding: 12px 15px; border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.5; {MUT}">'
          f'<strong style="color: var(--ink)">No key isn’t “canceled”.</strong> '
          f'These phones keep their copy until you pair them again. Nothing they send is accepted in the meantime. '
          f'Taking a line out of the list removes its online box as soon as this Mac can reach it.</div>'
    )
    right_foot = (
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; padding-top: 14px; border-top: 1px solid var(--line)">'
        f'<span style="{SMALL}; {MUT}">Pair a phone again to replace its missing key.</span>'
        f'<a href="PhonesNow.dc.html" style="{SEC}; height: 34px">Back to Phones</a></div>'
    )
    right_panel = state_panel(
        "Case 2 · Missing from this Mac’s Keychain",
        "This Mac has no key for these phones",
        "After a fresh start without your old Keychain.",
        p.ic("key", 20, "color: var(--acc)"), "--acc",
        "This Mac has no key for these phones",
        "Pair each phone again, or take it out of the list. They are never taken for canceled by themselves.",
        right_list, right_foot,
    )

    body = (
        f'<main style="flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; gap: 22px">'
        f'<div><h1 style="margin: 0; font-size: 22px; line-height: 1.2; font-weight: 700">Phones on the Mac: when keys are on another Mac or missing</h1>'
        f'<p style="margin: 4px 0 0; font-size: 14px; {MUT}">Shown side by side. Each case keeps your work on this Mac and asks before changing anything online.</p></div>'
        f'<div style="flex: none; display: flex; align-items: stretch; gap: 24px">{left_panel}{right_panel}</div></main>'
    )
    return wrap(
        "Phones on the Mac: another Mac or missing keys",
        body, p, 1440, 900,
        "box-sizing: border-box; height: 100vh; overflow: hidden; padding: 26px 32px 28px; display: flex; flex-direction: column",
    )

# ------------------------------------------------ 6. PhonesFilesWrong (+ Dark)
def PhonesFilesWrong(mode="Light"):
    """Hourly integrity check found the phone app's files or headers online differ from this Mac's copy."""
    p = Page()
    alert = (
        f'<section role="alert" aria-label="Phone app files online do not match" style="border: 1.5px solid var(--stuck); '
        f'border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden; margin-bottom: 16px">'
        f'<div style="display: flex; align-items: center; gap: 11px; padding: 12px 16px; border-bottom: 1px solid var(--line); '
        f'background: var(--well); --ko: var(--well)">'
        f'{p.st("stuck", 20)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.32">'
        f'<h2 style="margin: 0; font-size: 16px; font-weight: 700">The phone app’s files online don’t match this Mac</h2>'
        f'<span style="{SMALL}; {MUT}">Checked at 2:15 PM · Last good check at 1:15 PM · <span style="{MONO}">{CF_ADDR}</span></span></div>'
        f'{_stuck_pill("Sending and taking stopped")}</div>'
        f'<div style="padding: 13px 16px 15px; display: flex; flex-direction: column; gap: 11px">'
        f'<p style="margin: 0; font-size: 14px; line-height: 1.5; max-width: 74ch; text-wrap: pretty">'
        f'This Mac stopped sending updates to phones <strong>and stopped taking changes from them.</strong> '
        f'Whoever changed those files at Cloudflare could read what is on your phone and speak to your agents as you.</p>'
        f'<div style="padding: 9px 13px; border: 1px solid var(--line); border-radius: 8px; background: var(--well); --ko: var(--well); {MONO}; line-height: 1.55">'
        f'Different file: phone-app.js (fingerprint<span style="margin: 0 2px">{info("Fingerprint")}</span>doesn’t match Nonlinear 0.3)<br>'
        f'Different header: Content-Security-Policy changed</div>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 9px; padding-top: 2px">'
        f'<button style="{RED_PRIM}; height: 34px; padding: 0 14px">Switch phones off…</button>'
        f'{extlink(p, "Open Cloudflare account", button=True).replace("height: 30px", "height: 34px; padding: 0 12px")}'
        f'<button style="{SEC}; height: 34px">Look again</button>'
        f'<button aria-disabled="true" style="{SEC}; height: 34px; opacity: .45">Put our files up again…</button></div>'
        f'<p style="margin: 0; {SMALL}; line-height: 1.44; {MUT}; max-width: 74ch">'
        f'Our files never go up again by themselves. “Put our files up again…” opens only after you have looked at your Cloudflare account.</p>'
        f'</div></section>'
    )

    def since_row(first, num, phone_name, what, when, undoable):
        sep = "" if first else "; border-top: 1px solid var(--line)"
        right = (
            f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">{p.ic("undo", 14)}Undo</button>'
            if undoable else
            f'<span style="{SMALL}; {MUT}; white-space: nowrap">Can’t undo</span>'
        )
        return (
            f'<li style="display: flex; align-items: center; gap: 11px; min-height: 44px; padding: 6px 14px 6px 16px{sep}">'
            f'<span style="flex: none; width: 54px; {SMALL}; {MUT}">NON-{num}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<span style="display: block; font-size: 14px; font-weight: 600">{what}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">From {phone_name} · {when}</span></div>'
            f'{right}</li>'
        )

    agents_sec = (
        f'<h3 style="margin: 0 0 6px; font-size: 14px; font-weight: 700; color: var(--stuck)">'
        f'Done from phones since 1:15 PM: went to your agents first</h3>'
        + card([
            since_row(True, 9, "Fred’s iPhone", "Answered Romney: “Use the medium line”", "1:48 PM", False),
            since_row(False, 14, "Fred’s iPhone", "Comment to Merino: “Skip the 200-claim test for now”", "1:54 PM", False),
        ], "Sent to agents since last good check")
    )
    rest_sec = (
        f'<h3 style="margin: 13px 0 6px; font-size: 14px; font-weight: 700">'
        f'Other changes since 1:15 PM (you can undo these)</h3>'
        + card([
            since_row(True, 17, "Fred’s iPhone", "Changed priority from High to Low", "1:59 PM", True),
            since_row(False, 23, "Fred’s iPhone", "Moved from To do to Backlog", "2:04 PM", True),
        ], "Other changes since last good check")
    )
    honest = (
        f'<div role="note" style="margin-top: 13px; display: flex; align-items: flex-start; gap: 11px; padding: 11px 14px; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.5; {MUT}">'
        f'<span style="display: flex; padding-top: 2px; color: var(--ink)">{p.ic("seal", 16)}</span>'
        f'<span style="text-wrap: pretty">Check your Cloudflare sign-in, delete any key you don’t recognize, and keep two-factor sign-in on. '
        f'<strong style="color: var(--ink)">This check notices changes, and can’t prevent them:</strong> '
        f'somebody who shows this Mac the right files and your phone false ones isn’t noticed.</span></div>'
    )

    body = column(alert + agents_sec + rest_sec + honest, wide=850, pad=18)
    return page("Preferences: phone files online don’t match", p, settings_frame(p, "prefs", "phones", "Phones", body), mode=mode)

# ------------------------------------------------ 7. MailWaits (Mac Inbox: waiting phone mail)
def MailWaits():
    """Inbox on the Mac with two waiting pieces of phone mail: a question whose number changed after a backup
    (born mismatch) and a comment written over 30 days ago. Neither choice is filled."""
    p = Page()

    # Left list: What matters | The rest, Waiting from phone (2), While you were away
    two_tabs = (
        f'<div style="padding: 0 10px 6px">'
        f'{rad(p, "Which part", "What matters", "What matters", "The rest", pad=12).replace("display: inline-flex", "display: grid; grid-template-columns: 1fr 1fr; width: 100%")}'
        f'</div>'
    )
    def phone_news(what, sub, when, on=False):
        bg = "background: var(--sel); --ko: var(--sel)" if on else ""
        dot = '<span role="img" aria-label="Waiting" style="flex: none; width: 8px; height: 8px; border-radius: 4px; background: var(--prog)"></span>'
        return (
            f'<a href="MailWaits.dc.html" {"aria-current=\"true\"" if on else ""} '
            f'style="display: flex; gap: 11px; padding: 7px 12px; border-radius: 9px; {bg}">'
            f'<span style="display: flex; padding-top: 1px">{phonepic(p, "--prog").replace("width=\"26\" height=\"26\"", "width=\"18\" height=\"18\"")}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<span style="display: flex; justify-content: space-between; gap: 8px">'
            f'<span style="font-weight: 600">{what}</span>'
            f'<span style="flex: none; {SMALL}; {MUT}">{when}</span></span>'
            f'<span style="display: flex; align-items: center; justify-content: space-between; gap: 8px; {SMALL}; {MUT}">'
            f'<span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{sub}</span>{dot}</span></span></a>'
        )

    sec_h = lambda t, n="": f'<h3 style="margin: 0; padding: 8px 12px 3px; {SMALL}; font-weight: 600; {MUT}">{t} <span style="font-weight: 400">{n}</span></h3>'
    away_head = f'<h2 style="margin: 0; padding: 0 12px 2px; display: flex; justify-content: space-between; align-items: baseline; font-size: 15px; font-weight: 700">While you were away<span style="{SMALL}; font-weight: 400; {MUT}">Since 11:20 AM</span></h2>'
    went_well = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 7px 12px; {SMALL}; {MUT}">'
        f'{p.st("done", 16)}<strong style="color: var(--ink)">9 went well</strong> · 6 finished, 3 merged</div>'
    )
    left = (
        f'<section aria-label="Inbox items" style="flex: 0 0 404px; box-sizing: border-box; padding: 14px 10px 0; '
        f'border-right: 1px solid var(--line); overflow: hidden; display: flex; flex-direction: column; gap: 12px">'
        f'{two_tabs}'
        f'<div>{sec_h("From your phone, waiting for you", 2)}'
        f'{phone_news("Answer for question #57", "Question changed after a backup · Fred’s iPhone", "2:12 PM", True)}'
        f'{phone_news("Comment on NON-12", "Written 36 days ago · Fred’s old iPhone", "2:08 PM", False)}</div>'
        f'<div>{away_head}{sec_h("May need a look", 3)}'
        f'{"".join(news(p, *a) for a in LOOK)}{went_well}</div>'
        f'<div>{sec_h("Before that")}{"".join(news(p, *a, new=False) for a in BEFORE)}</div>'
        f'</section>'
    )

    # Right detail pane: born mismatch + second >30d waiting item
    def compare_box(tag, sub, body_html, accent=False):
        edge = "border: 1.5px solid var(--prog)" if accent else "border: 1px solid var(--line)"
        return (
            f'<div style="flex: 1; min-width: 0; padding: 13px 15px 14px; {edge}; border-radius: 10px; background: var(--card); --ko: var(--card); line-height: 1.48">'
            f'<span style="display: block; {SMALL}; font-weight: 700; {"color: var(--prog)" if accent else MUT}">{tag}</span>'
            f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">{sub}</span>'
            f'<div style="margin-top: 8px; font-size: 14px">{body_html}</div></div>'
        )

    c_phone = compare_box(
        "What your phone answered",
        "NON-15 · Jacob · December 16, 4:10 PM",
        f'<p style="margin: 0">“{Q15}”</p>'
        f'<p style="margin: 8px 0 0; padding: 8px 11px; border-radius: 8px; background: var(--well); --ko: var(--well)">'
        f'<span style="{SMALL}; {MUT}">Your answer from Fred’s iPhone:</span><br><strong>“Keep them for a day”</strong></p>',
    )
    c_now = compare_box(
        "What question #57 is now",
        "NON-28 · Madder · Today, 1:20 PM",
        '<p style="margin: 0">“Should the Stamp icon set keep a thinner line on the paper clip?”</p>'
        f'<p style="margin: 8px 0 0; {SMALL}; {MUT}">Created after a backup on December 17.</p>',
        accent=True,
    )

    old_item = (
        f'<section aria-label="Older waiting mail" style="margin-top: 6px; padding: 14px 16px 15px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px">'
        f'<h3 style="margin: 0; font-size: 15px; font-weight: 700">Also waiting: comment written 36 days ago</h3>'
        f'<span style="{SMALL}; {MUT}">Fred’s old iPhone · November 12</span></div>'
        f'<p style="margin: 5px 0 0; font-size: 14px; line-height: 1.48; max-width: 66ch; text-wrap: pretty">'
        f'On <strong>NON-12</strong> (Drag a card between columns): “Wait until the keyboard move works too.” '
        f'Mail written more than 30 days ago waits for your yes so an old note doesn’t land out of place.</p>'
        f'<div style="display: flex; align-items: center; gap: 9px; margin-top: 11px">'
        f'<button style="{SEC}; height: 32px">Leave it</button>'
        f'<button style="{SEC}; height: 32px">Do it</button>'
        f'<span style="{SMALL}; {MUT}; margin-left: 4px">Change the 30 days under Preferences, Phones, More options.</span>'
        f'</div></section>'
    )

    right = (
        f'<article style="flex: 1; min-width: 0; box-sizing: border-box; padding: 28px 38px; display: flex; flex-direction: column; gap: 16px; overflow: hidden">'
        f'<div style="display: flex; align-items: flex-start; gap: 12px">'
        f'{phonepic(p, "--prog")}'
        f'<div style="flex: 1; min-width: 0">'
        f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px">{_prog_pill("Waiting for your yes · Nothing was done")}</div>'
        f'<h2 style="margin: 0; font-size: 22px; line-height: 1.24; font-weight: 700">Question #57 is a different question now</h2>'
        f'<p style="margin: 4px 0 0; {SMALL}; {MUT}">From Fred’s iPhone · Written December 16 at 4:10 PM · Arrived today at 2:12 PM</p></div></div>'
        f'<p style="margin: 0; font-size: 15px; line-height: 1.5; max-width: 68ch; text-wrap: pretty">'
        f'A backup was put back since your phone saw question #57, so the number now belongs to a newer question. '
        f'Nonlinear did nothing by itself.</p>'
        f'<div style="display: flex; gap: 14px; max-width: 720px">{c_phone}{c_now}</div>'
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'<button style="{SEC}; height: 36px; padding: 0 16px">Leave it</button>'
        f'<button style="{SEC}; height: 36px; padding: 0 16px">Do it</button>'
        f'<span style="{SMALL}; {MUT}">Neither is picked beforehand. “Leave it” keeps a note in the history.</span></div>'
        f'{old_item}</article>'
    )
    bar = top("Inbox", "What happened, and phone mail that waits for your yes.", f'<button style="{SEC}">{p.ic("check", 16)}Mark all as read</button>')
    return page("Inbox: phone mail waiting for your yes", p, sidebar(p, "inbox") + main(bar + f'<div style="flex: 1; min-height: 0; display: flex">{left}{right}</div>'))

# ------------------------------------------------ 8. ProjectBell (Mac: bell on a project)
def ProjectBell():
    """How much you hear of one project: three levels, in the newest project header."""
    p = Page()
    level = lambda on, t, d: (
        f'<button role="menuitemradio" aria-checked="{"true" if on else "false"}" '
        f'style="display: flex; gap: 10px; width: 100%; padding: 8px 9px 9px; border: 0; border-radius: 6px; text-align: left; '
        f'background: {"var(--sel); --ko: var(--sel)" if on else "none"}">'
        f'<span style="display: flex; width: 16px; padding-top: 2px">{p.ic("check", 16, "color: var(--acc)") if on else ""}</span>'
        f'<span style="flex: 1; line-height: 1.4"><span style="font-weight: 600">{t}</span><br>'
        f'<span style="{SMALL}; {MUT}">{d}</span></span></button>'
    )
    menu = (
        f'<div role="menu" aria-label="Tell me about Claims and status" style="{POP}; position: absolute; z-index: 4; right: 0; top: 38px; width: 344px; font-weight: 400">'
        f'<p style="margin: 0; display: flex; justify-content: space-between; align-items: center; padding: 5px 9px 7px; {SMALL}; {MUT}">'
        f'Tell me about Claims and status{kbd("⇧", "S")}</p>'
        f'{level(False, "Everything", "Each new issue, comment, handoff, and when anything is finished.")}'
        f'{level(True, "When it needs me", "When somebody asks you, is stuck, or needs your check.")}'
        f'{level(False, "Nothing", "Questions to you and checks still come through.")}'
        f'<p style="margin: 5px 3px 0; padding: 9px 6px 5px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.45; {MUT}">'
        f'Counts for this Mac and your phones. An issue’s own bell goes before its project.</p></div>'
    )
    bell = (
        f'<span style="position: relative">'
        f'<button aria-label="Tell me about Claims and status" aria-haspopup="menu" aria-expanded="true" '
        f'style="width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 7px; background: var(--sel); --ko: var(--sel)">{BELL()}</button>'
        f'{menu}</span>'
    )
    head = projhead(p, "issues")
    target = f'<button style="{PRIM}">'
    assert target in head
    head = head.replace(target, bell + target, 1)
    return page("A project: how much you hear of it", p, sidebar(p, "board") + main(head + viewbar(p, "board") + boardbody(p)))

# ------------------------------------------------ 9. PhoneListNow (390 x 844)
def _list_rows_now(p, pad=PAD):
    """Updated Issues rows: NON-21 says Stuck (not failed 3 times), and NON-14 shows offline waiting comment."""
    row_fn = lambda *a, **kw: issuerow(p, *a, **kw).replace(f"padding: 8px {PAD}px 9px", f"padding: 8px {pad}px 9px")
    grp_fn = lambda t, n: phone_group(t, n).replace(f"padding: 7px {PAD}px", f"padding: 6px {pad}px")
    return (
        grp_fn("Stuck", 1)
        + row_fn(21, "stuck", "Weld", "Stuck", "--stuck")
        + grp_fn("In progress", 3)
        + row_fn(14, "progress", "Merino", "working, 12 min", mail="Your comment waits for your Mac")
        + row_fn(15, "progress", "Jacob", "waiting on you", "--ask")
        + row_fn(34, "progress", "Niddy", "has it, 3 hr")
        + grp_fn("In review", 3)
        + row_fn(12, "review", "Shetland", "working, 40 min")
        + row_fn(9, "review", "", "needs somebody", "--prog")
        + row_fn(28, "review", "Madder", "working, 6 min")
    )

def PhoneListNow():
    p = Page()
    sift = f'<button aria-label="Filter" style="{ROUND}; color: var(--acc)">{p.ic("filter", 25)}</button>'
    return phone.screen("Issues (updated)", p, phone_head(p, "Issues", sift) + goes_on(_list_rows_now(p), "0") + phone_finding(p) + phone_tabs(p, "issues"))

# ------------------------------------------------ 10. PhoneSettingsNow (390 x 844)
def PhoneSettingsNow():
    """Updated phone settings: Notices at night, Answer waits before sending (5 sec / Other... / Not at all),
    and folded More options (30 days without Mac / Never)."""
    p = Page()
    box = lambda t, inner: (
        f'<section>{f"<h2 style=\"margin: 0 0 4px 14px; font-size: 13px; font-weight: 600; {MUT}\">{t}</h2>" if t else ""}'
        f'<div style="padding: 1px 14px; border: 1px solid var(--line); border-radius: 15px; background: var(--card); --ko: var(--card)">{inner}</div></section>'
    )
    more_row = lambda t, now, first=False, sub="": (
        f'<button style="display: flex; align-items: center; gap: 8px; width: 100%; min-height: 42px; padding: 3px 0; '
        f'border: 0; {"" if first else "border-top: 1px solid var(--line); "}background: none; text-align: left; font-size: 16px; font-weight: 500; line-height: 1.26">'
        f'<span style="flex: 1; min-width: 0">{t}{f"<br><span style=\"font-size: 13px; font-weight: 400; {MUT}\">{sub}</span>" if sub else ""}</span>'
        f'{f"<span style=\"font-size: 15px; font-weight: 400; {MUT}; white-space: nowrap\">{now}</span>" if now else ""}'
        f'{p.ic("chevron", 18, "color: var(--mut)")}</button>'
    )
    t_flip = lambda on, t, hint="", first=False: phone_flip(on, t, hint, first).replace("min-height: 50px", "min-height: 42px").replace("padding: 4px 0", "padding: 2px 0").replace("font-size: 17px", "font-size: 16px").replace("font-size: 14px", "font-size: 13px")

    me = (
        f'<div style="display: flex; align-items: center; gap: 11px; padding: 5px 0">'
        f'<span style="display: flex">{p.av("Fred", 32)}</span>'
        f'<span style="flex: 1; line-height: 1.24"><strong style="font-size: 16px">Fred’s iPhone</strong><br>'
        f'<span style="font-size: 14px; {MUT}">Your Mac was here 4 seconds ago</span></span>{p.st("done", 20)}</div>'
    )
    tell = (
        t_flip(True, "An agent asks me something", first=True)
        + t_flip(True, "An agent is stuck")
        + t_flip(True, "Something needs my check")
        + t_flip(True, "Nonlinear itself has trouble")
        + more_row("Everything else", "5, all off")
    )
    night = t_flip(False, "Notices at night", "Off at first. 10 PM to 7 AM when on.", True)

    def wait_btn(label, on=False):
        st = "background: var(--card); --ko: var(--card); font-weight: 700; color: var(--ink)" if on else f"background: none; font-weight: 500; {MUT}"
        return f'<button role="radio" aria-checked="{"true" if on else "false"}" style="flex: 1; min-height: 36px; border: 0; border-radius: 9px; font-size: 15px; white-space: nowrap; {st}">{label}</button>'

    wait_seg = (
        f'<div style="padding: 5px 0 6px">'
        f'<div style="font-size: 15px; font-weight: 600; margin-bottom: 4px">Answer waits before sending</div>'
        f'<div role="radiogroup" aria-label="How long an answer waits" style="display: flex; gap: 3px; padding: 3px; border-radius: 11px; background: var(--sel)">'
        f'{wait_btn("5 sec", True)}{wait_btn("Other…")}{wait_btn("Not at all")}</div>'
        f'<p style="margin: 4px 0 0; font-size: 13px; line-height: 1.3; {MUT}">So you can take it back, or send at once.</p></div>'
    )
    guide_row = (
        f'<a {to("GuidePhoneArticle")} style="display: flex; align-items: center; gap: 8px; width: 100%; min-height: 42px; padding: 3px 0; '
        f'border-top: 1px solid var(--line); font-size: 16px; font-weight: 500; line-height: 1.26">'
        f'<span style="flex: 1; min-width: 0">Guide</span>'
        f'<span style="font-size: 14px; font-weight: 500; color: var(--acc); white-space: nowrap">How Nonlinear works</span>'
        f'{p.ic("chevron", 18, "color: var(--acc)")}</a>'
    )
    disconnect_note = (
        f'<div style="padding: 6px 0 7px; border-top: 1px solid var(--line); line-height: 1.3">'
        f'<span style="display: block; font-size: 15px; font-weight: 600">Disconnect this phone</span>'
        f'<span style="display: block; margin-top: 2px; font-size: 13px; {MUT}">Cancel it on your Mac: Preferences, Phones.</span></div>'
    )
    this_p = (
        more_row("Looks", "Like on my Mac", True)
        + more_row("Kept on this phone", "3.1 MB")
        + guide_row
        + more_row("More options", "1", sub="Clear copy after 30 days, or Never")
        + disconnect_note
    )
    nav_hdr = (
        f'<header style="flex: none; position: relative; display: flex; align-items: center; min-height: 40px; padding: 44px 12px 0 8px">'
        f'<a {to("PhoneWaits")} style="display: flex; align-items: center; gap: 2px; min-height: 40px; padding: 0 10px 0 2px; font-size: 17px; font-weight: 500; color: var(--acc)">'
        f'<span style="display: flex; transform: rotate(180deg)">{p.ic("chevron", 24)}</span>Back</a>'
        f'<h1 style="position: absolute; left: 50%; transform: translateX(-50%); margin: 0; font-size: 18px; font-weight: 700; white-space: nowrap">This phone</h1>'
        f'</header>'
    )
    body = (
        nav_hdr
        + goes_on(
            f'<div style="display: flex; flex-direction: column; gap: 6px">'
            f'<div style="padding: 0 14px; border-radius: 15px; background: var(--well); --ko: var(--well)">{me}</div>'
            f'{box("Tell me on this phone", tell)}'
            f'{box("", night)}'
            f'{box("", wait_seg)}'
            f'{box("This phone", this_p)}'
            f'</div>',
            "2px 16px 26px",
        )
    )
    return phone.screen("its settings (updated)", p, body)

# ------------------------------------------------ 11. PhonePairTrouble (3 phones side by side, 1440 x 900)
def PhonePairTrouble():
    """Three pairing and recovery troubles side by side:
    1. Camera refused while pairing
    2. Unknown box ('Your Mac doesn't know this phone. Pair it again.' — keeps local data)
    3. Mac put back to an older state (keeps local waiting mail)."""
    p = Page()

    # Phone 1: Camera refused
    cam_off = (
        '<svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true">'
        '<path d="M9.5 6h5l1.3 2H19a2 2 0 0 1 2 2v6.6M17.4 18H5a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2h2.6" '
        'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path>'
        '<path d="M9.7 10.6a3.2 3.2 0 0 0 4.2 4.3M3 3l18 18" '
        'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>'
    )
    cam_icon = (
        f'<span style="width: 58px; height: 58px; border-radius: 16px; background: var(--well); --ko: var(--well); '
        f'display: grid; place-items: center; color: var(--prog)">{cam_off}</span>'
    )
    p1_main = (
        f'<div style="flex: 1; padding: 24px 24px 0; display: flex; flex-direction: column; gap: 18px">'
        f'{cam_icon}'
        f'<div style="display: flex; flex-direction: column; gap: 8px">'
        f'{h2("This phone didn’t allow the camera", "font-size: 26px; line-height: 1.18")}'
        f'<p style="margin: 0; font-size: 17px; line-height: 1.48">Without the camera, Nonlinear can’t scan the picture on your Mac. '
        f'You can still pair with a photo or by pasting the code.</p></div>'
        f'<div style="padding: 14px 16px; border-radius: 14px; background: var(--well); --ko: var(--well); display: flex; flex-direction: column; gap: 6px">'
        f'<strong style="font-size: 16px">Want to turn the camera back on?</strong>'
        f'{phone_small("Open iPhone Settings, Apps, Safari, Camera, and choose Allow. Then come back here.")}</div></div>'
    )
    p1 = (
        back(p, "Back", where="PhoneAdd")
        + p1_main
        + low(
            f'<a {to("PhonePaste")} style="{YES}">{p.ic("same", 20)}Paste the code</a>'
            f'<button style="{OTHER_}">{p.ic("proof", 20)}Use a photo</button>'
            f'<button style="{BIG}; font-weight: 600; color: var(--acc); background: none; border: 0">Try the camera again</button>',
            False, "12px 16px 34px",
        )
    )

    # Phone 2: Unknown box (never clears without sealed cancel!)
    keep_li = lambda ic, col, text: (
        f'<li style="display: flex; align-items: center; gap: 11px; min-height: 32px; font-size: 16px">'
        f'<span style="display: flex; color: var({col})">{ic}</span><span>{text}</span></li>'
    )
    p2_main = (
        f'<div style="flex: 1; padding: 84px 24px 0; display: flex; flex-direction: column; gap: 18px">'
        f'<span style="display: flex">{nl_icon(64)}</span>'
        f'<div style="display: flex; flex-direction: column; gap: 8px">'
        f'{h2("Your Mac doesn’t know this phone. Pair it again.", "font-size: 26px; line-height: 1.18")}'
        f'<p style="margin: 0; font-size: 17px; line-height: 1.48">The online box for this phone wasn’t found. '
        f'That can happen after a move or a mistake, so Nonlinear cleared nothing here.</p></div>'
        f'<div style="padding: 14px 16px; border-radius: 14px; background: var(--well); --ko: var(--well)">'
        f'<strong style="display: block; font-size: 16px; margin-bottom: 6px">Still safe on this phone</strong>'
        f'<ul style="{UL}; display: flex; flex-direction: column; gap: 4px">'
        f'{keep_li(p.st("done", 20), "--done", "Your copy from 1:12 PM is still here")}'
        f'{keep_li(p.ic("away", 20), "--acc", "2 things still wait to be sent")}</ul></div>'
        f'{phone_small("Only a sealed cancel from your Mac ever clears this phone.")}</div>'
    )
    p2 = (
        p2_main
        + low(
            f'<a {to("PhoneScan")} style="{YES}">Pair it again</a>'
            f'<a {to("PhoneListNow")} style="{OTHER_}">Keep reading what is here</a>',
            False, "12px 16px 34px",
        )
    )

    # Phone 3: Mac put back to an older state
    p3_main = (
        f'<div style="flex: 1; padding: 84px 24px 0; display: flex; flex-direction: column; gap: 18px">'
        f'<span style="width: 58px; height: 58px; border-radius: 16px; background: var(--well); --ko: var(--well); '
        f'display: grid; place-items: center; color: var(--prog)">{p.ic("undo", 30)}</span>'
        f'<div style="display: flex; flex-direction: column; gap: 8px">'
        f'{h2("Your Mac was put back to an older state", "font-size: 26px; line-height: 1.18")}'
        f'<p style="margin: 0; font-size: 17px; line-height: 1.48">Your Mac is at December 16, 11:20 AM, older than what this phone already saw. '
        f'It may also have missed your last 2 messages.</p></div>'
        f'<div style="padding: 14px 16px; border-radius: 14px; background: var(--well); --ko: var(--well); display: flex; flex-direction: column; gap: 6px">'
        f'<strong style="font-size: 16px">What waits on this phone stays</strong>'
        f'{phone_small("Pair this phone again on your Mac: Preferences, Phones. After pairing, your 2 waiting changes ask you before anything goes out.")}</div></div>'
    )
    p3 = (
        p3_main
        + low(
            f'<a {to("PhoneScan")} style="{YES}">Pair this phone again</a>'
            f'<button style="{OTHER_}">See 2 waiting changes</button>',
            False, "12px 16px 34px",
        )
    )

    return _phones_strip(
        "Phone: camera refused, unknown box, and Mac put back",
        p,
        [
            ("1. Camera refused while pairing", p1, "2:47", "wifi", "inherit", "var(--ink)"),
            ("2. Unknown box (keeps local data)", p2, "2:47", "wifi", "inherit", "var(--ink)"),
            ("3. Mac put back to an older state", p3, "2:47", "wifi", "inherit", "var(--ink)"),
        ],
    )

# ------------------------------------------------ 12. PhoneCopyLimits (3 phones side by side, 1440 x 900)
def PhoneCopyLimits():
    """Three states where the phone copy meets its edges:
    1. Long text cut at 4 KB ('The rest is on your Mac') + film/file only on Mac & PDF viewer
    2. Mail waiting after restore/re-pair with 'Do it again' and 'Leave it'
    3. An accept that came too late ('NON-6 was finished anew since you looked')."""
    p = Page()

    # Phone 1: Cut text + files on Mac (Stage 2: text > 4 KB is cut, not fetched; pictures & PDFs <= 6 MB fetch while Mac is awake)
    cut_box = (
        f'<div style="padding: 12px 14px; border: 1px solid var(--line); border-radius: 14px; background: var(--well); --ko: var(--well); line-height: 1.42">'
        f'<strong style="display: block; font-size: 16px">The rest is on your Mac</strong>'
        f'<span style="display: block; margin-top: 2px; font-size: 14px; {MUT}">Text over 4 KB stays on your Mac so this phone’s copy stays small.</span></div>'
    )
    def file_row(ic, name, meta, action, fetched=False, first=False):
        sep = "" if first else "; border-top: 1px solid var(--line)"
        btn = (
            f'<button style="flex: none; min-height: 44px; padding: 0 12px; border: 1px solid var(--line); border-radius: 10px; '
            f'background: var(--card); --ko: var(--card); font-size: 15px; font-weight: 600; color: var(--acc); white-space: nowrap">{action}</button>'
            if fetched else
            f'<span style="flex: none; font-size: 14px; font-weight: 600; {MUT}; white-space: nowrap">{action}</span>'
        )
        return (
            f'<li style="display: flex; align-items: center; gap: 11px; min-height: 56px; padding: 6px 0{sep}">'
            f'{p.ic(ic, 22, "color: var(--acc)" if fetched else MUT)}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.32">'
            f'<span style="display: block; font-size: 15px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{name}</span>'
            f'<span style="display: block; font-size: 14px; {MUT}">{meta}</span></div>{btn}</li>'
        )
    files_list = (
        f'<section><h3 style="margin: 2px 0 6px; font-size: 17px; font-weight: 700">Files</h3>'
        f'<ul style="{UL}">'
        f'{file_row("film", "app-closes-mid-claim.mov", "28 MB · Over 6 MB limit", "Only on Mac", False, True)}'
        f'{file_row("proof", "both-values.png", "420 KB · Fetches while Mac is awake", "Fetch", True)}'
        f'{file_row("docs", "claim-notes.pdf", "1.2 MB · Opens in iPhone viewer", "Fetch", True)}'
        f'{file_row("file", "claims-dump.zip", "3.8 MB · Pictures and PDFs only", "Only on Mac", False)}'
        f'</ul></section>'
    )
    p1 = (
        issuebar(p)
        + goes_on(
            f'<div style="display: flex; flex-direction: column; gap: 12px">'
            f'{h2(ISS[14][2], "font-size: 23px; line-height: 1.2")}'
            f'<p style="margin: 0; font-size: 16px; line-height: 1.48">When two agents claim the same issue within the same millisecond, both checks used to read zero claims before either wrote a row…</p>'
            f'{cut_box}{files_list}</div>',
            f"8px {PAD}px 0",
        )
        + low(words(p, "talk1", "Write to Merino"), True, "10px 16px 32px")
    )

    # Phone 2: Do it again / Leave it (neither choice filled or nudged)
    def mail_card(who_title, body_t, when_t):
        return (
            f'<li style="padding: 13px 15px 14px; border: 1px solid var(--line); border-radius: 14px; background: var(--card); --ko: var(--card); display: flex; flex-direction: column; gap: 9px">'
            f'<div style="line-height: 1.35"><strong style="font-size: 16px">{who_title}</strong><br>'
            f'<span style="font-size: 14px; {MUT}">{when_t}</span></div>'
            f'<p style="margin: 0; font-size: 16px; line-height: 1.42">{body_t}</p>'
            f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">'
            f'<button style="{OTHER_}; min-height: 44px; font-size: 15px; padding: 4px">Leave it</button>'
            f'<button style="{OTHER_}; min-height: 44px; font-size: 15px; padding: 4px">Do it again</button>'
            f'</div></li>'
        )
    p2 = (
        back(p, "Waiting", where="PhoneWaits")
        + goes_on(
            f'<div style="display: flex; flex-direction: column; gap: 13px">'
            f'{h2("2 things wait for your yes", "font-size: 25px; line-height: 1.18")}'
            f'<p style="margin: 0; font-size: 16px; line-height: 1.45">Your Mac can’t tell whether these already went through before the backup. Nothing goes out by itself.</p>'
            f'<ul style="{UL}; display: flex; flex-direction: column; gap: 10px">'
            f'{mail_card("Answer to Jacob · NON-15", "“Keep them for a day”", "Written December 16, 4:10 PM")}'
            f'{mail_card("Comment on NON-14", "“Try 500 claims at once, too.”", "Written December 16, 4:12 PM")}</ul>'
            f'{phone_small("Each keeps its own ID, so if your Mac already did it, nothing happens twice.")}</div>',
            f"8px {PAD}px 0",
        )
        + low(
            f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 9px">'
            f'<button style="{OTHER_}; font-size: 16px; padding: 6px">Leave all</button>'
            f'<button style="{OTHER_}; font-size: 16px; padding: 6px">Do all 2 again</button></div>',
            True, "10px 16px 32px",
        )
    )

    # Phone 3: Accept came too late
    def ver_box(tag, when_t, text_t, newer=False):
        edge = "border: 1.5px solid var(--acc); background: var(--soft); --ko: var(--soft)" if newer else "border: 1px solid var(--line); background: var(--well); --ko: var(--well)"
        return (
            f'<div style="padding: 12px 14px 13px; border-radius: 14px; {edge}; line-height: 1.42">'
            f'<span style="display: block; font-size: 14px; font-weight: 700; {"color: var(--acc)" if newer else MUT}">{tag}</span>'
            f'<span style="display: block; font-size: 14px; {MUT}">{when_t}</span>'
            f'<p style="margin: 6px 0 0; font-size: 16px; color: var(--ink)">{text_t}</p></div>'
        )
    p3 = (
        back(p, "Waiting", where="PhoneWaits")
        + goes_on(
            f'<div style="display: flex; flex-direction: column; gap: 13px">'
            f'<div><span style="display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 12px; '
            f'background: var(--well); --ko: var(--well); border: 1px solid var(--prog); font-size: 14px; font-weight: 600; color: var(--prog)">'
            f'{p.ic("away", 16)}Nothing was accepted</span></div>'
            f'{h2("NON-6 was finished anew since you looked", "font-size: 24px; line-height: 1.2")}'
            f'<p style="margin: 0; font-size: 16px; line-height: 1.45">You accepted Merino’s work without internet at 1:15 PM. Before that arrived, it was sent back and finished again.</p>'
            f'{ver_box("What you saw", "December 17, 2:10 PM", "First proof by Merino. Sent back today at 1:20 PM for missing label undo.")}'
            f'{ver_box("What is there now", "Today, 1:42 PM", "New proof by Merino: “Label undo now updates the board card right away.”", True)}</div>',
            f"8px {PAD}px 0",
        )
        + low(
            f'<a {to("PhoneCheck")} style="{YES}">Look at the new proof</a>'
            f'<button style="{OTHER_}">Leave it as it is</button>',
            True, "10px 16px 32px",
        )
    )

    return _phones_strip(
        "Phone: cut text and Mac files, waiting mail, and late accept",
        p,
        [
            ("1. Cut at 4 KB & files on Mac", p1, "2:47", "wifi", "inherit", "var(--ink)"),
            ("2. Waiting mail: Do it again", p2, "2:47", "wifi", "inherit", "var(--ink)"),
            ("3. Accept came too late", p3, "2:47", "wifi", "inherit", "var(--ink)"),
        ],
    )

# ------------------------------------------------ 13. PhoneChat (+ Dark) — Stage 9h Task 21
def _chat_body(p, readonly=False):
    stop_btn = (
        f'<button style="min-height: 44px; padding: 0 13px; border: 1px solid var(--line); border-radius: 22px; '
        f'background: var(--card); --ko: var(--card); font-size: 15px; font-weight: 600; color: var(--stuck); white-space: nowrap">Stop</button>'
    )
    sub_hdr = (
        f'<div style="flex: none; display: flex; align-items: center; gap: 11px; padding: 4px {PAD}px 10px; border-bottom: 1px solid var(--line)">'
        f'{p.av("Merino", 34)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.3">'
        f'<div style="font-size: 17px; font-weight: 700">Merino</div>'
        f'<div style="font-size: 14px; {MUT}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">NON-14 · Working, 12 min</div></div></div>'
    )
    earlier = (
        f'<div style="display: flex; justify-content: center">'
        f'<button style="min-height: 44px; padding: 0 16px; border: 1px solid var(--line); border-radius: 22px; '
        f'background: var(--well); --ko: var(--well); font-size: 15px; font-weight: 600; color: var(--acc); white-space: nowrap">'
        f'Load earlier messages · 20 shown</button></div>'
    )
    day_sep = lambda t: f'<p style="margin: 2px 0 0; text-align: center; font-size: 14px; font-weight: 500; {MUT}">{t}</p>'
    msg = lambda when, text_h, extra="": (
        f'<li style="display: flex; gap: 11px">{p.av("Merino", 32)}'
        f'<div style="flex: 1; min-width: 0"><strong style="font-size: 15px">Merino</strong> '
        f'<span style="font-size: 14px; {MUT}">{when}</span>'
        f'<p style="margin: 2px 0 0; font-size: 16px; line-height: 1.44; text-wrap: pretty">{text_h}</p>{extra}</div></li>'
    )
    redacted_step = (
        f'<div style="margin-top: 7px; padding: 9px 11px; border: 1px solid var(--line); border-radius: 12px; background: var(--well); --ko: var(--well); font-size: 14px; line-height: 1.4">'
        f'<div style="display: flex; align-items: center; gap: 7px; font-weight: 600">{p.ic("start", 15, MUT)}<span>Ran claim test with local key</span></div>'
        f'<div style="margin-top: 5px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; {MONO}">'
        f'<span>token=</span>'
        f'<span style="padding: 1px 8px; border-radius: 5px; background: var(--ink); color: var(--card); font-family: inherit; font-size: 13px; font-weight: 600">Taken out on your Mac</span>'
        f'</div></div>'
    )
    waiting_msg = (
        f'<li style="padding: 11px 13px 12px; border: 1px solid var(--acc); border-radius: 14px; background: var(--soft); --ko: var(--soft); display: flex; flex-direction: column; gap: 8px">'
        f'<div style="display: flex; align-items: center; gap: 7px; font-size: 14px; font-weight: 700; color: var(--acc)">'
        f'{p.ic("away", 16)}<span>Waiting for Merino to finish</span></div>'
        f'<p style="margin: 0; font-size: 16px; line-height: 1.4">“Also try a full disk right after the claim.”</p>'
        f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">'
        f'<button style="{OTHER_}; min-height: 44px; font-size: 15px; padding: 4px">Send now</button>'
        f'<button style="{OTHER_}; min-height: 44px; font-size: 15px; padding: 4px">Take out</button>'
        f'</div></li>'
    )

    items = [
        f'<li>{earlier}</li>',
        f'<li>{day_sep("Yesterday")}</li>',
        msg("4:18 PM", "I set up two claims at once. Both went through, so the lock moves into the database."),
        f'<li>{day_sep("Today")}</li>',
        msg("2:38 PM", "The claim now holds across restarts. Running 200 claims at once next.", redacted_step),
    ]
    if not readonly:
        items.append(waiting_msg)

    stream = f'<ol style="{UL}; display: flex; flex-direction: column; gap: 9px">{"".join(items)}</ol>'
    if readonly:
        foot = low(
            f'<div style="padding: 11px 13px; border-radius: 12px; background: var(--well); --ko: var(--well); font-size: 14px; line-height: 1.42">'
            f'<strong style="display: block; font-size: 15px; margin-bottom: 2px">Read only on this phone</strong>'
            f'<span style="{MUT}">You can read chats and stop an agent here. To write or start work, raise this phone’s level on your Mac: Preferences, Phones.</span></div>'
            f'<button style="{OTHER_}; color: var(--stuck)">Stop Merino</button>',
            True, "10px 16px 32px",
        )
        top_right = ""
    else:
        foot = low(
            words(p, "pchat", "Write to Merino")
            + f'<p style="margin: 0; padding: 0 6px; font-size: 13px; line-height: 1.35; {MUT}">Goes when Merino finishes · Sealed from your Mac</p>',
            True, "9px 16px 28px",
        )
        top_right = stop_btn
    return back(p, "Crew", top_right, "PhoneCrew") + sub_hdr + goes_on(stream, f"8px {PAD}px 6px") + foot

def PhoneChat(dark=False):
    p = Page()
    return phone.screen("a chat on the phone", p, _chat_body(p, readonly=False), dark=dark)

# ------------------------------------------------ 14. PhoneChatWays (3 phones side by side, 1440 x 900)
def PhoneChatWays():
    """Stage 9h Task 21: the other three states of chats on the phone:
    1. Give and start an issue (3rd level, naming branch and folder before the press)
    2. Read-only chat below 3rd level (Stop still works)
    3. Chats off for this repository ('Only that somebody waits')."""
    p = Page()

    # Phone 1: Give and start (branch & folder named before press; Romney is free / off shift in PhoneCrew)
    agent_card = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; border: 1px solid var(--line); '
        f'border-radius: 14px; background: var(--card); --ko: var(--card)">'
        f'{p.av("Romney", 42)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.35">'
        f'<strong style="font-size: 17px">Romney</strong><br>'
        f'<span style="font-size: 14px; {MUT}">Claude, account 2 · Free now · 33% used</span></div></div>'
    )
    where_box = (
        f'<div style="padding: 13px 15px; border: 1px solid var(--line); border-radius: 14px; background: var(--well); --ko: var(--well); display: flex; flex-direction: column; gap: 9px">'
        f'<span style="font-size: 14px; font-weight: 700; {MUT}">Where Romney will work</span>'
        f'<div style="line-height: 1.4"><span style="display: block; font-size: 14px; {MUT}">Branch</span>'
        f'<span style="{MONO}; font-size: 14px; font-weight: 600; overflow-wrap: anywhere">non-23-pr-checks</span></div>'
        f'<div style="line-height: 1.4"><span style="display: block; font-size: 14px; {MUT}">Folder on your Mac</span>'
        f'<span style="{MONO}; font-size: 14px; font-weight: 600; overflow-wrap: anywhere">~/Code/nonlinear/.worktrees/non-23</span></div>'
        f'</div>'
    )
    p1 = (
        back(p, "Issues", where="PhoneListNow")
        + goes_on(
            f'<div style="display: flex; flex-direction: column; gap: 14px">'
            f'{h2("Give NON-23 to Romney and start it?", "font-size: 25px; line-height: 1.18")}'
            f'<p style="margin: 0; font-size: 16px; line-height: 1.45"><strong>NON-23:</strong> {ISS[23][2]}</p>'
            f'{agent_card}{where_box}'
            f'{phone_small("Starts once on your Mac as soon as it receives this. Your Mac is awake now.")}</div>',
            f"10px {PAD}px 0",
        )
        + low(
            f'<button style="{YES}">{p.ic("start", 20)}Give and start</button>'
            f'<button style="{OTHER_}">Cancel</button>',
            True, "10px 16px 32px",
        )
    )

    # Phone 2: Read-only below 3rd level (Stop still works)
    p2 = _chat_body(p, readonly=True)

    # Phone 3: Chats off for this repository
    off_box = (
        f'<div style="display: flex; gap: 13px; padding: 15px 16px; border-radius: 16px; background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; padding-top: 2px; color: var(--acc)">{p.ic("seal", 24)}</span>'
        f'<div style="flex: 1; min-width: 0; font-size: 16px; line-height: 1.44">'
        f'<h2 style="margin: 0 0 4px; font-size: 19px; font-weight: 700">Chats stay on your Mac</h2>'
        f'They hold code and what commands printed, so this repository keeps them off your phone.</div></div>'
    )
    waits_card = (
        f'<div style="padding: 14px 15px 15px; border: 1px solid var(--line); border-radius: 16px; background: var(--card); --ko: var(--card); display: flex; flex-direction: column; gap: 11px">'
        f'<div style="display: flex; align-items: center; gap: 12px">{p.av("Jacob", 42)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.35">'
        f'<strong style="font-size: 17px">Jacob is waiting for you</strong><br>'
        f'<span style="font-size: 14px; {MUT}">NON-15 · Asked 8 minutes ago</span></div></div>'
        f'<p style="margin: 0; font-size: 15px; {MUT}">You can still answer Jacob’s question without opening the chat.</p>'
        f'<a {to("PhoneAsk")} style="{YES}; min-height: 46px">Open question</a></div>'
    )
    how_on = (
        f'<div style="display: flex; flex-direction: column; gap: 5px">'
        f'<strong style="font-size: 16px">Want chats for this repository here?</strong>'
        f'{phone_small("Turn on “Chats on the phone” on your Mac: Team settings, GitHub, nonlinear. Messages then come sealed, with secrets taken out first.")}</div>'
    )
    p3 = (
        back(p, "Issues", where="PhoneListNow")
        + goes_on(
            f'<div style="display: flex; flex-direction: column; gap: 16px">{off_box}{waits_card}{how_on}</div>',
            f"10px {PAD}px 0",
        )
        + low(f'<a {to("PhoneListNow")} style="{OTHER_}">Back to issues</a>', False, "10px 16px 32px")
    )

    return _phones_strip(
        "Phone: chats, other states (Give and start, read-only, off)",
        p,
        [
            ("1. Give and start (branch & folder)", p1, "2:47", "wifi", "inherit", "var(--ink)"),
            ("2. Read-only (below 3rd level)", p2, "2:47", "wifi", "inherit", "var(--ink)"),
            ("3. Chats off for this repository", p3, "2:47", "wifi", "inherit", "var(--ink)"),
        ],
    )

# ------------------------------------------------ 15-18. Four missing 320 x 568 smallest-phone screens
def _tiny_screen(t, p, body, time="2:47"):
    """Smallest iPhone (320 x 568, physical Home button below screen).
    Tightens outer padding while keeping every button, row and tab >= 44 px."""
    batt = '<svg width="24" height="11" viewBox="0 0 24 11"><rect x=".5" y=".5" width="20" height="10" rx="2.600" fill="none" stroke="currentColor"></rect><rect x="2" y="2" width="13" height="7" rx="1.400" fill="currentColor"></rect><path d="M22 3.500v4c.7-.3 1.200-1 1.200-2s-.5-1.700-1.200-2z" fill="currentColor"></path></svg>'
    bars = '<svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor">' + "".join(
        f'<rect x="{i * 4.400:.1f}" y="{7.500 - i * 2.300:.1f}" width="3" height="{3.500 + i * 2.300:.1f}" rx=".8"></rect>'
        for i in range(4)
    ) + "</svg>"
    top_ = (
        f'<div data-pic aria-hidden="true" style="position: absolute; z-index: 5; inset: 0 0 auto; height: 20px; '
        f'padding: 0 7px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; '
        f'font-size: 13px; font-weight: 600"><span style="display: flex">{bars}</span>{time}'
        f'<span style="display: flex; justify-content: flex-end">{batt}</span></div>'
    )
    return wrap(
        "Phone, the smallest: " + t,
        top_ + body,
        p, 320, 568,
        PH.replace("390px", "320px").replace("844px", "568px") + "; position: relative; font-size: 15px",
    )

def _tiny_head(p, title_t, extra=""):
    me = f'<a {to("PhoneSettingsNow")} aria-label="Settings of this phone" style="{ROUND}; margin-right: -4px">{p.av("Fred", 32)}</a>'
    return (
        f'<header style="flex: none; display: flex; align-items: center; gap: 4px; padding: 24px 14px 4px">'
        f'<h1 style="flex: 1; margin: 0; font-size: 23px; line-height: 1.15; font-weight: 700">{title_t}</h1>{extra}{me}</header>'
    )

def _tiny_tabs(p, on):
    return phone_tabs(p, on).replace("padding: 6px 8px 28px", "padding: 4px 4px 6px").replace("min-height: 50px", "min-height: 46px")

def PhoneWaitsSmall():
    p = Page()
    wr = lambda *a, **kw: waitrow(p, *a, **kw).replace("padding: 13px 0 14px", "padding: 8px 0 9px").replace("font-size: 17px", "font-size: 15px").replace("font-size: 15px", "font-size: 13px")
    ask = (
        wr("Jacob", 15, "8 min", Q15, at(15), first=True)
        + wr("Weld", 21, "25 min", Q21, at(21))
        + wr("Romney", 9, "1 hr", "Which pencil line do you like: thin or medium?")
    )
    chk = wr("Merino", 6, "Yesterday", ISS[6][2], at(6), first=True)
    body = (
        _tiny_head(p, "Waiting on you")
        + goes_on(part("To answer", 3, ask) + part("To check", 1, chk), "2px 14px 0")
        + low(f'<a {at(15)} style="{YES}; min-height: 46px; font-size: 16px">Go through all 4</a>', False, "6px 12px 8px")
        + _tiny_tabs(p, "waiting")
    )
    return _tiny_screen("Waiting on you", p, body)

def PhoneInboxSmall():
    p = Page()
    done = f'<button aria-label="Mark all as read" style="{ROUND}; color: var(--acc)">{p.ic("check", 24)}</button>'
    ir = lambda *a, **kw: inboxrow(p, *a, **kw).replace("min-height: 58px", "min-height: 48px").replace("font-size: 17px", "font-size: 15px").replace("font-size: 15px", "font-size: 13px")
    well = (
        f'<a style="display: flex; align-items: center; gap: 10px; min-height: 46px; border-top: 1px solid var(--line)">'
        f'{p.st("done", 20)}<span style="flex: 1; line-height: 1.28"><span style="font-size: 15px; font-weight: 600">9 went well</span><br>'
        f'<span style="font-size: 13px; {MUT}">6 finished, 3 merged</span></span>{p.ic("chevron", 17, MUT)}</a>'
    )
    away = (
        f'<section style="padding: 9px 12px 3px; border-radius: 14px; background: var(--well); --ko: var(--well)">'
        f'<h2 style="margin: 0; display: flex; justify-content: space-between; align-items: baseline; font-size: 17px; font-weight: 700">'
        f'While you were away<span style="font-size: 13px; font-weight: 400; {MUT}">11:20 AM</span></h2>'
        f'<h3 style="margin: 0; padding: 5px 0 0; font-size: 13px; font-weight: 600; {MUT}">3 may need a look</h3>'
        f'{ir(*LOOK[0], first=True)}{ir(*LOOK[1])}{ir(*LOOK[2])}{well}</section>'
    )
    two = (
        f'<div role="tablist" aria-label="Which part" style="display: grid; grid-template-columns: 1fr 1fr; gap: 3px; '
        f'margin: 9px 0 3px; padding: 3px; border-radius: 11px; background: var(--sel)">'
        + "".join(
            f'<button role="tab" aria-selected="{"true" if on else "false"}" '
            f'style="min-height: 44px; border: 0; border-radius: 9px; font-size: 14px; white-space: nowrap; '
            f'{"background: var(--card); font-weight: 700" if on else "background: none; font-weight: 500"}">{t}</button>'
            for t, on in (("What matters 2", True), ("The rest 14", False))
        )
        + "</div>"
    )
    before = (
        ir("comment", "Shetland answered you", 12, "10:58 AM", first=True)
        + ir("done", "Merino finished this", 6, "Yesterday")
    )
    return _tiny_screen("Inbox", p, _tiny_head(p, "Inbox", done) + goes_on(away + two + before, "4px 12px 0") + _tiny_tabs(p, "inbox"))

def PhoneListSmall():
    p = Page()
    sift = f'<button aria-label="Filter" style="{ROUND}; color: var(--acc)">{p.ic("filter", 24)}</button>'
    rows_h = (
        _list_rows_now(p, pad=14)
        .replace("min-height: 62px", "min-height: 52px")
        .replace("font-size: 17px", "font-size: 15px")
        .replace("font-size: 15px", "font-size: 13px")
    )
    find_bar = (
        phone_finding(p)
        .replace("padding: 10px 16px", "padding: 7px 12px")
        .replace("height: 52px", "height: 44px")
        .replace("width: 52px; height: 52px", "width: 44px; height: 44px")
    )
    return _tiny_screen("Issues", p, _tiny_head(p, "Issues", sift) + goes_on(rows_h, "0") + find_bar + _tiny_tabs(p, "issues"))

def PhoneIssueSmall():
    p = Page()
    bar = issuebar(p).replace("padding: 54px 12px 2px 8px", "padding: 20px 6px 0 2px")
    content = (
        phone_issue_body(p)
        .replace("font-size: 26px; line-height: 1.2", "font-size: 20px; line-height: 1.2")
        .replace("gap: 14px", "gap: 10px")
        .replace("font-size: 17px", "font-size: 15px")
        .replace("font-size: 16px", "font-size: 14px")
        .replace("padding: 0 13px", "padding: 0 10px")
    )
    comp = low(words(p, "talksm", "Write to Merino").replace("min-height: 52px", "min-height: 46px"), True, "7px 10px 8px")
    return _tiny_screen("one issue", p, bar + goes_on(content, "4px 14px 0") + comp)

# ------------------------------------------------ Export rows for build.py (set phone2)
MAC = False
SMALL_MAC = True
WIDE = (1440, 900)

P2 = [
    [
        ("PhonesNow", "On the Mac: Preferences, Phones (updated)", PhonesNow, MAC),
        ("PhoneLevelPane", "On the Mac: choosing what a phone may do, in the Mac window", PhoneLevelPane, MAC),
        ("PhonesCancelNow", "On the Mac: canceling a phone, with what came from it", PhonesCancelNow, MAC),
        ("PhonesReplace", "On the Mac: is this in the place of an older phone?", PhonesReplace, MAC),
    ],
    [
        ("PhonesNoKey", "On the Mac: another Mac, or no key in Keychain", PhonesNoKey, WIDE),
        ("PhonesFilesWrong", "On the Mac: the phone app’s files online don’t match", PhonesFilesWrong, MAC),
        ("MailWaits", "On the Mac: phone mail waiting in Inbox", MailWaits, MAC),
        ("ProjectBell", "On the Mac: the bell of a project", ProjectBell, MAC),
    ],
    [
        ("PhoneListNow", "Phone: Issues (updated)", PhoneListNow, SIZE),
        ("PhoneSettingsNow", "Phone: settings (updated)", PhoneSettingsNow, SIZE),
        ("PhonePairTrouble", "Phone: camera refused, unknown box, Mac put back", PhonePairTrouble, WIDE),
        ("PhoneCopyLimits", "Phone: cut text and Mac files, Do it again, late accept", PhoneCopyLimits, WIDE),
    ],
    [
        ("PhoneChat", "Phone: a chat on the phone", PhoneChat, SIZE),
        ("PhoneChatWays", "Phone: chats, Give and start, read-only, off", PhoneChatWays, WIDE),
    ],
    [
        ("PhonesNowSmall", "On the Mac: Preferences, Phones, smallest window", lambda: PhonesNow(True), SMALL_MAC),
        ("PhoneWaitsSmall", "Phone: Waiting on you, smallest phone", PhoneWaitsSmall, TINY),
        ("PhoneInboxSmall", "Phone: Inbox, smallest phone", PhoneInboxSmall, TINY),
        ("PhoneListSmall", "Phone: Issues, smallest phone", PhoneListSmall, TINY),
        ("PhoneIssueSmall", "Phone: one issue, smallest phone", PhoneIssueSmall, TINY),
    ],
    [
        ("PhonesNowDark", "On the Mac: Preferences, Phones, dark", lambda: PhonesNow(mode="Dark"), MAC),
        ("PhonesFilesWrongDark", "On the Mac: phone files online don’t match, dark", lambda: PhonesFilesWrong("Dark"), MAC),
        ("PhoneChatDark", "Phone: a chat on the phone, dark", lambda: PhoneChat(True), SIZE),
    ],
]
P2 = [[(name, title_, newest(_phone2_told(draw)), small) for name, title_, draw, small in row] for row in P2]
