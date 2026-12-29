"""Stage 9a, planning, second half (set planning2): what the answers in Triage open; rules, templates and forms;
an update being written; the graph when there is no day to say; what waits for another project; work that comes back;
votes; the next cycle and a finished one; and the pages with nothing on them yet."""
import datetime
from kit import *
from accounts import QUIET, footer, title
from board import ISS, chip, issue_link
from chats import SMALL, UL
from daily import CARET, DOWN, boardbody, igroup, irow, page, pick, plain, seg, switch
from issue import act, add, head, prop, value
from keys import rad
from planning import *
from planning import HERE, _told
from rest import nothing
from routing import B, changed, fold, info, named
from screens import H2, MUT, top
from teams import GRIP, adding, dot, form, more, row, write
from usage import BAR, GRAY, LINK
from waiting import note

ANSWERS_HIGH, NODAY_HIGH = 780, 760
STRONG = lambda t: f'<span style="{B}">{t}</span>'
def wide_sheet(p, name, h1, panels, cols, high, gap=22):
    """Several small states beside each other, without the window around them. `panels`: (what it is, a word beside it, what is in it). `high`: how high the sheet is."""
    one = lambda t, sub, inner: (f'<section style="min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 9px"><h2 style="margin: 0; padding: 0 2px; display: flex; align-items: center; gap: 9px; min-height: 22px; font-size: 15px; font-weight: 700">{t}<span style="{SMALL}; font-weight: 400; {MUT}">{sub}</span></h2>'
                                 f'<div style="flex: 1; min-height: 0; box-sizing: border-box; padding: 18px 20px; border: 1px solid var(--line); border-radius: 10px; background: var(--panel); --ko: var(--panel); overflow: hidden">{inner}</div></section>')
    body = f'<main style="flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 20px"><h1 style="margin: 0; font-size: 22px; line-height: 1.2; font-weight: 700">{h1}</h1><div style="flex: 1; min-height: 0; display: grid; grid-template-columns: repeat({cols}, minmax(0, 1fr)); grid-auto-rows: 1fr; gap: {gap}px">{"".join(one(*x) for x in panels)}</div></main>'
    return wrap(name, body, p, 1440, high, "box-sizing: border-box; height: 100vh; overflow: hidden; padding: 28px 32px 32px; display: flex; flex-direction: column")
def box(label, t, high=84, caret=True):
    """A field with several lines, being written in."""
    return f'<div role="textbox" aria-label="{label}" style="box-sizing: border-box; min-height: {high}px; padding: 10px 14px; border: 1px solid var(--{"acc" if caret else "line"}); border-radius: 9px; background: var(--card); font-size: 15px; line-height: 1.5">{t}{CARET if caret else ""}</div>'
def buttons(yes, no="Cancel"): return f'<div style="margin-top: 14px; display: flex; justify-content: flex-end; gap: 8px"><button style="{SEC}">{no}</button><button style="{PRIM}">{yes}</button></div>'
def small(t, top_=10): return f'<p style="margin: {top_}px 0 0; max-width: 72ch; {SMALL}; line-height: 1.5; {MUT}; text-wrap: pretty">{t}</p>'

