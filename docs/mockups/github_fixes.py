"""Stage 3 fixes against today's plan and the screens still missing (set github2):
TeamProofChecks (Checks now also requires GitHub's automatic checks passed),
PullOutside (+ Dark: pull request from a fork or another board, marked as outside text,
leaves the issue in To do until merged or trusted),
PullThreadsAccount (no agent names as GitHub comment authors: "Answered 3 min ago from your account",
"A review program" for bots, outside login for strangers),
PullIssueFixed (no file named in the conflict notice, plus manual link and unlink of a pull request),
MergeWhoFixed ("Only me" asks "Was that you?" in Inbox, and branch protection needs GitHub Pro
in private repositories and cannot allow the owner while blocking agents on the same account),
GitHubLimitFixed (non-Nonlinear share attributed to agents and other programs with your sign-in,
GraphQL's 5,000 points clearly labeled),
RepoSyncFull (+ Dark, + Small: only the owner marks "Also on GitHub" while agents may suggest it;
in-sight People you trust, Whose pull requests count here, and In public repositories;
folded branch after merge, which branch counts, hourly allowance, and late check wait),
WorktreesAuto (+ Dark, + Small: in-sight Finished worktrees I tick them / go by themselves,
folded quiet time after 24 hours / Never, and "Take it away anyway" listing files and commits
only there before moving the folder to the Mac's Trash),
MoveStoppedAnyway (adds "Move anyway" beside "Wait" when something is missing or a rehearsal step is skipped)."""
from kit import *
import tools  # its texts for the little i are numbered before the ones of this file
import profiles  # and so are those of the profiles
import openrouter  # and of OpenRouter
import places  # and of Places
import finding  # and of Finding
import practice  # and of Practice
import keys  # and of API keys
import companies  # and of more AI companies
import gets_there  # and of Where it runs
import careful  # and of Careful first choices
import own_models  # and of Your own models
import bring_in  # and of Bringing in old conversations
import walks  # and of Guided ways
import release  # and of Release
from accounts import MONO, QUIET, footer, settings, title
from accounts_more import LINK, thumb
from board import ISS
from chats import SMALL, UL
from daily import DOWN, page, seg, switch
from gets_there import pill, rad
from github import (
    ASKS, CHECKS, OUT, box, boxhead, checklist, chips, draw, mark, mono,
    narrow, openone, pullfacts, repos, ring, stand, word,
)
from github_issues import OUTSIDE, point, points
from issue import act, crumb, has, head, outside, prop, top_, value, whole
from keys import NUM
from moving import GO, frame, item, mover, slot, small_ as move_small
from needs_you import TICKS, realtick
from routing import B, INFO, card, column, fold, info, told
from screens import H2, MUT
from teams import choose, options, row, teampage

# Today is in the middle of December (December 18, 2026). All dates match that calendar.
GH2_INFO = {
 "Fork": "A separate copy of a public repository made by somebody else on GitHub. Anybody can open a pull request from one.",
 "GraphQL points": "One question to GitHub can ask for a whole repository at once and costs 1 point. GitHub gives your sign-in 5,000 points every hour.",
}
assert all(len(t) <= 240 for t in GH2_INFO.values()), [k for k, t in GH2_INFO.items() if len(t) > 240]

def _gh2_told(draw_fn):
    def run():
        INFO.update(GH2_INFO)
        return draw_fn()
    return told(run)

# ------------------------------------------------ Shared helpers
def gh_crumb(p, current, right="", small=False):
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
    return (
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-bottom: {4 if small else 5}px">'
        f'<a href="TeamGitHub.dc.html" style="{SMALL}; {MUT}; text-decoration: underline">GitHub</a>'
        f'{step}<span style="{SMALL}; {MUT}">{current}</span>'
        f'<span style="flex: 1"></span>{right}</div>'
    )

def team_small(p, tab, body, small=False):
    """Standard team settings frame, tightened slightly for 960 x 640 so tabs never wrap."""
    html = teampage(p, tab, body, small)
    if small:
        html = (
            html.replace("gap: 18px; min-height: 56px; box-sizing: border-box; padding: 12px 18px",
                         "gap: 10px; min-height: 48px; box-sizing: border-box; padding: 8px 14px")
                .replace("height: 30px; padding: 0 11px", "height: 28px; padding: 0 8px; white-space: nowrap")
        )
    return html

# ------------------------------------------------ 1. TeamProofChecks (1440 x 900)
def TeamProofChecks(who_checks="Another kind of model"):
    """Updated TeamProof for Stage 3: Checks now also means GitHub's automatic checks passed,
    'Who checks an agent's work' has all four choices + 'Something else for pull requests',
    and 'Before a card moves' sits folded under More options."""
    p = Page()
    ways = [
        ("check", "Checks",
         "Done when its pull request merges with GitHub’s automatic checks passed, if every “Done means” line is shown to work."),
        ("crew", "Another agent",
         "Somebody looks who didn’t work on it, if possible with another AI."),
        ("person", "You",
         "Only you can say that it is done."),
    ]
    three = (
        f'<div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 22px; margin-bottom: 16px">'
        + "".join(
            f'<div><h2 style="margin: 0; display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 700">'
            f'{p.ic(ic, 18, "color: var(--acc)")}{t}</h2>'
            f'<p style="margin: 3px 0 0; {SMALL}; line-height: 1.45; {MUT}; text-wrap: pretty">{d}</p></div>'
            for ic, t, d in ways
        )
        + '</div>'
    )
    kinds = [
        ("Docs", "Texts and guides", "Checks"),
        ("Chores", "Tidying up, updates", "Checks"),
        ("Bugs", "Something is broken", "Another agent"),
        ("Features", "Something new", "Another agent"),
        ("Everything else", "", "Another agent"),
    ]
    def three_ways(on):
        out = seg(p, on, "Checks", "Another agent", "You")
        for name, wide in (("Checks", 70), ("Another agent", 118), ("You", 52)):
            out = out.replace(f'">{name}</button>', f'; box-sizing: border-box; width: {wide}px; padding: 0; white-space: nowrap">{name}</button>')
        return out
    rows = [
        row(f'<span style="flex: none; width: 130px; font-weight: 600">{t}</span>'
            f'<span style="flex: 1; {MUT}">{d}</span>{three_ways(on)}', 42, i == 0)
        for i, (t, d, on) in enumerate(kinds)
    ]
    rows.append(row(
        f'<span style="flex: 1">With the label <strong>I want to see it</strong></span>'
        f'<span style="padding-right: 10px; {SMALL}; {MUT}">Always you</span>',
        42,
    ))
    nobody_warn = (
        f'<p style="margin: 6px 0 0; {SMALL}; color: var(--ink)">“Done” then only means that an agent said so.</p>'
        if who_checks == "Nobody" else ""
    )
    who_section = (
        f'<section aria-label="Who checks an agent’s work" style="margin: 14px 0 0; color: var(--ink); font-size: 14px">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 7px">'
        f'<div style="display: flex; align-items: baseline; gap: 9px">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">Who checks an agent’s work</h2>'
        f'<span style="{SMALL}; {MUT}">For finished issues at “Another agent” and for pull requests.</span></div>'
        f'<a href="WhoChecks.dc.html" style="{LINK}; {SMALL}">Different for a project or type…</a></div>'
        f'{rad(p, "Who checks an agent’s work", who_checks, "Another kind of model", "Any other agent", "Only me", "Nobody", pad=11)}'
        f'{nobody_warn}'
        f'<div style="margin-top: 9px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px">'
        f'<span style="{SMALL}; {B}">Something else for pull requests</span>'
        f'{rad(p, "Something else for pull requests", "The same", "The same", "Another kind of model", "Any other agent", "Only me", "Nobody", pad=8)}</div>'
        f'</section>'
    )
    checks_note = (
        f'<section aria-label="How GitHub checks count" style="margin-top: 13px; padding: 11px 15px 12px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well); '
        f'display: flex; align-items: flex-start; gap: 12px">'
        f'<span style="display: flex; padding-top: 2px; color: var(--acc)">{p.ic("pr", 19)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.44">'
        f'<p style="margin: 0; font-size: 14px; text-wrap: pretty"><strong>When a pull request merges under “Checks”:</strong> '
        f'if any check failed, hasn’t run, or a line of “Done means” isn’t shown to work, the issue goes to <strong>Needs a check</strong> instead of Done.</p>'
        f'<p style="margin: 3px 0 0; {SMALL}; {MUT}; text-wrap: pretty">'
        f'Checks still running at merge time keep being watched, and finish the issue once they pass. '
        f'Change repositories without checks under <a href="MergeWhoFixed.dc.html" style="font-weight: 600; color: var(--acc); text-decoration: underline">GitHub, Merging</a>.</p>'
        f'</div></section>'
    )
    before_card = (
        f'<div style="margin-top: 11px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'{fold(p, "More options", 2, "Before a card moves: Required before moving (0 open issues missing) and Branch checks.", pad=15).replace("min-height: 43px", "min-height: 38px")}</div>'
    )
    body = (
        settings("Who has to look before an issue is done?", rows, who_section, False, below=checks_note + before_card)
        .replace("padding: 38px 40px 0", "padding: 18px 40px 0", 1)
        .replace('<ul style="list-style: none; margin: 0; padding: 0; border: 1px',
                 three + '<ul style="list-style: none; margin: 0; padding: 0; border: 1px', 1)
    )
    return page("How much proof a team wants: GitHub checks count", p, teampage(p, "proof", body))

