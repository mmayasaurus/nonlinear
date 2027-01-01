"""Your own models, first half (set own1):
the page Your own models (On this Mac and On your other computers), empty state,
choosing an engine on this Mac, where LM Studio’s models run, adding a computer,
what a computer’s address brings in six states, the Mac’s own confirmation window in five forms,
before the Mac asks for the home network, models found on a computer,
trouble on another computer, and what needs care on this Mac."""
from kit import *
import tools  # its texts for the little i are numbered before the ones of this file
import profiles  # and so are those of the profiles
import openrouter  # and of OpenRouter
import places  # and of Places
import finding  # and of Finding
import practice  # and of Practice
import keys  # and of API keys
import companies  # and of more AI companies
import gets_there  # and of Where it runs
import careful  # and of Careful first choices
from accounts import MONO, QUIET, footer, title
from accounts_more import LINK, thumb
from careful import crumb_bar
from chats import SMALL, UL, purpose, ring
from companies import close_btn, extlink
from company import choose
from daily import CARET, page, switch
from gets_there import pill
from keys import NUM, rad
from needs_you import TICKS, desktop, realtick
from routing import B, INFO, card, column, fold, info, intro, named, told
from screens import MUT
from setup import box

OWN_INFO = {
 "Shut in": "No internet, a fresh key at each start, and only a private connection on this Mac. Turning any switch on changes that after a small Mac window asks.",
 "Everything on this Mac": "Turns off the limits around this program, so it can read any file you can, use the internet and reach other programs on this Mac.",
 "The helper": "One of your own models that agents on your accounts can ask for small, closed tasks. It gets no files, commands or internet of its own.",
 "Fingerprint": "A short code made from the computer’s certificate. Compare it with what that computer prints so nobody can step in between.",
}
assert all(len(t) <= 240 for t in OWN_INFO.values()), [k for k, t in OWN_INFO.items() if len(t) > 240]

def _own_told(draw):
    def run():
        INFO.update(OWN_INFO)
        return draw()
    return told(run)

# ------------------------------------------------ Shared frame and pieces
# Today is in the middle of December (December 18, 2026). All dates match that calendar.
OWN_TABS = [
 ("crew", "Crew", "CrewWork.dc.html"),
 ("accounts", "AI accounts", "Accounts.dc.html"),
 ("own", "Your own models", "OwnModels.dc.html"),
 ("hooks", "Hooks", "Hooks.dc.html"),
]
GPU_ADDR = "https://gpu-box.example"
GPU_SELF = "https://gpu-box.example:8443"
ATTIC_ADDR = "http://10.0.0.14:8000"
PUBLIC_HTTP = "http://192.0.2.45:8000"
CLOUD_META = "http://169.254.169.254"
FINGERPRINT_A = "4a:9f:12:c8:7e:03:b1:54:81:d6:8e:2f"
FINGERPRINT_B = "9c:31:0e:7b:24:6a:f0:19:5d:08:c4:e1"
TUNNEL_ATTIC = "ssh -N -L 8000:127.0.0.1:8000 you@attic.example"

def ownhead(right="", small=False):
    """Crew and accounts header with Your own models right beside AI accounts."""
    head = pagehead("Crew and accounts", "own", OWN_TABS, right)
    if small:
        head = (
            head.replace("gap: 18px; min-height: 56px; box-sizing: border-box; padding: 12px 18px",
                         "gap: 10px; min-height: 50px; box-sizing: border-box; padding: 9px 14px")
                .replace("padding: 0 11px", "padding: 0 8px; white-space: nowrap")
        )
    return head

def ownframe(p, body, small=False, right="", over=""):
    return sidebar(p, "crew", small, chats=0) + main(ownhead(right, small) + body) + over

def more_btn(p, label):
    return f'<button aria-label="More about {label}" aria-haspopup="menu" style="flex: none; width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 7px; background: none; {MUT}">{p.ic("more", 18)}</button>'

def sec_head(name, sub="", right="", top=0, small=False):
    sub_h = f'<span style="{SMALL}; {MUT}; {NUM}; white-space: nowrap">{sub}</span>' if sub else ""
    return (
        f'<div style="display: flex; align-items: center; gap: 10px; min-height: {28 if small else 32}px; margin: {top}px 0 {5 if small else 7}px">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700; white-space: nowrap">{name}</h2>'
        f'{sub_h}<span style="flex: 1"></span>{right}</div>'
    )

def shut_in_row(small=False):
    """The four Shut in switches, always in sight at models Nonlinear starts on this Mac."""
    def sw(label, tip=""):
        s = (
            switch(False, label)
            .replace("height: 32px; padding: 0 6px", f"height: {22 if small else 24}px; padding: 0; {SMALL}")
            .replace("gap: 8px", "gap: 4px" if small else "gap: 6px")
        )
        return f'<span style="display: inline-flex; align-items: center; gap: 1px">{s}{info(tip)}</span>' if tip else s
    switches = (
        sw("Internet")
        + sw("Own tools")
        + sw("Port for other programs")
        + sw("Everything on this Mac", "Everything on this Mac")
    )
    return (
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: {"2px 6px" if small else "4px 11px"}; '
        f'margin-top: {4 if small else 5}px; padding-top: {4 if small else 5}px; border-top: 1px solid var(--line)">'
        f'<span style="display: inline-flex; align-items: center; gap: 1px; {SMALL}; {B}; white-space: nowrap">Shut in{info("Shut in")}</span>'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">Allow:</span>'
        f'{switches}</div>'
    )

def modal_head(p, trail, heading, sub="", small=False):
    """Dialog header with breadcrumb trail, title, optional subtitle and close button."""
    pad = "14px 14px 0 18px" if small else "17px 14px 0 20px"
    chev = f'<span style="display: flex">{p.ic("chevron", 11)}</span>'
    bits = []
    for i, (label, href) in enumerate(trail):
        if i == len(trail) - 1:
            bits.append(f'<span style="font-weight: 600; color: var(--ink)">{label}</span>')
        elif href:
            bits.append(f'<a href="{href}" style="{MUT}">{label}</a>')
        else:
            bits.append(f'<span>{label}</span>')
    crumb = f'<p style="margin: 0 0 3px; display: flex; align-items: center; gap: 6px; {SMALL}; {MUT}">{chev.join(bits)}</p>' if trail else ""
    sub_h = f'<p style="margin: 4px 0 0; line-height: 1.48; {MUT}; text-wrap: pretty">{sub}</p>' if sub else ""
    return f'<div style="padding: {pad}; display: flex; align-items: flex-start; gap: 12px"><div style="flex: 1; min-width: 0">{crumb}<h2 style="margin: 0; font-size: {18 if small else 19}px; line-height: 1.25; font-weight: 700">{heading}</h2>{sub_h}</div>{close_btn(p)}</div>'

def code_line(cmd, right=""):
    return (
        f'<div style="display: flex; align-items: center; gap: 8px; padding: 6px 10px; border: 1px solid var(--line); '
        f'border-radius: 7px; background: var(--well); --ko: var(--well)">'
        f'<code style="flex: 1; min-width: 0; {MONO}; line-height: 1.4; overflow-wrap: anywhere">{cmd}</code>{right}</div>'
    )

# ------------------------------------------------ 1. OwnModels (+ Dark, + Small)
def own_models_body(p, small=False):
    """The page Your own models: On this Mac and On your other computers, each with its own More options."""
    dot = f'<span aria-hidden="true" style="{MUT}">·</span>'
    pad_row = "7px 12px 8px 14px" if small else "8px 14px 9px 16px"

    def mac_model_row(name, engine, state_html, meta, action_label, shut=True, helper=False, running=False, note="", first=False):
        ic = p.ic("mac", 19, "color: var(--acc)" if running else MUT)
        badge = f'<span style="display: inline-flex; align-items: center; gap: 1px">{pill("Helper", "acc", "height: 20px; padding: 0 8px; background: var(--soft); --ko: var(--soft)")}{info("The helper")}</span>' if helper else ""
        note_h = f'<p style="margin: 3px 0 0; {SMALL}; {MUT}">{note}</p>' if note else ""
        shut_h = shut_in_row(small) if shut else ""
        btn = f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">{action_label}</button>'
        return (
            f'<li style="padding: {pad_row}{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<div style="display: flex; align-items: flex-start; gap: 12px">'
            f'<span style="display: flex; padding-top: 2px">{ic}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px">'
            f'<span style="font-size: 15px; font-weight: 700">{name}</span>'
            f'<span style="{SMALL}; {MUT}">{engine}</span>{badge}</div>'
            f'<div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 7px; {SMALL}">{state_html} {dot} <span style="{MUT}">{meta}</span></div>'
            f'{note_h}'
            f'</div>'
            f'<div style="flex: none; display: flex; align-items: center; gap: 4px">{btn}{more_btn(p, name)}</div>'
            f'</div>'
            f'{f"<div style=\"margin-left: 31px\">{shut_h}</div>" if shut_h else ""}'
            f'</li>'
        )

    mac_rows = [
        mac_model_row(
            "Gemma 27B", "Splash",
            '<strong>Running, for 1 chat</strong>',
            "16 GB in memory · Stays on this Mac.",
            "Stop", shut=True, helper=True, running=True, first=True,
        ),
        mac_model_row(
            "Mistral 24B", "llama.cpp",
            f'<span style="{MUT}">Not running</span>',
            "Stays on this Mac.",
            "Start", shut=True,
            note="How much memory it takes isn’t known. The file has 14 GB.",
        ),
        mac_model_row(
            "Qwen 32B", "Ollama",
            '<strong>Loaded in Ollama</strong>',
            "20 GB in memory · Runs on this Mac, in Ollama.",
            "Unload…", shut=False,
            note="Ollama runs already. Nonlinear can’t shut it in.",
        ),
        f'<li style="display: flex; align-items: center; gap: 10px; padding: {"7px 14px" if small else "8px 16px"}; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="flex: 1; min-width: 0; {MUT}">2 models that run in Ollama’s cloud aren’t shown.</span>'
        f'<button style="{LINK}; {SMALL}">Show them…</button></li>',
        f'<li style="border-top: 1px solid var(--line)">'
        f'{fold(p, "More options", 5, "Models at once, helper limits, extra options. You don’t need these." if small else "Models at once (1), memory warnings for agents, helper limits, chat programs, extra options. You don’t need these.", pad=14 if small else 16).replace("min-height: 43px", "min-height: 36px" if small else "min-height: 38px")}</li>',
    ]

    mac_sec = (
        sec_head("On this Mac", "64 GB memory · 18 GB free now", f'<a href="EngineAdd.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">{p.ic("plus", 14)}Add a model</a>', top=0, small=small)
        + card(mac_rows, "Models on this Mac")
    )

    def computer_block(name, addr, engine_note, where_line, models, first=False):
        head = (
            f'<div style="display: flex; align-items: flex-start; gap: 11px; padding: {"7px 12px 6px 14px" if small else "8px 14px 7px 16px"}; background: var(--well); --ko: var(--well)">'
            f'<span style="display: flex; padding-top: 2px">{p.st("done", 17)}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px">'
            f'<span style="font-size: 15px; font-weight: 700">{name}</span>'
            f'<span style="{MONO}; {MUT}">{addr}</span>'
            f'<span style="{SMALL}; {MUT}">{dot} {engine_note}</span></div>'
            f'<span style="display: block; {SMALL}; color: var(--ink)">{where_line}</span>'
            f'</div>{more_btn(p, name)}</div>'
        )
        m_items = "".join(
            f'<li style="display: flex; align-items: center; gap: 12px; padding: {"5px 14px 5px 42px" if small else "6px 16px 6px 44px"}; border-top: 1px solid var(--line); line-height: 1.35">'
            f'<span style="flex: 1; min-width: 0"><span style="{B}">{mname}</span> '
            f'<span style="{SMALL}; {MUT}">{dot} {can}</span></span>'
            f'<span style="flex: none; {SMALL}; {MUT}; {NUM}; white-space: nowrap">{ctx}</span></li>'
            for mname, can, ctx in models
        )
        return f'<li style="{"" if first else "border-top: 1px solid var(--line)"}">{head}<ul aria-label="Models on {name}" style="{UL}">{m_items}</ul></li>'

    agents_add = (
        f'<li style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: {"8px 14px" if small else "9px 16px"}; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; min-width: 220px; line-height: 1.38">'
        f'<span style="display: block; {B}">Agents may add addresses</span>'
        f'<span style="display: block; {SMALL}; {MUT}">A text that misleads an agent can then send your words anywhere.</span></span>'
        f'{rad(p, "Agents may add addresses", "No", "No", "Ask me each time", "Yes", pad=8)}</li>'
    )

    other_rows = [
        computer_block(
            "gpu-box", GPU_ADDR, "Answers · vLLM · No cost per request",
            "Runs on gpu-box. What you write goes there.",
            [
                ("Qwen 80B", "Chat, helper, crew (Codex)", "128,000 tokens · Memory not known"),
                ("Llama 70B", "Chat, helper, crew (Codex)", "64,000 tokens · Memory not known"),
            ],
            first=True,
        ),
        computer_block(
            "attic", ATTIC_ADDR, "Answers · llama-server · Unsealed in home network",
            "Runs on attic. What you write goes there.",
            [
                ("Mistral 24B", "Chat, helper", "32,000 tokens · Memory not known"),
            ],
        ),
        agents_add,
        f'<li style="border-top: 1px solid var(--line)">'
        f'{fold(p, "More options", 1, "How many requests each computer takes at once (4). You don’t need this.", pad=14 if small else 16).replace("min-height: 43px", "min-height: 36px" if small else "min-height: 38px")}</li>',
    ]

    other_sec = (
        sec_head("On your other computers", "", f'<a href="ComputerAdd.dc.html" style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">{p.ic("plus", 14)}Add a computer</a>', top=9 if small else 14, small=small)
        + card(other_rows, "Models on your other computers")
    )

    lead = f'<p style="margin: 0 0 {6 if small else 10}px; font-size: {13 if small else 14}px; line-height: 1.45; {MUT}; max-width: 76ch">Models that don’t belong to an AI account. You choose what runs them and where.</p>'
    return column(lead + mac_sec + other_sec, small, wide=688 if small else 880, pad=8 if small else 14)

def OwnModels(small=False, mode="Light"):
    p = Page()
    body = ownframe(p, own_models_body(p, small), small) + (thumb(66, 300) if small else "")
    return page("Your own models", p, body, small, mode=mode)

# ------------------------------------------------ 2. OwnModelsEmpty
def OwnModelsEmpty():
    """Nothing there yet: On this Mac with the four programs, and On another computer with Add a computer."""
    p = Page()
    engines = [
        ("Splash", "Nonlinear starts and stops it, shut in with no internet.", "Needs an Apple M3 chip and macOS 26.4.", "Open Splash’s page"),
        ("llama.cpp", "Nonlinear starts and stops llama-server, shut in with no internet.", "Needs a Mac with Apple silicon and a model file you download yourself.", "Open llama.cpp’s page"),
        ("Ollama", "Runs on its own in the background with its own list of models.", "Keep it open while you use it. Nonlinear can’t shut it in.", "Open Ollama’s page"),
        ("LM Studio", "Desktop app with its own server and link to your other computers.", "Turn on its local server to use it here. Nonlinear can’t shut it in.", "Open LM Studio’s page"),
    ]
    def eng_row(i, name, does, needs, link_label):
        return (
            f'<li style="display: flex; align-items: center; gap: 14px; padding: 12px 16px 13px{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
            f'<span style="display: flex; align-self: flex-start; padding-top: 2px; {MUT}">{p.ic("mac", 19)}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
            f'<div style="font-size: 15px; font-weight: 700">{name}</div>'
            f'<p style="margin: 2px 0 0; text-wrap: pretty">{does}</p>'
            f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">{needs}</p>'
            f'</div>'
            f'<span style="flex: none">{extlink(p, link_label)}</span></li>'
        )
    mac_foot = (
        f'<li style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 10px 16px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<span style="flex: 1; min-width: 240px; {SMALL}; {MUT}">Already have one of these, or another program running on this Mac?</span>'
        f'<button style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Look again</button>'
        f'<a href="EngineAdd.dc.html" style="{SEC}; height: 30px; padding: 0 11px; {SMALL}">Add another on this Mac…</a></li>'
    )
    mac_sec = (
        sec_head("On this Mac", "None of these four were found here")
        + card([eng_row(i, *e) for i, e in enumerate(engines)] + [mac_foot], "Programs for this Mac")
    )

    remote_card = (
        f'<section aria-label="On another computer" style="--ko: var(--card); display: flex; align-items: center; gap: 16px; padding: 18px 20px; '
        f'border: 1.5px solid var(--acc); border-radius: 10px; background: var(--card)">'
        f'<span style="display: flex; align-self: flex-start; padding-top: 2px; color: var(--acc)">{p.ic("link", 24)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<h3 style="margin: 0; font-size: 16px; font-weight: 700">Connect another computer of yours</h3>'
        f'<p style="margin: 4px 0 0; max-width: 66ch; text-wrap: pretty">Use vLLM, SGLang, llama-server, Splash, Ollama or LM Studio running on a home machine or a rented server.</p>'
        f'</div>'
        f'<a href="ComputerAdd.dc.html" style="{PRIM}; flex: none; height: 34px; padding: 0 15px">Add a computer…</a>'
        f'</section>'
    )
    other_sec = sec_head("On another computer", "", top=22) + remote_card

    lead = f'<p style="margin: 0 0 18px; font-size: 15px; line-height: 1.5; max-width: 72ch; text-wrap: pretty">Run your own models on this Mac or on another computer of yours. Nonlinear comes with no program that runs models and downloads no chat model.</p>'
    foot = f'<p style="margin: 14px 2px 0; {SMALL}; line-height: 1.5; {MUT}">Nonlinear never rents, starts or stops a computer. Nothing is sent or downloaded until you add a model or computer and say yes.</p>'
    return page("Your own models: nothing there yet", p, ownframe(p, column(lead + mac_sec + other_sec + foot, wide=860, pad=22)))

