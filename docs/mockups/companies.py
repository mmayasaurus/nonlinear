"""More AI companies: set companies1 (adding accounts of nine companies in two steps,
a company's rule in its four states, company-specific choices, Sign in with ChatGPT,
choosing a program or sign-in, program not on this Mac) and set companies2 (living with
several accounts: signing in for you, signed-out states and news, account choices, moving
between accounts before and after, limited account, nine accounts of six companies,
optional quiet hours under More options, changed in another window, six programs in hooks,
grouped Runs on, and Usage when a program doesn't tell)."""
from agent_choices import choice as agent_choice
from kit import *
import tools  # its texts for the little i are numbered before the ones of this file
import profiles  # and so are those of the profiles
import openrouter  # and of OpenRouter
import places  # and of Places
import finding  # and of Finding
import practice  # and of Practice
import keys  # and of API keys
import needs_you
import usage
import waiting
from accounts import AgentAdd, MONO, QUIET, accountpage, because, footer, line, says, settings, title
from accounts_more import CODEX, FULLEST, GEMINI, GLM, LINK, NEARLY, ONE, TWO, WARN, gauge, on, swap, thumb
from board import ISS, issue_link, link
from chat_states import halt
from chats import CHATS, SMALL, UL, chat, purpose, ring, said, tabs
from company import choose, companyrule
from daily import DOWN, page, seg
from needs_you import TICKS, realtick
from routing import B, INFO, atbox, card, changed, column, far, flip, fold, info, radios, told
from screens import MUT, top
from setup import box

ANTHROPIC_NIGHT_RULE = "Anthropic’s limits are meant for ordinary use by one person, and it isn’t clear whether work through the night is that."
QUIET_INFO = f"Off at first, so every account works at any hour. Work that waits says “Goes on at 7 AM”, with “Go on now”. {ANTHROPIC_NIGHT_RULE}"
assert len(QUIET_INFO) <= 240

INFO.update({  # only added at the end, because each one is numbered by its place
 "Works by itself, Kimi": "Kimi can suspend an account for this.",
})
assert all(len(t) <= 240 for t in INFO.values()), [k for k, t in INFO.items() if len(t) > 240]

# ------------------------------------------------ Shared data and pieces
# Nine companies in Step 1: those you already have on this Mac come first, then the rest.
# (name, status in gray on the tile, where the tile leads)
NINE = [
 ("Claude", "2 accounts", "AddWay.dc.html"),
 ("OpenAI", "1 account", "AddWayOpenAi.dc.html"),
 ("Gemini", "1 account", "AddWay.dc.html"),
 ("GLM", "1 account", "AddWayGlm.dc.html"),
 ("Grok", "on this Mac", "AddWay.dc.html"),
 ("Kimi", "on this Mac", "AddWayKimi.dc.html"),
 ("Muse", "not on this Mac", "AddNotThere.dc.html"),
 ("DeepSeek", "no plan", "AddWayOne.dc.html"),
 ("OpenRouter", "", "AddOpenRouter.dc.html"),
]
assert len(NINE) == 9

# Sentences from the plan for choices that put an account at risk (at_risk: yes or unclear).
# Kimi uses `company.companyrule` directly; Google's "unclear" entry uses the exact same markup.
GOOGLE_UNCLEAR = "Google can suspend access to Antigravity, and it isn’t clear whether it does so for this."

def rule_note(p, company, picked, says="", small=True):
    """One quiet sentence right under the choice that was picked, and a link to read it.
    Uses `company.companyrule` for companies already in `company.COMPANIES`, and the same form for others.
    Nothing at all while the first choice stands."""
    if not picked: return ""
    if not says: return companyrule(p, company, picked, small=small)
    link = f'<a role="link" tabindex="0" style="font-weight: 600; color: var(--acc); text-decoration: underline; text-underline-offset: 3px; white-space: nowrap">Read it at {company}</a>'
    return f'<span role="note" style="display: block; margin-top: 5px; {SMALL if small else ""}; line-height: 1.5; color: var(--ink); text-wrap: pretty">{says} {link}</span>'

def extlink(p, label, icon=True):
    ic = p.ic("link", 14) if icon else ""
    gap = "gap: 5px; " if icon else ""
    return f'<a role="link" tabindex="0" style="display: inline-flex; align-items: center; {gap}font-weight: 600; color: var(--acc); text-decoration: underline; text-underline-offset: 3px; white-space: nowrap">{ic}{label}</a>'

def rad(p, label, on_, *xs, pad=9):
    """Segmented radios whose buttons never wrap."""
    return radios(p, label, on_, *xs).replace("padding: 0 11px", f"padding: 0 {pad}px; white-space: nowrap")

def close_btn(p):
    return f'<button aria-label="Close" style="flex: none; width: 28px; height: 28px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close", 15)}</button>'

def step_head(p, company, heading, sub="", step3="", small=False):
    """Header of Step 2 (and sub-steps): breadcrumb back to Step 1, title, close button."""
    pad = "14px 14px 0 18px" if small else "18px 14px 0 20px"
    chev = f'<span style="display: flex">{p.ic("chevron", 11)}</span>'
    if step3:
        crumb = f'<p style="margin: 0 0 3px; display: flex; align-items: center; gap: 6px; {SMALL}; {MUT}"><a href="AddCompany.dc.html" style="{MUT}">Add an account</a>{chev}<span>{company}</span>{chev}<span style="font-weight: 600; color: var(--ink)">{step3}</span></p>'
    else:
        crumb = f'<p style="margin: 0 0 3px; display: flex; align-items: center; gap: 6px; {SMALL}; {MUT}"><a href="AddCompany.dc.html" style="{MUT}">Add an account</a>{chev}<span style="font-weight: 600; color: var(--ink)">{company}</span></p>'
    sub_h = f'<p style="margin: 4px 0 0; line-height: 1.45; {MUT}; text-wrap: pretty">{sub}</p>' if sub else ""
    return f'<div style="padding: {pad}; display: flex; align-items: flex-start; gap: 12px"><div style="flex: 1; min-width: 0">{crumb}<h2 style="margin: 0; font-size: {18 if small else 19}px; line-height: 1.25; font-weight: 700">{heading}</h2>{sub_h}</div>{close_btn(p)}</div>'

def way_card(p, on, name, sub, disabled=False, small=False):
    """One way of paying/connecting (Sign in, Sign in with ChatGPT, Key of your plan, API key)."""
    pad = "9px 11px 10px" if small else "11px 13px 12px"
    if disabled:
        dot = f'<span aria-hidden="true" style="flex: none; display: flex; margin-top: 2px; {MUT}">{p.ic("blocked", 17)}</span>'
        return f'<div role="radio" aria-checked="false" aria-disabled="true" style="padding: {pad}; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); display: flex; align-items: flex-start; gap: 10px">{dot}<span style="flex: 1; min-width: 0; line-height: 1.4"><span style="display: block; font-size: {14 if small else 15}px; font-weight: 700; {MUT}">{name}</span><span style="display: block; margin-top: 2px; {SMALL}; line-height: 1.45; {MUT}; text-wrap: pretty">{sub}</span></span></div>'
    look = "border: 1px solid var(--acc); background: var(--soft); --ko: var(--soft)" if on else "border: 1px solid var(--line); background: var(--card); --ko: var(--card)"
    return f'<div role="radio" aria-checked="{"true" if on else "false"}" tabindex="{0 if on else -1}" style="padding: {pad}; {look}; border-radius: 9px; display: flex; align-items: flex-start; gap: 10px">{ring(on)}<span style="flex: 1; min-width: 0; line-height: 1.4"><span style="display: block; font-size: {14 if small else 15}px; font-weight: 700">{name}</span><span style="display: block; margin-top: 2px; {SMALL}; line-height: 1.45; {"" if on else MUT}; text-wrap: pretty">{sub}</span></span></div>'

def name_box(value, wide="300px", typing=True, small=False, field_id="account-name"):
    h = box(field_id, "What do you want to call it?", value, wide=wide, typing=typing)
    if small:
        h = h.replace("height: 40px; padding: 9px 13px", "height: 34px; padding: 6px 11px").replace("margin-bottom: 6px", "margin-bottom: 4px").replace("font-size: 15px", "font-size: 14px")
    return h

def way_footer(left, go_label, go_href="", back_href="AddCompany.dc.html", small=False):
    back = f'<a href="{back_href}" style="{SEC}">Back</a>'
    go = f'<a href="{go_href}" style="{PRIM}">{go_label}</a>' if go_href else f'<button style="{PRIM}">{go_label}</button>'
    f_ = footer(left, "", back + go)
    return f_.replace("padding: 13px 20px", "padding: 10px 18px") if small else f_

# ------------------------------------------------ 1. AddCompany (+ Dark, + Small)
def AddCompany(small=False, mode="Light"):
    """Step 1: Whose AI? Nine tiles in three columns (two when small), each one line high,
    and under them "Another service..." and "Another program..." as one quiet line.
    Those you already have come first. No text else."""
    p = Page()
    picked_name = "Grok"
    cols = "repeat(2, minmax(0, 1fr))" if small else "repeat(3, minmax(0, 1fr))"
    def tile(name, note, href):
        on = name == picked_name
        look = "border: 1.5px solid var(--acc); background: var(--soft); --ko: var(--soft)" if on else "border: 1px solid var(--line); background: var(--card); --ko: var(--card)"
        sub = f'<span style="flex: none; {SMALL}; {MUT}; white-space: nowrap">{note}</span>' if note else ""
        return f'<a href="{href}" role="radio" aria-checked="{"true" if on else "false"}" style="display: flex; align-items: center; justify-content: space-between; gap: 8px; height: {44 if small else 48}px; box-sizing: border-box; padding: 0 13px; border-radius: 9px; {look}"><span style="font-size: 15px; font-weight: 700; white-space: nowrap">{name}</span>{sub}</a>'
    grid = f'<div role="radiogroup" aria-label="Whose AI?" style="display: grid; grid-template-columns: {cols}; gap: {8 if small else 10}px">{"".join(tile(*c) for c in NINE)}</div>'
    other_link = '<a href="AddAnother.dc.html" style="display: inline-flex; align-items: center; gap: 5px; font-weight: 500; color: var(--ink); white-space: nowrap">Another service…</a>'
    other_prog = '<button style="border: 0; padding: 0; background: none; font-weight: 500; color: var(--ink); white-space: nowrap">Another program…</button>'
    dot = f'<span aria-hidden="true" style="{MUT}">·</span>'
    quiet_row = f'<div style="display: flex; align-items: center; gap: 14px; margin-top: {12 if small else 14}px; padding-top: {11 if small else 13}px; border-top: 1px solid var(--line)">{other_link}{dot}{other_prog}</div>'
    head = f'<div style="padding: {"15px 14px 0 18px" if small else "19px 14px 0 20px"}; display: flex; align-items: center; gap: 12px"><h2 style="margin: 0; flex: 1; font-size: {18 if small else 19}px; line-height: 1.3; font-weight: 700">Whose AI?</h2>{close_btn(p)}</div>'
    body = f'<div style="padding: {"13px 18px 14px" if small else "16px 20px 18px"}">{grid}{quiet_row}</div>'
    foot = footer("", "Cancel", f'<a href="AddWay.dc.html" style="{PRIM}">Next</a>')
    if small: foot = foot.replace("padding: 13px 20px", "padding: 10px 18px")
    d = dialog("Whose AI?", 580 if small else 720, head + body + foot)
    return page("Adding an account: whose AI?", p, accountpage(p, small) + veil(d, 96 if small else 220, 16 if small else 24), small, mode=mode)

