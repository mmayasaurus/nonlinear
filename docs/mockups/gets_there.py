"""How Nonlinear gets to your phone and to other people (Task 8 of Where it runs):
the page with all ways and their five lines, before anything is chosen, one way opened with
allowance and who has moved, adding another way with what won't work over it, moving to
another way, ending one, the guided way for Cloudflare (steps 1 and 3 with auto-check and
"It looks different at mine"), and when it doesn't get through right now."""
from kit import *
import tools  # its texts for the little i are numbered before the ones of this file
import profiles  # and so are those of the profiles
import openrouter  # and of OpenRouter
import places  # and of Places
import finding  # and of Finding
import practice  # and of Practice
import keys  # and of API keys
import companies  # and of more AI companies
from accounts import MONO, QUIET, footer, title
from accounts_more import AWAY, LINK, gauge, thumb
from chats import SMALL, UL
from daily import page
from phone import phonepic
from routing import B, INFO, card, column, far, fold, info, intro, named, radios, told
from screens import MUT
from together import face, faces

INFO.update({  # only added at the end, because each one is numbered by its place
 "Not yet": "This way hasn’t had its security check and your yes yet. Until then it can’t be turned on.",
 "Door keys": "Random keys that let a phone or person put into and take from their box. They open no text.",
 "Open lines": "Keeps a live connection open so changes appear within a second instead of every few seconds.",
 "Live rooms": "Passes changes straight between people who edit the same page or canvas at once. Keeps nothing.",
})
assert all(len(t) <= 240 for t in INFO.values()), [k for k, t in INFO.items() if len(t) > 240]

# ------------------------------------------------ Shared data and pieces
# Today is in the middle of December (December 18, 2026). All dates match that calendar.
CF_ADDR = "my-board.workers.example"
SRV_ADDR = "carry.example.net"
OTHER_ADDR = "https://relay.example.org"
PEOPLE_MOVED = ["Nora", "Tomas", "Ines", "Ravi", "Emeka", "Yuki"]
PEOPLE_ALL = [*PEOPLE_MOVED, "Luca", "Hana"]
assert len(PEOPLE_MOVED) == 6 and len(PEOPLE_ALL) == 8

# Decided order of the ways and the five lines of each, from 2026-12-27-where-it-runs.md.
WAYS = [
 (
  "cloudflare",
  "1. Your Cloudflare account",
  "Cloudflare passes locked messages and holds the phone app",
  [
   ("Costs", "Nothing on the free plan."),
   ("Works", "Always."),
   ("Who sees what", "Cloudflare sees locked text, size, time and internet address. Not a word."),
   ("What they could still do", "Whoever has the account can put a false app in front of phones and browsers."),
   ("If it is gone", "Your work stays on this Mac. Phones keep what they had. Set up another one."),
  ],
 ),
 (
  "supabase",
  "2. Your Supabase project",
  "Free plan · needs a second place for the phone app",
  [
   ("Costs", "Nothing on the free plan."),
   ("Works", "Always, paused after a week without this Mac. One press at Supabase wakes it."),
   ("Who sees what", "Supabase sees locked text, size, time and internet address. Not a word."),
   ("What they could still do", "Not the app: it comes from another place, and whoever has that can."),
   ("If it is gone", "Your work stays on this Mac. Phones keep what they had. Set up another one."),
  ],
 ),
 (
  "server",
  "3. A server of yours",
  "One small program on a computer you run",
  [
   ("Costs", "What the computer costs. For phones, also a domain or Tailscale."),
   ("Works", "While that computer is on."),
   ("Who sees what", "Whoever runs that computer sees locked text, size, time and address. Not a word."),
   ("What they could still do", "Whoever runs that computer can put a false app in front of phones and browsers."),
   ("If it is gone", "Your work stays on this Mac. Phones keep what they had. Set up another one."),
  ],
 ),
 (
  "straight",
  "4. Straight to this Mac",
  "Your phone or another computer connects straight here",
  [
   ("Costs", "Nothing."),
   ("Works", "While this Mac is awake."),
   ("Who sees what", "Nobody in between. With Tailscale, this Mac’s name gets into a public list."),
   ("What they could still do", "Only somebody on this Mac can change the app."),
   ("If it is gone", "Phones keep what they had, until this Mac is awake again."),
  ],
 ),
]

PREF_TABS = [
 ("general", "General", "Preferences.dc.html"),
 ("look", "Appearance", "PreferencesLook.dc.html"),
 ("backups", "Backups", "Backups.dc.html"),
 ("places", "Places", "Places.dc.html"),
 ("getsthere", "How it gets there", "HowItGets.dc.html"),
]
RED_PRIM = PRIM.replace("var(--acc)", "var(--stuck)").replace("var(--onacc)", "var(--panel)")
NUM = "font-variant-numeric: tabular-nums"

def rad(p, label, on, *xs, pad=10):
    """Segmented radios whose buttons never wrap."""
    return radios(p, label, on, *xs).replace("padding: 0 11px", f"padding: 0 {pad}px; white-space: nowrap")

def pref_frame(p, body, small=False, over=""):
    saved = "" if small else f'<span role="status" style="display: flex; align-items: center; gap: 7px; {SMALL}; {MUT}">{p.ic("check", 15)}Everything is saved</span>'
    head = pagehead("Preferences", "getsthere", PREF_TABS, saved)
    if small:
        head = head.replace("gap: 18px; min-height", "gap: 10px; min-height").replace("padding: 0 11px", "padding: 0 8px; white-space: nowrap")
    return sidebar(p, "prefs", small) + main(head + body) + over

def crumb(p, current, right="", small=False):
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
    return (
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 9px; margin-bottom: {10 if small else 14}px">'
        f'<a href="HowItGets.dc.html" style="{B}; color: var(--acc); white-space: nowrap">How it gets there</a>'
        f'{step}<h2 style="margin: 0; font-size: {18 if small else 21}px; line-height: 1.2; font-weight: 700">{current}</h2>'
        f'<span style="flex: 1"></span>{right}</div>'
    )

def gray_tick(p, size=18):
    """A muted check mark for steps where only the person can know ("You said so"), never green."""
    return (
        f'<span aria-hidden="true" style="flex: none; width: {size}px; height: {size}px; box-sizing: border-box; '
        f'display: grid; place-items: center; border: 1.5px solid var(--mut); border-radius: {size}px; color: var(--mut)">'
        f'{p.ic("check", max(10, size - 6))}</span>'
    )

