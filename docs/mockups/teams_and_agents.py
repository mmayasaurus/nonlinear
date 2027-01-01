"""Teams, agents beside a conversation, project code and window tabs (set teams31).
Today is Friday, December 18, 2026.
"""
import re

import bring_in
import chats
import docs_pages as wiki
import issue
import people
import profiles
import rooms
import setup
import teams
import watch
import yours
from accounts import LINK, QUIET, footer, line, says, title
from board import link
from chats import SMALL, UL, edge, grid_, has, panes, step, tool
from daily import DOWN, page
from keys import rad
from kit import AV, POP, PRIM, SEC, Page, dialog, kbd, main, menuline, newest, pagehead, sidebar, veil, wave
from needs_you import TICKS, realtick
from rooms import LEAD, said
from routing import card, column, far, fold
from screens import MUT


# The window owns the tabs, including those of Chats.
def chat_tab(p, name, needs=""):
    face = p.av(name, 20)
    if needs:
        face = (
            f'<span data-needs="{needs}" style="display: flex; position: relative">{face}'
            f'<span role="img" aria-label="Needs you" style="position: absolute; right: -3px; bottom: -2px; '
            f'width: 8px; height: 8px; border-radius: 50%; background: var(--ask); box-shadow: 0 0 0 2px var(--ko)"></span></span>'
        )
    return face, name


def window(title, p, side, tabs, body, small=False, mode="Light", menu="", over="", dragging=False, extra_css=""):
    # No tabs have been kept at the left in this window.
    row = yours.tabrow(p, tabs, menu)
    back, _, rest = row.partition('<a role="tab" aria-label=')
    row = back + rest[rest.index('<a role="tab" aria-selected='):]
    row = re.sub(r'(<a role="tab" [^>]+)><span data-needs="([^"]+)"', r'\1 aria-label="\2" title="\2"><span', row)
    if 'aria-label="Joined tabs"' in row:
        three = "NON-14" in tabs[0][1]
        size = "0 0 416px" if three else "0 0 298px" if small else "0 1 316px"
        row = row.replace("flex: 0 1 226px", f"flex: {size}", 1)
        beside = "How claims work and NON-14" if three else "How claims work"
        row = row.replace('aria-label="Merino needs you"', f'aria-label="Merino needs you, beside {beside}"')
    # The arrows go from tab to tab, and ⌘W closes the one in front, so a cross is no stop of its own.
    row = row.replace('<span aria-label="Close"', '<span role="button" tabindex="-1" aria-label="Close"')
    row = row.replace('aria-selected="true"', 'aria-selected="true" tabindex="0"').replace(
        'aria-selected="false"', 'aria-selected="false" tabindex="-1"')
    if dragging:
        row = row.replace('aria-selected="false" tabindex="-1" style="', 'aria-selected="false" tabindex="-1" style="border: 1.5px dashed var(--line); ', 1)
    if small:
        row = row.replace('padding: 0 6px 0 11px', 'padding: 0 8px').replace('; opacity: 0', '; display: none')
        if len(tabs) > 1 and 'aria-label="Joined tabs"' not in row:
            row = row.replace("flex: 0 1 226px", "flex: 0 0 184px", 1)
    panel = main(body).replace("margin: 8px 8px 8px 0", "margin: 0 8px 8px 0", 1)
    frame = f'<div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column">{row}{panel}</div>'
    return page(title, p, side + frame + over, small, mode=mode, extra_css=extra_css)


def pin_menu(p, pinned=False, opened=False, close=False):
    pin = tool(p, "pin", "Unpin from sidebar" if pinned else "Pin to sidebar", pinned)
    pin = pin.replace('<button ', f'<button aria-pressed="{str(pinned).lower()}" ', 1)
    if pinned:
        pin = pin.replace(MUT, "color: var(--acc)")
    menu = page_menu(p) if opened else ""
    end = tool(p, "close", "Close this half") if close else ""
    return (
        f'<span style="position: relative; display: inline-flex; align-items: center; gap: 3px">'
        f'{pin}{tool(p, "more", "More", opened)}{menu}{end}</span>'
    )


def actions(p, pin=True):
    return [(p.ic("plus", 17), "Open in new tab"), (grid_("beside", 17), "Open beside"),
            *([(p.ic("pin", 17), "Pin to sidebar")] if pin else []), (p.ic("link", 17), "Copy link")]


def popup(items, place, width=216, selected=0):
    rule = '<span style="display: block; margin: 5px 4px; border-top: 1px solid var(--line)"></span>'
    return (
        f'<span role="menu" style="{POP}; position: absolute; z-index: 4; {place}; width: {width}px; '
        f'font-size: 14px; line-height: 1.4; color: var(--ink)">'
        + "".join(menuline(*item, on=i == selected).replace("<button ", '<button role="menuitem" ', 1) if item else rule
                  for i, item in enumerate(items)) + '</span>'
    )


def page_menu(p, context=False):
    place = "left: calc(100% - 24px); top: 24px" if context else "right: 0; top: 34px"
    return popup(actions(p, pin=context), place, 202)


# Project and team settings
def project(p, on, inner, small=False, mode="Light"):
    project_name = "Look and feel"
    tabs = [("General", "General", "ProjectSettings.dc.html"),
            ("People", "People", "ProjectWho.dc.html"), ("Code", "Code", "ProjectCode.dc.html")]
    head = pagehead(f"Settings of {project_name}", on, tabs, pin_menu(p))
    body = head + column(inner, small, wide=860)
    return window(f"{project_name} · {on}", p, sidebar(p, project_name, small),
                  [(p.ic("display", 17), project_name, True)], body, small, mode, extra_css=TICKS)


