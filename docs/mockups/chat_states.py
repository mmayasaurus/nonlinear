"""Chats when something goes wrong, finding one, adding a model of this Mac, pictures, and a window of its own."""
from accounts import LINK, QUIET, because, crewhead, footer, line, says, settings, title
from chats import CHATS, SMALL, UL, chat, edge, gridtool, mark, merino, panes, picked, said, second, tabs, wool
from daily import CARET, dark, page
from kit import PRIM, SEC, Page, dialog, kbd, main, sidebar, tick, veil, wrap
from screens import MUT

CHATS["runs"] = ("cloud", "How a claim runs out", "GPT-6.3-Astra", "Codex")
CHATS["phone"] = ("cloud", "Colors for the phone", "Gemini Neon", "Antigravity")
CHATS["charts"] = ("cloud", "Colors for charts", "GPT-6.2-Sol", "Codex")
JUST = "Just talks. It can’t open files or run anything."

def halt(p, ic, c, head, text, *buttons):
    """What came in between, in the place where the answer would go on, and what can be done."""
    return f'<li role="status" style="display: flex; gap: 11px; padding: 11px 13px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)"><span style="display: flex; padding-top: 1px; color: var({c})">{p.ic(ic, 18)}</span><span style="flex: 1; min-width: 0; line-height: 1.45"><strong>{head}</strong><br><span>{text}</span><span style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 9px">{"".join(buttons)}</span></span></li>'
def b(t, prim=False): return f'<button style="{PRIM if prim else SEC}; height: 30px">{t}</button>'

# ------------------------------------------------ When something comes in between
def ChatTroubles():
    p = Page()
    runs = chat(p, "runs", [said(p, "you", "How does a claim run out? Tell me as if I had never seen one."),
                            said(p, "it", "A claim is a note that says “I have this”. Like a book from the library, it has a last day. As long as the agent is heard from, that day moves on. When nothing has been heard for"),
                            halt(p, "pause", "--mut", "Stopped here", "Codex ended in the middle of its answer. What had come is kept.", b("Go on", True), b("Ask again"))], JUST, now=True)
    letter = chat(p, "letter", [said(p, "it", "Here is a shorter one, with the scarf in the first line."),
                                halt(p, "stats", "--prog", "This week’s Claude plan is used up", "It starts again on Tuesday at 9:00. What you wrote stays here and hasn’t been sent. Nonlinear never goes on with paid credits.", b("Go on with another model…"))], JUST, text="Warmer, please. She knitted it herself.", off=True)
    phone = chat(p, "phone", [said(p, "it", "Then keep the ground a little gray. On a phone in the sun, pure white is tiring."),
                              halt(p, "person", "--prog", "Antigravity isn’t signed in any more", "Your chat is still here, and goes on when you are signed in again.", b("Sign in…", True), b("Go on with another model…"))], JUST, off=True)
    gemma = chat(p, "wool", [said(p, "you", "Now ten for a warm gray."),
                             halt(p, "mac", "--stuck", "Gemma 27B didn’t start", "Not enough memory is free. 3 agents are building and testing right now.", b("Try again", True), b("Its settings…"), b("What it said"))], "Stays on this Mac. Just talks, and costs nothing.", off=True)
    col = lambda one, two: f'<div style="flex: 1 1 0; min-width: 0; display: flex; flex-direction: column"><div style="flex: 1 1 0; min-height: 0; display: flex">{one}</div>{edge(True)}<div style="flex: 1 1 0; min-height: 0; display: flex">{two}</div></div>'
    keys = ("runs", "letter", "phone", "wool")
    return page("Chats that stopped, and why", p, sidebar(p, "chats", chats=0) + main(tabs(p, keys, "runs", states={"-": ""}, keys=keys) + f'<div style="flex: 1; min-height: 0; display: flex">{col(runs, phone)}{edge()}{col(letter, gemma)}</div>'))