def pill(text, tone="well", extra=""):
    if tone == "acc":
        style = "background: var(--card); --ko: var(--card); border: 1px solid var(--acc); color: var(--acc)"
    elif tone == "done":
        style = "background: var(--well); --ko: var(--well); border: 1px solid var(--line); color: var(--done)"
    else:
        style = f"background: var(--well); --ko: var(--well); border: 1px solid var(--line); {MUT}"
    return f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px; border-radius: 12px; {SMALL}; font-weight: 600; white-space: nowrap; {style}; {extra}">{text}</span>'

def extlink(p, label, button=False):
    if button:
        return f'<a role="link" tabindex="0" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}; font-weight: 600; color: var(--acc)">{p.ic("link", 14)}{label}</a>'
    return f'<a role="link" tabindex="0" style="display: inline-flex; align-items: center; gap: 5px; {SMALL}; font-weight: 600; color: var(--acc); text-decoration: underline; text-underline-offset: 3px; white-space: nowrap">{p.ic("link", 14)}{label}</a>'

def five_lines(lines, small=False):
    """The five plain-English facts of each way, always in sight without a press."""
    dt_w = "146px" if small else "148px"
    pad = "8px 13px 9px" if small else "10px 15px 12px"
    rows = "".join(
        f'<dt style="{MUT}; font-weight: 500">{k}</dt><dd style="margin: 0; color: var(--ink); text-wrap: pretty">{v}</dd>'
        for k, v in lines
    )
    return (
        f'<dl style="margin: 0; padding: {pad}; '
        f'display: grid; grid-template-columns: {dt_w} minmax(0, 1fr); gap: {"3px 10px" if small else "4px 12px"}; '
        f'{SMALL}; line-height: {"1.34" if small else "1.38"}">{rows}</dl>'
    )

def way_card(p, w, state="ready", in_use_other=True, small=False):
    """One way in the decided order. state: 'active', 'ready', 'not_yet'."""
    key, name, sub, lines = w
    if state == "active":
        border = "border: 1.5px solid var(--acc)"
        head_bg = "background: var(--soft); --ko: var(--soft)"
        lead = p.st("done", 19)
        sub_txt = f'<span style="color: var(--ink); font-weight: 500">In use</span> <span style="{MUT}">· 18% of today · 2 phones, 8 people</span>'
        right = f'<a href="HowItGetsUse.dc.html" style="{PRIM}; height: 30px; padding: 0 12px; {SMALL}">Open</a>'
    elif state == "not_yet":
        border = "border: 1px solid var(--line)"
        head_bg = "background: var(--well); --ko: var(--well)"
        lead = p.ic("mac", 19, MUT)
        sub_txt = f'<span style="{MUT}">{sub}</span>'
        right = f'<span style="display: inline-flex; align-items: center; gap: 2px; flex: none">{pill("Not yet", "well")}{info("Not yet")}</span>'
    else:
        border = "border: 1px solid var(--line)"
        head_bg = "background: var(--card); --ko: var(--card)"
        lead = p.st("todo", 19)
        sub_txt = f'<span style="{MUT}">{sub}</span>'
        is_first_pick = (not in_use_other) and key == "cloudflare"
        href = "HowItGetsWalk.dc.html" if key == "cloudflare" else ""
        link_attr = f'href="{href}"' if href else 'role="link" tabindex="0"'
        btn_style = PRIM if is_first_pick else SEC
        right = f'<a {link_attr} style="{btn_style}; height: 30px; padding: 0 11px; {SMALL}">Set up…</a>'
    head = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: {"9px 12px 9px 14px" if small else "10px 13px 10px 15px"}; '
        f'border-bottom: 1px solid var(--line); {head_bg}">'
        f'<span style="display: flex; flex: none">{lead}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.3">'
        f'<h3 style="margin: 0; font-size: 15px; font-weight: 700">{name}</h3>'
        f'<span style="display: block; {SMALL}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{sub_txt}</span>'
        f'</div>{right}</div>'
    )
    return (
        f'<section aria-label="{name}" style="{border}; border-radius: 10px; background: var(--card); --ko: var(--card); '
        f'display: flex; flex-direction: column; overflow: hidden">{head}{five_lines(lines, small)}</section>'
    )

