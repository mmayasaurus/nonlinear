"""One choice for settings and work, and the teams kept by that choice."""
from accounts import LINK, footer, title
from chats import SMALL, ring
from daily import DOWN, page
from kit import POP, PRIM, SEC, Page, dialog, newest, veil, wave
from needs_you import TICKS, realtick
from screens import MUT

LINE = "display: flex; align-items: center; gap: 9px"
EDGE = "border-top: 1px solid var(--line)"
NAMES = ("Merino", "Shetland", "Madder", "Jacob", "Weld", "Bobbin", "Niddy")
CREW = [("Distaff", "Claude"), ("Romney", "Claude"), ("Merino", "Claude"),
        ("Shetland", "Claude"), ("Madder", "Codex"), ("Jacob", "Claude"),
        ("Weld", "Codex"), ("Bobbin", "GLM"), ("Niddy", "Gemini")]


def choice(p, value="All agents", work=False, label=True, target=""):
    question = "Who does it" if work else "For"
    to = target or ("AgentsPickWork" if work else "AgentsPick")
    lead = f'<span style="{MUT}; font-weight: 400">{question}</span>' if label else ""
    return (f'<a href="{to}.dc.html" aria-label="{question}: {value}" aria-haspopup="dialog" '
            f'style="{SEC}; {SMALL}; height: 30px; padding: 0 10px">{lead}{value}{DOWN(p, 11)}</a>')


def find(p, words):
    return (f'<label style="{LINE}; height: 32px; padding: 0 10px; border-radius: 7px; border: 1px solid var(--acc)">'
            f'{p.ic("search", 15, MUT)}<input type="search" aria-label="{words}" placeholder="{words}" '
            f'style="background: none; border: 0; padding: 0; min-width: 0; flex: 1"></label>')


