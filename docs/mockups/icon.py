"""The app's icon, three proposals on one sheet: at 512, 128, 32 and 16 pixels, in the Dock, and as the one-color sign in the menu bar.
Each is drawn on the Mac's own grid: 1024 wide, with the shape in the middle 824. The two smallest sizes are drawings of their own,
with a thicker line and nothing that would blur."""
import itertools, math
from kit import *

MUT = "color: var(--mut)"
W, H = 1888, 1296

# ------------------------------------------------ Lines
def curve(d):
    """A line of cubic curves: the start, then three points for each, all in full numbers."""
    return [d[0]] + [d[i:i + 3] for i in range(1, len(d), 3)]
def path(c): return f"M{c[0][0]:.1f} {c[0][1]:.1f}" + "".join("C" + " ".join(f"{x:.1f} {y:.1f}" for x, y in s) for s in c[1:])
def points(c, n=60):
    """Points along it, each with its direction."""
    out, a = [], c[0]
    for b, d, e in c[1:]:
        for i in range(n + (1 if e is c[-1][-1] else 0)):
            t = i / n; u = 1 - t
            x, y = (u**3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * d[k] + t**3 * e[k] for k in (0, 1))
            dx, dy = (3 * (u * u * (b[k] - a[k]) + 2 * u * t * (d[k] - b[k]) + t * t * (e[k] - d[k])) for k in (0, 1))
            m = math.hypot(dx, dy) or 1
            out.append((x, y, dx / m, dy / m))
        a = e
    return out
def fit(c, wide, high=None):
    """Put into the middle of 1024, so wide or so high."""
    ps = points(c); xs, ys = [q[0] for q in ps], [q[1] for q in ps]
    k = high / (max(ys) - min(ys)) if high else wide / (max(xs) - min(xs))
    cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    f = lambda q: (512 + (q[0] - cx) * k, 512 + (q[1] - cy) * k)
    return [f(c[0])] + [[f(q) for q in s] for s in c[1:]]
# The mark of the sidebar on its grid of 24, with rounder turns, so that a thick line isn't pinched inside them
MARK_ = curve([(2.5, 15.7), (3.6, 11.6), (4.9, 7.9), (7.1, 7.9), (10.1, 7.9), (11.2, 16.4), (14.4, 16.4), (17.2, 16.4), (17.3, 9.2), (21.5, 7.6)])
# The same line, running in at one edge and out at the other
THROUGH = curve([(-4, 18.6), (1, 18), (2.2, 7.6), (7.2, 7.6), (11.8, 7.6), (12.2, 16.4), (16.8, 16.4), (21.8, 16.4), (23, 6), (28, 5.4)])
# Thread and needle, on the grid of 1024
THREAD = curve([(286, 742), (286, 560), (278, 296), (386, 296), (500, 296), (560, 668), (780, 668)])

def squircle(x, y, s):
    """The Mac's rounded square: its corners begin softly."""
    r = s * .2237
    k = [(1.528665, 0), (1.08849296, 0), (.86840694, 0), (.63149379, .07491139), (.37282383, .16905956), (.16905956, .37282383), (.07491139, .63149379), (0, .86840694), (0, 1.08849296), (0, 1.528665)]
    corner = lambda fx, fy, back: [(x + (s - a * r if fx else a * r), y + (s - b * r if fy else b * r)) for a, b in (k[::-1] if back else k)]
    out = ""
    for i, (fx, fy, back) in enumerate(((1, 0, False), (1, 1, True), (0, 1, False), (0, 0, True))):
        c = corner(fx, fy, back)
        out += ("L" if i else "M") + f"{c[0][0]:.1f} {c[0][1]:.1f}" + "".join("C" + " ".join(f"{a:.1f} {b:.1f}" for a, b in c[j:j + 3]) for j in (1, 4, 7))
    return out + "Z"

