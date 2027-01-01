"""Chats: the owner and one AI at a time, on an AI account or on this Mac, several beside each other."""
from kit import *
from accounts import LINK, QUIET, because, crewhead, footer, line, says, settings, title
from board import ISS, issue_link
from daily import CARET, DOWN, dark, page, seg, switch
from needs_you import HIDDEN
from screens import MUT, W

SMALL = "font-size: 13px"
def tool(p, ic, label, on=False, turn=""):
    return f'<button aria-label="{label}" title="{label}" style="flex: none; width: 28px; height: 28px; display: grid; place-items: center; border: 0; border-radius: 7px; background: {"var(--sel)" if on else "none"}; {MUT}{turn}">{p.ic(ic, 16)}</button>'
def grid_(kind, size=16):
    """How the chats stand: "fill", "beside", "float", "window"."""
    inner = {"fill": '<path d="M9.500 4.500H4.500v5M14.500 4.500h5v5M9.500 19.500H4.500v-5M14.500 19.500h5v-5"></path>',
             "beside": '<path d="M4.300 5.200c5-.3 10.200-.3 15.400 0 .2 4.500.2 9.100 0 13.600-5.200.3-10.400.3-15.400 0-.3-4.500-.3-9.100 0-13.600zM12.100 5.200c.1 4.500.1 9 0 13.500"></path>',
             "float": '<path d="M4.300 5.200c4-.2 8-.2 11.900 0M4.300 5.200c-.2 3.500-.2 7 0 10.500h3.500"></path><path d="M10.200 10.300c3.200-.2 6.400-.2 9.600 0 .2 2.900.2 5.700 0 8.600-3.200.2-6.400.2-9.600 0-.2-2.900-.2-5.700 0-8.600z"></path>',
             "window": '<path d="M4.300 5.200c5-.3 10.200-.3 15.400 0 .2 4.500.2 9.100 0 13.600-5.200.3-10.400.3-15.400 0-.3-4.500-.3-9.100 0-13.600zM4.200 9.300c5.200.1 10.400.1 15.600 0"></path>'}[kind]
    return f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: none">{inner}</svg>'
def gridtool(kind, label, on=False):
    return f'<button aria-label="{label}" title="{label}" style="flex: none; width: 28px; height: 28px; display: grid; place-items: center; border: 0; border-radius: 7px; background: {"var(--sel)" if on else "none"}; {MUT}">{grid_(kind)}</button>'

# key: (where it runs, its name, the model, on what)
CHATS = {
 "merino": ("crew", "Merino", "Opus 5.6", "Claude, account 1"),
 "second": ("cloud", "A second opinion", "GPT-6.3-Astra", "Codex"),
 "wool": ("mac", "Names for wool colors", "Gemma 27B", "On this Mac"),
 "weld": ("crew", "Weld", "GPT-6.3-Astra", "Codex"),
 "letter": ("cloud", "Thank-you letter", "Sonnet 5.6", "Claude, account 2"),
}
FIVE = tuple(CHATS)  # the tabs in most drawings; `chat_states.py` adds more chats
def mark(p, key, size=18):
    """An agent's face, a cloud for a model on an account, a Mac for one that runs here."""
    kind, name, *_ = CHATS[key]
    return p.av(name, size + 4) if kind == "crew" else p.ic(kind, size, "color: var(--acc)" if kind == "mac" else MUT)

# ------------------------------------------------ The tabs
def tab(p, key, shown, state="", now=False, lifted=False):
    """`shown`: it is on the page. `now`: it is the one that the keyboard writes in."""
    _, name, *_ = CHATS[key]
    says_ = {"": "", "writes": f'<span role="img" aria-label="Writing" title="Writing" style="flex: none; width: 8px; height: 8px; border-radius: 4px; background: var(--prog)"></span>',
             "asks": f'<span role="img" aria-label="Asks you something" title="Asks you something" style="flex: none; display: flex; color: var(--ask)">{p.ic("waiting", 17)}</span>',
             "new": f'<span role="img" aria-label="New" style="flex: none; width: 8px; height: 8px; border-radius: 4px; background: var(--acc)"></span>'}[state]
    look = "background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); font-weight: 600" if shown else MUT
    if now: look = "background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1.5px var(--acc); font-weight: 600"
    if lifted: look = f"border: 1.5px dashed var(--line); box-sizing: border-box; {MUT}"
    return f'<div role="tab" aria-selected="{"true" if shown else "false"}"{" aria-current=\"true\"" if now else ""} tabindex="{0 if now else -1}" style="flex: 0 {0 if len(name) < 9 else 1} auto; min-width: 0; display: flex; align-items: center; gap: 7px; height: 32px; padding: 0 4px 0 9px; border-radius: 8px; {look}">{mark(p, key, 16)}<span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink)">{name}</span>{says_}<button aria-label="Close {name}" style="flex: none; width: 24px; height: 24px; display: grid; place-items: center; border: 0; border-radius: 5px; background: none; {MUT}">{p.ic("close", 12)}</button></div>'
def tabs(p, shown, now, lifted="", small=False, states=None, keys=FIVE):
    states = states or {"wool": "writes", "weld": "asks"}
    row = "".join(tab(p, k, k in shown, states.get(k, ""), k == now, k == lifted) for k in (("merino", "wool", "weld") if small else keys))
    if small: row += f'<button aria-label="2 more chats" title="2 more chats" style="flex: none; height: 32px; padding: 0 9px; border: 0; border-radius: 8px; background: none; font-weight: 600; {MUT}">+2</button>'
    new = f'<button style="{PRIM}; flex: none">{p.ic("plus", 16)}New chat</button>'
    how = f'<button aria-label="Arrange" title="Arrange" aria-haspopup="menu" style="{SEC}; flex: none; padding: 0 9px">{grid_("beside")}{DOWN(p, 12)}</button>'
    every = f'<button aria-label="All chats" title="All chats" style="{SEC}; flex: none; padding: 0 9px">{p.ic("search", 16)}</button>'
    return f'<header style="--ko: var(--side); flex: none; display: flex; align-items: center; gap: 10px; min-height: 52px; box-sizing: border-box; padding: 9px 12px; border-bottom: 1px solid var(--line); background: var(--side)"><h1 {HIDDEN}>Chats</h1><div role="tablist" aria-label="Open chats" aria-multiselectable="true" style="flex: 1; min-width: 0; display: flex; gap: 6px">{row}</div>{every}{how}{new}</header>'

# ------------------------------------------------ One chat
def said(p, who, text, key="", more=""):
    """What somebody said. The owner stands at the right, on a ground of its own."""
    if who == "you":
        return f'<li style="align-self: flex-end; max-width: 78%; padding: 9px 13px 10px; border-radius: 12px 12px 3px 12px; background: var(--soft); --ko: var(--soft); font-size: 15px; line-height: 1.5; text-wrap: pretty">{text}</li>'
    return f'<li style="max-width: 66ch; font-size: 15px; line-height: 1.55; text-wrap: pretty">{text}{more}</li>'
