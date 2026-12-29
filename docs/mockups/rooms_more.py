"""What the rooms and the crew still need (stage 5): writing @ and a name, how far each name got, two agents that go back and forth,
threads that are settled, an empty room; the talk between two agents; letters to an agent in another app; a plan that is nearly used up,
pausing, how much agents may talk with each other, taking back what one of them did; and the rooms on the phone."""
import re
from kit import *
import settings_list  # it brings the texts for the little i along, in their order
import needs_you
import phone
from accounts import footer, title
from accounts_more import CODEX, LINK, TWO, gauge, swap, thumb, used
from board import ISS, issue_link
from chats import SMALL, UL, tool
from daily import DOWN, page, viewbar
from needs_you import HIDDEN
from rooms import LEAD, P_, about_, at, day, go, issuetalk, msg, note, people, roomhead, roomlist, side, stopmark, talk, under, whole
from routing import B, card, column, far, flip, fold, intro
from screens import MUT
from settings_list import crew_who_body, settings_frame

BLUE = "color: var(--acc)"
def me(n):
    """A name in a message of your own. That stands on a ground already, so the name has none."""
    return f'<span style="{B}; {BLUE}">@{n}</span>'
def link_(t, label=""): return f'<button{f" aria-label={chr(34)}{label}{chr(34)}" if label else ""} style="{LINK}">{t}</button>'
def pair(p, a, b, size=20):
    """The faces of two agents, side by side."""
    return f'<span style="flex: none; display: flex; gap: {max(2, round(size * .12))}px">{p.av(a, size)}{p.av(b, size)}</span>'

# ------------------------------------------------ The list of rooms, with those of two agents
PAIRS = [("Merino", "Madder", "", "PairTalk"), ("Niddy", "Bobbin", "", "")]
def rlist(p, on):
    """The approved list, and below the issues the talks between two agents."""
    html = roomlist(p, on)
    lab = f"margin: 0; padding: 0 10px 5px; {SMALL}; font-weight: 500; {MUT}"
    def r(a, b, n, to):
        here = on == a
        return f'<a {f"href=\"{to}.dc.html\"" if to else ""} {"aria-current=\"true\"" if here else ""} style="display: flex; align-items: center; gap: 9px; min-height: 34px; padding: 0 10px; border-radius: 7px; {"background: var(--sel); --ko: var(--sel); font-weight: 600" if here else ""}">{pair(p, a, b, 18)}<span style="flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{a}, {b}</span><span style="{SMALL}; font-weight: 700; {BLUE}">{"" if here else n}</span></a>'
    new = f'<button style="{SEC}; align-self: flex-start; margin-left: 10px">'
    return swap(html, new, f'<div><h2 style="{lab}">Between two agents</h2>{"".join(r(*x) for x in PAIRS)}</div>{new}')
def talking(p, items, hint, foot, menu="", **more):
    """The approved talk. `menu`: what is open above the line to write in."""
    html = talk(p, items, hint, foot, **more)
    if not menu: return html
    line = re.search(r'<div style="position: relative; flex: none; padding: 0 \d+px \d+px">', html)[0]
    return swap(html, line, line + menu)
def room(p, name, head, on, body, right="", small=False, mode="Light"):
    inner = head + (body if small else f'<div style="flex: 1; min-height: 0; display: flex">{rlist(p, on)}{body}{right}</div>')
    return page(name, p, side(p, "rooms", small) + main(inner), small, mode=mode)

