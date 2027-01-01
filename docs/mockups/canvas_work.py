"""The settings screen from the first message to the issue that gets built."""
from functools import partial

import canvas as c
import chat_messages as chat
import chats
import teams_and_agents as tabs
from accounts import LINK, QUIET, footer, title
from agent_choices import LINE as ROW, choice, find
from chats import SMALL, said, step
from daily import CARET, DOWN, seg
from kit import POP, PRIM, SEC, Page, dialog, newest, sidebar, veil, wave
from needs_you import TICKS, realtick
from routing import card, far, flip
from screens import MUT
from workbench import across

DIM = f"{SMALL}; {MUT}"
PANE = "padding: 16px; display: flex; flex-direction: column; gap: 14px"
FILL = '<span style="flex: 1"></span>'
NAME = "Notification settings"


def button(text, style=SEC, to=""):
    if to:
        return f'<a href="{to}.dc.html" style="{style}; justify-content: center">{text}</a>'
    return f'<button style="{style}">{text}</button>'


def pick(p, text):
    return button(text + DOWN(p, 11), SEC + "; height: 29px; font-weight: 500")


def line(label, value):
    return f'<div style="{ROW}; min-height: 32px"><span>{label}</span>{FILL}{value}</div>'


def desc(t):
    return f'<span style="{DIM}">{t}</span>'


def box(heading, body, ok, note="", w=520, y=154):
    return veil(dialog(heading, w, title(heading) + f'<div style="{PANE}; padding: 18px 20px">{body}</div>'
                      + footer(note, "Cancel", button(ok, PRIM))), y)


def workspace(p, heading, content, side="", small=False, mode="Light", right="", over="", name=NAME, tools=True, hide_list=False):
    head = c.chead(p, name, tight=small, saved="" if right or not tools else "Saved", right=right or button("Play", SEC, "CanvasPlay") + button("More" + DOWN(p, 12)))
    body = head + across(c.stage(content, c.toolbar(p, tight=small) if tools else ""), side)
    left = "" if small or hide_list else sidebar(p, "Phone app")
    return tabs.window(heading, p, left,
                       [(p.ic("mock", 17), name, True)], body, small, mode, over=over, extra_css=TICKS)


def centered(body, bottom=74):
    return (f'<div style="position: absolute; inset: 0 0 {bottom}px; display: flex; '
            f'justify-content: center; align-items: center; gap: 40px">{body}</div>')


