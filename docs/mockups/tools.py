"""Tools and skills: what the agents can use, on which accounts it works, and which guides each run gets."""
from kit import *
from accounts import QUIET, footer, title
from accounts_more import AWAY, CODEX, GEMINI, GLM, KEY, LINK, ONE, TWO, swap, thumb
from chats import SMALL, UL, purpose
from daily import DOWN, page
from issue import prop, value
from routing import B, INFO, RUNS, card, changed, column, far, flip, fold, info, intro, issue38, named, radios, told
from screens import MUT
from teams import adding

# ------------------------------------------------ What all of these drawings say
# The words: a tool is something an agent can use, such as GitHub. A skill is a guide for one kind of work. A plug-in is a package of both,
# made for one program. Each of them has its sentence where it first stands.
ACCOUNTS = [ONE, TWO, CODEX, KEY, GEMINI, GLM]  # as on the page AI accounts, in its order
NOTION = "Notion"
# How a tool can come to every account. gh: through GitHub's own program, which is signed in already. once: one sign-in in the service's own
# page. key: a key that the owner makes at the service. A third kind lets in only apps that it has chosen (Figma, Google's calendar): there each
# account connects by itself, and the page says so as a fact. Figma among the suggestions shows it.
# name, what it is, where it is (on: it works, out: signed out there), the one program that a plug-in is made for, the way
TOOLS = [("GitHub", "Issues, pull requests and code", {a: "on" for a in ACCOUNTS}, "", "gh"),
         (NOTION, "Your notes and pages", {ONE: "on", CODEX: "on"}, "", "once"),
         ("Sentry", "Errors from your running app", {**{a: "on" for a in ACCOUNTS}, CODEX: "out"}, "", "once"),
         ("Security review", "A plug-in: tools and skills in one package", {ONE: "on", TWO: "on"}, "Claude", "")]
OPEN = TOOLS[1]  # the one that the drawings open
def among(names): return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"
def works(tool):
    """Where a tool works, in a few words. The same words stand wherever the tool is named."""
    _, _, has, only, way = tool
    on, out = [a for a in ACCOUNTS if has.get(a) == "on"], [a for a in ACCOUNTS if has.get(a) == "out"]
    if way == "gh": return "all", "All your agents, through gh on this Mac"
    if out: return "out", f"Signed out on {among(out)}"
    if only: return "only", f"Only on {only}"
    if len(on) == len(ACCOUNTS): return "all", "On all your accounts"
    return "part", f"On {len(on)} of {len(ACCOUNTS)}: {among(on)}"
assert [works(t)[1] for t in TOOLS] == ["All your agents, through gh on this Mac", f"On 2 of 6: {ONE} and {CODEX}", f"Signed out on {CODEX}", "Only on Claude"]
MORE = ["Who may use which tool", "Tools that are turned off", "Agents that you opened outside of Nonlinear"]  # what the folded line of the tools holds
# name, what it is good for, why it is suggested here, who makes it
SUGGEST = [("Figma", "Agents read your designs, and build from them.", "Look and feel has screens. Figma only lets in chosen apps: each account connects by itself", "Figma"),
           ("Playwright", "Agents open your pages in a browser, and try them as you would.", "Phone app has pages for the web", "Microsoft"),
           ("Linear", "Agents read the issues that are still there.", "your team moves over from Linear", "Linear")]
CHECKED = "December 20"  # the day when somebody last went through Nonlinear's own list by hand

INFO.update({  # the little i: only added at the end, because each one is numbered by its place
 "Agents get it": "When it fits: a run gets it if its work suits. Always: every run gets it. Only when I say so: nobody gets it until you add it at an issue.",
 "Keychain": "The Mac’s own safe for passwords. Most apps on your Mac keep theirs there.",
 "Opened": "A run first gets only the name of a skill and one sentence. It opens the whole guide when it needs it. A skill that is never opened only takes up room.",
})
assert not [k for k, t in INFO.items() if len(t) > 240], "The little i has at most 240 characters."

# ------------------------------------------------ The page
def toolspage(p, body, small=False, over=""):
    """The frame of Crew and accounts, with the seventh tab. In the smallest window the name of the page leaves the head, so that all tabs
    stay in sight: the list at the left says where one is. A screen reader still gets the name."""
    head = crewhead("tools", all_=True, small=small, tools=True)
    if small:
        hidden = "position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); "
        assert head.count('<h1 style="') == 1
        head = head.replace('<h1 style="', f'<h1 style="{hidden}', 1)
    return sidebar(p, "crew", small) + main(head + body) + over