def ProjectWho(small=False, mode="Light"):
    from agent_choices import choice
    p = Page()
    # Each takes in the one before it: the owner, Tomas and Emeka by name, then the four of Design.
    choices = [("Only me", 1), ("The people on it", 3), ("Its team", 7),
               ("Everybody in the workspace", len(profiles.EVERYBODY))]
    rows = []
    for label, count in choices:
        on = label == "Its team"
        text = (
            f'<span role="radio" aria-checked="{str(on).lower()}" tabindex="{0 if on else -1}" style="display: flex; align-items: center; '
            f'gap: 10px; flex: 1; font-weight: {600 if on else 500}">{people._radio_dot(on)}{label}</span>'
            f'<span style="{SMALL}; {MUT}">{count} {"person" if count == 1 else "people"}</span>'
        )
        rows.append(teams.row(text, 34 if small else 44, not rows,
                              "background: var(--soft); --ko: var(--soft)" if on else ""))
    audience = people._sec_title("Who can see it", top_m=0) + card(rows, "Who can see it").replace(
        "<ul ", '<ul role="radiogroup" ', 1)
    rows = []
    for name, right in [("Design", "Can suggest"), ("Tomas", "Can write"), ("Emeka", "Can read")]:
        team = name == "Design"
        face = p.ic("crew", 24, MUT) if team else profiles.pic(p, name, 24 if small else 28)
        count = f'<span style="{SMALL}; {MUT}">, 4 people</span>' if team else ""
        text = (
            f'<span style="display: grid; place-items: center; width: 28px">{face}</span>'
            f'<span style="flex: 1"><strong>{name}</strong>{count}</span>'
            f'{rad(p, f"Access for {name}", right, "Can read", "Can suggest", "Can write")}'
        )
        rows.append(teams.row(text, 42 if small else 54, not rows))
    rows.append(teams.row(choice(p, "Add a team…", target="AgentsPickTeams") +
                          f'<button style="{LINK}">Add a person…</button>', 38 if small else 48))
    members = people._sec_title("On this project", top_m=12 if small else 24) + card(rows, "On this project")
    private = (
        f'<label style="display: flex; gap: 9px; align-items: center; margin-top: {12 if small else 20}px; '
        f'font-weight: 600">{realtick(p, False)}Conversations with agents, too</label>'
        f'<p style="margin: 3px 0 0 25px; {SMALL}; {MUT}">Your conversations stay yours unless you share them.</p>'
    )
    return project(p, "People", audience + members + private, small, mode)


def TeamBothKinds():
    from agent_choices import choice
    p = Page()
    head = people._team_people_tabs(p).replace("Settings of Nonlinear", "Settings of Docs")
    head = head.replace("</header>", pin_menu(p) + "</header>")
    members = [("Fred", "This board", "Owner"), ("Tomas", "This board", "Can write"),
               ("Ines", "Their own Nonlinear", "Can suggest"), ("Carmen", "This board", "Can read"),
               ("Jonas", "Their own Nonlinear", "Can write")]
    rows = []
    for name, where, right in members:
        face = profiles.pic(p, name, 28)
        access = ('<strong>Owner</strong>' if right == "Owner" else
                  rad(p, f"Access for {name}", right, "Can read", "Can suggest", "Can write"))
        text = (
            f'{face}<strong style="width: 165px">{"Captain" if right == "Owner" else name}</strong><span style="flex: 1; {SMALL}; {MUT}">{where}</span>'
            f'{access}'
        )
        rows.append(teams.row(text, 54, not rows))
    body = people._sec_title("People in Docs", "5 people", 0) + card(rows, "People in Docs")
    body += people._sec_title("Agents in Docs", "3 agents", 20) + card([
        teams.row(choice(p, "Merino, Madder and Niddy") +
                  f'<span style="{MUT}">New members get this team’s access to Docs.</span>', 54, True)], "Agents in Docs")
    return window("People in Docs", p, sidebar(p, ""),
                  [(p.ic("crew", 17), "Docs", True)], head + column(body, wide=860))


def PersonNoProject():
    p = Page()
    teams_ = profiles.rows([(p.ic("crew", 17, MUT), name, "") for name in ("Docs", "Planning")])
    person = dict(name="Ines", does=next(job for name, job, *_ in profiles.EVERYBODY if name == "Ines"),
                  facts=[("folder", "You share no project")],
                  acts=["Write to Ines", "Share something…", "Add to a project…"],
                  left=[("Teams you’re both in", teams_, "")])
    head = profiles.crumbs(p, "Ines", "").replace("</header>", f'<span style="flex: 1"></span>{pin_menu(p)}</header>')
    # Use the directory's People line below Rooms, with Chats above it in the new frame.
    side = sidebar(p, "")
    room = re.search(r'<a href="RoomAll.dc.html".*?</a>', side)[0]
    mine = room.replace("RoomAll.dc.html", "PeopleList.dc.html").replace(">Rooms<", ">People<")
    mine = mine.replace(p.ic("rooms"), p.ic("crew")).replace(">5<", f">{len(profiles.EVERYBODY)}<")
    mine = mine.replace("font-weight: 500", "background: var(--sel); font-weight: 600")
    return window("You share no project", p, side.replace(room, room + mine),
                  [(profiles.pic(p, "Ines", 20), "Ines", True)], head + profiles.profile(p, person))


# The conversation stays in place when the panel changes.
def conversation(p, key, items, foot, pinned=False, close=False, **options):
    chat = chats.chat(p, key, items, foot, now=True, **options)
    chat = chat.replace(tool(p, "more", "More"), pin_menu(p, pinned=pinned, close=close))
    return chat.replace(tool(p, "close", "Put away, it stays in the tabs"), "")


def main_chat(p, narrow=False):
    items = [
        said(p, "you", "How far along are we with the move from Linear?"),
        said(p, "it", "The backup is safe. Bobbin has 40 of the 52 closed issues. Two helpers are checking authors and dates."),
        step(p, "rooms", "Asked Weld about the missing authors", "2:42 PM"),
        said(p, "you", "Which authors are missing?"),
        said(p, "it", "Three people have left the team. Their names are still on the issues, but they have no account here."),
        said(p, "it", "Weld wants to know whether to keep their names on the comments. I’d keep them.",
             more=rooms.pressing("Keep the names", "Ask Weld first")),
    ]
    chat = conversation(p, "lead", items, "Works in Claims and status.", small=narrow,
                        hint=f"Write to {LEAD}, or tell it a new goal")
    return chat.replace("Medium", "High")


