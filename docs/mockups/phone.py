"""Stage 2: the phone. The web app on an iPhone's Home Screen, 390 by 844, and what belongs to it on the Mac:
pairing a phone, and canceling a lost one. What there is to press stands low on the screen, where the thumb is."""
import random
from kit import *
from accounts import MONO, footer, line, says, title
from board import ISS
from daily import CARET, DOWN, page, seg, switch
from icon import tool
from issue import TEXT, issue14, scene, sign
from needs_you import HIDDEN, LOOK, OTHER, newsmark
from screens import MUT, PH
from teams import form
from waiting import SAID6

# ------------------------------------------------ What every screen of the phone has
PAD = 20
BIG = "box-sizing: border-box; width: 100%; min-height: 52px; padding: 6px 18px; border-radius: 12px; display: flex; align-items: center; justify-content: center; gap: 9px; font-size: 17px; font-weight: 700; line-height: 1.25; text-align: center"
YES = BIG + "; border: 0; background: var(--acc); color: var(--onacc); --ko: var(--acc)"
OTHER_ = BIG + "; border: 1px solid var(--line); background: var(--card); --ko: var(--card); font-weight: 600"
ROUND = "flex: none; width: 44px; height: 44px; padding: 0; display: grid; place-items: center; border: 0; border-radius: 22px; background: none"
TEXT_ = "border: 0; background: none; min-height: 44px; padding: 0 8px; font-size: 17px"
def to(name): return f'href="{name}.dc.html"'
def at(n):
    """To the phone's drawing of this issue, if it has one."""
    return to({14: "PhoneIssue", 15: "PhoneAsk", 6: "PhoneCheck", 21: "PhoneNext"}[n]) if n in (14, 15, 6, 21) else ""
def status(time="2:47", net="wifi", ink="inherit"):
    """What the iPhone itself shows at the top."""
    bars = "".join(f'<rect x="{i * 5}" y="{8 - i * 2.4}" width="3.2" height="{4 + i * 2.4}" rx="1"></rect>' for i in range(4))
    waves = '<path d="M1 4.6a11 11 0 0 1 15 0M3.8 7.6a7 7 0 0 1 9.400 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path><circle cx="8.500" cy="10.800" r="1.500"></circle>'
    plane = '<path d="M8.500.6c.8 0 1.200.9 1.200 2v2.500l6 3.700v1.500l-6-1.900v2.700l1.700 1.200v1.100l-2.900-.8-2.900.8v-1.100l1.700-1.200V8.400l-6 1.900V8.800l6-3.700V2.600c0-1.100.4-2 1.200-2z"></path>'
    left = f'<svg width="19" height="13" viewBox="0 0 19 13" fill="currentColor">{bars}</svg>' if net == "wifi" else ""
    mid = f'<svg width="17" height="14" viewBox="0 0 17 14" fill="currentColor">{waves if net == "wifi" else plane}</svg>'
    batt = '<svg width="27" height="13" viewBox="0 0 27 13"><rect x=".6" y=".6" width="22.800" height="11.800" rx="3.600" fill="none" stroke="currentColor" stroke-opacity=".5" stroke-width="1.200"></rect><rect x="2.300" y="2.300" width="15" height="8.400" rx="2.200" fill="currentColor"></rect><path d="M25 4.400v4.200c.9-.3 1.500-1.200 1.500-2.100S25.900 4.700 25 4.400z" fill="currentColor" fill-opacity=".5"></path></svg>'
    return f'<div data-pic aria-hidden="true" style="position: absolute; z-index: 5; top: 0; left: 0; right: 0; height: 54px; box-sizing: border-box; padding: 19px 30px 0 44px; display: flex; justify-content: space-between; align-items: center; color: {ink}"><span style="font-size: 17px; font-weight: 600">{time}</span><span style="display: flex; align-items: center; gap: 6px">{left}{mid}{batt}</span></div>'
def home(ink="var(--ink)"): return f'<div data-pic aria-hidden="true" style="position: absolute; z-index: 5; left: 50%; bottom: 8px; width: 138px; height: 5px; margin-left: -69px; border-radius: 3px; background: {ink}"></div>'
def screen(t, p, body, dark=False, time="2:47", net="wifi", ink="inherit", homeink="var(--ink)", small=False):
    if small: return tiny(t, p, body, time)
    return wrap("Phone: " + t, status(time, net, ink) + body + home(homeink), p, 390, 844, PH + "; position: relative; font-size: 16px", mode="Dark" if dark else "Light")
def tiny(t, p, body, time):
    """The smallest iPhone that has to do, 320 by 568: one with a button below its screen, set to show everything bigger. Only what is around it gets narrower: nothing to press does."""
    batt = '<svg width="24" height="11" viewBox="0 0 24 11"><rect x=".5" y=".5" width="20" height="10" rx="2.600" fill="none" stroke="currentColor"></rect><rect x="2" y="2" width="13" height="7" rx="1.400" fill="currentColor"></rect><path d="M22 3.500v4c.7-.3 1.200-1 1.200-2s-.5-1.700-1.200-2z" fill="currentColor"></path></svg>'
    bars = '<svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor">' + "".join(f'<rect x="{i * 4.400:.1f}" y="{7.500 - i * 2.300:.1f}" width="3" height="{3.500 + i * 2.300:.1f}" rx=".8"></rect>' for i in range(4)) + "</svg>"
    top_ = f'<div data-pic aria-hidden="true" style="position: absolute; z-index: 5; inset: 0 0 auto; height: 20px; padding: 0 7px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; font-size: 13px; font-weight: 600"><span style="display: flex">{bars}</span>{time}<span style="display: flex; justify-content: flex-end">{batt}</span></div>'
    for a, b in ((f"padding: 54px 12px 2px 8px", "padding: 20px 6px 0 2px"), ("padding: 12px 16px 32px; display", "padding: 9px 12px 10px; display"), ("gap: 9px; background: var(--panel)", "gap: 7px; background: var(--panel)"), (f"padding: 12px {PAD}px 0", "padding: 4px 14px 0"), ("font-size: 25px; line-height: 1.22", "font-size: 21px; line-height: 1.22")): body = body.replace(a, b)
    return wrap("Phone, the smallest: " + t, top_ + body, p, 320, 568, PH.replace("390px", "320px").replace("844px", "568px") + "; position: relative; font-size: 16px")
def tabs(p, on, n=4, new=True):
    """The four places. The number is the one that the app's icon has too."""
    def t(k, ic, l, href, mark=""):
        return f'<a {to(href)} {"aria-current=\"page\"" if k == on else ""} style="position: relative; flex: 1; min-height: 50px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; font-size: 13px; font-weight: {600 if k == on else 500}; color: var({"--acc" if k == on else "--mut"})">{p.ic(ic, 25)}{l}{mark}</a>'
    count = f'<span style="position: absolute; top: 0; left: 50%; margin-left: 7px; min-width: 19px; box-sizing: border-box; padding: 0 5px; border-radius: 10px; background: var(--stuck); color: var(--panel); font-size: 13px; line-height: 19px; font-weight: 700; text-align: center">{n}</span>' if n else ""
    dot = '<span role="img" aria-label="Something new" style="position: absolute; top: 3px; left: 50%; margin-left: 11px; width: 9px; height: 9px; border-radius: 5px; background: var(--acc)"></span>' if new else ""
    return f'<nav aria-label="Main" style="--ko: var(--side); flex: none; display: flex; padding: 6px 8px 28px; border-top: 1px solid var(--line); background: var(--side)">{t("waiting", "waiting", "Waiting", "PhoneWaits", count)}{t("inbox", "inbox", "Inbox", "PhoneInbox", dot)}{t("issues", "mine", "Issues", "PhoneListNow")}{t("crew", "crew", "Crew", "PhoneCrew")}</nav>'
def head(p, t, extra=""):
    """The name of a place. Your own face leads to the settings of this phone."""
    me = f'<a {to("PhoneSettingsNow")} aria-label="Settings of this phone" style="{ROUND}; margin-right: -4px">{p.av("Fred", 34)}</a>'
    return f'<header style="flex: none; display: flex; align-items: center; gap: 4px; padding: 58px {PAD}px 8px"><h1 style="flex: 1; margin: 0; font-size: 29px; line-height: 1.15; font-weight: 700">{t}</h1>{extra}{me}</header>'
def back(p, t, right="", where="PhoneWaits"):
    return f'<header style="flex: none; display: flex; align-items: center; min-height: 44px; padding: 54px 12px 2px 8px"><a {to(where)} style="display: flex; align-items: center; gap: 2px; min-height: 44px; padding: 0 10px 0 2px; font-size: 17px; font-weight: 500; color: var(--acc)"><span style="display: flex; transform: rotate(180deg)">{p.ic("chevron", 24)}</span>{t}</a><span style="margin-left: auto; display: flex; align-items: center">{right}</span></header>'
def goes_on(inner, pad=f"6px {PAD}px 0", extra=""):
    """What can be scrolled. The screen ends where it ends."""
    return f'<div data-goes-on style="flex: 1; min-height: 0; overflow: hidden; padding: {pad}; {extra}">{inner}</div>'
def low(inner, line_=True, pad="12px 16px 32px"):
    """What there is to press, at the bottom."""
    return f'<div style="flex: none; box-sizing: border-box; padding: {pad}; display: flex; flex-direction: column; gap: 9px; background: var(--panel); {"border-top: 1px solid var(--line)" if line_ else ""}">{inner}</div>'
def small(t, extra=""): return f'<p style="margin: 0; font-size: 15px; line-height: 1.45; {MUT}; {extra}">{t}</p>'
def words(p, name, hint, value=""):
    """A line to write in, with its button."""
    return f'<div style="display: flex; align-items: center; gap: 6px; box-sizing: border-box; min-height: 52px; padding: 3px 4px 3px 18px; border: 1px solid var(--line); border-radius: 26px; background: var(--card); --ko: var(--card)"><label for="{name}" {HIDDEN}>{hint}</label><input id="{name}" placeholder="{hint}" value="{value}" style="flex: 1; min-width: 0; height: 44px; padding: 0; border: 0; background: none; font-size: 17px"><button aria-label="Send" style="{ROUND}; color: var(--mut)">{p.ic("send", 23)}</button></div>'
def band(p, ic, t, more, href):
    """Above the tabs, where the thumb is: something is in between, and what waits because of it."""
    return f'<a {to(href)} role="status" style="flex: none; display: flex; align-items: center; gap: 12px; min-height: 56px; box-sizing: border-box; padding: 8px 14px 8px 18px; border-top: 1px solid var(--line); background: var(--soft); --ko: var(--soft)">{p.ic(ic, 24, "color: var(--acc)")}<span style="flex: 1; min-width: 0; line-height: 1.3"><strong style="font-weight: 700">{t}</strong><br><span style="font-size: 15px">{more}</span></span>{p.ic("chevron", 19)}</a>'
