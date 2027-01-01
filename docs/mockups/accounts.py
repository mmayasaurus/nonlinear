"""Group C of stage 1b, setting up: AI accounts, hooks, adding an agent."""
from kit import *
from daily import DOWN, dark, page, seg
from needs_you import crewlist
from screens import MUT
from setup import box, choice

MONO = "font-family: ui-monospace, 'SF Mono', Menlo, monospace; font-size: 13px"
def settings(intro, rows, foot, small, below="", up=0):
    """A page of settings: one narrow column, one line for each thing. `below`: what stands under the list. `up`: how far the page is scrolled down."""
    return f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: {"20px 24px 0" if small else "38px 40px 0"}"><div style="width: 780px; max-width: 100%{f"; margin-top: -{up}px" if up else ""}"><p style="margin: 0 0 {16 if small else 22}px; font-size: 15px; line-height: 1.5; text-wrap: pretty">{intro}</p><ul style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{"".join(rows)}</ul><div style="margin-top: {12 if small else 16}px; font-size: 13px; line-height: 1.5; {MUT}">{foot}</div>{below}</div></div>'
def line(mark, name, state, more="", right="", faces="", first=False, now=False):
    """One account or one place for hooks: its mark, its name, how it is, and what to do."""
    look = "; background: var(--soft); --ko: var(--soft)" if now else ""
    return f'<li style="display: flex; align-items: flex-start; gap: 13px; padding: 13px 16px 14px{"" if first else "; border-top: 1px solid var(--line)"}{look}"><span style="display: flex; padding-top: 1px">{mark}</span><div style="flex: 1; min-width: 0; line-height: 1.45"><h2 style="margin: 0; font-size: 15px; line-height: 1.35; font-weight: 700">{name}</h2>{state}{more}</div><div style="display: flex; align-items: center; gap: 4px; padding-top: 3px">{faces}</div><div style="width: 118px; display: flex; justify-content: flex-end">{right}</div></li>'
def says(t, c="--mut"):
    """How it is, in a few words. Loud only if something has to be done."""
    return f'<p style="margin: 0; color: var({c}); font-weight: {400 if c == "--mut" else 600}">{t}</p>'
def because(t): return f'<p style="margin: 2px 0 0; text-wrap: pretty">{t}</p>'
QUIET = "display: inline-flex; align-items: center; height: 32px; padding: 0 9px; border: 0; border-radius: 7px; background: none; font-weight: 500; white-space: nowrap; " + MUT
LINK = "border: 0; padding: 0; background: none; font-size: 13px; font-weight: 600; color: var(--acc)"

# ------------------------------------------------ AI accounts
def accountlist(p, small=False, asking=False):
    """`asking`: Google's own sign-in is open."""
    face = lambda *names: "".join(p.av(n, 26) for n in names)
    ok = says("Signed in with a plan")
    more = f'<button aria-label="More" style="width: 32px; height: 32px; margin-top: -1px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("more", 18)}</button>'
    gemini = (line(p.st("progress"), "Gemini, in Antigravity", says("Google’s own sign-in is open in Terminal", "--ink"), because("Follow it there. It may send you to your browser. When you are done, this line changes by itself."), f'<button style="{SEC}">Open it again</button>', face("Niddy"), now=True) if asking else
              line(p.st("todo"), "Gemini, in Antigravity", says("Not signed in", "--prog"), because("Niddy can’t start until you sign in. The sign-in is Google’s own and opens in Terminal."), f'<button style="{SEC}">Sign in…</button>', face("Niddy")))
    rows = [line(p.st("done"), "Claude, account 1", ok, right=more, faces=face("Merino", "Jacob"), first=True),
            line(p.st("done"), "Claude, account 2", ok, right=more, faces=face("Distaff", "Shetland", "Romney")),
            line(p.ic("key", 20, "margin: 0 -1px; color: var(--stuck)"), "Codex", says("Runs on a paid key", "--stuck"), because("Each request costs money, and your plan isn’t used. Sign in with your plan instead."), f'<button style="{PRIM}">Sign in…</button>', face("Madder", "Weld")),
            gemini,
            line(p.ic("key", 20, "margin: 0 -1px; " + MUT), "GLM", says("Uses the key of your GLM plan"), because("You put it in yourself, so Nonlinear can’t check it."), more, face("Bobbin"))]
    foot = f'<span style="display: flex; gap: 6px">Asked a moment ago. <button style="{LINK}">Ask again</button></span>'
    return settings("Your agents run on these. You sign in with each program itself. Nonlinear never sees your password.", rows, foot, small)
