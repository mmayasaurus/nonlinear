"""Group C of stage 1b, several accounts: renaming and removing one, who runs on which, how much of each is used,
what happens when a Claude account is nearly used up, and tokens by account."""
from kit import *
import re
import needs_you
import usage
from accounts import AgentAdd, because, footer, line, says, settings, title
from daily import DOWN, dark, page
from needs_you import NOW, TICKS, crewlist, realtick
from screens import MUT
from setup import box, choice

# ------------------------------------------------ What all of these drawings say
# The limit of each account that is used most: which one, percent, full again when. It is the same as on Usage and stats.
ONE, TWO, CODEX, KEY, GEMINI, GLM = "Claude, account 1", "Claude, account 2", "Codex", "Codex, account 2", "Gemini, in Antigravity", "GLM"
FULLEST = {ONE: ("this week", 62, "Tuesday"), TWO: ("this week", 33, "Tuesday"), CODEX: ("these 30 days", 91, "January 9"), KEY: None, GEMINI: ("these 5 hours", 40, "today at 6:00 PM"), GLM: None}
LATE = 92  # Claude, account 1, later on, when it is nearly used up
NEARLY = 90
on = lambda account: [n for n, *_, runs, _ in NOW if runs == account]
assert (on(ONE), on(TWO), sorted(on(CODEX)), on(KEY)) == (["Merino", "Jacob"], ["Distaff", "Shetland", "Romney"], ["Madder", "Weld"], []), "These drawings name who runs on which account. Look at NOW in needs_you.py."
_plans = usage.plans(Page(), False)
assert all(f">{f[1]}% used<" in _plans for f in FULLEST.values() if f), "The numbers here have to be those of Usage and stats. Look at plans in usage.py."
def used(account, late=False): return LATE if late and account == ONE else FULLEST[account][1]
def swap(html, old, new):
    """Changes one place of an approved drawing."""
    assert html.count(old) == 1, f"This has to be there once, and is there {html.count(old)} times: {old[:90]}"
    return html.replace(old, new)

WARN = "font-weight: 600; color: var(--stuck)"
LINK = "border: 0; padding: 0; background: none; font-size: inherit; font-weight: 600; color: var(--acc); white-space: nowrap"
AWAY = "border: 0; padding: 0; background: none; font-size: inherit; font-weight: 500; white-space: nowrap; " + MUT  # "Not now"
say = lambda t: f'<p style="margin: 0; font-size: 15px; line-height: 1.5; text-wrap: pretty">{t}</p>'
def gauge(percent, wide="60px"):
    """The bar of Usage and stats, short. Red from 90 percent on, and the words beside it say so too."""
    c = "--stuck" if percent >= NEARLY else "--rev"
    return f'<span aria-hidden="true" style="flex: none; display: block; width: {wide}; height: 7px; border-radius: 4px; background: color-mix(in srgb, var({c}) 20%, var(--ko)); overflow: hidden"><span style="display: block; width: {percent}%; height: 100%; border-radius: 4px; background: var({c})"></span></span>'
def room(p, account, late=False):
    """How much of an account is used, in words."""
    if account == KEY: return f'<span style="display: flex; align-items: center; gap: 5px; {WARN}">{p.ic("key", 15)}Runs on a paid key. Each request costs money</span>'
    if account == GLM: return "Nonlinear can’t ask GLM how much is left"
    what, _, when = FULLEST[account]
    u = used(account, late)
    return f'<span style="{WARN}">Nearly used up:</span> {u}% of {what}, full again {when}' if u >= NEARLY else f"{u}% of {what} used, full again {when}"