def settings(p, state="", w=364):
    """One screen at three widths. Put the outline on the part itself, also when text wraps."""
    old = state in ("old", "picked")
    check = state == "check"
    broad = w >= 700
    def mark(key):
        if (state, key) in (("chat", "save"), ("edit", "save"), ("write", "label"), ("several", "row")):
            return "outline: 2px solid var(--acc); outline-offset: 2px"
        return ""
    def marker(n):
        if state not in ("old", "compare", "check", "comments", "width"):
            return ""
        if (state == "width" and n != 2) or (state != "comments" and n > 3):
            return ""
        color = "--stuck" if state in ("check", "comments", "width") else "--prog"
        return (f'<span style="position: absolute; right: -12px; top: -10px; width: 22px; height: 22px; '
                f'border-radius: 50%; display: grid; place-items: center; background: var({color}); '
                f'color: var(--panel); font-weight: 700; {SMALL}; box-shadow: 0 0 0 2px var(--card)">{n}</span>')
    def setting(i, text, on):
        label = f'<span style="border-radius: 3px; {mark("label") if i == 0 else ""}">{text}</span>'
        return (f'<div style="{ROW}; padding: 0 12px; height: 47px; position: relative; '
                f'border-radius: 8px; background: var(--well); {mark("row")}">{label}{FILL}'
                f'{flip(on, text.replace(CARET, ""))}{marker(4) if i == 1 else marker(1) if i == 0 and state in ("old", "compare") else ""}</div>')
    label = "Replies to you" + CARET if state == "write" else "All replies" if old else "Replies to you"
    rows = setting(0, label, True) + setting(1, "Mentions", True) + setting(2, "New issues", False)
    hours = (f'<div style="{ROW}; position: relative; height: 44px; border-radius: 8px; '
             f'padding: 0 9px">Quiet hours{FILL}'
             f'<span style="{MUT}">{"Off" if old else "9 PM – 8 AM, Mon…" if check else "9 PM – 8 AM"}</span>{far(p)}{marker(2)}</div>')
    if state == "inside":
        rows = (f'<div style="{ROW}">{button("‹ Notifications", LINK)}</div>'
                + setting(0, "Silence notifications", True) + line("From", pick(p, "9:00 PM"))
                + line("Until", pick(p, "8:00 AM")) + line("Repeat", pick(p, "Every day")))
        hours = ""
    save = (f'<div style="position: relative; display: grid; place-items: center; height: {30 if old or check else 44}px; '
            f'border-radius: {6 if old else 10}px; color: var(--onacc); background: {"#527998" if check else "var(--acc)"}; '
            f'font-weight: 600; {mark("save")}">{"Save" if old else "Save changes"}{marker(3)}</div>')
    heading = "Quiet hours" if state == "inside" else "Notifications"
    sub = "Choose when to pause alerts." if state == "inside" else "Tell me about"
    nav = (f'<div style="width: 174px; padding: 28px 16px; background: var(--well)">'
           f'<strong>Settings</strong><p>Account</p><p style="padding: 7px; margin: 0 -7px; '
           f'background: var(--sel); border-radius: 6px">Notifications</p><p>Appearance</p></div>') if broad else ""
    return (f'<div style="box-sizing: border-box; width: {w}px; display: flex; background: var(--card); '
            f'border: 1px solid var(--line); border-radius: 17px; overflow: hidden; box-shadow: 0 5px 16px #10182010">{nav}'
            f'<div style="flex: 1; padding: {34 if broad else 24}px; min-width: 0"><div style="max-width: 516px; margin: auto">'
            f'<div style="{ROW}; margin-bottom: 23px">{wave("--acc", 24)}<strong style="font-size: 21px">{heading}</strong></div>'
            f'<div style="position: relative; margin-bottom: 10px; font-weight: 600; {"color: #92999F" if check else MUT}">'
            f'{sub}{"" if state in ("old", "compare") else marker(1)}</div><div style="display: grid; gap: 10px">{rows}{hours}</div>'
            f'<div style="margin-top: 22px">{save}</div></div></div></div>')


def screen(p, state="", caption="B · Version 3", w=364):
    return (f'<div><div style="{ROW}; margin-bottom: 12px">{p.av("Merino", 25)}'
            f'<strong>{caption}</strong>{FILL}{chats.tool(p, "more", "Screen options")}</div>{settings(p, state, w)}</div>')


def chat_list(p, opened=False):
    def item(who, name, last, status, to="", chosen=False):
        tag = "a" if to else "div"
        href = f' href="{to}.dc.html"' if to else ""
        return (f'<{tag}{href} style="{ROW}; padding: 10px; border-radius: 8px; '
                f'{"background: var(--sel)" if chosen else ""}">{p.av(who, 28)}'
                f'<span style="flex: 1"><strong>{name}</strong><br>{desc(who + " · " + last)}</span>{desc(status)}</{tag}>')
    def group(t):
        return f'<strong style="display: block; margin: 16px 10px 3px; {DIM}">{t}</strong>'
    return (f'<div style="padding: 12px; overflow: auto">{button(p.ic("plus", 16) + "New chat for this canvas")}'
            f'<div style="margin: 12px 0">{find(p, "Find any chat")}</div>'
            + group("On this canvas") + item("Merino", "Quieter nights", "Both times are in.", "Working", "CanvasChat", opened)
            + item("Shetland", "First draft", "I tried a list.", "Idle")
            + group("Recent in Phone app") + item("Jacob", "The lock screen", "Which button?", "Waiting")
            + item("Weld", "Shorter labels", "I changed two.", "Idle") + '</div>')


