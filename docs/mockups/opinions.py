"""Stage 9a, Task 14b. One question, independent answers and the owner's plan."""
import issue
import planning
from accounts import LINK, QUIET, footer, title
from accounts_more import swap
from agent_choices import LINE, choice
from board import ISS, chip
from chat_messages import tick_line
from chats import SMALL, UL
from daily import CARET, boardbody, page, pick, projhead, viewbar
from keys import rad
from kit import PRIM, SEC, Page, dialog, main, newest, veil, wave
from needs_you import TICKS
from planning_more import size_
from rooms import LEAD
from routing import fold
from screens import MUT
from teams import form, row, write

IDEA = "Show similar issues as I type a title. Let me file mine anyway."
AGENTS = ("Merino", "Madder", "Niddy")
LABEL = "Ask for opinions"
PLAN = "Show up to three similar issues under the title as you type. Keep “Create issue” available."


def modal(heading, body, note, action):
    inside = (title(heading) + f'<div style="min-height: 0; overflow: auto; padding: 6px 20px 18px">{body}</div>'
              + footer(note, "Cancel", action))
    box = dialog(heading, 580, inside).replace('width: 580px;', 'width: 580px; max-height: 100%; display: flex; flex-direction: column;')
    return veil(box, 162)


def ask(p, idea):
    heading = "Ask for opinions on an idea" if idea else LABEL
    entry = write(IDEA + (CARET if idea else "")).replace(
        '<span style=', '<span role="textbox" aria-label="Idea" contenteditable="true" style=', 1)
    if idea:
        entry = entry.replace("1px solid var(--line)", "1px solid var(--acc)")
        source = (f'<div style="margin: 10px 0 12px; font-size: 15px">{entry}</div>'
                  f'<div style="{LINE}; margin-bottom: 14px">{pick(wave("--prog", 16), "Claims and status")}'
                  f'{chip(p, "triage", "Goes to Triage")}</div>')
    else:
        source = (f'<div style="padding: 10px 0 16px"><div style="{SMALL}; {MUT}">NON-19 · Claims and status</div>'
                  f'<strong style="display: block; margin: 4px 0 9px; font-size: 16px">{ISS[19][2]}</strong>'
                  f'{entry}</div>')
    who = choice(p, "3 agents, from different AIs", work=True, label=False, target="AgentsPickTeamsWork")
    faces = "".join(p.av(name, 21) for name in AGENTS)
    source += form("Who", f'<div style="{LINE}">{who}{faces}</div>', False)
    look = "".join(tick_line(p, text, True) for text in ("This project’s code", "Docs", "The shared brain"))
    source += form("They look at", look, False, top_=True)
    more = fold(p, "More options", "2", "How long to wait, second round" if idea else "", open_=not idea, pad=0)
    source += f'<div style="border-top: 1px solid var(--line)">{more}</div>'
    if not idea:
        until = rad(p, "Wait for answers", "Until all are in", "1 hour", "Until tonight", "Until all are in", "Other…")
        again = tick_line(p, "Add a second round") + f'<div style="{SMALL}; {MUT}; padding-left: 25px">After all answers are in, each agent reads the others and can change its mind.</div>'
        source += form("Wait for answers", until, True, first=True) + again
    action = f'<a href="OpinionsWait.dc.html" style="{PRIM}">Ask for opinions</a>'
    return modal(heading, source, "3 agents will each read the project.", action)


def build(p):
    way = rad(p, "Whose approach", "Merino", "Merino", "Madder", "Niddy", "My own words")
    body = form("Use", way, False, first=True)
    body += issue.head("Description") + write(PLAN)
    for heading, lines in [
        ("Done means", ("Only issues you can read appear.", "You can file an issue even if a title matches.")),
        ("Sub-issues", ("Find similar titles in this project", "Show matches under the title")),
    ]:
        body += (f'<div style="margin-top: 15px">{issue.head(heading, str(len(lines)))}</div>'
                 + issue.ul([row(p.st("todo", 16) + line, high=35) for line in lines]))
    return modal("Build it this way", body, "NON-19 · No work starts yet.",
                 f'<button style="{PRIM}">Save plan and create 2 sub-issues</button>')


def waiting(p):
    lines = []
    for name in AGENTS:
        status = p.ic("check", 15, "color: var(--done)") + "Answered" if name != "Niddy" else "Reading"
        lines.append(f'<li style="{LINE}; min-height: 34px">{p.av(name, 22)}<strong style="flex: 1">{name}</strong>'
                     f'<span style="{LINE}; gap: 5px; {SMALL}; {MUT}">{status}</span></li>')
    return (f'<section style="padding: 14px; border-radius: 9px; background: var(--well); --ko: var(--well)">'
            f'{issue.head("Opinions")}<div role="status">2 of 3 are back</div><ul style="{UL}; margin: 10px 0">{"".join(lines)}</ul>'
            f'<div style="border-top: 1px solid var(--line); padding-top: 10px; {SMALL}; {MUT}">'
            f'Answers stay private until all three reply or the day ends.</div></section>')