def accountmenu(p, label, place, late=False, at=None, wide=452):
    """The accounts to choose from, with their room. They stand in the order of the page AI accounts, and none is recommended. `at`: where the pointer is."""
    one = lambda a: f'<button role="option" aria-selected="false" style="display: flex; align-items: center; gap: 14px; width: 100%; box-sizing: border-box; padding: 6px 10px 7px; border: 0; border-radius: 7px; text-align: left; background: {"var(--sel); --ko: var(--sel)" if a == at else "none"}"><span style="flex: 1; min-width: 0; line-height: 1.4"><span style="font-size: 15px; font-weight: 600">{a}</span><span style="display: block; font-size: 13px; {MUT}">{room(p, a, late)}</span></span>{gauge(used(a, late)) if FULLEST[a] else ""}</button>'
    return f'<div style="{POP}; position: absolute; z-index: 4; width: {wide}px; {place}"><div role="listbox" aria-label="{label}">{"".join(one(a) for a in FULLEST)}</div><p style="display: flex; gap: 6px; margin: 5px 4px 0; padding: 8px 6px 4px; border-top: 1px solid var(--line); font-size: 13px; {MUT}">Asked 2 minutes ago. <button style="{LINK}">Ask again</button></p></div>'
def fromto(p):
    """From the account that is nearly used up to the one that has room."""
    def one(word, a):
        u = used(a, True)
        said = f'<span style="{WARN}">Nearly used up</span>' if u >= NEARLY else "Has room"
        return f'<div style="flex: 1; min-width: 0; box-sizing: border-box; padding: 11px 15px 13px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); line-height: 1.45"><span style="font-size: 13px; {MUT}">{word}</span><h3 style="margin: 0 0 8px; font-size: 15px; font-weight: 700">{a}</h3>{gauge(u, "100%")}<p style="margin: 8px 0 0; font-size: 14px">{said}<br><span style="{MUT}">{u}% of {FULLEST[a][0]} used</span></p></div>'
    return f'<div style="display: flex; align-items: center; gap: 10px">{one("From", ONE)}<span style="display: flex; {MUT}">{p.ic("chevron", 20)}</span>{one("To", TWO)}</div>'
DOES = {"Merino": "Working on NON-14", "Jacob": "Waiting for your answer on NON-15"}
assert ("Working on NON-14", "Waiting on you") == tuple(now for n, _, now, *_ in NOW if n in DOES), "What Merino and Jacob do has changed. Look at NOW in needs_you.py."
def movers(p, ticked):
    """Who moves, and what they are doing."""
    one = lambda n, first: f'<li style="display: flex; align-items: center; gap: 12px; padding: 9px 14px{"" if first else "; border-top: 1px solid var(--line)"}">{realtick(p, True, f"Move {n}", 18) if ticked else ""}{p.av(n, 34)}<span style="line-height: 1.4"><span style="font-size: 15px; font-weight: 700">{n}</span><br><span style="{MUT}">{DOES[n]}</span></span></li>'
    return f'<ul aria-label="Who moves" style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">{"".join(one(n, i == 0) for i, n in enumerate(on(ONE)))}</ul>'
FIRST = "<strong>They finish what they are doing first,</strong> and change when they start the next time."
AGAIN = "<strong>There they begin a new conversation,</strong> with their own note on how far they got."
COULD = f"Merino and Jacob could go to {TWO}. It is {used(TWO)}% used."
OFFER = f'<button style="{LINK}">Look at it…</button><button title="It comes back when this limit is nearly used up again" style="{AWAY}">Not now</button>'