def lead(title, p, right, width, mode="Light"):
    tabs = [(*chat_tab(p, LEAD, f"{LEAD}, 1 agent needs you, 3 working"), True), chat_tab(p, "Merino"), (chats.mark(p, "second"), "A second opinion")]
    body = panes(main_chat(p, width < 50), right, a=width)
    return window(title, p, sidebar(p, "chats"), tabs, body, mode=mode)


def view_choice(p, grid=False):
    choice = rad(p, "Show agents", "Side by side" if grid else "List", "List", "Side by side")
    for label, to in [("List", "LeadAgents"), ("Side by side", "LeadSideBySide")]:
        choice = re.sub(r'<button ([^>]+)>' + label + r'</button>',
                        rf'<a {link(to)} \1>{label}</a>', choice)
    choice = choice.replace("height: 26px", "display: inline-flex; align-items: center; height: 26px")
    return (
        f'<header style="display: flex; align-items: center; justify-content: space-between; padding: 9px 16px; '
        f'border-bottom: 1px solid var(--line)"><strong>Agents</strong>{choice}</header>'
    )


def goal(p):
    return (
        f'<section style="padding: 16px; border-bottom: 1px solid var(--line)">'
        f'<h2 style="font-size: 17px; line-height: 1.3; margin: 0 0 11px">Move everything out of Linear</h2>'
        f'{rooms.goalbar(1, 6)}<p style="margin: 6px 0 13px; {SMALL}; {MUT}">1 of 6 proven</p>'
        f'<div style="display: flex; gap: 8px"><a href="GoalRun.dc.html" style="{SEC}; box-sizing: border-box">'
        f'{p.ic("list", 16)}Open the plan</a><button style="{SEC}">{p.ic("pause", 16)}Pause</button></div></section>'
    )


# Name, issue, state, last exchange. Helpers have no conversation of their own.
AGENTS = [
    ("Weld", 21, "Needs you", "What’s holding up the import?", "Should I keep the names of people who left on their comments?"),
    ("Bobbin", 33, "Working", "Are the closed issues coming through?", "I’ve checked 40 of 52. The comments and dates match."),
    ("Niddy", 34, "Waits for a free place", "Which labels will you check first?", "I’ll start with the ones that only appear on closed issues."),
    ("Romney", 35, "Waits for NON-21", "What will you compare?", "I’ll check every issue against the backup once Weld finishes."),
]
HELPER = "Check the missing authors"


def agent_row(p, agent, note, first, helper="", to=""):
    name, issue, state, *_ = agent
    if helper:
        mark = watch._helper_mark(p, "working", 17)
    else:
        mark = p.av(name, 28)
    label = helper or name
    kind = f"Helper for {name}" if helper else AV[name][0]
    color = "color: var(--ask); font-weight: 600" if not helper and state == "Needs you" else MUT
    text = (
        f'<a {link(to)} style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px">'
        f'{mark}<span style="line-height: 1.35"><strong>{label}</strong> '
        f'<span style="{SMALL}; {MUT}">{kind}</span><br>'
        f'<span style="{SMALL}; {color}">NON-{issue} · {note}</span></span></a>'
        f'{tool(p, "more", f"More for {label}")}{far(p)}'
    )
    return teams.row(text, 54, first, "gap: 5px; padding: 0 10px")


def LeadAgents(mode="Light"):
    p = Page()
    weld, bobbin, niddy, romney = AGENTS
    groups = [
        ("Needs you", [agent_row(p, weld, "Keep the authors’ names?", True, to="LeadAgentAsk")]),
        ("Working", [agent_row(p, bobbin, "Closed issues · 6 min", True, to="LeadAgentOpen"),
                     agent_row(p, weld, "1 min 14 sec", False, HELPER, "LeadHelperOpen"),
                     agent_row(p, bobbin, "38 sec", False, "Check the dates")]),
        ("Waiting", [agent_row(p, niddy, niddy[2], True), agent_row(p, romney, romney[2], False)]),
    ]
    lines = "".join(people._sec_title(f"{name} {len(rows)}") + card(rows, name) for name, rows in groups)
    finished = fold(p, "Finished", "14", "", pad=12)
    lines += f'<div style="margin-top: 14px">{card([f"<li>{finished}</li>"], "Finished")}</div>'
    right = view_choice(p) + goal(p) + f'<div style="padding: 0 15px">{lines}</div>'
    return lead("Agents beside the conversation", p, right, 65, mode)


def back(p, end=""):
    return (
        f'<header style="display: flex; align-items: center; justify-content: space-between; height: 48px; '
        f'padding: 0 12px; border-bottom: 1px solid var(--line)">'
        f'<a href="LeadAgents.dc.html" style="display: inline-flex; align-items: center; gap: 5px; color: var(--acc); '
        f'font-weight: 600"><span style="display: flex; transform: rotate(180deg)">{p.ic("chevron", 14)}</span>'
        f'Back to the list</a>{end}</header>'
    )


def agent_chat(p, agent, full=False, text=""):
    name, issue, state, question, answer = agent
    color = "color: var(--ask); font-weight: 600" if state == "Needs you" else MUT
    head = (
        f'<header style="position: relative; display: flex; align-items: center; gap: 8px; min-height: 44px; '
        f'padding: 0 9px 0 14px; border-bottom: 1px solid var(--line)">{p.av(name, 22)}<strong>{name}</strong>'
        f'<span style="flex: 1; {SMALL}; {color}">{state}</span>{"" if full else tool(p, "more", "More")}</header>'
    )
    work = has(p, issue, "41" if full else "", "")
    items = [said(p, "you", question), said(p, "it", answer)]
    if full:
        menu = (
            f'<div style="position: relative">{tool(p, "more", "More for Bobbin", True)}'
            f'<div role="menu" style="{POP}; position: absolute; top: 33px; right: 0; width: 182px; z-index: 2">'
            f'{menuline(p.ic("plus", 17), "Open as a tab", on=True).replace("<button ", '<button role="menuitem" ', 1)}</div></div>'
        )
        work = work.removesuffix("</div>") + menu + "</div>"
        items.extend([step(p, "pr", "Opened pull request 41"),
                      said(p, "you", "What about the other 12?"),
                      said(p, "it", "They’re archived. I’m checking that they stay out of the open issues when I bring them over.")])
    return head + work + rooms.talk(p, items, f"Write to {name}", "", small=True, gap=13, text=text)