# ------------------------------------------------ What the five answers open
def TriageAnswers():
    p = Page()
    menu = lambda rows: f'<div style="{POP}; box-shadow: none">{rows}</div>'
    two = lambda t, d: f'{t}<span style="display: block; {SMALL}; font-weight: 400; {MUT}">{d}</span>'
    take = menu(menuline(p.st("todo", 18), two("To do", "An agent can begin on it"), p.ic("check", 16, "color: var(--acc)"), True, "padding: 8px 10px") + menuline(p.st("backlog", 18), two("Backlog", "Not now, maybe later"), "", False, "padding: 8px 10px")) + small("The next one is open at once.", 14)
    lacks = f'<p style="margin: 0 0 12px; font-size: 15px; line-height: 1.5">Before it goes to To do, this team wants a priority.</p><div style="display: flex; gap: 6px">{"".join(pick(p.pri(k, 14), k.capitalize(), k == "high").replace("padding: 0 10px", "padding: 0 9px").replace("border: 1px solid var(--line)", "border: 1px solid var(--acc); box-shadow: inset 0 0 0 1px var(--acc)" if k == "high" else "border: 1px solid var(--line)") for k in ("urgent", "high", "medium", "low"))}</div>{small("What a team wants is set in its settings. At first it is nothing.", 14)}{buttons("Take it")}'
    why = box("Why not?", "Pictures are saved together with the whole copy of Linear. We don’t need them twice.") + small("Weld reads this at its next step. If somebody finds the same again, they get this answer.") + buttons("Decline it")
    like = [(44, "todo", "Attached files are left out", True), (33, "progress", ISS[33][2], False), (21, "progress", ISS[21][2], False), (32, "done", ISS[32][2], False)]
    found = "".join(menuline(p.st(st, 17), f'<span style="display: inline-block; width: 58px; {SMALL}; font-weight: 400; {MUT}">NON-{n}</span>{t}', "", on, "min-height: 36px") for n, st, t, on in like)
    same = f'<div style="{POP}; box-shadow: none"><div style="display: flex; align-items: center; gap: 10px; height: 36px; margin-bottom: 5px; padding: 0 9px; border-bottom: 1px solid var(--line)">{p.ic("search", 16, MUT)}<span style="flex: 1">{CARET}<span style="{MUT}"> Number or words</span></span></div><p style="margin: 4px 9px 5px; {SMALL}; {MUT}">Most similar</p>{found}</div>{small("Its text and its files stay, and the two link to each other.")}'
    days = [("Tomorrow", "December 17"), ("On Monday", "December 21"), ("In a month", "January 16"), ("Pick a day…", ""), ("No end", "")]
    away = menu("".join(menuline(p.ic("calendar" if i < 4 else "away", 16, MUT), t, f'<span style="{SMALL}; {MUT}">{d}</span>', i == 1) for i, (t, d) in enumerate(days))) + small("It comes back that day, or as soon as somebody writes something on it.")
    ask = box("What do you want to know?", "Can the pictures be fetched again later, or only now?") + small("Weld hears it at its next step. Until you take it or decline it, it stays in Triage.") + buttons("Ask Weld")
    panels = [("Take it", "where it goes", take), ("Decline…", "why not?", why), ("Duplicate…", "of which one?", same), ("Put away…", "until when?", away), ("Ask back…", "what do you want to know?", ask), ("Take it", "when something is missing", lacks)]
    return wide_sheet(p, "Triage: what each answer opens", "Triage: what each answer opens", panels, 3, ANSWERS_HIGH)

