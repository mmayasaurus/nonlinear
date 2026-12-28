"""OpenRouter, a list of models that one can search, an agent made of a model, and any other service by its address and a key."""
from kit import *
import tools  # its texts for the little i are numbered before the ones of this file
import profiles  # and so are those of the profiles
from accounts import FACES, accountpage, footer, title
from chats import SMALL, UL, purpose
from daily import DOWN, page, seg
from routing import B, INFO, column, info, radios, told
from screens import MUT
from setup import box
from together import find

INFO.update({  # only added at the end, because each one is numbered by its place
 "OpenRouter": "One account for the models of many companies. Some of its models are free, so trying one costs nothing.",
 "A limit at the key": "OpenRouter itself stops this key at that amount, whatever Nonlinear does. You can change it here and on OpenRouter’s page.",
 "In pages": "A page is taken as 700 tokens. The exact price for a million tokens stands in brackets behind it.",
 "Chats only": "This model can’t use tools. So it can chat, help and review, and it can’t work in a project.",
 "The usual forms": "Most services answer in one of three forms: OpenAI’s Chat Completions and Responses, and Anthropic’s Messages. Nonlinear tries each with one very short message and guesses nothing.",
 "Free requests": "OpenRouter counts them for the whole account and begins anew each day. An agent asks many times for one issue.",
})

# ------------------------------------------------ Prices, in words that one can picture
PAGE = 700  # tokens
def cents(c): return "less than 1 cent" if c < .5 else f"{round(c)} cent{'' if round(c) == 1 else 's'}" if c < 99.5 else f"${c / 100:.2f}"
def words(read, write):
    """What a million tokens cost to read and to write, said as pages."""
    return f"About {cents(read * 100 * PAGE / 1e6 * 100)} to read 100 pages, {cents(write * 10 * PAGE / 1e6 * 100)} to write 10."
assert words(.60, 2.40) == "About 4 cents to read 100 pages, 2 cents to write 10.", words(.60, 2.40)
def exact(read, write): return f"(${read:.2f} and ${write:.2f} for a million tokens)"

# name, by whom, how many pages it reads at once, tools, pictures, price to read and to write (None: free), a star, and what else to know
MODELS = [("Opus 5.6", "Anthropic", 1400, True, True, (5, 25), True, "yours"), ("Gemma 27B", "Google", 180, True, False, None, True, ""), ("GPT-6.3-Astra", "OpenAI", 570, True, True, (1.25, 10), False, ""),
          ("Qwen 80B", "Alibaba", 180, True, False, (.60, 2.40), False, ""), ("Qwen 32B", "Alibaba", 45, True, False, (.20, .60), False, "goes"), ("Phi Mini", "Microsoft", 45, False, False, None, False, "")]
FREE_USED, FREE_OF, ALL, ALL_FREE = 19, 50, 312, 28
FREE_ONE = MODELS[1]
def frame(p, body, over=""):
    return sidebar(p, "crew") + main(crewhead("accounts", f'<button style="{SEC}">{p.ic("plus", 16)}Add an account</button>') + body) + over
