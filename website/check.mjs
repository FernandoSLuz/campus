import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { abrirNavegador } from "../provas/app/navegador.mjs";

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url)));
const owner = readFileSync(new URL("../LICENSE", import.meta.url), "utf8").match(/^Copyright \(c\) \d{4} (.+)$/m)?.[1];
assert.ok(owner, "Missing project credit in LICENSE");

const root = fileURLToPath(new URL("..", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "campus-page-"));
const folder = join(temp, "campus");
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const views = ["isometric", "explore", "platform", "flight"];
const files = ["index.html", "page.js", "page.css", "campus.svg", ...views.map(v => v + ".jpg")];
const unknown = [];
const server = createServer((req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  if (path === "/favicon.ico") return res.writeHead(204).end();
  const file = path === "/campus/" ? "index.html" : files.find(f => path === "/campus/" + f);
  if (!file) {
    unknown.push(path);
    return res.writeHead(404).end();
  }
  res.writeHead(200, { "Content-Type": types[extname(file)], "Cache-Control": "no-store" }).end(readFileSync(join(folder, file)));
});
let page;
const read = expr => page.avaliar(expr);
const wait = expr => page.esperarPor(expr, 9000);
const send = async (method, options) => {
  const result = await page.enviar(method, options);
  assert.ok(!result.error, JSON.stringify(result.error));
};
async function shot(name) {
  if (process.env.CAMPUS_PROOF_DIR) {
    writeFileSync(join(process.env.CAMPUS_PROOF_DIR, name + ".png"), await page.fotografar());
  }
}
async function viewport(width, height) {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 700 });
  await read("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))");
}
async function openChangelog() {
  await read("document.querySelector('.version').click()");
  await wait(`(() => {
    const box = document.querySelector('#changelog').getBoundingClientRect();
    const heading = document.querySelector('#news-title').getBoundingClientRect();
    const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
    return location.hash === '#changelog' && box.top >= -1 && box.top <= padding + 1 &&
      heading.top >= 0 && heading.bottom <= innerHeight;
  })()`);
}
async function checkWidth() {
  const containers = "html,body,main,header,footer,.wrap,.news>div,.views,.gallery,.files,.files a,.downloads,.code-title,pre,"
    + "summary,figcaption,footer .links,footer .links a,.credits,.credits p";
  const overflow = await read(`[...document.querySelectorAll("${containers}")].filter(
    el=>el.scrollWidth>el.clientWidth+1).map(el => [el.tagName,el.className, el.scrollWidth, el.clientWidth])`);
  assert.deepEqual(overflow, []);
}
try {
  const build = () => execFileSync("python3", ["-B", "website/build.py", folder], { cwd: root, stdio: "pipe" });
  build();
  assert.deepEqual(readdirSync(folder).sort(), [...files, ".nojekyll"].sort());
  assert.throws(build, /FileExistsError/);
  const filesBefore = readdirSync(folder).sort();
  assert.deepEqual(filesBefore, [...files, ".nojekyll"].sort());
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + server.address().port + "/campus/";
  page = await abrirNavegador({ url, largura: 1440, altura: 900 });
  await wait("document.readyState==='complete' && document.querySelector('#copy:not([hidden])')");
  assert.deepEqual(await read("Array.from(document.images).filter(i=>i.loading!=='lazy'&&(!i.complete||!i.naturalWidth)).map(i=>i.src)"), []);
  const links = await read("Array.from(document.links,l=>l.href)");
  assert.equal(await read("document.querySelector('footer .credits strong')?.textContent ?? ''"), owner);
  assert.match(await read("document.querySelector('footer .credits').innerText"), /independent of T3 Code, Ping Labs/);
  const source = "https://github.com/FernandoSLuz/campus/blob/";
  const credits = await read("Array.from(document.querySelectorAll('footer a'), a => a.href)");
  for (const file of ["LICENSE", "THIRD_PARTY_NOTICES.md"]) {
    assert.ok(credits.includes(`${source}v${version}/${file}`), `Missing versioned ${file}`);
  }
  assert.equal(await read("document.querySelector('.version').hash"), "#changelog");
  assert.equal(await read("document.querySelector('#changelog .text-link').href"), source + "v" + version + "/CHANGELOG.md");
  assert.ok((await read("document.querySelector('#changelog').innerText")).includes(version));
  assert.ok(readFileSync(join(root, "CHANGELOG.md"), "utf8").includes("## " + version + "\n"));
  assert.ok(readFileSync(join(root, "pagina/index.html"), "utf8").includes("What’s new in Campus <span>" + version + "</span>"));
  const guides = links.filter(link => new URL(link).pathname.includes("/docs/"));
  const paths = ["install.md", "install.md#run-from-source", "embed.md", "embed.md#mount-a-panel",
    "integration.md", "support.md", "tools.md#what-each-tool-supplies", "tools.md#host-and-privacy-settings", "prompts.md"];
  assert.deepEqual(new Set(guides), new Set(paths.map(path => `${source}main/docs/${path}`)),
    "Guide links must reach the maintained documentation, including post-release corrections");
  const setup = await read("document.querySelector('#download').innerText");
  for (const text of ["local server", "desktop browser", "WebGL 2", "session list"]) assert.ok(setup.includes(text), text);
  const integration = await read("document.querySelector('#integrate').innerText");
  assert.match(integration, /Node\.js 24 or 26/);
  assert.match(integration, /Guide.*Buy Me a Coffee.*new tab/);
  assert.equal(await read("document.querySelectorAll('.steps[role=list], .tools ul[role=list]').length"), 2);
  assert.equal(await read("document.querySelectorAll('.shot img[loading=lazy]').length"), views.length - 1);
  assert.ok(await read("document.querySelector('#view-isometric img[fetchpriority=high]:not([loading=lazy])') !== null"));
  assert.ok(await read("[...document.querySelectorAll('.views label')].every(l=>l.htmlFor && l.control?.id===l.htmlFor)"));
  assert.equal(await read("document.querySelectorAll('.gallery a').length"), views.length);
  assert.equal(await read("document.querySelectorAll('.shot img[alt]').length"), views.length);
  assert.equal(await read("document.querySelectorAll('a[aria-label] img').length"), 0);
  assert.equal(await read("document.querySelectorAll('pre[tabindex]').length"), 0);
  assert.ok(await read("document.querySelector('.notice a').hash === '#run-from-source'"));
  const missing = await read("Array.from(document.links,l=>l.getAttribute('href')).filter(h=>h.startsWith('#')&&!document.getElementById(h.slice(1)))");
  assert.deepEqual(missing, []);
  assert.equal(links.filter(h => h.includes("/releases/download/")).length, 15);
  assert.ok(links.every(h => h.startsWith(url) || /^https:\/\/(github\.com|www\.buymeacoffee\.com)\//.test(h)));
  assert.ok(!links.some(h => /\/releases\/download\/.*(?:\.html|-Web\.zip)$/i.test(h)));
  for (const link of links) {
    if (link.startsWith(url)) continue;
    const parts = new URL(link).pathname.match(/\/blob\/[^/]+\/(.+)$/);
    if (!parts) continue;
    const text = readFileSync(join(root, parts[1]), "utf8");
    assert.ok(text.length > 0, link);
    const anchor = new URL(link).hash;
    if (anchor) {
      const headings = [...text.matchAll(/^#{1,6} (.+)$/gm)].map(([, title]) =>
        "#" + title.trim().toLowerCase().replace(/[^a-z0-9 -]/g, "").replaceAll(" ", "-"));
      assert.ok(headings.includes(anchor), link);
    }
  }
  const urls = await read("performance.getEntriesByType('resource').map(entry=>entry.name)");
  assert.ok(urls.every(h => h.startsWith(url)), urls.join(" "));
  assert.equal(await read("document.querySelectorAll('iframe,canvas,video,form').length"), 0);
  await shot("desktop");
  const active = "[...document.querySelectorAll('figure')].filter(f=>f.offsetWidth).map(f=>f.id)";
  await read("document.querySelector('input:checked').focus()");
  for (const name of views) {
    assert.deepEqual(await read(active), ["view-" + name]);
    await wait(`document.querySelector('#view-${name} img').naturalWidth === 1260`);
    for (const type of ["rawKeyDown", "keyUp"]) {
      await send("Input.dispatchKeyEvent", { type, key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
    }
  }
  for (const [width, height] of [[1440, 900], [1280, 800], [1025, 780], [912, 820], [768, 860], [390, 844], [320, 568]]) {
    await viewport(width, height);
    await read("scrollTo(0,0)");
    if ([390, 1025, 768].includes(width)) await shot("home-" + width);
    if ([1440, 390, 320].includes(width)) {
      await openChangelog();
      await shot("changelog-" + width);
    }
    for (const name of views) {
      await read(`document.querySelector('[value="${name}"]').click()`);
      assert.deepEqual(await read(active), ["view-" + name]);
      await checkWidth();
    }
    await read("document.querySelectorAll('details').forEach(d=>d.open=true)");
    await checkWidth();
    assert.ok(await read(`[...document.querySelectorAll(".version,figcaption a,.download-heading a,summary,.views label,.files a")]
      .every(e=>!e.offsetWidth || e.getBoundingClientRect().height>=43)`));
    assert.equal(await read(`new Set([...document.querySelectorAll(".files a")].map(link=>link.textContent)).size`), 11);
    await read("document.getElementById('platforms').scrollIntoView({block:'center'})");
    if ([1440, 390].includes(width)) await shot("downloads-" + width);
    await read("document.getElementById('integrate').scrollIntoView({block:'center'})");
    if ([1440, 390].includes(width)) await shot("developer-" + width);
    await read("document.querySelector('footer').scrollIntoView({block:'end'})");
    assert.ok(await read("[...document.querySelectorAll('footer .links a')].every(el=>el.getBoundingClientRect().height>=43)"));
    if ([1440, 390, 320].includes(width)) await shot("credits-" + width);
    await read("document.querySelector('input').click()");
    console.log("No clipping in all four screenshots and expanded downloads at", width);
  }
  // A larger default font changes the available space independently of device pixel ratio.
  await send("Page.setFontSizes", { fontSizes: { standard: 32 } });
  assert.equal(await read("getComputedStyle(document.documentElement).fontSize"), "32px");
  for (const width of [390, 320]) {
    await viewport(width, 844);
    await openChangelog();
    await shot("changelog-large-" + width);
    for (const name of views) {
      await read(`document.querySelector('label[for="show-${name}"]').click()`);
      assert.deepEqual(await read(active), ["view-" + name]);
      await checkWidth();
      assert.ok(await read(`[...document.querySelectorAll("#view-${name} figcaption a, summary, .files a")].every(el => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.left >= -1 && rect.right <= innerWidth + 1;
      })`), "Enlarged text must keep captions and installer controls on screen");
    }
  }
  console.log("Passed all four captions and expanded installers at 200% text size");
  await send("Emulation.setEmulatedMedia", { media: "screen", features: [{ name: "forced-colors", value: "active" }] });
  await checkWidth();
  await send("Page.setFontSizes", { fontSizes: { standard: 16 } });
  await checkWidth();
  await send("Emulation.setEmulatedMedia", { media: "screen", features: [] });
  for (const [platform, ua, target] of [
    ["Linux x86_64", "Desktop Linux", "linux"], ["Win32", "Desktop Windows", "windows"],
    ["MacIntel", "macOS", "macos"], ["MacIntel", "iPad", null],
    ["Linux aarch64", "Android", null], ["Linux x86_64", "CrOS", null], ["Unknown", "unknown", null],
  ]) {
    await send("Emulation.setUserAgentOverride", { userAgent: ua, platform });
    await send("Page.navigate", { url: url + "?device=" + encodeURIComponent(ua) });
    await wait(`location.search === "?device=${encodeURIComponent(ua)}" && document.readyState==="complete" && document.querySelector("#copy:not([hidden])")`);
    assert.deepEqual(await read("[...document.querySelectorAll('#platforms details[open]')].map(d=>d.id)"), target ? [target] : [], ua);
  }
  // Simulate the clipboard without reading or changing the user's clipboard.
  const results = await read(`(async () => {
    const button = document.querySelector("#copy");
    const status = document.querySelector("#copy-status");
    const snippet = document.querySelector("#snippet").textContent;
    let copied, finish;
    const clipboard = { writeText: async text => { copied = text; } };
    Object.defineProperty(navigator, "clipboard", { value: clipboard });
    button.click();
    await Promise.resolve();
    const first = status.textContent;
    button.click();
    await Promise.resolve();
    const second = status.textContent;
    clipboard.writeText = () => new Promise(resolve => { finish = resolve; });
    button.click();
    clipboard.writeText = async () => { throw new Error("Access denied"); };
    button.click();
    await Promise.resolve();
    finish();
    await Promise.resolve();
    return [copied === snippet, first, second, button.textContent, getSelection().toString() === snippet];
  })()`);
  assert.equal(results[0], true);
  assert.match(results[1], /copied/i);
  assert.match(results[2], /copied/i);
  assert.notEqual(results[1], results[2]);
  assert.deepEqual(results.slice(3), ["Copy manually", true], "An earlier copy must not overwrite the latest result");
  await send("Emulation.setScriptExecutionDisabled", { value: true });
  await send("Page.navigate", { url: url + "?noscript" });
  await wait("location.search==='?noscript' && document.readyState==='complete'");
  assert.equal(await read("document.getElementById('copy').hidden"), true);
  await read("document.querySelector('#linux summary').click(); document.querySelector('[value=flight]').click()");
  assert.deepEqual(await read(active), ["view-flight"]);
  await wait("document.querySelector('#view-flight img').naturalWidth === 1260");
  assert.equal(await read("document.querySelectorAll('#linux[open] a').length"), 8);
  const linux = await read("document.getElementById('linux').innerText");
  for (const requirement of ["glibc 2.28", "xdg-open", "Zenity", "KDialog"]) assert.ok(linux.includes(requirement), requirement);
  assert.equal(await read("document.querySelector('footer .credits strong').innerText"), owner);
  assert.deepEqual(unknown, []);
  console.log("Passed nested path, static-only policy, assets, keyboard, platform suggestions and no-script navigation");
} finally {
  await page?.fechar();
  server.closeAllConnections();
  server.close();
  rmSync(temp, { recursive: true, force: true });
}
