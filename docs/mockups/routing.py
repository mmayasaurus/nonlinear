"""Who does which kind of work, and the ways of working that the owner sets (stages 6c and 6d)."""
import rooms
from kit import *
from accounts import QUIET, footer, title
from accounts_more import AWAY, CODEX, FULLEST, GEMINI, GLM, KEY, LINK, NEARLY, ONE, TWO, WARN, gauge, say, swap, thumb
from board import ISS, issue_link
from chats import SMALL, UL, step
from daily import DOWN, page, seg, switch
from needs_you import NOW, TICKS, realtick
from screens import H2, MUT
from teams import adding

# ------------------------------------------------ What all of these drawings say
LEAD = rooms.LEAD  # a sample name, as everywhere: the owner names the main agent
B = "font-weight: 600"
RUNS = {n: runs for n, *_, runs, _ in NOW}
# How much of each account is used. As in `accounts_more.py`, but for Codex: here its 30 days have just begun again, as in the
# drawings of Chats. Whoever is over 80 percent gets no work from the main agent, so with 91 percent nothing could go to Codex.
ROOM = {**FULLEST, CODEX: ("these 30 days", 12, "January 25")}
MODEL = {LEAD: ("Opus 5.6", "High"), ONE: "Opus 5.6", TWO: "Opus 5.6", CODEX: "GPT-6.3-Astra"}
assert RUNS[LEAD] == TWO and RUNS["Madder"] == CODEX and RUNS["Shetland"] == TWO and RUNS["Jacob"] == ONE, "These drawings name who runs on which account. Look at NOW in needs_you.py."
assert min((r[1], a) for a, r in ROOM.items() if r)[1] == CODEX, "The chat says that Codex has the most room."

def radios(p, label, on, *names):
    """The approved switch between a few choices, where exactly one counts."""
    return seg(p, on, *names).replace("<span ", f'<span role="radiogroup" aria-label="{label}" ', 1).replace('<button aria-pressed="', '<button role="radio" aria-checked="')
def flip(on, name):
    return switch(on, "").replace('role="switch"', f'role="switch" aria-label="{name}"', 1)
def crewpage(p, tab, body, small=False, over=""):
    return sidebar(p, "crew", small) + main(crewhead(tab, all_=True) + body) + over
def column(inner, small=False, wide=780, up=0, pad=26):
    """One narrow column, as on every page of settings."""
    return f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: {f"16px 24px 0" if small else f"{pad}px 40px 0"}"><div style="width: {wide}px; max-width: 100%{f"; margin-top: -{up}px" if up else ""}">{inner}</div></div>'
def intro(t, small=False): return f'<p style="margin: 0 0 {12 if small else 18}px; font-size: 15px; line-height: 1.5; text-wrap: pretty">{t}</p>'
def card(rows, label): return f'<ul aria-label="{label}" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{"".join(rows)}</ul>'
def far(p): return f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
def runs(account, model): return f'<span style="{B}">{model}</span> <span style="{MUT}">{account}</span>'

# ------------------------------------------------ Who does what
# name, what it is, who (None: the main agent picks; a name of the crew; or accounts in order), how firmly
JOBS = [("Plan", "Splits a big wish into issues", None, ""), ("Build", "Writes the code and its tests", None, ""),
        ("Adversarial review", "Tries to prove that the work is wrong", [(CODEX, "GPT-6.3-Astra", "High"), (TWO, "Opus 5.6", "High")], "Always"),
        ("Check that it works", "Tries it out, as you would", "Madder", "Usually"), ("Second opinion", "Another model looks at it once", None, ""),
        ("Look things up", "Reads pages and long texts", None, ""), ("Write docs", "Guides, and help in the app", "Jacob", "Usually"),
        ("Design and screens", "How it looks and feels", "Shetland", "Usually"), ("Questions and chores", "Quick answers, small tidying up", [(TWO, "Haiku 5.5", "Low")], "Usually"),
        ("Say it simply", "Makes a text easy for beginners", None, "")]