# ------------------------------------------------ Writing @ and choosing a name
def names(p, small=False):
    """Who can be named. Each line says when they hear of it, before anything is sent."""
    def one(lead, t, says_, on=False):
        look = "background: var(--sel); --ko: var(--sel)" if on else ""
        return f'<div role="option" aria-selected="{"true" if on else "false"}" style="display: flex; align-items: center; gap: 11px; min-height: {36 if small else 40}px; box-sizing: border-box; padding: 0 11px; border-radius: 7px; {look}"><span style="flex: none; width: 26px; display: flex; justify-content: center">{lead}</span><span style="flex: none; {B}">{t}</span><span style="flex: 1; min-width: 0; text-align: right; {SMALL}; {MUT}">{says_}</span></div>'
    lab = lambda t: f'<p style="margin: 0; padding: 8px 11px 4px; {SMALL}; font-weight: 500; {MUT}">{t}</p>'
    face = lambda n: p.av(n, 26)
    rows = (one(p.st("stuck", 20), "Whoever has NON-21", "Weld, right now")
            + one(p.ic("rooms", 20, MUT), "Everybody here", "Uses a bit of everybody’s plan")
            + lab("In this room") + one(face("Merino"), "Merino", "Hears it at its next step", True) + one(face("Weld"), "Weld", "Hears it at its next step") + one(face("Bobbin"), "Bobbin", "Resting, hears it at 4:10 PM"))
    if not small: rows += lab("Not in this room yet") + one(face("Shetland"), "Shetland", "Hears it at its next step") + one(face("Madder"), "Madder", "Finished, hears it when it goes on")
    keys = f'<div style="display: flex; gap: 18px; margin: 5px 0 0; padding: 8px 11px 5px; border-top: 1px solid var(--line); {SMALL}; {MUT}"><span style="display: inline-flex; align-items: center; gap: 7px">{kbd("↑", "↓")}Choose</span><span style="display: inline-flex; align-items: center; gap: 7px">{kbd("⏎")}Take it</span></div>'
    return f'<div role="listbox" aria-label="Whom do you want to reach?" style="{POP}; position: absolute; z-index: 4; left: {14 if small else 22}px; bottom: calc(100% - 2px); width: 470px">{rows}{"" if small else keys}</div>'
def RoomName(small=False, mode="Light"):
    p = Page()
    items = issuetalk(p)
    items = items[:4] if small else items
    text = f'{at("Niddy")} can you look at this log together with <span style="{BLUE}; {B}">@</span>'
    body = talking(p, items, "Write to everybody in this room", "Niddy hears this at its next step. Everybody else reads it the next time they look.", names(p, small), text=text, gap=21, small=small)
    open_ = f'<a href="IssueStuck.dc.html" style="{SEC}; box-sizing: border-box">{p.st("stuck", 16)}Open NON-21</a>'
    head = roomhead(p, p.st("stuck", 20), "NON-21, the import", "4 agents, and you" if small else "4 agents from 4 makers, and you", open_)
    right = people(p, ("In this room, 4", [("Weld", "Has NON-21, and is stuck", "--stuck"), ("Niddy", "Helps. Works on NON-34"), ("Bobbin", "Resting until 4:10 PM"), ("Merino", "Works on NON-14")]))
    return room(p, "Writing @ and choosing a name", head, "21", body, right, small, mode)

# ------------------------------------------------ How far each name got
READ, TOLD, NOT = ("check", "--done"), ("comment", "--mut"), ("away", "--mut")
def reach(p, *rows):
    """Below your own message: one line for each name, and how far it got. In words, never by a color alone."""
    def one(i, n, ic, t, more, act=""):
        return f'<li style="display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 0 13px; {"border-top: 1px solid var(--line)" if i else ""}">{p.av(n, 24)}<span style="flex: none; width: 70px; {B}">{n}</span><span style="flex: none; display: flex; color: var({ic[1]})">{p.ic(ic[0], 16)}</span><span style="flex: 1; min-width: 0; line-height: 1.35"><span style="{B}">{t}</span>{f" <span style={chr(34)}{SMALL}; {MUT}{chr(34)}>{more}</span>" if more else ""}</span>{act}</li>'
    return f'<ul aria-label="How far it got" style="{UL}; margin-top: 8px; width: 486px; max-width: 100%; box-sizing: border-box; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{"".join(one(i, *r) for i, r in enumerate(rows))}</ul>'
def RoomHeard(small=False, mode="Light"):
    p = Page()
    a = note(p, "check", "Merino read it at 2:45 PM.", c="--done")
    far_ = reach(p, ("Shetland", READ, "Read 2:54 PM", ""), ("Weld", TOLD, "Told 2:53 PM", "Hasn’t read it yet"), ("Jacob", NOT, "Not told yet", "Hears it at its next step"))
    b = note(p, "pause", "Madder finished at 2:10 PM. It hears this when it goes on.", link_("Copy a line for it"))
    items = [day("Today"),
             msg(p, "Shetland", "2:18 PM", "I’m changing how a card on the board looks, until about 4:00. If you need to change it too, tell me first."),
             msg(p, "Fred", "2:44 PM", f'{me("Merino")} When a claim has run out, does the card still show who had it?', a),
             msg(p, "Merino", "2:46 PM", "Yes, for one hour, in gray. After that the card looks free."),
             msg(p, "Fred", "2:52 PM", f'{me("Shetland")} {me("Weld")} {me("Jacob")} From today on, every change that can be seen gets a picture as proof.', far_),
             msg(p, "Fred", "2:55 PM", f'{me("Madder")} Please look at the pictures when you check something.', b)]
    if small: items = items[4:]
    body = talking(p, items, "Write to everybody", "Everybody reads it the next time they look. To reach one at its next step, write @ and the name.", small=small)
    right = people(p, ("On shift, 6", [(LEAD, "Leads the move from Linear"), ("Merino", "Working on NON-14"), ("Shetland", "Working on NON-12"), ("Weld", "Stuck on NON-21", "--stuck"), ("Jacob", "Waiting on you", "--ask"), ("Madder", "Finished at 2:10 PM")]),
                   ("Away, 3", [("Bobbin", "Resting until 4:10 PM"), ("Niddy", "Out of plan until Tuesday"), ("Romney", "Not on shift")]))
    return room(p, "How far each name got", roomhead(p, p.ic("rooms", 20, MUT), "Everyone", "9 agents from 4 makers, and you"), "all", body, right, small, mode)