def picker(p, work=False, teams=False, small=False, view="", each=False, saved=""):
    heading = "Who does it" if work else "For"
    def entry(mark, label, note="", to="", on=False):
        tag = "a" if to else "label"
        link = f' href="{to}.dc.html"' if to else ""
        end = p.ic("chevron", 13, MUT) if to else realtick(p, on, label)
        if to and on:
            end = p.ic("check", 15, "color: var(--acc)") + end
        if view == "handoff" and note == "Not on shift":
            end = end.replace("<input ", "<input disabled ", 1)
        return (f'<{tag}{link} style="{LINE}; min-height: {29 if small else 33}px; padding: 0 9px; '
                f'border-radius: 6px; {"background: var(--sel)" if on else ""}">{mark}'
                f'<strong style="font-weight: 600">{label}</strong><span style="margin-left: auto; {SMALL}; {MUT}">{note}</span>{end}</{tag}>')
    def link(text, to):
        return f'<a style="{LINK}" href="{to}.dc.html">{text}</a>'
    def destination(name):
        return name + "Work" if work else name
    if view in ("project", "ai", "kind", "except", "single", "handoff"):
        if view == "project":
            options = [("Phone app", "7 agents"), ("Look and feel", "4 agents"), ("Claims and status", "5 agents")]
        elif view == "ai":
            options = [("All Gemini agents", "1 agent"), ("Gemini 3 Pro", "Google"), ("All Claude agents", "5 agents"),
                       ("Opus 5.6", "Anthropic"), ("All Codex agents", "2 agents"), ("GPT-6.3-Astra", "OpenAI")]
        elif view == "kind":
            options = [("Build", "4 agents"), ("Review", "3 agents"), ("Write docs", "2 agents")]
        elif view == "handoff":
            from needs_you import NOW
            options = [(name, state) for name, _, state, *_ in NOW]
        else:
            options = CREW
        section = {"project": "In a project", "ai": "By AI", "kind": "By kind of work",
                   "except": "Except…", "single": "A certain agent", "handoff": "Give NON-17 to…"}[view]
        heading = f"{heading} · {section}"
        names = {"project": NAMES, "ai": ("Niddy",), "kind": NAMES[:4], "except": NAMES[1:], "single": NAMES[:1], "handoff": ("Shetland",)}[view]
        people = view in ("handoff", "single", "except")
        selected = ("Merino",) if view == "except" else names
        items = ""
        for i, (name, note) in enumerate(options):
            mark = p.av(name, 20) if people else p.ic("cloud" if view == "ai" else "list", 17, MUT)
            items += entry(mark, name, note, on=name in selected if people else i == 0)
    elif teams:
        chosen = "".join(f'<span style="{LINE}; gap: 5px">{p.av(n,19)}{n}</span>' for n in ("Merino", "Madder"))
        chosen = f'{p.ic("crew", 16)}{saved}' if saved else f'{chosen}{p.ic("cloud",16)}All Gemini agents'
        items = (f'<div style="{LINE}; padding: 10px 7px; font-weight: 600">{chosen}</div>'
                 f'<div style="padding: 6px 8px; {EDGE}; {SMALL}; {MUT}">Teams</div>')
        if saved:
            items += entry(p.ic("crew", 16, MUT), saved, "3 agents", on=True)
        for team, count in [("Reviewers", "4 agents · 2 people"), ("Phone", "7 agents"), ("Docs", "3 agents · 5 people"),
                            ("Nonlinear", "9 agents · 25 people")]:
            items += entry(p.ic("crew", 16, MUT), team, count)
        items += (f'<div style="{LINE}; padding: 10px 8px">{p.ic("plus", 15, MUT)}{link("New team…", "TeamNewSmall")}'
                  + ("" if saved else f'<span style="margin-left: auto">{link("Save as a team…", "TeamSave")}</span>') + '</div>')
        names = ("Merino", "Madder", "Niddy")
    else:
        items = (entry(p.ic("crew", 17, MUT), "All agents", "9") +
                 entry(wave("--rev", 17), "In a project…", "Phone app", destination("AgentsPickProject"), on=True) +
                 entry(p.ic("crew", 17, MUT), "On a team…", "4 teams", destination("AgentsPickTeams")) +
                 entry(p.ic("cloud", 17, MUT), "By AI", "All Gemini or one model", destination("AgentsPickAI")) +
                 entry(p.ic("list", 17, MUT), "By kind of work", "Build, review, write…", destination("AgentsPickKind")) +
                 f'<div style="margin-top: 5px; padding: 7px 9px 3px; {EDGE}; {SMALL}; {MUT}">Single agents</div>')
        items += "".join(entry(p.av(n, 20), n, ai) for n, ai in CREW)
        names = NAMES
    methods = ""
    single = view in ("single", "handoff")
    if work and not single:
        runs = "1 run" if len(names) == 1 else f"{len(names)} runs"
        estimate = "about 2%" if len(names) == 7 else "less than 1%" if len(names) < 4 else "about 1%"
        methods = "".join(f'<div style="{LINE}; min-height: 32px">{ring(i == (2 if each else 0))}<strong>{name}</strong>'
                          f'<span style="margin-left: auto; {MUT}">{detail}</span></div>'
                          for i, (name, detail) in enumerate([("Whoever is free", "First setting · one run"),
                              ("A certain agent", "One or several in turn"), ("Each of them", f"{runs} each time")]))
        if each:
            methods += f'<p style="{SMALL}; {MUT}; margin: 2px 0 10px">That takes {estimate} of your weekly plans each time.</p>'
        methods += (f'<div style="{LINE}; padding-bottom: 10px; {SMALL}">If nobody is free, wait <button style="{SEC}; height: 26px">1 hour{DOWN(p, 11)}</button>'
                    f'<a href="AgentsWaiting.dc.html" style="{LINK}">then tell me</a></div>')
    if single:
        items = items.replace('type="checkbox"', 'type="radio" name="agent"')
    note = "Only this agent." if single else "Agents you add later count too."
    if view == "handoff":
        note = "Only somebody on shift can take this issue."
    faces = "".join(p.av(n, 19) for n in names)
    except_link = "" if single or view == "except" else f'<a href="{destination("AgentsExcept")}.dc.html" style="{LINK}; margin-left: auto">Except…</a>'
    summary = (f'<div style="{EDGE}; padding: 10px 6px 2px; line-height: 1.5">'
               f'<div style="{LINE}"><strong>{len(names)} {"agent" if len(names) == 1 else "agents"} now</strong><span style="{LINE}; gap: 4px">{faces}</span>'
               f'{except_link}</div>'
               f'<div style="{SMALL}; {MUT}; margin: 5px 0">{", ".join(names)}</div>'
               f'<div style="{LINE}; justify-content: space-between"><span style="{SMALL}; {MUT}">{note}</span>'
               + (f'<a href="TeamChosen.dc.html" style="{PRIM}; height: 29px">Done</a>' if saved else
                  f'<button style="{PRIM}; height: 29px">Done</button>') + '</div></div>')
    return (f'<section role="dialog" aria-label="{heading}" style="{POP}; position: absolute; z-index: 5; '
            f'top: {60 if small else 132}px; left: 50%; transform: translateX(-36%); width: 436px; '
            f'max-height: calc(100% - {80 if small else 156}px); padding: 10px; display: flex; flex-direction: column">'
            f'<header style="padding: 2px 6px 9px; font-weight: 700; font-size: 15px">{heading}</header>{methods}'
            f'{find(p, "Find a team" if teams else "Find an agent" if single or view == "except" else "Find a project, team, AI, kind of work or agent")}'
            f'<div tabindex="0" style="overflow: auto; margin: 6px 0">{items}</div>{summary}</section>')


