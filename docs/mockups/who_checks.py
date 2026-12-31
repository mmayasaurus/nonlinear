"""Set one2: one window for each thing — new screens not shown elsewhere:
- WhoChecks (+ Dark, + Small): Team settings > Proof with the single setting
  "Who checks an agent's work" (all four choices: Another kind of model, Any other agent,
  Only me, Nobody), "Something else for pull requests", differences for a project,
  a type of work, and a type in a project (the nearest counts), and folded "Before a card moves".
- AccountMoney (+ Dark, + Small): AI accounts > Claude, account 1 with the single
  "What may cost money" part ("Paid credits of this account", "Paid fast modes",
  and "Also my Anthropic profiles on this Mac"), all off at first and always in sight.
- InboxSuggested (+ Dark, + Small): Inbox with the filter "Suggested" listing what agents
  suggest across rules, pages and issues, all with the same look and three answers
  ("Take it", "Change it", "Leave it").
Today is Friday, December 18, 2026."""
from kit import *
import automations  # keeps earlier tooltip numbering stable
from accounts import QUIET
from accounts_more import LINK, ONE
from chats import SMALL, UL
from companies import acct_crumb, acct_more_btn, rad
from daily import page
from gets_there import pill
from issue import act
from needs_you import BEFORE, LOOK, news
from planning import suggestion
from routing import B, INFO, card, column, flip, fold, told
from screens import H2, MUT, top
from settings_list import _fold_row, settings_frame
from teams import dot

ONE2_INFO = {}
assert all(len(t) <= 240 for t in ONE2_INFO.values())


def _told(draw):
    """Scoped tooltip wrapper so earlier files' little-i numbering never shifts."""
    def run():
        before = dict(INFO)
        INFO.update(ONE2_INFO)
        try:
            return draw()
        finally:
            INFO.clear()
            INFO.update(before)
    return told(run)


# ================================================================
# 1. WhoChecks (+ Dark, + Small)
# ================================================================

def WhoChecks(small=False, mode="Light"):
    """Team settings > Proof: Who checks an agent's work with its four choices,
    Something else for pull requests, per-project and per-type-of-work differences,
    and folded Before a card moves."""
    p = Page()
    proof = proof_body(p, small)
    body = sidebar(p, "team", small) + main(proof)
    return page("Proof: Who checks an agent’s work", p, body, small, mode=mode)