def LeadAgentOpen():
    p = Page()
    return lead("Bobbin’s conversation", p, back(p) + agent_chat(p, AGENTS[1], True), 59)


def LeadAgentAsk():
    """Where "Write to Weld about it" leads: the agent's own text field, with the helper named in it."""
    p = Page()
    return lead("Weld’s conversation", p, back(p) + agent_chat(p, AGENTS[0], text=f"About “{HELPER}”: "), 59)


def LeadHelperOpen():
    p = Page()
    stop = f'<button style="{SEC}; color: var(--stuck); {SMALL}">{rooms.stopmark()}Stop</button>'
    ident = (
        f'<div style="padding: 12px 16px; background: var(--well); border-bottom: 1px solid var(--line)">'
        f'<div style="display: flex; align-items: center; gap: 8px">{watch._helper_mark(p, "working", 17)}'
        f'<strong style="font-size: 15px">{HELPER}</strong></div>'
        f'<div style="margin-top: 4px; {SMALL}; {MUT}">Helper for Weld · NON-21 · Working · 1 min 14 sec</div></div>'
    )
    told = (
        f'<section style="padding: 0 16px 14px; border-bottom: 1px solid var(--line)">'
        f'{people._sec_title("What Weld told it")}Find the comments whose authors aren’t on the team anymore. '
        f'Check whether the backup still has their names.</section>'
    )
    answers = (
        f'<section style="flex: 1; padding: 0 16px; line-height: 1.5">{people._sec_title("What it says")}'
        f'<ul style="{UL}; display: grid; gap: 6px; margin: 10px 0 12px">'
        f'{step(p, "docs", "Read the list of authors", "28 people")}'
        f'{step(p, "search", "Compared it with the team", "3 missing")}</ul>'
        f'I found 18 comments from the three people who left. All three names are in the backup.'
        f'<p>I’m checking the replies now.</p></section>'
    )
    foot = (
        f'<footer style="display: flex; align-items: center; gap: 8px; padding: 15px 16px; '
        f'background: var(--well); border-top: 1px solid var(--line)">{p.ic("comment", 16, MUT)}'
        f'<a href="LeadAgentAsk.dc.html" style="{LINK}">Write to Weld about it</a></footer>'
    )
    return lead("What Weld’s helper found", p, back(p, stop) + ident + told + answers + foot, 59)


def LeadSideBySide():
    p = Page()
    def pair(agents):
        halves = [f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column">{agent_chat(p, a)}</div>'
                  for a in agents]
        return f'<div style="flex: 1; min-height: 0; display: flex">{edge().join(halves)}</div>'
    grid = pair(AGENTS[:2]) + edge(True) + pair(AGENTS[2:])
    return lead("Four agents beside the conversation", p, view_choice(p, True) + grid, 39)


# A project's code and the first message.
def ProjectCode():
    p = Page()
    rows = [
        line(p.ic("folder", 20, MUT), "wool-shop", says("/Users/fred/Code/wool-shop"),
             f'<p style="display: flex; align-items: center; gap: 6px; margin: 7px 0 0">'
             f'{p.ic("pr", 16, MUT)}<a href="TeamGitHub.dc.html">fred/wool-shop</a>'
             f'<span style="{MUT}">on GitHub</span></p>', right=teams.more(p), first=True),
        line(p.ic("folder", 20, MUT), "label-printer", says("/Users/fred/Downloads/label-printer"),
             f'<button style="{LINK}; margin-top: 7px">Link a repository…</button>', right=teams.more(p)),
        teams.adding(p, "Add a folder or repository…"),
    ]
    body = people._sec_title("Folders on this Mac and repositories on GitHub", top_m=0) + card(rows, "Code")
    body += f'<p style="margin: 12px 0; {SMALL}; {MUT}">New conversations start in wool-shop unless you choose another folder.</p>'
    return project(p, "Code", body)


def ChatNewCode():
    p = Page()
    parts = []
    for text in ("wool-shop", "from main", "In its own copy"):
        parts.append(f'<button aria-haspopup="menu" style="{QUIET}; gap: 6px; color: var(--ink)">{text}{DOWN(p, 12)}</button>')
    above = f'<div style="display: flex; align-items: center; margin-bottom: 6px; {MUT}">{" · ".join(parts)}</div>'
    project_name = (
        f'<li style="margin: auto 0; display: grid; justify-items: center; gap: 9px">'
        f'{p.av("Merino", 44)}<strong style="font-size: 21px">New chat with Merino</strong>'
        f'<button style="{SEC}">{wave("--merg")}Look and feel{DOWN(p, 12)}</button></li>'
    )
    chat = conversation(p, "merino", [project_name], "Asks before it runs something new.",
                        text="Can you check how the labels look when I print them?", above=above)
    return window("Code for a new conversation", p, sidebar(p, "chats"), [(p.av("Merino", 20), "New chat", True)], chat)


# Tabs and pins
def sidebar_menu(p, section=False):
    if section:
        items = [(p.ic("write", 17), "Rename"), (p.ic("plus", 17), "New section"),
                 (p.ic("close", 17), "Remove section"), None,
                 (p.ic("list", 17), "Hidden places", far(p)), (p.ic("undo", 17), "Reset sidebar")]
    else:
        items = actions(p, pin=False) + [None, (p.ic("chevron", 17, "transform: rotate(-90deg)"), "Move up"),
                                 (p.ic("chevron", 17, "transform: rotate(90deg)"), "Move down"),
                                 (p.ic("folder", 17), "Move to section", far(p)), (p.ic("close", 17), "Hide from sidebar")]
    return popup(items, "left: calc(100% - 6px); top: 6px", selected=0 if section else 6)


