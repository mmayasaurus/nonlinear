"""Small drawings that were still missing (set rest1):
a careful first choice with its reason and what can happen before and after it was changed,
OpenRouter waiting on the browser with "Type the code instead",
the OpenRouter account/key page (today, both limits and which comes first, 19 of 50 free requests,
Which hosts) light, dark, small, and with More options opened (hosts and their order),
and More options opened for Places and for your own profile."""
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
from accounts import MONO, accountpage, footer, title
from accounts_more import LINK, gauge, thumb
from chats import SMALL, UL, purpose
from company import choose
from daily import page, switch
from keys import NUM, bar, extlink, key_badge, lim_fmt, rad, spent_fmt
from openrouter import ALL, FREE_OF, FREE_USED
from places import DISK, DRIVE, MAC, MARK, R2, placelist, select
from profiles import SHARED, WHO, prefs, sees, write
from rest import prefhead, saved
from routing import B, INFO, card, changed, column, flip, fold, info, named, told
from screens import MUT

INFO.update({  # only added at the end, because each one is numbered by its place
 "Hosts": "OpenRouter passes each request on to one of several companies that run the model. You choose which ones may receive your work.",
})
assert all(len(t) <= 240 for t in INFO.values()), [k for k, t in INFO.items() if len(t) > 240]

# ------------------------------------------------ Shared numbers (middle of December, matching openrouter.py & keys.py)
OR_TODAY = 4.10
OR_MONTH = 12.40
OR_NL_LIMIT = 20
OR_NL_LEFT = round(OR_NL_LIMIT - OR_MONTH, 2)
OR_KEY_LIMIT = 50
OR_KEY_LEFT = 34.80
OR_KEY_USED = round(OR_KEY_LIMIT - OR_KEY_LEFT, 2)
OR_KEY_USED_PCT = round(OR_KEY_USED / OR_KEY_LIMIT * 100)
OR_NL_USED_PCT = round(OR_MONTH / OR_NL_LIMIT * 100)
OR_FREE_PCT = round(FREE_USED / FREE_OF * 100)
assert OR_NL_LEFT == 7.60 and OR_KEY_USED == 15.20 and OR_NL_LEFT < OR_KEY_LEFT and OR_NL_USED_PCT == 62 and OR_KEY_USED_PCT == 30 and OR_FREE_PCT == 38

HOSTS_ORDER = ["Anthropic", "Amazon Bedrock", "Google Vertex"]

def crumb_bar(p, trail_items, right="", small=False):
    """Breadcrumb bar used across subpages of Preferences and AI accounts."""
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
    parts = []
    for i, (label, href) in enumerate(trail_items):
        if i == len(trail_items) - 1:
            parts.append(f'<h2 style="margin: 0; font-size: {16 if small else 17}px; font-weight: 700">{label}</h2>')
        elif href:
            parts.append(f'<a href="{href}" style="{MUT}">{label}</a>')
        else:
            parts.append(f'<span style="{MUT}">{label}</span>')
    return f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 9px; margin-bottom: {10 if small else 14}px">{step.join(parts)}<span style="flex: 1"></span>{right}</div>'