# ------------------------------------------------ The page AI accounts
def accountrows(p, late=False, menu=""):
    """`late`: Claude, account 1 is nearly used up. `menu`: what is open at Claude, account 2."""
    face = lambda a: "".join(p.av(n, 26) for n in on(a))
    ok = says("Signed in with a plan")
    def more(account, over=""):
        look = "background: var(--sel); --ko: var(--sel)" if over else "background: none"
        return f'<span style="position: relative"><button aria-label="More about {account}" aria-haspopup="menu" aria-expanded="{"true" if over else "false"}" style="width: 32px; height: 32px; margin-top: -1px; display: grid; place-items: center; border: 0; border-radius: 7px; {look}; {MUT}">{p.ic("more", 18)}</button>{over}</span>'
    one = line(p.st("done"), ONE, ok, right=more(ONE), faces=face(ONE), first=True)
    if late:
        offer = f'<p style="margin: 1px 0 0">{COULD}</p><p style="margin: 5px 0 0; display: flex; gap: 18px">{OFFER}</p>'
        one = line(p.ic("away", 20, "margin: 0 -1px; color: var(--stuck)"), ONE, says(f"Nearly used up: {LATE}% of this week. Full again {FULLEST[ONE][2]}", "--stuck"), offer, more(ONE), face(ONE), first=True)
    return [one, line(p.st("done"), TWO, ok, right=more(TWO, menu), faces=face(TWO)), line(p.st("done"), CODEX, ok, right=more(CODEX), faces=face(CODEX)),
            line(p.ic("key", 20, "margin: 0 -1px; " + MUT), KEY, says("Runs on a paid key"), because("Each request costs money. No agent runs on it."), more(KEY)),
            line(p.st("done"), GEMINI, ok, right=more(GEMINI), faces=face(GEMINI)),
            line(p.ic("key", 20, "margin: 0 -1px; " + MUT), GLM, says("Uses the key of your GLM plan"), because("You put it in yourself, so Nonlinear can’t check it."), more(GLM), face(GLM))]
def accounts(p, small=False, late=False, menu="", below="", up=0, side=None):
    foot = f'<span style="display: flex; gap: 6px">Asked a moment ago. <button style="{LINK}">Ask again</button></span>'
    inner = settings("Your agents run on these. You sign in with each program itself. Nonlinear never sees your password.", accountrows(p, late, menu), foot, small, below, up)
    return (side or sidebar(p, "crew", small)) + main(crewhead("accounts", f'<button style="{SEC}">{p.ic("plus", 16)}Add an account</button>') + inner)
def thumb(top_, high):
    """The page is longer than the window, and this is how far it is scrolled."""
    return f'<span aria-hidden="true" style="position: absolute; right: 12px; top: {top_}px; width: 6px; height: {high}px; border-radius: 3px; background: color-mix(in srgb, var(--mut) 45%, transparent)"></span>'
def AccountMenu():
    p = Page()
    rule = '<div style="margin: 6px 3px; border-top: 1px solid var(--line)"></div>'
    menu = f'<div role="menu" aria-label="{TWO}" style="{POP}; position: absolute; z-index: 2; right: 0; top: 36px; width: 236px">{menuline(p.ic("waiting", 17), "Ask again")}{menuline(p.ic("person", 17), "Sign in again…")}{menuline(p.ic("write", 17), "Rename…", on=True)}{rule}{menuline(p.ic("trash", 17), "Remove this account…")}</div>'
    return page("An account’s menu", p, accounts(p, menu=menu))
def AccountRename():
    p = Page()
    name = box("name", "What do you want to call it?", "Claude, for the long jobs", typing=True)
    note = f'<p style="margin: 10px 0 0; line-height: 1.45; {MUT}">Only the name changes. You stay signed in, and your agents stay where they are.</p>'
    d = dialog(f"Rename “{TWO}”", 460, title(f"Rename “{TWO}”") + f'<div style="padding: 16px 20px 20px">{name}{note}</div>' + footer("", "Cancel", f'<button style="{PRIM}">Rename</button>'))
    return page("Renaming an account", p, accounts(p) + veil(d, 230))

