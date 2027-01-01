"""Stage 9i, Task 7c. A handoff in the same conversation."""
import chat_messages as chat
import chats
import rooms
import settings_list
from accounts import LINK, QUIET
from agent_choices import LINE
from agents_may import value
from chats import SMALL, step
from daily import CARET
from keys import rad
from kit import Page, SEC, newest
from rooms import said
from routing import INFO, card, column, flip, info, told
from screens import MUT
from teams import row
from tools_more import fold_row
from workbench import across

AUTO = "Refresh context automatically"
ASKED = "Tell the second agent who got there first and offer another issue."
TEST = "Try it with 200 agents at once."


def amount(n, label, width=48):
    return chats.number(n, width).replace('role="textbox"', f'role="textbox" tabindex="0" aria-label="{label}"')


def LongChatSet(small=False):
    p = Page()
    INFO["Handoff"] = ("A short document the agent writes for itself: what you asked for, what was decided, "
                       "what’s done and what’s next. You can read and change it.")
    try:
        about = info("Handoff")
    finally:
        del INFO["Handoff"]
    choice = rad(p, chat.LONG_CHAT, AUTO, "Remind me", AUTO, "Do nothing")
    first = (f'<div style="padding: 14px 0">{choice}'
             f'<p style="margin: 10px 0 0">You stay in the same chat. The agent continues from a handoff.{about}</p>'
             f'<p style="margin: 4px 0 0; {SMALL}; {MUT}">Writing a handoff uses one more answer. After that, each message is smaller.</p></div>')
    number, unit, other = ("160,000", "tokens", "80% full") if small else ("80", "% full", "160,000 tokens")
    at = (f'<strong>At</strong>{amount(number, unit, 84 if small else 58)}{value(p, "Unit", unit)}'
          f'<span style="{MUT}">{other} for Merino</span>')
    def timing(words, on):
        return (f'<button role="radio" aria-checked="{str(on).lower()}" tabindex="{0 if on else -1}" '
                f'style="{QUIET}; color: var(--ink); padding: 0; gap: 9px">{chats.ring(on)}{words}</button>')
    when = (f'<div role="radiogroup" aria-label="When to refresh context" style="padding: 8px 0">'
            f'{timing("When it gets there", False)}<div style="{LINE}; margin-top: 3px">'
            f'{timing("After it was shortened", True)}{amount(2, "Times shortened")}times</div></div>')
    preview = "Show me the handoff first"
    lines = [row(first, first=True), row(at, 54), row(when),
             fold_row(p, "More options", "1", "", open_=True),
             row(f'<span style="flex: 1; padding-left: 24px">{preview}</span>{flip(False, preview)}')]
    body = (f'<h2 style="margin: 0 0 12px; font-size: 17px">{chat.LONG_CHAT}</h2>' + card(lines, chat.LONG_CHAT) +
            f'<a href="ChatAroundSet.dc.html" style="{LINE}; margin-top: 22px; font-weight: 600">'
            f'Around the text field{p.ic("chevron", 13, MUT)}</a>')
    return chat.window(p, chat.LONG_CHAT, settings_list.page_bar("Chats", small=small) + column(body, small), small,
                       opened=[(p.ic("display", 17), "Preferences", True)],
                       side=settings_list.settings_side(p, "prefs", "chats", small))


