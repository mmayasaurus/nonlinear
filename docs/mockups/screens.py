"""All the other screens."""
from kit import *
from board import ISS, chip, file_link, link

MUT = "color: var(--mut)"
def H2(t, extra=""): return f'<h2 style="margin: 0; font-size: 15px; font-weight: 700; {extra}">{t}</h2>'
def top(title, sub="", right=""):
    s = f'<p style="margin: 0; {MUT}">{sub}</p>' if sub else ""
    return f'<header style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; min-height: 56px; box-sizing: border-box; padding: 12px 18px; border-bottom: 1px solid var(--line)"><h1 style="margin: 0; font-size: 17px; font-weight: 700">{title}</h1>{s}<div style="margin-left: auto; display: flex; gap: 8px">{right}</div></header>'

def fchip(p, ic, name, note, to=""):
    """`to`: another drawing than the one of the file itself."""
    return f'<a {link(to) or file_link(name)} style="--ko: var(--card); display: inline-flex; align-items: center; gap: 10px; padding: 8px 13px 8px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); line-height: 1.25">{p.ic(ic,22,"color: var(--acc)")}<span><span style="font-weight: 600">{name}</span><br><span style="font-size: 13px; {MUT}">{note}</span></span></a>'

# ------------------------------------------------ All issues
def List():
    p = Page()
    def row(n, st, pr, title, proj, right, agent="", when="Today"):
        c = dict(PROJ)[proj]
        return f"""<a href="Issue.dc.html" style="display: flex; align-items: center; gap: 12px; min-height: 40px; box-sizing: border-box; padding: 4px 18px; border-bottom: 1px solid var(--line)">
{p.pri(pr)}<span style="width: 58px; font-size: 13px; {MUT}">NON-{n}</span>{p.st(st)}<span style="flex: 1 1 240px; min-width: 0; font-weight: 500">{title}</span>{right}
<span style="display: inline-flex; align-items: center; gap: 6px; width: 142px; font-size: 13px; {MUT}"><svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" style="flex: none; color: var({c})"><path d="M4.2 14.5c2.3-7.300 5-8 6.700-3.600 1.700 4.400 4.200 5.500 6.200.9.600-1.500 1.600-2.800 3.100-3.600" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"></path></svg>{proj}</span>
<span style="display: flex; align-items: center; gap: 7px; width: 98px; font-size: 13px">{agent and p.av(agent,20) + agent}</span><span style="width: 62px; text-align: right; font-size: 13px; {MUT}">{when}</span></a>"""
    def grp(st, n, rows):
        return f'<section><h2 style="--ko: var(--well); margin: 0; display: flex; align-items: center; gap: 9px; height: 36px; padding: 0 18px; background: var(--well); font-size: 14px; font-weight: 600">{p.st(st)}{STAT[st][0]}<span style="font-weight: 400; {MUT}">{n}</span></h2>{"".join(rows)}</section>'
    g = [
     grp("stuck", 1, [row(21,"stuck","high",ISS[21][2],"Claims and status",chip(p,"undo","Failed 3 times","--stuck",600),"Weld")]),
     grp("progress", 4, [
       row(14,"progress","urgent",ISS[14][2],"Claims and status",chip(p,"pr","Checks running"),"Merino"),
       row(15,"progress","high",ISS[15][2],"Claims and status",chip(p,"waiting","Waiting on you","--ask",600),"Jacob"),
       row(33,"progress","medium",ISS[33][2],"Claims and status","","Bobbin"),
       row(34,"progress","medium",ISS[34][2],"Claims and status","","Niddy")]),
     grp("review", 3, [
       row(12,"review","medium",ISS[12][2],"Claims and status",chip(p,"check","Clean, ready to merge","--done",600),"Shetland"),
       row(9,"review","low",ISS[9][2],"Look and feel",chip(p,"comment","2 comments to answer","--prog",600),"Romney"),
       row(28,"review","medium","Work without the internet, catch up later","Phone app",chip(p,"pr","Checks running"),"Madder","Yesterday")]),
     grp("merged", 2, [
       row(6,"merged","high",ISS[6][2],"Claims and status",chip(p,"proof","Show an undo on a real board","--merg",600),"Merino","Yesterday"),
       row(3,"merged","urgent",ISS[3][2],"Claims and status",chip(p,"proof","Show a restored copy","--merg",600),"Romney","Tuesday")]),
     grp("todo", 7, [
       row(17,"todo","high",ISS[17][2],"Claims and status",""),
       row(23,"todo","medium",ISS[23][2],"GitHub",""),
       row(19,"todo","medium",ISS[19][2],"Claims and status",chip(p,"blocked","Waits for NON-21")),
       row(35,"todo","high",ISS[35][2],"Claims and status",chip(p,"blocked","Waits for 3 issues")),
       row(36,"todo","medium",ISS[36][2],"Claims and status",chip(p,"blocked","Waits for NON-35")),
       row(18,"todo","high","Answer a question from the lock screen","Phone app",""),
       row(26,"todo","medium","A calendar that shows due dates and night shifts","Look and feel","")]),
    ]
    vb = viewbar(p,"list")
    body = sidebar(p,"list") + main(top("All issues","17 open across 4 projects",f'<button style="{PRIM}">{p.ic("plus",16)}New issue</button>') + vb + "".join(g))
    return wrap("All issues", body, p, W, 900, APP)
W = 1440