PICKS = {"mine": "I choose", "both": f"My choices first, {LEAD} picks the rest", "all": f"{LEAD} picks everything"}
def who_(p, who, small=False):
    if who is None: return f'<span style="{MUT}">{LEAD} picks</span>'
    if isinstance(who, str): return f'<span style="display: flex; align-items: center; gap: 9px">{p.av(who, 22)}<span style="{B}">{who}</span><span style="{MUT}">{RUNS[who]}</span></span>'
    first, *rest = who
    line2 = "".join(f'<br><span style="{SMALL}; {MUT}">then {m}, {a}</span>' for a, m, _ in rest)
    return f'<span style="display: flex; align-items: {"flex-start" if rest else "center"}; gap: 9px"><span style="flex: none; width: 22px; display: flex; justify-content: center{"; padding-top: 1px" if rest else ""}">{p.ic("cloud", 18, MUT)}</span><span style="line-height: 1.4">{runs(first[0], first[1])}{line2}</span></span>'
def jobrow(p, job, first, small):
    name, what, who, firm = job
    cols = "150px minmax(0, 1fr) 62px 13px" if small else "164px minmax(0, 1fr) 268px 56px 13px"
    does = "" if small else f'<span style="{MUT}">{what}</span>'
    return f'<li style="{"" if first else "border-top: 1px solid var(--line)"}"><button aria-haspopup="dialog" style="display: grid; grid-template-columns: {cols}; align-items: center; gap: 12px; width: 100%; min-height: {42 if small else 45}px; box-sizing: border-box; padding: {"5px 14px" if isinstance(who, list) and len(who) > 1 else "0 14px"}; border: 0; background: none; text-align: left; line-height: 1.35"><span style="font-size: 15px; font-weight: 700">{name}</span>{does}{who_(p, who, small)}<span style="{SMALL}; {B if firm == "Always" else MUT}">{firm}</span>{far(p)}</button></li>'
def leadcard(p, small=False):
    model, effort = MODEL[LEAD]
    return f'<section aria-label="Your main agent" style="display: flex; align-items: center; gap: 15px; padding: {11 if small else 14}px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{p.av(LEAD, 46)}<div style="flex: 1; min-width: 0; line-height: 1.45"><span style="{SMALL}; {MUT}">Your main agent. You talk with them, and they hand on the work.</span><h2 style="margin: 0; font-size: 17px; line-height: 1.3; font-weight: 700">{LEAD}</h2><span>{model}, {effort.lower()} effort, on {TWO}. <span style="{MUT}">If this account rests, they wait.</span></span></div><button aria-haspopup="dialog" aria-label="Change your main agent" style="{SEC}">Change…</button></section>'
def picking(p, on, small=False):
    says_ = {"mine": "Only what you have set below counts. Where nothing is set, whoever has the work does it.",
             "both": f"Where you have set somebody, that counts. For the rest, {LEAD} takes whoever suits, and you can always ask why.",
             "all": f"{LEAD} takes whoever suits. What you have set below stays written down, but isn’t used right now."}[on]
    return f'<section style="margin: {14 if small else 20}px 0 {12 if small else 16}px"><h2 id="picks" style="margin: 0 0 7px; font-size: 15px; font-weight: 700">Who picks?</h2>{radios(p, "Who picks?", PICKS[on], *PICKS.values())}<p style="margin: 7px 0 0; line-height: 1.5">{says_}</p></section>'
def jobspage(p, small=False, on="both"):
    rows = [jobrow(p, j, i == 0, small) for i, j in enumerate(JOBS)] + [adding(p, "Add a job")]
    return crewpage(p, "jobs", column(intro("Here you say who does which kind of work.", small) + leadcard(p, small) + picking(p, on, small) + card(rows, "Kinds of work"), small), small)
def Jobs(small=False):
    p = Page()
    return page("Who does what", p, jobspage(p, small) + (thumb(74, 400) if small else ""), small)

# ------------------------------------------------ The main agent hands something on
def handed(p, by, because, *links):
    """One quiet line below an answer: who gave it, and why they were asked."""
    more = "".join(f'<button style="{LINK if i == 0 else AWAY}">{t}</button>' for i, t in enumerate(links))
    return f'<span style="display: flex; align-items: flex-start; gap: 8px; margin-top: 7px; font-size: 14px; line-height: 1.45">{p.ic("cloud", 17, f"margin-top: 2px; {MUT}")}<span style="{MUT}"><span style="{B}; color: var(--ink)">Answered by {by}.</span> {because}<span style="display: flex; gap: 16px; margin-top: 2px">{more}</span></span></span>'
