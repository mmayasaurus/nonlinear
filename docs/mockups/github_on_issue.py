"""One review, wherever its pull request is linked."""
import board
import daily
import github
import issue
from accounts import LINK, MONO, footer, title
from accounts_more import swap
from chats import panes
from kit import PRIM, PROJ, SEC, WINDOW, Page, dialog, main, newest, projhead, sidebar, veil, viewbar, wave
from needs_you import pull
from screens import MUT
from teams import choose, options
from workbench_more import FACE, says_


LINKED = (12, 14, 15)
CHECKS = (12, 1, 1)  # passed, running, failed
OPEN = 5
FOLLOW_UP = "Keep the first claim if the app closes while saving"
LINE = "display: flex; align-items: center; gap: 7px"
SMALL = "font-size: 13px"
RULE = "border-top: 1px solid var(--line)"
REVIEW = "CodeReview.dc.html"


def window(p, name, body, small=False, mode="Light", css=""):
    # Use the same sample crew on the cards and in the sidebar.
    body = sidebar(p, "board", small) + body
    other = daily.HAS[15][0]
    for size in (20, 22, 24):
        body = body.replace(p.av(other, size), p.av("Cormo", size))
    p.avs.remove(other)
    html = daily.page(name, p, body.replace(other, "Cormo"), small, mode=mode, extra_css=css)
    return swap(html, WINDOW, WINDOW + "; max-width: 960px; max-height: 640px") if small else html


def external(p, target):
    return (f'<a aria-label="Open {target} on GitHub" style="{LINE}; {LINK}">'
            f'{p.ic("link", 14)}Open on GitHub</a>')


def disclosure(p, to, opened, content):
    target = "GitHubOnIssue" if opened else to
    arrow = p.ic("chevron", 14, "transform: rotate(90deg)" if opened else "")
    return (f'<a href="{target}.dc.html" aria-expanded="{str(opened).lower()}" '
            f'style="{LINE}; min-height: 30px; font-weight: 600">{content}{arrow}</a>')


def thread(p, name, when, file, line, words, outside=False):
    at = f"{file}, line {line}"
    border = "border: 1px dashed var(--mut)" if outside else "background: var(--sel)"
    face = f'<span style="{FACE}; {border}">{p.ic("person", 15, MUT)}</span>'
    place = (f'{issue.outside(p) if outside else ""}<a href="{REVIEW}" style="margin-left: auto; '
             f'{SMALL}; {MUT}">{github.mono(file)}, line {line}</a>')
    create = 'href="GitHubCommentToIssue.dc.html"' if words == FOLLOW_UP + "." else ""
    return (f'<div id="line-{line}" style="{RULE}; padding: 3px 0 10px">'
            + says_(face, name, when, words, place)
            + f'<div style="{LINE}; gap: 18px; margin: 5px 14px 0 48px; {SMALL}">'
            f'<a href="{REVIEW}" style="{LINK}">Reply</a><a {create} style="{LINK}">Create issue…</a>'
            f'{external(p, "comment at " + at)}</div></div>')


def conversations(p):
    first = thread(p, "olive-tern", "16 min ago", "claims.rs", 41, FOLLOW_UP + ".", outside=True)
    second = thread(p, "From your account", "5 min ago", "two_at_once.rs", 14,
                    "Can we run this with both agents on the same account?")
    bots = (f'<div style="{RULE}; {LINE}; padding: 0 14px; min-height: 40px; {SMALL}">'
            f'<a href="{REVIEW}" aria-expanded="false" style="{LINE}; font-weight: 600">'
            f'{p.ic("chevron", 14)}{p.ic("mac", 16, MUT)}12 comments from 3 bots</a>'
            f'<span style="{MUT}">· 3 open conversations</span>'
            f'<a href="{REVIEW}" style="margin-left: auto; {LINK}">4 other comments</a></div>')
    return first + second + bots


def check_log(p):
    lines = """Running two_at_once.rs
test two_agents_claim_one_issue ... FAILED
  Expected 1 claim, found 2
  two_at_once.rs:14"""
    return (f'<div style="{RULE}; padding: 12px 14px; background: var(--well); --ko: var(--well)">'
            f'<pre style="margin: 0 0 10px; {MONO}; line-height: 1.55">{lines}</pre>'
            f'<div style="{LINE}; gap: 16px"><button style="{SEC}; {SMALL}; height: 30px">'
            f'{p.ic("send", 15)}Ask an agent to fix it…</button>{external(p, "Rust tests")}</div></div>')


def passed(checks):
    return f'{github.ring(*checks)}{checks[0]} of {sum(checks)}'