def summary(p):
    def sources(names):
        return "".join(f'<a href="#opinion-{name}" aria-label="Read {name}’s opinion" title="{name}" '
                       f'style="display: flex">{p.av(name, 19)}</a>' for name in names)
    def point(words, names):
        return (f'<div style="{LINE}; line-height: 1.45; margin-top: 4px"><span>{words}</span>'
                f'<span style="{LINE}; gap: 4px">{sources(names)}</span></div>')
    by = f'<span style="{LINE}; {SMALL}; {MUT}">{p.av(LEAD, 20)}Summary by {LEAD}</span>'
    return (f'<section>{issue.head("Opinions", "2 do it, 1 don’t", by)}'
            '<div style="margin-top: 10px"><strong>Where they agree</strong>'
            + point("You can still file an issue if the titles match.", AGENTS) +
            '</div><div style="margin-top: 13px"><strong>Where they differ</strong>'
            + point("Show matches as you type.", ("Merino", "Madder"))
            + point("Wait until you ask to see them.", ("Niddy",)) +
            '</div><div style="margin-top: 13px"><strong>Only you can decide</strong>'
            + point("Should matches appear while you write?", AGENTS) + '</div></section>')


def opinions(p):
    def reply(name, answer, size, why, how, risk, open_=False):
        sign = p.ic("chevron", 13, MUT)
        return (f'<li style="border-top: 1px solid var(--line)"><details {"open" if open_ else ""}>'
                f'<summary style="{LINE}; cursor: pointer; min-height: 39px; list-style: none">{sign}{p.av(name, 22)}'
                f'<strong>{name}</strong><span style="margin-left: auto; font-weight: 600">{answer}</span>{size_(size)}</summary>'
                f'<div id="opinion-{name}" style="padding: 0 8px 13px 22px; line-height: 1.5">{why}'
                f'<div style="margin-top: 7px"><strong>How</strong> · {how}</div>'
                f'<div><strong>Biggest risk</strong> · {risk}</div>'
                f'<div style="{LINE}; gap: 12px; margin-top: 8px; {SMALL}; {MUT}">Read'
                f'{chip(p, "file", "issues.rs")}{chip(p, "docs", "Filing issues")}</div></div></details></li>')
    return (f'<section><ul style="{UL}">'
            + reply("Niddy", "Don’t", 2, "Two bugs can have the same title. Suggestions could hide a separate bug.",
                    "Add “Find similar issues”. Search only when asked.", "People may miss the button.", True)
            + reply("Merino", "Do it", 3, "We already search titles. Seeing a match early saves writing the same report twice.",
                    "Search this project. Show three matches under the title.", "A match could reveal a private title.")
            + reply("Madder", "Do it", 5, "Some reports describe the same bug in different words. The description helps find those too.",
                    "Search titles and descriptions. Rank title matches first.", "Common words may bring up unrelated issues.")
            + '</ul></section>')


def decisions():
    return (f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px">'
            f'<a href="OpinionsBuild.dc.html" style="{PRIM}">Build it this way…</a>'
            f'<a href="OpinionsAsk.dc.html" style="{SEC}">Ask again…</a>'
            f'<button style="{QUIET}">Not now</button><button style="{QUIET}">Decline</button></div>')


def screen(state, small=False, mode="Light"):
    p = Page()
    overlay = ""
    if state == "idea":
        body = main(projhead(p, "issues", False) + viewbar(p, "board", ("", "")) + boardbody(p, skip=(19,)))
        overlay = ask(p, True)
    else:
        back = state in ("back", "build")
        short = small and back
        left = [] if short else [issue.top_(p, small, 19, text=IDEA, part=False)]
        right = []
        if back:
            left.extend([summary(p), opinions(p)])
            if state == "build":
                overlay = build(p)
        else:
            events = [issue.day_("Today"), issue.small_(p, "Fred", "You filed it", "1:10 PM")]
            if state == "wait":
                events.insert(1, issue.small_(p, "Fred", "You asked Merino, Madder and Niddy for opinions", "1:15 PM"))
                right.append(waiting(p))
            else:
                overlay = ask(p, False)
            # The history drawing belongs to NON-14.
            left.append(swap(issue.activity(p, events), 'href="History.dc.html"', ''))
        facts = [issue.prop("Status", issue.value(p.ic("triage", 16) + "Triage")),
                 issue.prop("Priority", issue.value(p.pri("medium") + "Medium")),
                 issue.prop("Owner", issue.value("Nobody", empty=True)),
                 issue.prop("Estimate", issue.value("None", empty=True)),
                 issue.prop("Project", issue.value(wave("--prog", 17) + "Claims and status"))]
        right.append(f'<dl style="margin: 0">{"".join(facts)}</dl>')
        top = issue.crumb(p, 19, ISS[19][2] if short else "")
        content = issue.whole(p, top, left, right, small, foot=decisions() if back else "")
        body = main(content.replace("overflow: hidden; display: flex; flex-direction: column;", "overflow: auto; display: flex; flex-direction: column;", 1))
    css = TICKS + ' summary::-webkit-details-marker{display:none}details[open]>summary>svg:first-child{transform:rotate(90deg)}'
    return page(LABEL, p, planning.side(p, "board", small=small) + body + overlay, small, mode=mode, extra_css=css)


opinions31 = [
    [("OpinionsAsk", LABEL, lambda: screen("ask"), False),
     ("OpinionsIdea", "Ask for opinions on an idea", lambda: screen("idea"), False)],
    [("OpinionsWait", "Waiting for opinions", lambda: screen("wait"), False)],
    [("OpinionsBack", "Where the agents agree and differ", lambda: screen("back"), False),
     ("OpinionsBackDark", "Opinions, dark", lambda: screen("back", mode="Dark"), False),
     ("OpinionsBackSmall", "Opinions, smallest window", lambda: screen("back", True), True)],
    [("OpinionsBuild", "Preview a plan", lambda: screen("build"), False)],
]
opinions31 = [[(name, caption, newest(draw), small) for name, caption, draw, small in r] for r in opinions31]
