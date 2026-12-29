#!/usr/bin/env python3
"""Makes the app's icons again, from the drawing that the owner chose: `tool` and `sign("c")` in
docs/mockups/icon.py. Run it when that drawing changes, and commit what it writes.

    scripts/make-icons.py [folder with icon.py]

What it writes, in crates/app/icons:

    icon.svg, icon-32.svg, icon-16.svg   the icon, and its two smallest sizes, which are
                                         drawings of their own
    menu-bar.svg                         the sign in the menu bar, in one color
    icon.icns                            every size that the Mac asks for
    Assets.car                           the same ten pictures, as Xcode packs them
    icon.png                             the icon at 512
    menu-bar.png                         the sign as the menu bar takes it

And for the iPhone's Home Screen, in web/src/phone:

    home-screen.png                      the icon at 180, up to every edge

Why both of the last two: macOS 26 takes the sizes 16 and 32 from an .icns only inside a gray
tile, and so a good deal smaller. From an asset catalog it takes them as they are.

It needs tauri-cli, which draws the pictures (see build-app.sh for the version), and Apple's
iconutil and actool. The second one comes with Xcode. Inside a command sandbox iconutil says only
that it failed, so run this outside of one. From the same drawing, with the same tools, every file
comes out the same.

The shape is 824 wide on a canvas of 1024. A Mac before macOS 26 shows the picture as it is, so
the margin has to be in it, and Apple's own icons have that one. At 16 the drawing uses a
smaller one, because it would lose too much there.
"""

import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

TOP = Path(__file__).resolve().parent.parent
ICONS = TOP / "crates/app/icons"
PHONE = TOP / "web/src/phone"
THEME = "fleece-l"

# The names and pixels are Apple's, for an .iconset. What is 32 pixels wide or less comes from
# its own drawing, and isn't made smaller from the big one.
ICONSET = [(16, 1), (16, 2), (32, 1), (32, 2), (128, 1), (128, 2), (256, 1), (256, 2), (512, 1), (512, 2)]

# Tauri's icon in the menu bar is at most 22 points high, and what is bigger is made smaller.
# With 44 pixels nothing is: 2 for each point, and on an older screen exactly every second one.
# The sign itself is 18 points, as it is drawn.
BAR, SIGN = 22, 18


def plain(svg, colors):
    """The drawing as a file of its own: with its colors written out, and without what only the
    page around it needs."""

    def mix(found):
        much = float(found[2]) / 100
        a, b = (bytes.fromhex(color[1:]) for color in (found[1], found[3]))
        return "#" + "".join(f"{round(x * much + y * (1 - much)):02X}" for x, y in zip(a, b))

    svg = re.sub(r"var\(--(\w+)\)", lambda found: colors[found[1]], svg)
    svg = re.sub(r"color-mix\(in srgb, (#\w{6}) ([\d.]+)%, (#\w{6})\)", mix, svg)
    svg = svg.replace("currentColor", "#000000")
    svg = re.sub(r'style="stop-color: (#\w{6})"', r'stop-color="\1"', svg)
    svg = re.sub(r"></(path|stop|feGaussianBlur)>", "/>", svg)
    inner = re.fullmatch(r"<svg [^>]*>(.*)</svg>", svg, re.S)[1]
    wrong = re.search(r"var\(|color-mix|style=|class=|currentColor", inner)
    if wrong:
        sys.exit(f"The drawing has something that this script doesn't know: {wrong[0]}")
    return re.sub(r"(<(?:/?defs|/?g|/?mask|/?clipPath|/?linearGradient|/?filter|path)\b)", r"\n\1", inner)


def to_the_edges(inner):
    """The icon for the iPhone. That one cuts the round corners itself, and makes black of what one
    can see through. So this is only what lies inside of the shape, on a ground without corners,
    and without the shadow and the rim."""
    ground, shape = 'fill="url(#g-c512)"/>', r'\n<path d="[^"]*" '
    for what in (shape + r'fill="#\w{6}" opacity="\.2" [^>]*/>', shape + r'fill="none" stroke="#\w{6}" stroke-width="6" opacity="0\.5"/>'):
        inner, found = re.subn(what, "", inner)
        if found != 1:
            sys.exit(f"The icon has a shadow or a rim {found} times, and this script looks for one of each. Look at the drawing.")
    inner, found = re.subn(shape + re.escape(ground), f'\n<path d="M0 0H1024V1024H0Z" {ground}', inner)
    if found != 1:
        sys.exit(f"The icon has its ground {found} times, and this script looks for one. Look at the drawing.")
    return inner


def file(inner, function, box="0 0 1024 1024"):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}">\n'
        f"<!-- Made by scripts/make-icons.py from {function} in docs/mockups/icon.py. -->"
        f"{inner}\n</svg>\n"
    )


