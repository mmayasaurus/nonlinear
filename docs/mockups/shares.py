"""Stage 9f, first set (set shares): who can get in, and giving somebody else one thing to look at.
Part 1 (stays on this Mac, nothing of parts 2 and 3): WhoCanGetIn (+ Small, + Dark) with all six
kinds, CloseOneDoor, CloseAllDoors, SecurityLog (+ Small, + Dark) with filters, one opened line
and retention setting, SealBroken (+ Dark), and TeamRetire with four open issues and one live claim.
Part 2 (items 1 to 5): ShareOne (+ Small, + Dark), ShareLookThrough (+ Dark) with four blacked-out
places of different kinds, one opened, and files Nonlinear can't read, ShareChat, AllShares with
the master sharing switch, ShareDetail, and HeldBack in Inbox and on the thing."""
from kit import *
import settings_list  # registers earlier INFO entries in order
from accounts import MONO, QUIET, footer, title
from accounts_more import LINK, thumb
from chats import CHATS, SMALL, UL, merino, panes, purpose, second, tabs, wool
from daily import CARET, DOWN, page
from gets_there import RED_PRIM
from issue import issue14
from keys import NUM, rad
from needs_you import BEFORE, LOOK, TICKS, WELL, news, realtick
from phone import phonepic
from profiles import pic
from rest import saved
from routing import B, INFO, card, column, far, flip, fold, info, intro, named, told
from screens import MUT, top
from teams import form, teampage, write
from together import find

# Today is Wednesday, December 16, 2026 (matches planning.py, views.py, docs_pages.py).
TODAY_LABEL = "December 16, 2026"

SHARES_INFO = {
 "Seal": "Each hour, Nonlinear hashes every log line since the last seal and keeps that mark in your Mac’s Keychain and in each backup. If anything edits the database file outside Nonlinear, the marks stop matching.",
 "Look-through": "Checks text for keys, passwords, mail addresses, local folders, crew names and words from other projects before anything leaves this Mac. Runs here without any AI model.",
}
assert all(len(t) <= 240 for t in SHARES_INFO.values()), [k for k, t in SHARES_INFO.items() if len(t) > 240]

def _wrap_draw(draw):
    """Applies newest frame and scoped INFO entries so earlier files keep their tooltip numbering."""
    def run():
        INFO.update(SHARES_INFO)
        try: return newest(draw)()
        finally:
            for k in SHARES_INFO: del INFO[k]
    return told(run)

# ------------------------------------------------ Shared pieces
def _pref_subframe(p, trail, title_t, body, right="", small=False, main_thumb=None):
    """Preferences left list on Who can see what, with calm breadcrumb header."""
    html = settings_list.settings_frame(
        p, "prefs", "seewhat", title_t, body, right=right, small=small,
        scroll_up=115 if small else 0,
        show_thumb=(144, 224) if small else None,
        main_thumb=main_thumb,
    )
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
    parts = "".join(
        f'<a href="{href}" style="font-size: {16 if small else 17}px; {MUT}; white-space: nowrap">{label}</a>{step}'
        for label, href in trail
    )
    assert "<h1 " in html
    return html.replace("<h1 ", parts + "<h1 ", 1)

def _sec_switch(p, on_key, right="", small=False):
    """Top switcher between the two Part 1 pages inside Who can see what."""
    def btn(k, label, href):
        active = k == on_key
        st = "background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); font-weight: 600" if active else MUT
        return f'<a href="{href}" {"aria-current=\"page\"" if active else ""} style="display: inline-flex; align-items: center; height: 28px; padding: 0 {10 if small else 12}px; border-radius: 6px; white-space: nowrap; {st}">{label}</a>'
    sw = (
        f'<nav aria-label="Security pages" style="--ko: var(--well); display: inline-flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--well)">'
        f'{btn("doors", "Who can get in", "WhoCanGetIn.dc.html")}'
        f'{btn("log", "The log", "SecurityLog.dc.html")}</nav>'
    )
    return f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin-bottom: {8 if small else 10}px">{sw}<span style="flex: 1"></span>{right}</div>'

def _pill_select(p, label, value, small=False):
    """Compact filter picker that never wraps."""
    h = 28 if small else 30
    return (
        f'<button aria-haspopup="listbox" aria-label="{label}: {value}" '
        f'style="{SEC}; height: {h}px; padding: 0 8px 0 10px; {SMALL}; font-weight: 500">'
        f'<span style="{MUT}; font-weight: 400">{label}:</span> <span>{value}</span>{DOWN(p, 11)}</button>'
    )

def _phone_ic(p, size=18, c="--mut"):
    return phonepic(p, c).replace('width="26" height="26"', f'width="{size}" height="{size}"')

def _red_sec(label, href="", small=False):
    extra = f"height: 28px; padding: 0 10px; {SMALL}; " if small else ""
    st = f"{SEC}; {extra}color: var(--stuck)"
    if href:
        return f'<a href="{href}" style="{st}">{label}</a>'
    return f'<button style="{st}">{label}</button>'

# ------------------------------------------------ Part 1 counts (consistent across WhoCanGetIn and CloseAllDoors)
DOOR_COUNTS = {
 "agents": 9,   # 3 shown in full + 6 more on this Mac
 "apps": 2,     # Claude Desktop, Release script
 "phones": 1,   # Fred's iPhone
 "cloud": 1,    # Cloud runner #4
 "goes": 2,     # GitHub (gh), Slack webhook
}
TOTAL_CLOSABLE = sum(DOOR_COUNTS.values())
assert TOTAL_CLOSABLE == 15

# ------------------------------------------------ 1. WhoCanGetIn (+ Small, + Dark)
def _doors_body(p, small=False):
    """All six Part 1 kinds on one calm page. Nothing of parts 2 or 3."""
    seal_ok = (
        f'<a href="SecurityLog.dc.html" style="display: inline-flex; align-items: center; gap: 6px; {SMALL}; {MUT}; white-space: nowrap">'
        f'{p.st("done", 15)}<span>History seal matches · 2:00 PM</span></a>'
    )
    sw = _sec_switch(p, "doors", "" if small else seal_ok, small).replace(f"margin-bottom: {8 if small else 10}px", f"margin-bottom: {5 if small else 8}px")
    lead = (
        f'<p style="margin: 0 0 {5 if small else 8}px; font-size: 14px; line-height: 1.4; max-width: 72ch">'
        f'Every key, phone, agent and outside connection on this Mac. Closing one stops it at once.</p>'
    )
    sec_h = lambda t, extra="", first=False: (
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; '
        f'margin: {0 if first else (6 if small else 9)}px 0 {3 if small else 4}px">'
        f'<h2 style="margin: 0; font-size: 14px; font-weight: 700">{t}</h2>'
        f'{f"<span style=\"{SMALL}; {MUT}\">{extra}</span>" if extra else ""}</div>'
    )
    pad_y = 2 if small else 4
    min_h = 30 if small else 35
    close_btn = lambda name, href="": (
        f'<a href="{href}" style="{SEC}; height: 26px; padding: 0 9px; {SMALL}; color: var(--stuck)">Close</a>'
        if href else
        f'<button aria-label="Close {name}" style="{SEC}; height: 26px; padding: 0 9px; {SMALL}; color: var(--stuck)">Close</button>'
    )
    if small:
        cols = "display: grid; grid-template-columns: minmax(0, 1fr) 84px 86px; align-items: center; gap: 8px"
    else:
        cols = "display: grid; grid-template-columns: 230px minmax(0, 1fr) 104px 92px; align-items: center; gap: 12px"

    def door_row(first, lead_ic, name, kind_note, may_text, heard, action_html):
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        k_h = f' <span style="{SMALL}; {MUT}; font-weight: 400">{kind_note}</span>' if kind_note else ""
        if small:
            return (
                f'<li style="{cols}; min-height: {min_h}px; padding: {pad_y}px 11px{top_b}">'
                f'<span style="display: flex; align-items: center; gap: 9px; min-width: 0">{lead_ic}'
                f'<span style="min-width: 0; line-height: 1.24">'
                f'<span style="display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis"><span style="{B}">{name}</span>{k_h}</span>'
                f'<span style="display: block; {SMALL}; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{may_text}</span></span></span>'
                f'<span style="{SMALL}; {MUT}; text-align: right; white-space: nowrap">{heard}</span>'
                f'<span style="display: flex; justify-content: flex-end">{action_html}</span></li>'
            )
        return (
            f'<li style="{cols}; min-height: {min_h}px; padding: {pad_y}px 14px{top_b}">'
            f'<span style="display: flex; align-items: center; gap: 10px; min-width: 0">{lead_ic}'
            f'<span style="min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis"><span style="{B}">{name}</span>{k_h}</span></span>'
            f'<span style="{SMALL}; {MUT}; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{may_text}</span>'
            f'<span style="{SMALL}; {MUT}; text-align: right; white-space: nowrap">{heard}</span>'
            f'<span style="display: flex; justify-content: flex-end">{action_html}</span></li>'
        )

    # 1. This window (no Close button)
    c_win = sec_h("This window", "On this Mac", True) + card([
        door_row(True, p.ic("mac", 18, "color: var(--acc)"), "This window", "", "Everything on this Mac", "Open now", f'<span style="{SMALL}; {MUT}; white-space: nowrap">Always open</span>'),
    ], "This window")

    # 2. Agents on this Mac (3 shown in regular, 2 in small + quiet expandable line for the rest)
    ag_rows = [
        door_row(True, p.av("Merino", 20), "Merino", "Claude", "Work in every team", "20 sec ago", close_btn("Merino")),
        door_row(False, p.av("Shetland", 20), "Shetland", "Claude", "Work in every team", "1 min ago", close_btn("Shetland")),
    ]
    if not small:
        ag_rows.append(door_row(False, p.av("Weld", 20), "Weld", "Codex", "Work in every team", "2 min ago", close_btn("Weld")))
    more_ag_count = DOOR_COUNTS["agents"] - len(ag_rows)
    ag_rows.append(
        f'<li style="display: flex; align-items: center; justify-content: space-between; min-height: 28px; padding: 2px {11 if small else 14}px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="{MUT}">And {more_ag_count} more agents with keys on this Mac</span>'
        f'<button style="{LINK}; {SMALL}">Show all {DOOR_COUNTS["agents"]}</button></li>'
    )
    c_ag = sec_h("Agents on this Mac", f"{DOOR_COUNTS['agents']} keys") + card(ag_rows, "Agents on this Mac")

    # 3. Programs with a key (9e)
    c_app = sec_h("Programs with a key", f"{DOOR_COUNTS['apps']} programs") + card([
        door_row(True, p.ic("key", 17, MUT), "Claude Desktop", "AI app", "Only look · Nonlinear", "12 min ago", close_btn("Claude Desktop")),
        door_row(False, p.ic("key", 17, MUT), "Release script", "API key", "Add and change · Nonlinear", "Yesterday", close_btn("Release script", "CloseOneDoor.dc.html")),
    ], "Programs with a key")

    # 4. Phones (stage 2)
    c_ph = sec_h("Phones", f"{DOOR_COUNTS['phones']} paired") + card([
        door_row(True, _phone_ic(p, 18, "--mut"), "Fred’s iPhone", "", "Answer, check, comment", "4 min ago", close_btn("Fred’s iPhone")),
    ], "Phones")

    # 5. Cloud agents (stage 10)
    c_cl = sec_h("Cloud agents", f"{DOOR_COUNTS['cloud']} active") + card([
        door_row(True, p.ic("cloud", 18, MUT), "Cloud runner #4", "", "Claims and status · Good until December 23", "6 min ago", close_btn("Cloud runner #4")),
    ], "Cloud agents")

    # 6. Where Nonlinear asks (9e services & webhooks)
    c_go = sec_h("Where Nonlinear asks", f"{DOOR_COUNTS['goes']} connected") + card([
        door_row(True, p.ic("pr", 17, MUT), "GitHub", "through gh", "Reads pull requests and issues", "20 sec ago", close_btn("GitHub")),
        door_row(False, p.ic("send", 17, MUT), "Slack, #nonlinear", "webhook", "Posts stuck and check notices", "1 hr ago", close_btn("Slack, #nonlinear")),
    ], "Where Nonlinear asks")

    foot = (
        f'<p style="margin: 8px 2px 0; {SMALL}; line-height: 1.4; {MUT}">'
        f'Closing a way in writes to your Mac’s Keychain first, so an old backup can’t open it again.</p>'
    )
    out = column(sw + lead + c_win + c_ag + c_app + c_ph + c_cl + c_go + foot, small, wide=692 if small else 860, pad=12)
    if small:
        out = out.replace("padding: 16px 24px 0", "padding: 6px 16px 0")
    return out

