"""What was still missing of the orchestrator (stage 6): its chat as a panel beside any page of its project, what it changed
with an undo for each change, a button that it offers beside a question of its own, notes that become issues, and a goal
while it is written."""
import rooms
from kit import *
from accounts_more import swap
from board import ISS, issue_link
from chats import SMALL, UL, chat, tool
from daily import CARET, boardbody, fcard, page
from issue import TEXT, crumb, facts, files, means, merino, subs, ties, top_, whole
from needs_you import pull
from rooms import B, GOAL, LEAD, asks, goalhead, head_, planpage, said, side
from routing import MODEL, beside, fold, leadlook, modelbutton
from screens import MUT

HERE = "Claims and status"  # the project that every page here is about
WIDE = 396  # as wide as the approved panel beside the plan

# ------------------------------------------------ The panel
def narrow(c, hint, tune=""):
    """In a narrow panel the words get a line of their own, and what belongs to them stands below: the model, a file, send."""
    c = swap(c, "gap: 8px; min-height: 44px; box-sizing: border-box; padding: 5px 5px 5px 13px", "flex-wrap: wrap; gap: 7px 8px; box-sizing: border-box; padding: 11px 6px 6px 8px")
    one = f'<span style="flex: 1; min-width: 0; {MUT}">{hint}</span>'
    line = one if one in c else '<span style="flex: 1; min-width: 0">'
    c = swap(c, line, line.replace("flex: 1; min-width: 0", "box-sizing: border-box; flex: 1 0 100%; padding: 0 6px; font-size: 15px; line-height: 1.45"))
    clip = '<button aria-label="Add a file" title="Add a file" style="flex: none;'
    return swap(c, clip, tune + clip.replace("flex: none;", "flex: none; margin-left: auto;"))
def panel(p, items, foot, text=""):
    """The orchestrator's chat beside a page that isn't the plan. It is the same chat as on the page Chats."""
    hint = f"Write to {LEAD}"
    c = leadlook(p, chat(p, "lead", items, foot, hint=hint, text=text))
    c = narrow(c, hint)
    c = swap(c, f'font-weight: 700">{LEAD}</h2>', f'font-weight: 700">{LEAD}</h2><span style="{SMALL}; white-space: nowrap; {MUT}">leads {HERE}</span>')
    c = c.replace("Fill the page", "Open in Chats").replace("Put away, it stays in the tabs", "Close the panel")
    return f'<aside aria-label="{LEAD}" style="flex: 0 0 {WIDE}px; min-height: 0; box-sizing: border-box; border-left: 1px solid var(--line); display: flex">{c}</aside>'
def planchat(p, items, foot):
    """The approved panel beside the plan. The model has moved from its head down to the text box."""
    c = rooms.leadpanel(p, items, foot=foot)
    c = swap(c, f'<span style="{SMALL}; {MUT}">Opus 5.6</span>', "")
    return narrow(c, f"Write to {LEAD}", modelbutton(p, *MODEL[LEAD]))
def beside_page(head, left, right):
    return main(head + f'<div style="flex: 1; min-height: 0; display: flex"><div style="flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column">{left}</div>{right}</div>')

# ------------------------------------------------ What stands in it
def num(p, n, st=""):
    """The number of an issue, with the mark of its real status beside it."""
    return f'<a {issue_link(n)} style="white-space: nowrap; font-weight: 600"><span style="display: inline-flex; vertical-align: -3px; margin-right: 5px">{p.st(st or ISS[n][0], 16)}</span>NON-{n}</a>'
def live(p, *rows):
    """The issues that it speaks of, as they are now. (number, who has it, state, color)"""
    def row(i, n, who, t, c):
        return f'<li style="display: flex; gap: 10px; padding: 9px 13px 10px; line-height: 1.4; {"border-top: 1px solid var(--line)" if i else ""}"><span style="display: flex; padding-top: 2px">{p.st("stuck" if c == "--stuck" else ISS[n][0], 16)}</span><a {issue_link(n)} style="flex: 1; min-width: 0; font-size: 14px"><span style="{B}">{ISS[n][2]}</span><span style="display: flex; gap: 10px; {SMALL}"><span style="flex: 1; {MUT}">NON-{n}, {who}</span><span style="color: var({c}); {"" if c == "--mut" else B}">{t}</span></span></a></li>'
    return f'<ul style="{UL}; margin-top: 9px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{"".join(row(i, *r) for i, r in enumerate(rows))}</ul>'