def proof_body(p, small, review_row=""):
    intro_ = (
        f'<p style="margin: 0 0 {8 if small else 12}px; font-size: {13 if small else 14}px; '
        f'line-height: 1.44; max-width: 76ch; {MUT}; text-wrap: pretty">'
        f'Who checks finished issues (at “Another agent”) and pull requests. '
        f'A project or type of work can differ, and the nearest counts.</p>'
    )

    # Card 1: Team setting (Nonlinear) — all four choices + Something else for pull requests
    pad_c = "9px 13px 10px" if small else "13px 16px 14px"
    r_pad = 7 if small else 10
    pr_pad = 6 if small else 8
    team_head = (
        f'<li style="padding: {pad_c}">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: {6 if small else 8}px">'
        f'<span style="font-size: {14 if small else 15}px; font-weight: 700">Who checks an agent’s work</span>'
        f'<span style="{SMALL}; {MUT}">Whole team · Nonlinear</span></div>'
        f'<div>{rad(p, "Who checks an agent’s work", "Another kind of model", "Another kind of model", "Any other agent", "Only me", "Nobody", pad=r_pad)}</div>'
        f'<p style="margin: {5 if small else 7}px 0 0; {SMALL}; line-height: 1.42; {MUT}">'
        f'At first: Another kind of model (if none is on shift, any other agent). '
        f'With “Nobody”, “Done” only means that an agent said so.</p>'
        f'</li>'
    )
    pr_row = (
        f'<li style="padding: {pad_c}; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: {5 if small else 7}px">'
        f'<span style="font-size: 14px; font-weight: 700">Something else for pull requests</span>'
        f'<span style="{SMALL}; {MUT}">At first: The same as finished issues</span></div>'
        f'<div>{rad(p, "Something else for pull requests", "The same", "The same", "Another kind of model", "Any other agent", "Only me", "Nobody", pad=pr_pad)}</div>'
        f'</li>'
    )
    team_card = card([team_head, review_row or pr_row], "Who checks an agent’s work for Nonlinear")

    # Card 2: Differences by project, type of work, and type in a project (the nearest counts)
    diff_head = (
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: {10 if small else 16}px 0 {5 if small else 7}px">'
        f'<div><h2 style="margin: 0; font-size: {14 if small else 15}px; font-weight: 700">Different for a project or type of work</h2>'
        f'{"" if small else f"<span style=\"{SMALL}; {MUT}\">Nearest counts: type in this project → project → type in Nonlinear → Nonlinear.</span>"}'
        f'</div>'
        f'<button style="{SEC}; height: {26 if small else 28}px; padding: 0 10px; {SMALL}">{p.ic("plus", 14)}Add difference…</button></div>'
    )

    cols = (
        "display: grid; grid-template-columns: minmax(0, 1.25fr) 120px 145px 62px; align-items: center; gap: 10px"
        if small else
        "display: grid; grid-template-columns: minmax(0, 1.35fr) 172px 190px 72px; align-items: center; gap: 12px"
    )
    tbl_hdr = (
        f'<li style="{cols}; min-height: {26 if small else 30}px; padding: 0 {13 if small else 16}px; '
        f'background: var(--well); --ko: var(--well); {SMALL}; font-weight: 600; {MUT}">'
        f'<span>Where</span><span>Finished issues</span><span>Pull requests</span><span></span></li>'
    )

    def diff_row(lead_ic, name, scope_t, issues_v, pulls_v, warn_line=""):
        warn_h = (
            f'<span style="display: block; margin-top: 1px; {SMALL}; font-weight: 600; color: var(--prog)">{warn_line}</span>'
            if warn_line else ""
        )
        p_col = "color: var(--prog); font-weight: 700" if pulls_v == "Nobody" else MUT if pulls_v == "The same" else "font-weight: 600"
        return (
            f'<li style="{cols}; padding: {"6px 13px" if small else "10px 16px"}; border-top: 1px solid var(--line)">'
            f'<span style="display: flex; align-items: flex-start; gap: 9px; min-width: 0">'
            f'<span style="display: flex; padding-top: 2px">{lead_ic}</span>'
            f'<span style="min-width: 0; line-height: 1.32">'
            f'<span style="display: block; font-size: {13 if small else 14}px; font-weight: 700">{name}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{scope_t}</span>{warn_h}</span></span>'
            f'<span style="font-size: {13 if small else 14}px; font-weight: 600; white-space: nowrap">{issues_v}</span>'
            f'<span style="font-size: {13 if small else 14}px; {p_col}; white-space: nowrap">{pulls_v}</span>'
            f'<span style="display: flex; justify-content: flex-end">'
            f'<button style="{SEC}; height: {24 if small else 28}px; padding: 0 9px; {SMALL}">Change</button></span></li>'
        )

    diff_rows = [
        tbl_hdr,
        diff_row(
            wave("--rev", 16), "Phone app", "Project · Different from Nonlinear",
            "Only me", "The same",
        ),
        diff_row(
            p.ic("docs", 16, MUT), "Docs", "Type of work · All projects",
            "Any other agent", "Nobody",
            "Pull requests then go without a check." if not small else "Pull requests go without a check.",
        ),
        diff_row(
            wave("--prog", 16), "Bugs in Claims and status", "Type in a project · Nearest",
            "Only me", "Another kind of model",
        ),
    ]
    diff_card = card(diff_rows, "Differences by project or type of work")

    # Folded More options: Proof levels and Before a card moves
    more_says = (
        "Proof levels by type of work, and Before a card moves."
        if small else
        "Proof levels by type of work, required before moving, and branch checks."
    )
    if review_row:
        more_says = "Review filters, proof levels and checks before a card moves."
    more_card = (
        f'<div style="margin-top: {9 if small else 14}px; border: 1px solid var(--line); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card)">'
        f'{_fold_row(p, "More options", 5 if review_row else 3, more_says, pad=13 if small else 16, small=small)}</div>'
    )

    inner = intro_ + team_card + diff_head + diff_card + more_card
    col_ = column(inner, small, wide=690 if small else 860, pad=10 if small else 18)
    if small:
        col_ = col_.replace("padding: 16px 24px 0", "padding: 8px 16px 0")
    tabs = [
        ("general", "General", "TeamGeneral.dc.html"),
        ("statuses", "Statuses", "TeamStatuses.dc.html"),
        ("labels", "Labels", "TeamLabels.dc.html"),
        ("proof", "Proof", "TeamProof.dc.html"),
        ("github", "GitHub", "TeamGitHub.dc.html"),
    ]
    right = f'<a href="TeamProofChecks.dc.html" style="{SEC}; height: {28 if small else 30}px; padding: 0 10px; {SMALL}">Proof levels</a>'
    head_ = pagehead("Settings of Nonlinear", "proof", tabs, right)
    if small:
        head_ = head_.replace("gap: 18px; min-height", "gap: 10px; min-height").replace("padding: 0 11px", "padding: 0 8px")
    return head_ + col_


