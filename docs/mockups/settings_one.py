"""One Settings list for the app, a separate one for a team, and Crew in the app."""
import accounts
import keys
import needs_you
import reviewers
import rooms_more
import settings_list
import yours
from accounts import LINK, QUIET
from accounts_more import CODEX, ONE, TWO, FULLEST, gauge, on, swap
from agents_may import value
from chats import SMALL
from context_refresh import AUTO, amount
from daily import DOWN
from finding import setrow
from keys import rad
from kit import Page, PRIM, SEC, WINDOW, dialog, kbd, main, newest, sidebar, veil, wave, wrap
from rest import saved
from routing import card, column, flip, fold, told
from screens import MUT
from teams import row, write
from tools_more import fold_row


SETTINGS = [
    ("App", [
        ("general", "General", "SettingsOne.dc.html"),
        ("appearance", "Appearance", "SettingsAppearanceOne.dc.html"),
        ("notifications", "Notifications", "SettingsNotifications.dc.html"),
        ("search", "Search", "SettingsSearch.dc.html"),
        ("backups", "Backups", "Backups.dc.html"),
    ]),
    ("Agents", [
        ("permissions", "Permissions", "AgentsMay.dc.html"),
        ("chats", "Chats and memory", "SettingsChats.dc.html"),
        ("rules", "Rules", "RulePage.dc.html"),
        ("tools", "Tools and skills", "ToolsUpdated.dc.html"),
    ]),
    ("AI", [
        ("accounts", "AI accounts", "SettingsAccounts.dc.html"),
        ("models", "Local models", "OwnModels.dc.html"),
    ]),
]
TEAM = [("Nonlinear", [
    ("general", "General", "TeamGeneral.dc.html"),
    ("planning", "Planning", "TeamSettingsList.dc.html"),
    ("fields", "Issue fields", "TeamStatuses.dc.html"),
    ("templates", "Templates", "Templates.dc.html"),
    ("reviews", "Reviews", "TeamReviews.dc.html"),
    ("github", "GitHub", "TeamGitHub.dc.html"),
    ("automations", "Automations", "Automations.dc.html"),
])]

LINE = "display: flex; align-items: center; gap: 8px"
NOTE = f"{SMALL}; {MUT}; line-height: 1.42"
STYLE = """
.nl .settings-section + .settings-section {margin-top: 24px}
.nl .settings-heading {display: flex; align-items: center; gap: 12px; margin-bottom: 9px}
.nl .settings-heading h2 {margin: 0; flex: 1; font-size: 16px; line-height: 22px}
.nl .settings-section > ul > li {box-sizing: border-box}
.nl .settings-section .setting {min-height: 52px !important; padding: 8px 16px !important}
.nl .setting > span:first-child > span + span {margin-top: 3px; line-height: 1.4 !important}
.nl .setting > span:last-child {display: flex; align-items: center; gap: 10px}
.nl .setting > span:last-child > [role=switch] {margin-right: -6px}
.nl .setting > span:last-child > button[aria-haspopup=listbox] {margin-right: -9px}
.nl .compact .setting {min-height: 43px !important; padding-block: 5px !important}
.nl .compact .settings-section + .settings-section {margin-top: 14px}
.nl .compact .settings-heading {margin-bottom: 5px}
.nl .compact .settings-heading h2 {font-size: 15px}
"""


def frame(p, active, body, *, team=False, small=False, height=900, mode="Light", right="", css="", overlay=""):
    groups = TEAM if team else SETTINGS
    area = "Team settings" if team else "Settings"
    title = next(t for _, items in groups for key, t, _ in items if key == active)
    side = settings_list.settings_side(p, area, active, small, sections=groups)
    bar = settings_list.page_bar(title, right or saved(p), small)
    content = column(f'<div class="{"compact" if small else "regular"}" style="padding-bottom: 24px">{body}</div>',
                     small, wide=840, pad=24).replace("overflow: hidden", "overflow: auto", 1)
    width, height = (960, 640) if small else (1440, height)
    window = WINDOW.replace("100vh", f"{height}px") + f"; max-width: {width}px"
    return wrap(f"{area} · {title}", side + main(bar + content) + overlay, p, width, height,
                window, mode=mode, extra_css=STYLE + css)


