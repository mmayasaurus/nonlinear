"""Stage 9a, planning, second half (set planning2): what the answers in Triage open; rules, templates and forms;
an update being written; the graph when there is no day to say; what waits for another project; work that comes back;
votes; the next cycle and a finished one; and the pages with nothing on them yet."""
import datetime, re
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

ANSWERS_HIGH, NODAY_HIGH, ESTIMATES_HIGH, VOTES_HIGH, EMPTY_HIGH = 780, 760, 614, 546, 634
STRONG = lambda t: f'<span style="{B}">{t}</span>'
def wide_sheet(p, name, h1, panels, cols, high, gap=22, columns="", tight=False):
    """Several small states beside each other, without the window around them. `panels`: (what it is, a word beside it, what is in it). `high`: how high the sheet is. `columns`: if they aren’t all of the same width. `tight`: each row is only as high as what is in it."""
    one = lambda t, sub, inner: (f'<section style="min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 9px"><h2 style="margin: 0; padding: 0 2px; display: flex; align-items: center; gap: 9px; min-height: 22px; font-size: 15px; font-weight: 700">{t}<span style="{SMALL}; font-weight: 400; {MUT}">{sub}</span></h2>'
                                 f'<div style="flex: 1; min-height: 0; box-sizing: border-box; padding: 18px 20px; border: 1px solid var(--line); border-radius: 10px; background: var(--panel); --ko: var(--panel); overflow: hidden">{inner}</div></section>')
    body = f'<main style="flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 20px"><h1 style="margin: 0; font-size: 22px; line-height: 1.2; font-weight: 700">{h1}</h1><div style="flex: 1; min-height: 0; display: grid; grid-template-columns: {columns or f'repeat({cols}, minmax(0, 1fr))'}; {'align-content: start' if tight else 'grid-auto-rows: 1fr'}; gap: {gap}px">{"".join(one(*x) for x in panels)}</div></main>'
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
    tabs = [("general", "General", "TeamGeneral.dc.html"), ("statuses", "Statuses", "TeamStatuses.dc.html"), ("labels", "Labels", "TeamLabels.dc.html"), ("proof", "Proof", "TeamProof.dc.html"), ("github", "GitHub", "TeamGitHub.dc.html"), ("fields", "Own fields", "TeamFields.dc.html")]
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
def TriageRules(mode="Light"):
    p = Page()
    return page("Triage rules, one of them turned off", p, rulelist(p), mode=mode)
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
def UpdateWrite(tiny=False, mode="Light"):
    """`tiny`: in the smallest window."""
    p = Page()
    pickone = "".join(f'<button role="radio" aria-checked="{"true" if k == "on" else "false"}" style="flex: 1; display: flex; align-items: center; justify-content: center; height: {38 if tiny else 42}px; border: {"2px solid var(--acc)" if k == "on" else "1px solid var(--line)"}; border-radius: 9px; background: {"var(--soft)" if k == "on" else "var(--card)"}">{health(k, 15)}</button>' for k in HEALTH)
    late = f'<div role="status" style="margin-top: 10px; display: flex; gap: 10px; padding: 11px 15px 12px; border-radius: 9px; background: var(--well); --ko: var(--well); line-height: 1.5"><span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("calendar", 17)}</span><span>The step {STRONG("Everything out of Linear")} was due on Friday, and 4 of its 16 issues are still open. Both will stand in the update.</span></div>'
    words = "The old issues are here, and both sides have the same number. Weld got the import past the first page on Thursday.<br><br>What is left are the pictures in old issues and one last review. Distaff expects both by Wednesday. After that the undo is next, and it can begin without waiting for anything."
    said = f'<p style="margin: 3px 0 0; display: flex; align-items: center; gap: 8px; {MUT}">{p.av("Distaff", 20)}Distaff wrote this draft 2 hours ago. 2 more issues were finished since.</p>'
    left = (f'<section><h2 style="margin: 0; font-size: 19px; line-height: 1.3; font-weight: 700">Update of {day(MONDAY)}</h2>{said}</section>'
            f'<section><h3 style="margin: 0 0 8px; font-size: 15px; font-weight: 700">How is it going?</h3><div role="radiogroup" aria-label="How is it going?" style="display: flex; gap: 9px">{pickone}</div>{late}</section>'
            f'<section><h3 style="margin: 0 0 8px; font-size: 15px; font-weight: 700">In words</h3>{box("In words", words, 100 if tiny else 176)}</section>'
            f'<div style="display: flex; align-items: center; gap: 8px"><button style="{PRIM}; height: 36px">Publish</button><button style="{SEC}; height: 36px">Keep it as a draft</button><button style="{BTN}; margin-left: auto; border: 0; background: none; font-weight: 500; {MUT}">{p.ic("docs", 16)}Copy as Markdown</button></div>'
            f'<div style="border-top: 1px solid var(--line)">{fold(p, "More options", 1, "An update is asked for every Monday. You don’t need this.", pad=0)}</div>')
    facts = [(5, "done", ids(21, 33, 34, more_=2)), (1, "added", ids(53)), (2, "sent back", ids(21, 12)), (1, "stuck", ids(35)), (2, "wait for you", ids(15, 6))]
    row_ = lambda n, t, which: f'<li style="display: flex; align-items: baseline; gap: 10px; padding: 6px 0"><span style="flex: none; width: 15px; font-size: 17px; font-weight: 700{"; color: var(--acc)" if n else "; " + MUT}">{n}</span><span style="flex: none; width: 88px; {B if n else MUT}">{t}</span><span style="flex: 1; min-width: 0; {SMALL}; line-height: 1.4; {MUT}">{which}</span></li>'
    counted_ = (f'<section aria-label="Counted by Nonlinear" style="padding: 15px 16px 11px; border-radius: 10px; background: var(--well); --ko: var(--well)">{H2("Counted by Nonlinear")}<p style="margin: 1px 0 6px; {SMALL}; {MUT}">Since the last update, on December 14</p><ul style="{UL}">{"".join(row_(*f) for f in facts)}</ul>'
                f'<p style="margin: 8px 0 3px; padding-top: 11px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.5; {MUT}; text-wrap: pretty">31 hours of work. This goes along as it is, and nobody can change it.</p></section>')
    past = [("risk", "December 14"), ("on", "December 7"), ("on", "November 30")]
    before = f'<section style="padding: 0 16px"><h3 style="margin: 0 0 4px; font-size: 14px; font-weight: 700">Earlier updates</h3><ul style="{UL}">{"".join(f"<li style=\"display: flex; align-items: center; justify-content: space-between; min-height: 36px{"; border-top: 1px solid var(--line)" if i else ""}\">{health(k)}<span style=\"{SMALL}; {MUT}\">{t}</span></li>" for i, (k, t) in enumerate(past))}</ul></section>'
    if tiny:  # one column: what Nonlinear counted is one line under the words, and the rest is further down
        num = lambda n, t: f'<li style="display: flex; align-items: baseline; gap: 5px; white-space: nowrap"><span style="font-weight: 700">{n}</span>{t}</li>'
        line = f'<section aria-label="Counted by Nonlinear" style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 16px; padding: 9px 14px 10px; border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}"><h3 style="margin: 0; {SMALL}; font-weight: 500; {MUT}">Counted by Nonlinear</h3><ul style="{UL}; display: flex; gap: 14px">{"".join(num(n, t) for n, t, _ in facts)}</ul></section>'
        at = left.rindex('<div style="display: flex; align-items: center; gap: 8px"><button')
        left = left[:at] + line + left[at:left.rindex('<div style="border-top')]
        ways = switcher(p, "Plan", "updates", ("overview", "stats", "Overview", "ProjectPlan"), ("goal", "goal", "Goal", "GoalRun"), ("updates", "text", "Updates", "UpdateWrite"))
        body = f'<div style="flex: 1; min-height: 0; box-sizing: border-box; padding: 4px 18px 0; overflow: hidden; display: flex; flex-direction: column; gap: 13px">{left}</div>'
        return page("An update being written", p, side(p, "plan", small=True) + main(phead(p, "plan", small=True) + ways + body), True, mode=mode)
    return page("An update being written", p, planframe(p, "updates", left, counted_ + before, wide=430), mode=mode)