def step(p, ic, t, right="", open_=False):
    """What an agent did, in one line that opens."""
    return f'<li><button aria-expanded="{"true" if open_ else "false"}" style="display: flex; align-items: center; gap: 9px; width: 100%; box-sizing: border-box; min-height: 32px; padding: 5px 11px; border: 0; border-radius: 8px; background: var(--well); --ko: var(--well); text-align: left; {SMALL}">{p.ic(ic, 15, MUT)}<span style="flex: 1; min-width: 0">{t}</span><span style="{MUT}">{right}</span><span style="display: flex; {MUT}">{p.ic("chevron", 12)}</span></button></li>'
def has(p, n, pr, says_, c="--mut"):
    """The work of the agent that is talking: its issue and its pull request, live, in one line."""
    return f'<div style="flex: none; display: flex; align-items: center; gap: 9px; min-height: 36px; box-sizing: border-box; padding: 5px 14px; border-bottom: 1px solid var(--line); {SMALL}">{p.st("stuck" if c == "--stuck" else "progress", 16)}<a {issue_link(n)} style="flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600">NON-{n} <span style="font-weight: 500">{ISS[n][2]}</span></a>' + (f'<span style="flex: none; display: flex; align-items: center; gap: 5px; margin-left: auto; font-weight: 600">{p.ic("pr", 15, "color: var(--rev)")}{pr}<span style="font-weight: 500; {MUT}">{says_}</span></span>' if pr else "") + '</div>'
def tuned(p, key, on=False, small=False):
    """How the model is set for this chat. A press opens what this model has to set, and nothing else."""
    t = {"merino": "High", "second": "Medium, Fast", "wool": "Imaginative", "weld": "High", "letter": "Low"}.get(key, "Medium")
    return f'<button aria-haspopup="dialog" aria-expanded="{"true" if on else "false"}" aria-label="Tuning: {t}" title="Tuning" style="flex: none; display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px; border: 0; border-radius: 7px; background: {"var(--sel); --ko: var(--sel)" if on else "none"}; {SMALL}; font-weight: 500; {"" if on else MUT}">{p.ic("display", 15)}{"" if small else t}</button>'
def write_(p, hint, foot, writing=False, text="", small=False, tune="", menu="", above="", off=False):
    go = (f'<button aria-label="Stop" title="Stop" style="flex: none; width: 32px; height: 32px; display: grid; place-items: center; border: 1px solid var(--line); border-radius: 8px; background: var(--card)"><span style="width: 11px; height: 11px; border-radius: 2px; background: var(--ink)"></span></button>' if writing else
          f'<button aria-label="Send" title="Send"{" aria-disabled=\"true\"" if off else ""} style="{"opacity: .42; " if off else ""}--ko: var(--acc); flex: none; width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 8px; background: var(--acc); color: var(--onacc)">{p.ic("send", 16)}</button>')
    inside = f'<span style="flex: 1; min-width: 0">{text}{CARET}</span>' if text else f'<span style="flex: 1; min-width: 0; {MUT}">{hint}</span>'
    return f'<div style="position: relative; flex: none; padding: 0 14px {10 if small else 12}px">{menu}{above}<div role="textbox" aria-label="{hint}" style="--ko: var(--card); display: flex; align-items: center; gap: 8px; min-height: 44px; box-sizing: border-box; padding: 5px 5px 5px 13px; border: 1px solid var(--line); border-radius: 10px; background: var(--card)">{inside}{tune}<button aria-label="Add a file" title="Add a file" style="flex: none; width: 28px; height: 28px; display: grid; place-items: center; border: 0; background: none; {MUT}">{p.ic("clip", 16)}</button>{go}</div><p style="margin: 6px 2px 0; {SMALL}; {MUT}">{foot}</p></div>'
def where(p, key, small=False):
    """Which model, and where it runs. A press changes it."""
    kind, _, model, on = CHATS[key]
    place = "" if small else f'<span style="{MUT}">{on}</span>'
    return f'<button aria-haspopup="menu" title="Another model" style="display: flex; align-items: center; gap: 4px; min-width: 0; height: 28px; padding: 0 6px; border: 0; border-radius: 7px; background: none; {SMALL}; white-space: nowrap"><span style="font-weight: 600">{model}</span>{place}{DOWN(p, 11)}</button>'
def chat(p, key, items, foot, line_="", now=False, writing=False, hint="", text="", menu="", floats=False, small=False, bottom=True, tuning="", above="", off=False):
    kind, name, *_ = CHATS[key]
    head = f'<div style="position: relative; flex: none; display: flex; align-items: center; gap: 8px; min-height: 42px; box-sizing: border-box; padding: 6px 8px 6px 14px; border-bottom: 1px solid var(--line); cursor: grab">{mark(p, key, 17)}<h2 style="flex: 0 1 auto; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 700">{name}</h2>{where(p, key, small)}<span style="flex: 1"></span>{gridtool("beside", "Put it back beside the others") if floats else "" if small else gridtool("fill", "Fill the page")}{tool(p, "more", "More", bool(menu))}{tool(p, "close", "Put away, it stays in the tabs")}{menu}</div>'
    ring = "; border-radius: 11px" if floats else "; box-shadow: inset 0 2px 0 var(--acc)" if now else ""
    return f'<section aria-label="Chat: {name}" style="--ko: var(--panel); flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; background: var(--panel){ring}">{head}{line_}<ol style="flex: 1; min-height: 0; overflow: hidden; list-style: none; margin: 0; padding: 16px 18px 14px; display: flex; flex-direction: column; justify-content: {"flex-end" if bottom else "flex-start"}; gap: 13px">{"".join(items)}</ol>{write_(p, hint or f"Write to {name if kind == "crew" else CHATS[key][2]}", foot, writing, text, small, tuned(p, key, bool(tuning), small), tuning, above, off)}</section>'
def edge(down=False, held=False, at=50):
    """The line between two chats. It can be dragged, and moved with the arrow keys."""
    size = "height: 9px; width: 100%; cursor: row-resize" if down else "width: 9px; height: 100%; cursor: col-resize"
    grip = "width: 34px; height: 4px" if down else "width: 4px; height: 34px"
    return f'<div role="separator" aria-label="Make bigger or smaller" aria-orientation="{"horizontal" if down else "vertical"}" aria-valuemin="20" aria-valuemax="80" aria-valuenow="{at}" tabindex="0" style="flex: none; {size}; display: grid; place-items: center; background: var(--side)"><span style="{grip}; border-radius: 2px; background: var({"--acc" if held else "--mut"}); opacity: {1 if held else .55}"></span></div>'