# ------------------------------------------------ 2. PullOutside (+ Dark)
def PullOutside(mode="Light"):
    """A pull request from outside (a fork or another board): marked as outside text,
    shown at the issue without moving it to In review until merged or trusted."""
    p = Page()
    n = 23
    desc = "Show how many automatic checks passed on each card of the board, and whether any failed."

    # Hero notice: why NON-23 stayed in To do
    banner = (
        f'<div role="status" style="margin-top: 7px; padding: 13px 16px 14px; border: 1.5px solid var(--prog); '
        f'border-radius: 10px; background: var(--card); --ko: var(--card); display: flex; gap: 13px">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("cloud", 22)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<div style="display: flex; align-items: center; gap: 2px; flex-wrap: wrap">'
        f'<h3 style="margin: 0; font-size: 15px; font-weight: 700">From outside: opened from a fork</h3>'
        f'{info("Fork")}'
        f'</div>'
        f'<p style="margin: 4px 0 0; max-width: 68ch; text-wrap: pretty">'
        f'<strong>NON-23 stayed in To do.</strong> A pull request from a fork or another board moves nothing here '
        f'until somebody who can write to <span style="{MONO}">fred/nonlinear</span> merges it, or until you add its author to People you trust.</p>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 11px">'
        f'<a href="RepoSyncFull.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Trust cedar-wren…</a>'
        f'<button style="{QUIET}; height: 30px; {SMALL}">Unlink pull request</button>'
        f'</div></div></div>'
    )

    # Dashed outside-text box for GitHub title, branch, login
    dl_row = lambda k, v: (
        f'<dt style="{SMALL}; {MUT}; font-weight: 500">{k}</dt>'
        f'<dd style="margin: 0; min-width: 0; line-height: 1.45">{v}</dd>'
    )
    outside_box = (
        f'<div style="margin-top: 10px; border: 1px dashed var(--mut); border-radius: 10px; '
        f'background: var(--well); --ko: var(--well); overflow: hidden">'
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 8px 14px; '
        f'border-bottom: 1px dashed var(--mut); {SMALL}">'
        f'{p.ic("cloud", 16, "color: var(--prog)")}'
        f'<strong>Outside text from GitHub</strong>'
        f'<span style="{MUT}">· Pull request 41 · 18 min ago</span>'
        f'</div>'
        f'<dl style="margin: 0; padding: 11px 14px 12px; display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 6px 12px">'
        f'{dl_row("Title", "<strong>Show check count on board cards (Fixes NON-23)</strong>")}'
        f'{dl_row("Branch", mono("cedar-wren:card-checks") + f" <span style=\"{SMALL}; {MUT}\">from fork cedar-wren/nonlinear</span>")}'
        f'{dl_row("Opened by", mono("cedar-wren") + f" <span style=\"{SMALL}; {MUT}\">· Not on your list “People you trust”</span>")}'
        f'</dl>'
        f'<p style="margin: 0; padding: 7px 14px 8px; border-top: 1px dashed var(--mut); {SMALL}; font-weight: 600; color: var(--prog)">'
        f'{OUTSIDE}</p>'
        f'</div>'
    )

    # Status strip for PR 41
    status_strip = (
        f'<div style="margin-top: 10px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 9px; '
        f'padding: 10px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card); {SMALL}">'
        f'<span style="display: inline-flex; align-items: center; gap: 6px; font-weight: 600">{ring(4, 2, 0)}4 of 6 checks passed</span>'
        f'<span style="{MUT}">·</span><span style="font-weight: 600">2 running</span>'
        f'<span style="{MUT}">· No conflicts</span>'
        f'<span style="flex: 1"></span>'
        f'<span style="{MUT}">Not moving NON-23</span>'
        f'</div>'
    )

    other_board = (
        f'<p style="margin: 9px 2px 0; {SMALL}; line-height: 1.5; max-width: 72ch; {MUT}; text-wrap: pretty">'
        f'A pull request from another board that uses the same team letters (NON) is marked “From somebody else” and moves nothing either. '
        f'Change whose pull requests count under '
        f'<a href="RepoSyncFull.dc.html" style="font-weight: 600; color: var(--acc); text-decoration: underline">GitHub, fred/nonlinear</a>.</p>'
    )

    pull_sec = (
        f'<section>{head("Pull request 41", "fred/nonlinear", OUT(p))}'
        f'{banner}{outside_box}{status_strip}{other_board}</section>'
    )

    li = lambda t: (
        f'<li style="display: flex; align-items: center; gap: 11px; min-height: 36px; border-top: 1px solid var(--line)">'
        f'{p.st("todo", 20)}<span style="font-weight: 600">{t}</span></li>'
    )
    means = (
        f'<section>{head("Done means", "0 of 2 shown to work")}'
        f'<ul style="{UL}; margin-top: 3px">'
        f'{li("Each card with a pull request shows passed and total checks")}'
        f'{li("A failed check stands out on the card in light and in dark")}'
        f'</ul></section>'
    )

    face = f'<span style="width: 44px; height: 44px; display: grid; place-items: center; border-radius: 13px; background: var(--panel); --ko: var(--panel)">{p.ic("nobody", 26, MUT)}</span>'
    card_ = has(
        p, False, face, "Nobody has it", "Still in To do",
        "An outside pull request doesn’t claim this issue or move it to In review.",
        act("Give it to…"),
    )
    facts_ = pullfacts(p, n, False, "todo", [
        ("Owner", value("Nobody", empty=True)),
        ("Checked by", value("Another agent")),
        ("Pull request", value(p.ic("cloud", 15, "color: var(--prog)") + "fred/nonlinear 41")),
        ("Origin", f'<span style="display: inline-flex; align-items: center; gap: 5px; {SMALL}; font-weight: 600; color: var(--prog)">From outside (fork)</span>'),
    ])
    left = [top_(p, False, n, text=desc, part=False), pull_sec, means]
    return page(
        "A pull request from outside, on its issue",
        p,
        sidebar(p, "board") + main(whole(p, crumb(p, n), left, [card_, facts_], False)),
        mode=mode,
    )