def accountpage(p, small=False, asking=False):
    return sidebar(p, "crew", small) + main(crewhead("accounts", f'<button style="{SEC}">{p.ic("plus", 16)}Add an account</button>') + accountlist(p, small, asking))
def Accounts(small=False, asking=False):
    p = Page()
    return page("AI accounts", p, accountpage(p, small, asking), small)
def footer(left, no, yes):
    return f'<div style="display: flex; align-items: center; gap: 8px; padding: 13px 20px; border-top: 1px solid var(--line)"><span style="flex: 1; min-width: 0; font-size: 13px; line-height: 1.4; {MUT}">{left}</span>{f"<button style=\"{SEC}\">{no}</button>" if no else ""}{yes}</div>'
def title(t, sub=""):
    return f'<div style="padding: 19px 20px 0"><h2 style="margin: 0; font-size: 19px; line-height: 1.3; font-weight: 700">{t}</h2>{f"<p style=\"margin: 5px 0 0; line-height: 1.5; text-wrap: pretty\">{sub}</p>" if sub else ""}</div>'
def AccountAdd():
    p = Page()
    m = lambda st="acc": p.ic("person", 22, f"color: var(--{st})")
    no = f'<div aria-disabled="true" style="display: flex; align-items: center; gap: 14px; box-sizing: border-box; padding: 11px 17px; border-radius: 9px; background: var(--well); --ko: var(--well)">{m("mut")}<span style="{MUT}"><span style="font-weight: 600">Gemini, in Antigravity</span><br>Google keeps one sign-in for the whole Mac, so there can’t be a second one.</span></div>'
    kinds = f'<div style="display: flex; flex-direction: column; gap: 8px">{choice(p, m(), "Claude", "You have two", True)}{choice(p, m(), "Codex", "You have one")}{choice(p, p.ic("key", 22, "color: var(--acc)"), "GLM", "Works with a key from your plan. Its maker’s guide shows where to put it.")}{no}</div>'
    d = dialog("Add an account", 560, title("Add an account", "Another account for the same program stays signed in beside the first.") + f'<div style="padding: 16px 20px 20px; display: flex; flex-direction: column; gap: 18px">{kinds}{box("label", "What do you want to call it?", "Claude, account 3", wide="300px", typing=True)}</div>' + footer("It gets a folder of its own, which isn’t in your backups.", "Cancel", f'<button style="{PRIM}">Add and sign in…</button>'))
    return page("Adding an account", p, accountpage(p) + veil(d, 110))

