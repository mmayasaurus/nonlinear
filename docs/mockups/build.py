"""Writes the artboards and the canvas index. build.py [names...]"""
import sys, os, re, json, importlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "project")
bad = kit.check_contrast() + importlib.import_module("workbench").too_faint()
print("contrast problems:", bad or "none")
todo = {"Main": ("board", "build")}
if os.path.exists(os.path.join(os.path.dirname(OUT), "screens.py")):
    todo.update(importlib.import_module("screens").ALL)
def rows(*files):  # the rows of drawings of these files, one after the other
    return [r for file, name in files for r in getattr(importlib.import_module(file), name)]
# One entry for each group, and each is a list of rows.
FIRST = [rows(("daily", "A"), ("waited", "Q")), rows(("needs_you", "B")), rows(("setup", "C"), ("accounts", "C"), ("accounts_more", "C"), ("teams", "C")), rows(("usage", "U")), rows(("rest", "D"), ("easy", "V")),
    rows(("issue", "E"), ("issue_states", "E"), ("day", "E"), ("waiting", "E"), ("files", "E"), ("small_ones", "E")), rows(("chats", "F"), ("chat_states", "F")), rows(("folders", "FO"))]  # stage 1b, the chats, and names in folders
LATER = [rows(("github", "G"), ("github_issues", "G"), ("moving", "G")), rows(("yours", "Y"), ("yours", "Y2"), ("views", "VW")), rows(("rooms", "G"), ("routing", "R"), ("tools", "T"), ("company", "K"), ("together", "W"), ("together", "WP"), ("profiles", "PF"), ("profiles", "PFP"), ("openrouter", "OR"), ("places", "PL"), ("finding", "FD"), ("practice", "PR"), ("keys", "KY"), ("keys", "KY2"), ("companies", "CO"), ("companies", "CO2"), ("gets_there", "GT"), ("careful", "CR"), ("own_models", "OM"), ("own_models", "OM2"), ("bring_in", "BI"), ("walks", "WK"), ("release", "RL"), ("github_fixes", "GH2"), ("tools_more", "T2"), ("settings_list", "SL"), ("lead_more", "LM"), ("rooms_more", "RO"), ("rooms_more", "ROP"), ("docs_pages", "DP"), ("docs_folders", "DF"), ("planning", "PN"), ("planning_more", "PM"), ("held_planning", "HP"), ("held_together", "HT"), ("held_phone", "HP3"), ("held_phone", "HP3P")), rows(("canvas", "G"), ("canvas_states", "G")), rows(("workbench", "G"), ("workbench_more", "G"))]  # stages 3, 4, 5 and 6, 8, 11
LATER = [rows(("github", "G"), ("github_issues", "G"), ("moving", "G")), rows(("yours", "Y"), ("yours", "Y2"), ("views", "VW")), rows(("rooms", "G"), ("routing", "R"), ("tools", "T"), ("company", "K"), ("together", "W"), ("together", "WP"), ("profiles", "PF"), ("profiles", "PFP"), ("openrouter", "OR"), ("places", "PL"), ("finding", "FD"), ("practice", "PR"), ("keys", "KY"), ("keys", "KY2"), ("companies", "CO"), ("companies", "CO2"), ("gets_there", "GT"), ("careful", "CR"), ("own_models", "OM"), ("own_models", "OM2"), ("bring_in", "BI"), ("walks", "WK"), ("release", "RL"), ("github_fixes", "GH2"), ("tools_more", "T2"), ("settings_list", "SL"), ("lead_more", "LM"), ("rooms_more", "RO"), ("rooms_more", "ROP"), ("docs_pages", "DP"), ("docs_folders", "DF"), ("planning", "PN"), ("planning_more", "PM"), ("guide", "GD"), ("guide", "GDP")), rows(("canvas", "G"), ("canvas_states", "G")), rows(("workbench", "G"), ("workbench_more", "G"))]  # stages 3, 4, 5 and 6, 8, 11
LATER = [rows(("github", "G"), ("github_issues", "G"), ("moving", "G")), rows(("yours", "Y"), ("yours", "Y2"), ("views", "VW")), rows(("rooms", "G"), ("routing", "R"), ("tools", "T"), ("company", "K"), ("together", "W"), ("together", "WP"), ("profiles", "PF"), ("profiles", "PFP"), ("openrouter", "OR"), ("places", "PL"), ("finding", "FD"), ("practice", "PR"), ("keys", "KY"), ("keys", "KY2"), ("companies", "CO"), ("companies", "CO2"), ("gets_there", "GT"), ("careful", "CR"), ("own_models", "OM"), ("own_models", "OM2"), ("bring_in", "BI"), ("walks", "WK"), ("release", "RL"), ("github_fixes", "GH2"), ("tools_more", "T2"), ("settings_list", "SL"), ("lead_more", "LM"), ("rooms_more", "RO"), ("rooms_more", "ROP"), ("docs_pages", "DP"), ("docs_folders", "DF"), ("planning", "PN"), ("planning_more", "PM"), ("shares", "SH"), ("people", "PP")), rows(("canvas", "G"), ("canvas_states", "G")), rows(("workbench", "G"), ("workbench_more", "G"))]  # stages 3, 4, 5 and 6, 8, 11
LATER = [rows(("github", "G"), ("github_issues", "G"), ("moving", "G")), rows(("yours", "Y"), ("yours", "Y2"), ("views", "VW")), rows(("rooms", "G"), ("routing", "R"), ("tools", "T"), ("company", "K"), ("together", "W"), ("together", "WP"), ("profiles", "PF"), ("profiles", "PFP"), ("openrouter", "OR"), ("places", "PL"), ("finding", "FD"), ("practice", "PR"), ("keys", "KY"), ("keys", "KY2"), ("companies", "CO"), ("companies", "CO2"), ("gets_there", "GT"), ("careful", "CR"), ("own_models", "OM"), ("own_models", "OM2"), ("bring_in", "BI"), ("walks", "WK"), ("release", "RL"), ("github_fixes", "GH2"), ("tools_more", "T2"), ("settings_list", "SL"), ("lead_more", "LM"), ("rooms_more", "RO"), ("rooms_more", "ROP"), ("docs_pages", "DP"), ("docs_folders", "DF"), ("planning", "PN"), ("planning_more", "PM"), ("saved_more", "SV"), ("saved_more", "SVP")), rows(("canvas", "G"), ("canvas_states", "G")), rows(("workbench", "G"), ("workbench_more", "G"))]  # stages 3, 4, 5 and 6, 8, 11
LATER = [rows(("github", "G"), ("github_issues", "G"), ("moving", "G")), rows(("yours", "Y"), ("yours", "Y2"), ("views", "VW")), rows(("rooms", "G"), ("routing", "R"), ("tools", "T"), ("company", "K"), ("together", "W"), ("together", "WP"), ("profiles", "PF"), ("profiles", "PFP"), ("openrouter", "OR"), ("places", "PL"), ("finding", "FD"), ("practice", "PR"), ("keys", "KY"), ("keys", "KY2"), ("companies", "CO"), ("companies", "CO2"), ("gets_there", "GT"), ("careful", "CR"), ("own_models", "OM"), ("own_models", "OM2"), ("bring_in", "BI"), ("walks", "WK"), ("release", "RL"), ("github_fixes", "GH2"), ("tools_more", "T2"), ("settings_list", "SL"), ("lead_more", "LM"), ("rooms_more", "RO"), ("rooms_more", "ROP"), ("docs_pages", "DP"), ("docs_folders", "DF"), ("planning", "PN"), ("planning_more", "PM"), ("setup_walk", "SW"), ("setup_rest", "SR")), rows(("canvas", "G"), ("canvas_states", "G")), rows(("workbench", "G"), ("workbench_more", "G"))]  # stages 3, 4, 5 and 6, 8, 11
LATER = [rows(("github", "G"), ("github_issues", "G"), ("moving", "G")), rows(("yours", "Y"), ("yours", "Y2"), ("views", "VW")), rows(("rooms", "G"), ("routing", "R"), ("tools", "T"), ("company", "K"), ("together", "W"), ("together", "WP"), ("profiles", "PF"), ("profiles", "PFP"), ("openrouter", "OR"), ("places", "PL"), ("finding", "FD"), ("practice", "PR"), ("keys", "KY"), ("keys", "KY2"), ("companies", "CO"), ("companies", "CO2"), ("gets_there", "GT"), ("careful", "CR"), ("own_models", "OM"), ("own_models", "OM2"), ("bring_in", "BI"), ("walks", "WK"), ("release", "RL"), ("github_fixes", "GH2"), ("tools_more", "T2"), ("settings_list", "SL"), ("lead_more", "LM"), ("rooms_more", "RO"), ("rooms_more", "ROP"), ("docs_pages", "DP"), ("docs_folders", "DF"), ("planning", "PN"), ("planning_more", "PM"), ("ways_more", "WM")), rows(("canvas", "G"), ("canvas_states", "G")), rows(("workbench", "G"), ("workbench_more", "G"))]  # stages 3, 4, 5 and 6, 8, 11
LATER = [rows(("github", "G"), ("github_issues", "G"), ("moving", "G")), rows(("yours", "Y"), ("yours", "Y2"), ("views", "VW")), rows(("rooms", "G"), ("routing", "R"), ("tools", "T"), ("company", "K"), ("together", "W"), ("together", "WP"), ("profiles", "PF"), ("profiles", "PFP"), ("openrouter", "OR"), ("places", "PL"), ("finding", "FD"), ("practice", "PR"), ("keys", "KY"), ("keys", "KY2"), ("companies", "CO"), ("companies", "CO2"), ("gets_there", "GT"), ("careful", "CR"), ("own_models", "OM"), ("own_models", "OM2"), ("bring_in", "BI"), ("walks", "WK"), ("release", "RL"), ("github_fixes", "GH2"), ("tools_more", "T2"), ("settings_list", "SL"), ("lead_more", "LM"), ("rooms_more", "RO"), ("rooms_more", "ROP"), ("docs_pages", "DP"), ("docs_folders", "DF"), ("planning", "PN"), ("planning_more", "PM"), ("rules_page", "RP")), rows(("canvas", "G"), ("canvas_states", "G")), rows(("workbench", "G"), ("workbench_more", "G"))]  # stages 3, 4, 5 and 6, 8, 11
PHONE = [rows(("phone", "P"))]  # stage 2, and what the later stages add to the phone
LATER = [rows(("github", "G"), ("github_issues", "G"), ("moving", "G")), rows(("yours", "Y"), ("yours", "Y2"), ("views", "VW")), rows(("rooms", "G"), ("routing", "R"), ("tools", "T"), ("company", "K"), ("together", "W"), ("together", "WP"), ("profiles", "PF"), ("profiles", "PFP"), ("openrouter", "OR"), ("places", "PL"), ("finding", "FD"), ("practice", "PR"), ("keys", "KY"), ("keys", "KY2"), ("companies", "CO"), ("companies", "CO2"), ("gets_there", "GT"), ("careful", "CR"), ("own_models", "OM"), ("own_models", "OM2"), ("bring_in", "BI"), ("walks", "WK"), ("release", "RL"), ("github_fixes", "GH2"), ("tools_more", "T2"), ("settings_list", "SL"), ("lead_more", "LM"), ("rooms_more", "RO"), ("rooms_more", "ROP"), ("docs_pages", "DP"), ("docs_folders", "DF"), ("planning", "PN"), ("planning_more", "PM")), rows(("canvas", "G"), ("canvas_states", "G")), rows(("workbench", "G"), ("workbench_more", "G"))]  # stages 3, 4, 5 and 6, 8, 11
PHONE = [rows(("phone", "P")), rows(("phone_more", "P2"))]  # stage 2, and what the later stages add to the phone
on_phone = lambda r: all(isinstance(small, tuple) and small[0] < 500 for *_, small in r)
PHONE += [[r for group in LATER for r in group if on_phone(r)]]
LATER = [[r for r in group if not on_phone(r)] for group in LATER]
NEW = FIRST + LATER + PHONE
todo.update({name: draw for group in NEW for r in group for name, _, draw, _ in r})
todo["AppIcon"] = importlib.import_module("icon").AppIcon
pages = {}
for name, spec in todo.items():
    if isinstance(spec, tuple): html = getattr(importlib.import_module(spec[0]), spec[1])()
    else: html = spec()
    pages[name] = html
    with open(os.path.join(OUT, name + ".dc.html"), "w", encoding="utf-8") as file: file.write(html)
    print(f"{name:14s} {len(html)//1024} KB")