# ------------------------------------------------ Removing an account
GOES = {"Distaff": ONE, "Shetland": ONE, "Romney": GEMINI}
assert list(GOES) == on(TWO), "Whoever runs on Claude, account 2 needs another account here. Look at NOW in needs_you.py."
def AccountRemove(small=False):
    """In the small window two are still at work on it, so it can't go yet."""
    p = Page()
    def pick(who, a=None):
        label = f"{who} goes to {a}, {used(a)}% used. Change" if a else who
        said = f'<span style="flex: 1; text-align: left; font-weight: 500">{a}</span><span style="font-size: 13px; {MUT}">{used(a)}% used</span>' if a else f'<span style="flex: 1; text-align: left; {MUT}">Choose for all three</span>'
        return f'<button aria-label="{label}" aria-haspopup="listbox" style="display: flex; align-items: center; gap: 9px; flex: none; width: 278px; box-sizing: border-box; height: 36px; padding: 0 11px 0 13px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); white-space: nowrap">{said}{DOWN(p, 14)}</button>'
    busy = {n: now for n, _, now, *_ in NOW if n in GOES and now != "Not on shift"} if small else {}
    assert not small or list(busy) == ["Distaff", "Shetland"], "The sentence beside the gray button names who is still at work. Look at NOW in needs_you.py."
    does = lambda n: f'<span style="font-weight: 600; color: var(--prog); white-space: nowrap">{busy[n]}</span>' if n in busy else f'<span style="{MUT}">Not at work now</span>'
    rows = f'<li style="display: flex; align-items: center; gap: 12px; padding: {7 if small else 9}px 12px {7 if small else 9}px 15px; background: var(--well)"><span style="flex: 1; font-weight: 600">All at once</span>{pick("Choose an account for all three")}</li>'
    rows += "".join(f'<li style="display: flex; align-items: center; gap: 12px; padding: {6 if small else 9}px 12px {6 if small else 9}px 15px; border-top: 1px solid var(--line)">{p.av(n, 34)}<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="font-size: 15px; font-weight: 700">{n}</span><br>{does(n)}</span>{pick(n, a)}</li>' for n, a in GOES.items())
    list_ = f'<ul style="list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 9px; overflow: hidden">{rows}</ul>'
    kept = f'<div style="display: flex; gap: 12px">{p.ic("folder", 20, "margin-top: 1px; " + MUT)}{say("<strong>It is signed out, and its folder goes to the Mac’s Trash.</strong> This account’s old conversations are in it. Nonlinear deletes nothing.")}</div><div style="display: flex; gap: 12px">{p.ic("stats", 20, "margin-top: 1px; " + MUT)}{say("What it has used stays in your numbers.")}</div>'
    body = f'<div style="padding: {14 if small else 17}px 20px {15 if small else 20}px; display: flex; flex-direction: column; gap: {11 if small else 16}px">{list_}<div style="display: flex; flex-direction: column; gap: 9px">{kept}</div></div>'
    go = f'<button {"disabled" if small else ""} style="{PRIM}{"; background: var(--sel); color: var(--mut)" if small else ""}">Remove it and move 3 agents</button>'
    foot = footer(f'<span style="display: block; font-size: 14px; color: var(--ink); text-wrap: balance"><strong>Distaff and Shetland are still at work on it.</strong> You can remove it when they have finished.</span>' if small else "", "Cancel", go)
    d = dialog(f"Remove “{TWO}”?", 620, title(f"Remove “{TWO}”?", "Three agents run on it. Choose where each of them goes.") + body + foot)
    side = sidebar(p, "crew", small)
    if not small:  # nobody is at work on this account
        i = side.index("On shift now")
        shetland, madder = p.av("Shetland", 20), p.av("Madder", 20)
        side = side[:i] + swap(swap(side[i:], shetland, madder), ">Shetland<", ">Madder<")
    return page("Removing an account", p, accounts(p, small, side=side) + veil(d, 34 if small else 150), small)

