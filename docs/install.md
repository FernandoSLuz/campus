# Install Campus

**Just exploring?** Download the [offline HTML demo](https://github.com/FernandoSLuz/campus/releases/download/v0.1.0-rc.2/Campus-0.1.0-rc.2.html) and open it in a current desktop browser. All four worlds work with the network disconnected. The people, projects, limits and messages in the demo are fictional. To host the same demo on a website, unpack the [web ZIP](https://github.com/FernandoSLuz/campus/releases/download/v0.1.0-rc.2/Campus-0.1.0-rc.2-Web.zip) and serve its contents over HTTPS.

**Want to work with your own sessions?** Install the app on the computer where your coding tools run. Campus includes its own Node.js runtime. It opens a local window in Edge or Chrome when available, or a tab in the default browser. Use an up-to-date browser with WebGL 2 for the 3D views. The session list works without WebGL.

## Pick a download

Choose one package from [Campus 0.1.0-rc.2](https://github.com/FernandoSLuz/campus/releases/tag/v0.1.0-rc.2). On Linux, `uname -m` reports `x86_64` for x64 or `aarch64` for ARM64.

| System | Download | Installation |
| --- | --- | --- |
| Windows on Intel or AMD | [Windows x64](https://github.com/FernandoSLuz/campus/releases/download/v0.1.0-rc.2/Campus-0.1.0-rc.2-Windows-x64.exe) | Run Setup for the current user, then open **Campus** from Start. |
| Windows on ARM | [Windows ARM64](https://github.com/FernandoSLuz/campus/releases/download/v0.1.0-rc.2/Campus-0.1.0-rc.2-Windows-arm64.exe) | Use the ARM64 installer. |
| macOS 13.5 or newer | [Universal PKG](https://github.com/FernandoSLuz/campus/releases/download/v0.1.0-rc.2/Campus-0.1.0-rc.2-macOS-universal.pkg) | The package contains Intel and Apple silicon binaries. Open the installer and launch **Campus** in Applications. |
| Debian, Ubuntu, Mint | [x64](https://github.com/FernandoSLuz/campus/releases/download/v0.1.0-rc.2/Campus-0.1.0-rc.2-Linux-x64.deb) · [arm64](https://github.com/FernandoSLuz/campus/releases/download/v0.1.0-rc.2/Campus-0.1.0-rc.2-Linux-arm64.deb) | Open in the package installer or run `sudo apt install ./Campus-0.1.0-rc.2-Linux-x64.deb`. |
| Fedora | [x64](https://github.com/FernandoSLuz/campus/releases/download/v0.1.0-rc.2/Campus-0.1.0-rc.2-Linux-x64.rpm) · [arm64](https://github.com/FernandoSLuz/campus/releases/download/v0.1.0-rc.2/Campus-0.1.0-rc.2-Linux-arm64.rpm) | Run `sudo dnf install ./Campus-0.1.0-rc.2-Linux-x64.rpm`. |
| Arch Linux | [x64](https://github.com/FernandoSLuz/campus/releases/download/v0.1.0-rc.2/Campus-0.1.0-rc.2-Linux-x64.pkg.tar.zst) · [arm64](https://github.com/FernandoSLuz/campus/releases/download/v0.1.0-rc.2/Campus-0.1.0-rc.2-Linux-arm64.pkg.tar.zst) | Run `sudo pacman -U ./Campus-0.1.0-rc.2-Linux-x64.pkg.tar.zst`. |
| Portable Linux | [x64](https://github.com/FernandoSLuz/campus/releases/download/v0.1.0-rc.2/Campus-0.1.0-rc.2-Linux-x64.tar.gz) · [arm64](https://github.com/FernandoSLuz/campus/releases/download/v0.1.0-rc.2/Campus-0.1.0-rc.2-Linux-arm64.tar.gz) | Extract the entire folder and run `./Campus/Campus`. |

Substitute the actual filename on ARM64. The system packages add a desktop menu item and a `campus` command. Portable Linux requires glibc 2.28 or newer, libstdc++, a browser, `xdg-open` and either Zenity or KDialog for the folder picker.

**These preview installers are unsigned.** Windows or macOS may block them. Check the source and the checksum before installing. Do not disable system protections. If a package is blocked, use the [source checkout](../README.md#try-the-demo) and run `npm run desktop` after installing dependencies.

Compare your file with its entry in [SHA256SUMS](https://github.com/FernandoSLuz/campus/releases/download/v0.1.0-rc.2/SHA256SUMS) using `Get-FileHash -Algorithm SHA256 .\filename` in PowerShell, `shasum -a 256 filename` on macOS or `sha256sum filename` on Linux. A matching checksum detects corruption. It does not establish who supplied a file.

## Your first session

1. Start Campus. Pick the **tool** that saved the session. For a chat inside T3 Code, choose T3 Code even if that chat uses Codex.
2. Select **Browse sessions** or **Connect** to look around. For reviewed follow-ups, choose **Choose project folder…** and select a trusted project on this machine. T3 Code uses the project containing that folder and can read recent messages. Other tools use their own session indexes. Check the [tool guide](tools.md) if the session is missing.
3. In any world, open the room’s **Screen**. Choose **Write prompt**, type your text, then **Review**. Verify the destination and permissions before choosing **Send prompt**. The tool may use credits or make changes. [Delivery support](prompts.md) depends on the installed CLI, session and profile. **Draft only** lets you copy text into the original tool.
4. Close the window when done. The local server stops after the last window disconnects. If you close during a send, check the outcome in the original tool before retrying. Copy any drafts you need before closing or switching tools.

The desktop launcher starts with browsing access. It never installs an agent, collects a login or adds a background service. For a local web session without a desktop install, follow the [CLI examples](prompts.md#enable-a-local-connection). A shared or static view cannot send prompts.

## Display quality

Use **Settings → Resolution**, or the resolution selector on wider screens. **Adaptive** balances clarity with motion, **Economy** limits the scene’s pixel count, and **High detail** increases the still image resolution within a pixel budget. The text and buttons keep their normal size. **Light mode** limits detail on slower devices. A laptop on battery may benefit from Economy and **Events only**.

## Update or remove

Close Campus first. On Windows, remove the preview from **Settings → Apps → Installed apps** before installing another one. Setup refuses to overwrite a nonempty directory. On macOS, remove **Campus.app** from Applications. On Linux, upgrade with your package manager or remove `campus` with `apt remove`, `dnf remove` or `pacman -R`. To remove the portable build, remove its extracted directory. Campus does not uninstall your coding tools or delete their sessions.