# ------------------------------------------------ Finding one
def ChatSearch():
    p = Page()
    hit = lambda t: f'<mark style="padding: 0 2px; border-radius: 3px; background: var(--sel); color: var(--ink); font-weight: 700">{t}</mark>'
    def row(key, words, when, on=False, state=""):
        _, name, model, _ = CHATS[key]
        look = "background: var(--soft); --ko: var(--soft)" if on else "background: none"
        return f'<li role="option"{" id=\"found-now\"" if on else ""} aria-selected="{"true" if on else "false"}" style="display: flex; align-items: flex-start; gap: 12px; padding: 9px 12px 10px; border-radius: 8px; {look}"><span style="flex: none; width: 24px; display: flex; justify-content: center; padding-top: 1px">{mark(p, key, 18)}</span><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="font-weight: 700">{name}</span>{f"<span style=\"margin-left: 8px; {SMALL}; {MUT}\">{state}</span>" if state else ""}<br><span style="display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; {MUT}">{words}</span></span><span style="flex: none; text-align: right; line-height: 1.45; {SMALL}; {MUT}">{when}<br>{model}</span></li>'
    find = f'<div style="display: flex; align-items: center; gap: 11px; min-height: 52px; box-sizing: border-box; padding: 0 18px; border-bottom: 1px solid var(--line); font-size: 16px">{p.ic("search", 18, MUT)}<span role="combobox" aria-label="Find a chat by its words" aria-expanded="true" aria-controls="found" aria-activedescendant="found-now" tabindex="0" style="flex: 1">green{CARET}</span>{kbd("esc")}</div>'
    rows = [row("wool", f"Ten names for a dark {hit('green')} yarn, please. Nothing with “forest”.", "Now", True, "Open"),
            row("letter", f"…and thank you for the {hit('green')} scarf. I wear it every day, even", "Yesterday", state="Open"),
            row("charts", f"A {hit('green')} that nobody takes for the red one has to be darker, not only", "12 December"),
            row("merino", f"All 212 tests are {hit('green')} again. The one that failed was waiting for", "3 December", state="Open")]
    foot = f'<div style="display: flex; align-items: center; gap: 9px; padding: 11px 18px; border-top: 1px solid var(--line); {SMALL}; {MUT}"><span style="flex: 1">4 chats. 1 more is in the <a href="Trash.dc.html" style="font-weight: 600; color: var(--acc)">trash</a>.</span>{kbd("⏎")}<span>opens it</span>{kbd("⇧", "⏎")}<span>as a tab</span></div>'
    return page("Finding a chat", p, sidebar(p, "chats", chats=1) + main(tabs(p, ("merino", "second", "wool"), "merino") + panes(merino(p), second(p), wool(p))) + veil(dialog("All chats", 700, find + f'<ul role="listbox" id="found" aria-label="Chats with “green”" style="{UL}; padding: 8px 8px 10px">{"".join(rows)}</ul>' + foot), 96))

# ------------------------------------------------ A model of this Mac: adding one, and nothing there to run it
def machead(right=""):
    return crewhead("mac", right).replace(">Hooks</a>", '>Hooks</a><a href="ChatModels.dc.html" aria-current="page" style="display: inline-flex; align-items: center; height: 30px; padding: 0 11px; border-radius: 7px; background: var(--sel); font-weight: 600">On this Mac</a>')
def macrows(p):
    more = f'<button aria-label="More" style="width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("more", 18)}</button>'
    return [line(p.ic("mac", 20, "color: var(--acc)"), "Gemma 27B", says("Running, for 1 chat", "--ink"), because("16 GB on the disk. Text only."), f'<button style="{SEC}">Stop</button>{more}', first=True, now=True),
            line(p.ic("mac", 20, MUT), "Qwen 80B", says("Not running"), because("45 GB on the disk. Text and pictures."), f'<button style="{SEC}">Start</button>{more}')]
