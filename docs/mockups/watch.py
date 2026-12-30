"""A browser for agents, and what works for an agent right now (set watch):
- WatchBrowser (+ WatchBrowserDark in Indigo dark): a chat at the left and the Browser
  pane at the right with two tabs (the running app and a documentation website), who has
  the page, the mark where the agent last pressed, Take over, and what it did here.
- WatchAsks: the agent asks to open a new website in Nonlinear's own frame, with the full
  address and No, Once, Always this website.
- WatchYours: the owner took over to sign in ("You have this page. Merino waits." and
  "Give it back"), with one quiet sentence that the agent doesn't see what is typed.
- WatchWebsites: browser and website rights on Rules beside What protects you: ask for
  each website or for none, always allowed and never open lists, shared or per-agent
  sign-ins, and "Forget what it stored".
- WatchSide: a chat with the side panel open (Issues, Pull requests, Helpers with three
  states, In the background with running tests and a server, and folded "3 finished").
- WatchHelper: one helper opened beside the chat: what it was told, what it says, read
  only, how to get back, and Stop.
- WatchCommand: one background command opened: what it printed, how long it has run, and
  the question before stopping a server that another agent uses.
- WatchHidden: the same chat with the side panel hidden, showing the toggle button with
  its small number.
- WatchCrew: Who is there with everybody's helpers and commands under each agent, and
  "5 agents, 9 helpers, 3 commands" at the top.
- WatchPhone (390 x 844): an agent's page on the phone with its helpers and commands, one
  helper just being stopped.
- WatchPhonePage (390 x 844): on the phone, the newest picture of the page the agent has
  open, when it was taken, and Stop.

Today is Friday, December 18, 2026. All agent names come from kit.AV."""
import re
from kit import *
import who_checks  # keeps earlier INFO tooltip numbering untouched
import chats
import phone
import workbench
from accounts import MONO, QUIET
from accounts_more import CODEX, LINK, ONE, TWO, swap
from board import ISS, issue_link
from chats import CHATS, SMALL, UL, chat, edge, gridtool, has, said, step, tabs, tool
from daily import CARET, DOWN, page
from keys import NUM, rad
from needs_you import meter, pull
from phone import (
    OTHER_,
    PAD,
    SPIN,
    back as phone_back,
    goes_on,
    low as phone_low,
    screen as phone_screen,
    small as phone_small,
    to as phone_to,
    words as phone_words,
)
from rest import saved
from rooms import stopmark
from routing import B, INFO, card, column, far, flip, fold, told
from rules_page import model_btn, protects_section, some_picker
from screens import MUT
from settings_list import _fold_row, settings_frame
from tools_more import PANE_KEYS, pane_bar
from workbench import sign
from workbench_more import LOCK

# Two missing icons drawn by the rules of kit.I (hand-drawn 24x24 paths, Pencil / Stamp / Yarn).
I.update({
    "globe": dict(
        body=[
            "M12.300 3.900c4.700-.1 8.100 3.600 8 8.200-.1 4.700-3.700 8.200-8.300 8.100"
            "-4.600-.1-8.100-3.500-8-8.200.1-4.600 3.600-8 8.300-8.100z"
        ],
        det=[
            "M4.600 12c4.900.2 9.900.2 14.800 0",
            "M12.100 4.300c-3.100 2.300-3.100 13.100 0 15.400",
            "M12.100 4.300c3.100 2.300 3.100 13.100 0 15.400",
        ],
    ),
    "sidepanel": dict(
        body=[
            "M4.400 5c5-.4 10.100-.4 15.200 0 .4 4.700.4 9.300 0 14"
            "-5.100.3-10.100.3-15.100 0-.4-4.700-.4-9.300-.1-14z"
        ],
        det=["M15.200 5.500l-.1 13"],
    ),
})

WATCH_INFO = {}
assert all(len(t) <= 240 for t in WATCH_INFO.values())


def _told(draw):
    """Scoped tooltip wrapper so earlier files keep their exact tooltip IDs."""
    def run():
        before = dict(INFO)
        INFO.update(WATCH_INFO)
        try:
            return draw()
        finally:
            INFO.clear()
            INFO.update(before)
    return told(run)


# ================================================================
# Shared data: Merino's helpers, commands, and Crew overview
# ================================================================

# One store of active work so WatchSide, WatchHelper, WatchCommand, WatchCrew, and WatchPhone agree.
# Helper tuple: (title, model, state_key, state_label, elapsed, note)
# state_key in {"working", "waiting", "done", "stopping"}
MERINO_HELPERS = [
    ("Check every caller of claim()", "Haiku 5.5", "working", "Working", "1 min 14 sec", "Claude Code hook"),
    ("Try 200 claims at once in a test", "Sonnet 5.6", "waiting", "Waits for a yes", "38 sec", "Claude Code hook"),
    ("Sum up the three lock logs", "Qwen 80B on gpu-box", "done", "Done", "9 sec", "Asked through Nonlinear"),
]

# Command tuple: (cmd, running, elapsed, last_line, port_note)
MERINO_COMMANDS = [
    ("cargo test -p nonlinear-core", True, "42 sec", "140 of 200 passed · round_140 ok", ""),
    ("vite --port 5173", True, "14 min", "Local: http://localhost:5173/", "Also used by Shetland"),
]

# Active count for Merino's panel button badge: 2 live helpers + 2 running commands = 4
MERINO_ACTIVE = (
    sum(1 for _, _, st, *_ in MERINO_HELPERS if st in ("working", "waiting", "stopping"))
    + sum(1 for _, run, *_ in MERINO_COMMANDS if run)
)
assert MERINO_ACTIVE == 4

# Crew overview: exactly 5 agents, 9 helpers, 3 commands
CREW_ACTIVE = [
    (
        "Merino", "Working on NON-14", "", ONE, "20 sec ago",
        MERINO_HELPERS,
        MERINO_COMMANDS,
    ),
    (
        "Shetland", "Working on NON-12", "", TWO, "1 min ago",
        [
            ("Check keyboard focus order on the board", "Haiku 5.5", "working", "Working", "2 min 05 sec", "Claude Code hook"),
            ("Compare dark contrast on card borders", "Haiku 5.5", "working", "Working", "49 sec", "Claude Code hook"),
        ],
        [
            ("npm run check --watch", True, "9 min", "0 errors, watching 42 files", ""),
        ],
    ),
    (
        "Madder", "Checking NON-28", "", f'OpenAI, work <span style="{SMALL}; {B}; {NUM}">· $1.85</span>', "1 min ago",
        [
            ("Read diff of sync.rs for lock order", "GPT-6.2-Sol", "working", "Working", "1 min 30 sec", "Codex hook"),
            ("List tests touching sync.rs", "GPT-6.2-Sol", "done", "Done", "18 sec", "Codex hook"),
        ],
        [],
    ),
    (
        "Weld", "Stuck on NON-21", "--stuck", CODEX, "2 min ago",
        [
            ("Group 42 duplicate label names", "Qwen 80B on gpu-box", "done", "Done", "4 sec", "Asked through Nonlinear"),
        ],
        [],
    ),
    (
        "Jacob", "Waiting on you", "--ask", ONE, "8 min ago",
        [
            ("Draft December release note summary", "Sonnet 5.6", "waiting", "Waits for a yes", "4 min", "Claude Code hook"),
        ],
        [],
    ),
]
assert len(CREW_ACTIVE) == 5
assert sum(len(a[5]) for a in CREW_ACTIVE) == 9
assert sum(len(a[6]) for a in CREW_ACTIVE) == 3


# ================================================================
# Shared chat chrome with Browser and Side panel toggle buttons
# ================================================================

def _header_toggle(p, ic_name, label, pressed=False, count=0, href=""):
    """Toggle button in the chat header for Browser or the side panel."""
    if pressed:
        look = "border: 1px solid transparent; background: var(--sel); --ko: var(--sel); font-weight: 600; color: var(--ink)"
    else:
        look = f"border: 1px solid var(--line); background: var(--card); --ko: var(--card); font-weight: 500; color: var(--ink)"
    badge = (
        f'<span style="min-width: 18px; height: 18px; box-sizing: border-box; padding: 0 5px; border-radius: 9px; '
        f'background: var(--acc); color: var(--onacc); font-size: 13px; font-weight: 700; line-height: 18px; '
        f'text-align: center; {NUM}">{count}</span>'
        if count else ""
    )
    lab = f'<span>{label}</span>' if label else ""
    tag = f'<a href="{href}"' if href else '<button'
    end = '</a>' if href else '</button>'
    aria = f' aria-label="{label or "Show Merino’s work"}{f": {count} running" if count else ""}{", open" if href and pressed else ""}"'
    # A link leads to the drawing with it open or closed. A button is a switch.
    if not href:
        aria += f' aria-pressed="{"true" if pressed else "false"}"'
    return (
        f'{tag}{aria} style="flex: none; display: inline-flex; align-items: center; gap: 6px; height: 28px; '
        f'padding: 0 {7 if not label else 9}px; border-radius: 7px; {SMALL}; white-space: nowrap; {look}">'
        f'{p.ic(ic_name, 15)}{lab}{badge}{end}'
    )


