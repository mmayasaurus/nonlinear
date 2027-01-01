"""Profiles: who somebody is, and what an agent does. One's own profile, the page of a person and of an agent as somebody else gets it,
the small card at a face, the same on the phone, the list of everybody, and one list of who can see what."""
import re
from kit import *
import phone
import together
import tools  # its texts for the little i are numbered before the ones of this file
from accounts import QUIET
from chats import SMALL, UL
from daily import DOWN, page
from routing import B, INFO, card, column, far, fold, info, intro, radios, told
from screens import MUT
from together import HUES, PEOPLE, THEIRS, face, find, roompage, theirs

INFO.update({  # only added at the end, because each one is numbered by its place
 "Username": "Others write @ and this name to reach you. You can change it, and what was written with the old one goes along. It proves nothing about who you are.",
 "Who can see this": "Each part of your profile has its own. At first others see your name, your username and your picture. Everything else is “Only me” until you turn it on.",
 "Not checked": "Nobody has confirmed that this address belongs to this person. It is what they typed.",
 "Counts what you can see": "A number on somebody’s profile counts only the things that you can open yourself. So it tells you nothing about what is hidden from you.",
 "Take it from GitHub": "Takes your picture, name, text and links from your own public page there, once. You tick what comes along before anything is saved.",
})

# ------------------------------------------------ People, now with a picture
# A person can have a photo, one of the drawn faces, or the first letter. So the picture alone no longer says who is a person:
# an agent always has its model after its name, and outside one's own crew it has the small face of its person on the corner. A person never has either.
# The photos are drawn here and are of nobody: background, skin, hair, and how the hair is worn.
PHOTO = {"Nora": ("#E9D8C8", "#C98E6B", "#3A2A22", "long"), "Tomas": ("#CFDDE2", "#E2B594", "#7A5B3A", "short"), "Emeka": ("#DAD3C2", "#6B4630", "#1D1714", "short"),
         "Yuki": ("#E4D6E2", "#E8C3A0", "#17141A", "bob"), "Aiko": ("#D6E0D0", "#EBC7A6", "#231B18", "long"), "Mateo": ("#E2D9CC", "#B9805A", "#2B211B", "short"),
         "Greta": ("#D5DCE6", "#F0CDB4", "#C9A268", "bob"), "Imani": ("#E6DACB", "#7A5238", "#17110E", "bun"), "Jonas": ("#D9E1DC", "#E5BD9E", "#9A6A3C", "short")}
def photo(n, size, say=""):
    ground, skin, hair, wears = PHOTO[n]
    behind = {"long": f'<path d="M7.6 30V14.4C7.6 8.9 11.3 5 16 5s8.400 3.900 8.400 9.400V30z" fill="{hair}"></path>', "bob": f'<path d="M7.900 20.500v-6.300C7.900 8.800 11.400 5 16 5s8.100 3.800 8.100 9.200v6.300z" fill="{hair}"></path>',
              "bun": f'<circle cx="16" cy="4.600" r="3.300" fill="{hair}"></circle>', "short": ""}[wears]
    top = f'<path d="M9.500 13.600c0-4.700 2.800-7.600 6.500-7.600s6.500 2.900 6.500 7.600c-1.500-2.300-3.600-3.700-6.500-3.700s-5 1.400-6.500 3.700z" fill="{hair}"></path>'
    return f'<svg width="{size}" height="{size}" viewBox="0 0 32 32" role="img" aria-label="{say or n}" style="flex: none; border-radius: {round(size * .3)}px; background: {ground}"><clipPath id="ph-{n}-{size}"><rect width="32" height="32" rx="9.600"></rect></clipPath><g clip-path="url(#ph-{n}-{size})">{behind}<path d="M3.500 34c0-6.600 5.600-10.600 12.500-10.600S28.500 27.400 28.500 34z" fill="{hue_of(n)}"></path><rect x="13.300" y="17.500" width="5.400" height="7.400" rx="2.400" fill="{skin}"></rect><circle cx="16" cy="13.600" r="6.400" fill="{skin}"></circle>{top}</g></svg>'