# ------------------------------------------------ Hooks
def hookpage(p, small=False):
    ok = lambda t: says(f"Works. Last sign {t}")
    away = f'<button style="{QUIET}">Take away</button>'
    n = lambda i, t: f'<li style="display: flex; gap: 9px"><span style="flex: none; width: 20px; height: 20px; box-sizing: border-box; border: 1px solid var(--line); border-radius: 10px; font-size: 13px; line-height: 18px; font-weight: 600; text-align: center">{i}</span><span>{t}</span></li>'
    steps = f'<ol style="list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 5px">{n(1, "In the Codex app, open <strong>Settings</strong>, then <strong>Hooks</strong>.")}{n(2, "Approve the four lines from Nonlinear.")}{n(3, "Start any session. This line then changes by itself.")}</ol>'
    rows = [line(p.st("done"), "Claude, account 1", ok("20 seconds ago"), right=away, first=True),
            line(p.st("done"), "Claude, account 2", ok("1 minute ago"), right=away),
            line(p.st("progress"), "Codex, the app", says("No sign from Codex yet", "--prog"), because("Codex waits until you approve a hook, and doesn’t tell you that it waits.") + steps, away),
            line(p.st("todo"), "Codex, in Terminal", says("No hooks yet"), "" if small else because("It has settings of its own, apart from the app’s."), f'<button style="{SEC}">Add hooks…</button>'),
            line(p.st("done"), "GLM", ok("just now"), right=away)]
    return sidebar(p, "crew", small) + main(crewhead("hooks") + settings("A hook is a small command that a program runs by itself while an agent works. It tells Nonlinear that the agent is busy, so that nobody else is given its issue.", rows, "Antigravity has no hooks here. Nonlinear notices it by its commands and by the files it saves.", small))
def Hooks(small=False):
    p = Page()
    return page("Hooks", p, hookpage(p, small), small)
def HooksAdd(small=False):
    p = Page()
    when = lambda a, b, first=False: f'<li style="display: flex; gap: 14px; padding: 7px 0{"" if first else "; border-top: 1px solid var(--line)"}"><span style="flex: none; width: 170px; font-weight: 600">{a}</span><span>{b}</span></li>'
    what = f'<ul style="list-style: none; margin: 0; padding: 0">{when("A session starts", "Nonlinear knows who is there, and tells the agent what waits for it", True)}{when("A step is finished", "The agent keeps its issue, however long the work takes")}{when("The agent stops", "It is asked to write down how far it got")}{when("The session ends", "Nonlinear knows that it has left, if Codex says so")}</ul>'
    code = "".join(f'<span style="display: block; white-space: pre"><span style="color: var(--done); font-weight: 700">+ </span>"{e}": [{{"hooks": [{{"type": "command", "command": "non hook --program codex"}}]}}]{"" if e == "SessionEnd" else ","}</span>' for e in ["SessionStart", "PostToolUse", "Stop", "SessionEnd"])
    file = f'<div style="border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); overflow: hidden"><p style="margin: 0; display: flex; align-items: center; gap: 8px; padding: 8px 13px; border-bottom: 1px solid var(--line)">{p.ic("file", 16)}<span style="flex: 1; {MONO}">~/.codex/hooks.json</span><span style="font-size: 13px; {MUT}">Everything else in it stays as it is</span></p><code style="display: block; padding: 10px 13px; {MONO}; line-height: 1.6">{code}</code></div>'
    d = dialog("Add hooks to Codex", 800, title("Add hooks to Codex?", "Codex in Terminal will then run one small command of Nonlinear at four moments:") + f'<div style="padding: 9px 20px 18px; display: flex; flex-direction: column; gap: 14px">{what}<div><h3 style="margin: 0 0 8px; font-size: 14px; font-weight: 600">These four lines go into its settings</h3>{file}</div><p style="margin: 0; display: flex; gap: 9px; line-height: 1.45">{p.st("todo", 18)}<span><strong>One thing is left for you afterwards:</strong> type <span style="{MONO}">/hooks</span> in Codex and approve them. Until then, Codex runs none of them.</span></p></div>' + footer("A copy of the file as it is now is kept beside it.", "Not now", f'<button style="{PRIM}">Add the four lines</button>'))
    return page("Adding hooks", p, hookpage(p, small) + veil(d, 60 if small else 150), small)

# ------------------------------------------------ Adding an agent
FACES = list(FREE)
def crewpage(p, small):
    return sidebar(p, "crew", small) + main(crewhead("crew", f'<button style="{PRIM}">{p.ic("plus", 16)}Add an agent</button>') + crewlist(p, small, ""))
