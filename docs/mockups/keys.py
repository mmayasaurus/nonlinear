"""API keys, first half of the first group:
the keys page, no keys yet on AI accounts, adding a key (Anthropic, free Google key,
DeepSeek with public or private projects, untried xAI key with $2), No limit, all limits open
with how strict they are, the Mac’s confirmation window, the unusual spend notice in Inbox,
handing a key to Muse Code, a month with requests whose cost nobody told,
testing what you build, the $200 plan credit offer, and the limit for all keys together."""
from kit import *
import tools  # its texts for the little i are numbered before the ones of this file
import profiles  # and so are those of the profiles
import openrouter  # and of OpenRouter
import places  # and of Places
import finding  # and of Finding
import practice  # and of Practice
from accounts import MONO, QUIET, accountpage, because, footer, line, says, settings, title
from accounts_more import AWAY, CODEX, GEMINI, GLM, LINK, ONE, TWO, WARN, gauge, on, thumb
from board import ISS, issue_link
from chats import SMALL, UL, purpose
from daily import DOWN, page, switch
from needs_you import BEFORE, LOOK, TICKS, WELL, desktop, news, realtick
from routing import B, INFO, card, column, far, fold, info, intro, named, radios, told
from screens import MUT, top
from setup import box

INFO.update({  # only added at the end, because each one is numbered by its place
 "Nonlinear’s count": "Every request goes through Nonlinear on this Mac first. Nonlinear puts the key on, sends it to the company, and counts the cost from the price list.",
 "New month day": "Nonlinear’s month starts at the end of this day, so it never counts on credit that hasn’t arrived yet. In shorter months, the last day counts.",
 "Meta’s terms": "Meta forbids passing its access on, and it isn’t clear whether counting your own key’s cost on this Mac is meant.",
})
assert all(len(t) <= 240 for t in INFO.values()), [k for k, t in INFO.items() if len(t) > 240]

# ------------------------------------------------ Shared data and pieces
# Today is in the middle of December (December 18, 2026). All dates match that calendar.
PRICE_DAY = "December 10"
ALL_LIMIT = 150
# name, company, last4, spent_month, limit_month, spent_today, new_month, pays_note, live_balance
KEYS_DATA = [
 ("Anthropic, work", "Anthropic", "4829", 31.40, 200, 6.20, "January 14", "Plan credit used first if linked", ""),
 ("OpenAI, work", "OpenAI", "9351", 46.20, 50, 2.30, "January 1", "Always real money", ""),
 ("OpenRouter", "OpenRouter", "7104", 12.40, 20, 4.10, "January 1", "Prepaid credit", "$34.80 left at OpenRouter, 4 min ago"),
]
TOTAL_MONTH = round(sum(k[3] for k in KEYS_DATA), 2)
TOTAL_TODAY = round(sum(k[5] for k in KEYS_DATA), 2)
assert TOTAL_MONTH == 90.00 and TOTAL_TODAY == 12.60 and round(TOTAL_MONTH / ALL_LIMIT * 100) == 60

NUM = "font-variant-numeric: tabular-nums"
def spent_fmt(v): return f"${v:,.2f}"
def lim_fmt(v): return f"${v:,.0f}" if float(v).is_integer() else f"${v:,.2f}"
def rad(p, label, on_, *xs, pad=9):
    """Segmented radios whose buttons never wrap."""
    return radios(p, label, on_, *xs).replace("padding: 0 11px", f"padding: 0 {pad}px; white-space: nowrap")
def bar(pct, wide="100%", h="7px", warn=None):
    """Spend bar: blue under 90%, red from 90% up. Contrast matches kit.check_contrast()."""
    w = pct >= 90 if warn is None else warn
    c = "--stuck" if w else "--rev"
    fill = max(0, min(100, pct))
    return f'<span role="img" aria-label="{round(fill)} percent used" style="flex: none; display: block; width: {wide}; height: {h}; border-radius: 4px; background: color-mix(in srgb, var({c}) 20%, var(--ko)); overflow: hidden"><span style="display: block; width: {fill:.0f}%; height: 100%; border-radius: 4px; background: var({c})"></span></span>'
def extlink(t):
    return f'<a role="link" tabindex="0" style="font-weight: 600; color: var(--acc); text-decoration: underline; text-underline-offset: 3px; white-space: nowrap">{t}</a>'
def keysframe(p, body, small=False, over="", add_key=True):
    btn = f'<a href="KeyAdd.dc.html" style="{SEC}">{p.ic("plus", 16)}Add a key</a>' if add_key else f'<button style="{SEC}">{p.ic("plus", 16)}Add an account</button>'
    return sidebar(p, "crew", small) + main(crewhead("accounts", btn, small=small) + body) + over
def crumb_keys(p, sub=None, right="", small=False):
    step = f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span>'
    if sub:
        trail = f'<a href="Accounts.dc.html" style="{MUT}">AI accounts</a>{step}<a href="Keys.dc.html" style="{MUT}">API keys</a>{step}<h2 style="margin: 0; font-size: {16 if small else 17}px; font-weight: 700">{sub}</h2>'
    else:
        trail = f'<a href="Accounts.dc.html" style="{MUT}">AI accounts</a>{step}<h2 style="margin: 0; font-size: {16 if small else 17}px; font-weight: 700">API keys</h2>'
    return f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 9px; margin-bottom: {10 if small else 14}px">{trail}<span style="flex: 1"></span>{right}</div>'
def key_badge(last4, company=""):
    bits = [f'<span>{company}</span>'] if company else []
    bits.append(f'<span style="{MONO}">Ends in {last4}</span>')
    dot = '<span aria-hidden="true">·</span>'
    return f'<span style="display: inline-flex; align-items: center; gap: 6px; {SMALL}; {MUT}; white-space: nowrap">{f" {dot} ".join(bits)}</span>'
def keyfield(p, last4, small=False):
    """No drawing ever shows a key. It is entered in the Mac’s own password box and kept in Keychain."""
    h = 34 if small else 40
    return f'<div><span style="display: flex; align-items: center; gap: 1px; height: 20px; margin-bottom: {4 if small else 6}px; font-weight: 600">API key{info("Keychain")}</span><div style="display: flex; align-items: center; gap: 8px; box-sizing: border-box; height: {h}px; padding: 0 5px 0 11px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card)">{p.st("done", 17)}<span style="flex: 1; min-width: 0; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">In Keychain <span style="{SMALL}; {MUT}; {MONO}">· Ends in {last4}</span></span><button style="{SEC}; flex: none; height: {26 if small else 28}px; padding: 0 10px; {SMALL}">Replace…</button></div></div>'
def money_box(p, lead, body_html, extra_html="", small=False):
    pad = "9px 12px 10px" if small else "12px 15px 13px"
    txt = f"{SMALL}; line-height: 1.45" if small else "font-size: 14px; line-height: 1.5"
    more = f'<p style="margin: {5 if small else 7}px 0 0; {txt}; text-wrap: pretty">{extra_html}</p>' if extra_html else ""
    return f'<div role="note" style="display: flex; gap: 11px; padding: {pad}; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)"><span style="display: flex; padding-top: 2px; color: var(--acc)">{p.ic("key", 18)}</span><div style="flex: 1; min-width: 0"><p style="margin: 0; {txt}; text-wrap: pretty"><strong>{lead}</strong> {body_html}</p>{more}</div></div>'
def add_head(p, company, heading, small=False):
    """Follows the two-step add-account flow: company picked, then API key."""
    pad = "13px 14px 0 18px" if small else "17px 14px 0 20px"
    crumb = f'<p style="margin: 0 0 3px; display: flex; align-items: center; gap: 6px; {SMALL}; {MUT}"><span>Add an account</span><span style="display: flex">{p.ic("chevron", 11)}</span><span>{company}</span><span style="display: flex">{p.ic("chevron", 11)}</span><span style="font-weight: 600; color: var(--ink)">API key</span></p>'
    close_ = f'<button aria-label="Close" style="flex: none; width: 28px; height: 28px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close", 15)}</button>'
    return f'<div style="padding: {pad}; display: flex; align-items: flex-start; gap: 12px"><div style="flex: 1; min-width: 0">{crumb}<h2 style="margin: 0; font-size: {17 if small else 19}px; line-height: 1.25; font-weight: 700">{heading}</h2></div>{close_}</div>'
def day_pick(p, day_num, small=False):
    h = 32 if small else 34
    return f'<button aria-haspopup="listbox" aria-label="New month begins on day {day_num}. Change" style="{SEC}; height: {h}px; padding: 0 10px 0 12px; font-weight: 500">Day {day_num} of each month{DOWN(p, 11)}</button>'
def key_row(p, k, first=False, small=False):
    name, company, last4, spent, lim, today, new_m, pays, bal = k
    pct = round(spent / lim * 100) if lim else 0
    warn = lim and pct >= 90
    href = 'href="KeyLimits.dc.html"' if name.startswith("Anthropic") else 'href="KeyNoLimit.dc.html"' if name.startswith("OpenAI") else 'role="link" tabindex="0"'
    ic_col = "--stuck" if warn else "--mut"
    dot = '<span aria-hidden="true">·</span>'
    meta_bits = [f'<span>{pays}</span>']
    if bal and not small: meta_bits.append(f'<span>{bal}</span>')
    meta_bits.append(f'<span style="white-space: nowrap">New month on {new_m}</span>')
    meta_line = f' {dot} '.join(meta_bits)
    spent_str = f'<strong style="{WARN if warn else ""}">{spent_fmt(spent)}</strong> <span style="{MUT}">of {lim_fmt(lim)}</span>'
    if small:
        bal_line = f'<span style="display: block; {SMALL}; {MUT}">{bal}</span>' if bal else ""
        right = f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 6px">{bar(pct, "112px")}<span style="{SMALL}; {NUM}; white-space: nowrap">{spent_str}</span><span style="{SMALL}; {MUT}; {NUM}; white-space: nowrap">· {spent_fmt(today)} today</span></div>'
        return f'<li style="{"" if first else "border-top: 1px solid var(--line)"}"><a {href} style="display: flex; align-items: center; gap: 11px; padding: 10px 14px 11px 14px"><span style="display: flex; align-self: flex-start; padding-top: 2px; color: var({ic_col})">{p.ic("key", 18)}</span><span style="flex: 1; min-width: 0; line-height: 1.4"><span style="display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap"><span style="font-size: 15px; font-weight: 700">{name}</span>{key_badge(last4, company)}</span><span style="display: block; {SMALL}; {MUT}">{meta_line}</span>{bal_line}{right}</span>{far(p)}</a></li>'
    right = f'<span style="flex: none; width: 222px; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; line-height: 1.35"><span style="display: grid; grid-template-columns: 86px 126px; align-items: center; gap: 10px; width: 100%">{bar(pct, "86px")}<span style="text-align: right; {NUM}; white-space: nowrap">{spent_str}</span></span><span style="{SMALL}; {MUT}; {NUM}; white-space: nowrap">{spent_fmt(today)} today</span></span>'
    return f'<li style="{"" if first else "border-top: 1px solid var(--line)"}"><a {href} style="display: flex; align-items: center; gap: 13px; padding: 13px 14px 14px 16px"><span style="display: flex; align-self: flex-start; padding-top: 2px; color: var({ic_col})">{p.ic("key", 20)}</span><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap"><span style="font-size: 15px; font-weight: 700">{name}</span>{key_badge(last4, company)}</span><span style="display: block; {SMALL}; {MUT}">{meta_line}</span></span>{right}{far(p)}</a></li>'

# ------------------------------------------------ 1. Keys (+ Dark, + Small)
def keys_body(p, small=False, top_card="", rows_data=None, show_summary=True):
    rows_data = KEYS_DATA if rows_data is None else rows_data
    intro_ = f'<p style="margin: 0 0 {10 if small else 14}px; font-size: {14 if small else 15}px; line-height: 1.5; text-wrap: pretty">Keys stay in your Mac’s Keychain. Agents never see them, and every request goes through Nonlinear’s count.{info("Nonlinear’s count")}</p>'
    summary = ""
    if show_summary:
        summary = f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin-bottom: {10 if small else 12}px; padding: {8 if small else 10}px {13 if small else 16}px; border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well); {NUM}"><span style="font-size: {14 if small else 15}px"><strong>{spent_fmt(TOTAL_MONTH)}</strong> spent this month</span><span style="{SMALL}; {MUT}">{spent_fmt(TOTAL_TODAY)} today across {len(rows_data)} keys</span><span style="flex: 1"></span><a href="KeysAllLimit.dc.html" style="{LINK}; {SMALL}">Set a limit for all keys…</a></div>'
    lst = card([key_row(p, k, i == 0, small) for i, k in enumerate(rows_data)], "API keys")
    honest = f'<p style="margin: {8 if small else 10}px 2px 0; {SMALL}; line-height: 1.5; {MUT}">These dollars are a careful count from each company’s price list ({PRICE_DAY}), not your bill.</p>'
    more = f'<div style="margin-top: {10 if small else 14}px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{fold(p, "More options", 5, "Unusual spend alerts, answer length and price list. You don’t need these.", pad=14 if small else 16)}</div>'
    inner = crumb_keys(p, small=small) + intro_ + (top_card or "") + summary + lst + honest + more
    return column(inner, small, wide=680 if small else 840, pad=12 if small else 22)

def Keys(small=False, mode="Light"):
    p = Page()
    return page("API keys", p, keysframe(p, keys_body(p, small), small), small, mode=mode)

# ------------------------------------------------ 2. KeysNone (on AI accounts, before any key is in)
def KeysNone():
    """Without a key there is one quiet line and one button on AI accounts, and nothing anywhere else."""
    p = Page()
    face = lambda a: "".join(p.av(n, 26) for n in on(a))
    ok = says("Signed in with a plan")
    more = lambda a: f'<button aria-label="More about {a}" aria-haspopup="menu" style="width: 32px; height: 32px; margin-top: -1px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("more", 18)}</button>'
    rows = [
     line(p.st("done"), ONE, ok, right=more(ONE), faces=face(ONE), first=True),
     line(p.st("done"), TWO, ok, right=more(TWO), faces=face(TWO)),
     line(p.st("done"), CODEX, ok, right=more(CODEX), faces=face(CODEX)),
     line(p.st("done"), GEMINI, ok, right=more(GEMINI), faces=face(GEMINI)),
     line(p.ic("key", 20, "margin: 0 -1px; " + MUT), GLM, says("Uses the key of your GLM plan"), because("You put it in yourself, so Nonlinear can’t check it."), more(GLM), face(GLM)),
    ]
    foot = f'<span style="display: flex; gap: 6px">Asked a moment ago. <button style="{LINK}">Ask again</button></span>'
    keys_one = f'<div style="margin-top: 26px; display: flex; align-items: center; gap: 13px; padding: 14px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{p.ic("key", 20, MUT)}<div style="flex: 1; min-width: 0; line-height: 1.45"><span style="font-size: 15px; font-weight: 700">API keys</span><span style="display: block; {MUT}">None yet. Put in your own keys to run agents beyond a plan, with limits in dollars or none.</span></div><a href="KeyAdd.dc.html" style="{SEC}">Add a key…</a></div>'
    inner = settings("Your agents run on these. You sign in with each program itself. Nonlinear never sees your password.", rows, foot, False, below=keys_one)
    return page("AI accounts, with no API keys yet", p, sidebar(p, "crew") + main(crewhead("accounts", f'<button style="{SEC}">{p.ic("plus", 16)}Add an account</button>') + inner))

