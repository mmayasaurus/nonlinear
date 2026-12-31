"""Rooms and the orchestrator (stages 5 and 6): where several agents talk, who is on shift, and one that leads others."""
import re
import chats
import kit
from kit import *
from accounts import LINK, crewhead, footer, title
from board import ISS, issue_link
from chats import CHATS, SMALL, UL, chat, edge, step, tabs, tool, write_
from daily import DOWN, dark, page, seg
from needs_you import HIDDEN
from screens import MUT, fchip
from setup import box, choice

def whole(t): return re.sub(r"(NON-\d+)(?![^<]*>)", r'<span style="white-space: nowrap">\1</span>', t)
def said(p, who, text, **more): return chats.said(p, who, whole(text), **more)
LEAD = "Distaff"  # a sample name: the owner names the orchestrator, and there is none before that
CHATS["lead"] = ("crew", LEAD, "Opus 5.6", "Claude, account 2")
B = "font-weight: 600"

# ------------------------------------------------ What all of them share
def side(p, active, small=False, stopped=False):
    """The sidebar with Chats and Rooms, one below the other."""
    s = sidebar(p, active, small)
    if kit.NEWEST: chats_ = ""
    else: chats_ = re.search(r'<a href="Chats\.dc\.html".*?</a>', sidebar(p, "", small, chats=1), re.S)[0]
    if chats_: s = s.replace('<a href="Rooms.dc.html"', chats_ + '\n<a href="RoomAll.dc.html"')
    if small and chats_: s = re.sub(r'<a href="CrewWork\.dc\.html" style="[^"]*">(?:(?!</a>).)*?Shetland.*?</a>', "", s, count=1, flags=re.S)  # one line more above, so one less below
    if stopped: s = s.replace(">Working<", ">Stopped<", 1).replace(">Stuck<", ">Stopped<").replace("color: var(--stuck); font-weight: 600", "color: var(--mut)")
    return s
def head_(p, tab, small=False):
    return projhead(p, tab, small).replace("Rooms.dc.html", "RoomProject.dc.html").replace('"Plan.dc.html', '"GoalRun.dc.html')
def at(n): return f'<span style="padding: 1px 5px; border-radius: 5px; background: var(--soft); color: var(--acc); font-weight: 600">@{n}</span>'
def stopmark(size=10, c="--stuck"): return f'<span aria-hidden="true" style="flex: none; width: {size}px; height: {size}px; border-radius: 2px; background: var({c})"></span>'
def note(p, ic, t, right="", c="--mut", mark=""):
    """What became of a message: one quiet line below it."""
    return f'<div style="display: flex; align-items: center; gap: 7px; margin-top: 6px; {SMALL}; line-height: 1.4">{mark or p.ic(ic, 15, f"color: var({c})")}<span style="{MUT}">{t}</span>{right}</div>'
def go(t, to=""): return f'<a {f"href=\"{to}.dc.html\"" if to else ""} style="font-weight: 600; color: var(--acc)">{t}</a>'

# ------------------------------------------------ Rooms
def msg(p, n, when, text, more="", size=36, lit=False, menu=""):
    """What somebody said in a room. You stand at the right, as in a chat."""
    if n == "Fred":
        return f'<li style="align-self: flex-end; max-width: 74%; display: flex; flex-direction: column; align-items: flex-end"><span style="margin: 0 2px 3px; {SMALL}; {MUT}">You, {when}</span><p style="margin: 0; padding: 9px 13px 10px; border-radius: 12px 12px 3px 12px; background: var(--soft); --ko: var(--soft); font-size: 15px; line-height: 1.5; text-wrap: pretty">{text}</p>{more}</li>'
    look = "margin: -9px -12px; padding: 9px 12px; border-radius: 10px; background: var(--well); --ko: var(--well)" if lit else ""
    return f'<li style="position: relative; display: flex; gap: 12px; {look}">{p.av(n, size)}<div style="flex: 1; min-width: 0"><div style="display: flex; align-items: baseline; gap: 8px"><span style="font-weight: 700">{n}</span><span style="{SMALL}; {MUT}">{AV[n][0]}</span><span style="{SMALL}; {MUT}">{when}</span></div><p style="margin: 1px 0 0; max-width: 66ch; font-size: 15px; line-height: 1.5; text-wrap: pretty">{whole(text)}</p>{more}</div>{menu}</li>'
def under(*items):
    """Answers to one message, set in below it."""
    return f'<ol style="{UL}; margin-top: 11px; padding-left: 15px; border-left: 2px solid var(--line); display: flex; flex-direction: column; gap: 12px">{"".join(items)}</ol>'
def roomlist(p, on):
    lab = f"margin: 0; padding: 0 10px 5px; {SMALL}; font-weight: 500; {MUT}"
    def r(key, ic, t, n="", to=""):
        here = key == on
        return f'<a {f"href=\"{to}.dc.html\"" if to else ""} {"aria-current=\"true\"" if here else ""} style="display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 0 10px; border-radius: 7px; {"background: var(--sel); --ko: var(--sel); font-weight: 600" if here else ""}">{ic}<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{t}</span><span style="{SMALL}; font-weight: 700; color: var(--acc)">{"" if here else n}</span></a>'
    projs = "".join(r(n, wave(c, 17), n, k, "RoomProject" if i == 0 else "") for i, ((n, c), k) in enumerate(zip(PROJ, ("1", "", "", ""))))
    iss = r("21", p.st("stuck"), "NON-21, the import", "2", "RoomIssue") + r("14", p.st("progress"), "NON-14, double claims") + r("28", p.st("review"), "NON-28, no internet")
    return f"""<section aria-label="Rooms" style="--ko: var(--panel); flex: 0 0 222px; box-sizing: border-box; padding: 14px 10px; border-right: 1px solid var(--line); display: flex; flex-direction: column; gap: 17px">
<div>{r("all", p.ic("rooms"), "Everyone", "2", "RoomAll")}</div><div><h2 style="{lab}">Projects</h2>{projs}</div><div><h2 style="{lab}">Issues</h2>{iss}</div>
<button style="{SEC}; align-self: flex-start; margin-left: 10px">{p.ic("plus", 16)}Room for an issue…</button>
<p style="margin: auto 10px 2px; {SMALL}; line-height: 1.45; {MUT}">Rooms are for several. With one alone you talk in <a href="Chats.dc.html" style="font-weight: 600; color: var(--acc)">Chats</a>.</p></section>"""
def roomhead(p, mark, name, sub, right=""):
    return f'<header style="flex: none; display: flex; align-items: center; gap: 11px; min-height: 56px; box-sizing: border-box; padding: 10px 14px 10px 18px; border-bottom: 1px solid var(--line)">{mark}<h1 style="margin: 0; font-size: 17px; font-weight: 700; white-space: nowrap">{name}</h1><p style="margin: 0; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; {MUT}">{sub}</p>{right}{tool(p, "search", "Search this room")}{tool(p, "more", "More")}</header>'
def talk(p, items, hint, foot, small=False, text="", gap=19):
    pad = "16px 18px 12px" if small else "20px 26px 16px"
    return f'<section aria-label="What was said" style="--ko: var(--panel); flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column"><ol style="{UL}; flex: 1; min-height: 0; overflow: hidden; padding: {pad}; display: flex; flex-direction: column; justify-content: flex-end; gap: {gap}px">{"".join(items)}</ol>{write_(p, hint, foot, text=text, small=small).replace("padding: 0 14px", f"padding: 0 {14 if small else 22}px")}</section>'
def day(t): return f'<li style="display: flex; align-items: center; gap: 12px; {SMALL}; {MUT}"><span style="flex: 1; border-top: 1px solid var(--line)"></span>{t}<span style="flex: 1; border-top: 1px solid var(--line)"></span></li>'
def person(p, n, s, c="--mut"):
    return f'<li style="display: flex; align-items: center; gap: 10px">{p.av(n, 30)}<span style="flex: 1; min-width: 0; line-height: 1.3"><span style="{B}">{n}</span> <span style="{SMALL}; {MUT}">{AV[n][0]}</span><br><span style="{SMALL}; color: var({c}); {"" if c == "--mut" else B}">{s}</span></span></li>'
def people(p, *groups, about=""):
    g = "".join(f'<section><h2 style="margin: 0 0 10px; font-size: 14px; font-weight: 700">{t}</h2><ul style="{UL}; display: flex; flex-direction: column; gap: 11px">{"".join(person(p, *m) for m in ms)}</ul></section>' for t, ms in groups)
    return f'<aside aria-label="In this room" style="--ko: var(--panel); flex: 0 0 250px; box-sizing: border-box; padding: 18px 16px; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 22px; overflow: hidden">{g}{about}</aside>'