# ------------------------------------------------ 1 & 2. HowItGets (+ Dark, + Small) & HowItGetsNone
def ways_body(p, active_way="cloudflare", small=False):
    none_active = active_way == "none"
    heading = (
        f'<div style="margin-bottom: {7 if small else 10}px">'
        f'<h2 style="margin: 0; font-size: {17 if small else 19}px; line-height: 1.25; font-weight: 700">How it gets to your phone and to other people</h2>'
        f'<p style="margin: 3px 0 0; font-size: {13 if small else 14}px; line-height: 1.45; max-width: 82ch; {MUT}; text-wrap: pretty">'
        f'{"Right now everything stays on this Mac. Pick a way below when you want your phone or other people to connect." if none_active else "Your board stays on this Mac. What passes through any way below is locked here first."}</p></div>'
    )
    if none_active:
        mac_box = (
            f'<section aria-label="Only on this Mac" style="display: flex; align-items: center; gap: 12px; '
            f'margin-bottom: {10 if small else 12}px; padding: 11px 15px 12px; '
            f'border: 1.5px solid var(--acc); border-radius: 10px; background: var(--soft); --ko: var(--soft)">'
            f'<span style="display: flex; flex: none">{p.st("done", 20)}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<div style="display: flex; align-items: center; gap: 8px">'
            f'<span style="font-size: 15px; font-weight: 700">Only on this Mac</span>'
            f'{pill("In use", "acc")}</div>'
            f'<span style="display: block; {SMALL}; color: var(--ink)">Nothing leaves this Mac, and Nonlinear calls nobody. For a phone, Cloudflare stands first because it also holds the phone app.</span>'
            f'</div></section>'
        )
    else:
        mac_box = (
            f'<div style="display: flex; align-items: center; gap: 11px; margin-bottom: {9 if small else 11}px; '
            f'padding: {"8px 12px 8px 14px" if small else "8px 14px 8px 15px"}; border: 1px solid var(--line); border-radius: 10px; '
            f'background: var(--card); --ko: var(--card)">'
            f'{p.ic("mac", 18, MUT)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35"><strong style="font-size: 14px">Only on this Mac</strong> '
            f'<span style="{SMALL}; {MUT}">Nothing leaves this Mac. Phones and other people can’t connect.</span></span>'
            f'<a href="HowItGetsEnd.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Switch to this…</a></div>'
        )
    cards = []
    for w in WAYS:
        key = w[0]
        st = "active" if key == active_way else "not_yet" if key == "straight" else "ready"
        cards.append(way_card(p, w, st, not none_active, small))
    grid_style = "display: flex; flex-direction: column; gap: 8px" if small else "display: grid; grid-template-columns: 1fr 1fr; gap: 11px"
    grid = f'<div style="{grid_style}">{"".join(cards)}</div>'
    another = (
        f'<div style="display: flex; align-items: center; gap: 11px; margin-top: 10px; '
        f'padding: {"9px 12px 9px 14px" if small else "9px 14px 9px 15px"}; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card)">'
        f'{p.ic("link", 18, MUT)}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.35"><strong style="font-size: 14px">5. Another one</strong> '
        f'<span style="{SMALL}; {MUT}">A program that somebody else wrote. Nonlinear checks what it can do before you use it.</span></span>'
        f'<a href="HowItGetsAnother.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Add another…</a></div>'
    )
    more = (
        "" if none_active else
        f'<div style="margin-top: 9px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{fold(p, "More options", 3, "How much Nonlinear may use, wait time, and old ways after a move. You don’t need these.").replace("min-height: 43px", "min-height: 38px")}</div>'
    )
    foot = (
        f'<p style="margin: 7px 2px 0; {SMALL}; line-height: 1.4; {MUT}">'
        f'{"Nothing is sent until you set up a way and say yes." if none_active else "One project can also use a way of its own, in that project’s settings. Your phones always use the main one."}</p>'
    )
    wide = 688 if small else 1040
    body = column(heading + mac_box + grid + another + more + foot, small, wide=wide, pad=14)
    if small:
        body = body.replace("padding: 16px 24px 0", "padding: 10px 18px 0")
    return body

def HowItGets(small=False, mode="Light"):
    p = Page()
    return page(
        "How it gets to your phone and to other people",
        p,
        pref_frame(p, ways_body(p, "cloudflare", small), small) + (thumb(70, 220) if small else ""),
        small,
        mode=mode,
    )

def HowItGetsNone(mode="Light"):
    p = Page()
    return page(
        "How it gets there, before anything is chosen",
        p,
        pref_frame(p, ways_body(p, "none", False), False),
        mode=mode,
    )