# ------------------------------------------------ Triage rules
def teamstep(p, name, inner, wide=820, right=""):
    """A page one step behind the page General of a team's settings."""
    tabs = [("general", "General", "TeamGeneral.dc.html"), ("statuses", "Statuses", "TeamStatuses.dc.html"), ("labels", "Labels", "TeamLabels.dc.html"), ("proof", "Proof", "TeamProof.dc.html"), ("github", "GitHub", "TeamGitHub.dc.html")]
    way = f'<div style="display: flex; align-items: center; gap: 7px; min-height: 32px; margin-bottom: 12px"><a href="TeamGeneral.dc.html" style="font-size: 19px; {MUT}">General</a><span style="display: flex; {MUT}">{p.ic("chevron", 14)}</span><h2 style="margin: 0; font-size: 19px; line-height: 1.3; font-weight: 700">{name}</h2><span style="margin-left: auto">{right}</span></div>'
    return side(p, "team") + main(pagehead("Settings of Nonlinear", "general", tabs) + f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: 26px 40px 0"><div style="width: {wide}px; max-width: 100%">{way}{inner}</div></div>')
# name, what it does, how often, on
RULES = [("Chores go straight on", f"If the type is {STRONG("Chore")} and an agent found it, it goes to {STRONG("To do")}.", 21, True),
         ("Import work", f"If the label is {STRONG("Import")}, it goes to {STRONG("Claims and status")} with the priority {STRONG("High")}.", 9, True),
         ("Website things", f"If the area is {STRONG("Website")}, it goes to the team {STRONG("Website")}.", 4, False),
         ("Texts can wait", f"If the type is {STRONG("Docs")}, it goes to {STRONG("Backlog")}.", 6, True)]
CIRCLE = f'<div role="status" style="margin-top: 10px; padding: 12px 15px 13px; border: 1px solid var(--stuck); border-radius: 9px; background: var(--card); --ko: var(--card)"><p style="margin: 0; display: flex; align-items: center; gap: 8px; {B}; color: var(--stuck)">%s Turned off on Monday, because it went in a circle</p><p style="margin: 5px 0 11px; line-height: 1.5; text-wrap: pretty">It moved NON-46 to the team Website, and their rule “Not ours” moved it back. After the third time Nonlinear turned both rules off. NON-46 stayed in Triage for you.</p><div style="display: flex; gap: 8px">%s%s</div></div>'
def rulelist(p, circle=True):
    rows = []
    for i, (name, does, n, on) in enumerate(RULES):
        trouble = CIRCLE % (p.st("stuck", 18), act("Change it…"), act("Turn it on again")) if not on and circle else ""
        rows.append(f'<li style="display: flex; align-items: flex-start; gap: 13px; padding: 12px 10px 13px 14px{"; border-top: 1px solid var(--line)" if i else ""}"><span style="display: flex; padding-top: 3px">{GRIP}</span><div style="flex: 1; min-width: 0; line-height: 1.45"><h3 style="margin: 0; font-size: 15px; line-height: 1.4; font-weight: 700">{name}</h3><p style="margin: 1px 0 0">{does}</p>{trouble}</div><button style="{LINK}; {SMALL}; flex: none; font-weight: 500; line-height: 24px">{n} times</button><span style="flex: none; margin-top: -4px">{switch(on, "").replace("role=\"switch\"", f"role=\"switch\" aria-label=\"{name}\"", 1)}</span></li>')
    intro_ = '<p style="margin: 0 0 18px; max-width: 64ch; font-size: 15px; line-height: 1.5; text-wrap: pretty">When something new comes into Triage, these rules look at it from top to bottom. If two of them want to set the same thing, the upper one wins.</p>'
    foot = f'<p style="margin: 13px 0 4px; max-width: 64ch; {SMALL}; line-height: 1.5; {MUT}; text-wrap: pretty">The history of an issue says which rule changed it, and you can undo that. What comes from somebody you don’t know always waits for you.</p>'
    return teamstep(p, "Triage rules", intro_ + f'<ul aria-label="Triage rules" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{"".join(rows)}{adding(p, "Add a rule")}</ul>' + foot + fold(p, "More options", 1, "How often an issue may be handed from team to team. You don’t need this.", pad=0))
def TriageRules():
    p = Page()
    return page("Triage rules, one of them turned off", p, rulelist(p))
def fits(p, ic, kind, does, what):
    """One condition or one change, with its cross."""
    return f'<span style="--ko: var(--card); display: inline-flex; align-items: center; height: 32px; box-sizing: border-box; border: 1px solid var(--line); border-radius: 7px; background: var(--card)"><button style="display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 3px 0 10px; border: 0; background: none; white-space: nowrap">{ic}<span><span style="{MUT}">{kind} {does}</span> <span style="{B}">{what}</span></span></button><button aria-label="Take {kind} away" style="width: 27px; height: 30px; display: grid; place-items: center; padding: 0; border: 0; background: none; {MUT}">{p.ic("close", 13)}</button></span>'
def TriageRuleNew():
    """The rule is nearly done. It wants to set what another rule above it sets, too, and that is said before it is turned on."""
    p = Page()
    m = lambda ic: p.ic(ic, 15)
    plus = f'<button style="{QUIET}; gap: 6px">{p.ic("plus", 15)}Add</button>'
    line = lambda t, inner, sub="": f'<div style="display: flex; gap: 16px"><span style="flex: none; width: 48px; font-size: 15px; font-weight: 700; line-height: 32px">{t}</span><div style="flex: 1; min-width: 0"><div style="display: flex; flex-wrap: wrap; gap: 7px">{inner}</div>{f"<p style=\"margin: 5px 0 0; {SMALL}; {MUT}\">{sub}</p>" if sub else ""}</div></div>'
    name = f'<label for="rule" style="display: block; margin-bottom: 6px; {B}">What is it called?</label><div id="rule" role="textbox" style="box-sizing: border-box; height: 40px; padding: 9px 13px; border: 1px solid var(--line); border-radius: 8px; font-size: 15px; line-height: 20px; {B}">Bugs in the import</div>'
    if_ = line("If", fits(p, m("shape"), "Type", "is", "Bug") + fits(p, dot("--prog"), "Label", "is", "Import") + plus, "Both have to be so.")
    then = line("Then", fits(p, p.pri("urgent", 14), "Priority", "becomes", "Urgent") + fits(p, p.av("Weld", 18), "Owner", "becomes", "Weld") + plus)
    clash = f'<div role="status" style="display: flex; align-items: center; gap: 12px; padding: 11px 13px 12px 15px; border-radius: 9px; background: var(--soft); --ko: var(--soft)"><span style="align-self: flex-start; display: flex; padding-top: 1px">{p.ic("same", 19, "color: var(--acc)")}</span><div style="flex: 1; min-width: 0; line-height: 1.45"><p style="margin: 0; {B}">“Import work” sets the priority, too</p><p style="margin: 1px 0 0">It stands above this one, so it wins: High, not Urgent.</p></div>{act("Put this one above it")}</div>'
    was = [(53, "Pictures in old issues don’t come over"), (49, "Two labels differ only in a capital letter"), (43, "An empty comment stops the import")]
    seen = "".join(f'<li style="display: flex; gap: 10px; line-height: 26px"><span style="flex: none; width: 52px; {SMALL}; line-height: 26px; {MUT}">NON-{n}</span>{t}</li>' for n, t in was)
    tried = f'<section style="padding: 12px 15px 11px; border-radius: 9px; background: var(--well); --ko: var(--well)"><div style="display: flex; align-items: center; justify-content: space-between"><h3 style="margin: 0; font-size: 14px; font-weight: 400">It would have changed <strong>14 of the last 100</strong></h3><button style="{LINK}; {SMALL}">Show all 14</button></div><ul style="{UL}; margin-top: 5px">{seen}</ul></section>'
    d = dialog("Add a rule for Triage", 680, title("Add a rule for Triage") + f'<div style="padding: 15px 20px 20px; display: flex; flex-direction: column; gap: 17px"><div>{name}</div>{if_}{then}{clash}{tried}</div>' + footer("It counts for what comes in from now on.", "Cancel", f'<button style="{PRIM}">Turn it on</button>'))
    return page("A rule being made, and another one that wants the same", p, rulelist(p, False) + veil(d, 84))

# ------------------------------------------------ Templates and forms
KINDS = [("Issues", [("Found on the way", "mine", "Your agents"), ("Bug", "mine", ""), ("Feature", "mine", ""), ("Chore", "mine", "")]), ("Forms", [("Report a bug", "todo", "5 questions")]), ("Projects", [("A new screen", "folder", "3 steps, 8 issues")])]
def hole(t): return f'<span style="padding: 0 7px 1px; border: 1px dashed var(--mut); border-radius: 5px; font-weight: 500; {MUT}">{t}</span>'
def Templates():
    p = Page()
    def one(name, ic, sub):
        on = name == "Found on the way"
        return f'<a {"aria-current=\"true\"" if on else ""} style="display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 0 11px; border-radius: 7px; {"background: var(--sel); --ko: var(--sel)" if on else ""}">{p.ic(ic, 17, MUT if not on else "")}<span style="flex: 1; {B if on else "font-weight: 500"}">{name}</span><span style="{SMALL}; {MUT}">{sub}</span></a>'
    group = lambda t, rows: f'<section><h3 style="margin: 0; padding: 0 11px 4px; {SMALL}; font-weight: 500; {MUT}">{t}</h3>{"".join(one(*r) for r in rows)}</section>'
    left = f'<nav aria-label="Templates" style="flex: 0 0 250px; display: flex; flex-direction: column; gap: 16px; margin-left: -11px">{"".join(group(*k) for k in KINDS)}<button style="{QUIET}; gap: 8px; color: var(--ink); align-self: flex-start">{p.ic("plus", 16)}New template</button></nav>'
    who = f'<div style="display: flex; align-items: center; gap: 14px"><span style="{B}">Used by itself for</span>{rad(p, "Used by itself for", "My agents", "Nobody", "Me", "My agents", "Both")}</div>' + small("An agent that files something without a template gets this one.", 7)
    line = lambda t: f'<li style="display: flex; align-items: center; gap: 9px; min-height: 29px">{p.st("todo", 16)}<span>{t}</span></li>'
    m = lambda ic: p.ic(ic, 15)
    part = lambda t, inner: f'<section>{H2(t, "font-size: 14px")}<div style="margin-top: 4px">{inner}</div></section>'
    text = f'<div style="font-size: 15px; line-height: 2">What I saw: {hole("in one or two sentences")}<br>Where: {hole("the screen or the file")}<br>How to see it: {hole("step by step")}</div>'
    shape = (f'<div style="margin-top: 18px; padding: 20px 22px 22px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); display: flex; flex-direction: column; gap: 17px">'
             f'<div style="font-size: 20px; line-height: 1.4; font-weight: 700">{hole("What is wrong or missing").replace("font-weight: 500", "font-weight: 600")}</div>{text}'
             f'{part("Done means", f"<ul style=\"{UL}\">{line("What I saw doesn’t happen any more")}{line("A test fails without the change")}</ul>")}'
             f'{part("Sub-issues", f"<ul style=\"{UL}\">{line("Write the test first")}</ul>")}'
             f'<div style="display: flex; flex-wrap: wrap; gap: 7px">{pick(m("shape"), "Type", False)}{pick(p.pri("medium", 14), "Medium")}{pick(m("tag"), "Label", False)}{pick(m("folder"), "Project", False)}{pick(m("person"), "Owner", False)}{pick(m("stats"), "Estimate", False)}</div></div>')
    right = f'<article style="flex: 1; min-width: 0"><div style="display: flex; align-items: center; gap: 10px; min-height: 30px; margin-bottom: 12px"><h3 style="margin: 0; font-size: 17px; font-weight: 700">Found on the way</h3><span style="{SMALL}; {MUT}">Used 23 times</span><span style="margin-left: auto">{more(p)}</span></div>{who}{shape}{small("What stands in a dashed box is filled in each time. Until then it says “Still to fill in”. A change here changes no issue that is there already.", 12)}</article>'
    return page("Templates, one of them open", p, teamstep(p, "Templates", f'<div style="display: flex; gap: 40px; margin-top: 18px">{left}{right}</div>', 960))
def FormFill():
    """Somebody fills in a form. One answer that is needed is still missing, and what was typed stays."""
    p = Page()
    def ask(t, inner, needed=True, missing=False):
        say = f'<span style="{SMALL}; {B}; color: var(--prog)">Still missing</span>' if missing else "" if needed else f'<span style="{SMALL}; {MUT}">Only if you know it</span>'
        return f'<div><div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 6px"><span style="{B}">{t}</span>{say}</div>{inner}</div>'
    said = lambda label, t, high=42: box(label, t, high, False)
    empty = f'<div role="textbox" aria-label="What did you do just before?" style="box-sizing: border-box; min-height: 64px; padding: 10px 14px; border: 1px solid var(--prog); border-radius: 9px; background: var(--card); font-size: 15px; line-height: 1.5">{CARET}<span style="{MUT}"> Step by step, as you remember it</span></div>'
    asks = [ask("What went wrong?", said("What went wrong?", "The board jumps to the top when I drop a card.")), ask("What did you do just before?", empty, missing=True), ask("Where was it?", rad(p, "Where was it?", "Board", "Board", "List", "An issue", "Somewhere else", pad=13)),
            ask("How often?", rad(p, "How often?", "Every time", "Every time", "Sometimes", "Only once", pad=13)), ask("Since when?", pick(p.ic("calendar", 15), "Pick a day", False), needed=False)]
    close = f'<button aria-label="Close, and keep the draft" style="width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close", 16)}</button>'
    top_ = f'<div style="display: flex; align-items: center; gap: 8px; padding: 14px 12px 0 20px"><h2 style="margin: 0; font-size: 19px; font-weight: 700">Report a bug</h2><button style="display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 7px; border: 0; border-radius: 7px; background: none; {SMALL}; {MUT}">Another template{DOWN(p, 11)}</button><span style="margin-left: auto; {SMALL}; {MUT}">Draft saved</span>{close}</div>'
    foot = f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 20px; border-top: 1px solid var(--line)">{plain(p, "clip", "Attach").replace("padding: 0 9px", "padding: 0 9px 0 0")}<span role="status" style="margin-left: auto; {SMALL}; {MUT}">1 answer is still missing</span><button aria-disabled="true" style="{PRIM}; opacity: .42">Create issue</button></div>'
    d = dialog("Report a bug", 640, top_ + f'<div style="padding: 16px 20px 22px; display: flex; flex-direction: column; gap: 18px">{"".join(asks)}</div>' + foot)
    return page("A form being filled in", p, side(p, "board") + main(phead(p, "issues") + viewbar(p, "board") + boardbody(p)) + veil(d, 96))

# ------------------------------------------------ An update being written
MONDAY = datetime.date(2026, 12, 21)
def planframe(p, on, left, right, name="", wide=372):
    ways = switcher(p, "Plan", on, ("overview", "stats", "Overview", "ProjectPlan"), ("goal", "goal", "Goal", "GoalRun"), ("updates", "text", "Updates", "UpdateWrite"))
    return side(p, name or "plan") + main(phead(p, "plan", name) + ways + f'<div style="flex: 1; min-height: 0; display: flex"><div style="flex: 1; min-width: 0; box-sizing: border-box; padding: 14px 32px 0 18px; overflow: hidden; display: flex; flex-direction: column; gap: 22px">{left}</div><aside aria-label="About it" style="flex: 0 0 {wide}px; box-sizing: border-box; padding: 14px 18px 0 0; overflow: hidden; display: flex; flex-direction: column; gap: 18px">{right}</aside></div>')
def ids(*ns, more_=0):
    says = ", ".join(f"NON-{n}" for n in ns)
    return says + (f" and {more_} more" if more_ else "")
def UpdateWrite():
    p = Page()
    pickone = "".join(f'<button role="radio" aria-checked="{"true" if k == "on" else "false"}" style="flex: 1; display: flex; align-items: center; justify-content: center; height: 42px; border: {"2px solid var(--acc)" if k == "on" else "1px solid var(--line)"}; border-radius: 9px; background: {"var(--soft)" if k == "on" else "var(--card)"}">{health(k, 15)}</button>' for k in HEALTH)
    late = f'<div role="status" style="margin-top: 10px; display: flex; gap: 10px; padding: 11px 15px 12px; border-radius: 9px; background: var(--well); --ko: var(--well); line-height: 1.5"><span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("calendar", 17)}</span><span>The step {STRONG("Everything out of Linear")} was due on Friday, and 4 of its 16 issues are still open. Both will stand in the update.</span></div>'
    words = "The old issues are here, and both sides have the same number. Weld got the import past the first page on Thursday.<br><br>What is left are the pictures in old issues and one last review. Distaff expects both by Wednesday. After that the undo is next, and it can begin without waiting for anything."
    said = f'<p style="margin: 3px 0 0; display: flex; align-items: center; gap: 8px; {MUT}">{p.av("Distaff", 20)}Distaff wrote this draft 2 hours ago. 2 more issues were finished since.</p>'
    left = (f'<section><h2 style="margin: 0; font-size: 19px; line-height: 1.3; font-weight: 700">Update of {day(MONDAY)}</h2>{said}</section>'
            f'<section><h3 style="margin: 0 0 8px; font-size: 15px; font-weight: 700">How is it going?</h3><div role="radiogroup" aria-label="How is it going?" style="display: flex; gap: 9px">{pickone}</div>{late}</section>'
            f'<section><h3 style="margin: 0 0 8px; font-size: 15px; font-weight: 700">In words</h3>{box("In words", words, 176)}</section>'
            f'<div style="display: flex; align-items: center; gap: 8px"><button style="{PRIM}; height: 36px">Publish</button><button style="{SEC}; height: 36px">Keep it as a draft</button><button style="{BTN}; margin-left: auto; border: 0; background: none; font-weight: 500; {MUT}">{p.ic("docs", 16)}Copy as Markdown</button></div>'
            f'<div style="border-top: 1px solid var(--line)">{fold(p, "More options", 1, "An update is asked for every Monday. You don’t need this.", pad=0)}</div>')
    facts = [(5, "done", ids(21, 33, 34, more_=2)), (1, "added", ids(53)), (2, "sent back", ids(21, 12)), (1, "stuck", ids(35)), (2, "wait for you", ids(15, 6))]
    row_ = lambda n, t, which: f'<li style="display: flex; align-items: baseline; gap: 10px; padding: 6px 0"><span style="flex: none; width: 15px; font-size: 17px; font-weight: 700{"; color: var(--acc)" if n else "; " + MUT}">{n}</span><span style="flex: none; width: 88px; {B if n else MUT}">{t}</span><span style="flex: 1; min-width: 0; {SMALL}; line-height: 1.4; {MUT}">{which}</span></li>'
    counted_ = (f'<section aria-label="Counted by Nonlinear" style="padding: 15px 16px 11px; border-radius: 10px; background: var(--well); --ko: var(--well)">{H2("Counted by Nonlinear")}<p style="margin: 1px 0 6px; {SMALL}; {MUT}">Since the last update, on December 14</p><ul style="{UL}">{"".join(row_(*f) for f in facts)}</ul>'
                f'<p style="margin: 8px 0 3px; padding-top: 11px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.5; {MUT}; text-wrap: pretty">31 hours of work. This goes along as it is, and nobody can change it.</p></section>')
    past = [("risk", "December 14"), ("on", "December 7"), ("on", "November 30")]
    before = f'<section style="padding: 0 16px"><h3 style="margin: 0 0 4px; font-size: 14px; font-weight: 700">Earlier updates</h3><ul style="{UL}">{"".join(f"<li style=\"display: flex; align-items: center; justify-content: space-between; min-height: 36px{"; border-top: 1px solid var(--line)" if i else ""}\">{health(k)}<span style=\"{SMALL}; {MUT}\">{t}</span></li>" for i, (k, t) in enumerate(past))}</ul></section>'
    return page("An update being written", p, planframe(p, "updates", left, counted_ + before, wide=430))

# ------------------------------------------------ The graph, when there is no day to say
YOUNG = datetime.date(2026, 11, 30)  # a Monday: two whole weeks until today
SHORT = [(YOUNG, 12, 0, 0), (YOUNG + datetime.timedelta(6), 14, 3, 1), (YOUNG + datetime.timedelta(13), 15, 4, 4), (TODAY, 15, 5, 5)]
GROWS = [(10, 0, 0), (13, 2, 0), (17, 3, 1), (19, 3, 3), (22, 4, 4), (26, 4, 6), (28, 5, 8), (31, 5, 10), (34, 6, 12)]
LONG = [(BEGAN + datetime.timedelta(7 * i - bool(i)), *w) for i, w in enumerate(GROWS)] + [(TODAY, 34, 6, 12)]
def GraphNoDay():
    p = Page()
    whole = (TODAY - YOUNG).days // 7
    third = YOUNG + datetime.timedelta(21)
    came, went = GROWS[-1][0] - GROWS[0][0], GROWS[-1][2] - GROWS[0][2]
    assert whole == 2 and third.weekday() == 0 and came > went, "One graph is too young for a day, and in the other one more comes than goes."
    who = lambda t: f'<p style="margin: 0 0 12px; display: flex; align-items: center; gap: 8px; {MUT}">{wave(dict(PROJ)[t], 17)}{t}</p>'
    say = lambda t: f'<p style="margin: 6px 0 20px; min-height: 48px; font-size: 15px; line-height: 1.6; text-wrap: pretty">{t}</p>'
    table = f'<button style="{LINK}; {SMALL}">Show as a table</button>'
    under = [(YOUNG, short(YOUNG)), (YOUNG + datetime.timedelta(7), short(YOUNG + datetime.timedelta(7))), (TODAY, "Today")]
    young = who("Look and feel") + head("Issues, week by week", "", table) + say(f'<strong>It is too early to say when it will be finished.</strong> That takes 3 whole weeks, and there are {whole} so far. From {third:%A} on you read it here.') + graph(SHORT, 18, [(0, "0"), (5, "5"), (10, "10"), (15, "15")], 260, under)
    sets = f'<div style="padding: 4px 0 0 23px"><div style="display: flex; align-items: center; gap: 14px"><span style="{B}">Say a day after</span>{rad(p, "Say a day after", "3 weeks", "1 week", "2 weeks", "3 weeks", "Other…", "Never", pad=11)}</div>{small("A guess from one or two weeks is often wrong.", 7)}</div>'
    young += f'<div style="margin-top: 20px; border-top: 1px solid var(--line)">{fold(p, "More options", "", "You don’t need this.", open_=True, pad=0)}{sets}</div>'
    under = [(BEGAN + datetime.timedelta(14 * i), short(BEGAN + datetime.timedelta(14 * i))) for i in range(4)] + [(TODAY, "Today")]
    grows = who("Phone app") + head("Issues, week by week", "", table) + say(f'<strong>More comes than goes.</strong> In the last {len(GROWS) - 1} weeks {came} issues were added and {went} were finished. If it goes on like this, there is no end.') + graph(LONG, 40, [(0, "0"), (10, "10"), (20, "20"), (30, "30")], 260, under)
    grows += f'<div style="margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--line); display: flex; gap: 8px"><button style="{SEC}">Show the {came} that were added</button></div>'
    return wide_sheet(p, "The graph of a project, when there is no day to say", "The graph of a project, when there is no day to say", [("Too young", "fewer than 3 whole weeks", young), ("It grows", "more is added than finished", grows)], 2, NODAY_HIGH)

# name: (title on the canvas, how it is drawn, small)
PM = [
 [("TriageAnswers", "Triage: what each answer opens", TriageAnswers, (1440, ANSWERS_HIGH)), ("TriageRules", "Triage rules, one of them turned off", TriageRules, False), ("TriageRuleNew", "A rule being made, and another one that wants the same", TriageRuleNew, False),
  ("Templates", "Templates, one of them open", Templates, False), ("FormFill", "A form being filled in", FormFill, False)],
 [("UpdateWrite", "An update being written", UpdateWrite, False), ("GraphNoDay", "The graph, when there is no day to say", GraphNoDay, (1440, NODAY_HIGH))],
]
PM = [[(name, title_, _told(draw), small_) for name, title_, draw, small_ in r] for r in PM]
