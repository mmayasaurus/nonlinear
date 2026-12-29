"""Stage 9a, planning (set planning1): Triage, where what the agents find waits for a yes; the page of a project with its
steps, its graph and its latest update; the running cycle beside the next one; and the roadmap, where one goal holds
several projects. The numbers are worked out here from the same weeks and issues that are drawn, so that they agree."""
import datetime, math, re
import yours  # it brings the icon for a timeline along
from kit import *
from board import chip
from chats import SMALL, UL
from daily import DOWN, igroup, irow, page, pick
from issue import act, add, head, outside, prop, value
from rest import nothing
from routing import B, INFO, named, told
from screens import H2, MUT, top
from teams import dot
from usage import BAR, GRAY, LINK, ticks
from waiting import body_, note, one, opened, part

TODAY = datetime.date(2026, 12, 16)  # a Wednesday
def day(d, year=False): return f"{d:%B} {d.day}" + (f", {d.year}" if year else "")
def short(d): return f"{d:%b} {d.day}"

I.update({
 "triage": dict(line=["M12 3.900c.1 2.300.1 4.600 0 6.900", "M12 10.800c-3.900.3-5.800 2.500-5.900 7.400", "M12 10.800c3.900.3 5.800 2.500 5.900 7.400", "M3.600 15.900c.9.8 1.700 1.700 2.500 2.900.8-1.100 1.700-2.100 2.700-2.900", "M15.300 15.900c.9.800 1.800 1.700 2.600 2.900.8-1.100 1.600-2.100 2.600-2.900"]),
 "cycle": dict(line=["M18.900 8.600c-1.400-2.700-3.800-4.200-6.700-4.200-4.400 0-7.700 3.300-7.700 7.700s3.300 7.700 7.700 7.700c3.500 0 6.300-2.100 7.300-5.300", "M19.500 4.300c.1 1.500 0 3-.2 4.500-1.500.1-3 .1-4.500-.1"]),
 "goal": dict(body=["M12.300 3.900c4.700-.1 8.100 3.600 8 8.200-.1 4.700-3.700 8.200-8.300 8.100-4.600-.1-8.100-3.500-8-8.200.1-4.600 3.600-8 8.300-8.100z"], det=["M12.100 8.500c2 0 3.500 1.600 3.500 3.500 0 2-1.500 3.600-3.500 3.600s-3.500-1.600-3.500-3.500c0-2 1.500-3.600 3.500-3.600z"]),
})
PLAN_INFO = {
 "Cycle": "A short time with a beginning and an end, here two weeks. You choose what you want to see done by then. What isn’t done moves on to the next one.",
 "Initiative": "A goal that is bigger than one project. It holds projects, and smaller goals below it. A project can be part of two.",
 "Estimate": "A number that says how big an issue is beside the others. It says nothing about hours. What is too big for one run is better split into parts first.",
}
assert all(len(t) <= 240 for t in PLAN_INFO.values())
def _told(draw):
    """The texts are there only while a drawing of this file is made. An i is numbered by its place, and the other drawings keep theirs."""
    def run():
        INFO.update(PLAN_INFO)
        try: return draw()
        finally:
            for t in PLAN_INFO: del INFO[t]
    return told(run)

# ------------------------------------------------ What the pages share
def side(p, active, waits="7", bare=False, small=False):
    """The sidebar of a team that has all three turned on. They stand under its issues, because all of it belongs to this team. `small`: the crew is one line of faces, so that everything else keeps its place."""
    html = sidebar(p, active, small, bare=bare)
    def line(key, ic, t, to, n=""):
        on = key == active
        return (f'<a href="{to}.dc.html" {"aria-current=\"page\"" if on else ""} style="display: flex; align-items: center; gap: 10px; height: {26 if small else 32}px; padding: 0 10px; border-radius: 7px; '
                f'{"background: var(--sel); --ko: var(--sel); font-weight: 600" if on else "font-weight: 500"}">{p.ic(ic)}<span style="flex: 1">{t}</span>{f"<span style=\"{SMALL}; font-weight: 400; {MUT}\">{n}</span>" if n else ""}</a>')
    more = line("triage", "triage", "Triage", "Triage", waits) + line("cycles", "cycle", "Cycles", "CycleNow") + line("roadmap", "goal", "Roadmap", "Roadmap")
    html, n = re.subn(r'(<a href="FlagsList\.dc\.html"(?:(?!</a>).)*?>All issues</span></a>)', lambda m: m[1] + "\n" + more, html, count=1, flags=re.S)
    assert n == 1, "The sidebar has changed: look where All issues stands."
    if small:
        sign = {"Waiting on you": p.ic("waiting", 15, "color: var(--ask)"), "Stuck": p.st("stuck", 14)}  # the same shapes as on the board, so that the color isn't alone
        badge = lambda s: f'<span style="position: absolute; right: -10px; bottom: -6px; width: 18px; height: 18px; display: grid; place-items: center; border-radius: 9px; background: var(--side); --ko: var(--side)">{sign[s]}</span>' if s in sign else ""
        crew = "".join(f'<a href="CrewWork.dc.html" aria-label="{n}: {s}" style="position: relative; display: flex">{p.av(n, 22)}{badge(s)}</a>' for n, s in (("Merino", "Working"), ("Shetland", "Working"), ("Jacob", "Waiting on you"), ("Weld", "Stuck")))
        html, n = re.subn(r'(On shift now</p>).*?(</div>\s*<div style="margin-top: auto)', lambda m: f'{m[1]}<div style="display: flex; align-items: center; gap: 17px; height: 26px; padding: 0 10px">{crew}</div>{m[2]}', html, count=1, flags=re.S)
        assert n == 1, "The sidebar has changed: look where the crew stands."
    return html
