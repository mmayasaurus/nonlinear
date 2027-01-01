"""Stage 9f, second set (set people): inviting somebody, what one sees of what others share,
groups and broad sharing, status and Who can see this, guided ways, budgets and lent tools,
and a team's people, roles, privacy and page.

Continues in the hand of shares.py, walks.py, together.py, profiles.py, teams.py, tools_more.py
and settings_list.py. Today is Wednesday, December 16, 2026."""
import re
from kit import *
import shares  # registers earlier INFO entries in order
import settings_list
from accounts import MONO, QUIET, footer, title
from accounts_more import LINK, ONE, TWO, gauge, thumb
from board import ISS
from chats import SMALL, UL, purpose
from daily import CARET, DOWN, page, switch
from gets_there import RED_PRIM, gray_tick, pill
from issue import TEXT, head as ihead, meansline, prop, ul as iul, value
from keys import NUM, bar, extlink, rad
from needs_you import TICKS, realtick
from phone import SPIN, code, digits
from profiles import EVERYBODY, PHOTO, SHARED, WHO, photo, pic, sees, soft
from routing import B, INFO, card, column, far, flip, fold, info, intro, modelbutton, told
from screens import H2, MUT, top
from shares import _pill_select, _red_sec
from teams import adding, form, teampage, write
from together import THEIRS, agents, find, theirs, wrote
import together as _together
from tools_more import PANE_KEYS, pane_bar, pane_card
from walks import badge_num, prog_pill, stuck_pill, walk_footer, walk_shell
import rooms

# Today is Wednesday, December 16, 2026 (matches shares.py, planning.py, views.py, docs_pages.py).
TODAY_LABEL = "December 16, 2026"
NORA_ADDR = "https://nora-board.workers.example"
PRIV_ADDR = "http://192.168.1.42:8420"

PEOPLE_INFO = {
 "Six digits": "Both sides work out the same six digits from each other’s public keys. Comparing them by voice makes sure nobody stands in between.",
 "Free allowance": "Cloudflare’s free plan gives 100,000 stored rows and 100,000 requests a day. If a day fills up, sharing waits until 7:00 PM and nothing is billed.",
 "Private repository": "GitHub tells who may open a private repository only to somebody who can push there. Tick each person who can already open it on GitHub.",
 "Lent budget": "Every model request from their Mac goes sealed through yours and through your spend limit. Your API key stays in your Keychain.",
}
assert all(len(t) <= 240 for t in PEOPLE_INFO.values()), [k for k, t in PEOPLE_INFO.items() if len(t) > 240]

def _wrap_draw(draw):
    """Applies newest frame and scoped INFO entries so earlier files keep their tooltip numbering."""
    def run():
        INFO.update(PEOPLE_INFO)
        try: return newest(draw)()
        finally:
            for k in PEOPLE_INFO: del INFO[k]
    return told(run)

# ------------------------------------------------ Shared pieces
def _prefs(p, active, title_t, body, right="", trail=(), small=False, main_thumb=None):
    """Preferences left list from settings_list.py, with optional calm breadcrumb trail."""
    scroll_up = 115 if (small and active in ("people", "seewhat")) else 0
    show_thumb = (144, 224) if scroll_up else ((4, 240) if small else None)
    html = settings_list.settings_frame(
        p, "prefs", active, title_t, body, right=right, small=small,
        scroll_up=scroll_up, show_thumb=show_thumb, main_thumb=main_thumb,
    )
    if not trail:
        return html
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
    parts = "".join(
        f'<a href="{href}" style="font-size: {16 if small else 17}px; {MUT}; white-space: nowrap">{label}</a>{step}'
        for label, href in trail
    )
    assert "<h1 " in html
    return html.replace("<h1 ", parts + "<h1 ", 1)

def _shared_side(p, active="shared", small=False, count="30"):
    """Main sidebar with 'Shared with me' standing cleanly under Rooms, apart from one's own projects."""
    s = sidebar(p, "" if active == "shared" else active, small)
    row = re.search(r'<a href="RoomAll\.dc\.html".*?</a>', s, re.S)[0]
    mine = re.sub(r'<svg.*?</svg>', lambda m: p.ic("home"), row, count=1, flags=re.S)
    mine = mine.replace("RoomAll.dc.html", "SharedWithMe.dc.html").replace(">Rooms<", ">Shared with me<")
    badge = f'<span style="font-size: 13px; color: var(--mut)">{count}</span>' if count else ""
    mine = re.sub(r'<span style="font-size: 13px; color: var\(--mut\)">\d+</span>', badge, mine)
    if active == "shared":
        mine = mine.replace(
            'style="display: flex',
            'aria-current="page" style="background: var(--sel); --ko: var(--sel); font-weight: 600; display: flex',
            1,
        ).replace("font-weight: 500", "", 1)
    assert ">Shared with me<" in mine
    return s.replace(row, row + "\n" + mine, 1)

def _pic_row(p, names, size=24, most=4):
    """Folded face row using profiles.pic() so photos match rows on the same screen."""
    seen, more = names[:most], len(names) - most
    rest = f'<span style="{SMALL}; {MUT}; padding-left: 3px">and {more} more</span>' if more > 0 else ""
    av = lambda n: p.av("Fred", size) if n == "Fred" else pic(p, n, size)
    return f'<span style="display: inline-flex; align-items: center; gap: 4px">{"".join(av(n) for n in seen)}{rest}</span>'

def _radio_dot(on_):
    """Crisp circular radio indicator that never squishes inside flex containers."""
    st = "border: 5px solid var(--acc); background: var(--card)" if on_ else "border: 1.5px solid var(--mut); background: var(--card)"
    return f'<span aria-hidden="true" style="flex: none; display: block; box-sizing: border-box; width: 16px; height: 16px; border-radius: 50%; margin-top: 2px; {st}"></span>'

def _with_photos(fn):
    """Temporarily binds profiles.photo into together.PICTURE so rooms and agent badges show photos."""
    _together.PICTURE.update({n: (lambda size, say, n=n: photo(n, size, say)) for n in PHOTO})
    try: return fn()
    finally: _together.PICTURE.clear()

def _fold_pad(p, name, n, says_, pad=16, small=False):
    h = fold(p, name, n, says_, pad=pad)
    vpad = 6 if small else 8
    h = h.replace(f"padding: 0 {pad}px", f"padding: {vpad}px {pad}px")
    if small:
        h = h.replace("min-height: 43px", "min-height: 36px")
    return h

def _walk_rail(p, heading, steps_list, states, current_idx=None, foot_note="", small=False):
    """Left rail matching walks.py pixel geometry for invite, take-invitation and leave."""
    def rail_step(i, label, kind):
        cur = i == current_idx
        if kind == "said":
            mark = gray_tick(p, 17)
            sub = f'<span style="display: block; {SMALL}; {MUT}">You said so</span>'
        elif kind == "checked":
            mark = p.st("done", 18)
            sub = f'<span style="display: block; {SMALL}; color: var(--ink); font-weight: 500">Checked</span>'
        elif kind == "waiting":
            mark = p.ic("away", 17, "color: var(--prog)")
            sub = f'<span style="display: block; {SMALL}; color: var(--ink); font-weight: 600">Waiting</span>'
        elif kind == "failed":
            mark = p.st("stuck", 18)
            sub = f'<span style="display: block; {SMALL}; color: var(--ink); font-weight: 600">Needs attention</span>'
        elif kind == "current":
            mark = p.st("progress", 18)
            sub = ""
        else:
            mark = p.st("todo", 18)
            sub = ""
        bg = "background: var(--sel); --ko: var(--sel); font-weight: 600" if cur else "" if kind != "todo" else MUT
        pad_y = "4px" if small else "7px"
        return (
            f'<li{" aria-current=\"step\"" if cur else ""} style="display: flex; align-items: flex-start; gap: 9px; '
            f'padding: {pad_y} 9px; border-radius: 7px; line-height: 1.3; {bg}">'
            f'<span style="display: flex; padding-top: 1px">{mark}</span>'
            f'<span style="min-width: 0"><span style="display: block">{i + 1}. {label}</span>{sub}</span></li>'
        )
    nav_w = 196 if small else 244
    return (
        f'<nav aria-label="{heading}" style="--ko: var(--side); flex: 0 0 {nav_w}px; box-sizing: border-box; '
        f'padding: {"12px 9px" if small else "16px 11px"}; display: flex; flex-direction: column; gap: {10 if small else 18}px">'
        f'<div style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 8px">{MARK}'
        f'<span style="font-size: {15 if small else 16}px; font-weight: 700; white-space: nowrap">{heading}</span></div>'
        f'<ol style="{UL}; display: flex; flex-direction: column; gap: {2 if small else 4}px">'
        f'{"".join(rail_step(i, label, states[i]) for i, label in enumerate(steps_list))}</ol>'
        f'<p style="margin: auto 8px 4px; {SMALL}; line-height: 1.45; {MUT}; text-wrap: pretty">{foot_note}</p></nav>'
    )

def _shared_head(p, who, title_t, right_t, awake_t, asleep=False, small=False, leave_href="LeaveWalk.dc.html", agents_read=False):
    """Persistent header above every opened shared thing: names whose home it is and when it was awake, in words."""
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 12)}</span>'
    tone_ic = p.ic("moon", 14, "color: var(--prog)") if asleep else p.st("done", 14)
    status_line = (
        f'<span style="display: inline-flex; align-items: center; gap: 5px; {SMALL}; {"font-weight: 600; color: var(--prog)" if asleep else MUT}; white-space: nowrap">'
        f'{tone_ic}<span>{awake_t}</span></span>'
    )
    ag_btn = (
        f'<span style="display: inline-flex; align-items: center; gap: 6px; {SMALL}; white-space: nowrap">'
        f'<span style="{MUT}">My agents may read</span>'
        f'<span style="margin-right: -6px">{flip(agents_read, "My agents may read this")}</span></span>'
    )
    leave_b = f'<a href="{leave_href}" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Leave this…</a>'
    return (
        f'<header style="flex: none; border-bottom: 1px solid var(--line); background: var(--panel)">'
        f'<div style="display: flex; align-items: center; gap: 8px; min-height: 46px; box-sizing: border-box; padding: 6px 16px">'
        f'<a href="SharedWithMe.dc.html" style="{MUT}; white-space: nowrap">Shared with me</a>{step}'
        f'<span style="display: inline-flex; align-items: center; gap: 6px; white-space: nowrap">{pic(p, who, 20)}<span style="{B}">{who}</span></span>{step}'
        f'<h1 style="margin: 0; font-size: 15px; font-weight: 700; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{title_t}</h1>'
        f'<span style="flex: 1"></span>{"" if small else ag_btn}{leave_b}</div>'
        f'<div role="status" style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; padding: 6px 16px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="display: inline-flex; align-items: center; gap: 6px">{p.ic("home", 14, "color: var(--acc)")}'
        f'<strong>From {who}’s Mac</strong> <span style="{MUT}">· {right_t} · Kept apart from your own board</span></span>'
        f'<span style="flex: 1"></span>{status_line}</div></header>'
    )

def _sec_title(t, extra="", top_m=14, small=False):
    return (
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; '
        f'margin: {top_m}px 0 {5 if small else 6}px">'
        f'<h2 style="margin: 0; font-size: 14px; font-weight: 700">{t}</h2>'
        f'{f"<span style=\"{SMALL}; {MUT}\">{extra}</span>" if extra else ""}</div>'
    )

# ------------------------------------------------ 1. InviteWalk (+ Dark, + Small)
INVITE_STEPS = [
 "Who it is for",
 "What they get",
 "Send the text",
 "They arrived",
 "Compare six digits",
 "First things go over",
]