def draw(svg, sizes, to):
    """Draws an SVG at each of these sizes, in pixels. Gives back where each one is."""
    to.mkdir()
    sizes = sorted(set(sizes))
    asked = [word for size in sizes for word in ("--png", str(size))]
    subprocess.run(["cargo", "tauri", "icon", *asked, "--output", to, svg], cwd=TOP / "crates/app", check=True)
    return {size: to / f"{size}x{size}.png" for size in sizes}


def catalog(iconset, folder):
    """Packs the pictures as an asset catalog, as Xcode does it."""
    source = folder / "Assets.xcassets"
    images = source / "AppIcon.appiconset"
    images.mkdir(parents=True)
    info = {"author": "xcode", "version": 1}
    all_ = []
    for size, scale in ICONSET:
        name = named(size, scale)
        (images / name).write_bytes((iconset / name).read_bytes())
        all_.append({"idiom": "mac", "size": f"{size}x{size}", "scale": f"{scale}x", "filename": name})
    (source / "Contents.json").write_text(json.dumps({"info": info}))
    (images / "Contents.json").write_text(json.dumps({"images": all_, "info": info}))
    made = folder / "made"
    made.mkdir()
    least = json.loads((TOP / "crates/app/tauri.conf.json").read_text())
    least = least["bundle"]["macOS"]["minimumSystemVersion"]
    subprocess.run(
        ["actool", source, "--compile", made, "--app-icon", "AppIcon", "--platform", "macosx"]
        + ["--target-device", "mac", "--minimum-deployment-target", least]
        + ["--output-partial-info-plist", folder / "part.plist", "--errors", "--warnings"]
        + ["--output-format", "human-readable-text"],
        check=True,
    )
    return made / "Assets.car"


def named(size, scale):
    return f"icon_{size}x{size}{'@2x' if scale == 2 else ''}.png"


def main():
    drawings = Path(sys.argv[1]) if len(sys.argv) > 1 else TOP / "docs/mockups"
    if not (drawings / "icon.py").is_file():
        sys.exit(f"There is no icon.py in {drawings}. Name the folder that has it.")
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(drawings.resolve()))
    import icon
    import kit

    colors = dict(zip(kit.KEYS, kit.T[THEME].split()))
    # On the sheet each drawing gets names of its own inside. A file has them for itself.
    icon.own = lambda inner: inner
    edge = 1024 * (BAR - SIGN) / SIGN / 2
    box = f"{-edge:.3f} {-edge:.3f} {1024 + 2 * edge:.3f} {1024 + 2 * edge:.3f}"
    sign = plain(icon.sign("c"), colors)
    # The thread's round end is a little longer than the needle is wide, and would stand on its
    # other side as a speck. So the thread is seen only as far as the needle's middle, as in the
    # icon. This looks for the words of the drawing: if they change, nobody may get the speck
    # without a word.
    all_of_it, a_part = (f'd="M0 0H{wide}V1024H0Z" fill="white"' for wide in (1024, 730))
    if (found := sign.count(all_of_it)) != 1:
        sys.exit(
            f'sign("c") in {drawings / "icon.py"} has {all_of_it} {found} times, and this script needs it'
            " exactly once, to cut the thread at the needle's middle. Look at the drawing, and"
            " then change this script. Nothing was written."
        )
    sign = sign.replace(all_of_it, a_part)

    own = {"icon": 512, "icon-32": 32, "icon-16": 16}
    for name, size in own.items():
        (ICONS / f"{name}.svg").write_text(file(plain(icon.tool(size), colors), f"tool({size})"))
    (ICONS / "menu-bar.svg").write_text(file(sign, 'sign("c")', box))

    with tempfile.TemporaryDirectory() as folder:
        folder = Path(folder)
        pixels = [size * scale for size, scale in ICONSET]
        drawn = draw(ICONS / "icon.svg", [n for n in pixels if n > 32], folder / "big")
        drawn |= draw(ICONS / "icon-32.svg", [32], folder / "32")
        drawn |= draw(ICONS / "icon-16.svg", [16], folder / "16")
        iconset = folder / "icon.iconset"
        iconset.mkdir()
        for size, scale in ICONSET:
            (iconset / named(size, scale)).write_bytes(drawn[size * scale].read_bytes())
        subprocess.run(["iconutil", "--convert", "icns", "--output", ICONS / "icon.icns", iconset], check=True)
        (ICONS / "Assets.car").write_bytes(catalog(iconset, folder).read_bytes())
        (ICONS / "icon.png").write_bytes(drawn[512].read_bytes())
        whole = folder / "home-screen.svg"
        whole.write_text(file(to_the_edges(plain(icon.tool(512), colors)), "tool(512)", "100 100 824 824"))
        (PHONE / "home-screen.png").write_bytes(draw(whole, [180], folder / "phone")[180].read_bytes())
        bar = draw(ICONS / "menu-bar.svg", [2 * BAR], folder / "bar")
        (ICONS / "menu-bar.png").write_bytes(bar[2 * BAR].read_bytes())


if __name__ == "__main__":
    main()
