"""Stage 3, GitHub in full: how each pull request stands on cards, in rows and on the page of an issue;
comments that wait for an answer; two agents at the same files; what starting an issue makes; finished worktrees;
GitHub when it doesn't answer; who may merge. Nonlinear says how it is. Agents do the work on GitHub, merging too.
A word in a thin frame is GitHub's own, beside ours."""
from kit import *
from accounts import LINK, MONO, footer, title
from board import ISS, col, who
from daily import HAS, SAYS, dark, page, strip
from issue import act, activity, crumb, day_, has, head, prop, said, small_, top_, value, whole
from rest import ONBAR, bar
from screens import H2, MUT, W
from teams import choose, options, row, teampage

# ------------------------------------------------ Marks
def draw(inner, c, size=15, label=""):
    return f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" {f"role=\"img\" aria-label=\"{label}\"" if label else "aria-hidden=\"true\""} style="flex: none; color: var({c})">{inner}</svg>'
LINE = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"'
CLASH = f'<path d="M3.500 6.500L9 12l-5.500 5.500M20.500 6.500L15 12l5.500 5.500" {LINE}></path>'  # two that meet head on
ASKS = f'<circle cx="12" cy="12" r="8.600" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="2.800 2.800"></circle><path d="M9.900 9.900c.3-2.300 4.400-2.100 4.300.3-.1 1.500-2.100 1.600-2.200 3.100M12 16.200v.1" {LINE}></path>'
def ring(ok, runs=0, bad=0, size=17):
    """A pull request's checks in one ring: how many passed, run and failed."""
    n, r, at, out = ok + runs + bad, 8, 0, []
    round_ = 2 * 3.14159 * r
    parts = [(k, c) for k, c in ((ok, "--done"), (runs, "--prog"), (bad, "--stuck")) if k]
    for k, c in parts:
        long = round_ * k / n - (min(3, round_ / n / 2) if len(parts) > 1 else 0)
        out.append(f'<circle cx="12" cy="12" r="{r}" fill="none" style="stroke: var({c})" stroke-width="4" stroke-dasharray="{long:.2f} {round_:.2f}" stroke-dashoffset="{-at:.2f}" transform="rotate(-90 12 12)"></circle>')
        at += round_ * k / n
    said_ = f"{ok} of {n} checks passed" + (f", {runs} running" if runs else "") + (f", {bad} failed" if bad else "")
    return draw("".join(out), "--mut", size, said_)
def word(t):
    """GitHub's own word for it."""
    return f'<span style="flex: none; display: inline-block; padding: 0 6px; border: 1px solid var(--line); border-radius: 5px; font-size: 13px; font-weight: 400; line-height: 18px; white-space: nowrap; {MUT}">{t}</span>'
def mono(t): return f'<span style="{MONO}; overflow-wrap: anywhere">{t}</span>'

# How a pull request stands. key: (mark, color, what a card says)
STANDS = {
 "clean": ("check", "--done", "Clean, ready to merge"), "wants": ("person", "--rev", "Fine, but a review is asked for"), "behind": ("away", "--rev", "Fine, but behind the project"), "rule": ("key", "--rev", "Fine, but held back by a rule"), "merged": ("pr", "--merg", "Merged"), "closed": ("close", "--mut", "Closed, not merged"),
 "draft": ("write", "--mut", "Draft, not finished yet"), "failed": ("close", "--stuck", "1 check failed"), "talk": ("comment", "--prog", "2 comments to answer"), "changes": ("undo", "--prog", "A reviewer wants changes"), "clash": (CLASH, "--stuck", "Conflict with newer work"),
 "runs": (ASKS, "--mut", "2 checks still running"), "none": (ASKS, "--mut", "No checks have run"), "maybe": (ASKS, "--mut", "Conflicts not known yet"), "once": (ASKS, "--mut", "Fine so far, looking again"), "old": (ASKS, "--mut", "Not known for 6 min"),
}
def mark(p, k, size=15):
    m, c, _ = STANDS[k]
    return draw(m, c, size) if m.startswith("<") else p.ic(m, size, f"color: var({c})")
def stand(p, k, t="", size=13):
    c = STANDS[k][1]
    return f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: {size}px; font-weight: {500 if c == "--mut" else 600}; white-space: nowrap; color: var({c})">{mark(p, k, size + 2)}{t or STANDS[k][2]}</span>'

# issue: (its pull request, checks passed, running, failed, how it stands with the worst first)
PULLS = {
 12: (31, 6, 0, 0, [("clean", "")]), 28: (32, 5, 0, 1, [("failed", ""), ("clash", ""), ("talk", "")]), 9: (24, 6, 0, 0, [("talk", "")]), 37: (35, 4, 2, 0, [("runs", "")]),
 14: (33, 5, 1, 0, [("draft", "")]), 34: (34, 6, 0, 0, [("draft", "")]), 6: (27, 6, 0, 0, [("merged", "Merged yesterday")]), 3: (23, 6, 0, 0, [("merged", "Merged today")]),
}
GOES = {28: "PullIssue", 12: "PullMerge", 17: "StartDone", 14: "IssuePage", 21: "IssueStuck", 6: "IssueCheck"}
goes = lambda n: f'href="{GOES[n]}.dc.html"' if n in GOES else ""
FACE = {**HAS, 37: ("Bobbin", "has it,", "25 min")}

# ------------------------------------------------ Cards
def pullline(p, n, small=False, old=False):
    no, ok, runs, bad, _ = PULLS[n]
    checks = "" if old and n not in (3, 6) else f'<span style="display: inline-flex; align-items: center; gap: 5px">{ring(ok, runs, bad)}{ok} of {ok + runs + bad}</span>'
    return f'<span style="display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 13px; {MUT}"><span style="display: inline-flex; align-items: center; gap: 5px; font-weight: 500; white-space: nowrap">{p.ic("pr", 15)}{no if small else f"Pull request {no}"}</span>{checks}</span>'
def why28(p):
    """What a press on "+2" shows: everything that is open, in plain words."""
    def line(m, t, why, gh=""): return f'<li style="display: flex; gap: 10px; padding: 9px 0; border-top: 1px solid var(--line)"><span style="display: flex; padding-top: 1px">{m}</span><span style="flex: 1; line-height: 1.4"><span style="display: flex; align-items: center; gap: 8px; font-weight: 600">{t}{word(gh) if gh else ""}</span><span style="font-size: 13px; {MUT}">{why}</span></span></li>'
    rows = [line(mark(p, "failed", 18), "1 check failed", "A program tried the work out, and something doesn’t work.", "failing check"), line(mark(p, "clash", 18), "Conflict with newer work", "The project was changed at the same lines meanwhile.", "merge conflict"),
            line(mark(p, "talk", 18), "2 comments to answer", "Somebody wrote at lines of the code. Madder answers them.", "threads"), line(flagmark(p, "same", 18), "Same files as NON-34", "Niddy changes sync.rs too.")]
    return f'<div role="dialog" aria-label="Why NON-28 isn’t ready" style="{POP}; position: absolute; z-index: 2; left: calc(100% + 10px); top: 172px; width: 336px; padding: 12px 14px 5px"><h3 style="margin: 0; font-size: 14px; font-weight: 700">Why NON-28 isn’t ready</h3><p style="margin: 2px 0 9px; font-size: 13px; line-height: 1.4; {MUT}">Its pull request is finished work that waits to become part of the project.</p><ul style="list-style: none; margin: 0; padding: 0">{"".join(rows)}</ul></div>'