# ------------------------------------------------ 3. HowItGetsUse: one way opened
def use_body(p):
    acts = (
        f'<div style="display: flex; align-items: center; gap: 8px">'
        f'<a href="HowItGetsEnd.dc.html" style="{QUIET}; height: 30px; color: var(--stuck); {SMALL}">End this way…</a></div>'
    )
    # Top status card: "Try it" + Free/Paid plan (costs money -> always in sight)
    try_row = (
        f'<li style="display: flex; align-items: center; gap: 13px; padding: 11px 16px 12px">'
        f'<span style="display: flex; align-self: flex-start; padding-top: 2px">{p.st("done", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
        f'<div style="display: flex; align-items: baseline; gap: 9px; flex-wrap: wrap">'
        f'<strong style="font-size: 15px">Works. Tried just now</strong>'
        f'<span style="{MONO}; {MUT}">{CF_ADDR}</span></div>'
        f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">A locked test piece went there and back in 0.2 sec. Phone app files match ours, checked 18 min ago.</p>'
        f'</div>'
        f'<button style="{PRIM}; height: 32px; padding: 0 14px">Try it</button></li>'
    )
    plan_row = (
        f'<li style="display: flex; align-items: center; gap: 14px; padding: 10px 16px 10px; border-top: 1px solid var(--line)">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<span style="{B}">Your plan at Cloudflare</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Free needs no card. With Paid, Cloudflare can bill you.</span>'
        f'</div>{rad(p, "Your plan at Cloudflare", "Free", "Free", "Paid")}</li>'
    )
    status_card = card([try_row, plan_row], "Status and plan")

    # Allowance section
    sec_h = lambda t, right="": (
        f'<div style="display: flex; align-items: baseline; gap: 10px; margin: 14px 0 6px">'
        f'<h3 style="margin: 0; font-size: 15px; font-weight: 700">{t}</h3>'
        f'<span style="flex: 1"></span><span style="{SMALL}; {MUT}">{right}</span></div>'
    )
    def allow_row(label, detail, pct, first=False):
        return (
            f'<li style="display: flex; align-items: center; gap: 14px; padding: 9px 16px; {"" if first else "border-top: 1px solid var(--line)"}">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="{B}">{label}</span> '
            f'<span style="{SMALL}; {MUT}; {NUM}">· {detail}</span></span>'
            f'{gauge(pct, "148px")}'
            f'<span style="width: 42px; text-align: right; {B}; {NUM}">{pct}%</span></li>'
        )
    allow_foot = (
        f'<li style="padding: 8px 16px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; {MUT}; line-height: 1.45">'
        f'From half on, slower; from 70% on, only what waits for you, and both this Mac and the phone say so. Change under More options.</li>'
    )
    allowance = sec_h("Today’s free allowance", "Resets at 7:00 PM · Phone app files don’t count") + card([
        allow_row("Requests today", "13,440 of 100,000", 13, True),
        allow_row("Rows written today", "17,760 of 100,000", 18),
        allow_foot,
    ], "Today’s free allowance")

    # Who has moved and who hasn't (all row titles aligned on the same left edge)
    def mover_row(lead, name, sub, right, first=False):
        return (
            f'<li style="display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 7px 14px 7px 16px; {"" if first else "border-top: 1px solid var(--line)"}">'
            f'<span style="display: flex; flex: none">{lead}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.36">'
            f'<span style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">{name}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></div>'
            f'<span style="flex: none">{right}</span></li>'
        )
    moved_tag = f'<span style="{SMALL}; font-weight: 600; color: var(--done); white-space: nowrap">Moved</span>'
    not_yet_tag = f'<span style="{SMALL}; font-weight: 600; color: var(--prog); white-space: nowrap">Not moved yet</span>'
    wait_tag = f'<span style="{SMALL}; {MUT}; white-space: nowrap">Waiting</span>'
    who_rows = [
        mover_row(p.st("done", 18), f'<strong style="font-size: 14px">Fred’s iPhone</strong>', "Moved December 16 · here now", moved_tag, True),
        mover_row(p.st("done", 18), f'<strong style="font-size: 14px">6 people with Nonlinear</strong>{faces(p, PEOPLE_MOVED, 20, 4)}', "Followed by themselves on December 16 and 17", moved_tag),
        mover_row(p.ic("away", 18, "color: var(--prog)"), f'<strong style="font-size: 14px">Fred’s old iPhone</strong>', "Still on Your Supabase project · last here December 14. Phones need one scan at the new address.", f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Show picture…</button>'),
        mover_row(p.ic("away", 18, "color: var(--prog)"), f'<strong style="font-size: 14px">Luca</strong>{face(p, "Luca", 20)}', "Still on Your Supabase project · follows by itself when Luca opens Nonlinear", not_yet_tag),
        mover_row(p.st("todo", 18), f'<strong style="font-size: 14px">Hana</strong>{face(p, "Hana", 20)}', "Invited December 16 · hasn’t joined yet", wait_tag),
        f'<li style="display: flex; align-items: center; gap: 14px; padding: 8px 14px 8px 16px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="flex: 1; {MUT}">Your old Supabase project stays open beside this until everybody moves or you empty it.</span>'
        f'<button style="{AWAY}; {SMALL}">Turn move around</button>'
        f'<a href="HowItGetsEnd.dc.html" style="{LINK}; {SMALL}">Empty Supabase…</a></li>',
    ]
    who_sec = sec_h("Who has moved here", "Moved from Your Supabase project on December 16 · 7 of 9 moved, 1 invited") + card(who_rows, "Who has moved here")

    more = (
        f'<div style="margin-top: 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{fold(p, "More options", 3, "How much Nonlinear may use (Half slower, 70% only waiting), wait time (10 sec), old way after a move. You don’t need these.").replace("min-height: 43px", "min-height: 38px")}</div>'
    )
    return column(crumb(p, "Your Cloudflare account", acts) + status_card + allowance + who_sec + more, wide=860, pad=16)

def HowItGetsUse(mode="Light"):
    p = Page()
    return page("One way opened: Your Cloudflare account", p, pref_frame(p, use_body(p)), mode=mode)

# ------------------------------------------------ 4. HowItGetsAnother: another carrier
def HowItGetsAnother(mode="Light"):
    p = Page()
    addr = (
        f'<div><span style="display: block; margin-bottom: 6px; font-weight: 600">Its address</span>'
        f'<div style="display: flex; gap: 8px">'
        f'<div role="textbox" aria-label="Address of this way" style="flex: 1; min-width: 0; display: flex; align-items: center; box-sizing: border-box; height: 38px; padding: 0 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card); {MONO}; font-size: 14px">{OTHER_ADDR}</div>'
        f'<button style="{SEC}; height: 38px">Check again</button></div></div>'
    )
    parts = [
        (True, "Phones and mail", "Works"),
        (True, "Shared projects", "Works"),
        (True, "Waits for new messages", "Works"),
        (False, "Phone app files", "Not supported"),
        (False, named("Open lines"), "Not supported"),
        (False, named("Live rooms"), "Not supported"),
    ]
    def part_row(ok, label, state):
        ic = p.st("done", 17) if ok else p.ic("close", 15, MUT)
        return (
            f'<li style="display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 0 14px; border-top: 1px solid var(--line)">'
            f'{ic}<span style="flex: 1; min-width: 0; {B if ok else MUT}">{label}</span>'
            f'<span style="{SMALL}; {MUT}; white-space: nowrap">{state}</span></li>'
        )
    found_head = (
        f'<li style="display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 0 14px; background: var(--well); --ko: var(--well)">'
        f'<span style="flex: 1; {B}">pocket-carry 1.4</span>'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">Limit: none that it knows of · checked just now</span></li>'
    )
    found = (
        f'<div><span style="display: block; margin-bottom: 6px; font-weight: 600">What it can do</span>'
        f'<ul aria-label="What it can do" style="{UL}; border: 1px solid var(--line); border-radius: 9px; overflow: hidden">'
        f'{found_head}{"".join(part_row(*r) for r in parts)}</ul></div>'
    )
    wont = (
        f'<div role="note" style="padding: 12px 14px 13px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<h3 style="margin: 0 0 6px; font-size: 14px; font-weight: 700">What won’t work over this one</h3>'
        f'<ul style="{UL}; display: flex; flex-direction: column; gap: 5px; {SMALL}; line-height: 1.45">'
        f'<li><strong>Writing in the same page or canvas live:</strong> changes sync every few seconds instead.</li>'
        f'<li><strong>Updates within a second:</strong> phones and Macs check every 15 seconds instead.</li>'
        f'<li><strong>Phone app from this address:</strong> phones need a second place for the app’s files.</li>'
        f'</ul></div>'
    )
    trust = (
        f'<p style="margin: 0 2px; {SMALL}; line-height: 1.45; {MUT}">'
        f'Passing the check shows that it works, not who runs it. Everything stays locked on this Mac.</p>'
    )
    body = f'<div style="padding: 14px 20px 18px; display: flex; flex-direction: column; gap: 14px">{addr}{found}{wont}{trust}</div>'
    d = dialog(
        "Add another way",
        640,
        title("Add another way", "Any program that speaks Nonlinear’s way. Nonlinear checks what it can do and guesses nothing.")
        + body
        + footer("Checking sent one locked test piece and read no work of yours.", "Cancel", f'<button style="{PRIM}">Add this way</button>'),
    )
    return page("Adding another way", p, pref_frame(p, ways_body(p), False, veil(d, 74)), mode=mode)

# ------------------------------------------------ 5. HowItGetsMove: changing from one way to another
def HowItGetsMove(mode="Light"):
    p = Page()
    def side_box(tag, name, addr, line2, active=False):
        edge = "border: 1.5px solid var(--acc); background: var(--soft); --ko: var(--soft)" if active else "border: 1px solid var(--line); background: var(--card); --ko: var(--card)"
        return (
            f'<div style="flex: 1; min-width: 0; box-sizing: border-box; padding: 12px 15px 13px; border-radius: 10px; {edge}; line-height: 1.42">'
            f'<span style="{SMALL}; {MUT}">{tag}</span>'
            f'<h3 style="margin: 1px 0 3px; font-size: 16px; font-weight: 700">{name}</h3>'
            f'<span style="display: block; {MONO}; {MUT}">{addr}</span>'
            f'<span style="display: flex; align-items: center; gap: 6px; margin-top: 6px; {SMALL}">{line2}</span></div>'
        )
    ready = f'{p.st("done", 16)}<strong>Tried just now · everything works</strong>'
    pair = (
        f'<div style="display: flex; align-items: center; gap: 11px; margin-bottom: 16px">'
        f'{side_box("From", "Your Cloudflare account", CF_ADDR, "In use now · 2 phones, 8 people")}'
        f'<span style="display: flex; flex: none; {MUT}">{p.ic("chevron", 20)}</span>'
        f'{side_box("To", "A server of yours", SRV_ADDR, ready, True)}</div>'
    )
    phones_card = card([
        f'<li style="display: flex; gap: 13px; padding: 13px 16px 14px">'
        f'<span style="display: flex; align-self: flex-start; padding-top: 1px">{phonepic(p, "--prog")}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<div style="display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap">'
        f'<strong style="font-size: 15px">Your phones (2)</strong>'
        f'<span style="{SMALL}; {MUT}">Fred’s iPhone, Fred’s old iPhone</span></div>'
        f'<p style="margin: 4px 0 0; max-width: 68ch"><strong>Phones can’t follow by themselves.</strong> A phone’s key belongs to the address its app came from. Each phone sends anything waiting first, keeps reading its old copy meanwhile, and asks you to scan once at the new address.</p>'
        f'<p style="margin: 5px 0 0; {SMALL}; {MUT}">If your phone app stays at a second address that doesn’t change, phones follow without scanning.</p>'
        f'</div></li>',
    ], "What happens to your phones")
    people_card = card([
        f'<li style="display: flex; gap: 13px; padding: 13px 16px 14px">'
        f'<span style="display: flex; align-self: flex-start; padding-top: 2px; color: var(--done)">{p.ic("crew", 22)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<div style="display: flex; align-items: center; gap: 9px; flex-wrap: wrap">'
        f'<strong style="font-size: 15px">Other people (8)</strong>'
        f'{faces(p, PEOPLE_ALL, 20, 4)}</div>'
        f'<p style="margin: 4px 0 0; max-width: 68ch"><strong>Everyone with Nonlinear follows by themselves.</strong> This Mac sends each person a locked “We have moved” message with the new address and a fresh key. People who are asleep or away catch up the next time they open Nonlinear, with no new invitation.</p>'
        f'</div></li>',
    ], "What happens to other people")
    # Folded option shown open so "Until I empty it" and "Other…" are directly visible
    old_row = (
        f'<div style="display: flex; align-items: center; gap: 14px; padding: 10px 16px 12px 41px; border-top: 1px solid var(--line)">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="{B}">Empty Your Cloudflare account</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Who hasn’t moved by then needs a new invitation.</span></div>'
        f'{rad(p, "Empty Your Cloudflare account", "Until I empty it", "Until I empty it", "After 7 days", "After 30 days", "Other…", pad=9)}</div>'
    )
    more = (
        f'<div style="margin-top: 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{fold(p, "More options", 1, "When the old way empties. You don’t need this.", open_=True)}{old_row}</div>'
    )
    bar = (
        f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; {SMALL}; line-height: 1.45; {MUT}">You can turn this move around at any time before you empty Cloudflare.</span>'
        f'<a href="HowItGetsUse.dc.html" style="{SEC}; height: 34px">Cancel</a>'
        f'<button style="{PRIM}; height: 34px; padding: 0 15px">Start moving</button></div>'
    )
    body = column(
        crumb(p, "Move to A server of yours")
        + intro("Both ways work side by side while everyone moves over, so nothing is lost and nothing arrives twice.").replace("margin: 0 0 18px", "margin: 0 0 14px")
        + pair
        + f'<div style="display: flex; flex-direction: column; gap: 12px">{phones_card}{people_card}</div>'
        + more
        + bar,
        wide=840,
        pad=20,
    )
    return page("Moving from one way to another", p, pref_frame(p, body), mode=mode)

# ------------------------------------------------ 6. HowItGetsEnd: ending one
def HowItGetsEnd(mode="Light"):
    p = Page()
    move_first = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 11px 14px 12px; '
        f'border: 1px solid var(--acc); border-radius: 9px; background: var(--soft); --ko: var(--soft)">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<strong style="font-size: 14px">Want to keep everyone connected?</strong>'
        f'<span style="display: block; {SMALL}; color: var(--ink)">Move to another way first so phones and people don’t lose touch.</span></div>'
        f'<a href="HowItGetsMove.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Move first…</a></div>'
    )
    still = (
        f'<div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap; {SMALL}">'
        f'<span style="{B}">Still using it:</span>'
        f'<span>Fred’s iPhone, Fred’s old iPhone, and</span>'
        f'{faces(p, PEOPLE_ALL, 20, 4)}</div>'
    )
    def row_item(ic, head_, text, extra="", first=False):
        return (
            f'<li style="display: flex; gap: 11px; padding: 10px 14px 11px; {"" if first else "border-top: 1px solid var(--line)"}">'
            f'<span style="display: flex; align-self: flex-start; padding-top: 1px">{ic}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
            f'<strong>{head_}</strong> {text}{extra}</div></li>'
        )
    ends = (
        f'<div><h3 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">What ends and is taken away here</h3>'
        + card([
            row_item(p.st("done", 18), "On this Mac:", f'Nonlinear stops sending to Cloudflare and deletes its {named("door keys", "Door keys")} from your Mac’s Keychain.', first=True),
            row_item(p.ic("away", 18, MUT), "Phones and people:", "they hear nothing new, and keep what they already had."),
        ], "What ends")
        + '</div>'
    )
    stays_acts = (
        f'<div style="display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-top: 7px">'
        f'{extlink(p, "Open Cloudflare to delete it")}'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Remove with a one-time key…</button></div>'
    )
    stays = (
        f'<div><h3 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">What stays at Cloudflare</h3>'
        + card([
            row_item(p.ic("cloud", 18, MUT), "The small program stays there", "until you delete it. Nonlinear kept no account key, so it can’t remove it by itself.", stays_acts, True),
            row_item(p.ic("person", 18, MUT), "Your Cloudflare account stays", "as it is, with nothing else touched."),
        ], "What stays at Cloudflare")
        + '</div>'
    )
    body = f'<div style="padding: 14px 20px 18px; display: flex; flex-direction: column; gap: 13px">{move_first}{still}{ends}{stays}</div>'
    d = dialog(
        "Stop using Your Cloudflare account?",
        630,
        title("Stop using Your Cloudflare account?", "2 phones and 8 people still use it.")
        + body
        + footer("Your board and backups on this Mac aren’t touched.", "Keep using it", f'<button style="{RED_PRIM}">Stop using Cloudflare</button>'),
    )
    return page("Ending a way", p, pref_frame(p, use_body(p), False, veil(d, 82)), mode=mode)