def _who_can_get_in_frame(p, small=False, over=""):
    btn = _red_sec("Close everything but this window…", "CloseAllDoors.dc.html", small=small)
    return _pref_subframe(
        p, [("Who can see what", "SettingsSeeWhat.dc.html")], "Who can get in",
        _doors_body(p, small), right=btn, small=small,
        main_thumb=(58, 250) if small else None,
    ) + over

def WhoCanGetIn(small=False, mode="Light"):
    p = Page()
    return page("Who can get in", p, _who_can_get_in_frame(p, small), small, mode=mode)

# ------------------------------------------------ 2. CloseOneDoor (closing one way in)
def CloseOneDoor():
    p = Page()
    facts = [
        ("Stops at once.", "Any request with this key is refused from this press on, even in the middle of a transfer."),
        ("Stays closed after a backup.", "Its closed mark is written to your Mac’s Keychain first, so putting an old backup back won’t open it."),
        ("Nothing it wrote is deleted.", "Every change it made stays in the history under its name, and you can undo it from the log."),
    ]
    rows = "".join(
        f'<li style="display: flex; gap: 10px; padding: 8px 0{"" if i == 0 else "; border-top: 1px solid var(--line)"}; line-height: 1.45">'
        f'<span style="flex: none; padding-top: 1px; color: var(--acc)">{p.ic("check" if i == 2 else "key", 16)}</span>'
        f'<span><strong>{a}</strong> {b}</span></li>'
        for i, (a, b) in enumerate(facts)
    )
    box = f'<ul style="{UL}; padding: 4px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">{rows}</ul>'
    note = f'<p style="margin: 0; {SMALL}; line-height: 1.45; {MUT}">To let Release script back in later, make a new key under Who can see what.</p>'
    body = f'<div style="padding: 14px 20px 18px; display: flex; flex-direction: column; gap: 12px">{box}{note}</div>'
    d = dialog(
        "Close Release script?", 540,
        title("Close Release script?", "API key · Add and change in Nonlinear · Last heard yesterday")
        + body
        + footer("Recorded in the security log.", "Cancel", f'<button style="{RED_PRIM}">Close Release script</button>'),
    )
    return page("Closing one way in", p, _who_can_get_in_frame(p, over=veil(d, 175)))

# ------------------------------------------------ 3. CloseAllDoors (Close everything but this window)
def CloseAllDoors():
    p = Page()
    groups = [
        (p.ic("crew", 17, MUT), f"{DOOR_COUNTS['agents']} agents on this Mac", "Merino, Shetland, Weld and 6 others"),
        (p.ic("key", 17, MUT), f"{DOOR_COUNTS['apps']} programs with a key", "Claude Desktop, Release script"),
        (_phone_ic(p, 17, "--mut"), f"{DOOR_COUNTS['phones']} paired phone", "Fred’s iPhone (clears at next contact)"),
        (p.ic("cloud", 17, MUT), f"{DOOR_COUNTS['cloud']} cloud agent", "Cloud runner #4 (active claim ends with a handoff)"),
        (p.ic("send", 17, MUT), f"{DOOR_COUNTS['goes']} outside services", "GitHub polling paused, Slack webhook stopped"),
    ]
    rows = "".join(
        f'<li style="display: flex; align-items: center; gap: 11px; min-height: 38px; padding: 5px 14px{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
        f'<span style="flex: none; display: flex">{ic}</span>'
        f'<span style="flex: none; width: 175px; {B}">{what}</span>'
        f'<span style="flex: 1; min-width: 0; {SMALL}; {MUT}">{detail}</span></li>'
        for i, (ic, what, detail) in enumerate(groups)
    )
    lst = card([rows], "Ways in that will close")
    stays = (
        f'<div style="display: flex; gap: 11px; padding: 11px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); line-height: 1.45">'
        f'<span style="flex: none; padding-top: 2px; color: var(--acc)">{p.ic("mac", 18)}</span>'
        f'<span><strong>Only this window stays open.</strong> None of your issues, pages, files or backups are touched. Every closed key is noted in Keychain first so an old backup can’t reopen it.</span></div>'
    )
    body = f'<div style="padding: 14px 20px 18px; display: flex; flex-direction: column; gap: 12px">{lst}{stays}</div>'
    d = dialog(
        "Close everything but this window?", 590,
        title("Close everything but this window?", f"All {TOTAL_CLOSABLE} other ways in stop at once.")
        + body
        + footer("You can turn each one back on when you are ready.", "Cancel", f'<button style="{RED_PRIM}">Close all {TOTAL_CLOSABLE}</button>'),
    )
    return page("Close everything but this window", p, _who_can_get_in_frame(p, over=veil(d, 130)))

