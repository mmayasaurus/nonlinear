"""More AI companies, set companies1: adding accounts of nine companies in two steps,
a company's rule in its four states, company-specific choices (Kimi, Muse, GLM, OpenAI),
Sign in with ChatGPT (its account page and when used up), choosing a program for DeepSeek,
choosing a sign-in, and when a program isn't on this Mac."""
from kit import *
import tools  # its texts for the little i are numbered before the ones of this file
import profiles  # and so are those of the profiles
import openrouter  # and of OpenRouter
import places  # and of Places
import finding  # and of Finding
import practice  # and of Practice
import keys  # and of API keys
from accounts import MONO, accountpage, footer
from accounts_more import LINK, swap
from chat_states import halt
from chats import CHATS, SMALL, chat, purpose, ring, said, tabs
from company import choose, companyrule
from daily import DOWN, page
from routing import B, INFO, atbox, card, column, flip, fold, info, radios, told
from screens import MUT
from setup import box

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
        f'<section aria-label="Credits and usage" style="--ko: var(--well); display: flex; align-items: center; gap: 14px; padding: 14px 16px 15px; border: 1px solid var(--line); border-radius: 10px; background: var(--well)">'
        f'<span style="display: flex; align-self: flex-start; padding-top: 2px; color: var(--acc)">{p.ic("key", 18)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.5">'
        f'<p style="margin: 0; text-wrap: pretty"><strong>Credits in ChatGPT.</strong> If you let apps use credits in ChatGPT, this can go on with them when your plan is used up. Nonlinear can’t see that switch.</p>'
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