# ------------------------------------------------ 7. HowItGetsWalk (+ Dark, + Small)
WALK_STEPS = [
 ("Sign in at Cloudflare", "said"),
 ("Make a key", "said"),
 ("Paste the key", "checked"),
 ("Put it up", "todo"),
 ("Check from outside", "todo"),
 ("Delete the key", "todo"),
]

def cf_picture(p):
    """A small schematic of Cloudflare's token-created box, using theme tokens only."""
    return (
        f'<figure aria-label="On Cloudflare’s page: copy the key once" style="margin: 0; flex: 0 0 218px; '
        f'display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: 9px; '
        f'background: var(--well); --ko: var(--well); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 5px; padding: 6px 10px; border-bottom: 1px solid var(--line); {SMALL}; {MUT}">'
        f'<span style="width: 7px; height: 7px; border-radius: 4px; background: var(--line)"></span>'
        f'<span style="width: 7px; height: 7px; border-radius: 4px; background: var(--line)"></span>'
        f'<span style="margin-left: 3px">Cloudflare</span></div>'
        f'<div style="padding: 10px 11px 11px; display: flex; flex-direction: column; gap: 7px; {SMALL}">'
        f'<span style="font-weight: 700; color: var(--ink)">Your key was created</span>'
        f'<div style="display: flex; align-items: center; gap: 6px; padding: 5px 7px; border: 1px solid var(--line); border-radius: 6px; background: var(--card); --ko: var(--card)">'
        f'<span style="flex: 1; {MONO}; {MUT}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">cf-••••••••••</span>'
        f'<span style="padding: 1px 7px; border-radius: 5px; background: var(--acc); color: var(--onacc); font-weight: 600">Copy</span></div>'
        f'<span style="{MUT}; line-height: 1.35">Shown once. Paste it into Nonlinear on the left.</span>'
        f'</div></figure>'
    )

