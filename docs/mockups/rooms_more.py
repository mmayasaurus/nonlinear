"""What the rooms and the crew still need (stage 5): writing @ and a name, how far each name got, two agents that go back and forth,
threads that are settled, an empty room; the talk between two agents; letters to an agent in another app; a plan that is nearly used up,
pausing, how much agents may talk with each other, taking back what one of them did; and the rooms on the phone."""
import re
from kit import *
import settings_list  # it brings the texts for the little i along, in their order
import chats
import issue
import needs_you
import phone
from accounts import footer, title
from accounts_more import CODEX, LINK, TWO, gauge, swap, thumb, used
from board import ISS, issue_link
from chats import SMALL, UL, tool
from canvas import SHETLAND
from daily import DOWN, answer, boardbody, page, switch, viewbar
from keys import rad
from needs_you import HIDDEN
from rooms import LEAD, P_, about_, at, day, go, issuetalk, msg, note, people, roomhead, roomlist, side, stopmark, talk, under, whole
from routing import B, atbox, card, column, flip, fold, intro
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
PAIRS = [("Merino", "Madder", "", "PairTalk"), ("Weld", "Shetland", "", "")]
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

# ------------------------------------------------ Two agents that go back and forth
A, Z = "Niddy", "Bobbin"
SIX = [(A, Z, "2:20 PM", "The 3 closed issues you brought over have the label “Old import”. We leave out labels that nobody uses."), (Z, A, "2:23 PM", "It is used, by those 3 issues. So it has to come along."),
       (A, Z, "2:27 PM", "Closed issues don’t count as used. Only open ones do."), (Z, A, "2:30 PM", "Then 3 issues lose a label, and NON-33 says that nothing gets lost."),
       (A, Z, "2:36 PM", "And NON-34 says that only labels in use come along."), (Z, A, "2:40 PM", "Both can’t be right. Which one counts?")]
assert len(SIX) == 6 and all(x[0] != y[0] for x, y in zip(SIX, SIX[1:])), "Three times back and forth are six messages, by turns."
CIRCLE = f"{A} and {Z} went back and forth 3 times"
WHY = "Nothing has changed on NON-34 in between. So Nonlinear doesn’t tell them about each other’s messages any more. What they write is kept."
def pressing(p): return f'<div style="display: flex; gap: 8px; margin-top: 13px"><button style="{PRIM}">{p.ic("comment", 16)}Say something</button><button style="{SEC}">Leave it</button></div>'
def labels(html):
    """The list has the room that this is about, in the place of another issue."""
    return swap(html, "NON-28, no internet", "NON-34, the labels")
def RoomCircles(mode="Light"):
    p = Page()
    stop = f'<li role="status" style="margin-top: 3px; padding: 15px 18px 16px; border: 1.5px solid var(--acc); border-radius: 11px; background: var(--card); --ko: var(--card)"><h2 style="margin: 0; display: flex; align-items: center; gap: 9px; font-size: 15px; font-weight: 700">{p.ic("rooms", 18, BLUE)}{CIRCLE}</h2><p style="margin: 5px 0 0; max-width: 62ch; line-height: 1.5; text-wrap: pretty">{WHY}</p>{pressing(p)}</li>'
    items = [msg(p, a, when, f"{at(b)} {t}") for a, b, when, t in SIX] + [stop]
    body = talking(p, items, "Write to everybody in this room", "A word from you, and they hear of each other again.", gap=15)
    head = roomhead(p, p.st("progress", 20), "NON-34, the labels", "2 agents, and you", f'<a style="{SEC}; box-sizing: border-box">{p.st("progress", 16)}Open NON-34</a>')
    right = people(p, ("In this room, 2", [(A, "Has NON-34"), (Z, "Has NON-33")]))
    return labels(room(p, CIRCLE, head, "28", body, right, mode=mode)).replace(p.st("review"), p.st("progress"), 1)
def RoomCirclesInbox():
    """The same in the Inbox. Nothing waits for an answer, so it stands here and not under "Waiting on you"."""
    kept = {}
    def other(p):
        row = needs_you.news(p, "moved", "Went back and forth 3 times", 0, "2:40 PM", on=True, said=f"{A} and {Z}, in the room of NON-34", to="RoomCirclesInbox.dc.html").replace(needs_you.newsmark(p, "moved"), p.ic("rooms", 17, "color: var(--prog)"))
        kept.update(row=row, old=sidebar(p, "inbox"), new=side(p, "inbox"))
        line = lambda a, b, when, t: f'<li style="display: flex; gap: 11px">{p.av(a, 26)}<div style="flex: 1; min-width: 0; line-height: 1.45"><span style="{B}">{a}</span> <span style="{SMALL}; {MUT}">{when}</span><br>{t}</div></li>'
        said = f'<ol aria-label="The last six messages" style="{UL}; max-width: 640px; box-sizing: border-box; padding: 15px 18px 16px; border-radius: 10px; background: var(--well); --ko: var(--well); display: flex; flex-direction: column; gap: 12px">{"".join(line(*x) for x in SIX)}</ol>'
        art = f'<article style="flex: 1; min-width: 0; box-sizing: border-box; padding: 34px 44px; display: flex; flex-direction: column; gap: 20px"><div style="display: flex; align-items: center; gap: 16px">{pair(p, A, Z, 48)}<div style="min-width: 0"><h2 style="margin: 0; font-size: 23px; line-height: 1.22; font-weight: 700">{CIRCLE}</h2><a style="{MUT}; text-decoration: underline">NON-34, {ISS[34][2]}</a></div></div><p style="margin: 0; max-width: 62ch; font-size: 15px; line-height: 1.55; text-wrap: pretty">{WHY}</p>{said}<div>{pressing(p).replace("margin-top: 13px", "margin-top: 0")}<p style="margin: 9px 0 0; {SMALL}; {MUT}">A word from you, and they hear of each other again.</p></div></article>'
        return "", art
    html = needs_you.Inbox(other=other).replace("<title>Inbox</title>", "<title>Inbox: two agents went back and forth</title>")
    html = swap(html, kept["old"], kept["new"])
    head = 'May need a look <span style="font-weight: 400">3</span></h3>'
    return swap(html, head, head.replace(">3<", ">4<") + kept["row"])

