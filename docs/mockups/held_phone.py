"""Three small Mac settings screens (set held3):
a page for a damaged file ("Put it back from a backup", "Show it in Finder", "Keep it as it is"),
in AI accounts: the switch "Also my Anthropic profiles on this Mac" (off at first, with its
real-money sentence), and Gemini when it isn't signed in (the gray line and what to press).
The duplicate Stage 2 phone and ProjectBell drawings moved to phone_more.py and phone.py.
Today is Friday, December 18, 2026, matching settings_list.py, walks.py and careful.py."""
import datetime
from kit import *
import settings_list as sl  # brings earlier little-i texts in order
import accounts as ac
import accounts_more as am
import companies as co
import daily
import files as fl
import rest
import routing as rt
from chats import SMALL, ring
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
# 1. Mac: A page for a damaged file (+ Dark)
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
# ================================================================

HP3 = [
    [
        ("FileDamaged", "A damaged file: what is known and three choices", FileDamaged, False),
        ("FileDamagedDark", "A damaged file, dark", lambda: FileDamaged(mode="Dark"), False),
        ("AccountProfiles", "AI account settings: Also my Anthropic profiles on this Mac", AccountProfiles, False),
        ("AccountGeminiOut", "Gemini when it isn’t signed in: gray line and what to press", AccountGeminiOut, False),
    ],
]

HP3 = [[(name, title_, _held3_told(newest(draw)), small) for name, title_, draw, small in row] for row in HP3]