# ------------------------------------------------ 3. KeyAdd (+ Dark, + Small)
def KeyAdd(small=False, mode="Light"):
    """What comes after picking a company and API key in the add-account form."""
    p = Page()
    name_f = box("key-name", "Name", "Anthropic, work")
    if small:
        name_f = name_f.replace("height: 40px; padding: 9px 13px", "height: 34px; padding: 6px 11px").replace("margin-bottom: 6px", "margin-bottom: 4px").replace("font-size: 15px", "font-size: 14px")
    top_fields = f'<div style="display: grid; grid-template-columns: {"175px 1fr" if small else "200px 1fr"}; gap: {10 if small else 14}px; align-items: end">{name_f}{keyfield(p, "4829", small)}</div>'
    lim_row = f'<div><div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px"><span style="flex: 1; min-width: 120px; {B}">Monthly limit</span>{rad(p, "Monthly limit", "$200", "$20", "$100", "$200", "Other…", "No limit", pad=7 if small else 9)}</div><p style="margin: {4 if small else 6}px 0 0; {SMALL}; {MUT}">Proposed from your plan’s credit. You can change this or pick “No limit” at any time.</p></div>'
    day_row = f'<div style="display: flex; align-items: center; gap: 12px"><span style="flex: 1; min-width: 0; display: inline-flex; align-items: center; gap: 1px; {B}">New month begins on{info("New month day")}</span>{day_pick(p, 14, small)}</div>'
    money = money_box(p, "What makes this cost real money.",
                      "If this key belongs to the organization linked to your plan, your plan’s credit is used first. Bought credit or auto-reload charges real money, even before plan credit is gone. Nonlinear can’t see which paid. Check your billing page after the first run.",
                      f'At Anthropic, set a monthly limit on a workspace and make a key just for it. {extlink("Open Anthropic Console")}', small)
    folded = f'<div style="margin: 0 -{18 if small else 20}px; border-top: 1px solid var(--line)">{fold(p, "More limits", 4, "Day, issue, tests and how strict. All “No limit” except tests ($5).", pad=18 if small else 20).replace("min-height: 43px", "min-height: 36px" if small else "min-height: 43px")}</div>'
    body = f'<div style="padding: {10 if small else 15}px {18 if small else 20}px 0; display: flex; flex-direction: column; gap: {10 if small else 15}px">{top_fields}{lim_row}{day_row}{money}{folded}</div>'
    foot = footer("Confirmed in a small Mac window.", "Back", f'<button style="{PRIM}">Add this key</button>')
    if small: foot = foot.replace("padding: 13px 20px", "padding: 9px 18px")
    d = dialog("Add an Anthropic API key", 620 if small else 640, add_head(p, "Anthropic", "Add an Anthropic API key", small) + body + foot)
    return page("Adding an API key", p, accountpage(p, small) + veil(d, 14 if small else 88, 16 if small else 24), small, mode=mode)

# ------------------------------------------------ 4. KeyAddFree (Google: is billing on?)
def KeyAddFree():
    """Nonlinear can’t tell whether a Google key is free or billed, so the form asks."""
    p = Page()
    top_fields = f'<div style="display: grid; grid-template-columns: 200px 1fr; gap: 14px; align-items: end">{box("key-name", "Name", "Gemini, free")}{keyfield(p, "3017")}</div>'
    free_more = f'<div style="margin-top: 9px; padding-top: 9px; border-top: 1px solid var(--line); display: flex; align-items: center; gap: 10px"><span style="flex: 1; {SMALL}; {B}">Which projects</span>{rad(p, "Which projects", "Public projects only", "Public projects only", "Private projects too", pad=9)}</div>'
    billing = f'<div><span style="display: block; margin-bottom: 7px; {B}">Is billing turned on for this key’s project in Google AI Studio?</span><div role="radiogroup" aria-label="Is billing turned on" style="display: flex; flex-direction: column; gap: 8px">{purpose(True, "No, it is a free key", "Costs nothing. Starts on public projects only; you can change that below or at the key.", free_more)}{purpose(False, "Yes, billing is on", "Costs real money. Google says it doesn’t train on what comes by a paid key.")}</div></div>'
    note = money_box(p, "Nonlinear can’t see whether billing is on at Google.",
                     f'With billing turned on, this costs money. Without it, it is free, and Google may use what is sent and people there may read it. Check your project’s billing setting. {extlink("Open Google AI Studio")}')
    folded = f'<div style="margin: 0 -20px; border-top: 1px solid var(--line)">{fold(p, "More limits", 4, "Not needed while billing is off. Set one anytime if you turn billing on.", pad=20)}</div>'
    body = f'<div style="padding: 15px 20px 0; display: flex; flex-direction: column; gap: 15px">{top_fields}{billing}{note}{folded}</div>'
    d = dialog("Add a Google API key", 640, add_head(p, "Google", "Add a Google API key") + body + footer("Confirmed in a small Mac window.", "Back", f'<button style="{PRIM}">Add this key</button>'))
    return page("Adding a Google API key: is billing on?", p, accountpage(p) + veil(d, 96))

# ------------------------------------------------ 5. KeyAddPrivate (Public projects only vs Private projects too)
def KeyAddPrivate():
    """No rule and no scolding: what the second choice means stands in its own second line."""
    p = Page()
    top_fields = f'<div style="display: grid; grid-template-columns: 200px 1fr; gap: 14px; align-items: end">{box("key-name", "Name", "DeepSeek")}{keyfield(p, "6741")}</div>'
    which = f'<div><span style="display: block; margin-bottom: 7px; {B}">Which projects may use this key?</span><div role="radiogroup" aria-label="Which projects may use this key" style="display: flex; flex-direction: column; gap: 8px">{purpose(True, "Public projects only", "Projects that everybody can read anyway.")}{purpose(False, "Private projects too", "DeepSeek may train with what you send, and keeps it in China.")}</div></div>'
    lim_row = f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px"><span style="flex: 1; min-width: 120px; {B}">Monthly limit</span>{rad(p, "Monthly limit", "$20", "$5", "$20", "$50", "Other…", "No limit")}</div>'
    money = money_box(p, "What makes this cost real money.",
                      f'This is money that you paid in there. At DeepSeek’s peak hours everything costs double. What you paid in is your limit at DeepSeek. {extlink("Open DeepSeek billing")}')
    folded = f'<div style="margin: 0 -20px; border-top: 1px solid var(--line)">{fold(p, "More limits", 4, "Day, issue, tests and how strict. All “No limit” except tests ($5).", pad=20)}</div>'
    body = f'<div style="padding: 15px 20px 0; display: flex; flex-direction: column; gap: 15px">{top_fields}{which}{lim_row}{money}{folded}</div>'
    d = dialog("Add a DeepSeek API key", 640, add_head(p, "DeepSeek", "Add a DeepSeek API key") + body + footer("Confirmed in a small Mac window. Change any of this later.", "Back", f'<button style="{PRIM}">Add this key</button>'))
    return page("Adding a key: public or private projects", p, accountpage(p) + veil(d, 108))

# ------------------------------------------------ 6. KeyNoLimit (ordinary choice, its one sentence, spent today & this month)
def key_openai_page(p, limit_val="No limit", spent_m=14.80, spent_t=2.30, lim_num=None):
    """The OpenAI, work key page. Shared by KeyNoLimit and behind KeyConfirm."""
    right_top = key_badge("9351", "OpenAI")
    if lim_num:
        pct = round(spent_m / lim_num * 100)
        stat = f'<div style="flex: 1; min-width: 0"><span style="display: block; {SMALL}; {MUT}">Spent this month (since December 1)</span><span style="display: block; margin-top: 2px; font-size: 22px; font-weight: 700; {NUM}; color: var({"--stuck" if pct >= 90 else "--ink"})">{spent_fmt(spent_m)} <span style="font-size: 15px; font-weight: 500; {MUT}">of {lim_fmt(lim_num)}</span></span><div style="margin-top: 8px; max-width: 300px">{bar(pct)}</div></div>'
    else:
        stat = f'<div style="flex: 1; min-width: 0"><span style="display: block; {SMALL}; {MUT}">Spent this month (since December 1)</span><span style="display: block; margin-top: 2px; font-size: 24px; font-weight: 700; {NUM}">{spent_fmt(spent_m)}</span></div>'
    today_col = f'<div style="flex: none; padding-left: 24px; border-left: 1px solid var(--line)"><span style="display: block; {SMALL}; {MUT}">Today</span><span style="display: block; margin-top: 2px; font-size: 24px; font-weight: 700; {NUM}">{spent_fmt(spent_t)}</span></div>'
    state_col = f'<div style="flex: none; padding-left: 24px; border-left: 1px solid var(--line)"><span style="display: block; {SMALL}; {MUT}">Monthly limit</span><span style="display: block; margin-top: 2px; font-size: 17px; font-weight: 700">{limit_val}</span><span style="display: block; {SMALL}; {MUT}">New month on January 1</span></div>'
    spend_card = f'<section aria-label="Spent on this key" style="display: flex; align-items: center; gap: 24px; padding: 16px 20px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{stat}{today_col}{state_col}</section>'
    one_sentence = f'<p style="margin: 10px 0 0; font-size: 14px; line-height: 1.5; max-width: 66ch">Then it costs what your agents use, until the credit is gone. With pay as you go, there is no end.</p><p style="margin: 4px 0 0; {SMALL}; {MUT}">You can also set a limit on this key at OpenAI, and turn auto-reload off. {extlink("Open OpenAI billing")}</p>' if limit_val == "No limit" else ""
    lim_li = f'<li style="padding: 14px 16px 15px"><div style="display: flex; align-items: center; gap: 14px"><span style="flex: 1; min-width: 0; font-size: 15px; {B}">Monthly limit</span>{rad(p, "Monthly limit", limit_val, "$20", "$50", "$200", "Other…", "No limit")}</div>{one_sentence}</li>'
    day_li = f'<li style="display: flex; align-items: center; gap: 14px; min-height: 50px; padding: 0 16px; border-top: 1px solid var(--line)"><span style="flex: 1; min-width: 0; display: inline-flex; align-items: center; gap: 1px; {B}">New month begins on{info("New month day")}</span>{day_pick(p, 1)}</li>'
    more_lim = f'<li style="border-top: 1px solid var(--line)">{fold(p, "More limits", 3, "Day, issue and tests. All “No limit” except tests ($5).")}</li>'
    money = money_box(p, "This is always real money, also with a ChatGPT plan.",
                      "Signing in with ChatGPT is included in your plan; this key isn’t. The API credit of a ChatGPT plan doesn’t count for Codex with a key. When you pay in, auto-reload is on unless you turn it off.")
    more_opt = f'<div style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{fold(p, "More options", 3, "Unusual spend alert, changing your account there, replace or take away. You don’t need these.")}</div>'
    inner = crumb_keys(p, "OpenAI, work", right_top) + f'<div style="display: flex; flex-direction: column; gap: 14px">{spend_card}{card([lim_li, day_li, more_lim], "Limits")}{money}{more_opt}</div>'
    return keysframe(p, column(inner, wide=820, pad=22))

def KeyNoLimit():
    p = Page()
    return page("A key with no limit", p, key_openai_page(p, "No limit", 46.20, 2.30))

# ------------------------------------------------ 7. KeyLimits (+ Dark, + Small)
def limit_row(p, name, used_str, on_, opts, first=False, small=False, extra_info=""):
    pad = "7px 14px 8px" if small else "10px 16px 11px"
    label = named(name, extra_info) if extra_info else name
    return f'<li style="display: flex; align-items: center; gap: {10 if small else 16}px; padding: {pad}{"" if first else "; border-top: 1px solid var(--line)"}"><span style="flex: 1; min-width: 0; line-height: 1.35"><span style="display: block; font-size: {14 if small else 15}px; {B}">{label}</span><span style="display: block; {SMALL}; {MUT}; {NUM}">{used_str}</span></span><span style="flex: none">{rad(p, name, on_, *opts, pad=7 if small else 9)}</span></li>'

def KeyLimits(small=False, mode="Light"):
    """All five limits open, with what is used beside each, and how strict they are."""
    p = Page()
    right_top = key_badge("4829", "Anthropic") + ("" if small else f'<span style="margin-left: 8px">{extlink("Open Anthropic Console")}</span>')
    rows = [
     limit_row(p, "Month", "$31.40 of $200 · New month on January 14", "$200", ("$50", "$100", "$200", "Other…", "No limit"), True, small),
     limit_row(p, "Day", "$6.20 of $25 today", "$25", ("$10", "$25", "$50", "Other…", "No limit"), False, small),
     limit_row(p, "Each issue", "Highest this month: $6.40 on NON-14", "$10", ("$5", "$10", "$25", "Other…", "No limit"), False, small),
     limit_row(p, "Tests of your own programs", "$0.85 of $5 this month", "$5", ("$5", "$20", "$50", "Other…", "No limit"), False, small),
     limit_row(p, "All keys together, each month", "$90.00 of $150 across 3 keys", "$150", ("$100", "$150", "$250", "Other…", "No limit"), False, small),
    ]
    lim_foot = f'<p style="margin: {6 if small else 8}px 2px 0; {SMALL}; line-height: 1.45; {MUT}">Whichever limit comes first stops the next request. Raising or removing a limit confirms in a small Mac window.</p>'
    soft_txt = "Agents use everything they use on a plan. Requests already under way can go slightly past the limit, and batch jobs or company-side code can cost more."
    exact_txt = "Stops before the limit by Nonlinear’s count. Caps each answer’s length and blocks what can’t be counted ahead of time, such as searches or code run at the company."
    if small:
        soft_txt = "Same tools as a plan. Requests under way can go slightly past the limit."
        exact_txt = "Stops before the limit. Caps answer length and blocks searches or code run at the company."
    strict = f'<section style="margin-top: {12 if small else 18}px"><h3 style="margin: 0 0 {6 if small else 8}px; font-size: {14 if small else 15}px; font-weight: 700">How strict should these limits be?</h3><div role="radiogroup" aria-label="How strict should these limits be" style="display: grid; grid-template-columns: 1fr 1fr; gap: {8 if small else 12}px">{purpose(True, "It can be passed by a little", soft_txt)}{purpose(False, "Hold it exactly", exact_txt)}</div></section>'
    inner = crumb_keys(p, "Anthropic, work", right_top, small) + card(rows, "Limits for Anthropic, work") + lim_foot + strict
    return page("All limits of a key", p, keysframe(p, column(inner, small, wide=680 if small else 840, pad=10 if small else 20), small), small, mode=mode)