# ------------------------------------------------ The three
LIGHTER = lambda c, much: f"color-mix(in srgb, {c} {100 - much}%, var(--card))"
DARKER = lambda c, much: f"color-mix(in srgb, {c} {100 - much}%, var(--ink))"
def ground(key, size, top, bottom, edge, always=False):
    """The shape, with light from above. `always`: its rim shows at the smallest sizes too."""
    m = 64 if size <= 16 else 100
    d = squircle(m, m, 1024 - 2 * m)
    shade = "" if size <= 32 else f'<path d="{squircle(m, m + 12, 1024 - 2 * m)}" fill="var(--ink)" opacity=".2" filter="url(#soft-{key})"></path>'
    defs = f'<linearGradient id="g-{key}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color: {top}"></stop><stop offset="1" style="stop-color: {bottom}"></stop></linearGradient><filter id="soft-{key}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"></feGaussianBlur></filter><clipPath id="in-{key}"><path d="{d}"></path></clipPath>'
    t = 6 if size > 32 else 1024 / size
    rim = f'<path d="{squircle(m + t / 2, m + t / 2, 1024 - 2 * m - t)}" fill="none" stroke="{edge}" stroke-width="{t:.0f}" opacity="{.5 if size > 32 else 1}"></path>' if size > 32 or always else ""
    return f'<defs>{defs}</defs>{shade}<path d="{d}" fill="url(#g-{key})"></path>', rim
def line_(c, width, color, more=""): return f'<path d="{path(c)}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round" {more}></path>'
IDS = itertools.count(1)
def own(inner):
    """Ids of its own for each drawing on the sheet, because most of them stand there more than once."""
    n = next(IDS)
    return re.sub(r'(\bid="|url\(#)([\w-]+)', rf"\g<1>\g<2>-{n}", inner)
def svg(size, inner, label, theme="fleece"):
    """An icon has its colors whatever stands around it: always the light ones of one theme."""
    return f'<svg class="t-{theme}-l" width="{size}" height="{size}" viewBox="0 0 1024 1024" role="img" aria-label="{label}" style="flex: none; display: block">{own(inner)}</svg>'
def mark(size):
    """A: the mark, white on blue."""
    wide, w = {16: (640, 164), 32: (590, 116)}.get(size, (560, 94))
    under, rim = ground(f"a{size}", size, LIGHTER("var(--acc)", 14), DARKER("var(--acc)", 14), LIGHTER("var(--acc)", 45))
    return svg(size, under + line_(fit(MARK_, wide), w, "var(--onacc)") + rim, "Proposal A")
WOOL = "color-mix(in srgb, var(--panel) 91%, var(--prog))"
def strand(c, w, step, lean, thread, gap, rim, light=""):
    """A strand of yarn: short thick threads that lie across it, one beside the other. Their round ends make its edge. `rim`: how much shows between two."""
    ps = points(c, 160); out, gone, last = [], step / 2, ps[0]
    for q in ps[1:]:
        gone += math.hypot(q[0] - last[0], q[1] - last[1]); last = q
        if gone < step: continue
        gone -= step
        x, y, tx, ty = q; h = (w - thread) / 2; nx, ny = -ty, tx
        a = (x + nx * h - tx * lean, y + ny * h - ty * lean); b = (x - nx * h + tx * lean, y - ny * h + ty * lean)
        bend = lean * .7
        d = f"M{a[0]:.1f} {a[1]:.1f}C{a[0] + tx * bend:.1f} {a[1] + ty * bend:.1f} {b[0] - tx * bend:.1f} {b[1] - ty * bend:.1f} {b[0]:.1f} {b[1]:.1f}"
        out.append(f'<path d="{d}" fill="none" stroke="{gap}" stroke-width="{thread + 2 * rim}" stroke-linecap="round"></path><path d="{d}" fill="none" stroke="{WOOL}" stroke-width="{thread}" stroke-linecap="round"></path>' + (f'<path d="{d}" fill="none" stroke="{light}" stroke-width="{thread * .22:.1f}" stroke-linecap="round" transform="translate(-4 -7)"></path>' if light else ""))
    return "".join(out)
def cutline(c, w, at, wide, color, key):
    """The strand where threads would blur: a line with slanting cuts."""
    ps = points(c, 160); cuts = ""
    for a in at:
        x, y, tx, ty = ps[round(a * (len(ps) - 1))]
        cuts += f'<path d="M{x - ty * 170 - tx * 60:.0f} {y + tx * 170 - ty * 60:.0f}L{x + ty * 170 + tx * 60:.0f} {y - tx * 170 + ty * 60:.0f}" stroke="black" stroke-width="{wide}"></path>'
    return f'<mask id="cut-{key}" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">{line_(c, w, "white")}{cuts}</mask><g mask="url(#cut-{key})">{line_(c, w, color)}</g>'