def talk(state="chat", small=False, mode="Light"):
    p = Page()
    opened = state == "pick"
    name = button(p.av("Merino", 23) + "Quieter nights" + DOWN(p, 11), QUIET + "; gap: 8px; font-weight: 700", "CanvasChatPick")
    head = f'<div style="{ROW}; padding: 8px 12px; border-bottom: 1px solid var(--line)">{name}{FILL}'
    head += (desc("Esc to close") if opened else button("Merino’s work", LINK, "WatchSide")) + '</div>'
    chip = f'<div style="margin-bottom: 8px">{c.about(p, "Save changes · Picture and HTML")}</div>'
    items = [said(p, "you", "Let’s work on the notification settings."), said(p, "it", "I’ll use the settings page we have."),
             step(p, "mock", "Added quiet hours", "Take back"), said(p, "you", "Make this button taller, too."),
             step(p, "mock", "Made Save 44 px tall", "Take back")]
    field = chat.field(p, "Phone app · This canvas only", chip, writing=True)
    if state == "comments":
        items = [said(p, "you", "I have a few more changes."), said(p, "it", "Send them together when you like.")]
        field = (f'<div style="{PANE}; border-top: 1px solid var(--line)">'
                 + line("<strong>4 comments</strong>", button("Send 4 comments", PRIM))
                 + c.ul(c.note(p, 1, "You", "Heading", "Use “Notify me about”.", "Not sent yet"),
                        c.note(p, 2, "You", "Quiet hours", "Show the days here too.", "Not sent yet"))
                 + line(button("Show 2 more", LINK), button("Send one now…", LINK)) + '</div>')
    if state == "away":
        head = f'<div style="{ROW}; padding: 14px">{p.av("Merino", 24)}<strong>Merino</strong>{desc("Terminal")}</div>'
        items = [said(p, "you", "Could the button be taller?"), step(p, "comment", "Note saved", "Not delivered")]
        field = (f'<div style="{PANE}; border-top: 1px solid var(--line)"><strong>Merino isn’t running</strong>'
                 + desc("Merino sees this the next time it checks in.")
                 + button("Ask somebody else", SEC, "AgentsPickWork") + button("Start a chat here instead", PRIM, "CanvasChats") + '</div>')
    if state in ("chat", "pick"):
        items.append(step(p, "mock", "Checking the phone width…", "Working · 40s"))
    transcript = (f'<ol style="{chats.UL}; display: flex; flex-direction: column; gap: 12px; overflow: auto; '
                  f'margin-top: auto; padding: 14px">{"".join(items)}</ol>')
    body = head + transcript + field
    if opened:
        body = (head + f'<div style="position: relative; flex: 1; display: flex; flex-direction: column">{transcript}{field}'
                f'<div style="{POP}; position: absolute; inset: 0 10px auto; z-index: 1; padding: 0">{chat_list(p, True)}</div></div>')
    if state == "first":
        body = chat_list(p)
    side = c.panel(p, "Talk", body, wide=390 if small else 402, notes=4 if state == "comments" else 2, things=True)
    return workspace(p, "Talk beside the canvas", centered(screen(p, "comments" if state == "comments" else
                     "" if state in ("first", "away") else "chat", w=322 if small else 364)), side, small, mode, hide_list=state == "away")


def from_chat(state="open", small=False, mode="Light"):
    p = Page()
    show = state in ("open", "tab", "beside")
    offered = state in ("card", "beside")
    items = [said(p, "you", "What’s left on the phone app?" if offered else "Let’s work on the notification settings.")]
    field = chat.field(p, "Phone app · This canvas only" if show else "Chat only", focus=True)
    if state == "home":
        items += [said(p, "it", "Which project should this canvas go in?"),
                  f'<li style="{ROW}">' + button(wave("--rev") + "Phone app", SEC, "ChatCanvas")
                  + button(wave("--merg") + "Look and feel") + button("More…", LINK) + '</li>']
    elif offered:
        items += [said(p, "it", "The settings page still needs quiet hours."),
                  f'<li style="{ROW}; padding: 14px; border-radius: 10px; border: 1px solid var(--line)">'
                  + c.small(settings(p), 364, 436, .20) + '<strong>Started a canvas: Notification settings</strong>'
                  + FILL + ("" if show else button("Open beside", SEC, "ChatCanvasBeside")) + '</li>']
    else:
        items += [said(p, "it", "I’ll use the settings page we have."), step(p, "mock", "Added quiet hours", "Take back")]
        if state == "tab":
            items += [said(p, "you", "Make this button taller, too."), step(p, "mock", "Made Save 44 px tall", "Take back")]
            field = chat.field(p, "Phone app · This canvas only", c.about(p, "Save changes · Picture and HTML"), writing=True)
    left = chat.chat(p, items, field, panel=show, compact=show, issue_bar=False)
    right = ""
    if show:
        head = f'<div style="{ROW}; padding: 10px 14px"><strong>{NAME}</strong>{FILL}{button("Enlarge", SEC, "" if offered else "CanvasChat")}</div>'
        view = centered(c.small(screen(p, w=340), 340, 460, .84) if small else screen(p, "chat" if state == "tab" else ""))
        right = chat.panel(p, "Canvas", head + c.stage(view, c.toolbar(p, tight=True, zoom="67%" if small else "80%")), 430 if small else 522, other_tabs=("Changes", "Files"))
    return chat.window(p, "A canvas from Chats", across(left, right), small, mode, side=("" if not small else '<span></span>'))