# ------------------------------------------------ 4. SecurityLog (+ Small, + Dark)
def _log_body(p, small=False):
    """The security log: seal check, filters, one line opened with before/after, and retention under More options."""
    seal_bar = (
        f'<span style="display: inline-flex; align-items: center; gap: 6px; {SMALL}">'
        f'{p.st("done", 15)}'
        f'<span style="{B}">Seal matches</span>{info("Seal")}'
        f'{"" if small else f"<span style=\"{MUT}\">· 2:00 PM · Keychain and backup agree ·</span>"}'
        f'<button style="{LINK}; {SMALL}">Check now</button></span>'
    )
    sw = _sec_switch(p, "log", seal_bar, small)

    # Filter row (calm, single line)
    inc_work = (
        f'<label style="display: inline-flex; align-items: center; gap: 7px; height: {28 if small else 30}px; padding: 0 2px; {SMALL}; font-weight: 500; white-space: nowrap">'
        f'{realtick(p, False, size=15)}Include issue work</label>'
    )
    search_w = 138 if small else 152
    f_box = find("Find in log", search_w).replace("height: 32px; padding: 5px 11px", f"height: {28 if small else 30}px; padding: 4px 10px; {SMALL}")
    filters = (
        f'<div style="display: flex; align-items: center; gap: {6 if small else 7}px; margin-bottom: {8 if small else 10}px">'
        f'{_pill_select(p, "Topic", "Security (8)", small)}'
        f'{_pill_select(p, "Who", "Anybody", small)}'
        f'{_pill_select(p, "When", "Last 30 days", small)}'
        f'{"" if small else f_box}'
        f'{inc_work}'
        f'<span style="flex: 1"></span>'
        f'{"" if small else f"<span style=\"{SMALL}; {MUT}; {NUM}; white-space: nowrap\">142 entries</span>"}'
        f'</div>'
    )

    # Log table columns
    if small:
        cols = "display: grid; grid-template-columns: 108px 92px minmax(0, 1fr) 16px; align-items: center; gap: 8px"
    else:
        cols = "display: grid; grid-template-columns: 156px 100px 132px minmax(0, 1fr) 18px; align-items: center; gap: 12px"
    hdr = (
        f'<li style="{cols}; min-height: 30px; padding: 0 {11 if small else 14}px; background: var(--well); --ko: var(--well); {SMALL}; {MUT}; font-weight: 600">'
        f'<span>When</span><span>Topic</span>{"" if small else "<span>Who</span>"}<span>What happened</span><span></span></li>'
    )

    def log_row(when, topic, who, summary, warn=False, opened=False, detail=""):
        chev = f'<span style="display: flex; justify-content: flex-end; {MUT}{"; transform: rotate(90deg)" if opened else ""}">{p.ic("chevron", 12)}</span>'
        # On --soft (opened), keep text var(--ink); on --card, warn uses --stuck.
        top_c = f"color: var(--stuck); {B}" if (warn and not opened) else (B if opened else "")
        bg = "; background: var(--soft); --ko: var(--soft)" if opened else ""
        head = (
            f'<div style="{cols}; min-height: {36 if small else 40}px; padding: 4px {11 if small else 14}px{bg}">'
            f'<span style="{SMALL}; {MUT}; {NUM}; white-space: nowrap">{when}</span>'
            f'<span style="{SMALL}; {top_c}; white-space: nowrap">{topic}</span>'
            f'{"" if small else f"<span style=\"{SMALL}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis\">{who}</span>"}'
            f'<span style="min-width: 0; font-weight: {600 if opened else 500}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{summary}</span>'
            f'{chev}</div>'
        )
        return f'<li style="border-top: 1px solid var(--line)">{head}{detail}</li>'

    # Opened detail panel for row 2: plain before/after words
    dl_cols = "108px minmax(0, 1fr)" if small else "128px minmax(0, 1fr)"
    detail_html = (
        f'<div style="padding: {8 if small else 11}px {12 if small else 16}px {10 if small else 13}px {18 if small else 28}px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<dl style="margin: 0; display: grid; grid-template-columns: {dl_cols}; gap: {4 if small else 6}px 12px; {SMALL}; line-height: 1.45">'
        f'<dt style="{MUT}">Before</dt><dd style="margin: 0">Only look · team Nonlinear</dd>'
        f'<dt style="{MUT}">Now</dt><dd style="margin: 0; {B}">Add and change · team Nonlinear</dd>'
        f'<dt style="{MUT}">Done by</dt><dd style="margin: 0">You, in this window · Event #4,812 · Sealed at 2:00 PM</dd>'
        f'</dl>'
        f'<div style="margin-top: {7 if small else 9}px; padding-top: {6 if small else 8}px; border-top: 1px solid var(--line); display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; {SMALL}">'
        f'<span style="{MUT}">No key, address or issue text is stored in this line.</span>'
        f'<span style="flex: 1"></span>'
        f'<a href="WhoCanGetIn.dc.html" style="{LINK}; {SMALL}">Open Release script</a></div></div>'
    )

    rows = [
        hdr,
        log_row("Today, 2:14 PM", "Turned away", "Unknown key", "Refused 4 times in the 2:00 PM hour at the local API", warn=True),
        log_row("Today, 1:42 PM", "Rights", "You (window)", "Changed what Release script may do", opened=True, detail=detail_html),
        log_row("Today, 11:05 AM", "Settings", "You (window)", "Turned on “Check by itself” for new versions"),
    ]
    if not small:
        rows += [
            log_row("December 15, 5:18 PM", "Keys", "You (window)", "Replaced the API key for OpenAI, work"),
            log_row("December 14, 9:30 AM", "Ways in", "You (window)", "Paired Fred’s iPhone"),
            log_row("December 12, 4:02 PM", "Backups", "Nonlinear", "Checked second backup copy in iCloud Drive"),
        ]
    log_card = card(rows, "Security log")

    # Retention setting: open on regular view so owner sees For good / Other…, folded on small
    if small:
        keep_card = (
            f'<div style="margin-top: 10px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
            f'{fold(p, "More options", 1, "How long security log details are kept (For good).", pad=12).replace("min-height: 43px", "min-height: 36px")}</div>'
        )
    else:
        keep_body = (
            f'<div style="padding: 11px 16px 13px 38px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 7px">'
            f'<div style="display: flex; align-items: center; gap: 14px">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.38"><span style="display: block; {B}">Keep security log details</span>'
            f'<span style="display: block; {SMALL}; {MUT}">Older lines keep their time and kind, and only their details are emptied. Issue history is never emptied by age.</span></span>'
            f'{rad(p, "How long the log is kept", "For good", "For good", "5 years", "3 years", "1 year", "Other…", pad=9)}'
            f'</div>'
            f'<p style="margin: 0; {SMALL}; line-height: 1.45; {MUT}">What is gone then is only in your backups, and only as long as those stay. Turning on a time limit asks you once.</p>'
            f'</div>'
        )
        keep_card = (
            f'<div style="margin-top: 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
            f'{fold(p, "More options", 1, "How long the log is kept. You don’t need this.", open_=True, pad=16).replace("min-height: 43px", "min-height: 38px")}'
            f'{keep_body}</div>'
        )

    foot = (
        "" if small else
        f'<p style="margin: 8px 2px 0; {SMALL}; line-height: 1.4; {MUT}">'
        f'The log can’t be turned off. Changes to issues stay in their own history and appear here when you tick “Include issue work”.</p>'
    )
    out = column(sw + filters + log_card + keep_card + foot, small, wide=692 if small else 880, pad=12)
    if small:
        out = out.replace("padding: 16px 24px 0", "padding: 8px 16px 0")
    return out

def SecurityLog(small=False, mode="Light"):
    p = Page()
    exp = f'<button style="{SEC}; {"height: 28px; padding: 0 10px; " + SMALL if small else ""}">Export…{DOWN(p, 11)}</button>'
    body = _pref_subframe(
        p, [("Who can see what", "SettingsSeeWhat.dc.html")], "The log",
        _log_body(p, small), right=exp, small=small,
    )
    return page("The security log", p, body, small, mode=mode, extra_css=TICKS)

# ------------------------------------------------ 5. SealBroken (+ Dark)
def SealBroken(mode="Light"):
    """The history doesn't fit its seal: calm, honest alert naming since when, what differs, causes, and safe next steps."""
    p = Page()
    sw = _sec_switch(p, "log", f'<span style="display: inline-flex; align-items: center; gap: 6px; {SMALL}; font-weight: 600; color: var(--stuck)">{p.st("stuck", 15)}Seal mismatch since December 15, 4:00 PM</span>')

    dl_row = lambda k, v, first=False: (
        f'<div style="display: grid; grid-template-columns: 158px minmax(0, 1fr); gap: 10px; padding: 7px 0{"" if first else "; border-top: 1px solid var(--line)"}; line-height: 1.45">'
        f'<dt style="{SMALL}; {B}">{k}</dt><dd style="margin: 0; {SMALL}">{v}</dd></div>'
    )
    facts = (
        f'<dl style="margin: 12px 0 0; padding: 4px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'{dl_row("What doesn’t fit", "Event #4,789 (December 15, 4:14 PM, Keys) changed after it was sealed, and 1 line between #4,791 and #4,793 is missing.", True)}'
        f'{dl_row("What may have caused it", "Another program opened the database file outside Nonlinear, or a disk fault damaged it. Nonlinear’s own code can’t alter sealed lines.")}'
        f'{dl_row("What still matches", "All 4,788 events before December 15 at 4:00 PM match every earlier seal in Keychain and in your backups.")}'
        f'</dl>'
    )
    acts = (
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 14px">'
        f'<a href="LookInside.dc.html" style="{PRIM}">Look inside a backup…</a>'
        f'<button style="{SEC}">Export log as it is…</button>'
        f'{_red_sec("Close everything but this window…", "CloseAllDoors.dc.html")}'
        f'</div>'
    )
    alert_card = (
        f'<section role="alert" aria-label="History seal mismatch" style="padding: 16px 18px 18px; border: 1.5px solid var(--stuck); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: flex-start; gap: 12px">'
        f'<span style="display: flex; padding-top: 2px">{p.st("stuck", 22)}</span>'
        f'<div style="flex: 1; min-width: 0">'
        f'<h2 style="margin: 0; font-size: 17px; line-height: 1.25; font-weight: 700">The history doesn’t fit its seal</h2>'
        f'<p style="margin: 4px 0 0; max-width: 68ch; line-height: 1.48; text-wrap: pretty">Lines after the <strong>4:00 PM seal on December 15</strong> don’t match the seal kept in your Mac’s Keychain and in your backup from December 15 at 5:00 PM.</p>'
        f'{facts}{acts}</div></div></section>'
    )

    cols = "display: grid; grid-template-columns: 76px 172px 92px minmax(0, 1fr) 144px; align-items: center; gap: 10px"
    def row(num, when, topic, what, status_html, bad=False, missing=False):
        bg = "; background: var(--well); --ko: var(--well)" if missing else ""
        return (
            f'<li style="{cols}; min-height: 40px; padding: 4px 14px; border-top: 1px solid var(--line){bg}">'
            f'<span style="{SMALL}; {MUT}; {NUM}">{num}</span>'
            f'<span style="{SMALL}; {MUT}; {NUM}; white-space: nowrap">{when}</span>'
            f'<span style="{SMALL}; {"color: var(--stuck); " + B if bad else MUT}; white-space: nowrap">{topic}</span>'
            f'<span style="min-width: 0; {"font-style: italic; " + MUT if missing else ("font-weight: 600" if bad else "")}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{what}</span>'
            f'<span style="display: flex; align-items: center; justify-content: flex-end; gap: 6px; {SMALL}; white-space: nowrap">{status_html}</span></li>'
        )
    bad_tag = lambda t: f'{p.st("stuck", 14)}<span style="color: var(--stuck); {B}">{t}</span>'
    ok_tag = f'{p.st("done", 14)}<span style="{MUT}">Fits seal</span>'
    list_hdr = (
        f'<li style="{cols}; min-height: 30px; padding: 0 14px; background: var(--well); --ko: var(--well); {SMALL}; {MUT}; font-weight: 600">'
        f'<span>Event</span><span>When</span><span>Topic</span><span>What stands in the file</span><span style="text-align: right">Seal check</span></li>'
    )
    divider = (
        f'<li style="display: flex; align-items: center; gap: 8px; min-height: 30px; padding: 0 14px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; {MUT}">'
        f'{p.st("done", 14)}<span>Everything below matched earlier seals (4,788 events up to December 15, 4:00 PM)</span></li>'
    )
    rows = [
        list_hdr,
        row("#4,793", "December 15, 4:22 PM", "Settings", "Changed backup check schedule", bad_tag("After mismatch"), bad=True),
        row("#4,792", "Between 4:14 and 4:22 PM", "Missing", "1 event is missing between #4,791 and #4,793", bad_tag("Line missing"), bad=True, missing=True),
        row("#4,789", "December 15, 4:14 PM", "Keys", "Created API key for Staging check", bad_tag("Doesn’t fit seal"), bad=True),
        divider,
        row("#4,788", "December 15, 3:55 PM", "Backups", "Saved hourly backup to iCloud Drive", ok_tag),
    ]
    excerpt = f'<h3 style="margin: 16px 0 7px; font-size: 14px; font-weight: 700">Where the seal stopped matching</h3>' + card(rows, "Events around the seal mismatch")
    foot = f'<p style="margin: 8px 2px 0; {SMALL}; line-height: 1.4; {MUT}">Lines emptied on purpose when you empty the trash or set a time limit are recorded in their own seal and never trigger this notice.</p>'

    exp = f'<button style="{SEC}">Export…{DOWN(p, 11)}</button>'
    body = _pref_subframe(p, [("Who can see what", "SettingsSeeWhat.dc.html")], "The log", column(sw + alert_card + excerpt + foot, wide=880, pad=14), right=exp)
    return page("The history doesn’t fit its seal", p, body, mode=mode)

