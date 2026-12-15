"""Platform-specific layouts and metadata. See docs/packaging.md."""

import json
import os
import plistlib
import shutil
import struct
import subprocess
import tarfile
from pathlib import Path
from xml.etree import ElementTree as xml

HERE = Path(__file__).resolve().parent
ICON = HERE.parent / "pagina/campus.svg"


def numeric(version):
    return version.replace("-rc.", ".") if "-rc." in version else version + ".65535"


def draw(size):
    return subprocess.check_output(
        ["rsvg-convert", "-w", str(size), "-h", str(size), ICON]
    )


def kb(root):
    return sum(
        (p.stat().st_size + 1023) // 1024 for p in root.rglob("*") if p.is_file()
    )


def windows(chain, app, work, out, version, arches):
    # Cache the NSIS verifier so the next step can run offline.
    chain.archive("7zip")
    nsis = chain.debs("nsis", "nsis-common")
    icon = work / "Campus.ico"
    subprocess.run(
        [
            shutil.which("magick") or "convert",
            "png:-",
            "-define",
            "icon:auto-resize=256,64,48,32,16",
            icon,
        ],
        input=draw(256),
        check=True,
    )

    def compile_script(name, output, *flags):
        subprocess.run(
            [
                nsis / "bin/makensis",
                "-V2",
                f"-DOUTPUT={output}",
                f"-DICON={icon}",
                f"-DVERSION={version}",
                f"-DNUMERIC={numeric(version)}",
                *flags,
                HERE / "windows" / name,
            ],
            env={**os.environ, "NSISDIR": str(nsis / "share/nsis")},
            check=True,
        )

    stage = work / "Campus"
    shutil.copytree(app, stage / "app")
    compile_script("launcher.nsi", stage / "Campus.exe")
    for arch in arches:
        chain.runtime("win", arch, stage / "runtime")
        remove = work / "remove.nsh"
        guard = work / "guard.nsh"
        # Deleting only manifest entries leaves user-created files untouched.
        directories = []
        with remove.open("w") as script:
            for f in sorted(stage.rglob("*"), reverse=True):
                rel = str(f.relative_to(stage)).replace("/", "\\")
                if any(c in rel for c in '$"\n\r*?'):
                    raise ValueError("Invalid installer path")
                if f.is_dir():
                    directories.append(rel)
                command = "Delete" if f.is_file() else "RMDir"
                script.write(f'{command} "$INSTDIR\\{rel}"\n')
        # Inspect parents before children and before the first deletion.
        with guard.open("w") as script:
            for rel in reversed(directories):
                script.write(f'!insertmacro CheckDirectory "$INSTDIR\\{rel}"\n')
        flags = ["-DARM"] if arch == "arm64" else []
        compile_script(
            "setup.nsi",
            out / f"Campus-{version}-Windows-{arch}.exe",
            f"-DSTAGE={stage}",
            f"-DREMOVE={remove}",
            f"-DGUARD={guard}",
            f"-DSIZE={kb(stage)}",
            *flags,
        )