def heading(title, end=""):
    return f'<div class="settings-heading"><h2>{title}</h2>{end}</div>'


def section(title, lines, end="", note="", after=""):
    head = heading(title, end) if title else ""
    hint = f'<p style="margin: -3px 0 10px; {NOTE}">{note}</p>' if note else ""
    return f'<section class="settings-section">{head}{hint}{card(lines, title or "Your name")}{after}</section>'


def setting(label, control, hint="", first=False):
    return setrow(label, control, hint, first, compact=True).replace("<li ", '<li class="setting" ', 1)


def toggle(label, enabled, hint="", first=False):
    return setting(label, flip(enabled, label), hint, first)


def action(words, to="", style=SEC):
    if to:
        return f'<a href="{to}.dc.html" style="{style}">{words}</a>'
    return f'<button style="{style}">{words}</button>'


def SettingsOne(small=False):
    p = Page()
    shortcut = kbd("⇧", "⌥", "⌘", "N") + action("Change shortcut…", "KeysChoose")
    send = "⌘Enter in comments, Enter in chats"
    body = section("", [setting("Your name", write("Owner", "224px"), "Your agents call you this.", True)])
    body += section("When Nonlinear opens", [toggle("Open at login", False, first=True)])
    body += section("Keyboard", [
        setting("Quick Add", shortcut, "Create an issue from any app on this Mac.", True),
        setting("Send with", value(p, "Send with", send), "Use ⌘Enter for new issues and inline edits."),
    ])
    body += section("Writing", [toggle("Word count while editing", True, first=True)])
    body += section("Setup", [
        setting("Finish setting up", action("Continue…", "SetupChapters"), "3 steps left, including a second backup folder.", True),
        setting("Practice", action("Open Practice", "PracticeBoard") + action("Fill it with…", "PracticeKey"),
                "Try a separate board without changing your work."),
        fold_row(p, "More options", "", "The non command", compact=small),
    ])
    return frame(p, "general", body, small=small)


def SettingsNotifications():
    p = Page()
    body = section("Mac notifications", [
        setting("Allowed on this Mac", action("Open System Settings…"),
                "Your Mac shows these when Nonlinear is in the background.", True),
    ])
    body += section("When an agent needs you", [
        toggle("An agent asks a question", True, first=True),
        toggle("An agent is stuck", True),
        toggle("An agent starts in a new folder", True),
        fold_row(p, "More options", 3, "", open_=True),
        toggle("An agent records an answer for you", False),
        toggle("An agent sends you a message in Rooms", False),
        toggle("Agents need help in Rooms", False),
    ])
    body += section("Issues, projects and pages", [
        toggle("Work needs your review", True, first=True),
        toggle("A person suggests a change to a page", True),
        fold_row(p, "More options", 11, "Issue activity, pull requests, Triage, project updates and votes"),
    ])
    body += section("Nonlinear and accounts", [
        toggle("Nonlinear needs your attention", True, first=True),
        setting("AI account running low", flip(True, "AI account running low"),
                action("Choose when to be notified", "SettingsAccounts", LINK)),
        fold_row(p, "More options", 3, "Automations, page notes and suggested changes from agents"),
    ])
    return frame(p, "notifications", body, css=".nl .regular .setting {min-height: 40px !important; padding-block: 3px !important} .nl .settings-section + .settings-section {margin-top: 18px}")


