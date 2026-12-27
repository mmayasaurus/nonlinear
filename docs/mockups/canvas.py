"""The canvas: a page where the owner and the agents sketch, mark spots, write notes and talk."""
import math, random
from kit import *
from accounts import LINK, QUIET, footer, title
from chats import SMALL, gridtool, said, step, tool
from daily import CARET, DOWN, dark, page, seg
from needs_you import WORK, work
from screens import MUT

HAND = "font-family: 'Shantell Sans', 'Chalkboard SE', 'Comic Sans MS', cursive"
HANDFONT = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Shantell+Sans:wght@400;600&display=swap">'
def paper(html):
    """The page also loads the font of what is written by hand."""
    return html.replace(FONT, FONT + HANDFONT, 1)
def tinted(c, much): return f"color-mix(in srgb, var({c}) {much}%, transparent)"
def at(x, y, inner, w="", h="", more=""):
    """Something at a place of its own on the canvas."""
    size = (f"; width: {w}px" if w else "") + (f"; height: {h}px" if h else "")
    return f'<div style="position: absolute; left: {x}px; top: {y}px{size}; {more}">{inner}</div>'

# ------------------------------------------------ Drawn by hand
class Hand:
    """Strokes that shake a little, the same way each time."""
    def __init__(s, w, h, seed=1): s.w, s.h, s.r, s.out = w, h, random.Random(seed), []
    def n(s, a): return s.r.uniform(-a, a)
    def path(s, d, c="--ink", w=1.9, fill="none"):
        s.out.append(f'<path d="{d}" fill="{fill}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round" style="stroke: var({c})"></path>'); return s
    def line(s, x1, y1, x2, y2, c="--ink", w=1.9, a=1.5):
        mx, my = (x1 + x2) / 2 + s.n(a * 1.6), (y1 + y2) / 2 + s.n(a * 1.6)
        return s.path(f"M{x1 + s.n(a):.1f} {y1 + s.n(a):.1f}Q{mx:.1f} {my:.1f} {x2 + s.n(a):.1f} {y2 + s.n(a):.1f}", c, w)
    def box(s, x, y, w, h, r=10, c="--ink", sw=1.9, hatch=False):
        if hatch:
            i = 7
            while i < w + h - 6:
                a, b = (i, 0) if i <= w - 4 else (w - 4, i - w + 4)
                e, f = (0, i) if i <= h - 4 else (i - h + 4, h - 4)
                s.line(x + max(a, 3), y + max(b, 3), x + max(e, 3), y + max(f, 3), "--acc", 1.2, .7); i += 9
        for _ in range(2):  # twice, as a hand does
            q = lambda v: v + s.n(1.3)
            s.path(f"M{q(x + r):.1f} {q(y):.1f}L{q(x + w - r):.1f} {q(y):.1f}Q{x + w:.1f} {y:.1f} {q(x + w):.1f} {q(y + r):.1f}L{q(x + w):.1f} {q(y + h - r):.1f}Q{x + w:.1f} {y + h:.1f} {q(x + w - r):.1f} {q(y + h):.1f}L{q(x + r):.1f} {q(y + h):.1f}Q{x:.1f} {y + h:.1f} {q(x):.1f} {q(y + h - r):.1f}L{q(x):.1f} {q(y + r):.1f}Q{x:.1f} {y:.1f} {q(x + r + 3):.1f} {q(y):.1f}", c, sw)
        return s
    def loop(s, x, y, w, h, c="--stuck", sw=2.6):
        """Once around something, and a little further than where it began."""
        cx, cy, rx, ry = x + w / 2, y + h / 2, w / 2, h / 2
        k = .5523; j = lambda v: v + s.n(3)
        return s.path(f"M{cx - rx * .35:.1f} {cy - ry * 1.04:.1f}C{j(cx + rx * .5):.1f} {j(cy - ry * 1.1):.1f} {j(cx + rx):.1f} {j(cy - ry * k):.1f} {cx + rx:.1f} {cy + 2:.1f}S{j(cx + rx * k):.1f} {j(cy + ry):.1f} {cx:.1f} {cy + ry:.1f}S{j(cx - rx):.1f} {j(cy + ry * k):.1f} {cx - rx:.1f} {cy:.1f}S{j(cx - rx * .6):.1f} {cy - ry * .98:.1f} {cx + rx * .12:.1f} {cy - ry * .9:.1f}", c, sw)
    def arrow(s, x1, y1, x2, y2, bend=0, c="--ink", w=1.9):
        mx, my = (x1 + x2) / 2 - (y2 - y1) * bend, (y1 + y2) / 2 + (x2 - x1) * bend
        s.path(f"M{x1} {y1}Q{mx:.1f} {my:.1f} {x2} {y2}", c, w)
        g = math.atan2(y2 - my, x2 - mx)
        for d in (2.62, -2.55): s.line(x2, y2, x2 + 13 * math.cos(g + d), y2 + 13 * math.sin(g + d), c, w, .5)
        return s
    def words(s, x, y, w, c="--mut"):
        """A wavy line, where words will be."""
        d, i = f"M{x} {y + s.n(1):.1f}", 0
        while i < w - 8: d += f"q4 {-4 + s.n(1.2):.1f} 8 {s.n(1):.1f}"; i += 8
        return s.path(d, c, 1.6)
    def text(s, x, y, t, size=17, c="--ink", mid=False, turn=0):
        s.out.append(f'<text x="{x}" y="{y}" {"text-anchor=\"middle\"" if mid else ""} {f"transform=\"rotate({turn} {x} {y})\"" if turn else ""} style="{HAND}; font-size: {size}px; fill: var({c})">{t}</text>'); return s
    def svg(s, label="", scale=1):
        return f'<svg width="{s.w * scale:g}" height="{s.h * scale:g}" viewBox="0 0 {s.w} {s.h}" {f"role=\"img\" aria-label=\"{label}\"" if label else "aria-hidden=\"true\""} style="display: block; overflow: visible">{"".join(s.out)}</svg>'

def sketch(scale=1):
    """What the owner drew: a phone, a question, two big buttons."""
    h = Hand(230, 440, 4)
    h.box(4, 4, 222, 432, 30, sw=2.3).line(92, 20, 138, 20)
    h.text(115, 82, "2:47", 40, mid=True)
    h.box(20, 120, 190, 220, 14)
    h.path("M34 146a11 11 0 1 0 22 0a11 11 0 1 0 -22 1").text(64, 152, "Jacob asks", 17)
    h.words(36, 178, 150).words(36, 194, 104)
    h.box(34, 212, 162, 50, 10, hatch=True).box(34, 274, 162, 50, 10)
    h.out.append('<rect x="92" y="226" width="46" height="22" rx="6" style="fill: var(--well)"></rect>')
    h.text(115, 243, "yes", 19, mid=True).text(115, 305, "no", 19, mid=True)
    return h.svg("A sketch by hand: a phone with a question and two big buttons", scale)

# ------------------------------------------------ Screens that agents made
WALL = {"dusk": ("#46647F", "#2B4059", "#3C3A5A", "#26364A", "#1F2D3D"), "moss": ("#4F7268", "#2E4B47", "#28433F", "#213A36", "#1A2F2C"), "clay": ("#8A5F57", "#5A3F4B", "#43324A", "#3B2B3F", "#302334")}
def lock(p, inner, wall="dusk", w=236, h=480, clock=40, gap=16):
    """A phone's lock screen. Its colors are its own, so they stay when the app is dark."""
    a, b, c, hill, near = WALL[wall]
    flock = "".join(f'<g transform="translate({x} {y})" fill="#F3EFE6"><circle cx="0" cy="0" r="4"></circle><circle cx="5" cy="-1" r="4"></circle><circle cx="9" cy="1" r="3.4"></circle><circle cx="13" cy="-1.5" r="2.4" fill="#2A2430"></circle></g>' for x, y in ((46, 74), (150, 58), (178, 78)))
    land = f'<svg viewBox="0 0 236 130" preserveAspectRatio="none" aria-hidden="true" style="position: absolute; left: 0; bottom: 0; width: 100%; height: 27%"><path d="M0 70C40 38 82 34 124 56s78 14 112-8v82H0z" fill="{hill}"></path><path d="M0 98c50-26 96-18 134-6s70 8 102-10v48H0z" fill="{near}"></path>{flock}</svg>'
    return f'<div style="position: relative; box-sizing: border-box; width: {w}px; height: {h}px; padding: 26px 12px 14px; border: 3px solid #11161B; border-radius: 32px; background: linear-gradient(168deg, {a}, {b} 48%, {c}); box-shadow: 0 0 0 1px var(--line), 0 8px 22px rgba(10, 14, 20, .13); color: #FFFFFF; overflow: hidden">{land}<div style="position: relative; display: flex; flex-direction: column; gap: {gap}px"><div style="text-align: center; line-height: 1.1"><span style="{SMALL}">Saturday, December 26</span><div style="font-size: {clock}px; font-weight: 600">2:47</div></div>{inner}</div></div>'