def HowItGetsWalk(small=False, mode="Light"):
    """Guided way for Cloudflare: Step 1 (You said so, gray tick) and Step 3 (Nonlinear checks by itself,
    green tick, with "It looks different at mine")."""
    p = Page()
    # Left rail: all 6 steps of the Cloudflare walk
    def rail_step(i, label, kind):
        cur = i == 2
        if kind == "said":
            mark = gray_tick(p, 17)
            sub = f'<span style="display: block; {SMALL}; {MUT}">You said so</span>'
        elif kind == "checked":
            mark = p.st("done", 18)
            sub = f'<span style="display: block; {SMALL}; color: var(--ink); font-weight: 500">Checked</span>'
        else:
            mark = p.st("todo", 18)
            sub = ""
        bg = "background: var(--sel); --ko: var(--sel); font-weight: 600" if cur else "" if kind != "todo" else MUT
        pad_y = "5px" if small else "7px"
        return (
            f'<li{" aria-current=\"step\"" if cur else ""} style="display: flex; align-items: flex-start; gap: 9px; '
            f'padding: {pad_y} 9px; border-radius: 7px; line-height: 1.3; {bg}">'
            f'<span style="display: flex; padding-top: 1px">{mark}</span>'
            f'<span style="min-width: 0"><span style="display: block">{i + 1}. {label}</span>{sub}</span></li>'
        )
    nav_w = 198 if small else 244
    rail = (
        f'<nav aria-label="Set up Cloudflare" style="--ko: var(--side); flex: 0 0 {nav_w}px; box-sizing: border-box; '
        f'padding: {"12px 9px" if small else "16px 11px"}; display: flex; flex-direction: column; gap: {12 if small else 20}px">'
        f'<div style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 8px">{MARK}'
        f'<span style="font-size: {15 if small else 16}px; font-weight: 700">Set up Cloudflare</span></div>'
        f'<ol style="{UL}; display: flex; flex-direction: column; gap: {2 if small else 4}px">'
        f'{"".join(rail_step(i, l, k) for i, (l, k) in enumerate(WALK_STEPS))}</ol>'
        f'<p style="margin: auto 8px 4px; {SMALL}; line-height: 1.45; {MUT}">'
        f'Free plan. Stop anywhere and come back later. Nothing is used until step 5 finishes.</p></nav>'
    )

    # Top header inside <main>
    alt_btns = (
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">I know how this works</button>'
        if small else
        f'<div style="display: flex; align-items: center; gap: 8px">'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">I know how this works</button>'
        f'<button style="{QUIET}; height: 30px; {SMALL}">Use Terminal</button></div>'
    )
    top_row = (
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: {10 if small else 14}px">'
        f'<div><h1 style="margin: 0; font-size: {19 if small else 24}px; line-height: 1.2; font-weight: 700">Set up your Cloudflare account</h1>'
        f'{"" if small else f"<p style=\"margin: 3px 0 0; {SMALL}; {MUT}\">Cloudflare passes locked messages between your phone, other people and this Mac.</p>"}</div>'
        f'{alt_btns}</div>'
    )

    # Step 1 card: completed by "You say so" (gray tick, never green)
    step1 = (
        f'<section aria-label="Step 1: Sign in at Cloudflare" style="padding: {"9px 13px 10px" if small else "14px 18px 15px"}; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'<div style="display: flex; align-items: center; gap: 9px">'
        f'{gray_tick(p, 18)}'
        f'<h2 style="margin: 0; flex: 1; min-width: 0; font-size: {14 if small else 15}px; font-weight: 700">1. Sign in at Cloudflare, or make an account</h2>'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">You said so</span>'
        f'{extlink(p, "Open Cloudflare", button=True).replace("height: 30px", "height: 26px" if small else "height: 28px")}'
        f'</div>'
        f'<p style="margin: {"4px 0 0 27px" if small else "6px 0 0 27px"}; {SMALL}; line-height: 1.45; {MUT}">'
        f'Best one with nothing else in it, and without a card on file. The free plan needs no card.'
        f'{"" if small else " Only you can check that, so this step stays marked “You said so”."}</p></section>'
    )

    # Step 2: quiet collapsed line
    step2 = (
        f'<div style="display: flex; align-items: center; gap: 9px; margin-top: {7 if small else 12}px; '
        f'padding: {"6px 13px" if small else "10px 18px"}; border: 1px solid var(--line); border-radius: 9px; '
        f'background: var(--card); --ko: var(--card); {SMALL}">'
        f'{gray_tick(p, 17)}'
        f'<strong style="color: var(--ink)">2. Make a key</strong>'
        f'<span style="flex: 1; min-width: 0; {MUT}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">Workers Scripts, Edit · ends in 7 days</span>'
        f'<span style="{MUT}; white-space: nowrap">You said so</span>{far(p)}</div>'
    )

    # Step 3: hero active card where Nonlinear checks by itself + "It looks different at mine"
    key_box = (
        f'<div style="display: flex; align-items: center; gap: 8px; padding: {"6px 7px 6px 11px" if small else "8px 9px 8px 13px"}; '
        f'border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card)">'
        f'{p.st("done", 17)}'
        f'<span style="flex: 1; min-width: 0; font-size: {13 if small else 14}px">Pasted into this Mac’s own box. '
        f'<span style="{MUT}">Never saved. Clipboard emptied.</span></span>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Look again</button></div>'
    )
    checked_box = (
        f'<div role="status" style="margin-top: {7 if small else 10}px; padding: {"8px 11px 9px" if small else "11px 14px 12px"}; '
        f'border-radius: 8px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.44">'
        f'<div style="display: flex; align-items: center; gap: 7px; font-weight: 700; color: var(--done)">'
        f'{p.ic("check", 15)}<span>Checked by Nonlinear just now</span></div>'
        f'<dl style="margin: 6px 0 0; display: grid; grid-template-columns: 144px minmax(0, 1fr); gap: 4px 10px">'
        f'<dt style="{MUT}">Account found</dt><dd style="margin: 0"><strong>fred-nonlinear</strong> <span style="{MUT}">· Free plan</span></dd>'
        f'<dt style="{MUT}">Other programs there</dt><dd style="margin: 0"><strong>None</strong></dd>'
        f'<dt style="{MUT}">You should see now</dt><dd style="margin: 0">Your account name above, with “None”.</dd>'
        f'</dl></div>'
    )
    mid_content = (
        f'{key_box}{checked_box}'
        if small else
        f'<div style="display: flex; align-items: flex-start; gap: 16px; margin-top: 12px">'
        f'<div style="flex: 1; min-width: 0">{key_box}{checked_box}</div>{cf_picture(p)}</div>'
    )
    diff_drawer = (
        f'<div style="margin-top: {9 if small else 15}px; padding-top: {8 if small else 13}px; border-top: 1px solid var(--line)">'
        f'<div style="display: flex; align-items: center; gap: 7px; {SMALL}">'
        f'<span style="display: flex; transform: rotate(90deg); {MUT}">{p.ic("chevron", 12)}</span>'
        f'<strong style="color: var(--ink)">It looks different at mine</strong>'
        f'<span style="flex: 1"></span>'
        f'<span style="{MUT}; white-space: nowrap">Last checked December 18</span>'
        f'<button style="{LINK}; {SMALL}; margin-left: 8px">Ask an agent</button></div>'
        f'<p style="margin: 5px 0 0 19px; {SMALL}; line-height: 1.48; max-width: 72ch; {MUT}; text-wrap: pretty">'
        f'If you don’t see a key to copy on Cloudflare’s page: open Manage Account, then Account tokens, choose Create custom token, and pick Workers Scripts, Edit. Copy it once and paste it above.</p></div>'
    )
    step3 = (
        f'<section aria-label="Step 3: Paste the key" style="margin-top: {7 if small else 12}px; '
        f'padding: {"11px 13px 11px" if small else "17px 19px 16px"}; border: 1.5px solid var(--acc); '
        f'border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 9px">'
        f'<span style="flex: none; width: 22px; height: 22px; border-radius: 11px; background: var(--acc); color: var(--onacc); '
        f'display: grid; place-items: center; {SMALL}; font-weight: 700">3</span>'
        f'<h2 style="margin: 0; flex: 1; min-width: 0; font-size: {15 if small else 17}px; font-weight: 700">Paste the key</h2>'
        f'{pill(p.ic("check", 14) + "Cloudflare answered", "done")}</div>'
        f'<p style="margin: {"4px 0 8px" if small else "6px 0 0"}; font-size: {13 if small else 14}px; line-height: 1.45; max-width: 74ch">'
        f'Paste the key from step 2. Nonlinear checks it now, uses it once in step 4, and forgets it.</p>'
        f'{mid_content}{diff_drawer}</section>'
    )

    wide = 720 if small else 860
    pad = "12px 18px 0" if small else "32px 36px 0"
    mid = (
        f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: {pad}">'
        f'<div style="width: {wide}px; max-width: 100%">{top_row}{step1}{step2}{step3}</div></div>'
    )
    foot_note = "You can stop here." if small else "If you stop here, delete the key at Cloudflare or let it end."
    foot = (
        f'<div style="flex: none; border-top: 1px solid var(--line); padding: {"9px 18px" if small else "13px 36px"}; '
        f'display: flex; justify-content: center"><div style="width: {wide}px; max-width: 100%; display: flex; align-items: center; gap: 10px">'
        f'<a href="HowItGetsNone.dc.html" style="{SEC}; height: {30 if small else 34}px">Later</a>'
        f'<span style="flex: 1; min-width: 0; {SMALL}; {MUT}">{foot_note}</span>'
        f'<button style="{PRIM}; height: {32 if small else 36}px; padding: 0 {13 if small else 16}px">Go on to step 4: Put it up</button></div></div>'
    )
    return page(
        "Guided way for Cloudflare: steps 1 and 3",
        p,
        rail + main(mid + foot).replace("flex: 999 1 560px", "flex: 1"),
        small,
        mode=mode,
    )

