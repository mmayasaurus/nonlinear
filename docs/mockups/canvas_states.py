"""The canvas when something comes in between, and without a mouse: a note that isn't sure of its place or lost it,
the list of all things, a canvas on the page of an issue, and a canvas while Nonlinear doesn't answer."""
from kit import *
from accounts import LINK, footer, title
from canvas import HAND, Hand, NOTE2, SMALL, asks, at, buttons, canvas, change, chead, here, key, lock, note, panel, paper, pin, pop, ring, sketch, small, swipe, thing, toolbar, touched, ul, under, words
from daily import GREY, dark, page
from rest import ONBAR, bar
from screens import MUT
import issue as one

NOTE6 = "Can it buzz a little when I press it?"
NOTE7 = "Say “just now” while it’s under a minute."
def fourth(p, h=480):
    """Version 4: the first button has other words, and how long ago it was is gone."""
    return lock(p, asks(p, key("Yes, keep them", 60, True), key("Remove them", 60)), "dusk", 236, h, 30)
def snip(art, x, y, w, h, k, mark=""):
    """A piece of a screen, as it was. `mark`: (x, y, w, h) of what the note was on."""
    m = ring(*mark, "--stuck", r=10) if mark else ""
    return f'<span aria-hidden="true" style="flex: none; position: relative; display: block; width: {w}px; height: {h}px; overflow: hidden; border: 1px solid var(--line); border-radius: 10px"><span style="position: absolute; left: {-x * k:.0f}px; top: {-y * k:.0f}px; display: block; transform: scale({k}); transform-origin: 0 0">{art}{m}</span></span>'
def loose(p, n, x, y, lost=False):
    """A note that isn't sure of its place has a question mark. One that lost it is only an outline."""
    look = "box-sizing: border-box; border: 2px dashed var(--stuck); background: var(--card); color: var(--stuck)" if lost else "background: var(--stuck); color: var(--panel)"
    mark = "" if lost else '<span style="position: absolute; right: -9px; top: -9px; width: 20px; height: 20px; display: grid; place-items: center; border-radius: 10px; background: var(--card); color: var(--prog); box-shadow: 0 0 0 1.5px var(--prog); font-size: 13px; font-weight: 700; line-height: 1">?</span>'
    return f'<button aria-label="Note {n}, {"lost its place" if lost else "not sure of its place"}" style="position: absolute; left: {x}px; top: {y - 30}px; z-index: 1; width: 30px; height: 30px; padding: 0; display: grid; place-items: center; {"" if lost else "border: 0; "}border-radius: 50% 50% 50% 4px; {look}; box-shadow: 0 2px 7px rgba(10, 14, 20, .28); font-size: 14px; font-weight: 700">{n}{mark}</button>'
def lspot(n, lost=False):
    look = "box-sizing: border-box; border: 2px dashed var(--stuck); color: var(--stuck)" if lost else "background: var(--stuck); color: var(--panel)"
    return f'<span style="flex: none; width: 24px; height: 24px; display: grid; place-items: center; border-radius: 50% 50% 50% 4px; {look}; font-size: 13px; font-weight: 700">{n}</span>'
def lnote(p, n, on, text, says, lost=False, now=False):
    c = "--stuck" if lost else "--prog"
    look = "background: var(--soft); --ko: var(--soft); box-shadow: inset 3px 0 0 var(--acc)" if now else ""
    word = f'<strong style="font-size: 14px; color: var({"--ink" if now else c})">{"Lost its place" if lost else "Not sure of its place"}</strong>'
    return f'<li style="display: flex; gap: 11px; padding: 13px 16px; border-bottom: 1px solid var(--line); {look}">{lspot(n, lost)}<div style="flex: 1; min-width: 0; line-height: 1.45"><div style="display: flex; gap: 6px; {SMALL}"><strong>You</strong><span style="{MUT}">{on}</span></div><p style="margin: 2px 0 4px; text-wrap: pretty">{text}</p>{word}<span style="display: block; {SMALL}; {MUT}">{says}</span></div></li>'
