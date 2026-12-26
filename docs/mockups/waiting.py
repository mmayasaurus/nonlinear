"""Group E of stage 1b: Waiting on you. It takes the place of the older drawing `Waiting`: the same page,
with everything that can wait there: a question, a check, an answer that an agent passed on, a notice of Nonlinear itself."""
from kit import *
from board import ISS, file_link, issue_link, link
from daily import CARET, dark, page
from issue import FILE, meansline, still, ul
from needs_you import HIDDEN, field
from screens import H2, MUT, top

# ------------------------------------------------ The list at the left
def ours(size):
    """Nonlinear itself, where an agent would have its portrait."""
    return f'<span role="img" aria-label="Nonlinear" style="flex: none; width: {size}px; height: {size}px; display: grid; place-items: center; box-sizing: border-box; border: 1px solid var(--line); border-radius: {round(size * .3)}px; background: var(--card)">{MARK.replace("width=" + chr(34) + "24" + chr(34) + " height=" + chr(34) + "24" + chr(34), f"width={chr(34)}{round(size * .7)}{chr(34)} height={chr(34)}{round(size * .7)}{chr(34)}")}</span>'
def one(face, who, when, t, on=False, more="", over=False, to=""):
    """One thing that waits. `over`: it doesn't any more. `to`: its address, if it is drawn."""
    look = "background: var(--sel); --ko: var(--sel)" if on else ""
    return f'<a {to} {"aria-current=\"true\"" if on else ""} style="display: flex; gap: 11px; padding: 9px 12px 10px; border-radius: 9px; {look}"><span style="display: flex; align-self: flex-start{"; opacity: .6" if over else ""}">{face}</span><span style="flex: 1; min-width: 0"><span style="display: flex; justify-content: space-between; gap: 10px; font-size: 13px; {MUT}"><span>{who}</span><span style="white-space: nowrap">{when}</span></span><span style="display: block; margin-top: 1px; line-height: 1.35; {"font-weight: 600" if not over else MUT}">{t}</span>{more}</span></a>'
def part(t, rows, count=True):
    n = f' <span style="font-weight: 400">{len(rows)}</span>' if count else ""
    return f'<section><h2 style="margin: 0; padding: 0 12px 3px; font-size: 13px; font-weight: 500; {MUT}">{t}{n}</h2>{"".join(rows)}</section>'
def waits(p, on, small=False, trouble=False):
    """Everything that waits. `on`: which one is open. `trouble`: Nonlinear itself has something to say."""
    av = lambda n: p.av(n, 32)
    said = lambda t: f'<span style="display: block; margin-top: 2px; font-size: 13px; {MUT}">{t}</span>'
    out = []
    if trouble: out.append(part("From Nonlinear", [one(ours(32), "Nonlinear", "4 min", "The second backup folder can’t be reached", on == "notice", to=link("WaitingNotice"))]))
    out.append(part("To answer", [one(av("Jacob"), "Jacob, NON-15", "8 min", "Should answered questions stay in the inbox for a day?", on == "ask", to=link("WaitingAsk")), one(av("Weld"), "Weld, NON-21", "25 min", "The import failed three times. Keep trying, or hand it over?", to=issue_link(21)),
                                  one(av("Romney"), "Romney, NON-9", "1 hr", "Which pencil line do you like: thin or medium?")]))
    out.append(part("To check", [one(av("Merino"), "Merino, NON-6", "Yesterday", ISS[6][2], on == "check", to=link("WaitingCheck"))]))
    out.append(part("Passed on for you", [one(av("Merino"), "Merino, NON-6", "20 min", "OK to remove 3 finished worktrees?", on == "said", said("“Yes, remove them.”"), to=link("WaitingSaid"))], False))
    if not small: out.append(part("Over", [one(ours(32), "Nonlinear", "1:12 PM", "The last backup didn’t work", more=said("It works again."), over=True), one(av("Niddy"), "Niddy, NON-34", "11:05 AM", "May two labels of Linear become one of ours?", more=said("You: “Yes, if the name is the same.”"), over=True)], False))
    return f'<section aria-label="What waits for you" style="flex: 0 0 {300 if small else 390}px; box-sizing: border-box; padding: {12 if small else 14}px 10px 0; border-right: 1px solid var(--line); overflow: hidden; display: flex; flex-direction: column; gap: {10 if small else 14}px">{"".join(out)}</section>'