# ------------------------------------------------ One issue
def issue_inner(p):
    """What the page of one issue shows, without the window around it."""
    def proof(done, t, note):
        box = p.st("done",20) if done else p.st("todo",20)
        return f'<li style="display: flex; gap: 11px; padding: 11px 0; border-bottom: 1px solid var(--line)">{box}<span style="flex: 1"><span style="font-weight: 600">{t}</span><br><span style="font-size: 13px; {MUT}">{note}</span></span></li>'
    def ev(a, t, when): return f'<li style="display: flex; align-items: center; gap: 10px">{p.av(a,22)}<span style="flex: 1">{t}</span><span style="font-size: 13px; {MUT}">{when}</span></li>'
    def prop(k, v): return f'<div style="display: flex; align-items: center; gap: 10px; min-height: 32px"><dt style="width: 78px; {MUT}">{k}</dt><dd style="margin: 0; flex: 1; display: flex; align-items: center; gap: 8px; font-weight: 500">{v}</dd></div>'
    content = f"""<article style="flex: 999 1 520px; min-width: 0; box-sizing: border-box; padding: 26px 40px 30px; display: flex; flex-direction: column; gap: 22px">
<div style="display: flex; flex-direction: column; gap: 9px"><h1 style="margin: 0; font-size: 26px; line-height: 1.2; font-weight: 700; text-wrap: balance">Two agents can’t claim the same issue</h1>
<p style="margin: 0; max-width: 66ch; font-size: 15px; line-height: 1.55">Today an agent checks who owns an issue, then takes it. If two do that at the same moment, both think they won. Make it one step: the first agent gets the issue and the second is told who has it.</p></div>
<section>{H2("Done means")}<ul style="list-style: none; margin: 4px 0 0; padding: 0">
{proof(True,"The second agent is refused, with the owner’s name","Test run attached by Merino, 9 minutes ago")}
{proof(True,"A claim is saved even if the app closes mid-way","Recording attached by Merino, 6 minutes ago")}
{proof(False,"200 claims at once give exactly one owner each","Not tested yet")}</ul></section>
<section><div style="display: flex; align-items: center; justify-content: space-between">{H2("Files")}<button style="{SEC}; height: 30px">{p.ic("clip",16)}Attach</button></div><div style="margin-top: 9px; display: flex; flex-wrap: wrap; gap: 9px">{fchip(p,"table","claim-test.csv","Merino, 9 min ago")}{fchip(p,"film","app-closes-mid-claim.mov","Merino, 6 min ago")}{fchip(p,"proof","who-has-it.png","You, 1 hour ago")}</div></section>
<section>{H2("Handoff notes")}<dl style="margin: 8px 0 0; display: grid; grid-template-columns: 78px minmax(0, 1fr); gap: 7px 14px; line-height: 1.5">
<dt style="{MUT}">Tried</dt><dd style="margin: 0">Checking twice before claiming. Still let two through when both were fast.</dd>
<dt style="{MUT}">Works</dt><dd style="margin: 0">Letting the database refuse the second claim.</dd>
<dt style="{MUT}">Next</dt><dd style="margin: 0">Run 200 claims at once and attach the result.</dd></dl></section>
<section>{H2("Activity")}<ol style="list-style: none; margin: 10px 0 0; padding: 0; display: flex; flex-direction: column; gap: 10px">
{ev("Merino","Merino claimed this and opened pull request 33","12 min ago")}
{ev("Madder","Madder gave a second opinion: “Let the database decide.”","30 min ago")}
{ev("Fred","You set this to urgent","1 hour ago")}</ol>
<div style="margin-top: 14px; display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card)"><label for="cm" style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)">Comment</label><input id="cm" placeholder="Leave a comment, or @mention an agent" style="flex: 1; min-width: 0; height: 32px; border: 0; background: none; outline-offset: 4px"><button style="{SEC}">{p.ic("send",16)}Send</button></div></section></article>"""
    side = f"""<aside style="--ko: var(--panel); flex: 1 1 300px; box-sizing: border-box; padding: 24px 20px; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 20px">
<section style="padding: 14px; border-radius: 9px; background: var(--well); --ko: var(--well)"><div style="display: flex; align-items: center; gap: 12px">{p.av("Merino",44)}<div><div style="font-size: 15px; font-weight: 700">Merino has this</div><div style="font-size: 13px; {MUT}">Working, heard from 20 seconds ago</div></div></div>
<p style="margin: 11px 0 0; font-size: 13px; {MUT}">If Merino goes quiet for 30 minutes, the claim ends and these notes go to the next agent.</p></section>
<div style="display: flex; flex-wrap: wrap; gap: 8px"><button style="{SEC}">{p.ic("crew",16)}Second opinion</button><button style="{SEC}">{p.ic("pause",16)}Pause</button></div>
<dl style="margin: 0; display: flex; flex-direction: column; gap: 2px">
{prop("Status", p.st("progress") + "In progress")}{prop("Priority", p.pri("urgent") + "Urgent")}{prop("Project","Claims and status")}{prop("Blocks","NON-17")}{prop("Time spent","1 hr 40 min")}</dl>
<section style="display: flex; flex-direction: column; gap: 9px; padding-top: 18px; border-top: 1px solid var(--line)">{H2("Pull request 33")}
{chip(p,"check","5 of 6 checks passed","--done",600)}{chip(p,"away","1 check still running")}{chip(p,"comment","1 review comment to answer","--prog",600)}
<p style="margin: 0; font-size: 13px; {MUT}">Merges once every check passes and every comment is answered.</p></section></aside>"""
    crumb = f'<header style="display: flex; align-items: center; gap: 8px; height: 48px; box-sizing: border-box; padding: 0 18px; border-bottom: 1px solid var(--line)"><a href="FlagsBoard.dc.html" style="{MUT}">Claims and status</a><span style="{MUT}; display: flex">{p.ic("chevron",14)}</span><span style="font-weight: 600">NON-14</span><button aria-label="More actions" style="margin-left: auto; width: 32px; height: 32px; display: grid; place-items: center; border: 0; background: none">{p.ic("more")}</button></header>'
    return crumb + f'<div style="flex: 1; display: flex; flex-wrap: wrap">{content}{side}</div>'
def Issue():
    p = Page()
    inner = issue_inner(p)
    return wrap("One issue", sidebar(p,"board") + main(inner), p, W, 900, APP)

# ------------------------------------------------ Waiting on you
def Waiting():
    p = Page()
    def q(a, n, t, when, on=False, kind="--mut"):
        return f'<a href="Waiting.dc.html" {"aria-current=\"true\"" if on else ""} style="display: flex; gap: 12px; padding: 13px 14px; border-radius: 9px; {"background: var(--sel)" if on else ""}">{p.av(a,32)}<span style="flex: 1; min-width: 0"><span style="display: flex; justify-content: space-between; font-size: 13px; {MUT}"><span>{a}, NON-{n}</span><span>{when}</span></span><span style="display: block; margin-top: 2px; font-weight: 600; line-height: 1.35">{t}</span></span></a>'
    def opt(t, d, best=False):
        tag = '<span style="font-size: 13px; font-weight: 600; color: var(--acc)">Jacob’s pick</span>' if best else ""
        return f'<button style="display: flex; flex-direction: column; gap: 3px; padding: 14px 16px; text-align: left; border: 1px solid var({"--acc" if best else "--line"}); border-radius: 9px; background: var({"--soft" if best else "--card"})"><span style="display: flex; justify-content: space-between; gap: 12px"><span style="font-size: 15px; font-weight: 700">{t}</span>{tag}</span><span style="{"color: var(--ink)" if best else MUT}">{d}</span></button>'
    left = f"""<section aria-label="Questions" style="flex: 1 1 350px; box-sizing: border-box; padding: 12px 10px; border-right: 1px solid var(--line); display: flex; flex-direction: column; gap: 2px">
{q("Jacob",15,"Should answered questions stay in the inbox for a day?","8 min",True)}{q("Weld",21,"The import failed three times. Keep trying, or hand it over?","25 min")}{q("Romney",9,"Which pencil line do you like: thin or medium?","1 hr")}{q("Merino",6,"OK to remove 3 finished worktrees? All of it is merged.","2 hr")}
<p style="margin: 14px 14px 0; font-size: 13px; {MUT}">Nobody is standing still. Each agent moved on to other work while it waits.</p></section>"""
    right = f"""<article style="flex: 999 1 480px; min-width: 0; box-sizing: border-box; padding: 34px 44px; display: flex; flex-direction: column; gap: 22px">
<div style="display: flex; align-items: center; gap: 14px">{p.av("Jacob",52)}<div><div style="font-size: 15px; font-weight: 700">Jacob is asking</div><a href="Issue.dc.html" style="{MUT}; text-decoration: underline">NON-15, Waiting on you inbox</a></div></div>
<div style="max-width: 62ch"><h2 style="margin: 0; font-size: 25px; line-height: 1.22; font-weight: 700; text-wrap: balance">Should answered questions stay in the inbox for a day?</h2>
<p style="margin: 10px 0 0; font-size: 15px; line-height: 1.55">Keeping them makes it easy to change your mind. Removing them right away keeps the list short. I’d keep them, greyed out at the bottom, so they never get in your way.</p></div>
<div style="max-width: 640px; display: flex; flex-direction: column; gap: 9px">
{opt("Keep them for a day","Greyed out at the bottom, then gone.",True)}{opt("Remove them right away","You can still find them under Decisions.")}
<div style="display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 16px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)"><label for="own" style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)">Your own answer</label><input id="own" placeholder="Or say it your way" style="flex: 1; min-width: 0; height: 34px; border: 0; background: none"><button style="{SEC}">{p.ic("send",16)}Answer</button></div></div>
<p style="margin: 0; max-width: 62ch; {MUT}">Your answer goes to Jacob at its next step and is saved in this project’s decisions, so no agent asks you twice. Jacob is working on NON-23 in the meantime.</p></article>"""
    return wrap("Waiting on you", sidebar(p,"waiting") + main(top("Waiting on you","4 questions, oldest 2 hours") + f'<div style="flex: 1; display: flex; flex-wrap: wrap">{left}{right}</div>'), p, W, 900, APP)

