"""Preferences, Permissions: what agents may do without asking, for everything, a project or one chat (set may31)."""
import chat_messages as chat
import settings_list
from accounts import LINK, QUIET, footer, title
from accounts_more import swap
from chats import SMALL, UL
from daily import DOWN
from keys import rad
from kit import PRIM, PROJ, SEC, Page, newest, veil, wave
from routing import card, column
from screens import MUT
from tools_more import fold_row, pane_dialog, sec_h

ASK, RISKY, AHEAD = chat.MAY
ABOVE = "As above"
WHAT = {
    ASK: "Every command and every change waits for your yes.",
    RISKY: "Reads, writes and tests freely in its own copy. Everything else waits.",
    AHEAD: "Can delete files and send things out without asking you first.",
}
OWN = [("Phone app", ASK)]


def choices(p, chosen):
    rows = []
    for name in chat.MAY:
        on = name == chosen
        look = "background: var(--soft); --ko: var(--soft)" if on else "background: none"
        rows.append(
            f'<button role="radio" aria-checked="{str(on).lower()}" tabindex="{0 if on else -1}" '
            f'style="display: flex; align-items: center; width: 100%; gap: 11px; min-height: 52px; padding: 7px 16px; '
            f'text-align: left; border: 0; {"border-top: 1px solid var(--line)" if rows else ""}; {look}">'
            f'{chat.chats.ring(on)}<span style="line-height: 1.4"><strong style="display: block; font-weight: 600">{name}</strong>'
            f'<span style="{SMALL}; {MUT}">{WHAT[name]}</span></span></button>')
    return (f'<div role="radiogroup" aria-label="For all conversations" style="border: 1px solid var(--line); '
            f'border-radius: 10px; background: var(--card); --ko: var(--card); overflow: hidden">{"".join(rows)}</div>')


def value(p, where, words):
    look = MUT if words == ABOVE else "color: var(--ink)"
    return (f'<button aria-label="{where}: {words}. Change" aria-haspopup="listbox" '
            f'style="{QUIET}; gap: 7px; font-weight: 500; {look}">{words}{DOWN(p, 12)}</button>')


def AgentsMay(small=False, mode="Light", over=False):
    p = Page()
    you, rows = settings_list.PREF_GROUPS[0]
    groups = [(you, [*rows, ("permissions", "Permissions", "AgentsMay.dc.html"), ("chats", "Chats", "ChatAroundSet.dc.html")]),
              *settings_list.PREF_GROUPS[1:]]
    cross = ("crew", "Crew and accounts", "CrewList.dc.html")
    side = swap(settings_list.settings_side(p, "prefs", "permissions", small),
                settings_list._group_list_html(p, settings_list.PREF_GROUPS, "permissions", cross, small),
                settings_list._group_list_html(p, groups, "permissions", cross, small))

    def row(label, control, first=False, mark=""):
        return (f'<li style="display: flex; align-items: center; gap: 10px; min-height: {40 if small else 44}px; padding: 0 9px 0 16px; '
                f'{"" if first else "border-top: 1px solid var(--line)"}">{mark}'
                f'<span style="flex: 1; font-weight: 600">{label}</span>{control}</li>')

    own = dict(OWN)
    projects = card([row(name, value(p, name, own.get(name, ABOVE)), i == 0, wave(color, 18))
                     for i, (name, color) in enumerate(PROJ)], "Projects")
    merino = (f'<a href="ChatGoAhead.dc.html" style="display: flex; align-items: center; gap: 8px">Merino '
              f'<span style="{SMALL}; {MUT}; font-weight: 400">Claims and status · NON-14</span></a>')
    chats = card([row(merino, value(p, "Merino’s chat", RISKY), True, p.av("Merino", 21)),
                  fold_row(p, "More options", 2, "By team or by agent")], "Chats and more options")
    how_long = (f'<div style="display: flex; align-items: center; justify-content: space-between; margin-top: 10px; padding: 0 2px 0 16px">'
                f'<strong style="font-weight: 600">For how long</strong>{rad(p, "For how long", "Always", "An hour", "Custom…", "Always")}</div>')
    every = f'<a href="AgentsMayAll.dc.html" style="{SEC}">Use this everywhere…</a>'
    body = (f'<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px">'
            f'<h2 style="margin: 0; font-size: 17px">What agents may do without asking</h2>{every}</div>'
            + sec_h("For all conversations") + choices(p, AHEAD) + how_long
            + sec_h("Projects", "1 project has its own choice") + projects
            + sec_h("Chats", "1 chat has its own choice") + chats)
    screen = settings_list.page_bar("Permissions") + column(body, small, wide=780, pad=20)
    return chat.window(p, "Permissions", screen, small, mode, everywhere(p) if over else "",
                       opened=[(p.ic("display", 17), "Preferences", True)], side=side)


def everywhere(p):
    """What the press changes stands there before it: nothing is replaced unseen."""
    def was(mark, name, before, first=False):
        return (f'<li style="display: flex; align-items: center; gap: 10px; min-height: 42px; padding: 0 14px; '
                f'{"" if first else "border-top: 1px solid var(--line)"}">{mark}<span style="flex: 1; font-weight: 600">{name}</span>'
                f'<span style="{SMALL}; {MUT}">{before}</span></li>')

    rows = "".join([was(wave(dict(PROJ)["Phone app"], 18), "Phone app", ASK, True), was(p.av("Merino", 21), "Merino’s chat", RISKY)])
    inner = (f'<div style="padding: 18px 20px 14px">{title("Use “Go ahead” everywhere?")}'
             f'<p style="margin: 7px 0 13px; line-height: 1.45">These have their own choice now. They’ll go ahead too, and so will every new project and chat.</p>'
             f'<ul aria-label="Will change" style="{UL}; border: 1px solid var(--line); border-radius: 9px; overflow: hidden">{rows}</ul></div>')
    foot = footer("", "", f'<button style="{SEC}">Cancel</button><button style="{PRIM}">Use everywhere</button>')
    return veil(pane_dialog(p, "Use Go ahead everywhere?", 470, inner + foot), 170)


may31 = [
    [("AgentsMay", "Permissions for everything, a project or a chat", AgentsMay, False),
     ("AgentsMayDark", "Permissions, dark", lambda: AgentsMay(mode="Dark"), False),
     ("AgentsMaySmall", "Permissions, smallest window", lambda: AgentsMay(True), True)],
    [("AgentsMayAll", "Use one choice everywhere", lambda: AgentsMay(over=True), False)],
]
may31 = [[(name, caption, newest(draw), small) for name, caption, draw, small in row] for row in may31]