def sheet(p, label, inner, top=0):
    """Something that comes up from below. What was there stays behind it."""
    grip = '<span aria-hidden="true" style="align-self: center; width: 38px; height: 5px; border-radius: 3px; background: var(--line)"></span>'
    return f'<div style="position: absolute; inset: 0; z-index: 3; display: flex; flex-direction: column; justify-content: flex-end; background: rgba(10, 14, 20, .42)"><section role="dialog" aria-label="{label}" style="--ko: var(--card); box-sizing: border-box; {f"height: {844 - top}px; " if top else ""}padding: 9px {PAD}px 34px; border-radius: 22px 22px 0 0; background: var(--card); display: flex; flex-direction: column; gap: 14px">{grip}{inner}</section></div>'
def h2(t, extra=""): return f'<h2 style="margin: 0; font-size: 21px; line-height: 1.25; font-weight: 700; text-wrap: balance; {extra}">{t}</h2>'
def keyboard(done="return"):
    """The iPhone brings its own. Here it only shows how much room is left."""
    cap = lambda t, w="flex: 1", look="background: var(--card)": f'<span style="{w}; height: 43px; display: grid; place-items: center; border-radius: 6px; {look}; box-shadow: 0 1px 0 var(--line); font-size: {21 if len(t) == 1 else 16}px">{t}</span>'
    rows = [("qwertyuiop", 0), ("asdfghjkl", 19), ("zxcvbnm", 0)]
    dim = "background: var(--line)"
    out = "".join(f'<span style="display: flex; gap: 6px; padding: 0 {pad}px">{cap("⇧", "width: 44px; margin-right: 8px", dim) if r[0] == "z" else ""}{"".join(cap(c) for c in r)}{cap("⌫", "width: 44px; margin-left: 8px", dim) if r[0] == "z" else ""}</span>' for r, pad in rows)
    return f'<div data-pic aria-hidden="true" style="flex: none; height: 292px; box-sizing: border-box; padding: 9px 4px 0; display: flex; flex-direction: column; gap: 11px; background: var(--sel)">{out}<span style="display: flex; gap: 6px">{cap("123", "width: 92px", dim)}{cap("space")}{cap(done, "width: 92px", dim)}</span></div>'

# ------------------------------------------------ Pairing, on the phone
SHARE = lambda size=24: f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" aria-hidden="true" style="flex: none; color: var(--acc)"><path d="M12 15V3.500M8 7l4-3.800L16 7M8.500 10H6v10.500h12V10h-2.500" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round"></path></svg>'
def code(size, seed, dim=False):
    """Looks like a picture to scan, and says nothing."""
    r, n, on = random.Random(seed), 33, []
    corner = lambda x, y: (x < 8 or x > n - 9) and y < 8 or x < 8 and y > n - 9
    for y in range(n):
        for x in range(n):
            if not corner(x, y) and r.random() < .48: on.append(f"M{x} {y}h1v1h-1z")
    eyes = "".join(f'<path d="M{x} {y}h7v7h-7zM{x + 1} {y + 1}v5h5v-5zM{x + 2} {y + 2}h3v3h-3z" fill-rule="evenodd"></path>' for x, y in ((0, 0), (n - 7, 0), (0, n - 7)))
    return f'<svg data-pic width="{size}" height="{size}" viewBox="-2 -2 {n + 4} {n + 4}" role="img" aria-label="A picture to scan" style="display: block; border-radius: 10px; background: #FFFFFF; {"opacity: .25" if dim else ""}"><g fill="#14181C" shape-rendering="crispEdges"><path d="{"".join(on)}"></path>{eyes}</g></svg>'
def steps(*rows):
    n = lambda i, t: f'<li style="display: flex; gap: 14px; align-items: center; min-height: 52px"><span style="flex: none; width: 30px; height: 30px; border-radius: 15px; background: var(--soft); color: var(--acc); font-weight: 700; line-height: 30px; text-align: center">{i}</span><span style="font-size: 17px; line-height: 1.4">{t}</span></li>'
    return f'<ol style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px">{"".join(n(i + 1, t) for i, t in enumerate(rows))}</ol>'
MENU = '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" style="flex: none; color: var(--acc)"><path d="M4 7h16M4 12h16M4 17h10" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"></path></svg>'
def PhoneAdd():
    """The bar and the words are those of Apple's guide for the iPhone, "Turn a website into an app in Safari on iPhone"."""
    p = Page()
    there = f'<span style="display: inline-flex; vertical-align: -6px; margin: 0 1px">{MENU}</span>'
    body = f'<div style="flex: 1; padding: 80px 26px 0; display: flex; flex-direction: column; gap: 17px"><span style="display: flex">{tool(76)}</span><div style="display: flex; flex-direction: column; gap: 9px">{h2("Put Nonlinear on your Home Screen", "font-size: 28px; line-height: 1.18")}<p style="margin: 0; font-size: 17px; line-height: 1.5">It works from there only. Here in Safari it can’t keep anything, so it shows nothing.</p></div>'
    body += steps(f"Press {there} left of the address, then <strong>Share</strong>.", "Scroll down, and choose <strong>Add to Home Screen</strong>.", "Turn on <strong>Open as Web App</strong>, and press <strong>Add</strong>.", "Open Nonlinear from your Home Screen.") + small("If your iPhone shows three dots or Share there instead, press that.") + "</div>"
    arrow = '<svg width="26" height="34" viewBox="0 0 26 34" aria-hidden="true" style="color: var(--acc)"><path d="M13 2v28M4 21l9 9.500 9-9.500" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></path></svg>'
    glass = "border: 1px solid var(--line); border-radius: 25px; height: 50px; box-sizing: border-box; background: var(--well)"
    again = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M18.500 9.500A7.500 7.500 0 1 0 19.500 13M19 4.500v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>'
    pages = '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.500 8.500h11v11h-11zM15.500 8V4.500h-11v11H8" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"></path></svg>'
    bar = f'<div data-pic role="img" aria-label="Safari’s own bar: the page menu is left of the address" style="flex: none; padding: 0 20px 30px"><div style="padding: 0 0 6px 67px">{arrow}</div><div style="display: flex; gap: 8px"><span style="{glass}; width: 50px; display: grid; place-items: center; {MUT}"><span style="display: flex; transform: rotate(180deg)">{p.ic("chevron", 24)}</span></span><span style="{glass}; flex: 1; display: flex; align-items: center; padding: 0 14px 0 4px"><span style="width: 40px; height: 40px; display: grid; place-items: center; border-radius: 20px; background: var(--soft)">{MENU}</span><span style="flex: 1; text-align: center; font-size: 16px">nonlinear.example</span>{again}</span><span style="{glass}; width: 50px; display: grid; place-items: center">{pages}</span></div></div>'
    return screen("put it on your Home Screen", p, body + bar)