# ------------------------------------------------ 2. AddWay (+ Dark)
def AddWay(mode="Light"):
    """Step 2 for one company (Grok): Sign in and API key beside each other, at most two sentences
    under the picked one, then the name. Button says what it does."""
    p = Page()
    ways = f'<div role="radiogroup" aria-label="How this account is paid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">{way_card(p, True, "Sign in", "Included in your plan.")}{way_card(p, False, "API key", "Always real money, inside your limit.")}</div>'
    special = f'<p style="margin: 0; line-height: 1.5; max-width: 64ch; text-wrap: pretty">You sign in with Grok Build. Grok uses credit that you bought once your week is used up, so leave Auto Top-up off.</p>'
    body = f'<div style="padding: 16px 20px 20px; display: flex; flex-direction: column; gap: 16px">{ways}{special}{name_box("Grok")}</div>'
    d = dialog("Add a Grok account", 620, step_head(p, "Grok", "Add a Grok account") + body + way_footer("You can change this at the account later.", "Add and sign in…"))
    return page("Adding an account: Sign in or API key", p, accountpage(p) + veil(d, 224), mode=mode)

# ------------------------------------------------ 3. AddWayOne (DeepSeek)
def AddWayOne():
    """DeepSeek: Sign in is gray with its reason, API key is picked, button says Next: the key..."""
    p = Page()
    cant = "DeepSeek sells no plan. Its own program can sign in, but leaves that aside when it works without its window."
    ways = f'<div role="radiogroup" aria-label="How this account is paid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">{way_card(p, False, "Sign in", cant, disabled=True)}{way_card(p, True, "API key", "Always real money, inside your limit.")}</div>'
    special = f'<p style="margin: 0; line-height: 1.5; max-width: 64ch; text-wrap: pretty">Paid from the credit you add at DeepSeek. On the next step you pick which program runs it and set a limit.</p>'
    body = f'<div style="padding: 16px 20px 20px; display: flex; flex-direction: column; gap: 16px">{ways}{special}{name_box("DeepSeek")}</div>'
    d = dialog("Add a DeepSeek account", 640, step_head(p, "DeepSeek", "Add a DeepSeek account") + body + way_footer("You can change the limit at any time.", "Next: the key…", "AddWhichProgram.dc.html"))
    return page("Adding DeepSeek: Sign in is unavailable", p, accountpage(p) + veil(d, 210))

# ------------------------------------------------ 4. CompanySays (+ Dark)
def CompanySays(mode="Light"):
    """A company's rule in its four states beside each other on one sheet, plus one choice with a second line and no rule."""
    p = Page()
    def frame_card(step_title, cap, inner, open_overflow=False):
        ov = "" if open_overflow else "overflow: hidden; "
        return (
            f'<section aria-label="{step_title}" style="display: flex; flex-direction: column; gap: 8px; min-width: 0">'
            f'<div style="line-height: 1.35; padding: 0 2px"><h2 style="margin: 0; font-size: 15px; font-weight: 700">{step_title}</h2>'
            f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">{cap}</p></div>'
            f'<div style="--ko: var(--card); flex: 1; padding: 15px 15px 16px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); {ov}display: flex; flex-direction: column; gap: 11px">{inner}</div>'
            f'</section>'
        )
    sub_h = lambda who, q: f'<div><span style="display: block; {SMALL}; {MUT}">{who}</span><h3 style="margin: 2px 0 0; font-size: 14px; font-weight: 700">{q}</h3></div>'

    # State 1: first choice picked -> nothing about a rule
    s1 = sub_h("Kimi, adding an account", "What may this account do?") + choose(
        "What may this Kimi account do (first choice)",
        purpose(True, "Only what I start and follow", "Chats, and work that you start and watch."),
        purpose(False, "Also by itself", "Agents may also work on it while you are away."),
    )

    # State 2: risk choice picked (at risk: yes) -> one sentence and Read it at Kimi
    s2 = sub_h("Kimi, adding an account", "What may this account do?") + choose(
        "What may this Kimi account do (risk picked)",
        purpose(False, "Only what I start and follow", "Chats, and work that you start and watch."),
        purpose(True, "Also by itself", "Agents may also work on it while you are away.", rule_note(p, "Kimi", True)),
    )

    # State 3: risk choice picked (at risk: unclear) -> says plainly it isn't clear
    s3 = sub_h("Gemini, adding an account", "What may this account do?") + choose(
        "What may this Gemini account do (unclear risk)",
        purpose(False, "Only what I start and follow", "Chats, and work that you start and watch."),
        purpose(True, "Also by itself", "Agents may also work on it while you are away.", rule_note(p, "Google", True, GOOGLE_UNCLEAR)),
    )

    # State 4: later on the account's page, quiet behind the little "i" (closed and open)
    def acct_row(open_tip=False):
        i_btn = info("Works by itself, Kimi", "left: -102px; top: 28px") if open_tip else info("Works by itself, Kimi")
        i_btn = i_btn.replace("max-width: 316px", "max-width: 268px")
        tag = "Open" if open_tip else "Closed"
        pad_b = "68px" if open_tip else "10px"
        pick_btn = f'<button aria-haspopup="listbox" style="{SEC}; height: 28px; padding: 0 8px 0 10px; {SMALL}; font-weight: 500">Also by itself{DOWN(p, 11)}</button>'
        return (
            f'<div style="padding: 9px 12px {pad_b}; border: 1px solid var(--line); border-radius: 9px; background: var(--panel); --ko: var(--panel)">'
            f'<span style="display: block; margin-bottom: 6px; {SMALL}; {MUT}">{tag}</span>'
            f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 8px">'
            f'<span style="display: inline-flex; align-items: center; gap: 2px; font-weight: 600; white-space: nowrap">Works by itself{i_btn}</span>'
            f'{pick_btn}'
            f'</div></div>'
        )
    s4_foot = f'<p style="margin: auto 0 0; {SMALL}; line-height: 1.45; {MUT}">No mark in any list, and no reminder.</p>'
    s4 = sub_h("Kimi, on the account’s page", "After it is saved") + acct_row(False) + acct_row(True) + s4_foot

    four = (
        f'<div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; align-items: stretch">'
        f'{frame_card("1. First choice picked", "Nothing about a rule is shown.", s1)}'
        f'{frame_card("2. Risk picked", "One sentence and a link right under it.", s2)}'
        f'{frame_card("3. Risk picked, unclear", "Says plainly that it isn’t clear.", s3)}'
        f'{frame_card("4. Later, on the account’s page", "Quiet behind the little “i”.", s4, open_overflow=True)}'
        f'</div>'
    )

    # Bottom band: one more with a second line and no rule
    no_rule_left = (
        f'<div style="flex: 0 0 326px; min-width: 0; line-height: 1.5">'
        f'<h2 style="margin: 0; font-size: 16px; font-weight: 700">Not a rule: what a choice means</h2>'
        f'<p style="margin: 5px 0 0; {MUT}; text-wrap: pretty">No account is at risk here, so no company rule appears. What the choice means stands in its own second line.</p>'
        f'</div>'
    )
    moonshot_pick = (
        f'<div style="flex: 1; min-width: 0">'
        f'<span style="display: block; margin-bottom: 7px; {SMALL}; {MUT}">Moonshot key · Which projects may use this key?</span>'
        f'<div role="radiogroup" aria-label="Which projects may use this key" style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">'
        f'{purpose(False, "Public projects only", "Projects that everybody can read anyway.")}'
        f'{purpose(True, "Private projects too", "Moonshot may use what you send to improve its services.")}'
        f'</div></div>'
    )
    meta_pick = (
        f'<div style="flex: 1; min-width: 0">'
        f'<span style="display: block; margin-bottom: 7px; {SMALL}; {MUT}">Muse plan · Contributor mode</span>'
        f'<div role="radiogroup" aria-label="Contributor mode" style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">'
        f'{purpose(False, "Off", "Standard plan use.")}'
        f'{purpose(True, "On", "Meta may train with your prompts, code and files. You get more use of your plan.")}'
        f'</div></div>'
    )
    bottom = (
        f'<section aria-label="Not a rule: what a choice means" style="--ko: var(--card); display: flex; align-items: flex-start; gap: 24px; padding: 18px 20px; border: 1px solid var(--line); border-radius: 12px; background: var(--card)">'
        f'{no_rule_left}<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 14px">{moonshot_pick}{meta_pick}</div>'
        f'</section>'
    )

    head = (
        f'<header style="display: flex; align-items: baseline; justify-content: space-between; gap: 16px">'
        f'<div><h1 style="margin: 0; font-size: 22px; line-height: 1.2; font-weight: 700">A company’s rule</h1>'
        f'<p style="margin: 4px 0 0; font-size: 15px; {MUT}">Shown only where an account is at risk, and only once that choice is picked.</p></div>'
        f'</header>'
    )
    sheet = f'<main style="flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 22px">{head}{four}{bottom}</main>'
    return wrap("A company’s rule: its four states", sheet, p, 1440, 900, "box-sizing: border-box; min-height: 100vh; padding: 34px 32px; display: flex; flex-direction: column", mode=mode)

# ------------------------------------------------ 5. AddWayKimi (both states beside each other)
def kimi_dialog(p, risk_picked):
    ways = f'<div role="radiogroup" aria-label="How this Kimi account is paid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">{way_card(p, True, "Sign in", "Included in your plan.")}{way_card(p, False, "API key", "Always real money, inside your limit.")}</div>'
    money = f'<p style="margin: 0; line-height: 1.48; text-wrap: pretty">Leave Extra Usage off in your Kimi settings. If it is on, Kimi goes on with paid balance when your plan is used up.</p>'
    what = choose(
        "What may this Kimi account do",
        purpose(not risk_picked, "Only what I start and follow", "Chats, and work that you start and watch."),
        purpose(risk_picked, "Also by itself", "Agents may also work on it while you are away.", rule_note(p, "Kimi", risk_picked)),
    )
    may_sec = f'<div><h3 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">What may this account do?</h3>{what}</div>'
    body = f'<div style="padding: 15px 20px 18px; display: flex; flex-direction: column; gap: 14px">{ways}{money}{may_sec}{name_box("Kimi", typing=False, field_id="kimi-risk" if risk_picked else "kimi-first")}</div>'
    return dialog("Add a Kimi account", 660, step_head(p, "Kimi", "Add a Kimi account") + body + way_footer("You can change this at the account later.", "Add and sign in…", "AddWhichSignIn.dc.html"))

def AddWayKimi():
    """Kimi: "Only what I start and follow" picked on the left, and beside it "Also by itself" picked with Kimi's sentence."""
    p = Page()
    col = lambda label, sub, inner: f'<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px"><div style="padding: 0 4px"><h2 style="margin: 0; font-size: 16px; font-weight: 700">{label}</h2><p style="margin: 2px 0 0; {SMALL}; {MUT}">{sub}</p></div>{inner}</section>'
    pair = (
        f'<div style="display: flex; align-items: flex-start; gap: 28px">'
        f'{col("At first", "First choice picked. Nothing about a rule is shown.", kimi_dialog(p, False))}'
        f'{col("After picking “Also by itself”", "One sentence and a link right under it. Nothing is blocked.", kimi_dialog(p, True))}'
        f'</div>'
    )
    return wrap("Adding Kimi: at first, and with “Also by itself” picked", f'<main style="flex: 1; display: flex; flex-direction: column; justify-content: center">{pair}</main>', p, 1440, 900, "box-sizing: border-box; min-height: 100vh; padding: 28px 34px; display: flex; flex-direction: column")