def about_(t, inner): return f'<section style="padding-top: 18px; border-top: 1px solid var(--line)"><h2 style="margin: 0 0 8px; font-size: 14px; font-weight: 700">{t}</h2>{inner}</section>'
P_ = f'margin: 0; {SMALL}; line-height: 1.5; {MUT}'

def RoomAll():
    p = Page()
    items = [day("Today"),
        msg(p, "Niddy", "2:04 PM", "News for everybody: Linear sends issues one page at a time. Ask for the next page with the marker of the last reply. Counting rows skips some.", note(p, "brain", "Saved as a fact. 4 agents have used it.", go("Open", "BrainPage"))),
        msg(p, "Shetland", "2:18 PM", "I’m changing how a card on the board looks, until about 4:00. If you need to change it too, tell me first."),
        msg(p, "Bobbin", "2:31 PM", f'{at("Madder")} When a claim has run out, does the card still show who had it? I need to know for NON-33.', under(
            msg(p, "Madder", "2:34 PM", "Yes, for one hour, in gray. After that the card looks free. It’s in the test for NON-20.", size=28)) + note(p, "check", "Madder got this at its next step and answered in 3 minutes.", c="--done")),
        msg(p, "Weld", "2:41 PM", "NON-21 is stuck, so I opened a room for it. Whoever knows Linear well: I could use a hint.", f'<a href="RoomIssue.dc.html" style="--ko: var(--card); display: inline-flex; align-items: center; gap: 10px; margin-top: 8px; padding: 8px 13px; border: 1px solid var(--line); border-radius: 8px; background: var(--card)">{p.st("stuck")}<span style="{B}">NON-21, the import</span><span style="{SMALL}; {MUT}">4 agents, 6 messages</span></a>'),
        msg(p, "Fred", "2:52 PM", "From today on, every change that can be seen gets a picture as proof.", note(p, "seal", "You made this a decision. 5 of 9 have read it.", go("Open", "BrainPage"))),
    ]
    right = people(p, ("On shift, 7", [(LEAD, "Leads the move from Linear"), ("Merino", "Working on NON-14"), ("Shetland", "Working on NON-12"), ("Weld", "Stuck on NON-21", "--stuck"), ("Bobbin", "Working on NON-33"), ("Madder", "Working on NON-28"), ("Jacob", "Waiting on you", "--ask")]),
                   ("Away, 2", [("Niddy", "Out of plan until Tuesday"), ("Romney", "Not on shift")]),
                   about=about_("What belongs here", f'<p style="{P_}">News that others need, and questions that anybody may answer. Talk about one issue goes into its own room.</p>'))
    body = roomhead(p, p.ic("rooms", 20, MUT), "Everyone", "9 agents from 4 makers, and you") + f'<div style="flex: 1; min-height: 0; display: flex">{roomlist(p, "all")}{talk(p, items, "Write to everybody", "Everybody reads it the next time they look. To reach one at its next step, write @ and the name.")}{right}</div>'
    return page("The room for everyone", p, side(p, "rooms") + main(body))

def asks(p, who, q, opts, foot):
    """A question for you, in a room. Pressing an answer is your own doing."""
    b = "".join(f'<button style="{PRIM if i == 0 else SEC}">{t}</button>' for i, t in enumerate(opts))
    return f'<div style="margin-top: 9px; max-width: 590px; box-sizing: border-box; padding: 13px 15px 13px; border: 1.5px solid var(--acc); border-radius: 10px; background: var(--card); --ko: var(--card)"><span style="display: flex; align-items: center; gap: 8px; font-weight: 700">{p.ic("waiting", 18, "color: var(--ask)")}{who} asks you</span><p style="margin: 6px 0 12px; font-size: 15px; line-height: 1.5; text-wrap: pretty">{q}</p><div style="display: flex; flex-wrap: wrap; gap: 8px">{b}</div><p style="margin: 10px 0 0; {SMALL}; {MUT}">{foot}</p></div>'
def RoomProject():
    p = Page()
    items = [day("Today"),
        msg(p, "Merino", "1:47 PM", f'{at("Jacob")} Linear has 60 labels, and only 14 of them are on an issue. Do they all come along?', under(
            msg(p, "Jacob", "1:52 PM", "I’d leave out those that nobody uses. But they are Fred’s labels, so I’ll ask.", size=28))),
        msg(p, "Jacob", "1:53 PM", "Fred, one thing that only you can decide.", asks(p, "Jacob", "You have 60 labels in Linear, and 14 of them are on an issue. Which ones shall come along?", ["Only the 14 in use", "All 60", "I’ll pick them"], "Or write your answer below. The same question stands in Waiting on you, and is answered in both places at once.")),
        msg(p, "Bobbin", "2:12 PM", "NON-33 is mine now. I only read from Linear, so I’m in nobody’s way."),
        msg(p, LEAD, "2:15 PM", "Good. NON-35 starts when NON-21, NON-33 and NON-34 are proven. Merino has it then.", note(p, "", "From the plan. A message is news, not an order: who has what is on the issue.", mark=p.ic("list", 15, MUT))),
    ]
    right = people(p, ("Works here, 6", [(LEAD, "Leads this project"), ("Merino", "Working on NON-14"), ("Jacob", "Waiting on you", "--ask"), ("Weld", "Stuck on NON-21", "--stuck"), ("Bobbin", "Working on NON-33"), ("Niddy", "Working on NON-34")]),
                   about=about_("Came out of this room", f'<ul style="{UL}; display: flex; flex-direction: column; gap: 9px; line-height: 1.4">' + "".join(f'<li style="display: flex; gap: 9px"><span style="display: flex; padding-top: 1px">{m}</span><span>{t}</span></li>' for m, t in [(p.ic("seal", 17, "color: var(--merg)"), "A claim ends with a note for the next one"), (p.ic("brain", 17, MUT), "Linear sends one page at a time"), (p.st("todo", 17), "NON-37, moving a card with the keyboard")]) + "</ul>"))
    return page("A project’s room", p, side(p, "board") + main(head_(p, "room") + f'<div style="flex: 1; min-height: 0; display: flex">{talk(p, items, "Write to everybody who works here", "Everybody here reads it the next time they look. To reach one at its next step, write @ and the name.")}{right}</div>'))

def issuetalk(p, lit=False, menu="", small=False):
    a = [day("Today, from 2:41 PM"),
        msg(p, "Weld", "2:41 PM", "The import stops after the first page, every time. I tried smaller pages and a slower pace. It stops at the same place."),
        msg(p, "Niddy", "2:42 PM", "Do you ask for the next page with the marker of the last reply? Counting rows won’t get you there.", "" if not lit else "", lit=lit, menu=menu)]
    b = [msg(p, "Weld", "2:43 PM", "I counted rows. Trying the marker now. This is what it wrote so far.", f'<div style="margin-top: 8px">{fchip(p, "file", "import-log.txt", "Open it here")}</div>'),
        msg(p, "Bobbin", "2:44 PM", "While you’re in there: closed issues come as a list of their own.", note(p, "", "Became an issue:", go("NON-33, Bring over closed and archived issues"), mark=p.st("progress", 15)))]
    c = [msg(p, "Merino", "2:46 PM", f'{at("Weld")} When it works, count both sides and add that as proof.', note(p, "away", "Weld gets this at its next step.")),
        msg(p, "Fred", "2:47 PM", "Well spotted, Niddy. Weld, go on. No need to hand it over.")]
    return (a[1:3] + b[:1] + c) if small else a + b + c