# ------------------------------------------------ 3. EngineAdd
def EngineAdd():
    """What shall run it?, on this Mac: found ones, not-there link, and Another one on this Mac with a field."""
    p = Page()
    def found_row(on, name, ver, does, right, first=False):
        bg = "background: var(--soft); --ko: var(--soft)" if on else "background: var(--card); --ko: var(--card)"
        return (
            f'<div role="radio" aria-checked="{"true" if on else "false"}" tabindex="{0 if on else -1}" '
            f'style="display: flex; align-items: flex-start; gap: 11px; padding: 10px 14px 11px; {bg}{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'{ring(on)}'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<span style="font-size: 15px; font-weight: 700">{name}</span> <span style="{SMALL}; {MUT}">{ver}</span>'
            f'<span style="display: block; {SMALL}; {"" if on else MUT}">{does}</span>'
            f'</div>'
            f'<span style="flex: none; {SMALL}; {MUT}; white-space: nowrap; padding-top: 2px">{right}</span></div>'
        )

    found_box = (
        f'<div><span style="display: block; margin-bottom: 6px; {SMALL}; font-weight: 600; {MUT}">Found on this Mac</span>'
        f'<div style="border: 1px solid var(--line); border-radius: 9px; overflow: hidden">'
        f'{found_row(True, "Splash", "1.9.2", "Nonlinear starts and stops it, shut in with no internet.", "2 models", True)}'
        f'{found_row(False, "llama.cpp", "llama-server", "Nonlinear starts and stops it from a model file you pick, shut in.", "Ready")}'
        f'{found_row(False, "Ollama", "0.6.4", "Running already. Uses its own model list, and Nonlinear can’t shut it in.", "Running · 3 models")}'
        f'</div></div>'
    )

    missing_box = (
        f'<div><span style="display: block; margin-bottom: 6px; {SMALL}; font-weight: 600; {MUT}">Not on this Mac</span>'
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 10px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<span style="{B}">LM Studio</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Desktop app with its own server and link to your other computers.</span>'
        f'</div>{extlink(p, "Open LM Studio’s page")}</div>'
        f'<p style="margin: 6px 2px 0; {SMALL}; {MUT}">Already installed somewhere else? <button style="{LINK}; {SMALL}; margin-left: 4px">Choose its file…</button></p></div>'
    )

    another_field = (
        f'<div style="margin-top: 9px">'
        f'<div role="textbox" aria-label="Address or socket file on this Mac" style="box-sizing: border-box; height: 36px; padding: 7px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card); {MONO}; {MUT}; line-height: 20px">http://127.0.0.1:8080 or /tmp/engine.sock</div>'
        f'<p style="margin: 5px 0 0; {SMALL}; {MUT}">Runs already at a local address or socket file on this Mac. Nonlinear can’t shut it in.</p></div>'
    )
    another_box = (
        f'<div><span style="display: block; margin-bottom: 6px; {SMALL}; font-weight: 600; {MUT}">Or</span>'
        f'<div style="padding: 10px 14px 12px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">'
        f'<div role="radio" aria-checked="false" tabindex="-1" style="display: flex; align-items: flex-start; gap: 11px">'
        f'{ring(False)}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.4"><span style="font-size: 15px; font-weight: 700">Another one on this Mac…</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Any program running here that speaks Chat Completions, Responses or Messages.</span></span>'
        f'</div><div style="margin-left: 28px">{another_field}</div></div></div>'
    )

    body = f'<div role="radiogroup" aria-label="What shall run it?" style="padding: 14px 20px 18px; display: flex; flex-direction: column; gap: 14px">{found_box}{missing_box}{another_box}</div>'
    d = dialog(
        "What shall run it?", 640,
        modal_head(p, [("Your own models", "OwnModels.dc.html"), ("On this Mac", "")], "What shall run it?", "Pick a program on this Mac. Nonlinear downloads nothing.")
        + body
        + footer("Nothing is copied, moved or downloaded.", "Cancel", f'<button style="{PRIM}">Continue with Splash</button>'),
    )
    return page("Adding a model on this Mac: what shall run it?", p, ownframe(p, own_models_body(p), over=veil(d, 102)))

# ------------------------------------------------ 4. LmStudioWhere
def LmStudioWhere():
    """When LM Studio is added: Where do its models run?, with the sentence that the page will say then."""
    p = Page()
    choices = choose(
        "Where do LM Studio’s models run?",
        purpose(True, "Only on this Mac", "Memory warnings hold up new starts here so your builds keep enough room."),
        purpose(False, "Also on my other computers", "Models still chat, help and join the crew. Memory warnings are shown, and hold nobody up."),
        purpose(False, "I don’t know", "Leave it open for now. You can change this at any time."),
    )
    preview = (
        f'<div role="note" style="padding: 12px 15px 13px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); line-height: 1.48">'
        f'<span style="display: block; {SMALL}; font-weight: 600; {MUT}">What the page will say under chats and at agents</span>'
        f'<p style="margin: 5px 0 0; display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 700">{p.ic("mac", 17, "color: var(--acc)")}Runs on this Mac, in LM Studio.</p>'
        f'<p style="margin: 5px 0 0; {SMALL}; {MUT}">If you pick “Also on my other computers” or “I don’t know”, it says: “May run on another computer of yours.”</p>'
        f'</div>'
    )
    token_note = (
        f'<p style="margin: 0 2px; {SMALL}; line-height: 1.5; {MUT}">'
        f'Connects to <span style="{MONO}">127.0.0.1:1234</span>. If you turned on a token in LM Studio, Nonlinear asks for it next and keeps it in your Mac’s Keychain.{info("Keychain")}</p>'
    )
    body = f'<div style="padding: 14px 20px 18px; display: flex; flex-direction: column; gap: 15px">{choices}{preview}{token_note}</div>'
    d = dialog(
        "Where do LM Studio’s models run?", 620,
        modal_head(p, [("Your own models", "OwnModels.dc.html"), ("LM Studio", "")],
                   "Where do LM Studio’s models run?",
                   "LM Link can bring models from your other computers under this Mac’s address, and Nonlinear can’t tell them apart.")
        + body
        + footer("You can change this at any time.", "Back", f'<button style="{PRIM}">Add LM Studio</button>'),
    )
    return page("Adding LM Studio: where do its models run?", p, ownframe(p, own_models_body(p), over=veil(d, 148)))

# ------------------------------------------------ 5. ComputerAdd
def ComputerAdd():
    """Adding a computer: name, address, key, cost, the two honest sentences, Look for its models."""
    p = Page()
    addr_field = (
        f'<div><label for="comp-addr" style="display: block; margin-bottom: 6px; font-weight: 600">Address</label>'
        f'<div id="comp-addr" style="box-sizing: border-box; height: 40px; padding: 9px 13px; border: 1px solid var(--acc); border-radius: 8px; background: var(--card); --ko: var(--card); {MONO}; font-size: 14px; line-height: 20px">{GPU_ADDR}{CARET}</div></div>'
    )
    top_fields = f'<div style="display: grid; grid-template-columns: 190px 1fr; gap: 14px">{box("comp-name", "Name", "gpu-box")}{addr_field}</div>'
    key_row = (
        f'<div><span style="display: flex; align-items: center; gap: 1px; margin-bottom: 6px; font-weight: 600">Key (if this computer wants one){info("Keychain")}</span>'
        f'<div style="display: flex; align-items: center; gap: 9px; box-sizing: border-box; height: 40px; padding: 0 6px 0 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card)">'
        f'{p.st("done", 17)}'
        f'<span style="flex: 1; min-width: 0; font-size: 14px">In Keychain <span style="{SMALL}; {MUT}">· Sent with each request</span></span>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Replace…</button></div></div>'
    )
    costs = (
        f'<div><span style="display: block; margin-bottom: 7px; font-weight: 600">What does it cost?</span>'
        f'<div role="radiogroup" aria-label="What does it cost?" style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">'
        f'{purpose(True, "No cost per request", "A computer at home, or a rented one billed by time.")}'
        f'{purpose(False, "By use: each request costs", "Shows “Costs money by use” everywhere, with a daily limit for agents.")}'
        f'</div></div>'
    )
    honest = (
        f'<div role="note" style="display: flex; gap: 11px; padding: 12px 15px 13px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); line-height: 1.5">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("flag", 18)}</span>'
        f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px">'
        f'<p style="margin: 0; text-wrap: pretty"><strong>Whoever runs this computer can read everything that goes there.</strong></p>'
        f'<p style="margin: 0; {SMALL}; color: var(--ink); text-wrap: pretty">If you rent this computer, it costs what its company asks, whether Nonlinear uses it or not. Nonlinear can’t see that.</p>'
        f'</div></div>'
    )
    folded = f'<div style="margin: 0 -20px; border-top: 1px solid var(--line)">{fold(p, "More options", 1, "How many requests it takes at once (4). You don’t need this.", pad=20)}</div>'
    body = f'<div style="padding: 15px 20px 0; display: flex; flex-direction: column; gap: 15px">{top_fields}{key_row}{costs}{honest}{folded}</div>'
    d = dialog(
        "Add a computer", 650,
        modal_head(p, [("Your own models", "OwnModels.dc.html"), ("Add a computer", "")],
                   "Add a computer",
                   "Connect vLLM, SGLang, llama-server, Splash, Ollama or LM Studio on another computer.")
        + body
        + footer("Confirmed in a small Mac window before anything is sent.", "Cancel", f'<a href="ComputerFound.dc.html" style="{PRIM}">Look for its models</a>'),
    )
    return page("Adding a computer", p, ownframe(p, own_models_body(p), over=veil(d, 122)))

# ------------------------------------------------ 6. ComputerAddress (+ Dark, + Small)
def ComputerAddress(small=False, mode="Light"):
    """What a computer’s address brings, in six states on one sheet (3x2 grid)."""
    p = Page()
    pad_card = "10px 11px 11px" if small else "15px 16px 16px"
    gap_card = "7px" if small else "10px"
    btn_h = "26px" if small else "30px"

    def state_card(num, heading, addr, lead_ic, lead_line, body_html, actions_html):
        addr_box = (
            f'<div style="box-sizing: border-box; padding: {"5px 8px" if small else "7px 11px"}; border: 1px solid var(--line); '
            f'border-radius: 7px; background: var(--panel); --ko: var(--panel); {MONO}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{addr}</div>'
        )
        status = (
            f'<div style="display: flex; align-items: flex-start; gap: 8px; line-height: 1.38">'
            f'<span style="display: flex; padding-top: 1px">{lead_ic}</span>'
            f'<span style="flex: 1; min-width: 0; font-size: {13 if small else 14}px; font-weight: 700">{lead_line}</span></div>'
        )
        return (
            f'<section aria-label="{num}. {heading}" style="--ko: var(--card); min-width: 0; padding: {pad_card}; border: 1px solid var(--line); '
            f'border-radius: 12px; background: var(--card); display: flex; flex-direction: column; gap: {gap_card}">'
            f'<h2 style="margin: 0; font-size: {14 if small else 15}px; line-height: 1.25; font-weight: 700">{num}. {heading}</h2>'
            f'{addr_box}{status}'
            f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: {6 if small else 8}px; {SMALL if small else "font-size: 14px"}; line-height: 1.45">{body_html}</div>'
            f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 7px; margin-top: auto; padding-top: 2px">{actions_html}</div>'
            f'</section>'
        )

    btn = lambda t, prim=False, off=False: (
        f'<button{" aria-disabled=\"true\"" if off else ""} style="{PRIM if prim else SEC}; height: {btn_h}; padding: 0 {9 if small else 11}px; {SMALL}{"; opacity: .42" if off else ""}">{t}</button>'
    )

    s1 = state_card(
        1, "Good https", GPU_ADDR,
        p.st("done", 18), "Sealed connection. Certificate checked.",
        f'<p style="margin: 0; {MUT}">Your words and key travel sealed to <span style="white-space: nowrap">gpu-box.example</span>. Renewals work without asking again.</p>',
        btn("Look for its models", True),
    )

    fp_cmd = 'openssl x509 -in cert.pem <span style="white-space: nowrap">-noout -fingerprint</span>'
    if small:
        fp_top = f'<div style="display: flex; align-items: center; gap: 4px; {SMALL}"><span style="{MUT}">Fingerprint{info("Fingerprint")}</span><span style="{MONO}; color: var(--ink); font-weight: 600">{FINGERPRINT_A[:14]}…</span></div>'
    else:
        fp_top = f'<div style="display: flex; align-items: center; gap: 2px; {SMALL}; {MUT}"><span>Fingerprint</span>{info("Fingerprint")}</div><div style="margin-top: 2px; {MONO}; color: var(--ink); font-weight: 600">{FINGERPRINT_A}</div>'
    fp_box = (
        f'<div style="padding: {"6px 8px" if small else "8px 10px"}; border: 1px solid var(--line); border-radius: 7px; background: var(--well); --ko: var(--well); line-height: 1.38">'
        f'{fp_top}<div style="margin-top: 3px; {MONO}; {MUT}">{fp_cmd}</div></div>'
    )
    s2 = state_card(
        2, "Signed by itself", GPU_SELF,
        p.ic("key", 18, "color: var(--prog)"), "Self-signed certificate",
        f'{fp_box}<p style="margin: 0; {SMALL}; {MUT}">{"Compare with that computer’s Terminal. If it changes later, Nonlinear stops and asks again." if not small else "Compare in Terminal. Stops if it changes."}</p>',
        btn("Trust this certificate", True),
    )

    s3 = state_card(
        3, "http in a private network", ATTIC_ADDR,
        p.ic("away", 18, "color: var(--prog)"), "Unsealed in a private network",
        f'<p style="margin: 0">What you write travels there unsealed. Only do this in a network that is yours.</p>'
        + ("" if small else f'<p style="margin: 0; {SMALL}; {MUT}">Applies to 10.0.0.x, home networks, Tailscale and two Macs on one cable.</p>'),
        btn("Use it anyway"),
    )

    tunnel_box = (
        f'<div style="padding: {"6px 8px" if small else "8px 10px"}; border: 1px solid var(--line); border-radius: 7px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.4">'
        f'<span style="display: block; {B}">Better: https, or a tunnel in Terminal</span>'
        f'<code style="display: block; margin-top: 2px; {MONO}">ssh -N -L 8000:127.0.0.1:8000 <span style="white-space: nowrap">you@gpu-box.example</span></code>'
        f'<span style="display: block; margin-top: 2px; {MUT}">Leave it open, then add <span style="{MONO}">{"127.0.0.1:8000" if small else "http://127.0.0.1:8000"}</span>.</span>'
        f'</div>'
    )
    s4 = state_card(
        4, "http to a public address", PUBLIC_HTTP,
        p.ic("flag", 18, "color: var(--stuck)"), "Anybody on the way can read along, also the key.",
        tunnel_box,
        btn("Use it anyway"),
    )

    s5 = state_card(
        5, "A company’s own address", "https://api.anthropic.com",
        p.ic("key", 18, "color: var(--acc)"), "This belongs under API keys.",
        f'<p style="margin: 0; {MUT if not small else ""}">{"If you use it here, nothing counts its dollars and no limit in dollars holds. Only the tokens for a day do, if you set them." if not small else "Nothing counts dollars here; only a daily token limit holds."}</p>',
        f'<a href="KeyAdd.dc.html" style="{PRIM}; height: {btn_h}; padding: 0 {9 if small else 11}px; {SMALL}">Take it there</a>' + btn("Use it here anyway"),
    )

    s6 = state_card(
        6, "Refused: cloud sign-ins", CLOUD_META,
        p.ic("blocked", 18, "color: var(--stuck)"), "Can’t be added.",
        f'<p style="margin: 0">Cloud providers hand out their own sign-ins at this address. No model runs there.</p>'
        + ("" if small else f'<p style="margin: 0; {SMALL}; {MUT}">The one kind of address Nonlinear always refuses, also with https.</p>'),
        btn("Look for its models", False, off=True),
    )

    head = (
        f'<header style="display: flex; align-items: baseline; justify-content: space-between; gap: 14px">'
        f'<div><h1 style="margin: 0; font-size: {18 if small else 22}px; line-height: 1.2; font-weight: 700">Adding a computer: six kinds of address</h1>'
        f'<p style="margin: {2 if small else 4}px 0 0; font-size: {13 if small else 15}px; {MUT}">Nonlinear warns plainly and stops nobody, except at cloud sign-in addresses.</p></div>'
        f'</header>'
    )
    grid = (
        f'<div style="{"flex: 1; min-height: 0; grid-template-rows: 1fr 1fr; " if small else ""}display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); '
        f'align-items: stretch; gap: {10 if small else 18}px">{s1}{s2}{s3}{s4}{s5}{s6}</div>'
    )
    sheet = f'<main style="flex: 1; min-width: 0; display: flex; flex-direction: column; {"" if small else "justify-content: center; "}gap: {10 if small else 20}px">{head}{grid}</main>'
    w, h = (960, 640) if small else (1440, 900)
    pad = "14px 16px" if small else "28px 32px"
    return wrap("Adding a computer: what the address brings, in six states", sheet, p, w, h, f"box-sizing: border-box; height: 100vh; overflow: hidden; padding: {pad}; display: flex; flex-direction: column", mode=mode)

# ------------------------------------------------ 7. ComputerYes (+ Dark)
def ComputerYes(mode="Light"):
    """The Mac’s own small confirmation window, in five forms on one sheet."""
    p = Page()
    _, _, _, face = desktop(p)

    def dl_box(rows):
        items = "".join(
            f'<dt style="{SMALL}; {MUT}">{k}</dt><dd style="margin: 0; {SMALL}; {B if hi else ""}; {NUM}; overflow-wrap: anywhere">{v}</dd>'
            for k, v, hi in rows
        )
        return f'<dl style="margin: 0; padding: 9px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--well); --ko: var(--well); display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 4px 10px; line-height: 1.4">{items}</dl>'

    def mac_window(num, tag, heading, body_html, no_label, yes_label):
        return (
            f'<section role="alertdialog" aria-label="{heading}" style="--ko: var(--card); min-width: 0; padding: 17px 18px 16px; '
            f'border: 1px solid var(--line); border-radius: 14px; background: var(--card); '
            f'box-shadow: 0 14px 36px rgba(10, 14, 20, .18); display: flex; gap: 14px">'
            f'<div style="flex: none; padding-top: 2px">{face(38)}</div>'
            f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px">'
            f'<div><span style="display: block; {SMALL}; {MUT}">{num}. {tag}</span>'
            f'<h2 style="margin: 2px 0 0; font-size: 16px; line-height: 1.25; font-weight: 700">{heading}</h2></div>'
            f'{body_html}'
            f'<div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: auto; padding-top: 4px">'
            f'<button style="{SEC}; height: 30px; padding: 0 12px; {SMALL}">{no_label}</button>'
            f'<button style="{PRIM}; height: 30px; padding: 0 13px; {SMALL}">{yes_label}</button>'
            f'</div></div></section>'
        )

    w1 = mac_window(
        1, "Adding a computer", "Add gpu-box?",
        f'<p style="margin: 0; line-height: 1.48; text-wrap: pretty">Nonlinear will send what you and your agents write to <strong>gpu-box</strong> (<span style="{MONO}">gpu-box.example</span>, port 443).</p>'
        + dl_box([("Connection", "Sealed (https)", False), ("Cost", "No cost per request", False)]),
        "Don’t", "Add it",
    )

    w2 = mac_window(
        2, "Ollama’s cloud", "Show Ollama’s cloud models?",
        f'<p style="margin: 0; line-height: 1.48; text-wrap: pretty">They run at Ollama, not on your Mac, and count toward your account there. Ollama charges by use.</p>'
        + dl_box([("Plans", 'Free ($0): nothing included<br><span style="white-space: nowrap">Pro ($20): $60</span> · <span style="white-space: nowrap">Max ($100): $300</span>', False), ("Agent limit", "1,000,000 tokens a day", True)])
        + f'<p style="margin: -2px 0 0; {SMALL}; {MUT}">Nonlinear can’t see how much credit is left.</p>',
        "Don’t", "Show them",
    )

    w3 = mac_window(
        3, "Raising or removing a limit", "Remove the daily limit on Ollama’s cloud?",
        dl_box([("Where", "Ollama’s cloud (costs money by use)", False), ("Now", "1,000,000 tokens a day", False), ("After", "No limit", True)])
        + f'<p style="margin: 0; line-height: 1.48; text-wrap: pretty">Then it costs as much as the agents use, until you stop it.</p>',
        "Keep 1 million", "Use no limit",
    )

    w4 = mac_window(
        4, "Opening something that is shut in", "Open a port for Gemma 27B?",
        f'<p style="margin: 0; line-height: 1.48; text-wrap: pretty">Other programs on this Mac can use this model on port 8112, with Nonlinear’s key. No other computer can reach 127.0.0.1. This exact line will be started:</p>'
        + code_line('splash serve --model ~/models/gemma-27b <span style="white-space: nowrap">--host 127.0.0.1</span> <span style="white-space: nowrap">--port 8112</span> <span style="white-space: nowrap">--offline</span> <span style="white-space: nowrap">--no-webui</span>')
        + f'<p style="margin: -2px 0 0; {SMALL}; {MUT}">Change back at Gemma 27B at any time.</p>',
        "Keep it shut in", "Open port",
    )

    w5 = mac_window(
        5, "Giving a model a right", "Let Qwen 80B work alone?",
        dl_box([("Model", "Qwen 80B, on gpu-box", False), ("Right", "Works alone (nobody checks its work)", True)])
        + f'<p style="margin: 0; line-height: 1.48; text-wrap: pretty">Small models make more mistakes, and some don’t stop at anything. Nobody looks at the work before you do.</p>',
        "Keep a checker", "Let it work alone",
    )

    head = (
        f'<header><div><h1 style="margin: 0; font-size: 22px; line-height: 1.2; font-weight: 700">Confirmed in the Mac’s own window</h1>'
        f'<p style="margin: 4px 0 0; font-size: 15px; {MUT}">Shown outside the page, so no page or agent can press yes. Only what stands here is allowed.</p></div></header>'
    )
    row1 = f'<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; align-items: stretch">{w1}{w2}{w3}</div>'
    row2 = f'<div style="display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 18px; align-items: stretch">{w4}{w5}</div>'
    foot = (
        f'<p style="margin: 0; display: flex; align-items: center; gap: 8px; {SMALL}; {MUT}">'
        f'<span style="display: flex; color: var(--acc)">{p.ic("seal", 16)}</span>'
        f'<span>Each press counts once, only for the exact address, line or right shown above, and is recorded in the history.</span></p>'
    )
    sheet = f'<main style="flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 18px">{head}{row1}{row2}{foot}</main>'
    return wrap("Confirmed in the Mac’s own window: five forms", sheet, p, 1440, 900, "box-sizing: border-box; height: 100vh; overflow: hidden; padding: 26px 32px; display: flex; flex-direction: column", mode=mode)