def phead(p, tab, name="", small=False):
    """The head of a project with the tabs that it has in the end: Issues, Plan, Room, Pages, Settings. `name`: another project than Claims and status."""
    html = projhead(p, tab, small)
    row = re.search(r'<div style="display: flex; gap: 2px">(.*?)</div>', html, re.S)
    has_ = {re.sub("<[^>]+>", "", a): a for a in re.findall(r"<a .*?</a>", row[1], re.S)}
    has_["Pages"] = has_["Docs"].replace(">Docs<", ">Pages<")
    has_["Settings"] = has_["Room"].replace(">Room<", ">Settings<").replace("Rooms.dc.html", "ProjectSettings.dc.html")
    html = html.replace(row[1], "".join(has_[t] for t in ("Issues", "Plan", "Room", "Pages", "Settings"))).replace('"Plan.dc.html', '"ProjectPlan.dc.html')
    if not name: return html
    html, n = re.subn(r'<div style="display: flex; gap: 4px"><svg.*?</div>', "", html, flags=re.S)  # nobody is at work in it yet
    assert n == 1
    return html.replace("Claims and status", name)
def switcher(p, label, on, *ways, right=""):
    """A few ways to look at the same thing. It looks like Board and List."""
    one_ = lambda k, ic, t, to: f'<a href="{to}.dc.html" {"aria-current=\"page\"" if k == on else ""} style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: 6px; {"background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); font-weight: 600" if k == on else MUT}">{p.ic(ic, 16)}{t}</a>'
    return f'<div style="flex: none; display: flex; align-items: center; gap: 8px; padding: 10px 18px"><nav aria-label="{label}" style="--ko: var(--well); display: flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--well)">{"".join(one_(*w) for w in ways)}</nav><div style="margin-left: auto">{right}</div></div>'

# How it is going, as somebody said it. The shape says it too, and the word always stands beside it.
HEALTH = {"on": ("On track", "--done", '<circle cx="6" cy="6" r="5"></circle>'), "risk": ("At risk", "--prog", '<path d="M6 .8 11.6 11H.4z"></path>'), "off": ("Off track", "--stuck", '<path d="M6 0l6 6-6 6-6-6z"></path>')}
def health(key, size=14):
    t, c, shape = HEALTH[key]
    return f'<span style="display: inline-flex; align-items: center; gap: {7 if size < 16 else 9}px; font-size: {size}px; font-weight: 700; color: var({c}); white-space: nowrap"><svg width="16" height="{size - 2}" viewBox="0 0 12 12" aria-hidden="true" fill="currentColor" style="flex: none">{shape}</svg>{t}</span>'
def progress(done, all_, wide=""):
    """How much is done, as a thin bar."""
    return f'<span role="img" aria-label="{done} of {all_} done" style="{f"flex: none; width: {wide}" if wide else "flex: 1"}; height: 6px; border-radius: 3px; background: color-mix(in srgb, var(--rev) 18%, var(--panel)); overflow: hidden"><span style="display: block; width: {done / all_ * 100:.1f}%; height: 100%; border-radius: 3px; background: {BAR}"></span></span>'

def graph(points, most, steps, h, under, until=None, left=30, right=92):
    """How the work stood on each day: `points` are (day, in all, begun and not done, done). Every band says at its end in words what it is.
    `under`: (day, word) below the line. `until`: the last day that there is room for, if it isn't the last point."""
    first, last = points[0][0], until or points[-1][0]
    x = lambda d: (d - first).days / (last - first).days * 100
    y = lambda v: 100 - v / most * 100
    way = lambda vals: " ".join(f"{x(pt[0]):.2f},{y(v):.2f}" for pt, v in zip(points, vals))
    all_, done, both = [pt[1] for pt in points], [pt[3] for pt in points], [pt[2] + pt[3] for pt in points]
    back = lambda vals: " ".join(reversed(way(vals).split()))
    end = x(points[-1][0])
    line = lambda vals, c, w=2: f'<polyline points="{way(vals)}" fill="none" stroke="{c}" stroke-width="{w}" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"></polyline>'
    fill = lambda pts, much: f'<polygon points="{pts}" fill="color-mix(in srgb, var(--rev) {much}%, var(--panel))"></polygon>'
    draw = (f'<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" style="position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible">'
            f'{fill(f"{x(first):.2f},100 {way(done)} {end:.2f},100", 34)}{fill(f"{way(both)} {back(done)}", 13)}{line(both, "color-mix(in srgb, var(--rev) 55%, var(--panel))", 1.5)}{line(done, BAR, 2.5)}{line(all_, GRAY)}</svg>')
    name = lambda v, n, t: f'<span style="position: absolute; left: calc({end:.2f}% + 10px); bottom: calc({v / most * 100:.2f}% - 9px); {SMALL}; line-height: 18px; padding: 0 5px; margin-left: -5px; background: var(--panel); white-space: nowrap"><span style="font-weight: 700">{n}</span> {t}</span>'
    names = name(all_[-1], all_[-1], "in all") + name((both[-1] + done[-1]) / 2, both[-1] - done[-1], "begun") + name(done[-1] / 2, done[-1], "done")
    dates_ = "".join(f'<span style="position: absolute; left: {x(d):.2f}%; transform: translateX({"0" if d == first else "-100%" if d == until else "-50%"}); white-space: nowrap">{t}</span>' for d, t in under)
    return (f'<div style="position: relative; height: {h}px; margin-right: {right}px">{ticks(steps, most, left)}<div style="position: absolute; inset: 0 0 0 {left}px">{draw}{names}</div></div>'
            f'<div aria-hidden="true" style="position: relative; height: 18px; margin: 7px {right}px 0 {left}px; {SMALL}; line-height: 18px; {MUT}">{dates_}</div>')