def changed(p, what, when, *rows):
    """What it really changed. Nonlinear writes this from the history, not the orchestrator. (what was, whether it was taken back)"""
    def row(t, back):
        end = f'<span style="flex: none; margin-right: 6px; {SMALL}; {MUT}">Taken back</span>' if back else f'<button style="{SEC}; flex: none; height: 28px; padding: 0 10px; {SMALL}">{p.ic("undo", 14)}Undo</button>'
        return f'<li style="display: flex; align-items: center; gap: 10px; min-height: 42px; box-sizing: border-box; padding: 5px 7px 5px 13px; border-top: 1px solid var(--line)"><span style="flex: 1; min-width: 0; line-height: 1.4; {MUT if back else ""}">{t}</span>{end}</li>'
    return f'<li><section aria-label="What {LEAD} changed" style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden"><h3 style="display: flex; align-items: center; gap: 8px; min-height: 38px; margin: 0; padding: 0 13px; background: var(--well); --ko: var(--well); font-size: 14px; font-weight: 600"><span style="flex: 1">Changed {what}</span><span style="{SMALL}; font-weight: 400; {MUT}">{when}</span></h3><ul style="{UL}">{"".join(row(*r) for r in rows)}</ul></section></li>'
def was(name, before, now): return f'{name} from <span style="white-space: nowrap; {B}">{before}</span> to <span style="white-space: nowrap; {B}">{now}</span>'
def level(p, key, t): return f'<span style="display: inline-flex; vertical-align: -2px; margin-right: 4px">{p.pri(key, 14)}</span>{t}'

# ------------------------------------------------ 1. Beside the board
def LeadBoard():
    """It moved NON-23 up, and the card is where it says. You have taken one of its three changes back."""
    p = Page()
    body = boardbody(p, True)
    first, second = fcard(p, 17, True), fcard(p, 23, True)
    lit = swap(second, "border: 1px solid var(--line)", "border: 1px solid var(--acc)").replace(p.pri("medium"), p.pri("high"))
    body = swap(swap(swap(body, first, "[first]"), second, first), "[first]", lit)
    items = [said(p, "you", "What is NON-35 waiting for?"),
        said(p, "it", "Three issues. The import holds it up the most, because Weld is stuck.", more=live(p, (21, "Weld", "Stuck, 25 min", "--stuck"), (34, "Niddy", "Quiet for 2 hr", "--prog"), (14, "Merino", "Working, 12 min", "--mut"))),
        said(p, "you", "The checks on the card matter more to me. Move that one up."),
        said(p, "it", "It’s the first one in To do now. I also made Madder its owner, because Madder knows pull requests."),
        changed(p, num(p, 23), "2:46 PM", (was("Priority", level(p, "medium", "Medium"), level(p, "high", "High")), False), (was("Place in To do", "2", "1"), False), (was("Owner", "nobody", "Madder"), True))]
    head = swap(head_(p, "issues"), p.av(LEAD, 24), f'<button aria-expanded="true" aria-label="{LEAD}, close the panel" title="{LEAD} leads this project" style="display: flex; padding: 0; border: 0; border-radius: 8px; background: none; box-shadow: 0 0 0 2px var(--panel), 0 0 0 4px var(--acc)">{p.av(LEAD, 24)}</button><span style="width: 3px"></span>')
    left = viewbar(p, "board") + body
    return page("The orchestrator beside the board", p, side(p, "board") + beside_page(head, left, panel(p, items, "It can change issues, but it starts nobody.")))