# ------------------------------------------------ What is said in them
def merino(p, now=True, small=False, menu="", text="", tuning=""):
    early = [said(p, "you", "Take NON-14 next, please. It’s the one that worries me most."),
             said(p, "it", "I have it. First I’ll make two agents ask for the same issue at the same moment, to see it go wrong. Then I’ll mend it."),
             step(p, "docs", "Read the issue and 3 facts of the shared brain")]
    items = [said(p, "you", "How far are you with the double claims?"),
             said(p, "it", "Two of the three things are shown to work. I’m running the last one now: 200 claims at once, and only one may win."),
             step(p, "file", "Changed 2 files", "34 lines"), step(p, "start", "Ran the tests of the core", "212 passed"),
             said(p, "you", "And if two win?"),
             said(p, "it", "Then I write down what I saw before I change anything. You’ll find it on NON-14.")]
    items = items[:3] + items[4:] if small else early + items
    return chat(p, "merino", items, "Works in Claims and status. Asks before it runs something new.", has(p, 14, "33", "5 of 6 checks passed" if not small else "5 of 6"), now, menu=menu, small=small, text=text, tuning=tuning)
def second(p, now=False, brief=False):
    items = [said(p, "you", "Is it better if the first agent wins, or the one that is faster at such work?"),
             said(p, "it", "The first one. It’s the only rule that everybody can check afterwards. “Faster” changes from day to day, so two agents could both believe that they won.")]
    if not brief: items += [said(p, "you", "And if the first one stops answering?"), said(p, "it", "Then its claim should run out by itself, and the next one gets it.")]
    return chat(p, "second", items, "Just talks. It can’t open files or run anything.", now=now)
def wool(p, now=False, floats=False, menu="", brief=False, small=False):
    items = [said(p, "you", "Ten names for a dark green yarn, please. Nothing with “forest”."),
             said(p, "it", "Moss Hour, Wet Slate, Pine Smoke, Bottle Glass, Old Ivy, Fern Shade, Juniper, " + ("" if brief else "Deep Kale, ") + f'<span style="display: inline-block; width: 8px; height: 15px; vertical-align: -2px; border-radius: 1px; background: var(--ink)"></span>')]
    return chat(p, "wool", items, "Stays on this Mac. Just talks, and costs nothing.", now=now, writing=True, floats=floats, menu=menu, small=small)

def panes(left, *right, a=58, b=54):
    """One chat at the left, one or two at the right, with lines between them that can be dragged."""
    r = right[0] if len(right) == 1 else f'<div style="flex: {b} 1 0; min-height: 0; display: flex">{right[0]}</div>{edge(True, at=b)}<div style="flex: {100 - b} 1 0; min-height: 0; display: flex">{right[1]}</div>'
    return f'<div style="flex: 1; min-height: 0; display: flex"><div style="flex: {a} 1 0; min-width: 0; display: flex">{left}</div>{edge(at=a)}<div style="flex: {100 - a} 1 0; min-width: 0; display: flex; flex-direction: column">{r}</div></div>'

def Chats(small=False):
    p = Page()
    if small:
        return page("Chats", p, sidebar(p, "chats", True, chats=1) + main(tabs(p, ("merino", "wool"), "merino", small=True) + panes(merino(p, small=True), wool(p, brief=True, small=True), a=55)), True)
    return page("Chats", p, sidebar(p, "chats", chats=1) + main(tabs(p, ("merino", "second", "wool"), "merino") + panes(merino(p), second(p), wool(p))))

# ------------------------------------------------ A new chat: which model
def model(p, name, note="", on=False, c="--mut", kind="cloud", button="", context=False):
    m = p.ic(kind, 17, "color: var(--acc)" if kind == "mac" else MUT)
    look = "background: var(--sel); --ko: var(--sel)" if on or context else "background: none"
    menu = ' aria-haspopup="menu" aria-expanded="true"' if context else ""
    return f'<div role="option"{menu}{" id=\"model-now\"" if on else ""} aria-selected="{"true" if on else "false"}" style="display: flex; align-items: center; gap: 10px; min-height: 34px; box-sizing: border-box; padding: 3px 10px; border-radius: 7px; {look}">{m}<span style="flex: 1; min-width: 0; font-weight: {600 if on else 500}">{name}</span><span style="{SMALL}; color: var({c}); font-weight: {400 if c == "--mut" else 600}">{note}</span>{button}</div>'
def group(p, name, right, *rows):
    return f'<div role="group" aria-label="{name}"><div style="display: flex; align-items: center; min-height: 28px; padding: 0 10px; {SMALL}; {MUT}"><span style="flex: 1; font-weight: 600">{name}</span>{right}</div>{"".join(rows)}</div>'
def ring(on): return f'<span aria-hidden="true" style="flex: none; box-sizing: border-box; width: 17px; height: 17px; margin-top: 1px; border-radius: 9px; border: {"5px solid var(--acc)" if on else "1.5px solid var(--mut)"}"></span>'
def purpose(on, name, text, more=""):
    return f'<div style="padding: 11px 12px; border: 1px solid var({"--acc" if on else "--line"}); border-radius: 9px; {"background: var(--soft); --ko: var(--soft)" if on else ""}"><div role="radio" aria-checked="{"true" if on else "false"}" tabindex="{0 if on else -1}" style="display: flex; gap: 10px">{ring(on)}<span style="flex: 1; min-width: 0; line-height: 1.4"><span style="font-weight: 700">{name}</span><br><span style="{SMALL}; {"" if on else MUT}">{text}</span></span></div>{f"<div style=\"margin-left: 27px\">{more}</div>" if more else ""}</div>'