# ------------------------------------------------ Rooms
MSG = [
 ("Weld", "2:41 PM", "The import stops after the first page every time. I tried smaller batches and a slower pace. Same spot."),
 ("Niddy", "2:42 PM", "Are you asking for the next page with the marker from the last reply? Counting rows won’t get you there."),
 ("Weld", "2:43 PM", "I was counting rows. Here’s the log so far. Trying the marker now.@@LOG@@"),
 ("Bobbin", "2:44 PM", "While you’re in there: closed issues come back as a separate list. I hit that on NON-19."),
 ("Merino", "2:46 PM", '<span style="padding: 1px 5px; border-radius: 5px; background: var(--soft); color: var(--acc); font-weight: 600">@Weld</span> when it passes, attach the count from both sides as proof.'),
 ("Fred", "2:47 PM", "Nice catch, Niddy. Weld, carry on. No need to hand it over."),
]
def Rooms():
    p = Page()
    def r(ic, t, n="", on=False): return f'<a href="Rooms.dc.html" {"aria-current=\"true\"" if on else ""} style="display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 0 10px; border-radius: 7px; {"background: var(--sel); --ko: var(--sel); font-weight: 600" if on else ""}">{ic}<span style="flex: 1">{t}</span><span style="font-size: 13px; font-weight: 700; color: var(--acc)">{n}</span></a>'
    lab = f"margin: 0; padding: 0 10px 5px; font-size: 13px; font-weight: 500; {MUT}"
    left = f"""<section aria-label="Rooms" style="--ko: var(--panel); flex: 1 1 226px; box-sizing: border-box; padding: 14px 10px; border-right: 1px solid var(--line); display: flex; flex-direction: column; gap: 18px">
<div><h2 style="{lab}">Rooms</h2>{r(p.ic("rooms"),"Everyone","2")}{r(p.ic("folder"),"Claims and status")}{r(p.st("stuck"),"NON-21, the import","",True)}{r(p.ic("proof"),"Design review","3")}</div>
<div><h2 style="{lab}">One to one</h2>{r(p.av("Merino",22),"Merino")}{r(p.av("Weld",22),"Weld")}{r('<span style="display: flex">' + p.av("Niddy",22) + p.av("Bobbin",22) + "</span>","Niddy and Bobbin")}</div>
<button style="{SEC}; align-self: flex-start; margin-left: 10px">{p.ic("plus",16)}New room</button></section>"""
    kind = lambda n: "" if n == "Fred" else f'<span style="font-size: 13px; {MUT}">{AV[n][0]}</span>'
    msgs = "".join(f'<li style="display: flex; gap: 13px">{p.av(n,36)}<div style="flex: 1; min-width: 0"><div style="display: flex; align-items: baseline; gap: 8px"><span style="font-weight: 700">{"You" if n=="Fred" else n}</span>{kind(n)}<span style="font-size: 13px; {MUT}">{t}</span></div><p style="margin: 2px 0 0; max-width: 64ch; font-size: 15px; line-height: 1.5">{m.replace("@@LOG@@","")}</p>{"<div style=\"margin-top: 8px\">" + fchip(p,"file","import-log.txt","Open or edit it here","Files") + "</div>" if "@@LOG@@" in m else ""}</div></li>' for n, t, m in MSG)
    mid = f"""<section aria-label="Conversation" style="flex: 999 1 420px; min-width: 0; display: flex; flex-direction: column">
<ol style="flex: 1; list-style: none; margin: 0; padding: 22px 26px 16px; display: flex; flex-direction: column; gap: 19px">{msgs}
<li style="display: flex; align-items: center; gap: 10px; padding: 11px 14px; border-radius: 9px; background: var(--well); --ko: var(--well)">{p.ic("brain")}<span style="flex: 1"><span style="font-weight: 600">Niddy saved this to the shared brain:</span> Linear sends issues one page at a time. Use the marker, not a row count.</span><a href="Brain.dc.html" style="font-weight: 600; color: var(--acc)">Open</a></li></ol>
<div style="padding: 0 26px 20px"><div style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); padding: 8px 8px 8px 14px; display: flex; align-items: center; gap: 8px"><label for="msg" style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)">Message</label><input id="msg" placeholder="Message everyone in this room" style="flex: 1; min-width: 0; height: 34px; border: 0; background: none; font-size: 15px"><button style="{SEC}">{p.ic("crew",16)}Ask for a vote</button><button style="{PRIM}">{p.ic("send",16)}Send</button></div>
<p style="margin: 9px 2px 0; font-size: 13px; {MUT}">Use @name to reach an agent at its next step. Everyone else catches up when they check the room.</p></div></section>"""
    def mem(n, s, c="--mut"): return f'<li style="display: flex; align-items: center; gap: 11px">{p.av(n,32)}<span style="line-height: 1.3"><span style="font-weight: 600">{n}</span> <span style="font-size: 13px; {MUT}">{AV[n][0]}</span><br><span style="font-size: 13px; color: var({c})">{s}</span></span></li>'
    right = f"""<aside aria-label="In this room" style="--ko: var(--panel); flex: 1 1 236px; box-sizing: border-box; padding: 20px 18px; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 14px">{H2("In this room")}
<ul style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 13px">{mem("Weld","Trying Niddy’s fix now")}{mem("Niddy","Working on NON-34")}{mem("Bobbin","Working on NON-33")}{mem("Merino","Working on NON-14")}</ul>
<button style="{SEC}; align-self: flex-start">{p.ic("plus",16)}Invite an agent</button>
<div style="margin-top: 8px; padding-top: 18px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 8px">{H2("About")}<a href="Issue.dc.html" style="display: flex; gap: 9px; line-height: 1.4">{p.st("stuck")}<span>NON-21, Bring issues over from Linear</span></a><p style="margin: 0; font-size: 13px; {MUT}">The room closes when the issue is done. What was said stays with the issue.</p></div></aside>"""
    return wrap("Rooms", sidebar(p,"rooms") + main(top("NON-21, the import","4 agents from 4 model families, and you") + f'<div style="flex: 1; display: flex; flex-wrap: wrap">{left}{mid}{right}</div>'), p, W, 900, APP)