# ------------------------------------------------ 8. ComputerHome
def ComputerHome():
    """Before the Mac asks for the home network: why, programs started by Nonlinear count as Nonlinear, and if No was pressed before."""
    p = Page()
    _, _, _, face = desktop(p)
    mac_pic = (
        f'<figure aria-label="The Mac’s Local Network question, with Allow highlighted" style="margin: 0; flex: 0 0 248px; '
        f'padding: 15px 16px 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--sel); --ko: var(--sel); '
        f'display: flex; flex-direction: column; align-items: center; text-align: center; gap: 9px">'
        f'{face(42)}'
        f'<span style="font-size: 13px; line-height: 1.38; font-weight: 700">“Nonlinear” would like to find and connect to devices on your local network.</span>'
        f'<span style="{SMALL}; line-height: 1.35; {MUT}">Nonlinear uses this to reach computers you add on your home network.</span>'
        f'<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 7px; width: 100%; margin-top: 3px">'
        f'<span style="display: grid; place-items: center; height: 28px; border-radius: 7px; border: 1px solid var(--line); background: var(--card); {SMALL}; font-weight: 500">Don’t Allow</span>'
        f'<span style="display: grid; place-items: center; height: 28px; border-radius: 7px; background: var(--acc); color: var(--onacc); {SMALL}; font-weight: 700">Allow</span>'
        f'</div></figure>'
    )
    points = (
        f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 11px; line-height: 1.48">'
        f'<p style="margin: 0"><strong>Programs Nonlinear starts count as Nonlinear.</strong> Your Mac shares this permission with them. Agents on accounts with internet can reach your home network too; crew on your own models have no other network access.</p>'
        f'<p style="margin: 0; {SMALL}; {MUT}">While your Mac’s question is open, Nonlinear tries again every 2 seconds for a minute. Your Mac doesn’t tell apps whether the switch is on.</p>'
        f'</div>'
    )
    if_no = (
        f'<div role="note" style="display: flex; align-items: center; gap: 14px; padding: 12px 15px 13px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
        f'<strong style="display: block; font-size: 14px">If you pressed Don’t Allow before</strong>'
        f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">Your Mac won’t ask a second time. Open <strong style="color: var(--ink)">System Settings</strong>, <strong style="color: var(--ink)">Privacy &amp; Security</strong>, <strong style="color: var(--ink)">Local Network</strong>, and turn on <strong style="color: var(--ink)">Nonlinear</strong>.</span>'
        f'</div>'
        f'<button style="{SEC}; flex: none; height: 30px; padding: 0 11px; {SMALL}">Open System Settings</button></div>'
    )
    body = (
        f'<div style="padding: 15px 20px 18px; display: flex; flex-direction: column; gap: 16px">'
        f'<div style="display: flex; align-items: flex-start; gap: 20px">{mac_pic}{points}</div>'
        f'{if_no}</div>'
    )
    d = dialog(
        "Let Nonlinear reach your home network?", 660,
        modal_head(p, [("Your own models", "OwnModels.dc.html"), ("attic", "")],
                   "Let Nonlinear reach your home network?",
                   "To connect to attic at 10.0.0.14 on your home network, your Mac will ask your permission next.")
        + body
        + footer("Only for computers on your home network, not over the internet or Tailscale.", "Cancel", f'<button style="{PRIM}">Let my Mac ask</button>'),
    )
    return page("Before the Mac asks for the home network", p, ownframe(p, own_models_body(p), over=veil(d, 165)))

# ------------------------------------------------ 9. ComputerFound
def ComputerFound():
    """Models found on a computer: what each can do, in which program, why not, and typing a name."""
    p = Page()
    found_bar = (
        f'<div style="display: flex; align-items: flex-start; gap: 11px; padding: 10px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); line-height: 1.4">'
        f'<span style="display: flex; padding-top: 2px">{p.st("done", 18)}</span>'
        f'<div style="flex: 1; min-width: 0">'
        f'<div><strong>gpu-box answered</strong> <span style="{MONO}; {MUT}; margin-left: 5px; white-space: nowrap">{GPU_ADDR}</span></div>'
        f'<div style="margin-top: 2px; {SMALL}; {MUT}">Speaks Chat Completions and Responses · No Messages{info("The usual forms")}</div>'
        f'</div></div>'
    )

    models = [
        (True, "Qwen 80B", "128,000 tokens · Text and pictures",
         "Chat, helper, and crew in Codex.", "No Claude Code: gpu-box didn’t answer in Messages."),
        (True, "Llama 70B", "64,000 tokens · Text only",
         "Chat, helper, and crew in Codex.", "No Claude Code: gpu-box didn’t answer in Messages."),
        (False, "Mistral 24B", "32,000 tokens · Text only",
         "Chat and helper.", "Under 64,000 tokens: forgets the beginning of long work in the crew."),
        (False, "DeepSeek R1", "How much it keeps in mind isn’t reported · Text only",
         "Chat and helper only.", "Can’t join the crew: this model can’t use tools."),
    ]
    def mrow(i, on, name, specs, can, why_not):
        bg = "; background: var(--soft); --ko: var(--soft)" if on else ""
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 12px; padding: 10px 14px 11px{"" if i == 0 else "; border-top: 1px solid var(--line)"}{bg}">'
            f'<span style="display: flex; padding-top: 2px">{realtick(p, on, f"Add {name}", 18)}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
            f'<div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 9px">'
            f'<span style="font-size: 15px; font-weight: 700">{name}</span>'
            f'<span style="{SMALL}; {MUT}; {NUM}">{specs}</span></div>'
            f'<div style="{SMALL}"><strong style="color: var(--ink)">{can}</strong> <span style="{MUT}">{why_not}</span></div>'
            f'</div></li>'
        )
    list_box = card([mrow(i, *m) for i, m in enumerate(models)], "Models found on gpu-box")

    by_name = (
        f'<div><span style="display: block; margin-bottom: 6px; font-weight: 600">Not listed, or the server gave no list?</span>'
        f'<div style="display: flex; gap: 8px">'
        f'<div role="textbox" aria-label="Type a model name" style="flex: 1; min-width: 0; box-sizing: border-box; height: 36px; padding: 7px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); --ko: var(--card); {MONO}; {MUT}; line-height: 20px">Type a model name, such as qwen-32b</div>'
        f'<button style="{SEC}; height: 36px">Add by name</button></div>'
        f'<p style="margin: 5px 2px 0; {SMALL}; {MUT}">Nonlinear tries one short message to check which forms a typed model speaks.</p></div>'
    )

    body = f'<div style="padding: 14px 20px 18px; display: flex; flex-direction: column; gap: 14px">{found_bar}{list_box}{by_name}</div>'
    d = dialog(
        "Models on gpu-box", 680,
        modal_head(p, [("Your own models", "OwnModels.dc.html"), ("Add a computer", "ComputerAdd.dc.html"), ("gpu-box", "")],
                   "Models on gpu-box",
                   "Choose which models to show in Nonlinear. Memory on gpu-box isn’t reported.")
        + body
        + footer("Runs on gpu-box. What you write goes there.", "Back", f'<a href="OwnModels.dc.html" style="{PRIM}">Add 2 models</a>'),
    )
    return page("Models found on a computer", p, ownframe(p, own_models_body(p), over=veil(d, 114)), extra_css=TICKS)

# ------------------------------------------------ 10. ComputerTrouble
def ComputerTrouble():
    """Five trouble states on another computer, always in sight and never folded."""
    p = Page()
    crumb = crumb_bar(p, [("Your own models", "OwnModels.dc.html"), ("When another computer has trouble", "")])
    lead = (
        f'<p style="margin: 0 0 14px; font-size: 15px; line-height: 1.5; max-width: 74ch; text-wrap: pretty">'
        f'Nothing is sent until the problem is sorted out, and work never goes on by itself with another model, an account or a key.</p>'
    )

    def trow(ic, heading, addr, text, actions, extra="", first=False):
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 13px; padding: 13px 16px 14px{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="display: flex; padding-top: 2px">{ic}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
            f'<div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 9px">'
            f'<h3 style="margin: 0; font-size: 15px; font-weight: 700">{heading}</h3>'
            f'<span style="{MONO}; {MUT}">{addr}</span></div>'
            f'<p style="margin: 3px 0 0; max-width: 66ch; text-wrap: pretty">{text}</p>'
            f'{extra}'
            f'</div>'
            f'<div style="flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; padding-top: 2px">{actions}</div>'
            f'</li>'
        )

    btn = lambda t, prim=False: f'<button style="{PRIM if prim else SEC}; height: 30px; padding: 0 11px; {SMALL}">{t}</button>'

    rows = [
        trow(
            p.ic("away", 20, "color: var(--prog)"),
            "gpu-box doesn’t answer", GPU_ADDR,
            "No answer since today at 2:18 PM (14 minutes ago). Your chat keeps what was typed, and agents working with it wait and try again in 5 minutes.",
            btn("Try again", True),
            first=True,
        ),
        trow(
            p.ic("flag", 20, "color: var(--stuck)"),
            "gpu-box showed another certificate than before", GPU_SELF,
            f'Nothing is sent. The fingerprint changed from <span style="{MONO}">{FINGERPRINT_A[:17]}…</span> to <span style="{MONO}">{FINGERPRINT_B[:17]}…</span> Compare it on gpu-box before trusting it.',
            btn("Compare fingerprint…") + f'<button style="{QUIET}; height: 26px; {SMALL}">Keep stopped</button>',
        ),
        trow(
            p.ic("blocked", 20, "color: var(--prog)"),
            "Qwen 80B isn’t in gpu-box’s list any more", GPU_ADDR,
            "Nothing is sent. A rented computer may have been reset or given to somebody else. Look again or pick another model.",
            btn("Look again") + f'<button style="{QUIET}; height: 26px; {SMALL}">Choose another…</button>',
        ),
        trow(
            p.ic("key", 20, "color: var(--stuck)"),
            "gpu-box refused the key", GPU_ADDR,
            "The computer answered that this key isn’t accepted. Nothing was sent. Enter a new key in a Mac window to update your Keychain.",
            btn("Replace key…"),
        ),
        trow(
            p.ic("link", 20, "color: var(--prog)"),
            "The tunnel to attic is closed", "http://127.0.0.1:8000",
            "Open it again in Terminal, leave that window open, then press Try again.",
            btn("Try again"),
            extra=f'<div style="margin-top: 8px; max-width: 560px">{code_line(TUNNEL_ATTIC, f"<button style=\"{SEC}; height: 26px; padding: 0 9px; {SMALL}\">Copy</button>")}</div>',
        ),
    ]

    foot = (
        f'<p style="margin: 12px 2px 0; {SMALL}; line-height: 1.5; {MUT}">'
        f'Five states that can appear at a computer, shown here together. '
        f'If a home computer doesn’t answer on the first try, check <a href="ComputerHome.dc.html" style="{LINK}; {SMALL}">Local Network permission</a>.</p>'
    )
    return page("Trouble on another computer", p, ownframe(p, column(crumb + lead + card(rows, "Problems on your other computers") + foot, wide=880, pad=20)))

# ------------------------------------------------ 11. EngineCare
def EngineCare():
    """Four states that need care on this Mac: open to web pages, reachable by other computers, another program listens, ssh tunnel."""
    p = Page()
    crumb = crumb_bar(p, [("Your own models", "OwnModels.dc.html"), ("What needs care on this Mac", "")])
    lead = (
        f'<p style="margin: 0 0 14px; font-size: 15px; line-height: 1.5; max-width: 74ch; text-wrap: pretty">'
        f'Programs that run already can’t be shut in by Nonlinear. What needs care stays in sight here and is never hidden.</p>'
    )

    def crow(ic, heading, addr, text, actions, extra="", first=False):
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 13px; padding: 14px 16px 15px{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="display: flex; padding-top: 2px">{ic}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
            f'<div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 9px">'
            f'<h3 style="margin: 0; font-size: 15px; font-weight: 700">{heading}</h3>'
            f'<span style="{MONO}; {MUT}">{addr}</span></div>'
            f'<p style="margin: 3px 0 0; max-width: 66ch; text-wrap: pretty">{text}</p>'
            f'{extra}'
            f'</div>'
            f'<div style="flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; padding-top: 2px">{actions}</div>'
            f'</li>'
        )

    btn = lambda t, prim=False: f'<button style="{PRIM if prim else SEC}; height: 30px; padding: 0 11px; {SMALL}">{t}</button>'

    tunnel_input = (
        f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 9px; max-width: 440px">'
        f'<div role="textbox" aria-label="Name of the other computer" style="flex: 1; min-width: 0; box-sizing: border-box; height: 34px; padding: 6px 11px; border: 1px solid var(--acc); border-radius: 8px; background: var(--card); --ko: var(--card); font-size: 14px; line-height: 20px">attic{CARET}</div>'
        f'<button style="{PRIM}; height: 34px; padding: 0 13px; {SMALL}">Move to other computers</button></div>'
    )

    rows = [
        crow(
            p.ic("away", 20, "color: var(--prog)"),
            "Ollama is open to web pages", "127.0.0.1:11434",
            "Nonlinear tested it as a web page and Ollama answered, so any page open in your browser can talk to it. Nonlinear can’t close that door. Remove open web access in Ollama’s settings. You can also leave it as it is.",
            btn("Check again"),
            first=True,
        ),
        crow(
            p.ic("flag", 20, "color: var(--prog)"),
            "Other computers can reach LM Studio", "0.0.0.0:1234",
            "LM Studio listens on every network of this Mac, not only 127.0.0.1. If you didn’t mean to share it, turn off “Serve on Local Network” in LM Studio’s Developer settings.",
            btn("Check again"),
        ),
        crow(
            p.ic("blocked", 20, "color: var(--stuck)"),
            "Something else answers there now", "127.0.0.1:8080",
            "Nothing is sent. You added llama-server here on December 14, and now python3 (your user) listens at this port. Nonlinear checked before sending a word.",
            btn("Use it anyway") + f'<button style="{QUIET}; height: 26px; {SMALL}">Keep stopped</button>',
        ),
        crow(
            p.ic("link", 20, "color: var(--acc)"),
            "This leads to another computer. What is it called?", "127.0.0.1:8000",
            "ssh listens at this address, so the model doesn’t run on this Mac. Give it a name to put it under “On your other computers”, without Mac memory warnings.",
            "",
            extra=tunnel_input,
        ),
    ]

    foot = (
        f'<p style="margin: 12px 2px 0; {SMALL}; line-height: 1.5; {MUT}">'
        f'Four states that can appear on this Mac, shown here together. '
        f'Splash and llama.cpp use a private connection on this Mac with a fresh key at each start, so web pages and other computers can’t reach them.</p>'
    )
    return page("What needs care on this Mac", p, ownframe(p, column(crumb + lead + card(rows, "What needs care on this Mac") + foot, wide=880, pad=20)))

# ------------------------------------------------ Export rows for build.py (set own1)
OM = [
 [("OwnModels", "Your own models", OwnModels, False),
  ("OwnModelsDark", "Your own models, dark", lambda: OwnModels(mode="Dark"), False),
  ("OwnModelsSmall", "Your own models, small window", lambda: OwnModels(True), True),
  ("OwnModelsEmpty", "Your own models: nothing there yet", OwnModelsEmpty, False),
  ("EngineAdd", "Adding a model on this Mac: what shall run it?", EngineAdd, False),
  ("LmStudioWhere", "Adding LM Studio: where do its models run?", LmStudioWhere, False)],
 [("ComputerAdd", "Adding a computer", ComputerAdd, False),
  ("ComputerAddress", "Adding a computer: what the address brings, in six states", ComputerAddress, False),
  ("ComputerAddressDark", "Adding a computer: six kinds of address, dark", lambda: ComputerAddress(mode="Dark"), False),
  ("ComputerAddressSmall", "Adding a computer: six kinds of address, small window", lambda: ComputerAddress(True), True),
  ("ComputerYes", "Confirmed in the Mac’s own window: five forms", ComputerYes, False),
  ("ComputerYesDark", "Confirmed in the Mac’s own window: five forms, dark", lambda: ComputerYes(mode="Dark"), False)],
 [("ComputerHome", "Before the Mac asks for the home network", ComputerHome, False),
  ("ComputerFound", "Models found on a computer", ComputerFound, False),
  ("ComputerTrouble", "Trouble on another computer", ComputerTrouble, False),
  ("EngineCare", "What needs care on this Mac", EngineCare, False)],
]
OM = [[(name, title_, _own_told(draw), small) for name, title_, draw, small in row] for row in OM]

# ================================================ Set own2: your own models, second half
import datetime
import chats as ch
import issue as iss_mod
import needs_you as ny
import routing as rt
import usage as usg
from accounts import accountpage
from accounts_more import AWAY, CODEX, FULLEST, GEMINI, GLM, ONE, TWO, gauge, swap
from board import ISS, issue_link
from chat_states import halt
from daily import DOWN
from keys import bar as spend_bar

OWN_INFO["ACP"] = "Agent Client Protocol, a shared way for apps to talk to coding agents."
assert all(len(t) <= 240 for t in OWN_INFO.values()), [k for k, t in OWN_INFO.items() if len(t) > 240]

# Today is Friday, December 18, 2026 (matching own1, keys.py, companies.py and gets_there.py).
OWN_TODAY = datetime.date(2026, 12, 18)
assert OWN_TODAY.weekday() == 4
OLLAMA_PRICE_DAY = "December 16"

# Sample chats used by own2 screens (unique keys so chats.py / chat_states.py stay untouched).
ch.CHATS["own_gpu_ok"] = ("link", "Release checklist", "Qwen 80B", "gpu-box")
ch.CHATS["own_gpu_away"] = ("link", "Release notes", "Qwen 80B", "gpu-box")
ch.CHATS["own_wait"] = ("link", "Error wording", "Qwen 80B", "gpu-box")

