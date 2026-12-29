"""Stage 2 phone states and four small settings screens (set held3):
on the phone (390 x 844, plus three at 320 x 568 and one in dark):
"Looking for your Mac", "Your Mac doesn't know this phone. Pair it again.",
camera refused while pairing, "Do it again" after taking back / backup restore,
what stands there after the last thing of "Go through all" ("Nothing waits for you"),
a file that is only on the Mac and long text cut at 4 KB ("The rest is on your Mac"),
changing the hours of the night in This phone ("Notices at night", "Never quiet") together with
"How long an answer waits, so that I can take it back" and "What stays on this phone",
and the editable single-line field above "Accept" ("What you saw. It goes along with Accept.");
on the Mac (1440 x 900, plus 960 x 640 and dark):
Preferences > Phones in the grouped left list with the four levels of "What this phone may do"
and the folded "More options" (closed and open), plus the hourly integrity mismatch state
("The phone app's files online aren't ours"),
the bell on a project with its three levels,
a page for a damaged file ("Put it back from a backup", "Show it in Finder", "Keep it as it is"),
and in AI accounts: the switch "Also my Anthropic profiles on this Mac" (off at first, with its
real-money sentence) and Gemini when it isn't signed in (the gray line and what to press).
Today is Friday, December 18, 2026, matching settings_list.py, walks.py and careful.py."""
import datetime
from kit import *
import settings_list as sl  # brings earlier little-i texts in order
import accounts as ac
import accounts_more as am
import companies as co
import daily
import files as fl
import icon
import phone as ph
import rest
import routing as rt
from board import ISS, issue_link
from chats import SMALL, UL, ring
from screens import MUT

TODAY = datetime.date(2026, 12, 18)
assert TODAY.strftime("%A") == "Friday"
assert datetime.date(2026, 12, 15).strftime("%A") == "Tuesday"
assert datetime.date(2026, 12, 22).strftime("%A") == "Tuesday"
assert datetime.date(2027, 1, 9).strftime("%A") == "Saturday"

HELD3_INFO = {}
assert all(len(t) <= 240 for t in HELD3_INFO.values())


def _held3_told(draw):
    """Wraps a drawing with tooltip support without changing earlier files' numbering."""
    def run():
        before = dict(rt.INFO)
        rt.INFO.update(HELD3_INFO)
        try:
            return draw()
        finally:
            rt.INFO.clear()
            rt.INFO.update(before)
    return rt.told(run)


# ================================================================
# Shared phone helpers (reusing phone.py's parts and adapting cleanly to 320 x 568)
# ================================================================

PHONE_RISK = (
    "Whoever has your unlocked phone, or gets into the account that your phone’s app comes from, "
    "can speak to your agents as you."
)
PHONE_RISK_PROGRAMS = "They can start programs on this Mac."

PHONE_LEVELS = [
    ("Answer and comment", "Answer questions, comment on issues, and read everything."),
    ("The daily work", "Also create and edit issues, accept checks, end claims, and move to trash."),
    ("Also allow and start agents", "Also allow agent actions, say yes to a goal’s plan, and wake resting work."),
    ("Everything I can do on the Mac", "Also empty trash, manage crew, accounts, hooks, backups, folders and phones."),
]


def _phead(p, title_t, small=False, extra=""):
    """Phone page header, tuned for 320 x 568 when small is True."""
    if not small:
        return ph.head(p, title_t, extra)
    me = f'<a {ph.to("PhoneSettings")} aria-label="Settings of this phone" style="{ph.ROUND}; margin-right: -6px">{p.av("Fred", 30)}</a>'
    return (
        f'<header style="flex: none; display: flex; align-items: center; gap: 4px; padding: 24px 14px 4px">'
        f'<h1 style="flex: 1; margin: 0; font-size: 23px; line-height: 1.18; font-weight: 700">{title_t}</h1>'
        f'{extra}{me}</header>'
    )


def _ptabs(p, on, n=4, new=True, small=False):
    """Four bottom tabs, with tight bottom padding on 320 x 568 (no home indicator)."""
    h = ph.tabs(p, on, n, new)
    if small:
        h = h.replace("padding: 6px 8px 28px", "padding: 4px 4px 6px")
        h = h.replace("min-height: 50px", "min-height: 46px")
    return h


def _pwaitrow(p, who, n, when, t, href="", first=False, small=False):
    if not small:
        return ph.waitrow(p, who, n, when, t, href, first=first)
    return (
        f'<a {href} style="display: flex; gap: 10px; padding: 9px 0 10px; '
        f'{"" if first else "border-top: 1px solid var(--line)"}">'
        f'{p.av(who, 34)}'
        f'<span style="flex: 1; min-width: 0">'
        f'<span style="display: flex; justify-content: space-between; font-size: 14px; {MUT}"><span>{who}, NON-{n}</span><span>{when}</span></span>'
        f'<span style="display: block; font-size: 15px; line-height: 1.28; font-weight: 600">{t}</span>'
        f'</span></a>'
    )


# ================================================================
# 1. Phone: "Looking for your Mac" (+ 320 x 568 Small)
# ================================================================

def PhoneLooking(small=False):
    """Phone opened or returned to front: waiting for a fresh sealed step from the Mac while all buttons stay active."""
    p = Page()
    ask = (
        _pwaitrow(p, "Jacob", 15, "8 min", ph.Q15, ph.at(15), first=True, small=small)
        + _pwaitrow(p, "Weld", 21, "25 min", ph.Q21, ph.at(21), small=small)
        + ("" if small else _pwaitrow(p, "Romney", 9, "1 hr", "Which pencil line do you like: thin or medium?"))
    )
    check_rows = _pwaitrow(p, "Merino", 6, "Yesterday", ISS[6][2], ph.at(6), first=True, small=small)
    passed_rows = "" if small else ph.part(
        "Passed on for you", 1,
        ph.waitrow(p, "Merino", 6, "20 min", "OK to remove 3 finished worktrees?", ph.to("PhoneSaid"), first=True),
    )
    list_html = ph.part("To answer", 3, ask) + ph.part("To check", 1, check_rows) + passed_rows
    pad_scroll = "2px 14px 0" if small else f"6px {ph.PAD}px 0"
    go_btn = (
        f'<a {ph.at(15)} style="{ph.YES}; min-height: {46 if small else 52}px; font-size: {16 if small else 17}px">Go through all 4</a>'
    )
    go_dock = ph.low(go_btn, False, "6px 12px 8px" if small else "8px 16px 12px")
    looking_band = (
        f'<div role="status" style="flex: none; display: flex; align-items: center; gap: {10 if small else 12}px; '
        f'min-height: {48 if small else 56}px; box-sizing: border-box; padding: {"7px 14px" if small else "8px 18px"}; '
        f'border-top: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">'
        f'{ph.SPIN}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.3">'
        f'<strong style="font-size: {15 if small else 16}px; font-weight: 700">Looking for your Mac…</strong><br>'
        f'<span style="font-size: {13 if small else 15}px">As of 2:44 PM. You can still answer and read.</span>'
        f'</span></div>'
    )
    body = _phead(p, "Waiting on you", small) + ph.goes_on(list_html, pad_scroll) + go_dock + looking_band + _ptabs(p, "waiting", 4, True, small)
    return ph.screen("looking for your Mac", p, body, small=small)


# ================================================================
# 2. Phone: "Your Mac doesn't know this phone. Pair it again."
# ================================================================

def PhoneUnknown():
    """Unknown or empty online box: never trusted to wipe local data. Keeps everything on this phone safely."""
    p = Page()
    why_box = (
        f'<div style="padding: 15px 16px; border-radius: 16px; background: var(--well); --ko: var(--well); '
        f'display: flex; flex-direction: column; gap: 8px">'
        f'<p style="margin: 0; font-size: 16px; line-height: 1.45; font-weight: 600">Everything on this phone is still here</p>'
        f'<p style="margin: 0; font-size: 15px; line-height: 1.45; {MUT}">'
        f'Your 42 open issues and 2 answers waiting to be sent were kept. Nonlinear only clears a phone when your Mac cancels it.</p>'
        f'<p style="margin: 0; font-size: 15px; line-height: 1.45; {MUT}">'
        f'This can happen after going back to a backup on your Mac, moving to another Mac, or if your Mac lost its key.</p>'
        f'</div>'
    )
    body = (
        f'<div style="flex: 1; padding: 86px 26px 0; display: flex; flex-direction: column; gap: 18px">'
        f'<span style="display: flex">{icon.tool(70)}</span>'
        f'<div style="display: flex; flex-direction: column; gap: 9px">'
        f'{ph.h2("Your Mac doesn’t know this phone", "font-size: 27px; line-height: 1.18")}'
        f'<p style="margin: 0; font-size: 17px; line-height: 1.5">Pair it again to reconnect. On your Mac: Preferences, Phones, Add a phone.</p>'
        f'</div>'
        f'{why_box}'
        f'</div>'
    )
    acts = (
        f'<a {ph.to("PhoneScan")} style="{ph.YES}">Pair it again</a>'
        f'<a {ph.to("PhoneWaits")} style="{ph.OTHER_}">Look at what is here</a>'
    )
    return ph.screen("Mac doesn’t know this phone", p, body + ph.low(acts, False, "12px 16px 38px"))