def gcard(p, n, small=False, old=False, opened=False):
    _, pr, t = ISS[n]
    rows = []
    if n in FACE:
        name, does, long = FACE[n]
        rows.append(who(p, name, long if small else f"{does} {long}".strip()))
    says = []
    if n in PULLS:
        rows.append(pullline(p, n, small, old))
        says = [stand(p, "old", "Not known now" if small else "Was clean, not known now" if n == 12 else "")] if old and n not in (3, 6) else [stand(p, k, x) for k, x in PULLS[n][4]]
    says += [flag(p, k, x) for k, x in SAYS.get(n, []) if not (n == 9 and k == "waiting")]
    more = moreflags(len(says) - 2, opened) if len(says) > 2 else ""
    if says: rows.append('<span style="display: flex; flex-direction: column; gap: 5px">' + "".join(f'<span style="display: flex; align-items: center; justify-content: space-between; gap: 4px">{x}{more if i == 1 else ""}</span>' for i, x in enumerate(says[:2])) + "</span>")
    edge = "--done" if n == 12 and not old else "--stuck" if n == 21 else "--line"
    html = f'<a {goes(n)} style="--ko: var(--card); display: flex; flex-direction: column; gap: 9px; padding: 11px 12px 12px; border: 1px solid var({edge}); border-radius: 8px; background: var(--card)"><span style="display: flex; align-items: center; justify-content: space-between; font-size: 13px; {MUT}">NON-{n}{p.pri(pr)}</span><span style="font-size: 15px; font-weight: 600; line-height: 1.3; text-wrap: pretty">{t}</span>{"".join(rows)}</a>'
    return f'<div style="position: relative">{html}{why28(p)}</div>' if opened else html
def boardof(p, old=False, opened=False):
    def c(st, ns):
        html = col(p, st, len(ns), [gcard(p, n, old=old, opened=opened and n == 28) for n in ns])
        return html if opened and st == "review" else html.replace("min-width: 0;", "min-width: 0; overflow: hidden;", 1)  # each column scrolls by itself
    return projhead(p, "issues") + viewbar(p, "board") + f'<div style="flex: 1; min-height: 0; display: flex; gap: 10px; padding: 0 18px 18px">{c("todo", [17, 23, 19, 35])}{c("progress", [14, 34, 15, 21])}{c("review", [12, 28, 9, 37])}{c("merged", [6, 3])}{strip(p, "done", 8)}</div>'
def PullBoard():
    p = Page()
    return page("How pull requests stand, on the board", p, sidebar(p, "board") + main(boardof(p, opened=True)))

# ------------------------------------------------ Rows
def chips(p, on=""):
    """What can be picked out, with how many there are."""
    one = lambda k, t, n: f'<button aria-pressed="{"true" if t == on else "false"}" style="display: inline-flex; align-items: center; gap: 6px; height: 30px; box-sizing: border-box; padding: 0 10px; border: 1px solid var({"--acc" if t == on else "--line"}); border-radius: 7px; background: {"var(--soft); --ko: var(--soft)" if t == on else "none"}; font-size: 13px; font-weight: 600">{mark(p, k)}{t}<span style="font-weight: 400; {MUT}">{n}</span></button>'
    return f'<div style="flex: none; display: flex; align-items: center; gap: 7px; padding: 2px 18px 12px">{one("clean", "Ready to merge", 1)}{one("failed", "Checks failed", 1)}{one("talk", "Comments to answer", 3)}{one("clash", "Conflicts", 1)}{one("draft", "Drafts", 2)}<span style="flex: 1"></span><span style="font-size: 13px; {MUT}">Looked at GitHub 20 sec ago</span></div>'
def ghead(p, k, t, n, note, right=""):
    return f'<h2 style="--ko: var(--well); margin: 0; display: flex; align-items: center; gap: 9px; height: 38px; box-sizing: border-box; padding: 0 18px; background: var(--well); font-size: 14px; font-weight: 600">{mark(p, k, 18)}{t}<span style="font-weight: 400; {MUT}">{n}</span><span style="padding-left: 6px; flex: 1; font-size: 13px; font-weight: 400; {MUT}">{note}</span>{right}</h2>'
def prow(p, n, old=False):
    no, ok, runs, bad, says = PULLS[n]
    st = {12: "review", 28: "review", 9: "review", 37: "review", 14: "progress", 34: "progress"}.get(n, "merged")
    talk = {28: 2, 9: 2, 14: 1}.get(n, 0)
    name = FACE.get(n, ("",))[0]
    face = f'{p.av(name, 20)}{name}' if name else f'<span style="display: flex; align-items: center; gap: 7px; color: var(--prog); font-weight: 600">{p.ic("nobody", 18)}Nobody</span>' if n == 9 else ""
    says_ = stand(p, "old", "Not known since 1:10 PM") if old and st != "merged" else "".join(stand(p, k, x) for k, x in says[:2])
    dash = f'<span style="{MUT}">?</span>'
    checks = dash if old and st != "merged" else f'{ring(ok, runs, bad)}{ok} of {ok + runs + bad}'
    said_ = "" if old else f'{p.ic("comment", 15)}{talk}' if talk else ""
    return f'<a {goes(n)} style="display: flex; align-items: center; gap: 12px; min-height: 42px; box-sizing: border-box; padding: 4px 18px; border-bottom: 1px solid var(--line)">{p.pri(ISS[n][1])}<span style="flex: none; width: 54px; font-size: 13px; {MUT}">NON-{n}</span>{p.st(st)}<span style="flex: 1 1 200px; min-width: 0; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{ISS[n][2]}</span><span style="flex: none; display: flex; justify-content: flex-end; gap: 14px">{says_}</span><span style="flex: none; width: 46px; display: flex; align-items: center; gap: 5px; font-size: 13px; {MUT}">{p.ic("pr", 15)}{no}</span><span style="flex: none; width: 60px; display: flex; align-items: center; gap: 6px; font-size: 13px; {MUT}">{checks}</span><span style="flex: none; width: 34px; display: flex; align-items: center; gap: 5px; font-size: 13px; {MUT}">{said_}</span><span style="flex: none; width: 92px; display: flex; align-items: center; gap: 7px; font-size: 13px">{face}</span></a>'
def pulllist(p, old=False):
    stray = f'<div style="display: flex; align-items: center; gap: 12px; min-height: 42px; box-sizing: border-box; padding: 4px 18px; border-bottom: 1px solid var(--line)">{p.ic("pr", 18, MUT)}<span style="flex: 1; font-weight: 500">Bring two libraries up to date</span><span style="font-size: 13px; {MUT}">fred/nonlinear, pull request 36</span><button style="{SEC}; height: 30px">{p.ic("plus", 15)}Make an issue</button></div>'
    groups = [("old", "Not known", "GitHub can’t be asked until you sign in again", [12, 28, 9, 37, 14, 34])] if old else [
        ("clean", "Ready to merge", "Nothing is open. It can become part of the project", [12]), ("talk", "Somebody has to do something", "A check, a comment or a conflict is in the way", [28, 9]),
        ("runs", "Not known yet", "Something still runs. This changes by itself", [37]), ("draft", "Drafts", "The agent is still working on it", [14, 34])]
    groups.append(("merged", "Merged", "It is part of the project now, and somebody still checks it", [6, 3]))
    body = "".join(f'<section>{ghead(p, k, t, len(ns), note)}{"".join(prow(p, n, old) for n in ns)}</section>' for k, t, note, ns in groups)
    if not old: body += f'<section>{ghead(p, "behind", "Without an issue", 1, "Nobody named an issue in it, so it stands on no card").replace(mark(p, "behind", 18), p.ic("nobody", 18, MUT))}{stray}</section>'
    return projhead(p, "issues") + viewbar(p, "list") + ("" if old else chips(p)) + f'<div style="flex: 1; min-height: 0; overflow: hidden">{body}</div>'