# ------------------------------------------------ Triage
# number, who found it, when, what, where it was found
FOUND = [(53, "Weld", "12 min", "Pictures in old issues don’t come over", 21), (52, "Merino", "40 min", "A claim ends when the Mac goes to sleep", 14), (51, "Shetland", "2 hr", "The board jumps when a card is dropped", 12),
         (50, "Madder", "3 hr", "Say how many changes wait for the internet", 28), (49, "Niddy", "Yesterday", "Two labels differ only in a capital letter", 34)]
SENT = [(48, "olive-tern", "Yesterday", "Let me sort the list by age"), (47, "quiet-heron", "Monday", "The window opens empty on a second screen")]
WAITS = len(FOUND) + len(SENT)
def triagehead(p, sub):
    return top("Triage", sub, f'<button style="{SEC}">{p.ic("filter", 16)}Rules</button>')
def cloudface(p, size=32):
    return f'<span role="img" aria-label="From outside" style="flex: none; width: {size}px; height: {size}px; display: grid; place-items: center; border-radius: {round(size * .3)}px; background: var(--well); --ko: var(--well)">{p.ic("cloud", 19, MUT)}</span>'
def triagelist(p, on, small=False):
    sub = lambda t: f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">{t}</span>'
    ours_ = [one(p.av(who, 24 if small else 32), who if small else f"{who}, NON-{n}", when, t, n == on, "" if small else sub(f"Found while at NON-{at}")) for n, who, when, t, at in FOUND]
    theirs = [one(cloudface(p, 24 if small else 32), who if small else f"{who}, NON-{n}", when, t, n == on, "" if small else f'<span style="display: block; margin-top: 2px">{outside(p)}</span>') for n, who, when, t in SENT]
    away = f'<button aria-expanded="false" style="display: flex; align-items: center; gap: 9px; width: 100%; min-height: 36px; padding: 0 12px; border: 0; border-top: 1px solid var(--line); background: none; text-align: left">{p.ic("chevron", 13, MUT)}<span style="{B}">Put away</span><span style="{SMALL}; {MUT}">2, the next comes back on Monday</span></button>'
    return f'<section aria-label="What waits for your yes" style="flex: 0 0 {244 if small else 390}px; box-sizing: border-box; padding: {8 if small else 14}px {6 if small else 10}px 0; border-right: 1px solid var(--line); overflow: hidden; display: flex; flex-direction: column; gap: {6 if small else 14}px">{part("Found by your agents", ours_)}{part("Sent from outside", theirs)}{away}</section>'
def suggestion(p, first, what, why, by=""):
    """One suggestion: what it would set, and why. One press takes it, one turns it down."""
    who = by and p.av(by, 24) or f'<span style="flex: none; width: 24px; display: flex; justify-content: center">{p.ic("same", 19, "color: var(--acc)")}</span>'
    no = f'<button aria-label="No, not this" style="width: 30px; height: 30px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close", 15)}</button>'
    return f'<li style="display: flex; align-items: center; gap: 12px; padding: 10px 8px 11px 14px{"" if first else "; border-top: 1px solid var(--line)"}">{who}<span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: flex; align-items: center; gap: 7px; font-weight: 700">{what}</span><span style="{MUT}; {SMALL}">{why}</span></span><span style="flex: none; display: flex; align-items: center; gap: 2px">{act("Use it")}{no}</span></li>'
def answers(p, small=False):
    """The five answers. A key stands beside those that have one, if there is room."""
    cap = lambda k: "" if small else kbd(k)
    tight = "; padding: 0 9px" if small else ""
    one_ = f'<kbd style="box-sizing: border-box; min-width: 20px; padding: 0 5px; border: 1px solid currentColor; border-radius: 5px; font: inherit; {SMALL}; font-weight: 500; line-height: 18px; text-align: center; opacity: .85">1</kbd>'
    first = f'<button style="{PRIM}; height: 36px{tight}">Take it{"" if small else one_}</button>'
    rest = "".join(f'<button style="{SEC}; height: 36px{tight}">{t}{cap(k) if k else ""}</button>' for t, k in (("Decline…", "2"), ("Duplicate…", "3"), ("Put away…", "H"), ("Ask back…", "")))
    to = f'<button aria-haspopup="menu" style="display: inline-flex; align-items: center; gap: 6px; height: 26px; margin: 0 1px; padding: 0 7px; border: 1px solid var(--line); border-radius: 6px; background: none; {SMALL}; {B}">{p.st("todo", 15)}To do{DOWN(p, 11)}</button>'
    return f'<div role="group" aria-label="Your answer" style="display: flex; gap: {5 if small else 8}px">{first}{rest}</div><p style="margin: 10px 0 0; display: flex; align-items: center; gap: 5px; {SMALL}; {MUT}">If you take it, it goes to {to} and an agent can begin on it.</p>'