def watch_chat(p, items, foot, browser_on=False, panel_on=False, panel_count=MERINO_ACTIVE,
               writing=False, wide_chat=False, compact_bar=False, hint="Write to Merino"):
    """Merino's chat pane using chats.chat, modern model button beside the box, and Browser + Side panel controls."""
    work_bar = has(p, 14, "33", "5 of 6" if compact_bar else "5 of 6 checks passed")
    c = chat(p, "merino", items, foot, line_=work_bar, now=True, writing=writing, hint=hint)

    # Modern chat head: only who it is (matching routing.atbox / rules_page), and Opus 5.6, High beside the text box.
    c = swap(c, chats.where(p, "merino"), "")
    c = swap(
        c,
        '<h2 style="flex: 0 1 auto; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 700">Merino</h2>',
        '<h2 style="flex: none; margin: 0; white-space: nowrap; font-size: 14px; font-weight: 700">Merino</h2>',
    )
    c, n = re.subn(
        r'<button aria-haspopup="dialog" aria-expanded="\w+" aria-label="Tuning: .*?</button>',
        lambda _: model_btn(p, "Opus 5.6", "High"),
        c,
    )
    assert n == 1

    # Add Browser and Side panel toggle buttons before the fill/more/close buttons in the chat head.
    b_btn = _header_toggle(p, "globe", "Browser", pressed=browser_on, href="WatchBrowser.dc.html")
    s_btn = _header_toggle(
        p, "sidepanel", "", pressed=panel_on, count=panel_count,
        href="WatchHidden.dc.html" if panel_on else "WatchSide.dc.html",
    )
    fill_html = gridtool("fill", "Fill the page")
    c = swap(c, fill_html, b_btn + s_btn + ("" if compact_bar else fill_html))

    # When the chat fills the full width (WatchHidden), keep a calm centered measure (~76ch).
    if wide_chat:
        c = swap(
            c,
            'padding: 16px 18px 14px; display: flex; flex-direction: column; justify-content: flex-end; gap: 13px">',
            'padding: 16px 18px 14px; display: flex; flex-direction: column; justify-content: flex-end; gap: 13px; '
            'width: 100%; max-width: 780px; box-sizing: border-box; margin: 0 auto">',
        )
        c = swap(
            c,
            '<div style="position: relative; flex: none; padding: 0 14px 12px">',
            '<div style="position: relative; flex: none; width: 100%; max-width: 780px; box-sizing: border-box; margin: 0 auto; padding: 0 18px 12px">',
        )
    return c


def watch_frame(p, inner, theme="Fleece", mode="Light", title_t="Browser and active work"):
    """Chats window frame (newest sidebar + Chats tab bar + split main body)."""
    top_tabs = tabs(p, ("merino",), "merino")
    return page(title_t, p, sidebar(p, "chats") + main(top_tabs + inner), theme=theme, mode=mode)


# ================================================================
# Shared Browser pane pieces (Drawings 1, 2, 3, 10)
# ================================================================

def _browser_tabs(p, active_idx=0, tab2_label="Rust docs · doc.rust-lang.example", tab2_wait=False):
    """Top tab strip of the Browser pane. Each tab opened by an agent shows its face."""
    def btab(idx, face_who, label, waiting=False):
        on = idx == active_idx
        if on:
            look = "background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); font-weight: 600; color: var(--ink)"
        else:
            look = f"background: none; font-weight: 500; {MUT}"
        wait_dot = (
            f'<span role="img" aria-label="Waiting for your answer" style="flex: none; display: flex; color: var(--ask)">{p.ic("waiting", 15)}</span>'
            if waiting else ""
        )
        return (
            f'<div role="tab" tabindex="0" aria-selected="{"true" if on else "false"}" '
            f'style="flex: 0 1 auto; min-width: 0; max-width: 280px; display: flex; align-items: center; gap: 7px; '
            f'height: 30px; padding: 0 4px 0 8px; border-radius: 7px; {SMALL}; {look}">'
            f'{p.av(face_who, 17)}'
            f'<span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{label}</span>'
            f'{wait_dot}'
            f'<button aria-label="Close {label}" style="flex: none; width: 22px; height: 22px; display: grid; place-items: center; '
            f'border: 0; border-radius: 5px; background: none; {MUT}">{p.ic("close", 11)}</button></div>'
        )
    tabs_html = (
        btab(0, "Merino", "NON-14 · localhost:5173")
        + btab(1, "Merino", tab2_label, waiting=tab2_wait)
    )
    add_tab = (
        f'<button aria-label="Open a tab" title="Open a tab" style="flex: none; width: 28px; height: 28px; '
        f'display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("plus", 15)}</button>'
    )
    close_pane = tool(p, "close", "Close Browser")
    return (
        f'<div style="--ko: var(--side); flex: none; display: flex; align-items: center; gap: 6px; '
        f'height: 42px; box-sizing: border-box; padding: 0 8px 0 10px; border-bottom: 1px solid var(--line); background: var(--side)">'
        f'<span style="display: inline-flex; align-items: center; gap: 6px; padding-right: 4px; {SMALL}; font-weight: 700; white-space: nowrap">'
        f'{p.ic("globe", 15, "color: var(--acc)")}Browser</span>'
        f'<div role="tablist" aria-label="Browser tabs" style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 5px">'
        f'{tabs_html}{add_tab}</div>{close_pane}</div>'
    )


def _address_bar(p, addr, local=True, show_proof=True):
    """Address and browser controls bar."""
    nav_btn = lambda inner, label, dim=False: (
        f'<button aria-label="{label}" title="{label}"{" aria-disabled=\"true\"" if dim else ""} style="flex: none; width: 28px; height: 28px; display: grid; '
        f'place-items: center; border: 0; border-radius: 7px; background: none; {MUT}{"; opacity: .4" if dim else ""}">{inner}</button>'
    )
    lead = (
        '<span role="img" aria-label="Running on this Mac" style="flex: none; width: 8px; height: 8px; border-radius: 4px; background: var(--done)"></span>'
        if local else LOCK(14, MUT)
    )
    proof_btn = (
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">{p.ic("proof", 14)}Save as proof</button>'
        if show_proof else ""
    )
    open_ext = (
        f'<button aria-label="Open in your browser" title="Open in your browser" style="{SEC}; height: 28px; padding: 0 8px; {SMALL}">'
        f'{p.ic("link", 14, MUT)}</button>'
    )
    back_ic = f'<span style="display: flex; transform: rotate(180deg)">{p.ic("chevron", 14)}</span>'
    local_tag = f'<span style="flex: none; {MUT}">On this Mac</span>' if local else ""
    return (
        f'<div style="flex: none; display: flex; align-items: center; gap: 6px; height: 42px; box-sizing: border-box; '
        f'padding: 0 10px; border-bottom: 1px solid var(--line); background: var(--panel); --ko: var(--panel)">'
        f'{nav_btn(back_ic, "Back")}'
        f'{nav_btn(p.ic("chevron", 14), "Forward", dim=True)}'
        f'{nav_btn(sign("again", 15), "Reload")}'
        f'<div style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; height: 28px; '
        f'box-sizing: border-box; padding: 0 10px; border: 1px solid var(--line); border-radius: 7px; '
        f'background: var(--well); --ko: var(--well); {SMALL}">'
        f'{lead}<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500">{addr}</span>'
        f'{local_tag}</div>'
        f'{proof_btn}{open_ext}</div>'
    )