# Everybody in one organization: name, what they do, their team, and what one can ask them about. The first nine are the people of the other drawings.
EVERYBODY = [("Fred", "Looks after Nonlinear", "Core", "claims, the board"), ("Nora", "Designs the phone app", "Design", "lock screen, small screens"), ("Tomas", "Writes the guides", "Docs", "plain words, the wiki"),
             ("Ines", "Draws icons and marks", "Design", "icons, color"), ("Ravi", "Reviews pull requests", "Core", "Rust, tests"), ("Emeka", "Runs the move from Linear", "Core", "imports, labels"),
             ("Yuki", "Talks with the first users", "Support", "what people ask for"), ("Luca", "Keeps the builds green", "Core", "CI, signing"), ("Hana", "Starts in January", "Design", ""),
             ("Aiko", "Tests on real phones", "Support", "iPhone, VoiceOver"), ("Bruno", "Keeps the copies safe", "Core", "Cloudflare, backups"), ("Carmen", "Writes what is new", "Docs", "release notes"),
             ("Dawit", "Builds the canvas", "Core", "drawing, undo"), ("Elif", "Plans the quarters", "Planning", "roadmaps, dates"), ("Farid", "Checks the money", "Planning", "plans, keys, limits"),
             ("Greta", "Designs the settings", "Design", "easy first"), ("Hugo", "Builds the phone app", "Core", "Swift, push"), ("Imani", "Leads support", "Support", "refunds, tone"),
             ("Jonas", "Translates the app", "Docs", "German, plurals"), ("Kiri", "Looks after GitHub", "Core", "pull requests, Actions"), ("Lena", "Researches other trackers", "Planning", "Linear, Jira"),
             ("Mateo", "Builds chats", "Core", "models, streaming"), ("Noor", "Reviews for accessibility", "Design", "contrast, keyboard"), ("Oskar", "Writes the security notes", "Core", "keys, sharing"),
             ("Priya", "Runs the beta", "Support", "invites, feedback")]
EVERYBODY_NAMES = [e[0] for e in EVERYBODY]
def hue_of(n):
    """The first nine keep the color that they have in the other drawings. The others get one so that no two letters on a color look the same."""
    i = EVERYBODY_NAMES.index(n)
    return HUES[(i - 1) % len(HUES)] if i < len(PEOPLE) else HUES[(i * 3 + 1) % len(HUES)]
assert len(EVERYBODY) == 25 and len(set(EVERYBODY_NAMES)) == 25 and EVERYBODY_NAMES[:len(PEOPLE)] == PEOPLE, "The list begins with the people of the other drawings."
def tile(n, size):
    """The first letter on a color, for somebody who isn't among the first nine."""
    c = f"color-mix(in srgb, {hue_of(n)} 58%, var(--ink))"
    return f'<svg width="{size}" height="{size}" viewBox="0 0 32 32" role="img" aria-label="{n}" style="flex: none; border-radius: {round(size * .3)}px; background: {c}"><text x="16" y="21.500" text-anchor="middle" font-size="16" font-weight="700" font-family="inherit" style="fill: var(--card)">{n[0]}</text></svg>'
def pic(p, n, size=30, say=""):
    """Somebody's picture: their photo if they have one, else their first letter."""
    if n in PHOTO: return photo(n, size, say)
    return face(p, n, size, say) if n in PEOPLE else tile(n, size)
assert len({(n[0], hue_of(n)) for n in EVERYBODY_NAMES if n not in PHOTO and n != "Fred"}) == len([n for n in EVERYBODY_NAMES if n not in PHOTO and n != "Fred"]), "Two people would have the same letter on the same color."
def soft(n, share=9):
    """A quiet ground in somebody's color, behind their picture."""
    return f"color-mix(in srgb, {'var(--acc)' if n == 'Fred' else hue_of(n)} {share}%, var(--panel))"

# ------------------------------------------------ Who can see this
WHO = ["Only me", "People I pick", "Everybody I share with", "Everybody in the organization"]
SHARED = 8  # how many people the owner shares with
def sees(p, thing, who, n=""):
    """The same small choice at each thing. It names the people and their number, so nobody has to open it to know."""
    count = f'<span style="{MUT}; font-weight: 400">{n}</span>' if n else ""
    return f'<button aria-haspopup="listbox" aria-label="Who can see {thing}: {who}{", " + n if n else ""}. Change" style="flex: none; display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 9px 0 10px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); --ko: var(--card); {SMALL}; font-weight: 500; white-space: nowrap">{p.ic("person" if who == WHO[0] else "crew", 15, MUT)}{who}{count}{DOWN(p, 11)}</button>'