# ------------------------------------------------ 6. TeamRetire (retiring a team with four open issues)
def _team_general_website(p):
    """Team settings > General for Website (WEB), behind the retire dialog."""
    pre = '<span style="display: inline-block; padding: 5px 11px; border-radius: 7px; background: var(--well); font-weight: 700">WEB</span>'
    lines = [
        form("Name", write("Website", "300px"), False, first=True),
        form("Its issues begin with", pre, False, "This can’t be changed: issues, branches and pull requests already have these letters in their names."),
        form("Retire", f'<button style="{SEC}">{p.ic("moon", 16)}Retire this team…</button>', False, "Puts Website out of the way and makes it read-only. You can bring it back at any time."),
        form("Trash", f'<button style="{SEC}">{p.ic("trash", 16)}Put this team in the trash…</button>', False, "Its projects, issues and files go with it. You can put it back."),
    ]
    base = teampage(p, "general", f'<div style="flex: 1; display: flex; justify-content: center; padding: 26px 40px 0"><div style="width: 780px; max-width: 100%">{"".join(lines)}</div></div>')
    return base.replace("Settings of Nonlinear", "Settings of Website").replace(">Nonlinear<span", ">Website<span", 1)

def TeamRetire():
    p = Page()
    open_four = [
        ("progress", "WEB-12", "Read the export file", "Merino"),
        ("review", "WEB-31", "Move screen labels to plain English", ""),
        ("todo", "WEB-42", "Fix footer spacing on small screens", ""),
        ("todo", "WEB-88", "Replace old hero sketch on front page", ""),
    ]
    issue_rows = "".join(
        f'<li style="display: flex; align-items: center; gap: 9px; min-height: 32px; padding: 2px 12px{"" if i == 0 else "; border-top: 1px solid var(--line)"}; {SMALL}">'
        f'{p.st(st, 15)}<span style="flex: none; width: 54px; {MUT}; {NUM}">{code}</span>'
        f'<span style="flex: 1; min-width: 0; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span>'
        f'{f"<span style=\"flex: none; display: inline-flex; align-items: center; gap: 5px; color: var(--prog); font-weight: 600\">{p.av(who, 18)}Claimed by {who}</span>" if who else f"<span style=\"{MUT}\">{STAT[st][0]}</span>"}'
        f'</li>'
        for i, (st, code, name, who) in enumerate(open_four)
    )
    four_box = f'<ul aria-label="Four open issues in Website" style="{UL}; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); overflow: hidden">{issue_rows}</ul>'

    move_pick = (
        f'<div style="display: flex; align-items: center; gap: 9px; margin-top: 7px; {SMALL}">'
        f'<span style="{MUT}">Move to</span>'
        f'<button aria-haspopup="listbox" style="{SEC}; height: 28px; padding: 0 9px 0 10px; {SMALL}; font-weight: 600">Nonlinear (NON){DOWN(p, 11)}</button>'
        f'<span style="{MUT}">Old WEB numbers still open them.</span></div>'
    )
    choices = (
        f'<div role="radiogroup" aria-label="What to do with the 4 open issues" style="display: flex; flex-direction: column; gap: 7px">'
        f'{purpose(True, "Move them to another team", "Moves all 4 open issues out of Website before retiring it.", move_pick)}'
        f'{purpose(False, "Cancel them", "Marks all 4 as Canceled before Website becomes read-only.")}'
        f'{purpose(False, "Leave them as they are", "Keeps them open inside Website, where nobody can change them.")}'
        f'</div>'
    )
    handoff = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 9px 12px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.42">'
        f'{p.av("Merino", 22)}'
        f'<span><strong>Merino’s claim on WEB-12 ends with a handoff</strong> as soon as you press Retire Website.</span></div>'
    )
    after = (
        f'<p style="margin: 0; {SMALL}; line-height: 1.45; {MUT}">'
        f'Website and its projects leave the sidebar and <span style="{MONO}">non next</span>, stay readable and searchable by number, and can be brought back at any time.</p>'
    )
    body = f'<div style="padding: 13px 20px 17px; display: flex; flex-direction: column; gap: 12px">{four_box}<div><h3 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">What should happen to these 4 open issues?</h3>{choices}</div>{handoff}{after}</div>'
    d = dialog(
        "Retire Website?", 620,
        title("Retire Website?", "Website has 4 open issues, and Merino is working on 1 of them.")
        + body
        + footer("Nothing is deleted.", "Cancel", f'<button style="{PRIM}">Retire Website</button>'),
    )
    return page("Retiring a team with four open issues", p, _team_general_website(p) + veil(d, 54))

# ------------------------------------------------ 7. ShareOne (+ Small, + Dark)
def _issue14_with_share(p, small=False):
    """NON-14 issue page with a Share… button in its header."""
    base = issue14(p, small)
    share_btn = f'<button aria-haspopup="dialog" style="{SEC}; height: 30px; padding: 0 10px; {SMALL}; margin-right: 6px">{p.ic("send", 14)}Share…</button>'
    marker = '<span style="position: relative; margin-left: auto">'
    assert marker in base
    return base.replace(marker, f'<span style="position: relative; margin-left: auto; display: inline-flex; align-items: center">{share_btn}', 1)