# ================================================================
# 2. AccountMoney (+ Dark, + Small)
# ================================================================

def AccountMoney(small=False, mode="Light"):
    """AI accounts > Claude, account 1: the single part What may cost money
    (Paid credits of this account, Paid fast modes, and Anthropic profiles), always in sight even while off."""
    p = Page()
    status = (
        f'<section aria-label="Account status" style="--ko: var(--card); display: flex; align-items: center; gap: 12px; '
        f'padding: {"9px 12px 10px 14px" if small else "12px 14px 13px 16px"}; border: 1px solid var(--line); border-radius: 10px; background: var(--card)">'
        f'{p.st("done", 19 if small else 20)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<h3 style="margin: 0; font-size: {15 if small else 16}px; font-weight: 700">{ONE}</h3>'
        f'<p style="margin: 1px 0 0; {SMALL}; {MUT}">Signed in with a plan · 62% of this week used · Merino and Jacob</p>'
        f'</div>{acct_more_btn(p, ONE)}</section>'
    )

    pad_r = "9px 14px" if small else "13px 16px"
    money_head = (
        f'<li style="display: flex; align-items: center; gap: 9px; padding: {"8px 14px" if small else "11px 16px"}; '
        f'background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; color: var(--acc)">{p.ic("key", 17)}</span>'
        f'<h3 style="margin: 0; font-size: {14 if small else 15}px; font-weight: 700">What may cost money</h3>'
        f'<span style="{SMALL}; {MUT}">Off at first. This is real money, also on a plan.</span></li>'
    )
    paid_credits = (
        f'<li style="padding: {pad_r}; border-top: 1px solid var(--line)">'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px">'
        f'<div style="flex: 1; min-width: 210px; line-height: 1.38">'
        f'<strong style="font-size: {14 if small else 15}px">Paid credits of this account</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Go on with Claude’s usage credits when your plan is used up.</span></div>'
        f'<span style="flex: none">{rad(p, "Paid credits of this account", "Never", "Never", "Ask me each time", "Yes", pad=7 if small else 9)}</span></div></li>'
    )
    paid_fast = (
        f'<li style="padding: {pad_r}; border-top: 1px solid var(--line)">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<strong style="font-size: {14 if small else 15}px">Paid fast modes</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Claude’s fast mode costs extra money even while your plan still has room. Unavailable in chats while off.</span></div>'
        f'<span style="flex: none; margin-right: -6px">{flip(False, "Paid fast modes")}</span></div></li>'
    )
    profiles = (
        f'<li style="padding: {pad_r}; border-top: 1px solid var(--line)">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<strong style="font-size: {14 if small else 15}px">Also my Anthropic profiles on this Mac</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Claude Code can then use one that is paid by use, also in place of your plan. Nonlinear can’t count it.</span></div>'
        f'<span style="flex: none; margin-right: -6px">{flip(False, "Also my Anthropic profiles on this Mac")}</span></div></li>'
    )
    money_foot = (
        f'<li style="display: flex; align-items: center; gap: 8px; padding: {"7px 14px" if small else "10px 16px"}; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; {MUT}">'
        f'{p.ic("seal", 15, "color: var(--acc)")}'
        f'<span>Turning anything above on confirms in a small Mac window. Putting back an old backup turns all of these off.</span></li>'
    )
    money_card = card([money_head, paid_credits, paid_fast, profiles, money_foot], "What may cost money")

    sign_row = (
        f'<li style="display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: {"9px 14px" if small else "12px 16px"}">'
        f'<div style="min-width: 0; line-height: 1.36">'
        f'<strong style="font-size: 14px">If this account gets signed out</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">Now: Ask me each time · Passwords are always typed by you.</span></div>'
        f'<a href="SignsInForYou.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Change…</a></li>'
    )
    more_row = (
        f'<li style="border-top: 1px solid var(--line)">'
        f'{_fold_row(p, "More options", 2, "Other things, sign-in tries and conversations. You don’t need these.", pad=14 if small else 16, small=small)}</li>'
    )
    rest_card = card([sign_row, more_row], "Other settings of Claude, account 1")

    crumb = acct_crumb(p, ONE, small).replace("AccountsMany.dc.html", "CrewAccounts.dc.html")
    inner = crumb + f'<div style="display: flex; flex-direction: column; gap: {8 if small else 13}px">{status}{money_card}{rest_card}</div>'
    col_ = column(inner, small, wide=690 if small else 840, pad=10 if small else 18)
    if small:
        col_ = col_.replace("padding: 16px 24px 0", "padding: 8px 16px 0")
    add_btn = f'<a href="AddCompany.dc.html" style="{SEC}; height: {28 if small else 30}px; {SMALL}">{p.ic("plus", 15)}Add an account</a>'
    body = settings_frame(p, "crew", "accounts", "AI accounts", col_, right=add_btn, small=small)
    return page("AI account: What may cost money", p, body, small, mode=mode)