def InviteWalk(small=False, mode="Light", ask=False):
    from choices_more import invite
    """Guided way 'invite', Step 5 active: six digits on both sides, Yes that's them,
    Other digits failure action, invitation text & QR summary, and multi-person options."""
    p = Page()
    rail = _walk_rail(
        p, "Invite somebody", INVITE_STEPS,
        ["said", "checked", "said", "checked", "current", "todo"],
        current_idx=4,
        foot_note="Works once, good for 1 day. Nothing is sent until you confirm the six digits.",
        small=small,
    )

    top_row = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: {8 if small else 14}px">'
        f'<div style="min-width: 0">'
        f'<div style="display: flex; align-items: center; gap: 7px; margin-bottom: 2px; {SMALL}">'
        f'<span style="{B}; color: var(--acc)">Step 5 of 6</span>'
        f'<span aria-hidden="true" style="{MUT}">·</span>'
        f'<span style="{MUT}">Invitation for Nora · Own Nonlinear</span></div>'
        f'<h1 style="margin: 0; font-size: {19 if small else 24}px; line-height: 1.2; font-weight: 700; display: inline-flex; align-items: center; gap: 4px">Compare these six digits by voice{info("Six digits")}</h1>'
        f'<p style="margin: {3 if small else 5}px 0 0; font-size: {13 if small else 15}px; line-height: 1.45; max-width: 72ch; text-wrap: pretty">'
        f'Nora pasted your invitation. Read these six digits aloud together before pressing yes.</p>'
        f'</div>'
        f'<button style="{SEC}; flex: none; height: {28 if small else 32}px; padding: 0 {10 if small else 12}px; {SMALL if small else ""}; margin-top: {2 if small else 16}px">I know how this works</button>'
        f'</div>'
    )

    # Hero card: six digits + Yes / Numbers differ
    dig_size = 44 if small else 58
    dig_pad = "14px 0" if small else "22px 0"
    who_arrived = (
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'{pic(p, "Nora", 28 if small else 34)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.32">'
        f'<strong style="font-size: {14 if small else 15}px">Nora’s Mac answered</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Own Nonlinear · Only what I pick · Takes 0.05% to 0.8% of a free day</span></div>'
        f'{pill("Waiting for your yes", "acc")}</div>'
    )
    digit_box = (
        f'<div style="margin: {10 if small else 14}px 0; padding: {dig_pad}; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--well); --ko: var(--well)">{digits(dig_size, 18 if small else 24)}</div>'
    )
    hero_acts = (
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 9px">'
        f'<button style="{PRIM}; height: {32 if small else 36}px; padding: 0 {14 if small else 18}px">{p.ic("check", 15)}Yes, that’s them</button>'
        f'<button style="{SEC}; height: {32 if small else 36}px; color: var(--stuck)">Numbers differ, end invitation</button>'
        f'<span style="flex: 1"></span>'
        f'<span style="{SMALL}; {MUT}">Nothing leaves your Mac before your press.</span></div>'
    )
    other_digits = (
        "" if small else
        f'<div role="note" style="margin-top: 12px; padding: 9px 12px; border-radius: 8px; background: var(--well); --ko: var(--well); '
        f'display: flex; align-items: center; gap: 9px; {SMALL}; line-height: 1.4">'
        f'{p.ic("flag", 15, "color: var(--stuck)")}'
        f'<span><strong>Other digits?</strong> Somebody else has the invitation text. End this invitation and make a new one.</span></div>'
    )
    hero_card = (
        f'<section aria-label="Compare six digits" style="padding: {"12px 14px 13px" if small else "16px 18px 17px"}; '
        f'border: 1.5px solid var(--acc); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{who_arrived}{digit_box}{hero_acts}{other_digits}</section>'
    )

    # Below hero: invitation text & QR summary + other invitations (waiting & ended)
    if small:
        lower = (
            f'<div style="margin-top: 9px; padding: 9px 12px; border: 1px solid var(--line); border-radius: 10px; '
            f'background: var(--card); --ko: var(--card); display: flex; align-items: center; gap: 10px; {SMALL}">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.38"><strong>What Nora gets:</strong> Only what I pick (0 shared yet) · '
            f'<strong>Invitation text:</strong> Good until tomorrow, 2:45 PM</span>'
            f'<button style="{SEC}; height: 28px; padding: 0 9px; {SMALL}">Copy text</button></div>'
        )
    else:
        qr_box = f'<div style="flex: none; padding: 7px; border: 1px solid var(--line); border-radius: 9px; background: #FFFFFF">{code(78, 19)}</div>'
        inv_text = (
            f'<section aria-label="Invitation sent" style="flex: 1.15; min-width: 0; padding: 13px 15px; '
            f'border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); display: flex; gap: 13px; align-items: center">'
            f'{qr_box}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
            f'<h2 style="margin: 0 0 3px; font-size: 14px; font-weight: 700">Invitation text (step 3)</h2>'
            f'<p style="margin: 0; {SMALL}; {MUT}; text-wrap: pretty">Works once · Good until December 17, 2:45 PM. Nonlinear sends nothing by itself.</p>'
            f'<div style="display: flex; gap: 7px; margin-top: 8px">'
            f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Copy text</button>'
            f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Copy as picture</button>'
            f'</div></div></section>'
        )
        def st_row(first, who, meta, badge_html):
            return (
                f'<li style="display: flex; align-items: center; gap: 8px; padding: 7px 12px{"" if first else "; border-top: 1px solid var(--line)"}; {SMALL}">'
                f'<span style="flex: 1; min-width: 0; line-height: 1.32"><strong style="display: block">{who}</strong>'
                f'<span style="{MUT}">{meta}</span></span>{badge_html}</li>'
            )
        others = (
            f'<section aria-label="Other invitations" style="flex: 0.95; min-width: 0; border: 1px solid var(--line); '
            f'border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
            f'<div style="padding: 7px 12px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; font-weight: 700">Open and ended invitations</div>'
            f'<ul style="{UL}">'
            f'{st_row(True, "Design workshop (2 of 25 arrived)", "Needs your yes · Good until Dec 23", pill("Waiting", "well"))}'
            f'{st_row(False, "Hana (1 of 1)", "Ended on December 14 after 1 day", f"<span style=\"{MUT}\">Ended</span>")}'
            f'</ul></section>'
        )
        lower = f'<div style="display: flex; gap: 13px; margin-top: 14px">{inv_text}{others}</div>'

    more = (
        f'<div style="margin-top: {9 if small else 13}px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{_fold_pad(p, "More options", 3, "How many people (1 to No limit), how long (1 day to No end), and “Needs my yes” (On).", pad=12 if small else 16, small=small)}</div>'
    )

    wide = 720 if small else 840
    pad = "12px 16px 0" if small else "24px 36px 0"
    foot = walk_footer(
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<a href="PeopleAllowance.dc.html" style="{SEC}; height: {30 if small else 34}px">Later</a>'
        f'<button style="{QUIET}; height: {30 if small else 34}px">Back</button></div>',
        "Each person has their own Nonlinear and hosts for themselves.",
        f'<a href="InviteAsk.dc.html" style="{SEC}; height: {30 if small else 34}px">Ask an agent</a>',
        wide=wide, small=small,
    )
    return page(
        "Inviting somebody with the six digits",
        p,
        walk_shell(rail, top_row + hero_card + lower + more, foot, wide=wide, pad=pad, small=small) + (invite(p) if ask else ""),
        small, mode=mode,
    )

# ------------------------------------------------ 2. TakeInvitation
TAKE_STEPS = [
 "Paste the text",
 "Check the address",
 "What they see of you",
 "Compare six digits",
 "Wait for their yes",
 "Open first thing",
]

def TakeInvitation(ask=False):
    from choices_more import invite
    """Guided way 'take-invitation': pasted invitation, whole address before calling,
    private-address 'Use it anyway' warning, username taken + team prefix clash, and six digits."""
    p = Page()
    rail = _walk_rail(
        p, "Take an invitation", TAKE_STEPS,
        ["checked", "checked", "current", "todo", "todo", "todo"],
        current_idx=2,
        foot_note="Your Nonlinear loads no web page or program from another person’s home, only sealed messages.",
    )

    top_row = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 13px">'
        f'<div style="min-width: 0">'
        f'<div style="display: flex; align-items: center; gap: 7px; margin-bottom: 2px; {SMALL}">'
        f'<span style="{B}; color: var(--acc)">Step 3 of 6</span>'
        f'<span aria-hidden="true" style="{MUT}">·</span>'
        f'<span style="{MUT}">Invitation from Nora · Claims and status (Can suggest)</span></div>'
        f'<h1 style="margin: 0; font-size: 23px; line-height: 1.2; font-weight: 700">Check who you join, and what Nora sees</h1>'
        f'<p style="margin: 4px 0 0; font-size: 14px; line-height: 1.45; max-width: 70ch; {MUT}; text-wrap: pretty">'
        f'Nothing connects before you press. Nora’s Mac learns your internet address and when Nonlinear is on, and sees what you write in their shared things.</p>'
        f'</div>'
        f'<button style="{SEC}; flex: none; margin-top: 14px">I know how this works</button></div>'
    )

    # Checked address bar (step 2 summary) + private address "Use it anyway" state right beside it
    addr_ok = (
        f'<div style="flex: 1; min-width: 0; padding: 11px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 7px; margin-bottom: 5px">'
        f'{p.st("done", 16)}<strong style="font-size: 14px">Address checked (step 2)</strong>'
        f'<span style="margin-left: auto; {SMALL}; color: var(--done); font-weight: 600">Locked</span></div>'
        f'<div style="padding: 6px 9px; border-radius: 7px; background: var(--well); --ko: var(--well); {MONO}; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{NORA_ADDR}</div>'
        f'<p style="margin: 6px 0 0; {SMALL}; {MUT}; line-height: 1.4">No forwarding. Only sealed bundles travel to and from this address.</p></div>'
    )
    addr_priv = (
        f'<div role="note" style="flex: 1; min-width: 0; padding: 11px 14px; border: 1.5px solid var(--prog); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 7px; margin-bottom: 5px">'
        f'{p.ic("away", 16, "color: var(--prog)")}<strong style="font-size: 14px">Or, if an address is private or unlocked</strong></div>'
        f'<div style="padding: 5px 9px; border-radius: 7px; background: var(--well); --ko: var(--well); {MONO}; font-size: 13px">{PRIV_ADDR}</div>'
        f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 7px">'
        f'<span style="flex: 1; {SMALL}; {MUT}; line-height: 1.35">Only as safe as your network. Anybody on the way can see that you ask.</span>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Use it anyway</button></div></div>'
    )
    addr_row = f'<div style="display: flex; gap: 12px; margin-bottom: 13px">{addr_ok}{addr_priv}</div>'

    # Step 3 main card: what Nora sees of you + username taken + team prefix clash
    user_box = (
        f'<div style="display: flex; align-items: center; gap: 9px; padding: 9px 12px; border: 1px solid var(--prog); border-radius: 8px; background: var(--well); --ko: var(--well)">'
        f'{p.ic("away", 17, "color: var(--prog)")}'
        f'<div style="flex: 1; min-width: 0; {SMALL}; line-height: 1.38">'
        f'<strong>@fred is already taken at Nora’s home.</strong> Pick another username for Nora’s home only. Your own profile stays @fred.</div>'
        f'<div role="textbox" aria-label="Username at Nora’s home" style="flex: none; width: 158px; height: 30px; box-sizing: border-box; padding: 4px 10px; '
        f'border: 1.5px solid var(--acc); border-radius: 7px; background: var(--card); --ko: var(--card); line-height: 20px"><span style="{MUT}">@</span>fred-home{CARET}</div></div>'
    )
    prefix_box = (
        f'<div style="display: flex; align-items: center; gap: 9px; padding: 9px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--well); --ko: var(--well)">'
        f'{p.ic("pr", 17, MUT)}'
        f'<div style="flex: 1; min-width: 0; {SMALL}; line-height: 1.38">'
        f'<strong>You both use NON</strong> for issue numbers. A branch called <span style="{MONO}">non-14</span> could mean either home.</div>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Change my letters…</button></div>'
    )
    profile_card = (
        f'<section aria-label="What Nora sees of you" style="padding: 14px 16px; border: 1.5px solid var(--acc); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); display: flex; flex-direction: column; gap: 10px">'
        f'<div style="display: flex; align-items: center; gap: 11px">'
        f'{p.av("Fred", 38)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.35">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">What Nora’s home sees of you at first</h2>'
        f'<span style="{SMALL}; {MUT}">Picture, name (Captain) and username. Everything else stays Only me until you turn it on.</span></div>'
        f'<a href="ProfileMine.dc.html" style="{LINK}; {SMALL}">Edit profile…</a></div>'
        f'{user_box}{prefix_box}</section>'
    )

    # Next step preview: six digits waiting on Nora's yes
    digits_next = (
        f'<section aria-label="Next step: six digits" style="margin-top: 13px; padding: 12px 16px; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--well); --ko: var(--well); display: flex; align-items: center; gap: 18px">'
        f'<div style="flex: none; padding: 9px 18px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">{digits(28, 12)}</div>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<strong style="font-size: 14px">Next (steps 4 and 5): compare these six digits with Nora by voice</strong>'
        f'<span style="display: flex; align-items: center; gap: 7px; margin-top: 3px; {SMALL}; {MUT}">{SPIN}'
        f'<span>Then wait for Nora’s yes on their Mac. If the numbers differ, press Stop here.</span></span></div>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}; color: var(--stuck)">Stop here</button></section>'
    )

    foot = walk_footer(
        f'<a href="SharedWithMe.dc.html" style="{SEC}; height: 34px">Cancel</a>',
        "Nothing is added to your own board, search, briefs or backups.",
        f'<div style="display: flex; gap: 8px"><a href="TakeInvitationAsk.dc.html" style="{SEC}; height: 34px">Ask an agent</a>'
        f'<button style="{PRIM}; height: 34px; padding: 0 16px">Continue to step 4</button></div>',
        wide=860,
    )
    return page(
        "Taking an invitation",
        p,
        walk_shell(rail, top_row + addr_row + profile_card + digits_next, foot, wide=860, pad="24px 36px 0") + (invite(p, True) if ask else ""),
    )

# ------------------------------------------------ 3. LeaveWalk (Leave this + Sharing ended)
LEAVE_STEPS = [
 "What still waits",
 "Give back issues and checks",
 "Keep a copy",
 "Leave",
 "Copy cleared",
]