# ------------------------------------------------ 6. AddWayMuse (Contributor mode)
def AddWayMuse():
    """Muse: Contributor mode off or on, with its second line (no company rule)."""
    p = Page()
    ways = f'<div role="radiogroup" aria-label="How this Muse account is paid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">{way_card(p, True, "Sign in", "Included in your plan.")}{way_card(p, False, "API key", "Always real money, inside your limit.")}</div>'
    special = f'<p style="margin: 0; line-height: 1.5; text-wrap: pretty">Muse keeps one sign-in for the whole Mac. When your plan reaches its limit, it waits and costs nothing extra.</p>'
    contrib = choose(
        "Contributor mode",
        purpose(True, "Off", "Standard plan use. Keeps Contributor mode off for every run."),
        purpose(False, "On", "Meta may train with your prompts, code and files. You get more use of your plan."),
    )
    sec = f'<div><h3 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">Contributor mode</h3>{contrib}</div>'
    body = f'<div style="padding: 15px 20px 18px; display: flex; flex-direction: column; gap: 15px">{ways}{special}{sec}{name_box("Muse")}</div>'
    d = dialog("Add a Muse account", 640, step_head(p, "Muse", "Add a Muse account") + body + way_footer("You can change Contributor mode at any time.", "Add and sign in…"))
    return page("Adding Muse: Contributor mode", p, accountpage(p) + veil(d, 148))

# ------------------------------------------------ 7. AddWayGlm (Key of your plan + Codex or Claude Code)
def AddWayGlm():
    """GLM: "Key of your plan" in the place of "Sign in", and Codex or Claude Code under it."""
    p = Page()
    ways = f'<div role="radiogroup" aria-label="How this GLM account is paid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">{way_card(p, True, "Key of your plan", "Included in your GLM plan. Z.ai has no browser sign-in here.")}{way_card(p, False, "API key", "Always real money, inside your limit. A Standard key.")}</div>'
    special = f'<p style="margin: 0; line-height: 1.5; text-wrap: pretty">Make a new key under your plan; keys from before October 16 can also draw from your balance. If you bought a Credits Pack, Z.ai uses it when your plan runs out.</p>'
    progs = choose(
        "Which program runs GLM",
        purpose(True, "Codex", "OpenAI supports other companies’ models here."),
        purpose(False, "Claude Code", "Anthropic doesn’t support this. An update can end it."),
    )
    sec = f'<div><h3 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">Which program runs it?</h3>{progs}</div>'
    body = f'<div style="padding: 15px 20px 18px; display: flex; flex-direction: column; gap: 14px">{ways}{special}{sec}{name_box("GLM, account 2")}</div>'
    d = dialog("Add a GLM account", 640, step_head(p, "GLM", "Add a GLM account") + body + way_footer("You paste the key on the next step.", "Next: the key…"))
    return page("Adding GLM: key of your plan, and Codex or Claude Code", p, accountpage(p) + veil(d, 128))

# ------------------------------------------------ 8. AddWayOpenAi (+ Small)
def AddWayOpenAi(small=False):
    """OpenAI: three ways, with the preview line under Sign in with ChatGPT."""
    p = Page()
    grid_style = "display: flex; flex-direction: column; gap: 7px" if small else "display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px"
    ways = (
        f'<div role="radiogroup" aria-label="How this OpenAI account is paid" style="{grid_style}">'
        f'{way_card(p, False, "Codex", "Included in your plan.", small=small)}'
        f'{way_card(p, True, "Sign in with ChatGPT", "Included in your plan. No Codex needed.", small=small)}'
        f'{way_card(p, False, "API key", "Always real money, inside your limit.", small=small)}'
        f'</div>'
    )
    preview = (
        f'<div style="display: flex; flex-direction: column; gap: {4 if small else 6}px; line-height: 1.48">'
        f'<p style="margin: 0; text-wrap: pretty"><strong>Preview:</strong> it makes no pictures, searches no files and runs no code at OpenAI.</p>'
        f'<p style="margin: 0; {SMALL}; {MUT}; text-wrap: pretty">If you let apps use credits in ChatGPT, this can go on with them when your plan is used up; Nonlinear can’t see that switch.</p>'
        f'</div>'
    )
    body = f'<div style="padding: {"11px 18px 14px" if small else "16px 20px 20px"}; display: flex; flex-direction: column; gap: {11 if small else 16}px">{ways}{preview}{name_box("ChatGPT", wide="280px" if small else "300px", small=small)}</div>'
    d = dialog("Add an OpenAI account", 600 if small else 700, step_head(p, "OpenAI", "Add an OpenAI account", small=small) + body + way_footer("Opens OpenAI’s sign-in page in your browser.", "Continue with ChatGPT", "ChatGptAccount.dc.html", small=small))
    return page("Adding OpenAI: three ways", p, accountpage(p, small) + veil(d, 64 if small else 206, 16 if small else 24), small)

# ------------------------------------------------ 9. ChatGptAccount
def ChatGptAccount():
    """The page of a ChatGPT account: small questions switch, the line about credit, and Manage usage."""
    p = Page()
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
    crumb = f'<div style="display: flex; align-items: center; gap: 9px; margin-bottom: 14px"><a href="Accounts.dc.html" style="{MUT}">AI accounts</a>{step}<h2 style="margin: 0; font-size: 17px; font-weight: 700">ChatGPT</h2></div>'
    more_btn = f'<button aria-label="More about ChatGPT" aria-haspopup="menu" style="flex: none; width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("more", 18)}</button>'
    status_card = (
        f'<section aria-label="Account status" style="--ko: var(--card); display: flex; align-items: flex-start; gap: 14px; padding: 15px 14px 16px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card)">'
        f'<span style="display: flex; padding-top: 2px">{p.st("done", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
        f'<h3 style="margin: 0; font-size: 17px; font-weight: 700">ChatGPT</h3>'
        f'<p style="margin: 2px 0 0">Signed in with ChatGPT · Included in your plan</p>'
        f'<p style="margin: 3px 0 0; {SMALL}; {MUT}">Preview: makes no pictures, searches no files and runs no code at OpenAI.</p>'
        f'</div>{more_btn}</section>'
    )
    def set_row(label, sub, control, first=False):
        return (
            f'<li style="display: flex; align-items: center; gap: 16px; padding: 12px 14px 13px 16px{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<span style="display: block; font-size: 15px; {B}">{label}</span>'
            f'<span style="display: block; {SMALL}; {MUT}; text-wrap: pretty">{sub}</span>'
            f'</span><span style="flex: none">{control}</span></li>'
        )
    small_q = set_row(
        "Nonlinear may ask small questions on this plan",
        "Titles for chats, and which kind of work an issue is. Runs in the background.",
        f'<span style="margin-right: -6px">{flip(False, "Nonlinear may ask small questions on this plan")}</span>',
        first=True,
    )
    works = set_row(
        "What may run on this account",
        "Chats that just talk, and work you start in a project with Codex.",
        rad(p, "What may run on this account", "Only what I start and follow", "Only what I start and follow", "Also by itself"),
    )
    credit_box = (
        f'<section aria-label="What may cost money" style="--ko: var(--well); display: flex; align-items: center; gap: 14px; padding: 14px 16px 15px; border: 1px solid var(--line); border-radius: 10px; background: var(--well)">'
        f'<span style="display: flex; align-self: flex-start; padding-top: 2px; color: var(--acc)">{p.ic("key", 18)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.5">'
        f'<p style="margin: 0; text-wrap: pretty"><strong>What may cost money · Paid credits of this account.</strong> If you let apps use credits in ChatGPT, this can go on with them when your plan is used up. This is real money, also on a plan; Nonlinear can’t see that switch.</p>'
        f'<p style="margin: 5px 0 0; {SMALL}; {MUT}">Each app also has its own share of your week under ChatGPT, Settings, Usage.</p>'
        f'</div>'
        f'<a role="link" tabindex="0" style="{SEC}; flex: none; color: var(--acc)">{p.ic("link", 15)}Manage usage</a>'
        f'</section>'
    )
    more = f'<div style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{fold(p, "More options", 3, "Signing in again, keeping conversations and removing this account. You don’t need these.")}</div>'
    kept = f'<p style="margin: 0 2px; display: flex; align-items: center; gap: 2px; {SMALL}; {MUT}">Signed in on December 15. Your sign-in stays in this Mac’s Keychain{info("Keychain")} and ends if unused for 30 days.</p>'
    inner = crumb + f'<div style="display: flex; flex-direction: column; gap: 14px">{status_card}{card([small_q, works], "What this account may do")}{credit_box}{more}{kept}</div>'
    return page("ChatGPT account settings", p, openrouter.frame(p, column(inner, wide=820, pad=22)))

# ------------------------------------------------ 10. ChatGptFull
CHATS["chatgpt_full"] = ("cloud", "Return policy wording", "GPT-6.3-Astra", "ChatGPT")
def ChatGptFull():
    """A chat on Sign in with ChatGPT when the plan or this app's share is used up."""
    p = Page()
    btn = lambda t, prim=False: f'<button style="{PRIM if prim else SEC}; height: 32px">{t}</button>'
    used_up = halt(
        p, "stats", "--prog",
        "Your plan or this app’s share of it is used up",
        "OpenAI gives the same answer for both, so Nonlinear doesn’t guess which one ran out. What you wrote stays here and hasn’t been sent.",
        btn("Manage usage", True), btn("Go on on a key"), btn("Go on in Codex"),
    )
    codex_note = f'<span style="display: block; margin-top: 8px; {SMALL}; {MUT}">“Go on in Codex” uses the same account. This works only if your plan has something left.</span>'
    used_up = swap(used_up, 'style="display: flex; gap: 11px;', 'style="width: 100%; box-sizing: border-box; display: flex; gap: 12px;')
    used_up = swap(used_up, '</span></span></li>', f'</span>{codex_note}</span></li>')
    items = [
        said(p, "you", "Can you look over our Refunds page and point out anything that sounds stiff?"),
        said(p, "it", "Two lines stand out: “original payment method” is simpler as “original card”, and “subject to owner approval” reads better as “only the owner can approve a full return”. The rest is clear."),
        said(p, "you", "Good. Now turn the Refunds page into three short lines for the order confirmation email."),
        said(p, "it", "Within 14 days of delivery, we refund the full amount to your original card. After 14 days, we offer shop credit unless the item arrived broken. If anything arrived broken, reply with your order number and we pay for return shipping."),
        used_up,
    ]
    foot = f'<span style="font-weight: 600; color: var(--ink)">Using ChatGPT plan</span> · <button style="{LINK}; {SMALL}">Manage usage</button> · Just talks. It can’t open files or run anything.'
    one = chat(p, "chatgpt_full", items, foot, now=True, text="Make the last line warmer, and add that we send a receipt by email.", off=True)
    one = atbox(p, one, "chatgpt_full", "GPT-6.3-Astra", "Medium")
    # Center the single-chat column calmly so lines stay under 80 characters and all edges line up.
    one = swap(one, 'padding: 16px 18px 14px;', 'width: 100%; max-width: 780px; margin: 0 auto; box-sizing: border-box; padding: 20px 24px 16px;')
    one = swap(one, 'padding: 0 14px 12px', 'width: 100%; max-width: 780px; margin: 0 auto; box-sizing: border-box; padding: 0 24px 14px')
    keys_ = ("merino", "chatgpt_full", "wool")
    return page("ChatGPT chat: plan or app share used up", p, sidebar(p, "chats", chats=0) + main(tabs(p, ("chatgpt_full",), "chatgpt_full", states={"-": ""}, keys=keys_) + f'<div style="flex: 1; min-height: 0; display: flex">{one}</div>'))

