"""Stage 3, a team moves over from Linear for real: the rehearsal in the practice copy, what has to be so first,
the report with both sides counted, the yes, the few minutes in which nothing new is taken, what came of it, and the way back.
Nothing is ever written to Linear. The rehearsal has the bar of the practice copy (`BarPractice`)."""
from kit import *
from accounts import LINK, footer, title
from daily import CARET, page
from github import mono, over
from github_issues import point, points
from rest import ONBAR, bar
from screens import H2, MUT

STEPS = ["Before it starts", "Get everything", "Look at the report", "Your yes", "The last minutes", "Website is here"]
def mover(p, n, head, text, inner, foot="", small=False, wide=800, name="Moving Website", here="progress"):
    """One step. At the left all of them, with the marks that issues have too. `n`: where it is; 6 is the end. `here`: the mark of that step."""
    def step(i, t):
        st = "done" if i < n else here if i == n else "todo"
        return f'<li {"aria-current=\"step\"" if i == n else ""} style="display: flex; align-items: center; gap: 11px; min-height: 36px; padding: 0 10px; border-radius: 7px; {"background: var(--sel); --ko: var(--sel); font-weight: 600" if i == n else "" if i < n else MUT}">{p.st(st)}<span>{t}</span></li>'
    left = f'<nav aria-label="{name}" style="--ko: var(--side); flex: 0 0 {224 if small else 244}px; box-sizing: border-box; padding: 14px 10px; display: flex; flex-direction: column; gap: 24px"><div style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 10px">{MARK}<span style="font-size: 16px; font-weight: 700">{name}</span></div><ol style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px">{"".join(step(i, t) for i, t in enumerate(STEPS))}</ol><p style="margin: auto 10px 4px; font-size: 13px; line-height: 1.5; {MUT}">Nothing is ever changed in Linear. You can go back to it at any time.</p></nav>'
    pad = "22px 26px 0" if small else "38px 44px 0"
    bottom = f'<div style="flex: none; border-top: 1px solid var(--line); padding: {"11px 26px" if small else "14px 44px"}; display: flex; justify-content: center"><div style="width: {wide}px; max-width: 100%; display: flex; align-items: center; gap: 9px">{foot}</div></div>' if foot else ""
    mid = f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: {pad}"><div style="width: {wide}px; max-width: 100%"><h1 style="margin: 0; font-size: {22 if small else 26}px; line-height: 1.2; font-weight: 700">{head}</h1><p style="margin: 7px 0 {14 if small else 20}px; font-size: 15px; line-height: 1.55; text-wrap: pretty">{text}</p>{inner}</div></div>{bottom}'
    return left + main(mid).replace("flex: 999 1 560px", "flex: 1")
def frame(rows, extra=""): return f'<ul style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden; {extra}">{"".join(rows)}</ul>'
def item(lead, t, d="", right="", first=False, high=46):
    more = f'<br><span style="{MUT}">{d}</span>' if d else ""
    return f'<li style="display: flex; align-items: center; gap: 13px; min-height: {high}px; box-sizing: border-box; padding: 8px 15px{"" if first else "; border-top: 1px solid var(--line)"}">{lead}<span style="flex: 1; min-width: 0; line-height: 1.45"><strong>{t}</strong>{more}</span>{right}</li>'
slot = lambda x: f'<span style="flex: none; width: 20px; display: grid; place-items: center">{x}</span>'
GO = PRIM + "; height: 36px; padding: 0 16px"
small_ = lambda t: f'<span style="flex: 1; font-size: 13px; line-height: 1.45; {MUT}">{t}</span>'