def asks(p, *rows, when="", quiet=False):
    """The question of an agent, as a card on the lock screen."""
    under = f'<span style="display: block; font-size: 13px; font-weight: 400; color: #59626A">{when}</span>' if when else ""
    return f'<div style="box-sizing: border-box; padding: 11px; border-radius: 17px; background: #F7F8F8; color: #1D2226; display: flex; flex-direction: column; gap: 9px"><span style="display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; line-height: 1.25">{p.av("Jacob", 26)}<span>Jacob asks{under}</span></span><span style="font-size: 14px; font-weight: 600; line-height: 1.3">Keep answered questions for a day?</span>{"".join(rows)}</div>'
def key(t, h=44, on=False, more=""):
    return f'<span style="position: relative; box-sizing: border-box; display: grid; place-items: center; height: {h}px; border-radius: 10px; font-size: 14px; font-weight: 600; {"background: #2E4A86; color: #FFFFFF" if on else "border: 1px solid #C6CDD2; background: #FFFFFF; color: #1D2226"}; {more}">{t}</span>'
def buttons(p, tall=False, later=False, w=236, h=480, clock=40, words="Remove them", press=""):
    n = 60 if tall else 40
    return lock(p, asks(p, key("Keep them", n, True, press), key(words, n), when="8 min ago" if later else ""), "dusk", w, h, clock)
def swipe(p, w=236, h=480):
    row = '<span style="display: flex; justify-content: space-between; font-size: 13px; font-weight: 600"><span style="color: #9A2F28">← Remove</span><span style="color: #25613B">Keep →</span></span>'
    track = '<span style="position: relative; display: block; height: 42px; border-radius: 21px; background: linear-gradient(90deg, #F0D5D2, #ECEFF1 50%, #CFE5D6)"><span style="position: absolute; left: 50%; top: 4px; width: 34px; height: 34px; margin-left: -17px; border-radius: 17px; background: #FFFFFF; box-shadow: 0 1px 5px rgba(10, 14, 20, .3)"></span></span>'
    return lock(p, asks(p, track, row), "moss", w, h)
def together(p, w=236, h=480):
    q = lambda n, t: f'<div style="padding: 9px 10px; border-radius: 14px; background: #F7F8F8; color: #1D2226; display: flex; align-items: center; gap: 9px; font-size: 13px; line-height: 1.3">{p.av(n, 24)}<span>{t}</span></div>'
    return lock(p, f'<div style="display: flex; flex-direction: column; gap: 7px">{q("Jacob", "Keep answered questions?")}{q("Weld", "Keep trying the import?")}{q("Romney", "Thin or medium line?")}{key("Take every agent’s pick", 42, True)}</div>', "clay", w, h)
def half(p, w=236, h=480):
    """A screen that is only just being made."""
    bar = lambda wide, t=10: f'<span style="display: block; width: {wide}; height: {t}px; border-radius: 5px; background: {tinted("--mut", 24)}"></span>'
    return f'<div style="box-sizing: border-box; width: {w}px; height: {h}px; padding: 34px 16px; border: 2px dashed var(--mut); border-radius: 32px; background: var(--card); display: flex; flex-direction: column; align-items: center; gap: 13px">{bar("46%")}{bar("62%", 30)}<div style="align-self: stretch; margin-top: 8px; padding: 14px; border-radius: 16px; background: var(--well); display: flex; flex-direction: column; gap: 11px">{bar("70%")}{bar("92%")}{bar("100%", 42)}</div></div>'
def small(inner, w, h, k):
    """A picture of something, smaller."""
    return f'<div aria-hidden="true" style="flex: none; width: {w * k:.0f}px; height: {h * k:.0f}px; overflow: hidden"><div style="width: {w}px; height: {h}px; transform: scale({k}); transform-origin: 0 0">{inner}</div></div>'

# ------------------------------------------------ What lies on the canvas
def thing(p, x, y, who, name, note, art, w=236, tail=""):
    """A screen with its name above it, and who made it."""
    head = f'<div style="display: flex; align-items: center; gap: 8px; height: 38px; margin: -6px 0 14px; line-height: 1.25; white-space: nowrap">{p.av(who, 28)}<span style="flex: 1; min-width: 0"><span style="font-weight: 700">{name}</span><br><span style="{SMALL}; {MUT}">{note}</span></span>{tail}</div>'
    return at(x, y, head + art, w)
def pin(p, n, x, y, state="open"):
    """A note's number. Its corner is the spot."""
    look = {"open": "background: var(--stuck); color: var(--panel)", "did": "background: var(--card); --ko: var(--card); box-sizing: border-box; border: 2px solid var(--done); color: var(--done)", "settled": f"background: var(--sel); color: var(--mut)"}[state]
    says = {"open": "open", "did": "done, look", "settled": "settled"}[state]
    return f'<button aria-label="Note {n}, {says}" style="position: absolute; left: {x}px; top: {y - 30}px; z-index: 1; width: 30px; height: 30px; padding: 0; display: grid; place-items: center; border: 0; border-radius: 50% 50% 50% 4px; {look}; box-shadow: 0 2px 7px rgba(10, 14, 20, .28); font-size: 14px; font-weight: 700">{p.ic("check", 16) if state == "did" else n}</button>'
def spot(p, n, state="open"):
    """The same mark in a list."""
    look = {"open": "background: var(--stuck); color: var(--panel)", "did": "background: none; --ko: var(--panel); box-sizing: border-box; border: 2px solid var(--done); color: var(--done)", "settled": "background: var(--sel); color: var(--mut)"}[state]
    return f'<span style="flex: none; width: 24px; height: 24px; display: grid; place-items: center; border-radius: 50% 50% 50% 4px; {look}; font-size: 13px; font-weight: 700">{n}</span>'
def ring(x, y, w, h, c="--acc", tag="", r=12, fill=True):
    """A frame around one part, with its name beside it, so that it hides nothing."""
    t = f'<span style="position: absolute; left: calc(100% + 4px); top: 0; padding: 1px 7px 2px; border-radius: 5px; background: var({c}); color: var({"--onacc" if c == "--acc" else "--panel"}); {SMALL}; font-weight: 600; white-space: nowrap">{tag}</span>' if tag else ""
    return at(x, y, t, w, h, f"box-sizing: border-box; border: 2px solid var({c}); border-radius: {r}px; {f'background: {tinted(c, 9)}' if fill else ''}; box-shadow: 0 0 0 1.5px rgba(255, 255, 255, .7)")
def touched(p, who, x, y, w, h, says, more="", r=20):
    """A soft frame in an agent's color, around what it has just changed."""
    c = AV[who][1]
    tag = f'<span style="position: absolute; left: 50%; top: 100%; transform: translate(-50%, -50%); display: flex; align-items: center; gap: 7px; height: 32px; padding: 0 {5 if more else 12}px 0 5px; border-radius: 16px; background: {c}; color: #1D2226; {SMALL}; font-weight: 600; white-space: nowrap; box-shadow: 0 3px 10px rgba(10, 14, 20, .2)">{p.av(who, 22)}{says}{more}</span>'
    return at(x, y, tag, w, h, f"box-sizing: border-box; border: 2.5px solid {c}; border-radius: {r}px; box-shadow: 0 0 0 5px color-mix(in srgb, {c} 32%, transparent); pointer-events: none")
def back(t="Take back"):
    return f'<button style="height: 24px; padding: 0 10px; border: 0; border-radius: 12px; background: rgba(255, 255, 255, .72); color: #1D2226; {SMALL}; font-weight: 600">{t}</button>'
def bar(p, x, y, *items):
    """What can be done with the screen that is selected."""
    return at(x, y, "".join(items), more="z-index: 2; display: flex; align-items: center; gap: 2px; padding: 4px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); box-shadow: 0 6px 18px rgba(10, 14, 20, .14); white-space: nowrap")
def act(p, ic, t, menu=False, bold=False):
    lead = p.ic(ic, 15, "" if bold else MUT) if ic else ""
    return f'<button style="display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px; border: 0; border-radius: 7px; background: none; {SMALL}; font-weight: {700 if bold else 500}">{lead}{t}{DOWN(p, 11) if menu else ""}</button>'