# ------------------------------------------------ 8. KeyConfirm (the Mac’s own small window: $50 to No limit)
def KeyConfirm():
    """Raising or removing a limit confirms in the Mac’s own small window, outside the web page."""
    p = Page()
    _, _, _, face = desktop(p)
    compare = f'<dl style="margin: 11px 0 12px; padding: 10px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 5px 12px; line-height: 1.45"><dt style="{SMALL}; {MUT}">Key</dt><dd style="margin: 0; font-weight: 600">OpenAI, work <span style="{SMALL}; font-weight: 400; {MUT}; {MONO}">· Ends in 9351</span></dd><dt style="{SMALL}; {MUT}">Now</dt><dd style="margin: 0; {NUM}">$50 a month <span style="{SMALL}; {MUT}">($46.20 spent this month)</span></dd><dt style="{SMALL}; {MUT}">After</dt><dd style="margin: 0; font-weight: 700">No limit</dd></dl>'
    mac_note = f'<p style="margin: 10px 0 0; display: flex; align-items: flex-start; gap: 7px; {SMALL}; line-height: 1.45; {MUT}"><span style="display: flex; padding-top: 2px; color: var(--acc)">{p.ic("seal", 15)}</span><span>Asked in a Mac window outside the page, so no page or agent can press this.</span></p>'
    ask = f'<section role="alertdialog" aria-label="Remove the monthly limit on OpenAI, work?" style="--ko: var(--card); box-sizing: border-box; width: 492px; max-width: 100%; padding: 22px 24px 20px; border: 1px solid var(--line); border-radius: 14px; background: var(--card); box-shadow: 0 24px 64px rgba(10, 14, 20, .34); display: flex; gap: 16px">{face(48)}<div style="flex: 1; min-width: 0"><h2 style="margin: 0; font-size: 18px; line-height: 1.25; font-weight: 700">Remove the monthly limit on OpenAI, work?</h2>{compare}<p style="margin: 0; font-size: 14px; line-height: 1.5; text-wrap: pretty">Then it costs what your agents use, until the credit is gone. With pay as you go, there is no end.</p>{mac_note}<div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px"><button style="{SEC}">Keep $50</button><button style="{PRIM}">Use no limit</button></div></div></section>'
    under = key_openai_page(p, "$50", 46.20, 2.30, lim_num=50)
    return page("Confirming a limit change in a small Mac window", p, under + veil(ask, 220))

# ------------------------------------------------ 9. KeyUnusual (the notice in Inbox, with Stop and Go on)
def KeyUnusual():
    """This is unusual: comes in Inbox and as a notice on the Mac, holds nobody up, with Stop and Go on."""
    p = Page()
    head_l = lambda t, when: f'<h2 style="margin: 0; padding: 0 12px 2px; display: flex; justify-content: space-between; align-items: baseline; font-size: 15px; font-weight: 700">{t}<span style="font-size: 13px; font-weight: 400; {MUT}">{when}</span></h2>'
    unusual_row = f'<a href="KeyUnusual.dc.html" aria-current="true" style="display: flex; gap: 11px; padding: 6px 12px; border-radius: 9px; background: var(--sel); --ko: var(--sel)"><span style="display: flex; padding-top: 1px; color: var(--prog)">{p.ic("key", 17)}</span><span style="flex: 1; min-width: 0; line-height: 1.4"><span style="display: flex; justify-content: space-between; gap: 10px"><span style="font-weight: 600">This is unusual: $24.60 in an hour</span><span style="flex: none; font-size: 13px; {MUT}">2:42 PM</span></span><span style="display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 13px; {MUT}"><span>Madder on NON-28 · OpenAI, work</span><span role="img" aria-label="New" style="flex: none; width: 8px; height: 8px; border-radius: 4px; background: var(--acc)"></span></span></span></a>'
    part = lambda t, rows, first="": f'<h3 style="margin: 0; padding: 8px 12px 3px; font-size: 13px; font-weight: 500; {MUT}">{t} <span style="font-weight: 400">{len(rows) + bool(first)}</span></h3>' + first + "".join(news(p, *a) for a in rows)
    left = f'<section aria-label="What happened" style="flex: 0 0 404px; box-sizing: border-box; padding: 14px 10px 0; border-right: 1px solid var(--line); overflow: hidden; display: flex; flex-direction: column; gap: 15px"><div>{head_l("While you were away", "Since 11:20 AM")}{part("May need a look", LOOK, unusual_row)}{part("Went well", WELL[:-1])}</div><div>{head_l("Before that", "")}{"".join(news(p, *a, new=False) for a in BEFORE)}</div></section>'
    stat = lambda k, v, sub="", hi=False: f'<div style="flex: 1; min-width: 0"><span style="display: block; {SMALL}; {MUT}">{k}</span><span style="display: block; margin-top: 2px; font-size: 20px; font-weight: 700; {NUM}; color: var({"--prog" if hi else "--ink"})">{v}</span>{f"<span style=\"display: block; margin-top: 2px; {SMALL}; {MUT}\">{sub}</span>" if sub else ""}</div>'
    spend_box = f'<div style="max-width: 640px; padding: 16px 18px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); display: flex; gap: 20px">{stat("In the last hour", "$24.60", "Your threshold: $20", True)}<span style="width: 1px; background: var(--line)"></span>{stat("Usual for this kind", "About $2.10", "5 times usual is $10.50")}<span style="width: 1px; background: var(--line)"></span>{stat("This run so far", "$26.80", "OpenAI, work today: $29.10")}</div>'
    right = f'''<article style="flex: 1; min-width: 0; box-sizing: border-box; padding: 34px 44px; display: flex; flex-direction: column; gap: 20px">
<div style="display: flex; align-items: center; gap: 15px">{p.av("Madder", 52)}<div style="min-width: 0"><h2 style="margin: 0; font-size: 25px; line-height: 1.22; font-weight: 700">This is unusual</h2><p style="margin: 3px 0 0; {MUT}"><a {issue_link(28)} style="text-decoration: underline">NON-28, {ISS[28][2]}</a> · OpenAI, work (No limit)</p></div></div>
{spend_box}
<div style="max-width: 62ch; line-height: 1.55; font-size: 15px"><p style="margin: 0"><strong>Madder is still working.</strong> This notice never stops a run by itself. It came once because this run passed $20 in an hour.</p></div>
<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px"><button style="{PRIM}">Stop Madder</button><button style="{SEC}">Go on</button><a {issue_link(28)} style="{QUIET}">Open NON-28</a></div>
<p style="margin: -6px 0 0; {SMALL}; line-height: 1.5; {MUT}">“Go on” ends this notice for this run. You can change these numbers, or turn them off, under <a href="Keys.dc.html" style="{LINK}">API keys</a>.</p>
</article>'''
    bar_ = top("Inbox", "What happened. Nothing here waits for an answer.", f'<button style="{SEC}">{p.ic("check", 16)}Mark all as read</button>')
    return page("This is unusual: high spend notice", p, sidebar(p, "inbox") + main(bar_ + f'<div style="flex: 1; min-height: 0; display: flex">{left}{right}</div>'))

# ------------------------------------------------ 10. KeyHandedOver (Meta: handing the key to Muse Code)
def KeyHandedOver():
    """For a program that can’t be sent to Nonlinear’s count, handing the key over is a separate choice."""
    p = Page()
    right_top = key_badge("6182", "Meta")
    lead_note = f'<p style="margin: 0; font-size: 15px; line-height: 1.5; max-width: 68ch; text-wrap: pretty">Muse Code can’t be sent through Nonlinear’s count. Codex and Claude Code can still use this key with your limits.</p>'
    handed_detail = f'<div style="margin-top: 10px; padding: 10px 13px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card); {SMALL}; line-height: 1.5"><p style="margin: 0"><strong>Meta sends the bill afterwards:</strong> your card is charged when a certain sum is reached, and on the first of each month. We found no limit that you could set there. {extlink("Open Meta billing")}</p><p style="margin: 6px 0 0; {MUT}">Nonlinear hides the key from commands that Muse starts, and asks in a small Mac window before turning this on.</p></div>'
    choices = f'<section><h3 style="margin: 0 0 8px; font-size: 15px; font-weight: 700">May Nonlinear hand this key to Muse Code?</h3><div role="radiogroup" aria-label="Hand this key to Muse Code" style="display: flex; flex-direction: column; gap: 9px">{purpose(False, "Not at all", "Muse Code waits and never gets the key. Codex and Claude Code can still use this key through Nonlinear’s count.")}{purpose(True, "Hand it to Muse", "Muse gets the key itself. An agent may be able to read it, and nothing that Muse spends is counted here. So none of your limits here holds for it.", handed_detail)}</div></section>'
    counted = f'<section style="padding: 13px 16px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); display: flex; align-items: center; gap: 14px"><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: inline-flex; align-items: center; gap: 1px; font-size: 15px; {B}">Counted in Codex and Claude Code{info("Meta’s terms")}</span><span style="display: block; {SMALL}; {MUT}">$0.00 of $20 this month · New month on January 1</span></span><a href="KeyLimits.dc.html" style="{SEC}">Limits…</a></section>'
    inner = crumb_keys(p, "Meta, Muse", right_top) + f'<div style="display: flex; flex-direction: column; gap: 16px">{lead_note}{choices}{counted}</div>'
    return page("Handing a key to Muse Code", p, keysframe(p, column(inner, wide=820, pad=22)))

# ------------------------------------------------ 11. KeyNotTried ($2 in the field)
def KeyNotTried():
    """A company nobody tried yet starts at $2, says so plainly, and can be used."""
    p = Page()
    untried = f'<div role="note" style="display: flex; gap: 11px; padding: 11px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)"><span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("away", 18)}</span><p style="margin: 0; font-size: 14px; line-height: 1.45; text-wrap: pretty"><strong>Not tried yet.</strong> It may not work, and nobody has looked whether all of it goes through Nonlinear’s count. You can still use it.</p></div>'
    top_fields = f'<div style="display: grid; grid-template-columns: 200px 1fr; gap: 14px; align-items: end">{box("key-name", "Name", "xAI, Grok")}{keyfield(p, "8402")}</div>'
    lim_row = f'<div><div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px"><span style="flex: 1; min-width: 120px; {B}">Monthly limit</span>{rad(p, "Monthly limit", "$2", "$2", "$10", "$20", "Other…", "No limit")}</div><p style="margin: 6px 0 0; {SMALL}; {MUT}">Starts at $2 because xAI hasn’t been tried here yet. Raise it or pick “No limit” at any time.</p></div>'
    day_row = f'<div style="display: flex; align-items: center; gap: 12px"><span style="flex: 1; min-width: 0; display: inline-flex; align-items: center; gap: 1px; {B}">New month begins on{info("New month day")}</span>{day_pick(p, 1)}</div>'
    money = money_box(p, "What makes this cost real money.",
                      f'This is money that you paid in there. When it is used up, xAI stops, unless you turned on automatic top-up or allowed a monthly bill. What you paid in is your limit at xAI. {extlink("Open xAI Console")}')
    folded = f'<div style="margin: 0 -20px; border-top: 1px solid var(--line)">{fold(p, "More limits", 4, "Day, issue, tests and how strict. All “No limit” except tests ($5).", pad=20)}</div>'
    body = f'<div style="padding: 15px 20px 0; display: flex; flex-direction: column; gap: 14px">{untried}{top_fields}{lim_row}{day_row}{money}{folded}</div>'
    d = dialog("Add an xAI API key", 640, add_head(p, "xAI", "Add an xAI API key") + body + footer("Confirmed in a small Mac window.", "Back", f'<button style="{PRIM}">Add this key</button>'))
    return page("Adding a key of a company not tried yet", p, accountpage(p) + veil(d, 58))

# ------------------------------------------------ 12. KeyNotAllCounted (14 requests whose cost nobody told)
def KeyNotAllCounted():
    """Never guesses what a company didn’t tell: always shows the count beside the dollars."""
    p = Page()
    right_top = key_badge("5209", "Moonshot")
    top_sum = f'<div style="padding: 16px 20px 15px; border-bottom: 1px solid var(--line)"><span style="display: block; {SMALL}; {MUT}">This month (since December 1) · New month on January 1</span><div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin-top: 4px"><span style="font-size: 24px; font-weight: 700; {NUM}">$18.40 counted</span><span style="font-size: 16px; font-weight: 600; color: var(--prog)">and 14 requests whose cost nobody told</span></div><div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 10px">{bar(37, "200px")}<span style="{SMALL}; {MUT}; {NUM}">$18.40 counted of $50 limit (+ 14 uncounted) · $3.10 today</span></div></div>'
    def brow(first, label, sub, count_str, val_str, warn=False):
        return f'<li style="display: grid; grid-template-columns: minmax(0, 1fr) 120px 120px; align-items: center; gap: 12px; padding: 11px 20px{"" if first else "; border-top: 1px solid var(--line)"}"><span style="line-height: 1.35"><span style="display: block; {B}">{label}</span><span style="display: block; {SMALL}; {MUT}">{sub}</span></span><span style="text-align: right; {SMALL}; {MUT}; {NUM}">{count_str}</span><span style="text-align: right; {B}; {NUM}; color: var({"--prog" if warn else "--ink"})">{val_str}</span></li>'
    breakdown = f'<ul aria-label="Breakdown of this month" style="{UL}">{brow(True, "Counted from the price list", f"Price list from {PRICE_DAY}", "168 requests", "$16.90")}{brow(False, "Estimated", "Answer broke off or model wasn’t on the list", "3 requests", "$1.50")}{brow(False, "Cost nobody told", "Searches and tools run at Moonshot", "14 requests", "Not guessed", True)}</ul>'
    live = f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 12px 20px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)"><span style="font-size: 15px; {NUM}"><strong>$26.15 left at Moonshot</strong></span><span style="{SMALL}; {MUT}">Asked 3 minutes ago. <button style="{LINK}">Ask again</button></span><span style="flex: 1"></span>{extlink("Open Moonshot billing")}</div>'
    main_card = f'<section aria-label="This month’s count" style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{top_sum}{breakdown}{live}</section>'
    why = f'<div style="display: flex; align-items: center; gap: 14px; padding: 13px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)"><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: block; {B}">Why did those 14 requests run?</span><span style="display: block; {SMALL}; {MUT}">Your limit is set to “It can be passed by a little”, so searches and company-side tools ran as usual. “Hold it exactly” blocks requests whose cost can’t be counted ahead of time.</span></span><a href="KeyLimits.dc.html" style="{SEC}">Limits…</a></div>'
    foot = f'<p style="margin: 0 2px; {SMALL}; line-height: 1.5; {MUT}">Nonlinear’s numbers are a careful count, not your bill. Always check Moonshot’s billing page for the final amount.</p>'
    inner = crumb_keys(p, "Moonshot, Kimi", right_top) + f'<div style="display: flex; flex-direction: column; gap: 14px">{main_card}{why}{foot}</div>'
    return page("A month with requests whose cost nobody told", p, keysframe(p, column(inner, wide=820, pad=22)))