def ShareOne(small=False, mode="Light"):
    """One Share… window with both parts: Your agents, then Other people (with Who can see this first)."""
    p = Page()
    # Part 1: Your agents
    agents_bar = rad(p, "Your agents", "Can write", "Can’t see it", "Can read it", "Can suggest", "Can write", pad=7 if small else 9)
    agents_part = (
        f'<section aria-label="Your agents" style="padding: {"8px 12px" if small else "10px 14px"}; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 10px">'
        f'<span style="font-size: 14px; font-weight: 700; white-space: nowrap">Your agents</span>'
        f'{agents_bar}</div>'
        f'{"" if small else f"<p style=\"margin: 5px 0 0; {SMALL}; {MUT}\">All agents of Claims and status can read and edit NON-14.</p>"}'
        f'</section>'
    )

    # Part 2: Other people (first line is "Who can see this")
    other_head = (
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 8px; '
        f'padding-top: {2 if small else 4}px; border-top: 1px solid var(--line)">'
        f'<h3 style="margin: 0; font-size: 14px; font-weight: 700">Other people</h3>'
        f'<a href="WhoCanSeeThis.dc.html" style="{LINK}; {SMALL}">Who can see what</a></div>'
    )
    line_grid = f"display: grid; grid-template-columns: {122 if small else 138}px minmax(0, 1fr); align-items: start; gap: 10px"
    row_who = (
        f'<div style="{line_grid}"><span style="padding-top: 5px; {B}">Who can see this</span>'
        f'<div>{rad(p, "Who can see this", "People I pick", "As the rules say", "Only me", "People I pick", "Everybody I share with", pad=6 if small else 8)}</div></div>'
    )

    chip = (
        f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 6px 0 4px; '
        f'border: 1px solid var(--line); border-radius: 7px; background: var(--well); --ko: var(--well); {SMALL}; font-weight: 600">'
        f'{pic(p, "Nora", 18)}<span>Nora</span>'
        f'<button aria-label="Remove Nora" style="width: 18px; height: 18px; display: grid; place-items: center; border: 0; padding: 0; background: none; {MUT}">{p.ic("close", 11)}</button></span>'
    )
    whom_box = (
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: {30 if small else 36}px; '
        f'box-sizing: border-box; padding: 3px 10px; border: 1.5px solid var(--acc); border-radius: 8px; background: var(--card); --ko: var(--card)">'
        f'{chip}<span style="{SMALL}; {MUT}">Add another person or group{CARET}</span></div>'
    )
    sug_pill = lambda t: f'<button style="height: 23px; padding: 0 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--card); --ko: var(--card); {SMALL}; white-space: nowrap">{t}</button>'
    sugs = (
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px; {SMALL}">'
        f'<span style="{MUT}">Quick pick:</span>'
        f'{sug_pill("Design (3 people)")}'
        f'{sug_pill("Everybody in Claims and status (8)")}'
        f'<button style="{LINK}; {SMALL}; margin-left: 2px">+ Invite somebody…</button></div>'
    )

    row_whom = f'<div style="{line_grid}"><span style="padding-top: 6px; {B}">With whom</span><div>{whom_box}{sugs}</div></div>'
    row_may = (
        f'<div style="{line_grid}"><span style="padding-top: 5px; {B}">What they may do</span>'
        f'<div>{rad(p, "What they may do", "Can look", "Can look", "Can comment", "Can change", pad=9 if small else 11)}'
        f'{"" if small else f"<p style=\"margin: 4px 0 0; {SMALL}; {MUT}\">Can read NON-14, its sub-issues, comments and files. Can’t comment or change anything.</p>"}'
        f'</div></div>'
    )
    row_until = (
        f'<div style="{line_grid}"><span style="padding-top: 5px; {B}">Until when</span>'
        f'<div>{rad(p, "Until when", "No end", "No end", "7 days", "30 days", "Pick a day…", pad=9 if small else 11)}</div></div>'
    )

    # Rights in sight (never folded!)
    later_row = (
        f'<div style="padding: {6 if small else 9}px {12 if small else 14}px">'
        f'<div style="display: flex; align-items: center; gap: 6px; margin-bottom: {4 if small else 5}px">'
        f'<span style="{B}">Later changes</span>'
        f'{"" if small else f"<span style=\"{SMALL}; {MUT}\">Anything private found later waits for you while the rest goes on.</span>"}'
        f'</div>'
        f'{rad(p, "Later changes", "Go, if nothing is found", "Go, if nothing is found", "Wait for me", "Go without being looked through", pad=8 if small else 10)}'
        f'</div>'
    )
    def sw_item(label, sub, left_line=False):
        b_l = "; border-left: 1px solid var(--line); padding-left: 12px" if left_line else ""
        return (
            f'<div style="display: flex; align-items: center; gap: 8px{b_l}">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.3">'
            f'<span style="display: block; {SMALL}; {B}">{label}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></span>'
            f'<span style="flex: none; margin-right: -6px">{flip(False, label)}</span></div>'
        )
    if small:
        two_sw = (
            f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; padding: 6px 12px; border-top: 1px solid var(--line)">'
            f'{sw_item("May pass it on", "Others can join whom you didn’t pick.")}'
            f'{sw_item("May keep a copy", "Keeps a copy for good when it ends.", left_line=True)}</div>'
        )
    else:
        two_sw = (
            f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; padding: 8px 14px; border-top: 1px solid var(--line)">'
            f'{sw_item("May pass it on", "Others come in whom you didn’t choose.")}'
            f'{sw_item("May keep a copy when it ends", "They then have it for good on that day.", left_line=True)}</div>'
        )
    rights_card = f'<div style="border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card); overflow: hidden">{later_row}{two_sw}</div>'

    # Honest before-the-press well
    well_pad = "7px 11px" if small else "9px 14px"
    honest = (
        f'<div style="padding: {well_pad}; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.4; display: flex; flex-direction: column; gap: {2 if small else 3}px">'
        f'<span><strong>Goes along:</strong> NON-14, its 2 sub-issues, comments, reactions, “Done means” and 3 files.</span>'
        f'<span><strong>Never goes along:</strong> the rest of Claims and status, chats, handoffs, agent names, hours, accounts and usage.</span>'
        f'<span><strong>Keep in mind:</strong> What somebody has read or copied can’t be called back. If Nora lets their agents read this, it goes to their AI company.</span>'
        f'</div>'
    )

    body_pad = "8px 16px 10px" if small else "12px 20px 14px"
    gap_y = 6 if small else 10
    head_html = title("Share NON-14", "" if small else "Two agents can’t claim the same issue")
    if small:
        head_html = head_html.replace("padding: 19px 20px 0", "padding: 10px 16px 0")
    else:
        head_html = head_html.replace("padding: 19px 20px 0", "padding: 15px 20px 0")
    foot_html = footer(
        "Next: look through the text before anything leaves." if small else "First you’ll see the finished text with anything private blacked out.",
        "Cancel",
        f'<a href="ShareLookThrough.dc.html" style="{PRIM}">Look through and share…</a>',
    )
    if small:
        foot_html = foot_html.replace("padding: 13px 20px", "padding: 8px 16px")
    else:
        foot_html = foot_html.replace("padding: 13px 20px", "padding: 11px 20px")
    d = dialog(
        "Share NON-14", 620 if small else 650,
        head_html
        + f'<div style="padding: {body_pad}; display: flex; flex-direction: column; gap: {gap_y}px">{agents_part}{other_head}{row_who}{row_whom}{row_may}{row_until}{rights_card}{honest}</div>'
        + foot_html,
    )
    return page("Share one thing", p, _issue14_with_share(p, small) + veil(d, 8 if small else 28, 16 if small else 24), small, mode=mode, extra_css=TICKS)

