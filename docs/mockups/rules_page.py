"""The page Rules (For every agent and For some agents) and Custom instructions
in the model selector (set rules1):
RulePage (+ Small, + Dark), RulePagePick (+ Dark), RulePageFirst, RulePageNew,
RulePageModel, CustomPick, CustomBox (+ Dark), CustomBoxGoes, CustomRunning,
CustomAgent, and CustomPhone."""
import re
from kit import *
import settings_list  # keeps the little i numbering of earlier files in order
import chats
import phone
from accounts import FACES, QUIET, footer, title
from accounts_more import CODEX, LINK, ONE, TWO, swap, thumb
from chats import CHATS, SMALL, UL, chat, merino, purpose, said, tabs
from daily import CARET, DOWN, page, seg
from keys import rad
from rest import saved
from rooms import LEAD
from routing import B, INFO, atbox, card, column, far, flip, fold, info, named, radiogroup, told
from screens import MUT
from settings_list import _fold_row, settings_frame
from setup import box

# Today is in the middle of December (December 18, 2026). No person's first name: "Captain".
RULES_INFO = {
 "How it is kept": (
  "Nonlinear makes sure: checked before work goes on. "
  "Told at the right moment: said when an agent is about to act. "
  "Always in mind: sent with every message. "
  "Agents mostly follow what they are told, but nobody can promise it."
 ),
}
assert all(len(t) <= 240 for t in RULES_INFO.values()), [k for k, t in RULES_INFO.items() if len(t) > 240]

def _told(draw):
    """Add this file's little i entries only while drawing it, so other files keep their IDs."""
    def run():
        INFO.update(RULES_INFO)
        try: return draw()
        finally:
            for k in RULES_INFO: del INFO[k]
    return told(run)

# ------------------------------------------------ Shared data (counts stay consistent across every drawing)
# (rule text, how it is kept, on)
EVERY_RULES = [
 ("At most 400 changed lines in a pull request", "Nonlinear makes sure", True),
 ("Say what you didn’t test", "Told at the right moment", True),
 ("Ask me before you add a package", "Told at the right moment", True),
 ("Explain new words the first time you use them", "Always in mind", True),
 ("Write a short note before changing an older test", "Always in mind", False),
]
EVERY_ON = sum(1 for _, _, on in EVERY_RULES if on)
assert len(EVERY_RULES) == 5 and EVERY_ON == 4

MADDER_RULES = [
 ("Slow down at dates, time zones and short months", "Always in mind", True),
 ("Show a picture before calling a layout change done", "Told at the right moment", True),
 ("Never touch the backup files without asking Captain", "Nonlinear makes sure", True),
]
ASTRA_RULES = [
 ("Answer in full sentences, not lists of single words", "Always in mind", True),
 ("Keep final summaries under 5 lines", "Always in mind", True),
]

EXAMPLES = [
 "Explain new words the first time you use them",
 "Ask me before you add a package",
 "At most 400 changed lines in a pull request",
]

CUSTOM_LINES = (
 "Call me Captain. Keep every answer short and in plain English.<br>"
 "When you suggest two options, say which one you would pick first and why.<br>"
 "Leave out code unless I ask for it."
)
RUNNING_LINES = (
 "Call me Captain. Keep every answer short and in plain English.<br>"
 "Stay inside the claim code for now, and leave the board layout as it is."
)
CORMO_LINES = (
 "Show a picture after every layout change.<br>"
 "Keep buttons on one line and text at least 13 pixels."
)

# ------------------------------------------------ Shared pieces for Rules
def kept_btn(p, how, on=True, small=False):
    """The small clickable label for how Nonlinear keeps a rule."""
    if how == "Nonlinear makes sure":
        ic, c = "seal", "--done" if on else "--mut"
    elif how == "Told at the right moment":
        ic, c = "away", "--mut"
    else:
        ic, c = "comment", "--mut"
    w = "210px" if small else "214px"
    return (
        f'<button aria-haspopup="menu" aria-label="How it is kept: {how}. Change" '
        f'style="flex: none; width: {w}; display: inline-flex; align-items: center; gap: 6px; '
        f'height: 26px; padding: 0 6px; border: 0; border-radius: 6px; background: none; '
        f'{SMALL}; text-align: left; white-space: nowrap; {"" if on and how == "Nonlinear makes sure" else MUT}">'
        f'{p.ic(ic, 15, f"color: var({c})")}'
        f'<span style="flex: 1; min-width: 0; white-space: nowrap">{how}</span>'
        f'{DOWN(p, 10)}</button>'
    )

def rule_row(p, text, how, on, first=False, small=False, extra=""):
    h = 35 if small else 39
    pad = "0 10px 0 13px" if small else "0 12px 0 16px"
    tone = "" if on else f"; {MUT}"
    top_b = "" if first else "; border-top: 1px solid var(--line)"
    inner = (
        f'<span style="flex: 1; min-width: 0; font-weight: 500; line-height: 1.35; '
        f'white-space: nowrap; overflow: hidden; text-overflow: ellipsis{tone}">{text}</span>'
        f'{kept_btn(p, how, on, small)}'
        f'<span style="flex: none; margin-right: -4px">{flip(on, text)}</span>'
    )
    if extra:
        return (
            f'<li style="{top_b.lstrip("; ")}">'
            f'<div style="display: flex; align-items: center; gap: {8 if small else 12}px; '
            f'min-height: {h}px; padding: {pad}">{inner}</div>{extra}</li>'
        )
    return (
        f'<li style="display: flex; align-items: center; gap: {8 if small else 12}px; '
        f'min-height: {h}px; padding: {pad}{top_b}">{inner}</li>'
    )

def top_wish(p, hint="For example: Ask me before you add a package", scope="Every agent", small=False):
    """The single box for adding a rule at the top of Rules, with For: Every agent beside it."""
    h = 40 if small else 44
    pad = "5px 7px 5px 13px" if small else "6px 8px 6px 15px"
    scope_btn = (
        f'<button aria-haspopup="listbox" aria-label="For: {scope}. Change" '
        f'style="flex: none; display: inline-flex; align-items: center; gap: 6px; '
        f'height: {28 if small else 30}px; padding: 0 9px 0 10px; border: 1px solid var(--line); '
        f'border-radius: 7px; background: var(--well); --ko: var(--well); {SMALL}; white-space: nowrap">'
        f'<span style="{MUT}">For:</span><span style="{B}">{scope}</span>{DOWN(p, 11)}</button>'
    )
    return (
        f'<section style="margin-bottom: {12 if small else 16}px">'
        f'<h2 style="margin: 0 0 {5 if small else 7}px; font-size: 15px; font-weight: 700">What should be different?</h2>'
        f'<div style="display: flex; align-items: center; gap: 10px; min-height: {h}px; box-sizing: border-box; '
        f'padding: {pad}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div role="textbox" aria-label="What should be different?" style="flex: 1; min-width: 0; '
        f'font-size: {14 if small else 15}px; line-height: 1.4; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{hint}</div>'
        f'{scope_btn}</div></section>'
    )

