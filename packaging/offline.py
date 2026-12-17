"""Offline one-file demo from the already-built static site. No server, network, or profile."""

import base64
import hashlib
import json
import posixpath
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
site = Path(sys.argv[2]) if len(sys.argv) > 2 else root / "dist-site"
out = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "dist" / "Campus.html"
out.parent.mkdir(exist_ok=True, parents=True)
assert site.joinpath("index.html").is_file()
page = (site / "index.html").read_text(encoding="utf-8")
icon = base64.b64encode((site / "campus.svg").read_bytes()).decode()
page = page.replace(
    'href="campus.svg"', 'href="data:image/svg+xml;base64,' + icon + '"'
)
files = {
    p.relative_to(site).as_posix(): p.read_text(encoding="utf-8") for p in sorted(site.rglob("*.js"))
}
assert not any("servidor/" in x or "adaptadores/t3" in x for x in files)
print(len(files), "static modules")
manifests = {
    str(p.parent.name): json.loads(p.read_text(encoding="utf-8"))
    for p in sorted(site.rglob("pack.json"))
}
assert len(manifests) == 3


def js(content):
    return (
        json.dumps(content, ensure_ascii=False, separators=(",", ":"))
        .replace("<", r"\u003c")
        .replace("\u2028", r"\u2028")
        .replace("\u2029", r"\u2029")
    )


# Make module names absolute within the in-memory import map. All
# application logic, WebGL code and module boundaries remain in place.
imports = re.compile(r"""(\bfrom\s+|\bimport\s*(?:\(\s*)?)(["'])([^"'\r\n]+)(\2)""")


def qualify(source, key):
    def spec(m):
        name = m[3]
        if name == "three":
            name = "three/build/three.module.js"
        elif name.startswith("three/addons/"):
            name = "three/examples/jsm/" + name[len("three/addons/") :]
        elif name.startswith("/base/"):
            name = "pacotes" + name
        elif name.startswith(("/nucleo/", "/pacote/")):
            name = name[1:]
        elif name.startswith(("./", "../")):
            name = posixpath.normpath(
                posixpath.join("/", posixpath.dirname(key), name)
            )[1:]
        else:
            if m[3].endswith(".js"):
                raise RuntimeError((key, m[3]))
            return m[0]
        if name not in files and not name.startswith("pacote/"):
            if name in ("prova-recorte.js", "prova-ordem.js"):
                return m[0]
            raise ValueError((key, name))
        return m[1] + m[2] + "bundle/" + name + m[4]

    return imports.sub(spec, source)


for key, src in files.items():
    if key == "carregar-pacote.js":
        assert src.count("import(url)") == 1
        src = src.replace("import(url)", 'import("bundle"+url)')
    if key == "demo-estatico.js":
        before = "const manifestUrl = new URL(`./pacotes/${pack}/pack.json`, document.baseURI);"
        assert before in src
        src = src.replace(
            before,
            "const manifestUrl = URL.createObjectURL(new Blob([JSON.stringify("
            + js(manifests)
            + '[pack])], {type:"application/json"}));',
        )
    files[key] = qualify(src, key)
page = re.sub(
    r'<link rel="stylesheet" href="([a-z.-]+)">',
    lambda m: "<style>\n" + (site / m[1]).read_text(encoding="utf-8") + "\n</style>",
    page,
)
page = page.replace(
    '<meta charset="utf-8">',
    """<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src blob: data:; connect-src blob:; object-src 'none'; base-uri 'none'; form-action 'none'">""",
)
page = page.replace(
    '  var p = new URLSearchParams(location.search).get("pack");',
    """  if (!location.search) {
    try { history.replaceState(null, "", "?mode=explore&pack=studio&motion=events"); } catch {}
  }
  var p = new URLSearchParams(location.search).get("pack");""",
)
a = page.index('  var s = document.createElement("script");')
b = page.index("  document.currentScript.after(s);", a)
page = (
    page[:a]
    + """  const files=__MODULES__, imports={};
  for (const [id,source] of Object.entries(files)) {
    const target=URL.createObjectURL(new Blob([source],{type:"text/javascript"}));
    imports['bundle/'+id]=target;
    if(id.startsWith('pacotes/'+pack+'/')) imports['bundle/pacote/'+id.slice(pack.length+9)]=target;
  }
  document.addEventListener('DOMContentLoaded',()=>{
    document.getElementById('offline-credit').href=URL.createObjectURL(new Blob([__CREDITS__],{type:"text/plain;charset=utf-8"}))
  });
  var s = document.createElement("script");
  s.type = "importmap";s.textContent=JSON.stringify({imports});
""".replace("__MODULES__", js(files)).replace(
        "__CREDITS__", js((site / "licenses.txt").read_text(encoding="utf-8"))
    )
    + page[b:]
)
page = page.replace('<link rel="modulepreload" href="app.js" fetchpriority="high">', "")
page = page.replace(
    '<a href="./licenses.txt"', '<a id="offline-credit" href="#credits"'
)
page = page.replace(
    'await import("./demo-estatico.js")', 'await import("bundle/demo-estatico.js")'
).replace('await import("./app.js")', 'await import("bundle/app.js")')
assert 'id="offline-credit"' in page
assert "modulepreload" not in page
out.write_text(page, encoding="utf-8", newline="\n")
print(out.name, len(out.read_bytes()), hashlib.sha256(out.read_bytes()).hexdigest())
