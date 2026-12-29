"""What was still missing of the orchestrator (stage 6). Talking: its chat as a panel beside any page of its project, what it
changed with an undo for each change, a button that it offers beside a question of its own, notes that become issues, and a
goal while it is written. A plan on its way: all of it before the yes, what changed since, a crew that is too small, a pause,
a stop, three tries that didn't work, a main branch that fails, and the log with its reasons."""
import re
import rooms
from kit import *
from accounts import MONO
from accounts_more import swap
from board import ISS, issue_link
from chats import SMALL, UL, chat, step, tool
from daily import CARET, DOWN, boardbody, dark, fcard, page, strip
from issue import TEXT, crumb, facts, files, means, merino, subs, ties, top_, whole
from needs_you import HIDDEN, pull
from rooms import B, GOAL, LEAD, STEPS, asks, go, goalbar, goalhead, group, head_, piece, planpage, said, side, stopmark
from routing import MODEL, RUNS, beside, fold, leadlook, modelbutton
from screens import MUT
from setup import choice
from workbench_more import KEYS, P1, S1, beside_, question

HERE = "Claims and status"  # the project that every page here is about
WIDE = 396  # as wide as the approved panel beside the plan
NARROW = 348  # the same in the smallest window

# ------------------------------------------------ The tabs of a project, as they are now
def five(draw):
    """Issues, Plan, Room, Pages, Settings (one page, several plans, 2026-12-28). The head in `kit.py` stays as it is for the older drawings. Every drawing of this file goes through here, at the end."""
    def drawn():
        html = draw()
        old = re.findall(r'<div style="display: flex; gap: 2px">((?:<a href="[^"]*" [^>]*>[^<]*</a>){5})</div>', html)
        if not old: return html  # no page of a project
        t = {name: a for a, name in re.findall(r"(<a [^>]*>([^<]*)</a>)", old[0])}
        pages = t["Docs"].replace(">Docs<", ">Pages<")
        sets = re.sub(r'href="[^"]*"', 'href="ProjectSettings.dc.html"', t["Docs"], count=1).replace(">Docs<", ">Settings<")
        return swap(html, old[0], t["Issues"] + t["Plan"] + t["Room"] + pages + sets)
    return drawn

# ------------------------------------------------ The panel
def narrow(c, hint, tune=""):
    """In a narrow panel the words get a line of their own, and what belongs to them stands below: the model, a file, send."""
    c = swap(c, "gap: 8px; min-height: 44px; box-sizing: border-box; padding: 5px 5px 5px 13px", "flex-wrap: wrap; gap: 7px 8px; box-sizing: border-box; padding: 11px 6px 6px 8px")
    one = f'<span style="flex: 1; min-width: 0; {MUT}">{hint}</span>'
    line = one if one in c else '<span style="flex: 1; min-width: 0">'
    c = swap(c, line, line.replace("flex: 1; min-width: 0", "box-sizing: border-box; flex: 1 0 100%; padding: 0 6px; font-size: 15px; line-height: 1.45"))
    clip = '<button aria-label="Add a file" title="Add a file" style="flex: none;'
    return swap(c, clip, tune + clip.replace("flex: none;", "flex: none; margin-left: auto;"))
def panel(p, items, foot, text="", small=False):
    """The orchestrator's chat beside a page that isn't the plan. It is the same chat as on the page Chats."""
    hint = f"Write to {LEAD}"
    c = leadlook(p, chat(p, "lead", items, foot, hint=hint, text=text))
    c = narrow(c, hint)
    c = swap(c, f'font-weight: 700">{LEAD}</h2>', f'font-weight: 700">{LEAD}</h2><span style="{SMALL}; white-space: nowrap; {MUT}">leads {"this project" if small else HERE}</span>')
    c = c.replace("Fill the page", "Open in Chats").replace("Put away, it stays in the tabs", "Close the panel")
    return f'<aside aria-label="{LEAD}" style="flex: 0 0 {NARROW if small else WIDE}px; min-height: 0; box-sizing: border-box; border-left: 1px solid var(--line); display: flex">{c}</aside>'
def planchat(p, items, foot):
    """The approved panel beside the plan. The model has moved from its head down to the text box."""
    c = rooms.leadpanel(p, items, foot=foot)
    c = swap(c, f'<span style="{SMALL}; {MUT}">Opus 5.6</span>', "")
    return narrow(c, f"Write to {LEAD}", modelbutton(p, *MODEL[LEAD]))
def askabout(p, small=False):
    """Opens the panel, and closes it. On a project it asks about the project, on an issue about the issue."""
    if small: return f'<button aria-expanded="true" aria-label="Ask about this" title="Ask about this" style="width: 32px; height: 32px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 7px; background: var(--sel); --ko: var(--sel)">{p.ic("comment", 17)}</button>'
    return f'<button aria-expanded="true" style="{BTN}; border: 0; background: var(--sel); --ko: var(--sel)">{p.ic("comment", 16)}Ask about this</button>'
def talkabout(p):
    """In the smallest window the chat isn't beside the plan. This opens it, as in the approved drawing."""
    return f'<a href="LeadChat.dc.html" style="{SEC}; box-sizing: border-box">{p.ic("comment", 16)}Talk about it</a>'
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
def changed(p, what, when, *rows, small=False):
    """What it really changed. Nonlinear writes this from the history, not the orchestrator. (what was, whether it was taken back)"""
    def row(t, back):
        end = f'<span style="flex: none; margin-right: 6px; {SMALL}; {MUT}">Taken back</span>' if back else f'<button style="{SEC}; flex: none; height: 28px; padding: 0 10px; {SMALL}">{"" if small else p.ic("undo", 14)}Undo</button>'
        return f'<li style="display: flex; align-items: center; gap: 10px; min-height: 42px; box-sizing: border-box; padding: 5px 7px 5px 13px; border-top: 1px solid var(--line)"><span style="flex: 1; min-width: 0; line-height: 1.4; {MUT if back else ""}">{t}</span>{end}</li>'
    return f'<li><section aria-label="What {LEAD} changed" style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden"><h3 style="display: flex; align-items: center; gap: 8px; min-height: 38px; margin: 0; padding: 0 13px; background: var(--well); --ko: var(--well); font-size: 14px; font-weight: 600"><span style="flex: 1">Changed {what}</span><span style="{SMALL}; font-weight: 400; {MUT}">{when}</span></h3><ul style="{UL}">{"".join(row(*r) for r in rows)}</ul></section></li>'
