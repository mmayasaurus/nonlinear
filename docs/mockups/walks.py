"""The shared screens for every guided way (set walks, Task 1 Step 2 and Task 10b of Stage 2),
using Cloudflare as the example across the set, in the same hand as HowItGetsWalk in gets_there.py:
before the walk begins, one step on its own page, a failed step with the company's own answer,
the end with Delete the key now, all fields on one sheet, Ask an agent beside a failed step,
returning to a half-done walk after a restart, and ConnectHere where something is missing."""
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
from accounts import MONO, QUIET
from accounts_more import AWAY, LINK
from chats import SMALL, UL, said, tool
from daily import DOWN, page
from gets_there import CF_ADDR, WALK_STEPS, extlink, gray_tick, pill, rad
from needs_you import TICKS, realtick
from phone import phonepic
from routing import B, INFO, card, column, fold, info, intro, modelbutton, named, told
from screens import MUT
from tools import steps

# Today is in the middle of December (December 18, 2026). All dates match that calendar.
WALK_INFO = {
 "Workers Scripts": "Cloudflare’s name for small programs that run in your account. Nonlinear asks only for this permission, never for billing or other settings.",
}
assert all(len(t) <= 240 for t in WALK_INFO.values()), [k for k, t in WALK_INFO.items() if len(t) > 240]

def _walk_told(draw):
    def run():
        INFO.update(WALK_INFO)
        return draw()
    return told(run)

# ------------------------------------------------ Shared walk frame and pieces
# Statuses for each step in the left rail:
#   "said"    -> gray tick, "You said so" (only the person can know)
#   "checked" -> green tick, "Checked" (Nonlinear really checked it)
#   "current" -> active step number circle
#   "failed"  -> stuck mark, "Didn't pass"
#   "stopped" -> amber clock, "Stopped here"
#   "todo"    -> empty ring
def walk_rail(p, states, current_idx=None, foot_note="", small=False, narrow=False):
    def rail_step(i, label, kind):
        cur = i == current_idx
        if kind == "said":
            mark = gray_tick(p, 17)
            sub = f'<span style="display: block; {SMALL}; {MUT}">You said so</span>'
        elif kind == "checked":
            mark = p.st("done", 18)
            sub = f'<span style="display: block; {SMALL}; color: var(--ink); font-weight: 500">Checked</span>'
        elif kind == "failed":
            mark = p.st("stuck", 18)
            sub = f'<span style="display: block; {SMALL}; color: var(--ink); font-weight: 600">Didn’t pass</span>'
        elif kind == "stopped":
            mark = p.ic("away", 17, "color: var(--prog)")
            sub = f'<span style="display: block; {SMALL}; color: var(--ink); font-weight: 600">Stopped here</span>'
        elif kind == "current":
            mark = p.st("progress", 18)
            sub = ""
        elif kind == "last":
            mark = p.st("todo", 18)
            sub = f'<span style="display: block; {SMALL}; {MUT}">Last step</span>'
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

    nav_w = 192 if small else 214 if narrow else 244
    note = foot_note or "Free plan. Stop anywhere and come back later. Nothing is used until step 5 finishes."
    return (
        f'<nav aria-label="Set up Cloudflare" style="--ko: var(--side); flex: 0 0 {nav_w}px; box-sizing: border-box; '
        f'padding: {"12px 9px" if small else "16px 11px"}; display: flex; flex-direction: column; gap: {12 if small else 20}px">'
        f'<div style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 8px">{MARK}'
        f'<span style="font-size: {15 if small else 16}px; font-weight: 700; white-space: nowrap">Set up Cloudflare</span></div>'
        f'<ol style="{UL}; display: flex; flex-direction: column; gap: {2 if small else 4}px">'
        f'{"".join(rail_step(i, label, states[i]) for i, (label, _) in enumerate(WALK_STEPS))}</ol>'
        f'<p style="margin: auto 8px 4px; {SMALL}; line-height: 1.45; {MUT}; text-wrap: pretty">{note}</p></nav>'
    )

def walk_footer(left_html, note_html, right_html, wide=820, small=False):
    pad = "9px 18px" if small else "13px 36px"
    return (
        f'<div style="flex: none; border-top: 1px solid var(--line); padding: {pad}; '
        f'display: flex; justify-content: center"><div style="width: {wide}px; max-width: 100%; '
        f'display: flex; align-items: center; gap: 10px">'
        f'{left_html}<span style="flex: 1; min-width: 0; {SMALL}; {MUT}">{note_html}</span>{right_html}</div></div>'
    )

def walk_shell(rail_html, mid_html, foot_html, wide=820, pad="30px 36px 0", small=False):
    mid = (
        f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: {pad}">'
        f'<div style="width: {wide}px; max-width: 100%">{mid_html}</div></div>'
    )
    return rail_html + main(mid + foot_html).replace("flex: 999 1 560px", "flex: 1")

def badge_num(n):
    return (
        f'<span aria-hidden="true" style="flex: none; width: 22px; height: 22px; border-radius: 11px; '
        f'background: var(--acc); color: var(--onacc); display: grid; place-items: center; {SMALL}; font-weight: 700">{n}</span>'
    )

def stuck_pill(text):
    return (
        f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px; '
        f'border-radius: 12px; {SMALL}; font-weight: 600; white-space: nowrap; '
        f'background: var(--well); --ko: var(--well); border: 1px solid var(--line); color: var(--stuck)">{text}</span>'
    )

def prog_pill(text):
    return (
        f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px; '
        f'border-radius: 12px; {SMALL}; font-weight: 600; white-space: nowrap; '
        f'background: var(--well); --ko: var(--well); border: 1px solid var(--line); color: var(--prog)">{text}</span>'
    )

def cf_workers_picture(p):
    """Small schematic of Cloudflare's Workers & Pages overview after step 4, using theme tokens only."""
    return (
        f'<figure aria-label="On Cloudflare’s page: one program called nonlinear-carry" style="margin: 0; flex: 0 0 264px; '
        f'display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--well); --ko: var(--well); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 5px; padding: 6px 10px; border-bottom: 1px solid var(--line); {SMALL}; {MUT}">'
        f'<span style="width: 7px; height: 7px; border-radius: 4px; background: var(--line)"></span>'
        f'<span style="width: 7px; height: 7px; border-radius: 4px; background: var(--line)"></span>'
        f'<span style="margin-left: 3px">Cloudflare · Workers &amp; Pages</span></div>'
        f'<div style="padding: 11px 12px 12px; display: flex; flex-direction: column; gap: 8px; {SMALL}">'
        f'<span style="font-weight: 700; color: var(--ink)">Overview · fred-nonlinear</span>'
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 8px 9px; border: 1px solid var(--acc); '
        f'border-radius: 7px; background: var(--card); --ko: var(--card)">'
        f'{p.ic("cloud", 15, MUT)}'
        f'<span style="min-width: 0; line-height: 1.35">'
        f'<span style="display: block; font-weight: 700; color: var(--ink)">nonlinear-carry</span>'
        f'<span style="display: block; {MONO}; {MUT}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{CF_ADDR}</span>'
        f'</span></div>'
        f'<span style="{MUT}; line-height: 1.38">One program, free plan, nothing else changed.</span>'
        f'</div></figure>'
    )