def _app_viewport(p, compact=False):
    """The running Nonlinear app for NON-14 inside the Browser pane, with the mark where Merino last pressed."""
    bar = lambda w, c="--line": f'<span style="display: block; width: {w}; height: 8px; border-radius: 4px; background: var({c})"></span>'
    rail_w = "20%" if compact else "23%"
    rail_pad = "10px 8px" if compact else "16px 14px"
    rail = (
        f'<div aria-hidden="true" style="flex: 0 0 {rail_w}; box-sizing: border-box; padding: {rail_pad}; '
        f'background: var(--side); border-right: 1px solid var(--line); display: flex; flex-direction: column; gap: {8 if compact else 12}px">'
        f'{bar("78%")}{bar("58%")}{bar("72%", "--mut").replace("background: var(--mut)", "background: var(--mut); opacity: .5")}'
        f'{bar("52%")}{bar("66%")}</div>'
    )
    # Press mark: concentric accent ring right on the button + crisp pill tag that never covers text.
    ring_mark = (
        '<span role="img" aria-label="Where Merino last pressed" '
        'style="position: absolute; right: 10px; top: 50%; transform: translateY(-50%); width: 22px; height: 22px; '
        'border-radius: 11px; background: color-mix(in srgb, var(--acc) 26%, transparent); '
        'box-shadow: 0 0 0 2px var(--acc); display: grid; place-items: center">'
        '<span style="width: 8px; height: 8px; border-radius: 4px; background: var(--acc)"></span></span>'
    )
    tag_text = "Merino pressed here" if compact else "Merino pressed here · 12 sec ago"
    press_tag = (
        f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px; '
        f'border-radius: 12px; background: var(--acc); color: var(--onacc); --ko: var(--acc); '
        f'{SMALL}; font-weight: 600; white-space: nowrap; box-shadow: 0 4px 12px rgba(10, 14, 20, .2)">'
        f'{p.ic("point", 13)}{tag_text}</span>'
    )
    refusal = (
        f'<div style="display: flex; gap: {9 if compact else 12}px; padding: {10 if compact else 14}px {11 if compact else 16}px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'{p.av("Merino", 30 if compact else 38)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
        f'<strong style="font-size: {14 if compact else 15}px">Merino has this issue.</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">For 12 min.</span>'
        f'<span style="{SEC}; height: {26 if compact else 30}px; margin-top: {6 if compact else 8}px; {SMALL}">Take NON-17 instead</span>'
        f'</div></div>'
    )
    test_row = (
        f'<div style="display: flex; align-items: flex-start; gap: 8px; padding-top: {2 if compact else 6}px">'
        f'{"" if compact else f"<span style=\"line-height: 30px; {SMALL}; {MUT}; white-space: nowrap\">Test as agent</span>"}'
        f'{"" if compact else f"<span style=\"display: inline-flex; align-items: center; height: 30px; padding: 0 10px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); {SMALL}; font-weight: 500\">Shetland</span>"}'
        f'<div style="display: flex; flex-direction: column; align-items: flex-start; gap: 6px">'
        f'<span style="position: relative; display: inline-flex; align-items: center">'
        f'<span style="{SEC}; height: {28 if compact else 30}px; padding: 0 {40 if compact else 42}px 0 11px; '
        f'border-color: var(--acc); background: var(--soft); --ko: var(--soft); {SMALL}">Try as Shetland</span>'
        f'{ring_mark}</span>'
        f'{press_tag}</div></div>'
    )
    body_pad = "11px 12px 13px" if compact else "18px 22px"
    title_sz = "15px" if compact else "17px"
    return (
        f'<div style="flex: 1; min-height: 0; box-sizing: border-box; border: 1px solid var(--line); border-radius: 10px; '
        f'overflow: hidden; display: flex; background: var(--card); --ko: var(--card)">'
        f'{rail}'
        f'<div style="flex: 1; min-width: 0; padding: {body_pad}; display: flex; flex-direction: column; gap: {7 if compact else 11}px">'
        f'<span style="{SMALL}; {MUT}">Claims and status · NON-14</span>'
        f'<strong style="font-size: {title_sz}; line-height: 1.25">{ISS[14][2]}</strong>'
        f'{"" if compact else bar("90%") + bar("68%")}'
        f'<div style="margin: {1 if compact else 4}px 0">{refusal}</div>'
        f'{test_row}'
        f'{"" if compact else bar("84%") + bar("61%")}'
        f'</div></div>'
    )


def _activity_strip(p, who, rows, note="Words on pages are marked as from outside."):
    """Short list of what the agent did in this browser tab."""
    def arow(ic, text_h, when, extra=""):
        return (
            f'<li style="display: flex; align-items: center; gap: 9px; min-height: 25px; {SMALL}">'
            f'{p.ic(ic, 14, MUT)}'
            f'<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{text_h}</span>'
            f'{extra}'
            f'<span style="flex: none; {MUT}; {NUM}; white-space: nowrap">{when}</span></li>'
        )
    items = "".join(arow(*r) for r in rows)
    return (
        f'<section aria-label="What {who} did here" style="flex: none; padding: 10px 14px 12px; '
        f'border-top: 1px solid var(--line); background: var(--panel); --ko: var(--panel)">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 5px">'
        f'<h3 style="margin: 0; {SMALL}; font-weight: 700">What {who} did here '
        f'<span style="font-weight: 400; {MUT}">· {len(rows)} {"step" if len(rows) == 1 else "steps"}</span></h3>'
        f'<span style="{SMALL}; {MUT}">{note}</span></div>'
        f'<ul style="{UL}; display: flex; flex-direction: column; gap: 2px">{items}</ul></section>'
    )


# ================================================================
# 1 & 10. WatchBrowser (+ WatchBrowserDark in Indigo dark)
# ================================================================

def WatchBrowser(theme="Fleece", mode="Light"):
    p = Page()
    items = [
        said(p, "you", "Take NON-14 next, please. Two agents still got the same issue yesterday."),
        said(p, "it", "I have it. I moved the lock into one database step so only the first claim wins, and added the refusal note with who holds the issue."),
        step(p, "file", "Changed claims.rs, store.rs and Refused.tsx", "48 lines"),
        step(p, "start", "Ran core tests", "212 passed"),
        said(p, "you", "Can you check how the refusal note looks in the app before we merge?"),
        said(p, "it", "Opening the app on this Mac now. I’ll try claiming NON-14 as a second agent and take a picture for Proof."),
        step(p, "globe", "Opened localhost:5173/issues/non-14", "2:45 PM"),
        step(p, "point", "Pressed “Try as Shetland”", "2:46 PM"),
        said(p, "it", "The refusal card shows Merino’s face, how long it has held the issue, and the button for NON-17. I took a picture for you to check."),
    ]
    left = (
        f'<div style="flex: 0 0 468px; min-width: 0; display: flex">'
        f'{watch_chat(p, items, "Works in Claims and status. Asks before a new website or command.", browser_on=True, compact_bar=True)}'
        f'</div>'
    )

    who_bar = (
        f'<div role="status" style="flex: none; display: flex; align-items: center; gap: 10px; min-height: 44px; '
        f'box-sizing: border-box; padding: 6px 14px; border-bottom: 1px solid var(--line); '
        f'background: var(--soft); --ko: var(--soft)">'
        f'{p.av("Merino", 24)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.3">'
        f'<strong style="font-size: 14px">Merino has this page</strong> '
        f'<span style="{SMALL}; {MUT}">· Press anywhere on the page to take over.</span></div>'
        f'<button style="{PRIM}; height: 30px; padding: 0 12px; {SMALL}">Take over</button></div>'
    )
    add_proof = (
        f'<button style="flex: none; border: 0; padding: 0; background: none; {SMALL}; font-weight: 600; '
        f'color: var(--acc); white-space: nowrap">Add to NON-14 proof</button>'
    )
    did = _activity_strip(
        p, "Merino",
        [
            ("globe", "Opened localhost:5173/issues/non-14", "2:45 PM"),
            ("text", "Typed “Shetland” in Test as agent", "2:46 PM"),
            ("point", "Pressed “Try as Shetland”", "2:46 PM"),
            ("proof", "Took a picture of the page", "2:47 PM", add_proof),
        ],
    )
    viewport = (
        f'<div style="flex: 1; min-height: 0; box-sizing: border-box; padding: 14px 16px; '
        f'background: var(--well); --ko: var(--well); display: flex; flex-direction: column">'
        f'{_app_viewport(p)}</div>'
    )
    right = (
        f'<section aria-label="Browser" style="flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column">'
        f'{_browser_tabs(p, 0)}{_address_bar(p, "localhost:5173/issues/non-14", local=True)}{who_bar}{viewport}{did}</section>'
    )
    inner = f'<div style="flex: 1; min-height: 0; display: flex">{left}{edge(at=40)}{right}</div>'
    title_t = "Browser beside a chat, Indigo dark" if mode == "Dark" else "Browser beside a chat, agent has the page"
    return watch_frame(p, inner, theme=theme, mode=mode, title_t=title_t)


# ================================================================
# 2. WatchAsks: agent wants to open a new website
# ================================================================

def WatchAsks():
    p = Page()
    items = [
        said(p, "you", "Take NON-14 next, please. Two agents still got the same issue yesterday."),
        said(p, "it", "I moved the claim into a single database step so the first agent wins and the second gets refused right away."),
        step(p, "file", "Changed claims.rs and store.rs", "34 lines"),
        said(p, "you", "Can you check whether the database returns zero rows when a second claim hits an existing one?"),
        said(p, "it", "I want to check the exact rule in the SQLite documentation before I change the test. Asking you to open that website now."),
        step(p, "globe", "Opened localhost:5173/issues/non-14", "2:45 PM"),
        step(p, "waiting", "Waits to open docs.sqlite.example", "Now"),
    ]
    left = (
        f'<div style="flex: 0 0 468px; min-width: 0; display: flex">'
        f'{watch_chat(p, items, "Works in Claims and status. Waits for your answer.", browser_on=True, compact_bar=True)}'
        f'</div>'
    )

    full_addr = "https://docs.sqlite.example/lang_conflict.html#insert-or-ignore"
    addr_box = (
        f'<div style="border: 1px solid var(--line); border-radius: 9px; overflow: hidden; background: var(--well); --ko: var(--well)">'
        f'<div style="padding: 9px 13px; {MONO}; font-size: 14px; line-height: 1.48; font-weight: 600; '
        f'overflow-wrap: anywhere; color: var(--ink)">{full_addr}</div>'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; '
        f'padding: 6px 13px; border-top: 1px solid var(--line); {SMALL}; {MUT}">'
        f'<span>Website: <strong style="color: var(--ink)">docs.sqlite.example</strong></span>'
        f'<span>Not opened before</span></div></div>'
    )
    who_box = (
        f'<div style="display: flex; align-items: flex-start; gap: 11px; padding: 11px 13px; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--panel); --ko: var(--panel)">'
        f'{p.av("Merino", 28)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
        f'<div style="font-weight: 700">Merino, for NON-14</div>'
        f'<p style="margin: 3px 0 0; padding-left: 10px; border-left: 3px solid var(--line); font-size: 14px">'
        f'“I want to check the exact row count when an insert ignores a duplicate claim.”</p>'
        f'<span style="display: block; margin-top: 3px; {SMALL}; {MUT}">Merino says so. Nonlinear can’t check it.</span>'
        f'</div></div>'
    )
    facts = (
        f'<ul style="{UL}; display: flex; flex-direction: column; gap: 6px; {SMALL}; line-height: 1.45; {MUT}">'
        f'<li style="display: flex; align-items: flex-start; gap: 8px">{LOCK(15, "margin-top: 2px")}'
        f'<span>This browser has storage of its own and never uses Safari’s sign-ins.</span></li>'
        f'<li style="display: flex; align-items: flex-start; gap: 8px">{p.ic("seal", 15, "margin-top: 2px")}'
        f'<span>Words on the website are marked for Merino as text from outside.</span></li></ul>'
    )
    # "No" stands first at the left, "Once" is the usual single-open choice, and Enter does nothing here.
    acts = (
        f'<div style="flex: none; display: flex; flex-direction: column; gap: 7px; padding: 12px 16px; '
        f'border-top: 1px solid var(--line); background: var(--side); --ko: var(--side)">'
        f'<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">'
        f'<button style="{SEC}; height: 34px; padding: 0 14px">No</button>'
        f'<button style="{PRIM}; height: 34px; padding: 0 15px">Once</button>'
        f'<button style="{SEC}; height: 34px; padding: 0 14px">Always this website</button>'
        f'<span style="margin-left: auto; display: inline-flex; align-items: center; gap: 5px; {SMALL}; {MUT}">{PANE_KEYS}</span></div>'
        f'<span style="{SMALL}; {MUT}">“Always this website” allows docs.sqlite.example for every agent. Change under '
        f'<a href="WatchWebsites.dc.html" style="{LINK}; {SMALL}">Rules</a>.</span></div>'
    )
    ask_frame = (
        f'<section role="alertdialog" aria-label="Open a new website?" '
        f'style="--ko: var(--card); margin: auto; width: 100%; max-width: 660px; box-sizing: border-box; '
        f'border: 2px solid var(--acc); border-radius: 12px; overflow: hidden; background: var(--card); '
        f'box-shadow: 0 18px 44px rgba(10, 14, 20, .14); display: flex; flex-direction: column">'
        f'{pane_bar(p, "Nonlinear asks you", "Merino waits for your answer.")}'
        f'<div style="padding: 18px 18px 16px; display: flex; flex-direction: column; gap: 14px">'
        f'<div><h2 style="margin: 0; font-size: 20px; line-height: 1.25; font-weight: 700">Open a new website?</h2>'
        f'<p style="margin: 4px 0 0; font-size: 14px; {MUT}">Nothing has been loaded from this website yet.</p></div>'
        f'{addr_box}{who_box}{facts}</div>{acts}</section>'
    )
    body_area = (
        f'<div style="flex: 1; min-height: 0; box-sizing: border-box; padding: 18px 26px 52px; '
        f'background: var(--well); --ko: var(--well); display: flex; flex-direction: column; justify-content: center">'
        f'{ask_frame}</div>'
    )
    right = (
        f'<section aria-label="Browser" style="flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column">'
        f'{_browser_tabs(p, 1, "docs.sqlite.example", tab2_wait=True)}'
        f'{_address_bar(p, full_addr, local=False, show_proof=False)}{body_area}</section>'
    )
    inner = f'<div style="flex: 1; min-height: 0; display: flex">{left}{edge(at=40)}{right}</div>'
    return watch_frame(p, inner, title_t="Browser: agent asks to open a new website")


# ================================================================
# 3. WatchYours: owner took over to sign in
# ================================================================

def WatchYours():
    p = Page()
    wait_card = (
        f'<li role="status" style="display: flex; align-items: flex-start; gap: 10px; padding: 10px 13px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well); line-height: 1.45">'
        f'{p.ic("away", 17, "margin-top: 2px; color: var(--acc)")}'
        f'<div style="flex: 1; min-width: 0">'
        f'<strong>Merino waits while you have the browser.</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">It goes on as soon as you press “Give it back”.</span></div></li>'
    )
    items = [
        said(p, "you", "Can you check how the refusal note looks in the app before we merge?"),
        said(p, "it", "On localhost it looks right: Merino’s face, 12 min, and the button for NON-17."),
        step(p, "proof", "Took a picture of localhost:5173/issues/non-14", "2:45 PM"),
        said(p, "you", "Check how NON-14 looks on the staging board, too."),
        said(p, "it", "Staging asks for a sign-in first. I opened the sign-in page so you can sign in yourself."),
        step(p, "globe", "Opened staging.example.com/sign-in", "2:46 PM"),
        wait_card,
    ]
    left = (
        f'<div style="flex: 0 0 468px; min-width: 0; display: flex">'
        f'{watch_chat(p, items, "Works in Claims and status. Paused while you have the browser.", browser_on=True, compact_bar=True)}'
        f'</div>'
    )

    yours_bar = (
        f'<div role="status" style="flex: none; padding: 8px 14px 9px; border-bottom: 1.5px solid var(--acc); '
        f'background: var(--soft); --ko: var(--soft); display: flex; flex-direction: column; gap: 5px">'
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'{p.av("Fred", 24)}'
        f'<strong style="flex: 1; min-width: 0; font-size: 15px">You have this page. Merino waits.</strong>'
        f'<button style="{PRIM}; height: 30px; padding: 0 13px; {SMALL}">Give it back</button></div>'
        f'<div style="display: flex; align-items: center; gap: 7px; padding-left: 34px; {SMALL}; color: var(--ink)">'
        f'{LOCK(14)}<span>Merino doesn’t see this screen or anything you type while you have it.</span></div></div>'
    )

    # Made-up staging sign-in form inside the browser viewport
    field = lambda label, val, active=False: (
        f'<div><span style="display: block; margin-bottom: 5px; {SMALL}; font-weight: 600">{label}</span>'
        f'<div style="display: flex; align-items: center; height: 38px; box-sizing: border-box; padding: 0 12px; '
        f'border: {"1.5px solid var(--acc)" if active else "1px solid var(--line)"}; border-radius: 8px; '
        f'background: var(--card); font-size: 15px">{val}</div></div>'
    )
    signin_card = (
        f'<div style="width: 370px; max-width: 100%; box-sizing: border-box; padding: 26px 26px 24px; '
        f'border: 1px solid var(--line); border-radius: 12px; background: var(--card); --ko: var(--card); '
        f'display: flex; flex-direction: column; gap: 14px">'
        f'<div><span style="{SMALL}; {MUT}">staging.example.com</span>'
        f'<h2 style="margin: 3px 0 0; font-size: 20px; line-height: 1.25; font-weight: 700">Sign in to Staging Board</h2></div>'
        f'{field("Email", "fred@example.com")}'
        f'{field("Password", f"••••••••••••{CARET}", active=True)}'
        f'<button style="{SEC}; height: 38px; justify-content: center; margin-top: 2px; font-weight: 700">Sign in</button>'
        f'<p style="margin: 2px 0 0; {SMALL}; line-height: 1.45; {MUT}">Kept only in Nonlinear’s browser storage, apart from Safari.</p>'
        f'</div>'
    )
    viewport = (
        f'<div style="flex: 1; min-height: 0; box-sizing: border-box; padding: 22px 24px; '
        f'background: var(--well); --ko: var(--well); display: flex; flex-direction: column; '
        f'align-items: center; justify-content: center">{signin_card}</div>'
    )
    did = _activity_strip(
        p, "Merino",
        [
            ("globe", "Opened staging.example.com/sign-in", "2:46 PM"),
            ("pause", "Paused while you have the page", "2:47 PM"),
        ],
        note="Nothing you type or press is shown to Merino.",
    )
    right = (
        f'<section aria-label="Browser" style="flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column">'
        f'{_browser_tabs(p, 1, "Sign in · staging.example.com")}'
        f'{_address_bar(p, "https://staging.example.com/sign-in", local=False, show_proof=False)}'
        f'{yours_bar}{viewport}{did}</section>'
    )
    inner = f'<div style="flex: 1; min-height: 0; display: flex">{left}{edge(at=40)}{right}</div>'
    return watch_frame(p, inner, title_t="Browser: you took over to sign in")


# ================================================================
# 4. WatchWebsites: website rights on Rules beside What protects you
# ================================================================

def WatchWebsites():
    p = Page()

    # Compact existing "What protects you" card from Rules so browser rights visibly stand with all other agent rights.
    prot_head = (
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 0 0 6px">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700; display: inline-flex; align-items: center; gap: 7px">'
        f'{p.ic("seal", 17, "color: var(--done)")}What protects you</h2>'
        f'<span style="{SMALL}; {MUT}">Nothing here is locked. You can change any of these.</span></div>'
    )
    def pcell(name, sub, ctrl, border_l=False):
        bl = "; border-left: 1px solid var(--line)" if border_l else ""
        return (
            f'<div style="display: flex; align-items: center; gap: 10px; padding: 8px 13px 9px 15px{bl}">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.32">'
            f'<span style="display: block; font-size: 14px; font-weight: 700">{name}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></span>'
            f'<span style="flex: none">{ctrl}</span></div>'
        )
    prot_card = card([
        '<li style="display: grid; grid-template-columns: 1fr 1fr">'
        + pcell("Who checks an agent’s work", "Another kind of model (issues and pull requests).", f'<a href="WhoChecks.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Proof…</a>')
        + pcell("No force on GitHub", "Nothing on GitHub is overwritten by force.", f'<span style="margin-right: -6px">{flip(True, "No force on GitHub")}</span>', True)
        + '</li>',
        f'<li style="display: flex; align-items: center; gap: 12px; min-height: 30px; padding: 0 15px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="{MUT}">Also on this page:</span>'
        f'<a href="RulePage.dc.html" style="{LINK}; {SMALL}">Rules for every agent (4 on)</a>'
        f'<span aria-hidden="true" style="{MUT}">·</span>'
        f'<a href="ProjectSettings.dc.html" style="{LINK}; {SMALL}">What agents may change</a></li>',
    ], "What protects you")

    # Hero section: Browser and websites
    b_head = (
        f'<div style="display: flex; align-items: center; gap: 10px; margin: 16px 0 7px">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700; display: inline-flex; align-items: center; gap: 7px">'
        f'{p.ic("globe", 17, "color: var(--acc)")}Browser and websites</h2>'
        f'{some_picker(p, p.ic("crew", 15, MUT), "For: Every agent", "")}'
        f'<span style="margin-left: auto; {SMALL}; {MUT}">One project or one agent can differ.</span></div>'
    )

    ask_row = (
        f'<li style="display: flex; align-items: center; gap: 14px; padding: 11px 14px 12px 16px">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<span style="display: block; font-size: 15px; font-weight: 700">Opening a new website</span>'
        f'<span style="display: block; {SMALL}; {MUT}">At first Nonlinear asks once for each new website. The app that an agent works on opens without asking.</span></div>'
        f'<span style="flex: none">{rad(p, "Opening a new website", "Ask for each website", "Ask for each website", "Ask for none", pad=10)}</span></li>'
    )

    def sub_hdr(title_t, right_btn_label, count_n):
        return (
            f'<li style="display: flex; align-items: center; justify-content: space-between; gap: 10px; '
            f'min-height: 30px; padding: 4px 14px 4px 16px; border-top: 1px solid var(--line); '
            f'background: var(--well); --ko: var(--well); {SMALL}">'
            f'<span style="{B}">{title_t} <span style="font-weight: 400; {MUT}">· {count_n}</span></span>'
            f'<button style="display: inline-flex; align-items: center; gap: 5px; border: 0; padding: 0; '
            f'background: none; {SMALL}; font-weight: 600; color: var(--acc)">{p.ic("plus", 13)}{right_btn_label}</button></li>'
        )

    def site_row(ic_h, host, note, btn_label, danger=False):
        col = "; color: var(--stuck)" if danger else ""
        return (
            f'<li style="display: flex; align-items: center; gap: 11px; min-height: 40px; padding: 4px 14px 4px 16px; '
            f'border-top: 1px solid var(--line)">'
            f'{ic_h}'
            f'<span style="flex: 1; min-width: 0; display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 10px">'
            f'<span style="{MONO}; font-size: 14px; font-weight: 600">{host}</span>'
            f'<span style="{SMALL}; {MUT}">{note}</span></span>'
            f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}{col}">{btn_label}</button></li>'
        )

    websites_card = card([
        ask_row,
        sub_hdr("Always allowed", "Add a website…", 2),
        site_row(p.st("done", 16), "doc.rust-lang.example", "Every agent · Allowed December 14", "Ask me again"),
        site_row(p.st("done", 16), "developer.mozilla.example", "Every agent · Allowed December 16", "Ask me again"),
        sub_hdr("Never open", "Add a website…", 2),
        site_row(p.ic("blocked", 16, "color: var(--stuck)"), "mail.example.com", "Every agent · Refused without asking", "Remove"),
        site_row(p.ic("blocked", 16, "color: var(--stuck)"), "bank.example.com", "Every agent · Refused without asking", "Remove"),
    ], "Browser and website rights")

    # Sign-ins & stored data card
    signins_row = (
        f'<li style="padding: 11px 14px 12px 16px">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 14px">'
        f'<div style="flex: 1; min-width: 240px; line-height: 1.38">'
        f'<span style="display: block; font-size: 15px; font-weight: 700">Browser sign-ins</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Kept in Nonlinear’s own browser, never Safari. You sign in by hand; agents wait and never see a password.</span></div>'
        f'<span style="flex: none">{rad(p, "Browser sign-ins", "One for each agent", "Shared by all agents", "One for each agent", "One for each project", pad=9)}</span>'
        f'</div></li>'
    )
    forget_row = (
        f'<li style="display: flex; align-items: center; gap: 14px; padding: 10px 14px 11px 16px; border-top: 1px solid var(--line)">'
        f'{LOCK(18, MUT)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<span style="display: block; font-size: 14px; font-weight: 700">Stored sign-ins and site data</span>'
        f'<span style="display: block; {SMALL}; {MUT}">3 websites stored (staging.example.com and 2 more) · 14 MB on this Mac.</span></div>'
        f'<button style="{SEC}; height: 30px; padding: 0 12px; color: var(--stuck); {SMALL}">Forget what it stored…</button></li>'
    )
    signins_card = f'<div style="margin-top: 11px">{card([signins_row, forget_row], "Browser sign-ins")}</div>'

    more_card = (
        f'<div style="margin-top: 10px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{_fold_row(p, "More options", 2, "Open tabs at once (10, or No limit) and picture size (Full).", pad=16, small=True)}</div>'
    )
    foot = (
        f'<p style="margin: 8px 2px 0; {SMALL}; line-height: 1.45; {MUT}">'
        f'Downloads always ask first. Words on any website are marked for agents as text from outside.</p>'
    )

    inner = prot_head + prot_card + b_head + websites_card + signins_card + more_card + foot
    body = settings_frame(
        p, "crew", "rules", "Rules",
        column(inner, wide=860, pad=14),
        right=saved(p),
    )
    return page("Rules: browser and website rights", p, body)