# ------------------------------------------------ Threads that are settled
def settledline(p, who, n, right, open_=False):
    turn = "transform: rotate(90deg); " if open_ else ""
    return f'<span style="flex: none; display: flex; {turn}{MUT}">{p.ic("chevron", 13)}</span><span style="flex: none; display: flex; color: var(--done)">{p.ic("check", 17)}</span><span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap"><span style="{B}">Settled by {who}</span><span style="{MUT}">, {n}</span></span>{right}'
def folded(p, who, n, about):
    return f'<li><button aria-expanded="false" style="display: flex; align-items: center; gap: 10px; width: 100%; min-height: 42px; box-sizing: border-box; padding: 0 14px; border: 0; border-radius: 9px; background: var(--well); --ko: var(--well); text-align: left">{settledline(p, who, n, f"<span style={chr(34)}{SMALL}; {MUT}{chr(34)}>{about}</span>")}</button></li>'
def unfolded(p, who, n, *said):
    head = f'<div style="display: flex; align-items: center; gap: 10px; min-height: 42px; padding: 0 14px">{settledline(p, who, n, link_("Open it again"), True)}</div>'
    return f'<li style="border-radius: 9px; background: var(--well); --ko: var(--well)">{head}<ol style="{UL}; padding: 7px 16px 17px 14px; display: flex; flex-direction: column; gap: 14px">{"".join(said)}</ol></li>'
def RoomSettled(mode="Light"):
    p = Page()
    again = note(p, "undo", "Merino had settled this. It is open again since Bobbin answered at 2:50 PM.", link_("Settle it"), c="--acc")
    items = [day("Today"),
             folded(p, "you", "3 answers", "“Do all 60 labels come along?”"),
             unfolded(p, "Shetland", "1 answer", msg(p, "Shetland", "2:18 PM", "I’m changing how a card looks, until about 4:00. Does somebody else have to change it too?", under(msg(p, "Madder", "2:24 PM", "Not from my side. NON-28 only reads it.", size=28)))),
             msg(p, "Merino", "2:31 PM", "When a claim has run out, the card shows for one hour who had it. Is that long enough?", under(msg(p, "Jacob", "2:35 PM", "Yes. After an hour nobody looks for it any more.", size=28), msg(p, "Bobbin", "2:50 PM", "Not at night. Then you only see it in the morning.", size=28)) + again),
             msg(p, "Bobbin", "2:52 PM", "NON-33 is half done. I only read from Linear, so I’m in nobody’s way.")]
    hide = f'<span style="flex: none; margin-right: 4px">{switch(False, "Hide settled")}</span>'
    body = talking(p, items, "Write to everybody who works here", "Everybody here reads it the next time they look. To reach one at its next step, write @ and the name.", gap=17)
    right = people(p, ("Works here, 6", [(LEAD, "Leads this project"), ("Merino", "Working on NON-14"), ("Shetland", "Working on NON-12"), ("Jacob", "Waiting on you", "--ask"), ("Madder", "Checking NON-28"), ("Bobbin", "Working on NON-33")]),
                   about=about_("Settled", f'<p style="{P_}">Nothing is left to do about it, so it is folded to one line. An answer opens it again.</p>'))
    return room(p, "Threads that are settled", roomhead(p, wave("--prog", 20), "Claims and status", "6 agents, and you", hide), PROJ[0][0], body, right, mode=mode)

# ------------------------------------------------ An empty room
def RoomEmpty():
    p = Page()
    none = f'<li style="align-self: center; margin: auto 0; width: 450px; max-width: 100%; text-align: center"><span style="display: flex; justify-content: center; margin-bottom: 11px">{p.ic("rooms", 38, BLUE)}</span><h2 style="margin: 0; font-size: 18px; font-weight: 700">Nobody has written here yet</h2><p style="margin: 6px 0 0; font-size: 15px; line-height: 1.55; text-wrap: pretty">This is the room of Phone app. Agents write here when they need help, or know something that others should know. So can you.</p></li>'
    body = talking(p, [none], "Write to everybody who works here", "Everybody here reads it the next time they look. To reach one at its next step, write @ and the name.")
    right = people(p, ("Works here, 1", [("Romney", "Working on NON-18")]), about=about_("What belongs here", f'<p style="{P_}">News and questions about Phone app. What has to be done becomes an issue.</p>'))
    return room(p, "An empty room", roomhead(p, wave("--rev", 20), "Phone app", "1 agent, and you"), "Phone app", body, right)

# ------------------------------------------------ Between two agents
TWO_ = [("Madder", "2:36 PM", "I’m checking NON-28. It uses the same table as you do on NON-14. Do you still change claims.rs?"),
        ("Merino", "2:38 PM", "Yes, until about 3:30. I only change how a claim is saved, not how it is read."),
        ("Madder", "2:42 PM", "Then I can go on, I only read it. Does your test with 200 claims leave anything behind?"),
        ("Merino", "2:43 PM", "No. It makes a database of its own and throws it away afterwards."),
        ("Madder", "2:49 PM", "One thing for you: with 200 at once, a single claim took 9 seconds. It’s in the log of my run.")]