# ------------------------------------------------ The page around it
TOOLS = (("point", "Select"), ("write", "Draw by hand"), ("shape", "Boxes and arrows"), ("text", "Text"), ("proof", "Picture"), ("mock", "Screen"), ("comment", "Note"))
def toolbar(p, on="Select", marks="", zoom="80%", tight=False):
    """The tools below. `marks`: how a spot is marked, while the tool Note is on."""
    size = 34 if tight else 40
    b = lambda ic, l: f'<button aria-label="{l}" title="{l}" {"aria-pressed=\"true\"" if l == on else ""} style="width: {size}px; height: {size}px; display: grid; place-items: center; border: 0; border-radius: 9px; background: {"var(--acc); --ko: var(--acc); color: var(--onacc)" if l == on else "none"}">{p.ic(ic, 18 if tight else 21)}</button>'
    float_ = "pointer-events: auto; --ko: var(--card); display: flex; align-items: center; gap: 3px; padding: 5px; border: 1px solid var(--line); border-radius: 13px; background: var(--card); box-shadow: 0 8px 24px rgba(10, 14, 20, .14)"
    how = ""
    if marks:
        m = lambda t: f'<button aria-pressed="{"true" if t == marks else "false"}" style="height: 28px; padding: 0 11px; border: 0; border-radius: 7px; background: {"var(--sel)" if t == marks else "none"}; {SMALL}; font-weight: {700 if t == marks else 500}">{t}</button>'
        how = f'<div role="group" aria-label="What to mark" style="{float_}; gap: 2px">{m("A spot")}{m("An area")}{m("A part of a screen")}</div>'
    corner = "position: absolute; bottom: 20px; display: flex; align-items: center; gap: 1px"
    undo = f'<div style="{corner}; left: 16px">{tool(p, "undo", "Undo, only what you did")}{tool(p, "undo", "Do it again", turn="; transform: scaleX(-1)")}</div>'
    zooms = f'<div style="{corner}; right: 16px; {SMALL}; {MUT}"><button aria-label="Smaller" style="width: 26px; height: 28px; border: 0; background: none">−</button><span>{zoom}</span><button aria-label="Bigger" style="width: 26px; height: 28px; border: 0; background: none">+</button></div>'
    return f'{undo}<div style="position: absolute; left: 0; right: 0; bottom: {12 if tight else 18}px; z-index: 2; display: flex; flex-direction: column; align-items: center; gap: 8px; pointer-events: none">{how}<div role="toolbar" aria-label="Drawing tools" style="{float_}">{"".join(b(*t) for t in TOOLS)}</div></div>{zooms}'
def stage(*things):
    return f'<section aria-label="Canvas" style="--ko: var(--well); position: relative; flex: 1; min-width: 0; overflow: hidden; background: radial-gradient(circle, var(--line) 1.1px, transparent 1.3px) 11px 11px / 22px 22px var(--well)">{"".join(things)}</section>'
def here(p, who, does, busy=False):
    """An agent that is on this canvas right now."""
    dot = f'<span aria-hidden="true" style="flex: none; width: 7px; height: 7px; border-radius: 4px; background: var({"--prog" if busy else "--done"})"></span>'
    return f'<span style="display: flex; align-items: center; gap: 7px; height: 30px; padding: 0 11px 0 4px; border: 1px solid var(--line); border-radius: 15px; {SMALL}; white-space: nowrap">{p.av(who, 22)}<span><strong>{who}</strong> {does}</span>{dot}</span>'
def chead(p, name, who="", tight=False, wide=False, right=None, saved="Saved"):
    """The head of a canvas. `wide`: the list at the left is put away, so the canvas has the whole window."""
    menu = f'<button aria-label="Show the list at the left" title="Show the list at the left" style="flex: none; width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("list", 17)}</button>' if wide else ""
    crumb = "" if tight else f'<a href="CanvasAll.dc.html" style="{MUT}; white-space: nowrap">Phone app</a><span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
    if right is None: right = f'<button style="{SEC}">{p.ic("mine", 16)}Turn into issues</button>'
    fill = gridtool("beside" if wide else "fill", "Put the canvas back in its place" if wide else "Give the canvas the whole window")
    return f'<header style="flex: none; display: flex; align-items: center; gap: 8px; min-height: 54px; box-sizing: border-box; padding: 8px 12px 8px {10 if wide else 18}px; border-bottom: 1px solid var(--line)">{menu}{crumb}<h1 style="margin: 0; font-size: 16px; font-weight: 700; white-space: nowrap">{name}</h1>{"" if tight else f"<span style=\"{SMALL}; {MUT}\">{saved}</span>"}<span style="flex: 1"></span>{who}{right}{fill}</header>'
def panel(p, on, body, foot="", notes=3, wide=318, things=False):
    """What stands beside the canvas: the talk, the notes, and what changed. `things`: the list of everything on it has a tab too."""
    t = lambda k, n="": f'<button role="tab" aria-selected="{"true" if k == on else "false"}" style="display: flex; align-items: center; gap: 6px; height: 30px; padding: 0 {8 if things else 11}px; border: 0; border-radius: 7px; background: {"var(--sel); font-weight: 600" if k == on else "none; " + MUT + "; font-weight: 500"}">{k}{f"<span style=\"{SMALL}; font-weight: 500\">{n}</span>" if n else ""}</button>'
    return f'<aside aria-label="{on}" style="--ko: var(--panel); flex: 0 0 {wide}px; box-sizing: border-box; min-height: 0; display: flex; flex-direction: column; border-left: 1px solid var(--line); background: var(--panel)"><div role="tablist" aria-label="Beside the canvas" style="flex: none; display: flex; gap: 2px; padding: 9px 12px; border-bottom: 1px solid var(--line)">{t("Talk")}{t("Notes", notes)}{t("Changes")}{t("Things") if things else ""}</div><div style="flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column">{body}</div>{foot}</aside>'
def under(t): return f'<p style="flex: none; margin: 0; padding: 11px 16px 13px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.45; {MUT}; text-wrap: pretty">{t}</p>'
def note(p, n, who, on, text, says, state="open", c="--mut", now=False):
    """One note in the list: where it is, what it says, and how far it is."""
    look = "background: var(--soft); --ko: var(--soft); box-shadow: inset 3px 0 0 var(--acc)" if now else ""
    return f'<li style="display: flex; gap: 11px; padding: 13px 16px; border-bottom: 1px solid var(--line); {look}">{spot(p, n, state)}<div style="flex: 1; min-width: 0; line-height: 1.45"><div style="display: flex; gap: 6px; {SMALL}"><strong>{who}</strong><span style="flex: 1; {MUT}">{on}</span></div><p style="margin: 2px 0 4px; text-wrap: pretty">{text}</p><span style="display: flex; align-items: center; gap: 6px; {SMALL}; color: var({c}); font-weight: {400 if c == "--mut" else 600}">{says}</span></div></li>'
def ul(*rows): return f'<ul style="list-style: none; margin: 0; padding: 0">{"".join(rows)}</ul>'
def change(p, who, text, when, fresh=False, more=""):
    """One line of what changed. An agent's fresh one can be taken back right here."""
    face = p.av("Fred" if who == "You" else who, 26)
    acts = f'<span style="display: flex; gap: 14px; margin-top: 6px"><button style="{LINK}">Take back</button><button style="{LINK}">Show it</button></span>' if fresh else ""
    return f'<li style="display: flex; gap: 11px; padding: 12px 16px; border-bottom: 1px solid var(--line); {"background: var(--soft); --ko: var(--soft)" if fresh else ""}">{face}<div style="flex: 1; min-width: 0; line-height: 1.45"><div style="display: flex; gap: 6px; {SMALL}"><strong style="flex: 1">{who}</strong><span style="{MUT}">{when}</span></div><span style="text-wrap: pretty">{text}</span>{more}{acts}</div></li>'
def pop(x, y, w, label, inner):
    return at(x, y, inner, w, more=f"z-index: 3; {POP}; padding: 0; border-radius: 12px").replace("<div ", f'<div role="dialog" aria-label="{label}" ', 1)
def words(t, high=0, hint=False):
    """A field with words in it."""
    return f'<div role="textbox" aria-multiline="true" style="box-sizing: border-box; min-height: {high or 38}px; padding: 8px 11px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); line-height: 1.45; text-wrap: pretty; {MUT if hint else ""}">{t}{"" if hint else CARET}</div>'
def canvas(title_, p, head, things, side="", active="Phone app", tight=False, wide=False, over="", top=""):
    """`top`: a strip over the whole window."""
    inside = f'{head}<div style="flex: 1; min-height: 0; display: flex">{stage(*things)}{side}</div>'
    left = "" if wide else sidebar(p, active, tight)
    frame = main(inside) if not wide else main(inside).replace("margin: 8px 8px 8px 0", "margin: 8px", 1)
    whole = f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column">{top}<div style="flex: 1; min-height: 0; display: flex">{left}{frame}</div></div>' if top else left + frame
    return paper(page(title_, p, whole + over, tight))