def panel(p, state, small):
    red, opened = state == "red", state == "open"
    line = f"{LINE}; gap: {12 if small else 18}px; padding: 3px 14px; min-height: 32px"
    heading = (f'<header style="{LINE}; min-height: 30px">{p.ic("pr", 18, "color: var(--rev)")}'
               f'<strong style="font-size: 15px">Pull request 33</strong>'
               f'<a href="{REVIEW}" style="{LINK}; margin-left: auto; margin-right: 9px">Review changes</a>'
               f'{external(p, "pull request 33")}</header>')
    failed = disclosure(p, "GitHubOnIssueRed", red, github.stand(p, "failed", "Rust tests failed"))
    checks = (f'<div style="{line}"><span style="{LINE}; font-weight: 500">{passed(CHECKS)} checks passed</span>'
              f'{failed}<span style="{MUT}">1 running</span></div>')
    talks = disclosure(p, "GitHubOnIssueOpen", opened, p.ic("comment", 16) + f"{OPEN} open conversations")
    comments = (f'<div style="{line}; {RULE}">{talks}<a href="{REVIEW}" style="{MUT}">'
                f'18 comments · Latest 2 min ago</a></div>')
    def linked(n):
        return f'<a href="GitHubOnBoard.dc.html#NON-{n}" title="{board.ISS[n][2]}" style="{LINK}">NON-{n}</a>'
    links = (f'<div style="{LINE}; {SMALL}; {MUT}; margin-top: 8px">{p.ic("link", 15)}'
             f'<span>Also linked to {linked(12)} and {linked(15)}</span></div>')
    return (f'<section>{heading}<div style="{SMALL}; margin-top: 5px; border: 1px solid var(--line); '
            f'border-radius: 9px; background: var(--card); --ko: var(--card)">'
            f'{checks}{check_log(p) if red else ""}{comments}{conversations(p) if opened else ""}</div>{links}</section>')


def activity(p):
    words = "I’ll try claiming the same issue from two windows."
    items = [issue.said(p, "Merino", "Merino", "12 min ago", words)]
    news = f'<a href="{REVIEW}" style="color: var(--acc); font-weight: 500">3 new comments on pull request 33</a>'
    items.append(issue.small_(p, "", news, "2 min ago", p.ic("pr", 18, "margin: 0 2px; color: var(--rev)")))
    return issue.activity(p, items)


def new_issue(p):
    source = (f'<a href="GitHubOnIssueOpen.dc.html#line-41" style="{LINE}; {LINK}">'
              f'{p.ic("link", 15)}Comment on pull request 33 · claims.rs, line 41</a>')
    fields = (f'<div style="padding: 15px 20px 20px"><label for="title" style="font-weight: 600">Title</label>'
              f'<input id="title" value="{FOLLOW_UP}" style="display: block; box-sizing: border-box; width: 100%; '
              f'margin: 6px 0 9px; padding: 9px 11px; border: 1px solid var(--acc); border-radius: 7px; '
              f'background: var(--card); font-size: 15px; font-weight: 500">{source}'
              f'<div style="{LINE}; gap: 16px; margin: 20px 0 16px">'
              f'<span style="{LINE}; {MUT}">Team{daily.pick(p.ic("crew", 15), "Nonlinear")}</span>'
              f'<span style="{LINE}; {MUT}">Project{daily.pick(wave(PROJ[0][1], 15), PROJ[0][0])}</span></div>')
    choices = [choose("", "No parent issue", "", True, True)]
    for n in LINKED:
        status, _, name = board.ISS[n]
        choices.append(choose(p.st(status, 16), f"NON-{n}", name, False))
    fields += (f'<div role="radiogroup" aria-label="Sub-issue of"><div style="margin-bottom: 7px; '
               f'font-weight: 600">Sub-issue of</div>{options(choices)}</div></div>')
    buttons = footer("", "Cancel", f'<button style="{PRIM}">Create issue</button>')
    return veil(dialog("New issue", 550, title("New issue") + fields + buttons), 202)


def GitHubOnIssue(state="closed", small=False, mode="Light", creating=False):
    p = Page()
    tabs = (f'<nav aria-label="Pages of the issue" style="{LINE}; gap: 2px; margin-left: 10px">'
            '<a href="GitHubOnIssue.dc.html" aria-current="page" style="padding: 6px 11px; '
            'background: var(--sel); border-radius: 7px; font-weight: 600">Issue</a>'
            f'<a href="Code.dc.html" style="padding: 6px 11px; {MUT}; font-weight: 500">Code</a></nav>')
    bar = swap(issue.crumb(p, 14), "NON-14</span>", "NON-14</span>" + tabs)
    bar = bar.replace("FlagsBoard.dc.html", "GitHubOnBoard.dc.html")
    intro = "If two agents try at once, only the first gets the issue."
    left = [issue.top_(p, small, 14, text=intro, part=False), panel(p, state, small)]
    requirements = [(True, "The second agent sees who has the issue", "Shown by Merino, 6 min ago"),
                    (False, "Only one claim is saved when two agents try at once", "Not shown yet")]
    lines = [github.short_requirement(p, text, done) if small else issue.meansline(p, done, text, note)
             for done, text, note in requirements]
    left.append(f'<section>{issue.head("Done means", "1 of 2", issue.add(p, "Add a line"))}{issue.ul(lines)}</section>')
    left.append(activity(p))
    facts = github.pullfacts(p, 14, True, "progress", [
        ("Owner", issue.value(p.av("Distaff", 20) + "Distaff")),
        ("Project", issue.value(PROJ[0][0])),
        ("Checked by", issue.value("Another agent")),
        ("It changes", issue.value("claims.rs, store.rs")),
    ]) if small else issue.facts(p, False)
    right = [issue.merino(p, small), facts, swap(pull(p, 33, "Open", []), "<a ", f'<a href="{REVIEW}" ')]
    body = issue.whole(p, bar, left, right, small)
    body = body.replace("overflow: hidden; display: flex; flex-direction: column", "overflow: auto; display: flex; flex-direction: column", 1)
    return window(p, "Pull request 33 on NON-14", main(body) + (new_issue(p) if creating else ""), small, mode)