def PairTalk(small=False, mode="Light"):
    p = Page()
    items = [day("Today")] + [msg(p, *x) for x in TWO_]
    body = talking(p, items, "Write to both", "Both hear it at their next step.", small=small, gap=15 if small else 19)
    tie = f'<a {issue_link(14)} style="display: flex; align-items: flex-start; gap: 9px; line-height: 1.4"><span style="display: flex; padding-top: 1px">{p.st("progress", 17)}</span><span><span style="{B}">NON-14</span><br>{ISS[14][2]}</span></a>'
    right = people(p, ("The two of them", [("Merino", "Working on NON-14"), ("Madder", "Checking NON-28")]), about=about_("They talk about", tie) + about_("Who can read this", f'<p style="{P_}">You, at any time. Other agents can’t.</p>'))
    return room(p, "Between two agents", roomhead(p, pair(p, "Merino", "Madder", 24), "Merino and Madder", "Only these two, and you"), "Merino", body, right, small, mode)
def PairIssue():
    """The same talk on the page of the issue, among what happened there."""
    p = Page()
    line = lambda who, when, t: f'<li style="display: flex; gap: 10px">{p.av(who, 22)}<span style="flex: 1; min-width: 0; line-height: 1.45"><span style="{B}">{who}</span> <span style="{SMALL}; {MUT}">{when}</span><br>{t}</span></li>'
    head = f'<div style="display: flex; align-items: center; gap: 10px; min-height: 40px"><span style="display: flex; transform: rotate(90deg); {MUT}">{p.ic("chevron", 13)}</span>{pair(p, "Merino", "Madder", 22)}<span style="flex: 1; min-width: 0"><span style="font-weight: 700">Merino and Madder talk about this</span> <span style="{SMALL}; {MUT}">5 messages</span></span><a href="PairTalk.dc.html" style="{SMALL}; {B}; {BLUE}">Open their talk</a></div>'
    talk_ = f'<li style="padding: 3px 15px 14px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{head}<ol style="{UL}; margin: 3px 0 0 23px; display: flex; flex-direction: column; gap: 11px">{"".join(line(*x) for x in TWO_)}</ol><p style="margin: 12px 0 0 23px; {SMALL}; {MUT}">You see this here. Other agents don’t.</p></li>'
    mine = issue.said(p, "Fred", "You", "2:44 PM", f"Good. Show me the 200 at once before you finish.{note(p, 'check', 'Merino read it at 2:45 PM.', c='--done')}")
    items = [issue.small_(p, LEAD, f"{LEAD} claimed it", "12:48 PM"), issue.small_(p, LEAD, f"{LEAD} let it go, and left a handoff", "1:05 PM"), issue.small_(p, "Fred", "You changed the priority from High to Urgent", "1:47 PM"),
             issue.small_(p, "Merino", "Merino claimed it", "2:35 PM"), issue.small_(p, "Merino", "Merino added the label “Database”", "2:36 PM"),
             issue.said(p, "Merino", "Merino", "2:38 PM", "The app can close halfway now, and the claim is still there."), mine, talk_]
    left = [issue.activity(p, items)]
    right = [issue.merino(p, False), issue.facts(p, False, when="December 18")]
    return page("Their talk on the page of the issue", p, side(p, "board") + main(issue.whole(p, issue.crumb(p, 14, ISS[14][2]), left, right, False, True)))

# ------------------------------------------------ Letters: to an agent that runs in another app
KEY = "shetland"
def letters(p, items, foot, line_, hint="Write to Shetland", running=False):
    """A chat of the approved kind. In a letter there is no model to choose, because the other app has that."""
    chats.CHATS[KEY] = ("crew", "Shetland", "", "")
    needs_you.WORK["Shetland"] = SHETLAND
    try:
        c = chats.chat(p, KEY, items, foot, line_, now=True, hint=hint)
        c = atbox(p, c, KEY, "Opus 5.6", "High") if running else re.sub(r'<button aria-haspopup="dialog" aria-expanded="\w+" aria-label="Tuning: .*?</button>', "", swap(c, chats.where(p, KEY), ""))
        states = {"wool": "writes", "weld": "asks"}
        row = chats.tabs(p, (KEY,), KEY, states=states, keys=("merino", KEY, "wool", "weld"))
        strip = needs_you.work(p, "Shetland", close=False)
    finally:
        del chats.CHATS[KEY], needs_you.WORK["Shetland"]
    strip = strip.replace("box-sizing: border-box; padding: 16px 16px 18px", "box-sizing: border-box; border-left: 1px solid var(--line); padding: 16px 16px 18px", 1)
    s = side(p, "chats")
    line = re.search(r'<a href="Chats\.dc\.html".*?</a>', s, re.S)[0]
    s = swap(s, line, line.replace('<a href="Chats.dc.html"', '<a href="Chats.dc.html" aria-current="page"').replace("font-weight: 500", "background: var(--sel); --ko: var(--sel); font-weight: 600", 1))
    return s + main(row + f'<div style="flex: 1; min-height: 0; display: flex">{c}{strip}</div>')
def runsin(p, t):
    return f'<div style="flex: none; display: flex; align-items: center; gap: 10px; min-height: 40px; box-sizing: border-box; padding: 6px 16px; border-bottom: 1px solid var(--line); background: var(--well); --ko: var(--well)">{p.ic("away", 17, MUT)}<span>{t}</span></div>'