def drop_here(p):
    """The held place from FavoriteFolder, with the insertion line between two rows."""
    return (
        f'<div style="position: relative; height: 0; margin: 0 4px 0 28px">'
        f'<div style="position: absolute; left: 0; right: 0; top: -1px; height: 2px; background: var(--acc)">'
        f'<span style="position: absolute; left: -3px; top: -2px; width: 6px; height: 6px; border-radius: 50%; '
        f'background: var(--acc)"></span></div>'
        f'<div style="position: absolute; z-index: 3; left: calc(100% - 48px); top: -18px; display: flex; '
        f'align-items: center; gap: 9px; height: 34px; padding: 0 13px 0 10px; border: 1px solid var(--acc); '
        f'border-radius: 8px; background: var(--card); --ko: var(--card); box-shadow: 0 12px 28px rgba(10, 14, 20, .26); '
        f'font-weight: 500; transform: rotate(-2deg)">{p.ic("docs", 17)}Docs</div>'
        f'<div role="status" style="position: absolute; z-index: 3; left: calc(100% - 48px); top: 25px; '
        f'white-space: nowrap; padding: 6px 11px; border-radius: 7px; background: var(--ink); color: var(--card); '
        f'{SMALL}; font-weight: 600">Into “Every morning”</div></div>'
    )


def pinned_side(p, small=False, context=False, drag=False, menus=False, saved_layout=False):
    """The old folders are sections in their own right. Each project has just one place."""
    side = yours.withfavorites(p)
    first = side.index('<div style="display: flex; flex-direction: column; gap: 1px">')
    end = side.index('<div style="margin-top: auto')
    places, folders, foot = side[:first], side[first:end], side[end:]
    here = "background: var(--sel); --ko: var(--sel); font-weight: 600"

    def with_menu(row, menu):
        row = row.replace('style="', f'style="{here}; ', 1)
        # A button of its own beside the link: a press on it opens the menu and leads nowhere.
        name = re.sub(r"<[^>]+>", " ", row).split("  ")
        name = next(part.strip() for part in name if part.strip())
        more = (
            f'<button aria-label="More for {name}" aria-haspopup="menu" aria-expanded="true" '
            f'style="position: absolute; right: 8px; top: 50%; transform: translateY(-50%); display: flex; padding: 0; '
            f'border: 0; background: none; color: inherit">{p.ic("more", 16)}</button>'
        )
        room = '<span style="flex: none; width: 16px"></span></a>'
        return f'<div style="position: relative">{row.removesuffix("</a>")}{room}{more}{menu}</div>'

    # Keep the window controls and the foot. The owner has hidden All issues.
    start = places.index('<a href="WaitingAsk.dc.html"')
    links = re.findall(r'<a .*?</a>', places[start:])
    by_name = {re.search(r'<span style="flex: 1">([^<]+)</span>', row)[1]: row for row in links}
    if drag:
        by_name["Docs"] = by_name["Docs"].replace('style="', 'style="opacity: .4; ', 1)
    if menus:
        by_name["Chats"] = with_menu(by_name["Chats"], sidebar_menu(p))
    order = ["Waiting on you", "Chats", "Inbox", "Rooms", "Docs", "My issues"]
    places = places[:start] + "".join(by_name[name] for name in order) + "</div>"

    # Reuse the folded and indented lines from FavoriteFolder.
    folder, view, issue, doc, _ = re.findall(r'<a .*?</a>', folders[:folders.index(">Projects</p>")])
    doc_icon = p.ic("docs", 17, "color: var(--rev)")
    def entry(icon, text, to):
        item = doc.replace(doc_icon, icon).replace(wiki.TITLE, text)
        return item.replace("<a ", f'<a {link(to)} ', 1)

    morning = entry(doc_icon, wiki.TITLE, "TabsEverything").replace('style="', f'style="{here}; ', 1)
    morning += view + (drop_here(p) if drag else "") + entry(p.av("Merino", 18), "Merino", "TabsBeside")
    if saved_layout:
        layout = entry(grid_("beside", 17), "The import", "")
        morning += layout.replace("<a ", '<a title="Saved layout" aria-label="The import, saved layout" ', 1)
    elif not (drag or menus):
        morning += issue
    shop = (entry(wave("--merg", 18), "Look and feel", "ProjectCode")
            + entry(p.ic("rooms", 17), "Everyone", "RoomAll")
            + entry(p.ic("mock", 17, "color: var(--merg)"), "Night shift at a glance", "CanvasAll"))

    def section(name, rows):
        heading = folder.replace("Every morning", name)
        if menus and name == "Wool shop":
            heading = with_menu(heading, sidebar_menu(p, True))
        return f'<div style="display: flex; flex-direction: column; gap: 1px">{heading}{rows}</div>'

    projects = folders[folders.rindex("<div ", 0, folders.index(">Projects</p>")):]
    projects = projects[:projects.index("</div>")]
    heading, rows = projects.split(">Projects</p>")
    if small:
        projects = heading + f'>Projects {p.ic("chevron", 12)}</p></div>'
    else:
        projects = heading + ">Projects</p>"
        for row in re.findall(r'<a .*?</a>', rows):
            if ">Look and feel<" in row:
                continue
            if context and ">Phone app<" in row:
                row = with_menu(row, page_menu(p, True))
            projects += row
        projects += "</div>"
    side = places + section("Every morning", morning) + section("Wool shop", shop) + projects + foot
    if small:
        side = side.replace("236px", "224px", 1).replace("gap: 20px", "gap: 6px", 1)
        return side.replace("height: 32px", "height: 26px").replace("height: 30px", "height: 26px")
    return side.replace("gap: 20px", "gap: 14px", 1)


