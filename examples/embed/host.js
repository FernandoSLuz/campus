// Demo host. Replace the fixture and the dialog with your tool's own state and routing.
import { mountCampus } from "./embed.js";

const byId = (id) => document.getElementById(id);
const select = byId("session");
const dialog = byId("source");
const message = byId("message");
const change = byId("change");
const describe = {
  running: "Running", question: "Waiting for your answer", approval: "Needs approval",
  completed: "Completed", archived: "Archived",
};

try {
  const response = await fetch("./workspace.json");
  if (!response.ok) throw new Error("Sample unavailable");
  const workspace = await response.json();
  const panel = mountCampus(byId("campus"), workspace, {
    title: "Field Notes project map",
    onOpenSession(id) {
      const session = workspace.sessions.find((item) => item.id === id);
      if (!session) return;
      dialog.returnValue = "";
      byId("topic").textContent = session.title;
      byId("status").textContent = describe[session.status];
      change.hidden = session.status === "archived";
      change.textContent = session.status === "completed" ? "Reopen session" : "Mark complete";
      dialog.onclose = () => {
        if (dialog.returnValue !== "update" || session.status === "archived") return;
        session.status = session.status === "completed" ? "running" : "completed";
        delete session.activity;
        delete session.tokensPerSecond;
        panel.update(workspace);
        message.textContent = session.title + " · " + describe[session.status] + " in both Field Notes and Campus.";
      };
      dialog.showModal();
    },
  });
  window.addEventListener("pagehide", (event) => { if (!event.persisted) panel.dispose(); });
  for (const session of workspace.sessions) {
    if (!session.parentId && session.status !== "archived") select.add(new Option(session.title, session.id));
  }
  const ready = await panel.ready;
  byId("show").onclick = () => panel.focusSession(select.value);
  byId("details").onclick = () => panel.focusSession(select.value, { details: true });
  for (const control of document.querySelectorAll("header :disabled")) control.disabled = false;
  byId("show").hidden = ready.rendering === "text";
  message.textContent = "Choose Details, then open the session in Field Notes to update its status.";
} catch {
  message.textContent = "Could not load the sample. Serve the complete example folder from an HTTP or HTTPS origin.";
}