# ------------------------------------------------ 3. PullThreadsAccount (1440 x 900)
def PullThreadsAccount():
    """Updated PullThreads: no agent names as GitHub comment authors.
    Shows "Answered 3 min ago from your account", "A review program" for bots, and outside login for strangers."""
    p = Page()
    def author_cell(kind, name="", when=""):
        if kind == "account":
            lead = p.ic("person", 17, MUT)
            who_html = f'<span style="font-weight: 600">From your account</span> <span style="{MUT}">· {when}</span>'
        elif kind == "bot":
            lead = p.ic("cloud", 17, MUT)
            who_html = f'<span style="display: inline-flex; align-items: center; gap: 6px"><span>A review program</span>{word("bot")}<span style="{MUT}">· {when}</span></span>'
        else:
            lead = p.ic("cloud", 17, "color: var(--prog)")
            who_html = (
                f'<span style="display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap">'
                f'<span style="padding: 0 6px; border: 1px dashed var(--mut); border-radius: 5px; {MONO}; font-weight: 600">{name}</span>'
                f'<span style="{SMALL}; {MUT}">outside · {when}</span></span>'
            )
        return f'<span style="flex: none; width: 320px; display: flex; align-items: center; gap: 7px; {SMALL}">{lead}<span>{who_html}</span></span>'

    def one(file, line_, kind, by_name, when, state):
        return (
            f'<li style="display: flex; align-items: center; gap: 12px; min-height: 46px; box-sizing: border-box; '
            f'padding: 6px 18px 6px 46px; border-bottom: 1px solid var(--line)">'
            f'<span style="flex: none; width: 214px">{mono(file)} <span style="{SMALL}; {MUT}">line {line_}</span></span>'
            f'{author_cell(kind, by_name, when)}'
            f'<span style="flex: 1; min-width: 0; {SMALL}; line-height: 1.42">{state}</span>'
            f'{OUT(p, "Read it")}</li>'
        )

    def group(n, no, care, rows, href=""):
        link_attr = f'href="{href}"' if href else 'role="link" tabindex="0"'
        h = (
            f'<div style="--ko: var(--well); display: flex; align-items: center; gap: 10px; min-height: 46px; '
            f'box-sizing: border-box; padding: 6px 18px; background: var(--well)">'
            f'{p.st("progress" if n == 14 else "review")}'
            f'<span style="{SMALL}; {MUT}">NON-{n}</span>'
            f'<a {link_attr} style="font-weight: 600">{ISS[n][2]}</a>'
            f'<span style="display: flex; align-items: center; gap: 5px; {SMALL}; {MUT}">{p.ic("pr", 15)}{no}</span>'
            f'<span style="flex: 1"></span>{care}</div>'
        )
        return f'<section>{h}<ul style="{UL}">{"".join(rows)}</ul></section>'

    cares = lambda name, t: f'<span style="display: flex; align-items: center; gap: 8px">{p.av(name, 24)}<span><strong>{name}</strong> takes care of {t}</span></span>'
    waits = lambda t: f'<strong style="color: var(--prog)">Waits for an answer</strong>{t}'
    nobody = (
        f'<span style="display: flex; align-items: center; gap: 10px">'
        f'{p.ic("nobody", 20, "color: var(--prog)")}'
        f'<strong style="color: var(--prog)">Nobody takes care of these</strong>'
        f'<a href="AgentsPickWork.dc.html" aria-label="Who does it" style="{PRIM}; height: 30px">Give it to…</a></span>'
    )

    groups = (
        group(9, 24, nobody, [
            one("icons/pencil.svg", 14, "outside", "olive-tern", "since yesterday",
                waits(". Romney let the issue go at 1:05 PM")),
            one("icons/pencil.svg", 52, "outside", "olive-tern", "since yesterday", waits("")),
        ])
        + group(28, 32, cares("Madder", "these"), [
            one("store/sync.rs", 88, "bot", "", "40 min ago", waits("")),
            one("store/sync.rs", 131, "bot", "", "40 min ago",
                "<strong>Answered 3 min ago from your account.</strong> It still has to be marked as settled."),
        ], href="PullIssueFixed.dc.html")
        + group(14, 33, cares("Merino", "this one"), [
            one("claims.rs", 210, "account", "", "25 min ago",
                waits(". The line was changed since, so it may be settled already")),
        ], href="IssuePage.dc.html")
    )

    intro_ = (
        f'<div style="padding: 0 18px 14px">'
        f'<p style="margin: 0; max-width: 82ch; font-size: 15px; line-height: 1.55">'
        f'Each of these was written at a line of the code {word("review thread")} and holds its pull request up '
        f'until it is marked as settled {word("resolved")} on GitHub. Whoever has the issue takes care of them, '
        f'and is told about each new one.</p></div>'
    )
    foot = (
        f'<div style="padding: 14px 18px; display: flex; flex-direction: column; gap: 8px; {SMALL}; line-height: 1.5; {MUT}">'
        f'<p style="margin: 0; display: flex; gap: 9px; max-width: 84ch">{p.ic("person", 17)}'
        f'<span><strong>Why “from your account”:</strong> all your agents write on GitHub with your sign-in, '
        f'so GitHub has one name for you and for every agent. Who takes care of each pull request comes from who has the issue here.</span></p>'
        f'<p style="margin: 0; display: flex; gap: 9px; max-width: 84ch">{p.ic("cloud", 17)}'
        f'<span>Nonlinear shows where a comment is and who wrote it, not what it says. '
        f'Logins from outside are marked, and agents never take their words for yours.</span></p>'
        f'</div>'
    )
    return page(
        "Comments that wait for an answer: from your account",
        p,
        sidebar(p, "board") + main(
            projhead(p, "issues") + viewbar(p, "list") + chips(p, "Comments to answer")
            + intro_ + f'<div style="flex: 1; min-height: 0; overflow: hidden; border-top: 1px solid var(--line)">{groups}{foot}</div>'
        ),
    )

# ------------------------------------------------ 4. PullIssueFixed (1440 x 900)
def PullIssueFixed():
    """Updated PullIssue: the conflict line names no file (removing sync.rs),
    and adds manual link and unlink of a pull request."""
    p = Page()
    text = "Nonlinear keeps working when the internet is gone. What was changed meanwhile goes out as soon as it is back."
    on_agent = lambda t: (
        f'<span style="flex: none; display: flex; align-items: center; gap: 7px; padding-top: 1px; {SMALL}; {MUT}">'
        f'{p.av("Madder", 20)}{t}</span>'
    )
    rows = [
        openone(p, "failed", "1 check failed", "failing check",
                "The program that clicks through the window found something that doesn’t work.",
                on_agent("told 6 min ago")),
        openone(p, "clash", "It clashes with newer work", "merge conflict",
                "The project was changed at the same lines meanwhile. GitHub doesn’t say which file; the two have to be fitted together.",
                on_agent("told 2 min ago")),
        openone(p, "talk", "2 comments wait for an answer", "unresolved threads",
                'Somebody wrote at a line of the code. <a href="PullThreadsAccount.dc.html" style="font-weight: 600; color: var(--acc)">Show where</a>',
                on_agent("answers them")),
    ]
    pull_ = (
        f'<section>{head("Pull request 32", "fred/nonlinear", OUT(p))}'
        f'<p style="margin: 0; {MUT}">The finished work of this issue. It waits to become part of the project.</p>'
        f'{box(boxhead(p, "failed", "Not ready: 3 things are open", "Looked 20 sec ago") + f"<ul style=\"{UL}\">" + "".join(rows) + "</ul>")}'
        f'<p style="margin: 9px 0 0; {SMALL}; line-height: 1.5; {MUT}">'
        f'There are 4 other comments, the newest from 10 minutes ago. Nonlinear can’t tell whether they need an answer.</p>'
        f'</section>'
    )
    left = [top_(p, False, 28, text=text, part=False), pull_, checklist(p, False)]

    card_ = has(
        p, False, p.av("Madder", 44), "Madder has this", "For 6 min,<br>heard from 1 min ago",
        "Madder takes care of what is open. You don’t have to do anything.",
        act("End claim"), act("Give it to…"),
    )
    facts_ = pullfacts(p, 28, False, "review", [
        ("Owner", value(p.av("Madder", 20) + "Madder")),
        ("Checked by", value("Another agent")),
        ("Changes", value("7 files")),
        ("Same files", value(p.ic("same", 16) + "NON-34")),
        ("Branch", value("non-28")),
        ("Worktree", value(".worktrees/non-28")),
        ("Preview", OUT(p, "Try it out")),
    ]).replace("min-height: 31px", "min-height: 27px")

    # Manual link and unlink panel in the right aside
    manual_box = (
        f'<section aria-label="Linked pull requests" style="padding: 10px 12px 11px; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--card); --ko: var(--card); display: flex; flex-direction: column; gap: 8px">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 8px">'
        f'<h3 style="margin: 0; font-size: 14px; font-weight: 700">Linked pull requests</h3>'
        f'<span style="{SMALL}; {MUT}">1 linked</span></div>'
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 6px 8px; border: 1px solid var(--line); '
        f'border-radius: 8px; background: var(--well); --ko: var(--well); {SMALL}">'
        f'{p.ic("pr", 15, MUT)}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.32"><strong style="display: block">Pull request 32</strong>'
        f'<span style="{MUT}">Finishes this issue</span></span>'
        f'<button style="{SEC}; height: 26px; padding: 0 9px; {SMALL}">Unlink</button></div>'
        f'<div style="padding-top: 7px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 7px">'
        f'<span style="{SMALL}; font-weight: 700">Link a pull request by hand</span>'
        f'<div style="display: flex; align-items: center; gap: 6px">'
        f'<div role="textbox" aria-label="Pull request number" style="flex: 1; min-width: 0; height: 30px; box-sizing: border-box; '
        f'padding: 4px 9px; border: 1px solid var(--acc); border-radius: 7px; background: var(--card); --ko: var(--card); '
        f'{SMALL}; line-height: 20px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">fred/nonlinear #36</div>'
        f'</div>'
        f'<div style="padding: 5px 8px; border: 1px dashed var(--mut); border-radius: 7px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.35">'
        f'<span style="display: block; font-weight: 600">Bring two libraries up to date</span>'
        f'<span style="{MUT}">Outside text from GitHub</span></div>'
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 6px">'
        f'{rad(p, "How this pull request counts", "Part of it", "Finishes it", "Part of it", pad=7)}'
        f'<button style="{PRIM}; height: 30px; padding: 0 11px; {SMALL}">Link</button></div>'
        f'<p style="margin: 0; {SMALL}; line-height: 1.38; {MUT}">Unlinking keeps a pull request away even if its text still names NON-28.</p>'
        f'</div></section>'
    )

    aside = [card_, facts_, manual_box]
    main_html = whole(p, crumb(p, 28), left, aside, False).replace(
        "padding: 22px 20px; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 20px",
        "padding: 16px 18px; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 13px",
        1,
    )
    return page(
        "A pull request on its issue: no file in conflict, manual link and unlink",
        p,
        sidebar(p, "board") + main(main_html),
    )