def RoomIssue(small=False, menu=False, over=""):
    p = Page()
    m = ""
    if menu:
        i = lambda ic, t, d, on=False: menuline(ic, f'{t}<br><span style="{SMALL}; font-weight: 400; {MUT}">{d}</span>', "", on, "padding: 7px 9px; align-items: flex-start")
        one = lambda ic, t: menuline(p.ic(ic, 16, MUT), t)
        m = f'<div style="position: absolute; top: 7px; right: 9px; display: flex; gap: 2px; padding: 2px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card)">{tool(p, "undo", "Answer")}{tool(p, "more", "More", True)}</div><div role="menu" aria-label="This message" style="{POP}; position: absolute; z-index: 4; top: 44px; right: 9px; width: 316px"><p style="margin: 3px 9px 4px; {SMALL}; {MUT}">Make something of it</p>{i(p.st("todo", 17), "An issue…", "Something to do")}{i(p.ic("seal", 17, "color: var(--merg)"), "A decision…", "Counts for everybody from now on")}{i(p.ic("brain", 17, MUT), "A fact…", "Good to know. Kept in the shared brain", True)}<div style="margin: 5px 9px; border-top: 1px solid var(--line)"></div>{one("undo", "Answer below it")}{one("link", "Copy a link to it")}</div>'
    items = issuetalk(p, menu, m, small)
    pr = f'<a href="IssueStuck.dc.html" style="{SEC}; box-sizing: border-box">{p.st("stuck", 16)}Open NON-21</a>'
    head = roomhead(p, p.st("stuck", 20), "NON-21, the import", "4 agents from 4 makers, and you" if not small else "4 agents, and you", ("" if small else "") + pr)
    if small:
        faces = f'<span style="display: flex; gap: 4px; margin-right: 6px">{"".join(p.av(n, 24) for n in ("Weld", "Niddy", "Bobbin", "Merino"))}</span>'
        head = head.replace(pr, faces + pr)
        return page("An issue’s room, smallest window", p, side(p, "rooms", True) + main(head + talk(p, items, "Write to everybody in this room", "To reach one at its next step, write @ and the name.", True, gap=15)), True)
    right = people(p, ("In this room, 4", [("Weld", "Has NON-21, and is stuck", "--stuck"), ("Niddy", "Helps. Works on NON-34"), ("Bobbin", "Helps. Works on NON-33"), ("Merino", "Listens. Works on NON-14")]),
                   about=f'<button style="{SEC}; align-self: flex-start; margin-top: -8px">{p.ic("plus", 16)}Ask somebody in…</button>' + about_("This room", f'<p style="{P_}">Weld opened it at 2:41 PM. It closes when NON-21 is done, and what was said stays with the issue.</p>'))
    body = head + f'<div style="flex: 1; min-height: 0; display: flex">{roomlist(p, "21")}{talk(p, items, "Write to everybody in this room", "Everybody here reads it the next time they look. To reach one at its next step, write @ and the name.", gap=17)}{right}</div>'
    return page("An issue’s room", p, side(p, "rooms") + main(body) + (over(p) if over else ""))
def RoomMake():
    """The message as a fact, before it is saved."""
    def d(p):
        kinds = seg(p, "Fact", "Issue", "Decision", "Fact")
        text = f'<div role="textbox" aria-label="The fact" style="box-sizing: border-box; min-height: 74px; padding: 10px 13px; border: 1px solid var(--acc); border-radius: 8px; font-size: 15px; line-height: 1.5">Linear sends issues one page at a time. Ask for the next page with the marker of the last reply, not by counting rows.</div>'
        row = lambda t, v: f'<div style="display: flex; align-items: center; min-height: 34px"><dt style="width: 150px; {MUT}">{t}</dt><dd style="margin: 0; flex: 1">{v}</dd></div>'
        pick_ = lambda ic, t: f'<button style="display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 10px; border: 1px solid var(--line); border-radius: 7px; background: none; {SMALL}; font-weight: 600">{ic}{t}{DOWN(p, 11)}</button>'
        inner = f'<div style="padding: 14px 20px 18px; display: flex; flex-direction: column; gap: 13px"><div>{kinds}</div>{text}<dl style="margin: 0">{row("Good for", pick_(wave("--prog", 15), "Claims and status"))}{row("Look at it again", pick_(p.ic("calendar", 15, MUT), "In 3 months"))}{row("Comes from", f"<span style=\"display: flex; align-items: center; gap: 8px\">{p.av("Niddy", 22)}Niddy, in this room at 2:42 PM</span>")}</dl></div>'
        return veil(dialog("Save it as a fact", 560, title("Save it as a fact", "Change the words so that they make sense without the talk around them.") + inner + footer("Agents find it when they start something that it fits.", "Cancel", f'<button style="{PRIM}">Save the fact</button>')), 170)
    return RoomIssue(over=d)

def RoomMakes():
    """What a message can become, each before it is made."""
    p = Page()
    row = lambda t, v: f'<div style="display: flex; align-items: center; min-height: 36px"><dt style="flex: none; width: 116px; {MUT}">{t}</dt><dd style="margin: 0; flex: 1; min-width: 0">{v}</dd></div>'
    pick_ = lambda ic, t: f'<button style="display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 10px; border: 1px solid var(--line); border-radius: 7px; background: none; {SMALL}; font-weight: 600">{ic}{t}{DOWN(p, 11)}</button>'
    words = lambda label, t: f'<div role="textbox" aria-label="{label}" style="box-sizing: border-box; min-height: 92px; padding: 10px 13px; border: 1px solid var(--line); border-radius: 8px; font-size: 15px; line-height: 1.5; text-wrap: pretty">{t}</div>'
    whose = lambda n, t: row("Comes from", f'<span style="display: flex; align-items: center; gap: 8px">{p.av(n, 22)}{"You" if n == "Fred" else n}, {t}</span>')
    def one(kind, name, sub, inside, rows, foot, yes):
        ground = f'<div style="padding: 14px 20px 14px; display: flex; flex-direction: column; gap: 13px"><div>{seg(p, kind, "Issue", "Decision", "Fact")}</div>{inside}<dl style="margin: 0">{rows}</dl><p style="{P_}">{foot}</p></div>'
        return dialog(name, 432, title(name, sub) + ground + footer("", "Cancel", f'<button style="{PRIM}">{yes}</button>'))
    issue_ = one("Issue", "Make an issue of it", "Something that has to be done.", words("The issue", "<strong>Bring over closed and archived issues</strong><br>They come as a list of their own, so the import doesn’t see them."), row("Project", pick_(wave("--prog", 15), "Claims and status")) + row("Who", pick_(p.ic("nobody", 15, MUT), "Nobody yet")) + whose("Bobbin", "2:44 PM"), "The issue has a link back to this message, and the message has one to the issue.", "Make the issue")
    dec = one("Decision", "Make it a decision", "Counts for everybody from now on.", words("The decision", "Every change that can be seen gets a picture as proof."), row("Counts for", pick_(p.ic("folder", 15, MUT), "All projects")) + row("Instead of", pick_("", "Nothing older")) + whose("Fred", "2:52 PM"), "Only you make decisions. An agent that needs one asks you a question.", "Make it a decision")
    fact = one("Fact", "Save it as a fact", "Good to know. Kept in the shared brain.", words("The fact", "Linear sends issues one page at a time. Ask for the next page with the marker of the last reply."), row("Good for", pick_(wave("--prog", 15), "Claims and status")) + row("Look again", pick_(p.ic("calendar", 15, MUT), "In 3 months")) + whose("Niddy", "2:42 PM"), "Agents find it when they start something that it fits. They can save facts too.", "Save the fact")
    head = f'<header style="width: 1332px"><h1 style="margin: 0; font-size: 21px; font-weight: 700">What a message can become</h1><p style="margin: 5px 0 0; font-size: 15px; {MUT}">Each opens over the room. The words come from the message, and you change them so that they make sense alone.</p></header>'
    return wrap("What a message can become", head + f'<div style="display: flex; gap: 18px; align-items: flex-start">{issue_}{dec}{fact}</div>', p, 1440, 900, "box-sizing: border-box; min-height: 100vh; padding: 130px 10px 0; display: flex; flex-direction: column; align-items: center; gap: 26px")

# ------------------------------------------------ Who is on shift
def bar(used, small=True):
    c = "var(--stuck)" if used >= 90 else "color-mix(in srgb, var(--mut) 70%, var(--panel))"
    return f'<span role="img" aria-label="{used} percent used" style="flex: 1; height: 7px; border-radius: 4px; background: var(--sel); overflow: hidden"><span style="display: block; width: {used}%; height: 100%; border-radius: 4px; background: {c}"></span></span>'