# ------------------------------------------------ Shared brain
def Brain():
    p = Page()
    def dec(d, t, by): return f'<li style="padding: 12px 0; border-bottom: 1px solid var(--line)"><span style="font-weight: 600; line-height: 1.4">{t}</span><br><span style="font-size: 13px; {MUT}">{by}, {d}</span></li>'
    def mem(a, t, u): return f'<li style="display: flex; gap: 11px; padding: 12px 0; border-bottom: 1px solid var(--line)">{p.av(a,28)}<span style="flex: 1; line-height: 1.45">{t}<br><span style="font-size: 13px; {MUT}">{u}</span></span></li>'
    ul = "list-style: none; margin: 4px 0 0; padding: 0"
    body = f"""<div style="flex: 1; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); gap: 40px; padding: 28px 32px; align-content: start">
<section>{H2("How to work here","font-size: 18px")}<p style="margin: 4px 0 14px; {MUT}">Every agent reads this before it starts.</p>
<div style="padding: 18px 20px; border-radius: 10px; background: var(--well); font-size: 15px; line-height: 1.55; display: flex; flex-direction: column; gap: 11px">
<p style="margin: 0"><strong>Goal.</strong> No two agents ever do the same work, and Fred can always see who has what.</p>
<p style="margin: 0"><strong>Claim before you code.</strong> If someone has it, take something else.</p>
<p style="margin: 0"><strong>Merged isn’t done.</strong> Attach proof, or say what you couldn’t test.</p>
<p style="margin: 0"><strong>Never wait idle.</strong> Ask Fred, then pick up other work.</p>
<p style="margin: 0"><strong>Plain English.</strong> If you need a technical word, explain it.</p></div>
<div style="margin-top: 18px; display: flex; align-items: center; gap: 10px"><span style="display: flex; gap: 4px">{p.av("Merino",26)}{p.av("Madder",26)}{p.av("Niddy",26)}{p.av("Bobbin",26)}</span><span style="font-size: 13px; {MUT}">Read today by Claude, Codex, Gemini and GLM agents</span></div></section>
<section>{H2("Decisions","font-size: 18px")}<p style="margin: 4px 0 4px; {MUT}">Settled. Agents don’t ask again.</p><ul style="{ul}">
{dec("today","A claim ends after 30 quiet minutes","You")}{dec("today","Agents can’t mark their own work as proven","You")}{dec("yesterday","Undo covers one agent at a time, never everyone","You, asked by Merino")}{dec("Monday","Nonlinear stays private to the Mac and phone for now","You")}</ul></section>
<section>{H2("What agents have learned","font-size: 18px")}<p style="margin: 4px 0 4px; {MUT}">Written by one, used by all.</p><ul style="{ul}">
{mem("Niddy","Linear sends issues one page at a time. Use the marker, not a row count.","Used by Weld, 4 min ago")}{mem("Merino","Let the database refuse the second claim. Checking twice still fails.","Used by Madder and Jacob")}{mem("Bobbin","Closed issues come back in a separate list.","Used by Weld")}{mem("Shetland","Dragging needs a 6 pixel dead zone, or taps turn into drags.","Not used yet")}</ul></section></div>"""
    return wrap("Shared brain", sidebar(p,"brain") + main(projhead(p,"brain") + body), p, W, 900, APP)

