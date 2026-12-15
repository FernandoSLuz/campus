// The complete download list works in HTML. A local platform hint opens one
// section. Never choose a CPU, distro or download on the visitor's behalf.
const device = navigator.userAgentData?.platform || navigator.platform || "";
const phone = navigator.userAgentData?.mobile || /Android|iPhone|iPad|iPod/.test(navigator.userAgent)
  || (/Mac/.test(device) && navigator.maxTouchPoints > 1);
const system = phone || /CrOS/.test(navigator.userAgent) ? null
  : /^Win/.test(device) ? "windows"
  : /^Mac|^macOS/.test(device) ? "macos"
  : /^Linux/.test(device) ? "linux" : null;
const suggestion = document.querySelector("#suggestion");
const requested = [...document.querySelectorAll("#platforms details")].find(item => location.hash === "#" + item.id);
if (requested) {
  requested.open = true;
} else if (system) {
  const panel = document.getElementById(system);
  panel.open = true;
  const name = panel.querySelector("summary").firstChild.textContent.trim();
  suggestion.textContent = `Opened the ${name} downloads below. You can choose any system.`;
} else if (phone) {
  suggestion.textContent = "Install Campus on the computer that holds your sessions.";
}

const copy = document.querySelector("#copy");
const code = document.querySelector("#snippet");
const status = document.querySelector("#copy-status");
if (navigator.clipboard?.writeText) {
  copy.hidden = false;
  let reset;
  copy.addEventListener("click", async () => {
    clearTimeout(reset);
    try {
      await navigator.clipboard.writeText(code.textContent);
      copy.textContent = "Copied";
      status.textContent = "Code copied.";
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      copy.textContent = "Copy manually";
      status.textContent = "Code selected. Use the copy command on your device.";
    }
    reset = setTimeout(() => {
      copy.textContent = "Copy code";
      status.textContent = "";
    }, 3500);
  });
}