def top(p, on, right=""):
    """The switch between the two halves of the page."""
    return f'<div style="display: flex; align-items: center; gap: 12px; min-height: 30px; margin-bottom: 12px">{radios(p, "Tools or skills", on, "Tools", "Skills")}<span style="flex: 1"></span>{right}</div>'
def sealed(p, strong, rest):
    """How it is at first, in one sentence, with the way to change it beside it."""
    return f'<p style="margin: 12px 2px 0; display: flex; gap: 10px; line-height: 1.5">{p.ic("seal", 19, "flex: none; margin-top: 1px; color: var(--done)")}<span><strong>{strong}</strong> {rest} <button aria-haspopup="dialog" aria-label="Change what a tool may do by itself" style="{LINK}; margin-left: 4px">Change…</button></span></p>'
def toolrow(p, tool, first, small=False):
    name, what, _, only, _ = tool
    kind, where = works(tool)
    on = sum(how == "on" for how in tool[2].values())
    rest = f"the other {on}" if on == len(ACCOUNTS) - 1 else f"{on} of the others"
    mark = p.st({"all": "done", "only": "done", "part": "progress", "out": "todo"}[kind], 20)
    says_ = {"all": f'{where}. <span style="{MUT}">That is GitHub’s own program, and it is signed in.</span>' if tool[4] == "gh" else where, "part": where, "out": f'<span style="{B}; color: var(--prog)">{where}.</span> <span style="{MUT}">It works on {rest}.</span>',
             "only": f'{where}. <span style="{MUT}">A plug-in works only in the program it was made for.</span>'}[kind]
    act = {"part": f'<button aria-haspopup="dialog" aria-label="Use {name} everywhere" style="{SEC}">Use it everywhere</button>',
           "out": f'<button aria-label="Sign in to {name} on {CODEX}" style="{SEC}">Sign in…</button>'}.get(kind, "")
    to = 'href="ToolOpenTwoGroups.dc.html"' if tool is OPEN else 'href="ToolKey.dc.html"' if tool[4] == "gh" else 'role="link" tabindex="0"'
    does = "" if small else f'<span style="{MUT}">{what}</span>'
    return f'<li style="display: flex; align-items: center; gap: 12px; padding-right: 14px{"" if first else "; border-top: 1px solid var(--line)"}"><a {to} style="flex: 1; min-width: 0; display: flex; align-items: flex-start; gap: 13px; padding: {"9px 0 10px" if small else "11px 0 12px"} 16px; line-height: 1.45"><span style="display: flex; padding-top: 1px">{mark}</span><span style="flex: 1; min-width: 0"><span style="display: flex; align-items: baseline; gap: 10px"><span style="font-size: 15px; font-weight: 700">{name}</span>{does}</span><span style="display: block">{says_}</span></span></a>{act}{far(p)}</li>'
def suggestrow(p, s, first, small=False):
    name, good, why, _ = s
    to = 'aria-haspopup="dialog"'
    return f'<li style="display: flex; align-items: center; gap: 12px; padding: {"8px 14px 9px" if small else "10px 14px 11px"} 16px{"" if first else "; border-top: 1px solid var(--line)"}"><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: flex; align-items: baseline; gap: 10px"><span style="flex: none; font-size: 15px; font-weight: 700">{name}</span><span>{good}</span></span><span style="display: block; {MUT}">Because {why}.</span></span><button {to} aria-label="Add {name}" style="{SEC}">Add…</button></li>'
def moretools(p):
    """What the folded line of the tools holds. Each of the three works as it is."""
    one = lambda name, text, right: f'<li style="display: flex; align-items: center; gap: 14px; padding: 9px 14px 10px 41px; border-top: 1px solid var(--line)"><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: block; {B}">{name}</span><span style="display: block; {SMALL}; {MUT}; text-wrap: pretty">{text}</span></span>{right}</li>'
    pick = lambda label, v: f'<button aria-haspopup="dialog" aria-label="{label}: {v}. Change" style="{SEC}; height: 30px; {SMALL}; font-weight: 500">{v}{DOWN(p, 11)}</button>'
    return f'<ul style="{UL}">{one(MORE[0], "At first every agent may. You can keep a tool to a project, a kind of work or single agents.", pick(MORE[0], "Whoever needs it"))}{one(MORE[1], "Off is off, from the next run on: for one agent, one project or all.", pick(MORE[1], "None"))}{one(MORE[2], "They get these tools too, with the rights of their crew member. Their own tools stay theirs.", f"<span style=\"flex: none; margin-right: -8px\">{flip(False, MORE[2])}</span>")}</ul>'