def hand(state="edit", small=False, mode="Light"):
    p = Page()
    extra = ""
    if state == "edit":
        rows = [("Spacing", "12 px"), ("Text", "14 px"), ("Weight", "Semibold"), ("Corners", "10 px"), ("Border", "None")]
        inner = (line("<strong>Button · Save changes</strong>", chats.tool(p, "close", "Close panel"))
                 + "".join(line(k, pick(p, v)) for k, v in rows)
                 + line(button("More" + DOWN(p, 11), LINK), button("Done", PRIM, "CanvasBefore")))
        extra = f'<div style="{POP}; width: 242px; {PANE}; gap: 9px">{inner}</div>'
    if state == "write":
        extra = f'<div style="{POP}; {ROW}; align-self: center; margin-top: -102px">{desc("Esc to cancel")}{button("Done", PRIM, "CanvasBefore")}</div>'
    if state == "several":
        extra = (f'<div style="{POP}; width: 260px; {PANE}"><strong>3 parts selected</strong>'
                 + line("Height", pick(p, "48 px")) + line("Spacing", pick(p, "12 px"))
                 + button("Ask for one change…", SEC, "CanvasChat") + button("More" + DOWN(p, 11), LINK) + '</div>')
    right = ""
    if state == "before":
        right = desc("4 changes, not saved as a version yet") + button("Before") + button("Save", PRIM, "CanvasCompare")
    return workspace(p, "Changes by hand", centered(screen(p, state, "B · Version 2") + extra), small=small, mode=mode, right=right)


def play():
    p = Page()
    right = button("Back") + button("Start over") + button("Exit Play · Esc", PRIM, "CanvasEdit")
    content = (f'<div style="display: grid; gap: 16px"><div style="{ROW}">{desc("Notifications")}{far(p)}'
               f'<strong>Quiet hours</strong></div>{settings(p, "inside")}</div>')
    return workspace(p, "Playing through two screens", centered(content, 0), name="Play · Settings",
                     right=right, tools=False)


def widths(small=False):
    p = Page()
    def preview(name, w, k):
        image = c.small(settings(p, "width" if w == 768 else "", w), w, 470, k)
        return f'<div style="display: grid; gap: 12px"><strong>{name} {desc(str(w) + " px")}</strong>{image}</div>'
    note = (f'<div style="{POP}; padding: 14px; width: 285px; margin-top: 4px">'
            f'<div style="{ROW}">{c.spot(p, 2)}<strong>Quiet hours</strong>{desc("Tablet · 768 px")}</div>'
            f'<p style="margin: 8px 0 0">Keep the times beside the label at this width.</p></div>')
    phone, tablet, desktop, gap = (.50, .375, .30, 16) if small else (.59, .44, .37, 24)
    views = (f'<div style="display: flex; gap: {gap}px; align-items: flex-start">{preview("Phone", 390, phone)}'
             f'<div>{preview("Tablet", 768, tablet)}{note}</div>{preview("Desktop", 1280, desktop)}</div>')
    return workspace(p, "One screen at three widths", centered(views), small=small,
                     right=button("Copy screen link") + button("Done", PRIM))


def check():
    p = Page()
    def finding(n, part, why, fix=""):
        return (f'<li style="display: flex; gap: 12px; padding: 15px 0; border-bottom: 1px solid var(--line)">'
                f'{c.spot(p, n)}<div><strong>{part}</strong><div style="margin: 4px 0">{why}</div>{fix}</div></li>')
    parts = c.ul(finding(1, "Tell me about", "The text is too light."),
                 finding(2, "Quiet hours", "The days are cut off at 390 px."),
                 finding(3, "Save changes", "This blue isn’t in the project’s look.", button("Preview Accent", LINK)))
    side = (f'<aside style="width: 312px; border-left: 1px solid var(--line); {PANE}">'
            f'<strong style="font-size: 17px">3 things to look at</strong>{desc("Version 3 · Phone · 390 px")}{parts}'
            f'{button("Ask for a fix", PRIM, "CanvasChat")}</aside>')
    return workspace(p, "Check this screen", centered(screen(p, "check")), side)