def SettingsChats(mode="Light"):
    p = Page()
    choice = rad(p, "When a conversation gets long", AUTO, "Remind me", AUTO, "Do nothing")
    at = amount(80, "Percent full", 56) + value(p, "Unit", "% full")
    timing = value(p, "When to refresh", "After shortening the conversation") + amount(2, "Times shortened") + "times"
    body = section("When a conversation gets long", [
        setting("What to do", choice, first=True),
        setting("Refresh at", at, "80% is 160,000 tokens for Merino."),
        setting("When to refresh", timing),
        toggle("Show me the handoff first", False),
    ], note="A handoff uses one more answer. The agent continues in the same chat with a shorter history.")

    def memory(scope, project):
        usual = "As in its own app" if project else "Off"
        rows = [row(f'<strong>{scope}</strong>', 36, first=project, extra="background: var(--well); padding-left: 16px")]
        rows.append(setting("Memory", value(p, scope + ", memory", usual)))
        if project:
            rows.append(setting("Ask before saving memories", value(p, "Ask before saving memories", "Follow chat permissions"),
                                "Only Claude Code can ask before saving."))
        rows.append(setting("Rule files", value(p, scope + ", rule files", usual)))
        return rows

    body += section("Memory and rule files", memory("Work in a project", True) + memory("Just talk", False),
                    note="Changes apply with your next message.")
    body += section("Chat history", [
        setting("Keep imported conversations", value(p, "Keep imported conversations", "90 days"),
                "Only copies you marked for a time limit go to Trash. Originals stay where they are.", True),
        toggle("Also apply this limit to chats started here", False),
    ], action("Refresh", style=LINK), after=(
        f'<p style="{NOTE}; margin: 10px 0 0">24 conversations · 1.8 MB · No chats move to Trash today.</p>'
        f'<p style="{NOTE}; margin: 3px 0 0">Project lead chats and chats with drafts, waiting messages or linked canvases stay here.</p>'))
    return frame(p, "chats", body, mode=mode, height=1100)


def SettingsSearch():
    p = Page()
    body = section("Search", [
        toggle("Use maps and suggest pages for briefings", True, "With this off, search only matches words.", True),
    ])
    body += section("Find by meaning", [
        toggle("Match similar wording", True, "Search runs on this Mac. Your words stay here.", True),
        setting("Search model", value(p, "Search model", "EmbeddingGemma 2"), "All 412 pages are up to date."),
        setting("Downloaded files", action("Remove both downloads…"), "EmbeddingGemma 2 and llama.cpp · 327.2 MB"),
    ], action("Read everything again", style=LINK))
    body += section("Folders to search", [
        toggle("Notes", True, first=True), toggle("Reading", True), toggle("Recipes", False),
    ], note="Agents can only search folders you’ve shared with them.")
    options = fold(p, "More options", 18, "Search model · Results for agents · Maps and briefings")
    body += f'<div style="margin-top: 16px">{card([f"<li>{options}</li>"], "More options")}</div>'
    return frame(p, "search", body)


def SettingsAppearanceOne():
    p = Page()
    modes = rad(p, "Mode", "Match my Mac", "Light", "Dark", "Match my Mac")
    tiles = "".join(yours.tile(p, name, key, key == "fleece") for name, key in yours.TILES if key != "own")
    body = (f'<section class="settings-section">{heading("Theme", modes)}'
            f'<div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px">{tiles}</div></section>')

    colors = "".join(
        f'<button aria-label="Choose color for {label}" aria-haspopup="dialog" style="{QUIET}; flex-direction: column; '
        f'height: auto; gap: 6px; padding: 0; {SMALL}"><span style="width: 34px; height: 34px; border-radius: 9px; '
        f'background: var(--{key}); box-shadow: inset 0 0 0 1px rgba(10,14,20,.16)"></span>{label}</button>'
        for key, label in yours.WELLS)
    body += section("Colors", [row(colors, 86, True, "justify-content: space-between; padding: 0 20px")],
                    rad(p, "Colors for", "Light mode", "Light mode", "Dark mode"))

    body += section("Fonts", [
        setting("Whole app", value(p, "Whole app", "Atkinson Hyperlegible Next"), first=True),
        setting("Text size", rad(p, "Text size", "Usual", "Smaller", "Usual", "Larger")),
        fold_row(p, "More options", 6, "Headings, sidebar, lists, docs, buttons, code"),
    ])

    def icon_set(key, name):
        examples = "".join(p.ic(icon, 17).replace("{{i." + icon + "}}", "#" + key + "-" + icon)
                           for icon in ("inbox", "board", "docs"))
        return f'<span style="{LINE}">{examples}{name}</span>'

    choices = [icon_set(key, name) for key, name in (("p", "Pencil"), ("s", "Stamp"), ("y", "Yarn"))]
    body += section("Icons and row height", [
        setting("Icons", rad(p, "Icons", choices[0], *choices, pad=13), first=True),
        setting("Row height", rad(p, "Row height", "Roomy", "Roomy", "Compact")),
        toggle("Show in the menu bar", True),
        setting("Beside the icon", rad(p, "Beside the icon", "How many wait for you",
                                      "How many wait for you", "The issue in work", "Nothing")),
    ])
    return frame(p, "appearance", body, height=1200, css=yours.CSS,
                 right=value(p, "Saved look", "Fleece") + action("Save this look…"))