# ------------------------------------------------ 8. ShareLookThrough (+ Dark)
def ShareLookThrough(mode="Light"):
    """The look-through before the first share: a chat with four blacked places of different kinds,
    one opened with Show it / Keep it black / This is no key, Let all through with key count, and unreadable files."""
    p = Page()
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
    hdr = (
        f'<header style="flex: none; display: flex; align-items: center; gap: 8px; height: 50px; box-sizing: border-box; padding: 0 20px; border-bottom: 1px solid var(--line)">'
        f'<a href="Chats.dc.html" style="{MUT}">Chats</a>{step}'
        f'<span style="{MUT}">Merino</span>{step}'
        f'<h1 style="margin: 0; font-size: 15px; font-weight: 700">Look through before sharing with Yuki</h1>'
        f'<span style="margin-left: auto; display: inline-flex; align-items: center; gap: 8px; {SMALL}; {MUT}">'
        f'{pic(p, "Yuki", 20)}<span>Yuki · Can look · Up to now (14 messages)</span></span></header>'
    )

    banner = (
        f'<div role="status" style="flex: none; display: flex; align-items: center; gap: 13px; padding: 11px 22px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; color: var(--acc)">{p.ic("seal", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<div style="{B}">4 places taken out, and 2 files Nonlinear can’t look into.</div>'
        f'<div style="{SMALL}; {MUT}">The exact text Yuki will get. Taken-out pieces are removed, never covered.</div>'
        f'</div>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Let all 4 through (1 key)</button>'
        f'</div>'
    )

    # Redaction pill helper: high contrast in light & dark (--ink bg with --card text, verified >= 4.5:1)
    def black(text, active=False):
        ring_s = "; box-shadow: 0 0 0 2.5px var(--acc)" if active else ""
        return (
            f'<button aria-expanded="{"true" if active else "false"}" '
            f'style="display: inline-flex; align-items: center; gap: 5px; margin: 1px 2px; padding: 1px 8px 2px; '
            f'border: 0; border-radius: 5px; background: var(--ink); color: var(--card); {MONO}; font-size: 13px; '
            f'font-weight: 600; vertical-align: baseline{ring_s}">{text}</button>'
        )

    opened_pop = (
        f'<div role="dialog" aria-label="Taken out: a key" style="margin: 10px 0 4px; padding: 12px 14px 13px; '
        f'border: 1.5px solid var(--acc); border-radius: 10px; background: var(--card); --ko: var(--card); '
        f'box-shadow: 0 10px 26px rgba(10, 14, 20, .14)">'
        f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px">'
        f'<span style="display: flex; color: var(--stuck)">{p.ic("key", 16)}</span>'
        f'<strong style="font-size: 14px">3 of 4 · Key</strong>'
        f'<span style="{SMALL}; {MUT}">Matched API key form</span>'
        f'<span style="margin-left: auto; {SMALL}; font-weight: 600; color: var(--done)">Kept black</span></div>'
        f'<p style="margin: 0 0 10px; {SMALL}; line-height: 1.45; {MUT}">The original text stays hidden here until you press Show it. Letting it through sends it to Yuki.</p>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Show it</button>'
        f'<button aria-pressed="true" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}; background: var(--sel); --ko: var(--sel)">{p.ic("check", 14, "color: var(--acc)")}Keep it black</button>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">This is no key</button>'
        f'</div></div>'
    )

    def chat_msg(who_label, when, body_html, is_you=False):
        bg = "background: var(--soft); --ko: var(--soft)" if is_you else "background: var(--card); --ko: var(--card); border: 1px solid var(--line)"
        return (
            f'<li style="padding: 12px 15px 13px; border-radius: 10px; {bg}">'
            f'<div style="display: flex; align-items: baseline; gap: 8px; margin-bottom: 4px; {SMALL}">'
            f'<strong style="color: var(--ink)">{who_label}</strong><span style="{MUT}">{when}</span></div>'
            f'<div style="font-size: 15px; line-height: 1.82; text-wrap: pretty">{body_html}</div></li>'
        )

    msgs = "".join([
        chat_msg(
            "You", "1:18 PM",
            f'Please check why the staging webhook failed for {black("[taken out: a mail address]")} after we rotated the key.',
            is_you=True,
        ),
        chat_msg(
            "Merino", "1:19 PM",
            f'I ran the check from {black("[taken out: a folder]")}src/claims.rs and read the request headers. '
            f'The old header still sent {black("[taken out: a key]", active=True)} on the first retry.{opened_pop}',
        ),
        chat_msg(
            "You", "1:22 PM",
            f'Good catch. Leave the notes from {black("[taken out: from another project]")} out of this change, that stays private.',
            is_you=True,
        ),
        chat_msg(
            "Merino", "1:23 PM",
            'Understood. I kept the fix inside Claims and status and attached the screenshot of the refused second claim.',
        ),
    ])
    left_col = (
        f'<section aria-label="Finished text preview" style="flex: 1; min-width: 0; box-sizing: border-box; padding: 18px 24px 16px; overflow: hidden">'
        f'<ol style="{UL}; max-width: 680px; display: flex; flex-direction: column; gap: 11px">{msgs}</ol></section>'
    )

    # Right column: Unreadable files + Findings list
    def file_row(i, ic, name, meta, on):
        return (
            f'<li style="display: flex; align-items: center; gap: 9px; padding: 8px 12px{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
            f'{realtick(p, on, f"Include {name}", 16)}'
            f'{p.ic(ic, 17, MUT)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.3"><span style="display: block; font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{meta}</span></span>'
            f'<button style="{LINK}; {SMALL}">Open</button></li>'
        )
    files_card = (
        f'<section aria-label="Files Nonlinear can’t look into">'
        f'<h2 style="margin: 0 0 4px; font-size: 14px; font-weight: 700">Files Nonlinear can’t look into (2)</h2>'
        f'<p style="margin: 0 0 8px; {SMALL}; line-height: 1.42; {MUT}">Nonlinear can’t read pictures, PDFs or films. Check them yourself, or untick to leave them out.</p>'
        f'{card([file_row(0, "proof", "who-has-it.png", "84 KB · Picture", True), file_row(1, "file", "How claims work.pdf", "310 KB · PDF", False)], "Files to check yourself")}'
        f'</section>'
    )

    findings = [
        ("1", "Mail address", "Kept black", False),
        ("2", "Folder path", "Kept black", False),
        ("3", "Key", "Open now", True),
        ("4", "Other project", "Kept black", False),
    ]
    find_rows = "".join(
        f'<li style="display: flex; align-items: center; gap: 9px; min-height: 34px; padding: 2px 12px{"" if i == 0 else "; border-top: 1px solid var(--line)"}{"; background: var(--soft); --ko: var(--soft)" if active else ""}; {SMALL}">'
        f'<span style="width: 14px; {MUT}; {NUM}">{n}</span>'
        f'<span style="flex: 1; font-weight: {700 if active else 500}">{kind}</span>'
        f'<span style="{B if active else MUT}">{state}</span></li>'
        for i, (n, kind, state, active) in enumerate(findings)
    )
    findings_card = (
        f'<section aria-label="What was found">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; margin: 0 0 6px">'
        f'<h2 style="margin: 0; font-size: 14px; font-weight: 700">Taken out (4)</h2>'
        f'<span style="{SMALL}; {MUT}">{kbd("↑", "↓")} step through</span></div>'
        f'{card([find_rows], "Places taken out")}</section>'
    )
    honest = (
        f'<p style="margin: 0; {SMALL}; line-height: 1.45; {MUT}">'
        f'The look-through knows common key forms and this Mac’s own words. It can’t know if a plain sentence is private.</p>'
    )
    right_col = (
        f'<aside aria-label="Summary of look-through" style="--ko: var(--panel); flex: 0 0 336px; box-sizing: border-box; '
        f'padding: 18px 20px; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 18px">'
        f'{files_card}{findings_card}{honest}</aside>'
    )

    bottom = (
        f'<footer style="flex: none; display: flex; align-items: center; gap: 10px; padding: 12px 22px; border-top: 1px solid var(--line); background: var(--panel)">'
        f'<span style="flex: 1; {SMALL}; {MUT}"><strong>Nothing has been sent yet.</strong> 4 places stay black, 1 file included. What Yuki reads can’t be called back.</span>'
        f'<a href="ShareChat.dc.html" style="{SEC}">Back</a>'
        f'<a href="AllShares.dc.html" style="{PRIM}">Share this text with Yuki</a></footer>'
    )

    body = sidebar(p, "chats") + main(hdr + banner + f'<div style="flex: 1; min-height: 0; display: flex">{left_col}{right_col}</div>' + bottom)
    return page("Look through before sharing", p, body, mode=mode, extra_css=TICKS)

# ------------------------------------------------ 9. ShareChat (sharing a conversation)
def ShareChat():
    """Sharing a conversation: Up to now vs From now on, too; unticked tool results and files; Can look vs Can write."""
    p = Page()
    chats_bg = sidebar(p, "chats") + main(tabs(p, ("merino", "second", "wool"), "merino") + panes(merino(p), second(p), wool(p)))

    chip = (
        f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 6px 0 4px; '
        f'border: 1px solid var(--line); border-radius: 7px; background: var(--well); --ko: var(--well); {SMALL}; font-weight: 600">'
        f'{pic(p, "Yuki", 18)}<span>Yuki</span>'
        f'<button aria-label="Remove Yuki" style="width: 18px; height: 18px; display: grid; place-items: center; border: 0; padding: 0; background: none; {MUT}">{p.ic("close", 11)}</button></span>'
    )
    whom = (
        f'<div style="display: grid; grid-template-columns: 126px minmax(0, 1fr); align-items: center; gap: 10px">'
        f'<span style="{B}">With whom</span>'
        f'<div style="display: flex; align-items: center; gap: 6px; min-height: 36px; box-sizing: border-box; padding: 4px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--card)">'
        f'{chip}<span style="{SMALL}; {MUT}">Add another person or group…</span></div></div>'
    )

    how_much = (
        f'<div><h3 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">How much of this conversation</h3>'
        f'<div role="radiogroup" aria-label="How much of this conversation" style="display: grid; grid-template-columns: 1fr 1fr; gap: 9px">'
        f'{purpose(True, "Up to now", "Only the 14 messages already here. Later messages stay on this Mac.")}'
        f'{purpose(False, "From now on, too", "New messages go after look-through. Answers go only when whole.")}'
        f'</div></div>'
    )

    def opt_tick(first, label, sub):
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 10px; padding: 9px 13px{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="padding-top: 2px">{realtick(p, False, label, 16)}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.38"><span style="display: block; {B}">{label}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></span></li>'
        )
    extras = (
        f'<div><h3 style="margin: 0 0 6px; font-size: 14px; font-weight: 700">Also include (off at first)</h3>'
        f'{card([opt_tick(True, "What tools gave back", "6 tool outputs from file reads and test runs. Checked by the look-through first."), opt_tick(False, "Files that went along", "2 files (who-has-it.png, How claims work.pdf). Nonlinear can’t look into pictures or PDFs.")], "Optional chat parts")}'
        f'</div>'
    )

    rights = (
        f'<div style="padding: 10px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 10px">'
        f'<span style="{B}">What Yuki may do</span>'
        f'{rad(p, "What Yuki may do", "Can look", "Can look", "Can write in it, too", pad=11)}</div>'
        f'<p style="margin: 6px 0 0; {SMALL}; line-height: 1.44; {MUT}">With <strong>Can look</strong>, Yuki can read this and start their own copy on their own account with “Go on from here”. '
        f'With <strong>Can write in it, too</strong>, what they write is an order for your agent and uses your plan.</p>'
        f'</div>'
    )

    until = (
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 10px">'
        f'<span style="{B}">Until when</span>'
        f'{rad(p, "Until when", "No end", "No end", "7 days", "30 days", "Pick a day…", pad=10)}</div>'
    )

    never = (
        f'<p style="margin: 0; padding: 9px 13px; border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.44">'
        f'<strong>Never goes along:</strong> Merino’s instructions, model settings, your AI account and your folder on this Mac. '
        f'What Yuki reads or copies can’t be called back.</p>'
    )

    body = f'<div style="padding: 13px 20px 16px; display: flex; flex-direction: column; gap: 11px">{whom}{how_much}{extras}{rights}{until}{never}</div>'
    d = dialog(
        "Share conversation", 640,
        title("Share conversation", "Merino · 14 messages · Started today at 1:15 PM")
        + body
        + footer("Next: look through all 14 messages before anything leaves.", "Cancel", f'<a href="ShareLookThrough.dc.html" style="{PRIM}">Look through and share…</a>'),
    )
    return page("Sharing a conversation", p, chats_bg + veil(d, 46), extra_css=TICKS)