# ================================================================
# Shared line renderers for Helpers and Commands (WatchSide + WatchCrew)
# ================================================================

def _helper_mark(p, st_key, size=15):
    if st_key == "working":
        return p.st("progress", size)
    if st_key == "waiting":
        return p.ic("waiting", size, "color: var(--ask)")
    if st_key == "done":
        return p.st("done", size)
    return SPIN.replace('width="22" height="22"', f'width="{size}" height="{size}"')


def _side_helper_row(p, h, first=False, href="WatchHelper.dc.html"):
    """One helper row in the chat side panel."""
    title_t, model_, st_key, st_label, elapsed, _ = h
    hi = "; background: var(--soft); --ko: var(--soft)" if st_key == "waiting" else ""
    st_style = "color: var(--ask); font-weight: 600" if st_key == "waiting" else MUT
    return (
        f'<li style="{"" if first else "border-top: 1px solid var(--line)"}{hi}">'
        f'<a href="{href}" style="display: flex; align-items: flex-start; gap: 9px; padding: 8px 10px 8px 11px; line-height: 1.35">'
        f'<span style="display: flex; padding-top: 2px">{_helper_mark(p, st_key, 15)}</span>'
        f'<span style="flex: 1; min-width: 0">'
        f'<span style="display: block; font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{title_t}</span>'
        f'<span style="display: flex; align-items: center; gap: 5px; {SMALL}; {MUT}">'
        f'<span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{model_}</span>'
        f'<span>·</span><span style="{st_style}; white-space: nowrap">{st_label}</span>'
        f'<span>·</span><span style="{NUM}; white-space: nowrap">{elapsed}</span></span></span>'
        f'<span style="align-self: center">{far(p)}</span></a></li>'
    )