# ------------------------------------------------ 1 & 2. SettingCareful (before and after, + dark)
def SettingCareful(after=False, mode="Light"):
    """One careful first setting (Look for new versions) with its reason and what can happen in sight,
    before and after it was changed with one press and no second question."""
    p = Page()
    crumb = crumb_bar(p, [("General", "PreferencesEasy.dc.html"), ("Version", "")])
    now_bar = (
        f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 16px; padding: 10px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'{p.st("done", 18)}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.4"><strong>Nonlinear 0.2.0.</strong> <span style="{MUT}">Looked today at 9:12 AM. This is the newest.</span></span>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Look now</button>'
        f'</div>'
    )
    first_tag = f'<span style="margin-left: 7px; {SMALL}; font-weight: 500; {MUT}">At first</span>'
    can_happen = "GitHub sees your Mac’s internet address each time Nonlinear looks. Nothing about you or your work goes along."
    freq_row = (
        f'<div style="margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--line); display: flex; align-items: center; gap: 12px">'
        f'<span style="flex: 1; {SMALL}; {B}">How often</span>'
        f'{rad(p, "How often Nonlinear looks for new versions", "Each day", "Each day", "Every 6 hours", "Other…")}'
        f'</div>'
    )
    if after:
        opt_never = purpose(False, f"Never by itself{first_tag}", "Nonlinear looks only when you press Look now.")
        opt_auto = purpose(True, "Check by itself", can_happen, freq_row)
        card_foot = (
            f'<div role="status" style="margin-top: 13px; padding-top: 12px; border-top: 1px solid var(--line); display: flex; align-items: center; gap: 10px">'
            f'{p.st("done", 17)}'
            f'<span style="flex: 1; min-width: 0; {SMALL}"><strong>Saved.</strong> Nonlinear will look once a day.</span>'
            f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">{p.ic("undo", 14)}Undo</button>'
            f'{kbd("⌘", "Z")}'
            f'</div>'
        )
        head_tag = f'<span style="{SMALL}; {B}">Changed</span>'
    else:
        opt_never = purpose(True, f"Never by itself{first_tag}", "Nonlinear looks only when you press Look now.")
        happen_line = f'<p style="margin: 5px 0 0; {SMALL}; line-height: 1.45; color: var(--ink); text-wrap: pretty">{can_happen}</p>'
        opt_auto = purpose(False, "Check by itself", "Each day, every 6 hours, or your own schedule.", happen_line)
        card_foot = f'<p style="margin: 10px 2px 0; {SMALL}; line-height: 1.45; {MUT}">One press changes this right away, with no second question.</p>'
        head_tag = ""

    careful_card = (
        f'<section aria-label="Look for new versions" style="--ko: var(--card); padding: 16px 18px 17px; border: 1px solid var(--line); border-radius: 10px; background: var(--card)">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 4px">'
        f'<h3 style="margin: 0; font-size: 16px; font-weight: 700">Look for new versions</h3>{head_tag}'
        f'</div>'
        f'<p style="margin: 0 0 12px; max-width: 68ch; line-height: 1.5; {MUT}; text-wrap: pretty">Off at first so Nonlinear talks to nobody on the internet until you ask.</p>'
        f'{choose("Look for new versions", opt_never, opt_auto)}'
        f'{card_foot}'
        f'</section>'
    )
    where_from = (
        f'<li style="display: flex; align-items: center; gap: 14px; min-height: 52px; padding: 8px 14px 9px 16px">'
        f'<span style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="display: block; font-size: 15px; {B}">Where new versions come from</span>'
        f'<span style="display: block; {SMALL}; {MUT}">This project’s page on GitHub, checked with its key.</span>'
        f'</span>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Change…</button>'
        f'</li>'
    )
    more_ver = f'<li style="border-top: 1px solid var(--line)">{fold(p, "More options", 2, "Putting a new version in, and backups before an update. You don’t need these.")}</li>'
    rest_card = f'<div style="margin-top: 14px">{card([where_from, more_ver], "Version settings")}</div>'
    older = (
        f'<div style="margin-top: 16px; display: flex; align-items: center; gap: 12px">'
        f'<button style="{SEC}">Go back to an older version…</button>'
        f'<span style="{SMALL}; {MUT}">Uses the backup made right before an update.</span>'
        f'</div>'
    )
    inner = crumb + now_bar + careful_card + rest_card + older
    body = sidebar(p, "prefs") + main(prefhead("general", saved(p)) + column(inner, wide=780, pad=24))
    label = "A careful choice, after it was changed" if after else "A careful choice, as at first"
    return page(label, p, body, mode=mode)

