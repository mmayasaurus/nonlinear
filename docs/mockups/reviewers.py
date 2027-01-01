"""Reviews before pull requests and sharing a page with agents. December 18, 2026."""
import chat_messages as chat
import docs_pages as docs
import held_together as share
import openrouter
import routing
import teams_and_agents as tabs
import ways_more
import who_checks
from accounts import LINK, QUIET, footer, title
from accounts_more import CODEX, ONE, TWO, on, swap
from chats import SMALL, UL
from daily import DOWN
from keys import KEYS_DATA, lim_fmt, rad, spent_fmt
from kit import PRIM, SEC, Page, dialog, newest, sidebar, veil
from routing import B, flip
from screens import MUT
from teams import GRIP


# Use the same key and models as Keys and ModelList.
_, _, _, spent, limit, *_ = next(row for row in KEYS_DATA if row[0] == "OpenRouter")
LEFT = f"{spent_fmt(limit - spent)} of {lim_fmt(limit)} left this month"
SECOND = openrouter.FEATURED[0]
LOCAL = openrouter.FREE_ONE[0]


def reviewer_row(p, number, name, detail, cost, small):
    handle = (f'<button aria-label="Move {name} up or down" title="Move with the arrow keys" '
              f'style="{QUIET}; cursor: grab; padding: 0 5px">{GRIP}</button>')
    return (
        f'<li style="display: flex; align-items: center; gap: 9px; min-height: {34 if small else 38}px; '
        f'padding: 0 9px; {"border-top: 1px solid var(--line)" if number > 1 else ""}">'
        f'{handle}<span style="{MUT}">{number}.</span>'
        f'<button aria-haspopup="dialog" aria-expanded="false" aria-label="Edit reviewer {number}, {name}, {detail}" '
        f'style="{QUIET}; flex: 1; padding: 0; gap: 8px; justify-content: flex-start">'
        f'<strong style="color: var(--ink)">{name}</strong><span style="{SMALL}; {MUT}">{detail}</span>{DOWN(p, 11)}</button>'
        f'<span style="{SMALL}; {MUT}">{cost}</span>'
        f'<button aria-label="Remove {name}" style="{QUIET}; padding: 0 5px">{p.ic("close", 13, MUT)}</button></li>'
    )


def review_settings(p, small, adding):
    label = "Review before pull requests"
    count = "Number of reviews"
    skip = "Skip the AI that wrote it"
    number = rad(p, count, "1", "1", "2", "3", "Custom…", pad=8)
    line = "display: flex; align-items: center; gap: 12px"
    rows = [
        ("Gemini", "Default", openrouter.formatModelPrice("plan")),
        (SECOND, "OpenRouter", f"{openrouter.formatModelPrice(openrouter.FEATURED[5])} · about 6 cents a review"),
        (LOCAL, "On this Mac", "Free · Reads only"),
    ]
    return (
        f'<li style="padding: {7 if small else 10}px {13 if small else 16}px; border-top: 1px solid var(--line); '
        f'background: var(--well); --ko: var(--well)">'
        f'<div style="{line}; justify-content: space-between"><strong style="font-size: 15px">{label}</strong>{flip(True, label)}</div>'
        f'<div style="{line}; flex-wrap: wrap; margin: 3px 0 10px"><span style="{B}">{count}</span>{number}'
        f'<span style="{MUT}; {SMALL}">Reviews use the reviewer’s plan or key.</span></div>'
        f'<div style="{line}; justify-content: space-between; margin: 0 0 6px"><h3 style="margin: 0; font-size: 14px">Reviewers</h3>{openrouter.price_head()}</div>'
        f'<ol aria-label="Reviewers" style="{UL}; border: 1px solid var(--line); border-radius: 8px; '
        f'background: var(--card); --ko: var(--card)">'
        + "".join(reviewer_row(p, i, *row, small) for i, row in enumerate(rows, 1)) +
        f'</ol><div style="{line}; justify-content: space-between; {SMALL}; {MUT}; margin-top: 6px">'
        f'<span>OpenRouter · {LEFT}</span>{openrouter.more_link(SECOND)}</div>'
        f'<div style="{SMALL}; {MUT}; margin-top: 3px">{openrouter.formatModelPrice(openrouter.FEATURED[5], pages=True)}</div><div style="{line}; margin-top: 6px">{flip(True, skip)}{skip}'
        f'<button aria-haspopup="dialog" aria-expanded="{str(adding).lower()}" style="{SEC}; margin-left: auto; '
        f'height: 28px; {SMALL}">{p.ic("plus", 14)}Add reviewer…</button></div></li>'
    )


