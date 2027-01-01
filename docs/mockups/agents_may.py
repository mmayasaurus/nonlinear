"""Preferences, Permissions: what agents may do without asking, for everything, a project or one chat (set may31)."""
import chat_messages as chat
import settings_list
from accounts import LINK, QUIET, footer, title
from accounts_more import swap
from chats import SMALL, UL
from daily import DOWN
from keys import rad
from kit import POP, PRIM, PROJ, SEC, Page, newest, veil, wave
from routing import card, column
from screens import MUT
from tools_more import fold_row, pane_dialog, sec_h

ASK, RISKY, AHEAD = chat.MAY
ABOVE = "Default"
WHAT = {
    ASK: "Agents ask before running commands or making changes.",
    RISKY: "Agents can read and edit files, build and run tests in their own copy. They ask before anything else.",
    AHEAD: "Agents can delete files and send data without asking. New websites still ask, as does the last stop if it’s on.",
}
AIS = ["Claude", "ChatGPT", "Gemini", "Local models"]
MATCH = ["Use the stricter one", "Use the project’s setting", "Use the AI’s setting"]


def choices(p, chosen):
    rows = []
    for name in chat.MAY:
        on = name == chosen
        look = "background: var(--soft); --ko: var(--soft)" if on else "background: none"
        rows.append(
            f'<button role="radio" aria-checked="{str(on).lower()}" tabindex="{0 if on else -1}" '
            f'style="display: flex; align-items: center; width: 100%; gap: 11px; min-height: 48px; padding: 5px 16px; '
            f'text-align: left; border: 0; {"border-top: 1px solid var(--line)" if rows else ""}; {look}">'
            f'{chat.chats.ring(on)}<span style="line-height: 1.4"><strong style="display: block; font-weight: 600">{name}</strong>'
            f'<span style="{SMALL}; {MUT}">{WHAT[name]}</span></span></button>')
    return (f'<div role="radiogroup" aria-label="All chats" style="border: 1px solid var(--line); '
            f'border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{"".join(rows)}</div>')


def value(p, where, words, opened=False):
    look = MUT if words == ABOVE else "color: var(--ink)"
    look += "; background: var(--sel)" if opened else ""
    return (f'<button aria-label="{where}: {words}. Change" aria-haspopup="listbox" aria-expanded="{str(opened).lower()}" '
            f'style="{QUIET}; gap: 7px; font-weight: 500; {look}">{words}{DOWN(p, 12)}</button>')


def options(p, names, chosen, place, width):
    """The open list of one setting."""
    rows = "".join('<span aria-hidden="true" style="display: block; margin: 5px 4px; border-top: 1px solid var(--line)"></span>' if name is None else
                   f'<span role="option" aria-selected="{str(name == chosen).lower()}" style="display: flex; align-items: center; '
                   f'gap: 9px; min-height: 31px; padding: 0 9px; border-radius: 6px; {"background: var(--soft); font-weight: 600" if name == chosen else ""}">'
                   f'<span style="width: 15px; display: flex">{p.ic("check", 15) if name == chosen else ""}</span>{name}</span>' for name in names)
    return f'<div role="listbox" style="{POP}; position: absolute; z-index: 4; {place}; width: {width}px; font-size: 14px">{rows}</div>'


