"""Find more, and where tools, skills and plug-ins are on (set store31)."""
from agent_choices import choice as agent_choice
import chat_messages as chat
import teams_and_agents as tabs
from accounts import LINK, QUIET, footer, title
from accounts_more import swap
from chats import SMALL, UL, tool
from daily import DOWN
from issue import prop
from keys import rad
from kit import POP, PRIM, PROJ, SEC, Page, dialog, newest, pagehead, sidebar, veil, wave
from routing import card, column, far, flip
from screens import MUT
from tools import NOTION, pageof, steps
from tools_more import ALWAYS_ALLOWED, CHECKED_DAY, PANE_KEYS, fold_row, pane_dialog, sec_h


# As in Tools, the parts of this page are a single choice. Only the window has tabs.
def settings(p, body, small=False, mode="Light", over="", part="Find more"):
    name = "Tools and skills"
    pick = rad(p, name, part, "Tools", "Skills", "Find more", pad=11)
    head = pagehead(name, "", [], tabs.pin_menu(p))
    head = swap(head, '<div style="display: flex; gap: 2px"></div>', pick)
    opened = [(p.ic("crew", 17), name, True), tabs.chat_tab(p, "Merino")]
    return chat.window(p, name, head + body, small, mode, over, opened, sidebar(p, "crew", small))


OURS = f"Reviewed {CHECKED_DAY}"
ANTHROPIC = "From Anthropic’s list"
OPENAI = "From OpenAI’s list"
ALL = "Claude, Codex, Gemini"

# Sample entries. The first three have a reason from this Mac. A service appears only once.
# Name, what it does, kind, maker, list, cost, programs, setup, why, drawing to open.
FITS = [
    ("GitHub", "Reads issues, code and pull requests.", "Tool", "GitHub", OURS, "No extra cost",
     ALL, "Already set up", "Your project wool-shop is on GitHub.", ""),
    ("Supabase", "Reads and edits database tables.", "Tool", "Supabase", OURS, "Free plan available",
     ALL, "Sign in", "Phone app uses Supabase.", "ToolStoreOpen"),
    ("Playwright", "Opens pages, clicks links and fills out forms.", "Tool", "Microsoft", OURS, "Free",
     ALL, "One click", "Look and feel uses Playwright for tests.", ""),
]
MORE = [
    ("Security review", "Reviews changes on GitHub for security risks.", "Plug-in", "oak-labs", ANTHROPIC,
     "Free", "Claude Code only", "3 steps", "", "ToolStoreSteps"),
    ("Oak Reports", "Reads your project reports.", "Tool", "oak-labs", OURS,
     "Free", ALL, "Needs a key", "", ""),
    ("Notion", "Reads, edits and shares your pages.", "Tool", "Notion", OURS,
     "Free plan available", ALL, "Sign in", "", ""),
    ("Spreadsheets", "Reads and edits spreadsheets.", "Plug-in", "OpenAI", OPENAI,
     "No extra cost", "Codex only", "One click", "", ""),
    ("PDF files", "Shows your agent how to read and write PDFs.", "Skill", "Anthropic", OURS,
     "Free", ALL, "One click", "", ""),
    ("Linear", "Reads and updates issues in Linear.", "Tool", "Linear", OURS,
     "Free plan available", ALL, "Sign in", "", ""),
    ("Slides", "Reads and edits presentations.", "Plug-in", "OpenAI", OPENAI,
     "No extra cost", "Codex only", "One click", "", ""),
    ("Sentry", "Reads error reports and marks errors as fixed.", "Tool", "Sentry", OURS,
     "Free plan available", ALL, "Sign in", "", ""),
    ("Write a test first", "Shows your agent how to write a failing test.", "Skill", "oak-labs", OURS,
     "Free", ALL, "One click", "", ""),
]