def linux(chain, app, work, out, version, arches):
    nfpm = chain.nfpm()
    desktop = HERE / "linux/campus.desktop"
    launcher = HERE / "linux/campus"
    subprocess.run(["desktop-file-validate", desktop], check=True)
    stage = work / "Campus"
    shutil.copytree(app, stage / "app")
    shutil.copy(launcher, stage / "Campus")
    shutil.copyfile(ICON, stage / "campus.svg")
    for arch in arches:
        chain.runtime("linux", arch, stage / "runtime")
        prefix = f"Campus-{version}-Linux-{arch}"
        if arch == "x64":
            subprocess.run([stage / "Campus", "--self-test"], check=True)

        def portable(info):
            info.uid = info.gid = 0
            info.uname = info.gname = "root"
            return info

        with tarfile.open(out / (prefix + ".tar.gz"), "w:gz", compresslevel=6) as tar:
            tar.add(stage, arcname="Campus", filter=portable)
        config = {
            "name": "campus",
            "arch": {"x64": "amd64", "arm64": "arm64"}[arch],
            "platform": "linux",
            "release": "1",
            "license": "MIT",
            "section": "devel",
            "maintainer": "Fernando Silva da Luz <51529517+FernandoSLuz@users.noreply.github.com>",
            "description": "Explore coding sessions in four worlds and write reviewed follow-ups from your desk.",
            "contents": [
                {"src": str(stage / "app"), "dst": "/opt/campus/app", "type": "tree"},
                {
                    "src": str(stage / "runtime"),
                    "dst": "/opt/campus/runtime",
                    "type": "tree",
                },
                {"src": str(launcher), "dst": "/usr/bin/campus"},
                {"src": str(desktop), "dst": "/usr/share/applications/campus.desktop"},
                {
                    "src": str(ICON),
                    "dst": "/usr/share/icons/hicolor/scalable/apps/campus.svg",
                },
                {
                    "src": str(app / "LICENSE"),
                    "dst": "/usr/share/licenses/campus/LICENSE",
                },
                {
                    "src": str(app / "THIRD_PARTY_NOTICES.md"),
                    "dst": "/usr/share/licenses/campus/THIRD_PARTY_NOTICES.md",
                },
            ],
        }
        # Versions must sort the RC before the final release on each distro.
        for packager, ext, deps in [
            (
                "deb",
                "deb",
                ["libc6 (>= 2.28)", "libstdc++6", "xdg-utils", "zenity | kdialog"],
            ),
            ("rpm", "rpm", ["glibc >= 2.28", "libstdc++", "xdg-utils", "zenity"]),
            ("archlinux", "pkg.tar.zst", ["glibc", "gcc-libs", "xdg-utils", "zenity"]),
        ]:
            v = version.replace("-rc.", "rc" if packager == "archlinux" else "~rc.")
            settings = {
                **config,
                "archlinux": {"packager": config["maintainer"]},
                "version": v,
                "version_schema": "none",
                "depends": deps,
            }
            if packager == "rpm":
                # RPM only cleans up directories it owns. Leave shared parents
                # and any files added by the user alone.
                settings["contents"] = [
                    {"dst": "/opt/campus", "type": "dir"},
                    {"dst": "/usr/share/licenses/campus", "type": "dir"},
                    *config["contents"],
                ]
            filename = work / "nfpm.yaml"
            filename.write_text(json.dumps(settings))
            target = out / (prefix + "." + ext)
            subprocess.run(
                [nfpm, "package", "-f", filename, "-p", packager, "-t", target],
                check=True,
            )


def icns(path):
    # Multi-resolution icons preserve fine lines on Retina displays.
    blocks = bytearray()
    for kind, size in [
        (b"icp4", 16),
        (b"icp5", 32),
        (b"icp6", 64),
        (b"ic07", 128),
        (b"ic08", 256),
        (b"ic09", 512),
        (b"ic10", 1024),
    ]:
        png = draw(size)
        blocks += struct.pack(">4sI", kind, len(png) + 8) + png
    path.write_bytes(struct.pack(">4sI", b"icns", len(blocks) + 8) + blocks)