def was(name, before, now): return f'{name} from <span style="white-space: nowrap; {B}">{before}</span> to <span style="white-space: nowrap; {B}">{now}</span>'
def level(p, key, t): return f'<span style="display: inline-flex; vertical-align: -2px; margin-right: 4px">{p.pri(key, 14)}</span>{t}'

# ------------------------------------------------ 1. Beside the board
def LeadBoard(small=False):
    """It moved NON-23 up, and the card is where it says. You have taken one of its three changes back."""
    p = Page()
    body = boardbody(p, True)
    if small:  # one column stays open beside the panel, and the others are folded
        folded = lambda st, n: strip(p, st, n).replace("flex: 0 0 44px", "flex: 0 0 36px")
        a = body.index("<section ", body.index("<section ") + 1); b = body.rindex("</section>") + 10
        body = body[:a] + folded("progress", 4) + folded("review", 3) + folded("merged", 2) + folded("done", 8) + body[b:]
    first, second = fcard(p, 17, True), fcard(p, 23, True)
    lit = swap(second, "border: 1px solid var(--line)", "border: 1px solid var(--acc)").replace(p.pri("medium"), p.pri("high"))
    body = swap(swap(swap(body, first, "[first]"), second, first), "[first]", lit)
    items = [said(p, "you", "What is NON-35 waiting for?"),
        said(p, "it", "Three issues. The import holds it up the most, because Weld is stuck.", more=live(p, (21, "Weld", "Stuck, 25 min", "--stuck"), (34, "Niddy", "Quiet for 2 hr", "--prog"), (14, "Merino", "Working, 12 min", "--mut"))),
        said(p, "you", "The checks on the card matter more to me. Move that one up."),
        said(p, "it", "It’s the first one in To do now. I also made Madder its owner, because Madder knows pull requests."),
        changed(p, num(p, 23), "2:46 PM", (was("Priority", level(p, "medium", "Medium"), level(p, "high", "High")), False), (was("Place in To do", "2", "1"), False), (was("Owner", "nobody", "Madder"), True), small=small)]
    new = f'<button style="{PRIM}">{p.ic("plus",16)}New issue</button>'
    if small: items = items[2:]
    head = swap(head_(p, "issues", small), new, askabout(p, small) + new)
    bar_ = viewbar(p, "board")
    if small: bar_ = re.sub(r'(<svg [^>]*><use href="\{\{i\.(?:calendar|table)\}\}"></use></svg>)(Calendar|Table)', rf'\1<span {HIDDEN}>\2</span>', bar_); bar_ = re.sub(r'(<use href="\{\{i\.(?:filter|display)\}\}"></use></svg>)(Filter|Display)', rf'\1<span {HIDDEN}>\2</span>', bar_)
    if small: bar_ = bar_.replace("padding: 10px 18px", "padding: 10px")
    return page("The orchestrator beside the board", p, side(p, "board", small) + beside_page(head, bar_ + body, panel(p, items, "It can change issues, but it starts nobody.", small=small)), small)

# ------------------------------------------------ 2. Beside an issue
def LeadIssue(small=False):
    """“Ask about this” puts the number into the line. An older answer says from when it is, and the issue beside it is as it is now."""
    p = Page()
    n14 = f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 8px 0 6px; border-radius: 6px; background: var(--soft); --ko: var(--soft); font-size: 14px; {B}">{p.st("progress", 15)}NON-14</span>'
    old = f'<p style="display: flex; gap: 7px; margin: 8px 0 0; {SMALL}; line-height: 1.45; {MUT}">{p.ic("away", 15, "margin-top: 2px")}<span>Said at 2:31 PM. The line above shows how it is now.</span></p>'
    items = [said(p, "you", "What has to be done before the holidays?"),
        said(p, "it", "The import first. Weld is nearly through with it.", more=live(p, (21, "Weld", "Stuck, 9 min", "--stuck")) + old),
        said(p, "you", f'{num(p, 14)} What is still missing here?'),
        said(p, "it", "One line of “Done means”: 200 claims at once. Merino is building the test for it. Then another agent checks all of it.", more=live(p, (14, "Merino", "Working, 12 min", "--mut")))]
    head = swap(crumb(p, 14), '<span style="position: relative; margin-left: auto">', f'<span style="margin-left: auto">{askabout(p)}</span><span style="position: relative">')
    if small: items = items[2:]
    left = whole(p, "", [top_(p, True, 14, text=TEXT), means(p, True), subs(p), ties(p), files(p)], [merino(p, True), facts(p, True), f'<section>{pull(p, 33, "Draft", [])}</section>'], True)
    if small:  # what stands at the side of the issue goes away while the panel is there
        left = left[:left.index('<aside aria-label="About it"')] + "</div>"
    return page("The orchestrator beside an issue", p, side(p, "board", small) + beside_page(head, left, panel(p, items, "It can change issues, but it starts nobody.", n14 + "&nbsp;", small)), small)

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
def bottom(t, no, yes, ic="check", p=None, small=False):
    """The bar at the bottom of the approved plan: what a press does, and what it doesn't."""
    return f'<div style="flex: none; display: flex; align-items: center; gap: 8px; padding: {"11px 18px" if small else "14px 28px"}; border-top: 1px solid var(--line); background: var(--soft); --ko: var(--soft)"><span style="flex: 1; min-width: 0; line-height: 1.45">{t}</span><button style="{SEC}">{no}</button><button style="{PRIM}">{p.ic(ic, 16)}{yes}</button></div>'