# ------------------------------------------------ 3. AddOpenRouterWaits
def AddOpenRouterWaits():
    """The browser is open on OpenRouter's sign-in page, Nonlinear waits for the key, and offers Type the code instead."""
    p = Page()
    meta_item = lambda k, v: f'<dt style="{SMALL}; {MUT}">{k}</dt><dd style="margin: 0; {SMALL}; font-weight: 600">{v}</dd>'
    waiting_box = (
        f'<div role="status" style="padding: 15px 16px 15px; border: 1px solid var(--acc); border-radius: 10px; background: var(--soft); --ko: var(--soft); display: flex; align-items: flex-start; gap: 13px">'
        f'<span style="display: flex; padding-top: 2px">{p.st("progress", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<p style="margin: 0; font-size: 15px; font-weight: 700">Listening for OpenRouter’s answer</p>'
        f'<p style="margin: 3px 0 0; max-width: 58ch; text-wrap: pretty">9 minutes left. As soon as you approve it there, the key goes straight into your Mac’s Keychain{info("Keychain")} and nowhere else.</p>'
        f'<dl style="margin: 11px 0 0; padding-top: 10px; border-top: 1px solid var(--line); display: grid; grid-template-columns: 132px minmax(0, 1fr); gap: 4px 12px">'
        f'{meta_item("Name at OpenRouter", "Nonlinear, December 18, 2:44 PM")}'
        f'{meta_item("Key limit and end", "$5 a month · Never ends")}'
        f'</dl>'
        f'</div>'
        f'</div>'
    )
    code_fallback = (
        f'<div style="padding: 13px 16px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); display: flex; align-items: center; gap: 14px">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
        f'<span style="display: block; font-size: 15px; font-weight: 700">Browser didn’t come back?</span>'
        f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}; text-wrap: pretty">If OpenRouter showed a one-time code, enter it in a small Mac window. Good once for 10 minutes.</span>'
        f'</div>'
        f'<button style="{SEC}">Type the code instead…</button>'
        f'</div>'
    )
    secret_note = f'<p style="margin: 0 2px; {SMALL}; line-height: 1.45; {MUT}">Only this copy of Nonlinear can use the answer. It listens on this Mac only, and stops as soon as the key arrives.</p>'
    body = f'<div style="padding: 15px 20px 19px; display: flex; flex-direction: column; gap: 14px">{waiting_box}{code_fallback}{secret_note}</div>'
    foot = footer("Nothing is saved until the key arrives.", "", f'<a href="AddOpenRouter.dc.html" style="{SEC}">Cancel</a><button style="{SEC}">Open OpenRouter again</button>')
    d = dialog("Waiting for OpenRouter", 600, title("Waiting for OpenRouter", "OpenRouter’s sign-in page is open in your browser. Say yes there and the key comes back by itself.") + body + foot)
    return page("Adding OpenRouter: waiting on the browser", p, accountpage(p) + veil(d, 170))

# ------------------------------------------------ 4 & 5. OpenRouterKey (+ Dark, + Small, + More)
def host_order_list(p):
    """Numbered list of hosts in the owner's order, with quiet move and remove controls."""
    btn = lambda ic, label, rot="": f'<button aria-label="{label}" style="width: 26px; height: 26px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 6px; background: none; {MUT}{rot}">{p.ic(ic, 13)}</button>'
    items = []
    for idx, host in enumerate(HOSTS_ORDER):
        up = btn("chevron", f"Move {host} up", "; transform: rotate(-90deg)") if idx > 0 else '<span style="width: 26px"></span>'
        down = btn("chevron", f"Move {host} down", "; transform: rotate(90deg)") if idx < len(HOSTS_ORDER) - 1 else '<span style="width: 26px"></span>'
        rem = btn("close", f"Remove {host} from the order")
        items.append(
            f'<li style="display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 8px 0 11px{"" if idx == 0 else "; border-top: 1px solid var(--line)"}">'
            f'<span style="width: 18px; {SMALL}; font-weight: 600; {MUT}; {NUM}">{idx + 1}</span>'
            f'<span style="flex: 1; font-weight: 600">{host}</span>'
            f'<span style="display: inline-flex; align-items: center; gap: 2px">{up}{down}{rem}</span>'
            f'</li>'
        )
    add_btn = f'<button style="display: inline-flex; align-items: center; gap: 5px; height: 28px; margin-top: 5px; padding: 0 8px 0 4px; border: 0; border-radius: 6px; background: none; {SMALL}; font-weight: 600; color: var(--acc)">{p.ic("plus", 14)}Add a host</button>'
    return f'<div style="margin-top: 8px"><ol aria-label="Order of hosts" style="{UL}; max-width: 420px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); --ko: var(--panel); overflow: hidden">{"".join(items)}</ol>{add_btn}</div>'