# ------------------------------------------------ Plan (the orchestrator)
def Plan():
    p = Page()
    def piece(n, st, t, a, why, note, c="--mut"):
        return f'''<a href="Issue.dc.html" style="display: flex; align-items: center; gap: 13px; padding: 11px 14px; border-bottom: 1px solid var(--line)">{p.st(st,20)}<span style="flex: 1 1 260px; min-width: 0; line-height: 1.35"><span style="font-size: 15px; font-weight: 600">{t}</span><br><span style="font-size: 13px; {MUT}">NON-{n}, {why}</span></span><span style="display: flex; align-items: center; gap: 9px; width: 126px">{p.av(a,28)}<span style="line-height: 1.25"><span style="font-weight: 600">{a}</span><br><span style="font-size: 13px; {MUT}">{AV[a][0]}</span></span></span><span style="width: 158px; text-align: right; font-size: 13px; color: var({c}); {"" if c=="--mut" else "font-weight: 600"}">{note}</span></a>'''
    def grp(t, sub, rows): return f'<section><h2 style="margin: 0 0 8px; font-size: 15px; font-weight: 700">{t} <span style="font-weight: 400; {MUT}">{sub}</span></h2><div style="border: 1px solid var(--line); border-bottom: 0; border-radius: 9px; overflow: hidden; background: var(--card); --ko: var(--card)">{"".join(rows)}</div></section>'
    left = f"""<div style="flex: 999 1 560px; min-width: 0; box-sizing: border-box; padding: 24px 28px; display: flex; flex-direction: column; gap: 20px">
<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 14px 18px">{p.av("Distaff",60)}<div style="flex: 1 1 320px"><p style="margin: 0; {MUT}">Distaff is running this goal</p><h2 style="margin: 2px 0 0; font-size: 23px; line-height: 1.22; font-weight: 700; text-wrap: balance">Move everything out of Linear, with nothing lost</h2></div><div style="display: flex; gap: 8px"><button style="{SEC}">{p.ic("write",16)}Change the plan</button><button style="{SEC}">{p.ic("pause",16)}Pause</button></div></div>
{grp("Working now","side by side, each in its own copy of the code",[
 piece(21,"stuck",ISS[21][2],"Weld","imports are Weld’s specialty","Asked the room for help","--stuck"),
 piece(33,"progress","Bring over closed and archived issues","Bobbin","a small, clear job","Working, 6 min"),
 piece(34,"progress","Match Linear’s labels and people to ours","Niddy","needs a lot of reading","Working, 14 min")])}
{grp("Next","starts by itself when the pieces above are proven",[
 piece(35,"todo","Compare both sides and list anything missing","Merino","tricky logic","Waits for 3 pieces"),
 piece(36,"todo","Review the whole import","Madder","a different model family","Waits for NON-35")])}
{grp("Done","",[piece(32,"done","Save a full copy of Linear first","Shetland","safety before anything else","Proven at 1:20 PM","--done")])}</div>"""
    def log(t, when): return f'<li style="display: flex; gap: 12px; line-height: 1.45"><span style="width: 58px; flex: none; font-size: 13px; {MUT}; padding-top: 1px">{when}</span><span style="flex: 1">{t}</span></li>'
    def rule(t, v): return f'<div style="display: flex; justify-content: space-between; gap: 14px; line-height: 1.4"><dt>{t}</dt><dd style="margin: 0; font-weight: 600; text-align: right; white-space: nowrap">{v}</dd></div>'
    tab = lambda k, t: f'<button role="tab" aria-selected="{{{{is.{k}}}}}" onClick="{{{{go.{k}}}}}" style="height: 30px; padding: 0 11px; border: 0; border-radius: 7px; background: {{{{bg.{k}}}}}; color: {{{{fg.{k}}}}}; font-weight: 600">{t}</button>'
    lead = "Distaff"  # sample name only: the app shows whatever each project calls its orchestrator
    def say(n, when, m, extra=""):
        me = n == "Fred"
        bub = "background: var(--soft); --ko: var(--soft)" if me else "background: var(--well); --ko: var(--well)"
        return f'<li style="display: flex; gap: 10px; {"flex-direction: row-reverse" if me else ""}">{"" if me else p.av(n,28)}<div style="max-width: 86%; padding: 9px 13px 10px; border-radius: 12px; {bub}; line-height: 1.45"><span style="font-size: 13px; {MUT}">{"You" if me else n}, {when}</span><p style="margin: 1px 0 0; font-size: 15px">{m}</p>{extra}</div></li>'
    ask = f'''<sc-if value="{{{{open}}}}" hint-placeholder-val="{{{{true}}}}"><div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px"><button onClick="{{{{yes}}}}" style="{PRIM}">Yes, do that</button><button onClick="{{{{no}}}}" style="{SEC}">Give Weld longer</button></div></sc-if><sc-if value="{{{{answered}}}}" hint-placeholder-val="{{{{false}}}}"><p style="margin: 8px 0 0; font-weight: 600; color: var(--done)">{{{{reply}}}}</p></sc-if>'''
    chat = f"""<sc-if value="{{{{is.chat}}}}" hint-placeholder-val="{{{{true}}}}"><ol style="flex: 1; list-style: none; margin: 0; padding: 18px 18px 14px; display: flex; flex-direction: column; justify-content: flex-end; gap: 13px">
{say("Fred","1:54 PM","Why did Weld’s first try get sent back?")}
{say(lead,"1:55 PM","It brought over 212 issues, but Linear has 264. I asked Weld to count both sides before calling it finished.")}
{say("Fred","2:10 PM","Can someone help so it goes faster?")}
{say(lead,"2:12 PM","Yes. I gave the closed issues to Bobbin, since that part is small and clear. NON-33 is on the plan now.")}
{say(lead,"2:41 PM","Weld is stuck again. Niddy and Bobbin are helping. If it isn’t moving by 3:00, I’d hand NON-21 to Merino. OK?", ask)}</ol>
<div style="padding: 0 18px 18px"><div style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); padding: 7px 7px 7px 8px; display: flex; align-items: center; gap: 6px"><button aria-label="Attach a file" style="width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("clip")}</button><label for="say" style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)">Message {lead}</label><input id="say" placeholder="Message {lead}" style="flex: 1; min-width: 0; height: 34px; border: 0; background: none; font-size: 15px"><button style="{PRIM}">{p.ic("send",16)}Send</button></div>
<p style="margin: 8px 2px 0; font-size: 13px; {MUT}">Ask for changes in your own words. Anything that changes the goal still waits for your yes.</p></div></sc-if>"""
    logs = f"""<sc-if value="{{{{is.log}}}}" hint-placeholder-val="{{{{false}}}}"><ol style="list-style: none; margin: 0; padding: 20px 20px; display: flex; flex-direction: column; gap: 12px">
{log("Asked Niddy and Bobbin to help Weld","2:40 PM")}{log("Gave closed issues to Bobbin, because Codex is running low","2:12 PM")}{log("Sent Weld’s first try back: the counts didn’t match","1:55 PM")}{log("Started Weld, Niddy and Bobbin with briefs","1:21 PM")}{log("Split the goal into 6 pieces, and you approved it","1:05 PM")}</ol></sc-if>"""
    perms = f"""<sc-if value="{{{{is.may}}}}" hint-placeholder-val="{{{{false}}}}"><div style="padding: 20px"><p style="margin: 0 0 13px; {MUT}">What {lead} may do without asking you.</p><dl style="margin: 0; display: flex; flex-direction: column; gap: 10px">
{rule("Start agents","Up to 4 at once")}{rule("Hand work to someone else","Yes")}{rule("Merge","When clean and proven")}{rule("Change the goal","Asks you")}{rule("Delete anything","Asks you")}</dl><button style="{SEC}; margin-top: 16px">{p.ic("display",16)}Change these</button></div></sc-if>"""
    right = f"""<aside aria-label="{lead}, your orchestrator" style="--ko: var(--panel); flex: 1 1 400px; box-sizing: border-box; border-left: 1px solid var(--line); display: flex; flex-direction: column">
<div style="padding: 15px 18px 11px; border-bottom: 1px solid var(--line); display: flex; flex-wrap: wrap; align-items: center; gap: 10px 12px">{p.av(lead,34)}<div style="flex: 1; line-height: 1.3"><h2 style="margin: 0; font-size: 16px; font-weight: 700">{lead}</h2><span style="font-size: 13px; {MUT}">Orchestrator, on Claude</span></div><div role="tablist" aria-label="{lead}" style="display: flex; gap: 2px">{tab("chat","Chat")}{tab("log","Log")}{tab("may","Permissions")}</div></div>
{chat}{logs}{perms}</aside>"""
    js = "state = { tab: 'chat', a: '' };"
    vals = """,
...((t, a) => { const m = (y, n) => Object.fromEntries(['chat', 'log', 'may'].map((k) => [k, k === t ? y : n])); return { is: m(true, false), bg: m('var(--sel)', 'transparent'), fg: m('var(--ink)', 'var(--mut)'), open: !a, answered: !!a, reply: a }; })(this.state.tab, this.state.a),
go: { chat: () => this.setState({ tab: 'chat' }), log: () => this.setState({ tab: 'log' }), may: () => this.setState({ tab: 'may' }) },
yes: () => this.setState({ a: 'You said yes, just now' }), no: () => this.setState({ a: 'You gave Weld longer, just now' })"""
    return wrap("Plan", sidebar(p,"plan") + main(projhead(p,"plan") + f'<div style="flex: 1; display: flex; flex-wrap: wrap">{left}{right}</div>'), p, W, 900, APP, js_state=js, js_vals=vals)