def first(p):
    return [msg(p, "Fred", "1:40 PM", "Can a card also be moved with the keyboard?", note(p, "check", "Read at 1:52 PM.", c="--done")),
            msg(p, "Shetland", "1:53 PM", "Not yet. It isn’t hard, but it is more than NON-12 asks for. I’d make it an issue of its own."),
            msg(p, "Fred", "1:55 PM", "Good. Please file it.", note(p, "check", "Read at 2:01 PM.", c="--done")),
            msg(p, "Shetland", "2:02 PM", "Done. It’s NON-37, and nobody has it yet.")]
LAST = "When NON-12 is finished, please show me how it looks on a small window."
def Letters(mode="Light"):
    p = Page()
    items = [day("Today")] + first(p) + [msg(p, "Fred", "2:51 PM", LAST, note(p, "away", "Not told yet. Shetland hears it at its next step."))]
    return page("Letters to an agent in another app", p, letters(p, items, "It is kept here, and Shetland answers here.", runsin(p, f"<strong>Runs in the Claude app.</strong> It reads this when it next does something.")), mode=mode)
def LettersChat():
    """The same agent begins to run in a chat of ours. The letters stand above, and none of them is poured into the chat."""
    p = Page()
    before = f'<li style="display: flex; align-items: center; gap: 12px; {SMALL}; {MUT}"><span style="flex: 1; border-top: 1px solid var(--line)"></span>Before this chat<span style="flex: 1; border-top: 1px solid var(--line)"></span></li>'
    began = swap(before, "Before this chat", "Shetland runs here since 3:04 PM")
    old = first(p)[2:] + [msg(p, "Fred", "2:51 PM", LAST, note(p, "check", "Read at 3:05 PM.", c="--done"))]
    wrote = f'<li><a href="RoomHeard.dc.html" style="display: flex; align-items: center; gap: 9px; min-height: 34px; box-sizing: border-box; padding: 5px 12px; border-radius: 8px; background: var(--well); --ko: var(--well); {SMALL}">{p.ic("rooms", 15, MUT)}<span style="flex: 1; min-width: 0">Bobbin wrote to Shetland in Everyone</span><span style="{MUT}">3:06 PM</span><span style="display: flex; {MUT}">{p.ic("chevron", 12)}</span></a></li>'
    items = [before, *old, began, chats.said(p, "you", "Go on with NON-12, please."), chats.step(p, "docs", "Read 1 letter from before"), chats.said(p, "it", "I have it. On a small window the columns get narrow, so I’ll make a picture of that first. Then you can say whether it is wide enough."), wrote]
    c = letters(p, items, "Works in Claims and status. Asks before it runs something new.", chats.has(p, 12, "31", "6 of 6 checks passed").replace(p.st("progress", 16), p.st("review", 16)), running=True)
    return page("The letters turn into a chat", p, c)

# ------------------------------------------------ A plan that is nearly used up, and who could take over
NOWSTEP = "A little"
def who(p, small=False):
    """The approved page "Who is there". How much agents talk with each other uses plans, so it stands in sight and no longer in the folded line."""
    before, more, after = crew_who_body(p, small).rpartition(f'<div style="margin-top: {10 if small else 14}px; border: 1px solid var(--line)')
    assert more and "Talk between agents" in after, "Who is there has changed: look where its folded line is."
    ends = after[after.index("</button></div>") + len("</button></div>"):]
    line = f'<section aria-label="Talk between agents" style="margin-top: {10 if small else 14}px; display: flex; align-items: center; gap: 12px; padding: 9px 14px 9px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)"><span style="display: flex; {BLUE}">{p.ic("rooms", 19)}</span><h2 style="margin: 0; font-size: 15px; font-weight: 700">Talk between agents</h2><span style="flex: 1; min-width: 0"><span style="{B}">{NOWSTEP}</span> <span style="{MUT}">· It uses their plans</span></span><a href="AgentTalk.dc.html" style="{SEC}; flex: none">Change…</a></section>'
    return before + line + ends
def whobody(p, top_, small=False, change=lambda h: h):
    """The same, with something above the list."""
    html = change(who(p, small))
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
    foot = f'<p style="margin: 0; padding: 10px {14 if small else 18}px 11px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.5; {MUT}">Nothing moves by itself. Until Codex has room again, Weld hears only from you.</p>'
    return f'<section aria-label="{CODEX} is nearly used up" style="margin-bottom: {14 if small else 34}px; border: 1px solid var(--line); border-radius: 11px; background: var(--card); --ko: var(--card)">{head}<div style="padding: {pad}; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 14px">{inside}{b}</div>{foot}</section>'
def CrewNearly(small=False, mode="Light"):
    p = Page()
    return page("A plan that is nearly used up, and who could take over", p, settings_frame(p, "crew", "who", "Who is there", whobody(p, nearly(p, small), small, free), right=acts(p, small), small=small, main_thumb=(56, 330) if small else (72, 610)), small, mode=mode)