# ------------------------------------------------ A plan that is nearly used up, and who could take over
def whobody(p, top_, small=False, change=lambda h: h):
    """The approved page "Who is there", with something above the list."""
    html = change(crew_who_body(p, small))
    start = re.search(r'<div style="width: \d+px; max-width: 100%">', html)[0]
    return swap(html, start, start + top_)
def free(html):
    """Romney is there and has nothing to do."""
    html = html.replace("Not on shift, 1", "Free, 1")
    return swap(swap(html, "Nothing to do", "Can take something"), "Since 12:35 PM", "5 min ago")
def acts(p, small=False):
    b = "height: 28px; padding: 0 10px; font-size: 13px" if small else ""
    return f'<a href="PauseNew.dc.html" style="{SEC}; box-sizing: border-box; {b}">{p.ic("pause", 15)}Pause…</a><a href="StopAll.dc.html" style="{SEC}; box-sizing: border-box; {b}">{stopmark()}Stop everything</a><a href="AgentAdd.dc.html" style="{PRIM}; {b}">{p.ic("plus", 15)}Add an agent</a>'
def nearly(p, small=False):
    pad = "13px 14px" if small else "16px 18px"
    head = f'<div style="display: flex; align-items: flex-start; gap: 12px; padding: {pad}"><span style="display: flex; padding-top: 2px; color: var(--stuck)">{p.ic("away", 19)}</span><div style="flex: 1; min-width: 0; line-height: 1.5"><h2 style="margin: 0; font-size: 16px; line-height: 1.4; font-weight: 700">{CODEX} is nearly used up</h2><p style="margin: 0">At this speed it runs out today around 5 PM. It is full again on January 9.</p></div><span style="flex: none; display: flex; align-items: center; gap: 10px; padding-top: 3px; --ko: var(--card)">{gauge(used(CODEX), "90px")}<span style="{B}">{used(CODEX)}% used</span></span></div>'
    line = lambda n, t, d, r="": f'<div style="display: flex; align-items: center; gap: 13px">{p.av(n, 34)}<span style="flex: 1; min-width: 0; line-height: 1.4"><span style="font-size: 15px; {B}">{t}</span><br><span style="{MUT}">{d}</span></span>{r}</div>'
    inside = line("Weld", f"Weld has NON-21, {ISS[21][2]}", "If Codex runs out first, the issue waits until January 9.") + line("Romney", "Romney could take it over", f"Is free, and {TWO} has room: {used(TWO)}% used.")
    b = f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 2px"><button style="{PRIM}">Give NON-21 to Romney…</button><button style="{SEC}">Somebody else…</button><button style="{BTN}; border: 0; background: none; font-weight: 500; {MUT}">Leave it with Weld</button></div>'
    foot = f'<p style="margin: 0; padding: 10px 18px 11px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.5; {MUT}">Nothing moves by itself. Until Codex has room again, Weld hears only from you, not from other agents.</p>'
    return f'<section aria-label="{CODEX} is nearly used up" style="margin-bottom: {14 if small else 34}px; border: 1px solid var(--line); border-radius: 11px; background: var(--card); --ko: var(--card)">{head}<div style="padding: {pad}; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 14px">{inside}{b}</div>{foot}</section>'
def CrewNearly(small=False, mode="Light"):
    p = Page()
    return page("A plan that is nearly used up, and who could take over", p, settings_frame(p, "crew", "who", "Who is there", whobody(p, nearly(p, small), small, free), right=acts(p, small), small=small, main_thumb=(56, 330) if small else (72, 610)), small, mode=mode)