# ================================================================
# 3. Phone: Camera refused while pairing
# ================================================================

def PhoneCameraRefused():
    """Dedicated state when the iPhone refuses camera access while pairing, with direct photo and paste fallbacks."""
    p = Page()
    mark = (
        f'<span aria-hidden="true" style="width: 58px; height: 58px; display: grid; place-items: center; '
        f'border-radius: 16px; background: var(--well); --ko: var(--well); color: var(--prog)">'
        f'{p.ic("blocked", 30)}</span>'
    )
    how = ph.steps(
        "Open <strong>Settings</strong> on this iPhone.",
        "Find <strong>Safari</strong>, then <strong>Camera</strong>, and choose <strong>Allow</strong>.",
        "Come back here and try the camera again.",
    )
    how_box = (
        f'<div style="padding: 16px; border-radius: 16px; background: var(--well); --ko: var(--well); '
        f'display: flex; flex-direction: column; gap: 12px">'
        f'<h3 style="margin: 0; font-size: 16px; font-weight: 700">To allow the camera</h3>'
        f'{how.replace("min-height: 52px", "min-height: 36px").replace("font-size: 17px", "font-size: 15px")}'
        f'</div>'
    )
    body = (
        ph.back(p, "Back", where="PhoneAdd")
        + f'<div style="flex: 1; padding: 14px 24px 0; display: flex; flex-direction: column; gap: 16px">'
        + mark
        + f'<div style="display: flex; flex-direction: column; gap: 8px">'
        + ph.h2("Camera access is off", "font-size: 27px; line-height: 1.18")
        + '<p style="margin: 0; font-size: 17px; line-height: 1.48">Nonlinear needs the camera to scan the picture on your Mac. You can allow it in Settings, or pair without the camera below.</p>'
        + '</div>'
        + how_box
        + '</div>'
    )
    fallbacks = (
        f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">'
        f'<button style="{ph.OTHER_}; font-size: 16px; padding: 6px">{p.ic("proof", 20)}Use a photo</button>'
        f'<a {ph.to("PhonePaste")} style="{ph.YES}; font-size: 16px; padding: 6px">{p.ic("same", 20)}Paste the code</a>'
        f'</div>'
        f'<a {ph.to("PhoneScan")} style="{ph.BIG}; min-height: 44px; font-size: 16px; font-weight: 600; color: var(--acc)">Try camera again</a>'
    )
    return ph.screen("camera refused while pairing", p, body + ph.low(fallbacks, True, "12px 16px 34px"))


# ================================================================
# 4. Phone: "Do it again" after taking back / backup restore
# ================================================================

def PhoneDoItAgain():
    """After the Mac went back to an earlier backup or was paired anew, unconfirmed mail waits with Do it again or Leave it."""
    p = Page()
    def item_card(who, title_t, about, quote, when):
        return (
            f'<li style="padding: 14px 16px; border: 1px solid var(--line); border-radius: 16px; '
            f'background: var(--card); --ko: var(--card); display: flex; flex-direction: column; gap: 10px">'
            f'<div style="display: flex; align-items: flex-start; gap: 12px">'
            f'{p.av(who, 38)}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.35">'
            f'<div style="display: flex; justify-content: space-between; gap: 8px; font-size: 15px; {MUT}"><span>{about}</span><span>{when}</span></div>'
            f'<strong style="display: block; margin-top: 2px; font-size: 16px">{title_t}</strong>'
            f'<p style="margin: 3px 0 0; font-size: 16px; line-height: 1.4">{quote}</p>'
            f'</div></div>'
            f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding-top: 4px">'
            f'<button style="{ph.OTHER_}; min-height: 44px; font-size: 16px; padding: 6px 10px">Leave it</button>'
            f'<button style="{ph.OTHER_}; min-height: 44px; font-size: 16px; padding: 6px 10px; border-color: var(--acc); color: var(--acc); font-weight: 700">Do it again</button>'
            f'</div></li>'
        )
    items = (
        item_card("Jacob", "Your answer to Jacob", "NON-15", "“Keep them for a day”", "2:38 PM")
        + item_card("Merino", "Your comment", "NON-14", "“Try it with 500, too.”", "2:41 PM")
    )
    inner = (
        f'<div style="display: flex; flex-direction: column; gap: 14px">'
        f'<div style="display: flex; flex-direction: column; gap: 8px">'
        f'{ph.h2("Do these 2 things again?", "font-size: 26px; line-height: 1.2")}'
        f'<p style="margin: 0; font-size: 16px; line-height: 1.48">Your Mac went back to an earlier backup, so it can’t tell whether these arrived. Choose each one, or do all of them below.</p>'
        f'</div>'
        f'<ul style="{UL}; display: flex; flex-direction: column; gap: 12px">{items}</ul>'
        f'{ph.small("Each change keeps its own number, so your Mac never runs the same one twice.")}'
        f'</div>'
    )
    foot = (
        f'<button style="{ph.YES}">Do both again</button>'
        f'<button style="{ph.OTHER_}">Leave all</button>'
    )
    body = ph.back(p, "Waiting") + ph.goes_on(inner, f"8px {ph.PAD}px 0") + ph.low(foot)
    return ph.screen("do it again after taking back", p, body)


# ================================================================
# 5. Phone: End of "Go through all" ("Nothing waits for you")
# ================================================================

def PhoneAllDone():
    """After the last thing of Go through all: Nothing waits for you, with the 5-second Take back toast for the last check."""
    p = Page()
    toast = (
        f'<div role="status" style="display: flex; align-items: center; gap: 11px; margin: 4px 0 0; '
        f'padding: 8px 6px 8px 14px; border-radius: 14px; background: var(--soft); --ko: var(--soft)">'
        f'{p.st("done", 22)}'
        f'<span style="flex: 1; font-size: 15px; line-height: 1.35"><strong>Accepted NON-6</strong><br>Goes to Merino in 5 seconds</span>'
        f'<button style="{ph.TEXT_}; font-size: 16px; font-weight: 600; color: var(--acc)">Take back</button>'
        f'</div>'
    )
    done_mark = (
        f'<span aria-hidden="true" style="width: 64px; height: 64px; display: grid; place-items: center; '
        f'border-radius: 32px; background: var(--well); --ko: var(--well)">{p.st("done", 36)}</span>'
    )
    summary = (
        f'<div style="width: 100%; box-sizing: border-box; padding: 14px 16px; border-radius: 14px; '
        f'background: var(--well); --ko: var(--well); text-align: left; display: flex; flex-direction: column; gap: 5px">'
        f'<span style="font-size: 15px; font-weight: 600">Done just now</span>'
        f'<span style="font-size: 15px; line-height: 1.45; {MUT}">3 questions answered · 1 issue accepted</span>'
        f'</div>'
    )
    center = (
        f'<div style="flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; '
        f'text-align: center; gap: 14px; padding: 0 12px 24px">'
        f'{done_mark}'
        f'{ph.h2("Nothing waits for you", "font-size: 27px; line-height: 1.18")}'
        f'<p style="margin: 0; font-size: 17px; line-height: 1.5; {MUT}; max-width: 28ch">'
        f'You went through all 4. Your agents have what they need.</p>'
        f'{summary}'
        f'</div>'
    )
    body = (
        ph.back(p, "Waiting")
        + f'<div style="flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 8px {ph.PAD}px 0">{toast}{center}</div>'
        + ph.low(
            f'<a {ph.to("PhoneWaits")} style="{ph.YES}">Back to Waiting</a>'
            f'<a {ph.to("PhoneList")} style="{ph.OTHER_}">Go to Issues</a>',
            False, "12px 16px 36px",
        )
    )
    return ph.screen("end of Go through all", p, body)


# ================================================================
# 6. Phone: File only on the Mac & long text cut at 4 KB
# ================================================================