# ------------------------------------------------ 8. HowItGetsBroken: doesn't get through right now
def HowItGetsBroken(mode="Light"):
    p = Page()
    alert = (
        f'<section role="alert" style="display: flex; gap: 14px; padding: 15px 18px 16px; '
        f'border: 1px solid var(--stuck); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{p.st("stuck", 22)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<div style="display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap">'
        f'<h2 style="margin: 0; font-size: 16px; font-weight: 700">Your Cloudflare account isn’t answering</h2>'
        f'<span style="{SMALL}; font-weight: 600; color: var(--stuck)">Since today at 2:14 PM (33 minutes ago)</span></div>'
        f'<p style="margin: 5px 0 0; font-size: 14px; max-width: 72ch">Nonlinear couldn’t reach <span style="{MONO}">{CF_ADDR}</span>. It tries again every minute by itself.</p>'
        f'<p style="margin: 6px 0 0; font-size: 14px"><strong>Your board and agents on this Mac go on as usual. Nothing is lost.</strong></p>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 9px; margin-top: 12px">'
        f'<button style="{PRIM}">Try again now</button>'
        f'{extlink(p, "Check Cloudflare’s status", button=True).replace("height: 30px", "height: 32px")}'
        f'<a href="HowItGetsMove.dc.html" style="{SEC}">Move to another way…</a>'
        f'<button style="{QUIET}">Copy details</button></div></div></section>'
    )
    def st_row(i, ic, heading, sub, state, col):
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 12px; padding: 11px 16px 12px; {"border-top: 1px solid var(--line)" if i else ""}">'
            f'<span style="flex: none; display: flex; padding-top: 2px">{ic}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.4"><span style="{B}">{heading}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></span>'
            f'<span style="flex: none; {SMALL}; font-weight: {500 if col == "--mut" else 600}; color: var({col}); white-space: nowrap">{state}</span></li>'
        )
    works_rows = [
        st_row(0, p.st("done", 18), "Your board, backups and agents on this Mac", "Everything is saved here first.", "Works as usual", "--mut"),
        st_row(1, p.st("done", 18), "Reading and writing on phones and other computers", "Phones and people keep what they had at 2:14 PM. New answers wait on their side.", "Works as usual", "--mut"),
        st_row(2, p.ic("away", 18, "color: var(--prog)"), "Sending news out and taking answers in", "3 changes here wait to go out. They go out by themselves once Cloudflare answers.", "Waiting since 2:14 PM", "--prog"),
        st_row(3, p.st("stuck", 18), "Live pages and live rooms", "Nora and Tomas can keep writing, and their changes join once it is back.", "Paused", "--stuck"),
    ]
    def do_row(i, n, heading, sub, right=""):
        badge = (
            f'<span aria-hidden="true" style="flex: none; width: 20px; height: 20px; margin-top: 1px; display: grid; place-items: center; '
            f'border-radius: 10px; background: var(--well); --ko: var(--well); box-shadow: 0 0 0 1px var(--line); {SMALL}; {B}">{n}</span>'
        )
        return (
            f'<li style="display: flex; align-items: center; gap: 11px; padding: 10px 16px 11px; {"border-top: 1px solid var(--line)" if i else ""}">'
            f'{badge}<span style="flex: 1; min-width: 0; line-height: 1.4"><span style="{B}">{heading}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></span>{right}</li>'
        )
    todo_rows = [
        do_row(0, 1, "Wait a few minutes", "Outages at Cloudflare usually clear on their own. Nonlinear checks every minute and catches up by itself."),
        do_row(1, 2, "Check this Mac’s internet and your Cloudflare page", "Make sure this Mac is online and the program is still in your Cloudflare account.", extlink(p, "Open Cloudflare")),
        do_row(2, 3, "Or move to another way", "If this lasts, set up Supabase or a server of yours. Everything on this Mac stays safe.", f'<a href="HowItGetsMove.dc.html" style="{LINK}; {SMALL}">Move to another…</a>'),
    ]
    more = (
        f'<div style="margin-top: 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{fold(p, "More options", 3, "Your settings stay as you left them. Wait time is 10 sec. You don’t need these.")}</div>'
    )
    body = column(
        alert
        + f'<h3 style="margin: 18px 0 8px; font-size: 15px; font-weight: 700">What works right now</h3>'
        + card(works_rows, "What works right now")
        + f'<h3 style="margin: 18px 0 8px; font-size: 15px; font-weight: 700">What you can do</h3>'
        + card(todo_rows, "What you can do")
        + more,
        wide=820,
        pad=20,
    )
    return page("When it doesn’t get through right now", p, pref_frame(p, body), mode=mode)