def PullList():
    p = Page()
    return page("How pull requests stand, in rows", p, sidebar(p, "board") + main(pulllist(p)))

# ------------------------------------------------ Every state on one sheet
def PullStates():
    p = Page()
    def one(k, t, plain, gh="", checks=None):
        lead = f'<span style="display: inline-flex; align-items: center; gap: 5px; font-size: 13px; {MUT}">{ring(*checks)}{checks[0]} of {sum(checks)}</span>' if checks else ""
        return f'<li style="padding: 11px 15px 12px; border-top: 1px solid var(--line)"><div style="display: flex; align-items: center; gap: 10px; min-height: 22px">{stand(p, k, t, 14)}<span style="flex: 1"></span>{lead}</div><p style="margin: 3px 0 6px; line-height: 1.45; text-wrap: pretty">{plain}</p>{word(gh) if gh else f"<span style=\"font-size: 13px; {MUT}\">GitHub has no word for this.</span>"}</li>'
    def part(t, note, rows): return f'<section style="flex: 1; min-width: 0; --ko: var(--card); border: 1px solid var(--line); border-radius: 11px; background: var(--card); overflow: hidden"><h2 style="margin: 0; padding: 12px 15px 1px; font-size: 16px; font-weight: 700">{t}</h2><p style="margin: 0; padding: 0 15px 11px; font-size: 13px; {MUT}">{note}</p><ul style="list-style: none; margin: 0; padding: 0">{"".join(rows)}</ul></section>'
    a = part("Fine, or finished", "Nobody has to repair anything.", [
        one("clean", "", "All checks passed, no comment is open, nobody wants changes, and it fits the project. An agent can make it part of the project now.", "mergeable", (6, 0, 0)),
        one("wants", "", "All is fine. Your rules on GitHub ask that somebody looks at it first.", "review required", (6, 0, 0)),
        one("behind", "", "All is fine. The project has moved on, and GitHub wants the newest state in it first.", "behind", (6, 0, 0)),
        one("rule", "", "All is fine. Another rule on GitHub stops it. The link leads there.", "blocked", (6, 0, 0)),
        one("merged", "", "It is part of the project now.", "merged"), one("closed", "", "Somebody decided against it. The project stays as it was.", "closed")])
    b = part("Somebody has to do something", "The agent that has the issue is told, and does it.", [
        one("failed", "", "A program tried the work out, and something doesn’t do what it should. The agent looks for the cause.", "failing check", (5, 0, 1)),
        one("clash", "", "The project was changed at the same lines meanwhile. The agent has to fit the two together.", "merge conflict", (6, 0, 0)),
        one("changes", "", "Somebody looked at it and said: not like this yet.", "changes requested", (6, 0, 0)),
        one("talk", "", "Somebody wrote at a line of the code. It waits until each one is marked as settled.", "unresolved review threads", (6, 0, 0)),
        one("draft", "", "The agent shows it early and still works on it. It never becomes part of the project like this.", "draft", (5, 1, 0))])
    c = part("Not known yet", "Never shown as fine. It changes by itself.", [
        one("runs", "", "The programs that try the work out aren’t finished. That takes minutes.", "pending checks", (4, 2, 0)),
        one("maybe", "", "GitHub is still working out whether it fits the project.", "mergeable: unknown", (6, 0, 0)),
        one("once", "", "All was fine at the first look. Nonlinear looks a second time after 45 seconds, because a slow check can turn up late.", "", (6, 0, 0)),
        one("none", "", "Nothing has tried the work out, so nobody knows whether it works. You can say that this is all right here.", "no checks reported"),
        one("old", "", "GitHub didn’t answer for more than 5 minutes. What was known before doesn’t count any more.")])
    top = f'<header style="display: flex; align-items: flex-end; gap: 24px; margin-bottom: 15px"><div style="flex: 1"><h1 style="margin: 0; font-size: 24px; line-height: 1.2; font-weight: 700">How a pull request can stand</h1><p style="margin: 4px 0 0; font-size: 15px; line-height: 1.5; max-width: 130ch">A pull request is finished work that waits to become part of the project. This is what a card says about it. If several things are true, the worst comes first.</p></div><span style="display: flex; align-items: center; gap: 8px; font-size: 13px; {MUT}">{word("like this")}GitHub’s own word for it</span></header>'
    return wrap("Every state of a pull request", f'<div>{top}<div style="display: flex; align-items: flex-start; gap: 16px">{a}{b}{c}</div></div>', p, W, 900, "box-sizing: border-box; min-height: 100vh; padding: 24px 30px")

# ------------------------------------------------ The pull request on the page of an issue
OUT = lambda p, t="Open on GitHub": f'<a style="display: inline-flex; align-items: center; gap: 6px; height: 28px; font-size: 13px; font-weight: 600; white-space: nowrap; color: var(--acc)">{p.ic("link", 15)}{t}</a>'
def box(inner, edge="--line"): return f'<div style="margin-top: 7px; border: 1px solid var({edge}); border-radius: 10px; background: var(--card); --ko: var(--card)">{inner}</div>'
def boxhead(p, k, t, note=""):
    return f'<div style="display: flex; align-items: center; gap: 9px; min-height: 42px; box-sizing: border-box; padding: 6px 15px"><span style="display: flex">{mark(p, k, 19)}</span><strong style="flex: 1; font-size: 15px">{t}</strong><span style="font-size: 13px; {MUT}">{note}</span></div>'
def openone(p, k, t, gh, plain, right=""):
    return f'<li style="display: flex; align-items: flex-start; gap: 11px; padding: 10px 15px 11px; border-top: 1px solid var(--line)"><span style="display: flex; padding-top: 2px">{mark(p, k, 18)}</span><div style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; font-weight: 600">{t}{word(gh)}</span><span style="text-wrap: pretty">{plain}</span></div>{right}</li>'
CHECKS = [("Window tests", "A program clicks through the window as you would", 0, "Failed after 3 min"), ("Rust tests", "Claims, issues and history do what they should", 1, "2 min"), ("Mac app", "The app can be put together, and starts", 1, "4 min"),
          ("Secrets", "No password or key got into the code", 1, "9 sec"), ("Format and lint", "The code is written the way that was agreed", 1, "31 sec"), ("Licenses", "", 1, "12 sec")]
def checklist(p, small):
    def one(name, means_, ok, long):
        under = f'<br><span style="font-size: 13px; {MUT}">{name}</span>' if small else ""
        text = f'<span style="font-weight: {500 if ok else 600}">{means_}</span>{under}' if means_ else f'<span style="{MUT}">Nobody has said yet what this one is for.</span> <button style="{LINK}">Say it</button>'
        st = p.st("done", 18) if ok else draw(f'<circle cx="12" cy="12" r="9" fill="currentColor"></circle><path d="M9 9l6 6M15 9l-6 6" fill="none" style="stroke: var(--ko)" stroke-width="2.2" stroke-linecap="round"></path>', "--stuck", 18, "Failed")
        return f'<li style="display: flex; align-items: center; gap: 11px; min-height: 38px; box-sizing: border-box; padding: 5px 0; border-top: 1px solid var(--line)">{st}<span style="flex: 1; min-width: 0; line-height: 1.35">{text}</span>{"" if small else word(name) + f"<span style=\"flex: none; width: 118px; text-align: right; font-size: 13px; color: var({"--mut" if ok else "--stuck"}); font-weight: {400 if ok else 600}\">{long}</span>"}</li>'
    return f'<section>{head("What was checked", "5 of 6 passed")}<ul style="list-style: none; margin: 3px 0 0; padding: 0">{"".join(one(*c) for c in CHECKS)}</ul><p style="margin: 0; padding-top: 9px; border-top: 1px solid var(--line); font-size: 13px; {MUT}">In a frame: its name on GitHub. Merino wrote down what each one is for. Press one to change that.</p></section>'