# ------------------------------------------------ 11. AddWhichProgram (DeepSeek)
def AddWhichProgram():
    """DeepSeek: Codex, Claude Code, and DeepSeek's Harness, each with its second line."""
    p = Page()
    prog_title = lambda name, state: f'{name} <span style="margin-left: 5px; {SMALL}; font-weight: 400; {MUT}; white-space: nowrap">· {state}</span>'
    progs = choose(
        "Which program runs DeepSeek",
        purpose(True, prog_title("Codex", "On this Mac"), "OpenAI supports other companies’ models here."),
        purpose(False, prog_title("Claude Code", "On this Mac"), "Anthropic doesn’t support this. An update can end it."),
        purpose(False, prog_title("DeepSeek’s Harness", "Not on this Mac"), "Preview. It changes often."),
    )
    note = f'<p style="margin: 0; display: flex; align-items: center; gap: 2px; {SMALL}; {MUT}">Every request goes through Nonlinear’s count{info("Nonlinear’s count")} inside your limit.</p>'
    body = f'<div style="padding: 15px 20px 18px; display: flex; flex-direction: column; gap: 14px">{progs}{note}</div>'
    d = dialog("Which program runs DeepSeek?", 600, step_head(p, "DeepSeek", "Which program runs DeepSeek?", "Pick the program that will use your DeepSeek API key.", "Program") + body + way_footer("You can add another account with another program later.", "Next: the key…", "KeyAddPrivate.dc.html", "AddWayOne.dc.html"))
    return page("Choosing a program for DeepSeek", p, accountpage(p) + veil(d, 186))

# ------------------------------------------------ 12. AddWhichSignIn (Kimi)
def AddWhichSignIn():
    """Kimi: "Sign in anew" or "Use the sign-in that is on this Mac", with the key warning beside the second."""
    p = Page()
    warn_line = (
        f'<p style="margin: 7px 0 0; display: flex; align-items: flex-start; gap: 7px; {SMALL}; line-height: 1.45; color: var(--ink); text-wrap: pretty">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("key", 15)}</span>'
        f'<span>If there is a key in Kimi’s own settings, it can be used first, and that is real money. Nonlinear can’t see it.</span></p>'
    )
    ways = choose(
        "Which Kimi sign-in",
        purpose(True, "Sign in anew", "Gives this account a settings folder of its own. Nonlinear knows no paid key is in it."),
        purpose(False, "Use the sign-in that is on this Mac", f'Uses your usual Kimi folder, so Nonlinear also hears a <span style="{MONO}">kimi</span> you type in Terminal yourself.', warn_line),
    )
    body = f'<div style="padding: 15px 20px 19px">{ways}</div>'
    d = dialog("Which Kimi sign-in?", 600, step_head(p, "Kimi", "Which Kimi sign-in?", "Kimi Code is already on this Mac.", "Sign in") + body + way_footer("A settings folder of its own isn’t in your backups.", "Sign in with Kimi…", back_href="AddWayKimi.dc.html"))
    return page("Sign in anew, or use the sign-in on this Mac", p, accountpage(p) + veil(d, 210))

# ------------------------------------------------ 13. AddNotThere (Muse)
def AddNotThere():
    """The program isn't on this Mac: one sentence, a link to the company's own page, no install button of ours."""
    p = Page()
    link_box = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 15px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'{extlink(p, "Open Meta’s page")}'
        f'<span style="{SMALL}; {MUT}; {MONO}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">dev.meta.ai/docs/muse-code</span>'
        f'</div>'
    )
    elsewhere = f'<p style="margin: 0; {SMALL}; {MUT}">Already installed somewhere else? <button style="{LINK}; {SMALL}; margin-left: 4px">Show me the file…</button></p>'
    body = (
        f'<div style="padding: 15px 20px 20px; display: flex; flex-direction: column; gap: 14px">'
        f'<p style="margin: 0; font-size: 15px; line-height: 1.5; text-wrap: pretty">Get Muse Code from Meta’s own page, then press “Look again”.</p>'
        f'{link_box}{elsewhere}</div>'
    )
    d = dialog("Muse Code isn’t on this Mac", 580, step_head(p, "Muse", "Muse Code isn’t on this Mac") + body + way_footer("Nonlinear doesn’t install programs for you.", "Look again"))
    return page("Adding an account when the program isn’t on this Mac", p, accountpage(p) + veil(d, 250))

# ------------------------------------------------ Export rows for build.py (set companies1)
CO = [
 [("AddCompany", "Adding an account: whose AI?", AddCompany, False),
  ("AddCompanyDark", "Adding an account: whose AI?, dark", lambda: AddCompany(mode="Dark"), False),
  ("AddCompanySmall", "Adding an account: whose AI?, small window", lambda: AddCompany(True), True),
  ("AddWay", "Adding an account: Sign in or API key", AddWay, False),
  ("AddWayDark", "Adding an account: Sign in or API key, dark", lambda: AddWay("Dark"), False),
  ("AddWayOne", "Adding DeepSeek: Sign in is unavailable", AddWayOne, False)],
 [("CompanySays", "A company’s rule: its four states", CompanySays, False),
  ("CompanySaysDark", "A company’s rule: its four states, dark", lambda: CompanySays("Dark"), False),
  ("AddWayKimi", "Adding Kimi: at first, and with Also by itself picked", AddWayKimi, False),
  ("AddWayMuse", "Adding Muse: Contributor mode", AddWayMuse, False),
  ("AddWayGlm", "Adding GLM: key of your plan, and Codex or Claude Code", AddWayGlm, False)],
 [("AddWayOpenAi", "Adding OpenAI: three ways", AddWayOpenAi, False),
  ("AddWayOpenAiSmall", "Adding OpenAI: three ways, small window", lambda: AddWayOpenAi(True), True),
  ("ChatGptAccount", "ChatGPT account settings", ChatGptAccount, False),
  ("ChatGptFull", "ChatGPT chat: plan or app share used up", ChatGptFull, False),
  ("AddWhichProgram", "Choosing a program for DeepSeek", AddWhichProgram, False),
  ("AddWhichSignIn", "Sign in anew, or use the sign-in on this Mac", AddWhichSignIn, False),
  ("AddNotThere", "Adding an account when the program isn’t on this Mac", AddNotThere, False)],
]
CO = [[(name, title_, told(draw), small) for name, title_, draw, small in row] for row in CO]

# ================================================ Set companies2: living with several accounts
OPENAI_MOVE_RULE = "ChatGPT can lock out accounts when too many paid ones are used on one computer."
SIGN_IN_RIGHT = "They use a sign-in that another app on this Mac has. With it they can do what you can do there."

def acct_crumb(p, name, small=False):
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
    return f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: {10 if small else 14}px"><a href="AccountsMany.dc.html" style="{MUT}">AI accounts</a>{step}<h2 style="margin: 0; font-size: {16 if small else 17}px; font-weight: 700">{name}</h2></div>'

def acct_more_btn(p, name):
    return f'<button aria-label="More about {name}" aria-haspopup="menu" style="flex: none; width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("more", 18)}</button>'

def acct_frame(p, body, small=False, over=""):
    btn = f'<a href="AddCompany.dc.html" style="{SEC}">{p.ic("plus", 16)}Add an account</a>'
    return sidebar(p, "crew", small) + main(crewhead("accounts", btn, small=small) + body) + over

# ------------------------------------------------ 1. SignsInForYou
def SignsInForYou():
    """The setting at an account with its second line always in sight, and More options open."""
    p = Page()
    status = (
        f'<section aria-label="Account status" style="--ko: var(--card); display: flex; align-items: center; gap: 13px; padding: 12px 14px 13px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card)">'
        f'{p.st("done", 20)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<h3 style="margin: 0; font-size: 16px; font-weight: 700">{ONE}</h3>'
        f'<p style="margin: 1px 0 0; {SMALL}; {MUT}">Signed in with a plan · Used by Merino and Jacob</p>'
        f'</div>{acct_more_btn(p, ONE)}</section>'
    )
    main_choice = (
        f'<li style="padding: 15px 16px 15px">'
        f'<h3 style="margin: 0 0 9px; font-size: 15px; font-weight: 700">If this account gets signed out, may your agents sign in for you?</h3>'
        f'<div>{rad(p, "May your agents sign in for you", "Ask me each time", "Ask me each time", "Yes, without asking", "No, wait for me")}</div>'
        f'<p style="margin: 9px 0 0; line-height: 1.5; max-width: 68ch; text-wrap: pretty">{SIGN_IN_RIGHT}</p>'
        f'<p style="margin: 4px 0 0; {SMALL}; line-height: 1.45; {MUT}">“Yes, without asking” confirms in a small Mac window. Passwords and codes are always typed by you.</p>'
        f'</li>'
    )
    fold_bar = f'<li style="border-top: 1px solid var(--line)">{fold(p, "More options", 2, "Other things and how often it tries. You don’t need these.", open_=True)}</li>'
    other_row = (
        f'<li style="padding: 12px 16px 13px 41px; border-top: 1px solid var(--line)">'
        f'<span style="display: block; margin-bottom: 8px; font-size: 14px; {B}">Also for things that Nonlinear has no way of its own for</span>'
        f'<div>{rad(p, "Also for other things", "Ask me each time", "Ask me each time", "Yes, without asking", "No, wait for me")}</div>'
        f'<p style="margin: 7px 0 0; {SMALL}; line-height: 1.45; {MUT}; max-width: 68ch">Such as fetching one old conversation. Every use is recorded in the history.</p>'
        f'</li>'
    )
    tries_row = (
        f'<li style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 14px; padding: 12px 16px 13px 41px; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; min-width: 220px; line-height: 1.4">'
        f'<span style="display: block; font-size: 14px; {B}">How often it tries if it fails</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Waits a minute between two tries, then waits for you.</span>'
        f'</span>'
        f'{rad(p, "How often it tries", "Once", "Once", "3 times", "Other…", "Until it works")}'
        f'</li>'
    )
    hist_row = (
        f'<li style="display: flex; align-items: center; gap: 11px; padding: 11px 16px 12px">'
        f'{p.av("Merino", 26)}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="display: block"><strong style="{B}">Merino</strong> signed in after your yes</span>'
        f'<span style="display: block; {SMALL}; {MUT}">For NON-14, {ISS[14][2]}</span>'
        f'</span>'
        f'<span style="flex: none; {SMALL}; {MUT}; white-space: nowrap">Yesterday, 4:12 PM</span>'
        f'</li>'
    )
    hist_head = (
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 4px 0 7px">'
        f'<h3 style="margin: 0; font-size: 15px; font-weight: 700">Recent sign-ins</h3>'
        f'<span style="{SMALL}; {MUT}">Who, for what and when</span>'
        f'</div>'
    )
    hist_foot = f'<p style="margin: 8px 2px 0; {SMALL}; line-height: 1.5; {MUT}">The first sign-in after “Yes, without asking” also leaves one line in your Inbox. Nonlinear runs Claude’s own command in this account’s folder; no sign-in is ever copied or shown to an agent.</p>'
    inner = (
        acct_crumb(p, ONE)
        + f'<div style="display: flex; flex-direction: column; gap: 14px">'
        + status
        + card([main_choice, fold_bar, other_row, tries_row], "Signing in for you")
        + f'<div>{hist_head}{card([hist_row], "Recent sign-ins")}{hist_foot}</div>'
        + '</div>'
    )
    return page("May your agents sign in for you?", p, acct_frame(p, column(inner, wide=820, pad=20)))