def PhoneScan():
    """The camera. It finds the picture by itself, so there is nothing to press for it."""
    p = Page()
    c = 'position: absolute; width: 38px; height: 38px; border: 0 solid #FFFFFF'
    frame = f'<span style="{c}; top: 0; left: 0; border-width: 5px 0 0 5px; border-top-left-radius: 18px"></span><span style="{c}; top: 0; right: 0; border-width: 5px 5px 0 0; border-top-right-radius: 18px"></span><span style="{c}; bottom: 0; left: 0; border-width: 0 0 5px 5px; border-bottom-left-radius: 18px"></span><span style="{c}; bottom: 0; right: 0; border-width: 0 5px 5px 0; border-bottom-right-radius: 18px"></span>'
    mac = f'<div style="position: absolute; left: -46px; right: -46px; top: 176px; height: 336px; transform: rotate(-3deg); border: 13px solid #0B0D0F; border-radius: 18px; background: #E3E8EA; display: grid; place-items: center"><div style="padding: 15px; border-radius: 14px; background: #FFFFFF; box-shadow: 0 10px 30px rgba(10, 14, 20, .25)">{code(190, 7)}</div></div>'
    view = f'<div data-goes-on style="position: relative; flex: 1; min-height: 0; overflow: hidden; background: #2B3136">{mac}<div style="position: absolute; inset: 0 0 auto; padding: 66px 26px 26px; background: rgba(11, 13, 15, .78); color: #FFFFFF">{h2("Scan the picture on your Mac", "font-size: 24px")}<p style="margin: 6px 0 0; font-size: 16px; line-height: 1.45">There: Preferences, Phones, Add a phone.</p></div><div aria-hidden="true" style="position: absolute; left: 66px; top: 228px; width: 258px; height: 258px">{frame}</div></div>'
    body = view + low(small("If the camera stays black, try one of these.") + f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px"><button style="{OTHER_}; font-size: 16px; padding: 6px">{p.ic("proof", 20)}Use a photo</button><button style="{OTHER_}; font-size: 16px; padding: 6px">{p.ic("same", 20)}Paste the code</button></div>', False, "16px 16px 36px")
    return screen("scanning the picture", p, body, ink="#FFFFFF")
SPIN = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" style="flex: none; color: var(--acc)"><circle cx="12" cy="12" r="9" fill="none" stroke="var(--line)" stroke-width="3"></circle><path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"></path></svg>'
def digits(size, gap): return f'<p aria-label="4 1 7 0 8 2" style="margin: 0; display: flex; justify-content: center; gap: {gap}px; font-size: {size}px; line-height: 1; font-weight: 700; font-variant-numeric: tabular-nums"><span>417</span><span>082</span></p>'
def PhoneDigits():
    p = Page()
    body = f'<div style="flex: 1; padding: 104px 26px 0; display: flex; flex-direction: column; gap: 30px"><div style="display: flex; flex-direction: column; gap: 9px">{h2("Does your Mac show the same number?", "font-size: 28px; line-height: 1.18")}<p style="margin: 0; font-size: 17px; line-height: 1.5">If it does, this phone really talks to your Mac, and to nobody else.</p></div><div style="padding: 38px 0; border-radius: 18px; background: var(--well)">{digits(60, 22)}</div><p role="status" style="margin: 0; display: flex; gap: 12px; font-size: 17px; line-height: 1.45">{SPIN}<span>Now press <strong>Yes, that’s my phone</strong> on your Mac. Until then this phone gets nothing.</span></p></div>'
    return screen("the same number on both", p, body + low(f'<button style="{OTHER_}">The numbers are different</button>', False, "12px 16px 40px"))
def notice(who, what, when, pic=""):
    """What the iPhone shows. It says who and what kind of thing, and never a word of an issue."""
    return f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 15px 13px 13px; border-radius: 22px; background: color-mix(in srgb, var(--card) 88%, transparent); color: var(--ink)"><span style="display: flex">{tool(40)}</span><span style="flex: 1; min-width: 0; line-height: 1.3"><span style="display: flex; justify-content: space-between; gap: 8px"><strong style="font-size: 16px">{who}</strong><span style="font-size: 14px; {MUT}">{when}</span></span><span style="font-size: 16px">{what}</span></span></div>'
def PhoneTell():
    p = Page()
    has = lambda t: f'<li style="display: flex; align-items: center; gap: 11px; min-height: 30px">{p.st("done", 21)}{t}</li>'
    body = f'<div style="flex: 1; padding: 92px 26px 0; display: flex; flex-direction: column; gap: 26px"><div style="display: flex; flex-direction: column; gap: 12px">{h2("This phone is paired", "font-size: 28px; line-height: 1.18")}<ul style="list-style: none; margin: 0; padding: 0; font-size: 17px">{has("Your 42 open issues are here")}{has("4 things are waiting for you")}{has("It works without internet, too")}</ul></div><div style="padding: 20px 18px 22px; border-radius: 18px; background: var(--well); display: flex; flex-direction: column; gap: 14px">{h2("Should it tell you when an agent needs you?")}<div data-pic>{notice("Jacob has a question", "Open Nonlinear to answer.", "now")}</div>{small("It says who and why. What is in your issues never stands on the locked screen.")}</div></div>'
    return screen("paired, and may it tell you", p, body + low(f'<button style="{YES}">Yes, let my iPhone ask</button><a {to("PhoneWaits")} style="{BIG}; font-weight: 600; {MUT}">Not now</a>', False, "12px 16px 34px"))

# ------------------------------------------------ Waiting on you
def waitrow(p, who, n, when, t, href="", sent="", first=False):
    """One thing that waits. `sent`: you answered it, and it is on its way."""
    more = f'<span style="display: block; font-size: 17px; line-height: 1.35; font-weight: 600">You: {sent}</span><span style="display: flex; align-items: center; gap: 6px; margin-top: 3px; font-size: 15px; font-weight: 600; color: var(--acc)">{p.ic("away", 17)}Waiting for your Mac</span>' if sent else ""
    return f'<a {href} style="display: flex; gap: 13px; padding: 13px 0 14px; {"" if first else "border-top: 1px solid var(--line)"}">{p.av(who, 40)}<span style="flex: 1; min-width: 0"><span style="display: flex; justify-content: space-between; font-size: 15px; {MUT}"><span>{who}, NON-{n}</span><span>{when}</span></span><span style="display: block; font-size: 17px; line-height: 1.3; {MUT if sent else "font-weight: 600"}">{t}</span>{more}</span></a>'
def part(t, n, rows): return f'<section style="margin-bottom: 10px"><h2 style="margin: 0; padding: 6px 0 0; font-size: 15px; font-weight: 600; {MUT}">{t} <span style="font-weight: 400">{n}</span></h2>{rows}</section>'
Q15 = "Should answered questions stay in the inbox for a day?"
Q21 = "The import failed three times. Keep trying, or hand it over?"
def PhoneWaits():
    p = Page()
    ask = waitrow(p, "Jacob", 15, "8 min", Q15, at(15), first=True) + waitrow(p, "Weld", 21, "25 min", Q21, at(21)) + waitrow(p, "Romney", 9, "1 hr", "Which pencil line do you like: thin or medium?")
    body = head(p, "Waiting on you") + goes_on(part("To answer", 3, ask) + part("To check", 1, waitrow(p, "Merino", 6, "Yesterday", ISS[6][2], at(6), first=True)) + part("Passed on for you", 1, waitrow(p, "Merino", 6, "20 min", "OK to remove 3 finished worktrees?", to("PhoneSaid"), first=True)))
    return screen("Waiting on you", p, body + low(f'<a {at(15)} style="{YES}">Go through all 4</a>', False, "8px 16px 12px") + tabs(p, "waiting"))
def asking(p, who, n, when, t, quote, meanwhile, pick, other, number=0, toast="", tight=False):
    later = "" if not number else f'<span style="font-size: 15px; {MUT}">{number} of 4</span><a {to("PhoneNext") if number == 1 else to("PhoneCheck")} style="{TEXT_}; display: flex; align-items: center; margin-left: 8px; font-weight: 500; color: var(--acc)">Later</a>'
    who_ = f'<div style="display: flex; align-items: center; gap: 13px">{p.av(who, 40 if tight else 48)}<div style="line-height: 1.35"><div style="font-size: 17px; font-weight: 700">{who} is asking</div><span style="font-size: 15px; {MUT}">NON-{n}, {when}</span></div></div>'
    said = goes_on(f'{toast}{who_}<div style="display: flex; flex-direction: column; gap: {8 if tight else 12}px; margin-top: {9 if tight else 18}px">{h2(t, "font-size: 25px; line-height: 1.22")}<p style="margin: 0; font-size: {16 if tight else 17}px; line-height: {1.42 if tight else 1.5}">{quote}</p>{small(meanwhile)}</div>', f"12px {PAD}px 0")
    best = f'<button style="{YES}; min-height: {54 if tight else 62}px; flex-direction: column; gap: 0">{pick}<span style="font-size: 14px; font-weight: 500">{who}’s pick</span></button>'
    return back(p, "Waiting", later) + said + low(f'{best}<button style="{OTHER_}">{other}</button>{words(p, "own", "Or say it your way")}')
def PhoneAsk(dark=False, small=False):
    p = Page()
    return screen("a question", p, asking(p, "Jacob", 15, "8 minutes ago", Q15, "“Keeping them makes it easy to change your mind. Removing them right away keeps the list short. I’d keep them, greyed out at the bottom.”", "Meanwhile: “I go on with the order of the list.”", "Keep them for a day", "Remove them right away", 1, tight=small), dark, small=small)
def PhoneNext():
    """An answer can't be undone, because an agent goes on from it. So it waits five seconds before it goes."""
    p = Page()
    toast = f'<div role="status" style="display: flex; align-items: center; gap: 11px; margin-bottom: 20px; padding: 6px 4px 6px 14px; border-radius: 12px; background: var(--soft); --ko: var(--soft)">{p.st("done", 21)}<span style="flex: 1; font-size: 15px; line-height: 1.35"><strong>Keep them for a day</strong><br>Goes to Jacob in 5 seconds</span><button style="{TEXT_}; font-size: 16px; font-weight: 600; color: var(--acc)">Take back</button></div>'
    return screen("answered, and the next one", p, asking(p, "Weld", 21, "25 minutes ago", Q21, "“It stops after the first page every time. I tried smaller batches and a slower pace. Somebody who knows Linear’s pages should look at it.”", "Meanwhile: “I wait. I have nothing else to do.”", "Hand it over", "Keep trying", 2, toast))

# ------------------------------------------------ A check, with its proof
def shown(p, t, how): return f'<li style="display: flex; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line)"><span style="display: flex; padding-top: 1px">{p.st("done", 22)}</span><span style="flex: 1; font-size: 16px; line-height: 1.35"><span style="font-weight: 600">{t}</span><br><span style="font-size: 15px; {MUT}">{how}</span></span></li>'
def mini(high):
    """A small board, as in the proof of NON-6 on the Mac."""
    bar = lambda w, c="--line": f'<span style="display: block; width: {w}; height: 6px; border-radius: 3px; background: var({c})"></span>'
    card_ = lambda c: f'<span style="display: flex; flex-direction: column; gap: 6px; padding: 9px; border-radius: 5px; background: var(--card)">{bar("82%", "--mut")}{bar("55%")}{bar("24%", c)}</span>'
    return f'<span aria-hidden="true" style="display: flex; gap: 7px; height: {high}px; overflow: hidden; box-sizing: border-box; padding: 16px 16px 0">' + "".join(f'<span style="flex: 1; display: flex; flex-direction: column; gap: 6px; padding: 6px; border-radius: 6px; background: var(--sel)">{"".join(card_(c) for c in cs)}</span>' for cs in (["--prog", "--rev", "--rev"], ["--rev", "--prog"], ["--done", "--prog", "--done"])) + "</span>"
def film(p, high):
    go = f'<button aria-label="Play undo-on-the-board.mov, 21 seconds" style="position: absolute; inset: 0; display: grid; place-items: center; padding: 0; border: 0; background: none"><span style="width: 58px; height: 58px; display: grid; place-items: center; border-radius: 50%; background: var(--ink); color: var(--card)">{sign("play", 31)}</span></button>'
    return f'<div style="border: 1px solid var(--line); border-radius: 14px; overflow: hidden; background: var(--well)"><div data-pic style="position: relative; height: {high}px; overflow: hidden">{mini(high)}{go}<span style="position: absolute; right: 10px; bottom: 10px; padding: 1px 8px; border-radius: 6px; background: var(--card); font-size: 14px">0:21</span></div></div>'
def checking(p, tight=False):
    who_ = f'<div style="display: flex; align-items: center; gap: 13px">{p.av("Merino", 40 if tight else 48)}<div style="line-height: 1.35"><div style="font-size: 17px; font-weight: 700">Merino finished this</div><span style="font-size: 15px; {MUT}">NON-6, yesterday</span></div></div>'
    rows = shown(p, "Every change in the history has an Undo", "See the film above") + shown(p, "An undo can be undone", "“40 changes, each one back and forth.”") + shown(p, "If it has changed since, both values are shown", "With a picture, both-values.png")
    return goes_on(f'{who_}<div style="display: flex; flex-direction: column; gap: {9 if tight else 13}px; margin-top: {8 if tight else 14}px">{h2(ISS[6][2], "font-size: 25px; line-height: 1.22")}<p style="margin: 0; font-size: {16 if tight else 17}px; line-height: 1.42">{SAID6}</p>{film(p, 116 if tight else 158)}<section><h3 style="margin: 2px 0 7px; font-size: 17px; font-weight: 700">Done means</h3><ul style="list-style: none; margin: 0; padding: 0">{rows}</ul></section></div>', f"12px {PAD}px 0")
def PhoneCheck(dark=False, small=False):
    p = Page()
    right = f'<span style="padding-right: 10px; font-size: 15px; {MUT}">4 of 4</span>'
    foot = f'<div style="display: grid; grid-template-columns: 1fr {1 if small else 1.35}fr; gap: {8 if small else 10}px"><a {to("PhoneBack")} style="{OTHER_}; padding: 6px">{p.ic("undo", 20)}Send back</a><button style="{YES}">{p.ic("check", 21)}Accept</button></div>'
    return screen("a check with its proof", p, back(p, "Waiting", right) + checking(p, small) + low(foot), dark, small=small)
def PhoneBack():
    p = Page()
    text = f'<div id="miss" role="textbox" aria-label="What is missing?" style="box-sizing: border-box; min-height: 112px; padding: 12px 15px; border: 1.5px solid var(--acc); border-radius: 12px; font-size: 17px; line-height: 1.45">After I undo a label, the card still shows it until I open the issue again.{CARET}</div>'
    inner = f'<div style="display: flex; align-items: center; margin: -6px -8px -6px 0"><span style="flex: 1">{h2("What is missing?")}</span><a {to("PhoneCheck")} style="{TEXT_}; display: flex; align-items: center; color: var(--acc)">Cancel</a></div>{text}{small("It goes back to To do with these words, for whoever takes it next.")}<button style="{YES}">Send it back</button>'
    over = sheet(p, "Send it back", inner).replace("padding: 9px 20px 34px", f"padding: 9px {PAD}px 14px").replace("</section></div>", "</section>" + keyboard() + "</div>")
    return screen("sending it back", p, back(p, "Waiting") + checking(p) + over)

# ------------------------------------------------ Inbox
def inboxrow(p, kind, what, n, when, new=True, first=False):
    t = ISS[n][2]
    dot = '<span role="img" aria-label="New" style="flex: none; width: 9px; height: 9px; border-radius: 5px; background: var(--acc)"></span>' if new else ""
    mark = p.ic("comment", 22, "color: var(--mut)") if kind == "comment" else newsmark(p, kind, 22)
    return f'<a {at(n)} style="display: flex; align-items: center; gap: 13px; min-height: 58px; padding: 7px 0 8px; box-sizing: border-box; {"" if first else "border-top: 1px solid var(--line)"}">{mark}<span style="flex: 1; min-width: 0; line-height: 1.32"><span style="display: flex; justify-content: space-between; gap: 10px"><span style="font-size: 17px; font-weight: {600 if new else 500}">{what}</span><span style="flex: none; font-size: 15px; {MUT}">{when}</span></span><span style="display: flex; align-items: center; gap: 8px; font-size: 15px; {MUT}"><span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">NON-{n}, {t}</span>{dot}</span></span></a>'
def PhoneInbox(dark=False):
    p = Page()
    label = lambda t: f'<h3 style="margin: 0; padding: 10px 0 0; font-size: 15px; font-weight: 600; {MUT}">{t}</h3>'
    well = f'<a style="display: flex; align-items: center; gap: 13px; min-height: 54px; border-top: 1px solid var(--line)">{p.st("done", 22)}<span style="flex: 1; line-height: 1.32"><span style="font-size: 17px; font-weight: 600">9 went well</span><br><span style="font-size: 15px; {MUT}">6 finished, 3 pull requests merged</span></span>{p.ic("chevron", 19, "color: var(--mut)")}</a>'
    away = f'<section style="padding: 14px 16px 6px; border-radius: 16px; background: var(--well); --ko: var(--well)"><h2 style="margin: 0; display: flex; justify-content: space-between; align-items: baseline; font-size: 19px; font-weight: 700">While you were away<span style="font-size: 15px; font-weight: 400; {MUT}">since 11:20 AM</span></h2>{label("3 may need a look")}{"".join(inboxrow(p, *a, first=i == 0) for i, a in enumerate(LOOK))}{well}</section>'
    two = f'<div role="tablist" aria-label="Which part" style="display: grid; grid-template-columns: 1fr 1fr; gap: 3px; margin: 16px 0 4px; padding: 3px; border-radius: 12px; background: var(--sel)">' + "".join(f'<button role="tab" aria-selected="{"true" if on else "false"}" style="min-height: 44px; border: 0; border-radius: 10px; font-size: 16px; {"background: var(--card); font-weight: 700" if on else "background: none; font-weight: 500"}">{t}</button>' for t, on in (("What matters 2", True), ("The rest 14", False))) + "</div>"
    before = inboxrow(p, "comment", "Shetland answered you", 12, "10:58 AM", first=True) + inboxrow(p, "pr", "Pull request 27 is merged", 6, "Yesterday", False)
    done = f'<button aria-label="Mark all as read" style="{ROUND}; color: var(--acc)">{p.ic("check", 25)}</button>'
    return screen("Inbox", p, head(p, "Inbox", done) + goes_on(away + two + before) + tabs(p, "inbox"), dark)

# ------------------------------------------------ Issues, one issue, a new one, search
def issuerow(p, n, st, who, says_, c="--mut", mail=""):
    more = f'<span style="display: flex; align-items: center; gap: 6px; font-size: 15px; font-weight: 600; color: var(--acc)">{p.ic("away", 17)}{mail}</span>' if mail else ""
    return f'<a {at(n) if n in (14,) else ""} style="display: flex; align-items: center; gap: 13px; min-height: 62px; box-sizing: border-box; padding: 8px {PAD}px 9px; border-top: 1px solid var(--line)">{p.st(st, 23)}<span style="flex: 1; min-width: 0; line-height: 1.3"><span style="display: block; font-size: 17px; font-weight: 600">{ISS[n][2]}</span><span style="font-size: 15px; color: var({c}); {"" if c == "--mut" else "font-weight: 600"}">NON-{n}, {says_}</span>{more}</span>{p.av(who, 32) if who else ""}</a>'
def group(t, n): return f'<h2 style="margin: 0; padding: 7px {PAD}px; background: var(--well); font-size: 15px; font-weight: 600">{t} <span style="font-weight: 400; {MUT}">{n}</span></h2>'
def finding(p):
    """Search, and New issue: the two things that you do here the most."""
    find = f'<a {to("PhoneSearch")} style="flex: 1; display: flex; align-items: center; gap: 10px; box-sizing: border-box; height: 52px; padding: 0 18px; border: 1px solid var(--line); border-radius: 26px; background: var(--card); font-size: 17px; {MUT}">{p.ic("search", 22)}Search</a>'
    return f'<div style="flex: none; display: flex; gap: 10px; padding: 10px 16px; border-top: 1px solid var(--line)">{find}<a {to("PhoneNew")} aria-label="New issue" style="flex: none; width: 52px; height: 52px; display: grid; place-items: center; border-radius: 26px; background: var(--acc); color: var(--onacc); --ko: var(--acc)">{p.ic("plus", 26)}</a></div>'
def rows(p, mail=""):
    return (group("Stuck", 1) + issuerow(p, 21, "stuck", "Weld", "failed 3 times", "--stuck") + group("In progress", 3) + issuerow(p, 14, "progress", "Merino", "working, 12 min", mail=mail) + issuerow(p, 15, "progress", "Jacob", "waiting on you", "--ask") + issuerow(p, 34, "progress", "Niddy", "has it, 3 hr")
            + group("In review", 3) + issuerow(p, 12, "review", "Shetland", "working, 40 min") + issuerow(p, 9, "review", "", "needs somebody", "--prog") + issuerow(p, 28, "review", "Madder", "working, 6 min"))
def PhoneList():
    p = Page()
    sift = f'<button aria-label="Filter" style="{ROUND}; color: var(--acc)">{p.ic("filter", 25)}</button>'
    return screen("Issues", p, head(p, "Issues", sift) + goes_on(rows(p), "0") + finding(p) + tabs(p, "issues"))
def pill(lead, t): return f'<button style="display: inline-flex; align-items: center; gap: 7px; min-height: 44px; padding: 0 13px; border: 1px solid var(--line); border-radius: 22px; background: var(--card); --ko: var(--card); font-size: 16px; font-weight: 600; white-space: nowrap">{lead}{t}</button>'
def issuebar(p): return back(p, "Issues", f'<span style="font-size: 16px; font-weight: 600; {MUT}">NON-14</span><a {to("PhoneIssueMenu")} aria-label="What you can do with it" style="{ROUND}; margin-left: 4px; color: var(--acc)">{p.ic("more", 26)}</a>', "PhoneListNow")
def todo(p, done, t, how):
    return f'<li style="display: flex; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line)"><span style="display: flex; padding-top: 1px">{p.st("done" if done else "todo", 22)}</span><span style="flex: 1; font-size: 16px; line-height: 1.35"><span style="font-weight: 600">{t}</span><br><span style="font-size: 15px; {MUT}">{how}</span></span></li>'
def issue(p):
    has = f'<div style="display: flex; align-items: center; gap: 13px; padding: 12px 15px; border-radius: 14px; background: var(--well)">{p.av("Merino", 42)}<div style="flex: 1; line-height: 1.35"><strong style="font-size: 17px">Merino is working on it</strong><br><span style="font-size: 15px; {MUT}">for 12 minutes, last heard 20 sec ago</span></div></div>'
    means = todo(p, True, "The second agent is refused, with the owner’s name", "Shown by Merino, 9 min ago") + todo(p, True, "A claim is saved even if the app closes mid-way", "Shown by Merino, 6 min ago") + todo(p, False, "200 claims at once give exactly one owner each", "Not shown yet")
    return f'<div style="display: flex; flex-direction: column; gap: 14px">{h2(ISS[14][2], "font-size: 26px; line-height: 1.2")}<div style="display: flex; flex-wrap: wrap; gap: 8px">{pill(p.st("progress", 20), "In progress")}{pill(p.pri("urgent", 19), "Urgent")}{pill(wave("--prog", 19), "Claims and status")}</div>{has}<p style="margin: 0; font-size: 17px; line-height: 1.5">{TEXT}</p><section><h3 style="margin: 0 0 7px; display: flex; justify-content: space-between; align-items: baseline; font-size: 17px; font-weight: 700">Done means<span style="font-size: 15px; font-weight: 400; {MUT}">2 of 3 shown</span></h3><ul style="list-style: none; margin: 0; padding: 0">{means}</ul></section></div>'
def PhoneIssue():
    p = Page()
    return screen("one issue", p, issuebar(p) + goes_on(issue(p), f"8px {PAD}px 0") + low(words(p, "talk", "Write to Merino"), True, "10px 16px 32px"))
def PhoneTalk():
    """The same issue, scrolled down to its talk."""
    p = Page()
    did = lambda who, t, when: f'<li style="display: flex; align-items: center; gap: 12px; font-size: 15px; {MUT}">{p.av(who, 26)}<span style="flex: 1">{t}</span><span>{when}</span></li>'
    says_ = lambda who, when, t, more="": f'<li style="display: flex; gap: 12px">{p.av(who, 34)}<div style="flex: 1; min-width: 0"><strong style="font-size: 16px">{who}</strong> <span style="font-size: 15px; {MUT}">{when}</span><p style="margin: 1px 0 0; font-size: 17px; line-height: 1.42">{t}</p>{more}</div></li>'
    you = lambda t, when: f'<li style="align-self: flex-end; max-width: 80%"><div style="padding: 11px 15px; border-radius: 18px 18px 5px 18px; background: var(--acc); color: var(--onacc); font-size: 17px; line-height: 1.4">{t}</div><p style="margin: 4px 4px 0; font-size: 15px; text-align: right; {MUT}">{when}</p></li>'
    left = f'<div style="margin-top: 6px; padding: 11px 14px; border-radius: 12px; background: var(--well); font-size: 16px; line-height: 1.42"><strong>Works:</strong> letting the database refuse the second claim.<br><strong>Next:</strong> build that into the claim, then try 200 at once.</div>'
    clip = f'<div data-pic style="position: relative; width: 206px; height: 112px; margin-top: 8px; border: 1px solid var(--line); border-radius: 12px; overflow: hidden">{scene()}<span style="position: absolute; inset: 0; display: grid; place-items: center"><span style="width: 50px; height: 50px; display: grid; place-items: center; border-radius: 50%; background: var(--ink); color: var(--card)">{sign("play", 27)}</span></span><span style="position: absolute; right: 8px; bottom: 8px; padding: 0 7px; border-radius: 6px; background: var(--card); font-size: 14px">0:14</span></div>'
    talk = f'<ol style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 13px">{says_("Distaff", "1:05 PM, left a handoff", "I tried checking twice. Two still got through when both were fast.", left)}{did("Merino", "Merino claimed it", "2:35 PM")}{says_("Merino", "2:38 PM", "The app can close halfway now, and the claim is still there. I filmed it.", clip)}{you("Good. Show me the 200 at once before you finish.", "2:44 PM, Merino has read it")}</ol>'
    top_ = f'<div style="flex: none; padding: 2px {PAD}px 11px; border-bottom: 1px solid var(--line)"><h1 style="margin: 0; font-size: 17px; line-height: 1.3; font-weight: 700">{ISS[14][2]}</h1></div>'
    return screen("one issue, its talk", p, issuebar(p) + top_ + goes_on(f'<h2 style="margin: 0 0 11px; font-size: 19px; font-weight: 700">Talk and history</h2>{talk}', f"12px {PAD}px 0") + low(words(p, "talk", "Write to Merino"), True, "10px 16px 32px"))
def doing(ic, t, now="", c="", first=False):
    return f'<button style="display: flex; align-items: center; gap: 15px; width: 100%; min-height: 54px; padding: 0 2px; border: 0; {"" if first else "border-top: 1px solid var(--line); "}background: none; text-align: left; font-size: 17px; font-weight: 500; {f"color: var({c})" if c else ""}">{ic}<span style="flex: 1">{t}</span><span style="font-size: 16px; font-weight: 400; {MUT}">{now}</span></button>'
def PhoneIssueMenu():
    p = Page()
    i = lambda n: p.ic(n, 23, "color: var(--mut)")
    acts = doing(p.st("progress", 23), "Status", "In progress", first=True) + doing(p.pri("urgent", 22), "Priority", "Urgent") + doing(i("calendar"), "Due", "December 28") + doing(i("tag"), "Labels", "Database") + doing(i("inbox"), "Tell me about it", "When it needs me") + doing(i("crew"), "End Merino’s claim…") + doing(p.ic("trash", 23), "Put it in the trash", c="--stuck")
    return screen("what you can do with an issue", p, issuebar(p) + goes_on(issue(p), f"8px {PAD}px 0") + sheet(p, "NON-14", f'<div>{small("NON-14")}{h2(ISS[14][2], "font-size: 19px")}</div><div>{acts}</div>'))
def PhoneNew():
    p = Page()
    bar = f'<header style="flex: none; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; padding: 54px 12px 4px"><a {to("PhoneListNow")} style="{TEXT_}; justify-self: start; display: flex; align-items: center; color: var(--acc)">Cancel</a><h1 style="margin: 0; font-size: 17px; font-weight: 700">New issue</h1><span></span></header>'
    write = f'<div role="textbox" aria-label="Title" style="min-height: 44px; font-size: 24px; line-height: 1.28; font-weight: 700">Show the time of the last backup in the menu bar{CARET}</div><div role="textbox" aria-label="Description" style="min-height: 44px; margin-top: 10px; font-size: 17px; line-height: 1.5; {MUT}">What is it about?</div>'
    line_ = lambda *a: f'<div style="display: flex; gap: 8px">{"".join(a)}</div>'
    chips = f'<div style="display: flex; flex-direction: column; gap: 8px">{line_(pill(p.st("todo", 20), "To do"), pill(p.pri("medium", 19), "Medium"), pill(p.ic("tag", 19, "color: var(--mut)"), "Label"))}{line_(pill(wave("--prog", 19), "Claims and status"), pill(p.ic("calendar", 19, "color: var(--mut)"), "Due"))}</div>'
    return screen("a new issue", p, bar + goes_on(write, f"14px {PAD}px 0") + low(chips + f'<button style="{YES}; margin-top: 3px">Create it</button>', False, "8px 16px 12px") + keyboard())
def PhoneSearch():
    p = Page()
    mark = lambda t: re.sub("([Uu]ndo)", r'<mark style="background: var(--soft); color: inherit; box-shadow: 0 0 0 2px var(--soft)">\1</mark>', t)
    hit = lambda lead, t, sub, href="": f'<a {href} style="display: flex; align-items: center; gap: 13px; min-height: 60px; box-sizing: border-box; padding: 8px 0 9px; border-top: 1px solid var(--line)">{lead}<span style="flex: 1; min-width: 0; line-height: 1.32"><span style="display: block; font-size: 17px; font-weight: 600">{mark(t)}</span><span style="display: block; font-size: 15px; {MUT}">{mark(sub)}</span></span></a>'
    found = hit(p.st("merged", 23), ISS[6][2], "NON-6, needs your check", at(6)) + hit(p.st("review", 23), ISS[12][2], "NON-12: “…and an undo brings it back.”") + hit(p.av("Merino", 26), "Merino, yesterday", "On NON-6: “40 changes, each undo tried.”", at(6))
    far = f'<div style="margin-top: 14px; padding: 13px 16px; border-radius: 14px; background: var(--well)">{small("This phone holds all open work, and what was finished in the last 14 days. Older things are on your Mac.")}</div>'
    line_ = f'<div style="flex: none; display: flex; align-items: center; gap: 4px; padding: 10px 6px 10px 16px"><div style="flex: 1; display: flex; align-items: center; gap: 10px; box-sizing: border-box; height: 52px; padding: 0 4px 0 18px; border: 1.5px solid var(--acc); border-radius: 26px; background: var(--card); font-size: 17px">{p.ic("search", 22, "color: var(--mut)")}<span role="textbox" aria-label="Search" style="flex: 1; line-height: 44px">undo{CARET}</span><button aria-label="Empty it" style="{ROUND}; {MUT}">{p.ic("close", 21)}</button></div><a {to("PhoneListNow")} style="{TEXT_}; display: flex; align-items: center; color: var(--acc)">Cancel</a></div>'
    return screen("search", p, f'<header style="flex: none; padding: 62px {PAD}px 6px; display: flex; justify-content: space-between; align-items: baseline"><h1 style="margin: 0; font-size: 19px; font-weight: 700">3 found</h1>{small("Newest first")}</header>' + goes_on(found + far, f"4px {PAD}px 0") + line_ + keyboard("search"))

# ------------------------------------------------ When something is in between
def PhoneAsleep(more=False):
    """The Mac doesn't answer. Everything can still be read and answered."""
    p = Page()
    ask = waitrow(p, "Weld", 21, "6 hr", Q21, at(21), first=True) + waitrow(p, "Romney", 9, "6 hr", "Which pencil line do you like: thin or medium?")
    body = head(p, "Waiting on you") + goes_on(part("To answer", 2, ask) + part("To check", 1, waitrow(p, "Merino", 6, "Yesterday", ISS[6][2], at(6), first=True)) + part("On its way", 1, waitrow(p, "Jacob", 15, "5 hr", Q15, sent="“Keep them for a day”", first=True))) + low(f'<a {at(21)} style="{YES}">Go through all 3</a>', False, "8px 16px 12px") + band(p, "moon", "Your Mac was last here at 6:52 PM", "2 things wait for it", "PhoneAsleepMore") + tabs(p, "waiting", 3)
    if more:
        body += between(p, "Your Mac is asleep, or not online", "This is how things stood at 6:52 PM. While it sleeps, your agents don’t work either.", "It takes them by itself when it is back. You can close the app.",
            [("Your answer to Jacob", "NON-15: “Keep them for a day”", "Sent at 8:09 PM"), ("Your comment", "NON-14: “Try it with 500, too.”", "Sent at 8:12 PM")], ["Read, answer, accept, send back", "Write, change and create issues"], ["News from your agents", "Pictures you haven’t opened here yet"])
    return screen("the Mac is asleep" + (", what works and what waits" if more else ""), p, body, time="8:15")
def between(p, t, text, foot, mail, works, waits, take=False):
    one = lambda what, about, how: f'<li style="display: flex; align-items: center; gap: 12px; padding: 9px 0; border-top: 1px solid var(--line)">{p.ic("away", 22, "color: var(--acc)")}<span style="flex: 1; min-width: 0; font-size: 16px; line-height: 1.35"><strong>{what}</strong><br>{about}{"" if take else f"<br><span style=\"font-size: 15px; {MUT}\">{how}</span>"}</span>{f"<button style=\"{TEXT_}; margin-right: -8px; font-size: 16px; font-weight: 600; color: var(--acc)\">Take back</button>" if take else ""}</li>'
    li = lambda ok, r: f'<li style="display: flex; align-items: center; gap: 10px; min-height: 29px; font-size: 16px">{p.st("done", 20) if ok else p.ic("away", 20, "color: var(--mut)")}{r}</li>'
    lab = lambda x: f'<h3 style="margin: 0 0 5px; font-size: 15px; font-weight: 600; {MUT}">{x}</h3>'
    ul_ = lambda x: f'<ul style="list-style: none; margin: 0; padding: 0">{x}</ul>'
    inner = f'<div style="display: flex; flex-direction: column; gap: 7px">{h2(t)}<p style="margin: 0; font-size: 16px; line-height: 1.45">{text}</p></div><section>{lab("Works as always")}{ul_("".join(li(True, r) for r in works))}</section><section>{lab("Comes later")}{ul_("".join(li(False, r) for r in waits))}</section><section>{lab(f"{len(mail)} thing{"s wait" if len(mail) > 1 else " waits"} to be {"sent" if take else "taken"}")}{ul_("".join(one(*m) for m in mail))}</section>{small(foot)}<button style="{OTHER_}">Close</button>'
    return sheet(p, t, inner)
def PhoneOffline(more=False):
    p = Page()
    sift = f'<button aria-label="Filter" style="{ROUND}; color: var(--acc)">{p.ic("filter", 25)}</button>'
    body = head(p, "Issues", sift) + goes_on(rows(p, "Your comment waits to be sent"), "0") + finding(p) + band(p, "cloud", "No internet", "As of 2:47 PM. 2 things wait to be sent", "PhoneOfflineMore") + tabs(p, "issues")
    if more:
        body += between(p, "This phone has no internet", "You see how things stood at 2:47 PM. Your Mac and your agents go on without you.", "They go out when the internet is back and Nonlinear is open. Nothing is sent twice.",
            [("Your comment", "NON-14: “Try it with 500, too.”", ""), ("A new issue", "“Show the time of the last backup in the menu bar”", "")], ["Read, answer, accept, send back", "Write, change and create issues"], ["News from your agents", "Pictures you haven’t opened here yet"], True)
    return screen("no internet" + (", what works and what waits" if more else ""), p, body, time="3:20", net="none")
def PhoneBoth():
    """Something was changed twice. The phone asks, as the Mac does."""
    p = Page()
    way = lambda ic, t, d: f'<button style="display: flex; align-items: center; gap: 15px; width: 100%; box-sizing: border-box; min-height: 66px; padding: 10px 16px; border: 1px solid var(--line); border-radius: 13px; background: none; text-align: left">{ic}<span style="line-height: 1.35"><strong style="font-size: 17px">{t}</strong><br><span style="font-size: 15px; {MUT}">{d}</span></span></button>'
    inner = f'<div style="display: flex; flex-direction: column; gap: 7px">{small("NON-14")}{h2("Merino changed the priority before your change came in")}<p style="margin: 0; font-size: 16px; line-height: 1.45">You changed it at 3:20 PM, without internet. Which one counts?</p></div>{way(p.pri("high", 24), "Keep High", "Merino set it at 3:31 PM")}{way(p.pri("medium", 24), "Change it to Medium", "Yours, from 3:20 PM")}'
    return screen("two changed the same thing", p, issuebar(p) + goes_on(issue(p).replace(p.pri("urgent", 19) + "Urgent", p.pri("high", 19) + "High"), f"8px {PAD}px 0") + sheet(p, "Which one counts?", inner), time="4:02")
def PhoneGone():
    p = Page()
    body = f'<div style="flex: 1; padding: 0 30px; display: flex; flex-direction: column; justify-content: center; gap: 18px"><span style="display: flex">{tool(76)}</span>{h2("This phone was canceled on your Mac", "font-size: 27px; line-height: 1.18")}<p style="margin: 0; font-size: 17px; line-height: 1.5">Everything that Nonlinear kept here is gone. Your Mac still has all of it.</p>{small("Is it your phone, and you want it back? Pair it again: on your Mac, Preferences, Phones, Add a phone.")}</div>'
    return screen("canceled", p, body + low(f'<a {to("PhoneScan")} style="{YES}">Pair it again</a>', False, "12px 16px 40px"))

def PhoneUsedUp(more=False):
    """The online copy is free up to a limit each day. Once it is reached, everything waits until it begins anew."""
    p = Page()
    sift = f'<button aria-label="Filter" style="{ROUND}; color: var(--acc)">{p.ic("filter", 25)}</button>'
    body = head(p, "Issues", sift) + goes_on(rows(p, "Your comment waits to be sent"), "0") + finding(p) + band(p, "away", "Nothing new until 7 PM", "Today’s free allowance is used up", "PhoneUsedUpMore") + tabs(p, "issues")
    if more:
        body += between(p, "Today’s free allowance is used up", "Your phone and your Mac meet online, and that is free up to a limit each day. It begins anew at 7&nbsp;PM. It costs nothing, and nothing is lost.", "It goes out after 7 PM, as soon as Nonlinear is open.",
            [("Your comment", "NON-14: “Try it with 500, too.”", "")], ["Read, answer, accept, send back", "Your Mac and your agents go on"], ["News from your agents, since 4:12 PM", "Your answers and changes, on the Mac"], True)
    return screen("the free allowance is used up" + (", what works and what waits" if more else ""), p, body, time="4:40")

# ------------------------------------------------ Pasting the code, when the camera doesn't work
def PhonePaste(old=False):
    """`old`: what was pasted doesn't work any more."""
    p = Page()
    line_ = f'<div role="textbox" aria-label="The code" style="display: flex; align-items: center; box-sizing: border-box; min-height: 56px; padding: 0 18px; border: 1.5px solid var({"--stuck" if old else "--line"}); border-radius: 14px; background: var(--card); {MONO.replace("13px", "17px")}; {"" if old else MUT}">{"nl1.7Kq2…vT9e" if old else "nl1.…"}</div>'
    wrong = f'<p role="alert" style="margin: 0; display: flex; gap: 11px; font-size: 16px; line-height: 1.45">{p.st("stuck", 22)}<span><strong>This code is too old.</strong> It works once, and for five minutes. Press <strong>Copy the code</strong> on your Mac again, then paste the new one.</span></p>'
    how = steps("On your Mac, press <strong>Copy the code</strong>.", "Come back here, and press <strong>Paste</strong>.") + small("What you copy on the Mac can be pasted here if both are signed in with the same Apple Account and near each other. If nothing is there, see whether Bluetooth and Wi-Fi are on.")
    body = back(p, "Camera", where="PhoneScan") + f'<div style="flex: 1; padding: 14px 26px 0; display: flex; flex-direction: column; gap: 22px">{h2("Paste the code", "font-size: 28px; line-height: 1.18")}{wrong if old else how}</div>'
    return screen("pasting the code" + (", one that is too old" if old else ""), p, body + low(f'{line_}<button style="{YES}">{"Paste the new one" if old else "Paste"}</button>', False, "12px 16px 40px"))

# ------------------------------------------------ An answer that an agent passed on
OK3 = "OK to remove 3 finished worktrees?"
def PhoneSaid():
    p = Page()
    who_ = f'<div style="display: flex; align-items: center; gap: 13px">{p.av("Merino", 48)}<div style="line-height: 1.35"><div style="font-size: 17px; font-weight: 700">Merino passed on your answer</div><span style="font-size: 15px; {MUT}">NON-6, 20 minutes ago</span></div></div>'
    told = f'<div style="padding: 14px 17px 16px; border-radius: 14px; background: var(--well)">{small("What you said in chat, as Merino tells it, today at 2:27 PM")}<p style="margin: 5px 0 0; font-size: 20px; line-height: 1.35; font-weight: 700">“Yes, remove them.”</p></div>'
    body = goes_on(f'{who_}<div style="display: flex; flex-direction: column; gap: 14px; margin-top: 18px">{h2(OK3, "font-size: 25px; line-height: 1.22")}<p style="margin: 0; font-size: 17px; line-height: 1.5">“All of it is merged, and they take 4 GB.”</p>{told}{small("If that is right, you don’t have to do anything: Merino goes on with it.")}</div>', f"12px {PAD}px 0")
    return screen("an answer that was passed on", p, back(p, "Waiting") + body + low(f'<a {to("PhoneSaidNot")} style="{OTHER_}">{p.ic("undo", 20)}That’s not what I said</a><button style="{OTHER_}">{p.ic("check", 21)}Yes, I said that</button>'))
def PhoneSaidNot():
    """The question is open again, and can be answered right here."""
    p = Page()
    toast = f'<div role="status" style="display: flex; align-items: center; gap: 11px; margin-bottom: 20px; padding: 11px 14px; border-radius: 12px; background: var(--soft); --ko: var(--soft); font-size: 15px; line-height: 1.4">{p.ic("undo", 21, "color: var(--acc)")}<span>Merino is told that you didn’t say that. <strong>The question is open again.</strong></span></div>'
    return screen("not what I said: the question is open again", p, asking(p, "Merino", 6, "open again just now", OK3, "“All of it is merged, and they take 4 GB.”", "Merino hears it at its next step. What it did in between is in the history.", "Yes, remove them", "No, keep them", toast=toast))

# ------------------------------------------------ The crew: who is at work, and what each one has
PULLS = {14: (33, "draft", "5 of 6 checks passed", "--mut"), 12: (31, "open", "every check passed", "--mut"), 28: (32, "open", "1 of 6 checks failed", "--stuck"), 9: (24, "open", "2 comments to answer", "--prog"), 3: (29, "merged", "", "--mut")}
def pullline(p, n):
    if n not in PULLS: return ""
    k, state, more, c = PULLS[n]
    return f'<span style="display: flex; align-items: center; gap: 8px; font-size: 15px"><span style="flex: none; width: 20px; display: flex; justify-content: center">{p.ic("pr", 18, f"color: var({"--done" if state == "merged" else "--rev" if state == "open" else "--mut"})")}</span><span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; {MUT}">Pull request {k}, <span style="color: var({c}); font-weight: {400 if c == "--mut" else 600}">{more or state}</span></span></span>'
def agentrow(p, who, says_, c, heard, n, href="", first=False):
    has_ = f'<span style="display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 16px"><span style="flex: none; width: 20px; display: flex">{p.st("stuck" if c == "--stuck" else ISS[n][0], 20)}</span><span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">NON-{n}, {ISS[n][2]}</span></span>' if n else ""
    return f'<a {href} style="display: flex; gap: 13px; padding: 11px 0 12px; {"" if first else "border-top: 1px solid var(--line)"}">{p.av(who, 42)}<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px"><span style="display: flex; align-items: baseline; gap: 8px"><strong style="font-size: 17px">{who}</strong><span style="flex: 1; font-size: 15px; color: var({c}); {"" if c == "--mut" else "font-weight: 600"}">{says_}</span><span style="font-size: 15px; {MUT}">{heard}</span></span>{has_}{pullline(p, n)}</span></a>'
def PhoneCrew():
    p = Page()
    need = agentrow(p, "Weld", "Stuck", "--stuck", "2 min", 21, to("PhoneNext"), True) + agentrow(p, "Jacob", "Asks you something", "--ask", "8 min", 15, at(15))
    at_work = agentrow(p, "Merino", "Working", "--mut", "20 sec", 14, to("PhoneCrewOne"), True) + agentrow(p, "Shetland", "Working", "--mut", "1 min", 12) + agentrow(p, "Madder", "Working", "--mut", "1 min", 28) + agentrow(p, "Bobbin", "Checking", "--mut", "now", 3) + agentrow(p, "Niddy", "Quiet for 2 hr", "--prog", "2 hr", 34) + agentrow(p, "Distaff", "Leading the move", "--mut", "1 min", 0)
    return screen("Crew", p, head(p, "Crew") + goes_on(part("Needs you", 2, need) + part("At work", 6, at_work) + part("Not on shift", 1, agentrow(p, "Romney", "Since 12:35 PM", "--mut", "", 9, first=True))) + tabs(p, "crew"))
def PhoneCrewOne():
    p = Page()
    lab = lambda t: f'<h2 style="margin: 0 0 7px; font-size: 15px; font-weight: 600; {MUT}">{t}</h2>'
    bits = "".join(f'<span style="flex: 1; height: 6px; border-radius: 3px; background: var({"--done" if i < 2 else "--line"})"></span>' for i in range(3))
    fact = lambda ic, t, c: f'<span style="display: flex; align-items: center; gap: 10px; font-size: 16px; color: var({c}); font-weight: {400 if c == "--mut" else 600}">{p.ic(ic, 19)}{t}</span>'
    pr = f'<a style="display: flex; flex-direction: column; gap: 7px; padding: 12px 15px 14px; border-top: 1px solid var(--line)"><span style="display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 600">{p.ic("pr", 20, "color: var(--mut)")}<span style="flex: 1">Pull request 33</span><span style="font-weight: 400; {MUT}">Draft</span></span>{fact("check", "5 of 6 checks passed, 1 is running", "--mut")}{fact("comment", "1 comment to answer", "--prog")}</a>'
    now = f'<div style="border: 1px solid var(--line); border-radius: 16px; background: var(--card); --ko: var(--card); overflow: hidden"><a {at(14)} style="display: flex; gap: 12px; padding: 13px 15px 14px">{p.st("progress", 23)}<span style="flex: 1; line-height: 1.32"><strong style="font-size: 17px">{ISS[14][2]}</strong><br><span style="font-size: 15px; {MUT}">NON-14, for 12 minutes</span><span style="display: flex; gap: 4px; margin: 10px 0 6px">{bits}</span><span style="font-size: 15px; {MUT}">2 of 3 shown to work</span></span></a>{pr}</div>'
    brief = lambda st, n, t, sub, first=False: f'<a {at(n)} style="display: flex; align-items: center; gap: 12px; min-height: 56px; box-sizing: border-box; padding: 7px 0; {"" if first else "border-top: 1px solid var(--line)"}">{p.st(st, 22)}<span style="line-height: 1.32"><span style="font-size: 16px; font-weight: 600">{t}</span><br><span style="font-size: 15px; {MUT}">NON-{n}, {sub}</span></span></a>'
    who_ = f'<div style="display: flex; align-items: center; gap: 15px">{p.av("Merino", 58)}<div style="line-height: 1.35"><h1 style="margin: 0; font-size: 25px; line-height: 1.2; font-weight: 700">Merino</h1><span style="font-size: 16px; {MUT}">Working, heard from 20 sec ago</span></div></div>'
    body = f'<div style="display: flex; flex-direction: column; gap: 18px">{who_}<section>{lab("Has now")}{now}</section><section>{lab("Also owns")}{brief("todo", 35, ISS[35][2], "blocked by 3 issues", True)}</section><section>{lab("In the last day")}{brief("done", 29, OTHER[29], "done at 1:52 PM", True)}{brief("merged", 6, ISS[6][2], "waits for your check")}</section></div>'
    return screen("one of the crew", p, back(p, "Crew", where="PhoneCrew") + goes_on(body, f"8px {PAD}px 0") + low(words(p, "talk", "Write to Merino"), True, "10px 16px 32px"))

# ------------------------------------------------ The locked screen, and the settings of this phone
def PhoneLock():
    p = Page()
    wool = "".join(f'<path d="M-20 {y}c70-{h} 120-{h} 170 0s110 {h} 170 0 90-{h} 130-10" fill="none" stroke="#FFFFFF" stroke-opacity=".07" stroke-width="26" stroke-linecap="round"></path>' for y, h in ((330, 90), (430, 110), (530, 80), (630, 120), (730, 90), (830, 100)))
    ground = f'<svg data-pic width="390" height="844" viewBox="0 0 390 844" aria-hidden="true" style="position: absolute; inset: 0"><defs><linearGradient id="night" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#23375F"></stop><stop offset="1" stop-color="#3F5E8C"></stop></linearGradient></defs><rect width="390" height="844" fill="url(#night)"></rect>{wool}</svg>'
    clock = '<div style="position: relative; padding-top: 88px; text-align: center; color: #FFFFFF"><p style="margin: 0; font-size: 20px; font-weight: 600">Saturday, December 26</p><p style="margin: 2px 0 0; font-size: 92px; line-height: 1; font-weight: 600; font-variant-numeric: tabular-nums">2:47</p></div>'
    three = notice("Merino needs your check", "Something is finished. Open it to look.", "now") + notice("Jacob has a question", "Open Nonlinear to answer.", "8 min ago") + notice("Weld is stuck", "Open Nonlinear to help.", "25 min ago")
    round_ = lambda x: f'<span style="width: 50px; height: 50px; display: grid; place-items: center; border-radius: 25px; background: rgba(10, 14, 20, .35); color: #FFFFFF">{x}</span>'
    torch = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.500 3h9v3.500l-2 3.500v11h-5V10l-2-3.500z" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linejoin="round"></path></svg>'
    body = f'{ground}{clock}<div style="position: relative; flex: 1; display: flex; flex-direction: column; justify-content: flex-end; gap: 8px; padding: 0 10px 22px">{three}</div><div data-pic style="position: relative; display: flex; justify-content: space-between; padding: 0 44px 46px">{round_(torch)}{round_(p.ic("proof", 23))}</div>'
    return screen("what the locked screen says", p, body, ink="#FFFFFF", homeink="#FFFFFF")
def flip(on, t, hint="", first=False):
    look = "background: var(--acc)" if on else "background: var(--mut)"
    knob = f'<span style="width: 26px; height: 26px; border-radius: 13px; background: var(--panel); margin-left: {23 if on else 2}px"></span>'
    more = f'<br><span style="font-size: 15px; font-weight: 400; {MUT}">{hint}</span>' if hint else ""
    return f'<button role="switch" aria-checked="{"true" if on else "false"}" style="display: flex; align-items: center; gap: 12px; width: 100%; min-height: 50px; padding: 4px 0; border: 0; {"" if first else "border-top: 1px solid var(--line); "}background: none; text-align: left; font-size: 17px; font-weight: 500; line-height: 1.3"><span style="flex: 1">{t}{more}</span><span style="flex: none; width: 51px; height: 30px; border-radius: 15px; display: flex; align-items: center; {look}">{knob}</span></button>'
def PhoneSettings():
    p = Page()
    box = lambda t, inner: f'<section>{f"<h2 style=\"margin: 0 0 6px 16px; font-size: 15px; font-weight: 600; {MUT}\">{t}</h2>" if t else ""}<div style="padding: 2px 16px; border: 1px solid var(--line); border-radius: 16px; background: var(--card); --ko: var(--card)">{inner}</div></section>'
    more = lambda t, now, first=False: f'<button style="display: flex; align-items: center; gap: 8px; width: 100%; min-height: 50px; padding: 0; border: 0; {"" if first else "border-top: 1px solid var(--line); "}background: none; text-align: left; font-size: 17px; font-weight: 500"><span style="flex: 1">{t}</span><span style="font-size: 16px; font-weight: 400; {MUT}">{now}</span>{p.ic("chevron", 18, "color: var(--mut)")}</button>'
    me = f'<div style="display: flex; align-items: center; gap: 13px; padding: 10px 0"><span style="display: flex">{p.av("Fred", 44)}</span><span style="flex: 1; line-height: 1.35"><strong style="font-size: 17px">Fred’s iPhone</strong><br><span style="font-size: 15px; {MUT}">Your Mac was here 4 seconds ago</span></span>{p.st("done", 23)}</div>'
    tell = flip(True, "An agent asks me something", first=True) + flip(True, "An agent is stuck") + flip(True, "Something needs my check") + flip(True, "Nonlinear itself has trouble") + more("Everything else", "5, all off")
    quiet = flip(False, "Notices at night", "Off at first. Quiet from 10 PM to 7 AM when on.", True)
    look = more("Looks", "Like on my Mac", True) + more("Kept on this phone", "3.1 MB")
    body = back(p, "Back") + f'<h1 style="flex: none; margin: 0; padding: 2px {PAD}px 10px; font-size: 29px; line-height: 1.15; font-weight: 700">This phone</h1>' + goes_on(f'<div style="display: flex; flex-direction: column; gap: 14px"><div style="padding: 0 16px; border-radius: 16px; background: var(--well); --ko: var(--well)">{me}</div>{box("Tell me on this phone", tell)}{box("", quiet)}{box("This phone", look)}{small("To take Nonlinear off this phone, cancel it on your Mac: Preferences, Phones.", "padding: 0 16px")}</div>', "0 16px")
    return screen("its settings", p, body)

# ------------------------------------------------ On the Mac: the phones, adding one, canceling a lost one
def phonepic(p, c="--mut"): return f'<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" style="flex: none; color: var({c})"><path d="M7.200 3.200c3.200-.2 6.400-.2 9.600 0 .5 5.900.5 11.700 0 17.600-3.200.2-6.400.2-9.600 0-.5-5.900-.5-11.700 0-17.600z" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linejoin="round"></path><path d="M10.600 17.900h2.800" stroke="currentColor" stroke-width="1.700" stroke-linecap="round"></path></svg>'
def field_(p, t, on=False, over=""):
    """A time to choose. `over`: what is open below it."""
    return f'<span style="position: relative"><button aria-haspopup="menu" aria-expanded="{"true" if over else "false"}" style="{SEC}; font-weight: 500; {"border-color: var(--acc)" if over else ""}">{t}{DOWN(p)}</button>{over}</span>'
def macpage(p, gone=False, used=False, picking=False):
    bar = pagehead("Preferences", "phones", [("general", "General", "Preferences.dc.html"), ("look", "Appearance", "PreferencesLook.dc.html"), ("backups", "Backups", "Backups.dc.html"), ("phones", "Phones", "PhonesNow.dc.html")], f'<button style="{PRIM}">{p.ic("plus", 16)}Add a phone</button>')
    red = f'<button style="{SEC}; color: var(--stuck)">Cancel this phone…</button>'
    one = lambda first, *a: line(phonepic(p, a[3] if len(a) > 3 else "--mut"), a[0], a[1], a[2], "", first=first).replace('<div style="width: 118px; display: flex; justify-content: flex-end"></div>', f'<div style="padding-top: 3px">{red if len(a) < 4 else ""}</div>')
    lost = one(False, "Fred’s old iPhone", says("Canceled just now. It gets nothing new, and nothing from it counts.", "--stuck"), f'<p style="margin: 4px 0 0; max-width: 62ch; line-height: 1.5">What it had is still on it. The next time that Nonlinear is opened on it with internet, it clears itself, and this line goes away.</p><a style="display: inline-block; margin-top: 7px; font-weight: 600; color: var(--acc)">Erase the whole phone with Apple’s Find My</a>', "--stuck") if gone else one(False, "Fred’s old iPhone", says("Last here on December 23 at 6:40 PM"), says("Paired on December 12"))
    rows_ = one(True, "Fred’s iPhone", says("Last here at 4:12 PM") if used else f'<p style="margin: 0; display: flex; align-items: center; gap: 6px">{p.st("done", 16)}Here now</p>', says("Paired on December 20")) + lost
    list_ = f'<ul style="list-style: none; margin: 0 0 20px; padding: 0; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{rows_}</ul>'
    meter = f'<div style="display: flex; align-items: center; gap: 12px"><span role="img" aria-label="13 percent" style="width: 220px; height: 8px; border-radius: 4px; background: color-mix(in srgb, var(--rev) 18%, var(--panel)); overflow: hidden"><span style="display: block; width: 13%; height: 100%; background: var(--rev)"></span></span><span>13% of today’s free allowance</span></div>'
    if used: meter = f'<div style="display: flex; align-items: center; gap: 9px; min-height: 32px">{p.ic("away", 18, "color: var(--prog)")}<span><strong style="color: var(--prog)">Used up since 4:12 PM.</strong> The phones get nothing new until 7 PM.</span></div>'
    hours = "".join(menuline(f'<span style="display: flex; width: 16px">{p.ic("check", 16, "color: var(--acc)") if t == "10:00 PM" else ""}</span>', t, on=t == "9:30 PM") for t in ("8:30 PM", "9:00 PM", "9:30 PM", "10:00 PM", "10:30 PM", "11:00 PM"))
    menu = f'<span role="menu" aria-label="From when" style="{POP}; position: absolute; z-index: 2; left: 0; top: 36px; width: 150px">{hours}</span>' if picking else ""
    quiet = f'<div style="display: flex; align-items: center; gap: 9px; margin-left: -6px">{switch(False, "Off")}<span style="margin-left: 4px; {MUT}">· Quiet</span>{field_(p, "10:00 PM", over=menu)}<span style="{MUT}">to</span>{field_(p, "7:00 AM")}<span style="{MUT}">by the clock of the phone</span></div>'
    rest = form("Notices at night", quiet, False, "Off at first. Pairing offers it. When on, phones stay quiet then and one line at 7 AM says how many wait. The Mac has its own Focus.", True) + form("What goes along", seg(p, "All open work", "All open work", "Questions and titles only"), False, "All open work lets you judge a question on the phone. Only titles leaves less on a lost one.") + form("The online copy", meter, False, "Your agents and this Mac go on as always. It costs nothing, and nothing is lost." if used else "It costs nothing. If it is ever used up, the phones wait until 7 PM, and nothing is lost.") + form("Switch phones off", f'<button style="{SEC}">Switch it all off…</button>', False, "Cancels every phone and empties the online copy. Nonlinear on this Mac goes on as it is.")
    intro = "Your phone gets a locked copy of your work through the internet. Only that phone and this Mac can open it."
    body = f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: 34px 40px 0"><div style="width: 780px; max-width: 100%"><p style="margin: 0 0 20px; font-size: 15px; line-height: 1.5">{intro}</p>{list_}{rest}</div></div>'
    return sidebar(p, "prefs") + main(bar + body)
def Phones(gone=False, used=False, picking=False):
    p = Page()
    return page("Preferences: phones", p, macpage(p, gone, used, picking))
def stages(on):
    n = lambda i, t: f'<li {"aria-current=\"step\"" if i == on else ""} style="display: flex; align-items: center; gap: 8px; {"font-weight: 700" if i == on else MUT}"><span style="width: 22px; height: 22px; border-radius: 11px; font-size: 13px; line-height: 22px; font-weight: 700; text-align: center; {"background: var(--acc); color: var(--onacc)" if i <= on else "background: var(--sel); color: var(--mut)"}">{i}</span>{t}</li>'
    return f'<ol style="list-style: none; margin: 0; padding: 18px 24px 0; display: flex; gap: 22px">{n(1, "Get the app")}{n(2, "Pair it")}{n(3, "Compare")}</ol>'
def PhonesAdd(step=1):
    p = Page()
    pic = lambda seed: f'<div style="flex: none; padding: 12px; border: 1px solid var(--line); border-radius: 14px; background: #FFFFFF">{code(216, seed)}</div>'
    say = lambda t, *rows: f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 12px"><h2 style="margin: 0; font-size: 21px; line-height: 1.25; font-weight: 700">{t}</h2>{"".join(f"<p style=\"margin: 0; font-size: 15px; line-height: 1.5\">{r}</p>" for r in rows)}</div>'
    if step == 1:
        inner = pic(3) + say("Point your iPhone at this", "Open the Camera app on your iPhone. A line comes up: press it.", "Your iPhone shows how to put Nonlinear on its Home Screen. Do that, and open it from there.", f'<span style="{MUT}">This picture holds an address and nothing else.</span>')
        foot = footer("Do you have it on your Home Screen already? Then go on.", "Stop", f'<button style="{PRIM}">It’s on my Home Screen</button>')
    elif step == 2:
        inner = pic(7) + say("Now scan this one with Nonlinear", "Open Nonlinear on your iPhone, and point it at this picture. The Camera app can’t read this one.", f'<strong>Don’t send this picture to anybody.</strong> Whoever scans it asks to be let in. It works once.', f'<span role="status" style="display: flex; align-items: center; gap: 8px; {MUT}">{p.ic("away", 18)}It goes away in 4:12</span>')
        foot = footer("If the camera doesn’t work, copy the code and paste it on the phone.", "Stop", f'<button style="{SEC}">{p.ic("same", 16)}Copy the code</button>')
    else:
        inner = f'<div style="flex: 1"><h2 style="margin: 0 0 6px; font-size: 21px; line-height: 1.25; font-weight: 700">Does your phone show the same number?</h2><p style="margin: 0 0 20px; font-size: 15px; line-height: 1.5">An iPhone has scanned the picture. If the numbers are the same, it is yours.</p><div style="padding: 34px 0; border-radius: 12px; background: var(--well)">{digits(64, 24)}</div></div>'
        foot = footer("If they differ, press No. Then it isn’t let in.", "No, stop", f'<button style="{PRIM}">Yes, that’s my phone</button>')
    d = dialog("Add a phone", 640, f'{stages(step)}<div style="display: flex; align-items: flex-start; gap: 26px; padding: 20px 24px 24px">{inner}</div>{foot}')
    return page("Preferences: adding a phone", p, macpage(p) + veil(d, 190))