def crew_own_head(tab, right="", small=False):
    """Crew and accounts header with Your own models beside AI accounts, any tab active."""
    head = pagehead("Crew and accounts", tab, OWN_TABS, right)
    if small:
        head = (
            head.replace("gap: 18px; min-height: 56px; box-sizing: border-box; padding: 12px 18px",
                         "gap: 10px; min-height: 50px; box-sizing: border-box; padding: 9px 14px")
                .replace("padding: 0 11px", "padding: 0 8px; white-space: nowrap")
        )
    return head

def crew_own_frame(p, tab, body, small=False, right="", over=""):
    return sidebar(p, "crew", small, chats=0) + main(crew_own_head(tab, right, small) + body) + over

def cost_pill(text="Costs money by use"):
    return (
        f'<span style="display: inline-flex; align-items: center; height: 22px; padding: 0 8px; '
        f'border: 1px solid var(--prog); border-radius: 11px; background: var(--card); --ko: var(--card); '
        f'{SMALL}; font-weight: 600; color: var(--prog); white-space: nowrap">{text}</span>'
    )

def own_chat_pane(p, key, place_tag, items, foot, model_pair, line_="", now=False, writing=False,
                  hint="", text="", small=False, bottom=True, off=False):
    """Chat pane with the model beside the text box (routing.py) and its computer/place in the head."""
    kind, name, *_ = ch.CHATS[key]
    ic = p.av(name, 21) if kind == "crew" else p.ic(kind, 17, "color: var(--acc)" if kind in ("mac", "link") else MUT)
    place_h = f'<span style="flex: none; {SMALL}; {MUT}; white-space: nowrap">· {place_tag}</span>' if place_tag else ""
    head_ = (
        f'<div style="position: relative; flex: none; display: flex; align-items: center; gap: 7px; '
        f'min-height: {38 if small else 42}px; box-sizing: border-box; padding: 5px 8px 5px 12px; '
        f'border-bottom: 1px solid var(--line); cursor: grab">'
        f'{ic}'
        f'<h2 style="flex: 0 1 auto; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 700">{name}</h2>'
        f'{place_h}<span style="flex: 1"></span>'
        f'{"" if small else ch.gridtool("fill", "Fill the page")}'
        f'{ch.tool(p, "more", "More")}{ch.tool(p, "close", "Put away, it stays in the tabs")}'
        f'</div>'
    )
    ring_ = "; box-shadow: inset 0 2px 0 var(--acc)" if now else ""
    if small:
        tune_btn = (
            f'<button aria-haspopup="dialog" aria-label="Model: {model_pair[0]}" '
            f'style="flex: none; display: flex; align-items: center; gap: 4px; height: 28px; padding: 0 7px; '
            f'border: 1px solid var(--line); border-radius: 7px; background: none; {SMALL}; white-space: nowrap">'
            f'<span style="{B}">{model_pair[0]}</span>{DOWN(p, 10)}</button>'
        )
    else:
        tune_btn = rt.modelbutton(p, *model_pair)
    box_ = ch.write_(p, hint or f"Write to {name if kind == 'crew' else model_pair[0]}", foot, writing, text, small, tune_btn, off=off)
    pad_list = "11px 13px 10px" if small else "15px 18px 13px"
    gap_list = "9px" if small else "12px"
    return (
        f'<section aria-label="Chat: {name}" style="--ko: var(--panel); flex: 1; min-width: 0; min-height: 0; '
        f'display: flex; flex-direction: column; background: var(--panel){ring_}">'
        f'{head_}{line_}'
        f'<ol style="flex: 1; min-height: 0; overflow: hidden; list-style: none; margin: 0; padding: {pad_list}; '
        f'display: flex; flex-direction: column; justify-content: {"flex-end" if bottom else "flex-start"}; gap: {gap_list}">'
        f'{"".join(items)}</ol>{box_}</section>'
    )

# ------------------------------------------------ 12. OllamaCloud
def OllamaCloud():
    """Pressing Show them for Ollama’s cloud (cost, link, day, daily agent limit) and afterwards under On your other computers."""
    p = Page()
    dot = f'<span aria-hidden="true" style="{MUT}">·</span>'

    # Left column: trigger strip + the Show them dialog
    trigger = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 9px 14px; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--well); --ko: var(--well); {SMALL}">'
        f'{p.ic("mac", 16, MUT)}'
        f'<span style="flex: 1; min-width: 0">Under On this Mac: <strong style="color: var(--ink)">2 models that run in Ollama’s cloud aren’t shown.</strong></span>'
        f'<span style="font-weight: 600; color: var(--acc); white-space: nowrap">Show them…</span></div>'
    )
    cost_box = (
        f'<div role="note" style="display: flex; gap: 11px; padding: 13px 15px 14px; border: 1px solid var(--line); '
        f'border-radius: 9px; background: var(--well); --ko: var(--well); line-height: 1.5">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("key", 18)}</span>'
        f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 7px">'
        f'<p style="margin: 0; text-wrap: pretty"><strong>They run at Ollama, not on your Mac, and count toward your account there.</strong> '
        f'Ollama charges by use. Its plan for $0 has nothing included, Pro ($20 a month) includes $60 of use, Max ($100 a month) includes $300. '
        f'After that it takes from what you have paid in. Nonlinear can’t see how much is left.</p>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; {SMALL}">'
        f'{extlink(p, "Open Ollama’s pricing")}'
        f'<span style="{MUT}">Checked {OLLAMA_PRICE_DAY}</span></div>'
        f'</div></div>'
    )
    limit_sec = (
        f'<div>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px">'
        f'<span style="{B}">Daily limit for all agents</span>'
        f'{rad(p, "Daily limit for all agents on Ollama cloud", "1 million", "500K", "1 million", "5 million", "Other…", "No limit", pad=8)}'
        f'</div>'
        f'<p style="margin: 6px 0 0; {SMALL}; line-height: 1.48; {MUT}; text-wrap: pretty">'
        f'In tokens a day, across all agents. At the limit, agents wait until tomorrow, while your own chats go on.</p></div>'
    )
    dlg_body = f'<div style="padding: 14px 20px 18px; display: flex; flex-direction: column; gap: 15px">{cost_box}{limit_sec}</div>'
    dlg = dialog(
        "Show Ollama’s cloud models?", 672,
        modal_head(p, [("Your own models", "OwnModels.dc.html"), ("Ollama", "")],
                   "Show Ollama’s cloud models?",
                   "2 models in your Ollama list run in Ollama’s cloud.")
        + dlg_body
        + footer("Confirmed in a small Mac window.", "Not now", f'<button style="{PRIM}">Show them</button>'),
    ).replace("box-shadow: 0 24px 64px rgba(10, 14, 20, .3)", "box-shadow: 0 10px 28px rgba(10, 14, 20, .14)")

    # Right column: Afterwards under On your other computers
    ollama_head = (
        f'<div style="display: flex; align-items: flex-start; gap: 11px; padding: 11px 14px 10px 16px; background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; padding-top: 2px">{p.st("done", 18)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px">'
        f'<span style="font-size: 15px; font-weight: 700">Ollama</span>'
        f'{cost_pill()}</div>'
        f'<span style="display: block; margin-top: 2px; {SMALL}; color: var(--ink)">Runs at Ollama. What you write goes there, and it counts toward your account there.</span>'
        f'</div>{more_btn(p, "Ollama")}</div>'
    )
    def cloud_model_row(name, raw, can, ctx):
        return (
            f'<li style="display: flex; align-items: flex-start; gap: 10px; padding: 10px 16px 10px 45px; border-top: 1px solid var(--line); line-height: 1.4">'
            f'<div style="flex: 1; min-width: 0">'
            f'<div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px">'
            f'<span style="{B}">{name}</span><span style="{MONO}; {MUT}">{raw}</span></div>'
            f'<div style="{SMALL}; {MUT}">{can} {dot} <span style="{NUM}">{ctx}</span></div>'
            f'</div>'
            f'<div style="flex: none; text-align: right; line-height: 1.35">'
            f'<span style="display: block; {SMALL}; font-weight: 600; color: var(--prog); white-space: nowrap">{openrouter.formatModelPrice(None)}</span>'
            f'<span style="display: block; {SMALL}; {MUT}; white-space: nowrap">Runs at Ollama</span></div></li>'
        )
    limit_bar_row = (
        f'<li style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 10px 16px 11px; border-top: 1px solid var(--line)">'
        f'<div style="flex: 1; min-width: 240px; line-height: 1.4">'
        f'<span style="{B}">Daily limit for agents:</span> <span style="{NUM}">0 of 1,000,000 tokens today</span>'
        f'<span style="display: block; {SMALL}; {MUT}">Nonlinear can’t see how much credit is left at Ollama.</span></div>'
        f'<button style="{SEC}; height: 28px; padding: 0 10px; {SMALL}">Change limit…</button></li>'
    )
    hide_row = (
        f'<li style="display: flex; align-items: center; gap: 10px; padding: 8px 16px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="flex: 1; {MUT}">Shown like any other computer. Mac memory warnings never hold these up.</span>'
        f'<button style="{LINK}; {SMALL}">Hide them again</button></li>'
    )
    ollama_card = card([
        f'<li>{ollama_head}<ul aria-label="Models at Ollama" style="{UL}">'
        f'{cloud_model_row("Qwen 480B", "qwen:480b-cloud", "Chat, helper, crew (Codex)", "128,000 tokens")}'
        f'{cloud_model_row("DeepSeek V3", "deepseek-v3:cloud", "Chat, helper, crew (Codex)", "128,000 tokens")}'
        f'</ul></li>',
        limit_bar_row,
        hide_row,
    ], "Ollama cloud models")

    below_gpu = (
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px 15px; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--card); --ko: var(--card); {SMALL}; {MUT}">'
        f'{p.st("done", 16)}'
        f'<span style="flex: 1"><strong style="color: var(--ink)">gpu-box</strong> and <strong style="color: var(--ink)">attic</strong> stay beside it in “On your other computers”.</span></div>'
    )
    later_note = (
        f'<p style="margin: 0 2px; {SMALL}; line-height: 1.5; {MUT}; max-width: 68ch; text-wrap: pretty">'
        f'Nonlinear checks Ollama’s list before each new chat or helper task. If a local model moves to Ollama’s cloud later, it is hidden until you show it here.</p>'
    )

    col = lambda label, sub, inner: (
        f'<section style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 11px">'
        f'<div style="padding: 0 2px"><h2 style="margin: 0; font-size: 16px; font-weight: 700">{label}</h2>'
        f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">{sub}</p></div>{inner}</section>'
    )
    head = (
        f'<header><h1 style="margin: 0; font-size: 22px; line-height: 1.2; font-weight: 700">Ollama’s cloud models</h1>'
        f'<p style="margin: 4px 0 0; font-size: 15px; {MUT}">Left out at first. Shown only after you see what they cost and set a daily limit for agents.</p></header>'
    )
    pair = (
        f'<div style="display: flex; align-items: flex-start; gap: 28px">'
        f'{col("1. Pressing “Show them…”", "Shows what Ollama charges, with the link and date, and sets a limit for agents.", trigger + dlg)}'
        f'{col("2. Afterwards, under “On your other computers”", "Listed as Ollama, with “Runs at Ollama” and “Costs money by use” wherever chosen.", ollama_card + below_gpu + later_note)}'
        f'</div>'
    )
    sheet = f'<main style="flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 20px">{head}{pair}</main>'
    return wrap("Ollama’s cloud models: before and after showing them", sheet, p, 1440, 900, "box-sizing: border-box; height: 100vh; overflow: hidden; padding: 28px 34px; display: flex; flex-direction: column")

# ------------------------------------------------ 13. ProgramAdd
def ProgramAdd():
    """Adding another AI program that Nonlinear doesn’t know yet: command, how it talks, warning sentence, what was found."""
    p = Page()
    cmd_field = (
        f'<div><span style="display: block; margin-bottom: 6px; font-weight: 600">Command</span>'
        f'<div style="display: flex; gap: 8px">'
        f'<div role="textbox" aria-label="Command to start this program" style="flex: 1; min-width: 0; box-sizing: border-box; height: 40px; padding: 9px 12px; border: 1px solid var(--acc); border-radius: 8px; background: var(--card); --ko: var(--card); {MONO}; font-size: 14px; line-height: 20px">~/.local/bin/tangle --acp{CARET}</div>'
        f'<button style="{SEC}; height: 40px">Check again</button></div></div>'
    )
    top_fields = f'<div style="display: grid; grid-template-columns: 184px 1fr; gap: 14px">{box("prog-name", "Name", "Tangle")}{cmd_field}</div>'

    acp_label = f'<span style="display: inline-flex; align-items: center; gap: 1px">ACP{info("ACP")}</span>'
    talks = (
        f'<div><span style="display: block; margin-bottom: 7px; font-weight: 600">How it talks</span>'
        f'<div role="radiogroup" aria-label="How this program talks" style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">'
        f'{purpose(True, acp_label, "Chats, works in a project and in goals, and asks before running commands.")}'
        f'{purpose(False, "Only through non", "Claims issues and leaves handoffs from Terminal. No chats inside Nonlinear.")}'
        f'</div></div>'
    )

    warn_box = (
        f'<div role="note" style="display: flex; gap: 11px; padding: 12px 15px 13px; border: 1px solid var(--line); '
        f'border-radius: 9px; background: var(--well); --ko: var(--well); line-height: 1.48">'
        f'<span style="display: flex; padding-top: 2px; color: var(--stuck)">{p.ic("flag", 18)}</span>'
        f'<div style="flex: 1; min-width: 0">'
        f'<p style="margin: 0; text-wrap: pretty"><strong>Nobody has looked at this one. It can do on this Mac what you can do.</strong></p>'
        f'<p style="margin: 4px 0 0; {SMALL}; {MUT}; text-wrap: pretty">Nonlinear removes paid API keys before starting it, as for all programs. Changing the command asks in a Mac window again.</p>'
        f'</div></div>'
    )

    def found_row(ok, label, right_txt):
        ic = p.st("done", 17) if ok else p.ic("close", 15, MUT)
        return (
            f'<li style="display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 0 14px; border-top: 1px solid var(--line)">'
            f'{ic}<span style="flex: 1; min-width: 0; {B if ok else MUT}">{label}</span>'
            f'<span style="{SMALL}; {MUT}; white-space: nowrap">{right_txt}</span></li>'
        )
    found_head = (
        f'<li style="display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 0 14px; background: var(--well); --ko: var(--well)">'
        f'<span style="flex: 1; {MONO}; font-weight: 600">~/.local/bin/tangle</span>'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">Answered in 0.4 sec · checked just now</span></li>'
    )
    found_box = (
        f'<div><span style="display: block; margin-bottom: 6px; font-weight: 600">What was found out about it</span>'
        f'<ul aria-label="What was found out about Tangle" style="{UL}; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'{found_head}'
        f'{found_row(True, "Chats, projects and goals", "Speaks ACP")}'
        f'{found_row(True, "Asks before commands", "Uses Nonlinear’s permission window")}'
        f'{found_row(False, "Doesn’t say how much is used", "Plan and token usage aren’t shown")}'
        f'{found_row(False, "No hooks", "Nonlinear notices its work by its commands")}'
        f'</ul></div>'
    )

    body = f'<div style="padding: 15px 20px 18px; display: flex; flex-direction: column; gap: 14px">{top_fields}{talks}{warn_box}{found_box}</div>'
    d = dialog(
        "Add another program", 650,
        modal_head(p, [("Add an account", "AddCompany.dc.html"), ("Another program", "")],
                   "Add another program",
                   "Typed in the app’s own window, so no page, agent or file in a repository can add or change one.")
        + body
        + footer("Confirmed in a small Mac window before it is saved.", "Cancel", f'<button style="{PRIM}">Add Tangle</button>'),
    )
    return page("Adding another program that Nonlinear doesn’t know", p, accountpage(p) + veil(d, 106))

# ------------------------------------------------ 14. ChatNewOwn (the changed ChatNew)
def ChatNewOwn():
    """Changed New chat picker: On this Mac, then each computer by its name, with Costs money by use where it does."""
    p = Page()
    account = lambda t, used: f'<button aria-haspopup="menu" aria-expanded="false" style="display: flex; align-items: center; gap: 4px; height: 22px; padding: 0 5px; border: 0; border-radius: 6px; background: none; {SMALL}">{t}{DOWN(p, 10)}</button><span style="padding-left: 4px">{used}</span>'

    def mrow(name, note="", on=False, c="--mut", kind="cloud"):
        ic_col = "color: var(--acc)" if kind in ("mac", "link") else MUT
        look = "background: var(--sel); --ko: var(--sel)" if on else "background: none"
        n_col = "--ink" if on and c != "--mut" else c
        return (
            f'<div role="option"{" id=\"model-now\"" if on else ""} aria-selected="{"true" if on else "false"}" '
            f'style="display: flex; align-items: center; gap: 9px; min-height: 30px; box-sizing: border-box; padding: 2px 10px; border-radius: 7px; {look}">'
            f'{p.ic(kind, 16, ic_col)}'
            f'<span style="flex: 1; min-width: 0; font-weight: {700 if on else 500}">{name}</span>'
            f'<span style="{SMALL}; color: var({n_col}); font-weight: {400 if n_col == "--mut" else 600}; white-space: nowrap">{note}</span></div>'
        )
    def grp(name, right, *rows):
        return (
            f'<div role="group" aria-label="{name}">'
            f'<div style="display: flex; align-items: center; min-height: 24px; padding: 0 10px; {SMALL}; {MUT}">'
            f'<span style="flex: 1; font-weight: 600; color: var(--ink)">{name}</span>{right}</div>'
            f'{"".join(rows)}</div>'
        )

    lists = [
        grp("Claude", account("Account 1", "62% of the week used"),
            mrow("Opus 5.6", openrouter.formatModelPrice("plan")),
            mrow("Sonnet 5.6", openrouter.formatModelPrice("plan"))),
        grp("Codex", '<span style="color: var(--prog); font-weight: 600">91% of these 30 days</span>',
            mrow("GPT-6.3-Astra", openrouter.formatModelPrice("plan"))),
        openrouter.picker_group(p),
        f'<div style="margin: 2px 6px 0; border-top: 1px solid var(--line); padding-top: 7px">'
        + grp("On this Mac", "<span>Costs nothing</span>",
              mrow("Gemma 27B", "Splash · Running", kind="mac"),
              mrow("Mistral 24B", "llama.cpp · 14 GB file", kind="mac"),
              mrow("Qwen 32B", "Ollama · Loaded", kind="mac"))
        + '</div>',
        grp("gpu-box", "<span>No cost per request</span>",
            mrow("Qwen 80B", "vLLM · 128K tokens", on=True, kind="link"),
            mrow("Llama 70B", "vLLM · 64K tokens", kind="link")),
        grp("attic", "<span>Home network · Unsealed</span>",
            mrow("Mistral 24B", "llama-server · 32K tokens", kind="link")),
        grp("Ollama", '<span style="color: var(--prog); font-weight: 600">Runs at Ollama · Costs money by use</span>',
            mrow("Qwen 480B", openrouter.formatModelPrice(None), c="--prog", kind="cloud"),
            mrow("DeepSeek V3", openrouter.formatModelPrice(None), c="--prog", kind="cloud")),
        f'<div style="margin: 2px 6px 0; border-top: 1px solid var(--line); padding-top: 7px">'
        + grp("Gemini, in Antigravity", f'<span style="color: var(--prog); font-weight: 600">Not signed in</span><button style="{LINK}; margin-left: 9px">Sign in…</button>')
        + '</div>',
    ]

    find = (
        f'<div style="display: flex; align-items: center; gap: 11px; min-height: 50px; box-sizing: border-box; padding: 0 18px; border-bottom: 1px solid var(--line); font-size: 16px">'
        f'{p.ic("search", 18, MUT)}'
        f'<span role="combobox" aria-label="Which model?" aria-expanded="true" aria-controls="models" aria-activedescendant="model-now" tabindex="0" style="flex: 1">{CARET}<span style="{MUT}">Which model?</span></span>'
        f'{kbd("esc")}</div>'
    )
    left = f'<div role="listbox" id="models" tabindex="0" aria-label="Models" style="max-height: 582px; overflow: auto; flex: 1; min-width: 0; padding: 10px 10px 12px; display: flex; flex-direction: column; gap: 8px">{"".join(lists)}</div>'

    left = (f'<div style="flex: 1; min-width: 0"><div style="padding: 10px 20px 0">{openrouter.price_head()}</div>'
            f'{left}</div>')

    where_note = (
        f'<div role="note" style="display: flex; align-items: flex-start; gap: 9px; padding: 10px 12px; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.45">'
        f'<span style="display: flex; padding-top: 2px; color: var(--acc)">{p.ic("link", 15)}</span>'
        f'<span><strong>Runs on gpu-box.</strong> What you write goes there. No cost per request.</span></div>'
    )
    talk = purpose(True, "Just talk", "It answers. It can’t open files or run anything.")
    job = purpose(False, "Work in a project", "It reads and changes files there, and asks before it runs something.")
    right = (
        f'<div style="flex: 0 0 302px; box-sizing: border-box; padding: 14px 16px 16px; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 10px">'
        f'<h2 style="margin: 0; font-size: 14px; font-weight: 700">What for?</h2>'
        f'<div role="radiogroup" aria-label="What for?" style="display: flex; flex-direction: column; gap: 8px">{talk}{job}</div>'
        f'{where_note}'
        f'<span style="flex: 1"></span>'
        f'<button aria-haspopup="dialog" aria-expanded="false" style="display: flex; align-items: center; gap: 9px; min-height: 34px; padding: 0 10px; border: 1px solid var(--line); border-radius: 9px; background: none; text-align: left">'
        f'{p.ic("display", 16, MUT)}<span style="flex: 1; font-weight: 500">Temperature 0.7</span>{DOWN(p, 12)}</button>'
        f'<div style="display: flex; flex-direction: column; gap: 7px">'
        f'<button style="{PRIM}; justify-content: center; height: 36px">Start Qwen 80B</button>'
        f'<span style="display: flex; align-items: center; justify-content: center; gap: 6px; {SMALL}; {MUT}">{kbd("⏎")} beside the others, {kbd("⇧", "⏎")} as a tab</span>'
        f'</div></div>'
    )
    d = dialog("New chat", 830, find + f'<div style="display: flex">{left}{right}</div>')
    return ch.picker_window(p, "A new chat, with your own models by computer", veil(d, 76))