def PhoneMacFile():
    """Issue NON-14 on the phone with a film only on the Mac, an archive that stays on the Mac, and text cut at 4 KB."""
    p = Page()
    top_ = (
        f'<div style="flex: none; padding: 2px {ph.PAD}px 11px; border-bottom: 1px solid var(--line)">'
        f'<h1 style="margin: 0; font-size: 17px; line-height: 1.3; font-weight: 700">{ISS[14][2]}</h1></div>'
    )
    def file_card(ic_name, name, meta, state_t, action_html="", first=False):
        return (
            f'<li style="display: flex; align-items: center; gap: 12px; min-height: 64px; box-sizing: border-box; '
            f'padding: 10px 14px; {"" if first else "border-top: 1px solid var(--line)"}">'
            f'<span style="width: 38px; height: 38px; display: grid; place-items: center; border-radius: 10px; '
            f'background: var(--well); --ko: var(--well); color: var(--acc)">{p.ic(ic_name, 20)}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.32">'
            f'<span style="display: block; font-size: 16px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{name}</span>'
            f'<span style="display: block; font-size: 14px; {MUT}">{meta} · {state_t}</span>'
            f'</span>{action_html}</li>'
        )
    fetch_btn = (
        f'<button style="flex: none; min-height: 44px; padding: 0 14px; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--card); --ko: var(--card); font-size: 15px; font-weight: 600; color: var(--acc); white-space: nowrap">Fetch</button>'
    )
    files_box = (
        f'<section><h2 style="margin: 0 0 8px; font-size: 16px; font-weight: 700">Files</h2>'
        f'<ul style="{UL}; border: 1px solid var(--line); border-radius: 16px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{file_card("film", "app-closes-mid-claim.mov", "2.4 MB", "On your Mac", fetch_btn, first=True)}'
        f'{file_card("file", "old-board.zip", "3.0 MB", "It stays on your Mac")}'
        f'</ul>'
        f'{ph.small("Files stay on your Mac until you ask for them. Archives can’t open on an iPhone.", "margin-top: 7px")}'
        f'</section>'
    )

    csv_lines = [
        "agent,try,issue,answer,who_has_it,ms",
        "agent-a,1,NON-14,has it,,4",
        "agent-b,1,NON-14,refused,agent-a,3",
        "agent-a,2,NON-14,has it,,5",
        "agent-b,2,NON-14,refused,agent-a,4",
        "agent-a,3,NON-14,has it,,3",
        "agent-b,3,NON-14,refused,agent-a,5",
    ]
    code_html = "".join(
        f'<span style="display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{row}</span>'
        for row in csv_lines
    )
    cut_band = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 11px 14px; '
        f'border-top: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.32">'
        f'<strong style="display: block; font-size: 15px">The rest is on your Mac</strong>'
        f'<span style="font-size: 14px">Showing the first 4 KB of 12 KB</span>'
        f'</div>'
        f'<button style="flex: none; min-height: 44px; padding: 0 14px; border: 0; border-radius: 10px; '
        f'background: var(--acc); color: var(--onacc); --ko: var(--acc); font-size: 15px; font-weight: 600; white-space: nowrap">Fetch the rest</button>'
        f'</div>'
    )
    text_box = (
        f'<section><div style="display: flex; align-items: baseline; justify-content: space-between; margin: 0 0 8px">'
        f'<h2 style="margin: 0; font-size: 16px; font-weight: 700">claim-test.csv</h2>'
        f'<span style="font-size: 14px; {MUT}">Version 2 · 12 KB</span></div>'
        f'<div style="border: 1px solid var(--line); border-radius: 16px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<code style="display: block; padding: 12px 14px; {fl.MONO}; font-size: 13px; line-height: 1.55; color: var(--ink)">{code_html}</code>'
        f'{cut_band}'
        f'</div></section>'
    )
    inner = f'<div style="display: flex; flex-direction: column; gap: 18px">{files_box}{text_box}</div>'
    body = ph.issuebar(p) + top_ + ph.goes_on(inner, f"12px {ph.PAD}px 0") + ph.low(ph.words(p, "talk", "Write to Merino"), True, "10px 16px 32px")
    return ph.screen("a file only on the Mac", p, body)


# ================================================================
# 7. Phone: Changing the hours of the night & updated This phone (+ 320 x 568 Small)
# ================================================================

def PhoneNightHours(small=False):
    """This phone settings with Notices at night open to change the hours, plus How long an answer waits and What stays."""
    p = Page()
    pad_x = 12 if small else 16
    card_pad = "2px 12px" if small else "2px 16px"

    def box(t, inner):
        h = f'<h2 style="margin: 0 0 5px {pad_x}px; font-size: {14 if small else 15}px; font-weight: 600; {MUT}">{t}</h2>' if t else ""
        return f'<section>{h}<div style="padding: {card_pad}; border: 1px solid var(--line); border-radius: 16px; background: var(--card); --ko: var(--card)">{inner}</div></section>'

    def more_row(t, now, first=False, red=False):
        col = "color: var(--stuck)" if red else ""
        val = f'<span style="font-size: {14 if small else 15}px; font-weight: 400; {MUT}; white-space: nowrap">{now}</span>' if now else ""
        chev = "" if red else p.ic("chevron", 17, "color: var(--mut)")
        return (
            f'<button style="display: flex; align-items: center; gap: 8px; width: 100%; min-height: {44 if small else 46}px; '
            f'padding: 0; border: 0; {"" if first else "border-top: 1px solid var(--line); "}background: none; text-align: left; '
            f'font-size: {15 if small else 16}px; font-weight: {600 if red else 500}; {col}">'
            f'<span style="flex: 1">{t}</span>{val}{chev}</button>'
        )

    me = (
        "" if small else
        f'<div style="padding: 0 16px; border-radius: 16px; background: var(--well); --ko: var(--well)">'
        f'<div style="display: flex; align-items: center; gap: 13px; padding: 8px 0">'
        f'<span style="display: flex">{p.av("Fred", 38)}</span>'
        f'<span style="flex: 1; line-height: 1.32"><strong style="font-size: 16px">Fred’s iPhone</strong><br>'
        f'<span style="font-size: 14px; {MUT}">Your Mac was here 4 seconds ago</span></span>'
        f'{p.st("done", 21)}</div></div>'
    )

    # Notices at night — one clear two-way toggle (Quiet at night / Never quiet) + From/To hours + Other…
    mode_segs = "".join(
        f'<button role="radio" aria-checked="{"true" if on else "false"}" style="flex: 1; min-height: 44px; '
        f'padding: 0 8px; border: 0; border-radius: 9px; font-size: {14 if small else 15}px; white-space: nowrap; '
        f'{"background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); font-weight: 700" if on else "background: none; font-weight: 500"}">{lbl}</button>'
        for lbl, on in (("Quiet at night", True), ("Never quiet", False))
    )
    time_pill = lambda label, val, on: (
        f'<button aria-pressed="{"true" if on else "false"}" style="flex: 1; min-height: 44px; padding: 4px 10px; '
        f'border: {"1.5px solid var(--acc)" if on else "1px solid var(--line)"}; border-radius: 11px; '
        f'background: var({"--soft" if on else "--panel"}); --ko: var({"--soft" if on else "--panel"}); '
        f'display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: {15 if small else 16}px">'
        f'<span style="{MUT}; font-weight: 500">{label}</span>'
        f'<strong style="font-weight: 700; white-space: nowrap">{val}</strong></button>'
    )
    choices_hours = ("9:00", "10:00", "11:00", "Other…") if small else ("9:00 PM", "10:00 PM", "11:00 PM", "Other…")
    active_hour = "10:00" if small else "10:00 PM"
    hour_btns = "".join(
        f'<button role="option" aria-selected="{"true" if t == active_hour else "false"}" style="flex: 1; min-height: 44px; '
        f'padding: 0 {3 if small else 4}px; border: 0; border-radius: 9px; '
        f'{"background: var(--acc); color: var(--onacc); font-weight: 700" if t == active_hour else "background: none; font-weight: 500"}; '
        f'font-size: 13px; white-space: nowrap">{t}</button>'
        for t in choices_hours
    )
    night_note = (
        "Quiet from 10:00 PM to 7:00 AM by this phone’s clock."
        if small else
        "Quiet from 10:00 PM to 7:00 AM by this phone’s clock. At 7:00 AM one line says how many wait."
    )
    night_inner = (
        f'<div style="padding: {8 if small else 9}px 0; display: flex; flex-direction: column; gap: {7 if small else 8}px">'
        f'<div role="radiogroup" aria-label="Notices at night" style="display: flex; gap: 3px; padding: 3px; border-radius: 11px; background: var(--sel); --ko: var(--sel)">{mode_segs}</div>'
        f'<div style="display: flex; gap: 8px">{time_pill("From", "10:00 PM", True)}{time_pill("To", "7:00 AM", False)}</div>'
        f'<div role="listbox" aria-label="Start hour, PM" style="display: flex; gap: 3px; padding: 3px; border-radius: 11px; background: var(--well); --ko: var(--well)">{hour_btns}</div>'
        f'<p style="margin: 0; font-size: {13 if small else 14}px; line-height: 1.38; {MUT}">{night_note}</p>'
        f'</div>'
    )

    # How long an answer waits, so that I can take it back (5 seconds / Other… / Not at all)
    wait_opts = ("5 seconds", "Other…", "Not at all")
    wait_segs = "".join(
        f'<button role="radio" aria-checked="{"true" if opt == "5 seconds" else "false"}" style="flex: 1; min-height: 44px; '
        f'padding: 0 6px; border: 0; border-radius: 9px; font-size: {14 if small else 15}px; white-space: nowrap; '
        f'{"background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); font-weight: 700" if opt == "5 seconds" else "background: none; font-weight: 500"}">{opt}</button>'
        for opt in wait_opts
    )
    wait_inner = (
        f'<div style="padding: {8 if small else 9}px 0; display: flex; flex-direction: column; gap: 7px">'
        f'<div role="radiogroup" aria-label="How long an answer waits" style="display: flex; gap: 3px; padding: 3px; border-radius: 11px; background: var(--sel); --ko: var(--sel)">{wait_segs}</div>'
        f'<p style="margin: 0; font-size: {13 if small else 14}px; line-height: 1.38; {MUT}">With “Not at all”, an answer goes right away and can’t be taken back.</p>'
        f'</div>'
    )

    other_box = (
        "" if small else
        box(
            "This phone",
            more_row("What stays on this phone", "30 days · 3.1 MB", first=True)
            + more_row("Looks", "Like on my Mac")
            + more_row("Disconnect this phone", "", red=True),
        )
    )

    heading = (
        f'<h1 style="flex: none; margin: 0; padding: 0 14px 6px; font-size: 22px; line-height: 1.15; font-weight: 700">This phone</h1>'
        if small else
        f'<h1 style="flex: none; margin: 0; padding: 0 {ph.PAD}px 6px; font-size: 27px; line-height: 1.15; font-weight: 700">This phone</h1>'
    )
    content = (
        f'<div style="display: flex; flex-direction: column; gap: {10 if small else 10}px">'
        f'{me}'
        f'{box("Notices at night", night_inner)}'
        f'{box("How long an answer waits, so that I can take it back", wait_inner)}'
        f'{other_box}'
        f'</div>'
    )
    body = ph.back(p, "Back") + heading + ph.goes_on(content, f"0 {12 if small else 16}px")
    return ph.screen("changing the hours of the night", p, body, small=small)


