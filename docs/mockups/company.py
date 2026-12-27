"""A company's rule: Nonlinear says it, says what can happen, and the owner chooses. One part for all companies, and three places that show it."""
from kit import *
from accounts import accountpage, footer, title
from accounts_more import NEARLY, ONE, TWO, accounts, thumb
from chats import SMALL, purpose
from daily import page
from routing import B, flip
from screens import MUT

# ------------------------------------------------ The part
# It always looks the same, and it always stands beside the choice: never behind a press, never behind the little i.
# Three beginnings: a rule of the company; something that the company doesn't say clearly; something that the company does.
HEADS = {"rule": "{}’s rule:", "unclear": "Not clear at {}:", "does": "What {} does:"}
READ = "December 27"  # the day on which somebody read the company's page
def companyrule(p, kind, company, says, happens):
    """`says`: the rule, in one sentence that goes on after the beginning. `happens`: what can happen, as a plain fact."""
    link = f'<a role="link" tabindex="0" style="{B}; color: var(--acc); text-decoration: underline; text-underline-offset: 3px">Read it at {company}</a>'
    return f'<div role="note" aria-label="{HEADS[kind].format(company)[:-1]}" style="display: flex; gap: 11px; padding: 11px 14px 12px; border-radius: 9px; background: var(--well); --ko: var(--well); line-height: 1.5">{p.ic("docs", 18, f"flex: none; margin-top: 2px; {MUT}")}<div style="flex: 1; min-width: 0"><p style="margin: 0; text-wrap: pretty"><strong>{HEADS[kind].format(company)}</strong> {says}</p><p style="margin: 0; text-wrap: pretty">{happens}</p><p style="margin: 3px 0 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 12px; {SMALL}">{link}<span style="{MUT}">We read it on {READ}.</span></p></div></div>'
def choose(label, *cards):
    return f'<div role="radiogroup" aria-label="{label}" style="display: flex; flex-direction: column; gap: 8px">{"".join(cards)}</div>'

# ------------------------------------------------ While an account is added
KIMI = ("rule", "Kimi", "a plan is for personal, interactive use only.", "If you break it, Kimi can limit or suspend your account.")
def RuleKimi(mode="Light"):
    """The choice that keeps the rule is set at first. One press changes it, and no second question comes."""
    p = Page()
    what = choose("What runs on this account", purpose(True, "Only what I start and follow", "Chats, and work that you start and watch."),
                  purpose(False, "Also work that runs by itself", "Agents may also work on it while you are away. Kimi’s rule says no."))
    body = f'<div style="padding: 15px 20px 20px; display: flex; flex-direction: column; gap: 14px">{companyrule(p, *KIMI)}<div><h3 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">What runs on this account?</h3>{what}</div></div>'
    d = dialog("Add an account of Kimi", 580, title("Add an account of Kimi", "You sign in with Kimi’s own program. Nonlinear never sees your password.") + body + footer("You can change this at the account at any time.", "Cancel", f'<button style="{PRIM}">Add and sign in…</button>'))
    return page("A company’s rule, while an account is added", p, accountpage(p) + veil(d, 120), mode=mode)

# ------------------------------------------------ Changing the account by itself
CLAUDE = ("unclear", "Anthropic", "its rules don’t say whether a program may move work between two accounts of one person.", "If Anthropic sees it as against them, it can limit or close your accounts.")
def byitself(p, small=False):
    """The switch stands at each company where the owner has two accounts. It is off at first, and the company's rule stands beside it."""
    turn = f'<div style="display: flex; align-items: center; gap: 14px"><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: block; font-size: 15px; font-weight: 700">Change the account by itself</span><span style="display: block; {MUT}">Then agents move to the account that has room, and your Inbox tells you each time. You can undo it.</span></span><span style="flex: none; margin-right: -8px">{flip(False, "Change the account by itself")}</span></div>'
    card_ = f'<div style="padding: 13px 16px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); display: flex; flex-direction: column; gap: 12px">{turn}{companyrule(p, *CLAUDE)}</div>'
    return f'<section aria-label="When a Claude account is nearly used up" style="margin-top: {22 if small else 28}px"><h2 style="margin: 0; font-size: 17px; line-height: 1.3; font-weight: 700">When a Claude account is nearly used up</h2><p style="margin: 3px 0 {10 if small else 13}px"><span style="{MUT}">That is when {NEARLY}% of one of its limits is used.</span> Nonlinear suggests who could move, and waits for your yes.</p>{card_}<p style="margin: 9px 2px 0; {SMALL}; line-height: 1.5; {MUT}">Every company where you have two accounts gets this switch, with its own rule.</p></section>'
def RuleSwitch():
    p = Page()
    return page("A company’s rule, at the switch for changing accounts", p, accounts(p, below=byitself(p), up=150) + thumb(200, 660))

# ------------------------------------------------ A key, and private projects
MOONSHOT = ("does", "Moonshot", "it may use what you send to make its services better.", "That counts for all that an agent sends there, your code too.")
def RulePrivate(small=False):
    p = Page()
    which = choose("Which projects may use this key", purpose(True, "Public projects only", "What everybody can read anyway."),
                   purpose(False, "Private projects too", "Code that only you can see goes there, too."))
    body = f'<div style="padding: 15px 20px 20px; display: flex; flex-direction: column; gap: 14px">{companyrule(p, *MOONSHOT)}{which}</div>'
    d = dialog("Which projects may use this key?", 560, title("Which projects may use this key?", "The key of Moonshot.") + body + footer("You can change this at the key at any time.", "Cancel", f'<button style="{PRIM}">Save</button>'))
    return page("A company’s rule, at a key", p, accountpage(p, small) + veil(d, 44 if small else 150), small)

# name: (title on the canvas, how it is drawn, small)
K = [[("RuleKimi", "A company’s rule, while an account is added", RuleKimi, False), ("RuleSwitch", "A company’s rule, at the switch for changing accounts", RuleSwitch, False), ("RulePrivate", "A company’s rule, at a key", RulePrivate, False),
      ("RuleKimiDark", "A company’s rule, while an account is added, dark", lambda: RuleKimi("Dark"), False), ("RulePrivateSmall", "A company’s rule, at a key, small window", lambda: RulePrivate(True), True)]]
