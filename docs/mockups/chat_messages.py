"""At a message and around the text field. Stages 12 and 14, December 18, 2026."""
import re

import chats
import issue
import rooms
import settings_list
import teams_and_agents as tabs
import watch
import workbench as code
from accounts import LINK, MONO, QUIET, footer, title
from accounts_more import swap
from chats import SMALL, UL, grid_, step, tool
from daily import CARET, DOWN
from keys import rad
from kit import AV, PRIM, SEC, Page, dialog, kbd, newest, sidebar, veil
from needs_you import TICKS, realtick
from rooms import said
from routing import card, column, flip
from rules_page import model_btn
from screens import MUT
from teams import GRIP
from tools_more import pane_dialog


# The same row as TabsEverything. Keep the close target beside the tab's
# focus target, including when the tab carries the agent's face.
def window(p, title_, body, small=False, mode="Light", over="", opened=None, side=""):
    opened = opened or [(*tabs.chat_tab(p, "Merino"), True), (chats.mark(p, "second"), "A second opinion")]
    html = tabs.window(title_, p, side or sidebar(p, "chats", small), opened, body, small, mode,
                       over=over, extra_css=TICKS)
    def separate(m):
        attrs, style, name, close = m.groups()
        return (f'<span style="{style}"><span {attrs} style="display: flex; align-items: center; gap: 8px; '
                f'flex: 1; min-width: 0">{name}</span>{close}</span>')
    html, n = re.subn(r'<a (role="tab" [^>]+?) style="([^"]+)">(.*?)(<span role="button" tabindex="-1" aria-label="Close".*?</span>)</a>',
                      separate, html)
    assert n == len(opened)
    return html


def field(p, foot, above="", writing=False, focus=False, beside="", quote=""):
    """Keep the model, paper clip and Send outside the editable part."""
    hint = "Write to Merino"
    box = chats.write_(p, hint, foot, writing=writing, tune=model_btn(p, "Opus 5.6", "High"), above=above)
    box = swap(box, f'<div role="textbox" aria-label="{hint}"', '<div')
    inside = (f'<span role="textbox" tabindex="0" aria-label="{hint}" style="flex: 1; min-width: 0; {MUT}">'
              f'{CARET if focus else ""}{hint}</span>')
    if quote:
        inside = (f'<div role="textbox" tabindex="0" aria-label="{hint}" aria-multiline="true" style="flex: 1; padding: 5px 0">'
                  f'<blockquote style="margin: 0 0 7px; padding-left: 10px; border-left: 3px solid var(--acc); {MUT}">'
                  f'{quote}</blockquote>{CARET}</div>')
    box = swap(box, f'<span style="flex: 1; min-width: 0; {MUT}">{hint}</span>', inside)
    if focus:
        box = swap(box, 'padding: 5px 5px 5px 13px;', 'padding: 5px 5px 5px 13px; box-shadow: 0 0 0 1.5px var(--acc);')
    if beside:
        box = swap(box, 'padding: 5px 5px 5px 13px;', 'margin-right: 62px; padding: 5px 5px 5px 13px;')
        box = swap(box, '<p style="margin: 6px', beside + '<p style="margin: 6px')
    return box


def chat(p, items, box, panel=False, compact=False, issue_bar=True):
    talk = watch.watch_chat(p, items, "", panel_on=panel, panel_count=0, wide_chat=not panel, compact_bar=compact)
    talk = swap(talk, tool(p, "more", "More"), tabs.pin_menu(p))
    talk = swap(talk, tool(p, "close", "Put away, it stays in the tabs"), "")
    if not issue_bar:
        talk = swap(talk, chats.has(p, 14, "33", "5 of 6" if compact else "5 of 6 checks passed"), "")
    # Keep WatchHidden's measure for the words. The work line needs more room.
    words, end = talk.rsplit("</ol>", 1)
    assert end.startswith('<div style="position: relative; flex: none; padding:') or "max-width: 780px" in end
    return (words + '</ol><div style="flex: none; width: 100%; max-width: 780px; margin: 0 auto">'
            + box + '</div></section>')


def quiet_button(words, extra="", attrs=""):
    return (f'<button {attrs} style="{QUIET}; {SMALL}; height: 24px; padding: 0 2px; gap: 6px; '
            f'{extra}">{words}</button>')


def checks():
    return ('<span role="img" aria-label="5 checks passed, 1 running" title="5 checks passed, 1 running" '
            'style="display: inline-flex; gap: 3px">' +
            '<span style="width: 7px; height: 7px; background: var(--done); border-radius: 50%"></span>' * 5 +
            '<span style="width: 7px; height: 7px; box-sizing: border-box; border: 1.5px solid var(--prog); border-radius: 50%"></span></span>')


def context_used(compact=False, main=False):
    percent = "76%" if main else "62%"
    label = f"{percent} context used"
    return quiet_button(percent, attrs=f'aria-label="{label}"') if compact else quiet_button(label)


