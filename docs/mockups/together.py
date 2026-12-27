"""Working in the same thing at the same time, how much each person gets, and people in rooms. For any number of people."""
from kit import *
import phone
from chats import SMALL, UL
from daily import CARET, page
from more import tree
from routing import B
from screens import H2, MUT

# ------------------------------------------------ The people
# Fred is the owner, as in every drawing. The others are people whom Fred shares with. They are no agents, so they aren't among the faces of
# the crew in kit.py, and the guard for sample names doesn't know them.
# How a person is told from an agent, everywhere: a person's face is their first letter on a ground of their own color. An agent's face is a
# picture. The same color is the person's cursor, pointer and frame. An agent that somebody else brings has that person's small face on its own.
HUES = ["#B0307A", "#0B7A80", "#C2501F", "#6B5BB8", "#7A5A2E"]  # none of them is the color of a status
PEOPLE = ["Fred", "Nora", "Tomas", "Ines", "Ravi", "Emeka", "Yuki", "Luca", "Hana"]
assert len({n[0] for n in PEOPLE}) == len(PEOPLE), "Every person has a first letter of their own."
def hue(n):
    """A person's color. It is mixed with the ink of the theme, so it can be read in light and in dark."""
    return "var(--acc)" if n == "Fred" else f"color-mix(in srgb, {HUES[(PEOPLE.index(n) - 1) % len(HUES)]} 64%, var(--ink))"
def on(n): return "var(--onacc)" if n == "Fred" else "var(--card)"
def face(p, n, size=22, say=""):
    """A person: a letter on their color. Fred's is the approved one."""
    if n == "Fred": return p.av("Fred", size)
    return f'<svg width="{size}" height="{size}" viewBox="0 0 32 32" role="img" aria-label="{say or n}" style="flex: none; border-radius: {round(size * .3)}px; background: {hue(n)}"><text x="16" y="21.500" text-anchor="middle" font-size="16" font-weight="700" font-family="inherit" style="fill: {on(n)}">{n[0]}</text></svg>'
def faces(p, names, size=24, most=4):
    """Who is there. With many, the row folds up."""
    seen, more = names[:most], len(names) - most
    rest = f'<span style="{SMALL}; {MUT}; padding-left: 3px">and {more} more</span>' if more > 0 else ""
    return f'<span style="display: inline-flex; align-items: center; gap: 4px">{"".join(face(p, n, size) if n in PEOPLE else p.av(n, size) for n in seen)}{rest}</span>'
def tag(n, extra=""):
    """A name on its color. It stands above the line or beside the thing, so it covers no words."""
    return f'<span style="padding: 0 6px 1px; border-radius: 5px 5px 5px 0; background: {hue(n)}; color: {on(n)}; {SMALL}; line-height: 17px; font-weight: 700; font-style: normal; white-space: nowrap; {extra}">{n}</span>'
def cursor(n, name=True):
    """Where somebody writes: a line in their color, and their name above it for a moment."""
    flag = tag(n, "position: absolute; left: -1px; bottom: 100%") if name else ""
    return f'<span role="img" aria-label="{n} writes here" style="position: relative; display: inline-block; width: 0; height: 1.15em; vertical-align: -.2em"><span aria-hidden="true" style="position: absolute; left: -1px; top: 0; bottom: 0; width: 2px; background: {hue(n)}"></span>{flag}</span>'
def chosen(n, t):
    """What somebody has selected, in their color."""
    return f'<span style="background: color-mix(in srgb, {hue(n)} 24%, transparent); border-radius: 2px">{t}</span>'
def agents(t): return f'<mark style="padding: 1px 2px; border-radius: 3px; background: var(--soft); color: inherit">{t}</mark>'

# ------------------------------------------------ A page with several people in it
HERE = ["Nora", "Tomas"]  # who else has the page open
TITLE = "How claims work"
def strip_(p, lead, text, *acts, c="--soft"):
    """One quiet line above the text: what just happened, and what can be done."""
    b = "".join(f'<button style="border: 0; padding: 0; background: none; font-size: inherit; font-weight: 600; white-space: nowrap; {"color: var(--acc)" if i == 0 else MUT}">{t}</button>' for i, t in enumerate(acts))
    return f'<div role="status" style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin: 0 0 16px; padding: 8px 13px 9px; border-radius: 9px; background: var({c}); --ko: var({c}); font-size: 14px; line-height: 1.45">{lead}<span style="flex: 1 1 200px; min-width: 0">{text}</span><span style="display: flex; gap: 16px">{b}</span></div>'
def article(p, parts, top_="", small=False, who=True):
    """The page itself. `parts`: what stands below its name."""
    there = f'<span style="display: inline-flex; align-items: center; gap: 9px">{faces(p, ["Fred", *HERE, "Shetland"], 24)}<button aria-haspopup="menu" style="border: 0; padding: 0; background: none; font-size: inherit; font-weight: 600; color: var(--acc)">Follow…</button></span>' if who else ""
    head = f'<div style="margin: 9px 0 16px; display: flex; flex-wrap: wrap; align-items: center; gap: 7px 18px; font-size: 14px"><span style="display: inline-flex; align-items: center; gap: 7px">{p.av("Fred", 22)}Your page</span><span style="flex: 1"></span>{there}</div>'
    return f'<article style="flex: 999 1 480px; min-width: 0; box-sizing: border-box; padding: {"18px 28px 0" if small else "24px 48px 0"}; overflow: hidden"><div style="max-width: 690px; margin: 0 auto; font-size: 16px; line-height: 1.6"><h2 style="margin: 0; font-size: {27 if small else 32}px; line-height: 1.15; font-weight: 700">{TITLE}</h2>{head}{top_}{"".join(parts)}</div></article>'