TABS = [("you", "You", "ProfileMine.dc.html"), ("general", "General", "Preferences.dc.html"), ("look", "Appearance", "PreferencesLook.dc.html"), ("backups", "Backups", "Backups.dc.html"),
        ("places", "Places", "Places.dc.html"), ("people", "People", "People.dc.html"), ("sees", "Who can see what", "WhoSeesWhat.dc.html")]
def prefs(p, on, body, right=""):
    """Preferences, with "You" in front, "Places" after the backups, and "Who can see what" at the end."""
    return sidebar(p, "prefs") + main(pagehead("Preferences", on, TABS, right) + body)

# ------------------------------------------------ One's own profile
STATUS = ("Heads down", "until 5:00 PM your time")  # "your time" only where the two are in different time zones
def write(value, wide="100%", high=36, label=""):
    return f'<div role="textbox" aria-label="{label}" style="box-sizing: border-box; width: {wide}; max-width: 100%; min-height: {high}px; padding: 7px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card); line-height: 20px; text-wrap: pretty">{value}</div>'
def ProfileMine():
    """Four things in sight: picture, name, username, a sentence. Then what others see, each part with who can see it, because that is a right. The rest is folded."""
    p = Page()
    lab = lambda t, more="": f'<span style="display: flex; align-items: center; gap: 1px; margin-bottom: 5px; {B}">{t}{more}</span>'
    picture = f'<div style="flex: none; display: flex; flex-direction: column; align-items: center; gap: 9px">{p.av("Fred", 104)}<button aria-haspopup="menu" style="{SEC}; height: 30px; padding: 0 10px">Change…</button></div>'
    fields = f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 13px"><div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px"><div>{lab("Name")}{write("Fred", label="Name")}</div><div>{lab("Username", info("Username"))}{write(f"<span style=\"{MUT}\">@</span>fred", label="Username")}</div></div><div>{lab("About you")}{write("I look after Nonlinear. Ask me about claims, and about why the board looks the way it does.", high=56, label="About you")}</div></div>'
    top = f'<div style="display: flex; gap: 26px">{picture}{fields}</div>'
    line = lambda i, what, shown, who, n="": f'<li style="display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 0 12px 0 16px; {"border-top: 1px solid var(--line)" if i else ""}"><span style="flex: 1; min-width: 0; line-height: 1.35"><span style="{B}">{what}</span>{f"<span style=\"display: block; {SMALL}; {MUT}\">{shown}</span>" if shown else ""}</span>{sees(p, what.lower(), who, n)}</li>'
    all_ = f"{SHARED} people"
    parts = [line(0, "Picture, name and username", "", WHO[2], all_), line(1, "About you", "", WHO[2], all_), line(2, "E-mail", "fred@example.com", WHO[0]),
             line(3, "What you work on now, and your agents", "", WHO[1], "Nora and Tomas"), line(4, "Recent pull requests and repositories", "3 pull requests, 2 repositories", WHO[2], all_),
             line(5, "Numbers from Usage and stats", "3 of 9 shown: issues finished, the year in squares, checks passed", WHO[2], all_), line(6, "Pinned", "A page and a canvas", WHO[2], all_)]
    head = f'<div style="display: flex; align-items: center; gap: 10px; margin: 24px 0 9px"><h2 style="display: flex; align-items: center; gap: 1px; margin: 0; font-size: 15px; font-weight: 700">What others see{info("Who can see this")}</h2><span style="flex: 1"></span><button style="{SEC}; height: 30px; padding: 0 10px">Take it from GitHub…</button><a href="ProfileSeen.dc.html" style="{SEC}; height: 30px; padding: 0 10px">See it as others do</a></div>'
    seen = f'<ul aria-label="What others see" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{"".join(parts)}</ul>'
    folded = f'<div style="margin-top: 10px">{fold(p, "More options", 7, "What you do, a status, pronouns, time zone, usual hours, links, “Ask me about”. You don’t need these.", pad=2)}</div>'
    return page("Your own profile", p, prefs(p, "you", column(top + head + seen + folded, pad=24), f'<span role="status" style="display: flex; align-items: center; gap: 7px; {SMALL}; {MUT}">{p.ic("check", 15)}Everything is saved</span>'))