# ------------------------------------------------ Which account an agent gets
def AgentAccount():
    """Nothing is chosen beforehand."""
    import openrouter as prices
    def menu(p):
        box = accountmenu(p, "Runs on", "right: 0; top: 46px")
        picked = prices.featured_row(p, option=True)
        box = swap(box, '<div role="listbox" aria-label="Runs on">', prices.price_head() +
                   '<div role="listbox" aria-label="Runs on" tabindex="0" style="max-height: 344px; overflow: auto">')
        return swap(box, '</button></div><p style=', f'</button>{picked}</div><p style=')
    return prices.priced_page(AgentAdd(choosing=menu))
GO = ("Merino", "Jacob", "Weld")
assert [n for n in GO if n in on(CODEX)] == ["Weld"], "The bar says who changes the program. Look at NOW in needs_you.py."
def CrewMove(small=False):
    p = Page()
    menu = accountmenu(p, "Move to another account", f'{"left: 46px" if small else "left: 0"}; bottom: calc(100% + 73px)', late=True, at=TWO)
    move = f'<span style="position: relative"><button aria-haspopup="listbox" aria-expanded="true" style="--ko: var(--sel); display: inline-flex; align-items: center; gap: 8px; height: 34px; padding: 0 11px; border: 0; border-radius: 7px; background: var(--sel); font-weight: 600; white-space: nowrap">{p.ic("person", 16)}Move to another account{DOWN(p, 13)}</button>{menu}</span>'
    rule = '<span style="width: 1px; height: 22px; margin: 0 6px 0 4px; background: var(--line)"></span>'
    note = '<div style="padding: 9px 15px 8px; border-bottom: 1px solid var(--line); line-height: 1.5"><p style="margin: 0"><strong>Whoever is at work finishes first.</strong> They change when they start the next time.</p><p style="margin: 0">Weld goes from Codex to Claude, so they get another model.</p></div>'
    bar = f'<div style="position: absolute; left: 0; right: 0; bottom: 18px; display: flex; justify-content: center"><div role="toolbar" aria-label="{len(GO)} agents selected" style="--ko: var(--card); border: 1px solid var(--line); border-radius: 12px; background: var(--card); box-shadow: 0 12px 34px rgba(10, 14, 20, .22)">{note}<div style="display: flex; align-items: center; gap: 1px; padding: 6px"><span style="padding: 0 10px 0 9px; font-weight: 700; white-space: nowrap">{len(GO)} selected</span>{rule}{move}<button aria-label="Select none" style="margin-left: auto; display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 8px; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close", 15)}{"" if small else kbd("Esc")}</button></div></div></div>'
    head = crewhead("crew", f'<button style="{PRIM}">{p.ic("plus", 16)}Add an agent</button>')
    over = f'<div style="flex: 1; min-height: 0; position: relative; display: flex; flex-direction: column">{crewlist(p, small, "", GO)}{bar}</div>'
    return page("Several agents move to another account", p, sidebar(p, "crew", small) + main(head + over), small, extra_css=TICKS)

# ------------------------------------------------ When a Claude account is nearly used up: the setting
def setting(p, itself, small=False):
    """`itself`: they move by themselves. At first Nonlinear only suggests."""
    from company import companyrule  # here, because that file draws on this one
    lead = lambda ic: p.ic(ic, 22, "color: var(--acc)")
    first = choice(p, lead("waiting"), "Suggest who could move, and wait for my yes", "You find the suggestion at that account, here and under Usage and stats.", not itself)
    then = choice(p, lead("start"), "Move them by itself", "Only to an account that has room. Your Inbox tells you each time, and you can undo it.", itself)
    rule = f'<div style="margin: -3px 0 2px; padding: 0 16px 0 52px">{companyrule(p, "Anthropic", itself, small=False)}</div>' if itself else ""  # under the choice and not in it: a link can't stand inside a button
    one = lambda a: f'<label style="display: flex; align-items: center; gap: 11px; min-height: {30 if small else 34}px; font-size: 15px; font-weight: 500">{realtick(p, True, size=18)}{a}</label>'
    where = f'<fieldset style="margin: {10 if small else 14}px 0 0; padding: 0 0 0 18px; border: 0; border-left: 2px solid var(--line)"><legend style="float: left; width: 100%; margin-bottom: 3px; padding: 0; font-size: 15px; font-weight: 700">Agents may be moved here</legend><div style="clear: both">{one(ONE)}{one(TWO)}</div><p style="margin: 3px 0 0; {MUT}">An account without a tick is left alone.</p></fieldset>' if itself else ""
    return f'<section aria-label="When a Claude account is nearly used up" style="margin-top: {22 if small else 28}px"><h2 style="margin: 0; font-size: 17px; line-height: 1.3; font-weight: 700">When a Claude account is nearly used up</h2><p style="margin: 3px 0 {10 if small else 13}px"><span style="{MUT}">That is when {NEARLY}% of one of its limits is used.</span> Every company where you have two accounts has this choice.</p><div role="group" style="display: flex; flex-direction: column; gap: 8px">{first}{then}{rule}</div>{where}</section>'