def looks(p, now):
    """The notes after a screen has changed: first those that need a look."""
    h = lambda t: f'<h2 style="margin: 0; padding: 12px 16px 9px; border-bottom: 1px solid var(--line); {SMALL}; font-weight: 600; {MUT}">{t}</h2>'
    return panel(p, "Notes", h("2 notes need a look") + ul(lnote(p, 6, "on a button", NOTE6, "The button has other words now.", now=now == 6), lnote(p, 7, "on “8 min ago”", NOTE7, "Those words aren’t there any more.", True, now == 7)) + h("Where they belong") + ul(note(p, 2, "You", "on an area", NOTE2, "Shetland has seen it")), under("When a screen changes, each note looks for its part again. If it isn’t sure, it says so. It never moves without a word."), 3)
def quote(n, t, lost=False):
    return f'<div style="display: flex; align-items: flex-start; gap: 9px; padding: 9px 11px; border-radius: 9px; background: var(--well); --ko: var(--well); line-height: 1.4">{lspot(n, lost)}<span>{t}</span></div>'

# ------------------------------------------------ A note that isn't sure of its place
def CanvasGuess():
    p = Page()
    X, Y = 92, 66
    was = snip(buttons(p, True, True, clock=30), 8, 184, 150, 58, .68, (24, 189, 188, 64))
    now = snip(fourth(p), 8, 178, 150, 58, .68, (24, 183, 188, 64))
    pic = lambda s, t: f'<span style="display: flex; flex-direction: column; gap: 5px; {SMALL}; {MUT}">{s}{t}</span>'
    ask = f'<div style="padding: 15px 16px 14px; display: flex; flex-direction: column; gap: 12px"><h2 style="margin: 0; font-size: 16px; font-weight: 700">Is note 6 still in the right place?</h2>{quote(6, NOTE6)}<div style="display: flex; align-items: center; gap: 10px">{pic(was, "Then, version 3")}<span style="display: flex; margin-top: -20px; {MUT}">{p.ic("chevron", 15)}</span>{pic(now, "Now, version 4")}</div><p style="margin: 0; line-height: 1.45; text-wrap: pretty">No button says “Keep them” any more. This one is in the same spot, so it’s probably the one.</p></div><div style="display: flex; gap: 8px; padding: 11px 16px; border-top: 1px solid var(--line)"><button style="{PRIM}">{p.ic("check", 16)}Yes, here</button><button style="{SEC}">Put it elsewhere</button></div>'
    things = [thing(p, X, Y, "Shetland", "Two big buttons", "Version 4, just now", fourth(p)), touched(p, "Shetland", X - 7, Y + 39, 250, 494, "Shetland changed the words", r=38), pin(p, 2, X + 204, Y + 412), ring(X + 24, Y + 229, 188, 64, "--prog", fill=False).replace("2px solid", "2px dashed", 1), loose(p, 6, X + 196, Y + 262), loose(p, 7, X + 133, Y + 182, True), pop(X + 290, Y + 108, 366, "Is this still the right place?", ask), toolbar(p)]
    return canvas("A note that isn’t sure of its place", p, chead(p, "Answer from the lock screen", here(p, "Shetland", "waits for notes")), things, looks(p, 6))

# ------------------------------------------------ A note that lost its place
def lostcard(p, wide=366, acts=True):
    k = round((wide - 34) / 229, 2)
    was = snip(buttons(p, True, True, clock=30), 4, 90, wide - 34, round(71 * k), k, (54, 117, 74, 22))
    foot = f'<div style="display: flex; gap: 8px; padding: 11px 16px; border-top: 1px solid var(--line)"><button style="{PRIM}">Put it elsewhere</button><button style="{SEC}">{p.ic("check", 16)}Settle it</button></div>' if acts else ""
    return f'<div style="padding: 15px 16px 14px; display: flex; flex-direction: column; gap: 12px"><h2 style="margin: 0; font-size: 16px; font-weight: 700">Note 7 lost its place</h2>{quote(7, NOTE7, True)}<span style="display: flex; flex-direction: column; gap: 5px; {SMALL}; {MUT}">{was}As it was in version 3</span><p style="margin: 0; line-height: 1.45; text-wrap: pretty">“8 min ago” isn’t in version 4. The note stays at its old spot, and nothing of it is lost.</p></div>{foot}'