# ------------------------------------------------ 1. WalkBefore (+ Dark)
def WalkBefore(mode="Light"):
    """Before the walk begins: what you get, what it costs, what you need ready, I know how this works, and Later.
    No duration is shown because times are only written after they are measured."""
    p = Page()
    rail = walk_rail(p, ["todo"] * 6, current_idx=None)

    top_row = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 18px">'
        f'<div style="min-width: 0">'
        f'<p style="margin: 0 0 4px; {SMALL}; font-weight: 600; {MUT}">Guided setup · 6 steps</p>'
        f'<h1 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">Set up your Cloudflare account</h1>'
        f'<p style="margin: 6px 0 0; font-size: 15px; line-height: 1.5; max-width: 66ch; {MUT}; text-wrap: pretty">'
        f'Connect Cloudflare’s free plan one step at a time. You don’t need Terminal, and you can stop anywhere.</p>'
        f'</div>'
        f'<a href="WalkOneSheet.dc.html" style="{SEC}; flex: none; margin-top: 20px">I know how this works</a>'
        f'</div>'
    )

    def before_row(ic, col, heading, body_html, first=False):
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 14px; padding: 15px 18px 16px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="display: flex; padding-top: 2px; color: var({col})">{p.ic(ic, 20)}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.5">'
            f'<h2 style="margin: 0 0 3px; font-size: 15px; font-weight: 700">{heading}</h2>'
            f'{body_html}</div></li>'
        )

    gets_html = (
        f'<p style="margin: 0; max-width: 68ch; text-wrap: pretty">'
        f'Your phone and other people see your work and can answer, also while this Mac sleeps. What they send then waits until it wakes up.</p>'
        f'<p style="margin: 4px 0 0; max-width: 68ch; {SMALL}; {MUT}; text-wrap: pretty">'
        f'Everything is locked on this Mac first. Cloudflare passes sealed pieces and can’t read a word.</p>'
    )
    costs_html = (
        f'<p style="margin: 0; max-width: 68ch; text-wrap: pretty">'
        f'<strong>Nothing on Cloudflare’s free plan.</strong> No credit card is required.</p>'
        f'<p style="margin: 4px 0 0; max-width: 68ch; {SMALL}; {MUT}; text-wrap: pretty">'
        f'If a day’s free allowance runs out, phones wait until 7:00 PM and nothing is billed.</p>'
    )
    needs_html = (
        f'<ul style="list-style-type: disc; margin: 2px 0 0; padding-left: 17px; max-width: 68ch; display: flex; flex-direction: column; gap: 4px; text-wrap: pretty">'
        f'<li>A Cloudflare account, or an email address to make one in step 1. Best one with nothing else running in it and no card on file.</li>'
        f'<li>Your web browser. Nonlinear opens the exact page for each step.</li>'
        f'</ul>'
    )

    facts_card = card([
        before_row("cloud", "--acc", "What you get", gets_html, first=True),
        before_row("tag", "--mut", "What it costs", costs_html),
        before_row("person", "--mut", "What you need ready", needs_html),
    ], "Before you begin")

    key_note = (
        f'<div role="note" style="margin-top: 16px; display: flex; align-items: flex-start; gap: 12px; '
        f'padding: 13px 16px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; padding-top: 2px; color: var(--acc)">{p.ic("key", 18)}</span>'
        f'<p style="margin: 0; max-width: 70ch; {SMALL}; line-height: 1.5; text-wrap: pretty">'
        f'<strong>One-time key only.</strong> In step 2 you make a short-lived key at Cloudflare. '
        f'Nonlinear keeps it only in memory to upload the small program, forgets it right after, and reminds you to delete it.</p>'
        f'</div>'
    )

    alt_line = (
        f'<p style="margin: 14px 2px 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; {SMALL}; {MUT}">'
        f'<span>Prefer the command line? <button style="{LINK}; {SMALL}">Do it in Terminal instead</button></span>'
        f'<span aria-hidden="true">·</span>'
        f'<span>Looking for another way? <a href="HowItGets.dc.html" style="{LINK}; {SMALL}">How it gets there</a></span>'
        f'</p>'
    )

    foot = walk_footer(
        f'<a href="HowItGetsNone.dc.html" style="{SEC}; height: 34px">Later</a>',
        "Nothing leaves this Mac until step 4.",
        f'<a href="WalkStep.dc.html" style="{PRIM}; height: 36px; padding: 0 18px">Begin step 1</a>',
        wide=780,
    )
    return page(
        "Before the walk begins: Set up Cloudflare",
        p,
        walk_shell(rail, top_row + facts_card + key_note + alt_line, foot, wide=780, pad="40px 36px 0"),
        mode=mode,
    )

