"""Page suggestions and the passage shown in Inbox. December 18, 2026."""
import chat_messages as chat
import docs_pages as docs
import held_together as share
import reviewers
import teams_and_agents as tabs
from accounts import LINK, QUIET
from accounts_more import swap
from chats import SMALL
from issue import act
from keys import rad
from kit import POP, Page, newest, sidebar
from needs_you import HIDDEN
from routing import B
from screens import MUT

ADDITION = "If you need the issue, ask that agent to hand it over."
WHY = "This gives the next agent a way to take over without interrupting the work."
FIRST = docs.FIRST + "is told who has it."
HINT = f"{SMALL}; {MUT}"
LINE = "display: flex; align-items: center; gap: 8px"


def mark(text, add=True):
    tag, color, label = ("ins", "done", "added") if add else ("del", "stuck", "removed")
    return (f'<{tag} style="color: var(--{color}); text-decoration-thickness: 1.5px; text-underline-offset: 3px">'
            f'<span {HIDDEN}>{label} </span>{text}</{tag}>')


def passage():
    return FIRST + " " + mark(ADDITION)


def actions(changed=False):
    accept = act("Accept")
    if changed:
        accept = accept.replace("<button ", '<button disabled title="Review the changed passage first" ', 1)
    return f'<div style="{LINE}; gap: 5px; flex-wrap: wrap">{accept}{act("Edit")}{act("Decline")}</div>'


def reply():
    return (f'<input aria-label="Reply to Shetland" placeholder="Reply…" style="width: 100%; box-sizing: border-box; '
            f'height: 32px; padding: 0 10px; background: var(--card); border: 1px solid var(--line); border-radius: 7px">')


def notes(p, changed):
    def name(who, time):
        return (f'{p.av(who, 22)}<strong style="{B}">{who}</strong>'
                f'<span style="margin-left: auto; {HINT}">{time} min ago</span>')

    def closed(who, time, what):
        return (f'<button aria-expanded="false" style="display: block; width: 100%; text-align: left; padding: 12px; '
                f'border-radius: 9px; border: 1px solid var(--line); background: var(--card)">'
                f'<span style="{LINE}">{name(who, time)}</span><span style="display: block; margin-top: 6px; {HINT}">{what}</span></button>')

    warning = ('<strong style="color: var(--prog)">This part has changed since</strong>' if changed else "")
    return (f'<aside aria-label="Suggestions" style="display: grid; align-content: start; gap: 12px; font-size: 14px; line-height: 1.45">'
            f'<section style="display: grid; gap: 10px; padding: 13px; background: var(--card); --ko: var(--card); '
            f'border: 1.5px solid var(--acc); border-radius: 10px">'
            f'<div style="{LINE}">{name("Shetland", 6)}</div>{warning}<p style="margin: 0">{WHY}</p>{actions(changed)}'
            f'<div style="padding-top: 10px; border-top: 1px solid var(--line)"><div style="{LINE}">{name("Merino", 3)}</div>'
            f'<p style="margin: 6px 0 0">That would have helped me yesterday.</p></div>{reply()}</section>'
            + closed("Merino", 14, "Replace “ends” with “expires” in 2 places")
            + closed("Shetland", 38, "Clarify who reads the handoff")
            + f'<button style="{LINK}; {SMALL}; justify-self: start">Past suggestions</button></aside>')


def compare():
    sections = [
        ("Claiming an issue", FIRST, "Only one agent can claim an issue at a time. If someone else has it, ask them for a handoff."),
        ("When it ends", "A claim ends after 30 quiet minutes. The notes stay, so the next agent starts where the last one stopped.",
         "After 30 quiet minutes, the claim expires. The next agent can pick up where the last one stopped by reading the notes."),
        ("What happens next", docs.grid(docs.ENDS[:3]), docs.grid([docs.ENDS[0], ("Work is done", "The issue goes to review"),
                                                                  ("An agent takes over", "That agent reads the handoff first.")])),
    ]
    return "".join(f'<section><h3 style="font-size: 16px; margin: 16px 0 6px">{heading}</h3>'
                   f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; font-size: 15px">'
                   f'<div><strong style="{HINT}">Current</strong><div>{old}</div></div>'
                   f'<div><strong style="{HINT}">Suggested</strong><div>{new}</div></div></div></section>'
                   for heading, old, new in sections)