def pullfacts(p, n, small, status, rows):
    w = 72 if small else 84
    base = [("Status", value(p.st(status) + STAT[status][0])), ("Priority", value(p.pri(ISS[n][1]) + ISS[n][1].capitalize()))] + rows
    return f'<dl style="margin: 0; display: flex; flex-direction: column; {"font-size: 13px" if small else ""}">{"".join(prop(k, v, "", w) for k, v in base)}</dl>'
def issue28(p, small=False):
    text = "Nonlinear keeps working when the internet is gone. What was changed meanwhile goes out as soon as it is back."
    on = lambda t: "" if small else f'<span style="flex: none; display: flex; align-items: center; gap: 7px; padding-top: 1px; font-size: 13px; {MUT}">{p.av("Madder", 20)}{t}</span>'
    rows = [openone(p, "failed", "1 check failed", "failing check", "The program that clicks through the window found something that doesn’t work.", on("told 6 min ago")),
            openone(p, "clash", "It clashes with newer work", "merge conflict", "The project was changed at the same lines, in " + mono("sync.rs") + ". The two have to be fitted together.", on("told 2 min ago")),
            openone(p, "talk", "2 comments wait for an answer", "unresolved threads", 'Somebody wrote at a line of the code. <a href="PullThreads.dc.html" style="font-weight: 600; color: var(--acc)">Show where</a>', on("answers them"))]
    pull_ = f'<section>{head("Pull request 32", "", OUT(p))}<p style="margin: 0; {MUT}">The finished work of this issue. It waits to become part of the project.</p>{box(boxhead(p, "failed", "Not ready: 3 things are open", "Looked 20 sec ago") + "<ul style=\"list-style: none; margin: 0; padding: 0\">" + "".join(rows) + "</ul>")}<p style="margin: 9px 0 0; font-size: 13px; line-height: 1.5; {MUT}">There are 4 other comments, the newest from 10 minutes ago. Nonlinear can’t tell whether they need an answer.</p></section>'
    left = [top_(p, small, 28, text=text, part=False), pull_, checklist(p, small)]
    card_ = has(p, small, p.av("Madder", 38 if small else 44), "Madder has this", "For 6 min,<br>heard from 1 min ago", "Madder takes care of what is open. You don’t have to do anything.", act("End claim"), act("Give it to…"))
    facts_ = pullfacts(p, 28, small, "review", [("Owner", value(p.av("Madder", 20) + "Madder")), ("Checked by", value("Another agent")), ("Changes", value("7 files" if small else "sync.rs, labels.rs<br>and 5 others")), ("Same files", value(p.ic("same", 16) + "NON-34")), ("Branch", value("non-28")), ("Worktree", value(".worktrees/non-28")), ("Preview", OUT(p, "Try it out"))])
    return sidebar(p, "board", small) + main(whole(p, crumb(p, 28), left, [card_, facts_], small))
def PullIssue(small=False):
    p = Page()
    return page("A pull request on the page of its issue", p, issue28(p, small), small)

# ------------------------------------------------ Comments that wait for an answer
def PullThreads():
    p = Page()
    def one(file, line_, by, when, state, k="talk", face=""):
        return f'<li style="display: flex; align-items: center; gap: 12px; min-height: 44px; box-sizing: border-box; padding: 5px 18px 5px 46px; border-bottom: 1px solid var(--line)"><span style="flex: none; width: 250px">{mono(file)} <span style="font-size: 13px; {MUT}">line {line_}</span></span><span style="flex: none; width: 226px; display: flex; align-items: center; gap: 7px; font-size: 13px">{face or p.ic("cloud", 18, MUT)}<span>{by}<span style="{MUT}">, {when}</span></span></span><span style="flex: 1; min-width: 0; font-size: 13px; line-height: 1.4">{state}</span>{OUT(p, "Read it")}</li>'
    def group(n, no, care, rows):
        h = f'<div style="--ko: var(--well); display: flex; align-items: center; gap: 10px; min-height: 46px; box-sizing: border-box; padding: 6px 18px; background: var(--well)">{p.st("progress" if n == 14 else "review")}<span style="font-size: 13px; {MUT}">NON-{n}</span><a {goes(n)} style="font-weight: 600">{ISS[n][2]}</a><span style="display: flex; align-items: center; gap: 5px; font-size: 13px; {MUT}">{p.ic("pr", 15)}{no}</span><span style="flex: 1"></span>{care}</div>'
        return f'<section>{h}<ul style="list-style: none; margin: 0; padding: 0">{"".join(rows)}</ul></section>'
    cares = lambda name, t: f'<span style="display: flex; align-items: center; gap: 8px">{p.av(name, 24)}<span><strong>{name}</strong> takes care of {t}</span></span>'
    waits = lambda t: f'<strong style="color: var(--prog)">Waits for an answer</strong>{t}'
    nobody = f'<span style="display: flex; align-items: center; gap: 10px">{p.ic("nobody", 20, "color: var(--prog)")}<strong style="color: var(--prog)">Nobody takes care of these</strong><a href="AgentsPickWork.dc.html" aria-label="Who does it" style="{PRIM}; height: 30px">Give it to…</a></span>'
    groups = group(9, 24, nobody, [one("icons/pencil.svg", 14, "Shetland", "since yesterday", waits(". Romney let the issue go at 1:05 PM"), face=p.av("Shetland", 20)), one("icons/pencil.svg", 52, "Shetland", "since yesterday", waits(""), face=p.av("Shetland", 20))]) \
        + group(28, 32, cares("Madder", "these"), [one("store/sync.rs", 88, "A review program", "40 min ago", waits("")), one("store/sync.rs", 131, "A review program", "40 min ago", "Madder answered 3 min ago. It still has to be marked as settled.")]) \
        + group(14, 33, cares("Merino", "this one"), [one("claims.rs", 210, "Weld", "25 min ago", waits(". The line was changed since, so it may be settled already"), face=p.av("Weld", 20))])
    intro = f'<div style="padding: 0 18px 14px"><p style="margin: 0; max-width: 104ch; font-size: 15px; line-height: 1.55">Each of these was written at a line of the code {word("review thread")} and holds its pull request up until it is marked as settled {word("resolved")} on GitHub. Whoever has the issue takes care of them, and is told about each new one.</p></div>'
    foot = f'<p style="margin: 0; padding: 14px 18px; display: flex; gap: 9px; font-size: 13px; line-height: 1.5; {MUT}">{p.ic("cloud", 17)}<span>Nonlinear shows where a comment is and who wrote it, not what it says. On GitHub strangers can write too, and agents should never take their words for yours.</span></p>'
    return page("Comments that wait for an answer", p, sidebar(p, "board") + main(projhead(p, "issues") + viewbar(p, "list") + chips(p, "Comments to answer") + intro + f'<div style="flex: 1; min-height: 0; overflow: hidden; border-top: 1px solid var(--line)">{groups}{foot}</div>'))