# ------------------------------------------------ 13. KeyTests (Testing what you build)
def KeyTests():
    """Programs you build can test against a key without seeing it, with a separate limit and project list."""
    p = Page()
    right_top = key_badge("4829", "Anthropic")
    toggle = f'<li style="display: flex; align-items: center; gap: 14px; padding: 14px 16px"><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: block; font-size: 15px; font-weight: 700">May be used to test what I build</span><span style="display: block; {MUT}">Programs you build can call Anthropic during tests without seeing your key. Agents stay on their own plan.</span></span><span style="flex: none; margin-right: -6px">{switch(True, "On")}</span></li>'
    lim = f'<li style="display: flex; align-items: center; gap: 14px; padding: 13px 16px; border-top: 1px solid var(--line)"><span style="flex: 1; min-width: 0; line-height: 1.4"><span style="display: block; {B}">Monthly limit for tests</span><span style="display: block; {SMALL}; {MUT}; {NUM}">$0.85 of $5 this month · Separate from agents’ work</span></span>{rad(p, "Monthly limit for tests", "$5", "$5", "$20", "$50", "Other…", "No limit")}</li>'
    projs_data = [("Claims and status", "--prog", True, "$0.85 this month"), ("Phone app", "--rev", True, "$0.00 this month"), ("Look and feel", "--merg", False, ""), ("GitHub", "--done", False, "")]
    def prow(name, c, on_, spent):
        return f'<label style="display: flex; align-items: center; gap: 11px; min-height: 36px">{realtick(p, on_, size=18)}{wave(c, 16)}<span style="flex: 1; font-weight: 500">{name}</span>{f"<span style=\"{SMALL}; {MUT}; {NUM}\">{spent}</span>" if spent else ""}</label>'
    projs = f'<li style="padding: 13px 16px 14px; border-top: 1px solid var(--line)"><span style="display: block; margin-bottom: 6px; {B}">For which projects</span><div style="display: flex; flex-direction: column; gap: 2px">{"".join(prow(*r) for r in projs_data)}</div><p style="margin: 6px 0 0; {SMALL}; {MUT}">Several companies can be turned on for one project, one key each.</p></li>'
    how = f'<li style="padding: 13px 16px 14px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)"><span style="display: block; margin-bottom: 6px; {B}">How to run tests with this key</span><div style="display: flex; align-items: center; gap: 10px; padding: 8px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card)"><code style="flex: 1; {MONO}; font-weight: 600">non run --test -- npm test</code><button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Copy</button></div><p style="margin: 7px 0 0; {SMALL}; line-height: 1.45; {MUT}">Hands your program Nonlinear’s address and a pass that ends when the program stops. No key goes into a file.</p></li>'
    more = f'<div style="border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{fold(p, "More options", 2, "If a project uses its own names, or handing the key over. You don’t need these.")}</div>'
    foot = f'<p style="margin: 0 2px; {SMALL}; line-height: 1.5; {MUT}">In Usage and stats, this appears under “Tests of your own programs”, apart from agents’ work.</p>'
    inner = crumb_keys(p, "Anthropic, work", right_top) + f'<div style="display: flex; flex-direction: column; gap: 14px">{card([toggle, lim, projs, how], "Testing what you build")}{more}{foot}</div>'
    return page("Testing what you build with a key", p, keysframe(p, column(inner, wide=820, pad=22)), extra_css=TICKS)

# ------------------------------------------------ 14. KeyCredit ($200 a month plan credit offer)
def KeyCredit():
    """Shown once on API keys when a signed-in Claude Max or Ultra account has no linked key yet."""
    p = Page()
    offer = f'''<section aria-label="Credit included with your plan" style="margin-bottom: 16px; padding: 17px 20px 18px; border: 1px solid var(--acc); border-radius: 10px; background: var(--soft); --ko: var(--soft); display: flex; gap: 14px">
<span style="flex: none; display: flex; padding-top: 2px; color: var(--acc)">{p.ic("key", 22)}</span>
<div style="flex: 1; min-width: 0; line-height: 1.5">
<h3 style="margin: 0; font-size: 16px; font-weight: 700">Your plan comes with $200 a month for this</h3>
<p style="margin: 5px 0 0; font-size: 14px; max-width: 66ch; text-wrap: pretty">Your plan on Claude, account 1 comes with $200 a month for what you build. It may count for agents on a key too. Link an organization once at Claude, then add its key here.</p>
<p style="margin: 6px 0 0; {SMALL}; {MUT}">Linking can only be changed later by Anthropic’s support. Check “Promotional credits” after your first run.</p>
<div style="display: flex; align-items: center; gap: 14px; margin-top: 13px"><button style="{PRIM}">Link it at Claude…</button><button title="Puts this away for good" style="{AWAY}">Not now</button></div>
</div></section>'''
    inner = keys_body(p, top_card=offer, rows_data=KEYS_DATA[1:], show_summary=False)
    return page("Your plan comes with $200 a month for this", p, keysframe(p, inner))

# ------------------------------------------------ 15. KeysAllLimit (all-keys limit at the top)
def KeysAllLimit():
    """The monthly limit for all keys together, at the top of API keys, with what is used of it."""
    p = Page()
    pct = round(TOTAL_MONTH / ALL_LIMIT * 100)
    left_amt = ALL_LIMIT - TOTAL_MONTH
    dot = '<span aria-hidden="true">·</span>'
    shares = f' {dot} '.join(f'<span>{k[0]} <strong style="font-weight: 600">{spent_fmt(k[3])}</strong></span>' for k in KEYS_DATA)
    all_card = f'''<section aria-label="Limit for all keys together" style="margin-bottom: 16px; padding: 16px 20px 17px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">
<div style="display: flex; align-items: center; gap: 12px">
<div style="flex: 1; min-width: 0"><h3 style="margin: 0; font-size: 16px; font-weight: 700">All keys together</h3><p style="margin: 2px 0 0; {SMALL}; {MUT}">Whichever limit comes first stops every key.</p></div>
<a href="KeyLimits.dc.html" style="{SEC}; height: 30px">Change</a>
</div>
<div style="margin-top: 13px">{bar(pct, "100%", "9px")}</div>
<div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; margin-top: 9px; {NUM}">
<span style="font-size: 18px; font-weight: 700">{spent_fmt(TOTAL_MONTH)} <span style="font-size: 14px; font-weight: 500; {MUT}">of {lim_fmt(ALL_LIMIT)} this month</span></span>
<span style="{SMALL}; {MUT}">{spent_fmt(left_amt)} left</span>
<span style="{SMALL}; {MUT}">{spent_fmt(TOTAL_TODAY)} today</span>
<span style="margin-left: auto; {SMALL}; {MUT}">New month on January 1</span>
</div>
<div style="display: flex; flex-wrap: wrap; gap: 4px 10px; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--line); {SMALL}; {MUT}; {NUM}">{shares}</div>
</section>'''
    inner = keys_body(p, top_card=all_card, show_summary=False)
    return page("API keys, with a limit for all keys together", p, keysframe(p, inner))

# ------------------------------------------------ Export rows for build.py
KY = [
 [("Keys", "API keys", Keys, False),
  ("KeysDark", "API keys, dark", lambda: Keys(mode="Dark"), False),
  ("KeysSmall", "API keys, small window", lambda: Keys(True), True),
  ("KeysNone", "AI accounts, with no API keys yet", KeysNone, False),
  ("KeyCredit", "API keys: $200 a month plan credit", KeyCredit, False),
  ("KeysAllLimit", "API keys, with a limit for all keys together", KeysAllLimit, False)],
 [("KeyAdd", "Adding an API key", KeyAdd, False),
  ("KeyAddDark", "Adding an API key, dark", lambda: KeyAdd(mode="Dark"), False),
  ("KeyAddSmall", "Adding an API key, small window", lambda: KeyAdd(True), True),
  ("KeyAddFree", "Adding a Google API key: is billing on?", KeyAddFree, False),
  ("KeyAddPrivate", "Adding a key: public or private projects", KeyAddPrivate, False),
  ("KeyNotTried", "Adding a key of a company not tried yet", KeyNotTried, False)],
 [("KeyLimits", "All limits of a key", KeyLimits, False),
  ("KeyLimitsDark", "All limits of a key, dark", lambda: KeyLimits(mode="Dark"), False),
  ("KeyLimitsSmall", "All limits of a key, small window", lambda: KeyLimits(True), True),
  ("KeyNoLimit", "A key with no limit", KeyNoLimit, False),
  ("KeyConfirm", "Confirming a limit change in a small Mac window", KeyConfirm, False),
  ("KeyUnusual", "This is unusual: high spend notice", KeyUnusual, False)],
 [("KeyHandedOver", "Handing a key to Muse Code", KeyHandedOver, False),
  ("KeyNotAllCounted", "A month with requests whose cost nobody told", KeyNotAllCounted, False),
  ("KeyTests", "Testing what you build with a key", KeyTests, False)],
]
KY = [[(name, title_, told(draw), small) for name, title_, draw, small in row] for row in KY]

# ================================================ Second half of the first group (keys2)
import datetime
import chats as ch
import issue as iss_mod
import needs_you as ny
import routing as rt
import teams as tm
import usage as usg
import waiting as wt
from accounts_more import swap

INFO.update({
 "Estimated": "Requests whose answer broke off before the company sent a count, or a model that wasn’t on the price list yet.",
})
assert all(len(t) <= 240 for t in INFO.values()), [k for k, t in INFO.items() if len(t) > 240]

# Today is Friday, December 18, 2026 (matching the first half of this file).
DOLLAR_TODAY = datetime.date(2026, 12, 18)
assert DOLLAR_TODAY.weekday() == 4  # Friday

def sidebar_spend(p, active, small=False, chats=None, live=None, total=None, stopped=None):
    """Standard sidebar with today's API key spend quietly beside Usage and stats,
    and optionally an active key-running or stopped agent in On shift now."""
    side = sidebar(p, active, small, chats=chats)
    amt_today = TOTAL_TODAY if total is None else total
    side = swap(
        side,
        '<span style="flex: 1">Usage and stats</span></a>',
        f'<span style="flex: 1; white-space: nowrap">Usage and stats</span><span style="font-size: 13px; color: var(--mut); white-space: nowrap; {NUM}">{spent_fmt(amt_today)}</span></a>',
    )
    if live:
        who, amt = live
        if who == "Cormo":
            old_row = f'{p.av("Shetland",20)}<span style="flex: 1">Shetland</span><span style="font-size: 13px; color: var(--mut); ">Working</span>'
            new_row = f'{p.av("Cormo",20)}<span style="flex: 1">Cormo</span><span style="font-size: 13px; color: var(--mut); {NUM}">{amt}</span>'
            side = swap(side, old_row, new_row)
        else:
            old_row = f'{p.av(who,20)}<span style="flex: 1">{who}</span><span style="font-size: 13px; color: var(--mut); ">Working</span>'
            new_row = f'{p.av(who,20)}<span style="flex: 1">{who}</span><span style="font-size: 13px; color: var(--mut); {NUM}">{amt}</span>'
            side = swap(side, old_row, new_row)
    if stopped:
        old_row = f'{p.av(stopped,20)}<span style="flex: 1">{stopped}</span><span style="font-size: 13px; color: var(--mut); ">Working</span>'
        new_row = f'{p.av(stopped,20)}<span style="flex: 1">{stopped}</span><span style="font-size: 13px; color: var(--mut); ">Stopped</span>'
        side = swap(side, old_row, new_row)
    return side

# ------------------------------------------------ 16. KeyWrong (pasting the wrong key)
def KeyWrong():
    """The owner pasted a key of another company. Nonlinear says which, keeps nothing, and never shows what was pasted."""
    p = Page()
    bad_field = (
        f'<div><span style="display: flex; align-items: center; gap: 1px; height: 20px; margin-bottom: 6px; font-weight: 600">API key{info("Keychain")}</span>'
        f'<div style="display: flex; align-items: center; gap: 8px; box-sizing: border-box; height: 40px; padding: 0 12px 0 11px; border: 1.5px solid var(--stuck); border-radius: 8px; background: var(--card); --ko: var(--card)">'
        f'{p.st("stuck", 17)}'
        f'<span style="flex: 1; min-width: 0; font-size: 14px; font-weight: 600; color: var(--stuck); white-space: nowrap; overflow: hidden; text-overflow: ellipsis">Not accepted. Nothing was kept.</span>'
        f'</div></div>'
    )
    top_fields = f'<div style="display: grid; grid-template-columns: 200px 1fr; gap: 14px; align-items: end">{box("key-name", "Name", "Anthropic, work")}{bad_field}</div>'
    alert = (
        f'<div role="alert" style="padding: 13px 16px 14px; border-radius: 9px; background: var(--well); --ko: var(--well); box-shadow: inset 3px 0 0 var(--stuck)">'
        f'<h3 style="margin: 0; font-size: 15px; font-weight: 700">This looks like an OpenAI key</h3>'
        f'<p style="margin: 4px 0 11px; font-size: 14px; line-height: 1.5; max-width: 64ch; text-wrap: pretty">Anthropic didn’t see it, and nothing went into Keychain. Copy a key from Anthropic Console, or switch to OpenAI to add it there.</p>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px">'
        f'<button style="{PRIM}; height: 32px">Put another key in…</button>'
        f'<button style="{SEC}; height: 32px">Switch to OpenAI</button>'
        f'<span style="margin-left: 4px">{extlink("Open Anthropic Console")}</span>'
        f'</div></div>'
    )
    honest = f'<p style="margin: -4px 2px 0; {SMALL}; line-height: 1.5; {MUT}">Nonlinear checks the beginning first, then asks the company once for free. Nothing you type or paste is shown here.</p>'
    lim_row = f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px"><span style="flex: 1; min-width: 120px; {B}">Monthly limit</span>{rad(p, "Monthly limit", "$200", "$20", "$100", "$200", "Other…", "No limit")}</div>'
    folded = f'<div style="margin: 0 -20px; border-top: 1px solid var(--line)">{fold(p, "More limits", 4, "Day, issue, tests and how strict. All “No limit” except tests ($5).", pad=20)}</div>'
    body = f'<div style="padding: 15px 20px 0; display: flex; flex-direction: column; gap: 14px">{top_fields}{alert}{honest}{lim_row}{folded}</div>'
    foot = footer("Put in a working Anthropic key to go on.", "Back", f'<button aria-disabled="true" style="{PRIM}; opacity: .42">Add this key</button>')
    d = dialog("Add an Anthropic API key", 640, add_head(p, "Anthropic", "Add an Anthropic API key") + body + foot)
    return page("Adding a key: wrong company or bad key", p, accountpage(p) + veil(d, 96))

# ------------------------------------------------ 17. KeyReplace (replacing a key keeps its numbers)
def KeyReplace():
    """Replacing a key puts the new one in Keychain and keeps all limits, projects and spend history."""
    p = Page()
    def fact_row(i, ic, lead, text):
        return f'<li style="display: flex; align-items: flex-start; gap: 12px; padding: 11px 15px 12px{"" if i == 0 else "; border-top: 1px solid var(--line)"}; line-height: 1.45"><span style="display: flex; padding-top: 2px; {MUT}">{p.ic(ic, 18)}</span><span style="flex: 1; min-width: 0"><strong>{lead}</strong><br><span style="{SMALL}; {MUT}">{text}</span></span></li>'
    facts = card([
        fact_row(0, "key", "The new key replaces 4829 in Keychain.", "You type or paste it in a small Mac window outside this page. Nonlinear checks it with one free call to Anthropic first."),
        fact_row(1, "stats", "Your numbers and limits stay as they are.", "$31.40 spent this month of $200, $6.20 today, and all project settings stay unchanged."),
        fact_row(2, "start", "Merino and Cormo finish their current request, then use the new key.", "No running work is stopped."),
    ], "What happens when you replace this key")
    old_note = f'<p style="margin: 0 2px; {SMALL}; line-height: 1.5; {MUT}">The old key stays valid at Anthropic until you remove it there. {extlink("Open Anthropic Console")}</p>'
    body = f'<div style="padding: 15px 20px 18px; display: flex; flex-direction: column; gap: 14px">{facts}{old_note}</div>'
    foot = footer("Nothing changes if you cancel.", "Cancel", f'<button style="{PRIM}">Put new key in…</button>')
    d = dialog("Replace “Anthropic, work”", 580, title("Replace “Anthropic, work”", "Anthropic · Ends in 4829 · $31.40 spent this month") + body + foot)
    return page("Replacing an API key", p, keysframe(p, keys_body(p)) + veil(d, 178))