def reviewer_picker(p):
    def option(name, note="", face="", highlighted=False):
        focus = 'aria-current="true"' if highlighted else ""
        look = "background: var(--sel); --ko: var(--sel)" if highlighted else ""
        return (f'<li><button {focus} style="{QUIET}; {look}; width: 100%; height: 29px; padding: 0 12px; gap: 9px; '
                f'justify-content: flex-start">{face}<span style="color: var(--ink); {B}">{name}</span>'
                f'<span style="margin-left: auto; {SMALL}; {MUT}">{note}</span></button></li>')

    def group(name, options, hint=""):
        return (f'<li><h3 style="margin: 0; display: flex; align-items: center; justify-content: space-between; '
                f'padding: 4px 12px; {SMALL}; background: var(--well); border-block: 1px solid var(--line)">'
                f'{name}<span style="{MUT}; font-weight: 400">{hint}</span></h3>'
                f'<ul aria-label="{name}" style="{UL}">{options}</ul></li>')

    find = (f'<label style="display: flex; align-items: center; gap: 9px; margin: 14px 20px; padding: 0 11px; '
            f'height: 34px; border: 1.5px solid var(--acc); border-radius: 8px">{p.ic("search", 16, MUT)}'
            f'<input type="search" aria-label="Find a reviewer" placeholder="Find a reviewer" '
            f'style="flex: 1; border: 0; background: none; padding: 0"></label>')
    accounts = "".join(group(name, option("Default", model), openrouter.formatModelPrice("plan")) for name, model in (
        (ONE, "Opus 5.6"), (TWO, "Opus 5.6"), ("ChatGPT", SECOND), ("Gemini", "")))
    models = "".join(option(name, openrouter.formatModelPrice(price) + ("" if tools else " · Reads only"), highlighted=name == SECOND)
                     for name, _, _, tools, _, price, *_ in openrouter.MODELS)
    more = f'<li><button aria-expanded="false" style="{LINK}; margin: 5px 12px 8px; {SMALL}">Show {openrouter.ALL - len(openrouter.MODELS)} more</button></li>'
    agents = "".join(option(name, "ChatGPT" if account == CODEX else account, p.av(name, 21))
                     for account in (ONE, TWO, CODEX) for name in on(account))
    choices = (accounts + group("OpenRouter", models + more, LEFT) +
               group("On this Mac", option(LOCAL, "Free · Reads only", p.ic("mac", 17, MUT))) +
               group("Your agents", agents))
    inner = (title("Add reviewer") + find +
             f'<div style="margin: 0 20px 7px">{openrouter.price_head()}</div>' +
             f'<ul tabindex="0" aria-label="Available reviewers" style="{UL}; margin: 0 20px 14px; max-height: 538px; '
             f'overflow: auto; border: 1px solid var(--line); border-radius: 9px">{choices}</ul>' +
             openrouter.price_detail(openrouter.FEATURED, inset=20) +
             footer("Adding a paid reviewer lets it use the key up to its limit.", "Cancel", ""))
    return veil(dialog("Add reviewer", 602, inner), 32)


def Reviewers(small=False, mode="Light", adding=False):
    p = Page()
    body = who_checks.proof_body(p, small, review_settings(p, small, adding))
    body = swap(body, '<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center;',
                '<div tabindex="0" role="region" aria-label="Proof settings" style="flex: 1; min-height: 0; overflow: auto; display: flex; justify-content: center;')
    opened = [(p.ic("display", 17), "Team settings", True), tabs.chat_tab(p, "Merino")]
    return chat.window(p, "Review before pull requests", body, small, mode, reviewer_picker(p) if adding else "",
                       opened, sidebar(p, "team", small))