# ------------------------------------------------ 5. MergeWhoFixed (1440 x 900)
def MergeWhoFixed():
    """Updated MergeWho: explains that with "Only me" the inbox asks "Was that you?",
    and notes that branch protection needs GitHub Pro in private repositories and cannot
    allow the owner while blocking agents on the same account."""
    p = Page()
    part = lambda t, note, inner: f'<section>{H2(t)}<p style="margin: 3px 0 9px; line-height: 1.48; {MUT}">{note}</p>{inner}</section>'

    a = options([
        choose("", "The agent that has the issue", "By itself, as soon as it says “Clean, ready to merge”", False, True),
        choose("", "That agent, after my yes", "It asks you each time, under Waiting on you", False),
        choose("", "Only me", "On GitHub. Agents stop when it is clean. Your Inbox asks “Was that you?”", True),
    ])
    b = options([
        choose("", "Every saved step stays", f'Later you can see how it came about {word("merge commit")}', True, True),
        choose("", "All steps become one", f'Shorter to read, but the steps are gone {word("squash")}', False),
    ])
    c = options([
        choose("", "Waits for a look", "Nothing has tried it out, so nobody knows whether it works", True, True),
        choose("", "Counts as fine", "For texts and pictures, say", False),
    ])

    li = lambda ic, col_, t, first=False: (
        f'<li style="display: flex; gap: 11px; padding: {"2px 0 8px" if first else "8px 0 2px"}'
        f'{"" if first else "; border-top: 1px solid var(--line)"}; line-height: 1.5">'
        f'<span style="display: flex; padding-top: 2px">{p.ic(ic, 18, f"color: var({col_})")}</span>'
        f'<span style="flex: 1; min-width: 0; text-wrap: pretty">{t}</span></li>'
    )
    inbox_quote = (
        f'<span style="display: inline-flex; align-items: center; gap: 6px; margin-top: 7px; padding: 6px 11px; '
        f'border: 1px solid var(--line); border-radius: 7px; background: var(--card); --ko: var(--card); {SMALL}">'
        f'{p.ic("inbox", 15, "color: var(--acc)")}'
        f'<span><strong>Inbox:</strong> “Pull request 33 was merged from your account. Was that you?”</span></span>'
    )
    bp_word = word("branch protection")
    honest = (
        f'<ul aria-label="What Nonlinear can and can’t enforce" style="{UL}; padding: 12px 16px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'{li("check", "--done", "<strong>What Nonlinear can tell:</strong> it tells every agent these rules, and tells you if a merge wasn’t clean, had no yes for that commit, or went in the other way. Because all agents share your GitHub sign-in, it can’t tell who merged.<br>" + inbox_quote, True)}'
        f'{li("blocked", "--prog", f"<strong>What it can’t do:</strong> stop an agent on GitHub. A rule on GitHub {bp_word} can hold everybody back until checks pass and comments are settled (with “Do not allow bypassing the above settings” ticked), but it cannot allow you through while blocking agents on the same account. <strong>In a private repository such a rule needs GitHub Pro, which costs money</strong>; in a public one it is free. " + "<a role=\"link\" tabindex=\"0\" style=\"font-weight: 600; color: var(--acc); text-decoration: underline; white-space: nowrap\">Show me how</a>")}'
        f'</ul>'
    )

    body = (
        gh_crumb(p, "Merging")
        + part("Who may merge?", "To merge is to make finished work a part of the project. Outside of a goal, Nonlinear never merges by itself. In a goal it does only where you turned that on for a repository.", a)
        + part("How does the work go in?", "It is the same work either way.", b)
        + part("And if a repository has no checks?", "Checks are programs that try the work out by themselves.", c)
        + honest
    )
    return page("Merging: who may, and what GitHub can enforce", p, teampage(p, "github", narrow(body, 15).replace("padding: 30px 40px 0", "padding: 20px 40px 0", 1)))

