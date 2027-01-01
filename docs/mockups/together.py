"""Working in the same thing at the same time, how much each person gets, and people in rooms. For any number of people."""
import re
from kit import *
import canvas as cv
import phone
import rooms
from accounts import QUIET, footer, title
from accounts_more import swap, thumb
from chats import SMALL, UL, purpose
from daily import CARET, DOWN, boardbody, page
from needs_you import TICKS, realtick
from more import tree
from routing import B, card, changed, column, far, flip, fold, intro, radiogroup, radios
from teams import adding
from screens import H2, MUT

# ------------------------------------------------ The people
# Fred is the owner, as in every drawing. The others are people whom Fred shares with. They are no agents, so they aren't among the faces of
# the crew in kit.py, and the guard for sample names doesn't know them.
# How a person is told from an agent, everywhere: a person's face is their first letter on a ground of their own color. An agent's face is a
# picture. The same color is the person's cursor, pointer and frame. An agent that somebody else brings has that person's small face on its own.
# Each is far from every color of a status and from the accent, and from the other seven, in light and in dark,
# and none is red, amber, blue, purple or green as a status is. Measured, not judged by eye.
HUES = ["#D31763", "#29B7C2", "#97B814", "#7535D4", "#707619", "#E723BF", "#2E5D60", "#8A425A"]
assert len(HUES) >= 8, "Everybody in the drawings has a color of their own."
PEOPLE = ["Fred", "Nora", "Tomas", "Ines", "Ravi", "Emeka", "Yuki", "Luca", "Hana"]
assert len({n[0] for n in PEOPLE}) == len(PEOPLE), "Every person has a first letter of their own."
def hue(n):
    """A person's color. It is mixed with the ink of the theme, so it can be read in light and in dark."""
    return "var(--acc)" if n == "Fred" else f"color-mix(in srgb, {HUES[(PEOPLE.index(n) - 1) % len(HUES)]} 58%, var(--ink))"
def on(n): return "var(--onacc)" if n == "Fred" else "var(--card)"
PICTURE = {}  # filled by a drawing in which people show a photo. Empty everywhere else, so those drawings stay as they are
def face(p, n, size=22, say=""):
    """A person: a letter on their color. Fred's is the approved one."""
    if n == "Fred": return p.av("Fred", size)
    if n in PICTURE: return PICTURE[n](size, say)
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
def article(p, parts, top_="", small=False, who=True, edit=""):
    """The page itself. `parts`: what stands below its name."""
    there = f'<span style="display: inline-flex; align-items: center; gap: 9px">{faces(p, ["Fred", *HERE, "Shetland"], 24)}<button aria-haspopup="menu" style="border: 0; padding: 0; background: none; font-size: inherit; font-weight: 600; color: var(--acc)">Follow…</button></span>' if who else ""
    head = f'<div style="margin: 9px 0 16px; display: flex; flex-wrap: wrap; align-items: center; gap: 7px 18px; font-size: 14px"><span style="display: inline-flex; align-items: center; gap: 7px">{p.av("Fred", 22)}Your page</span>{edit or page_edit()}<span style="flex: 1"></span>{there}</div>'
    return f'<article style="flex: 999 1 480px; min-width: 0; box-sizing: border-box; padding: {"18px 28px 0" if small else "24px 48px 0"}; overflow: hidden"><div style="max-width: 690px; margin: 0 auto; font-size: 16px; line-height: 1.6"><h2 style="margin: 0; font-size: {27 if small else 32}px; line-height: 1.15; font-weight: 700">{TITLE}</h2>{head}{top_}{"".join(parts)}</div></article>'