def every_section(p, small=False, rules=None, offers=None):
    items = EVERY_RULES if rules is None else rules
    offers = offers or {}
    on_n = sum(1 for _, _, on in items if on)
    head = (
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; '
        f'margin: 0 0 {5 if small else 7}px">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">For every agent '
        f'<span style="font-weight: 400; {SMALL}; {MUT}">{on_n} on</span></h2>'
        f'<span style="display: inline-flex; align-items: center; gap: 2px; '
        f'margin-right: {54 if small else 58}px; {SMALL}; {MUT}">'
        f'{named("How it is kept")}</span></div>'
    )
    rows = [rule_row(p, *r, first=(i == 0), small=small, extra=offers.get(r[0], "")) for i, r in enumerate(items)]
    return f'<section style="margin-bottom: {12 if small else 16}px">{head}{card(rows, "Rules for every agent")}</section>'

def some_picker(p, lead, label, count_str, open_=False, small=False):
    """The dropdown button in For some agents."""
    look = "border: 1.5px solid var(--acc); background: var(--soft); --ko: var(--soft)" if open_ else "border: 1px solid var(--line); background: var(--card); --ko: var(--card)"
    cnt = f'<span style="{SMALL}; {MUT}; font-weight: 400">· {count_str}</span>' if count_str else ""
    return (
        f'<button aria-haspopup="listbox" aria-expanded="{"true" if open_ else "false"}" '
        f'aria-label="For some agents: {label}. Change" '
        f'style="display: inline-flex; align-items: center; gap: 8px; height: {30 if small else 32}px; '
        f'padding: 0 9px 0 10px; {look}; border-radius: 8px; font-weight: 600; white-space: nowrap">'
        f'{lead}<span>{label}</span>{cnt}{DOWN(p, 11)}</button>'
    )

def some_section(p, lead, label, count_str, rules, foot_left, foot_link=None, open_menu="", extra_inside="", small=False):
    """For some agents: section heading, picker dropdown (with optional open menu), rules card, and optional footer/more."""
    picker = f'<span style="position: relative; display: inline-flex">{some_picker(p, lead, label, count_str, bool(open_menu), small)}{open_menu}</span>'
    near = "" if small else f'<span style="{SMALL}; {MUT}">Where two contradict, the nearest counts.</span>'
    head = (
        f'<div style="display: flex; align-items: center; gap: 10px; margin: 0 0 {6 if small else 7}px">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700; white-space: nowrap">For some agents</h2>'
        f'{picker}<span style="flex: 1"></span>{near}</div>'
    )
    rows = [rule_row(p, *r, first=(i == 0), small=small) for i, r in enumerate(rules)]
    if extra_inside:
        rows.append(extra_inside)
    if foot_left or foot_link:
        link_h = f'<a href="{foot_link[1]}" style="{LINK}; {SMALL}">{foot_link[0]}</a>' if foot_link else ""
        rows.append(
            f'<li style="display: flex; align-items: center; justify-content: space-between; gap: 12px; '
            f'min-height: {32 if small else 34}px; padding: 0 {13 if small else 16}px; '
            f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
            f'<span style="{MUT}">{foot_left}</span>{link_h}</li>'
        )
    return f'<section style="margin-bottom: {12 if small else 16}px">{head}{card(rows, f"Rules for {label}")}</section>'

def protects_section(p, small=False):
    """What protects you — compact two-column card so rights stay in sight on the page, never hidden."""
    head = (
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; '
        f'margin: 0 0 {5 if small else 6}px">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700; display: inline-flex; align-items: center; gap: 7px">'
        f'{p.ic("seal", 17, "color: var(--done)")}What protects you</h2>'
        f'<span style="{SMALL}; {MUT}">Nothing here is locked. You can change any of these.</span></div>'
    )
    def cell(name, sub, ctrl, border_l=False):
        bl = "; border-left: 1px solid var(--line)" if border_l else ""
        pad = "8px 11px 8px 13px" if small else "9px 13px 10px 16px"
        return (
            f'<div style="display: flex; align-items: center; gap: 10px; padding: {pad}{bl}">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.32">'
            f'<span style="display: block; font-size: 14px; font-weight: 700">{name}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></span>'
            f'<span style="flex: none">{ctrl}</span></div>'
        )
    row1 = (
        '<li style="display: grid; grid-template-columns: 1fr 1fr">'
        + cell("Who checks an agent’s work", "Now: Another kind of model (issues and pull requests).", f'<a href="WhoChecks.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Proof…</a>')
        + cell("No force on GitHub", "Nothing on GitHub is overwritten by force.", f'<span style="margin-right: -6px">{flip(True, "No force on GitHub")}</span>', True)
        + '</li>'
    )
    row2 = (
        '<li style="display: grid; grid-template-columns: 1fr 1fr; border-top: 1px solid var(--line)">'
        + cell("Also for agents I open myself", "Same rules in Terminal or other apps.", f'<span style="margin-right: -6px">{flip(True, "Also for agents I open myself")}</span>')
        + cell("Automatic reviews", "Pull requests of agents you open start a review.", f'<a href="RepoSyncFull.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Per repository…</a>', True)
        + '</li>'
    )
    foot = (
        f'<li style="display: flex; align-items: center; gap: 12px; min-height: 32px; '
        f'padding: 0 {13 if small else 16}px; border-top: 1px solid var(--line); '
        f'background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="{MUT}">Also protects your work:</span>'
        f'<a href="WhoChecks.dc.html" style="{LINK}; {SMALL}">Proof</a>'
        f'<span aria-hidden="true" style="{MUT}">·</span>'
        f'<a href="ProjectSettings.dc.html" style="{LINK}; {SMALL}">What agents may change</a></li>'
    )
    nums = (
        f'<div style="margin-top: {8 if small else 10}px; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card)">'
        f'{_fold_row(p, "More options", 6, "Agents at once (4), review rounds (3), daily cap (10), plan share (80%), rest at 95%, hanging (10 min).", pad=13 if small else 16, small=True)}</div>'
    )
    return f'<section>{head}{card([row1, row2, foot], "What protects you")}{nums}</section>'