def work_line(compact=False, ahead="", dots=False, main=False, expired=False):
    menu = 'aria-haspopup="menu" aria-expanded="false"'
    parts = [] if compact else [quiet_button("Claims and status", attrs=menu)]
    if main:
        parts += [quiet_button("main", attrs=menu), quiet_button("Main folder", attrs=menu)]
    else:
        if not compact:
            parts.append(quiet_button("non-14", attrs=menu))
        parts += [quiet_button("non-14-single-claim, own copy", attrs=menu),
                  quiet_button("7 files" if compact else "7 files, 2 not pushed")]
        pr = "PR 33" if compact or dots else "PR 33: checks running"
        parts.append(quiet_button(pr + (checks() if dots else "")))
    permission = "Asks · project" if compact else "Asks before risky actions · project"
    if expired:
        permission = "Ask me · this chat"
    elif ahead == "1 hour":
        permission = "Go ahead · this chat · 42 min left"
    elif ahead == "Always":
        permission = "Asks here · Go ahead elsewhere"
    parts.append(quiet_button(permission, "color: var(--prog); font-weight: 700" if ahead == "1 hour" else "",
                              f'aria-haspopup="dialog" aria-expanded="{str(bool(ahead)).lower()}"'))
    parts.append(context_used(compact, main))
    # Center the full work line under the field even when it reaches beyond the text measure.
    return (f'<span style="display: flex; align-items: center; justify-content: center; gap: {5 if compact else 7}px">'
            + '<span aria-hidden="true">·</span>'.join(parts) + '</span>')


# The two blocks about work share their line.
def running(p, steps=False):
    line = quiet_button(code.sign("terminal") + "3 commands running", attrs='aria-expanded="false"')
    if steps:
        line += '·' + quiet_button(p.ic("todo", 15) + "4 of 7 steps", attrs='aria-expanded="false"')
    return f'<div style="display: flex; align-items: center; gap: 8px; margin: 0 2px 6px; {MUT}">{line}</div>'


def signs(p, opened, own=False):
    copy = grid_("float", 17)
    fork = p.ic("pr", 17, "transform: rotate(180deg)")
    def sign(label, mark):
        return swap(tool(p, "more", label), p.ic("more", 16), mark)
    more = tool(p, "more", "More actions for your message" if own else "More actions for this reply", opened).replace(
        "<button ", f'<button aria-haspopup="menu" aria-expanded="{str(opened).lower()}" ')
    menu = ""
    if opened:
        choices = [(fork, "New chat from here"), (p.ic("waiting", 17), "Ask a side question"), None,
                   (copy, "Copy", kbd("⌘", "C")), (p.ic("text", 17), "Copy as Markdown"),
                   (p.ic("comment", 17), "Quote"), (p.ic("link", 17), "Copy link"), None,
                   (p.ic("flag", 17), "Start a chapter here"), (issue.sign("sound", 17), "Read aloud"), None,
                   (p.st("todo", 17), "Create issue"), (p.ic("docs", 17), "Create page"),
                   (p.ic("brain", 17), "Add to the shared brain"), None,
                   (p.ic("write", 17), "Edit and send again") if own else (code.sign("again", 17), "Regenerate reply")]
        menu = tabs.popup(choices, "bottom: calc(100% + 4px); right: 0", 244, selected=len(choices) - 1 if own else 0)
    minute = "45" if own else "44"
    return (f'<span style="display: inline-flex; position: relative; align-items: center; gap: 1px; {SMALL}; {MUT}">'
            f'<time datetime="2026-12-18T14:{minute}" title="Friday, December 18, 2026, 2:{minute} PM" style="margin-right: 5px">2:{minute} PM</time>'
            f'{sign("Copy", copy)}{sign("New chat from here", fork)}{more}{menu}</span>')


# The first file is exactly the two passages shown on the Code screen.
FILES = [
    ("claims.rs", "crates/core/src", *code.count(code.WHY, code.CLAIM)),
    ("store.rs", "crates/core/src", 10, 7),
    ("answers.rs", "crates/core/src", 43, 13),
    ("two_at_once.rs", "crates/core/tests", 261, 0),
    ("Refused.tsx", "web/src/parts", 72, 21),
    ("how-claims-work.md", "docs", 20, 6),
    ("refused-claims.md", "docs", 0, 15),
]
TOTAL = tuple(map(sum, zip(*(f[2:] for f in FILES))))
assert (len(FILES), *TOTAL) == (7, 420, 69)


def counts(plus, minus):
    return (f'<span style="white-space: nowrap; font-weight: 600; font-variant-numeric: tabular-nums">'
            f'<span style="color: var(--done)">+{plus}</span> <span style="color: var(--stuck)">−{minus}</span></span>')