# ================================================================
# 8. Phone: Check with editable single-line field above Accept (+ Small, + Dark)
# ================================================================

def PhoneCheckNote(dark=False, small=False):
    """PhoneCheck with the single-line editable field above Send back and Accept when words were begun on the Mac."""
    p = Page()
    right = f'<span style="padding-right: 10px; font-size: 15px; {MUT}">4 of 4</span>'
    chk = ph.checking(p, small)
    if small:
        # Make proof video slightly shorter so the editable line above Accept fits cleanly at 320 x 568.
        chk = chk.replace("height: 116px", "height: 82px")
    else:
        chk = chk.replace("height: 158px", "height: 124px")

    note_field = (
        f'<div style="display: flex; flex-direction: column; gap: {4 if small else 5}px">'
        f'<label for="accept-note" style="font-size: {13 if small else 14}px; font-weight: 600; {MUT}">What you saw. It goes along with Accept.</label>'
        f'<div id="accept-note" role="textbox" aria-label="What you saw. It goes along with Accept." '
        f'style="box-sizing: border-box; min-height: 44px; padding: {"9px 12px" if small else "10px 14px"}; '
        f'border: 1.5px solid var(--acc); border-radius: 11px; background: var(--card); --ko: var(--card); '
        f'font-size: {15 if small else 16}px; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">'
        f'{"Tried undo on a label, works." if small else "Tried undo on a label and a status, both came back."}{daily.CARET}</div>'
        f'</div>'
    )
    btns = (
        f'<div style="display: grid; grid-template-columns: 1fr {1 if small else 1.35}fr; gap: {8 if small else 10}px">'
        f'<a {ph.to("PhoneBack")} style="{ph.OTHER_}; min-height: {46 if small else 52}px; font-size: {15 if small else 17}px; padding: 6px">{p.ic("undo", 19)}Send back</a>'
        f'<button style="{ph.YES}; min-height: {46 if small else 52}px; font-size: {15 if small else 17}px">{p.ic("check", 20)}Accept</button>'
        f'</div>'
    )
    dock_pad = "8px 12px 10px" if small else "10px 16px 32px"
    body = ph.back(p, "Waiting", right) + chk + ph.low(note_field + btns, True, dock_pad)
    return ph.screen("a check with a line above Accept", p, body, dark=dark, small=small)


# ================================================================
# 9. Mac: Preferences > Phones (grouped left list, 4 levels, folded More options) (+ Small, + Dark)
# ================================================================

def _level_grid(p, selected=1, small=False):
    """Four levels of What this phone may do, in a calm 2 x 2 grid with zero wrapping buttons."""
    pad = "6px 9px" if small else "10px 12px"
    cards = []
    for idx, (name, desc) in enumerate(PHONE_LEVELS):
        on = idx == selected
        border = "border: 1.5px solid var(--acc); background: var(--soft); --ko: var(--soft)" if on else "border: 1px solid var(--line); background: var(--panel); --ko: var(--panel)"
        dot = (
            f'<span aria-hidden="true" style="flex: none; box-sizing: border-box; width: 16px; height: 16px; margin-top: 2px; '
            f'border-radius: 8px; border: {"5px solid var(--acc)" if on else "1.5px solid var(--mut)"}"></span>'
        )
        cards.append(
            f'<div role="radio" aria-checked="{"true" if on else "false"}" tabindex="{0 if on else -1}" '
            f'style="display: flex; align-items: flex-start; gap: 9px; padding: {pad}; {border}; border-radius: 9px">'
            f'{dot}<span style="flex: 1; min-width: 0; line-height: {1.3 if small else 1.35}">'
            f'<span style="display: block; font-size: {13 if small else 14}px; font-weight: 700">{name}</span>'
            f'<span style="display: block; margin-top: 1px; {SMALL}; {"" if on else MUT}; text-wrap: pretty">{desc}</span>'
            f'</span></div>'
        )
    return f'<div role="radiogroup" aria-label="What this phone may do" style="display: grid; grid-template-columns: 1fr 1fr; gap: {6 if small else 9}px">{"".join(cards)}</div>'