# ------------------------------------------------ What is open at the right
def opened(p, small, face, who, about, title_, inner, foot=""):
    """Who it comes from, about which issue, what it is, and at the bottom what you can do."""
    pad = 26 if small else 44
    at = f'<a {issue_link(int(re.search("NON-([0-9]+)", about)[1]))} style="{MUT}; text-decoration: underline">{about}</a>' if about else ""
    head = f'<div style="display: flex; align-items: center; gap: 14px">{face}<div style="min-width: 0; line-height: 1.4"><div style="font-size: 15px; font-weight: 700">{who}</div>{at}</div></div>'
    h2 = f'<h2 style="margin: 0; max-width: 26em; font-size: {20 if small else 25}px; line-height: 1.22; font-weight: 700; text-wrap: balance">{title_}</h2>'
    bar = f'<div style="flex: none; box-sizing: border-box; padding: {"12px 26px 14px" if small else "15px 44px 20px"}; border-top: 1px solid var(--line)"><div style="max-width: 660px">{foot}</div></div>' if foot else ""
    return f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column"><article style="flex: 1; min-height: 0; overflow: hidden; box-sizing: border-box; padding: {"20px" if small else "32px"} {pad}px 0; display: flex; flex-direction: column; gap: {15 if small else 20}px">{head}<div style="flex: none; display: flex; flex-direction: column; gap: {9 if small else 11}px">{h2}{inner[0]}</div>{"".join(inner[1:])}</article>{bar}</div>'
def body_(t): return f'<p style="margin: 0; max-width: 62ch; font-size: 15px; line-height: 1.55">{t}</p>'
def note(t): return f'<p style="margin: 0; max-width: 72ch; font-size: 13px; line-height: 1.5; {MUT}">{t}</p>'
def frame(p, on, right, small=False, trouble=False):
    n = 5 if trouble else 4
    since = "the oldest since yesterday"
    side = sidebar(p, "waiting", small)
    if trouble: side = side.replace('text-align: center">4</span>', 'text-align: center">5</span>', 1)
    return side + main(top("Waiting on you", f"{n} things, {since}") + f'<div style="flex: 1; min-height: 0; display: flex">{waits(p, on, small, trouble)}{right}</div>')

# ------------------------------------------------ A question
def choice(t, d, best=""):
    """One way to answer. `best`: whose pick it is."""
    tag = f'<span style="font-size: 13px; font-weight: 600; color: var(--acc)">{best}’s pick</span>' if best else ""
    return f'<button style="display: flex; flex-direction: column; gap: 3px; padding: 14px 16px; text-align: left; border: 1px solid var({"--acc" if best else "--line"}); border-radius: 9px; background: var({"--soft" if best else "--card"})"><span style="display: flex; justify-content: space-between; gap: 12px"><span style="font-size: 15px; font-weight: 700">{t}</span>{tag}</span><span style="{"color: var(--ink)" if best else MUT}">{d}</span></button>'
def WaitingAsk():
    p = Page()
    ways = f'<div style="flex: none; max-width: 640px; display: flex; flex-direction: column; gap: 9px">{choice("Keep them for a day", "Greyed out at the bottom, then gone.", "Jacob")}{choice("Remove them right away", "You can still find them on their issue.")}{field(p, "own", "Or say it your way", "send", "Answer")}</div>'
    right = opened(p, False, p.av("Jacob", 52), "Jacob is asking", "NON-15, Waiting on you inbox", "Should answered questions stay in the inbox for a day?",
        [body_("“Keeping them makes it easy to change your mind. Removing them right away keeps the list short. I’d keep them, greyed out at the bottom, so they never get in your way.”"), ways, note("Jacob hears it at its next step. Your answer is also kept with the decisions of this project, where every agent can find it.<br>What happens meanwhile: “I go on with the order of the list.”")])
    return page("Waiting on you: a question", p, frame(p, "ask", right))