def picked(p, t, lead=""): return f'<button aria-haspopup="listbox" style="{SEC}; width: 100%; box-sizing: border-box; height: 34px; margin-top: 5px; font-weight: 500">{lead}<span style="flex: 1; min-width: 0; text-align: left">{t}</span>{DOWN(p, 12)}</button>'
def newchat(p, work=False, small=False, context=False):
    """`work`: a model of this Mac that is to work in a project, so somebody has to look after it."""
    import openrouter as prices
    plan = prices.formatModelPrice("plan")
    account = lambda t, used: f'<button aria-haspopup="menu" aria-expanded="false" style="display: flex; align-items: center; gap: 4px; height: 24px; padding: 0 5px; border: 0; border-radius: 6px; background: none; {SMALL}">{t}{DOWN(p, 10)}</button><span style="padding-left: 4px">{used}</span>'
    here = group(p, "On this Mac", "<span>Free</span>", model(p, "Gemma 27B", "Running", on=work, kind="mac"), model(p, "Qwen 80B", "Needs most of the memory", kind="mac"))
    lists = [group(p, "Claude", account("Account 1", "38% of the week used"), model(p, "Fable 5.2", plan), model(p, "Opus 5.6", plan, on=not work), model(p, "Sonnet 5.6", plan), model(p, "Haiku 5.5", plan)),
             group(p, "Codex", "<span>12% of the week used</span>", model(p, "GPT-6.3-Astra", plan), model(p, "GPT-6.2-Sol", plan)), here,
             group(p, "Gemini, in Antigravity", f'<span style="color: var(--prog); font-weight: 600">Not signed in</span><button style="{LINK}; margin-left: 9px">Sign in…</button>')]
    router = prices.picker_group(p, context)
    lists.insert(2, router)
    if small: lists = [lists[0], router, here]
    find = f'<div style="display: flex; align-items: center; gap: 11px; min-height: 52px; box-sizing: border-box; padding: 0 18px; border-bottom: 1px solid var(--line); font-size: 16px">{p.ic("search", 18, MUT)}<span role="combobox" aria-label="Which model?" aria-expanded="true" aria-controls="models" aria-activedescendant="model-now" tabindex="0" style="flex: 1">{CARET}<span style="{MUT}">Which model?</span></span>{kbd("esc")}</div>'
    left = f'<div role="listbox" id="models" tabindex="0" aria-label="Models" style="flex: 1; min-width: 0; overflow: auto; max-height: 548px; padding: 9px 10px 12px; display: flex; flex-direction: column; gap: 9px">{"".join(lists)}</div>'
    details = prices.price_detail(prices.FEATURED) if context else ""
    menu = (f'<div role="menu" aria-label="GPT-6.3-Astra on OpenRouter" style="{POP}; position: absolute; '
            f'left: 256px; top: 503px; z-index: 5; padding: 12px 16px">{prices.more_link(prices.FEATURED[0], menu=True)}</div>'
            if context else "")
    left = (f'<div style="display: flex; flex-direction: column; flex: 1; min-width: 0">'
            f'<div style="padding: 10px 20px 0">{prices.price_head()}</div>{left}{details}</div>')
    project = f'<span style="display: block; margin-top: 9px"><span style="{SMALL}; font-weight: 600">Project</span>{picked(p, "Claims and status", wave("--prog", 15))}</span><span style="display: block; margin-top: 9px"><span style="{SMALL}; font-weight: 600">Looks after it</span>{picked(p, f'Merino <span style="{MUT}">Claude</span>', p.av("Merino", 20))}</span>'
    project = project.replace('aria-haspopup="listbox"', 'aria-haspopup="listbox" aria-expanded="false"')
    talk = purpose(not work, "Just talk", "It answers. It can’t open files or run anything.")
    job = purpose(work, "Work in a project", "It reads and changes files there, and asks before it runs something." if not work else "A model of this Mac never works alone. Merino gives it its work and checks it.", project if work else "")
    right = f'<div style="flex: 0 0 {258 if small else 292}px; box-sizing: border-box; padding: 14px 16px 16px; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 9px"><h2 style="margin: 0 0 1px; font-size: 14px; font-weight: 700">What for?</h2><div role="radiogroup" aria-label="What for?" style="display: flex; flex-direction: column; gap: 8px">{talk}{job}</div><span style="flex: 1"></span><button aria-haspopup="dialog" aria-expanded="false" style="display: flex; align-items: center; gap: 9px; min-height: 34px; padding: 0 10px; border: 1px solid var(--line); border-radius: 9px; background: none; text-align: left">{p.ic("display", 16, MUT)}<span style="flex: 1; font-weight: 500">{"Imaginative" if work else "High effort"}</span>{DOWN(p, 12)}</button><div style="display: flex; flex-direction: column; gap: 7px"><button style="{PRIM}; justify-content: center; height: 36px">Start {"Gemma 27B" if work else "Opus 5.6"}</button><span style="display: flex; align-items: center; justify-content: center; gap: 6px; {SMALL}; {MUT}">{kbd("⏎")} beside the others, {kbd("⇧", "⏎")} as a tab</span></div></div>'
    box = dialog("New chat", 700 if small else 826, find + f'<div style="display: flex">{left}{right}</div>{menu}')
    return veil(box.replace('style="', 'style="position: relative; ', 1), 60 if small else 76)


def picker_window(p, title, over):
    from chat_messages import window
    opened = [(mark(p, key), CHATS[key][1], key == "merino") for key in FIVE]
    body = panes(merino(p), second(p), wool(p))
    body = body.replace('aria-haspopup="menu" title="Another model"', 'aria-haspopup="menu" aria-expanded="false" title="Another model"')
    return window(p, title, body, over=over, opened=opened)


def ChatNew(work=False, context=False):
    from openrouter import priced_page
    p = Page()
    return priced_page(picker_window(p, "A new chat", newchat(p, work, context=context)))


# ------------------------------------------------ Tuning: what this one model has to set
def effort(p, name, at, steps, says_):
    """As many steps as the program names for this model."""
    dots = "".join(f'<span style="position: absolute; left: {i / (steps - 1) * 100:.2f}%; top: 50%; width: 5px; height: 5px; margin: -2.5px 0 0 -2.5px; border-radius: 3px; background: var({"--onacc" if i < at else "--mut"})"></span>' for i in range(steps))
    track = f'<span role="slider" aria-label="Effort" aria-valuemin="1" aria-valuemax="{steps}" aria-valuenow="{at + 1}" aria-valuetext="{name}" tabindex="0" style="position: relative; display: block; height: 22px; margin: 7px 9px 0"><span style="position: absolute; left: -9px; right: -9px; top: 6px; height: 10px; border-radius: 5px; background: var(--well); box-shadow: inset 0 0 0 1px var(--line)"></span><span style="position: absolute; left: -9px; width: calc({at / (steps - 1) * 100:.2f}% + 9px); top: 6px; height: 10px; border-radius: 5px 0 0 5px; background: var(--acc)"></span>{dots}<span style="position: absolute; left: {at / (steps - 1) * 100:.2f}%; top: 2px; width: 18px; height: 18px; margin-left: -9px; border-radius: 9px; background: var(--card); box-shadow: 0 0 0 1.5px var(--acc), 0 1px 4px rgba(10, 14, 20, .25)"></span></span>'
    return f'<section><div style="display: flex; align-items: baseline; gap: 8px"><h3 style="margin: 0; font-size: 14px; font-weight: 700">Effort</h3><span style="font-weight: 600; color: var(--acc)">{name}</span></div>{track}<div style="display: flex; justify-content: space-between; margin-top: 3px; {SMALL}; {MUT}"><span>Quick, uses less</span><span>Thorough, uses more</span></div><p style="margin: 7px 0 0; {SMALL}; line-height: 1.45; text-wrap: pretty">{says_}</p></section>'
def flip(on, name, text, grey=False):
    return f'<section style="display: flex; align-items: flex-start; gap: 10px{"; opacity: .55" if grey else ""}"><span style="flex: 1; min-width: 0; line-height: 1.4"><h3 style="margin: 0; font-size: 14px; font-weight: 700">{name}</h3><span style="{SMALL}; {MUT}">{text}</span></span><span style="flex: none; margin: -5px -10px 0 0">{switch(on, "")}</span></section>'
def choose(p, name, on, *names, text=""):
    return f'<section><div style="display: flex; align-items: center; gap: 10px"><h3 style="flex: 1; margin: 0; font-size: 14px; font-weight: 700">{name}</h3>{seg(p, on, *names)}</div>{f"<p style=\"margin: 5px 0 0; {SMALL}; line-height: 1.45; {MUT}\">{text}</p>" if text else ""}</section>'