# ------------------------------------------------ Export rows for build.py
GT = [
 [
  ("HowItGets", "How it gets there: all ways, one in use, one Not yet", HowItGets, False),
  ("HowItGetsNone", "How it gets there: before anything is chosen", HowItGetsNone, False),
  ("HowItGetsUse", "How it gets there: one way opened", HowItGetsUse, False),
  ("HowItGetsAnother", "How it gets there: adding another way", HowItGetsAnother, False),
  ("HowItGetsSmall", "How it gets there: all ways, small window", lambda: HowItGets(True), True),
  ("HowItGetsDark", "How it gets there: all ways, dark", lambda: HowItGets(mode="Dark"), False),
 ],
 [
  ("HowItGetsMove", "How it gets there: moving to another way", HowItGetsMove, False),
  ("HowItGetsEnd", "How it gets there: ending a way", HowItGetsEnd, False),
  ("HowItGetsWalk", "How it gets there: guided way for Cloudflare, steps 1 and 3", HowItGetsWalk, False),
  ("HowItGetsBroken", "How it gets there: doesn’t get through right now", HowItGetsBroken, False),
  ("HowItGetsWalkSmall", "How it gets there: guided way for Cloudflare, small window", lambda: HowItGetsWalk(True), True),
  ("HowItGetsWalkDark", "How it gets there: guided way for Cloudflare, dark", lambda: HowItGetsWalk(mode="Dark"), False),
 ],
]
GT = [[(name, title_, told(draw), small) for name, title_, draw, small in row] for row in GT]