def compare(picked=False):
    p = Page()
    def version(old):
        name, caption = ("Version 2", "Picked · Yesterday" if picked else "Yesterday") if old else ("Version 3", "Today")
        return (f'<div><div style="{ROW}; margin-bottom: 12px"><strong>{name}</strong>{desc(caption)}</div>'
                + settings(p, "old" if old else "compare", 322) + '</div>')
    note = (f'<div style="background: var(--soft); border-radius: 9px; padding: 14px"><strong>Changed since you picked it</strong>'
            f'<p style="margin: 6px 0 0">You picked version 2 for its shorter labels.</p></div>') if picked else ""
    details = "".join(f'<div style="{ROW}; padding: 12px 0; border-bottom: 1px solid var(--line)">'
                      f'<strong style="color: var(--prog)">{i}</strong>{t}</div>' for i, t in enumerate(
                          ["“All replies” became “Replies to you”.", "Quiet hours now run from 9 PM to 8 AM.",
                           "Save is taller, with a new label and rounder corners."], 1))
    end = (button("Keep version 2", SEC, "CanvasBuild") + button("Pick version 3…", PRIM)) if picked else (
        button("Name this version…") + button("Restore version 2…"))
    side = (f'<aside style="{PANE}; width: 272px; border-left: 1px solid var(--line)">{note}'
            f'<strong>3 changes</strong><div>{details}</div>{FILL}{end}</aside>')
    views = f'<div style="{ROW}; gap: 28px; align-items: flex-start">{version(True)}{version(False)}</div>'
    right = pick(p, "Version 2") + desc("to") + pick(p, "Version 3") + button("Done", PRIM)
    return workspace(p, "The picked design" if picked else "What changed", centered(views, 0), side,
                     right=right, name="Alternative B", tools=False)


def build():
    p = Page()
    summary = (f'<div style="{ROW}; gap: 18px">{c.small(settings(p, "picked"), 364, 448, .29)}'
               f'<div><strong>Notification settings · B · Version 2</strong><p>Picked for its shorter labels.</p>'
               f'{desc("Screen HTML · Picture · Project look")}</div></div>')
    criteria = "".join(f'<label style="{ROW}">{realtick(p, on)}{text}</label>' for on, text in (
        (True, "Keep the days visible on a tablet."), (True, "Save both times together."), (False, "Try a second shade of blue.")))
    detail = (summary + c.words("Build notification settings") + line("Project", pick(p, "Phone app"))
              + line("Who does it", choice(p, "Whoever is free", work=True, label=False))
              + '<strong>Done means</strong>' + criteria + button("Make separate issues…", LINK, "CanvasIssues"))
    return workspace(p, "Build this", centered(screen(p, "picked", "B · Version 2 · Picked")),
                     over=box("Build this", detail, "Create issue", "Linked to version 2", 560, 104))


def look():
    p = Page()
    def value(name, sample, value, source):
        return (f'<li style="{ROW}; padding: 13px 16px; border-bottom: 1px solid var(--line)">'
                f'<span style="width: 44px">{sample}</span><strong style="width: 130px">{name}</strong>'
                f'<span>{value}</span>{FILL}{desc(source)}{far(p)}</li>')
    def swatch(style):
        return f'<span style="display: block; width: 34px; height: 24px; border-radius: 6px; {style}"></span>'
    values = [value("Accent", swatch("background: var(--acc)"), "#2E4A86", "colors.css"),
              value("Body", "Aa", "14 px · Regular", "type.css"),
              value("Spacing", swatch("border-inline: 2px solid var(--acc); width: 12px"), "12 px", "layout.css"),
              value("Card shadow", swatch("background: var(--card); box-shadow: 0 4px 12px #10182038"),
                    "0 4 12 · 16%", "layout.css"),
              value("Corners", swatch("border: 1px solid var(--mut); border-radius: 10px"), "10 px", "By hand"),
              value("Primary button", button("Save", PRIM + "; padding: 0 5px; height: 26px"), "One per screen", "DESIGN.md")]
    top = seg(p, "Light", "Light", "Dark") + FILL + button("Import CSS…") + button("More" + DOWN(p, 11))
    body = f'<div style="{ROW}">{top}</div>' + card(values, "Project look") + line("From Phone app", button("Review sources…", LINK))
    return workspace(p, "The project’s look", centered(screen(p)), over=box("Project look", body, "Save", w=608, y=120))