def CanvasLost():
    p = Page()
    X, Y = 92, 66
    things = [thing(p, X, Y, "Shetland", "Two big buttons", "Version 4, just now", fourth(p)), pin(p, 2, X + 204, Y + 412), loose(p, 6, X + 196, Y + 262), loose(p, 7, X + 133, Y + 182, True), pop(X + 290, Y + 84, 366, "Note 7 lost its place", lostcard(p)), toolbar(p)]
    return canvas("A note that lost its place", p, chead(p, "Answer from the lock screen", here(p, "Shetland", "waits for notes")), things, looks(p, 7))
def CanvasPlace():
    """Putting it elsewhere: what is under the pointer lights up, and one press puts the note there."""
    p = Page()
    X, Y = 40, 72
    hint = f'<div role="status" style="position: absolute; left: 16px; right: 16px; top: 14px; z-index: 2; display: flex; align-items: center; gap: 10px; height: 44px; box-sizing: border-box; padding: 0 6px 0 14px; border-radius: 11px; background: var(--acc); --ko: var(--acc); color: var(--onacc)">{p.ic("point", 18)}<strong style="flex: 1">Press the part that note 7 is about</strong><button style="{BTN}; height: 32px; border: 1px solid currentColor; background: none; color: inherit">Leave it where it was</button></div>'
    hand = '<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" style="position: absolute; left: 0; top: 0"><path d="M5 3.500l13.500 7.300-5.900 1.700-2.700 5.700z" fill="var(--ink)" stroke="var(--card)" stroke-width="1.600" stroke-linejoin="round"></path></svg>'
    things = [thing(p, X, Y, "Shetland", "Two big buttons", "Version 4", fourth(p, 374)), ring(X + 19, Y + 140, 198, 38, tag="The name, “Jacob asks”"), at(X + 128, Y + 158, hand, 26, 26, "z-index: 2"), loose(p, 7, X + 150, Y + 206, True), at(X + 392, Y + 14, f'<div style="{POP}; padding: 0; border-radius: 12px">{lostcard(p, 268, False)}</div>', 268), toolbar(p, "Note", tight=True, zoom="65%")]
    return canvas("Putting a note elsewhere, smallest window", p, chead(p, "Answer from the lock screen", tight=True, right=""), [hint] + things, tight=True)

# ------------------------------------------------ The list of all things
def thingrow(p, ic, name, kind, face="", level=0, state="", on=False, n="", more="", mark=""):
    """`state`: "open" or "shut", for a screen with parts. `on`: the keyboard is here."""
    turn = {"open": "; transform: rotate(90deg)", "shut": ""}.get(state)
    arrow = f'<span style="flex: none; width: 14px; display: flex; {MUT}">' + (f'<span style="display: flex{turn}">{p.ic("chevron", 12)}</span>' if state else "") + "</span>"
    look = "background: var(--sel); --ko: var(--sel); box-shadow: inset 0 0 0 2px var(--acc)" if on else ""
    ex = f' aria-expanded="{"true" if state == "open" else "false"}"' if state else ""
    return f'<li role="treeitem" aria-level="{level + 1}" aria-selected="{"true" if on else "false"}"{ex} tabindex="{0 if on else -1}" style="position: relative; display: flex; align-items: center; gap: 8px; min-height: {32 if level else 36}px; padding: 0 10px 0 {8 + level * 24}px; border-radius: 8px; {look}">{arrow}{p.ic(ic, 16, MUT) if ic else ""}<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap"><span style="font-weight: {600 if not level else 500}">{name}</span> <span style="{SMALL}; color: var({"--ink" if on else "--mut"})">{kind}</span></span>{mark}{p.av(face, 20) if face else ""}{more}</li>'