def toolsbody(p, small=False, more=False):
    look = f'<button style="{LINK}; {SMALL}">Check now</button><span style="{SMALL}; {MUT}">This connects to each of them for a moment.</span>'
    text = intro("Tools are what your agents can use besides your code, such as GitHub or a calendar.", small).replace("margin: 0 0 18px", "margin: 0 0 3px").replace("margin: 0 0 12px", "margin: 0 0 2px")
    text += f'<p style="margin: 0 0 {10 if small else 13}px; {MUT}">What your accounts have already is here. Nonlinear looks at names and addresses here, and at no sign-in. <span style="{SMALL}; white-space: nowrap">Tools are also called MCP servers.</span></p>'
    rows = [toolrow(p, t, i == 0, small) for i, t in enumerate(TOOLS)]
    rows += [f'<li style="border-top: 1px solid var(--line)">{fold(p, "More options", len(MORE), "Who may use what, turning one off, agents from outside. You don’t need these.", open_=more)}{moretools(p) if more else ""}</li>', adding(p, "Add a tool")]
    asks = sealed(p, "An agent asks you before a tool changes or sends something.", "That is how it is at first.")
    three = card([suggestrow(p, s, i == 0, small) for i, s in enumerate(SUGGEST)], "Three that could help")
    own = f'<p style="margin: 9px 2px 0; {SMALL}; line-height: 1.5; {MUT}">From Nonlinear’s own short list, checked by hand on {CHECKED}. Nobody can pay to be on it, and nothing is added by itself.</p>'
    return column(top(p, "Tools", look) + text + card(rows, "What is connected") + asks + f'<h2 style="margin: {18 if small else 24}px 0 9px; font-size: 15px; font-weight: 700">Three that could help</h2>' + three + own, small)
def Tools(small=False, mode="Light", more=False):
    p = Page()
    return page("Tools and skills, with all options" if more else "Tools and skills", p, toolspage(p, toolsbody(p, small, more), small) + (thumb(74, 330) if small else ""), small, mode=mode)

# ------------------------------------------------ Use it everywhere
def steps(*lines):
    """What happens, one short sentence after the other."""
    one = lambda i, t: f'<li style="display: flex; gap: 10px"><span aria-hidden="true" style="flex: none; width: 20px; height: 20px; margin-top: 1px; display: grid; place-items: center; border-radius: 10px; background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); {SMALL}; {B}">{i}</span><span>{t}</span></li>'
    return f'<ol style="{UL}; margin-top: 10px; display: flex; flex-direction: column; gap: 7px; line-height: 1.45">{"".join(one(i + 1, t) for i, t in enumerate(lines))}</ol>'
def ToolEverywhere(each=False):
    """One sign-in through Nonlinear, and why it is needed although two accounts have the tool already. `each`: the second way, opened."""
    p = Page()
    tool, name = OPEN, OPEN[0]
    has = [a for a in ACCOUNTS if tool[2].get(a) == "on"]
    rest = [a for a in ACCOUNTS if a not in has]
    once = purpose(True, "Sign in once, through Nonlinear", f"Then every agent that Nonlinear starts can use it, on all {len(ACCOUNTS)} accounts.",
                   steps(f"{name}’s own page opens, and you sign in there.", f"Nonlinear keeps the sign-in in the Mac’s Keychain.{info('Keychain')}", f"Every agent can use {name}, and none of them sees the sign-in."))
    why = f'<p style="margin: 0 2px; line-height: 1.5; text-wrap: pretty"><strong>Why sign in again?</strong> {among(has)} each have a sign-in of their own, and Nonlinear doesn’t keep those. So it gets one for itself, once. What those two have stays as it is.</p>'
    alone = f'<div style="padding: 2px 20px 18px">{purpose(False, "On each account by itself", f"Nonlinear shows you the steps, one account after the other: {len(rest)} sign-ins, each in the company’s own program. Agents on an account then use what that account has.")}<p style="margin: 9px 2px 0; {SMALL}; line-height: 1.5; {MUT}">This is the only way for a plug-in, and for what lives in your account at a company.</p></div>' if each else ""
    body = f'<div role="radiogroup" aria-label="How" style="padding: 15px 20px 0; display: flex; flex-direction: column; gap: 15px"><div>{once}</div>{why}<div style="margin: 0 -20px; border-top: 1px solid var(--line)">{fold(p, "Another way", "", f"Each account by itself, {len(rest)} sign-ins. You don’t need this.", open_=each, pad=20)}{alone}</div></div>'
    d = dialog(f"Use {name} everywhere", 600, title(f"Use {name} everywhere", f"It works on {len(has)} of your {len(ACCOUNTS)} accounts now.") + body + footer("You can take it away again at any time.", "Cancel", f'<button style="{PRIM}">Open {name}’s sign-in page</button>'))
    return page("Use a tool everywhere, with the other way" if each else "Use a tool everywhere", p, toolspage(p, toolsbody(p)) + veil(d, 84 if each else 120))