def sheet(inner, bar, small=False, gap=0): return f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column"><div style="flex: 1; min-height: 0; overflow: hidden; padding: {"14px 18px" if small else "22px 28px"} 0; display: flex; flex-direction: column; gap: {gap or (10 if small else 17)}px">{inner}</div>{bar}</div>'
def LeadNotes(small=False):
    p = Page()
    def row(i, t, s):
        on = i != SAME
        name = f'<span role="textbox" aria-label="Title" style="font-size: 15px; {B}; {"" if on else MUT}">{t}</span>'
        if i == 0: name = f'<span role="textbox" aria-label="Title" style="display: block; max-width: 460px; margin: -3px 0 3px -7px; padding: 3px 9px 3px 6px; border: 1px solid var(--acc); border-radius: 7px; background: var(--card); font-size: 15px; {B}">{t}{CARET}</span>'
        note = f'<span style="flex: none; display: flex; align-items: center; gap: 7px; {SMALL}">{p.ic("same", 16, "color: var(--prog)")}<span>Looks like <a {issue_link(23)} style="{B}; color: var(--acc)">NON-23</a></span></span>' if not on else f'<span style="flex: none; {SMALL}">Nothing is deleted. It’s only an issue.</span>' if i == ORDER else ""
        return f'<li style="display: flex; align-items: center; gap: 13px; min-height: {(56 if i == 0 else 49) if small else 66 if i == 0 else 58}px; box-sizing: border-box; padding: {3 if small else 6}px {13 if small else 16}px; {"border-top: 1px solid var(--line)" if i else ""}">{tick(p, on, 18)}<span style="flex: 1; min-width: 0; line-height: 1.4">{name}<span style="display: block; {SMALL}; {MUT}">“{s}”</span></span>{note}</li>'
    rows = f'<ul aria-label="What was found" style="{UL}; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">{"".join(row(i, *n) for i, n in enumerate(NOTES))}</ul>'
    intro = f'<p style="margin: {"0" if small else "-3px 0 -2px"}; font-size: {14 if small else 15}px; line-height: 1.5">Below each title is the sentence it comes from. Change a title, or untick what you don’t want.</p>'
    left = sheet(goalhead(p, "From your notes", "6 new issues, and 1 that is there already", talkabout(p) if small else "", 40 if small else 52, small) + intro + rows, bottom(f"<strong>Nothing is filed yet.</strong> All 6 go to To do in {HERE}.<br>One undo takes all of them back.", "Not now", "Make these 6", p=p, small=small), small)
    text = "Good talk on Friday. " + " ".join(s for _, s in NOTES)
    items = [said(p, "you", f'Please make issues of my notes.<span style="display: block; margin-top: 9px; padding-top: 9px; border-top: 1px solid var(--line); font-size: 14px">{text}</span>'),
        said(p, "it", "There are 7 things to do in them. The list is beside this, and nothing is filed before you press."), said(p, "it", "The last sentence asks to delete something. I can’t do that, so it’s an issue like the others.")]
    return planpage(p, "Notes become issues", left, "" if small else planchat(p, items, "It can change issues, but it starts nobody."), small)

# ------------------------------------------------ 5. A goal while it is written
def LeadGoal(small=False):
    p = Page()
    lab = lambda t, sub: f'<h3 style="margin: 0 0 {4 if small else 7}px; font-size: 15px; font-weight: 700">{t} <span style="font-size: 14px; font-weight: 400; {MUT}">{sub}</span></h3>'
    want = f'<section>{lab("What you want in the end", "")}<div role="textbox" aria-label="What you want in the end" style="padding: {"8px 14px 9px" if small else "13px 16px 14px"}; border: 1px solid var(--line); border-radius: 9px; background: var(--card); font-size: {17 if small else 19}px; line-height: 1.35; {B}">{GOAL}</div></section>'
    def line(i, t, on=False):
        words = f'<span role="textbox" aria-label="A line of Done means" style="flex: 1; {"margin: 0 0 0 -7px; padding: 4px 9px 4px 6px; border: 1px solid var(--acc); border-radius: 7px; " if on else ""}font-size: 15px; font-weight: 500">{t}{CARET if on else ""}</span>'
        return f'<li style="display: flex; align-items: center; gap: 12px; min-height: {39 if small else 46}px; box-sizing: border-box; padding: {3 if small else 5}px 9px {3 if small else 5}px 16px; border-top: {1 if i else 0}px solid var(--line)">{p.st("todo", 18)}{words}{tool(p, "close", "Take this line away")}</li>'
    more = f'<li style="border-top: 1px solid var(--line)"><button style="display: flex; align-items: center; gap: 12px; width: 100%; min-height: {37 if small else 44}px; padding: 0 16px; border: 0; background: none; {MUT}">{p.ic("plus", 18)}Add a line</button></li>'
    done = f'<section>{lab("Done means", "At the end you see each line with its proof.")}<ul style="{UL}; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">{line(0, "All 264 issues are here, closed ones too")}{line(1, "No comment, label or person is missing")}{line(2, "The list of what is missing is empty", True)}{more}</ul></section>'
    wish = f'<section>{lab("Your words", "Everybody who works on it gets them just as you wrote them.")}<div style="display: flex; align-items: center; gap: 12px; padding: {"7px 9px 8px" if small else "11px 9px 12px"} 16px; border-radius: 9px; background: var(--well); --ko: var(--well)"><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="font-size: 15px">“Leave Linear as it is until both sides are compared.”</span><br><span style="{SMALL}; {MUT}">You, in the chat, 1:03 PM</span></span>{tool(p, "close", "Take these words out")}</div></section>'
    options = f'<div style="margin-top: {0 if small else -6}px; border: 1px solid var(--line); border-radius: 9px">{fold(p, "More options", "2", "How big the plan may get, and a second opinion on it")}</div>'
    saved = f'<span style="align-self: flex-start; padding-top: 2px; {SMALL}; {MUT}">Draft saved</span>'
    left = sheet(goalhead(p, HERE, "A new goal", saved + (talkabout(p) if small else ""), 40 if small else 52, small) + want + done + wish + options, bottom(f"<strong>Nobody starts yet.</strong> {LEAD} reads the project and writes a plan.<br>You look at it, and say yes or no.", "Not now", "Ask for a plan", "list", p, small), small)
    took = f'<div style="display: flex; gap: 10px; margin-top: 10px; padding: 11px 14px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); font-size: 14px; line-height: 1.45">{p.ic("check", 18, "color: var(--done)")}<span><span style="{B}">You made this a goal</span><br><span style="{MUT}">“{GOAL}”</span></span></div>'
    items = [said(p, "you", "I want to get away from Linear. Everything has to come along, closed issues too."),
        said(p, "it", "That’s more than one issue. I’d make it a goal.", more=took),
        said(p, "you", "Leave Linear as it is until both sides are compared."),
        said(p, "it", "That’s in the goal now, in your words."),
        changed(p, "the goal", "1:03 PM", ("Added your words", False))]
    return planpage(p, "A goal while you write it", left, "" if small else planchat(p, items, "Between messages it uses nothing of your plan."), small)