def sheet(p, model_, on, first_part, rest_parts, foot, usual=True, style=""):
    custom_line = (
        f'<button style="display: flex; align-items: center; gap: 9px; width: 100%; min-height: 34px; '
        f'padding: 5px 0; border: 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); '
        f'background: none; text-align: left; font-weight: 600">'
        f'{p.ic("write", 15, "color: var(--acc)")}<span style="flex: 1">Custom instructions</span>'
        f'<span style="{SMALL}; font-weight: 400; {MUT}">Add…</span>'
        f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span></button>'
    )
    note = f'<div style="display: flex; gap: 9px; padding: 10px 16px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); border-radius: 0 0 11px 11px; {SMALL}; line-height: 1.45">{foot}</div>'
    return f'<div role="dialog" aria-label="Tuning" style="--ko: var(--card); box-sizing: border-box; width: 340px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); box-shadow: 0 14px 38px rgba(10, 14, 20, .2); {style}"><div style="display: flex; align-items: center; gap: 8px; padding: 12px 10px 10px 16px"><h2 style="flex: 1; min-width: 0; margin: 0; font-size: 14px; font-weight: 700">{model_} <span style="font-weight: 400; {MUT}">{on}</span></h2><button style="{QUIET}; height: 26px; {SMALL}">Reset</button></div><div style="padding: 2px 16px 14px; display: flex; flex-direction: column; gap: 11px">{first_part}{custom_line}{rest_parts}<button style="{SEC}; justify-content: center">Use for new chats with {model_}</button></div>{note}</div>'
def files_(p, on="Ask me for the risky things"):
    """Without asking: the three names, chosen in the pane, and left out by Use for new chats."""
    opts = ("Ask me before anything", "Ask me for the risky things", "Go ahead")
    def opt_row(i, name):
        sel = name == on
        bg = "; background: var(--soft); --ko: var(--soft); font-weight: 600" if sel else ""
        top_b = "" if i == 0 else "; border-top: 1px solid var(--line)"
        return (
            f'<div role="radio" aria-checked="{"true" if sel else "false"}" style="display: flex; align-items: center; gap: 8px; '
            f'min-height: 28px; padding: 2px 10px; {SMALL}{top_b}{bg}">'
            f'{ring(sel).replace("width: 17px; height: 17px; margin-top: 1px", "width: 14px; height: 14px")}'
            f'<span>{name}</span></div>'
        )
    return (
        f'<section><div style="display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 5px">'
        f'<h3 style="margin: 0; font-size: 14px; font-weight: 700">Without asking</h3>'
        f'<span style="{SMALL}; {MUT}">Chosen in pane</span></div>'
        f'<div role="radiogroup" aria-label="Without asking" style="border: 1px solid var(--line); border-radius: 8px; overflow: hidden">'
        f'{"".join(opt_row(i, o) for i, o in enumerate(opts))}</div>'
        f'<p style="margin: 4px 0 0; {SMALL}; line-height: 1.4; {MUT}">“Use for new chats” leaves this out.</p></section>'
    )
def paid_fast_row(p):
    """A fast mode that costs extra money stays gray here and leads to What may cost money at the account."""
    return (
        f'<section style="display: flex; align-items: flex-start; gap: 10px">'
        f'<span style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<span style="display: block; font-size: 14px; font-weight: 700; {MUT}">Fast mode</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Costs real money. '
        f'<a href="AccountMoney.dc.html" style="{LINK}; {SMALL}">What may cost money</a></span></span>'
        f'<span style="flex: none; padding-top: 2px; {SMALL}; {MUT}">Off</span></section>'
    )
def claude_(p, style="", ultra=False):
    return sheet(
        p, "Opus 5.6", "Claude",
        effort(p, "High", 2, 5, "Good for work where details matter. From your next message on."),
        flip(ultra, "Ultracode", "Splits big jobs among several helpers at once. Uses much more of your plan.") + paid_fast_row(p) + files_(p),
        f'{p.ic("key", 16, MUT)}<span>Paid credits and paid fast modes are off. Change under <a href="AccountMoney.dc.html" style="{LINK}; {SMALL}">What may cost money</a>.</span>',
        style=style,
    )
def codex_(p, style=""):
    return sheet(
        p, "GPT-6.3-Astra", "Codex",
        effort(p, "Medium", 1, 7, "For everyday questions. From your next message on."),
        flip(True, "Fast", "Twice as fast. Uses more of your plan.") + choose(p, "Answers", "Normal", "Short", "Normal", "Long"),
        f'{p.ic("stats", 16, MUT)}<span>12% of the week used. Paid credits are off under <a href="AccountMoney.dc.html" style="{LINK}; {SMALL}">What may cost money</a>.</span>',
        style=style,
    )
def gemini_(p, style=""):
    return sheet(
        p, "Gemini Neon", "Antigravity",
        effort(p, "High", 2, 4, "What Google suggests for this model. From your next message on."),
        flip(True, "Two models together", "Gemini Neon plans and checks, the quicker Gemini Helium does the work. Often uses less than one alone.") + files_(p, "Ask me before anything"),
        f'{p.ic("key", 16, MUT)}<span>Paid credits of this account are off. Change under <a href="AccountMoney.dc.html" style="{LINK}; {SMALL}">What may cost money</a>.</span>',
        style=style,
    )
def local_(p, style=""):
    at = 60  # 1.2 of 2
    mood = f'<section><div style="display: flex; align-items: baseline; gap: 8px"><h3 style="margin: 0; font-size: 14px; font-weight: 700">Imagination</h3><span style="font-weight: 600; color: var(--acc)">Imaginative</span><span style="margin-left: auto; {SMALL}; {MUT}">Temperature 1.2</span></div><span role="slider" aria-label="Imagination" aria-valuemin="0" aria-valuemax="2" aria-valuenow="1.2" aria-valuetext="Imaginative, temperature 1.2" tabindex="0" style="position: relative; display: block; height: 22px; margin: 7px 9px 0"><span style="position: absolute; left: -9px; right: -9px; top: 6px; height: 10px; border-radius: 5px; background: var(--well); box-shadow: inset 0 0 0 1px var(--line)"></span><span style="position: absolute; left: -9px; width: calc({at}% + 9px); top: 6px; height: 10px; border-radius: 5px 0 0 5px; background: var(--acc)"></span><span style="position: absolute; left: {at}%; top: 2px; width: 18px; height: 18px; margin-left: -9px; border-radius: 9px; background: var(--card); box-shadow: 0 0 0 1.5px var(--acc), 0 1px 4px rgba(10, 14, 20, .25)"></span></span><div style="display: flex; justify-content: space-between; margin-top: 3px; {SMALL}; {MUT}"><span>Sticks to the likely</span><span>Surprises more</span></div></section>'
    fine = f'<button aria-expanded="false" style="display: flex; align-items: center; gap: 9px; width: 100%; min-height: 32px; padding: 0; border: 0; background: none; text-align: left; font-weight: 500">{p.ic("display", 16, MUT)}<span style="flex: 1">Everything there is to set… <span style="{SMALL}; font-weight: 400; {MUT}">12 more</span></span><span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span></button>'
    return sheet(
        p, "Gemma 27B", "On this Mac",
        choose(p, "Thinks first", "A little", "Off", "A little", "Long", text="Thinking makes better answers, and slower ones."),
        mood + fine,
        f'{p.ic("mac", 16, "color: var(--acc)")}<span>Nothing here costs money. A longer thought only takes longer.</span>',
        style=style,
    )