def entry(p, item, first, small):
    name, what, kind, maker, source, price, works, left, why, to = item
    details = f"{kind} by {maker} · {source} · {price}"
    if name == "GitHub":
        details += " · Uses gh on this Mac"
    elif why:
        details += " · Runs on this Mac" if name == "Playwright" else f" · Runs on {maker}"
    if to == "ToolStoreSteps":
        details += " · Two skills also work with Codex."
    note = ""
    if why:
        note = (f'<span style="display: flex; align-items: baseline; gap: 12px; {SMALL}">{why}'
                f'<button aria-label="Not for me, {name}" style="{LINK}">Not for me</button></span>')
    target = f'a href="{to}.dc.html"' if to else 'button aria-haspopup="dialog"'
    action = (f'<{target} aria-label="View {name} details, {left.lower()}" style="{QUIET}; color: var(--ink); '
              f'{SMALL}; font-weight: 600; padding: 0; gap: 8px">{left}{far(p)}</{"a" if to else "button"}>')
    ai = f'<span style="{MUT}; {SMALL}">{works}</span>'
    return (
        f'<li style="display: flex; align-items: center; gap: 14px; padding: 5px {12 if small else 16}px; '
        f'{"border-top: 1px solid var(--line)" if not first else ""}">'
        f'<span style="flex: 1; min-width: 0; line-height: 18px">'
        f'<span style="display: flex; align-items: baseline; flex-wrap: wrap; gap: 0 10px">'
        f'<strong style="font-size: 15px">{name}</strong><span>{what}</span></span>'
        f'<span style="display: block; {SMALL}; {MUT}">{details}</span>{note}</span>'
        f'<span style="display: flex; flex-direction: {"column-reverse" if small else "row"}; '
        f'align-items: {"flex-end" if small else "center"}; justify-content: space-between; '
        f'width: {150 if small else 268}px">{ai}{action}</span></li>'
    )


def browse(p, small=False):
    filters = (
        f'<div style="display: flex; align-items: center; gap: {8 if small else 12}px">'
        f'<label style="display: flex; align-items: center; flex: 1; min-width: 0; gap: 7px; padding: 0 10px; '
        f'height: 30px; border: 1px solid var(--line); background: var(--card); border-radius: 7px">'
        f'{p.ic("search", 16, MUT)}<input type="search" aria-label="Search tools, skills and plug-ins" '
        f'placeholder="{"Search" if small else "Search tools, skills and plug-ins"}" '
        f'style="flex: 1; min-width: 0; border: 0; padding: 0; background: none"></label>'
        f'{rad(p, "Kind", "All", "All", "Tools", "Skills", "Plug-ins", pad=7 if small else 10)}'
        f'<button aria-haspopup="listbox" aria-expanded="false" style="{SEC}; {SMALL}">Works with: any of my AIs{DOWN(p, 12)}</button></div>'
    )
    label = "Include the public MCP Registry"
    end = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 9px 0 10px">'
        f'<button aria-haspopup="menu" aria-expanded="false" style="{QUIET}; color: var(--ink); font-weight: 600; gap: 7px; padding: 0">'
        f'{p.ic("plus", 16)}Add manually…</button><span style="margin-left: auto">{label}</span>'
        f'<span style="{SMALL}; {MUT}">Anyone can publish there.</span>{flip(False, label)}</div>'
    )
    more = f'<button style="{LINK}">Show more</button>'
    lists = (sec_h("Suggested for your projects", right=more) +
             card([entry(p, item, i == 0, small) for i, item in enumerate(FITS)], "Suggested for your projects") +
             sec_h("More tools, skills and plug-ins") +
             card([entry(p, item, i == 0, small) for i, item in enumerate(MORE)], "More tools, skills and plug-ins"))
    # Keep the Registry choice in sight even when the list needs to scroll.
    return (f'<div style="display: flex; flex-direction: column; flex: 1; min-height: 0; width: 980px; '
            f'max-width: calc(100% - {48 if small else 80}px); margin: {16 if small else 18}px auto 0">'
            f'{filters}<div role="region" aria-label="Suggestions and results" tabindex="0" '
            f'style="overflow-y: auto; min-height: 0">{lists}</div>{end}</div>')


def ToolStore(small=False, mode="Light"):
    p = Page()
    return settings(p, browse(p, small), small, mode)