def yarn(size):
    """B: the same line as a strand of yarn that comes in at one edge and goes out at the other. In the colors of Black Sheep."""
    key = f"b{size}"
    c = fit(THROUGH, 1060)
    under, rim = ground(key, size, LIGHTER("var(--acc)", 12), DARKER("var(--acc)", 30), LIGHTER("var(--acc)", 40))
    gap = "color-mix(in srgb, var(--prog) 45%, var(--acc))"
    if size == 16: inner = line_(c, 176, WOOL)
    elif size == 32: inner = cutline(c, 150, (.2, .3, .4, .5, .6, .7, .8), 34, WOOL, key)
    else:
        shade = f'<g transform="translate(0 20)" opacity=".36" filter="url(#soft-{key})">{line_(c, 128, "var(--ink)")}</g>'
        inner = shade + strand(c, 150, 54, 62, 50, gap, *((5, "var(--card)") if size > 128 else (9,)))
    return svg(size, f'{under}<g clip-path="url(#in-{key})">{inner}</g>{rim}', "Proposal B", "sheep")
def needle(w, eye, hole):
    """Its point is at the top. `eye`: how high the hole is that the thread goes through, `hole` how wide."""
    x, top_, low, tip = 730, 226, 790, w * .07
    body = f"M{x - tip:.0f} {top_ + tip:.0f}Q{x} {top_ - tip:.0f} {x + tip:.0f} {top_ + tip:.0f}L{x + w * .46:.0f} {top_ + 330}Q{x + w / 2} {top_ + 390} {x + w / 2} {low - w / 2}A{w / 2} {w / 2} 0 0 1 {x - w / 2} {low - w / 2}Q{x - w / 2} {top_ + 390} {x - w * .46:.0f} {top_ + 330}Z"
    if not hole: return body, ""
    y1, y2 = low - w * .3 - eye, low - w * .3
    r = hole / 2
    return body, f"M{x - r} {y1 + r}a{r} {r} 0 0 1 {hole} 0V{y2 - r}a{r} {r} 0 0 1 {-hole} 0Z"
def tool(size):
    """C: needle and thread, and together they are an N."""
    key = f"c{size}"
    under, rim = ground(key, size, "var(--card)", "var(--sel)", "color-mix(in srgb, var(--mut) 45%, var(--card))", True)
    w, thick, eye, hole = {16: (170, 156, 0, 0), 32: (138, 110, 0, 0)}.get(size, (98, 64, 164, 42))
    body, hole_ = needle(w, eye, hole)
    brass = "var(--prog)" if size <= 32 else f"url(#brass-{key})"
    defs = f'<defs><linearGradient id="brass-{key}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color: {LIGHTER("var(--prog)", 26)}"></stop><stop offset="1" style="stop-color: {DARKER("var(--prog)", 12)}"></stop></linearGradient><clipPath id="at-{key}"><path d="M0 0H{730 + hole / 2}V1024H0Z"></path></clipPath></defs>'
    needle_ = f'<path d="{body}{hole_}" fill="{brass}" fill-rule="evenodd"></path>'
    thread = f'<g clip-path="url(#at-{key})">{line_(THREAD, thick, "var(--acc)")}</g>'  # it goes into the eye, and on behind the needle
    return svg(size, under + defs + (needle_ + thread if hole else thread + needle_) + rim, "Proposal C")

# ------------------------------------------------ The sign in the menu bar: one color, 18 pixels
def sign(which):
    if which == "a": inner = line_(fit(MARK_, 860), 150, "currentColor")
    elif which == "b":  # with both its ends, not from edge to edge as in the icon: a sign has no edges that could cut it
        inner = cutline(fit(MARK_, 800), 190, (.2, .5, .8), 52, "currentColor", "sign")
    else:
        body, _ = needle(158, 0, 0)
        inner = f'<g transform="translate(-150 -138) scale(1.28)"><mask id="gap" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024"><path d="M0 0H1024V1024H0Z" fill="white"></path><path d="{body}" fill="black" stroke="black" stroke-width="52"></path></mask><g mask="url(#gap)">{line_(THREAD, 118, "currentColor")}</g><path d="{body}" fill="currentColor"></path></g>'
    return f'<svg width="18" height="18" viewBox="0 0 1024 1024" aria-hidden="true" style="flex: none; display: block">{own(inner)}</svg>'
