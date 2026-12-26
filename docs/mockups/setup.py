"""Group C of stage 1b, setting up: the first start, the team switcher."""
from kit import *
from daily import CARET, DOWN, boardbody, dark, page
from screens import MUT

# ------------------------------------------------ The first start
STEPS = ["You", "Your first team", "A second backup folder", "Your first agent"]
def box(name, label, value, hint="", wide="100%", typing=False):
    """A field with its name above and what to know about it below."""
    return f'<div style="width: {wide}; max-width: 100%"><label for="{name}" style="display: block; margin-bottom: 6px; font-weight: 600">{label}</label><div id="{name}" style="box-sizing: border-box; height: 40px; padding: 9px 13px; border: 1px solid var(--{"acc" if typing else "line"}); border-radius: 8px; background: var(--card); font-size: 15px; line-height: 20px">{value}{CARET if typing else ""}</div>{f"<p style=\"margin: 6px 0 0; font-size: 13px; {MUT}\">{hint}</p>" if hint else ""}</div>'
def choice(p, lead, t, d, on=False, right=""):
    """One of several answers, as in "Waiting on you"."""
    mark = f'<span style="display: flex; color: var(--acc)">{p.ic("check", 18)}</span>' if on else right
    return f'<button aria-pressed="{"true" if on else "false"}" style="--ko: var(--{"soft" if on else "card"}); display: flex; align-items: center; gap: 14px; width: 100%; box-sizing: border-box; padding: 13px 16px; text-align: left; border: 1px solid var(--{"acc" if on else "line"}); border-radius: 9px; background: var(--{"soft" if on else "card"})">{lead}<span style="flex: 1; min-width: 0"><span style="font-size: 15px; font-weight: 700">{t}</span><br><span style="{MUT}">{d}</span></span>{mark}</button>'
def start(n, title, text, inside, go, small=False, later=True):
    """One step. At the left the four steps, with the marks that issues have too."""
    p = inside[0]
    def step(i, t):
        now = 'aria-current="step"'
        st = "done" if i < n else "progress" if i == n else "todo"
        return f'<li {now if i == n else ""} style="display: flex; align-items: center; gap: 11px; min-height: 36px; padding: 0 10px; border-radius: 7px; {"background: var(--sel); --ko: var(--sel); font-weight: 600" if i == n else "" if i < n else MUT}">{p.st(st)}<span>{t}</span></li>'
    left = f'<nav aria-label="Setting up" style="--ko: var(--side); flex: 0 0 {224 if small else 236}px; box-sizing: border-box; padding: 14px 10px; display: flex; flex-direction: column; gap: 24px"><div style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 10px">{MARK}<span style="font-size: 16px; font-weight: 700">Nonlinear</span></div><ol style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px">{"".join(step(i, t) for i, t in enumerate(STEPS))}</ol><p style="margin: auto 10px 4px; font-size: 13px; {MUT}">You can change all of this later.</p></nav>'
    wait = f'<button style="{BTN}; border: 0; background: none; {MUT}">Do this later</button>' if later else ""
    mid = f'<div style="flex: 1; display: flex; justify-content: center; padding: {"52px 40px 0" if small else "118px 40px 0"}"><div style="width: 520px; max-width: 100%"><h1 style="margin: 0; font-size: 28px; line-height: 1.2; font-weight: 700">{title}</h1><p style="margin: 11px 0 26px; font-size: 16px; line-height: 1.55; text-wrap: pretty">{text}</p>{inside[1]}<div style="margin-top: 28px; display: flex; align-items: center; gap: 8px"><button style="{PRIM}; height: 38px; padding: 0 18px; font-size: 15px">{go}</button>{wait}</div></div></div>'
    return page(title, p, left + main(mid).replace("flex: 999 1 560px", "flex: 1"), small)
def StartYou():
    p = Page()
    return start(0, "Welcome to Nonlinear", "It keeps track of what you and your agents are working on, so that no two of them do the same work. It costs nothing, and everything stays on this Mac unless you say otherwise.",
      (p, box("you", "What should your agents call you?", "Fred", wide="300px", typing=True)), "Continue", later=False)
def StartTeam():
    p = Page()
    return start(1, "Your first team", "A team holds projects and issues that belong together. One is enough to start with.",
      (p, f'<div style="display: flex; flex-direction: column; gap: 18px">{box("team", "What is it called?", "Nonlinear", wide="300px")}{box("pre", "What do its issues begin with?", "NON", "The first one will be called NON-1. It takes 1 to 7 letters or digits, and starts with a letter.", wide="300px", typing=True)}</div>'), "Continue")