# ================================================ The second batch: a plan on its way
def tell(p, mark, t, act=""):
    """What is different right now, in one bar above the plan, as in the approved drawing of its rest."""
    return f'<section role="status" style="display: flex; align-items: center; gap: 14px; padding: 13px 16px; border-radius: 10px; background: var(--soft); --ko: var(--soft)">{mark}<span style="flex: 1; line-height: 1.45">{t}</span>{act}</section>'
def plan(*parts, gap=19): return f'<div style="flex: 1; min-width: 0; overflow: hidden; padding: 22px 28px 0; display: flex; flex-direction: column; gap: {gap}px">{"".join(parts)}</div>'
def far_(p, done, of, t): return f'<div style="display: flex; align-items: center; gap: 14px; margin-top: -3px"><span style="flex: 1">{goalbar(done, of)}</span><span style="{SMALL}; {MUT}">{t}</span></div>'
def acts_(p):
    """The three buttons of a running goal, each in its place. While it is paused or stopped, “Go on…” stands where “Pause” was."""
    return f'<span style="display: flex; gap: 8px">{small_(p, "write", "Change it")}{goon(p)}{everything(p)}</span>'
def small_(p, ic, t): return f'<button style="{SEC}">{p.ic(ic, 16)}{t}</button>'
def everything(p): return f'<a href="StopAll.dc.html" style="{SEC}; box-sizing: border-box">{stopmark()}Stop everything…</a>'
def goon(p): return f'<button style="{PRIM}">{p.ic("start", 16)}Go on…</button>'
def aside_note(p, ic, t, d):
    """A line of Nonlinear itself in the chat."""
    return f'<li style="display: flex; gap: 10px; padding: 11px 13px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); line-height: 1.45">{p.ic(ic, 18, MUT)}<span><strong>{t}</strong><br><span style="{MUT}">{d}</span></span></li>'
def face(p, who, sub, size=22):
    return f'<span style="display: flex; align-items: center; gap: 9px; min-width: 0">{p.av(who, size)}<span style="min-width: 0; line-height: 1.3"><span style="{B}">{"You" if who == "Fred" else who}</span>{f"<br><span style={chr(34)}{SMALL}; {MUT}{chr(34)}>{sub}</span>" if sub else ""}</span></span>'

# ------------------------------------------------ 6. The whole plan, and the yes
CHECKS = ["Madder", "Merino", "Merino", "Madder", "Fred", "Fred"]  # who looks at each step: never whoever does it
def LeadYes(small=False):
    """The app draws this itself. A yes is for exactly what stands here."""
    p = Page()
    cols = "display: grid; grid-template-columns: 18px minmax(0, 1fr) 182px 134px; align-items: center; column-gap: 14px"
    steps = [row for _, _, rows in STEPS for row in rows]
    def line(i, name, who, proof):
        by = CHECKS[i]
        return f'<li style="{cols}; min-height: 68px; border-top: 1px solid var(--line)"><span style="text-align: right; font-weight: 600; {MUT}">{i + 1}</span><span style="line-height: 1.38"><span style="font-size: 15px; {B}">{name}</span><br><span style="{SMALL}; {MUT}">Proven when: {proof[0].lower() + proof[1:]}</span></span>{face(p, who, RUNS[who])}{face(p, by, "" if by == "Fred" else RUNS[by])}</li>'
    if small:  # the same, below each other. It is longer than the frame, so the yes can't be pressed before its end was seen
        def line(i, name, who, proof):
            by = "you" if CHECKS[i] == "Fred" else f"{CHECKS[i]}, {RUNS[CHECKS[i]]}"
            return f'<li style="display: flex; gap: 12px; padding: 8px 0 9px; border-top: 1px solid var(--line); line-height: 1.42"><span style="flex: none; width: 14px; text-align: right; font-weight: 600; {MUT}">{i + 1}</span><span style="flex: 1; min-width: 0"><span style="{B}">{name}</span><span style="display: block; {SMALL}; {MUT}">Proven when: {proof[0].lower() + proof[1:]}</span><span style="display: flex; align-items: center; gap: 7px; margin-top: 3px; {SMALL}">{p.av(who, 18)}<span><span style="{B}">{who}</span>, {RUNS[who]}. Checked by {by}</span></span></span></li>'
    top = f'<div style="{cols}; margin-bottom: -4px; {SMALL}; {MUT}"><span></span><span>The 6 steps, in this order. Steps 2 to 4 side by side</span><span>Does it</span><span>Checks it</span></div>'
    goal = f'<p style="margin: -5px 0 5px; font-size: 15px; line-height: 1.5">{GOAL}.<br><span style="{MUT}">Your words for everybody: “Leave Linear as it is until both sides are compared.”</span></p>'
    left = goal + top + f'<ol style="{UL}">{"".join(line(i, *x) for i, x in enumerate(steps))}</ol>'
    if small: left = f'<p style="margin: -4px 0 0; line-height: 1.45">{GOAL}.<br><span style="{MUT}">“Leave Linear as it is until both sides are compared.”</span></p><ol style="{UL}">{"".join(line(i, *x) for i, x in enumerate(steps))}</ol>'
    def pick(t, v, first=False):
        return f'<div style="display: flex; align-items: center; justify-content: space-between; min-height: {34 if small else 41}px; {"" if first else "border-top: 1px solid var(--line)"}"><dt style="{MUT}">{t}</dt><dd style="margin: 0"><button aria-haspopup="listbox" style="display: flex; align-items: center; gap: 6px; height: 30px; margin-right: -7px; padding: 0 7px; border: 0; border-radius: 7px; background: none; {B}">{v}{DOWN(p, 11)}</button></dd></div>'
    covers = "".join(pick(t, v, i == 0) for i, (t, v) in enumerate([("Agents at once", "At most 4"), ("Without asking", "In its own copy" if small else "Everything in its own copy"), ("The internet", "crates.io, npmjs.org"), ("Merging", "You press each one"), ("Answer comments", "Of programs" if small else "Only those of programs"), ("Your yes ends", "In 7 days")]))
    fact = lambda t: f'<p style="margin: 0; line-height: 1.45; text-wrap: pretty">{t}</p>'
    if small: fact = lambda t: f'<p style="margin: 0; {SMALL}; line-height: 1.4; text-wrap: pretty">{t}</p>'
    right = f'<div style="flex: 0 0 {266 if small else 352}px; box-sizing: border-box; padding: {"12px 14px" if small else "17px 20px"} 0; border-left: 1px solid var(--line); background: var(--panel); --ko: var(--panel)"><h3 style="margin: 0 0 5px; font-size: 15px; font-weight: 700">What your yes covers</h3><dl style="margin: 0">{covers}</dl><div style="margin-top: {4 if small else 8}px; padding-top: {9 if small else 15}px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: {7 if small else 13}px">{fact("Anything else asks you first, here.")}{fact("Answers on GitHub stand under your name, marked “Written by an agent”.")}{fact("It uses your plans, never money. Six steps like these used about 9% of one week’s plan.")}{fact(f"Each new copy of the code begins with <code style={chr(34)}{MONO}; {B}{chr(34)}>npm ci</code>")}</div></div>'
    if small:
        thumb = '<span aria-hidden="true" style="position: absolute; top: 47px; right: 269px; width: 5px; height: 56%; border-radius: 3px; background: var(--line)"></span>'
        q = question(p, 551, "Nothing has started.", "Start this plan?", left, right, S1("Not now") + S1("Yes, start", True) + beside_("Scroll to the end first."), KEYS, True)
        q = swap(q, 'min-height: 0; box-sizing: border-box; margin: 0 8px 8px;', 'position: relative; min-height: 0; box-sizing: border-box; margin: 8px 8px 0;').replace("</section>", thumb + "</section>")
        q = swap(q, "display: flex; flex-direction: column; gap: 9px", "overflow: hidden; display: flex; flex-direction: column; gap: 9px")
        return page("The whole plan, and your yes", p, side(p, "plan", True) + main(head_(p, "plan", True) + q), True)
    waits = f'<span style="display: flex; align-items: center; gap: 7px; {B}; color: var(--ask)">{p.ic("waiting", 18)}Waits for your yes</span>'
    head = head_(p, "plan") + f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 20px 28px 0">{goalhead(p, f"{LEAD}’s plan, 6 steps", GOAL, waits)}</div>'
    return page("The whole plan, and your yes", p, side(p, "plan") + main(head + question(p, 716, "Nothing has started.", "Start this plan?", left, right, S1("Not now") + P1("Yes, start"), KEYS)))