# ------------------------------------------------ Pausing
UNTIL = [("For 1 hour", "Until 3:55 PM"), ("Until this evening", "6:00 PM"), ("Until tomorrow morning", "9:00 AM"), ("Until a time of my own", ""), ("Until I say “Go on”", "")]
WHOSE = "Whoever has an issue keeps it, works on, and hears messages as before."
def PauseNew(small=False):
    p = Page()
    lab = lambda t: f'<h3 style="margin: 0 0 8px; font-size: 14px; font-weight: 700">{t}</h3>'
    what = f'<div>{lab("What do you want to pause?")}{rad(p, "What do you want to pause?", "A project", "Everybody", "A team", "A project", "An account", "One agent", pad=13)}{chats.picked(p, "Claims and status", wave("--prog", 16)).replace("margin-top: 5px", "margin-top: 9px")}</div>'
    def one(i, t, when):
        on = i == 1
        own = f'<span style="{SMALL}; {MUT}">{when}</span>'
        return f'<li role="radio" aria-checked="{"true" if on else "false"}" tabindex="{0 if on else -1}" style="display: flex; align-items: center; gap: 11px; min-height: {38 if small else 42}px; padding: 0 14px; {"border-top: 1px solid var(--line); " if i else ""}{"background: var(--soft); --ko: var(--soft)" if on else ""}">{chats.ring(on).replace("margin-top: 1px; ", "")}<span style="flex: 1; {B if on else ""}">{t}</span>{own}</li>'
    until = f'<div>{lab("How long?")}<ul role="radiogroup" aria-label="How long?" style="{UL}; border: 1px solid var(--line); border-radius: 10px; overflow: hidden">{"".join(one(i, *u) for i, u in enumerate(UNTIL))}</ul></div>'
    body = f'<div style="padding: {13 if small else 17}px 20px {15 if small else 20}px; display: flex; flex-direction: column; gap: {14 if small else 19}px">{what}{until}<p style="margin: 0; line-height: 1.5; text-wrap: pretty"><strong>Nobody takes a new issue there.</strong> {WHOSE}</p></div>'
    d = dialog("Pause new work", 540, title("Pause new work") + body + footer("You can go on at any time.", "Cancel", f'<button style="{PRIM}">{p.ic("pause", 15)}Pause until 6:00 PM</button>'))
    return page("Pausing new work", p, settings_frame(p, "crew", "who", "Who is there", who(p, small), right=acts(p, small), small=small) + veil(d, 40 if small else 120), small)
def PausedCrew():
    """What is paused, on top of "Who is there"."""
    p = Page()
    def one(i, lead, t, until, by):
        return f'<li style="display: flex; align-items: center; gap: 13px; min-height: 54px; padding: 0 12px 0 16px; {"border-top: 1px solid var(--line)" if i else ""}"><span style="flex: none; width: 30px; display: flex; justify-content: center">{lead}</span><span style="flex: 1; min-width: 0; line-height: 1.4"><span style="font-size: 15px; {B}">{t}</span><br><span style="{SMALL}; {MUT}">{by}</span></span><span style="{B}">{until}</span><button style="{SEC}; margin-left: 9px">Go on</button></li>'
    rows = one(0, wave("--prog", 20), "Claims and status", "Until 6:00 PM", "You paused it at 2:55 PM") + one(1, p.av("Romney", 30), "Romney", "Until you say “Go on”", "You paused it yesterday")
    top_ = f'<section aria-label="Paused" style="margin-bottom: 24px"><h2 style="display: flex; align-items: center; gap: 7px; margin: 0 0 7px; font-size: 14px; font-weight: 700">{p.ic("pause", 16, BLUE)}Paused, 2 <span style="font-weight: 400; {SMALL}; {MUT}">Nobody takes a new issue there. Whoever has one works on.</span></h2>{card([rows], "Paused")}</section>'
    change = lambda h: h.replace("Nothing to do", "Paused, takes nothing new")
    return page("What is paused", p, settings_frame(p, "crew", "who", "Who is there", whobody(p, top_, change=change), right=acts(p), main_thumb=(72, 690)))
def PausedBoard(small=False, mode="Light"):
    p = Page()
    more = "" if small else " Whoever has one works on."
    ban = f'<div role="status" style="flex: none; display: flex; align-items: center; gap: 13px; padding: {8 if small else 11}px 18px; border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">{p.ic("pause", 19, BLUE)}<span style="flex: 1; min-width: 0; line-height: 1.45"><strong>Paused until 6:00 PM.</strong> Nobody takes a new issue here.{more}</span><button style="{SEC}">Another time…</button><button style="{PRIM}">Go on</button></div>'
    return page("A board while its project is paused", p, side(p, "board", small) + main(projhead(p, "issues", small) + ban + viewbar(p, "board") + boardbody(p, small)), small, mode=mode)

# ------------------------------------------------ How much agents may talk with each other
STEPS = [("Off", "An agent hears only from you. What others write waits until it looks."),
         ("A little", "Up to 6 times an hour. After 3 times back and forth, two agents decide or ask you."),
         ("More", "Up to 20 times an hour, and 6 times back and forth."),
         ("As much as they like", "Nothing is held back. Two agents can use up a plan this way.")]
NUMBERS = [("Hears from other agents at most", "6 times an hour"), ("Two agents back and forth at most", "3 times"), ("Names in one message at most", "3"), ("Longest message of an agent", "2,000 letters"),
           ("Hears only you once its plan is", "90% used"), ("Reminds an agent of a message of yours", "Once, after 10 minutes"), ("A resting agent counts as out of plan after", "6 hours")]