def ToolStoreOpen():
    p = Page()
    scope = chat.radios("Where to use Supabase", "All chats",
                        ("All chats", "One project", "One chat"))
    facts = [
        ("Who made it", f"Supabase · {OURS}"),
        ("Where it runs", "On Supabase. The tool can access the same data you can."),
        ("What it costs", "The tool is free. Database usage counts toward your Supabase plan."),
        ("Read access", "Lists tables and looks up rows."),
        ("Write access", "Your agent asks before adding, editing or deleting rows and tables."),
    ]
    inner = (
        title("Supabase", "Search and update your database.") +
        f'<div style="padding: 12px 20px 18px"><dl style="margin: 0 0 17px">' +
        "".join(prop(k, v, wide=146) for k, v in facts) +
        f'</dl>{scope}<p style="margin: 13px 0 0">Sign in once to use Supabase with Claude, Codex and Gemini.</p></div>' +
        footer("Supabase will open in your browser.", "Not now", f'<button style="{PRIM}">Set up</button>')
    )
    return settings(p, browse(p), over=veil(dialog("Set up Supabase", 660, inner), 118))


def ToolStoreSteps():
    p = Page()
    key = (
        f'<span style="display: flex; align-items: baseline; gap: 14px"><strong>Paste a read-only GitHub key</strong>'
        f'<button style="{LINK}">Where do I get a key?</button></span>'
        f'<input type="password" aria-label="Read-only GitHub key" placeholder="Paste the key here" '
        f'style="display: block; box-sizing: border-box; width: 100%; margin: 9px 0 6px; padding: 7px 10px; '
        f'border: 1px solid var(--acc); border-radius: 7px; background: var(--card)">'
        f'<span style="{SMALL}; {MUT}">Nonlinear saves the key in your Mac’s Keychain.</span>'
    )
    todo = steps(
        f'<strong>Nonlinear added the plug-in to Claude Code.</strong> {p.ic("check", 16, "color: var(--done); vertical-align: middle")}',
        key,
        f'<button aria-disabled="true" style="{SEC}; {MUT}">Check</button> '
        f'<span style="{SMALL}; {MUT}">Can the plug-in read your pull requests?</span>',
    )
    aside = (
        f'<aside style="align-self: start; border-radius: 9px; padding: 13px 15px; background: var(--well); '
        f'--ko: var(--well); line-height: 1.5">Two of this plug-in’s skills also work with Codex.'
        f'<button style="{LINK}; display: block; margin-top: 7px">Import both skills</button></aside>'
    )
    inner = (
        title("Security review", f"Claude Code only · Plug-in by oak-labs · {ANTHROPIC} · Free") +
        f'<div style="display: grid; grid-template-columns: 1fr 210px; gap: 22px; padding: 12px 20px 16px">'
        f'{todo}{aside}</div><div style="display: flex; gap: 9px; margin: 0 20px 17px; {SMALL}">'
        f'{p.ic("flag", 17, "color: var(--stuck)")}<span>The plug-in runs on this Mac. '
        f'Other apps running under your account can read the key while the plug-in runs.</span></div>' +
        footer(PANE_KEYS.replace("says no.", "cancels.").replace("does nothing here.", "is disabled."), "Not now", "")
    )
    return settings(p, browse(p), over=veil(pane_dialog(p, "Set up Security review", 760, inner), 144))


# Name, share of the room, uses so far. In Claims and status all seven are on.
GROUPS = [
    ("Tools", [("GitHub", "4%", 3), ("Sentry", "2%", 1), (NOTION, "0%", 0)]),
    ("Skills", [("Write a test first", "1%", 1), ("Review a pull request", "1%", 0),
                ("Commit messages", "&lt;1%", 0)]),
    ("Plug-ins", [("Security review", "2%", 0)]),
]
# The same chat of somebody who has many. The first three of a group are those that need a hand, were changed or were used.
MANY = [
    ("Tools", 18, [("Sentry", "2%", 1), (NOTION, "0%", 0), ("GitHub", "4%", 3), ("Playwright", "3%", 2),
                   ("Box", "1%", 0), ("Calendar", "1%", 0), ("Cloudflare", "1%", 0), ("Dropbox", "1%", 0),
                   ("Figma", "3%", 0), ("GitLab", "1%", 0), ("Google Drive", "1%", 0), ("Jira", "1%", 0),
                   ("Linear", "2%", 0), ("Mail", "1%", 0), ("OneDrive", "1%", 0), ("Postgres", "2%", 0),
                   ("Slack", "1%", 0), ("Supabase", "1%", 0)]),
    ("Skills", 26, [("Write a test first", "1%", 1), ("Commit messages", "&lt;1%", 0),
                    ("Plan a change", "1%", 0), ("Review a pull request", "1%", 0)]),
    ("Plug-ins", 2, [("Security review", "2%", 0), ("Slides", "1%", 0)]),
]
AT_FIRST = 3
OFF_HERE = {NOTION}
SIGNED_OUT = "Sentry"