def dotnote(n): return f'<span role="img" aria-label="Note {n}" style="flex: none; width: 20px; height: 20px; display: grid; place-items: center; border-radius: 50% 50% 50% 3px; background: var(--stuck); color: var(--panel); {SMALL}; font-weight: 700">{n}</span>'
def thinglist(p, at_="keep", menu=""):
    tools = f'<div style="flex: none; display: flex; gap: 8px; padding: 11px 12px 8px"><span role="searchbox" aria-label="Find a thing" style="flex: 1; display: flex; align-items: center; gap: 8px; height: 32px; box-sizing: border-box; padding: 0 10px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); --ko: var(--card); {MUT}">{p.ic("search", 15)}Find a thing</span><button aria-haspopup="menu" style="{SEC}; padding: 0 10px">{p.ic("plus", 15)}Add</button></div>'
    parts = [("Clock", "words", ""), ("The question", "words", ""), ("“Keep them”", "button", dotnote(6)), ("“Remove them”", "button", "")]
    rows = [thingrow(p, "mock", "Two big buttons", "screen", "Shetland", state="open")] + [thingrow(p, "", n, k, level=1, on=at_ == "keep" and "Keep" in n, mark=m) for n, k, m in parts]
    rows += [thingrow(p, "mock", "Swipe to answer", "screen", "Niddy", state="shut", mark=dotnote(2)), thingrow(p, "write", "My idea", "drawn by hand", "Fred", on=at_ == "idea", more=menu), thingrow(p, "text", "“big enough for my thumb!”", "", "Fred"), thingrow(p, "shape", "“one hand, no reading glasses”", "box", "Fred"), thingrow(p, "write", f'<button style="{LINK}; font-size: 14px">Give it a name</button>', "drawn by hand", "Fred")]
    return tools + f'<ul role="tree" aria-label="Everything on this canvas" style="list-style: none; margin: 0; padding: 2px 8px 10px">{"".join(rows)}</ul>'
def CanvasList():
    p = Page()
    X, Y = 56, 60
    pen = Hand(870, 760, 71)
    pen.text(690, 440, "big enough for", 17, "--stuck", turn=-3).text(696, 464, "my thumb!", 17, "--stuck", turn=-3)
    memo = Hand(150, 84, 73); memo.box(3, 3, 144, 78, 10).text(75, 36, "one hand,", 15, mid=True).text(75, 59, "no reading glasses", 13.5, mid=True)
    speaks = f'<div role="note" style="padding: 10px 16px 12px; border-radius: 12px; background: #16191C; color: #FFFFFF; box-shadow: 0 10px 28px rgba(10, 14, 20, .3)"><span style="display: flex; align-items: center; gap: 7px; {SMALL}; color: #B9C2C8">What VoiceOver says</span><span style="display: block; margin-top: 2px; font-size: 16px; line-height: 1.4">“Keep them, button. Part 3 of 4 of Two big buttons, a screen by Shetland. One open note.”</span></div>'
    things = [thing(p, X, Y, "Shetland", "Two big buttons", "Version 3", buttons(p, True, True, clock=30)), ring(X + 24, Y + 235, 188, 64, tag="Button “Keep them”"), pin(p, 6, X + 196, Y + 292), thing(p, 442, Y, "Niddy", "Swipe to answer", "Version 1", swipe(p)), pin(p, 2, 442 + 134, Y + 290),
              at(712, 122, sketch(.6)), at(712, 84, f'<span style="{HAND}; font-size: 19px">my idea</span>'), at(0, 0, pen.svg()), at(700, 494, memo.svg("A box with the words: one hand, no reading glasses")), at(56, 640, speaks, 622), toolbar(p)]
    k = lambda keys, t: f'<div style="display: flex; align-items: center; gap: 10px; min-height: 26px"><span style="flex: none; width: 58px; display: flex">{kbd(*keys)}</span><span>{t}</span></div>'
    keys = f'<section aria-label="Keys" style="flex: none; margin-top: auto; padding: 12px 16px 14px; border-top: 1px solid var(--line); {SMALL}"><h2 style="margin: 0 0 6px; font-size: 13px; font-weight: 600; {MUT}">With the keyboard</h2>{k("↑↓", "Go through the list")}{k("→←", "Open and close a screen")}{k(["N"], "Write a note on it")}{k(["⏎"], "Name it, move it, and more")}{k(["F6"], "On to the notes, then the canvas")}</section>'
    return canvas("The list of all things on a canvas", p, chead(p, "Answer from the lock screen"), things, panel(p, "Things", thinglist(p) + keys, notes=2, things=True))