# ------------------------------------------------ Before
def MoveReady():
    p = Page()
    ok = p.st("done", 20)
    b = lambda t: f'<button style="{SEC}; height: 30px">{t}</button>'
    rows = [item(ok, "You rehearsed it", "The whole way in and back, in the practice copy, on December 24. That counts for 7 days.", b("Open the practice copy"), True, 62),
            item(ok, "Nothing was missing", "In Linear and in the copy there was the same number of everything.", b("Show the report"), high=62),
            item(ok, "You compared 20 issues by eye", "Picked by chance. You said “Right” to all 20.", high=62),
            item(ok, "Your backups go to a second place, too", "The last one there is from today, 1:10 PM.", high=62)]
    then = f'<section style="margin-top: 24px">{H2("What happens then")}{points([point(p, "cloud", "--mut", "<strong>First, everything is fetched from Linear.</strong> That took 38 minutes in the rehearsal. Everybody works on in Linear meanwhile."), point(p, "search", "--mut", "<strong>Then you look at the report,</strong> and say yes or no. Until your yes, nothing has moved."), point(p, "pause", "--mut", "<strong>After your yes, nobody can take new work in Website for a few minutes,</strong> 15 at most. Your other teams don’t notice.")], "margin-top: 6px")}</section>'
    return page("The move from Linear: before it starts", p, mover(p, 0, "Bring Website over from Linear", "The team Website moves here with everything it has. From then on, its work is here and no longer in Linear.", frame(rows) + then, f'{small_("Choose a quiet hour. You can stop at any step.")}<button style="{SEC}; height: 36px">Not now</button><button style="{GO}">Get everything</button>'))

# ------------------------------------------------ The report
KINDS = [("Issues", "96 of them archived", "412"), ("Comments", "", "1,873"), ("Files", "1.9 GB", "214"), ("Ties between issues", "blocks, belongs to, the same as", "167"), ("Projects and milestones", "", "23"), ("Labels", "", "31"), ("Documents", "", "12"), ("What happened to each issue", "its history", "9,406"), ("Cycles, reactions", "kept whole, but not shown yet", "362")]
def report(p, small=False):
    th = lambda t, al="right", w="": f'<th scope="col" style="padding: 9px 15px 8px; text-align: {al}; font-size: 13px; font-weight: 500; {MUT}{f"; width: {w}" if w else ""}">{t}</th>'
    def tr(t, d, n):
        kept = "not shown" in d
        mark = p.ic("folder", 17, MUT) if kept else p.ic("check", 17, "color: var(--done)")
        return f'<tr style="border-top: 1px solid var(--line)"><td style="padding: {5 if small else 7}px 15px"><strong>{t}</strong>{f" <span style=\"font-size: 13px; {MUT}\">{d}</span>" if d else ""}</td><td style="padding: 0 15px; text-align: right; font-variant-numeric: tabular-nums">{n}</td><td style="padding: 0 15px; text-align: right; font-variant-numeric: tabular-nums">{n}</td><td style="padding: 0 15px 0 0; text-align: right"><span style="display: inline-flex; vertical-align: middle">{mark}</span></td></tr>'
    return f'<div style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden"><table style="width: 100%; border-collapse: collapse; line-height: 1.45"><thead><tr>{th("", "left")}{th("In Linear", w="92px")}{th("Here", w="80px")}{th("", w="34px")}</tr></thead><tbody>{"".join(tr(*k) for k in KINDS)}</tbody></table></div>'
def result(p): return f'<p role="status" style="margin: 0 0 13px; display: flex; align-items: center; gap: 10px; font-size: 17px; font-weight: 700">{p.st("done", 22)}Nothing is missing.<span style="font-size: 14px; font-weight: 400; {MUT}">Both sides were counted anew after everything had arrived.</span></p>'
def notes(p, trial=False):
    late = "<strong>5 issues were changed in Linear meanwhile.</strong> That isn’t missing. They come along in the last minutes."
    return points([point(p, "away", "--prog", late), point(p, "pr", "--done", "<strong>7 pull requests are open on GitHub,</strong> and all 7 found their issue."), point(p, "trash", "--mut", "<strong>7 issues are in Linear’s trash.</strong> They are counted apart, and stay there.")], "margin-top: 14px")