def wiki_page(p, small=False, beside=False, opened=False, short=False):
    project = "" if small and beside else f'<span style="{MUT}">Claims and status</span>{p.ic("chevron", 13, MUT)}'
    head = (
        f'<header style="flex: none; display: flex; align-items: center; gap: 9px; height: 48px; '
        f'padding: 0 14px 0 18px; border-bottom: 1px solid var(--line)">'
        f'<a href="AllDocs.dc.html" style="{MUT}">Docs</a>{p.ic("chevron", 13, MUT)}'
        f'{project}'
        f'<strong style="flex: 1">{wiki.TITLE}</strong>{pin_menu(p, True, opened, beside)}</header>'
    )
    content = wiki.whole(p, "")
    if short:
        content = content.split(wiki.H3_("When it ends"))[0]
    elif small:
        content = content.split(wiki.H3_("Still to decide"))[0]
    article = wiki.article(p, wiki.TITLE, wiki.state(p, wiki.CHECKED), content, small=small or beside, lone=True)
    if small and beside:
        article = article.replace("18px 52px 0", "18px 20px 0")
    return head + article.replace(teams.more(p), "")


def mixed_tabs(p, beside=False, with_issue=False):
    doc = p.ic("docs", 17, "color: var(--rev)")
    face, name = chat_tab(p, "Merino", "Merino needs you")
    if beside:
        divider = '<span style="height: 18px; margin: 0 4px; border-left: 1px solid var(--line)"></span>'
        extra = f'{divider}{p.st("progress", 17)}NON-14' if with_issue else ""
        both = (
            f'<span aria-label="Joined tabs" style="display: flex; gap: 8px; align-items: center">{name}'
            f'{divider}{doc}{wiki.TITLE}{extra}</span>'
        )
        tabs = [(face, both, True)]
    else:
        tabs = [(doc, wiki.TITLE, True), (face, name)]
    return tabs + [(p.ic("rooms", 17), "Everyone"), (p.ic("mock", 17, "color: var(--merg)"), "Night shift at a glance"),
                   (wave("--prog", 18), "Claims and status")]


def TabsEverything(small=False, mode="Light", context=False):
    p = Page()
    title = "A sidebar menu" if context else "Tabs and pins"
    return window(title, p, pinned_side(p, small, context), mixed_tabs(p),
                  wiki_page(p, small, opened=not context), small, mode)


def TabsRightClick():
    return TabsEverything(context=True)


def claims_chat(p, small=False):
    items = [
        said(p, "you", "Can two agents still get the same issue?"),
        said(p, "it", "I tried 200 claims at once. Only the first one went through."),
        step(p, "start", "Ran the tests", "212 passed"),
        said(p, "you", "What if the first agent stops answering?"),
        step(p, "docs", "Read “How claims work”"),
        said(p, "it", "After 30 quiet minutes, the claim ends. The notes stay."),
        said(p, "it", "Should those 30 minutes include time when the Mac is asleep?"),
    ]
    return conversation(p, "merino", items[3:] if small else items, "Works in Claims and status.",
                        pinned=True, close=True, small=small,
                        line_=has(p, 14, "33", "5 of 6" if small else "5 of 6 checks passed"))


def TabsBeside():
    p = Page()
    chat = claims_chat(p)
    body = panes(chat, wiki_page(p, beside=True), a=48)
    return window("A conversation beside a page", p, pinned_side(p), mixed_tabs(p, True), body)


def SidebarOwn(small=False, mode="Light"):
    p = Page()
    return window("Moving Docs into Every morning", p, pinned_side(p, small, drag=True),
                  mixed_tabs(p), wiki_page(p, small), small, mode)


def SidebarMenu():
    p = Page()
    return window("A place and a section", p, pinned_side(p, menus=True), mixed_tabs(p), wiki_page(p))


def RightClickTab():
    p = Page()
    tabs = mixed_tabs(p)
    tabs[-1] = (*tabs[-1], False, True)
    items = actions(p) + [
        None, (p.ic("sidepanel", 17), "Keep at the left"),
        (p.ic("mac", 17), "Open in a window of its own"), None,
        (p.ic("close", 17), "Close", kbd("⌘", "W")),
        (p.ic("several", 17), "Close the others"), None,
        (p.ic("undo", 17), "Bring back the last one", kbd("⇧", "⌘", "T")),
    ]
    menu = popup(items, "right: 44px; top: 46px", 316, selected=5)
    return window("The menu of a tab", p, pinned_side(p), tabs, wiki_page(p), menu=menu)


def RightClickMessage():
    p = Page()
    actions_ = [(grid_("float", 17), "Copy", kbd("⌘", "C")), (p.ic("comment", 17), "Quote"),
                (p.st("todo", 17), "Make an issue from it"), (p.ic("waiting", 17), "Ask an agent about it")]
    menu = popup(actions_, "left: 40%; top: calc(100% + 4px)", 226, selected=3)
    words = "the marker of the last reply"
    marked = (
        f'<span style="position: relative; display: inline-block"><mark style="border-radius: 2px; '
        f'background: color-mix(in srgb, var(--acc) 24%, transparent); color: inherit">{words}</mark>{menu}</span>'
    )
    items = [row.replace(words, marked) for row in rooms.issuetalk(p)]
    title = "NON-21, the import"
    head = rooms.roomhead(p, p.st("stuck", 20), title, "4 agents and you").replace(
        tool(p, "more", "More"), pin_menu(p))
    talk = rooms.talk(p, items, "Write to everybody in this room", "To reach one agent, write @ and the name.", gap=17)
    right = rooms.people(p, ("In this room, 4", [("Weld", "Stuck on NON-21", "--stuck"),
                                               ("Niddy", "Working on NON-34"), ("Bobbin", "Working on NON-33"),
                                               ("Merino", "Working on NON-14")]))
    body = head + f'<div style="flex: 1; min-height: 0; display: flex">{rooms.roomlist(p, "21")}{talk}{right}</div>'
    return window("Marked words in a message", p, sidebar(p, "rooms"),
                  [(p.ic("rooms", 17), title, True), chat_tab(p, LEAD, f"{LEAD}, 1 agent needs you, 3 working")], body)


# A conversation, the page it refers to, and the issue it is about.
def layout_pane(content, focused=False):
    frame = "outline: 1.5px solid var(--acc); outline-offset: -1.5px" if focused else ""
    return (
        f'<div style="position: relative; flex: 1; min-width: 0; min-height: 0; overflow: hidden; '
        f'display: flex; flex-direction: column; {frame}">{content}</div>'
    )