def StartBackup(small=False):
    p = Page()
    m = lambda ic: p.ic(ic, 24, "color: var(--acc)")
    arrow = f'<span style="display: flex; {MUT}">{p.ic("chevron", 16)}</span>'
    inside = f'<div style="display: flex; flex-direction: column; gap: 9px">{choice(p, m("cloud"), "iCloud Drive", "Copied to the internet by itself", True)}{choice(p, m("folder"), "Another folder", "Best on another disk. You choose it.", right=arrow)}</div><p style="margin: 12px 0 0; font-size: 13px; line-height: 1.5; {MUT}">Nonlinear makes a folder of its own there and touches nothing else. The copies aren’t locked: whoever can open that folder can read them.</p>'
    return start(2, "A second backup folder", "Nonlinear makes a backup on this Mac every hour. With a second folder somewhere else, your work is safe even if this Mac is lost.", (p, inside), "Use iCloud Drive", small)
def StartAgent(offer=None):
    """`offer`: what stands under the questions."""
    p = Page()
    faces = "".join(f'<button aria-label="{n}" aria-pressed="{"true" if n == "Merino" else "false"}" style="padding: 3px; border: 2px solid {"var(--acc)" if n == "Merino" else "transparent"}; border-radius: 16px; background: none; display: flex">{p.av(n, 44)}</button>' for n in ["Merino", "Shetland", "Romney", "Jacob", "Madder", "Weld", "Niddy", "Bobbin"])
    runs = f'<div style="width: 300px"><label for="ai" style="display: block; margin-bottom: 6px; font-weight: 600">Which AI is it?</label><button id="ai" style="display: flex; align-items: center; justify-content: space-between; width: 100%; box-sizing: border-box; height: 40px; padding: 0 13px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); font-size: 15px">Claude{DOWN(p, 15)}</button><p style="margin: 6px 0 0; font-size: 13px; {MUT}">Found on this Mac, signed in with a plan.</p></div>'
    inside = f'<div style="display: flex; flex-direction: column; gap: 18px"><div><span style="display: block; margin-bottom: 6px; font-weight: 600">Pick a face</span><div style="display: flex; gap: 6px; margin-left: -5px">{faces}</div></div>{box("agent", "And a name", "Merino", wide="300px", typing=True)}{runs}</div>'
    return start(3, "Your first agent", "An agent is an AI that works for you, such as Claude or Codex. Give it a name, and you always see who did what.", (p, inside + (offer(p) if offer else "")), "Add Merino")

# ------------------------------------------------ The team switcher
TEAMS = [("NON", "Nonlinear", 17, 4), ("WEB", "Website", 9, 1), ("REC", "Recipe book", 23, 0)]
def teammenu(p):
    badge = lambda t: f'<span style="flex: none; width: 42px; box-sizing: border-box; padding: 2px 0; border: 1px solid var(--line); border-radius: 6px; background: var(--well); font-size: 13px; line-height: 18px; font-weight: 700; text-align: center">{t}</span>'
    def team(pre, name, n, waits):
        here = pre == "NON"
        w = f'<span style="color: var(--{"ink" if here else "ask"}); font-weight: 600">{waits} {"waits" if waits == 1 else "wait"} for you</span>' if waits else ""
        note = f'<span style="font-size: 13px; {MUT}">{n} open{", " if w else ""}{w}</span>'
        return f'<button role="menuitemradio" aria-checked="{"true" if here else "false"}" style="display: flex; align-items: center; gap: 11px; width: 100%; min-height: 48px; box-sizing: border-box; padding: 5px 9px; border: 0; border-radius: 7px; text-align: left; line-height: 1.35; {"background: var(--sel); --ko: var(--sel)" if here else "background: none"}">{badge(pre)}<span style="flex: 1; min-width: 0"><span style="font-weight: 600">{name}</span><br>{note}</span>{p.ic("check", 17, "color: var(--acc)") if here else ""}</button>'
    rule = '<div style="margin: 6px 3px; border-top: 1px solid var(--line)"></div>'
    return f'<div role="menu" aria-label="Teams" style="{POP}; position: absolute; z-index: 4; top: 36px; left: -6px; width: 264px; font-size: 14px">{"".join(team(*t) for t in TEAMS)}{rule}{menuline(p.ic("display", 17), "Settings of this team")}{menuline(p.ic("plus", 17), "Add a team")}</div>'
def TeamSwitch(small=False):
    p = Page()
    side = sidebar(p, "board", small, teams=teammenu(p))
    return page("The team switcher", p, side + main(projhead(p, "issues", small) + viewbar(p, "board") + boardbody(p, small)), small)

# name: (title on the canvas, how it is drawn, small)
C = [
 [("StartYou", "First start, 1: you", StartYou, False), ("StartTeam", "First start, 2: your first team", StartTeam, False), ("StartBackup", "First start, 3: a second backup folder", StartBackup, False), ("StartAgent", "First start, 4: your first agent", StartAgent, False),
  ("StartBackupDark", "First start, dark", dark("StartBackup", "First start, dark"), False), ("StartBackupSmall", "First start, smallest window", lambda: StartBackup(True), True)],
 [("TeamSwitch", "The team switcher", TeamSwitch, False), ("TeamSwitchSmall", "The team switcher, smallest window", lambda: TeamSwitch(True), True)],
]
