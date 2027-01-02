"""More AI programs, Task 10. Account limits at the point of writing."""
import chat_messages as chat
import chats
import keys
import lead_more
import pop_out
import rooms
import routing
import usage
from accounts import LINK
from accounts_more import ONE, swap
from chats import SMALL, step, tool
from daily import CARET
from kit import PRIM, WINDOW, Page, newest, wrap
from rooms import said
from screens import MUT


HOURS = "90% of your 5-hour limit is used. Resets at 4:10 PM."
WEEK = "95% of your weekly limit is used. Resets Tuesday at 7:00 PM."
EMPTY = "You’ve used all of your 5-hour limit. Your next message will wait until 4:10 PM."


def limits():
    """The same three lines, in the same order, as AI plans for this account."""
    tuesday = "Tuesday at 7:00 PM"
    return (f'<section aria-label="Limits for {ONE}" style="display: grid; gap: 8px; padding: 12px 14px; '
            f'border: 1px solid var(--line); border-radius: 9px 9px 0 0; background: var(--card)">'
            f'<strong style="font-size: 14px">{ONE}</strong>'
            + usage.limit("This week, all models", 95, tuesday, True, warn=True)
            + usage.limit("This week, Opus", 74, tuesday, True)
            + usage.limit("5 hours", 35, "today at 4:10 PM", True) + '</section>')


def warning(p, words=HOURS, opened=False, narrow=False, key=False):
    empty = words == EMPTY
    color = "--stuck" if empty else "--prog"
    icon = p.ic("key" if key else "away", 16, f"color: var({color}); margin-top: 2px")
    first, _, rest = words.partition(". ")
    text = f'<strong style="font-weight: 600">{first + "." if rest else words}</strong>'
    if rest:
        text += ("<br>" if narrow else " ") + f'<span style="{MUT}">{rest}</span>'
    details = (f'<button aria-expanded="{str(opened).lower()}" style="{LINK}; display: inline-flex; '
               f'align-items: center; gap: 3px; height: 28px">Details'
               f'{p.ic("chevron", 12, "transform: rotate(90deg)" if opened else "transform: rotate(-90deg)")}</button>')
    switch = f'<button style="{PRIM if empty else LINK}; {SMALL}; height: 28px">Switch AI…</button>'
    close = "" if empty else tool(p, "close", "Dismiss usage warning")
    actions = (f'<div style="display: flex; align-items: center; gap: 16px; '
               f'{"padding-left: 24px" if narrow else ""}">{details}{switch}</div>')
    columns = "1fr auto" if narrow else "1fr auto auto"
    message = "grid-column: 1 / -1" if narrow else ""
    radius = "0 0 9px 9px" if opened else "8px"
    return (f'<div style="{SMALL}; margin-bottom: 8px">{limits() if opened else ""}'
            f'<div style="display: grid; grid-template-columns: {columns}; align-items: center; column-gap: 9px; '
            f'padding: 5px 6px 5px 11px; border-radius: {radius}; background: color-mix(in srgb, var({color}) 8%, var(--panel))">'
            f'<div role="status" style="display: flex; align-items: flex-start; gap: 8px; '
            f'line-height: 20px; padding: 3px 0; {message}">{icon}<span>{text}</span></div>{actions}{close}</div></div>')


def UsageLine(words=HOURS, small=False, mode="Light", sent=False):
    p = Page()
    # All of this grows into the scrollable conversation. The field and its foot stay put.
    above = chat.suggestions(p) + chat.running(p) + warning(p, words, opened=words == WEEK)
    box = chat.field(p, chat.work_line(small), above, focus=words == EMPTY)
    if words == EMPTY and not sent:
        box = swap(box, f'{MUT}">{CARET}Write to Merino', f'color: var(--ink)">Try it with 200 agents at once.{CARET}')
        # It can be sent, and waits in the chat until then.
        box = swap(box, 'aria-label="Send" title="Send"', 'aria-label="Send" title="Send. It waits until 4:10 PM"')
    items = chat.exchange(p, short=small)
    if sent:
        items.append(f'<li style="align-self: flex-end; max-width: 78%; text-align: right"><span style="display: inline-block; '
                     f'padding: 9px 13px 10px; border-radius: 12px 12px 3px 12px; background: var(--soft); --ko: var(--soft); '
                     f'font-size: 15px; line-height: 1.5; text-align: left">Try it with 200 agents at once.</span><br>'
                     f'<span style="{SMALL}; {MUT}">Waits until 4:10 PM</span></li>')
    html = chat.window(p, "Account limits in a chat", chat.chat(p, items, box, compact=small), small, mode)
    return swap(html, WINDOW, WINDOW + "; max-width: 960px; max-height: 640px") if small else html


def above_field(body, line):
    """Add the line to an existing pane, outside its messages and its editable text."""
    field = '<div role="textbox"'
    return swap(body, field, line + field)