def _phones_shared_card(p, small=False, mismatch=False):
    """Notices at night, How much goes along, The online copy, and Switch phones off."""
    rpad = "7px 14px" if small else "11px 16px"
    def row(label, sub, right, first=False, bottom=""):
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        sub_h = f'<span style="display: block; margin-top: 1px; {SMALL}; line-height: {1.34 if small else 1.4}; {MUT}; max-width: 62ch; text-wrap: pretty">{sub}</span>' if sub else ""
        return (
            f'<li style="padding: {rpad}{top_b}">'
            f'<div style="display: flex; align-items: center; gap: 12px">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35">'
            f'<span style="display: block; font-size: {14 if small else 15}px; font-weight: 700">{label}</span>{sub_h}</span>'
            f'{f"<span style=\"flex: none; display: flex; align-items: center; gap: 8px\">{right}</span>" if right else ""}'
            f'</div>{bottom}</li>'
        )

    time_btn = lambda t: f'<button aria-haspopup="menu" style="{SEC}; height: {28 if small else 30}px; padding: 0 9px; font-weight: 500; {SMALL}">{t}{daily.DOWN(p, 11)}</button>'
    night_ctrl = (
        f'<span style="margin-right: -4px">{rt.flip(True, "Notices at night")}</span>'
        f'<span style="{SMALL}; {MUT}">from</span>{time_btn("10:00 PM")}'
        f'<span style="{SMALL}; {MUT}">to</span>{time_btn("7:00 AM")}'
    )
    r_night = row(
        "Notices at night",
        "Quiet by each phone’s clock. Turn off for Never quiet." if small else "Quiet by each phone’s clock. At 7:00 AM one line says how many wait. Turn off for Never quiet.",
        night_ctrl,
        first=True,
    )
    r_along = row(
        "How much goes along",
        "All open work helps judge a question; titles only leaves less on a lost phone." if small else "All open work lets you judge a question on the phone. Titles only leaves less on a lost one.",
        co.rad(p, "How much goes along", "All open work", "All open work", "Questions and titles only", pad=8 if small else 10),
    )
    if mismatch:
        copy_ctrl = (
            f'<span style="display: inline-flex; align-items: center; gap: 7px; {SMALL}; font-weight: 600; color: var(--stuck)">'
            f'{p.st("stuck", 16)}Paused since 2:40 PM</span>'
            f'<a href="HowItGetsUse.dc.html" style="{am.LINK}; {SMALL}">How it gets there</a>'
        )
        copy_sub = "Sending is paused until the files online match what this Mac put up."
    else:
        meter = (
            f'<span role="img" aria-label="13 percent" style="width: {74 if small else 136}px; height: 7px; border-radius: 4px; '
            f'background: color-mix(in srgb, var(--rev) 20%, var(--card)); overflow: hidden">'
            f'<span style="display: block; width: 13%; height: 100%; background: var(--rev)"></span></span>'
            f'<span style="{SMALL}; white-space: nowrap">13% today</span>'
        )
        how_link = "" if small else f'<a href="HowItGetsUse.dc.html" style="{am.LINK}; {SMALL}">How it gets there</a>'
        copy_ctrl = (
            f'{meter}'
            f'{how_link}'
            f'<button style="{SEC}; height: {28 if small else 30}px; padding: 0 10px; {SMALL}">Switch it all off…</button>'
        )
        copy_sub = (
            f'Free daily limit · Costs nothing · <a href="HowItGetsUse.dc.html" style="{am.LINK}; {SMALL}">How it gets there</a>'
            if small else
            "Free up to a daily limit. Costs nothing, and nothing is lost if it is used up."
        )
    r_copy = row("The online copy", copy_sub, copy_ctrl)
    return rt.card([r_night, r_along, r_copy], "Phone settings")


def PhonesPrefs(small=False, mode="Light"):
    """Preferences > Phones in the grouped left list: paired phones, 4 levels of What this phone may do, Notices at night, and folded More options."""
    p = Page()
    pad = 8 if small else 16
    intro_ = (
        f'<p style="margin: 0 0 {6 if small else 12}px; font-size: {13 if small else 14}px; line-height: {1.38 if small else 1.45}; max-width: {90 if small else 72}ch; {MUT}">'
        f'Your phone gets a locked copy of your work through the internet. Only that phone and this Mac can open it.</p>'
    )
    cancel_btn = f'<button style="{SEC}; height: {28 if small else 30}px; padding: 0 10px; {SMALL}; color: var(--stuck)">Cancel this phone…</button>'

    phone1_head = (
        f'<div style="display: flex; align-items: center; gap: 11px">'
        f'{ph.phonepic(p)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.35">'
        f'<div style="display: flex; align-items: center; gap: 9px; flex-wrap: wrap">'
        f'<strong style="font-size: {14 if small else 15}px">Fred’s iPhone</strong>'
        f'<span style="display: inline-flex; align-items: center; gap: 5px; {SMALL}">{p.st("done", 15)}Here now</span>'
        f'<span style="{SMALL}; {MUT}">· Paired December 12</span>'
        f'</div></div>'
        f'{cancel_btn}</div>'
    )
    risk_note = (
        f'<p style="margin: {5 if small else 9}px 0 0; {SMALL}; line-height: {1.36 if small else 1.45}; max-width: {96 if small else 74}ch; text-wrap: pretty">'
        f'{PHONE_RISK} <span style="{MUT}">The last two also mean: {PHONE_RISK_PROGRAMS} Changing the level confirms in a small Mac window.</span></p>'
    )
    phone1 = (
        f'<li style="padding: {"8px 14px 9px" if small else "13px 16px 14px"}">'
        f'{phone1_head}'
        f'<div style="margin-top: {6 if small else 11}px">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: {4 if small else 7}px">'
        f'<span style="font-size: {13 if small else 14}px; font-weight: 700">What this phone may do</span>'
        f'<span style="{SMALL}; {MUT}">Rights for this phone only</span>'
        f'</div>'
        f'{_level_grid(p, 1, small)}'
        f'{risk_note}'
        f'</div></li>'
    )
    phone2 = (
        f'<li style="display: flex; align-items: center; gap: 11px; padding: {"6px 14px" if small else "11px 16px"}; border-top: 1px solid var(--line)">'
        f'{ph.phonepic(p)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.35">'
        f'<strong style="font-size: {14 if small else 15}px">Fred’s old iPhone</strong> '
        f'<span style="{SMALL}; {MUT}">· Last here December 15 at 6:40 PM · The daily work</span>'
        f'</div>'
        f'<button style="{SEC}; height: {28 if small else 30}px; padding: 0 10px; {SMALL}">Change level…</button>'
        f'{cancel_btn}</li>'
    )
    phones_card = rt.card([phone1, phone2], "Paired phones")

    more_says = (
        "Notices say, how much goes along, bursts, late notices, old drafts."
        if small else
        "Notices say, how much goes along numbers, notices while on this Mac, several in a minute, late notices, old drafts. You don’t need these."
    )
    more_card = (
        f'<div style="margin-top: {6 if small else 12}px; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card)">'
        f'{sl._fold_row(p, "More options", 6, more_says, pad=14 if small else 16, small=small)}</div>'
    )

    inner = (
        intro_
        + phones_card
        + f'<div style="margin-top: {6 if small else 12}px">{_phones_shared_card(p, small)}</div>'
        + more_card
    )
    col = rt.column(inner, small, wide=692 if small else 860, pad=pad)
    if small:
        col = col.replace("padding: 16px 24px 0", "padding: 8px 16px 0")
    add_btn = f'<a href="WalkBefore.dc.html" style="{PRIM}; {"height: 28px; padding: 0 10px; font-size: 13px" if small else ""}">{p.ic("plus", 15)}Add a phone…</a>'
    body = sl.settings_frame(
        p, "prefs", "phones", "Phones", col, right=add_btn, small=small,
        scroll_up=115 if small else 0,
        show_thumb=(144, 224) if small else None,
        main_thumb=None,
    )
    return daily.page("Preferences: Phones", p, body, small, mode=mode)


# ================================================================
# 10. Mac: Preferences > Phones with More options (6) open
# ================================================================