def CanvasListSmall():
    p = Page()
    m = f'<div role="menu" aria-label="My idea" style="{POP}; position: absolute; z-index: 3; left: 36px; top: 38px; width: 262px">{menuline(p.ic("comment", 17), "Write a note", kbd("N"))}{menuline(p.ic("text", 17), "Give it another name")}{menuline(p.ic("point", 17), "Move it", kbd("←", "↑", "↓", "→"), on=True)}{menuline(p.ic("docs", 17), "Make a copy")}<div style="margin: 5px 3px; border-top: 1px solid var(--line)"></div>{menuline(p.ic("trash", 17), "Put it in the trash")}</div>'
    things = [at(36, 62, sketch(.92)), at(38, 22, f'<span style="{HAND}; font-size: 21px">my idea</span>'), ring(28, 56, 228, 418, fill=False, r=30), thing(p, 340, 12, "Shetland", "Two big buttons", "Version 3", buttons(p, True, True, h=410, clock=30)), toolbar(p, tight=True, zoom="65%")]
    return canvas("The list of all things, with what can be done, smallest window", p, chead(p, "Answer from the lock screen", wide=True), things, panel(p, "Things", thinglist(p, "idea", m), notes=2, things=True), tight=True, wide=True)

# ------------------------------------------------ A canvas on the page of an issue
def CanvasIssue():
    p = Page()
    k = .4
    pale = lambda art: f'<span style="opacity: .5">{art}</span>'
    seal = f'<span style="position: absolute; right: -9px; top: -9px; width: 26px; height: 26px; display: grid; place-items: center; border-radius: 13px; background: var(--done); color: var(--panel); --ko: var(--done); box-shadow: 0 0 0 2px var(--card)">{p.ic("check", 16)}</span>'
    best = f'<span style="position: relative; display: block">{small(buttons(p, True, True, clock=30), 240, 484, k)}{seal}</span>'
    strip = f'<a href="CanvasVersions.dc.html" aria-label="Open the canvas" style="flex: none; width: 366px; box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 16px; padding: 10px 0; background: radial-gradient(circle, var(--line) 1px, transparent 1.2px) 8px 8px / 16px 16px var(--well); --ko: var(--well); border-right: 1px solid var(--line)">{best}{pale(small(swipe(p), 240, 484, k * .84))}{pale(small(sketch(), 232, 442, k * .9))}</a>'
    red = '<span style="flex: none; width: 9px; height: 9px; border-radius: 50% 50% 50% 2px; background: var(--stuck)"></span>'
    info = f'<div style="flex: 1; min-width: 0; box-sizing: border-box; padding: 16px 18px; display: flex; flex-direction: column; gap: 9px"><h3 style="margin: 0; font-size: 15px; font-weight: 700">Answer from the lock screen</h3><span style="display: flex; gap: 8px; line-height: 1.4"><span style="display: flex; padding-top: 1px">{p.ic("check", 17, "color: var(--done)")}</span><span>You picked <strong>Two big buttons</strong>, version 3.<br><span style="{MUT}">“It’s hard to get wrong, even half asleep.”</span></span></span><span style="display: flex; align-items: center; gap: 8px"><span style="width: 17px; display: flex; justify-content: center">{red}</span>2 open notes</span><span style="flex: 1"></span><span style="display: flex; align-items: center; gap: 4px">{p.av("Fred", 22)}{p.av("Shetland", 22)}{p.av("Niddy", 22)}<span style="flex: 1"></span><a href="CanvasVersions.dc.html" style="{SEC}; height: 30px">Open</a></span></div>'
    card_ = f'<div style="display: flex; margin-top: 8px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); --ko: var(--card); overflow: hidden">{strip}{info}</div>'
    also = f'<a href="CanvasAll.dc.html" style="display: flex; align-items: center; gap: 10px; min-height: 38px; margin-top: 4px; padding: 0 4px">{p.ic("shape", 17, MUT)}<span style="flex: 1; font-weight: 500">How an answer travels</span><span style="{SMALL}; {MUT}">Boxes and arrows, December 22</span>{p.av("Jacob", 20)}</a>'
    text = "When an agent needs a yes or a no, the phone shows its question on the lock screen. One press answers it, without opening the app."
    left = [one.top_(p, False, 18, text=text, part=False), f'<section>{one.head("Canvases", "", one.add(p, "New canvas"))}{card_}{also}</section>',
            f'<section>{one.head("Done means", "0 of 2 shown to work", one.add(p, "Add a line"))}{one.ul([one.meansline(p, False, "A question is answered without unlocking the phone", "Not shown yet"), one.meansline(p, False, "It looks like the screen that was picked", "Not shown yet")])}</section>',
            one.activity(p, [one.day_("Today"), one.small_(p, "Fred", "You started the canvas “Answer from the lock screen”", "2:31 PM"), one.small_(p, "Shetland", "Shetland changed the canvas 6 times", "2:44 PM"), one.small_(p, "Fred", "You picked “Two big buttons”", "2:47 PM")])]
    face = f'<span style="width: 44px; height: 44px; display: grid; place-items: center; border-radius: 13px; background: var(--panel); --ko: var(--panel)">{p.ic("nobody", 26, MUT)}</span>'
    who = one.has(p, False, face, "Nobody has it", "An agent can claim it", "Whoever takes it gets the picked screen and the open notes along.", one.act("Give it to…"))
    none = lambda t: one.value(t, empty=True)
    rows = [one.prop("Status", one.value(p.st("todo") + "To do")), one.prop("Priority", one.value(p.pri("high") + "High")), one.prop("Owner", one.value(p.av("Shetland", 20) + "Shetland")), one.prop("Labels", none("None")), one.prop("Due", none("No date")), one.prop("Type", one.value("Feature")),
            one.prop("Project", one.value(wave("--rev", 17) + "Phone app")), one.prop("Checked by", one.value("You"))]
    crumb = one.crumb(p, 18).replace("Claims and status", "Phone app")
    return paper(page("A canvas on the page of an issue", p, sidebar(p, "Phone app") + main(one.whole(p, crumb, left, [who, f'<dl style="margin: 0">{"".join(rows)}</dl>'], False))))