def LeaveWalk():
    """Guided way 'leave' (Step 1: 3 changes wait while Tomas's Mac sleeps), preview of steps 2 to 5,
    and a calm 'Sharing ended' notice showing that one's own words stay."""
    p = Page()
    rail = _walk_rail(
        p, "Leave Tomas’s home", LEAVE_STEPS,
        ["waiting", "todo", "todo", "todo", "todo"],
        current_idx=0,
        foot_note="This walk takes a connection away cleanly. Your own comments and edits stay in your history.",
    )

    top_row = (
        f'<div style="margin-bottom: 14px">'
        f'<div style="display: flex; align-items: center; gap: 7px; margin-bottom: 3px; {SMALL}">'
        f'<span style="{B}; color: var(--acc)">Step 1 of 5</span>'
        f'<span aria-hidden="true" style="{MUT}">·</span>'
        f'<span style="{MUT}">Tomas’s Mac sleeps (last awake last night, 9:40 PM)</span></div>'
        f'<h1 style="margin: 0; font-size: 23px; line-height: 1.2; font-weight: 700">3 changes still wait for Tomas’s Mac</h1>'
        f'<p style="margin: 4px 0 0; font-size: 14px; line-height: 1.48; max-width: 72ch; {MUT}; text-wrap: pretty">'
        f'If you leave now, these 3 changes won’t reach Tomas’s board. Your own words stay on your Mac either way.</p></div>'
    )

    waits = [
        ("comment", "Your comment on NON-14", "“Tested 200 simultaneous claims while saving; zero double wins.”", "Last night, 9:52 PM"),
        ("docs", "Your edit on Claim retry notes", "Paragraph 2: added the 30-minute timeout note", "Last night, 9:58 PM"),
        ("check", "Your check note on NON-24", "Marked as needing one more look on Safari", "Last night, 10:04 PM"),
    ]
    w_rows = [
        f'<li style="display: flex; align-items: center; gap: 11px; padding: 9px 14px{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
        f'{p.ic(ic, 17, "color: var(--prog)")}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.35"><strong style="display: block; font-size: 14px">{t}</strong>'
        f'<span style="display: block; {SMALL}; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{sub}</span></span>'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">{when}</span></li>'
        for i, (ic, t, sub, when) in enumerate(waits)
    ]
    wait_card = (
        f'<section aria-label="Changes still waiting" style="border: 1.5px solid var(--prog); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 9px; padding: 10px 14px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'{p.ic("moon", 16, "color: var(--prog)")}<strong style="font-size: 14px">Waiting for Tomas’s Mac to wake up</strong>'
        f'<span style="margin-left: auto">{prog_pill("3 waiting")}</span></div>'
        f'<ul style="{UL}">{"".join(w_rows)}</ul>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 9px; padding: 11px 14px; border-top: 1px solid var(--line)">'
        f'<button style="{PRIM}; height: 32px">Wait until Tomas’s Mac wakes</button>'
        f'<button style="{SEC}; height: 32px; color: var(--stuck)">Leave without these 3</button>'
        f'<span style="margin-left: auto; {SMALL}; {MUT}">Waiting keeps this walk open.</span></div></section>'
    )

    # Preview of what steps 2 to 5 will do
    def next_row(first, num, heading, detail, right_h=""):
        return (
            f'<li style="display: flex; align-items: center; gap: 11px; padding: 9px 14px{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'{badge_num(num)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35"><strong style="font-size: 14px">{heading}</strong>'
            f'<span style="display: block; {SMALL}; {MUT}">{detail}</span></span>{right_h}</li>'
        )
    steps_next = (
        f'<div style="margin-top: 14px">'
        + card([
            next_row(True, 2, "Give back 2 issues and 1 check", "NON-14, NON-24 and the pending check go back to Tomas when their Mac wakes."),
            next_row(False, 3, "Keep a copy as it is today", "Tomas allowed keeping a copy of Claims and status. Pages without that tick can’t be kept.",
                     f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Keep a copy…</button>'),
            next_row(False, 4, "Tell Tomas’s home and stop syncing", "Works even without internet: nothing is sent or taken from that press on."),
            next_row(False, 5, "Clear Tomas’s copy from this Mac", "Removes all 7 shared things from this Mac. Your own words stay."),
        ], "What the next steps do")
        + '</div>'
    )

    # Calm note for when the other side ended sharing first
    ended_note = (
        f'<section aria-label="When the other person ends sharing" style="margin-top: 14px; padding: 12px 15px; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--well); --ko: var(--well); display: flex; align-items: center; gap: 12px">'
        f'{p.ic("check", 18, "color: var(--done)")}'
        f'<div style="flex: 1; min-width: 0; {SMALL}; line-height: 1.44">'
        f'<strong>If Tomas ends sharing first:</strong> their copy clears automatically at next contact, and Nonlinear opens steps 3 and 5 so you can keep an allowed copy. '
        f'<strong>Your 4 comments and 2 page edits stay in your own history.</strong></div>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">See my words</button></section>'
    )

    foot = walk_footer(
        f'<a href="SharedWithMe.dc.html" style="{SEC}; height: 34px">Back to Shared with me</a>',
        "Nothing of yours is ever deleted when leaving.",
        f'<button style="{SEC}; height: 34px">Look again</button>',
        wide=850,
    )
    return page(
        "Leaving a shared home",
        p,
        walk_shell(rail, top_row + wait_card + steps_next + ended_note, foot, wide=850, pad="24px 36px 0"),
    )

# ------------------------------------------------ 4. SharedWithMe (+ Dark, + Small)
# 5 homes, 30 things total: 11 + 7 + 5 + 4 + 3 = 30.
HOMES = [
 ("Nora", "Awake now", False, False, 11, "1 project, 7 pages, 2 canvases, 1 chat", [
  ("docs", "How claims work", "Page · You both changed paragraph 2", "Can write", "2 versions", "SharedPageChat.dc.html"),
  (wave("--rev", 17), "Phone app", "Project with its room · 9 open issues", "Can suggest", "Up to date", "SharedIssue.dc.html"),
  ("comment", "Merino, double claims", "Conversation · Up to now (14 messages)", "Can read", "Go on from here", "SharedPageChat.dc.html"),
 ]),
 ("Tomas", "Asleep · as of last night, 9:40 PM", True, False, 7, "1 project, 5 pages, 1 canvas · 3 changes waiting", [
  (wave("--prog", 17), "Claims and status", "Project with its room · NON-14 waiting, and 2 more changes", "Can write", "Waits for Tomas", "SharedIssue.dc.html"),
 ]),
 ("Ines", "Awake now", False, False, 5, "3 pages, 2 canvases · Look and feel icons", "Can suggest", []),
 ("Ravi", "Awake now", False, False, 4, "4 files · Release checklist and test runs", "Can read", []),
 ("Emeka", "Hasn’t answered since November 16 (30 days)", False, True, 3, "1 project, 2 pages · Copy allowed", "Can read", []),
]
assert sum(h[4] for h in HOMES) == 30 and len(HOMES) == 5

def SharedWithMe(small=False, mode="Light"):
    """Shared with me: 5 homes, 30 things, Nora awake, Tomas asleep (as of 9:40 PM),
    and Emeka silent for 30 days with 'Make it yours' where the home allowed keeping."""
    p = Page()
    head_r = (
        f'<div style="display: flex; align-items: center; gap: 8px">'
        f'{"" if small else find("Find in what others share", 220)}'
        f'<a href="TakeInvitation.dc.html" style="{PRIM}; {"height: 30px; padding: 0 11px; " + SMALL if small else ""}">{p.ic("plus", 15)}Take an invitation…</a></div>'
    )
    bar_ = top(
        "Shared with me",
        "5 homes · 30 things" if small else "5 homes, 30 things. Kept in its own file, apart from your board, search, briefs and backups.",
        head_r,
    )
    if small:
        bar_ = bar_.replace("padding: 12px 18px", "padding: 9px 14px")

    def item_row(first, ic, name, sub, right_t, status_t, href):
        lead = ic if ic.startswith("<svg") else p.ic(ic, 17, MUT)
        return (
            f'<li style="{"" if first else "border-top: 1px solid var(--line)"}">'
            f'<a href="{href}" style="display: flex; align-items: center; gap: 10px; min-height: {36 if small else 42}px; padding: {4 if small else 5}px {12 if small else 16}px">'
            f'{lead}<span style="flex: 1; min-width: 0; line-height: 1.32"><strong style="font-size: 14px">{name}</strong>'
            f'<span style="display: block; {SMALL}; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{sub}</span></span>'
            f'<span style="{SMALL}; {MUT}; white-space: nowrap">{right_t}</span>'
            f'{"" if small else f"<span style=\"width: 112px; text-align: right; {SMALL}; font-weight: 600; color: var(--acc); white-space: nowrap\">{status_t}</span>"}'
            f'{far(p)}</a></li>'
        )

    def home_card(who, state_t, asleep, silent, total, summary_t, items, right_short=""):
        if asleep:
            st_html = f'<span style="display: inline-flex; align-items: center; gap: 5px; {SMALL}; font-weight: 600; color: var(--prog)">{p.ic("moon", 14)}{state_t}</span>'
            border = "border: 1px solid var(--prog)"
        elif silent:
            st_html = f'<span style="display: inline-flex; align-items: center; gap: 5px; {SMALL}; font-weight: 600; color: var(--prog)">{p.ic("away", 14)}{state_t}</span>'
            border = "border: 1px solid var(--line)"
        else:
            st_html = f'<span style="display: inline-flex; align-items: center; gap: 5px; {SMALL}; {MUT}">{p.st("done", 14)}{state_t}</span>'
            border = "border: 1px solid var(--line)"

        right_act = (
            f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Make it yours…</button>'
            if silent else
            f'<a href="LeaveWalk.dc.html" style="{QUIET}; height: 28px; padding: 0 8px; {SMALL}">Leave…</a>'
            if (asleep or who == "Nora") else
            f'<span style="{SMALL}; {MUT}; white-space: nowrap">{right_short} · {total} things</span>'
        )
        hdr = (
            f'<div style="display: flex; align-items: center; gap: 11px; padding: {"8px 12px" if small else "10px 14px 10px 16px"}; '
            f'background: var({"--well" if items else "--card"}); --ko: var({"--well" if items else "--card"})'
            f'{"; border-bottom: 1px solid var(--line)" if items else ""}">'
            f'{pic(p, who, 26 if small else 30)}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.32">'
            f'<div style="display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 10px">'
            f'<span style="font-size: 15px; font-weight: 700">{who}</span>'
            f'<span style="{SMALL}; {MUT}">{total} things</span>{st_html}</div>'
            f'<span style="display: block; {SMALL}; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{summary_t}</span>'
            f'</div>{right_act}</div>'
        )
        body_ul = f'<ul style="{UL}">{"".join(item_row(i == 0, *it) for i, it in enumerate(items))}</ul>' if items else ""
        return f'<section aria-label="From {who}" style="{border}; border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{hdr}{body_ul}</section>'

    cards = [
        home_card("Nora", "Awake now", False, False, 11, "1 project, 7 pages, 2 canvases, 1 chat · My agents may read: Off", HOMES[0][6][:2 if small else 3]),
        home_card("Tomas", "Asleep · as of last night, 9:40 PM", True, False, 7, "1 project, 5 pages, 1 canvas · 3 changes wait until Tomas’s Mac wakes", HOMES[1][6]),
        home_card("Ines", "Awake now", False, False, 5, "3 pages, 2 canvases · Look and feel icons", [], "Can suggest"),
        home_card("Ravi", "Awake now", False, False, 4, "4 files · Release checklist and test runs", [], "Can read"),
        home_card("Emeka", "Silent for 30 days (since November 16)", False, True, 3, "1 project, 2 pages · Emeka allowed keeping a copy", []),
    ]
    foot = (
        "" if small else
        f'<p style="margin: 2px 2px 0; {SMALL}; {MUT}; line-height: 1.4">'
        f'What you write stays in your history even if sharing ends. A home that sleeps shows its last state until it wakes.</p>'
    )
    inner = f'<div style="display: flex; flex-direction: column; gap: {8 if small else 11}px">{"".join(cards)}{foot}</div>'
    body = column(inner, small, wide=700 if small else 900, pad=16)
    if small:
        body = body.replace("padding: 16px 24px 0", "padding: 9px 14px 0")
    return page("Shared with me", p, _shared_side(p, "shared", small) + main(bar_ + body), small, mode=mode)

# ------------------------------------------------ 5. SharedWithMeEmpty
def SharedWithMeEmpty():
    """Shared with me when nobody has shared anything yet."""
    p = Page()
    bar_ = top("Shared with me", "What other people share from their own Nonlinear.", "")
    points = [
        ("home", "Kept apart from your own board", "Shared things live in their own file and never appear in your lists, search, briefs or backups."),
        ("seal", "You check the address and six digits first", "Your Nonlinear loads no web page or program from another person’s home, only sealed messages."),
        ("person", "Your own agents read nothing here by default", "Turn on “My agents may read” only for a shared thing you choose."),
    ]
    rows = "".join(
        f'<li style="display: flex; align-items: flex-start; gap: 12px; padding: 11px 16px{"" if i == 0 else "; border-top: 1px solid var(--line)"}; line-height: 1.45">'
        f'<span style="display: flex; padding-top: 2px; color: var(--acc)">{p.ic(ic, 18)}</span>'
        f'<div><strong style="display: block; font-size: 14px">{h}</strong>'
        f'<span style="{SMALL}; {MUT}">{d}</span></div></li>'
        for i, (ic, h, d) in enumerate(points)
    )
    box = (
        f'<div style="flex: 1; min-height: 0; display: grid; place-items: center; padding: 0 32px">'
        f'<div style="width: 560px; max-width: 100%">'
        f'<span style="display: flex; margin-bottom: 12px; color: var(--acc)">{p.ic("home", 34)}</span>'
        f'<h2 style="margin: 0; font-size: 23px; line-height: 1.25; font-weight: 700">Nothing shared with you yet</h2>'
        f'<p style="margin: 7px 0 18px; font-size: 15px; line-height: 1.5; {MUT}; text-wrap: pretty">'
        f'When somebody with a Nonlinear invites you, paste their invitation text here. What they share appears under their name, beside your own work.</p>'
        f'<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 22px">'
        f'<a href="TakeInvitation.dc.html" style="{PRIM}; height: 36px; padding: 0 16px">{p.ic("plus", 16)}Take an invitation…</a>'
        f'<a href="InviteWalk.dc.html" style="{SEC}; height: 36px; padding: 0 14px">Invite somebody to yours…</a></div>'
        f'{card([rows], "How Shared with me works")}'
        f'</div></div>'
    )
    return page("Shared with me, empty", p, _shared_side(p, "shared", count="") + main(bar_ + box))

# ------------------------------------------------ 6. SharedIssue
def SharedIssue():
    """An open shared issue from Tomas: persistent head with name & asleep time,
    a change that waits, a change that was refused (keeping your words), both values on Priority,
    'Somebody is at it' without claim/agent buttons, and a linked outside issue one can't open."""
    p = Page()
    hdr = _shared_head(p, "Tomas", "NON-14 · Two agents can’t claim the same issue", "Can write", "Tomas’s Mac sleeps · as of last night, 9:40 PM", asleep=True)

    # 1. Both values changed on Priority (compact banner right above issue body)
    both_bar = (
        f'<section aria-label="Priority changed on both sides" style="padding: 11px 14px; border: 1.5px solid var(--acc); '
        f'border-radius: 10px; background: var(--soft); --ko: var(--soft); display: flex; align-items: center; gap: 12px">'
        f'{p.pri("high", 18)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<strong style="font-size: 14px">Priority moved on while Tomas’s Mac slept.</strong> '
        f'<span style="{SMALL}">Tomas set <strong>High</strong> at 9:36 PM; you picked <strong>Urgent</strong>.</span></div>'
        f'<button style="{SEC}; height: 30px; padding: 0 10px; {SMALL}">Keep High</button>'
        f'<button style="{SEC}; height: 30px; padding: 0 10px; {SMALL}">Send Urgent</button></section>'
    )

    # 2. Refused change (kept your words)
    refused_bar = (
        f'<section role="status" aria-label="Change refused" style="padding: 11px 14px; border: 1px solid var(--stuck); '
        f'border-radius: 10px; background: var(--card); --ko: var(--card); display: flex; align-items: flex-start; gap: 11px">'
        f'{p.st("stuck", 18)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
        f'<strong style="font-size: 14px; color: var(--stuck)">Couldn’t move NON-14 to Done</strong>'
        f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">Tomas’s team rule says this issue needs a check first. Moved to Needs a check instead; your note was kept.</p></div>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Dismiss</button></section>'
    )

    # Issue title + description + Done means
    body_text = (
        f'<div><h2 style="margin: 0 0 6px; font-size: 22px; line-height: 1.22; font-weight: 700">{ISS[14][2]}</h2>'
        f'<p style="margin: 0; max-width: 68ch; font-size: 15px; line-height: 1.5">{TEXT}</p></div>'
    )
    means = (
        f'<section>{ihead("Done means", "2 of 3")}'
        f'{iul([meansline(p, True, "The second agent is refused, with the owner’s name", "Shown by an agent of Tomas, 9:18 PM"), meansline(p, True, "A claim stays when the app closes halfway", "Shown by an agent of Tomas, 9:22 PM"), meansline(p, False, "200 simultaneous claims end with exactly one winner", "Not shown yet")])}</section>'
    )

    # 3. Comment waiting for Tomas's Mac
    waiting_cmt = (
        f'<section aria-label="Comments">'
        f'{ihead("Comments", "2")}'
        f'<ul style="{UL}; margin-top: 8px; display: flex; flex-direction: column; gap: 9px">'
        f'<li style="display: flex; gap: 10px; padding: 10px 13px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">'
        f'{pic(p, "Tomas", 24)}<div style="flex: 1; min-width: 0; line-height: 1.45">'
        f'<div style="display: flex; gap: 8px; {SMALL}"><strong>Tomas</strong><span style="{MUT}">Last night, 9:32 PM</span></div>'
        f'<p style="margin: 2px 0 0; font-size: 14px">Check the retry path when the second claim arrives while the database is saving.</p></div></li>'
        f'<li style="display: flex; gap: 10px; padding: 10px 13px; border: 1px dashed var(--prog); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'{p.av("Fred", 24)}<div style="flex: 1; min-width: 0; line-height: 1.45">'
        f'<div style="display: flex; align-items: center; gap: 8px; {SMALL}"><strong>You</strong>'
        f'<span style="display: inline-flex; align-items: center; gap: 5px; font-weight: 600; color: var(--prog)">{p.ic("away", 14)}Waiting for Tomas’s Mac</span>'
        f'<span style="margin-left: auto; {MUT}">Last night, 9:52 PM</span></div>'
        f'<p style="margin: 2px 0 0; font-size: 14px">Tested 200 simultaneous claims while saving; zero double wins. Kept on this Mac until Tomas’s Mac wakes.</p></div></li>'
        f'</ul></section>'
    )

    left = (
        f'<article style="flex: 1; min-width: 0; box-sizing: border-box; padding: 18px 30px; overflow: hidden; '
        f'display: flex; flex-direction: column; gap: 14px">{both_bar}{refused_bar}{body_text}{means}{waiting_cmt}</article>'
    )

    # Right sidebar: Somebody is at it (no Claim / no hand to my agents), properties, and outside link one can't open
    at_it = (
        f'<section style="padding: 12px 14px; border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'{p.ic("person", 22, MUT)}'
        f'<div style="min-width: 0; line-height: 1.35"><h3 style="margin: 0; font-size: 14px; font-weight: 700">Somebody is at it</h3>'
        f'<span style="{SMALL}; {MUT}">Tomas’s choice shows no agent names.</span></div></div>'
        f'<div style="margin-top: 10px; display: flex; gap: 7px">'
        f'<button style="{SEC}; height: 30px; padding: 0 10px; {SMALL}">I’m on it</button></div>'
        f'<p style="margin: 8px 0 0; {SMALL}; line-height: 1.4; {MUT}">You can’t claim this or hand it to your own agents. Ask in a comment if Tomas’s agent should take it.</p></section>'
    )
    props = (
        f'<dl style="margin: 0; display: flex; flex-direction: column; gap: 2px">'
        f'{prop("Status", value(p.st("merged", 16) + "Needs a check"))}'
        f'{prop("Priority", value(p.pri("high", 15) + "High (2 values)"))}'
        f'{prop("Owner", value(pic(p, "Tomas", 18) + "Tomas"))}'
        f'{prop("Due", value(p.ic("calendar", 15, MUT) + "December 23"))}'
        f'{prop("Project", value(wave("--prog", 15) + "Claims and status"))}'
        f'</dl>'
    )
    # Linked issue outside the share: "You can't open this one" + "Ask for it"
    cant = (
        f'<section aria-label="Outside this share" style="padding: 11px 13px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">'
        f'<span style="display: block; {SMALL}; {MUT}; margin-bottom: 5px">Related issue</span>'
        f'<div style="display: flex; align-items: center; gap: 8px">'
        f'{p.ic("blocked", 16, MUT)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.32"><strong style="font-size: 14px">NON-99</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Not available</span></div>'
        f'<button style="{SEC}; height: 28px; padding: 0 9px; {SMALL}">Ask for it</button></div>'
        f'<p style="margin: 6px 0 0; {SMALL}; {MUT}; line-height: 1.38">Ask Tomas for permission to read this issue.</p></section>'
    )
    aside = (
        f'<aside aria-label="About this shared issue" style="--ko: var(--panel); flex: 0 0 306px; box-sizing: border-box; '
        f'padding: 18px 18px; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 16px">'
        f'{at_it}{props}{cant}</aside>'
    )
    return page("A shared issue: waiting, refused, both changed", p, _shared_side(p) + main(hdr + f'<div style="flex: 1; min-height: 0; display: flex">{left}{aside}</div>'))

# ------------------------------------------------ 7. SharedPageChat (Shared page + Shared chat with Go on from here)
def SharedPageChat():
    """Two opened shared things from Nora (awake now) side by side:
    Left: Nora's shared page with 'You both changed this paragraph', 'My agents follow these rules', and canvas 'Try it'.
    Right: Nora's shared chat with clearly attributed messages and 'Go on from here'."""
    p = Page()

    # Left pane: Shared page from Nora
    p_hdr = (
        f'<div style="flex: none; padding: 9px 16px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well); '
        f'display: flex; align-items: center; gap: 9px; {SMALL}">'
        f'{pic(p, "Nora", 22)}<div style="flex: 1; min-width: 0; line-height: 1.3">'
        f'<strong>How claims work</strong> <span style="{MUT}">· From Nora · Can write</span><br>{page_edit("Nora", 10, "31 min ago")}</div>'
        f'<span style="display: inline-flex; align-items: center; gap: 5px; {MUT}; white-space: nowrap">{p.st("done", 14)}Awake now</span></div>'
    )
    def side_col(who_pic, label, sub, txt, left_b=False):
        return (
            f'<div style="flex: 1; min-width: 0; padding: 11px 13px 13px{"; border-left: 1px solid var(--line)" if left_b else ""}">'
            f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px">{who_pic}'
            f'<span style="line-height: 1.28"><strong style="font-size: 13px">{label}</strong>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></span></div>'
            f'<p style="margin: 0; font-size: 14px; line-height: 1.5">{txt}</p></div>'
        )
    both_para = (
        f'<section aria-label="You both changed this paragraph" style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="padding: 9px 14px; border-bottom: 1px solid var(--line); font-size: 14px; font-weight: 700">You both changed this paragraph</div>'
        f'<div style="display: flex">'
        f'{side_col(pic(p, "Nora", 24), "Nora’s stays at home", "Changed at 2:10 PM", f"A claim ends after {agents("30")} quiet minutes and hands off its notes.")}'
        f'{side_col(p.av("Fred", 24), "Yours lies beside it", "Sent while away, 2:12 PM", f"A claim ends after {agents("45")} quiet minutes. {agents("File saves reset the timer.")}", left_b=True)}'
        f'</div>'
        f'<div style="display: flex; align-items: center; gap: 7px; padding: 8px 14px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="flex: 1; {MUT}">Both are safe for Nora and you to see.</span>'
        f'<button style="{SEC}; height: 28px; padding: 0 9px; {SMALL}">Keep both</button>'
        f'<button style="{SEC}; height: 28px; padding: 0 9px; {SMALL}">Drop mine</button></div></section>'
    )
    after_para = (
        f'<div><h3 style="margin: 0 0 3px; font-size: 14px; font-weight: 700">When a claim ends</h3>'
        f'<p style="margin: 0; font-size: 14px; line-height: 1.5; {MUT}">When an agent finishes or stops, the claim clears right away and its notes stay on the issue for whoever comes next.</p></div>'
    )
    rules_card = (
        f'<section aria-label="My agents follow these rules" style="padding: 12px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.35"><strong style="font-size: 14px">My agents follow Nora’s project rules</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Off at first. Their words then lead your agents, and your agents run on your Mac.</span></div>'
        f'<span style="margin-right: -6px">{flip(False, "My agents follow Nora’s project rules")}</span></div>'
        f'<div style="margin-top: 9px; padding: 9px 11px; border-radius: 8px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.45">'
        f'<strong>Nora’s rules (shown whole before you turn on):</strong> “Run the tests before opening a pull request. Never edit older database upgrade files.” '
        f'<span style="{MUT}">If Nora edits a rule, this asks you again.</span></div></section>'
    )
    try_card = (
        f'<section aria-label="Shared canvas screen" style="padding: 11px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); '
        f'display: flex; align-items: center; gap: 11px">'
        f'{p.ic("mock", 20, MUT)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.36"><strong style="font-size: 14px">Canvas screen: Lock screen prototype (picture only)</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">“Try it” is off. Turning it on runs a program that somebody else made, in a window without your key.</span></div>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Try it…</button></section>'
    )
    left_pane = (
        f'<section aria-label="Shared page from Nora" style="flex: 1.08; min-width: 0; display: flex; flex-direction: column; overflow: hidden">'
        f'{p_hdr}<div style="flex: 1; min-height: 0; padding: 15px 20px; display: flex; flex-direction: column; gap: 12px; overflow: hidden">'
        f'<p style="margin: 0; font-size: 15px; line-height: 1.52">A claim means one agent works on an issue at a time. The first agent to ask gets it, and any second agent is told who has it.</p>'
        f'{both_para}{after_para}{rules_card}{try_card}</div></section>'
    )

    # Right pane: Shared chat from Nora + Go on from here
    c_hdr = (
        f'<div style="flex: none; padding: 9px 16px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well); '
        f'display: flex; align-items: center; gap: 9px; {SMALL}">'
        f'{pic(p, "Nora", 22)}<div style="flex: 1; min-width: 0; line-height: 1.3">'
        f'<strong>Merino, double claims</strong> <span style="{MUT}">· From Nora · Can read · Up to now</span></div>'
        f'<span style="{MUT}; white-space: nowrap">14 messages</span></div>'
    )
    def chat_turn(av_h, speaker, role_t, when, body_t, tinted=False):
        bg = "background: var(--well); --ko: var(--well)" if tinted else "background: var(--card); --ko: var(--card)"
        return (
            f'<li style="display: flex; gap: 10px; padding: 9px 12px; border: 1px solid var(--line); border-radius: 9px; {bg}">'
            f'<span style="padding-top: 1px">{av_h}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.44">'
            f'<div style="display: flex; align-items: baseline; gap: 6px; {SMALL}">'
            f'<strong>{speaker}</strong>'
            f'{f"<span style=\"{MUT}\">· {role_t}</span>" if role_t else ""}'
            f'<span style="margin-left: auto; {MUT}">{when}</span></div>'
            f'<p style="margin: 2px 0 0; font-size: 13.5px">{body_t}</p></div></li>'
        )
    msgs = (
        f'<li style="text-align: center; {SMALL}; {MUT}; padding: 1px 0 2px">Showing the last 4 of 14 messages</li>'
        + chat_turn(pic(p, "Nora", 22), "Nora", "", "1:18 PM", "Can two agents both pass the first check if they arrive at the same moment?", tinted=True)
        + chat_turn(p.av("Merino", 22), "Merino", "Nora’s agent", "1:19 PM", "Yes, unless the database locks the claim in one step. That way the second agent sees the first claim right away.")
        + chat_turn(pic(p, "Nora", 22), "Nora", "", "1:21 PM", "Let’s keep the error message plain: name the agent that holds it.", tinted=True)
        + chat_turn(p.av("Merino", 22), "Merino", "Nora’s agent", "1:22 PM", "Done. The message now names the agent holding the claim and links back to the issue.")
    )

    # Go on from here card
    go_mode = (
        f'<div role="radiogroup" aria-label="How the new chat starts" style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 9px">'
        f'{purpose(True, "Only talks", "Answers questions on your account. Opens no files and runs nothing.")}'
        f'{purpose(False, "Works in a project", "Somebody else wrote its beginning, and your agent goes by it. Starts in the Mac frame.")}'
        f'</div>'
    )
    acct_row = (
        f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 10px">'
        f'<span style="{SMALL}; {B}; white-space: nowrap">Your account</span>'
        f'<button aria-haspopup="listbox" style="{SEC}; height: 30px; padding: 0 9px 0 11px; {SMALL}; font-weight: 500">'
        f'{p.ic("cloud", 14, MUT)}<span>Claude, account 1 · Opus 5.6</span>{DOWN(p, 11)}</button>'
        f'<span style="flex: 1"></span>'
        f'<button style="{PRIM}; height: 32px; padding: 0 13px">Start my own chat</button></div>'
    )
    go_on = (
        f'<section aria-label="Go on from here" style="margin: 0 16px 14px; padding: 13px 15px; border: 1.5px solid var(--acc); '
        f'border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 8px">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">Go on from here</h2>'
        f'<span style="{SMALL}; {MUT}">Runs on your own account and plan</span></div>'
        f'<p style="margin: 3px 0 0; {SMALL}; {MUT}; line-height: 1.4">Makes a new chat on your Mac with these 14 messages as its first message. Nora’s copy stays unchanged.</p>'
        f'{go_mode}{acct_row}</section>'
    )
    right_pane = (
        f'<section aria-label="Shared chat from Nora" style="flex: 0.96; min-width: 0; border-left: 1px solid var(--line); display: flex; flex-direction: column; overflow: hidden">'
        f'{c_hdr}<ol style="{UL}; flex: 1; min-height: 0; padding: 11px 16px 8px; display: flex; flex-direction: column; gap: 9px; overflow: hidden">{msgs}</ol>{go_on}</section>'
    )

    top_bar = top("Shared page and shared chat", "A shared page and a shared conversation from Nora, each kept apart from your own board.", f'<a href="SharedWithMe.dc.html" style="{SEC}">All shared (30)</a>')
    return page("Shared page and Go on from here", p, _shared_side(p) + main(top_bar + f'<div style="flex: 1; min-height: 0; display: flex">{left_pane}{right_pane}</div>'))

# ------------------------------------------------ 8. PeopleAllowance (25 people & free allowance)
def PeopleAllowance():
    """Preferences > People with 25 people, search, folded faces, free allowance meter,
    cost of 1 more person, used-up notice, Free vs Paid Cloudflare note, and folded More options."""
    p = Page()
    others = [e for e in EVERYBODY if e[0] != "Fred"]  # 24 others + 1 more = 25 people total with Fred (or 25 shared with)
    # Show 25 shared people clearly (the 24 others in EVERYBODY + 1 guest "Samir")
    all25 = [e[0] for e in others] + ["Samir"]
    assert len(all25) == 25

    # Free allowance card (money & capacity always in sight!)
    allow_card = (
        f'<section aria-label="Free allowance" style="padding: 13px 16px 14px; margin-bottom: 13px; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--card); --ko: var(--card); display: flex; flex-direction: column; gap: 9px">'
        f'<div style="display: flex; align-items: center; gap: 12px">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<div style="display: flex; align-items: center; gap: 3px"><h2 style="margin: 0; font-size: 15px; font-weight: 700">Today’s free allowance{info("Free allowance")}</h2>'
        f'<span style="margin-left: 8px">{pill("Cloudflare · Free plan", "well")}</span></div>'
        f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">25 people (5 write, 20 mostly read) and 2 phones · 27,756 of 100,000 rows · 15,274 of 100,000 requests</span></div>'
        f'<div style="flex: none; width: 170px; display: flex; flex-direction: column; align-items: flex-end; gap: 4px">'
        f'<span style="{SMALL}; {B}; {NUM}">28% of today used</span>{bar(28, "170px")}</div></div>'
        f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; padding-top: 9px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.42">'
        f'<div style="padding: 8px 11px; border-radius: 8px; background: var(--well); --ko: var(--well)">'
        f'<strong>Adding 1 more person</strong> takes about <strong>0.05%</strong> of a free day (mostly reads) to <strong>0.8%</strong> (writes all day). '
        f'Nonlinear refuses nobody.</div>'
        f'<div style="padding: 8px 11px; border-radius: 8px; background: var(--well); --ko: var(--well)">'
        f'<strong style="color: var(--prog)">If a free day is used up:</strong> phones and others wait until 7:00 PM (nothing is lost, nothing billed). '
        f'On a <strong>Paid</strong> Cloudflare plan, Cloudflare can bill you.</div>'
        f'</div></section>'
    )

    # Search + folded faces + count
    toolbar = (
        f'<div style="display: flex; align-items: center; gap: 11px; margin-bottom: 10px">'
        f'{find("Find among 25 people", 240)}'
        f'{_pic_row(p, ["Nora", "Tomas", "Ines", "Ravi", *all25[4:]], 24, 4)}'
        f'<span style="flex: 1"></span>'
        f'<a href="GroupShareAll.dc.html" style="{SEC}; height: 30px; padding: 0 10px; {SMALL}">Groups and “Share everything”</a></div>'
    )

    sample_rows = [
        ("Nora", "Gets 2 projects with their rooms, 14 pages and 3 canvases", "Own Nonlinear", "Here now"),
        ("Tomas", "Gets 1 project with its room, 9 pages and 1 canvas", "Own Nonlinear", "Last night"),
        ("Ines", "Gets 2 pages and 1 canvas (group: Design)", "Own Nonlinear", "Yesterday"),
        ("Ravi", "Gets 1 page · Not in Claims and status", "Own Nonlinear", "December 12"),
        ("Emeka", "Gets 1 project with its room · Can read", "Own Nonlinear", "Today, 9:14 AM"),
        ("Yuki", "Gets 1 conversation · Can read", "Web browser", "Monday"),
        ("Aiko", "Gets 1 project · Can suggest", "Own Nonlinear", "Today, 11:05 AM"),
    ]
    p_rows = [
        f'<li style="{"" if i == 0 else "border-top: 1px solid var(--line)"}">'
        f'<a href="Person.dc.html" style="display: flex; align-items: center; gap: 11px; min-height: 44px; padding: 4px 14px">'
        f'{pic(p, n, 26)}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.32"><strong style="font-size: 14px">{n}</strong> '
        f'<span style="{SMALL}; {MUT}">· {kind}</span>'
        f'<span style="display: block; {SMALL}; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{gets}</span></span>'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">{seen}</span>{far(p)}</a></li>'
        for i, (n, gets, kind, seen) in enumerate(sample_rows)
    ]
    p_rows.append(
        f'<li style="display: flex; align-items: center; justify-content: space-between; min-height: 32px; padding: 2px 14px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="{MUT}">And 18 more people in this list (Bruno through Samir)</span>'
        f'<button style="{LINK}; {SMALL}">Show all 25</button></li>'
    )

    # Folded More options with the numbers from the plan (never hidden when changed; all customizable with Other… / No limit)
    more = (
        f'<div style="margin-top: 11px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{_fold_pad(p, "More options", 5, "Day limit (200 changes, 20 files), pace (5 min), first whole (20 MB), access asks (5/day), profiles (5%).", pad=15)}</div>'
    )

    right = f'<a href="InviteWalk.dc.html" style="{PRIM}; height: 32px">{p.ic("plus", 15)}Invite somebody</a>'
    body = _prefs(p, "people", "People", column(allow_card + toolbar + card(p_rows, "25 people") + more, wide=880, pad=16), right=right)
    return page("25 people and the free allowance", p, body)

# ------------------------------------------------ 9. GroupShareAll (A group + Share everything with…)
def GroupShareAll():
    """Preferences > People: Group 'Design' detail and 'Share everything with…' (rooms notice,
    Conversations off, Repositories and agents stay Only me, and live count)."""
    p = Page()
    # Top card: Group "Design"
    members = [
        ("Nora", "Designs the phone app", "Own line: Can write (beats group)"),
        ("Ines", "Draws icons and marks", "Gets what Design gets"),
        ("Tomas", "Writes the guides", "Gets what Design gets"),
    ]
    m_rows = [
        f'<li style="display: flex; align-items: center; gap: 11px; min-height: 42px; padding: 4px 14px{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
        f'{pic(p, n, 26)}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.32"><strong style="font-size: 14px">{n}</strong> '
        f'<span style="{SMALL}; {MUT}">· {role}</span></span>'
        f'<span style="{SMALL}; {MUT}">{note}</span>'
        f'<button style="{QUIET}; height: 28px; padding: 0 8px; {SMALL}">Remove</button></li>'
        for i, (n, role, note) in enumerate(members)
    ]
    m_rows.append(adding(p, "Add somebody to Design"))
    group_sec = (
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 6px">'
        f'<div><h2 style="margin: 0; font-size: 15px; font-weight: 700">Group: Design (3 people)</h2>'
        f'<span style="{SMALL}; {MUT}">Share with Design as with one person. Whoever joins later gets the same. A person’s own line always beats their group.</span></div>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Rename…</button></div>'
        + card(m_rows, "Members of Design")
    )

    # Main focal section: "Share everything with…"
    ev_head = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 13px 16px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<span style="flex: 1; min-width: 0; line-height: 1.36"><h2 style="margin: 0; font-size: 15px; font-weight: 700">Share everything with…</h2>'
        f'<span style="display: block; {SMALL}; {MUT}">All projects and what is new in them, except anything marked “Only me” or “Not this one”.</span></span>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">{p.ic("plus", 14)}Add person or group</button></div>'
    )
    def ev_row(first, lead_h, name, right_v, conv_on, sub_note=""):
        return (
            f'<li style="padding: 10px 16px{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<div style="display: flex; align-items: center; gap: 12px">'
            f'{lead_h}<span style="flex: 1; min-width: 0; line-height: 1.32"><strong style="font-size: 14px">{name}</strong>'
            f'{f"<span style=\"display: block; {SMALL}; {MUT}\">{sub_note}</span>" if sub_note else ""}</span>'
            f'{rad(p, f"Right for {name}", right_v, "Can read", "Can suggest", "Can write", pad=9)}'
            f'<label style="display: inline-flex; align-items: center; gap: 7px; {SMALL}; font-weight: 500; white-space: nowrap; margin-left: 6px">'
            f'{realtick(p, conv_on, f"Chats too for {name}", 16)}Chats, too</label></div></li>'
        )
    ev_rows = [
        ev_head,
        ev_row(True, _pic_row(p, ["Nora", "Ines", "Tomas"], 22, 3), "Design (group, 3 people)", "Can suggest", False, "Applies to all 4 projects, including new ones"),
        ev_row(False, pic(p, "Ravi", 26), "Ravi", "Can read", False, "Overridden in Claims and status: Not this one"),
    ]
    honest_box = (
        f'<li style="padding: 11px 16px; border-top: 1px solid var(--line); background: var(--soft); --ko: var(--soft); {SMALL}; line-height: 1.48">'
        f'<div><strong>Right now Design can see 4 projects with their rooms, 22 pages, 5 canvases, and no conversations.</strong></div>'
        f'<div style="margin-top: 3px">People who can speak in a room can talk to your agents. That uses your plan. This rule also gives what doesn’t exist yet, so you haven’t read it first (the look-through still checks it).</div>'
        f'<div style="margin-top: 3px; {MUT}"><strong>Repositories and agents aren’t in “everything”:</strong> they stay Only me until you turn them on.</div></li>'
    )
    ev_more = (
        f'<li style="border-top: 1px solid var(--line)">'
        f'{_fold_pad(p, "More options", 2, "Leave project rooms out, or choose kind by kind. You don’t need these.", pad=16)}</li>'
    )
    ev_card = f'<div style="margin-top: 16px">{card(ev_rows + [honest_box, ev_more], "Share everything with")}</div>'

    save_bar = (
        f'<div style="display: flex; align-items: center; justify-content: flex-end; gap: 10px; margin-top: 13px">'
        f'<span style="margin-right: auto; {SMALL}; {MUT}">Every project can still override this with “Not this one”.</span>'
        f'<a href="ProjectShareWith.dc.html" style="{SEC}">Open Claims and status…</a>'
        f'<button style="{PRIM}">Save</button></div>'
    )
    body = _prefs(
        p, "people", "Design and Share everything",
        column(group_sec + ev_card + save_bar, wide=880, pad=18),
        trail=[("People", "PeopleAllowance.dc.html")],
    )
    return page("A group and Share everything with", p, body, extra_css=TICKS)

# ------------------------------------------------ 10. ProjectShareWith ("Share this project with…" + "Not this one")
def ProjectShareWith():
    """Project settings > Share this project with…: Ravi set to 'Not this one' (overrides Share everything),
    Nora with 'Looks after this project, too', Conversations off, facts/rules, passed checks, Who is at it."""
    p = Page()
    head_ = projhead(p, "settings")

    top_row = (
        f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 11px">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<h2 style="margin: 0; font-size: 16px; font-weight: 700">Share this project with…</h2>'
        f'<span style="{SMALL}; {MUT}">Project choices beat “Share everything”. Anything marked “Only me” stays private.</span></div>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">{p.ic("plus", 14)}Add person or group</button></div>'
    )
    def prow(first, n, source, right_v, extra_html="", excluded=False):
        bg = "; background: var(--well); --ko: var(--well)" if excluded else ""
        return (
            f'<li style="padding: 9px 15px{"" if first else "; border-top: 1px solid var(--line)"}{bg}">'
            f'<div style="display: flex; align-items: center; gap: 11px">'
            f'{pic(p, n, 28)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.32"><strong style="font-size: 14px">{n}</strong>'
            f'<span style="display: block; {SMALL}; {MUT}">{source}</span></span>'
            f'{rad(p, f"Access for {n}", right_v, "Can read", "Can suggest", "Can write", "Not this one", pad=8)}'
            f'</div>{extra_html}</li>'
        )
    nora_more = (
        f'<div style="margin: 7px 0 0 39px; display: flex; flex-wrap: wrap; align-items: center; gap: 14px; {SMALL}">'
        f'<label style="display: inline-flex; align-items: center; gap: 7px; font-weight: 600">{realtick(p, True, "Nora looks after this project too", 15)}Looks after this project, too</label>'
        f'<span style="{MUT}">Can let others in and change rights here. Can’t hand this on.</span>'
        f'<label style="display: inline-flex; align-items: center; gap: 7px; margin-left: auto">{realtick(p, False, "Chats too for Nora", 15)}Chats, too</label></div>'
    )
    ravi_note = (
        f'<p style="margin: 6px 0 0 39px; {SMALL}; line-height: 1.4; color: var(--ink)">'
        f'<strong>Not this one</strong> overrides Ravi’s “Share everything” rule. Ravi sees nothing of this project, and the rest get a new key.</p>'
    )
    people_card = card([
        prow(True, "Nora", "From Design (group) · Own line here", "Can write", nora_more),
        prow(False, "Tomas", "From Design (group)", "Can suggest"),
        prow(False, "Emeka", "Added to Claims and status", "Can read"),
        prow(False, "Ravi", "Has “Share everything” (Can read) · Excluded here", "Not this one", ravi_note, excluded=True),
    ], "People in Claims and status")

    # Project sharing rights in sight: questions/checks passed on, Who is at it, Facts, Rules
    def opt_li(first, label, sub, ctrl):
        return (
            f'<li style="display: flex; align-items: center; gap: 14px; padding: 9px 15px{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35"><strong style="font-size: 14px">{label}</strong>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></span>'
            f'<span style="flex: none">{ctrl}</span></li>'
        )
    rights_card = card([
        opt_li(True, "Questions and checks go to", "What they answer, your agent does. “Done” then says who looked.",
               f'<button aria-haspopup="listbox" style="{SEC}; height: 30px; padding: 0 9px 0 10px; {SMALL}">Me, and Nora{DOWN(p, 11)}</button>'),
        opt_li(False, "Who is where", "Who works on an issue. Also under Preferences, People.",
               rad(p, "Who is where", "Somebody is at it", "Somebody is at it", "People’s names", "Also visible agents", "Nothing", pad=7)),
        opt_li(False, "Facts of this project go along", "What agents learned here helps theirs (checked by look-through).",
               f'<span style="margin-right: -6px">{flip(True, "Facts of this project go along")}</span>'),
        opt_li(False, "Its rules go along", "They can read how you work here; their agents only follow after their own yes.",
               rad(p, "Its rules go along", "Ask me", "Ask me", "Yes", "No", pad=9)),
    ], "Project sharing choices")

    foot = (
        f'<p style="margin: 8px 2px 0; {SMALL}; line-height: 1.44; {MUT}">'
        f'Claims and status comes with its room from now on. People who can speak in a room can talk to your agents, which uses your plan. Repositories and agents stay Only me until turned on.</p>'
    )
    body = column(top_row + people_card + _sec_title("How sharing works in this project", "", top_m=13) + rights_card + foot, wide=880, pad=16)
    return page("Share this project with and Not this one", p, sidebar(p, "board") + main(head_ + body), extra_css=TICKS)

# ------------------------------------------------ 11. CantOpenRoom (What one can't open + hourly limit + New room)
def CantOpenRoom():
    """A room with people and agents: 'You can't open this one' (Ines's Ask for it + Fred's Let them see it),
    Jacob's hourly answer limit ('It answers again at 4:10 PM'), and 'New room'."""
    p = Page()

    # Left room rail with "New room" button
    def r_item(name, sub, on=False):
        return (
            f'<a role="link" tabindex="0" {"aria-current=\"page\"" if on else ""} style="display: block; padding: 7px 10px; border-radius: 7px; '
            f'{"background: var(--sel); --ko: var(--sel); font-weight: 600" if on else ""}; line-height: 1.32">'
            f'<span style="display: block; font-size: 14px">{name}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></a>'
        )
    room_rail = (
        f'<aside aria-label="Rooms" style="--ko: var(--panel); flex: 0 0 218px; box-sizing: border-box; padding: 14px 10px; '
        f'border-right: 1px solid var(--line); display: flex; flex-direction: column; gap: 10px">'
        f'<button style="{SEC}; width: 100%; justify-content: center; height: 32px">{p.ic("plus", 15)}New room</button>'
        f'<div style="display: flex; flex-direction: column; gap: 2px">'
        f'<p style="margin: 4px 10px 4px; {SMALL}; font-weight: 600; {MUT}">Projects</p>'
        f'{r_item("Claims and status", "4 people · 3 agents", True)}'
        f'{r_item("Phone app", "2 people · 2 agents")}'
        f'<p style="margin: 10px 10px 4px; {SMALL}; font-weight: 600; {MUT}">Own rooms</p>'
        f'{r_item("Design notes", "3 people · no agents")}'
        f'{r_item("Release day", "5 people · Merino")}'
        f'</div></aside>'
    )

    # Embedded "You can't open this one" card showing BOTH sides honestly
    cant_ines = (
        f'<div style="flex: 1; min-width: 0; padding: 10px 12px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<span style="display: block; {SMALL}; {MUT}; margin-bottom: 4px">What Ines sees</span>'
        f'<div style="display: flex; align-items: center; gap: 8px">'
        f'{p.ic("blocked", 16, MUT)}'
        f'<span style="flex: 1; min-width: 0; {SMALL}; line-height: 1.32"><strong>NON-42</strong> · Asked to read</span>'
        f'<button style="{SEC}; height: 28px; padding: 0 9px; {SMALL}">Withdraw</button></div>'
        f'<span style="display: block; margin-top: 4px; {SMALL}; {MUT}">1 of 5 requests today.</span></div>'
    )
    cant_fred = (
        f'<div style="flex: 1; min-width: 0; padding: 10px 12px; border: 1px solid var(--acc); border-radius: 9px; background: var(--soft); --ko: var(--soft)">'
        f'<span style="display: block; {SMALL}; {B}; margin-bottom: 4px">What you see (owner of NON-42)</span>'
        f'<div style="display: flex; align-items: center; gap: 8px">'
        f'{p.st("todo", 16)}'
        f'<span style="flex: 1; min-width: 0; {SMALL}; line-height: 1.32"><strong>NON-42</strong> · Ines asked to read</span>'
        f'<a href="ShareLookThrough.dc.html" style="{PRIM}; height: 28px; padding: 0 10px; {SMALL}">Allow</a><button style="{SEC}; height: 28px; {SMALL}">Refuse</button></div>'
        f'<span style="display: block; margin-top: 4px; {SMALL}; {MUT}">Checks for secrets before sharing with Ines.</span></div>'
    )
    both_cant = f'<div style="display: flex; gap: 10px; margin-top: 8px; max-width: 720px">{cant_ines}{cant_fred}</div>'

    # Hourly answer limit notice on Jacob
    limit_notice = (
        f'<div role="status" style="margin-top: 7px; max-width: 660px; padding: 9px 12px; border: 1px solid var(--prog); '
        f'border-radius: 9px; background: var(--well); --ko: var(--well); display: flex; align-items: center; gap: 10px; {SMALL}">'
        f'{p.ic("away", 17, "color: var(--prog)")}'
        f'<span style="flex: 1; line-height: 1.4"><strong>Jacob hit 20 answers for others this hour.</strong> '
        f'Tomas reads: “It answers again at <span style="white-space: nowrap">4:10 PM</span>.” Still hears you right now.</span>'
        f'<button style="{LINK}; {SMALL}">Change limit</button></div>'
    )

    def build_talk():
        items = [
            rooms.day("Today"),
            wrote(p, "Fred", "2:55 PM", "Let’s finish the check on NON-14 before we tag this build."),
            wrote(p, "Tomas", "2:58 PM", "Running the retry check now. I’ll leave notes in the issue when it finishes."),
            wrote(p, "Nora", "3:02 PM", "Before we ship the lock screen, check whether NON-42 still changes the database upgrade order.", both_cant),
            wrote(p, "Ines", "3:04 PM", "I pressed Ask for it on NON-42 so I can check the layout notes."),
            wrote(p, "Tomas", "3:08 PM", "@Jacob, does the new label table keep old colors after an import?", limit_notice),
            wrote(p, THEIRS[0], "3:10 PM", "I can answer for Nora’s side: imported labels keep their hex values in our copy."),
            rooms.msg(p, "Merino", "3:12 PM", "Check ready on NON-14. Should I pass this check to Nora?",
                      f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 7px">'
                      f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Ask Nora to check</button>'
                      f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">I’ll check it myself</button>'
                      f'<span style="{SMALL}; {MUT}">“Done” then says Nora looked.</span></div>'),
        ]
        return rooms.talk(
            p, items,
            "Write to everybody in Claims and status",
            "4 people and 3 agents read it. Issues outside a person’s share show only their number.",
            gap=12,
        )
    talk_body = _with_photos(build_talk)
    bar_ = top("Rooms", "Claims and status · 4 people, 3 agents", f'<a href="RoomAdd.dc.html" style="{SEC}">{p.ic("plus", 15)}Add somebody</a>')
    return page("What one can’t open, and agent hourly limit", p, sidebar(p, "rooms") + main(bar_ + f'<div style="flex: 1; min-height: 0; display: flex">{room_rail}{talk_body}</div>'))

# ------------------------------------------------ 12. ProfileStatus (Status with end + Take it from GitHub)
def ProfileStatus():
    """Preferences > Your profile: Setting a status with an end (ready choices, Pick a day…, No end, Away until)
    beside 'Take it from GitHub' tick list (Once vs Each day)."""
    p = Page()

    # Left card: Set a status + the one "I'm away" with one end and two choices (both off at first)
    away_box = (
        f'<div style="padding-top: 10px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 9px">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 8px">'
        f'<strong style="font-size: 14px">I’m away</strong>'
        f'{rad(p, "I’m away", "Until a time", "Off", "Until a time", "Until I’m back", pad=8)}</div>'
        f'<div style="display: flex; align-items: center; gap: 8px; {SMALL}">'
        f'<span style="padding: 3px 9px; border-radius: 7px; background: var(--soft); --ko: var(--soft); {B}">Until January 2, 2027 at 9:00 AM</span>'
        f'<span style="{MUT}">Same in menu bar and Crew.</span></div>'
        f'<div style="padding: 9px 11px; border: 1px solid var(--line); border-radius: 8px; background: var(--well); --ko: var(--well); display: flex; flex-direction: column; gap: 8px">'
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'<span style="flex: 1; line-height: 1.35"><strong style="font-size: 13.5px">Tell other people</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Off at first. Shows “Away until January 2” beside your name when someone hands over work.</span></span>'
        f'<span style="margin-right: -6px">{flip(False, "Tell other people")}</span></div>'
        f'<div style="display: flex; align-items: center; gap: 10px; padding-top: 8px; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; line-height: 1.35"><strong style="font-size: 13.5px">Let agents go on with small questions</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Off at first. After 30 minutes (Other… or Never); risky things still wait for you.</span></span>'
        f'<span style="margin-right: -6px">{flip(False, "Let agents go on with small questions")}</span></div>'
        f'</div></div>'
    )
    status_card = (
        f'<section aria-label="Set your status" style="flex: 1.12; min-width: 0; border: 1.5px solid var(--acc); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden; display: flex; flex-direction: column">'
        f'<div style="padding: 12px 16px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<h2 style="margin: 0; font-size: 16px; font-weight: 700">Your status and I’m away</h2>'
        f'<span style="{SMALL}; {MUT}">Everybody who can see your picture sees your status (8 people).</span></div>'
        f'<div style="padding: 12px 16px; display: flex; flex-direction: column; gap: 11px; flex: 1">'
        f'<div><span style="display: block; margin-bottom: 4px; {B}">What it says</span>'
        f'<div role="textbox" aria-label="Status text" style="padding: 7px 11px; border: 1.5px solid var(--acc); border-radius: 8px; background: var(--card); font-size: 14px">Offline for the winter break{CARET}</div></div>'
        f'<div><span style="display: block; margin-bottom: 5px; {B}">Status ends</span>'
        f'{rad(p, "Status ends", "Pick a day…", "1 hour", "Today", "This week", "Pick a day…", "No end", pad=8)}'
        f'<div style="margin-top: 6px; display: flex; align-items: center; gap: 9px; {SMALL}">'
        f'<span style="padding: 3px 9px; border-radius: 7px; background: var(--soft); --ko: var(--soft); {B}">Ends January 2, 2027 at 9:00 AM</span>'
        f'<span style="{MUT}">Clears by itself, even if this Mac slept.</span></div></div>'
        f'{away_box}'
        f'</div>'
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 10px 16px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<button style="{QUIET}; height: 30px; padding: 0 8px; {SMALL}">Clear status</button>'
        f'<span style="flex: 1"></span>'
        f'<button style="{PRIM}; height: 32px; padding: 0 14px">Save</button></div></section>'
    )

    # Right card: Take it from GitHub tick list
    gh_fields = [
        (True, "Picture", "From github.com/fred (resized, hidden file details removed)"),
        (True, "Name", "Fred"),
        (True, "About you", "Building Nonlinear, a local-first workspace for agentic work."),
        (True, "Links", "fred.example.com"),
        (False, "Public email", "fred@example.com (unticked, stays Only me)"),
    ]
    gh_rows = [
        f'<li style="display: flex; align-items: flex-start; gap: 10px; padding: 8px 14px{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
        f'<span style="padding-top: 2px">{realtick(p, on_, label, 16)}</span>'
        f'<span style="flex: 1; min-width: 0; line-height: 1.35"><strong style="font-size: 14px">{label}</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">{val}</span></span></li>'
        for i, (on_, label, val) in enumerate(gh_fields)
    ]
    gh_card = (
        f'<section aria-label="Take it from GitHub" style="flex: 0.92; min-width: 0; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden; display: flex; flex-direction: column">'
        f'<div style="padding: 13px 16px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well); display: flex; align-items: center; gap: 8px">'
        f'{p.ic("pr", 17, MUT)}<div><h2 style="margin: 0; font-size: 16px; font-weight: 700">Take it from GitHub</h2>'
        f'<span style="{SMALL}; {MUT}">Only what you tick is copied from your public GitHub page.</span></div></div>'
        f'<ul style="{UL}; flex: 1">{"".join(gh_rows)}</ul>'
        f'<div style="padding: 10px 14px; border-top: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between; gap: 8px">'
        f'<span style="{SMALL}; {B}">Keep in step</span>'
        f'{rad(p, "Keep profile in step with GitHub", "Once", "Once", "Each day", pad=9)}</div>'
        f'<div style="display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 11px 14px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<span style="margin-right: auto; {SMALL}; {MUT}">Uses GitHub’s gh on this Mac.</span>'
        f'<button style="{SEC}; height: 32px; padding: 0 13px">Take 4 ticked parts</button></div></section>'
    )

    lead = intro("Set a status that ends by itself or never, and choose what to bring over from GitHub.").replace("margin: 0 0 18px", "margin: 0 0 14px")
    grid = f'<div style="display: flex; gap: 16px; align-items: stretch">{status_card}{gh_card}</div>'
    foot = f'<p style="margin: 12px 2px 0; {SMALL}; {MUT}; line-height: 1.45">When two people are in different time zones, a status with an hour shows “your time” for the reader. Pronouns are always empty unless you type them.</p>'
    body = _prefs(
        p, "profile", "Status and GitHub",
        column(lead + grid + foot, wide=900, pad=20),
        trail=[("Your profile", "ProfileMine.dc.html")],
    )
    return page("A status with an end, and Take it from GitHub", p, body, extra_css=TICKS)

# ------------------------------------------------ 13. WhoCanSeeThis (+ After an old backup)
def WhoCanSeeThis():
    """Preferences > Who can see what: the 'After an old backup' mismatch guard at top,
    and the same reusable 'Who can see this' picker shown at a project, a private repository, and an agent."""
    p = Page()

    # After an old backup guard (Task 7d & Item 22)
    backup_guard = (
        f'<section role="alert" aria-label="Paused after an old backup" style="padding: 13px 16px 14px; margin-bottom: 16px; '
        f'border: 1.5px solid var(--stuck); border-radius: 10px; background: var(--card); --ko: var(--card); display: flex; align-items: flex-start; gap: 12px">'
        f'<span style="display: flex; padding-top: 2px">{p.st("stuck", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.44">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">Nothing is going out yet: this backup is older than 2 things you closed</h2>'
        f'<p style="margin: 3px 0 0; {SMALL}; max-width: 74ch; text-wrap: pretty">'
        f'Your Mac’s Keychain remembers 2 changes made after this December 13 backup: <strong>Luca’s share ended</strong> and <strong>Phone app was set to Only me</strong>. '
        f'Both stay closed. Check what differs below before sharing resumes.</p>'
        f'<div style="display: flex; gap: 8px; margin-top: 10px">'
        f'<button style="{PRIM}; height: 30px; padding: 0 12px; {SMALL}">Keep both closed and go on</button>'
        f'<a href="AllShares.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Review all shares</a>'
        f'</div></div></section>'
    )

    def who_card(ic_h, kind_t, name_t, sub_t, choices, note_t):
        opts = "".join(
            f'<li style="display: flex; align-items: flex-start; gap: 9px; padding: 7px 12px{"" if i == 0 else "; border-top: 1px solid var(--line)"}{"; background: var(--soft); --ko: var(--soft)" if on_ else ""}">'
            f'{_radio_dot(on_)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.32"><strong style="font-size: 13px">{lab}</strong>'
            f'{f"<span style=\"display: block; {SMALL}; {MUT}\">{desc}</span>" if desc else ""}</span></li>'
            for i, (on_, lab, desc) in enumerate(choices)
        )
        return (
            f'<section aria-label="Who can see {name_t}" style="flex: 1; min-width: 0; border: 1px solid var(--line); border-radius: 10px; '
            f'background: var(--card); --ko: var(--card); overflow: hidden; display: flex; flex-direction: column">'
            f'<div style="padding: 11px 13px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
            f'<span style="display: block; {SMALL}; {MUT}">{kind_t}</span>'
            f'<div style="display: flex; align-items: center; gap: 7px; margin-top: 2px">{ic_h}<strong style="font-size: 14px">{name_t}</strong></div>'
            f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">{sub_t}</span></div>'
            f'<ul role="radiogroup" aria-label="Who can see {name_t}" style="{UL}; flex: 1">{opts}</ul>'
            f'<div style="padding: 9px 12px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.38; {MUT}">{note_t}</div></section>'
        )

    c_proj = who_card(
        wave("--prog", 17), "In “Share…” · Other people", "Claims and status", "First line under Other people (above: Your agents · Can write)",
        [
            (False, "As the rules say", "3 people from Share everything"),
            (False, "Only me", "Beats every rule and group"),
            (True, "People I pick (2)", "Nora and Tomas only. Rules made later won’t add anybody."),
            (False, "Everybody I share with", "8 people, and whoever comes later"),
            (False, "Everybody in the organization", "25 people"),
        ],
        "Currently: 2 people (Nora, Tomas). Changing here updates Share… and Who can see what at once.",
    )
    c_repo = who_card(
        p.ic("folder", 17, MUT), "In “Share…” · Other people", "fred/nonlinear-private",
        f'Private at GitHub{info("Private repository")} · Same for agents (Merino)',
        [
            (True, "Only me", "Pull requests say “There is a pull request” with no link"),
            (False, "People I pick", "Tick who can already open this repository on GitHub"),
            (False, "Everybody I share with", "8 people, and whoever comes later"),
        ],
        "Nonlinear can’t find out who may open a private repository on GitHub. At an agent, Share… sets who sees its face and name.",
    )
    def prof_row(label, val, first=False):
        return (
            f'<li style="display: flex; align-items: center; justify-content: space-between; gap: 10px; '
            f'padding: 9px 12px{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="font-size: 13px; font-weight: 600">{label}</span>'
            f'<span style="display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; '
            f'border: 1px solid var(--line); border-radius: 6px; background: var(--panel); {SMALL}; font-weight: 500; white-space: nowrap">'
            f'{val}{DOWN(p, 10)}</span></li>'
        )
    c_profile = (
        f'<section aria-label="By itself, at a part of your profile" style="flex: 1; min-width: 0; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden; display: flex; flex-direction: column">'
        f'<div style="padding: 11px 13px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<span style="display: block; {SMALL}; {MUT}">By itself · Your profile</span>'
        f'<div style="display: flex; align-items: center; gap: 7px; margin-top: 2px">{p.av("Fred", 20)}<strong style="font-size: 14px">Parts of your profile</strong></div>'
        f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">Stands in its own row only here</span></div>'
        f'<ul aria-label="Profile visibility" style="{UL}; flex: 1">'
        f'{prof_row("Picture and name", "Everybody I share with", True)}'
        f'{prof_row("A sentence about you", "Everybody I share with")}'
        f'{prof_row("What you work on", "People I pick (2)")}'
        f'{prof_row("Your status", "Only me")}'
        f'</ul>'
        f'<div style="padding: 9px 12px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.38; {MUT}">'
        f'Everywhere else, “Who can see this” is the first line of “Other people” inside <a href="ShareOne.dc.html" style="{LINK}; {SMALL}">“Share…”</a>.</div></section>'
    )

    sec_intro = (
        f'<div style="margin-bottom: 10px"><h2 style="margin: 0; font-size: 15px; font-weight: 700">“Who can see this” lives inside “Share…”, and by itself at your profile</h2>'
        f'<span style="{SMALL}; {MUT}">At a project, page, repository or agent it is the first line of “Other people” inside “Share…”. Only at your profile does each part have it in its own row.</span></div>'
    )
    three = f'<div style="display: flex; gap: 13px; align-items: stretch">{c_proj}{c_repo}{c_profile}</div>'

    right = f'<a href="SeeAsThey.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">See yourself as somebody else…</a>'
    body = _prefs(
        p, "seewhat", "Who can see this",
        column(backup_guard + sec_intro + three, wide=920, pad=18),
        right=right, trail=[("Who can see what", "SettingsSeeWhat.dc.html")],
    )
    return page("Who can see this, and after an old backup", p, body)

# ------------------------------------------------ 14. BudgetAndTool (+ Dark)
def BudgetAndTool(mode="Light"):
    """Two side-by-side panels (exact hand of tools_more.py's MaySignInPane):
    Left: A budget for somebody on an API key + Mac confirmation pane.
    Right: A tool of yours lent to somebody's agent + Mac confirmation pane."""
    p = Page()

    def build_grid():
        # Top-left: Budget for Nora (setting summary)
        bud_set = (
            f'<section aria-label="A budget for Nora" style="padding: 15px 17px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); display: flex; flex-direction: column; gap: 10px">'
            f'<div style="display: flex; align-items: center; gap: 10px">'
            f'{pic(p, "Nora", 28)}<div style="flex: 1; min-width: 0; line-height: 1.32">'
            f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">A budget for Nora{info("Lent budget")}</h2>'
            f'<span style="{SMALL}; {MUT}">API keys only (plans can’t be lent) · Spent $4.20 this month</span></div>'
            f'<span style="{SMALL}; {B}; {NUM}">$4.20 / $25</span></div>'
            f'<div style="display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 8px 10px; align-items: center; {SMALL}">'
            f'<span style="{B}">Key</span><span>Anthropic, work <span style="{MUT}; {MONO}">· Ends in 4829</span> · Sonnet 5.6, Haiku 5.5</span>'
            f'<span style="{B}">Day limit</span><div style="justify-self: start">{rad(p, "Day limit for Nora", "$5", "$2", "$5", "$10", "Other…", "No limit", pad=8)}</div>'
            f'<span style="{B}">Month limit</span><div style="justify-self: start">{rad(p, "Month limit for Nora", "$25", "$10", "$25", "$50", "Other…", "No limit", pad=8)}</div>'
            f'<span style="{B}">Until when</span><div style="justify-self: start">{rad(p, "Budget until when", "No end", "No end", "7 days", "30 days", "Pick a day…", pad=8)}</div>'
            f'</div>'
            f'<p style="margin: auto 0 0; padding-top: 2px; {SMALL}; {MUT}; line-height: 1.42">'
            f'<strong>Easier way:</strong> make a limited key at Anthropic and give Nora that key. {extlink("Anthropic Console")}</p></section>'
        )
        # Bottom-left: Mac confirmation pane for budget
        bud_pane_in = (
            f'<div style="padding: 14px 16px 15px; display: flex; flex-direction: column; gap: 11px; flex: 1">'
            f'<div style="display: flex; align-items: center; gap: 10px">{pic(p, "Nora", 30)}'
            f'<div style="line-height: 1.32"><h3 style="margin: 0; font-size: 16px; font-weight: 700">Give Nora a budget on Anthropic, work?</h3>'
            f'<span style="{SMALL}; {MUT}">Up to $5 a day and $25 a month · Until: No end</span></div></div>'
            f'<ul style="{UL}; padding: 10px 13px; border: 1px solid var(--line); border-radius: 8px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.48; display: flex; flex-direction: column; gap: 5px">'
            f'<li><strong>It costs you what Nora’s agents use,</strong> counted against both their limits and your key’s limits.</li>'
            f'<li><strong>Your API key never leaves this Mac.</strong> Nora’s words go through here to Anthropic and aren’t logged here.</li>'
            f'<li><strong>Stop ends it within a second,</strong> even in the middle of a request, and stays closed after an old backup.</li>'
            f'</ul>'
            f'<div style="display: flex; align-items: center; gap: 8px; margin-top: auto; padding-top: 6px">'
            f'<button style="{SEC}; height: 32px">Cancel</button>'
            f'<button style="{PRIM}; height: 32px">Allow this budget</button>'
            f'<span style="margin-left: auto; {SMALL}; {MUT}">{PANE_KEYS}</span></div></div>'
        )
        bud_pane = pane_card(p, "Confirm budget for Nora", bud_pane_in, meta="Money · Keychain")

        # Top-right: Lent tool for Nora's agents (setting summary)
        tool_set = (
            f'<section aria-label="Calendar, lent to Nora’s agents" style="padding: 15px 17px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); display: flex; flex-direction: column; gap: 11px">'
            f'<div style="display: flex; align-items: center; gap: 10px">'
            f'{p.ic("calendar", 24, "color: var(--acc)")}<div style="flex: 1; min-width: 0; line-height: 1.32">'
            f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">Calendar, lent to Nora’s agents</h2>'
            f'<span style="{SMALL}; {MUT}">Off at first · Never in “Share everything” · Shown as “Calendar, through Fred”</span></div></div>'
            f'<div style="display: flex; align-items: center; gap: 10px">'
            f'<span style="{SMALL}; {B}; white-space: nowrap">When Tweed calls it</span>'
            f'{rad(p, "When lent tool is called", "Asks me each time", "Off", "Asks me each time", "Only ticked actions", pad=8)}</div>'
            f'<div style="display: flex; flex-wrap: wrap; gap: 8px 16px; {SMALL}">'
            f'<label style="display: inline-flex; align-items: center; gap: 6px">{realtick(p, True, "list_events", 15)}<span style="{MONO}">list_events</span></label>'
            f'<label style="display: inline-flex; align-items: center; gap: 6px">{realtick(p, True, "find_free_slot", 15)}<span style="{MONO}">find_free_slot</span></label>'
            f'<label style="display: inline-flex; align-items: center; gap: 6px; {MUT}">{realtick(p, False, "create_event", 15)}<span style="{MONO}">create_event</span></label></div>'
            f'<p style="margin: auto 0 0; padding-top: 2px; {SMALL}; {MUT}; line-height: 1.42">'
            f'It can see and do there what your sign-in can. A tool that runs on this Mac needs its own tick first: “It can do on this Mac what this tool can.”</p></section>'
        )
        # Bottom-right: Mac confirmation pane for lent tool
        payload = '{\n  "action": "find_free_slot",\n  "between": "2026-12-17 09:00 .. 17:00",\n  "minutes": 30\n}'
        tool_pane_in = (
            f'<div style="padding: 14px 16px 15px; display: flex; flex-direction: column; gap: 10px; flex: 1">'
            f'<div style="display: flex; align-items: center; gap: 10px">{theirs(p, 30)}'
            f'<div style="line-height: 1.32"><h3 style="margin: 0; font-size: 16px; font-weight: 700">Tweed (Nora’s agent) wants to use Calendar</h3>'
            f'<span style="{SMALL}; {MUT}">Signed in as fred@example.com · Sign-in never leaves this Mac</span></div></div>'
            f'<pre style="margin: 0; padding: 9px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--well); --ko: var(--well); '
            f'{MONO}; font-size: 13px; line-height: 1.45; white-space: pre-wrap">{payload}</pre>'
            f'<p style="margin: 0; {SMALL}; {MUT}; line-height: 1.4">The answer goes through the look-through to Tweed only. Both histories record this call.</p>'
            f'<div style="display: flex; align-items: center; gap: 8px; margin-top: auto; padding-top: 4px">'
            f'<button style="{SEC}; height: 32px">Don’t allow</button>'
            f'<button style="{PRIM}; height: 32px">Once</button>'
            f'<button style="{SEC}; height: 32px">Allow find_free_slot</button>'
            f'<span style="margin-left: auto; {SMALL}; {MUT}">{PANE_KEYS}</span></div></div>'
        )
        tool_pane = pane_card(p, "Confirm lent tool call", tool_pane_in, meta="Sign-in · Look-through")
        return (
            f'<div style="flex: 1; min-height: 0; padding: 34px 28px; display: grid; grid-template-columns: 1fr 1fr; '
            f'gap: 18px 20px; align-items: stretch; align-content: start; overflow: hidden">'
            f'{bud_set}{tool_set}{bud_pane}{tool_pane}</div>'
        )

    hdr = (
        f'<header style="flex: none; display: flex; align-items: center; gap: 12px; height: 52px; box-sizing: border-box; '
        f'padding: 0 28px; border-bottom: 1px solid var(--line)">'
        f'<a href="Person.dc.html" style="{MUT}">People · Nora</a>'
        f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
        f'<h1 style="margin: 0; font-size: 16px; font-weight: 700">Budget and lent tool</h1>'
        f'<span style="flex: 1"></span>'
        f'<span style="{SMALL}; {MUT}">Both confirm in a Mac window outside the page. Neither is shared by default.</span></header>'
    )
    body = _with_photos(build_grid)
    return page("Budget for somebody and a lent tool", p, main(hdr + body).replace("margin: 8px 8px 8px 0", "margin: 8px"), mode=mode, extra_css=TICKS)

# ------------------------------------------------ 15. TeamPeopleRoles (+ Dark, + Small)
def _team_people_tabs(p, small=False):
    tabs = [
        ("general", "General", "TeamGeneral.dc.html"),
        ("people", "People", "TeamPeopleRoles.dc.html"),
        ("statuses", "Statuses", "TeamStatuses.dc.html"),
        ("labels", "Labels", "TeamLabels.dc.html"),
        ("proof", "Proof", "TeamProof.dc.html"),
        ("github", "GitHub", "TeamGitHub.dc.html"),
    ]
    right = (
        f'<div style="display: flex; align-items: center; gap: 7px">'
        f'<a href="TeamMakePrivate.dc.html" style="{SEC}; {"height: 28px; padding: 0 9px; " + SMALL if small else ""}">Make private…</a>'
        f'<a href="InviteWalk.dc.html" style="{PRIM}; {"height: 28px; padding: 0 10px; " + SMALL if small else ""}">{p.ic("plus", 14)}Invite</a></div>'
    )
    h = pagehead("Nonlinear" if small else "Settings of Nonlinear", "people", tabs, right)
    if small:
        h = (
            h.replace("gap: 18px; min-height: 56px", "gap: 8px; min-height: 44px")
             .replace("padding: 12px 18px", "padding: 6px 14px")
             .replace("padding: 0 11px", "padding: 0 7px; white-space: nowrap")
        )
    return h

def _team_people_body(p, small=False):
    """Team Settings > People: team members with roles & Team owner badge, plus editable 'What each role may do' ticks table."""
    members = [
        ("Fred", "Owner (this Mac)", "Always sees every team, keys, backups and the log", "Owner", False),
        ("Nora", "Admin", "Can invite people (needs your yes) and change roles up to Member", "Admin", True),
        ("Tomas", "Member · Team owner", "Looks after Nonlinear’s settings, labels, statuses and claims", "Member", True),
        ("Ines", "Member", "Creates, edits, comments and hands out work in open teams", "Member", True),
        ("Yuki", "Guest", "Only sees Nonlinear (invited here); browser app", "Guest", True),
    ]
    def mrow(first, n, role_t, sub, role_val, editable):
        btn_h = 24 if small else 28
        right = (
            f'<button aria-haspopup="listbox" style="{SEC}; height: {btn_h}px; padding: 0 8px 0 10px; {SMALL}; font-weight: 500">{role_val}{DOWN(p, 11)}</button>'
            if editable else
            f'<span style="{SMALL}; {B}; padding-right: 4px">Owner</span>'
        )
        return (
            f'<li style="display: flex; align-items: center; gap: {9 if small else 11}px; min-height: {33 if small else 42}px; '
            f'padding: {2 if small else 4}px {12 if small else 15}px{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'{p.av("Fred", 22 if small else 26) if n == "Fred" else pic(p, n, 22 if small else 26)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.3">'
            f'<span style="font-size: 14px; font-weight: 700">{n}</span> '
            f'<span style="{SMALL}; {MUT}">· {role_t}</span>'
            f'{"" if small else f"<span style=\"display: block; {SMALL}; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis\">{sub}</span>"}'
            f'</span>{right}</li>'
        )
    m_card = card([mrow(i == 0, *m) for i, m in enumerate(members)], "People in Nonlinear")

    # Role ticks table (Task 6 & Item 15)
    t_cols = "display: grid; grid-template-columns: minmax(0, 1fr) 68px 76px 68px; align-items: center; gap: 8px"
    thdr = (
        f'<li style="{t_cols}; min-height: {26 if small else 30}px; padding: 0 {12 if small else 15}px; background: var(--well); --ko: var(--well); {SMALL}; {MUT}; font-weight: 600">'
        f'<span>Action (tick to change for each role)</span><span style="text-align: center">Admin</span><span style="text-align: center">Member</span><span style="text-align: center">Guest</span></li>'
    )
    role_rows = [
        ("See teams that aren’t private", True, True, False),
        ("Create, change, comment and hand out work", True, True, True),
        ("Move an issue to the trash and back", True, True, False),
        ("End an agent’s claim", True, False, False),
        ("Change team settings, labels and statuses", True, False, False),
        ("Invite people and suspend (with your yes)", True, False, False),
    ]
    def rrow(action, adm, mem, gue):
        cell = lambda on_, who: f'<span style="display: flex; justify-content: center">{realtick(p, on_, f"{who}: {action}", 15 if small else 16)}</span>'
        return (
            f'<li style="{t_cols}; min-height: {29 if small else 36}px; padding: {2 if small else 3}px {12 if small else 15}px; border-top: 1px solid var(--line); {SMALL}">'
            f'<span style="font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{action}</span>'
            f'{cell(adm, "Admin")}{cell(mem, "Member")}{cell(gue, "Guest")}</li>'
        )
    owner_only = (
        f'<li style="padding: {5 if small else 8}px {12 if small else 15}px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; line-height: {1.34 if small else 1.4}">'
        f'<strong>Owner only (no tick):</strong> keys, sign-ins, money limits, connections, backups, folders, crew, the log, emptying the trash and these ticks.</li>'
    )
    r_card = card([thdr] + [rrow(*r) for r in role_rows] + [owner_only], "What each role may do")

    each_yes = (
        "" if small else
        f'<div style="display: flex; align-items: center; gap: 12px; margin-top: 10px; padding: 9px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<span style="flex: 1; {SMALL}; line-height: 1.38"><strong>Each new person needs my yes</strong> (even when an admin invites them) · '
        f'<span style="{MUT}">Somebody with more rights can undo your work.</span></span>'
        f'<span style="margin-right: -6px">{flip(True, "Each new person needs my yes")}</span></div>'
    )
    out = column(
        _sec_title("People in Nonlinear", "Open team · 5 shown of 25", top_m=0, small=small)
        + m_card
        + _sec_title("What each role may do", "Team owners can manage their own team", top_m=8 if small else 13, small=small)
        + r_card
        + each_yes,
        small, wide=692 if small else 860, pad=14,
    )
    if small:
        out = out.replace("padding: 16px 24px 0", "padding: 6px 14px 0")
    return out

def TeamPeopleRoles(small=False, mode="Light"):
    p = Page()
    body = sidebar(p, "team", small) + main(_team_people_tabs(p, small) + _team_people_body(p, small))
    return page("A team’s people and roles", p, body, small, mode=mode, extra_css=TICKS)

# ------------------------------------------------ 16. TeamMakePrivate (Making a team private)
def TeamMakePrivate():
    """Making a team private: shows who stays, exactly who comes off which issues,
    that the owner always sees every private team, and sub-team behavior."""
    p = Page()
    under = sidebar(p, "team") + main(_team_people_tabs(p) + _team_people_body(p))

    taken_off = [
        ("Ravi", "Not in Nonlinear", "NON-19, NON-27", "2 issues"),
        ("Emeka", "Not in Nonlinear", "NON-31", "1 issue"),
        ("Luca", "Not in Nonlinear", "NON-23, NON-34", "2 issues"),
    ]
    t_rows = "".join(
        f'<li style="display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 4px 13px{"" if i == 0 else "; border-top: 1px solid var(--line)"}; {SMALL}">'
        f'{pic(p, n, 22)}<span style="width: 72px; {B}">{n}</span>'
        f'<span style="width: 148px; {MUT}">{why}</span>'
        f'<span style="flex: 1; font-weight: 600; {NUM}">{iss}</span>'
        f'<span style="{MUT}">{cnt}</span></li>'
        for i, (n, why, iss, cnt) in enumerate(taken_off)
    )
    off_card = (
        f'<div><h3 style="margin: 0 0 6px; font-size: 14px; font-weight: 700">Taken off issues (3 people outside this team)</h3>'
        f'<ul style="{UL}; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); overflow: hidden">{t_rows}</ul>'
        f'<p style="margin: 6px 2px 0; {SMALL}; {MUT}; line-height: 1.4">They lose access at the next step. Everything they wrote stays under their name.</p></div>'
    )

    stays = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px 13px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card); {SMALL}">'
        f'{_pic_row(p, ["Fred", "Nora", "Tomas", "Ines", "Yuki"], 24, 5)}'
        f'<span style="flex: 1; line-height: 1.38"><strong>5 people keep access:</strong> Fred (Owner), Nora, Tomas, Ines and Yuki (Guest). '
        f'<span style="{MUT}">Nobody outside can see that Nonlinear exists.</span></span></div>'
    )
    owner_note = (
        f'<div role="note" style="display: flex; gap: 10px; padding: 10px 13px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.44">'
        f'{p.ic("mac", 18, "color: var(--acc); margin-top: 1px")}'
        f'<span><strong>You (Fred) always see every private team,</strong> because the database lives on this Mac. '
        f'Everybody in Nonlinear is shown that sentence. Sub-teams under Nonlinear become private too (guests in a sub-team see only their sub-team).</span></div>'
    )
    body = f'<div style="padding: 14px 20px 17px; display: flex; flex-direction: column; gap: 13px">{stays}{off_card}{owner_note}</div>'
    d = dialog(
        "Make Nonlinear private?", 620,
        title("Make Nonlinear private?", "Only its 5 people and its projects’ guests will see Nonlinear, its issues and its files.")
        + body
        + footer("You can make it open again at any time.", "Cancel", f'<button style="{PRIM}">Make Nonlinear private</button>'),
    )
    return page("Making a team private", p, under + veil(d, 108), extra_css=TICKS)