def AgentAdd(small=False, paid=False, choosing=None):
    """In the small window the name is taken. `paid`: the account has a paid key. `choosing(p)`: the choice of accounts that is open, while none is chosen yet."""
    p = Page()
    faces = "".join(f'<button aria-label="{n}" aria-pressed="{"true" if n == FACES[0] else "false"}" style="padding: 3px; border: 2px solid {"var(--acc)" if n == FACES[0] else "transparent"}; border-radius: 16px; background: none; display: flex">{p.av(n, 46)}</button>' for n in FACES)
    lab = lambda t: f'<span style="display: block; margin-bottom: 6px; font-weight: 600">{t}</span>'
    name = box("name", "Name", "Cormo", typing=True)
    if small: name = box("name", "Name", "Merino", '<span style="font-weight: 600; color: var(--stuck)">Merino is in the crew already. Choose another name.</span>', typing=True).replace("1px solid var(--acc)", "1px solid var(--stuck)")
    costs = "" if not paid else f'<p style="margin: 7px 0 0; font-size: 13px; line-height: 1.45"><span style="display: flex; align-items: center; gap: 6px; font-weight: 600; color: var(--stuck)">{p.ic("key", 17)}Runs on a paid key</span>Each request costs money.<br><a href="Accounts.dc.html" style="{LINK}">Use an account on a plan</a></p>'
    runs = f'<div>{lab("Runs on")}<button style="display: flex; align-items: center; gap: 9px; width: 100%; box-sizing: border-box; height: 40px; padding: 0 13px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); font-size: 15px"><span style="flex: 1; text-align: left">{"OpenRouter" if paid else "Claude, account 1"}</span>{DOWN(p, 15)}</button>{costs if paid else f"<p style=\"margin: 6px 0 0; font-size: 13px; {MUT}\">Signed in with a plan</p>"}</div>'
    model = ""
    if paid:
        import openrouter as prices
        model = (f'<div>{prices.price_head()}{prices.featured_row(p, active=True)}'
                 f'{prices.price_detail(prices.FEATURED)}</div>')
    if choosing: name = box("name", "Name", "Cormo")
    if choosing: runs = f'<div>{lab("Runs on")}<div style="position: relative"><button aria-haspopup="listbox" aria-expanded="true" style="display: flex; align-items: center; gap: 9px; width: 100%; box-sizing: border-box; height: 40px; padding: 0 13px; border: 1px solid var(--acc); border-radius: 8px; background: var(--card); font-size: 15px"><span style="flex: 1; text-align: left; {MUT}">Choose an account</span>{DOWN(p, 15)}</button>{choosing(p)}</div></div>'
    good = box("good", "Good at", "Layouts and small drawings", "Helps you to choose who gets an issue. You can leave it empty.")
    teams = f'<div style="display: flex; align-items: center; justify-content: space-between">{lab("May work in").replace("margin-bottom: 6px; ", "")}{seg(p, "Every team", "Every team", "Only some")}</div>'
    gap = 15 if small else 20
    body = f'<div style="padding: {14 if small else 18}px 20px {17 if small else 22}px; display: flex; flex-direction: column; gap: {gap}px"><div>{lab("Face")}<div style="display: flex; justify-content: space-between; margin: 0 -5px">{faces}</div></div><div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px">{name}{runs}</div>{model}{good}{teams}</div>'
    off = small or choosing
    go = f'<button {"disabled" if off else ""} style="{PRIM}{"; background: var(--sel); color: var(--mut)" if off else ""}">{"Add" if small else "Add Cormo"}</button>'
    d = dialog("Add an agent", 560, title("Add an agent") + body + footer("You can change all of this later.", "Cancel", go))
    html = page("Adding an agent", p, crewpage(p, small) + veil(d, 50 if small else 78 if paid else 150), small)
    return prices.priced_page(html) if paid else html