INTRO = "These models run on your Mac. What you write to them never leaves it, and they cost nothing."
def ChatModelAdd():
    p = Page()
    def way(ic, name, text, on=False, inner=""):
        return f'<div style="padding: 11px 13px 12px; border: 1px solid var({"--acc" if on else "--line"}); border-radius: 9px; {"background: var(--soft); --ko: var(--soft)" if on else ""}"><div role="radio" aria-checked="{"true" if on else "false"}" tabindex="{0 if on else -1}" style="display: flex; gap: 12px"><span style="display: flex; padding-top: 1px">{p.ic(ic, 19, "color: var(--acc)" if on else MUT)}</span><span style="flex: 1; min-width: 0; line-height: 1.45"><strong>{name}</strong><br><span style="{SMALL}; {"" if on else MUT}">{text}</span></span></div>{inner}</div>'
    model = lambda on, name, about: f'<li style="display: flex; align-items: center; gap: 10px; min-height: 34px">{tick(p, on)}<span style="flex: 1; font-weight: 600">{name}</span><span style="{SMALL}; {MUT}">{about}</span></li>'
    found = f'<ul aria-label="Found on this Mac" style="{UL}; margin: 9px 0 0 31px; border-top: 1px solid var(--line); padding-top: 6px">{model(True, "Mistral 24B", "14 GB, text only")}{model(False, "Gemma 4B", "3 GB, text and pictures")}</ul>'
    ways = f'<div role="radiogroup" aria-label="Where is it?" style="display: flex; flex-direction: column; gap: 8px">{way("search", "Found on this Mac", "In the folders where such programs keep their models.", True, found)}{way("folder", "Choose a folder…", "Where the model’s files are.")}{way("file", "Take over a start script…", "One that you used until now. Nonlinear reads it and never runs it.")}</div>'
    d = dialog("Add a model of this Mac", 580, title("Add a model of this Mac", "Nothing is copied, moved or downloaded. The files stay where they are.") + f'<div style="padding: 16px 20px 20px">{ways}</div>' + footer("You can change how it runs afterwards.", "Cancel", f'<button style="{PRIM}">Add Mistral 24B</button>'))
    return page("Adding a model of this Mac", p, sidebar(p, "crew", chats=1) + main(machead(f'<button style="{SEC}">{p.ic("plus", 16)}Add a model…</button>') + settings(INTRO, macrows(p), "Splash runs them. It is a free program of its own, and it answers on this Mac only.", False)) + veil(d, 96))
def ChatNoSplash():
    p = Page()
    box = f'<li style="padding: 26px 24px 26px; display: flex; gap: 18px"><span style="display: flex; padding-top: 2px">{p.ic("mac", 34, "color: var(--acc)")}</span><div style="flex: 1; min-width: 0; line-height: 1.5"><h2 style="margin: 0; font-size: 17px; font-weight: 700">Splash isn’t on this Mac yet</h2><p style="margin: 5px 0 0; font-size: 15px; text-wrap: pretty">It is a free program by somebody else, and it is what runs a model here. Its page says how to get it. Nonlinear doesn’t download anything by itself.</p><div style="display: flex; gap: 8px; margin-top: 15px"><button style="{PRIM}">Open Splash’s page</button><button style="{SEC}">Look again</button><button style="{QUIET}">It is somewhere else…</button></div></div></li>'
    foot = "It needs a Mac with an Apple chip. How much memory a model needs stands on the model’s own page."
    return page("Nothing there to run a model", p, sidebar(p, "crew", chats=0) + main(machead() + settings(INTRO, [box], foot, False)))

# ------------------------------------------------ Pictures, and one that can't go along
def chip(p, ic, name, note, off=False):
    return f'<li style="display: flex; align-items: center; gap: 8px; height: 32px; box-sizing: border-box; padding: 0 4px 0 10px; border: 1px solid var({"--prog" if off else "--line"}); border-radius: 8px; background: var(--card); --ko: var(--card); {SMALL}">{p.ic(ic, 16, "color: var(--prog)" if off else MUT)}<span style="font-weight: 600">{name}</span><span style="{MUT}">{note}</span><button aria-label="Leave out {name}" style="width: 24px; height: 24px; display: grid; place-items: center; border: 0; background: none; {MUT}">{p.ic("close", 12)}</button></li>'