def models(p):
    chip = lambda t, on=False, n="": f'<button aria-pressed="{"true" if on else "false"}" style="display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 16px; border: 1px solid var({"--acc" if on else "--line"}); background: var({"--soft" if on else "--card"}); --ko: var({"--soft" if on else "--card"}); font-weight: {600 if on else 500}; white-space: nowrap">{t}{f"<span style=\"{SMALL}; {MUT}; font-weight: 400\">{n}</span>" if n else ""}</button>'
    free = f'<button aria-pressed="false" style="display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 13px; border-radius: 16px; border: 1.5px solid var(--acc); background: var(--card); --ko: var(--card); font-weight: 700; color: var(--acc); white-space: nowrap">Free<span style="{SMALL}; font-weight: 500">{ALL_FREE}</span></button>'
    menu = lambda t: f'<button aria-haspopup="listbox" style="display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 10px 0 12px; border-radius: 16px; border: 1px solid var(--line); background: var(--card); --ko: var(--card); font-weight: 500; white-space: nowrap">{t}{DOWN(p, 11)}</button>'
    way = f'<div style="display: flex; align-items: center; gap: 9px; margin-bottom: 14px"><a href="Accounts.dc.html" style="{MUT}">AI accounts</a><span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span><span style="{MUT}">OpenRouter</span><span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span><h2 style="margin: 0; font-size: 17px; font-weight: 700">Models</h2><span style="flex: 1"></span><span style="display: inline-flex; align-items: center; gap: 1px; {SMALL}; {MUT}">{ALL} models, as of today. Prices in pages{info("In pages")}</span></div>'
    bar = f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 14px">{find("Find a model, or type its name", 300)}{free}{chip("Can use tools")}{chip("Can see pictures")}{menu("Any price")}{menu("Any length")}</div>'
    def line(i, name, by, pages, tools_, pics, price, star, more):
        mark = f'<button aria-label="{"Take the star from" if star else "Give a star to"} {name}" aria-pressed="{"true" if star else "false"}" style="flex: none; width: 30px; height: 30px; margin-left: -6px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; color: var({"--prog" if star else "--mut"}); opacity: {1 if star else .55}">{p.ic("star", 17)}</button>'
        can = [f"reads {pages:,} pages at once"] + (["can use tools"] if tools_ else []) + (["can see pictures"] if pics else [])
        first = f'<span style="font-size: 15px; font-weight: 700">{name}</span> <span style="{MUT}">{by}</span><span style="{SMALL}; {MUT}"> · {" · ".join(can)}</span>'
        if price: second = f'{words(*price)} <span style="{MUT}">{exact(*price)}</span>'
        else: second = f'<strong>Free.</strong> <span style="display: inline-flex; align-items: center; gap: 1px">{FREE_USED} of {FREE_OF} free requests used today{info("Free requests") if i == 1 else ""}</span>'
        if more == "yours": second += f'<span style="display: block; {SMALL}; {MUT}">Your issues of this kind cost about 40 cents.</span>'
        if more == "goes": second += f'<span style="display: block; {SMALL}; font-weight: 600; color: var(--prog)">Goes away on January 15</span>'
        if not tools_: second += f'<span style="display: flex; align-items: center; gap: 1px; {SMALL}; {MUT}">Chats only{info("Chats only")}</span>'
        make = f'<a {"href=\"ModelToAgent.dc.html\"" if name == FREE_ONE[0] else "role=\"link\" tabindex=\"0\""} aria-label="Make an agent of {name}" style="{SEC}; flex: none">Make an agent of it</a>'
        return f'<li style="display: flex; align-items: center; gap: 12px; padding: 11px 14px 12px 16px; {"border-top: 1px solid var(--line)" if i else ""}">{mark}<span style="flex: 1; min-width: 0; line-height: 1.45"><span style="display: block">{first}</span><span style="display: block">{second}</span></span>{make}</li>'
    lst = f'<ul aria-label="Models" style="{UL}; border: 1px solid var(--line); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{"".join(line(i, *m) for i, m in enumerate(MODELS))}</ul>'
    return column(way + bar + lst, wide=900, pad=20)
def ModelList(mode="Light"):
    """All models of an account in one list. "Free" is one press away. A price is said in pages, and exactly behind it."""
    p = Page()
    return page("A list of models", p, frame(p, models(p)), mode=mode)

# ------------------------------------------------ Signing in
def AddOpenRouter():
    """Its own page opens in the browser, and the key comes back by itself. What the key may spend stands in sight, and so does that it never ends by itself."""
    p = Page()
    how = f'<div role="radiogroup" aria-label="How" style="display: flex; flex-direction: column; gap: 8px">{purpose(True, "Sign in with OpenRouter", "Its page opens in your browser, and the key comes back by itself.")}{purpose(False, "Paste a key", "Into this window, never into a page.")}</div>'
    row = lambda t, about, inner: f'<div style="display: flex; align-items: center; gap: 12px"><span style="flex: 1; min-width: 0; display: inline-flex; align-items: center; gap: 1px; {B}">{t}{info(about) if about else ""}</span>{inner}</div>'
    spend = row("What it may spend", "A limit at the key", radios(p, "What this key may spend", "$5 a month", "$5 a month", "$20 a month", "… a month", "No limit"))
    ends = row("The key ends", "", radios(p, "The key ends", "Never", "Never", "On a day…"))
    body = f'<div style="padding: 15px 20px 19px; display: flex; flex-direction: column; gap: 15px">{how}{spend}{ends}</div>'
    d = dialog("Add OpenRouter", 600, title(f'<span style="display: inline-flex; align-items: center; gap: 2px">Add OpenRouter{info("OpenRouter")}</span>') + body + footer("You can take it away again at any time.", "Cancel", f'<button style="{PRIM}">Sign in with OpenRouter…</button>'))
    return page("Adding OpenRouter", p, accountpage(p) + veil(d, 150))