NEW = "Show how long an issue has waited"  # NON-38, which the main agent has just filed
def offer(p, why=False):
    """The button that hands on work. Nonlinear writes it, not the agent, and nothing starts before it is pressed."""
    ask = f'<button aria-expanded="{"true" if why else "false"}" style="{QUIET}{"; background: var(--sel); color: var(--ink)" if why else ""}">Why?</button>'
    return f'<section aria-label="Give NON-38 to somebody" style="margin-top: 11px; padding: 14px 16px 15px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)"><div style="display: flex; align-items: center; gap: 13px">{p.av("Madder", 40)}<div style="flex: 1; min-width: 0; line-height: 1.45"><h3 style="margin: 0; font-size: 15px; font-weight: 700">NON-38, {NEW}</h3><span style="font-size: 14px">Madder is free again, and knows these files already. Codex has the most room.</span></div></div><div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 13px"><button style="{PRIM}">Give this to Madder, on Codex</button><button style="{SEC}">Somebody else…</button>{ask}</div></section>'
def workrow(p, n, issue, state="", c="--mut", pr=None):
    """Somebody who works for the main agent: their issue and their pull request, live."""
    st = "stuck" if c == "--stuck" else ISS[issue][0]
    note = f'<span style="flex: none; color: var({c}); {"" if c == "--mut" else B}">{state}</span>' if state else ""
    pull_ = f'<a style="display: flex; align-items: center; gap: 7px; min-height: 22px">{p.ic("pr", 15, "color: var(--rev)" if pr[1] != "Draft" else MUT)}<span style="{B}">Pull request {pr[0]}</span><span style="{MUT}">{pr[1]}</span></a>' if pr else ""
    return f'<li style="display: flex; gap: 11px">{p.av(n, 30)}<div style="flex: 1; min-width: 0; {SMALL}; line-height: 1.4"><div style="display: flex; align-items: baseline; gap: 6px"><span style="flex: 1; font-size: 14px"><span style="{B}">{n}</span> <span style="{SMALL}; {MUT}">{RUNS[n]}</span></span>{note}</div><a {issue_link(issue)} style="display: flex; align-items: center; gap: 7px; min-height: 22px">{p.st(st, 15)}<span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap"><span style="{MUT}">NON-{issue}</span> {ISS[issue][2]}</span></a>{pull_}</div></li>'
def beside(p):
    """What stands beside the main agent's chat: the goal, and the issues and pull requests of everybody who works for them."""
    goal = f'<section><p style="margin: 0 0 3px; {SMALL}; {MUT}">{LEAD} leads</p><h2 style="margin: 0 0 12px; font-size: 17px; line-height: 1.3; font-weight: 700; text-wrap: balance">{rooms.GOAL}</h2>{rooms.goalbar(1, 6)}<p style="margin: 7px 0 0; {SMALL}; {MUT}">1 of 6 proven</p><div style="display: flex; gap: 8px; margin-top: 14px"><a href="GoalRun.dc.html" style="{SEC}; box-sizing: border-box">{p.ic("list", 16)}Open the plan</a><button style="{SEC}">{p.ic("pause", 16)}Pause</button></div></section>'
    rows = [workrow(p, "Merino", 14, "12 min", pr=(33, "Draft")), workrow(p, "Shetland", 12, "40 min", pr=(31, "Open")), workrow(p, "Weld", 21, "Stuck, 9 min", "--stuck")]
    return f'<aside aria-label="What {LEAD} leads" style="--ko: var(--panel); flex: 1; min-width: 0; box-sizing: border-box; padding: 18px 20px; display: flex; flex-direction: column; gap: 20px">{goal}<section style="padding-top: 18px; border-top: 1px solid var(--line)"><h2 style="margin: 0 0 12px; font-size: 14px; font-weight: 700">Work for {LEAD} now, 3</h2><ul style="{UL}; display: flex; flex-direction: column; gap: 16px">{"".join(rows)}</ul></section></aside>'
def handing(p, why=False):
    line = handed(p, "Codex", "Has the most room, and is good with questions like this.", "Why?", "Ask somebody else")
    return [rooms.said(p, "you", "What is the difference between a merge and a squash?"),
            rooms.said(p, "it", "A merge keeps every single step of the work. A squash presses all of them into one, so the list stays short, but the steps in between are gone.", more=line),
            rooms.said(p, "you", "The list should say how long an issue has been waiting. Can somebody build that?"),
            rooms.said(p, "it", "Yes, and it’s small. I’ve filed it as NON-38. It only touches the list, and one test.", more=offer(p, why))]