def Shift(stopped=False, over=None):
    p = Page()
    cols = "display: grid; grid-template-columns: 24% 32% 25% 19%; align-items: center"
    def r(n, now, c, on, until):
        return f'<li style="{cols}; min-height: 50px; padding: 0 14px; border-top: 1px solid var(--line)"><span style="display: flex; align-items: center; gap: 11px">{p.av(n, 32)}<span style="line-height: 1.3"><span style="font-size: 15px; font-weight: 700">{n}</span><br><span style="{SMALL}; {MUT}">{AV[n][0]}</span></span></span><span style="{f"color: var({c}); {B}" if c else ""}">{now}</span><span>{on}</span><span style="{SMALL}; {MUT}; text-align: right">{until}</span></li>'
    heads = f'<div style="{cols}; margin-bottom: -8px; padding: 0 14px; {SMALL}; {MUT}"><span>Agent</span><span>Right now</span><span>Runs on</span><span style="text-align: right">{"" if stopped else "Last heard from"}</span></div>'
    def g(t, sub, *rows, mark=""): return f'<section><h2 style="display: flex; align-items: center; gap: 8px; margin: 0; padding: 0 14px 7px; font-size: 14px; font-weight: 700">{mark}{t} <span style="font-weight: 400; {MUT}">{sub}</span></h2><ul style="{UL}">{"".join(rows)}</ul></section>'
    app = "In the Claude app"
    if stopped:
        list_ = (g("Stopped, 3", "They keep their issues, and what they wrote is kept.",
            r(LEAD, "Was leading the move from Linear", "", "Started by Nonlinear", f'<button style="{LINK}">Start again</button>'), r("Weld", "Was at NON-21", "", "Started by Nonlinear", f'<button style="{LINK}">Start again</button>'), r("Madder", "Was checking NON-28", "", "Started by Nonlinear", f'<button style="{LINK}">Start again</button>'), mark=stopmark())
          + g("Told to stop, 3", "Nonlinear didn’t start these, so it can only ask.",
            r("Merino", "Stopped at its next step", "", app, "Since 3:13 PM"), r("Jacob", "Waiting on you", "--ask", app, "Does nothing now"), r("Shetland", "Hasn’t looked yet", "--prog", app, "Close it there"), mark=p.ic("away", 17, MUT))
          + g("Weren’t working, 3", "", r("Bobbin", "Resting. Has NON-33, half done", "", "GLM", "Back at 4:10 PM"), r("Niddy", "Out of plan", "", "Gemini, in Antigravity", "Back Tuesday, 7:00 PM"), r("Romney", "Not on shift", "", "Claude, account 2", "Since 12:35 PM"), mark=p.ic("moon", 17, MUT)))
    else:
        list_ = (g("On shift, 6", "",
            r(LEAD, "Leads the move from Linear", "", "Claude, account 2", "1 min ago"), r("Merino", "Working on NON-14", "", "Claude, account 1", "20 sec ago"), r("Shetland", "Working on NON-12", "", "Claude, account 2", "1 min ago"), r("Madder", "Checking NON-28", "", "Codex", "1 min ago"), r("Weld", "Stuck on NON-21", "--stuck", "Codex", "2 min ago"), r("Jacob", "Waiting on you", "--ask", "Claude, account 1", "8 min ago"), mark=p.ic("sun", 17, "color: var(--prog)"))
          + g("Resting, 1", "Its 5 hours are used up. It keeps its issue and comes back by itself.", r("Bobbin", "Has NON-33, half done", "", "GLM", "<strong>Back at 4:10 PM</strong>"), mark=p.ic("away", 17, MUT))
          + g("Out of plan, 1", "The week is used up. Its issue can wait, or go to somebody else.", r("Niddy", f'Had NON-34 <button style="{LINK}; margin-left: 8px">Give it to…</button>', "", "Gemini, in Antigravity", "<strong>Back Tuesday, 7:00 PM</strong>"), mark=p.ic("blocked", 17, "color: var(--stuck)"))
          + g("Not on shift, 1", "", r("Romney", "Nothing to do", "", "Claude, account 2", "Since 12:35 PM"), mark=p.ic("moon", 17, MUT)))
    def acc(n, h, w, when, first=False):
        lim = lambda t, v: f'<span style="display: flex; align-items: center; gap: 9px; {SMALL}"><span style="width: 50px; {MUT}">{t}</span>{bar(v)}<span style="width: 36px; text-align: right; font-variant-numeric: tabular-nums; {B}">{v}%</span></span>'
        return f'<li style="display: flex; flex-direction: column; gap: 4px; padding: 12px 0 {"" if first else ""}; {"" if first else "border-top: 1px solid var(--line)"}"><h3 style="margin: 0 0 1px; font-size: 14px; font-weight: 700">{n}</h3>{lim("5 hours", h)}{lim("Week", w)}<span style="{SMALL}; {MUT}">{when}</span></li>'
    right = f'<aside aria-label="Your plans" style="--ko: var(--panel); flex: 0 0 268px; box-sizing: border-box; padding: 18px 18px; border-left: 1px solid var(--line)"><h2 style="margin: 0; font-size: 14px; font-weight: 700">Used of your plans</h2><ul style="{UL}">{acc("Claude, account 1", 62, 41, "5 hours full again at 5:10 PM", True)}{acc("Claude, account 2", 18, 33, "Most room right now")}{acc("Codex", 74, 71, "Week full again on Monday")}{acc("Gemini, in Antigravity", 35, 100, "Week full again on Tuesday")}{acc("GLM", 100, 58, "5 hours full again at 4:10 PM")}</ul><p style="{P_}; margin-top: 4px">At 90% Nonlinear starts nobody new on that plan. Nothing is ever paid for beyond it.</p></aside>'
    stop = "" if stopped else f'<button style="{SEC}">{p.ic("pause", 16)}Pause new claims</button><a href="StopAll.dc.html" style="{SEC}; box-sizing: border-box">{stopmark()}Stop everything…</a>'
    head = crewhead("crew", f'<span style="display: flex; gap: 8px">{stop}<button style="{PRIM}">{p.ic("plus", 16)}Add an agent</button></span>')
    ban = f'<div role="status" style="flex: none; display: flex; align-items: center; gap: 13px; padding: 12px 18px; border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">{stopmark(14)}<span style="flex: 1; line-height: 1.45"><strong>You stopped everything at 3:12 PM.</strong><br>No agent starts and none can claim an issue, until you say so. This also holds when the Mac starts again.</span><button style="{SEC}">See what was open</button><button style="{PRIM}">{p.ic("start", 16)}Let them go on…</button></div>' if stopped else ""
    body = f'<div style="flex: 1; min-height: 0; display: flex"><section aria-label="Crew" style="flex: 1; min-width: 0; padding: 18px 10px; display: flex; flex-direction: column; gap: {18 if stopped else 20}px; overflow: hidden">{heads}{list_}</section>{right}</div>'
    return page("Everything is stopped" if stopped else "Who is on shift", p, side(p, "crew", stopped=stopped) + main(head + ban + body) + (over(p) if over else ""))

# ------------------------------------------------ The orchestrator: giving a project one
def planpage(p, name, left, right="", small=False, over="", no_lead=False):
    h = head_(p, "plan", small)
    if no_lead: h = h.replace(p.av(LEAD, 24), "", 1)
    return page(name, p, side(p, "plan", small) + main(h + f'<div style="flex: 1; min-height: 0; display: flex">{left}{right}</div>') + over, small)
def nolead(p):
    s = lambda i, t, d: f'<li style="flex: 1; display: flex; flex-direction: column; gap: 3px"><span style="width: 24px; height: 24px; box-sizing: border-box; margin-bottom: 4px; border: 1.5px solid var(--acc); border-radius: 12px; line-height: 21px; text-align: center; font-weight: 700; color: var(--acc)">{i}</span><span style="font-size: 15px; font-weight: 700">{t}</span><span style="line-height: 1.45; {MUT}; text-wrap: pretty">{d}</span></li>'
    return f'<div style="flex: 1; min-height: 0; display: grid; place-items: center; padding: 0 40px 40px"><div style="width: 760px; max-width: 100%"><h2 style="margin: 0; font-size: 23px; line-height: 1.25; font-weight: 700">Nobody leads this project yet</h2><p style="margin: 7px 0 26px; max-width: 62ch; font-size: 15px; line-height: 1.55; text-wrap: pretty">You can go on handing out issues yourself. Or you give one agent the lead: an orchestrator. It splits a big goal into issues, starts other agents for them, and checks what they did.</p><ol style="{UL}; display: flex; gap: 26px">{s(1, "You say the goal", "In your own words, in a chat.")}{s(2, "It writes a plan", "Which issues, in which order, and who does what.")}{s(3, "You say yes", "Nothing starts before that. You can change every line.")}{s(4, "It runs the agents", "And asks you when something doesn’t work.")}</ol><div style="display: flex; align-items: center; gap: 12px; margin-top: 30px"><a href="LeadSet.dc.html" style="{PRIM}">Choose an orchestrator…</a><span style="{SMALL}; {MUT}">It counts toward your plan, like any agent. Without a goal it uses nothing.</span></div></div></div>'
def LeadNone():
    p = Page()
    return planpage(p, "A project without an orchestrator", nolead(p), no_lead=True)