# ------------------------------------------------ All canvases of a project
def CanvasAll():
    p = Page()
    head = projhead(p, "").replace("Claims and status", "Phone app").replace(">Room</a>", '>Room</a><a href="CanvasAll.dc.html" aria-current="page" style="display: inline-flex; align-items: center; height: 30px; padding: 0 11px; border-radius: 7px; background: var(--sel); font-weight: 600">Canvases</a>', 1).replace("New issue</button></div></header>", "New canvas</button></div></header>")
    def one(name, says, faces, when, art, mark="", href=""):
        f = "".join(p.av(n, 22) for n in faces)
        return f'<a {f"href=\"{href}.dc.html\"" if href else ""} style="display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: 12px; background: var(--card); --ko: var(--card); overflow: hidden"><span style="position: relative; display: flex; align-items: center; justify-content: center; gap: 20px; height: 208px; overflow: hidden; border-bottom: 1px solid var(--line); background: radial-gradient(circle, var(--line) 1px, transparent 1.2px) 8px 8px / 16px 16px var(--well); --ko: var(--well)">{art}</span><span style="display: flex; flex-direction: column; gap: 5px; padding: 12px 15px 13px"><span style="display: flex; align-items: center; gap: 8px"><span style="flex: 1; font-size: 15px; font-weight: 700">{name}</span><span style="display: flex; gap: 3px">{f}</span></span><span style="display: flex; align-items: center; gap: 12px; {SMALL}; {MUT}"><span style="display: flex; align-items: center; gap: 5px">{mark}{says}</span><span style="margin-left: auto">{when}</span></span></span></a>'
    k = .36
    three = small(sketch(), 230, 440, k) + small(buttons(p, True), 240, 484, k) + small(swipe(p), 240, 484, k)
    flow = Hand(330, 190, 9)
    flow.box(6, 48, 84, 58, 12).text(48, 83, "Phone", 17, mid=True).box(124, 48, 84, 58, 12).text(166, 83, "Mac", 17, mid=True).box(242, 48, 84, 58, 12).text(284, 83, "Agent", 17, mid=True)
    flow.arrow(93, 72, 120, 72).arrow(211, 72, 238, 72).arrow(280, 112, 52, 112, -.16, "--acc").text(166, 172, "and back again", 15, "--acc", mid=True)
    first = Hand(300, 180, 12)
    first.box(20, 14, 88, 156, 16).box(32, 34, 64, 26, 6, hatch=True).words(34, 78, 56).words(34, 94, 44).words(34, 110, 60).box(172, 14, 88, 156, 16).words(186, 40, 56).box(184, 56, 64, 44, 6).box(184, 110, 64, 44, 6).text(140, 100, "or", 20, "--stuck", mid=True)
    moon = f'<span style="width: 250px; padding: 14px 15px; box-sizing: border-box; border-radius: 16px; background: linear-gradient(120deg, #2B3556, #1B2239); color: #FFFFFF; display: flex; flex-direction: column; gap: 10px"><span style="display: flex; align-items: center; gap: 9px; font-weight: 700">{p.ic("moon", 19, "color: #F0D58A")}Night shift</span><span style="display: flex; gap: 6px">{p.av("Weld", 28)}{p.av("Merino", 28)}{p.av("Bobbin", 28)}</span><span style="height: 7px; border-radius: 4px; background: rgba(255, 255, 255, .22)"><span style="display: block; width: 62%; height: 7px; border-radius: 4px; background: #F0D58A"></span></span><span style="{SMALL}">3 at work, until 6:30 AM</span></span>'
    watch = "".join(f'<span style="width: 74px; height: 88px; display: grid; place-items: center; border-radius: 22px; border: 3px solid #11161B; box-shadow: 0 0 0 1px var(--line); background: {c}; --ko: {c}; color: #FFFFFF">{p.ic(i, 36)}</span>' for i, c in (("waiting", "#2E4A86"), ("check", "#2C7447"), ("moon", "#5C3A6B")))
    red = f'<span style="flex: none; width: 9px; height: 9px; border-radius: 50% 50% 50% 2px; background: var(--stuck)"></span>'
    new = f'<button style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; min-height: 276px; border: 1.5px dashed var(--mut); border-radius: 12px; background: none; {MUT}">{p.ic("plus", 26)}<span style="font-size: 15px; font-weight: 700; color: var(--ink)">New canvas</span><span style="{SMALL}">Draw it yourself, or ask an agent</span></button>'
    cards = [one("Answer from the lock screen", "2 open notes", ("Fred", "Shetland", "Niddy"), "Just now", three, red, "CanvasSketch"), one("What the phone shows first", "1 sketch", ("Fred",), "Yesterday", first.svg()),
             one("Night shift at a glance", "Picked: Moon strip", ("Romney", "Fred"), "December 23", moon, p.ic("check", 15, "color: var(--done)")), one("How an answer travels", "Boxes and arrows", ("Jacob", "Merino"), "December 22", flow.svg()),
             one("Icons for the watch", "1 open note", ("Romney",), "December 20", watch, red), new]
    say = f'<div style="display: flex; align-items: center; gap: 14px; padding: 16px 22px 0"><p style="flex: 1; margin: 0; font-size: 15px; {MUT}">Pages to sketch on, for you and the crew.</p>{seg(p, "All", "All", "With open notes", "Picked")}</div>'
    return paper(page("All canvases of a project", p, sidebar(p, "Phone app") + main(head + say + f'<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; padding: 16px 22px">{"".join(cards)}</div>')))

# ------------------------------------------------ An empty one
def CanvasEmpty():
    p = Page()
    doodle = Hand(300, 128, 21)
    doodle.box(16, 12, 62, 104, 14).words(27, 40, 38).box(26, 56, 42, 18, 5, hatch=True).box(26, 82, 42, 18, 5).arrow(92, 66, 142, 60, -.12, "--acc").loop(156, 22, 112, 76, "--stuck", 2.2).text(212, 68, "like this", 20, mid=True, turn=-4)
    card_ = lambda inner: f'<section style="flex: 1; min-width: 0; box-sizing: border-box; padding: 20px 22px 22px; border: 1px solid var(--line); border-radius: 14px; background: var(--card); --ko: var(--card); box-shadow: 0 8px 26px rgba(10, 14, 20, .07); display: flex; flex-direction: column; gap: 13px">{inner}</section>'
    h2 = lambda t, s: f'<div><h2 style="margin: 0; font-size: 17px; font-weight: 700">{t}</h2><p style="margin: 3px 0 0; line-height: 1.45; {MUT}; text-wrap: pretty">{s}</p></div>'
    draw = card_(h2("Draw it yourself", "It doesn’t have to be pretty. The crew gets the idea.") + f'<div style="flex: 1; display: grid; place-items: center; border-radius: 10px; background: var(--well)">{doodle.svg()}</div><button style="{SEC}; justify-content: center; height: 36px">{p.ic("write", 17)}Start drawing</button>')
    pickone = lambda lead, t: f'<button style="{SEC}; flex: 1; font-weight: 500">{lead}<span style="flex: 1; text-align: left">{t}</span>{DOWN(p, 12)}</button>'
    ask = card_(h2("Ask an agent", "Say what you want to see. You can change it together afterward.") + words("A lock screen where I can answer Jacob with one thumb, half asleep.", 84) + f'<div style="display: flex; gap: 8px">{pickone(p.av("Shetland", 22), "Shetland")}{pickone(p.ic("mock", 17, MUT), "3 versions")}</div><p style="margin: 0; {SMALL}; {MUT}">Shetland is working. It sees this at its next step, and uses your Claude plan.</p><button style="{PRIM}; justify-content: center; height: 36px">Ask Shetland</button>')
    b = lambda ic, t: f'<button style="{SEC}; font-weight: 500">{p.ic(ic, 16, MUT)}{t}</button>'
    middle = f'<div style="position: absolute; left: 50%; top: 96px; width: 800px; transform: translateX(-50%)"><p style="margin: 0 0 20px; text-align: center; {HAND}; font-size: 30px">What should it look like?</p><div style="display: flex; gap: 20px; align-items: stretch">{draw}{ask}</div><div style="display: flex; align-items: center; justify-content: center; gap: 9px; margin-top: 24px"><span style="{MUT}">Or begin with</span>{b("proof", "A picture")}{b("mock", "A screen of the app")}{b("todo", "An issue")}</div><p style="margin: 15px 0 0; text-align: center; {SMALL}; {MUT}">You can also drop a picture anywhere on this page.</p></div>'
    name = f'<span style="color: var(--mut); font-weight: 600">Name this canvas</span>'
    return canvas("An empty canvas", p, chead(p, name, right="", saved=""), [middle, toolbar(p, zoom="100%")])