# ------------------------------------------------ 10. AllShares (list of all shares + master switch)
def AllShares():
    """All shares in Preferences under Who can see what, with the setting that turns sharing on."""
    p = Page()
    master = (
        f'<section aria-label="Sharing with other people" style="display: flex; align-items: center; gap: 16px; '
        f'padding: 14px 16px 15px; margin-bottom: 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<span style="display: flex; align-self: flex-start; padding-top: 2px; color: var(--acc)">{p.ic("crew", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">Sharing with other people</h2>'
        f'<p style="margin: 2px 0 0; {SMALL}; {MUT}; max-width: 64ch; text-wrap: pretty">Off at first. While this is off, nothing goes out to other people; “Share…” still sets what your agents may see.</p>'
        f'<p style="margin: 5px 0 0; {SMALL}; display: flex; flex-wrap: wrap; align-items: center; gap: 6px">'
        f'<span>Uses <a href="HowItGetsUse.dc.html" style="{LINK}; {SMALL}">Your Cloudflare account</a></span>'
        f'<span style="{MUT}">·</span><span>8 people</span>'
        f'<span style="{MUT}">·</span><a href="HeldBack.dc.html" style="font-weight: 600; color: var(--prog)">2 items held back</a></p>'
        f'</div>'
        f'<span style="flex: none; margin-right: -6px">{flip(True, "Sharing with other people")}</span></section>'
    )

    toolbar = (
        f'<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 11px">'
        f'{rad(p, "Filter shares", "All (6)", "All (6)", "Projects (2)", "Single things (3)", "Chats (1)", "Held back (2)", pad=9)}'
        f'<span style="flex: 1"></span>'
        f'{find("Find a share or person", 210)}</div>'
    )

    few = lambda names: f'<span style="display: inline-flex; align-items: center; gap: 3px">{"".join(pic(p, n, 22) for n in names)}</span>'
    cols = "display: grid; grid-template-columns: minmax(0, 1.35fr) 168px 152px 160px 52px; align-items: center; gap: 12px"
    hdr = (
        f'<li style="{cols}; min-height: 30px; padding: 0 14px; background: var(--well); --ko: var(--well); {SMALL}; {MUT}; font-weight: 600">'
        f'<span>Shared thing</span><span>With whom</span><span>Rights</span><span>Status</span><span></span></li>'
    )

    def share_row(lead_ic, name, kind, people, rights_t, status_html, href=""):
        who_label = people[0] if len(people) == 1 else f"{len(people)} people"
        link_attr = f'href="{href}"' if href else 'role="link" tabindex="0"'
        return (
            f'<li style="border-top: 1px solid var(--line)">'
            f'<a {link_attr} style="{cols}; min-height: 52px; padding: 6px 14px">'
            f'<span style="display: flex; align-items: center; gap: 10px; min-width: 0">{lead_ic}'
            f'<span style="min-width: 0; line-height: 1.32"><span style="display: block; {B}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{kind}</span></span></span>'
            f'<span style="display: flex; align-items: center; gap: 7px; min-width: 0">{few(people)}<span style="{SMALL}; white-space: nowrap">{who_label}</span></span>'
            f'<span style="{SMALL}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{rights_t}</span>'
            f'<span style="{SMALL}; line-height: 1.3">{status_html}</span>'
            f'<span style="display: flex; justify-content: flex-end; {SMALL}; font-weight: 600; color: var(--acc)">Open</span></a></li>'
        )

    rows = [
        hdr,
        share_row(wave("--prog", 19), "Claims and status", "Project with its room", ["Nora", "Tomas", "Emeka"], "Change, comment, look", f'<span style="display: block; font-weight: 600; color: var(--prog)">1 item held back</span><span style="{MUT}">No end</span>', "HeldBack.dc.html"),
        share_row(wave("--rev", 19), "Phone app", "Project with its room", ["Nora"], "Can change", f'<span style="display: block; font-weight: 600; color: var(--prog)">1 item held back</span><span style="{MUT}">No end</span>', "HeldBack.dc.html"),
        share_row(p.ic("docs", 18, MUT), "How claims work", "Page · Claims and status", ["Ines", "Ravi", "Hana"], "Comment, look", f'<span>Looked yesterday</span><br><span style="{MUT}">Good until January 23</span>', "ShareDetail.dc.html"),
        share_row(p.ic("mock", 18, MUT), "Answer from the lock screen", "Canvas · Phone app", ["Ines"], "Can change", f'<span>Looked today, 11:05 AM</span><br><span style="{MUT}">No end</span>'),
        share_row(p.ic("comment", 18, MUT), "Merino, double claims", "Conversation · Up to now", ["Yuki"], "Can look", f'<span>Looked Monday</span><br><span style="{MUT}">No end</span>'),
        share_row(p.ic("file", 18, MUT), "4 files on NON-14", "Files · Claims and status", ["Luca"], "Can look", f'<span>Looked December 12</span><br><span style="{MUT}">Good until December 31</span>'),
    ]
    foot = (
        f'<p style="margin: 10px 2px 0; {SMALL}; line-height: 1.45; {MUT}">'
        f'Stopping a share works at once and clears the other person’s copy at next contact. What they have read or copied can’t be called back. '
        f'Each person also stands on <a href="WhoCanGetIn.dc.html" style="{LINK}; {SMALL}">Who can get in</a>.</p>'
    )
    right = f'<a href="SeeAsThey.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">See yourself as somebody else…</a>'
    body = _pref_subframe(
        p, [("Who can see what", "SettingsSeeWhat.dc.html")], "All shares",
        column(master + toolbar + card(rows, "All shares") + foot, wide=880, pad=16),
        right=right,
    )
    return page("All shares", p, body)

# ------------------------------------------------ 11. ShareDetail (a share's own page)
def ShareDetail():
    """A share's own page: who has it, since when, last looked, right, until when, held back, Stop sharing."""
    p = Page()
    meta_item = lambda k, v: f'<div><dt style="display: flex; align-items: center; gap: 2px; min-height: 18px; {SMALL}; {MUT}">{k}</dt><dd style="margin: 2px 0 0; font-size: 14px; font-weight: 600">{v}</dd></div>'
    top_card = (
        f'<section aria-label="Share overview" style="padding: 15px 18px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 13px">'
        f'<span style="width: 38px; height: 38px; display: grid; place-items: center; border-radius: 9px; background: var(--well); --ko: var(--well); color: var(--acc)">{p.ic("docs", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.35">'
        f'<h2 style="margin: 0; font-size: 17px; font-weight: 700">How claims work</h2>'
        f'<span style="{SMALL}; {MUT}">Page in Claims and status · Shared with Ines (@ines)</span></div>'
        f'<span style="display: inline-flex; align-items: center; gap: 7px">{pic(p, "Ines", 28)}<span style="{SMALL}; {MUT}">Also Ravi and Hana</span></span></div>'
        f'<dl style="margin: 13px 0 0; padding-top: 12px; border-top: 1px solid var(--line); display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px">'
        f'{meta_item("Shared since", "December 12, 2026")}'
        f'{meta_item("Last looked", "Yesterday, 4:18 PM")}'
        f'{meta_item("Look-through" + info("Look-through"), "On · nothing held")}'
        f'{meta_item("Delivery", "Up to date")}'
        f'</dl></section>'
    )

    def set_row(first, label, sub, right_ctrl):
        sub_h = f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}; max-width: 54ch">{sub}</span>' if sub else ""
        return (
            f'<li style="display: flex; align-items: center; gap: 14px; min-height: 48px; padding: 9px 16px{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.38"><span style="display: block; {B}">{label}</span>{sub_h}</span>'
            f'<span style="flex: none; display: inline-flex; align-items: center; gap: 8px">{right_ctrl}</span></li>'
        )
    until_ctrl = (
        f'{rad(p, "Until when", "Pick a day…", "No end", "7 days", "30 days", "Pick a day…", pad=8)}'
        f'<span style="padding: 4px 9px; border-radius: 7px; background: var(--soft); --ko: var(--soft); {SMALL}; {B}; white-space: nowrap">Good until January 23</span>'
    )
    settings_card = card([
        set_row(True, "What Ines may do", "Can read this page and leave notes on it. Can’t edit the text.", rad(p, "What Ines may do", "Can comment", "Can look", "Can comment", "Can change", pad=10)),
        set_row(False, "Until when", "Ends after that day, or as soon as this Mac wakes.", until_ctrl),
        set_row(False, "Later changes", "What the look-through finds waits for you in Inbox while the rest goes on.", rad(p, "Later changes", "Go, if nothing is found", "Go, if nothing is found", "Wait for me", "Go without being looked through", pad=8)),
        set_row(False, "May pass it on", "Then others come in whom you didn’t choose.", f'<span style="margin-right: -6px">{flip(False, "May pass it on")}</span>'),
        set_row(False, "May keep a copy when it ends", "They then have it for good, as it is on that day.", f'<span style="margin-right: -6px">{flip(False, "May keep a copy when it ends")}</span>'),
    ], "Share settings")

    held_card = (
        f'<div style="display: flex; align-items: center; gap: 11px; padding: 11px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{p.st("done", 17)}'
        f'<span style="flex: 1; font-size: 14px"><strong>Nothing held back</strong> on this share.</span>'
        f'<a href="HeldBack.dc.html" style="{LINK}; {SMALL}">See 2 held items in Inbox</a></div>'
    )

    goes_box = (
        f'<div style="padding: 11px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.48; display: flex; flex-direction: column; gap: 4px">'
        f'<span><strong>Goes along:</strong> this page’s text, pictures and versions from December 12 onward. Pages inside it stay on this Mac.</span>'
        f'<span><strong>Stopping this share:</strong> works at once and clears Ines’s copy at next contact. What Ines has already read or copied can’t be called back.</span>'
        f'</div>'
    )

    stop_btn = _red_sec("Stop sharing…")
    body = _pref_subframe(
        p,
        [("Who can see what", "SettingsSeeWhat.dc.html"), ("All shares", "AllShares.dc.html")],
        "How claims work",
        column(f'<div style="display: flex; flex-direction: column; gap: 13px">{top_card}{settings_card}{held_card}{goes_box}</div>', wide=860, pad=16),
        right=stop_btn,
    )
    return page("A share’s own page", p, body)