def macos(chain, app, work, out, version, arches):
    # lipo wraps the two official Mach-O slices without changing either one.
    lipo = shutil.which("llvm-lipo") or next(
        iter(sorted(Path("/usr/bin").glob("llvm-lipo-*"))), None
    )
    if not lipo:
        raise RuntimeError("Install llvm for llvm-lipo")
    xar = chain.debs("xar", "libxar1", "libxml2", "libicu76")
    bom = chain.bom()
    payload = work / "payload"
    contents = payload / "Campus.app/Contents"
    resources = contents / "Resources"
    binary = contents / "MacOS/Campus"
    binary.parent.mkdir(parents=True)
    shutil.copyfile(HERE / "macos/Campus", binary)
    binary.chmod(0o755)
    shutil.copytree(app, resources / "app")
    icns(resources / "Campus.icns")
    runtime = resources / "runtime"
    runtime.mkdir()
    nodes = [chain.runtime("darwin", arch, work / arch) for arch in arches]
    subprocess.run([lipo, "-create", *nodes, "-output", runtime / "node"], check=True)
    (runtime / "node").chmod(0o755)
    if not all(
        (node.parent / "LICENSE.txt").read_bytes()
        == (nodes[0].parent / "LICENSE.txt").read_bytes()
        for node in nodes
    ):
        raise ValueError("Inconsistent Node license across macOS architectures")
    shutil.copyfile(nodes[0].parent / "LICENSE.txt", runtime / "LICENSE.txt")
    identity = "studio.lamplight.campus"
    # The version of a final build must sort above its release candidates.
    major, minor, patch, revision = map(int, numeric(version).split("."))
    bundle_version = f"{major + 1}.{minor}.{patch}" + (
        f"fc{revision}" if "-rc." in version else ""
    )
    plist = {
        "CFBundleName": "Campus",
        "CFBundleDisplayName": "Campus",
        "CFBundleIdentifier": identity,
        "CFBundleExecutable": "Campus",
        "CFBundleIconFile": "Campus.icns",
        "CFBundlePackageType": "APPL",
        "CFBundleInfoDictionaryVersion": "6.0",
        "CFBundleShortVersionString": f"{major}.{minor}.{patch}",
        "CFBundleVersion": bundle_version,
        "LSMinimumSystemVersion": "13.5",
        "LSApplicationCategoryType": "public.app-category.developer-tools",
        "NSHighResolutionCapable": True,
        "LSUIElement": True,
        "NSHumanReadableCopyright": "Copyright 2026 Fernando Silva da Luz",
    }
    (contents / "Info.plist").write_bytes(plistlib.dumps(plist))
    files = sorted(p.relative_to(payload).as_posix() for p in payload.rglob("*"))
    pkg = work / "package"
    pkg.mkdir()
    subprocess.run(
        [bom / "mkbom", "-u", "0", "-g", "80", payload, pkg / "Bom"], check=True
    )
    # No installer scripts, environment access or registration hooks.
    entries = b".\0" + b"".join(b"./" + os.fsencode(name) + b"\0" for name in files)
    with (
        (pkg / "Payload").open("wb") as raw,
        subprocess.Popen(
            ["gzip", "-n", "-6"], stdin=subprocess.PIPE, stdout=raw
        ) as compressor,
    ):
        subprocess.run(
            [
                "cpio",
                "--quiet",
                "--null",
                "--create",
                "--format=odc",
                "--owner=0:80",
                "--renumber-inodes",
            ],
            input=entries,
            cwd=payload,
            stdout=compressor.stdin,
            check=True,
        )
        compressor.stdin.close()
        if compressor.wait():
            raise RuntimeError("Compression failed")
    component = xml.Element(
        "pkg-info",
        {
            "format-version": "2",
            "identifier": identity + ".pkg",
            "version": numeric(version),
            "install-location": "/Applications",
            "auth": "root",
            "relocatable": "false",
            "overwrite-permissions": "false",
        },
    )
    xml.SubElement(
        component,
        "payload",
        {"numberOfFiles": str(len(files) + 1), "installKBytes": str(kb(payload))},
    )
    xml.SubElement(
        component,
        "bundle",
        {
            "id": identity,
            "path": "./Campus.app",
            "CFBundleShortVersionString": plist["CFBundleShortVersionString"],
            "CFBundleVersion": bundle_version,
        },
    )
    for policy in ("bundle-version", "upgrade-bundle", "strict-identifier"):
        xml.SubElement(xml.SubElement(component, policy), "bundle", {"id": identity})
    # This is a complete bundle replacement, never a partial update.
    xml.SubElement(component, "update-bundle")
    xml.SubElement(component, "atomic-update-bundle")
    xml.ElementTree(component).write(
        pkg / "PackageInfo", encoding="utf-8", xml_declaration=True
    )
    target = out / f"Campus-{version}-macOS-universal.pkg"
    subprocess.run(
        [
            xar / "bin/xar",
            "--compression",
            "none",
            "-cf",
            target,
            "Bom",
            "PackageInfo",
            "Payload",
        ],
        cwd=pkg,
        env={**os.environ, "LD_LIBRARY_PATH": str(xar / "lib/x86_64-linux-gnu")},
        check=True,
    )
