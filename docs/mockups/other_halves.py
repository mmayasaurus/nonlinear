"""Answers in the Inbox, work over a list and two ways back into a chat."""
from agent_choices import choice as agent_choice
import automations
import chat_messages as chat
import teams_and_agents as tabs
import workbench as code
from accounts import LINK
from agents_may import value
from board import issue_link
from chats import SMALL, said
from kit import PRIM, SEC, Page, newest, sidebar
from needs_you import LOOK, WELL, news
from routing import card, column
from screens import MUT, top
from teams import form
from together import face
from usage import table


def inbox(p, name, subject, detail, heading, text, controls):
    selected = news(p, "moved", subject, None, "2:41 PM", on=True, said=detail, to=name + ".dc.html")
    rows = selected + "".join(news(p, *item) for item in LOOK)
    earlier = "".join(news(p, *item) for item in WELL)
    left = (f'<section aria-label="Inbox items" tabindex="0" style="flex: 0 0 404px; box-sizing: border-box; '
            f'padding: 16px 10px; border-right: 1px solid var(--line); overflow: auto">'
            f'<h2 style="margin: 0 12px 12px; font-size: 15px">While you were away</h2>'
            f'<h3 style="margin: 8px 12px 4px; {SMALL}; {MUT}">May need a look · {len(LOOK)+1}</h3>{rows}'
            f'<h3 style="margin: 8px 12px 4px; {SMALL}; {MUT}">Went well · {len(WELL)}</h3>{earlier}</section>')
    right = (f'<article style="flex: 1; padding: 34px 44px"><div style="max-width: 580px">'
             f'<div style="display: flex; align-items: center; gap: 14px">{face(p, "Nora", 44)}'
             f'<div><h2 style="margin: 0 0 3px; font-size: 22px">{heading}</h2>'
             f'<a href="ProfileSeen.dc.html" style="{MUT}">Nora</a> <span style="{MUT}">· 2:41 PM</span></div></div>'
             f'<p style="margin: 23px 0; line-height: 1.55; font-size: 15px">{text}</p>{controls}</div></article>')
    bar = top("Inbox", "", f'<button style="{SEC}">{p.ic("check", 16)}Mark all as read</button>')
    return chat.window(p, subject, bar + code.across(left, right), opened=[(p.ic("inbox", 17), "Inbox", True)],
                       side=sidebar(p, "inbox"))


def AskedForAccess():
    p = Page()
    controls = (f'<input aria-label="Reply to Nora" placeholder="Add a reply (optional)" style="box-sizing: border-box; '
                f'width: 100%; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card)">'
                f'<div style="display: flex; gap: 8px; margin-top: 14px"><button style="{PRIM}">Allow</button>'
                f'<button style="{SEC}">Refuse</button></div>')
    return inbox(p, "AskedForAccess", "Nora wants to suggest changes", "How claims work",
                 "Allow Nora to suggest changes?",
                 f'Page · <a href="PageWrite.dc.html" style="{LINK}">How claims work</a><br>'
                 f'<span style="{MUT}">Current access</span> · Can read<br>'
                 f'<span style="{MUT}">Requested access</span> · Can suggest', controls)


def ProjectHandOver():
    p = Page()
    controls = (f'<p style="{SMALL}; {MUT}">Offer expires January 1, 2027 at 2:41 PM</p>'
                f'<div style="display: flex; gap: 8px"><button style="{PRIM}">Accept project</button>'
                f'<button style="{SEC}">Decline</button></div>')
    return inbox(p, "ProjectHandOver", "Nora offered you a project", "Claims and status",
                 "Take over Claims and status?",
                 "If you accept, the project moves to your Mac with its issues, files and history. "
                 "Nora keeps an archived copy. People who share the project get a link to join it here.", controls)


def jobs_window(p, name, inner, count=""):
    body = column(automations.crumb_bar(p, name, count) + inner, wide=840)
    body = body.replace('overflow: hidden;', 'overflow: auto;', 1).replace('<div ', '<div tabindex="0" role="region" aria-label="Long jobs" ', 1)
    return chat.window(p, name, body, opened=[(p.ic("display", 17), "Team settings", True), tabs.chat_tab(p, "Merino")],
                       side=automations.side(p, "team"))