# ------------------------------------------------ 1. RulePage (+ Small, + Dark)
def RulePage(small=False, mode="Light"):
    """The unified page Rules: Wish box, For every agent, For some agents (Madder), What protects you and numbers."""
    p = Page()
    some = some_section(
        p, p.av("Madder", 20), "Madder", "3 rules", MADDER_RULES,
        f"Also hears {EVERY_ON} rules for every agent, 2 for GPT-6.3-Astra, and 1 for Codex.",
        ("What Madder really gets", "InstructionsSeenNow.dc.html"),
        small=small,
    )
    inner = top_wish(p, small=small) + every_section(p, small) + some + protects_section(p, small)
    col = column(inner, small, wide=684 if small else 840, pad=10 if small else 14)
    if small:
        col = col.replace("padding: 16px 24px 0", "padding: 10px 16px 0")
    body = settings_frame(
        p, "crew", "rules", "Rules", col,
        right=saved(p),
        small=small,
        main_thumb=(58, 300) if small else None,
    )
    return page("Crew and accounts: Rules", p, body, small, mode=mode)

# ------------------------------------------------ 2. RulePagePick (+ Dark)
def _scope_dropdown(p):
    """The open For some agents dropdown with search, all 5 groups, rule counts, and More."""
    find = (
        f'<div style="display: flex; align-items: center; gap: 8px; height: 34px; box-sizing: border-box; '
        f'padding: 0 10px; margin-bottom: 4px; border: 1.5px solid var(--acc); border-radius: 7px; '
        f'background: var(--card); --ko: var(--card)">'
        f'{p.ic("search", 15, MUT)}'
        f'<span style="flex: 1; min-width: 0; font-size: 13px; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">'
        f'{CARET}Find an agent, kind of work, model or project</span></div>'
    )
    def grp_h(t, first=False):
        mt = "4px" if first else "7px"
        return f'<div style="padding: {mt} 9px 2px; font-size: 13px; font-weight: 600; {MUT}">{t}</div>'
    def opt(lead, name, sub, n, on=False):
        bg = "background: var(--sel); --ko: var(--sel)" if on else "background: none"
        cnt = f"{n} {'rule' if n == 1 else 'rules'}" if n else "0"
        chk = f'<span style="display: flex; color: var(--acc)">{p.ic("check", 14)}</span>' if on else ""
        sub_h = f' <span style="{SMALL}; {MUT}; font-weight: 400">{sub}</span>' if sub else ""
        return (
            f'<button role="option" aria-selected="{"true" if on else "false"}" '
            f'style="display: flex; align-items: center; gap: 8px; width: 100%; height: 27px; box-sizing: border-box; '
            f'padding: 0 9px; border: 0; border-radius: 6px; text-align: left; {bg}">'
            f'<span style="flex: none; width: 20px; display: flex; justify-content: center">{lead}</span>'
            f'<span style="flex: 1; min-width: 0; font-size: 14px; font-weight: {700 if on else 500}; '
            f'white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}{sub_h}</span>'
            f'<span style="flex: none; {SMALL}; {B if on else MUT}; white-space: nowrap">{cnt}</span>{chk}</button>'
        )
    quiet_more = lambda t: (
        f'<div style="padding: 1px 9px 2px 37px; {SMALL}; {MUT}">{t}</div>'
    )
    rows = (
        grp_h("Your agents", True)
        + opt(p.av("Madder", 19), "Madder", CODEX, 3, on=True)
        + opt(p.av(LEAD, 19), LEAD, "Main agent", 2)
        + opt(p.av("Merino", 19), "Merino", "Claude, account 1", 1)
        + opt(p.av("Shetland", 19), "Shetland", "Claude, account 2", 1)
        + quiet_more("5 other agents · 0 rules")
        + grp_h("Kinds of work")
        + opt(p.ic("list", 15, MUT), "Adversarial review", "", 2)
        + opt(p.ic("docs", 15, MUT), "Write docs", "", 1)
        + quiet_more("7 other kinds of work · 0 rules")
        + grp_h("Models")
        + opt(p.ic("cloud", 15, MUT), "GPT-6.3-Astra", CODEX, 2)
        + opt(p.ic("cloud", 15, MUT), "Opus 5.6", "Claude", 1)
        + grp_h("Companies")
        + opt(p.ic("cloud", 15, MUT), "Codex", "", 1)
        + opt(p.ic("cloud", 15, MUT), "Claude", "", 0)
        + grp_h("Projects")
        + opt(wave("--prog", 15), "Claims and status", "", 2)
        + opt(wave("--rev", 15), "Phone app", "", 1)
    )
    more_row = (
        f'<button aria-expanded="false" style="display: flex; align-items: center; gap: 8px; width: 100%; '
        f'height: 31px; box-sizing: border-box; margin-top: 5px; padding: 4px 9px 0; border: 0; '
        f'border-top: 1px solid var(--line); background: none; text-align: left; {SMALL}">'
        f'<span style="display: flex; {MUT}">{p.ic("chevron", 12)}</span>'
        f'<span style="{B}">More</span>'
        f'<span style="flex: 1; {MUT}">Teams (1 rule), Accounts (0)</span></button>'
    )
    return (
        f'<div role="listbox" aria-label="Choose who these rules are for" '
        f'style="{POP}; position: absolute; z-index: 6; left: 0; top: calc(100% + 5px); width: 396px; '
        f'padding: 8px 8px 7px; box-shadow: 0 16px 42px rgba(10, 14, 20, .24)">'
        f'{find}{rows}{more_row}</div>'
    )

def RulePagePick(mode="Light"):
    """The For some agents dropdown open, with search field, five groups, rule counts, and More."""
    p = Page()
    some = some_section(
        p, p.av("Madder", 20), "Madder", "3 rules", MADDER_RULES,
        f"Also hears {EVERY_ON} rules for every agent, 2 for GPT-6.3-Astra, and 1 for Codex.",
        ("What Madder really gets", "InstructionsSeenNow.dc.html"),
        open_menu=_scope_dropdown(p),
    )
    inner = top_wish(p) + every_section(p) + some + protects_section(p)
    col = column(inner, wide=840, pad=14, up=208)
    body = settings_frame(p, "crew", "rules", "Rules", col, right=saved(p), main_thumb=(110, 420))
    return page("Rules: choosing an agent, kind of work, model, company or project", p, body, mode=mode)