# ------------------------------------------------ A sketch, and the screen that came of it
def drawn(x, y, scale=1):
    return at(x, y, sketch(scale))
def CanvasSketch():
    p = Page()
    pen = Hand(900, 720, 31)
    pen.text(58, 86, "my idea", 24, turn=-3).arrow(330, 330, 498, 312, -.13, "--acc", 2.3).text(356, 268, "make this real?", 19, "--acc", turn=-5)
    pen.text(98, 668, "big enough for my thumb!", 20, "--stuck", turn=-2).arrow(90, 650, 92, 424, -.3, "--stuck", 2.1)
    things = [at(0, 0, pen.svg()), drawn(62, 120), thing(p, 540, 74, "Shetland", "Two big buttons", "Version 1, phone", buttons(p)), touched(p, "Shetland", 533, 113, 250, 494, "Shetland made this from your sketch", back(), 38), toolbar(p)]
    side = panel(p, "Changes", ul(change(p, "Shetland", "Made a screen from your sketch: <strong>Two big buttons</strong>.", "Just now", True), change(p, "You", "Wrote “big enough for my thumb!”", "1 min ago"), change(p, "You", "Drew a phone with a question and two buttons.", "3 min ago"), change(p, "You", "Started this canvas.", "5 min ago")), under("Nothing gets lost. Press a line to see the canvas as it was then."), notes="")
    return canvas("A sketch, and the screen made from it", p, chead(p, "Answer from the lock screen", here(p, "Shetland", "is here")), things, side)

# ------------------------------------------------ Marking, and writing the note
NOTE1 = "Smaller, please. The question is what counts."
NOTE2 = "Keep this free. My thumb rests here."
NOTE3 = "Make this taller. I keep missing it with my thumb."
def CanvasMark():
    p = Page()
    X, Y = 92, 66
    pen = Hand(900, 760, 44); pen.loop(X + 22, Y + 380, 190, 100)
    things = [thing(p, X, Y, "Shetland", "Two big buttons", "Version 1, phone", buttons(p)), at(0, 0, pen.svg()), pin(p, 1, X + 159, Y + 134), pin(p, 2, X + 204, Y + 412), ring(X + 24, Y + 240, 188, 44, tag="Button “Keep them”"),
              drawn(684, 118, .74), at(686, 80, f'<span style="{HAND}; font-size: 20px">my idea</span>')]
    whom = f'<button aria-haspopup="menu" style="{SEC}; height: 30px; padding: 0 8px; {SMALL}; font-weight: 500">{p.av("Shetland", 20)}For Shetland{DOWN(p, 11)}</button>'
    write = f'<div style="display: flex; align-items: center; gap: 9px; padding: 12px 14px 0">{spot(p, 3)}<strong style="flex: 1">Button “Keep them”</strong><span style="{SMALL}; {MUT}">Version 1</span></div><div style="padding: 10px 14px 12px; display: flex; flex-direction: column; gap: 10px">{words(NOTE3, 66)}<span style="display: flex; align-items: center; gap: 7px; {SMALL}; {MUT}">{p.ic("proof", 15)}A picture of this spot goes along.</span><div style="display: flex; align-items: center; gap: 8px">{whom}<span style="flex: 1"></span><button style="{PRIM}; height: 30px; padding: 0 10px">Add note</button></div></div><div style="padding: 8px 14px 9px; border-top: 1px solid var(--line); border-radius: 0 0 11px 11px; background: var(--well); {SMALL}; {MUT}">Shetland waits for notes now, and answers within seconds.</div>'
    things += [pop(X + 256, Y + 272, 312, "A new note", write), toolbar(p, "Note", "A part of a screen")]
    side = panel(p, "Notes", ul(note(p, 1, "You", "on the clock", NOTE1, "Shetland has seen it"), note(p, 2, "You", "on an area", NOTE2, "Shetland has seen it"), note(p, 3, "You", "on a button", f'<span style="{MUT}">You’re writing this one.</span>', "", now=True)), under("Press a spot, pull a box or draw a loop, or press one part of a screen. A note stays on its part when the screen changes."), 2)
    return canvas("Marking a spot, an area and a part", p, chead(p, "Answer from the lock screen", here(p, "Shetland", "waits for notes")), things, side)

# ------------------------------------------------ The answer, while the screen changes
def message(p, who, text, when, more=""):
    return f'<li style="display: flex; gap: 10px">{p.av("Fred" if who == "You" else who, 28)}<div style="flex: 1; min-width: 0; line-height: 1.45"><span style="font-weight: 700">{who}</span> <span style="{SMALL}; {MUT}">{when}</span><p style="margin: 1px 0 0; text-wrap: pretty">{text}</p>{more}</div></li>'
def CanvasThread():
    p = Page()
    X, Y = 92, 66
    things = [thing(p, X, Y, "Shetland", "Two big buttons", "Version 2, just now", buttons(p, True, clock=30)), touched(p, "Shetland", X - 7, Y + 39, 250, 494, "Shetland changed 2 buttons and the clock", r=38), pin(p, 1, X + 150, Y + 126, "did"), pin(p, 2, X + 204, Y + 412), ring(X + 24, Y + 229, 188, 64, "--done", fill=False), pin(p, 3, X + 198, Y + 262, "did")]
    mini = lambda h, t: f'<span style="display: flex; flex-direction: column; align-items: center; gap: 4px; {SMALL}; {MUT}"><span style="display: grid; place-items: center; width: 92px; height: 60px">{key("Keep them", h, True, "width: 92px; font-size: 13px")}</span>{t}</span>'
    did = f'<div style="display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 9px; padding: 10px; border-radius: 10px; background: var(--well); --ko: var(--well)">{mini(36, "Before")}<span style="display: flex; {MUT}">{p.ic("chevron", 16)}</span>{mini(56, "Now")}</div><button style="{LINK}; margin-top: 8px">Show what changed</button>'
    thread = f'<div style="display: flex; align-items: center; gap: 9px; padding: 12px 10px 11px 14px; border-bottom: 1px solid var(--line)">{spot(p, 3, "did")}<strong style="flex: 1">Button “Keep them”</strong><span style="{SMALL}; font-weight: 600; color: var(--done)">Done, look</span>{tool(p, "close", "Close")}</div><ol style="list-style: none; margin: 0; padding: 14px; display: flex; flex-direction: column; gap: 14px">{message(p, "You", NOTE3, "2 min ago")}{message(p, "Shetland", "Both buttons are half as tall again. I kept the gap between them, so your thumb can’t hit two at once.", "Just now", did)}</ol><div style="padding: 0 14px 12px">{words("Answer Shetland", hint=True)}</div><div style="display: flex; gap: 8px; padding: 11px 14px; border-top: 1px solid var(--line)"><button style="{PRIM}">{p.ic("check", 16)}Good, settle it</button><button style="{SEC}">Not yet</button></div>'
    things += [pop(X + 280, Y + 86, 356, "Note 3 and its answers", thread), toolbar(p)]
    side = panel(p, "Notes", ul(note(p, 3, "You", "on a button", NOTE3, "Done, look", "did", "--done", True), note(p, 1, "You", "on the clock", NOTE1, "Done, look", "did", "--done"), note(p, 2, "You", "on an area", NOTE2, "Shetland is thinking about it"), note(p, 4, "Merino", "on the question", "Say who asks first. Then I know if it’s urgent.", "Settled yesterday", "settled")), under("Only you can settle a note. An agent can say that it is done."), 3)
    return canvas("The answer to a note", p, chead(p, "Answer from the lock screen", here(p, "Shetland", "is changing a screen", True)), things, side)

# ------------------------------------------------ Talking beside the canvas
SHETLAND = dict(state=("Working,", "heard from just now"), asks=0,
   has=[(12, "for 40 min", (2, 2), (31, "Open", [("check", "6 of 6 checks passed", "--mut"), ("comment", "1 comment to answer", "--prog")]))],
   owns=[(18, "", None, None)], lately=[(24, "done at 11:20 AM", None, None)])
def strip_(p, wide=304):
    """The strip of `ChatWork`, for Shetland. Its work is only told here, so that the older drawings stay as they are."""
    WORK["Shetland"] = SHETLAND
    try: return work(p, "Shetland", close=False, wide=wide)
    finally: del WORK["Shetland"]
def about(p, t):
    return f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 3px 0 9px; border-radius: 8px; background: var(--soft); --ko: var(--soft); {SMALL}; font-weight: 600">{p.ic("point", 14)}{t}<button aria-label="Take it off" style="width: 20px; height: 20px; display: grid; place-items: center; border: 0; border-radius: 5px; background: none; {MUT}">{p.ic("close", 11)}</button></span>'
