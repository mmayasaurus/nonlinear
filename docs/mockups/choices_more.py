"""The other end of a choice in setup, Permissions and Project settings."""
from accounts import LINK, MONO, footer, title
from agent_choices import EDGE, LINE, choice, find
from agents_may import value
from bring_in import bring_head
from chats import SMALL
from daily import page
from keys import rad
from kit import PRIM, SEC, Page, dialog, main, newest, sidebar, veil
from needs_you import TICKS, realtick
from routing import card, column
from screens import MUT
from teams import row
from tools_more import sec_h


def ProjectImportedChats():
    p = Page()
    back = "ProjectSettings.dc.html"
    head = bring_head(p, [("Settings of Look and feel", back), ("Imported chats", "")],
                      f'<strong>12 of 40 ticked</strong>')
    toolbar = (f'<div style="{LINE}; margin-bottom: 12px">{find(p, "Search titles and words")}'
               f'<button style="{SEC}">All 40</button><button style="{SEC}">None</button>'
               f'<span style="margin-left: auto; {MUT}">Ticked chats first</span></div>')
    grid = "display: grid; grid-template-columns: 22px 1fr 140px 130px; align-items: center; gap: 10px; padding: 0 16px"
    # The first twelve lines are all the current grants. This is a full page, so the list scrolls.
    conversations = [
        ("Which colors work on a dark background?", "Anthropic", "December 18"),
        ("Type sizes for the smallest window", "OpenAI", "December 18"),
        ("A calmer board for a busy day", "Google", "December 17"),
        ("When should a label have a color?", "OpenAI", "December 17"),
        ("How to show the focus ring", "Anthropic", "December 16"),
        ("A shorter way to say what changed", "Google", "December 16"),
        ("Compare the two sidebars", "OpenAI", "December 15"),
        ("Spacing between lines", "Anthropic", "December 15"),
        ("Keyboard shortcuts for the board", "Google", "December 14"),
        ("What an empty project looks like", "OpenAI", "December 14"),
        ("Review the new icons", "Anthropic", "December 14"),
        ("A smaller toolbar for the phone", "Google", "December 13"),
        ("Notes from the first walkthrough", "Anthropic", "December 13"),
        ("New ideas for the start page", "OpenAI", "December 12"),
        ("Short dates on narrow cards", "Google", "December 12"),
        ("Compare the two empty states", "Anthropic", "December 11"),
        ("When to hide the sidebar", "OpenAI", "December 11"),
        ("Colors for a selected row", "Google", "December 10"),
        ("New shortcuts for moving cards", "Anthropic", "December 10"),
        ("How to describe changes to a page", "OpenAI", "December 9"),
        ("Which buttons belong in the title bar?", "Google", "December 9"),
        ("Light and dark window borders", "Anthropic", "December 8"),
        ("What to show while a page opens", "OpenAI", "December 8"),
        ("Make status marks easier to tell apart", "Google", "December 7"),
        ("Long team names in the switcher", "Anthropic", "December 7"),
        ("Spacing in a list of labels", "OpenAI", "December 6"),
        ("Where does search belong?", "Google", "December 6"),
        ("Larger text in the issue list", "Anthropic", "December 5"),
        ("How much fits in a phone window?", "OpenAI", "December 5"),
        ("Read the board with VoiceOver", "Google", "December 4"),
        ("How to show a saved choice", "Anthropic", "December 4"),
        ("Three ways to group a long list", "OpenAI", "December 3"),
        ("Make the project mark smaller", "Google", "December 3"),
        ("Should the toolbar stay in view?", "Anthropic", "December 2"),
        ("Compare the new typefaces", "OpenAI", "December 2"),
        ("Notes on the first prototype", "Google", "December 1"),
        ("How to show a comment on code", "Anthropic", "December 1"),
        ("Test the layout without color", "OpenAI", "November 30"),
        ("Contrast of inactive buttons", "Google", "November 30"),
        ("Ideas for the project page", "Anthropic", "November 29"),
    ]
    rows = [f'<li style="{grid}; height: 34px; background: var(--well); {SMALL}; font-weight: 600">'
            f'<span></span>Conversation<span>Company</span><span>Brought in</span></li>']
    for i, (name, company, day) in enumerate(conversations):
        rows.append(f'<li><label style="{grid}; {EDGE}; min-height: 40px">{realtick(p, i < 12, name, 17)}'
                    f'<strong style="font-weight: 600">{name}</strong><span style="{MUT}">{company}</span>'
                    f'<span style="{MUT}; {SMALL}">{day}</span></label></li>')
    body = (f'<div style="width: 920px; max-width: 95%; margin: 18px auto; min-height: 0; display: flex; flex-direction: column">'
            f'{toolbar}<div role="region" tabindex="0" aria-label="40 imported chats" style="min-height: 0; overflow: auto">'
            f'{card(rows, "Imported chats")}</div>'
            f'<div style="{LINE}; {EDGE}; padding: 14px 0 0"><span style="flex: 1">{p.ic("seal", 16, MUT)} '
            f'A tick lets agents in Look and feel search this chat only.</span><a style="{SEC}" href="{back}">Cancel</a>'
            f'<a style="{PRIM}" href="{back}">Save choices</a></div></div>')
    return page("Imported chats", p, sidebar(p, "Look and feel") + main(head + body), extra_css=TICKS)