def changes(p, opened=False):
    heading = f'<span style="display: flex; gap: 10px; align-items: center">7 files changed {counts(*TOTAL)}</span>'
    summary = step(p, "file", heading, open_=opened)
    if not opened:
        return summary
    summary = swap(summary, p.ic("chevron", 12), DOWN(p, 12))
    rows = []
    for i, (name, folder, plus, minus) in enumerate(FILES):
        status = "New" if not minus else "Deleted" if not plus else ""
        look = "background: var(--soft); --ko: var(--soft)" if i == 0 else "background: none"
        rows.append(
            f'<li><button aria-pressed="{str(i == 0).lower()}" style="display: flex; align-items: center; gap: 9px; '
            f'width: 100%; height: 34px; padding: 0 11px; border: 0; border-radius: 6px; {SMALL}; {look}">'
            f'{p.ic("file", 15, MUT)}<span style="font-weight: 600">{name}</span><span style="{MUT}">{folder}</span>'
            f'<span style="margin-left: auto; {MUT}">{status}</span>{counts(plus, minus)}</button></li>')
    end = (f'<div style="display: flex; align-items: center; gap: 16px; border-top: 1px solid var(--line); padding: 8px 9px 4px">'
           f'<button style="{LINK}">Open all</button>{quiet_button(p.ic("undo", 15) + "Undo these changes…")}</div>')
    return (summary.removesuffix("</li>") + f'<ul style="{UL}; margin: 4px 0">{"".join(rows)}</ul>{end}</li>')


def exchange(p, short=False, hover=False, more=False, expanded=False, quote=""):
    before = [] if short else [
        said(p, "you", "How did two agents get the same issue?"),
        step(p, "docs", "Read NON-14 and the notes on both claims"),
        said(p, "it", "Both agents saw the issue as available because neither had claimed it yet."),
        said(p, "it", "I can make checking and claiming a single step. What should the second agent see?"),
    ]
    actions = signs(p, more) if hover else ""
    answer = ("The first agent gets the issue. The second sees who claimed it and when, "
              "along with another issue they can claim.")
    if quote:
        answer = swap(answer, quote,
                      f'<span style="position: relative; display: inline-block">'
                      f'<mark style="background: color-mix(in srgb, var(--acc) 24%, transparent); color: inherit">{quote}</mark>'
                      f'<button style="{SEC}; {SMALL}; position: absolute; bottom: calc(100% + 4px); left: 50%; '
                      f'transform: translateX(-50%); height: 28px; box-shadow: 0 2px 6px rgba(0,0,0,.1)">Quote</button></span>')
    return before + [
        said(p, "you", "Tell the second agent who got there first and offer another issue."),
        step(p, "write", "Changed how agents claim an issue", "1 min 20 sec"),
        f'<li style="display: flex; align-items: flex-start; gap: 12px"><span style="flex: 1; max-width: 66ch; '
        f'font-size: 15px; line-height: 1.55; text-wrap: pretty">{answer}</span><span style="margin-left: auto">{actions}</span></li>',
        changes(p, expanded),
    ]


def ChatMessage(small=False, mode="Light", more=False):
    p = Page()
    box = field(p, work_line(small), running(p))
    return window(p, "Message actions", chat(p, exchange(p, small, True, more), box, compact=small), small, mode)


def ChatMessageMore():
    return ChatMessage(more=True)


def ChatMessageOwn():
    p = Page()
    pointer = ('<svg width="20" height="22" viewBox="0 0 20 22" aria-hidden="true" '
               'style="position: absolute; right: 5px; bottom: -10px; pointer-events: none">'
               '<path d="M2 1.5l4.6 17.3 3.5-6.7 7.2-2.3z" stroke="var(--card)" stroke-width="1.6" '
               'stroke-linejoin="round" fill="var(--ink)"></path></svg>')
    actions = (f'<span style="position: absolute; right: calc(100% + 12px); top: 50%; transform: translateY(-50%); '
               f'display: flex; white-space: nowrap; --ko: var(--panel)">{signs(p, True, own=True)}</span>')
    own = said(p, "you", "Now try it with 200 agents." + pointer + actions)
    items = exchange(p) + [swap(own, "align-self: flex-end;", "position: relative; align-self: flex-end;")]
    return window(p, "Actions for your message", chat(p, items, field(p, work_line(), running(p))))


def ChatQuote():
    p = Page()
    words = "who claimed it and when"
    box = field(p, work_line(), running(p), focus=True, quote=words)
    return window(p, "Quote a selection", chat(p, exchange(p, quote=words), box))


def ChatForked():
    p = Page()
    old = "".join(exchange(p))
    back = (f'<a href="ChatMessage.dc.html" style="display: flex; gap: 6px; align-items: center; font-weight: 600; color: var(--acc)">'
            f'{p.ic("undo", 15)}From Merino’s chat, 2:44 PM</a>')
    items = [f'<li><ol style="{UL}; display: flex; flex-direction: column; gap: 13px; {MUT}">{old}</ol></li>', rooms.day(back)]
    opened = [tabs.chat_tab(p, "Merino"), (p.av("Merino", 20), "New chat", True)]
    box = field(p, "Chat only. Merino can’t open files or run commands.", focus=True)
    talk = chat(p, items, box, issue_bar=False)
    browser = watch._header_toggle(p, "globe", "Browser", href="WatchBrowser.dc.html")
    return window(p, "New chat from here", swap(talk, browser, ""), opened=opened)