def ReviewersAdd():
    return Reviewers(adding=True)


def ReviewRunning():
    p = Page()
    body = ways_more.issue38_body(p)
    steps = ["Build", "Commands", "Review", "Pull request", "Check", "Merge"]
    progress = routing.waybar(p, at=steps.index("Review"), steps=steps, who={**routing.WHO, "Build": "Merino", "Review": "1 of 2"})
    body = swap(body, routing.waybar(p), progress)
    first = routing.review_line(p, "progress", "<strong>Gemini found 3 problems, Merino is fixing them</strong>",
                                "An issue opened today shows “0 days” instead of “Today”.", "6 min")
    waiting = routing.review_line(p, "todo", f"<strong>{SECOND}</strong> · OpenRouter", openrouter.formatModelPrice(openrouter.FEATURED[5]) + " per 1M tokens", "Waiting for fixes")
    review = (f'<div style="margin-top: 21px; padding: 12px 15px 11px; border: 1px solid var(--line); '
              f'border-radius: 10px; background: var(--card); --ko: var(--card)">'
              f'<h3 style="margin: 0 0 8px; font-size: 15px">Review before pull requests</h3>'
              f'<ol style="{UL}">{first}{waiting}</ol>'
              f'<p style="margin: 0; padding-top: 8px; border-top: 1px solid var(--line)">The pull request opens after this</p></div>')
    body = swap(body, routing.rounds(p), review)
    body = swap(body, "Step 4 of 10", f"Step {steps.index('Review') + 1} of {len(steps)}")
    body = swap(body, "Its way: Careful", "Its way: Usual")
    body = swap(body, ">Careful<", ">Usual<")
    body = swap(body, "No pull request yet. Nonlinear opens it after the second opinion.", "Waiting for both reviews before opening the pull request.")
    body = swap(body, "Only the plan", "Plan first, then key")
    body = swap(body, "You gave it to Madder, on Codex", "You assigned it to Merino on Claude")
    body = swap(body, "Madder built it, and your 3 commands ended well", "Merino finished the change. All 3 commands passed.")
    for size in (22, 44):
        body = swap(body, p.av("Madder", size), p.av("Merino", size))
    body = swap(body, "Madder has this", "Merino has this")
    body = swap(body, "Helping with tests. Only Madder finishes NON-38, and Shetland won’t review or check it.",
                "Shetland helped with tests, so can’t review or check this issue. Merino will finish it.")
    opened = [(p.st("progress", 17), "NON-38", True), tabs.chat_tab(p, "Merino")]
    return chat.window(p, "Review in progress", body, opened=opened, side=sidebar(p, "board"))


