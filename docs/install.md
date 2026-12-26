# Install Campus

**Just exploring?** Open the [Campus releases](https://github.com/FernandoSLuz/campus/releases) and expand **Assets**. Save the single HTML file and open it in a current desktop browser. It works offline, uses only fictional data and needs no login. For static hosting, serve the extracted web ZIP over HTTPS.

**Want to work with your own sessions?** Install the app on the computer where your coding tools run. Campus includes its own Node.js runtime. It opens a local window in Edge or Chrome when available, or a tab in the default browser. Use an up-to-date browser with WebGL 2 for the 3D views. The session list works without WebGL.

## Pick a download

Open [Campus releases](https://github.com/FernandoSLuz/campus/releases) and expand **Assets** for the version you want. This guide covers `0.1.0-rc.4`. Every file starts with `Campus-` followed by the release version. Use the checksum file from the same release. Pick one installer for the machine that holds your sessions. Linux users can check `uname -m` for `x86_64` (x64) or `aarch64` (arm64).

| System | Filename ending | How to start |
| --- | --- | --- |
| Windows on Intel or AMD | `-Windows-x64.exe` | Run Setup for your account. Open Campus from Start. |
| Windows on ARM | `-Windows-arm64.exe` | Use the ARM64 installer and open Campus from Start. |
| macOS 13.5 or newer | `-macOS-universal.pkg` | Open the PKG and start Campus from Applications. The same file supports Apple silicon and Intel. |
| Debian, Ubuntu, Mint | `.deb` | Open the matching package in your software installer or run `sudo apt install ./Campus-0.1.0-rc.4-Linux-x64.deb`. |
| Fedora | `.rpm` | Use Software or run `sudo dnf install ./Campus-0.1.0-rc.4-Linux-x64.rpm`. |
| Arch Linux | `.pkg.tar.zst` | Run `sudo pacman -U ./Campus-0.1.0-rc.4-Linux-x64.pkg.tar.zst`. |
| Portable Linux | `.tar.gz` | Extract the entire folder and run `./Campus/Campus`. |

The Linux examples use x64. Substitute `arm64` for an ARM machine. System packages add an applications menu item and a `campus` command. Portable Linux requires glibc 2.28 or newer, libstdc++, a browser and `xdg-open`. The Fedora and Arch packages require Zenity. The Debian package accepts Zenity or KDialog. With portable Linux, install either one to choose project folders. Browsing a local session index needs neither.

**Building an integration?** Try the [working example](embed.md) with `-Embed-Example.zip`. Deploy the `-Embed.zip` viewer alongside your own app, or use `-SDK.tgz` for the [Snapshot API](integration.md) and Node.js package. Each of these three kits is separate from the desktop installers.

**These preview installers are unsigned.** Windows or macOS may block them. Check the source and the checksum before installing. Do not disable system protections. If a package is blocked, [run Campus from source](#run-from-source).

Compare your file with its entry in the `SHA256SUMS` file in the same release using `Get-FileHash -Algorithm SHA256 .\filename` in PowerShell, `shasum -a 256 filename` on macOS or `sha256sum filename` on Linux. A matching checksum detects corruption. It does not establish who supplied a file.

## Run from source

With Git and Node.js 24 or 26 installed, use a terminal on the computer with your sessions.

```sh
git clone --branch v0.1.0-rc.4 --depth 1 https://github.com/FernandoSLuz/campus.git
cd campus
npm ci --ignore-scripts
npm run desktop
```

This starts the local desktop picker. To use a browser instead, run `npm start` and open the printed local address. The [tool guide](tools.md) covers individual readers and setup.

## Your first session

1. Start Campus. Pick the **source** that saved the session. For a chat inside T3 Code, choose T3 Code even if that chat uses Codex.
2. Choose **Browse sessions** to open a local index. For T3 Code with a local CLI, choose **Browse a T3 project…** and select a project folder. Browsing this way shows thread summaries and keeps messages in T3. Check the [tool guide](tools.md) if the session is missing.
3. To send a follow-up, select **Enable reviewed prompts…** in the tool picker and choose a trusted project. In T3 Code this also lets you read recent messages. Open a room’s **Screen** and choose **Write prompt**, type your text, then **Review**. Verify the destination and permissions before choosing **Send prompt**. The tool may use credits or make changes. [Delivery support](prompts.md) depends on the installed CLI, session and profile. **Draft only** lets you copy text into the original tool.
4. To return to read-only, choose **Campus**, select the current tool, then **Turn off sending and reload**. Copy drafts first. Close the window when done. The local server stops after the last window disconnects. If you close during a send, check the outcome in the original tool before retrying. Copy any drafts you need before closing or switching tools.

The desktop launcher starts with browsing access. It never installs an agent, collects a login or adds a background service. For a local web session without a desktop install, follow the [CLI examples](prompts.md#enable-a-local-connection). A shared or static view cannot send prompts.

Open **Guide → What’s new in Campus** to read the release highlights. For a combined, read-only view of several sources, follow the [source checkout instructions](../README.md#see-several-local-projects-together).

## Display quality

Use **View → Resolution**, or the resolution selector on wider screens. **Adaptive** balances clarity with motion, **Economy** limits the scene’s pixel count, and **High detail** increases the still image resolution within a pixel budget. The text and buttons keep their normal size. **Light mode** limits detail on slower devices. A laptop on battery may benefit from Economy and **Events only**.

## Update or remove

Close Campus first and wait for the local server to stop. Your projects and coding sessions stay with the original tool.

- **Windows** — Run the new installer for your processor. RC4 can upgrade an unchanged RC2 or RC3 installation or reinstall an identical RC4 copy. Setup leaves unrelated files at the top level in place and stops if it finds changes inside the program folders. Move personal files out of those folders before retrying. To remove Campus or replace an older preview, use **Settings → Apps → Installed apps**.
- **macOS** — Run the new PKG. To remove Campus, move **Campus.app** out of Applications.
- **Linux** — Use the package manager that installed Campus to update it or remove `campus` with `apt remove`, `dnf remove` or `pacman -R`. Extract portable builds into a fresh folder and remove only the old application folder once the new copy works.

### If Windows Setup stops

Close all Campus windows and wait at least 30 seconds for the local server to exit. If another app is scanning or locking files, wait for it to finish. Retry the same installer. A registration error can also be retried with the same file.

If Setup reports recovery files, leave the program folder and its neighboring `.campus-update-…` folder intact. Keep any personal files. Move both folders to a safe location before reinstalling into the original, now empty location. Open the new app and confirm your sessions before removing any backup. Never run a backup executable as a recovery step. For a locked cleanup folder after a successful installation, verify Campus opens before removing the temporary copy.