# ------------------------------------------------ While Nonlinear doesn't answer
def gone(p, small_=False):
    t = "You can go on drawing. It is saved when Nonlinear is back." if small_ else "You can go on drawing and writing. It stays in this window, and is saved as soon as Nonlinear is back."
    return bar(p, "--prog", "away", "Nonlinear doesn’t answer", t, f'<button style="{ONBAR}">Try now</button>')
def unsaved(p, n): return f'<span style="display: inline-flex; align-items: center; gap: 5px; color: var(--prog); font-weight: 600">{p.ic("away", 14)}{n} not saved yet</span>'
def waits(p, x, y): return at(x, y, f'{p.ic("away", 14, "color: var(--prog)")}Not saved yet', more=f"display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px 0 7px; border: 1px solid var(--line); border-radius: 13px; background: var(--card); --ko: var(--card); {SMALL}; font-weight: 600; white-space: nowrap; box-shadow: 0 3px 10px rgba(10, 14, 20, .12)")
def CanvasNoAnswer():
    p = Page()
    X, Y = 92, 42
    pen = Hand(870, 720, 83)
    pen.loop(X + 64, Y + 93, 108, 40).arrow(430, 116, X + 180, Y + 110, .12, "--stuck", 2.2).text(438, 122, "or no clock at all?", 21, "--stuck", turn=-2)
    write = f'<div style="display: flex; align-items: center; gap: 9px; padding: 12px 14px 0"><span style="flex: none; width: 24px; height: 24px; display: grid; place-items: center; border-radius: 50% 50% 50% 4px; background: var(--stuck); color: var(--panel); {SMALL}; font-weight: 700">8</span><strong style="flex: 1">Button “Remove them”</strong></div><div style="padding: 10px 14px 13px; display: flex; flex-direction: column; gap: 10px">{words("Ask me once more before it removes anything.", 62)}<span role="status" style="display: flex; align-items: center; gap: 7px; {SMALL}">{p.ic("away", 15, "color: var(--prog)")}Kept only in this window until Nonlinear answers</span><div style="display: flex; align-items: center; gap: 8px"><span style="flex: 1; {SMALL}; {MUT}">Shetland hears it then.</span><button style="{PRIM}; height: 30px; padding: 0 10px">Add note</button></div></div>'
    things = [thing(p, X, Y, "Shetland", "Two big buttons", "Version 3", buttons(p, True, True, clock=30)), at(0, 0, pen.svg()), waits(p, 440, 140), ring(X + 24, Y + 304, 188, 64), pop(X + 262, Y + 246, 334, "A new note", write), toolbar(p, "Draw by hand")]
    can = lambda t: f'<li style="display: flex; gap: 9px; line-height: 1.4">{p.ic("check", 17, "color: var(--done)")}<span>{t}</span></li>'
    not_ = lambda t: f'<li style="display: flex; gap: 9px; line-height: 1.4">{p.ic("away", 17, "color: var(--prog)")}<span>{t}</span></li>'
    h = lambda t: f'<h2 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">{t}</h2>'
    lst = 'style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px"'
    said_ = f'<section style="padding: 14px 16px; border-bottom: 1px solid var(--line)">{h("This still works")}<ul {lst}>{can("Draw, write and move things")}{can("Undo what you did yourself")}{can("Read every note and every change")}</ul></section><section style="padding: 14px 16px; border-bottom: 1px solid var(--line)">{h("This waits")}<ul {lst}>{not_("Agents: they see what you did afterward")}{not_("Pick, settle, take back, turn into issues")}</ul></section>'
    w = lambda: f'<span style="display: block; margin-top: 2px; {SMALL}; font-weight: 600; color: var(--prog)">Not saved yet</span>'
    side = panel(p, "Changes", said_ + ul(change(p, "You", "Wrote “or no clock at all?”", "Just now", more=w()), change(p, "You", "Drew a loop and an arrow.", "1 min ago", more=w()), change(p, "Shetland", "Made both buttons taller, for note 3.", "2:44 PM")), notes=2)
    head = chead(p, "Answer from the lock screen", f'<span style="display: flex; align-items: center; gap: 7px; margin-right: 4px; {SMALL}; {MUT}"><span style="display: flex; opacity: .55; filter: grayscale(1)">{p.av("Shetland", 22)}</span>Nothing new since 2:44 PM</span>', saved=unsaved(p, "2 changes"), right=f'<button {GREY}{SEC}">{p.ic("mine", 16)}Turn into issues</button>')
    return canvas("A canvas while Nonlinear doesn’t answer", p, head, things, side, top=gone(p))