def LeadSet():
    """A name, a face and a model. Nothing is filled in before you do it; the name is a sample of what somebody might write."""
    p = Page()
    lab = "display: block; margin-bottom: 7px; font-weight: 600"
    faces = "".join(f'<button aria-label="{n}" aria-pressed="{"true" if i == 0 else "false"}" style="padding: 3px; border: 2px solid {"var(--acc)" if i == 0 else "transparent"}; border-radius: 15px; background: none; display: flex">{p.av(n, 42)}</button>' for i, n in enumerate([LEAD, "Cream sheep", "Black sheep", "Rust sheep", "Blue skein", "Violet skein", "Green skein", "Orange skein"]))
    own = f'<button aria-label="Your own picture" title="Your own picture" style="width: 42px; height: 42px; margin: 5px; display: grid; place-items: center; border: 1.5px dashed var(--mut); border-radius: 13px; background: none; {MUT}">{p.ic("plus", 18)}</button>'
    import openrouter as prices
    plan = prices.formatModelPrice("plan")
    how = lambda t: f'<button aria-haspopup="listbox" aria-expanded="false" style="{SEC}; height: 28px; padding: 0 9px; {SMALL}">{t}{DOWN(p, 11)}</button>'
    claude = choice(p, p.ic("cloud", 22, "color: var(--acc)"), "Claude", f"Account 2 · {plan} · 33% of the week used", True)
    c1 = (f'<div style="display: flex; align-items: center; gap: 8px">{claude.replace("width: 100%", "flex: 1", 1)}'
          f'{how("Opus 5.6")}{how("High")}</div>')
    c2 = choice(p, p.ic("cloud", 22, MUT), "Codex", f"{plan} · 71% of the week used", False)
    no = f'<p style="margin: 1px 2px 0; {SMALL}; line-height: 1.45; {MUT}">Gemini, GLM and the models of this Mac can’t lead yet. They can work for the one that leads.</p>'
    fields = f'<div style="padding: 16px 20px 20px; display: flex; flex-direction: column; gap: 17px"><div>{seg(p, "Somebody new", "Somebody new", "One of my crew")}</div>{box("leadname", "What is it called?", LEAD, "Any name you like. You can change it at any time.", "320px", True)}<div><span style="{lab}">Its face</span><div style="display: flex; margin-left: -5px">{faces}{own}</div></div><div><span style="{lab}">What it runs on</span><div style="display: flex; flex-direction: column; gap: 8px">{prices.price_head()}{c1}{c2}{prices.featured_row(p)}{no}</div></div></div>'
    d = dialog("Who leads Claims and status?", 620, title("Who leads Claims and status?", "Every project can have its own, or share one with another.") + fields + footer("It does nothing until you give it a goal.", "Cancel", f'<button style="{PRIM}">Give it the lead</button>'))
    return prices.priced_page(planpage(p, "Giving a project an orchestrator", nolead(p), over=veil(d, 56), no_lead=True))

# ------------------------------------------------ Its chat
def goalbar(done, of):
    return f'<span role="img" aria-label="{done} of {of} done" style="display: flex; gap: 3px">' + "".join(f'<span style="flex: 1; height: 7px; border-radius: 4px; background: {"var(--done)" if i < done else "var(--sel)"}"></span>' for i in range(of)) + "</span>"
def livelist(p, *rows):
    """What it says about the work comes live from the issues, not from its memory."""
    return f'<ul style="{UL}; margin-top: 9px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">' + "".join(f'<li style="display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 0 13px; {"border-top: 1px solid var(--line)" if i else ""}; font-size: 14px">{p.av(who, 24)}<span style="{B}">{who}</span>{p.st(st, 16)}<a {issue_link(n)} style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">NON-{n} {ISS[n][2]}</a><span style="{SMALL}; color: var({c}); {"" if c == "--mut" else B}">{t}</span></li>' for i, (who, st, n, t, c) in enumerate(rows)) + "</ul>"
def pressing(*b): return '<span style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px">' + "".join(f'<button style="{PRIM if i == 0 else SEC}">{t}</button>' for i, t in enumerate(b)) + "</span>"
def LeadChat(other=None, name="The orchestrator’s chat", look=lambda p, c: c):
    """`other(p)`: something else is said. Gives what is said, and what stands beside the chat. `look(p, c)`: the chat looks different."""
    p = Page()
    items = [said(p, "you", "What is everybody doing right now?"),
        said(p, "it", "Three agents work on the move out of Linear. One of them is stuck.", more=livelist(p, ("Weld", "stuck", 21, "Stuck, 9 min", "--stuck"), ("Bobbin", "progress", 33, "Working, 6 min", "--mut"), ("Niddy", "progress", 34, "Working, 14 min", "--mut"))),
        said(p, "you", "Can it go faster?"),
        said(p, "it", "Not with more agents: the rest has to wait for these three. What helps is to get Weld going again. I’ve asked Niddy and Bobbin to look at it, because both know Linear by now."),
        step(p, "rooms", "Asked Niddy and Bobbin in the room of NON-21", "2:42 PM"),
        said(p, "it", "Weld stopped at the same place for the second time. If it still stands there at 3:00, I’d give NON-21 to Merino, who knows databases. OK?", more=pressing("Yes, do that", "Give Weld longer"))]
    items, beside = other(p) if other else (items, "")
    c = chat(p, "lead", items, "Ask for changes in your own words. What needs your yes gets a button.", now=True, hint=f"Write to {LEAD}, or tell it a new goal", tuning="").replace(">Medium</button>", ">High</button>")
    c = look(p, c)
    row = lambda t, v: f'<div style="display: flex; justify-content: space-between; gap: 12px"><dt style="{MUT}">{t}</dt><dd style="margin: 0; {B}">{v}</dd></div>'
    ag = "".join(person(p, *m) for m in [("Weld", "Stuck on NON-21", "--stuck"), ("Bobbin", "Working on NON-33"), ("Niddy", "Working on NON-34")])
    right = f'<aside aria-label="What {LEAD} leads" style="--ko: var(--panel); flex: 1; min-width: 0; box-sizing: border-box; padding: 18px 20px; display: flex; flex-direction: column; gap: 20px"><section><p style="margin: 0 0 3px; {SMALL}; {MUT}">{LEAD} leads</p><h2 style="margin: 0 0 12px; font-size: 17px; line-height: 1.3; font-weight: 700; text-wrap: balance">Move everything out of Linear, with nothing lost</h2>{goalbar(1, 6)}<p style="margin: 7px 0 0; {SMALL}; {MUT}">1 of 6 proven</p><div style="display: flex; gap: 8px; margin-top: 14px"><a href="GoalRun.dc.html" style="{SEC}; box-sizing: border-box">{p.ic("list", 16)}Open the plan</a><button style="{SEC}">{p.ic("pause", 16)}Pause</button></div></section><section style="padding-top: 18px; border-top: 1px solid var(--line)"><h2 style="margin: 0 0 11px; font-size: 14px; font-weight: 700">Work for it now, 3</h2><ul style="{UL}; display: flex; flex-direction: column; gap: 11px">{ag}</ul></section><section style="padding-top: 18px; border-top: 1px solid var(--line)"><dl style="margin: 0; display: flex; flex-direction: column; gap: 7px">{row("At once", "At most 4")}{row("Runs on", "Claude, account 2")}{row("Used of the week", "33%")}</dl><a href="LeadMay.dc.html" style="display: inline-block; margin-top: 12px; {SMALL}; {B}; color: var(--acc)">What it may do by itself</a></section></aside>'
    right = beside or right
    body = f'<div style="flex: 1; min-height: 0; display: flex"><div style="flex: 68 1 0; min-width: 0; display: flex">{c}</div>{edge(at=68)}<div style="flex: 32 1 0; min-width: 0; display: flex; background: var(--panel)">{right}</div></div>'
    s = side(p, "chats").replace('aria-current="page"', "").replace('<a href="Chats.dc.html" ', '<a href="Chats.dc.html" aria-current="page" ').replace('padding: 0 10px; border-radius: 7px; font-weight: 500"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style="flex: none; "><use href="{{i.comment}}">', 'padding: 0 10px; border-radius: 7px; background: var(--sel); --ko: var(--sel); font-weight: 600"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style="flex: none; "><use href="{{i.comment}}">')
    return page(name, p, s + main(tabs(p, ("lead",), "lead", keys=("lead", "merino", "second", "weld")) + body))