def talk(p, items, tight=False, text=""):
    who = f'<div style="flex: none; display: flex; align-items: center; gap: 8px; padding: 9px 14px; border-bottom: 1px solid var(--line)"><button aria-haspopup="menu" style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 6px 0 3px; border: 0; border-radius: 8px; background: none; font-weight: 700">{p.av("Shetland", 24)}Shetland{DOWN(p, 11)}</button><span style="{SMALL}; {MUT}">Opus 5.6</span><span style="margin-left: auto; {SMALL}; color: var(--prog); font-weight: 600">Drawing</span></div>'
    if tight: who += f'<div style="flex: none; padding: 7px 14px 8px; border-bottom: 1px solid var(--line); display: flex; flex-direction: column; gap: 4px; {SMALL}"><span style="display: flex; align-items: center; gap: 8px">{p.st("review", 15)}<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap"><strong>NON-12</strong> Drag a card between columns</span></span><span style="display: flex; align-items: center; gap: 8px">{p.ic("pr", 15, "color: var(--rev)")}<strong>31</strong><span style="flex: 1; {MUT}">6 of 6 checks passed</span><button style="{LINK}">All its work</button></span></div>'
    field = f'<div style="flex: none; padding: 0 14px 12px"><div style="padding: 8px; border: 1px solid var(--line); border-radius: 12px; background: var(--card); --ko: var(--card); display: flex; flex-direction: column; gap: 8px"><span>{about(p, "Button “Keep them”")}</span><div style="display: flex; align-items: flex-end; gap: 8px"><span role="textbox" aria-label="Write to Shetland" style="flex: 1; min-width: 0; padding: 0 3px 5px; line-height: 1.45">{text}{CARET}</span><button aria-label="Stop" title="Stop" style="flex: none; width: 32px; height: 32px; display: grid; place-items: center; border: 1px solid var(--line); border-radius: 8px; background: var(--card)"><span style="width: 11px; height: 11px; border-radius: 2px; background: var(--ink)"></span></button></div></div>' + ("" if tight else f'<p style="margin: 7px 2px 0; {SMALL}; line-height: 1.4; {MUT}">What you select goes along. You can also speak, with your Mac’s dictation.</p>') + '</div>'
    return who + f'<ol style="flex: 1; min-height: 0; overflow: hidden; list-style: none; margin: 0; padding: 14px; display: flex; flex-direction: column; justify-content: flex-end; gap: 12px">{"".join(items)}</ol>' + field
def lines(p, tight=False):
    block = '<span style="display: inline-block; width: 8px; height: 15px; margin-left: 3px; vertical-align: -2px; border-radius: 1px; background: var(--ink)"></span>'
    ref = lambda t: f'<span style="display: flex; align-items: center; gap: 5px; margin-bottom: 3px; {SMALL}; font-weight: 600; {MUT}">{p.ic("point", 13)}{t}</span>'
    a = [said(p, "you", ref("Your sketch") + "Can you make this real? Two buttons, nothing else."), said(p, "it", "Here it is, right beside your sketch. The buttons are as wide as the card."), step(p, "mock", "Made “Two big buttons”", "Take back")]
    b = [said(p, "you", ref("The question") + "Can it also say how long ago Jacob asked?"), said(p, "it", "Yes. It stands under the name now, in small letters."), step(p, "mock", "Changed the question", "Take back"),
         said(p, "you", ref("Button “Keep them”") + "Good. And this one is hard to hit."), said(p, "it", "I’m making both taller. If only one grows, it looks like the right answer" + block)]
    return b if tight else a + b
def talked(p, x, y, sx=0, sy=0, h=480):
    """The screen that is talked about, with the button that is selected."""
    out = [thing(p, x, y, "Shetland", "Two big buttons", "Version 3, just now", buttons(p, True, True, h=h, clock=30)), touched(p, "Shetland", x - 7, y + 39, 250, h + 14, "Shetland is changing this", r=38), ring(x + 24, y + 235, 188, 64, tag="Button “Keep them”")]
    return out + ([drawn(sx, sy, .86), at(sx + 4, sy - 42, f'<span style="{HAND}; font-size: 22px">my idea</span>')] if sx else [])
def CanvasTalk():
    p = Page()
    pen = Hand(760, 700, 52); pen.arrow(278, 330, 366, 322, -.16, "--acc", 2.2)
    side = panel(p, "Talk", talk(p, lines(p), text="Yes, both. And a bit more room"), wide=344, notes=2) + f'<div style="flex: none; min-height: 0; display: flex; border-left: 1px solid var(--line)">{strip_(p)}</div>'
    return canvas("Talking beside the canvas", p, chead(p, "Answer from the lock screen", wide=True), [at(0, 0, pen.svg()), *talked(p, 398, 84, 62, 150), toolbar(p)], side, wide=True)
def CanvasTalkSmall():
    p = Page()
    return canvas("Talking beside the canvas, smallest window", p, chead(p, "Answer from the lock screen", wide=True), [*talked(p, 150, 20, h=410), toolbar(p, tight=True, zoom="65%")], panel(p, "Talk", talk(p, lines(p, True), True, "Yes, both."), wide=316, notes=2), tight=True, wide=True)

# ------------------------------------------------ Several versions, and picking one
def CanvasVersions():
    p = Page()
    H_, Y = 406, 34
    xs = (40, 322, 604)
    pickb = lambda x, on: at(x, Y + 46 + H_ + 13, f'<button {"aria-expanded=\"true\"" if on else ""} style="{PRIM if on else SEC}; width: 236px; box-sizing: border-box; justify-content: center">{p.ic("check", 16) if on else ""}Pick this one</button>')
    things = [thing(p, xs[0], Y, "Shetland", "Two big buttons", "Version 3", buttons(p, True, True, h=H_, clock=26)), thing(p, xs[1], Y, "Niddy", "Swipe to answer", "Version 1", swipe(p, h=H_)), thing(p, xs[2], Y, "Bobbin", "Everything at once", "Version 2", together(p, h=H_)),
              pickb(xs[0], True), pickb(xs[1], False), pickb(xs[2], False), ring(xs[0] - 8, Y + 38, 252, H_ + 16, r=39, fill=False), pin(p, 1, xs[0] + 186, Y + 256), pin(p, 2, xs[1] + 134, Y + 292)]
    row = lambda who, t: f'<label style="display: flex; align-items: center; gap: 9px; min-height: 30px">{tick(p, True)}{p.av(who, 22)}{t}</label>'
    ask = f'<div style="display: flex; gap: 22px; padding: 15px 18px 13px"><div style="flex: 0 0 214px"><h2 style="margin: 0 0 8px; font-size: 16px; font-weight: 700">Pick “Two big buttons”</h2><span style="{SMALL}; {MUT}">Instead of</span>{row("Niddy", "Swipe to answer")}{row("Bobbin", "Everything at once")}</div><div style="flex: 1; min-width: 0"><span style="display: block; margin: 3px 0 7px; {SMALL}; {MUT}">Why? You can leave this empty.</span>{words("It’s hard to get wrong, even half asleep.", 82)}</div></div><div style="display: flex; align-items: center; gap: 8px; padding: 10px 12px 10px 18px; border-top: 1px solid var(--line)"><span style="flex: 1; {SMALL}; {MUT}">The crew remembers it. The others stay here.</span><button style="{QUIET}">Not now</button><button style="{PRIM}">Pick it</button></div>'
    things += [pop(xs[0], Y + 46 + H_ + 54, 600, "Pick this one", ask), toolbar(p)]
    more = f'<div style="padding: 14px 16px"><button style="{SEC}; width: 100%; box-sizing: border-box; justify-content: center">{p.ic("crew", 16)}Ask for more versions</button></div>'
    side = panel(p, "Notes", ul(note(p, 1, "You", "on Two big buttons", "I like this one. It’s hard to get wrong.", "Shetland has seen it"), note(p, 2, "Merino", "on Swipe to answer", "A swipe is easy to do by accident, in a pocket for example.", "Niddy has seen it")) + more, under("A pick is kept as a decision in the shared brain. You can change your mind later."), 2)
    return canvas("Several versions, and picking one", p, chead(p, "Answer from the lock screen", f'<span style="display: flex; gap: 4px; margin-right: 6px">{p.av("Shetland", 24)}{p.av("Niddy", 24)}{p.av("Bobbin", 24)}</span>'), things, side)