# ------------------------------------------------ The rooms on the phone, inside the tab Inbox
def two(on):
    """Right under the name of the page, so that rooms are one press away."""
    dot = '<span role="img" aria-label="Something new" style="width: 8px; height: 8px; border-radius: 4px; background: var(--acc)"></span>'
    t = lambda k, to: f'<a href="{to}.dc.html" role="tab" aria-selected="{"true" if k == on else "false"}" style="flex: 1; min-height: 44px; box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 7px; border-radius: 10px; font-size: 16px; {"background: var(--card); font-weight: 700" if k == on else "font-weight: 500"}">{k}{"" if k == on else dot}</a>'
    return f'<div style="flex: none; padding: 2px {phone.PAD}px 8px"><div role="tablist" aria-label="Inbox or rooms" style="display: flex; gap: 3px; padding: 3px; border-radius: 12px; background: var(--sel)">{t("Inbox", "PhoneInboxRooms")}{t("Rooms", "PhoneRooms")}</div></div>'
def rback(p, name, sub):
    faces = "".join(p.av(n, 26) for n in ("Weld", "Niddy", "Merino"))
    right = f'<span style="display: flex; gap: 4px; padding-right: 8px">{faces}</span>'
    return phone.back(p, "Rooms", right, "PhoneRooms") + f'<div style="flex: none; padding: 1px {phone.PAD}px 11px; border-bottom: 1px solid var(--line); line-height: 1.35"><h1 style="margin: 0; display: flex; align-items: center; gap: 9px; font-size: 19px; font-weight: 700">{p.st("stuck", 21)}{name}</h1><p style="margin: 1px 0 0; font-size: 15px; {MUT}">{sub}</p></div>'
def psaid(p, who, when, t): return f'<li style="display: flex; gap: 12px">{p.av(who, 34)}<div style="flex: 1; min-width: 0"><strong style="font-size: 16px">{who}</strong> <span style="font-size: 15px; {MUT}">{when}</span><p style="margin: 1px 0 0; font-size: 17px; line-height: 1.42; text-wrap: pretty">{t}</p></div></li>'
def pyou(t, how): return f'<li style="align-self: flex-end; max-width: 82%"><div style="padding: 11px 15px; border-radius: 18px 18px 5px 18px; background: var(--acc); color: var(--onacc); font-size: 17px; line-height: 1.4">{t}</div><p style="margin: 5px 4px 0; font-size: 15px; line-height: 1.4; text-align: right; {MUT}">{how}</p></li>'
def ptalk(*items): return f'<ol style="{UL}; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; gap: 15px">{"".join(items)}</ol>'
def PhoneRoomAt(mode="Light"):
    p = Page()
    def one(lead, t, says_, first=False):
        return f'<button style="display: flex; align-items: center; gap: 12px; width: 100%; min-height: 50px; padding: 0 {phone.PAD}px; border: 0; {"" if first else "border-top: 1px solid var(--line); "}background: none; text-align: left">{lead}<span style="flex: 1; min-width: 0; line-height: 1.25"><span style="display: block; font-size: 17px; font-weight: 600">{t}</span><span style="font-size: 15px; {MUT}">{says_}</span></span></button>'
    who = f'<div role="listbox" aria-label="Whom do you want to reach?" style="flex: none; border-top: 1px solid var(--line); background: var(--card); --ko: var(--card)">{one(p.st("stuck", 30), "Whoever has NON-21", "Weld, right now", True)}{one(p.av("Niddy", 30), "Niddy", "Hears it at its next step")}{one(p.av("Merino", 30), "Merino", "Hears it at its next step")}</div>'
    field = phone.words(p, "roomtalk", "Write to everybody here", "Try it with the marker, @")
    field = swap(field, "color: var(--mut)", "color: var(--acc)")
    said_ = ptalk(psaid(p, "Weld", "2:41 PM", "The import stops after the first page, every time."), psaid(p, "Niddy", "2:42 PM", "Do you ask for the next page with the marker of the last reply?"))
    body = rback(p, "NON-21, the import", "4 agents, and you") + phone.goes_on(said_.replace("gap: 15px", "gap: 10px"), f"8px {phone.PAD}px 9px") + who + phone.low(field, True, "9px 16px 9px") + phone.keyboard()
    return phone.screen("writing in a room", p, body, mode == "Dark")

# name: (title on the canvas, how it is drawn, small)
RO = [
 [("RoomName", "Writing @ and choosing a name", RoomName, False), ("RoomHeard", "How far each name got with a message", RoomHeard, False)],
 [("CrewNearly", "A plan that is nearly used up, and who could take over", CrewNearly, False)],
]
ROP = [[("PhoneRoomAt", "Writing in a room, with a name", PhoneRoomAt, phone.SIZE)]]