def PageShareAgents(small=False, decisions=False):
    p = Page()
    side, body = share.share_page_parts(p, small)
    choices = [
        ("Can’t see it", "Only you can see this page."),
        ("Can read", "All agents in Claims and status can read this page."),
        ("Can suggest", "Agents in this project can suggest changes for you to review."),
        ("Can write", "All agents in Claims and status can read and edit this page."),
        ("Only some…", "Only the agents and AIs you choose can see this page."),
    ]

    def option(i, name, note):
        chosen = name == "Only some…"
        row = share.share_option(name, note, chosen, i == 0)
        row = swap(row, 'role="radio"', f'role="radio" tabindex="{0 if chosen else -1}"')
        if small:
            row = row.replace("9px 14px 10px", "6px 14px").replace(f'<br><span style="{SMALL}; {MUT}">{note}</span>', "")
        return row

    def picked(name, access="Can read"):
        rights = rad(p, f"Access for {name}", access, "Can read", "Can suggest", "Can write", pad=8)
        return (f'<li style="display: flex; align-items: center; gap: 9px; min-height: 35px">'
                f'{p.av(name, 20)}<span style="flex: 1; {B}">{name}</span>{rights}'
                f'<button aria-label="Remove {name}" style="{QUIET}; padding: 0 6px">{p.ic("close", 12, MUT)}</button></li>')

    agents = (f'<section aria-label="Your agents"><h3 style="font-size: 15px; margin: 0 0 9px">Your agents</h3>'
              f'<ul role="radiogroup" aria-label="Page access" style="{UL}; border: 1px solid var(--line); '
              f'border-radius: 9px; overflow: hidden">' +
              "".join(option(i, *c) for i, c in enumerate(choices)) +
              f'</ul><ul aria-label="Selected agents" style="{UL}; margin: 6px 0">'
              f'{picked("Merino", "Can write" if decisions else "Can read")}{picked("Shetland", "Can suggest")}</ul>'
              f'<button aria-haspopup="dialog" aria-expanded="false" style="{LINK}; {SMALL}">Add agent or AI…</button></section>')
    send = (f'<section aria-label="Send to…" style="border-top: 1px solid var(--line); padding-top: 12px">'
            f'<div style="display: flex; align-items: center; gap: 12px"><h3 style="margin: 0; font-size: 15px">Send to…</h3>'
            f'<button aria-label="Choose an agent, chat or room. Merino selected" aria-haspopup="listbox" aria-expanded="false" '
            f'style="{SEC}; padding: 0 9px; height: 29px">{p.av("Merino", 20)}Merino{DOWN(p, 12)}</button></div>'
            f'<div style="display: flex; gap: 8px; margin-top: 9px">'
            f'<input aria-label="Message for Merino" value="Can you check when a claim ends?" style="flex: 1; min-width: 0; '
            f'padding: 0 10px; background: var(--card); border: 1px solid var(--line); border-radius: 7px">'
            f'<button style="{PRIM}">Send link</button></div></section>')
    if decisions:
        agents += (f'<section style="border-top: 1px solid var(--line); padding-top: 12px">'
                f'<h3 style="font-size: 15px; margin: 0">Who can decide on suggestions</h3>'
                f'<p style="{SMALL}; {MUT}; margin: 6px 0">You and people who can write. Agents can’t decide on changes they wrote or helped with.</p>'
                + "".join(f'<div style="display: flex; align-items: center; gap: 8px; min-height: 34px">{p.av(name, 20)}'
                          f'<span style="flex: 1">{name}</span>{flip(name == "Merino", f"Let {name} accept or decline suggestions on this page")}</div>'
                          for name in ("Merino", "Shetland")) + '</section>')
    label = f"Share “{docs.TITLE}”"
    people = swap(share.other_people_off(), " Nothing leaves this Mac.", "")
    inner = (title(label, "" if small else "Page in Claims and status") +
             f'<div role="region" aria-label="Sharing options" tabindex="0" style="min-height: 0; overflow: auto; '
             f'padding: {10 if small else 14}px 20px; display: flex; flex-direction: column; gap: {9 if small else 15}px">'
             f'{agents}{send}{people}</div>' +
             footer("What an agent reads goes to the company behind it.", "Close", "").replace("display: flex", "flex: none; display: flex", 1))
    opened = [(p.ic("docs", 17), docs.TITLE, True), tabs.chat_tab(p, "Merino")]
    box = swap(dialog(label, 580, inner), "width: 580px", "width: 580px; max-height: 100%; display: flex; flex-direction: column")
    return chat.window(p, label, body, small, over=veil(box, 18 if small else 76),
                       opened=opened, side=side)


review31 = [
    [("Reviewers", "Review before pull requests", Reviewers, False),
     ("ReviewersDark", "Review before pull requests, dark", lambda: Reviewers(mode="Dark"), False),
     ("ReviewersSmall", "Review before pull requests, smallest window", lambda: Reviewers(True), True)],
    [("ReviewersAdd", "Add reviewer", ReviewersAdd, False),
     ("ReviewRunning", "Review in progress", ReviewRunning, False)],
    [("PageShareAgents", "Share a page with agents", PageShareAgents, False),
     ("PageShareAgentsSmall", "Share a page with agents, smallest window", lambda: PageShareAgents(True), True)],
]
review31 = [[(name, caption, newest(routing.told(draw)), small) for name, caption, draw, small in row] for row in review31]