def ChatTune():
    p = Page()
    m = claude_(p, "position: absolute; z-index: 4; right: 14px; bottom: calc(100% - 6px)")
    return page("Tuning a chat", p, sidebar(p, "chats", chats=1) + main(tabs(p, ("merino", "second", "wool"), "merino") + panes(merino(p, tuning=m), second(p), wool(p))))
def ChatTunes():
    p = Page()
    one = lambda t, s: f'<div style="display: flex; flex-direction: column; gap: 12px"><h1 style="margin: 0; font-size: 17px; font-weight: 700">{t}</h1>{s}</div>'
    return wrap("Tuning, by where the model runs", one("Claude", claude_(p, ultra=True)) + one("Codex", codex_(p)) + one("Gemini", gemini_(p)) + one("On this Mac", local_(p)), p, W, 900, "box-sizing: border-box; min-height: 100vh; padding: 60px 10px; display: flex; justify-content: center; align-items: flex-start; gap: 18px")

def slide(p, name, span, value, says_, wide=210):
    """One number, with what it does in plain words and its usual name. `span`: from, to, and where it is."""
    low, high, now = span
    at = round((now - low) / (high - low) * 100, 1)
    return f'<li style="display: flex; align-items: center; gap: 18px; min-height: 47px"><span style="flex: 1; min-width: 0; line-height: 1.35"><span style="font-weight: 600">{name}</span><br><span style="{SMALL}; {MUT}">{says_}</span></span><span role="slider" aria-label="{name}" aria-valuemin="{low}" aria-valuemax="{high}" aria-valuenow="{now}" aria-valuetext="{value}" tabindex="0" style="position: relative; flex: none; width: {wide}px; height: 20px"><span style="position: absolute; left: 0; right: 0; top: 7px; height: 6px; border-radius: 3px; background: var(--well); box-shadow: inset 0 0 0 1px var(--line)"></span><span style="position: absolute; left: 0; width: {at}%; top: 7px; height: 6px; border-radius: 3px; background: var(--acc)"></span><span style="position: absolute; left: {at}%; top: 2px; width: 16px; height: 16px; margin-left: -8px; border-radius: 8px; background: var(--card); box-shadow: 0 0 0 1.5px var(--acc)"></span></span>{number(value)}</li>'
def number(value, wide=86): return f'<span role="textbox" style="flex: none; box-sizing: border-box; width: {wide}px; height: 30px; padding: 0 10px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); line-height: 28px; text-align: right; {SMALL}; font-weight: 600">{value}</span>'
def typed(p, name, value, says_, wide=314):
    return f'<li style="display: flex; align-items: center; gap: 18px; min-height: 47px"><span style="flex: 1; min-width: 0; line-height: 1.35"><span style="font-weight: 600">{name}</span><br><span style="{SMALL}; {MUT}">{says_}</span></span><span role="textbox" style="flex: none; box-sizing: border-box; width: {wide}px; height: 30px; padding: 0 10px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); line-height: 28px; {SMALL}; {MUT}">{value}</span></li>'
UL = "list-style: none; margin: 0; padding: 0"
def ChatFine():
    """Everything that Splash takes with a message."""
    p = Page()
    rows = [slide(p, "Thinks first", (1, 7, 3), "Low", "Seven steps, from not at all to as long as it likes"), slide(p, "Longest thought", (0, 32000, 32000), "No limit", "After this it has to answer"),
            slide(p, "Imagination", (0, 2, 1.2), "1.2", "Temperature. Low sticks to the likely, high surprises"), slide(p, "Only the likeliest words", (0, 1, 0.95), "0.95", "Top-p. The share of likely words it picks from"),
            slide(p, "How many words to pick from", (0, 200, 64), "64", "Top-k"), slide(p, "Leaves out the unlikely", (0, 1, 0.05), "0.05", "Min-p"),
            slide(p, "Avoids repeating itself", (0.9, 1.4, 1.05), "1.05", "Repetition penalty"), slide(p, "Looks for new subjects", (-2, 2, 0), "0", "Presence penalty"), slide(p, "Looks for new words", (-2, 2, 0), "0", "Frequency penalty"),
            slide(p, "Longest answer", (0, 32000, 32000), "No limit", "In words, roughly"),
            typed(p, "The same answer again", "Off. A number here makes it repeatable", "Seed"), typed(p, "Stops at", "Words that end the answer", "Stop"), typed(p, "Anything else Splash takes", "name = value", "Checked before it’s used")]
    way = f'<div style="display: flex; align-items: center; gap: 12px; padding: 14px 20px 10px"><span style="flex: 1; font-weight: 600">Start from</span>{seg(p, "Imaginative", "Careful", "Normal", "Imaginative", "My own")}</div>'
    d = dialog("Tuning Gemma 27B", 700, f'<div style="padding: 17px 20px 0"><h2 style="margin: 0; font-size: 19px; line-height: 1.3; font-weight: 700">Tuning Gemma 27B</h2><p style="margin: 3px 0 0; line-height: 1.5">For this chat, from your next message on.</p></div>' + way + f'<ul style="{UL}; padding: 0 20px 10px">{"".join(rows)}</ul>' + footer("", "Back to the model’s own", f'<button style="{SEC}">Use for new chats</button><button style="{PRIM}">Done</button>').replace("padding: 13px 20px","padding: 11px 20px"))
    return page("Everything there is to set for a chat on this Mac", p, sidebar(p, "chats", chats=1) + main(tabs(p, ("merino", "second", "wool"), "wool") + panes(merino(p, now=False), second(p), wool(p, True))) + veil(d, 16))