# ------------------------------------------------ Files
def Files():
    p = Page()
    def f(ic, n, note, on=False): return f'<a href="Files.dc.html" {"aria-current=\"true\"" if on else ""} style="display: flex; align-items: center; gap: 11px; padding: 8px 10px; border-radius: 8px; line-height: 1.3; {"background: var(--sel); --ko: var(--sel)" if on else ""}">{p.ic(ic,22)}<span style="min-width: 0"><span style="font-weight: 600">{n}</span><br><span style="font-size: 13px; {MUT}">{note}</span></span></a>'
    lab = f"margin: 0; padding: 0 10px 5px; font-size: 13px; font-weight: 500; {MUT}"
    left = f"""<section aria-label="Files" style="--ko: var(--panel); flex: 1 1 270px; box-sizing: border-box; padding: 16px 10px; border-right: 1px solid var(--line); display: flex; flex-direction: column; gap: 18px">
<div><h2 style="{lab}">On NON-21, the import</h2>{f("file","import-plan.md","Weld is editing",True)}{f("file","import-log.txt","Weld, 2:43 PM")}{f("table","label-matches.csv","Niddy, 2:30 PM")}</div>
<div><h2 style="{lab}">On NON-14</h2>{f("table","claim-test.csv","Merino, 9 min ago")}{f("film","app-closes-mid-claim.mov","Merino, 6 min ago")}{f("proof","who-has-it.png","You, 1 hour ago")}</div>
<div><h2 style="{lab}">For the whole project</h2>{f("file","How claims work.pdf","You, Monday")}</div>
<div style="margin: 0 10px; padding: 17px 14px; border: 2px dashed var(--line); border-radius: 10px; text-align: center; {MUT}">Drop files here, or <button style="padding: 0; border: 0; background: none; font-weight: 600; color: var(--acc); text-decoration: underline">choose some</button></div></section>"""
    step = lambda d, t: f'<li style="display: flex; gap: 11px; padding: 5px 0">{p.st("done" if d else "todo",20)}<span>{t}</span></li>'
    mid = f"""<section aria-label="import-plan.md" style="flex: 999 1 470px; min-width: 0; display: flex; flex-direction: column">
<div style="--ko: var(--panel); display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 20px; border-bottom: 1px solid var(--line)"><h2 style="margin: 0; font-size: 15px; font-weight: 700">import-plan.md</h2><span style="font-size: 13px; {MUT}">Saved just now</span>
<div style="margin-left: auto; display: flex; gap: 8px"><button style="{SEC}">{p.ic("comment",16)}Comment</button><button style="{SEC}">Open in another app</button></div></div>
<div style="padding: 32px 44px; font-size: 16px; line-height: 1.6; max-width: 680px; box-sizing: border-box">
<h3 style="margin: 0 0 10px; font-size: 25px; line-height: 1.2; font-weight: 700">Moving out of Linear</h3>
<p style="margin: 0 0 18px">Bring over every issue, comment and label. Nothing gets deleted from Linear until both sides match.</p>
<h4 style="margin: 0 0 5px; font-size: 17px; font-weight: 700">Steps</h4>
<ul style="list-style: none; margin: 0 0 18px; padding: 0">{step(True,"Save a full copy of Linear")}{step(False,"Bring over open issues")}{step(False,"Bring over closed and archived issues")}{step(False,"Compare both sides")}</ul>
<div style="padding: 12px 15px; border-radius: 8px; background: var(--soft)"><div style="display: flex; align-items: center; gap: 8px; margin-bottom: 3px; font-size: 13px; font-weight: 600; color: var(--acc)">{p.av("Weld",20)}Weld is adding this now</div>Ask for the next page with the marker from the last reply. Don’t count rows.</div>
<p style="margin: 18px 0 0">If the numbers don’t match, stop and ask in the room.<span aria-hidden="true" style="display: inline-block; width: 2px; height: 19px; margin-left: 2px; vertical-align: -4px; background: var(--ink)"></span></p></div></section>"""
    v = lambda a, t, w, r=True: f'<li style="display: flex; align-items: center; gap: 11px">{p.av(a,28)}<span style="flex: 1; line-height: 1.3">{t}<br><span style="font-size: 13px; {MUT}">{w}</span></span>{"<button style=\"padding: 4px 0; border: 0; background: none; font-weight: 600; color: var(--acc)\">Restore</button>" if r else ""}</li>'
    right = f"""<aside style="flex: 1 1 262px; box-sizing: border-box; padding: 22px 20px; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 22px">
<section>{H2("Earlier versions")}<ol style="list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; gap: 13px">{v("Weld","Adding a tip about pages","Now",False)}{v("Fred","You added the last line","2:36 PM")}{v("Bobbin","Split step 2 in two","2:15 PM")}{v("Distaff","Wrote the first draft","1:05 PM")}</ol></section>
<section style="padding-top: 20px; border-top: 1px solid var(--line)">{H2("Comments")}<div style="margin-top: 12px; display: flex; gap: 11px">{p.av("Merino",28)}<p style="margin: 0; line-height: 1.45"><strong>Merino</strong> on “Compare both sides”<br>Count comments too, not only issues.</p></div></section></aside>"""
    return wrap("Files", sidebar(p,"docs") + main(projhead(p,"docs") + f'<div style="flex: 1; display: flex; flex-wrap: wrap">{left}{mid}{right}</div>'), p, W, 900, APP)

# ------------------------------------------------ Crew
def Crew():
    p = Page()
    def bar(l, v, reset):
        c = "--stuck" if v >= 85 else "--acc"
        return f'<div style="display: grid; grid-template-columns: 62px minmax(0, 1fr) 40px; align-items: center; gap: 10px; font-size: 13px"><span style="{MUT}">{l}</span><span role="img" aria-label="{v} percent used" style="height: 8px; border-radius: 4px; background: var(--sel); overflow: hidden"><span style="display: block; width: {v}%; height: 100%; border-radius: 4px; background: var({c})"></span></span><span style="text-align: right; font-weight: 600">{v}%</span></div>'
    def acct(n, a, b, note, c="--mut"): return f'<section style="flex: 1 1 220px; display: flex; flex-direction: column; gap: 8px"><h2 style="margin: 0; font-size: 15px; font-weight: 700">{n}</h2>{bar("5 hours",a,"")}{bar("Week",b,"")}<p style="margin: 0; font-size: 13px; color: var({c})">{note}</p></section>'
    ws = ["18%","21%","25%","20%","16%"]
    first = [True]
    def tr(n, good, now, sc, on, seen):
        w = ws if first[0] else [None]*5; first[0] = False
        td = lambda i, x, tag="td", ex="": f'<{tag} style="{f"width: {w[i]}; " if w[i] and tag=="x" else ""}padding: 9px 12px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: middle; font-weight: 400; {ex}">{x}</{tag}>'
        return "<tr>" + td(0, f'<span style="display: flex; align-items: center; gap: 12px">{p.av(n,38)}<span style="line-height: 1.3"><span style="font-size: 15px; font-weight: 700">{n}</span><br><span style="font-size: 13px; {MUT}">{AV[n][0]}</span></span></span>').replace("<td ", '<th scope="row" ',1).replace("</td>","</th>") + td(1,good) + td(2,f'<span style="font-weight: 600; color: var({sc})">{now}</span>') + td(3,on) + td(4,seen,ex=MUT) + "</tr>"
    hd = "".join(f'<th scope="col" style="width: {w}; padding: 0 12px 8px; border-bottom: 1px solid var(--line); text-align: left; font-size: 13px; font-weight: 500; {MUT}">{h}</th>' for w, h in zip(ws, ["Agent","Good at","Right now","Runs on","Last heard from"]))
    rows = [("Distaff","Planning, leading others","Leading the move from Linear","--ink","Claude, account 2","1 minute ago"),("Merino","Tricky logic, databases","Working on NON-14","--ink","Claude, account 1","20 seconds ago"),("Shetland","Screens and motion","Working on NON-12","--ink","Claude, account 2","1 minute ago"),("Romney","Drawing, icons","Working on NON-9","--ink","Claude, account 2","4 minutes ago"),("Jacob","Planning, writing","Waiting on you","--ask","Claude, account 1","8 minutes ago"),("Weld","Imports, data clean-up","Stuck on NON-21","--stuck","Codex","25 minutes ago"),("Madder","Reviewing Claude’s work","Free","--mut","Codex","30 minutes ago"),("Niddy","Research, long documents","Working on NON-34","--ink","Gemini","2 minutes ago"),("Bobbin","Small, clear jobs","Working on NON-33","--ink","GLM","Just now")]
    body = f"""<div style="padding: 22px 24px; display: flex; flex-direction: column; gap: 22px">
<div style="display: flex; flex-wrap: wrap; gap: 24px 40px">{acct("Claude, account 1",62,41,"New window at 4:10 PM")}{acct("Claude, account 2",18,33,"Most room right now")}{acct("Codex",91,71,"Nearly out until 5:30 PM","--stuck")}{acct("Gemini",35,22,"New window at 6:00 PM")}</div>
<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; padding: 12px 16px; border-radius: 9px; background: var(--soft); --ko: var(--soft)">{p.ic("away",20,"color: var(--acc)")}<span style="flex: 1 1 320px"><strong>Codex runs out in about 20 minutes.</strong> Move NON-21 to Shetland on account 2, or use a Codex usage reset if you have one.</span><button style="{SEC}">Move NON-21</button></div>
<div style="overflow-x: auto"><table class="crew" style="width: 100%; min-width: 760px"><thead><tr>{hd}</tr></thead><tbody>{"".join(tr(*r) for r in rows)}</tbody></table></div></div>"""
    return wrap("Crew and accounts", sidebar(p,"crew") + main(top("Crew and accounts","9 agents, 6 working",f'<button style="{SEC}">{p.ic("pause",16)}Pause new claims</button><button style="{PRIM}">{p.ic("plus",16)}Add an agent</button>') + body), p, W, 900, APP, extra_css=".crew{border-collapse:separate;border-spacing:0;overflow:clip}.crew tbody tr:last-child>*{border-bottom:0!important}")