def HandedOn():
    return rooms.LeadChat(lambda p: (handing(p), beside(p)), "The main agent hands something on")

# ------------------------------------------------ Ways of working
# name, which issues go that way, its steps in a few words, how many runs it adds
WAYS = [("Quick", "Docs and chores", ["Build", "Your commands", "Pull request", "Merge"], "Nothing extra"),
        ("Usual", "Bugs, and everything else", ["Build", "Your commands", "1 adversarial review", "Pull request", "Check that it works", "Merge"], "About 1 more run"),
        ("Careful", "Features, and anything marked “Look closer” or “Be careful”", ["Plan", "Build", "Your commands", "3 adversarial reviews", "Second opinion", "5 more steps"], "About 4 more runs")]
RULES = [("At most 400 changed lines in a pull request", True), ("At most 4 agents at once", True), ("Ask me before you add a package", False), ("Write so that somebody new understands it", False)]
FIXED = ["One agent for each issue", "Nobody accepts proof of their own work", "Whoever reviews it didn’t build it", "Nothing on GitHub is overwritten by force", "The limits on money hold", "Stop always works"]
def sure(p, yes):
    """The two kinds of rules, told apart by a mark and by words."""
    ic, c, t = ("seal", "--done", "Nonlinear makes sure") if yes else ("comment", "--mut", "Every agent is told")
    return f'<span style="flex: none; display: flex; align-items: center; gap: 7px; width: 178px; {SMALL}; {"" if yes else MUT}">{p.ic(ic, 17, f"color: var({c})")}{t}</span>'
def wayrow(p, way, first):
    name, which, steps, more = way
    then = f'<span style="flex: none; display: flex; {MUT}; opacity: .8">{p.ic("chevron", 11)}</span>'
    words = then.join(f'<span style="white-space: nowrap; {MUT if "more steps" in s else ""}">{s}</span>' for s in steps)
    return f'<li style="{"" if first else "border-top: 1px solid var(--line)"}"><a {"href=\"Way.dc.html\"" if name == "Careful" else "tabindex=\"0\""} style="display: flex; align-items: center; gap: 14px; padding: 12px 16px 13px"><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: flex; align-items: baseline; gap: 10px"><span style="font-size: 15px; font-weight: 700">{name}</span><span style="{MUT}">{which}</span></span><span style="display: flex; flex-wrap: wrap; align-items: center; gap: 2px 7px; margin-top: 3px">{words}</span></span><span style="flex: none; {SMALL}; {MUT}">{more}</span>{far(p)}</a></li>'
def Ways():
    p = Page()
    ways = card([wayrow(p, w, i == 0) for i, w in enumerate(WAYS)] + [adding(p, "Add a way")], "Ways of working")
    more = lambda t: f'<button aria-label="More about “{t}”" style="flex: none; width: 28px; height: 28px; margin-right: -6px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("more", 17)}</button>'
    rules = card([f'<li style="display: flex; align-items: center; gap: 12px; min-height: 42px; padding: 0 14px 0 16px{"" if i == 0 else "; border-top: 1px solid var(--line)"}"><span style="flex: 1; min-width: 0; font-weight: 500">{t}</span>{sure(p, yes)}{more(t)}</li>' for i, (t, yes) in enumerate(RULES)] + [adding(p, "Add a rule")], "Rules for everybody")
    honest = f'<p style="margin: 9px 0 0; {SMALL}; line-height: 1.5; {MUT}">What Nonlinear makes sure of is checked before the work goes on. What agents are told, they mostly follow, but nobody can promise it.</p>'
    fixed = f'<section style="margin-top: 22px"><h2 style="margin: 0 0 6px; font-size: 14px; font-weight: 700">What no rule can turn off</h2><ul style="{UL}; display: grid; grid-template-columns: 1fr 1fr; gap: 2px 28px; {SMALL}; line-height: 1.6; {MUT}">{"".join(f"<li style=\"display: flex; gap: 9px\"><span aria-hidden=\"true\" style=\"flex: none; width: 4px; height: 4px; margin-top: 9px; border-radius: 2px; background: var(--mut)\"></span>{t}</li>" for t in FIXED)}</ul></section>'
    body = intro("The steps that each piece of work goes through, from before anybody starts until after it is merged.") + ways + f'<h2 style="margin: 24px 0 9px; font-size: 15px; font-weight: 700">Rules for everybody</h2>' + rules + honest + fixed
    return page("Ways of working", p, crewpage(p, "ways", column(body)))