# ------------------------------------------------ 2. WalkStep
def WalkStep():
    """One step on its own page (Step 4: Put it up): one sentence, small schematic picture,
    button to the exact page, You should see this now, Do it for me showing what it would do
    before the press, It looks different here with its checked day, and Ask an agent."""
    p = Page()
    rail = walk_rail(p, ["said", "said", "checked", "current", "todo", "todo"], current_idx=3)

    top_row = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; margin-bottom: 14px">'
        f'<div style="min-width: 0">'
        f'<div style="display: flex; align-items: center; gap: 7px; margin-bottom: 3px; {SMALL}">'
        f'<span style="{B}; color: var(--acc)">Step 4 of 6</span>'
        f'<span aria-hidden="true" style="{MUT}">·</span>'
        f'<span style="{MUT}">Checked by Nonlinear</span></div>'
        f'<h1 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">Put the small program up</h1>'
        f'<p style="margin: 5px 0 0; font-size: 15px; line-height: 1.48; max-width: 68ch; text-wrap: pretty">'
        f'Upload the sealed-mail program and phone app to your Cloudflare account, <strong>fred-nonlinear</strong>.</p>'
        f'</div>'
        f'<a href="WalkOneSheet.dc.html" style="{SEC}; flex: none; margin-top: 19px">I know how this works</a>'
        f'</div>'
    )

    see_box = (
        f'<div style="flex: 1; align-self: stretch; margin-top: 10px; padding: 12px 14px; border: 1px solid var(--line); border-radius: 9px; '
        f'background: var(--well); --ko: var(--well); line-height: 1.48; display: flex; flex-direction: column; justify-content: center">'
        f'<span style="display: block; {SMALL}; font-weight: 700; color: var(--ink)">What you’ll see there afterwards</span>'
        f'<p style="margin: 4px 0 0; {SMALL}; max-width: 58ch; {MUT}; text-wrap: pretty">'
        f'Under Workers &amp; Pages in fred-nonlinear: one program called <span style="{MONO}; color: var(--ink)">nonlinear-carry</span> '
        f'at <span style="{MONO}; color: var(--ink)">{CF_ADDR}</span>, and nothing else changed.</p>'
        f'</div>'
    )

    upper = (
        f'<div style="display: flex; align-items: stretch; gap: 18px">'
        f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start">'
        f'{extlink(p, "Open Workers &amp; Pages at Cloudflare", button=True).replace("height: 30px", "height: 34px; padding: 0 13px")}'
        f'{see_box}</div>'
        f'{cf_workers_picture(p)}</div>'
    )

    would_list = steps(
        f'Make the account address <span style="{MONO}">{CF_ADDR}</span> if this account has none yet.',
        f'Upload <span style="{MONO}">nonlinear-carry</span> and the phone app files with Workers Scripts, Edit.{info("Workers Scripts")}',
        f'Keep Cloudflare logs and preview links off, and set the fingerprint of your Mac’s door key.{info("Door keys")}',
        "Leave every other setting untouched, then forget the Cloudflare key after step 5.",
    ).replace("margin-top: 10px", "margin-top: 8px")

    do_it_card = (
        f'<section aria-label="Do it for me" style="margin-top: 16px; padding: 15px 18px 16px; '
        f'border: 1.5px solid var(--acc); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'<h2 style="margin: 0; font-size: 16px; font-weight: 700">Do it for me</h2>'
        f'<span style="flex: 1"></span>'
        f'{pill("Key ready in memory", "well")}</div>'
        f'<p style="margin: 5px 0 0; {SMALL}; {MUT}">Before you press, here is everything Nonlinear will do in fred-nonlinear:</p>'
        f'{would_list}'
        f'<div style="display: flex; align-items: center; gap: 12px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line)">'
        f'<button style="{PRIM}; height: 34px; padding: 0 16px">Do it for me</button>'
        f'<span style="{SMALL}; {MUT}">Uses Cloudflare’s free plan. Nothing is billed, and nothing starts before you press.</span>'
        f'</div></section>'
    )

    diff_box = (
        f'<section aria-label="It looks different here" style="margin-top: 14px; padding: 12px 16px 13px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 8px; {SMALL}">'
        f'<span style="display: flex; transform: rotate(90deg); {MUT}">{p.ic("chevron", 12)}</span>'
        f'<strong style="font-size: 14px; color: var(--ink)">It looks different here</strong>'
        f'<span style="flex: 1"></span>'
        f'<span style="{MUT}; white-space: nowrap">Last checked December 15</span>'
        f'<a href="WalkAsk.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}; margin-left: 8px">Ask an agent</a>'
        f'</div>'
        f'<p style="margin: 6px 0 0 20px; {SMALL}; line-height: 1.5; max-width: 72ch; {MUT}; text-wrap: pretty">'
        f'If Cloudflare renamed Workers &amp; Pages, open Compute in the left menu and open your list of Workers. '
        f'You should see <span style="{MONO}; color: var(--ink)">nonlinear-carry</span> there once “Do it for me” finishes, '
        f'or <button style="{LINK}; {SMALL}">do it in Terminal instead</button>.</p>'
        f'</section>'
    )

    foot = walk_footer(
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<a href="HowItGetsNone.dc.html" style="{SEC}; height: 34px">Later</a>'
        f'<a href="HowItGetsWalk.dc.html" style="{QUIET}; height: 34px">Back</a></div>',
        "If you stop here, delete the key at Cloudflare or let it end.",
        f'<button style="{SEC}; height: 34px">Look again</button>',
        wide=840,
    )
    return page(
        "Guided way: one step on its own page",
        p,
        walk_shell(rail, top_row + upper + do_it_card + diff_box, foot, wide=840, pad="24px 36px 0"),
    )

# ------------------------------------------------ 3. WalkFailed (+ Dark, + Small)
CF_RAW_ERR = (
    'Status 403 from api.cloudflare.com\n'
    '{"success": false, "errors": [{"code": 9109, "message": "Unauthorized to access requested resource"}]}'
)