def AccountsSuggest():
    """As it is at first. The suggestion that it speaks of stands at Claude, account 1."""
    p = Page()
    return page("When a Claude account is nearly used up: Nonlinear suggests", p, accounts(p, late=True, below=setting(p, False), up=70) + thumb(140, 700))
def AccountsAuto(small=False, mode="Light"):
    p = Page()
    return page("When a Claude account is nearly used up: agents move by themselves", p, accounts(p, small, below=setting(p, True, small), up=410 if small else 153) + (thumb(330, 280) if small else thumb(200, 660)), small, extra_css=TICKS, mode=mode)

# ------------------------------------------------ Usage and stats
def plans(p, small=False, late=False):
    """The approved plans, with a second account of Codex. `late`: Claude, account 1 is nearly used up."""
    html = usage.plans(p, small)
    tues = "Tuesday at 7:00 PM"
    key = usage.account(p, KEY, [], f'<p style="margin: 0; line-height: 22px; {MUT}">Runs on a paid key, so there is no limit to show. No agent runs on it.</p>', small, single=True)
    i = html.index("<li", html.index(f">{CODEX}</h3>"))
    html = html[:i] + key + html[i:]
    hand = f'<p style="margin: 3px 0; line-height: 22px">Agents on Codex are only moved by you, under <a href="CrewWork.dc.html" style="{LINK}">Crew</a>.</p>'
    show = "Show the issues</button></p>"
    html = swap(html, show, show + hand)
    if not late: return html
    html = swap(html, "<strong>Codex runs out today around 5 PM.</strong> The others have room.", f"<strong>{ONE} is nearly used up.</strong> Codex runs out today around 5 PM.")
    l = lambda *a, **k: usage.limit(*a, small, **k)
    old = l("This week, all models", 62, tues) + l("This week, Opus", 48, tues) + l("5 hours", 35, "today at 4:10 PM")
    offer = f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 2px 16px; margin: 6px 0 2px; line-height: 24px; font-size: 15px"><span>{COULD}</span>{OFFER}</div>'
    return swap(html, old, l("This week, all models", LATE, tues, warn=True) + l("This week, Opus", 74, tues) + l("5 hours", 58, "today at 4:10 PM") + offer)
def UsageFull():
    p = Page()
    html = usage.screen(p, "plans", plans(p, late=True) + bothways(p), False, "Usage and stats: a Claude account is nearly used up", **ways("agent"))
    return swap(html, "</main>", "</main>" + thumb(72, 740))