def in_chat(name, context, uses):
    on = name not in OFF_HERE
    used = f"Used {uses} times" if uses > 2 else ("", "Used once", "Used twice")[uses]
    if name == SIGNED_OUT:
        used = (f'{used} · <button aria-label="Sign in to {name} again" '
                f'style="{LINK}; color: var(--prog)">Sign in again</button>')
    source = "" if on else (
        f'<br>Changed for this chat · <button aria-label="Reset {name} to the project default" style="{LINK}">Reset</button>')
    return (
        f'<li style="display: flex; align-items: center; padding: 5px 7px 5px 13px; gap: 9px">'
        f'<span style="flex: 1; line-height: 1.4"><strong>{name}</strong>'
        f'<span style="display: block; {SMALL}; {MUT}">{used}</span></span>'
        f'<span style="text-align: right; {SMALL}; {MUT}">'
        f'{context}{source}</span>{flip(on, name)}</li>'
    )


def ChatTools(mode="Light", many=""):
    """`many`: "" for a few, "closed" for each group's first three, "open" once a group was opened."""
    p = Page()
    count = (sum(n for _, n, _ in MANY) - len(OFF_HERE) if many else
             sum(name not in OFF_HERE for _, items in GROUPS for name, *_ in items))
    # A tool that needs a hand goes before what was changed: the line has to fit. The label says both.
    label = f"{count} tools, {len(OFF_HERE)} changed for this chat. Sign in to {SIGNED_OUT} again"
    trigger = chat.quiet_button(
        f'{count} tools · Sign in to {SIGNED_OUT}',
        "background: var(--well); color: var(--prog); padding: 0 7px; font-weight: 600",
        f'aria-label="{label}" aria-haspopup="dialog" aria-controls="chat-tools" aria-expanded="true"')
    full = chat.context_used()
    foot = swap(chat.work_line(dots=True), full, trigger + '<span aria-hidden="true">·</span>' + full)
    above = (f'<div role="status" style="margin: 0 2px 6px; line-height: 1.5; {SMALL}">'
             f'Now try it with 200 agents.<br><span style="{MUT}">Restarting with your new tools…</span></div>'
             if many == "open" else chat.running(p))
    box = chat.field(p, foot, above)
    groups = ""
    for heading, n, items in MANY if many else [(heading, len(items), items) for heading, items in GROUPS]:
        opened = many == "open" and heading == "Tools"
        shown = items if opened else items[:AT_FIRST]
        more = ""
        if n > AT_FIRST:
            label = "Show fewer" if opened else f"Show {n - len(shown)} more"
            more = (f'<button aria-expanded="{str(opened).lower()}" style="{LINK}; {SMALL}; display: block; '
                    f'padding: 3px 13px 7px">{label}</button>')
        context = (f'<span style="float: right; margin-right: 45px; font-weight: 500; {MUT}">Context used</span>'
                   if heading == "Tools" else "")
        groups += (
            f'<h3 style="margin: 0; padding: 5px 13px; {SMALL}; background: var(--well); '
            f'border-block: 1px solid var(--line)">{context} {heading}{f' <span style="{MUT}; font-weight: 400">{n}</span>' if many else ""}</h3>'
            f'<ul aria-label="{heading}" style="{UL}; padding: 3px 0">' +
            "".join(in_chat(*row) for row in shown) + f'</ul>{more}')
    find = ""
    if many:
        find = (f'<label style="display: flex; align-items: center; gap: 8px; height: 32px; margin: 0 13px 9px; padding: 0 10px; '
                f'border: 1px solid var(--line); border-radius: 7px; {MUT}">{p.ic("search", 15)}Search tools, skills and plug-ins</label>')
        groups = (f'<div tabindex="0" role="region" aria-label="All tools, skills and plug-ins" '
                  f'style="max-height: 520px; overflow: auto">{groups}</div>')
    panel = (
        f'<section role="dialog" id="chat-tools" aria-label="Tools in this chat" '
        f'style="{POP}; padding: 0; position: absolute; bottom: 53px; right: 10%; width: 438px; z-index: 3">'
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 7px 13px">'
        f'<button style="{LINK}">Turn all off in this chat</button>'
        f'<button aria-haspopup="menu" aria-expanded="false" style="{QUIET}; {SMALL}; gap: 5px; margin-left: auto">'
        f'{"In use first" if many else "Sort by context used"}{DOWN(p, 12)}</button>'
        f'{tool(p, "close", "Close")}</div>{find}{groups}'
        f'<p style="margin: 0; padding: 10px 13px 12px; border-top: 1px solid var(--line); {SMALL}; '
        f'{MUT}; line-height: 1.45">Changes take effect with your next message, so Claude may use more of your plan '
        f'to reread the chat.</p></section>'
    )
    return chat.window(p, "Tools in this chat", chat.chat(p, chat.exchange(p), box), mode=mode, over=panel)