def panel(p, label, inner, width):
    return (f'<aside aria-label="Beside the chat" style="flex: 0 0 {width}px; min-height: 0; display: flex; flex-direction: column; '
            f'border-left: 1px solid var(--line)"><div style="display: flex; align-items: center; height: 42px; padding: 0 10px; '
            f'border-bottom: 1px solid var(--line)"><div role="tablist" aria-label="Panel" style="display: flex; gap: 4px; flex: 1">'
            + "".join(f'<button role="tab" aria-selected="{str(active).lower()}" tabindex="{0 if active else -1}" '
                      f'style="{QUIET}; height: 30px; {("background: var(--sel); color: var(--ink); font-weight: 600" if active else "")}">'
                      f'{name}</button>' for name, active in [("Merino’s work", False), (label, True)])
            + f'</div>{tool(p, "close", "Close panel")}</div><div role="tabpanel" aria-label="{label}" '
              f'style="flex: 1; min-height: 0; display: flex; flex-direction: column">{inner}</div></aside>')


def ChatChanged(mode="Light"):
    p = Page()
    diff = (code.below(code.lines(code.WHY, 12, 12)) + code.same(14).replace("14 lines are the same.", "14 unchanged lines").replace("Show them", "Expand")
            + code.below(code.lines(code.CLAIM, 30, 34)))
    right = panel(p, "claims.rs", code.filehead(p, right="", about="crates/core/src") + code.sheet_(diff, "Changes to claims.rs"), 508)
    box = field(p, work_line(True), running(p))
    left = chat(p, exchange(p, short=True, expanded=True), box, panel=True, compact=True)
    return window(p, "File changes in this reply", code.across(left, right), mode=mode)


def ChatChapters():
    p = Page()
    names = ["The backup", "Who owns each issue", "Tests", "The import", "Missing authors"]
    rows = []
    for name in names:
        current = name == "The import"
        here = 'aria-current="location"' if current else ""
        look = "background: var(--soft); --ko: var(--soft); color: var(--acc)" if current else ""
        rows.append(f'<li style="display: flex; align-items: center; border-radius: 7px; padding: 2px 5px; {look}">'
                    f'<button {here} style="{QUIET}; color: inherit; flex: 1; gap: 9px">{p.ic("flag", 15)}{name}</button>'
                    f'{tool(p, "more", "Rename or remove " + name) if current else ""}</li>')
    right = panel(p, "Chapters", f'<ol style="{UL}; padding: 12px">{"".join(rows)}</ol>', 332)
    items = [
        said(p, "it", "I kept the original names on the issues. I’ll check the comments separately."),
        rooms.day("Tests"),
        said(p, "you", "What happens when you reach the end of the first page?"),
        step(p, "start", "Tried the import with two pages", "12 sec"),
        said(p, "it", "The importer keeps fetching the first page. I’ll use the marker at the end of each page to fetch the next one."),
        step(p, "start", "Ran the tests again", "14 passed"),
        said(p, "it", "Both pages imported. Each issue appears once."),
        rooms.day("The import"),
        said(p, "you", "Try it with the backup. How many issues do we have on each side?"),
        said(p, "it", "The counts match. Both have 212 open issues and 52 closed, for a total of 264."),
        said(p, "it", "Three people who wrote comments have left the team. Should I keep their names?"),
    ]
    end = f'<div style="text-align: center; margin-bottom: 10px"><button style="{SEC}; {SMALL}">{DOWN(p, 14)}Jump to latest · 3 new messages</button></div>'
    box = field(p, work_line(main=True), end)
    return window(p, "Chapters", code.across(chat(p, items, box, panel=True, issue_bar=False), right))


# Above and below the field
COMMANDS = [("/test", "Run the tests"), ("/commit", "Commit and push"), ("/compact", "Shorten the chat")]


def suggestion(cmd, words="", highlight=False):
    look = "background: var(--sel); --ko: var(--sel)" if highlight else ""
    return (f'<button aria-haspopup="menu" aria-expanded="{str(highlight).lower()}" style="{SEC}; height: 30px; padding: 0 9px; {SMALL}; '
            f'font-weight: 400; {look}"><code style="{MONO}; font-weight: 600; color: var(--acc)">{cmd}</code>{words}</button>')