# ------------------------------------------------ What changed between two versions
def CanvasChanged():
    p = Page()
    Y, A, B_ = 104, 112, 500
    def num(n, x, y, c): return at(x, y, str(n), 24, 24, f"display: grid; place-items: center; border-radius: 12px; background: var({c}); color: var(--panel); {SMALL}; font-weight: 700; box-shadow: 0 0 0 2px var(--card)")
    def box(x, y, w, h, c, n, dash=False, side=False): return ring(x, y, w, h, c, r=11).replace("solid var", "dashed var" if dash else "solid var", 1) + num(n, x + w - (4 if side else 12), y + h / 2 - 12 if side else y - 12, c)
    b1 = lock(p, asks(p, key("Keep them", 40, True), key("Remove them", 40), '<span style="text-align: center; font-size: 13px; font-weight: 600; color: #2E4A86">Open the app</span>'), "dusk")
    label = lambda x, t, s: at(x, 48, f'<span style="font-size: 16px; font-weight: 700">{t}</span><br><span style="{SMALL}; {MUT}">{s}</span>', 236, more="line-height: 1.3")
    things = [label(A, "Version 1", "December 26, 2:31 PM"), at(A, Y, b1), label(B_, "Version 3", "Just now"), at(B_, Y, buttons(p, True, True, clock=30)),
              box(A + 24, Y + 193, 188, 44, "--prog", 1), box(A + 64, Y + 288, 104, 26, "--stuck", 3, True, True), box(A + 68, Y + 44, 98, 44, "--prog", 4, side=True),
              box(B_ + 24, Y + 188, 188, 64, "--prog", 1), box(B_ + 55, Y + 117, 74, 22, "--done", 2, side=True), box(B_ + 78, Y + 44, 80, 36, "--prog", 4, side=True),
              at(A + 278, Y + 214, f'<span style="display: grid; place-items: center; width: 68px; height: 40px; {MUT}">{p.ic("chevron", 28)}</span>')]
    who = lambda t: f'<button style="{SEC}; font-weight: 500">{t}{DOWN(p, 12)}</button>'
    head = f'<header style="flex: none; display: flex; align-items: center; gap: 10px; min-height: 54px; box-sizing: border-box; padding: 8px 14px 8px 18px; border-bottom: 1px solid var(--line)"><h1 style="margin: 0 4px 0 0; font-size: 16px; font-weight: 700">What changed</h1><span style="{MUT}">in Two big buttons, from</span>{who("Version 1")}<span style="{MUT}">to</span>{who("Version 3")}<span style="flex: 1"></span>{seg(p, "Beside each other", "Beside each other", "One over the other")}<button style="{PRIM}">Done</button></header>'
    row = lambda n, c, kind, t, why: f'<li style="display: flex; gap: 11px; padding: 13px 16px; border-bottom: 1px solid var(--line)"><span style="flex: none; width: 24px; height: 24px; display: grid; place-items: center; border-radius: 12px; background: var({c}); color: var(--panel); {SMALL}; font-weight: 700">{n}</span><div style="line-height: 1.45"><strong style="color: var({c})">{kind}</strong><p style="margin: 1px 0 3px; text-wrap: pretty">{t}</p><span style="{SMALL}; {MUT}">{why}</span></div></li>'
    side = f'<aside aria-label="What changed" style="--ko: var(--panel); flex: 0 0 318px; box-sizing: border-box; display: flex; flex-direction: column; border-left: 1px solid var(--line)"><h2 style="margin: 0; padding: 15px 16px 13px; border-bottom: 1px solid var(--line); font-size: 15px; font-weight: 700">4 things changed</h2>{ul(row(1, "--prog", "Taller", "Both buttons, by half.", "You asked for it in note 3"), row(2, "--done", "New", "How long ago Jacob asked.", "You asked for it in the talk"), row(3, "--stuck", "Gone", "The link “Open the app”.", "Shetland: “Two buttons, nothing else.”"), row(4, "--prog", "Smaller", "The clock.", "You asked for it in note 1"))}<span style="flex: 1"></span><div style="padding: 14px 16px; border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: 8px"><button style="{SEC}; justify-content: center">{p.ic("undo", 16)}Bring version 1 back</button><p style="margin: 0; {SMALL}; {MUT}; text-align: center">It becomes version 4. Version 3 stays too.</p></div></aside>'
    zoom = f'<div style="position: absolute; bottom: 22px; left: 0; right: 0; text-align: center; {SMALL}; {MUT}">Both move and zoom together.</div>'
    return canvas("What changed between two versions", p, head, things + [zoom], side)

# ------------------------------------------------ Turn into issues
def CanvasIssues():
    p = Page()
    behind = [thing(p, 92, 66, "Shetland", "Two big buttons", "Version 3", buttons(p, True, True, clock=30)), thing(p, 420, 66, "Niddy", "Swipe to answer", "Version 1", swipe(p))]
    side = panel(p, "Notes", ul(note(p, 2, "You", "on an area", NOTE2, "Shetland has seen it"), note(p, 5, "You", "on the question", "What if two agents ask at once?", "Shetland has seen it")), notes=2)
    crop = lambda dx, dy, art: f'<span aria-hidden="true" style="flex: none; position: relative; width: 104px; height: 78px; overflow: hidden; border: 1px solid var(--line); border-radius: 9px; background: var(--well)"><span style="position: absolute; left: {dx}px; top: {dy}px; transform: scale(.62); transform-origin: 0 0">{art}</span></span>'
    art = buttons(p, True, True, clock=30)
    chipb = lambda lead, t: f'<button style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 8px; border: 1px solid var(--line); border-radius: 7px; background: none; {SMALL}">{lead}{t}</button>'
    def row(on, pic, t, n, chips, more=""):
        return f'<li style="display: flex; gap: 14px; padding: 15px 20px; border-top: 1px solid var(--line)"><span style="flex: none; align-self: flex-start; display: flex; padding-top: 3px">{tick(p, on, 18)}</span>{pic}<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 7px"><span role="textbox" aria-label="Title" style="font-size: 15px; font-weight: 600">{t}</span><span style="{SMALL}; {MUT}">{n}</span><span style="display: flex; flex-wrap: wrap; gap: 6px">{chips}</span>{more}</div></li>'
    phone_ = chipb(wave("--rev", 15), "Phone app"); todo = chipb(p.st("todo", 15), "To do")
    same = f'<div style="display: flex; align-items: center; gap: 9px; padding: 8px 11px; border-radius: 9px; background: var(--soft); --ko: var(--soft); {SMALL}">{p.ic("same", 16, "color: var(--prog)")}<span style="flex: 1">Looks like <strong>NON-18</strong>, Answer a question from the lock screen</span><button style="{LINK}">Add it there</button></div>'
    rows = ul(row(True, crop(-2, -128, art), "Build the lock screen with two big buttons", "From the screen you picked, version 3", phone_ + todo + chipb(p.av("Shetland", 18), "Shetland"), same),
              row(True, crop(-2, -62, art), "Show who asks first when two agents ask at once", "From note 5, with its 2 answers", phone_ + todo + chipb(p.ic("person", 15, MUT), "Nobody yet")),
              row(False, crop(-2, -220, art), "Keep the lower part of the screen free", "From note 2", phone_ + todo))
    d = dialog("Turn into issues", 680, title("Turn into issues", "Each one takes its picture and what was said along. Change anything you like first.") + f'<div style="height: 15px"></div>{rows}' + footer("The notes stay here, and link to their issue.", "Not now", f'<button style="{PRIM}">Make 2 issues</button>'))
    return canvas("Turn into issues", p, chead(p, "Answer from the lock screen"), behind + [toolbar(p)], side, over=veil(d, 104))