# ------------------------------------------------ 18. KeyAway (taking a key away: what stops with it)
def KeyAway():
    """Taking a key away names every run, agent and issue affected, and says what stays."""
    p = Page()
    def stop_row(i, lead, head_, sub, tag, warn=False):
        tag_style = f"color: var(--stuck); font-weight: 600" if warn else MUT
        return (
            f'<li style="display: flex; align-items: center; gap: 12px; padding: 10px 14px 11px{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
            f'<span style="flex: none; width: 32px; display: flex; justify-content: center">{lead}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.4"><span style="font-size: 15px; {B}">{head_}</span><span style="display: block; {SMALL}; {MUT}">{sub}</span></span>'
            f'<span style="flex: none; {SMALL}; white-space: nowrap; {tag_style}">{tag}</span>'
            f'</li>'
        )
    stops = card([
        stop_row(0, p.av("Madder", 32), "Madder on NON-28", "Stops within 5 seconds with a handoff. Its work folder stays.", "Stops now", True),
        stop_row(1, p.ic("mine", 20, MUT), "2 issues marked “Only on API”", "NON-28 and NON-21 wait on the board for another key or your plan.", "Wait"),
        stop_row(2, p.ic("folder", 20, MUT), "2 projects allow this key", "“Claims and status” and “Look and feel” stop using it for new runs.", "Updated"),
    ], "What stops with this key")
    def kept_line(ic, strong, rest):
        return f'<div style="display: flex; align-items: flex-start; gap: 12px; line-height: 1.5"><span style="display: flex; padding-top: 2px; {MUT}">{p.ic(ic, 19)}</span><p style="margin: 0; font-size: 14px; text-wrap: pretty"><strong>{strong}</strong> {rest}</p></div>'
    openai_link = extlink("Open OpenAI keys")
    kept = (
        f'<div style="display: flex; flex-direction: column; gap: 9px">'
        f'{kept_line("stats", "Your numbers stay.", "The $46.20 spent this month stays in Usage and stats. Nonlinear deletes no history.")}'
        f'{kept_line("key", "The key leaves this Mac’s Keychain, not OpenAI.", f"It still works at OpenAI until you remove it there. {openai_link}")}'
        f'</div>'
    )
    body = f'<div style="padding: 14px 20px 18px; display: flex; flex-direction: column; gap: 15px"><div><h3 style="margin: 0 0 7px; font-size: 14px; font-weight: 700">What stops with it</h3>{stops}</div>{kept}</div>'
    foot = footer("Confirmed in a small Mac window.", "Cancel", f'<button style="{PRIM}">Take key away</button>')
    d = dialog("Take “OpenAI, work” away?", 610, title("Take “OpenAI, work” away?", "OpenAI · Ends in 9351 · $46.20 spent this month") + body + foot)
    return page("Taking an API key away", p, keysframe(p, keys_body(p)) + veil(d, 118))

# ------------------------------------------------ 19. KeyFull (+ Dark): the four buttons in Waiting on you
def KeyFull(mode="Light"):
    """A key reached its limit. Nonlinear wrote the handoff itself and offers the four buttons."""
    p = Page()
    av = lambda n: p.av(n, 32)
    said_sub = lambda t: f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">{t}</span>'
    left_parts = [
        wt.part("From Nonlinear", [wt.one(wt.ours(32), "Nonlinear", "Just now", "OpenAI, work reached its $50 limit", True, more=said_sub("Madder stopped on NON-28 · 1 more issue waits"))]),
        wt.part("To answer", [
            wt.one(av("Jacob"), "Jacob, NON-15", "8 min", "Should answered questions stay in the inbox for a day?", to='href="WaitingAsk.dc.html"'),
            wt.one(av("Weld"), "Weld, NON-21", "25 min", "The import failed three times. Keep trying, or hand it over?", to=issue_link(21)),
            wt.one(av("Romney"), "Romney, NON-9", "1 hr", "Which pencil line do you like: thin or medium?"),
        ]),
        wt.part("To check", [wt.one(av("Merino"), "Merino, NON-6", "Yesterday", ISS[6][2], to='href="WaitingCheck.dc.html"')]),
        wt.part("Passed on for you", [wt.one(av("Merino"), "Merino, NON-6", "20 min", "OK to remove 3 finished worktrees?", more=said_sub("“Yes, remove them.”"), to='href="WaitingSaid.dc.html"')], False),
        wt.part("Over", [wt.one(av("Niddy"), "Niddy, NON-34", "11:05 AM", "May two labels of Linear become one of ours?", more=said_sub("You: “Yes, if the name is the same.”"), over=True)], False),
    ]
    left = f'<section aria-label="What waits for you" style="flex: 0 0 390px; box-sizing: border-box; padding: 14px 10px 0; border-right: 1px solid var(--line); overflow: hidden; display: flex; flex-direction: column; gap: 14px">{"".join(left_parts)}</section>'

    meter_card = (
        f'<div style="max-width: 660px; padding: 13px 16px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin-bottom: 9px; {NUM}">'
        f'<span style="font-size: 18px; font-weight: 700; color: var(--stuck)">$50.00 <span style="font-size: 14px; font-weight: 500; {MUT}">of $50 this month</span></span>'
        f'<span style="{SMALL}; {MUT}">$6.10 today</span>'
        f'<span style="margin-left: auto; {SMALL}; {MUT}">New month on January 1</span>'
        f'</div>'
        f'{bar(100, "100%", "8px", warn=True)}'
        f'</div>'
    )
    def hrow(k, v):
        return f'<dt style="{SMALL}; {MUT}">{k}</dt><dd style="margin: 0; font-size: 14px; line-height: 1.45">{v}</dd>'
    handoff = (
        f'<section aria-label="Handoff written by Nonlinear" style="max-width: 660px; padding: 13px 16px 14px; border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'<h3 style="margin: 0 0 8px; font-size: 14px; font-weight: 700">What Nonlinear saved for the next run</h3>'
        f'<dl style="margin: 0; display: grid; grid-template-columns: 82px minmax(0, 1fr); gap: 5px 12px">'
        f'{hrow("Issue", f"<strong>NON-28</strong>, {ISS[28][2]}")}'
        f'{hrow("Branch", f"<span style=\"{MONO}\">non-28-catch-up-later</span>")}'
        f'{hrow("Work folder", f"Last commit 12 min ago · 2 changed files kept in <span style=\"{MONO}\">non-28</span>")}'
        f'{hrow("This run", f"<span style=\"{NUM}\"><strong>$3.80</strong> spent before stopping</span>")}'
        f'</dl></section>'
    )
    four_buttons = (
        f'<div style="max-width: 660px; display: flex; flex-direction: column; gap: 10px">'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 9px">'
        f'<button style="{PRIM}; height: 36px">Allow more…</button>'
        f'<button style="{SEC}; height: 36px">No limit from now on</button>'
        f'<button style="{SEC}; height: 36px">Go on on my plan</button>'
        f'<button style="{QUIET}; height: 36px">Leave it</button>'
        f'</div>'
        f'<p style="margin: 0; max-width: 66ch; {SMALL}; line-height: 1.5; {MUT}">“Allow more…” and “No limit from now on” confirm in a small Mac window and carry Madder’s run on at once. “Go on on my plan” starts on Codex in the same work folder. “Leave it” waits until January 1.</p>'
        f'</div>'
    )
    body_text = '<p style="margin: 0; max-width: 64ch; font-size: 15px; line-height: 1.55">Madder stopped on NON-28 before the next request, and NON-21 waits too. Nonlinear wrote the handoff itself and kept the work folder, so nothing was lost.</p>'
    right = wt.opened(
        p, False, wt.ours(52),
        "Nonlinear", "",
        "OpenAI, work reached its $50 limit",
        [body_text, meter_card, handoff, four_buttons],
    )
    right = swap(
        right,
        '<div style="font-size: 15px; font-weight: 700">Nonlinear</div>',
        f'<div style="font-size: 15px; font-weight: 700">Nonlinear</div><span style="{SMALL}; {MUT}">OpenAI, work · OpenAI · <span style="{MONO}">Ends in 9351</span></span>',
    )
    side = sidebar_spend(p, "waiting", total=16.40).replace('text-align: center">4</span>', 'text-align: center">5</span>', 1)
    screen_ = side + main(top("Waiting on you", "5 things, the oldest since yesterday") + f'<div style="flex: 1; min-height: 0; display: flex">{left}{right}</div>')
    return page("A key reached its limit", p, screen_, mode=mode)

# ------------------------------------------------ 20. KeysPaused (after a backup was put back)
def KeysPaused():
    """After a backup was put back, keys with limits (and after an older state, all keys) are paused until Use again."""
    p = Page()
    alert = (
        f'<section role="alert" style="margin-bottom: 16px; display: flex; gap: 14px; padding: 15px 18px 16px; border: 1px solid var(--prog); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("pause", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.5">'
        f'<h3 style="margin: 0; font-size: 16px; font-weight: 700">Your keys are paused after a backup was put back</h3>'
        f'<p style="margin: 4px 0 0; font-size: 14px; max-width: 68ch; text-wrap: pretty">You went back to the backup from December 16. Anything spent since then isn’t in Nonlinear’s count, so check each company’s billing page before you press “Use again”.</p>'
        f'<p style="margin: 8px 0 0; {SMALL}; {MUT}">Settings that cost money or give rights were also set back to their first choice. <button style="{LINK}; {SMALL}">Look through 4 settings…</button></p>'
        f'</div></section>'
    )
    paused_rows = [
        ("Anthropic, work", "Anthropic", "4829", "Count stopped on December 16 ($19.20 of $200) · New month on January 14", "Anthropic Console"),
        ("OpenAI, work", "OpenAI", "9351", "Count stopped on December 16 ($41.00 of $50) · New month on January 1", "OpenAI billing"),
        ("OpenRouter", "OpenRouter", "7104", "Count stopped on December 16 ($7.80 of $20) · $34.80 left at OpenRouter, just now", "OpenRouter"),
    ]
    def prow(i, name, co, last4, note, link_label):
        return (
            f'<li style="display: flex; align-items: center; gap: 13px; padding: 13px 16px 14px{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
            f'<span style="display: flex; align-self: flex-start; padding-top: 2px; color: var(--prog)">{p.ic("pause", 19)}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.45">'
            f'<span style="display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap"><span style="font-size: 15px; font-weight: 700">{name}</span>{key_badge(last4, co)}<span style="{SMALL}; font-weight: 600; color: var(--prog)">Paused</span></span>'
            f'<span style="display: block; {SMALL}; {MUT}; {NUM}">{note}</span>'
            f'</span>'
            f'<span style="flex: none; display: flex; align-items: center; gap: 14px">{extlink(link_label)}<button style="{SEC}">Use again</button></span>'
            f'</li>'
        )
    lst = card([prow(i, *r) for i, r in enumerate(paused_rows)], "Paused API keys")
    foot = f'<p style="margin: 10px 2px 0; {SMALL}; line-height: 1.5; {MUT}">“Use again” starts the key from the count shown here. Check each company’s billing page for anything spent since December 16.</p>'
    more = f'<div style="margin-top: 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">{fold(p, "More options", 5, "Unusual spend alerts, answer length and price list. You don’t need these.")}</div>'
    inner = crumb_keys(p) + alert + lst + foot + more
    return page("API keys paused after a backup", p, keysframe(p, column(inner, wide=840, pad=22)))

# ------------------------------------------------ 21. IssuePaidBy (+ Dark)
def IssuePaidBy(mode="Light"):
    """The three settings in an issue, with key, per-issue limit and Choose the key for me first in the list."""
    p = Page()
    def kopt(i, on_, name, sub):
        check_mark = f'<span style="width: 16px; display: flex; color: var(--ink)">{p.ic("check", 15) if on_ else ""}</span>'
        bg = "background: var(--sel); --ko: var(--sel)" if on_ else ""
        return (
            f'<div role="option" aria-selected="{"true" if on_ else "false"}" style="display: flex; align-items: flex-start; gap: 8px; padding: 6px 10px 7px{"" if i == 0 else "; border-top: 1px solid var(--line)"}; {bg}">'
            f'<span style="padding-top: 2px">{check_mark}</span>'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="display: block; font-size: 13px; font-weight: {700 if on_ else 600}">{name}</span>'
            f'<span style="display: block; {SMALL}; {MUT}; {NUM}">{sub}</span></span>'
            f'</div>'
        )
    key_list = (
        f'<div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--line)">'
        f'<span style="display: block; margin-bottom: 5px; {SMALL}; {B}">Which key</span>'
        f'<div role="listbox" aria-label="Which key" style="border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{kopt(0, True, "Choose the key for me", "Included credit first, then cheapest. Picks Anthropic, work (ends on January 14).")}'
        f'{kopt(1, False, "Anthropic, work", "$31.40 of $200 · Plan credit used first if linked")}'
        f'{kopt(2, False, "OpenAI, work", "$46.20 of $50 · Always real money")}'
        f'{kopt(3, False, "OpenRouter", "$12.40 of $20 · Prepaid credit")}'
        f'</div>'
        f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 9px">'
        f'<span style="flex: 1; {SMALL}; {B}">Limit for this issue</span>'
        f'{rad(p, "Limit for this issue", "$10", "$5", "$10", "$25", "Other…", "No limit", pad=7)}'
        f'</div></div>'
    )
    choices = (
        f'<div role="radiogroup" aria-label="What does NON-14 run on?" style="display: flex; flex-direction: column; gap: 6px">'
        f'{purpose(False, "Plan only", "When your plan is used up, the work rests.")}'
        f'{purpose(False, "Plan first, then API", "Begins on your plan. Goes on with a key if the plan runs out.")}'
        f'{purpose(True, "Only on API", "Runs on a key. Your plan isn’t touched.", key_list)}'
        f'</div>'
    )
    over = (
        f'<div role="dialog" aria-label="What does NON-14 run on?" style="{POP}; position: absolute; z-index: 4; right: calc(100% + 12px); top: -312px; width: 472px; padding: 13px 15px 12px; font-size: 14px; font-weight: 400; color: var(--ink)">'
        f'<h3 style="margin: 0; font-size: 15px; font-weight: 700">What does NON-14 run on?</h3>'
        f'<p style="margin: 2px 0 9px; {SMALL}; {MUT}">Project setting: Plan only. Changing this counts for NON-14 only.</p>'
        f'{choices}'
        f'<p style="margin: 8px 2px 0; {SMALL}; line-height: 1.4; {MUT}">Chosen once when a run starts. You can change it here at any time.</p>'
        f'</div>'
    )
    html = iss_mod.issue14(p)
    html = swap(
        html,
        '<span style="flex: 1">Usage and stats</span></a>',
        f'<span style="flex: 1; white-space: nowrap">Usage and stats</span><span style="font-size: 13px; color: var(--mut); white-space: nowrap; {NUM}">{spent_fmt(TOTAL_TODAY)}</span></a>',
    )
    html = swap(
        html,
        f'{p.av("Merino",20)}<span style="flex: 1">Merino</span><span style="font-size: 13px; color: var(--mut); ">Working</span>',
        f'{p.av("Merino",20)}<span style="flex: 1">Merino</span><span style="font-size: 13px; color: var(--mut); {NUM}">$1.85</span>',
    )
    html = swap(
        html,
        'heard from 20 sec ago</span></div></div>',
        f'heard from 20 sec ago</span></div></div><div style="margin-top: 9px; display: flex; align-items: center; gap: 6px; {SMALL}; {NUM}">{p.ic("key", 14, "color: var(--acc)")}<span style="font-weight: 600">Anthropic, work</span><span style="{MUT}">· $1.85 this run</span></div>',
    )
    after = iss_mod.prop("Checked by", iss_mod.value("Another agent"))
    runs_row = iss_mod.prop("Runs on", iss_mod.value(p.ic("key", 15) + "Only on API", True), over)
    html = swap(html, after, runs_row + after)
    time_row = iss_mod.prop("Time spent", '<span style="font-weight: 500">29 min</span>')
    spent_row = iss_mod.prop("Spent", f'<span style="font-weight: 600; {NUM}">$6.40 <span style="font-weight: 400; {MUT}">of $10</span></span>')
    html = swap(html, time_row, time_row + spent_row)
    return page("What an issue runs on: plan or API key", p, html, mode=mode)