def openrouter_key_body(p, small=False, more=False):
    """The page of an OpenRouter account/key: today's spend, both limits and which comes first,
    19 of 50 free requests used today, Which hosts, and More options (closed or opened)."""
    models_btn = f'<a href="ModelList.dc.html" style="{SEC}; height: {28 if small else 30}px; padding: 0 11px; {SMALL}">{f"{ALL} models" if small else f"All {ALL} models"}</a>'
    right_top = f'<span style="display: inline-flex; align-items: center; gap: {8 if small else 12}px">{key_badge("7104")}{models_btn}</span>'
    crumb = crumb_bar(p, [("AI accounts", "Accounts.dc.html"), ("OpenRouter", "")], right_top, small)

    comes_pill = f'<span style="display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: 6px; background: var(--soft); --ko: var(--soft); {SMALL}; font-weight: 600; color: var(--acc); white-space: nowrap">Comes first</span>'
    if small:
        top_part = (
            f'<div style="padding: 10px 14px; display: flex; flex-direction: column; gap: 8px">'
            f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; {NUM}">'
            f'<span><span style="{SMALL}; {MUT}">Today</span> <strong style="font-size: 18px; margin-left: 4px">{spent_fmt(OR_TODAY)}</strong> <span style="{SMALL}; {MUT}; margin-left: 8px">{spent_fmt(OR_MONTH)} this month</span></span>'
            f'<span style="display: inline-flex; align-items: center; gap: 6px; {SMALL}">{comes_pill} <span style="{MUT}">Nonlinear ({spent_fmt(OR_NL_LEFT)} left)</span></span>'
            f'</div>'
            f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px; padding-top: 8px; border-top: 1px solid var(--line)">'
            f'<div style="line-height: 1.35"><div style="display: flex; justify-content: space-between; {SMALL}; {NUM}"><span style="{B}">Nonlinear limit</span><span><strong>{spent_fmt(OR_MONTH)}</strong> <span style="{MUT}">of {lim_fmt(OR_NL_LIMIT)}</span></span></div><div style="margin: 5px 0 3px">{bar(OR_NL_USED_PCT, "100%", "6px")}</div><span style="{SMALL}; {MUT}">{spent_fmt(OR_NL_LEFT)} left · New month January 1</span></div>'
            f'<div style="line-height: 1.35"><div style="display: flex; justify-content: space-between; {SMALL}; {NUM}"><span style="display: inline-flex; align-items: center; gap: 1px; {B}">OpenRouter limit{info("A limit at the key")}</span><span><strong>{spent_fmt(OR_KEY_USED)}</strong> <span style="{MUT}">of {lim_fmt(OR_KEY_LIMIT)}</span></span></div><div style="margin: 5px 0 3px">{bar(OR_KEY_USED_PCT, "100%", "6px")}</div><span style="{SMALL}; {MUT}">{spent_fmt(OR_KEY_LEFT)} left · 4 min ago · {extlink("OpenRouter")}</span></div>'
            f'</div>'
            f'</div>'
        )
        free_strip = (
            f'<div style="display: flex; align-items: center; gap: 10px; padding: 8px 14px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
            f'{gauge(OR_FREE_PCT, "58px")}'
            f'<span style="display: inline-flex; align-items: center; gap: 1px; {B}; {NUM}">{FREE_USED} of {FREE_OF} free requests used today{info("Free requests")}</span>'
            f'<span style="flex: 1"></span>'
            f'<span style="{MUT}; white-space: nowrap">Key ends: Never</span>'
            f'</div>'
        )
    else:
        pad_s = "11px 16px 12px" if more else "14px 18px 14px"
        col_today = (
            f'<div style="flex: 0 0 116px; line-height: 1.35">'
            f'<span style="display: block; {SMALL}; {MUT}">Used today</span>'
            f'<span style="display: block; margin-top: 2px; font-size: {21 if more else 23}px; font-weight: 700; {NUM}">{spent_fmt(OR_TODAY)}</span>'
            f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}; {NUM}">{spent_fmt(OR_MONTH)} this month</span>'
            f'</div>'
        )
        col_nl = (
            f'<div style="flex: 1; min-width: 0; padding-left: 16px; border-left: 1px solid var(--line); line-height: 1.38">'
            f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 8px"><span style="{SMALL}; {B}">Your limit in Nonlinear</span>{comes_pill}</div>'
            f'<div style="margin-top: 3px; {NUM}"><strong style="font-size: 16px">{spent_fmt(OR_MONTH)}</strong> <span style="{SMALL}; {MUT}">of {lim_fmt(OR_NL_LIMIT)} ({spent_fmt(OR_NL_LEFT)} left)</span></div>'
            f'<div style="margin: 6px 0 4px">{bar(OR_NL_USED_PCT, "100%", "6px")}</div>'
            f'<span style="{SMALL}; {MUT}; white-space: nowrap">New month on January 1 · Exact from OpenRouter</span>'
            f'</div>'
        )
        col_or = (
            f'<div style="flex: 1; min-width: 0; padding-left: 16px; border-left: 1px solid var(--line); line-height: 1.38">'
            f'<div style="display: flex; align-items: center; gap: 1px"><span style="{SMALL}; {B}">OpenRouter’s key limit{info("A limit at the key")}</span></div>'
            f'<div style="margin-top: 3px; {NUM}"><strong style="font-size: 16px">{spent_fmt(OR_KEY_USED)}</strong> <span style="{SMALL}; {MUT}">of {lim_fmt(OR_KEY_LIMIT)} ({spent_fmt(OR_KEY_LEFT)} left)</span></div>'
            f'<div style="margin: 6px 0 4px">{bar(OR_KEY_USED_PCT, "100%", "6px")}</div>'
            f'<span style="display: inline-flex; align-items: center; gap: 6px; {SMALL}; {MUT}; white-space: nowrap"><span>4 min ago</span><span>·</span><button style="{LINK}; {SMALL}">Ask again</button><span>·</span>{extlink("Keys at OpenRouter")}</span>'
            f'</div>'
        )
        top_part = f'<div style="display: flex; align-items: stretch; gap: 16px; padding: {pad_s}">{col_today}{col_nl}{col_or}</div>'
        free_strip = (
            f'<div style="display: flex; align-items: center; gap: 12px; padding: {"8px 16px" if more else "10px 18px"}; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
            f'{gauge(OR_FREE_PCT, "72px")}'
            f'<span style="display: inline-flex; align-items: center; gap: 1px; {B}; {NUM}">{FREE_USED} of {FREE_OF} free requests used today{info("Free requests")}</span>'
            f'<span style="flex: 1"></span>'
            f'<span style="{MUT}; white-space: nowrap">Key ends: Never · In Keychain</span>'
            f'</div>'
        )
    spend_card = f'<section aria-label="Spend, limits and free requests" style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{top_part}{free_strip}</section>'

    limit_strip = (
        f'<div style="display: flex; align-items: center; gap: 12px; padding: {"7px 14px" if small else ("8px 16px" if more else "10px 16px")}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<span style="flex: 1; min-width: 0; font-size: {14 if small else 15}px; {B}">{"Monthly limit" if small else "Monthly limit in Nonlinear"}</span>'
        f'{rad(p, "Monthly limit in Nonlinear", "$20", "$5", "$20", "$50", "Other…", "No limit", pad=7 if small else 9)}'
        f'</div>'
    )

    host_pad = "7px 10px" if small else ("8px 11px" if more else "10px 12px")
    def hcard(on, name, sub):
        return (
            f'<div role="radio" aria-checked="{"true" if on else "false"}" tabindex="{0 if on else -1}" '
            f'style="display: flex; gap: 9px; padding: {host_pad}; border: 1px solid var({"--acc" if on else "--line"}); border-radius: 9px; {"background: var(--soft); --ko: var(--soft)" if on else "background: var(--card); --ko: var(--card)"}">'
            f'<span aria-hidden="true" style="flex: none; box-sizing: border-box; width: 16px; height: 16px; margin-top: 2px; border-radius: 8px; border: {"5px solid var(--acc)" if on else "1.5px solid var(--mut)"}"></span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<span style="display: block; font-size: {13 if small else 14}px; font-weight: 700">{name}</span>'
            f'<span style="display: block; {SMALL}; {"" if on else MUT}">{sub}</span>'
            f'</span></div>'
        )
    hosts_grid = (
        f'<div role="radiogroup" aria-label="Which hosts" style="display: grid; grid-template-columns: 1fr 1fr; gap: {7 if small or more else 9}px">'
        f'{hcard(True, "Only hosts that don’t train with it", "For every project and every chat.")}'
        f'{hcard(False, "Any host for public projects", "Some hosts may train with what you send.")}'
        f'{hcard(False, "Any host", "Some hosts may train with what you send.")}'
        f'{hcard(False, "Only hosts that keep nothing", "Nothing you send is kept there. Fewer models fit.")}'
        f'</div>'
    )
    hosts_top = (
        f'<div style="padding: {"10px 14px 10px" if small else ("11px 16px 11px" if more else "14px 16px 13px")}">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: {7 if small or more else 10}px">'
        f'<h3 style="margin: 0; display: inline-flex; align-items: center; gap: 1px; font-size: {14 if small else 15}px; font-weight: 700">Which hosts{info("Hosts")}</h3>'
        f'{"" if small else f"<span style=\"{SMALL}; {MUT}\">Added by Nonlinear to every OpenRouter request</span>"}'
        f'</div>'
        f'{hosts_grid}'
        f'</div>'
    )
    fold_bar = fold(
        p, "More options", 3,
        "Hosts, order, and stepping in. You don’t need these." if small else "Which hosts, in which order, and whether another may step in. You don’t need these.",
        changed(1) if more else "",
        open_=more,
        pad=14 if small else 16,
    )
    if small or more:
        fold_bar = fold_bar.replace("min-height: 43px", "min-height: 36px")

    more_rows = ""
    if more:
        row_which = (
            f'<li style="display: flex; align-items: center; gap: 14px; padding: 9px 16px 10px 41px; border-top: 1px solid var(--line)">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<span style="display: block; {B}">Which hosts to allow</span>'
            f'<span style="display: block; {SMALL}; {MUT}">Still follows your choice above. Nothing is sent if no host fits.</span>'
            f'</span>'
            f'{rad(p, "Which hosts to allow", "All that fit", "All that fit", "Only ones I pick", "Leave some out", pad=8)}'
            f'</li>'
        )
        row_order = (
            f'<li style="padding: 9px 16px 10px 41px; border-top: 1px solid var(--line)">'
            f'<div style="display: flex; align-items: center; gap: 14px">'
            f'<span style="flex: 1; min-width: 0; {B}">In which order</span>'
            f'{rad(p, "In which order", "My order", "OpenRouter picks", "Lowest price", "Fastest", "My order", pad=8)}'
            f'</div>'
            f'{host_order_list(p)}'
            f'</li>'
        )
        row_step = (
            f'<li style="display: flex; align-items: center; gap: 14px; padding: 9px 16px 10px 41px; border-top: 1px solid var(--line)">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<span style="display: block; {B}">If the first host can’t answer, another may step in</span>'
            f'<span style="display: block; {SMALL}; {MUT}">Tries the next host that fits your choices instead of stopping the run.</span>'
            f'</span>'
            f'<span style="flex: none; margin-right: -8px">{flip(True, "Another host may step in")}</span>'
            f'</li>'
        )
        more_rows = f'<ul aria-label="More options for hosts" style="{UL}">{row_which}{row_order}{row_step}</ul>'

    hosts_card = f'<section aria-label="Which hosts" style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{hosts_top}<div style="border-top: 1px solid var(--line)">{fold_bar}{more_rows}</div></section>'
    foot = "" if small or more else f'<p style="margin: 0 2px; {SMALL}; line-height: 1.45; {MUT}">OpenRouter reports the exact cost in each answer. Works in chats right away, and in Codex for work in a project.</p>'

    gap = 8 if small else (9 if more else 13)
    inner = crumb + f'<div style="display: flex; flex-direction: column; gap: {gap}px">{spend_card}{limit_strip}{hosts_card}{foot}</div>'
    return column(inner, small, wide=680 if small else 840, pad=10 if small else (14 if more else 20))