def AgentsChange(scope="All agents", expanded=False):
    from settings_list import settings_frame
    p = Page()
    rows = []
    for name, now, setting in [
        ("Ordinary issue labels", "Yes", "No" if scope == "Phone app" else "Default"),
        ("Issue title and description", "Yes", "Default"), ("Status by hand", "No", "Default"),
        ("Type and owners", "No", "Default"), ("Done means and proof", "No", "Default"),
        ("Order of issues", "No", "Default"), ("Priority and due date", "Yes", "Default"),
        ("Area, estimate and start date", "Yes", "Default"), ("Cycle and flagged issues", "No", "Default"),
        ("Project, milestone and parent", "Yes", "Default"), ("Project and team settings", "No", "Default"),
        ("Rename a canvas or choose a design", "No", "Default"),
        ("Remove the owner’s check label", "No", "Default"), ("Crew settings", "No", "Default"),
        ("Shared brain", "No", "Default"), ("Move to Trash", "No", "Default")]:
        project_rule = name == "Ordinary issue labels" and scope != "All agents"
        source = "Phone app" if project_rule else "All agents"
        effective = "No" if project_rule else now
        rows.append(row(f'<strong style="flex: 1; font-weight: 600">{name}</strong>'
                        f'<span style="width: 110px; {MUT}">{now}</span>'
                        f'<span style="width: 190px">{effective} · {source}</span>'
                        f'<span style="width: 105px">{value(p, name, setting)}</span>'
                        f'<button style="{LINK}; {SMALL}">Reset</button>', 43, not rows))
    more = "Show fewer" if expanded else f"Show {len(rows) - 5} more"
    controls = [("All agents", "AgentsChange"), ("Phone app", "AgentsChangeProject"), ("Madder", "AgentsChangeAgent")]
    current = dict(controls)[scope]
    toggle = current if expanded else current + "All"
    links = "".join(f'<a href="{to}.dc.html" style="{LINK}">{name}</a>' for name, to in controls if name != scope)
    listing = card(rows if expanded else rows[:5], "What agents may change")
    body = (f'<div style="{LINE}"><h2 style="font-size: 18px">What agents may change in Nonlinear</h2>'
            f'<span style="margin-left: auto">{choice(p, scope)}</span></div>'
            f'<p style="margin: 0 0 18px; {MUT}">Start with all agents. A project can differ, then a single agent. The nearest choice counts.</p>'
            f'<div style="{LINE}; padding: 0 16px 8px; {MUT}; {SMALL}"><span style="flex: 1">What may change</span>'
            f'<span style="width: 110px">Default</span><span style="width: 190px">In effect now</span>'
            f'<span style="width: 161px">Your choice</span></div><div tabindex="0" style="max-height: 320px; overflow: auto">{listing}</div>'
            f'<div style="{LINE}; margin: 10px 0 18px"><a style="{LINK}" href="{toggle}.dc.html">{more}</a>'
            f'<span style="margin-left: auto; {MUT}">Also see</span>{links}</div>'
            f'{sec_h("Only you can do these")}'
            f'<p style="line-height: 1.65">Give rights. That includes adding an agent to a team or project that has more of them.<br>'
            f'Answer a window of the Mac. Only you can confirm what macOS asks.</p>'
            f'<a style="{LINK}" href="AgentsMay.dc.html">What agents can do without asking</a>')
    return page("What agents may change", p, settings_frame(p, "prefs", "permissions", "Permissions", column(body, wide=840).replace("overflow: hidden", "overflow: auto", 1)))