def failed_step_content(p, small=False, beside_chat=False):
    """Shared body of a failed Step 3 (Paste the key) for WalkFailed and WalkAsk."""
    tight = small or beside_chat
    top_row = (
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: {8 if tight else 14}px">'
        f'<div style="display: flex; align-items: center; gap: 9px; min-width: 0">'
        f'{badge_num(3)}'
        f'<h1 style="margin: 0; font-size: {18 if small else 21 if beside_chat else 23}px; line-height: 1.2; font-weight: 700">Paste the key</h1>'
        f'</div>'
        f'{"" if beside_chat else f"<a href=\"WalkOneSheet.dc.html\" style=\"{SEC}; height: {28 if small else 30}px; padding: 0 10px; {SMALL}\">I know how this works</a>"}'
        f'</div>'
    )

    key_box = (
        f'<div style="display: flex; align-items: center; gap: 9px; padding: {"6px 8px 6px 11px" if tight else "8px 10px 8px 13px"}; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">'
        f'{p.ic("key", 16, MUT)}'
        f'<span style="flex: 1; min-width: 0; font-size: {13 if tight else 14}px; line-height: 1.35">'
        f'Pasted into this Mac’s own box. <span style="{MUT}">Hidden, never saved. Clipboard emptied.</span></span>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Paste another…</button></div>'
    )

    dl_cols = "116px minmax(0, 1fr)" if tight else "154px minmax(0, 1fr)"
    dl_gap = "7px 10px" if tight else "10px 14px"
    what_came_back = (
        "Cloudflare checked the key and refused access to your account’s Workers."
        if tight else
        "Cloudflare accepted the key itself, then refused access when Nonlinear looked for your account’s Workers."
    )
    probably = (
        "The key has Read access instead of Edit, or is missing Workers Scripts permission."
        if tight else
        f'The key was created with Read access instead of Edit, or without edit permission for Workers Scripts.{info("Workers Scripts")}'
    )
    try_first_text = (
        "Open Cloudflare’s key page, set Workers Scripts to Edit, create a new key and paste it above."
        if tight else
        "Open Cloudflare’s key page from step 2, make sure Account, Workers Scripts is set to Edit, create a new key and paste it above."
    )

    ask_btn = "" if beside_chat else f'<a href="WalkAsk.dc.html" style="{SEC}; height: {30 if small else 32}px; {SMALL if small else ""}">Ask an agent</a>'
    open_btn = (
        f'<a role="link" tabindex="0" style="{PRIM}; height: {30 if tight else 32}px; padding: 0 {11 if tight else 13}px; {SMALL if tight else ""}">'
        f'{p.ic("link", 14)}Open Cloudflare’s key page</a>'
    )
    again_btn = f'<button style="{SEC}; height: {30 if tight else 32}px; {SMALL if tight else ""}">Look again</button>'

    btn_row = (
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; '
        f'margin-top: {10 if tight else 13}px; padding-top: {9 if tight else 12}px; '
        f'border-top: 1px solid var(--line)">{open_btn}{again_btn}{ask_btn}</div>'
    )

    error_card = (
        f'<section role="alert" aria-label="Step 3 check failed" style="margin-top: {9 if tight else 14}px; '
        f'border: 1.5px solid var(--stuck); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 10px; padding: {"9px 12px" if tight else "12px 16px"}; '
        f'border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'{p.st("stuck", 19)}'
        f'<h2 style="margin: 0; flex: 1; min-width: 0; font-size: {14 if tight else 16}px; font-weight: 700">Cloudflare refused this key</h2>'
        f'{stuck_pill("Check failed")}</div>'
        f'<div style="padding: {"10px 12px 11px" if tight else "14px 16px 15px"}">'
        f'<dl style="margin: 0; display: grid; grid-template-columns: {dl_cols}; gap: {dl_gap}; '
        f'font-size: {13 if tight else 14}px; line-height: 1.45">'
        f'<dt style="{MUT}; font-weight: 600">What came back</dt>'
        f'<dd style="margin: 0; max-width: 64ch; text-wrap: pretty">{what_came_back}</dd>'
        f'<dt style="{MUT}; font-weight: 600">What it probably is</dt>'
        f'<dd style="margin: 0; max-width: 64ch; text-wrap: pretty">{probably}</dd>'
        f'<dt style="color: var(--ink); font-weight: 700">Try this first</dt>'
        f'<dd style="margin: 0; max-width: 64ch; text-wrap: pretty"><strong>{try_first_text}</strong></dd>'
        f'</dl>{btn_row}</div></section>'
    )

    raw_note = "Key never copied" if tight else "Key and account details are left out when copied"
    raw_box = (
        f'<section aria-label="What Cloudflare said, word for word" style="margin-top: {9 if tight else 14}px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 10px; padding: {"7px 11px 7px 13px" if tight else "8px 12px 8px 16px"}; '
        f'border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<h3 style="margin: 0; font-size: 13px; font-weight: 700">What Cloudflare said, word for word</h3>'
        f'<span style="flex: 1"></span>'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">{raw_note}</span>'
        f'<button style="{SEC}; height: 26px; padding: 0 10px; {SMALL}">Copy</button></div>'
        f'<pre style="margin: 0; padding: {"8px 12px" if tight else "11px 16px"}; {MONO}; line-height: 1.5; '
        f'white-space: pre-wrap; overflow-wrap: anywhere; color: var(--ink)">{CF_RAW_ERR}</pre>'
        f'</section>'
    )

    foot_copy = (
        "" if small else
        f'<p style="margin: {8 if beside_chat else 10}px 2px 0; {SMALL}; line-height: 1.45; {MUT}">'
        f'“Copy” puts this error and your step on the clipboard. Your key is never shown or copied.</p>'
    )
    return top_row + key_box + error_card + raw_box + foot_copy

def WalkFailed(small=False, mode="Light"):
    p = Page()
    rail = walk_rail(p, ["said", "said", "failed", "todo", "todo", "todo"], current_idx=2, small=small)
    wide = 720 if small else 840
    pad = "12px 18px 0" if small else "28px 36px 0"
    foot = walk_footer(
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<a href="HowItGetsNone.dc.html" style="{SEC}; height: {30 if small else 34}px">Later</a>'
        f'<a href="WalkBefore.dc.html" style="{QUIET}; height: {30 if small else 34}px">Back</a></div>',
        "Nothing is used until step 5 finishes.",
        f'<button style="{QUIET}; height: {30 if small else 34}px; {SMALL}">It looks different here</button>',
        wide=wide,
        small=small,
    )
    return page(
        "Guided way: a step whose check failed",
        p,
        walk_shell(rail, failed_step_content(p, small=small), foot, wide=wide, pad=pad, small=small),
        small,
        mode=mode,
    )

# ------------------------------------------------ 4. WalkDone
def WalkDone():
    """The end of the Cloudflare walk: checked green, what now works, and Delete the key now with a button to its page."""
    p = Page()
    rail = walk_rail(
        p,
        ["said", "said", "checked", "checked", "checked", "last"],
        current_idx=5,
        foot_note="Checked from outside. Delete your one-time key at Cloudflare to finish up.",
    )

    hero = (
        f'<div style="display: flex; align-items: flex-start; gap: 14px; margin-bottom: 18px">'
        f'<span style="display: flex; padding-top: 2px">{p.st("done", 30)}</span>'
        f'<div style="flex: 1; min-width: 0">'
        f'<h1 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">Your Cloudflare account is connected</h1>'
        f'<p style="margin: 5px 0 0; font-size: 14px; line-height: 1.45; {MUT}">'
        f'Checked from outside a moment ago at <span style="{MONO}; color: var(--ink)">{CF_ADDR}</span> · Free plan.</p>'
        f'</div></div>'
    )

    def works_row(heading, detail, first=False):
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 12px; padding: 11px 16px 12px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="display: flex; padding-top: 2px">{p.st("done", 18)}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
            f'<span style="display: block; font-size: 15px; font-weight: 700">{heading}</span>'
            f'<span style="display: block; {SMALL}; {MUT}; max-width: 68ch; text-wrap: pretty">{detail}</span>'
            f'</div></li>'
        )

    works_sec = (
        f'<h2 style="margin: 0 0 8px; font-size: 15px; font-weight: 700">What now works</h2>'
        + card([
            works_row("Locked messages go there and back", "A locked test piece went to Cloudflare and back in 0.2 sec. Nothing leaves this Mac unsealed.", True),
            works_row("Phone app files match this Mac", f'Checked byte for byte. Nobody gets an answer without a door key.{info("Door keys")}'),
            works_row("Logs and preview links are off", "Cloudflare stores only sealed bundles until your phone or another Mac picks them up."),
            works_row("Ready for phones and other people", "You can pair your iPhone now, or invite somebody under Preferences, People."),
        ], "What now works")
    )

    delete_card = (
        f'<section aria-label="Delete the key now" style="margin-top: 18px; padding: 16px 18px 17px; '
        f'border: 1.5px solid var(--acc); border-radius: 10px; background: var(--soft); --ko: var(--soft)">'
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'<span style="display: flex; color: var(--acc)">{p.ic("key", 20)}</span>'
        f'<h2 style="margin: 0; flex: 1; font-size: 16px; font-weight: 700">Delete the key now</h2>'
        f'{pill("Last step", "acc")}</div>'
        f'<p style="margin: 7px 0 0; max-width: 70ch; font-size: 14px; line-height: 1.5; color: var(--ink); text-wrap: pretty">'
        f'Nonlinear has already forgotten your Cloudflare key from memory. Delete it at Cloudflare too so nothing can use it. '
        f'If you leave it, it ends on December 25.</p>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 13px">'
        f'<a role="link" tabindex="0" style="{PRIM}; height: 34px; padding: 0 15px">{p.ic("link", 15)}Open Cloudflare’s key page</a>'
        f'<button style="{SEC}; height: 34px; padding: 0 13px">{gray_tick(p, 15)}I’ve deleted it</button>'
        f'</div>'
        f'<p style="margin: 9px 0 0; {SMALL}; {MUT}">'
        f'Because Nonlinear forgot the key, only you can confirm it is deleted (marked “You said so”).</p>'
        f'</section>'
    )

    manage = (
        f'<p style="margin: 13px 2px 0; {SMALL}; line-height: 1.5; {MUT}">'
        f'You can try this connection again or take it away at any time under '
        f'<a href="HowItGetsUse.dc.html" style="{LINK}; {SMALL}">Preferences, How it gets there</a>.</p>'
    )

    foot = walk_footer(
        f'<a href="PhonesAdd.dc.html" style="{SEC}; height: 34px">Pair a phone now…</a>',
        "Your board stays on this Mac.",
        f'<a href="HowItGetsUse.dc.html" style="{SEC}; height: 34px; padding: 0 16px">Done</a>',
        wide=820,
    )
    return page(
        "Guided way: done, with Delete the key now",
        p,
        walk_shell(rail, hero + works_sec + delete_card + manage, foot, wide=820, pad="30px 36px 0"),
    )