# ================================================================
# 3. InboxSuggested (+ Dark, + Small)
# ================================================================

def InboxSuggested(small=False, mode="Light"):
    """Inbox with the filter 'Suggested' active: lists what agents suggest across rules, pages and issues,
    all using the exact same look and three answers (Take it, Change it, Leave it)."""
    p = Page()

    # Left list: three-way filter (What matters | The rest | Suggested 4)
    flt = (
        f'<div style="padding: 0 8px 4px">'
        f'{rad(p, "Which part", "Suggested 4", "What matters", "The rest", "Suggested 4", pad=6 if small else 10).replace("display: inline-flex", "display: grid; grid-template-columns: 1fr 0.85fr 1fr; width: 100%")}'
        f'</div>'
    )
    flt_note = (
        f'<p style="margin: 0; padding: 2px 12px 4px; {SMALL}; line-height: 1.38; {MUT}">'
        f'{"Issues, pages and rules. Answering here or there ends it in both." if small else "What your agents suggest at issues, pages and rules. Answering here or there ends it in both places."}</p>'
    )

    def sug_item(who, kind_tag, title_t, sub_t, when, on=False):
        bg = "background: var(--sel); --ko: var(--sel)" if on else ""
        dot_new = '<span role="img" aria-label="New" style="flex: none; width: 8px; height: 8px; border-radius: 4px; background: var(--acc)"></span>'
        return (
            f'<a href="InboxSuggested.dc.html" {"aria-current=\"true\"" if on else ""} '
            f'style="display: flex; gap: 10px; padding: {"6px 10px" if small else "8px 12px"}; border-radius: 9px; {bg}">'
            f'<span style="display: flex; padding-top: 2px">{p.av(who, 24 if small else 28)}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.36">'
            f'<span style="display: flex; justify-content: space-between; gap: 8px">'
            f'<span style="font-weight: 600; font-size: {13 if small else 14}px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{title_t}</span>'
            f'<span style="flex: none; {SMALL}; {MUT}">{when}</span></span>'
            f'<span style="display: flex; align-items: center; justify-content: space-between; gap: 8px; {SMALL}; {MUT}">'
            f'<span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{kind_tag} · {sub_t}</span>{dot_new}</span></span></a>'
        )

    items_left = "".join([
        sug_item("Merino", "Rule", "Run claim tests before a pull request", "Claims and status", "6 min", on=True),
        sug_item("Shetland", "Issue", "Priority: High on NON-53", "Pictures in old issues", "8 min"),
        sug_item("Shetland", "Page", "Add 30-minute file-change rule", "How claims work", "38 min"),
        sug_item("Weld", "Issue draft", "Draft for NON-35 (Ask me first)", "Compare both sides", "1 hr"),
    ])
    sec_h = f'<h2 style="margin: 0; padding: 6px 12px 2px; {SMALL}; font-weight: 600; {MUT}">From your agents <span style="font-weight: 400">4</span></h2>'
    quiet_foot = (
        "" if small else
        f'<div style="margin-top: auto; padding: 10px 12px 14px; border-top: 1px solid var(--line); {SMALL}; {MUT}; line-height: 1.42">'
        f'Each suggestion also stays at its rule, page or issue. Nothing changes until you press Take it.</div>'
    )
    left = (
        f'<section aria-label="Suggested items" style="flex: 0 0 {300 if small else 404}px; box-sizing: border-box; '
        f'padding: {10 if small else 14}px 8px 0; border-right: 1px solid var(--line); overflow: hidden; '
        f'display: flex; flex-direction: column; gap: 6px">'
        f'{flt}{flt_note}<div>{sec_h}{items_left}</div>{quiet_foot}</section>'
    )

    # Right detail pane: focused detail view for the selected suggestion (Merino's rule), matching Inbox's hand
    open_head = (
        f'<div style="display: flex; align-items: center; gap: {12 if small else 14}px">'
        f'{p.av("Merino", 40 if small else 48)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.32">'
        f'<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">'
        f'<h2 style="margin: 0; font-size: {19 if small else 22}px; font-weight: 700">Merino suggested a rule</h2>'
        f'{pill("Rule", "acc", "height: 22px")}</div>'
        f'<span style="{SMALL}; {MUT}">6 min ago · Stands on <a href="RulePage.dc.html" style="{LINK}; {SMALL}">Rules · Claims and status</a></span></div></div>'
    )
    # Focused card uses the same unified suggestion grammar (what, why, and the three answers: Take it, Change it, Leave it)
    rule_box = (
        f'<section aria-label="Suggested rule" style="flex: none; max-width: 660px; border: 1.5px solid var(--acc); border-radius: 10px; '
        f'background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<div style="padding: {"13px 15px" if small else "16px 18px"}; display: flex; flex-direction: column; gap: 8px">'
        f'<div style="font-size: {15 if small else 16}px; font-weight: 700; line-height: 1.35">“Always run the claim tests before opening a pull request.”</div>'
        f'<div style="display: flex; flex-wrap: wrap; gap: 6px 16px; {SMALL}; {MUT}">'
        f'<span><strong style="color: var(--ink)">For:</strong> Claims and status</span>'
        f'<span><strong style="color: var(--ink)">How it is kept:</strong> Nonlinear makes sure</span></div>'
        f'<p style="margin: 2px 0 0; {SMALL}; line-height: 1.48; {MUT}; max-width: 64ch">'
        f'Merino: “Two pull requests this week broke double-claim locking when a test was skipped.”</p></div>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: {"10px 15px" if small else "12px 18px"}; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'{act("Take it")}{act("Change it")}{act("Leave it")}'
        f'<span style="margin-left: auto; {SMALL}; {MUT}">{"Opens filled in on Rules." if small else "“Change it” opens it filled in on Rules."}</span>'
        f'</div></section>'
    )

    # Calm context block underneath (where it came from and where it lives)
    def ctx_row(first, k, v):
        top_b = "" if first else "; border-top: 1px solid var(--line)"
        return (
            f'<li style="display: flex; align-items: baseline; gap: 12px; padding: {"8px 13px" if small else "10px 16px"}{top_b}; {SMALL}; line-height: 1.42">'
            f'<span style="flex: 0 0 {100 if small else 120}px; font-weight: 600; {MUT}">{k}</span>'
            f'<span style="flex: 1; min-width: 0">{v}</span></li>'
        )
    ctx_rows = [
        ctx_row(True, "Found during", '<a href="Issue.dc.html" style="font-weight: 600; color: var(--acc)">NON-14</a> · Two agents can’t claim the same issue'),
        ctx_row(False, "Where it stays", 'Also shown at the top of <a href="RulePage.dc.html" style="font-weight: 600; color: var(--acc)">Rules</a> until you answer in either place.'),
        ctx_row(False, "If you take it", "Nonlinear runs the claim tests automatically before any agent opens a pull request in Claims and status."),
    ]
    ctx_sec = (
        f'<section aria-label="About this suggestion" style="flex: none; max-width: 660px">'
        f'<h3 style="margin: 0 0 6px; font-size: 14px; font-weight: 700">Where it comes from</h3>'
        f'{card(ctx_rows, "About this suggestion")}'
        f'<div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: {10 if small else 14}px">'
        f'<a href="RulePage.dc.html" style="{SEC}; height: 30px; {SMALL}">Open Rules</a>'
        f'<a href="Issue.dc.html" style="{SEC}; height: 30px; {SMALL}">Open NON-14</a>'
        f'</div></section>'
    )

    pad = "16px 20px" if small else "28px 40px"
    right = (
        f'<article style="flex: 1; min-width: 0; box-sizing: border-box; padding: {pad}; '
        f'overflow: hidden; display: flex; flex-direction: column; gap: {14 if small else 20}px">'
        f'{open_head}{rule_box}{ctx_sec}</article>'
    )

    bar_ = top(
        "Inbox",
        "What happened. Nothing here blocks an agent.",
        f'<button style="{SEC}">{p.ic("check", 16)}Mark all as read</button>',
    )
    return page(
        "Inbox: Suggested",
        p,
        sidebar(p, "inbox", small) + main(bar_ + f'<div style="flex: 1; min-height: 0; display: flex">{left}{right}</div>'),
        small,
        mode=mode,
    )


# ================================================================
# Export rows for build.py (set one2)
# ================================================================

O2 = [
    [
        ("WhoChecks", "Proof: Who checks an agent’s work", WhoChecks, False),
        ("WhoChecksSmall", "Proof: Who checks an agent’s work, small window", lambda: WhoChecks(True), True),
        ("WhoChecksDark", "Proof: Who checks an agent’s work, dark", lambda: WhoChecks(mode="Dark"), False),
    ],
    [
        ("AccountMoney", "AI account: What may cost money", AccountMoney, False),
        ("AccountMoneySmall", "AI account: What may cost money, small window", lambda: AccountMoney(True), True),
        ("AccountMoneyDark", "AI account: What may cost money, dark", lambda: AccountMoney(mode="Dark"), False),
    ],
    [
        ("InboxSuggested", "Inbox: filter Suggested", InboxSuggested, False),
        ("InboxSuggestedSmall", "Inbox: filter Suggested, small window", lambda: InboxSuggested(True), True),
        ("InboxSuggestedDark", "Inbox: filter Suggested, dark", lambda: InboxSuggested(mode="Dark"), False),
    ],
]
O2 = [[(name, title_, _told(newest(draw)), small) for name, title_, draw, small in r] for r in O2]