# ------------------------------------------------ 15. ChatTunesOwn (the changed ChatTunes)
def ChatTunesOwn():
    """Changed Tuning sheet: your own models across Splash, Ollama on this Mac, gpu-box, and Ollama’s cloud (Costs money by use)."""
    p = Page()

    def temp_slider(label, val, at_pct):
        return (
            f'<section>'
            f'<div style="display: flex; align-items: baseline; gap: 8px">'
            f'<h3 style="margin: 0; font-size: 14px; font-weight: 700">Imagination</h3>'
            f'<span style="font-weight: 600; color: var(--acc)">{label}</span>'
            f'<span style="margin-left: auto; {SMALL}; {MUT}; {NUM}">Temperature {val}</span></div>'
            f'<span role="slider" aria-label="Imagination" aria-valuemin="0" aria-valuemax="2" aria-valuenow="{val}" tabindex="0" '
            f'style="position: relative; display: block; height: 22px; margin: 7px 9px 0">'
            f'<span style="position: absolute; left: -9px; right: -9px; top: 6px; height: 10px; border-radius: 5px; background: var(--well); box-shadow: inset 0 0 0 1px var(--line)"></span>'
            f'<span style="position: absolute; left: -9px; width: calc({at_pct}% + 9px); top: 6px; height: 10px; border-radius: 5px 0 0 5px; background: var(--acc)"></span>'
            f'<span style="position: absolute; left: {at_pct}%; top: 2px; width: 18px; height: 18px; margin-left: -9px; border-radius: 9px; background: var(--card); box-shadow: 0 0 0 1.5px var(--acc), 0 1px 4px rgba(10, 14, 20, .25)"></span></span>'
            f'<div style="display: flex; justify-content: space-between; margin-top: 3px; {SMALL}; {MUT}"><span>Sticks to the likely</span><span>Surprises more</span></div>'
            f'</section>'
        )

    def thinks_row(on="A little", text=""):
        sub = f'<p style="margin: 5px 0 0; {SMALL}; line-height: 1.45; {MUT}">{text}</p>' if text else ""
        return (
            f'<section><div style="display: flex; align-items: center; gap: 8px">'
            f'<h3 style="flex: 1; margin: 0; font-size: 14px; font-weight: 700; white-space: nowrap">Thinks first</h3>'
            f'{rad(p, "Thinks first", on, "Off", "A little", "Long", pad=8)}</div>{sub}</section>'
        )

    def max_answer_row(on="No limit"):
        return (
            f'<section><h3 style="margin: 0 0 6px; font-size: 14px; font-weight: 700">Longest answer</h3>'
            f'{rad(p, "Longest answer", on, "Short", "Long", "Other…", "No limit", pad=8)}</section>'
        )

    def model_pick_btn(model_name, place, ic_name, warn=False):
        ic_c = "color: var(--prog)" if warn else "color: var(--acc)" if ic_name in ("mac", "link") else MUT
        return (
            f'<button aria-haspopup="listbox" style="display: flex; align-items: center; gap: 7px; width: 100%; box-sizing: border-box; '
            f'height: 34px; padding: 0 9px 0 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--well); --ko: var(--well); {SMALL}; text-align: left">'
            f'{p.ic(ic_name, 15, ic_c)}'
            f'<span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">'
            f'<strong style="color: var(--ink)">{model_name}</strong> <span style="{MUT}">· {place}</span></span>'
            f'{DOWN(p, 11)}</button>'
        )

    def tune_card(col_title, sub_cap, model_name, place, ic_name, first_part, rest_parts, foot_html, warn=False):
        inst = (
            f'<button style="display: flex; align-items: center; gap: 9px; width: 100%; min-height: 34px; '
            f'padding: 5px 0; border: 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); '
            f'background: none; text-align: left; font-weight: 600">'
            f'{p.ic("write", 15, "color: var(--acc)")}<span style="flex: 1">Custom instructions</span>'
            f'<span style="{SMALL}; font-weight: 400; {MUT}">Add…</span>'
            f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span></button>'
        )
        card_ = (
            f'<div role="dialog" aria-label="Tuning {model_name}" style="--ko: var(--card); box-sizing: border-box; width: 100%; '
            f'border: 1px solid var(--line); border-radius: 12px; background: var(--card); box-shadow: 0 12px 32px rgba(10, 14, 20, .14); '
            f'display: flex; flex-direction: column; flex: 1">'
            f'<div style="display: flex; align-items: center; gap: 8px; padding: 11px 10px 8px 14px">'
            f'<div style="flex: 1; min-width: 0">{model_pick_btn(model_name, place, ic_name, warn)}</div>'
            f'<button style="{QUIET}; height: 26px; {SMALL}">Reset</button></div>'
            f'<div style="flex: 1; padding: 6px 14px 14px; display: flex; flex-direction: column; gap: 12px">'
            f'{first_part}{inst}{rest_parts}'
            f'<div style="margin-top: auto; display: flex; flex-direction: column; gap: 9px">'
            f'<button style="{SEC}; justify-content: center; width: 100%; box-sizing: border-box">Use for new chats with {model_name}</button>'
            f'</div></div>'
            f'<div style="display: flex; gap: 9px; padding: 10px 14px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); border-radius: 0 0 11px 11px; {SMALL}; line-height: 1.45">'
            f'{foot_html}</div></div>'
        )
        return (
            f'<div style="display: flex; flex-direction: column; gap: 9px; min-width: 0">'
            f'<div style="padding: 0 2px"><h2 style="margin: 0; font-size: 16px; font-weight: 700">{col_title}</h2>'
            f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">{sub_cap}</p></div>{card_}</div>'
        )

    fine_btn = (
        f'<button aria-expanded="false" style="display: flex; align-items: center; gap: 9px; width: 100%; min-height: 30px; padding: 0; border: 0; background: none; text-align: left; font-weight: 500">'
        f'{p.ic("display", 16, MUT)}<span style="flex: 1">Everything there is to set… <span style="{SMALL}; font-weight: 400; {MUT}">12 more</span></span>'
        f'<span style="display: flex; {MUT}">{p.ic("chevron", 13)}</span></button>'
    )
    quiet_note = lambda t: f'<p style="margin: 0; {SMALL}; line-height: 1.45; {MUT}; text-wrap: pretty">{t}</p>'

    c1 = tune_card(
        "On this Mac · Splash", "Started by Nonlinear, shut in",
        "Gemma 27B", "On this Mac", "mac",
        thinks_row("A little", "Thinking makes better answers, and slower ones."),
        temp_slider("Imaginative", "1.2", 60) + fine_btn,
        f'{p.ic("mac", 16, "color: var(--acc)")}<span><strong>Stays on this Mac.</strong> Nothing here costs money.</span>',
    )

    c2 = tune_card(
        "On this Mac · Ollama", "Runs already in Ollama",
        "Qwen 32B", "This Mac (Ollama)", "mac",
        thinks_row("A little"),
        temp_slider("Normal", "0.7", 35)
        + max_answer_row()
        + quiet_note("Ollama has fewer tuning options here. How much it keeps in mind is set in Ollama."),
        f'{p.ic("mac", 16, "color: var(--acc)")}<span><strong>Runs on this Mac, in Ollama.</strong> Nothing here costs money.</span>',
    )

    c3 = tune_card(
        "On gpu-box", "Another computer of yours",
        "Qwen 80B", "gpu-box", "link",
        temp_slider("Normal", "0.7", 35),
        max_answer_row()
        + quiet_note("gpu-box accepts imagination and longest answer. Keeps 128,000 tokens in mind."),
        f'{p.ic("link", 16, "color: var(--acc)")}<span><strong>Runs on gpu-box.</strong> What you write goes there. No cost per request.</span>',
    )

    by_use_box = (
        f'<div role="note" style="display: flex; gap: 9px; padding: 9px 11px; border: 1px solid var(--prog); border-radius: 8px; '
        f'background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.42">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("key", 15)}</span>'
        f'<span><strong style="color: var(--prog)">Costs money by use.</strong> {openrouter.formatModelPrice(None)}. Counts toward your account at Ollama. Nonlinear can’t see how much is left.</span></div>'
    )
    c4 = tune_card(
        "Ollama’s cloud", "Listed under Ollama",
        "Qwen 480B", "Ollama’s cloud", "cloud",
        temp_slider("Normal", "0.7", 35),
        by_use_box + max_answer_row(),
        f'{p.ic("cloud", 16, "color: var(--prog)")}<span><strong>Runs at Ollama.</strong> What you write goes there. <strong style="color: var(--prog)">Costs money by use.</strong></span>',
        warn=True,
    )

    head = (
        f'<header><h1 style="margin: 0; font-size: 22px; line-height: 1.2; font-weight: 700">Tuning your own models, by where they run</h1>'
        f'<p style="margin: 4px 0 0; font-size: 15px; {MUT}">Each menu shows only what that program accepts, and where your words go. The model button groups by On this Mac and each computer’s name.</p></header>'
    )
    grid = f'<div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; align-items: stretch">{c1}{c2}{c3}{c4}</div>'
    foot = (
        f'<p style="margin: 0; {SMALL}; {MUT}">Models on llama.cpp show the same full settings as Splash. Models on LM Studio show what LM Studio’s server lists. “Costs money by use” stays in sight wherever a computer bills by request.</p>'
    )
    sheet = f'<main style="flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 20px">{head}{grid}{foot}</main>'
    return wrap("Tuning your own models, by where they run", sheet, p, 1440, 900, "box-sizing: border-box; height: 100vh; overflow: hidden; padding: 30px 28px; display: flex; flex-direction: column")

# ------------------------------------------------ 16. ChatElsewhere (+ Dark, + Small)
def ChatElsewhere(small=False, mode="Light"):
    """A chat with a model elsewhere (gpu-box), and the same chat when gpu-box doesn’t answer with typed text kept."""
    p = Page()

    # Left pane: working chat on gpu-box
    ok_items = [
        ch.said(p, "you", "Turn these notes into a short release checklist for Friday."),
        ch.said(p, "it", "1. Run the full test suite and confirm zero warnings.<br>2. Check that backups restore cleanly on a fresh copy.<br>3. Read the changelog once aloud to catch any jargon."),
        ch.said(p, "you", "Add one line for the Mac’s Local Network permission."),
        ch.said(p, "it", "4. Try connecting to a home computer once and confirm the Local Network prompt shows our wording."),
    ]
    if not small:
        ok_items += [
            ch.said(p, "you", "What should we check first if a home computer doesn’t answer?"),
            ch.said(p, "it", "Check System Settings, Privacy &amp; Security, Local Network, and confirm Nonlinear is turned on. Then check that the other computer is awake."),
        ]
    foot_ok = (
        f'<strong style="color: var(--ink)">Runs on gpu-box. What you write goes there.</strong> '
        + ("" if small else "Just talks. It can’t open files or run anything.")
    )
    left_pane = own_chat_pane(
        p, "own_gpu_ok", "gpu-box", ok_items, foot_ok, ("Qwen 80B", "Normal"),
        now=True, small=small, bottom=False,
    )

    # Right pane: same computer when gpu-box doesn't answer (what was typed stays, Send is gray)
    btn = lambda t, prim=False: f'<button style="{PRIM if prim else SEC}; height: {28 if small else 30}px; padding: 0 {9 if small else 11}px; {SMALL}">{t}</button>'
    halt_txt = (
        "No answer since 2:18 PM (14 min ago). What you wrote stays here. Nothing switches by itself."
        if small else
        "No answer since today at 2:18 PM (14 minutes ago). What you wrote stays here and hasn’t been sent. Nonlinear never switches to another model, an account or a key by itself."
    )
    away_card = halt(
        p, "away", "--prog",
        "gpu-box doesn’t answer",
        halt_txt,
        btn("Try again", True),
        btn("Choose another…" if small else "Go on with another model…"),
    )
    away_items = [
        ch.said(p, "you", "Can you look over these two lines for the update notice? “Nonlinear now syncs automatically with your other computers. No setup needed.”"),
        ch.said(p, "it", "“Updates by itself” reads more warmly than “syncs automatically”. The second line isn’t quite true either, because you still add each computer once."),
        away_card,
    ]
    if not small:
        away_items = [
            ch.said(p, "you", "Help me keep this release note plain and short. One person new to programming will read it."),
            ch.said(p, "it", "Happy to. Paste your draft and I’ll point out any stiff wording or promises that go too far."),
        ] + away_items
    foot_away = (
        f'<strong style="color: var(--ink)">Runs on gpu-box. What you write goes there.</strong>'
        + ("" if small else " Nothing goes anywhere else while it’s away.")
    )
    typed_kept = "Rewrite both lines so they are honest." if small else "Rewrite both lines so they are short and honest."
    right_pane = own_chat_pane(
        p, "own_gpu_away", "gpu-box · No answer", away_items, foot_away, ("Qwen 80B", "Normal"),
        now=False, text=typed_kept, small=small, bottom=False, off=True,
    )

    # Custom tab bar showing these two chats
    keys_ = ("own_gpu_ok", "own_gpu_away") if small else ("own_gpu_ok", "own_gpu_away", "merino", "wool")
    tab_bar = ch.tabs(p, ("own_gpu_ok", "own_gpu_away"), "own_gpu_ok", small=False, states={"wool": "writes"}, keys=keys_)
    if small:
        tab_bar = tab_bar.replace("padding: 9px 12px", "padding: 7px 10px").replace("min-height: 52px", "min-height: 46px")
    body = tab_bar + ch.panes(left_pane, right_pane, a=49 if small else 50)
    return page("A chat with a model elsewhere, and when gpu-box doesn’t answer", p, sidebar(p, "chats", small, chats=0) + main(body), small, mode=mode)

# ------------------------------------------------ 17. ChatBigOwn (the changed ChatBig)
def ChatBigOwn():
    """Changed before-a-big-model-starts dialog: names what another engine (Ollama) holds in memory, with Unload. Only for models on this Mac."""
    p = Page()
    mem_bar = (
        f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 13px; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}; {NUM}">'
        f'<span><strong>This Mac:</strong> 64 GB memory · 18 GB free now</span>'
        f'<span style="{MUT}">Only asked for models on this Mac</span></div>'
    )
    def bullet(ic, text_html):
        return (
            f'<li style="display: flex; gap: 11px; align-items: flex-start; line-height: 1.48">'
            f'<span style="display: flex; padding-top: 2px">{ic}</span>'
            f'<span style="flex: 1; min-width: 0; text-wrap: pretty">{text_html}</span></li>'
        )
    ollama_row = (
        f'<li style="display: flex; align-items: flex-start; gap: 12px; padding: 11px 13px 12px; '
        f'border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("mac", 18)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.45">'
        f'<strong>Ollama holds Qwen 32B (20 GB in memory).</strong>'
        f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}; text-wrap: pretty">Another program on this Mac may be using it. Nonlinear never unloads Ollama’s models by itself.</span>'
        f'</div>'
        f'<button style="{SEC}; flex: none; height: 30px; padding: 0 11px; {SMALL}">Unload</button></li>'
    )
    items = (
        f'<ul style="{UL}; display: flex; flex-direction: column; gap: 12px">'
        f'{bullet(p.ic("mac", 18, "color: var(--acc)"), "<strong>It is big.</strong> Qwen 80B takes 45 GB on disk, leaving less than <span style=\"white-space: nowrap\">8 GB free</span> for your builds.")}'
        f'{ollama_row}'
        f'{bullet(p.ic("crew", 18, MUT), "<strong>3 agents are working.</strong> Merino, Shetland and Weld are building and testing. What they run may get slow, or fail.")}'
        f'{bullet(p.ic("moon", 18, MUT), "<strong>Gemma 27B (Splash) stops.</strong> One model runs at a time on this Mac. Its chats stay, and it can start again.")}'
        f'</ul>'
    )
    remote_note = (
        f'<p style="margin: 0 2px; {SMALL}; line-height: 1.45; {MUT}">'
        f'Models on your other computers (such as gpu-box) never show this question.</p>'
    )
    body = f'<div style="padding: 13px 20px 18px; display: flex; flex-direction: column; gap: 14px">{mem_bar}{items}{remote_note}</div>'
    d = dialog(
        "Start Qwen 80B on this Mac?", 590,
        title("Start Qwen 80B on this Mac?", "Splash · Checking memory before starting.")
        + body
        + footer("Change this limit under Your own models.", "Not now",
                 f'<button style="{SEC}">Use Gemma 27B</button><button style="{PRIM}">Start it</button>'),
    )
    under = sidebar(p, "chats", chats=1) + main(ch.tabs(p, ("merino", "second", "wool"), "merino") + ch.panes(ch.merino(p), ch.second(p), ch.wool(p)))
    return page("Before a big model starts on this Mac", p, under + veil(d, 118))