# ------------------------------------------------ The page of a person, and of an agent
# Built from a table of parts. A part that isn't there, or that the one who looks may not open, is not in the table: so it leaves no title, no gap and no number.
def squares(seed):
    """The year in squares: one for each week and day, darker where more was finished."""
    def lvl(w, d): return ((w * 7 + d) * 37 + seed * 11 + (w * d) % 5 * 3) % 9
    cell = lambda w, d: f'<span style="width: 9px; height: 9px; border-radius: 2px; background: {["var(--well)", "var(--well)", "color-mix(in srgb, var(--acc) 22%, var(--panel))", "color-mix(in srgb, var(--acc) 22%, var(--panel))", "color-mix(in srgb, var(--acc) 22%, var(--panel))", "color-mix(in srgb, var(--acc) 48%, var(--panel))", "color-mix(in srgb, var(--acc) 48%, var(--panel))", "var(--acc)", "var(--well)"][lvl(w, d)] if d < 5 else "var(--well)"}"></span>'
    return f'<span role="img" aria-label="The year in squares: more work is darker" style="display: grid; grid-template-rows: repeat(7, 9px); grid-auto-flow: column; gap: 2px">{"".join(cell(w, d) for w in range(26) for d in range(7))}</span>'
def section(t, inner, more=""): return f'<section><h2 style="display: flex; align-items: center; gap: 1px; margin: 0 0 8px; font-size: 14px; font-weight: 700">{t}{more}</h2>{inner}</section>'
def rows(items): return f'<ul style="{UL}; display: flex; flex-direction: column; gap: 7px">{"".join(f"<li style=\"display: flex; align-items: center; gap: 9px; line-height: 1.35\">{lead}<span style=\"flex: 1; min-width: 0\">{t}</span>{f"<span style=\"flex: none; {SMALL}; {MUT}\">{end}</span>" if end else ""}</li>" for lead, t, end in items)}</ul>'
def tiles(items): return f'<ul style="{UL}; display: flex; flex-wrap: wrap; gap: 9px">{"".join(f"<li style=\"box-sizing: border-box; padding: 11px 14px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); line-height: 1.3\">{f"<span style=\"display: block; font-size: 22px; font-weight: 700\">{n}</span>" if n else ""}{inner}<span style=\"display: block; {SMALL}; {MUT}; margin-top: {5 if not n else 0}px\">{t}</span></li>" for n, inner, t in items)}</ul>'
def profile(p, d, narrow=False):
    """`d`: the parts that are there for the one who looks. `narrow`: one column, as on the phone."""
    n, agent = d["name"], d.get("agent")
    big = 72 if narrow else 96
    picture = (theirs_big(p, n, d["whose"], big) if agent else pic(p, n, big))
    status = f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 9px; border-radius: 12px; background: var(--card); --ko: var(--card); box-shadow: 0 0 0 1px var(--line); {SMALL}; font-weight: 600">{p.ic("moon", 14)}{d["status"][0]}<span style="font-weight: 400; {MUT}">{d["status"][1]}</span></span>' if d.get("status") else ""
    name = f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 11px"><h1 style="margin: 0; font-size: {24 if narrow else 27}px; line-height: 1.15; font-weight: 700">{n}</h1>{f"<span style=\"font-size: 15px; {MUT}\">{d["username"]}</span>" if d.get("username") else ""}{status}</div>'
    does = f'<p style="margin: 3px 0 0; font-size: 15px; font-weight: 500">{d["does"]}</p>' if d.get("does") else ""
    about = f'<p style="margin: 9px 0 0; max-width: 58ch; font-size: 15px; line-height: 1.5; text-wrap: pretty">{d["about"]}</p>' if d.get("about") else ""
    small_ = [f'<span style="display: inline-flex; align-items: center; gap: 6px">{p.ic(ic, 15, MUT)}{t}</span>' for ic, t in d.get("facts", [])]
    facts = f'<p style="margin: 10px 0 0; display: flex; flex-wrap: wrap; gap: 5px 18px; {SMALL}">{"".join(small_)}</p>' if small_ else ""
    acts = "".join(f'<button style="{PRIM if i == 0 else SEC}">{t}</button>' for i, t in enumerate(d.get("acts", [])))
    acts = f'<div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px">{acts}</div>' if acts else ""
    band = f'<div style="display: flex; gap: {16 if narrow else 22}px; padding: {"18px 20px 20px" if narrow else "26px 32px 26px"}; background: {soft(d["whose"] if agent else n)}; --ko: {soft(d["whose"] if agent else n)}">{picture}<div style="flex: 1; min-width: 0">{name}{does}{about}{facts}{acts}</div></div>'
    left = [section(t, inner, more) for t, inner, more in d.get("left", [])]
    right = [section(t, inner, more) for t, inner, more in d.get("right", [])]
    if narrow: return band + f'<div style="padding: 20px 20px 0; display: flex; flex-direction: column; gap: 22px">{"".join(left + right)}</div>'
    cols = f'<div style="display: flex; gap: 56px; padding: 26px 32px 0"><div style="flex: 1 1 0; min-width: 0; max-width: 640px; display: flex; flex-direction: column; gap: 24px">{"".join(left)}</div>{f"<div style=\"flex: 0 0 340px; display: flex; flex-direction: column; gap: 24px\">{"".join(right)}</div>" if right else ""}</div>' if left or right else ""
    return band + cols