def ToolKey():
    """The second kind of service: no page to sign in for an app like this one, so the owner makes a key there and pastes it once. Here: GitHub, where gh works already."""
    p = Page()
    gh = f'<div style="display: flex; gap: 11px; padding: 11px 14px 12px; border: 1px solid var(--line); border-radius: 9px; line-height: 1.5">{p.st("done", 19)}<span style="text-wrap: pretty"><strong>gh works already.</strong> It is GitHub’s own program on this Mac, and it is signed in. All your agents use it, so you don’t need anything here.</span></div>'
    key = purpose(True, "A key that you make at GitHub", f"For GitHub’s own tools for agents. Every agent that Nonlinear starts can use them, on all {len(ACCOUNTS)} accounts.",
                  steps("GitHub’s page for keys opens. You make one there that can only read.", "You paste it here, once.", f"Nonlinear keeps it in the Mac’s Keychain, and no agent sees it.{info('Keychain')}"))
    field = f'<div style="display: flex; align-items: center; gap: 8px"><div role="textbox" aria-label="The key from GitHub" style="flex: 1; min-width: 0; box-sizing: border-box; height: 36px; padding: 7px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); line-height: 20px; {MUT}">Paste the key here</div><button aria-haspopup="dialog" style="{SEC}; height: 36px">Show me how</button></div>'
    why = f'<p style="margin: 0 2px; line-height: 1.5; text-wrap: pretty"><strong>Why a key?</strong> GitHub has no page to sign in for an app like this one yet. A key that can only read changes nothing. You can let it do more later, at GitHub.</p>'
    body = f'<div style="padding: 15px 20px 19px; display: flex; flex-direction: column; gap: 14px">{gh}<div role="radiogroup" aria-label="How">{key}</div>{field}{why}</div>'
    d = dialog("GitHub’s own tools", 600, title("GitHub’s own tools", "One more way to GitHub, for whoever wants it.") + body + footer("You can take it away again at any time.", "Cancel", f'<button aria-disabled="true" style="{PRIM}; opacity: .42">Use this key</button>'))
    return page("A key that is made by hand", p, toolspage(p, toolsbody(p)) + veil(d, 100))

# ------------------------------------------------ Skills
# name, its sentence, when agents get it, where it came from, how many runs got it, how many of them opened it
WHEN = ["When it fits", "Always", "Only when I say so"]
SKILLS = [("Write a test first", "A failing test before any code", "Always", ONE, 46, 41),
          ("Draw a screen", "The colors, icons and spacing of this app", "When it fits", ONE, 14, 12),
          ("Review a pull request", "What to look at, and how to say it", "When it fits", CODEX, 31, 22),
          ("What is new", "The notes for a new version, in plain words", "Only when I say so", TWO, 3, 3),
          ("Spreadsheets", "Reading and making spreadsheet files", "When it fits", ONE, 20, 0)]