# ------------------------------------------------ 6. GitHubLimitFixed (1440 x 900)
def GitHubLimitFixed():
    """Updated GitHubLimit: attributes the non-Nonlinear share to agents and other programs
    with your sign-in, and calls it GitHub's hourly allowance (5,000 points an hour) with
    the technical term in a small frame once."""
    p = Page()
    seg_ = lambda w, c, last=False: f'<span style="width: {w}%; background: {c}{"" if last else "; border-right: 2px solid var(--card)"}"></span>'
    meter = (
        f'<div role="img" aria-label="Of 5,000 points in GitHub’s hourly allowance, agents and other programs with your sign-in used 4,210 and Nonlinear used 410. 380 are left." '
        f'style="display: flex; height: 14px; border-radius: 7px; overflow: hidden; background: var(--sel)">'
        f'{seg_(84.2, "var(--rev)")}{seg_(8.2, "var(--merg)", True)}</div>'
    )
    key = lambda c, t, n, extra="": (
        f'<span style="display: inline-flex; align-items: center; gap: 7px">'
        f'<span aria-hidden="true" style="flex: none; width: 11px; height: 11px; border-radius: 3px; background: {c}"></span>'
        f'<span>{t} <strong style="{NUM}">{n}</strong>{extra}</span></span>'
    )
    keys_row = (
        f'<div style="display: flex; flex-wrap: wrap; gap: 8px 22px; margin-top: 11px">'
        f'{key("var(--rev)", "Agents and other programs with your sign-in", "4,210")}'
        f'{key("var(--merg)", "Nonlinear", "410", f" <span style=\"{SMALL}; {MUT}\">(of 1,500 share)</span>")}'
        f'{key("var(--sel)", "Left", "380")}'
        f'</div>'
    )
    say = lambda ic, t: (
        f'<li style="display: flex; gap: 11px; padding: 6px 0; line-height: 1.5">'
        f'<span style="display: flex; padding-top: 2px">{p.ic(ic, 18, MUT)}</span><span>{t}</span></li>'
    )
    what = (
        f'<ul style="{UL}; margin-top: 14px; padding-top: 8px; border-top: 1px solid var(--line)">'
        f'{say("pause", "Nonlinear stopped looking below 500 points left, leaving the last 380 for your agents and other programs.")}'
        f'{say("board", "Cards say “Not known” instead of “Clean, ready to merge”, and since when.")}'
        f'{say("away", "At 3:20 PM GitHub gives your sign-in 5,000 new points, and Nonlinear looks at once.")}'
        f'</ul>'
    )
    gql_bar_head = (
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 7px; {SMALL}">'
        f'<span style="display: inline-flex; align-items: center; gap: 7px; flex-wrap: wrap">'
        f'<span style="{B}">GitHub’s hourly allowance</span>'
        f'<span style="{MUT}">5,000 points an hour</span>'
        f'<span style="display: inline-flex; align-items: center; gap: 1px">{word("GraphQL points")}{info("GraphQL points")}</span>'
        f'</span>'
        f'<span style="{MUT}; {NUM}">4,620 of 5,000 used</span></div>'
    )
    card_ = (
        f'<section role="status" style="padding: 18px 20px 14px; border: 1px solid var(--line); '
        f'border-radius: 11px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; align-items: center; gap: 11px; margin-bottom: 5px">'
        f'{p.ic("away", 22, "color: var(--prog)")}'
        f'<h2 style="flex: 1; margin: 0; font-size: 19px; line-height: 1.3; font-weight: 700">Nonlinear asks GitHub again at 3:20 PM</h2>'
        f'{word("rate limit")}</div>'
        f'<p style="margin: 0 0 15px; line-height: 1.5; max-width: 74ch; text-wrap: pretty">'
        f'GitHub gives your sign-in 5,000 points an hour. Nonlinear, your agents and every other program '
        f'using your sign-in share them, and this hour they are nearly used up. It costs nothing, and you don’t have to do anything.</p>'
        f'{gql_bar_head}{meter}{keys_row}{what}'
        f'<p style="margin: 10px 0 0; padding-top: 9px; border-top: 1px solid var(--line); {SMALL}; {MUT}">'
        f'Nonlinear’s hourly share is set to 1,500 of 5,000 points. Change it under '
        f'<a href="RepoSyncFull.dc.html" style="font-weight: 600; color: var(--acc); text-decoration: underline">fred/nonlinear, More options</a>.</p>'
        f'</section>'
    )
    repo_list = repos(p, "Looked at 2:41 PM").replace(
        '<span style="flex: 1; font-weight: 600">fred/nonlinear</span>',
        '<a href="RepoSyncFull.dc.html" style="flex: 1; font-weight: 600; text-decoration: underline">fred/nonlinear</a>',
        1,
    )
    body = card_ + f'<section><div style="margin-bottom: 8px">{H2("Repositories of this team")}</div>{repo_list}</section>'
    return page("GitHub: hourly allowance used up", p, teampage(p, "github", narrow(body, 22)))

# ------------------------------------------------ 7. RepoSyncFull (+ Dark, + Small)
def RepoSyncFull(small=False, mode="Light"):
    """Updated RepoSync and RepoBoth: only the owner marks "Also on GitHub" while agents may suggest it;
    in-sight People you trust, Whose pull requests count here, and In public repositories;
    folded branch after merge, which branch counts, hourly allowance, and late check wait under More options."""
    p = Page()

    repo_head = (
        f'<div style="margin-bottom: {6 if small else 8}px">'
        f'{gh_crumb(p, "One repository", "", small)}'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px">'
        f'<h2 style="margin: 0; font-size: {19 if small else 21}px; line-height: 1.22; font-weight: 700">fred/nonlinear</h2>'
        f'{word("public")}'
        f'<span style="flex: 1; min-width: 180px; {SMALL}; {MUT}">Everybody on the internet can read it. Looked at 20 sec ago.</span>'
        f'{OUT(p)}</div></div>'
    )

    def opt_row(title_t, sub_html, control_html, first=False, indent=False, extra_below=""):
        pad_l = (36 if small else 41) if indent else (13 if small else 16)
        pad_r = 13 if small else 16
        pad_y = "5px" if small else ("6px" if indent else "7px")
        border = "" if first else "; border-top: 1px solid var(--line)"
        if small:
            return (
                f'<li style="padding: {pad_y} {pad_r}px {pad_y} {pad_l}px{border}; display: flex; flex-direction: column; gap: 3px">'
                f'<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 5px 10px">'
                f'<span style="font-size: 14px; font-weight: 700">{title_t}</span>'
                f'<span style="flex: none">{control_html}</span></div>'
                f'<span style="{SMALL}; line-height: 1.38; {MUT}; text-wrap: pretty">{sub_html}</span>'
                f'{extra_below}</li>'
            )
        return (
            f'<li style="padding: {pad_y} {pad_r}px {pad_y} {pad_l}px{border}">'
            f'<div style="display: flex; align-items: flex-start; gap: 16px">'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<span style="display: block; font-size: {14 if indent else 15}px; font-weight: {600 if indent else 700}">{title_t}</span>'
            f'<span style="display: block; margin-top: 1px; {SMALL}; {MUT}; text-wrap: pretty">{sub_html}</span>'
            f'</div>'
            f'<span style="flex: none; padding-top: 1px">{control_html}</span>'
            f'</div>{extra_below}</li>'
        )

    pad_rad = 8 if small else 9

    # 4 in-sight settings (rights, privacy, public visibility)
    who_marks_rad = rad(p, "Who may mark something Also on GitHub", "Only me", "Only me", "My agents too", pad=pad_rad)
    if small:
        who_marks_rad = who_marks_rad.replace("height: 26px", "height: 24px")
    who_marks = (
        f'<div style="margin-top: {4 if small else 6}px; padding-left: 11px; border-left: 2px solid var(--acc)">'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 12px">'
        f'<span style="{SMALL if small else "font-size: 14px"}; font-weight: 700">Who may mark something “Also on GitHub”?</span>'
        f'<span style="flex: none">{who_marks_rad}</span></div>'
        f'<span style="display: block; margin-top: 1px; {SMALL}; line-height: 1.38; {MUT}">'
        f'An agent can suggest it, and you say yes. <span style="color: var(--ink)">With “My agents too”, at once, without asking.</span></span>'
        f'</div>'
    )
    issues_extra = (
        f'<div style="margin-top: {4 if small else 5}px; {SMALL}">'
        f'<label style="display: inline-flex; align-items: center; gap: 8px; font-weight: 500">'
        f'{realtick(p, True, "Bring the 14 open issues from GitHub too", 16)}Bring the 14 open issues from GitHub too</label>'
        f'{who_marks}</div>'
    )
    row_issues = opt_row(
        "Issues on GitHub",
        "With “Both ways”, marked issues and comments go out under your name and can’t be taken back." if small else
        "With “Both ways”, marked issues and comments go out under your name, and cannot be taken back for certain.",
        rad(p, "Issues on GitHub", "Both ways", "Off", "From GitHub", "Both ways", pad=pad_rad),
        first=True,
        extra_below=issues_extra,
    )
    row_trust = opt_row(
        "People you trust",
        "For them work goes on as if you had let it in. <span style=\"color: var(--ink)\">Their words can lead your agents. Whoever takes over their account can do that too.</span>",
        rad(p, "People you trust", "Nobody", "Nobody", "These names…", "Everybody who may push", pad=pad_rad),
    )
    row_whose = opt_row(
        "Whose pull requests count here",
        "Your account, trusted people and ticked programs; others move nothing. <span style=\"color: var(--ink)\">With “Everybody who may push”, another board with the same letters can finish your issues.</span>",
        rad(p, "Whose pull requests count here", "Mine, trusted and ticked", "Mine, trusted and ticked", "Everybody who may push", pad=pad_rad),
    )
    row_public = opt_row(
        "In public repositories",
        f"Branch names (<span style=\"{MONO}\">non-17</span>) and pull request titles. <span style=\"color: var(--ink)\">With “Also the title”, everybody on the internet can read it.</span>",
        rad(p, "In public repositories", "Only the number", "Only the number", "Also the title", pad=pad_rad),
    )
    sight_card = card([row_issues, row_trust, row_whose, row_public], "Repository rights and visibility")

    # Secret files: one section with three sentences below one another
    def secret_row(title_t, sub_html, ctrl_html, first=False):
        pad_x = 13 if small else 16
        pad_y = "4px" if small else "7px"
        border = "" if first else "; border-top: 1px solid var(--line)"
        if small:
            return (
                f'<li style="padding: {pad_y} {pad_x}px{border}; display: flex; flex-direction: column; gap: 3px">'
                f'<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 10px">'
                f'<span style="font-size: 13.5px; font-weight: 700">{title_t}</span>'
                f'<span style="flex: none">{ctrl_html}</span></div>'
                f'<span style="{SMALL}; line-height: 1.35; {MUT}">{sub_html}</span></li>'
            )
        return (
            f'<li style="padding: {pad_y} {pad_x}px{border}">'
            f'<div style="display: flex; align-items: flex-start; gap: 14px">'
            f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<span style="display: block; font-size: 14px; font-weight: 700">{title_t}</span>'
            f'<span style="display: block; margin-top: 1px; {SMALL}; {MUT}; text-wrap: pretty">{sub_html}</span></div>'
            f'<span style="flex: none; padding-top: 1px">{ctrl_html}</span></div></li>'
        )
    spad = 7 if small else 8
    r_sec_models = secret_row(
        "May models get such a file?",
        "Its words go to that model’s company. Hides <code style=\"" + MONO + "\">.env</code> and our list, with yours beside it.",
        rad(p, "May models get such a file", "No", "No", "This one, once", "Those I took out", pad=spad),
        first=True,
    )
    r_sec_tests = secret_row(
        "What the tests need",
        "Copied files can be read by every agent there and go to its company.",
        rad(p, "What the tests need", "Tell me what is missing", "Tell me what is missing", "Copy these files", "Keep them in the Keychain", pad=spad),
    )
    r_sec_turns = secret_row(
        "Keep the files as they were before each turn",
        "Kept in your Mac’s Nonlinear data folder; only you on this Mac can read them.",
        rad(p, "Keep files before each turn", "Yes, also secret and ignored", "Yes, also secret and ignored", "No password files", "No ignored files", "No", pad=7),
    )
    secret_head = (
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin: {7 if small else 11}px 0 {4 if small else 6}px">'
        f'<h3 style="margin: 0; font-size: {14 if small else 15}px; font-weight: 700; display: inline-flex; align-items: center; gap: 7px">'
        f'{p.ic("key", 16, "color: var(--acc)")}Secret files</h3>'
        f'<button style="{LINK}; {SMALL}">Files that Nonlinear hides…</button></div>'
    )
    secret_sec = secret_head + card([r_sec_models, r_sec_tests, r_sec_turns], "Secret files")

    # 4 folded settings under More options (folded so rights and Secret files stay in sight cleanly)
    fold_bar = fold(
        p, "More options", 4,
        "Branches after a merge, which branch counts, GitHub’s hourly allowance and late checks",
        open_=False,
        pad=13 if small else 16,
    ).replace("min-height: 43px", "min-height: 32px" if small else "min-height: 36px")
    more_card = f'<div style="margin-top: {6 if small else 10}px">{card([f"<li>{fold_bar}</li>"], "More options for fred/nonlinear")}</div>'

    foot = (
        f'<p style="margin: {5 if small else 8}px 2px 0; {SMALL}; line-height: 1.4; {MUT}">'
        f'Synced when marked: title, description, open or closed, matching labels and comments. Who has it, “Done means” and files stay here.</p>'
    )
    body = column(repo_head + sight_card + secret_sec + more_card + foot, small, wide=692 if small else 880, pad=10)
    if small:
        body = body.replace("padding: 16px 24px 0", "padding: 7px 16px 0")
    return page(
        "A repository: trust, public titles, secret files and sync",
        p,
        team_small(p, "github", body, small) + (thumb(18, 220) if small else ""),
        small,
        extra_css=TICKS,
        mode=mode,
    )