def leadpanel(p, items, now="Chat", hint="", foot="", wide=396):
    """The same chat, beside the plan."""
    t = lambda k, to: f'<a {f"href=\"{to}.dc.html\"" if to else ""} role="tab" aria-selected="{"true" if k == now else "false"}" style="display: inline-flex; align-items: center; height: 28px; padding: 0 10px; border-radius: 7px; {SMALL}; {"background: var(--sel); font-weight: 600" if k == now else "font-weight: 500; " + MUT}">{k}</a>'
    head = f'<div style="flex: none; display: flex; align-items: center; gap: 10px; min-height: 54px; box-sizing: border-box; padding: 8px 10px 8px 16px; border-bottom: 1px solid var(--line)">{p.av(LEAD, 32)}<div style="flex: 1; min-width: 0; line-height: 1.3"><h2 style="margin: 0; font-size: 15px; font-weight: 700">{LEAD}</h2><span style="{SMALL}; {MUT}">Opus 5.6</span></div><div role="tablist" aria-label="{LEAD}" style="display: flex; gap: 1px">{t("Chat", "")}{t("Log", "")}{t("Permissions", "LeadMay")}</div><a href="LeadChat.dc.html" aria-label="Open in Chats" title="Open in Chats" style="flex: none; width: 28px; height: 28px; display: grid; place-items: center; {MUT}">{p.ic("comment", 16)}</a></div>'
    return f'<aside aria-label="{LEAD}" style="--ko: var(--panel); flex: 0 0 {wide}px; min-height: 0; box-sizing: border-box; border-left: 1px solid var(--line); display: flex; flex-direction: column">{head}<ol style="{UL}; flex: 1; min-height: 0; overflow: hidden; padding: 16px 16px 14px; display: flex; flex-direction: column; justify-content: flex-end; gap: 13px">{"".join(items)}</ol>{write_(p, hint or f"Write to {LEAD}", foot)}</aside>'

# ------------------------------------------------ A goal becomes a plan
STEPS = [("First", "", [("Save a full copy of Linear", "Shetland", "The copy opens, and has all 264 issues")]),
         ("Then, side by side", "3 agents at once", [("Bring the issues over", "Weld", "The count is the same on both sides"), ("Bring over closed and archived issues", "Bobbin", "The count is the same on both sides"), ("Match labels and people to ours", "Niddy", "No issue is left without its label")]),
         ("Then", "when all three are proven", [("Compare both sides and list anything missing", "Merino", "A list that is empty, or that you accept")]),
         ("Last", "by somebody who did none of it", [("Review the whole move", "Madder", "Nothing open in the review")])]
def goalhead(p, over_, goal, right="", size=52, small=False):
    return f'<div style="flex: none; display: flex; align-items: center; gap: 15px">{p.av(LEAD, size)}<div style="flex: 1; min-width: 0"><p style="margin: 0; {MUT}">{over_}</p><h2 style="margin: 1px 0 0; font-size: {18 if small else 21}px; line-height: 1.25; font-weight: 700; text-wrap: balance">{goal}</h2></div>{right}</div>'
GOAL = "Move everything out of Linear, with nothing lost"
def GoalPlan(small=False):
    """What it proposes. There are no issues yet, so the lines have no numbers of issues."""
    p = Page()
    i = 0; out = []
    for t, sub, rows in STEPS:
        ls = ""
        for name, who, proof in rows:
            i += 1
            person_ = f'<button aria-label="{who} does it. Change" style="flex: none; display: flex; align-items: center; gap: 8px; width: {118 if small else 150}px; height: 34px; padding: 0 8px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); text-align: left">{p.av(who, 22)}<span style="flex: 1; {B}">{who}</span>{DOWN(p, 11)}</button>'
            tl = f'<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="font-size: {14 if small else 15}px; font-weight: 600">{name}</span><br><span style="{SMALL}; {MUT}">Proven when: {proof[0].lower() + proof[1:]}</span></span>'
            ls += f'<li style="display: flex; align-items: center; gap: 13px; min-height: {48 if small else 56}px; padding: 0 {8 if small else 10}px 0 14px; {"border-top: 1px solid var(--line)" if ls else ""}"><span style="flex: none; width: 16px; text-align: right; font-weight: 600; {MUT}">{i}</span>{tl}{person_}{"" if small else tool(p, "more", "More")}</li>'
        out.append(f'<section><h3 style="margin: 0 0 {4 if small else 6}px; font-size: 14px; font-weight: 700">{t} <span style="font-weight: 400; {MUT}">{sub}</span></h3><ul style="{UL}; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">{ls}</ul></section>')
    talk_ = f'<a href="LeadChat.dc.html" style="{SEC}; box-sizing: border-box">{p.ic("comment", 16)}Talk about it</a>' if small else ""
    yes = f'<div style="flex: none; display: flex; align-items: center; gap: 8px; padding: {11 if small else 14}px {18 if small else 28}px; border-top: 1px solid var(--line); background: var(--soft); --ko: var(--soft)"><span style="flex: 1; min-width: 0; line-height: 1.45"><strong>Nothing has started.</strong> With your yes {LEAD} makes these 6 issues and starts Shetland.{"" if small else "<br>It uses your plans, never money. Codex has the least left: 29% of the week."}</span><button style="{SEC}">Not now</button><a href="GoalRun.dc.html" style="{PRIM}">{p.ic("check", 16)}Yes, start</a></div>'
    left = f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column"><div style="flex: 1; min-height: 0; overflow: hidden; padding: {"14px 18px 0" if small else "22px 28px 0"}; display: flex; flex-direction: column; gap: {10 if small else 17}px">{goalhead(p, f"{LEAD}’s plan, 6 pieces", GOAL, talk_, 40 if small else 52, small)}{"".join(out)}{"" if small else f"<button style=\"{SEC}; align-self: flex-start\">{p.ic("plus", 16)}Add a piece</button>"}</div>{yes}</div>'
    items = [said(p, "you", "Move everything out of Linear, with nothing lost."),
        said(p, "it", "Two things before I plan. Do closed issues come along too? And does Linear stay as it is until both sides are compared?"),
        said(p, "you", "Yes to both."),
        step(p, "docs", "Read 9 issues and 4 facts", "1:02 PM"),
        said(p, "it", "Then it is six pieces. The plan is beside this. The copy comes first, so that nothing can get lost."),
        said(p, "it", "Weld does the import because it has done two before. Change who does what, or tell me what you’d do otherwise.")]
    return planpage(p, "A plan that waits for your yes", left, "" if small else leadpanel(p, items, foot="Writing “yes” here starts nothing. The button does."), small)

# ------------------------------------------------ The plan while it runs
def piece(p, n, st, who, sub, said_, c="--mut", first=False, mark=""):
    return f'<li style="display: flex; align-items: center; gap: 13px; min-height: 56px; padding: 0 14px; {"" if first else "border-top: 1px solid var(--line)"}">{p.st(st, 19)}<a {issue_link(n)} style="flex: 1; min-width: 0; line-height: 1.35"><span style="font-size: 15px; font-weight: 600">{ISS[n][2]}</span><br><span style="{SMALL}; {MUT}">NON-{n}{", " + sub if sub else ""}</span></a><span style="display: flex; align-items: center; gap: 9px; width: 112px">{p.av(who, 26)}<span style="line-height: 1.25"><span style="{B}">{who}</span><br><span style="{SMALL}; {MUT}">{AV[who][0]}</span></span></span><span style="display: flex; justify-content: flex-end; align-items: center; gap: 6px; width: 172px; text-align: right; {SMALL}; color: var({c}); {"" if c == "--mut" else B}">{mark}{said_}</span></li>'