# the others, all of them as at first: when it fits. Name, and where it was found
OTHERS = {"Plain words on the screen": ONE, "Dates and times": CODEX, "Commit messages": CODEX, "PDF files": ONE, "Shell scripts": CODEX, "Long documents": ONE, "Icons": ONE, "Slides": ONE, "Change the database": TWO}
FOUND = {a: [s[0] for s in SKILLS if s[3] == a] + [n for n, at in OTHERS.items() if at == a] for a in ACCOUNTS}
FOUND = {a: names for a, names in FOUND.items() if names}
HOWMANY = ["8", "20", "All"]  # how many skills one run gets at most. The first is how it is at first
MOST = int(HOWMANY[0])
SELDOM = 20  # a skill that this many runs got and none opened is offered for "Only when I say so"
assert all(s[2] in WHEN and s[5] <= s[4] for s in SKILLS) and [s[0] for s in SKILLS if s[4] >= SELDOM and s[5] == 0] == ["Spreadsheets"]
assert (sum(map(len, FOUND.values())), len(FOUND)) == (len(SKILLS) + len(OTHERS), 3) == (14, 3), "The first look says: 14 skills found in 3 accounts."
def skillrow(p, s, first, cols):
    name, what, when, came, got, opened = s
    pick = f'<button aria-haspopup="listbox" aria-label="{name}: agents get it {when[0].lower() + when[1:]}. Change" style="justify-self: start; display: flex; align-items: center; gap: 7px; height: 30px; padding: 0 9px 0 10px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); {SMALL}; font-weight: {500 if when == WHEN[0] else 600}; white-space: nowrap">{when}{DOWN(p, 11)}</button>'
    used = f'<span style="{B}; color: var(--prog)">Never, in {got} runs</span>' if not opened else f"{opened} of {got} runs"
    offer = ""
    if got >= SELDOM and not opened:
        offer = f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 1px 16px; padding: 0 14px 12px 16px; line-height: 24px"><span>It only takes up room in those runs. Give it only when you say so?</span><span style="display: inline-flex; gap: 16px"><button aria-label="Yes, give {name} only when I say so" style="{LINK}">Yes, only then</button><button aria-label="Not now: {name}" style="{AWAY}">Not now</button></span></div>'
    return f'<li style="{"" if first else "border-top: 1px solid var(--line)"}"><div style="{cols}; min-height: 54px; padding: 0 14px 0 16px"><span style="min-width: 0; line-height: 1.4"><span style="display: block; font-size: 15px; font-weight: 700">{name}</span><span style="display: block; {SMALL}; {MUT}">{what}</span></span>{pick}<span style="{SMALL}; {MUT}">{came}</span><span style="{SMALL}">{used}</span>{far(p)}</div>{offer}</li>'
def skillstext(small=False, most=HOWMANY[0]):
    """The first sentence follows the setting. Why a number helps is said once on the page: here in a few words, and in full beside the setting."""
    gets = "Each run gets all of them." if most == HOWMANY[-1] else f"Each run gets only those that fit it, at most {most}."
    text = intro(f"Skills are guides for one kind of work. {gets}", small).replace("margin: 0 0 18px", "margin: 0 0 3px")
    rest = "A program may shorten such a long list by itself." if most == HOWMANY[-1] else "So the right one isn’t lost among the others. An agent can still look for the rest."
    return text + f'<p style="margin: 0 0 16px; {MUT}; text-wrap: pretty">{rest}</p>'
PLUG = f'<p style="margin: 9px 2px 0; {SMALL}; line-height: 1.5; {MUT}">Skills that are part of a plug-in aren’t in this list. They work only in the program the plug-in was made for.</p>'
def skillsmore(p, most=HOWMANY[0]):
    """What the folded line of the skills holds."""
    return f'<div style="display: flex; align-items: center; gap: 14px; padding: 9px 14px 11px 41px; border-top: 1px solid var(--line)"><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: block; {B}">How many skills a run gets at most</span><span style="display: block; {SMALL}; {MUT}; text-wrap: pretty">{MOST} at first. With more, the programs shorten the list by themselves, and the one that is needed may be gone.</span></span>{radios(p, "How many skills a run gets at most", most, *HOWMANY)}</div>'
def skillsbody(p, small=False, more=False, most=HOWMANY[0]):
    cols = "display: grid; grid-template-columns: minmax(0, 1fr) 164px 124px 108px 13px; align-items: center; gap: 12px"
    heads = f'<li style="{cols}; min-height: 34px; padding: 0 14px 0 16px; background: var(--well); --ko: var(--well); {SMALL}; {B}"><span>{len(SKILLS) + len(OTHERS)} skills, for every account</span><span>{named("Agents get it")}</span><span>Found in</span><span>{named("Opened")}</span><span></span></li>'
    rows = [heads] + [skillrow(p, s, False, cols) for s in SKILLS]
    rows += [f'<li style="border-top: 1px solid var(--line)">{fold(p, f"{len(OTHERS)} more", "", f"{", ".join(list(OTHERS)[:3])}, and {len(OTHERS) - 3} others", f"<span style=\"{MUT}\">{WHEN[0]}</span>", pad=14)}</li>', adding(p, "Add a skill"),
             f'<li style="border-top: 1px solid var(--line)">{fold(p, "More options", 1, "How many skills a run gets. You don’t need this.", changed(1) if most != HOWMANY[0] else "", more, pad=14)}{skillsmore(p, most) if more else ""}</li>']
    return column(top(p, "Skills") + skillstext(small, most) + card(rows, "Your skills") + PLUG, small)
def Skills(more=False, most=HOWMANY[0]):
    p = Page()
    return page("Skills, with all options" if more else "Skills", p, toolspage(p, skillsbody(p, more=more, most=most)))