def AgentSignOn(other=False):
    """`other`: its account has a settings folder of its own, which only `non run` uses."""
    p = Page()
    copy = f'<button style="{SEC}; flex: none; align-self: flex-start; height: 28px; margin: -3px -6px -3px 0; padding: 0 10px; font-size: 13px; font-family: inherit">Copy</button>' if other else ""
    text = lambda t: f'<div style="display: flex; gap: 12px; padding: 13px 15px; border: 1px solid var(--line); border-radius: 9px; background: var(--well)"><div style="flex: 1; min-width: 0; {MONO}; line-height: 1.75">{t}</div>{copy}</div>'
    say = lambda t: f'<p style="margin: 0; line-height: 1.5; text-wrap: pretty">{t}</p>'
    name, help_ = "In Nonlinear, where our issues are, your name is Cormo.", "For everything else: <strong>non --help</strong>"
    head = f'<div style="padding: 24px 20px 0; display: flex; align-items: center; gap: 15px">{p.av("Cormo", 54)}<div style="line-height: 1.4"><h2 style="margin: 0; font-size: 19px; font-weight: 700">Cormo is in the crew</h2><p style="margin: 0; {MUT}">Runs on Claude, account {2 if other else 1}</p></div></div>'
    if other:
        parts = [say("An ordinary session of Claude would run on account 1. So start this one in Terminal, in the folder of your project. It signs Cormo on by itself:"), text("<strong>non --agent Cormo run -- claude</strong>"),
                 say("Then paste this as your first message:"), text(f"{name}<br>See what you could do: <strong>non next</strong><br>{help_}")]
    else:
        parts = [say("Cormo starts to work once a session knows its name. Open a new session of Claude in the folder of your project, and paste this:"), text(f"{name}<br>Sign on first: <strong>non --agent Cormo sign-on</strong><br>Then see what you could do: <strong>non --agent Cormo next</strong><br>{help_}")]
    body = f'<div style="padding: 18px 20px 20px; display: flex; flex-direction: column; gap: 12px">{"".join(parts)}</div>'
    d = dialog("Cormo is in the crew", 620 if other else 560, head + body + footer("You find this again in the menu of Cormo, under “Show how to sign on”.", *(("", f'<button style="{PRIM}">Done</button>') if other else ("Done", f'<button style="{PRIM}">Copy the text</button>'))))
    return page("How an agent signs on", p, crewpage(p, False) + veil(d, 190))

# ------------------------------------------------ Retiring an agent, and bringing it back
def without_last(rows):
    """The crew list without its last line, and that line."""
    i, j = rows.rindex("<a href"), rows.rindex("</a>") + 4
    return rows[:i], rows[i:j], rows[j:]
def crewwith(p, small, on, change):
    """The crew page. `change` gets the last line of the list and gives back what stands there."""
    before, last, after = without_last(crewlist(p, small, on))
    return sidebar(p, "crew", small) + main(crewhead("crew", f'<button style="{PRIM}">{p.ic("plus", 16)}Add an agent</button>') + before + change(last) + after)
def AgentMenu():
    p = Page()
    menu = f'<div role="menu" aria-label="Romney" style="{POP}; position: absolute; z-index: 2; right: 12px; top: 48px; width: 236px">{menuline(p.ic("write", 17), "Change it")}{menuline(p.ic("send", 17), "Show how to sign on")}<div style="margin: 6px 3px; border-top: 1px solid var(--line)"></div>{menuline(p.ic("moon", 17), "Retire…", on=True)}</div>'
    dots = f'<span role="button" tabindex="0" aria-label="More about Romney" aria-expanded="true" style="position: absolute; right: 12px; top: 14px; width: 30px; height: 30px; display: grid; place-items: center; border-radius: 7px; background: var(--card); --ko: var(--card)">{p.ic("more", 18)}</span>'
    return page("An agent’s menu", p, crewwith(p, False, "Romney", lambda r: f'<div style="position: relative">{r}{dots}{menu}</div>'))