def layout_issue(p):
    head = issue.crumb(p, 14)
    head = head[:head.index('<span style="position: relative; margin-left: auto">')]
    head += f'<span style="flex: 1"></span>{pin_menu(p, close=True)}</header>'
    text = "When two agents ask for the same issue at once, the first one gets it. Tell the second one who has it."
    return (
        f'{head}<div style="padding: 18px 22px; display: grid; gap: 16px">'
        f'{issue.top_(p, True, 14, text=text, part=False)}{issue.means(p, True)}</div>'
    )


def drop_below(p):
    # The drop target and lifted tab of ChatMove, in the coordinates of the wiki pane.
    return (
        f'<div style="position: absolute; inset: 50% 0 0; padding: 6px; display: flex">'
        f'<div style="position: relative; flex: 1; display: grid; place-items: center; border: 2px dashed var(--acc); '
        f'border-radius: 10px; background: color-mix(in srgb, var(--soft) 88%, transparent)">'
        f'<div style="position: absolute; top: 20%; display: flex; align-items: center; gap: 8px; height: 34px; '
        f'padding: 0 13px 0 10px; border-radius: 9px; background: var(--card); --ko: var(--card); '
        f'box-shadow: 0 0 0 1.5px var(--acc), 0 12px 26px rgba(10, 14, 20, .28); font-weight: 600; '
        f'transform: rotate(-1.5deg)">{p.st("progress", 17)}NON-14'
        f'<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" style="position: absolute; '
        f'right: 9px; top: 22px"><path d="M5 3l13.500 7.500-6 1.500-2.800 5.700z" fill="var(--ink)" '
        f'stroke="var(--card)" stroke-width="1.500" stroke-linejoin="round"></path></svg></div>'
        f'<span style="padding: 7px 13px; border-radius: 8px; background: var(--card); '
        f'box-shadow: 0 0 0 1px var(--line); font-weight: 600">Below the wiki page</span></div></div>'
    )


def TabsLayout(small=False, mode="Light", dropping=False, saving=False):
    p = Page()
    three = not (small or dropping)
    tabs = mixed_tabs(p, beside=True, with_issue=three)[:-1]
    if not three:
        tabs.insert(1, (p.st("progress", 17), "NON-14"))
    chat = layout_pane(claims_chat(p, small), focused=True)
    article = wiki_page(p, small, beside=True, short=three or small)
    right = [layout_pane(article + (drop_below(p) if dropping else ""))]
    if three:
        right.append(layout_pane(layout_issue(p)))
    body = panes(chat, *right, a=49 if small else 47, b=49)
    over = ""
    if saving:
        label = "Save this layout…"
        field = setup.box("layout", "Name", "Morning", typing=True)
        inner = (title(label) + f'<div style="padding: 18px 20px 22px">{field}</div>'
                 + footer("", "Cancel", f'<button style="{PRIM}">Save</button>'))
        over = veil(dialog(label, 440, inner), 248)
    return window("A conversation, a page and an issue", p, pinned_side(p, small, saved_layout=saving),
                  tabs, body, small, mode, over=over, dragging=dropping)


def TabsDrop():
    return TabsLayout(dropping=True)


def LayoutSave():
    return TabsLayout(saving=True)


# What comes from another AI
BRING = "Bring in from another AI"


def bring_page(p, inner, review=False, mode="Light"):
    trail = [("Chats", "Chats.dc.html"), (BRING, "BringOtherAi.dc.html")]
    if review:
        trail += [("Claude", ""), ("What it knows about me", "")]
    head = bring_in.bring_head(p, trail, pin_menu(p))
    body = column(inner, wide=920 if review else 840, pad=22)
    return window(trail[-1][0], p, sidebar(p, "chats"), [(p.ic("away", 17), BRING, True)],
                  head + body, mode=mode, extra_css=TICKS)


def bring_bar(note, buttons):
    return (
        f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 16px; padding-top: 13px; '
        f'border-top: 1px solid var(--line)"><span style="flex: 1; {SMALL}; {MUT}">{note}</span>{buttons}</div>'
    )


def BringOtherAi():
    p = Page()
    sources = []
    for icon, name, *_ in bring_in.SOURCES:
        selected = name == "Claude"
        label = "On this Mac" if icon == "mac" else name
        item = (
            f'{p.ic(icon, 20, MUT)}<span style="flex: 1; font-size: 15px; font-weight: 600">{label}</span>'
            f'{people._radio_dot(selected)}'
        )
        look = "background: var(--soft); --ko: var(--soft)" if selected else ""
        sources.append(teams.row(item, 48, not sources, look).replace(
            "<li ", f'<li role="radio" aria-checked="{str(selected).lower()}" tabindex="{0 if selected else -1}" ', 1))
    source = people._sec_title("From", top_m=0) + card(sources, "From").replace("<ul ", '<ul role="radiogroup" ', 1)

    rows = []
    for label, note in [
        ("Conversations", "Choose which ones to keep."),
        ("Projects", "Instructions and texts, if they’re in the export."),
        ("What it knows about me", "Ask Claude what it remembers and paste its answer here."),
    ]:
        text = (
            f'<label style="display: flex; align-items: center; gap: 12px; flex: 1">'
            f'{realtick(p, True, label, 17)}<span><strong>{label}</strong><br>'
            f'<span style="{SMALL}; {MUT}">{note}</span></span></label>'
        )
        if label == "What it knows about me":
            text += f'<a href="BringRemembers.dc.html" style="{LINK}">Review the answer…</a>'
        rows.append(teams.row(text, 60, not rows))
    choices = people._sec_title("What to bring in", top_m=22) + card(rows, "What to bring in")
    bar = bring_bar("You’ll review everything before it’s saved.",
                    f'<a href="BringRemembers.dc.html" style="{PRIM}">Continue</a>')
    return bring_page(p, source + choices + bar)