def SkillsFirst():
    """The first look: the skills are in the accounts, and one press brings them into one place."""
    p = Page()
    n = sum(map(len, FOUND.values()))
    def acc(a, names):
        return f'<li style="display: grid; grid-template-columns: 172px 62px minmax(0, 1fr); align-items: center; gap: 12px; min-height: 42px; padding: 0 16px; border-top: 1px solid var(--line)"><span style="font-size: 15px; {B}">{a}</span><span style="{SMALL}; {MUT}">{len(names)} skill{"" if len(names) == 1 else "s"}</span><span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; {MUT}">{", ".join(names)}</span></li>'
    found = f'<li style="display: flex; align-items: center; gap: 10px; padding: 13px 14px 14px 16px"><span style="flex: 1; min-width: 0; padding-right: 6px; line-height: 1.45"><span style="display: block; font-size: 15px; font-weight: 700">{n} skills found in {len(FOUND)} accounts</span><span style="display: block; text-wrap: pretty">They work where they are. Bring them in, and every account gets them.</span></span><button style="{PRIM}">Bring them all in</button><button aria-haspopup="dialog" style="{SEC}">Choose…</button></li>'
    rows = [found] + [acc(a, names) for a, names in FOUND.items()]
    kept = f'<p style="margin: 9px 2px 0; {SMALL}; line-height: 1.5; {MUT}">Nothing is taken out of an account. The copy there is only turned off, so that no agent gets a skill twice.</p>'
    return page("Skills, at the first look", p, toolspage(p, column(top(p, "Skills") + skillstext() + card(rows, "Skills that were found") + kept)))

# ------------------------------------------------ One tool, opened
def pageof(p, name): return f'<div style="display: flex; align-items: center; gap: 9px"><a href="ToolsUpdated.dc.html" style="{B}; color: var(--acc)">Tools and skills</a><span style="display: flex; {MUT}">{p.ic("chevron", 12)}</span><h2 style="margin: 0; font-size: 21px; line-height: 1.25; font-weight: 700">{name}</h2></div>'
# For each account where it is missing: what is missing, and why
MISSING = {TWO: ("Not connected", "What is connected in one account at Anthropic isn’t in the other."), KEY: ("Not set up", "This account has a folder of its own."),
           GEMINI: ("Not set up", "Nobody has added it to Antigravity."), GLM: ("Not set up", "Nobody has added it there.")}
