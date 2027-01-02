"""Tips in chats: one quiet line above the text field, and its switch in Settings."""
import chat_messages as cm
import settings_one
from accounts import LINK, QUIET
from chats import SMALL, tool
from kit import Page, newest
from rooms import said
from routing import card, flip
from screens import MUT
from teams import GRIP


def tip_line(p, small=False):
    """One quiet line above the message box: no colored box, no blinking icon, no exclamation mark."""
    text = "Nonlinear can write the handoff and continue in this chat when it gets long."
    actions = (
        f'<span style="display: inline-flex; align-items: center; gap: 10px; flex: none">'
        f'<a href="SettingsChats.dc.html" style="{LINK}; {SMALL}">Show setting</a>'
        f'<a href="GuideArticle.dc.html" style="{QUIET}; {SMALL}; padding: 0; height: 22px; font-weight: 500">Learn more</a>'
        f'{tool(p, "close", "Close tip")}</span>'
    )
    return (
        f'<div role="status" style="display: flex; align-items: center; flex-wrap: wrap; '
        f'gap: 4px 12px; margin: 0 2px 6px; font-size: 13px; line-height: 1.45; {MUT}">'
        f'<span style="flex: 1 1 {"260px" if small else "360px"}; min-width: 0">{text}</span>'
        f'{actions}</div>'
    )


def handoff_exchange(p, short=False):
    items = cm.exchange(p, short=short)
    return items + [
        said(p, "you", "Can you write a handoff note for the next agent so I can start a fresh chat?"),
    ]


def ChatTip(small=False, mode="Light", with_suggestions=False):
    p = Page()
    above = tip_line(p, small=small)
    if with_suggestions:
        above = cm.suggestions(p) + above
    box = cm.field(p, cm.work_line(small), above)
    caption = (
        "Tip with suggestions above the message box" if with_suggestions
        else "Tip above the message box, smallest window" if small
        else "Tip above the message box, dark" if mode == "Dark"
        else "Tip above the message box"
    )
    return cm.window(p, caption, cm.chat(p, handoff_exchange(p, short=small), box, compact=small), small, mode)


def ChatTipsSettings():
    p = Page()
    above_rows = [
        ("Suggestions", "Nonlinear uses rules on this Mac to suggest up to three actions.", True, ""),
        ("In the background", "Show running commands in chats with project access.", True, ""),
        ("Changed files", "Count the changed files listed in the messages shown.", False, ""),
        ("Tips", "Show a quiet line when a built-in feature can help with what you just asked.", True,
         f'<button style="{LINK}; {SMALL}; margin-top: 4px">Show closed tips again</button>'),
    ]
    rows = []
    for name, note, on, extra in above_rows:
        border = "border-top: 1px solid var(--line)" if rows else ""
        rows.append(
            f'<li style="display: flex; align-items: center; gap: 10px; min-height: 46px; padding: 8px 11px; {border}">'
            f'<button aria-label="Move {name} up or down" title="Move with the arrow keys" '
            f'style="{QUIET}; cursor: grab; padding: 0 6px">{GRIP}</button>'
            f'<span style="flex: 1; min-width: 0"><strong style="font-weight: 500">{name}</strong>'
            f'<span style="display: block; {SMALL}; {MUT}; margin-top: 2px">{note}</span>{extra}</span>'
            f'{flip(on, name)}</li>'
        )
    below_rows = cm.settings_group("Below the message box", ["Project", "Branch and folder", "Permissions", "Context used"])
    preview = (
        f'<div aria-hidden="true" style="margin: 10px 0 16px; padding: 12px 14px; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--side); --ko: var(--side); {SMALL}; {MUT}">'
        f'<div style="display: flex; flex-wrap: wrap; gap: 4px 14px">'
        f'<span>Run the tests</span><span>3 commands running</span><span>Tip when a feature can help</span></div>'
        f'<p style="display: flex; justify-content: space-between; margin: 8px 0; padding: 9px 12px; '
        f'border: 1px solid var(--line); border-radius: 8px; background: var(--panel); --ko: var(--panel); color: var(--ink)">'
        f'Write a message {p.ic("send", 15, MUT)}</p>'
        f'<div style="display: flex; flex-wrap: wrap; gap: 4px 14px">'
        f'<span>Your project</span><span>work · Branch main</span><span>Ask me before anything</span><span>62% context used</span></div></div>'
    )
    body = (
        f'<section class="settings-section">'
        f'<div class="settings-heading"><h2>Around the message box</h2></div>'
        f'{preview}'
        f'<h3 style="font-size: 14px; margin: 18px 0 8px">Above the message box</h3>'
        f'{card(rows, "Above the message box")}'
        f'{below_rows}'
        f'</section>'
    )
    return settings_one.frame(p, "chats", body, height=960)


tips = [
    [("ChatTip", "Tip above the message box", ChatTip, False),
     ("ChatTipDark", "Tip above the message box, dark", lambda: ChatTip(mode="Dark"), False),
     ("ChatTipSmall", "Tip above the message box, smallest window", lambda: ChatTip(small=True), True),
     ("ChatTipSuggestions", "Tip with suggestions above the message box", lambda: ChatTip(with_suggestions=True), False),
     ("ChatTipsSettings", "Tips in Settings > Chats and memory > Around the message box", ChatTipsSettings, False)],
]
tips = [[(name, caption, newest(draw), small) for name, caption, draw, small in row] for row in tips]