def PhonesCancel():
    p = Page()
    n = lambda ic, t: f'<li style="display: flex; gap: 12px; padding: 9px 0; border-top: 1px solid var(--line); font-size: 15px; line-height: 1.5">{ic}<span>{t}</span></li>'
    m = lambda i: p.ic(i, 20, "color: var(--mut); margin-top: 1px")
    red = PRIM.replace("var(--acc)", "var(--stuck)").replace("var(--onacc)", "var(--panel)")
    inner = f'{title("Cancel Fred’s old iPhone?", "Do this at once if it is lost or stolen.")}<ul style="list-style: none; margin: 14px 20px 14px; padding: 0">{n(p.st("done", 20), "<strong>Right away:</strong> it gets nothing new, and nothing that it sends counts. That holds even if this Mac has no internet now.")}{n(m("cloud"), "<strong>When Nonlinear is next opened on it</strong> with internet, it clears itself.")}{n(m("away"), "<strong>Until then</strong> it still shows what it had on December 23. No web app can prevent that. Its own lock protects it, and Apple’s Find My can erase it.")}</ul>'
    return page("Preferences: canceling a phone", p, macpage(p) + veil(dialog("Cancel a phone", 560, inner + footer("To use it again, you pair it again.", "Keep it", f'<button style="{red}">Cancel this phone</button>')), 210))