def BringRemembers(mode="Light"):
    p = Page()
    scopes = ("Everybody", "Only this project", "Leave out")
    lines = [
        ("You prefer short answers in plain English.", 0, ""),
        ("You’re moving issues out of Linear.", 1, ""),
        ("You want to see the test results with each change.", 0, ""),
        ("Your email is fred@example.com.", 2, "Looks private · email address"),
        ("A claim ends after 30 quiet minutes.", 1, ""),
        ("Nora designs the phone app.", 2, "Looks private · someone’s name"),
        ("You use a Mac.", 0, ""),
    ]
    toolbar = (
        f'<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 12px">'
        f'<strong style="font-size: 15px">Pasted from Claude</strong><button style="{LINK}">Paste again</button>'
        f'<span style="margin-left: auto; {SMALL}; {MUT}">Project</span>'
        f'{bring_in.proj_pick(p, "Claims and status", "--prog")}</div>'
    )
    rows = []
    for text, choice, private in lines:
        reason = f'<span style="display: block; {SMALL}; color: var(--prog); font-weight: 600">{private}</span>' if private else ""
        item = (
            f'{realtick(p, not private, text, 17)}<span style="flex: 1; min-width: 0">{text}{reason}</span>'
            f'{rad(p, text, scopes[choice], *scopes)}'
        )
        rows.append(teams.row(item, 62 if private else 54, not rows))
    info = (
        f'<p style="margin: 11px 2px 0; {SMALL}; {MUT}">Everybody means all your agents. '
        f'Your agents get these as notes. Only you can turn them into rules.</p>'
    )
    count = sum(not private for _, _, private in lines)
    bar = bring_bar(f"{count} of {len(lines)} selected. You can undo the whole import.",
                    f'<a href="BringOtherAi.dc.html" style="{SEC}">Back</a>'
                    f'<button style="{PRIM}">Bring in {count}</button>')
    return bring_page(p, toolbar + card(rows, "Claude’s answer") + info + bar, review=True, mode=mode)


def BringSetup():
    p = Page()
    team = setup.box("team", "What is it called?", "Nonlinear", wide="300px")
    offer = (
        f'<div style="display: flex; align-items: center; justify-content: space-between; margin-top: 24px; '
        f'padding-top: 16px; border-top: 1px solid var(--line)">'
        f'<a href="BringOtherAi.dc.html" style="display: flex; align-items: center; gap: 7px; font-size: 15px; '
        f'font-weight: 600">{BRING}{far(p)}</a><button style="{QUIET}">Later</button></div>'
    )
    drop = (
        f'<section aria-label="Drop export files" style="display: flex; align-items: center; gap: 14px; '
        f'margin-top: 9px; padding: 16px; border: 1.5px dashed var(--acc); border-radius: 10px; '
        f'background: var(--soft); --ko: var(--soft)">{p.ic("clip", 20, "color: var(--acc)")}'
        f'<p role="status" style="flex: 1; margin: 0; line-height: 1.45">Claude is preparing your file. '
        f'Drop it here when it comes, also days from now.</p><button style="{SEC}">Choose files…</button></section>'
    )
    return setup.start(1, "Your first team", "A team holds projects and issues that belong together. One is enough to start with.",
                       (p, team + offer + drop), "Continue", later=False)


teams31 = [
    [("ProjectWho", "Who can see a project", ProjectWho, False),
     ("ProjectWhoDark", "Who can see a project, dark", lambda: ProjectWho(mode="Dark"), False),
     ("ProjectWhoSmall", "Who can see a project, smallest window", lambda: ProjectWho(True), True)],
    [("TeamBothKinds", "One team, with and without a board of their own", TeamBothKinds, False),
     ("PersonNoProject", "A person you share no project with", PersonNoProject, False)],
    [("LeadAgents", "Agents beside the conversation", LeadAgents, False),
     ("LeadAgentsDark", "Agents beside the conversation, dark", lambda: LeadAgents("Dark"), False)],
    [("LeadAgentOpen", "An agent’s conversation", LeadAgentOpen, False),
     ("LeadHelperOpen", "What a helper was told and what it says", LeadHelperOpen, False),
     ("LeadAgentAsk", "Writing to an agent about its helper", LeadAgentAsk, False),
     ("LeadSideBySide", "Four agents beside the conversation", LeadSideBySide, False)],
    [("ProjectCode", "A project’s folders and repositories", ProjectCode, False),
     ("ChatNewCode", "Code for a new conversation", ChatNewCode, False)],
    [("TabsEverything", "Tabs and pins", TabsEverything, False),
     ("TabsEverythingDark", "Tabs and pins, dark", lambda: TabsEverything(mode="Dark"), False),
     ("TabsEverythingSmall", "Tabs and pins, smallest window", lambda: TabsEverything(True), True)],
    [("TabsRightClick", "A sidebar menu", TabsRightClick, False),
     ("TabsBeside", "A conversation beside a page", TabsBeside, False)],
    [("SidebarOwn", "Moving Docs into Every morning", SidebarOwn, False),
     ("SidebarOwnDark", "Moving Docs into Every morning, dark", lambda: SidebarOwn(mode="Dark"), False),
     ("SidebarOwnSmall", "Moving Docs into Every morning, smallest window", lambda: SidebarOwn(True), True)],
    [("SidebarMenu", "Menus for a place and a section", SidebarMenu, False),
     ("RightClickTab", "The menu of a tab", RightClickTab, False),
     ("RightClickMessage", "Marked words in a message", RightClickMessage, False)],
    [("TabsLayout", "A conversation, a page and an issue", TabsLayout, False),
     ("TabsLayoutDark", "A conversation, a page and an issue, dark", lambda: TabsLayout(mode="Dark"), False),
     ("TabsLayoutSmall", "Two panes and the issue back in the tab row", lambda: TabsLayout(True), True)],
    [("TabsDrop", "Moving an issue below the wiki page", TabsDrop, False),
     ("LayoutSave", "Saving the layout as Morning", LayoutSave, False)],
    [("BringOtherAi", BRING, BringOtherAi, False),
     ("BringRemembers", "What Claude remembers", BringRemembers, False),
     ("BringRemembersDark", "What Claude remembers, dark", lambda: BringRemembers("Dark"), False),
     ("BringSetup", "Waiting for an export during setup", BringSetup, False)],
]
teams31 = [[(name, title, newest(draw), small) for name, title, draw, small in row] for row in teams31]
