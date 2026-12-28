"""A company's rule: said only where an account could be limited, suspended or closed, and only when somebody picks the choice that brings that risk."""
from kit import *
from accounts import accountpage, footer, title
from accounts_more import NEARLY, accounts, thumb
from chats import SMALL, purpose
from daily import page
from routing import B, flip
from screens import MUT

# ------------------------------------------------ The part
# The table of companies. The first column says whether the choice puts the account at risk: "yes", "unclear" or "no".
# Only "yes" and "unclear" ever reach the screen. What a company does with what it gets is no rule: the choice says that in its own line.
COMPANIES = {"Kimi": ("yes", "Kimi can suspend an account for this."),
             "Anthropic": ("unclear", "Anthropic’s rules don’t say if this is allowed. It could limit or close your accounts."),
             "Moonshot": ("no", "")}
def companyrule(p, company, picked, small=True):
    """One quiet sentence right under the choice that was picked, and where to read it. Nothing while the first choice stands.
    No box, no day, no second question, and never "you may not"."""
    risk, says = COMPANIES[company]
    if not picked or risk == "no": return ""
    link = f'<a role="link" tabindex="0" style="font-weight: 600; color: var(--acc); text-decoration: underline; text-underline-offset: 3px; white-space: nowrap">Read it at {company}</a>'
    return f'<span role="note" style="display: block; margin-top: 5px; {SMALL if small else ""}; line-height: 1.5; color: var(--ink); text-wrap: pretty">{says} {link}</span>'
def choose(label, *cards):
    return f'<div role="radiogroup" aria-label="{label}" style="display: flex; flex-direction: column; gap: 8px">{"".join(cards)}</div>'

# ------------------------------------------------ While an account is added
def RuleKimi(picked=False, mode="Light"):
    """The careful choice is set at first, and then no word about a rule is there. `picked`: the other one, with its one sentence."""
    p = Page()
    what = choose("What runs on this account", purpose(not picked, "Only what I start and follow", "Chats, and work that you start and watch."),
                  purpose(picked, "Also work that runs by itself", "Agents may also work on it while you are away.", companyrule(p, "Kimi", picked)))
    body = f'<div style="padding: 15px 20px 20px"><h3 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">What runs on this account?</h3>{what}</div>'
    d = dialog("Add an account of Kimi", 580, title("Add an account of Kimi", "You sign in with Kimi’s own program. Nonlinear never sees your password.") + body + footer("You can change this at the account at any time.", "Cancel", f'<button style="{PRIM}">Add and sign in…</button>'))
    return page("An account is added, and work that runs by itself is picked" if picked else "An account is added", p, accountpage(p) + veil(d, 170), mode=mode)

# ------------------------------------------------ Changing the account by itself
def byitself(p, on=False, small=False):
    """The switch stands at each company where the owner has two accounts. It is off at first, and then nothing is said."""
    turn = f'<div style="display: flex; align-items: center; gap: 14px"><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: block; font-size: 15px; font-weight: 700">Change the account by itself</span><span style="display: block; {MUT}">Then agents move to the account that has room, and your Inbox tells you each time. You can undo it.</span>{companyrule(p, "Anthropic", on, small=False)}</span><span style="flex: none; margin-right: -8px">{flip(on, "Change the account by itself")}</span></div>'
    card_ = f'<div style="padding: 13px 16px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{turn}</div>'
    return f'<section aria-label="When a Claude account is nearly used up" style="margin-top: {22 if small else 28}px"><h2 style="margin: 0; font-size: 17px; line-height: 1.3; font-weight: 700">When a Claude account is nearly used up</h2><p style="margin: 3px 0 {10 if small else 13}px"><span style="{MUT}">That is when {NEARLY}% of one of its limits is used.</span> {"Agents move by themselves." if on else "Nonlinear suggests who could move, and waits for your yes."}</p>{card_}<p style="margin: 9px 2px 0; {SMALL}; line-height: 1.5; {MUT}">Every company where you have two accounts gets this switch.</p></section>'
def RuleSwitch(on=False):
    p = Page()
    return page("The switch for changing accounts, turned on" if on else "The switch for changing accounts", p, accounts(p, below=byitself(p, on), up=70) + thumb(140, 700))

# ------------------------------------------------ A key, and private projects
def RulePrivate(small=False):
    """No rule here: no account is at risk. What the second choice means stands in its own line."""
    p = Page()
    which = choose("Which projects may use this key", purpose(True, "Public projects only", "What everybody can read anyway."),
                   purpose(False, "Private projects too", "Moonshot may use what you send to improve its services."))
    body = f'<div style="padding: 15px 20px 20px">{which}</div>'
    d = dialog("Which projects may use this key?", 560, title("Which projects may use this key?", "The key of Moonshot.") + body + footer("You can change this at the key at any time.", "Cancel", f'<button style="{PRIM}">Save</button>'))
    return page("Which projects may use a key", p, accountpage(p, small) + veil(d, 100 if small else 210), small)

# name: (title on the canvas, how it is drawn, small)
K = [[("RuleKimi", "An account is added", RuleKimi, False), ("RuleKimiPicked", "An account is added, and work that runs by itself is picked", lambda: RuleKimi(True), False),
      ("RuleKimiDark", "An account is added, and work that runs by itself is picked, dark", lambda: RuleKimi(True, "Dark"), False)],
     [("RuleSwitch", "The switch for changing accounts", RuleSwitch, False), ("RuleSwitchOn", "The switch for changing accounts, turned on", lambda: RuleSwitch(True), False),
      ("RulePrivate", "Which projects may use a key", RulePrivate, False), ("RulePrivateSmall", "Which projects may use a key, small window", lambda: RulePrivate(True), True)]]