# ------------------------------------------------ Try it, in a window of its own
def CanvasTry():
    p = Page()
    X, Y = 74, 92
    behind = [thing(p, X, Y, "Shetland", "Two big buttons", "Version 3, picked", buttons(p, True, True, clock=30), tail=p.ic("check", 18, "color: var(--done)")), ring(X - 6, Y + 40, 248, 492, r=38, fill=False),
              bar(p, X - 34, Y - 52, act(p, "start", "Try it", bold=True), act(p, "", "Phone", True), act(p, "", "Version 3", True), act(p, "same", "What changed"), act(p, "more", "")), toolbar(p)]
    side = panel(p, "Notes", ul(note(p, 1, "You", "on Two big buttons", "I like this one. It’s hard to get wrong.", "Settled", "settled"), note(p, 2, "You", "on an area", NOTE2, "Shetland has seen it")), notes=1)
    dots = "".join(f'<span style="width: 12px; height: 12px; border-radius: 6px; background: {c}"></span>' for c in ("#FF5F57", "#FEBC2E", "#28C840"))
    finger = '<span aria-hidden="true" style="position: absolute; left: 50%; top: 50%; width: 46px; height: 46px; margin: -15px 0 0 56px; border-radius: 23px; background: rgba(255, 255, 255, .42); box-shadow: 0 0 0 1.5px rgba(255, 255, 255, .85), 0 0 0 9px rgba(255, 255, 255, .16)"></span>'
    phone_ = lock(p, asks(p, key("Keep them", 66, True, "filter: brightness(.88)").replace("Keep them", "Keep them" + finger), key("Remove them", 66), when="8 min ago"), "dusk", 300, 560, 46, 24)
    win = f'<section role="dialog" aria-label="Try it: Two big buttons" style="position: absolute; left: 742px; top: 58px; z-index: 3; width: 440px; border: 1px solid var(--line); border-radius: 13px; background: var(--panel); --ko: var(--panel); box-shadow: 0 30px 80px rgba(10, 14, 20, .42); overflow: hidden"><div style="position: relative; display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 14px; border-bottom: 1px solid var(--line); background: var(--side)">{dots}<span style="position: absolute; left: 0; right: 0; text-align: center; font-weight: 600; pointer-events: none">Two big buttons, version 3</span></div><div style="display: flex; align-items: center; gap: 8px; padding: 9px 12px"><button style="{SEC}; height: 30px; font-weight: 500">Phone{DOWN(p, 12)}</button>{seg(p, "Light", "Light", "Dark")}<span style="flex: 1"></span><button style="{SEC}; height: 30px">{p.ic("undo", 15)}Start over</button></div><div style="display: grid; place-items: center; padding: 14px 0 20px; background: var(--well)">{phone_}</div><div style="display: flex; gap: 10px; padding: 12px 16px 14px; border-top: 1px solid var(--line); {SMALL}; line-height: 1.45">{p.ic("key", 17, "color: var(--done)")}<span>Shetland wrote this page, and it runs shut in. <span style="{MUT}">It can’t reach the internet, your files or your issues. Close it whenever you like.</span></span></div></section>'
    return canvas("Try it, in a window of its own", p, chead(p, "Answer from the lock screen"), behind, side, over=win)

# ------------------------------------------------ Two agents at once
def CanvasTwo():
    p = Page()
    pen = Hand(900, 760, 61)
    pen.text(56, 66, "which one is faster?", 23, turn=-2)
    Y = 86
    things = [at(0, 0, pen.svg()), thing(p, 56, Y, "Shetland", "Two big buttons", "Version 3, just now", buttons(p, True, True, clock=30)), touched(p, "Shetland", 49, Y + 39, 250, 494, "Shetland changed the buttons", r=38),
              thing(p, 346, Y, "Niddy", "Swipe to answer", "Being made", half(p)), touched(p, "Niddy", 339, Y + 39, 250, 494, "Niddy is making this", r=38)]
    memo = Hand(214, 118, 66); memo.box(4, 4, 206, 110, 12, c="--ink").text(107, 46, "one hand,", 21, mid=True).text(107, 76, "no reading glasses", 19, mid=True)
    both = f'<div style="padding: 12px 14px 13px"><div style="display: flex; align-items: center; gap: 6px; font-weight: 700; white-space: nowrap">{p.av("Fred", 20)}{p.av("Shetland", 20)}You both changed this</div><p style="margin: 6px 0 10px; line-height: 1.45; text-wrap: pretty">Yours stands. Shetland had written “one hand, big letters”.</p><div style="display: flex; gap: 7px"><button style="{SEC}; height: 30px; padding: 0 10px">Take Shetland’s</button><button style="{QUIET}; height: 30px">Keep mine</button></div></div>'
    things += [at(630, 156, memo.svg("A box with the words: one hand, no reading glasses")), pop(618, 290, 244, "You both changed this", both), toolbar(p)]
    side = panel(p, "Changes", ul(change(p, "Shetland", "Made both buttons taller, for note 3.", "Just now", True), change(p, "Niddy", "Began a second screen: <strong>Swipe to answer</strong>.", "20 sec ago", True), change(p, "You", "Changed the words in a box.", "40 sec ago"), change(p, "Shetland", "Changed the words in the same box.", "45 sec ago", more=f'<span style="display: block; {SMALL}; {MUT}">Yours came after it and stands.</span>'), change(p, "You", "Asked Niddy for a second version.", "2 min ago")), under("Undo takes back only what you did, never an agent’s work."), 2)
    return canvas("Two agents at once", p, chead(p, "Answer from the lock screen", here(p, "Shetland", "", True) + here(p, "Niddy", "", True)), things, side)

# ------------------------------------------------ An agent waits for the next note
def CanvasWait():
    p = Page()
    X, Y = 40, 18
    things = [thing(p, X, Y, "Shetland", "Two big buttons", "Version 3", buttons(p, True, True, h=436, clock=30)), ring(X + 19, Y + 143, 198, 90, r=14)]
    who = lambda n, says, c="--mut", on=False, more="": f'<div role="menuitemradio" aria-checked="{"true" if on else "false"}" style="display: flex; align-items: flex-start; gap: 10px; padding: 8px 9px; border-radius: 8px; {"background: var(--sel); --ko: var(--sel)" if on else ""}">{p.av(n, 26)}<span style="flex: 1; min-width: 0; line-height: 1.35"><strong>{n}</strong><br><span style="{SMALL}; color: var({"--ink" if on else c})">{says}</span>{more}</span>{p.ic("check", 16, "color: var(--acc)") if on else ""}</div>'
    copy = f'<br><button style="{LINK}; margin-top: 4px">Copy a line for its chat</button>'
    menu = f'<div role="menu" aria-label="For whom" style="padding: 6px; border-top: 1px solid var(--line)"><p style="margin: 4px 9px 5px; {SMALL}; font-weight: 600; {MUT}">For whom?</p>{who("Shetland", "Waits for you now. Answers within seconds.", on=True)}{who("Niddy", "Busy. Hears it at its next step.")}{who("Weld", "Isn’t listening. Last heard from 25 min ago.", more=copy)}</div>'
    write = f'<div style="display: flex; align-items: center; gap: 9px; padding: 11px 14px 0">{spot(p, 4)}<strong style="flex: 1">The question</strong></div><div style="padding: 9px 14px 11px; display: flex; flex-direction: column; gap: 9px">{words("Can I answer with my voice, too?", 40)}<div style="display: flex; align-items: center; gap: 8px"><button aria-haspopup="menu" aria-expanded="true" style="{SEC}; height: 30px; padding: 0 8px; {SMALL}; font-weight: 500; background: var(--sel); --ko: var(--sel)">{p.av("Shetland", 20)}For Shetland{DOWN(p, 11)}</button><span style="flex: 1"></span><button style="{PRIM}; height: 30px; padding: 0 10px">Add note</button></div></div>{menu}'
    side_ = f'<div style="position: absolute; right: 12px; top: 12px; z-index: 2; display: flex; flex-direction: column; gap: 2px; padding: 4px; border: 1px solid var(--line); border-radius: 11px; background: var(--card); --ko: var(--card)">{tool(p, "rooms", "Talk")}{tool(p, "comment", "Notes, 3 open")}{tool(p, "away", "Changes")}</div>'
    things += [pop(X + 256, 62, 310, "A new note, and for whom", write), side_, toolbar(p, "Note", tight=True, zoom="65%")]
    return canvas("An agent waits for the next note, smallest window", p, chead(p, "Answer from the lock screen", here(p, "Shetland", "waits for you"), tight=True, right=""), things, tight=True)

G = [
 [("CanvasAll", "All canvases of a project", CanvasAll, False), ("CanvasEmpty", "An empty canvas, and how one begins", CanvasEmpty, False), ("CanvasSketch", "A sketch by hand, and the screen made from it", CanvasSketch, False)],
 [("CanvasMark", "Marking a spot, an area and a part, and writing the note", CanvasMark, False), ("CanvasThread", "The answer to a note, while the screen changes", CanvasThread, False), ("CanvasMarkDark", "Marking, dark", lambda: paper(dark("CanvasMark", "Marking, dark")()), False), ("CanvasWait", "An agent waits for the next note, smallest window", CanvasWait, True)],
 [("CanvasTalk", "Talking beside the canvas, with the agent’s work", CanvasTalk, False), ("CanvasTwo", "Two agents at once", CanvasTwo, False), ("CanvasTalkSmall", "Talking beside the canvas, smallest window", CanvasTalkSmall, True)],
 [("CanvasVersions", "Several versions, and picking one", CanvasVersions, False), ("CanvasChanged", "What changed between two versions", CanvasChanged, False), ("CanvasIssues", "Turn into issues", CanvasIssues, False), ("CanvasTry", "Try it, in a window of its own", CanvasTry, False), ("CanvasVersionsDark", "Several versions, dark", lambda: paper(dark("CanvasVersions", "Several versions, dark")()), False)],
]