# ------------------------------------------------ 3. RulePageFirst
def RulePageFirst():
    """The page Rules on the first day: nothing written yet, three one-press examples, What protects you in sight."""
    p = Page()
    ex_rows = "".join(
        f'<li style="{"" if i == 0 else "border-top: 1px solid var(--line)"}">'
        f'<button aria-label="Fill in: {t}" style="display: flex; align-items: center; gap: 11px; width: 100%; '
        f'min-height: 41px; box-sizing: border-box; padding: 0 14px 0 15px; border: 0; background: none; text-align: left">'
        f'{p.ic("plus", 15, "color: var(--acc)")}'
        f'<span style="flex: 1; min-width: 0; font-weight: 500">{t}</span>'
        f'<span style="flex: none; {SMALL}; {MUT}">Try this</span></button></li>'
        for i, t in enumerate(EXAMPLES)
    )
    every_empty = (
        f'<section style="margin-bottom: 18px">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 7px">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">For every agent</h2>'
        f'<span style="{SMALL}; {MUT}">Nothing written yet</span></div>'
        f'<div style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<p style="margin: 0; padding: 11px 16px 10px; background: var(--well); --ko: var(--well); '
        f'border-bottom: 1px solid var(--line); {SMALL}; line-height: 1.45; {MUT}">'
        f'Write a rule above, or press one of these examples to start with it.</p>'
        f'<ul aria-label="Examples" style="{UL}">{ex_rows}</ul></div></section>'
    )
    some_empty = (
        f'<section style="margin-bottom: 16px">'
        f'<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 7px">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">For some agents</h2>'
        f'{some_picker(p, p.ic("crew", 16, MUT), "Choose an agent, kind of work or model", "")}</div>'
        f'<div style="padding: 13px 16px; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); line-height: 1.48; {MUT}">'
        f'Rules for one agent, one kind of work, one model or one project stand here once you add them.</div></section>'
    )
    ours = (
        f'<p style="margin: 0 2px 18px; display: flex; align-items: center; gap: 9px; {SMALL}; line-height: 1.5">'
        f'{p.ic("seal", 17, "color: var(--done)")}'
        f'<span><strong>Nonlinear’s own part is always there:</strong> how to claim an issue, hand it over and prove it. '
        f'<button style="{LINK}; {SMALL}; margin-left: 4px">Read it</button></span></p>'
    )
    inner = (
        top_wish(p, hint="Write what you want agents to follow")
        + every_empty + some_empty + ours + protects_section(p)
    )
    body = settings_frame(p, "crew", "rules", "Rules", column(inner, wide=840, pad=16), right=saved(p))
    return page("Rules on the first day", p, body)

# ------------------------------------------------ 4. RulePageNew
def RulePageNew():
    """Writing a new rule for two targets at once (Madder + Adversarial review), with how Nonlinear will keep it."""
    p = Page()
    def chip(lead, name):
        return (
            f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; '
            f'padding: 0 4px 0 8px; border: 1px solid var(--line); border-radius: 7px; '
            f'background: var(--soft); --ko: var(--soft); {SMALL}; font-weight: 600">'
            f'{lead}<span>{name}</span>'
            f'<button aria-label="Remove {name}" style="width: 20px; height: 20px; display: grid; place-items: center; '
            f'padding: 0; border: 0; border-radius: 5px; background: none; {MUT}">{p.ic("close", 12)}</button></span>'
        )
    typed = "Ask Captain before changing any file that handles sign-ins, and say what it changes"
    composer = (
        f'<section style="margin-bottom: 16px">'
        f'<h2 style="margin: 0 0 7px; font-size: 15px; font-weight: 700">What should be different?</h2>'
        f'<div style="border: 1.5px solid var(--acc); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div role="textbox" aria-multiline="true" aria-label="What should be different?" '
        f'style="padding: 12px 15px 10px; font-size: 15px; line-height: 1.5">{typed}{CARET}</div>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 7px; padding: 2px 15px 11px">'
        f'<span style="{SMALL}; {B}; {MUT}">For:</span>'
        f'{chip(p.av("Madder", 18), "Madder")}'
        f'{chip(p.ic("list", 14, MUT), "Adversarial review")}'
        f'<button aria-haspopup="listbox" style="{SEC}; height: 28px; padding: 0 9px; {SMALL}; font-weight: 500">'
        f'{p.ic("plus", 13)}Add another…</button>'
        f'<span style="margin-left: auto; {SMALL}; {MUT}">Shows under both, so you only write it once.</span></div>'
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px 15px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); line-height: 1.45">'
        f'{p.ic("away", 17, "color: var(--acc)")}'
        f'<span style="flex: 1; min-width: 0; font-size: 14px">'
        f'Agents hear this right before they touch a sign-in file, and reviewers look for it.</span>'
        f'<button style="{LINK}; {SMALL}">Why?</button>'
        f'<span aria-hidden="true" style="{MUT}">·</span>'
        f'<button style="{LINK}; {SMALL}">Change how…</button></div>'
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 9px 12px 9px 15px; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; {SMALL}; {MUT}">Counts from the next conversation on.</span>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Cancel</button>'
        f'<button style="{PRIM}; height: 30px; padding: 0 12px; {SMALL}">Add rule</button></div>'
        f'</div></section>'
    )
    some = some_section(
        p, p.av("Madder", 20), "Madder", "3 rules", MADDER_RULES,
        f"Also hears {EVERY_ON} rules for every agent, 2 for GPT-6.3-Astra, and 1 for Codex.",
        ("What Madder really gets", "InstructionsSeenNow.dc.html"),
    )
    inner = composer + every_section(p) + some + protects_section(p)
    body = settings_frame(
        p, "crew", "rules", "Rules",
        column(inner, wide=840, pad=14),
        right=saved(p),
        main_thumb=(66, 460),
    )
    return page("Rules: writing a rule for two at once", p, body)

# ------------------------------------------------ 5. RulePageModel
def RulePageModel():
    """A model picked in For some agents, with More options open: company's own text, three choices, and warning in sight."""
    p = Page()
    choices = radiogroup(
        "What OpenAI tells GPT-6.3-Astra by itself",
        purpose(True, "Add to it", "The model gets OpenAI’s text first, and then your rules."),
        purpose(False, "Revise it", "Take sentences out of theirs, change them, or add some."),
        purpose(False, "Use mine in place of it", "The model gets only Nonlinear’s own part and your rules."),
    ).replace("padding: 11px 12px", "padding: 8px 12px").replace("gap: 8px", "gap: 6px")
    warn = (
        f'<div role="note" style="display: flex; gap: 10px; margin-top: 8px; padding: 8px 12px; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); '
        f'font-size: 13px; line-height: 1.44">'
        f'{p.ic("flag", 17, "flex: none; margin-top: 2px; color: var(--stuck)")}'
        f'<p style="margin: 0; max-width: 74ch; text-wrap: pretty">'
        f'<strong>The second and the third can change how the model behaves, or make it worse.</strong> '
        f'Their text also tells it how to use its tools and to be careful. '
        f'<span style="{MUT}">It never gives an agent more rights: Nonlinear holds what it may touch, not these words.</span></p></div>'
    )
    company_open = (
        f'<li style="border-top: 1px solid var(--line)">'
        f'{fold(p, "More options", 1, "What OpenAI tells GPT-6.3-Astra by itself.", open_=True, pad=16).replace("min-height: 43px", "min-height: 36px")}'
        f'<div style="padding: 2px 16px 12px">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 6px">'
        f'<h3 style="margin: 0; font-size: 14px; font-weight: 700">What OpenAI tells GPT-6.3-Astra by itself</h3>'
        f'<a href="InstructionsRevise.dc.html" style="{LINK}; {SMALL}">Read their text…</a></div>'
        f'{choices}{warn}</div></li>'
    )
    some = some_section(
        p, p.ic("cloud", 17, MUT), "GPT-6.3-Astra", "2 rules", ASTRA_RULES,
        f"Also hears {EVERY_ON} rules for every agent and 1 for Codex.",
        extra_inside=company_open,
    )
    inner = top_wish(p) + every_section(p) + some + protects_section(p)
    body = settings_frame(
        p, "crew", "rules", "Rules",
        column(inner, wide=840, pad=14, up=292),
        right=saved(p),
        main_thumb=(160, 390),
    )
    return page("Rules: a model’s own text under More options", p, body)