def theirs_big(p, n, whose, size):
    """An agent's face on its own page, with the small face of whoever it belongs to."""
    small = p.av("Fred", round(size * .36)) if whose == "Fred" else pic(p, whose, round(size * .36))
    return f'<span style="position: relative; flex: none; display: flex; align-self: flex-start">{p.av(n, size)}<span style="position: absolute; right: -6px; bottom: -6px; display: flex; border-radius: 10px; box-shadow: 0 0 0 3px var(--ko)">{small}</span></span>'
def issue_(p, st, n, t): return (p.st(st, 17), f'<span style="{SMALL}; {MUT}">NON-{n}</span> {t}', "")
def nora(p, narrow=False):
    both = rows([(wave("--prog", 17), "Claims and status", "project"), (wave("--rev", 17), "Phone app", "project"), (p.ic("rooms", 17, MUT), "The rooms of these two", "")])
    now = rows([issue_(p, "review", 9, "Draw the pencil icon set"), (p.ic("mock", 17, MUT), "Answer from the lock screen", "canvas")])
    agents = rows([(theirs(p, 30), f'<span style="{B}">{THEIRS[0]}</span><span style="display: block; {SMALL}; {MUT}">Good at matching labels and long lists</span>', "")])
    recent = rows([(p.ic("pr", 17, "color: var(--done)"), "Pull request 31, Drag a card between columns", "open"), (p.ic("pr", 17, "color: var(--merg)"), "Pull request 27, Bigger buttons on the lock screen", "merged"),
                   (p.ic("folder", 17, MUT), "phone-app", "repository"), (p.ic("folder", 17, MUT), "lock-screen-sketches", "repository")])
    pinned = rows([(p.ic("docs", 17, MUT), "How claims work", "page"), (p.ic("mock", 17, MUT), "Answer from the lock screen", "canvas")])
    numbers = tiles([("48", "", "issues finished this year"), ("41 of 48", "", "passed the first check"), ("", squares(3), "the last 26 weeks")])
    d = {"name": "Nora", "username": "@nora", "status": STATUS, "does": "Designs the phone app", "about": "I make things that work with one thumb. Ask me about the lock screen, small screens, and big letters.",
         "facts": [("away", "It is 9:40 PM for Nora"), ("link", "nora.example.com"), ("send", f'nora@example.com <span style="{MUT}">not checked</span>{"" if narrow else info("Not checked")}')],
         "acts": ["Write to Nora", "Give Nora an issue", "Share…"],
         "left": [("What you both work on", both, ""), ("Working on now", now, ""), ("Recent pull requests and repositories", recent, "")],
         "right": [("Nora’s agents", agents, ""), ("Pinned", pinned, ""), ("In numbers", numbers, "" if narrow else info("Counts what you can see"))]}
    if narrow: d["facts"], d["left"], d["right"] = d["facts"][:1], d["left"][:2], d["right"][:1] + d["right"][2:]
    return d
def people_side(p, on=True):
    """The sidebar once there is more than one person: "People" stands under Rooms."""
    s = sidebar(p, "")
    row = re.search(r'<a href="RoomAll\.dc\.html".*?</a>', s, re.S)[0]
    mine = re.sub(r'<svg.*?</svg>', lambda m: p.ic("crew"), row, count=1, flags=re.S).replace("RoomAll.dc.html", "PeopleList.dc.html").replace(">Rooms<", ">People<")
    mine = re.sub(r'<span style="font-size: 13px; color: var\(--mut\)">\d+</span>', f'<span style="font-size: 13px; color: var(--mut)">{len(EVERYBODY)}</span>', mine)
    if on: mine = mine.replace('style="display: flex', 'aria-current="page" style="background: var(--sel); --ko: var(--sel); font-weight: 600; display: flex', 1).replace("font-weight: 500", "", 1)
    assert ">People<" in mine
    return s.replace(row, row + "\n" + mine, 1)