# ------------------------------------------------ 5. WalkOneSheet (+ Small)
def WalkOneSheet(small=False):
    """I know how this works: every field on one sheet and no steps, with a way back to guided steps."""
    p = Page()
    head = (
        f'<header style="flex: none; display: flex; align-items: center; gap: 10px; min-height: {44 if small else 54}px; '
        f'box-sizing: border-box; padding: {"7px 16px" if small else "10px 24px"}; border-bottom: 1px solid var(--line)">'
        f'{MARK}'
        f'<h1 style="margin: 0; font-size: {16 if small else 17}px; font-weight: 700; white-space: nowrap">Set up Cloudflare</h1>'
        f'{pill("All on one sheet", "well")}'
        f'<span style="flex: 1"></span>'
        f'<a href="WalkStep.dc.html" style="{SEC}; height: {28 if small else 32}px; padding: 0 11px; {SMALL if small else ""}">Use guided steps</a>'
        f'</header>'
    )

    lead = (
        f'<p style="margin: 0 0 {8 if small else 14}px; font-size: {13 if small else 15}px; line-height: 1.45; max-width: 78ch; {MUT}; text-wrap: pretty">'
        f'Every field on one sheet, with no steps. Nonlinear checks all of them at once and names what needs attention.</p>'
    )

    pad_r = "9px 14px 10px" if small else "13px 18px 14px"
    grid_cols = "204px minmax(0, 1fr)" if small else "224px minmax(0, 1fr)"

    # Row 1: One-time Cloudflare key (never shown in clear text)
    key_ctrl = (
        f'<div style="display: flex; align-items: center; gap: 8px; box-sizing: border-box; height: {34 if small else 38}px; '
        f'padding: 0 5px 0 11px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card)">'
        f'{p.st("done", 16)}'
        f'<span style="flex: 1; min-width: 0; font-size: {13 if small else 14}px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">'
        f'Pasted into this Mac’s own box. <span style="{MUT}">Hidden, never saved.</span></span>'
        f'<button style="{SEC}; flex: none; height: {24 if small else 28}px; padding: 0 9px; {SMALL}">Paste another…</button></div>'
    )
    row_key = (
        f'<li style="display: grid; grid-template-columns: {grid_cols}; '
        f'align-items: start; gap: {12 if small else 18}px; padding: {pad_r}">'
        f'<div style="line-height: 1.4">'
        f'<span style="display: block; font-size: {14 if small else 15}px; {B}">One-time key</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Needs Workers Scripts, Edit.{info("Workers Scripts")}</span>'
        f'<span style="display: inline-block; margin-top: 3px">{extlink(p, "Open prefilled key page")}</span>'
        f'</div><div>{key_ctrl}'
        f'{"" if small else f"<p style=\"margin: 5px 0 0; {SMALL}; {MUT}\">Clipboard emptied after paste. Forgotten as soon as the check finishes.</p>"}</div></li>'
    )

    # Row 2: Account + "No card on file" (You said so -> never green)
    acct_ctrl = (
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'<button aria-haspopup="listbox" style="{SEC}; flex: 1; min-width: 0; height: {32 if small else 36}px; padding: 0 10px 0 12px; font-weight: 500">'
        f'<span style="flex: 1; min-width: 0; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">'
        f'<strong>fred-nonlinear</strong> <span style="{SMALL}; {MUT}">· No other programs</span></span>{DOWN(p, 11)}</button>'
        f'{pill(p.ic("check", 13) + "Found", "done")}</div>'
        f'<div style="display: flex; align-items: center; gap: 9px; margin-top: {7 if small else 10}px">'
        f'{realtick(p, True, "No card on file in this account", 16)}'
        f'<span style="flex: 1; {SMALL}">This account has no card on file</span>'
        f'<span style="display: inline-flex; align-items: center; gap: 5px; {SMALL}; {MUT}; white-space: nowrap">{gray_tick(p, 15)}You said so</span>'
        f'</div>'
    )
    row_acct = (
        f'<li style="display: grid; grid-template-columns: {grid_cols}; '
        f'align-items: start; gap: {12 if small else 18}px; padding: {pad_r}; border-top: 1px solid var(--line)">'
        f'<div style="line-height: 1.4">'
        f'<span style="display: block; font-size: {14 if small else 15}px; {B}">Cloudflare account</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Best with nothing else in it.</span>'
        f'</div><div>{acct_ctrl}</div></li>'
    )

    # Row 3: Address + Plan (Free vs Paid -> costs money, always in sight)
    addr_box = (
        f'<div role="textbox" aria-label="Address" style="box-sizing: border-box; height: 32px; '
        f'padding: 5px 11px; border: 1px solid var(--line); border-radius: 8px; '
        f'background: var(--card); --ko: var(--card); {MONO}; line-height: 20px">{CF_ADDR}</div>'
    )
    plan_ctrl = (
        f'<div style="display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px 14px">'
        f'<div style="flex: 1; min-width: 210px">{addr_box}'
        f'<span style="display: block; margin-top: 5px; {SMALL}; {MUT}">Made automatically if the account has none yet.</span></div>'
        f'<div style="flex: none">'
        f'{rad(p, "Your plan at Cloudflare", "Free", "Free", "Paid", pad=11)}'
        f'<span style="display: block; margin-top: 5px; {SMALL}; {MUT}">Paid can bill you.</span>'
        f'</div></div>'
    )
    row_plan = (
        f'<li style="display: grid; grid-template-columns: {grid_cols}; '
        f'align-items: start; gap: {12 if small else 18}px; padding: {pad_r}; border-top: 1px solid var(--line)">'
        f'<div style="line-height: 1.4">'
        f'<span style="display: block; font-size: {14 if small else 15}px; {B}">Address and plan</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Free needs no card.</span>'
        f'</div><div>{plan_ctrl}</div></li>'
    )

    fields_card = card([row_key, row_acct, row_plan], "Cloudflare settings")

    # Card 2: Checked at once
    def chk_row(mark, label, right, first=False):
        return (
            f'<li style="display: flex; align-items: center; gap: 10px; min-height: {31 if small else 36}px; '
            f'padding: 0 {14 if small else 18}px{"" if first else "; border-top: 1px solid var(--line)"}; {SMALL}">'
            f'{mark}<span style="flex: 1; min-width: 0; font-weight: 500">{label}</span>'
            f'<span style="{MUT}; white-space: nowrap">{right}</span></li>'
        )
    del_strip = (
        f'<li style="display: flex; align-items: center; gap: 10px; min-height: {32 if small else 36}px; '
        f'padding: 0 {14 if small else 18}px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'{p.ic("key", 15, MUT)}'
        f'<span style="flex: 1; min-width: 0; {MUT}">Delete your one-time key at Cloudflare once this finishes.</span>'
        f'{extlink(p, "Open Cloudflare’s key page")}</li>'
    )
    checks_card = (
        f'<div style="margin-top: {9 if small else 14}px">'
        + card([
            chk_row(p.st("done", 16), "Key opens fred-nonlinear (no other programs)", "Checked", True),
            chk_row(p.st("done", 16), "Workers Scripts, Edit permission", "Checked"),
            chk_row(p.st("todo", 16), "Upload nonlinear-carry, check from outside, then forget the key", "Runs on press"),
            del_strip,
        ], "Checks")
        + '</div>'
    )

    more = (
        f'<div style="margin-top: {9 if small else 12}px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{fold(p, "More options", 2, "Program name (nonlinear-carry) and Terminal commands. You don’t need these.", pad=14 if small else 18).replace("min-height: 43px", "min-height: 36px" if small else "min-height: 40px")}</div>'
    )

    wide = 780 if small else 840
    mid = (
        f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: {"10px 18px 0" if small else "24px 36px 0"}">'
        f'<div style="width: {wide}px; max-width: 100%">{lead}{fields_card}{checks_card}{more}</div></div>'
    )
    foot = walk_footer(
        f'<a href="HowItGetsNone.dc.html" style="{SEC}; height: {30 if small else 34}px">Later</a>',
        "Remembered: next setup opens on one sheet too." if not small else "Next setup opens on one sheet too.",
        f'<div style="display: flex; align-items: center; gap: 8px">'
        f'<button style="{SEC}; height: {30 if small else 34}px">Check all</button>'
        f'<a href="WalkDone.dc.html" style="{PRIM}; height: {30 if small else 34}px; padding: 0 {12 if small else 16}px">Check and put up</a></div>',
        wide=wide,
        small=small,
    )
    outer_main = main(head + mid + foot).replace("margin: 8px 8px 8px 0", "margin: 8px").replace("flex: 999 1 560px", "flex: 1")
    return page("I know how this works: all fields on one sheet", p, outer_main, small, extra_css=TICKS)