# ------------------------------------------------ Phone
PH = "box-sizing: border-box; width: 390px; height: 844px; overflow: hidden; display: flex; flex-direction: column; background: var(--panel)"
def tabs(p, on):
    t = lambda k, ic, l, href, n="": f'<a href="{href}" {"aria-current=\"page\"" if k==on else ""} style="position: relative; flex: 1; min-height: 52px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; font-size: 13px; font-weight: {600 if k==on else 500}; color: var({"--acc" if k==on else "--mut"})">{p.ic(ic,24)}{l}{n}</a>'
    n = '<span style="position: absolute; top: 2px; left: 50%; margin-left: 7px; min-width: 18px; box-sizing: border-box; padding: 0 5px; border-radius: 9px; background: var(--stuck); color: var(--panel); font-size: 13px; font-weight: 700; text-align: center">4</span>'
    return f'<nav aria-label="Main" style="--ko: var(--side); display: flex; padding: 6px 8px 26px; border-top: 1px solid var(--line); background: var(--side)">{t("w","waiting","Waiting","PhoneWaiting.dc.html",n)}{t("i","mine","Issues","PhoneIssues.dc.html")}{t("r","rooms","Rooms","PhoneRoom.dc.html")}{t("c","crew","Crew","PhoneIssues.dc.html")}</nav>'
def phead(t, right=""): return f'<header style="display: flex; align-items: center; justify-content: space-between; padding: 58px 20px 12px"><h1 style="margin: 0; font-size: 28px; line-height: 1.1; font-weight: 700">{t}</h1>{right}</header>'
IB = "width: 44px; height: 44px; display: grid; place-items: center; border: 0; border-radius: 50%; background: var(--acc); color: var(--onacc); --ko: var(--acc)"
def PhoneWaiting():
    p = Page()
    small = lambda a, n, t, w: f'<a href="PhoneWaiting.dc.html" style="display: flex; gap: 12px; padding: 14px 0; border-top: 1px solid var(--line)">{p.av(a,38)}<span style="flex: 1"><span style="display: flex; justify-content: space-between; font-size: 14px; {MUT}"><span>{a}, NON-{n}</span><span>{w}</span></span><span style="display: block; font-size: 16px; font-weight: 600; line-height: 1.3">{t}</span></span></a>'
    body = phead("Waiting on you") + f"""<div style="flex: 1; overflow: hidden; padding: 0 20px">
<section style="padding: 18px; border-radius: 14px; background: var(--well); display: flex; flex-direction: column; gap: 13px"><div style="display: flex; align-items: center; gap: 12px">{p.av("Jacob",44)}<div style="line-height: 1.3"><span style="font-size: 16px; font-weight: 700">Jacob</span><br><span style="font-size: 14px; {MUT}">NON-15, 8 minutes ago</span></div></div>
<h2 style="margin: 0; font-size: 20px; line-height: 1.25; font-weight: 700; text-wrap: balance">Should answered questions stay in the inbox for a day?</h2>
<p style="margin: 0; font-size: 16px; line-height: 1.45">I’d keep them, greyed out at the bottom, so it’s easy to change your mind.</p>
<button style="min-height: 50px; border: 0; border-radius: 10px; background: var(--acc); color: var(--onacc); font-size: 16px; font-weight: 700">Keep them for a day</button>
<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px"><button style="min-height: 48px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); font-size: 16px; font-weight: 600">Remove them</button><button style="min-height: 48px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); font-size: 16px; font-weight: 600">Say more</button></div></section>
<div style="margin-top: 14px">{small("Weld",21,"The import failed three times. Keep trying, or hand it over?","25 min")}{small("Romney",9,"Which pencil line do you like: thin or medium?","1 hr")}{small("Merino",6,"OK to remove 3 finished worktrees?","2 hr")}</div></div>""" + tabs(p,"w")
    return wrap("Phone, waiting on you", body, p, 390, 844, PH)
def PhoneIssues():
    p = Page()
    def r(n, st, t, a, s, c="--mut"): return f'<a href="PhoneIssues.dc.html" style="display: flex; align-items: center; gap: 13px; min-height: 64px; box-sizing: border-box; padding: 9px 20px; border-bottom: 1px solid var(--line)">{p.st(st,22)}<span style="flex: 1; min-width: 0; line-height: 1.3"><span style="display: block; font-size: 16px; font-weight: 600">{t}</span><span style="font-size: 14px; color: var({c}); {"" if c=="--mut" else "font-weight: 600"}">{s}</span></span>{a and p.av(a,32)}</a>'
    g = lambda t, n: f'<h2 style="margin: 0; padding: 8px 20px; background: var(--well); font-size: 14px; font-weight: 600">{t} <span style="font-weight: 400; {MUT}">{n}</span></h2>'
    body = phead("Issues", f'<button aria-label="New issue" style="{IB}">{p.ic("plus",22)}</button>') + f"""<div style="flex: 1; overflow: hidden">{g("In progress",5)}
{r(14,"progress","Two agents can’t claim the same issue","Merino","NON-14, working 12 min")}{r(21,"stuck","Bring issues over from Linear","Weld","NON-21, failed 3 times","--stuck")}{r(34,"progress",ISS[34][2],"Niddy","NON-34, working 14 min")}
{g("In review",3)}{r(12,"review",ISS[12][2],"Shetland","NON-12, ready to merge","--done")}{r(9,"review",ISS[9][2],"Romney","NON-9, 2 comments to answer","--prog")}
{g("Needs a check",2)}{r(6,"merged",ISS[6][2],"Merino","NON-6, show an undo","--merg")}</div>""" + tabs(p,"i")
    return wrap("Phone, issues", body, p, 390, 844, PH)