# ------------------------------------------------ 22. ProjectPaidBy (+ Small)
def ProjectPaidBy(small=False):
    """A project's API key settings: default for issues, allowed keys with per-key Agents may use by themselves, and order when a key is used up."""
    p = Page()
    default_rad = rad(p, "Issues in this project run on", "Plan first, then API", "Plan only", "Plan first, then API", "Only on API", pad=8 if small else 10)
    default_blk = (
        f'<div>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px">'
        f'<span style="flex: 1; min-width: 140px; {B}">Default for new issues</span>{default_rad}'
        f'</div>'
        f'<p style="margin: {4 if small else 6}px 0 0; {SMALL}; line-height: 1.45; {MUT}">Issues you or the clock make take this. Issues an agent makes stay on the plan unless allowed below.</p>'
        f'</div>'
    )
    pick_key = (
        f'<button aria-haspopup="listbox" style="{SEC}; height: {30 if small else 32}px; padding: 0 9px 0 11px; {SMALL if small else ""}; font-weight: 500">'
        f'{p.ic("key", 14, MUT)}<span>Choose the key for me</span>{DOWN(p, 11)}</button>'
    )
    key_lim = (
        f'<div style="display: flex; flex-direction: column; gap: {7 if small else 10}px">'
        f'<div style="display: flex; align-items: center; gap: 12px"><span style="flex: 1; {SMALL if small else ""}; {B}">Default key</span>{pick_key}</div>'
        f'<div style="display: flex; align-items: center; gap: 12px"><span style="flex: 1; {SMALL if small else ""}; {B}">Limit per issue</span>'
        f'{rad(p, "Limit per issue", "$10", "$5", "$10", "$25", "Other…", "No limit", pad=7 if small else 9)}</div>'
        f'</div>'
    )
    key_rows_data = [
        ("Anthropic, work", "$31.40 of $200 · Plan credit used first if linked", True, False),
        ("OpenAI, work", "$46.20 of $50 · Always real money", True, False),
        ("OpenRouter", "$12.40 of $20 · Prepaid credit", False, False),
    ]
    head_row = (
        f'<li style="display: flex; align-items: center; gap: 12px; min-height: {30 if small else 34}px; padding: 0 {12 if small else 14}px; background: var(--well); --ko: var(--well); {SMALL}; {B}">'
        f'<span style="flex: 1">Keys allowed in this project</span>'
        f'<span style="white-space: nowrap">Agents may use this key by themselves</span>'
        f'</li>'
    )
    def krow(name, sub, allowed, self_use):
        right = f'<span style="margin-right: -6px">{switch(self_use, "On" if self_use else "Off")}</span>' if allowed else f'<span style="{SMALL}; {MUT}; white-space: nowrap">Not allowed here</span>'
        pad_ = "7px 12px 8px" if small else "10px 14px 11px"
        return (
            f'<li style="display: flex; align-items: center; gap: 11px; padding: {pad_}; border-top: 1px solid var(--line)">'
            f'{realtick(p, allowed, f"Allow {name} in this project", 17 if small else 18)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="display: block; font-size: {14 if small else 15}px; font-weight: {700 if allowed else 500}; {"" if allowed else MUT}">{name}</span>'
            f'<span style="display: block; {SMALL}; {MUT}; {NUM}">{sub}</span></span>'
            f'{right}</li>'
        )
    keys_card = (
        f'<div>'
        f'{card([head_row] + [krow(*r) for r in key_rows_data], "Keys allowed in this project")}'
        f'<p style="margin: {5 if small else 7}px 2px 0; {SMALL}; line-height: 1.45; {MUT}">While a switch is off, an issue an agent makes stays on the plan and shows “Use the project’s setting”. Turning one on confirms in a small Mac window.</p>'
        f'</div>'
    )
    used_up = (
        f'<div>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px">'
        f'<span style="flex: 1; min-width: 140px; {B}">When a key is used up</span>'
        f'{rad(p, "When a key is used up", "Try the next key", "Rest", "Try the next key", "Go back to the plan", pad=8 if small else 10)}'
        f'</div>'
        f'<p style="margin: {4 if small else 6}px 0 0; {SMALL}; {MUT}">Order of allowed keys: Anthropic, work, then OpenAI, work.</p>'
        f'</div>'
    )
    inner = f'<div style="display: flex; flex-direction: column; gap: {9 if small else 15}px">{default_blk}{key_lim}{keys_card}{used_up}</div>'
    if small:
        sec = f'<div style="padding: 6px 0 8px"><h2 style="margin: 0 0 7px; font-size: 15px; font-weight: 700">API keys</h2>{inner}</div>'
        html = tm.projectpage(p, small=True, saves=sec, start=7) + thumb(190, 270)
    else:
        sec = tm.form("API keys", inner, False, top_=True)
        html = tm.projectpage(p, small=False, saves=sec, start=6) + thumb(150, 420)
    html = swap(
        html,
        '<span style="flex: 1">Usage and stats</span></a>',
        f'<span style="flex: 1; white-space: nowrap">Usage and stats</span><span style="font-size: 13px; color: var(--mut); white-space: nowrap; {NUM}">{spent_fmt(TOTAL_TODAY)}</span></a>',
    )
    return page("API keys for a project", p, html, small, extra_css=TICKS)

# ------------------------------------------------ 23. IssueWentOn (plan used up, went on with a key)
def IssueWentOn():
    """The plan ran out during work on NON-14, and Merino went on with Anthropic, work in the same work folder."""
    p = Page()
    went_card = (
        f'<section role="status" aria-label="Continued on an API key" style="flex: none; padding: 14px 16px 15px; border: 1px solid var(--acc); border-radius: 10px; background: var(--soft); --ko: var(--soft)">'
        f'<div style="display: flex; align-items: flex-start; gap: 12px">'
        f'<span style="display: flex; padding-top: 2px; color: var(--acc)">{p.ic("key", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px"><h2 style="margin: 0; font-size: 15px; font-weight: 700">Merino went on with Anthropic, work</h2><span style="{SMALL}; {MUT}; white-space: nowrap">11 min ago</span></div>'
        f'<p style="margin: 4px 0 0; font-size: 14px; max-width: 66ch; text-wrap: pretty">Claude, account 1 was used up at 2:31 PM. Because NON-14 is set to “Plan first, then API”, Merino ended that run with a handoff and began a new run on Anthropic, work in the same work folder. The next issue begins on your plan again.</p>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 10px; padding-top: 9px; border-top: 1px solid var(--line)">'
        f'<span style="{SMALL}; {NUM}"><strong>$1.85 this run</strong> <span style="{MUT}">· Chosen for you: included credit, ends on January 14</span></span>'
        f'<span style="flex: 1"></span>'
        f'<a href="IssuePaidBy.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Change key…</a>'
        f'<button style="{QUIET}; height: 28px; padding: 0 8px; {SMALL}">Back to plan only</button>'
        f'</div></div></div></section>'
    )
    act_items = [
        iss_mod.day_("Today"),
        iss_mod.small_(p, "Merino", "Merino claimed it, on Claude, account 1", "2:15 PM"),
        iss_mod.small_(p, "Merino", "Claude, account 1 was used up. Merino ended its run and left a handoff", "2:31 PM"),
        iss_mod.small_(p, "", "<strong>Merino went on with Anthropic, work</strong> (included credit, ends on January 14)", "2:31 PM",
                       f'<span style="width: 22px; display: flex; justify-content: center; color: var(--acc)">{p.ic("key", 17)}</span>'),
        iss_mod.small_(p, "Merino", "Merino added a test for 200 claims at once", "2:38 PM"),
    ]
    left = [iss_mod.top_(p, False, 14), went_card, iss_mod.means(p, False), iss_mod.activity(p, act_items)]
    merino_card = iss_mod.has(
        p, False, p.av("Merino", 44), "Merino has this",
        f'On Anthropic, work · <strong style="{NUM}">$1.85</strong><br>11 min on this key, heard 20 sec ago',
        "If Merino goes quiet for 30 minutes, the claim ends by itself and its notes stay here.",
        iss_mod.act("End claim"), iss_mod.act("Give it to…"),
    )
    q = lambda k, v: iss_mod.prop(k, v)
    frows = [
        q("Status", iss_mod.value(p.st("progress") + "In progress")),
        q("Priority", iss_mod.value(p.pri("urgent") + "Urgent")),
        q("Owner", iss_mod.value(p.av("Distaff", 20) + "Distaff")),
        q("Project", iss_mod.value(wave("--prog", 17) + "Claims and status")),
        q("Runs on", iss_mod.value(p.ic("key", 15) + "Plan first, then API")),
        q("Key", iss_mod.value("Anthropic, work")),
        q("Spent", f'<span style="font-weight: 600; {NUM}">$6.40 <span style="font-weight: 400; {MUT}">of $10</span></span>'),
        q("Checked by", iss_mod.value("Another agent")),
        q("Time spent", '<span style="font-weight: 500">27 min</span>'),
    ]
    right = [merino_card, f'<dl style="margin: 0; display: flex; flex-direction: column">{"".join(frows)}</dl>', f'<section>{ny.pull(p, 33, "Draft", [])}</section>']
    body = sidebar_spend(p, "board", live=("Merino", "$1.85")) + main(iss_mod.whole(p, iss_mod.crumb(p, 14), left, right, False))
    return page("An issue that went on with an API key", p, body)

# ------------------------------------------------ 24. AgentOnKey (an agent running on a key in Crew)
def AgentOnKey():
    """Cormo has an API key as its account. Its spend stands right beside it in the Crew list, in the side strip and in the sidebar."""
    p = Page()
    crew_rows = [
        ("Distaff", "Planning, leading others", "Leading the move from Linear", "--ink", "Claude, account 2", "1 min ago", False),
        ("Cormo", "Layouts and small drawings", "Working on NON-35", "--ink", "Anthropic, work", "15 sec ago", True),
        ("Merino", "Tricky logic, databases", "Working on NON-14", "--ink", "Claude, account 1", "20 sec ago", False),
        ("Shetland", "Screens and motion", "Working on NON-12", "--ink", "Claude, account 2", "1 min ago", False),
        ("Jacob", "Planning, writing", "Waiting on you", "--ask", "Claude, account 1", "8 min ago", False),
        ("Weld", "Imports, data clean-up", "Stuck on NON-21", "--stuck", "Codex", "2 min ago", False),
        ("Madder", "Reviewing others’ work", "Working on NON-28", "--ink", "Codex", "1 min ago", False),
        ("Niddy", "Research, long documents", "Quiet on NON-34", "--prog", "Gemini, in Antigravity", "Just now", False),
        ("Bobbin", "Small, clear jobs", "Checking NON-3", "--ink", "GLM", "Just now", False),
        ("Romney", "Drawing, icons", "Not on shift", "--mut", "Claude, account 2", "12:35 PM", False),
    ]
    def one_agent(n, good, now_, c, runs_, heard, is_key):
        on_ = is_key
        look = "background: var(--sel); --ko: var(--sel)" if on_ else ""
        face_ = f'<span style="display: flex; align-items: center; gap: 12px; min-width: 0">{p.av(n, 38)}<span style="line-height: 1.35; min-width: 0"><span style="font-size: 15px; font-weight: 700">{n}</span><br><span style="{SMALL}; {MUT}">{AV[n][0]}</span></span></span>'
        state_ = f'<span style="font-weight: 600; color: var({"--ink" if on_ and c != "--mut" else c})">{now_}</span>'
        if is_key:
            runs_cell = f'<span style="line-height: 1.35"><span style="display: inline-flex; align-items: center; gap: 5px; font-weight: 600">{p.ic("key", 15, "color: var(--ink)")}{runs_}</span><span style="display: block; {SMALL}; {MUT}; {NUM}">$4.15 today</span></span>'
        else:
            runs_cell = f'<span>{runs_}</span>'
        return f'<a href="AgentOnKey.dc.html" {"aria-current=\"true\"" if on_ else ""} style="display: grid; grid-template-columns: 19% 23% 21% 22% 15%; align-items: center; min-height: 58px; padding: 0 14px; border-radius: 9px; {look}">{face_}<span>{good}</span>{state_}{runs_cell}<span style="{MUT}">{heard}</span></a>'
    head_ = f'<div style="display: grid; grid-template-columns: 19% 23% 21% 22% 15%; padding: 0 14px 8px; {SMALL}; {MUT}">' + "".join(f"<span>{t}</span>" for t in ["Agent", "Good at", "Right now", "Runs on", "Last heard from"]) + "</div>"
    lst = f'<section aria-label="Crew" style="flex: 1; min-width: 0; box-sizing: border-box; padding: 20px 14px; overflow: hidden">{head_}{"".join(one_agent(*r) for r in crew_rows)}</section>'

    key_box = (
        f'<section aria-label="API key spend" style="padding: 12px 13px 13px; border-radius: 9px; background: var(--well); --ko: var(--well); display: flex; flex-direction: column; gap: 8px">'
        f'<div style="display: flex; align-items: center; gap: 7px">{p.ic("key", 16, "color: var(--acc)")}<span style="flex: 1; min-width: 0; font-weight: 700">Anthropic, work</span><a href="KeyLimits.dc.html" style="{LINK}; {SMALL}">Limits</a></div>'
        f'<div style="display: flex; justify-content: space-between; align-items: baseline; {SMALL}; {NUM}"><strong>$4.15 today</strong><span style="{MUT}">$31.40 of $200 this month</span></div>'
        f'{bar(16, "100%", "6px")}'
        f'<p style="margin: 0; {SMALL}; line-height: 1.4; {MUT}">Ends in 4829 · Plan credit used first if linked. Runs on this key for all its work.</p>'
        f'</section>'
    )
    has_now = (
        f'<section><h3 style="margin: 0 0 7px; {SMALL}; font-weight: 500; {MUT}">Has now</h3>'
        f'<ul style="{UL}"><li style="display: flex; gap: 10px; padding: 9px 0; border-top: 1px solid var(--line)"><span style="display: flex; padding-top: 1px">{p.st("progress")}</span>'
        f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px">'
        f'<a style="line-height: 1.35"><span style="font-weight: 600">{ISS[35][2]}</span><br><span style="{SMALL}; {MUT}; {NUM}">NON-35, for 18 min · <strong>$2.40</strong> this run</span></a>'
        f'{ny.meter(1, 2)}'
        f'{ny.pull(p, 37, "Draft", [("check", "3 of 4 checks passed, 1 is running", "--mut")])}'
        f'</div></li></ul></section>'
    )
    lately = (
        f'<section><h3 style="margin: 0 0 7px; {SMALL}; font-weight: 500; {MUT}">In the last day</h3>'
        f'<ul style="{UL}"><li style="display: flex; gap: 10px; padding: 9px 0; border-top: 1px solid var(--line)"><span style="display: flex; padding-top: 1px">{p.st("done")}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.35"><span style="font-weight: 500">{ISS[29][2]}</span><br><span style="{SMALL}; {MUT}; {NUM}">NON-29, done at 1:52 PM · $1.75</span></div></li></ul></section>'
    )
    x_btn = f'<button aria-label="Close" style="align-self: flex-start; width: 28px; height: 28px; margin: -3px -7px 0 0; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("close", 15)}</button>'
    strip_ = (
        f'<aside aria-label="What Cormo is working on" style="--ko: var(--panel); flex: 0 0 340px; width: 340px; box-sizing: border-box; padding: 16px 16px 18px; overflow: hidden; display: flex; flex-direction: column; gap: 16px">'
        f'<div style="display: flex; align-items: center; gap: 12px">{p.av("Cormo", 40)}<div style="flex: 1; min-width: 0; line-height: 1.35"><h2 style="margin: 0; font-size: 16px; font-weight: 700">Cormo <span style="{SMALL}; font-weight: 400; {MUT}">Claude</span></h2><span style="{SMALL}; {MUT}">Working, heard from 15 sec ago</span></div>{x_btn}</div>'
        f'{key_box}{has_now}{lately}'
        f'<div style="margin-top: auto; padding-top: 12px; border-top: 1px solid var(--line)"><button style="{SEC}; width: 100%; justify-content: center">Change account…</button></div>'
        f'</aside>'
    )
    bar_ = crewhead("crew", f'<button style="{PRIM}">{p.ic("plus", 16)}Add an agent</button>')
    return page("An agent running on an API key", p, sidebar_spend(p, "crew", live=("Cormo", "$2.40")) + main(bar_ + ny.beside(lst, strip_)))