THERE = {ONE: "Connected in this account at Anthropic", CODEX: "Set up in Codex on this Mac"}
assert set(THERE) == {a for a, how in OPEN[2].items() if how == "on"} and set(MISSING) | set(THERE) == set(ACCOUNTS)
# what it does, in the tool's own words as far as it says so, and who may
MAY = ["Asks you first", "May do it by itself", "Never"]  # the three choices for each kind of thing that a tool does
CAN = [("Reads", "Your pages, and what stands in them", MAY[1]), ("Changes", "Writes pages, and changes them", MAY[0]), ("Sends", "Shows a page to other people", MAY[0])]
assert all(c[2] in MAY for c in CAN) and [c[2] for c in CAN[1:]] == [MAY[0]] * 2, "What changes or sends something asks first, until the owner chooses otherwise."
def ToolOpen():
    """A line for each account: where it works, what is missing and why. Then what it can do, and who may use it."""
    p = Page()
    name, what, has, *_ = OPEN
    h = lambda t, right="": f'<div style="display: flex; align-items: baseline; gap: 10px; margin: 15px 0 7px"><h3 style="margin: 0; font-size: 15px; font-weight: 700">{t}</h3><span style="{SMALL}; {MUT}">{right}</span></div>'
    def acc(i, a):
        on = a in THERE
        state = f'<span style="{B}">Works</span><span style="{MUT}">{THERE[a]}</span>' if on else f'<span style="{B}">{MISSING[a][0]}</span><span style="{MUT}">{MISSING[a][1]}</span>'
        return f'<li style="display: grid; grid-template-columns: 20px 208px 118px minmax(0, 1fr); align-items: center; gap: 12px; min-height: 40px; padding: 0 16px{"; border-top: 1px solid var(--line)" if i else ""}">{p.st("done" if on else "todo", 18)}<span style="font-size: 15px; {B if on else "font-weight: 500"}">{a}</span>{state}</li>'
    can = lambda i, does, t, may: f'<li style="display: grid; grid-template-columns: 20px 208px minmax(0, 1fr) auto; align-items: center; gap: 12px; min-height: 40px; padding: 0 16px{"; border-top: 1px solid var(--line)" if i else ""}"><span></span><span style="font-size: 15px; {B}">{does}</span><span>{t}</span><button aria-haspopup="listbox" aria-label="{does}: {may[0].lower() + may[1:]}. Change" style="display: flex; align-items: center; gap: 7px; height: 30px; margin-right: -4px; padding: 0 9px 0 10px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); {SMALL}; font-weight: {600 if may == MAY[0] else 500}; white-space: nowrap">{may}{DOWN(p, 11)}</button></li>'
    who = f'<li style="display: flex; align-items: center; gap: 14px; padding: 9px 14px 10px 48px"><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: block; font-size: 15px; {B}">Whoever needs it</span><span style="display: block; {MUT}">Every agent may, in every project. You can keep it to projects, kinds of work or single agents.</span></span><button aria-haspopup="dialog" aria-label="Who may use {name}: whoever needs it. Change" style="{SEC}">Change…</button></li>'
    alone = f'<li style="display: flex; align-items: center; gap: 14px; padding: 9px 14px 10px 48px; border-top: 1px solid var(--line)"><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: block; font-size: 15px; {B}">Also in work that runs by itself</span><span style="display: block; {MUT}">On at first, as it is in the account’s own program. Work that nobody watches can use it, too.</span></span><span style="flex: none; margin-right: -8px">{flip(True, "Also in work that runs by itself")}</span></li>'
    head = f'<div style="display: flex; align-items: flex-end; gap: 12px"><div style="flex: 1; min-width: 0; line-height: 1.45">{pageof(p, name)}<p style="margin: 4px 0 0">{what}. <span style="{MUT}">{name} makes it. It runs at {name}, and not on this Mac.</span></p></div><button aria-haspopup="dialog" style="{SEC}">Use it everywhere</button></div>'
    n = len(THERE)
    fills = ""
    told = f'<p style="margin: 8px 2px 0; {SMALL}; line-height: 1.5; {MUT}; text-wrap: pretty">This counts where the tool comes through Nonlinear. On {among(list(THERE))} it is their own: there the program asks or doesn’t, and Nonlinear can’t see what is done with it.</p>'
    more = f'<div style="margin-top: 6px">{fold(p, "More options", 2, "Turn it off for a while, or take it away. You don’t need these.", pad=2)}</div>'
    body = head + h("Where it works", f"On {n} of {len(ACCOUNTS)} accounts. “Use it everywhere” fills the other {len(MISSING)} with one sign-in.") + card([acc(i, a) for i, a in enumerate(ACCOUNTS)], "Where it works") + fills + h("What it may do") + card([can(i, *c) for i, c in enumerate(CAN)], "What it may do") + told + h("Who may use it") + card([who, alone], "Who may use it") + more
    return page("A tool, opened", p, toolspage(p, column(body, wide=860, pad=16)))

# ------------------------------------------------ A suggestion, before it is added
def ToolAdd():
    """Who made it, where it runs and what it can do. One press adds it."""
    p = Page()
    name, good, _, maker = SUGGEST[1]
    row = lambda k, v, first=False: f'<div style="display: flex; gap: 14px; padding: 10px 0 11px{"" if first else "; border-top: 1px solid var(--line)"}"><dt style="flex: none; width: 138px; {MUT}">{k}</dt><dd style="margin: 0; flex: 1; min-width: 0; line-height: 1.5">{v}</dd></div>'
    does = lambda k, t: f'<span style="display: flex; gap: 10px"><span style="flex: none; width: 70px; {B}">{k}</span><span>{t}</span></span>'
    warn = f'<span style="display: flex; gap: 10px; margin-top: 8px; padding: 10px 13px 11px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">{p.ic("flag", 19, "flex: none; margin-top: 1px; color: var(--stuck)")}<span style="text-wrap: pretty"><strong>It can do on this Mac what you can do.</strong> It runs as one of your own programs, so it can read your files and use the internet.</span></span>'
    facts = f'<dl style="margin: 0">{row("Who made it", f"<span style={chr(34)}{B}{chr(34)}>{maker}.</span> It is open source, and costs nothing. <span style={chr(34)}{MUT}{chr(34)}>On Nonlinear’s own list, checked by hand on {CHECKED}.</span>", True)}{row("Where it works", "On all your accounts. Nonlinear hands it to every agent that it starts.")}{row("Where it runs", f"<span style={chr(34)}{B}{chr(34)}>On this Mac,</span> and not at a company.{warn}")}{row("What it can do", does("Reads", "The pages that it opens") + does("Changes", "Clicks and types in them") + does("Sends", "What a page sends when it is filled in"))}</dl>'
    line = f'<div style="border-top: 1px solid var(--line)">{fold(p, "The line that starts it", "", "It stays at the version that you add. You don’t need this.", pad=20)}</div>'
    d = dialog(f"Add {name}?", 640, title(f"Add {name}?", good) + f'<div style="padding: 8px 20px 4px">{facts}</div>' + line + footer("You can take it away again at any time.", "Not now", f'<button style="{PRIM}">Add {name}</button>'))
    return page("A suggestion, before it is added", p, toolspage(p, toolsbody(p)) + veil(d, 96))