# ------------------------------------------------ 2. Beside an issue
def LeadIssue():
    """“Ask about this” puts the number into the line. An older answer says from when it is, and the issue beside it is as it is now."""
    p = Page()
    n14 = f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 8px 0 6px; border-radius: 6px; background: var(--soft); --ko: var(--soft); font-size: 14px; {B}">{p.st("progress", 15)}NON-14</span>'
    old = f'<p style="display: flex; gap: 7px; margin: 8px 0 0; {SMALL}; line-height: 1.45; {MUT}">{p.ic("away", 15, "margin-top: 2px")}<span>Said at 2:31 PM. The line above shows how it is now.</span></p>'
    items = [said(p, "you", "What has to be done before the holidays?"),
        said(p, "it", "The import first. Weld is nearly through with it.", more=live(p, (21, "Weld", "Stuck, 9 min", "--stuck")) + old),
        said(p, "you", f'{num(p, 14)} What is still missing here?'),
        said(p, "it", "One line of “Done means”: 200 claims at once. Merino is building the test for it. Then another agent checks all of it.", more=live(p, (14, "Merino", "Working, 12 min", "--mut")))]
    ask = f'<button aria-expanded="true" style="{BTN}; border: 0; background: var(--sel); --ko: var(--sel)">{p.ic("comment", 16)}Ask about this</button>'
    head = swap(crumb(p, 14), '<span style="position: relative; margin-left: auto">', f'<span style="margin-left: auto">{ask}</span><span style="position: relative">')
    left = whole(p, "", [top_(p, True, 14, text=TEXT), means(p, True), subs(p), ties(p), files(p)], [merino(p, True), facts(p, True), f'<section>{pull(p, 33, "Draft", [])}</section>'], True)
    return page("The orchestrator beside an issue", p, side(p, "board") + beside_page(head, left, panel(p, items, "It can change issues, but it starts nobody.", n14 + "&nbsp;")))

# ------------------------------------------------ 3. A button that it offers, and a question of its own
def offered(p, ic, t, says_, why, *b):
    """Nonlinear writes the button and the sentence. What the orchestrator says about it stands below, as its words."""
    acts = "".join(f'<button style="{PRIM if i == 0 else SEC}">{x}</button>' for i, x in enumerate(b))
    return f'<section aria-label="An offer" style="margin-top: 11px; max-width: 590px; box-sizing: border-box; padding: 14px 16px 15px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); line-height: 1.5"><div style="display: flex; gap: 13px"><span style="flex: none; width: 40px; height: 40px; display: grid; place-items: center; border-radius: 10px; background: var(--well); --ko: var(--well)">{p.ic(ic, 20)}</span><div style="flex: 1; min-width: 0"><h3 style="margin: 0; font-size: 15px; font-weight: 700">{t}</h3><p style="margin: 1px 0 0; font-size: 14px">{says_}</p></div></div><p style="display: flex; gap: 8px; margin: 11px 0 0; font-size: 14px; {MUT}">{p.av(LEAD, 20)}<span>{why}</span></p><div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 13px">{acts}</div></section>'
def LeadOffers():
    def talk(p):
        off = offered(p, "trash", f"NON-19, “{ISS[19][2]}”", "It goes to the trash. Nobody has it, and you can take it out again.", "“The window for a new issue shows them already, so nothing is left to do.”", "Put NON-19 in the trash", "Leave it")
        q = asks(p, LEAD, "What matters more to you until the holidays?", ["The phone app", "How it looks", "Both the same"], "An answer is only an answer. It starts nothing and changes nothing.").replace(PRIM, SEC)
        return [said(p, "you", "Do we still need NON-19? It has been there for weeks."), said(p, "it", "I don’t think so. But only you can put something in the trash.", more=off),
                said(p, "you", "I’ll look at it later. What comes after the import?"), said(p, "it", "That depends on something that only you know.", more=q)], beside(p)
    html = rooms.LeadChat(talk, "The orchestrator offers a button, and asks a question", leadlook)
    return swap(html, "Ask for changes in your own words. What needs your yes gets a button.", "Writing “yes” here changes nothing. The button does.")