# ------------------------------------------------ Two agents at the same files
def PullSame():
    p = Page()
    def side(name, n, k, t, note): return f'<div style="flex: 1; min-width: 0; padding: 13px 15px; border: 1px solid var(--line); border-radius: 10px; background: var(--panel); --ko: var(--panel)"><div style="display: flex; align-items: center; gap: 11px">{p.av(name, 36)}<div style="line-height: 1.35; min-width: 0"><strong>{name}</strong><br><span style="font-size: 13px; {MUT}">{note}</span></div></div><p style="margin: 10px 0 7px; line-height: 1.35"><span style="font-size: 13px; {MUT}">NON-{n}</span><br><span style="font-weight: 600">{ISS[n][2]}</span></p>{stand(p, k, t)}</div>'
    f = lambda name, a, b, out=False: f'<tr style="border-top: 1px solid var(--line){"; " + MUT if out else ""}"><td style="padding: 8px 0">{mono(name)}</td><td style="padding: 8px 12px">{a}</td><td style="padding: 8px 0">{b}</td></tr>'
    th = lambda t, pad="0": f'<th scope="col" style="padding: 0 {pad} 6px; text-align: left; font-size: 13px; font-weight: 500; {MUT}">{t}</th>'
    files_ = f'<table style="width: 100%; border-collapse: collapse; line-height: 1.4"><thead><tr>{th("Both touch")}{th("Madder", "12px")}{th("Niddy")}</tr></thead><tbody>{f("store/sync.rs", "<strong>Has changed it</strong>", "<strong>Has changed it</strong>")}{f("store/labels.rs", "<strong>Has changed it</strong>", "Plans to")}{f("Cargo.lock", "Changed", "Changed. A program writes this one, so it doesn’t count", True)}</tbody></table>'
    def way(t, d, on=False): return f'<li style="display: flex; align-items: flex-start; gap: 12px; padding: 10px 14px 11px{"" if on else "; border-top: 1px solid var(--line)"}{"; background: var(--soft); --ko: var(--soft)" if on else ""}"><span role="radio" aria-checked="{"true" if on else "false"}" style="flex: none; margin-top: 3px; box-sizing: border-box; width: 16px; height: 16px; border: {"5px solid var(--acc)" if on else "1.5px solid var(--mut)"}; border-radius: 8px"></span><span style="line-height: 1.45"><strong>{t}</strong>{" <span style=\"font-size: 13px; " + MUT + "\">Suggested: its pull request is open already</span>" if on else ""}<br>{d}</span></li>'
    ways = f'<ul style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 10px; overflow: hidden">{way("Madder goes first", "Niddy takes something else until pull request 32 is merged. NON-28 then blocks NON-34.", True)}{way("Niddy goes first", "Madder waits for pull request 34 instead.")}{way("Let both go on", "Whoever comes second has to fit the two together. Both know about each other already.")}</ul>'
    inner = f'<div style="padding: 16px 20px 18px; display: flex; flex-direction: column; gap: 17px"><div style="display: flex; align-items: stretch; gap: 12px">{side("Madder", 28, "talk", "Pull request 32 is open", "Codex, working for 6 min")}{side("Niddy", 34, "draft", "Pull request 34 is a draft", "Gemini, has it for 3 hr")}</div>{files_}{ways}</div>'
    d = dialog("Two agents change the same files", 720, title("Two agents change the same files", "Nothing is broken yet. If both go on, the second one may get a conflict: the same lines, changed in two ways.") + inner + footer("Both were told at 2:31 PM.", "Decide later", f'<button style="{PRIM}">Tell them</button>'))
    return page("Two agents change the same files", p, sidebar(p, "board") + main(boardof(p)) + veil(d, 74))

# ------------------------------------------------ Starting an issue
def issue17(p, left, right):
    text = "If an agent says nothing for 30 minutes, its claim ends and the issue is free again. What it wrote down stays with the issue, so that the next one doesn’t start from nothing."
    return sidebar(p, "board") + main(whole(p, crumb(p, 17), [top_(p, False, 17, text=text, part=False), *left], right, False))
def short_requirement(p, t, done=False):
    return f'<li style="display: flex; align-items: center; gap: 11px; min-height: 36px; border-top: 1px solid var(--line)">{p.st("done" if done else "todo", 20)}<span style="font-weight: 600">{t}</span></li>'
def means17(p):
    li = lambda t: short_requirement(p, t)
    return f'<section>{head("Done means", "0 of 2 shown to work")}<ul style="list-style: none; margin: 3px 0 0; padding: 0">{li("A claim ends after 30 quiet minutes")}{li("The next agent sees what the first one wrote down")}</ul></section>'
def StartIssue():
    p = Page()
    face = f'<span style="width: 44px; height: 44px; display: grid; place-items: center; border-radius: 13px; background: var(--panel); --ko: var(--panel)">{p.ic("nobody", 26, MUT)}</span>'
    card_ = has(p, False, face, "Nobody has it", "An agent can claim it", "Agents find it when they ask what they could do. Only one of them can have it.", act("Give it to…", True))
    facts_ = pullfacts(p, 17, False, "todo", [("Owner", value("Nobody", empty=True)), ("Labels", value("None", empty=True)), ("Due", value("No date", empty=True)), ("Checked by", value("Another agent"))])
    def step(i, t, gh, d, name=""):
        lead = f'<span style="flex: none; width: 24px; height: 24px; box-sizing: border-box; border-radius: 12px; background: var(--soft); color: var(--acc); font-size: 13px; line-height: 24px; font-weight: 700; text-align: center">{i}</span>'
        return f'<li style="display: flex; gap: 13px; padding: 12px 0{"" if i == 1 else "; border-top: 1px solid var(--line)"}">{lead}<div style="flex: 1; min-width: 0; line-height: 1.5"><span style="display: flex; align-items: center; gap: 8px"><strong>{t}</strong>{word(gh)}</span>{d}{f"<div style=\"margin-top: 6px; padding: 6px 11px; border-radius: 7px; background: var(--well)\">{mono(name)}</div>" if name else ""}</div></li>'
    steps = f'<ol style="list-style: none; margin: 0; padding: 6px 20px 8px">{step(1, "The issue is Shetland’s", "claim", "Nobody else can take it meanwhile.")}{step(2, "A line of work of its own", "branch", "What Shetland changes stays apart from the project, until it is finished and merged.", "non-17")}{step(3, "A folder of its own", "worktree", "A second copy of the code on your Mac, so that agents don’t get in each other’s way.", "nonlinear/.worktrees/non-17")}</ol>'
    why = f'<p style="margin: 0 20px 16px; padding: 10px 13px; border-radius: 9px; background: var(--well); --ko: var(--well); display: flex; gap: 10px; line-height: 1.5">{p.ic("cloud", 18, "margin-top: 1px; color: var(--mut)")}<span><strong>fred/nonlinear is public.</strong> So only the number is in the names, not what the issue is about.</span></p>'
    d = dialog("Give NON-17 to Shetland", 540, f'<div style="padding: 19px 20px 4px; display: flex; align-items: center; gap: 13px">{p.av("Shetland", 40)}<div style="line-height: 1.35"><h2 style="margin: 0; font-size: 19px; font-weight: 700">Give NON-17 to Shetland</h2><span>These three are there before the first line of code:</span></div></div>' + steps + why + footer("It begins from the newest state of the project.", "Cancel", f'<button style="{PRIM}">Give it to Shetland</button>'))
    return page("Starting an issue: what is made", p, issue17(p, [means17(p)], [card_, facts_]) + veil(d, 130))