# ------------------------------------------------ 2–5. Signed-out states in Waiting on you
def signed_out_waits(p, who_sub, when, title_, to_name):
    """Left list of Waiting on you, with this signed-out item selected at the top under From Nonlinear."""
    av = lambda n: p.av(n, 32)
    said_ = lambda t: f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">{t}</span>'
    out = [
        waiting.part("From Nonlinear", [waiting.one(waiting.ours(32), who_sub, when, title_, on=True, to=link(to_name))]),
        waiting.part("To answer", [
            waiting.one(av("Jacob"), "Jacob, NON-15", "8 min", "Should answered questions stay in the inbox for a day?", to=link("WaitingAsk")),
            waiting.one(av("Weld"), "Weld, NON-21", "25 min", "The import failed three times. Keep trying, or hand it over?", to=issue_link(21)),
            waiting.one(av("Romney"), "Romney, NON-9", "1 hr", "Which pencil line do you like: thin or medium?"),
        ]),
        waiting.part("To check", [waiting.one(av("Merino"), "Merino, NON-6", "Yesterday", ISS[6][2], to=link("WaitingCheck"))]),
        waiting.part("Passed on for you", [waiting.one(av("Merino"), "Merino, NON-6", "20 min", "OK to remove 3 finished worktrees?", more=said_("“Yes, remove them.”"), to=link("WaitingSaid"))], False),
        waiting.part("Over", [waiting.one(waiting.ours(32), "Nonlinear", "1:12 PM", "The last backup didn’t work", more=said_("It works again."), over=True)], False),
    ]
    return f'<section aria-label="What waits for you" style="flex: 0 0 390px; box-sizing: border-box; padding: 14px 10px 0; border-right: 1px solid var(--line); overflow: hidden; display: flex; flex-direction: column; gap: 14px">{"".join(out)}</section>'

def signed_out_frame(p, page_title, who_sub, when, list_title, to_name, right, mode="Light", resting=""):
    side = sidebar(p, "waiting").replace('text-align: center">4</span>', 'text-align: center">5</span>', 1)
    if resting:
        side = swap(side, f'>{resting}</span><span style="font-size: 13px; color: var(--mut); ">Working</span>', f'>{resting}</span><span style="font-size: 13px; color: var(--mut); ">Resting</span>')
    head = top("Waiting on you", "5 things, the oldest since yesterday")
    return page(page_title, p, side + main(head + f'<div style="flex: 1; min-height: 0; display: flex">{signed_out_waits(p, who_sub, when, list_title, to_name)}{right}</div>'), mode=mode)

def step_box(*lines):
    one = lambda i, t: f'<li style="display: flex; align-items: flex-start; gap: 10px"><span aria-hidden="true" style="flex: none; width: 20px; height: 20px; margin-top: 1px; display: grid; place-items: center; border-radius: 10px; background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); {SMALL}; {B}">{i}</span><span>{t}</span></li>'
    return f'<ol style="{UL}; max-width: 620px; padding: 13px 16px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well); display: flex; flex-direction: column; gap: 8px; line-height: 1.45">{"".join(one(i + 1, t) for i, t in enumerate(lines))}</ol>'

def SignedOutAsks(mode="Light"):
    """An account is signed out and the setting is Ask me each time."""
    p = Page()
    how = (
        f'<div style="max-width: 620px; padding: 13px 16px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well); line-height: 1.5">'
        f'<p style="margin: 0; text-wrap: pretty">Signing in starts Claude’s own command in this account’s folder and opens Claude’s page in your browser, where you are signed in already.</p>'
        f'<p style="margin: 6px 0 0; {SMALL}; {MUT}">This uses the sign-in your browser already has.</p>'
        f'</div>'
    )
    acts = (
        f'<div style="flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 12px">'
        f'<button style="{PRIM}">Sign in now</button>'
        f'<button style="{SEC}">Not now</button>'
        f'<a href="SignsInForYou.dc.html" style="{LINK}; padding: 0 4px">Change setting for {ONE}</a>'
        f'</div>'
    )
    right = waiting.opened(
        p, False, waiting.ours(52), ONE, f"NON-14, {ISS[14][2]}",
        f"{ONE} is signed out",
        [waiting.body_("Claude confirmed that this account is signed out. Merino’s work on NON-14 is resting until it is signed in again."),
         how, acts,
         waiting.note("Checked with Claude itself before asking you. Your sign-in is never copied or shown to Merino.")],
    )
    return signed_out_frame(p, "Signed out: asks you first", ONE, "2 min", f"{ONE} is signed out", "SignedOutAsks", right, mode=mode, resting="Merino")

def SignedOutWantsYou():
    """The company's page wants a password or one-time code, which Nonlinear never holds."""
    p = Page()
    steps_ = step_box(
        "Claude’s sign-in page opens in your browser.",
        "Type your password and any sign-in code there yourself.",
        "Once Claude confirms it, Merino goes on with NON-14.",
    )
    acts = (
        f'<div style="flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 10px">'
        f'<button style="{PRIM}">{p.ic("link", 15)}Open Claude’s sign-in page</button>'
        f'<button style="{SEC}">Leave it resting</button>'
        f'</div>'
    )
    right = waiting.opened(
        p, False, waiting.ours(52), ONE, f"NON-14, {ISS[14][2]}",
        "Claude wants your password. Sign in here.",
        [waiting.body_("Claude’s sign-in page asked for your password before it will let this account back in. Nonlinear never keeps passwords or sign-in codes, so no setting can type them for you."),
         steps_, acts,
         waiting.note("Even with “Yes, without asking” turned on, passwords and codes are always typed by you.")],
    )
    return signed_out_frame(p, "Signed out: Claude wants your password", ONE, "1 min", "Claude wants your password", "SignedOutWantsYou", right, resting="Merino")

def SignedOutOther():
    """The browser was signed in to another account, so Nonlinear ended the new sign-in right away."""
    p = Page()
    ended = (
        f'<p style="margin: 0; display: flex; align-items: center; gap: 8px; font-weight: 600; color: var(--stuck)">'
        f'{p.ic("blocked", 17)}The new sign-in was ended right away.</p>'
    )
    steps_ = step_box(
        "Switch to the right account on Claude’s page in your browser.",
        "Come back here and press “Try signing in again”.",
    )
    acts = (
        f'<div style="flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 10px">'
        f'<button style="{PRIM}">Try signing in again</button>'
        f'<button style="{SEC}">Leave it resting</button>'
        f'</div>'
    )
    right = waiting.opened(
        p, False, waiting.ours(52), ONE, f"NON-14, {ISS[14][2]}",
        "Your browser is signed in to another account",
        [ended + waiting.body_("Claude told Nonlinear that the sign-in from your browser isn’t the same account that “Claude, account 1” used before. Nonlinear signed that session out again so your accounts and plans don’t mix."),
         steps_, acts,
         waiting.note("Nonlinear doesn’t show or keep any email address or account number from Claude.")],
    )
    return signed_out_frame(p, "Signed out: browser has another account", ONE, "Just now", "Your browser is signed in to another account", "SignedOutOther", right, resting="Merino")

def SignedOutSame():
    """Kimi can't tell who is signed in, so work rests until you confirm, with Go on without my look beside it."""
    p = Page()
    acts = (
        f'<div style="flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 10px">'
        f'<button style="{PRIM}">Yes, go on</button>'
        f'<button style="{SEC}">No, sign out</button>'
        f'</div>'
    )
    without_look = (
        f'<section aria-label="Next time Kimi signs in again" style="max-width: 620px; padding: 14px 16px 15px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 14px">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
        f'<span style="display: block; font-size: 15px; font-weight: 700">Go on without my look</span>'
        f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}; text-wrap: pretty">If your browser had another account, the work goes on there.</span>'
        f'</div>'
        f'<span style="flex: none; margin-right: -6px">{flip(False, "Go on without my look")}</span>'
        f'</div>'
        f'<p style="margin: 8px 0 0; {SMALL}; {MUT}">Off at first for Kimi, Grok and Muse. You can change this at Kimi any time.</p>'
        f'</section>'
    )
    who_meta = f'<span style="{MUT}">NON-35, Compare both sides and list anything missing</span>'
    right = waiting.opened(
        p, False, waiting.ours(52), "Kimi", "",
        "Kimi is signed in again. Is it still the same account?",
        [waiting.body_("Kimi Code has no command that tells other programs who is signed in. Because Nonlinear can’t check it, work on NON-35 rests until you confirm, even with “Yes, without asking” turned on."),
         acts, without_look,
         waiting.note("Until you press “Yes, go on”, Kimi doesn’t start the next step.")],
    )
    right = swap(right, '<div style="font-size: 15px; font-weight: 700">Kimi</div>', f'<div style="font-size: 15px; font-weight: 700">Kimi</div>{who_meta}')
    return signed_out_frame(p, "Signed out: is it still the same account?", "Kimi", "Just now", "Kimi is signed in again. Same account?", "SignedOutSame", right)

# ------------------------------------------------ 6. SignedInNews (the one line of news in Inbox)
def SignedInNews():
    """The first sign-in after Yes, without asking leaves one line of news in Inbox."""
    def signed_in(p):
        what = f"Merino signed in to {ONE} for you"
        dot = '<span role="img" aria-label="New" style="flex: none; width: 8px; height: 8px; border-radius: 4px; background: var(--acc)"></span>'
        row = (
            f'<a href="SignedInNews.dc.html" aria-current="true" style="display: flex; gap: 11px; padding: 6px 12px; border-radius: 9px; background: var(--sel); --ko: var(--sel)">'
            f'<span style="display: flex; padding-top: 1px; color: var(--rev)">{p.ic("key", 17)}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<span style="display: flex; justify-content: space-between; gap: 10px"><span style="font-weight: 600">{what}</span><span style="flex: none; {SMALL}; {MUT}">2:46 PM</span></span>'
            f'<span style="display: flex; align-items: center; justify-content: space-between; gap: 10px; {SMALL}; {MUT}"><span>For NON-14 · First use since you turned it on</span>{dot}</span>'
            f'</span></a>'
        )
        fact = lambda k, v, first=False: (
            f'<div style="display: grid; grid-template-columns: 116px minmax(0, 1fr); gap: 12px; padding: 10px 16px{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<dt style="{SMALL}; {MUT}">{k}</dt><dd style="margin: 0; line-height: 1.45">{v}</dd></div>'
        )
        details = (
            f'<dl style="margin: 0; max-width: 620px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
            f'{fact("Who", "<strong>Merino</strong>", True)}'
            f'{fact("Account", ONE)}'
            f'{fact("For what", f"<a {issue_link(14)} style=\"text-decoration: underline\">NON-14, {ISS[14][2]}</a>")}'
            f'{fact("When", "Today at 2:46 PM")}'
            f'{fact("How", "Ran Claude’s own sign-in command in this account’s folder. Your browser was signed in to the same account.")}'
            f'</dl>'
        )
        body_ = (
            f'<article style="flex: 1; min-width: 0; box-sizing: border-box; padding: 34px 44px; display: flex; flex-direction: column; gap: 20px">'
            f'<div style="display: flex; align-items: center; gap: 15px">{p.av("Merino", 52)}'
            f'<div style="min-width: 0"><h2 style="margin: 0; font-size: 25px; line-height: 1.22; font-weight: 700">{what}</h2>'
            f'<p style="margin: 3px 0 0; {MUT}">Today at 2:46 PM. You chose “Yes, without asking” under <a href="SignsInForYou.dc.html" style="text-decoration: underline">AI accounts</a>.</p></div></div>'
            f'{details}'
            f'<p style="margin: 0; max-width: 62ch; font-size: 15px; line-height: 1.55">This notice comes once, the first time an agent signs in after you allowed it. Every later sign-in goes quietly into the account’s history.</p>'
            f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px"><button style="{SEC}">Turn back to “Ask me each time”</button><a href="SignsInForYou.dc.html" style="{SEC}">Open {ONE}</a></div>'
            f'</article>'
        )
        return row, body_
    return needs_you.Inbox(other=signed_in).replace("<title>Inbox</title>", f"<title>Inbox: Merino signed in to {ONE} for you</title>")