def memory():
    from settings_list import settings_frame
    p = Page()
    body = (f'<div style="{LINE}">{choice(p, "Phone app")}<span style="{MUT}">7 agents now · Default from All agents</span></div>'
            + sec_h("Memory") + card([
                row(f'<strong style="flex: 1">Use memory</strong>{rad(p, "Memory", "Default", "Default", "On", "Off")}', first=True),
                row(f'<span style="flex: 1">Codex shares one memory across all projects.</span><button style="{LINK}">Reset</button>')], "Memory")
            + sec_h("What agents know") + card([
                row(f'<strong style="flex: 1">About you</strong>{choice(p)}', first=True),
                row(f'<strong style="flex: 1">What to know about Phone app</strong>{choice(p, "Phone app")}')], "What agents know"))
    return page("Memory and what agents know", p, settings_frame(p, "crew", "memory", "Memory", column(body)))


def hooks(p):
    events = ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure",
              "Stop", "SubagentStart", "SubagentStop", "SessionEnd"]
    lines = []
    for event in events:
        detail = "Bash only · in the background · " if event == "PreToolUse" else ""
        seconds = 3 if event == "SessionEnd" else 5
        lines.append(row(f'<code style="flex: 1; {MONO}">{event}</code><span style="{MUT}">{detail}{seconds} seconds</span>',
                         34, not lines))
    body = (title("Add 9 hooks to Claude Code?", "In ~/.claude/settings.json. Everything else stays as it is.") +
            f'<div style="padding: 6px 20px 16px"><p>Each of these runs the same command.</p>'
            f'<code style="{MONO}">non hook --program claude 2&gt;/dev/null || true</code>'
            + sec_h("When it runs", "Time allowed") + card(lines, "Claude Code hooks") + '</div>' +
            footer("No changes yet.", "", f'<a href="BasicsJobCheck.dc.html" style="{SEC}">Back</a>'))
    return veil(dialog("Claude Code hooks", 600, body), 128)


def invite(p, taking=False):
    step, back, question = (("Check who you join", "TakeInvitation", "What can the other person see if I join?")
                            if taking else ("Compare the six digits", "InviteWalk", "How do I check the digits before I share?"))
    body = (title("Ask an agent", step) + f'<div style="padding: 12px 20px">{choice(p, "Merino", work=True, target="AgentsPickOne")}'
            f'<p style="line-height: 1.5">Only the step and your question go along. The invitation and its digits stay here.</p>'
            f'<textarea aria-label="Question" style="box-sizing: border-box; width: 100%; height: 72px; border-radius: 8px; '
            f'padding: 10px; border: 1px solid var(--acc); background: var(--card)">{question}</textarea></div>'
            + footer("", "", f'<a href="{back}.dc.html" style="{SEC}">Cancel</a><button style="{PRIM}">Ask Merino</button>'))
    return veil(dialog("Ask about this step", 510, body), 240)


def more():
    import people
    import setup_rest
    import workbench as code
    import workbench_more as questions
    return [
        [("CodeJoinProposal", "Review the proposed join", lambda: code.CodeBoth(True), False),
         ("CodeJoinOld", "The file changed again", lambda: code.CodeBoth(True, True), False),
         ("AskAnotherWay", "Refuse with a reason", lambda: questions.AskUnknown(True), False)],
        [("CodeSendResult", "Send a test result", lambda: code.CodeTests(True), False),
         ("CodePassedSince", "A test passed since the note", lambda: code.CodeTests(True, True), False),
         ("CodeSendRemark", "Send a remark from the editor", lambda: code.CodeError(True), False),
         ("CodeFixOld", "A correction for an older version", lambda: code.CodeError(stale=True), False)],
        [("AgentsChange" + suffix + ("All" if expanded else ""), "What agents may change · " + scope + (" · all choices" if expanded else ""),
          lambda scope=scope, expanded=expanded: AgentsChange(scope, expanded), False)
         for scope, suffix in [("All agents", ""), ("Phone app", "Project"), ("Madder", "Agent")] for expanded in [False, True]],
        [("MemoryAgents", "Memory and what agents know", memory, False),
         ("ProjectImportedChats", "Which imported chats agents can search", ProjectImportedChats, False)],
        [("HooksClaude", "Preview the Claude Code hooks", setup_rest._setup_rest_told(lambda: setup_rest.BasicsJobCheck(preview=True)), False),
         ("InviteAsk", "Ask about comparing the six digits", people._wrap_draw(lambda: people.InviteWalk(ask=True)), False),
         ("TakeInvitationAsk", "Ask about joining", people._wrap_draw(lambda: people.TakeInvitation(ask=True)), False)],
    ]


examples = [[(n, t, newest(draw), small) for n, t, draw, small in line] for line in more()]