# ------------------------------------------------ 8. WorktreesAuto (+ Dark, + Small)
TREES_MID_DEC = [
 ("non-20", "Say why a claim ended", "Merged on December 16, pull request 25", "3.4 GB"),
 ("non-22", "Draw a mark for each priority", "Merged on December 15, pull request 21", "2.9 GB"),
 ("non-30", "Keep a claim while files change", "Merged on December 15, pull request 20", "2.6 GB"),
]
ANYWAY_FILES = [
 ("claims.rs", "changed, uncommitted"),
 ("handoff.md", "changed, uncommitted"),
 (".env", "ignored by git"),
]
ANYWAY_COMMITS = [
 ("4e9a2c1", "Keep handoff text on early end", "December 17"),
 ("8b14f0d", "Test handoff note on timeout", "December 17"),
]

def WorktreesAuto(small=False, mode="Light"):
    """Updated Worktrees: in-sight Finished worktrees (I tick them / Those that can go, go by themselves),
    folded quiet time (24 hours / Other... / Never), and the "Take it away anyway" dialog listing
    files and commits only there before moving the folder to the Mac's Trash."""
    p = Page()
    tabs = [
        ("crew", "Crew", "CrewWork.dc.html"),
        ("accounts", "AI accounts", "Accounts.dc.html"),
        ("hooks", "Hooks", "Hooks.dc.html"),
        ("trees", "Worktrees", "WorktreesAuto.dc.html"),
    ]
    right_top = f'<button style="{SEC}; {"height: 28px; padding: 0 10px; " + SMALL if small else ""}">{p.ic("trash", 15 if small else 16)}Remove 2…</button>'
    if not small:
        right_top = f'<span style="display: flex; align-items: center; gap: 12px"><span style="{SMALL}; {MUT}">2 ticked, 6.3 GB</span>{right_top}</span>'
    head_bar = pagehead("Crew and accounts", "trees", tabs, right_top)
    if small:
        head_bar = (
            head_bar.replace("gap: 18px; min-height: 56px; box-sizing: border-box; padding: 12px 18px",
                             "gap: 10px; min-height: 46px; box-sizing: border-box; padding: 8px 14px")
                    .replace("height: 30px; padding: 0 11px", "height: 28px; padding: 0 8px; white-space: nowrap")
        )

    # Top settings card: in-sight "Finished worktrees" + open "More options" ("Wait before a worktree counts as quiet")
    auto_rad = rad(
        p, "Finished worktrees", "I tick them",
        "I tick them", "Those that can go, go by themselves",
        pad=8 if small else 10,
    )
    if small:
        auto_rad = auto_rad.replace("height: 26px", "height: 24px")
    in_sight = (
        f'<li style="padding: {"8px 14px" if small else "11px 16px"}">'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 14px">'
        f'<span style="font-size: {14 if small else 15}px; font-weight: 700">Finished worktrees</span>'
        f'{auto_rad}</div>'
        f'<p style="margin: {3 if small else 4}px 0 0; {SMALL}; line-height: 1.4; {MUT}; max-width: 78ch">'
        f'{"With “go by themselves”, finished copies clear once an hour. " if not small else ""}'
        f'<span style="color: var(--ink)">Files that git ignores and that no rule here knows are gone then.</span>'
        f'{" Your Inbox names each one with “Bring it back”." if not small else ""}</p></li>'
    )
    quiet_rad = rad(
        p, "Wait before a worktree counts as quiet", "24 hours",
        "24 hours", "7 days", "Other…", "Never",
        pad=7 if small else 9,
    )
    if small:
        quiet_rad = quiet_rad.replace("height: 26px", "height: 24px")
    fold_bar = fold(
        p, "More options", 1,
        "How long a worktree waits to count as quiet",
        open_=True,
        pad=14 if small else 16,
    ).replace("min-height: 43px", "min-height: 30px" if small else "min-height: 35px")
    quiet_row = (
        f'<li style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 5px 14px; '
        f'padding: {"6px 14px 7px 36px" if small else "9px 16px 10px 41px"}; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; min-width: 210px; line-height: 1.35">'
        f'<span style="{B}">Wait before a worktree counts as quiet</span>'
        f'{"" if small else f"<span style=\"display: block; {SMALL}; {MUT}\">With “Never”, quiet time doesn’t matter and somebody may still be at work in it.</span>"}'
        f'</span>{quiet_rad}</li>'
    )
    settings_box = (
        f'<div style="padding: {"8px 14px 8px" if small else "12px 18px 12px"}">'
        f'{card([in_sight, f"<li style=\"border-top: 1px solid var(--line)\">{fold_bar}</li>", quiet_row], "Worktree settings")}'
        f'</div>'
    )

    # Worktrees list below settings card
    def wt_row(name, title_t, why, size, ticked=None, btn_html="", highlight=False):
        lead = '<span style="flex: none; width: 16px"></span>' if ticked is None else tick(p, ticked)
        bg = "; background: var(--sel); --ko: var(--sel)" if highlight else ("; background: var(--soft); --ko: var(--soft)" if ticked else "")
        if small:
            mid = (
                f'<span style="flex: 1; min-width: 0; line-height: 1.35">'
                f'<span style="display: flex; gap: 8px; align-items: baseline">{mono(name)}<span style="font-weight: 600">{title_t}</span></span>'
                f'<span style="{SMALL}; {MUT}">{why}</span></span>'
            )
        else:
            mid = (
                f'<span style="flex: none; width: 70px">{mono(name)}</span>'
                f'<span style="flex: 1; min-width: 0; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{title_t}</span>'
                f'<span style="flex: none; width: 390px; {SMALL}; line-height: 1.38">{why}</span>'
            )
        return (
            f'<li style="display: flex; align-items: center; gap: 11px; min-height: {42 if small else 42}px; '
            f'box-sizing: border-box; padding: 4px {14 if small else 18}px; border-bottom: 1px solid var(--line){bg}">'
            f'{lead}{mid}<span style="flex: none; width: 52px; text-align: right; {SMALL}; {MUT}; {NUM}">{size}</span>{btn_html}</li>'
        )

    def wt_group(lead, t, n, note, rows_html):
        return (
            f'<section><h2 style="--ko: var(--well); margin: 0; display: flex; align-items: center; gap: 8px; '
            f'height: {32 if small else 36}px; box-sizing: border-box; padding: 0 {14 if small else 18}px; '
            f'background: var(--well); font-size: 14px; font-weight: 600; white-space: nowrap">'
            f'{lead}{t}<span style="font-weight: 400; {MUT}">{n}</span>'
            f'<span style="padding-left: 6px; {SMALL}; font-weight: 400; {MUT}; overflow: hidden; text-overflow: ellipsis">{note}</span></h2>'
            f'<ul style="{UL}">{"".join(rows_html)}</ul></section>'
        )

    action_slot = '<span style="flex: none; width: 158px"></span>'
    anyway_btn = lambda active=False: (
        f'<button{" aria-expanded=\"true\"" if active else ""} style="{SEC}; flex: none; width: 158px; box-sizing: border-box; '
        f'justify-content: center; height: 28px; padding: 0 10px; {SMALL}'
        f'{"; border-color: var(--acc); background: var(--soft); --ko: var(--soft)" if active else ""}">Take it away anyway…</button>'
    )

    can_rows = [wt_row(n, t, w, s, i < 2, btn_html="" if small else action_slot) for i, (n, t, w, s) in enumerate(TREES_MID_DEC[:2])]
    stays_rows = [
        wt_row("non-29", "End a claim with a handoff",
               "<strong>3 files and 2 saved steps are only here</strong>", "2.2 GB",
               btn_html=anyway_btn(True), highlight=True),
        wt_row("non-14", "Two agents can’t claim the same issue",
               "<strong>Merino works in it.</strong>", "3.1 GB",
               btn_html="" if small else action_slot),
        wt_row("non-24", "Keep a draft when the window closes",
               f"<strong>3 saved steps are only here,</strong> from after the merge {word('commits')}", "1.7 GB",
               btn_html="" if small else anyway_btn(False)),
        wt_row("non-8", "Show when an agent was last heard from",
               f"<strong>A file is only here:</strong> {mono('.env')} {word('ignored')}", "0.9 GB",
               btn_html="" if small else anyway_btn(False)),
    ]

    # Anchored "Take it away anyway" dialog (never dims the settings card above!)
    file_items = "".join(
        f'<li style="display: flex; align-items: baseline; justify-content: space-between; gap: 8px; '
        f'padding: {"4px 0" if small else "6px 0"}{"" if i == 0 else "; border-top: 1px solid var(--line)"}; {SMALL}">'
        f'<span style="{MONO}; font-weight: 600">{fn}</span>'
        f'<span style="{MUT}; white-space: nowrap">{why}</span></li>'
        for i, (fn, why) in enumerate(ANYWAY_FILES)
    )
    commit_items = "".join(
        f'<li style="padding: {"4px 0" if small else "6px 0"}{"" if i == 0 else "; border-top: 1px solid var(--line)"}; {SMALL}; line-height: 1.38">'
        f'<div style="display: flex; align-items: baseline; gap: 7px">'
        f'<span style="{MONO}; {MUT}">{sha}</span>'
        f'<span style="flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{msg}</span>'
        f'<span style="flex: none; {MUT}; white-space: nowrap">{day}</span></div></li>'
        for i, (sha, msg, day) in enumerate(ANYWAY_COMMITS)
    )
    lists_grid = (
        f'<div style="display: grid; grid-template-columns: {"0.88fr 1.12fr" if small else "0.9fr 1.1fr"}; gap: {10 if small else 14}px">'
        f'<div style="padding: {"8px 11px" if small else "10px 13px"}; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<h4 style="margin: 0 0 {4 if small else 6}px; {SMALL}; font-weight: 700">Files only in this folder (3)</h4>'
        f'<ul style="{UL}">{file_items}</ul></div>'
        f'<div style="padding: {"8px 11px" if small else "10px 13px"}; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<h4 style="margin: 0 0 {4 if small else 6}px; {SMALL}; font-weight: 700">Commits only in this folder (2)</h4>'
        f'<ul style="{UL}">{commit_items}</ul>'
        f'<p style="margin: {4 if small else 6}px 0 0; {SMALL}; {MUT}; line-height: 1.35">Saved under git names so you can bring them back.</p></div>'
        f'</div>'
    )
    trash_promise = (
        f'<div style="display: flex; align-items: flex-start; gap: 10px; padding: {"8px 11px" if small else "10px 13px"}; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--soft); --ko: var(--soft); {SMALL}; line-height: 1.44">'
        f'<span style="display: flex; padding-top: 1px; color: var(--acc)">{p.ic("trash", 17)}</span>'
        f'<span><strong>Moves the whole folder to the Mac’s Trash.</strong> '
        f'Nothing is deleted outright, and git never runs by force. '
        f'{"Even a file written in the last moment lands in your Trash." if not small else "Anything written in the last moment goes to Trash too."}</span></div>'
    )
    dlg_head = (
        f'<div style="padding: {"11px 15px 0" if small else "16px 20px 0"}; display: flex; align-items: flex-start; gap: 10px">'
        f'<div style="flex: 1; min-width: 0">'
        f'<h3 style="margin: 0; font-size: {16 if small else 18}px; line-height: 1.25; font-weight: 700">'
        f'Take <span style="{MONO}; font-size: {15 if small else 17}px">non-29</span> away anyway?</h3>'
        f'<p style="margin: 3px 0 0; {SMALL}; line-height: 1.4; {MUT}">'
        f'One worktree at a time (2.2 GB). Everything below exists only in this folder.</p>'
        f'</div></div>'
    )
    dlg_body = (
        f'<div style="padding: {"9px 15px 11px" if small else "13px 20px 14px"}; display: flex; flex-direction: column; gap: {8 if small else 12}px">'
        f'{lists_grid}{trash_promise}</div>'
    )
    dlg_foot = footer(
        "If this disk has no Trash, the folder stays.",
        "Keep it",
        f'<button style="{PRIM}; {"height: 30px; padding: 0 12px; " + SMALL if small else ""}">Move to Trash anyway</button>',
    )
    if small:
        dlg_foot = dlg_foot.replace("padding: 13px 20px", "padding: 8px 15px").replace(f'style="{SEC}"', f'style="{SEC}; height: 30px; padding: 0 11px; {SMALL}"')
    dlg_place = (
        "left: 14px; right: 14px; top: 230px; width: auto"
        if small else
        "right: 18px; top: 422px; width: 760px; max-width: calc(100% - 36px)"
    )
    anyway_dialog = (
        f'<section role="dialog" aria-label="Take non-29 away anyway?" '
        f'style="--ko: var(--card); position: absolute; z-index: 4; {dlg_place}; box-sizing: border-box; '
        f'border: 1.5px solid var(--acc); border-radius: 12px; background: var(--card); '
        f'box-shadow: 0 20px 56px rgba(10, 14, 20, .28)">'
        f'{dlg_head}{dlg_body}{dlg_foot}</section>'
    )

    list_sections = (
        wt_group(p.ic("pause", 17, "color: var(--prog)"), "Stays", 4,
                 "Something is only here and would be lost, or somebody still needs it.", stays_rows[:1])
        if small else
        wt_group(p.st("done", 17), "Can go", 2,
                 "All of it is on GitHub, and nothing has changed here since yesterday.", can_rows)
        + wt_group(p.ic("pause", 17, "color: var(--prog)"), "Stays", 4,
                   "Something is only here and would be lost, or somebody still needs it.", stays_rows)
    )
    inner = (
        f'<div style="position: relative; flex: 1; min-height: 0; overflow: hidden">'
        f'{settings_box}<div style="border-top: 1px solid var(--line)">{list_sections}</div>{anyway_dialog}</div>'
    )
    return page(
        "Finished worktrees: automatic clearing, quiet time and Take it away anyway",
        p,
        sidebar(p, "crew", small) + main(head_bar + inner),
        small,
        mode=mode,
    )