# ------------------------------------------------ 18. OwnLine (somebody waits: chat, agent, page)
def OwnLine():
    """Waiting in line on gpu-box, shown in all three places at once: in a chat, at an agent, and on Your own models."""
    p = Page()

    # 1. In a chat (top-left)
    wait_card = (
        f'<li role="status" style="display: flex; align-items: flex-start; gap: 11px; padding: 11px 13px 12px; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well); line-height: 1.45">'
        f'<span style="display: flex; padding-top: 2px; color: var(--acc)">{p.ic("away", 18)}</span>'
        f'<div style="flex: 1; min-width: 0">'
        f'<strong>Waits for gpu-box. Next up.</strong>'
        f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">4 answers are finishing now. Your chat goes first, ahead of 2 waiting agent tasks. Nobody is cut off mid-answer.</span>'
        f'</div>'
        f'<button style="{SEC}; flex: none; height: 28px; padding: 0 10px; {SMALL}">Cancel</button></li>'
    )
    you_waits = (
        f'<li style="align-self: flex-end; max-width: 82%; text-align: right">'
        f'<span style="display: inline-block; padding: 8px 12px 9px; border-radius: 12px 12px 3px 12px; background: var(--soft); --ko: var(--soft); font-size: 14px; line-height: 1.45; text-align: left">Rewrite these three error sentences in plain English.</span>'
        f'<span style="display: block; margin-top: 3px; {SMALL}; {MUT}">Waits for gpu-box</span></li>'
    )
    chat_box = (
        f'<div style="border: 1px solid var(--line); border-radius: 12px; overflow: hidden; display: flex; height: 314px; background: var(--panel); --ko: var(--panel)">'
        f'{own_chat_pane(p, "own_wait", "gpu-box", [you_waits, wait_card], "<strong style=\"color: var(--ink)\">Runs on gpu-box. What you write goes there.</strong>", ("Qwen 80B", "Normal"), now=True, bottom=False)}'
        f'</div>'
    )

    # 2. At an agent (bottom-left)
    agent_card = (
        f'<div style="--ko: var(--card); border: 1px solid var(--line); border-radius: 12px; background: var(--card); padding: 16px 18px 17px; display: flex; flex-direction: column; gap: 12px">'
        f'<div style="display: flex; align-items: center; gap: 12px">'
        f'{p.av("Cormo", 40)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
        f'<div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">'
        f'<span style="font-size: 16px; font-weight: 700">Cormo</span>'
        f'<span style="{SMALL}; {MUT}">Qwen 80B · gpu-box</span></div>'
        f'<span style="{SMALL}; {MUT}">NON-35 · {ISS[35][2]}</span></div>'
        f'{pill(p.ic("away", 14, MUT) + "Waiting in line", "well")}</div>'
        f'<div style="display: flex; align-items: flex-start; gap: 10px; padding: 11px 14px; border-radius: 9px; background: var(--well); --ko: var(--well); line-height: 1.48">'
        f'<span style="display: flex; padding-top: 2px; color: var(--acc)">{p.ic("away", 17)}</span>'
        f'<div style="flex: 1; min-width: 0">'
        f'<strong>Waits for gpu-box. 2 are before it.</strong>'
        f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">1 chat of yours and 1 helper task (Weld) are ahead in line. A wait in line isn’t hanging, and Cormo’s claim doesn’t run out while waiting.</span>'
        f'</div></div>'
        f'<div style="display: flex; align-items: center; justify-content: space-between; {SMALL}; {MUT}">'
        f'<span>In Crew, on NON-35 and in On shift now</span>'
        f'<a href="OwnModels.dc.html" style="{LINK}; {SMALL}">Open Your own models</a></div>'
        f'</div>'
    )

    # 3. On the page Your own models (right column)
    gpu_head = (
        f'<div style="display: flex; align-items: flex-start; gap: 11px; padding: 12px 16px 11px; background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; padding-top: 2px">{p.st("done", 18)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.4">'
        f'<div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 9px">'
        f'<span style="font-size: 15px; font-weight: 700">gpu-box</span>'
        f'<span style="{MONO}; {MUT}">{GPU_ADDR}</span></div>'
        f'<span style="display: block; {SMALL}; color: var(--ink)"><strong>4 of 4 busy</strong> · 3 waiting in line · Runs on gpu-box. What you write goes there.</span>'
        f'</div></div>'
    )
    def qrow(lead, who_html, model_name, right_txt, hi=False, first=False):
        bg = "; background: var(--soft); --ko: var(--soft)" if hi else ""
        return (
            f'<li style="display: flex; align-items: center; gap: 11px; min-height: 44px; padding: 6px 16px'
            f'{"" if first else "; border-top: 1px solid var(--line)"}{bg}">'
            f'<span style="flex: none; width: 26px; display: flex; justify-content: center">{lead}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.35">{who_html}'
            f'<span style="display: block; {SMALL}; {MUT}">{model_name}</span></div>'
            f'<span style="flex: none; {SMALL}; {"font-weight: 600; color: var(--ink)" if hi else MUT}; white-space: nowrap">{right_txt}</span></li>'
        )
    sub_hdr = lambda t: f'<li style="padding: 7px 16px; border-top: 1px solid var(--line); background: var(--panel); --ko: var(--panel); {SMALL}; font-weight: 700; {MUT}">{t}</li>'
    num_badge = lambda n: f'<span style="width: 22px; height: 22px; border-radius: 11px; border: 1px solid var(--line); background: var(--card); display: grid; place-items: center; {SMALL}; font-weight: 700">{n}</span>'

    page_card = card([
        f'<li>{gpu_head}</li>',
        sub_hdr("Running now (4 of 4)"),
        qrow(p.ic("comment", 17, "color: var(--acc)"), f'<span style="{B}">Your chat: Release checklist</span>', "Qwen 80B", "Writing", first=True),
        qrow(p.av("Merino", 24), f'<span style="{B}">Merino</span> <span style="{SMALL}; {MUT}">helper · NON-14</span>', "Qwen 80B", "Running"),
        qrow(p.av("Shetland", 24), f'<span style="{B}">Shetland</span> <span style="{SMALL}; {MUT}">helper · NON-12</span>', "Qwen 80B", "Running"),
        qrow(p.av("Bobbin", 24), f'<span style="{B}">Bobbin</span> <span style="{SMALL}; {MUT}">crew · NON-30</span>', "Llama 70B", "Running"),
        sub_hdr("Waiting in line (3)"),
        qrow(num_badge(1), f'<span style="{B}">Your chat: Error wording</span>', "Qwen 80B · Owner’s chats go first", "Next up", hi=True, first=True),
        qrow(num_badge(2), f'<span style="{B}">Weld</span> <span style="{SMALL}; {MUT}">helper · NON-21</span>', "Qwen 80B", "1 before it"),
        qrow(num_badge(3), f'<span style="{B}">Cormo</span> <span style="{SMALL}; {MUT}">crew · NON-35</span>', "Qwen 80B", "2 before it"),
        f'<li style="display: flex; align-items: center; gap: 10px; padding: 10px 16px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well); {SMALL}; {MUT}">'
        f'<span style="flex: 1">This Mac and attic have lines of their own and aren’t held up. Change “4 at once” under More options.</span></li>',
    ], "Queue on gpu-box")

    sec_label = lambda num, t, sub: f'<div style="padding: 0 2px"><h2 style="margin: 0; font-size: 15px; font-weight: 700">{num}. {t}</h2><p style="margin: 2px 0 0; {SMALL}; {MUT}">{sub}</p></div>'
    left_col = (
        f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 16px">'
        f'<div style="display: flex; flex-direction: column; gap: 7px">{sec_label(1, "In a chat", "Your chat goes ahead of helpers and crew as soon as one finishes.")}{chat_box}</div>'
        f'<div style="display: flex; flex-direction: column; gap: 7px">{sec_label(2, "At an agent", "Says how many are before it. Never counted as hanging or stuck.")}{agent_card}</div>'
        f'</div>'
    )
    other_lines = card([
        f'<li style="display: flex; align-items: center; gap: 10px; padding: 9px 15px; {SMALL}">'
        f'{p.ic("mac", 16, "color: var(--acc)")}'
        f'<span style="flex: 1"><strong style="color: var(--ink)">This Mac</strong> <span style="{MUT}">· Gemma 27B (Splash) · 1 of 1 busy</span></span>'
        f'<span style="{MUT}; white-space: nowrap">Line of its own</span></li>',
        f'<li style="display: flex; align-items: center; gap: 10px; padding: 9px 15px; border-top: 1px solid var(--line); {SMALL}">'
        f'{p.st("done", 16)}'
        f'<span style="flex: 1"><strong style="color: var(--ink)">attic</strong> <span style="{MUT}">· Mistral 24B · 0 of 4 busy</span></span>'
        f'<span style="color: var(--done); font-weight: 600; white-space: nowrap">Free now</span></li>',
    ], "Other computers aren’t held up")
    right_col = (
        f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px">'
        f'<div style="display: flex; flex-direction: column; gap: 7px">{sec_label(3, "On Your own models", "Each computer has a line of its own (4 at once at first).")}{page_card}</div>'
        f'{other_lines}</div>'
    )
    head = (
        f'<header><h1 style="margin: 0; font-size: 22px; line-height: 1.2; font-weight: 700">When a computer is busy: waiting in line</h1>'
        f'<p style="margin: 4px 0 0; font-size: 15px; {MUT}">Your chats go first, then helpers and the crew in order. Nobody is cut off mid-answer.</p></header>'
    )
    sheet = f'<main style="flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 18px">{head}<div style="display: flex; gap: 24px; align-items: flex-start">{left_col}{right_col}</div></main>'
    return wrap("Waiting in line for a computer", sheet, p, 1440, 900, "box-sizing: border-box; height: 100vh; overflow: hidden; padding: 26px 32px; display: flex; flex-direction: column")

# ------------------------------------------------ 19. AgentRunsOnOwn (+ Dark, + Small)
def AgentRunsOnOwn(small=False, mode="Light"):
    """Runs on in New agent / at an agent: AI accounts, then Your own models apart by computer;
    after choosing one: where it runs, small-context warning + Use it anyway, Runs in (Codex / Claude Code),
    Somebody checks its work vs It works alone, and the three rights (off)."""
    p = Page()
    pad_outer = "7px 14px 7px" if small else "14px 28px 14px"

    # Top agent header bar
    crumb = (
        f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: {5 if small else 10}px">'
        f'<a href="CrewWork.dc.html" style="{MUT}; white-space: nowrap">Crew</a>'
        f'<span style="display: flex; {MUT}">{p.ic("chevron", 12)}</span>'
        f'{p.av("Cormo", 24 if small else 28)}'
        f'<h2 style="margin: 0; font-size: {16 if small else 18}px; font-weight: 700; white-space: nowrap">New agent: Cormo</h2>'
        f'<span style="{SMALL}; {MUT}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{"· Choose Runs on" if small else "· Choose an account or one of your own models"}</span>'
        f'</div>'
    )

    # Left column: Runs on picker (AI accounts, then Your own models apart from them, by computer)
    def pick_row(name, sub, on=False, ic="", warn_sub=False, single=False):
        bg = "background: var(--soft); --ko: var(--soft); font-weight: 700" if on else "background: none"
        lead = f'<span style="display: flex; flex: none">{ic}</span>' if ic else ""
        sub_c = "color: var(--prog); font-weight: 600" if (warn_sub and not on) else MUT
        chk = f'<span style="display: flex; color: var(--acc); flex: none">{p.ic("check", 14)}</span>' if on else ""
        if single:
            return (
                f'<div role="option" aria-selected="{"true" if on else "false"}" style="display: flex; align-items: center; gap: 6px; padding: 3px 8px; border-radius: 6px; line-height: 1.32; {bg}">'
                f'{lead}<span style="flex: 1; min-width: 0; font-size: 13px; font-weight: {700 if on else 500}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span>'
                f'<span style="flex: none; {SMALL}; {sub_c}; white-space: nowrap">{sub}</span>{chk}</div>'
            )
        pad_r = "4px 8px" if small else "5px 10px"
        sub_h = f'<span style="display: block; {SMALL}; {sub_c}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{sub}</span>' if sub else ""
        return (
            f'<div role="option" aria-selected="{"true" if on else "false"}" style="display: flex; align-items: center; gap: 8px; padding: {pad_r}; border-radius: 7px; line-height: 1.3; {bg}">'
            f'{lead}<span style="flex: 1; min-width: 0"><span style="display: block; font-size: {13 if small else 14}px; font-weight: {700 if on else 500}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span>{sub_h}</span>{chk}</div>'
        )
    sec_lbl = lambda t, top=0: f'<div style="padding: {top}px 8px 2px; {SMALL}; font-weight: 700; color: var(--ink)">{t}</div>'
    comp_lbl = lambda t: f'<div style="padding: {"4px 8px 1px" if small else "5px 9px 1px"}; {SMALL}; font-weight: 600; {MUT}">{t}</div>'

    if small:
        acct_rows = [
            pick_row(ONE, "62%", ic=p.ic("cloud", 14, MUT), single=True),
            pick_row(TWO, "33%", ic=p.ic("cloud", 14, MUT), single=True),
            pick_row(CODEX, "91%", ic=p.ic("cloud", 14, MUT), single=True),
            f'<div style="padding: 2px 8px; {SMALL}; {MUT}">Gemini, GLM</div>',
        ]
        own_rows = (
            comp_lbl("On this Mac")
            + pick_row("Gemma 27B", "48K", ic=p.ic("mac", 14, MUT), single=True)
            + comp_lbl("gpu-box")
            + pick_row("Qwen 80B", "128K", ic=p.ic("link", 14, MUT), single=True)
            + pick_row("Mistral 24B", "vLLM · 32K", on=True, ic=p.ic("link", 14, "color: var(--acc)"))
            + comp_lbl("attic")
            + pick_row("Mistral 24B", "32K", ic=p.ic("link", 14, MUT), single=True)
            + comp_lbl("Ollama")
            + pick_row("Qwen 480B", openrouter.formatModelPrice(None), ic=p.ic("cloud", 14, "color: var(--prog)"), warn_sub=True)
        )
    else:
        acct_rows = [
            pick_row(ONE, "62% of week", ic=p.ic("cloud", 14, MUT)),
            pick_row(TWO, "33% of week", ic=p.ic("cloud", 14, MUT)),
            pick_row(CODEX, "91% of 30 days", ic=p.ic("cloud", 14, MUT)),
            pick_row(GEMINI, "40% of 5 hours", ic=p.ic("cloud", 14, MUT)),
            pick_row(GLM, "Plan key", ic=p.ic("key", 14, MUT)),
        ]
        own_rows = (
            comp_lbl("On this Mac")
            + pick_row("Gemma 27B", "Splash · 48K", ic=p.ic("mac", 14, MUT))
            + pick_row("Qwen 32B", "Ollama · 32K", ic=p.ic("mac", 14, MUT))
            + comp_lbl("gpu-box")
            + pick_row("Qwen 80B", "vLLM · 128K", ic=p.ic("link", 14, MUT))
            + pick_row("Mistral 24B", "vLLM · 32K", on=True, ic=p.ic("link", 14, "color: var(--acc)"))
            + comp_lbl("attic")
            + pick_row("Mistral 24B", "llama-server · 32K", ic=p.ic("link", 14, MUT))
            + comp_lbl("Ollama")
            + pick_row("Qwen 480B", openrouter.formatModelPrice(None), ic=p.ic("cloud", 14, "color: var(--prog)"), warn_sub=True)
        )

    acct_rows.append(comp_lbl("OpenRouter") + pick_row(openrouter.FEATURED[0],
                     openrouter.formatModelPrice(openrouter.FEATURED[5]), single=not small))
    left_w = 224 if small else 290
    left_col = (
        f'<section aria-label="Runs on" style="flex: 0 0 {left_w}px; min-width: 0; max-height: 100%; box-sizing: border-box; border: 1px solid var(--line); '
        f'border-radius: 10px; background: var(--card); --ko: var(--card); padding: {"6px 5px" if small else "8px 7px"}; '
        f'display: flex; flex-direction: column; overflow: hidden">'
        f'{openrouter.price_head()}<div role="listbox" tabindex="0" aria-label="Accounts and models" style="overflow: auto">'
        f'{sec_lbl("AI accounts")}'
        f'{"".join(acct_rows)}'
        f'<div style="margin: {"5px 4px 4px" if small else "9px 4px 7px"}; border-top: 1.5px solid var(--line)"></div>'
        f'{sec_lbl("Your own models")}'
        f'{own_rows}'
        f'</div></section>'
    )

    # Right column: settings after choosing Mistral 24B on gpu-box
    where_line = (
        f'<div style="display: flex; align-items: center; gap: 8px; line-height: 1.38">'
        f'{p.ic("link", 16, "color: var(--acc)")}'
        f'<span style="font-size: {13 if small else 14}px"><strong>Runs on gpu-box. What it reads of the project goes there.</strong></span></div>'
    )
    small_ctx = (
        f'<div style="display: flex; align-items: center; gap: 9px; margin-top: {5 if small else 8}px; padding-top: {5 if small else 8}px; border-top: 1px solid var(--line); line-height: 1.38">'
        f'<span style="display: flex; flex: none; color: var(--prog)">{p.ic("away", 16)}</span>'
        f'<div style="flex: 1; min-width: 0; {SMALL}">'
        f'<strong style="color: var(--prog)">32,000 tokens: it forgets the beginning of long work.</strong> '
        f'<span style="{MUT}">{"Under 64,000. Change on gpu-box." if small else "Codex needs 64,000 tokens or more. Change how much it keeps in mind on gpu-box."}</span></div>'
        f'<label style="flex: none; display: inline-flex; align-items: center; gap: 6px; {SMALL}; font-weight: 600; white-space: nowrap">'
        f'{realtick(p, True, "Use it anyway", 16)}Use it anyway</label></div>'
    )
    top_note = (
        f'<section aria-label="Where it runs and context size" style="padding: {"6px 10px" if small else "12px 15px"}; '
        f'border: 1px solid var(--line); border-radius: 10px; background: var(--well); --ko: var(--well)">'
        f'{where_line}{small_ctx}</section>'
    )

    # Runs in: Codex (chosen) vs Claude Code (gray with reason + Anthropic doesn't support this)
    def prog_card(on, name, sub, disabled=False):
        pad_c = "6px 9px 6px" if small else "10px 12px 11px"
        if disabled:
            return (
                f'<div role="radio" aria-checked="false" aria-disabled="true" tabindex="-1" style="padding: {pad_c}; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); display: flex; gap: 8px; align-items: flex-start">'
                f'<span style="display: flex; padding-top: 1px; {MUT}">{p.ic("blocked", 16)}</span>'
                f'<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="display: block; font-size: {13 if small else 14}px; font-weight: 700; {MUT}">{name}</span>'
                f'<span style="display: block; margin-top: 2px; {SMALL}; {MUT}">{sub}</span></span></div>'
            )
        look = "border: 1px solid var(--acc); background: var(--soft); --ko: var(--soft)" if on else "border: 1px solid var(--line); background: var(--card); --ko: var(--card)"
        return (
            f'<div role="radio" aria-checked="{"true" if on else "false"}" tabindex="{0 if on else -1}" style="padding: {pad_c}; {look}; border-radius: 9px; display: flex; gap: 8px; align-items: flex-start">'
            f'{ring(on)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="display: block; font-size: {13 if small else 14}px; font-weight: 700">{name}</span>'
            f'<span style="display: block; margin-top: 2px; {SMALL}; {"" if on else MUT}">{sub}</span></span></div>'
        )
    runs_in = (
        f'<div><span style="display: block; margin-bottom: {4 if small else 6}px; font-size: {13 if small else 14}px; font-weight: 700">Runs in</span>'
        f'<div role="radiogroup" aria-label="Runs in" style="display: grid; grid-template-columns: 1fr 1fr; gap: {8 if small else 10}px">'
        f'{prog_card(True, "Codex", "Fits gpu-box. Chosen first if both fit.")}'
        f'{prog_card(False, "Claude Code", "gpu-box doesn’t speak its form. Anthropic doesn’t support this.", disabled=True)}'
        f'</div></div>'
    )

    # Somebody checks its work vs It works alone
    checker_pick = (
        f'<button aria-haspopup="listbox" aria-expanded="false" style="{SEC}; height: {26 if small else 30}px; padding: 0 8px 0 9px; {SMALL}; font-weight: 500">'
        f'{p.av("Merino", 18)}<span>Merino</span><span style="{MUT}">Claude</span>{DOWN(p, 11)}</button>'
    )
    check_card = (
        f'<div style="padding: {"6px 9px 6px" if small else "10px 13px 11px"}; border: 1px solid var(--acc); border-radius: 9px; background: var(--soft); --ko: var(--soft); display: flex; align-items: center; gap: 9px">'
        f'<div role="radio" aria-checked="true" tabindex="0" style="flex: 1; display: flex; align-items: center; gap: 9px">'
        f'{ring(True).replace("margin-top: 1px; ", "")}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="font-size: {13 if small else 14}px; font-weight: 700">Somebody checks its work</span>'
        f'<span style="display: block; {SMALL}">{"Gives it work and checks everything first." if small else "Merino gives it work and checks everything before you do."}</span></span>'
        f'</div>{checker_pick}</div>'
    )
    alone_sub = (
        "Follows team “Who checks an agent’s work”. Small models make more mistakes."
        if small else
        "Follows the team’s “Who checks an agent’s work” setting. Small models make more mistakes; where nobody checks, each finished issue says “Nobody checked this”."
    )
    alone_card = (
        f'<div style="padding: {"6px 9px 6px" if small else "10px 13px 11px"}; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card)">'
        f'<div role="radio" aria-checked="false" tabindex="-1" style="display: flex; align-items: flex-start; gap: 9px">'
        f'{ring(False)}'
        f'<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="font-size: {13 if small else 14}px; font-weight: 700">It works alone</span>'
        f'<span style="display: block; {SMALL}; {MUT}">{alone_sub}</span></span>'
        f'</div></div>'
    )
    proof_ref = (
        "" if small else
        f'<a href="WhoChecks.dc.html" style="{LINK}; {SMALL}">Team setting: Another kind of model</a>'
    )
    oversight = (
        f'<div><div style="display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: {3 if small else 6}px">'
        f'<span style="font-size: {13 if small else 14}px; font-weight: 700">Who checks an agent’s work</span>{proof_ref}</div>'
        f'<div role="radiogroup" aria-label="Who checks an agent’s work" style="display: flex; flex-direction: column; gap: {5 if small else 8}px">'
        f'{check_card}{alone_card}</div></div>'
    )

    # Three rights, all off, always in sight
    def right_row(name, note="", first=False):
        pad_r = "3px 10px 3px 11px" if small else "8px 12px 8px 14px"
        sub_h = f'<span style="display: block; {SMALL}; {MUT}">{note}</span>' if note else ""
        sw = switch(False, "Off")
        if small:
            sw = sw.replace("height: 32px; padding: 0 6px", f"height: 22px; padding: 0; {SMALL}")
        return (
            f'<li style="display: flex; align-items: center; gap: 10px; padding: {pad_r}{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.3"><span style="font-size: {13 if small else 14}px; {B}">{name}</span>{sub_h}</span>'
            f'<span style="flex: none">{sw}</span></li>'
        )
    rights = (
        f'<div><span style="display: block; margin-bottom: {3 if small else 6}px; font-size: {13 if small else 14}px; font-weight: 700">More rights (off at first)</span>'
        + card([
            right_row("May lead (main agent or orchestrator)", "" if small else "Small models make more mistakes, and some don’t stop at anything.", True),
            right_row("May work in goals"),
            right_row("May check others’ work", "A small model often calls wrong work right."),
        ], "Rights for Cormo")
        + '</div>'
    )

    right_col = (
        f'<div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: {5 if small else 13}px">'
        f'{top_note}{runs_in}{oversight}{rights}</div>'
    )

    act_bar = (
        f'<div style="display: flex; align-items: center; gap: 10px; margin-top: {6 if small else 14}px; padding-top: {6 if small else 12}px; border-top: 1px solid var(--line)">'
        f'<span style="flex: 1; min-width: 0; {SMALL}; {MUT}">{"Confirmed in a Mac window." if small else "Confirmed in a small Mac window. You can change any of this at Cormo later."}</span>'
        f'<button style="{SEC}; height: {28 if small else 32}px; {SMALL if small else ""}">Cancel</button>'
        f'<button style="{PRIM}; height: {28 if small else 32}px; {SMALL if small else ""}">Add Cormo</button></div>'
    )

    body = (
        f'<div style="flex: 1; min-height: 0; overflow: hidden; display: flex; justify-content: center; padding: {pad_outer}">'
        f'<div style="width: {700 if small else 960}px; max-width: 100%; display: flex; flex-direction: column">'
        f'{crumb}'
        f'<div style="flex: 1; min-height: 0; display: flex; gap: {12 if small else 20}px; align-items: flex-start">{left_col}{right_col}</div>'
        f'{act_bar}</div></div>'
    )
    return page("Runs on: choosing one of your own models", p, crew_own_frame(p, "crew", body, small), small, extra_css=TICKS, mode=mode)

