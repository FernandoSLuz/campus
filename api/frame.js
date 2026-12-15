// The generated viewer has no standalone data source. Only its own same-origin
// frame element can connect it. A direct visit never probes the host's APIs.
import { attachEmbed } from "../pagina/source.js";

const connect = window.frameElement?.[Symbol.for("campus.embed.v1")];
if (typeof connect === "function") {
  connect(document, async (host) => {
    attachEmbed(host);
    const { embeddedPanel } = await import("../pagina/app.js");
    return embeddedPanel();
  });
} else {
  document.body.replaceChildren();
  const message = document.createElement("p");
  message.textContent = "Open this Campus panel from its host application.";
  document.body.append(message);
}