def crumbs(p, n, lead):
    return f'<header style="flex: none; display: flex; align-items: center; gap: 9px; height: 48px; box-sizing: border-box; padding: 0 18px; border-bottom: 1px solid var(--line)"><a href="PeopleList.dc.html" style="{MUT}">People</a><span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>{lead}<span style="{B}">{n}</span></header>'
def ProfileSeen(mode="Light"):
    """Nora's page as the owner gets it: only what Nora shows, and what the owner may open."""
    p = Page()
    return page("The page of a person", p, people_side(p) + main(crumbs(p, "Nora", "") + f'<div style="flex: 1; min-height: 0; overflow: hidden">{profile(p, nora(p))}</div>'), mode=mode)
def ProfileLittle():
    """Somebody who shows only what everybody shows at first: picture, name and username. Nothing else is there, so no title and no gap stand for it."""
    p = Page()
    d = {"name": "Hana", "username": "@hana", "acts": ["Write to Hana", "Share…"]}
    return page("The page of a person who shows only a name", p, people_side(p) + main(crumbs(p, "Hana", "") + f'<div style="flex: 1; min-height: 0; overflow: hidden">{profile(p, d)}</div>'))
def ProfileAgent():
    """An agent's page says what "Crew and accounts" says, in the same form as a person's. It has the small face of whoever it belongs to."""
    p = Page()
    n = "Merino"
    now = rows([issue_(p, "progress", 14, "Two agents can’t claim the same issue")]) + f'<p style="margin: 6px 0 0 26px; {SMALL}; {MUT}">Working for 12 min, heard from 20 sec ago</p>'
    done = rows([(p.st("done", 17), f'<span style="{SMALL}; {MUT}">NON-{k}</span> {t}', when) for k, t, when in [(31, "Keep a claim when the Mac sleeps", "Yesterday"), (29, "Say who has an issue in one sentence", "December 24"), (26, "A claim ends after 30 quiet minutes", "December 22"), (22, "Hand an issue to another agent", "December 19")]])
    numbers = tiles([("31", "", "issues finished"), ("25 of 31", "", "passed the first check"), ("4", "", "were sent back")])
    who = f'<div style="display: flex; flex-direction: column; align-items: flex-start; gap: 8px">{sees(p, n, WHO[2], f"{SHARED} people")}<span style="{SMALL}; {MUT}">Name, face, and what it does.</span></div>'
    d = {"name": n, "agent": True, "whose": "Fred", "username": "Claude", "does": "An agent of yours. Good at the database and the core.",
         "facts": [("cloud", "Opus 5.6 on Claude, account 1"), ("crew", "Works in every team")], "acts": [f"Write to {n}", f"Give {n} an issue"],
         "left": [("Does now", now, ""), ("Finished lately", done, "")], "right": [("In numbers", numbers, ""), (f"Who can see {n}", who, "")]}
    head = f'<header style="flex: none; display: flex; align-items: center; gap: 9px; height: 48px; box-sizing: border-box; padding: 0 18px; border-bottom: 1px solid var(--line)"><a href="CrewWork.dc.html" style="{MUT}">Crew</a><span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span><span style="{B}">{n}</span></header>'
    return page("The page of an agent", p, sidebar(p, "crew") + main(head + f'<div style="flex: 1; min-height: 0; overflow: hidden">{profile(p, d)}</div>'))