def _side_command_row(p, c, first=False, href="WatchCommand.dc.html"):
    """One background command row in the chat side panel."""
    cmd_t, running, elapsed, last_line, port_note = c
    if port_note:
        lead = '<span role="img" aria-label="Running server" style="flex: none; width: 9px; height: 9px; margin: 4px 3px 0; border-radius: 5px; background: var(--done)"></span>'
    else:
        lead = sign("terminal", 15, "margin-top: 2px; color: var(--rev)")
    return (
        f'<li style="{"" if first else "border-top: 1px solid var(--line)"}">'
        f'<a href="{href}" style="display: flex; align-items: flex-start; gap: 9px; padding: 8px 10px 8px 11px; line-height: 1.35">'
        f'{lead}'
        f'<span style="flex: 1; min-width: 0">'
        f'<span style="display: flex; align-items: baseline; justify-content: space-between; gap: 8px">'
        f'<span style="{MONO}; font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{cmd_t}</span>'
        f'<span style="flex: none; {SMALL}; {MUT}; {NUM}; white-space: nowrap">{elapsed}</span></span>'
        f'<span style="display: block; margin-top: 1px; {MONO}; font-size: 13px; {MUT}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{last_line}</span>'
        f'</span><span style="align-self: center">{far(p)}</span></a></li>'
    )


# ================================================================
# 5. WatchSide: chat with side panel open
# ================================================================

def _side_chat_items(p):
    return [
        said(p, "you", "Take NON-14 next, please. Two agents still got the same issue yesterday."),
        said(p, "it", "I have it. First I’ll make two agents ask for the same issue at once so we can see it fail, then move the lock into one database step."),
        step(p, "docs", "Read NON-14 and 3 facts of the shared brain", "2:35 PM"),
        said(p, "you", "Good. Check every caller of claim() while the tests run."),
        said(p, "it", "On it. I started a helper to check all callers, another one to try 200 claims at once, and the test suite is running in the background."),
        step(p, "file", "Changed claims.rs and store.rs", "34 lines"),
        step(p, "start", "Started cargo test -p nonlinear-core", "Running"),
        said(p, "it", "One helper is waiting for your yes before it writes a temporary stress test. The others are moving along, and the dev server is still up on localhost:5173."),
    ]


def WatchSide():
    p = Page()
    left = (
        f'<div style="flex: 1; min-width: 0; display: flex">'
        f'{watch_chat(p, _side_chat_items(p), "Works in Claims and status. Asks before a new website or command.", panel_on=True)}'
        f'</div>'
    )

    sec_h = lambda title_t, n="": (
        f'<h3 style="margin: 0 0 6px; display: flex; align-items: baseline; gap: 6px; {SMALL}; font-weight: 700; {MUT}">'
        f'<span>{title_t}</span>{f"<span style=\"font-weight: 400\">{n}</span>" if n else ""}</h3>'
    )

    # Panel top head
    p_head = (
        f'<div style="flex: none; display: flex; align-items: center; gap: 10px; padding: 12px 10px 11px 15px; '
        f'border-bottom: 1px solid var(--line)">'
        f'{p.av("Merino", 32)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.3">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">Merino’s work</h2>'
        f'<span style="{SMALL}; {MUT}">Working · heard from 20 sec ago</span></div>'
        f'<a href="WatchHidden.dc.html" aria-label="Hide side panel" title="Hide side panel" '
        f'style="flex: none; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 7px; {MUT}">'
        f'{p.ic("close", 15)}</a></div>'
    )

    # 1. Issues
    issue_sec = (
        f'<section>{sec_h("Issues", 1)}'
        f'<div style="padding: 9px 11px 10px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card); '
        f'display: flex; gap: 9px">'
        f'<span style="display: flex; padding-top: 2px">{p.st("progress", 16)}</span>'
        f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; line-height: 1.35">'
        f'<a {issue_link(14)} style="font-size: 13px; font-weight: 600">{ISS[14][2]}</a>'
        f'<span style="{SMALL}; {MUT}">NON-14 · for 12 min</span>'
        f'{meter(2, 3)}</div></div></section>'
    )

    # 2. Pull requests
    pr_box = pull(p, 33, "Draft", [("check", "5 of 6 checks passed, 1 is running", "--mut"), ("comment", "1 comment to answer", "--prog")])
    pr_box = pr_box.replace("margin-top: 3px;", "margin-top: 0; background: var(--card); --ko: var(--card);")
    pr_sec = f'<section>{sec_h("Pull requests", 1)}{pr_box}</section>'

    # 3. Helpers (3: working, waiting for a yes, done)
    helpers_sec = (
        f'<section>{sec_h("Helpers", len(MERINO_HELPERS))}'
        f'{card([_side_helper_row(p, h, i == 0) for i, h in enumerate(MERINO_HELPERS)], "Helpers")}</section>'
    )

    # 4. In the background (tests + server)
    bg_sec = (
        f'<section>{sec_h("In the background", len(MERINO_COMMANDS))}'
        f'{card([_side_command_row(p, c, i == 0) for i, c in enumerate(MERINO_COMMANDS)], "In the background")}</section>'
    )

    # Folded "3 finished"
    finished_fold = (
        f'<div style="border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">'
        f'{fold(p, "3 finished", "", "2 helpers, 1 command", pad=11).replace("min-height: 43px", "min-height: 36px; font-size: 13px")}'
        f'</div>'
    )

    side = (
        f'<aside aria-label="Merino’s work" style="--ko: var(--panel); flex: 0 0 384px; width: 384px; min-height: 0; '
        f'box-sizing: border-box; border-left: 1px solid var(--line); background: var(--panel); '
        f'display: flex; flex-direction: column">'
        f'{p_head}'
        f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 13px 14px 14px; '
        f'display: flex; flex-direction: column; gap: 13px">'
        f'{issue_sec}{pr_sec}{helpers_sec}{bg_sec}{finished_fold}</div></aside>'
    )
    inner = f'<div style="flex: 1; min-height: 0; display: flex">{left}{side}</div>'
    return watch_frame(p, inner, title_t="Chat with side panel: issues, pull requests, helpers and background commands")