def StartDone():
    p = Page()
    card_ = has(p, False, p.av("Shetland", 44), "Shetland has this", "For 2 min,<br>heard from 10 sec ago", "If Shetland goes quiet for 30 minutes, the claim ends by itself. The branch and the folder stay.", act("End claim"), act("Give it to…"))
    facts_ = pullfacts(p, 17, False, "progress", [("Owner", value(p.av("Shetland", 20) + "Shetland")), ("Labels", value("None", empty=True)), ("Due", value("No date", empty=True)), ("Checked by", value("Another agent"))])
    place_ = lambda ic, t, gh, d, right="", first=False: f'<li style="display: flex; align-items: center; gap: 13px; min-height: 56px; box-sizing: border-box; padding: 8px 15px{"" if first else "; border-top: 1px solid var(--line)"}">{p.ic(ic, 20, "color: var(--acc)" if right else MUT)}<div style="flex: 1; min-width: 0; line-height: 1.5"><span style="display: flex; align-items: center; gap: 8px"><strong>{t}</strong>{word(gh)}</span>{d}</div>{right}</li>'
    b = lambda t: f'<button style="{SEC}; height: 30px">{t}</button>'
    where = f'<section>{head("Where the work is")}{box("<ul style=\"list-style: none; margin: 0; padding: 0\">" + place_("folder", "A folder of its own", "worktree", mono("nonlinear/.worktrees/non-17"), b("Show in Finder"), True) + place_("shape", "A line of work of its own", "branch", mono("non-17") + ", begun from the project as it was at 2:42 PM", b("Copy the name")) + place_("pr", "Nothing to look at yet", "pull request", f"<span style=\"{MUT}\">Shetland opens one when the first part is there. Then its checks show up here.</span>") + "</ul>")}</section>'
    term = f'<div style="margin-top: 6px; padding: 12px 15px; border-radius: 9px; background: var(--well); {MONO}; line-height: 1.65"><span style="{MUT}">$</span> <strong>non start NON-17</strong><br>NON-17 is yours. Nobody else can claim it.<br>Branch: non-17, from the newest main.<br>Folder: nonlinear/.worktrees/non-17. Go on there.<br>When there is something to show: non pr</div>'
    acts = activity(p, [day_("Today"), small_(p, "Fred", "You gave it to Shetland", "2:42 PM"), said(p, "Shetland", "Shetland started it with one command", "2:42 PM", term)])
    return page("Starting an issue: afterwards", p, issue17(p, [where, means17(p), acts], [card_, facts_]))

# ------------------------------------------------ Finished worktrees
TREES = [("non-20", "Say why a claim ended", "Merged on December 24, pull request 25", "3.4 GB"), ("non-22", "Draw a mark for each priority", "Merged on December 23, pull request 21", "2.9 GB"), ("non-30", "Keep a claim while files change", "Merged on December 23, pull request 20", "2.6 GB"), ("non-32", "Save a full copy of Linear first", "Merged on December 22, pull request 18", "1.1 GB")]
def treespage(p, small=False, done=False):
    f = lambda t: f'<span style="{MONO}">{t}</span>'
    def one(name, t, why, size, ticked=None, right=""):
        lead = '<span style="flex: none; width: 16px"></span>' if ticked is None else tick(p, ticked)
        ground = "; background: var(--soft); --ko: var(--soft)" if ticked else ""
        if small: mid = f'<span style="flex: 1; min-width: 0; line-height: 1.4"><span style="display: flex; gap: 9px; align-items: baseline">{mono(name)}<span style="font-weight: 500">{t}</span></span><span style="font-size: 13px; {MUT}">{why}</span></span>'
        else: mid = f'<span style="flex: none; width: 74px">{mono(name)}</span><span style="flex: 1; min-width: 0; font-weight: 500">{t}</span><span style="flex: none; width: 470px; font-size: 13px; line-height: 1.4">{why}</span>'
        return f'<li style="display: flex; align-items: center; gap: 12px; min-height: {48 if small else 43}px; box-sizing: border-box; padding: 4px 18px; border-bottom: 1px solid var(--line){ground}">{lead}{mid}<span style="flex: none; width: 58px; text-align: right; font-size: 13px; {MUT}">{size}</span>{right}</li>'
    def group(lead, t, n, note, rows): return f'<section><h2 style="--ko: var(--well); margin: 0; display: flex; align-items: center; gap: 9px; height: 38px; box-sizing: border-box; padding: 0 18px; background: var(--well); font-size: 14px; font-weight: 600; white-space: nowrap">{lead}{t}<span style="font-weight: 400; {MUT}">{n}</span><span style="padding-left: 6px; font-size: 13px; font-weight: 400; {MUT}">{note}</span></h2><ul style="list-style: none; margin: 0; padding: 0">{"".join(rows)}</ul></section>'
    b = lambda t: f"<strong>{t}</strong>"
    can = [one(n, t, w, s, None if done else i < 3) for i, (n, t, w, s) in enumerate(TREES) if not done or i == 3]
    if done: can = [x.replace('<span style="flex: none; width: 16px"></span>', tick(p, False), 1) for x in can]
    stays = [one("non-14", "Two agents can’t claim the same issue", b("Merino works in it."), "3.1 GB"), one("non-28", "Work without the internet, catch up later", b("Not merged yet.") + " Pull request 32 is open.", "3.3 GB"),
             one("non-29", "End a claim with a handoff", b("2 changed files are only here:") + f' {f("claims.rs")}, {f("handoff.md")} {word("uncommitted")}', "2.2 GB"), one("non-24", "Keep a draft when the window closes", b("3 saved steps are only here,") + f' from after the merge {word("commits")}', "1.7 GB"),
             one("non-8", "Show when an agent was last heard from", b("A file is only here:") + f' {f(".env")} {word("ignored")}', "0.9 GB")]
    if done: stays.insert(0, one("non-30", "Keep a claim while files change", b("A new file is only here:") + f' {f("notes.md")}, from a minute ago {word("untracked")}', "2.6 GB"))
    odd = [one("non-5", "Say who has it when a claim is refused", b("Its folder can’t be read.") + " It is on a disk that isn’t connected.", "?")]
    green = p.st("done")
    out = group(green, "Can go", len(can), "All of it is on GitHub." if small else "All of it is on GitHub, and nothing has changed here since yesterday.", can) + group(p.ic("pause", 18, "color: var(--prog)"), "Stays", len(stays), "Something would be lost, or is still needed." if small else "Something is only here and would be lost, or somebody still needs it.", stays) + group(draw(ASKS, "--mut", 18), "Can’t tell", 1, "So it stays.", odd)
    intro = f'<p style="margin: 0; padding: {"12px 18px" if small else "16px 18px"}; font-size: {14 if small else 15}px; line-height: 1.5">A worktree is a folder with a copy of the code, made for one issue. When the work is merged it isn’t needed any more, and only takes room.</p>'
    if done:
        gone = lambda n, t, s: f'<li style="display: flex; align-items: center; gap: 11px; min-height: 38px; border-top: 1px solid var(--line)">{p.ic("check", 17, "color: var(--done)")}<span style="flex: none; width: 74px">{mono(n)}</span><span style="flex: 1"><strong>is gone.</strong> {t}</span><span style="font-size: 13px; {MUT}">{s}</span><button style="{SEC}; height: 30px">{p.ic("undo", 15)}Bring it back</button></li>'
        intro = f'<div role="status" style="margin: 16px 18px; padding: 12px 16px 8px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)"><h2 style="margin: 0 0 8px; font-size: 16px; font-weight: 700">2 worktrees are gone, and 6.3 GB are free again. One stayed.</h2><ul style="list-style: none; margin: 0; padding: 0">{gone("non-20", TREES[0][1], "3.4 GB")}{gone("non-22", TREES[1][1], "2.9 GB")}<li style="display: flex; align-items: center; gap: 11px; min-height: 38px; border-top: 1px solid var(--line)">{p.ic("pause", 17, "color: var(--prog)")}<span style="flex: none; width: 74px">{mono("non-30")}</span><span style="flex: 1"><strong>stayed.</strong> Somebody wrote {mono("notes.md")} in it after you said yes.</span></li></ul></div>'
    right = "" if done else f'<button style="{PRIM}">{p.ic("trash", 16)}Remove 3…</button>'
    if not done and not small: right = f'<span style="display: flex; align-items: center; gap: 12px"><span style="font-size: 13px; {MUT}">3 ticked, 8.9 GB</span>{right}</span>'
    tabs = [("crew", "Crew", "CrewWork.dc.html"), ("accounts", "AI accounts", "Accounts.dc.html"), ("hooks", "Hooks", "Hooks.dc.html"), ("trees", "Worktrees", "WorktreesAuto.dc.html")]
    return sidebar(p, "crew", small) + main(pagehead("Crew and accounts", "trees", tabs, right) + f'<div style="flex: 1; min-height: 0; overflow: hidden">{intro}<div style="border-top: 1px solid var(--line)">{out}</div></div>')