def ChatFiles():
    p = Page()
    pic = f'<svg width="250" height="140" viewBox="0 0 250 140" role="img" aria-label="Three lines in one chart, two of them hard to tell apart" style="display: block; margin-bottom: 9px; border-radius: 8px; background: var(--card)"><path d="M22 14v106h212" fill="none" stroke="var(--line)" stroke-width="1.500"></path><path d="M24 104c40-6 60-40 100-44s70-22 108-40" fill="none" stroke="var(--done)" stroke-width="2.500"></path><path d="M24 96c40-2 66-30 100-32s74-26 108-34" fill="none" stroke="var(--rev)" stroke-width="2.500"></path><path d="M24 70c50 8 90-6 208 14" fill="none" stroke="var(--stuck)" stroke-width="2.500"></path></svg>'
    charts = chat(p, "charts", [said(p, "you", f"{pic}Why are two of these lines so hard to tell apart?"),
                                said(p, "it", "They have nearly the same lightness. Make one much darker, and give it a dash. Then they stay apart in gray too, and for somebody who doesn’t see red and green.")], JUST,
                  above=f'<ul aria-label="Goes along" style="{UL}; display: flex; flex-wrap: wrap; gap: 7px; margin-bottom: 8px">{chip(p, "file", "chart-2.png", "picture")}{chip(p, "text", "numbers.csv", "4 KB")}</ul>', text="And like this?", now=True)
    warn = f'<div role="status" style="margin-bottom: 8px; padding: 10px 12px 11px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); line-height: 1.45"><strong>Gemma 27B reads text only.</strong> The picture can’t go along.<span style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px">{b("Ask a model that sees pictures…")}{b("Leave the picture out")}</span></div>'
    gemma = chat(p, "wool", [said(p, "you", "Ten names for a dark green yarn, please. Nothing with “forest”."), said(p, "it", "Moss Hour, Wet Slate, Pine Smoke, Bottle Glass, Old Ivy, Fern Shade, Juniper, Deep Kale, Rain Barrel, Cellar Door.")], "Stays on this Mac. Just talks, and costs nothing.",
                 above=warn + f'<ul aria-label="Goes along" style="{UL}; display: flex; margin-bottom: 8px">{chip(p, "file", "yarn.jpg", "picture", True)}</ul>', text="Which of them fits this one?", off=True)
    keys = ("charts", "wool", "letter")
    return page("Files that go along, and one that can’t", p, sidebar(p, "chats", chats=0) + main(tabs(p, ("charts", "wool"), "charts", states={"-": ""}, keys=keys) + panes(charts, gemma, a=52)))

# ------------------------------------------------ A window of its own
def ChatWindow():
    p = Page()
    body = second(p, now=False).replace('aria-label="Fill the page" title="Fill the page"', 'aria-label="Put it back into the big window" title="Put it back into the big window"')
    back = gridtool("beside", "Put it back into the big window")
    a = body.index('<button aria-label="Put it back into the big window"'); e = body.index("</button>", a) + len("</button>")
    return wrap("A chat in a window of its own", f'<main style="flex: 1; min-width: 0; display: flex">{body[:a]}{back}{body[e:]}</main>', p, 620, 640, "box-sizing: border-box; height: 100vh; overflow: hidden; display: flex")

F = [
 [("ChatTroubles", "Chats that stopped, and why", ChatTroubles, False), ("ChatTroublesDark", "Chats that stopped, dark", dark("ChatTroubles", "Chats that stopped, dark"), False), ("ChatSearch", "Finding a chat", ChatSearch, False), ("ChatFiles", "Files that go along, and one that can’t", ChatFiles, False), ("ChatModelAdd", "Adding a model of this Mac", ChatModelAdd, False), ("ChatNoSplash", "Nothing there to run a model", ChatNoSplash, False), ("ChatWindow", "A chat in a window of its own", ChatWindow, (620, 640))],
]