def Triage(small=False, mode="Light"):
    p = Page()
    line = lambda t: f'<li style="display: flex; align-items: center; gap: 9px; min-height: 28px">{p.st("todo", 16)}<span>{t}</span></li>'
    means = f'<section style="flex: none; max-width: 660px">{H2("Done means")}<ul style="{UL}; margin-top: 4px">{line("Every picture in an old issue is here after the import")}{line("What couldn’t be fetched is named in the report")}</ul></section>'
    m = lambda ic: p.ic(ic, 15)
    has_ = f'<div style="flex: none; max-width: 660px; display: flex; flex-wrap: wrap; gap: 7px">{pick(m("shape"), "Bug")}{pick(wave(PROJ[0][1], 15), PROJ[0][0])}{pick(m("tag"), "Label", False)}{pick(p.pri("medium", 14), "Priority", False)}{pick(m("person"), "Owner", False)}</div>'
    similar = f'<button style="{LINK}; {SMALL}">4 of the 5 most similar issues</button> have it.'
    two = suggestion(p, True, f'<span style="font-weight: 500">Label</span>{dot("--prog")}Import', similar) + suggestion(p, False, f'<span style="font-weight: 500">Priority</span>{p.pri("high", 15)}High', "Shetland: “Once Linear is closed, nobody can fetch them any more.”", "Shetland")
    ideas = f'<section style="flex: none; max-width: 660px"><div style="display: flex; align-items: baseline; gap: 10px; margin-bottom: 7px">{H2("Suggestions")}<span style="{SMALL}; {MUT}">Nothing changes until you press</span></div><ul aria-label="Suggestions" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{two}</ul></section>'
    more_ = [means, ideas] if small else [means, has_, ideas, note("Weld goes on with NON-21 in the meantime.")]  # in the smallest window the rest is further down
    right = opened(p, small, p.av("Weld", 36 if small else 52), "Weld found this", "NON-53, while at work on NON-21", FOUND[0][3],
        [body_("“In Linear a picture is only a link to their server. The import brings the text over, but not the picture. 38 of the 264 issues have one.”"), *more_], answers(p, small))
    if small: right = right.replace("padding: 20px 26px 0", "padding: 14px 26px 0", 1).replace("gap: 15px", "gap: 12px", 1)
    return page("Triage", p, side(p, "triage", WAITS, small=small) + main(triagehead(p, f"{WAITS} wait for your yes. No agent begins on them before that.") + f'<div style="flex: 1; min-height: 0; display: flex">{triagelist(p, 53, small)}{right}</div>'), small, mode=mode)
def TriageEmpty():
    """The first time that somebody looks. What agents find doesn't wait here until the owner wants it to."""
    p = Page()
    go = f'<button style="{PRIM}">Yes, let it wait here first</button><button style="{BTN}; border: 0; background: none; {MUT}">Leave it as it is</button>'
    after = f'<p style="margin: 22px 0 0; padding-top: 16px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.55; {MUT}; text-wrap: pretty">The agent that found it is never held up: it goes on with its own work. You can change this at any time in the settings of the team.</p>'
    text = "While they work, your agents often find something else that needs doing. Right now that goes straight to To do, and the next agent may begin on it. Do you want to say yes to each one first?"
    return page("Triage: nothing waits", p, side(p, "triage", "") + main(triagehead(p, "") + nothing(p, p.ic("triage", 34, "color: var(--acc)"), "Nothing waits for your yes", text, go, False, after)))

# ------------------------------------------------ A project: its steps, its graph, its latest update
BEGAN = datetime.date(2026, 10, 19)  # a Monday
# At the end of each whole week: in all, begun and not done, done. The first is the day it began, the last is today.
WEEKS = [(28, 0, 0), (31, 4, 1), (34, 5, 4), (36, 6, 8), (38, 7, 11), (40, 7, 15), (42, 7, 20), (42, 8, 23), (44, 6, 26)]
NOW = (44, 6, 27)
COURSE = [(BEGAN, *WEEKS[0])] + [(BEGAN + datetime.timedelta(7 * i - 1), *w) for i, w in enumerate(WEEKS) if i] + [(TODAY, *NOW)]
assert (TODAY - COURSE[-2][0]).days < 7 and all(a[1] <= b[1] and a[3] <= b[3] for a, b in zip(COURSE, COURSE[1:]))
def pace(weeks, now):
    """As the plan says it: the quickest and the slowest two weeks in a row, of the last eight whole ones, and what is left divided by each."""
    each = [b[2] - a[2] for a, b in zip(weeks, weeks[1:])][-8:]
    more = [b[0] - a[0] for a, b in zip(weeks, weeks[1:])][-8:]
    assert len(each) >= 3 and sum(more) < sum(each), "Under three whole weeks, or more is added than finished: then there is no day to say."
    twos = [a + b for a, b in zip(each, each[1:])]
    left = now[0] - now[2]
    return len(each), *(TODAY + datetime.timedelta(math.ceil(left / n * 14)) for n in (max(twos), min(twos)))