# ------------------------------------------------ 6. WalkAsk (+ Dark, + Small)
def ask_chat_pane(p, small=False):
    """The Ask an agent chat beside a failed step: talks only (no tools), shows cleaned context
    with no key or personal details, and explains the error."""
    hdr = (
        f'<div style="flex: none; display: flex; align-items: center; gap: 8px; min-height: {40 if small else 46}px; '
        f'box-sizing: border-box; padding: 5px 10px 5px 14px; border-bottom: 1px solid var(--line)">'
        f'{p.ic("cloud", 17, MUT)}'
        f'<h2 style="margin: 0; font-size: 14px; font-weight: 700; white-space: nowrap">Ask an agent</h2>'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">· Talks only, presses nothing</span>'
        f'<span style="flex: 1"></span>'
        f'<a href="WalkFailed.dc.html" aria-label="Close chat" style="flex: none; width: 28px; height: 28px; '
        f'display: grid; place-items: center; border-radius: 7px; {MUT}">{p.ic("close", 15)}</a></div>'
    )

    shared = (
        f'<section aria-label="What was sent to the model" style="padding: {"8px 11px 9px" if small else "10px 13px 11px"}; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.44">'
        f'<div style="display: flex; align-items: center; gap: 7px">'
        f'<span style="display: flex; color: var(--done)">{p.ic("seal", 15)}</span>'
        f'<strong style="color: var(--ink)">Sent with your question</strong>'
        f'<span style="flex: 1"></span>'
        f'<button style="{LINK}; {SMALL}">Copy for somebody</button></div>'
        f'<div style="margin-top: 6px; padding: {"6px 8px" if small else "7px 10px"}; border: 1px solid var(--line); '
        f'border-radius: 7px; background: var(--card); --ko: var(--card); {MONO}; line-height: 1.45; color: var(--ink)">'
        f'Step: Cloudflare, step 3 (Paste the key)<br>'
        f'Outside text: Status 403, code 9109<br>'
        f'Account: (taken out) · Key: never sent<br>'
        f'macOS 26.4 · Nonlinear 0.4</div>'
        f'<p style="margin: 6px 0 0; color: var(--ink); font-weight: 500">'
        f'Your key, name, email and account details were left out.</p>'
        f'</section>'
    )

    reply_html = (
        'Error 9109 means Cloudflare accepted your key, so it isn’t expired or mistyped. '
        'It is only missing permission to edit Workers Scripts.'
        '<br><br>'
        'Cloudflare’s prefilled form can reset permissions if you had to sign in first. '
        'Open Cloudflare’s key page again, set <strong>Workers Scripts</strong> to <strong>Edit</strong> (not Read), '
        'create a new key and paste that one into step 3.'
        if not small else
        'Error 9109 means your key wasn’t mistyped, only missing permission to edit Workers Scripts. '
        'Open Cloudflare’s key page again, set <strong>Workers Scripts</strong> to <strong>Edit</strong> (not Read), '
        'create a new key and paste it in step 3.'
    )
    safe_note = (
        f'<span style="display: flex; align-items: center; gap: 6px; margin-top: 7px; {SMALL}; {MUT}">'
        f'{p.ic("seal", 14, "color: var(--done)")}No key was shared. This chat can’t press buttons or read your files.</span>'
    )
    msgs = [
        said(p, "you", "Why did Cloudflare say unauthorized here? I used the link from step 2."),
        said(p, "it", reply_html, more=safe_note),
    ]
    msg_list = (
        f'<ol style="flex: 1; min-height: 0; overflow: hidden; list-style: none; margin: 0; '
        f'padding: {"10px 14px 8px" if small else "14px 18px 12px"}; display: flex; flex-direction: column; '
        f'gap: {10 if small else 14}px">'
        f'<li>{shared}</li>{"".join(msgs)}</ol>'
    )
    if small:
        msg_list = (
            msg_list.replace("padding: 9px 13px 10px", "padding: 7px 11px 8px")
            .replace("font-size: 15px; line-height: 1.55", "font-size: 13.5px; line-height: 1.44")
            .replace("font-size: 15px; line-height: 1.5", "font-size: 13.5px; line-height: 1.42")
        )

    composer = (
        f'<div style="flex: none; padding: 0 {12 if small else 16}px {9 if small else 12}px">'
        f'<div role="textbox" aria-label="Ask another question" style="--ko: var(--card); display: flex; align-items: center; gap: 7px; '
        f'min-height: {40 if small else 44}px; box-sizing: border-box; padding: 4px 5px 4px 12px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--card)">'
        f'<span style="flex: 1; min-width: 0; {SMALL if small else ""}; {MUT}">Ask another question…</span>'
        f'{modelbutton(p, "Opus 5.6", "Medium")}'
        f'<button aria-label="Send" style="--ko: var(--acc); flex: none; width: 30px; height: 30px; '
        f'display: grid; place-items: center; border: 0; border-radius: 8px; background: var(--acc); color: var(--onacc)">'
        f'{p.ic("send", 15)}</button></div>'
        f'<p style="margin: 5px 2px 0; {SMALL}; {MUT}">Goes to Anthropic (Claude, account 1). Talks only: can’t read keys or press buttons.</p>'
        f'</div>'
    )

    pane_w = "flex: 1; min-width: 0" if small else "flex: 0 0 510px"
    return (
        f'<section aria-label="Ask an agent" style="--ko: var(--panel); {pane_w}; min-height: 0; '
        f'border-left: 1px solid var(--line); display: flex; flex-direction: column; background: var(--panel)">'
        f'{hdr}{msg_list}{composer}</section>'
    )

