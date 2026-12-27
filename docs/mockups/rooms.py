"""Rooms and the orchestrator (stages 5 and 6): where several agents talk, who is on shift, and one that leads others."""
import re
from kit import *
from accounts import LINK, crewhead, footer, title
from board import ISS, issue_link
from chats import CHATS, SMALL, UL, chat, edge, said, step, tabs, tool, write_
from daily import DOWN, dark, page, seg
from needs_you import HIDDEN
from screens import MUT, fchip
from setup import box, choice

LEAD = "Distaff"  # a sample name: the owner names the orchestrator, and there is none before that
CHATS["lead"] = ("crew", LEAD, "Opus 5.6", "Claude, account 2")
B = "font-weight: 600"

# ------------------------------------------------ What all of them share
def side(p, active, small=False, stopped=False):
    """The sidebar with Chats and Rooms, one below the other."""
    s = sidebar(p, active, small)
    chats_ = re.search(r'<a href="Chats\.dc\.html".*?</a>', sidebar(p, "", small, chats=1), re.S)[0]
    s = s.replace('<a href="Rooms.dc.html"', chats_ + '\n<a href="RoomAll.dc.html"')
    if small: s = re.sub(r'<a href="CrewWork\.dc\.html" style="[^"]*">(?:(?!</a>).)*?Shetland.*?</a>', "", s, count=1, flags=re.S)  # one line more above, so one less below
    if stopped: s = s.replace(">Working<", ">Stopped<").replace(">Stuck<", ">Stopped<").replace("color: var(--stuck); font-weight: 600", "color: var(--mut)")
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
    return f'<li style="position: relative; display: flex; gap: 12px; {look}">{p.av(n, size)}<div style="flex: 1; min-width: 0"><div style="display: flex; align-items: baseline; gap: 8px"><span style="font-weight: 700">{n}</span><span style="{SMALL}; {MUT}">{AV[n][0]}</span><span style="{SMALL}; {MUT}">{when}</span></div><p style="margin: 1px 0 0; max-width: 66ch; font-size: 15px; line-height: 1.5; text-wrap: pretty">{text}</p>{more}</div>{menu}</li>'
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
    pr = f'<a href="IssueStuck.dc.html" style="{SEC}">{p.st("stuck", 16)}Open NON-21</a>'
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

# ------------------------------------------------ Who is on shift
def bar(used, small=True):
    c = "var(--stuck)" if used >= 90 else "color-mix(in srgb, var(--mut) 70%, var(--panel))"
    return f'<span role="img" aria-label="{used} percent used" style="flex: 1; height: 7px; border-radius: 4px; background: var(--sel); overflow: hidden"><span style="display: block; width: {used}%; height: 100%; border-radius: 4px; background: {c}"></span></span>'
def Shift(stopped=False):
    p = Page()
    cols = "display: grid; grid-template-columns: 24% 32% 25% 19%; align-items: center"
    def r(n, now, c, on, until):
        return f'<li style="{cols}; min-height: 50px; padding: 0 14px; border-top: 1px solid var(--line)"><span style="display: flex; align-items: center; gap: 11px">{p.av(n, 32)}<span style="line-height: 1.3"><span style="font-size: 15px; font-weight: 700">{n}</span><br><span style="{SMALL}; {MUT}">{AV[n][0]}</span></span></span><span style="{f"color: var({c}); {B}" if c else ""}">{now}</span><span>{on}</span><span style="{SMALL}; {MUT}; text-align: right">{until}</span></li>'
    heads = f'<div style="{cols}; margin-bottom: -8px; padding: 0 14px; {SMALL}; {MUT}"><span>Agent</span><span>Right now</span><span>Runs on</span><span style="text-align: right">{"What to do" if stopped else "Last heard from"}</span></div>'
    def g(t, sub, *rows, mark=""): return f'<section><h2 style="display: flex; align-items: center; gap: 8px; margin: 0; padding: 0 14px 7px; font-size: 14px; font-weight: 700">{mark}{t} <span style="font-weight: 400; {MUT}">{sub}</span></h2><ul style="{UL}">{"".join(rows)}</ul></section>'
    app = "In the Claude app"
    if stopped:
        list_ = (g("Stopped, 3", "They keep their issues, and what they wrote is kept.",
            r(LEAD, "Was leading the move from Linear", "", "Started by Nonlinear", f'<button style="{LINK}">Start again</button>'), r("Weld", "Was at NON-21", "", "Started by Nonlinear", f'<button style="{LINK}">Start again</button>'), r("Madder", "Was checking NON-28", "", "Started by Nonlinear", f'<button style="{LINK}">Start again</button>'), mark=stopmark())
          + g("Told to stop, 3", "Nonlinear didn’t start these, so it can only ask.",
            r("Merino", "Stopped at its next step", "", app, "3:13 PM"), r("Jacob", "Waiting on you", "--ask", app, "Does nothing now"), r("Shetland", "Hasn’t looked yet", "--prog", app, "Close it there"), mark=p.ic("away", 17, MUT))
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
    stop = "" if stopped else f'<button style="{SEC}">{p.ic("pause", 16)}Pause new claims</button><a href="StopAll.dc.html" style="{SEC}">{stopmark()}Stop everything…</a>'
    head = crewhead("crew", f'<span style="display: flex; gap: 8px">{stop}<button style="{PRIM}">{p.ic("plus", 16)}Add an agent</button></span>')
    ban = f'<div role="status" style="flex: none; display: flex; align-items: center; gap: 13px; padding: 12px 18px; border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">{stopmark(14)}<span style="flex: 1; line-height: 1.45"><strong>You stopped everything at 3:12 PM.</strong><br>No agent starts and nobody can claim an issue, until you say so. This also holds when the Mac starts again.</span><button style="{SEC}">See what was open</button><button style="{PRIM}">{p.ic("start", 16)}Let them go on…</button></div>' if stopped else ""
    body = f'<div style="flex: 1; min-height: 0; display: flex"><section aria-label="Crew" style="flex: 1; min-width: 0; padding: 18px 10px; display: flex; flex-direction: column; gap: {18 if stopped else 20}px; overflow: hidden">{heads}{list_}</section>{right}</div>'
    return page("Everything is stopped" if stopped else "Who is on shift", p, side(p, "crew", stopped=stopped) + main(head + ban + body))

G = [
 [("RoomAll", "The room for everyone", RoomAll, False), ("RoomProject", "A project’s room, with a question for you", RoomProject, False), ("RoomIssue", "An issue’s room", RoomIssue, False), ("RoomTurn", "A message becomes something", lambda: RoomIssue(menu=True), False), ("RoomMake", "A message is saved as a fact", RoomMake, False), ("RoomAllDark", "The room for everyone, dark", dark("RoomAll", "The room for everyone, dark"), False), ("RoomIssueSmall", "An issue’s room, smallest window", lambda: RoomIssue(True), True)],
 [("Shift", "Who is on shift, resting, out of plan", Shift, False), ("StopDone", "Everything is stopped", lambda: Shift(True), False)],
]