def CanvasNoAnswerClose():
    p = Page()
    X, Y = 40, 12
    pen = Hand(700, 520, 83)
    pen.loop(X + 64, Y + 93, 108, 40).arrow(398, 106, X + 180, Y + 110, .12, "--stuck", 2.2).text(406, 112, "or no clock at all?", 20, "--stuck", turn=-2)
    things = [thing(p, X, Y, "Shetland", "Two big buttons", "Version 3", buttons(p, True, True, h=400, clock=30)), at(0, 0, pen.svg()), toolbar(p, "Draw by hand", tight=True, zoom="65%")]
    line = lambda ic, t: f'<li style="display: flex; gap: 10px; line-height: 1.45">{ic}<span>{t}</span></li>'
    lines = f'<ul style="list-style: none; margin: 0; padding: 14px 20px 18px; display: flex; flex-direction: column; gap: 9px">{line(p.ic("write", 18, MUT), "A loop, an arrow and “or no clock at all?”")}{line(p.ic("comment", 18, MUT), "Note 8, on the button “Remove them”")}</ul>'
    d = dialog("Close this window?", 480, title("Close this window?", "Nonlinear doesn’t answer, so this isn’t saved yet. If you close the window now, it is lost.") + lines + footer("Everything else is safe.", "Close it anyway", f'<button style="{PRIM}">Keep it open</button>'))
    head = chead(p, "Answer from the lock screen", tight=True, right=f'<span style="{SMALL}">{unsaved(p, "3 changes")}</span>')
    return canvas("Closing the window before it is saved, smallest window", p, head, things, tight=True, top=gone(p, True), over=veil(d, 146))

G = [
 [("CanvasGuess", "A note that isn’t sure of its place", CanvasGuess, False), ("CanvasLost", "A note that lost its place", CanvasLost, False), ("CanvasPlace", "Putting a note elsewhere, smallest window", CanvasPlace, True)],
 [("CanvasList", "The list of all things, for the keyboard and VoiceOver", CanvasList, False), ("CanvasIssue", "A canvas on the page of an issue", CanvasIssue, False), ("CanvasListSmall", "The list of all things, smallest window", CanvasListSmall, True)],
 [("CanvasNoAnswer", "A canvas while Nonlinear doesn’t answer", CanvasNoAnswer, False), ("CanvasNoAnswerDark", "A canvas while Nonlinear doesn’t answer, dark", lambda: paper(dark("CanvasNoAnswer", "A canvas while Nonlinear doesn’t answer, dark")()), False), ("CanvasNoAnswerClose", "Closing the window before it is saved, smallest window", CanvasNoAnswerClose, True)],
]