def PhonesPrefsMore():
    """Preferences > Phones with More options (6) unfolded: all six folded Stage 2 settings with Other… and All/Always/Never."""
    p = Page()

    def opt_row(label, hint, ctrl, extra=""):
        return (
            f'<li style="padding: 9px 16px 10px 41px; border-top: 1px solid var(--line)">'
            f'<div style="display: flex; align-items: center; gap: 14px">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35">'
            f'<span style="display: block; font-size: 14px; font-weight: 700">{label}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{hint}</span>'
            f'</span>'
            f'<span style="flex: none">{ctrl}</span>'
            f'</div>{extra}</li>'
        )

    # 1. Notices say
    r1 = opt_row(
        "Notices say",
        "It stands on your phone while it is locked.",
        co.rad(p, "Notices say", "Who and what", "Who and what", "Also the title", "Only that something waits", pad=8),
    )

    # 2. How much goes along — the 7 numbers, each with Other… and All / Always / Never / Any size / No limit
    nums = [
        ("Comments on an issue", "20", ("20", "Other…", "All")),
        ("Finished issues", "14 days", ("14 days", "Other…", "Always")),
        ("While you were away", "30 days", ("30 days", "Other…", "Always")),
        ("Lines of the inbox", "200", ("200", "Other…", "All")),
        ("Cut long text at", "4 KB", ("4 KB", "Other…", "Never")),
        ("One fetched file", "6 MB", ("6 MB", "Other…", "Any size")),
        ("All files together", "6 MB", ("6 MB", "Other…", "No limit")),
    ]
    num_cells = "".join(
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; '
        f'padding: 5px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); --ko: var(--panel)">'
        f'<span style="{SMALL}; font-weight: 500; white-space: nowrap">{k}</span>'
        f'{co.rad(p, k, active, *opts, pad=7).replace("height: 26px", "height: 24px")}'
        f'</div>'
        for k, active, opts in nums
    )
    r2 = (
        f'<li style="padding: 9px 16px 11px 41px; border-top: 1px solid var(--line)">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 7px">'
        f'<span style="font-size: 14px; font-weight: 700">How much goes along, numbers</span>'
        f'<span style="{SMALL}; {MUT}">A lost phone holds more, and each step is bigger.</span>'
        f'</div>'
        f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px 10px">{num_cells}</div>'
        f'</li>'
    )

    # 3. Notices while I use Nonlinear on the Mac
    r3 = opt_row(
        "Notices while I use Nonlinear on the Mac",
        "Your phone rings beside you.",
        co.rad(p, "Notices while on this Mac", "After 2 min unread", "After 2 min unread", "Other…", "At once", "None", pad=8),
    )

    # 4. Several notices in one minute
    r4 = opt_row(
        "Several notices in one minute",
        "Your phone can ring all night.",
        co.rad(p, "Several notices in one minute", "From 5 as one", "From 5 as one", "Other…", "Each by itself", pad=8),
    )

    # 5. How late a notice may still come
    r5 = opt_row(
        "How late a notice may still come",
        "It may be about something old.",
        co.rad(p, "How late a notice may still come", "1 day", "1 day", "Other…", "Up to 30 days", pad=8),
    )

    # 6. What I wrote on the phone long ago asks once more
    r6 = opt_row(
        "What I wrote on the phone long ago asks once more",
        "It may not fit any more.",
        co.rad(p, "Old phone drafts ask once more", "After 30 days", "After 30 days", "Other…", "Never", pad=8),
    )

    fold_bar = rt.fold(
        p, "More options", 6,
        "Notices say, how much goes along numbers, bursts, late notices, old drafts.",
        open_=True, pad=16,
    ).replace("min-height: 43px", "min-height: 38px")

    more_open = (
        f'<section aria-label="More options" style="margin-top: 12px; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{fold_bar}<ul style="{UL}">{r1}{r2}{r3}{r4}{r5}{r6}</ul></section>'
    )
    top_strip = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 10px 16px; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'{ph.phonepic(p)}'
        f'<span style="flex: 1; font-size: 14px"><strong>2 phones paired</strong> <span style="{MUT}">· Fred’s iPhone (Here now), Fred’s old iPhone</span></span>'
        f'<a href="PhonesPrefs.dc.html" style="{am.LINK}; {SMALL}">Back to top</a>'
        f'</div>'
    )
    col = rt.column(top_strip + more_open, wide=860, pad=14)
    add_btn = f'<a href="WalkBefore.dc.html" style="{PRIM}">{p.ic("plus", 15)}Add a phone…</a>'
    body = sl.settings_frame(p, "prefs", "phones", "Phones", col, right=add_btn, main_thumb=(130, 560))
    return daily.page("Preferences: Phones, More options open", p, body)


# ================================================================
# 11. Mac: Preferences > Phones — hourly integrity check mismatch
# ================================================================

def PhonesOnlineMismatch():
    """Hourly integrity check found that the phone app's files online no longer match what this Mac put up."""
    p = Page()
    alert_card = (
        f'<section role="alert" aria-label="Files online don’t match" style="padding: 16px 18px 17px; '
        f'border: 1.5px solid var(--stuck); border-radius: 10px; background: var(--card); --ko: var(--card); '
        f'display: flex; flex-direction: column; gap: 12px">'
        f'<div style="display: flex; align-items: flex-start; gap: 13px">'
        f'<span style="display: flex; padding-top: 2px">{p.st("stuck", 22)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<h2 style="margin: 0; font-size: 16px; font-weight: 700; color: var(--stuck)">The phone app’s files online aren’t ours</h2>'
        f'<p style="margin: 5px 0 0; max-width: 68ch; text-wrap: pretty">'
        f'At 2:40 PM, Nonlinear checked the phone app’s files on your Cloudflare account and found that they don’t match what this Mac put up. '
        f'Sending to your phones is paused so nothing new goes through an app this Mac doesn’t trust.</p>'
        f'</div></div>'
        f'<div style="padding: 10px 14px; border-radius: 8px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.5">'
        f'<strong>What is safe:</strong> your issues and files on this Mac weren’t touched. '
        f'Messages already online stay locked with your keys. Check your Cloudflare account for changes you didn’t make before putting our files up again.'
        f'</div>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px">'
        f'<a href="WalkBefore.dc.html" style="{PRIM}">Put our files up again…</a>'
        f'<button style="{SEC}; color: var(--stuck)">Switch it all off…</button>'
        f'<a href="HowItGetsUse.dc.html" style="{am.LINK}; padding: 0 4px">Check Cloudflare settings</a>'
        f'</div></section>'
    )

    cancel_btn = f'<button style="{SEC}; height: 30px; padding: 0 10px; {SMALL}; color: var(--stuck)">Cancel this phone…</button>'
    row1 = (
        f'<li style="display: flex; align-items: center; gap: 12px; padding: 12px 16px">'
        f'{ph.phonepic(p, "--stuck")}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<strong style="font-size: 15px">Fred’s iPhone</strong> '
        f'<span style="{SMALL}; font-weight: 600; color: var(--stuck)">· Paused since 2:40 PM</span>'
        f'<span style="display: block; {SMALL}; {MUT}">The daily work · Paired December 12</span>'
        f'</div>{cancel_btn}</li>'
    )
    row2 = (
        f'<li style="display: flex; align-items: center; gap: 12px; padding: 12px 16px; border-top: 1px solid var(--line)">'
        f'{ph.phonepic(p)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<strong style="font-size: 15px">Fred’s old iPhone</strong> '
        f'<span style="{SMALL}; {MUT}">· Last here December 15 at 6:40 PM · The daily work</span>'
        f'</div>{cancel_btn}</li>'
    )
    phones_card = f'<div style="margin-top: 14px">{rt.card([row1, row2], "Paired phones")}</div>'
    shared = f'<div style="margin-top: 14px">{_phones_shared_card(p, mismatch=True)}</div>'
    col = rt.column(alert_card + phones_card + shared, wide=860, pad=18)
    add_btn = f'<a href="WalkBefore.dc.html" style="{SEC}">{p.ic("plus", 15)}Add a phone…</a>'
    body = sl.settings_frame(p, "prefs", "phones", "Phones", col, right=add_btn)
    return daily.page("Preferences: Phones, files online aren’t ours", p, body)


# ================================================================
# 12. Mac: The bell on a project with its three levels
# ================================================================

def ProjectBell():
    """Project header (Claims and status, newest tabs) with the bell menu open showing its three levels."""
    p = Page()
    level = lambda on, t, d: (
        f'<button role="menuitemradio" aria-checked="{"true" if on else "false"}" '
        f'style="display: flex; gap: 10px; width: 100%; padding: 8px 9px 9px; border: 0; border-radius: 6px; '
        f'text-align: left; background: {"var(--sel); --ko: var(--sel)" if on else "none"}">'
        f'<span style="display: flex; width: 16px; padding-top: 2px">{p.ic("check", 16, "color: var(--acc)") if on else ""}</span>'
        f'<span style="flex: 1; line-height: 1.4"><span style="font-weight: 600">{t}</span><br>'
        f'<span style="font-size: 13px; {MUT}">{d}</span></span></button>'
    )
    menu = (
        f'<div role="menu" aria-label="Tell me about Claims and status" '
        f'style="{POP}; position: absolute; z-index: 4; right: 0; top: 38px; width: 344px; font-weight: 400">'
        f'<p style="margin: 0; display: flex; justify-content: space-between; align-items: center; padding: 5px 9px 7px; font-size: 13px; {MUT}">'
        f'Tell me about Claims and status{kbd("⇧", "S")}</p>'
        f'{level(False, "Everything", "Each comment, each handoff, and when an issue is finished.")}'
        f'{level(True, "When it needs me", "When somebody asks you, is stuck, or needs your check.")}'
        f'{level(False, "Nothing", "Questions to you and checks still come through.")}'
        f'<p style="margin: 5px 3px 0; padding: 9px 6px 5px; border-top: 1px solid var(--line); font-size: 13px; line-height: 1.45; {MUT}">'
        f'It counts for this Mac and your phones. Any issue in this project can pick a level of its own.</p>'
        f'</div>'
    )
    bell = (
        f'<span style="position: relative">'
        f'<button aria-label="Tell me about Claims and status" aria-haspopup="menu" aria-expanded="true" '
        f'style="width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 7px; '
        f'background: var(--sel); --ko: var(--sel)">{ph.BELL()}</button>{menu}</span>'
    )
    head = projhead(p, "issues")
    target = f'<button style="{PRIM}">{p.ic("plus", 16)}New issue</button>'
    assert target in head
    head = head.replace(target, bell + target, 1)
    body = sidebar(p, "board") + main(head + viewbar(p, "board") + daily.boardbody(p))
    return daily.page("One project: how much you hear of it", p, body)