# ------------------------------------------------ 17. TeamPage (A team's page: people, crew, docs, links)
def TeamPage():
    """A team's page (Task 11 Step 1): people (with roles, team owners, away status, folded faces),
    crew, documents, and links/repositories/sub-teams."""
    p = Page()
    bar_ = top(
        "Nonlinear",
        "NON · Open team · 25 people · 9 agents · 2 sub-teams",
        f'<div style="display: flex; gap: 8px"><a href="TeamUses.dc.html" style="{SEC}">Teams and their uses</a><a href="TeamPeopleRoles.dc.html" style="{SEC}">Settings…</a>'
        f'<a href="InviteWalk.dc.html" style="{PRIM}">{p.ic("plus", 15)}Invite</a></div>',
    )

    # People card (left top)
    team_ppl = [
        ("Fred", "Owner", "Looks after Nonlinear", ""),
        ("Nora", "Admin", "Designs the phone app", "Here now"),
        ("Tomas", "Team owner", "Writes the guides", "Last night"),
        ("Ines", "Member", "Draws icons and marks", "Yesterday"),
        ("Hana", "Member", "Starts in January", "Away until January 2"),
    ]
    ppl_rows = [
        f'<li style="display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 4px 14px{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
        f'{p.av("Fred", 28) if n == "Fred" else pic(p, n, 28)}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.32"><strong style="font-size: 14px">{n}</strong> '
        f'<span style="{SMALL}; {MUT}">· {role}</span>'
        f'<span style="display: block; {SMALL}; {MUT}">{does}</span></span>'
        f'<span style="{SMALL}; {"font-weight: 600; color: var(--prog)" if st.startswith("Away") else MUT}; white-space: nowrap">{st}</span></li>'
        for i, (n, role, does, st) in enumerate(team_ppl)
    ]
    ppl_rows.append(
        f'<li style="display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 4px 14px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="display: inline-flex; align-items: center; gap: 3px">{"".join(pic(p, n, 20) for n in ("Ravi", "Emeka", "Yuki", "Luca"))}</span>'
        f'<span style="flex: 1; {MUT}">And 20 more people in Nonlinear</span>'
        f'<a href="PeopleList.dc.html" style="{LINK}; {SMALL}">See all 25</a></li>'
    )
    ppl_sec = _sec_title("People", "25 people · Tomas is team owner", top_m=0) + card(ppl_rows, "Team people")

    # Documents card (left bottom)
    docs_items = [
        ("docs", "How claims work", "Checked today by Fred · Claims and status", "PageWrite.dc.html"),
        ("docs", "Writing a good brief", "Needs a fresh look · Good until December 3", "PageCheck.dc.html"),
        ("mock", "Answer from the lock screen", "Canvas · Phone app · 3 people edited today", "CanvasTogether.dc.html"),
        ("docs", "How Linear sends issues", "Checked December 12 by Tomas", "PageWrite.dc.html"),
    ]
    doc_rows = [
        f'<li style="{"" if i == 0 else "border-top: 1px solid var(--line)"}">'
        f'<a href="{href}" style="display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 4px 14px">'
        f'{p.ic(ic, 17, MUT)}<span style="flex: 1; min-width: 0; line-height: 1.32"><strong style="font-size: 14px">{t}</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></span>{far(p)}</a></li>'
        for i, (ic, t, sub, href) in enumerate(docs_items)
    ]
    doc_sec = _sec_title("Documents", "Pinned and recent", top_m=16) + card(doc_rows, "Team documents")

    # Right column: Crew + Links & Sub-teams
    crew_items = [
        ("Distaff", "Claude", "Leads the move from Linear"),
        ("Merino", "Claude", "Working on NON-14"),
        ("Shetland", "Claude", "Working on NON-12"),
        ("Weld", "Codex", "Stuck on NON-21"),
        ("Madder", "Codex", "Checking NON-28"),
    ]
    crew_rows = [
        f'<li style="display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 4px 13px{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
        f'{p.av(n, 24)}<span style="flex: 1; min-width: 0; line-height: 1.3"><strong style="font-size: 14px">{n}</strong> '
        f'<span style="{SMALL}; {MUT}">{prog}</span>'
        f'<span style="display: block; {SMALL}; {MUT}">{now}</span></span></li>'
        for i, (n, prog, now) in enumerate(crew_items)
    ]
    crew_rows.append(
        f'<li style="display: flex; align-items: center; justify-content: space-between; min-height: 32px; padding: 2px 13px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="{MUT}">And 4 more agents (Jacob, Niddy, Bobbin, Romney)</span>'
        f'<a href="CrewWork.dc.html" style="{LINK}; {SMALL}">All 9</a></li>'
    )
    crew_sec = _sec_title("Crew", "9 agents on this Mac", top_m=0) + card(crew_rows, "Team crew")

    link_items = [
        ("pr", "fred/nonlinear", "GitHub repository · Public · 4 open pull requests"),
        ("pr", "fred/nonlinear-site", "GitHub repository · Public · 1 open pull request"),
        ("rooms", "Claims and status room", "4 people and 3 agents · Active 2 min ago"),
        ("folder", "Sub-teams: Phone (PHN), Docs (DOC)", "Inherit statuses and labels from Nonlinear"),
    ]
    link_rows = [
        f'<li style="display: flex; align-items: center; gap: 10px; min-height: 42px; padding: 4px 13px{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
        f'{p.ic(ic, 17, MUT)}<span style="flex: 1; min-width: 0; line-height: 1.32"><strong style="font-size: 14px">{t}</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></span>{far(p)}</li>'
        for i, (ic, t, sub) in enumerate(link_items)
    ]
    link_sec = _sec_title("Links and sub-teams", "", top_m=16) + card(link_rows, "Team links")

    grid = (
        f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: 20px 32px 0">'
        f'<div style="width: 1060px; max-width: 100%; display: flex; gap: 26px; align-items: flex-start">'
        f'<div style="flex: 1.15; min-width: 0">{ppl_sec}{doc_sec}</div>'
        f'<div style="flex: 0.85; min-width: 0">{crew_sec}{link_sec}</div>'
        f'</div></div>'
    )
    side = _shared_side(p, "").replace(
        "background: none; font-size: 16px",
        "background: var(--sel); --ko: var(--sel); font-size: 16px",
        1,
    )
    assert "background: var(--sel); --ko: var(--sel); font-size: 16px" in side
    return page("A team’s page", p, side + main(bar_ + grid))