def ToolsWhere():
    p = Page()
    head = pageof(p, NOTION)
    head += (f'<p style="margin: 5px 0 22px">Your notes and pages. '
             f'<span style="{MUT}">Connected through Nonlinear. The tool can access the same data you can.</span></p>')

    def row(label, control, first=False, mark=""):
        return (f'<li style="display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 16px; '
                f'{"" if first else "border-top: 1px solid var(--line)"}">{mark}'
                f'<span style="flex: 1; font-weight: 600">{label}</span>{control}</li>')

    def choice(name, on):
        return rad(p, f"{NOTION} in {name}", on, "Default", "On", "Off")

    all_chats = "All chats"
    general = card([row(all_chats, flip(True, all_chats), True)], "Where Notion is enabled")
    projects = card([
        row(name, choice(name, "Off" if name == "Phone app" else "Default"), i == 0, wave(color, 18))
        for i, (name, color) in enumerate(PROJ)
    ], "Projects")
    conversation = (f'<a href="ChatTools.dc.html" style="display: flex; align-items: center; gap: 8px">'
                    f'Merino <span style="{SMALL}; {MUT}">Claims and status · NON-14</span></a>')
    chats = card([
        row(conversation, choice("Merino’s chat", "Off"), True, p.av("Merino", 21)),
        fold_row(p, "More options", 2, "By team or by agent"),
    ], "Chats and more options")
    rights = (f'<a href="ToolOpenTwoGroups.dc.html" style="{LINK}; display: inline-flex; align-items: center; '
              f'gap: 6px">Permissions{far(p)}</a>')
    body = (head + sec_h("Where Notion is enabled", right=agent_choice(p)) + general + sec_h("Projects") + projects +
            sec_h("Chats", "1 chat overrides the default") + chats +
            f'<div style="margin-top: 16px; display: flex; align-items: center; gap: 9px">'
            f'{p.ic("seal", 18, "color: var(--done)")}<span>Agents can perform {len(ALWAYS_ALLOWED)} actions without asking.</span>'
            f'{rights}</div>')
    return settings(p, column(body, wide=860), part="Tools")


store31 = [
    [("ToolStore", "Find more tools and skills", ToolStore, False),
     ("ToolStoreDark", "Find more tools and skills, dark", lambda: ToolStore(mode="Dark"), False),
     ("ToolStoreSmall", "Find more tools and skills, smallest window", lambda: ToolStore(True), True)],
    [("ToolStoreOpen", "Set up a database tool", ToolStoreOpen, False),
     ("ToolStoreSteps", "Set up a plug-in in three steps", ToolStoreSteps, False)],
    [("ChatTools", "Tools in this chat", ChatTools, False),
     ("ChatToolsDark", "Tools in this chat, dark", lambda: ChatTools("Dark"), False),
     ("ChatToolsMore", "Tools in this chat, collapsed list", lambda: ChatTools(many="closed"), False),
     ("ChatToolsMany", "Tools in this chat, expanded list", lambda: ChatTools(many="open"), False)],
    [("ToolsWhere", "Where Notion is enabled", ToolsWhere, False)],
]
store31 = [[(name, caption, newest(draw), small) for name, caption, draw, small in row] for row in store31]
