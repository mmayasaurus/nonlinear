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
NEW = [importlib.import_module("daily").A, importlib.import_module("needs_you").B, importlib.import_module("setup").C + importlib.import_module("accounts").C + importlib.import_module("teams").C, importlib.import_module("usage").U, importlib.import_module("rest").D, importlib.import_module("issue").E + importlib.import_module("issue_states").E + importlib.import_module("day").E + importlib.import_module("waiting").E + importlib.import_module("files").E + importlib.import_module("small_ones").E, importlib.import_module("chats").F + importlib.import_module("chat_states").F]  # one for each group of stage 1b, each a list of rows; the last one is the chats
NEW.append(importlib.import_module("yours").Y)  # stage 4, make it yours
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
y = 0
for group in NEW:
    if group is PHONE: y = 844 + R
    for r in group:
        x = 0
        for n, t, _, small in r:
            w, h = small if isinstance(small, tuple) else (960, 640) if small else (W, H)
            put(n, t, x, y, w, h, page="phone" if group is PHONE else "new", app=h not in (844, 568), inter=not n.endswith("Dark"))
            x += w + G
        y += H + R
    y += R  # a wider gap between two groups
idx = {"v": 3, "createdOnFiles": {"v": 1, "at": "2026-12-24T20:00:31Z"},
  "title": "Nonlinear mockups", "launch": {"view": "canvas", "page": "screens"},
  "pages": [{"id": "screens", "name": "Mac screens"}, {"id": "phone", "name": "Phone"}, {"id": "looks", "name": "Themes and icons"}, {"id": "new", "name": "New in 1b"}],
  "boards": B, "order": list(B), "notes": {}, "designSystems": []}
with open(os.path.join(OUT, "canvas.json"), "w", encoding="utf-8") as file: json.dump(idx, file, indent=1)
print("artboards:", len(B))