def suggestions(p, menu=False):
    buttons = []
    for cmd, words in COMMANDS:
        here = menu and cmd == "/commit"
        button = suggestion(cmd, words, here)
        if here:
            choices = [("", "Hide in this chat"), ("", "Never suggest this"), None, (p.ic("plus", 16), "Add a suggestion…")]
            button += tabs.popup(choices, "bottom: calc(100% + 5px); left: 0", 200)
        buttons.append(f'<span style="display: flex; position: relative">{button}</span>')
    return f'<div style="display: flex; gap: 7px; margin-bottom: 5px">{"".join(buttons)}</div>'


def ChatAround(small=False):
    p = Page()
    items = exchange(p, short=small)
    box = field(p, work_line(small), suggestions(p, True) + running(p, True))
    return window(p, "Suggestions and work in progress", chat(p, items, box, compact=small), small)


def settings_group(heading, names):
    rows = []
    for name in names:
        border = "border-top: 1px solid var(--line)" if rows else ""
        note = f'<span style="{SMALL}; {MUT}">Go ahead always shows</span>' if name == "Permissions" else ""
        rows.append(
            f'<li style="display: flex; align-items: center; gap: 10px; min-height: 42px; padding: 0 11px; {border}">'
            f'<button aria-label="Move {name} up or down" title="Move with the arrow keys" '
            f'style="{QUIET}; cursor: grab; padding: 0 6px">{GRIP}</button>'
            f'<span style="flex: 1; font-weight: 500">{name}</span>{note}{flip(name != "Changed files", name)}</li>')
    return f'<h3 style="font-size: 14px; margin: 20px 0 8px">{heading}</h3>' + card(rows, heading)


def ChatAroundSet():
    from agents_may import value
    p = Page()
    you, rows = settings_list.PREF_GROUPS[0]
    groups = [(you, rows + [("chats", "Chats", "ChatAroundSet.dc.html")]), *settings_list.PREF_GROUPS[1:]]
    cross = ("crew", "Crew and accounts", "CrewList.dc.html")
    side = swap(settings_list.settings_side(p, "prefs", "chats"),
                settings_list._group_list_html(p, settings_list.PREF_GROUPS, "chats", cross),
                settings_list._group_list_html(p, groups, "chats", cross))
    preview = field(p, work_line(), suggestions(p) + running(p, True))
    body = (f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px">'
            f'<strong>When to suggest a new chat</strong>{value(p, "Suggest a new chat at", "80% context used")}</div>'
            f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px">'
            f'<h2 style="margin: 0; font-size: 17px">Around the text field</h2>'
            f'<a href="ChatMods.dc.html" style="{SEC}">{p.ic("plus", 16)}Add to this chat…</a></div>'
            f'<div inert style="border: 1px solid var(--line); border-radius: 10px; padding-top: 14px; background: var(--well)">{preview}</div>'
            + settings_group("Above the text field", ["Suggestions", "In the background", "Steps", "Changed files"])
            + settings_group("Below the text field", ["Project", "Branch", "Pull request", "Permissions", "Context used"]))
    return window(p, "Around the text field", settings_list.page_bar("Chats") + column(body, wide=980).replace("overflow: hidden", "overflow: auto", 1),
                  opened=[(p.ic("display", 17), "Preferences", True)], side=side)


def radios(label, chosen, names, heading=True):
    options = []
    for name in names:
        on = name == chosen
        look = "background: var(--soft); --ko: var(--soft); font-weight: 600" if on else "background: none"
        border = "border-top: 1px solid var(--line)" if options else ""
        options.append(
            f'<button role="radio" aria-checked="{str(on).lower()}" tabindex="{0 if on else -1}" '
            f'style="display: flex; align-items: center; width: 100%; gap: 9px; height: 36px; padding: 0 11px; '
            f'border: 0; {border}; {look}">{chats.ring(on)}{name}</button>')
    return ((f'<h3 style="font-size: 14px; margin: 0 0 7px">{label}</h3>' if heading else "") +
            f'<div role="radiogroup" aria-label="{label}" style="border: 1px solid var(--line); border-radius: 8px; '
            f'overflow: hidden">{"".join(options)}</div>')


def tick_line(p, name, on=False):
    return f'<label style="display: flex; align-items: center; gap: 9px; min-height: 28px">{realtick(p, on)}{name}</label>'


def custom_time(p):
    from phone_more import _time_btn

    amount = chats.number(2, 56).replace('role="textbox"', 'role="textbox" tabindex="0" aria-label="Amount of time"')
    units = rad(p, "Unit of time", "hours", "minutes", "hours", "days")
    def row(label, on, fields):
        return (f'<div style="display: flex; align-items: center; gap: 8px">'
                f'<button role="radio" aria-checked="{str(on).lower()}" tabindex="{0 if on else -1}" '
                f'style="{QUIET}; padding: 0; gap: 8px; width: 66px; color: var(--ink)">{chats.ring(on)}{label}</button>'
                f'{fields}</div>')
    return (f'<div role="radiogroup" aria-label="Custom time" style="display: grid; gap: 6px; margin-top: 12px">'
            + row("For", True, amount + units) + row("Until", False, _time_btn(p, "5:00 PM")) + '</div>')


