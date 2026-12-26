// Project event metadata into the same neutral categories as the T3 sensor.
// Private tool names, arguments, messages and results never enter the cache.
import { tipoDaFerramenta } from "../t3/mapear.js";

const aliases = new Map([
  ["exec", "codigo"], ["js", "codigo"],
  ["bash", "terminal"], ["shell_command", "terminal"], ["powershell", "terminal"],
  ["read", "leitura"], ["grep", "leitura"], ["ls", "leitura"], ["find", "leitura"],
  ["view", "leitura"], ["glob", "leitura"], ["rg", "leitura"],
  ["write", "edicao"], ["edit", "edicao"], ["create", "edicao"],
  ["request_user_input", "pergunta"], ["request_user_input_async", "pergunta"],
  ["wait_agent", "delegacao"], ["send_message", "delegacao"], ["list_agents", "delegacao"],
  ["followup_task", "delegacao"], ["interrupt_agent", "delegacao"], ["close_agent", "delegacao"],
  ["imagegen", "visual"], ["cua_repl.js", "navegador"],
]);
const items = new Map([
  ["CommandExecution", "terminal"], ["FileChange", "edicao"], ["ImageView", "leitura"],
  ["WebSearch", "busca"], ["ImageGeneration", "visual"], ["McpToolCall", "mcp"],
  ["SubAgentActivity", "delegacao"], ["CollabAgentToolCall", "delegacao"],
]);
const clean = (name) => typeof name === "string" && name.length > 0 && name.length <= 200;
export function category(name) {
  if (!clean(name)) return "generico";
  const native = name.replace(/^(functions|collaboration)\./, "");
  return aliases.get(native) ?? tipoDaFerramenta(native).tipo;
}

// A declaration is session-scoped and separate from observed activity.
export function declaredTools(list) {
  if (!Array.isArray(list)) return {};
  const tools = new Set();
  for (const entry of list.slice(0, 512)) {
    const name = typeof entry === "string" ? entry : entry?.name;
    if (clean(name)) tools.add(category(name));
  }
  return tools.size ? { available: [...tools] } : {};
}

const stamp = (value) => {
  const n = typeof value === "number" ? (value < 1e11 ? value * 1000 : value)
    : typeof value === "string" && /^\d{4}-\d\d-\d\dT/.test(value) ? Date.parse(value) : NaN;
  return Number.isFinite(n) && n > 0 && n < 8.64e15 ? Math.round(n) : null;
};
const key = (value) => (clean(value) || Number.isSafeInteger(value)) ? value : null;
const values = (value) => Array.isArray(value) ? value : [];
const ended = new Set(["completed", "failed", "cancelled", "aborted", "error"]);
const waiting = new Set(["queued", "pending", "waiting", "awaiting_approval"]);

// A start signal has its own clock. File changes, approvals, old history and
// log timestamps alone never wake a room. Each call closes independently.
export function observations(tool, events, id) {
  const seen = new Set(), pending = new Map();
  let state = "idle", turn = false, since;
  function stop(next) {
    pending.clear();
    state = next;
    turn = false;
    since = null;
  }
  function start(time, status) {
    stop("idle");
    if (!time || waiting.has(status) || ended.has(status)) return;
    turn = true;
    since = time;
    state = "running";
  }
  function begin(call, kind, time, status) {
    if (waiting.has(status)) return;
    seen.add(kind);
    if (ended.has(status) || !time) return;
    // A missing call ID cannot safely be matched to a later result.
    if (key(call) === null) return;
    pending.set(call, { kind, time });
    state = "running";
    since = time;
  }
  function finish(call) {
    if (key(call) === null) pending.clear();
    else pending.delete(call);
    if (!pending.size && state === "running" && !turn) stop("idle");
  }
  for (const event of events) {
    const { type, payload, message, data } = event;
    const time = stamp(event.timestamp);
    if (tool === "codex") {
      if (payload?.thread_id && payload.thread_id !== id) continue;
      if (type === "event_msg") {
        switch (payload?.type) {
          case "task_started": start(time, payload.status); break;
          case "task_complete": stop("done"); break;
          case "turn_aborted": case "shutdown_complete": stop("idle"); break;
          case "task_failed": stop("error"); break;
          case "exec_command_begin": begin(payload.call_id, "terminal", time, payload.status); break;
          case "exec_command_end": seen.add("terminal"); finish(payload.call_id); break;
          case "patch_apply_begin": begin(payload.call_id, "edicao", time, payload.status); break;
          case "patch_apply_end": seen.add("edicao"); finish(payload.call_id); break;
          case "item_started": case "item_completed": {
            const item = payload.item, kind = items.get(item?.type);
            if (!kind) break;
            if (payload.type === "item_started") begin(item.id, kind, time, item.status);
            else {
              seen.add(kind);
              if (key(item.id) !== null) finish(item.id);
            }
            break;
          }
        }
      } else if (type === "response_item") {
        switch (payload?.type) {
          case "function_call": case "custom_tool_call":
            begin(payload.call_id, category(payload.name), time, payload.status);
            break;
          case "function_call_output": case "custom_tool_call_output":
            finish(payload.call_id);
            break;
          case "web_search_call": begin(payload.id, "busca", time, payload.status); break;
          case "local_shell_call": begin(payload.call_id ?? payload.id, "terminal", time, payload.status); break;
          case "message": if (payload.role === "assistant" && payload.phase === "final_answer") stop("done"); break;
        }
      }
    } else if (tool === "copilot") {
      switch (type) {
        case "assistant.turn_start": start(time, data?.status); break;
        case "assistant.turn_end": stop("done"); break;
        case "session.error": stop("error"); break;
        case "abort": case "session.shutdown": if (state === "running") stop("idle"); break;
        case "tool.execution_start": begin(data?.toolCallId, category(data?.toolName), time, data?.status); break;
        case "tool.execution_complete": finish(data?.toolCallId); break;
      }
    } else if (tool === "claude") {
      if (event.sessionId && event.sessionId !== id) continue;
      if (type === "assistant") {
        for (const part of values(message?.content)) {
          if (part?.type === "tool_use") begin(part.id, category(part.name), time, part.status);
        }
        if (event.isApiErrorMessage) stop("error");
        else if (["end_turn", "stop_sequence", "max_tokens"].includes(message?.stop_reason)) stop("done");
      } else if (type === "user") {
        const results = values(message?.content).filter((p) => p?.type === "tool_result");
        if (!results.length) stop("idle");
        for (const result of results) finish(result.tool_use_id);
      }
    } else if (tool === "pi" && type === "message") {
      if (message?.role === "assistant") {
        for (const part of values(message.content)) {
          if (part?.type === "toolCall") begin(part.id, category(part.name), time ?? stamp(message.timestamp), part.status);
        }
        if (message.stopReason === "error") stop("error");
        if (message.stopReason === "stop") stop("done");
        if (message.stopReason === "aborted") stop("idle");
      } else if (message?.role === "toolResult") finish(message.toolCallId);
      else if (message?.role === "user") stop("idle");
    }
  }
  const current = [...pending.values()].at(-1);
  return {
    state, ...(state === "running" && { since: current?.time ?? since }),
    ...(current && { activity: current.kind }), ...(seen.size && { observed: [...seen] }),
  };
}