def MoveReport(small=False):
    p = Page()
    text = "This is what is in Linear, and what arrived. Nobody sees it here yet, and until your yes only Linear counts."
    foot = f'{small_("It took 38 minutes.")}<button style="{SEC}; height: 36px">Save the report</button><button style="{SEC}; height: 36px">Compare 20</button><button style="{GO}">Go on</button>'
    return page("The move from Linear: the report", p, mover(p, 2, "Everything has arrived", text, result(p) + report(p, small) + notes(p), foot, small), small)
def MoveTry():
    """The rehearsal: the same steps and the same report, under the bar of the practice copy."""
    p = Page()
    b = bar(p, "--rev", "cloud", "Practice copy of Linear, a rehearsal", "Nothing in here is real. Linear, your real board and your agents never notice.", f'<button style="{ONBAR}">Close</button>')
    foot = f'{small_("The rehearsal goes the same way as the real move, step by step, and back again at the end.")}<button style="{SEC}; height: 36px">Compare 20</button><button style="{GO}">Go on with the rehearsal</button>'
    return page("The move from Linear: the rehearsal", p, over(b, mover(p, 2, "Everything has arrived", "This is what is in Linear, and what arrived in the practice copy.", result(p) + report(p) + notes(p), foot, name="Rehearsing Website")))

# ------------------------------------------------ The yes
def MoveYes():
    p = Page()
    away = f'<span style="flex: none; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 8px; background: var(--well); --ko: var(--well)">{p.ic("nobody", 18, MUT)}</span>'
    has_ = lambda lead, who, n, t, d, i, on: item(tick(p, on) + lead, who, "", f'<span style="flex: none; width: 58px; font-size: 13px; {MUT}">WEB-{n}</span><span style="flex: none; width: 250px; font-weight: 500">{t}</span><span style="flex: none; width: 210px; font-size: 13px; {MUT}">{d}</span>', not i, 42)
    holders = f'<section>{H2("Who works on what")}<p style="margin: 2px 0 8px; {MUT}">Whoever is ticked keeps the issue and goes on with it. The others leave a note, and their issue is free.</p>{frame([has_(p.av("Shetland", 28), "Shetland", 88, "New pictures for the front page", "Changed 4 min ago", 0, True), has_(p.av("Bobbin", 28), "Bobbin", 91, "Links that lead nowhere", "Changed 20 min ago", 1, True), has_(away, "agent-7", 64, "Faster on slow connections", "Not in your crew. Quiet for 9 days", 2, False)])}</section>'
    asks = f'<section style="margin-top: 18px">{H2("Questions that are still open")}<p style="margin: 2px 0 8px; {MUT}">Linear doesn’t keep these apart, so put in what an agent still waits for. Each one goes to Waiting on you.</p><div>{frame([item(p.ic("waiting", 19, "color: var(--ask)"), "“Which of the two logos goes on the front page?”", "", f"<span style=\"font-size: 13px; {MUT}\">Shetland, WEB-88</span>", True, 42)])}</div><button style="{LINK}; margin-top: 8px">Add another</button></section>'
    b = lambda t: f'<button style="{SEC}; height: 30px">{t}</button>'
    file_ = f'<section style="margin-top: 18px">{H2("What changes on your Mac")}<div style="margin-top: 8px">{frame([item(slot(p.ic("file", 19, MUT)), "One small file: " + mono("~/bin/tracker"), "Your agents use this command. For Website it then leads here, for all other teams to Linear, as before. It can be put back exactly.", b("Show the change"), True, 62), item(slot(tick(p, True)), "I closed the other ways into Linear for Website", "The connection to Linear in each agent’s program, and Linear’s own link to GitHub. Nonlinear can’t see those.", high=62)])}</div></section>'
    typed = f'<label for="web" style="flex: 1; font-weight: 600; line-height: 1.4">Type WEB to say yes<br><span style="font-size: 13px; font-weight: 400; {MUT}">From then on nobody can take new work in Website, for 15 minutes at most.</span></label><span id="web" style="box-sizing: border-box; width: 96px; height: 38px; padding: 8px 12px; border: 1px solid var(--acc); border-radius: 8px; background: var(--card); font-size: 15px; line-height: 20px; font-weight: 700">WEB{CARET}</span><button style="{GO}">Move Website now</button>'
    return page("The move from Linear: your yes", p, mover(p, 3, "Move Website now?", "Nothing is missing. These are the last things to look at.", holders + asks + file_, typed))