MAY = ["Ask me before anything", "Ask me for the risky things", "Go ahead"]


def ChatGoAhead(mode="Light", duration="1 hour"):
    """The owner opened it from the line under the conversation. It never comes up by itself."""
    p = Page()
    all_chats = duration == "Always"
    small = duration == "Custom…"
    scopes = ("This chat", "All chats")
    scope = rad(p, "Chats", scopes[1] if all_chats else scopes[0], *scopes)
    label = "What your agents can do" if all_chats else "What Merino can do"
    choices = radios(label, "Go ahead", MAY, heading=False)
    how_long = rad(p, "Duration", duration, "1 hour", "Custom…", "Always")
    extra = custom_time(p) if small else ""
    if all_chats:
        extra = (f'<div style="display: flex; justify-content: space-between; margin-top: 15px; padding-top: 12px; '
                 f'border-top: 1px solid var(--line); {SMALL}"><span style="{MUT}">This chat</span>'
                 f'<strong>Ask me for the risky things</strong></div>')
    who = "Your agents" if all_chats else "Merino"
    inner = (f'<div style="padding: 14px 18px 10px"><div style="display: flex; margin-bottom: 12px">{scope}</div>{choices}'
             f'<p style="margin: 6px 0 14px; {SMALL}; {MUT}">Also called Bypass permissions or Full Access</p>'
             f'<div style="display: flex; align-items: center; justify-content: space-between"><strong>Duration</strong>{how_long}</div>{extra}'
             f'<p style="line-height: 1.45; margin: 12px 0 5px; text-wrap: pretty">{who} can delete files and send data without asking you first. New websites still need approval. So do dangerous deletions if the last stop is on.</p>'
             f'<a href="AgentsMay.dc.html" style="{LINK}; {SMALL}">All projects and chats</a></div>')
    action = "Turn on" if small else "Done"
    pane = swap(pane_dialog(p, label, 432, inner + footer("", "", f'<button style="{PRIM}">{action}</button>')),
                "Nonlinear asks you", label)
    over = f'<div style="position: absolute; z-index: 3; right: 12%; bottom: 53px">{pane}</div>'
    box = field(p, work_line(compact=small, ahead=duration), running(p))
    caption = "Go ahead for a custom duration" if small else "This chat still requires approval" if all_chats else "Go ahead for an hour"
    return window(p, caption, chat(p, exchange(p, short=small), box, compact=small), small, mode, over)


def ChatGoAheadAll():
    return ChatGoAhead(duration="Always")


def ChatGoAheadTime():
    return ChatGoAhead(duration="Custom…")


# Pieces for a conversation
def knitting(size):
    """The same face as the crew portrait, with the work held in front."""
    return f"""<svg role="img" aria-label="A sheep that knits" width="{size}" height="{size}" viewBox="0 0 54 54" style="flex: none">
<rect width="54" height="54" rx="16" fill="{AV["Merino"][1]}"></rect>
<g fill="white"><ellipse cx="27" cy="37" rx="16" ry="12"></ellipse>
<circle cx="14" cy="36" r="6"></circle><circle cx="40" cy="36" r="6"></circle></g>
<use href="#av-Merino" x="6" y="-3" width="42" height="42"></use>
<g stroke="#70442F" stroke-width="2" stroke-linecap="round">
<path d="M6 25L34 41M48 25L20 41"></path><circle cx="6" cy="25" r="1.4"></circle><circle cx="48" cy="25" r="1.4"></circle></g>
<g fill="#D9A08B"><circle cx="14" cy="31" r="3.5"></circle><circle cx="40" cy="31" r="3.5"></circle></g>
<path d="M19 36Q26 34 35 36L37 50Q30 53 21 51Z" fill="#A53338"></path>
<path d="M20 40Q27 39 35 40M21 46Q29 47 36 45" stroke="#FFD68C" stroke-width="2.5" fill="none"></path>
<path d="M22 50v3m4-3v4m4-4v4m4-5v4" stroke="#A53338" stroke-width="2"></path></svg>"""


def example(p, name):
    """A crop of the field, status line or panel where each piece goes."""
    if name == "A sheep that knits":
        return knitting(42)
    if name == "My list":
        return f'<span>{p.ic("check", 13, "color: var(--done)")} Read the issue<br>{p.ic("todo", 13)} Try it twice</span>'
    if name == "Scratchpad":
        return f'<span style="border-left: 2px solid var(--line); padding-left: 8px">Ask about<br>the lock…</span>'
    if name == "Changed files":
        return f'<span>claims.rs<br>{counts(14, 7)}</span>'
    samples = {
        "Suggestions": f'<code style="{MONO}; color: var(--acc)">/test</code> Run the tests',
        "In the background": code.sign("terminal", 14) + "3 running · 42 sec",
        "What’s left": "17% left this week",
        "Checks": "PR 33 " + checks(),
        "Last test run": p.ic("check", 14, "color: var(--done)") + "212 passed · 2:41",
        "Timer": p.ic("away", 15) + "1 hr 12 min",
    }
    bit = f'<span style="display: flex; align-items: center; justify-content: center; gap: 4px">{samples[name]}</span>'
    box = (f'<span style="display: flex; justify-content: flex-end; padding: 3px 5px; border: 1px solid var(--line); '
           f'background: var(--card); border-radius: 6px">{p.ic("send", 13, "color: var(--acc)")}</span>')
    return f'<span style="width: 100%; display: grid; gap: 4px">{bit + box if name in ("Suggestions", "In the background") else box + bit}</span>'