# name, when, how it stands, in all, done, begun
STEPS = [("One agent for each issue", "Finished on December 4", "done", 14, 14, 0), ("Everything out of Linear", "Until Friday, December 18", "progress", 16, 9, 6), ("Undo and checks that hold", "Until January 8", "todo", 9, 3, 0), ("The board without a mouse", "In January", "todo", 5, 1, 0)]
assert tuple(sum(s[i] for s in STEPS) for i in (3, 5, 4)) == NOW, "The steps have to come to the numbers of the graph."
HERE = next(i for i, s in enumerate(STEPS) if s[2] != "done")  # the present step is the first one that isn't finished
def steprow(p, i, steps=STEPS, here=HERE, small=False):
    t, when, st, all_, done, begun = steps[i]
    now_ = f'<span style="padding: 1px 8px; border-radius: 6px; background: var(--soft); color: var(--acc); {SMALL}; {B}">Now</span>' if i == here else ""
    how = f'<span style="flex: none; width: 150px; {SMALL}; font-variant-numeric: tabular-nums"><span style="{B}">{done} of {all_}</span> done{f", {begun} begun" if begun else ""}</span>'
    return f'<li style="display: flex; align-items: center; gap: 12px; min-height: {44 if small else 50}px; border-top: 1px solid var(--line)">{p.st(st, 18)}<span style="flex: 1; min-width: 0; line-height: 1.4"><span style="display: flex; align-items: center; gap: 9px; {B}">{t}{now_}</span><span style="{SMALL}; {MUT}">{when}</span></span>{progress(done, all_, "170px")}{how}</li>'
LAST = WEEKS[-1], WEEKS[-2]  # what the update of Monday counted: the week before it
def update(p):
    """The three parts never mix: what somebody said about it, the words, and what Nonlinear counted."""
    counted = [(LAST[0][2] - LAST[1][2], "done"), (LAST[0][0] - LAST[1][0], "added"), (1, "sent back"), (1, "stuck")]
    num = lambda n, t: f'<li style="display: flex; align-items: baseline; gap: 6px"><button style="{LINK}; font-size: 15px; font-weight: 700">{n}</button>{t}</li>'
    return (f'<section aria-label="Latest update" style="padding: 15px 16px 14px; border-radius: 10px; background: var(--well); --ko: var(--well)">'
            f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px">{H2("Latest update")}<span style="{SMALL}; {MUT}">Monday</span></div>'
            f'<p style="margin: 10px 0 0">{health("risk", 17)}</p><p style="margin: 6px 0 0; line-height: 1.55; text-wrap: pretty">The import stops after the first page, so the second step will take until next week. Everything that is finished holds.</p>'
            f'<p style="margin: 10px 0 0; display: flex; align-items: center; gap: 8px; {SMALL}; {MUT}">{p.av("Distaff", 20)}Written by Distaff, published by you</p>'
            f'<div style="margin-top: 13px; padding-top: 11px; border-top: 1px solid var(--line)"><h3 style="margin: 0 0 5px; {SMALL}; font-weight: 500; {MUT}">Counted by Nonlinear, December 7 to 13</h3><ul style="{UL}; display: flex; gap: 16px; {SMALL}">{"".join(num(*c) for c in counted)}</ul></div>'
            f'<div style="margin-top: 13px; display: flex; gap: 7px">{act("Write the next one…")}</div></section>')
def ProjectPlan(small=False, mode="Light"):
    p = Page()
    weeks, early, late = pace(WEEKS, NOW)
    goal = f'<p style="margin: 0; max-width: 62ch; font-size: {15 if small else 17}px; line-height: 1.45">Every issue has one agent at most, and you always see who has what.</p>'
    steps = f'<section>{head("Steps", f"{sum(s[2] == "done" for s in STEPS)} of {len(STEPS)} finished", add(p, "Add a step"))}<ul style="{UL}; margin-top: 4px; border-bottom: 1px solid var(--line)">{"".join(steprow(p, i, small=small) for i in range(len(STEPS)))}</ul></section>'
    said = f'<p style="margin: 3px 0 {8 if small else 16}px; font-size: 15px; line-height: 1.5">If it goes on like the last {weeks} weeks, it is finished <strong>between {day(early)} and {day(late)}</strong>.</p>'
    under = [(BEGAN + datetime.timedelta(14 * i), short(BEGAN + datetime.timedelta(14 * i))) for i in range(4)] + [(TODAY, "Today")]
    course = f'<section>{head("Issues, week by week", "", f"<button style=\"{LINK}; {SMALL}\">Show as a table</button>")}{said}<figure aria-label="Issues of the project, week by week: {NOW[0]} in all, {NOW[1]} begun, {NOW[2]} done" style="margin: 0">{graph(COURSE, 50, [(0, "0"), (20, "20"), (40, "40")], 104 if small else 288, under)}</figure></section>'
    strong = lambda t: f'<span style="{B}">{t}</span>'
    facts = (prop("State", value(strong("Running")), wide=96) + prop("Lead", value(f'{p.av("Distaff", 20)}{strong("Distaff")}'), wide=96) + prop("From", value(strong(day(BEGAN))), wide=96) + prop("To", value(strong("January 29")), wide=96)
             + prop("Waits for", value(strong("No other project")), wide=96) + prop("Waits for this", value(f'{wave(PROJ[1][1], 16)}{strong(PROJ[1][0])}'), wide=96))
    views_ = switcher(p, "Plan", "overview", ("overview", "stats", "Overview", "ProjectPlan"), ("goal", "goal", "Goal", "GoalRun"), ("updates", "text", "Updates", "ProjectPlan"))
    left = f'<div style="flex: 1; min-width: 0; box-sizing: border-box; padding: 14px 32px 0 18px; overflow: hidden; display: flex; flex-direction: column; gap: 24px">{goal}{steps}{course}</div>'
    aside = f'<aside aria-label="About the project" style="flex: 0 0 372px; box-sizing: border-box; padding: 14px 18px 0 0; overflow: hidden; display: flex; flex-direction: column; gap: 18px">{update(p)}<dl style="margin: 0; padding: 0 16px">{facts}</dl></aside>'
    if small:  # one column. What stands beside it in a bigger window is one line here, and the rest is further down
        last = f'<section aria-label="Latest update" style="display: flex; align-items: center; gap: 10px; min-height: 42px; padding: 0 8px 0 14px; border-radius: 9px; background: var(--well); --ko: var(--well)">{health("risk", 15)}<span style="{MUT}">You, on Monday</span><span style="margin-left: auto">{act("Read the update")}</span></section>'
        left = f'<div style="flex: 1; min-width: 0; box-sizing: border-box; padding: 4px 18px 0; overflow: hidden; display: flex; flex-direction: column; gap: 12px">{goal}{last}{steps}{course}</div>'
        aside = ""
    return page("A project: how it is going", p, side(p, "plan", small=small) + main(phead(p, "plan", small=small) + views_ + f'<div style="flex: 1; min-height: 0; display: flex">{left}{aside}</div>'), small, mode=mode)