def menubar(which, mode, number):
    """A piece of the Mac's menu bar."""
    n = '<span style="font-weight: 600">4</span>' if number else ""
    gray = lambda w: f'<span style="width: {w}px; height: 8px; border-radius: 4px; background: var(--mut); opacity: .45"></span>'
    return f'<div class="t-fleece-{mode}" style="display: flex; align-items: center; gap: 13px; height: 28px; padding: 0 12px; border-radius: 6px; background: var(--panel); color: var(--ink); font-size: 13px; box-shadow: inset 0 0 0 1px var(--line)">{gray(46)}{gray(28)}<span style="flex: 1"></span><span style="display: flex; align-items: center; gap: 5px">{sign(which)}{n}</span>{gray(16)}<span>2:47 PM</span></div>'
def dock(icon, mode):
    """Between plain shapes, as it stands among other apps."""
    plain = [("var(--rev)", 55), ("var(--mut)", 72), ("var(--done)", 48), None, ("var(--prog)", 52), ("var(--line)", 0), ("var(--stuck)", 58)]
    other = lambda c, much: f'<svg width="64" height="64" viewBox="0 0 1024 1024" aria-hidden="true" style="flex: none; display: block"><path d="{squircle(100, 100, 824)}" fill="color-mix(in srgb, {c} {100 - much}%, var(--card))"></path></svg>'
    ours = f'<span style="position: relative; display: block">{icon}<span style="position: absolute; left: 50%; bottom: -5px; width: 4px; height: 4px; margin-left: -2px; border-radius: 2px; background: var(--ink)"></span></span>'
    row = "".join(f'{ours}' if x is None else other(*x) for x in plain)
    return f'<div class="t-fleece-{mode}" style="display: flex; justify-content: center; padding: 13px 0; border-radius: 12px; background: var(--sel)"><div style="display: flex; gap: 4px; padding: 7px 9px 10px; border-radius: 21px; background: color-mix(in srgb, var(--panel) 70%, var(--sel)); box-shadow: 0 0 0 1px var(--line)">{row}</div></div>'

# ------------------------------------------------ The sheet
ALL = [("a", mark, "A. The line, white on blue", "The mark of the sidebar as it is now, a little more careful: rounder turns, exactly in the middle, and drawings of their own for the two smallest sizes."),
       ("b", yarn, "B. The line as a strand of yarn", "The same line, twisted of threads. It comes in at one edge and goes out at the other, because the work goes on. In the colors of the theme Black Sheep."),
       ("c", tool, "C. Needle and thread", "Together they are an N. The thread is the work, and the needle is what takes it further. Light, because most icons beside it aren’t.")]
def AppIcon():
    global IDS
    IDS = itertools.count(1)  # the same ids each time, whatever was drawn before
    p = Page()
    cap = lambda t: f'<span style="font-size: 13px; {MUT}">{t}</span>'
    def one(which, draw, name, why):
        sizes = "".join(f'<figure style="margin: 0; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 7px">{draw(s)}<figcaption>{cap(s)}</figcaption></figure>' for s in (128, 32, 16))
        bars = "".join(menubar(which, mode, n) for mode in "ld" for n in (True, False))
        return f'<section style="width: 560px; display: flex; flex-direction: column; gap: 20px"><div><h2 style="margin: 0; font-size: 21px; line-height: 1.25; font-weight: 700">{name}</h2><p style="margin: 6px 0 0; min-height: 66px; font-size: 15px; line-height: 1.5; {MUT}">{why}</p></div><div style="display: flex; justify-content: center; margin: -36px 0 -30px">{draw(512)}</div><div style="display: flex; justify-content: center; align-items: flex-end; gap: 44px">{sizes}</div><div style="display: flex; flex-direction: column; gap: 9px">{cap("In the Dock, light and dark")}{dock(draw(64), "l")}{dock(draw(64), "d")}</div><div style="display: flex; flex-direction: column; gap: 9px">{cap("In the menu bar, with a number and without")}<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 9px">{bars}</div></div></section>'
    body = f'<h1 style="margin: 0; font-size: 28px; line-height: 1.2; font-weight: 700">The app’s icon: three proposals</h1><div style="display: flex; justify-content: space-between">{"".join(one(*a) for a in ALL)}</div>'
    return wrap("The app’s icon: three proposals", body, p, W, H, f"box-sizing: border-box; width: {W}px; height: {H}px; padding: 48px 56px; display: flex; flex-direction: column; gap: 32px; background: var(--panel)", tweak=False)