# ------------------------------------------------ 7. What changed since the last yes
def LeadChanged():
    p = Page()
    def one(i, kind, t, inner, why):
        return f'<li style="display: flex; gap: 16px; padding: 14px 16px 15px; {"border-top: 1px solid var(--line)" if i else ""}; line-height: 1.5"><span style="flex: none; width: 112px; padding-top: 1px; font-weight: 600; color: var(--acc)">{kind}</span><div style="flex: 1; min-width: 0"><h3 style="margin: 0 0 2px; font-size: 15px; font-weight: 700">{t}</h3>{inner}<p style="display: flex; gap: 8px; margin: 7px 0 0; {MUT}">{p.av(LEAD, 20)}<span>“{why}”</span></p></div></li>'
    was_ = lambda a, b: f'<dl style="margin: 0; display: grid; grid-template-columns: 34px minmax(0, 1fr)"><dt style="{MUT}">Was</dt><dd style="margin: 0; {MUT}">{a}</dd><dt>Now</dt><dd style="margin: 0">{b}</dd></dl>'
    rows = [("New step", "Bring over the 3 big pictures", "Niddy does it, and Merino checks it.<br>Proven when: all 3 pictures open here", "You asked for them in the chat."),
            ("Somebody else", STEPS[3][2][0][0], was_("Madder does it", "<strong>Romney</strong> does it"), "Madder helped with the labels, so it can’t review them."),
            ("“Done means”", STEPS[1][2][2][0], was_("No issue is left without its label", "No issue is left without its label <strong>or its person</strong>"), "Two people were missing in the first try.")]
    list_ = f'<section>{h_("New since your yes", "3 changes")}<ul style="{UL}; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">{"".join(one(i, *r) for i, r in enumerate(rows))}</ul></section>'
    same = f'<div style="border: 1px solid var(--line); border-radius: 9px">{fold(p, "4 steps as before", "", "1 is proven, 2 are being worked on, 1 is next")}</div>'
    left = sheet(goalhead(p, f"{LEAD}’s plan, changed at 3:40 PM", GOAL) + list_ + same, bottom("<strong>These 3 changes wait for your yes.</strong><br>What you said yes to goes on without them.", "Leave it as it was", "Look at it and start", "list", p))
    items = [said(p, "you", "Can you bring over the 3 big pictures too?"),
        said(p, "it", "Yes, as one more step. That’s more than you said yes to, so I ask you first."),
        said(p, "it", "Two other things have to change as well. All three stand beside this, with the reason.")]
    return planpage(p, "What changed since your yes", left, planchat(p, items, "Writing “yes” here starts nothing. The button does."))
def h_(t, sub): return f'<h3 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">{t} <span style="font-weight: 400; {MUT}">{sub}</span></h3>'

# ------------------------------------------------ 8. A pause, and an agent that rests
def LeadPaused():
    p = Page()
    away = p.ic("away", 15, MUT); no = p.ic("blocked", 15, MUT)
    left = plan(goalhead(p, f"{LEAD} leads this", GOAL, acts_(p)), far_(p, 2, 6, "2 of 6 proven, since 1:05 PM"),
        tell(p, p.ic("pause", 22, "color: var(--acc)"), "<strong>You paused this at 3:20 PM.</strong> Whoever works now finishes their step.<br>Nothing new starts, and nothing is merged."),
        group("Finishing their step", "", piece(p, 34, "progress", "Niddy", "", "Working, 31 min", first=True), piece(p, 33, "progress", "Bobbin", "half done", "Rests until 5:10 PM", mark=away)),
        group("Next", "waits until you go on", piece(p, 21, "review", "Merino", "proven", "To be merged", first=True), piece(p, 35, "todo", "Merino", "", "Blocked by 3 issues", mark=no), piece(p, 36, "todo", "Madder", "by somebody who did none of it", "Blocked by NON-35", mark=no)),
        group("Done", "", piece(p, 32, "done", "Shetland", "264 issues in the copy", "Proven at 1:20 PM", "--done", True)), gap=17)
    items = [aside_note(p, "away", "Bobbin rests until 5:10 PM.", "The 5 hours of GLM are used up. Bobbin keeps NON-33, and goes on by itself where it was."),
        step(p, "pause", "You paused the goal", "3:20 PM"), said(p, "you", "What still happens now?"),
        said(p, "it", "Niddy finishes the labels. Bobbin does the same when it is back. Then nobody works until you go on.")]
    return planpage(p, "A goal that you paused", left, planchat(p, items, "Between messages it uses nothing of your plan."))