# A link that names an issue or a file has to lead to a drawing that has it.
NAMES = re.compile(r"(?:NON|WEB)-\d+|[\w-]+\.(?:csv|mov|png|txt|pdf|html|zip|m4a|md)\b")
wrong = {(name, to, said) for name in (n for group in NEW for r in group for n, *_ in r) for to, text in re.findall(r'<a [^>]*?href="(\w+)\.dc\.html"[^>]*>(.*?)</a>', pages[name], re.S)
         for said in NAMES.findall(re.sub("<[^>]+>", " ", text)) if not re.search(re.escape(said) + r"\b", pages[to])}
print("links to something else than they name:", sorted(wrong) or "none")

W, H, G, R = 1440, 900, 80, 230
B = {}
def put(n, title, x, y, w=W, h=H, page="screens", app=True, inter=True):
    if n not in todo: return
    e = {"x": x, "y": y, "w": w, "h": h, "title": title, "page": page}
    if app: e["expand"] = "fill"
    if inter: e["is_interactive"] = True
    B[n + ".dc.html"] = e
row = lambda r: r * (H + R)
c = lambda i: i * (W + G)
put("Main", "Board", c(0), row(0)); put("List", "All issues", c(1), row(0), h=1010); put("Issue", "One issue", c(2), row(0))
put("Waiting", "Waiting on you", c(0), row(1)); put("Rooms", "Rooms: agents talking together", c(1), row(1)); put("Brain", "Shared brain", c(2), row(1))
put("Plan", "Plan: the orchestrator at work, and a chat with it", c(0), row(2)); put("Files", "Files: open and edit in the app", c(1), row(2)); put("Crew", "Crew and accounts", c(2), row(2), h=1010)
put("Appearance", "Appearance: themes, your own colors and fonts", c(0), row(3), h=importlib.import_module("more").APH)
put("Docs", "Docs: a wiki page with live issues", c(1), row(3), h=1010); put("Mockup", "Mockups: drawn inside the app", c(2), row(3))
put("AllDocs", "Docs home: every wiki in one place", c(0), row(4) + 60); put("BoardDark", "Board, dark", c(1), row(4) + 60, inter=False)
for i, (n, t) in enumerate([("PhoneWaiting", "Phone: waiting on you"), ("PhoneIssues", "Phone: issues"), ("PhoneRoom", "Phone: a room")]):
    put(n, t, i * 470, 0, 390, 844, "phone", app=False)