# ------------------------------------------------ Export rows for build.py (set people)
PP = [
 [
  ("InviteWalk", "Inviting somebody with the six digits (guided way)", InviteWalk, False),
  ("TakeInvitation", "Taking an invitation (address, profile, six digits)", TakeInvitation, False),
  ("LeaveWalk", "Leaving a shared home (guided way)", LeaveWalk, False),
  ("InviteWalkDark", "Inviting somebody, dark", lambda: InviteWalk(mode="Dark"), False),
  ("InviteWalkSmall", "Inviting somebody, small window", lambda: InviteWalk(True), True),
 ],
 [
  ("SharedWithMe", "Shared with me: five homes, thirty things, one asleep", SharedWithMe, False),
  ("SharedWithMeEmpty", "Shared with me, empty", SharedWithMeEmpty, False),
  ("SharedIssue", "A shared issue: waiting, refused, both changed", SharedIssue, False),
  ("SharedPageChat", "A shared page and Go on from here", SharedPageChat, False),
  ("SharedWithMeDark", "Shared with me, dark", lambda: SharedWithMe(mode="Dark"), False),
  ("SharedWithMeSmall", "Shared with me, small window", lambda: SharedWithMe(True), True),
 ],
 [
  ("PeopleAllowance", "25 people and the free allowance", PeopleAllowance, False),
  ("GroupShareAll", "A group and Share everything with", GroupShareAll, False),
  ("ProjectShareWith", "Share this project with, and Not this one", ProjectShareWith, False),
  ("CantOpenRoom", "What one can’t open, and agent hourly limit", CantOpenRoom, False),
 ],
 [
  ("ProfileStatus", "A status with an end, and Take it from GitHub", ProfileStatus, False),
  ("WhoCanSeeThis", "Who can see this, and after an old backup", WhoCanSeeThis, False),
  ("BudgetAndTool", "A budget for somebody and a lent tool", BudgetAndTool, False),
  ("BudgetAndToolDark", "A budget and a lent tool, dark", lambda: BudgetAndTool("Dark"), False),
 ],
 [
  ("TeamPeopleRoles", "A team’s people and roles", TeamPeopleRoles, False),
  ("TeamMakePrivate", "Making a team private", TeamMakePrivate, False),
  ("TeamPage", "A team’s page", TeamPage, False),
  ("TeamPeopleRolesDark", "A team’s people and roles, dark", lambda: TeamPeopleRoles(mode="Dark"), False),
  ("TeamPeopleRolesSmall", "A team’s people and roles, small window", lambda: TeamPeopleRoles(True), True),
 ],
]
PP = [[(name, title_, _wrap_draw(draw), small) for name, title_, draw, small in row] for row in PP]