# ------------------------------------------------ On the Mac: the bell of an issue
BELL = lambda size=18: f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" aria-hidden="true" style="flex: none"><path d="M6.200 16.800c1-1.600 1.200-3.200 1.200-5.600.1-3.100 1.800-5.200 4.700-5.200 2.800 0 4.500 2.100 4.600 5.200 0 2.400.3 4 1.300 5.600-3.900.3-7.900.3-11.800 0zM12.100 6V4.200M10.200 19.500c1 1 2.800 1 3.800 0" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"></path></svg>'
def IssueBell():
    """How much you hear of one issue: three levels, and what each one does."""
    p = Page()
    level = lambda on, t, d: f'<button role="menuitemradio" aria-checked="{"true" if on else "false"}" style="display: flex; gap: 10px; width: 100%; padding: 8px 9px 9px; border: 0; border-radius: 6px; text-align: left; background: {"var(--sel); --ko: var(--sel)" if on else "none"}"><span style="display: flex; width: 16px; padding-top: 2px">{p.ic("check", 16, "color: var(--acc)") if on else ""}</span><span style="flex: 1; line-height: 1.4"><span style="font-weight: 600">{t}</span><br><span style="font-size: 13px; {MUT}">{d}</span></span></button>'
    menu = f'<div role="menu" aria-label="Tell me about NON-14" style="{POP}; position: absolute; z-index: 3; right: 0; top: 38px; width: 330px; font-weight: 400"><p style="margin: 0; display: flex; justify-content: space-between; align-items: center; padding: 5px 9px 7px; font-size: 13px; {MUT}">Tell me about NON-14{kbd("⇧", "S")}</p>{level(False, "Everything", "Each comment, each handoff, and when it is finished.")}{level(True, "When it needs me", "When somebody asks you, is stuck, or needs your check.")}{level(False, "Nothing", "Questions to you and checks still come through.")}<p style="margin: 5px 3px 0; padding: 9px 6px 5px; border-top: 1px solid var(--line); font-size: 13px; line-height: 1.45; {MUT}">It counts for this Mac and your phones. Without a choice of its own, an issue goes by its project.</p></div>'
    html = issue14(p)
    dots = '<span style="position: relative; margin-left: auto">'
    assert html.count(dots) == 1
    bell = f'<span style="position: relative; margin-left: auto"><button aria-label="Tell me about it" aria-haspopup="menu" aria-expanded="true" style="width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 7px; background: var(--sel)">{BELL()}</button>{menu}</span>'
    return page("One issue: how much you hear of it", p, html.replace(dots, bell + '<span style="position: relative">'))