# ------------------------------------------------ The last minutes, and what came of it
def MovePause():
    p = Page()
    st = lambda k, t, d, right="", i=1: item(p.st(k, 20), t, d, f'<span style="font-size: 13px; {MUT}">{right}</span>', not i, 58)
    clock = f'<div role="timer" style="display: flex; align-items: center; gap: 18px; margin-bottom: 18px; padding: 15px 20px; border-radius: 11px; background: var(--soft); --ko: var(--soft)"><span style="font-size: 34px; line-height: 1; font-weight: 700; font-variant-numeric: tabular-nums">12:40</span><span style="flex: 1; line-height: 1.5"><strong>Nobody can take new work in Website now.</strong><br>If it isn’t finished when this reaches 1:00, it stops by itself, and Linear still counts.</span></div>'
    rows = [st("done", "The command leads here", "Reading goes on. Changes wait: “Try again in a few minutes.”", "2:58 PM", 0), st("done", "What was changed in Linear since", "5 issues and 3 comments came along.", "2:59 PM"),
            st("progress", "Counting both sides once more", "7,300 of 12,503 looked at.", "Now"), st("todo", "From then on, Website counts here", "Shetland and Bobbin keep what they have. The open question goes to Waiting on you.")]
    foot = f'{small_("If you stop, it is as if nothing had happened.")}<button style="{SEC}; height: 36px">Stop the move</button>'
    return page("The move from Linear: the last minutes", p, mover(p, 4, "Website is moving", "This page does the rest. You don’t have to stay here.", clock + frame(rows), foot))
def donepage(p, when="today"):
    fact = lambda n, t: f'<div style="flex: 1; padding: 14px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card)"><div style="font-size: 25px; line-height: 1.2; font-weight: 700; font-variant-numeric: tabular-nums">{n}</div><div style="line-height: 1.45; {MUT}">{t}</div></div>'
    facts = f'<div style="display: flex; gap: 11px; margin-bottom: 22px">{fact("12,503", "things in Linear, and all of them here")}{fact("4 min", "in which nobody could take new work")}{fact("2", "agents went on with what they had")}{fact("1", "question is in Waiting on you")}</div>'
    now = f'<section>{H2("From now on")}{points([point(p, "home", "--done", "<strong>Website’s work is here.</strong> Your agents use the same command as before, and it leads here."), point(p, "search", "--mut", "<strong>For a week, Nonlinear looks into Linear once a day,</strong> only to read. If somebody still changed something there, you find it in your Inbox."), point(p, "cloud", "--mut", "<strong>Linear is as it was at 3:02 PM.</strong> Nothing in it was changed or removed."), point(p, "undo", "--mut", "<strong>You can go back at any time.</strong> The longer you wait, the more has to be entered in Linear by hand.")], "margin-top: 6px")}</section>'
    foot = f'<button style="{SEC}; height: 36px">{p.ic("undo", 16)}Go back to Linear…</button><span style="flex: 1"></span><button style="{SEC}; height: 36px">Save the report</button><button style="{GO}">Open Website</button>'
    return mover(p, 6, "Website is here", f"It moved {when} at 3:02 PM. Nothing is missing.", facts + now, foot)
def MoveDone():
    p = Page()
    return page("The move from Linear: done", p, donepage(p))