# ------------------------------------------------ The graph, when there is no day to say
YOUNG = datetime.date(2026, 11, 30)  # a Monday: two whole weeks until today
SHORT = [(YOUNG, 16, 0, 0), (YOUNG + datetime.timedelta(6), 19, 4, 5), (YOUNG + datetime.timedelta(13), 22, 5, 11), (TODAY, 22, 4, 14)]  # both graphs end where the roadmap has the project
GROWS = [(5, 0, 0), (6, 1, 0), (8, 1, 0), (9, 2, 0), (10, 2, 1), (12, 1, 1), (13, 2, 1), (15, 2, 1), (16, 2, 2)]
LONG = [(BEGAN + datetime.timedelta(7 * i - bool(i)), *w) for i, w in enumerate(GROWS)] + [(TODAY, *GROWS[-1])]
def GraphNoDay():
    p = Page()
    whole = (TODAY - YOUNG).days // 7
    third = YOUNG + datetime.timedelta(21)
    came, went = GROWS[-1][0] - GROWS[0][0], GROWS[-1][2] - GROWS[0][2]
    assert (GROWS[-1][0], GROWS[-1][2]) == WORK["Phone app"][:2] and (SHORT[-1][1], SHORT[-1][3]) == WORK["Look and feel"][:2]
    assert whole == 2 and third.weekday() == 0 and came > went, "One graph is too young for a day, and in the other one more comes than goes."
    who = lambda t: f'<p style="margin: 0 0 12px; display: flex; align-items: center; gap: 8px; {MUT}">{wave(dict(PROJ)[t], 17)}{t}</p>'
    say = lambda t: f'<p style="margin: 6px 0 20px; min-height: 48px; font-size: 15px; line-height: 1.6; text-wrap: pretty">{t}</p>'
    table = f'<button style="{LINK}; {SMALL}">Show as a table</button>'
    under = [(YOUNG, short(YOUNG)), (YOUNG + datetime.timedelta(7), short(YOUNG + datetime.timedelta(7))), (TODAY, "Today")]
    young = who("Look and feel") + head("Issues, week by week", "", table) + say(f'<strong>It is too early to say when it will be finished.</strong> That takes 3 whole weeks, and there are {whole} so far. From {third:%A} on you read it here.') + graph(SHORT, 24, [(0, "0"), (10, "10"), (20, "20")], 260, under)
    sets = f'<div style="padding: 4px 0 0 23px"><div style="display: flex; align-items: center; gap: 14px"><span style="{B}">Say a day after</span>{rad(p, "Say a day after", "3 weeks", "1 week", "2 weeks", "3 weeks", "Other…", "Never", pad=11)}</div>{small("A guess from one or two weeks is often wrong.", 7)}</div>'
    young += f'<div style="margin-top: 20px; border-top: 1px solid var(--line)">{fold(p, "More options", "", "You don’t need this.", open_=True, pad=0)}{sets}</div>'
    under = [(BEGAN + datetime.timedelta(14 * i), short(BEGAN + datetime.timedelta(14 * i))) for i in range(4)] + [(TODAY, "Today")]
    grows = who("Phone app") + head("Issues, week by week", "", table) + say(f'<strong>More comes than goes.</strong> In the last {len(GROWS) - 1} weeks {came} issues were added and {went} were finished. If it goes on like this, there is no end.') + graph(LONG, 20, [(0, "0"), (5, "5"), (10, "10"), (15, "15")], 260, under)
    grows += f'<div style="margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--line); display: flex; gap: 8px"><button style="{SEC}">Show the {came} that were added</button></div>'
    return wide_sheet(p, "The graph of a project, when there is no day to say", "The graph of a project, when there is no day to say", [("Too young", "fewer than 3 whole weeks", young), ("It grows", "more is added than finished", grows)], 2, NODAY_HIGH)

# ------------------------------------------------ What a team turns on, and how big an issue is
def numbers(p, steps, on=None, label="How big is it?", wide=42):
    """The steps of a team's scale, beside each other."""
    return f'<div role="radiogroup" aria-label="{label}" style="display: flex; gap: 6px">{"".join(f"<button role=\"radio\" aria-checked=\"{"true" if s == on else "false"}\" style=\"width: {wide}px; height: 38px; padding: 0; border: {"2px solid var(--acc)" if s == on else "1px solid var(--line)"}; border-radius: 8px; background: {"var(--soft)" if s == on else "var(--card)"}; font-size: 15px; font-weight: {700 if s == on else 500}\">{s}</button>" for s in steps)}</div>'