# ------------------------------------------------ 9. MoveStoppedAnyway (1440 x 900)
def MoveStoppedAnyway():
    """Updated MoveStopped and MoveReady: adds "Move anyway" beside "Wait" when
    something is missing at the last count or a rehearsal step is skipped."""
    p = Page()

    # Timer bar: pause is still active while the owner chooses Wait or Move anyway
    clock = (
        f'<div role="timer" style="display: flex; align-items: center; gap: 18px; margin-bottom: 16px; '
        f'padding: 13px 18px; border: 1px solid var(--line); border-radius: 11px; background: var(--soft); --ko: var(--soft)">'
        f'<span style="font-size: 30px; line-height: 1; font-weight: 700; {NUM}">10:42</span>'
        f'<span style="flex: 1; line-height: 1.48"><strong>Website is paused while you decide.</strong><br>'
        f'Press “Wait” to end the pause and keep Linear, or “Move anyway” to finish the move now. '
        f'At 1:00 left it stops by itself.</span></div>'
    )

    # 1. Missing at the last count (updated MoveStopped)
    miss_item = item(
        p.ic("comment", 19, "color: var(--stuck)"),
        "What is missing stays only in Linear: 1 comment at WEB-57",
        "From December 2. Linear’s answer broke off in the middle of it.",
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Open it in Linear</button>',
        True,
        58,
    )
    miss_choices = (
        f'<li style="display: flex; align-items: center; gap: 10px; padding: 10px 15px; '
        f'border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<span style="flex: 1; {SMALL}; line-height: 1.45; {MUT}">'
        f'Choose <strong>Wait</strong> below to end the pause and keep Linear for now. '
        f'With <strong>Move anyway</strong>, Website goes live now and this missing comment stands in the report and in your Inbox.</span>'
        f'</li>'
    )
    miss_sec = (
        f'<section><div style="margin-bottom: 7px">{H2("Missing at the last count")}</div>'
        f'{frame([miss_item, miss_choices])}</section>'
    )

    # 2. Skipped rehearsal steps before starting (updated MoveReady)
    ok = p.st("done", 19)
    warn = p.ic("away", 19, "color: var(--prog)")
    pair_btns = lambda fix_label: (
        f'<span style="flex: none; display: inline-flex; align-items: center; gap: 7px">'
        f'<button style="{LINK}; {SMALL}; margin-right: 4px">{fix_label}</button>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Wait</button>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Move anyway</button></span>'
    )
    ready_rows = [
        item(ok, "You rehearsed it", "In Practice on December 15. Counts for 7 days.", "", True, 46),
        item(ok, "Nothing was missing in the rehearsal", "Same number of everything in Linear and in the copy.", "", False, 46),
        item(warn, "Compare 20 wasn’t finished", "14 of 20 issues checked by eye.", pair_btns("Compare 20"), False, 50),
        item(warn, "No second backup folder yet", "Only this Mac holds backups right now.", pair_btns("Add folder…"), False, 50),
    ]
    ready_sec = (
        f'<section aria-label="Earlier, on Before it starts" style="margin-top: 20px; padding: 14px 16px 13px; '
        f'border: 1px dashed var(--line); border-radius: 11px; background: var(--well); --ko: var(--well)">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 8px">'
        f'{H2("Earlier, on “Before it starts”: when a rehearsal step is skipped")}'
        f'<span style="{SMALL}; {MUT}">Named one by one</span></div>'
        f'{frame(ready_rows)}'
        f'<p style="margin: 8px 2px 0; {SMALL}; line-height: 1.45; {MUT}">'
        f'On step 1, each unmet check offers “Wait” and “Move anyway” by name. '
        f'Nothing in Linear is changed either way, and you can go back at any time.</p>'
        f'</section>'
    )

    foot = (
        f'{move_small("With “Wait”, Linear still counts and what was fetched stays ready for the next try.")}'
        f'<button style="{SEC}; height: 36px">Show the report</button>'
        f'<button style="{GO}">Wait</button>'
        f'<button style="{SEC}; height: 36px; padding: 0 15px">Move anyway</button>'
    )
    html = mover(
        p, 4,
        "One thing is missing before Website goes live",
        "Nonlinear paused before switching over. You can wait and keep Linear for now, or move anyway.",
        clock + miss_sec + ready_sec,
        foot,
        wide=820,
        here="progress",
    ).replace("padding: 38px 44px 0", "padding: 24px 40px 0").replace("margin: 7px 0 20px", "margin: 6px 0 14px")
    return page("The move from Linear: Wait or Move anyway", p, html)