P_ = lambda t, extra="": f'<p style="margin: 0 0 14px; {extra}">{t}</p>'
H3_ = lambda t: f'<h3 style="margin: 20px 0 6px; font-size: 20px; line-height: 1.3; font-weight: 700">{t}</h3>'
def callout(p): return f'<div style="margin: 0 0 6px; display: flex; gap: 12px; padding: 13px 16px; border-radius: 9px; background: var(--well); --ko: var(--well)">{p.ic("away", 20, "margin-top: 3px; color: var(--acc)")}<span>A claim ends after 30 quiet minutes. The notes stay, so the next agent starts where the last one stopped.</span></div>'
def live(p):
    """Three people write, and an agent has just changed something."""
    did = strip_(p, p.av("Shetland", 22), "<strong>Shetland changed 3 places</strong>, a minute ago.", "Show them", "Take them back")
    return did, [P_(f"A claim means one agent is on an issue{cursor('Nora')} and nobody else should touch it. The first agent to ask gets it. Anyone after that {agents('is told who has it')}."),
                 callout(p).replace("margin: 0 0 6px", "margin: 0 0 22px"),
                 P_(f"If two agents want the same thing, {chosen('Tomas', 'they settle it in the room.')}{cursor('Tomas')} Distaff decides if they can’t.", "margin-bottom: 4px"),
                 H3_("When a claim ends"), P_(f"The notes of the last agent stay on the issue, and whoever takes it next reads them first{CARET}")]
def beside(p, rows, versions):
    """Who is here, and who wrote which version."""
    def one(n, does, more=""):
        f = face(p, n, 26) if n in PEOPLE else p.av(n, 26)
        return f'<li style="display: flex; align-items: center; gap: 9px">{f}<span style="flex: 1; min-width: 0; line-height: 1.3"><strong>{"You" if n == "Fred" else n}</strong><br><span style="{SMALL}; {MUT}">{does}</span></span>{more}</li>'
    v = "".join(f'<li style="line-height: 1.4">{t}<br><span style="{SMALL}; {MUT}">{when}</span></li>' for t, when in versions)
    return f'''<aside style="--ko: var(--panel); flex: 1 1 232px; box-sizing: border-box; padding: 24px 18px; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 22px">
<section style="display: flex; flex-direction: column; gap: 10px">{H2("Here now")}<ul style="{UL}; display: flex; flex-direction: column; gap: 11px">{"".join(one(*r) for r in rows)}</ul></section>
<section style="display: flex; flex-direction: column; gap: 9px; padding-top: 18px; border-top: 1px solid var(--line)">{H2("Versions")}<ul style="{UL}; display: flex; flex-direction: column; gap: 9px">{v}</ul><button style="{SEC}; align-self: flex-start">{p.ic("undo", 16)}See all</button></section></aside>'''
NOW = [("Fred", "Writing at the end"), ("Nora", "Writing near the top"), ("Tomas", "Has a sentence selected"), ("Shetland", "Changed 3 places")]
VERSIONS = [("You, Nora and Tomas are writing", "Now"), ("Nora and Shetland", "Today, 2:40 PM"), ("You checked it", "Today, 11:20 AM")]
def docs(title, p, art, side="", small=False, mode="Light"):
    """The approved page of the docs. In the smallest window the list of pages and what stands beside the text are put away."""
    cols = art if small else tree(p, "claims") + art + side
    return page(title, p, sidebar(p, "docs", small) + main(projhead(p, "docs", small) + f'<div style="flex: 1; min-height: 0; display: flex">{cols}</div>'), small, mode=mode)
def PageTogether(small=False, mode="Light"):
    p = Page()
    top_, parts = live(p)
    return docs("A page with several people in it", p, article(p, parts, top_, small), beside(p, NOW, VERSIONS), small, mode)
def PhonePage(dark=False):
    """The same page on the phone: who is there, where they write, and what the agent changed."""
    p = Page()
    top_, parts = live(p)
    there = f'<span style="display: flex; align-items: center; gap: 4px; padding-right: 8px">{faces(p, [*HERE, "Shetland"], 28)}</span>'
    body = f'<h1 style="margin: 4px 0 12px; font-size: 27px; line-height: 1.15; font-weight: 700">{TITLE}</h1>{top_.replace("font-size: 14px", "font-size: 15px")}<div style="font-size: 17px; line-height: 1.6">{"".join(parts)}</div>'
    return phone.screen("A page with several people in it", p, phone.back(p, "Docs", there, "PhoneList") + phone.goes_on(body), dark)

# name: (title on the canvas, how it is drawn, small)
W = [[("PageTogether", "A page with several people in it", PageTogether, False), ("PageTogetherDark", "A page with several people in it, dark", lambda: PageTogether(mode="Dark"), False), ("PageTogetherSmall", "A page with several people in it, small window", lambda: PageTogether(True), True)]]
WP = [[("PhonePage", "A page with several people in it", PhonePage, phone.SIZE)]]
