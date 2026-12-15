// One monitor per tab. Drafts and the last exchange live only in memory.
// Screen polling updates capabilities, never the textarea or its selection.
export function createComposer({ doc, activity, footer, mode, request, refresh }) {
  const drafts = new Map();
  function node(tag, className, text) {
    const item = doc.createElement(tag);
    item.className = className;
    if (text) item.textContent = text;
    return item;
  }
  function button(label, action, style = "") {
    const item = node("button", "tl-btn " + style, label);
    item.type = "button";
    item.addEventListener("click", action);
    return item;
  }
  const pane = node("section", "tl-write");
  pane.id = "tl-write";
  pane.hidden = true;
  pane.setAttribute("aria-label", "Prompt editor");
  const toggle = button("Write prompt", () => display(pane.hidden), "tl-toggle");
  toggle.setAttribute("aria-controls", pane.id);
  toggle.setAttribute("aria-expanded", "false");
  footer.prepend(toggle);
  activity.after(pane);
  const bar = node("div", "tl-write-bar");
  const badge = node("strong", "tl-write-mode");
  const route = node("span", "tl-route");
  bar.append(badge, route);
  const history = node("div", "tl-exchange");
  const recipient = node("p", "tl-recipient");
  const label = node("label", "tl-prompt-label", "Your prompt");
  label.htmlFor = "tl-message";
  const input = node("textarea", "tl-message");
  input.id = label.htmlFor;
  input.rows = 5;
  input.maxLength = 8000;
  input.autocomplete = "off";
  input.placeholder = "Write a follow-up for this session…";
  input.spellcheck = false;
  input.setAttribute("aria-describedby", "tl-delivery");
  const detail = node("p", "tl-delivery");
  detail.id = "tl-delivery";
  const buttons = node("div", "tl-write-actions");
  const count = node("span", "tl-count");
  const copy = button("Copy prompt", copyText);
  const edit = button("Edit", () => { review = null; update(); input.focus(); });
  const prepare = button("Review", beginReview, "tl-submit");
  const send = button("Send prompt", deliver, "tl-submit");
  const status = node("p", "tl-write-status");
  status.setAttribute("role", "status");
  buttons.append(count, edit, copy, prepare, send);
  pane.append(bar, recipient, history, label, input, detail, buttons, status);

  let current = null, offer = null, review = null;
  let expiry;
  function expired() {
    if (!offer?.ticket || !(Date.now() >= offer.expiresAt)) return false;
    if (review) current.status = "Review expired. Check the destination again.";
    review = offer = null;
    update();
    if (!pane.hidden) input.focus({ preventScroll: true });
    refresh();
    return true;
  }
  function display(show) {
    pane.hidden = !show;
    activity.hidden = show;
    toggle.setAttribute("aria-expanded", String(show));
    review = null;
    update();
    if (show) {
      input.focus({ preventScroll: true });
      pane.scrollTop = current?.last ? pane.scrollHeight : 0;
    } else toggle.focus();
  }

  function showLast() {
    history.replaceChildren();
    const last = current?.last;
    history.hidden = !last;
    if (!last) return;
    history.append(node("strong", "", "You"), node("p", "", last.message));
    if (last.reply) history.append(node("strong", "", "Reply"), node("p", "", last.reply));
  }

  function update() {
    if (!current) return;
    const live = !!offer?.ticket;
    const busy = current.pending;
    const blank = !current.text.trim();
    mode.textContent = busy ? "Sending…" : live ? "Connected" : "Draft only";
    toggle.textContent = !pane.hidden ? "Back to activity" : busy ? "View progress" :
      current.text ? "Edit draft" : current.last ? "View exchange" : "Write prompt";
    badge.textContent = review ? "Review prompt" : live ? "Session prompt" : "Local draft";
    route.textContent = live ? offer.route : current.tool;
    recipient.textContent = review?.label ?? offer?.label ?? current.label;
    input.readOnly = !!review || busy;
    detail.textContent = busy ? "Waiting for the tool. You can return to activity." :
      review ? "This uses your signed-in account. The tool may run actions or use credits." + (review.note ? " " + review.note : "") :
      live ? "Enter adds a line. Ctrl or ⌘ + Enter opens review." :
      (offer?.reason ?? "Sending is off here.") + " Copy your draft to use it in the original app.";
    edit.hidden = !review;
    send.hidden = !review || busy;
    prepare.hidden = !live || !!review || busy;
    prepare.disabled = blank || busy;
    copy.disabled = blank;
    copy.hidden = !!review;
    count.textContent = current.text.length.toLocaleString("en") + " / 8,000";
    if (status.textContent !== current.status) status.textContent = current.status;
  }

  async function copyText() {
    const item = current;
    try {
      await doc.defaultView.navigator.clipboard.writeText(item.text);
      if (item !== current) return;
      item.status = "Copied to clipboard.";
    } catch {
      if (item !== current) return;
      input.select();
      item.status = "Select Copy on your device.";
    }
    update();
  }

  function beginReview() {
    if (expired() || !offer?.ticket || !current?.text.trim() || current.pending || review) return;
    review = offer;
    current.status = "";
    update();
    edit.focus();
  }

  async function deliver() {
    if (expired() || !current || !review || current.pending || !current.text.trim()) return;
    clearTimeout(expiry);
    const item = current;
    const { ticket } = review;
    const message = item.text;
    review = offer = null;
    item.pending = true;
    item.status = "Sending once…";
    update();
    try {
      const res = await request("/prompt", {
        method: "POST", mode: "same-origin", credentials: "same-origin", redirect: "error",
        cache: "no-store", headers: { "Content-Type": "application/json", "X-Campus-Action": "send" },
        body: JSON.stringify({ ticket, message }), signal: AbortSignal.timeout(210_000),
      });
      const result = await res.json();
      if (!res.ok || !["submitted", "queued", "completed"].includes(result.status)) {
        item.status = result?.error ?? "Delivery is unconfirmed. Check the original session.";
      } else {
        item.last = { message, reply: result.reply };
        item.text = "";
        item.status = result.status === "queued" ? "Queued in the original session." :
          result.status === "completed" ? "Reply received." : "Sent. Follow progress in the original session.";
      }
    } catch {
      item.status = "Delivery is unconfirmed. Check the original session before sending again.";
    } finally {
      item.pending = false;
      if (item === current) {
        input.value = item.text;
        showLast();
        update();
        if (!pane.hidden) {
          pane.scrollTop = 0;
          status.scrollIntoView({ block: "nearest" });
        }
        refresh();
      }
    }
  }

  input.addEventListener("input", () => {
    if (current && !review && !current.pending) {
      current.text = input.value;
      current.status = "";
      update();
    }
  });
  pane.addEventListener("keydown", (event) => {
    if (!event.isComposing && event.key === "Enter" && (event.ctrlKey || event.metaKey) && event.target === input) {
      event.preventDefault();
      if (!event.repeat) beginReview();
    }
    event.stopPropagation();
  });
  pane.addEventListener("keyup", (event) => event.stopPropagation());

  return {
    open(room, { tool = "Campus", label = room } = {}) {
      clearTimeout(expiry);
      const key = JSON.stringify([tool, room]);
      current = drafts.get(key) ?? { tool, text: "", status: "", pending: false };
      current.label = label;
      drafts.delete(key);
      drafts.set(key, current);
      if (drafts.size > 40) {
        const oldest = [...drafts].find(([, item]) => !item.pending);
        if (oldest) drafts.delete(oldest[0]);
      }
      input.value = current.text;
      showLast();
      pane.hidden = true;
      activity.hidden = false;
      toggle.setAttribute("aria-expanded", "false");
      offer = review = null;
      update();
    },
    receive(next) {
      if (!current || current.pending) return;
      // Never silently switch the reviewed recipient or renew its ticket.
      clearTimeout(expiry);
      const refocus = review && pane.contains(doc.activeElement);
      if (review && (next?.ticket !== review.ticket || next.label !== review.label ||
          next.route !== review.route || next.note !== review.note || next.expiresAt !== review.expiresAt)) {
        review = null;
        current.status = "The destination changed. Review it again before sending.";
      }
      offer = next;
      if (offer?.ticket && Number.isFinite(offer.expiresAt)) {
        expiry = setTimeout(expired, Math.max(0, offer.expiresAt - Date.now()));
      }
      update();
      if (refocus && !review) input.focus({ preventScroll: true });
    },
    close() {
      clearTimeout(expiry);
      current = offer = review = null;
      input.value = "";
      history.replaceChildren();
      recipient.textContent = status.textContent = "";
    },
  };
}