def sentence(questions=False):
    p = Page()
    request = "Design notification settings with quiet hours for the phone app."
    if questions:
        form = (f'<div style="{ROW}">{p.av("Merino", 26)}<strong>Merino</strong>{desc("Before I draw")}</div>'
                + '<strong>Who can change these settings?</strong>' + seg(p, "Everyone", "Everyone", "Admins only")
                + '<strong>When should quiet hours apply?</strong>'
                + seg(p, "Every day", "Every day", "Weekdays", "Let me choose") + c.words("Something else…", hint=True))
        return workspace(p, "Questions before drawing", "", right=button("Cancel", QUIET), over=box("Notification settings", form, "Send answers",
                         "2 questions", 492, 168), tools=False)
    form = (c.words(request, 72) + line("Name", "Notification settings " + button("Change", LINK))
            + line("Start from", pick(p, "Settings")) + line("Width", pick(p, "Phone · 390 px"))
            + line("Who does it", choice(p, "Merino and Shetland", work=True, label=False))
            + line("Alternatives", pick(p, "3 of 6")) + desc("Merino draws A and C. Shetland draws B.")
            + line("What can change", pick(p, "Layout only") + pick(p, "Quite different"))
            + button("More" + DOWN(p, 11), LINK))
    return workspace(p, "Start with a sentence", "", name="New canvas", right=button("Cancel", QUIET),
                     over=box("What should the screen do?", form, "Ask", "Phone app", 548, 104), tools=False)


def variants(name, caption, draw):
    return [(name, caption, draw, False), (name + "Dark", caption + ", dark", partial(draw, mode="Dark"), False),
            (name + "Small", caption + ", small window", partial(draw, small=True), True)]


canvas31 = [
    variants("CanvasChat", "The same chat beside the canvas", talk),
    [("CanvasChats", "Choose a chat for the first time", partial(talk, "first"), False),
     ("CanvasChatPick", "Choose another chat", partial(talk, "pick"), False),
     ("CanvasComments", "Send four comments together", partial(talk, "comments"), False),
     ("CanvasAway", "A Terminal agent who isn’t running", partial(talk, "away"), False)],
    variants("ChatCanvas", "A requested canvas beside Chats", from_chat),
    [("ChatCanvasTab", "Canvas beside Changes and Files", partial(from_chat, "tab"), False),
     ("ChatCanvasCard", "A canvas offered in a reply", partial(from_chat, "card"), False),
     ("ChatCanvasBeside", "The offered canvas beside the same chat", partial(from_chat, "beside"), False),
     ("ChatCanvasHome", "Choose where the canvas belongs", partial(from_chat, "home"), False)],
    variants("CanvasEdit", "Change a selected part by hand", hand),
    [("CanvasWrite", "Write on the screen", partial(hand, "write"), False),
     ("CanvasSeveral", "Change three parts together", partial(hand, "several"), False),
     ("CanvasBefore", "Four edits before saving a version", partial(hand, "before"), False)],
    [("CanvasPlay", "Play through screens", play, False), ("CanvasWidths", "A note at tablet width", widths, False),
     ("CanvasWidthsSmall", "A note at tablet width, small window", partial(widths, small=True), True),
     ("CanvasCheck", "Three things to look at", check, False)],
    [("CanvasCompare", "What changed in alternative B", compare, False),
     ("CanvasPicked", "Changed since you picked it", partial(compare, True), False),
     ("CanvasBuild", "Build from the pick", build, False)],
    [("CanvasLook", "Project look and sources", look, False), ("CanvasSentence", "A sentence first", sentence, False),
     ("CanvasQuestions", "Questions before drawing", partial(sentence, True), False)],
]
canvas31 = [[(n, t, newest(draw), small) for n, t, draw, small in row] for row in canvas31]