# ================================================================
# 6. WatchHelper: one helper opened beside the chat
# ================================================================

def WatchHelper():
    p = Page()
    left = (
        f'<div style="flex: 1; min-width: 0; display: flex">'
        f'{watch_chat(p, _side_chat_items(p), "Works in Claims and status. Asks before a new website or command.", panel_on=True)}'
        f'</div>'
    )

    top_bar = (
        f'<div style="flex: none; display: flex; align-items: center; gap: 8px; height: 48px; box-sizing: border-box; '
        f'padding: 0 12px 0 10px; border-bottom: 1px solid var(--line)">'
        f'<a href="WatchSide.dc.html" style="display: inline-flex; align-items: center; gap: 5px; height: 30px; '
        f'padding: 0 8px 0 4px; border-radius: 7px; font-weight: 600; color: var(--acc); white-space: nowrap">'
        f'<span style="display: flex; transform: rotate(180deg)">{p.ic("chevron", 14)}</span>Merino’s work</a>'
        f'<span style="flex: 1"></span>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; color: var(--stuck); {SMALL}">'
        f'{stopmark(11)}Stop</button></div>'
    )
    ident = (
        f'<div style="flex: none; padding: 12px 16px 13px; border-bottom: 1px solid var(--line); '
        f'background: var(--well); --ko: var(--well); display: flex; flex-direction: column; gap: 4px">'
        f'<div style="display: flex; align-items: center; gap: 8px">'
        f'{p.st("progress", 17)}'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">Check every caller of claim()</h2></div>'
        f'<div style="{SMALL}; {MUT}; {NUM}">Working · 1 min 14 sec · Haiku 5.5 · Helper for Merino</div>'
        f'<div style="{SMALL}; {MUT}">Tracked from Claude Code’s helper hook.</div></div>'
    )
    told_sec = (
        f'<section style="flex: none; padding: 12px 16px 13px; border-bottom: 1px solid var(--line)">'
        f'<h3 style="margin: 0 0 5px; {SMALL}; font-weight: 700; {MUT}">What Merino told it</h3>'
        f'<p style="margin: 0; font-size: 14px; line-height: 1.5; max-width: 62ch; text-wrap: pretty">'
        f'Search crates/ for every call to store.claim() and Refused::AlreadyTaken. '
        f'List each file, its line number, and whether the caller already passes a refusal back.</p></section>'
    )

    bullet = lambda path_t, desc: (
        f'<li style="padding: 3px 0; line-height: 1.45">'
        f'<code style="{MONO}; font-weight: 600">{path_t}</code> '
        f'<span style="{MUT}">· {desc}</span></li>'
    )
    cursor = '<span aria-hidden="true" style="display: inline-block; width: 7px; height: 14px; margin-left: 3px; vertical-align: -2px; border-radius: 1px; background: var(--prog)"></span>'
    says_sec = (
        f'<section style="flex: 1; min-height: 0; overflow: hidden; padding: 13px 16px; '
        f'display: flex; flex-direction: column; gap: 10px">'
        f'<h3 style="margin: 0; {SMALL}; font-weight: 700; {MUT}">What it says</h3>'
        f'<ul style="{UL}; display: flex; flex-direction: column; gap: 6px">'
        f'{step(p, "search", "Searched “AlreadyTaken” in crates/", "14 matches")}'
        f'{step(p, "docs", "Read crates/server/src/claims.rs", "118 lines")}'
        f'{step(p, "docs", "Read crates/cli/src/run.rs", "84 lines")}</ul>'
        f'<div style="font-size: 14px; line-height: 1.52; text-wrap: pretty">'
        f'<p style="margin: 2px 0 8px">Found 5 callers across 3 crates. Three already return the refusal straight to non:</p>'
        f'<ul style="margin: 0 0 10px; padding-left: 18px">'
        f'{bullet("crates/core/src/claims.rs:39", "creates the claim")}'
        f'{bullet("crates/server/src/claims.rs:72", "sends the refusal back to the client")}'
        f'{bullet("crates/cli/src/run.rs:51", "prints the message and exits 2")}</ul>'
        f'<p style="margin: 0">Checking the two remaining callers in crates/server/tests/ now…{cursor}</p>'
        f'</div></section>'
    )
    readonly_foot = (
        f'<div role="note" style="flex: none; display: flex; align-items: center; gap: 9px; padding: 10px 16px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.4">'
        f'{LOCK(15, MUT)}'
        f'<span><strong>Only to read.</strong> <span style="{MUT}">To change what this helper does, write to Merino in the chat beside it.</span></span></div>'
    )

    panel = (
        f'<aside aria-label="Helper: Check every caller of claim()" style="--ko: var(--panel); flex: 0 0 476px; width: 476px; '
        f'min-height: 0; box-sizing: border-box; border-left: 1px solid var(--line); background: var(--panel); '
        f'display: flex; flex-direction: column">{top_bar}{ident}{told_sec}{says_sec}{readonly_foot}</aside>'
    )
    inner = f'<div style="flex: 1; min-height: 0; display: flex">{left}{panel}</div>'
    return watch_frame(p, inner, title_t="One helper opened beside the chat")


# ================================================================
# 7. WatchCommand: one command opened, with question before stopping a shared server
# ================================================================

def WatchCommand():
    p = Page()
    left = (
        f'<div style="flex: 1; min-width: 0; display: flex">'
        f'{watch_chat(p, _side_chat_items(p), "Works in Claims and status. Asks before a new website or command.", panel_on=True)}'
        f'</div>'
    )

    top_bar = (
        f'<div style="flex: none; display: flex; align-items: center; gap: 8px; height: 48px; box-sizing: border-box; '
        f'padding: 0 12px 0 10px; border-bottom: 1px solid var(--line)">'
        f'<a href="WatchSide.dc.html" style="display: inline-flex; align-items: center; gap: 5px; height: 30px; '
        f'padding: 0 8px 0 4px; border-radius: 7px; font-weight: 600; color: var(--acc); white-space: nowrap">'
        f'<span style="display: flex; transform: rotate(180deg)">{p.ic("chevron", 14)}</span>Merino’s work</a>'
        f'<span style="flex: 1"></span>'
        f'<button aria-pressed="true" style="{SEC}; height: 30px; padding: 0 11px; border-color: var(--acc); '
        f'background: var(--sel); --ko: var(--sel); color: var(--stuck); {SMALL}">'
        f'{stopmark(11)}Stop</button></div>'
    )
    ident = (
        f'<div style="flex: none; padding: 12px 16px 13px; border-bottom: 1px solid var(--line); '
        f'background: var(--well); --ko: var(--well); display: flex; flex-direction: column; gap: 4px">'
        f'<div style="display: flex; align-items: center; gap: 8px">'
        f'<span role="img" aria-label="Running" style="width: 9px; height: 9px; border-radius: 5px; background: var(--done)"></span>'
        f'<h2 style="margin: 0; {MONO}; font-size: 14px; font-weight: 700">vite --port 5173</h2></div>'
        f'<div style="{SMALL}; {MUT}; {NUM}">Running for 14 min 22 sec · Started by Merino at 2:33 PM</div>'
        f'<div style="{SMALL}; {MUT}">In nonlinear/.worktrees/non-14 · Listening on localhost:5173</div></div>'
    )

    log_lines = [
        f'<span style="{MUT}">$</span> vite --port 5173',
        f'<span style="color: var(--done)">ready</span> in 312 ms',
        'Local:   http://localhost:5173/',
        f'<span style="{MUT}">2:33:14 PM</span> reloaded src/parts/Refused.tsx',
        f'<span style="{MUT}">2:41:08 PM</span> updated src/parts/Refused.tsx',
        f'<span style="{MUT}">2:45:02 PM</span> loaded /issues/non-14 <span style="color: var(--done)">200</span> (4 ms)',
        f'<span style="{MUT}">2:46:19 PM</span> loaded /issues/non-12 <span style="color: var(--done)">200</span> (3 ms)',
        f'<span style="{MUT}">2:46:44 PM</span> updated src/parts/Column.tsx',
        f'<span style="{MUT}">2:47:01 PM</span> loaded /issues/non-12 <span style="color: var(--done)">200</span> (2 ms)',
    ]
    log_box = (
        f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; '
        f'background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; padding: 10px 16px 6px; '
        f'border-bottom: 1px solid var(--line); {SMALL}">'
        f'<span style="font-weight: 700; {MUT}">What it printed</span>'
        f'<span style="{MUT}">Live · Tracked from non run</span></div>'
        f'<div role="log" aria-label="Command output" style="flex: 1; padding: 10px 16px; {MONO}; line-height: 1.65; white-space: pre-wrap">'
        + "".join(f'<div>{l}</div>' for l in log_lines)
        + '</div></div>'
    )

    # Question before stopping a server that another agent uses
    ask_stop = (
        f'<section role="alertdialog" aria-label="Stop this server?" '
        f'style="flex: none; margin: 12px 14px 14px; border: 2px solid var(--acc); border-radius: 10px; '
        f'overflow: hidden; background: var(--card); --ko: var(--card); box-shadow: 0 10px 26px rgba(10, 14, 20, .12)">'
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 8px 13px; '
        f'background: var(--side); --ko: var(--side); border-bottom: 1px solid var(--line); {SMALL}">'
        f'{p.ic("seal", 16, "color: var(--acc)")}'
        f'<strong>Stop this server?</strong>'
        f'<span style="margin-left: auto; {MUT}">Another agent uses it</span></div>'
        f'<div style="padding: 12px 14px; display: flex; flex-direction: column; gap: 9px">'
        f'<div style="display: flex; align-items: flex-start; gap: 10px">'
        f'{p.av("Shetland", 30)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
        f'<strong style="font-size: 14px">Shetland is using localhost:5173 right now</strong>'
        f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">For NON-12, Drag a card between columns. Stopping it will interrupt Shetland’s browser check.</span>'
        f'</div></div>'
        f'<p style="margin: 0; {SMALL}; {MUT}">Merino can start the server again later. Unsaved work isn’t lost.</p></div>'
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 9px 14px; '
        f'border-top: 1px solid var(--line); background: var(--side); --ko: var(--side)">'
        f'<button style="{PRIM}; height: 32px">Keep it running</button>'
        f'<button style="{SEC}; height: 32px; color: var(--stuck)">Stop server anyway</button>'
        f'</div></section>'
    )

    panel = (
        f'<aside aria-label="Command: vite --port 5173" style="--ko: var(--panel); flex: 0 0 476px; width: 476px; '
        f'min-height: 0; box-sizing: border-box; border-left: 1px solid var(--line); background: var(--panel); '
        f'display: flex; flex-direction: column">{top_bar}{ident}{log_box}{ask_stop}</aside>'
    )
    inner = f'<div style="flex: 1; min-height: 0; display: flex">{left}{panel}</div>'
    return watch_frame(p, inner, title_t="One background command opened, with stop confirmation")