P_ = lambda t, extra="": f'<p style="margin: 0 0 14px; {extra}">{t}</p>'
H3_ = lambda t: f'<h3 style="margin: 20px 0 6px; font-size: 20px; line-height: 1.3; font-weight: 700">{t}</h3>'
def callout(p): return f'<div style="margin: 0 0 6px; display: flex; gap: 12px; padding: 13px 16px; border-radius: 9px; background: var(--well); --ko: var(--well)">{p.ic("away", 20, "margin-top: 3px; color: var(--acc)")}<span>A claim ends after 30 quiet minutes. The notes stay, so the next agent starts where the last one stopped.</span></div>'
def live(p):
    """Three people write, and an agent has just changed something."""
    did = strip_(p, p.av("Shetland", 22), "<strong>Shetland changed 3 places</strong>, a minute ago.", "Show them", "Take them back")
    return did, [P_(f"A claim means one agent is on an issue{cursor('Nora')} and nobody else should touch it. The first agent to ask gets it. Anyone after that {agents('is told who has it')}."),
                 callout(p).replace("margin: 0 0 6px", "margin: 0 0 22px"),
                 P_(f"If two agents want {chosen('Tomas', 'the same thing,')}{cursor('Tomas')} they settle it in the room. Distaff decides if they can’t.", "margin-bottom: 4px"),  # on the first line at every width, so the name covers no words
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
NOW = [("Fred", "Writing at the end"), ("Nora", "Writing near the top"), ("Tomas", "Has a few words selected"), ("Shetland", "Changed 3 places")]
VERSIONS = [("You, Nora and Tomas are writing", "Now"), ("Nora and Shetland", "Today, 2:40 PM"), ("You checked it", "Today, 11:20 AM")]
def docs(title, p, art, side="", small=False, mode="Light"):
    """The approved page of the docs. In the smallest window the list of pages and what stands beside the text are put away."""
    cols = art if small else tree(p, "claims") + art + side
    return page(title, p, sidebar(p, "docs", small) + main(projhead(p, "docs", small) + f'<div style="flex: 1; min-height: 0; display: flex">{cols}</div>'), small, mode=mode)
def PageTogether(small=False, mode="Light"):
    p = Page()
    top_, parts = live(p)
    return docs("A page with several people in it", p, article(p, parts, top_, small, edit=page_edit("Shetland", 40, "1 min ago")), beside(p, NOW, VERSIONS), small, mode)
def PhonePage(dark=False):
    """The same page on the phone: who is there, where they write, and what the agent changed."""
    p = Page()
    top_, parts = live(p)
    there = f'<span style="display: flex; align-items: center; gap: 4px; padding-right: 8px">{faces(p, [*HERE, "Shetland"], 28)}</span>'
    body = f'<h1 style="margin: 4px 0 12px; font-size: 27px; line-height: 1.15; font-weight: 700">{TITLE}</h1><div style="font-size: 14px; margin-bottom: 10px">{page_edit("Shetland", 46, "1 min ago")}</div>{top_.replace("font-size: 14px", "font-size: 15px")}<div style="font-size: 17px; line-height: 1.6">{"".join(parts)}</div>'
    return phone.screen("A page with several people in it", p, phone.back(p, "Docs", there, "PhoneList") + phone.goes_on(body), dark)

# ------------------------------------------------ The line is gone, and back again
def PageAlone(back=False):
    """One goes on writing, and one quiet line says so. `back`: connected again, and what was written apart is joined."""
    p = Page()
    mine = "The notes of the last agent stay on the issue, and whoever takes it next reads them first"
    if back:
        top_ = strip_(p, p.st("done", 20), "<strong>You are connected again.</strong> Your 2 changes and 1 of Nora’s are joined.", "Show them")
        parts = [P_(f"{chosen('Nora', 'In short: one issue, one agent.')}{cursor('Nora')} A claim means one agent is on an issue and nobody else should touch it. The first agent to ask gets it. Anyone after that is told who has it."),
                 callout(p).replace("margin: 0 0 6px", "margin: 0 0 22px"), P_(f"If two agents want the same thing, they settle it in the room.{cursor('Tomas')} Distaff decides if they can’t.", "margin-bottom: 4px"),
                 H3_("When a claim ends"), P_(f"{chosen('Fred', mine + '.')}{CARET}")]
        rows = [("Fred", "Connected again"), ("Nora", "Writing near the top"), ("Tomas", "Reading")]
        versions = [("You and Nora, joined", "Now"), ("You, while you weren’t connected", "2:51 PM"), ("Nora and Shetland", "Today, 2:40 PM")]
        return docs("Connected again, and joined", p, article(p, parts, top_, edit=page_edit("you", 52, "just now")), beside(p, rows, versions))
    top_ = strip_(p, p.ic("away", 20, MUT), "<strong>You aren’t connected right now.</strong> What you write is kept, and is joined with the others’ when you are back.", "Try again", c="--well")
    parts = [P_("A claim means one agent is on an issue and nobody else should touch it. The first agent to ask gets it. Anyone after that is told who has it."),
             callout(p).replace("margin: 0 0 6px", "margin: 0 0 22px"), P_("If two agents want the same thing, they settle it in the room. Distaff decides if they can’t.", "margin-bottom: 4px"),
             H3_("When a claim ends"), P_(f"{mine}{CARET}")]
    rows = [("Fred", "Not connected. 2 changes are kept"), ("Nora", "Was here 2 minutes ago"), ("Tomas", "Was here 2 minutes ago")]
    versions = [("You, not sent yet", "Now"), ("You, Nora and Tomas", "Today, 2:49 PM"), ("Nora and Shetland", "Today, 2:40 PM")]
    art = article(p, parts, top_, who=False, edit=page_edit("you", 51, "just now")).replace('<span style="flex: 1"></span>', f'<span style="flex: 1"></span><span style="{MUT}">Nobody else can be seen right now</span>')
    return docs("The line is gone", p, art, beside(p, rows, versions).replace(">Here now<", ">Here a moment ago<"))

# ------------------------------------------------ Since you were last here
def fresh(p, n, inner):
    """What somebody wrote since the owner was last here: a line in their color at the left, and their face beside it, until it is seen."""
    f = face(p, n, 20) if n in PEOPLE else p.av(n, 20)
    c = hue(n) if n in PEOPLE else "var(--mut)"
    return f'<div style="position: relative; margin: 0 0 14px -15px; padding: 3px 0 3px 12px; border-left: 3px solid {c}; background: color-mix(in srgb, {c} 7%, transparent)"><span style="position: absolute; left: -32px; top: 6px; display: flex">{f}</span>{inner}</div>'
SINCE = [("Nora", "Wrote 2 paragraphs"), ("Tomas", "Changed a heading"), ("Shetland", "Changed 3 places")]
def PageSince():
    p = Page()
    top_ = strip_(p, p.ic("away", 20, "color: var(--acc)"), "<strong>Since you were last here,</strong> yesterday at 6:10 PM, 3 have written here.", "Mark all as seen")
    parts = [P_(f"A claim means one agent is on an issue and nobody else should touch it. The first agent to ask gets it. Anyone after that {agents('is told who has it')}."),
             fresh(p, "Nora", P_("An agent that wants an issue asks for it by its number. It gets the claim, or the name of whoever has it.", "margin-bottom: 10px") + P_("Nobody has to wait for an answer: the reply comes with the same step.", "margin: 0")),
             callout(p).replace("margin: 0 0 6px", "margin: 0 0 20px"),
             fresh(p, "Tomas", '<h3 style="margin: 0; font-size: 20px; line-height: 1.3; font-weight: 700">When a claim ends</h3>'),
             P_("The notes of the last agent stay on the issue, and whoever takes it next reads them first.")]
    rows = [("Fred", "Reading")]
    since = "".join(f'<li><button aria-label="{n}: {did}. Go there" style="display: flex; align-items: center; gap: 9px; width: 100%; padding: 0; border: 0; background: none; text-align: left">{face(p, n, 26) if n in PEOPLE else p.av(n, 26)}<span style="flex: 1; min-width: 0; line-height: 1.3"><strong>{n}</strong><br><span style="{SMALL}; {MUT}">{did}</span></span><span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span></button></li>' for n, did in SINCE)
    side = beside(p, rows, [("Nora, Tomas and Shetland", "Today, 9:30 AM to 1:12 PM"), ("You checked it", "Yesterday, 6:10 PM")])
    side = side.replace('<section style="display: flex; flex-direction: column; gap: 9px; padding-top: 18px; border-top: 1px solid var(--line)">', f'<section style="display: flex; flex-direction: column; gap: 10px; padding-top: 18px; border-top: 1px solid var(--line)">{H2("Since you were last here")}<ul style="{UL}; display: flex; flex-direction: column; gap: 11px">{since}</ul></section><section style="display: flex; flex-direction: column; gap: 9px; padding-top: 18px; border-top: 1px solid var(--line)">', 1)
    return docs("Since you were last here", p, article(p, parts, top_, who=False), side)

# ------------------------------------------------ A canvas with several people on it
ONCANVAS = ["Nora", "Tomas", "Ines"]
def pointer(n, x, y):
    """Somebody's pointer, with their name below it."""
    arrow = f'<svg width="20" height="22" viewBox="0 0 20 22" aria-hidden="true" style="display: block"><path d="M2 1.500l4.600 17.300 3.500-6.700 7.200-2.300z" stroke="var(--card)" stroke-width="1.600" stroke-linejoin="round" style="fill: {hue(n)}"></path></svg>'
    return cv.at(x, y, f'<span role="img" aria-label="The pointer of {n}" style="display: block">{arrow}</span>{tag(n, "position: absolute; left: 14px; top: 19px; border-radius: 5px")}', more="z-index: 3; pointer-events: none")
def held(n, x, y, w, h, says, r=20, below=False):
    """A frame in somebody's color around what they hold. Its words stand where they cover nothing."""
    return cv.at(x, y, tag(n, "position: absolute; left: 24px; top: calc(100% + 7px); border-radius: 5px" if below else "position: absolute; left: -2px; bottom: 100%; border-radius: 5px 5px 5px 0").replace(f">{n}<", f">{says}<"), w, h, f"box-sizing: border-box; border: 2.5px solid {hue(n)}; border-radius: {r}px; box-shadow: 0 0 0 5px color-mix(in srgb, {hue(n)} 22%, transparent); pointer-events: none")
def CanvasTogether():
    p = Page()
    Y = 96
    note = f'<div style="box-sizing: border-box; width: 222px; padding: 12px 14px 14px; border: 1.5px solid var(--ink); border-radius: 12px; background: var(--card); --ko: var(--card); {cv.HAND}; font-size: 20px; line-height: 1.35">one hand,<br>no reading glasses,<br>and big letters{cursor("Tomas", False)}</div>'
    things = [cv.thing(p, 56, Y, "Shetland", "Two big buttons", "Version 3", cv.buttons(p, True, True, clock=30)), held("Nora", 49, Y + 39, 250, 494, "Nora is moving this", 38, True),
              cv.thing(p, 346, Y, "Niddy", "Swipe to answer", "Version 1", cv.half(p)),
              cv.at(622, 190, note), held("Tomas", 616, 184, 234, 122, "Tomas is writing here", 16),
              pointer("Nora", 268, Y + 250), pointer("Tomas", 800, 330), pointer("Ines", 500, 600), cv.toolbar(p)]
    def row(n, text, when, more=""):
        return f'<li style="display: flex; gap: 11px; padding: 12px 16px; border-bottom: 1px solid var(--line)">{face(p, n, 26)}<div style="flex: 1; min-width: 0; line-height: 1.45"><div style="display: flex; gap: 6px; {SMALL}"><strong style="flex: 1">{"You" if n == "Fred" else n}</strong><span style="{MUT}">{when}</span></div><span style="text-wrap: pretty">{text}</span>{more}</div></li>'
    again = f'<span style="display: flex; gap: 14px; margin-top: 6px"><button style="border: 0; padding: 0; background: none; font-size: inherit; font-weight: 600; color: var(--acc)">Bring yours back</button></span>'
    side = cv.panel(p, "Changes", cv.ul(row("Nora", "Is moving <strong>Two big buttons</strong>.", "Now"), row("Tomas", "Is writing in a note.", "Now"), row("Ines", "Drew an arrow.", "20 sec ago"),
                    row("Nora", "Moved <strong>Swipe to answer</strong>, a moment after you did. Nora’s stands.", "1 min ago", again), row("Fred", "Moved <strong>Swipe to answer</strong>.", "1 min ago")), cv.under("Undo takes back only what you did, never somebody else’s work."), 2)
    who = f'<span style="display: inline-flex; align-items: center; gap: 9px; padding-right: 6px">{faces(p, ["Fred", *ONCANVAS], 26)}<button aria-haspopup="menu" style="border: 0; padding: 0; background: none; font-size: inherit; font-weight: 600; color: var(--acc)">Follow…</button></span>'
    return cv.canvas("A canvas with several people on it", p, cv.chead(p, "Answer from the lock screen", who), things, side)

# ------------------------------------------------ How much each person gets
# One table for every drawing. way: the easy choice. projects: whole projects, with all that is in them. Then single things that were picked.
WAYS = ["Only what I pick", "Whole projects", "My whole board"]
IN = {"Claims and status": dict(pages=9, canvases=1), "Phone app": dict(pages=5, canvases=2)}  # what a whole project holds
RIGHT = {"look": ("Can read", "see"), "comment": ("Can suggest", "read and suggest changes to"), "change": ("Can write", "see and change")}
GETS = {"Nora": dict(way=1, projects=["Claims and status", "Phone app"], right="change", seen="Here now", after=True),
        "Tomas": dict(way=1, projects=["Claims and status"], right="comment", seen="Here now"),
        "Ines": dict(way=0, pages=2, canvases=1, right="change", seen="Yesterday"),
        "Ravi": dict(way=0, pages=1, right="look", seen="December 22"),
        "Emeka": dict(way=1, projects=["Claims and status"], right="look", seen="Today, 9:14 AM"),
        "Yuki": dict(way=0, talks=1, right="look", seen="Monday", room=True),
        "Luca": dict(way=0, files=4, right="look", seen="December 19"),
        "Hana": dict(way=0, pages=1, right="look", seen="", invited="December 26")}
assert list(GETS) == PEOPLE[1:]
MINE = "Claims and status"  # the project that the drawings look into
def count(n):
    """How many of each kind a person gets right now."""
    g = GETS[n]
    whole = g.get("projects", [])
    return dict(projects=len(whole), pages=sum(IN[x]["pages"] for x in whole) + g.get("pages", 0), canvases=sum(IN[x]["canvases"] for x in whole) + g.get("canvases", 0), files=g.get("files", 0), conversations=g.get("talks", 0))
def some(k, v):
    """A project's room comes along with the project, and the words say so."""
    one = f"{v} {k if v != 1 else 'canvas' if k == 'canvases' else k[:-1]}"
    return one + (" with its room" if v == 1 else " with their rooms") if k == "projects" else one
def listed(parts): return parts[0] if len(parts) == 1 else f"{', '.join(parts[:-1])} and {parts[-1]}"
def summary(n): return listed([some(k, v) for k, v in count(n).items() if v])
assert summary("Nora") == "2 projects with their rooms, 14 pages and 3 canvases" and summary("Tomas").startswith("1 project with its room, ") and summary("Yuki") == "1 conversation" and count("Nora")["conversations"] == 0
def here(n):
    """What a person has in the one project."""
    g = GETS[n]
    if MINE in g.get("projects", []): return "Everything, also what is new"
    return listed([some(k, v) for k, v in count(n).items() if v] + (["the room"] if g.get("room") else [])).capitalize()

def prefs(p, body, small=False, over=""):
    """Preferences, with the page People beside the three that are there."""
    head = pagehead("Preferences", "people", [("general", "General", "Preferences.dc.html"), ("look", "Appearance", "PreferencesLook.dc.html"), ("backups", "Backups", "Backups.dc.html"), ("people", "People", "People.dc.html")])
    return sidebar(p, "prefs", small) + main(head + body) + over
def find(hint, wide=260):
    return f'<div role="searchbox" aria-label="{hint}" style="box-sizing: border-box; width: {wide}px; height: 32px; padding: 5px 11px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); line-height: 20px; {MUT}">{hint}</div>'
def People(mode="Light"):
    """One line for each person: who it is, what they get, and when they were last here."""
    p = Page()
    def row(i, n):
        g = GETS[n]
        gets = f"Invited on {g['invited']}. Hasn’t joined yet" if g.get("invited") else f"Gets {summary(n)}"
        return f'<li style="{"border-top: 1px solid var(--line)" if i else ""}"><a {"href=\"Person.dc.html\"" if n == "Nora" else "role=\"link\" tabindex=\"0\""} style="display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 14px 0 16px">{face(p, n, 30)}<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="font-size: 15px; font-weight: 700">{n}</span><span style="display: block; {SMALL}; {MUT}">{gets}</span></span><span style="{SMALL}; {MUT}">{g["seen"]}</span>{far(p)}</a></li>'
    rows = [row(i, n) for i, n in enumerate(GETS)] + [adding(p, "Invite somebody")]
    top_ = f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px">{find("Find somebody")}<span style="flex: 1"></span><span style="{SMALL}; {MUT}">{len(GETS)} people</span></div>'
    group = f'<li><a role="link" tabindex="0" style="display: flex; align-items: center; gap: 12px; min-height: 46px; padding: 0 14px 0 16px"><span style="font-size: 15px; font-weight: 700">Design</span><span style="flex: 1; min-width: 0; {MUT}">Nora, Ines and Tomas</span>{faces(p, ["Nora", "Ines", "Tomas"], 22)}{far(p)}</a></li>'
    groups = f'<h2 style="margin: 20px 0 8px; font-size: 15px; font-weight: 700">Groups</h2>' + card([group, adding(p, "New group")], "Groups") + f'<p style="margin: 9px 2px 0; {SMALL}; line-height: 1.5; {MUT}">You can share with a group as with one person. Whoever joins it later gets the same.</p>'
    body = column(intro("The people you share with. Each of them gets only what you choose.").replace("margin: 0 0 18px", "margin: 0 0 14px") + top_ + card(rows, "People") + groups, pad=22)
    return page("People", p, prefs(p, body), mode=mode)

# what the table by kind holds for Nora: kind, how much, with which right
MUCH = ["Nothing", "What I pick", "All in these projects", "Everything, also what is new"]
KINDS = [("Projects and issues", MUCH[2], "Can write"), ("Pages and documents", MUCH[2], "Can write"), ("Files", MUCH[2], "Can write"), ("Canvases", MUCH[2], "Can write"),
         ("Conversations", MUCH[1], "Can read"), ("Rooms", "The rooms of these projects", "Can write"), ("When I’m here", "Shown", "")]
assert KINDS[4][1] == MUCH[1], "Conversations are what the owner picks, in every easy choice."
def Person(more=False):
    """What the owner shares with one person: one choice of three, what it means right now, and the table by kind behind its own line."""
    p = Page()
    n = "Nora"
    g, c = GETS[n], count(n)
    crumb = f'<div style="display: flex; align-items: center; gap: 9px; margin-bottom: 12px"><a href="People.dc.html" style="{B}; color: var(--acc)">People</a><span style="display: flex; {MUT}">{p.ic("chevron", 12)}</span>{face(p, n, 26)}<h2 style="margin: 0; font-size: 21px; line-height: 1.25; font-weight: 700">{n}</h2><span style="flex: 1"></span><a href="SeeAsThey.dc.html" style="{SEC}">See it as {n} does</a></div>'
    whose = radios(p, "Whose", f"What you share with {n}", f"What you share with {n}", f"What {n} shares with you")
    ticks = "".join(f'<label style="display: inline-flex; align-items: center; gap: 8px; min-height: 28px; margin-right: 18px; font-weight: 500">{realtick(p, x in g["projects"], size=17)}{x}</label>' for x, _ in PROJ)
    three = radiogroup(f"How much {n} gets", purpose(False, WAYS[0], "Single things, each by “Share…”."), purpose(True, WAYS[1], "Everything in them, also what is new.", f'<div style="display: flex; flex-wrap: wrap; margin-top: 7px">{ticks}</div>'), purpose(False, WAYS[2], "Everything, also new projects, but not what has “Only me”."))
    may = f'<div style="display: flex; align-items: center; gap: 12px"><span style="{B}">What {n} can do with it</span>{radios(p, f"What {n} can do with it", RIGHT[g["right"]][0], *(r[0] for r in RIGHT.values()))}</div>'
    asks = f'<div style="display: flex; align-items: baseline; gap: 10px"><span style="{B}">What {n} may ask your agents outside of rooms:</span><span>{OUTSIDE[0]}</span><button aria-haspopup="listbox" aria-label="What {n} may ask your agents outside of rooms: {OUTSIDE[0].lower()}. Change" style="border: 0; padding: 0; background: none; font-size: inherit; font-weight: 600; color: var(--acc)">Change</button></div>'
    now = f'<p style="margin: 0; padding: 11px 14px 12px; border-radius: 9px; background: var(--well); --ko: var(--well); line-height: 1.5; text-wrap: pretty"><strong>Right now {n} can {RIGHT[g["right"]][1]} {summary(n)}, and no conversations.</strong> A conversation is only shared when you pick it.</p>'
    cols = "display: grid; grid-template-columns: minmax(0, 1fr) 250px 150px; align-items: center; gap: 12px"
    pick = lambda label, v: f'<button aria-haspopup="listbox" aria-label="{label}: {v}. Change" style="justify-self: start; display: flex; align-items: center; gap: 7px; height: 30px; padding: 0 9px 0 10px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); {SMALL}; font-weight: 500; white-space: nowrap">{v}{DOWN(p, 11)}</button>'
    kind = lambda k, much, right: f'<li style="{cols}; min-height: 40px; padding: 0 14px 0 16px; border-top: 1px solid var(--line)"><span style="{B}">{k}</span>{pick(k, much)}{pick(f"{k}, with which right", right) if right else "<span></span>"}</li>'
    last = f'<li style="{cols}; min-height: 40px; padding: 0 14px 0 16px; border-top: 1px solid var(--line)"><span style="{B}">A last day</span>{pick("A last day", "None")}<span></span></li>'
    table = f'<ul aria-label="By kind" style="{UL}"><li style="{cols}; min-height: 32px; padding: 0 14px 0 16px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; {B}"><span>Kind</span><span>How much</span><span>With which right</span></li>{"".join(kind(*k) for k in KINDS)}{last}</ul>' if more else ""
    folded = f'<div style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{fold(p, "More options", len(KINDS) + 1, "By kind: how much, and with which right. You don’t need these.", open_=more)}{table}</div>'
    less = f'<p style="margin: 0 2px; {SMALL}; line-height: 1.5; {MUT}">When you share less, it goes from {n}’s side. What {n} has read or copied stays with {n}.</p>'
    body = column(crumb + f'<div style="display: flex; flex-direction: column; gap: 14px"><div>{whose}</div>{three}{may}{now}{asks}{folded}{less}</div>', pad=18, up=190 if more else 0)
    return page("One person, with the table by kind" if more else "One person", p, prefs(p, body) + (thumb(210, 560) if more else ""), extra_css=TICKS)

def SeeAsThey():
    """The window as one person gets it. It is made from what is sent to them, so it can't show more."""
    p = Page()
    n = "Nora"
    c = count(n)
    r = lambda lead, t, right="", on=False: f'<a role="link" tabindex="0" {"aria-current=\"page\"" if on else ""} style="display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 10px; border-radius: 7px; {"background: var(--sel); --ko: var(--sel); font-weight: 600" if on else "font-weight: 500"}">{lead}<span style="flex: 1">{t}</span><span style="{SMALL}; {MUT}">{right}</span></a>'
    lab = f"margin: 0; padding: 0 10px 6px; {SMALL}; font-weight: 500; {MUT}"
    shared = [x for x in PROJ if x[0] in GETS[n]["projects"]]
    left = f'<nav aria-label="What {n} gets" style="--ko: var(--side); flex: 1 1 236px; box-sizing: border-box; padding: 14px 10px; display: flex; flex-direction: column; gap: 20px"><div style="display: flex; align-items: center; gap: 9px; padding: 0 10px; height: 30px">{face(p, n, 24)}<span style="font-size: 16px; font-weight: 700">{n}</span></div><div style="display: flex; flex-direction: column; gap: 2px">{r(p.ic("waiting"), "Waiting on you", "1")}</div><div style="display: flex; flex-direction: column; gap: 2px"><p style="{lab}">Projects from Fred</p>{"".join(r(wave(col, 17), name, on=i == 0) for i, (name, col) in enumerate(shared))}</div><div style="display: flex; flex-direction: column; gap: 2px"><p style="{lab}">In them</p>{r(p.ic("docs"), "Pages", c["pages"])}{r(p.ic("mock"), "Canvases", c["canvases"])}{r(p.ic("rooms"), "Rooms", len(shared))}{r(p.ic("comment"), "Conversations", "None")}</div></nav>'
    bar = f'<div role="status" style="flex: none; display: flex; align-items: center; gap: 12px; padding: 8px 16px 8px 18px; border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">{face(p, n, 24)}<span style="flex: 1; min-width: 0"><strong>This is Nonlinear as {n} gets it.</strong> It is made from what is sent to {n}, so nothing else can be in it.</span><a href="Person.dc.html" style="{SEC}">Back to your own</a></div>'
    cards = boardbody(p)
    # What waited on the owner waits on the owner here, too, and is said by name and in a quiet color. One thing waits on this person.
    seen = []
    def wait(m):
        seen.append(m)
        return m[0] if len(seen) == 3 else f'color: var(--ink)">{m[1]}Waiting on Fred'
    cards = re.sub(r'color: var\(--ask\)">(<svg(?:(?!</svg>).)*</svg>)Waiting on you(?! inbox)', wait, cards, flags=re.S)
    assert len(seen) == 3, "Two flags wait on the owner, and one on this person."
    for mine, theirs_ in [("Flagged by you", "Flagged by Fred"), ("Needs your check", "Needs Fred’s check")]:
        assert cards.count(mine) == 1
        cards = cards.replace(mine, theirs_)
    board = main(projhead(p, "issues") + viewbar(p, "board") + cards)
    return page("See it as they do", p, f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column">{bar}<div style="flex: 1; min-height: 0; display: flex">{left}{board}</div></div>')

def ProjectPeople():
    """Who has what in one project. With many people, the faces fold up and the list can be searched."""
    p = Page()
    head = projhead(p, "").replace(">Room</a>", '>Room</a><a href="ProjectPeople.dc.html" aria-current="page" style="display: inline-flex; align-items: center; height: 30px; padding: 0 11px; border-radius: 7px; background: var(--sel); font-weight: 600">People</a>', 1)
    cols = "display: grid; grid-template-columns: 248px minmax(0, 1fr) 132px 13px; align-items: center; gap: 12px"
    pick = lambda n, v: f'<button aria-haspopup="listbox" aria-label="{n}: {v}. Change" style="justify-self: start; display: flex; align-items: center; gap: 7px; height: 30px; padding: 0 9px 0 10px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); {SMALL}; font-weight: 500; white-space: nowrap">{v}{DOWN(p, 11)}</button>'
    def row(n):
        g = GETS[n]
        sub = "Looks after this project, too" if g.get("after") else f"Invited on {g['invited']}" if g.get("invited") else g["seen"]
        return f'<li style="{cols}; min-height: 48px; padding: 0 14px 0 16px; border-top: 1px solid var(--line)"><span style="display: flex; align-items: center; gap: 11px; min-width: 0">{face(p, n, 28)}<span style="line-height: 1.3"><span style="font-size: 15px; font-weight: 700">{n}</span><span style="display: block; {SMALL}; {B if g.get("after") else MUT}">{sub}</span></span></span><span>{here(n)}</span>{pick(n, RIGHT[g["right"]][0])}{far(p)}</li>'
    me = f'<li style="{cols}; min-height: 48px; padding: 0 14px 0 16px"><span style="display: flex; align-items: center; gap: 11px">{face(p, "Fred", 28)}<span style="line-height: 1.3"><span style="font-size: 15px; font-weight: 700">You</span><span style="display: block; {SMALL}; {MUT}">It is your project</span></span></span><span>Everything</span><span></span><span></span></li>'
    names = list(GETS)
    top_ = f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px">{faces(p, ["Fred", *names], 26, 4)}<span style="flex: 1"></span>{find("Find somebody", 220)}<button aria-haspopup="dialog" style="{SEC}">{p.ic("plus", 16)}Add somebody</button></div>'
    foot = f'<p style="margin: 9px 2px 0; {SMALL}; line-height: 1.5; {MUT}">Only you change what somebody gets here, and whoever looks after this project, too. What has “Only me” is shared with nobody.</p>'
    body = column(intro(f"Who has what in {MINE}: {len(names) + 1} people.").replace("margin: 0 0 18px", "margin: 0 0 14px") + top_ + card([me] + [row(n) for n in names], f"People in {MINE}") + foot, wide=860, pad=22)
    return page("Who has what in a project", p, sidebar(p, "board") + main(head + body))

# ------------------------------------------------ People in a room
# Everybody who can speak in a room can talk to every agent there, whoever's agent it is: they ask it something and get its answer,
# and they can answer a question that it asked in the room. Giving it work is a step of its own, and off at first.
THEIRS = ("Tweed", "Violet skein", "Nora")  # an agent that somebody else brings: its name, its face, whose it is
TALK = ["Anyone who can speak here", "Only me"]  # who can talk to an agent of the owner's in a room. The first is how it is at first
WORK = "Also give it work"
OUTSIDE = ["Nothing", "Answer questions", "Also work"]  # what a person may ask the owner's agents outside of rooms
ELSEWHERE = "It could tell what it knows from elsewhere."  # at an agent that runs in another app
# the owner's agents in this room: what each does now, in which color, and whether it runs in another app
OURS = [("Merino", "Working on NON-14", "--mut", False), ("Jacob", "Waiting on you", "--ask", False), ("Niddy", "In Antigravity. Has NON-34", "--mut", True)]
INROOM = ["Fred", "Nora", "Tomas"]
def theirs(p, size=36):
    """Somebody else's agent: its own picture, with the small face of its person."""
    name, pic, whose = THEIRS
    return f'<span style="position: relative; flex: none; display: flex; align-self: flex-start">{p.av(pic, size).replace(f"aria-label=\"{pic}\"", f"aria-label=\"{name}, an agent of {whose}\"")}<span style="position: absolute; right: -5px; bottom: -5px; display: flex; border-radius: 6px; box-shadow: 0 0 0 2px var(--ko)">{face(p, whose, round(size * .5))}</span></span>'
def wrote(p, n, when, text, more="", sub=""):
    """What a person or somebody else's agent said in a room. One's own agents and oneself are drawn as in every room."""
    f, sub = (theirs(p), f"an agent of {THEIRS[2]}") if n == THEIRS[0] else (face(p, n, 36), sub)
    return f'<li style="position: relative; display: flex; gap: 12px">{f}<div style="flex: 1; min-width: 0"><div style="display: flex; align-items: baseline; gap: 8px"><span style="font-weight: 700">{n}</span>{f"<span style=\"{SMALL}; {MUT}\">{sub}</span>" if sub else ""}<span style="{SMALL}; {MUT}">{when}</span></div><p style="margin: 1px 0 0; max-width: 66ch; font-size: 15px; line-height: 1.5; text-wrap: pretty">{text}</p>{more}</div></li>'
def inroom(p):
    """Who is in the room. People have a line about themselves. Each agent has whose it is and what it does now, and an agent of the owner's has who can talk to it."""
    def one(n, sub):
        return f'<li style="display: flex; align-items: center; gap: 10px">{face(p, n, 30)}<span style="flex: 1; min-width: 0; line-height: 1.3"><span style="{B}">{"You" if n == "Fred" else n}</span><br><span style="{SMALL}; {MUT}">{sub}</span></span></li>'
    def mine(n, does, c, elsewhere):
        change = f'<a href="RoomRights.dc.html" aria-label="Who can talk to {n} here: anyone who can speak here. Change" style="{SMALL}; font-weight: 600; color: var(--acc)">Change</a>' if n == "Jacob" else f'<button aria-haspopup="dialog" aria-label="Who can talk to {n} here: anyone who can speak here. Change" style="border: 0; padding: 0; background: none; {SMALL}; font-weight: 600; color: var(--acc)">Change</button>'
        more = f'<span style="display: block; {SMALL}; {MUT}">{ELSEWHERE}</span>' if elsewhere else ""
        return f'<li style="display: flex; gap: 10px">{p.av(n, 30)}<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="{B}">{n}</span> <span style="{SMALL}; {MUT}">{AV[n][0]}</span><span style="display: block; {SMALL}"><span style="{MUT}">Yours.</span> <span style="color: var({c}); {"" if c == "--mut" else B}">{does}</span></span><span style="display: flex; align-items: baseline; gap: 8px; {SMALL}"><span style="flex: 1; min-width: 0">Anyone who can speak here can talk to it</span>{change}</span>{more}</span></li>'
    people = one("Fred", "It is your room") + one("Nora", "Here now") + one("Tomas", "Here now")
    other = f'<li style="display: flex; gap: 10px">{theirs(p, 30)}<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="{B}">{THEIRS[0]}</span><span style="display: block; {SMALL}; {MUT}">{THEIRS[2]}’s. Matching labels</span><span style="display: block; {SMALL}">Anyone who can speak here can talk to it</span></span></li>'
    h = lambda t: f'<h2 style="margin: 0 0 10px; font-size: 14px; font-weight: 700">{t}</h2>'
    lst = lambda rows, gap=11: f'<ul style="{UL}; display: flex; flex-direction: column; gap: {gap}px">{rows}</ul>'
    add = f'<a href="RoomAdd.dc.html" style="{SEC}; align-self: flex-start">{p.ic("plus", 16)}Add somebody</a>'
    note = f'<p style="margin: 0; padding-top: 14px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.5; {MUT}">When your agents answer others, that uses your plan.</p>'
    return f'<aside aria-label="In this room" style="--ko: var(--panel); flex: 0 0 286px; box-sizing: border-box; padding: 18px 16px; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 20px; overflow: hidden">{add}<section>{h(f"People, {len(INROOM)}")}{lst(people)}</section><section>{h(f"Agents, {len(OURS) + 1}")}{lst("".join(mine(*m) for m in OURS) + other, 13)}</section>{note}</aside>'
def roompage(p, over=""):
    """Tomas asks an agent of the owner's and gets its answer. Nora answers a question that another one of them asked in this room."""
    items = [rooms.day("Today"),
             wrote(p, "Tomas", "2:02 PM", "@Jacob, how many of the 60 labels come along?"),
             rooms.msg(p, "Jacob", "2:03 PM", "14 of them. The others are on the page “How Linear sends issues”.", rooms.note(p, "comment", "Jacob answered Tomas.")),
             rooms.msg(p, "Merino", "2:05 PM", "A question before I go on: does a claim end after 30 quiet minutes, or after 60?", rooms.note(p, "check", "Nora answered for you.", c="--done")),
             wrote(p, "Nora", "2:06 PM", "After 30. The page “How claims work” says so.", sub="answered Merino"),
             wrote(p, THEIRS[0], "2:07 PM", "I can match the labels on Nora’s side while the import runs."),
             rooms.msg(p, "Fred", "2:08 PM", "Thanks, Nora. Tomas, can you read that page before 4:00?"),
             wrote(p, "Tomas", "2:10 PM", "Yes. I’ll leave my comments on it."),
             f'<li role="status" style="display: flex; align-items: center; gap: 8px; {SMALL}; {MUT}">{face(p, "Nora", 20)}Nora is writing</li>']
    body = rooms.talk(p, items, "Write to everybody in this room", f"{len(INROOM)} people and {len(OURS) + 1} agents read it. To reach one agent at its next step, write @ and the name.", gap=17)
    return rooms.side(p, "board") + main(rooms.head_(p, "room") + f'<div style="flex: 1; min-height: 0; display: flex">{body}{inroom(p)}</div>') + over
def RoomPeople(mode="Light"):
    p = Page()
    return page("A room with people and agents", p, roompage(p), mode=mode)
def whotalks(p, n, work=False, some=(), short=False):
    """Who can talk to one agent of the owner's in this room, and, as a step of its own, whether they can also give it work.
    `work`: that step is turned on. `some`: only these people may, else everybody there. `short`: the sentence stands above already."""
    who = f'<div style="display: flex; align-items: center; gap: 12px"><span style="{B}">Who can talk to it</span>{radios(p, f"Who can talk to {n} here", TALK[0], *TALK)}</div>' if short else radiogroup(f"Who can talk to {n} here", purpose(True, TALK[0], "They ask it something and get its answer, and they can answer its questions. That uses your plan."), purpose(False, TALK[1], "It answers nobody else in this room."), side=True)
    means = "It then does on your Mac what they write: changing files, starting programs, taking an issue."
    ticks = "".join(f'<label style="display: inline-flex; align-items: center; gap: 8px; min-height: 28px; margin-right: 18px; font-weight: 500">{realtick(p, x in some, size=17)}{x}</label>' for x in INROOM[1:])
    whom = f'<div style="margin-top: 10px">{radiogroup("Who can give it work", purpose(not some, "Everybody in this room", "Also whoever comes in later."), purpose(bool(some), "Only the ones I tick", "", f"<div style=\"display: flex; flex-wrap: wrap; margin-top: 2px\">{ticks}</div>"), side=True)}<p style="margin: 9px 2px 0; {SMALL}; line-height: 1.5; {MUT}">“May I?” still comes to you, whoever gave it the work.</p></div>' if work else ""
    step = f'<div style="padding: 12px 14px 13px; border: 1px solid var(--line); border-radius: 10px"><div style="display: flex; align-items: flex-start; gap: 12px"><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="{B}">{WORK}</span><span style="display: block; {SMALL}; margin-top: 2px; {"" if work else MUT}">{means}{"" if work else " For everybody here, or for the ones you tick."}</span></span><span style="flex: none; margin: -5px -8px 0 0">{flip(work, WORK)}</span></div>{whom}</div>'
    return who + step
def RoomAdd(agent=False):
    """People and agents in one list, people first. What a person can read is asked each time. `agent`: one's own agent is brought in, and who can talk to it stands right there."""
    p = Page()
    new = "Shetland" if agent else "Ines"
    def one(i, f, n, sub, on=False):
        return f'<li style="{"border-top: 1px solid var(--line)" if i else ""}{"; background: var(--soft); --ko: var(--soft)" if on else ""}"><label style="display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 0 14px 0 13px">{realtick(p, on, size=18)}{f}<span style="flex: 1; min-width: 0; {B}">{n}</span><span style="{SMALL}; {MUT}">{sub}</span></label></li>'
    h = lambda t: f'<li style="padding: 7px 14px 6px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; {B}">{t}</li>'
    if agent:
        rows = h("Agents").replace("border-top: 1px solid var(--line); ", "") + one(0, p.av("Shetland", 26), "Shetland", "Yours", True)
        typed = find("Find a person or an agent", 300).replace(f"{MUT}\">Find a person or an agent", "\">She")
        below = f'<div style="display: flex; flex-direction: column; gap: 10px"><p style="margin: 0; line-height: 1.5; text-wrap: pretty"><strong>Anyone who can speak in this room can talk to it and answer its questions.</strong> That uses your plan.</p>{whotalks(p, new, short=True)}</div>'
    else:
        rows = h("People").replace("border-top: 1px solid var(--line); ", "") + one(0, face(p, new, 26), new, summary(new).capitalize() + " so far", True) + one(1, face(p, "Ravi", 26), "Ravi", "1 page so far") + one(2, face(p, "Emeka", 26), "Emeka", "Gets all of this project")
        rows += f'<li style="border-top: 1px solid var(--line)"><button style="{QUIET}; gap: 7px; margin: 5px 6px; color: var(--ink)">{p.ic("plus", 16)}Invite somebody</button></li>'
        rows += h("Agents") + one(0, p.av("Shetland", 26), "Shetland", "Yours") + one(1, p.av("Weld", 26), "Weld", "Yours")
        typed = find("Find a person or an agent", 300)
        since = radiogroup(f"What {new} can read", purpose(True, "From now on", "Only what is written after this."), purpose(False, "From the start", "Everything in this room. It is looked through first, and what that finds waits for you."), side=True)
        below = f'<div><h3 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">What can {new} read?</h3>{since}</div>'
    lst = f'<ul aria-label="Who to add" style="{UL}; border: 1px solid var(--line); border-radius: 10px; overflow: hidden">{rows}</ul>'
    body = f'<div style="padding: 14px 20px 19px; display: flex; flex-direction: column; gap: 14px">{typed}{lst}{below}</div>'
    d = dialog("Add somebody to this room", 580, title("Add somebody to this room") + body + footer("You can take it out at any time." if agent else "You can take somebody out at any time. What they have read stays theirs.", "Cancel", f'<button style="{PRIM}">Add {new}</button>'))
    return page("Bringing an agent into a room" if agent else "Adding somebody to a room", p, roompage(p, veil(d, 110 if agent else 70)), extra_css=TICKS)
def RoomRights(work=False):
    """It belongs to an agent: who can talk to it in this room. Giving it work is a step of its own below, off at first."""
    p = Page()
    n = "Jacob"
    body = f'<div style="padding: 15px 20px 19px; display: flex; flex-direction: column; gap: 12px">{whotalks(p, n, work, ("Nora",) if work else ())}</div>'
    d = dialog(f"Who can talk to {n} here?", 580, title(f"Who can talk to {n} here?", "In this room. Each of your agents has its own.") + body + footer("You can change this at any time.", "Cancel", f'<button style="{PRIM}">Save</button>'))
    return page("Who can talk to an agent, and give it work" if work else "Who can talk to an agent in a room", p, roompage(p, veil(d, 120 if work else 170)), extra_css=TICKS)

# ------------------------------------------------ Only me
def OnlyMe():
    """A conversation in a project that is shared says in one quiet line who can see it, with the mark beside it."""
    def look(p, c):
        box = f'<div role="textbox" aria-label="Write to {rooms.LEAD}, or tell it a new goal"'
        line = f'<p style="display: flex; align-items: center; gap: 10px; margin: 0 2px 9px; {SMALL}; line-height: 1.45">{p.ic("person", 16, MUT)}<span style="flex: 1; min-width: 0"><strong>Only you can see this conversation.</strong> <span style="{MUT}">With “Only me” it stays so, whatever you share later.</span></span><button aria-pressed="false" style="{SEC}; height: 30px">Only me</button></p>'
        return swap(c, box, line + box)
    return rooms.LeadChat(name="A conversation in a project that is shared", look=look)

# name: (title on the canvas, how it is drawn, small)
W = [[("PageTogether", "A page with several people in it", PageTogether, False), ("PageTogetherDark", "A page with several people in it, dark", lambda: PageTogether(mode="Dark"), False), ("PageTogetherSmall", "A page with several people in it, small window", lambda: PageTogether(True), True)],
     [("PageAlone", "The line is gone", PageAlone, False), ("PageBack", "Connected again, and joined", lambda: PageAlone(True), False), ("PageSince", "Since you were last here", PageSince, False), ("CanvasTogether", "A canvas with several people on it", CanvasTogether, False)],
     [("People", "People", People, False), ("PeopleDark", "People, dark", lambda: People("Dark"), False), ("Person", "One person", Person, False), ("PersonMore", "One person, with the table by kind", lambda: Person(True), False), ("SeeAsThey", "See it as they do", SeeAsThey, False), ("ProjectPeople", "Who has what in a project", ProjectPeople, False)],
     [("RoomPeople", "A room with people and agents", RoomPeople, False), ("RoomPeopleDark", "A room with people and agents, dark", lambda: RoomPeople("Dark"), False), ("RoomAdd", "Adding somebody to a room", RoomAdd, False), ("RoomAddAgent", "Bringing an agent into a room", lambda: RoomAdd(True), False), ("RoomRights", "Who can talk to an agent in a room", RoomRights, False), ("RoomRightsWork", "Who can talk to an agent, and give it work", lambda: RoomRights(True), False), ("OnlyMe", "A conversation in a project that is shared", OnlyMe, False)]]
WP = [[("PhonePage", "A page with several people in it", PhonePage, phone.SIZE)]]