# ------------------------------------------------ 25. RunOnKey (dollars beside the chat)
def key_chat(p, key, items, foot, pill, model_pair, line_="", now=False, writing=False, hint="", text="", bottom=True, off=False, paid=True):
    """A chat pane with the model beside the text box (approved in routing.py) and live API key spend right in the head."""
    kind, name, *_ = ch.CHATS[key]
    head_ = (
        f'<div style="position: relative; flex: none; display: flex; align-items: center; gap: 8px; min-height: 44px; box-sizing: border-box; padding: 6px 8px 6px 14px; border-bottom: 1px solid var(--line); cursor: grab">'
        f'{ch.mark(p, key, 17)}'
        f'<h2 style="flex: 0 1 auto; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 700">{name}</h2>'
        f'{pill}'
        f'<span style="flex: 1"></span>'
        f'{ch.gridtool("fill", "Fill the page")}{ch.tool(p, "more", "More")}{ch.tool(p, "close", "Put away, it stays in the tabs")}'
        f'</div>'
    )
    ring_ = "; box-shadow: inset 0 2px 0 var(--acc)" if now else ""
    tune_btn = rt.modelbutton(p, *model_pair)
    if paid:
        foot = f'{openrouter.formatModelPrice(None)} · {foot}'
    box_ = ch.write_(p, hint or f"Write to {name if kind == 'crew' else model_pair[0]}", foot, writing, text, False, tune_btn, off=off)
    return f'<section aria-label="Chat: {name}" style="--ko: var(--panel); flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; background: var(--panel){ring_}">{head_}{line_}<ol style="flex: 1; min-height: 0; overflow: hidden; list-style: none; margin: 0; padding: 16px 18px 14px; display: flex; flex-direction: column; justify-content: {"flex-end" if bottom else "flex-start"}; gap: 13px">{"".join(items)}</ol>{box_}</section>'

def spend_pill(p, amt, rest, warn=False, href="KeyLimits.dc.html"):
    ic_col = "--stuck" if warn else "--acc"
    amt_col = "; color: var(--stuck)" if warn else ""
    tag = f'href="{href}"' if href else 'role="link" tabindex="0"'
    return f'<a {tag} style="display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 9px; border: 1px solid var(--line); border-radius: 7px; background: var(--well); --ko: var(--well); {SMALL}; white-space: nowrap; {NUM}">{p.ic("key", 14, f"color: var({ic_col})")}<strong style="font-weight: 700{amt_col}">{amt}</strong><span style="{MUT}">{rest}</span></a>'

def RunOnKey():
    """Live run in a chat with dollars in the head, beside a talk-only chat on another key and a free Mac chat."""
    p = Page()
    live_cursor = '<span style="display: inline-block; width: 8px; height: 15px; vertical-align: -2px; border-radius: 1px; background: var(--ink)"></span>'
    m_items = [
        ch.said(p, "you", "Take NON-14 on Anthropic, work. It’s the one that worries me most."),
        ch.said(p, "it", "I have it. First I’ll make two agents ask for the same issue at the same moment, to see it go wrong. Then I’ll mend it."),
        ch.step(p, "docs", "Read the issue and 3 facts of the shared brain", f'<span style="{NUM}">$0.14</span>'),
        ch.step(p, "file", "Wrote a test for two claims at once", f'28 lines · <span style="{NUM}">$0.28</span>'),
        ch.said(p, "it", "Both agents won before my change. I moved the check and save into one transaction so only the first wins."),
        ch.step(p, "file", "Changed claims.rs and store.rs", f'34 lines · <span style="{NUM}">$0.76</span>'),
        ch.step(p, "start", "Ran the tests of the core", f'212 passed · <span style="{NUM}">$0.45</span>'),
        ch.said(p, "you", "How far are you with the 200 claims at once?"),
        ch.said(p, "it", f"Running round 140 of 200 now. Every round so far gave exactly one owner and told the other 199 who had it {live_cursor}"),
    ]
    m_pill = spend_pill(p, "$1.85", "this run · Anthropic, work ($31.40 of $200)")
    m_issue = ch.has(p, 14, "33", "5 of 6 checks passed")
    left_chat = key_chat(
        p, "merino", m_items,
        "Works in Claims and status on Anthropic, work · $6.40 of $10 on NON-14 · Asks before it runs something new.",
        m_pill, ("Opus 5.6", "High"), line_=m_issue, now=True, writing=True,
    )
    s_items = [
        ch.said(p, "you", "Is it better if the first agent wins, or the one that is faster at such work?"),
        ch.said(p, "it", "The first one. It’s the only rule that everybody can check afterwards. “Faster” changes from day to day, so two agents could both believe that they won."),
        ch.said(p, "you", "And if the first one stops answering?"),
        ch.said(p, "it", "Then its claim should run out by itself, and the next one gets it."),
    ]
    s_pill = spend_pill(p, "$0.12", "· $46.20 of $50", warn=True, href="KeyNoLimit.dc.html")
    top_right = key_chat(
        p, "second", s_items,
        "Just talks on OpenAI, work · $0.12 this chat. Can’t open files or run anything.",
        s_pill, ("GPT-6.3-Astra", "Medium"),
    )
    w_items = [
        ch.said(p, "you", "Ten names for a dark green yarn, please. Nothing with “forest”."),
        ch.said(p, "it", "Moss Hour, Wet Slate, Pine Smoke, Bottle Glass, Old Ivy, Fern Shade, Juniper, Deep Kale, Rain Barrel, Cellar Door."),
    ]
    w_pill = f'<span style="display: inline-flex; align-items: center; gap: 5px; {SMALL}; {MUT}; white-space: nowrap">On this Mac · Costs nothing</span>'
    bot_right = key_chat(
        p, "wool", w_items,
        "Stays on this Mac. Just talks, and costs nothing.",
        w_pill, ("Gemma 27B", "Imaginative"), paid=False,
    )
    body = ch.tabs(p, ("merino", "second", "wool"), "merino", states={"merino": "writes", "weld": "asks"}) + ch.panes(left_chat, top_right, bot_right, a=56, b=54)
    return page("A run on a key, with dollars beside the chat", p, sidebar_spend(p, "chats", chats=1, live=("Merino", "$1.85")) + main(body))

# ------------------------------------------------ 26. RunStopped (stopped run on a key, access ended, work folder kept)
def RunStopped():
    """After stopping a run on a key: its access ended at once, what came is kept, estimated interrupted request is shown, with recovery actions."""
    p = Page()
    sum_strip = (
        f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 10px; padding: 10px 13px; border-radius: 8px; background: var(--well); --ko: var(--well); {NUM}">'
        f'<div style="line-height: 1.4"><span style="display: block; {SMALL}; {MUT}">Spent on this run</span>'
        f'<strong style="font-size: 16px">$2.45</strong> <span style="{SMALL}; {MUT}">($2.30 counted · $0.15 estimated)</span></div>'
        f'<div style="line-height: 1.4"><span style="display: block; {SMALL}; {MUT}">Anthropic, work this month</span>'
        f'<strong style="font-size: 16px">$32.00</strong> <span style="{SMALL}; {MUT}">of $200 · New month on January 14</span></div>'
        f'</div>'
    )
    halt_card = (
        f'<li role="status" style="display: flex; gap: 12px; padding: 14px 16px 15px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card)">'
        f'<span style="display: flex; padding-top: 2px; color: var(--ink)">{p.ic("pause", 19)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px"><strong style="font-size: 15px">Run stopped by you</strong><span style="{SMALL}; {MUT}">2:46 PM</span></div>'
        f'<p style="margin: 4px 0 0; font-size: 14px; max-width: 64ch; text-wrap: pretty">This run’s access to Anthropic, work ended right away, so nothing more can spend on it. What Merino wrote above is kept, and the work folder stays untouched.</p>'
        f'{sum_strip}'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px">'
        f'<button style="{PRIM}; height: 32px">Go on on Anthropic, work</button>'
        f'<button style="{SEC}; height: 32px">Go on on my plan</button>'
        f'<a {issue_link(14)} style="{QUIET}; height: 32px">Open NON-14</a>'
        f'</div></div></li>'
    )
    m_items = [
        ch.said(p, "you", "Take NON-14 on Anthropic, work. It’s the one that worries me most."),
        ch.said(p, "it", "I moved the claim check and save into one transaction. All 200 rounds at once gave one owner."),
        ch.step(p, "file", "Changed claims.rs and store.rs", f'34 lines · <span style="{NUM}">$0.76</span>'),
        ch.step(p, "start", "Ran the tests of the core", f'212 passed · <span style="{NUM}">$0.45</span>'),
        ch.said(p, "you", "Check whether two claims in the same millisecond can slip through."),
        ch.said(p, "it", "I checked the second lock path and found one timing gap when two claims arrive in the same millisecond. I’m writing a test to"),
        halt_card,
    ]
    m_pill = spend_pill(p, "$2.45", "this run · Anthropic, work · Stopped")
    left_chat = key_chat(
        p, "merino", m_items,
        "Nothing is spent while stopped. Starting again picks up in the same work folder.",
        m_pill, ("Opus 5.6", "High"), line_=ch.has(p, 14, "33", "Draft"), now=True,
        hint="Write to Merino, or press Go on above",
    )

    def kv(k, v):
        return f'<dt style="{SMALL}; {MUT}">{k}</dt><dd style="margin: 0; {SMALL}; line-height: 1.45">{v}</dd>'
    kept_box = (
        f'<section style="padding: 12px 13px 13px; border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<h3 style="margin: 0 0 8px; {SMALL}; font-weight: 700">Kept on this Mac</h3>'
        f'<dl style="margin: 0; display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 5px 10px">'
        f'{kv("Work folder", f"<span style=\"{MONO}\">non-14</span>")}'
        f'{kv("Branch", f"<span style=\"{MONO}\">non-14-single-claim</span>")}'
        f'{kv("Changed", "2 files (claims.rs, two_at_once.rs)")}'
        f'{kv("Handoff", "Saved on <span style=\"white-space: nowrap\">NON-14</span>")}'
        f'</dl></section>'
    )
    def srow(label, reqs, amt, bold=False, first=False, muted=False):
        col = MUT if muted else ""
        return f'<li style="display: flex; align-items: baseline; gap: 8px; padding: 6px 0{"" if first else "; border-top: 1px solid var(--line)"}; {SMALL}; {NUM}"><span style="flex: 1; {"font-weight: 700" if bold else ""}; {col}">{label}</span><span style="{MUT}; white-space: nowrap">{reqs}</span><span style="width: 52px; text-align: right; {"font-weight: 700" if bold else "font-weight: 600"}; {col}">{amt}</span></li>'
    spend_sec = (
        f'<section><h3 style="margin: 0 0 6px; {SMALL}; font-weight: 700">This run’s spend</h3>'
        f'<ul style="{UL}">'
        f'{srow("Counted from price list", "18 requests", "$2.30", first=True)}'
        f'{srow("Estimated", "1 cut off", "$0.15")}'
        f'{srow("This run", "19 requests", "$2.45", bold=True)}'
        f'{srow("NON-14 total", "of $10 limit", "$7.00", muted=True)}'
        f'</ul></section>'
    )
    right_strip = (
        f'<aside aria-label="Stopped run details" style="--ko: var(--panel); flex: 0 0 328px; width: 328px; box-sizing: border-box; padding: 16px 16px 18px; border-left: 1px solid var(--line); overflow: hidden; display: flex; flex-direction: column; gap: 16px">'
        f'<div style="display: flex; align-items: center; gap: 12px">{p.av("Merino", 38)}<div style="flex: 1; min-width: 0; line-height: 1.35"><h2 style="margin: 0; font-size: 16px; font-weight: 700">Merino <span style="{SMALL}; font-weight: 400; {MUT}">Claude</span></h2><span style="{SMALL}; {MUT}">Stopped at 2:46 PM</span></div></div>'
        f'{kept_box}{spend_sec}'
        f'<section><h3 style="margin: 0 0 6px; {SMALL}; font-weight: 700">Pull request</h3>{ny.pull(p, 33, "Draft", [("check", "5 of 6 checks passed", "--mut")])}</section>'
        f'</aside>'
    )
    body = ch.tabs(p, ("merino",), "merino", states={"weld": "asks"}) + f'<div style="flex: 1; min-height: 0; display: flex">{left_chat}{right_strip}</div>'
    return page("A run on a key, stopped by you", p, sidebar_spend(p, "chats", chats=1, total=13.20, stopped="Merino") + main(body))