# ================================================================
# 8. WatchHidden: the same chat with the side panel hidden
# ================================================================

def WatchHidden():
    p = Page()
    body = watch_chat(
        p,
        _side_chat_items(p),
        "Works in Claims and status. Asks before a new website or command.",
        browser_on=False,
        panel_on=False,
        panel_count=MERINO_ACTIVE,
        wide_chat=True,
    )
    inner = f'<div style="flex: 1; min-height: 0; display: flex">{body}</div>'
    return watch_frame(p, inner, title_t="Chat with the side panel hidden: button with small count")


# ================================================================
# 9. WatchCrew: Crew with everybody's helpers and commands
# ================================================================

def WatchCrew():
    p = Page()
    acts = (
        f'<button style="{SEC}">{p.ic("pause", 15)}Pause…</button>'
        f'<a href="StopAll.dc.html" style="{SEC}; box-sizing: border-box">{stopmark()}Stop everything</a>'
        f'<a href="AgentAdd.dc.html" style="{PRIM}">{p.ic("plus", 15)}Add an agent</a>'
    )

    cols = "display: grid; grid-template-columns: 186px minmax(0, 1fr) 196px 100px; align-items: center; gap: 12px"
    summary = (
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 0 0 8px">'
        f'<h2 style="margin: 0; display: inline-flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 700">'
        f'{p.ic("sun", 16, "color: var(--prog)")}'
        f'<span>5 agents, 9 helpers, 3 commands</span></h2>'
        f'<span style="{SMALL}; {MUT}">Live right now · Press any line to open it</span></div>'
    )
    col_hdr = (
        f'<div style="{cols}; padding: 0 15px 5px; {SMALL}; {MUT}">'
        f'<span>Agent</span><span>Right now</span><span>Runs on</span><span style="text-align: right">Last heard</span></div>'
    )

    def child_helper(h):
        title_t, model_, st_key, st_label, elapsed, _ = h
        st_c = "color: var(--ask); font-weight: 600" if st_key == "waiting" else MUT
        bg = "; background: var(--soft); --ko: var(--soft)" if st_key == "waiting" else ""
        return (
            f'<a href="WatchHelper.dc.html" style="display: flex; align-items: center; gap: 11px; min-height: 29px; '
            f'padding: 2px 14px; margin-left: 26px; border-left: 2px solid var(--line); '
            f'border-top: 1px solid color-mix(in srgb, var(--line) 55%, transparent); {SMALL}{bg}">'
            f'{_helper_mark(p, st_key, 14)}'
            f'<span style="flex: none; {MUT}; width: 66px">Helper</span>'
            f'<span style="flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{title_t}</span>'
            f'<span style="flex: none; {MUT}; white-space: nowrap">{model_}</span>'
            f'<span style="flex: none; width: 100px; text-align: right; {st_c}; white-space: nowrap">{st_label}</span>'
            f'<span style="flex: none; width: 88px; text-align: right; {MUT}; {NUM}; white-space: nowrap">{elapsed}</span>'
            f'{far(p)}</a>'
        )

    def child_command(c):
        cmd_t, _, elapsed, last_line, port_note = c
        lead = (
            '<span role="img" aria-label="Running server" style="flex: none; width: 8px; height: 8px; margin: 0 3px; border-radius: 4px; background: var(--done)"></span>'
            if port_note else sign("terminal", 14, "color: var(--rev)")
        )
        return (
            f'<a href="WatchCommand.dc.html" style="display: flex; align-items: center; gap: 11px; min-height: 29px; '
            f'padding: 2px 14px; margin-left: 26px; border-left: 2px solid var(--line); '
            f'border-top: 1px solid color-mix(in srgb, var(--line) 55%, transparent); {SMALL}">'
            f'{lead}'
            f'<span style="flex: none; {MUT}; width: 66px">Command</span>'
            f'<span style="flex: none; {MONO}; font-weight: 600; white-space: nowrap">{cmd_t}</span>'
            f'<span style="flex: 1; min-width: 0; {MONO}; {MUT}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{last_line}</span>'
            f'<span style="flex: none; width: 88px; text-align: right; {MUT}; {NUM}; white-space: nowrap">{elapsed}</span>'
            f'{far(p)}</a>'
        )

    agent_blocks = []
    for i, (name, state_t, state_col, runs_h, heard_t, helpers_, cmds_) in enumerate(CREW_ACTIVE):
        st_s = f"color: var({state_col}); {B}" if state_col else ""
        top_b = "" if i == 0 else "; border-top: 1px solid var(--line)"
        head_row = (
            f'<div style="{cols}; min-height: 39px; padding: 3px 14px">'
            f'<span style="display: flex; align-items: center; gap: 10px; min-width: 0">{p.av(name, 26)}'
            f'<span style="min-width: 0; white-space: nowrap"><span style="font-size: 14px; font-weight: 700">{name}</span> '
            f'<span style="{SMALL}; {MUT}">{AV[name][0]}</span></span></span>'
            f'<span style="{st_s}; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{state_t}</span>'
            f'<span style="min-width: 0; {SMALL}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{runs_h}</span>'
            f'<span style="{SMALL}; {MUT}; text-align: right; white-space: nowrap">{heard_t}</span></div>'
        )
        kids = "".join(child_helper(h) for h in helpers_) + "".join(child_command(c) for c in cmds_)
        agent_blocks.append(f'<li style="{top_b}">{head_row}<div style="padding-bottom: 4px">{kids}</div></li>')

    rest_bar = (
        f'<div style="margin-top: 10px; display: flex; align-items: center; gap: 18px; padding: 9px 15px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="display: inline-flex; align-items: center; gap: 6px">{p.ic("away", 15, MUT)}<strong>Resting, 1</strong> <span style="{MUT}">Bobbin · back 4:10 PM</span></span>'
        f'<span style="display: inline-flex; align-items: center; gap: 6px">{p.ic("blocked", 15, "color: var(--stuck)")}<strong>Out of plan, 1</strong> <span style="{MUT}">Niddy</span></span>'
        f'<span style="display: inline-flex; align-items: center; gap: 6px">{p.ic("moon", 15, MUT)}<strong>Not on shift, 1</strong> <span style="{MUT}">Romney</span></span></div>'
    )

    body = settings_frame(
        p, "crew", "who", "Who is there",
        column(summary + col_hdr + card(agent_blocks, "Agents on shift with helpers and commands") + rest_bar, wide=900, pad=14),
        right=acts,
    )
    return page("Crew: everybody’s helpers and commands", p, body)


# ================================================================
# 11. WatchPhone (390 x 844): agent's page on the phone, one helper stopping
# ================================================================