PIECES = [
    ("Suggestions", "Commands for your current task."),
    ("In the background", "Which commands are running and for how long."),
    ("What’s left", "How close you are to your plan limit."),
    ("Checks", "Status of each pull request check."),
    ("Last test run", "When the tests ran and how many passed."),
    ("My list", "Tasks you can check off as you go."),
    ("Scratchpad", "Notes you can turn into a page."),
    ("Changed files", "Every file changed in this chat."),
    ("Timer", "A reminder when it’s time to stop."),
    ("A sheep that knits", "The scarf grows as you work."),
]


def piece(p, name, note):
    on = name in ("Checks", "A sheep that knits")
    return (f'<li style="display: flex; align-items: center; gap: 12px; border: 1px solid var(--line); '
            f'border-radius: 9px; padding: 10px 6px 10px 10px; min-width: 0">'
            f'<span aria-hidden="true" style="box-sizing: border-box; flex: none; width: 142px; height: 62px; padding: 8px; '
            f'display: grid; place-items: center; border-radius: 7px; background: var(--well); --ko: var(--well); '
            f'{SMALL}; {MUT}">{example(p, name)}</span><span style="flex: 1; line-height: 1.5">'
            f'<strong>{name}</strong><br><span style="{SMALL}; {MUT}">{note}</span></span>{flip(on, name)}</li>')


def ChatMods(mode="Light"):
    p = Page()
    beside = f'<span style="position: absolute; right: 14px; bottom: 40px; display: flex" title="A sheep that knits">{knitting(52)}</span>'
    items = exchange(p) + [said(p, "you", "Now try it with 200 agents."), step(p, "start", "Working for 1 min 20 sec")]
    box = field(p, work_line(dots=True), writing=True, beside=beside)
    talk = chat(p, items, box)
    scope = rad(p, "Where to add it", "This chat", "This chat", "All chats", "A project")
    head = (f'<div style="display: flex; align-items: center; gap: 14px; padding: 17px 18px 16px 22px">'
            f'<h2 style="font-size: 19px; flex: 1; margin: 0">Add to this chat</h2>{scope}{tool(p, "close", "Close")}</div>')
    pieces = (f'<ul style="{UL}; padding: 0 20px 18px; display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px">'
              + "".join(piece(p, *entry) for entry in PIECES) + "</ul>")
    make = f'<button aria-haspopup="menu" aria-expanded="false" style="{SEC}">{p.ic("plus", 16)}Make your own…</button>'
    limit = "Add-ons can’t answer permission requests, turn on “Go ahead,” edit messages or mimic Nonlinear’s prompts."
    over = veil(dialog("Add to this chat", 1000, head + pieces + footer(limit, "", make)), 104)
    return window(p, "Add to this chat", talk, mode=mode, over=over)


def preview(p, items, piece_, foot, working=False):
    message = (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 30px; margin: 0 2px 7px; '
               f'{SMALL}; font-weight: 600">{piece_}</div>')
    return (f'<div inert style="border: 1px solid var(--line); border-radius: 10px; background: var(--panel); --ko: var(--panel)">'
            f'<ol style="{UL}; display: flex; flex-direction: column; gap: 13px; padding: 18px">{"".join(items)}</ol>'
            f'{field(p, foot, message, writing=working)}</div>')


def ChatModOwn():
    p = Page()
    def pick(name):
        return f'<button aria-haspopup="listbox" aria-expanded="false" style="{SEC}; justify-content: space-between">{name}{DOWN(p, 12)}</button>'
    def value(label, text):
        return (f'<input aria-label="{label}" value="{text}" style="min-width: 0; border: 1px solid var(--line); '
                f'border-radius: 7px; background: var(--card); padding: 6px 11px; {MONO if text.startswith("/") else ""}">')
    form = (f'<div style="display: grid; align-items: center; grid-template-columns: 58px 110px 1fr; gap: 12px">'
            f'<strong>When</strong><span style="grid-column: span 2">{pick("a check fails")}</span>'
            f'<strong>Show</strong>{pick("Text")}{value("Text to show", "Something broke")}'
            f'<span style="{MUT}">and</span>{pick("Button")}{value("Command to insert", "/fix")}</div>')
    example_ = preview(p, [said(p, "you", "How did the checks go?"),
                           said(p, "it", "Five passed. The test with two agents failed.")],
                       f'{p.st("stuck", 16)}Something broke'
                       f'<button style="{SEC}; height: 30px; padding: 0 9px; {SMALL}; {MONO}; color: var(--acc)">/fix</button>',
                       work_line(True))
    note = "Clicking this built-in button inserts /fix here without sending it or asking for permissions."
    content = (title("Create a button") + f'<div style="padding: 20px">{form}'
               f'<h3 style="margin: 24px 0 9px; font-size: 14px">Preview</h3>{example_}</div>'
               + footer(note, "Cancel", f'<button style="{PRIM}">Add to this chat</button>'))
    over = veil(dialog("Create a button", 660, content), 160)
    return window(p, "Create a button", chat(p, exchange(p), field(p, work_line())), over=over)