def LongJobNew():
    p = Page()
    examples = [(14, "Two agents could start the same issue.", "High"),
                (17, "A stalled agent could hold an issue indefinitely.", "High"),
                (21, "An import could stop after the first page.", "Medium")]
    trials = [(f'<a {issue_link(n)} style="{LINK}">NON-{n}</a>', risk, level) for n, risk, level in examples]
    text = "What could go wrong if we leave this issue open?"
    fields = (form("Issues", value(p, "Selected issues", "24 issues in Nonlinear"), False, first=True)
              + form("For each issue", f'<input aria-label="For each issue" value="{text}" style="width: 100%; '
                     f'box-sizing: border-box; background: var(--card); border: 1px solid var(--line); '
                     f'padding: 8px 10px; border-radius: 7px">', False)
              + form("Answer", value(p, "Answer columns", "Risk and severity"), False)
              + form("Who does it", agent_choice(p, "A certain agent · Merino", work=True, label=False), False)
              + form("Limit", value(p, "Limit", "10 at a time"), False))
    results = table([("Issue", "90px", 0), ("Risk", "auto", 0), ("Severity", "90px", 0)], trials, 36)
    return jobs_window(p, "Do this for each…", fields +
                       f'<h3 style="margin: 24px 0 10px; font-size: 16px">Trial · First 3 issues</h3>{results}'
                       f'<p style="{SMALL}; {MUT}">21 more runs · Claude, account 1 · about 2% of your plan</p>'
                       f'<div style="display: flex; gap: 8px; justify-content: flex-end"><button style="{SEC}">Cancel</button>'
                       f'<button style="{PRIM}">Run on the other 21 issues</button></div>')


def LongJobs():
    p = Page()
    rows = []
    for job, who, kind, total, finished, status in [
            ("Find risks in open issues", "Merino", "issues", 24, 15, "Running"),
            ("Check the links in each guide", "Shetland", "pages", 12, 8, "Stopped"),
            ("Summarize the changes", "Niddy", "files", 16, 16, "Finished")]:
        action = {"Running": "Stop", "Stopped": "Resume", "Finished": "Show results"}[status]
        border = "border-top: 1px solid var(--line)" if rows else ""
        rows.append(f'<li style="display: flex; align-items: center; gap: 12px; padding: 15px 16px; {border}">'
                    f'{p.av(who, 30)}<div style="flex: 1"><strong>{job}</strong>'
                    f'<div style="margin-top: 4px; {SMALL}; {MUT}">{who} · {finished} of {total} {kind} · {total-finished} left</div></div>'
                    f'<span style="{SMALL}; {MUT}">{status}</span><button aria-label="{action}, {job}" style="{SEC}">{action}</button></li>')
    return jobs_window(p, "Long jobs", card(rows, "Long jobs"), f"{len(rows)} jobs")


def ChatTimeUp():
    p = Page()
    notice = (f'<li role="status" style="padding: 12px 16px; border-radius: 9px; background: var(--well); line-height: 1.5">'
              f'<strong>“Go ahead” ended after 1 hour</strong><br>Merino will ask before the next step in this chat. '
              f'<button style="{LINK}">Use the project’s setting</button></li>')
    foot = chat.work_line(expired=True)
    return chat.window(p, "The hour is up", chat.chat(p, chat.exchange(p, short=True) + [notice], chat.field(p, foot)))


def QuoteGone():
    p = Page()
    excerpt = [(n, text) for _, _, n, text in code.lines(code.CLAIM, 30, 34) if 41 <= n <= 46]
    quote = "".join(code.row(text, (n,)) for n, text in excerpt)
    message = (f'<strong>claims.rs, lines 41 to 46</strong><br><span style="{SMALL}">NON-14 · non-14-single-claim, own copy</span>'
               f'<div style="margin: 9px 0">{code.sheet_(quote, "Original quote", "overflow: auto")}</div>'
               f'What does the second agent see?')
    items = [said(p, "you", message), said(p, "it", "Who claimed the issue, when they claimed it and which issue is free."),
             f'<li role="status" style="display: flex; gap: 12px; align-items: center; {SMALL}; {MUT}">'
             f'{p.ic("file", 16)}These lines have changed since</li>']
    talk = f'<div style="flex: 0 0 546px; min-width: 0; display: flex; border-left: 1px solid var(--line)">{code.chat(p, "merino", items, "Asks before risky actions · project", small=True)}</div>'
    current = "".join(code.row(text.replace("store.next_free(agent)?", "store.next_free_in_project(agent)?"), (n,),
                               more="background: var(--soft)" if 41 <= n <= 46 else "")
                      for _, _, n, text in code.lines(code.CLAIM, 30, 34) if n)
    file = code.area(code.filehead(p, folded=True, right=f'<span style="{SMALL}; {MUT}">Current file</span>'),
                     code.sheet_(current, "Current claims.rs", "overflow: auto"))
    return chat.window(p, "A quote after the code changed", code.head(p, ("chat",)) + code.across(file, talk),
                       opened=[(p.ic("file", 17), "NON-14", True), tabs.chat_tab(p, "Merino")], side=sidebar(p, "board"))


ends31 = [
    [("AskedForAccess", "A request for page access", AskedForAccess, False),
     ("ProjectHandOver", "An offer to take over a project", ProjectHandOver, False)],
    [("LongJobNew", "Review the first three issues", LongJobNew, False),
     ("LongJobs", "Long jobs under Automations", LongJobs, False)],
    [("ChatTimeUp", "An hour of Go ahead has ended", ChatTimeUp, False),
     ("QuoteGone", "The original quote beside the current file", QuoteGone, False)],
]
ends31 = [[(name, title, newest(draw), small) for name, title, draw, small in group] for group in ends31]