def OpenRouterKey(small=False, more=False, mode="Light"):
    p = Page()
    btn = f'<a href="AddOpenRouter.dc.html" style="{SEC}">{p.ic("plus", 16)}Add an account</a>'
    frame = sidebar(p, "crew", small) + main(crewhead("accounts", btn, small=small) + openrouter_key_body(p, small, more))
    label = "OpenRouter account, with More options open" if more else "OpenRouter account and key"
    return page(label, p, frame, small, mode=mode)

# ------------------------------------------------ 6. PlacesMore (Places with More options open)
def PlacesMore():
    """The approved Places page with its More options (6) opened: the four other kinds of work,
    Only in the cloud, and Where Nonlinear's data lies."""
    p = Page()
    h = lambda t, more="", top=0: f'<div style="display: flex; align-items: center; gap: 2px; min-height: 30px; margin: {top}px 0 7px"><h2 style="margin: 0; font-size: 15px; font-weight: 700">{t}</h2>{more}</div>'
    top = h("Where your work is saved", info("Places") + f'<span style="flex: 1"></span><a href="AddPlace.dc.html" style="{SEC}">{p.ic("plus", 16)}Add a place</a>')

    row = lambda inner, first=False: f'<li style="display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 0 12px 0 16px; {"" if first else "border-top: 1px solid var(--line)"}">{inner}</li>'
    files = row(f'<span style="flex: 1; {B}">Files that agents make</span>{select(p, MAC, p.ic("mac", 15, MUT), label="Files that agents make: " + MAC)}', True)
    may = row(f'<span style="flex: 1; {B}">Agents may add places, and take things away there</span>{switch(False, "No")}')
    backups_row = row(f'<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="display: block; {B}">Backups</span><span style="display: block; {SMALL}; {MUT}">Backups have a page of their own.</span></span><a href="Backups.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Open Backups</a>')
    fold_bar = fold(p, "More options", "5", "By kind of work, and what leaves this Mac. You don’t need these.", open_=True).replace("min-height: 43px", "min-height: 36px")

    also = lambda kind: f'<button aria-haspopup="listbox" aria-label="{kind}: also a copy in" style="border: 0; padding: 0 4px; height: 30px; background: none; {SMALL}; font-weight: 400; white-space: nowrap; {MUT}">Also a copy in …</button>'
    def kind_row(name):
        return (
            f'<li style="display: flex; align-items: center; gap: 14px; min-height: 38px; padding: 0 12px 0 41px; border-top: 1px solid var(--line)">'
            f'<span style="flex: 1; {B}">{name}</span>'
            f'{select(p, MAC, p.ic(MARK[MAC], 15, MUT), label=f"{name}: {MAC}")}'
            f'{also(name)}'
            f'</li>'
        )
    kind_rows = "".join(kind_row(k) for k in ("Documents", "Attachments", "Conversations"))
    cloud_only = (
        f'<li style="display: flex; align-items: center; gap: 14px; padding: 8px 12px 9px 41px; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<span style="display: block; {B}">Only in the cloud, not on this Mac</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Without internet you can’t open it then. Only for places that confirm arrival.</span>'
        f'</span>'
        f'{rad(p, "Only in the cloud, not on this Mac", "Never", "Never", "After 30 days", "Other…", "Once arrived", pad=8)}'
        f'</li>'
    )
    data_lies = (
        f'<li style="display: flex; align-items: center; gap: 14px; padding: 8px 12px 9px 41px; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<span style="display: block; {B}">Where Nonlinear’s data lies</span>'
        f'<span style="display: block; {SMALL}; {MUT}">If that disk is away, Nonlinear can’t open.</span>'
        f'</span>'
        f'<span style="display: inline-flex; align-items: center; gap: 10px">'
        f'<span style="display: inline-flex; align-items: center; gap: 6px; {SMALL}; font-weight: 600">{p.ic("mac", 15, MUT)}This Mac</span>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Another folder…</button>'
        f'</span>'
        f'</li>'
    )
    more_sec = f'<li style="border-top: 1px solid var(--line)">{fold_bar}<ul aria-label="More options for all projects" style="{UL}">{kind_rows}{cloud_only}{data_lies}</ul></li>'
    forall_open = f'<ul aria-label="For all projects" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{files}{may}{backups_row}{more_sec}</ul>'
    return page("Places, with More options open", p, prefs(p, "places", column(top + placelist(p) + h("For all projects", top=12) + forall_open, pad=16, wide=820)))