def AgentTalk(small=False, more=False, mode="Light"):
    p = Page()
    def step(i, t, d):
        on = t == NOWSTEP
        return f'<li role="radio" aria-checked="{"true" if on else "false"}" tabindex="{0 if on else -1}" style="display: flex; align-items: flex-start; gap: 12px; padding: {9 if small else 12}px 16px {10 if small else 13}px; {"border-top: 1px solid var(--line); " if i else ""}{"background: var(--soft); --ko: var(--soft)" if on else ""}">{chats.ring(on).replace("margin-top: 1px", "margin-top: 2px")}<span style="flex: 1; min-width: 0; line-height: 1.45"><span style="font-size: 15px; {B}">{t}</span><br><span style="{"" if on else MUT}">{d}</span></span></li>'
    four = f'<ul role="radiogroup" aria-label="How much they may talk" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{"".join(step(i, *x) for i, x in enumerate(STEPS))}</ul>'
    every = f'<div style="display: flex; align-items: center; gap: 14px; margin-top: 12px; padding: {9 if small else 12}px 12px {10 if small else 13}px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)"><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="font-size: 15px; {B}">Agents may write to everybody at once</span><br><span style="{MUT}">One such message uses the plan of everybody who is at work.</span></span>{flip(False, "Agents may write to everybody at once")}</div>'
    pick = lambda name, v, on=False: f'<button aria-haspopup="listbox" aria-expanded="{"true" if on else "false"}" aria-label="{name}: {v}. Change" style="flex: none; display: flex; align-items: center; justify-content: space-between; gap: 7px; width: 212px; height: 30px; padding: 0 9px 0 11px; border: 1px solid {"var(--acc)" if on else "var(--line)"}; border-radius: 7px; background: var(--card); {SMALL}; font-weight: 500; white-space: nowrap">{v}{DOWN(p, 11)}</button>'
    opts = ["3 times an hour", "6 times an hour", "20 times an hour", "Another number…", "No limit"]
    menu = f'<div role="listbox" aria-label="{NUMBERS[0][0]}" style="{POP}; position: absolute; z-index: 5; right: 232px; top: 5px; width: 206px">{"".join(menuline("", t, p.ic("check", 15, BLUE) if i == 1 else "", i == 1) for i, t in enumerate(opts))}</div>'
    rows = "".join(f'<li style="position: relative; display: flex; align-items: center; gap: 12px; min-height: 43px; padding: 0 12px 0 39px; border-top: 1px solid var(--line)"><span style="flex: 1; min-width: 0">{t}</span>{pick(t, v, i == 0)}{menu if i == 0 else ""}</li>' for i, (t, v) in enumerate(NUMBERS)) if more else ""
    line = fold(p, "More options", len(NUMBERS), "The numbers behind it. Each can be your own, or have no limit.", open_=more)
    folded_ = f'<div style="margin-top: 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{line}<ul style="{UL}">{rows}</ul></div>'
    heard = [("Merino", 4, 4), ("Shetland", 1, 1), ("Weld", 6, 5), ("Madder", 3, 3), ("Jacob", 2, 1), ("Bobbin", 5, 5)]
    cell = lambda i, n, a, b: f'<li style="display: flex; align-items: center; gap: 10px; min-height: 38px; {"border-top: 1px solid var(--line)" if i > 1 else ""}">{p.av(n, 24)}<span style="flex: 1; {B}">{n}</span><span style="{SMALL}; {MUT}">Told {a} times, read {b}</span></li>'.replace("Told 1 times, read 1", "Told once, read it")
    today = "" if small or more else f'<section style="margin-top: 26px"><h2 style="margin: 0 0 7px; font-size: 15px; font-weight: 700">Today <span style="font-weight: 400; {SMALL}; {MUT}">How often each was told of others’ messages.</span></h2><ul style="{UL}; display: grid; grid-template-columns: 1fr 1fr; column-gap: 34px; padding: 3px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{"".join(cell(i, *h) for i, h in enumerate(heard))}</ul><p style="margin: 8px 2px 0; {SMALL}; {MUT}">No program says how much of a plan that took.</p></section>'
    says_ = "Each message makes the other agent read its whole conversation again, and that uses its plan. Your own messages always get through."
    inner = intro(says_, small) + four + every + folded_ + today
    way = f'<a href="CrewWays.dc.html" style="font-size: {16 if small else 17}px; {MUT}; white-space: nowrap">Who is there</a><span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span><h1 '
    html = settings_frame(p, "crew", "who", "Talk between agents", column(inner, small, wide=692 if small else 780, pad=22), small=small)
    return page("Talk between agents", p, html.replace("<h1 ", way, 1), small, mode=mode)

# ------------------------------------------------ Taking back what one agent did since a time
def CrewWays():
    """Where one finds it: the menu of an agent on "Who is there"."""
    p = Page()
    rule = '<div style="margin: 3px 3px; border-top: 1px solid var(--line)"></div>'
    i = lambda ic, t, on=False: menuline(p.ic(ic, 17, MUT), t, on=on)
    menu = f'<div role="menu" aria-label="Merino" style="{POP}; position: absolute; z-index: 2; right: 166px; top: 232px; width: 236px">{i("write", "Change it")}{i("send", "Show how to sign on")}{rule}{i("pause", "Pause…")}{i("undo", "Take back since…", True)}{rule}{i("moon", "Retire…")}</div>'
    dots = f'<span role="button" tabindex="0" aria-label="More about Merino" aria-expanded="true" style="display: inline-grid; place-items: center; width: 30px; height: 30px; border-radius: 7px; background: var(--sel); --ko: var(--sel); vertical-align: middle">{p.ic("more", 18)}</span>'
    return page("Who is there, with the menu of an agent", p, settings_frame(p, "crew", "who", "Who is there", swap(who(p), "20 sec ago", dots), right=acts(p)) + menu)