def size_(n): return f'<span aria-label="Estimate {n}" style="flex: none; box-sizing: border-box; min-width: 24px; height: 22px; padding: 0 6px; border: 1px solid var(--line); border-radius: 6px; {SMALL}; {B}; line-height: 20px; text-align: center">{n}</span>' if n else ""
FIB = [1, 2, 3, 5, 8]
def TeamPlanning(tiny=False):
    p = Page()
    sw = lambda on, t: f'<div style="margin-left: -6px">{switch(on, t)}</div>'
    drop = lambda t: f'<button aria-haspopup="menu" style="display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 9px 0 11px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); {B}">{t}{DOWN(p, 12)}</button>'
    pre = f'<span style="display: inline-block; padding: 5px 11px; border-radius: 7px; background: var(--well); font-weight: 700">NON</span>'
    say = lambda t: f'<div style="display: flex; align-items: center; gap: 8px; min-height: 34px">{t}</div>'
    triage = sw(True, "On") + sw(True, "What agents find waits there first") + say(f'<span style="font-weight: 500">Who sorts it</span>{rad(p, "Who sorts it", "Only me", "Only me", "One agent, too…", pad=13)}')
    scale = rad(p, "Estimates", "1 2 3 5 8", "Off", "1 2 3 5 8", "1 2 4 8 16", "1 2 3 4 5", "S to XL", "Any number", pad=11) + f'<div style="margin-top: 5px">{say(f"Split an issue into parts first if it is above {drop("8")}")}</div>'
    cycles = sw(True, "On") + say(f'Each one takes {drop("2 weeks")} and begins on a {drop("Monday")}')
    lines = [form("Name", write("Nonlinear", "300px"), tiny, first=True), form("Its issues begin with", pre, tiny), form("Triage", triage, tiny, top_=True), form(named("Estimates", "Estimate"), scale, tiny, top_=True), form(named("Cycles", "Cycle"), cycles, tiny, top_=True)]
    away = lambda t, sub, to, loud="": f'<a href="{to}.dc.html" style="display: flex; align-items: center; gap: 12px; min-height: 42px; border-top: 1px solid var(--line)"><span style="flex: none; width: 150px; {B}">{t}</span><span style="flex: 1; {MUT}">{sub}{loud}</span><span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span></a>'
    loud = f' · <span style="{B}; color: var(--stuck)">1 is turned off</span>'
    rest_ = away("Templates", "6, one of them for your agents", "Templates") + away("Triage rules", str(len(RULES)), "TriageRules", loud) + away("Recurring issues", str(len(REPEATS)), "Recurring") + away("A claim ends after", "30 quiet minutes", "TeamGeneral") + away("Trash", "Put this team in the trash…", "TeamGeneral")
    more_ = f'<div style="border-top: 1px solid var(--line)">{fold(p, "More options", 5, "You don’t need these.", "", not tiny, 0)}{"" if tiny else f"<div style=\"padding-left: 23px\">{rest_}</div>"}</div>'
    tabs = [("general", "General", "TeamPlanning.dc.html"), ("statuses", "Statuses", "TeamStatuses.dc.html"), ("labels", "Labels", "TeamLabels.dc.html"), ("proof", "Proof", "TeamProof.dc.html"), ("github", "GitHub", "TeamGitHub.dc.html"), ("fields", "Own fields", "TeamFields.dc.html")]
    return page("A team’s settings: Triage, estimates and cycles", p, side(p, "team", small=tiny) + main(pagehead("Settings of Nonlinear", "general", tabs) + f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: {"6px 24px" if tiny else "18px 40px"} 0"><div style="width: 780px; max-width: 100%">{"".join(lines)}{more_}</div></div>'), tiny)
def Estimates():
    p = Page()
    pop = f'<div style="{POP}; box-shadow: none; width: 300px; padding: 12px"><h3 style="margin: 0 0 9px; font-size: 14px; font-weight: 700">How big is it?</h3>{numbers(p, FIB, 5, wide=50)}<div style="margin: 11px -6px 4px; border-top: 1px solid var(--line)"></div><div style="margin: 0 -6px -6px">{menuline(p.ic("crew", 17), "Let agents vote on it…")}{menuline(p.ic("close", 15, "margin: 0 1px"), "No estimate")}</div></div>'
    on_issue = f'<div style="display: flex; gap: 28px"><div style="flex: none">{pop}</div><div style="flex: 1; min-width: 0">{small("The number says how big something is beside the others. It says nothing about hours.", 4)}</div></div>'
    big = f'<div style="display: flex; gap: 13px"><span style="display: flex; padding-top: 1px">{size_(13)}</span><div style="line-height: 1.5"><p style="margin: 0; font-size: 15px; font-weight: 700">This is estimated at 13. Split it into parts first.</p><p style="margin: 3px 0 13px; max-width: 56ch; {MUT}">An agent reads this, too, before it begins. It can take the issue all the same.</p><div style="display: flex; gap: 8px">{act("Add a sub-issue")}{act("Leave it as it is")}</div></div></div>'
    have = [(17, 5), (23, 3), (19, 8), (35, 0), (36, 2)]
    line = lambda n, k: f'<li style="display: flex; align-items: center; gap: 11px; min-height: 38px; border-top: 1px solid var(--line)">{p.st("todo", 17)}<span style="flex: none; width: 52px; {SMALL}; {MUT}">NON-{n}</span><span style="flex: 1; min-width: 0; font-weight: 500">{ISS[n][2]}</span>{size_(k)}</li>'
    points, none = sum(k for _, k in have), sum(not k for _, k in have)
    list_ = f'<div style="display: flex; align-items: center; gap: 9px; height: 34px; font-size: 14px; {B}">{p.st("todo")}To do<span style="font-weight: 400; {MUT}">{len(have)}</span><span style="margin-left: auto; font-weight: 400; {MUT}"><span style="{B}; color: var(--ink)">{points} points,</span> and {none} without an estimate</span></div><ul style="{UL}">{"".join(line(*h) for h in have)}</ul>'
    old = f'<div style="display: flex; gap: 13px"><span style="display: flex; padding-top: 1px">{size_(7)}</span><div style="line-height: 1.5"><p style="margin: 0; font-size: 15px; font-weight: 700">7 is not on this team’s scale</p><p style="margin: 3px 0 13px; max-width: 56ch; {MUT}">The issue had it before, or came from another team. It stays as it is until you choose another one.</p>{numbers(p, FIB, wide=50)}</div></div>'
    return wide_sheet(p, "Estimates", "Estimates: how big an issue is", [("On an issue", "one press", on_issue), ("In a list", "added up, with what is missing", list_), ("Too big", "above what the team wants", big), ("From before", "a number that isn’t one of the steps", old)], 2, ESTIMATES_HIGH, tight=True)

# ------------------------------------------------ A project that waits for another one
PHONE = [("Answer from anywhere", "Until February 5", "todo", 7, 2, 0), ("Your look on the phone, too", "In February", "todo", 5, 0, 0), ("Quiet while you sleep", "In March", "todo", 4, 0, 0)]
STARTS, ENDS, FIRST_ENDS = datetime.date(2027, 1, 18), datetime.date(2027, 3, 12), datetime.date(2027, 1, 29)
assert (sum(s[3] for s in PHONE), sum(s[4] for s in PHONE)) == WORK["Phone app"][:2], "The steps have to come to the numbers of the roadmap."
def ProjectWaits():
    p = Page()
    early = (FIRST_ENDS - STARTS).days
    a, z = datetime.date(2026, 12, 14), datetime.date(2027, 3, 22)
    x = lambda d: (d - a).days / (z - a).days * 100
    note_ = (f'<div role="status" style="display: flex; gap: 14px; padding: 16px 18px 17px; border: 1px solid var(--prog); border-radius: 10px; background: var(--card); --ko: var(--card)"><span style="display: flex; padding-top: 1px; color: var(--prog)">{p.ic("blocked", 21)}</span><div style="flex: 1; line-height: 1.5"><h2 style="margin: 0; font-size: 16px; line-height: 1.35; font-weight: 700">It begins {early} days before Claims and status ends</h2>'
             f'<p style="margin: 3px 0 12px; max-width: 64ch">Phone app waits for Claims and status. It is to begin on {day(STARTS)}, but the other one ends on {day(FIRST_ENDS)}.</p><div style="display: flex; align-items: center; gap: 8px">{act(f"Move it by {early} days")}{act("It doesn’t have to wait")}<span style="margin-left: 6px; {SMALL}; {MUT}">Nothing else moves along.</span></div></div></div>')
    def bar_(name, b, e, done, word):
        c = dict(PROJ)[name]
        return (f'<div style="position: relative; height: 42px; border-top: 1px solid var(--line)"><span style="position: absolute; left: {x(b)}%; width: {x(e) - x(b)}%; top: 10px; height: 22px; box-sizing: border-box; border: 1.5px solid var({c}); border-radius: 7px; overflow: hidden; background: color-mix(in srgb, var({c}) 12%, var(--panel))"><span style="position: absolute; inset: 0 auto 0 0; width: {done * 100:.0f}%; background: color-mix(in srgb, var({c}) 38%, var(--panel))"></span></span>'
                f'<span style="position: absolute; {word}; top: 11px; display: flex; align-items: center; gap: 7px; {SMALL}; line-height: 20px; white-space: nowrap">{wave(c, 16)}{STRONG(name)}</span></div>')
    months = "".join(f'<span style="position: absolute; left: {x(d)}%; {SMALL}; {MUT}">{t}</span>' for t, d in (("December", a), ("January", datetime.date(2027, 1, 1)), ("February", datetime.date(2027, 2, 1)), ("March", datetime.date(2027, 3, 1))))
    both = f'<span style="position: absolute; z-index: 1; left: {x(STARTS)}%; width: {x(FIRST_ENDS) - x(STARTS)}%; top: 0; bottom: 0; background: color-mix(in srgb, var(--prog) 14%, transparent); border-left: 1.5px dashed var(--prog); border-right: 1.5px dashed var(--prog)"></span>'
    said = f'<span style="position: absolute; left: calc({x(FIRST_ENDS)}% + 10px); top: 11px; {SMALL}; line-height: 20px; {B}; color: var(--prog); white-space: nowrap">{early} days at the same time</span>'
    time = f'<section>{head("On the timeline", "", f"<a href=\"PlanTimeline.dc.html\" style=\"{LINK}; {SMALL}\">Open the timeline</a>")}<div style="position: relative; height: 20px; margin-top: 8px">{months}</div><div style="position: relative; border-bottom: 1px solid var(--line)">{both}<div style="position: relative; z-index: 2">{bar_("Claims and status", a, FIRST_ENDS, NOW[2] / NOW[0], f"left: {x(a) + 1}%")}{bar_("Phone app", STARTS, ENDS, 0, f"right: {100 - x(STARTS) + 1.2}%")}<span style="position: absolute; left: 0; right: 0; top: 0">{said}</span></div></div></section>'
    steps = f'<section>{head("Steps", f"0 of {len(PHONE)} finished", add(p, "Add a step"))}<ul style="{UL}; margin-top: 4px; border-bottom: 1px solid var(--line)">{"".join(steprow(p, i, PHONE, None) for i in range(len(PHONE)))}</ul></section>'
    for_agents = f'<p style="margin: 0; max-width: 72ch; {SMALL}; line-height: 1.55; {MUT}">Until Claims and status is finished, your agents get these issues last, and each of them says: “Waits for the project Claims and status.” Whoever wants to can begin on one all the same.</p>'
    none = f'<section style="padding: 15px 16px 16px; border-radius: 10px; background: var(--well); --ko: var(--well)">{H2("No update yet")}<p style="margin: 4px 0 0; line-height: 1.5; {MUT}">Updates are asked for once the project runs.</p></section>'
    f_ = lambda t, v: prop(t, value(v), wide=96)
    facts = f_("State", STRONG("Planned")) + f_("Lead", f'<span style="{MUT}">Nobody yet</span>') + f_("From", STRONG(day(STARTS))) + f_("To", STRONG("In March")) + f_("Waits for", f'{wave(PROJ[0][1], 16)}{STRONG(PROJ[0][0])}') + f_("Waits for this", STRONG("No other project"))
    return page("A project that waits for another one", p, planframe(p, "overview", note_ + time + steps + for_agents, none + f'<dl style="margin: 0; padding: 0 16px">{facts}</dl>', "Phone app"))

# ------------------------------------------------ Work that comes back
# name, how often, when it comes next or why it waits, who gets it, on, does it wait
REPEATS = [("Look through the open questions", "Every weekday at 9:00 AM", "Tomorrow", ["Merino", "Shetland", "Jacob"], True, ""),
           ("Try a backup out", "The first Monday of each month", "", ["Bobbin"], True, "NON-38 has been open since December 7. The next one comes when it is done."),
           ("Tidy up old worktrees", "The last day of each month", "", [], False, "Its template is in the trash. Put it back, or choose another one."),
           ("Bring the libraries up to date", "Every second Monday at 8:00 AM", "December 28", ["Madder", "Merino"], True, "")]
def repeatlist(p, open_=False):
    rows = []
    for i, (name, every, next_, who, on, waits) in enumerate(REPEATS):
        faces = "".join(p.av(w, 22) for w in who)
        turns = f'<span style="display: flex; align-items: center; gap: 3px" title="{"One after the other" if len(who) > 1 else ""}">{faces}</span>'
        why = f'<p style="margin: 5px 0 0; display: flex; gap: 7px; {SMALL}; line-height: 1.45; {B}; color: var(--prog)"><span style="display: flex; padding-top: 1px">{p.ic("away" if on else "trash", 15)}</span>{waits}</p>' if waits else ""
        menu = f'<div role="menu" aria-label="{name}" style="{POP}; position: absolute; z-index: 2; right: 0; top: 34px; width: 214px">{menuline(p.ic("plus", 16), "Make one now", on=True)}{menuline(p.ic("write", 16), "Change it…")}<div style="margin: 6px 3px; border-top: 1px solid var(--line)"></div>{menuline(p.ic("trash", 16), "Put it in the trash")}</div>' if open_ and i == len(REPEATS) - 1 else ""
        rows.append(f'<li style="display: flex; align-items: flex-start; gap: 14px; padding: 12px 10px 13px 16px{"; border-top: 1px solid var(--line)" if i else ""}"><div style="flex: 1; min-width: 0; line-height: 1.45"><h3 style="margin: 0; font-size: 15px; line-height: 1.4; font-weight: 700">{name}</h3><p style="margin: 1px 0 0; {MUT}">{every}</p>{why}</div>{turns}<span style="flex: none; width: 128px; padding-top: 1px; text-align: right; {B if next_ else MUT}">{next_ or ("Waits" if on else "Stopped")}</span><span style="flex: none; margin-top: -4px">{switch(on, "").replace("role=\"switch\"", f"role=\"switch\" aria-label=\"{name}\"", 1)}</span><span style="position: relative; margin: -3px 0 0 -8px">{more(p, bool(menu))}{menu}</span></li>')
    heads = f'<div style="display: flex; justify-content: flex-end; padding: 0 104px 6px 0; {SMALL}; {MUT}">Comes next</div>'
    intro_ = '<p style="margin: 0 0 14px; max-width: 64ch; font-size: 15px; line-height: 1.5; text-wrap: pretty">These issues are made by themselves on their day. As long as the last one is still open, no new one is made.</p>'
    return teamstep(p, "Recurring issues", intro_ + heads + f'<ul aria-label="Recurring issues" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{"".join(rows)}{adding(p, "Add one")}</ul>' + small("If this Mac was off on that day, the issue is made as soon as it is on again, and only once.", 13))
def Recurring():
    p = Page()
    return page("Recurring issues", p, repeatlist(p, True))
def RecurringNew():
    """An issue that is there already is to come back. The next three days stand below, in words."""
    p = Page()
    begin = datetime.date(2026, 12, 28)
    three = [begin + datetime.timedelta(14 * i) for i in range(3)]
    assert begin.weekday() == 0
    drop = lambda t, lead="": f'<button aria-haspopup="menu" style="display: inline-flex; align-items: center; gap: 7px; height: 34px; padding: 0 10px 0 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); {B}">{lead}{t}{DOWN(p, 12)}</button>'
    line = lambda t, inner, sub="": f'<div style="display: flex; gap: 16px"><span style="flex: none; width: 96px; line-height: 34px; {B}">{t}</span><div style="flex: 1; min-width: 0"><div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-height: 34px">{inner}</div>{sub}</div></div>'
    days = "".join(f'<button aria-pressed="{"true" if d == "Mo" else "false"}" style="width: 36px; height: 34px; padding: 0; border: {"2px solid var(--acc)" if d == "Mo" else "1px solid var(--line)"}; border-radius: 8px; background: {"var(--soft)" if d == "Mo" else "var(--card)"}; font-weight: {700 if d == "Mo" else 500}">{d}</button>' for d in ("Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"))
    faces = "".join(f'<span style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 9px 0 6px; border: 1px solid var(--line); border-radius: 8px; {B}">{p.av(n, 20)}{n}</span>' for n in ("Madder", "Merino"))
    who = rad(p, "Who gets it", "One after the other", "Whoever is free", "Always the same", "One after the other", pad=11)
    turns = f'<div style="margin-top: 8px; display: flex; align-items: center; gap: 8px">{faces}<button style="{QUIET}; gap: 6px">{p.ic("plus", 15)}Add</button></div>'
    say = f'<div role="status" style="display: flex; gap: 11px; padding: 12px 15px 13px; border-radius: 9px; background: var(--soft); --ko: var(--soft); line-height: 1.5"><span style="display: flex; padding-top: 2px; color: var(--acc)">{p.ic("calendar", 17)}</span><span>The next three come on <strong>{day(three[0])}</strong>, {day(three[1])} and {day(three[2])}. Madder gets the first one, Merino the second.</span></div>'
    body_ = line("Every", drop("2nd week") + days) + line("At", drop("8:00 AM")) + line("From", drop(day(begin), p.ic("calendar", 15))) + line("Due", drop("5 days later")) + line("Who gets it", who, turns) + say
    d = dialog("Make it come back", 620, title("Make it come back", "Bring the libraries up to date") + f'<div style="padding: 17px 20px 20px; display: flex; flex-direction: column; gap: 13px">{body_}</div>' + footer("As long as the last one is open, no new one is made.", "Cancel", f'<button style="{PRIM}">Let it come back</button>'))
    return page("Making an issue come back", p, repeatlist(p) + veil(d, 100))

# ------------------------------------------------ Voting on an estimate
def VoteRuns(tiny=False, mode="Light"):
    """The owner votes, too, and sees as little as everybody else until it is over."""
    p = Page()
    from issue import activity, crumb, day_, has, said, small_, top_, whole
    text = "If an agent says nothing for 30 minutes, its claim ends and the issue is free again. What it wrote down stays with the issue, so that the next one doesn’t start from nothing."
    line = lambda t: f'<li style="display: flex; align-items: center; gap: 9px; min-height: 34px; border-top: 1px solid var(--line)">{p.st("todo", 17)}<span style="{B}">{t}</span></li>'
    left = [top_(p, tiny, 17, "", text), f'<section>{head("Done means", "", add(p, "Add a line"))}<ul style="{UL}; margin-top: 3px">{line("A claim ends after 30 quiet minutes")}{line("The notes stay with the issue")}{line("Whoever had it is told")}</ul></section>',
            activity(p, [day_("Today"), small_(p, "Fred", "You asked Merino, Madder and Niddy to vote on the estimate", "1:10 PM"), said(p, "Shetland", "Shetland", "11:32 AM", "The 30 minutes stand in one place in the code now, so this should be a small change.")])]
    voted = lambda n, yes: f'<li style="display: flex; align-items: center; gap: 9px; min-height: 32px">{p.av(n, 22)}<span style="flex: 1; {B}">{n}</span><span style="display: flex; align-items: center; gap: 5px; {SMALL}; {"" if yes else MUT}">{p.ic("check", 15, "color: var(--done)") if yes else ""}{"Has voted" if yes else "Not yet"}</span></li>'
    vote = (f'<section aria-label="Vote on the estimate" style="padding: 14px 14px 15px; border-radius: 9px; background: var(--well); --ko: var(--well)"><h2 style="margin: 0; font-size: 15px; font-weight: 700">Vote on the estimate</h2><p style="margin: 1px 0 6px; {SMALL}; {MUT}">2 of 3 agents have voted. It ends at 6:00 PM.</p>'
            f'<ul style="{UL}">{voted("Merino", True)}{voted("Madder", True)}{voted("Niddy", False)}</ul>'
            f'<div style="margin-top: 10px; padding-top: 12px; border-top: 1px solid var(--line)"><h3 style="margin: 0 0 8px; font-size: 14px; font-weight: 700">How big is it for you?</h3>{numbers(p, FIB, 3, wide=31 if tiny else 41)}<div style="margin-top: 8px"><div role="textbox" aria-label="Why?" style="box-sizing: border-box; min-height: 36px; padding: 7px 11px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); {MUT}">Why? If you like</div></div>'
            f'<div style="margin-top: 9px; display: flex; gap: 7px"><button style="{PRIM}">Vote 3</button><button style="{BTN}; border: 0; background: none; {MUT}">End it now</button></div></div>{small("Nobody sees a number before it is over.", 11)}</section>')
    face = f'<span style="width: 44px; height: 44px; display: grid; place-items: center; border-radius: 13px; background: var(--panel); --ko: var(--panel)">{p.ic("nobody", 26, MUT)}</span>'
    none = lambda t: value(t, empty=True)
    rows = [prop("Status", value(p.st("todo") + "To do")), prop("Priority", value(p.pri("high") + "High")), prop("Owner", none("Nobody")), prop("Estimate", none("Being voted on")), prop("Step", value("Undo and checks that hold")), prop("Cycle", value("Cycle 7")), prop("Type", value("Feature")), prop("Project", value(wave("--prog", 17) + "Claims and status"))]
    if tiny: rows = rows[:4]  # the rest is further down
    beside = side(p, "board", small=tiny)
    body = whole(p, crumb(p, 17), left, [vote, f'<dl style="margin: 0">{"".join(rows)}</dl>'], tiny)
    if tiny: body = body.replace("padding: 20px 24px 22px", "padding: 16px 24px 18px", 1).replace("gap: 18px", "gap: 13px", 1)  # so that the whole comment fits
    return page("A vote on an estimate that runs", p, beside + main(body), tiny, mode=mode)
def VoteOver():
    p = Page()
    who = [("Merino", "Claude"), ("Madder", "Codex"), ("Niddy", "Gemini")]
    li = "".join(f'<li style="display: flex; align-items: center; gap: 9px; min-height: 34px">{tick(p, True)}{p.av(n, 22)}<span style="flex: 1; {B}">{n}</span><span style="{SMALL}; {MUT}">{c}</span></li>' for n, c in who)
    lab = lambda t: f'<h3 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">{t}</h3>'
    asks = (f'{lab("Who votes?")}<ul style="{UL}">{li}</ul><button style="{QUIET}; gap: 6px; margin-left: -9px">{p.ic("plus", 15)}Somebody else</button>'
            f'<div style="margin-top: 12px">{lab("Until when?")}{rad(p, "Until when?", "Today", "1 hour", "Today", "Other…", "No end", pad=11)}</div>'
            f'<div style="margin-top: 14px; border-top: 1px solid var(--line)">{fold(p, "More options", "", "When the numbers show", pad=0)}</div>'
            f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 4px"><span style="flex: 1; {SMALL}; {MUT}">3 agents read 1 issue.</span><button style="{PRIM}">Ask them</button></div>')
    big = lambda n: f'<span style="flex: none; width: 52px; height: 52px; display: grid; place-items: center; border-radius: 12px; background: var(--soft); color: var(--acc); font-size: 24px; font-weight: 700">{n}</span>'
    same = (f'<div style="display: flex; align-items: center; gap: 14px">{big(5)}<div style="line-height: 1.4"><p style="margin: 0; font-size: 17px; font-weight: 700">All three say 5</p><span style="display: flex; gap: 4px; margin-top: 4px">{"".join(p.av(n, 22) for n, _ in who)}</span></div></div>'
            f'<p style="margin: 16px 0 0; line-height: 1.55">“Two screens and a table. The rest is there already.”</p>{small("Merino. The other two say nearly the same.", 3)}'
            f'<div style="margin-top: 18px; display: flex; gap: 8px"><button style="{PRIM}">Take 5</button><button style="{SEC}">Leave it open</button></div>{small("Nothing is set before you press.", 12)}')
    def says_(n, name, company, word, t):
        return f'<section style="flex: 1; min-width: 0; padding: 15px 16px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)"><div style="display: flex; align-items: center; gap: 12px">{big(n)}<div style="line-height: 1.4"><span style="{SMALL}; {MUT}">{word}</span><p style="margin: 0; display: flex; align-items: center; gap: 7px; {B}">{p.av(name, 20)}{name}</p></div></div><p style="margin: 12px 0 14px; line-height: 1.55; min-height: 66px">{t}</p><button style="{SEC}">Take {n}</button></section>'
    apart = (f'<p style="margin: 0; font-size: 17px; font-weight: 700">They don’t agree</p><p style="margin: 3px 0 15px; line-height: 1.5; {MUT}">Mostly that means that the text isn’t clear yet. Read both reasons first.</p>'
             f'<div style="display: flex; gap: 14px">{says_(3, "Merino", "Claude", "The lowest", "“It is one number in one file. The notes stay with the issue already.”")}{says_(8, "Madder", "Codex", "The highest", "“What if the Mac slept? Then every claim ends at once. That needs a rule and its own tests.”")}</div>'
             f'<p style="margin: 14px 0 0; display: flex; align-items: center; gap: 8px">{p.av("Niddy", 20)}Niddy says {STRONG("5")}</p>'
             f'<div style="margin-top: 15px; padding-top: 16px; border-top: 1px solid var(--line); display: flex; align-items: center; gap: 12px"><button style="{PRIM}">Change the text, and ask again</button><span style="{SMALL}; {MUT}">This first round is kept.</span></div>')
    return wide_sheet(p, "Votes: asking, and how they end", "Votes: asking for one, and how it can end", [("Asking", "for a vote", asks), ("The same", "all of them agree", same), ("Not the same", "the lowest and the highest, with their reasons", apart)], 3, VOTES_HIGH, columns="minmax(0, 340fr) minmax(0, 340fr) minmax(0, 650fr)", tight=True)

# ------------------------------------------------ The next cycle, and a finished one
LATER_ISS = {58: "Fetch pictures again that didn’t arrive", 59: "Undo a whole day at once", 60: "Say who is touched by an undo", 61: "Show an undo in the history", 62: "Move between cards with the arrow keys", 54: "Say when the last copy was made", 55: "Show who has an issue in the search", 56: "Keep the place in a long list", 57: "Shorter names for long branches", 63: "Say how old a copy is", 64: "Two windows side by side",
             10: "Say who has an issue on the board", 11: "One line for each change in the history", 8: "Keep the last 30 copies", 4: "Type a day instead of picking it", 1: "Sort a column by age"}
def _more_issues(draw):
    """Issues that only the drawings of cycles have."""
    def run():
        new = {n: ("todo", "high" if n in (58, 59) else "low" if n in (57, 1) else "medium", t) for n, t in LATER_ISS.items() if n not in ISS}
        ISS.update(new)
        try: return draw()
        finally:
            for n in new: del ISS[n]
    return run
def crow(p, n, st, end=""):
    """A line of a cycle: everything in it is of these two weeks, so it has no day."""
    html, k = re.subn(r'<span style="width: 62px; text-align: right[^>]*>[^<]*</span>', "", irow(p, n, st))
    assert k == 1
    if end:  # nobody has it here, so the last place is free
        html, k = re.subn(r'<span style="display: flex; align-items: center; gap: 14px">.*?</span><span style="display: flex; align-items: center; gap: 7px; width: 98px[^>]*>.*?</span></a>', "</a>", html, flags=re.S)
        assert k == 1
        html = f'<div style="position: relative">{html}<span style="position: absolute; right: 18px; top: 0; height: 40px; display: flex; align-items: center">{end}</span></div>'  # a button of its own, not inside of the link
    return html
def cycleframe(p, tab, left, right):
    tabs = [("now", f"Cycle {CYCLE}, now", "CycleNow.dc.html"), ("next", f"Cycle {CYCLE + 1}, next", "CycleNext.dc.html"), ("over", "Finished", "CycleOver.dc.html")]
    aside = f'<aside aria-label="About it" style="flex: 0 0 372px; box-sizing: border-box; padding: 20px 22px 0; border-left: 1px solid var(--line); overflow: hidden; display: flex; flex-direction: column; gap: 22px">{right}</aside>'
    return side(p, "cycles") + main(pagehead(named("Cycles", "Cycle"), tab, tabs) + viewbar(p, "list") + f'<div style="flex: 1; min-height: 0; display: flex; border-top: 1px solid var(--line)"><div style="flex: 1; min-width: 0; overflow: hidden">{left}</div>{aside}</div>')
PLANNED = [("todo", [59, 58, 60, 61, 37, 62, 23, 18, 19, 26, 54, 55]), ("backlog", [56, 57, 63, 64])]
def CycleNext():
    p = Page()
    low, high = min(LATELY), max(LATELY)
    first, last = TO + datetime.timedelta(1), TO + datetime.timedelta(14)
    assert sum(len(n) for _, n in PLANNED) == NEXT, "The list has to come to what the running cycle says about the next one."
    left_over = ALL_ - DONE
    lines = "".join(igroup(p, st, len(ns), [crow(p, n, st) for n in ns]) for st, ns in PLANNED)
    top_ = (f'<section><p style="margin: 0; {SMALL}; {MUT}">{day(first)} to {day(last)}</p><h2 style="margin: 2px 0 0; font-size: 19px; line-height: 1.3; font-weight: 700">Undo, and the board by keyboard</h2>'
            f'<p style="margin: 8px 0 0; font-size: 15px; line-height: 1.5"><strong>{NEXT} are planned.</strong> You usually finish {low} to {high}.</p>{usual(NEXT, low, high)}'
            f'<p style="margin: 14px 0 0; line-height: 1.55">{left_over} issues of cycle {CYCLE} are still open. What isn’t done on Sunday comes on top.</p></section>')
    days = f'<section style="padding-top: 18px; border-top: 1px solid var(--line)"><h3 style="margin: 0 0 9px; font-size: 15px; font-weight: 700">Its days</h3><div style="display: flex; align-items: center; gap: 7px">{pick(p.ic("calendar", 15), short(first))}<span style="{MUT}">to</span>{pick(p.ic("calendar", 15), short(last))}</div></section>'
    now_ = f'<section style="padding-top: 18px; border-top: 1px solid var(--line)">{act("Begin it now…")}{small(f"Cycle {CYCLE} then ends today, and its open issues come along.", 8)}</section>'
    return page("The next cycle", p, cycleframe(p, "next", lines, top_ + days + now_))
WAS_FROM, WAS_TO = datetime.date(2026, 11, 23), datetime.date(2026, 12, 6)
WAS = [(16, 2, 0), (16, 4, 1), (17, 4, 3), (17, 5, 3), (17, 5, 4), (17, 5, 5), (17, 5, 5), (18, 5, 6), (18, 6, 7), (19, 6, 8), (19, 5, 10), (19, 5, 12), (19, 4, 13), (19, 4, 14)]
WENT_ON, CANCELED = [15, 12, 17, 36], 1
WAS_DONE = [29, 30, 24, 22, 10, 11, 8, 4, 1]
def CycleOver():
    p = Page()
    all_, _, done = WAS[-1]
    assert len(WAS) == 14 and WAS_FROM.weekday() == 0 and (WAS_TO - WAS_FROM).days == 13 and done == LATELY[-1] and done + len(WENT_ON) + CANCELED == all_, "A finished cycle: its days, and every issue in one place."
    stay = f'<button style="{LINK}; {SMALL}">Take it out again</button>'
    went = f'<section><h2 style="--ko: var(--well); margin: 0; display: flex; align-items: center; gap: 9px; height: 36px; padding: 0 18px; background: var(--well); font-size: 14px; {B}">{p.ic("cycle", 18, MUT)}Moved on to cycle {CYCLE}<span style="font-weight: 400; {MUT}">{len(WENT_ON)}</span></h2>{"".join(crow(p, n, {15: "progress", 12: "review"}.get(n, "todo"), stay) for n in WENT_ON)}</section>'
    show = f'<button style="display: block; width: 100%; height: 38px; padding: 0 18px 0 146px; border: 0; background: none; text-align: left; {B}; color: var(--acc)">Show {done - len(WAS_DONE)} more</button>'
    gone = f'<section><h2 style="margin: 0; display: flex; align-items: center; gap: 9px; height: 36px; padding: 0 18px; background: var(--well); --ko: var(--well); font-size: 14px; {B}">{p.ic("blocked", 18, MUT)}Canceled<span style="font-weight: 400; {MUT}">{CANCELED}</span></h2></section>'
    left = went + igroup(p, "done", done, [crow(p, n, "done") for n in WAS_DONE] + [show]) + gone
    runs = [(WAS_FROM + datetime.timedelta(i), *w) for i, w in enumerate(WAS)]
    under = [(WAS_FROM, short(WAS_FROM)), (WAS_FROM + datetime.timedelta(7), short(WAS_FROM + datetime.timedelta(7))), (WAS_TO, short(WAS_TO))]
    was = (f'<section><p style="margin: 0; {SMALL}; {MUT}">{day(WAS_FROM)} to {day(WAS_TO)}</p><h2 style="margin: 2px 0 0; font-size: 19px; line-height: 1.3; font-weight: 700">One agent for each issue</h2><p style="margin: 8px 0 18px; font-size: 15px; line-height: 1.5"><strong>{done} of {all_} done,</strong> {len(WENT_ON)} moved on, {CANCELED} canceled</p>'
           f'<figure aria-label="Issues of cycle {CYCLE - 1}, day by day" style="margin: 0">{graph(runs, 22, [(0, "0"), (10, "10"), (20, "20")], 168, under, left=26, right=78)}</figure>'
           f'<p style="margin: 14px 0 0; line-height: 1.55; {MUT}">NON-24 was opened again on December 9. The numbers of a finished cycle stay as they were.</p></section>')
    past = [(CYCLE - 1, done, all_, True), (CYCLE - 2, LATELY[1], 17, False), (CYCLE - 3, LATELY[0], 15, False)]
    row_ = lambda n, d, a, on: f'<a {"aria-current=\"true\"" if on else ""} style="display: flex; align-items: center; gap: 12px; min-height: 38px; margin: 0 -10px; padding: 0 10px; border-radius: 7px; {"background: var(--sel)" if on else ""}"><span style="flex: none; width: 62px; {B}">Cycle {n}</span>{progress(d, a)}<span style="flex: none; width: 58px; text-align: right; {SMALL}">{d} of {a}</span></a>'
    before = f'<section style="padding-top: 17px; border-top: 1px solid var(--line)"><h3 style="margin: 0 0 6px; font-size: 15px; font-weight: 700">Finished cycles</h3>{"".join(row_(*c) for c in past)}<button style="{LINK}; margin-top: 8px">Show 3 more</button></section>'
    return page("A finished cycle", p, cycleframe(p, "over", left, was + before))

# ------------------------------------------------ Pages with nothing on them yet
def PlanEmpty():
    p = Page()
    def one(ic, h, t, press="", on=False):
        go = f'<button style="{PRIM if on else SEC}; margin-top: 16px">{press}</button>' if press else ""
        return f'<span style="display: flex; margin: 4px 0 10px -2px">{p.ic(ic, 28, "color: var(--acc)")}</span><h3 style="margin: 0; font-size: 17px; line-height: 1.3; font-weight: 700">{h}</h3><p style="margin: 6px 0 0; line-height: 1.55; text-wrap: pretty">{t}</p>{go}'
    panels = [("Triage", "all answered", one("triage", "Everything has its answer", "What your agents find next comes here by itself.")),
              ("Triage rules", "", one("filter", "No rules yet", "A rule sorts new things before you look. For example: chores go straight to To do.", "Add a rule")),
              ("Templates", "", one("mine", "No templates yet", "With a template every issue has the same parts, also those that agents write.", "New template")),
              ("Recurring issues", "", one("undo", "Nothing comes back yet", "Chores that nobody remembers can come by themselves. For example: try a backup out each month.", "Add one")),
              ("Cycles", "the first one", one("cycle", "Nothing is in this cycle yet", f"Choose what you want to see done by {day(TO)}.", "Choose issues…")),
              ("Cycles", "Finished", one("calendar", "No cycle has ended yet", "After three of them you read here how much you usually finish.")),
              ("Roadmap", "", one("goal", "No initiatives yet", "An initiative is a goal that is bigger than one project. It pays once you have more projects than fit on one screen.", "New initiative")),
              ("A project", "Plan, Overview", one("list", "No steps yet", "Steps are the parts of a project that are finished one after the other. Your agents do the present one first.", "Add a step"))]
    return wide_sheet(p, "Pages with nothing on them yet", "Pages with nothing on them yet", panels, 4, EMPTY_HIGH, tight=True)

# name: (title on the canvas, how it is drawn, small)
PM = [
 [("TriageAnswers", "Triage: what each answer opens", TriageAnswers, (1440, ANSWERS_HIGH)), ("TriageRules", "Triage rules, one of them turned off", TriageRules, False), ("TriageRuleNew", "A rule being made, and another one that wants the same", TriageRuleNew, False),
  ("Templates", "Templates, one of them open", Templates, False), ("FormFill", "A form being filled in", FormFill, False)],
 [("UpdateWrite", "An update being written", UpdateWrite, False), ("GraphNoDay", "The graph, when there is no day to say", GraphNoDay, (1440, NODAY_HIGH)), ("ProjectWaits", "A project that waits for another one", ProjectWaits, False)],
 [("TeamPlanning", "A team’s settings: Triage, estimates and cycles", TeamPlanning, False), ("Estimates", "Estimates: how big an issue is", Estimates, (1440, ESTIMATES_HIGH)), ("VoteRuns", "A vote on an estimate that runs", VoteRuns, False), ("VoteOver", "Votes: asking for one, and how it can end", VoteOver, (1440, VOTES_HIGH))],
 [("Recurring", "Recurring issues", Recurring, False), ("RecurringNew", "Making an issue come back", RecurringNew, False)],
 [("CycleNext", "The next cycle", CycleNext, False), ("CycleOver", "A finished cycle", CycleOver, False), ("PlanEmpty", "Pages with nothing on them yet", PlanEmpty, (1440, EMPTY_HIGH))],
 [("TriageRulesDark", "Triage rules, dark", lambda: TriageRules(mode="Dark"), False), ("UpdateWriteDark", "An update being written, dark", lambda: UpdateWrite(mode="Dark"), False), ("VoteRunsDark", "A vote on an estimate, dark", lambda: VoteRuns(mode="Dark"), False)],
 [("UpdateWriteSmall", "An update being written, smallest window", lambda: UpdateWrite(True), True), ("VoteRunsSmall", "A vote on an estimate, smallest window", lambda: VoteRuns(True), True), ("TeamPlanningSmall", "A team’s settings, smallest window", lambda: TeamPlanning(True), True)],
]
PM = [[(name, title_, _told(newest(_more_issues(draw))), small_) for name, title_, draw, small_ in r] for r in PM]
