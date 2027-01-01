"""Preferences > Token use, December 18, 2026. Set tokens31."""
import chat_messages as chat
from at_api_prices import units, price_tip
import settings_list
import usage
from accounts import LINK, QUIET, footer, title
from accounts_more import swap
from agents_may import value
from chats import SMALL
from keys import rad
from kit import PRIM, SEC, Page, dialog, newest, veil
from routing import B, INFO, card, column, flip, info, told
from screens import MUT
from tools_more import fold_row, sec_h

PRESETS = ("Use less", "Balanced", "Best results")
# Only the five changes from Balanced. Both choices ask for one review.
CHANGES = [
    ("Effort", "Model default", "One step lower"),
    ("Helpers", "As in its own app", "Off"),
    ("Suggest a new chat", "80% context used", "70% context used"),
    ("Room messages", "2 earlier messages", "Mentions and questions only"),
    ("Tools described at the start", "Up to 20", "Up to 5"),
]


def preferences(p, small):
    you, rows = settings_list.PREF_GROUPS[0]
    groups = [(you, [*rows, ("permissions", "Permissions", "AgentsMay.dc.html"),
                     ("chats", "Chats", "ChatAroundSet.dc.html"), ("ai", "By AI", "AgentsMay.dc.html#by-ai"),
                     ("tokens", "Token use", "TokenUse.dc.html")]), *settings_list.PREF_GROUPS[1:]]
    cross = ("crew", "Crew and accounts", "CrewList.dc.html")
    side = swap(settings_list.settings_side(p, "prefs", "tokens", small),
                settings_list._group_list_html(p, settings_list.PREF_GROUPS, "tokens", cross, small),
                settings_list._group_list_html(p, groups, "tokens", cross, small))
    return swap(side, "overflow: hidden; padding-bottom: 6px", "overflow: auto; padding-bottom: 6px")