# ------------------------------------------------ 7. AccountChoices (+ Small)
def kimi_choices_body(p, small=False):
    """Shared body of Kimi's quiet account page (used by AccountChoices and behind ChangedMeanwhile)."""
    status = (
        f'<section aria-label="Account status" style="--ko: var(--card); display: flex; align-items: center; gap: 13px; padding: {"10px 12px 11px 14px" if small else "14px 14px 15px 16px"}; border: 1px solid var(--line); border-radius: 10px; background: var(--card)">'
        f'{p.st("done", 19 if small else 20)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<h3 style="margin: 0; font-size: {16 if small else 17}px; font-weight: 700">Kimi</h3>'
        f'<p style="margin: 1px 0 0; {SMALL if small else ""}; {MUT}">Kimi Code · Included in your plan · Signed in on December 15, as far as Nonlinear knows</p>'
        f'</div>{acct_more_btn(p, "Kimi")}</section>'
    )
    money_text = f'<strong>What may cost money · Paid credits of this account.</strong> Leave Extra Usage off in your Kimi settings. If it is on, Kimi goes on with paid balance when your plan is used up. This is real money, also on a plan.'
    money_end = f' {extlink(p, "Kimi settings", icon=False)}' if small else ""
    money_right = "" if small else extlink(p, "Kimi settings")
    money = (
        f'<section aria-label="What may cost money" style="--ko: var(--well); display: flex; align-items: center; gap: 12px; padding: {"9px 13px 10px" if small else "12px 16px 13px"}; border: 1px solid var(--line); border-radius: 10px; background: var(--well)">'
        f'<span style="display: flex; align-self: flex-start; padding-top: 2px; color: var(--acc)">{p.ic("key", 17 if small else 18)}</span>'
        f'<p style="margin: 0; flex: 1; min-width: 0; {SMALL if small else ""}; line-height: 1.45; text-wrap: pretty">{money_text}{money_end}</p>'
        f'{money_right}</section>'
    )
    rpad = 7 if small else 9
    works_row = (
        f'<li style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 14px; padding: {"10px 14px" if small else "13px 16px"}">'
        f'<span style="display: inline-flex; align-items: center; gap: 2px; font-size: {14 if small else 15}px; {B}">Works by itself{info("Works by itself, Kimi")}</span>'
        f'{rad(p, "Works by itself", "Also by itself", "Only what I start and follow", "Also by itself", pad=rpad)}'
        f'</li>'
    )
    sign_rad = rad(p, "If this account gets signed out", "Ask me each time", "Ask me each time", "Yes, without asking", "No, wait for me", pad=rpad)
    if small:
        sign_top = f'<span style="display: block; margin-bottom: 6px; font-size: 14px; {B}">If this account gets signed out</span><div>{sign_rad}</div>'
    else:
        sign_top = f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 14px"><span style="font-size: 15px; {B}">If this account gets signed out</span>{sign_rad}</div>'
    sign_row = (
        f'<li style="padding: {"10px 14px 11px" if small else "13px 16px 14px"}; border-top: 1px solid var(--line)">'
        f'{sign_top}'
        f'<p style="margin: {5 if small else 6}px 0 0; {SMALL}; line-height: 1.45; {MUT}; max-width: 68ch">May your agents sign in for you? {SIGN_IN_RIGHT}</p>'
        f'</li>'
    )
    more_ = fold(p, "More options", 3, "Other things, sign-in tries, conversations. You don’t need these.", pad=14 if small else 16)
    if small: more_ = more_.replace("min-height: 43px", "min-height: 36px")
    more_card = f'<div style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{more_}</div>'
    foot = f'<p style="margin: 0 2px; {SMALL}; {MUT}">This account has a settings folder of its own, so no key from elsewhere is used.</p>'
    inner = acct_crumb(p, "Kimi", small) + f'<div style="display: flex; flex-direction: column; gap: {10 if small else 14}px">{status}{money}{card([works_row, sign_row], "What this account may do")}{more_card}{foot}</div>'
    return column(inner, small, wide=680 if small else 820, pad=12 if small else 20)

def AccountChoices(small=False):
    """The page of one account (Kimi) with all its choices, quiet: Kimi's saved rule sits behind the little i."""
    p = Page()
    return page("Account choices, quiet", p, acct_frame(p, kimi_choices_body(p, small), small), small)

# ------------------------------------------------ 8. AccountMovesItself (before and after)
def move_panel(p, after):
    """One side of AccountMovesItself: OpenAI with two Codex accounts (plus ChatGPT excluded)."""
    first = purpose(not after, "Suggest it, and wait for my yes", "You find the suggestion at that account, here and under Usage and stats.")
    second = purpose(after, "Move them by itself", "Only between accounts that you tick. Your Inbox tells you each time, and you can undo it.", rule_note(p, "OpenAI", after, OPENAI_MOVE_RULE))
    choices = choose("When an OpenAI account is nearly used up", first, second)
    extra = ""
    if after:
        one_acc = lambda name, pct: (
            f'<label style="display: flex; align-items: center; gap: 10px; min-height: 34px">'
            f'{realtick(p, True, name, 17)}'
            f'<span style="flex: 1; font-size: 15px; font-weight: 500">{name}</span>'
            f'<span style="{SMALL}; {MUT}">{pct}% of these 30 days</span>'
            f'</label>'
        )
        extra = (
            f'<fieldset style="margin: 14px 0 0; padding: 0 0 0 16px; border: 0; border-left: 2px solid var(--line)">'
            f'<legend style="float: left; width: 100%; margin-bottom: 4px; padding: 0; font-size: 14px; font-weight: 700">Agents may be moved here</legend>'
            f'<div style="clear: both">{one_acc("Codex", 91)}{one_acc("Codex, account 2", 18)}</div>'
            f'<p style="margin: 4px 0 0; {SMALL}; {MUT}">An account without a tick is left alone.</p>'
            f'</fieldset>'
            f'<p style="margin: 14px 0 0; padding-top: 12px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.5; {MUT}; text-wrap: pretty">'
            f'Codex accounts and keys move by themselves; accounts that signed in with ChatGPT don’t, because OpenAI could shut Nonlinear out for everybody.</p>'
        )
    return (
        f'<div style="--ko: var(--card); padding: 18px 20px 20px; border: 1px solid var(--line); border-radius: 12px; background: var(--card)">'
        f'<h3 style="margin: 0; font-size: 17px; font-weight: 700">When an OpenAI account is nearly used up</h3>'
        f'<p style="margin: 4px 0 14px; {MUT}">That is when {NEARLY}% of one of its limits is used. Every company where you have two accounts has this choice.</p>'
        f'{choices}{extra}</div>'
    )

def AccountMovesItself():
    """Before and after picking Move them by itself, side by side on one sheet."""
    p = Page()
    head = (
        f'<header style="margin-bottom: 20px">'
        f'<h1 style="margin: 0; font-size: 22px; line-height: 1.2; font-weight: 700">Moving agents between accounts</h1>'
        f'<p style="margin: 4px 0 0; font-size: 15px; {MUT}">Shown for any company where you have two accounts. Nothing about a company’s rule appears while “Suggest it” is picked.</p>'
        f'</header>'
    )
    col = lambda label, sub, inner: (
        f'<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px">'
        f'<div style="padding: 0 2px"><h2 style="margin: 0; font-size: 16px; font-weight: 700">{label}</h2>'
        f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">{sub}</p></div>{inner}</section>'
    )
    pair = (
        f'<div style="display: flex; align-items: flex-start; gap: 28px">'
        f'{col("Before, at first", "“Suggest it, and wait for my yes” is picked. No rule is shown.", move_panel(p, False))}'
        f'{col("After picking “Move them by itself”", "One sentence and a link right under it, and you choose which accounts take part.", move_panel(p, True))}'
        f'</div>'
    )
    return wrap("Moving agents between accounts: before and after", f'<main style="flex: 1; display: flex; flex-direction: column; justify-content: center">{head}{pair}</main>', p, 1440, 900, "box-sizing: border-box; min-height: 100vh; padding: 34px 36px; display: flex; flex-direction: column", extra_css=TICKS)

# ------------------------------------------------ 9. AccountLimited
def AccountLimited():
    """A company limited the account, shown in its program's words with addresses and numbers removed."""
    p = Page()
    quote = (
        f'<div style="margin-top: 12px; padding: 11px 14px 12px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<span style="display: block; margin-bottom: 4px; {SMALL}; {MUT}">What Kimi Code answered at 2:18 PM</span>'
        f'<p style="margin: 0; {MONO}; line-height: 1.55">This account has been temporarily restricted for automated usage. Please review our community guidelines or contact support.</p>'
        f'</div>'
    )
    alert = (
        f'<section role="alert" style="--ko: var(--card); display: flex; gap: 14px; padding: 17px 18px 18px; border: 1px solid var(--stuck); border-radius: 10px; background: var(--card)">'
        f'<span style="display: flex; padding-top: 1px">{p.st("stuck", 22)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.5">'
        f'<h3 style="margin: 0; font-size: 17px; font-weight: 700">Kimi says that this account is limited</h3>'
        f'{quote}'
        f'<p style="margin: 11px 0 0; font-size: 15px; max-width: 64ch; text-wrap: pretty">Work on Kimi is paused. Your issues, notes and code are untouched. Any email address or account number was taken out of the message above.</p>'
        f'<div style="display: flex; flex-wrap: wrap; gap: 9px; margin-top: 14px">'
        f'<a role="link" tabindex="0" style="{PRIM}">{p.ic("link", 15)}Open Kimi’s page</a>'
        f'<button style="{SEC}">Check again</button>'
        f'<button style="{SEC}">Move agents to another account…</button>'
        f'</div></div></section>'
    )
    works_row = (
        f'<li style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 14px; padding: 13px 16px">'
        f'<span style="display: inline-flex; align-items: center; gap: 2px; font-size: 15px; {B}">Works by itself{info("Works by itself, Kimi")}</span>'
        f'{rad(p, "Works by itself", "Also by itself", "Only what I start and follow", "Also by itself")}'
        f'</li>'
    )
    note_ = f'<p style="margin: 0 2px; max-width: 68ch; {SMALL}; line-height: 1.5; {MUT}; text-wrap: pretty">You can move agents to another account now, or switch Kimi back to “Only what I start and follow” once the limit ends.</p>'
    inner = acct_crumb(p, "Kimi") + f'<div style="display: flex; flex-direction: column; gap: 16px">{alert}{card([works_row], "Choice for Kimi")}{note_}</div>'
    return page("An account limited by its company", p, acct_frame(p, column(inner, wide=820, pad=22)))

# ------------------------------------------------ 10 & 11. AccountsMany (+ Dark, + Small) and QuietHours (+ Dark)
MANY_NAMES = [ONE, TWO, CODEX, "ChatGPT", "OpenAI, work", GEMINI, GLM, "Kimi", "Grok"]
assert len(MANY_NAMES) == 9
QUIET_PICKED = {ONE, TWO}