def ChatModelSet():
    """What Splash takes when it starts a model."""
    p = Page()
    pick_ = lambda name, value, says_: f'<li style="display: flex; align-items: center; gap: 18px; min-height: 47px"><span style="flex: 1; min-width: 0; line-height: 1.35"><span style="font-weight: 600">{name}</span><br><span style="{SMALL}; {MUT}">{says_}</span></span><span style="flex: none; width: 314px">{picked(p, value).replace("margin-top: 5px", "margin-top: 0")}</span></li>'
    head = lambda t: f'<h2 style="margin: 17px 0 3px; font-size: 15px; font-weight: 700">{t}</h2>'
    a = [slide(p, "Keeps in mind", (0, 96000, 48000), "48,000", "Words of a chat. More takes more memory"), slide(p, "Takes at most", (0, 48, 28), "28 GB", "Of this Mac’s 64 GB, so that builds have room"), pick_("Sleeps after", "10 minutes without a word", "Then it gives the memory back"), pick_("Chats at the same time", "2", "More at once, each one slower")]
    b = [pick_("Looks at pictures", "No, text only", "Pictures take more memory"), pick_("Helper model", "The one it came with", "A small one that guesses ahead, so it answers faster"), pick_("Extra training", "None", "A LoRA folder, laid over the model without changing it"), pick_("Memory of the chat", "Small, almost as exact", "Exact takes about twice the memory")]
    c = [pick_("Keeps old chats ready", "Up to 32 GB on the disk", "So that going on with a long chat starts sooner"), typed(p, "Anything else Splash takes", "--option value", "Checked before it starts")]
    group_ = lambda t, rows: head(t) + f'<ul style="{UL}">{"".join(rows)}</ul>'
    fixed = f'<div style="display: flex; gap: 10px; margin-top: 15px; padding: 11px 14px; border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.5">{p.ic("key", 17, MUT)}<span><strong>Always so, and not to be changed here:</strong> it answers on this Mac only, has no internet, and nobody gets in without Nonlinear’s own key.</span></div>'
    crumb_ = f'<p style="margin: 0 0 2px; {SMALL}"><a href="ChatModels.dc.html" style="{MUT}">On this Mac</a></p>'
    top_ = f'<div style="display: flex; align-items: flex-end; gap: 10px"><div style="flex: 1">{crumb_}<h1 style="margin: 0; font-size: 21px; font-weight: 700">Gemma 27B</h1><p style="margin: 3px 0 0; {MUT}">Running, for 1 chat. These count when it starts the next time.</p></div><button style="{SEC}">Back to the usual</button><button style="{PRIM}">Save and start again</button></div>'
    body = f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: 22px 40px 0"><div style="width: 780px; max-width: 100%">{top_}{group_("Memory", a)}{group_("What it can do", b)}{group_("Speed", c)}{fixed}</div></div>'
    head_ = crewhead("mac").replace(">Hooks</a>", '>Hooks</a><a href="ChatModels.dc.html" aria-current="page" style="display: inline-flex; align-items: center; height: 30px; padding: 0 11px; border-radius: 7px; background: var(--sel); font-weight: 600">On this Mac</a>')
    return page("The settings of a model on this Mac", p, sidebar(p, "crew", chats=1) + main(head_ + body))

# ------------------------------------------------ Moving one
def ChatMove():
    p = Page()
    drop = f'<div style="position: absolute; z-index: 2; left: 0; right: 0; bottom: 0; height: 50%; box-sizing: border-box; padding: 6px"><div style="height: 100%; box-sizing: border-box; display: grid; place-items: center; border: 2px dashed var(--acc); border-radius: 10px; background: color-mix(in srgb, var(--soft) 88%, transparent)"><span style="padding: 7px 13px; border-radius: 8px; background: var(--card); box-shadow: 0 0 0 1px var(--line); font-weight: 600">Below A second opinion</span></div></div>'
    held = f'<div style="position: absolute; z-index: 3; left: 1120px; top: 556px; display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 13px 0 10px; border-radius: 9px; background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1.5px var(--acc), 0 12px 26px rgba(10, 14, 20, .28); font-weight: 600; transform: rotate(-1.500deg)">{mark(p, "letter", 16)}Thank-you letter<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" style="position: absolute; left: 92px; top: 22px"><path d="M5 3l13.500 7.500-6 1.500-2.800 5.700z" fill="var(--ink)" stroke="var(--card)" stroke-width="1.500" stroke-linejoin="round"></path></svg></div>'
    right = f'<div style="position: relative; flex: 1; min-width: 0; display: flex">{second(p)}{drop}</div>'
    return page("Moving a chat", p, sidebar(p, "chats", chats=1) + main(tabs(p, ("merino", "second"), "merino", lifted="letter") + panes(merino(p), right)) + held)

def ChatFloat():
    """One floats over the others, with its menu open."""
    p = Page()
    m = lambda kind, t, *keys: menuline(f'<span style="display: flex; {MUT}">{grid_(kind)}</span>', t, kbd(*keys) if keys else "")
    i = lambda ic, t, *keys, **k: menuline(p.ic(ic, 16, MUT), t, kbd(*keys) if keys else "", **k)
    rule = '<div style="margin: 5px 9px; border-top: 1px solid var(--line)"></div>'
    menu = f'<div role="menu" aria-label="More" style="{POP}; position: absolute; z-index: 4; top: 38px; right: 8px; width: 272px; cursor: default">{m("beside", "Put it back beside the others")}{m("fill", "Fill the page", "⇧", "⌘", "⏎")}{m("window", "Open in a window of its own")}{rule}{i("write", "Rename")}{i("comment", "Ask another model too…", on=True)}{i("todo", "Make an issue from this")}{i("folder", "Work in a project…")}{rule}{i("trash", "Move to the trash")}</div>'
    over = f'<div style="position: absolute; z-index: 2; left: 872px; top: 214px; width: 510px; height: 480px; box-sizing: border-box; display: flex; border: 1.5px solid var(--acc); border-radius: 12px; box-shadow: 0 20px 52px rgba(10, 14, 20, .3); background: var(--panel)"><div style="flex: 1; min-width: 0; display: flex; border-radius: 11px">{wool(p, True, True, menu)}</div><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style="position: absolute; right: 3px; bottom: 3px; {MUT}"><path d="M13.500 5.500l-8 8M13.500 10l-3.500 3.500" stroke="currentColor" stroke-width="1.500" stroke-linecap="round"></path></svg></div>'
    ask = f'<li style="padding: 12px 14px 13px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)"><span style="display: flex; align-items: center; gap: 8px; font-weight: 700">{p.ic("waiting", 17, "color: var(--ask)")}Weld wants to run a command</span><code style="display: block; margin: 8px 0 10px; padding: 7px 10px; border-radius: 7px; background: var(--well); font-family: ui-monospace, Menlo, monospace; {SMALL}">cargo test -p nonlinear-core import</code><span style="display: flex; align-items: center; gap: 7px; margin: 0 0 12px; {SMALL}">{p.ic("folder", 15, MUT)}In nonlinear/.worktrees/import</span><span style="display: flex; align-items: center; gap: 8px"><button style="{PRIM}">Allow once</button><button style="{SEC}">Allow in this chat</button><button style="{QUIET}">Don’t allow…</button></span><span style="display: block; margin-top: 9px; {SMALL}; {MUT}">“In this chat” covers this same command, in this folder.</span></li>'
    weld = chat(p, "weld", [said(p, "you", "Try it again with the smaller list."), said(p, "it", "I have made the list smaller. To see whether that helps, I’d like to run the import’s own tests."), ask], "Works in Claims and status. Waits for your answer.", has(p, 21, "", "", "--stuck"), hint="Write to Weld", bottom=False)
    return page("A chat that floats", p, sidebar(p, "chats", chats=1) + main(tabs(p, ("weld", "second", "wool"), "wool") + panes(weld, second(p), a=52)) + over)