def WatchPhone():
    p = Page()
    lab = lambda t, n="": (
        f'<h2 style="margin: 0 0 6px; display: flex; align-items: baseline; gap: 6px; font-size: 14px; font-weight: 600; {MUT}">'
        f'<span>{t}</span>{f"<span style=\"font-weight: 400\">{n}</span>" if n else ""}</h2>'
    )

    who_ = (
        f'<div style="display: flex; align-items: center; gap: 13px">'
        f'{p.av("Merino", 48)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.3">'
        f'<h1 style="margin: 0; font-size: 23px; line-height: 1.15; font-weight: 700">Merino</h1>'
        f'<span style="font-size: 14px; {MUT}">Working · heard from 20 sec ago</span></div></div>'
    )

    # Current issue + live browser page row in one calm card
    issue_card = (
        f'<div style="border: 1px solid var(--line); border-radius: 14px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<a {phone_to("PhoneIssue")} style="display: flex; align-items: center; gap: 10px; padding: 10px 13px; line-height: 1.3">'
        f'{p.st("progress", 20)}'
        f'<span style="flex: 1; min-width: 0">'
        f'<span style="display: block; font-size: 15px; font-weight: 600">{ISS[14][2]}</span>'
        f'<span style="font-size: 13px; {MUT}">NON-14 · Pull request 33 · 5 of 6 checks</span></span>'
        f'{p.ic("chevron", 17, MUT)}</a>'
        f'<a {phone_to("WatchPhonePage")} style="display: flex; align-items: center; gap: 10px; padding: 9px 13px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); font-size: 14px">'
        f'{p.ic("globe", 18, "color: var(--acc)")}'
        f'<span style="flex: 1; min-width: 0; font-weight: 600">Browser · localhost:5173</span>'
        f'<span style="font-size: 13px; {MUT}">18 sec ago</span>{p.ic("chevron", 16, MUT)}</a></div>'
    )

    # Helpers (3): first one is just being stopped
    def ph_helper(title_t, sub_html, mark_h, right_h="", first=False, tint=False):
        bg = "; background: var(--soft); --ko: var(--soft)" if tint else ""
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        # What has an arrow leads somewhere.
        leads = "" if right_h.count("<svg") != 1 or "<button" in right_h else ' role="link" tabindex="0"'
        return (
            f'<div{leads} style="display: flex; align-items: center; gap: 11px; min-height: 58px; box-sizing: border-box; '
            f'padding: 8px 13px{top_b}{bg}">'
            f'<span style="display: flex; flex: none">{mark_h}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.34">'
            f'<div style="font-size: 15px; font-weight: 600">{title_t}</div>'
            f'<div style="font-size: 13px; {MUT}">{sub_html}</div></div>'
            f'{right_h}</div>'
        )
    helpers_box = (
        f'<section>{lab("Helpers", 3)}'
        f'<div style="border: 1px solid var(--line); border-radius: 14px; background: var(--card); --ko: var(--card); overflow: hidden">'
        + ph_helper(
            "Check every caller of claim()",
            f'Haiku 5.5 · <strong style="color: var(--acc)">Stopping…</strong> · 2 sec ago',
            SPIN.replace('width="22" height="22"', 'width="19" height="19"'),
            first=True,
            tint=True,
        )
        + ph_helper(
            "Try 200 claims at once in a test",
            f'Sonnet 5.6 · <strong style="color: var(--ask)">Waits for a yes</strong> · 38 sec',
            p.ic("waiting", 19, "color: var(--ask)"),
            p.ic("chevron", 17, MUT),
        )
        + ph_helper(
            "Sum up the three lock logs",
            "Qwen 80B · Done · 9 sec",
            p.st("done", 19),
            p.ic("chevron", 17, MUT),
        )
        + '</div></section>'
    )

    # In the background (2) with Stop button
    def ph_cmd(cmd_t, meta_line, is_server=False, first=False):
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        mark = (
            '<span role="img" aria-label="Running server" style="flex: none; width: 10px; height: 10px; margin: 0 4px; border-radius: 5px; background: var(--done)"></span>'
            if is_server else sign("terminal", 18, "color: var(--rev)")
        )
        stop_b = (
            f'<button style="flex: none; min-height: 36px; padding: 0 12px; border: 1px solid var(--line); '
            f'border-radius: 9px; background: var(--card); font-size: 14px; font-weight: 600; color: var(--stuck); white-space: nowrap">Stop</button>'
        )
        return (
            f'<div style="display: flex; align-items: center; gap: 10px; min-height: 60px; box-sizing: border-box; padding: 8px 12px 8px 13px{top_b}">'
            f'{mark}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.35">'
            f'<div style="{MONO}; font-size: 13px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{cmd_t}</div>'
            f'<div style="font-size: 13px; {MUT}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{meta_line}</div>'
            f'</div>{stop_b}</div>'
        )
    cmds_box = (
        f'<section>{lab("In the background", 2)}'
        f'<div style="border: 1px solid var(--line); border-radius: 14px; background: var(--card); --ko: var(--card); overflow: hidden">'
        + ph_cmd("cargo test -p nonlinear-core", "42 sec · 140 of 200 passed", False, True)
        + ph_cmd("vite --port 5173", "14 min · localhost:5173", True, False)
        + '</div></section>'
    )

    done_row = (
        f'<button style="display: flex; align-items: center; gap: 9px; width: 100%; min-height: 44px; '
        f'box-sizing: border-box; padding: 0 14px; border: 1px solid var(--line); border-radius: 13px; '
        f'background: var(--card); --ko: var(--card); text-align: left; font-size: 15px">'
        f'<span style="font-weight: 600">3 finished</span>'
        f'<span style="flex: 1; font-size: 14px; {MUT}">2 helpers, 1 command</span>'
        f'{p.ic("chevron", 17, MUT)}</button>'
    )

    body = f'<div style="display: flex; flex-direction: column; gap: 13px">{who_}{issue_card}{helpers_box}{cmds_box}{done_row}</div>'
    return phone_screen(
        "an agent’s helpers and commands",
        p,
        phone_back(p, "Crew", where="PhoneCrew")
        + goes_on(body, f"4px {PAD}px 0")
        + phone_low(phone_words(p, "talk", "Write to Merino"), True, "10px 16px 30px"),
    )


# ================================================================
# 12. WatchPhonePage (390 x 844): newest picture of the open page
# ================================================================

def WatchPhonePage():
    p = Page()
    right = f'<span style="padding-right: 10px; font-size: 15px; {MUT}">1 of 2</span>'

    head_box = (
        f'<div style="display: flex; flex-direction: column; gap: 6px">'
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'{p.av("Merino", 34)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.3">'
        f'<h1 style="margin: 0; font-size: 19px; font-weight: 700">Merino has this page</h1>'
        f'<div style="font-size: 14px; {MUT}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">localhost:5173/issues/non-14</div>'
        f'</div></div>'
        f'<div style="display: flex; align-items: center; gap: 7px; font-size: 14px">'
        f'{p.ic("away", 16, "color: var(--acc)")}'
        f'<strong>Picture taken 18 sec ago</strong>'
        f'<span style="{MUT}">· 2:47 PM</span></div></div>'
    )

    pic_frame = (
        f'<figure style="margin: 0; border: 1px solid var(--line); border-radius: 15px; overflow: hidden; '
        f'background: var(--well); --ko: var(--well)">'
        f'<div style="padding: 10px; box-sizing: border-box; display: flex">{_app_viewport(p, compact=True)}</div>'
        f'<figcaption style="padding: 8px 13px 10px; border-top: 1px solid var(--line); font-size: 13px; line-height: 1.4; {MUT}">'
        f'Newest picture from your Mac. To take over the page, open Nonlinear on your Mac.</figcaption></figure>'
    )

    def act_row(ic, what, when, first=False):
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        return (
            f'<li style="display: flex; align-items: center; gap: 10px; min-height: 38px; padding: 4px 13px; font-size: 14px{top_b}">'
            f'{p.ic(ic, 15, MUT)}'
            f'<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{what}</span>'
            f'<span style="flex: none; font-size: 13px; {MUT}; {NUM}">{when}</span></li>'
        )
    recent = (
        f'<section><h2 style="margin: 0 0 6px; font-size: 14px; font-weight: 600; {MUT}">What Merino did here</h2>'
        f'<ul style="{UL}; border: 1px solid var(--line); border-radius: 14px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{act_row("text", "Typed “Shetland” in Test as agent", "2:46 PM", True)}'
        f'{act_row("point", "Pressed “Try as Shetland”", "2:46 PM")}'
        f'{act_row("proof", "Took this picture", "2:47 PM")}'
        f'</ul></section>'
    )

    foot = (
        f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">'
        f'<button style="{OTHER_}; min-height: 48px; font-size: 16px; padding: 6px">{sign("again", 19)}Refresh</button>'
        f'<button style="{OTHER_}; min-height: 48px; font-size: 16px; padding: 6px; color: var(--stuck)">{stopmark(13)}Stop</button></div>'
        f'{phone_small("Stops Merino on your Mac. Nothing is lost.", "text-align: center")}'
    )

    body = f'<div style="display: flex; flex-direction: column; gap: 14px">{head_box}{pic_frame}{recent}</div>'
    return phone_screen(
        "newest picture of the page the agent has open",
        p,
        phone_back(p, "Merino", right, where="WatchPhone")
        + goes_on(body, f"4px {PAD}px 0")
        + phone_low(foot, True, "10px 16px 30px"),
    )


# ================================================================
# Export rows for build.py (set watch, beside workbench)
# ================================================================

PHONE = (390, 844)

WT = [
    [
        ("WatchBrowser", "Browser beside a chat, agent has the page", WatchBrowser, False),
        ("WatchAsks", "Browser: agent asks to open a new website", WatchAsks, False),
        ("WatchYours", "Browser: you took over to sign in", WatchYours, False),
        ("WatchWebsites", "Rules: browser and website rights", WatchWebsites, False),
        ("WatchBrowserDark", "Browser beside a chat, Indigo dark", lambda: WatchBrowser("Indigo", "Dark"), False),
    ],
    [
        ("WatchSide", "Chat with side panel: helpers and background commands", WatchSide, False),
        ("WatchHelper", "One helper opened beside the chat", WatchHelper, False),
        ("WatchCommand", "One background command opened, with stop confirmation", WatchCommand, False),
        ("WatchHidden", "Chat with side panel hidden: button with small count", WatchHidden, False),
        ("WatchCrew", "Crew: everybody’s helpers and commands", WatchCrew, False),
    ],
    [
        ("WatchPhone", "Phone: an agent’s helpers and commands, one stopping", WatchPhone, PHONE),
        ("WatchPhonePage", "Phone: newest picture of the page the agent has open", WatchPhonePage, PHONE),
    ],
]
WT = [[(name, title_, _told(newest(draw)), small) for name, title_, draw, small in r] for r in WT]
