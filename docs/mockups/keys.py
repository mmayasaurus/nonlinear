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
 ("Anthropic, work", "Anthropic", "4829", 31.40, 200, 6.20, "14 January", "Plan credit used first if linked", ""),
 ("OpenAI, work", "OpenAI", "9351", 46.20, 50, 2.30, "1 January", "Always real money", ""),
 ("OpenRouter", "OpenRouter", "7104", 12.40, 20, 4.10, "1 January", "Prepaid credit", "$34.80 left at OpenRouter, 4 min ago"),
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
    lim_row = f'<div><div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px"><span style="flex: 1; min-width: 120px; {B}">Monthly limit</span>{rad(p, "Monthly limit", "$200", "$20", "$100", "$200", "Other…", "No limit", pad=7 if small else 9)}</div><p style="margin: {4 if small else 6}px 0 0; {SMALL}; {MUT}">Proposed from your Claude Ultra credit. You can change this or pick “No limit” at any time.</p></div>'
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
    state_col = f'<div style="flex: none; padding-left: 24px; border-left: 1px solid var(--line)"><span style="display: block; {SMALL}; {MUT}">Monthly limit</span><span style="display: block; margin-top: 2px; font-size: 17px; font-weight: 700">{limit_val}</span><span style="display: block; {SMALL}; {MUT}">New month on 1 January</span></div>'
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
     limit_row(p, "Month", "$31.40 of $200 · New month on 14 January", "$200", ("$50", "$100", "$200", "Other…", "No limit"), True, small),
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
    counted = f'<section style="padding: 13px 16px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); display: flex; align-items: center; gap: 14px"><span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: inline-flex; align-items: center; gap: 1px; font-size: 15px; {B}">Counted in Codex and Claude Code{info("Meta’s terms")}</span><span style="display: block; {SMALL}; {MUT}">$0.00 of $20 this month · New month on 1 January</span></span><a href="KeyLimits.dc.html" style="{SEC}">Limits…</a></section>'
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
    top_sum = f'<div style="padding: 16px 20px 15px; border-bottom: 1px solid var(--line)"><span style="display: block; {SMALL}; {MUT}">This month (since December 1) · New month on 1 January</span><div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin-top: 4px"><span style="font-size: 24px; font-weight: 700; {NUM}">$18.40 counted</span><span style="font-size: 16px; font-weight: 600; color: var(--prog)">and 14 requests whose cost nobody told</span></div><div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 10px">{bar(37, "200px")}<span style="{SMALL}; {MUT}; {NUM}">$18.40 counted of $50 limit (+ 14 uncounted) · $3.10 today</span></div></div>'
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
<span style="margin-left: auto; {SMALL}; {MUT}">New month on 1 January</span>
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