# ------------------------------------------------ An agent made of a model
def ModelToAgent():
    """The form that adds an agent, with the model filled in. At a free model one sentence says what its 50 requests are worth."""
    p = Page()
    name_ = FREE_ONE[0]
    faces = "".join(f'<button aria-label="{n}" aria-pressed="{"true" if n == FACES[0] else "false"}" style="padding: 3px; border: 2px solid {"var(--acc)" if n == FACES[0] else "transparent"}; border-radius: 16px; background: none; display: flex">{p.av(n, 46)}</button>' for n in FACES)
    lab = lambda t: f'<span style="display: block; margin-bottom: 6px; font-weight: 600">{t}</span>'
    held = lambda t, sub: f'<div style="display: flex; align-items: center; gap: 9px; box-sizing: border-box; min-height: 40px; padding: 5px 13px; border: 1px solid var(--line); border-radius: 8px; background: var(--well); --ko: var(--well); font-size: 15px">{p.ic("cloud", 17, MUT)}<span style="flex: 1; min-width: 0">{t} <span style="{SMALL}; {MUT}">{sub}</span></span></div>'
    pays = f'<button aria-haspopup="listbox" style="display: flex; align-items: center; gap: 9px; width: 100%; box-sizing: border-box; height: 40px; padding: 0 13px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); font-size: 15px"><span style="flex: 1; text-align: left">OpenRouter <span style="{SMALL}; {MUT}">costs nothing here</span></span>{DOWN(p, 15)}</button>'
    free = f'<p style="margin: 7px 0 0; {SMALL}; line-height: 1.45">An agent asks many times for one issue, so {FREE_OF} free requests can be gone after one or two.</p>'
    hard = f'<div style="display: flex; align-items: center; justify-content: space-between">{lab("How hard it thinks").replace("margin-bottom: 6px; ", "")}{seg(p, "Medium", "Low", "Medium", "High")}</div>'
    body = f'<div style="padding: 18px 20px 22px; display: flex; flex-direction: column; gap: 18px"><div>{lab("Face")}<div style="display: flex; justify-content: space-between; margin: 0 -5px">{faces}</div></div><div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px">{box("name", "Name", "Cormo", typing=True)}<div>{lab("Model")}{held(name_, "free, at OpenRouter")}</div></div><div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px">{box("good", "Good at", "Small chores and questions")}<div>{lab("Which key pays")}{pays}</div></div><div>{hard}{free}</div></div>'
    d = dialog(f"Make an agent of {name_}", 600, title(f"Make an agent of {name_}") + body + footer("You can change all of this later.", "Cancel", f'<button style="{PRIM}">Add Cormo</button>'))
    return page("An agent made of a model", p, frame(p, models(p), veil(d, 130)))

# ------------------------------------------------ Any other service
def AddAnother():
    """An address and a key, for whatever speaks one of the usual forms. What was found is said, and nothing is guessed."""
    p = Page()
    key = f'<div><span style="display: block; margin-bottom: 6px; font-weight: 600">Its key</span><div role="textbox" aria-label="The key of this service" style="display: flex; align-items: center; gap: 9px; box-sizing: border-box; height: 40px; padding: 0 13px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card); font-size: 15px">{p.st("done", 17)}<span>Pasted. It is in the Mac’s Keychain now.</span></div></div>'
    got = lambda ok, t, said: f'<li style="display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 0 14px; border-top: 1px solid var(--line)">{p.st("done", 17) if ok else p.ic("close", 15, MUT)}<span style="flex: 1; min-width: 0; {B if ok else MUT}">{t}</span><span style="{SMALL}; {MUT}">{said}</span></li>'
    found = f'<div><span style="display: flex; align-items: center; gap: 1px; margin-bottom: 6px; font-weight: 600">What was found{info("The usual forms")}</span><ul aria-label="What was found" style="{UL}; border: 1px solid var(--line); border-radius: 9px; overflow: hidden"><li style="display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 0 14px; background: var(--well); --ko: var(--well)"><span style="flex: 1; {B}">14 models</span><button style="border: 0; padding: 0; background: none; {SMALL}; font-weight: 600; color: var(--acc)">Try it again</button></li>{got(True, "Chat Completions", "answered")}{got(False, "Responses", "no answer")}{got(False, "Messages", "no answer")}</ul><p style="margin: 7px 2px 0; {SMALL}; line-height: 1.45">Enough for chats. An agent that works in a project needs Responses or Messages.</p></div>'
    small = lambda name, label, v: f'<div style="flex: 1">{box(name, label, v)}</div>'
    price = f'<div><div style="display: flex; align-items: flex-end; gap: 12px">{small("in", "A million tokens to read", "$0.40")}{small("out", "And to write", "$1.60")}<button aria-pressed="false" style="{SEC}; height: 40px">I don’t know</button></div></div>'
    body = f'<div style="padding: 15px 20px 19px; display: flex; flex-direction: column; gap: 15px">{box("address", "Its address", "https://models.example.com/v1")}{key}{found}{price}</div>'
    d = dialog("Add another service", 580, title("Add another service", "Any service that speaks like OpenAI’s, by its address and a key.") + body + footer("Trying it sent one very short message in each form.", "Cancel", f'<button style="{PRIM}">Add this service</button>'))
    return page("Adding any other service", p, accountpage(p) + veil(d, 60))

# name: (title on the canvas, how it is drawn, small)
OR = [[("AddOpenRouter", "Adding OpenRouter", AddOpenRouter, False), ("ModelList", "A list of models", ModelList, False), ("ModelListDark", "A list of models, dark", lambda: ModelList("Dark"), False),
       ("ModelToAgent", "An agent made of a model", ModelToAgent, False), ("AddAnother", "Adding any other service", AddAnother, False)]]
OR = [[(name, title_, told(draw), small) for name, title_, draw, small in row] for row in OR]