def AgentsMay(small=False, mode="Light", over="", match=MATCH[0]):
    """`over`: "all" while one setting is applied to all, "match" and "project" with that list open."""
    p = Page()
    you, rows = settings_list.PREF_GROUPS[0]
    groups = [(you, [*rows, ("permissions", "Permissions", "AgentsMay.dc.html"), ("chats", "Chats", "ChatAroundSet.dc.html"),
                          ("ai", "By AI", "AgentsMay.dc.html#by-ai"), ("tokens", "Token use", "TokenUse.dc.html")]),
              *settings_list.PREF_GROUPS[1:]]
    cross = ("crew", "Crew and accounts", "CrewList.dc.html")
    side = swap(settings_list.settings_side(p, "prefs", "permissions", small),
                settings_list._group_list_html(p, settings_list.PREF_GROUPS, "permissions", cross, small),
                settings_list._group_list_html(p, groups, "permissions", cross, small))

    def row(label, control, first=False, mark=""):
        return (f'<li style="display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 0 9px 0 16px; '
                f'{"" if first else "border-top: 1px solid var(--line)"}">{mark}'
                f'<span style="flex: 1; font-weight: 600">{label}</span>{control}</li>')

    # Applied to all, "Go ahead" is chosen above. Otherwise Phone app goes ahead, and Gemini is the one that doesn't match it.
    everything, phone, chat_has = (AHEAD, ASK, RISKY) if over == "all" else (RISKY, AHEAD, "Go ahead · 42 min left")
    own = {"Phone app": phone, "Gemini": ASK}
    ais = card([row(name, value(p, name, own.get(name, ABOVE)), i == 0) for i, name in enumerate(AIS)], "By AI")
    then = "go ahead" if match == MATCH[1] else "ask first"
    example = ("Gemini and Phone app both ask before anything." if over == "all" else
               f"Gemini is set to ask first. Phone app is set to “Go ahead”. Gemini will {then} there.")
    unlike = (f'<div style="display: flex; align-items: center; justify-content: space-between; margin-top: 8px; padding: 0 9px 0 16px">'
              f'<strong style="font-weight: 600">When a project and an AI don’t match</strong>{value(p, "When a project and an AI don’t match", match, over == "match")}</div>'
              f'<p style="margin: 1px 0 0; padding: 0 16px; {SMALL}; {MUT}; line-height: 1.45">Example: {example}</p>')
    projects = card([row(name, value(p, name, own.get(name, ABOVE), over == "project" and name == "Phone app"), i == 0, wave(color, 18))
                     for i, (name, color) in enumerate(PROJ)], "Projects")
    merino = (f'<a href="ChatGoAhead.dc.html" style="display: flex; align-items: center; gap: 8px">Merino '
              f'<span style="{SMALL}; {MUT}; font-weight: 400">Claims and status · NON-14</span></a>')
    chats = card([row(merino, value(p, "Merino’s chat", chat_has), True, p.av("Merino", 21)),
                  fold_row(p, "More options", 2, "By team or by agent")], "Chats and more options")
    how_long = (f'<div style="display: flex; align-items: center; justify-content: space-between; margin-top: 10px; padding: 0 2px 0 16px">'
                f'<strong style="font-weight: 600">Duration</strong>{rad(p, "Duration", "Always", "1 hour", "Custom…", "Always")}</div>')
    every = f'<a href="AgentsMayAll.dc.html" style="{SEC}">Apply to all…</a>'
    body = (f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px">'
            f'<h2 style="margin: 0; font-size: 17px">What agents can do without asking</h2>{every}</div>'
            + sec_h("All chats") + choices(p, everything) + (how_long if everything == AHEAD else "")
            + '<section id="by-ai" tabindex="-1">' + sec_h("By AI", "1 AI overrides the default") + ais + unlike + "</section>"
            + sec_h("Projects", "1 project overrides the default") + projects
            + sec_h("Chats", "1 chat overrides the default") + chats)
    opens = {"all": everywhere(p),
             "match": options(p, MATCH, match, "right: 216px; top: 536px", 236),
             "project": options(p, [ABOVE, *chat.MAY], AHEAD, "right: 216px; bottom: 222px", 252)}
    screen = settings_list.page_bar("Permissions") + column(body, small, wide=780, pad=20)
    return chat.window(p, "Permissions", screen, small, mode, opens.get(over, ""),
                       opened=[(p.ic("display", 17), "Preferences", True)], side=side)


def everywhere(p):
    """What the press changes stands there before it: nothing is replaced unseen."""
    def was(mark, name, before, first=False):
        return (f'<li style="display: flex; align-items: center; gap: 10px; min-height: 42px; padding: 0 14px; '
                f'{"" if first else "border-top: 1px solid var(--line)"}">{mark}<span style="flex: 1; font-weight: 600">{name}</span>'
                f'<span style="{SMALL}; {MUT}">{before}</span></li>')

    rows = "".join([was("", "Gemini", ASK, True),
                    was(p.ic("crew", 18), "Docs team", RISKY),
                    was(wave(dict(PROJ)["Phone app"], 18), "Phone app", ASK),
                    was(p.av("Merino", 21), "Merino (agent)", ASK),
                    was(p.av("Merino", 21), "Merino’s chat", RISKY)])
    inner = (f'<div style="padding: 18px 20px 14px">{title("Use “Go ahead” everywhere?")}'
             f'<p style="margin: 7px 0 13px; line-height: 1.45">“Go ahead” will replace the settings below and apply to all AIs, new projects and new chats.</p>'
             f'<ul aria-label="Settings to replace" style="{UL}; border: 1px solid var(--line); border-radius: 9px; overflow: hidden">{rows}</ul></div>')
    foot = footer("", "", f'<button style="{SEC}">Cancel</button><button style="{PRIM}">Apply to all</button>')
    return veil(pane_dialog(p, "Use Go ahead everywhere?", 470, inner + foot), 170)


may31 = [
    [("AgentsMay", "Agent permissions", AgentsMay, False),
     ("AgentsMayDark", "Permissions, dark", lambda: AgentsMay(mode="Dark"), False),
     ("AgentsMaySmall", "Permissions, smallest window", lambda: AgentsMay(True), True)],
    [("AgentsMayAll", "Apply permissions to all projects and chats", lambda: AgentsMay(over="all"), False),
     ("AgentsMayMatch", "When a project and an AI don’t match", lambda: AgentsMay(over="match", match=MATCH[1]), False),
     ("AgentsMayProject", "One project’s permissions", lambda: AgentsMay(over="project"), False)],
]
may31 = [[(name, caption, newest(draw), small) for name, caption, draw, small in row] for row in may31]