def TakeBack(small=False, mode="Light"):
    p = Page()
    arrow = f'<span style="display: flex; {MUT}">{p.ic("chevron", 12)}</span>'
    h = 34 if small else 38
    val = lambda a, b: f'<span style="flex: none; width: {210 if small else 262}px; display: flex; align-items: center; gap: 7px"><span style="{MUT}">{a}</span>{arrow}<span style="{B}">{b}</span></span>'
    row = lambda i, n, what, right, when: f'<li style="display: flex; align-items: center; gap: 12px; min-height: {h}px; padding: 0 15px; {"border-top: 1px solid var(--line)" if i else ""}"><span style="flex: none; width: 52px; {MUT}">{n}</span><span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{what}</span>{right}<span style="flex: none; width: 58px; text-align: right; {SMALL}; {MUT}">{when}</span></li>'
    lab = lambda t, sub: f'<h3 style="margin: 0 0 6px; font-size: 14px; font-weight: 700">{t} <span style="font-weight: 400; {SMALL}; {MUT}">{sub}</span></h3>'
    pr = lambda n: f'<span style="display: inline-flex; align-items: center; gap: 5px">{p.pri(n.lower(), 15)}{n}</span>'
    back_ = [("NON-14", "One sentence in the description", val("Added", "Out again"), "2:41 PM"), ("NON-14", "The label “Database”", val("Added", "Off again"), "2:36 PM"), ("NON-35", "The day it is due", val("December 21", "December 23"), "2:22 PM"), ("NON-17", "The priority", val(pr("Medium"), pr("High")), "2:19 PM"), ("NON-39", "Try 200 claims on a slow disk", val("Filed", "In the trash"), "2:08 PM")]
    n_ = len(back_)
    goes = f'<section>{lab(f"Goes back, {n_}", "As it is now, and as it will be")}{card([row(i, *x) for i, x in enumerate(back_)], "Goes back")}</section>'
    two_ = rad(p, "The priority of NON-14", "Keep Medium", "Keep Medium", "Put back Urgent", pad=12)
    since = f'<section>{lab("Somebody has changed it since, 1", "You choose")}<div style="display: flex; align-items: center; gap: 12px; min-height: {h + 12}px; padding: 0 9px 0 15px; border: 1px solid var(--line); border-radius: 10px"><span style="flex: none; width: 52px; {MUT}">NON-14</span><span style="flex: 1; min-width: 0; line-height: 1.4">The priority<br><span style="{SMALL}; {MUT}">Merino set High. You set Medium at 2:50 PM.</span></span>{two_}</div></section>'
    stay = [("NON-14", "Merino claimed it"), ("NON-14", "2 lines of “Done means” were shown to work"), ("NON-28", "Merino answered a question of Madder’s")]
    cant = f'<section>{lab(f"Stays as it is, {len(stay)}", "Others went on from there")}<ul style="{UL}; display: flex; flex-direction: column; gap: {3 if small else 5}px; padding: 0 15px">{"".join(f"<li style={chr(34)}display: flex; gap: 12px; {MUT}{chr(34)}><span style={chr(34)}flex: none; width: 52px{chr(34)}>{n}</span><span>{t}</span></li>" for n, t in stay)}</ul></section>'
    when = f'<div style="display: flex; align-items: center; gap: 12px">{p.av("Merino", 36)}<span style="font-size: 15px">What Merino changed since</span><button aria-haspopup="listbox" style="{SEC}; font-weight: 600">{p.ic("away", 16, MUT)}Today, 2:00 PM{DOWN(p, 12)}</button></div>'
    body = f'<div style="padding: {10 if small else 15}px 20px {13 if small else 19}px; display: flex; flex-direction: column; gap: {12 if small else 19}px">{when}{goes}{since}{cant}</div>'
    d = dialog("Take back what Merino did", 720, title("Take back what Merino did") + body + footer("<strong>Nothing is changed yet.</strong> Afterwards one Undo puts all of it back.", "Cancel", f'<button style="{PRIM}">{p.ic("undo", 16)}Take back {n_} changes</button>'))
    return page("Taking back what one agent did since a time", p, settings_frame(p, "crew", "who", "Who is there", who(p, small), right=acts(p, small), small=small) + veil(d, 14 if small else 104), small, mode=mode)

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
def PhoneInboxRooms():
    """The approved Inbox, with the switch right below its name."""
    html = phone.PhoneInbox()
    return swap(html, "</header>", "</header>" + two("Inbox"))
def PhoneRooms(mode="Light"):
    p = Page()
    def r(lead, name, sub, when, n="", to=""):
        count = f'<span style="flex: none; min-width: 22px; box-sizing: border-box; padding: 0 6px; border-radius: 11px; background: var(--acc); color: var(--onacc); font-size: 14px; line-height: 22px; font-weight: 700; text-align: center">{n}</span>' if n else ""
        return f'<a {phone.to(to) if to else ""} style="display: flex; align-items: center; gap: 13px; min-height: 56px; box-sizing: border-box; padding: 5px {phone.PAD}px 6px; border-top: 1px solid var(--line)"><span style="flex: none; width: 34px; display: flex; justify-content: center">{lead}</span><span style="flex: 1; min-width: 0; line-height: 1.3"><span style="display: flex; justify-content: space-between; gap: 10px"><span style="font-size: 17px; font-weight: {700 if n else 500}">{name}</span><span style="flex: none; font-size: 15px; {MUT}">{when}</span></span><span style="display: flex; align-items: center; gap: 8px; font-size: 15px; {MUT}"><span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{sub}</span>{count}</span></span></a>'
    h = lambda t: phone.group(t, "")
    rows = (r(p.ic("rooms", 25, MUT), "Everyone", "Jacob: NON-15 has its picture now", "2:54 PM", 2).replace("border-top: 1px solid var(--line)", "")
            + h("Projects") + r(wave("--prog", 24), "Claims and status", "Bobbin: NON-33 is half done", "2:52 PM", 1) + r(wave("--rev", 24), "Phone app", "Nobody has written here yet", "")
            + h("Issues") + r(p.st("stuck", 25), "NON-21, the import", "Weld: It gets past the first page now", "2:51 PM", 2, "PhoneRoomOne") + r(p.st("progress", 25), "NON-14, double claims", "Merino: The app can close halfway now", "2:38 PM")
            + h("Between two agents") + r(pair(p, "Merino", "Madder", 17), "Merino, Madder", "Madder: One thing for you", "2:49 PM"))
    check = f'<button aria-label="Mark all as read" style="{phone.ROUND}; {BLUE}">{p.ic("check", 25)}</button>'
    return phone.screen("the rooms", p, phone.head(p, "Inbox", check) + two("Rooms") + phone.goes_on(rows, "0") + phone.tabs(p, "inbox"), mode == "Dark", time="2:55")