# ------------------------------------------------ 9. Stopped
def LeadStopped():
    """What was stopped, in the middle of what, what was on its way already, and who was only asked, because Nonlinear didn't start them."""
    p = Page()
    def plain_(i, mark, t, d, end=""):
        return f'<li style="display: flex; align-items: center; gap: 9px; min-height: 56px; padding: 0 14px 0 11px; {"border-top: 1px solid var(--line)" if i else ""}"><span style="flex: none; width: 26px; display: flex; justify-content: center">{mark}</span><span style="flex: 1; min-width: 0; line-height: 1.4"><span style="font-size: 15px; {B}">{t}</span><br><span style="{SMALL}; {MUT}">{d}</span></span>{end}</li>'
    halt = dict(mark=stopmark(9, "--mut"))
    heard = lambda t, yes=False: f'<span style="display: flex; align-items: center; gap: 6px; {SMALL}; {MUT if yes else "color: var(--prog); " + B}">{p.ic("check" if yes else "away", 15)}{t}</span>'
    left = plan(goalhead(p, f"{LEAD} leads this", GOAL, acts_(p)), far_(p, 2, 6, "2 of 6 proven, since 1:05 PM"),
        tell(p, stopmark(16), "<strong>You stopped everything at 3:12 PM.</strong> Nothing starts until you say so, also when the Mac starts again."),
        group("Stopped, 2", "their folders, notes and conversations are kept", piece(p, 33, "progress", "Bobbin", "was reading closed issues", "Stopped", first=True, **halt), piece(p, 34, "progress", "Niddy", "was writing a test", "Stopped", **halt)),
        group("Was on its way already", "", plain_(0, p.ic("pr", 19, "color: var(--merg)"), "Pull request 36, for NON-21, was merged at 3:12 PM", "GitHub had it already, so it couldn’t be called back.")),
        group("Asked to stop, because you opened them yourself", "", plain_(0, p.av("Merino", 26), "Merino, on NON-14", "In the Claude app.", heard("Heard it at 3:12 PM", True)), plain_(1, p.av("Shetland", 26), "Shetland, on NON-12", "Close it in the Claude app if it can’t wait.", heard("Hasn’t heard it yet"))), gap=17)
    items = [swap(step(p, "pause", "You stopped everything", "3:12 PM"), p.ic("pause", 15, MUT), stopmark(10, "--mut")), said(p, "you", "How far was Bobbin?"),
        said(p, "it", "It had read 40 of the 52 closed issues. That is written down on NON-33, so nobody has to read them again.")]
    return page("A goal after you stopped everything", p, side(p, "plan", stopped=True) + main(head_(p, "plan") + f'<div style="flex: 1; min-height: 0; display: flex">{left}{planchat(p, items, "Between messages it uses nothing of your plan.")}</div>'))

# ------------------------------------------------ 10. A crew that is too small
FEW = ["Shetland", "Merino", "Shetland", "Merino", "Shetland", "Fred"]
def LeadFew():
    p = Page()
    i, out = 0, []
    for t, sub, rows in STEPS:
        ls = ""
        for name, _, proof in rows:
            who = FEW[i]; i += 1
            you = who == "Fred"
            pick = f'<button aria-label="{"You do" if you else who + " does"} it. Change" style="flex: none; display: flex; align-items: center; gap: 8px; width: 150px; height: 34px; padding: 0 8px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); text-align: left">{p.av(who, 22)}<span style="flex: 1; {B}">{"You" if you else who}</span>{DOWN(p, 11)}</button>'
            ls += f'<li style="display: flex; align-items: center; gap: 13px; min-height: 54px; padding: 0 10px 0 14px; {"border-top: 1px solid var(--line)" if ls else ""}"><span style="flex: none; width: 16px; text-align: right; font-weight: 600; {MUT}">{i}</span><span style="flex: 1; min-width: 0; line-height: 1.35"><span style="font-size: 15px; font-weight: 600">{name}</span><br><span style="{SMALL}; {MUT}">Proven when: {proof[0].lower() + proof[1:]}</span></span>{pick}{tool(p, "more", "More")}</li>'
        sub = {"3 agents at once": "2 at once, and the third after them", "by somebody who did none of it": "both agents had a part in it, so this one is yours"}.get(sub, sub)
        out.append(f'<section>{h_(t, sub)}<ul style="{UL}; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">{ls}</ul></section>')
    note = tell(p, p.ic("crew", 22, "color: var(--acc)"), "<strong>Your crew can do 2 steps at once.</strong> That works too. It only takes longer.", f'<button style="{SEC}">{p.ic("plus", 16)}Add an agent…</button>')
    left = sheet(goalhead(p, f"{LEAD}’s plan, 6 steps", GOAL) + note + "".join(out), bottom("<strong>Nothing has started.</strong> With your yes, Shetland begins.<br>It uses your plans, never money.", "Not now", "Look at it and start", "list", p)).replace("gap: 17px", "gap: 15px")
    items = [said(p, "you", "Move everything out of Linear, with nothing lost."),
        said(p, "it", "It is six steps. You have two agents, so I’ve split them between Merino and Shetland."),
        said(p, "it", "With one more agent, all three steps in the middle could run side by side, and somebody else could do the review.")]
    html = planpage(p, "A crew that is too small for the plan", left, planchat(p, items, "Writing “yes” here starts nothing. The button does."))
    for n, t in (("Jacob", "--ask"), ("Weld", "--stuck")):  # a crew of two: the others aren't there
        html = swap(html, p.av(n, 24), "")
        at = html.index(p.av(n, 20)); a = html.rindex("<a ", 0, at); html = html[:a] + html[html.index("</a>", at) + 4:]
    return html