# ================================================================
# 13. Mac: A page for a damaged file (+ Dark)
# ================================================================

def FileDamaged(mode="Light"):
    """Page for a damaged attached file: title, what is known about it, Put it back from a backup, Show it in Finder, Keep it as it is."""
    p = Page()
    fact = lambda k, v, first=False: (
        f'<div style="display: grid; grid-template-columns: 148px minmax(0, 1fr); gap: 12px; '
        f'padding: 9px 14px{"" if first else "; border-top: 1px solid var(--line)"}">'
        f'<dt style="{SMALL}; {MUT}">{k}</dt><dd style="margin: 0; line-height: 1.45">{v}</dd></div>'
    )
    backup_val = (
        f'<span style="display: inline-flex; align-items: center; gap: 6px">'
        f'{p.st("done", 16)}<strong>Sound copy found</strong> in today’s backup from 2:10 PM</span> · '
        f'<a href="Backups.dc.html" style="{am.LINK}; {SMALL}">Open Backups</a>'
    )
    facts = (
        f'<dl aria-label="What is known about this file" style="margin: 0; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--well); --ko: var(--well); overflow: hidden">'
        f'{fact("File and version", "<strong>claim-test.csv</strong>, Version 2 (proof on NON-14)", True)}'
        f'{fact("Added by", "Merino, today at 1:35 PM")}'
        f'{fact("Size", "Expected 12 KB · 11.4 KB on disk now")}'
        f'{fact("Last checked", "Today at 2:44 PM · Its contents no longer match what was saved")}'
        f'{fact("In your backups", backup_val)}'
        f'</dl>'
    )
    actions = (
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px">'
        f'<button style="{PRIM}">{p.ic("undo", 16)}Put it back from a backup</button>'
        f'<button style="{SEC}">{p.ic("folder", 16)}Show it in Finder</button>'
        f'<button style="{SEC}">Keep it as it is</button>'
        f'</div>'
    )
    what_happens = (
        f'<div style="padding-top: 14px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.5; {MUT}; '
        f'display: flex; flex-direction: column; gap: 5px">'
        f'<p style="margin: 0"><strong style="color: var(--ink)">Put it back from a backup</strong> restores the checked copy from today at 2:10 PM and moves the damaged copy to your Mac’s Trash.</p>'
        f'<p style="margin: 0"><strong style="color: var(--ink)">Keep it as it is</strong> leaves this file untouched on disk and stops warning about Version 2. Version 1 is still sound.</p>'
        f'</div>'
    )
    view = (
        f'<div style="height: 100%; box-sizing: border-box; display: flex; justify-content: center; align-items: flex-start; padding: 54px 32px 0">'
        f'<section aria-label="Damaged file" style="width: 620px; max-width: 100%; box-sizing: border-box; '
        f'padding: 26px 28px 24px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); --ko: var(--card); '
        f'display: flex; flex-direction: column; gap: 18px">'
        f'<div style="display: flex; align-items: flex-start; gap: 14px">'
        f'<span style="width: 42px; height: 42px; flex: none; display: grid; place-items: center; border-radius: 11px; '
        f'background: var(--well); --ko: var(--well)">{p.st("stuck", 24)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<h2 style="margin: 0; font-size: 21px; line-height: 1.25; font-weight: 700">claim-test.csv is damaged</h2>'
        f'<p style="margin: 6px 0 0; font-size: 15px; line-height: 1.5; text-wrap: pretty">'
        f'What is in this file on disk no longer matches what Merino attached. Nonlinear won’t open it or copy it into new backups as if it were sound.</p>'
        f'</div></div>'
        f'{facts}{actions}{what_happens}'
        f'</section></div>'
    )
    body = fl.filepage(
        p, "claim-test.csv", view,
        [("Merino", "Merino, 1:35 PM, 12 KB · Damaged"), ("Merino", "Merino, 1:20 PM, 9 KB · Sound")],
        False, opens=False,
        proves="The second agent is refused, with the owner’s name", proved=2,
        about="Version 2 · Damaged · Expected 12 KB, 11.4 KB on disk",
        now=0, n=14,
    )
    # A damaged file can't be saved as sound, and Show it in Finder sits with the other two choices in the card.
    body = am.swap(body, fl.small_button("Save as…") + fl.small_button("Show in Finder"), "")
    body = am.swap(
        body,
        "Show in Finder gives you a copy. To keep what you change in it, add it as a new version.",
        "Putting a file back from a backup moves the damaged copy to your Mac’s Trash.",
    )
    return daily.page("A damaged file", p, body, mode=mode)


# ================================================================
# 14. Mac: AI account settings — "Also my Anthropic profiles on this Mac"
# ================================================================

def AccountProfiles():
    """Claude, account 1 settings with the switch 'Also my Anthropic profiles on this Mac' off at first and its money sentence in sight."""
    p = Page()
    status = (
        f'<section aria-label="Account status" style="--ko: var(--card); display: flex; align-items: center; gap: 13px; '
        f'padding: 13px 14px 14px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card)">'
        f'{p.st("done", 20)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<h3 style="margin: 0; font-size: 16px; font-weight: 700">{am.ONE}</h3>'
        f'<p style="margin: 1px 0 0; {SMALL}; {MUT}">Signed in with a plan · 62% of this week used · Merino and Jacob</p>'
        f'</div>{co.acct_more_btn(p, am.ONE)}</section>'
    )

    money_head = (
        f'<li style="display: flex; align-items: center; gap: 9px; padding: 10px 16px; background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; color: var(--acc)">{p.ic("key", 17)}</span>'
        f'<h3 style="margin: 0; font-size: 14px; font-weight: 700">What may cost money</h3>'
        f'<span style="{SMALL}; {MUT}">Off at first. This is real money, also on a plan.</span></li>'
    )
    paid_credits = (
        f'<li style="display: flex; align-items: center; gap: 14px; padding: 12px 16px; border-top: 1px solid var(--line)">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<strong style="font-size: 14px">Paid credits of this account</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Go on with Claude’s usage credits when your plan is used up.</span></div>'
        f'<span style="flex: none">{co.rad(p, "Paid credits of this account", "Never", "Never", "Ask me each time", "Yes", pad=9)}</span></li>'
    )
    paid_fast = (
        f'<li style="display: flex; align-items: center; gap: 14px; padding: 12px 16px; border-top: 1px solid var(--line)">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<strong style="font-size: 14px">Paid fast modes</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Claude’s fast mode costs extra money even while your plan still has room. Unavailable in chats while off.</span></div>'
        f'<span style="flex: none; margin-right: -6px">{rt.flip(False, "Paid fast modes")}</span></li>'
    )
    profiles_row = (
        f'<li style="padding: 12px 16px 13px; border-top: 1px solid var(--line)">'
        f'<div style="display: flex; align-items: center; gap: 14px">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<strong style="font-size: 14px">Also my Anthropic profiles on this Mac</strong>'
        f'<span style="display: block; {SMALL}; {MUT}; max-width: 64ch; text-wrap: pretty">'
        f'Claude Code can then use one that is paid by use, also in place of your plan. Nonlinear can’t count it.</span>'
        f'</div>'
        f'<span style="flex: none; margin-right: -6px">{rt.flip(False, "Also my Anthropic profiles on this Mac")}</span>'
        f'</div></li>'
    )
    money_foot = (
        f'<li style="display: flex; align-items: center; gap: 8px; padding: 10px 16px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; {MUT}">'
        f'{p.ic("seal", 15, "color: var(--acc)")}'
        f'<span>Turning anything above on confirms in a small Mac window. Putting back an old backup turns all of these off.</span></li>'
    )

    sign_row = (
        f'<li style="padding: 13px 16px 14px">'
        f'<h3 style="margin: 0 0 8px; font-size: 15px; font-weight: 700">If this account gets signed out, may your agents sign in for you?</h3>'
        f'<div>{co.rad(p, "May your agents sign in for you", "Ask me each time", "Ask me each time", "Yes, without asking", "No, wait for me")}</div>'
        f'<p style="margin: 7px 0 0; {SMALL}; line-height: 1.45; max-width: 68ch; text-wrap: pretty">{co.SIGN_IN_RIGHT}</p>'
        f'</li>'
    )

    fold_bar = f'<li style="border-top: 1px solid var(--line)">{rt.fold(p, "More options", 2, "Other things and how often it tries. You don’t need these.", pad=16)}</li>'
    foot = (
        f'<p style="margin: 0 2px; {SMALL}; line-height: 1.5; {MUT}">'
        f'This account’s sign-in stays in its own folder on this Mac, apart from your backups.</p>'
    )
    crumb = co.acct_crumb(p, am.ONE).replace("AccountsMany.dc.html", "CrewAccounts.dc.html")
    inner = (
        crumb
        + f'<div style="display: flex; flex-direction: column; gap: 13px">'
        + status
        + rt.card([money_head, paid_credits, paid_fast, profiles_row, money_foot], "What may cost money")
        + rt.card([sign_row, fold_bar], "Claude, account 1 settings")
        + foot
        + '</div>'
    )
    add_btn = f'<a href="AddCompany.dc.html" style="{SEC}">{p.ic("plus", 16)}Add an account</a>'
    body = sl.settings_frame(p, "crew", "accounts", "AI accounts", rt.column(inner, wide=820, pad=20), right=add_btn)
    return daily.page("AI account settings: Also my Anthropic profiles on this Mac", p, body)