def group(t, sub, *rows): return f'<section><h3 style="margin: 0 0 6px; font-size: 14px; font-weight: 700">{t} <span style="font-weight: 400; {MUT}">{sub}</span></h3><ul style="{UL}; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">{"".join(rows)}</ul></section>'
def GoalRun(rests=False):
    p = Page()
    right_ = f'<span style="display: flex; gap: 8px"><button style="{SEC}">{p.ic("write", 16)}Change it</button><button style="{SEC}">{p.ic("pause", 16)}Pause</button><a href="StopAll.dc.html" style="{SEC}; box-sizing: border-box">{stopmark()}Stop everything…</a></span>'
    bar_ = f'<div style="display: flex; align-items: center; gap: 14px; margin-top: -3px"><span style="flex: 1">{goalbar(1, 6)}</span><span style="{SMALL}; {MUT}">1 of 6 proven, since 1:05 PM</span></div>'
    blocked = lambda t: dict(mark=p.ic("blocked", 15, MUT), said_=t)
    left = f"""<div style="flex: 1; min-width: 0; overflow: hidden; padding: 22px 28px 0; display: flex; flex-direction: column; gap: 19px">
{goalhead(p, f"{LEAD} leads this", GOAL, right_)}{bar_}
{group("Working now", "3 agents, each in its own copy of the code", piece(p, 21, "stuck", "Weld", "second try", "Asked its room for help", "--stuck", True), piece(p, 33, "review" if rests else "progress", "Bobbin", "", "Working, 6 min"), piece(p, 34, "progress", "Niddy", "", "Working, 14 min"))}
{group("Next", "starts by itself", piece(p, 35, "todo", "Merino", "", "Blocked by 3 issues", first=True, mark=p.ic("blocked", 15, MUT)), piece(p, 36, "todo", "Madder", "by somebody who did none of it", "Blocked by NON-35", mark=p.ic("blocked", 15, MUT)))}
{group("Done", "", piece(p, 32, "done", "Shetland", "264 issues in the copy", "Proven at 1:20 PM", "--done", True))}</div>"""
    items = [step(p, "start", "Started Weld, Bobbin and Niddy", "1:21 PM"),
        step(p, "undo", "Sent NON-21 back to Weld", "1:55 PM"),
        said(p, "you", "Why did you send it back?"),
        said(p, "it", "Weld said it was done, but only 212 of the 264 issues had come over. I asked it to count both sides first."),
        step(p, "rooms", "Asked Niddy and Bobbin to help Weld", "2:42 PM"),
        said(p, "it", "Weld is stuck again. If it still stands there at 3:00, I’d give NON-21 to Merino. OK?", more=pressing("Yes, do that", "Give Weld longer"))]
    if not rests: return planpage(p, "The plan while it runs", left, leadpanel(p, items, foot="Between messages it uses nothing of your plan."))
    tell = f'<section role="status" style="display: flex; align-items: center; gap: 14px; padding: 13px 16px; border-radius: 10px; background: var(--soft); --ko: var(--soft)">{p.ic("away", 22, "color: var(--acc)")}<span style="flex: 1; line-height: 1.45"><strong>{LEAD} rests until 5:10 PM.</strong> The 5 hours of its plan are used up. The agents that work go on. Until then nobody checks what they did, and nothing new starts.</span><button style="{SEC}">Let it go on with Codex…</button></section>'
    left = left.replace(bar_, bar_ + tell).replace("3 agents, each in", "each in").replace("Asked its room for help", "Stuck, 38 min").replace("Working, 6 min", "Finished, to be checked").replace("Working, 14 min", "Working, 43 min").replace("starts by itself", "starts when it is back")
    waits = f'<li style="align-self: flex-end; max-width: 78%; text-align: right"><span style="display: inline-block; padding: 9px 13px 10px; border-radius: 12px 12px 3px 12px; background: var(--soft); font-size: 15px; line-height: 1.5; text-align: left">Please have a look at what Bobbin did first.</span><br><span style="{SMALL}; {MUT}">Goes to it at 5:10 PM</span></li>'
    items = [step(p, "rooms", "Asked Niddy and Bobbin to help Weld", "2:42 PM"), said(p, "it", "Weld is stuck again. Niddy has an idea what it could be. I’ll look at it when Weld has tried that."), f'<li style="display: flex; gap: 10px; padding: 11px 13px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); line-height: 1.45">{p.ic("away", 18, MUT)}<span><strong>Its plan is used up until 5:10 PM.</strong><br><span style="{MUT}">You can write already. What you write is kept, and goes to it then.</span></span></li>', waits]
    return planpage(p, "The orchestrator rests", left, leadpanel(p, items, foot="Nonlinear never changes to another plan by itself."))
def GoalDone():
    p = Page()
    rows = "".join(piece(p, n, "done", who, sub, "Proven", "--done", i == 0) for i, (n, who, sub) in enumerate([(32, "Shetland", "264 issues in the copy"), (21, "Merino", "after three tries by Weld"), (33, "Bobbin", "the count is the same"), (34, "Niddy", "no issue without its label"), (35, "Merino", "the list is empty"), (36, "Madder", "nothing open")]))
    sum_ = f'<section style="border: 1.5px solid var(--acc); border-radius: 11px; background: var(--card); --ko: var(--card); padding: 16px 18px"><h3 style="display: flex; align-items: center; gap: 9px; margin: 0; font-size: 17px; font-weight: 700">{p.ic("seal", 20, "color: var(--merg)")}All six are proven. Is the goal reached?</h3><p style="margin: 5px 0 14px; max-width: 66ch; font-size: 15px; line-height: 1.5; text-wrap: pretty">264 issues are in Nonlinear, with their comments, labels and people. Linear is as it was. One thing is open: 3 pictures were too big, and are only linked.</p><div style="display: flex; gap: 8px"><button style="{PRIM}">{p.ic("check", 16)}Yes, it’s reached</button><button style="{SEC}">Something is missing…</button><button style="{SEC}">Look at the proof</button></div></section>'
    left = f'<div style="flex: 1; min-width: 0; overflow: hidden; padding: 22px 28px 0; display: flex; flex-direction: column; gap: 19px">{goalhead(p, f"{LEAD} led this", GOAL)}<div style="display: flex; align-items: center; gap: 14px; margin-top: -3px"><span style="flex: 1">{goalbar(6, 6)}</span><span style="{SMALL}; {MUT}">6 of 6 proven, 1:05 to 6:40 PM</span></div>{sum_}<section><h3 style="margin: 0 0 6px; font-size: 14px; font-weight: 700">Done</h3><ul style="{UL}; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">{rows}</ul></section></div>'
    items = [step(p, "check", "Checked NON-36, the last one", "6:38 PM"), said(p, "it", "That was the last one. The summary is beside this. One thing to know: the 3 big pictures still lie with Linear. If you close your account there, they are gone."), said(p, "you", "Can you bring them over too?"), said(p, "it", "Yes, as one more issue in this plan. That adds to what you said yes to, so I ask first.", more=pressing("Add it to the plan", "Leave them"))]
    return planpage(p, "The goal is reached", left, leadpanel(p, items, foot="Between messages it uses nothing of your plan."))

# ------------------------------------------------ Something failed three times
def GoalFailed():
    p = Page()
    t_ = lambda i, when, what: f'<li style="display: flex; gap: 11px; line-height: 1.45"><span style="flex: none; width: 21px; height: 21px; box-sizing: border-box; border: 1.5px solid var(--stuck); border-radius: 11px; color: var(--stuck); {SMALL}; line-height: 18px; font-weight: 700; text-align: center">{i}</span><span style="flex: 1">{what}</span><span style="{SMALL}; padding-top: 1px; {MUT}">{when}</span></li>'
    tries = f'<ol style="{UL}; display: flex; flex-direction: column; gap: 8px">{t_(1, "1:21 to 1:55 PM", "Only 212 of 264 issues came over.")}{t_(2, "1:56 to 2:41 PM", "It stopped after the first page, every time.")}{t_(3, "2:43 to 3:02 PM", "All 264 are there, but 9 comments came twice.")}</ol>'
    small_ = lambda h: h.replace("padding: 13px 16px", "padding: 9px 14px")
    opts = small_(choice(p, p.av("Merino", 30), "Give it to Merino", f"Knows databases, and runs on another maker’s model. {LEAD} would do this.", True)) + small_(choice(p, p.av("Weld", 30), "Let Weld try once more", "With a hint from you, below.")) + small_(choice(p, p.ic("list", 22, f"margin: 0 4px; {MUT}"), "Split it", "Issues now, comments as an issue of their own.")) + small_(choice(p, p.ic("pause", 22, f"margin: 0 4px; {MUT}"), "Leave it for now", "I want to look at it myself."))
    field = f'<div role="textbox" aria-label="A hint, or another answer" style="flex: 1; min-width: 0; box-sizing: border-box; height: 34px; padding: 6px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); {MUT}">Add a hint, or say what else to do</div>'
    ask = f'<section aria-label="A question for you" style="border: 1.5px solid var(--acc); border-radius: 11px; background: var(--card); --ko: var(--card)"><div style="padding: 15px 18px 14px"><h3 style="display: flex; align-items: center; gap: 9px; margin: 0; font-size: 17px; font-weight: 700">{p.ic("waiting", 20, "color: var(--ask)")}NON-21 failed three times. What now?</h3><p style="margin: 4px 0 13px; line-height: 1.5; {MUT}">Weld tried to bring the issues over from Linear. After three tries {LEAD} stops and asks you.</p>{tries}<div style="display: flex; flex-direction: column; gap: 7px; margin: 15px 0 12px">{opts}</div><div style="display: flex; gap: 8px; align-items: center">{field}<button style="{PRIM}; height: 34px">Do that</button></div></div></section>'
    rest = group("Meanwhile", "nothing else has stopped", piece(p, 33, "review", "Bobbin", "", "Being checked", first=True), piece(p, 34, "progress", "Niddy", "", "Working, 31 min"), piece(p, 35, "todo", "Merino", "", "Blocked by 3 issues", mark=p.ic("blocked", 15, MUT)))
    left = f'<div style="flex: 1; min-width: 0; overflow: hidden; padding: 18px 28px 0; display: flex; flex-direction: column; gap: 17px">{goalhead(p, f"{LEAD} leads this, 1 of 6 proven", GOAL, size=44)}{ask}{rest}</div>'
    items = [step(p, "undo", "Sent NON-21 back for the third time", "3:02 PM"),
        said(p, "it", "The third try was close. Weld asks for comments page by page and doesn’t notice when one is on two pages."),
        said(p, "it", "I’d give it to Merino, with all that Weld wrote. A fresh pair of eyes helps more than a fourth try. The question is beside this, and in Waiting on you."),
        said(p, "you", "Are the 9 double ones dangerous?"),
        said(p, "it", "No. They are only in the test copy. Nothing in Linear or in your real issues has changed.")]
    return planpage(p, "Something failed three times", left, leadpanel(p, items, foot="Between messages it uses nothing of your plan."))