# ------------------------------------------------ 20. NobodyChecked
def NobodyChecked():
    """At an issue finished by a model that works alone: Nobody checked this, with Ask somebody to check it…"""
    p = Page()
    notice = (
        f'<section role="status" aria-label="Nobody checked this" style="flex: none; display: flex; align-items: flex-start; gap: 13px; '
        f'padding: 14px 16px 15px; border: 1px solid var(--prog); border-radius: 10px; background: var(--card); --ko: var(--card); '
        f'box-shadow: inset 3px 0 0 var(--prog)">'
        f'<span style="display: flex; padding-top: 2px; color: var(--prog)">{p.ic("flag", 20)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<h2 style="margin: 0; font-size: 16px; font-weight: 700">Nobody checked this</h2>'
        f'<p style="margin: 4px 0 0; max-width: 64ch; text-wrap: pretty">'
        f'Cormo finished this on Qwen 80B (gpu-box) with “It works alone” turned on. Nobody looked at the work before it was marked done.</p>'
        f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 9px; margin-top: 12px">'
        f'<button style="{PRIM}; height: 32px">Ask somebody to check it…</button>'
        f'<button style="{SEC}; height: 32px">Check it myself</button>'
        f'</div></div></section>'
    )
    desc = "When a window closes before a comment or a new issue is saved, keep what was typed as a draft so it appears again next time."
    means_rows = [
        iss_mod.meansline(p, True, "Closing a window mid-comment keeps the draft on reload", "Shown by Cormo (Qwen 80B on gpu-box), 24 min ago"),
        iss_mod.meansline(p, True, "Quitting Nonlinear twice within a minute saves unsaved edits into drafts", "Shown by Cormo (Qwen 80B on gpu-box), 21 min ago"),
    ]
    means_sec = f'<section>{iss_mod.head("Done means", "2 of 2 shown by Cormo. Nobody checked them.", iss_mod.add(p, "Add a line"))}{iss_mod.ul(means_rows)}</section>'

    pr_ic = f'<span style="width: 22px; display: flex; justify-content: center">{p.ic("pr", 18, MUT)}</span>'
    act_items = [
        iss_mod.day_("Today"),
        iss_mod.small_(p, "Cormo", "Cormo claimed it, on Qwen 80B (gpu-box)", "1:45 PM"),
        iss_mod.small_(p, "", "Pull request 38 was merged", "2:12 PM", pr_ic),
        iss_mod.small_(p, "Cormo", "Cormo finished it (works alone, nobody checked)", "2:14 PM"),
    ]
    left = [
        iss_mod.top_(p, False, 24, "", desc, part=False),
        notice,
        means_sec,
        iss_mod.activity(p, act_items),
    ]

    cormo_card = iss_mod.has(
        p, False, p.av("Cormo", 44), "Cormo finished this",
        "Qwen 80B on gpu-box · 18 min ago",
        "Cormo runs with “It works alone”. What it read of the project went to gpu-box.",
    )
    q = lambda k, v: iss_mod.prop(k, v)
    frows = [
        q("Status", iss_mod.value(p.st("done") + "Done")),
        q("Priority", iss_mod.value(p.pri("medium") + "Medium")),
        q("Owner", iss_mod.value(p.av("Cormo", 20) + "Cormo")),
        q("Project", iss_mod.value(wave("--prog", 17) + "Claims and status")),
        q("Ran on", iss_mod.value(p.ic("link", 15, "color: var(--acc)") + "Qwen 80B · gpu-box")),
        q("Checked by", f'<span style="font-weight: 600; color: var(--prog)">Nobody (worked alone)</span>'),
        q("Time spent", '<span style="font-weight: 500">29 min</span>'),
    ]
    right = [cormo_card, f'<dl style="margin: 0; display: flex; flex-direction: column">{"".join(frows)}</dl>', f'<section>{ny.pull(p, 38, "Merged", [])}</section>']
    return page("At an issue: nobody checked this", p, sidebar(p, "board", chats=0) + main(iss_mod.whole(p, iss_mod.crumb(p, 24), left, right, False)))

# ------------------------------------------------ 21. HelperMoves
def HelperMoves():
    """Another model becomes the helper, and it runs elsewhere: names the 4 agents and lets you turn it off for some."""
    p = Page()
    def side_box(tag, name, sub, active=False):
        edge = "border: 1.5px solid var(--acc); background: var(--soft); --ko: var(--soft)" if active else "border: 1px solid var(--line); background: var(--well); --ko: var(--well)"
        return (
            f'<div style="flex: 1; min-width: 0; box-sizing: border-box; padding: 10px 13px 11px; border-radius: 9px; {edge}; line-height: 1.38">'
            f'<span style="{SMALL}; {MUT}">{tag}</span>'
            f'<div style="font-size: 15px; font-weight: 700; margin-top: 1px">{name}</div>'
            f'<span style="display: block; {SMALL}; {"color: var(--ink)" if active else MUT}">{sub}</span></div>'
        )
    pair = (
        f'<div style="display: flex; align-items: center; gap: 10px">'
        f'{side_box("Helper now", "Gemma 27B", "Splash · Stays on this Mac.")}'
        f'<span style="display: flex; flex: none; {MUT}">{p.ic("chevron", 18)}</span>'
        f'{side_box("New helper", "Qwen 80B", "gpu-box · Runs on gpu-box.", True)}</div>'
    )

    agents = [
        ("Merino", ONE, "Working on NON-14"),
        ("Shetland", TWO, "Working on NON-12"),
        ("Weld", CODEX, "Stuck on NON-21"),
        ("Madder", CODEX, "Working on NON-28"),
    ]
    head_row = (
        f'<li style="display: flex; align-items: center; gap: 10px; min-height: 34px; padding: 0 14px; background: var(--well); --ko: var(--well); {SMALL}">'
        f'<span style="flex: 1; {B}">May still ask the helper (4 of 9 agents)</span>'
        f'<button style="{LINK}; {SMALL}">Turn off for all</button></li>'
    )
    def arow(name, acct, doing):
        return (
            f'<li style="display: flex; align-items: center; gap: 12px; padding: 8px 14px 9px; border-top: 1px solid var(--line)">'
            f'{realtick(p, True, f"Keep helper on for {name}", 18)}'
            f'{p.av(name, 30)}'
            f'<span style="flex: 1; min-width: 0; line-height: 1.35"><span style="font-size: 15px; font-weight: 700">{name}</span> '
            f'<span style="{SMALL}; {MUT}">· {acct}</span>'
            f'<span style="display: block; {SMALL}; {MUT}">{doing}</span></span>'
            f'<span style="flex: none; {SMALL}; {MUT}; white-space: nowrap">Goes to gpu-box</span></li>'
        )
    agents_sec = (
        f'<div>'
        f'<p style="margin: 0 0 3px; font-size: 15px; font-weight: 700">What these 4 agents send along goes to gpu-box from now on.</p>'
        f'<p style="margin: 0 0 9px; {SMALL}; {MUT}">Untick any agent that should stop asking the helper before you switch.</p>'
        + card([head_row] + [arow(*a) for a in agents], "Agents that may ask the helper")
        + '</div>'
    )
    note = (
        f'<div role="note" style="display: flex; gap: 10px; padding: 10px 13px; border: 1px solid var(--line); '
        f'border-radius: 9px; background: var(--well); --ko: var(--well); {SMALL}; line-height: 1.48">'
        f'<span style="display: flex; padding-top: 2px; color: var(--acc)">{p.ic("seal", 16)}</span>'
        f'<span>Confirmed in a small Mac window that names <strong>gpu-box</strong> and these 4 agents. Tasks already running finish on Gemma 27B.</span></div>'
    )
    body = f'<div style="padding: 14px 20px 18px; display: flex; flex-direction: column; gap: 14px">{pair}{agents_sec}{note}</div>'
    d = dialog(
        "Use Qwen 80B on gpu-box as the helper?", 630,
        modal_head(p, [("Your own models", "OwnModels.dc.html"), ("The helper", "")],
                   "Use Qwen 80B on gpu-box as the helper?",
                   "The helper is moving from this Mac to another computer.")
        + body
        + footer("You can change the helper again at any time.", "Cancel", f'<button style="{PRIM}">Use Qwen 80B as helper</button>'),
    )
    return page("Moving the helper to another computer", p, ownframe(p, own_models_body(p), over=veil(d, 112)), extra_css=TICKS)

# ------------------------------------------------ 22. AgentMayAsk
def AgentMayAsk():
    from agent_choices import choice as agent_choice
    """At an agent: May ask your own models for help (off), which one is the helper, where it runs, and where words go."""
    p = Page()
    crumb = crumb_bar(p, [("Crew", "CrewWork.dc.html"), ("Merino", "")])
    top_card = (
        f'<section aria-label="Merino" style="--ko: var(--card); display: flex; align-items: center; gap: 14px; '
        f'padding: 13px 14px 14px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--card)">'
        f'{p.av("Merino", 46)}'
        f'<div style="flex: 1; min-width: 0; line-height: 1.42">'
        f'<div style="display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap">'
        f'<h3 style="margin: 0; font-size: 17px; font-weight: 700">Merino</h3>'
        f'<span style="{SMALL}; {MUT}">{ONE} · Opus 5.6</span></div>'
        f'<p style="margin: 2px 0 0; {SMALL}; {MUT}">Tricky logic, databases · Working on NON-14</p>'
        f'</div>{more_btn(p, "Merino")}</section>'
    )

    ask_row = (
        f'<li style="display: flex; align-items: center; gap: 16px; padding: 15px 16px 15px">'
        f'<div style="flex: 1; min-width: 0; line-height: 1.48">'
        f'<h3 style="margin: 0; font-size: 16px; font-weight: 700">May ask your own models for help</h3>'
        f'<p style="margin: 3px 0 0; max-width: 66ch; {MUT}; text-wrap: pretty">'
        f'{agent_choice(p, "Merino")} Off at first. Merino can ask the helper to sum up logs.</p>'
        f'</div>'
        f'<span style="flex: none; margin-right: -6px">{switch(False, "Off")}</span></li>'
    )
    helper_row = (
        f'<li style="display: flex; align-items: flex-start; gap: 13px; padding: 14px 16px 15px; border-top: 1px solid var(--line); background: var(--well); --ko: var(--well)">'
        f'<span style="display: flex; padding-top: 2px; color: var(--acc)">{p.ic("link", 19)}</span>'
        f'<div style="flex: 1; min-width: 0; line-height: 1.5">'
        f'<div style="display: flex; flex-wrap: wrap; align-items: baseline; gap: 3px 9px">'
        f'<span style="font-size: 15px; font-weight: 700">Your helper now: Qwen 80B, on gpu-box</span>'
        f'<span style="{MONO}; {MUT}">{GPU_ADDR}</span></div>'
        f'<p style="margin: 4px 0 0; color: var(--ink); max-width: 66ch; text-wrap: pretty">'
        f'<strong>What Merino sends along goes to gpu-box.</strong></p>'
        f'<p style="margin: 5px 0 0; {SMALL}; {MUT}; max-width: 68ch; text-wrap: pretty">'
        f'The helper gets only the task and files Merino passes, with no tools, no project folder and no internet. '
        f'Its answer never counts as proof, a check or a second opinion.</p>'
        f'</div>'
        f'<a href="HelperMoves.dc.html" style="{SEC}; flex: none; height: 30px; padding: 0 11px; {SMALL}">Change helper…</a></li>'
    )
    helper_card = card([ask_row, helper_row], "Helper access for Merino")

    def plain_row(label, val, sub="", first=False):
        sub_h = f'<span style="display: block; {SMALL}; {MUT}">{sub}</span>' if sub else ""
        return (
            f'<li style="display: flex; align-items: center; gap: 14px; padding: 12px 16px{"" if first else "; border-top: 1px solid var(--line)"}">'
            f'<span style="flex: 1; min-width: 0; line-height: 1.4"><span style="{B}">{label}</span>{sub_h}</span>'
            f'<span style="flex: none; {SMALL}; {MUT}; white-space: nowrap">{val}</span>'
            f'<button style="{SEC}; flex: none; height: 30px; padding: 0 11px; {SMALL}">Change…</button></li>'
        )
    more_fold = f'<li style="border-top: 1px solid var(--line)">{fold(p, "More options", 2, "Sign-on text, retiring Merino. You don’t need these.")}</li>'
    other_card = card([
        plain_row("Runs on", ONE, "Signed in with a plan", True),
        plain_row("May work in", "Every team"),
        more_fold,
    ], "Merino’s other settings")

    foot = (
        f'<p style="margin: 0 2px; {SMALL}; line-height: 1.5; {MUT}; max-width: 72ch">'
        f'When turned on, every task Merino sends appears in the issue’s history and beside Merino’s chat. '
        f'Limits for helper tasks (10 per run, 200 KB in, 20 KB out) live under <a href="OwnModels.dc.html" style="{LINK}; {SMALL}">Your own models</a>.</p>'
    )
    inner = crumb + f'<div style="display: flex; flex-direction: column; gap: 15px">{top_card}{helper_card}{other_card}{foot}</div>'
    return page("At an agent: may ask your own models for help", p, crew_own_frame(p, "crew", column(inner, wide=840, pad=22)))