def tell(p, name, default=False, opened=False):
    label = "Tell me at 90% used"
    detail = f'<span style="{NOTE}"> · Default from All accounts</span>' if default else ""
    return (f'<button aria-haspopup="dialog" aria-expanded="{str(opened).lower()}" aria-label="{name}, {label}" '
            f'style="{QUIET}; padding: 0; gap: 4px; height: 22px; {SMALL}; '
            f'{"color: var(--acc); font-weight: 600" if opened else ""}">{label}{DOWN(p, 11)}</button>{detail}')


def notice_window(p):
    def notice(n, which):
        return (f'<div style="{LINE}">{amount(n, "Percent used, " + which, 52)}% is used'
                f'<span style="margin-left: auto">{value(p, "Allowance", which)}</span>'
                f'<button aria-label="Remove notice for {which}" style="{QUIET}; padding: 0 3px">{p.ic("close", 14)}</button></div>')
    label = "Notices for " + ONE
    body = (accounts.title(label) +
            f'<div style="padding: 10px 20px 12px; display: grid; gap: 6px">'
            f'{notice(90, "Week")}{notice(75, "5 hours")}'
            f'<div style="{LINE}; margin-top: 4px">{action("Add another", style=LINK)}</div></div>' +
            accounts.footer(action("Use default", style=LINK), "Cancel", action("Save notices", style=PRIM)))
    return dialog(label, 370, body)


def key_limits(p):
    name, _, digits, spent, limit, _, reset, _, _ = keys.KEYS_DATA[0]
    label = "Limits for " + name
    monthly = (f'<div style="{LINE}; justify-content: space-between"><strong>Monthly limit</strong>'
               f'<span style="{LINE}">$ {amount(limit, "Monthly limit in dollars", 82)}</span></div>'
               f'<div style="{NOTE}">{keys.spent_fmt(spent)} spent · New month on {reset}</div>')

    def notice(number, unit, description):
        return (f'<div style="{LINE}">{amount(number, description, 82)}{unit} {description}'
                f'<button aria-label="Remove notice, {description}" style="{QUIET}; margin-left: auto">'
                f'{p.ic("close", 14)}</button></div>')

    notices = (f'<div style="{LINE}; justify-content: space-between"><strong>Tell me at</strong>'
               f'{action("Add another", style=LINK)}</div>'
               f'{notice(90, "%", "of my limit used")}{notice("$50.00", "", "spent this month")}'
               f'<div style="{NOTE}">Nonlinear counts only what goes through it.</div>')
    agent = (f'<div style="{LINE}">Tell the agent to save its work at {amount(80, "Warn the agent at", 50)}% of the limit'
             f'<span style="margin-left: auto">{flip(True, "Tell the agent to save its work")}</span></div>'
             f'<div style="{NOTE}">At 100%, Nonlinear stops the next request. You still pay for work already under way.</div>')
    parts = [accounts.title(label + " " + keys.key_badge(digits))]
    for part in (monthly, notices, agent):
        border = "" if part == monthly else "border-top: 1px solid var(--line)"
        parts.append(f'<div style="display: grid; gap: 8px; padding: 16px 0; margin: 0 20px; {border}">{part}</div>')
    parts.append(accounts.footer("", "Cancel", action("Save limits", style=PRIM)))
    return veil(dialog(label, 524, "".join(parts)), 162)