# ------------------------------------------------ 12. HeldBack (in Inbox and on the thing)
def HeldBack():
    """Held back: one line in Inbox (never showing the secret), and the opened held-back card on NON-14."""
    p = Page()
    h_grp = lambda t, when: f'<h2 style="margin: 0; padding: 0 12px 2px; display: flex; justify-content: space-between; align-items: baseline; font-size: 15px; font-weight: 700">{t}<span style="{SMALL}; font-weight: 400; {MUT}">{when}</span></h2>'
    sub_h = lambda t, n: f'<h3 style="margin: 0; padding: 8px 12px 3px; {SMALL}; font-weight: 500; {MUT}">{t} <span style="font-weight: 400">{n}</span></h3>'

    held_key = (
        f'<a href="HeldBack.dc.html" aria-current="true" style="display: flex; gap: 11px; padding: 7px 12px; border-radius: 9px; background: var(--sel); --ko: var(--sel)">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("key", 17)}</span>'
        f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="display: flex; justify-content: space-between; gap: 10px"><span style="font-weight: 600">Held back: something that looks like a key</span><span style="flex: none; {SMALL}; {MUT}">2:34 PM</span></span>'
        f'<span style="display: flex; align-items: center; justify-content: space-between; gap: 10px; {SMALL}; {MUT}"><span>NON-14, Two agents can’t claim the same issue</span>'
        f'<span role="img" aria-label="New" style="flex: none; width: 8px; height: 8px; border-radius: 4px; background: var(--acc)"></span></span></span></a>'
    )
    held_pic = (
        f'<a href="HeldBack.dc.html" style="display: flex; gap: 11px; padding: 7px 12px; border-radius: 9px">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("proof", 17)}</span>'
        f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="display: flex; justify-content: space-between; gap: 10px"><span style="font-weight: 600">Held back: a picture Nonlinear can’t read</span><span style="flex: none; {SMALL}; {MUT}">2:28 PM</span></span>'
        f'<span style="display: flex; align-items: center; justify-content: space-between; gap: 10px; {SMALL}; {MUT}"><span>Phone app · lock-screen-v3.png</span>'
        f'<span role="img" aria-label="New" style="flex: none; width: 8px; height: 8px; border-radius: 4px; background: var(--acc)"></span></span></span></a>'
    )

    look_rows = "".join(news(p, *a, on=False) for a in LOOK)
    well_rows = "".join(news(p, *a, on=False) for a in WELL[:5])
    before_rows = "".join(news(p, *a, new=False) for a in BEFORE)

    left = (
        f'<section aria-label="What happened" style="flex: 0 0 404px; box-sizing: border-box; padding: 14px 10px 0; '
        f'border-right: 1px solid var(--line); overflow: hidden; display: flex; flex-direction: column; gap: 14px">'
        f'<div>{h_grp("While you were away", "Since 11:20 AM")}'
        f'{sub_h("May need a look", len(LOOK) + 2)}{held_key}{held_pic}{look_rows}'
        f'{sub_h("Went well", len(WELL))}{well_rows}</div>'
        f'<div>{h_grp("Before that", "")}{before_rows}</div></section>'
    )

    # Right side: exact held-back card as it also appears on NON-14
    black_tok = (
        f'<span style="display: inline-block; margin: 0 2px; padding: 1px 8px 2px; border-radius: 5px; '
        f'background: var(--ink); color: var(--card); {MONO}; font-size: 13px; font-weight: 600">[taken out: a key]</span>'
    )
    status_box = (
        f'<div role="status" style="display: flex; gap: 12px; padding: 13px 16px; border: 1px solid var(--prog); border-radius: 10px; background: var(--well); --ko: var(--well); line-height: 1.48">'
        f'<span style="flex: none; padding-top: 2px; color: var(--prog)">{p.ic("key", 19)}</span>'
        f'<div><strong>1 comment is held back. The rest of NON-14 went on to 3 people.</strong><br>'
        f'<span style="{SMALL}; {MUT}">The look-through found something that looks like a key in your comment from 2:34 PM. Nothing of this comment has left your Mac.</span></div></div>'
    )
    piece_card = (
        f'<section aria-label="Held comment on NON-14" style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 9px; padding: 10px 16px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'{p.av("Fred", 20)}<strong>Your comment on NON-14</strong><span style="{MUT}">Today, 2:34 PM · Matched API key form</span>'
        f'<button style="{SEC}; height: 26px; padding: 0 9px; {SMALL}; margin-left: auto">Show it</button></div>'
        f'<div style="padding: 14px 16px; font-size: 15px; line-height: 1.55; max-width: 64ch">'
        f'“Tried the staging endpoint with {black_tok} and both claims resolved in 4 ms.”</div>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 12px 16px 14px; border-top: 1px solid var(--line)">'
        f'<button style="{SEC}">{p.ic("seal", 15, "color: var(--done)")}Send with it blacked out</button>'
        f'<button style="{SEC}">Let it through as is</button>'
        f'<button style="{SEC}">Keep it on this Mac only</button>'
        f'</div></section>'
    )
    pic_card = (
        f'<section aria-label="Also held back on Phone app" style="display: flex; align-items: center; gap: 12px; padding: 12px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<span style="flex: none; color: var(--prog)">{p.ic("proof", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="display: block; {B}">Also held back: lock-screen-v3.png</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Added to Phone app (112 KB). Nonlinear can’t read pictures. Look yourself before sending.</span></div>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Look at picture</button></section>'
    )
    three_pics = f'<span style="display: inline-flex; align-items: center; gap: 4px">{"".join(pic(p, n, 24) for n in ("Nora", "Tomas", "Emeka"))}</span>'
    right = (
        f'<article style="flex: 1; min-width: 0; box-sizing: border-box; padding: 26px 38px; display: flex; flex-direction: column; gap: 16px">'
        f'<div style="display: flex; align-items: center; gap: 12px">'
        f'<span style="width: 44px; height: 44px; display: grid; place-items: center; border-radius: 11px; background: var(--well); --ko: var(--well); color: var(--prog)">{p.ic("seal", 24)}</span>'
        f'<div style="min-width: 0"><h2 style="margin: 0; font-size: 22px; line-height: 1.22; font-weight: 700">Held back on NON-14</h2>'
        f'<span style="{SMALL}; {MUT}">Shared in Claims and status with Nora, Tomas and Emeka</span></div>'
        f'<span style="margin-left: auto">{three_pics}</span></div>'
        f'{status_box}{piece_card}{pic_card}'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">'
        f'<a href="IssuePage.dc.html" style="{SEC}">{p.ic("mine", 16)}Open NON-14</a>'
        f'<a href="AllShares.dc.html" style="{SEC}">Share settings…</a>'
        f'<span style="{SMALL}; {MUT}; margin-left: 6px">Your Inbox line never shows the secret itself.</span></div></article>'
    )

    bar = top("Inbox", "What happened. Nothing here waits for an answer.", f'<button style="{SEC}">{p.ic("check", 16)}Mark all as read</button>')
    side = sidebar(p, "inbox")
    assert ">12</span>" in side
    side = side.replace(">12</span>", ">14</span>", 1)
    return page("Held back", p, side + main(bar + f'<div style="flex: 1; min-height: 0; display: flex">{left}{right}</div>'))

# ------------------------------------------------ Export rows for build.py (set shares)
SH = [
 [
  ("WhoCanGetIn", "Who can get in (all six kinds)", WhoCanGetIn, False),
  ("CloseOneDoor", "Closing one way in", CloseOneDoor, False),
  ("CloseAllDoors", "Close everything but this window", CloseAllDoors, False),
  ("WhoCanGetInDark", "Who can get in, dark", lambda: WhoCanGetIn(mode="Dark"), False),
  ("WhoCanGetInSmall", "Who can get in, small window", lambda: WhoCanGetIn(True), True),
 ],
 [
  ("SecurityLog", "The security log, one line opened and how long it is kept", SecurityLog, False),
  ("SealBroken", "The history doesn’t fit its seal", SealBroken, False),
  ("TeamRetire", "Retiring a team with four open issues", TeamRetire, False),
  ("SecurityLogDark", "The security log, dark", lambda: SecurityLog(mode="Dark"), False),
  ("SealBrokenDark", "The history doesn’t fit its seal, dark", lambda: SealBroken("Dark"), False),
  ("SecurityLogSmall", "The security log, small window", lambda: SecurityLog(True), True),
 ],
 [
  ("ShareOne", "Share one thing", ShareOne, False),
  ("ShareLookThrough", "Look through before sharing", ShareLookThrough, False),
  ("ShareChat", "Sharing a conversation", ShareChat, False),
  ("AllShares", "All shares in Preferences", AllShares, False),
  ("ShareDetail", "A share’s own page", ShareDetail, False),
  ("HeldBack", "Held back in Inbox and on the thing", HeldBack, False),
  ("ShareOneDark", "Share one thing, dark", lambda: ShareOne(mode="Dark"), False),
  ("ShareLookThroughDark", "Look through before sharing, dark", lambda: ShareLookThrough("Dark"), False),
  ("ShareOneSmall", "Share one thing, small window", lambda: ShareOne(True), True),
 ],
]
SH = [[(name, title_, _wrap_draw(draw), small) for name, title_, draw, small in row] for row in SH]