# ------------------------------------------------ 4. Notes become issues
NOTES = [("Remember which columns are folded", "The board should remember which columns I folded."), ("Keep the list in place when a card moves", "When I move a card, the list jumps back to the top."),
         ("Say what “Needs a check” means", "Somebody new doesn’t know what “Needs a check” means."), ("Make the count of what waits bigger", "The count of what waits is too small to read."),
         ("Show checks on the card", "Checks on the card would be nice."), ("Write days in the history in plain words", "Days in the history are hard to read."), ("Clear out old drafts", "And delete all the old drafts.")]
SAME, ORDER = 4, 6  # one that is there already, and one that was an order
def bottom(t, no, yes, ic="check", p=None):
    """The bar at the bottom of the approved plan: what a press does, and what it doesn't."""
    return f'<div style="flex: none; display: flex; align-items: center; gap: 8px; padding: 14px 28px; border-top: 1px solid var(--line); background: var(--soft); --ko: var(--soft)"><span style="flex: 1; min-width: 0; line-height: 1.45">{t}</span><button style="{SEC}">{no}</button><button style="{PRIM}">{p.ic(ic, 16)}{yes}</button></div>'
def sheet(inner, bar): return f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column"><div style="flex: 1; min-height: 0; overflow: hidden; padding: 22px 28px 0; display: flex; flex-direction: column; gap: 17px">{inner}</div>{bar}</div>'
def LeadNotes():
    p = Page()
    def row(i, t, s):
        on = i != SAME
        name = f'<span role="textbox" aria-label="Title" style="font-size: 15px; {B}; {"" if on else MUT}">{t}</span>'
        if i == 0: name = f'<span role="textbox" aria-label="Title" style="display: block; max-width: 460px; margin: -3px 0 3px -7px; padding: 3px 9px 3px 6px; border: 1px solid var(--acc); border-radius: 7px; background: var(--card); font-size: 15px; {B}">{t}{CARET}</span>'
        note = f'<span style="flex: none; display: flex; align-items: center; gap: 7px; {SMALL}">{p.ic("same", 16, "color: var(--prog)")}<span>Looks like <a {issue_link(23)} style="{B}; color: var(--acc)">NON-23</a></span></span>' if not on else f'<span style="flex: none; {SMALL}">Nothing is deleted. It’s only an issue.</span>' if i == ORDER else ""
        return f'<li style="display: flex; align-items: center; gap: 13px; min-height: {66 if i == 0 else 58}px; box-sizing: border-box; padding: 6px 16px; {"border-top: 1px solid var(--line)" if i else ""}">{tick(p, on, 18)}<span style="flex: 1; min-width: 0; line-height: 1.4">{name}<span style="display: block; {SMALL}; {MUT}">“{s}”</span></span>{note}</li>'
    rows = f'<ul aria-label="What was found" style="{UL}; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">{"".join(row(i, *n) for i, n in enumerate(NOTES))}</ul>'
    intro = f'<p style="margin: -3px 0 -2px; font-size: 15px; line-height: 1.5">Below each title is the sentence it comes from. Change a title, or untick what you don’t want.</p>'
    left = sheet(goalhead(p, "From your notes", "6 new issues, and 1 that is there already") + intro + rows, bottom(f"<strong>Nothing is filed yet.</strong> All 6 go to To do in {HERE}.<br>One undo takes all of them back.", "Not now", "Make these 6", p=p))
    text = "Good talk on Friday. " + " ".join(s for _, s in NOTES)
    items = [said(p, "you", f'Please make issues of my notes.<span style="display: block; margin-top: 9px; padding-top: 9px; border-top: 1px solid var(--line); font-size: 14px">{text}</span>'),
        said(p, "it", "There are 7 things to do in them. The list is beside this, and nothing is filed before you press."), said(p, "it", "The last sentence asks to delete something. I can’t do that, so it’s an issue like the others.")]
    return planpage(p, "Notes become issues", left, planchat(p, items, "It can change issues, but it starts nobody."))