def SettingsAccounts(edit_limits=False):
    p = Page()
    lines = [setting("All accounts", tell(p, "All accounts"), "For allowances of a day or more. Keys with a limit start at 80%.", True)]
    for name in (ONE, TWO, CODEX):
        _, percent, when = FULLEST[name]
        opened = name == ONE and not edit_limits
        faces = "".join(p.av(agent, 22) for agent in on(name))
        usage = f'<span style="{NOTE}; {"color: var(--stuck)" if percent >= 90 else ""}">{percent}% used · Full again {when}</span>'
        lines.append(row(
            f'<div {'id="codex"' if name == CODEX else ""} style="flex: 1"><div style="{LINE}"><strong>{name}</strong>{faces}</div>'
            f'<div style="{LINE}; margin: 3px 0">{gauge(percent)}{usage}</div>{tell(p, name, name != ONE, opened)}</div>'
            f'<button aria-label="Manage {name}" style="{QUIET}">{p.ic("more", 18)}</button>',
            84, extra="padding: 0 7px 0 16px" + ("; background: var(--well)" if opened else "")))
    lines.append(setting("Nearly used up at", amount(90, "Nearly used up at", 54) + "% used",
                         "From then on, agents take only small tasks and hear only from you."))
    plans = section("Your plans", lines, action("Refresh", style=LINK))
    popup = "" if edit_limits else f'<div style="position: absolute; top: 103px; right: 68px">{notice_window(p)}</div>'
    body = f'<div style="position: relative">{plans}{popup}</div>'

    total = f'{keys.spent_fmt(keys.TOTAL_MONTH)} of {keys.lim_fmt(keys.ALL_LIMIT)} this month'
    lines = [setting("All keys", action("Edit limits…", "KeysAllLimit"), total, True)]
    for name, _, digits, spent, limit, _, _, _, balance in keys.KEYS_DATA:
        spent_label = f'{keys.spent_fmt(spent)} of {keys.lim_fmt(limit)}'
        right = (f'{keys.bar(round(spent / limit * 100), "90px")}<span style="width: 110px; text-align: right; {keys.NUM}">{spent_label}</span>'
                 f'{action("Edit limits…", "KeyLimits" if name == keys.KEYS_DATA[0][0] else "")}')
        label = f'{name}<span style="margin-left: 12px">{keys.key_badge(digits)}</span>'
        if balance:
            label += f'<span style="{NOTE}; font-weight: 400"> · {balance}</span>'
        lines.append(setting(label, right, tell(p, name)))
    body += section("API keys and spending", lines, action("Add a key…", "KeyAdd"),
                    "Keys stay in your Mac’s Keychain. Requests can cost money. Nonlinear counts only what goes through it.")
    body += section("Activity from each program", [
        setting("Claude Code", action("Remove hooks…"), "Last update 20 seconds ago", True),
        setting("Codex in the app", action("Remove hooks…"), "Last update 2 minutes ago"),
        setting("Codex in Terminal", action("Add hooks…", "HooksAdd"), "No hooks yet"),
    ], note="Automatic updates (hooks) keep issues claimed while agents work.")
    return frame(p, "accounts", body, height=900 if edit_limits else 1200,
                 right=action("Add an account…", "AccountAdd"), overlay=key_limits(p) if edit_limits else "",
                 css=".nl .regular > div + section {margin-top: 26px}")