# name: (title on the canvas, how it is drawn, how big)
SIZE, TINY = (390, 844), (320, 568)
MAC = False
P = [
 [("PhoneAdd", "Pairing, 1: put it on your Home Screen", PhoneAdd, SIZE), ("PhoneScan", "Pairing, 2: scan the picture on the Mac", PhoneScan, SIZE), ("PhoneDigits", "Pairing, 3: the same number on both", PhoneDigits, SIZE), ("PhoneTell", "Paired, and may it tell you", PhoneTell, SIZE)],
 [("PhoneWaits", "Waiting on you", PhoneWaits, SIZE), ("PhoneAsk", "A question", PhoneAsk, SIZE), ("PhoneNext", "Answered, and the next one", PhoneNext, SIZE), ("PhoneCheck", "A check with its proof", PhoneCheck, SIZE), ("PhoneBack", "Sending it back", PhoneBack, SIZE),
  ("PhoneAskDark", "A question, dark", lambda: PhoneAsk(True), SIZE), ("PhoneCheckDark", "A check, dark", lambda: PhoneCheck(True), SIZE)],
 [("PhoneInbox", "Inbox, with “While you were away”", PhoneInbox, SIZE), ("PhoneInboxDark", "Inbox, dark", lambda: PhoneInbox(True), SIZE), ("PhoneLock", "What the locked screen says", PhoneLock, SIZE), ("PhoneSettings", "The settings of this phone", PhoneSettings, SIZE)],
 [("PhoneList", "Issues", PhoneList, SIZE), ("PhoneIssue", "One issue", PhoneIssue, SIZE), ("PhoneTalk", "One issue, its talk", PhoneTalk, SIZE), ("PhoneIssueMenu", "What you can do with an issue", PhoneIssueMenu, SIZE), ("PhoneNew", "New issue", PhoneNew, SIZE), ("PhoneSearch", "Search", PhoneSearch, SIZE)],
 [("PhoneAsleep", "The Mac is asleep", PhoneAsleep, SIZE), ("PhoneAsleepMore", "The Mac is asleep: what works, what waits", lambda: PhoneAsleep(True), SIZE), ("PhoneOffline", "No internet", PhoneOffline, SIZE), ("PhoneOfflineMore", "No internet: what works, what waits", lambda: PhoneOffline(True), SIZE),
  ("PhoneBoth", "Two changed the same thing", PhoneBoth, SIZE), ("PhoneGone", "A phone that was canceled", PhoneGone, SIZE)],
 [("Phones", "On the Mac: your phones", Phones, MAC), ("PhonesAdd", "On the Mac: adding one, 1", PhonesAdd, MAC), ("PhonesPair", "On the Mac: adding one, 2", lambda: PhonesAdd(2), MAC), ("PhonesSame", "On the Mac: adding one, 3", lambda: PhonesAdd(3), MAC)],
 [("PhonesCancel", "On the Mac: canceling a lost phone", PhonesCancel, MAC), ("PhonesGone", "On the Mac: canceled, and not cleared yet", lambda: Phones(True), MAC)],
 [("PhoneCrew", "Crew: who is at work, and what each one has", PhoneCrew, SIZE), ("PhoneCrewOne", "One of the crew", PhoneCrewOne, SIZE), ("PhoneSaid", "An answer that was passed on", PhoneSaid, SIZE), ("PhoneSaidNot", "“That’s not what I said”", PhoneSaidNot, SIZE), ("PhoneUsedUp", "The free allowance is used up", PhoneUsedUp, SIZE),
  ("PhoneUsedUpMore", "The free allowance: what works, what waits", lambda: PhoneUsedUp(True), SIZE), ("PhonePaste", "Pasting the code instead", PhonePaste, SIZE), ("PhonePasteOld", "A code that is too old", lambda: PhonePaste(True), SIZE), ("PhoneAskSmall", "A question, smallest phone", lambda: PhoneAsk(small=True), TINY), ("PhoneCheckSmall", "A check, smallest phone", lambda: PhoneCheck(small=True), TINY)],
 [("IssueBell", "On the Mac: the bell of an issue", IssueBell, MAC), ("PhonesQuiet", "On the Mac: Notices at night", lambda: Phones(picking=True), MAC), ("PhonesUsedUp", "On the Mac: the free allowance is used up", lambda: Phones(used=True), MAC)],
]