def WalkAsk(small=False, mode="Light"):
    """Ask an agent chat open beside a failed step, explaining the error without ever showing or copying a key."""
    p = Page()
    if small:
        # In the 960x640 window the step rail folds into a compact top strip so both panes breathe.
        top_strip = (
            f'<header style="flex: none; display: flex; align-items: center; gap: 9px; min-height: 42px; '
            f'box-sizing: border-box; padding: 6px 14px; border-bottom: 1px solid var(--line)">'
            f'{MARK}'
            f'<span style="font-size: 15px; font-weight: 700; white-space: nowrap">Set up Cloudflare</span>'
            f'{stuck_pill("Step 3 of 6 · Didn’t pass")}'
            f'<span style="flex: 1"></span>'
            f'<a href="WalkFailedSmall.dc.html" style="{SEC}; height: 26px; padding: 0 9px; {SMALL}">All steps</a>'
            f'<a href="HowItGetsNone.dc.html" style="{QUIET}; height: 26px; {SMALL}">Later</a>'
            f'</header>'
        )
        left_pane = (
            f'<div style="flex: 0 0 472px; min-height: 0; overflow: hidden; box-sizing: border-box; '
            f'padding: 12px 15px 10px; display: flex; flex-direction: column">'
            f'{failed_step_content(p, small=True, beside_chat=True)}</div>'
        )
        split = f'<div style="flex: 1; min-height: 0; display: flex">{left_pane}{ask_chat_pane(p, small=True)}</div>'
        outer = main(top_strip + split).replace("margin: 8px 8px 8px 0", "margin: 8px").replace("flex: 999 1 560px", "flex: 1")
        return page("Ask an agent beside a failed step", p, outer, True, mode=mode)

    rail = walk_rail(p, ["said", "said", "failed", "todo", "todo", "todo"], current_idx=2, narrow=True)
    left_mid = (
        f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 24px 28px 0">'
        f'{failed_step_content(p, small=False, beside_chat=True)}</div>'
    )
    left_foot = (
        f'<div style="flex: none; border-top: 1px solid var(--line); padding: 12px 28px; '
        f'display: flex; align-items: center; gap: 10px">'
        f'<a href="HowItGetsNone.dc.html" style="{SEC}; height: 32px">Later</a>'
        f'<span style="flex: 1; {SMALL}; {MUT}">Nothing is used until step 5 finishes.</span>'
        f'<a href="WalkBefore.dc.html" style="{QUIET}; height: 32px">Back</a></div>'
    )
    left_pane = f'<div style="flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column">{left_mid}{left_foot}</div>'
    split = f'<div style="flex: 1; min-height: 0; display: flex">{left_pane}{ask_chat_pane(p, small=False)}</div>'
    return page(
        "Ask an agent beside a failed step",
        p,
        rail + main(split).replace("flex: 999 1 560px", "flex: 1"),
        False,
        mode=mode,
    )