def TeamSettingsList():
    p = Page()
    body = section("Triage", [
        toggle("Use Triage", True, "Review incoming issues before accepting them.", True),
        toggle("Send issues agents find to Triage first", True),
        setting("Who reviews Triage", rad(p, "Who reviews Triage", "Only me", "Only me", "Me and one agent…")),
        setting("Required before moving to To do", value(p, "Required fields", "Priority and project")),
    ])
    scale = rad(p, "Estimates", "1 2 3 5 8", "Off", "1 2 3 5 8", "1 2 4 8 16", "1 2 3 4 5", "XS to XL", "Any number")
    body += section("Estimates", [
        setting("Scale", scale, first=True),
        setting("Suggest splitting issues above", value(p, "Suggest splitting above", "8 points")),
        toggle("Add sizes 13 and 21", False),
        toggle("Allow 0", False),
    ])
    body += section("Cycles", [
        toggle("Plan work in cycles", True, first=True),
        setting("Cycle length", value(p, "Cycle length", "2 weeks")),
        setting("Start day", value(p, "Start day", "Monday")),
        setting("Plan ahead", value(p, "Plan ahead", "3 cycles")),
        toggle("Move unfinished issues to the next cycle", True),
    ])
    return frame(p, "planning", body, team=True,
                 css=".nl .regular .setting {min-height: 48px !important; padding-block: 6px !important}")


def TeamReviews():
    p = Page()
    kinds = ["Docs", "Chores", "Bugs", "Features", "Everything else"]
    ways = ("Checks", "Another agent", "You")
    lines = [setting(name, rad(p, name, ways[int(i >= 2)], *ways, pad=14), first=i == 0)
             for i, name in enumerate(kinds)]
    lines.append(setting("Issues labeled “I want to see it”", "Always you"))
    body = section("What counts as done", lines,
                   note="“Checks” moves finished work to Done when every requirement is met.")
    preferred = "Different model if available"
    body += section("Who may review", [
        setting("For issues marked “Another agent”", rad(p, "Who may review", preferred, preferred, "Any other agent", "Only me", "No review"),
                "If no different model is on shift, any other agent can review.", True),
    ])
    ordered = reviewers.review_order(p, False).replace(">Default<", ">Antigravity<").replace(', Default"', ', Antigravity"')
    body += section("Review before pull requests", [
        toggle("Require a review before opening a pull request", True, "Reviews use the reviewer’s plan or API key.", True),
        setting("Number of reviews", rad(p, "Number of reviews", "1", "1", "2", "3", "Custom…")),
        row(ordered, extra="display: block; padding: 12px 16px; background: var(--well)"),
        toggle("Skip the AI that wrote it", True),
    ], action("Add reviewer…", "ReviewersAdd"))

    def exception(name, color, issues, pulls):
        return row(f'<strong style="{LINE}">{wave(color)}{name}</strong><span>{issues}</span><span>{pulls}</span>'
                   f'{action("Edit exception…")}', 52, extra=columns)
    columns = "display: grid; grid-template-columns: 1fr 256px 156px 134px; padding: 0 16px"
    body += section("Exceptions", [
        row("<span>Project</span><span>Finished issues</span><span>Pull requests</span><span></span>", 34, True,
            f"{columns}; background: var(--well); {NOTE}"),
        exception("Phone app", "--rev", "Only me", "Default · 1 review"),
        exception("Claims and status", "--prog", "Default · Different model if available", "2 reviews"),
    ], action("Add exception…"), "The most specific rule wins. A project takes priority over a type of work. Defaults come from this team.")
    return frame(p, "reviews", body, team=True, height=1200, css="""
        .nl .regular .setting {min-height: 44px !important; padding-block: 5px !important}
        .nl .settings-section + .settings-section {margin-top: 18px}
    """)


def in_app(html):
    return (html.replace("Crew and accounts", "Crew").replace("CrewWork.dc.html", "CrewInApp.dc.html")
            .replace("Preferences.dc.html", "SettingsOne.dc.html").replace(">Preferences<", ">Settings<"))