# ------------------------------------------------ A check
def shot(p, name, film=False, high=150):
    """A small picture of a file: here it is the board. A film plays where it stands."""
    bar = lambda w, c="--line": f'<span style="display: block; width: {w}; height: 5px; border-radius: 3px; background: var({c})"></span>'
    card_ = lambda c: f'<span style="display: flex; flex-direction: column; gap: 5px; padding: 7px; border-radius: 4px; background: var(--card)">{bar("82%", "--mut")}{bar("55%")}{bar("24%", c)}</span>'
    cols = "".join(f'<span style="flex: 1; display: flex; flex-direction: column; gap: 5px; padding: 5px; border-radius: 5px; background: var(--sel)">{"".join(card_(c) for c in cs)}</span>' for cs in (["--prog", "--rev"], ["--rev"], ["--done", "--prog"]))
    if film: return f'<div style="flex: 1; min-width: 0">{still(p, name, "0:21", f"<div aria-hidden=\"true\" style=\"display: flex; gap: 6px; height: 100%; box-sizing: border-box; padding: 13px 14px 0\">{cols}</div>", high)}</div>'
    return f'<a {file_link(name)} style="flex: 1; min-width: 0; border: 1px solid var(--line); border-radius: 9px; overflow: hidden; background: var(--card); --ko: var(--card)"><span style="position: relative; display: flex; gap: 6px; height: {high}px; box-sizing: border-box; padding: 13px 14px 0; background: var(--well)">{cols}</span><span style="display: flex; align-items: center; gap: 8px; padding: 7px 12px; border-top: 1px solid var(--line); font-weight: 600">{p.ic("proof", 18, "color: var(--acc)")}{name}</span></a>'
def verdict(p, small, back=False):
    """What you can say about it. `back`: it goes back, and you say what is missing."""
    if back:
        text = f'<label for="miss" style="display: block; margin-bottom: 6px; font-weight: 600">What is missing?</label><div id="miss" role="textbox" style="box-sizing: border-box; min-height: {58 if small else 66}px; padding: 9px 13px; border: 1px solid var(--acc); border-radius: 9px; background: var(--card); font-size: 15px; line-height: 1.5">After I undo a label, the card still shows it until I open the issue again.{CARET}</div>'
        return f'{text}<div style="margin-top: 11px; display: flex; align-items: center; gap: 8px"><p style="flex: 1; margin: 0; font-size: 13px; line-height: 1.45; {MUT}">It goes back to To do with these words, for whoever takes it next.</p><button style="{SEC}">Cancel</button><button style="{PRIM}">Send it back</button></div>'
    box = f'<label for="saw" {HIDDEN}>What you saw</label><input id="saw" placeholder="{"What you saw" if small else "Say what you saw, if you like"}" style="flex: 1; min-width: 0; height: 36px; box-sizing: border-box; padding: 0 13px; border: 1px solid var(--line); border-radius: 8px; background: var(--card)">'
    return f'<div style="display: flex; align-items: center; gap: 8px">{box}<button style="{SEC}; height: 36px">{p.ic("undo", 16)}Send back…</button><button style="{PRIM}; height: 36px">{p.ic("check", 16)}Accept</button></div>'
def lines6(p):
    """What NON-6 has to do, each with its proof."""
    return [meansline(p, True, "Every change in the history has an Undo", f'Shown by Merino, yesterday, with {FILE("undo-on-the-board.mov")}'), meansline(p, True, "An undo can be undone", "Shown by Merino, yesterday: “40 changes, each one back and forth.”"),
             meansline(p, True, "If it has changed since, both values are shown", f'Shown by Merino, yesterday, with {FILE("both-values.png")}')]