# ------------------------------------------------ 11. A question with several answers. None is picked beforehand
def several(p, t, about, inner, opts, field="", small=False):
    grey = f'<button aria-disabled="true" style="opacity: .42; {PRIM}; height: 34px">Do that…</button>'
    foot = f'{field}{grey}' if field else f'{grey}<span style="{SMALL}; {MUT}">Pick one first.</span>'
    return f'<section aria-label="A question for you" style="border: 1.5px solid var(--acc); border-radius: 11px; background: var(--card); --ko: var(--card)"><div style="padding: {"11px 14px 12px" if small else "15px 18px 15px"}"><h3 style="display: flex; align-items: center; gap: 9px; margin: 0; font-size: {16 if small else 17}px; font-weight: 700">{p.ic("waiting", 20, "color: var(--ask)")}{t}</h3><p style="margin: {2 if small else 4}px 0 0; line-height: 1.5; {MUT}">{about}</p>{inner}<div role="radiogroup" aria-label="What now?" style="display: flex; flex-direction: column; gap: {5 if small else 7}px">{"".join(opts)}</div><div style="display: flex; align-items: center; gap: {8 if field else 12}px; margin-top: {9 if small else 13}px">{foot}</div></div></section>'
def option(p, lead, t, d, right="", small=False): return choice(p, lead, t, d, right=right).replace("padding: 13px 16px", f"padding: {5 if small else 9}px 14px").replace("gap: 14px", "gap: 13px")
def sign(p, n, small=False): return p.ic(n, 22, f"margin: 0 {2 if small else 4}px; {MUT}")

# ------------------------------------------------ The main branch fails
def LeadMainFails():
    p = Page()
    opts = [option(p, p.av("Merino", 30), "Let Merino mend it first", f"As one more step, before all others. {LEAD} would do this."), option(p, sign(p, "undo"), "Take pull request 36 back", "As one more step too, in a new pull request. Nothing is overwritten."), option(p, sign(p, "person"), "I’ll look at it myself", "Nothing is merged until you say so.")]
    fail = f'<ul style="{UL}; margin: 12px 0 15px; border-radius: 9px; background: var(--well); --ko: var(--well)"><li style="display: flex; align-items: center; gap: 11px; min-height: 42px; padding: 0 14px">{p.st("stuck", 18)}<span style="flex: 1"><strong>Tests of the core</strong> <span style="{MUT}">3 of 212 fail</span></span>{go("See it on GitHub")}</li></ul>'
    ask = several(p, "The main branch fails a check. What now?", "All agents build on this branch. It has failed since pull request 36 was merged at 4:02 PM.<br>Nothing more is merged until this is mended.", fail, opts)
    left = plan(goalhead(p, f"{LEAD} leads this, 3 of 6 proven", GOAL, size=44), ask,
        group("Meanwhile", "everybody goes on working", piece(p, 33, "review", "Bobbin", "proven", "Waits for the main branch", first=True, mark=p.ic("away", 15, MUT)), piece(p, 34, "progress", "Niddy", "", "Working, 52 min"), piece(p, 35, "todo", "Merino", "", "Blocked by 2 issues", mark=p.ic("blocked", 15, MUT))), gap=17)
    items = [step(p, "pr", "Merged pull request 36", "4:02 PM"), step(p, "blocked", "Stopped merging", "4:09 PM"),
        said(p, "it", "Three tests fail since the import went in. On its own it passed. Together with Merino’s change from this morning it doesn’t."),
        said(p, "it", "I’d let Merino mend it, because the tests are about its change. The question is beside this, and in Waiting on you.")]
    return planpage(p, "The main branch fails a check", left, planchat(p, items, "Between messages it uses nothing of your plan."))

# ------------------------------------------------ 13. Three tries that didn't work
def LeadFailed(small=False):
    """The plan's own choices, and somebody else. It counts instead of `GoalFailed`."""
    p = Page()
    t_ = lambda i, when, what: f'<li style="display: flex; gap: 11px; line-height: 1.45"><span style="flex: none; width: 21px; height: 21px; box-sizing: border-box; border: 1.5px solid var(--stuck); border-radius: 11px; color: var(--stuck); {SMALL}; line-height: 18px; font-weight: 700; text-align: center">{i}</span><span style="flex: 1">{what}</span><span style="{SMALL}; padding-top: 1px; {MUT}">{when}</span></li>'
    tries = f'<ol aria-label="What was tried" style="{UL}; display: flex; flex-direction: column; gap: {4 if small else 7}px; margin: {8 if small else 12}px 0 {10 if small else 14}px">{t_(1, "1:21 to 1:55 PM", "Only 212 of 264 issues came over.")}{t_(2, "1:56 to 2:41 PM", "It stopped after the first page, every time.")}{t_(3, "2:43 to 3:02 PM", "All 264 are there, but 9 comments came twice.")}</ol>'
    who = f'<span role="button" tabindex="0" aria-label="Merino. Somebody else" style="display: flex; align-items: center; gap: 7px; height: 30px; padding: 0 9px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); {SMALL}; {B}">Merino{DOWN(p, 11)}</span>'
    o = lambda lead, t, d, right="": option(p, lead, t, d, right, small)
    size = 26 if small else 30
    opts = [o(p.av("Weld", size), "Let Weld try once more, in this way", "“Remember each comment by its number, so that none comes twice.”"),
            o(p.av("Merino", size), "Give it to somebody else", f"Merino knows databases. {LEAD} would do this.", who),
            o(sign(p, "write", small), "Change what is asked for", "For example, the comments become a step of their own."),
            o(sign(p, "close", small), "Leave it out", "NON-35 and NON-36 need it, so they wait."),
            o(sign(p, "person", small), "I’ll look at it myself", "NON-21 waits until you say so.")]
    field = f'<div role="textbox" aria-label="A hint" style="flex: 1; min-width: 0; box-sizing: border-box; height: 34px; padding: 6px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); {MUT}">Add a hint, if you have one</div>'
    ask = several(p, "NON-21 failed three times. What now?", "Weld tried to bring the issues over from Linear. After three tries you decide.", tries, opts, field, small)
    head = goalhead(p, f"{LEAD} leads this, 1 of 6 proven", GOAL, talkabout(p) if small else "", 40 if small else 44, small)
    if small: return planpage(p, "Three tries that didn’t work", plan(head, ask, gap=12).replace("padding: 22px 28px 0", "padding: 14px 18px 0"), "", True)
    rest = group("Meanwhile", "nothing else has stopped", piece(p, 33, "review", "Bobbin", "", "Being checked", first=True), piece(p, 34, "progress", "Niddy", "", "Working, 31 min"))
    items = [step(p, "undo", "Sent NON-21 back for the third time", "3:02 PM"),
        said(p, "it", "The third try was close. Weld asks for comments page by page, and doesn’t notice when one is on two pages."),
        said(p, "it", "I’d give it to Merino, with all that Weld wrote. The question is beside this, and in Waiting on you."),
        said(p, "you", "Are the 9 double ones dangerous?"), said(p, "it", "No. They are only in the test copy. Nothing in Linear or in your real issues has changed.")]
    return planpage(p, "Three tries that didn’t work", plan(head, ask, rest, gap=16), planchat(p, items, "Between messages it uses nothing of your plan."))