def CrewInApp():
    p = Page()
    actions = rooms_more.acts(p).replace("Pause…", "Pause new work…").replace("Stop everything", "Stop everything…")
    bar = settings_list.page_bar("Crew", actions)
    talk = setting("Talk between agents", action("Change how much…", "AgentTalk"), "A little · Uses their plans", True)
    crew = (f'<div style="flex: 1; min-width: 0">{needs_you.crewlist(p, False, "Merino", [])}'
            f'<div class="settings-section" style="margin: 4px 28px">{card([talk], "Talk between agents")}</div></div>')
    manage = (f'<div style="{LINE}; margin-top: auto; padding-top: 14px; border-top: 1px solid var(--line)">'
              f'{action("Edit agent…")}{action("Retire agent…", "AgentRetire")}</div>')
    work = swap(needs_you.work(p, "Merino"), "</aside>", manage + "</aside>")
    body = sidebar(p, "crew") + main(bar + needs_you.beside(crew, work))
    return wrap("Crew", in_app(body), p, 1440, 900, WINDOW, extra_css=STYLE + needs_you.TICKS)


def AccountNearlyFull():
    _, percent, when = FULLEST[CODEX]
    subject = "Codex is running low"
    detail = f"{100 - percent}% left · Full again {when}"

    def opened(p):
        item = needs_you.news(p, "moved", subject, None, "2:41 PM", on=True, said=detail, to="SettingsAccounts.dc.html")
        item = swap(item, needs_you.newsmark(p, "moved"), p.ic("away", 17, "color: var(--prog)"))
        _, _, _, face = needs_you.desktop(p)
        banner = needs_you.mac_notice(face, subject, detail).replace("top: 44px", "top: 82px")
        banner = f'<a href="SettingsAccounts.dc.html" aria-label="Open Codex from the Mac notification">{banner}</a>'
        offer = rooms_more.nearly(p)
        offer = offer.replace("Codex is nearly used up", subject)
        offer = swap(offer, "At this speed it runs out today around 5 PM. It is full again on January 9.",
                     f"{100 - percent}% of the 30-day allowance is left. It’s full again {when}.")
        offer = swap(offer, "Somebody else…", "Choose another agent…")
        offer = swap(offer, "Is free, and Claude, account 2 has room: 33% used.", "Free · Claude, account 2 is 33% used.")
        right = (f'<article style="flex: 1; min-width: 0; padding: 142px 36px 0">{banner}{offer}'
                 f'{action("Open Codex account", "SettingsAccounts")}</article>')
        return item, right

    html = needs_you.Inbox(other=opened, attention=True)
    html = html.replace("SettingsAccounts.dc.html", "SettingsAccounts.dc.html#codex")
    return in_app(html.replace("What happened. Nothing here waits for an answer.", ""))


unified = [
    [("SettingsOne", "Settings · General", SettingsOne, False),
     ("SettingsOneSmall", "General in a small window", lambda: SettingsOne(True), True),
     ("SettingsNotifications", "Settings · Notifications", SettingsNotifications, False),
     ("SettingsSearch", "Settings · Search", SettingsSearch, False)],
    [("TeamSettingsList", "Team settings · Planning", TeamSettingsList, False),
     ("CrewInApp", "Crew in the app", CrewInApp, False),
     ("AccountNearlyFull", "A low account in the Inbox and on the Mac", AccountNearlyFull, False)],
    [("SettingsChats", "Settings · Chats and memory", SettingsChats, (1440, 1100)),
     ("SettingsOneDark", "Chats and memory in the dark", lambda: SettingsChats("Dark"), (1440, 1100))],
    [("SettingsAppearanceOne", "Settings · Appearance", SettingsAppearanceOne, (1440, 1200)),
     ("SettingsAccounts", "Settings · AI accounts", SettingsAccounts, (1440, 1200)),
     ("TeamReviews", "Team settings · Reviews", TeamReviews, (1440, 1200))],
]
unified = [[(name, title, newest(told(draw)), size) for name, title, draw, size in group] for group in unified]