# ------------------------------------------------ 7. WalkHalfDone
def WalkHalfDone():
    """Returning to a walk stopped at step 3 after a restart: says it is half done and used by nothing yet,
    with Go on and Start over, and tells you the key wasn't kept."""
    p = Page()
    rail = walk_rail(
        p,
        ["said", "said", "stopped", "todo", "todo", "todo"],
        current_idx=2,
        foot_note="Half done since December 16. Used by nothing yet.",
    )

    top_row = (
        f'<div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 18px">'
        f'<div style="min-width: 0">'
        f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px">'
        f'{prog_pill("Half done · Stopped at step 3")}</div>'
        f'<h1 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">Continue setting up Cloudflare</h1>'
        f'<p style="margin: 6px 0 0; font-size: 15px; line-height: 1.5; max-width: 68ch; {MUT}; text-wrap: pretty">'
        f'You stopped at step 3 on December 16, before Nonlinear restarted. '
        f'<strong style="color: var(--ink)">Nothing in Nonlinear uses Cloudflare yet.</strong></p>'
        f'</div>'
        f'<a href="WalkOneSheet.dc.html" style="{SEC}; flex: none; margin-top: 30px">I know how this works</a>'
        f'</div>'
    )

    def prog_row(mark, heading, sub, right, tint=False, first=False):
        bg = "; background: var(--soft); --ko: var(--soft)" if tint else ""
        sub_h = f'<span style="display: block; margin-top: 2px; {SMALL}; color: var(--ink)">{sub}</span>' if sub else ""
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 12px; padding: 12px 16px 13px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}{bg}">'
            f'<span style="display: flex; padding-top: 2px">{mark}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
            f'<span style="font-size: 15px; font-weight: 700">{heading}</span>{sub_h}</div>'
            f'<span style="flex: none; {SMALL}; {MUT}; white-space: nowrap; padding-top: 1px">{right}</span></li>'
        )

    where_card = card([
        prog_row(gray_tick(p, 18), "1. Sign in at Cloudflare", "", "You said so · December 16", first=True),
        prog_row(gray_tick(p, 18), "2. Make a key", "", "You said so · December 16"),
        prog_row(
            p.ic("away", 18, "color: var(--prog)"),
            "3. Paste the key",
            "Paste a key again. Nonlinear didn’t keep the last one.",
            "Stopped here",
            tint=True,
        ),
        f'<li style="padding: 9px 16px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; {MUT}">'
        f'Steps 4 to 6 haven’t run yet. Your board stays only on this Mac until step 5 passes.</li>',
    ], "Where you left off")

    key_still_there = (
        f'<section aria-label="Your key from December 16" style="margin-top: 16px; display: flex; align-items: flex-start; gap: 13px; '
        f'padding: 14px 16px 15px; border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("key", 19)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">The key you made on December 16 may still work at Cloudflare</h2>'
        f'<p style="margin: 4px 0 0; max-width: 68ch; {SMALL}; {MUT}; text-wrap: pretty">'
        f'If you didn’t keep a copy, delete it at Cloudflare and make a fresh one when you go on. Otherwise it ends on December 23.</p>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px 18px; margin-top: 10px">'
        f'{extlink(p, "Open Cloudflare’s key page")}'
        f'<button style="{LINK}; {SMALL}">It’s deleted</button>'
        f'<button style="{AWAY}; {SMALL}">It has ended</button>'
        f'</div></div></section>'
    )

    recheck_note = (
        f'<p style="margin: 13px 2px 0; {SMALL}; line-height: 1.5; {MUT}">'
        f'When you go on, Nonlinear looks again at every step it can check, in case anything changed meanwhile.</p>'
    )

    foot = walk_footer(
        f'<a href="HowItGetsNone.dc.html" style="{SEC}; height: 34px">Later</a>',
        "Starting over clears progress here and touches nothing at Cloudflare.",
        f'<div style="display: flex; align-items: center; gap: 8px">'
        f'<a href="WalkBefore.dc.html" style="{SEC}; height: 34px">Start over</a>'
        f'<a href="WalkStep.dc.html" style="{PRIM}; height: 36px; padding: 0 18px">Go on from step 3</a></div>',
        wide=780,
    )
    return page(
        "Guided way: returning to a half-done walk",
        p,
        walk_shell(rail, top_row + where_card + key_still_there + recheck_note, foot, wide=780, pad="38px 36px 0"),
    )

# ------------------------------------------------ 8. WalkConnectHere
PHONES_TABS = [
 ("general", "General", "Preferences.dc.html"),
 ("look", "Appearance", "PreferencesLook.dc.html"),
 ("backups", "Backups", "Backups.dc.html"),
 ("phones", "Phones", "WalkConnectHere.dc.html"),
 ("getsthere", "How it gets there", "HowItGets.dc.html"),
]

def WalkConnectHere():
    """At a place where something is missing (Preferences, Phones before a phone is connected):
    one sentence and a button that opens the walk."""
    p = Page()
    saved = f'<span role="status" style="display: flex; align-items: center; gap: 7px; {SMALL}; {MUT}">{p.ic("check", 15)}Everything is saved</span>'
    head = pagehead("Preferences", "phones", PHONES_TABS, saved)

    lead = intro("Your phone gets a locked copy of your work through the internet. Only that phone and this Mac can open it.")

    connect_box = (
        f'<section aria-label="Connect your phone" style="display: flex; align-items: center; gap: 16px; '
        f'padding: 18px 20px; border: 1.5px solid var(--acc); border-radius: 10px; '
        f'background: var(--soft); --ko: var(--soft)">'
        f'<span style="display: flex; flex: none">{phonepic(p, "--acc")}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<p style="margin: 0; font-size: 15px; font-weight: 700; color: var(--ink)">'
        f'To see your work and answer agents on your phone, connect it once.</p>'
        f'<p style="margin: 4px 0 0; {SMALL}; {MUT}; text-wrap: pretty">'
        f'Sets up Cloudflare’s free plan first, then pairs your iPhone. Nothing leaves this Mac until you say yes.</p>'
        f'</div>'
        f'<a href="WalkBefore.dc.html" style="{PRIM}; flex: none; height: 36px; padding: 0 16px">Connect a phone</a>'
        f'</section>'
    )

    after_note = (
        f'<p style="margin: 12px 2px 0; {SMALL}; line-height: 1.5; {MUT}">'
        f'Your phones, their notices and what goes along appear here once a phone is connected.</p>'
    )

    cmd_hint = (
        f'<div style="margin-top: 28px; padding-top: 18px; border-top: 1px solid var(--line); '
        f'display: flex; align-items: center; gap: 9px; {SMALL}; {MUT}">'
        f'{p.ic("search", 15, MUT)}'
        f'<span>You can also start any guided setup from anywhere with</span>'
        f'{kbd("⌘", "K")}'
        f'<span>by typing “Set up”.</span></div>'
    )

    body = column(lead + connect_box + after_note + cmd_hint, wide=780, pad=34)
    return page("Where something is missing: connect a phone", p, sidebar(p, "prefs") + main(head + body))

# ------------------------------------------------ Export rows for build.py (set walks)
WK = [
 [
  ("WalkBefore", "Walk: before you begin", WalkBefore, False),
  ("WalkStep", "Walk: one step on its own page", WalkStep, False),
  ("WalkFailed", "Walk: a step whose check failed", WalkFailed, False),
  ("WalkDone", "Walk: done, with Delete the key now", WalkDone, False),
  ("WalkBeforeDark", "Walk: before you begin, dark", lambda: WalkBefore("Dark"), False),
  ("WalkFailedDark", "Walk: a step whose check failed, dark", lambda: WalkFailed(mode="Dark"), False),
  ("WalkFailedSmall", "Walk: a step whose check failed, small window", lambda: WalkFailed(True), True),
 ],
 [
  ("WalkOneSheet", "Walk: I know how this works, all fields on one sheet", WalkOneSheet, False),
  ("WalkAsk", "Walk: Ask an agent beside a failed step", WalkAsk, False),
  ("WalkHalfDone", "Walk: returning to a half-done walk", WalkHalfDone, False),
  ("WalkConnectHere", "Walk: where something is missing, connect a phone", WalkConnectHere, False),
  ("WalkAskDark", "Walk: Ask an agent beside a failed step, dark", lambda: WalkAsk(mode="Dark"), False),
  ("WalkOneSheetSmall", "Walk: all fields on one sheet, small window", lambda: WalkOneSheet(True), True),
  ("WalkAskSmall", "Walk: Ask an agent beside a failed step, small window", lambda: WalkAsk(True), True),
 ],
]
WK = [[(name, title_, _walk_told(draw), small) for name, title_, draw, small in row] for row in WK]