# ------------------------------------------------ What an issue got
# NON-38, which Madder builds. The skill, whether it was opened, and why this run got it
GOT = [("Write a test first", True, "Every run gets it"), ("Draw a screen", False, "It changes a list on the screen"), ("Dates and times", False, "The issue is about days and weeks")]
assert {g[0] for g in GOT} <= {s[0] for s in SKILLS} | set(OTHERS) and {s[0] for s in SKILLS if s[2] == "Always"} <= {g[0] for g in GOT} and len(GOT) <= MOST
def IssueSkills():
    """Quiet, among what the issue has: how many skills its run got, and how many it opened. Here it is open."""
    p = Page()
    who = "Madder"
    n, opened = len(GOT), sum(g[1] for g in GOT)
    def one(i, name, was, why):
        return f'<li style="display: flex; align-items: flex-start; gap: 10px; padding: 8px 12px 9px{"; border-top: 1px solid var(--line)" if i else ""}"><span style="display: flex; padding-top: 1px">{p.st("done" if was else "todo", 18)}</span><span style="flex: 1; min-width: 0; line-height: 1.4"><span style="{B}">{name}</span><span style="display: block; {SMALL}; {MUT}">{why}</span></span><span style="flex: none; {SMALL}; line-height: 21px; {"" if was else MUT}">{"Opened" if was else "Not opened"}</span></li>'
    list_ = f'<ul style="{UL}; border: 1px solid var(--line); border-radius: 9px; overflow: hidden">{"".join(one(i, *g) for i, g in enumerate(GOT))}</ul>'
    note = f'<p style="margin: 10px 2px 0; {SMALL}; line-height: 1.5; {MUT}">{who} could look for others, and didn’t.</p>'
    acts = f'<div style="display: flex; align-items: center; gap: 16px; margin: 9px 2px 2px; {SMALL}"><button aria-haspopup="dialog" style="{LINK}">Give it one more…</button><a href="Skills.dc.html" style="{MUT}; font-weight: 500; text-decoration: underline">All skills</a></div>'
    over = f'<div role="dialog" aria-label="The skills that this issue got" style="{POP}; position: absolute; z-index: 4; right: calc(100% + 12px); top: -14px; width: 392px; padding: 15px 16px 13px"><h3 style="margin: 0; font-size: 15px; font-weight: 700">Skills for this issue</h3><p style="margin: 2px 0 10px; line-height: 1.45">{who} got {n} for building it, and opened {opened}.</p>{list_}{note}{acts}</div>'
    after = prop("Checked by", value("Another agent"))
    html = swap(issue38(p), after, prop("Skills", value(f"Got {n}, opened {opened}", True), over) + after)
    return page("The skills that an issue got", p, html)

# name: (title on the canvas, how it is drawn, small)
T = [
 [("Tools", "Tools and skills", Tools, False), ("ToolsMore", "Tools and skills, with all options", lambda: Tools(more=True), False), ("ToolOpen", "A tool, opened", ToolOpen, False), ("ToolEverywhere", "Use a tool everywhere", ToolEverywhere, False), ("ToolEverywhereEach", "Use a tool everywhere, with the other way", lambda: ToolEverywhere(True), False), ("ToolKey", "A key that is made by hand", ToolKey, False), ("ToolAdd", "A suggestion, before it is added", ToolAdd, False), ("ToolsDark", "Tools and skills, dark", lambda: Tools(mode="Dark"), False), ("ToolsSmall", "Tools and skills, small window", lambda: Tools(True), True)],
 [("SkillsFirst", "Skills, at the first look", SkillsFirst, False), ("Skills", "Skills", Skills, False), ("SkillsMore", "Skills, with all options", lambda: Skills(True, HOWMANY[1]), False), ("IssueSkills", "The skills that an issue got", IssueSkills, False)],
]
# Every drawing here goes through `told`, which gives the little i what it needs to stay closed until somebody asks.
T = [[(name, title_, told(draw), small) for name, title_, draw, small in row] for row in T]