# ------------------------------------------------ A model of this Mac: starting, and the question before a big one
def ChatStart():
    p = Page()
    start = f'<li style="align-self: center; margin: auto 0; width: 420px; max-width: 100%; text-align: center; line-height: 1.5"><span style="display: inline-flex">{p.ic("mac", 40, "color: var(--acc)")}</span><h3 style="margin: 9px 0 3px; font-size: 17px; font-weight: 700">Gemma 27B is starting</h3><p style="margin: 0; text-wrap: pretty">Last time that took 25 seconds. You can write already. It answers as soon as it’s ready.</p></li>'
    waits = f'<li style="align-self: flex-end; max-width: 78%; text-align: right"><span style="display: inline-block; padding: 9px 13px 10px; border-radius: 12px 12px 3px 12px; background: var(--soft); font-size: 15px; line-height: 1.5; text-align: left">Ten names for a dark green yarn, please. Nothing with “forest”.</span><br><span style="{SMALL}; {MUT}">Waits until it’s ready</span></li>'
    one = chat(p, "wool", [start, waits], "Stays on this Mac. Just talks, and costs nothing.", now=True)
    return page("A model that is starting", p, sidebar(p, "chats", chats=1) + main(tabs(p, ("wool",), "wool", states={"weld": "asks"}) + f'<div style="flex: 1; min-height: 0; display: flex">{one}</div>'))
def ChatBig():
    p = Page()
    row = lambda ic, t: f'<li style="display: flex; gap: 11px; align-items: flex-start; line-height: 1.45"><span style="display: flex; padding-top: 1px">{ic}</span><span>{t}</span></li>'
    d = dialog("Start Qwen 80B?", 520, title("Start Qwen 80B?") + f'<ul style="list-style: none; margin: 0; padding: 13px 20px 18px; display: flex; flex-direction: column; gap: 11px">{row(p.ic("mac", 18, "color: var(--acc)"), "<strong>It is big.</strong> It takes 45 GB on the disk, and this Mac has 64 GB of memory.")}{row(p.ic("crew", 18, MUT), "<strong>3 agents are working.</strong> What they build and test may get slow, or fail.")}{row(p.ic("moon", 18, MUT), "<strong>Gemma 27B stops.</strong> One model runs at a time. Its chats stay, and it can start again.")}</ul>' + footer("", "Not now", f'<button style="{SEC}">Use Gemma 27B</button><button style="{PRIM}">Start it</button>'))
    return page("Before a big model starts", p, sidebar(p, "chats", True, chats=1) + main(tabs(p, ("merino", "wool"), "merino", small=True) + panes(merino(p, small=True), wool(p, brief=True, small=True), a=55)) + veil(d, 128), True)
def ChatFirst():
    p = Page()
    b = lambda ic, name, note, prim=False: f'<button style="display: flex; align-items: center; gap: 12px; width: 100%; box-sizing: border-box; padding: 11px 15px; text-align: left; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{ic}<span style="flex: 1; min-width: 0"><span style="font-size: 15px; font-weight: 700">{name}</span><br><span style="{SMALL}; {MUT}">{note}</span></span><span style="display: flex; {MUT}">{p.ic("chevron", 14)}</span></button>'
    body = f'<div style="flex: 1; min-height: 0; display: grid; place-items: center; padding: 0 28px"><div style="width: 440px; max-width: 100%"><h1 style="margin: 0; font-size: 21px; font-weight: 700">Start a chat</h1><p style="margin: 6px 0 17px; font-size: 15px; line-height: 1.5; text-wrap: pretty">With any model you have. Put several beside each other, and move them as you like.</p><div style="display: flex; flex-direction: column; gap: 8px">{b(p.ic("cloud", 22, MUT), "Opus 5.6", "Claude, account 1. Counts toward your plan.")}{b(p.ic("cloud", 22, MUT), "GPT-6.3-Astra", "Codex. Counts toward your plan.")}{b(p.ic("mac", 22, "color: var(--acc)"), "Gemma 27B", "Runs on this Mac. Costs nothing.")}</div><button style="{LINK}; margin-top: 15px; font-size: 14px">Every model…</button></div></div>'
    return page("The first chat", p, sidebar(p, "chats", True, chats=0) + main(body), True)

# ------------------------------------------------ The models of this Mac
def ChatModels():
    p = Page()
    more = f'<button aria-label="More" style="width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("more", 18)}</button>'
    here = p.ic("mac", 20, "color: var(--acc)"); off = p.ic("mac", 20, MUT)
    rows = [line(here, "Gemma 27B", says("Running, for 1 chat", "--ink"), because("16 GB on the disk. Keeps about 48,000 words in mind. Text only. Sleeps after 10 minutes without a word."), f'<button style="{SEC}">Stop</button>{more}', first=True, now=True),
            line(off, "Qwen 80B", says("Not running"), because("45 GB on the disk, so Nonlinear asks before it starts it. Text and pictures."), f'<button style="{SEC}">Start</button>{more}'),
            line(p.ic("plus", 20, MUT), "Mistral 24B", says("Found on this Mac"), because("14 GB, not used here yet. Nothing is copied or moved."), f'<button style="{SEC}">Use it here</button>')]
    foot = f'Splash runs them. It is a free program of its own, and it answers on this Mac only. <button style="{LINK}">What it may do…</button>'
    head = crewhead("mac", f'<button style="{SEC}">{p.ic("plus", 16)}Add a model…</button>').replace(">Hooks</a>", '>Hooks</a><a href="ChatModels.dc.html" aria-current="page" style="display: inline-flex; align-items: center; height: 30px; padding: 0 11px; border-radius: 7px; background: var(--sel); font-weight: 600">On this Mac</a>')
    return page("Models on this Mac", p, sidebar(p, "crew", chats=1) + main(head + settings("These models run on your Mac. What you write to them never leaves it, and they cost nothing.", rows, foot, False)))

F = [
 [("Chats", "Chats beside each other", Chats, False), ("ChatNew", "A new chat: which model", ChatNew, False), ("ChatNewWork", "A model of this Mac that is to work", lambda: ChatNew(True), False), ("ChatsDark", "Chats, dark", dark("Chats", "Chats, dark"), False), ("ChatsSmall", "Chats, smallest window", lambda: Chats(True), True)],
 [("ChatMove", "Moving a chat", ChatMove, False), ("ChatFloat", "One floats, one asks", ChatFloat, False), ("ChatTune", "Tuning a chat", ChatTune, False), ("ChatTunes", "Tuning, by where the model runs", ChatTunes, False), ("ChatFine", "Everything there is to set for a chat on this Mac", ChatFine, False), ("ChatModelSet", "The settings of a model on this Mac", ChatModelSet, False), ("ChatStart", "A model of this Mac that is starting", ChatStart, False), ("ChatModels", "The models of this Mac", ChatModels, False), ("ChatFirst", "The first chat", ChatFirst, True), ("ChatBig", "Before a big model starts", ChatBig, True)],
]