# ------------------------------------------------ Shared chat frame for Custom instructions
NEW_CHAT_KEY = "new_conv"

def model_btn(p, model_, effort_, on=False, custom=False):
    """Combined Model and effort button beside the text box; shows a small mark when custom instructions are on."""
    mark = (
        f'<span role="img" aria-label="Custom instructions on" title="Custom instructions on" '
        f'style="display: inline-flex; align-items: center; gap: 4px; color: var(--acc)">'
        f'<span style="width: 6px; height: 6px; border-radius: 3px; background: var(--acc)"></span>'
        f'{p.ic("write", 13)}</span>'
        if custom else ""
    )
    if on:
        look = "border: 1px solid transparent; background: var(--sel); --ko: var(--sel)"
    elif custom:
        look = "border: 1px solid var(--acc); background: var(--soft); --ko: var(--soft)"
    else:
        look = "border: 1px solid var(--line); background: none"
    return (
        f'<button aria-haspopup="dialog" aria-expanded="{"true" if on else "false"}" '
        f'aria-label="Model and effort: {model_}, {effort_}{". Custom instructions are on" if custom else ""}" '
        f'style="flex: none; display: inline-flex; align-items: center; gap: 6px; height: 30px; '
        f'padding: 0 9px; {look}; border-radius: 7px; {SMALL}; white-space: nowrap">'
        f'{mark}<span><span style="{B}">{model_}</span>, {effort_}</span>{DOWN(p, 11)}</button>'
    )

def new_conv_pane(p, selector="", custom=False, open_btn=False):
    """A new conversation pane in Chats, with combined model+effort button beside the text box."""
    CHATS[NEW_CHAT_KEY] = ("cloud", "New conversation", "Opus 5.6", ONE)
    try:
        empty = (
            f'<li style="align-self: center; margin: 112px 0 auto; width: 350px; max-width: 100%; text-align: center; line-height: 1.5">'
            f'<span style="display: inline-flex; width: 46px; height: 46px; border-radius: 12px; '
            f'background: var(--well); align-items: center; justify-content: center; color: var(--acc)">'
            f'{p.ic("comment", 24)}</span>'
            f'<h3 style="margin: 11px 0 4px; font-size: 18px; font-weight: 700">Start a conversation</h3>'
            f'<p style="margin: 0; font-size: 15px; {MUT}; text-wrap: pretty">'
            f'Write below, or drop a file. Pick a model, effort or custom instructions beside the box.</p></li>'
        )
        foot = f"{ONE} · 62% of this week used. Just talks. It can’t open files or run anything."
        c = chat(
            p, NEW_CHAT_KEY, [empty], foot, now=True,
            hint="Write to Opus 5.6", bottom=False, tuning=selector,
        )
        c = swap(c, chats.where(p, NEW_CHAT_KEY), "")
        c, n = re.subn(
            r'<button aria-haspopup="dialog" aria-expanded="\w+" aria-label="Tuning: .*?</button>',
            lambda _: model_btn(p, "Opus 5.6", "High", on=open_btn, custom=custom),
            c,
        )
        assert n == 1
        top_tabs = tabs(p, (NEW_CHAT_KEY,), NEW_CHAT_KEY, keys=("merino", NEW_CHAT_KEY, "wool", "weld"))
        return sidebar(p, "chats", chats=1) + main(top_tabs + f'<div style="flex: 1; min-height: 0; display: flex">{c}</div>')
    finally:
        del CHATS[NEW_CHAT_KEY]

# ------------------------------------------------ 6. CustomPick
def CustomPick():
    """New conversation composer with model selector open: Model, Effort, Custom instructions, one quiet line each."""
    p = Page()
    row_s = "display: flex; align-items: center; gap: 12px; width: 100%; min-height: 44px; box-sizing: border-box; padding: 0 14px"
    r_model = (
        f'<button aria-haspopup="listbox" style="{row_s}; border: 0; background: none; text-align: left">'
        f'<span style="flex: none; {B}">Model</span>'
        f'<span style="flex: 1; min-width: 0; display: flex; align-items: center; justify-content: flex-end; gap: 7px">'
        f'{p.ic("cloud", 15, MUT)}<span style="{B}; white-space: nowrap">Opus 5.6</span>'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">{ONE}</span></span>{far(p)}</button>'
    )
    r_effort = (
        f'<div style="{row_s}; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; {B}">Effort</span>'
        f'{rad(p, "Effort", "High", "Low", "Medium", "High", "Max", pad=9)}</div>'
    )
    r_custom = (
        f'<button aria-haspopup="dialog" style="{row_s}; border: 0; border-top: 1px solid var(--line); '
        f'background: var(--sel); --ko: var(--sel); text-align: left">'
        f'<span style="flex: 1; display: inline-flex; align-items: center; gap: 8px; {B}">'
        f'{p.ic("write", 15, "color: var(--acc)")}Custom instructions</span>'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">Add…</span>{far(p)}</button>'
    )
    foot = (
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; '
        f'padding: 9px 14px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); '
        f'border-radius: 0 0 11px 11px; {SMALL}">'
        f'<span style="{MUT}">Just talk · Can’t open files</span>'
        f'<button style="{LINK}; {SMALL}">Use for new chats</button></div>'
    )
    pop = (
        f'<div role="dialog" aria-label="Model, effort and custom instructions" '
        f'style="--ko: var(--card); position: absolute; z-index: 4; right: 14px; bottom: calc(100% - 4px); '
        f'width: 416px; box-sizing: border-box; border: 1px solid var(--line); border-radius: 12px; '
        f'background: var(--card); box-shadow: 0 16px 40px rgba(10, 14, 20, .22); overflow: hidden">'
        f'{r_model}{r_effort}{r_custom}{foot}</div>'
    )
    return page("New conversation: model, effort and custom instructions", p, new_conv_pane(p, selector=pop, open_btn=True))

# ------------------------------------------------ 7. CustomBox (+ Dark) & 8. CustomBoxGoes
def _hears_bar(p, text, small_pad=False):
    pad = "9px 12px" if small_pad else "10px 14px"
    return (
        f'<div style="display: flex; align-items: center; gap: 9px; padding: {pad}; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); '
        f'{SMALL}; line-height: 1.4">'
        f'{p.ic("seal", 16, "color: var(--done)")}'
        f'<span style="flex: 1; min-width: 0; color: var(--ink)">{text}</span>'
        f'<a href="RulePage.dc.html" style="{LINK}; {SMALL}">Show them</a></div>'
    )