def breakdown(p, custom, small):
    # The project has enough finished issues to show an average.
    total = 1_200_000 if custom else 2_400_000
    shares = (28, 20, 15, 13, 9, 6, 5, 4) if custom else (26, 22, 16, 14, 8, 6, 5, 3)
    names = ("Conversation so far", "Files and pages", "Thinking and answers", "Tools", "Rules and memory", "Helpers", "Reviews", "Room messages")
    counts = {name: total * pct // 100 for name, pct in zip(names, shares)}
    assert sum(counts.values()) == total and sum(shares) == 100
    most = max(counts.values())
    rows = [(name, usage.token_bar(n, most, width=116, number=f"about {n:,}"), f"{100*n//total}%") for name, n in counts.items()]
    detail = "Counted since 8:00 AM"
    if custom:
        finished = 12
        detail = f"{finished} finished issues · {total // finished:,} tokens per finished issue"
    else:
        rows.append((f'<span style="{MUT}">Gemini CLI</span>', f'<span style="{MUT}">Not known</span>'))
    # The other drawings number their tips by position in INFO.
    INFO["Tokens"] = "Pieces of text that an AI reads and writes. Your plan or key pays for them."
    try:
        amount = f'<span style="display: inline-flex; align-items: center; gap: 3px; {B}">{total:,}{info("Tokens")}</span>'
    finally:
        del INFO["Tokens"]
    switch = (f'<span style="display: inline-flex; align-items: center; gap: 5px">'
              f'{units(p, small=small)}{price_tip()}'
              f'<a href="Usage.dc.html" style="{LINK}; {SMALL}; margin-left: 4px">Usage and stats</a></span>')
    head = sec_h("Last 7 days", detail, amount + switch, top_m=16, small=small)
    table = usage.table([("Source", "174px", 0), ("Tokens", "auto", 1), ("Share", "64px", 1)], rows, 23 if small else 25)
    return head + table, counts


def settings(p, counts, custom, small):
    rows = []

    def row(name, measured, note, page, link, control, changed=False):
        reset = (f'<div style="{SMALL}; {MUT}">Changed for this project · '
                 f'<button aria-label="Reset {name}" style="{LINK}">Reset</button></div>') if changed else ""
        rows.append(
            f'<li style="display: flex; align-items: center; gap: 10px; padding: 8px 12px 8px 16px; '
            f'{"border-top: 1px solid var(--line)" if rows else ""}">'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4"><strong style="{B}">{name}</strong>'
            f'<span style="margin-left: 10px; {SMALL}; {MUT}">about {counts[measured]:,} tokens</span>'
            f'<div style="{SMALL}; {MUT}">{note} <a href="{page}.dc.html" style="{LINK}">Also in {link}</a></div>{reset}</div>'
            f'{control}</li>')

    row("When to suggest a new chat", "Conversation so far", "If earlier, a summary can leave out details.", "ChatAroundSet", "Chats",
        value(p, "Suggest a new chat at", "80% context used"))
    row("Effort", "Thinking and answers", "If lower, the AI may miss details on harder tasks.", "ChatTune", "Tuning",
        value(p, "Effort", "Model default"))
    row("Tools described at the start", "Tools", "If fewer, the AI has to look up more tools first.", "ToolsUpdated", "Tools and skills",
        rad(p, "Tools described at the start", "Up to 5" if custom else "Up to 20",
            "Up to 20", "Up to 5", "All", pad=8), custom)
    helpers = (f'<div style="display: flex; align-items: center; gap: 6px">'
               f'{value(p, "Helpers", "As in its own app")}<span style="{SMALL}">Ultracode</span>{flip(False, "Ultracode")}</div>')
    row("Helpers", "Helpers", "If off, one AI does all the work.", "ChatTunes", "Tuning", helpers)
    row("Reviewers", "Reviews", "If fewer, problems can be missed.", "Reviewers", "Proof",
        rad(p, "Number of reviews", "1", "1", "2", "3", "Custom…", pad=8))
    rows.append(fold_row(p, "Show 3 more", "", "Memory, rule files and room messages", compact=True))
    return sec_h("Settings", "Last 7 days on this Mac", small=small) + card(rows, "Settings")


def suggestion(p):
    return (f'<section aria-label="Suggestion" style="display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px; '
            f'padding: 14px 0 18px"><span style="flex: 1 0 280px; line-height: 1.45">Sentry was on in 14 chats and used in none. '
            f'Turn it off for new chats?</span><button style="{SEC}">Turn off for new chats</button>'
            f'<button style="{QUIET}">Not now</button>'
            f'<button style="{QUIET}; padding: 0 4px" aria-label="Dismiss this suggestion for good" '
            f'title="Don’t suggest this again">{p.ic("close", 13)}</button></section>')


def confirm():
    label = "Use less"
    changes = []
    for name, before, after in CHANGES:
        changes.append(
            f'<li style="display: grid; grid-template-columns: 1.1fr 1fr 16px 1.4fr; align-items: center; '
            f'gap: 10px; min-height: 44px; padding: 0 14px; {"border-top: 1px solid var(--line)" if changes else ""}">'
            f'<strong style="{B}">{name}</strong><span style="{MUT}">{before}</span>'
            f'<span style="{MUT}">→</span><span>{after}</span></li>')
    inner = (title(label, "All chats") + '<div style="padding: 16px 20px">' + card(changes, "Changes") +
             '<p style="margin: 14px 0 0">This doesn\'t change permissions, memory or your models.</p></div>' +
             footer("You can undo these changes.", "Cancel", f'<button style="{PRIM}">Change {len(changes)} settings</button>'))
    return veil(dialog(label, 688, inner), 176)


def TokenUse(small=False, mode="Light", custom=False, less=False):
    p = Page()
    scope = value(p, "Show token use for", "Claims and status" if custom else "All chats")
    apply = "" if custom else f'<button aria-haspopup="dialog" aria-expanded="false" style="{SEC}">Apply to all…</button>'
    choices = rad(p, "Token use", "" if custom else "Balanced", *PRESETS)
    if custom:
        choices = choices.replace('tabindex="-1"', 'tabindex="0"', 1) + f'<strong style="{B}">Custom</strong>'
    choices = choices.replace('<button role="radio"', '<button aria-haspopup="dialog" aria-expanded="false" role="radio"')
    if less:
        choices = choices.replace('aria-expanded="false"', 'aria-expanded="true"', 1)
    top = (f'<div style="display: flex; align-items: center; gap: 12px">{scope}'
           f'<span style="flex: 1"></span>{choices}</div>')
    numbers, counts = breakdown(p, custom, small)
    content = top + numbers + settings(p, counts, custom, small) + ("" if custom else suggestion(p))
    body = swap(column(content, small, wide=780, pad=18), '<div style="flex: 1; min-height: 0; overflow: hidden;',
                '<div role="region" aria-label="Token use" tabindex="0" style="flex: 1; min-height: 0; overflow: auto;')
    return chat.window(p, "Token use", settings_list.page_bar("Token use", apply, small) + body, small, mode,
                       confirm() if less else "", opened=[(p.ic("display", 17), "Preferences", True)],
                       side=preferences(p, small))


tokens31 = [
    [("TokenUse", "Token use", TokenUse, False),
     ("TokenUseDark", "Token use, dark", lambda: TokenUse(mode="Dark"), False),
     ("TokenUseSmall", "Token use, smallest window", lambda: TokenUse(True), True)],
    [("TokenUseLess", "Use less, before confirming", lambda: TokenUse(less=True), False),
     ("TokenUseCustom", "Token use for one project", lambda: TokenUse(custom=True), False)],
]
tokens31 = [[(name, caption, newest(told(draw)), small) for name, caption, draw, small in row] for row in tokens31]
