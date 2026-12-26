"""Compile a static product page. No application code or workspace data is copied."""
import argparse
from html import escape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT / "packaging"))
from downloads import ARCHES, PREFIX, TARGETS, VERSION, downloads, manifest

REPO = "https://github.com/FernandoSLuz/campus"
SITE = "https://fernandosluz.github.io/campus/"
ASSETS = f"{REPO}/releases/download/v{VERSION}/"

# The order is also the radio group's keyboard order.
VIEWS = {
    "isometric": ("Map", "See which desks need your attention.",
                  "Studio island with two pending requests and provider balances.",
                  "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15"),
    "explore": ("Explore", "Walk in or ride the campus tram.",
                "A character beside the green tram at the Studio entrance.",
                "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M16 8l-2.5 5.5L8 16l2.5-5.5z"),
    "platform": ("Platform", "Check provider usage one floor above the desks.",
                 "An astronaut beside Claude and Antigravity racks above the project desks.",
                 "M3 21h18 M5 21V7l7-4 7 4v14 M9 10h1m4 0h1m-6 4h1m4 0h1 M11 21v-3h2v3"),
    "flight": ("Flight", "Navigate by radar and check your limits in flight.",
               "Cockpit radar and provider gauges facing the ringed planet Lyra Station.",
               "M14 5c2-2 5-2 7-2 0 2 0 5-2 7l-6 6-5-5z M10 9H6l-3 4 5-1 M15 14v4l-4 3 1-5 M6 16l-3 4 4-2 M16 8h.01"),
}
LINUX = {
    "deb": "Debian, Ubuntu, Mint",
    "rpm": "Fedora",
    "pkg.tar.zst": "Arch Linux",
    "tar.gz": "Portable Linux",
}


def gallery():
    controls, pictures = [], []
    for mode, (name, caption, alt, icon) in VIEWS.items():
        checked = " checked" if mode == "isometric" else ""
        controls.append(
            f'<label for="show-{mode}"><input id="show-{mode}" type="radio" name="view" value="{mode}"{checked}>'
            f'<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="{icon}"/></svg>'
            f'{name}</label>')
        loading = ' fetchpriority="high"' if checked else ' loading="lazy"'
        pictures.append(
            f'<figure id="view-{mode}"><div class="shot">'
            f'<img src="{mode}.jpg" alt="{alt}" width="1260" height="713"{loading}></div>'
            f'<figcaption>{caption} <a href="{mode}.jpg" aria-label="Full size {name} screenshot">Full size '
            '<span aria-hidden="true">↗</span></a></figcaption></figure>')
    return "\n".join(controls), "\n".join(pictures)


def installer(name, label, system):
    return (f'<a href="{ASSETS}{PREFIX}-{name}">{label}<span class="sr"> for {system}</span>'
            '<span aria-hidden="true">↓</span></a>')


def installers():
    windows = "".join(installer(f"Windows-{arch}.exe", "Intel / AMD · x64" if arch == "x64" else "ARM64", "Windows")
                      for arch in ARCHES)
    mac = installer("macOS-universal.pkg", "Universal · Intel &amp; Apple silicon", "macOS")
    linux = []
    for suffix, name in LINUX.items():
        files = "".join(installer(f"Linux-{arch}.{suffix}", arch, f"{name} (.{suffix})") for arch in ARCHES)
        linux.append(f'<div class="format"><span>{name} <small>.{suffix}</small></span><div class="files">{files}</div></div>')
    return f"""
      <details id="windows"><summary>Windows <small>Setup · .exe</small></summary>
        <div class="files">{windows}</div></details>
      <details id="macos"><summary>macOS <small>13.5+ · .pkg</small></summary>
        <div class="files">{mac}</div></details>
      <details id="linux"><summary>Linux <small>4 formats</small></summary>
        <p>Choose x64 for Intel or AMD, or arm64 for 64-bit ARM. You’ll need glibc 2.28 or later, libstdc++ and xdg-open.</p>
        {''.join(linux)}
        <p class="picker"><strong>Project folders.</strong> Fedora and Arch packages require Zenity.
          Debian-based systems and portable installs can use Zenity or KDialog.</p>
      </details>
    """


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        link = dict(attrs).get("href", "")
        if link.startswith(ASSETS):
            self.links.append(link.removeprefix(ASSETS))


def render():
    controls, pictures = gallery()
    tools = json.loads(subprocess.check_output([
        "node", "--input-type=module", "--eval",
        "import { TOOLS } from './nucleo/tools.js'; console.log(JSON.stringify(TOOLS.map(t=>t.name)))",
    ], cwd=ROOT))
    license_text = (ROOT / "LICENSE").read_text(encoding="utf-8")
    author = re.search(r"^Copyright \(c\) \d{4} (.+)$", license_text, re.MULTILINE)
    if not author:
        raise ValueError("Expected the developer credit in LICENSE")
    funding = (ROOT / ".github/FUNDING.yml").read_text(encoding="utf-8")
    coffee = re.search(r"^buy_me_a_coffee:\s*([a-zA-Z0-9_-]+)\s*$", funding, re.MULTILINE)
    if not coffee:
        raise ValueError("Expected a public funding handle")
    context = {
        "version": VERSION, "prefix": PREFIX, "repo": REPO, "site": SITE, "author": escape(author[1]),
        "channel": "Release candidate" if "-rc." in VERSION else "Release",
        "release": f"{REPO}/releases/tag/v{VERSION}", "assets": ASSETS,
        "docs": f"{REPO}/blob/main/docs/", "support": "https://www.buymeacoffee.com/" + coffee[1],
        "controls": controls, "pictures": pictures, "installers": installers(),
        "tools": "".join(f"<li>{escape(name)}</li>" for name in tools),
    }
    page = re.sub(r"{{(\w+)}}", lambda m: context[m[1]], (HERE / "index.html").read_text(encoding="utf-8"))
    links = Links()
    links.feed(page)
    expected = {key for key, (kind, _) in downloads(TARGETS).items() if kind not in ("web", "offline")}
    if sorted(links.links) != sorted([*expected, "SHA256SUMS"]) or "{{" in page:
        raise ValueError("Check the download links against the release inventory")
    return page


def build(output, release=None):
    if release is not None:
        manifest(release, downloads(TARGETS), verify=True)
    page = render()
    inputs = [HERE / "page.js", HERE / "page.css", ROOT / "pagina/campus.svg",
              *(ROOT / f".github/views/{name}.jpg" for name in VIEWS)]
    files = {}
    for path in inputs:
        if not path.is_file() or path.resolve() != path:
            raise ValueError("Expected a regular site asset")
        files[path.name] = path.read_bytes()
    # Never overwrite a previous build or copy an arbitrary directory.
    output.mkdir(parents=True, exist_ok=False)
    (output / "index.html").write_text(page, encoding="utf-8", newline="\n")
    (output / ".nojekyll").touch()
    for name, data in files.items():
        (output / name).write_bytes(data)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="A new directory")
    parser.add_argument("--release", type=Path, help="Verify the complete release before building")
    args = parser.parse_args()
    build(args.output, args.release)
    print(f"Campus {VERSION} page built in {args.output}")