# ------------------------------------------------ Export rows for build.py (set github2)
GH2 = [
 [
  ("TeamProofChecks", "How much proof a team wants: GitHub checks count", TeamProofChecks, False),
  ("PullOutside", "A pull request from outside, on its issue", PullOutside, False),
  ("PullOutsideDark", "A pull request from outside, on its issue, dark", lambda: PullOutside("Dark"), False),
  ("PullThreadsAccount", "Comments that wait for an answer: from your account", PullThreadsAccount, False),
  ("PullIssueFixed", "A pull request on its issue: no file in conflict, manual link and unlink", PullIssueFixed, False),
  ("MergeWhoFixed", "Merging: who may, and what GitHub can enforce", MergeWhoFixed, False),
  ("GitHubLimitFixed", "GitHub: hourly allowance used up", GitHubLimitFixed, False),
 ],
 [
  ("RepoSyncFull", "A repository: trust, public titles, sync and more options", RepoSyncFull, False),
  ("RepoSyncFullDark", "A repository: trust, public titles, sync and more options, dark", lambda: RepoSyncFull(mode="Dark"), False),
  ("RepoSyncFullSmall", "A repository: trust, public titles, sync and more options, small window", lambda: RepoSyncFull(True), True),
  ("WorktreesAuto", "Finished worktrees: automatic clearing, quiet time and Take it away anyway", WorktreesAuto, False),
  ("WorktreesAutoDark", "Finished worktrees: automatic clearing, quiet time and Take it away anyway, dark", lambda: WorktreesAuto(mode="Dark"), False),
  ("WorktreesAutoSmall", "Finished worktrees: automatic clearing, quiet time and Take it away anyway, small window", lambda: WorktreesAuto(True), True),
  ("MoveStoppedAnyway", "The move from Linear: Wait or Move anyway", MoveStoppedAnyway, False),
 ],
]
GH2 = [[(name, title_, _gh2_told(draw_fn), small) for name, title_, draw_fn, small in row_] for row_ in GH2]