# ------------------------------------------------ 12. The log, with the reason for each step
LOG = [("3:02 PM", "undo", "Sent NON-21 back for the third time", LEAD, "“All 264 are there, but 9 comments came twice.”"),
       ("2:42 PM", "rooms", "Asked Niddy and Bobbin to help Weld", LEAD, "“Both know Linear by now.”"),
       ("1:55 PM", "undo", "Sent NON-21 back to Weld", LEAD, "“Only 212 of the 264 issues had come over. It has to count both sides first.”"),
       ("1:21 PM", "start", "Started Weld, Bobbin and Niddy", "", "NON-32 was proven, and nothing else held them up. Your yes allows 4 at once."),
       ("1:20 PM", "pr", "Merged pull request 32", "Fred", "You merged it yourself. Every check had passed, and Madder had proven it."),
       ("1:06 PM", "start", "Started Shetland on NON-32", "", "It is the first step, and nothing blocks it."),
       ("1:05 PM", "check", "Said yes to the plan", "Fred", "6 steps, at most 4 agents at once, for 7 days."),
       ("1:02 PM", "list", "Wrote the plan", LEAD, "“The copy comes first, so that nothing can get lost.”")]
def LeadLog():
    p = Page()
    def row(i, when, ic, t, who, why):
        by = f'{p.av(who, 22)}<span style="{B}">{"You" if who == "Fred" else who}</span>' if who else f'<span style="width: 22px; display: flex; justify-content: center">{MARK_(18)}</span><span style="{B}">A rule</span>'
        return f'<li style="{"border-top: 1px solid var(--line)" if i else ""}"><a style="display: flex; align-items: center; gap: 14px; min-height: 63px; box-sizing: border-box; padding: 8px 14px 9px 16px"><span style="flex: none; width: 56px; {SMALL}; {MUT}">{when}</span>{p.ic(ic, 18, MUT)}<span style="flex: 1; min-width: 0; line-height: 1.42"><span style="font-size: 15px; {B}">{t}</span><br><span style="{MUT}">{why}</span></span><span style="flex: none; width: 104px; display: flex; align-items: center; gap: 9px">{by}</span><span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span></a></li>'
    rows = f'<ol aria-label="What happened" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{"".join(row(i, *x) for i, x in enumerate(LOG))}</ol>'
    crumb_ = f'<p style="margin: 0 0 3px; {SMALL}"><a href="GoalRun.dc.html" style="{B}; color: var(--acc)">Plan</a></p>'
    top = f'<div style="display: flex; align-items: center; gap: 14px; margin-bottom: 18px">{p.av(LEAD, 48)}<div style="flex: 1">{crumb_}<h2 style="margin: 0; font-size: 21px; line-height: 1.25; font-weight: 700">What happened, and why</h2></div></div>'
    foot = f'<p style="margin: 13px 2px 0; {SMALL}; line-height: 1.5; {MUT}">Words in quotation marks are {LEAD}’s own. Press a line to open what it is about.</p>'
    left = f'<div style="flex: 1; min-width: 0; overflow: hidden; display: flex; justify-content: center; padding: 26px 40px 0"><div style="width: 860px; max-width: 100%">{top}<h3 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">Today</h3>{rows}{foot}</div></div>'
    return planpage(p, "The log of a goal, with the reasons", left)
def MARK_(size): return re.sub(r'width="\d+" height="\d+"', f'width="{size}" height="{size}"', MARK, count=1)

# ------------------------------------------------ What the canvas shows
def dark_(name, title): return (name + "Dark", title + ", dark", dark(name, title + ", dark"), False)
def small_one(name, title, draw): return (name + "Small", title + ", smallest window", lambda: draw(True), True)
LM = [
 [("LeadBoard", "The orchestrator beside the board, and what it changed", LeadBoard, False), ("LeadIssue", "The orchestrator beside an issue", LeadIssue, False), ("LeadOffers", "A button that it offers, and a question of its own", LeadOffers, False),
  dark_("LeadBoard", "The orchestrator beside the board"), small_one("LeadBoard", "The orchestrator beside the board", LeadBoard), small_one("LeadIssue", "The orchestrator beside an issue", LeadIssue)],
 [("LeadNotes", "Notes become issues", LeadNotes, False), ("LeadGoal", "A goal while you write it", LeadGoal, False), dark_("LeadNotes", "Notes become issues"), small_one("LeadNotes", "Notes become issues", LeadNotes), small_one("LeadGoal", "A goal while you write it", LeadGoal)],
 [("LeadYes", "The whole plan, and your yes", LeadYes, False), ("LeadChanged", "What changed since your yes", LeadChanged, False), ("LeadFew", "A crew that is too small for the plan", LeadFew, False), ("LeadLog", "The log of a goal, with the reasons", LeadLog, False), dark_("LeadYes", "The whole plan, and your yes"), small_one("LeadYes", "The whole plan, and your yes", LeadYes)],
 [("LeadPaused", "A goal that you paused, and an agent that rests", LeadPaused, False), ("LeadStopped", "A goal after you stopped everything", LeadStopped, False), ("LeadFailed", "Three tries that didn’t work", LeadFailed, False), ("LeadMainFails", "The main branch fails a check", LeadMainFails, False), dark_("LeadStopped", "A goal after you stopped everything"), dark_("LeadFailed", "Three tries that didn’t work"), small_one("LeadFailed", "Three tries that didn’t work", LeadFailed)],
]
LM = [[(name, title, five(draw), small) for name, title, draw, small in row] for row in LM]