def Worktrees(small=False, done=False):
    p = Page()
    return page("Finished worktrees", p, treespage(p, small, done), small)
def WorktreesAsk():
    p = Page()
    li = lambda n, t, s, i: f'<li style="display: flex; align-items: center; gap: 12px; min-height: 38px{"; border-top: 1px solid var(--line)" if i else ""}">{p.ic("folder", 18, MUT)}<span style="flex: none; width: 60px">{mono(n)}</span><span style="flex: 1">{t}</span><span style="font-size: 13px; {MUT}">{s}</span></li>'
    list_ = f'<ul style="list-style: none; margin: 0; padding: 2px 14px; border: 1px solid var(--line); border-radius: 9px">{"".join(li(n, t, s, i) for i, (n, t, _, s) in enumerate(TREES[:3]))}</ul>'
    say = lambda ic, c, t: f'<li style="display: flex; gap: 11px; padding: 5px 0; line-height: 1.5"><span style="display: flex; padding-top: 2px">{p.ic(ic, 18, f"color: var({c})")}</span><span>{t}</span></li>'
    says_ = f'<ul style="list-style: none; margin: 12px 0 0; padding: 0">{say("check", "--done", "<strong>What stays:</strong> the work itself, the branches, the issues and everything on GitHub.")}{say("trash", "--mut", "<strong>What goes for good:</strong> 8.1 GB that programs made while building. The next build makes them again.")}{say("undo", "--mut", "<strong>You can bring each one back</strong> as it was, without those.")}{say("search", "--mut", "Right before, Nonlinear looks at each one again. If anything has changed, it stays.")}</ul>'
    d = dialog("Remove these 3 folders?", 560, title("Remove these 3 folders?", "They are copies of the code for finished work, and take 8.9 GB.") + f'<div style="padding: 14px 20px 15px">{list_}{says_}</div>' + footer("Nothing else is touched.", "Cancel", f'<button style="{PRIM}">Remove 3 folders</button>'))
    return page("Removing finished worktrees: the yes", p, treespage(p) + veil(d, 150))

# ------------------------------------------------ GitHub, when something is wrong with it
def over(bar_, inner): return f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column">{bar_}<div style="flex: 1; min-height: 0; display: flex; overflow: hidden">{inner}</div></div>'
def GitHubAway():
    p = Page()
    b = bar(p, "--prog", "cloud", "GitHub can’t be reached", "since 2:38 PM, 6 minutes ago. What cards said about checks and comments doesn’t count now. Everything else works. It tries again by itself.", f'<button style="{ONBAR}">Try now</button>')
    return page("GitHub can’t be reached", p, over(b, sidebar(p, "board") + main(boardof(p, True))))
def repos(p, seen, first=True):
    li = lambda n, i: row(f'{p.ic("pr", 18, MUT)}<span style="flex: 1; font-weight: 600">{n}</span><span style="font-size: 13px; {MUT}">{seen}</span>', 44, not i)
    return f'<ul style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{li("fred/nonlinear", 0)}{li("fred/nonlinear-site", 1)}</ul>'
def narrow(inner, gap=26): return f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: 30px 40px 0"><div style="width: 780px; max-width: 100%; display: flex; flex-direction: column; gap: {gap}px">{inner}</div></div>'
def GitHubLimit():
    p = Page()
    seg_ = lambda w, c, last=False: f'<span style="width: {w}%; background: {c}{"" if last else "; border-right: 2px solid var(--card)"}"></span>'
    meter = f'<div role="img" aria-label="Of 5,000 questions, your agents used 4,210 and Nonlinear 410. 380 are left." style="display: flex; height: 14px; border-radius: 7px; overflow: hidden; background: var(--sel)">{seg_(84.2, "var(--rev)")}{seg_(8.2, "var(--merg)", True)}</div>'
    key = lambda c, t, n: f'<span style="display: flex; align-items: center; gap: 7px"><span aria-hidden="true" style="width: 11px; height: 11px; border-radius: 3px; background: {c}"></span><span>{t} <strong>{n}</strong></span></span>'
    keys = f'<div style="display: flex; gap: 26px; margin-top: 10px">{key("var(--rev)", "Your agents", "4,210")}{key("var(--merg)", "Nonlinear", "410")}{key("var(--sel)", "Left", "380")}</div>'
    say = lambda ic, t: f'<li style="display: flex; gap: 11px; padding: 6px 0; line-height: 1.5"><span style="display: flex; padding-top: 2px">{p.ic(ic, 18, MUT)}</span><span>{t}</span></li>'
    what = f'<ul style="list-style: none; margin: 14px 0 0; padding: 8px 0 0; border-top: 1px solid var(--line)">{say("pause", "Nonlinear leaves the last 380 to your agents, so that they can finish what they are at.")}{say("board", "Cards say “Not known” instead of “Clean, ready to merge”, and since when.")}{say("away", "At 3:20 PM GitHub gives you 5,000 new ones, and Nonlinear looks at once.")}</ul>'
    card_ = f'<section role="status" style="padding: 18px 20px 14px; border: 1px solid var(--line); border-radius: 11px; background: var(--card); --ko: var(--card)"><div style="display: flex; align-items: center; gap: 11px; margin-bottom: 4px">{p.ic("away", 22, "color: var(--prog)")}<h2 style="flex: 1; margin: 0; font-size: 19px; line-height: 1.3; font-weight: 700">Nonlinear asks GitHub again at 3:20 PM</h2>{word("rate limit")}</div><p style="margin: 0 0 16px; line-height: 1.5">GitHub answers 5,000 questions an hour for you. Nonlinear and your agents share them, and this hour they are nearly used up. It costs nothing, and you don’t have to do anything.</p>{meter}{keys}{what}</section>'
    return page("The limit of GitHub is used up", p, teampage(p, "github", narrow(card_ + f'<section><div style="margin-bottom: 8px">{H2("Repositories of this team")}</div>{repos(p, "Looked at 2:41 PM")}</section>')))
def GitHubEnded():
    p = Page()
    b = bar(p, "--stuck", "key", "Your sign-in to GitHub has ended", "since 1:10 PM. How pull requests stand isn’t known until you sign in again.", f'<button style="{ONBAR}">Sign in again…</button>')
    say = lambda ic, c, t: f'<li style="display: flex; gap: 11px; padding: 6px 0; line-height: 1.5"><span style="display: flex; padding-top: 2px">{p.ic(ic, 18, f"color: var({c})")}</span><span>{t}</span></li>'
    inner = f'<ul style="list-style: none; margin: 0; padding: 10px 20px 14px">{say("pause", "--prog", "<strong>Stands still:</strong> checks and comments on the cards. Agents can’t open or merge a pull request.")}{say("check", "--done", "<strong>Goes on:</strong> everything in Nonlinear, and the work on your Mac. Nothing is lost.")}{say("key", "--mut", "<strong>The sign-in is GitHub’s own.</strong> It opens in Terminal and leads you to your browser. Nonlinear never sees your password.")}</ul>'
    d = dialog("Sign in to GitHub again", 540, title("Sign in to GitHub again", "GitHub doesn’t accept the sign-in of this Mac any more. It doesn’t say why.") + inner + footer("This goes away by itself when you are done.", "Later", f'<button style="{PRIM}">Open the sign-in</button>'))
    return page("The sign-in to GitHub has ended", p, over(b, sidebar(p, "board") + main(pulllist(p, True))) + veil(d, 210))