def UsageLineKey():
    p = Page()
    left = keys.key_chat(p, "merino", [
        said(p, "you", "What went wrong with the claims?"),
        step(p, "docs", "Read NON-14 and both claims", "$0.14"),
        said(p, "it", "Both agents checked before either one claimed the issue."),
        said(p, "you", "Make checking and claiming one step."),
        step(p, "write", "Changed claims.rs and store.rs", "$0.76"),
        step(p, "start", "Ran the tests", "212 passed · $0.45"),
        said(p, "it", "Only one agent got the issue. The second saw who had it."),
    ], "Claims and status · Asks before risky actions", keys.spend_pill(p, "$1.35", "this run · Anthropic, work"),
        ("Opus 5.6", "High"), line_=chats.has(p, 14, "33", "5 of 6 checks passed"), now=True)
    right = keys.key_chat(p, "second", [
        said(p, "you", "Should the first agent get the issue, or the faster one?"),
        said(p, "it", "The first. You can check who got there first. Who’s faster depends on the task."),
        said(p, "you", "What if the first one stops answering?"),
        said(p, "it", "Let the claim expire so another agent can take the issue."),
    ], "Just talks. It can’t open files or run commands.", keys.spend_pill(p, "$0.32", "this chat · OpenRouter", href="OpenRouterKey.dc.html"),
        ("GPT-6.3-Astra", "Medium"))
    left = above_field(left, warning(p, "$4.20 of your $5.00 limit is used.", key=True))
    right = above_field(right, warning(p, "$3.80 left at OpenRouter.", key=True))
    return chat.window(p, "A spending limit and a balance", chats.panes(left, right, a=50))


def in_chat(p, key, question, reply, foot, line="", narrow=False):
    _, name, model, _ = chats.CHATS[key]
    hint = "Write to " + (name if key == "merino" else model)
    items = [said(p, "you", question), said(p, "it", reply)]
    pane = chats.chat(p, key, items, foot, hint=hint, now=bool(line) and narrow, above=line)
    effort = {"merino": "High", "letter": "Low", "wool": "Medium", "second": "Medium"}
    pane = routing.atbox(p, pane, key, model, effort[key])
    return lead_more.narrow(pane, hint) if narrow else pane


def UsageLineWays():
    p = Page()
    lead = lead_more.panel(p, [
        said(p, "you", "Which part of the import can we check now?"),
        said(p, "it", "The backup. It opens and has all 264 issues."),
        said(p, "you", "And the labels?"),
        said(p, "it", "We can compare them once the last issue is in."),
    ], "It can change issues, but it starts nobody.")
    lead = above_field(lead, warning(p, "90% of your 5-hour limit is used. Resets at 5:40 PM.", narrow=True))
    room = rooms.roomhead(p, p.ic("rooms", 18), "Claims and status", "Project room")
    room += rooms.talk(p, [
        rooms.msg(p, "Shetland", "2:35 PM", "All 264 issues are in. Can someone check the labels?"),
        rooms.msg(p, "Merino", "2:38 PM", "I’ll compare the labels on each issue.",
                  more=f'<div style="margin-top: 8px">{warning(p)}</div>'),
        rooms.msg(p, "Distaff", "2:41 PM", "I’ll check the milestones."),
    ], "Write to everyone in this room", "Type @ to reach an agent at its next step.")

    left = in_chat(p, "wool", "A name for a dark green yarn?", "How about Moss Hour or Bottle Glass?",
                   "On this Mac", narrow=True)
    left = left.replace(chats.CHATS["wool"][1], "Wool colors")
    middle = in_chat(p, "merino", "Did any labels go missing?", "No. All 14 labels match on every issue.",
                     "Claims and status", warning(p, narrow=True), narrow=True)
    right = in_chat(p, "letter", "Can you shorten the last line?", "Thanks for checking all 264 issues.",
                    "Just talks", narrow=True)
    tiled = left + chats.edge(at=33) + middle + chats.edge(at=67) + right
    own = in_chat(p, "second", "Which count should I check?", "Count issues by status in both copies.",
                  "Just talks. It can’t open files or run commands.",
                  warning(p, "91% of your 30-day limit is used. Resets January 9 at 9:00 AM.", narrow=True))
    own = swap(own, chats.gridtool("fill", "Fill the page"), chats.gridtool("beside", "Put it back into the big window"))
    dots = f'<div style="padding: 10px 14px; background: var(--side)">{pop_out.DOTS}</div>'
    window = pop_out.small_window("A second opinion", dots, own, 452, 468, "right: 0; bottom: 0")

    def frame(content, layout="row"):
        return (f'<div style="display: flex; flex-direction: {layout}; min-width: 0; min-height: 0; border: 1px solid var(--line); '
                f'border-radius: 10px; overflow: hidden; background: var(--panel)">{content}</div>')

    body = (f'<div style="display: grid; grid-template-columns: 398px 1fr; gap: 24px">'
            f'{frame(lead)}{frame(room, "column")}</div>'
            f'<div style="position: relative; display: grid; padding-right: 492px">{frame(tiled)}{window}</div>')
    return wrap("Account limits in other conversations", body, p, 1440, 1100,
                "position: relative; height: 1100px; box-sizing: border-box; padding: 32px; display: grid; "
                "grid-template-rows: 1fr 1fr; gap: 32px")


usage_lines = [
    [("UsageLine", "The 5-hour limit", UsageLine, False),
     ("UsageLineMore", "All limits on this account", lambda: UsageLine(WEEK), False),
     ("UsageLineNone", "The next message will wait", lambda: UsageLine(EMPTY), False),
     ("UsageLineWaits", "A message that waits", lambda: UsageLine(EMPTY, sent=True), False)],
    [("UsageLineKey", "A spending limit and a balance", UsageLineKey, False),
     ("UsageLineWays", "Project lead, room, tiled chats and a separate window", UsageLineWays, (1440, 1100))],
    [("UsageLineDark", "All limits on this account, dark", lambda: UsageLine(WEEK, mode="Dark"), False),
     ("UsageLineSmall", "The 5-hour limit, smallest window", lambda: UsageLine(small=True), True)],
]
usage_lines = [[(name, caption, newest(routing.told(draw)), small) for name, caption, draw, small in row]
               for row in usage_lines]