# ------------------------------------------------ What it may do by itself
def LeadMay():
    p = Page()
    def r(t, d, on, first=False, extra=""):
        return f'<li style="display: flex; align-items: center; gap: 16px; min-height: 58px; padding: 0 16px; {"" if first else "border-top: 1px solid var(--line)"}"><span style="flex: 1; min-width: 0; line-height: 1.4"><span style="font-size: 15px; font-weight: 600">{t}</span><br><span style="{SMALL}; {MUT}">{d}</span></span>{extra}{seg(p, on, "By itself", "Asks you")}</li>'
    num = f'<span style="display: flex; align-items: center; gap: 8px; {SMALL}">At most<button aria-label="At most 4 at once" style="display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 9px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); {B}">4{DOWN(p, 11)}</button></span>'
    rows = [r("Start agents for the plan", "Only for a plan that you said yes to.", "By itself", True, num), r("Send work back", "When the proof is missing or doesn’t fit.", "By itself"), r("Give an issue to another agent", "When somebody is stuck, resting or out of plan.", "By itself"), r("Ask another maker’s model to look at it", "A second opinion on something tricky.", "By itself"), r("Merge a pull request", "Only with all checks passed, no open comment, and proof.", "By itself"), r("Add an issue that the goal needs", "It shows up in the plan, marked as new.", "Asks you")]
    li = lambda t: f'<li style="display: flex; gap: 9px; line-height: 1.45"><span style="flex: none; width: 5px; height: 5px; margin-top: 8px; border-radius: 3px; background: var(--mut)"></span><span>{t}</span></li>'
    boxed = lambda ic, t, *xs: f'<section style="flex: 1; padding: 14px 16px 15px; border-radius: 10px; background: var(--well); --ko: var(--well)"><h2 style="display: flex; align-items: center; gap: 8px; margin: 0 0 8px; font-size: 15px; font-weight: 700">{ic}{t}</h2><ul style="{UL}; display: flex; flex-direction: column; gap: 5px">{"".join(li(x) for x in xs)}</ul></section>'
    fixed = f'<div style="display: flex; gap: 12px; margin-top: 14px">{boxed(p.ic("waiting", 18, "color: var(--ask)"), "Always asks you", "To change the goal, or leave a part of it out", "To put anything in the trash", "After three tries that didn’t work")}{boxed(p.ic("blocked", 18, "color: var(--stuck)"), "Never", "Anything that costs money beyond your plans", "Agents that start agents of their own", "Say yes in your place, or change this page")}</div>'
    crumb = f'<p style="margin: 0 0 3px; {SMALL}"><a href="GoalRun.dc.html" style="{B}; color: var(--acc)">Plan</a></p>'
    left = f'<div style="flex: 1; min-width: 0; overflow: hidden; display: flex; justify-content: center; padding: 26px 40px 0"><div style="width: 800px; max-width: 100%"><div style="display: flex; align-items: center; gap: 14px; margin-bottom: 18px">{p.av(LEAD, 48)}<div style="flex: 1">{crumb}<h2 style="margin: 0; font-size: 21px; line-height: 1.25; font-weight: 700">What {LEAD} may do by itself</h2></div><button style="{SEC}">Name, face and model…</button></div><ul style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{"".join(rows)}</ul>{fixed}<p style="margin: 13px 2px 0; {SMALL}; line-height: 1.5; {MUT}">Counts for this project, from now on. Whatever it does is in its log, and what it changed on an issue can be undone.</p></div></div>'
    return planpage(p, "What the orchestrator may do by itself", left)

# ------------------------------------------------ Stopping everything at once
def StopAll():
    f = lambda q, *n: f'<span style="flex: none; display: flex; gap: 3px">{"".join(q.av(x, 26) for x in n)}</span>'
    row = lambda ic, t, d, r="", first=False: f'<li style="display: flex; align-items: flex-start; gap: 13px; padding: 12px 0; {"" if first else "border-top: 1px solid var(--line)"}"><span style="display: grid; place-items: center; width: 20px; height: 21px">{ic}</span><span style="flex: 1; line-height: 1.45"><strong style="font-size: 15px">{t}</strong><br>{d}</span>{r}</li>'
    def over(p):
        red = f'{BTN}; border: 0; background: var(--stuck); color: var(--panel); --ko: var(--stuck)'
        rows = row(stopmark(14), "3 agents stop", "Nonlinear started them, so it can end them. What they wrote so far stays in their folders.", f(p, LEAD, "Weld", "Madder"), True) + row(p.ic("away", 19, MUT), "3 are asked to stop", "They run in the Claude app. Nonlinear tells them at their next step. To be sure, close them there.", f(p, "Merino", "Shetland", "Jacob")) + row(p.ic("pause", 19, MUT), "Nothing new starts", "No agent starts and none can claim an issue, until you say so.") + row(p.ic("check", 19, "color: var(--done)"), "Nothing is lost", "Everybody keeps their issue. The plan, the rooms and your answers stay as they are.")
        foot = f'<div style="display: flex; align-items: center; gap: 8px; padding: 13px 20px; border-top: 1px solid var(--line)"><button style="{QUIETER}">Cancel</button><span style="flex: 1"></span><button style="{SEC}">Let them finish their step first</button><a href="StopDone.dc.html" style="{red}">Stop everything now</a></div>'
        return veil(dialog("Stop everything?", 600, title("Stop everything?") + f'<ul style="{UL}; padding: 6px 20px 8px">{rows}</ul>' + foot), 150)
    return Shift(over=over)
QUIETER = f"{BTN}; border: 0; background: none; font-weight: 500; padding: 0 8px; {MUT}"

G = [
 [("RoomAll", "The room for everyone", RoomAll, False), ("RoomProject", "A project’s room, with a question for you", RoomProject, False), ("RoomIssue", "An issue’s room", RoomIssue, False), ("RoomTurn", "A message becomes something", lambda: RoomIssue(menu=True), False), ("RoomMake", "A message is saved as a fact", RoomMake, False), ("RoomMakes", "What a message can become", RoomMakes, False), ("RoomAllDark", "The room for everyone, dark", dark("RoomAll", "The room for everyone, dark"), False), ("RoomIssueSmall", "An issue’s room, smallest window", lambda: RoomIssue(True), True)],
 [("Shift", "Who is on shift, resting, out of plan", Shift, False), ("StopAll", "Before everything is stopped", StopAll, False), ("StopDone", "Everything is stopped", lambda: Shift(True), False)],
 [("LeadNone", "A project without an orchestrator", LeadNone, False), ("LeadSet", "Giving it a name, a face and a model", LeadSet, False), ("LeadChat", "The orchestrator’s chat", LeadChat, False), ("LeadMay", "What it may do by itself", LeadMay, False)],
 [("GoalPlan", "A plan that waits for your yes", GoalPlan, False), ("GoalRun", "The plan while it runs", GoalRun, False), ("GoalFailed", "Something failed three times", GoalFailed, False), ("GoalRests", "The orchestrator’s plan is used up", lambda: GoalRun(True), False), ("GoalDone", "All is proven: is the goal reached?", GoalDone, False), ("GoalRunDark", "The plan while it runs, dark", dark("GoalRun", "The plan while it runs, dark"), False), ("GoalPlanSmall", "A plan that waits for your yes, smallest window", lambda: GoalPlan(True), True)],
]