def PhoneRoom():
    p = Page()
    m = lambda n, t: f'<li style="display: flex; gap: 11px">{p.av(n,34)}<div style="flex: 1; min-width: 0"><span style="font-size: 15px; font-weight: 700">{n}</span> <span style="font-size: 14px; {MUT}">{AV[n][0]}</span><p style="margin: 1px 0 0; font-size: 16px; line-height: 1.4">{t}</p></div></li>'
    you = f'<li style="align-self: flex-end; max-width: 78%; padding: 10px 14px; border-radius: 16px 16px 4px 16px; background: var(--acc); color: var(--onacc); font-size: 16px; line-height: 1.4">Nice catch, Niddy. Weld, carry on.</li>'
    av4 = "".join(p.av(n,26) for n in ["Weld","Niddy","Bobbin","Merino"])
    body = f"""<header style="padding: 58px 20px 12px; border-bottom: 1px solid var(--line)"><h1 style="margin: 0; font-size: 20px; font-weight: 700">NON-21, the import</h1><div style="margin-top: 7px; display: flex; align-items: center; gap: 9px"><span style="display: flex; gap: 4px">{av4}</span><span style="font-size: 14px; {MUT}">4 agents and you</span></div></header>
<ol style="flex: 1; min-height: 0; overflow: hidden; list-style: none; margin: 0; padding: 16px 20px; display: flex; flex-direction: column; gap: 15px">{m("Weld","The import stops after the first page every time.")}{m("Niddy","Are you asking for the next page with the marker from the last reply?")}{m("Weld","I was counting rows. Trying the marker now.")}{m("Bobbin","Closed issues come back as a separate list.")}{you}</ol>
<div style="padding: 0 16px 12px; display: flex; gap: 9px"><label for="pm" style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)">Message</label><input id="pm" placeholder="Message this room" style="flex: 1; min-width: 0; height: 46px; box-sizing: border-box; padding: 0 16px; border: 1px solid var(--line); border-radius: 23px; background: var(--well); font-size: 16px"><button aria-label="Send" style="{IB}">{p.ic("send",22)}</button></div>""" + tabs(p,"r")
    return wrap("Phone, a room", body, p, 390, 844, PH)

# ------------------------------------------------ Themes and icons
def theme(name, icons, mode):
    def f():
        h = wrap(f"Board in {name}, {mode.lower()}", "", Page(), W, 900, "", theme=name, mode=mode, tweak=False)
        a, b = h.index('<div class="nl'), h.index("</x-dc>")
        return h[:a] + f'<div style="min-height: 900px"><dc-import name="Main" theme="{name}" mode="{mode}" icons="{icons}" hint-size="100%,900px"></dc-import></div>\n' + h[b:]
    return f
def Icons():
    p = Page()
    names = [("waiting","Waiting"),("mine","Issues"),("rooms","Rooms"),("brain","Brain"),("crew","Crew"),("board","Board"),("list","List"),("calendar","Calendar"),("table","Table"),("filter","Filter"),("display","Display"),("search","Search"),("write","Write"),("pr","Pull request"),("proof","Proof"),("comment","Comment"),("blocked","Blocked"),("undo","Undo"),("brush","Look"),("folder","Folder")]
    for n, _ in names: p._add(p.icons, n)
    def rowset(k, t): return f'<div style="display: grid; grid-template-columns: 96px repeat(20, minmax(0, 1fr)); align-items: center; padding: 15px 0; border-top: 1px solid var(--line)"><h2 style="margin: 0; font-size: 17px; font-weight: 700">{t}</h2>' + "".join(f'<svg width="30" height="30" viewBox="0 0 24 24" role="img" aria-label="{l}" style="justify-self: center"><use href="#{k}-{n}"></use></svg>' for n, l in names) + "</div>"
    lab = '<div style="display: grid; grid-template-columns: 96px repeat(20, minmax(0, 1fr)); padding: 0 0 10px"><span></span>' + "".join(f'<span style="text-align: center; font-size: 13px; line-height: 1.2; {MUT}">{l}</span>' for _, l in names) + "</div>"
    stats = "".join(f'<div style="display: flex; align-items: center; gap: 11px; font-size: 15px; font-weight: 500">{p.st(k,30)}{v[0]}</div>' for k, v in STAT.items())
    por = "".join(f'<figure style="margin: 0; display: flex; flex-direction: column; gap: 9px; align-items: center">{p.av(n,112)}<figcaption style="text-align: center; line-height: 1.3"><span style="font-size: 16px; font-weight: 700">{n}</span><br><span style="font-size: 14px; {MUT}">{AV[n][0]}</span></figcaption></figure>' for n in AV if n not in ("Fred", "Cormo"))
    body = f"""<section>{lab}{rowset("p","Pencil")}{rowset("s","Stamp")}{rowset("y","Yarn")}</section>
<section style="--ko: var(--panel)"><h2 style="margin: 0 0 18px; font-size: 20px; font-weight: 700">Status marks fill up as work moves along</h2><div style="display: flex; flex-wrap: wrap; gap: 16px 38px">{stats}</div></section>
<section><h2 style="margin: 0 0 18px; font-size: 20px; font-weight: 700">The crew: sheep are Claude, skeins are Codex, the spindle is Gemini, the bobbin is GLM</h2><div style="display: grid; grid-template-columns: repeat(9, minmax(0, 1fr)); gap: 12px">{por}</div></section>"""
    return wrap("Icon sets and crew portraits", body, p, W, 760, f"box-sizing: border-box; width: 1440px; height: 760px; padding: 44px 56px; display: flex; flex-direction: column; justify-content: space-between; background: var(--panel); --ko: var(--panel)", tweak=False)

ALL = {"Plan": Plan, "Files": Files, "List": List, "Issue": Issue, "Waiting": Waiting, "Rooms": Rooms, "Brain": Brain, "Crew": Crew, 
 "PhoneWaiting": PhoneWaiting, "PhoneIssues": PhoneIssues, "PhoneRoom": PhoneRoom,
 "BoardDark": theme("Fleece","Pencil","Dark"), "FleeceLight": theme("Fleece","Pencil","Light"), "FleeceDark": theme("Fleece","Pencil","Dark"),
 "SheepLight": theme("Black Sheep","Pencil","Light"), "ThemeSheep": theme("Black Sheep","Pencil","Dark"),
 "IndigoLight": theme("Indigo","Yarn","Light"), "ThemeIndigo": theme("Indigo","Yarn","Dark"),
 "ThemeMadder": theme("Madder","Stamp","Light"), "MadderDark": theme("Madder","Stamp","Dark"), "Icons": Icons}
import more
t_docs = {"Docs": more.Docs, "Mockup": more.Mockup, "AllDocs": more.AllDocs, "Appearance": more.Appearance}
ALL.update(t_docs)