def _goes_menu(p):
    """The open Goes for menu inside CustomBoxGoes."""
    def opt(lead, name, sub, on=False):
        bg = "background: var(--sel); --ko: var(--sel)" if on else "background: none"
        chk = f'<span style="display: flex; color: var(--acc)">{p.ic("check", 15)}</span>' if on else ""
        return (
            f'<button role="option" aria-selected="{"true" if on else "false"}" '
            f'style="display: flex; align-items: center; gap: 10px; width: 100%; min-height: 40px; '
            f'box-sizing: border-box; padding: 5px 10px; border: 0; border-radius: 7px; text-align: left; {bg}">'
            f'<span style="flex: none; width: 20px; display: flex; justify-content: center">{lead}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.3">'
            f'<span style="display: block; font-size: 14px; font-weight: {700 if on else 500}">{name}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{sub}</span></span>{chk}</button>'
        )
    note = (
        f'<div style="margin-top: 5px; padding: 8px 10px 4px; border-top: 1px solid var(--line); '
        f'{SMALL}; line-height: 1.45; {MUT}">'
        f'Anything beyond this conversation will stand on the page '
        f'<a href="RulePage.dc.html" style="{B}; color: var(--acc); text-decoration: underline; text-underline-offset: 2px">Rules</a>, '
        f'where you can change or turn it off later.</div>'
    )
    return (
        f'<div role="listbox" aria-label="Goes for" '
        f'style="{POP}; position: absolute; z-index: 6; left: -68px; top: calc(100% + 6px); width: 392px; '
        f'box-shadow: 0 16px 42px rgba(10, 14, 20, .24)">'
        f'{opt(p.ic("comment", 16, MUT), "This conversation", "Stays only here")}'
        f'{opt(p.ic("cloud", 16, MUT), "Every conversation with Opus 5.6", "Stands on Rules under Opus 5.6", on=True)}'
        f'{opt(p.ic("crew", 16, MUT), "Every agent", "Stands on Rules for every agent")}'
        f'{note}</div>'
    )

def CustomBox(goes_open=False, mode="Light"):
    """The Custom instructions overlay box for a new conversation."""
    p = Page()
    field = (
        f'<div role="textbox" aria-multiline="true" aria-label="Custom instructions" '
        f'style="box-sizing: border-box; min-height: 142px; padding: 12px 15px; '
        f'border: 1.5px solid var(--acc); border-radius: 9px; background: var(--card); --ko: var(--card); '
        f'font-size: 15px; line-height: 1.55">{CUSTOM_LINES}{CARET}</div>'
    )
    chosen = "Every conversation with Opus 5.6" if goes_open else "This conversation"
    ic_ = p.ic("cloud" if goes_open else "comment", 15, MUT)
    btn_look = "border: 1.5px solid var(--acc); background: var(--soft); --ko: var(--soft)" if goes_open else "border: 1px solid var(--line); background: var(--card); --ko: var(--card)"
    goes_btn = (
        f'<span style="position: relative; display: inline-flex">'
        f'<button aria-haspopup="listbox" aria-expanded="{"true" if goes_open else "false"}" '
        f'aria-label="Goes for: {chosen}. Change" '
        f'style="display: inline-flex; align-items: center; gap: 8px; height: 34px; padding: 0 10px 0 11px; '
        f'{btn_look}; border-radius: 8px; font-weight: 600; white-space: nowrap">'
        f'{ic_}<span>{chosen}</span>{DOWN(p, 11)}</button>'
        f'{_goes_menu(p) if goes_open else ""}</span>'
    )
    goes_row = (
        f'<div style="display: flex; align-items: center; gap: 12px">'
        f'<span style="{B}; white-space: nowrap">Goes for</span>{goes_btn}</div>'
    )
    hears = _hears_bar(p, f"Also hears {EVERY_ON} rules for every agent and 1 for Opus 5.6.")
    head = (
        f'<div style="padding: 18px 14px 0 20px; display: flex; align-items: flex-start; gap: 12px">'
        f'<div style="flex: 1; min-width: 0">'
        f'<h2 style="margin: 0; font-size: 19px; line-height: 1.25; font-weight: 700">Custom instructions</h2>'
        f'<p style="margin: 4px 0 0; {SMALL}; {MUT}">Opus 5.6, on {ONE}.</p></div>'
        f'<button aria-label="Close" style="width: 28px; height: 28px; display: grid; place-items: center; '
        f'border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close", 15)}</button></div>'
    )
    body = f'<div style="padding: 15px 20px 18px; display: flex; flex-direction: column; gap: 14px">{field}{goes_row}{hears}</div>'
    left_foot = "" if goes_open else "Counts for this conversation only."
    d = dialog("Custom instructions", 600, head + body + footer(left_foot, "Cancel", f'<button style="{PRIM}">Save</button>'))
    top_y = 136 if goes_open else 170
    name = "Custom instructions: Goes for open" if goes_open else "Custom instructions for a new conversation"
    return page(name, p, new_conv_pane(p) + veil(d, top_y), mode=mode)