# ------------------------------------------------ Merging
def PullMerge():
    p = Page()
    ok = lambda t, gh: f'<li style="display: flex; align-items: center; gap: 11px; min-height: 36px; padding: 0 15px; border-top: 1px solid var(--line)">{p.ic("check", 17, "color: var(--done)")}<span style="flex: 1">{t}</span>{word(gh)}</li>'
    say = lambda ic, t: f'<li style="display: flex; gap: 11px; padding: 5px 0; line-height: 1.5"><span style="display: flex; padding-top: 2px">{p.ic(ic, 18, MUT)}</span><span>{t}</span></li>'
    ask = f'<div role="dialog" aria-label="Merge pull request 31?" style="{POP}; position: absolute; z-index: 2; left: 14px; top: calc(100% - 8px); width: 590px; padding: 0"><div style="padding: 16px 18px 12px"><h3 style="margin: 0; font-size: 18px; line-height: 1.3; font-weight: 700">Merge pull request 31?</h3><p style="margin: 4px 0 8px; line-height: 1.5">To merge is to make this work a part of the project. Shetland does it for you.</p><ul style="list-style: none; margin: 0; padding: 0">{say("pr", "<strong>3 changed files go into fred/nonlinear.</strong> Whoever gets the project from now on gets them too.")}{say("seal", "<strong>NON-12 isn’t done by that.</strong> Another agent then checks it, as you set for features.")}{say("undo", "<strong>There is no Undo button for this.</strong> To take it back, an agent makes a new pull request that reverses it.")}{say("person", "<strong>On GitHub it will say that you did it,</strong> because your agents use your sign-in.")}</ul></div>{footer("Shetland looks once more right before. If anything has changed, it stops.", "Not yet", f"<button style=\"{PRIM}\">Yes, merge it</button>")}</div>'
    go = f'<div style="display: flex; align-items: center; gap: 12px; padding: 11px 15px 12px; border-top: 1px solid var(--line)"><button aria-expanded="true" style="{PRIM}">{p.ic("pr", 16)}Let Shetland merge it…</button><span style="font-size: 13px; {MUT}">In this team nothing is merged without your yes.</span></div>'
    fine = f'<ul style="list-style: none; margin: 0; padding: 0">{ok("All 6 checks passed", "checks")}{ok("No comment waits for an answer", "review threads")}{ok("Nobody wants changes", "review decision")}{ok("It fits the project as it is now", "no conflicts")}</ul>'
    pull_ = f'<section>{head("Pull request 31", "", OUT(p))}<div style="position: relative">{box(boxhead(p, "clean", "Clean, ready to merge", "Looked twice, last 20 sec ago") + fine + go, "--done")}{ask}</div></section>'
    text = "Take a card with the mouse and put it in another column. Its status changes with it."
    card_ = has(p, False, p.av("Shetland", 44), "Shetland has this", "For 40 min,<br>heard from 1 min ago", "Shetland is finished and waits for your yes.", act("End claim"), act("Give it to…"))
    facts_ = pullfacts(p, 12, False, "review", [("Owner", value(p.av("Shetland", 20) + "Shetland")), ("Checked by", value("Another agent")), ("Changes", value("board.tsx, card.tsx<br>and 1 other")), ("Branch", value("non-12")), ("Worktree", value(".worktrees/non-12")), ("Preview", OUT(p, "Try it out"))])
    return page("Merging: what is said before", p, sidebar(p, "board") + main(whole(p, crumb(p, 12), [top_(p, False, 12, text=text, part=False), pull_], [card_, facts_], False)))
def MergeWho():
    p = Page()
    part = lambda t, note, inner: f'<section>{H2(t)}<p style="margin: 3px 0 10px; line-height: 1.5; {MUT}">{note}</p>{inner}</section>'
    a = options([choose("", "The agent that has the issue", "By itself, as soon as it says “Clean, ready to merge”", True, True), choose("", "That agent, after my yes", "It asks you each time, under Waiting on you", False), choose("", "Only me", "On GitHub. Agents stop when it is clean", False)])
    b = options([choose("", "Every saved step stays", f'Later you can see how it came about {word("merge commit")}', True, True), choose("", "All steps become one", f'Shorter to read, but the steps are gone {word("squash")}', False)])
    c = options([choose("", "Waits for a look", "Nothing has tried it out, so nobody knows whether it works", True, True), choose("", "Counts as fine", "For texts and pictures, say", False)])
    li = lambda ic, col_, t: f'<li style="display: flex; gap: 11px; padding: 4px 0; line-height: 1.5"><span style="display: flex; padding-top: 2px">{p.ic(ic, 18, f"color: var({col_})")}</span><span>{t}</span></li>'
    honest = f'<ul style="list-style: none; margin: 0; padding: 11px 16px; border-radius: 10px; background: var(--well); --ko: var(--well)">{li("check", "--done", "<strong>What Nonlinear does:</strong> it tells every agent these rules, and tells you if one didn’t keep to them.")}{li("blocked", "--prog", "<strong>What it can’t do:</strong> stop an agent on GitHub. Only a rule on GitHub itself can. " + f"<a style=\"font-weight: 600; color: var(--acc)\">Show me how</a> {word("branch protection")}")}</ul>'
    return page("Merging: who may", p, teampage(p, "github", narrow(part("Who may merge?", "To merge is to make finished work a part of the project. Nonlinear itself never does it.", a) + part("How does the work go in?", "It is the same work either way.", b) + part("And if a repository has no checks?", "Checks are programs that try the work out by themselves.", c) + honest, 24)))

# name: (title on the canvas, how it is drawn, small)
G = [
 [("PullStates", "Every state of a pull request", PullStates, False), ("PullBoard", "Pull requests on the board", PullBoard, False), ("PullList", "Pull requests in rows", PullList, False), ("PullBoardDark", "Pull requests on the board, dark", dark("PullBoard", "Pull requests on the board, dark"), False)],
 [("PullIssue", "A pull request on the page of its issue", PullIssue, False), ("PullThreads", "Comments that wait for an answer", PullThreads, False), ("PullSame", "Two agents change the same files", PullSame, False), ("PullIssueDark", "A pull request on the page of its issue, dark", dark("PullIssue", "A pull request on the page of its issue, dark"), False), ("PullIssueSmall", "A pull request on the page of its issue, smallest window", lambda: PullIssue(True), True)],
 [("StartIssue", "Starting an issue: what is made", StartIssue, False), ("StartDone", "Starting an issue: afterwards", StartDone, False)],
 [("Worktrees", "Finished worktrees", Worktrees, False), ("WorktreesAsk", "Finished worktrees: the yes", WorktreesAsk, False), ("WorktreesDone", "Finished worktrees: what came of it", lambda: Worktrees(done=True), False), ("WorktreesSmall", "Finished worktrees, smallest window", lambda: Worktrees(True), True)],
 [("GitHubAway", "GitHub can’t be reached", GitHubAway, False), ("GitHubLimit", "GitHub: the limit is used up", GitHubLimit, False), ("GitHubEnded", "GitHub: the sign-in has ended", GitHubEnded, False)],
 [("PullMerge", "Merging: what is said before, if you want to be asked", PullMerge, False), ("MergeWho", "Merging: who may", MergeWho, False)],
]