# ------------------------------------------------ The small card at a face
def card_(p, d):
    """It opens when the mouse rests on a face or a name, with the keyboard, and with a long press on the phone."""
    n = d["name"]
    status = f'<span style="display: flex; align-items: center; gap: 6px; {SMALL}">{p.ic("moon", 14, MUT)}<span style="{B}">{d["status"][0]}</span><span style="{MUT}">{d["status"][1]}</span></span>'
    time_ = f'<span style="display: flex; align-items: center; gap: 6px; {SMALL}">{p.ic("away", 14, MUT)}It is 9:40 PM for {n}</span>'
    return f'<div role="dialog" aria-label="About {n}" style="{POP}; width: 300px; padding: 0; overflow: hidden"><div style="display: flex; gap: 13px; padding: 14px 16px 13px; background: {soft(n)}; --ko: {soft(n)}">{pic(p, n, 52)}<div style="flex: 1; min-width: 0; line-height: 1.3"><span style="display: block; font-size: 16px; font-weight: 700">{n} <span style="font-size: 13px; font-weight: 400; {MUT}">{d["username"]}</span></span><span style="display: block; font-weight: 500">{d["does"]}</span></div></div><div style="padding: 11px 16px 12px; display: flex; flex-direction: column; gap: 6px">{status}{time_}</div><div style="display: flex; align-items: center; gap: 8px; padding: 10px 12px 12px 16px; border-top: 1px solid var(--line)"><a href="ProfileSeen.dc.html" style="flex: 1; {B}; color: var(--acc)">Open profile</a><button style="{SEC}; height: 30px; padding: 0 11px">Write to {n}</button></div></div>'
def ProfileCard():
    """In a room, the mouse rests on Nora's face."""
    p = Page()
    over = f'<div style="position: absolute; z-index: 4; left: 300px; top: 556px">{card_(p, nora(p))}</div>'
    together.PICTURE.update({n: (lambda size, say, n=n: photo(n, size, say)) for n in PHOTO})  # on this page everybody who has a photo shows it, as the card does
    try: body = roompage(p, over)
    finally: together.PICTURE.clear()
    return page("The small card at a face", p, body)

# ------------------------------------------------ On the phone
def ProfilePhone():
    p = Page()
    body = profile(p, nora(p, True), narrow=True).replace(f'<button style="{PRIM}">', f'<button style="{PRIM}; min-height: 44px">').replace(f'<button style="{SEC}">', f'<button style="{SEC}; min-height: 44px">')
    return phone.screen("The page of a person", p, phone.back(p, "Issues", "", "PhoneListNow") + phone.goes_on(body, pad="6px 0 0"))

# ------------------------------------------------ Everybody in an organization
def PeopleList():
    """25 people, three beside each other, so that all of them are in sight. Search also finds what somebody can be asked about."""
    p = Page()
    def one(n, does, team, ask):
        me = ' <span style="font-weight: 400; ' + MUT + '">you</span>' if n == "Fred" else ""
        f = p.av("Fred", 40) if n == "Fred" else pic(p, n, 40)
        return f'<li><a {"href=\"ProfileSeen.dc.html\"" if n == "Nora" else "role=\"link\" tabindex=\"0\""} style="display: flex; align-items: center; gap: 12px; height: 62px; box-sizing: border-box; padding: 0 12px; border-radius: 10px">{f}<span style="flex: 1; min-width: 0; line-height: 1.3"><span style="display: block; font-size: 15px; font-weight: 700">{n}{me}</span><span style="display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{does}</span><span style="display: block; {SMALL}; {MUT}">{team}</span></span></a></li>'
    grid = f'<ul aria-label="Everybody" style="{UL}; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 3px 14px">{"".join(one(*e) for e in EVERYBODY)}</ul>'
    pick = lambda t: f'<button aria-haspopup="listbox" style="display: inline-flex; align-items: center; gap: 7px; height: 32px; padding: 0 10px 0 11px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); --ko: var(--card); font-weight: 500">{t}{DOWN(p, 11)}</button>'
    top = f'<div style="display: flex; align-items: center; gap: 9px; margin-bottom: 14px">{find("Find somebody, or what they know", 330)}{pick("Every team")}{pick("Every project")}<span style="flex: 1"></span><span style="{SMALL}; {MUT}">{len(EVERYBODY)} people</span></div>'
    body = f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 20px 30px 0">{top}{grid}</div>'
    return page("Everybody in an organization", p, people_side(p) + main(pagehead("People", "", []) + body))