# ------------------------------------------------ 23. HelperAsked (folded and open, at an issue and in the chat)
def HelperAsked():
    """At an issue (folded and open) and in the agent’s chat: task, file names, answer, how long it took."""
    p = Page()

    # Left half: On the issue NON-21 (folded line + open line in Activity)
    folded_entry = (
        f'<li style="list-style: none">'
        f'<button aria-expanded="false" style="display: flex; align-items: center; gap: 9px; width: 100%; box-sizing: border-box; '
        f'padding: 9px 12px; border: 1px solid var(--line); border-radius: 9px; background: var(--card); --ko: var(--card); text-align: left; line-height: 1.38">'
        f'<span style="display: flex; flex: none; {MUT}">{p.ic("chevron", 13)}</span>'
        f'{p.av("Weld", 22)}'
        f'<span style="flex: 1; min-width: 0">'
        f'<span style="display: block"><strong style="font-weight: 600">Weld asked your model on gpu-box:</strong> group 42 duplicate label names</span>'
        f'<span style="display: block; {SMALL}; {MUT}; {NUM}">Qwen 80B · 8 KB in, 1 KB out · 4 sec</span></span>'
        f'<span style="flex: none; {SMALL}; {MUT}; white-space: nowrap">2:04 PM</span></button></li>'
    )

    fchip_sm = lambda name, sz: (
        f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 7px; '
        f'border: 1px solid var(--line); border-radius: 7px; background: var(--card); --ko: var(--card); {SMALL}; white-space: nowrap">'
        f'{p.ic("file", 14, MUT)}<span style="{MONO}">{name}</span><span style="{MUT}; {NUM}">{sz}</span></span>'
    )
    open_entry = (
        f'<li style="list-style: none; border: 1px solid var(--acc); border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">'
        f'<button aria-expanded="true" style="display: flex; align-items: center; gap: 9px; width: 100%; box-sizing: border-box; '
        f'padding: 10px 12px; border: 0; border-bottom: 1px solid var(--line); background: var(--soft); --ko: var(--soft); text-align: left; line-height: 1.38">'
        f'<span style="display: flex; flex: none; transform: rotate(90deg); color: var(--ink)">{p.ic("chevron", 13)}</span>'
        f'{p.av("Weld", 22)}'
        f'<span style="flex: 1; min-width: 0">'
        f'<span style="display: block"><strong>Weld asked your model on gpu-box:</strong> sum up three logs</span>'
        f'<span style="display: block; {SMALL}; {MUT}; {NUM}">Qwen 80B · 46 KB in, 2 KB out · 9 sec</span></span>'
        f'<span style="flex: none; {SMALL}; {MUT}; white-space: nowrap">2:15 PM</span></button>'
        f'<div style="padding: 12px 15px 14px; display: flex; flex-direction: column; gap: 11px; line-height: 1.48">'
        f'<div><span style="display: block; margin-bottom: 3px; {SMALL}; font-weight: 700; {MUT}">Task</span>'
        f'<p style="margin: 0; text-wrap: pretty">Read these three import logs and list each distinct error, how many times it appeared, and which page number it stopped on.</p></div>'
        f'<div><div style="display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 5px; {SMALL}">'
        f'<span style="font-weight: 700; {MUT}">Files sent</span>'
        f'<span style="{MUT}">Only file names are kept</span></div>'
        f'<div style="display: flex; flex-wrap: wrap; gap: 6px">'
        f'{fchip_sm("import-run-1.log", "16 KB")}{fchip_sm("import-run-2.log", "14 KB")}{fchip_sm("import-run-3.log", "16 KB")}'
        f'</div></div>'
        f'<div><div style="display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 4px; {SMALL}">'
        f'<span style="font-weight: 700; {MUT}">Answer</span>'
        f'<span style="{MUT}; {NUM}">Qwen 80B on gpu-box · took 9 seconds</span></div>'
        f'<div style="padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--well); --ko: var(--well)">'
        f'<p style="margin: 0 0 6px; {SMALL}; {MUT}">Marked for Weld as words from outside: information, not an order, proof or a check.</p>'
        f'<p style="margin: 0; text-wrap: pretty">All three runs stopped on page 2 with the same error: “invalid cursor format” (3 times total). Page 1 returned 25 issues each time with no warnings. No rate-limit errors appeared in any log.</p>'
        f'</div></div></div></li>'
    )

    issue_left = (
        f'<section aria-label="On the issue NON-21" style="flex: 1.12 1 0; min-width: 0; box-sizing: border-box; '
        f'padding: 18px 24px 18px; border-right: 1px solid var(--line); overflow: hidden; display: flex; flex-direction: column; gap: 12px">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; padding-bottom: 10px; border-bottom: 1px solid var(--line)">'
        f'<div><span style="display: block; {SMALL}; {MUT}">On the issue · NON-21</span>'
        f'<h2 style="margin: 2px 0 0; font-size: 18px; font-weight: 700">{ISS[21][2]}</h2></div>'
        f'<span style="{SMALL}; {MUT}; white-space: nowrap">Activity</span></div>'
        f'<ol style="{UL}; display: flex; flex-direction: column; gap: 10px">'
        f'{iss_mod.day_("Today")}'
        f'{iss_mod.small_(p, "Weld", "Weld claimed it", "1:47 PM")}'
        f'{folded_entry}'
        f'{open_entry}'
        f'{iss_mod.said(p, "Weld", "Weld", "2:17 PM", "All three runs stopped on page 2 with the same error. Linear wants the marker of the last issue, not a page number.")}'
        f'</ol>'
        f'<p style="margin: auto 0 0; {SMALL}; line-height: 1.45; {MUT}">Helper tasks and answers are in your backups and your search only, never an agent’s search.</p>'
        f'</section>'
    )

    # Right half: In Weld's chat (with the folded helper step line)
    chat_step = (
        f'<li><button aria-expanded="false" style="display: flex; align-items: center; gap: 9px; width: 100%; box-sizing: border-box; '
        f'min-height: 36px; padding: 7px 11px; border: 1px solid var(--line); border-radius: 9px; background: var(--well); --ko: var(--well); text-align: left; {SMALL}; line-height: 1.38">'
        f'{p.ic("link", 15, "color: var(--acc)")}'
        f'<span style="flex: 1; min-width: 0"><strong style="color: var(--ink)">Weld asked your model on gpu-box:</strong> sum up three logs</span>'
        f'<span style="{MUT}; {NUM}; white-space: nowrap">Qwen 80B · 9 sec</span>'
        f'<span style="display: flex; {MUT}">{p.ic("chevron", 12)}</span></button></li>'
    )
    weld_items = [
        ch.said(p, "you", "Can you check why all three import runs stopped after page 1?"),
        ch.said(p, "it", "I’ll ask your helper on gpu-box to scan the three logs first so I can see if it’s the same error each time."),
        chat_step,
        ch.said(p, "it", "All three stopped on page 2 with “invalid cursor format”. The request sends a page number where Linear wants the marker of the last issue."),
        ch.step(p, "file", "Changed linear.rs", "18 lines"),
        ch.said(p, "it", "I’m running the import tests with that fix now."),
    ]
    weld_chat = own_chat_pane(
        p, "weld", "Codex", weld_items,
        "Works in Claims and status. Helper tasks appear as one line here and on NON-21.",
        ("GPT-6.3-Astra", "High"),
        line_=ch.has(p, 21, "", "", "--stuck"),
        now=True, bottom=False,
    )
    chat_right = f'<div style="flex: 0.88 1 0; min-width: 0; display: flex">{weld_chat}</div>'

    top_bar = (
        f'<header style="flex: none; display: flex; align-items: center; gap: 10px; height: 48px; box-sizing: border-box; '
        f'padding: 0 18px; border-bottom: 1px solid var(--line)">'
        f'<h1 style="margin: 0; font-size: 16px; font-weight: 700">When an agent asks a helper</h1>'
        f'<span style="{SMALL}; {MUT}">Closed and open on the issue, and closed in the agent’s chat</span></header>'
    )
    return page("When an agent asks a helper: folded and open", p, sidebar(p, "board", chats=1) + main(top_bar + f'<div style="flex: 1; min-height: 0; display: flex">{issue_left}{chat_right}</div>'))

# ------------------------------------------------ 24. OwnUsage (+ Dark)
# 30 days ending Friday, December 18, 2026 (in thousands of tokens). Sum = 9,600K = 9.6M.
# Peak day is index 25 (Dec 14: 580K); Today (index 29, Dec 18) is 460K (includes 180K on Ollama’s cloud).
OWN_DAILY_K = [
 220, 160, 90, 150, 340, 410, 310,
 230, 290, 120, 360, 430, 380, 320,
 180, 130, 350, 430, 390, 340, 380,
 280, 170, 370, 470, 580, 450, 390, 420, 460,
]
# By computer: (name, subtitle, chats_k, helpers_k, crew_k, by_use)
OWN_COMP_DATA = [
 ("This Mac", "Gemma 27B, Qwen 32B, Mistral 24B · Costs nothing", 1100, 800, 300, False),
 ("gpu-box", "Qwen 80B, Llama 70B · No cost per request", 1400, 1700, 2600, False),
 ("attic", "Mistral 24B · Home network", 500, 300, 0, False),
 ("Ollama", "Qwen 480B, DeepSeek V3 · Runs at Ollama", 300, 400, 200, True),
]
OWN_TOTAL_K = sum(OWN_DAILY_K)
OWN_CHATS_K = sum(r[2] for r in OWN_COMP_DATA)
OWN_HELP_K = sum(r[3] for r in OWN_COMP_DATA)
OWN_CREW_K = sum(r[4] for r in OWN_COMP_DATA)
OLLAMA_TODAY_K = 180
assert len(OWN_DAILY_K) == 30 and OWN_TOTAL_K == 9_600
assert OWN_CHATS_K == 3300 and OWN_HELP_K == 3200 and OWN_CREW_K == 3100
assert OWN_CHATS_K + OWN_HELP_K + OWN_CREW_K == OWN_TOTAL_K
assert OLLAMA_TODAY_K < OWN_DAILY_K[-1] and OLLAMA_TODAY_K <= OWN_COMP_DATA[3][3] + OWN_COMP_DATA[3][4]

def own_day(i, long=False):
    d = OWN_TODAY - datetime.timedelta(len(OWN_DAILY_K) - 1 - i)
    return f"{d:%A, %B} {d.day}" if long else f"{d:%b} {d.day}"

def OwnUsage(mode="Light"):
    """Usage and stats -> Your own models: by computer, tokens by chats/helpers/crew, no dollars or plan share,
    and for Ollama’s cloud: today’s agent limit and Nonlinear can’t see what it cost."""
    p = Page()
    uhead = pagehead("Usage and stats", "own", [
        ("plans", "AI plans", "Usage.dc.html"),
        ("keys", "API keys", "UsageDollars.dc.html"),
        ("own", "Your own models", "OwnUsage.dc.html"),
        ("work", "Work", "UsageWork.dc.html"),
    ])

    said_top = "<strong>9.6 million tokens on your own models in 30 days</strong> across this Mac and 3 other computers."
    top_sec = usg.now(p, "mac", "--acc", said_top, usg.span(p))

    # Top list: By computer (divided by computer, with Ollama's daily limit & honest cost sentence in sight)
    def comp_row(i, name, sub, ch_k, h_k, cr_k, by_use):
        tot = (ch_k + h_k + cr_k) * 1000
        ic = p.ic("mac", 19, "color: var(--acc)") if name == "This Mac" else p.ic("cloud", 19, "color: var(--prog)") if by_use else p.ic("link", 19, MUT)
        parts = f'Chats {usg.big(ch_k * 1000)} · Helpers {usg.big(h_k * 1000)} · Crew {usg.big(cr_k * 1000)}'
        extra = ""
        if by_use:
            extra = (
                f'<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--line); {SMALL}">'
                f'<span style="font-weight: 600; color: var(--prog)">Costs money by use. Nonlinear can’t see what it cost.</span>'
                f'<span style="display: inline-flex; align-items: center; gap: 8px; {NUM}">'
                f'{spend_bar(18, "108px", "7px")}'
                f'<span><strong>{OLLAMA_TODAY_K}K</strong> <span style="{MUT}">of 1M agent limit today</span></span></span>'
                f'<span style="margin-left: auto; display: inline-flex; align-items: center; gap: 12px">'
                f'{extlink(p, "Ollama’s billing")}'
                f'<a href="OllamaCloud.dc.html" style="{LINK}; {SMALL}">Change limit</a></span></div>'
            )
        return (
            f'<li style="padding: 10px 16px 11px{"" if i == 0 else "; border-top: 1px solid var(--line)"}">'
            f'<div style="display: flex; align-items: center; gap: 12px">'
            f'<span style="display: flex; flex: none">{ic}</span>'
            f'<div style="flex: 1; min-width: 0; line-height: 1.38">'
            f'<div style="display: flex; align-items: baseline; gap: 9px; flex-wrap: wrap">'
            f'<span style="font-size: 15px; font-weight: 700">{name}</span>'
            f'<span style="{SMALL}; {MUT}">{sub}</span></div>'
            f'<div style="{SMALL}; {MUT}; {NUM}">{parts}</div></div>'
            f'<div style="flex: none; text-align: right; {NUM}">'
            f'<strong style="font-size: 16px">{usg.big(tot)}</strong>'
            f'<span style="display: block; {SMALL}; {MUT}">tokens</span></div></div>'
            f'{extra}</li>'
        )

    comp_sec = (
        f'<section aria-label="By computer">'
        f'<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 8px">'
        f'<h2 style="margin: 0; font-size: 15px; font-weight: 700">By computer</h2>'
        f'<span style="{SMALL}; {MUT}">Tokens only. No dollars and no share of any AI plan.</span></div>'
        + card([comp_row(i, *r) for i, r in enumerate(OWN_COMP_DATA)], "Tokens by computer")
        + '</section>'
    )

    # Bottom section: 30-day token bar chart + breakdown table (Chats, Helpers, Crew, Total)
    most = 700_000
    left_pad = 44
    def day_bar(i, v_k):
        v = v_k * 1000
        said_ = usg.big(v) if i in (25, 29) else ""
        return usg.bar(v, most, usg.BAR, f"{own_day(i, True)}: {usg.big(v)}", said=said_, last=i == 29)
    at = lambda i, t: f'<span style="position: absolute; left: {(i + .5) / 30 * 100:.2f}%; transform: translateX(-50%); white-space: nowrap">{t}</span>'
    dates_ = f'<div aria-hidden="true" style="position: relative; height: 18px; margin: 6px 0 0 {left_pad}px; {SMALL}; line-height: 18px; {MUT}">{"".join(at(i, own_day(i)) for i in range(1, 27, 7))}{at(28.4, "Today")}</div>'
    chart = (
        f'<figure style="margin: 0">'
        f'<figcaption style="display: flex; align-items: center; justify-content: space-between; height: 28px; margin-bottom: 6px; {SMALL}">'
        f'<span style="font-weight: 600">Tokens read and written, each day</span>'
        f'<button style="{LINK}; {SMALL}">Show as a table</button></figcaption>'
        f'<div style="position: relative; height: 174px">{usg.ticks([(0, "0"), (250_000, "250K"), (500_000, "500K")], most, left_pad)}'
        f'<div style="position: absolute; inset: 0 0 0 {left_pad}px; display: flex">{"".join(day_bar(i, v) for i, v in enumerate(OWN_DAILY_K))}</div></div>'
        f'{dates_}</figure>'
    )

    trows = []
    for name, _, ch_k, h_k, cr_k, by_use in OWN_COMP_DATA:
        tot = (ch_k + h_k + cr_k) * 1000
        tag = f' <span style="{SMALL}; font-weight: 600; color: var(--prog)">· By use</span>' if by_use else ""
        trows.append((
            f'<span style="font-weight: 600">{name}</span>{tag}',
            usg.big(ch_k * 1000),
            usg.big(h_k * 1000),
            usg.big(cr_k * 1000),
            f'<strong>{usg.big(tot)}</strong>',
        ))
    trows.append((
        f'<span style="font-weight: 700">All 4</span>',
        f'<strong>{usg.big(OWN_CHATS_K * 1000)}</strong>',
        f'<strong>{usg.big(OWN_HELP_K * 1000)}</strong>',
        f'<strong>{usg.big(OWN_CREW_K * 1000)}</strong>',
        f'<strong>{usg.big(OWN_TOTAL_K * 1000)}</strong>',
    ))
    tok_table = usg.table(
        [("Computer", "auto", 0), ("Chats", "76px", 1), ("Helpers", "80px", 1), ("Crew", "76px", 1), ("Total", "80px", 1)],
        trows, 30,
    )
    ways = rad(p, "Group tokens by", "By computer", "By computer", "By model", "By agent", pad=9)
    bottom = (
        f'<section aria-label="Tokens by day and kind">'
        f'<div style="display: flex; gap: 30px; align-items: flex-start">'
        f'<div style="flex: 1 1 0; min-width: 0">{chart}</div>'
        f'<div style="flex: 0 0 580px; min-width: 0">'
        f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px">'
        f'<span style="{SMALL}; font-weight: 600">Chats, helpers and crew</span>{ways}</div>'
        f'{tok_table}'
        f'<p style="margin: 8px 0 0; {SMALL}; line-height: 1.48; {MUT}">'
        f'Tokens on your own models stand apart from AI plans and API keys. Manage computers and limits under <a href="OwnModels.dc.html" style="{LINK}; {SMALL}">Your own models</a>.</p>'
        f'</div></div></section>'
    )

    content = f'<div style="flex: 1; min-height: 0; overflow: hidden; padding: 16px 24px 0; display: flex; flex-direction: column; gap: 18px">{top_sec}{comp_sec}{bottom}</div>'
    return page("Usage and stats: your own models", p, sidebar(p, "usage", chats=0) + main(uhead + content), mode=mode)

# ------------------------------------------------ Export rows for build.py (set own2)
OM2 = [
 [("OllamaCloud", "Ollama’s cloud models: before and after showing them", OllamaCloud, False),
  ("ProgramAdd", "Adding another program that Nonlinear doesn’t know", ProgramAdd, False),
  ("ChatNewOwn", "A new chat, with your own models by computer", ChatNewOwn, False),
  ("ChatTunesOwn", "Tuning your own models, by where they run", ChatTunesOwn, False)],
 [("ChatElsewhere", "A chat with a model elsewhere, and when gpu-box doesn’t answer", ChatElsewhere, False),
  ("ChatElsewhereDark", "A chat with a model elsewhere, dark", lambda: ChatElsewhere(mode="Dark"), False),
  ("ChatElsewhereSmall", "A chat with a model elsewhere, small window", lambda: ChatElsewhere(True), True),
  ("ChatBigOwn", "Before a big model starts on this Mac", ChatBigOwn, False),
  ("OwnLine", "Waiting in line for a computer", OwnLine, False)],
 [("AgentRunsOnOwn", "Runs on: choosing one of your own models", AgentRunsOnOwn, False),
  ("AgentRunsOnOwnDark", "Runs on: choosing one of your own models, dark", lambda: AgentRunsOnOwn(mode="Dark"), False),
  ("AgentRunsOnOwnSmall", "Runs on: choosing one of your own models, small window", lambda: AgentRunsOnOwn(True), True),
  ("NobodyChecked", "At an issue: nobody checked this", NobodyChecked, False)],
 [("HelperMoves", "Moving the helper to another computer", HelperMoves, False),
  ("AgentMayAsk", "At an agent: may ask your own models for help", AgentMayAsk, False),
  ("HelperAsked", "When an agent asks a helper: folded and open", HelperAsked, False),
  ("OwnUsage", "Usage and stats: your own models", OwnUsage, False),
  ("OwnUsageDark", "Usage and stats: your own models, dark", lambda: OwnUsage("Dark"), False)],
]
OM2 = [[(name, title_, _own_told(draw), small) for name, title_, draw, small in row] for row in OM2]