SAID6 = "“Every change in the history has an Undo now. Claims and answers don’t, because an agent went on from there.”"
def only(p): return f'<p style="margin: 0; display: flex; align-items: center; gap: 7px; font-size: 13px; color: var(--merg); font-weight: 600">{p.ic("seal", 17)}Only you can accept it: it has the label “I want to see it”</p>'
def WaitingCheck(small=False, back=False):
    p = Page()
    why, said = only(p), body_(SAID6)
    proof = f'<section style="flex: none; max-width: 660px">{H2("Done means")}{ul(lines6(p))}</section>'
    pics = f'<div style="flex: none; max-width: 660px; display: flex; gap: 12px">{shot(p, "undo-on-the-board.mov", True, 96 if small else 150)}{shot(p, "both-values.png", False, 96 if small else 150)}</div>'
    right = opened(p, small, p.av("Merino", 44 if small else 52), "Merino finished this", "NON-6, with pull request 27, which is merged" if not small else "NON-6, with pull request 27", ISS[6][2], [f'{why}{said}', proof, pics], verdict(p, small, back))
    return page("Waiting on you: a check", p, frame(p, "check", right, small), small)

# ------------------------------------------------ An answer that an agent passed on
def WaitingSaid(small=False):
    p = Page()
    quote = f'<div style="flex: none; max-width: 640px; box-sizing: border-box; padding: 14px 18px 15px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)"><p style="margin: 0; font-size: 13px; {MUT}">What you answered in chat, as Merino tells it, today at 2:27&nbsp;PM</p><p style="margin: 4px 0 0; font-size: 17px; line-height: 1.45; font-weight: 600">“Yes, remove them.”</p></div>'
    acts = f'<div style="flex: none; display: flex; flex-wrap: wrap; gap: 8px"><button style="{SEC}">{p.ic("check", 16)}Yes, I said that</button><button style="{SEC}">{p.ic("undo", 16)}That’s not what I said</button></div>'
    right = opened(p, small, p.av("Merino", 44 if small else 52), "Merino passed on an answer of yours", "NON-6, " + ISS[6][2], "OK to remove 3 finished worktrees?", [body_("“All of it is merged, and they take 4 GB.”"), quote, acts, note("You don’t have to do anything: Merino goes on with this answer. If it isn’t what you said, the question is open again, and Merino is told.")])
    return page("Waiting on you: an answer that was passed on", p, frame(p, "said", right, small), small)

# ------------------------------------------------ A notice of Nonlinear itself
def WaitingNotice(small=False):
    p = Page()
    acts = f'<div style="flex: none; display: flex; flex-wrap: wrap; gap: 8px"><button style="{PRIM}">Choose another folder…</button>{"" if small else f"<a href=\"Backups.dc.html\" style=\"{SEC}; box-sizing: border-box\">Look at the backups</a>"}<button style="{BTN}; border: 0; background: none; {MUT}">Close it for now</button></div>'
    right = opened(p, small, ours(44 if small else 52), "Nonlinear itself has trouble", "", "The second backup folder can’t be reached", [body_("Connect the disk it’s on. If it is connected, check that it has free space and that you’re allowed to change the folder, or choose another folder. The backups on this Mac still work."), acts, note("This goes away by itself once the folder can be reached. If you close it and nothing changes, it comes back after a day.")])
    return page("Waiting on you: a notice of Nonlinear itself", p, frame(p, "notice", right, small, True), small)

# name: (title on the canvas, how it is drawn, small)
E = [
 [("WaitingAsk", "Waiting on you: a question", WaitingAsk, False), ("WaitingCheck", "Waiting on you: a check with its proof", WaitingCheck, False), ("WaitingBack", "Waiting on you: sending it back", lambda: WaitingCheck(back=True), False),
  ("WaitingCheckDark", "Waiting on you: a check, dark", dark("WaitingCheck", "Waiting on you: a check, dark"), False), ("WaitingCheckSmall", "Waiting on you: a check, smallest window", lambda: WaitingCheck(True), True)],
 [("WaitingSaid", "Waiting on you: an answer that was passed on", WaitingSaid, False), ("WaitingNotice", "Waiting on you: a notice of Nonlinear itself", WaitingNotice, False), ("WaitingNoticeDark", "Waiting on you: a notice, dark", dark("WaitingNotice", "Waiting on you: a notice, dark"), False),
  ("WaitingSaidSmall", "Waiting on you: an answer that was passed on, smallest window", lambda: WaitingSaid(True), True), ("WaitingNoticeSmall", "Waiting on you: a notice, smallest window", lambda: WaitingNotice(True), True)],
]