# ------------------------------------------------ Who can see what
RUNS_ON = {"Merino": "Claude", "Jacob": "Claude"}  # an agent of one's own has its program after its name where it stands among people, as in a room
def WhoSeesWhat():
    """Everything that anybody else can see, in one list. What only the owner sees isn't in it."""
    p = Page()
    few = lambda names: f'<span style="display: inline-flex; align-items: center; gap: 3px">{"".join(pic(p, n, 22) for n in names)}</span>'
    def line(i, lead, what, sub, who, right):
        return f'<li style="display: flex; align-items: center; gap: 12px; min-height: 46px; padding: 0 12px 0 16px; {"border-top: 1px solid var(--line)" if i else ""}">{lead}<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="{B}">{what}</span>{f" <span style=\"{MUT}\">{RUNS_ON[what]}</span>" if what in RUNS_ON else ""}{f"<span style=\"display: block; {SMALL}; {MUT}\">{sub}</span>" if sub else ""}</span>{who}{right}</li>'
    change = lambda t: f'<button aria-haspopup="listbox" aria-label="Who can see {t}. Change" style="flex: none; border: 0; padding: 0; background: none; {SMALL}; font-weight: 600; color: var(--acc)">Change</button>'
    said = lambda t: f'<span style="flex: none; {SMALL}">{t}</span>'
    groups = [("Your profile", [(p.av("Fred", 22), "Picture, name and username", "", said(f"Everybody you share with, {SHARED} people")), (p.av("Fred", 22), "About you, and 3 more parts", "Pull requests and repositories, numbers, pinned", said(f"Everybody you share with, {SHARED} people")),
                                (p.av("Fred", 22), "What you work on now, and your agents", "", few(["Nora", "Tomas"]) + said("2 people"))]),
              ("Projects and what is in them", [(wave("--prog", 20), "Claims and status", "With its room", few(["Nora", "Tomas", "Emeka"]) + said("3 people")), (wave("--rev", 20), "Phone app", "With its room", few(["Nora"]) + said("Nora")),
                                                (p.ic("docs", 20, MUT), "3 pages and 1 canvas", "Shared one by one", few(["Ines", "Ravi", "Hana"]) + said("3 people")), (p.ic("file", 20, MUT), "4 files", "", few(["Luca"]) + said("Luca")), (p.ic("comment", 20, MUT), "1 conversation", "", few(["Yuki"]) + said("Yuki"))]),
              ("Repositories and agents", [(p.ic("folder", 20, MUT), "nonlinear", "Public at GitHub, so everybody can see it there", said("Everybody")), (p.av("Merino", 22), "Merino", "Name, face, and what it does", said(f"Everybody you share with, {SHARED} people")),
                                           (p.av("Jacob", 22), "Jacob", "", few(["Nora", "Tomas"]) + said("In one room"))])]
    out, i = "", 0
    for name, items in groups:
        lines = "".join(line(k, lead, what, sub, who, change(what)) for k, (lead, what, sub, who) in enumerate(items))
        out += f'<h2 style="margin: {0 if not i else 18}px 0 8px; font-size: 14px; font-weight: 700">{name}</h2><ul aria-label="{name}" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{lines}</ul>'
        i += 1
    top = f'<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 16px">{radios(p, "In which order", "By thing", "By thing", "By person")}{find("Find a thing or a person", 280)}<span style="flex: 1"></span><a href="SeeAsThey.dc.html" style="{SEC}">See it as somebody else…</a></div>'
    foot = f'<p style="margin: 10px 2px 0; {SMALL}; line-height: 1.5; {MUT}">What only you can see isn’t in this list. A private repository is seen by nobody here until you tick it.</p>'
    return page("Who can see what", p, prefs(p, "sees", column(intro("Everything that anybody else can see, in one list.").replace("margin: 0 0 18px", "margin: 0 0 14px") + top + out + foot, pad=22, wide=860, up=0)))

# name: (title on the canvas, how it is drawn, small)
PF = [[("ProfileMine", "Your own profile", ProfileMine, False), ("ProfileSeen", "The page of a person", ProfileSeen, False), ("ProfileSeenDark", "The page of a person, dark", lambda: ProfileSeen("Dark"), False), ("ProfileLittle", "The page of a person who shows only a name", ProfileLittle, False)],
      [("ProfileCard", "The small card at a face", ProfileCard, False), ("ProfileAgent", "The page of an agent", ProfileAgent, False), ("PeopleList", "Everybody in an organization", PeopleList, False), ("WhoSeesWhat", "Who can see what", WhoSeesWhat, False)]]
PFP = [[("ProfilePhone", "The page of a person", ProfilePhone, phone.SIZE)]]
PF = [[(name, title_, told(draw), small) for name, title_, draw, small in row] for row in PF]
PFP = [[(name, title_, told(draw), small) for name, title_, draw, small in row] for row in PFP]