# ------------------------------------------------ 5. A goal while it is written
def LeadGoal():
    p = Page()
    lab = lambda t, sub: f'<h3 style="margin: 0 0 7px; font-size: 15px; font-weight: 700">{t} <span style="font-size: 14px; font-weight: 400; {MUT}">{sub}</span></h3>'
    want = f'<section>{lab("What you want in the end", "")}<div role="textbox" aria-label="What you want in the end" style="padding: 13px 16px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); font-size: 19px; line-height: 1.35; {B}">{GOAL}</div></section>'
    def line(i, t, on=False):
        words = f'<span role="textbox" aria-label="A line of Done means" style="flex: 1; {"margin: 0 0 0 -7px; padding: 4px 9px 4px 6px; border: 1px solid var(--acc); border-radius: 7px; " if on else ""}font-size: 15px; font-weight: 500">{t}{CARET if on else ""}</span>'
        return f'<li style="display: flex; align-items: center; gap: 12px; min-height: 46px; box-sizing: border-box; padding: 5px 9px 5px 16px; border-top: {1 if i else 0}px solid var(--line)">{p.st("todo", 18)}{words}{tool(p, "close", "Take this line away")}</li>'
    more = f'<li style="border-top: 1px solid var(--line)"><button style="display: flex; align-items: center; gap: 12px; width: 100%; min-height: 44px; padding: 0 16px; border: 0; background: none; {MUT}">{p.ic("plus", 18)}Add a line</button></li>'
    done = f'<section>{lab("Done means", "At the end you see each line with its proof.")}<ul style="{UL}; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">{line(0, "All 264 issues are here, closed ones too")}{line(1, "No comment, label or person is missing")}{line(2, "The list of what is missing is empty", True)}{more}</ul></section>'
    wish = f'<section>{lab("Your words", "Everybody who works on it gets them just as you wrote them.")}<div style="display: flex; align-items: center; gap: 12px; padding: 11px 9px 12px 16px; border-radius: 9px; background: var(--well); --ko: var(--well)"><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="font-size: 15px">“Leave Linear as it is until both sides are compared.”</span><br><span style="{SMALL}; {MUT}">You, in the chat, 1:03 PM</span></span>{tool(p, "close", "Take these words out")}</div></section>'
    options = f'<div style="margin-top: -6px; border: 1px solid var(--line); border-radius: 9px">{fold(p, "More options", "2", "How big the plan may get, and a second opinion on it")}</div>'
    saved = f'<span style="align-self: flex-start; padding-top: 2px; {SMALL}; {MUT}">Draft saved</span>'
    left = sheet(goalhead(p, HERE, "A new goal", saved) + want + done + wish + options, bottom(f"<strong>Nobody starts yet.</strong> {LEAD} reads the project and writes a plan.<br>You look at it, and say yes or no.", "Not now", "Ask for a plan", "list", p))
    took = f'<div style="display: flex; gap: 10px; margin-top: 10px; padding: 11px 14px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); font-size: 14px; line-height: 1.45">{p.ic("check", 18, "color: var(--done)")}<span><span style="{B}">You made this a goal</span><br><span style="{MUT}">“{GOAL}”</span></span></div>'
    items = [said(p, "you", "I want to get away from Linear. Everything has to come along, closed issues too."),
        said(p, "it", "That’s more than one issue. I’d make it a goal.", more=took),
        said(p, "you", "Leave Linear as it is until both sides are compared."),
        said(p, "it", "That’s in the goal now, in your words."),
        changed(p, "the goal", "1:03 PM", ("Added your words", False))]
    return planpage(p, "A goal while you write it", left, planchat(p, items, "Between messages it uses nothing of your plan."))

# ------------------------------------------------ What the canvas shows
LM = [
 [("LeadBoard", "The orchestrator beside the board, and what it changed", LeadBoard, False), ("LeadIssue", "The orchestrator beside an issue", LeadIssue, False), ("LeadOffers", "A button that it offers, and a question of its own", LeadOffers, False)],
 [("LeadNotes", "Notes become issues", LeadNotes, False), ("LeadGoal", "A goal while you write it", LeadGoal, False)],
]