def accounts_many_parts(p, small=False):
    """Shared intro, nine-account list, and footer of AI accounts (used by AccountsMany and QuietHours)."""
    face = lambda a: "".join(p.av(n, 24 if small else 26) for n in on(a))
    def row_(mark, name, state_html, sub="", faces="", first=False, href=""):
        pad = "9px 4px 10px 14px" if small else "9px 4px 10px 16px"
        sub_h = f'<span style="display: block; margin-top: 1px; {SMALL}; line-height: 1.38; {MUT}; text-wrap: pretty">{sub}</span>' if sub else ""
        faces_h = f'<span style="display: flex; align-items: center; gap: 4px; flex: none">{faces}</span>' if faces else ""
        body_ = (
            f'<span style="display: flex; align-self: flex-start; padding-top: 2px">{mark}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35">'
            f'<span style="display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 10px">'
            f'<span style="font-size: {14 if small else 15}px; font-weight: 700">{name}</span>'
            f'<span style="{SMALL}">{state_html}</span>'
            f'</span>{sub_h}</span>{faces_h}'
        )
        end = acct_more_btn(p, name)
        tag = f'<a href="{href}"' if href else '<div'
        close_tag = '</a>' if href else '</div>'
        return f'<li style="display: flex; align-items: center; gap: 8px; padding-right: 10px{"" if first else "; border-top: 1px solid var(--line)"}">{tag} style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: {pad}">{body_}{close_tag}{end}</li>'

    ok = f'<span style="{MUT}">Signed in with a plan</span>'
    rows = [
        row_(p.st("done", 18), ONE, ok, faces=face(ONE), first=True, href="SignsInForYou.dc.html"),
        row_(p.st("done", 18), TWO, ok, faces=face(TWO)),
        row_(p.st("done", 18), CODEX, ok, faces=face(CODEX)),
        row_(p.st("done", 18), "ChatGPT", f'<span style="{MUT}">Signed in with ChatGPT · Included in your plan</span>',
             "If you let apps use credits in ChatGPT, this can go on with them when your plan is used up.", href="ChatGptAccount.dc.html"),
        row_(p.ic("key", 18, MUT), "OpenAI, work", f'<span style="{B}">API key</span> <span style="{MUT}">· Always real money</span>',
             "$46.20 of $50 this month · New month on January 1", href="KeyNoLimit.dc.html"),
        row_(p.st("done", 18), GEMINI, ok, faces=face(GEMINI)),
        row_(p.ic("key", 18, MUT), GLM, f'<span style="{MUT}">Uses the key of your GLM plan</span>',
             "If you bought a Credits Pack, Z.ai uses it when your plan is used up.", faces=face(GLM)),
        row_(p.st("done", 18), "Kimi", f'<span style="{MUT}">Signed in on December 15, as far as Nonlinear knows</span>',
             "Leave Extra Usage off in your Kimi settings, or Kimi goes on with paid balance when your plan is used up.", href="AccountChoices.dc.html"),
        row_(p.ic("away", 18, "color: var(--prog)"), "Grok", f'<span style="{B}">Not known</span> <span style="{MUT}">·</span> <span style="{B}; color: var(--prog)">Not tried yet. It may not work.</span>',
             "Grok uses credit that you bought once your week is used up. Leave Auto Top-up off."),
    ]
    intro_ = f'<p style="margin: 0 0 {10 if small else 12}px; font-size: {14 if small else 15}px; line-height: 1.45; text-wrap: pretty">Your agents run on these. You sign in with each program itself. Nonlinear never sees your password.</p>'
    foot = f'<p style="margin: {8 if small else 10}px 2px 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; {SMALL}; {MUT}"><span>Asked a moment ago.</span><button style="{LINK}">Ask again</button><span>· Only checks accounts whose program can answer.</span></p>'
    return intro_ + card(rows, "AI accounts") + foot

def AccountsMany(small=False, mode="Light"):
    """Nine accounts of six companies, with Not known, money lines always visible, one untried program, and zero marks for company rules."""
    p = Page()
    more = f'<div style="margin-top: {18 if small else 12}px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{fold(p, "More options", 3, "Quiet hours, moving between accounts, conversations. You don’t need these.", pad=14 if small else 16)}</div>'
    inner = accounts_many_parts(p, small) + more
    return page("AI accounts: nine accounts of six companies", p, acct_frame(p, column(inner, small, wide=680 if small else 840, pad=12 if small else 18), small) + (thumb(78, 280) if small else ""), small, mode=mode)

def QuietHours(mode="Light"):
    """AI accounts with More options open: optional Quiet hours turned on (from, to, two of nine accounts),
    moving between accounts, and conversations."""
    INFO.setdefault("Quiet hours", QUIET_INFO)
    p = Page()
    time_btn = lambda label, val: f'<button aria-haspopup="menu" aria-label="{label}: {val}" style="{SEC}; height: 30px; padding: 0 9px 0 11px; font-weight: 500">{val}{DOWN(p, 11)}</button>'
    sub_lab = f"font-size: 14px; font-weight: 500; {MUT}"
    times_ctrl = (
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 9px">'
        f'{time_btn("Quiet hours from", "11:00 PM")}'
        f'<span style="{MUT}">to</span>{time_btn("Quiet hours to", "7:00 AM")}'
        f'<span style="{SMALL}; {MUT}">on this Mac</span>{agent_choice(p)}'
        f'</div>'
    )
    def pick_acct(name):
        picked = name in QUIET_PICKED
        return (
            f'<label style="display: flex; align-items: center; gap: 8px; min-height: 26px; min-width: 0">'
            f'{realtick(p, picked, name, 16)}'
            f'<span style="font-size: 14px; font-weight: {600 if picked else 400}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span>'
            f'</label>'
        )
    acct_grid = (
        f'<fieldset style="margin: 8px 0 0; padding: 2px 0 2px 14px; border: 0; border-left: 2px solid var(--line)">'
        f'<legend style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)">Accounts that use quiet hours</legend>'
        f'<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px 14px">'
        f'{"".join(pick_acct(n) for n in MANY_NAMES)}'
        f'</div></fieldset>'
    )
    scope_ctrl = (
        f'<div>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px">'
        f'{rad(p, "Accounts for quiet hours", "Only some", "All accounts", "Only some")}'
        f'<span style="{SMALL}; {MUT}">{len(QUIET_PICKED)} of {len(MANY_NAMES)}</span>'
        f'</div>{acct_grid}</div>'
    )
    goal_row = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 7px 11px; border: 1px solid var(--line); '
        f'border-radius: 8px; background: var(--well); --ko: var(--well)">'
        f'{p.av("Distaff", 20)}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.35">'
        f'<span style="font-size: 14px; font-weight: 600">Move everything out of Linear</span>'
        f'<span style="display: block; {SMALL}; {MUT}">11:00 PM to 7:00 AM · Added at its yes</span></span>'
        f'<button style="{SEC}; height: 26px; padding: 0 9px; {SMALL}">Remove</button></div>'
    )
    controls = (
        f'<div style="margin-top: 10px; display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 10px 12px; align-items: start">'
        f'<span style="{sub_lab}; line-height: 30px">From</span>{times_ctrl}'
        f'<span style="{sub_lab}; line-height: 30px">Accounts</span>{scope_ctrl}'
        f'<span style="{sub_lab}; line-height: 30px">For a goal</span>{goal_row}'
        f'</div>'
    )
    quiet_note = (
        f'<p style="margin: 10px 0 0; {SMALL}; line-height: 1.48; {MUT}; max-width: 76ch; text-wrap: pretty">'
        f'Nothing begins by itself then; work under way finishes, and what you start runs.</p>'
    )
    row_quiet = (
        f'<li style="padding: 12px 16px 13px 41px; border-top: 1px solid var(--line)">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 14px">'
        f'<span style="display: inline-flex; align-items: center; gap: 2px; font-size: 14px; {B}">Quiet hours{info("Quiet hours")}</span>'
        f'{rad(p, "Quiet hours", "On", "Off", "On")}'
        f'</div>'
        f'{controls}{quiet_note}'
        f'</li>'
    )
    row_move = (
        f'<li style="display: flex; align-items: center; gap: 14px; padding: 11px 16px 12px 41px; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="display: block; font-size: 14px; {B}">Moving between accounts</span>'
        f'<span style="display: block; {SMALL}; {MUT}; max-width: 68ch; text-wrap: pretty">When a plan reaches {NEARLY}%, for companies where you have more than one.</span>'
        f'</span>'
        f'<span style="display: inline-flex; align-items: center; gap: 10px; flex: none">'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">Suggest it</span>'
        f'<a href="AccountMovesItself.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Change…</a>'
        f'</span></li>'
    )
    row_conv = (
        f'<li style="display: flex; align-items: center; gap: 14px; padding: 11px 16px 12px 41px; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="display: block; font-size: 14px; {B}">Chats</span>'
        f'<span style="display: block; {SMALL}; {MUT}; max-width: 68ch; text-wrap: pretty">Kept as a copy on this Mac when a conversation ends. 1.2 GB since March.</span>'
        f'</span>'
        f'<span style="display: inline-flex; align-items: center; gap: 10px; flex: none">'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">For good</span>'
        f'<a href="KeepConversations.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Change…</a>'
        f'</span></li>'
    )
    fold_bar = fold(p, "More options", 3, "Quiet hours, moving between accounts, conversations. You don’t need these.", changed(1), open_=True, pad=16)
    more_open = (
        f'<div style="margin-top: 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{fold_bar}<ul aria-label="More options" style="{UL}">{row_quiet}{row_move}{row_conv}</ul></div>'
    )
    inner = accounts_many_parts(p) + more_open
    return page("AI accounts: quiet hours under More options", p, acct_frame(p, column(inner, wide=840, up=249, pad=18)) + thumb(310, 560), extra_css=TICKS, mode=mode)

# ------------------------------------------------ 12. ChangedMeanwhile
def ChangedMeanwhile():
    """Two windows changed the same setting: nothing is saved until you choose Save mine or Leave it."""
    p = Page()
    def box_side(tag, when, val, desc, extra=""):
        return (
            f'<div style="padding: 12px 15px 13px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); line-height: 1.45">'
            f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; {SMALL}; {MUT}">'
            f'<span style="font-weight: 600; color: var(--ink)">{tag}</span><span>{when}</span>'
            f'</div>'
            f'<p style="margin: 5px 0 0; font-size: 15px; font-weight: 700">{val}</p>'
            f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">{desc}</p>'
            f'{extra}</div>'
        )
    compare = (
        f'<div style="display: flex; flex-direction: column; gap: 10px">'
        f'{box_side("There now", "Changed 1 minute ago in another window", "Only what I start and follow", "Chats, and work that you start and watch.")}'
        f'{box_side("What you picked", "Not saved yet", "Also by itself", "Agents may also work on it while you are away.", rule_note(p, "Kimi", True))}'
        f'</div>'
    )
    d = dialog(
        "This setting changed in another window", 540,
        title("This setting changed in another window", "While this window was open, “Works by itself” on Kimi changed. Nothing of yours was saved yet.")
        + f'<div style="padding: 15px 20px 19px">{compare}</div>'
        + footer("Nothing else on Kimi changed.", "Leave it", f'<button style="{PRIM}">Save mine</button>'),
    )
    return page("A setting changed in another window", p, acct_frame(p, kimi_choices_body(p)) + veil(d, 196))

# ------------------------------------------------ 13. HooksMany
def HooksMany():
    """The hooks page with six programs: Claude Code, Codex, Kimi Code, Grok Build, Muse Code, Antigravity."""
    p = Page()
    away = f'<button style="{QUIET}">Take away</button>'
    rows = [
        line(p.st("done"), "Claude Code", says("Works. Last sign 20 seconds ago"),
             because("Claude, account 1 and account 2."), away, first=True),
        line(p.st("progress"), "Codex", says("Works in the app. No hooks in Terminal yet", "--prog"),
             because(f'Terminal has settings of its own, and Codex asks you to approve hooks with <span style="{MONO}">/hooks</span>.'),
             f'<button style="{SEC}">Add hooks…</button>'),
        line(p.st("done"), "Kimi Code", says("Works. Last sign 4 minutes ago"),
             because(f'In <span style="{MONO}">config.toml</span>. Every other line in that file stays untouched.'), away),
        line(p.ic("away", 18, "color: var(--prog)"), "Grok Build", says("Hooks added · Not tried yet", "--prog"),
             because(f'In <span style="{MONO}">hooks/</span>. Scanning of Claude’s hooks is off here so nothing runs twice.'), away),
        line(p.st("todo"), "Muse Code", says("No hooks yet"),
             because(f'Goes into <span style="{MONO}">settings.json</span>.'),
             f'<button style="{SEC}">Add hooks…</button>'),
        line(p.st("todo"), "Antigravity", says("No hooks here"),
             because("Nonlinear hears of it only by its commands and the files it saves."), ""),
    ]
    intro_ = "A hook is a small command that a program runs by itself while an agent works. It tells Nonlinear that the agent is busy, so that nobody else is given its issue."
    foot = "GLM runs inside Claude Code or Codex and uses that program’s hooks. Hooks never block an agent or stop a command."
    body = sidebar(p, "crew") + main(crewhead("hooks") + settings(intro_, rows, foot, False))
    return page("Hooks, with six programs", p, body)