def AccountMove():
    """Behind "Look at it…"."""
    p = Page()
    under = sidebar(p, "usage") + main(usage.usagehead("plans") + f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 16px 24px 0; display: flex; flex-direction: column; gap: 22px">{plans(p, late=True)}{bothways(p)}</div>')
    body = f'<div style="padding: 16px 20px 20px; display: flex; flex-direction: column; gap: 16px">{fromto(p)}{movers(p, True)}<div style="display: flex; flex-direction: column; gap: 9px">{say(FIRST)}{say(AGAIN)}</div></div>'
    d = dialog(f"Move them to {TWO}?", 560, title(f"Move them to {TWO}?") + body + footer("You can undo it afterwards.", "Cancel", f'<button style="{PRIM}">Move 2 agents</button>'))
    return page("Moving agents to another account", p, under + veil(d, 130), extra_css=TICKS, **ways("agent"))
def AccountMoved():
    """What a move by itself leaves behind."""
    def moved(p):
        what = f"Two agents moved to {TWO}"
        row = needs_you.news(p, "moved", what, 0, "2:48 PM", on=True, said=f"{ONE} is nearly used up", to="AccountMoved.dc.html")
        faces = "".join(p.av(n, 52) for n in on(ONE))
        text = f'{say(FIRST)}{say(AGAIN)}'
        undo = f'<div style="display: flex; align-items: center; gap: 14px"><button style="{SEC}">{p.ic("undo", 16)}Undo</button><span style="{MUT}">Both go back to {ONE}.</span></div>'
        return row, f"""<article style="flex: 1; min-width: 0; box-sizing: border-box; padding: 34px 44px; display: flex; flex-direction: column; gap: 20px">
<div style="display: flex; align-items: center; gap: 16px"><span style="display: flex; gap: 6px">{faces}</span><div style="min-width: 0"><h2 style="margin: 0; font-size: 25px; line-height: 1.22; font-weight: 700">{what}</h2><p style="margin: 2px 0 0; {MUT}">This happened by itself, at 2:48 PM. You chose that under <a href="AccountsAuto.dc.html" style="text-decoration: underline">AI accounts</a>.</p></div></div>
<div style="max-width: 600px; display: flex; flex-direction: column; gap: 16px">{fromto(p)}{movers(p, False)}<div style="display: flex; flex-direction: column; gap: 9px">{text}</div>{undo}</div></article>"""
    return needs_you.Inbox(other=moved).replace("<title>Inbox</title>", "<title>Inbox: two agents moved by themselves</title>")

# ------------------------------------------------ Tokens by account
# account: read, written, read again, sessions. What the removed one used was read by agents who run on Claude, account 2 now.
GONE = (900_000, 160_000, 11_000_000, 9)
def of(account):
    found = [a[2:] for a in usage.AGENTS if a[0] in on(account)]
    return tuple(sum(x) for x in zip(*found))
TOKENS = [(ONE, of(ONE)), (TWO, tuple(a - b for a, b in zip(of(TWO), GONE))), (CODEX, of(CODEX)), ("An account that you removed", GONE)]
assert sum(t[0] + t[1] for _, t in TOKENS) == usage.TOKENS and sum(t[3] for _, t in TOKENS) == usage.SESSIONS, "By account and by agent have to come to the same. Look at AGENTS in usage.py and at GONE."
assert sum(t[2] for _, t in TOKENS) == sum(a[4] for a in usage.AGENTS), "By account and by agent have to come to the same read again. Look at GONE."
def byaccount():
    name = lambda t: f'<span style="font-weight: 600">{t}</span>'
    counted = [(name(a), usage.big(r), usage.big(w), usage.big(c), s) for a, (r, w, c, s) in TOKENS]
    quiet = lambda t: f'<span style="display: block; text-align: right; {MUT}">{t}</span>'
    counted.insert(3, (name(KEY), quiet("Nothing in these 30 days")))
    return usage.table([("Account", "auto", 0), ("Read", "72px", 1), ("Written", "78px", 1), ("Read again", "96px", 1), ("Sessions", "80px", 1)], counted + [(name(GEMINI), quiet("Not counted")), (name(GLM), quiet("Not counted"))], 30)
def bothways(p):
    """Tokens by agent and by account. Both tables are there, and the two buttons change between them. The page needs `ways`."""
    agents, accounts_ = usage.byagent(p), byaccount()
    one = lambda k, t: f'<sc-if value="{{{{is.{k}}}}}" hint-placeholder-val="{{{{true}}}}">{t}</sc-if>'
    html = swap(usage.spent(p, False, accounts=accounts_), agents, one("agent", agents) + one("account", accounts_))
    for k in ("agent", "account"):
        look = f"height: 26px; padding: 0 11px; border: 0; border-radius: 6px; font-size: 13px; background: {{{{bg.{k}}}}}; box-shadow: {{{{ring.{k}}}}}; font-weight: {{{{weight.{k}}}}}; color: {{{{fg.{k}}}}}"
        html, n = re.subn(f'<button aria-pressed="(?:true|false)" style="[^"]*">By {k}</button>', lambda _: f'<button aria-pressed="{{{{is.{k}}}}}" onClick="{{{{go.{k}}}}}" style="{look}">By {k}</button>', html)
        assert n == 1, f"The button “By {k}” has to be there once. Look at spent in usage.py and at seg in daily.py."
    return swap(html, "Niddy’s plan is shown above", "{{whose}}’s plan is shown above")
def ways(first):
    """What the page needs for `bothways`. `first`: the table that is there at first."""
    return dict(js_state=f"state = {{ by: '{first}' }};", js_vals=""",
...((by) => { const m = (y, n) => Object.fromEntries(['agent', 'account'].map((k) => [k, k === by ? y : n])); return { is: m(true, false), bg: m('var(--card)', 'none'), ring: m('0 0 0 1px var(--line)', 'none'), weight: m(600, 400), fg: m('var(--ink)', 'var(--mut)'), whose: by === 'agent' ? 'Niddy' : 'Gemini' }; })(this.state.by),
go: { agent: () => this.setState({ by: 'agent' }), account: () => this.setState({ by: 'account' }) }""")
def UsageAccounts():
    """Scrolled down, so that all of it is there."""
    p = Page()
    up = f'<div style="flex: none; margin-top: -60px">{plans(p)}</div>'
    html = usage.screen(p, "plans", up + bothways(p), False, "Usage and stats: tokens by account", **ways("account"))
    return swap(html, "</main>", "</main>" + thumb(120, 740))

# name: (title on the canvas, how it is drawn, small)
C = [
 [("AccountMenu", "An account’s menu", AccountMenu, False), ("AccountRename", "Renaming an account", AccountRename, False), ("AccountRemove", "Removing an account, and where its agents go", AccountRemove, False),
  ("AccountRemoveSmall", "Removing an account while somebody is at work on it, smallest window", lambda: AccountRemove(True), True)],
 [("AgentAccount", "Adding an agent: which account, and how much of each is used", AgentAccount, False), ("CrewMove", "Several agents move to another account", CrewMove, False), ("CrewMoveSmall", "Several agents move to another account, smallest window", lambda: CrewMove(True), True)],
 [("AccountsSuggest", "A Claude account is nearly used up: Nonlinear suggests, as it is at first", AccountsSuggest, False), ("AccountsAuto", "A Claude account is nearly used up: agents move by themselves", AccountsAuto, False),
  ("AccountsAutoDark", "Agents move by themselves, dark", lambda: AccountsAuto(mode="Dark"), False), ("AccountsAutoSmall", "Agents move by themselves, smallest window", lambda: AccountsAuto(True), True)],
 [("UsageFull", "Usage and stats: who could move from an account that is nearly used up", UsageFull, False), ("AccountMove", "The question before they move", AccountMove, False), ("AccountMoved", "Inbox: two agents moved by themselves", AccountMoved, False), ("UsageAccounts", "Usage and stats: tokens by account", UsageAccounts, False),
  ("UsageFullDark", "Usage and stats: who could move, dark", dark("UsageFull", "Usage and stats: who could move, dark"), False)],
]