for r, (l, d, t, ic) in enumerate([("FleeceLight","FleeceDark","Fleece","pencil"),("SheepLight","ThemeSheep","Black Sheep","pencil"),("IndigoLight","ThemeIndigo","Indigo","yarn"),("ThemeMadder","MadderDark","Madder","stamp")]):
    put(l, f"{t}, light, {ic} icons", c(0), row(r), page="looks", inter=False); put(d, f"{t}, dark, {ic} icons", c(1), row(r), page="looks", inter=False)
put("Icons", "Icon sets and crew portraits", c(0), row(4), h=760, page="looks", app=False, inter=False)
put("AppIcon", "The app’s icon: three proposals", c(0), row(4) + 760 + R, importlib.import_module("icon").W, importlib.import_module("icon").H, page="looks", app=False, inter=False)
for page, groups, y in (("new", FIRST, 0), ("later", LATER, 0), ("phone", PHONE, 844 + R)):
    for group in groups:
        for r in group:
            x = 0
            for n, t, _, small in r:
                w, h = small if isinstance(small, tuple) else (960, 640) if small else (W, H)
                put(n, t, x, y, w, h, page=page, app=w >= 500, inter=not n.endswith("Dark"))
                x += w + G
            y += H + R
        y += R  # a wider gap between two groups
idx = {"v": 3, "createdOnFiles": {"v": 1, "at": "2026-12-24T20:00:31Z"},
  "title": "Nonlinear mockups", "launch": {"view": "canvas", "page": "screens"},
  "pages": [{"id": "screens", "name": "Mac screens"}, {"id": "phone", "name": "Phone"}, {"id": "looks", "name": "Themes and icons"}, {"id": "new", "name": "New in 1b"}, {"id": "later", "name": "Later stages"}],
  "boards": B, "order": list(B), "notes": {}, "designSystems": []}
with open(os.path.join(OUT, "canvas.json"), "w", encoding="utf-8") as file: json.dump(idx, file, indent=1)
print("artboards:", len(B))