def AgentRetire(small=False):
    """In the small window the agent still has something."""
    p = Page()
    who = "Merino" if small else "Romney"
    has = (f'<p style="margin: 0 0 9px; line-height: 1.5"><strong>Merino is working on NON-14.</strong> It goes back to To do, with a note on how far Merino got.</p><p style="margin: 0 0 9px; line-height: 1.5">NON-35 loses its owner.</p>' if small else '<p style="margin: 0 0 9px; line-height: 1.5">Romney has no issue now, so none goes back to To do.</p>')
    d = dialog(f"Retire {who}?", 480, f'<div style="padding: 22px 20px 12px; display: flex; gap: 16px">{p.av(who, 52)}<div style="flex: 1"><h2 style="margin: 0 0 7px; font-size: 19px; line-height: 1.3; font-weight: 700">Retire {who}?</h2>{has}<p style="margin: 0 0 9px; line-height: 1.5">It can’t sign on any more, from this moment on. Its name stays on everything that it did.</p></div></div>' + footer("You can bring it back at any time.", "Cancel", f'<button style="{PRIM}">Retire {who}</button>'))
    return page("Retiring an agent", p, crewpage(p, small) + veil(d, 120 if small else 230), small)
def AgentRetired():
    p = Page()
    def gone(_):
        return f'<h2 style="margin: 24px 0 8px; padding: 12px 14px 0; border-top: 1px solid var(--line); font-size: 13px; font-weight: 500; {MUT}">Retired</h2><div style="display: flex; align-items: center; min-height: 58px; padding: 0 14px"><span style="display: flex; opacity: .55; filter: grayscale(1)">{p.av("Romney", 38)}</span><span style="flex: 1; padding-left: 12px; line-height: 1.35"><span style="font-size: 15px; font-weight: 700">Romney</span><br><span style="font-size: 13px; {MUT}">Retired just now. It finished 2 issues in the last 30 days.</span></span><button style="{SEC}">{p.ic("undo", 16)}Bring back</button></div>'
    return page("An agent is retired", p, crewwith(p, False, "", gone))

# name: (title on the canvas, how it is drawn, small)
C = [
 [("Accounts", "AI accounts", Accounts, False), ("AccountsAsking", "AI accounts, while you sign in", lambda: Accounts(asking=True), False), ("AccountAdd", "Adding another account", AccountAdd, False),
  ("AccountsDark", "AI accounts, dark", dark("Accounts", "AI accounts, dark"), False), ("AccountsSmall", "AI accounts, smallest window", lambda: Accounts(True), True)],
 [("Hooks", "Hooks: no sign from Codex yet", Hooks, False), ("HooksAdd", "Adding hooks: what is added, and why", HooksAdd, False), ("HooksSmall", "Hooks, smallest window", lambda: Hooks(True), True), ("HooksAddSmall", "Adding hooks, smallest window", lambda: HooksAdd(True), True)],
 [("AgentAdd", "Adding an agent", AgentAdd, False), ("AgentSignOn", "An agent is added: how it signs on", AgentSignOn, False), ("AgentSignOnRun", "An agent is added on another account: how it signs on", lambda: AgentSignOn(True), False), ("AgentAddPaid", "Adding an agent on an account with a paid key", lambda: AgentAdd(paid=True), False), ("AgentAddDark", "Adding an agent, dark", dark("AgentAdd", "Adding an agent, dark"), False), ("AgentAddSmall", "Adding an agent, smallest window: the name is taken", lambda: AgentAdd(True), True)],
 [("AgentMenu", "An agent’s menu", AgentMenu, False), ("AgentRetire", "Retiring an agent", AgentRetire, False), ("AgentRetired", "A retired agent, and how to bring it back", AgentRetired, False), ("AgentRetireSmall", "Retiring an agent that still has something, smallest window", lambda: AgentRetire(True), True)],
]