def pick_page(small=False, mode="Light", teams=False, new="", work=False, view="", each=False, saved=""):
    import rules_page as rules
    from automations import _automations_body, autoframe
    p = Page()
    if work:
        base = autoframe(p, _automations_body(p))
    else:
        body = rules.top_wish(p, scope="Phone app" if not teams else "3 choices", small=small)
        body += rules.every_section(p, small) + rules.protects_section(p, small, "" if teams else "Project")
        base = rules.settings_frame(p, "crew", "rules", "Rules", rules.column(body, small, wide=840),
                                    right=rules.saved(p), small=small)
    over = picker(p, work, teams, small, view, each, saved)
    if new:
        window = title(new) + (f'<div style="padding: 14px 20px 20px"><label style="{LINE}">Name'
                 f'<input value="First readers" style="flex: 1; height: 32px; padding: 0 10px; border: 1px solid var(--acc); '
                 f'border-radius: 7px; background: var(--card)"></label>')
        if new == "New team":
            window += (f'<div style="{LINE}; margin-top: 15px">{choice(p, "All Gemini agents", target="AgentsPickAI")}<a href="AgentsExcept.dc.html" style="{LINK}">Except…</a></div>'
                       f'<p style="{MUT}">Also Merino and Madder. 3 agents now. New Gemini agents join too.</p>'
                       f'<button style="{LINK}">Add people…</button>')
        window += '</div>' + footer("You can find it in Teams.", "Cancel", f'<a href="AgentsPickTeamNew.dc.html" style="{PRIM}">Save team</a>')
        over += veil(dialog(new, 470, window), 255).replace("z-index: 3", "z-index: 6")
    return page(new or "Choose agents", p, base + over, small, mode=mode, extra_css=TICKS)


def waiting():
    from automations import autoframe, _automations_body
    p = Page()
    note = (f'<div style="{LINE}; margin: 18px 24px 0; border: 1px solid var(--line); padding: 14px; border-radius: 9px">'
            f'{p.ic("away", 20, MUT)}<span style="flex: 1"><strong>Waiting for an agent in Phone app</strong><br>'
            f'Nobody is free. In 1 hour this goes to Waiting on you. No other agent will get it.</span>'
            f'{choice(p, "Whoever is free · Phone app", work=True)}</div>')
    return page("Waiting for an agent", p, autoframe(p, note + _automations_body(p)))


def team_page(state=""):
    from routing import card, column
    from settings_list import settings_frame
    from teams import row
    from tools_more import sec_h
    p = Page()
    uses = [("Look and feel", "Can read the project", "ProjectWho"), ("Permissions", "Can change labels", "AgentsChange"),
            ("How claims work", "Can suggest changes", "PageShareAgents"), ("Rules", "Ask before adding a package", "RulePage"),
            ("Review before pull requests", "Whoever is free", "Reviewers")]
    links = card([row(f'<a style="{LINE}; width: 100%" href="{to}.dc.html"><strong>{name}</strong>'
                      f'<span style="{MUT}; margin-left: auto">{what}</span>{p.ic("chevron", 14, MUT)}</a>', first=i == 0)
                  for i, (name, what, to) in enumerate(uses)], "Used in 5 places")
    body = (f'<div style="{LINE}"><strong style="font-size: 18px">Reviewers</strong><span style="{MUT}">4 agents · 2 people</span>'
            f'<a href="TeamNewSmall.dc.html" style="{SEC}; margin-left: auto">New team…</a></div>'
            + sec_h("Who belongs here") + card([
                row(choice(p, "All Gemini agents") + p.av("Merino") + "Merino" + p.av("Madder") + "Madder" + p.av("Jacob") + "Jacob" +
                    f'<a href="AgentsExcept.dc.html" style="{LINK}">Except…</a>', first=True),
                row('Captain and one other person' + f'<button style="{LINK}; margin-left: auto">Change…</button>')], "Members")
            + f'<p style="{MUT}">New Gemini agents join automatically. The team has no issues yet.</p>'
            + sec_h("Used in 5 places") + links +
            f'<p style="{MUT}">Permissions apply to 4 agents. 2 people in this team aren’t affected.</p>' +
            f'<div style="{LINE}; margin-top: 20px"><a style="{SEC}" href="TeamTrashUses.dc.html">Move to Trash…</a>'
            f'<span style="margin-left: auto">Add Shetland</span>{p.av("Shetland")}<span style="{SMALL}; {MUT}">Can read Look and feel, change labels and suggest edits.</span>'
            f'<button style="{PRIM}">Add</button></div>')
    over = ""
    if state == "trash":
        box = title("Move Reviewers to the Trash?", "These five places will need a new choice. Until then, its rules still apply to the 4 agents in it.")
        over = veil(dialog("Move Reviewers to the Trash?", 540, box + f'<div style="padding: 16px 20px">{links}</div>' +
                    footer("Nobody gains access.", "Cancel", f'<a href="TeamGone.dc.html" style="{SEC}">Move to Trash</a>')), 180)
    return page("Teams · Reviewers", p, settings_frame(p, "crew", "teams", "Teams", column(body, wide=850).replace("overflow: hidden", "overflow: auto", 1)) + over)