def MoveStopped():
    p = Page()
    miss = frame([item(p.ic("comment", 19, "color: var(--stuck)"), "1 comment on WEB-57, from December 2", "Linear has it, and it isn’t here. Linear’s answer broke off in the middle of it.", f'<button style="{SEC}; height: 30px">Open it in Linear</button>', True, 62)])
    say = f'<section style="margin-top: 22px">{H2("How it is now")}{points([point(p, "check", "--done", "<strong>Linear still counts.</strong> The command leads there again, and everybody can take new work."), point(p, "away", "--mut", "<strong>All that agents noticed</strong> was a pause of 4 minutes. What they had stayed theirs."), point(p, "folder", "--mut", "<strong>What was fetched is kept.</strong> The next try only gets what is new.")], "margin-top: 6px")}</section>'
    foot = f'{small_("An agent can look into this. It is best to repair it before you try again.")}<button style="{SEC}; height: 36px">Show the report</button><button style="{SEC}; height: 36px">Try again</button><button style="{GO}">{p.ic("plus", 16)}Make an issue of it</button>'
    return page("The move from Linear: it stopped by itself", p, mover(p, 4, "Website didn’t move", "One thing was missing at the last count, so Nonlinear stopped by itself. Nothing is lost.", miss + say, foot, here="stuck"))

# ------------------------------------------------ The way back
def MoveBack():
    p = Page()
    n = lambda k, t: f'<span style="display: flex; align-items: baseline; gap: 6px"><strong style="font-size: 17px; font-variant-numeric: tabular-nums">{k}</strong>{t}</span>'
    since = f'<section style="padding: 12px 15px 13px; border-radius: 10px; background: var(--well); --ko: var(--well)"><div style="display: flex; align-items: center; gap: 12px"><h3 style="flex: 1; margin: 0; font-size: 14px; font-weight: 700">Since the move, 3 days ago</h3><button style="{LINK}">Show the list</button></div><div style="margin: 6px 0 7px; display: flex; gap: 24px">{n(6, "new issues")}{n(14, "changed")}{n(31, "comments")}{n(4, "finished")}</div><p style="margin: 0; line-height: 1.5">Linear doesn’t know about these. They are saved as a list, so that you or an agent can enter them there.</p></section>'
    pts = points([point(p, "cloud", "--mut", "<strong>Linear counts again,</strong> as it was on December 26 at 3:02 PM. The command leads there."), point(p, "crew", "--mut", "<strong>Shetland and Bobbin stop here.</strong> What they have found out so far is written down on their issues."), point(p, "home", "--mut", "<strong>Website stays here to look at,</strong> as WEBOLD. Nobody can change it any more."), point(p, "tag", "--prog", "<strong>Numbers can come twice.</strong> Linear may give WEB-413 to another issue. The list marks those.")], "margin-top: 10px")
    typed = f'<label style="display: flex; align-items: center; gap: 12px; margin-top: 12px; font-weight: 600"><span style="flex: 1">Type WEB to go back</span><span style="box-sizing: border-box; width: 110px; height: 36px; padding: 7px 12px; border: 1px solid var(--acc); border-radius: 8px; line-height: 20px; {MUT}">{CARET}</span></label>'
    d = dialog("Go back to Linear with Website?", 570, title("Go back to Linear with Website?") + f'<div style="padding: 12px 20px 17px">{since}{pts}{typed}</div>' + footer("You can try the move again later, from the beginning.", "Stay here", f'<button aria-disabled="true" style="{PRIM}; opacity: .42">Go back to Linear</button>'))
    return page("The move from Linear: the way back", p, donepage(p, "on December 26") + veil(d, 120))

# name: (title on the canvas, how it is drawn, small)
G = [
 [("MoveTry", "The move from Linear: the rehearsal", MoveTry, False), ("MoveReady", "The move from Linear: before it starts", MoveReady, False), ("MoveReport", "The move from Linear: the report", MoveReport, False), ("MoveYes", "The move from Linear: your yes", MoveYes, False), ("MoveReportSmall", "The move from Linear: the report, smallest window", lambda: MoveReport(True), True)],
 [("MovePause", "The move from Linear: the last minutes", MovePause, False), ("MoveDone", "The move from Linear: done", MoveDone, False), ("MoveStopped", "The move from Linear: it stopped by itself", MoveStopped, False), ("MoveBack", "The move from Linear: the way back", MoveBack, False)],
]