def ChatModMake():
    p = Page()
    items = [
        said(p, "you", "Show me how many tests are left"),
        said(p, "it", "Where should the count go?"),
        said(p, "you", "Just above the text field. Hide it when the last test finishes."),
        step(p, "write", "Created the counter", "28 sec"),
        said(p, "it", "The counter appears only when the test results in this chat include a total."),
    ]
    box = field(p, quiet_button("Main folder", attrs='aria-haspopup="menu" aria-expanded="false"') + ' · '
                + quiet_button("Asks · project", attrs='aria-haspopup="dialog" aria-expanded="false" aria-label="Asks before risky actions, set for this project"'))
    left = chat(p, items, box, panel=True, issue_bar=False)
    sample = preview(p, [said(p, "you", "Try all 200 again, please."),
                         said(p, "it", "I’ll start with the ones that failed last time."),
                         step(p, "start", "Running the tests", "188 of 200"),
                         said(p, "it", "All 188 have passed so far.")],
                     f'{p.ic("todo", 16, "color: var(--acc)")}12 tests left',
                     work_line(True), True)
    rights = (f'<section style="margin-top: 22px; border-top: 1px solid var(--line); padding-top: 18px">'
              f'<h3 style="font-size: 15px; margin: 0 0 9px">Counter permissions</h3>'
              f'{tick_line(p, "Read this chat", True)}{tick_line(p, "Fill in the message field")}</section>')
    right = (f'<section style="flex: 0 0 49%; min-width: 0; padding: 24px; box-sizing: border-box; background: var(--well)">'
             f'<h2 style="font-size: 16px; margin: 0 0 14px">Chat preview</h2>{sample}{rights}'
             f'<button style="{PRIM}; margin-top: 20px">Use in my chats</button></section>')
    body = settings_list.page_bar("Build with an agent") + code.across(left, swap(chats.edge(at=51), "Make bigger or smaller", "Resize preview"), right)
    return window(p, "Build with an agent", body, opened=[tabs.chat_tab(p, "Merino"), (p.ic("write", 17), "Build with an agent", True)])


chats31 = [
    [("ChatMessage", "Message actions", ChatMessage, False),
     ("ChatMessageDark", "Message actions, dark", lambda: ChatMessage(mode="Dark"), False),
     ("ChatMessageSmall", "Message actions, smallest window", lambda: ChatMessage(True), True)],
    [("ChatMessageMore", "Message menu", ChatMessageMore, False),
     ("ChatForked", "New chat from here", ChatForked, False),
     ("ChatChapters", "Chat chapters", ChatChapters, False),
     ("ChatMessageOwn", "Actions for your message", ChatMessageOwn, False),
     ("ChatQuote", "Quote a selection", ChatQuote, False)],
    [("ChatChanged", "File changes in this reply", ChatChanged, False),
     ("ChatChangedDark", "File changes in this reply, dark", lambda: ChatChanged("Dark"), False)],
    [("ChatAround", "Suggestions and work in progress", ChatAround, False),
     ("ChatAroundSmall", "Suggestions and work in progress, smallest window", lambda: ChatAround(True), True),
     ("ChatAroundSet", "Around the text field", ChatAroundSet, False)],
    [("ChatGoAhead", "Go ahead for an hour", ChatGoAhead, False),
     ("ChatGoAheadDark", "Go ahead for an hour, dark", lambda: ChatGoAhead("Dark"), False),
     ("ChatGoAheadAll", "This chat still requires approval", ChatGoAheadAll, False),
     ("ChatGoAheadTime", "Go ahead for a custom duration, smallest window", ChatGoAheadTime, True)],
    [("ChatMods", "Add to this chat", ChatMods, False),
     ("ChatModsDark", "Add to this chat, dark", lambda: ChatMods("Dark"), False)],
    [("ChatModOwn", "Create a button", ChatModOwn, False),
     ("ChatModMake", "Build with an agent", ChatModMake, False)],
]
chats31 = [[(name, caption, newest(draw), small) for name, caption, draw, small in row] for row in chats31]