# ------------------------------------------------ One way, opened
# name, what it does here, who (None: the main agent picks)
CAREFUL = [("Plan first", "Big ones wait for your yes", None), ("Build", "Tests come first", None), ("Your commands", "Tests, style and 1 script have to end well", ""),
           ("Adversarial review", "", None), ("Second opinion", "Once, from another family of models", None), ("Open the pull request", "As a draft, at most 400 changed lines", ""),
           ("Comments on GitHub", "Each one is answered, in at most 3 rounds", ""), ("Check that it works", "Somebody who had no part in it", "Madder"), ("Merge", "By itself, when it is clean and proven", ""), ("Afterwards", "A note for the shared brain, follow-ups as issues", "")]
ROUNDS = 3
assert WAYS[2][3] == f"About {ROUNDS + 1} more runs" and len(CAREFUL) == 10, "What a way costs is its rounds and the second opinion."
def stepper(name, n):
    b = lambda sign, t: f'<button aria-label="{t}" style="width: 30px; height: 28px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 6px; background: none; font-size: 17px; line-height: 1">{sign}</button>'
    return f'<span style="display: inline-flex; align-items: center; gap: 10px"><span id="n-{name}" style="{B}">{name}</span><span role="group" aria-labelledby="n-{name}" style="display: inline-flex; align-items: center; border: 1px solid var(--line); border-radius: 8px; background: var(--card)">{b("−", "One less")}<span role="status" style="min-width: 24px; text-align: center; font-size: 15px; font-weight: 700">{n}</span>{b("+", "One more")}</span></span>'
def review(p, small=False):
    """The step Adversarial review, open in place."""
    f = lambda name, text: f'<li style="display: flex; align-items: center; gap: 10px; min-height: 43px"><span style="flex: 1; min-width: 0; line-height: 1.35"><span style="{B}">{name}</span><br><span style="{SMALL}; {MUT}">{text}</span></span><span style="flex: none; margin-right: -8px">{flip(True, name)}</span></li>'
    t = lambda name, on=True: f'<li><label style="display: flex; align-items: center; gap: 10px; min-height: 29px">{realtick(p, on, size=17)}{name}</label></li>'
    own = f'<li style="margin-top: 5px"><div role="textbox" aria-label="In my own words" style="box-sizing: border-box; min-height: 34px; padding: 6px 11px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); line-height: 20px">Words that only programmers know</div></li>'
    h = lambda x: f'<h3 style="margin: 0 0 3px; {SMALL}; font-weight: 500; {MUT}">{x}</h3>'
    left = f'<div style="flex: 1; min-width: 0">{h("In each round")}<ul style="{UL}">{f("Stop early", "When a round finds nothing important")}{f("Somebody new each round", "Nobody who has looked at it before")}{f("Another family of models", "What Claude built, Claude doesn’t review")}</ul></div>'
    right = f'<div style="flex: 1; min-width: 0">{h("What they look for")}<ul style="{UL}">{t("Security")}{t("Lost data")}{t("What a beginner would trip over")}{own}</ul></div>'
    r = lambda name, inner: f'<div style="display: flex; align-items: center; gap: 12px; min-height: 40px; border-top: 1px solid var(--line)"><span style="flex: 1; min-width: 0; {B}">{name}</span>{inner}</div>'
    first, then = JOBS[2][2]
    does = f'<button aria-haspopup="dialog" aria-label="Who does it: as set under Who does what. Change" style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 10px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); {SMALL}; font-weight: 500"><span>{first[1]}, then {then[1]}</span><span style="{MUT}">as in Who does what</span>{DOWN(p, 11)}</button>'
    return f'<div style="flex: 1; min-width: 0; padding: 12px 16px 6px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)"><div style="display: flex; align-items: center; gap: 14px; margin-bottom: 9px"><button aria-expanded="true" style="flex: 1; min-width: 0; padding: 0; border: 0; background: none; text-align: left; line-height: 1.4"><span style="font-size: 15px; font-weight: 700">Adversarial review</span><br><span style="{MUT}">Tries to prove that the work is wrong</span></button>{stepper("Rounds", ROUNDS)}</div><div style="display: flex; gap: 32px; margin-bottom: 9px">{left}{right}</div>{r("Who does it", does)}{r("What counts", radios(p, "What counts", "Only what is important", "Only what is important", "Everything"))}{r(f"Still something important after round {ROUNDS}?", radios(p, "After the last round", "Ask me", "Ask me", "One more builder", "Go on, and write it down"))}</div>'