def handoff(p):
    def at(time, who="your"):
        # Every line leads back to the message it comes from.
        return (f' <button aria-label="Go to {who} message of {time} PM" title="Go to this message" '
                f'style="{LINK}; {SMALL}; {MUT}; white-space: nowrap">{time} PM</button>')
    def part(label, text):
        return (f'<h3 style="margin: 16px 0 4px; font-size: 14px">{label}</h3>'
                f'<p style="margin: 0; line-height: 1.5">{text}</p>')
    head = (f'<div style="{LINE}"><h2 style="margin: 0; flex: 1; font-size: 18px">NON-14</h2>'
            f'<span style="{SMALL}; {MUT}">9:40 PM</span><button style="{SEC}">{p.ic("write", 15)}Edit</button></div>')
    added = (f'<section style="margin-top: 20px; padding: 13px 15px; border-radius: 9px; background: var(--well); '
             f'--ko: var(--well); line-height: 1.6"><strong>Added by Nonlinear</strong>'
             f'<div style="{SMALL}; margin-top: 5px">NON-14 · Pull request 33<br>non-14 / non-14-single-claim · 2 files not pushed<br>'
             f'Asks before risky actions · Set for this project</div>'
             f'{chat.quiet_button(p.ic("chevron", 12) + "Files, rules, tools and last 4 messages", attrs="aria-expanded=\"false\"")}</section>')
    inner = (f'<article tabindex="0" style="padding: 18px 22px; overflow: auto">{head}'
             + part("What you asked for", f'“{ASKED}”{at("9:04")}<br>“{TEST}”{at("9:31")}')
             + part("Why", "Two agents could both think they had the same issue." + at("8:52"))
             + part("Decided", "Check and claim in one step. The first agent gets the issue." + at("8:53", "Merino’s"))
             + part("Done", "Changed how claims work. With two agents, only one got the issue." + at("9:12", "Merino’s"))
             + part("What didn’t work", "Checking first left time for another agent to claim it." + at("8:53", "Merino’s"))
             + part("Open", "Do all 199 other agents get the right name?" + at("9:31"))
             + part("Next", "Run the test with 200 agents and check every reply." + at("9:32", "Merino’s"))
             + added + '</article>')
    return chat.panel(p, "Handoff", inner, 460)


def ChatFresh(mode="Light", state="refreshed"):
    p = Page()
    panel = state == "handoff"
    working = state == "soon"
    items = [
        said(p, "you", "How did two agents get the same issue?"),
        step(p, "docs", "Read NON-14 and both claims"),
        said(p, "it", "Both checked before either one claimed it. I can make checking and claiming one step."),
        said(p, "you", ASKED),
        step(p, "write", "Changed how agents claim an issue", "1 min 20 sec"),
        said(p, "it", "Only one agent got the issue. The other saw who had it and got a different issue to try."),
        said(p, "you", TEST),
        said(p, "it", "I’ll start them all at the same time and check each reply." + (CARET if working else "")),
    ]
    above = ""
    if working:
        above = (f'<div role="status" style="{LINE}; margin: 0 3px 9px; {SMALL}; {MUT}">'
                 f'Refreshes context after this answer<button style="{LINK}">Not now</button></div>')
    elif state == "failed":
        items.append(rooms.day("Context wasn’t refreshed. The chat continues as before."))
    else:
        link = "Handoff" if panel else f'<a href="ChatHandoff.dc.html" style="{LINK}">Handoff</a>'
        back = chat.quiet_button(p.ic("undo", 15), attrs='aria-label="Go on with the old conversation" title="Go on with the old conversation"')
        items.extend([rooms.day(f'<span style="{LINE}">Context refreshed at 9:40 PM · {link}{back}</span>'),
                      step(p, "start", "Tried 200 claims at once", "12 sec"),
                      said(p, "it", "One agent got the issue. All 199 others saw the same name."),
                      said(p, "you", "What if there’s no other issue to offer?"),
                      said(p, "it", "I’ll check what the last agent sees when the list is empty.")])
    percent = "80%" if working or state == "failed" else "4%"
    foot = chat.work_line(compact=panel).replace("62%", percent)
    talk = chat.chat(p, items, chat.field(p, foot, above, writing=working), panel=panel, compact=panel)
    if panel:
        talk = talk.replace("WatchHidden.dc.html", "ChatFresh.dc.html")
        talk = across(talk, handoff(p))
    return chat.window(p, "Refresh context", talk, mode=mode)


refresh31 = [
    [("LongChatSet", chat.LONG_CHAT, LongChatSet, False),
     ("LongChatSetSmall", chat.LONG_CHAT + ", smallest window", lambda: LongChatSet(True), True)],
    [("ChatFreshSoon", "While Merino works", lambda: ChatFresh(state="soon"), False),
     ("ChatFreshFailed", "Context wasn’t refreshed", lambda: ChatFresh(state="failed"), False)],
    [("ChatFresh", "Context refreshed", ChatFresh, False),
     ("ChatFreshDark", "Context refreshed, dark", lambda: ChatFresh("Dark"), False)],
    [("ChatHandoff", "Read and edit the handoff", lambda: ChatFresh(state="handoff"), False)],
]
refresh31 = [[(name, caption, newest(told(draw)), small) for name, caption, draw, small in r] for r in refresh31]