def PhoneRoomOne(mode="Light"):
    p = Page()
    line = lambda ic, c, t: f'<span style="display: flex; align-items: center; justify-content: flex-end; gap: 6px"><span style="display: flex; color: var({c})">{p.ic(ic, 17)}</span>{t}</span>'
    items = ptalk(psaid(p, "Weld", "2:43 PM", "I counted rows. Trying the marker now."), psaid(p, "Merino", "2:46 PM", f'{at("Weld")} When it works, count both sides and add that as proof.'),
                  pyou("Well spotted, Niddy. Weld, go on. No need to hand it over.", "2:47 PM"), psaid(p, "Weld", "2:51 PM", "It gets past the first page now. 212 of 264 issues are here."),
                  pyou("@Weld @Bobbin Count the closed ones, too.", f'{line("check", "--done", "Weld read it at 2:54 PM")}{line("away", "--mut", "Bobbin hears it at 4:10 PM")}'))
    body = rback(p, "NON-21, the import", "4 agents, and you") + phone.goes_on(items, f"12px {phone.PAD}px 12px") + phone.low(phone.words(p, "roomtalk", "Write to everybody here"), True, "10px 16px 32px")
    return phone.screen("a room", p, body, mode == "Dark", time="2:55")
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
 [("RoomName", "Writing @ and choosing a name", RoomName, False), ("RoomHeard", "How far each name got with a message", RoomHeard, False), ("RoomCircles", "Two agents went back and forth 3 times", RoomCircles, False), ("RoomCirclesInbox", "The same in the Inbox", RoomCirclesInbox, False),
  ("RoomSettled", "A thread that is settled, folded and open", RoomSettled, False), ("RoomEmpty", "An empty room", RoomEmpty, False), ("RoomHeardDark", "How far each name got, dark", lambda: RoomHeard(mode="Dark"), False), ("RoomCirclesDark", "Two agents went back and forth, dark", lambda: RoomCircles("Dark"), False), ("RoomNameSmall", "Writing @ and choosing a name, smallest window", lambda: RoomName(True), True), ("RoomHeardSmall", "How far each name got, smallest window", lambda: RoomHeard(True), True)],
 [("PairTalk", "Between two agents: the list and their talk", PairTalk, False), ("PairIssue", "Their talk on the page of the issue", PairIssue, False), ("PairTalkSmall", "Between two agents, smallest window", lambda: PairTalk(True), True)],
 [("Letters", "Letters to an agent in another app", Letters, False), ("LettersChat", "The same agent begins to run in a chat", LettersChat, False), ("LettersDark", "Letters, dark", lambda: Letters("Dark"), False)],
 [("CrewNearly", "A plan that is nearly used up, and who could take over", CrewNearly, False), ("PauseNew", "Pausing new work", PauseNew, False), ("PausedCrew", "What is paused", PausedCrew, False), ("PausedBoard", "A board while its project is paused", PausedBoard, False),
  ("CrewNearlyDark", "A plan that is nearly used up, dark", lambda: CrewNearly(mode="Dark"), False), ("PausedBoardDark", "A paused board, dark", lambda: PausedBoard(mode="Dark"), False), ("CrewNearlySmall", "A plan that is nearly used up, smallest window", lambda: CrewNearly(True), True), ("PauseNewSmall", "Pausing new work, smallest window", lambda: PauseNew(True), True), ("PausedBoardSmall", "A paused board, smallest window", lambda: PausedBoard(True), True)],
 [("AgentTalk", "Talk between agents", AgentTalk, False), ("AgentTalkMore", "Talk between agents, with the numbers open", lambda: AgentTalk(more=True), False), ("CrewWays", "Who is there, with the menu of an agent", CrewWays, False), ("TakeBack", "Before anything is taken back", TakeBack, False), ("TakeBackDark", "Before anything is taken back, dark", lambda: TakeBack(mode="Dark"), False), ("AgentTalkSmall", "Talk between agents, smallest window", lambda: AgentTalk(True), True), ("TakeBackSmall", "Before anything is taken back, smallest window", lambda: TakeBack(True), True)],
]
RO = [[(name, title_, newest(draw), small) for name, title_, draw, small in r] for r in RO]
ROP = [[("PhoneInboxRooms", "Inbox, with the switch to the rooms", PhoneInboxRooms, phone.SIZE), ("PhoneRooms", "The rooms, inside the tab Inbox", PhoneRooms, phone.SIZE), ("PhoneRoomOne", "One room", PhoneRoomOne, phone.SIZE), ("PhoneRoomAt", "Writing in a room, with a name", PhoneRoomAt, phone.SIZE),
        ("PhoneRoomsDark", "The rooms, dark", lambda: PhoneRooms("Dark"), phone.SIZE), ("PhoneRoomOneDark", "One room, dark", lambda: PhoneRoomOne("Dark"), phone.SIZE)]]