# ------------------------------------------------ 27 & 28. UsageDollars (+ Dark, + Small) & UsageDollarsTable
# 30 days ending Friday, December 18, 2026: (counted_cents, estimated_cents).
# Nov 19-30 (12 days): $28.40 ($27.90 counted + $0.50 est).
# Dec 1-18 (this month, 18 days): $90.00 ($87.70 counted + $2.30 est), matching KEYS_DATA.
# Dec 15-18 (4 days): $42.80 (covers Anthropic's $31.40 since its Dec 14 new month + OpenAI & OpenRouter).
# Dec 17-18 (2 days after Dec 16 backup in KeysPaused): $9.40 + $12.60 = $22.00 ($68.00 + $22.00 = $90.00).
DAYS_DOLLARS = [
 (190, 0), (280, 0), (0, 0), (80, 0), (320, 0), (380, 30), (240, 0),
 (180, 0), (310, 20), (0, 0), (410, 0), (400, 0),
 (360, 0), (440, 40), (310, 0), (540, 0), (140, 0), (0, 0), (390, 0),
 (470, 0), (330, 30), (420, 0), (510, 0), (180, 0), (90, 0), (440, 30),
 (1020, 40), (1020, 0), (900, 40), (1210, 50),
]
MONTH_DAYS = DAYS_DOLLARS[12:]  # Dec 1 to Dec 18 (18 days)
MONTH_COUNTED = sum(c for c, _ in MONTH_DAYS)
MONTH_EST = sum(e for _, e in MONTH_DAYS)
EST_CENTS = sum(e for _, e in DAYS_DOLLARS)
COUNTED_CENTS = sum(c for c, _ in DAYS_DOLLARS)
TOTAL_30_CENTS = COUNTED_CENTS + EST_CENTS
assert len(DAYS_DOLLARS) == 30 and len(MONTH_DAYS) == 18
assert MONTH_COUNTED == 8770 and MONTH_EST == 230 and (MONTH_COUNTED + MONTH_EST) == round(TOTAL_MONTH * 100)
assert sum(DAYS_DOLLARS[-1]) == round(TOTAL_TODAY * 100)
assert sum(c + e for c, e in DAYS_DOLLARS[-2:]) == round((TOTAL_MONTH - (19.20 + 41.00 + 7.80)) * 100)  # matches KeysPaused Dec 16
assert COUNTED_CENTS == 11560 and EST_CENTS == 280 and TOTAL_30_CENTS == 11840

# Breakdown by issue (and chats / tests) for the same 30 days, summing to $118.40 ($115.60 counted + $2.80 est).
# NON-14 ($6.40) is highest on Anthropic, work (matching KeyLimits in keys1); Tests ($0.85) matches KeyLimits.
# (issue_no or None, label, agent or None, key_name, counted_cents, est_cents)
DOLLAR_ISSUES = [
 (28, ISS[28][2], "Madder", "OpenAI, work", 2680, 0),
 (21, ISS[21][2], "Weld", "OpenAI, work", 1110, 80),
 (34, ISS[34][2], "Niddy", "OpenRouter", 670, 90),
 (14, ISS[14][2], "Merino", "Anthropic, work", 640, 0),
 (35, ISS[35][2], "Cormo", "Anthropic, work", 580, 0),
 (None, "16 other issues", None, "All 3 keys", 4885, 110),
 (None, "Chats (not on an issue)", None, "All 3 keys", 910, 0),
 (None, "Tests of your own programs", None, "Anthropic, work", 85, 0),
]
assert sum(r[4] for r in DOLLAR_ISSUES) == COUNTED_CENTS and sum(r[5] for r in DOLLAR_ISSUES) == EST_CENTS

def d_day(i, long=False):
    d = DOLLAR_TODAY - datetime.timedelta(len(DAYS_DOLLARS) - 1 - i)
    return f"{d:%A, %B} {d.day}" if long else f"{d:%b} {d.day}"
def d_cents(c): return f"${c / 100:,.2f}"
def usage_keys_head():
    return pagehead("Usage and stats", "keys", [("plans", "AI plans", "Usage.dc.html"), ("keys", "API keys", "UsageDollars.dc.html"), ("work", "Work", "UsageWork.dc.html")])

def dollar_limits(p, small=False):
    """Top section of Usage and stats -> API keys: all-keys limit and each key's spend bar."""
    if small:
        said = f'<strong>{spent_fmt(TOTAL_MONTH)}</strong> this month · {spent_fmt(TOTAL_TODAY)} today. OpenAI, work is at 92%.'
        right = f'<a href="Keys.dc.html" style="{LINK}; {SMALL}">Manage keys</a>'
    else:
        said = f'<strong>{spent_fmt(TOTAL_MONTH)} spent this month</strong> · {spent_fmt(TOTAL_TODAY)} today. OpenAI, work is nearly at its $50 limit.'
        right = f'<span style="{SMALL}; {MUT}">Price list from {PRICE_DAY}. <a href="Keys.dc.html" style="{LINK}">Manage keys</a></span>'
    cols = "134px minmax(0, 1fr) 118px 144px" if small else "180px minmax(0, 1fr) 142px 264px"
    def lrow(i, name, spent_v, lim_v, note, warn=False):
        pct = round(spent_v / lim_v * 100)
        amt = f'<strong style="{WARN if warn else ""}">{spent_fmt(spent_v)}</strong> <span style="{MUT}">of {lim_fmt(lim_v)}</span>'
        return (
            f'<li style="display: grid; grid-template-columns: {cols}; align-items: center; gap: {10 if small else 14}px; min-height: {28 if small else 34}px; padding: {3 if small else 5}px 0{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
            f'<span style="font-size: {13 if small else 14}px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span>'
            f'{bar(pct, "100%", "7px" if small else "8px", warn=warn)}'
            f'<span style="text-align: right; {SMALL if small else ""}; {NUM}; white-space: nowrap">{amt}</span>'
            f'<span style="{SMALL}; {MUT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{note}</span>'
            f'</li>'
        )
    rows = [
        lrow(0, "All keys together", TOTAL_MONTH, ALL_LIMIT, "New month Jan 1" if small else "$60.00 left · New month on January 1"),
        lrow(1, "Anthropic, work", 31.40, 200, "New month Jan 14" if small else "Plan credit first · New month on January 14"),
        lrow(2, "OpenAI, work", 46.20, 50, "92% · Jan 1" if small else "Always real money · New month on January 1", warn=True),
        lrow(3, "OpenRouter", 12.40, 20, "$34.80 left, 4 min" if small else "$34.80 left at OpenRouter, 4 min ago"),
    ]
    return f'<section aria-label="API key limits">{usg.now(p, "key", "--stuck", said, right)}<ul style="{UL}; margin-top: {4 if small else 8}px">{"".join(rows)}</ul></section>'

def dollar_chart(p, h, small=False):
    """30-day vertical bar chart of dollars spent each day."""
    vals = [c + e for c, e in DAYS_DOLLARS]
    most = 1550  # $15.50 ceiling so $12.60 sits cleanly below the caption
    left = 36
    def one(i, v):
        said_ = d_cents(v) if i in (26, 29) else ""
        return usg.bar(v, most, usg.BAR, f"{d_day(i, True)}: {d_cents(v)}", said=said_, last=i == 29)
    at = lambda i, t: f'<span style="position: absolute; left: {(i + .5) / 30 * 100:.2f}%; transform: translateX(-50%); white-space: nowrap">{t}</span>'
    dates_ = f'<div aria-hidden="true" style="position: relative; height: 18px; margin: 6px 0 0 {left}px; {SMALL}; line-height: 18px; {MUT}">{"".join(at(i, d_day(i)) for i in range(1, 27, 7))}{at(28.4, "Today")}</div>'
    return (
        f'<figure style="margin: 0">'
        f'<figcaption style="display: flex; align-items: center; justify-content: space-between; height: {24 if small else 30}px; margin-bottom: {6 if small else 8}px; {SMALL}">'
        f'<span style="font-weight: 600">Spent each day</span>'
        f'<a href="UsageDollarsTable.dc.html" style="{LINK}">Show as a table</a>'
        f'</figcaption>'
        f'<div style="position: relative; height: {h}px">{usg.ticks([(0, "$0"), (500, "$5"), (1000, "$10")], most, left)}'
        f'<div style="position: absolute; inset: 0 0 0 {left}px; display: flex">{"".join(one(i, v) for i, v in enumerate(vals))}</div></div>'
        f'{dates_}</figure>'
    )

def dollar_day_table():
    """The daily numbers of the chart as a table, newest day first."""
    rows = []
    for i in reversed(range(len(DAYS_DOLLARS))):
        c, e = DAYS_DOLLARS[i]
        tot = c + e
        label = f'<span style="white-space: nowrap">{d_day(i, True)}{", today" if i == 29 else ""}</span>'
        est_cell = f'<span style="color: var(--prog); font-weight: 600">{d_cents(e)}</span>' if e else f'<span style="{MUT}">$0.00</span>'
        rows.append((label, d_cents(c), est_cell, f'<strong>{d_cents(tot)}</strong>'))
    tab = usg.table([("Day", "auto", 0), ("Counted", "76px", 1), ("Estimated", "84px", 1), ("Total", "74px", 1)], rows, 26)
    return (
        f'<div>'
        f'<div style="display: flex; align-items: center; justify-content: space-between; height: 30px; margin-bottom: 8px; {SMALL}">'
        f'<span style="font-weight: 600">Spent each day</span>'
        f'<a href="UsageDollars.dc.html" style="{LINK}">Show as a chart</a>'
        f'</div>'
        f'<div tabindex="0" aria-label="Dollars spent each day" style="position: relative; height: 234px; padding-right: 12px; overflow: hidden">{tab}'
        f'<span aria-hidden="true" style="position: absolute; right: 0; top: 26px; width: 5px; height: 62px; border-radius: 3px; background: var(--line)"></span>'
        f'</div></div>'
    )

def dollar_by_issue(p, small=False):
    """Breakdown table of dollars by issue, chats and tests, with counted and estimated told apart."""
    shown = DOLLAR_ISSUES[:3] if small else DOLLAR_ISSUES
    rows = []
    for n, title_, who, key_name, c, e in shown:
        if n is not None:
            href_ = issue_link(n)
            lead = f'<a {href_} style="display: flex; align-items: center; gap: 7px">{p.av(who, 18)}<span style="{MUT}; {SMALL}">NON-{n}</span><span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-weight: 600">{title_}</span></a>'
        else:
            lead = f'<span style="{MUT if title_.startswith("16") else ""}; font-weight: {400 if title_.startswith("16") else 500}">{title_}</span>'
        est_txt = f'<span style="color: var(--prog); font-weight: 600">{d_cents(e)}</span>' if e else f'<span style="{MUT}">$0.00</span>'
        tot_txt = f'<button style="{LINK}; color: var(--ink); {NUM}">{d_cents(c + e)}</button>'
        rows.append((lead, f'<span style="{SMALL}; {MUT}">{key_name}</span>', est_txt, tot_txt))
    heads = [("Issue or work", "auto", 0), ("Key", "110px", 0), (named("Estimated"), "92px", 1), ("Total", "64px", 1)]
    return usg.table(heads, rows, 26)

def UsageDollars(small=False, as_table=False, mode="Light"):
    """Usage and stats -> API keys: limits right now, daily spend chart or table, and breakdown by issue, chats and tests."""
    p = Page()
    ways = rad(p, "Group dollars by", "By issue", "By key", "By issue", "By agent", "Tests", pad=8)
    left_viz = dollar_day_table() if as_table else dollar_chart(p, 114 if small else 210, small)
    if small:
        spent_sec = (
            f'<section aria-label="Dollars spent">'
            f'{usg.head("Dollars spent", "", usg.span(p))}'
            f'<div style="display: flex; flex-direction: column; gap: 10px; margin-top: 8px">'
            f'{left_viz}'
            f'<div><div style="display: flex; justify-content: flex-end; margin-bottom: 5px">{ways}</div>{dollar_by_issue(p, True)}</div>'
            f'</div></section>'
        )
        inner = dollar_limits(p, True) + spent_sec
        screen_ = sidebar_spend(p, "usage", True) + main(usage_keys_head() + f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 10px 18px 0; display: flex; flex-direction: column; gap: 12px">{inner}</div>') + thumb(72, 270)
        return page("Usage and stats: API keys, small window", p, screen_, True, mode=mode)
    both = (
        f'<div style="display: flex; gap: 28px; margin-top: 10px">'
        f'<div style="flex: 1 1 0; min-width: 0">{left_viz}</div>'
        f'<div style="flex: 0 0 624px; min-width: 0"><div style="display: flex; justify-content: flex-end; margin-bottom: 6px">{ways}</div>{dollar_by_issue(p)}</div>'
        f'</div>'
    )
    foot = (
        f'<p style="margin: 10px 0 0; max-width: 78ch; {SMALL}; line-height: 1.5; {MUT}">'
        f'A careful count from each company’s price list, not your bill. Your plans stand on the <a href="Usage.dc.html" style="{LINK}">AI plans</a> tab. Press any number to see the runs behind it.'
        f'</p>'
    )
    spent_sec = (
        f'<section aria-label="Dollars spent">'
        f'{usg.head("Dollars spent", f"In 30 days: {d_cents(TOTAL_30_CENTS)} ({d_cents(COUNTED_CENTS)} counted, {d_cents(EST_CENTS)} estimated)", usg.span(p))}'
        f'{both}{foot}</section>'
    )
    screen_ = sidebar_spend(p, "usage") + main(usage_keys_head() + f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 16px 24px 0; display: flex; flex-direction: column; gap: 20px">{dollar_limits(p)}{spent_sec}</div>')
    label = "Usage and stats: API keys, as a table" if as_table else "Usage and stats: API keys"
    return page(label, p, screen_, mode=mode)

# ------------------------------------------------ Export rows for build.py (second half: keys2)
KY2 = [
 [("KeyWrong", "Adding a key: wrong company or bad key", KeyWrong, False),
  ("KeyReplace", "Replacing an API key", KeyReplace, False),
  ("KeyAway", "Taking an API key away", KeyAway, False),
  ("KeyFull", "A key reached its limit", KeyFull, False),
  ("KeyFullDark", "A key reached its limit, dark", lambda: KeyFull("Dark"), False),
  ("KeysPaused", "API keys paused after a backup", KeysPaused, False)],
 [("IssuePaidBy", "What an issue runs on: plan or API key", IssuePaidBy, False),
  ("IssuePaidByDark", "What an issue runs on, dark", lambda: IssuePaidBy("Dark"), False),
  ("ProjectPaidBy", "API keys for a project", ProjectPaidBy, False),
  ("ProjectPaidBySmall", "API keys for a project, small window", lambda: ProjectPaidBy(True), True),
  ("IssueWentOn", "An issue that went on with an API key", IssueWentOn, False)],
 [("AgentOnKey", "An agent running on an API key", AgentOnKey, False),
  ("RunOnKey", "A run on a key, with dollars beside the chat", RunOnKey, False),
  ("RunStopped", "A run on a key, stopped by you", RunStopped, False)],
 [("UsageDollars", "Usage and stats: API keys", UsageDollars, False),
  ("UsageDollarsTable", "Usage and stats: API keys, as a table", lambda: UsageDollars(as_table=True), False),
  ("UsageDollarsDark", "Usage and stats: API keys, dark", lambda: UsageDollars(mode="Dark"), False),
  ("UsageDollarsSmall", "Usage and stats: API keys, small window", lambda: UsageDollars(True), True)],
]
KY2 = [[(name, title_, told(draw), small) for name, title_, draw, small in row] for row in KY2]