# The same badge on cards and in rows. Three issues share the counts of one pull request.
def badge(p, n, row=False):
    if n in LINKED:
        number, checks, count, result = 33, CHECKS, OPEN, ("failed", "")
    else:
        number, ok, runs, bad, results = github.PULLS[n]
        checks, count, result = (ok, runs, bad), {28: 2, 9: 2}.get(n, 0), results[0]
    label = f"{count} open conversations on pull request {number}"
    talks = (f'<span role="img" aria-label="{label}" title="{label}" style="{LINE}; gap: 4px">'
             f'{p.ic("comment", 15)}{count}</span>') if count else ""
    text = str(number) if row else f"Pull request {number}"
    pull_number = f'<span style="{LINE}; gap: 4px">{p.ic("pr", 15)}{text}</span>'
    mark = github.mark(p, "failed" if checks[2] else "runs" if checks[1] else "clean") if row else ""
    counts = (f'<span style="{LINE}; gap: 5px; {"width: 90px" if row else ""}">{mark}{passed(checks)}</span>'
              + (f'<span style="width: 34px">{talks}</span>' if row else talks))
    status = github.stand(p, *result) if not row and result[0] != "talk" else ""
    group = (f'<span style="{LINE}; {SMALL}; {MUT}; white-space: nowrap; gap: 10px">{pull_number}'
             f'<span style="{LINE}; gap: 10px; margin-left: auto">{counts}</span></span>')
    return group + status


def GitHubOnBoard():
    p = Page()
    groups = [("progress", [14, 15, 34]), ("review", [12, 28, 9, 37])]
    columns, sections = [], []
    for st, numbers in groups:
        cards, rows = [], []
        for n in numbers:
            who = github.FACE.get(n)
            details = [board.who(p, who[0], who[2])] if who else []
            details.append(badge(p, n))
            card = board.card(p, n, details)
            row = daily.irow(p, n, st, small=True, facts=badge(p, n, True))
            if n == 14:
                card, row = (x.replace("IssuePage.dc.html", "GitHubOnIssue.dc.html") for x in (card, row))
            cards.append(card)
            rows.append(f'<div id="NON-{n}">{row}</div>')
        columns.append(board.col(p, st, len(cards), cards))
        sections.append(daily.igroup(p, st, len(rows), rows))
    for st, numbers in [("merged", [6, 3]), ("todo", [17, 23, 19, 35])]:
        sections.append(daily.igroup(p, st, len(numbers), [daily.irow(p, n, st, small=True) for n in numbers]))
    left = (f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column">{viewbar(p, "board")}'
            f'<div style="flex: 1; display: flex; gap: 10px; padding: 0 14px 18px">{"".join(columns)}</div></div>')
    key = (f'<span style="{LINE}; margin-left: auto; {SMALL}; {MUT}; font-weight: 400">'
           f'{p.ic("comment", 15)}Open conversations</span>')
    sections[0] = swap(sections[0], "</h2>", key + "</h2>")
    right = viewbar(p, "list") + "".join(sections)
    return window(p, "Pull requests on the board and in the list",
                  main(projhead(p, "issues") + panes(left, right, a=48)),
                  css='.nl [id^="NON-"]:target{background:var(--soft);box-shadow:inset 3px 0 var(--acc)}')


on_issue = [
    [("GitHubOnIssue", "A pull request linked to three issues", GitHubOnIssue, False),
     ("GitHubOnIssueOpen", "Open conversations on the pull request", lambda: GitHubOnIssue("open"), False),
     ("GitHubOnIssueRed", "The last lines of a failed check", lambda: GitHubOnIssue("red"), False)],
    [("GitHubOnBoard", "Open conversations on cards and in rows", GitHubOnBoard, False),
     ("GitHubCommentToIssue", "A new issue from a comment", lambda: GitHubOnIssue("open", creating=True), False),
     ("GitHubOnIssueDark", "Open conversations, dark", lambda: GitHubOnIssue("open", mode="Dark"), False),
     ("GitHubOnIssueSmall", "A linked pull request, small window", lambda: GitHubOnIssue(small=True), True)],
]
on_issue = [[(name, label, newest(draw), size) for name, label, draw, size in row] for row in on_issue]