def PageSuggest(small=False, mode="Light", state=""):
    p = Page()
    changed, big, choosing = state == "changed", state == "big", state == "mode"
    if big:
        body = (f'<div style="{LINE}; font-size: 14px">{p.av("Merino", 22)}<strong>Merino</strong>'
                f'<span style="{HINT}">14 min ago</span><span style="flex: 1">Make handoffs easier to follow.</span>{actions()}</div>'
                + compare())
    else:
        rename = mark("ends", False) + " " + mark("expires")
        text = docs.P_(passage())
        if changed:
            text = (f'<strong style="{HINT}">Current</strong>' + docs.P_(FIRST + " Contact the agent before starting work.")
                    + f'<strong style="{HINT}">Suggested</strong>' + text)
        table = docs.grid([*docs.ENDS[:2], (docs.ENDS[2][0], mark("The next one", False) + " " +
                                            mark("The next agent") + " reads its handoff first")])
        text += share.callout(p).replace("claim ends", "claim " + rename) + docs.H3_("When it " + rename) + table
        body = (f'<div style="display: grid; grid-template-columns: minmax(0, 1fr) {258 if small else 290}px; '
                f'gap: {16 if small else 26}px; padding-bottom: 20px"><div>{text}</div>{notes(p, changed)}</div>')

    picker = rad(p, "Page mode", "Suggesting" if choosing else "Editing", "Editing", "Suggesting")
    batch = "" if big else act("Next") + act("Accept all") + act("Decline all")
    bar = (f'<div style="{LINE}; flex-wrap: wrap; padding: 10px 0; margin: 0 0 18px; border-block: 1px solid var(--line); '
           f'font-size: 14px"><strong>{"1 suggestion" if big else "3 suggestions"}</strong>{batch}'
           f'<button style="{QUIET}; margin-left: auto">Hide suggestions</button></div>')
    if choosing:
        # A draft in Suggesting mode hasn't joined the three pending suggestions.
        draft = (f'<div style="{POP}; position: absolute; top: 100%; right: 0; z-index: 3; width: 340px; padding: 14px; '
                 f'font-size: 14px; line-height: 1.45"><strong>Suggest a change</strong>'
                 f'<p style="margin: 8px 0">{mark("quiet minutes", False)} {mark("minutes of inactivity")}</p>'
                 f'<input aria-label="Reason" value="This makes the time limit clearer." style="width: 100%; '
                 f'box-sizing: border-box; padding: 8px; border: 1px solid var(--line); border-radius: 7px; background: var(--card)">'
                 f'<div style="{LINE}; justify-content: flex-end; margin-top: 10px">{act("Cancel")}{act("Suggest")}</div></div>')
        picker = f'<span style="position: relative; display: inline-flex">{picker}{draft}</span>'
        body = body.replace("quiet minutes", '<span style="background: var(--sel)">quiet minutes</span>')
    art = docs.article(p, docs.TITLE, docs.state(p, docs.CHECKED), body, bar, small)
    art = swap(art, '<article style="', '<article tabindex="0" aria-label="Page with suggestions" style="overflow: auto; ')
    art = swap(art, 'max-width: 624px', 'max-width: 980px')
    art = swap(art, '18px 52px 0' if small else '34px 64px 0', '16px 16px 0 42px' if small else '28px 28px 0')
    art = swap(art, '<button aria-expanded="false" style="height: 30px;', picker +
               f'<a href="PageSuggestAgents.dc.html" style="{QUIET}">Share…</a><button aria-expanded="false" style="height: 30px;')
    tree = "" if small else share.nested_tree(p, docs.TITLE)
    page = docs.head(p, small) + f'<div style="flex: 1; min-height: 0; display: flex">{tree}{art}</div>'
    return chat.window(p, docs.TITLE, page, small, mode, opened=[(p.ic("docs", 17), docs.TITLE, True), tabs.chat_tab(p, "Merino")],
                       side=sidebar(p, "docs", small))


suggest31 = [
    [("PageSuggest", "Suggestions on a page", PageSuggest, False),
     ("PageSuggestDark", "Suggestions on a page, dark", lambda: PageSuggest(mode="Dark"), False),
     ("PageSuggestSmall", "Suggestions on a page, smallest window", lambda: PageSuggest(True), True)],
    [("PageSuggestMode", "Suggesting a change", lambda: PageSuggest(state="mode"), False),
     ("PageSuggestChanged", "The passage changed", lambda: PageSuggest(state="changed"), False),
     ("PageSuggestBig", "Compare a rewrite by section", lambda: PageSuggest(state="big"), False),
     ("PageSuggestAgents", "Who can decide on suggestions", lambda: reviewers.PageShareAgents(decisions=True), False)],
]
suggest31 = [[(name, caption, newest(draw), small) for name, caption, draw, small in row] for row in suggest31]