# ------------------------------------------------ 7. ProfileMineMore (ProfileMine with More options open)
def ProfileMineMore():
    """Your own profile (ProfileMine) with More options (7) opened: what you do, status,
    pronouns (empty, never guessed), time zone, usual hours, links, and Ask me about, each with Who can see this."""
    p = Page()
    lab = lambda t, more="": f'<span style="display: flex; align-items: center; gap: 1px; margin-bottom: 5px; {B}">{t}{more}</span>'
    picture = f'<div style="flex: none; display: flex; flex-direction: column; align-items: center; gap: 9px">{p.av("Fred", 104)}<button aria-haspopup="menu" style="{SEC}; height: 30px; padding: 0 10px">Change…</button></div>'
    fields = f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 13px"><div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px"><div>{lab("Name")}{write("Fred", label="Name")}</div><div>{lab("Username", info("Username"))}{write(f"<span style=\"{MUT}\">@</span>fred", label="Username")}</div></div><div>{lab("About you")}{write("I look after Nonlinear. Ask me about claims, and about why the board looks the way it does.", high=56, label="About you")}</div></div>'
    top = f'<div style="display: flex; gap: 26px">{picture}{fields}</div>'

    line = lambda i, what, shown, who, n="": f'<li style="display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 0 12px 0 16px; {"border-top: 1px solid var(--line)" if i else ""}"><span style="flex: 1; min-width: 0; line-height: 1.35"><span style="{B}">{what}</span>{f"<span style=\"display: block; {SMALL}; {MUT}\">{shown}</span>" if shown else ""}</span>{sees(p, what.lower(), who, n)}</li>'
    all_ = f"{SHARED} people"
    parts = [
        line(0, "Picture, name and username", "", WHO[2], all_),
        line(1, "About you", "", WHO[2], all_),
        line(2, "E-mail", "fred@example.com", WHO[0]),
        line(3, "What you work on now, and your agents", "", WHO[1], "Nora and Tomas"),
        line(4, "Recent pull requests and repositories", "3 pull requests, 2 repositories", WHO[2], all_),
        line(5, "Numbers from Usage and stats", "3 of 9 shown: issues finished, the year in squares, checks passed", WHO[2], all_),
        line(6, "Pinned", "A page and a canvas", WHO[2], all_),
    ]
    head = f'<div style="display: flex; align-items: center; gap: 10px; margin: 24px 0 9px"><h2 style="display: flex; align-items: center; gap: 1px; margin: 0; font-size: 15px; font-weight: 700">What others see{info("Who can see this")}</h2><span style="flex: 1"></span><button style="{SEC}; height: 30px; padding: 0 10px">Take it from GitHub…</button><a href="ProfileSeen.dc.html" style="{SEC}; height: 30px; padding: 0 10px">See it as others do</a></div>'
    seen = f'<ul aria-label="What others see" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{"".join(parts)}</ul>'

    # The 7 folded fields named on ProfileMine, each with Who can see this (all "Only me" at first, matching WhoSeesWhat).
    def field_box(val, label, placeholder=False, wide="264px"):
        style_v = MUT if placeholder else ""
        return f'<div role="textbox" aria-label="{label}" style="box-sizing: border-box; width: {wide}; max-width: 100%; height: 30px; padding: 4px 10px; border: 1px solid var(--line); border-radius: 7px; background: var(--panel); --ko: var(--panel); line-height: 20px; {style_v}">{val}</div>'
    def opt_row(i, name, control, thing, sub=""):
        sub_h = f'<span style="display: block; {SMALL}; {MUT}">{sub}</span>' if sub else ""
        return (
            f'<li style="box-sizing: border-box; display: grid; grid-template-columns: 152px minmax(0, 1fr) auto; align-items: center; gap: 12px; min-height: 44px; padding: 5px 12px 5px 16px{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
            f'<span style="line-height: 1.3"><span style="{B}">{name}</span>{sub_h}</span>'
            f'<div style="display: flex; align-items: center; gap: 8px; min-width: 0">{control}</div>'
            f'{sees(p, thing, WHO[0])}'
            f'</li>'
        )
    quiet_val = lambda t, btn: f'<span style="{MUT}">{t}</span><button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">{btn}</button>'
    seven = [
        opt_row(0, "What you do", field_box("Looks after Nonlinear", "What you do"), "what you do"),
        opt_row(1, "Status", quiet_val("None set", "Set a status…"), "your status", "Ends by itself, or never"),
        opt_row(2, "Pronouns", field_box("Leave empty if you like", "Pronouns", placeholder=True), "your pronouns"),
        opt_row(3, "Time zone", f'<span>From this Mac <span style="{SMALL}; {MUT}">(New York, 2:44 PM)</span></span><button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Change…</button>', "your time zone"),
        opt_row(4, "Usual hours", quiet_val("Not set", "Set hours…"), "your usual hours"),
        opt_row(5, "Links", quiet_val("None yet", "Add a link…"), "your links"),
        opt_row(6, "Ask me about", field_box("claims, the board", "Ask me about"), "what to ask you about"),
    ]
    fold_bar = fold(p, "More options", 7, "What you do, a status, pronouns, time zone, usual hours, links, “Ask me about”. You don’t need these.", open_=True, pad=2).replace("min-height: 43px", "min-height: 36px")
    folded = f'<div style="margin-top: 6px">{fold_bar}<ul aria-label="More profile options" style="{UL}; margin-top: 4px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{"".join(seven)}</ul></div>'

    saved_bar = f'<span role="status" style="display: flex; align-items: center; gap: 7px; {SMALL}; {MUT}">{p.ic("check", 15)}Everything is saved</span>'
    body = prefs(p, "you", column(top + head + seen + folded, pad=24, up=184), saved_bar) + thumb(180, 620)
    return page("Your own profile, with More options open", p, body)

# ------------------------------------------------ Export rows for build.py (set rest1)
CR = [
 [("SettingCareful", "A careful choice, as at first", SettingCareful, False),
  ("SettingCarefulChanged", "A careful choice, after it was changed", lambda: SettingCareful(after=True), False),
  ("SettingCarefulDark", "A careful choice, dark", lambda: SettingCareful(mode="Dark"), False),
  ("AddOpenRouterWaits", "Adding OpenRouter: waiting on the browser", AddOpenRouterWaits, False),
  ("OpenRouterKey", "OpenRouter account and key", OpenRouterKey, False),
  ("OpenRouterKeyDark", "OpenRouter account and key, dark", lambda: OpenRouterKey(mode="Dark"), False),
  ("OpenRouterKeySmall", "OpenRouter account and key, small window", lambda: OpenRouterKey(small=True), True)],
 [("OpenRouterKeyMore", "OpenRouter account, with More options open", lambda: OpenRouterKey(more=True), False),
  ("PlacesMore", "Places, with More options open", PlacesMore, False),
  ("ProfileMineMore", "Your own profile, with More options open", ProfileMineMore, False)],
]
CR = [[(name, title_, told(draw), small) for name, title_, draw, small in row] for row in CR]