# ------------------------------------------------ The running cycle, and the next one
CYCLE = 7
FROM, TO = datetime.date(2026, 12, 7), datetime.date(2026, 12, 20)  # two weeks, Monday to Sunday
# At the end of each day until today: in all, begun and not done, done
DAILY = [(17, 3, 1), (17, 4, 2), (17, 4, 4), (18, 4, 5), (18, 5, 6), (18, 5, 6), (18, 5, 6), (19, 6, 8), (20, 6, 10), (20, 5, 12)]
RUNS = [(FROM + datetime.timedelta(i), *d) for i, d in enumerate(DAILY)]
assert RUNS[-1][0] == TODAY and FROM.weekday() == 0 and TO.weekday() == 6
OPEN = [("stuck", [21]), ("progress", [14, 15]), ("review", [12]), ("merged", [6]), ("todo", [17, 35, 36])]
OVER = [32, 29, 30, 24, 22]  # the last ones that were finished
ALL_, BEGUN, DONE = DAILY[-1]
assert sum(len(n) for st, n in OPEN if st != "todo") == BEGUN and sum(len(n) for _, n in OPEN) + DONE == ALL_, "The list has to come to the numbers beside it."
LATELY, NEXT = (12, 9, 14), 16  # what was finished in the last three cycles, and what is planned for the next one
MOVED = 15  # it has moved on from three cycles
def cyclelist(p, small=False):
    def row(n, st):
        html = irow(p, n, st, small=small)
        if small: return html
        html, k = re.subn(r'<span style="width: 62px; text-align: right[^>]*>[^<]*</span>', "", html)  # everything here is of these two weeks
        assert k == 1
        if n == MOVED:
            at = '<span style="display: flex; align-items: center; gap: 14px">'
            assert at in html
            html = html.replace(at, at + chip(p, "cycle", "Moved on for the third time"), 1)
        return html
    out = [igroup(p, st, len(ns), [row(n, "progress" if st == "stuck" else st) for n in ns]) for st, ns in OPEN]
    more = f'<button style="display: block; width: 100%; height: 38px; padding: 0 18px 0 146px; border: 0; background: none; text-align: left; {B}; color: var(--acc)">Show {DONE - len(OVER)} more</button>'
    return f'<div style="flex: 1; min-width: 0; overflow: hidden">{"".join(out)}{igroup(p, "done", DONE, [row(n, "done") for n in OVER] + [more])}</div>'
def usual(planned, low, high, most=20):
    """What is planned, against what was really finished in the last three."""
    at = lambda v: v / most * 100
    return (f'<div role="img" aria-label="{planned} planned. Usually {low} to {high} are finished." style="position: relative; height: 62px; margin-top: 12px">'
            f'<span style="position: absolute; left: 0; right: 0; top: 27px; height: 8px; border-radius: 4px; background: var(--sel)"></span>'
            f'<span style="position: absolute; left: {at(low)}%; width: {at(high - low)}%; top: 27px; height: 8px; border-radius: 4px; background: {BAR}"></span>'
            f'<span style="position: absolute; left: {at((low + high) / 2)}%; top: 42px; transform: translateX(-50%); {SMALL}; line-height: 18px; white-space: nowrap; {MUT}">Usually {low} to {high}</span>'
            f'<span style="position: absolute; left: {at(planned)}%; top: 21px; width: 3px; height: 20px; margin-left: -1px; border-radius: 2px; background: var(--ink)"></span>'
            f'<span style="position: absolute; left: {at(planned)}%; top: 0; transform: translateX(-50%); {SMALL}; line-height: 18px; {B}; white-space: nowrap">{planned} planned</span></div>')