# ------------------------------------------------ 14. AgentRunsOn
def grouped_account_menu(p):
    """The Runs on picker grouped by company once there are more than six accounts."""
    def grp(company, items, first=False):
        top_b = "" if first else "margin-top: 2px; padding-top: 4px; border-top: 1px solid var(--line); "
        head = f'<div style="{top_b}padding-left: 10px; padding-right: 10px; padding-bottom: 1px; {SMALL}; font-weight: 600; {MUT}">{company}</div>'
        rows = []
        for name, sub_html, extra_line, pct, is_at in items:
            bg = "background: var(--sel); --ko: var(--sel)" if is_at else "background: none"
            g = gauge(pct) if pct is not None else ""
            if company == "OpenRouter":
                g, sub_html = f'<span style="{SMALL}; {MUT}">{sub_html}</span>', ""
            extra_h = f'<span style="display: block; {SMALL}; {MUT}; line-height: 1.3">{extra_line}</span>' if extra_line else ""
            rows.append(
                f'<button role="option" aria-selected="{"true" if is_at else "false"}" style="display: block; width: 100%; box-sizing: border-box; padding: 2px 10px 3px; border: 0; border-radius: 7px; text-align: left; {bg}">'
                f'<span style="display: flex; align-items: center; gap: 12px">'
                f'<span style="flex: 1; min-width: 0; line-height: 1.3">'
                f'<span style="display: block; font-size: 14px; font-weight: 600">{name}</span>'
                f'<span style="display: block; {SMALL}; {MUT}">{sub_html}</span>'
                f'</span>{g}</span>{extra_h}</button>'
            )
        return head + "".join(rows)

    key_sub = f'<span style="display: inline-flex; align-items: center; gap: 5px; {WARN}">{p.ic("key", 14)}API key · Always real money, $46.20 of $50</span>'
    codex_sub = f'<span style="{WARN}">Nearly used up:</span> 91% of these 30 days, full again January 9'
    no_hooks = "Nonlinear hears of it only by its commands and the files it saves."
    groups = [
        ("Claude", [
            (ONE, "62% of this week used, full again Tuesday", "", 62, False),
            (TWO, "33% of this week used, full again Tuesday", "", 33, True),
        ]),
        ("OpenAI", [
            (CODEX, codex_sub, "", 91, False),
            ("ChatGPT", "Sign in with ChatGPT · Included in your plan", "", None, False),
            ("OpenAI, work", key_sub, "", None, False),
        ]),
        ("Gemini", [
            (GEMINI, "40% of these 5 hours, full again today at 6:00 PM", no_hooks, 40, False),
        ]),
        ("GLM", [
            (GLM, "GLM doesn’t tell how much is left", "", None, False),
        ]),
        ("Kimi", [
            ("Kimi", "Kimi doesn’t tell how much is left", "", None, False),
        ]),
        ("Grok", [
            ("Grok", "Not tried yet. It may not work.", no_hooks, None, False),
        ]),
    ]
    groups.insert(2, ("OpenRouter", [(openrouter.FEATURED[0], openrouter.formatModelPrice(openrouter.FEATURED[5]), "", None, False)]))
    inner = "".join(grp(c, xs, i == 0) for i, (c, xs) in enumerate(groups))
    foot = f'<p style="display: flex; gap: 6px; margin: 3px 4px 0; padding: 5px 6px 2px; border-top: 1px solid var(--line); {SMALL}; {MUT}">Asked 2 minutes ago. <button style="{LINK}">Ask again</button></p>'
    return f'<div style="{POP}; position: absolute; z-index: 4; right: 0; top: 44px; width: 520px">{openrouter.price_head()}<div role="listbox" tabindex="0" style="max-height: 500px; overflow: auto" aria-label="Runs on, grouped by company">{inner}</div>{foot}</div>'

def AgentRunsOn():
    """Adding an agent: Runs on grouped by company once there are more than six accounts."""
    html = AgentAdd(choosing=grouped_account_menu)
    html = swap(html, "<title>Adding an agent</title>", "<title>Adding an agent: Runs on, grouped by company</title>")
    return swap(html, "padding: 150px 24px 24px", "padding: 18px 24px 24px")

# ------------------------------------------------ 15. UsageNotTold
def UsageNotTold():
    """Usage and stats when programs like Kimi, Grok and GLM don't tell how much is used, while Muse does."""
    p = Page()
    tues = "Tuesday at 7:00 PM"
    l = lambda *a, **k: usage.limit(*a, False, **k)
    def not_told(company, page_label):
        return (
            f'<p style="margin: 0; display: flex; align-items: center; gap: 12px; line-height: 22px">'
            f'<span style="{MUT}">{company} doesn’t tell other programs how much is used.</span>'
            f'{extlink(p, f"Open {page_label}’s page")}</p>'
        )
    def compact_row(name, agents, inner, first=False, single=False):
        return usage.account(p, name, agents, inner, False, first, single).replace("padding: 9px 0", "padding: 5px 0")
    codex_inner = (
        l("30 days", 91, "January 9 at 9:00 AM", warn=True)
        + f'<p style="margin: 0; display: flex; align-items: center; gap: 7px; min-height: 22px"><span style="display: inline-flex; align-items: center; gap: 7px; font-weight: 600; color: var(--stuck)">{p.ic("away", 16)}At this speed it runs out today around 5 PM</span></p>'
    )
    plan_rows = [
        (ONE, ["Merino", "Jacob"], l("This week, all models", 62, tues) + l("5 hours", 35, "today at 4:10 PM"), False),
        (TWO, ["Distaff", "Shetland", "Romney"], l("This week, all models", 33, tues) + l("5 hours", 18, "today at 5:40 PM"), False),
        (CODEX, ["Weld", "Madder"], codex_inner, False),
        (GEMINI, ["Niddy"], l("This week", 22, "Thursday at 9:00 AM") + l("5 hours", 40, "today at 6:00 PM"), False),
        ("Muse", [], l("This week", 14, "Monday at 9:00 AM"), True),
        ("Kimi", [], not_told("Kimi", "Kimi"), True),
        ("Grok", [], not_told("Grok", "Grok"), True),
        (GLM, ["Bobbin"], not_told("GLM", "Z.ai"), True),
    ]
    said_ = "<strong>Codex runs out today around 5 PM.</strong> Claude, Gemini and Muse have room; 3 programs don’t tell."
    ask = f'<span style="{SMALL}; {MUT}">Asked 2 minutes ago. <button style="{LINK}">Ask again</button></span>'
    plans_sec = f'<section aria-label="How full your plans are">{usage.now(p, "away", "--stuck", said_, ask)}<ul style="{UL}; margin-top: 6px">{"".join(compact_row(n, a, i, k == 0, s) for k, (n, a, i, s) in enumerate(plan_rows))}</ul></section>'

    # Tokens by account, with Not counted for Gemini, Muse, Kimi, Grok and GLM
    from accounts_more import TOKENS as ACC_TOKENS
    name_ = lambda t: f'<span style="font-weight: 600">{t}</span>'
    quiet_ = lambda t: f'<span style="display: block; text-align: right; {MUT}">{t}</span>'
    tok_rows = [(name_(a), usage.big(r), usage.big(w), usage.big(c), s) for a, (r, w, c, s) in ACC_TOKENS]
    tok_rows += [(name_(a), quiet_("Not counted")) for a in (GEMINI, "Muse", "Kimi", "Grok", GLM)]
    tok_table = usage.table([("Account", "auto", 0), ("Read", "72px", 1), ("Written", "78px", 1), ("Read again", "96px", 1), ("Sessions", "80px", 1)], tok_rows, 21)
    ways = ["By agent", "By program", "By account", "By model", "By issue"]
    both = (
        f'<div style="display: flex; gap: 36px; margin-top: 6px">'
        f'<div style="flex: 1 1 0; min-width: 0">{usage.tokens(p, 158)}</div>'
        f'<div style="flex: 0 0 590px; min-width: 0">'
        f'<div style="display: flex; justify-content: flex-end; margin-bottom: 5px">{seg(p, "By account", *ways)}</div>'
        f'{tok_table}'
        f'<p style="margin: 4px 0 0; {SMALL}; line-height: 18px; {MUT}">Only Claude and Codex session files are read. Gemini and Muse’s plans are shown above.</p>'
        f'</div></div>'
    )
    tok_sec = f'<section aria-label="Tokens">{usage.head("Tokens", "Pieces of words that your agents on Claude and Codex read and wrote: 16.6 million in 30 days", usage.span(p))}{both}</section>'
    html = usage.screen(p, "plans", plans_sec + tok_sec, False, "Usage and stats: programs that don’t tell")
    return swap(html, "padding: 16px 24px 0; display: flex; flex-direction: column; gap: 22px", "padding: 14px 24px 0; display: flex; flex-direction: column; gap: 15px")

# ------------------------------------------------ Export rows for build.py (set companies2)
CO2 = [
 [("SignsInForYou", "May your agents sign in for you?", SignsInForYou, False),
  ("SignedOutAsks", "Signed out: asks you first", SignedOutAsks, False),
  ("SignedOutAsksDark", "Signed out: asks you first, dark", lambda: SignedOutAsks("Dark"), False),
  ("SignedOutWantsYou", "Signed out: Claude wants your password", SignedOutWantsYou, False),
  ("SignedOutOther", "Signed out: browser has another account", SignedOutOther, False),
  ("SignedOutSame", "Signed out: is it still the same account?", SignedOutSame, False),
  ("SignedInNews", "Inbox: Merino signed in to Claude, account 1 for you", SignedInNews, False)],
 [("AccountChoices", "Account choices, quiet", AccountChoices, False),
  ("AccountChoicesSmall", "Account choices, quiet, small window", lambda: AccountChoices(True), True),
  ("AccountMovesItself", "Moving agents between accounts: before and after", AccountMovesItself, False),
  ("AccountLimited", "An account limited by its company", AccountLimited, False),
  ("AccountsMany", "AI accounts: nine accounts of six companies", AccountsMany, False),
  ("AccountsManyDark", "AI accounts: nine accounts of six companies, dark", lambda: AccountsMany(mode="Dark"), False),
  ("AccountsManySmall", "AI accounts: nine accounts of six companies, small window", lambda: AccountsMany(True), True)],
 [("QuietHours", "AI accounts: quiet hours under More options", QuietHours, False),
  ("QuietHoursDark", "AI accounts: quiet hours under More options, dark", lambda: QuietHours("Dark"), False),
  ("ChangedMeanwhile", "A setting changed in another window", ChangedMeanwhile, False),
  ("HooksMany", "Hooks, with six programs", HooksMany, False),
  ("AgentRunsOn", "Adding an agent: Runs on, grouped by company", AgentRunsOn, False),
  ("UsageNotTold", "Usage and stats: programs that don’t tell", UsageNotTold, False)],
]
CO2 = [[(name, title_, told(draw), small) for name, title_, draw, small in row] for row in CO2]