# ------------------------------------------------ 9. CustomRunning
def CustomRunning():
    """A conversation that has begun: small mark on the model button, and the box explaining when a change takes hold."""
    p = Page()
    c = merino(p, now=True)
    c = swap(c, chats.where(p, "merino"), "")
    c, n = re.subn(
        r'<button aria-haspopup="dialog" aria-expanded="\w+" aria-label="Tuning: .*?</button>',
        lambda _: model_btn(p, "Opus 5.6", "High", on=False, custom=True),
        c,
    )
    assert n == 1
    under = (
        sidebar(p, "chats", chats=1)
        + main(tabs(p, ("merino",), "merino", keys=("merino", "second", "wool", "weld"))
               + f'<div style="flex: 1; min-height: 0; display: flex">{c}</div>')
    )

    head = (
        f'<div style="padding: 17px 14px 0 20px; display: flex; align-items: flex-start; gap: 12px">'
        f'{p.av("Merino", 34)}'
        f'<div style="flex: 1; min-width: 0">'
        f'<div style="display: flex; align-items: center; gap: 9px">'
        f'<h2 style="margin: 0; font-size: 19px; line-height: 1.25; font-weight: 700">Custom instructions</h2>'
        f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; '
        f'border-radius: 11px; background: var(--soft); --ko: var(--soft); {SMALL}; {B}; color: var(--acc)">'
        f'<span style="width: 6px; height: 6px; border-radius: 3px; background: var(--acc)"></span>On</span></div>'
        f'<p style="margin: 3px 0 0; {SMALL}; {MUT}">Merino · Opus 5.6, on {ONE}.</p></div>'
        f'<button aria-label="Close" style="width: 28px; height: 28px; display: grid; place-items: center; '
        f'border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close", 15)}</button></div>'
    )
    field = (
        f'<div role="textbox" aria-multiline="true" aria-label="Custom instructions" '
        f'style="box-sizing: border-box; min-height: 114px; padding: 11px 14px; '
        f'border: 1.5px solid var(--acc); border-radius: 9px; background: var(--card); --ko: var(--card); '
        f'font-size: 15px; line-height: 1.52">{RUNNING_LINES}{CARET}</div>'
    )
    goes = (
        f'<div style="display: flex; align-items: center; gap: 12px">'
        f'<span style="{B}; white-space: nowrap">Goes for</span>'
        f'<button aria-haspopup="listbox" aria-label="Goes for: This conversation. Change" '
        f'style="{SEC}; height: 34px; padding: 0 10px 0 11px; font-weight: 600">'
        f'{p.ic("comment", 15, MUT)}<span>This conversation</span>{DOWN(p, 11)}</button></div>'
    )
    begun = (
        f'<div role="note" style="display: flex; gap: 10px; padding: 10px 13px; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--soft); --ko: var(--soft); '
        f'font-size: 14px; line-height: 1.48">'
        f'{p.ic("comment", 17, "flex: none; margin-top: 2px; color: var(--acc)")}'
        f'<span><strong>This conversation has already begun.</strong> '
        f'A change is said in front of your next message.</span></div>'
    )
    hears = _hears_bar(p, f"Also hears {EVERY_ON} rules for every agent, 1 for Merino, and 1 for Opus 5.6.", small_pad=True)
    body = f'<div style="padding: 14px 20px 16px; display: flex; flex-direction: column; gap: 12px">{field}{goes}{begun}{hears}</div>'
    foot = footer(
        f'<button style="{QUIET}; height: 28px; padding: 0; {SMALL}">Turn off for this conversation</button>',
        "Cancel",
        f'<button style="{PRIM}">Save</button>',
    )
    d = dialog("Custom instructions", 600, head + body + foot)
    # Placed at top=76 so the chat composer at the bottom (with the marked model button) stays cleanly visible below.
    return page("Custom instructions in a running conversation", p, under + veil(d, 76))

# ------------------------------------------------ 10. CustomAgent
def CustomAgent():
    """Making a new agent: approved form with Model, Effort and Custom instructions, and the overlay box for Cormo."""
    p = Page()
    faces = "".join(
        f'<button aria-label="{n}" aria-pressed="{"true" if n == FACES[0] else "false"}" '
        f'style="padding: 3px; border: 2px solid {"var(--acc)" if n == FACES[0] else "transparent"}; '
        f'border-radius: 15px; background: none; display: flex">{p.av(n, 42)}</button>'
        for n in FACES
    )
    lab = lambda t: f'<span style="display: block; margin-bottom: 5px; font-weight: 600">{t}</span>'
    name_f = box("name", "Name", "Cormo").replace("height: 40px; padding: 9px 13px", "height: 36px; padding: 7px 12px")
    runs_f = (
        f'<div>{lab("Runs on")}'
        f'<button aria-haspopup="listbox" style="display: flex; align-items: center; gap: 9px; width: 100%; '
        f'box-sizing: border-box; height: 36px; padding: 0 12px; border: 1px solid var(--line); '
        f'border-radius: 8px; background: var(--card); --ko: var(--card); font-size: 15px">'
        f'<span style="flex: 1; text-align: left">{ONE}</span>'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">Plan</span>{DOWN(p, 14)}</button></div>'
    )

    # Model, Effort and Custom instructions — same 3-line structure as the model selector
    m_row = (
        f'<li style="display: flex; align-items: center; gap: 12px; min-height: 41px; padding: 0 14px">'
        f'<span style="flex: 1; {B}">Model</span>'
        f'<button aria-haspopup="listbox" style="{SEC}; height: 30px; padding: 0 9px 0 10px; font-weight: 500">'
        f'{p.ic("cloud", 15, MUT)}<span>Opus 5.6</span>{DOWN(p, 11)}</button></li>'
    )
    e_row = (
        f'<li style="display: flex; align-items: center; gap: 12px; min-height: 41px; padding: 0 14px; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; {B}">Effort</span>'
        f'{rad(p, "Effort", "High", "Low", "Medium", "High", "Max", pad=10)}</li>'
    )
    c_row = (
        f'<li style="border-top: 1px solid var(--line); background: var(--sel); --ko: var(--sel)">'
        f'<button aria-haspopup="dialog" aria-expanded="true" style="display: flex; align-items: center; gap: 10px; '
        f'width: 100%; min-height: 41px; box-sizing: border-box; padding: 0 14px; border: 0; background: none; text-align: left">'
        f'{p.ic("write", 15, "color: var(--acc)")}'
        f'<span style="flex: 1; {B}">Custom instructions</span>'
        f'<span style="{SMALL}; {B}; color: var(--acc)">2 lines added</span>{far(p)}</button></li>'
    )
    selector_card = card([m_row, e_row, c_row], "Model, effort and custom instructions")

    good_f = box("good", "Good at", "Layouts and small drawings", "Helps you choose who gets an issue. You can leave it empty.")
    teams_f = (
        f'<div style="display: flex; align-items: center; justify-content: space-between">'
        f'<span style="{B}">May work in</span>{seg(p, "Every team", "Every team", "Only some")}</div>'
    )
    form_acts = (
        f'<div style="display: flex; align-items: center; justify-content: space-between; padding-top: 14px; border-top: 1px solid var(--line)">'
        f'<span style="{SMALL}; {MUT}">You can change all of this later.</span>'
        f'<span style="display: flex; gap: 8px"><button style="{SEC}">Cancel</button>'
        f'<button style="{PRIM}">Add Cormo</button></span></div>'
    )
    form_col = column(
        f'<div style="display: flex; flex-direction: column; gap: 15px">'
        f'<div>{lab("Face")}<div style="display: flex; justify-content: space-between; margin: 0 -4px">{faces}</div></div>'
        f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px">{name_f}{runs_f}</div>'
        f'{selector_card}{good_f}{teams_f}{form_acts}</div>',
        wide=680, pad=18,
    )
    way = f'<a href="CrewList.dc.html" style="font-size: 17px; {MUT}; white-space: nowrap">Who is there</a><span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span><h1 '
    under = settings_frame(p, "crew", "who", "Add an agent", form_col).replace("<h1 ", way, 1)

    # Overlay box for Cormo's custom instructions, placed cleanly below the 3-line Model/Effort/Custom card (y=396)
    d_head = (
        f'<div style="padding: 17px 14px 0 20px; display: flex; align-items: center; gap: 12px">'
        f'{p.av("Cormo", 34)}'
        f'<div style="flex: 1; min-width: 0">'
        f'<h2 style="margin: 0; font-size: 19px; line-height: 1.25; font-weight: 700">Custom instructions for Cormo</h2>'
        f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">Opus 5.6, on {ONE}.</p></div>'
        f'<button aria-label="Close" style="width: 28px; height: 28px; display: grid; place-items: center; '
        f'border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close", 15)}</button></div>'
    )
    d_field = (
        f'<div role="textbox" aria-multiline="true" aria-label="Custom instructions for Cormo" '
        f'style="box-sizing: border-box; min-height: 108px; padding: 11px 14px; '
        f'border: 1.5px solid var(--acc); border-radius: 9px; background: var(--card); --ko: var(--card); '
        f'font-size: 15px; line-height: 1.52">{CORMO_LINES}{CARET}</div>'
    )
    d_goes = (
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'<span style="{B}; white-space: nowrap">Goes for</span>'
        f'<span style="display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 10px 0 7px; '
        f'border: 1px solid var(--line); border-radius: 7px; background: var(--well); --ko: var(--well); font-weight: 600">'
        f'{p.av("Cormo", 20)}Cormo</span>'
        f'<span style="{SMALL}; {MUT}">Stands on Rules under Cormo once Cormo is added.</span></div>'
    )
    d_hears = _hears_bar(p, f"Also hears {EVERY_ON} rules for every agent and 1 for Opus 5.6.", small_pad=True)
    d_body = f'<div style="padding: 13px 20px 16px; display: flex; flex-direction: column; gap: 12px">{d_field}{d_goes}{d_hears}</div>'
    d = dialog("Custom instructions for Cormo", 680, d_head + d_body + footer("You can change these on Rules later.", "Cancel", f'<button style="{PRIM}">Save</button>'))
    # Align the overlay directly beneath the 680 px form column inside <main> (236 px sidebar at left).
    over = veil(d, 386).replace("padding: 386px 24px 24px", "padding: 386px 24px 24px 256px")
    return page("New agent with model, effort and custom instructions", p, under + over)