def CycleNow(small=False, mode="Light"):
    p = Page()
    left = (TO - TODAY).days
    low, high = min(LATELY), max(LATELY)
    then = TO + datetime.timedelta(1)
    came = ALL_ - DAILY[0][0]
    under = [(FROM, short(FROM)), (TODAY, "Today"), (TO, short(TO))]
    now_ = (f'<section><p style="margin: 0; {SMALL}; {MUT}">{day(FROM)} to {TO.day}, {left} days left</p><h2 style="margin: 2px 0 0; font-size: 19px; line-height: 1.3; font-weight: 700">The old issues are here</h2>'
            f'<p style="margin: 8px 0 18px; font-size: 15px; line-height: 1.5"><strong>{DONE} of {ALL_} done,</strong> {BEGUN} begun</p>'
            f'<figure aria-label="Issues of this cycle, day by day: {ALL_} in all, {BEGUN} begun, {DONE} done" style="margin: 0">{graph(RUNS, 22, [(0, "0"), (10, "10"), (20, "20")], 168, under, TO, left=26, right=0)}</figure>'
            f'<p style="margin: 12px 0 0; line-height: 1.5; {MUT}">{DAILY[0][0]} were in it at the start, and {came} came later.</p></section>')
    next_ = (f'<section style="padding-top: 20px; border-top: 1px solid var(--line)"><p style="margin: 0; {SMALL}; {MUT}">{day(then)} to {day(then + datetime.timedelta(13))}</p><h2 style="margin: 2px 0 0; font-size: 17px; line-height: 1.3; font-weight: 700">Next: cycle {CYCLE + 1}</h2>'
             f'<p style="margin: 7px 0 0; line-height: 1.5">You usually finish {low} to {high}. <strong>{NEXT} are planned, {NEXT - high} more than that.</strong></p>{usual(NEXT, low, high)}'
             f'<p style="margin: 12px 0 14px; line-height: 1.5; {MUT}">What isn’t done on Sunday moves on to it by itself.</p>{act(f"Look at cycle {CYCLE + 1}")}</section>')
    tabs = [("now", f"Cycle {CYCLE}, now", "CycleNow.dc.html"), ("next", f"Cycle {CYCLE + 1}, next", "CycleNow.dc.html"), ("over", "Finished", "CycleNow.dc.html")]
    aside = f'<aside aria-label="How it is going" style="flex: 0 0 372px; box-sizing: border-box; padding: 20px 22px 0; border-left: 1px solid var(--line); overflow: hidden; display: flex; flex-direction: column; gap: 22px">{now_}{next_}</aside>'
    body = f'<div style="flex: 1; min-height: 0; display: flex; border-top: 1px solid var(--line)">{cyclelist(p, small)}{aside}</div>'
    if small:  # the numbers stand above the list, and the graph is one bar
        half = lambda when, t, says, below_: f'<section style="flex: 1; min-width: 0; padding: 12px 18px 13px"><p style="margin: 0; display: flex; justify-content: space-between; gap: 10px"><span style="font-size: 15px; font-weight: 700">{t}</span><span style="{SMALL}; {MUT}">{when}</span></p><p style="margin: 3px 0 0">{says}</p>{below_}</section>'
        parts = (half(f"{left} days left", "The old issues are here", f"<strong>{DONE} of {ALL_} done,</strong> {BEGUN} begun", f'<div style="display: flex; margin-top: 9px">{progress(DONE, ALL_)}</div>')
                 + '<span style="width: 1px; background: var(--line)"></span>' + half(f"From {day(then)}", f"Next: cycle {CYCLE + 1}", f"<strong>{NEXT} are planned.</strong> You usually finish {low} to {high}.", f'<button style="{LINK}; {SMALL}; margin-top: 3px">Look at cycle {CYCLE + 1}</button>'))
        body = f'<div style="flex: none; display: flex; border-top: 1px solid var(--line)">{parts}</div>' + body.replace(aside, "")
    return page("The running cycle, and the next one", p, side(p, "cycles", small=small) + main(pagehead(named("Cycles", "Cycle"), "now", tabs) + viewbar(p, "list") + body), small, mode=mode)

# ------------------------------------------------ The roadmap: initiatives, the smaller ones below them, and their projects
MARKS = dict(PROJ) | {"Rooms": "--ask"}
# name: in all, done, what somebody said and when, what stands below the name, until when
WORK = {"Claims and status": (NOW[0], NOW[2], ("risk", "You, on Monday"), f"Step {HERE + 1} of {len(STEPS)}: {STEPS[HERE][0]}", "January 29"),
        "GitHub": (21, 21, None, "All 3 steps finished", "December 11"),
        "Phone app": (16, 2, None, "Waits for Claims and status", "In March"),
        "Look and feel": (22, 14, ("on", "You, on Monday"), "Step 2 of 3: Dark, as good as light", "January 25"),
        "Rooms": (9, 0, None, "", "")}
# how deep, name, its goal, what somebody said and when, its own projects, until when, open
GOALS = [(0, "Linear isn’t needed any more", "All our work lives here, on our own Mac", ("risk", "You, on Monday"), [], "First quarter of 2027", True),
         (1, "Nothing is left behind", "Every issue and every pull request has come along", ("risk", "You, on Monday"), ["Claims and status", "GitHub"], "End of January", True),
         (1, "It works on the go", "Answer an agent from anywhere", None, ["Phone app"], "In March", True),
         (0, "Pleasant to look at all day", "In light and in dark, for tired eyes too", ("on", "You, on Monday"), ["Look and feel"], "First half of 2027", True),
         (0, "More than one of us", "Two people and their agents, side by side", None, ["Rooms"], "Some time in 2027", False)]
def below(i):
    """The projects of a goal, with those of the smaller goals below it. Each counts once."""
    out = list(GOALS[i][4])
    for g in GOALS[i + 1:]:
        if g[0] <= GOALS[i][0]: break
        out += [w for w in g[4] if w not in out]
    return out
def counted(names):
    """What was said about each project, counted. It stands beside what somebody said about the goal, and never takes its place."""
    said = [("finished" if WORK[n][0] == WORK[n][1] else HEALTH[WORK[n][2][0]][0].lower() if WORK[n][2] else "without an update") for n in names]
    return ", ".join(f"{said.count(t)} {t}" for t in ("off track", "at risk", "on track", "finished", "without an update") if t in said)