# ================================================================
# 15. Mac: Gemini when it isn't signed in — the gray line and what to press
# ================================================================

def AccountGeminiOut():
    """Choosing the main agent in Who does what when Gemini isn't signed in: gray line with its reason and Sign in… to press."""
    p = Page()
    model_, effort_ = rt.MODEL[rt.LEAD]

    def can_row(a, first=False):
        on = a == am.TWO
        sub = "" if a == am.GLM else f'<span style="display: block; {SMALL}; {MUT}">{rt.roomy(p, a).replace("January 25", "January 14")}</span>'
        know = f'<span style="display: block; {SMALL}; text-wrap: pretty">{rt.KNOW[a]}</span>' if a in rt.KNOW else ""
        return (
            f'<div role="radio" aria-checked="{"true" if on else "false"}" tabindex="{0 if on else -1}" '
            f'style="display: flex; align-items: center; gap: 12px; padding: 8px 14px 9px 13px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}'
            f'{"; background: var(--soft); --ko: var(--soft)" if on else ""}">'
            f'{ring(on)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<span style="font-size: 15px; {rt.B}">{a}</span>{sub}{know}'
            f'</span>{am.gauge(rt.ROOM[a][1]) if rt.ROOM.get(a) else ""}</div>'
        )

    def gray_row(name, reason, action_label, href=""):
        dot = (
            '<span aria-hidden="true" style="flex: none; box-sizing: border-box; width: 17px; height: 17px; '
            'margin-top: 1px; border-radius: 9px; border: 1.5px solid var(--line); background: var(--panel)"></span>'
        )
        btn = (
            f'<a href="{href}" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">{action_label}</a>'
            if href else
            f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">{action_label}</button>'
        )
        return (
            f'<div role="radio" aria-checked="false" aria-disabled="true" '
            f'style="display: flex; align-items: center; gap: 12px; padding: 9px 14px 10px 13px; '
            f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
            f'{dot}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<span style="font-size: 15px; {rt.B}; {MUT}">{name}</span>'
            f'<span style="display: block; {SMALL}; {MUT}; text-wrap: pretty">{reason}</span>'
            f'</span>{btn}</div>'
        )

    rows = (
        can_row(am.ONE, True)
        + can_row(am.TWO)
        + can_row(am.CODEX)
        + can_row(am.KEY)
        + can_row(am.GLM)
        + gray_row(
            am.GEMINI,
            "Not signed in. Sign in with Google in Terminal before Distaff can run on it.",
            "Sign in…",
        )
        + gray_row(
            rt.OWN,
            "No model on this Mac is turned on to lead yet.",
            "Your own models…",
            href="OwnModels.dc.html",
        )
    )
    list_ = f'<div role="radiogroup" aria-label="Account" style="border: 1px solid var(--line); border-radius: 10px; overflow: hidden">{rows}</div>'
    pick_ = lambda t, v: (
        f'<div style="flex: 1; min-width: 0"><span style="{SMALL}; {rt.B}">{rt.named(t)}</span>'
        f'{rt.picked(p, v).replace("<button ", f"<button aria-label={chr(34)}{t}: {v}. Change{chr(34)} ", 1)}</div>'
    )
    d_body = f'<div style="padding: 15px 20px 20px; display: flex; flex-direction: column; gap: 15px">{list_}<div style="display: flex; gap: 12px">{pick_("Model", model_)}{pick_("Effort", effort_)}{pick_("If this account rests", "They wait")}</div></div>'
    d = dialog(
        f"What does {rt.LEAD} run on?", 620,
        ac.title(f"What does {rt.LEAD} run on?", f"{rt.LEAD} is your main agent. You talk with them, and they hand on the work.")
        + d_body
        + ac.footer("Counts from your next message on.", "Cancel", f'<button style="{PRIM}">Save</button>'),
    )
    bg_inner = rt.column(
        rt.leadcard(p)
        + rt.picking(p, "both")
        + rt.card([rt.jobrow(p, j, i == 0, False, "both") for i, j in enumerate(rt.JOBS[:6])], "Jobs"),
        wide=840, pad=18,
    )
    bg = sl.settings_frame(p, "crew", "does", "Who does what", bg_inner, right=rest.saved(p))
    return daily.page("Gemini not signed in: gray line and what to press", p, bg + veil(d, 108))


# ================================================================
# Export rows for build.py (set held3)
# Phone-only rows go in HP3P (moved to the Phone canvas page by build.py);
# Mac rows go in HP3 (stay on Later stages).
# ================================================================

HP3P = [
    [
        ("PhoneLooking", "Phone: looking for your Mac", PhoneLooking, ph.SIZE),
        ("PhoneUnknown", "Phone: your Mac doesn’t know this phone", PhoneUnknown, ph.SIZE),
        ("PhoneCameraRefused", "Phone: camera refused while pairing", PhoneCameraRefused, ph.SIZE),
        ("PhoneDoItAgain", "Phone: do it again after taking back", PhoneDoItAgain, ph.SIZE),
        ("PhoneAllDone", "Phone: after the last thing of Go through all", PhoneAllDone, ph.SIZE),
        ("PhoneMacFile", "Phone: a file only on the Mac, and text cut at 4 KB", PhoneMacFile, ph.SIZE),
    ],
    [
        ("PhoneNightHours", "Phone: changing the hours of the night, and answer wait", PhoneNightHours, ph.SIZE),
        ("PhoneCheckNote", "Phone: editable line above Accept", PhoneCheckNote, ph.SIZE),
        ("PhoneLookingSmall", "Phone: looking for your Mac, smallest phone", lambda: PhoneLooking(True), ph.TINY),
        ("PhoneNightHoursSmall", "Phone: changing the hours of the night, smallest phone", lambda: PhoneNightHours(True), ph.TINY),
        ("PhoneCheckNoteSmall", "Phone: editable line above Accept, smallest phone", lambda: PhoneCheckNote(small=True), ph.TINY),
        ("PhoneCheckNoteDark", "Phone: editable line above Accept, dark", lambda: PhoneCheckNote(dark=True), ph.SIZE),
    ],
]

HP3 = [
    [
        ("PhonesPrefs", "Preferences: Phones, with four levels and folded More options", PhonesPrefs, False),
        ("PhonesPrefsMore", "Preferences: Phones, with More options open", PhonesPrefsMore, False),
        ("PhonesOnlineMismatch", "Preferences: Phones, files online aren’t ours", PhonesOnlineMismatch, False),
        ("PhonesPrefsSmall", "Preferences: Phones, small window", lambda: PhonesPrefs(True), True),
        ("PhonesPrefsDark", "Preferences: Phones, dark", lambda: PhonesPrefs(mode="Dark"), False),
    ],
    [
        ("ProjectBell", "One project: how much you hear of it", ProjectBell, False),
        ("FileDamaged", "A damaged file: what is known and three choices", FileDamaged, False),
        ("FileDamagedDark", "A damaged file, dark", lambda: FileDamaged(mode="Dark"), False),
        ("AccountProfiles", "AI account settings: Also my Anthropic profiles on this Mac", AccountProfiles, False),
        ("AccountGeminiOut", "Gemini when it isn’t signed in: gray line and what to press", AccountGeminiOut, False),
    ],
]

HP3P = [[(name, title_, _held3_told(draw), small) for name, title_, draw, small in row] for row in HP3P]
HP3 = [[(name, title_, _held3_told(newest(draw)), small) for name, title_, draw, small in row] for row in HP3]