def wayline(p, steps, small=False, open_="Adversarial review", inside=None):
    """The steps on one line, from top to bottom."""
    line = '<span aria-hidden="true" style="position: absolute; left: 7px; top: 0; bottom: 0; width: 2px; background: var(--line)"></span>'
    def knot(on, top_="50%"): return f'<span aria-hidden="true" style="position: absolute; left: 2px; top: {top_}; width: 12px; height: 12px; margin-top: -6px; box-sizing: border-box; border: 2px solid var({"--acc" if on else "--mut"}); border-radius: 6px; background: var({"--acc" if on else "--panel"})"></span>'
    end = lambda t, top_: f'<li style="position: relative; padding-left: 34px; min-height: 24px; {SMALL}; line-height: 24px; {MUT}"><span aria-hidden="true" style="position: absolute; left: 7px; top: {top_}; bottom: 0; width: 2px; background: var(--line)"></span><span aria-hidden="true" style="position: absolute; left: 3px; top: 11px; width: 10px; height: 2px; background: var(--mut)"></span>{t}</li>'
    out = []
    for name, what, who in steps:
        if name == "Afterwards":
            out.append(end("After it is merged", "0"))
            line = line.replace("bottom: 0", "bottom: 50%")  # here the line ends
        if name == open_:
            out.append(f'<li style="position: relative; display: flex; padding: 5px 0 6px 34px">{line}{knot(True, "28px")}{inside or review(p, small)}</li>')
            continue
        does = "" if who == "" else who_(p, who)
        cols = "168px minmax(0, 1fr) 13px" if small else "184px minmax(0, 1fr) 196px 13px"
        out.append(f'<li style="position: relative; padding-left: 34px">{line}{knot(False)}<button aria-expanded="false" style="display: grid; grid-template-columns: {cols}; align-items: center; gap: 12px; width: 100%; min-height: 34px; padding: 0 16px; border: 0; background: none; text-align: left; line-height: 1.35"><span style="font-size: 15px; {B}">{name}</span><span style="{MUT}">{what}</span>{"" if small else f"<span>{does}</span>"}{far(p)}</button></li>')
    return f'<ol style="{UL}">{end("Before anybody starts", "12px")}{"".join(out)}</ol>'
def wayhead(p, small=False):
    crumb = f'<p style="margin: 0; display: flex; align-items: center; gap: 9px"><a href="Ways.dc.html" style="{B}; color: var(--acc)">Ways of working</a><span style="display: flex; {MUT}">{p.ic("chevron", 12)}</span></p>'
    return f'<div style="display: flex; align-items: flex-end; gap: 12px; margin-bottom: {8 if small else 10}px"><div style="flex: 1; min-width: 0; line-height: 1.45"><div style="display: flex; align-items: center; gap: 9px">{crumb}<h2 style="margin: 0; font-size: 21px; line-height: 1.25; font-weight: 700">Careful</h2></div><p style="margin: 4px 0 0"><span style="{MUT}">For features, and anything marked “Look closer” or “Be careful”.</span> {WAYS[2][3]} for each issue.</p></div><button style="{SEC}">{p.ic("plus", 16)}Add a step</button></div>'
def Way(small=False, mode="Light"):
    p = Page()
    foot = f'<p style="margin: 6px 0 0; {SMALL}; {MUT}">Changes count for work that starts from now on.</p>'
    return page("A way of working, opened", p, crewpage(p, "ways", column(wayhead(p, small) + wayline(p, CAREFUL, small) + foot, small, wide=860, pad=16), small), small, extra_css=TICKS, mode=mode)

# name: (title on the canvas, how it is drawn, small)
R = [
 [("Jobs", "Who does what", Jobs, False), ("HandedOn", "The main agent hands something on", HandedOn, False)],
 [("Ways", "Ways of working", Ways, False), ("Way", "A way of working, opened", Way, False)],
]