COLS = "display: grid; grid-template-columns: minmax(0, 1fr) 268px 206px 160px; align-items: center; gap: 22px; padding: 0 22px 0 18px"
def roadrow(lead, name, sub, going, all_, done, until, deep, high, big=False, cols=COLS):
    t = f'<span style="display: flex; align-items: center; gap: 11px; padding-left: {deep * (28 if cols == COLS else 20)}px; min-width: 0">{lead}<span style="min-width: 0; line-height: 1.4"><span style="display: block; {"font-size: 15px; font-weight: 700" if big else B}">{name}</span>{f"<span style=\"display: block; {SMALL}; {MUT}\">{sub}</span>" if sub else ""}</span></span>'
    much = f'<span style="display: flex; align-items: center; gap: 12px">{progress(done, all_)}<span style="flex: none; width: 58px; {SMALL}; font-variant-numeric: tabular-nums">{done} of {all_}</span></span>'
    return f'<li style="{cols}; min-height: {high}px; border-bottom: 1px solid var(--line)">{t}<span style="line-height: 1.4">{going}</span>{much}<span>{until}</span></li>'
def going(said, more=""):
    who = f'<span style="display: flex; align-items: center; gap: 9px">{health(said[0])}<span style="{SMALL}; {MUT}">{said[1]}</span></span>' if said else f'<span style="{MUT}">No update yet</span>'
    return who + (f'<span style="display: block; {SMALL}; {MUT}">{more}</span>' if more else "")
def Roadmap(small=False, mode="Light"):
    p = Page()
    rows = []
    cols = COLS.replace("268px 206px 160px", "100px 118px 134px").replace("gap: 22px; padding: 0 22px 0 18px", "gap: 12px; padding: 5px 14px") if small else COLS
    says = lambda said, more="": (health(said[0]) if said else f'<span style="{MUT}">No update yet</span>') if small else going(said, more)
    for i, (deep, name, goal, said, own, until, open_) in enumerate(GOALS):
        names = below(i)
        turn = f'<button aria-label="{"Fold" if open_ else "Open"} {name}" aria-expanded="{"true" if open_ else "false"}" style="flex: none; width: 20px; height: 24px; margin: 0 -4px; display: grid; place-items: center; padding: 0; border: 0; background: none; {MUT}"><span style="display: flex{"; transform: rotate(90deg)" if open_ else ""}">{p.ic("chevron", 13)}</span></button>'
        lead = turn + f'<span style="display: flex">{p.ic("goal", 20 if deep == 0 else 18, "color: var(--acc)")}</span>'
        if not open_ and not small: goal += f" · {len(names)} project"
        rows.append(roadrow(lead, name, goal, says(said, counted(names) if said and len(names) > 1 else ""), sum(WORK[n][0] for n in names), sum(WORK[n][1] for n in names), until, deep, 42 if small else 64, True, cols))
        for n in own if open_ else []:
            all_, done, said_, sub, when = WORK[n]
            if small: sub = sub.split(":")[0]
            state = f'<span style="display: flex; align-items: center; gap: 7px; {B}">{p.st("done", 16)}Finished</span>' if done == all_ else says(said_)
            rows.append(roadrow(f'<span style="width: 12px"></span>{wave(MARKS[n], 18)}', n, sub, state, all_, done, when, deep + 1, 36 if small else 54, cols=cols))
    h = lambda t: f'<span style="{SMALL}; {MUT}">{t}</span>'
    heads = f'<div style="{cols}; {"box-sizing: border-box; " if small else ""}height: {32 if small else 36}px; background: var(--well); --ko: var(--well)">{h(named("Initiative"))}{h("How it is going")}{h("Done")}{h("Until")}</div>'
    new = f'<button style="{SEC}">{p.ic("plus", 16)}New initiative</button>'
    look = switcher(p, "Roadmap", "list", ("list", "list", "List", "Roadmap"), ("timeline", "timeline", "Timeline", "PlanTimeline"))
    return page("The roadmap", p, side(p, "roadmap", small=small) + main(top("Roadmap", f"{len(GOALS)} initiatives, {len(WORK)} projects", new) + look + heads + f'<ul aria-label="Roadmap" style="{UL}; flex: 1; min-height: 0; overflow: hidden">{"".join(rows)}</ul>'), small, mode=mode)

LOOKS = [("Triage", "Triage", Triage), ("ProjectPlan", "A project: how it is going", ProjectPlan), ("CycleNow", "The running cycle", CycleNow), ("Roadmap", "The roadmap", Roadmap)]
# name: (title on the canvas, how it is drawn, small)
PN = [
 [("Triage", "Triage: what the agents found waits for a yes", Triage, False), ("TriageEmpty", "Triage: nothing waits, and the first question", TriageEmpty, False)],
 [("ProjectPlan", "A project: steps, how it is going, and the latest update", ProjectPlan, False)],
 [("CycleNow", "The running cycle, and the next one", CycleNow, False), ("Roadmap", "The roadmap: goals, smaller goals and their projects", Roadmap, False)],
 [(f"{n}Dark", f"{t}, dark", (lambda d: lambda: d(mode="Dark"))(d), False) for n, t, d in LOOKS],
 [(f"{n}Small", f"{t}, smallest window", (lambda d: lambda: d(True))(d), True) for n, t, d in LOOKS],
]
PN = [[(name, title_, _told(draw), small) for name, title_, draw, small in r] for r in PN]