# ------------------------------------------------ 11. CustomPhone (390 x 844)
def CustomPhone():
    """The Custom instructions box on the phone, 390 wide, as a bottom sheet over a new conversation."""
    p = Page()
    back_bar = phone.back(p, "Chats", "", "PhoneRooms")
    behind = (
        back_bar
        + f'<div style="padding: 8px {phone.PAD}px 0; display: flex; align-items: center; gap: 10px">'
        + f'{p.ic("cloud", 22, MUT)}'
        + f'<span style="font-size: 18px; font-weight: 700">New conversation</span></div>'
    )
    head = (
        f'<div><div style="display: flex; align-items: center; justify-content: space-between; gap: 10px">'
        f'{phone.h2("Custom instructions")}'
        f'<button aria-label="Close" style="{phone.ROUND}; width: 36px; height: 36px; {MUT}">{p.ic("close", 18)}</button></div>'
        f'<p style="margin: 2px 0 0; font-size: 15px; {MUT}">Opus 5.6 · {ONE}</p></div>'
    )
    field = (
        f'<div role="textbox" aria-multiline="true" aria-label="Custom instructions" '
        f'style="box-sizing: border-box; min-height: 186px; padding: 12px 14px; '
        f'border: 1.5px solid var(--acc); border-radius: 12px; background: var(--panel); --ko: var(--panel); '
        f'font-size: 16px; line-height: 1.5">{CUSTOM_LINES}{CARET}</div>'
    )
    goes = (
        f'<button aria-haspopup="listbox" aria-label="Goes for: This conversation. Change" '
        f'style="display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; '
        f'min-height: 50px; box-sizing: border-box; padding: 0 14px; border: 1px solid var(--line); '
        f'border-radius: 12px; background: var(--panel); --ko: var(--panel); text-align: left">'
        f'<span style="font-size: 16px; font-weight: 700">Goes for</span>'
        f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 16px; font-weight: 600; color: var(--acc)">'
        f'This conversation{DOWN(p, 14)}</span></button>'
    )
    hears = (
        f'<div style="display: flex; align-items: flex-start; gap: 10px; padding: 12px 14px; '
        f'border: 1px solid var(--line); border-radius: 12px; background: var(--well); --ko: var(--well); '
        f'font-size: 15px; line-height: 1.45">'
        f'{p.ic("seal", 19, "margin-top: 2px; color: var(--done)")}'
        f'<div style="flex: 1; min-width: 0">'
        f'<span>Also hears {EVERY_ON} rules for every agent and 1 for Opus 5.6.</span>'
        f'<span style="display: block; margin-top: 4px"><button style="{LINK}; font-size: 15px">Show them</button></span>'
        f'</div></div>'
    )
    note = phone.small("Counts for this conversation only. Anything beyond it stands on Rules.")
    acts = (
        f'<div style="margin-top: auto; display: grid; grid-template-columns: 1fr 1.35fr; gap: 10px">'
        f'<button style="{phone.OTHER_}">Cancel</button>'
        f'<button style="{phone.YES}">Save</button></div>'
    )
    over = phone.sheet(p, "Custom instructions", head + field + goes + hears + note + acts, top=142)
    return phone.screen("custom instructions", p, behind + over, time="2:47")

# ------------------------------------------------ Export rows for build.py (set rules1)
RP = [
 [
  ("RulePage", "Rules: For every agent and For some agents", RulePage, False),
  ("RulePagePick", "Rules: choosing an agent, kind of work, model, company or project", RulePagePick, False),
  ("RulePageFirst", "Rules on the first day", RulePageFirst, False),
  ("RulePageNew", "Rules: writing a rule for two at once", RulePageNew, False),
  ("RulePageModel", "Rules: a model’s own text under More options", RulePageModel, False),
  ("RulePageSmall", "Rules, smallest window", lambda: RulePage(True), True),
  ("RulePageDark", "Rules, dark", lambda: RulePage(mode="Dark"), False),
  ("RulePagePickDark", "Rules: dropdown open, dark", lambda: RulePagePick("Dark"), False),
 ],
 [
  ("CustomPick", "New conversation: model, effort and custom instructions", CustomPick, False),
  ("CustomBox", "Custom instructions for a new conversation", CustomBox, False),
  ("CustomBoxGoes", "Custom instructions: Goes for open", lambda: CustomBox(goes_open=True), False),
  ("CustomRunning", "Custom instructions in a running conversation", CustomRunning, False),
  ("CustomAgent", "New agent with model, effort and custom instructions", CustomAgent, False),
  ("CustomBoxDark", "Custom instructions, dark", lambda: CustomBox(mode="Dark"), False),
 ],
 [
  ("CustomPhone", "Phone: custom instructions", CustomPhone, phone.SIZE),
 ],
]
RP = [[(name, title_, _told(newest(draw)), small) for name, title_, draw, small in r] for r in RP]