def team_setting(gone=False):
    import rules_page as rules
    p = Page()
    part = (f'The team Reviewers is in the Trash. Its rules still apply to the 4 agents that were in it. <a style="{LINK}" href="AgentsPickTeams.dc.html">Choose again</a>'
            if gone else choice(p, "First readers", target="AgentsPickTeams") +
            f'<span style="{MUT}">3 agents now · Merino, Madder and Niddy</span>')
    body = (f'<div style="{LINE}; margin-bottom: 12px">{part}</div>'
            + rules.every_section(p) + rules.protects_section(p))
    return page("Rules for a team", p, rules.settings_frame(p, "crew", "rules", "Rules", rules.column(body, wide=840)))


picks = [
    [("AgentsPick", "For", pick_page, False), ("AgentsPickDark", "For, dark", lambda: pick_page(mode="Dark"), False),
     ("AgentsPickSmall", "For, small window", lambda: pick_page(True), True)],
    [("AgentsPickWork", "Who does it", lambda: pick_page(work=True), False),
     ("AgentsPickTeams", "Teams in the picker", lambda: pick_page(teams=True), False),
     ("TeamNewSmall", "New team over the picker", lambda: pick_page(teams=True, new="New team"), False),
     ("TeamSave", "Save as a team", lambda: pick_page(teams=True, new="Save as a team"), False),
     ("AgentsPickTeamNew", "Back in the picker, the new team chosen", lambda: pick_page(teams=True, saved="First readers"), False)],
    [("AgentsWaiting", "Nobody is free", waiting, False),
     ("AgentsPickProject", "Agents in a project", lambda: pick_page(view="project"), False),
     ("AgentsPickAI", "By AI or model", lambda: pick_page(view="ai"), False),
     ("AgentsPickKind", "By kind of work", lambda: pick_page(view="kind"), False),
     ("AgentsExcept", "Except one agent", lambda: pick_page(view="except"), False),
     ("AgentsPickOne", "A single named agent", lambda: pick_page(work=True, view="single"), False)],
    [("AgentsPickProjectWork", "Who does it · project", lambda: pick_page(work=True, view="project"), False),
     ("AgentsPickTeamsWork", "Who does it · team", lambda: pick_page(work=True, teams=True, each=True), False),
     ("AgentsPickAIWork", "Who does it · AI or model", lambda: pick_page(work=True, view="ai"), False),
     ("AgentsPickKindWork", "Who does it · kind of work", lambda: pick_page(work=True, view="kind"), False),
     ("AgentsExceptWork", "Who does it · exceptions", lambda: pick_page(work=True, view="except"), False)],
    [("TeamChosen", "A team chosen on Rules", team_setting, False),
     ("TeamUses", "Teams · Used in 5 places", team_page, False),
     ("TeamTrashUses", "Before a team goes to the Trash", lambda: team_page("trash"), False),
     ("TeamGone", "A choice in the Trash", lambda: team_setting(True), False)],
]
def with_rules(draw):
    def run():
        from rules_page import _told
        return _told(newest(draw))()
    return run


picks = [[(n, t, with_rules(draw), small) for n, t, draw, small in line] for line in picks]
